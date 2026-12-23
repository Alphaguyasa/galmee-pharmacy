-- ph_sale_returns: a sale taken back, all of it or some lines (a wrong sale, a medicine brought back).
-- Until now a mistake at the till could not be corrected: stock could be counted right, the money could not.
--
-- * The sale and its receipt never change. A return is its own row on its own day, with a reason and who did it, and it
--   is never edited or deleted. Owner and managers only: money leaves the drawer.
-- * Never more than was sold and not yet brought back, line by line, at the price of the sale.
-- * Money: what the customer still owes from that sale is taken off the debt first; only the rest is paid back, by the
--   method given. A customer who owes nothing any more gets money, one who never paid gets none.
-- * Stock: back to the batches that sale took it from, earliest expiry first, never to a batch that has expired since.
--   Medicine that cannot be sold again (opened, warm, damaged) is returned without going back on the shelf.
-- * Safe to repeat with the same client_ref.
-- Reports: ph_returns_by_day() gives what was paid back and taken off debts, per day, method and person. The closing
-- functions stay as they are (what was sold and collected); the app subtracts. ph_owner_summary's money is net of it.

create table public.ph_sale_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id),
  reason text not null check (char_length(btrim(reason)) between 3 and 200),
  total numeric(14,2) not null check (total > 0),
  off_debt numeric(14,2) not null default 0 check (off_debt >= 0),
  money_back numeric(14,2) not null default 0 check (money_back >= 0),
  method public.pay_method,
  client_ref uuid not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, client_ref),
  check (off_debt + money_back = total),
  check ((money_back > 0) = (method is not null)),
  check (off_debt = 0 or customer_id is not null)
);
create table public.ph_sale_return_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  return_id uuid not null references public.ph_sale_returns(id) on delete cascade,
  sale_line_id uuid not null references public.sale_lines(id) on delete cascade,
  item_id uuid not null references public.items(id),
  qty numeric not null check (qty > 0),
  price numeric not null check (price >= 0),
  restocked boolean not null,
  unique (return_id, sale_line_id)
);
create index ph_sale_returns_day_idx on public.ph_sale_returns (tenant_id, created_at);
create index ph_sale_returns_sale_idx on public.ph_sale_returns (sale_id);
create index ph_sale_returns_customer_idx on public.ph_sale_returns (customer_id) where customer_id is not null;
create index ph_sale_return_lines_tenant_idx on public.ph_sale_return_lines (tenant_id);
create index ph_sale_return_lines_line_idx on public.ph_sale_return_lines (sale_line_id);
create index ph_sale_return_lines_item_idx on public.ph_sale_return_lines (item_id);

alter table public.ph_sale_returns enable row level security;
alter table public.ph_sale_return_lines enable row level security;
revoke all on public.ph_sale_returns, public.ph_sale_return_lines from anon;
revoke insert, update, delete, truncate on public.ph_sale_returns, public.ph_sale_return_lines from authenticated;
grant select on public.ph_sale_returns, public.ph_sale_return_lines to authenticated;
create policy ph_sale_returns_sel on public.ph_sale_returns for select to authenticated using (tenant_id = (select private.current_tenant()));
create policy ph_sale_return_lines_sel on public.ph_sale_return_lines for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.ph_return_sale(p_sale uuid, p_lines jsonb, p_reason text, p_method public.pay_method, p_restock boolean, p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_sale sales%rowtype;
  v_old ph_sale_returns%rowtype;
  v_return uuid;
  v_total numeric := 0;
  v_debt numeric := 0;
  v_balance numeric;
  v_money numeric;
  v_need numeric;
  v_take numeric;
  v_rows int;
  l record;
  b record;
begin
  if private.current_app_role() not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_client_ref is null then raise exception 'client_ref_required' using errcode = '22023'; end if;
  if p_restock is null then raise exception 'restock_required' using errcode = '22023'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required' using errcode = '22023'; end if;

  select * into v_sale from sales where id = p_sale and tenant_id = v_tenant for update;
  if not found then raise exception 'sale_not_found' using errcode = 'P0002'; end if;
  select * into v_old from ph_sale_returns where tenant_id = v_tenant and client_ref = p_client_ref;
  if found then return jsonb_build_object('return_id', v_old.id, 'total', v_old.total, 'off_debt', v_old.off_debt, 'money_back', v_old.money_back); end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'bad_lines' using errcode = '22023'; end if;
  begin
    select count(*), count(distinct r.line_id) into v_rows, v_need from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric) where r.line_id is not null and r.qty > 0;
  exception when others then raise exception 'bad_lines' using errcode = '22023'; end;
  if v_rows <> jsonb_array_length(p_lines) or v_need <> v_rows then raise exception 'bad_lines' using errcode = '22023'; end if;

  for l in
    select r.line_id, r.qty, sl.price, sl.qty - coalesce((select sum(x.qty) from ph_sale_return_lines x where x.sale_line_id = sl.id), 0) as open
      from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric)
      left join sale_lines sl on sl.id = r.line_id and sl.sale_id = p_sale and sl.tenant_id = v_tenant
  loop
    if l.price is null then raise exception 'line_not_found' using errcode = 'P0002'; end if;
    if l.qty > l.open then raise exception 'more_than_sold' using errcode = '22023', detail = l.open::text; end if;
    v_total := v_total + l.qty * l.price;
  end loop;
  v_total := round(v_total, 2);
  if v_total <= 0 then raise exception 'bad_lines' using errcode = '22023'; end if;

  -- What is still owed from this very sale comes off the debt first (never below what the customer owes in all).
  if v_sale.customer_id is not null and v_sale.total > v_sale.paid then
    perform pg_advisory_xact_lock(hashtextextended('ph_credit:' || v_sale.customer_id::text, 0));
    perform 1 from customers where id = v_sale.customer_id for update;
    select coalesce(sum(case when g.type = 'debt' then g.amount else -g.amount end), 0) into v_balance
      from credit_ledger g where g.customer_id = v_sale.customer_id and g.tenant_id = v_tenant;
    v_debt := round(greatest(least(v_total, v_balance,
      v_sale.total - v_sale.paid - coalesce((select sum(o.off_debt) from ph_sale_returns o where o.sale_id = p_sale), 0)), 0), 2);
  end if;
  v_money := v_total - v_debt;
  if v_money > 0 and p_method is null then raise exception 'method_required' using errcode = '22023', detail = v_money::text; end if;

  insert into ph_sale_returns (tenant_id, sale_id, customer_id, reason, total, off_debt, money_back, method, client_ref, created_by)
  values (v_tenant, p_sale, v_sale.customer_id, btrim(p_reason), v_total, v_debt, v_money, case when v_money > 0 then p_method end, p_client_ref, auth.uid())
  returning id into v_return;
  insert into ph_sale_return_lines (tenant_id, return_id, sale_line_id, item_id, qty, price, restocked)
  select v_tenant, v_return, sl.id, sl.item_id, r.qty, sl.price, p_restock
    from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric) join sale_lines sl on sl.id = r.line_id;
  if v_debt > 0 then
    insert into credit_ledger (tenant_id, customer_id, type, amount, note, ref_table, ref_id)
    values (v_tenant, v_sale.customer_id, 'repayment', v_debt, 'return', 'ph_sale_returns', v_return);
  end if;

  if p_restock then
    for l in select rl.item_id, sum(rl.qty) as qty from ph_sale_return_lines rl where rl.return_id = v_return group by rl.item_id loop
      v_need := l.qty;
      for b in
        select sb.id,
               (select sum(m.qty) from stock_movements m where m.batch_id = sb.id and m.ref_table = 'sales' and m.ref_id = p_sale and m.type = 'out')
               - coalesce((select sum(m.qty) from stock_movements m join ph_sale_returns o on o.id = m.ref_id
                           where m.batch_id = sb.id and m.ref_table = 'ph_sale_returns' and m.type = 'in' and o.sale_id = p_sale), 0) as open
          from stock_batches sb
         where sb.tenant_id = v_tenant and sb.item_id = l.item_id and (sb.expiry_date is null or sb.expiry_date >= v_today)
           and exists (select 1 from stock_movements m where m.batch_id = sb.id and m.ref_table = 'sales' and m.ref_id = p_sale and m.type = 'out')
         order by sb.expiry_date nulls last, sb.received_at
         for update of sb
      loop
        exit when v_need <= 0;
        v_take := least(b.open, v_need);
        continue when v_take <= 0;
        update stock_batches set qty = qty + v_take where id = b.id;
        insert into stock_movements (tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id)
        values (v_tenant, l.item_id, b.id, 'in', v_take, 'return', 'ph_sale_returns', v_return);
        v_need := v_need - v_take;
      end loop;
      if v_need > 0 then raise exception 'batch_expired' using errcode = '22023'; end if;
    end loop;
  end if;
  return jsonb_build_object('return_id', v_return, 'total', v_total, 'off_debt', v_debt, 'money_back', v_money);
end $$;

create function public.ph_return_sale(p_sale uuid, p_lines jsonb, p_reason text, p_restock boolean, p_client_ref uuid, p_method public.pay_method default null)
returns jsonb language sql security invoker set search_path = public, private as
$$ select private.ph_return_sale(p_sale, p_lines, p_reason, p_method, p_restock, p_client_ref) $$;

-- What was given back, per Addis day, method and person. method is null for what only came off a debt.
create function public.ph_returns_by_day(p_from date, p_to date)
returns table (day date, method text, staff_id uuid, staff_name text, returns_count bigint, returned numeric, off_debt numeric, money_back numeric)
language plpgsql stable security invoker set search_path = public, private as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 61 then raise exception 'bad_range'; end if;
  return query
  select (r.created_at at time zone 'Africa/Addis_Ababa')::date, r.method::text, r.created_by, coalesce(max(p.full_name), ''),
         count(*), sum(r.total)::numeric(14,2), sum(r.off_debt)::numeric(14,2), sum(r.money_back)::numeric(14,2)
    from ph_sale_returns r
    left join profiles p on p.user_id = r.created_by and p.tenant_id = r.tenant_id
   where r.tenant_id = private.current_tenant()
     and r.created_at >= (p_from::timestamp at time zone 'Africa/Addis_Ababa')
     and r.created_at < ((p_to + 1)::timestamp at time zone 'Africa/Addis_Ababa')
   group by 1, 2, 3
   order by 1, 2, 4;
end $$;

revoke all on function private.ph_return_sale(uuid, jsonb, text, public.pay_method, boolean, uuid) from public, anon;
revoke all on function public.ph_return_sale(uuid, jsonb, text, boolean, uuid, public.pay_method) from public, anon;
revoke all on function public.ph_returns_by_day(date, date) from public, anon;
grant execute on function private.ph_return_sale(uuid, jsonb, text, public.pay_method, boolean, uuid) to authenticated;
grant execute on function public.ph_return_sale(uuid, jsonb, text, boolean, uuid, public.pay_method) to authenticated;
grant execute on function public.ph_returns_by_day(date, date) to authenticated;

-- The statement says which lines are returns, so they do not read as money the customer paid.
drop function public.ph_customer_statement(uuid, integer);
create function public.ph_customer_statement(p_customer uuid, p_limit integer default 100)
returns table (id uuid, type text, amount numeric, due_date date, created_at timestamptz, balance_after numeric, is_return boolean)
language sql stable security invoker set search_path = public, private as $$
  select s.id, s.type, s.amount, s.due_date, s.created_at, s.balance_after, s.is_return
  from (
    select l.id, l.type, l.amount, l.due_date, l.created_at, l.ref_table is not distinct from 'ph_sale_returns' as is_return,
           sum(case when l.type = 'debt' then l.amount else -l.amount end) over (order by l.created_at, l.id) as balance_after
    from public.credit_ledger l
    where l.customer_id = p_customer
  ) s
  order by s.created_at desc, s.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
$$;
revoke all on function public.ph_customer_statement(uuid, integer) from public, anon;
grant execute on function public.ph_customer_statement(uuid, integer) to authenticated;

-- As before (ph_owner_summary_footer), with cash, Telebirr and other money net of what was given back today, and
-- extra.returns_count / returns_total. sales_total stays what was sold.
create or replace view public.ph_owner_summary with (security_invoker = true) as
 WITH bounds AS (
         SELECT x.d AS day,
            (x.d::timestamp without time zone AT TIME ZONE 'Africa/Addis_Ababa'::text) AS t0,
            ((x.d + 1)::timestamp without time zone AT TIME ZONE 'Africa/Addis_Ababa'::text) AS t1
           FROM ( SELECT (now() AT TIME ZONE 'Africa/Addis_Ababa'::text)::date AS d) x
        )
 SELECT t.id AS tenant_id,
    b.day,
    COALESCE(s.n, 0::bigint)::integer AS tx_count,
    COALESCE(s.total, 0::numeric)::numeric(14,2) AS sales_total,
    (COALESCE(p.cash, 0::numeric) - COALESCE(rt.cash, 0::numeric))::numeric(14,2) AS cash_total,
    COALESCE(s.credit, 0::numeric)::numeric(14,2) AS credit_total,
    COALESCE(o.owed, 0::numeric)::numeric(14,2) AS owed_total,
    COALESCE(e.expiring, 0::bigint)::integer AS attention_count,
    jsonb_build_object('telebirr_total', (COALESCE(p.telebirr, 0::numeric) - COALESCE(rt.telebirr, 0::numeric))::numeric(14,2), 'other_total', (COALESCE(p.other, 0::numeric) - COALESCE(rt.other, 0::numeric))::numeric(14,2), 'low_stock_count', COALESCE(e.low, 0::bigint), 'expiring_value', COALESCE(e.value, 0::numeric)::numeric(14,2), 'override_count', COALESCE(ov.n, 0::bigint), 'override_total', COALESCE(ov.total, 0::numeric)::numeric(14,2),
      'returns_count', COALESCE(rt.n, 0::bigint), 'returns_total', COALESCE(rt.total, 0::numeric)::numeric(14,2))
      || CASE WHEN COALESCE(e.low, 0::bigint) > 0
              THEN jsonb_build_object('footer', jsonb_build_object('key', 'restock', 'count', e.low, 'path', '/stock/buy-list'))
              ELSE '{}'::jsonb END AS extra
   FROM tenants t
     CROSS JOIN bounds b
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(sa.total) AS total,
            sum(GREATEST(sa.total - sa.paid, 0::numeric)) AS credit
           FROM sales sa
          WHERE sa.tenant_id = t.id AND sa.created_at >= b.t0 AND sa.created_at < b.t1) s ON true
     LEFT JOIN LATERAL ( SELECT sum(pa.amount) FILTER (WHERE pa.method = 'cash'::pay_method) AS cash,
            sum(pa.amount) FILTER (WHERE pa.method = 'telebirr'::pay_method) AS telebirr,
            sum(pa.amount) FILTER (WHERE pa.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method])) AS other
           FROM payments pa
          WHERE pa.tenant_id = t.id AND pa.created_at >= b.t0 AND pa.created_at < b.t1 AND (pa.ref_table = 'sales'::text OR pa.ref_table IS NULL AND pa.customer_id IS NOT NULL)) p ON true
     LEFT JOIN LATERAL ( SELECT sum(cb.balance) FILTER (WHERE cb.balance > 0::numeric) AS owed
           FROM customer_balances cb
          WHERE cb.tenant_id = t.id) o ON true
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE v.qty_on_hand > 0::numeric AND v.days_left < 30) AS expiring,
            count(*) FILTER (WHERE v.qty_on_hand < v.reorder_level) AS low,
            sum(v.value_expired + v.value_30) AS value
           FROM ph_item_expiry v
          WHERE v.tenant_id = t.id) e ON true
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(co.amount_over) AS total
           FROM ph_credit_overrides co
          WHERE co.tenant_id = t.id AND co.created_at >= b.t0 AND co.created_at < b.t1) ov ON true
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(sr.total) AS total,
            sum(sr.money_back) FILTER (WHERE sr.method = 'cash'::pay_method) AS cash,
            sum(sr.money_back) FILTER (WHERE sr.method = 'telebirr'::pay_method) AS telebirr,
            sum(sr.money_back) FILTER (WHERE sr.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method])) AS other
           FROM ph_sale_returns sr
          WHERE sr.tenant_id = t.id AND sr.created_at >= b.t0 AND sr.created_at < b.t1) rt ON true
  WHERE t.vertical = 'pharmacy'::vertical;

-- An unpaid or held business cannot record returns either (core_bill_03).
do $$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
end $$;
