import type { Page } from '@playwright/test'
import type { Bookmark, NamedItem } from '../src/types'
const timestamp = '2026-12-28T10:00:00Z'
export const collection: NamedItem = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Design inspiration',
  created_at: timestamp,
  updated_at: timestamp,
}
export const tag: NamedItem = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'read-later',
  created_at: timestamp,
  updated_at: timestamp,
}
// Browser-test fixtures only; never imported by the application or production build.
export const sampleBookmarks: Bookmark[] = [
  [
    'The art of noticing the little things',
    'https://thecreativeindependent.com/people/',
    'A conversation about curiosity, creative practice, and paying a little more attention.',
  ],
  [
    'A practical guide to better typography',
    'https://www.figma.com/resource-library/',
    'Thoughtful type, small details, and the joy of getting it just right.',
  ],
  [
    'Build a second brain, one good idea at a time',
    'https://fortelabs.com/blog/',
    'A simple approach to keeping the ideas that matter.',
  ],
  [
    'A slower kind of Sunday',
    'https://kinfolk.com/stories/',
    'Finding some breathing room in an always-on world.',
  ],
  [
    'Small tools for a more thoughtful web',
    'https://github.com/topics/local-first',
    'Useful projects from people who care about the internet.',
  ],
  [
    'A walk through Kyoto’s quiet gardens',
    'https://www.youtube.com/watch?v=example',
    'Something peaceful to come back to.',
  ],
].map(([title, url, description], i) => ({
  id: `33333333-3333-4333-8333-${String(i + 1).padStart(12, '0')}`,
  title,
  url,
  normalized_url: url,
  description,
  thumbnail_url: null,
  metadata_status: 'completed',
  title_manually_edited: false,
  description_manually_edited: false,
  metadata_fetched_at: timestamp,
  created_at: timestamp,
  updated_at: timestamp,
}))
export async function mockStash(
  page: Page,
  options: {
    authenticated?: boolean
    empty?: boolean
    fail?: boolean
    expired?: boolean
    count?: number
    tokenExpired?: boolean
  } = {},
) {
  let authenticated = options.authenticated ?? true
  let bookmarks = options.empty
    ? []
    : Array.from({ length: options.count ?? sampleBookmarks.length }, (_, i) => ({
        ...structuredClone(sampleBookmarks[i % sampleBookmarks.length]),
        id: `33333333-3333-4333-8333-${String(i + 1).padStart(12, '0')}`,
      }))
  const buckets = [structuredClone(collection)],
    tags = [structuredClone(tag)]
  const bucketMembers = new Map([[collection.id, new Set(bookmarks.slice(0, 2).map((b) => b.id))]])
  const tagMembers = new Map([[tag.id, new Set(bookmarks.slice(0, 1).map((b) => b.id))]])
  const requests: { method: string; path: string; body: unknown }[] = []
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'test-user',
      iss: 'https://auth.test',
      aud: 'https://auth.test',
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url')
  const token = `eyJhbGciOiJFZERTQSJ9.${payload}.test-signature`
  const user = {
    id: 'test-user',
    name: 'Alex Morgan',
    email: 'alex@example.test',
    emailVerified: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const session = {
    id: 'session-test',
    token,
    userId: user.id,
    expiresAt: '2099-01-01T00:00:00Z',
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return route.abort()
    if (path.startsWith('/auth/')) {
      if (path.endsWith('/get-session'))
        return route.fulfill({ json: authenticated ? { user, session } : null })
      if (path.endsWith('/token'))
        return route.fulfill({
          status: authenticated && !options.tokenExpired ? 200 : 401,
          json: authenticated && !options.tokenExpired ? { token } : { message: 'Session expired' },
        })
      if (path.endsWith('/sign-in/email') || path.endsWith('/sign-up/email')) {
        const body = req.postDataJSON()
        if (body.password === 'bad-password')
          return route.fulfill({ status: 401, json: { message: 'Invalid email or password' } })
        authenticated = true
        return route.fulfill({ json: { user, session, token } })
      }
      if (path.endsWith('/sign-out')) {
        authenticated = false
        return route.fulfill({ json: { success: true } })
      }
      return route.fulfill({ json: {} })
    }
    if (!path.startsWith('/api/v1/')) return route.continue()
    if (!req.headers().authorization?.startsWith('Bearer '))
      return route.fulfill({
        status: 401,
        json: { error: { code: 'unauthorized', message: 'Missing bearer token' } },
      })
    if (options.expired)
      return route.fulfill({
        status: 401,
        json: { error: { code: 'unauthorized', message: 'Expired token' } },
      })
    if (options.fail)
      return route.fulfill({
        status: 503,
        json: { error: { code: 'unavailable', message: 'Test API is unavailable.' } },
      })
    const body = req.postData() ? req.postDataJSON() : undefined
    requests.push({ method, path: path.replace('/api/v1', ''), body })
    const segments = path.replace('/api/v1/', '').split('/'),
      [resource, id, sub, member] = segments
    if (resource === 'bookmarks' && !id && method === 'GET') {
      let rows = [...bookmarks]
      if (url.searchParams.get('q')) {
        const terms = url.searchParams.get('q')!.toLowerCase().split(/\s+/).filter(Boolean)
        rows = rows.filter((bookmark) => {
          const names = tags
            .filter((tag) => tagMembers.get(tag.id)?.has(bookmark.id))
            .map((tag) => tag.name)
            .join(' ')
          const text =
            `${bookmark.title} ${bookmark.description} ${bookmark.url} ${names}`.toLowerCase()
          return terms.every((term) => text.includes(term))
        })
      }
      const bucket = url.searchParams.get('bucket_id'),
        label = url.searchParams.get('tag_id')
      if (bucket) rows = rows.filter((b) => bucketMembers.get(bucket)?.has(b.id))
      if (label) rows = rows.filter((b) => tagMembers.get(label)?.has(b.id))
      if (url.searchParams.get('inbox') === 'true')
        rows = rows.filter((b) => ![...bucketMembers.values()].some((ids) => ids.has(b.id)))
      if (url.searchParams.get('metadata_status'))
        rows = rows.filter((b) => b.metadata_status === url.searchParams.get('metadata_status'))
      const pageNumber = Number(url.searchParams.get('page') || 1),
        limit = Number(url.searchParams.get('limit') || 20)
      return route.fulfill({
        json: {
          data: rows.slice((pageNumber - 1) * limit, pageNumber * limit),
          pagination: { page: pageNumber, limit, total: rows.length },
        },
      })
    }
    if (resource === 'bookmarks' && !id && method === 'POST') {
      if (bookmarks.some((b) => b.url === body.url))
        return route.fulfill({
          status: 409,
          json: { error: { code: 'conflict', message: 'resource already exists' } },
        })
      const bookmark: Bookmark = {
        ...sampleBookmarks[0],
        id: crypto.randomUUID(),
        url: body.url,
        normalized_url: body.url,
        title: body.title || null,
        description: null,
        metadata_status: 'pending',
      }
      bookmarks.unshift(bookmark)
      if (body.bucket_id) {
        const members = bucketMembers.get(body.bucket_id) ?? new Set<string>()
        members.add(bookmark.id)
        bucketMembers.set(body.bucket_id, members)
      }
      for (const tagID of body.tag_ids ?? []) {
        const members = tagMembers.get(tagID) ?? new Set<string>()
        members.add(bookmark.id)
        tagMembers.set(tagID, members)
      }
      return route.fulfill({ status: 201, json: { data: bookmark } })
    }
    if (resource === 'bookmarks' && id && !sub && method === 'PATCH') {
      const bookmark = bookmarks.find((b) => b.id === id)!
      if (body.bucket_ids) {
        for (const members of bucketMembers.values()) members.delete(id)
        for (const bucketID of body.bucket_ids) {
          const members = bucketMembers.get(bucketID) ?? new Set<string>()
          members.add(id)
          bucketMembers.set(bucketID, members)
        }
      }
      if (body.tag_ids) {
        for (const members of tagMembers.values()) members.delete(id)
        for (const tagID of body.tag_ids) {
          const members = tagMembers.get(tagID) ?? new Set<string>()
          members.add(id)
          tagMembers.set(tagID, members)
        }
      }
      if ('title' in body) bookmark.title = body.title
      if ('description' in body) bookmark.description = body.description
      return route.fulfill({ json: { data: bookmark } })
    }
    if (resource === 'bookmarks' && id && !sub && method === 'DELETE') {
      bookmarks = bookmarks.filter((b) => b.id !== id)
      return route.fulfill({ status: 204 })
    }
    if (resource === 'bookmarks' && sub === 'refresh') {
      const b = bookmarks.find((b) => b.id === id)
      if (b) b.metadata_status = 'pending'
      return route.fulfill({ status: 202, json: { data: { status: 'accepted' } } })
    }
    if (resource === 'bookmarks' && sub === 'tags') {
      const ids = tagMembers.get(member) ?? new Set<string>()
      if (method === 'POST') ids.add(id)
      else ids.delete(id)
      tagMembers.set(member, ids)
      return route.fulfill({ status: 204 })
    }
    if (resource === 'buckets' && sub === 'bookmarks') {
      if (method === 'PATCH') return route.fulfill({ status: 204 })
      const ids = bucketMembers.get(id) ?? new Set<string>()
      if (method === 'POST') body.bookmark_ids.forEach((bid: string) => ids.add(bid))
      else ids.delete(member)
      bucketMembers.set(id, ids)
      return route.fulfill({ status: 204 })
    }
    if (resource === 'buckets' || resource === 'tags') {
      const rows = resource === 'buckets' ? buckets : tags
      if (method === 'GET')
        return route.fulfill({ json: { data: id ? rows.find((r) => r.id === id) : rows } })
      if (method === 'POST') {
        const item = {
          id: crypto.randomUUID(),
          name: body.name,
          created_at: timestamp,
          updated_at: timestamp,
        }
        rows.push(item)
        return route.fulfill({ status: 201, json: { data: item } })
      }
      if (method === 'PATCH') {
        const item = rows.find((r) => r.id === id)!
        item.name = body.name
        return route.fulfill({ json: { data: item } })
      }
      if (method === 'DELETE') {
        const index = rows.findIndex((r) => r.id === id)
        if (index >= 0) rows.splice(index, 1)
        return route.fulfill({ status: 204 })
      }
    }
    return route.fulfill({
      status: 404,
      json: { error: { code: 'not_found', message: 'Test route not implemented' } },
    })
  })
  return requests
}
