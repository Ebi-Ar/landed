import { Link } from 'react-router-dom'
import { useTitle } from '@/lib/title'

export default function NotFound() {
  useTitle('Page not found')
  return (
    <>
      <span className="eyebrow">404</span>
      <h1>We couldn’t find that page</h1>
      <p className="sub">The link may be old, or the page may have moved.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link className="btn sm:w-auto!" to="/shop">
          Shop local food
        </Link>
        <Link className="btn alt sm:w-auto!" to="/">
          Go to the home page
        </Link>
      </div>
    </>
  )
}
