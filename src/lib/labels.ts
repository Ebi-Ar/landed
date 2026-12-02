import { SITE } from './site'

/** Label codes: LR- plus 6 characters. */
export const CODE_RE = /^LR-[A-Z0-9]{6}$/

/** Sellers print their own labels: 20 to a Letter sheet, and at most 300 blank at a time (the server enforces both). */
export const LABELS_PER_SHEET = 20
export const MAX_BLANK_LABELS = 300

export function normalizeCode(input: string) {
  let s = input.trim().toUpperCase().replace(/\s+/g, '')
  // A scanned QR is a full URL: https://<domain>/l/LR-XXXXXX
  const m = /\/L\/(LR-[A-Z0-9]{6})/.exec(s)
  if (m) s = m[1]
  if (/^LR[A-Z0-9]{6}$/.test(s)) s = s.slice(0, 2) + '-' + s.slice(2)
  return s
}

/** The address printed in QR labels: always the live site, so a label printed anywhere works. */
export function publicBase() {
  const env = import.meta.env.VITE_PUBLIC_URL as string | undefined
  return (env || SITE.url).replace(/\/$/, '')
}

/** What a QR label points to: the public label page, nothing else. */
export const labelUrl = (code: string) => `${publicBase()}/l/${code}`

/** A random id kept on this phone, so the server can tell scans from different phones apart. */
export function deviceId() {
  const key = 'landed.device'
  try {
    const have = localStorage.getItem(key)
    if (have) return have
    const id = crypto.randomUUID()
    localStorage.setItem(key, id)
    return id
  } catch {
    return 'session-' + Math.random().toString(36).slice(2)
  }
}
