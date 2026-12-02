import type { Product, ProductSeason } from './types'

/** Today's month-day in Moncton, e.g. '12-02'. */
export function todayMD(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Moncton', month: '2-digit', day: '2-digit' }).formatToParts(now)
  return `${parts.find((p) => p.type === 'month')!.value}-${parts.find((p) => p.type === 'day')!.value}`
}

const within = (md: string, opens: string, closes: string) => (opens <= closes ? md >= opens && md <= closes : md >= opens || md <= closes)

/** '08-10' -> 'Aug 10' */
export function mdText(md: string): string {
  const [m, d] = md.split('-').map(Number)
  return new Date(Date.UTC(2000, m - 1, d)).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** The fishing areas a food's season depends on (lobster), with their windows. */
export function seasonAreas(slug: string, seasons: ProductSeason[]) {
  const by = new Map<string, { area: string; name: string; windows: string[] }>()
  for (const s of seasons) {
    if (s.product_id !== slug || !s.area) continue
    const a = by.get(s.area) ?? { area: s.area, name: s.area_name ?? s.area, windows: [] }
    a.windows.push(`${mdText(s.opens)} to ${mdText(s.closes)}`)
    by.set(s.area, a)
  }
  return [...by.values()]
}

/**
 * The same rule the server uses for the "In season" check: area windows when
 * the season depends on the area, province-wide windows, or the product's months.
 */
export function seasonState(p: Product, area: string | null | undefined, seasons: ProductSeason[], md = todayMD()): { ok: boolean; text: string } {
  const own = seasons.filter((s) => s.product_id === p.slug)
  if (!own.length) {
    const month = Number(md.slice(0, 2))
    return p.season_months.includes(month) ? { ok: true, text: 'In season' } : { ok: false, text: 'Out of season' }
  }
  const byArea = own.some((s) => s.area)
  if (byArea && !own.some((s) => s.area === area)) return { ok: false, text: 'Fishing area not on file' }
  const windows = own.filter((s) => (byArea ? s.area === area : !s.area))
  const open = windows.find((w) => within(md, w.opens, w.closes))
  if (open) return { ok: true, text: `In season to ${mdText(open.closes)}` }
  const next = windows.map((w) => w.opens).sort((a, b) => ((a > md ? a : '9' + a) < (b > md ? b : '9' + b) ? -1 : 1))[0]
  return { ok: false, text: next ? `Opens ${mdText(next)}` : 'Out of season' }
}
