import { useEffect } from 'react'

const SITE = 'Landed'
const HOME = 'Landed: local food from New Brunswick fishers and farmers'

/** Sets the browser tab title for a screen, e.g. "Shop · Landed". */
export function useTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : HOME
  }, [title])
}
