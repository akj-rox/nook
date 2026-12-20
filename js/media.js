/* Nook — YouTube video backgrounds and a music player (YouTube or Spotify links). */
(function () {
  'use strict';

  const { Store, el, mount } = window.Nook;

  /* Public Spotify playlists (the same ones Flocus offers) plus a YouTube live stream.
     Live streams get replaced now and then; if one goes dark, use "Find a stream" and paste the new link. */
  const SP = 'https://open.spotify.com/playlist/';
  const MUSIC_PRESETS = [
    { icon: 'music', label: 'Lofi', note: 'Easy beats, the all-rounder', url: `${SP}4Zjli1P13J5mmSCD5iKAXK` },
    { icon: 'cloud-rain', label: 'Rainy day lofi', note: 'Slower, drizzly lofi', url: `${SP}0owPbYZr8bqzFfpzLmP8UV` },
    { icon: 'piano', label: 'Relaxing piano', note: 'No beats: best for reading and writing', url: `${SP}1IE734A2agfLVvkOcL02Al` },
    { icon: 'note', label: 'Jazzhop', note: 'Jazz samples over hip-hop drums', url: `${SP}2kzTQa3FcDDlJhhITcIBpX` },
    { icon: 'gamepad', label: 'Video game music', note: 'Calm game soundtracks', url: `${SP}022leh1qff2ArTYAAocO9i` },
    { icon: 'croissant', label: 'Paris café', note: 'French café songs: good with French revision', url: `${SP}0VvruOaNjMu1B57ZefMf7B` },
    { icon: 'note-2', label: 'Flocus picks', note: 'Upbeat chill mix', url: `${SP}4wTxU32MgaTXDz1JlcH08C` },
    { icon: 'gift', label: 'Holiday lofi', note: 'Festive lofi for December', url: `${SP}0MjjGoktVwQ9npk9almPWn` },
    { icon: 'radio', label: 'Lofi Girl radio', note: 'YouTube live stream, never ends', url: 'https://www.youtube.com/watch?v=rFZHOHl-L8A' },
  ];
  const STREAM_SEARCH = 'https://www.youtube.com/results?search_query=lofi+study+radio&sp=EgJAAQ%253D%253D';
  const liveChannel = (url) => {
    const m = String(url || '').match(/youtube\.com\/embed\/live_stream\?channel=(UC[A-Za-z0-9_-]{22})/);
    return m ? m[1] : null;
  };

  /** Accepts watch?v=, youtu.be/, /live/, /embed/ and /shorts/ links. Returns the 11-char id or null. */
  function youtubeId(url) {
    if (!url) return null;
    const m = String(url).match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function spotifyEmbed(url) {
    const m = String(url || '').match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track|episode|show)\/([A-Za-z0-9]+)/);
    return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}?theme=0` : null;
  }

  function ytEmbed(id, { muted, loop, controls }) {
    const p = new URLSearchParams({
      autoplay: '1', mute: muted ? '1' : '0', controls: controls ? '1' : '0',
      playsinline: '1', rel: '0', modestbranding: '1', iv_load_policy: '3',
    });
    if (loop) { p.set('loop', '1'); p.set('playlist', id); }
    return `https://www.youtube-nocookie.com/embed/${id}?${p}`;
  }

  /* ---------- video background ---------- */
  const bgHost = document.getElementById('video-bg');
  let currentBgId = null;

  function applyBackground() {
    const id = youtubeId(Store.get().settings.youtubeBg);
    if (id === currentBgId) return;
    currentBgId = id;
    if (!id) {
      mount(bgHost);
      bgHost.hidden = true;
      return;
    }
    bgHost.hidden = false;
    mount(bgHost, el('iframe', {
      src: ytEmbed(id, { muted: true, loop: true, controls: false }),
      title: 'Background video',
      allow: 'autoplay; encrypted-media',
      tabIndex: -1,
    }));
  }

  /* ---------- music player ---------- */
  const playerHost = document.getElementById('music-player');
  let currentMusic = null;

  function applyMusic() {
    const url = Store.get().settings.musicUrl;
    if (url === currentMusic) return;
    currentMusic = url;
    const live = liveChannel(url);
    const yt = live ? null : youtubeId(url);
    const sp = spotifyEmbed(url);
    if (!yt && !sp && !live) {
      mount(playerHost);
      playerHost.hidden = true;
      return;
    }
    playerHost.hidden = false;
    mount(playerHost,
      el('iframe', {
        src: live ? `https://www.youtube.com/embed/live_stream?channel=${live}&autoplay=1`
          : yt ? ytEmbed(yt, { muted: false, loop: false, controls: true }) : sp,
        title: 'Music player',
        allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
        className: sp && !live && !yt ? 'spotify' : 'youtube',
      }),
      el('button.icon-btn.tiny.close-music', { title: 'Stop music', onclick: () => Store.setSetting('musicUrl', '') }, '×'));
  }

  function linkField(label, key, hint, check) {
    const input = el('input.grow', { value: Store.get().settings[key], placeholder: hint });
    const save = () => {
      const v = input.value.trim();
      if (v && !check(v)) return window.Nook.toast('That link was not recognised. Paste the full YouTube or Spotify URL.');
      Store.setSetting(key, v);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    return el('div', null, el('label.field-label', null, label),
      el('div.row', null, input, el('button.btn', { onclick: save }, 'Use'),
        el('button.btn.ghost', { onclick: () => { input.value = ''; Store.setSetting(key, ''); } }, 'Clear')));
  }

  function renderMusic(container) {
    const playing = Store.get().settings.musicUrl;
    mount(container,
      el('h4', null, 'Playlists'),
      el('div.music-grid', null, MUSIC_PRESETS.map((p) => el('button', {
        className: `music-card${playing === p.url ? ' on' : ''}`,
        onclick: () => Store.setSetting('musicUrl', playing === p.url ? '' : p.url),
        title: playing === p.url ? 'Stop' : `Play ${p.label}`,
      }, el('span.music-emoji', null, window.Nook.icon(p.icon)),
        el('span.music-text', null, el('strong', null, p.label), el('small', null, p.note))))),
      el('a.chip.ghost', { href: STREAM_SEARCH, target: '_blank', rel: 'noopener' }, 'Find another YouTube stream', window.Nook.icon('external')),
      linkField('Your own: any YouTube video or live stream, or a Spotify playlist/album/track', 'musicUrl',
        'https://open.spotify.com/playlist/…  or  https://youtu.be/…', (v) => youtubeId(v) || spotifyEmbed(v) || liveChannel(v)),
      el('p.muted', null, 'The player sits in the corner. Spotify plays only 30-second previews until you log in to Spotify once in this window (a free account is enough). Tap a playing card again to stop.'));
  }

  function renderBackgroundField(container) {
    mount(container, linkField('Or a YouTube video as a moving background (muted, loops). Study-with-me streams work too.',
      'youtubeBg', 'https://www.youtube.com/watch?v=…', youtubeId));
  }

  Store.subscribe(() => { applyBackground(); applyMusic(); });

  window.Nook.Media = {
    init() { applyBackground(); applyMusic(); },
    renderMusic,
    renderBackgroundField,
    hasVideoBg: () => Boolean(currentBgId),
  };
})();
