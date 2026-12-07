import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, ChartLine, Check, MapPin, Phone, ScanLine, ShieldCheck, ShoppingBag, Tag } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { ImpactCounter } from '@/components/ImpactCounter'
import { ProductIcon } from '@/components/ProductIcon'
import { useAuth } from '@/lib/auth'
import { EXAMPLE_LABEL } from '@/lib/demo'
import { whenText } from '@/lib/format'
import { useBatch, useProducts } from '@/lib/queries'
import { useTitle } from '@/lib/title'

const STEPS = [
  { Icon: MapPin, title: 'Find it near you', text: 'See farms, wharves, pickup spots and markets on one map. A filled pin means the seller is there right now.' },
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

export default function Landing() {
  useTitle(null)
  const { userId, isSeller } = useAuth()
  const sellHref = userId ? (isSeller ? '/sell' : '/sell/join') : '/sellers'

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="overflow-hidden border-b border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pt-12 pb-16 lg:grid-cols-[1.1fr_1fr] lg:px-6 lg:pt-20 lg:pb-24">
          <div className="flex flex-col gap-6">
            <span className="eyebrow">Local food · New Brunswick</span>
            <h1 className="text-[44px]! leading-[1.02]! tracking-[-0.015em]! sm:text-[56px]! lg:text-[68px]!">Local food, straight from the boat and the field.</h1>
            <p className="m-0 max-w-[540px] text-[19px] leading-relaxed text-muted">
              Local Root connects New Brunswick fishers and farmers with the people who eat their food. Find it on a map, order for pickup, and scan any label to see
              exactly where it came from.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/shop" className="btn px-7! sm:w-auto!">
                Shop local food <ArrowRight />
              </Link>
              <Link to={sellHref} className="btn alt px-7! sm:w-auto!">
                Sell on Local Root
              </Link>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-[15px] text-muted">
              {['Free for buyers', 'Pay at pickup', 'Every seller checked'].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check className="size-4 text-kelp" strokeWidth={2.6} /> {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-0 rounded-[28px] bg-gradient-to-br from-tide-soft to-kelp-soft lg:-inset-8" aria-hidden />
            <ExampleLabel />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 lg:px-6 lg:py-24">
        <div className="mb-10 flex max-w-[620px] flex-col gap-3">
          <span className="eyebrow">How it works</span>
          <h2 className="text-[34px]! leading-tight lg:text-[42px]!">From the wharf or the farm to your table in three steps</h2>
        </div>
        <ol className="m-0 grid list-none gap-5 p-0 md:grid-cols-3">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title} className="card gap-4! p-6!">
              <div className="flex items-center justify-between">
                <span className="grid size-12 place-items-center rounded-xl bg-kelp-soft text-kelp">
                  <Icon className="size-6" />
                </span>
                <span className="font-display text-[40px] leading-none font-bold text-line-strong">{i + 1}</span>
              </div>
              <h3 className="font-display text-[22px]!">{title}</h3>
              <p className="m-0 text-[16px] text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <ImpactCounter />

      {/* Labels */}
      <section className="bg-ink text-surface">
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-16 lg:grid-cols-2 lg:px-6 lg:py-24">
          <div className="flex flex-col gap-5">
            <span className="eyebrow text-[#6cc797]!">Trust you can scan</span>
            <h2 className="text-[34px]! leading-tight lg:text-[42px]!">Know it’s really local, not just labelled local</h2>
            <p className="m-0 text-[18px] leading-relaxed opacity-80">
              Every Local Root label is a one-time code tied to one seller and one batch. When you scan it, Local Root checks the code on the spot and tells you if
              something is off: a copied label, a made-up code, or food that should have been sold weeks ago.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/verify" className="btn px-7! sm:w-auto!">
                <ShieldCheck /> Check a label
              </Link>
              <Link to="/about#labels" className="btn ghost px-5! text-surface! hover:bg-white/10! sm:w-auto!">
                How labels work
              </Link>
            </div>
          </div>
          <ul className="m-0 grid list-none gap-3 p-0">
            {[
              ['Verified', 'Real label, right seller, right batch', 'bg-[#6cc797]'],
              ['Copied', 'A real label scanned on too many phones or too far from the sale', 'bg-[#e3c64b]'],
              ['Not a Local Root label', 'A code we never issued', 'bg-[#f08080]'],
            ].map(([t, d, dot]) => (
              <li key={t} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/5 p-5">
                <i className={`mt-1.5 size-3 flex-none rounded-full ${dot}`} />
                <div>
                  <b className="text-[17px]">{t}</b>
                  <p className="m-0 text-[15px] opacity-75">{d}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Sellers */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 lg:px-6 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <span className="eyebrow">For fishers and farmers</span>
            <h2 className="text-[34px]! leading-tight lg:text-[42px]!">Sell to your neighbours without giving up your day</h2>
            <p className="m-0 text-[18px] leading-relaxed text-muted">
              Local Root is the simplest way to sell direct: one set of labels for everything you sell, a fair price you can see before you set yours, and buyers who
              come to you.
            </p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {SELLER_POINTS.map((t) => (
                <li key={t} className="flex items-start gap-3 text-[16px]">
                  <span className="mt-0.5 grid size-5 flex-none place-items-center rounded-full bg-kelp text-on-accent">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
            <Link to={sellHref} className="btn w-fit! px-7!">
              Start selling <ArrowRight />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { Icon: ChartLine, title: 'Fair price, every day', text: 'The Local Root Price Index shows the local range for each product, worked out every night.' },
              { Icon: Tag, title: 'Labels for everything', text: 'Print them free on sticker paper, or get a roll from us. They work for lobster, potatoes or honey. Scan one and you’re live.' },
              { Icon: Phone, title: 'Buyers call you', text: 'Show your number if you want to. Hide it and buyers order through Local Root instead.' },
              { Icon: BadgeCheck, title: 'A verified badge', text: 'Your licence or farm registration is checked once, then shown on every label.' },
            ].map(({ Icon, title, text }) => (
              <div key={title} className="card gap-3! p-5!">
                <Icon className="size-6 text-tide" />
                <h3 className="text-[17px]!">{title}</h3>
                <p className="m-0 text-[15px] text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-16 lg:grid-cols-[1fr_1.6fr] lg:px-6 lg:py-24">
          <div className="flex flex-col gap-3">
            <span className="eyebrow">Questions</span>
            <h2 className="text-[34px]! leading-tight lg:text-[42px]!">Good to know</h2>
            <p className="m-0 text-[16px] text-muted">
              Something else? <Link to="/contact">Get in touch</Link>.
            </p>
          </div>
          <div className="flex flex-col">
            {FAQ.map(([q, a]) => (
              <details key={q} className="faq group border-b border-line py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold">
                  {q}
                  <span className="text-[22px] leading-none text-muted transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="m-0 pb-5 text-[16px] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="mx-auto max-w-[1200px] px-4 py-16 lg:px-6 lg:py-20">
        <div className="flex flex-col items-start justify-between gap-6 rounded-[24px] bg-kelp-strong p-8 text-white lg:flex-row lg:items-center lg:p-12">
          <div className="flex flex-col gap-2">
            <h2 className="text-[30px]! leading-tight text-white lg:text-[36px]!">See what’s fresh near you today</h2>
            <p className="m-0 text-[17px] opacity-85">No account needed to look around.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/shop" className="btn bg-white! px-7! text-ink! sm:w-auto!">
              Shop local food
            </Link>
            <Link to="/try" className="btn ghost px-6! text-white! hover:bg-white/10! sm:w-auto!">
              Try the demo accounts
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}

/**
 * The real example label, read from its batch so it always matches the label
 * page: Marc's catch follows the seasons (smelt in winter, snow crab in spring,
 * lobster in late summer). Reading the batch doesn't count as a scan. Until it
 * loads, or if the example data is gone, it shows what is true all year.
 */
function ExampleLabel() {
  const batch = useBatch(EXAMPLE_LABEL.batchId).data
  const product = useProducts().data?.find((p) => p.slug === batch?.product_id)
  const name = product?.name ?? 'Marc’s latest catch'
  const caught = batch ? [batch.origin_text, batch.source_text].filter(Boolean).join(' · ') : 'Marie-Claire II'
  const landed = batch ? `${batch.when_text ?? whenText(batch.caught_or_harvested_at)} · ${batch.pickup_place}` : 'Pointe-du-Chêne wharf'
  return (
    <div className="card relative gap-4! rounded-[20px]! p-6! shadow-pop!" aria-label={`Example: a verified label on ${name.toLowerCase()}`}>
      <div className="flex items-center gap-4">
        <div className="tile sea size-[72px]!">
          <ProductIcon icon={product?.icon ?? 'fish'} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="badge">
            <BadgeCheck /> Verified local catch
          </span>
          <b className="font-display text-[24px] leading-none">{name}</b>
          <span className="mono small">{EXAMPLE_LABEL.code}</span>
        </div>
      </div>
      <ol className="timeline">
        <li>
          <div>
            <b>Caught</b>
            <span>{caught}</span>
          </div>
        </li>
        <li>
          <div>
            <b>Landed</b>
            <span>{landed}</span>
          </div>
        </li>
        <li className="todo">
          <div>
            <b>With you</b>
            <span>After pickup</span>
          </div>
        </li>
      </ol>
      <div className="flex items-center justify-between border-t border-line pt-4">
        <span className="small">Scanned with a phone camera</span>
        <Link to={`/l/${EXAMPLE_LABEL.code}`} className="link text-[14px]!">
          Open this label →
        </Link>
      </div>
    </div>
  )
}
