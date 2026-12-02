import { Alert } from './ui'
import { Link } from 'react-router-dom'
import { contactHref } from '@/lib/site'
import type { SellerStatus } from '@/lib/types'

export function PendingNote({ status }: { status: SellerStatus }) {
  if (status === 'suspended')
    return (
      <Alert tone="bad" title="Your seller account is paused">
        The Local Root team paused your listings. <Link to={contactHref('selling')}>Contact us</Link> to sort it out.
      </Alert>
    )
  return (
    <Alert tone="info" title="Waiting for approval">
      The Local Root team is checking your licence or farm registration. You can set up your profile now; you’ll be able to activate labels and list batches as
      soon as you’re approved.
    </Alert>
  )
}
