-- ph_queue_sale_receipt: "Send to Telegram" for a pharmacy sale receipt (M-next "Telegram receipt").
-- The app renders the receipt text with the receipt kit (renderTelegramText, same data as the paper)
-- and passes it here. This function only queues it, and only when:
--   * the sale belongs to the caller's business and has a receipt number,
--   * the sale has a customer who has bound Telegram (customers.telegram_chat_id),
--   * the text names that receipt number (so it cannot be swapped for another message),
--   * the sale has been sent fewer than 3 times (no spamming a customer).
-- Queues through private.bot_queue_notification, the one internal queue path (clients still
-- cannot insert into notifications). Every send is logged in ph_receipt_sends.

create table public.ph_receipt_sends (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  sent_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index ph_receipt_sends_sale_idx on public.ph_receipt_sends (tenant_id, sale_id);
create index ph_receipt_sends_notification_idx on public.ph_receipt_sends (notification_id);
alter table public.ph_receipt_sends enable row level security;
create policy ph_receipt_sends_select on public.ph_receipt_sends
  for select to authenticated using (tenant_id = (select private.current_tenant()));
revoke all on public.ph_receipt_sends from anon;
revoke insert, update, delete on public.ph_receipt_sends from authenticated;
grant select on public.ph_receipt_sends to authenticated;

create or replace function private.ph_queue_sale_receipt_impl(p_sale uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_chat text;
  v_no text;
  v_sent int;
  v_id uuid;
begin
  select c.telegram_chat_id into v_chat
    from public.sales s left join public.customers c on c.id = s.customer_id and c.tenant_id = s.tenant_id
   where s.id = p_sale and s.tenant_id = v_tenant;
  if not found then raise exception 'sale_not_found' using errcode = 'P0002'; end if;
  if v_chat is null or btrim(v_chat) = '' then raise exception 'customer_not_bound' using errcode = '22023'; end if;

  select r.receipt_no into v_no from public.ph_sale_receipts r where r.sale_id = p_sale and r.tenant_id = v_tenant;
  if v_no is null then raise exception 'no_receipt_no' using errcode = '22023'; end if;
  if p_body is null or length(p_body) > 3500 or strpos(p_body, v_no) = 0 then
    raise exception 'bad_body' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ph_receipt_send:' || p_sale::text, 0));
  select count(*) into v_sent from public.ph_receipt_sends x where x.sale_id = p_sale and x.tenant_id = v_tenant;
  if v_sent >= 3 then raise exception 'send_limit' using errcode = '22023'; end if;

  v_id := private.bot_queue_notification(v_tenant, 'telegram', v_chat, p_body);
  insert into public.ph_receipt_sends (tenant_id, sale_id, notification_id, sent_by)
    values (v_tenant, p_sale, v_id, auth.uid());
  return v_id;
end $$;
revoke all on function private.ph_queue_sale_receipt_impl(uuid, text) from public, anon, authenticated;
grant execute on function private.ph_queue_sale_receipt_impl(uuid, text) to authenticated;

create or replace function public.ph_queue_sale_receipt(p_sale uuid, p_body text)
returns uuid
language sql
security invoker
set search_path = public, private
as $$ select private.ph_queue_sale_receipt_impl(p_sale, p_body) $$;
revoke all on function public.ph_queue_sale_receipt(uuid, text) from public, anon;
grant execute on function public.ph_queue_sale_receipt(uuid, text) to authenticated;
