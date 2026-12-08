-- ph_dose_labels test. Run after the migration in one block; it RAISES so everything rolls back.
-- Uses the existing demo owners (no auth.users writes); a fixture sale is inserted directly. The staff case
-- switches the pharmacy demo owner's role to staff inside the block.
do $$
declare
  tp uuid := '81e1ffd7-3bd1-4389-852c-7a84389264be';  -- Galmee Pharmacy Demo
  op uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- its owner
  ow uuid := 'b7d70eee-5347-41e8-a5af-9ee93760f83f';  -- Galmee Wholesale Demo owner
  it uuid; sa uuid; ln uuid; l1 uuid; l2 uuid; pr uuid; n int; r text := '';
begin
  select id into it from public.items where tenant_id = tp limit 1;
  insert into public.sales(tenant_id, total, paid, method) values (tp, 100, 100, 'cash') returning id into sa;
  insert into public.sale_lines(tenant_id, sale_id, item_id, qty, price) values (tp, sa, it, 1, 100) returning id into ln;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true);
  l1 := public.ph_set_dose_label(ln, 'Abebe K.', 1, 'tablet', 3, 'after', 5, null, 'am');
  l2 := public.ph_set_dose_label(ln, 'Abebe K.', 2, 'tablet', 2, 'before', 7, 'with water', 'om');
  r := r || 'upsert same id=' || (l1 = l2) || ' rows=' || (select count(*) from public.ph_dose_labels where sale_line_id = ln)
       || ' edited=' || (select dose_qty || '/' || times_per_day || '/' || food_relation || '/' || lang from public.ph_dose_labels where id = l1)
       || ' (expect true 1 2/2/before/om); ';
  begin perform public.ph_set_dose_label(ln, 'X', 0, 'tablet', 3); r := r || 'qty 0 saved; ';
  exception when others then r := r || 'qty0=' || sqlerrm || '; '; end;
  begin perform public.ph_set_dose_label(ln, 'X', 1, 'tablet', 7); r := r || 'times 7 saved; ';
  exception when others then r := r || 'times7=' || sqlerrm || '; '; end;
  begin perform public.ph_set_dose_label(ln, 'X', 1, 'pill', 3); r := r || 'bad unit saved; ';
  exception when others then r := r || 'unit=' || sqlerrm || '; '; end;
  r := r || '(expect bad_label:qty, bad_label:times, bad_label:unit); ';
  begin
    insert into public.ph_dose_labels(tenant_id, sale_id, sale_line_id, patient_name, dose_qty, dose_unit, times_per_day)
      values (tp, sa, ln, 'Y', 1, 'tablet', 1);
    r := r || 'direct insert allowed (expect refused); ';
  exception when insufficient_privilege then r := r || 'direct insert=refused; ';
  end;
  n := public.ph_seed_dose_presets();
  r := r || 'seeded=' || n || ' again=' || public.ph_seed_dose_presets() || ' (expect 15 0); ';
  pr := public.ph_save_dose_preset('1x3 test', 1, 'tablet', 3, 'after', 5, 5);
  perform public.ph_toggle_dose_preset(pr, false);
  r := r || 'owner preset active=' || (select active from public.ph_dose_presets where id = pr) || ' (expect false); ';

  -- Staff: may label, may not change presets.
  perform set_config('role', 'postgres', true);
  update public.profiles set role = 'staff' where user_id = op;
  perform set_config('role', 'authenticated', true);
  r := r || 'staff label=' || (public.ph_set_dose_label(ln, 'Abebe K.', 1, 'capsule', 4) = l1);
  begin perform public.ph_save_dose_preset('staff', 1, 'tablet', 1); r := r || ' staff preset saved; ';
  exception when others then r := r || ' staff preset=' || sqlerrm || '; '; end;
  r := r || '(expect true not_allowed); ';

  -- Another business: sees nothing, cannot label this line.
  perform set_config('request.jwt.claims', json_build_object('sub', ow, 'role', 'authenticated')::text, true);
  r := r || 'other sees labels=' || (select count(*) from public.ph_dose_labels where sale_line_id = ln)
       || ' presets=' || (select count(*) from public.ph_dose_presets where tenant_id = tp) || ' (expect 0 0); ';
  begin perform public.ph_set_dose_label(ln, 'Z', 1, 'tablet', 1); r := r || 'other labelled (expect sale_line_not_found); ';
  exception when others then r := r || 'other label=' || sqlerrm || '; '; end;

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin perform 1 from public.ph_dose_labels limit 1; r := r || 'anon read (expect refused); ';
  exception when insufficient_privilege then r := r || 'anon read=refused; '; end;
  perform set_config('role', 'postgres', true);
  r := r || 'anon may label=' || has_function_privilege('anon', 'public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text)', 'execute') || ' (expect false); ';
  raise exception 'PH_DOSE_TEST_RESULTS: %', r;
end $$;
