import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/title'
import { OutlineLink, PillLink } from '../CalmPublicLayout'

const BUYERS = [
  'Browse the map and today’s market prices',
  'Order for pickup and pay the seller directly',
  'No sign-up fee, no service fee, no markup',
  'Check any label',
]

const SELLERS = [
  'List as many batches as you like',
  'You keep everything the buyer pays you',
  'Print your own labels free, or get a printed roll',
  'Your spot on the map, fair prices and one order list',
]

const FAQ: Array<[string, string]> = [
  ['How do I pay for my food?', 'You pay the seller directly when you pick it up, the way you would at the wharf or the farm stand. Local Root doesn’t take your card.'],
  ['Does Local Root take a cut of my sales?', 'No. Buyers pay you directly and you keep all of it.'],
  ['Will sellers have to pay later?', 'Listing is free during the pilot. If we add paid options for sellers later, we’ll tell every seller well ahead. Nothing is charged without your OK.'],
]

/** What Local Root costs: free for buyers, free for sellers during the pilot. */
export default function Pricing() {
  useTitle('Pricing')
  const { userId, isSeller } = useAuth()
  const apply = userId ? (isSeller ? '/sell' : '/sell/join') : '/signup?role=seller'
  const applyText = isSeller ? 'Open your dashboard' : 'Apply to sell'

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1392px] flex-col px-3 lg:px-6">
        <section className="mt-2 flex flex-col gap-5 rounded-[32px] bg-surface p-7 sm:p-10 lg:rounded-[36px] lg:p-14">
          <span className="eyebrow">Pricing</span>
          <h1 className="max-w-[760px] text-[40px]! leading-[1.03]! tracking-[-0.04em]! sm:text-[52px]! lg:text-[56px]!">What Local Root costs</h1>
          <p className="m-0 max-w-[640px] text-[18px] leading-relaxed text-muted">
            Nothing, right now. Buying is free, and listing is free for fishers and farmers while we start out in southeast New Brunswick.
          </p>
        </section>

        <section className="mt-4 grid gap-4 md:grid-cols-2">
          <Plan who="For buyers" price="Free" note="Families, neighbours and anyone who wants local food" points={BUYERS}>
            <PillLink to="/shop" className="w-fit">
              Open the shop
            </PillLink>
          </Plan>
          <Plan who="For sellers" price="Free" note="During the pilot, for fishers, farmers and small producers" points={SELLERS} dark>
            <div className="flex flex-col gap-3 sm:flex-row">
              <PillLink to={apply} light className="w-fit">
                {applyText}
              </PillLink>
              <OutlineLink to="/sellers" light className="w-fit">
                How selling works
              </OutlineLink>
            </div>
          </Plan>
        </section>

        <section className="grid gap-8 pt-16 lg:grid-cols-[1fr_1.6fr] lg:pt-24">
          <div className="flex flex-col gap-4 px-2">
            <h2 className="text-[34px]! leading-tight lg:text-[44px]!">Pricing questions</h2>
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
      </div>
    </PublicLayout>
  )
}

function Plan({ who, price, note, points, dark, children }: { who: string; price: string; note: string; points: string[]; dark?: boolean; children: ReactNode }) {
  return (
    <div className={dark ? 'flex flex-col gap-5 rounded-[32px] bg-kelp p-7 text-white sm:p-10' : 'flex flex-col gap-5 rounded-[32px] bg-surface p-7 sm:p-10'}>
      <span className={dark ? 'eyebrow text-[#a8dcbd]!' : 'eyebrow'}>{who}</span>
      <div className="flex flex-col gap-1">
        <b className={dark ? 'text-[48px] leading-none font-semibold tracking-[-0.04em] text-white' : 'text-[48px] leading-none font-semibold tracking-[-0.04em]'}>{price}</b>
        <span className={dark ? 'text-[15.5px] text-white/75' : 'text-[15.5px] text-muted'}>{note}</span>
      </div>
      <ul className="m-0 flex flex-1 list-none flex-col gap-3 p-0">
        {points.map((t) => (
          <li key={t} className="flex items-start gap-3 text-[16px]">
            <span className={dark ? 'mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-[var(--mint)] text-[#13211c]' : 'mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-kelp text-on-accent'}>
              <Check className="size-3.5" strokeWidth={3} />
            </span>
            {t}
          </li>
        ))}
      </ul>
      {children}
    </div>
  )
}
