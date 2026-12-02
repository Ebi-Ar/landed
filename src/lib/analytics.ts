import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { LIVE_HOSTS } from './site'
import { supabase } from './supabase'

/** Only the live site counts: not previews, local runs or automated browsers. */
const counting = () => import.meta.env.PROD && LIVE_HOSTS.includes(window.location.host) && !navigator.webdriver

/**
 * Counts one page view per route change for Admin → Traction. No cookies and
 * nothing stored in the browser: the server makes a daily-changing visitor code
 * and never keeps the network address (see supabase/migrations/*_visit_stats.sql).
 */
export function usePageViews() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (!counting()) return
    let referrer: string | null = null
    let source: string | null = null
    if (first.current) {
      first.current = false
      try {
        if (document.referrer && new URL(document.referrer).host !== window.location.host) referrer = document.referrer
      } catch {
        // not a usable address
      }
      const q = new URLSearchParams(window.location.search)
      source = q.get('utm_source') || q.get('ref')
    }
    // The query only runs once it's awaited; failures don't matter here.
    supabase.rpc('track_view', { p_path: pathname, p_referrer: referrer, p_source: source }).then(
      () => undefined,
      () => undefined,
    )
  }, [pathname])
}
