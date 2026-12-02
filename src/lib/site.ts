/** Company details shown on public pages. Change them here and every page follows. */
export const SITE = {
  name: 'Landed',
  tagline: 'Local food, straight from the boat and the field.',
  region: 'New Brunswick, Canada',
  year: 2026,
  /** Shown as "Last updated" on the privacy policy and terms. */
  legalUpdated: 'December 2, 2026',
}

/** Link to the contact form with a topic picked (messages go to Admin → Messages). */
export const contactHref = (topic?: 'selling' | 'order' | 'partnership' | 'privacy' | 'other') => `/contact${topic ? `?topic=${topic}` : ''}`
