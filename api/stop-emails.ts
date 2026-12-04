/**
 * One-click unsubscribe for the daily email to followers:
 *   POST /api/stop-emails?t=<token>  (mail apps' own "Unsubscribe" button, RFC 8058)
 *   GET  /api/stop-emails?t=<token>  (anyone who opens it) → the /stop-emails page
 *
 * Every follower email carries this address in its List-Unsubscribe header.
 * The POST turns that buyer's follower emails off with follow_emails_by_link,
 * the same server function the "Stop these emails" page uses. The token is the
 * buyer's own 64-character stop code, so nothing else is needed to sign in.
 */
export const config = { runtime: 'edge' }

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const token = (url.searchParams.get('t') ?? '').trim().toLowerCase().slice(0, 64)

  if (req.method === 'GET' || req.method === 'HEAD') {
    return Response.redirect(`${url.origin}/stop-emails?t=${encodeURIComponent(token)}`, 303)
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'GET, POST' } })
  if (!/^[0-9a-f]{64}$/.test(token)) return text('This link doesn’t work.', 400)

  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!base || !key) return text('Local Root can’t stop emails from here yet. Use the link in the email.', 503)

  // New-style secret keys go in `apikey` only; legacy service_role JWTs also as a bearer token.
  const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' }
  if (!key.startsWith('sb_')) headers.authorization = `Bearer ${key}`

  try {
    const r = await fetch(base.replace(/\/$/, '') + '/rest/v1/rpc/follow_emails_by_link', {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_token: token, p_on: false }),
    })
    if (!r.ok) return text('Couldn’t stop the emails. Try the link in the email.', 502)
    const out = (await r.json()) as { ok?: boolean }
    return out.ok ? text('Done. You won’t get these emails any more.') : text('This link doesn’t work any more.', 404)
  } catch {
    return text('Couldn’t reach Local Root. Try again in a moment.', 502)
  }
}
