begin;

create or replace function public.kw_publish(p_actor uuid, p_version uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v course_versions;
  cid uuid;
begin
  if not exists(select 1 from user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'Hanya admin';
  end if;
  select * into v from course_versions where id = p_version for update;
  cid = v.course_id;
  if v.status <> 'submitted' then
    raise exception 'Draf harus diajukan dahulu';
  end if;
  if length(trim(v.description)) < 20
     or v.category_id is null
     or v.cover_url is null
     or jsonb_array_length(v.outcomes) = 0 then
    raise exception 'Lengkapi deskripsi, kategori, sampul, dan tujuan belajar';
  end if;
  if not exists(select 1 from course_instructors where course_id = cid) then
    raise exception 'Tetapkan pengajar dahulu';
  end if;
  if not exists(select 1 from lessons l join modules m on m.id = l.module_id where m.version_id = v.id)
     or exists(select 1 from modules m where m.version_id = v.id and not exists(select 1 from lessons l where l.module_id = m.id)) then
    raise exception 'Setiap modul perlu pelajaran';
  end if;
  if exists(
    select 1
    from lessons l
    join modules m on m.id = l.module_id
    left join lesson_contents lc on lc.lesson_id = l.id
    left join assets a on a.id = lc.video_asset_id
    where m.version_id = v.id
      and (
        (l.kind = 'video' and (a.status is distinct from 'ready' or a.kind is distinct from 'video' or a.course_id <> cid or l.duration_seconds <= 0))
        or (l.kind = 'reading' and length(trim(coalesce(lc.body, ''))) < 10)
      )
  ) then
    raise exception 'Materi pelajaran belum lengkap';
  end if;

  update course_versions set status = 'retired' where course_id = cid and status = 'published';
  update course_versions set status = 'published', review_note = null where id = v.id;
  update courses set status = 'published', published_version_id = v.id where id = cid;

  with eligible as (
    select e.id as enrollment_id, e.user_id, e.version_id as old_version_id
    from enrollments e
    where e.course_id = cid
      and e.version_id <> v.id
      and e.revoked_at is null
      and (e.expires_at is null or e.expires_at > now())
      and not exists(select 1 from certificates cert where cert.enrollment_id = e.id)
      and not exists(select 1 from certificate_requests cr where cr.enrollment_id = e.id and cr.status = 'pending')
  ),
  mapped_lessons as (
    select distinct on (el.user_id, nl.id)
      el.user_id,
      nl.id as new_lesson_id,
      lp.segments,
      lp.watched_seconds,
      lp.last_position,
      case
        when nl.kind = 'video' and nl.duration_seconds > 0 and lp.watched_seconds >= nl.duration_seconds * 0.9
          then coalesce(lp.completed_at, now())
        when nl.kind = 'reading'
          then lp.completed_at
        else null
      end as completed_at
    from eligible el
    join modules om on om.version_id = el.old_version_id
    join lessons ol on ol.module_id = om.id
    join lesson_contents olc on olc.lesson_id = ol.id
    join lesson_progress lp on lp.user_id = el.user_id and lp.lesson_id = ol.id
    join modules nm on nm.version_id = v.id
    join lessons nl on nl.module_id = nm.id and nl.kind = ol.kind
    join lesson_contents nlc on nlc.lesson_id = nl.id
    where (
      nl.kind = 'video'
      and olc.video_asset_id is not null
      and nlc.video_asset_id = olc.video_asset_id
    ) or (
      nl.kind = 'reading'
      and (
        nlc.body = olc.body
        or (nm.position = om.position and nl.position = ol.position and nl.title = ol.title)
      )
    )
    order by el.user_id, nl.id, lp.watched_seconds desc, lp.completed_at desc nulls last
  )
  insert into lesson_progress(user_id, lesson_id, segments, watched_seconds, last_position, completed_at, updated_at)
  select user_id, new_lesson_id, segments, watched_seconds, last_position, completed_at, now()
  from mapped_lessons
  on conflict (user_id, lesson_id) do nothing;

  update enrollments e
  set version_id = v.id
  where e.course_id = cid
    and e.version_id <> v.id
    and e.revoked_at is null
    and (e.expires_at is null or e.expires_at > now())
    and not exists(select 1 from certificates cert where cert.enrollment_id = e.id)
    and not exists(select 1 from certificate_requests cr where cr.enrollment_id = e.id and cr.status = 'pending');

  insert into audit_logs(actor_id, action, entity_id)
  values (p_actor, 'course.published', cid);
end $$;

revoke all on function public.kw_publish(uuid, uuid) from public, anon, authenticated;
grant execute on function public.kw_publish(uuid, uuid) to service_role;

-- Backfill active learners currently pinned to retired versions (preserving matching progress)
with eligible as (
  select e.id as enrollment_id, e.user_id, e.version_id as old_version_id, c.published_version_id as new_version_id
  from enrollments e
  join courses c on c.id = e.course_id
  where c.published_version_id is not null
    and e.version_id <> c.published_version_id
    and e.revoked_at is null
    and (e.expires_at is null or e.expires_at > now())
    and not exists(select 1 from certificates cert where cert.enrollment_id = e.id)
    and not exists(select 1 from certificate_requests cr where cr.enrollment_id = e.id and cr.status = 'pending')
),
mapped_lessons as (
  select distinct on (el.user_id, nl.id)
    el.user_id,
    nl.id as new_lesson_id,
    lp.segments,
    lp.watched_seconds,
    lp.last_position,
    case
      when nl.kind = 'video' and nl.duration_seconds > 0 and lp.watched_seconds >= nl.duration_seconds * 0.9
        then coalesce(lp.completed_at, now())
      when nl.kind = 'reading'
        then lp.completed_at
      else null
    end as completed_at
  from eligible el
  join modules om on om.version_id = el.old_version_id
  join lessons ol on ol.module_id = om.id
  join lesson_contents olc on olc.lesson_id = ol.id
  join lesson_progress lp on lp.user_id = el.user_id and lp.lesson_id = ol.id
  join modules nm on nm.version_id = el.new_version_id
  join lessons nl on nl.module_id = nm.id and nl.kind = ol.kind
  join lesson_contents nlc on nlc.lesson_id = nl.id
  where (
    nl.kind = 'video'
    and olc.video_asset_id is not null
    and nlc.video_asset_id = olc.video_asset_id
  ) or (
    nl.kind = 'reading'
    and (
      nlc.body = olc.body
      or (nm.position = om.position and nl.position = ol.position and nl.title = ol.title)
    )
  )
  order by el.user_id, nl.id, lp.watched_seconds desc, lp.completed_at desc nulls last
)
insert into lesson_progress(user_id, lesson_id, segments, watched_seconds, last_position, completed_at, updated_at)
select user_id, new_lesson_id, segments, watched_seconds, last_position, completed_at, now()
from mapped_lessons
on conflict (user_id, lesson_id) do nothing;

update enrollments e
set version_id = c.published_version_id
from courses c
where c.id = e.course_id
  and c.published_version_id is not null
  and e.version_id <> c.published_version_id
  and e.revoked_at is null
  and (e.expires_at is null or e.expires_at > now())
  and not exists(select 1 from certificates cert where cert.enrollment_id = e.id)
  and not exists(select 1 from certificate_requests cr where cr.enrollment_id = e.id and cr.status = 'pending');

commit;
