begin;

-- These functions support RLS, but must not be exposed as public Data API RPCs.
-- Moving each function preserves its OID and the policies that depend on it.
create schema if not exists kw_private;
revoke all on schema kw_private from public;
grant usage on schema kw_private to anon, authenticated, service_role;

alter function public.kw_has_role(text) set schema kw_private;
alter function public.kw_can_edit(uuid) set schema kw_private;
alter function public.kw_has_access(uuid, uuid) set schema kw_private;
alter function public.kw_is_enrolled(uuid) set schema kw_private;

create or replace function kw_private.kw_has_role(wanted text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.user_roles where user_id = auth.uid() and role = wanted
  )
$$;

create or replace function kw_private.kw_can_edit(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select kw_private.kw_has_role('admin') or (
    kw_private.kw_has_role('instructor') and exists(
      select 1 from public.course_instructors where course_id = cid and user_id = auth.uid()
    )
  )
$$;

create or replace function kw_private.kw_has_access(cid uuid, vid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.enrollments
    where user_id = auth.uid() and course_id = cid and version_id = vid
      and revoked_at is null and (expires_at is null or expires_at > now())
  )
$$;

create or replace function kw_private.kw_is_enrolled(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.enrollments where course_id = cid and user_id = auth.uid()
  )
$$;

revoke all on function kw_private.kw_has_role(text), kw_private.kw_can_edit(uuid),
  kw_private.kw_has_access(uuid, uuid), kw_private.kw_is_enrolled(uuid) from public;
grant execute on function kw_private.kw_has_role(text), kw_private.kw_can_edit(uuid),
  kw_private.kw_has_access(uuid, uuid), kw_private.kw_is_enrolled(uuid)
  to anon, authenticated, service_role;

commit;
