import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Anchor, ChevronLeft, Sprout, Tractor } from 'lucide-react'
import { LicencePhoto } from '@/components/LicencePhoto'
import { PendingNote } from '@/components/PendingNote'
import { PinFields, pinProblems, type PinDraft } from '@/components/PinFields'
import { ProductIcon } from '@/components/ProductIcon'
import { byFoodGroup } from '@/lib/format'
import { Alert, Loading, PageTitle, Switch } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { useCredentials, useMarkets, useProductSeasons, useProducts, useSeasonPlans, useSellerProducts } from '@/lib/queries'
import { seasonAreas } from '@/lib/seasons'
import { errorMessage, supabase } from '@/lib/supabase'
import type { CredentialType, SellerKind } from '@/lib/types'

/** The sign-up, one short screen at a time. The step is in the address, so the phone's back button goes back a step. */
const STEPS = ['What you sell', 'Your foods', 'About you', 'Your licence', 'Where buyers find you', 'Check and send'] as const
const LAST = STEPS.length
const EVERY_STEP = STEPS.map((_, i) => i + 1)

const KIND_TEXT: Record<SellerKind, string> = { fisher: 'Fish and seafood', farmer: 'Farm products', both: 'Fish, seafood and farm products' }

/** Scrolls to a field and puts the cursor in it. */
function goTo(field: string) {
  const el = document.querySelector<HTMLElement>(`[data-field="${field}"]`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true })
}

/** Seller sign-up: what they sell, foods, who they are, licence and pin, then a last check. */
export default function Join() {
  const auth = useAuth()
  const navigate = useNavigate()
  const products = useProducts()
  const markets = useMarkets()
  const seasons = useProductSeasons()
  const sellerId = auth.seller?.id
  const myCreds = useCredentials(sellerId)
  const myPlans = useSeasonPlans(sellerId)
  const myProducts = useSellerProducts(sellerId)
  const myMarkets = useQuery({
    queryKey: ['seller', 'markets', sellerId],
    queryFn: async () => {
      const { data } = await supabase.from('seller_markets').select('market_id').eq('seller_id', sellerId!)
      return (data ?? []).map((r) => r.market_id as string)
    },
    enabled: Boolean(sellerId),
  })
  const [editing, setEditing] = useState(false)

  const [kind, setKind] = useState<SellerKind>('fisher')
  const [displayName, setDisplayName] = useState('')
  const [business, setBusiness] = useState('')
  const [story, setStory] = useState('')
  const [phone, setPhone] = useState('')
  const [showPhone, setShowPhone] = useState(true)
  const [licence, setLicence] = useState('')
  const [vessel, setVessel] = useState('')
  const [lease, setLease] = useState('')
  const [farmReg, setFarmReg] = useState('')
  // Photos of the licences, by type (paths in the private bucket), and "I don't have a farm registration".
  const [photos, setPhotos] = useState<Partial<Record<CredentialType, string>>>({})
  const [noReg, setNoReg] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const [areas, setAreas] = useState<Record<string, string>>({})
  const [plan, setPlan] = useState<Record<string, { size_text: string; expected_qty: string }>>({})
  const [marketIds, setMarketIds] = useState<string[]>([])
  const [pinType, setPinType] = useState<'exact' | 'pickup'>('pickup')
  const [pin, setPin] = useState<PinDraft>({ place_name: '', area_label: '', hours_text: '', lat: null, lng: null })
  const [origin, setOrigin] = useState('')
  // Steps where Next (or Send) was pressed: their missing fields are marked, and unmarked as they're filled in.
  const [tried, setTried] = useState<number[]>([])

  const [params, setParams] = useSearchParams()
  const step = Math.min(LAST, Math.max(1, Number(params.get('step')) || 1))
  // A field to jump to once its step is on screen; otherwise a new step starts at the top.
  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    const f = focusNext.current
    focusNext.current = null
    if (f) requestAnimationFrame(() => goTo(f))
    else window.scrollTo({ top: 0 })
  }, [step])
  const go = (n: number, field?: string) => {
    if (n === step) {
      if (field) goTo(field)
      return
    }
    focusNext.current = field ?? null
    setParams(n === 1 ? {} : { step: String(n) })
  }

  useEffect(() => {
    setDisplayName((v) => v || auth.profile?.full_name || '')
    setPhone((v) => v || auth.profile?.phone || '')
  }, [auth.profile])

  const sea = kind !== 'farmer'
  const land = kind !== 'fisher'
  // Only foods Local Root can sell (mackerel and striped bass are left out while their fisheries are closed).
  const catalogue = useMemo(() => (products.data ?? []).filter((p) => p.sellable && (p.category === 'sea' ? sea : land)), [products.data, sea, land])
  const picked = chosen.filter((s) => catalogue.some((p) => p.slug === s))
  // Foods whose season depends on the fishing area (lobster) ask for the area.
  const areaChoices = picked
    .map((s) => ({ product: catalogue.find((p) => p.slug === s)!, areas: seasonAreas(s, seasons.data ?? []) }))
    .filter((x) => x.areas.length)
  const landChosen = picked.filter((s) => catalogue.find((p) => p.slug === s)?.category === 'land')

  // Licences and registrations with a number or a photo. A farm registration only when they have one.
  const creds = (
    [
      ...(sea
        ? ([
            ['fishing_licence', licence],
            ['vessel', vessel],
            ['aquaculture_lease', lease],
          ] as const)
        : []),
      ...(land && !noReg ? ([['farm_registration', farmReg]] as const) : []),
    ] as Array<readonly [CredentialType, string]>
  )
    .filter(([t, n]) => n.trim() || photos[t])
    .map(([type, number]) => ({ type, number: number.trim(), photo: photos[type] ?? null }))

  /** What's still missing, with the step it's on, in the order it appears. */
  const problems = () => {
    const out: Array<{ field: string; text: string; step: number }> = []
    if (!picked.length) out.push({ field: 'products', text: 'Pick what you sell', step: 2 })
    for (const { product: p } of areaChoices) if (!areas[p.slug]) out.push({ field: `area.${p.slug}`, text: `Pick your ${p.short_name.toLowerCase()} fishing area`, step: 2 })
    if (!displayName.trim()) out.push({ field: 'name', text: 'Add the name buyers will see', step: 3 })
    if (!business.trim()) out.push({ field: 'business', text: sea && !land ? 'Add your boat or business name' : 'Add your farm or business name', step: 3 })
    if (!phone.trim()) out.push({ field: 'phone', text: 'Add your phone number', step: 3 })
    if (!creds.length && !(kind === 'farmer' && noReg))
      out.push({
        field: 'credentials',
        text: land && !sea ? 'Add your farm registration (its number or a photo), or say you don’t have one' : 'Add your licence: its number or a photo',
        step: 4,
      })
    for (const x of pinProblems(pin, pinType === 'exact')) out.push({ field: `pin.${x.field}`, text: x.text, step: 5 })
    return out
  }
  const all = problems()
  const need = (field: string) => all.find((m) => m.field === field && tried.includes(m.step))?.text

  const next = () => {
    setTried((t) => (t.includes(step) ? t : [...t, step]))
    const here = all.filter((m) => m.step === step)
    if (here.length) return goTo(here[0].field)
    go(step + 1)
  }

  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('submit_seller_application', {
        p: {
          kind,
          display_name: displayName,
          business_name: business,
          story,
          phone,
          show_phone: showPhone,
          origin,
          credentials: creds,
          no_registration: land && noReg,
          areas,
          products: picked,
          season_plan: landChosen.map((s) => ({ product: s, size_text: plan[s]?.size_text ?? '', expected_qty: Number(plan[s]?.expected_qty || 0) })),
          markets: marketIds,
          pin: { pin_type: pinType, ...pin },
        },
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await auth.refreshMe()
      navigate('/sell', { replace: true })
    },
  })
  const send = () => {
    setTried(EVERY_STEP)
    if (all.length) return go(all[0].step, all[0].field)
    submit.mutate()
  }

  /** "Change my application": start from what they sent last time. */
  const startEditing = () => {
    const s = auth.seller!
    const l = auth.location
    setKind(s.kind)
    setDisplayName(s.display_name)
    setBusiness(s.business_name)
    setStory(s.story ?? '')
    setOrigin(s.default_origin ?? '')
    const cred = (t: string) => myCreds.data?.find((c) => c.type === t)?.number ?? ''
    setLicence(cred('fishing_licence'))
    setVessel(cred('vessel'))
    setLease(cred('aquaculture_lease'))
    setFarmReg(cred('farm_registration'))
    setPhotos(Object.fromEntries((myCreds.data ?? []).filter((c) => c.photo_path).map((c) => [c.type, c.photo_path!])))
    setNoReg(s.small_producer)
    setChosen((myProducts.data ?? []).map((p) => p.product_id))
    setAreas(Object.fromEntries((myProducts.data ?? []).filter((p) => p.area).map((p) => [p.product_id, p.area!])))
    const year = new Date().getFullYear()
    setPlan(Object.fromEntries((myPlans.data ?? []).filter((p) => p.year === year).map((p) => [p.product_id, { size_text: p.size_text, expected_qty: String(p.expected_qty) }])))
    setMarketIds(myMarkets.data ?? [])
    if (l) {
      setPinType(l.pin_type)
      setShowPhone(l.show_phone)
      setPin({ place_name: l.place_name, area_label: l.area_label, hours_text: l.hours_text, lat: l.lat, lng: l.lng })
    }
    setEditing(true)
    go(1)
  }

  if (auth.meLoading || products.isLoading) return <Loading />
  if (auth.seller?.status === 'approved' || auth.seller?.status === 'suspended') return <Navigate to="/sell/profile" replace />
  if (auth.seller && !editing)
    return (
      <>
        <PageTitle title="Thanks for applying" sub={`${auth.seller.display_name} · ${auth.seller.business_name}`} />
        <PendingNote status={auth.seller.status} />
        <button className="btn alt" disabled={myCreds.isLoading || myProducts.isLoading || myPlans.isLoading} onClick={startEditing}>
          Change my application
        </button>
        <button className="btn" onClick={() => navigate('/sell')}>
          Go to Selling
        </button>
      </>
    )

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const productName = (slug: string) => catalogue.find((p) => p.slug === slug)?.short_name ?? slug
  const areaName = (slug: string) => seasonAreas(slug, seasons.data ?? []).find((a) => a.area === areas[slug])?.name
  const licenceWord = land && !sea ? 'Farm registration' : 'Licence'
  const CRED_NAME: Record<CredentialType, string> = { fishing_licence: 'fishing licence', vessel: 'boat registration', aquaculture_lease: 'aquaculture lease', farm_registration: 'farm registration' }
  const credRow = (type: CredentialType, label: string, value: string, set: (v: string) => void, placeholder: string, note?: string) => (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <label className="field">
        <span>
          {label} {note && <span className="font-normal text-muted">{note}</span>}
        </span>
        <input value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} />
      </label>
      <LicencePhoto userId={auth.userId!} path={photos[type] ?? null} what={CRED_NAME[type]} onChange={(path) => setPhotos((x) => ({ ...x, [type]: path ?? undefined }))} />
    </div>
  )

  return (
    <>
      <PageTitle
        title={editing ? 'Change your application' : 'Sell on Local Root'}
        sub={step === 1 ? 'Six short steps. Have your fishing licence or farm registration number handy.' : undefined}
      />

      <div className="flex flex-col gap-1.5" role="group" aria-label={`Step ${step} of ${LAST}: ${STEPS[step - 1]}`}>
        <div className="flex gap-1" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-kelp' : 'bg-line'}`} />
          ))}
        </div>
        <span className="small">
          Step {step} of {LAST} · {STEPS[step - 1]}
        </span>
      </div>

      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (step < LAST) next()
          else send()
        }}
      >
        {step === 1 && (
          <div className="card">
            <h2>What do you sell?</h2>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="What you sell">
              {(
                [
                  ['fisher', 'Fish and seafood', 'Lobster, crab, oysters, smelt and more', Anchor],
                  ['farmer', 'Farm products', 'Vegetables, berries, eggs and more', Tractor],
                  ['both', 'Both', 'You fish and you farm', Sprout],
                ] as const
              ).map(([k, l, sub, Icon]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} className="opt" onClick={() => setKind(k)}>
                  <Icon className={`size-6 flex-none ${k === 'farmer' ? 'text-kelp' : 'text-tide'}`} />
                  <span>
                    {l}
                    <small>{sub}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <>
            <div className="card" data-field="products">
              <h2>Which foods?</h2>
              <p className="small m-0">Pick everything you plan to sell. You can ask to add more later.</p>
              {need('products') && <span className="need">{need('products')}</span>}
              {byFoodGroup(catalogue, (p) => p.food_group).map((g) => (
                <div key={g.group} className="flex flex-col gap-1.5">
                  <span className="small font-semibold">{g.name}</span>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((p) => (
                      <button key={p.slug} type="button" className={`pick ${p.category}`} aria-pressed={chosen.includes(p.slug)} onClick={() => setChosen((c) => toggle(c, p.slug))}>
                        <ProductIcon icon={p.icon} />
                        {p.short_name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {areaChoices.length > 0 && (
              <div className="card">
                <h2>Where do you fish?</h2>
                <p className="small m-0">The season depends on the fishing area, so each catch is checked against your area’s season.</p>
                {areaChoices.map(({ product: p, areas: list }) => (
                  <label key={p.slug} className="field" data-field={`area.${p.slug}`}>
                    {p.short_name} fishing area
                    <select aria-invalid={!!need(`area.${p.slug}`)} value={areas[p.slug] ?? ''} onChange={(e) => setAreas((x) => ({ ...x, [p.slug]: e.target.value }))}>
                      <option value="" disabled>
                        Pick your area
                      </option>
                      {list.map((a) => (
                        <option key={a.area} value={a.area}>
                          {a.name} · {a.windows.join(' and ')}
                        </option>
                      ))}
                    </select>
                    {need(`area.${p.slug}`) && <span className="need">{need(`area.${p.slug}`)}</span>}
                  </label>
                ))}
              </div>
            )}

            {landChosen.length > 0 && (
              <div className="card">
                <h2>
                  How much this year? <span className="text-[15px] font-normal text-muted">(optional)</span>
                </h2>
                <p className="small m-0">A rough guess helps the team check harvest listings. Leave it blank if you’re not sure.</p>
                {landChosen.map((s) => {
                  const p = catalogue.find((x) => x.slug === s)!
                  return (
                    <div key={s} className="grid grid-cols-2 gap-2">
                      <label className="field">
                        {p.short_name}: area or size
                        <input value={plan[s]?.size_text ?? ''} onChange={(e) => setPlan((x) => ({ ...x, [s]: { size_text: e.target.value, expected_qty: x[s]?.expected_qty ?? '' } }))} placeholder="e.g. 2 acres" />
                      </label>
                      <label className="field">
                        Expected ({p.unit === 'each' ? 'items' : p.unit + 's'})
                        <input inputMode="numeric" value={plan[s]?.expected_qty ?? ''} onChange={(e) => setPlan((x) => ({ ...x, [s]: { size_text: x[s]?.size_text ?? '', expected_qty: e.target.value } }))} placeholder="e.g. 300" />
                      </label>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <div className="card">
            <h2>About you</h2>
            <label className="field" data-field="name">
              Your name, as buyers will see it
              <input aria-invalid={!!need('name')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Marc Leblanc" autoComplete="name" />
              {need('name') && <span className="need">{need('name')}</span>}
            </label>
            <label className="field" data-field="business">
              {sea && !land ? 'Boat or business name' : 'Farm or business name'}
              <input aria-invalid={!!need('business')} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder={sea && !land ? 'e.g. Marie-Claire II' : 'e.g. Ouellette Family Farm'} />
              {need('business') && <span className="need">{need('business')}</span>}
            </label>
            <label className="field" data-field="phone">
              Phone
              <input type="tel" aria-invalid={!!need('phone')} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(506) 555-0100" autoComplete="tel" />
              {need('phone') && <span className="need">{need('phone')}</span>}
            </label>
            <div className="flex items-center justify-between gap-3">
              <div>
                <b>Show my phone number to buyers</b>
                <div className="small">You can change this any time</div>
              </div>
              <Switch on={showPhone} onChange={setShowPhone} label="Show my phone number to buyers" />
            </div>
            <label className="field">
              <span>
                A line about you <span className="font-normal text-muted">(optional)</span>
              </span>
              <input value={story} onChange={(e) => setStory(e.target.value)} placeholder={sea && !land ? 'e.g. Fishing out of Shediac for 22 years' : 'e.g. Family farm in Memramcook since 1952'} />
            </label>
          </div>
        )}

        {step === 4 && (
          <div className="card" data-field="credentials">
            <h2>{land && !sea ? 'Your farm registration' : 'Your licence'}</h2>
            <p className="small m-0">
              Type the number, or take a photo of the paper{sea ? ' (the licence you carry on the boat is fine)' : ''}, or both. The Local Root team checks it before your first listing goes live.
              Only you and the team see these.
            </p>
            {need('credentials') && <span className="need">{need('credentials')}</span>}
            {sea && (
              <>
                {credRow('fishing_licence', 'Fishing licence', licence, setLicence, 'e.g. Lobster, LFA 25, no. …')}
                {credRow('vessel', 'Boat name and registration number', vessel, setVessel, 'e.g. Marie-Claire II, reg. …')}
                {credRow('aquaculture_lease', 'Aquaculture lease', lease, setLease, 'e.g. Cocagne Bay lease 112', '(if you farm oysters or mussels)')}
              </>
            )}
            {land && (
              <>
                {!noReg && credRow('farm_registration', 'Farm registration', farmReg, setFarmReg, 'NB farm registration no.')}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <b>I don’t have a farm registration</b>
                    <div className="small">That’s fine: it’s voluntary in New Brunswick. You’ll join as a small producer, and the Local Root team will get in touch to check.</div>
                  </div>
                  <Switch on={noReg} onChange={setNoReg} label="I don’t have a farm registration" />
                </div>
              </>
            )}
          </div>
        )}

        {step === 5 && (
          <>
            <div className="card">
              <h2>Where do buyers pick up?</h2>
              <p className="small m-0">You can change this any time later, in Selling → Profile.</p>
              <div className="flex flex-col gap-2" role="radiogroup" aria-label="Pin type">
                <button type="button" role="radio" aria-checked={pinType === 'pickup'} className="opt" onClick={() => setPinType('pickup')}>
                  <span className="r" />
                  <span>
                    At a pickup spot
                    <small>A public place, like a wharf lot. Keeps your home private.</small>
                  </span>
                </button>
                <button type="button" role="radio" aria-checked={pinType === 'exact'} className="opt" onClick={() => setPinType('exact')}>
                  <span className="r" />
                  <span>
                    At my {land && !sea ? 'farm' : sea && !land ? 'wharf' : 'farm or wharf'}
                    <small>Buyers see the exact spot and can drive in. They’ll be told to call first.</small>
                  </span>
                </button>
              </div>
              <PinFields value={pin} onChange={setPin} exact={pinType === 'exact'} problems={tried.includes(5) ? pinProblems(pin, pinType === 'exact') : []} />
            </div>
            <div className="card">
              <label className="field">
                <span>
                  {sea && !land ? 'Where you usually fish' : 'Where you grow'} <span className="font-normal text-muted">(optional, shown on labels)</span>
                </span>
                <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder={sea && !land ? 'e.g. Lobster Fishing Area 25, Northumberland Strait' : 'e.g. Gallant Gardens, Dieppe'} />
              </label>
              {(markets.data ?? []).length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[14px] font-semibold">
                    Farmers’ markets you go to <span className="font-normal text-muted">(optional)</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(markets.data ?? []).map((m) => (
                      <button key={m.id} type="button" className="chip" aria-pressed={marketIds.includes(m.id)} onClick={() => setMarketIds((x) => toggle(x, m.id))}>
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {step === 6 && (
          <div className="card">
            <h2>Check and send</h2>
            <dl className="m-0 flex flex-col gap-3">
              <Summary label="What you sell" onChange={() => go(1)}>
                {KIND_TEXT[kind]}
              </Summary>
              <Summary label="Foods" onChange={() => go(2)}>
                {picked.length ? picked.map((s) => (areaName(s) ? `${productName(s)} (${areaName(s)})` : productName(s))).join(', ') : <Missing />}
              </Summary>
              <Summary label="About you" onChange={() => go(3)}>
                {[displayName.trim(), business.trim(), phone.trim() && `${phone.trim()}${showPhone ? '' : ' (hidden from buyers)'}`].filter(Boolean).join(' · ') || <Missing />}
              </Summary>
              <Summary label={licenceWord} onChange={() => go(4)}>
                {[
                  ...creds.map((c) => {
                    const name = CRED_NAME[c.type]
                    return `${name[0].toUpperCase()}${name.slice(1)}: ${[c.number, c.photo && 'photo added'].filter(Boolean).join(', ')}`
                  }),
                  land && noReg ? 'No farm registration: joining as a small producer' : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || <Missing />}
              </Summary>
              <Summary label={pinType === 'exact' ? 'Your pin (the exact spot)' : 'Your pickup spot'} onChange={() => go(5)}>
                {[pin.place_name, pin.area_label, pin.hours_text].filter((x) => x.trim()).join(' · ') || <Missing />}
                {pin.place_name.trim() !== '' && pin.lat == null && (
                  <>
                    {' · '}
                    <Missing text="not on the map yet" />
                  </>
                )}
              </Summary>
            </dl>
          </div>
        )}

        {step === LAST && tried.includes(LAST) && all.length > 0 && (
          <Alert tone="bad" title="Still to fill in">
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {all.map((m) => (
                <li key={m.field}>
                  <button type="button" className="link text-left" onClick={() => go(m.step, m.field)}>
                    {m.text}
                  </button>
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {step === LAST && submit.error && !all.length && <Alert tone="bad">{errorMessage(submit.error)}</Alert>}

        <div className="flex gap-2">
          {step > 1 && (
            <button type="button" className="btn alt w-auto! flex-none px-4" onClick={() => go(step - 1)}>
              <ChevronLeft /> Back
            </button>
          )}
          <button type="submit" className="btn flex-1" disabled={submit.isPending}>
            {step < LAST ? `Next: ${STEPS[step]}` : submit.isPending ? 'Sending…' : editing ? 'Send the changes' : 'Send for approval'}
          </button>
        </div>
        {step === LAST && (
          <p className="small m-0 text-center">The Local Root team checks your {licenceWord.toLowerCase()} before your first listing goes live, and emails you when you’re approved.</p>
        )}
      </form>
    </>
  )
}

function Summary({ label, onChange, children }: { label: string; onChange: () => void; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line pb-3 last:border-0 last:pb-0">
      <div className="min-w-0">
        <dt className="small font-semibold">{label}</dt>
        <dd className="m-0 text-[15px] break-words">{children}</dd>
      </div>
      <button type="button" className="link flex-none text-[14px]!" onClick={onChange}>
        Change
      </button>
    </div>
  )
}

function Missing({ text = 'missing' }: { text?: string }) {
  return <span className="font-semibold text-bad">{text}</span>
}
