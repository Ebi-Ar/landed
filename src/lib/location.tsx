import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { TOWNS, distanceKm, type LatLng } from './geo'

interface BuyerLocation {
  /** 'gps' when the phone shared its location, otherwise a town id. */
  source: string
  label: string
  /** Where distances are measured from: the shared location, or the picked town. */
  point: LatLng
  /** Where the person really is, only once they shared it. The map's "You" dot goes here, never on a guessed town. */
  you: LatLng | null
  locating: boolean
  error: string | null
  setTown: (id: string) => void
  useMyLocation: () => void
  distanceTo: (p: LatLng) => number
}

const Ctx = createContext<BuyerLocation | null>(null)
const KEY = 'landed.town'
const DEFAULT_TOWN = 'moncton'

/** The saved choice: a town id, 'gps', or null on a first visit. */
function saved() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function save(v: string) {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* private mode */
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState(() => saved() || DEFAULT_TOWN)
  const [gps, setGps] = useState<LatLng | null>(null)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setTown = useCallback((id: string) => {
    setSource(id)
    setError(null)
    save(id)
  }, [])

  /** Ask the browser where we are. Quietly: no message if it fails (used when resuming a saved choice). */
  const locate = useCallback((quiet: boolean) => {
    if (!('geolocation' in navigator)) {
      if (!quiet) setError('Location isn’t available on this device. Pick a town instead.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setSource('gps')
        setLocating(false)
        setError(null)
        save('gps')
      },
      () => {
        setLocating(false)
        if (quiet) {
          // The saved "My location" no longer works: measure from the default town until they ask again.
          setSource((s) => (s === 'gps' ? DEFAULT_TOWN : s))
        } else {
          setError('Location wasn’t shared. Pick a town instead.')
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }, [])

  const useMyLocation = useCallback(() => locate(false), [locate])

  // Picked "My location" before, or never picked anything, and the browser already allows it:
  // find them again without asking. A picked town stays picked.
  useEffect(() => {
    const was = saved()
    if (was && was !== 'gps') return
    const perms = navigator.permissions
    if (!perms?.query) return
    let live = true
    perms
      .query({ name: 'geolocation' })
      .then((p) => {
        if (live && p.state === 'granted') locate(true)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [locate])

  const value = useMemo<BuyerLocation>(() => {
    const shared = source === 'gps' && gps ? gps : null
    const town = TOWNS.find((t) => t.id === source) ?? TOWNS.find((t) => t.id === DEFAULT_TOWN) ?? TOWNS[0]
    const point = shared ?? town
    return {
      source: shared ? 'gps' : town.id,
      label: shared ? 'your location' : town.name,
      point,
      you: shared,
      locating,
      error,
      setTown,
      useMyLocation,
      distanceTo: (p) => distanceKm(point, p),
    }
  }, [source, gps, locating, error, setTown, useMyLocation])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useBuyerLocation() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useBuyerLocation outside LocationProvider')
  return v
}
