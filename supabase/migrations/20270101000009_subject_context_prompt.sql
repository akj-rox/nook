-- Each Project can read the full prompt for its own blocks today, so nothing has to be pasted.
do $mig$
declare
  src text;
  new_src text;
begin
  src := pg_get_functiondef('nook.subject_context(text)'::regprocedure);
  new_src := replace(src, '''reason'', b.reason, ''status'', b.status)',
    '''reason'', b.reason, ''status'', b.status, ''prompt'', b.prompt)');
  if new_src = src then
    raise exception 'subject_context did not have the expected shape';
  end if;
  execute new_src;
end
$mig$;
