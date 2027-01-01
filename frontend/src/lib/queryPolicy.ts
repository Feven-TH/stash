import { ApiError } from '../api/client'
// Network/CORS failures and all client/authentication errors require user action.
// Only a short retry for an explicitly transient server response is useful.
export function retryQuery(failureCount: number, error: unknown) {
  return (
    error instanceof ApiError && [500, 502, 503, 504].includes(error.status) && failureCount < 1
  )
}
export function refetchHealthyQuery(query: { state: { error: unknown } }) {
  return !query.state.error
}
