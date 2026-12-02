import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, Handshake, LifeBuoy, Store } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage, supabase } from '@/lib/supabase'
import { useTitle } from '@/lib/title'

const TOPICS = [
  ['selling', 'Selling on Local Root'],
  ['order', 'Help with an order or my account'],
  ['partnership', 'Partnerships and press'],
  ['privacy', 'Privacy request'],
  ['other', 'Something else'],
] as const
type Topic = (typeof TOPICS)[number][0]
const isTopic = (v: string | null): v is Topic => TOPICS.some(([k]) => k === v)

const CARDS = [
  { Icon: Store, title: 'Selling on Local Root', text: 'Applying, labels, or adding a product to your listings.', topic: 'selling' },
  { Icon: LifeBuoy, title: 'Help with an order', text: 'Something went wrong with a pickup or your account.', topic: 'order' },
  { Icon: Handshake, title: 'Partnerships and press', text: 'Restaurants, markets, organizations and media.', topic: 'partnership' },
] as const

/** Contact form: messages land in the Admin inbox. */
export default function Contact() {
  useTitle('Contact')
  const auth = useAuth()
  const [params] = useSearchParams()
  const t = params.get('topic')
  const [topic, setTopic] = useState<Topic>(isTopic(t) ? t : 'other')
  const [name, setName] = useState(auth.profile?.full_name ?? '')
  const [email, setEmail] = useState(auth.email ?? '')
  const [message, setMessage] = useState('')
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('send_contact_message', { p_name: name, p_email: email, p_topic: topic, p_message: message })
      if (error) throw error
    },
  })

  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1080px] gap-10 px-4 pt-10 pb-16 lg:grid-cols-[1fr_1.2fr] lg:px-6 lg:pt-16">
        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-3">
            <span className="eyebrow">Contact</span>
            <h1 className="text-[36px]! lg:text-[44px]!">Talk to the Local Root team</h1>
            <p className="m-0 text-[18px] text-muted">We read every message and reply by email.</p>
          </header>
          <div className="flex flex-col gap-3">
            {CARDS.map(({ Icon, title, text, topic: k }) => (
              <button key={k} type="button" className="item items-center text-left" aria-pressed={topic === k} onClick={() => setTopic(k)}>
                <span className="grid size-10 flex-none place-items-center rounded-xl bg-kelp-soft text-kelp">
                  <Icon className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="text-[16px]">{title}</b>
                  <span className="small">{text}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {send.isSuccess ? (
          <div className="card items-start gap-3! self-start p-7!" role="status">
            <CheckCircle2 className="size-8 text-kelp" />
            <h2>Thanks, your message is in</h2>
            <p className="m-0 text-muted">We’ll reply to {email}. If it’s about an order that’s ready today, call the seller from your order page.</p>
          </div>
        ) : (
          <form
            className="card gap-4! self-start p-6! lg:p-7!"
            onSubmit={(e) => {
              e.preventDefault()
              send.mutate()
            }}
          >
            <label className="field">
              Topic
              <select value={topic} onChange={(e) => setTopic(e.target.value as Topic)}>
                {TOPICS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field">
                Your name
                <input required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field">
                Email
                <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            </div>
            <label className="field">
              Message
              <textarea required rows={6} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>
            {send.error && <Alert tone="bad">{errorMessage(send.error)}</Alert>}
            <button className="btn" disabled={send.isPending}>
              {send.isPending ? 'Sending…' : 'Send message'}
            </button>
            <p className="small m-0">We use your email only to reply to this message.</p>
          </form>
        )}
      </div>
    </PublicLayout>
  )
}
