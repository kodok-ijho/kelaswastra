begin;

create table if not exists public.pending_course_grants (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  course_id uuid not null references public.courses(id) on delete cascade,
  access_days integer check (access_days between 1 and 3650),
  note text not null default '',
  granted_by uuid references public.profiles(id),
  granted_at timestamptz not null default now(),
  claimed_user_id uuid references public.profiles(id),
  claimed_at timestamptz,
  unique(email, course_id)
);

alter table public.pending_course_grants enable row level security;
revoke all on public.pending_course_grants from anon, authenticated;
grant select on public.pending_course_grants to authenticated;
grant all on public.pending_course_grants to service_role;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'pending_course_grants'
      and policyname = 'pending_course_grants_admin_read'
  ) then
    create policy pending_course_grants_admin_read
      on public.pending_course_grants
      for select
      to authenticated
      using (kw_private.kw_has_role('admin'));
  end if;
end $$;

create or replace function public.on_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text;
  g record;
  eid uuid;
begin
  insert into public.profiles(id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', 'Peserta'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  v_email := nullif(
    lower(trim(coalesce(to_jsonb(new)->>'email', new.raw_user_meta_data->>'email', ''))),
    ''
  );

  if v_email is not null then
    for g in
      select pg.id, pg.course_id, pg.access_days, c.published_version_id, c.access_days as course_days
      from public.pending_course_grants pg
      join public.courses c on c.id = pg.course_id
      where pg.email = v_email
        and pg.claimed_at is null
        and c.published_version_id is not null
      for update of pg
    loop
      eid := public.kw_grant_enrollment(
        new.id,
        g.course_id,
        g.published_version_id,
        coalesce(g.access_days, g.course_days),
        null,
        now()
      );
      update public.pending_course_grants
      set claimed_user_id = new.id, claimed_at = now()
      where id = g.id;
      insert into public.audit_logs(actor_id, action, entity_id, detail)
      values (
        new.id,
        'enrollment.claimed_from_grant',
        eid,
        jsonb_build_object('grant_id', g.id, 'course_id', g.course_id, 'email', v_email)
      );
    end loop;
  end if;

  return new;
end;
$$;

create or replace function public.kw_grant_course_by_email(
  p_actor uuid,
  p_email text,
  p_course uuid,
  p_note text default '',
  p_days integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  c public.courses;
  uid uuid;
  eid uuid;
  gid uuid;
begin
  if not exists(select 1 from public.user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'Hanya admin';
  end if;
  if v_email = '' or position('@' in v_email) <= 1 then
    raise exception 'Alamat email tidak valid';
  end if;
  select * into c from public.courses where id = p_course;
  if not found or c.published_version_id is null then
    raise exception 'Kelas terbit tidak ditemukan';
  end if;

  select u.id into uid
  from auth.users u
  where lower(trim(coalesce(to_jsonb(u)->>'email', u.raw_user_meta_data->>'email', ''))) = v_email
  limit 1;

  if uid is not null then
    eid := public.kw_grant_enrollment(
      uid,
      c.id,
      c.published_version_id,
      coalesce(p_days, c.access_days),
      null,
      now()
    );
    insert into public.pending_course_grants(
      email, course_id, access_days, note, granted_by, granted_at, claimed_user_id, claimed_at
    )
    values (
      v_email, c.id, p_days, trim(coalesce(p_note, '')), p_actor, now(), uid, now()
    )
    on conflict (email, course_id) do update
      set access_days = excluded.access_days,
          note = excluded.note,
          granted_by = excluded.granted_by,
          claimed_user_id = excluded.claimed_user_id,
          claimed_at = coalesce(public.pending_course_grants.claimed_at, excluded.claimed_at)
    returning id into gid;

    insert into public.audit_logs(actor_id, action, entity_id, detail)
    values (
      p_actor,
      'enrollment.granted_manual',
      eid,
      jsonb_build_object('email', v_email, 'user_id', uid, 'course_id', c.id, 'note', trim(coalesce(p_note, '')))
    );

    return jsonb_build_object('status', 'enrolled', 'user_id', uid, 'enrollment_id', eid, 'grant_id', gid);
  end if;

  insert into public.pending_course_grants(
    email, course_id, access_days, note, granted_by, granted_at
  )
  values (
    v_email, c.id, p_days, trim(coalesce(p_note, '')), p_actor, now()
  )
  on conflict (email, course_id) do update
    set access_days = excluded.access_days,
        note = excluded.note,
        granted_by = excluded.granted_by,
        granted_at = now()
  returning id into gid;

  insert into public.audit_logs(actor_id, action, entity_id, detail)
  values (
    p_actor,
    'enrollment.grant_queued',
    gid,
    jsonb_build_object('email', v_email, 'course_id', c.id, 'note', trim(coalesce(p_note, '')))
  );

  return jsonb_build_object('status', 'queued_for_first_login', 'grant_id', gid);
end $$;

revoke all on function public.kw_grant_course_by_email(uuid, text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.kw_grant_course_by_email(uuid, text, uuid, text, integer) to service_role;

commit;
