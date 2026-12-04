import { BrowserRouter } from 'react-router-dom'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { reportServerError } from './lib/errors'
import { AuthProvider } from './lib/auth'
import { LocationProvider } from './lib/location'
import { ToastProvider } from './lib/toast'
import { RealtimeBridge } from './lib/realtime'

const queryClient = new QueryClient({
  // A failed load or action that means something is broken on our side goes to Admin → Errors.
  queryCache: new QueryCache({ onError: reportServerError }),
  mutationCache: new MutationCache({ onError: reportServerError }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 10_000 },
  },
})

export default function AppRoot() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <LocationProvider>
            <ToastProvider>
              <RealtimeBridge />
              <ErrorBoundary>
                <App />
              </ErrorBoundary>
            </ToastProvider>
          </LocationProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
