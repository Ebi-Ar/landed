import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import { blank, loadPositron, readScheme, tint, useScheme } from './basemap'
import { productGlyph } from './ProductIcon'
import { isCalm } from '@/lib/design'
import { pinColor } from '@/lib/format'
import type { LatLng } from '@/lib/geo'
import type { PinKind } from '@/lib/types'

export interface MapPin {
  id: string
  kind: PinKind
  lat: number
  lng: number
  open: boolean
  label: string
  /** Calm look: the product icon to draw (products.icon); falls back to the place's icon. */
  icon?: string
}

/* ------------------------------------------------------------------ pins */
// Lucide paths for the pin icons (anchor, barn, map-pin, store).
const ICON: Record<PinKind, string> = {
  wharf: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13"/><path d="M5 13a7 7 0 0 0 14 0"/><path d="M8 10h8"/>',
  farm: '<path d="M3 21V10l9-6 9 6v11z"/><path d="M9 21v-6h6v6"/>',
  pickup: '<path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  market: '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6z"/><path d="M10 20v-5h4v5"/>',
}

/** Calm look: a white pin with the food's icon and a little tail; a green ring means the seller is there now; the chosen pin turns green. */
function calmPinFace(p: MapPin, selected: boolean) {
  const size = selected ? 50 : 44
  const bg = selected ? 'var(--kelp)' : '#ffffff'
  const ring = selected ? '#ffffff' : p.open ? 'var(--kelp)' : '#ffffff'
  const stroke = selected ? '#ffffff' : '#13211c'
  const glyph = (p.icon && productGlyph(p.icon)) || ICON[p.kind]
  const icon = selected ? 25 : 22
  return `<div style="position:relative;width:${size}px;height:${size}px">
    ${selected ? `<span style="position:absolute;inset:-12px;border-radius:50%;background:color-mix(in srgb, var(--kelp) 24%, transparent)"></span>` : ''}
    <span style="position:absolute;left:50%;bottom:-7px;width:12px;height:12px;margin-left:-6px;transform:rotate(45deg);background:${selected ? 'var(--kelp)' : ring};border-radius:2px;box-shadow:2px 2px 4px -1px rgba(19,33,28,.25)"></span>
    <span style="position:absolute;inset:0;border-radius:50%;display:grid;place-items:center;background:${bg};border:3px solid ${ring};box-sizing:border-box;box-shadow:0 6px 14px -4px rgba(19,33,28,.4)">
      <svg width="${icon}" height="${icon}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" color="${stroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg>
    </span>
  </div>`
}

/** Filled pin = the seller is there now; outlined = not there now. */
function pinFace(p: MapPin, selected: boolean) {
  if (isCalm) return calmPinFace(p, selected)
  const c = pinColor(p.kind)
  const size = 40
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;display:grid;place-items:center;
    background:${p.open ? c : 'var(--surface)'};border:3.5px solid ${c};box-sizing:border-box;
    box-shadow:${selected ? `0 0 0 8px color-mix(in srgb, ${c} 25%, transparent),` : ''}0 2px 6px rgba(15,42,51,.35)">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${p.open ? 'var(--surface)' : c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[p.kind]}</svg>
  </div>`
}

/** A click that isn't the end of a map drag that happened to start on the pin. */
function onTap(el: HTMLElement, fn: () => void) {
  let down: [number, number] | null = null
  el.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]))
  el.addEventListener('click', (e) => {
    const dragged = down && e.detail !== 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6
    down = null
    e.stopPropagation()
    if (!dragged) fn()
  })
}

/* ------------------------------------------------------------------ map */
export default function SellerMap({
  pins,
  you,
  selectedId,
  focusId,
  onSelect,
  callout,
  className = 'h-[min(62dvh,560px)]',
}: {
  pins: MapPin[]
  you: LatLng
  selectedId: string | null
  focusId?: string | null
  onSelect: (id: string) => void
  /** Calm look: a small card shown above the selected pin. */
  callout?: ReactNode
  /** Height of the map. */
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [failed, setFailed] = useState(false)
  const [bare, setBare] = useState(false)
  const scheme = useScheme()
  const markers = useRef(new Map<string, { marker: Marker; el: HTMLButtonElement }>())
  const latest = useRef({ pins, you, onSelect })
  latest.current = { pins, you, onSelect }

  // Create the map once. WebGL can be missing or blocked, so fail softly.
  useEffect(() => {
    let m: MapLibreMap
    try {
      m = new MapLibreMap({
        container: box.current!,
        style: blank(readScheme()),
        center: [-64.75, 46.15],
        zoom: 9,
        minZoom: 3,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
    } catch {
      setFailed(true)
      return
    }
    m.touchZoomRotate.disableRotation()
    m.keyboard.disableRotation()
    m.addControl(new NavigationControl({ showCompass: false }), isCalm ? 'top-right' : 'top-left')
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    setMap(m)
    const live = markers.current
    return () => {
      live.clear()
      m.remove()
      setMap(null)
    }
  }, [])

  // Basemap, recoloured for light or dark, and again when that changes.
  useEffect(() => {
    if (!map) return
    let current = true
    loadPositron()
      .then((base) => {
        if (!current) return
        // Diff only onto a finished style (a light/dark swap); otherwise MapLibre warns and rebuilds anyway.
        map.setStyle(tint(base, scheme), { diff: map.isStyleLoaded() === true })
        setBare(false)
        // MapLibre opens the compact credit until the first drag; start it folded into the ⓘ.
        map.once('idle', () => map.getContainer().querySelector('.maplibregl-compact')?.classList.remove('maplibregl-compact-show'))
      })
      .catch(() => {
        if (!current) return
        map.setStyle(blank(scheme))
        setBare(true)
      })
    return () => {
      current = false
    }
  }, [map, scheme])

  // Pins: update in place by id, so a selection change keeps keyboard focus.
  useEffect(() => {
    if (!map) return
    const live = markers.current
    const seen = new Set<string>()
    for (const p of pins) {
      seen.add(p.id)
      let m = live.get(p.id)
      if (!m) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'landed-pin'
        const id = p.id
        onTap(el, () => latest.current.onSelect(id))
        m = { el, marker: new Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(map) }
        live.set(p.id, m)
      } else {
        m.marker.setLngLat([p.lng, p.lat])
      }
      const selected = p.id === selectedId
      m.el.setAttribute('aria-label', p.label)
      m.el.title = p.label
      m.el.innerHTML = pinFace(p, selected)
      m.el.style.zIndex = selected ? '3' : p.open ? '2' : '1'
    }
    for (const [id, m] of live) {
      if (seen.has(id)) continue
      m.marker.remove()
      live.delete(id)
    }
  }, [map, pins, selectedId])

  // Calm look: the selected pin's card, drawn by React into a marker of its own.
  const [calloutEl] = useState(() => document.createElement('div'))
  const calloutAt = callout && selectedId ? pins.find((p) => p.id === selectedId) : undefined
  useEffect(() => {
    if (!map || !calloutAt) return
    calloutEl.className = 'lr-callout'
    const m = new Marker({ element: calloutEl, anchor: 'bottom', offset: [0, -40] }).setLngLat([calloutAt.lng, calloutAt.lat]).addTo(map)
    return () => {
      m.remove()
    }
  }, [map, calloutEl, calloutAt?.id, calloutAt?.lat, calloutAt?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  // "You": a dot with a soft halo and a label above it.
  useEffect(() => {
    if (!map) return
    const el = document.createElement('div')
    el.className = 'landed-you'
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', 'Your location')
    el.innerHTML = '<span class="landed-you-label" aria-hidden="true">You</span>'
    const m = new Marker({ element: el, anchor: 'center' }).setLngLat([you.lng, you.lat]).addTo(map)
    return () => {
      m.remove()
    }
  }, [map, you.lat, you.lng])

  // Frame the pins. Only refit when the set of pins changes, not on every refresh.
  const key = pins
    .map((p) => p.id)
    .sort()
    .join('|')
  const framed = useRef<MapLibreMap | null>(null) // the first frame jumps, later ones glide
  useEffect(() => {
    if (!map) return
    const { pins, you } = latest.current
    const animate = framed.current === map
    const focus = focusId ? pins.find((p) => p.id === focusId) : undefined
    if (focus) {
      map.easeTo({ center: [focus.lng, focus.lat], zoom: Math.max(map.getZoom(), 11), animate })
      framed.current = map
      return
    }
    if (!pins.length) return
    const b = new LngLatBounds()
    for (const p of pins) b.extend([p.lng, p.lat])
    // Include the buyer if they're reasonably close, so "You" shows on the map.
    const near = pins.some((p) => Math.abs(p.lat - you.lat) < 1.2 && Math.abs(p.lng - you.lng) < 1.6)
    if (near) b.extend([you.lng, you.lat])
    map.fitBounds(b, { padding: 36, maxZoom: 12, animate })
    framed.current = map
  }, [map, key, focusId])

  if (failed)
    return (
      <div className={`grid w-full place-items-center bg-surface-2 p-6 text-center text-[14px] text-muted ${className}`}>
        This device can’t show the map. Switch to the list to see everything for sale.
      </div>
    )

  return (
    <div className={`relative w-full ${className}`}>
      {/* MapLibre's stylesheet makes the map element position: relative, so it fills an absolute box
          (which gets a definite height even when the parent is only sized by flex). */}
      <div className="absolute inset-0">
        <div ref={box} className="h-full w-full" />
      </div>
      {calloutAt && callout ? createPortal(callout, calloutEl) : null}
      {bare && (
        <p className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-full border border-line bg-surface px-3 py-1 text-[12px] text-muted">
          Couldn’t load the map. Check your connection.
        </p>
      )}
    </div>
  )
}
