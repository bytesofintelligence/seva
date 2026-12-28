#!/bin/bash
# Invoked by run.sh, which starts the cluster and applies migrations first.
set -u
PGDIR="${PGDIR:-${TMPDIR:-/tmp}/seva-authz-pg}"
VERA=11111111-1111-1111-1111-111111111111
CARA=22222222-2222-2222-2222-222222222222
URSULA=33333333-3333-3333-3333-333333333333
EVE=44444444-4444-4444-4444-444444444444
CHARITY=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
SERIES=dddddddd-dddd-dddd-dddd-dddddddddddd

pass=0; fail=0
# as <uid> <role> <sql> <expect: DENY|ALLOW|ZERO> <name>
as() {
  local uid="$1" dbrole="$2" sql="$3" expect="$4" name="$5"
  local out rc
  out=$(psql -h "$PGDIR" -p 55432 -U postgres -v ON_ERROR_STOP=1 -q -t -c "
    set local role $dbrole;
    set local request.jwt.claim.sub = '$uid';
    set local request.jwt.claim.role = '$dbrole';
    $sql" 2>&1); rc=$?
  local got
  if [ $rc -ne 0 ]; then got=DENY
  elif echo "$out" | grep -qE '^[[:space:]]*0?[[:space:]]*$' && [ "$expect" = ZERO ]; then got=ZERO
  elif [ -z "$(echo "$out" | tr -d '[:space:]')" ]; then got=ZERO
  else got=ALLOW; fi
  if [ "$got" = "$expect" ]; then pass=$((pass+1)); printf '  PASS  %-62s %s\n' "$name" "$got"
  else fail=$((fail+1)); printf '  FAIL  %-62s got=%s want=%s\n' "$name" "$got" "$expect"; echo "$out" | grep -iE 'error' | head -1 | sed 's/^/          /'; fi
}

echo "== A. charities INSERT (the audit's authorization bypass) =="
as $VERA authenticated "insert into charities (owner_id, name) values ('$VERA','Fake Charity') returning id;" DENY "volunteer creates charity owned by self"
as $VERA authenticated "insert into charities (owner_id, name) values ('$CARA','Stolen Charity') returning id;" DENY "volunteer creates charity owned by SOMEONE ELSE"
as $CARA authenticated "insert into charities (owner_id, name) values ('$CARA','Cara Second Site') returning id;" ALLOW "coordinator creates charity owned by self"
as $CARA authenticated "insert into charities (owner_id, name) values ('$VERA','Charity owned by Vera') returning id;" DENY "coordinator creates charity owned by someone else"
as $CARA authenticated "update charities set owner_id='$VERA' where id='$CHARITY' returning id;" DENY "coordinator transfers charity ownership away"

echo
echo "== B. profiles.role self-promotion =="
as $VERA authenticated "update profiles set role='charity' where id='$VERA' returning role;" DENY "volunteer promotes self to charity"
as $VERA authenticated "update profiles set full_name='Vera V' where id='$VERA' returning full_name;" ALLOW "volunteer edits own name (must still work)"
as $VERA authenticated "update profiles set volunteer_id='SEVA-00001' where id='$VERA' returning volunteer_id;" ALLOW "volunteer writes own unchanged volunteer_id (no-op)"
as $VERA authenticated "update profiles set volunteer_id='SEVA-99999' where id='$VERA' returning volunteer_id;" DENY "volunteer rewrites own SEVA ID"
as $VERA authenticated "update profiles set role='charity' where id='$CARA' returning role;" ZERO "volunteer edits someone else's profile"

echo
echo "== C. profiles INSERT scoping =="
as $VERA authenticated "insert into profiles (id, role, full_name) values ('99999999-9999-9999-9999-999999999999','charity','Ghost') returning id;" DENY "volunteer inserts an arbitrary profile row"

echo
echo "== D. verified-email gate =="
as $URSULA authenticated "insert into applications (volunteer_id, opportunity_id, status) values ('$URSULA','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','pending') returning id;" DENY "UNVERIFIED user writes an application"
as $URSULA authenticated "update profiles set full_name='U' where id='$URSULA' returning full_name;" ALLOW "UNVERIFIED user may still edit own profile (not gated)"
as $CARA authenticated "insert into opportunities (charity_id, title) values ('$CHARITY','Verified post') returning id;" ALLOW "verified coordinator posts an opportunity"
as $VERA authenticated "insert into applications (volunteer_id, opportunity_id, status) values ('$VERA','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','pending') returning id;" ALLOW "verified volunteer applies"

echo
echo "== E. cross-tenant writes (regression check on existing rules) =="
as $VERA authenticated "insert into opportunities (charity_id, title) values ('$CHARITY','Vera injected shift') returning id;" DENY "volunteer posts opportunity under someone's charity"
as $VERA authenticated "update opportunities set title='hijacked' where charity_id='$CHARITY' returning id;" ZERO "volunteer edits a charity's opportunity"

echo
echo "== F. admin_set_profile_role reachability =="
as $VERA authenticated "select admin_set_profile_role('$VERA','charity') is null;" DENY "volunteer calls the promotion RPC directly"
as $VERA anon "select admin_set_profile_role('$VERA','charity') is null;" DENY "anon calls the promotion RPC directly"
as $VERA authenticated "select role from profiles where id='$VERA' and role='volunteer';" ALLOW "...and the role really is unchanged after both attempts"

echo
echo "== L. 028: profile privacy =="
# Vera + Eve are volunteers; Cara is a coordinator (owns Cara Foodbank).
as $VERA authenticated "select full_name from profiles where id='$VERA';"            ALLOW "volunteer reads OWN profile"
as $VERA authenticated "select full_name from profiles where id='$EVE';"             ZERO  "volunteer reads ANOTHER VOLUNTEER's profile"
as $VERA authenticated "select full_name from profiles where id='$CARA';"            ZERO  "volunteer reads a COORDINATOR's profile"
as $VERA authenticated "select count(*) from profiles having count(*)=1;"            ALLOW "volunteer sees exactly ONE profile (their own)"
as $VERA authenticated "select phone from profiles where id='$EVE' and phone is not null;" ZERO "volunteer cannot harvest another volunteer's phone"
as $EVE  authenticated "select full_name from profiles where id='$VERA';"            ZERO  "second volunteer also blocked (not a Vera-specific fluke)"

as $CARA authenticated "select full_name from profiles where id='$VERA';"            ALLOW "coordinator reads a volunteer's profile"
as $CARA authenticated "select full_name from profiles where id='$CARA';"            ALLOW "coordinator reads own profile"
as $CARA authenticated "select count(*) from profiles where role='volunteer' having count(*)>1;" ALLOW "coordinator: volunteer-directory query returns volunteers"
as $CARA authenticated "select id, full_name, avatar_url, volunteer_id, bio, location, can_drive, can_drive_van, can_collect_and_deliver from profiles where role='volunteer' limit 1;" ALLOW "coordinator: exact volunteer-directory field set"
as $CARA authenticated "select id, full_name, avatar_url, bio, location, phone, volunteer_id, can_drive, can_drive_van, can_collect_and_deliver from profiles where id='$VERA';" ALLOW "coordinator: exact volunteer/[id] field set (incl. phone)"
as $CARA authenticated "select a.id, p.full_name, p.phone from applications a join profiles p on p.id=a.volunteer_id where a.opportunity_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';" ALLOW "coordinator: applications screen embedded profiles join"
as $CARA authenticated "select p.full_name from pledges pl join profiles p on p.id=pl.volunteer_id limit 1;" ZERO "coordinator: pledger join runs (no pledges seeded, so empty not denied)"

# Volunteers must still reach charity information -- unchanged by 028.
as $VERA authenticated "select name from charities where id='$CHARITY';"             ALLOW "volunteer still reads charity info"
as $VERA authenticated "select name, bank_sort_code from charities where id='$CHARITY';" DENY "volunteer cannot read bank details off charities (031)"
as $VERA authenticated "select title from opportunities where charity_id='$CHARITY';" ALLOW "volunteer still browses opportunities"
as $VERA authenticated "select id from applications where volunteer_id='$VERA';"     ALLOW "volunteer still reads own applications"
as $VERA authenticated "update profiles set bio='hi' where id='$VERA' returning bio;" ALLOW "volunteer still edits own profile"
as $VERA anon          "select full_name from profiles;"                             ZERO  "anon reads no profiles at all"

echo
echo "== G. delete_volunteer_account scoping =="
as $VERA authenticated "select delete_volunteer_account();" ALLOW "verified user deletes their own account"
psql -h "$PGDIR" -p 55432 -U postgres -q -t -c "select count(*) from auth.users where id='$CARA';" | grep -q 1 && { pass=$((pass+1)); echo "  PASS  other accounts untouched by the delete                     ALLOW"; } || { fail=$((fail+1)); echo "  FAIL  other accounts untouched by the delete"; }
psql -h "$PGDIR" -p 55432 -U postgres -q -t -c "select count(*) from auth.users where id='$VERA';" | grep -q 0 && { pass=$((pass+1)); echo "  PASS  own account actually deleted                               ALLOW"; } || { fail=$((fail+1)); echo "  FAIL  own account actually deleted"; }
as $CARA authenticated "select delete_volunteer_account(11111111-1111-1111-1111-111111111111);" DENY "delete RPC accepts a target-user argument"

echo
echo "== H. 027: anon must not reach any RPC =="
as $VERA anon "select expire_stale_pledges() is null;"                      DENY "anon calls expire_stale_pledges"
as $VERA anon "select charity_accepts_sponsorship('$CHARITY') is not null;" DENY "anon calls charity_accepts_sponsorship"
as $VERA anon "select * from get_bank_details('$CHARITY');"                 DENY "anon calls get_bank_details"
as $VERA anon "select mark_item_fulfilled('$CHARITY') is null;"             DENY "anon calls mark_item_fulfilled"
as $VERA anon "select get_opportunity_volunteer_counts() is not null;"      DENY "anon calls get_opportunity_volunteer_counts"
as $VERA anon "select generate_series_occurrences('$SERIES','2026-09-01',52);" DENY "anon mass-creates opportunities via series RPC"

echo
echo "== I. 027: generate_series_occurrences authorization =="
as $VERA authenticated "select generate_series_occurrences('$SERIES','2026-09-01',12);" DENY  "volunteer generates into someone else's series"
as $CARA authenticated "select generate_series_occurrences('$SERIES','2026-09-01',12);" ALLOW "owning coordinator generates into own series"
as $CARA authenticated "select generate_series_occurrences('$SERIES','2026-09-01',100000);" DENY "coordinator exceeds the p_weeks cap"

echo
echo "== J. 027: profiles INSERT cannot self-assign role or SEVA ID =="
as $EVE authenticated "insert into profiles (id, role, full_name) values ('$EVE','charity','Eve') returning id;" DENY "user self-inserts profile with role=charity"
as $EVE authenticated "insert into profiles (id, role, volunteer_id, full_name) values ('$EVE','volunteer','SEVA-13337','Eve') returning id;" DENY "user self-inserts profile with a chosen SEVA ID"

echo
echo "== K. 027: coordinator accounts are approved, not self-declared =="
psql -h "$PGDIR" -p 55432 -U postgres -q -t -c "
  insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data) values
   ('55555555-5555-5555-5555-555555555555','wannabe@example.com',now(),
    '{\"role\":\"charity\",\"full_name\":\"Wannabe\",\"org_name\":\"Wannabe Org\"}');" >/dev/null 2>&1
WANNABE=55555555-5555-5555-5555-555555555555
as $WANNABE authenticated "select role from profiles where id='$WANNABE' and role='volunteer';" ALLOW "signup claiming role=charity yields a VOLUNTEER"
as $WANNABE authenticated "select status from charity_access_requests where user_id='$WANNABE' and status='pending';" ALLOW "...and files a pending approval request"
as $WANNABE authenticated "insert into charities (owner_id,name) values ('$WANNABE','Wannabe Org') returning id;" DENY "...and cannot create a charity while pending"
as $VERA     authenticated "select count(*) from charity_access_requests where user_id='$WANNABE';" ZERO  "another user cannot read that request"
as $VERA     authenticated "select admin_approve_charity_access('00000000-0000-0000-0000-000000000000');" DENY "volunteer calls the approval RPC directly"
as $VERA     anon          "select admin_approve_charity_access('00000000-0000-0000-0000-000000000000');" DENY "anon calls the approval RPC directly"
as $WANNABE  authenticated "insert into charity_access_requests (user_id,status) values ('$WANNABE','approved') returning id;" DENY "user forges an approved request row"

# Approve out of band (service_role path), then the same user may create a charity.
psql -h "$PGDIR" -p 55432 -U postgres -q -t -c "
  select admin_approve_charity_access((select id from charity_access_requests where user_id='$WANNABE'),'test');" >/dev/null 2>&1
as $WANNABE authenticated "insert into charities (owner_id,name) values ('$WANNABE','Wannabe Org') returning id;" ALLOW "...and CAN create it once approved"

echo
echo "== M. 031: sponsorship fixes =="
ITEM=eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee
PSQL=(psql -h "$PGDIR" -p 55432 -U postgres -q -t)
as $CARA authenticated "insert into charity_bank_details (charity_id, bank_account_name, bank_sort_code, bank_account_number) values ('$CHARITY','Cara Foodbank','11-22-33','12345678') returning charity_id;" ALLOW "coordinator saves own bank details"
as $EVE authenticated "select bank_sort_code from charity_bank_details;" ZERO "volunteer reads raw bank details table"
as $EVE authenticated "select * from get_bank_details('$CHARITY');" DENY "volunteer without a pledge calls get_bank_details"
as $CARA authenticated "insert into sponsorship_items (id, charity_id, title, quantity_needed, total_cost, period_start, period_end) values ('$ITEM','$CHARITY','Samosas',10,30.00,current_date,current_date+7) returning id;" ALLOW "coordinator posts an item"
as $EVE authenticated "insert into pledges (item_id, volunteer_id, quantity, amount, status) values ('$ITEM','$EVE',5,0.01,'received') returning id;" DENY  "volunteer pledges 1p (below the £1 minimum)"
as $EVE authenticated "insert into pledges (item_id, volunteer_id, quantity, amount, status) values ('$ITEM','$EVE',9,15.00,'received') returning id;" ALLOW "volunteer pledges £15 claiming 9 items and 'received'"
as $EVE authenticated "select 1 from pledges where item_id='$ITEM' and amount=15.00 and quantity=5 and status='pledged';" ALLOW "...item share recomputed from the money, status forced to pledged"
as $EVE authenticated "select * from get_bank_details('$CHARITY');" ALLOW "pledger reads bank details via RPC"
as $CARA authenticated "update sponsorship_items set total_cost=1 where id='$ITEM' returning id;" DENY "coordinator changes cost under a live pledge"
as $CARA authenticated "update sponsorship_items set quantity_needed=5 where id='$ITEM' returning id;" DENY "coordinator changes quantity under a live pledge"
as $CARA authenticated "update sponsorship_items set title='Veg samosas' where id='$ITEM' returning id;" ALLOW "coordinator still edits the title"
as $EVE authenticated "update pledges set status='transfer_claimed' where item_id='$ITEM' returning id;" ALLOW "volunteer claims transfer"
as $EVE authenticated "update pledges set status='cancelled' where item_id='$ITEM' returning id;" DENY "volunteer cancels after claiming transfer"
as $CARA authenticated "update sponsorship_items set status='closed' where id='$ITEM' returning id;" ALLOW "coordinator closes the item"
as $EVE authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM','$EVE',1,3.00) returning id;" DENY "volunteer pledges on a closed item"
as $EVE authenticated "select title from sponsorship_items where id='$ITEM';" ALLOW "pledger still sees the closed item"
# No client path reaches 'expired' early, so force it with triggers off.
"${PSQL[@]}" -c "set session_replication_role = replica; update pledges set status='expired' where item_id='$ITEM';" >/dev/null
as $EVE authenticated "update pledges set status='received' where item_id='$ITEM' returning id;" DENY "volunteer marks own expired pledge received"
as $CARA authenticated "update pledges set status='received' where item_id='$ITEM' returning id;" ALLOW "coordinator confirms a late (expired) pledge"

echo
echo "== N. 037: transfer not received =="
ITEM2=eeeeeeee-eeee-eeee-eeee-000000000037
mine2="item_id='$ITEM2' and volunteer_id='$EVE'"
as $CARA authenticated "insert into sponsorship_items (id, charity_id, title, quantity_needed, total_cost, period_start, period_end) values ('$ITEM2','$CHARITY','Rice',10,20.00,current_date,current_date+7) returning id;" ALLOW "coordinator posts a second item"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM2','$EVE',5,10.00) returning id;" ALLOW "volunteer pledges"
as $CARA authenticated "update pledges set status='pledged' where $mine2 and status='pledged' returning id;" ALLOW "no-op status write is fine"
as $EVE  authenticated "update pledges set status='transfer_claimed' where $mine2 returning id;" ALLOW "volunteer says they've sent it"
as $EVE  authenticated "update pledges set status='pledged' where $mine2 returning id;" DENY  "volunteer can't mark their own transfer not received"
as $CARA authenticated "update pledges set status='pledged' where $mine2 returning id;" ALLOW "coordinator marks it not received"
as $EVE  authenticated "select 1 from pledges where $mine2 and status='pledged' and not_received_at is not null and claimed_at is null;" ALLOW "...back to pledged, flagged for the volunteer"
as $EVE  authenticated "update pledges set not_received_at=null where $mine2 returning id;" ALLOW "volunteer tries to clear the flag..."
as $EVE  authenticated "select 1 from pledges where $mine2 and not_received_at is not null;" ALLOW "...but only the database sets it"
# An old pledge marked not received must not expire straight away.
"${PSQL[@]}" -c "set session_replication_role = replica; update pledges set created_at=now()-interval '5 days' where $mine2;" >/dev/null
as $EVE  authenticated "select expire_stale_pledges() is null;" ALLOW "expiry runs"
as $EVE  authenticated "select 1 from pledges where $mine2 and status='pledged';" ALLOW "...an old pledge marked not received gets a fresh 48 hours"
as $EVE  authenticated "update pledges set status='transfer_claimed' where $mine2 returning id;" ALLOW "volunteer sends it again"
as $CARA authenticated "update pledges set status='received' where $mine2 returning id;" ALLOW "coordinator confirms it arrived"
# ...and after 48 hours unpaid it does expire.
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM2','$VERA',1,2.00) returning id;" DENY "volunteer can't pledge for someone else"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM2','$EVE',1,2.00) returning id;" ALLOW "volunteer makes a second, small pledge"
"${PSQL[@]}" -c "set session_replication_role = replica; update pledges set created_at=now()-interval '6 days', not_received_at=now()-interval '3 days' where item_id='$ITEM2' and quantity=1;" >/dev/null
as $EVE  authenticated "select expire_stale_pledges() is null;" ALLOW "expiry runs again"
as $EVE  authenticated "select 1 from pledges where item_id='$ITEM2' and quantity=1 and status='expired';" ALLOW "...an unpaid pledge still expires 48h after being marked not received"

echo
echo "== O. 038: pledge any amount =="
ITEM3=eeeeeeee-eeee-eeee-eeee-000000000038
ITEM4=eeeeeeee-eeee-eeee-eeee-000000000039
prog3="select amount_remaining || '/' || quantity_pledged || '/' || quantity_remaining from sponsorship_item_progress where item_id='$ITEM3';"
as $CARA authenticated "insert into sponsorship_items (id, charity_id, title, quantity_needed, total_cost, period_start, period_end) values ('$ITEM3','$CHARITY','Meals',3,10.00,current_date,current_date+7) returning id;" ALLOW "coordinator posts 3 meals for £10"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,5.00) returning id;" ALLOW "volunteer gives £5 (one and a half meals)"
as $EVE  authenticated "select 1 from pledges where item_id='$ITEM3' and quantity=1.5000;" ALLOW "...stored as 1.5 meals"
as $EVE  authenticated "select 1 from sponsorship_item_progress where item_id='$ITEM3' and amount_remaining=5.00 and quantity_remaining=1.50;" ALLOW "...£5 / 1.5 meals still needed"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,5.01) returning id;" DENY  "giving more than is left (£5.01 of £5)"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,0.50) returning id;" DENY  "giving under £1 when more than £1 is left"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,4.50) returning id;" ALLOW "volunteer gives £4.50"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,0.50) returning id;" ALLOW "...the last 50p can be given even though it's under £1"
as $EVE  authenticated "select 1 from sponsorship_items where id='$ITEM3' and status='fully_pledged';" ALLOW "item is fully pledged once the money is covered"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM3','$EVE',1,1.00) returning id;" DENY  "nothing more once it's covered"
as $EVE  authenticated "update pledges set status='cancelled' where item_id='$ITEM3' and amount=0.50 returning id;" ALLOW "volunteer cancels the 50p pledge"
as $EVE  authenticated "select 1 from sponsorship_items where id='$ITEM3' and status='open';" ALLOW "...item reopens"
as $CARA authenticated "select mark_item_fulfilled('$ITEM3');" DENY  "can't mark fulfilled while money is outstanding"
as $CARA authenticated "update pledges set status='received' where item_id='$ITEM3' and status='pledged' returning id;" ALLOW "coordinator confirms both pledges"
as $CARA authenticated "select mark_item_fulfilled('$ITEM3');" DENY  "can't mark fulfilled with £0.50 never pledged"
as $CARA authenticated "insert into sponsorship_items (id, charity_id, title, quantity_needed, total_cost, period_start, period_end) values ('$ITEM4','$CHARITY','Blankets',4,20.00,current_date,current_date+7) returning id;" ALLOW "coordinator posts 4 blankets for £20"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity) values ('$ITEM4','$EVE',2) returning id;" ALLOW "older app: pledge by whole items only"
as $EVE  authenticated "select 1 from pledges where item_id='$ITEM4' and amount=10.00 and quantity=2;" ALLOW "...gets that share of the money"
as $EVE  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEM4','$EVE',2,10.00) returning id;" ALLOW "the rest is pledged"
as $CARA authenticated "update pledges set status='received' where item_id='$ITEM4' returning id;" ALLOW "coordinator confirms them"
as $CARA authenticated "select mark_item_fulfilled('$ITEM4') is null;" ALLOW "...and marks the item fulfilled"

echo
echo "== P. 042: sponsorship item details =="
as $CARA authenticated "update sponsorship_items set impact='Feeds 50 families', photos=array['$CHARITY/rice-1.jpg'] where id='$ITEM2' returning id;" ALLOW "coordinator adds why-it-helps and a photo"
as $CARA authenticated "update sponsorship_items set photos=array_fill('x'::text, array[7]) where id='$ITEM2' returning id;" DENY "more than 6 photos"
as $CARA authenticated "update sponsorship_items set impact=repeat('x', 1001) where id='$ITEM2' returning id;" DENY "why-it-helps longer than 1000 characters"
as $EVE  authenticated "update sponsorship_items set impact='hacked' where id='$ITEM2' returning id;" ZERO "a volunteer can't edit it"
as $EVE  authenticated "select 1 from sponsorship_items where id='$ITEM2' and impact='Feeds 50 families';" ALLOW "volunteers can read it"

echo
echo "$pass passed, $fail failed"
[ $fail -eq 0 ]
