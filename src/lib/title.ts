import { useEffect } from 'react'

const SITE = 'Local Root'
const HOME = 'Local Root: local food from New Brunswick fishers and farmers'

/** Sets the browser tab title for a screen, e.g. "Shop · Local Root". */
export function useTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : HOME
  }, [title])
}
