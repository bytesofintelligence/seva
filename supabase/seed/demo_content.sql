-- ============================================================================
-- SEVA demo content: Jalaram Soup Kitchen
-- For store screenshots, App Store / Google Play reviewers and tester demos.
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> New query -> paste all of
-- this -> Run. Safe to run again: it clears and recreates ONLY this charity's
-- opportunities, weekly sessions and sponsorship items (and the sign-ups and
-- pledges on them).
--
-- BEFORE RUNNING, in the app:
--   1. Both accounts below exist and their emails are verified.
--   2. The charity account has been approved and has finished charity setup.
--   3. Run migration 044 first, so pledge references start YGA- / NGA-.
--
-- The charity's details (name, number, contact, bank) are the real Jalaram
-- Soup Kitchen details. The volunteer (Maya Thompson) is fictional.
--
-- Dates: weekly sessions run every week for the next year, except the
-- Christmas break. The last Friday before the break is the Friday nearest
-- 18 December; the first Friday back is the Friday nearest 15 January.
-- Thursday sessions follow the same weeks. One-off sessions are set in
-- January 2027; if the script is run after a date has passed, that session
-- moves forward by whole weeks so it is always upcoming.
-- ============================================================================

-- ---- Small helpers (only exist for this SQL Editor session) ----------------

-- The Friday closest to a date (e.g. 18 Dec 2027 -> Fri 17 Dec 2027).
CREATE OR REPLACE FUNCTION pg_temp.nearest_friday(d DATE) RETURNS DATE
LANGUAGE sql IMMUTABLE AS $$
  SELECT d + ((5 - EXTRACT(DOW FROM d)::INT + 10) % 7) - 3
$$;

-- Is this Friday in the Christmas break? (after the Friday nearest 18 Dec,
-- before the Friday nearest 15 Jan)
CREATE OR REPLACE FUNCTION pg_temp.in_christmas_break(friday DATE) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT friday > pg_temp.nearest_friday(make_date(EXTRACT(YEAR FROM friday)::INT, 12, 18))
      OR friday < pg_temp.nearest_friday(make_date(EXTRACT(YEAR FROM friday)::INT, 1, 15))
$$;

-- A one-off date, moved forward by whole weeks if it is less than 2 days away.
CREATE OR REPLACE FUNCTION pg_temp.upcoming(d DATE) RETURNS DATE
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN d >= (NOW() AT TIME ZONE 'Europe/London')::DATE + 2 THEN d
    ELSE d + 7 * CEIL((((NOW() AT TIME ZONE 'Europe/London')::DATE + 2) - d) / 7.0)::INT
  END
$$;

-- London local date + time -> timestamptz
CREATE OR REPLACE FUNCTION pg_temp.at_london(d DATE, t TIME) RETURNS TIMESTAMPTZ
LANGUAGE sql IMMUTABLE AS $$
  SELECT (d + t) AT TIME ZONE 'Europe/London'
$$;

-- Unsplash photo ids -> full links (free licence; hotlinking is encouraged).
CREATE OR REPLACE FUNCTION pg_temp.photos(VARIADIC ids TEXT[]) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY(SELECT 'https://images.unsplash.com/photo-' || i || '?w=1200&q=80' FROM unnest(ids) AS i)
$$;

DO $$
DECLARE
  -- ---- Change these if you like -------------------------------------------
  c_volunteer_email CONSTANT TEXT := 'seva.app108+review.volunteer@gmail.com';
  c_charity_email   CONSTANT TEXT := 'seva.app108+review.charity@gmail.com';
  c_charity_name    CONSTANT TEXT := 'Jalaram Soup Kitchen';
  -- -------------------------------------------------------------------------

  -- Places used again and again
  c_feed_location   CONSTANT TEXT := 'Opposite Zimbabwe House, 429 Strand, London WC2R 0JR';
  c_warehouse       CONSTANT TEXT := 'Our warehouse (old Debenhams), Station Road, Harrow HA1 1NA';
  c_mandir          CONSTANT TEXT := 'Shree Jalaram Mandir, 39-45 Oldfield Lane South, Greenford UB6 9LB';
  c_stanmore        CONSTANT TEXT := 'Stanmore Station, London Road, Stanmore HA7 4PD';

  v_volunteer   UUID;
  v_coordinator UUID;
  v_charity     UUID;
  v_feed        UUID;   -- series: Friday Charing Cross Homeless Feed
  v_van         UUID;   -- series: Friday van driver
  v_sandwich    UUID;   -- series: Friday sandwich making
  v_sortpack    UUID;   -- series: Thursday warehouse sort & pack
  v_party_food  UUID;
  v_waitrose    UUID;
  v_sewa_item   UUID;
  v_pizza_item  UUID;
  v_pledge      UUID;
  v_first_feed  DATE;
  v_today       DATE := (NOW() AT TIME ZONE 'Europe/London')::DATE;
BEGIN
  -- ---- Find the two accounts ----------------------------------------------
  SELECT id INTO v_volunteer   FROM auth.users WHERE email = c_volunteer_email;
  SELECT id INTO v_coordinator FROM auth.users WHERE email = c_charity_email;

  IF v_volunteer IS NULL THEN
    RAISE EXCEPTION 'No account for % - create it in the app first', c_volunteer_email;
  END IF;
  IF v_coordinator IS NULL THEN
    RAISE EXCEPTION 'No account for % - create it in the app first', c_charity_email;
  END IF;
  IF (SELECT role FROM public.profiles WHERE id = v_coordinator) IS DISTINCT FROM 'charity' THEN
    RAISE EXCEPTION 'The charity account is not approved yet - approve it first';
  END IF;

  SELECT id INTO v_charity FROM public.charities WHERE owner_id = v_coordinator;
  IF v_charity IS NULL THEN
    RAISE EXCEPTION 'The charity account has not finished charity setup in the app yet';
  END IF;

  -- ---- Volunteer profile (fictional) ---------------------------------------
  UPDATE public.profiles SET
    full_name   = 'Maya Thompson',
    phone       = '07700 900123',
    bio         = $t$Uni student who loves cooking and meeting new people. I try to make it to the Friday feed most weeks, often with my flatmates.$t$,
    location    = 'Harrow, London',
    can_drive   = true,
    can_drive_van = false,
    can_collect_and_deliver = true,
    skills      = '{own_car,heavy_lifting,age_18,speaks_gujarati}',
    custom_skills = '{Baking}',
    profile_completed = true
  WHERE id = v_volunteer;

  -- ---- Coordinator profile ------------------------------------------------
  UPDATE public.profiles SET
    full_name = 'Dr Mansukh Morjaria',
    phone     = '07939 434084',
    profile_completed = true
  WHERE id = v_coordinator;

  -- ---- Charity profile ----------------------------------------------------
  UPDATE public.charities SET
    name        = c_charity_name,
    verified    = true,
    charity_reg_status = 'uk-registered',
    charity_number     = '1104605',
    charity_country    = NULL,
    website     = 'https://jalarammandir.co.uk/serving-humanity/',
    instagram_handle = 'shreejalaramtemplegreenford',
    twitter_handle   = NULL,
    facebook_url     = NULL,
    contact_name  = 'Dr Mansukh Morjaria',
    contact_email = 'mansukhm@hotmail.com',
    contact_phone = '07939 434084',
    address     = c_mandir,
    operating_areas = 'Harrow, Greenford, Stanmore, Canons Park and Charing Cross in central London',
    description = $t$Welcome to Jalaram Soup Kitchen: serving humanity with compassion. We're part of Shree Jalaram Mandir Greenford, inspired by the teachings of Saint Shree Jalaram Bapa. For 8 years, our volunteers have served free hot and cold food, drinks, warm clothing, bedding and toiletries to 300+ homeless and needy people at Charing Cross, every Friday evening.$t$,
    mission     = $t$We believe no one should go hungry. Beyond feeding the body, we aim to nurture the spirit, bringing hope, dignity and kindness to every interaction. Together, let's serve humanity, one meal at a time.$t$,
    how_it_works = $t$Every week, our volunteers come together to collect, cook, pack and serve, in a warm and welcoming environment. Here's how a week fits together, and where you can help:

🛒 Collecting: volunteers collect surplus and donated food from supermarkets and generous families in their own cars, and drop it at our Harrow warehouse.

📦 Thursday evening: we sort and pack everything at the warehouse, ready for Friday.

🥪 Friday lunchtime: a big team makes sandwiches and packs food bags at the warehouse.

🚐 Friday 4:30 pm: two volunteers drive our charity van from Stanmore into Charing Cross, stopping for fresh fruit and veg and hot pizza on the way.

🍲 Friday 6:30–8:30 pm: the Charing Cross Homeless Feed, opposite Zimbabwe House on the Strand, serving 300+ guests.

Where does the food come from? With help from corporate donors such as Tesco, Waitrose, Asda, FareShare, Harrow Foodbank and The Felix Project (set up to fight hunger and food waste), plus donations from individual donors. Some items we have to buy ourselves, and that's where sponsorship makes a huge difference.

Come once, or every week: there's no commitment, and we'd love to have you.$t$,
    key_services = $t$• Charing Cross Homeless Feed, every Friday 6:30–8:30 pm (300+ guests)
• Free hot food: pizza, samosas, rice and curry, baked pasta
• Free cold food: cheese salad sandwiches, cakes, crisps, chocolates, popcorn, fresh fruit, vegetables and groceries
• Hot and cold drinks
• Warm clothing and bedding: sleeping bags, blankets and duvets
• Toiletries
• Collecting surplus food from supermarkets and families, so good food isn't wasted$t$,
    volunteer_requirements = $t$Everyone is welcome, and no experience is needed.

👨‍👩‍👧 Families are welcome. Children must be accompanied by a parent or guardian.
🎓 Uni students, company teams and groups of friends come along regularly. Sign up as a group in one go.
🚗 Collection and delivery drivers must be 18 or over. Van drivers need a full UK licence that covers our van.
💪 Some tasks involve heavy lifting, but plenty don't.
🧤 Gloves are provided.

Wish to volunteer or donate? Contact Dr Mansukh Morjaria on 07939 434084 or mansukhm@hotmail.com, or find us on Instagram @shreejalaramtemplegreenford.$t$
  WHERE id = v_charity;

  -- Bank details for sponsorship (the charity's real account, as published
  -- for donations to the Mandir).
  INSERT INTO public.charity_bank_details (charity_id, bank_account_name, bank_sort_code, bank_account_number)
  VALUES (v_charity, 'Raghuvanshi Mahajan London RAMA', '20-92-60', '43543323')
  ON CONFLICT (charity_id) DO UPDATE SET
    bank_account_name = EXCLUDED.bank_account_name,
    bank_sort_code = EXCLUDED.bank_sort_code,
    bank_account_number = EXCLUDED.bank_account_number;

  -- ---- Clear previous content for THIS charity only -----------------------
  DELETE FROM public.opportunities      WHERE charity_id = v_charity;
  DELETE FROM public.opportunity_series WHERE charity_id = v_charity;
  DELETE FROM public.sponsorship_items  WHERE charity_id = v_charity;

  -- ==========================================================================
  -- WEEKLY SESSIONS
  -- ==========================================================================

  -- ---- 1. The flagship: Friday Charing Cross Homeless Feed (pinned) --------
  INSERT INTO public.opportunity_series
    (charity_id, title, recurrence_type, recurrence_day_of_week, template_time,
     template_duration_minutes, generate_weeks_ahead, template)
  VALUES
    (v_charity, 'Charing Cross Homeless Feed', 'weekly', 5, '18:30:00', 120, 12,
     jsonb_build_object(
       'title', 'Charing Cross Homeless Feed',
       'description', $t$This is the heart of everything we do. Every Friday evening, rain or shine, we set up opposite Zimbabwe House on the Strand and serve 300+ homeless and needy guests a proper meal, a hot drink and a friendly face.

🕡 Fridays, 6:30 pm – 8:30 pm

There's a job for everyone:
☕ Making tea and coffee for our guests
🍕 Packing pizza and samosas into bags
🍎 Handing out fruit, vegetables and bread
🥫 Giving out tins, cereals and groceries
🍉 Cutting fresh fruit like watermelon and pineapple (on summer evenings the ice-cream van sometimes pays us a visit!)
🧥 Sharing warm clothes, blankets and toiletries
…and everything in between.

Some jobs involve heavy lifting, but most don't, so everyone is welcome. You'll be outdoors and on your feet, so wear comfy shoes and dress for the weather. Gloves are provided.

Please don't bring too many valuables. If you have a backpack or laptop, you can leave it in our van, which we keep locked during the evening.

Come once, or every Friday: no commitment. Bring your friends, family or colleagues (children with a parent or guardian) and add them to your number when you sign up. If your plans change, just update your number in Schedule. 🙏$t$,
       'location', c_feed_location,
       'type', 'on-site',
       'latitude', 51.50985,
       'longitude', -0.12385,
       'target_volunteers', 35,
       'max_volunteers', 50,
       'allow_overflow', true,
       'signup_mode', 'auto_confirm',
       'featured', true,
       'requirements', jsonb_build_array('heavy_lifting', 'on_feet', 'outdoors', 'good_for_families'),
       'custom_tags', jsonb_build_array('Gloves provided', 'Serving 300+ guests', 'Bags kept in locked van'),
       'photos', to_jsonb(pg_temp.photos(
         '1732194438313-40cb4261f49b', '1783028104792-8506735c0383', '1612846213933-916a1f56d859',
         '1622208489373-1fe93e2c6720', '1635341083777-5f93a755e916', '1628717341663-0007b0ee2597'))))
  RETURNING id INTO v_feed;

  -- ---- 2. Friday van driver (coordinator reviews sign-ups) -----------------
  INSERT INTO public.opportunity_series
    (charity_id, title, recurrence_type, recurrence_day_of_week, template_time,
     template_duration_minutes, generate_weeks_ahead, template)
  VALUES
    (v_charity, 'Drive the Friday van to Charing Cross', 'weekly', 5, '16:30:00', 300, 12,
     jsonb_build_object(
       'title', 'Drive the Friday van to Charing Cross',
       'description', $t$Help get everything to Charing Cross! Drive our charity van from Stanmore into central London, help out at the Friday feed, then drive the van home afterwards.

🕟 Fridays, about 4:30 pm – 9:30 pm

🚐 4:30 pm: meet at Stanmore Station. The van is mostly packed the night before; you'll help load the last few items.
🍉 On the way: stop at Kingsbury for fresh fruit and veg, then collect the hot pizzas.
📍 Around 6 pm: arrive opposite Zimbabwe House, 429 Strand, and unload with the team.
🍲 6:30–8:30 pm: help serve at the Charing Cross Homeless Feed.
🌙 After: pack up and drive the van back.

You won't be on your own: another volunteer rides with you. The van is provided. You'll need a full UK driving licence that covers the van (a standard car licence covers vans up to 3.5 tonnes). Some heavy lifting is needed for the last few items.

We check every van sign-up before confirming, and we'll be in touch about your licence and insurance.$t$,
       'location', c_stanmore,
       'type', 'delivery',
       'target_volunteers', 2,
       'allow_overflow', false,
       'signup_mode', 'review',
       'featured', false,
       'requirements', jsonb_build_array('van', 'heavy_lifting', 'age_18'),
       'custom_tags', jsonb_build_array('Charity van provided', 'Drive with a buddy'),
       'delivery_mode', 'route',
       'pickup_location', c_stanmore,
       'dropoff_location', c_feed_location,
       'photos', to_jsonb(pg_temp.photos(
         '1641199788912-9a7385a35c82', '1620455800201-7f00aeef12ed', '1593113598332-cd288d649433'))))
  RETURNING id INTO v_van;

  -- ---- 3. Friday lunchtime sandwich making ---------------------------------
  INSERT INTO public.opportunity_series
    (charity_id, title, recurrence_type, recurrence_day_of_week, template_time,
     template_duration_minutes, generate_weeks_ahead, template)
  VALUES
    (v_charity, 'Friday Sandwich Squad', 'weekly', 5, '12:00:00', 180, 12,
     jsonb_build_object(
       'title', 'Friday Sandwich Squad',
       'description', $t$Friday lunchtime is when the magic happens! A big team gets together at our Harrow warehouse to make fresh sandwiches and pack food bags for that evening's feed at Charing Cross.

🕛 Fridays, 12 noon – 3 pm

🥪 Making cheese salad sandwiches on a production line
🍰 Packing cakes, crisps, chocolates and popcorn into food bags
📦 Boxing everything up, ready for the van

No experience needed, just clean hands and good company. Aprons and gloves are provided. It's perfect for groups: uni societies, company volunteering days, friends and families (children with a parent or guardian). Sign up together and add everyone to your number.$t$,
       'location', c_warehouse,
       'type', 'on-site',
       'target_volunteers', 15,
       'max_volunteers', 25,
       'allow_overflow', true,
       'signup_mode', 'auto_confirm',
       'featured', false,
       'requirements', jsonb_build_array('on_feet', 'good_for_families'),
       'custom_tags', jsonb_build_array('Aprons & gloves provided', 'Great for groups'),
       'photos', to_jsonb(pg_temp.photos(
         '1668838352480-c9fb3048053a', '1647169953827-a7c85f324caf', '1744036031806-48bd0a7d813e'))))
  RETURNING id INTO v_sandwich;

  -- ---- 4. Thursday evening warehouse sort & pack ---------------------------
  INSERT INTO public.opportunity_series
    (charity_id, title, recurrence_type, recurrence_day_of_week, template_time,
     template_duration_minutes, generate_weeks_ahead, template)
  VALUES
    (v_charity, 'Thursday Night Sort & Pack', 'weekly', 4, '19:00:00', 180, 12,
     jsonb_build_object(
       'title', 'Thursday Night Sort & Pack',
       'description', $t$Our Harrow warehouse is where a week of donations becomes Friday's feed. Help us sort, stack and pack, so everything is ready for the van.

🕖 Thursdays, 7 pm – 10 pm

📦 Unloading supermarket and family donations
🥫 Sorting tins, cereals and dry food by type and date
🧥 Bagging up clothes, blankets and toiletries
🚐 Packing crates so the van is ready to go on Friday

This one involves real heavy lifting (crates and boxes), so it suits people who are happy to get stuck in. Wear sturdy shoes. We need about 3 people each week, and more hands are always welcome.$t$,
       'location', c_warehouse,
       'type', 'on-site',
       'target_volunteers', 3,
       'max_volunteers', 6,
       'allow_overflow', true,
       'signup_mode', 'auto_confirm',
       'featured', false,
       'requirements', jsonb_build_array('heavy_lifting', 'on_feet'),
       'custom_tags', jsonb_build_array('Sturdy shoes'),
       'photos', to_jsonb(pg_temp.photos(
         '1587293852726-70cdb56c2866', '1593113646773-028c64a8f1b8', '1599059813005-11265ba4b4ce'))))
  RETURNING id INTO v_sortpack;

  -- Generate a year of weeks, then take out the Christmas break.
  PERFORM public.generate_series_occurrences(v_feed,     v_today, 52);
  PERFORM public.generate_series_occurrences(v_van,      v_today, 52);
  PERFORM public.generate_series_occurrences(v_sandwich, v_today, 52);
  PERFORM public.generate_series_occurrences(v_sortpack, v_today, 52);

  -- Remember the break weeks as exceptions (so "generate more dates" skips them)
  UPDATE public.opportunity_series s SET exception_dates = ARRAY(
    SELECT o.occurrence_date FROM public.opportunities o
    WHERE o.series_id = s.id
      AND pg_temp.in_christmas_break(o.occurrence_date + CASE WHEN s.recurrence_day_of_week = 4 THEN 1 ELSE 0 END)
    ORDER BY 1)
  WHERE s.id IN (v_feed, v_van, v_sandwich, v_sortpack);

  DELETE FROM public.opportunities o
  USING public.opportunity_series s
  WHERE o.series_id = s.id
    AND s.id IN (v_feed, v_van, v_sandwich, v_sortpack)
    AND pg_temp.in_christmas_break(o.occurrence_date + CASE WHEN s.recurrence_day_of_week = 4 THEN 1 ELSE 0 END);

  SELECT MIN(occurrence_date) INTO v_first_feed FROM public.opportunities WHERE series_id = v_feed;

  -- People who signed up by phone or in person, so the next few weeks look
  -- like real weeks (counts toward places filled).
  UPDATE public.opportunities SET offline_signups = 24 WHERE series_id = v_feed     AND occurrence_date = v_first_feed;
  UPDATE public.opportunities SET offline_signups = 15 WHERE series_id = v_feed     AND occurrence_date = v_first_feed + 7;
  UPDATE public.opportunities SET offline_signups = 6  WHERE series_id = v_feed     AND occurrence_date = v_first_feed + 14;
  UPDATE public.opportunities SET offline_signups = 1  WHERE series_id = v_van      AND occurrence_date = v_first_feed;
  UPDATE public.opportunities SET offline_signups = 9  WHERE series_id = v_sandwich AND occurrence_date = v_first_feed;
  UPDATE public.opportunities SET offline_signups = 2  WHERE series_id = v_sortpack AND occurrence_date = v_first_feed - 1;

  -- ==========================================================================
  -- ONE-OFF SESSIONS
  -- ==========================================================================

  -- ---- Supermarket collections (auto-confirm, 2 drivers each) --------------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags,
     delivery_mode, pickup_location, dropoff_location, duration_minutes, photos)
  SELECT v_charity, x.title, desc_row.description, 'delivery', x.store,
         pg_temp.at_london(pg_temp.upcoming(x.d), x.t), 'active', false,
         'auto_confirm', 2, false, '{own_car,age_18}', '{Show your SEVA ID}',
         'route', x.store, c_warehouse, 60, x.photos
  FROM (VALUES
    ('Collect surplus food from Waitrose', 'Waitrose, Stanmore', DATE '2027-01-12', TIME '20:00',
     pg_temp.photos('1743171021371-1873fc70ee00', '1608686207856-001b95cf60ca')),
    ('Collect surplus food from Waitrose', 'Waitrose, Stanmore', DATE '2027-01-27', TIME '20:00',
     pg_temp.photos('1743171021371-1873fc70ee00', '1608686207856-001b95cf60ca')),
    ('Collect surplus food from Sainsbury''s', 'Sainsbury''s, Harrow', DATE '2027-01-18', TIME '20:30',
     pg_temp.photos('1608686207856-001b95cf60ca', '1588964895597-cfccd6e2dbf9')),
    ('Collect surplus food from Sainsbury''s', 'Sainsbury''s, Harrow', DATE '2027-01-28', TIME '19:00',
     pg_temp.photos('1608686207856-001b95cf60ca', '1588964895597-cfccd6e2dbf9')),
    ('Collect surplus food from Tesco', 'Tesco, Harrow', DATE '2027-01-13', TIME '21:00',
     pg_temp.photos('1588964895597-cfccd6e2dbf9', '1743171021371-1873fc70ee00')),
    ('Collect surplus food from Tesco', 'Tesco, Harrow', DATE '2027-01-26', TIME '21:00',
     pg_temp.photos('1588964895597-cfccd6e2dbf9', '1743171021371-1873fc70ee00'))
  ) AS x(title, store, d, t, photos)
  CROSS JOIN LATERAL (SELECT
    $t$Help us rescue good food before it goes to waste! Collect surplus food from $t$ || x.store || $t$ at the end of the day and drive it to our Harrow warehouse. It takes about an hour.

🛒 Show your SEVA ID at customer services and they'll bring out the donated food.
🚗 Load the crates or bags into your car (some crates are a bit heavy, but nothing you can't manage).
📦 Drop everything at the warehouse on Station Road, Harrow HA1 1NA, where someone from our team will meet you.

Every collection means fresh bread, fruit and groceries for our guests at Charing Cross on Friday.$t$ AS description) AS desc_row;

  SELECT id INTO v_waitrose FROM public.opportunities
  WHERE charity_id = v_charity AND title = 'Collect surplus food from Waitrose'
  ORDER BY starts_at LIMIT 1;

  -- A question for the Tesco runs, so the coordinator can plan loads
  UPDATE public.opportunities SET
    requires_additional_info = true,
    additional_info_prompt = 'What car do you drive, and roughly how much boot space do you have? (It helps us plan how much food to send with you.)'
  WHERE charity_id = v_charity AND title = 'Collect surplus food from Tesco';

  -- ---- Party food: family in Rayners Lane -> Mandir in Greenford -----------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags,
     delivery_mode, pickup_location, dropoff_location, duration_minutes, photos,
     requires_additional_info, additional_info_prompt)
  VALUES
    (v_charity, 'Rescue birthday party food: Rayners Lane to Greenford',
     $t$Help a local family share their celebration! After a family birthday party, they have trays of lovely, untouched food that they'd rather share than waste. Collect it from their home and drive it to the Mandir in Greenford, ready for our guests. About 45 minutes.

📍 Pick up: a family home near Rayners Lane station (the exact address is shared once you're confirmed)
📍 Drop off: Shree Jalaram Mandir, Oldfield Lane South, Greenford

Please bring a couple of sturdy boxes or a cool bag to keep the trays steady and covered in your car.$t$,
     'delivery', 'Rayners Lane, Harrow HA5',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-16'), TIME '21:00'), 'active', false,
     'review', 1, false, '{own_car,age_18}', '{Bring boxes or a cool bag}',
     'route', 'Near Rayners Lane station, Harrow HA5', c_mandir, 45,
     pg_temp.photos('1639696316300-ee056340f3c2', '1597974828431-9078248d8cc9'),
     true, 'Do you have boxes or a cool bag to keep the food covered and steady in your car?')
  RETURNING id INTO v_party_food;

  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags,
     delivery_mode, pickup_location, dropoff_location, duration_minutes, photos)
  VALUES
    (v_charity, 'Collect a family''s unused groceries: Rayners Lane to Greenford',
     $t$A family in Rayners Lane is moving house and has bags of unopened tins, rice, pasta and cereal they'd love to donate. Pick them up and drop them at the Mandir in Greenford, where they'll be added to Friday's food bags. About 45 minutes.

📍 Pick up: a family home near Rayners Lane station (the exact address is shared once you're confirmed)
📍 Drop off: Shree Jalaram Mandir, Oldfield Lane South, Greenford$t$,
     'delivery', 'Rayners Lane, Harrow HA5',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-24'), TIME '11:00'), 'active', false,
     'review', 1, false, '{own_car,age_18}', '{}',
     'route', 'Near Rayners Lane station, Harrow HA5', c_mandir, 45,
     pg_temp.photos('1608686207856-001b95cf60ca', '1588964895597-cfccd6e2dbf9'));

  -- ---- Clothes from a charity shop -> Friday feed ---------------------------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags,
     delivery_mode, pickup_location, dropoff_location, duration_minutes, photos,
     requires_additional_info, additional_info_prompt)
  VALUES
    (v_charity, 'Bring donated winter clothes to the Friday feed',
     $t$A local charity shop in Harrow has sorted bags of warm clothes for us: men's, women's and children's, in plenty of sizes. Pick them up and bring them to the Charing Cross Homeless Feed, where they'll go straight to people who need them that night.

📍 Pick up: charity shop on Station Road, Harrow (details shared once you're confirmed), from 4:30 pm
📍 Drop off: our team opposite Zimbabwe House, 429 Strand, by 6:15 pm

Tip: the Congestion Charge ends at 6 pm on weekdays, so aim to arrive just after. And stay to help at the feed if you'd like!$t$,
     'delivery', 'Station Road, Harrow',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-22'), TIME '16:30'), 'active', false,
     'review', 1, false, '{own_car,age_18,heavy_lifting}', '{Men''s, women''s & kids'' sizes}',
     'route', 'Charity shop, Station Road, Harrow', c_feed_location, 105,
     pg_temp.photos('1540221652346-e5dd6b50f3e7', '1551232864-3f0890e580d9', '1714317437445-785581e4ff7a'),
     true, 'Roughly how many bin bags of clothes can you fit in your car?');

  -- ---- Doorstep collection round (an area, not a route) --------------------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags,
     delivery_mode, duration_minutes, photos)
  VALUES
    (v_charity, 'Doorstep food collection round in Harrow',
     $t$Families across Harrow have left bags of tins, cereals and groceries on their doorsteps for us. Drive a round of about 8 homes (we'll send you the list), then drop everything at our Harrow warehouse on Station Road. About 2 hours.

A great one to do with a friend: one drives, one navigates and grabs the bags.$t$,
     'delivery', 'Harrow',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-30'), TIME '10:00'), 'active', false,
     'auto_confirm', 2, false, '{own_car,age_18}', '{Bring a friend to navigate}',
     'area', 120,
     pg_temp.photos('1588964895597-cfccd6e2dbf9', '1608686207856-001b95cf60ca'));

  -- ---- At the Mandir: families welcome -------------------------------------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, max_volunteers, allow_overflow, requirements, custom_tags, photos)
  VALUES
    (v_charity, 'Family toiletry-pack afternoon',
     $t$Bring the whole family for a relaxed Sunday afternoon at the Mandir, packing toiletry bags for our Friday guests: a toothbrush, toothpaste, soap, deodorant and a pair of warm socks, with a handwritten note of kindness in each one. Kids are brilliant at decorating the notes!

🕑 2 pm – 4 pm
👨‍👩‍👧 Children welcome with a parent or guardian: add everyone to your number.$t$,
     'on-site', c_mandir,
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-24'), TIME '14:00'), 'active', false,
     'auto_confirm', 12, 20, true, '{good_for_families}', '{Kids decorate the notes}',
     pg_temp.photos('1764909262009-3dcd5691185c', '1550985543-f1ea83691cd8')),
    (v_charity, 'Winter coat & blanket drive',
     $t$Winter is our busiest time. Help us run a donation drop-off at the Mandir: welcome people bringing coats, blankets and sleeping bags, sort coats by size, fold blankets and bag everything up for the Friday feed.

🕚 11 am – 3 pm (stay for as long as you like)
☕ Tea and snacks for volunteers$t$,
     'on-site', c_mandir,
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-30'), TIME '11:00'), 'active', false,
     'auto_confirm', 6, 10, true, '{on_feet,good_for_families}', '{Tea & snacks provided}',
     pg_temp.photos('1551232864-3f0890e580d9', '1637819976869-928427bd7380', '1734553529922-bc020a21643b'));

  -- ---- From home ------------------------------------------------------------
  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags, photos,
     requires_additional_info, additional_info_prompt)
  VALUES
    (v_charity, 'Tell our Friday stories on Instagram (from home)',
     $t$Love taking photos or writing captions? Help us share the story of each Friday feed on Instagram (@shreejalaramtemplegreenford), so more people come and volunteer.

📸 We'll send you photos from the evening (never guests' faces without their permission)
✍️ You write warm, upbeat captions and schedule the posts
💬 Reply to comments and messages from people who want to help

About 1–2 hours a week, whenever suits you, from your sofa.$t$,
     'remote', 'From home',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-18'), TIME '19:00'), 'active', false,
     'auto_confirm', 2, false, '{}', '{1–2 hours a week}',
     pg_temp.photos('1758611974917-f7f7a58b74b0', '1560220604-1985ebfe28b1'),
     true, 'Have you run a social media account before? Share a link if you''d like!');

  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, allow_overflow, requirements, custom_tags, photos)
  VALUES
    (v_charity, 'Translate our welcome leaflet into Gujarati (from home)',
     $t$Many of our supporters and guests speak Gujarati. Help us translate our one-page volunteer leaflet and a short welcome message, so even more people know how to get involved. About an hour, from home, any time that week.$t$,
     'remote', 'From home',
     pg_temp.at_london(pg_temp.upcoming(DATE '2027-01-20'), TIME '18:00'), 'active', false,
     'auto_confirm', 2, false, '{speaks_gujarati}', '{About 1 hour}',
     pg_temp.photos('1689848693914-7ba25d9f3334'));

  -- ==========================================================================
  -- THE VOLUNTEER'S SIGN-UPS
  -- ==========================================================================

  -- First Friday feed back: confirmed, coming with two flatmates
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  SELECT v_volunteer, id, 'confirmed', 3 FROM public.opportunities
  WHERE series_id = v_feed AND occurrence_date = v_first_feed;

  -- The Friday after: confirmed, on her own
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  SELECT v_volunteer, id, 'confirmed', 1 FROM public.opportunities
  WHERE series_id = v_feed AND occurrence_date = v_first_feed + 7;

  -- Sandwich Squad on the first Friday: confirmed, with a friend
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  SELECT v_volunteer, id, 'confirmed', 2 FROM public.opportunities
  WHERE series_id = v_sandwich AND occurrence_date = v_first_feed;

  -- First Waitrose collection: confirmed
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  VALUES (v_volunteer, v_waitrose, 'confirmed', 1);

  -- Party food run: waiting for the coordinator (so there's one to approve)
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size, additional_info)
  VALUES (v_volunteer, v_party_food, 'pending', 1, 'Yes, I have two big boxes and a cool bag.');

  -- ==========================================================================
  -- SPONSORSHIP
  -- ==========================================================================
  -- Weekly items run until the next Friday feed; the coordinator taps
  -- Duplicate each week to post the next one.

  INSERT INTO public.sponsorship_items
    (charity_id, title, description, quantity_needed, unit_label, total_cost,
     period_start, period_end, category, impact, photos)
  VALUES
    (v_charity, 'Homeless Sewa: this Friday''s feed',
     $t$Sponsor this Friday's Charing Cross Homeless Feed (6:30–8:30 pm). £151 keeps the whole evening running for 300+ guests.$t$,
     300, 'guests', 151.00, v_today, v_first_feed, 'food',
     $t$Every Friday we serve 300+ homeless and needy guests at Charing Cross. Most of our food is kindly donated, but every week there are things we still have to buy ourselves: rice, oil and spices for hot curry; tea, coffee, sugar and milk; cups, plates, napkins, food bags and gloves; and fuel for the van. Your Homeless Sewa donation fills exactly those gaps, so no one leaves hungry. Give any amount from £1: every 50p helps serve one guest. 🙏$t$,
     pg_temp.photos('1593113616828-6f22bca04804', '1783028104792-8506735c0383', '1599059813005-11265ba4b4ce'))
  RETURNING id INTO v_sewa_item;

  INSERT INTO public.sponsorship_items
    (charity_id, title, description, quantity_needed, unit_label, total_cost,
     period_start, period_end, category, impact, photos)
  VALUES
    (v_charity, 'Hot pizza for this Friday',
     $t$About 30 boxes of hot pizza, collected on the way to Charing Cross. £2.50 a box.$t$,
     30, 'pizza boxes', 75.00, v_today, v_first_feed, 'food',
     $t$Hot pizza is one of the most-loved things we serve on a cold Friday night. Each box is shared out slice by slice, so a single box means a warm meal for several guests. Sponsor one box, or the whole lot!$t$,
     pg_temp.photos('1775595711683-fe34d973e48b', '1634055789731-c73fbbe3e0dc', '1630466913899-31fb06c6110e'))
  RETURNING id INTO v_pizza_item;

  INSERT INTO public.sponsorship_items
    (charity_id, title, description, quantity_needed, unit_label, total_cost,
     period_start, period_end, category, impact, photos)
  VALUES
    (v_charity, 'Samosas for this Friday',
     $t$About 150 freshly made samosas for this Friday's feed. 50p each.$t$,
     150, 'samosas', 75.00, v_today, v_first_feed, 'food',
     $t$Our samosas are famous at Charing Cross! Packed warm into bags alongside the pizza, they're a filling, comforting bite for guests who may not have eaten all day. £5 sponsors 10 samosas.$t$,
     pg_temp.photos('1601050690597-df0568f70950', '1767469576715-a4eb8bcfa204')),
    (v_charity, 'Spring rolls for this Friday',
     $t$About 150 crispy spring rolls for this Friday's feed. 50p each.$t$,
     150, 'spring rolls', 75.00, v_today, v_first_feed, 'food',
     $t$Crispy spring rolls go down a treat with our guests, and they're easy to eat on the go for anyone who's moving on for the night. £5 sponsors 10 spring rolls.$t$,
     pg_temp.photos('1768701544400-dfa8ca509d10', '1787273670681-b1886c2807a3', '1786918517897-bffe53de9b45')),
    (v_charity, 'Tea, coffee & cups for January',
     $t$Tea, coffee, sugar, milk and cups for four Friday feeds. £20 a week.$t$,
     4, 'weeks', 80.00, v_today, v_today + 30, 'food',
     $t$A hot drink is often the first thing our guests ask for, especially in winter. We pour hundreds of cups every Friday, and keeping the urns going costs about £20 a week.$t$,
     pg_temp.photos('1612846213933-916a1f56d859', '1531969179221-3946e6b5a5e7', '1574585046455-827418063fc1')),
    (v_charity, 'Winter coats for children',
     $t$Warm, waterproof coats in children's sizes, handed out at the Friday feed. £15 each.$t$,
     40, 'coats', 600.00, v_today, v_today + 30, 'essentials',
     $t$Some of the families who come to us at Charing Cross have children with no proper winter coat. A warm, waterproof coat keeps a child dry and protected through the coldest months of the year.$t$,
     pg_temp.photos('1551232864-3f0890e580d9', '1540221652346-e5dd6b50f3e7')),
    (v_charity, 'Warm blankets for rough sleepers',
     $t$Thick, warm blankets for guests sleeping rough this winter. £10 each.$t$,
     50, 'blankets', 500.00, v_today, v_today + 30, 'essentials',
     $t$For someone sleeping on the streets, a good blanket can be the difference between a freezing, sleepless night and getting some rest. We hand them out every Friday until they're gone, and they always go.$t$,
     pg_temp.photos('1637819976869-928427bd7380', '1734553529922-bc020a21643b')),
    (v_charity, 'Toiletry packs',
     $t$A toothbrush, toothpaste, soap, deodorant and warm socks in a bag. £4 a pack.$t$,
     60, 'packs', 240.00, v_today, v_today + 30, 'essentials',
     $t$Small things like a toothbrush and clean socks bring back a little comfort and dignity. Each pack is put together by families at our Sunday toiletry-pack afternoons at the Mandir.$t$,
     pg_temp.photos('1764909262009-3dcd5691185c', '1550985543-f1ea83691cd8'));

  -- Pizza: £25 (10 boxes) already received, so progress isn't empty.
  INSERT INTO public.pledges (item_id, volunteer_id, quantity, amount)
  VALUES (v_pizza_item, v_volunteer, 10, 25.00)
  RETURNING id INTO v_pledge;

  -- Only the charity may mark a pledge received, so act as the charity for
  -- this one update (the same thing that happens when it taps "Received").
  PERFORM set_config('request.jwt.claim.sub', v_coordinator::TEXT, true);
  UPDATE public.pledges SET status = 'received' WHERE id = v_pledge;
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Homeless Sewa: £51 pledged with Gift Aid, waiting for the transfer
  -- (its reference starts YGA- once migration 044 is in).
  INSERT INTO public.pledges (item_id, volunteer_id, quantity, amount,
                              gift_aid, gift_aid_full_name, gift_aid_address, gift_aid_postcode)
  VALUES (v_sewa_item, v_volunteer, 1, 51.00,
          true, 'Maya Thompson', '12 Sample Road, Harrow', 'HA1 0XX');

  RAISE NOTICE 'Demo content created for % (charity %). First Friday feed: %', c_charity_name, v_charity, v_first_feed;
END $$;

-- ---- Check what was created ------------------------------------------------
SELECT
  (SELECT count(*) FROM opportunities o JOIN charities c ON c.id = o.charity_id
     WHERE c.name = 'Jalaram Soup Kitchen')                                 AS opportunities,
  (SELECT min(starts_at AT TIME ZONE 'Europe/London') FROM opportunities o JOIN charities c ON c.id = o.charity_id
     WHERE c.name = 'Jalaram Soup Kitchen' AND o.featured)                  AS first_friday_feed,
  (SELECT count(*) FROM applications a JOIN auth.users u ON u.id = a.volunteer_id
     WHERE u.email = 'seva.app108+review.volunteer@gmail.com')             AS volunteer_signups,
  (SELECT count(*) FROM sponsorship_items s JOIN charities c ON c.id = s.charity_id
     WHERE c.name = 'Jalaram Soup Kitchen')                                 AS sponsorship_items,
  (SELECT string_agg(reference || ' ' || status || ' £' || amount, ', ') FROM pledges p JOIN auth.users u ON u.id = p.volunteer_id
     WHERE u.email = 'seva.app108+review.volunteer@gmail.com')             AS pledges;
