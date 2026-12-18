// Supabase "Send SMS" auth hook that sends sign-in codes through Notify.lk
// (a Sri Lankan SMS gateway). Only needed if you pick Notify.lk; Twilio,
// MessageBird and Vonage are built into Supabase and need no code.
//
// Set up (see README, "Phone number sign-in"):
//   supabase functions deploy send-sms-notifylk --no-verify-jwt
//   supabase secrets set NOTIFYLK_USER_ID=... NOTIFYLK_API_KEY=... NOTIFYLK_SENDER_ID=... SEND_SMS_HOOK_SECRET='v1,whsec_...'
// then in the dashboard: Authentication > Hooks > Send SMS hook > HTTPS, pointing at this function.
//
// Docs: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
//       https://developer.notify.lk/api-endpoints
// Deno loads this URL import at deploy time; the app's linter cannot resolve it.
// eslint-disable-next-line import/no-unresolved
import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';

type HookPayload = { user: { phone: string }; sms: { otp: string } };

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');

  const secret = Deno.env.get('SEND_SMS_HOOK_SECRET');
  const userId = Deno.env.get('NOTIFYLK_USER_ID');
  const apiKey = Deno.env.get('NOTIFYLK_API_KEY');
  const senderId = Deno.env.get('NOTIFYLK_SENDER_ID') ?? 'NotifyDEMO';
  if (!secret || !userId || !apiKey) return fail(500, 'SMS is not set up yet.');

  // Only Supabase Auth can call this: check its signature on the raw body.
  const raw = await req.text();
  let payload: HookPayload;
  try {
    payload = new Webhook(secret.replace('v1,whsec_', '')).verify(raw, Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return fail(401, 'Invalid signature');
  }

  // Notify.lk wants 94XXXXXXXXX: country code, no plus sign.
  const to = payload.user.phone.replace(/\D/g, '');
  const otp = payload.sms.otp;
  if (!/^94\d{9}$/.test(to)) return fail(400, 'Only Sri Lankan mobile numbers can get a code.');
  if (!/^\d{6}$/.test(otp)) return fail(400, 'Bad code');

  const body = new URLSearchParams({
    user_id: userId,
    api_key: apiKey,
    sender_id: senderId,
    to,
    message: `${otp} is your Lotus Link sign-in code. Never share it with anyone, even if they say they are from Lotus Link.`,
  });

  try {
    const res = await fetch('https://app.notify.lk/api/v1/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const out = await res.json().catch(() => null);
    if (!res.ok || out?.status !== 'success') {
      // Never log the code or the full number.
      console.error('Notify.lk refused the SMS', res.status, out?.status ?? '', String(out?.message ?? out?.data ?? '').slice(0, 200));
      return fail(502, 'Could not send the code. Please try again.');
    }
  } catch (e) {
    console.error('Notify.lk unreachable', e instanceof Error ? e.message : String(e));
    return fail(502, 'Could not send the code. Please try again.');
  }

  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
});
