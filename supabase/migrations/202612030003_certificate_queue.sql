begin;
-- Query the review queue independently of the recent-participants list.
create function public.kw_certificate_queue(p_actor uuid,p_offset integer default 0) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 with scoped as (
  select r.id,r.note,r.created_at,p.full_name learner_name,v.title course_title,e.user_id,e.version_id,e.revoked_at
  from certificate_requests r join enrollments e on e.id=r.enrollment_id
  join profiles p on p.id=e.user_id join course_versions v on v.id=e.version_id
  where r.status='pending' and (
   exists(select 1 from user_roles where user_id=p_actor and role='admin') or
   (exists(select 1 from user_roles where user_id=p_actor and role='instructor') and exists(select 1 from course_instructors where user_id=p_actor and course_id=e.course_id))
  )
 ), paged as (select * from scoped order by created_at,id limit 25 offset greatest(0,p_offset)),
 enriched as (
  select id,note,created_at,learner_name,course_title,revoked_at,
   (select count(*) from lessons l join modules m on m.id=l.module_id where m.version_id=paged.version_id) total,
   (select count(*) from lesson_progress lp join lessons l on l.id=lp.lesson_id join modules m on m.id=l.module_id where lp.user_id=paged.user_id and lp.completed_at is not null and m.version_id=paged.version_id) completed
  from paged
 )
 select jsonb_build_object('count',(select count(*) from scoped),'items',coalesce((select jsonb_agg(to_jsonb(enriched) order by created_at,id) from enriched),'[]'::jsonb))
$$;
revoke all on function public.kw_certificate_queue(uuid,integer) from public,anon,authenticated;
grant execute on function public.kw_certificate_queue(uuid,integer) to service_role;
commit;
