import { expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { refetchHealthyQuery, retryQuery } from './queryPolicy'
it('does not automatically retry auth, client, CORS or network failures', () => {
  for (const status of [400, 401, 403, 404, 405, 409, 415, 422, 429])
    expect(retryQuery(0, new ApiError(status, 'test', 'test'))).toBe(false)
  expect(retryQuery(0, new Error('network or CORS failure'))).toBe(false)
  expect(refetchHealthyQuery({ state: { error: new Error('failure') } })).toBe(false)
  expect(refetchHealthyQuery({ state: { error: null } })).toBe(true)
})
it('allows only one transient-server retry', () => {
  expect(retryQuery(0, new ApiError(503, 'unavailable', 'test'))).toBe(true)
  expect(retryQuery(1, new ApiError(503, 'unavailable', 'test'))).toBe(false)
})
