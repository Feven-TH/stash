import { describe, expect, it } from 'vitest'
import { resolveConfig } from './config'
describe('public API configuration', () => {
  it('requires the actual API route prefix instead of silently requesting root routes', () => {
    const result = resolveConfig({
      VITE_API_URL: 'http://localhost:8080',
      VITE_AUTH_URL: 'https://auth.example/auth',
    })
    expect(result.ready).toBe(false)
    expect(result.error).toContain('/api/v1')
  })
  it('accepts both frontend hostname conventions and normalizes trailing slashes', () => {
    for (const host of ['localhost', '127.0.0.1']) {
      const result = resolveConfig({
        VITE_API_URL: `http://${host}:8080/api/v1/`,
        VITE_AUTH_URL: 'https://auth.example/auth/',
      })
      expect(result.ready).toBe(true)
      expect(result.apiURL).toBe(`http://${host}:8080/api/v1`)
      expect(result.authURL).toBe('https://auth.example/auth')
    }
  })
})
