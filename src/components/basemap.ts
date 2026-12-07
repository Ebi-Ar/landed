import { useEffect, useState } from 'react'
import { setWorkerUrl, type MapOptions } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { isCalm } from '@/lib/design'

/** The Local Root basemap, shared by the buyers' map and the sellers' pin picker. */

// MapLibre works out its worker's address at runtime, which a bundler can't see,
// so hand it the file Vite ships.
setWorkerUrl(workerUrl)

export type StyleSpec = Exclude<MapOptions['style'], string | undefined>
type Layer = StyleSpec['layers'][number]
export type Scheme = 'light' | 'dark'

/* ------------------------------------------------------------------ basemap
   OpenFreeMap's Positron style (free, no key), recoloured to the Local Root tokens
   in index.css and stripped of anything a buyer doesn't need. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'

const PALETTE: Record<Scheme, Record<string, string>> = {
  light: {
    land: '#f1f4f1',
    residential: '#e9eeeb',
    park: '#e0ece3',
    wood: '#e2ece4',
    water: '#cde3ea',
    waterLine: '#b6d4dd',
    building: '#e5eae7',
    buildingLine: '#d9e0dd',
    road: '#ffffff',
    roadCasing: '#d6dfe1',
    roadMinor: '#e1e8e8',
    roadPath: '#e7ecec',
    roadSubtle: 'rgba(170, 190, 195, 0.55)',
    boundary: '#b4c4c8',
    label: '#0f2a33',
    labelMinor: '#5a7078',
    labelHalo: 'rgba(241, 244, 241, 0.92)',
    waterLabel: '#3b7b8f',
    roadLabel: '#71858b',
  },
  dark: {
    land: '#13272e',
    residential: '#162b32',
    park: '#15302a',
    wood: '#152e29',
    water: '#0a1c23',
    waterLine: '#0d2630',
    building: '#1a3038',
    buildingLine: '#21383f',
    road: '#2c444c',
    roadCasing: '#1c333a',
    roadMinor: '#223a42',
    roadPath: '#1e353c',
    roadSubtle: 'rgba(70, 98, 106, 0.6)',
    boundary: '#3c585f',
    label: '#e7f1f2',
    labelMinor: '#93aab0',
    labelHalo: 'rgba(19, 39, 46, 0.92)',
    waterLabel: '#5fb7d0',
    roadLabel: '#7f979e',
  },
}

/** The calm look's light map: plain soft land, light green parks, a blue sea and white roads. No patterns. */
const CALM_LIGHT: Record<string, string> = {
  land: '#eaefe6',
  residential: '#e4eae0',
  park: '#d5e6ca',
  wood: '#d8e7ce',
  water: '#b9dde6',
  waterLine: '#a2d0db',
  building: '#dfe6da',
  buildingLine: '#d2dacd',
  road: '#ffffff',
  roadCasing: '#d9e1d5',
  roadMinor: '#f8faf6',
  roadPath: '#eff3ec',
  roadSubtle: 'rgba(255, 255, 255, 0.85)',
  boundary: '#b4c2b0',
  label: '#13211c',
  labelMinor: '#4d5c55',
  labelHalo: 'rgba(234, 239, 230, 0.95)',
  waterLabel: '#2f6e7c',
  roadLabel: '#66756e',
}
const colours = (scheme: Scheme) => (isCalm && scheme === 'light' ? CALM_LIGHT : PALETTE[scheme])

const HIDE = /^(railway|aeroway|airport$|boundary_disputed$|highway-shield|road_shield|highway-name-path$)/

function paintFor(id: string, c: Record<string, string>): Record<string, unknown> | undefined {
  const text = (color: string, halo = 1.3) => ({ 'text-color': color, 'text-halo-color': c.labelHalo, 'text-halo-width': halo, 'text-halo-blur': 0.4 })
  switch (id) {
    case 'background':
      return { 'background-color': c.land }
    case 'park':
      return { 'fill-color': c.park }
    case 'water':
      return { 'fill-color': c.water }
    case 'landcover_ice_shelf':
    case 'landcover_glacier':
    case 'road_area_pier':
      return { 'fill-color': c.land }
    case 'road_pier':
      return { 'line-color': c.land }
    case 'landuse_residential':
      return { 'fill-color': c.residential }
    case 'landcover_wood':
      return { 'fill-color': c.wood }
    case 'waterway':
      return { 'line-color': c.waterLine }
    case 'building':
      return { 'fill-color': c.building, 'fill-outline-color': c.buildingLine }
    case 'highway_path':
      return { 'line-color': c.roadPath }
    case 'highway_minor':
      return { 'line-color': c.roadMinor }
    case 'highway_major_subtle':
    case 'highway_motorway_subtle':
      return { 'line-color': c.roadSubtle }
    case 'boundary_2':
    case 'boundary_3':
      return { 'line-color': c.boundary }
    case 'waterway_line_label':
    case 'water_name_point_label':
    case 'water_name_line_label':
      return text(c.waterLabel)
    case 'highway-name-minor':
    case 'highway-name-major':
      return text(c.roadLabel, 1.1)
    case 'label_other':
    case 'label_village':
      return text(c.labelMinor)
  }
  if (id.startsWith('label_')) return text(c.label, 1.5)
  if (id.includes('casing')) return { 'line-color': c.roadCasing }
  if (id.endsWith('_inner')) return { 'line-color': c.road }
  return undefined
}

export function tint(base: StyleSpec, scheme: Scheme): StyleSpec {
  const c = colours(scheme)
  const layers = base.layers
    .filter((l) => !HIDE.test(l.id))
    .map((l) => {
      const paint = paintFor(l.id, c)
      return paint ? ({ ...l, paint: { ...('paint' in l ? l.paint : {}), ...paint } } as Layer) : l
    })
  return { ...base, layers }
}

/** Just the land colour: shown while the basemap loads, or if it can't. */
export const blank = (scheme: Scheme): StyleSpec => ({
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': colours(scheme).land } }],
})

let positron: Promise<StyleSpec> | undefined
export function loadPositron() {
  positron ??= fetch(STYLE_URL).then((r) => {
    if (!r.ok) throw new Error(`Map style ${r.status}`)
    return r.json() as Promise<StyleSpec>
  })
  positron.catch(() => (positron = undefined)) // try again next time
  return positron
}

/** Follows the system setting, with <html data-theme> as an override. */
export function readScheme(): Scheme {
  const forced = document.documentElement.dataset.theme
  if (forced === 'light' || forced === 'dark') return forced
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
export function useScheme() {
  const [scheme, setScheme] = useState(readScheme)
  useEffect(() => {
    const update = () => setScheme(readScheme())
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', update)
    const mo = new MutationObserver(update)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mq.removeEventListener('change', update)
      mo.disconnect()
    }
  }, [])
  return scheme
}

