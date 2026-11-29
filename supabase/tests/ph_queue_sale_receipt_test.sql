-- Test for 20261127133000_ph_queue_sale_receipt.sql. Runs the migration and the checks in one
-- block that always ends with an exception, so nothing is kept. Prints RESULTS: n/n.
do $test$
declare
  ph_tenant uuid := '81e1ffd7-3bd1-4389-852c-7a84389264be';   -- Galmee Pharmacy Demo
  ph_owner uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';
  wh_owner uuid := 'b7d70eee-5347-41e8-a5af-9ee93760f83f';    -- Galmee Wholesale Demo (other business)
  v_sale uuid; v_cust uuid; v_no text; v_id uuid; v_n int;
  ok int := 0; total int := 0; msg text; log text := '';
begin
  -- migration (same text as the file)
  execute $mig$create table public.ph_receipt_sends (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  sent_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
)$mig$;
  execute $mig$create index ph_receipt_sends_sale_idx on public.ph_receipt_sends (tenant_id, sale_id)$mig$;
  execute $mig$create index ph_receipt_sends_notification_idx on public.ph_receipt_sends (notification_id)$mig$;
  execute $mig$alter table public.ph_receipt_sends enable row level security$mig$;
  execute $mig$create policy ph_receipt_sends_select on public.ph_receipt_sends
  for select to authenticated using (tenant_id = (select private.current_tenant()))$mig$;
  execute $mig$revoke all on public.ph_receipt_sends from anon$mig$;
  execute $mig$revoke insert, update, delete on public.ph_receipt_sends from authenticated$mig$;
  execute $mig$grant select on public.ph_receipt_sends to authenticated$mig$;
  execute $mig$create or replace function private.ph_queue_sale_receipt_impl(p_sale uuid, p_body text)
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
end $$$mig$;
  execute $mig$revoke all on function private.ph_queue_sale_receipt_impl(uuid, text) from public, anon, authenticated$mig$;
  execute $mig$grant execute on function private.ph_queue_sale_receipt_impl(uuid, text) to authenticated$mig$;
  execute $mig$create or replace function public.ph_queue_sale_receipt(p_sale uuid, p_body text)
returns uuid
language sql
security invoker
set search_path = public, private
as $$ select private.ph_queue_sale_receipt_impl(p_sale, p_body) $$$mig$;
  execute $mig$revoke all on function public.ph_queue_sale_receipt(uuid, text) from public, anon$mig$;
  execute $mig$grant execute on function public.ph_queue_sale_receipt(uuid, text) to authenticated$mig$;

  select s.id into v_sale from public.sales s where s.tenant_id = ph_tenant order by s.created_at desc limit 1;
  if v_sale is null then raise exception 'RESULTS: no demo sale to test with'; end if;
  insert into public.customers (tenant_id, name) values (ph_tenant, 'Test customer') returning id into v_cust;
  update public.sales set customer_id = v_cust where id = v_sale;

  perform set_config('request.jwt.claims', json_build_object('sub', ph_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_no := private.ph_issue_sale_receipt(v_sale);

  -- 1 unbound customer is refused
  total := total + 1;
  begin perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no); log := log || ' 1:FAIL';
  exception when others then if sqlerrm = 'customer_not_bound' then ok := ok + 1; else log := log || ' 1:' || sqlerrm; end if; end;

  execute 'reset role';
  update public.customers set telegram_chat_id = '123456789' where id = v_cust;
  execute 'set local role authenticated';

  -- 2 text that does not name the receipt number is refused
  total := total + 1;
  begin perform public.ph_queue_sale_receipt(v_sale, 'Hello, visit my shop'); log := log || ' 2:FAIL';
  exception when others then if sqlerrm = 'bad_body' then ok := ok + 1; else log := log || ' 2:' || sqlerrm; end if; end;

  -- 3 a good send queues one telegram row to the bound chat and logs it
  total := total + 1;
  v_id := public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no || ' total 120.00');
  execute 'reset role';
  select count(*) into v_n from public.notifications n
   where n.id = v_id and n.tenant_id = ph_tenant and n.channel = 'telegram' and n.to_addr = '123456789' and n.status = 'queued';
  if v_n = 1 and exists (select 1 from public.ph_receipt_sends x where x.notification_id = v_id and x.sale_id = v_sale and x.sent_by = ph_owner)
    then ok := ok + 1; else log := log || ' 3:FAIL'; end if;
  execute 'set local role authenticated';

  -- 4 at most 3 sends per sale
  total := total + 1;
  perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no);
  perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no);
  begin perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no); log := log || ' 4:FAIL';
  exception when others then if sqlerrm = 'send_limit' then ok := ok + 1; else log := log || ' 4:' || sqlerrm; end if; end;

  -- 5 the owner can read the send log of their own business
  total := total + 1;
  select count(*) into v_n from public.ph_receipt_sends where sale_id = v_sale;
  if v_n = 3 then ok := ok + 1; else log := log || ' 5:' || v_n; end if;

  -- 6 clients cannot write the send log directly
  total := total + 1;
  begin insert into public.ph_receipt_sends (sale_id, notification_id) values (v_sale, v_id); log := log || ' 6:FAIL';
  exception when insufficient_privilege then ok := ok + 1; when others then log := log || ' 6:' || sqlerrm; end;

  -- 7 clients still cannot call the internal queue or the impl's queue path for another chat
  total := total + 1;
  begin perform private.bot_queue_notification(ph_tenant, 'telegram', '1', 'x'); log := log || ' 7:FAIL';
  exception when insufficient_privilege then ok := ok + 1; when others then log := log || ' 7:' || sqlerrm; end;

  -- 8 another business cannot send this sale's receipt, nor see its send log
  perform set_config('request.jwt.claims', json_build_object('sub', wh_owner, 'role', 'authenticated')::text, true);
  total := total + 1;
  begin perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no); log := log || ' 8:FAIL';
  exception when others then if sqlerrm = 'sale_not_found' then ok := ok + 1; else log := log || ' 8:' || sqlerrm; end if; end;
  total := total + 1;
  select count(*) into v_n from public.ph_receipt_sends where sale_id = v_sale;
  if v_n = 0 then ok := ok + 1; else log := log || ' 9:' || v_n; end if;

  -- 10 anon cannot call it
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  total := total + 1;
  begin perform public.ph_queue_sale_receipt(v_sale, 'Receipt ' || v_no); log := log || ' 10:FAIL';
  exception when insufficient_privilege then ok := ok + 1; when others then log := log || ' 10:' || sqlerrm; end;
  execute 'reset role';

  raise exception 'RESULTS: %/% %', ok, total, log;
end $test$;
