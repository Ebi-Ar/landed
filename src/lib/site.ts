/** Company details shown on public pages. Change them here and every page follows. */
export const SITE = {
  name: 'Landed',
  tagline: 'Local food, straight from the boat and the field.',
  region: 'New Brunswick, Canada',
  contactEmail: 'earefi@unb.ca',
  year: 2026,
  /** Shown as "Last updated" on the privacy policy and terms. */
  legalUpdated: 'December 2, 2026',
}

export const mailto = (subject?: string) => `mailto:${SITE.contactEmail}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`
