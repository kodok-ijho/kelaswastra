begin;

alter table public.courses
  add column if not exists discount_type text,
  add column if not exists discount_value integer,
  add column if not exists discount_period_mode text,
  add column if not exists discount_duration_days integer,
  add column if not exists discount_starts_at timestamptz,
  add column if not exists discount_ends_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'courses_discount_valid'
  ) then
    alter table public.courses
      add constraint courses_discount_valid check (
        (
          discount_type is null
          and discount_value is null
          and discount_period_mode is null
          and discount_duration_days is null
          and discount_starts_at is null
          and discount_ends_at is null
        )
        or (
          price > 0
          and (
            (discount_type = 'percent' and discount_value between 1 and 100)
            or (discount_type = 'fixed_price' and discount_value >= 0 and discount_value < price)
          )
          and discount_starts_at is not null
          and discount_ends_at is not null
          and discount_ends_at > discount_starts_at
          and (
            (discount_period_mode = 'duration' and discount_duration_days between 1 and 3650)
            or (discount_period_mode = 'date_range' and discount_duration_days is null)
          )
        )
      );
  end if;
end $$;

create or replace function public.kw_effective_price(c public.courses, p_now timestamptz default now())
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if c.price > 0
     and c.discount_type is not null
     and c.discount_value is not null
     and c.discount_starts_at is not null
     and c.discount_ends_at is not null
     and p_now >= c.discount_starts_at
     and p_now <= c.discount_ends_at then
    if c.discount_type = 'percent' then
      return greatest(0, least(c.price, round((c.price::numeric * (100 - c.discount_value)) / 100)::integer));
    elsif c.discount_type = 'fixed_price' then
      return greatest(0, least(c.price, c.discount_value));
    end if;
  end if;
  return c.price;
end $$;

create or replace function public.kw_enroll_free(p_user uuid, p_course uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c courses;
  e enrollments;
begin
  select * into c from courses where id = p_course for update;
  if not found or c.status <> 'published' or kw_effective_price(c, now()) <> 0 then
    raise exception 'Kelas gratis tidak tersedia';
  end if;
  select * into e from enrollments where user_id = p_user and course_id = p_course;
  if found and e.revoked_at is null and (e.expires_at is null or e.expires_at > now()) then
    return e.id;
  end if;
  return kw_grant_enrollment(p_user, c.id, c.published_version_id, c.access_days, null, now());
end $$;

create or replace function public.kw_course_settings(
  p_actor uuid,
  p_course uuid,
  p_price integer,
  p_days integer,
  p_instructors uuid[],
  p_archived boolean,
  p_discount_type text,
  p_discount_value integer,
  p_discount_period_mode text,
  p_discount_duration_days integer,
  p_discount_starts_at timestamptz,
  p_discount_ends_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists(select 1 from user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'Hanya admin';
  end if;
  perform 1 from courses where id = p_course for update;
  if not found then
    raise exception 'Kelas tidak ditemukan';
  end if;

  if p_discount_type is not null then
    if p_price <= 0 then
      raise exception 'Diskon hanya berlaku untuk kelas berbayar';
    end if;
    if p_discount_type = 'percent' and (p_discount_value is null or p_discount_value < 1 or p_discount_value > 100) then
      raise exception 'Persentase diskon harus antara 1 sampai 100';
    end if;
    if p_discount_type = 'fixed_price' and (p_discount_value is null or p_discount_value < 0 or p_discount_value >= p_price) then
      raise exception 'Harga diskon harus lebih rendah dari harga normal';
    end if;
    if p_discount_starts_at is null or p_discount_ends_at is null or p_discount_ends_at <= p_discount_starts_at then
      raise exception 'Periode diskon tidak valid';
    end if;
    if p_discount_period_mode = 'duration' and (p_discount_duration_days is null or p_discount_duration_days < 1 or p_discount_duration_days > 3650) then
      raise exception 'Durasi diskon harus antara 1 sampai 3650 hari';
    end if;
    if p_discount_period_mode not in ('duration', 'date_range') then
      raise exception 'Mode periode diskon tidak valid';
    end if;
  end if;

  update courses
  set
    discount_type = null,
    discount_value = null,
    discount_period_mode = null,
    discount_duration_days = null,
    discount_starts_at = null,
    discount_ends_at = null
  where id = p_course;

  perform public.kw_course_settings(
    p_actor,
    p_course,
    p_price,
    p_days,
    p_instructors,
    p_archived
  );

  if p_discount_type is not null then
    update courses
    set
      discount_type = p_discount_type,
      discount_value = p_discount_value,
      discount_period_mode = p_discount_period_mode,
      discount_duration_days = case
        when p_discount_period_mode = 'duration' then p_discount_duration_days
        else null
      end,
      discount_starts_at = p_discount_starts_at,
      discount_ends_at = p_discount_ends_at
    where id = p_course;
  end if;

  insert into audit_logs(actor_id, action, entity_id, detail)
  values (
    p_actor,
    'course.discount_settings',
    p_course,
    jsonb_build_object(
      'price', p_price,
      'discount_type', p_discount_type,
      'discount_value', p_discount_value,
      'discount_period_mode', p_discount_period_mode,
      'discount_duration_days', p_discount_duration_days,
      'discount_starts_at', p_discount_starts_at,
      'discount_ends_at', p_discount_ends_at
    )
  );
end $$;

revoke all on function public.kw_effective_price(public.courses, timestamptz) from public, anon, authenticated;
grant execute on function public.kw_effective_price(public.courses, timestamptz) to service_role;

revoke all on function public.kw_enroll_free(uuid, uuid) from public, anon, authenticated;
grant execute on function public.kw_enroll_free(uuid, uuid) to service_role;

revoke all on function public.kw_course_settings(uuid, uuid, integer, integer, uuid[], boolean, text, integer, text, integer, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.kw_course_settings(uuid, uuid, integer, integer, uuid[], boolean, text, integer, text, integer, timestamptz, timestamptz) to service_role;

commit;
