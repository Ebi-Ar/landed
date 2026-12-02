import { Phone } from 'lucide-react'
import { telHref } from '@/lib/format'

/** Big Call button with the number. Sellers who hide their phone are reached through orders. */
export function CallBox({ phone, big }: { phone: string | null | undefined; big?: boolean }) {
  if (!phone)
    return (
      <div className="callbox">
        <span className="small">This seller doesn’t share a phone number. Order through Local Root and they’ll confirm a pickup time with you.</span>
      </div>
    )
  return (
    <div className="callbox">
      <div>
        <div className="small">Call before you go</div>
        <div className="num">{phone}</div>
      </div>
      <a className={big ? 'btn kelp w-auto!' : 'btn sm kelp'} href={telHref(phone)}>
        <Phone /> Call
      </a>
    </div>
  )
}
