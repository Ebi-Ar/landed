/**
 * Two looks for the whole site:
 *  - "calm": white rounded cards on light grey, one deep green, pill buttons (the default)
 *  - "classic": the original look, kept in the code so we can go back to it
 *
 * To go back to the classic look: in Vercel, set the environment variable
 * VITE_DESIGN to "classic" and redeploy. Remove it (or set "calm") to come back.
 */
export type Design = 'calm' | 'classic'

export const DESIGN: Design = import.meta.env.VITE_DESIGN === 'classic' ? 'classic' : 'calm'
export const isCalm = DESIGN === 'calm'

/** Marks <html> so the stylesheet knows which look to draw. Call before the first render. */
export function applyDesign() {
  document.documentElement.dataset.design = DESIGN
  if (isCalm) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#eef1ee')
  try {
    localStorage.removeItem('lr.design') // left by the old preview switch
  } catch {
    /* private mode */
  }
}
