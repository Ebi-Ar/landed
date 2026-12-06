import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Loading, PageTitle } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage, supabase } from '@/lib/supabase'

/**
 * "Stop these emails", the link in every email about sellers you follow.
 * Opening it stops the emails at once, with no sign-in: one tap from the email.
 * The same link can turn them back on.
 */
export default function StopEmails() {
  const [params] = useSearchParams()
  const token = (params.get('t') ?? '').trim().toLowerCase()
  const auth = useAuth()
  const qc = useQueryClient()
  const run = useMutation({
    mutationFn: async (on: boolean) => {
      const { data, error } = await supabase.rpc('follow_emails_by_link', { p_token: token, p_on: on })
      if (error) throw error
      return data as { ok: boolean; emails: boolean | null }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['follows'] }),
  })
  const { mutate } = run
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    mutate(false)
  }, [mutate])

  const manage = auth.userId ? (
    <Link to="/account" className="link">
      See the sellers you follow →
    </Link>
  ) : (
    <Link to="/signin?next=/account" className="link">
      Sign in to see the sellers you follow →
    </Link>
  )

  if (run.isPending && !run.data) return <Loading label="Stopping the emails…" />
  if (run.error)
    return (
      <>
        <PageTitle title="Stop these emails" />
        <Alert tone="bad">{errorMessage(run.error)}</Alert>
        <button type="button" className="btn" onClick={() => run.mutate(false)}>
          Try again
        </button>
      </>
    )
  if (!run.data?.ok)
    return (
      <>
        <PageTitle title="This link doesn’t work any more" />
        <p className="sub">Sign in and turn the emails off under Sellers you follow in your account, or unfollow the sellers there.</p>
        {manage}
      </>
    )
  if (run.data.emails)
    return (
      <>
        <PageTitle title="Emails are back on" sub="When sellers you follow list the foods you picked, we’ll email you, at most once a day." />
        {manage}
      </>
    )
  return (
    <>
      <PageTitle
        title="You won’t get these emails any more"
        docTitle="Emails stopped"
        sub="We stopped the emails about new listings from sellers you follow. You still follow them on Local Root."
      />
      <button type="button" className="btn alt" disabled={run.isPending} onClick={() => run.mutate(true)}>
        Turn them back on
      </button>
      {manage}
    </>
  )
}
