-- Dose labels (PH1 steps 1 and 2). One printed sticker per sold drug: structured dose fields only, so the
-- am/om/en sentence is composed from reviewed words and is never free text typed at the counter.
-- Reads: members of the business. Writes: only through the functions below (no direct insert/update/delete).

create table public.ph_dose_labels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  sale_line_id uuid not null unique references public.sale_lines(id) on delete cascade,
  patient_name text not null check (length(btrim(patient_name)) between 1 and 60),
  dose_qty numeric not null check (dose_qty > 0 and dose_qty <= 20),
  dose_unit text not null check (dose_unit in ('tablet', 'capsule', 'ml', 'drop', 'puff', 'sachet', 'application')),
  times_per_day integer not null check (times_per_day between 1 and 6),
  food_relation text not null default 'any' check (food_relation in ('before', 'after', 'with', 'any', 'empty_stomach')),
  duration_days integer check (duration_days between 1 and 90),
  note text check (length(note) <= 120),
  lang text not null default 'am' check (lang in ('am', 'om', 'en')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ph_dose_labels_tenant_idx on public.ph_dose_labels (tenant_id, created_at desc);
create index ph_dose_labels_sale_idx on public.ph_dose_labels (sale_id);

create table public.ph_dose_presets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  dose_qty numeric not null check (dose_qty > 0 and dose_qty <= 20),
  dose_unit text not null check (dose_unit in ('tablet', 'capsule', 'ml', 'drop', 'puff', 'sachet', 'application')),
  times_per_day integer not null check (times_per_day between 1 and 6),
  food_relation text not null default 'any' check (food_relation in ('before', 'after', 'with', 'any', 'empty_stomach')),
  duration_days integer check (duration_days between 1 and 90),
  sort integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index ph_dose_presets_tenant_idx on public.ph_dose_presets (tenant_id, active, sort);

alter table public.ph_dose_labels enable row level security;
alter table public.ph_dose_presets enable row level security;
create policy ph_dose_labels_sel on public.ph_dose_labels for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy ph_dose_presets_sel on public.ph_dose_presets for select to authenticated
  using (tenant_id = (select private.current_tenant()));
revoke all on public.ph_dose_labels, public.ph_dose_presets from anon, authenticated;
grant select on public.ph_dose_labels, public.ph_dose_presets to authenticated;

-- Any active member: write (or rewrite) the label of one sold line of their own business.
create or replace function public.ph_set_dose_label(
  p_sale_line uuid, p_patient text, p_qty numeric, p_unit text, p_times integer,
  p_food text default 'any', p_days integer default null, p_note text default null, p_lang text default 'am'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_sale uuid;
  v_id uuid;
begin
  select sl.sale_id into v_sale
    from public.sale_lines sl join public.sales s on s.id = sl.sale_id
   where sl.id = p_sale_line and s.tenant_id = v_tenant and sl.tenant_id = v_tenant;
  if v_sale is null then raise exception 'sale_line_not_found' using errcode = 'P0002'; end if;

  if p_patient is null or length(btrim(p_patient)) not between 1 and 60 then raise exception 'bad_label:patient' using errcode = '22023'; end if;
  if p_qty is null or p_qty <= 0 or p_qty > 20 then raise exception 'bad_label:qty' using errcode = '22023'; end if;
  if p_unit is null or p_unit not in ('tablet', 'capsule', 'ml', 'drop', 'puff', 'sachet', 'application') then raise exception 'bad_label:unit' using errcode = '22023'; end if;
  if p_times is null or p_times not between 1 and 6 then raise exception 'bad_label:times' using errcode = '22023'; end if;
  if coalesce(p_food, 'any') not in ('before', 'after', 'with', 'any', 'empty_stomach') then raise exception 'bad_label:food' using errcode = '22023'; end if;
  if p_days is not null and p_days not between 1 and 90 then raise exception 'bad_label:days' using errcode = '22023'; end if;
  if p_note is not null and length(p_note) > 120 then raise exception 'bad_label:note' using errcode = '22023'; end if;
  if coalesce(p_lang, 'am') not in ('am', 'om', 'en') then raise exception 'bad_label:lang' using errcode = '22023'; end if;

  insert into public.ph_dose_labels as d (tenant_id, sale_id, sale_line_id, patient_name, dose_qty, dose_unit, times_per_day,
                                         food_relation, duration_days, note, lang, created_by)
  values (v_tenant, v_sale, p_sale_line, btrim(p_patient), p_qty, p_unit, p_times, coalesce(p_food, 'any'), p_days,
          nullif(btrim(p_note), ''), coalesce(p_lang, 'am'), auth.uid())
  on conflict (sale_line_id) do update set
    patient_name = excluded.patient_name, dose_qty = excluded.dose_qty, dose_unit = excluded.dose_unit,
    times_per_day = excluded.times_per_day, food_relation = excluded.food_relation, duration_days = excluded.duration_days,
    note = excluded.note, lang = excluded.lang, updated_at = now()
  where d.tenant_id = v_tenant
  returning id into v_id;
  return v_id;
end $$;

-- Owner or manager: add a preset, or change one (p_id given).
create or replace function public.ph_save_dose_preset(
  p_name text, p_qty numeric, p_unit text, p_times integer, p_food text default 'any', p_days integer default null,
  p_sort integer default 100, p_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_id uuid;
begin
  if coalesce((select private.current_app_role())::text, '') not in ('owner', 'manager') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.ph_dose_presets (tenant_id, name, dose_qty, dose_unit, times_per_day, food_relation, duration_days, sort)
      values (v_tenant, btrim(p_name), p_qty, p_unit, p_times, coalesce(p_food, 'any'), p_days, coalesce(p_sort, 100))
      returning id into v_id;
  else
    update public.ph_dose_presets set name = btrim(p_name), dose_qty = p_qty, dose_unit = p_unit, times_per_day = p_times,
           food_relation = coalesce(p_food, 'any'), duration_days = p_days, sort = coalesce(p_sort, 100)
     where id = p_id and tenant_id = v_tenant
     returning id into v_id;
    if v_id is null then raise exception 'preset_not_found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.ph_toggle_dose_preset(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.core_require_tenant();
begin
  if coalesce((select private.current_app_role())::text, '') not in ('owner', 'manager') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.ph_dose_presets set active = coalesce(p_active, true) where id = p_id and tenant_id = v_tenant;
  if not found then raise exception 'preset_not_found' using errcode = 'P0002'; end if;
end $$;

-- Any active member: the 15 common regimens, added once per business (does nothing when presets exist).
create or replace function public.ph_seed_dose_presets()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('ph_dose_presets:' || v_tenant::text, 0));
  if exists (select 1 from public.ph_dose_presets where tenant_id = v_tenant) then return 0; end if;
  insert into public.ph_dose_presets (tenant_id, name, dose_qty, dose_unit, times_per_day, food_relation, duration_days, sort)
  values
    (v_tenant, '1x3 after food, 5 days',  1,   'tablet',  3, 'after',  5, 10),
    (v_tenant, '1x3 after food, 7 days',  1,   'tablet',  3, 'after',  7, 20),
    (v_tenant, '1x2 after food, 5 days',  1,   'tablet',  2, 'after',  5, 30),
    (v_tenant, '1x2 after food, 7 days',  1,   'tablet',  2, 'after',  7, 40),
    (v_tenant, '1x1 after food, 30 days', 1,   'tablet',  1, 'after', 30, 50),
    (v_tenant, '2x3 after food, 3 days',  2,   'tablet',  3, 'after',  3, 60),
    (v_tenant, '1x3 capsule, 7 days',     1,   'capsule', 3, 'any',    7, 70),
    (v_tenant, '1x2 capsule, 7 days',     1,   'capsule', 2, 'any',    7, 80),
    (v_tenant, '1x4 capsule, 5 days',     1,   'capsule', 4, 'any',    5, 90),
    (v_tenant, '1x1 empty stomach, 14 days', 1, 'capsule', 1, 'empty_stomach', 14, 100),
    (v_tenant, '5 ml x3, 5 days',         5,   'ml',      3, 'after',  5, 110),
    (v_tenant, '10 ml x3, 5 days',        10,  'ml',      3, 'after',  5, 120),
    (v_tenant, '2 drops x3, 7 days',      2,   'drop',    3, 'any',    7, 130),
    (v_tenant, '2 puffs x2',              2,   'puff',    2, 'any',   null, 140),
    (v_tenant, 'Apply x2, 7 days',        1,   'application', 2, 'any', 7, 150);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) from public, anon;
revoke all on function public.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) from public, anon;
revoke all on function public.ph_toggle_dose_preset(uuid, boolean) from public, anon;
revoke all on function public.ph_seed_dose_presets() from public, anon;
grant execute on function public.ph_set_dose_label(uuid, text, numeric, text, integer, text, integer, text, text) to authenticated;
grant execute on function public.ph_save_dose_preset(text, numeric, text, integer, text, integer, integer, uuid) to authenticated;
grant execute on function public.ph_toggle_dose_preset(uuid, boolean) to authenticated;
grant execute on function public.ph_seed_dose_presets() to authenticated;
