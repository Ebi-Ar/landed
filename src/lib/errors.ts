import { LIVE_HOSTS } from './site'

/**
 * Error reports for Admin → Errors. The live site sends a short report when a
 * screen crashes, a script error goes unhandled, or a server function answers
 * with an error nobody expected (see supabase/migrations/*_error_reports.sql).
 *
 * Plain fetch, no database client, so the small label page can use it too.
 * A report must never break the page, so every step here swallows its own errors.
 */

type Kind = 'crash' | 'error' | 'promise' | 'server'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '')
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined
/** The site version (short commit), so a report shows whether it came from an old copy. */
const RELEASE = import.meta.env.VITE_RELEASE as string | undefined

let token: string | null = null
const sent = new Set<string>()

/** The signed-in person's access token, so a report says whose account hit it. */
export function setErrorReportToken(t: string | null) {
  token = t
}

/** Only the live site reports: not previews, local runs or automated browsers. VITE_REPORT_ERRORS=true turns it on anywhere. */
function reporting() {
  if (!url || !key) return false
  if (import.meta.env.VITE_REPORT_ERRORS === 'true') return true
  return import.meta.env.PROD && LIVE_HOSTS.includes(window.location.host) && !navigator.webdriver
}

export function describe(e: unknown): string {
  if (!e) return ''
  if (typeof e === 'string') return e
  if (e instanceof Error) return e.name && e.name !== 'Error' ? `${e.name}: ${e.message}` : e.message
  const m = (e as { message?: unknown }).message
  if (typeof m === 'string') return m
  try {
    return JSON.stringify(e).slice(0, 300)
  } catch {
    return String(e)
  }
}

/** Weak signal, not a bug: the request never reached anyone. */
const OFFLINE = /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|Network request failed|The network connection was lost\.?)$/i
const NOT_OURS = /ResizeObserver loop|^Script error\.?$|extension:\/\/|^AbortError/i

export function reportError(kind: Kind, error: unknown, extraStack?: string) {
  try {
    if (!reporting()) return
    const message = describe(error).slice(0, 500)
    if (!message.trim() || OFFLINE.test(message) || NOT_OURS.test(message)) return
    const stack = [error instanceof Error ? error.stack : '', extraStack].filter(Boolean).join('\n').slice(0, 2000)
    if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(stack)) return
    // Each problem once per page load, and at most 20 in all.
    const id = `${kind}|${message}`
    if (sent.has(id) || sent.size >= 20) return
    sent.add(id)
    const body = JSON.stringify({ p_kind: kind, p_message: message, p_stack: stack || null, p_path: window.location.pathname, p_release: RELEASE ?? null })
    const send = (withToken: boolean) => {
      const headers: Record<string, string> = { apikey: key!, 'content-type': 'application/json' }
      // New-style publishable keys go in `apikey` only; legacy anon JWTs also as a bearer token.
      if (withToken && token) headers.authorization = `Bearer ${token}`
      else if (!key!.startsWith('sb_')) headers.authorization = `Bearer ${key}`
      return fetch(`${url}/rest/v1/rpc/report_error`, { method: 'POST', headers, body, keepalive: true })
    }
    // An expired sign-in shouldn't lose the report: try again without it.
    send(true)
      .then((r) => (r.status === 401 && token ? send(false) : r))
      .catch(() => undefined)
  } catch {
    // reporting must never break the page
  }
}

/** Database errors that mean a bug or an outage, not something the person typed. */
const SERVER_BUG = /^(42|PGRST2|XX|53|54|57|58)/

/** Reports a Supabase error when its code says something is broken on our side (missing function, permission, timeout…). */
export function reportServerError(e: unknown) {
  const code = (e as { code?: unknown } | null)?.code
  if (typeof code !== 'string' || !SERVER_BUG.test(code)) return
  const message = describe(e)
  // Server functions use 42501 for plain answers too ("Your seller account is
  // waiting for approval"); only the database's own "permission denied" is a bug.
  if (code === '42501' && !/^permission denied/i.test(message)) return
  reportError('server', `[${code}] ${message}`)
}

/**
 * After a new version goes live, a tab that was already open can ask for files
 * that no longer exist. Reload once to pick up the new version instead of
 * showing an error. Returns true when it reloads.
 */
export function isNewVersionError(e: unknown) {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(describe(e))
}

export function reloadForNewVersion(e: unknown) {
  if (!isNewVersionError(e)) return false
  try {
    const last = Number(sessionStorage.getItem('lr-new-version-reload') || 0)
    if (Date.now() - last < 30_000) return false // already tried: let it show (and be reported)
    sessionStorage.setItem('lr-new-version-reload', String(Date.now()))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

/** Listens for errors nothing else caught. Call once, before the app renders. */
export function installErrorReporting() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewVersion((e as Event & { payload?: unknown }).payload)) e.preventDefault()
  })
  window.addEventListener('error', (e) => {
    // A broken <img> or <script> also fires here, without a message.
    if (!e.error && !e.message) return
    reportError('error', e.error ?? e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (!reloadForNewVersion(e.reason)) reportError('promise', e.reason)
  })
}
