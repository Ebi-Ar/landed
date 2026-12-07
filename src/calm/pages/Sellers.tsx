import { Link } from 'react-router-dom'
import { BadgeCheck, ChartLine, Check, MapPin, QrCode, Tag } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useAuth } from '@/lib/auth'
import { money } from '@/lib/format'
import { usePriceIndex } from '@/lib/queries'
import { useTitle } from '@/lib/title'
import { CoastMap } from '../CoastMap'
import { OutlineLink, PillLink } from '../CalmPublicLayout'

const STEPS = [
  {
    title: 'Apply',
    when: 'About five minutes',
    text: 'Tell us what you sell. Add your fishing licence and boat, or your farm registration: type the number or take a photo. No farm registration? Join as a small producer.',
  },
  { title: 'Get verified', when: 'Once', text: 'Our team checks your documents once. Then you get a verified badge and your own labels: print them free or get a roll.' },
  { title: 'List a batch', when: 'Each batch', text: 'Scan a blank label, pick the product, enter the amount and price, and take a photo. Local Root checks it and puts you on the map.' },
  { title: 'Meet your buyers', when: 'Each order', text: 'Buyers order for pickup and pay you directly. You confirm, mark it ready, and hand it over.' },
]

const BENEFITS = [
  {
    Icon: ChartLine,
    title: 'Know the fair price',
    text: 'The Price Index shows today’s local range for what you sell, from real sales and price reports, so you never undersell.',
    link: ['/prices', 'See today’s prices →'],
  },
  {
    Icon: MapPin,
    title: 'Buyers come to you',
    text: 'Switch on “I’m here now” at the wharf or the stand. Nearby buyers see your pin with a green ring and can call or order.',
    link: ['/shop', 'See the buyer map →'],
  },
  {
    Icon: Tag,
    title: 'Labels that protect you',
    text: 'Every batch carries your own labels. Copies and fakes are flagged the moment someone scans them.',
    link: ['/verify', 'Try a label →'],
  },
] as const

const DASHBOARD = [
  'One list of today’s pickups, with who is coming and when',
  'Followers get an email when you list something new',
  'List seconds at a lower price, without pulling down your fair price',
  'Works on a laptop too, for everything except scanning labels and photos',
]

const FAQ: Array<[string, string]> = [
  ['What does it cost?', 'Listing on Local Root is free. You keep everything the buyer pays you.'],
  [
    'How do labels work?',
    'Once you’re verified, you print your own Local Root labels, or we send you a roll. Stick one on each batch and scan it when you list. Buyers scan it to see it’s really yours, and copies get flagged.',
  ],
  ['Do I have to show my home address?', 'No. You can use a pickup spot instead, such as a wharf, a farm stand or a parking lot. Your exact location then stays private.'],
  ['What can I sell?', 'Seafood and fish in season, vegetables, fruit, eggs, honey, maple and other foods that New Brunswick rules let you sell direct to the public. We match each listing to the season and to your licence or registration.'],
  ['Can I sell my seconds?', 'Yes. Bruised, odd-shaped or marked produce, and lobster missing a claw, can go on Local Root as Seconds at a lower price. Buyers see a Seconds badge and can look for them, and seconds sales don’t pull down the fair price for your regular batches.'],
  ['Do I need a smartphone?', 'Yes, to scan labels and take batch photos. Everything else works on a laptop too.'],
]

export default function Sellers() {
  useTitle('Sell on Local Root')
  const { userId, isSeller } = useAuth()
  const apply = userId ? (isSeller ? '/sell' : '/sell/join') : '/signup?role=seller'
  const applyText = isSeller ? 'Open your dashboard' : 'Apply to sell'

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1392px] flex-col px-3 lg:px-6">
        {/* Hero */}
        <section className="mt-2 grid gap-3 lg:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col justify-center gap-6 rounded-[32px] bg-surface p-7 sm:p-10 lg:rounded-[36px] lg:p-14">
            <span className="eyebrow">For fishers and farmers</span>
            <h1 className="text-[40px]! leading-[1.03]! tracking-[-0.04em]! sm:text-[52px]! lg:text-[56px]!">Sell your catch and harvest straight to the people who eat it</h1>
            <p className="m-0 text-[18px] leading-relaxed text-muted">
              Local Root gives you a spot on the map, a fair local price for everything you sell, and labels that prove your food is yours.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <PillLink to={apply}>{applyText}</PillLink>
              <OutlineLink to="/try">Try the seller demo</OutlineLink>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-[14.5px] font-medium text-muted">
              {['Free to list', 'You keep everything the buyer pays', 'About five minutes to apply'].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="size-4 text-kelp" strokeWidth={2.6} /> {t}
                </li>
              ))}
            </ul>
          </div>
          <CoastMap
            pins={[
              { x: 520, y: 330, icon: 'fish', selected: true },
              { x: 250, y: 470, icon: 'carrot', open: true },
              { x: 700, y: 470, icon: 'shell' },
              { x: 170, y: 230, icon: 'honey' },
            ]}
            label="Your pin on the coast map, with a green ring while you’re there"
            className="min-h-[520px] rounded-[32px] lg:min-h-[640px] lg:rounded-[36px]"
          >
            <div className="absolute inset-x-4 top-4 flex flex-col gap-3 sm:inset-x-auto sm:left-6 sm:top-6 sm:w-[300px]">
              <div className="flex items-center gap-3 rounded-[22px] bg-surface p-4 shadow-pop">
                <div className="min-w-0 flex-1">
                  <span className="small font-medium">Your spot · here now</span>
                  <b className="block text-[17px] font-semibold">I’m here now</b>
                  <span className="small">Buyers nearby see a green ring on your pin.</span>
                </div>
                <span aria-hidden className="relative h-8 w-[52px] flex-none rounded-full bg-kelp">
                  <i className="absolute top-1 right-1 size-6 rounded-full bg-white" />
                </span>
              </div>
            </div>
            <div className="absolute inset-x-4 bottom-4 flex flex-col gap-3 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[300px]">
              <FairPriceCard />
              <div className="flex items-center gap-3 rounded-[22px] bg-[#13211c] p-4 text-white shadow-pop">
                <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-white text-[#13211c]">
                  <QrCode className="size-6" />
                </span>
                <div>
                  <b className="mono block text-[15px]">LR-8F3K2Q</b>
                  <span className="flex items-center gap-1 text-[13.5px] text-white/75">
                    <BadgeCheck className="size-4 text-[#8fdcb2]" /> Your label · verified
                  </span>
                </div>
              </div>
            </div>
          </CoastMap>
        </section>

        {/* Steps */}
        <section className="pt-16 lg:pt-24">
          <div className="mb-8 flex max-w-[640px] flex-col gap-3 px-2">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">How selling works</h2>
            <p className="m-0 text-[17px] text-muted">Four steps, and you only do the first two once.</p>
          </div>
          <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ title, when, text }, i) => (
              <li key={title} className="flex flex-col gap-3 rounded-[28px] bg-surface p-7">
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-full bg-kelp text-[17px] font-semibold text-on-accent">{i + 1}</span>
                  <span className="rounded-full bg-surface-2 px-3 py-1 text-[13px] font-medium text-muted">{when}</span>
                </div>
                <h3 className="mt-2 text-[22px]!">{title}</h3>
                <p className="m-0 text-[15.5px] leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Benefits */}
        <section className="mt-4 grid gap-4 md:grid-cols-3">
          {BENEFITS.map(({ Icon, title, text, link }) => (
            <div key={title} className="flex flex-col gap-3 rounded-[28px] bg-surface p-7">
              <span className="grid size-12 place-items-center rounded-2xl bg-tide-soft text-tide">
                <Icon className="size-6" />
              </span>
              <h3 className="mt-1 text-[21px]!">{title}</h3>
              <p className="m-0 flex-1 text-[15.5px] leading-relaxed text-muted">{text}</p>
              <Link to={link[0]} className="text-[15px] font-semibold no-underline">
                {link[1]}
              </Link>
            </div>
          ))}
        </section>

        {/* Dashboard */}
        <section className="mt-16 grid gap-8 rounded-[36px] bg-kelp p-7 text-white sm:p-10 lg:mt-24 lg:grid-cols-2 lg:items-center lg:p-14">
          <div className="flex flex-col gap-5">
            <span className="eyebrow text-[#a8dcbd]!">Your dashboard</span>
            <h2 className="text-[34px]! leading-tight text-white lg:text-[44px]!">Everything you need, on the phone in your pocket</h2>
            <PillLink to="/try" light className="w-fit">
              Try the seller demo
            </PillLink>
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {DASHBOARD.map((t) => (
              <li key={t} className="flex items-start gap-3 rounded-[22px] bg-white/[0.08] p-5 text-[16px] text-white/90">
                <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ */}
        <section className="grid gap-8 pt-16 lg:grid-cols-[1fr_1.6fr] lg:pt-24">
          <div className="flex flex-col gap-4 px-2">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">Seller questions</h2>
            <div className="mt-2 flex flex-col gap-3 rounded-[28px] bg-surface p-6 lg:max-w-[360px]">
              <b className="text-[17px] font-semibold">Something else?</b>
              <p className="m-0 text-[15.5px] text-muted">Ask us anything. A person reads every message.</p>
              <OutlineLink to="/contact" className="w-fit min-h-[46px]!">
                Contact us
              </OutlineLink>
            </div>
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
            <PillLink to={apply} className="mt-6 w-fit">
              {applyText}
            </PillLink>
          </div>
        </section>
      </div>
    </PublicLayout>
  )
}

/** Today's fair range for the product with the most price data, from the real Price Index. */
function FairPriceCard() {
  const { summary } = usePriceIndex()
  const top = summary ? Object.values(summary).sort((a, b) => b.sales + b.reports - (a.sales + a.reports))[0] : undefined
  if (!top) return null
  return (
    <Link to={`/prices/${top.product.slug}`} className="flex flex-col gap-1 rounded-[22px] bg-surface p-4 text-ink! no-underline shadow-pop">
      <span className="small font-medium">Fair local range · {top.product.short_name.toLowerCase()}</span>
      <b className="text-[26px] leading-tight font-semibold tracking-[-0.03em]">
        {money(top.low)}–{money(top.high)}
        <span className="text-[15px] font-medium text-muted"> /{top.product.unit}</span>
      </b>
      <span className="flex items-center gap-1.5 text-[14px] font-medium text-kelp">
        <Check className="size-4" strokeWidth={2.6} /> Price yours inside it for a Fair price badge
      </span>
    </Link>
  )
}
