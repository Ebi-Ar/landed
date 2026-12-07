/**
 * Two looks for the whole site:
 *  - "calm": white rounded cards on light grey, one deep green, pill buttons (the default)
 *  - "classic": the original look, kept so we can switch back
 *
 * The site's look comes from VITE_DESIGN (set it to "classic" in Vercel and redeploy
 * to switch everyone back). Anyone can preview the other look by adding
 * ?design=classic or ?design=calm to any address; that choice is remembered on
 * that browser until they pick the other one.
 */
export type Design = 'calm' | 'classic'

const KEY = 'lr.design'
const isDesign = (v: unknown): v is Design => v === 'calm' || v === 'classic'

function pick(): Design {
  try {
    const asked = new URLSearchParams(window.location.search).get('design')
    if (isDesign(asked)) {
      localStorage.setItem(KEY, asked)
      return asked
    }
    const saved = localStorage.getItem(KEY)
    if (isDesign(saved)) return saved
  } catch {
    /* private mode: fall back to the site's look */
  }
  return import.meta.env.VITE_DESIGN === 'classic' ? 'classic' : 'calm'
}

export const DESIGN: Design = pick()
export const isCalm = DESIGN === 'calm'

/** Marks <html> so the stylesheet knows which look to draw. Call before the first render. */
export function applyDesign() {
  document.documentElement.dataset.design = DESIGN
  if (isCalm) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#eef1ee')
}
