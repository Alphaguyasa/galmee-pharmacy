-- ph_sale_part_payment: a customer pays part of a sale now and the rest goes on credit, in ONE sale.
-- Until now a sale was either paid in full or wholly on credit; the part paid had to be written down afterwards as a
-- repayment, the receipt said nothing was paid, and the credit limit counted the whole sale.
--
-- ph_record_sale gets two more arguments, both with defaults, so tills that do not send them (and sales already
-- waiting on phones) work unchanged:
--   p_paid         what is paid now, in birr; only with p_payment = 'credit', 0 <= p_paid < total, at most 2 decimals
--   p_paid_method  how it is paid: cash (default), telebirr, cbe_birr or bank
-- The credit limit counts only what goes on credit. core record_sale already writes the payment and the smaller debt,
-- and every report reads sales.paid, so nothing else changes.
-- New errors: bad_paid (with a paid sale, negative, or more than 2 decimals), paid_in_full (detail: the total).
-- ph_part_payment_on(): the app asks it whether this is in the database; the field stays hidden before.
--
-- The old signature is dropped in the same transaction: two versions with defaults would be ambiguous.

drop function public.ph_record_sale(jsonb, text, uuid, text, text);

create function public.ph_record_sale(
  p_lines jsonb,
  p_payment text,
  p_customer uuid default null,
  p_client_ref text default null,
  p_override_reason text default null,
  p_paid numeric default null,
  p_paid_method text default 'cash'
) returns table(sale_id uuid, total numeric)
language plpgsql
set search_path = public, private
as $function$
declare
  v_tenant uuid := private.current_tenant();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_credit boolean := p_payment = 'credit';
  v_paid numeric := coalesce(p_paid, 0);
  v_requested int;
  v_matched int;
  v_lines jsonb;
  v_total numeric;
  v_sale uuid;
  v_limit numeric;
  v_owed numeric;
  v_over numeric := 0;
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  if v_tenant is null then raise exception 'no_tenant'; end if;

  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_tenant::text || ':' || p_client_ref, 0));
    return query select s.id, s.total from public.sales s
      where s.tenant_id = v_tenant and s.client_ref = p_client_ref;
    if found then return; end if;
  end if;

  if p_payment is null or p_payment not in ('credit', 'cash', 'telebirr', 'cbe_birr', 'bank') then
    raise exception 'bad_payment';
  end if;
  if v_paid < 0 or v_paid <> round(v_paid, 2) or (v_paid > 0 and not v_credit)
     or (v_paid > 0 and coalesce(p_paid_method, '') not in ('cash', 'telebirr', 'cbe_birr', 'bank')) then
    raise exception 'bad_paid';
  end if;
  if v_credit then
    if p_customer is null then raise exception 'customer_required'; end if;
    select c.credit_limit into v_limit from public.customers c where c.id = p_customer and c.tenant_id = v_tenant;
    if not found then raise exception 'customer_not_found'; end if;
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'bad_lines';
  end if;

  select count(*) into v_requested from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric);
  if exists (select 1 from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric) where r.qty is null or r.qty <= 0)
     or (select count(distinct r.item_id) from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric)) <> v_requested then
    raise exception 'bad_lines';
  end if;

  select count(*),
         jsonb_agg(jsonb_build_object('item_id', i.id, 'qty', r.qty, 'price', i.price)),
         sum(r.qty * i.price)
    into v_matched, v_lines, v_total
    from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric)
    join public.items i on i.id = r.item_id and i.tenant_id = v_tenant and i.active;
  if v_matched <> v_requested then raise exception 'item_not_found'; end if;

  if exists (
    select 1 from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric)
    join public.items i on i.id = r.item_id
    where i.price is null or i.price <= 0
  ) then
    raise exception 'no_price';
  end if;

  -- Paid in full is a cash sale, not a credit sale without a debt.
  if v_paid > 0 and v_paid >= v_total then
    raise exception 'paid_in_full' using detail = v_total::numeric(14,2)::text;
  end if;

  if v_credit and v_limit is not null then
    perform pg_advisory_xact_lock(hashtextextended('ph_credit:' || p_customer::text, 0));
    select coalesce(sum(cb.balance), 0) into v_owed from public.customer_balances cb
      where cb.customer_id = p_customer and cb.tenant_id = v_tenant;
    v_over := v_owed + v_total - v_paid - v_limit;
    if v_over > 0 then
      if v_reason is null or char_length(v_reason) < 3 then
        raise exception 'credit_limit' using detail = v_over::numeric(14,2)::text;
      end if;
      if private.current_app_role() not in ('owner', 'manager') then
        raise exception 'override_not_permitted' using detail = v_over::numeric(14,2)::text;
      end if;
      if char_length(v_reason) > 200 then raise exception 'bad_reason'; end if;
    end if;
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_lines) as r(item_id uuid, qty numeric)
    join public.stock_batches b on b.item_id = r.item_id
    where b.tenant_id = v_tenant and b.qty > 0 and b.expiry_date < v_today
  ) then
    raise exception 'expired_stock';
  end if;

  v_sale := public.record_sale(
    p_lines => v_lines,
    p_customer => p_customer,
    p_paid => case when v_credit then v_paid else v_total end,
    p_method => case when not v_credit then p_payment::public.pay_method
                     when v_paid > 0 then p_paid_method::public.pay_method
                     else 'cash'::public.pay_method end,
    p_client_ref => p_client_ref,
    p_due => null
  );

  perform private.ph_issue_sale_receipt(v_sale);

  if v_over > 0 then
    insert into public.ph_credit_overrides (tenant_id, sale_id, customer_id, amount_over, reason)
    values (v_tenant, v_sale, p_customer, v_over, v_reason);
  end if;

  return query select v_sale, v_total;
end;
$function$;

revoke all on function public.ph_record_sale(jsonb, text, uuid, text, text, numeric, text) from public, anon;
grant execute on function public.ph_record_sale(jsonb, text, uuid, text, text, numeric, text) to authenticated, service_role;

create function public.ph_part_payment_on() returns boolean
language sql immutable set search_path = '' as $$ select true $$;
revoke all on function public.ph_part_payment_on() from public, anon;
grant execute on function public.ph_part_payment_on() to authenticated;
