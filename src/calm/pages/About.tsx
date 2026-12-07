import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, QrCode, ShoppingBag, Store, Users } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useTitle } from '@/lib/title'
import { CoastMap } from '../CoastMap'
import { OutlineLink, PillLink } from '../CalmPublicLayout'

const WHAT_WE_DO = [
  { Icon: ShoppingBag, title: 'For buyers', text: 'Find what’s for sale on a map, order for pickup, and pay the seller directly.' },
  { Icon: Store, title: 'For sellers', text: 'A spot on the map, a fair local price for everything you sell, and one order list for every customer.' },
  { Icon: Users, title: 'For everyone', text: 'Every batch carries a Local Root label, so anyone can check where their food came from, even at a market stall or on a restaurant menu.' },
]

const LABEL_STEPS: Array<[string, ReactNode]> = [
  [
    'A random code on a QR sticker',
    <>
      Each label is <code>LR-</code> plus six characters. The QR code only links to the label page on Local Root.
    </>,
  ],
  ['Each label belongs to one seller', 'Verified sellers print their own labels or get a printed roll from us. Nobody else can activate them.'],
  [
    'Every batch is checked',
    'The seller is approved, the product is in season and matches their licence or registration, the amount is realistic, and the photo was taken in the app. If anything doesn’t add up, a person reviews it.',
  ],
  [
    'Every scan is checked too',
    'You get a warning for codes we never issued, labels scanned on too many phones, scans far from where the food was sold, and scans long after the food should be gone.',
  ],
  ['Your privacy stays yours', 'A scan records only an approximate town and a scrambled device id, never your exact location or who you are.'],
]

export default function About() {
  useTitle('About')
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1392px] flex-col px-3 lg:px-6">
        {/* Hero */}
        <section className="mt-2 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
          <div className="flex flex-col justify-center gap-6 rounded-[32px] bg-surface p-7 sm:p-10 lg:rounded-[36px] lg:p-14">
            <span className="eyebrow">About Local Root</span>
            <h1 className="text-[40px]! leading-[1.03]! tracking-[-0.04em]! sm:text-[52px]! lg:text-[56px]!">Food from here, for the people who live here</h1>
            <p className="m-0 text-[18px] leading-relaxed text-muted">
              New Brunswick lands some of the best seafood in the world and grows a lot of good food. Most of it leaves the province, and the people who live next to the
              wharf often can’t tell what’s local in their own grocery store. Local Root fixes that.
            </p>
          </div>
          <CoastMap
            pins={[
              // The five example sellers, roughly where they are.
              { x: 545, y: 310, icon: 'fish', open: true },
              { x: 450, y: 480, icon: 'carrot', open: true },
              { x: 425, y: 170, icon: 'shell' },
              { x: 230, y: 240, icon: 'apple' },
              { x: 700, y: 420, icon: 'shell', open: true },
            ]}
            label="Map of the coast near Shediac, where Local Root is starting"
            className="min-h-[320px] rounded-[32px] lg:min-h-[520px] lg:rounded-[36px]"
          >
            <span className="absolute bottom-5 left-5 rounded-full bg-surface px-4 py-2.5 text-[14.5px] font-semibold shadow-pop">Starting in southeast New Brunswick</span>
          </CoastMap>
        </section>

        {/* What we do */}
        <section className="pt-16 lg:pt-24">
          <h2 className="mb-8 px-2 text-[34px]! leading-tight lg:text-[44px]!">What we do</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {WHAT_WE_DO.map(({ Icon, title, text }) => (
              <div key={title} className="flex flex-col gap-3 rounded-[28px] bg-surface p-7">
                <span className="grid size-12 place-items-center rounded-2xl bg-kelp-soft text-kelp">
                  <Icon className="size-6" />
                </span>
                <h3 className="mt-1 text-[21px]!">{title}</h3>
                <p className="m-0 text-[16px] leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How labels work */}
        <section id="labels" className="scroll-mt-28 pt-16 lg:pt-24">
          <div className="mb-8 flex max-w-[640px] flex-col gap-3 px-2">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">How labels work</h2>
            <p className="m-0 text-[17px] text-muted">A small sticker that proves who caught or grew the food, and warns you when something is off.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
            <div className="flex flex-col items-center justify-center gap-6 rounded-[32px] bg-[#13211c] p-10 text-white">
              <div className="flex w-full max-w-[260px] flex-col items-center gap-3 rounded-[26px] bg-white p-6 text-[#13211c]">
                <span className="text-[15px] font-semibold tracking-[-0.01em]">Local Root</span>
                <QrCode className="size-28" strokeWidth={1.4} />
                <b className="mono text-[18px]">LR-8F3K2Q</b>
                <span className="text-[13.5px] text-[#5f6e68]">Scan to see who caught it</span>
              </div>
              <PillLink to="/verify" light>
                Check a label now
              </PillLink>
            </div>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {LABEL_STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-4 rounded-[24px] bg-surface p-5 sm:p-6">
                  <span className="grid size-9 flex-none place-items-center rounded-full bg-kelp-soft text-[15px] font-semibold text-kelp">{i + 1}</span>
                  <div className="flex flex-col gap-1">
                    <b className="text-[17px] font-semibold">{title}</b>
                    <p className="m-0 text-[15.5px] leading-relaxed text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Fair prices */}
        <section className="mt-16 grid gap-8 rounded-[36px] bg-surface p-7 sm:p-10 lg:mt-24 lg:grid-cols-2 lg:items-center lg:p-14">
          <div className="flex flex-col gap-4">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">Fair prices</h2>
            <p className="m-0 text-[17px] leading-relaxed text-muted">
              The Local Root Price Index shows a fair range for each product, worked out every night from sales on Local Root and price reports from local sellers and
              buyers. Each range is the middle 80% of prices from the last two weeks. Listings inside the range get a “Fair price” badge.
            </p>
            <Link to="/prices" className="text-[16px] font-semibold no-underline">
              See today’s prices →
            </Link>
          </div>
          <div className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-6 sm:p-8" aria-hidden>
            <div className="flex items-center justify-between">
              <b className="text-[17px] font-semibold">Example price</b>
              <span className="badge fresh">Fair price</span>
            </div>
            <div className="relative pt-7">
              <div className="flex h-4 overflow-hidden rounded-full">
                <span className="w-[10%] bg-line-strong" />
                <span className="w-[80%] bg-kelp" />
                <span className="w-[10%] bg-line-strong" />
              </div>
              <span className="absolute top-0 left-[48%] flex -translate-x-1/2 flex-col items-center">
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-[12.5px] font-semibold text-surface">Yours</span>
                <i className="mt-0.5 h-5 w-0.5 bg-ink" />
              </span>
            </div>
            <div className="grid grid-cols-[10%_80%_10%] text-center text-[13px] text-muted">
              <span>Low</span>
              <span className="font-medium text-kelp">Middle 80% of prices</span>
              <span>High</span>
            </div>
          </div>
        </section>

        {/* Example data */}
        <section id="preview" className="mt-4 grid scroll-mt-28 gap-8 rounded-[36px] bg-kelp-soft p-7 sm:p-10 lg:grid-cols-2 lg:items-center lg:p-14">
          <div className="flex flex-col gap-4">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">Why you see example data</h2>
            <p className="m-0 text-[17px] leading-relaxed text-ink/80">
              Local Root works end to end today: accounts, the map, orders, labels and the price index are all real. While we sign up our first fishers and farmers, the
              sellers, listings and prices are examples, based on what local food really sells for in season.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {['Example orders are never filled and no payment is ever taken', 'The examples reset every morning, so the site always shows a normal day'].map((t) => (
              <div key={t} className="flex items-start gap-3 rounded-[22px] bg-surface p-5 text-[16px]">
                <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-kelp text-on-accent">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
                {t}
              </div>
            ))}
            <PillLink to="/try" className="mt-2 w-fit">
              Try the example accounts
            </PillLink>
          </div>
        </section>

        {/* Who we are */}
        <section className="mt-4 flex flex-col gap-5 rounded-[36px] bg-[#13211c] p-7 text-white sm:p-10 lg:p-14">
          <span className="eyebrow text-[#8fdcb2]!">Who we are</span>
          <h2 className="max-w-[760px] text-[32px]! leading-tight text-white lg:text-[42px]!">Built in New Brunswick by a small team of developers and food people</h2>
          <p className="m-0 max-w-[680px] text-[17px] leading-relaxed text-white/75">
            We’re starting in southeast New Brunswick and growing from there. Fishers, farmers, restaurants and partners who want to work with us can get in touch.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <PillLink to="/contact" light>
              Get in touch
            </PillLink>
            <OutlineLink to="/sellers" light>
              Sell on Local Root
            </OutlineLink>
          </div>
        </section>
      </div>
    </PublicLayout>
  )
}
