-- ============================================================================
-- SEVA demo content: for store screenshots and Google Play reviewers
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> New query -> paste all of
-- this -> Run. Safe to run again: it clears and recreates ONLY the demo
-- charity's opportunities, recurring session and sponsorship items.
--
-- BEFORE RUNNING, in the app:
--   1. Both reviewer accounts exist and their emails are verified.
--   2. The charity account has been approved and has finished charity setup.
--
-- Everything here is fictional. Phone numbers use Ofcom's reserved
-- "drama" ranges, so they can never belong to a real person.
-- ============================================================================

DO $$
DECLARE
  -- ---- Change these if you like -------------------------------------------
  c_volunteer_email CONSTANT TEXT := 'seva.app108+review.volunteer@gmail.com';
  c_charity_email   CONSTANT TEXT := 'seva.app108+review.charity@gmail.com';
  c_charity_name    CONSTANT TEXT := 'Marigold Community Kitchen';
  -- -------------------------------------------------------------------------

  v_volunteer   UUID;
  v_coordinator UUID;
  v_charity     UUID;
  v_series      UUID;
  v_flagship    UUID;
  v_delivery    UUID;
  v_meals_item  UUID;
  v_pledge      UUID;
  v_today       DATE := (NOW() AT TIME ZONE 'Europe/London')::DATE;
  -- Sessions are scheduled from here, so none land on Christmas/New Year.
  -- Run it later and it simply schedules from today.
  v_base        DATE := GREATEST((NOW() AT TIME ZONE 'Europe/London')::DATE, DATE '2027-01-04');
  v_saturday    DATE;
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
    RAISE EXCEPTION 'The charity account is not approved yet - run admin_approve_charity_access first';
  END IF;

  SELECT id INTO v_charity FROM public.charities WHERE owner_id = v_coordinator;
  IF v_charity IS NULL THEN
    RAISE EXCEPTION 'The charity account has not finished charity setup in the app yet';
  END IF;

  -- ---- Volunteer profile --------------------------------------------------
  UPDATE public.profiles SET
    full_name   = 'Maya Thompson',
    phone       = '07700 900123',
    bio         = 'Weekend volunteer and keen cook. I love helping out at community kitchens and getting to know people in my area.',
    location    = 'Wembley, London',
    can_drive   = true,
    can_drive_van = false,
    can_collect_and_deliver = true,
    profile_completed = true
  WHERE id = v_volunteer;

  -- ---- Coordinator profile ------------------------------------------------
  UPDATE public.profiles SET
    full_name = 'Priya Desai',
    phone     = '07700 900456',
    profile_completed = true
  WHERE id = v_coordinator;

  -- ---- Charity profile ----------------------------------------------------
  UPDATE public.charities SET
    name        = c_charity_name,
    verified    = true,   -- shows "✓ Verified" instead of "Pending verification"
    description = 'A volunteer-run kitchen cooking hot, healthy meals for families, older neighbours and anyone who needs one, every week of the year.',
    mission     = 'No one in our community should go hungry or eat alone.',
    address     = 'Community Hall, Wembley, London',
    contact_email = c_charity_email,
    contact_phone = '020 7946 0123',
    operating_areas = 'Brent, Harrow and Ealing',
    how_it_works = 'Volunteers help us cook, pack and deliver meals. Pick a session that suits you: there''s no minimum commitment, and every shift starts with a quick welcome and safety briefing.',
    key_services = 'Weekly community kitchen, food parcel deliveries, phone befriending for older neighbours, seasonal food drives',
    volunteer_requirements = 'Aged 18+. Comfortable shoes for kitchen shifts. Drivers need a full UK licence for delivery rounds.'
  WHERE id = v_charity;

  -- Demo bank details (needed for sponsorship). Clearly not a real account.
  INSERT INTO public.charity_bank_details (charity_id, bank_account_name, bank_sort_code, bank_account_number)
  VALUES (v_charity, 'SEVA DEMO - DO NOT PAY', '00-00-00', '00000000')
  ON CONFLICT (charity_id) DO UPDATE SET
    bank_account_name = EXCLUDED.bank_account_name,
    bank_sort_code = EXCLUDED.bank_sort_code,
    bank_account_number = EXCLUDED.bank_account_number;

  -- ---- Clear previous demo content for THIS charity only ------------------
  -- (sign-ups and pledges on them are removed with them)
  DELETE FROM public.opportunities     WHERE charity_id = v_charity;
  DELETE FROM public.opportunity_series WHERE charity_id = v_charity;
  DELETE FROM public.sponsorship_items  WHERE charity_id = v_charity;

  -- ---- Opportunities ------------------------------------------------------
  -- Flagship: the Saturday at least a week away, 10:00
  v_saturday := v_base + 7 + ((6 - EXTRACT(DOW FROM v_base + 7)::INT + 7) % 7);

  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, max_volunteers)
  VALUES
    (v_charity, 'Community Food Drive',
     'Our biggest day of the season! Help us collect, sort and pack donated food for 300 local families. We''ll have stations for every ability, from greeting donors at the door to packing boxes in the hall. Lunch provided for all volunteers.',
     'on-site', 'Community Hall, Wembley',
     (v_saturday + TIME '10:00') AT TIME ZONE 'Europe/London', 'active', true,
     'review', 12, 15)
  RETURNING id INTO v_flagship;

  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, max_volunteers, requires_additional_info, additional_info_prompt)
  VALUES
    (v_charity, 'Food Parcel Delivery Round',
     'Deliver food parcels to families and older neighbours who can''t get to us. Each round is around 8 stops and takes about two hours. We''ll give you a route and a friendly script.',
     'delivery', 'Starts at Community Hall, Wembley',
     ((v_base + 3) + TIME '10:00') AT TIME ZONE 'Europe/London', 'active', false,
     'review', 6, 6, true, 'Do you have a car you can use for deliveries?')
  RETURNING id INTO v_delivery;

  INSERT INTO public.opportunities
    (charity_id, title, description, type, location, starts_at, status, featured,
     signup_mode, target_volunteers, max_volunteers)
  VALUES
    (v_charity, 'Phone Befriending',
     'Spend an hour calling older neighbours who live alone, for a chat and a check-in. Training is provided, and you can do it from home.',
     'remote', 'From home',
     ((v_base + 5) + TIME '14:00') AT TIME ZONE 'Europe/London', 'active', false,
     'auto_confirm', 5, 5),
    (v_charity, 'Warehouse Sort & Pack',
     'Help us sort donated tins and dry food by date and type, then pack them ready for the week''s parcels. Great for groups of friends.',
     'on-site', 'Unit 4, Park Royal, London',
     ((v_base + 9) + TIME '09:30') AT TIME ZONE 'Europe/London', 'active', false,
     'auto_confirm', 8, 10);

  -- Weekly recurring session: Fridays 17:30, three hours, next 12 weeks
  INSERT INTO public.opportunity_series
    (charity_id, title, recurrence_type, recurrence_day_of_week, template_time,
     template_duration_minutes, generate_weeks_ahead, template)
  VALUES
    (v_charity, 'Friday Community Kitchen', 'weekly', 5, '17:30:00', 180, 12,
     jsonb_build_object(
       'title', 'Friday Community Kitchen',
       'description', 'Cook and serve a hot three-course meal for up to 80 guests. Chop, stir, serve or wash up: no experience needed, just a friendly attitude. Aprons provided.',
       'location', 'Community Hall, Wembley',
       'type', 'on-site',
       'latitude', NULL,
       'longitude', NULL,
       'target_volunteers', 10,
       'max_volunteers', 12,
       'signup_mode', 'auto_confirm',
       'featured', false,
       'requirements', jsonb_build_array('on_feet', 'good_for_families'),
       'custom_tags', jsonb_build_array('Aprons provided')))
  RETURNING id INTO v_series;

  PERFORM public.generate_series_occurrences(v_series, v_base, 12);

  -- ---- Volunteer sign-ups -------------------------------------------------
  -- Flagship: confirmed, coming with a friend
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  VALUES (v_volunteer, v_flagship, 'confirmed', 2);

  -- Next two Friday kitchens: confirmed
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size)
  SELECT v_volunteer, o.id, 'confirmed', 1
  FROM public.opportunities o
  WHERE o.series_id = v_series
  ORDER BY o.starts_at
  LIMIT 2;

  -- Delivery round: pending, so the charity has a sign-up to approve
  INSERT INTO public.applications (volunteer_id, opportunity_id, status, party_size, additional_info)
  VALUES (v_volunteer, v_delivery, 'pending', 1, 'Yes, I have a car and can do two rounds.');

  -- ---- Sponsorship items --------------------------------------------------
  INSERT INTO public.sponsorship_items
    (charity_id, title, description, quantity_needed, unit_label, total_cost,
     period_start, period_end, category)
  VALUES
    (v_charity, 'Hot meals for families',
     'Each £2.50 covers one hot, home-cooked meal at our Friday kitchen.',
     200, 'meals', 500.00, v_today, v_today + 30, 'food')
  RETURNING id INTO v_meals_item;

  INSERT INTO public.sponsorship_items
    (charity_id, title, description, quantity_needed, unit_label, total_cost,
     period_start, period_end, category)
  VALUES
    (v_charity, 'Winter coats for children',
     'Warm, waterproof coats for children in the families we support.',
     40, 'coats', 800.00, v_today, v_today + 30, 'essentials'),
    (v_charity, 'School supply packs',
     'A pencil case, notebooks and a reading book for each child.',
     60, 'packs', 360.00, v_today, v_today + 45, 'education');

  -- A received pledge, so "raised" isn't £0 on the Donate screen.
  -- (The database sets the amount and reference itself.)
  -- £150 = 60 meals at £2.50 (since 038 the amount is what counts; the
  -- database works out the 60 meals from it).
  INSERT INTO public.pledges (item_id, volunteer_id, quantity, amount)
  VALUES (v_meals_item, v_volunteer, 60, 150.00)
  RETURNING id INTO v_pledge;

  -- Only the charity may mark a pledge received, so act as the charity for
  -- this one update (the same thing that happens when it taps "Received").
  PERFORM set_config('request.jwt.claim.sub', v_coordinator::TEXT, true);
  UPDATE public.pledges SET status = 'received' WHERE id = v_pledge;
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- ---- "What does this need?" tags and volunteer skills (migration 034) ---
  UPDATE public.opportunities SET requirements = '{on_feet,outdoors,good_for_families,packed_lunch}'
  WHERE charity_id = v_charity AND title = 'Community Food Drive';
  UPDATE public.opportunities SET requirements = '{own_car,heavy_lifting,age_18}', custom_tags = '{Bring gloves}',
    -- Delivery details (migration 035): pick up here, deliver there
    delivery_mode = 'route',
    pickup_location = 'Community Hall, Wembley, London',
    dropoff_location = 'Harrow on the Hill, London'
  WHERE charity_id = v_charity AND title = 'Food Parcel Delivery Round';
  UPDATE public.opportunities SET requirements = '{dbs,speaks_gujarati}'
  WHERE charity_id = v_charity AND title = 'Phone Befriending';
  UPDATE public.opportunities SET requirements = '{heavy_lifting,on_feet,step_free}'
  WHERE charity_id = v_charity AND title = 'Warehouse Sort & Pack';
  UPDATE public.profiles SET skills = '{own_car,heavy_lifting,age_18}', custom_skills = '{Baking}'
  WHERE id = v_volunteer;

  -- ---- Demo photos (migration 039) --------------------------------------
  -- Placeholder pictures from Lorem Picsum (free to use), so the photo strip
  -- and full-screen viewer can be seen without uploading anything. Real
  -- photos added in the app are stored privately in Supabase instead.
  UPDATE public.opportunities SET photos = '{https://picsum.photos/seed/seva-food-drive-1/1200/900,https://picsum.photos/seed/seva-food-drive-2/1200/900,https://picsum.photos/seed/seva-food-drive-3/1200/900}'
  WHERE charity_id = v_charity AND title = 'Community Food Drive';
  UPDATE public.opportunities SET photos = '{https://picsum.photos/seed/seva-delivery-1/1200/900,https://picsum.photos/seed/seva-delivery-2/1200/900}'
  WHERE charity_id = v_charity AND title = 'Food Parcel Delivery Round';
  UPDATE public.opportunities SET photos = '{https://picsum.photos/seed/seva-befriending-1/1200/900,https://picsum.photos/seed/seva-befriending-2/1200/900}'
  WHERE charity_id = v_charity AND title = 'Phone Befriending';
  UPDATE public.opportunities SET photos = '{https://picsum.photos/seed/seva-warehouse-1/1200/900,https://picsum.photos/seed/seva-warehouse-2/1200/900,https://picsum.photos/seed/seva-warehouse-3/1200/900}'
  WHERE charity_id = v_charity AND title = 'Warehouse Sort & Pack';
  -- The weekly kitchen: every generated week, and the template for new weeks.
  UPDATE public.opportunities SET photos = '{https://picsum.photos/seed/seva-kitchen-1/1200/900,https://picsum.photos/seed/seva-kitchen-2/1200/900,https://picsum.photos/seed/seva-kitchen-3/1200/900}'
  WHERE charity_id = v_charity AND title = 'Friday Community Kitchen';
  UPDATE public.opportunity_series
  SET template = template || jsonb_build_object('photos', to_jsonb('{https://picsum.photos/seed/seva-kitchen-1/1200/900,https://picsum.photos/seed/seva-kitchen-2/1200/900,https://picsum.photos/seed/seva-kitchen-3/1200/900}'::text[]))
  WHERE charity_id = v_charity AND title = 'Friday Community Kitchen';

  -- ---- Sponsorship item details (migration 042) -----------------------
  UPDATE public.sponsorship_items SET
    impact = 'Every Friday we cook for families who are struggling to make ends meet, many with young children. Your meal means someone eats a hot, healthy dinner with others instead of going without.',
    photos = '{https://picsum.photos/seed/seva-meals-1/1200/900,https://picsum.photos/seed/seva-meals-2/1200/900,https://picsum.photos/seed/seva-meals-3/1200/900}'
  WHERE charity_id = v_charity AND title = 'Hot meals for families';
  UPDATE public.sponsorship_items SET
    impact = 'Some of the children we support walk to school in thin jackets all winter. A proper coat keeps them warm, dry and able to focus in class.',
    photos = '{https://picsum.photos/seed/seva-coats-1/1200/900,https://picsum.photos/seed/seva-coats-2/1200/900}'
  WHERE charity_id = v_charity AND title = 'Winter coats for children';
  UPDATE public.sponsorship_items SET
    impact = 'Starting the term with the basics helps children feel ready and included. Each pack goes to a child from a family we already support.',
    photos = '{https://picsum.photos/seed/seva-school-1/1200/900,https://picsum.photos/seed/seva-school-2/1200/900}'
  WHERE charity_id = v_charity AND title = 'School supply packs';

  RAISE NOTICE 'Demo content created for % (charity %)', c_charity_name, v_charity;
END $$;

-- ---- Check what was created ------------------------------------------------
SELECT
  (SELECT count(*) FROM opportunities o JOIN charities c ON c.id = o.charity_id
     WHERE c.contact_email = 'seva.app108+review.charity@gmail.com')        AS opportunities,
  (SELECT count(*) FROM applications a JOIN auth.users u ON u.id = a.volunteer_id
     WHERE u.email = 'seva.app108+review.volunteer@gmail.com')             AS volunteer_signups,
  (SELECT count(*) FROM sponsorship_items s JOIN charities c ON c.id = s.charity_id
     WHERE c.contact_email = 'seva.app108+review.charity@gmail.com')        AS sponsorship_items,
  (SELECT string_agg(status || ' £' || amount, ', ') FROM pledges p JOIN auth.users u ON u.id = p.volunteer_id
     WHERE u.email = 'seva.app108+review.volunteer@gmail.com')             AS pledges;
