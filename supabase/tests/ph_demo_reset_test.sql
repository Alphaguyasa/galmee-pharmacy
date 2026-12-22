-- ph_demo_reset test. Run after ph_demo_seed_v2 and ph_demo_reset; it RAISES so everything rolls back.
-- Uses the "Galmee Pharmacy Demo" business and its owner (live: the real demo account; locally: the fixture).
do $$
declare v_demo uuid; v_owner uuid; v_staff uuid := gen_random_uuid(); v_other uuid; v_other_owner uuid := gen_random_uuid();
  r text := ''; msg text; n int; snap1 text; snap2 text; other_items int;
begin
  select t.id into v_demo from public.tenants t where t.name = 'Galmee Pharmacy Demo' and t.vertical = 'pharmacy' limit 1;
  select p.user_id into v_owner from public.profiles p where p.tenant_id = v_demo and p.role = 'owner' and p.active limit 1;
  insert into auth.users(id, aud, role, email) values (v_staff, 'authenticated', 'authenticated', 'phreset-s@test.invalid'),
    (v_other_owner, 'authenticated', 'authenticated', 'phreset-o@test.invalid');
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_staff, v_demo, 'Demo staff', 'staff');
  insert into public.tenants(name, vertical) values ('Ras Pharmacy (real)', 'pharmacy') returning id into v_other;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_other_owner, v_other, 'Real owner', 'owner');
  insert into public.items(tenant_id, name_en) values (v_other, 'Real item');
  select count(*) into other_items from public.items where tenant_id <> v_demo;

  perform set_config('role', 'authenticated', true);
  -- a scribble on the demo: a walk-out and an extra customer, both must go
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  n := public.ph_demo_reset();
  r := r || 'first reset items=' || n || ' (expect 40); ';
  perform set_config('role', 'postgres', true);
  insert into public.customers(tenant_id, name) values (v_demo, 'Scribble customer');
  insert into public.ph_walkouts(tenant_id, label) values (v_demo, 'Scribble walk-out');
  select string_agg(i.sku || '/' || b.batch_no || '/' || b.expiry_date || '/' || b.qty, ',' order by i.sku, b.batch_no) into snap1
    from public.stock_batches b join public.items i on i.id = b.item_id where b.tenant_id = v_demo;
  perform set_config('role', 'authenticated', true);
  n := public.ph_demo_reset();
  r := r || 'second reset items=' || n || ' (expect 40); ';
  perform set_config('role', 'postgres', true);
  select string_agg(i.sku || '/' || b.batch_no || '/' || b.expiry_date || '/' || b.qty, ',' order by i.sku, b.batch_no) into snap2
    from public.stock_batches b join public.items i on i.id = b.item_id where b.tenant_id = v_demo;
  r := r || 'expiry board same after two resets=' || (snap1 is not null and snap1 = snap2) || ' (expect true); ';
  select count(*) into n from public.stock_batches where tenant_id = v_demo and expiry_date < current_date + 30 and qty > 0;
  r := r || 'urgent batches present=' || (n > 0) || ' (expect true); ';
  select count(*) into n from public.customers where tenant_id = v_demo;
  r := r || 'customers=' || n || ' (expect 15); ';
  select count(*) into n from public.sales where tenant_id = v_demo;
  r := r || 'sales=' || n || ' (expect 20); ';
  select count(*) into n from public.ph_walkouts where tenant_id = v_demo;
  r := r || 'scribbles gone=' || (n = 0) || ' (expect true); ';
  select count(*) into n from public.items where tenant_id <> v_demo;
  r := r || 'other businesses untouched=' || (n = other_items) || ' (expect true); ';
  select count(*) into n from public.profiles where tenant_id = v_demo and user_id in (v_owner, v_staff);
  r := r || 'accounts kept=' || n || ' (expect 2); ';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  begin perform public.ph_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'staff=' || msg || ' (expect owner_only); ';
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_owner, 'role', 'authenticated')::text, true);
  begin perform public.ph_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'real business owner=' || msg || ' (expect not_demo_tenant); ';
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.items where tenant_id = v_other;
  r := r || 'real business items=' || n || ' (expect 1); ';
  perform set_config('role', 'anon', true);
  begin perform public.ph_demo_reset(); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS: %', r;
end $$;
