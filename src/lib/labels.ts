import { SITE } from './site'

/** Label codes: LR- plus 6 characters. */
export const CODE_RE = /^LR-[A-Z0-9]{6}$/

/** Sellers print their own labels on Letter or A4 sticker paper, in two sizes (the server knows the same numbers). */
export type LabelSize = 'small' | 'large'
export const LABEL_SIZES: Record<LabelSize, { name: string; perPage: number; sticker: string; qr: string; use: string }> = {
  small: { name: 'Small', perPage: 20, sticker: 'about 5 × 5 cm', qr: 'about 3 cm', use: 'Jars, bags, cartons' },
  large: { name: 'Large', perPage: 6, sticker: 'about 9 × 8.5 cm', qr: 'about 6 cm', use: 'Crates, boxes, coolers' },
}
/** At most this many blank labels per seller, and 1 to 5 pages at a time. */
export const MAX_BLANK_LABELS = 300
export const MAX_PAGES = 5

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
