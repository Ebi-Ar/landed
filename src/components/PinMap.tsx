import { useEffect, useRef, useState } from 'react'
import { AttributionControl, Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import { blank, loadPositron, readScheme, tint, useScheme } from './basemap'

/**
 * A small map for a seller to place their pin: tap the map, or drag the pin.
 * On a phone it takes two fingers to move the map, so the page still scrolls.
 */
export default function PinMap({ lat, lng, onPick }: { lat: number | null; lng: number | null; onPick: (lat: number, lng: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [failed, setFailed] = useState(false)
  const scheme = useScheme()
  const marker = useRef<Marker | null>(null)
  const pick = useRef(onPick)
  pick.current = onPick
  const has = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)

  useEffect(() => {
    let m: MapLibreMap
    try {
      m = new MapLibreMap({
        container: box.current!,
        style: blank(readScheme()),
        center: has ? [lng!, lat!] : [-64.75, 46.15],
        zoom: has ? 13 : 7,
        minZoom: 5,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        cooperativeGestures: true,
      })
    } catch {
      setFailed(true)
      return
    }
    m.touchZoomRotate.disableRotation()
    m.keyboard.disableRotation()
    m.addControl(new NavigationControl({ showCompass: false }), 'top-left')
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    const round = (n: number) => Math.round(n * 1e5) / 1e5
    m.on('click', (e) => pick.current(round(e.lngLat.lat), round(e.lngLat.lng)))
    // Opened in a sheet that slides in: fit the map to its box once it has one.
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(box.current!)
    setMap(m)
    return () => {
      ro.disconnect()
      marker.current = null
      m.remove()
      setMap(null)
    }
    // Created once; the pin follows the value below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!map) return
    let current = true
    loadPositron()
      .then((base) => {
        if (!current) return
        map.setStyle(tint(base, scheme), { diff: map.isStyleLoaded() === true })
        // MapLibre opens the map credits until the first drag; start them folded into the ⓘ.
        map.once('idle', () => map.getContainer().querySelector('.maplibregl-compact')?.classList.remove('maplibregl-compact-show'))
      })
      .catch(() => current && map.setStyle(blank(scheme)))
    return () => {
      current = false
    }
  }, [map, scheme])

  // The pin: placed, moved, or taken away with the value. A new spot far off screen pans to it.
  useEffect(() => {
    if (!map) return
    if (!has) {
      marker.current?.remove()
      marker.current = null
      return
    }
    if (!marker.current) {
      const el = document.createElement('div')
      el.className = 'landed-drop'
      el.setAttribute('role', 'img')
      el.setAttribute('aria-label', 'Your pin')
      el.innerHTML =
        '<svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s-7-6.6-7-12.2A7 7 0 0 1 19 9.8C19 15.4 12 22 12 22z" fill="var(--tide)" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9.8" r="2.6" fill="#fff"/></svg>'
      const m = new Marker({ element: el, anchor: 'bottom', draggable: true }).setLngLat([lng!, lat!]).addTo(map)
      m.on('dragend', () => {
        const p = m.getLngLat()
        pick.current(Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5)
      })
      marker.current = m
    } else {
      marker.current.setLngLat([lng!, lat!])
    }
    if (!map.getBounds().contains([lng!, lat!]) || map.getZoom() < 10) map.easeTo({ center: [lng!, lat!], zoom: Math.max(map.getZoom(), 13) })
  }, [map, has, lat, lng])

  if (failed)
    return <p className="small m-0 rounded-xl border border-line bg-surface-2 p-3">This device can’t show the map. Use “Use where I am now” or type the coordinates.</p>

  return (
    <div className="relative h-56 w-full overflow-hidden rounded-xl border border-line">
      <div className="absolute inset-0">
        <div ref={box} className="h-full w-full" />
      </div>
      {!has && (
        <p className="pointer-events-none absolute inset-x-0 top-3 z-10 mx-auto w-fit rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-semibold text-ink shadow-sm">
          Tap the map to drop your pin
        </p>
      )}
    </div>
  )
}
