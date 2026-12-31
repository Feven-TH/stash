import { config } from '../lib/config'
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}
type TokenGetter = (refresh?: boolean) => Promise<string>
let getToken: TokenGetter = async () => {
  throw new ApiError(401, 'unauthorized', 'Please sign in to continue.')
}
export function configureTokenGetter(getter: TokenGetter) {
  getToken = getter
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!config.ready) throw new Error(config.error ?? 'Stash is not configured.')
  return send<T>(path, options, await getToken(), true)
}
async function send<T>(
  path: string,
  options: RequestInit,
  token: string,
  canRefresh: boolean,
): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (options.body) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${config.apiURL}${path}`, { ...options, headers, credentials: 'omit' })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error(
      'Cannot reach Stash. Check the API connection and allowed frontend origin, then try again.',
      { cause: error },
    )
  }
  if (response.status === 401 && canRefresh && !options.signal?.aborted) {
    const refreshed = await getToken(true)
    // A new request with the same rejected JWT cannot fix issuer/audience or
    // server configuration errors. Don't replay it or retry mutations blindly.
    if (refreshed !== token) return send<T>(path, options, refreshed, false)
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const message =
      response.status === 409
        ? 'This already exists in your stash.'
        : body?.error?.message || 'Request failed. Please try again.'
    if (response.status === 401) window.dispatchEvent(new Event('stash:session-expired'))
    throw new ApiError(response.status, body?.error?.code ?? 'request_failed', message)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
