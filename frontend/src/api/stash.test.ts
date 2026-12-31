import { afterEach, describe, expect, it, vi } from 'vitest'
import { allBookmarks, queryString } from './stash'
import { request } from './client'
import type { Bookmark } from '../types'
vi.mock('./client', () => ({ request: vi.fn() }))
afterEach(() => vi.resetAllMocks())
describe('API contracts', () => {
  it('encodes supported combined filters without empty values', () => {
    const query = queryString({
      q: 'design & code',
      bucket_id: 'bucket',
      tag_id: 'tag',
      inbox: false,
      sort: 'title_asc',
      page: 2,
      limit: 24,
    })
    const parsed = new URLSearchParams(query)
    expect(parsed.get('q')).toBe('design & code')
    expect(parsed.get('bucket_id')).toBe('bucket')
    expect(parsed.get('tag_id')).toBe('tag')
    expect(parsed.has('inbox')).toBe(false)
    expect(parsed.get('page')).toBe('2')
  })
  it('loads every membership page, not just the first hundred', async () => {
    const row = (id: number) => ({ id: String(id) }) as Bookmark
    vi.mocked(request)
      .mockResolvedValueOnce({
        data: Array.from({ length: 100 }, (_, i) => row(i)),
        pagination: { total: 102 },
      })
      .mockResolvedValueOnce({ data: [row(100), row(101)], pagination: { total: 102 } })
    const signal = new AbortController().signal
    const rows = await allBookmarks({ bucket_id: 'test-bucket', sort: 'position' }, signal)
    expect(rows).toHaveLength(102)
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/bookmarks?bucket_id=test-bucket&sort=position&limit=100&page=2',
      { signal },
    )
  })
  it('deduplicates IDs if concurrent changes shift offset pages', async () => {
    vi.mocked(request)
      .mockResolvedValueOnce({ data: [{ id: 'one' }], pagination: { total: 101 } })
      .mockResolvedValueOnce({ data: [{ id: 'one' }, { id: 'two' }], pagination: { total: 101 } })
    expect((await allBookmarks({ tag_id: 'test-tag' })).map((b) => b.id)).toEqual(['one', 'two'])
  })
})
