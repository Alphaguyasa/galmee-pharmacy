-- What the business owes to its suppliers: goods taken on credit (a bill) and money paid to them.
--
-- * One row per event, never edited or deleted; a wrong one is struck out with a reason and stays readable.
-- * Owner and managers only, reading too: it shows what goods cost and what the business owes. Staff see nothing.
-- * A payment may be more than what is owed: the rest is an advance the supplier still has to deliver for.
-- * Safe to repeat with the same client_ref.
-- * The suppliers themselves are the ones the purchase orders already use (ph_suppliers); that table is not changed. Staff see
--   its names as before, and through the balance view nothing else: the money is only in ph_supplier_entries.

create table public.ph_supplier_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  supplier_id uuid not null,
  kind text not null check (kind in ('bill', 'payment')),
  amount numeric(14,2) not null check (amount > 0),
  day date not null,
  due_date date,
  method public.pay_method,
  note text check (char_length(note) <= 200),
  client_ref uuid not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  void_reason text check (char_length(btrim(void_reason)) between 3 and 200),
  voided_by uuid,
  voided_at timestamptz,
  unique (tenant_id, client_ref),
  foreign key (tenant_id, supplier_id) references public.ph_suppliers(tenant_id, id) on delete cascade,  -- nobody may delete a supplier in the app; the demo reset does
  check ((kind = 'payment') = (method is not null)),
  check (due_date is null or (kind = 'bill' and due_date >= day)),
  check ((void_reason is null) = (voided_at is null) and (voided_by is null) = (voided_at is null))
);
create index ph_supplier_entries_supplier_idx on public.ph_supplier_entries (tenant_id, supplier_id, day);
create index ph_supplier_entries_day_idx on public.ph_supplier_entries (tenant_id, day);

alter table public.ph_supplier_entries enable row level security;
revoke all on public.ph_supplier_entries from anon;
revoke insert, update, delete, truncate on public.ph_supplier_entries from authenticated;
grant select on public.ph_supplier_entries to authenticated;
create policy ph_supplier_entries_sel on public.ph_supplier_entries for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role())::text in ('owner', 'manager'));

-- What is owed to each supplier now, and the first bill that payments (oldest bill first) do not cover yet.
create view public.ph_supplier_balances with (security_invoker = true) as
with live as (
  select e.supplier_id, e.kind, e.amount, e.day, e.due_date, e.created_at, e.id from public.ph_supplier_entries e where e.voided_at is null
), sums as (
  select supplier_id, coalesce(sum(amount) filter (where kind = 'bill'), 0) as billed, coalesce(sum(amount) filter (where kind = 'payment'), 0) as paid, max(day) as last_day
  from live group by supplier_id
), bills as (
  select l.supplier_id, l.day, l.due_date, sum(l.amount) over (partition by l.supplier_id order by l.day, l.created_at, l.id) as upto
  from live l where l.kind = 'bill'
), open_bills as (
  select b.supplier_id, min(b.day) as oldest_open_day, min(b.due_date) as next_due
  from bills b join sums s using (supplier_id) where b.upto > s.paid group by b.supplier_id
)
select s.id as supplier_id, s.tenant_id, s.name, s.phone, s.active, coalesce(m.billed - m.paid, 0)::numeric(14,2) as balance,
       o.oldest_open_day, o.next_due, m.last_day
from public.ph_suppliers s left join sums m on m.supplier_id = s.id left join open_bills o on o.supplier_id = s.id
where (select private.current_app_role())::text in ('owner', 'manager');
revoke all on public.ph_supplier_balances from public, anon, authenticated;
grant select on public.ph_supplier_balances to authenticated;

create function private.ph_supplier_entry(p_supplier uuid, p_kind text, p_amount numeric, p_client_ref uuid, p_day date, p_due date, p_method public.pay_method, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_today date := (now() at time zone 'Africa/Addis_Ababa')::date; v_day date := coalesce(p_day, (now() at time zone 'Africa/Addis_Ababa')::date); v_old public.ph_supplier_entries%rowtype; v_id uuid;
begin
  if private.current_app_role()::text not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_client_ref is null then raise exception 'client_ref_required' using errcode = '22023'; end if;
  if p_kind is null or p_kind not in ('bill', 'payment') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999 or p_amount <> round(p_amount, 2) then raise exception 'bad_amount' using errcode = '22023'; end if;
  perform 1 from public.ph_suppliers s where s.id = p_supplier and s.tenant_id = v_tenant;
  if not found then raise exception 'supplier_not_found' using errcode = 'P0002'; end if;
  -- Bills of old paper books may be a year old; nothing is written down for a day to come.
  if v_day > v_today or v_day < v_today - 366 then raise exception 'bad_day' using errcode = '22023'; end if;
  if p_kind = 'bill' and p_due is not null and (p_due < v_day or p_due > v_today + 366) then raise exception 'bad_due' using errcode = '22023'; end if;
  if p_kind = 'payment' and p_method is null then raise exception 'method_required' using errcode = '22023'; end if;
  insert into public.ph_supplier_entries(tenant_id, supplier_id, kind, amount, day, due_date, method, note, client_ref)
    values (v_tenant, p_supplier, p_kind, p_amount, v_day, case when p_kind = 'bill' then p_due end, case when p_kind = 'payment' then p_method end, nullif(btrim(p_note), ''), p_client_ref)
    on conflict (tenant_id, client_ref) do nothing returning id into v_id;
  if v_id is not null then return v_id; end if;
  select * into v_old from public.ph_supplier_entries e where e.tenant_id = v_tenant and e.client_ref = p_client_ref;
  if v_old.supplier_id <> p_supplier or v_old.kind <> p_kind or v_old.amount <> p_amount then raise exception 'client_ref_reused' using errcode = '22023'; end if;
  return v_old.id;
end $$;

create function private.ph_supplier_void(p_entry uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_at timestamptz;
begin
  if private.current_app_role()::text not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required' using errcode = '22023'; end if;
  select e.voided_at into v_at from public.ph_supplier_entries e where e.id = p_entry and e.tenant_id = v_tenant for update;
  if not found then raise exception 'entry_not_found' using errcode = 'P0002'; end if;
  if v_at is null then
    update public.ph_supplier_entries set void_reason = btrim(p_reason), voided_by = auth.uid(), voided_at = now() where id = p_entry;
  end if;
  return p_entry;
end $$;

create function public.ph_supplier_entry(p_supplier uuid, p_kind text, p_amount numeric, p_client_ref uuid, p_day date default null, p_due date default null, p_method public.pay_method default null, p_note text default null)
returns uuid language sql security invoker set search_path = '' as $$ select private.ph_supplier_entry(p_supplier, p_kind, p_amount, p_client_ref, p_day, p_due, p_method, p_note) $$;
create function public.ph_supplier_void(p_entry uuid, p_reason text)
returns uuid language sql security invoker set search_path = '' as $$ select private.ph_supplier_void(p_entry, p_reason) $$;

revoke all on function private.ph_supplier_entry(uuid, text, numeric, uuid, date, date, public.pay_method, text), public.ph_supplier_entry(uuid, text, numeric, uuid, date, date, public.pay_method, text) from public, anon;
revoke all on function private.ph_supplier_void(uuid, text), public.ph_supplier_void(uuid, text) from public, anon;
grant execute on function private.ph_supplier_entry(uuid, text, numeric, uuid, date, date, public.pay_method, text), public.ph_supplier_entry(uuid, text, numeric, uuid, date, date, public.pay_method, text) to authenticated;
grant execute on function private.ph_supplier_void(uuid, text), public.ph_supplier_void(uuid, text) to authenticated;

do $$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
