-- ph_sale_part_payment test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; i1 uuid; cu uuid; cb uuid; r text := ''; msg text; det text; n numeric; x record; lines jsonb; ref text := gen_random_uuid()::text; today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated','pp-a@test.invalid'),(us,'authenticated','authenticated','pp-s@test.invalid'),(ub,'authenticated','authenticated','pp-b@test.invalid');
  insert into public.tenants(name, vertical) values ('PP A','pharmacy') returning id into ta;
  insert into public.tenants(name, vertical) values ('PP B','pharmacy') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (us, ta, 'A till','staff'), (ub, tb, 'B owner','owner');
  insert into public.items(tenant_id, name_en, price) values (ta, 'Para', 10) returning id into i1;
  insert into public.stock_batches(tenant_id, item_id, qty, cost, expiry_date) values (ta, i1, 100, 6, today + 200);
  insert into public.customers(tenant_id, name, credit_limit) values (ta, 'Cust', 100) returning id into cu;
  insert into public.customers(tenant_id, name) values (tb, 'Other') returning id into cb;
  lines := jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 10));

  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  r := r || 'on=' || public.ph_part_payment_on() || ' (expect true)';
  -- as before: five arguments, by name
  select * into x from public.ph_record_sale(p_lines => lines, p_payment => 'cash', p_customer => null, p_client_ref => gen_random_uuid()::text, p_override_reason => null);
  select paid into n from public.sales where id = x.sale_id; r := r || '; old_call=' || x.total || '/' || n || ' (expect 100/100)';
  -- 100 birr, 60 paid by Telebirr, 40 on credit
  select * into x from public.ph_record_sale(lines, 'credit', cu, ref, null, 60, 'telebirr');
  select paid || '/' || total || '/' || method into msg from public.sales where id = x.sale_id; r := r || '; sale=' || msg || ' (expect 60/100/telebirr)';
  select balance into n from public.customer_balances where customer_id = cu; r := r || '; owes=' || n || ' (expect 40)';
  perform set_config('role','postgres', true);
  select string_agg(amount || ' ' || method || ' ' || ref_table, ',') into msg from public.payments where ref_id = x.sale_id; r := r || '; payment=' || msg || ' (expect 60 telebirr sales)';
  perform set_config('role','authenticated', true);
  -- the same sale again: nothing new
  select * into x from public.ph_record_sale(lines, 'credit', cu, ref, null, 60, 'telebirr');
  select balance into n from public.customer_balances where customer_id = cu; r := r || '; replay_owes=' || n || ' (expect 40)';
  -- the limit (100) counts only the credit part: 40 owed + 100 - 45 = 95 fits, + 100 - 35 = 105 does not
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 35, 'cash'); msg := 'ran'; exception when others then get stacked diagnostics det = pg_exception_detail; msg := sqlerrm || ':' || det; end; r := r || '; over=' || msg || ' (expect credit_limit:5.00)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, 'Regular customer', 35, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; staff_override=' || msg || ' (expect override_not_permitted)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 45, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; fits=' || msg || ' (expect ran)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 100, 'cash'); msg := 'ran'; exception when others then get stacked diagnostics det = pg_exception_detail; msg := sqlerrm || ':' || det; end; r := r || '; full=' || msg || ' (expect paid_in_full:100.00)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, -1, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; minus=' || msg || ' (expect bad_paid)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 1.005, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; decimals=' || msg || ' (expect bad_paid)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 'NaN', 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; nan=' || msg || ' (expect paid_in_full)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 5, 'credit'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; method=' || msg || ' (expect bad_paid)';
  begin perform public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, null, 5, null); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; no_method=' || msg || ' (expect bad_paid)';
  begin perform public.ph_record_sale(lines, 'cash', null, gen_random_uuid()::text, null, 5, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; cash_sale=' || msg || ' (expect bad_paid)';
  begin perform public.ph_record_sale(lines, 'credit', cb, gen_random_uuid()::text, null, 5, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; foreign_customer=' || msg || ' (expect customer_not_found)';
  -- the owner over the limit, with a reason: only the credit part over it is written down
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  select * into x from public.ph_record_sale(lines, 'credit', cu, gen_random_uuid()::text, 'Regular customer', 35, 'cash');
  select amount_over into n from public.ph_credit_overrides where sale_id = x.sale_id; r := r || '; owner_over=' || n || ' (expect 60)';
  select balance into n from public.customer_balances where customer_id = cu; r := r || '; owes_after=' || n || ' (expect 160)';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.ph_record_sale(lines, 'credit', cb, gen_random_uuid()::text, null, 5, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; foreign_item=' || msg || ' (expect item_not_found)';
  perform set_config('role','anon', true);
  begin perform public.ph_record_sale(lines, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; anon=' || msg || ' (expect permission denied)';
  begin perform public.ph_part_payment_on(); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || '; anon_on=' || msg || ' (expect permission denied)';
  perform set_config('role','postgres', true);
  select count(*) into n from pg_proc where proname = 'ph_record_sale'; r := r || '; versions=' || n || ' (expect 1)';
  raise exception 'RESULTS: %', r;
end $t$;
