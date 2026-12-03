/**
 * Received email: POST /api/inbound-email (a Resend webhook, event "email.received").
 *
 * Resend receives mail sent to Local Root's address and calls this for each
 * email, with the email's id and no body. This function reads the whole email
 * back from Resend with the saved API key (so a made-up call can't add
 * anything), keeps the new text without the quoted earlier messages, and saves
 * it with receive_email(), which puts it in Admin → Messages and tells the team.
 *
 * Answers: 2xx when the email is saved, already saved or deliberately skipped;
 * 5xx when Resend or the database can't be reached, so Resend tries again later.
 */
export const config = { runtime: 'edge' }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

const ID_RE = /^[0-9A-Za-z-]{8,64}$/

/** "Jane Doe" <jane@x.ca>, Jane <jane@x.ca> or jane@x.ca → name and address. */
export function parseAddress(raw: string | null | undefined): { name: string | null; email: string | null } {
  const s = (raw ?? '').trim()
  const angled = s.match(/^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/)
  if (angled) {
    const name = angled[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"').trim()
    return { name: name || null, email: angled[2].toLowerCase() }
  }
  const bare = s.match(/^[^<>\s]+@[^<>\s]+$/)
  return { name: null, email: bare ? s.toLowerCase() : null }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }

/** Rough plain text from an HTML email, for emails sent without a text part. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*$/i, '') // a quoted earlier message, and everything after it
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// Where a reply's quoted earlier message starts, in the common mail apps.
const QUOTE_STARTS = [
  /^On [^\n]{2,300}(\n[^\n]{0,200})?wrote:[ \t]*$/m, // Gmail, Apple Mail ("On Wed, Dec 2 … Local Root <hello@…> wrote:")
  /^Le [^\n]{2,300}(\n[^\n]{0,200})?a écrit ?:[ \t]*$/m, // the same in French
  /^-{2,}\s*(Original Message|Message d'origine)\s*-{2,}/im, // Outlook, older
  /^_{10,}[ \t]*$/m, // Outlook's line before "From: …"
  /^From: [^\n]+\n(Sent|Date|Envoyé|De): /m, // Outlook, newer
  /^>/m, // plain quoted lines
]

/** The new part of a reply: everything before the quoted earlier message. */
export function newText(text: string): string {
  const t = text.replace(/\r\n?/g, '\n').trim()
  let cut = t.length
  for (const re of QUOTE_STARTS) {
    const m = re.exec(t)
    if (m && m.index < cut) cut = m.index
  }
  const kept = t.slice(0, cut).trim()
  return kept || t
}

const KEEP_HEADERS = ['auto-submitted', 'precedence', 'x-autoreply', 'x-autorespond', 'list-id']

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'GET') return json({ ok: true })
  if (req.method !== 'POST') return json({ ok: false }, 405)

  const base = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!base || !key) return json({ ok: false, error: 'Not set up' }, 503)
  // New-style secret keys go in `apikey` only; legacy service_role JWTs also as a bearer token.
  const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' }
  if (!key.startsWith('sb_')) headers.authorization = `Bearer ${key}`
  const rpc = (name: string, body: unknown) => fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })

  let event: { type?: string; data?: { email_id?: string } }
  try {
    event = await req.json()
  } catch {
    return json({ ok: false, error: 'Not JSON' }, 400)
  }
  if (event?.type !== 'email.received') return json({ ok: true, skipped: 'not an email.received event' })
  const id = String(event.data?.email_id ?? '')
  if (!ID_RE.test(id)) return json({ ok: false, error: 'No email id' }, 400)

  try {
    const k = await rpc('inbound_email_key', {})
    if (!k.ok) return json({ ok: false, error: 'Database unavailable' }, 502)
    const resendKey = (await k.json()) as string | null
    if (!resendKey) return json({ ok: false, error: 'No Resend key saved in Admin → Email' }, 503)

    const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}?html_format=cid`, {
      headers: { authorization: `Bearer ${resendKey}` },
    })
    if (r.status === 404) return json({ ok: true, skipped: 'no such email' })
    if (!r.ok) {
      const detail = (await r.text()).slice(0, 200)
      const why =
        r.status === 401 || r.status === 403
          ? `Resend said no (${r.status}). The saved key may have “Sending access” only; replies need a “Full access” key. ${detail}`
          : `Resend answered ${r.status}. ${detail}`
      await rpc('note_inbound_problem', { p_detail: why }).catch(() => null)
      return json({ ok: false, error: 'Couldn’t read the email from Resend', resend_status: r.status }, 502)
    }

    const email = (await r.json()) as {
      from?: string
      subject?: string | null
      text?: string | null
      html?: string | null
      message_id?: string | null
      headers?: Record<string, unknown> | null
      authentication?: Record<string, unknown> | null
    }
    const h = Object.fromEntries(Object.entries(email.headers ?? {}).map(([k2, v]) => [k2.toLowerCase(), v]))
    const sender = parseAddress(typeof h.from === 'string' ? h.from : email.from)
    if (!sender.email) Object.assign(sender, parseAddress(email.from))
    const body = email.text?.trim() ? email.text : email.html ? htmlToText(email.html) : ''

    const saved = await rpc('receive_email', {
      p_email: {
        id,
        from_email: sender.email,
        from_name: sender.name,
        subject: email.subject ?? null,
        text: newText(body ?? '').slice(0, 8000),
        message_id: email.message_id ?? null,
        headers: Object.fromEntries(KEEP_HEADERS.filter((n) => n in h).map((n) => [n, String(h[n]).slice(0, 200)])),
        authentication: email.authentication ?? null,
      },
    })
    if (!saved.ok) return json({ ok: false, error: 'Couldn’t save the email' }, 502)
    return json({ ok: true, ...((await saved.json()) as object) })
  } catch {
    return json({ ok: false, error: 'Couldn’t reach Resend or the database' }, 502)
  }
}
