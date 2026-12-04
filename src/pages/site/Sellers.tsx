import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, ChartLine, ClipboardCheck, Phone, ShoppingBag, Tag } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/title'

const STEPS = [
  { Icon: ClipboardCheck, title: 'Apply', text: 'Tell us what you sell and add your fishing licence and boat, or your farm registration: type the number or take a photo. No farm registration? Join as a small producer. It takes about five minutes.' },
  { Icon: BadgeCheck, title: 'Get verified', text: 'The Local Root team checks your documents once. You get a verified badge and your labels: print them free, or get a roll from us.' },
  { Icon: Tag, title: 'List a batch', text: 'Scan a blank label, pick the product, enter the amount and price, take a photo. Local Root checks it and puts you on the map.' },
  { Icon: ShoppingBag, title: 'Meet your buyers', text: 'Buyers order for pickup and pay you directly. You confirm, mark it ready, and hand it over.' },
]

const FAQ: Array<[string, string]> = [
  ['What does it cost?', 'Listing on Local Root is free. You keep everything the buyer pays you.'],
  ['What can I sell?', 'Seafood and fish in season, vegetables, fruit, eggs, honey, maple and other foods that New Brunswick rules let you sell direct to the public. We match each listing to the season and to your licence or registration.'],
  ['Can I sell my seconds?', 'Yes. Bruised, odd-shaped or marked produce, and lobster missing a claw, can go on Local Root as Seconds at a lower price. Buyers see a Seconds badge and can look for them, and seconds sales don’t pull down the fair price for your regular batches.'],
  ['Do I have to show my home address?', 'No. You can use a pickup spot instead, such as a wharf, a farm stand or a parking lot. Your exact location then stays private.'],
  ['Do I need a smartphone?', 'Yes, to scan labels and take batch photos. Everything else works on a laptop too.'],
]

export default function Sellers() {
  useTitle('Sell on Local Root')
  const { userId, isSeller } = useAuth()
  const apply = userId ? (isSeller ? '/sell' : '/sell/join') : '/signup?role=seller'
  const applyText = isSeller ? 'Open your dashboard' : 'Apply to sell'

  return (
    <PublicLayout>
      <section className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pt-12 pb-16 lg:px-6 lg:pt-20 lg:pb-20">
          <span className="eyebrow">For fishers and farmers</span>
          <h1 className="max-w-[820px] text-[42px]! leading-[1.04]! lg:text-[60px]!">Sell your catch and harvest straight to the people who eat it</h1>
          <p className="m-0 max-w-[640px] text-[19px] leading-relaxed text-muted">
            Local Root gives you a spot on the map, a fair local price for everything you sell, and labels that prove your food is yours. Free to list.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to={apply} className="btn px-7! sm:w-auto!">
              {applyText} <ArrowRight />
            </Link>
            <Link to="/try" className="btn alt px-7! sm:w-auto!">
              Try the seller demo
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-16 lg:px-6 lg:py-20">
        <h2 className="mb-8 text-[32px]! lg:text-[38px]!">How selling works</h2>
        <ol className="m-0 grid list-none gap-5 p-0 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title} className="card gap-3! p-6!">
              <span className="grid size-11 place-items-center rounded-xl bg-kelp-soft text-kelp">
                <Icon className="size-5" />
              </span>
              <span className="small font-semibold">Step {i + 1}</span>
              <h3 className="font-display text-[21px]!">{title}</h3>
              <p className="m-0 text-[15.5px] text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] gap-5 px-4 py-16 md:grid-cols-3 lg:px-6 lg:py-20">
          {[
            { Icon: ChartLine, title: 'Know the fair price', text: 'The Local Root Price Index shows today’s local range for each product, from real sales and price reports, so you never undersell.' },
            { Icon: Phone, title: 'Buyers come to you', text: 'Switch on “I’m here now” when you’re at the wharf or the stand. Nearby buyers see a filled pin and can call or order.' },
            { Icon: Tag, title: 'Labels that protect you', text: 'Copies and fakes get flagged the moment someone scans them, so nobody can pass off their food as yours.' },
          ].map(({ Icon, title, text }) => (
            <div key={title} className="flex flex-col gap-3">
              <Icon className="size-7 text-tide" />
              <h3 className="font-display text-[22px]!">{title}</h3>
              <p className="m-0 text-[16px] text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-[1200px] gap-10 px-4 py-16 lg:grid-cols-[1fr_1.6fr] lg:px-6 lg:py-20">
        <h2 className="text-[32px]! lg:text-[38px]!">Seller questions</h2>
        <div className="flex flex-col">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-line py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold">
                {q}
                <span className="text-[22px] leading-none text-muted transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="m-0 pb-5 text-[16px] leading-relaxed text-muted">{a}</p>
            </details>
          ))}
          <Link to={apply} className="btn mt-8 w-fit! px-7!">
            {applyText} <ArrowRight />
          </Link>
        </div>
      </section>
    </PublicLayout>
  )
}
