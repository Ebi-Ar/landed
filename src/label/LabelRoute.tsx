import { lazy, Suspense } from 'react'
import { useParams } from 'react-router-dom'
import { isCalm } from '@/lib/design'

const Standalone = lazy(() => (isCalm ? import('@/calm/label/CalmLabelPage') : import('./LabelStandalone')))

/** Same label page when reached from inside the app (Verify, Preview label page). */
export default function LabelRoute() {
  const { code = '' } = useParams()
  return (
    <Suspense fallback={null}>
      <Standalone key={code} code={code} />
    </Suspense>
  )
}
