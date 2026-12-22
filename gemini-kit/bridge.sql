-- Extras for a copy of Nook used with an AI chat that can't reach the database (copy and paste).
alter table public.subjects drop constraint if exists subjects_project_url_check;
alter table public.subjects add constraint subjects_project_url_check
  check (project_url is null or project_url ~ '^https://(claude\.ai|gemini\.google\.com|notebooklm\.google\.com)/');

-- The one function the signed-in browser app may call. It checks the owner itself,
-- then hands over to the fixed entry points in the private `nook` schema.
create or replace function public.nook_bridge(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := p->>'nook';
  v_body jsonb;
begin
  if not private.is_owner() then
    raise exception 'Only the owner of this Nook can do that.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Expected one JSON object.';
  end if;
  v_body := p - 'nook' - 'subject' - 'force';
  case v_kind
    when 'planning_context' then return nook.planning_context((p->>'date')::date);
    when 'subject_context' then return nook.subject_context(p->>'subject');
    when 'plan' then return to_jsonb(nook.save_plan((p->>'date')::date, p->'blocks', coalesce((p->>'force')::boolean, false)));
    when 'log' then return to_jsonb(nook.log_study(p->>'subject', v_body));
    when 'status' then return to_jsonb(nook.push_status(p->>'subject', v_body));
    else raise exception 'Unknown "nook" value "%". Use plan, log or status.', v_kind;
  end case;
end;
$$;
revoke all on function public.nook_bridge(jsonb) from public, anon;
grant execute on function public.nook_bridge(jsonb) to authenticated;
