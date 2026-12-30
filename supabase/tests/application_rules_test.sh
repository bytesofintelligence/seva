#!/bin/bash
# Tests for 029 (application ownership / transitions / capacity) and
# 030 (avatar ownership, account deletion removes the photo).
#
# Invoked by run.sh after authz_test.sh, against the same throwaway cluster.
# Seeds its own users and sessions so neither script depends on the other.
set -u
PGDIR="${PGDIR:-${TMPDIR:-/tmp}/seva-authz-pg}"
P=(psql -h "$PGDIR" -p 55432 -U postgres)

CARA=22222222-2222-2222-2222-222222222222      # coordinator, owns Cara Foodbank (01_seed.sql)
CHARITY=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
DAN=66666666-6666-6666-6666-666666666666       # a second, unrelated coordinator
DAN_CHARITY=cccccccc-cccc-cccc-cccc-cccccccccccc

vol() { printf 'f0000000-0000-0000-0000-%012d' "$1"; }   # volunteer N
V1=$(vol 1); V2=$(vol 2); V3=$(vol 3); V4=$(vol 4); V5=$(vol 5); V6=$(vol 6); V7=$(vol 7)

O_REVIEW=e0000000-0000-0000-0000-000000000001   # review mode,  cap 2
O_AUTO=e0000000-0000-0000-0000-000000000002     # auto-confirm, cap 3
O_CANC=e0000000-0000-0000-0000-000000000003     # cancelled
O_DRAFT=e0000000-0000-0000-0000-000000000004    # draft
O_RACE=e0000000-0000-0000-0000-000000000005     # auto-confirm, cap 3 (12 racers)
O_LAST=e0000000-0000-0000-0000-000000000006     # auto-confirm, cap 1 (last spot)
O_DAN=e0000000-0000-0000-0000-000000000007      # Dan's charity
O_CASCADE=e0000000-0000-0000-0000-000000000008  # cancelled mid-test

pass=0; fail=0

# as <uid> <role> <sql> <expect: DENY|ALLOW|ZERO> <name>   (same contract as authz_test.sh)
as() {
  local uid="$1" dbrole="$2" sql="$3" expect="$4" name="$5"
  local out rc
  out=$("${P[@]}" -v ON_ERROR_STOP=1 -q -t -c "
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
    # SHOW_REASONS=1 prints why each denial happened, to confirm it is the rule
    # under test and not an unrelated error.
    if [ -n "${SHOW_REASONS:-}" ] && [ "$got" = DENY ]; then echo "$out" | grep -iE 'error' | head -1 | sed 's/^/          /'; fi
  else fail=$((fail+1)); printf '  FAIL  %-62s got=%s want=%s\n' "$name" "$got" "$expect"; echo "$out" | grep -iE 'error' | head -1 | sed 's/^/          /'; fi
}

# is <sql returning one value> <expected> <name>   -- checked as superuser, i.e. the real stored state
is() {
  local got
  got=$("${P[@]}" -q -At -c "$1" 2>&1)
  if [ "$got" = "$2" ]; then pass=$((pass+1)); printf '  PASS  %-62s %s\n' "$3" "$got"
  else fail=$((fail+1)); printf '  FAIL  %-62s got=%s want=%s\n' "$3" "$got" "$2"; fi
}

apply() { echo "insert into applications (volunteer_id, opportunity_id, status, party_size) values ('$1','$2','$3',$4) returning id;"; }
status_of() { echo "select status from applications where volunteer_id='$1' and opportunity_id='$2';"; }

# ---------------------------------------------------------------------------
# Fixtures (as superuser: not end-user traffic, so the triggers stand aside)
# ---------------------------------------------------------------------------
seed="insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values"
for n in 1 2 3 4 5 6 7 $(seq 21 34); do
  seed="$seed ('$(vol "$n")','vol$n@example.com',now(),'{\"full_name\":\"Volunteer $n\"}'),"
done
seed="$seed ('$DAN','dan@example.com',now(),'{\"role\":\"charity\",\"full_name\":\"Dan\"}');"
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "$seed" || { echo "fixture users failed"; exit 1; }
"${P[@]}" -v ON_ERROR_STOP=1 -q -t -c "
  select admin_approve_charity_access((select id from charity_access_requests where user_id='$DAN'),'test fixture');
  insert into charities (id, owner_id, name) values ('$DAN_CHARITY','$DAN','Dan Kitchen');
  insert into opportunities (id, charity_id, title, signup_mode, target_volunteers, max_volunteers, status) values
    ('$O_REVIEW','$CHARITY','Review session','review',5,2,'active'),
    ('$O_AUTO','$CHARITY','Friday distribution','auto_confirm',3,3,'active'),
    ('$O_CANC','$CHARITY','Cancelled session','auto_confirm',5,5,'cancelled'),
    ('$O_DRAFT','$CHARITY','Draft session','auto_confirm',5,5,'draft'),
    ('$O_RACE','$CHARITY','Race session','auto_confirm',3,3,'active'),
    ('$O_LAST','$CHARITY','Last-spot session','auto_confirm',1,1,'active'),
    ('$O_DAN','$DAN_CHARITY','Dan session','review',5,5,'active'),
    ('$O_CASCADE','$CHARITY','Soon cancelled','auto_confirm',5,5,'active');" >/dev/null \
  || { echo "fixture sessions failed"; exit 1; }

echo "== M. 029: sign-up ownership and initial status =="
as $V1 authenticated "$(apply $V1 $O_REVIEW pending 1)"   ALLOW "volunteer signs up for a review-mode session"
as $V1 authenticated "$(apply $V2 $O_REVIEW pending 1)"   DENY  "volunteer signs SOMEONE ELSE up"
as $V2 authenticated "$(apply $V2 $O_REVIEW approved 1)"  DENY  "volunteer inserts a sign-up that is already APPROVED"
as $V2 authenticated "$(apply $V2 $O_REVIEW confirmed 1)" ALLOW "volunteer claims 'confirmed' on a review-mode session..."
is "$(status_of $V2 $O_REVIEW)" pending                         "...and the database stores 'pending' regardless"
as $V3 authenticated "$(apply $V3 $O_AUTO pending 1)"     ALLOW "volunteer signs up for an auto-confirm session"
is "$(status_of $V3 $O_AUTO)" confirmed                         "...and the database stores 'confirmed'"
as $V1 authenticated "$(apply $V1 $O_REVIEW pending 1)"   DENY  "second sign-up for the same session (unique pair)"
as $V4 authenticated "$(apply $V4 $O_CANC pending 1)"     DENY  "sign-up for a CANCELLED session"
as $V4 authenticated "$(apply $V4 $O_DRAFT pending 1)"    DENY  "sign-up for a DRAFT session"

echo
echo "== N. 029: volunteer status transitions =="
mine="volunteer_id='$V1' and opportunity_id='$O_REVIEW'"
as $V1 authenticated "update applications set status='approved' where $mine returning id;"  DENY  "volunteer APPROVES their own sign-up"
as $V1 authenticated "update applications set status='completed' where $mine returning id;" DENY  "volunteer marks their own sign-up completed"
as $V1 authenticated "update applications set opportunity_id='$O_AUTO' where $mine returning id;" DENY "volunteer moves their sign-up to another session"
as $V1 authenticated "update applications set volunteer_id='$V2' where $mine returning id;" DENY  "volunteer hands their sign-up to someone else"
as $V2 authenticated "update applications set status='cancelled' where $mine returning id;" ZERO  "volunteer withdraws SOMEONE ELSE's sign-up"
as $V1 authenticated "update applications set status='cancelled' where $mine returning id;" ALLOW "volunteer withdraws (pending -> cancelled)"
as $V1 authenticated "update applications set status='approved' where $mine returning id;"  DENY  "withdrawn volunteer re-applies straight to APPROVED"
as $V1 authenticated "update applications set status='confirmed', party_size=1 where $mine returning id;" ALLOW "withdrawn volunteer re-applies"
is "$(status_of $V1 $O_REVIEW)" pending                                                           "...and lands back on 'pending', not what they asked for"

echo
echo "== O. 029: coordinator decisions and capacity on approval (cap 2) =="
v1="volunteer_id='$V1' and opportunity_id='$O_REVIEW'"
v2="volunteer_id='$V2' and opportunity_id='$O_REVIEW'"
v4="volunteer_id='$V4' and opportunity_id='$O_REVIEW'"
as $DAN  authenticated "update applications set status='approved' where $v1 returning id;" ZERO  "ANOTHER charity's coordinator approves the sign-up"
as $CARA authenticated "update applications set party_size=5 where $v1 returning id;"      DENY  "coordinator edits a volunteer's party size"
as $CARA authenticated "update applications set status='approved' where $v1 returning id;" ALLOW "owning coordinator approves (1 of 2 taken)"
as $V4   authenticated "$(apply $V4 $O_REVIEW pending 2)"                                  DENY  "party of 2 applies with 1 spot left"
as $V4   authenticated "$(apply $V4 $O_REVIEW pending 1)"                                  ALLOW "party of 1 applies with 1 spot left"
as $CARA authenticated "update applications set status='approved' where $v2 returning id;" ALLOW "coordinator approves a second (2 of 2 taken)"
as $CARA authenticated "update applications set status='approved' where $v4 returning id;" DENY  "coordinator approves a THIRD into a full session"
as $CARA authenticated "update applications set status='rejected' where $v4 returning id;" ALLOW "coordinator rejects"
as $V4   authenticated "update applications set status='pending' where $v4 returning id;"  DENY  "rejected volunteer re-applies"
as $CARA authenticated "update applications set status='approved' where $v4 returning id;" DENY  "coordinator un-rejects (rejected -> approved)"
as $V1   authenticated "update applications set party_size=2 where $v1 returning id;"      DENY  "approved volunteer grows party past capacity"
as $V2   authenticated "update applications set status='cancelled' where $v2 returning id;" ALLOW "approved volunteer withdraws (frees a spot)"
as $V1   authenticated "update applications set party_size=2 where $v1 returning id;"      ALLOW "...now the party can grow into it"
as $V1   authenticated "update applications set party_size=1, additional_info='vegetarian' where $v1 returning id;" ALLOW "volunteer shrinks party and edits their answer"
as $CARA authenticated "update applications set status='completed' where $v1 returning id;" ALLOW "coordinator marks attendance completed"
as $V1   authenticated "update applications set status='cancelled' where $v1 returning id;" DENY  "volunteer withdraws from a COMPLETED sign-up"
is "select coalesce(sum(party_size),0) from applications where opportunity_id='$O_REVIEW' and status in ('confirmed','approved','in_progress','completed');" 1 "places taken never exceeded the cap of 2"

echo
echo "== P. 029: capacity on an auto-confirm session (cap 3, 1 taken) =="
as $V5 authenticated "$(apply $V5 $O_AUTO confirmed 3)" DENY  "party of 3 with 2 spots left"
as $V5 authenticated "$(apply $V5 $O_AUTO confirmed 2)" ALLOW "party of 2 with 2 spots left (now full)"
as $V6 authenticated "$(apply $V6 $O_AUTO confirmed 1)" DENY  "sign-up for a FULL session"
as $V3 authenticated "update applications set status='cancelled' where volunteer_id='$V3' and opportunity_id='$O_AUTO' returning id;" ALLOW "a confirmed volunteer withdraws"
as $V6 authenticated "$(apply $V6 $O_AUTO confirmed 1)" ALLOW "the freed spot can be taken"
as $V3 authenticated "update applications set status='confirmed' where volunteer_id='$V3' and opportunity_id='$O_AUTO' returning id;" DENY "the withdrawn volunteer cannot re-apply into a full session"
is "select sum(party_size) from applications where opportunity_id='$O_AUTO' and status='confirmed';" 3 "exactly 3 of 3 places taken"

echo
echo "== Q. 029: cancelling a session still cascades (023) =="
as $V7   authenticated "$(apply $V7 $O_CASCADE confirmed 1)" ALLOW "volunteer signs up"
as $CARA authenticated "update opportunities set status='cancelled' where id='$O_CASCADE' returning id;" ALLOW "coordinator cancels the session"
is "$(status_of $V7 $O_CASCADE)" cancelled "...and the volunteer's sign-up is cancelled by the cascade"
as $V7   authenticated "update applications set status='confirmed' where volunteer_id='$V7' and opportunity_id='$O_CASCADE' returning id;" DENY "volunteer re-applies to the cancelled session"

echo
echo "== R. 029: concurrent sign-ups =="
# 12 volunteers hit a 3-place session together. Each holds its transaction
# open briefly after inserting, so they genuinely overlap: without the row
# lock none would see the others' uncommitted sign-ups and all 12 would get in.
for n in $(seq 21 32); do
  u=$(vol "$n")
  "${P[@]}" -q -t -c "
    begin;
    set local role authenticated;
    set local request.jwt.claim.sub = '$u';
    set local request.jwt.claim.role = 'authenticated';
    $(apply "$u" $O_RACE confirmed 1)
    select pg_sleep(0.4);
    commit;" >/dev/null 2>&1 &
done
wait
is "select count(*) from applications where opportunity_id='$O_RACE' and status='confirmed';" 3 "12 simultaneous sign-ups for 3 places -> exactly 3 confirmed"
is "select count(*) from applications where opportunity_id='$O_RACE';" 3                       "...and the 9 losers left no row behind"

# Last spot, deterministically: A takes it and holds its transaction open; B
# arrives while A is uncommitted. Without the row lock B cannot see A's
# sign-up and would also get in.
A=$(vol 33); B=$(vol 34)
"${P[@]}" -q -t -c "
  begin;
  set local role authenticated;
  set local request.jwt.claim.sub = '$A';
  set local request.jwt.claim.role = 'authenticated';
  $(apply "$A" $O_LAST confirmed 1)
  select pg_sleep(2);
  commit;" >/dev/null 2>&1 &
sleep 0.7
as $B authenticated "$(apply "$B" $O_LAST confirmed 1)" DENY "B waits for A's uncommitted sign-up, then finds the session full"
wait
is "select string_agg(volunteer_id::text, ',') from applications where opportunity_id='$O_LAST';" "$A" "...and only A holds the last spot"

echo
echo "== S. 030: avatar ownership =="
obj() { echo "insert into storage.objects (bucket_id, name) values ('avatars','$1') returning id;"; }
as $V1   authenticated "$(obj "$V1/avatar-1.jpg")"  ALLOW "volunteer uploads into their OWN folder"
as $V2   authenticated "$(obj "$V2/avatar-1.jpg")"  ALLOW "second volunteer uploads into their own folder"
as $V1   authenticated "$(obj "$V2/avatar-9.jpg")"  DENY  "volunteer uploads into SOMEONE ELSE's folder"
as $V1   authenticated "select id from storage.objects where name='$V2/avatar-1.jpg';" ZERO "volunteer reads another volunteer's photo"
as $V1   authenticated "select count(*) from storage.objects having count(*)=1;"       ALLOW "volunteer listing the bucket sees only their own file"
as $V1   authenticated "update storage.objects set name='$V2/defaced.jpg' where name='$V2/avatar-1.jpg' returning id;" ZERO "volunteer overwrites another volunteer's photo"
as $V1   authenticated "delete from storage.objects where name='$V2/avatar-1.jpg' returning id;" ZERO "volunteer deletes another volunteer's photo"
as $V1   authenticated "update storage.objects set name='$V2/planted.jpg' where name='$V1/avatar-1.jpg' returning id;" DENY "volunteer moves their file into someone else's folder"
as $V1   anon          "select id from storage.objects;"                                ZERO "anon reads no avatars"
as $CARA authenticated "select id from storage.objects where name='$V1/avatar-1.jpg';" ALLOW "coordinator sees a volunteer's photo (directory, applicants)"
as $CARA authenticated "$(obj "$CARA/avatar-logo.jpg")"  ALLOW "coordinator uploads the charity logo"
as $CARA authenticated "$(obj "$CARA/avatar-old.jpg")"   ALLOW "coordinator uploads another file"
"${P[@]}" -q -c "update charities set avatar_url='$CARA/avatar-logo.jpg' where id='$CHARITY';" >/dev/null
as $V1   authenticated "select id from storage.objects where name='$CARA/avatar-logo.jpg';" ALLOW "volunteer sees the charity's logo"
as $V1   authenticated "select id from storage.objects where name='$CARA/avatar-old.jpg';"  ZERO  "...but not the coordinator's other files"
is "select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname not like 'opportunity_photos_%';" 4 "the open policies from 004b/006 are gone (exactly 4 avatar policies remain)"
is "select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'opportunity_photos_%';" 4 "039: four opportunity-photo policies"

echo
echo "== T. 030: account deletion removes the photo =="
as $V1 authenticated "select 1 where delete_volunteer_account()->>'success' = 'false';" ALLOW "deletion REFUSES while the photo is still in storage"
is "select count(*) from auth.users where id='$V1';" 1 "...and the account is untouched"
as $V1 authenticated "delete from storage.objects where name like '$V1/%' returning id;" ALLOW "volunteer removes their own photo"
as $V1 authenticated "select 1 where delete_volunteer_account()->>'success' = 'true';"  ALLOW "deletion now succeeds"
is "select count(*) from auth.users where id='$V1';" 0 "account is gone"
is "select count(*) from profiles where id='$V1';" 0 "profile is gone"
is "select count(*) from applications where volunteer_id='$V1';" 0 "sign-ups are gone"
is "select count(*) from storage.objects where name like '$V1/%';" 0 "no photo left behind"
as $CARA authenticated "select 1 where delete_volunteer_account()->>'success' = 'false';" ALLOW "a coordinator's account is not deleted from the app"
is "select count(*) from charities where id='$CHARITY';" 1 "...so the charity and its sessions survive"

echo
echo "== V. 032: charity accounts cannot sign up =="
as $CARA authenticated "$(apply $CARA $O_AUTO pending 1)"     DENY  "coordinator signs up for their OWN opportunity"
as $DAN  authenticated "$(apply $DAN $O_LAST pending 1)"      DENY  "coordinator signs up for ANOTHER charity's opportunity"
as $V5   authenticated "$(apply $V5 $O_DAN pending 1)"        ALLOW "volunteer can still sign up"

echo
echo "== W. 033: charity verified badge is admin-only; contact name =="
as $CARA authenticated "update charities set verified=true where id='$CHARITY' and not verified returning id;" ALLOW "coordinator's update statement runs..."
is "select verified::text from charities where id='$CHARITY';" false        "...but the charity is still NOT verified"
"${P[@]}" -q -c "update charities set verified=true where id='$CHARITY';" >/dev/null
as $CARA authenticated "update charities set verified=false, contact_name='Priya' where id='$CHARITY' returning id;" ALLOW "coordinator edits contact name (and tries to un-verify)"
is "select verified::text || '/' || contact_name from charities where id='$CHARITY';" "true/Priya" "...contact saved, verified kept by admin"

echo
echo "== X. 034: requirements, custom tags, skills =="
SERIES=dddddddd-0000-4000-8000-000000000034
as $V6   authenticated "update profiles set skills='{own_car,van}', custom_skills='{Video editing}' where id='$V6' returning id;" ALLOW "volunteer saves skills"
as $V6   authenticated "update profiles set custom_skills=array_fill('x'::text, array[11]) where id='$V6' returning id;"   DENY  "volunteer saves 11 custom skills"
as $V6   authenticated "update profiles set custom_skills='{\"\"}' where id='$V6' returning id;"                         DENY  "volunteer saves a blank custom skill"
as $CARA authenticated "update opportunities set requirements='{own_car,heavy_lifting}', custom_tags='{Bring gloves}' where id='$O_AUTO' returning id;" ALLOW "coordinator tags an opportunity"
as $CARA authenticated "update opportunities set custom_tags=array[repeat('x',31)] where id='$O_AUTO' returning id;" DENY  "custom tag longer than 30 characters"
"${P[@]}" -q -c "insert into opportunity_series (id, charity_id, title, recurrence_type, recurrence_day_of_week, template)
  values ('$SERIES','$CHARITY','Tagged series','weekly',5,
  '{\"title\":\"Tagged series\",\"location\":\"Hall\",\"type\":\"on-site\",\"target_volunteers\":5,\"signup_mode\":\"review\",\"requirements\":[\"van\",\"age_18\"],\"custom_tags\":[\"Speaks Tamil\"]}');" >/dev/null
as $CARA authenticated "select generate_series_occurrences('$SERIES', current_date, 2);" ALLOW "coordinator generates weeks for a tagged series"
is "select distinct array_to_string(requirements,',') || '|' || array_to_string(custom_tags,',') from opportunities where series_id='$SERIES';" "van,age_18|Speaks Tamil" "...every generated week carries the tags"

echo
echo "== Y. 035: delivery details =="
SERIES2=dddddddd-0000-4000-8000-000000000035
as $CARA authenticated "update opportunities set delivery_mode='route', pickup_location='Community Hall, HA1 2AB', dropoff_location='Care Home, HA3 5JR' where id='$O_AUTO' returning id;" ALLOW "coordinator adds pick up and drop off"
as $CARA authenticated "update opportunities set delivery_mode='teleport' where id='$O_AUTO' returning id;" DENY  "unknown delivery mode"
as $CARA authenticated "update opportunities set duration_minutes=0 where id='$O_AUTO' returning id;"       DENY  "zero-minute duration"
"${P[@]}" -q -c "insert into opportunity_series (id, charity_id, title, recurrence_type, recurrence_day_of_week, template)
  values ('$SERIES2','$CHARITY','Area round','weekly',3,
  '{\"title\":\"Area round\",\"location\":\"Harrow\",\"type\":\"delivery\",\"target_volunteers\":3,\"signup_mode\":\"review\",\"delivery_mode\":\"area\",\"duration_minutes\":120}');" >/dev/null
as $CARA authenticated "select generate_series_occurrences('$SERIES2', current_date, 2);" ALLOW "coordinator generates an area-delivery series"
is "select distinct delivery_mode || '/' || duration_minutes from opportunities where series_id='$SERIES2';" "area/120" "...every week carries the delivery details"

echo
echo "== Z. 036: limit, extra volunteers, offline places, pause =="
O_FIX=e0000000-0000-0000-0000-000000000036      # fixed at 3
O_OVER=e0000000-0000-0000-0000-000000000037     # hope for 2, up to 4
O_UNL=e0000000-0000-0000-0000-000000000038      # hope for 2, no limit
O_OFF=e0000000-0000-0000-0000-000000000039      # fixed at 3, offline places
O_PAUSE=e0000000-0000-0000-0000-000000000040    # review mode, gets paused
O_GROW=e0000000-0000-0000-0000-000000000041     # fixed at 5, groups grow
O_N1=e0000000-0000-0000-0000-000000000042; O_N2=e0000000-0000-0000-0000-000000000043; O_N3=e0000000-0000-0000-0000-000000000044
SERIES3=dddddddd-0000-4000-8000-000000000036
seed="insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values"
for n in $(seq 41 52); do seed="$seed ('$(vol "$n")','vol$n@example.com',now(),'{\"full_name\":\"Volunteer $n\"}'),"; done
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "${seed%,};" >/dev/null || { echo "036 fixture users failed"; exit 1; }
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "
  insert into opportunities (id, charity_id, title, signup_mode, target_volunteers, max_volunteers, allow_overflow, status) values
    ('$O_FIX','$CHARITY','Fixed','auto_confirm',3,null,false,'active'),
    ('$O_OVER','$CHARITY','Extra up to 4','auto_confirm',2,4,true,'active'),
    ('$O_UNL','$CHARITY','Extra no limit','auto_confirm',2,null,true,'active'),
    ('$O_OFF','$CHARITY','Offline places','auto_confirm',3,null,false,'active'),
    ('$O_PAUSE','$CHARITY','Pausable','review',5,null,false,'active'),
    ('$O_GROW','$CHARITY','Groups grow','auto_confirm',5,null,false,'active'),
    ('$O_N1','$CHARITY','Old build: max above target','review',5,10,false,'active'),
    ('$O_N2','$CHARITY','Old build: max equals target','review',5,5,false,'active'),
    ('$O_N3','$CHARITY','Old build: max below target','review',5,2,false,'active');" >/dev/null \
  || { echo "036 fixture sessions failed"; exit 1; }
cap_of() { echo "select target_volunteers || '/' || coalesce(max_volunteers::text,'-') || '/' || allow_overflow from opportunities where id='$1';"; }
count_of() { echo "select volunteers_count from opportunity_volunteer_counts where id='$1';"; }
V41=$(vol 41); V42=$(vol 42); V43=$(vol 43); V44=$(vol 44); V45=$(vol 45); V46=$(vol 46)
V47=$(vol 47); V48=$(vol 48); V49=$(vol 49); V50=$(vol 50); V51=$(vol 51); V52=$(vol 52)

# msg <uid> <sql> <text the error must contain> <name>
msg() {
  local out
  out=$("${P[@]}" -q -t -c "set local role authenticated; set local request.jwt.claim.sub = '$1'; set local request.jwt.claim.role = 'authenticated'; $2" 2>&1)
  if echo "$out" | grep -qF "$3"; then pass=$((pass+1)); printf '  PASS  %-62s %s\n' "$4" "message ok"
  else fail=$((fail+1)); printf '  FAIL  %-62s got=%s\n' "$4" "$(echo "$out" | head -1)"; fi
}

is "$(cap_of $O_N1)" "5/10/true"  "old build: max above target becomes 'extra welcome, up to max'"
is "$(cap_of $O_N2)" "5/-/false"  "old build: max equal to target becomes fixed"
is "$(cap_of $O_N3)" "2/-/false"  "old build: max below target becomes fixed at the max"
as $CARA authenticated "update opportunities set allow_overflow=false where id='$O_N1' returning id;" ALLOW "coordinator turns extra volunteers off..."
is "$(cap_of $O_N1)" "5/-/false"  "...and the old upper limit is cleared"
as $CARA authenticated "update opportunities set offline_signups=-1 where id='$O_OFF' returning id;" DENY "negative offline places"

# Fixed
as $V41 authenticated "$(apply $V41 $O_FIX pending 3)" ALLOW "fixed at 3: group of 3"
as $V42 authenticated "$(apply $V42 $O_FIX pending 1)" DENY  "fixed at 3: one more is refused"
# Extra welcome, up to 4
as $V41 authenticated "$(apply $V41 $O_OVER pending 3)" ALLOW "hope for 2, up to 4: group of 3 goes past the target"
as $V42 authenticated "$(apply $V42 $O_OVER pending 2)" DENY  "...a group of 2 would pass the upper limit"
as $V42 authenticated "$(apply $V42 $O_OVER pending 1)" ALLOW "...one more fills it"
as $V43 authenticated "$(apply $V43 $O_OVER pending 1)" DENY  "...then it's full"
# Extra welcome, no limit
as $V41 authenticated "$(apply $V41 $O_UNL pending 20)" ALLOW "no limit: group of 20"
as $V42 authenticated "$(apply $V42 $O_UNL pending 20)" ALLOW "no limit: another group of 20"
is "$(count_of $O_UNL)" 40 "no limit: 40 signed up"
as $V43 authenticated "$(apply $V43 $O_UNL pending 21)" DENY  "a single group is still at most 20"
# Offline places
as $CARA authenticated "update opportunities set offline_signups=2 where id='$O_OFF' returning id;" ALLOW "coordinator notes 2 people signed up by phone"
as $V44  authenticated "update opportunities set offline_signups=0 where id='$O_OFF' returning id;" ZERO  "a volunteer can't change offline places"
is "$(count_of $O_OFF)" 2 "offline places count as signed up"
as $V44 authenticated "$(apply $V44 $O_OFF pending 2)" DENY  "fixed at 3 with 2 offline: group of 2 refused"
as $V44 authenticated "$(apply $V44 $O_OFF pending 1)" ALLOW "...group of 1 fits"
as $CARA authenticated "update opportunities set offline_signups=0 where id='$O_OFF' returning id;" ALLOW "coordinator clears the offline places"
as $V45 authenticated "$(apply $V45 $O_OFF pending 2)" ALLOW "...and those places free up"
# Pause
as $V46 authenticated "$(apply $V46 $O_PAUSE pending 2)" ALLOW "review mode: volunteer applies with a group of 2"
as $CARA authenticated "update opportunities set signups_paused=true where id='$O_PAUSE' returning id;" ALLOW "coordinator pauses sign-ups"
as $V47 authenticated "$(apply $V47 $O_PAUSE pending 1)" DENY  "paused: a new sign-up is refused"
msg $V47 "$(apply $V47 $O_PAUSE pending 1)" "paused" "...with a 'paused' message"
as $V46 authenticated "update applications set party_size=3 where volunteer_id='$V46' and opportunity_id='$O_PAUSE' returning id;" DENY "paused: a group can't grow"
as $V46 authenticated "update applications set party_size=1 where volunteer_id='$V46' and opportunity_id='$O_PAUSE' returning id;" ALLOW "paused: a group can shrink"
as $CARA authenticated "update applications set status='approved' where volunteer_id='$V46' and opportunity_id='$O_PAUSE' returning id;" ALLOW "paused: coordinator still accepts an earlier applicant"
as $CARA authenticated "update opportunities set signups_paused=false where id='$O_PAUSE' returning id;" ALLOW "coordinator reopens sign-ups"
as $V47 authenticated "$(apply $V47 $O_PAUSE pending 1)" ALLOW "...and new sign-ups work again"
# A group getting bigger
as $V48 authenticated "$(apply $V48 $O_GROW pending 2)" ALLOW "fixed at 5: group of 2"
as $V49 authenticated "$(apply $V49 $O_GROW pending 1)" ALLOW "fixed at 5: group of 1"
as $V48 authenticated "update applications set party_size=4 where volunteer_id='$V48' and opportunity_id='$O_GROW' returning id;" ALLOW "group grows from 2 to 4 (exactly fills it)"
msg $V48 "update applications set party_size=5 where volunteer_id='$V48' and opportunity_id='$O_GROW';" "now full" "growing a full session says it's now full"
as $V49 authenticated "update applications set status='cancelled' where volunteer_id='$V49' and opportunity_id='$O_GROW' returning id;" ALLOW "the other volunteer withdraws"
msg $V48 "update applications set party_size=7 where volunteer_id='$V48' and opportunity_id='$O_GROW';" "You can bring up to 5 people (including you)" "asking for too many says how many you can bring"
# Coordinator lowers the limit below the sign-ups
as $CARA authenticated "update opportunities set target_volunteers=2 where id='$O_GROW' returning id;" ALLOW "coordinator lowers the limit below current sign-ups"
is "select party_size from applications where volunteer_id='$V48' and opportunity_id='$O_GROW';" 4 "...nobody is removed"
as $V50 authenticated "$(apply $V50 $O_GROW pending 1)" DENY  "...but nobody new can join"
as $V48 authenticated "update applications set party_size=3 where volunteer_id='$V48' and opportunity_id='$O_GROW' returning id;" ALLOW "...and a group can still shrink"
# Series template
"${P[@]}" -q -c "insert into opportunity_series (id, charity_id, title, recurrence_type, recurrence_day_of_week, template)
  values ('$SERIES3','$CHARITY','Open series','weekly',2,
  '{\"title\":\"Open series\",\"location\":\"Hall\",\"type\":\"on-site\",\"target_volunteers\":3,\"max_volunteers\":null,\"allow_overflow\":true,\"signups_paused\":true,\"signup_mode\":\"auto_confirm\"}');" >/dev/null
as $CARA authenticated "select generate_series_occurrences('$SERIES3', current_date, 2);" ALLOW "coordinator generates an 'all welcome' series"
is "select distinct target_volunteers || '/' || coalesce(max_volunteers::text,'-') || '/' || allow_overflow || '/' || signups_paused from opportunities where series_id='$SERIES3';" "3/-/true/true" "...every week copies extra-welcome and pause"

echo
echo "== AA. 039: opportunity photos =="
SERIES4=dddddddd-0000-4000-8000-000000000039
photo() { echo "insert into storage.objects (bucket_id, name) values ('opportunity-photos','$1') returning id;"; }
as $CARA authenticated "$(photo "$CHARITY/food-drive-1.jpg")"     ALLOW "coordinator uploads a photo to their charity's folder"
as $CARA authenticated "$(photo "$DAN_CHARITY/sneaky.jpg")"       DENY  "coordinator uploads into ANOTHER charity's folder"
as $DAN  authenticated "$(photo "$CHARITY/dan.jpg")"              DENY  "another coordinator uploads into this charity's folder"
as $V1   authenticated "$(photo "$CHARITY/volunteer.jpg")"        DENY  "volunteer uploads a photo"
as $V1   authenticated "select id from storage.objects where bucket_id='opportunity-photos' and name='$CHARITY/food-drive-1.jpg';" ALLOW "volunteer can view the photo"
as $DAN  authenticated "delete from storage.objects where bucket_id='opportunity-photos' and name='$CHARITY/food-drive-1.jpg' returning id;" ZERO "another coordinator can't delete it"
as $CARA authenticated "update opportunities set photos=array['$CHARITY/food-drive-1.jpg','$CHARITY/food-drive-2.jpg'] where id='$O_FIX' returning id;" ALLOW "coordinator attaches two photos"
as $CARA authenticated "update opportunities set photos=array_fill('x'::text, array[7]) where id='$O_FIX' returning id;" DENY "more than 6 photos"
as $CARA authenticated "delete from storage.objects where bucket_id='opportunity-photos' and name='$CHARITY/food-drive-1.jpg' returning id;" ALLOW "coordinator removes their own photo"
"${P[@]}" -q -c "insert into opportunity_series (id, charity_id, title, recurrence_type, recurrence_day_of_week, template)
  values ('$SERIES4','$CHARITY','Photo series','weekly',4,
  '{\"title\":\"Photo series\",\"location\":\"Hall\",\"type\":\"on-site\",\"target_volunteers\":3,\"signup_mode\":\"review\",\"photos\":[\"$CHARITY/a.jpg\",\"$CHARITY/b.jpg\"]}');" >/dev/null
as $CARA authenticated "select generate_series_occurrences('$SERIES4', current_date, 2);" ALLOW "coordinator generates a series with photos"
is "select distinct array_to_string(photos, ',') from opportunities where series_id='$SERIES4';" "$CHARITY/a.jpg,$CHARITY/b.jpg" "...every week copies the photos, in order"

echo
echo "== AB. 040: approve charities from the Table Editor =="
APPLICANT=f0000000-0000-0000-0000-000000000040
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('$APPLICANT','applicant@example.com',now(),'{\"role\":\"charity\",\"full_name\":\"Asha\",\"org_name\":\"Asha Food Bank\"}');" >/dev/null
is "select organisation || '/' || email from pending_charity_applications where request_id=(select id from charity_access_requests where user_id='$APPLICANT');" "Asha Food Bank/applicant@example.com" "a new charity sign-up shows in pending_charity_applications"
as $APPLICANT authenticated "update charity_access_requests set status='approved' where user_id='$APPLICANT' returning id;" DENY "the applicant can't approve themselves"
as $APPLICANT authenticated "select * from pending_charity_applications;" DENY "app users can't read the pending list"
is "select role from profiles where id='$APPLICANT';" volunteer "...still a volunteer account"
"${P[@]}" -q -c "update charity_access_requests set status='approved' where user_id='$APPLICANT';" >/dev/null
is "select role from profiles where id='$APPLICANT';" charity "changing status to approved in the Table Editor makes them a coordinator"
is "select count(*) from pending_charity_applications where request_id=(select id from charity_access_requests where user_id='$APPLICANT');" 0 "...and they leave the pending list"
is "select (reviewed_at is not null)::text from charity_access_requests where user_id='$APPLICANT';" true "...with the review time recorded"

echo
echo "== AC. 041: undo a rejected sign-up =="
O_UNDO=e0000000-0000-0000-0000-000000000045
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "insert into opportunities (id, charity_id, title, signup_mode, target_volunteers, status) values ('$O_UNDO','$CHARITY','Undo test','review',1,'active');" >/dev/null
und="opportunity_id='$O_UNDO'"
as $V51  authenticated "$(apply $V51 $O_UNDO pending 1)" ALLOW "volunteer A applies (review mode, 1 place)"
as $V52  authenticated "$(apply $V52 $O_UNDO pending 1)" ALLOW "volunteer B applies"
as $CARA authenticated "update applications set status='rejected' where $und and volunteer_id='$V51' returning id;" ALLOW "coordinator rejects A (by mistake)"
as $V51  authenticated "update applications set status='pending' where $und and volunteer_id='$V51' returning id;" DENY  "A can't un-reject themselves"
as $CARA authenticated "update applications set status='approved' where $und and volunteer_id='$V52' returning id;" ALLOW "coordinator accepts B (session now full)"
as $CARA authenticated "update applications set status='pending' where $und and volunteer_id='$V51' returning id;" ALLOW "coordinator undoes A's rejection, even though it's full"
is "$(status_of $V51 $O_UNDO)" pending "...A is waiting for review again"
as $CARA authenticated "update applications set status='approved' where $und and volunteer_id='$V51' returning id;" DENY  "...but accepting A still respects the limit"
as $CARA authenticated "update applications set status='pending' where $und and volunteer_id='$V52' returning id;" DENY  "coordinator can't send an ACCEPTED sign-up back to pending"
as $DAN  authenticated "update applications set status='rejected' where $und and volunteer_id='$V51' returning id;" ZERO  "another charity can't touch it"

echo
echo "== AD. 043: blocking, hiding, coordinator deletion =="
O_BLOCK=e0000000-0000-0000-0000-000000000046
ITEMB=eeeeeeee-0000-4000-8000-000000000043
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "insert into opportunities (id, charity_id, title, signup_mode, target_volunteers, status) values ('$O_BLOCK','$CHARITY','Block test','auto_confirm',10,'active');" >/dev/null
as $CARA authenticated "insert into sponsorship_items (id, charity_id, title, quantity_needed, total_cost, period_start, period_end) values ('$ITEMB','$CHARITY','Tea',10,10.00,current_date,current_date+7) returning id;" ALLOW "coordinator posts an item"
# Coordinator blocks a volunteer
as $CARA authenticated "insert into charity_blocks (charity_id, volunteer_id) values ('$CHARITY','$V43') returning volunteer_id;" ALLOW "coordinator blocks a volunteer"
as $DAN  authenticated "insert into charity_blocks (charity_id, volunteer_id) values ('$CHARITY','$V44') returning volunteer_id;" DENY  "another coordinator can't block for this charity"
as $V43  authenticated "insert into charity_blocks (charity_id, volunteer_id) values ('$DAN_CHARITY','$V42') returning volunteer_id;" DENY  "a volunteer can't create blocks"
as $V43  authenticated "$(apply $V43 $O_BLOCK pending 1)" DENY  "blocked volunteer can't sign up"
msg $V43 "$(apply $V43 $O_BLOCK pending 1)" "aren't available on your account" "...with a polite message"
as $V43  authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEMB','$V43',1,1.00) returning id;" DENY "blocked volunteer can't pledge"
as $V43  authenticated "select charity_id from charity_blocks where volunteer_id='$V43';" ALLOW "the volunteer can see they're blocked (so the app hides that charity)"
as $V44  authenticated "select charity_id from charity_blocks;" ZERO  "other volunteers can't see anyone's blocks"
as $V44  authenticated "$(apply $V44 $O_BLOCK pending 1)" ALLOW "an unblocked volunteer still signs up"
as $V43  authenticated "delete from charity_blocks where volunteer_id='$V43' returning volunteer_id;" ZERO  "the volunteer can't unblock themselves"
as $CARA authenticated "delete from charity_blocks where volunteer_id='$V43' returning volunteer_id;" ALLOW "coordinator unblocks"
as $V43  authenticated "$(apply $V43 $O_BLOCK pending 1)" ALLOW "...and they can sign up again"
# Volunteer hides a charity
as $V45  authenticated "insert into hidden_charities (volunteer_id, charity_id) values ('$V45','$CHARITY') returning charity_id;" ALLOW "volunteer hides a charity"
as $V45  authenticated "insert into hidden_charities (volunteer_id, charity_id) values ('$V46','$CHARITY') returning charity_id;" DENY  "...but not on someone else's behalf"
as $V46  authenticated "select charity_id from hidden_charities;" ZERO  "nobody else sees that list"
as $CARA authenticated "select charity_id from hidden_charities;" ZERO  "not even the charity"
as $V45  authenticated "delete from hidden_charities where charity_id='$CHARITY' returning charity_id;" ALLOW "volunteer unhides it"
# Coordinator deletes their account
DELU=f1000000-0000-4000-8000-000000000043
DELC=cccccccc-0000-4000-8000-000000000043
DELO=e0000000-0000-0000-0000-000000000047
"${P[@]}" -v ON_ERROR_STOP=1 -q -c "
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('$DELU','leaving@example.com',now(),'{\"role\":\"charity\",\"full_name\":\"Lee\"}');
  update charity_access_requests set status='approved' where user_id='$DELU';
  insert into charities (id, owner_id, name) values ('$DELC','$DELU','Leaving Kitchen');
  insert into opportunities (id, charity_id, title, signup_mode, target_volunteers, status) values ('$DELO','$DELC','Last session','auto_confirm',5,'active');
  insert into storage.objects (bucket_id, name) values ('opportunity-photos','$DELC/photo.jpg');" >/dev/null
as $V47  authenticated "$(apply $V47 $DELO pending 1)" ALLOW "a volunteer signs up to the leaving charity"
as $V47  authenticated "select 1 where delete_charity_account()->>'success' = 'false';" ALLOW "a volunteer can't delete a charity account"
as $DELU authenticated "select 1 where delete_charity_account()->>'success' = 'false';" ALLOW "deletion waits while photos remain"
is "select count(*) from charities where id='$DELC';" 1 "...so nothing is deleted yet"
as $DELU authenticated "delete from storage.objects where bucket_id='opportunity-photos' and name='$DELC/photo.jpg' returning id;" ALLOW "coordinator removes their photos"
as $DELU authenticated "select 1 where delete_charity_account()->>'success' = 'true';" ALLOW "coordinator deletes their account"
is "select count(*) from auth.users where id='$DELU';" 0 "the login is gone"
is "select count(*) from charities where id='$DELC';" 0 "the charity is gone"
is "select count(*) from opportunities where charity_id='$DELC';" 0 "its sessions are gone"
is "select count(*) from applications where opportunity_id='$DELO';" 0 "sign-ups to them are gone"
is "select count(*) from profiles where id='$V47';" 1 "the volunteer's own account is untouched"

echo
echo "== U. role and profile privacy re-check (025/027/028) =="
as $V2 authenticated "insert into profiles (id, role, full_name) values ('$V2','volunteer','x') on conflict (id) do update set role='charity' returning id;" DENY "upsert trick: insert as volunteer, conflict-update to charity"
as $V2 authenticated "select role from profiles where id='$V2' and role='volunteer';" ALLOW "...role is still volunteer"
as $V2 authenticated "select id from profiles where id='$V3';"                        ZERO  "volunteer reads another volunteer's profile"
as $V2 authenticated "select a.id from applications a where a.volunteer_id='$V3';"   ZERO  "volunteer reads another volunteer's sign-ups"

echo
echo "== AE. 044: Gift Aid shows in the pledge reference =="
as $V44 authenticated "insert into pledges (item_id, volunteer_id, quantity, amount) values ('$ITEMB','$V44',1,1.00) returning id;" ALLOW "volunteer pledges without Gift Aid"
is "select reference ~ '^NGA-[2-9A-HJ-NP-Z]{4}$' from pledges where item_id='$ITEMB' and volunteer_id='$V44' and not gift_aid;" t "...reference starts NGA-"
as $V44 authenticated "insert into pledges (item_id, volunteer_id, quantity, amount, gift_aid, gift_aid_full_name, gift_aid_address, gift_aid_postcode) values ('$ITEMB','$V44',1,1.00,true,'Val Test','1 Test Road','HA1 1AA') returning id;" ALLOW "volunteer pledges with Gift Aid"
is "select reference ~ '^YGA-[2-9A-HJ-NP-Z]{4}$' from pledges where item_id='$ITEMB' and volunteer_id='$V44' and gift_aid;" t "...reference starts YGA-"

echo
echo "$pass passed, $fail failed"
[ $fail -eq 0 ]
