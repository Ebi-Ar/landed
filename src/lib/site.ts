/** Company details shown on public pages. Change them here and every page follows. */
export const SITE = {
  name: 'Local Root',
  tagline: 'Local food, straight from the boat and the field.',
  region: 'New Brunswick, Canada',
  year: 2026,
  /** Shown as "Last updated" on the privacy policy and terms. */
  legalUpdated: 'December 2, 2026',
  /** The live address. QR labels and emails link here. */
  url: 'https://localroot.ca',
}

/** The live site's addresses. Visits are only counted here, not on previews or local runs. Add the new domain when there is one. */
export const LIVE_HOSTS = ['localroot.ca', 'www.localroot.ca', 'landed-nb.vercel.app']

/** Link to the contact form with a topic picked (messages go to Admin → Messages). */
export const contactHref = (topic?: 'selling' | 'order' | 'partnership' | 'privacy' | 'other') => `/contact${topic ? `?topic=${topic}` : ''}`
