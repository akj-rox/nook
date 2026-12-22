/* Nook — cloud sync with Supabase.
   Your data stays in this browser first; when you're signed in, finished sessions, block
   progress and check-ins go up through an outbox (so offline work catches up later),
   and the day's plan that Claude writes comes down. Only the signed-in owner can read
   anything (row level security on the database). */
(function () {
  'use strict';

  const { Store, dayKey } = window.Nook;

  const DEFAULT_URL = 'https://mbtcizmhvxlesqueasny.supabase.co';
  const DEFAULT_KEY = 'sb_publishable_D8e6SzgPHfEbDaTvSwCbyA_MZdqteBP'; // public by design; RLS guards the data
  /* Someone else using this site can point Nook at their own Supabase project (Settings).
     Each project gets its own storage keys, so two databases never mix. */
  const CONNECTION_KEY = 'nook.connection';
  const URL_RE = /^https:\/\/([a-z0-9]{10,40})\.supabase\.co$/;
  const connection = readConnection();
  const SUPABASE_URL = connection ? connection.url : DEFAULT_URL;
  const SUPABASE_KEY = connection ? connection.key : DEFAULT_KEY;
  const KEY_SUFFIX = connection ? `.${connection.url.match(URL_RE)[1]}` : '';
  const OUTBOX_KEY = `nook.outbox${KEY_SUFFIX}`;
  const SYNCED_KEY = `nook.syncedSessions${KEY_SUFFIX}`;
  const PLAN_KEY = `nook.plan${KEY_SUFFIX}`;
  const UPCOMING_KEY = `nook.upcoming${KEY_SUFFIX}`;
  const UPCOMING_MAX = 12;
  const SESSION_WINDOW_DAYS = 30; // older sessions aren't uploaded
  const RETRY_MS = 60 * 1000;
  const PLAN_REFRESH_MS = 5 * 60 * 1000;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(status()));

  let client = null;
  let user = null;
  let lastError = '';
  let flushing = false;

  /* ---------- small storage helpers ---------- */
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      console.warn(`Nook: could not read ${key}`, err);
      return fallback;
    }
  }
  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error(`Nook: could not save ${key}`, err);
    }
  }

  /* ---------- your own Supabase project ---------- */
  function readConnection() {
    const c = readJson(CONNECTION_KEY, null);
    return c && URL_RE.test(c.url) && typeof c.key === 'string' ? c : null;
  }

  /** The role inside an older-style (JWT) key, or '' if it isn't one. */
  function jwtRole(key) {
    try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch { return ''; }
  }

  /** Check and save a connection. The page must reload to use it. */
  function connect(rawUrl, rawKey) {
    const url = String(rawUrl || '').trim().toLowerCase().replace(/\/+$/, '');
    const key = String(rawKey || '').trim();
    if (!URL_RE.test(url)) return { error: 'The project URL looks like https://abcdefgh.supabase.co' };
    if (/^sb_secret_/.test(key) || jwtRole(key) === 'service_role') {
      return { error: 'That is the secret key. Never paste it anywhere. Use the publishable key.' };
    }
    if (!/^sb_publishable_\S+$/.test(key) && jwtRole(key) !== 'anon') return { error: 'The publishable key starts with sb_publishable_' };
    if (url === DEFAULT_URL) return { error: 'That is Nook\'s built-in project. Use the URL of your own.' };
    writeJson(CONNECTION_KEY, { url, key });
    return { error: null };
  }

  /** Back to the built-in project. The page must reload to use it. */
  const disconnect = () => localStorage.removeItem(CONNECTION_KEY);

  /** One call to the copy/paste function that comes with gemini-kit/setup.sql. */
  async function bridge(payload) {
    if (!client || !user) return { error: 'Sign in first.' };
    try {
      const { data, error } = await client.rpc('nook_bridge', { p: payload });
      return error ? { error: error.message || 'The server refused it.' } : { data, error: null };
    } catch (err) {
      console.warn('Nook: bridge call failed', err);
      return { error: 'Could not reach the server.' };
    }
  }

  /* ---------- outbox: { kind, key, payload }, newest write per key wins ---------- */
  function enqueue(kind, key, payload) {
    const box = readJson(OUTBOX_KEY, []).filter((x) => !(x.kind === kind && x.key === key));
    writeJson(OUTBOX_KEY, [...box, { kind, key, payload }]);
    flush();
  }

  async function send(item) {
    const p = item.payload;
    if (item.kind === 'session') {
      const res = await client.from('sessions').upsert(p, { onConflict: 'id' });
      // The block was replanned away: keep the session, drop the link.
      if (res.error && res.error.code === '23503' && p.block_id) {
        return client.from('sessions').upsert({ ...p, block_id: null }, { onConflict: 'id' });
      }
      return res;
    }
    if (item.kind === 'block') return client.from('plan_blocks').update(p).eq('id', item.key);
    if (item.kind === 'day') return client.from('day_context').upsert(p, { onConflict: 'day' });
    return { error: null }; // unknown kinds are dropped
  }

  /** A rejection that will never succeed on retry (bad data, not allowed): don't let it block the rest. */
  const isPermanent = (status) => status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);

  function removeSent(item) {
    const sent = JSON.stringify(item.payload);
    writeJson(OUTBOX_KEY, readJson(OUTBOX_KEY, []).filter((x) =>
      !(x.kind === item.kind && x.key === item.key && JSON.stringify(x.payload) === sent)));
  }

  let flushAgain = false; // a change arrived while a flush was running

  async function flush() {
    if (!client || !user || !navigator.onLine) return;
    if (flushing) { flushAgain = true; return; }
    flushing = true;
    flushAgain = false;
    let failed = false;
    let dropped = '';
    try {
      for (const item of readJson(OUTBOX_KEY, [])) {
        const { error, status } = await send(item);
        if (error && isPermanent(status)) {
          // Set it aside and carry on with the rest of the outbox.
          dropped = `Skipped one ${item.kind} the server refused: ${error.message || status}`;
          lastError = dropped;
          console.warn('Nook: sync dropped', item.kind, item.key, error);
          removeSent(item);
          if (item.kind === 'session') markSynced(item.key, item.sig);
          continue;
        }
        if (error) {
          lastError = error.message || 'Sync failed';
          console.warn('Nook: sync paused', item.kind, error);
          failed = true;
          break;
        }
        // Remove what was sent, but keep a newer write for the same key that arrived meanwhile.
        removeSent(item);
        if (item.kind === 'session') markSynced(item.key, item.sig);
        lastError = dropped;
      }
    } catch (err) {
      lastError = 'Could not reach the server';
      console.warn('Nook: sync paused', err);
      failed = true;
    } finally {
      flushing = false;
      emit();
    }
    if (flushAgain && !failed) flush(); // failures wait for the next retry instead of looping
  }

  /* ---------- sessions: upload new or changed ones (e.g. a rating added later) ---------- */
  const sessionSig = (s) => `${s.minutes}|${s.rating ?? ''}|${s.completed}|${s.slips}|${s.wilted ? 1 : 0}`;

  function markSynced(id, sig) {
    if (!sig) return;
    writeJson(SYNCED_KEY, { ...readJson(SYNCED_KEY, {}), [id]: sig });
  }

  /** Keep the synced-list to sessions still inside the upload window. */
  function pruneSynced() {
    const since = Date.now() - SESSION_WINDOW_DAYS * 86400000;
    const recent = new Set(Store.get().sessions.filter((s) => s.startedAt >= since).map((s) => String(s.id)));
    const synced = readJson(SYNCED_KEY, {});
    writeJson(SYNCED_KEY, Object.fromEntries(Object.entries(synced).filter(([id]) => recent.has(id))));
  }

  const validTime = (v) => Number.isFinite(new Date(v).getTime());

  function sessionRow(s) {
    return {
      id: String(s.id).slice(0, 64),
      subject: s.subjectId ? String(s.subjectId).slice(0, 20) : null,
      block_id: s.blockId && UUID_RE.test(s.blockId) ? s.blockId : null,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: s.endedAt && validTime(s.endedAt) ? new Date(s.endedAt).toISOString() : null,
      minutes: Math.max(0, Math.min(600, Math.round(Number(s.minutes) || 0))),
      completed: Boolean(s.completed),
      rating: [1, 2, 3].includes(s.rating) ? s.rating : null,
      slips: Math.max(0, Math.round(Number(s.slips) || 0)),
      wilted: Boolean(s.wilted),
    };
  }

  function queueChangedSessions() {
    if (!user) return;
    const since = Date.now() - SESSION_WINDOW_DAYS * 86400000;
    const synced = readJson(SYNCED_KEY, {});
    const box = readJson(OUTBOX_KEY, []);
    const changed = Store.get().sessions.filter((s) =>
      s.startedAt >= since && validTime(s.startedAt) && synced[s.id] !== sessionSig(s));
    if (!changed.length) return;
    const keep = box.filter((x) => !(x.kind === 'session' && changed.some((s) => String(s.id) === x.key)));
    const added = changed.map((s) => ({ kind: 'session', key: String(s.id), sig: sessionSig(s), payload: sessionRow(s) }));
    writeJson(OUTBOX_KEY, [...keep, ...added]);
    flush();
  }

  /* ---------- the plan for a day ---------- */
  function cachedPlan() {
    return readJson(PLAN_KEY, { date: '', blocks: [] });
  }

  /** Blocks for today (from cache), with any local changes not yet uploaded applied on top. */
  function todaysBlocks() {
    const plan = cachedPlan();
    return plan.date === dayKey(new Date()) ? plan.blocks : [];
  }

  /** Exams, tests and deadlines still to come, nearest first. */
  function upcoming() {
    const today = dayKey(new Date());
    return readJson(UPCOMING_KEY, []).filter((a) => a.due_date >= today);
  }

  async function refreshUpcoming() {
    const { data, error } = await client.from('assessments')
      .select('subject, title, kind, due_date')
      .eq('done', false)
      .gte('due_date', dayKey(new Date()))
      .order('due_date')
      .limit(UPCOMING_MAX);
    if (error) { console.warn('Nook: could not load exam dates', error); return; }
    if (!user || JSON.stringify(data) === JSON.stringify(readJson(UPCOMING_KEY, []))) return;
    writeJson(UPCOMING_KEY, data || []);
    emit();
  }

  async function refreshPlan() {
    if (!client || !user) return todaysBlocks();
    refreshUpcoming().catch((err) => console.warn('Nook: could not load exam dates', err));
    const date = dayKey(new Date());
    // Changes waiting at the start may be uploaded while the fetch runs; overlay them either way.
    const pendingBefore = readJson(OUTBOX_KEY, []).filter((x) => x.kind === 'block');
    const { data, error } = await client.from('plan_blocks')
      .select('id, plan_date, position, subject, task_id, title, minutes, break_min, reason, bonus, status, actual_min, rating, unfinished')
      .eq('plan_date', date)
      .order('position');
    if (error) {
      lastError = error.message || 'Could not load the plan';
      emit();
      return todaysBlocks();
    }
    if (!user) return []; // signed out while the request ran
    const pending = [...pendingBefore, ...readJson(OUTBOX_KEY, []).filter((x) => x.kind === 'block')];
    const blocks = (data || []).map((b) => pending
      .filter((x) => x.key === b.id)
      .reduce((acc, x) => ({ ...acc, ...x.payload }), b));
    writeJson(PLAN_KEY, { date, blocks, fetchedAt: Date.now() });
    lastError = '';
    emit();
    return blocks;
  }

  /** Change a block locally right away and upload it when possible. */
  function updateBlock(id, changes) {
    const plan = cachedPlan();
    const blocks = plan.blocks.map((b) => (b.id === id ? { ...b, ...changes } : b));
    writeJson(PLAN_KEY, { ...plan, blocks });
    const pending = readJson(OUTBOX_KEY, []).find((x) => x.kind === 'block' && x.key === id);
    enqueue('block', id, { ...(pending ? pending.payload : {}), ...changes });
    emit();
  }

  /** The night/morning check-in: how much time there is on a day. */
  function saveDayContext(day, availableMin, energy) {
    const row = { day, available_min: Math.max(0, Math.min(960, Math.round(availableMin))) };
    // Leave energy alone unless it was given, so a check-in doesn't wipe one set elsewhere.
    enqueue('day', day, energy ? { ...row, energy: Math.max(1, Math.min(5, Math.round(energy))) } : row);
  }

  /* ---------- sign in ---------- */
  async function signIn(email) {
    if (!client) return { error: 'Sync is not available in this browser.' };
    const clean = String(email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { error: 'That email address does not look right.' };
    const { error } = await client.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}${location.pathname}` },
    });
    if (!error) return { error: null };
    // Supabase says this both for unknown emails and for an invite that was never accepted.
    if (/signups? not allowed/i.test(error.message || '')) {
      return { error: 'This email can\'t sign in yet. If you were invited, click the link in the invite email first; otherwise check the address.' };
    }
    return { error: error.message };
  }

  async function signOut() {
    if (!client) return;
    await client.auth.signOut();
    // The plan belongs to the account; unsent changes stay and go up at the next sign-in.
    localStorage.removeItem(PLAN_KEY);
    localStorage.removeItem(UPCOMING_KEY);
    emit();
  }

  function status() {
    return {
      available: Boolean(client),
      custom: Boolean(connection),
      signedIn: Boolean(user),
      email: user ? user.email : '',
      pending: readJson(OUTBOX_KEY, []).length,
      error: lastError,
    };
  }

  /* ---------- start ---------- */
  function init() {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      console.warn('Nook: cloud sync library missing; working offline only.');
      return;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: `nook.auth${KEY_SUFFIX}` },
    });
    client.auth.onAuthStateChange((_event, session) => {
      const was = user;
      user = session ? session.user : null;
      emit();
      if (user && !was) {
        // Let the auth callback finish before making requests with the new session.
        setTimeout(() => { queueChangedSessions(); flush(); refreshPlan(); }, 0);
      }
    });

    Store.subscribe(queueChangedSessions);
    window.addEventListener('online', () => { flush(); refreshPlan(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); refreshPlan(); } });
    // Every minute: retry uploads, and at midnight swap to the new day's plan.
    let shownDay = dayKey(new Date());
    setInterval(() => {
      flush();
      const today = dayKey(new Date());
      if (today !== shownDay) { shownDay = today; pruneSynced(); refreshPlan(); emit(); }
    }, RETRY_MS);
    setInterval(refreshPlan, PLAN_REFRESH_MS);
    pruneSynced();
  }

  init();

  window.Nook.Cloud = {
    status,
    signIn,
    signOut,
    connect,
    disconnect,
    bridge,
    refreshPlan,
    todaysBlocks,
    upcoming,
    updateBlock,
    saveDayContext,
    flush,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
