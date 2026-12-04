import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Anchor, Sprout, Tractor } from 'lucide-react'
import { PendingNote } from '@/components/PendingNote'
import { PinFields, pinProblems, type PinDraft } from '@/components/PinFields'
import { ProductIcon } from '@/components/ProductIcon'
import { byFoodGroup } from '@/lib/format'
import { Alert, Loading, PageTitle, Switch } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { useMarkets, useProductSeasons, useProducts } from '@/lib/queries'
import { seasonAreas } from '@/lib/seasons'
import { errorMessage, supabase } from '@/lib/supabase'
import type { SellerKind } from '@/lib/types'

/** Seller onboarding: credentials, products, season plan, markets and pin. */
export default function Join() {
  const auth = useAuth()
  const navigate = useNavigate()
  const products = useProducts()
  const markets = useMarkets()
  const seasons = useProductSeasons()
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
  const [chosen, setChosen] = useState<string[]>([])
  const [areas, setAreas] = useState<Record<string, string>>({})
  const [plan, setPlan] = useState<Record<string, { size_text: string; expected_qty: string }>>({})
  const [marketIds, setMarketIds] = useState<string[]>([])
  const [pinType, setPinType] = useState<'exact' | 'pickup'>('pickup')
  const [pin, setPin] = useState<PinDraft>({ place_name: '', area_label: '', hours_text: '', lat: null, lng: null })
  const [origin, setOrigin] = useState('')
  // After a first try to send, missing fields are marked (and unmarked as they're filled in).
  const [tried, setTried] = useState(false)

  useEffect(() => {
    setDisplayName((v) => v || auth.profile?.full_name || '')
    setPhone((v) => v || auth.profile?.phone || '')
  }, [auth.profile])

  const sea = kind !== 'farmer'
  const land = kind !== 'fisher'
  // Only foods Local Root can sell (mackerel and striped bass are left out while their fisheries are closed).
  const catalogue = useMemo(() => (products.data ?? []).filter((p) => p.sellable && (p.category === 'sea' ? sea : land)), [products.data, sea, land])
  // Foods whose season depends on the fishing area (lobster) ask for the area.
  const areaChoices = chosen
    .map((s) => ({ product: products.data?.find((p) => p.slug === s), areas: seasonAreas(s, seasons.data ?? []) }))
    .filter((x) => x.product && x.areas.length && catalogue.some((p) => p.slug === x.product!.slug))
  const landChosen = chosen.filter((s) => products.data?.find((p) => p.slug === s)?.category === 'land')

  /** What's still missing, in the order it appears on the page. */
  const problems = () => {
    const out: Array<{ field: string; text: string }> = []
    if (!displayName.trim()) out.push({ field: 'name', text: 'Add the name buyers will see' })
    if (!business.trim()) out.push({ field: 'business', text: sea && !land ? 'Add your boat or business name' : 'Add your farm or business name' })
    if (!phone.trim()) out.push({ field: 'phone', text: 'Add your phone number' })
    const numbers = [...(sea ? [licence, vessel, lease] : []), ...(land ? [farmReg] : [])]
    if (!numbers.some((n) => n.trim()))
      out.push({ field: 'credentials', text: land && !sea ? 'Add your farm registration number' : 'Add at least one licence or registration number' })
    if (!chosen.some((s) => catalogue.some((p) => p.slug === s))) out.push({ field: 'products', text: 'Pick what you sell' })
    for (const { product: p } of areaChoices) if (!areas[p!.slug]) out.push({ field: `area.${p!.slug}`, text: `Pick your ${p!.short_name.toLowerCase()} fishing area` })
    for (const x of pinProblems(pin, pinType === 'exact')) out.push({ field: `pin.${x.field}`, text: x.text })
    return out
  }
  const missing = tried ? problems() : []
  const need = (field: string) => missing.find((m) => m.field === field)?.text

  /** Scrolls to a field and puts the cursor in it. */
  const goTo = (field: string) => {
    const el = document.querySelector<HTMLElement>(`[data-field="${field}"]`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true })
  }

  const submit = useMutation({
    mutationFn: async () => {
      const credentials = [
        sea && licence && { type: 'fishing_licence', number: licence },
        sea && vessel && { type: 'vessel', number: vessel },
        sea && lease && { type: 'aquaculture_lease', number: lease },
        land && farmReg && { type: 'farm_registration', number: farmReg },
      ].filter(Boolean)
      const { error } = await supabase.rpc('submit_seller_application', {
        p: {
          kind,
          display_name: displayName,
          business_name: business,
          story,
          phone,
          show_phone: showPhone,
          origin,
          credentials,
          areas,
          products: chosen.filter((s) => catalogue.some((p) => p.slug === s)),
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

  if (auth.meLoading || products.isLoading) return <Loading />
  if (auth.seller?.status === 'approved' || auth.seller?.status === 'suspended') return <Navigate to="/sell/profile" replace />
  if (auth.seller && !editing)
    return (
      <>
        <PageTitle title="Thanks for applying" sub={`${auth.seller.display_name} · ${auth.seller.business_name}`} />
        <PendingNote status={auth.seller.status} />
        <button className="btn alt" onClick={() => setEditing(true)}>
          Change my application
        </button>
        <button className="btn" onClick={() => navigate('/sell')}>
          Go to Selling
        </button>
      </>
    )

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  return (
    <>
      <PageTitle title="Sell on Local Root" sub="Tell us who you are and what you sell. The Local Root team checks your licence or farm registration, then you can list." />
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          const now = problems()
          if (now.length) return goTo(now[0].field)
          submit.mutate()
        }}
      >
        <div className="card">
          <h2>What do you sell?</h2>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['fisher', 'Fish and seafood', Anchor],
                ['farmer', 'Farm products', Tractor],
                ['both', 'Both', Sprout],
              ] as const
            ).map(([k, l, Icon]) => (
              <button key={k} type="button" className="pick" aria-pressed={kind === k} onClick={() => setKind(k)}>
                <Icon className={k === 'farmer' ? 'text-kelp' : 'text-tide'} />
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>About you</h2>
          <label className="field" data-field="name">
            Your name, as buyers will see it
            <input required aria-invalid={!!need('name')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Marc Leblanc" />
            {need('name') && <span className="need">{need('name')}</span>}
          </label>
          <label className="field" data-field="business">
            {sea && !land ? 'Boat or business name' : 'Farm or business name'}
            <input required aria-invalid={!!need('business')} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder={sea && !land ? 'e.g. Boat: Marie-Claire II' : 'e.g. Ouellette Family Farm'} />
            {need('business') && <span className="need">{need('business')}</span>}
          </label>
          <label className="field">
            A line about you <span className="font-normal text-muted">(optional)</span>
            <input value={story} onChange={(e) => setStory(e.target.value)} placeholder="e.g. Fishing out of Shediac for 22 years" />
          </label>
          <label className="field" data-field="phone">
            Phone
            <input required type="tel" aria-invalid={!!need('phone')} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(506) 555-0100" />
            {need('phone') && <span className="need">{need('phone')}</span>}
          </label>
          <div className="flex items-center justify-between gap-3">
            <div>
              <b>Show my phone number</b>
              <div className="small">You can change this any time</div>
            </div>
            <Switch on={showPhone} onChange={setShowPhone} label="Show my phone number" />
          </div>
        </div>

        <div className="card" data-field="credentials">
          <h2>Licences and registration</h2>
          <p className="small m-0">Fill in at least one. Only you and the Local Root team see these.</p>
          {need('credentials') && <span className="need">{need('credentials')}</span>}
          {sea && (
            <>
              <label className="field">
                Fishing licence number
                <input value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="e.g. Lobster, LFA 25, no. …" />
              </label>
              <label className="field">
                Boat name and registration number
                <input value={vessel} onChange={(e) => setVessel(e.target.value)} placeholder="e.g. Marie-Claire II, reg. …" />
              </label>
              <label className="field">
                Aquaculture lease <span className="font-normal text-muted">(if you farm oysters or mussels)</span>
                <input value={lease} onChange={(e) => setLease(e.target.value)} placeholder="e.g. Cocagne Bay lease 112" />
              </label>
            </>
          )}
          {land && (
            <label className="field">
              Farm registration number
              <input value={farmReg} onChange={(e) => setFarmReg(e.target.value)} placeholder="NB farm registration no." />
            </label>
          )}
        </div>

        <div className="card" data-field="products">
          <h2>Products</h2>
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
            <h2>Fishing area</h2>
            <p className="small m-0">The season depends on where you fish, so each batch is checked against your area’s season.</p>
            {areaChoices.map(({ product: p, areas: list }) => (
              <label key={p!.slug} className="field" data-field={`area.${p!.slug}`}>
                {p!.short_name} fishing area
                <select required aria-invalid={!!need(`area.${p!.slug}`)} value={areas[p!.slug] ?? ''} onChange={(e) => setAreas((x) => ({ ...x, [p!.slug]: e.target.value }))}>
                  <option value="" disabled>
                    Pick your area
                  </option>
                  {list.map((a) => (
                    <option key={a.area} value={a.area}>
                      {a.name} · {a.windows.join(' and ')}
                    </option>
                  ))}
                </select>
                {need(`area.${p!.slug}`) && <span className="need">{need(`area.${p!.slug}`)}</span>}
              </label>
            ))}
          </div>
        )}

        {landChosen.length > 0 && (
          <div className="card">
            <h2>Season plan {new Date().getFullYear()}</h2>
            <p className="small m-0">What you expect to harvest this year. Listings are checked against it.</p>
            {landChosen.map((s) => {
              const p = products.data!.find((x) => x.slug === s)!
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

        <div className="card">
          <h2>Your pin on the map</h2>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Pin type">
            <button type="button" role="radio" aria-checked={pinType === 'exact'} className="opt" onClick={() => setPinType('exact')}>
              <span className="r" />
              <span>
                Show my exact {land && !sea ? 'farm' : sea && !land ? 'wharf' : 'farm or wharf'}
                <small>Buyers can drive in. They’ll be told to call first.</small>
              </span>
            </button>
            <button type="button" role="radio" aria-checked={pinType === 'pickup'} className="opt" onClick={() => setPinType('pickup')}>
              <span className="r" />
              <span>
                Use a pickup spot instead
                <small>Keeps your home private. Buyers see the spot and the area.</small>
              </span>
            </button>
          </div>
          <PinFields value={pin} onChange={setPin} exact={pinType === 'exact'} problems={tried ? pinProblems(pin, pinType === 'exact') : []} />
          <label className="field">
            {sea && !land ? 'Where you usually fish' : 'Where you grow'} <span className="font-normal text-muted">(shown on labels)</span>
            <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder={sea && !land ? 'e.g. Lobster Fishing Area 25, Northumberland Strait' : 'e.g. Gallant Gardens, Dieppe'} />
          </label>
        </div>

        {(markets.data ?? []).length > 0 && (
          <div className="card">
            <h2>Farmers’ markets you attend</h2>
            <div className="flex flex-wrap gap-2">
              {(markets.data ?? []).map((m) => (
                <button key={m.id} type="button" className="chip" aria-pressed={marketIds.includes(m.id)} onClick={() => setMarketIds((x) => toggle(x, m.id))}>
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {missing.length > 0 && (
          <Alert tone="bad" title="Still to fill in">
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {missing.map((m) => (
                <li key={m.field}>
                  <button type="button" className="link text-left" onClick={() => goTo(m.field)}>
                    {m.text}
                  </button>
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {submit.error && !missing.length && <Alert tone="bad">{errorMessage(submit.error)}</Alert>}
        <button className="btn" disabled={submit.isPending}>
          {submit.isPending ? 'Sending…' : 'Send for approval'}
        </button>
        <p className="small m-0 text-center">We check your documents before your first batch goes live. Your licence and registration numbers are only seen by you and the Local Root team.</p>
      </form>
    </>
  )
}
