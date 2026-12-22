begin;

alter table public.orders
  add column if not exists sender_phone text;

alter table public.manual_transfer_proof_attempts
  add column if not exists sender_phone text;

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
  p_transfer_note text,
  p_max_attempts integer,
  p_sender_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o orders;
  clean_phone text := nullif(trim(coalesce(p_sender_phone, '')), '');
begin
  perform public.submit_manual_transfer_proof(
    p_user,
    p_order,
    p_object_key,
    p_mime_type,
    p_size_bytes,
    p_sender_name,
    p_sender_bank,
    p_transfer_amount_claimed,
    p_transfer_date,
    p_transfer_note,
    p_max_attempts
  );

  if clean_phone is not null then
    update public.orders
    set sender_phone = clean_phone
    where id = p_order;

    update public.manual_transfer_proof_attempts
    set sender_phone = clean_phone
    where order_id = p_order
      and object_key = p_object_key;
  end if;

  select * into o from public.orders where id = p_order;
  return to_jsonb(o);
end $$;

revoke all on function public.submit_manual_transfer_proof(uuid, uuid, text, text, integer, text, text, integer, date, text, integer, text) from public, anon, authenticated;
grant execute on function public.submit_manual_transfer_proof(uuid, uuid, text, text, integer, text, text, integer, date, text, integer, text) to service_role;

commit;
