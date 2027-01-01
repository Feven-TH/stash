import { chromium } from '@playwright/test'
import { loadEnv } from 'vite'

const environment = loadEnv('development', process.cwd(), 'VITE_')
const frontend = 'http://127.0.0.1:5173'
const apiBase = environment.VITE_API_URL?.replace(/\/+$/, '')
if (!apiBase?.endsWith('/api/v1') || !environment.VITE_AUTH_URL)
  throw new Error('Configure the public frontend URLs before this check.')
const browser = await chromium.launch({ channel: 'chrome', headless: false })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
const authOrigin = new URL(environment.VITE_AUTH_URL).origin
page.on('response', (response) => {
  const url = new URL(response.url())
  if (url.origin === authOrigin && /\/(get-session|token|sign-in\/email)$/.test(url.pathname))
    console.log(`Neon ${url.pathname.split('/').slice(-2).join('/')}: HTTP ${response.status()}`)
})
const pending = setInterval(
  () => console.log('Waiting for test-account sign-in in the separate Stash test window…'),
  30000,
)
try {
  await page.goto(frontend + '/login')
  console.log(
    'LIVE_SIGN_IN_READY: Sign in with the dedicated test account in the separate Chrome window. Credentials and tokens stay in that browser and are never recorded.',
  )
  await page.waitForURL((url) => url.pathname === '/library', { timeout: 360000 })
  clearInterval(pending)
  const result = await page.evaluate(async () => {
    const { api } = await import('/src/api/stash.ts')
    const { request } = await import('/src/api/client.ts')
    const nonce = crypto.randomUUID()
    const url = `https://example.com/stash-integration-check-${nonce}`
    let id, bucketID
    const createdTags = []
    let outcome, workflowError
    try {
      bucketID = (await api.createNamed('buckets', `Live check ${nonce}`)).data.id
      for (const name of ['PartialTypography', 'SecondLabel']) {
        createdTags.push((await api.createNamed('tags', `${name}-${nonce}`)).data.id)
      }
      const created = await api.createBookmark({
        url,
        title: `Designing live interfaces ${nonce}`,
        bucket_id: bucketID,
        tag_ids: createdTags,
      })
      id = created.data.id
      const retrieved = await request(`/bookmarks/${id}`)
      if (retrieved.data.id !== id || retrieved.data.url !== url)
        throw new Error('Live retrieval failed.')
      await api.editBookmark(id, { description: 'Architectural live notebook' })
      for (const q of ['SIGNing', 'CHITECT', `integration-check-${nonce}`, `TYPO ${nonce}`]) {
        const result = await api.bookmarks({
          q,
          bucket_id: bucketID,
          tag_id: createdTags[0],
          limit: 1,
        })
        if (result.pagination.total !== 1 || result.data[0]?.id !== id)
          throw new Error('Live combined search failed.')
      }
      const secondPage = await api.bookmarks({ q: nonce, bucket_id: bucketID, page: 2, limit: 1 })
      if (secondPage.pagination.total !== 1 || secondPage.data.length !== 0)
        throw new Error('Live pagination failed.')
      await api.editBookmark(id, { tag_ids: [createdTags[1]], bucket_ids: [] })
      const inbox = await api.bookmarks({ q: nonce, inbox: true, tag_id: createdTags[1] })
      if (!inbox.data.some((item) => item.id === id)) throw new Error('Live Inbox/tag edit failed.')
      const removedTag = await api.bookmarks({ q: nonce, tag_id: createdTags[0] })
      if (removedTag.pagination.total !== 0) throw new Error('Live tag replacement failed.')
      outcome = {
        authenticated: true,
        bookmarkCreated: true,
        bookmarkRetrieved: true,
        transactionalAssignments: true,
        allSearchFields: true,
        combinedFilters: true,
        pagination: true,
        editTagsAndInbox: true,
      }
    } catch (error) {
      workflowError = error
    } finally {
      // Clean up only records created by this test, even after a failed assertion.
      const cleanup = []
      if (id) cleanup.push(api.deleteBookmark(id))
      const bookmarkCleanup = await Promise.allSettled(cleanup)
      const namedCleanup = await Promise.allSettled([
        ...createdTags.map((tagID) => api.deleteNamed('tags', tagID)),
        ...(bucketID ? [api.deleteNamed('buckets', bucketID)] : []),
      ])
      if ([...bookmarkCleanup, ...namedCleanup].some((result) => result.status === 'rejected'))
        workflowError ??= new Error(
          'Live test cleanup failed; remove the uniquely named Live check records from the test account.',
        )
    }
    if (workflowError) throw workflowError
    return outcome
  })
  console.log('LIVE_RESULT:', JSON.stringify({ ...result, testRecordsDeleted: true }))
  await page.evaluate(async () => {
    const { getAuthClient } = await import('/src/lib/auth.ts')
    const result = await (await getAuthClient()).signOut()
    if (result.error) throw new Error('Temporary test session sign-out failed.')
  })
  console.log('Temporary test-browser session signed out.')
} catch {
  console.error(
    'LIVE_CHECK_INCOMPLETE: Check the test window and service configuration. No live-auth success is claimed. Tokens, credentials and personal responses are not printed.',
  )
  process.exitCode = 1
} finally {
  clearInterval(pending)
  await context.close()
  await browser.close()
}
