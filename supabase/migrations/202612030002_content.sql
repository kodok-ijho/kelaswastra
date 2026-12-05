begin;
create function public.kw_save_draft(p_actor uuid,p_version uuid,p_data jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v course_versions;m jsonb;l jsonb;mid uuid;lid uuid;aid uuid;begin
 select * into v from course_versions where id=p_version for update;
 if not found or v.status<>'draft' then raise exception 'Hanya draf yang dapat diubah';end if;
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') and not (exists(select 1 from user_roles where user_id=p_actor and role='instructor') and exists(select 1 from course_instructors where user_id=p_actor and course_id=v.course_id)) then raise exception 'Tidak berwenang';end if;
 update course_versions set title=p_data->>'title',subtitle=p_data->>'subtitle',description=p_data->>'description',category_id=(p_data->>'category_id')::uuid,
 level=p_data->>'level',outcomes=p_data->'outcomes',requirements=p_data->>'requirements',cover_url=nullif(p_data->>'cover_url','') where id=v.id;
 delete from lesson_attachments where lesson_id in(select l2.id from lessons l2 join modules m2 on m2.id=l2.module_id where m2.version_id=v.id);
 delete from lesson_contents where lesson_id in(select l2.id from lessons l2 join modules m2 on m2.id=l2.module_id where m2.version_id=v.id);
 delete from lessons where module_id in(select id from modules where version_id=v.id);
 delete from modules where version_id=v.id;
 for m in select value from jsonb_array_elements(p_data->'modules') loop
 insert into modules(version_id,title,position) values(v.id,m->>'title',(m->>'position')::integer) returning id into mid;
 for l in select value from jsonb_array_elements(m->'lessons') loop
 aid=nullif(l->>'video_asset_id','')::uuid;
 if aid is not null and not exists(select 1 from assets where id=aid and course_id=v.course_id and kind='video' and status='ready') then raise exception 'Video tidak tersedia untuk kelas ini';end if;
 insert into lessons(module_id,title,kind,position,duration_seconds) values(mid,l->>'title',l->>'kind',(l->>'position')::integer,coalesce((select duration_seconds from assets where id=aid),0)) returning id into lid;
 insert into lesson_contents(lesson_id,body,video_asset_id) values(lid,coalesce(l->>'body',''),aid);
 for aid in select value::text::uuid from jsonb_array_elements_text(coalesce(l->'attachments','[]')) loop
 if not exists(select 1 from assets where id=aid and course_id=v.course_id and kind='attachment' and status='ready') then raise exception 'Lampiran tidak tersedia untuk kelas ini';end if;
 insert into lesson_attachments(lesson_id,asset_id) values(lid,aid);
 end loop;
 end loop;end loop;
 insert into audit_logs(actor_id,action,entity_id) values(p_actor,'course.draft_saved',v.id);
end $$;
create function public.kw_version_action(p_actor uuid,p_version uuid,p_action text,p_note text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v course_versions;is_admin boolean;begin
 select * into v from course_versions where id=p_version for update;
 if not found then raise exception 'Draf tidak ditemukan';end if;
 select exists(select 1 from user_roles where user_id=p_actor and role='admin') into is_admin;
 if not is_admin and not (exists(select 1 from user_roles where user_id=p_actor and role='instructor') and exists(select 1 from course_instructors where user_id=p_actor and course_id=v.course_id)) then raise exception 'Tidak berwenang';end if;
 if p_action='submit' and v.status='draft' then update course_versions set status='submitted',review_note=null where id=v.id;
 elsif p_action='return' and is_admin and v.status='submitted' and length(trim(p_note))>=3 then update course_versions set status='draft',review_note=p_note where id=v.id;
 else raise exception 'Perubahan status tidak diizinkan';end if;
 insert into audit_logs(actor_id,action,entity_id,detail) values(p_actor,'course.'||p_action,v.id,jsonb_build_object('note',p_note));
end $$;
create function public.kw_course_settings(p_actor uuid,p_course uuid,p_price integer,p_days integer,p_instructors uuid[],p_archived boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid;begin
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') then raise exception 'Hanya admin';end if;
 perform 1 from courses where id=p_course for update;if not found then raise exception 'Kelas tidak ditemukan';end if;
 foreach uid in array p_instructors loop if not exists(select 1 from user_roles where user_id=uid and role in ('instructor','admin')) then raise exception 'Akun belum berperan pengajar';end if;end loop;
 update courses set price=p_price,access_days=p_days,status=case when p_archived then 'archived' when published_version_id is not null then 'published' else 'draft' end where id=p_course;
 delete from course_instructors where course_id=p_course;
 insert into course_instructors(course_id,user_id) select p_course,unnest(p_instructors);
 insert into audit_logs(actor_id,action,entity_id,detail) values(p_actor,'course.settings',p_course,jsonb_build_object('price',p_price,'access_days',p_days,'archived',p_archived));
end $$;
-- Protect anonymous catalog queries without granting access to private enrollments.
create function public.kw_is_enrolled(cid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from enrollments where course_id=cid and user_id=auth.uid())
$$;
drop policy course_read on public.courses;
create policy course_read on public.courses for select using(status='published' or kw_can_edit(id) or kw_is_enrolled(id));
revoke all on function public.kw_is_enrolled(uuid) from public;
grant execute on function public.kw_is_enrolled(uuid) to anon,authenticated,service_role;
revoke all on function public.kw_save_draft(uuid,uuid,jsonb),public.kw_version_action(uuid,uuid,text,text),public.kw_course_settings(uuid,uuid,integer,integer,uuid[],boolean) from public,anon,authenticated;
grant execute on function public.kw_save_draft(uuid,uuid,jsonb),public.kw_version_action(uuid,uuid,text,text),public.kw_course_settings(uuid,uuid,integer,integer,uuid[],boolean) to service_role;
commit;
