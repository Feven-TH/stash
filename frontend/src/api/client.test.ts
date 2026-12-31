import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, configureTokenGetter, request } from './client'
vi.mock('../lib/config', () => ({
  config: { ready: true, apiURL: 'http://localhost:8080/api/v1' },
}))
afterEach(() => vi.unstubAllGlobals())
function setup() {
  const events = new EventTarget()
  vi.stubGlobal('window', events)
  return events
}
it('sends JSON and a Bearer JWT to the prefixed API without Go cookie credentials', async () => {
  setup()
  configureTokenGetter(async () => 'jwt-test-only')
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ data: { id: 'test' } }), { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  await request('/bookmarks', {
    method: 'POST',
    body: JSON.stringify({ url: 'https://example.com' }),
  })
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe('http://localhost:8080/api/v1/bookmarks')
  expect(options.headers.get('Authorization')).toBe('Bearer jwt-test-only')
  expect(options.headers.get('Content-Type')).toBe('application/json')
  expect(options.credentials).toBe('omit')
})
it('does not replay an unchanged rejected JWT', async () => {
  const events = setup(),
    expired = vi.fn()
  events.addEventListener('stash:session-expired', expired)
  const getter = vi.fn().mockResolvedValue('same-jwt')
  configureTokenGetter(getter)
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in' } }), {
      status: 401,
    }),
  )
  vi.stubGlobal('fetch', fetch)
  await expect(request('/bookmarks')).rejects.toBeInstanceOf(ApiError)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(getter).toHaveBeenNthCalledWith(2, true)
  expect(expired).toHaveBeenCalledOnce()
})
it('retries a 401 once only when token refresh actually changes the JWT', async () => {
  setup()
  const getter = vi.fn().mockResolvedValueOnce('old-jwt').mockResolvedValueOnce('new-jwt')
  configureTokenGetter(getter)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 401 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] })))
  vi.stubGlobal('fetch', fetch)
  await expect(request('/tags')).resolves.toEqual({ data: [] })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer new-jwt')
})
it('does not retry non-auth client errors or network failures', async () => {
  setup()
  configureTokenGetter(async () => 'jwt')
  const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  await expect(request('/buckets')).rejects.toMatchObject({ status: 403 })
  expect(fetch).toHaveBeenCalledTimes(1)
  fetch.mockReset().mockRejectedValue(new TypeError('Failed to fetch'))
  await expect(request('/buckets')).rejects.toThrow('Cannot reach Stash')
  expect(fetch).toHaveBeenCalledTimes(1)
})
