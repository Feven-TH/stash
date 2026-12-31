import { request } from './client'
import type {
  ApiResponse,
  Bookmark,
  BookmarkFilters,
  BookmarkPage,
  EntityKind,
  NamedItem,
} from '../types'
export function queryString(filters: BookmarkFilters) {
  const query = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '' && value !== false) query.set(key, String(value))
  })
  const text = query.toString()
  return text ? `?${text}` : ''
}
export const api = {
  bookmarks: (filters: BookmarkFilters = {}, signal?: AbortSignal) =>
    request<BookmarkPage>(`/bookmarks${queryString(filters)}`, { signal }),
  createBookmark: (input: {
    url: string
    title?: string
    bucket_id?: string
    tag_ids?: string[]
  }) =>
    request<ApiResponse<Bookmark>>('/bookmarks', { method: 'POST', body: JSON.stringify(input) }),
  editBookmark: (
    id: string,
    input: {
      title?: string | null
      description?: string | null
      tag_ids?: string[]
      bucket_ids?: string[]
    },
  ) =>
    request<ApiResponse<Bookmark>>(`/bookmarks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteBookmark: (id: string) => request<void>(`/bookmarks/${id}`, { method: 'DELETE' }),
  refreshBookmark: (id: string) => request(`/bookmarks/${id}/refresh`, { method: 'POST' }),
  named: (kind: EntityKind, signal?: AbortSignal) =>
    request<ApiResponse<NamedItem[]>>(`/${kind}`, { signal }),
  namedItem: (kind: EntityKind, id: string, signal?: AbortSignal) =>
    request<ApiResponse<NamedItem>>(`/${kind}/${id}`, { signal }),
  createNamed: (kind: EntityKind, name: string) =>
    request<ApiResponse<NamedItem>>(`/${kind}`, { method: 'POST', body: JSON.stringify({ name }) }),
  editNamed: (kind: EntityKind, id: string, name: string) =>
    request<ApiResponse<NamedItem>>(`/${kind}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteNamed: (kind: EntityKind, id: string) =>
    request<void>(`/${kind}/${id}`, { method: 'DELETE' }),
  collectionMember: (bucket: string, bookmark: string, add: boolean) =>
    request<void>(
      add ? `/buckets/${bucket}/bookmarks` : `/buckets/${bucket}/bookmarks/${bookmark}`,
      {
        method: add ? 'POST' : 'DELETE',
        ...(add ? { body: JSON.stringify({ bookmark_ids: [bookmark] }) } : {}),
      },
    ),
  tagMember: (tag: string, bookmark: string, add: boolean) =>
    request<void>(`/bookmarks/${bookmark}/tags/${tag}`, { method: add ? 'POST' : 'DELETE' }),
  order: (bucket: string, ids: string[]) =>
    request<void>(`/buckets/${bucket}/bookmarks/order`, {
      method: 'PATCH',
      body: JSON.stringify({ bookmark_ids: ids }),
    }),
}
// Membership isn't embedded in bookmark responses. Read every supported page,
// rather than guessing that the first page contains all memberships.
export async function allBookmarks(
  filters: BookmarkFilters,
  signal?: AbortSignal,
): Promise<Bookmark[]> {
  const result = new Map<string, Bookmark>()
  let page = 1
  while (true) {
    const response = await api.bookmarks({ ...filters, limit: 100, page }, signal)
    for (const bookmark of response.data) result.set(bookmark.id, bookmark)
    if (page * 100 >= response.pagination.total || response.data.length === 0) break
    page++
  }
  return [...result.values()]
}
