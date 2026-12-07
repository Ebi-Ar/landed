import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/title'
import { OutlineLink, PillLink } from '../CalmPublicLayout'
import { Questions } from '../Questions'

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

        <Questions title="Pricing questions" items={FAQ} />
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
