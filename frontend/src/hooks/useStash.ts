import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { allBookmarks, api } from '../api/stash'
import type { BookmarkFilters, EntityKind, NamedItem } from '../types'
export function useNamed(kind: EntityKind) {
  return useQuery({
    queryKey: [kind],
    queryFn: ({ signal }) => api.named(kind, signal),
    staleTime: 60000,
  })
}
export function useBookmarks(filters: BookmarkFilters) {
  return useQuery({
    queryKey: ['bookmarks', filters],
    queryFn: ({ signal }) => api.bookmarks(filters, signal),
    refetchInterval: (query) =>
      !query.state.error &&
      query.state.data?.data.some((b) => ['pending', 'processing'].includes(b.metadata_status))
        ? 4000
        : false,
  })
}
export function useMemberships(kind: EntityKind, items: NamedItem[] = [], enabled = true) {
  const queries = useQueries({
    queries: items.map((item) => ({
      queryKey: ['memberships', kind, item.id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        allBookmarks(kind === 'buckets' ? { bucket_id: item.id } : { tag_id: item.id }, signal),
      enabled,
      staleTime: 60000,
    })),
  })
  const index: Record<string, NamedItem[]> = {}
  queries.forEach((query, i) => {
    query.data?.forEach((bookmark) => {
      ;(index[bookmark.id] ??= []).push(items[i])
    })
  })
  return {
    index,
    queries,
    isPending: enabled && queries.some((q) => q.isPending),
    error: queries.find((q) => q.isError)?.error,
  }
}
export function useInvalidateStash() {
  const client = useQueryClient()
  return () =>
    Promise.all(
      ['bookmarks', 'buckets', 'tags', 'memberships', 'collection-order'].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    )
}
