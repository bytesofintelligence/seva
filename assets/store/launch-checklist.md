# SEVA: Play Store launch checklist

## A. Free email sending with Gmail (about 10 minutes)

Supabase's built-in email only sends a few emails an hour, so sign-up verification breaks as soon as several people join. Gmail is free and sends up to about 500 emails a day, which is plenty for testing and early launch.

1. **Turn on 2-Step Verification** for seva.app108@gmail.com: go to https://myaccount.google.com/security, then **2-Step Verification**, and turn it on. Google requires this before it will create an app password.
2. **Create an app password**: go to https://myaccount.google.com/apppasswords. Name it `Supabase` and click **Create**. Copy the 16-character password; Google only shows it once.
3. **Connect it to Supabase**: in https://supabase.com/dashboard, open your SEVA project, then **Authentication**, then **Emails**, then **SMTP Settings**. Turn on **Enable custom SMTP** and fill in:
   - Sender email: `seva.app108@gmail.com`
   - Sender name: `SEVA`
   - Host: `smtp.gmail.com`
   - Port: `465`
   - Username: `seva.app108@gmail.com`
   - Password: the 16-character app password, without spaces
   - Click **Save**.
4. **Raise the send limit**: go to **Authentication**, then **Rate Limits**, and set **Rate limit for sending emails** to `100` per hour. Save.
5. **Optional, recommended:** in **Authentication**, then **Emails**, then **Templates**, change the subjects to say SEVA, for example "Confirm your SEVA account" and "Reset your SEVA password".
6. **Test it**: sign up in the app with `seva.app108+test1@gmail.com`. The "+test1" part means it arrives in your normal inbox. Check that the email arrives within a minute and that its link or code works.

Later, if you outgrow Gmail, switch to Resend (free for 3,000 emails a month) with your own domain. It's the same settings page.

## B. Test accounts for Google's reviewers (about 15 minutes)

Google's reviewers need logins that skip charity approval. Gmail's "+" trick means both accounts deliver to your inbox.

**Volunteer**
1. On the test build, tap **Get started** and sign up as a volunteer with `seva.app108+review.volunteer@gmail.com` and a strong password. Save it in your password manager.
2. Verify the email and complete the profile (add a name and photo).

**Charity**
1. Sign out, then sign up again, choosing **I represent a charity**, with `seva.app108+review.charity@gmail.com`. Verify the email. (You'll name the charity `SEVA Demo Charity` during charity setup after approval.)
2. Approve it: in the Supabase dashboard, open **SQL Editor** and run:
   ```sql
   select id, requested_org_name, contact_email, created_at
   from charity_access_requests
   where status = 'pending';
   ```
   Copy the `id` on the row whose `contact_email` is `seva.app108+review.charity@gmail.com`, then run:
   ```sql
   select admin_approve_charity_access('PASTE-THE-ID-HERE');
   ```
   (Approve real charities the same way. Once a real charity has finished setting up in the app, also give it the "✓ Verified" badge, which otherwise says "Pending verification":
   ```sql
   update charities set verified = true
   where owner_id = (select id from auth.users where email = 'THEIR-EMAIL');
   ```
   )
3. Sign in as the charity in the app and finish charity setup.
4. Add some content so the app isn't empty for reviewers and testers:
   - one or two opportunities, including one weekly recurring session
   - one sponsorship item, with demo bank details (e.g. account name "SEVA Demo", sort code 00-00-00, account number 00000000)
5. Sign in as the volunteer and sign up to one of those opportunities, so both sides have something to show.

The demo charity will be visible to your testers. Name it clearly as a demo, or replace it with a real partner charity's content later.

## C. Play Console: first upload and closed testing

1. **Create the app**: Play Console, then **Create app**. Name: `SEVA: Volunteer & Give`; default language English (United Kingdom); App; Free. Accept the declarations.
2. **App content**: fill in every section using play-console-answers.md.
3. **Store listing**: fill it in from play-store-listing.md, and upload the icon, feature graphic and screenshots.
4. **Closed testing**: go to **Test and release**, then **Testing**, then **Closed testing**, and create a track.
   - Testers: create a Google Group (e.g. seva-testers@googlegroups.com) or an email list, and add at least **12** people's Google account emails. Aim for 15 to 20, because some will drop out.
   - Create a release: upload the **.aab** file from the production build. This first upload must be done by hand. Release notes: "First test release of SEVA."
   - Countries: United Kingdom.
   - Send the release for review. This takes a few hours to a few days.
5. Once approved, share the **opt-in link** with testers. Each tester must open it, tap **Become a tester**, and install SEVA from the Play Store.
6. **14-day clock**: at least 12 testers must stay opted in for 14 days in a row. Ask them to actually use it; Google asks how testing went.
7. After 14 days: **Dashboard**, then **Apply for production**. Answer the questions about your testing and what feedback you acted on.

## D. Before you open to everyone
- [ ] Privacy policy and account-deletion pages live on Google Sites, with links added in Play Console
- [ ] Gmail SMTP working (test with a fresh sign-up)
- [ ] Supabase free plan: projects pause after 7 days with no activity. Active testers prevent this, but check the dashboard if the app suddenly stops loading.
- [ ] You know how to approve real charities (section B, step 2)
- [ ] Reports arrive at seva.app108@gmail.com with the item's ID. Act on them quickly: edit or delete the opportunity or charity in Supabase (Table Editor), or delete the account under Authentication → Users.
