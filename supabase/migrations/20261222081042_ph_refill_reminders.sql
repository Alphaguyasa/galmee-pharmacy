-- ph_refill_reminders: "remind me when my medicine is due", only for customers who said yes.
--
-- ph_refill_consents: one row per customer of the pharmacy who agreed at the counter to get a
--   reminder (given_at/given_by); saying stop sets withdrawn_at/withdrawn_by. Any member of the
--   business may record either answer, because it is the customer's answer, not a staff choice.
-- ph_refill_reminders: log of reminders queued (customer, item, notification), read by the business.
-- ph_set_refill_consent(customer, on): records yes / stop.
-- ph_queue_refill_reminder(customer, item, body): queues one reminder when
--   * the customer belongs to the caller's business and consent is active,
--   * the item belongs to the business and the text names it (in any of its three names), so the
--     button cannot be used to send arbitrary messages,
--   * no reminder for the same customer and item went out in the last 7 days,
--   * the customer has Telegram (preferred) or a phone number (SMS rows wait in the queue until
--     SMS is switched on, as all SMS do).
-- Sent as persona 'customer', class 'hint', so the sender's customer budget (1 a day, folding the
-- rest into the next message) applies.

create table public.ph_refill_consents (
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  given_at timestamptz not null default now(),
  given_by uuid not null default auth.uid(),
  withdrawn_at timestamptz,
  withdrawn_by uuid,
  primary key (tenant_id, customer_id)
);
create index ph_refill_consents_customer_idx on public.ph_refill_consents (customer_id);
alter table public.ph_refill_consents enable row level security;
create policy ph_refill_consents_select on public.ph_refill_consents
  for select to authenticated using (tenant_id = (select private.current_tenant()));
revoke all on public.ph_refill_consents from anon;
revoke insert, update, delete, truncate, references, trigger on public.ph_refill_consents from authenticated;
grant select on public.ph_refill_consents to authenticated;

create table public.ph_refill_reminders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel text not null check (channel in ('telegram', 'sms')),
  sent_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index ph_refill_reminders_lookup_idx on public.ph_refill_reminders (tenant_id, customer_id, item_id, created_at desc);
create index ph_refill_reminders_customer_idx on public.ph_refill_reminders (customer_id);
create index ph_refill_reminders_item_idx on public.ph_refill_reminders (item_id);
create index ph_refill_reminders_notification_idx on public.ph_refill_reminders (notification_id);
alter table public.ph_refill_reminders enable row level security;
create policy ph_refill_reminders_select on public.ph_refill_reminders
  for select to authenticated using (tenant_id = (select private.current_tenant()));
revoke all on public.ph_refill_reminders from anon;
revoke insert, update, delete, truncate, references, trigger on public.ph_refill_reminders from authenticated;
grant select on public.ph_refill_reminders to authenticated;

create or replace function private.ph_set_refill_consent_impl(p_customer uuid, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.core_require_tenant();
begin
  if p_on is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if not exists (select 1 from public.customers c where c.id = p_customer and c.tenant_id = v_tenant) then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;
  if p_on then
    insert into public.ph_refill_consents (tenant_id, customer_id, given_at, given_by)
      values (v_tenant, p_customer, now(), auth.uid())
    on conflict (tenant_id, customer_id) do update
      set given_at = case when public.ph_refill_consents.withdrawn_at is null then public.ph_refill_consents.given_at else now() end,
          given_by = case when public.ph_refill_consents.withdrawn_at is null then public.ph_refill_consents.given_by else auth.uid() end,
          withdrawn_at = null, withdrawn_by = null;
  else
    update public.ph_refill_consents
       set withdrawn_at = now(), withdrawn_by = auth.uid()
     where tenant_id = v_tenant and customer_id = p_customer and withdrawn_at is null;
  end if;
  return p_on;
end $$;
revoke all on function private.ph_set_refill_consent_impl(uuid, boolean) from public, anon, authenticated;
grant execute on function private.ph_set_refill_consent_impl(uuid, boolean) to authenticated;

create or replace function public.ph_set_refill_consent(p_customer uuid, p_on boolean)
returns boolean
language sql
security invoker
set search_path = public, private
as $$ select private.ph_set_refill_consent_impl(p_customer, p_on) $$;
revoke all on function public.ph_set_refill_consent(uuid, boolean) from public, anon;
grant execute on function public.ph_set_refill_consent(uuid, boolean) to authenticated;

create or replace function private.ph_queue_refill_reminder_impl(p_customer uuid, p_item uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_chat text;
  v_phone text;
  v_names text[];
  v_channel text;
  v_to text;
  v_id uuid;
begin
  select c.telegram_chat_id, regexp_replace(coalesce(c.phone, ''), '[\s-]', '', 'g')
    into v_chat, v_phone
    from public.customers c where c.id = p_customer and c.tenant_id = v_tenant;
  if not found then raise exception 'customer_not_found' using errcode = 'P0002'; end if;

  select array_remove(array[nullif(btrim(i.name_en), ''), nullif(btrim(i.name_am), ''), nullif(btrim(i.name_om), '')], null)
    into v_names
    from public.items i where i.id = p_item and i.tenant_id = v_tenant;
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;

  if not exists (select 1 from public.ph_refill_consents k
                  where k.tenant_id = v_tenant and k.customer_id = p_customer and k.withdrawn_at is null) then
    raise exception 'no_consent' using errcode = '22023';
  end if;

  if p_body is null or length(btrim(p_body)) = 0 or length(p_body) > 600
     or not exists (select 1 from unnest(v_names) n where strpos(p_body, n) > 0) then
    raise exception 'bad_body' using errcode = '22023';
  end if;

  if v_chat is not null and v_chat ~ '^-?[0-9]{1,20}$' then
    v_channel := 'telegram'; v_to := v_chat;
  elsif v_phone ~ '^\+?[0-9]{9,15}$' then
    v_channel := 'sms'; v_to := v_phone;
  else
    raise exception 'no_contact' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ph_refill:' || v_tenant::text || ':' || p_customer::text || ':' || p_item::text, 0));
  if exists (select 1 from public.ph_refill_reminders r
              where r.tenant_id = v_tenant and r.customer_id = p_customer and r.item_id = p_item
                and r.created_at > now() - interval '7 days') then
    raise exception 'recently_sent' using errcode = '22023';
  end if;

  v_id := private.bot_queue_notification(v_tenant, v_channel, v_to, p_body, 'hint', 'customer');
  insert into public.ph_refill_reminders (tenant_id, customer_id, item_id, notification_id, channel, sent_by)
    values (v_tenant, p_customer, p_item, v_id, v_channel, auth.uid());
  return jsonb_build_object('id', v_id, 'channel', v_channel);
end $$;
revoke all on function private.ph_queue_refill_reminder_impl(uuid, uuid, text) from public, anon, authenticated;
grant execute on function private.ph_queue_refill_reminder_impl(uuid, uuid, text) to authenticated;

create or replace function public.ph_queue_refill_reminder(p_customer uuid, p_item uuid, p_body text)
returns jsonb
language sql
security invoker
set search_path = public, private
as $$ select private.ph_queue_refill_reminder_impl(p_customer, p_item, p_body) $$;
revoke all on function public.ph_queue_refill_reminder(uuid, uuid, text) from public, anon;
grant execute on function public.ph_queue_refill_reminder(uuid, uuid, text) to authenticated;
