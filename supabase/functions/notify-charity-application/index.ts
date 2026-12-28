// Emails the SEVA team when someone applies to be a charity coordinator.
//
// Called by a Supabase Database Webhook on INSERT into
// public.charity_access_requests (set up in the dashboard; see
// supabase/functions/README.md). Sends through Resend (resend.com).
//
// Secrets (Dashboard -> Edge Functions -> Secrets):
//   RESEND_API_KEY   from resend.com -> API Keys
//   ADMIN_EMAIL      where to send it, e.g. seva.app108@gmail.com
//   WEBHOOK_SECRET   any long random string; the webhook sends it in the
//                    x-webhook-secret header so nobody else can trigger emails
//   EMAIL_FROM       optional; defaults to Resend's test sender, which can
//                    only email the address you signed up to Resend with

type ApplicationRow = {
  id: string;
  user_id: string;
  requested_org_name: string | null;
  contact_email: string | null;
  status: string;
  created_at: string;
};

type WebhookPayload = {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: ApplicationRow | null;
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('Unauthorised', { status: 401 });
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const to = Deno.env.get('ADMIN_EMAIL');
  const from = Deno.env.get('EMAIL_FROM') ?? 'SEVA <onboarding@resend.dev>';
  if (!apiKey || !to) return new Response('Email is not configured', { status: 500 });

  const payload = (await req.json()) as WebhookPayload;
  const r = payload.record;
  if (payload.type !== 'INSERT' || payload.table !== 'charity_access_requests' || !r || r.status !== 'pending') {
    return new Response('Ignored', { status: 200 });
  }

  const org = r.requested_org_name?.trim() || '(no organisation name)';
  const email = r.contact_email?.trim() || '(no email)';
  const applied = new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Europe/London' });

  const text = [
    'Someone has applied to be a charity coordinator on SEVA.',
    '',
    `Organisation: ${org}`,
    `Email: ${email}`,
    `Applied: ${applied}`,
    `Request ID: ${r.id}`,
    '',
    'To approve: Supabase -> Table Editor -> charity_access_requests, find this row',
    'and change status from pending to approved (or rejected).',
    'Everyone waiting is listed in the pending_charity_applications view.',
  ].join('\n');

  const html = `
    <p>Someone has applied to be a charity coordinator on SEVA.</p>
    <table cellpadding="4">
      <tr><td><b>Organisation</b></td><td>${escapeHtml(org)}</td></tr>
      <tr><td><b>Email</b></td><td>${escapeHtml(email)}</td></tr>
      <tr><td><b>Applied</b></td><td>${escapeHtml(applied)}</td></tr>
      <tr><td><b>Request ID</b></td><td>${escapeHtml(r.id)}</td></tr>
    </table>
    <p><b>To approve:</b> Supabase &rarr; Table Editor &rarr; <code>charity_access_requests</code>,
    find this row and change <code>status</code> from <code>pending</code> to <code>approved</code>
    (or <code>rejected</code>).<br/>Everyone waiting is listed in the
    <code>pending_charity_applications</code> view.</p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: `New charity application: ${org}`, text, html }),
  });

  if (!res.ok) {
    console.error('Resend error', res.status, await res.text());
    return new Response('Email failed', { status: 502 });
  }
  return new Response('Sent', { status: 200 });
});
