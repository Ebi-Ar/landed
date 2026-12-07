import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { CalmShell } from './calm/CalmShell'
import { Loading } from './components/ui'
import { usePageViews } from './lib/analytics'
import { useAuth } from './lib/auth'
import { isConfigured } from './lib/supabase'
import { isCalm } from './lib/design'

// Pages with their own calm version; the rest follow the look through the shared styles.
const Landing = lazy(() => (isCalm ? import('./calm/pages/Landing') : import('./pages/Landing')))
const SignIn = lazy(() => import('./pages/SignIn'))
const SignUp = lazy(() => import('./pages/SignUp'))
const Shop = lazy(() => (isCalm ? import('./calm/pages/Shop') : import('./pages/Shop')))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Sellers = lazy(() => (isCalm ? import('./calm/pages/Sellers') : import('./pages/site/Sellers')))
const Try = lazy(() => import('./pages/site/Try'))
const About = lazy(() => (isCalm ? import('./calm/pages/About') : import('./pages/site/About')))
const Pricing = lazy(() => import('./calm/pages/Pricing'))
const Contact = lazy(() => import('./pages/site/Contact'))
const Privacy = lazy(() => import('./pages/site/Privacy'))
const Terms = lazy(() => import('./pages/site/Terms'))
const Prices = lazy(() => (isCalm ? import('./calm/pages/Prices') : import('./pages/Prices')))
const PriceDetail = lazy(() => import('./pages/PriceDetail'))
const BatchPage = lazy(() => (isCalm ? import('./calm/pages/BatchPage') : import('./pages/BatchPage')))
const SellerPage = lazy(() => import('./pages/SellerPage'))
const Orders = lazy(() => (isCalm ? import('./calm/pages/Orders') : import('./pages/Orders')))
const Verify = lazy(() => (isCalm ? import('./calm/pages/Verify') : import('./pages/Verify')))
const StopEmails = lazy(() => import('./pages/StopEmails'))
const LabelRoute = lazy(() => import('./label/LabelRoute'))
const Account = lazy(() => import('./pages/Account'))
const Today = lazy(() => (isCalm ? import('./calm/pages/Today') : import('./pages/sell/Today')))
const AddBatch = lazy(() => import('./pages/sell/AddBatch'))
const SellerOrders = lazy(() => import('./pages/sell/SellerOrders'))
const SellerPrices = lazy(() => import('./pages/sell/SellerPrices'))
const Profile = lazy(() => import('./pages/sell/Profile'))
const Join = lazy(() => import('./pages/sell/Join'))
const Leftovers = lazy(() => import('./pages/sell/Leftovers'))
const Admin = lazy(() => import('./pages/admin/Admin'))
const PrintLabels = lazy(() => import('./pages/PrintLabels'))
const NotFound = lazy(() => import('./pages/NotFound'))
const NotConnected = lazy(() => import('./pages/NotConnected'))

function ScrollToTop() {
  usePageViews()
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

/** A password reset link can land on any page; take the person to choose a new password. */
function RecoveryRedirect() {
  const { recovering } = useAuth()
  const { pathname } = useLocation()
  if (recovering && pathname !== '/reset-password') return <Navigate to="/reset-password" replace />
  return null
}

/** Old addresses (shared links, home-screen icons) open the matching Shop view. */
function Moved({ view }: { view?: 'map' }) {
  const { search } = useLocation()
  const p = new URLSearchParams(search)
  if (view) p.set('view', view)
  const qs = p.toString()
  return <Navigate to={`/shop${qs ? `?${qs}` : ''}`} replace />
}

/** Where the home-screen app opens (manifest start_url): sellers on Today, everyone else on the map. */
function Start() {
  const { ready, seller, meLoading } = useAuth()
  if (!ready || meLoading) return <Loading />
  return <Navigate to={seller ? '/sell' : '/shop?view=map'} replace />
}

/** Signed-in only. Sends people to sign in and back. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, userId } = useAuth()
  const { pathname, search } = useLocation()
  if (!ready) return <Loading />
  if (!userId) return <Navigate to={`/signin?next=${encodeURIComponent(pathname + search)}`} replace />
  return <>{children}</>
}

/** Seller screens. People without a seller account go to onboarding. */
function RequireSeller({ children }: { children: ReactNode }) {
  const { ready, userId, seller, meLoading } = useAuth()
  const { pathname } = useLocation()
  if (!ready || meLoading) return <Loading />
  if (!userId) return <Navigate to={`/signin?next=${encodeURIComponent(pathname)}`} replace />
  if (!seller) return <Navigate to="/sell/join" replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { ready, userId, isAdmin, meLoading } = useAuth()
  if (!ready || meLoading) return <Loading />
  if (!userId) return <Navigate to="/signin?next=/admin" replace />
  if (!isAdmin) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  if (!isConfigured)
    return (
      <Suspense fallback={null}>
        <NotConnected />
      </Suspense>
    )
  return (
    <>
      <ScrollToTop />
      <RecoveryRedirect />
      <Suspense fallback={<div className="mx-auto max-w-[680px] p-4"><Loading /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/start" element={<Start />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/sellers" element={<Sellers />} />
          <Route path="/try" element={<Try />} />
          <Route path="/about" element={<About />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/map" element={<Moved view="map" />} />
          <Route path="/fresh" element={<Moved />} />
          <Route path="/soon/*" element={<Navigate to="/about" replace />} />
          <Route path="/l/:code" element={<LabelRoute />} />
          <Route path="/admin/rolls/:rollId/print" element={<RequireAdmin><PrintLabels forAdmin /></RequireAdmin>} />
          <Route path="/sell/labels/:rollId" element={<RequireSeller><PrintLabels /></RequireSeller>} />
          <Route element={isCalm ? <CalmShell /> : <AppShell />}>
            <Route path="/shop" element={<Shop />} />
            <Route path="/prices" element={<Prices />} />
            <Route path="/prices/:product" element={<PriceDetail />} />
            <Route path="/b/:batchId" element={<BatchPage />} />
            <Route path="/s/:sellerId" element={<SellerPage />} />
            <Route path="/orders" element={<RequireAuth><Orders /></RequireAuth>} />
            <Route path="/verify" element={<Verify />} />
            <Route path="/stop-emails" element={<StopEmails />} />
            <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
            <Route path="/sell" element={<RequireSeller><Today /></RequireSeller>} />
            <Route path="/sell/add" element={<RequireSeller><AddBatch /></RequireSeller>} />
            <Route path="/sell/leftovers" element={<RequireSeller><Leftovers /></RequireSeller>} />
            <Route path="/sell/orders" element={<RequireSeller><SellerOrders /></RequireSeller>} />
            <Route path="/sell/prices" element={<RequireSeller><SellerPrices /></RequireSeller>} />
            <Route path="/sell/prices/:product" element={<RequireSeller><PriceDetail /></RequireSeller>} />
            <Route path="/sell/profile" element={<RequireSeller><Profile /></RequireSeller>} />
            <Route path="/sell/join" element={<RequireAuth><Join /></RequireAuth>} />
            <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
            <Route path="/trace/:tag" element={<Navigate to="/verify" replace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  )
}
