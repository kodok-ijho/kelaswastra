begin;

alter table public.orders
  add column if not exists payment_method text not null default 'doku_qris',
  add column if not exists transfer_reference_code text,
  add column if not exists buyer_email text,
  add column if not exists proof_object_key text,
  add column if not exists proof_mime_type text,
  add column if not exists proof_size_bytes integer,
  add column if not exists proof_uploaded_at timestamptz,
  add column if not exists proof_attempt_count integer not null default 0,
  add column if not exists sender_name text,
  add column if not exists sender_bank text,
  add column if not exists transfer_amount_claimed integer,
  add column if not exists transfer_date date,
  add column if not exists transfer_note text,
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text,
  add column if not exists rejection_reason text,
  add column if not exists approval_email_status text,
  add column if not exists approval_email_sent_at timestamptz,
  add column if not exists approval_email_error text,
  add column if not exists rejection_email_status text,
  add column if not exists rejection_email_sent_at timestamptz,
  add column if not exists rejection_email_error text;

alter table public.orders
  drop constraint if exists orders_status_check;

alter table public.orders
  add constraint orders_status_check check (
    status in (
      'pending',
      'paid',
      'expired',
      'failed',
      'refunded',
      'awaiting_transfer',
      'pending_verification',
      'verified',
      'rejected'
    )
  );

alter table public.orders
  drop constraint if exists orders_payment_method_check;

alter table public.orders
  add constraint orders_payment_method_check check (
    payment_method in ('doku_qris', 'manual_transfer')
  );

alter table public.orders
  drop constraint if exists orders_email_status_check;

alter table public.orders
  add constraint orders_email_status_check check (
    (approval_email_status is null or approval_email_status in ('pending', 'sent', 'failed', 'skipped'))
    and (rejection_email_status is null or rejection_email_status in ('pending', 'sent', 'failed', 'skipped'))
  );

alter table public.orders
  drop constraint if exists orders_proof_bounds_check;

alter table public.orders
  add constraint orders_proof_bounds_check check (
    proof_attempt_count >= 0
    and (proof_size_bytes is null or proof_size_bytes > 0)
    and (transfer_amount_claimed is null or (transfer_amount_claimed > 0 and transfer_amount_claimed <= 100000000))
  );

create unique index if not exists orders_transfer_reference_code_key
  on public.orders(transfer_reference_code)
  where transfer_reference_code is not null;

create unique index if not exists one_active_order
  on public.orders(user_id, course_id)
  where status in ('pending', 'awaiting_transfer', 'pending_verification');

create index if not exists orders_manual_review_idx
  on public.orders(payment_method, status, created_at desc);

create table if not exists public.manual_transfer_proof_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  attempt_number integer not null check (attempt_number > 0),
  object_key text not null unique,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  sender_name text not null,
  sender_bank text not null,
  transfer_amount_claimed integer not null check (transfer_amount_claimed > 0 and transfer_amount_claimed <= 100000000),
  transfer_date date not null,
  transfer_note text not null default '',
  uploaded_at timestamptz not null default now(),
  unique(order_id, attempt_number)
);

alter table public.manual_transfer_proof_attempts enable row level security;
revoke all on public.manual_transfer_proof_attempts from anon, authenticated;
grant select on public.manual_transfer_proof_attempts to authenticated;
grant all on public.manual_transfer_proof_attempts to service_role;

drop policy if exists manual_transfer_attempts_read on public.manual_transfer_proof_attempts;
create policy manual_transfer_attempts_read
  on public.manual_transfer_proof_attempts
  for select
  to authenticated
  using (user_id = auth.uid() or kw_private.kw_has_role('admin'));

create or replace function public.submit_manual_transfer_proof(
  p_user uuid,
  p_order uuid,
  p_object_key text,
  p_mime_type text,
  p_size_bytes integer,
  p_sender_name text,
  p_sender_bank text,
  p_transfer_amount_claimed integer,
  p_transfer_date date,
  p_transfer_note text default '',
  p_max_attempts integer default 5
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o orders;
  next_attempt integer;
begin
  select * into o from orders where id = p_order for update;
  if not found or o.user_id <> p_user then
    raise exception 'Pesanan tidak ditemukan';
  end if;
  if o.payment_method <> 'manual_transfer' then
    raise exception 'Pesanan ini bukan metode transfer bank manual';
  end if;
  if o.status not in ('awaiting_transfer', 'rejected') then
    raise exception 'Bukti transfer tidak dapat diunggah pada status pesanan saat ini';
  end if;
  if o.expires_at <= now() then
    update orders set status = 'expired' where id = o.id;
    raise exception 'Batas waktu pembayaran sudah berakhir. Silakan buat pesanan baru';
  end if;
  if o.proof_attempt_count >= greatest(1, coalesce(p_max_attempts, 5)) then
    raise exception 'Batas percobaan unggah bukti transfer telah tercapai';
  end if;
  if left(p_object_key, length('payment-proofs/' || p_user::text || '/' || p_order::text || '/'))
     <> ('payment-proofs/' || p_user::text || '/' || p_order::text || '/') then
    raise exception 'Lokasi berkas bukti transfer tidak valid';
  end if;
  if p_mime_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then
    raise exception 'Format bukti transfer tidak didukung';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'Ukuran bukti transfer tidak valid';
  end if;
  if length(trim(coalesce(p_sender_name, ''))) < 2 or length(trim(coalesce(p_sender_bank, ''))) < 2 then
    raise exception 'Nama pengirim dan bank pengirim wajib diisi';
  end if;
  if p_transfer_amount_claimed is null or p_transfer_amount_claimed <= 0 or p_transfer_amount_claimed > 100000000 then
    raise exception 'Nominal transfer tidak valid';
  end if;
  if p_transfer_date is null then
    raise exception 'Tanggal transfer wajib diisi';
  end if;

  next_attempt = o.proof_attempt_count + 1;

  insert into manual_transfer_proof_attempts(
    order_id,
    user_id,
    attempt_number,
    object_key,
    mime_type,
    size_bytes,
    sender_name,
    sender_bank,
    transfer_amount_claimed,
    transfer_date,
    transfer_note
  )
  values (
    o.id,
    p_user,
    next_attempt,
    p_object_key,
    p_mime_type,
    p_size_bytes,
    trim(p_sender_name),
    trim(p_sender_bank),
    p_transfer_amount_claimed,
    p_transfer_date,
    trim(coalesce(p_transfer_note, ''))
  );

  update orders
  set
    status = 'pending_verification',
    proof_object_key = p_object_key,
    proof_mime_type = p_mime_type,
    proof_size_bytes = p_size_bytes,
    proof_uploaded_at = now(),
    proof_attempt_count = next_attempt,
    sender_name = trim(p_sender_name),
    sender_bank = trim(p_sender_bank),
    transfer_amount_claimed = p_transfer_amount_claimed,
    transfer_date = p_transfer_date,
    transfer_note = trim(coalesce(p_transfer_note, '')),
    rejection_reason = null
  where id = o.id
  returning * into o;

  insert into audit_logs(actor_id, action, entity_id, detail)
  values (
    p_user,
    'manual_transfer.proof_submitted',
    o.id,
    jsonb_build_object(
      'attempt', next_attempt,
      'object_key', p_object_key,
      'mime_type', p_mime_type,
      'size_bytes', p_size_bytes,
      'claimed_amount', p_transfer_amount_claimed,
      'order_amount', o.amount
    )
  );

  return to_jsonb(o);
end $$;

create or replace function public.verify_manual_transfer_order(
  p_actor uuid,
  p_order uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o orders;
  existing_enrollment enrollments;
  prior_revoked boolean := false;
  eid uuid;
  verified_at timestamptz := now();
begin
  if not exists(select 1 from user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'Hanya admin';
  end if;

  select * into o from orders where id = p_order for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan';
  end if;
  if o.payment_method <> 'manual_transfer' then
    raise exception 'Pesanan ini bukan metode transfer bank manual';
  end if;

  -- Idempotent if already verified by a previous admin click / race
  if o.status = 'verified' then
    select id into eid from enrollments where user_id = o.user_id and course_id = o.course_id;
    return jsonb_build_object(
      'order', to_jsonb(o),
      'enrollment_id', eid,
      'already_verified', true
    );
  end if;

  if o.status <> 'pending_verification' then
    raise exception 'Hanya pesanan berstatus menunggu verifikasi yang dapat disetujui';
  end if;
  if o.proof_object_key is null then
    raise exception 'Bukti transfer belum tersedia pada pesanan ini';
  end if;

  select * into existing_enrollment
  from enrollments
  where user_id = o.user_id and course_id = o.course_id
  for update;
  if found and existing_enrollment.revoked_at is not null then
    prior_revoked := true;
  end if;

  update orders
  set
    status = 'verified',
    paid_at = verified_at,
    reviewed_by = p_actor,
    reviewed_at = verified_at,
    review_note = nullif(trim(coalesce(p_note, '')), ''),
    rejection_reason = null,
    approval_email_status = coalesce(approval_email_status, 'pending')
  where id = o.id
  returning * into o;

  eid := kw_grant_enrollment(o.user_id, o.course_id, o.version_id, o.access_days, o.id, verified_at);

  insert into audit_logs(actor_id, action, entity_id, detail)
  values (
    p_actor,
    'manual_transfer.verified',
    o.id,
    jsonb_build_object(
      'user_id', o.user_id,
      'course_id', o.course_id,
      'enrollment_id', eid,
      'amount', o.amount,
      'claimed_amount', o.transfer_amount_claimed,
      'reference_code', o.transfer_reference_code,
      'note', nullif(trim(coalesce(p_note, '')), ''),
      'prior_enrollment_was_revoked', prior_revoked
    )
  );

  return jsonb_build_object(
    'order', to_jsonb(o),
    'enrollment_id', eid,
    'already_verified', false
  );
end $$;

create or replace function public.reject_manual_transfer_order(
  p_actor uuid,
  p_order uuid,
  p_reason text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o orders;
  clean_reason text := trim(coalesce(p_reason, ''));
begin
  if not exists(select 1 from user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'Hanya admin';
  end if;
  if length(clean_reason) < 5 then
    raise exception 'Alasan penolakan wajib diisi minimal 5 karakter';
  end if;

  select * into o from orders where id = p_order for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan';
  end if;
  if o.payment_method <> 'manual_transfer' then
    raise exception 'Pesanan ini bukan metode transfer bank manual';
  end if;
  if o.status <> 'pending_verification' then
    raise exception 'Hanya pesanan berstatus menunggu verifikasi yang dapat ditolak';
  end if;

  update orders
  set
    status = 'rejected',
    reviewed_by = p_actor,
    reviewed_at = now(),
    rejection_reason = clean_reason,
    review_note = nullif(trim(coalesce(p_note, '')), ''),
    rejection_email_status = 'pending',
    rejection_email_error = null
  where id = o.id
  returning * into o;

  insert into audit_logs(actor_id, action, entity_id, detail)
  values (
    p_actor,
    'manual_transfer.rejected',
    o.id,
    jsonb_build_object(
      'user_id', o.user_id,
      'course_id', o.course_id,
      'reference_code', o.transfer_reference_code,
      'reason', clean_reason,
      'note', nullif(trim(coalesce(p_note, '')), '')
    )
  );

  return to_jsonb(o);
end $$;

revoke all on function public.submit_manual_transfer_proof(uuid, uuid, text, text, integer, text, text, integer, date, text, integer) from public, anon, authenticated;
grant execute on function public.submit_manual_transfer_proof(uuid, uuid, text, text, integer, text, text, integer, date, text, integer) to service_role;

revoke all on function public.verify_manual_transfer_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.verify_manual_transfer_order(uuid, uuid, text) to service_role;

revoke all on function public.reject_manual_transfer_order(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.reject_manual_transfer_order(uuid, uuid, text, text) to service_role;

commit;
