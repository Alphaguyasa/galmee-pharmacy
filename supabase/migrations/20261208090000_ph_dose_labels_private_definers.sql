-- Keep the security definer bodies of the 2026-12-07 pharmacy and wholesale functions in the private schema
-- (not reachable over the API) and expose thin security invoker wrappers with the same names, arguments and
-- defaults in public (the house pattern; security advisor lint 0029). Behaviour is unchanged.

alter function public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) set schema private;
alter function public.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) set schema private;
alter function public.ph_toggle_dose_preset(uuid, boolean) set schema private;
alter function public.ph_seed_dose_presets() set schema private;

create function public.ph_set_dose_label(
  p_sale_line uuid, p_patient text, p_qty numeric, p_unit text, p_times integer,
  p_food text default 'any', p_days integer default null, p_note text default null, p_lang text default 'am'
) returns uuid language sql security invoker set search_path = '' as $$
  select private.ph_set_dose_label(p_sale_line, p_patient, p_qty, p_unit, p_times, p_food, p_days, p_note, p_lang)
$$;
create function public.ph_save_dose_preset(
  p_name text, p_qty numeric, p_unit text, p_times integer, p_food text default 'any', p_days integer default null,
  p_sort integer default 100, p_id uuid default null
) returns uuid language sql security invoker set search_path = '' as $$
  select private.ph_save_dose_preset(p_name, p_qty, p_unit, p_times, p_food, p_days, p_sort, p_id)
$$;
create function public.ph_toggle_dose_preset(p_id uuid, p_active boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.ph_toggle_dose_preset(p_id, p_active)
$$;
create function public.ph_seed_dose_presets()
returns integer language sql security invoker set search_path = '' as $$
  select private.ph_seed_dose_presets()
$$;

revoke all on function private.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) from public, anon;
revoke all on function private.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) from public, anon;
revoke all on function private.ph_toggle_dose_preset(uuid, boolean) from public, anon;
revoke all on function private.ph_seed_dose_presets() from public, anon;
grant execute on function private.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) to authenticated;
grant execute on function private.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) to authenticated;
grant execute on function private.ph_toggle_dose_preset(uuid, boolean) to authenticated;
grant execute on function private.ph_seed_dose_presets() to authenticated;

revoke all on function public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) from public, anon;
revoke all on function public.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) from public, anon;
revoke all on function public.ph_toggle_dose_preset(uuid, boolean) from public, anon;
revoke all on function public.ph_seed_dose_presets() from public, anon;
grant execute on function public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) to authenticated, service_role;
grant execute on function public.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) to authenticated, service_role;
grant execute on function public.ph_toggle_dose_preset(uuid, boolean) to authenticated, service_role;
grant execute on function public.ph_seed_dose_presets() to authenticated, service_role;
