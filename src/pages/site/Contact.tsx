import { Mail, Store, Handshake, LifeBuoy } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { mailto, SITE } from '@/lib/site'
import { useTitle } from '@/lib/title'

const TOPICS = [
  { Icon: Store, title: 'Selling on Landed', text: 'Questions about applying, labels or your listings.', subject: 'Selling on Landed' },
  { Icon: LifeBuoy, title: 'Help with an order', text: 'Something went wrong with a pickup or your account.', subject: 'Help with an order' },
  { Icon: Handshake, title: 'Partnerships and press', text: 'Restaurants, markets, organizations and media.', subject: 'Partnership' },
]

export default function Contact() {
  useTitle('Contact')
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[960px] flex-col gap-10 px-4 pt-10 pb-16 lg:px-6 lg:pt-16">
        <header className="flex max-w-[640px] flex-col gap-3">
          <span className="eyebrow">Contact</span>
          <h1 className="text-[36px]! lg:text-[44px]!">Talk to the Landed team</h1>
          <p className="m-0 text-[18px] text-muted">We read every message. Pick a topic so it reaches the right person, or write to us directly.</p>
        </header>
        <div className="grid gap-4 md:grid-cols-3">
          {TOPICS.map(({ Icon, title, text, subject }) => (
            <a key={title} href={mailto(subject)} className="item flex-col! gap-3! p-6!">
              <span className="grid size-11 place-items-center rounded-xl bg-kelp-soft text-kelp">
                <Icon className="size-5" />
              </span>
              <b className="font-display text-[20px]">{title}</b>
              <span className="small">{text}</span>
              <span className="link mt-auto">Email us →</span>
            </a>
          ))}
        </div>
        <div className="card flex-row! items-center gap-4! p-6!">
          <Mail className="size-6 flex-none text-tide" />
          <div className="flex min-w-0 flex-col">
            <span className="small">Email</span>
            <a href={mailto()} className="truncate text-[18px] font-semibold">
              {SITE.contactEmail}
            </a>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
