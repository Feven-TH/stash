import { Component, lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '../features/auth/AuthProvider'
import { Button, ErrorState, Spinner, ToastProvider } from '../components/ui'
import { retryQuery, refetchHealthyQuery } from '../lib/queryPolicy'
const AppLayout = lazy(() =>
  import('../layouts/AppLayout').then((module) => ({ default: module.AppLayout })),
)
const AuthPage = lazy(() =>
  import('../pages/AuthPage').then((module) => ({ default: module.AuthPage })),
)
const LibraryPage = lazy(() =>
  import('../pages/LibraryPage').then((module) => ({ default: module.LibraryPage })),
)
const NamedPage = lazy(() =>
  import('../pages/NamedPage').then((module) => ({ default: module.NamedPage })),
)
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)
import { config } from '../lib/config'
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: retryQuery,
      refetchOnWindowFocus: refetchHealthyQuery,
      refetchOnReconnect: refetchHealthyQuery,
    },
    mutations: { retry: false },
  },
})
function ProtectedRoutes() {
  const { user, loading, error, refresh } = useAuth(),
    location = useLocation()
  if (!config.ready) return <Navigate to="/login" replace />
  if (loading) return <Spinner label="Finding your space…" />
  if (error)
    return (
      <ErrorState
        error={error}
        retry={() => {
          void refresh()
        }}
      />
    )
  if (!user)
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    /* Don't log personal bookmark data or tokens. */
  }
  render() {
    return this.state.failed ? (
      <div className="state-box">
        <h1>Let’s give that another try.</h1>
        <p>Something unexpected interrupted your stash.</p>
        <Button onClick={() => window.location.reload()}>Reload Stash</Button>
      </div>
    ) : (
      this.props.children
    )
  }
}
export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter useTransitions={false}>
          <AuthProvider>
            <ToastProvider>
              <Suspense fallback={<Spinner />}>
                <Routes>
                  <Route path="/login" element={<AuthPage />} />
                  <Route path="/register" element={<AuthPage register />} />
                  <Route element={<ProtectedRoutes />}>
                    <Route element={<AppLayout />}>
                      <Route index element={<Navigate to="/library" replace />} />
                      <Route path="/library" element={<LibraryPage key="library" />} />
                      <Route path="/inbox" element={<LibraryPage key="inbox" view="inbox" />} />
                      <Route path="/search" element={<LibraryPage key="search" view="search" />} />
                      <Route
                        path="/collections"
                        element={<NamedPage key="buckets" kind="buckets" />}
                      />
                      <Route path="/collections/:id" element={<LibraryPage view="collection" />} />
                      <Route path="/tags" element={<NamedPage key="tags" kind="tags" />} />
                      <Route path="/tags/:id" element={<LibraryPage view="tag" />} />
                      <Route path="/settings" element={<SettingsPage />} />
                    </Route>
                  </Route>
                  <Route path="*" element={<Navigate to="/library" replace />} />
                </Routes>
              </Suspense>
            </ToastProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
