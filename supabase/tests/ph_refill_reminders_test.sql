-- Test for 20261220090000_ph_refill_reminders.sql (run after the migration). One block that always
-- ends with an exception, so nothing is kept. Prints RESULTS: name=value (expect x); ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  c_tg uuid; c_sms uuid; c_none uuid; c_b uuid; i_a uuid; i_b uuid;
  r jsonb; n int; v text; res text := '';
  procedure_ok boolean;
begin
  insert into public.tenants(id, name, vertical) values (ta, 'Refill A', 'pharmacy'), (tb, 'Refill B', 'pharmacy');
  if to_regclass('auth.users') is not null then  -- live: profiles point at real sign-in users
    insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', 'phr-' || u || '@test.invalid'
      from unnest(array[ua, us, ub]) u;
  end if;
  insert into public.profiles(user_id, tenant_id, full_name, role) values
    (ua, ta, 'Owner A', 'owner'), (us, ta, 'Staff A', 'staff'), (ub, tb, 'Owner B', 'owner');
  insert into public.customers(id, tenant_id, name, phone, telegram_chat_id) values
    (gen_random_uuid(), ta, 'Tg', null, '123456789') returning id into c_tg;
  insert into public.customers(tenant_id, name, phone) values (ta, 'Sms', '0911 22-33-44') returning id into c_sms;
  insert into public.customers(tenant_id, name, phone) values (ta, 'None', 'call me') returning id into c_none;
  insert into public.customers(tenant_id, name, phone) values (tb, 'B cust', '0911000000') returning id into c_b;
  insert into public.items(tenant_id, name_en, name_am) values (ta, 'Metformin 500', 'ሜትፎርሚን') returning id into i_a;
  insert into public.items(tenant_id, name_en) values (tb, 'Insulin') returning id into i_b;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);

  -- no consent yet
  begin perform public.ph_queue_refill_reminder(c_tg, i_a, 'Metformin 500 is due'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('no consent=%s (expect no_consent); ', v);

  -- staff records consent; direct writes are refused
  perform public.ph_set_refill_consent(c_tg, true);
  perform public.ph_set_refill_consent(c_sms, true);
  perform public.ph_set_refill_consent(c_none, true);
  select count(*) into n from public.ph_refill_consents where withdrawn_at is null;
  res := res || format('consents visible=%s (expect 3); ', n);
  begin insert into public.ph_refill_consents(customer_id) values (c_tg); v := 'inserted';
  exception when others then v := 'denied'; end;
  res := res || format('direct insert=%s (expect denied); ', v);

  -- body must name the item (any of its names)
  begin perform public.ph_queue_refill_reminder(c_tg, i_a, 'Come buy something'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('body without item=%s (expect bad_body); ', v);

  r := public.ph_queue_refill_reminder(c_tg, i_a, 'ሜትፎርሚን ጊዜው ደርሷል');
  res := res || format('telegram=%s (expect telegram); ', r->>'channel');
  reset role;
  select class || '/' || persona || '/' || to_addr into v from public.notifications where id = (r->>'id')::uuid;
  res := res || format('row=%s (expect hint/customer/123456789); ', v);
  perform set_config('role', 'authenticated', true);

  begin perform public.ph_queue_refill_reminder(c_tg, i_a, 'Metformin 500 is due'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('second within 7 days=%s (expect recently_sent); ', v);

  r := public.ph_queue_refill_reminder(c_sms, i_a, 'Metformin 500 is due');
  reset role;
  select to_addr into v from public.notifications where id = (r->>'id')::uuid;
  res := res || format('sms=%s to %s (expect sms to 0911223344); ', r->>'channel', v);
  perform set_config('role', 'authenticated', true);

  begin perform public.ph_queue_refill_reminder(c_none, i_a, 'Metformin 500 is due'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('no contact=%s (expect no_contact); ', v);

  -- other business: its customer and item are invisible
  begin perform public.ph_set_refill_consent(c_b, true); v := 'set';
  exception when others then v := sqlerrm; end;
  res := res || format('foreign customer consent=%s (expect customer_not_found); ', v);
  begin perform public.ph_queue_refill_reminder(c_tg, i_b, 'Insulin'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('foreign item=%s (expect item_not_found); ', v);

  -- stop: withdraws, and nothing more is sent
  perform public.ph_set_refill_consent(c_sms, false);
  begin perform public.ph_queue_refill_reminder(c_sms, i_a, 'Metformin 500'); v := 'sent';
  exception when others then v := sqlerrm; end;
  res := res || format('after stop=%s (expect no_consent); ', v);

  -- business B sees none of A's rows
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select (select count(*) from public.ph_refill_consents) + (select count(*) from public.ph_refill_reminders) into n;
  res := res || format('B sees A rows=%s (expect 0); ', n);

  -- anon cannot call
  perform set_config('role', 'anon', true);
  begin perform public.ph_set_refill_consent(c_tg, true); v := 'ran';
  exception when others then v := 'denied'; end;
  res := res || format('anon=%s (expect denied)', v);

  raise exception 'RESULTS: %', res;
end $test$;
