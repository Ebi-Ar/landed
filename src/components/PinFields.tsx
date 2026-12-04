import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import { AREA_CHOICES, areaFor, inMaritimes } from '@/lib/places'

const PinMap = lazy(() => import('./PinMap'))

export interface PinDraft {
  place_name: string
  area_label: string
  hours_text: string
  lat: number | null
  lng: number | null
}

export type PinProblem = 'location' | 'place_name' | 'area_label'

/** What's still missing from a pin, in the order the fields appear. */
export function pinProblems(pin: PinDraft, exact: boolean): Array<{ field: PinProblem; text: string }> {
  const out: Array<{ field: PinProblem; text: string }> = []
  if (!inMaritimes(pin.lat, pin.lng))
    out.push({ field: 'location', text: pin.lat == null || pin.lng == null ? 'Put your pin on the map' : 'Put your pin somewhere in the Maritimes' })
  if (!pin.place_name.trim()) out.push({ field: 'place_name', text: exact ? 'Give the spot a name' : 'Name the pickup spot' })
  if (!pin.area_label.trim()) out.push({ field: 'area_label', text: 'Add the area' })
  return out
}

/** Where buyers find a seller: a spot on the map, its name, the area and hours. */
export function PinFields({
  value,
  onChange,
  exact,
  problems = [],
}: {
  value: PinDraft
  onChange: (v: PinDraft) => void
  exact: boolean
  /** Fields to mark as missing (after a try to send). */
  problems?: Array<{ field: PinProblem; text: string }>
}) {
  const [locating, setLocating] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // The area last filled in from the pin, so moving the pin updates it unless the seller typed their own.
  const autoArea = useRef(inMaritimes(value.lat, value.lng) && value.area_label === areaFor({ lat: value.lat!, lng: value.lng! }) ? value.area_label : '')
  const need = (f: PinProblem) => problems.find((p) => p.field === f)?.text

  const set = (patch: Partial<PinDraft>) => onChange({ ...value, ...patch })
  const place = (lat: number | null, lng: number | null) => {
    const patch: Partial<PinDraft> = { lat, lng }
    if (inMaritimes(lat, lng) && (!value.area_label.trim() || value.area_label === autoArea.current)) {
      patch.area_label = autoArea.current = areaFor({ lat: lat!, lng: lng! })
    }
    set(patch)
  }
  const locate = () => {
    if (!('geolocation' in navigator)) return setMsg('Your phone can’t share its location here. Tap the map instead.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false)
        setMsg(null)
        place(Math.round(p.coords.latitude * 1e5) / 1e5, Math.round(p.coords.longitude * 1e5) / 1e5)
      },
      () => {
        setLocating(false)
        setMsg('Location wasn’t shared. Tap the map instead.')
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5" data-field="pin.location">
        <span className="text-[14px] font-semibold">{exact ? 'Where it is' : 'Where the pickup spot is'}</span>
        <span className="small">
          {exact ? 'Tap the map at your farm or wharf, or drag the pin.' : 'Tap the map at a public spot, like a wharf lot or a village centre, or drag the pin. Your home is never shown.'}
        </span>
        <button type="button" className="btn alt sm w-fit!" onClick={locate} disabled={locating}>
          <LocateFixed /> {locating ? 'Finding you…' : `Use where I am now${exact ? '' : ' (stand at the spot)'}`}
        </button>
        <Suspense fallback={<div className="h-56 w-full rounded-xl border border-line bg-surface-2" />}>
          <PinMap lat={value.lat} lng={value.lng} onPick={place} />
        </Suspense>
        {msg && <span className="small text-warn!">{msg}</span>}
        {need('location') && <span className="need">{need('location')}</span>}
        <details className="small">
          <summary className="cursor-pointer">Type the coordinates instead</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="field">
              Latitude
              <CoordInput value={value.lat} onChange={(lat) => place(lat, value.lng)} placeholder="46.2416" />
            </label>
            <label className="field">
              Longitude
              <CoordInput value={value.lng} onChange={(lng) => place(value.lat, lng)} placeholder="-64.5228" />
            </label>
          </div>
        </details>
      </div>
      <label className="field" data-field="pin.place_name">
        {exact ? 'Name of the spot' : 'Name of the pickup spot'}
        <input
          value={value.place_name}
          aria-invalid={!!need('place_name')}
          onChange={(e) => set({ place_name: e.target.value })}
          placeholder={exact ? 'e.g. Ouellette Family Farm, or Pointe-du-Chêne wharf' : 'e.g. Shediac waterfront parking lot'}
        />
        {need('place_name') && <span className="need">{need('place_name')}</span>}
      </label>
      <label className="field" data-field="pin.area_label">
        Area buyers see
        <input
          list="lr-areas"
          value={value.area_label}
          aria-invalid={!!need('area_label')}
          onChange={(e) => set({ area_label: e.target.value })}
          placeholder="e.g. Near Shediac"
        />
        <datalist id="lr-areas">
          {AREA_CHOICES.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <span className="help">Filled in from your pin. Pick another town from the list, or type your own.</span>
        {need('area_label') && <span className="need">{need('area_label')}</span>}
      </label>
      <label className="field">
        <span>
          When buyers can come <span className="font-normal text-muted">(optional)</span>
        </span>
        <input value={value.hours_text} onChange={(e) => set({ hours_text: e.target.value })} placeholder={exact ? 'e.g. Most days 1–5 pm, call first' : 'e.g. Saturdays 9–noon'} />
      </label>
      <span className="small">
        {exact ? 'Buyers will see this exact spot and can drive in. They’ll be told to call first.' : 'Buyers see the pickup spot and the area, never your home.'}
      </span>
    </div>
  )
}

/** A coordinate box that keeps what's typed ("46.", "-") until it's a number. */
function CoordInput({ value, onChange, placeholder }: { value: number | null; onChange: (v: number | null) => void; placeholder: string }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  const parse = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Number(s))
  // Follow the map and "Use where I am now", but not while the typed text already means this value.
  useEffect(() => {
    setText((t) => (parse(t) === value ? t : value == null ? '' : String(value)))
  }, [value])
  return (
    <input
      inputMode="text"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parse(e.target.value))
      }}
      placeholder={placeholder}
    />
  )
}
