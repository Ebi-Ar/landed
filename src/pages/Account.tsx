import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { ChevronRight, FileText, Info, LayoutDashboard, LifeBuoy, LogOut, Shield, ShoppingBag, Store } from 'lucide-react'
import { Alert, PageTitle } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

export default function Account() {
  const auth = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  useEffect(() => {
    setName(auth.profile?.full_name ?? '')
    setPhone(auth.profile?.phone ?? '')
  }, [auth.profile])
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('profiles').update({ full_name: name.trim(), phone: phone.trim() || null }).eq('id', auth.userId!)
      if (error) throw error
    },
    onSuccess: () => {
      auth.refreshMe()
      toast('Saved')
    },
  })
  return (
    <>
      <PageTitle title="Your account" docTitle="Account" sub={auth.email ?? ''} />
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <label className="field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="field">
          Phone
          <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="(506) 555-0100" />
        </label>
        <p className="small m-0">Sellers see your first name and last initial on orders. Your phone is shown to buyers only if you sell and turn “Show my phone number” on.</p>
        {save.error && <Alert tone="bad">{errorMessage(save.error)}</Alert>}
        <button className="btn" disabled={save.isPending}>
          Save
        </button>
      </form>
      <nav aria-label="More" className="card gap-0! p-1.5!">
        {[
          ...(auth.isSeller ? [['Seller dashboard', '/sell', Store]] : [['Sell on Local Root', '/sell/join', Store]]),
          ['Your orders', '/orders', ShoppingBag],
          ...(auth.isAdmin ? [['Admin', '/admin', LayoutDashboard]] : []),
          ['Help and contact', '/contact', LifeBuoy],
          ['About Local Root', '/about', Info],
          ['Privacy policy', '/privacy', Shield],
          ['Terms of use', '/terms', FileText],
        ].map(([label, to, Icon]) => {
          const I = Icon as typeof Store
          return (
            <Link key={to as string} to={to as string} className="flex items-center gap-3 rounded-lg px-3 py-3 text-[16px] text-ink no-underline hover:bg-surface-2">
              <I className="size-[18px] text-muted" />
              <span className="flex-1">{label as string}</span>
              <ChevronRight className="size-4 text-muted" />
            </Link>
          )
        })}
      </nav>
      <button
        className="btn alt"
        onClick={async () => {
          await auth.signOut()
          navigate('/')
        }}
      >
        <LogOut /> Sign out
      </button>
    </>
  )
}
