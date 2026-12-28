# Supabase Edge Functions

## notify-charity-application

Emails the SEVA team whenever someone signs up as a charity coordinator, so
they can be approved (Table Editor → `charity_access_requests` → change
`status` to `approved`; see migration 040).

### One-time setup (about 10 minutes, all in the browser)

1. **Resend** (free email sending): sign up at <https://resend.com> with the
   address that should receive the alerts, e.g. `seva.app108@gmail.com`.
   Then **API Keys → Create API key** and copy it.
   *Until you verify a domain in Resend, it can only send to the address you
   signed up with, which is all this needs.*

2. **Deploy the function**: Supabase dashboard → **Edge Functions** →
   **Deploy a new function** → **Via editor**. Name it
   `notify-charity-application`, paste the contents of
   `notify-charity-application/index.ts`, and **Deploy**.
   In the function's **Details / Settings**, turn **Verify JWT** off (the
   function checks its own secret instead).

3. **Secrets**: Edge Functions → **Secrets** → add:
   - `RESEND_API_KEY`: the key from step 1
   - `ADMIN_EMAIL`: where the alerts go, e.g. `seva.app108@gmail.com`
   - `WEBHOOK_SECRET`: any long random string (e.g. from a password manager)

4. **Webhook**: in the left sidebar, **Integrations** → **Database Webhooks**
   (if it asks, click **Enable webhooks** first) → **Create a new hook**:
   - Name: anything, e.g. `charity_application_email`
   - Table: `charity_access_requests`, Events: tick **Insert** only
   - Type of webhook: **Supabase Edge Functions** → `notify-charity-application`, method **POST**
   - HTTP Headers: **Add a new header** → name `x-webhook-secret`,
     value = the same `WEBHOOK_SECRET` string from step 3.
     (Supabase may also offer **Add secret key**; that's optional here.)

5. **Test**: sign up a new charity account in the app. The email should
   arrive within a minute. If not: Edge Functions → `notify-charity-application`
   → **Logs**.

### Approving

- Who's waiting: Table Editor → **`pending_charity_applications`**.
- Approve: Table Editor → **`charity_access_requests`** → change `status` from
  `pending` to `approved` (or `rejected`) → Save. The account becomes a
  coordinator immediately; next time they open the app they're taken to
  charity setup.
- The SQL route still works too:
  `select admin_approve_charity_access('<request_id>');`
