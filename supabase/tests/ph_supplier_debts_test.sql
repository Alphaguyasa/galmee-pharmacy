-- Run after ph_supplier_debts; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); um uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ux uuid := gen_random_uuid(); ta uuid; tb uuid; s1 uuid; s2 uuid; sx uuid; e1 uuid; e2 uuid; p1 uuid; x record;
  t date := (now() at time zone 'Africa/Addis_Ababa')::date; r text := ''; msg text; k int; ref uuid := gen_random_uuid();
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@example.invalid' from unnest(array[uo, um, us, ux]) u;
  insert into public.tenants(name, vertical) values ('Sup W', 'pharmacy') returning id into ta;
  insert into public.tenants(name, vertical) values ('Sup W2', 'pharmacy') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (um, ta, 'Manager', 'manager'), (us, ta, 'Clerk', 'staff'), (ux, tb, 'Other', 'owner');
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.ph_suppliers(name) values ('Their factory') returning id into sx;
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  insert into public.ph_suppliers(name, phone) values ('Sugar factory', '0911000000') returning id into s1;
  insert into public.ph_suppliers(name) values ('Oil importer') returning id into s2;
  begin insert into public.ph_suppliers(name) values (' sugar FACTORY'); msg := 'ok'; exception when unique_violation then msg := 'refused'; end;
  r := r || 'same name twice=' || msg || ' (expect refused); ';
  begin insert into public.ph_suppliers(name, tenant_id) values ('Sneak', tb); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'into another business=' || msg || ' (expect denied); ';

  e1 := public.ph_supplier_entry(s1, 'bill', 1000, ref, t - 40, t - 10);
  r := r || 'same ref again=' || (public.ph_supplier_entry(s1, 'bill', 1000, ref, t - 40, t - 10) = e1) || ' (expect true); ';
  begin perform public.ph_supplier_entry(s1, 'bill', 900, ref, t); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'ref for another amount=' || msg || ' (expect client_ref_reused); ';
  perform set_config('request.jwt.claims', json_build_object('sub', um, 'role', 'authenticated')::text, true);
  e2 := public.ph_supplier_entry(s1, 'bill', 500.50, gen_random_uuid(), t - 5, t + 20);
  select * into x from public.ph_supplier_balances where supplier_id = s1;
  r := r || 'owed=' || x.balance || ' due ' || (x.next_due - t) || ' (expect 1500.50 due -10); ';
  p1 := public.ph_supplier_entry(s1, 'payment', 1000, gen_random_uuid(), null, t + 5, 'bank', '  ');
  select * into x from public.ph_supplier_balances where supplier_id = s1;
  r := r || 'after paying the first bill=' || x.balance || ' due ' || (x.next_due - t) || ' open since ' || (t - x.oldest_open_day) || ' (expect 500.50 due 20 open since 5); ';
  select due_date is null and note is null and day = t as ok into x from public.ph_supplier_entries where id = p1;
  r := r || 'payment has no due day, today=' || x.ok || ' (expect true); ';
  perform public.ph_supplier_void(p1, 'Paid the other one'); perform public.ph_supplier_void(p1, 'Again and again');
  select e.void_reason, b.balance into x from public.ph_supplier_entries e join public.ph_supplier_balances b on b.supplier_id = e.supplier_id where e.id = p1;
  r := r || 'struck out=' || x.void_reason || ' ' || x.balance || ' (expect Paid the other one 1500.50); ';
  perform public.ph_supplier_entry(s2, 'payment', 300, gen_random_uuid(), t, null, 'cash');
  r := r || 'advance=' || (select balance || ' ' || coalesce(next_due::text, 'none') from public.ph_supplier_balances where supplier_id = s2) || ' (expect -300.00 none); ';

  for x in select * from (values ('no amount', 'bill', 0::numeric, t, null::date, null::public.pay_method, 'bad_amount'), ('half a cent', 'bill', 1.005, t, null, null, 'bad_amount'), ('kind', 'gift', 5, t, null, null, 'bad_kind'),
    ('tomorrow', 'bill', 5, t + 1, null, null, 'bad_day'), ('two years ago', 'bill', 5, t - 700, null, null, 'bad_day'), ('due before the bill', 'bill', 5, t, t - 1, null, 'bad_due'), ('no method', 'payment', 5, t, null, null, 'method_required')) v(label, kind, amount, day, due, method, want) loop
    begin perform public.ph_supplier_entry(s1, x.kind, x.amount, gen_random_uuid(), x.day, x.due, x.method); msg := 'ok'; exception when others then msg := sqlerrm; end;
    r := r || x.label || '=' || msg || ' (expect ' || x.want || '); ';
  end loop;
  begin perform public.ph_supplier_void(e2, ' x '); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'no reason=' || msg || ' (expect reason_required); ';
  begin perform public.ph_supplier_entry(sx, 'bill', 5, gen_random_uuid()); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'supplier of another business=' || msg || ' (expect supplier_not_found); ';
  begin update public.ph_supplier_entries set amount = 1; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'edit a row=' || msg || ' (expect denied); ';
  begin insert into public.ph_supplier_entries(supplier_id, kind, amount, day, client_ref) values (s1, 'bill', 1, t, gen_random_uuid()); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'write a row past the function=' || msg || ' (expect denied); ';
  delete from public.ph_suppliers; get diagnostics k = row_count;
  r := r || 'suppliers deleted=' || k || ' (expect 0); ';

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select (select count(*) from public.ph_supplier_entries) + (select count(*) from public.ph_supplier_balances) into k;
  r := r || 'clerk sees=' || k || ' (expect 0); ';
  begin perform public.ph_supplier_entry(s1, 'bill', 5, gen_random_uuid()); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'clerk writes=' || msg || ' (expect not_allowed); ';
  begin perform public.ph_supplier_void(e1, 'I want to'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'clerk strikes out=' || msg || ' (expect not_allowed); ';
  begin insert into public.ph_suppliers(name) values ('By clerk'); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'clerk adds a supplier=' || msg || ' (expect denied); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  select (select count(*) from public.ph_supplier_entries) * 10 + (select count(*) from public.ph_supplier_balances) into k;
  r := r || 'other business sees=' || k || ' (expect 1); ';
  begin perform public.ph_supplier_void(e1, 'not mine'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'other business strikes out=' || msg || ' (expect entry_not_found); ';
  reset role; set local role anon;
  begin perform 1 from public.ph_supplier_balances; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'logged out reads=' || msg || ' (expect denied); ';
  begin perform public.ph_supplier_entry(s1, 'bill', 5, gen_random_uuid()); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'logged out writes=' || msg || ' (expect denied)';
  reset role;
  raise exception 'RESULTS: %', r;
end $$;
