-- ph_sale_returns test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
-- Writes its sales straight into the tables, the way core_record_sale leaves them.
do $t$
declare ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; i1 uuid; i2 uuid; b1 uuid; b2 uuid; b3 uuid; cu uuid;
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid(); l4 uuid := gen_random_uuid();
  x jsonb; y jsonb; ref uuid := gen_random_uuid(); r text := ''; msg text; det text; n numeric; o record; today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated','ret-a@test.invalid'),(us,'authenticated','authenticated','ret-s@test.invalid'),(ub,'authenticated','authenticated','ret-b@test.invalid');
  insert into public.tenants(name, vertical) values ('RET A','pharmacy') returning id into ta;
  insert into public.tenants(name, vertical) values ('RET B','pharmacy') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (us, ta, 'A till','staff'), (ub, tb, 'B owner','owner');
  insert into public.items(tenant_id, name_en, price) values (ta, 'Para', 10) returning id into i1;
  insert into public.items(tenant_id, name_en, price) values (ta, 'Amox', 25) returning id into i2;
  insert into public.stock_batches(tenant_id, item_id, qty, cost, expiry_date) values (ta, i1, 0, 6, today + 20) returning id into b1;
  insert into public.stock_batches(tenant_id, item_id, qty, cost, expiry_date) values (ta, i1, 50, 6, today + 200) returning id into b2;
  insert into public.stock_batches(tenant_id, item_id, qty, cost, expiry_date) values (ta, i2, 5, 6, today - 1) returning id into b3;
  insert into public.customers(tenant_id, name) values (ta, 'Cust') returning id into cu;
  -- s1: paid cash, 8 Para (5 from the first batch, 3 from the second) and 2 Amox (from a batch that has expired since)
  insert into public.sales(id, tenant_id, staff_id, total, paid, method) values (s1, ta, us, 130, 130, 'cash');
  insert into public.sale_lines(id, tenant_id, sale_id, item_id, qty, price) values (l1, ta, s1, i1, 8, 10), (l2, ta, s1, i2, 2, 25);
  insert into public.stock_movements(tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id) values (ta, i1, b1, 'out', 5, 'sale', 'sales', s1), (ta, i1, b2, 'out', 3, 'sale', 'sales', s1), (ta, i2, b3, 'out', 2, 'sale', 'sales', s1);
  insert into public.payments(tenant_id, amount, method, ref_table, ref_id) values (ta, 130, 'cash', 'sales', s1);
  -- s2: on credit, 10 Para = 100; 70 paid back since, so 30 still owed; s3 another customer debt of 200 on the same person
  insert into public.sales(id, tenant_id, staff_id, customer_id, total, paid, method) values (s2, ta, us, cu, 100, 0, 'cash');
  insert into public.sale_lines(id, tenant_id, sale_id, item_id, qty, price) values (l3, ta, s2, i1, 10, 10);
  insert into public.stock_movements(tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id) values (ta, i1, b2, 'out', 10, 'sale', 'sales', s2);
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id) values (ta, cu, 'debt', 100, 'sales', s2), (ta, cu, 'repayment', 70, 'payments', null);

  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 1)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || 'staff=' || msg;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 1)), 'Wrong item', true, gen_random_uuid()); msg := 'ran'; exception when others then get stacked diagnostics det = pg_exception_detail; msg := sqlerrm || ':' || det; end; r := r || ' no_method=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 9)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' too_many=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l3, 'qty', 1)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' other_sale_line=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 1), jsonb_build_object('line_id', l1, 'qty', 1)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' twice=' || msg;
  begin perform public.ph_return_sale(s1, '[{"line_id":"x","qty":1}]', 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' garbage=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', -1)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' minus=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 1)), ' x ', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' reason=' || msg;

  x := public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 6)), 'Wrong item', true, ref, 'cash');
  y := public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 6)), 'Wrong item', true, ref, 'cash');
  r := r || ' paid=' || (x ->> 'total') || '/' || (x ->> 'off_debt') || '/' || (x ->> 'money_back') || ' replay=' || (x = y);
  perform set_config('role','postgres', true);
  r := r || ' shelf=' || (select qty from public.stock_batches where id = b1) || '+' || (select qty - 50 from public.stock_batches where id = b2);
  perform set_config('role','authenticated', true);
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 3)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then get stacked diagnostics det = pg_exception_detail; msg := sqlerrm || ':' || det; end; r := r || ' left=' || msg;
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l2, 'qty', 2)), 'Brought back', true, gen_random_uuid(), 'telebirr'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' expired_shelf=' || msg;
  x := public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l2, 'qty', 2)), 'Brought back', false, gen_random_uuid(), 'telebirr'); r := r || ' not_shelved=' || (x ->> 'money_back');
  perform set_config('role','postgres', true); r := r || '/' || (select qty from public.stock_batches where id = b3); perform set_config('role','authenticated', true);

  -- credit: 50 back of a sale with 30 still owed: 30 off the debt, 20 in money; then the rest only in money
  begin perform public.ph_return_sale(s2, jsonb_build_array(jsonb_build_object('line_id', l3, 'qty', 5)), 'Wrong item', true, gen_random_uuid()); msg := 'ran'; exception when others then get stacked diagnostics det = pg_exception_detail; msg := sqlerrm || ':' || det; end; r := r || ' credit_no_method=' || msg;
  x := public.ph_return_sale(s2, jsonb_build_array(jsonb_build_object('line_id', l3, 'qty', 2)), 'Wrong item', true, gen_random_uuid()); r := r || ' credit=' || (x ->> 'off_debt') || '/' || (x ->> 'money_back');
  x := public.ph_return_sale(s2, jsonb_build_array(jsonb_build_object('line_id', l3, 'qty', 3)), 'Wrong item', true, gen_random_uuid(), 'cash'); r := r || ' credit2=' || (x ->> 'off_debt') || '/' || (x ->> 'money_back');
  select balance into n from public.customer_balances where customer_id = cu; r := r || ' balance=' || n;
  select count(*) into n from public.ph_customer_statement(cu, 10) where is_return; r := r || ' statement_returns=' || n;

  select sum(returns_count) as c, sum(returned) as t, sum(money_back) filter (where method = 'cash') as cash, sum(money_back) filter (where method = 'telebirr') as tb, sum(off_debt) as d into o from public.ph_returns_by_day(today, today) where staff_name = 'A owner';
  r := r || ' day=' || o.c || '/' || o.t || '/' || o.cash || '/' || o.tb || '/' || o.d;
  select cash_total, extra into o from public.ph_owner_summary where tenant_id = ta;
  r := r || ' summary=' || o.cash_total || '/' || (o.extra ->> 'telebirr_total') || '/' || (o.extra ->> 'returns_count') || '/' || (o.extra ->> 'returns_total');
  begin update public.ph_sale_returns set total = 1; msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' edit=' || msg;
  begin delete from public.ph_sale_return_lines; msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' delete=' || msg;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 1)), 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' other_pharmacy=' || msg;
  begin x := public.ph_return_sale(s1, jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 6)), 'Wrong item', true, ref, 'cash'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' other_replay=' || msg;
  select count(*) into n from public.ph_sale_returns; r := r || ' b_sees=' || n || '+' || (select count(*) from public.ph_returns_by_day(today, today));
  perform set_config('role','anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.ph_return_sale(s1, '[]', 'Wrong item', true, gen_random_uuid(), 'cash'); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' anon=' || msg;
  raise exception 'RESULTS: %', r;
end $t$;
