import { useState } from 'react'
import { Check } from 'lucide-react'
import { Sheet } from './Sheet'
import { ProductIcon } from './ProductIcon'
import { Switch } from './ui'
import { useAuth } from '@/lib/auth'
import { isExampleEmail, notifyText, useFollowActions, useFollows } from '@/lib/follows'
import { useCatalog } from '@/lib/queries'
import { errorMessage } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { firstName } from '@/lib/format'

/** The foods a seller sells, in catalogue order (only foods that can be sold here). */
export function useSellerFoods(sellerId: string) {
  const cat = useCatalog()
  const s = cat.sellerById[sellerId]
  return (s?.product_ids ?? [])
    .map((id) => cat.productBySlug[id])
    .filter((p) => p && p.sellable)
    .sort((a, b) => a.sort - b.sort || a.short_name.localeCompare(b.short_name))
}

/**
 * "Email me when they list…": pick foods from what this seller sells, or
 * anything new. Opens right after following, and from the bell next to
 * Following. Nothing picked means no email about this seller.
 */
export function NotifyPicker({ sellerId, name, open, onClose, justFollowed }: { sellerId: string; name: string; open: boolean; onClose: () => void; justFollowed?: boolean }) {
  return (
    <Sheet open={open} onClose={onClose} label={`Emails about ${name}`}>
      {/* Mounted only while open, so it starts from what is saved each time. */}
      {open && <Picker sellerId={sellerId} name={name} onClose={onClose} justFollowed={justFollowed} />}
    </Sheet>
  )
}

function Picker({ sellerId, name, onClose, justFollowed }: { sellerId: string; name: string; onClose: () => void; justFollowed?: boolean }) {
  const auth = useAuth()
  const follows = useFollows(auth.userId)
  const { notify } = useFollowActions(auth.userId)
  const toast = useToast()
  const cat = useCatalog()
  const foods = useSellerFoods(sellerId)
  const saved = follows.data?.sellers.find((s) => s.seller_id === sellerId)
  const [all, setAll] = useState(saved?.notify_all ?? false)
  const [picked, setPicked] = useState<string[]>(saved?.notify ?? [])
  const who = firstName(name)
  const any = all || picked.length > 0

  const save = (nextAll: boolean, nextPicked: string[]) =>
    notify.mutate(
      { sellerId, all: nextAll, products: nextAll ? [] : nextPicked },
      {
        onSuccess: (d) => {
          const f = d.sellers.find((x) => x.seller_id === sellerId)
          const about = f ? notifyText(f, (slug) => cat.productBySlug[slug]?.short_name ?? slug) : null
          toast(
            !about
              ? `Following ${who}, no emails`
              : isExampleEmail(auth.email)
                ? `Saved: ${about}. Example accounts never get email.`
                : `We’ll email you when ${who} lists ${about === 'anything new' ? 'anything new' : about.replace(/ and ([^ ]+)$/, ' or $1')}`,
          )
          onClose()
        },
        onError: (e) => toast(errorMessage(e)),
      },
    )

  return (
    <>
      <div className="pr-11">
        {justFollowed && (
          <span className="badge mb-2">
            <Check /> Following {who}
          </span>
        )}
        <h2 className="m-0">Email me when {who} lists…</h2>
        <p className="small mt-1 mb-0">
          Pick the foods you care about. You’ll get at most one email a day, however much they list. Or skip it: you’ll still see them under <b>Following</b> in the Shop.
        </p>
      </div>

      {foods.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Foods ${who} sells`}>
          {foods.map((p) => {
            const on = all || picked.includes(p.slug)
            return (
              <button
                key={p.slug}
                type="button"
                className="chip inline-flex items-center gap-1.5"
                aria-pressed={on}
                disabled={all}
                onClick={() => setPicked((x) => (x.includes(p.slug) ? x.filter((y) => y !== p.slug) : [...x, p.slug]))}
              >
                <ProductIcon icon={p.icon} className="size-[18px]" strokeWidth={1.8} />
                {p.short_name}
              </button>
            )
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
        <div>
          <b>Anything new they list</b>
          <div className="small">Including foods they add later.</div>
        </div>
        <Switch on={all} label="Email me about anything new they list" onChange={setAll} />
      </div>

      {isExampleEmail(auth.email) ? (
        <p className="small m-0">This is an example account, so it never gets email. Your picks are still saved.</p>
      ) : (
        follows.data &&
        !follows.data.emails &&
        any && <p className="small m-0">You had turned these emails off. Saving a pick turns them back on.</p>
      )}

      <div className="flex flex-col gap-2">
        <button type="button" className="btn" disabled={notify.isPending || !any} onClick={() => save(all, picked)}>
          {notify.isPending ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn alt" disabled={notify.isPending} onClick={() => (saved && !saved.notify_all && !saved.notify.length ? onClose() : save(false, []))}>
          {justFollowed ? 'Just follow, no emails' : 'No emails about ' + who}
        </button>
      </div>
    </>
  )
}
