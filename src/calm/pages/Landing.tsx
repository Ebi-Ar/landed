import { Link } from 'react-router-dom'
import { BadgeCheck, ChartLine, Check, MapPin, Phone, ScanLine, ShoppingBag, Tag } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useImpact, whole } from '@/components/ImpactCounter'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/title'
import { CoastMap } from '../CoastMap'
import { ExampleLabel } from '../ExampleLabel'
import { OutlineLink, PillLink } from '../CalmPublicLayout'

const STEPS = [
  { Icon: MapPin, title: 'Find it near you', text: 'See farms, wharves, pickup spots and markets on one map. A green ring means the seller is there right now.' },
  { Icon: ShoppingBag, title: 'Order for pickup', text: 'Reserve what you want and pay the seller when you pick it up. No card, no fees for buyers.' },
  { Icon: ScanLine, title: 'Scan the label', text: 'Every batch carries a Local Root label. Scan it with your phone camera to see who caught or grew it, where and when.' },
]

const SELLER_POINTS = [
  'List a batch in under a minute: scan a label, take a photo, set a price',
  'See today’s fair local price for everything you sell',
  'Switch on “I’m here now” and nearby buyers come to you',
  'One order list for every customer, with pickup times',
]

const FAQ: Array<[string, string]> = [
  ['Does it cost anything to buy?', 'No. Browsing, ordering and checking labels are free. You pay the seller directly at pickup, the way you would at the wharf or the farm stand.'],
  ['Who can sell on Local Root?', 'Licensed fishers and farms in New Brunswick. We check every seller’s fishing licence and boat, or farm registration, before they can activate labels. Small farms without a registration (it’s voluntary) can join as small producers, and we check them ourselves.'],
  ['How do the labels work?', 'Each label is a random code printed on a QR sticker. Sellers print their own labels or get a printed roll from us. A label only works for the seller it was made for, and only after the batch passes our checks. If a label is copied or made up, the label page says so.'],
  ['Where is Local Root available?', 'We’re starting in southeast New Brunswick: Moncton, Shediac, Bouctouche, Sackville and the coast around them.'],
  ['What does “Preview” mean?', 'Local Root works end to end today, but the sellers, listings and prices you see are examples while we sign up our first fishers and farmers. Nothing you order from an example seller will be fulfilled.'],
]

const PINS = [
  { x: 560, y: 300, icon: 'fish', selected: true },
  { x: 230, y: 470, icon: 'carrot', open: true },
  { x: 440, y: 560, icon: 'apple' },
  { x: 720, y: 420, icon: 'shell' },
  { x: 150, y: 250, icon: 'honey' },
  { x: 420, y: 160, icon: 'mussel', open: true },
]

export default function Landing() {
  useTitle(null)
  const { userId, isSeller } = useAuth()
  const sellHref = userId ? (isSeller ? '/sell' : '/sell/join') : '/sellers'

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1392px] flex-col px-3 lg:px-6">
        {/* Hero: the coast, with the pitch on a white card */}
        <section className="relative mt-2 flex flex-col overflow-hidden rounded-[32px] bg-surface lg:min-h-[640px] lg:flex-row lg:items-center lg:rounded-[36px]">
          <CoastMap pins={PINS} className="h-[300px] sm:h-[380px] lg:absolute lg:inset-0 lg:h-auto" label="Map of the coast near Shediac with fishers and farms pinned" />
          <div className="relative z-10 flex flex-col gap-6 p-6 sm:p-10 lg:m-10 lg:max-w-[560px] lg:rounded-[30px] lg:bg-surface lg:p-11 lg:shadow-pop">
            <span className="eyebrow">Local food · New Brunswick</span>
            <h1 className="text-[42px]! leading-[1.02]! tracking-[-0.04em]! sm:text-[54px]! lg:text-[58px]!">Local food, straight from the boat and the field.</h1>
            <p className="m-0 text-[18px] leading-relaxed text-muted">
              Local Root connects New Brunswick fishers and farmers with the people who eat their food. Find it on a map, order for pickup, and scan any label to see exactly
              where it came from.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <PillLink to="/shop">Shop local food</PillLink>
              <OutlineLink to={sellHref}>Sell on Local Root</OutlineLink>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-[14.5px] font-medium text-muted">
              {['Free for buyers', 'Pay at pickup', 'Every seller checked'].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="size-4 text-kelp" strokeWidth={2.6} /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative z-10 hidden lg:absolute lg:right-10 lg:bottom-10 lg:block">
            <ExampleLabel className="w-[340px]" />
          </div>
        </section>
        <div className="mt-3 lg:hidden">
          <ExampleLabel />
        </div>

        {/* How it works */}
        <section className="pt-16 lg:pt-24">
          <div className="mb-8 flex max-w-[640px] flex-col gap-3 px-2">
            <span className="eyebrow">How it works</span>
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">From the wharf to your table in three steps</h2>
          </div>
          <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
            {STEPS.map(({ Icon, title, text }, i) => (
              <li key={title} className="flex flex-col gap-4 rounded-[28px] bg-surface p-7">
                <div className="flex items-center justify-between">
                  <span className="grid size-13 place-items-center rounded-2xl bg-kelp-soft text-kelp">
                    <Icon className="size-6" />
                  </span>
                  <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-[16px] font-semibold text-muted">{i + 1}</span>
                </div>
                <h3 className="text-[22px]! tracking-[-0.01em]">{title}</h3>
                <p className="m-0 text-[16px] leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <Impact />

        {/* Labels */}
        <section className="mt-16 grid gap-10 rounded-[36px] bg-[#13211c] p-7 text-white sm:p-10 lg:mt-24 lg:grid-cols-2 lg:items-center lg:p-14">
          <div className="flex flex-col gap-5">
            <span className="eyebrow text-[#8fdcb2]!">Trust you can scan</span>
            <h2 className="text-[34px]! leading-tight text-white lg:text-[44px]!">Know it’s really local, not just labelled local</h2>
            <p className="m-0 text-[17px] leading-relaxed text-white/75">
              Every Local Root label is a one-time code tied to one seller and one batch. When you scan it, Local Root checks the code on the spot and tells you if something is
              off: a copied label, a made-up code, or food that should have been sold weeks ago.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <PillLink to="/verify" light>
                Check a label
              </PillLink>
              <OutlineLink to="/about#labels" light>
                How labels work
              </OutlineLink>
            </div>
          </div>
          <ul className="m-0 grid list-none gap-3 p-0">
            {[
              ['Verified', 'Real label, right seller, right batch', 'bg-[#3fbf7f]'],
              ['Copied', 'A real label scanned on too many phones or too far from the sale', 'bg-[#e3c64b]'],
              ['Not a Local Root label', 'A code we never issued', 'bg-[#f08080]'],
            ].map(([t, d, dot]) => (
              <li key={t} className="flex items-start gap-4 rounded-[24px] bg-white/[0.06] p-5">
                <i className={`mt-1.5 size-3 flex-none rounded-full ${dot}`} />
                <div>
                  <b className="text-[17px] font-semibold">{t}</b>
                  <p className="m-0 text-[15px] text-white/70">{d}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Sellers */}
        <section className="mt-4 grid gap-10 overflow-hidden rounded-[36px] bg-kelp p-7 text-white sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:p-14">
          <div className="flex flex-col gap-5">
            <span className="eyebrow text-[#a8dcbd]!">For fishers and farmers</span>
            <h2 className="text-[34px]! leading-tight text-white lg:text-[44px]!">Sell to your neighbours without giving up your day</h2>
            <p className="m-0 text-[17px] leading-relaxed text-white/80">
              Local Root is the simplest way to sell direct: one set of labels for everything you sell, a fair price you can see before you set yours, and buyers who come to you.
            </p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {SELLER_POINTS.map((t) => (
                <li key={t} className="flex items-start gap-3 text-[16px] text-white/90">
                  <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
            <PillLink to={sellHref} light className="w-fit">
              Start selling
            </PillLink>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { Icon: ChartLine, title: 'Fair price, every day', text: 'The Local Root Price Index shows the local range for each product, worked out every night.' },
              { Icon: Tag, title: 'Labels for everything', text: 'Print them free on sticker paper, or get a roll from us. They work for lobster, potatoes or honey.' },
              { Icon: Phone, title: 'Buyers call you', text: 'Show your number if you want to. Hide it and buyers order through Local Root instead.' },
              { Icon: BadgeCheck, title: 'A verified badge', text: 'Your licence or farm registration is checked once, then shown on every label.' },
            ].map(({ Icon, title, text }) => (
              <div key={title} className="flex flex-col gap-3 rounded-[24px] bg-white/[0.08] p-5">
                <Icon className="size-6 text-[#8fdcb2]" />
                <h3 className="text-[17px]! text-white">{title}</h3>
                <p className="m-0 text-[15px] text-white/75">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="grid gap-8 pt-16 lg:grid-cols-[1fr_1.6fr] lg:pt-24">
          <div className="flex flex-col gap-3 px-2">
            <span className="eyebrow">Questions</span>
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">Good to know</h2>
            <p className="m-0 text-[16px] text-muted">
              Something else? <Link to="/contact">Get in touch</Link>.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-[24px] bg-surface px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[17px] font-semibold">
                  {q}
                  <span className="grid size-8 flex-none place-items-center rounded-full bg-surface-2 text-[20px] leading-none text-ink transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="m-0 pb-6 text-[16px] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Closing call to action */}
        <section className="mt-16 flex flex-col items-start justify-between gap-6 rounded-[36px] bg-surface p-8 lg:mt-24 lg:flex-row lg:items-center lg:p-12">
          <div className="flex flex-col gap-2">
            <h2 className="text-[30px]! leading-tight lg:text-[38px]!">See what’s fresh near you today</h2>
            <p className="m-0 text-[17px] text-muted">No account needed to look around.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <PillLink to="/shop">Open the map</PillLink>
            <OutlineLink to="/try">Try the demo accounts</OutlineLink>
          </div>
        </section>
      </div>
    </PublicLayout>
  )
}

/** Money paid to sellers, seconds sold and leftovers sent to farms (example numbers until the first real sale). */
function Impact() {
  const d = useImpact().data
  if (!d) return null
  const stats: Array<[string, string]> = [
    ['$' + whole(d.paid), 'paid to local fishers and farmers, at pickup'],
    [whole(d.seconds_kg) + ' kg', 'of seconds sold instead of thrown out: food that’s just as good, for less'],
    [whole(d.leftovers_kg) + ' kg', 'of shells, fish waste and spoiled produce sent to farms for compost and feed'],
  ]
  return (
    <section className="pt-16 lg:pt-24" aria-labelledby="impact-title">
      <div className="mb-8 flex max-w-[640px] flex-col gap-3 px-2">
        <span className="eyebrow">Local food, nothing wasted</span>
        <h2 id="impact-title" className="text-[34px]! leading-tight lg:text-[44px]!">
          Money stays local. Food stays out of the dump.
        </h2>
      </div>
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
        {stats.map(([n, text]) => (
          <li key={text} className="flex flex-col gap-2 rounded-[28px] bg-surface p-7">
            <span className="text-[46px] leading-none font-semibold tracking-[-0.04em] text-kelp">{n}</span>
            <span className="text-[16px] leading-relaxed text-muted">{text}</span>
          </li>
        ))}
      </ul>
      {d.sample && <p className="small mt-4 mb-0 px-2">Example numbers from the preview. Real numbers start with our first sellers.</p>}
    </section>
  )
}
