-- ph_demo_reset: put the "Galmee Pharmacy Demo" business back to its known demo state (W4_GROWTH.md build step 11).
--
-- Before a sales visit the owner taps "Reset demo": every row of the demo business is removed and ph_load_demo_data()
-- loads the scripted state again, relative to today (the same urgent batches and day counts on the expiry board, the
-- same sellable items, the same credit customers and closing figures). Safe to run any number of times.
--
-- Guards (same as ph_load_demo_data): signed in, owner of the business, and the business is named exactly
-- 'Galmee Pharmacy Demo' with vertical pharmacy. Any other business raises not_demo_tenant before anything is touched.
-- Every delete is filtered on that one tenant id. Staff accounts, the business itself, its Telegram owner/staff
-- links and its settings stay; customer Telegram links go with the demo customers.
-- If a row of another product ever points at a demo customer or item (it should not), the delete fails and the whole
-- reset rolls back: nothing half-done.
--
-- House pattern: SECURITY DEFINER body in private (core tables have no delete grant for app users), thin SECURITY
-- INVOKER wrapper with the same name in public.

create or replace function private.ph_demo_reset()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant();
begin
  if v_tenant is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if (select private.current_app_role()) is distinct from 'owner'::public.user_role then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenants t
                 where t.id = v_tenant and t.name = 'Galmee Pharmacy Demo' and t.vertical = 'pharmacy') then
    raise exception 'not_demo_tenant' using errcode = '42501';
  end if;

  -- pharmacy rows, leaves first
  delete from public.ph_dose_labels where tenant_id = v_tenant;
  delete from public.ph_receipt_sends where tenant_id = v_tenant;
  delete from public.ph_sale_receipts where tenant_id = v_tenant;
  delete from public.ph_credit_overrides where tenant_id = v_tenant;
  delete from public.ph_payment_refs where tenant_id = v_tenant;
  delete from public.ph_purchase_lines where tenant_id = v_tenant;
  delete from public.ph_purchase_orders where tenant_id = v_tenant;
  delete from public.ph_suppliers where tenant_id = v_tenant;
  delete from public.ph_walkouts where tenant_id = v_tenant;
  delete from public.ph_dose_presets where tenant_id = v_tenant;
  delete from public.ph_receipt_counters where tenant_id = v_tenant;
  -- core rows of the demo business
  delete from public.payments where tenant_id = v_tenant;
  delete from public.credit_ledger where tenant_id = v_tenant;
  delete from public.stock_movements where tenant_id = v_tenant;
  delete from public.sale_lines where tenant_id = v_tenant;
  delete from public.sales where tenant_id = v_tenant;
  delete from public.stock_batches where tenant_id = v_tenant;
  delete from public.bot_link_codes where tenant_id = v_tenant and customer_id is not null;
  delete from public.bot_links where tenant_id = v_tenant and customer_id is not null;
  delete from public.customers where tenant_id = v_tenant;
  delete from public.items where tenant_id = v_tenant;

  return public.ph_load_demo_data();
end;
$$;

create or replace function public.ph_demo_reset()
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.ph_demo_reset() $$;

revoke all on function private.ph_demo_reset() from public, anon;
grant execute on function private.ph_demo_reset() to authenticated;
revoke all on function public.ph_demo_reset() from public, anon;
grant execute on function public.ph_demo_reset() to authenticated;

comment on function public.ph_demo_reset() is
  'Galmee Pharmacy: removes every row of the "Galmee Pharmacy Demo" business and loads the demo data again. Owner only; refuses any other business.';
