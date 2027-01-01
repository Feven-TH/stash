import { describe, expect, it } from 'vitest'
import { domain, pastel, safeURL } from './utils'
describe('untrusted bookmark URLs', () => {
  it('only opens absolute HTTP(S) links without credentials', () => {
    expect(safeURL('https://example.com/path?q=1')).toBe('https://example.com/path?q=1')
    for (const raw of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'file:///etc/passwd',
      '//example.com',
      'https://user:password@example.com',
      'invalid',
    ])
      expect(safeURL(raw)).toBeUndefined()
    expect(safeURL(null)).toBeUndefined()
  })
  it('derives stable domain and pastel fallbacks', () => {
    expect(domain('https://www.example.com/path')).toBe('example.com')
    expect(domain('invalid')).toBe('Saved link')
    expect(pastel('same-id')).toBe(pastel('same-id'))
  })
})
