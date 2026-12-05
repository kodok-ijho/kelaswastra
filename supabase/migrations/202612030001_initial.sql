begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '', avatar_url text, created_at timestamptz not null default now()
);
create table public.user_roles (
 user_id uuid references public.profiles(id) on delete cascade, role text check(role in ('admin','instructor')) not null,
 primary key(user_id,role)
);
create or replace function public.on_new_user() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.profiles(id,full_name,avatar_url) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','Peserta'),new.raw_user_meta_data->>'avatar_url');
 return new;
end; $$;
create trigger kw_new_user after insert on auth.users for each row execute procedure public.on_new_user();
create table public.categories(id uuid primary key default gen_random_uuid(), name text not null unique, slug text not null unique);
insert into public.categories(name,slug) values ('Batik','batik'),('Tenun','tenun'),('Pewarnaan Alam','pewarnaan-alam'),('Teknik Tekstil','teknik-tekstil'),('Pengetahuan Wastra','pengetahuan-wastra'),('Usaha dan Produk Wastra','usaha-produk');
create table public.courses (
 id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 status text not null default 'draft' check(status in ('draft','published','archived')),
 price integer not null default 0 check(price>=0 and price<=100000000), access_days integer check(access_days between 1 and 3650),
 published_version_id uuid, created_by uuid not null references public.profiles(id), created_at timestamptz not null default now()
);
create table public.course_instructors(course_id uuid references public.courses(id),user_id uuid references public.profiles(id),primary key(course_id,user_id));
create table public.course_versions (
 id uuid primary key default gen_random_uuid(),course_id uuid not null references public.courses(id),
 title text not null check(length(title) between 3 and 180), subtitle text not null default '', description text not null default '',
 category_id uuid references public.categories(id), level text not null default 'Pemula' check(level in ('Pemula','Menengah','Lanjutan','Semua tingkat')),
 outcomes jsonb not null default '[]', requirements text not null default '', cover_url text,
 status text not null default 'draft' check(status in ('draft','submitted','published','retired')), review_note text,
 created_at timestamptz not null default now(), unique(id,course_id)
);
alter table public.courses add constraint published_version_fk foreign key(published_version_id,id) references public.course_versions(id,course_id);
create unique index one_working_revision on public.course_versions(course_id) where status in ('draft','submitted');
create table public.modules(id uuid primary key default gen_random_uuid(),version_id uuid not null references public.course_versions(id),title text not null,position integer not null default 0);
create table public.assets (
 id uuid primary key default gen_random_uuid(),course_id uuid not null references public.courses(id),owner_id uuid not null references public.profiles(id),
 object_key text not null unique,bucket_kind text not null check(bucket_kind in ('public','private')),kind text not null check(kind in ('video','attachment','cover')),
 filename text not null,content_type text not null,size_bytes bigint not null check(size_bytes>0),duration_seconds numeric,
 status text not null default 'uploading' check(status in ('uploading','ready','aborted')),upload_id text,created_at timestamptz not null default now()
);
create table public.lessons (
 id uuid primary key default gen_random_uuid(),module_id uuid not null references public.modules(id),title text not null,
 kind text not null check(kind in ('video','reading')),position integer not null default 0,duration_seconds numeric not null default 0 check(duration_seconds>=0)
);
create table public.lesson_contents(lesson_id uuid primary key references public.lessons(id),body text not null default '',video_asset_id uuid references public.assets(id));
create table public.lesson_attachments(lesson_id uuid references public.lessons(id),asset_id uuid references public.assets(id),primary key(lesson_id,asset_id));
create table public.orders (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id),course_id uuid not null references public.courses(id),version_id uuid not null,
 amount integer not null check(amount>0),currency text not null default 'IDR' check(currency='IDR'),access_days integer,
 course_title text not null,status text not null default 'pending' check(status in ('pending','paid','expired','failed','refunded')),
 partner_reference text not null unique,provider_reference text unique,qr_content text,last_checked_at timestamptz,expires_at timestamptz not null,paid_at timestamptz,
 created_at timestamptz not null default now(),foreign key(version_id,course_id) references public.course_versions(id,course_id)
);
create unique index one_pending_order on public.orders(user_id,course_id) where status='pending';
create table public.enrollments (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id),course_id uuid not null references public.courses(id),version_id uuid not null,
 order_id uuid references public.orders(id),started_at timestamptz not null default now(),expires_at timestamptz,revoked_at timestamptz,
 unique(user_id,course_id),foreign key(version_id,course_id) references public.course_versions(id,course_id)
);
create table public.payment_events(id uuid primary key default gen_random_uuid(),order_id uuid references public.orders(id),event_key text not null unique,status text not null,created_at timestamptz not null default now());
create table public.lesson_progress (
 user_id uuid references public.profiles(id),lesson_id uuid references public.lessons(id),segments jsonb not null default '[]',
 watched_seconds numeric not null default 0,last_position numeric not null default 0,completed_at timestamptz,updated_at timestamptz not null default now(),primary key(user_id,lesson_id)
);
create table public.playback_sessions (
 id uuid primary key default gen_random_uuid(),user_id uuid references public.profiles(id),lesson_id uuid references public.lessons(id),
 sequence integer not null default 0,last_position numeric not null default 0,last_seen timestamptz not null default now(),created_at timestamptz not null default now()
);
create table public.certificate_requests (
 id uuid primary key default gen_random_uuid(),enrollment_id uuid not null references public.enrollments(id),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),note text not null default '',review_note text,
 reviewer_id uuid references public.profiles(id),created_at timestamptz not null default now(),reviewed_at timestamptz
);
create unique index one_pending_certificate on public.certificate_requests(enrollment_id) where status='pending';
create table public.certificates (
 id uuid primary key default gen_random_uuid(),code uuid not null unique default gen_random_uuid(),enrollment_id uuid not null unique references public.enrollments(id),
 request_id uuid not null unique references public.certificate_requests(id),learner_name text not null,course_title text not null,reviewer_name text not null,issued_at timestamptz not null default now()
);
create table public.audit_logs(id uuid primary key default gen_random_uuid(),actor_id uuid references public.profiles(id),action text not null,entity_id uuid,detail jsonb not null default '{}',created_at timestamptz not null default now());
create table public.rate_limits(key text primary key,window_start timestamptz not null default now(),hits integer not null default 1);

create function public.kw_has_role(wanted text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from user_roles where user_id=auth.uid() and role=wanted)
$$;
create function public.kw_can_edit(cid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select kw_has_role('admin') or (kw_has_role('instructor') and exists(select 1 from course_instructors where course_id=cid and user_id=auth.uid()))
$$;
create function public.kw_has_access(cid uuid,vid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from enrollments where user_id=auth.uid() and course_id=cid and version_id=vid and revoked_at is null and (expires_at is null or expires_at>now()))
$$;

-- Ordinary clients can only read through RLS. All business mutations go through authenticated server handlers.
do $$ declare t text; begin
 foreach t in array array['profiles','user_roles','categories','courses','course_instructors','course_versions','modules','assets','lessons','lesson_contents','lesson_attachments','orders','enrollments','payment_events','lesson_progress','playback_sessions','certificate_requests','certificates','audit_logs','rate_limits'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.categories,public.courses,public.course_versions,public.modules,public.lessons to anon;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or kw_has_role('admin') or exists(select 1 from course_instructors where user_id=id));
create policy role_read on public.user_roles for select to authenticated using(user_id=auth.uid() or kw_has_role('admin'));
create policy category_read on public.categories for select using(true);
create policy course_read on public.courses for select using(status='published' or kw_can_edit(id) or exists(select 1 from enrollments where course_id=id and user_id=auth.uid()));
create policy instructor_read on public.course_instructors for select to authenticated using(true);
create policy version_read on public.course_versions for select using(kw_can_edit(course_id) or kw_has_access(course_id,id) or exists(select 1 from courses where id=course_id and status='published' and published_version_id=course_versions.id));
create policy module_read on public.modules for select using(exists(select 1 from course_versions where id=version_id));
create policy lesson_read on public.lessons for select using(exists(select 1 from modules where id=module_id));
create policy content_read on public.lesson_contents for select to authenticated using(exists(select 1 from lessons l join modules m on m.id=l.module_id join course_versions v on v.id=m.version_id where l.id=lesson_id and (kw_can_edit(v.course_id) or kw_has_access(v.course_id,v.id))));
create policy attachment_read on public.lesson_attachments for select to authenticated using(exists(select 1 from lesson_contents where lesson_id=lesson_attachments.lesson_id));
create policy asset_read on public.assets for select to authenticated using(kw_can_edit(course_id));
create policy order_read on public.orders for select to authenticated using(user_id=auth.uid() or kw_has_role('admin'));
create policy enrollment_read on public.enrollments for select to authenticated using(user_id=auth.uid() or kw_can_edit(course_id));
create policy progress_read on public.lesson_progress for select to authenticated using(user_id=auth.uid() or exists(select 1 from lessons l join modules m on m.id=l.module_id join course_versions v on v.id=m.version_id where l.id=lesson_id and kw_can_edit(v.course_id)));
create policy request_read on public.certificate_requests for select to authenticated using(exists(select 1 from enrollments e where e.id=enrollment_id and (e.user_id=auth.uid() or kw_can_edit(e.course_id))));
create policy certificate_read on public.certificates for select to authenticated using(exists(select 1 from enrollments e where e.id=enrollment_id and (e.user_id=auth.uid() or kw_can_edit(e.course_id))));
create policy audit_read on public.audit_logs for select to authenticated using(kw_has_role('admin'));

-- Atomic, service-only procedures. No browser role may execute them.
create function public.kw_rate_limit(p_key text,p_max integer,p_seconds integer) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare r rate_limits; begin
 insert into rate_limits(key) values(p_key) on conflict(key) do update set
 hits=case when rate_limits.window_start<now()-make_interval(secs=>p_seconds) then 1 else rate_limits.hits+1 end,
 window_start=case when rate_limits.window_start<now()-make_interval(secs=>p_seconds) then now() else rate_limits.window_start end returning * into r;
 return r.hits<=p_max;
end $$;
create function public.kw_grant_enrollment(p_user uuid,p_course uuid,p_version uuid,p_days integer,p_order uuid,p_started timestamptz) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare eid uuid;begin
 insert into enrollments(user_id,course_id,version_id,order_id,started_at,expires_at)
 values(p_user,p_course,p_version,p_order,p_started,case when p_days is null then null else p_started+make_interval(days=>p_days) end)
 on conflict(user_id,course_id) do update set version_id=enrollments.version_id,
 order_id=case when excluded.started_at>=enrollments.started_at then excluded.order_id else enrollments.order_id end,
 started_at=greatest(enrollments.started_at,excluded.started_at),
 expires_at=case when enrollments.revoked_at is not null then excluded.expires_at when enrollments.expires_at is null or excluded.expires_at is null then null else greatest(enrollments.expires_at,excluded.expires_at) end,revoked_at=null
 returning id into eid;
 return eid;
end $$;
create function public.kw_enroll_free(p_user uuid,p_course uuid) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c courses;e enrollments;begin
 select * into c from courses where id=p_course for update;
 if not found or c.status<>'published' or c.price<>0 then raise exception 'Kelas gratis tidak tersedia';end if;
 select * into e from enrollments where user_id=p_user and course_id=p_course;
 if found and e.revoked_at is null and (e.expires_at is null or e.expires_at>now()) then return e.id;end if;
 return kw_grant_enrollment(p_user,c.id,c.published_version_id,c.access_days,null,now());
end $$;
create function public.kw_apply_payment(p_order uuid,p_reference text,p_amount integer,p_status text,p_paid_at timestamptz) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders;begin
 select * into o from orders where id=p_order for update;
 if not found or o.amount<>p_amount or o.provider_reference is distinct from p_reference then raise exception 'Referensi atau nominal pembayaran tidak cocok';end if;
 if p_status='paid' and (p_paid_at is null or p_paid_at>now()+interval '1 minute' or p_paid_at<o.created_at-interval '5 minutes') then raise exception 'Waktu pembayaran tidak valid';end if;
 if p_status not in ('paid','pending','expired','failed','refunded') then raise exception 'Status tidak dikenal';end if;
 insert into payment_events(order_id,event_key,status) values(o.id,p_reference||':'||p_status,p_status) on conflict(event_key) do nothing;
 if p_status='paid' and o.status not in ('paid','refunded') then
 update orders set status='paid',paid_at=p_paid_at where id=o.id;
 perform kw_grant_enrollment(o.user_id,o.course_id,o.version_id,o.access_days,o.id,p_paid_at);
 elsif p_status='refunded' and o.status='paid' then
 update orders set status='refunded' where id=o.id;
 update enrollments set revoked_at=now() where order_id=o.id;
 elsif o.status not in ('paid','refunded') and p_status<>'pending' then update orders set status=p_status where id=o.id;
 end if;
end $$;

create function public.kw_record_progress(p_user uuid,p_session uuid,p_seq integer,p_from numeric,p_to numeric,p_position numeric,p_seek boolean default false) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s playback_sessions;l lessons;v course_versions;m modules;e enrollments;r lesson_progress;elapsed numeric;combined jsonb;watched numeric;begin
 select * into s from playback_sessions where id=p_session and user_id=p_user for update;
 if not found or s.created_at<now()-interval '8 hours' then raise exception 'Sesi pemutar kedaluwarsa';end if;
 select * into l from lessons where id=s.lesson_id;
 select * into m from modules where id=l.module_id;select * into v from course_versions where id=m.version_id;
 select * into e from enrollments where user_id=p_user and course_id=v.course_id and version_id=v.id and revoked_at is null and (expires_at is null or expires_at>now());
 if not found then raise exception 'Akses kelas tidak aktif';end if;
 if p_seq<=s.sequence then select * into r from lesson_progress where user_id=p_user and lesson_id=l.id;return to_jsonb(r);end if;
 if p_seq<>s.sequence+1 or p_position<0 or p_position>l.duration_seconds+1 then raise exception 'Urutan progres tidak valid';end if;
 elapsed=extract(epoch from now()-s.last_seen);
 if not p_seek and (p_from<0 or p_to<p_from or p_to>l.duration_seconds+1 or abs(p_from-s.last_position)>2 or p_to-p_from>least(elapsed*2.1+0.5,35)) then raise exception 'Rentang tonton tidak valid';end if;
 update playback_sessions set sequence=p_seq,last_position=p_position,last_seen=now() where id=s.id;
 insert into lesson_progress(user_id,lesson_id) values(p_user,l.id) on conflict do nothing;
 select * into r from lesson_progress where user_id=p_user and lesson_id=l.id for update;
 combined=r.segments;
 if not p_seek and p_to>p_from then
 with ranges as(select (value->>0)::numeric a,(value->>1)::numeric b from jsonb_array_elements(r.segments||jsonb_build_array(jsonb_build_array(p_from,least(p_to,l.duration_seconds))))),
 running as(select *,max(b) over(order by a,b rows between unbounded preceding and 1 preceding) prev from ranges),
 grouped as(select *,sum(case when prev is null or a>prev then 1 else 0 end) over(order by a,b) grp from running),
 merged as(select min(a) a,max(b) b from grouped group by grp)
 select coalesce(jsonb_agg(jsonb_build_array(a,b) order by a),'[]'),coalesce(sum(b-a),0) into combined,watched from merged;
 else watched=r.watched_seconds;end if;
 update lesson_progress set segments=combined,watched_seconds=watched,last_position=p_position,
 completed_at=case when l.duration_seconds>0 and watched>=l.duration_seconds*0.9 then coalesce(completed_at,now()) else completed_at end,updated_at=now()
 where user_id=p_user and lesson_id=l.id returning * into r;
 return to_jsonb(r);
end $$;
create function public.kw_complete_reading(p_user uuid,p_lesson uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare cid uuid;vid uuid;begin
 select v.course_id,v.id into cid,vid from lessons l join modules m on m.id=l.module_id join course_versions v on v.id=m.version_id where l.id=p_lesson and l.kind='reading';
 if cid is null or not exists(select 1 from enrollments where user_id=p_user and course_id=cid and version_id=vid and revoked_at is null and (expires_at is null or expires_at>now())) then raise exception 'Bacaan tidak dapat diakses';end if;
 insert into lesson_progress(user_id,lesson_id,completed_at) values(p_user,p_lesson,now()) on conflict(user_id,lesson_id) do update set completed_at=coalesce(lesson_progress.completed_at,now());
end $$;
create function public.kw_request_certificate(p_user uuid,p_course uuid,p_note text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare e enrollments;rid uuid;begin
 select * into e from enrollments where user_id=p_user and course_id=p_course for update;
 if not found or e.revoked_at is not null or e.expires_at<=now() then raise exception 'Akses kelas tidak aktif';end if;
 if exists(select 1 from certificates where enrollment_id=e.id) then raise exception 'Sertifikat sudah terbit';end if;
 if not exists(select 1 from lessons l join modules m on m.id=l.module_id where m.version_id=e.version_id) or exists(
 select 1 from lessons l join modules m on m.id=l.module_id left join lesson_progress p on p.lesson_id=l.id and p.user_id=p_user where m.version_id=e.version_id and p.completed_at is null) then raise exception 'Selesaikan seluruh materi terlebih dahulu';end if;
 insert into certificate_requests(enrollment_id,note) values(e.id,p_note) returning id into rid;return rid;
end $$;
create function public.kw_review_certificate(p_actor uuid,p_request uuid,p_approve boolean,p_note text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare r certificate_requests;e enrollments;code uuid;begin
 select * into r from certificate_requests where id=p_request for update;
 if not found or r.status<>'pending' then raise exception 'Pengajuan tidak tersedia';end if;
 select * into e from enrollments where id=r.enrollment_id;
 if e.revoked_at is not null and p_approve then raise exception 'Akses peserta telah dicabut';end if;
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') and not (exists(select 1 from user_roles where user_id=p_actor and role='instructor') and exists(select 1 from course_instructors where user_id=p_actor and course_id=e.course_id)) then raise exception 'Tidak berwenang';end if;
 if not p_approve and length(trim(p_note))<3 then raise exception 'Alasan penolakan wajib diisi';end if;
 update certificate_requests set status=case when p_approve then 'approved' else 'rejected' end,review_note=p_note,reviewer_id=p_actor,reviewed_at=now() where id=r.id;
 if p_approve then
 insert into certificates(enrollment_id,request_id,learner_name,course_title,reviewer_name)
 select e.id,r.id,p.full_name,v.title,reviewer.full_name from profiles p,course_versions v,profiles reviewer where p.id=e.user_id and v.id=e.version_id and reviewer.id=p_actor returning certificates.code into code;
 end if;
 insert into audit_logs(actor_id,action,entity_id) values(p_actor,case when p_approve then 'certificate.approved' else 'certificate.rejected' end,p_request);
 return code;
end $$;

create function public.kw_create_course(p_actor uuid,p_slug text,p_title text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare cid uuid;begin
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') then raise exception 'Hanya admin';end if;
 insert into courses(slug,created_by) values(p_slug,p_actor) returning id into cid;
 insert into course_versions(course_id,title) values(cid,p_title);
 insert into audit_logs(actor_id,action,entity_id) values(p_actor,'course.created',cid);return cid;
end $$;
create function public.kw_publish(p_actor uuid,p_version uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v course_versions;cid uuid;begin
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') then raise exception 'Hanya admin';end if;
 select * into v from course_versions where id=p_version for update;cid=v.course_id;
 if v.status<>'submitted' then raise exception 'Draf harus diajukan dahulu';end if;
 if length(trim(v.description))<20 or v.category_id is null or v.cover_url is null or jsonb_array_length(v.outcomes)=0 then raise exception 'Lengkapi deskripsi, kategori, sampul, dan tujuan belajar';end if;
 if not exists(select 1 from course_instructors where course_id=cid) then raise exception 'Tetapkan pengajar dahulu';end if;
 if not exists(select 1 from lessons l join modules m on m.id=l.module_id where m.version_id=v.id) or exists(select 1 from modules m where m.version_id=v.id and not exists(select 1 from lessons l where l.module_id=m.id)) then raise exception 'Setiap modul perlu pelajaran';end if;
 if exists(select 1 from lessons l join modules m on m.id=l.module_id left join lesson_contents lc on lc.lesson_id=l.id left join assets a on a.id=lc.video_asset_id
 where m.version_id=v.id and ((l.kind='video' and (a.status is distinct from 'ready' or a.kind is distinct from 'video' or a.course_id<>cid or l.duration_seconds<=0)) or (l.kind='reading' and length(trim(coalesce(lc.body,'')))<10))) then raise exception 'Materi pelajaran belum lengkap';end if;
 update course_versions set status='retired' where course_id=cid and status='published';
 update course_versions set status='published',review_note=null where id=v.id;
 update courses set status='published',published_version_id=v.id where id=cid;
 insert into audit_logs(actor_id,action,entity_id) values(p_actor,'course.published',cid);
end $$;
create function public.kw_clone_revision(p_actor uuid,p_course uuid) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c courses;v course_versions;vid uuid;mid uuid;lid uuid;m modules;l lessons;begin
 if not exists(select 1 from user_roles where user_id=p_actor and role='admin') and not (exists(select 1 from user_roles where user_id=p_actor and role='instructor') and exists(select 1 from course_instructors where user_id=p_actor and course_id=p_course)) then raise exception 'Tidak berwenang';end if;
 select * into c from courses where id=p_course for update;
 select id into vid from course_versions where course_id=p_course and status in ('draft','submitted');if found then return vid;end if;
 select * into v from course_versions where id=c.published_version_id;
 insert into course_versions(course_id,title,subtitle,description,category_id,level,outcomes,requirements,cover_url)
 values(p_course,v.title,v.subtitle,v.description,v.category_id,v.level,v.outcomes,v.requirements,v.cover_url) returning id into vid;
 for m in select * from modules where version_id=v.id loop
 insert into modules(version_id,title,position) values(vid,m.title,m.position) returning id into mid;
 for l in select * from lessons where module_id=m.id loop
 insert into lessons(module_id,title,kind,position,duration_seconds) values(mid,l.title,l.kind,l.position,l.duration_seconds) returning id into lid;
 insert into lesson_contents(lesson_id,body,video_asset_id) select lid,body,video_asset_id from lesson_contents where lesson_id=l.id;
 insert into lesson_attachments(lesson_id,asset_id) select lid,asset_id from lesson_attachments where lesson_id=l.id;
 end loop;end loop;
 return vid;
end $$;
-- Catalog helpers are callable for RLS; business functions are service-role only.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'kw_%' or p.proname='on_new_user') loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 execute format('grant execute on function %s to service_role',f.signature);
 if f.proname in ('kw_has_role','kw_can_edit','kw_has_access') then execute format('grant execute on function %s to anon,authenticated',f.signature);end if;
 end loop;
end $$;
create index enrollments_user on public.enrollments(user_id);
create index modules_version on public.modules(version_id,position);
create index lessons_module on public.lessons(module_id,position);
create index versions_course on public.course_versions(course_id);
create index orders_user on public.orders(user_id,created_at desc);
commit;
