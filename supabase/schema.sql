-- =====================================================================
-- Speechgears – Sales Visit Tracking & Geo-Tagged Photo Verification
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- Safe to re-run: objects are created with IF NOT EXISTS / OR REPLACE.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. PROFILES (one row per login; created automatically on sign-up)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  full_name    text not null,
  employee_id  text unique,
  email        text,
  phone        text,
  role         text not null default 'salesperson' check (role in ('admin','salesperson')),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Role can only become 'admin' via app_metadata (settable only with the
-- service-role key) or by an existing admin. Users can never self-promote.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, employee_id, email, phone, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(upper(trim(new.raw_user_meta_data->>'employee_id')), ''),
    new.email,
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    case when new.raw_app_meta_data->>'role' = 'admin' then 'admin' else 'salesperson' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and is_active);
$$;

-- ---------------------------------------------------------------------
-- 2. VISITS
--    A row is created as 'draft' the moment the visit form is opened
--    (server time), then completed by submit_visit(). Salespeople can
--    never INSERT/UPDATE this table directly – only through the
--    functions below, which validate input and run the fraud checks.
-- ---------------------------------------------------------------------
create sequence if not exists public.visit_code_seq start 1001;

create table if not exists public.visits (
  id                  uuid primary key default gen_random_uuid(),
  visit_code          text unique not null,
  user_id             uuid not null references public.profiles(id) on delete restrict,
  salesperson_name    text not null,
  employee_id         text,
  status              text not null default 'draft'
                      check (status in ('draft','verified','needs_review','suspicious','rejected')),
  auto_status         text,
  form_opened_at      timestamptz not null default now(),   -- server time
  submitted_at        timestamptz,                          -- server time

  centre_name         text,
  doctor_name         text,
  contact_person      text,
  city                text,
  state               text,
  visit_type          text check (visit_type in
                      ('new_centre','existing_centre','doctor_visit','hospital_visit','follow_up')),
  purpose             text,
  remarks             text,

  -- location when the form was opened
  start_latitude      double precision,
  start_longitude     double precision,
  start_accuracy      double precision,
  start_gps_time      timestamptz,

  -- location captured at the moment the photo was taken (the primary location)
  latitude            double precision,
  longitude           double precision,
  gps_accuracy        double precision,
  gps_time            timestamptz,
  address             text,
  geo_city            text,
  geo_state           text,
  maps_link           text generated always as (
                        case when latitude is not null and longitude is not null
                        then 'https://www.google.com/maps?q=' || latitude::text || ',' || longitude::text end
                      ) stored,

  photo_path          text,          -- watermarked image
  original_photo_path text,          -- un-watermarked original capture
  photo_sha256        text,
  photo_dhash         text,
  photo_captured_at   timestamptz,   -- device clock
  photo_width         int,
  photo_height        int,

  device_info         jsonb not null default '{}'::jsonb,
  capture_errors      jsonb not null default '[]'::jsonb,
  flags               jsonb not null default '[]'::jsonb,
  risk_score          int not null default 0,

  review_note         text,
  reviewed_by         uuid references public.profiles(id),
  reviewed_at         timestamptz,
  created_at          timestamptz not null default now()
);

create index if not exists visits_user_idx      on public.visits (user_id, submitted_at desc);
create index if not exists visits_submitted_idx on public.visits (submitted_at desc);
create index if not exists visits_status_idx    on public.visits (status);
create index if not exists visits_sha_idx       on public.visits (photo_sha256);
create index if not exists visits_latlng_idx    on public.visits (latitude, longitude);

create table if not exists public.visit_reviews (
  id          bigint generated always as identity primary key,
  visit_id    uuid not null references public.visits(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  old_status  text,
  new_status  text not null,
  note        text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. HELPERS
-- ---------------------------------------------------------------------
create or replace function public.haversine_m(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

create or replace function public.hamming64(a text, b text)
returns int language sql immutable as $$
  select bit_count(('x' || a)::bit(64) # ('x' || b)::bit(64))::int;
$$;

-- Lower-case, apply common Indian city aliases, drop non-letters.
create or replace function public.normalize_place(t text)
returns text language sql immutable as $$
  select regexp_replace(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(regexp_replace(lower(coalesce(t, '')),
      '\mbangalore\M', 'bengaluru', 'g'),
      '\mbombay\M', 'mumbai', 'g'),
      '\mgurgaon\M', 'gurugram', 'g'),
      '\mcalcutta\M', 'kolkata', 'g'),
      '\mmadras\M', 'chennai', 'g'),
      '\mpoona\M', 'pune', 'g'),
      '\mtrivandrum\M', 'thiruvananthapuram', 'g'),
      '\mcochin\M', 'kochi', 'g'),
      '\mmysore\M', 'mysuru', 'g'),
      '\mbaroda\M', 'vadodara', 'g'),
      '\mvizag\M', 'visakhapatnam', 'g'),
      '\mallahabad\M', 'prayagraj', 'g'),
    '[^a-z]', '', 'g');
$$;

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.visits        enable row level security;
alter table public.visit_reviews enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists visits_select on public.visits;
create policy visits_select on public.visits for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
-- No INSERT / UPDATE / DELETE policies: writes only via SECURITY DEFINER functions.

drop policy if exists reviews_select on public.visit_reviews;
create policy reviews_select on public.visit_reviews for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- 5. VISIT WORKFLOW FUNCTIONS
-- ---------------------------------------------------------------------

-- Called when the salesperson opens the "New Visit" form.
create or replace function public.start_visit(p_device jsonb default '{}'::jsonb)
returns public.visits language plpgsql security definer set search_path = public as $$
declare prof public.profiles; v public.visits;
begin
  select * into prof from public.profiles where id = auth.uid();
  if prof.id is null then raise exception 'Profile not found for this login'; end if;
  if not prof.is_active then raise exception 'Your account is deactivated. Contact your manager.'; end if;

  insert into public.visits (visit_code, user_id, salesperson_name, employee_id, device_info)
  values (
    'SG-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' ||
      lpad(nextval('public.visit_code_seq')::text, 5, '0'),
    prof.id, prof.full_name, prof.employee_id, coalesce(p_device, '{}'::jsonb)
  ) returning * into v;
  return v;
end $$;

-- Records permission / camera / GPS errors against a draft visit.
create or replace function public.log_capture_error(p_visit_id uuid, p_kind text, p_message text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.visits
     set capture_errors = case when jsonb_array_length(capture_errors) >= 50 then capture_errors
                          else capture_errors || jsonb_build_array(jsonb_build_object(
                            'kind', left(coalesce(p_kind, 'unknown'), 60),
                            'message', left(coalesce(p_message, ''), 300),
                            'at', now())) end
   where id = p_visit_id and user_id = auth.uid() and status = 'draft';
end $$;

-- Automated anti-fraud checks. Each flag = {code, severity, message}.
-- Severity: high / medium / low count toward status; info is shown only.
create or replace function public.evaluate_visit(p_visit_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.visits; prev public.visits;
  f jsonb := '[]'::jsonb;
  other_code text; other_name text; d int; n int;
  dist double precision; mins double precision; kmh double precision;
  hi int; md int; lo int; st text;
begin
  select * into v from public.visits where id = p_visit_id;
  if v.id is null then return; end if;

  -- GPS accuracy
  if v.gps_accuracy > 500 then
    f := f || jsonb_build_object('code','GPS_VERY_LOW_ACCURACY','severity','high',
      'message', format('GPS accuracy was ±%s m – too imprecise to confirm the location.', round(v.gps_accuracy)));
  elsif v.gps_accuracy > 100 then
    f := f || jsonb_build_object('code','GPS_LOW_ACCURACY','severity','medium',
      'message', format('GPS accuracy was ±%s m (above the 100 m threshold).', round(v.gps_accuracy)));
  end if;

  -- Exact duplicate photo (same file bytes)
  select o.visit_code, o.salesperson_name into other_code, other_name
    from public.visits o
   where o.id <> v.id and o.status <> 'draft' and o.photo_sha256 = v.photo_sha256
   order by o.submitted_at limit 1;
  if other_code is not null then
    f := f || jsonb_build_object('code','DUPLICATE_PHOTO','severity','high',
      'message', format('Photo file is byte-for-byte identical to visit %s (%s).', other_code, other_name));
  else
    -- Visually similar photo (perceptual hash)
    select o.visit_code, o.salesperson_name, public.hamming64(o.photo_dhash, v.photo_dhash)
      into other_code, other_name, d
      from public.visits o
     where o.id <> v.id and o.status <> 'draft' and o.photo_dhash is not null
       and public.hamming64(o.photo_dhash, v.photo_dhash) <= 10
     order by public.hamming64(o.photo_dhash, v.photo_dhash), o.submitted_at limit 1;
    if other_code is not null then
      f := f || jsonb_build_object('code',
        case when d <= 4 then 'NEAR_DUPLICATE_PHOTO' else 'SIMILAR_PHOTO' end,
        'severity', case when d <= 4 then 'high' else 'medium' end,
        'message', format('Photo looks %s visit %s (%s), difference score %s/64. Follow-ups at the same centre can legitimately look similar.',
          case when d <= 4 then 'nearly identical to' else 'similar to' end, other_code, other_name, d));
    end if;
  end if;

  -- Exactly identical coordinates to another visit (real GPS rarely repeats to 6 decimals)
  select o.visit_code into other_code from public.visits o
   where o.id <> v.id and o.status <> 'draft'
     and round(o.latitude::numeric, 6) = round(v.latitude::numeric, 6)
     and round(o.longitude::numeric, 6) = round(v.longitude::numeric, 6)
   order by o.submitted_at desc limit 1;
  if other_code is not null then
    f := f || jsonb_build_object('code','IDENTICAL_COORDINATES','severity','high',
      'message', format('Coordinates are exactly identical to visit %s. Genuine GPS fixes almost never repeat to 6 decimals – possible mock-location app.', other_code));
  end if;

  -- Same spot (within 25 m) reported as a different centre by the same person (90 days)
  select count(*), min(o.visit_code) into n, other_code from public.visits o
   where o.id <> v.id and o.user_id = v.user_id and o.status <> 'draft'
     and o.submitted_at > v.submitted_at - interval '90 days'
     and o.latitude  between v.latitude  - 0.0005 and v.latitude  + 0.0005
     and o.longitude between v.longitude - 0.0005 and v.longitude + 0.0005
     and public.haversine_m(o.latitude, o.longitude, v.latitude, v.longitude) <= 25
     and public.normalize_place(o.centre_name) <> public.normalize_place(v.centre_name);
  if n > 0 then
    f := f || jsonb_build_object('code','REPEATED_LOCATION',
      'severity', case when n >= 3 then 'high' else 'medium' end,
      'message', format('Captured within 25 m of %s earlier visit(s) logged under a different centre name (e.g. %s).', n, other_code));
  end if;

  -- Time / travel since this person's previous visit
  select * into prev from public.visits o
   where o.user_id = v.user_id and o.id <> v.id and o.status <> 'draft'
     and o.submitted_at < v.submitted_at
   order by o.submitted_at desc limit 1;
  if prev.id is not null then
    mins := extract(epoch from (v.submitted_at - prev.submitted_at)) / 60.0;
    dist := public.haversine_m(prev.latitude, prev.longitude, v.latitude, v.longitude);
    kmh  := case when mins > 0 then (dist / 1000.0) / (mins / 60.0) end;
    if dist > 2000 and (mins <= 0 or kmh > 80) then
      f := f || jsonb_build_object('code','IMPOSSIBLE_TRAVEL','severity','high',
        'message', format('%s km from previous visit %s in only %s min (≈%s km/h).',
          round((dist/1000)::numeric, 1), prev.visit_code, round(mins::numeric), round(coalesce(kmh, 0)::numeric)));
    elsif mins < 10 then
      f := f || jsonb_build_object('code','SHORT_INTERVAL','severity','medium',
        'message', format('Submitted only %s min after previous visit %s.', round(mins::numeric, 1), prev.visit_code));
    end if;
  end if;

  -- City entered vs. city from reverse geocoding
  if coalesce(v.address, '') = '' and coalesce(v.geo_city, '') = '' then
    f := f || jsonb_build_object('code','ADDRESS_UNAVAILABLE','severity','info',
      'message', 'Address lookup was unavailable, so the city could not be cross-checked.');
  elsif strpos(public.normalize_place(coalesce(v.address,'') || ' ' || coalesce(v.geo_city,'')),
               public.normalize_place(v.city)) = 0 then
    f := f || jsonb_build_object('code','CITY_MISMATCH','severity','medium',
      'message', format('Entered city "%s" does not match the GPS address (%s).', v.city, coalesce(nullif(v.geo_city,''), v.address)));
  end if;

  -- Permission / camera / GPS errors during capture
  if jsonb_array_length(v.capture_errors) > 0 then
    f := f || jsonb_build_object('code','CAPTURE_ERRORS','severity','low',
      'message', format('%s location/camera error(s) occurred before this submission.', jsonb_array_length(v.capture_errors)));
  end if;

  -- Device clock / freshness checks
  if v.photo_captured_at < v.form_opened_at - interval '5 minutes' then
    f := f || jsonb_build_object('code','CLOCK_MISMATCH','severity','medium',
      'message', 'Device photo time is earlier than when the visit form was opened – device clock may be altered.');
  elsif v.photo_captured_at > v.submitted_at + interval '5 minutes' then
    f := f || jsonb_build_object('code','CLOCK_MISMATCH','severity','medium',
      'message', 'Device photo time is later than the server submission time – device clock may be altered.');
  elsif v.submitted_at - v.photo_captured_at > interval '60 minutes' then
    f := f || jsonb_build_object('code','LATE_SUBMISSION','severity','low',
      'message', format('Submitted %s min after the photo was taken.', round(extract(epoch from (v.submitted_at - v.photo_captured_at))/60)));
  end if;

  if v.gps_time is not null and abs(extract(epoch from (v.photo_captured_at - v.gps_time))) > 120 then
    f := f || jsonb_build_object('code','STALE_GPS','severity','medium',
      'message', format('GPS fix was %s s apart from the photo capture.', round(abs(extract(epoch from (v.photo_captured_at - v.gps_time))))));
  end if;

  if v.start_latitude is not null then
    dist := public.haversine_m(v.start_latitude, v.start_longitude, v.latitude, v.longitude);
    if dist > 500 then
      f := f || jsonb_build_object('code','LOCATION_MOVED','severity','low',
        'message', format('Photo location is %s m from where the form was opened.', round(dist)));
    end if;
  end if;

  -- Status: never "suspicious" on a single signal.
  select count(*) filter (where e->>'severity' = 'high'),
         count(*) filter (where e->>'severity' = 'medium'),
         count(*) filter (where e->>'severity' = 'low')
    into hi, md, lo
    from jsonb_array_elements(f) e;

  st := case
          when hi >= 2 or (hi >= 1 and md + lo >= 1) or md >= 3 then 'suspicious'
          when hi + md + lo >= 1 then 'needs_review'
          else 'verified'
        end;

  update public.visits
     set flags = f, risk_score = hi * 3 + md * 2 + lo, auto_status = st, status = st
   where id = v.id;
end $$;

-- Completes a draft visit. All values are validated server-side.
create or replace function public.submit_visit(p_visit_id uuid, p jsonb)
returns public.visits language plpgsql security definer set search_path = public as $$
declare
  prof public.profiles; v public.visits;
  lat double precision; lng double precision; acc double precision;
  prefix text; wm text; orig text;
begin
  select * into prof from public.profiles where id = auth.uid();
  if prof.id is null or not prof.is_active then raise exception 'Account inactive or not found'; end if;

  select * into v from public.visits where id = p_visit_id for update;
  if v.id is null or v.user_id <> auth.uid() then raise exception 'Visit not found'; end if;
  if v.status <> 'draft' then raise exception 'This visit has already been submitted'; end if;

  lat := (p->>'latitude')::double precision;
  lng := (p->>'longitude')::double precision;
  acc := (p->>'gps_accuracy')::double precision;
  if lat is null or lng is null or acc is null then
    raise exception 'Live GPS location is required. Allow location access and try again.';
  end if;
  if lat not between -90 and 90 or lng not between -180 and 180 or acc <= 0 then
    raise exception 'Invalid GPS reading';
  end if;

  if coalesce(trim(p->>'centre_name'),'') = '' then raise exception 'Centre / Hospital / Clinic name is required'; end if;
  if coalesce(trim(p->>'doctor_name'),'') = '' then raise exception 'Doctor name is required'; end if;
  if coalesce(trim(p->>'city'),'') = ''        then raise exception 'City is required'; end if;
  if coalesce(trim(p->>'state'),'') = ''       then raise exception 'State is required'; end if;
  if coalesce(trim(p->>'purpose'),'') = ''     then raise exception 'Purpose of visit is required'; end if;
  if (p->>'visit_type') is null or (p->>'visit_type') not in
     ('new_centre','existing_centre','doctor_visit','hospital_visit','follow_up') then
    raise exception 'Invalid visit type';
  end if;

  if coalesce(p->>'photo_sha256','') !~ '^[0-9a-f]{64}$' or coalesce(p->>'photo_dhash','') !~ '^[0-9a-f]{16}$' then
    raise exception 'Photo fingerprint missing – please retake the photo';
  end if;
  if (p->>'photo_captured_at') is null then raise exception 'Photo capture time missing'; end if;

  prefix := auth.uid()::text || '/' || v.id::text || '/';
  wm   := p->>'photo_path';
  orig := p->>'original_photo_path';
  if wm is null or orig is null or left(wm, length(prefix)) <> prefix or left(orig, length(prefix)) <> prefix then
    raise exception 'Invalid photo path';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'visit-photos' and name = wm)
     or not exists (select 1 from storage.objects where bucket_id = 'visit-photos' and name = orig) then
    raise exception 'Photo upload not found – please try submitting again';
  end if;

  update public.visits set
    centre_name       = left(trim(p->>'centre_name'), 200),
    doctor_name       = left(trim(p->>'doctor_name'), 200),
    contact_person    = nullif(left(trim(coalesce(p->>'contact_person','')), 200), ''),
    city              = left(trim(p->>'city'), 100),
    state             = left(trim(p->>'state'), 100),
    visit_type        = p->>'visit_type',
    purpose           = left(trim(p->>'purpose'), 300),
    remarks           = nullif(left(trim(coalesce(p->>'remarks','')), 2000), ''),
    start_latitude    = (p->>'start_latitude')::double precision,
    start_longitude   = (p->>'start_longitude')::double precision,
    start_accuracy    = (p->>'start_accuracy')::double precision,
    start_gps_time    = (p->>'start_gps_time')::timestamptz,
    latitude          = lat,
    longitude         = lng,
    gps_accuracy      = acc,
    gps_time          = (p->>'gps_time')::timestamptz,
    address           = left(p->>'address', 500),
    geo_city          = left(p->>'geo_city', 100),
    geo_state         = left(p->>'geo_state', 100),
    photo_path        = wm,
    original_photo_path = orig,
    photo_sha256      = p->>'photo_sha256',
    photo_dhash       = p->>'photo_dhash',
    photo_captured_at = (p->>'photo_captured_at')::timestamptz,
    photo_width       = (p->>'photo_width')::int,
    photo_height      = (p->>'photo_height')::int,
    submitted_at      = now(),
    status            = 'needs_review'
  where id = v.id;

  perform public.evaluate_visit(v.id);
  select * into v from public.visits where id = p_visit_id;
  return v;
end $$;

-- Manager review decision (admin only), with audit trail.
create or replace function public.review_visit(p_visit_id uuid, p_status text, p_note text default null)
returns public.visits language plpgsql security definer set search_path = public as $$
declare v public.visits;
begin
  if not public.is_admin() then raise exception 'Only admins can review visits'; end if;
  if p_status not in ('verified','needs_review','suspicious','rejected') then raise exception 'Invalid status'; end if;
  select * into v from public.visits where id = p_visit_id for update;
  if v.id is null or v.status = 'draft' then raise exception 'Visit not found'; end if;

  insert into public.visit_reviews (visit_id, reviewer_id, old_status, new_status, note)
  values (v.id, auth.uid(), v.status, p_status, nullif(trim(p_note), ''));

  update public.visits set status = p_status, review_note = nullif(trim(p_note), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = v.id returning * into v;
  return v;
end $$;

-- Dashboard KPIs (India time).
create or replace function public.admin_kpis()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
        m0 date := date_trunc('month', (now() at time zone 'Asia/Kolkata'))::date;
        r jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  with sv as (
    select v.*, (v.submitted_at at time zone 'Asia/Kolkata')::date as d
      from public.visits v where v.status <> 'draft'
  )
  select jsonb_build_object(
    'visits_today',        (select count(*) from sv where d = today),
    'visits_month',        (select count(*) from sv where d >= m0),
    'active_salespeople',  (select count(*) from public.profiles where role = 'salesperson' and is_active),
    'reporting_month',     (select count(distinct user_id) from sv where d >= m0),
    'new_centres_month',   (select count(*) from sv where d >= m0 and visit_type = 'new_centre'),
    'doctor_visits_month', (select count(*) from sv where d >= m0 and visit_type = 'doctor_visit'),
    'followups_month',     (select count(*) from sv where d >= m0 and visit_type = 'follow_up'),
    'needs_review',        (select count(*) from sv where status = 'needs_review'),
    'suspicious',          (select count(*) from sv where status = 'suspicious'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', g::date, 'visits',
                (select count(*) from sv where d = g::date)) order by g), '[]'::jsonb)
                from generate_series(today - 13, today, interval '1 day') g)
  ) into r;
  return r;
end $$;

-- Per-salesperson performance (respects RLS of the caller).
create or replace view public.salesperson_stats with (security_invoker = true) as
select p.id, p.full_name, p.employee_id, p.email, p.is_active,
       count(v.id)                                                  as total_visits,
       count(v.id) filter (where v.visit_type = 'new_centre')       as new_centres,
       count(v.id) filter (where v.visit_type = 'existing_centre')  as existing_centres,
       count(v.id) filter (where v.visit_type = 'doctor_visit')     as doctor_visits,
       count(v.id) filter (where v.visit_type = 'hospital_visit')   as hospital_visits,
       count(v.id) filter (where v.visit_type = 'follow_up')        as follow_ups,
       count(v.id) filter (where v.status = 'verified')             as verified,
       count(v.id) filter (where v.status = 'needs_review')         as needs_review,
       count(v.id) filter (where v.status = 'suspicious')           as suspicious,
       count(v.id) filter (where v.status = 'rejected')             as rejected,
       max(v.submitted_at)                                          as last_visit_at
  from public.profiles p
  left join public.visits v on v.user_id = p.id and v.status <> 'draft'
 where p.role = 'salesperson'
 group by p.id;

-- ---------------------------------------------------------------------
-- 6. FUNCTION PERMISSIONS
-- ---------------------------------------------------------------------
revoke all on function public.start_visit(jsonb)                    from public, anon;
revoke all on function public.log_capture_error(uuid, text, text)   from public, anon;
revoke all on function public.submit_visit(uuid, jsonb)             from public, anon;
revoke all on function public.review_visit(uuid, text, text)        from public, anon;
revoke all on function public.admin_kpis()                          from public, anon;
revoke all on function public.evaluate_visit(uuid)                  from public, anon, authenticated;
revoke all on function public.handle_new_user()                     from public, anon, authenticated;
grant execute on function public.start_visit(jsonb)                  to authenticated;
grant execute on function public.log_capture_error(uuid, text, text) to authenticated;
grant execute on function public.submit_visit(uuid, jsonb)           to authenticated;
grant execute on function public.review_visit(uuid, text, text)      to authenticated;
grant execute on function public.admin_kpis()                        to authenticated;
revoke all on public.visits, public.profiles, public.visit_reviews, public.salesperson_stats from anon;

-- ---------------------------------------------------------------------
-- 7. PHOTO STORAGE (private bucket, JPEG only, 10 MB max)
--    Path: <user id>/<visit id>/<file>.jpg
--    Salespeople may only upload into their OWN folder for an OPEN draft
--    visit, and can never overwrite or delete. Admins can read all.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-photos', 'visit-photos', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists sg_photos_insert on storage.objects;
create policy sg_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'visit-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.visits v
                 where v.id::text = (storage.foldername(name))[2]
                   and v.user_id = auth.uid() and v.status = 'draft')
  );

drop policy if exists sg_photos_select on storage.objects;
create policy sg_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'visit-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- =====================================================================
-- AFTER RUNNING: make your own login an admin (replace the email):
--   update public.profiles set role = 'admin' where email = 'you@speechgears.com';
-- =====================================================================
