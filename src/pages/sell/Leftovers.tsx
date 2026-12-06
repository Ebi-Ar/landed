import { useState } from 'react'
import { Phone, Recycle, Truck } from 'lucide-react'
import { PendingNote } from '@/components/PendingNote'
import { Alert, ErrorNote, Loading, PageTitle } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { kgText } from '@/lib/buyers'
import { KINDS, kindInfo, useLeftoverAction, useLeftoverBoard, type Leftover, type LeftoverKind, type LeftoverRequest } from '@/lib/leftovers'
import { errorMessage } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { firstName, money, shortDate, telHref } from '@/lib/format'
import { cn } from '@/lib/cn'

const POST_STATUS: Record<Leftover['status'], [string, string]> = {
  open: ['On offer', ''],
  claimed: ['Taken', 'tide'],
  done: ['Gone to a farm', ''],
  withdrawn: ['Taken off', 'soon'],
}

/** Local Root delivers: the team sets the day and price by hand during the pilot. */
function DeliveryText({ fee, when }: { fee: number | null; when: string | null }) {
  if (fee != null && when) return <>Local Root delivers {when}, {money(fee)}, paid when it’s delivered.</>
  return <>Local Root will call you both to set the delivery day and price.</>
}

function Call({ name, phone }: { name: string; phone: string | null }) {
  if (!phone) return null
  return (
    <a className="btn sm kelp w-fit!" href={telHref(phone)}>
      <Phone /> Call {firstName(name)} · {phone}
    </a>
  )
}

/** How much went, then done. */
function DoneButton({ requestId, kg, label }: { requestId: number; kg: number; label: string }) {
  const act = useLeftoverAction()
  const toast = useToast()
  const [amount, setAmount] = useState(String(kg))
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        act.mutate(
          { name: 'complete_leftover', args: { p_request: requestId, p_kg: Number(amount) } },
          { onSuccess: () => toast('Done. Thanks for keeping it out of the dump.'), onError: (err) => toast(errorMessage(err)) },
        )
      }}
    >
      <label className="flex items-center gap-1.5 text-[14px]">
        About
        <input
          inputMode="decimal"
          aria-label="Kg that went"
          className="w-20 rounded-lg border border-line-strong bg-surface px-2 py-1.5 text-[15px]"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        kg
      </label>
      <button className="btn sm w-auto!" disabled={act.isPending}>
        {label}
      </button>
    </form>
  )
}

function PostForm({ sea, land }: { sea: boolean; land: boolean }) {
  const kinds = KINDS.filter((k) => (k.sea ? sea : land))
  const [kind, setKind] = useState<LeftoverKind>(kinds[0].kind)
  const [kg, setKg] = useState('')
  const [until, setUntil] = useState('')
  const [note, setNote] = useState('')
  const act = useLeftoverAction()
  const toast = useToast()
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        act.mutate(
          { name: 'post_leftover', args: { p_kind: kind, p_kg: Number(kg), p_ready_until: until || null, p_note: note } },
          {
            onSuccess: () => {
              setKg('')
              setUntil('')
              setNote('')
              toast('Posted. Farms nearby can ask for it now.')
            },
          },
        )
      }}
    >
      <h2>Post leftovers</h2>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="What you have">
        {kinds.map((k) => (
          <button key={k.kind} type="button" role="radio" aria-checked={kind === k.kind} className="opt" onClick={() => setKind(k.kind)}>
            <span className="r" />
            <span>
              {k.name}
              <small>{k.use}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">
          About how many kg
          <input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="100" required />
        </label>
        <label className="field">
          Gone by (optional)
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Note (optional)
        <textarea
          rows={2}
          maxLength={280}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={kindInfo(kind).sea ? 'Rinsed, in bins at the wharf. Keep cold.' : 'In crates by the barn. Any morning works.'}
        />
      </label>
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      <button className="btn" disabled={act.isPending}>
        {act.isPending ? 'Posting…' : 'Post it for farms'}
      </button>
    </form>
  )
}

function PostHead({ l, showSeller }: { l: Leftover; showSeller?: boolean }) {
  const info = kindInfo(l.kind)
  const [status, tone] = POST_STATUS[l.status]
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <b>{info.name}</b>
          <div className="small">
            {[
              `About ${kgText(Number(l.kg))}`,
              showSeller ? `${l.seller.display_name}${l.seller.area_label ? `, ${l.seller.area_label}` : ''}` : null,
              l.km != null && showSeller ? `${l.km} km away` : null,
              l.ready_until ? `Gone by ${shortDate(l.ready_until + 'T12:00:00')}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        {!showSeller && <span className={cn('badge flex-none', tone)}>{status}</span>}
      </div>
      {l.note && <p className="m-0 text-[15px]">{l.note}</p>}
      <div className="small">{info.use}</div>
    </>
  )
}

/** A request on my post: say yes or no, then call them or wait for the delivery. */
function RequestRow({ r, post }: { r: LeftoverRequest; post: Leftover }) {
  const act = useLeftoverAction()
  const toast = useToast()
  return (
    <li className="flex flex-col gap-1.5 border-t border-line pt-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <b className="text-[15px]">{r.farm.display_name}</b>
          <div className="small">
            {[r.farm.area_label, r.delivery ? 'Asked Local Root to deliver' : 'Will pick it up'].filter(Boolean).join(' · ')}
          </div>
        </div>
        <span className={cn('badge flex-none', r.status === 'accepted' || r.status === 'done' ? '' : r.status === 'requested' ? 'warn' : 'soon')}>
          {{ requested: 'Asked', accepted: 'You said yes', declined: 'You said no', cancelled: 'Cancelled', done: 'Done' }[r.status]}
        </span>
      </div>
      {r.note && <p className="m-0 text-[14px]">“{r.note}”</p>}
      {r.status === 'requested' && post.status === 'open' && (
        <div className="flex gap-2">
          <button
            className="btn sm kelp w-auto!"
            disabled={act.isPending}
            onClick={() =>
              act.mutate(
                { name: 'answer_leftover_request', args: { p_request: r.id, p_accept: true } },
                { onSuccess: () => toast(`${firstName(r.farm.display_name)} gets it. We told them.`), onError: (e) => toast(errorMessage(e)) },
              )
            }
          >
            Yes, it’s theirs
          </button>
          <button
            className="btn sm alt w-auto!"
            disabled={act.isPending}
            onClick={() =>
              act.mutate({ name: 'answer_leftover_request', args: { p_request: r.id, p_accept: false } }, { onError: (e) => toast(errorMessage(e)) })
            }
          >
            No
          </button>
        </div>
      )}
      {r.status === 'accepted' && (
        <>
          <div className="small">
            {r.delivery ? <DeliveryText fee={r.delivery_fee} when={r.delivery_when} /> : 'Call them to set a pickup time.'}
          </div>
          <Call name={r.farm.display_name} phone={r.farm.phone} />
          <DoneButton requestId={r.id} kg={Number(post.kg)} label={r.delivery ? 'It’s been picked up' : 'They picked it up'} />
        </>
      )}
      {r.status === 'done' && r.kg_moved != null && <div className="small">{kgText(Number(r.kg_moved))} went to their farm.</div>}
    </li>
  )
}

function MyPost({ l }: { l: Leftover }) {
  const act = useLeftoverAction()
  const toast = useToast()
  const reqs = l.requests ?? []
  return (
    <div className="card">
      <PostHead l={l} />
      {reqs.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {reqs.map((r) => (
            <RequestRow key={r.id} r={r} post={l} />
          ))}
        </ul>
      ) : (
        l.status === 'open' && <div className="small">No farm has asked yet. We’ll email you when one does.</div>
      )}
      {(l.status === 'open' || l.status === 'claimed') && (
        <button
          className="btn sm alt w-fit!"
          disabled={act.isPending}
          onClick={() => act.mutate({ name: 'withdraw_leftover', args: { p_id: l.id } }, { onSuccess: () => toast('Taken off the board'), onError: (e) => toast(errorMessage(e)) })}
        >
          Take it off the board
        </button>
      )}
    </div>
  )
}

/** On offer from someone else: a farm asks for it, for pickup or delivery. */
function OpenPost({ l, canRequest }: { l: Leftover; canRequest: boolean }) {
  const [asking, setAsking] = useState(false)
  const [delivery, setDelivery] = useState(false)
  const [note, setNote] = useState('')
  const act = useLeftoverAction()
  const toast = useToast()
  return (
    <div className="card">
      <PostHead l={l} showSeller />
      {!canRequest ? (
        <div className="small">Farms can ask for this.</div>
      ) : !asking ? (
        <button className="btn sm w-fit!" onClick={() => setAsking(true)}>
          Ask for it
        </button>
      ) : (
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            act.mutate(
              { name: 'request_leftover', args: { p_id: l.id, p_delivery: delivery, p_note: note } },
              { onSuccess: () => toast(`Asked. ${firstName(l.seller.display_name)} will say yes or no.`) },
            )
          }}
        >
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Pickup or delivery">
            <button type="button" role="radio" aria-checked={!delivery} className="opt" onClick={() => setDelivery(false)}>
              <span className="r" />
              <span>
                I’ll pick it up
                <small>{l.seller.place_name ?? 'At their place'}</small>
              </span>
            </button>
            <button type="button" role="radio" aria-checked={delivery} className="opt" onClick={() => setDelivery(true)}>
              <span className="r" />
              <span>
                Local Root delivers it
                <small>The team calls you with the day and price before the trip. Food and waste never ride in the same van.</small>
              </span>
            </button>
          </div>
          <label className="field">
            Note (optional)
            <input
              maxLength={280}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={l.kind === 'produce_feed' ? 'For our pigs. Any weekday works.' : 'For the compost pile. Any weekday works.'}
            />
          </label>
          {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
          <div className="flex gap-2">
            <button className="btn sm w-auto!" disabled={act.isPending}>
              Send
            </button>
            <button type="button" className="btn sm alt w-auto!" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

/** Something I asked for, and where it's at. */
function AskedPost({ l }: { l: Leftover }) {
  const r = l.my_request!
  const act = useLeftoverAction()
  const toast = useToast()
  const who = firstName(l.seller.display_name)
  return (
    <div className="card">
      <PostHead l={l} showSeller />
      <div className="small font-semibold text-ink">
        {r.status === 'requested' && `Asked. Waiting for ${who} to say yes or no.`}
        {r.status === 'accepted' && `${who} said yes.`}
        {r.status === 'declined' && `${who} gave it to another farm this time.`}
        {r.status === 'cancelled' && 'You cancelled this request.'}
        {r.status === 'done' && `${kgText(Number(r.kg_moved ?? l.kg))} came to your farm.`}
      </div>
      {r.status === 'accepted' && (
        <>
          <div className="small flex items-start gap-1.5">
            {r.delivery ? <Truck className="mt-0.5 size-4 flex-none" /> : null}
            <span>{r.delivery ? <DeliveryText fee={r.delivery_fee} when={r.delivery_when} /> : `Call ${who} to set a pickup time.`}</span>
          </div>
          <Call name={l.seller.display_name} phone={r.seller_phone} />
          <DoneButton requestId={r.id} kg={Number(l.kg)} label="We got it" />
        </>
      )}
      {(r.status === 'requested' || r.status === 'accepted') && (
        <button
          className="btn sm alt w-fit!"
          disabled={act.isPending}
          onClick={() => act.mutate({ name: 'cancel_leftover_request', args: { p_request: r.id } }, { onSuccess: () => toast('Request cancelled'), onError: (e) => toast(errorMessage(e)) })}
        >
          Cancel my request
        </button>
      )}
    </div>
  )
}

export default function Leftovers() {
  const { seller, isApprovedSeller } = useAuth()
  const board = useLeftoverBoard(isApprovedSeller)
  const b = board.data
  return (
    <>
      <PageTitle
        title="Nothing wasted"
        sub="Shells, fish waste and spoiled fruit and vegetables go to farms for compost, soil or animal feed, instead of the dump. Never food for people."
      />
      {seller && !isApprovedSeller && <PendingNote status={seller.status} />}
      {isApprovedSeller &&
        (board.isLoading ? (
          <Loading />
        ) : board.error ? (
          <ErrorNote error={board.error} />
        ) : b ? (
          <>
            {(b.can_post_sea || b.can_post_land) && <PostForm sea={b.can_post_sea} land={b.can_post_land} />}

            {b.asked.length > 0 && (
              <section className="flex flex-col gap-2.5" aria-labelledby="asked-title">
                <h2 id="asked-title">You asked for</h2>
                {b.asked.map((l) => (
                  <AskedPost key={l.id} l={l} />
                ))}
              </section>
            )}

            <section className="flex flex-col gap-2.5" aria-labelledby="open-title">
              <h2 id="open-title">On offer{b.can_request ? ' near you' : ''}</h2>
              {b.open.length ? (
                b.open.map((l) => <OpenPost key={l.id} l={l} canRequest={b.can_request} />)
              ) : (
                <p className="sub">Nothing on offer right now.</p>
              )}
            </section>

            {b.mine.length > 0 && (
              <section className="flex flex-col gap-2.5" aria-labelledby="mine-title">
                <h2 id="mine-title">Your posts</h2>
                {b.mine.map((l) => (
                  <MyPost key={l.id} l={l} />
                ))}
              </section>
            )}

            <div className="hint flex items-start gap-2">
              <Recycle className="mt-0.5 size-4 flex-none text-kelp" />
              <span>
                Free to give and free to take. When Local Root delivers, the farm pays for the trip. Fish, shells and dead seafood go to compost or soil only.
              </span>
            </div>
          </>
        ) : null)}
    </>
  )
}
