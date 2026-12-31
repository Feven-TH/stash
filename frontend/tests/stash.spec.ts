import { expect, test } from '@playwright/test'
import { collection, mockStash, sampleBookmarks } from './fixtures'

test('responsive library, real labels, list layout and persistent light theme', async ({
  page,
}, testInfo) => {
  await mockStash(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Everything you save.' })).toBeVisible()
  await expect(page.locator('.bookmark-card')).toHaveCount(6)
  await expect(
    page.locator('.bookmark-card').first().getByText('Design inspiration', { exact: true }),
  ).toBeVisible()
  await expect(page.locator('.bookmark-card').first().getByText('#read-later')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: testInfo.outputPath('library-dark.png'), fullPage: true })
  await page.getByRole('button', { name: 'List view', exact: true }).click()
  await expect(page.locator('.bookmark-list')).toBeVisible()
  await page.reload()
  await expect(page.locator('.bookmark-list')).toBeVisible()
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Morning light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.goto('/library')
  await page.getByRole('button', { name: 'Grid view', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('library-light.png'), fullPage: true })
  expect(errors).toEqual([])
})

test('save, duplicate prevention, edit, organize, refresh and delete', async ({ page }) => {
  const requests = await mockStash(page)
  await page.goto('/library')
  await page
    .getByRole('button', { name: 'Save a link', exact: true })
    .filter({ visible: true })
    .click()
  await page
    .getByRole('textbox', { name: 'Link', exact: true })
    .fill('https://example.com/a-good-find')
  await page.getByRole('textbox', { name: 'Title optional' }).fill('A good find')
  await page.getByRole('button', { name: 'Save link', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.bookmark-card')).toHaveCount(7)
  await page
    .getByRole('button', { name: 'Save a link', exact: true })
    .filter({ visible: true })
    .click()
  await page
    .getByRole('textbox', { name: 'Link', exact: true })
    .fill('https://example.com/a-good-find')
  await page.getByRole('button', { name: 'Save link', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('This already exists in your stash.')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(7)
  const card = page
    .locator('.bookmark-card')
    .filter({ has: page.getByRole('heading', { name: 'A good find', exact: true }) })
  await expect(card.getByText('Gathering details')).toBeVisible()
  await card.getByRole('button', { name: 'Options for A good find' }).click()
  await page.getByRole('menuitem', { name: 'Edit bookmark' }).click()
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('A better find')
  await page.getByRole('textbox', { name: 'Description' }).fill('Worth keeping.')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const edited = page
    .locator('.bookmark-card')
    .filter({ has: page.getByRole('heading', { name: 'A better find' }) })
  await edited.getByRole('button', { name: 'Options for A better find' }).click()
  await page.getByRole('menuitem', { name: 'Organize', exact: true }).click()
  await page.getByRole('button', { name: 'Choose collections', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Design inspiration', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Choose tags', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: 'read-later', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Save organization' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(edited.getByText('Design inspiration', { exact: true })).toBeVisible()
  expect(
    requests.some(
      (r) =>
        r.method === 'PATCH' &&
        (r.body as { bucket_ids?: string[] })?.bucket_ids?.includes(collection.id),
    ),
  ).toBe(true)
  await edited.getByRole('button', { name: 'Options for A better find' }).click()
  await page.getByRole('menuitem', { name: 'Delete bookmark' }).click()
  await page.getByRole('button', { name: 'Delete bookmark', exact: true }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(6)
  const first = page.locator('.bookmark-card').first()
  await first.getByRole('button').click()
  await page.getByRole('menuitem', { name: 'Refresh details' }).click()
  await expect(first.getByText('Gathering details')).toBeVisible()
  expect(requests.some((r) => r.method === 'POST' && r.path.endsWith('/refresh'))).toBe(true)
})

test('search, filters and full collection reorder', async ({ page }) => {
  const requests = await mockStash(page)
  await page.goto('/search')
  await page
    .getByRole('searchbox', { name: 'Search bookmarks' })
    .pressSequentially('typography', { delay: 20 })
  await expect(page.getByRole('searchbox', { name: 'Search bookmarks' })).toHaveValue('typography')
  await expect(page.locator('.bookmark-card')).toHaveCount(1)
  await expect(page.locator('.bookmark-card h3')).toHaveText(
    'A practical guide to better typography',
  )
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('button', { name: 'Filter by collection', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Design inspiration', exact: true }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(2)
  await page.getByRole('button', { name: 'Sort bookmarks', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Collection order', exact: true }).click()
  await page.getByRole('button', { name: 'Filter by collection', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'All collections', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sort bookmarks', exact: true })).toContainText(
    'Newest first',
  )
  await page.goto(`/collections/${collection.id}`)
  await page.getByRole('button', { name: 'Collection options' }).click()
  await page.getByRole('menuitem', { name: 'Arrange bookmarks' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: `Move ${sampleBookmarks[1].title} up` }).click()
  await page.getByRole('button', { name: 'Save order' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const order = requests.find((r) => r.method === 'PATCH' && r.path.endsWith('/bookmarks/order'))
  expect(order?.body).toEqual({ bookmark_ids: [sampleBookmarks[1].id, sampleBookmarks[0].id] })
})

test('collections and tags CRUD, dialog focus and Escape', async ({ page }) => {
  await mockStash(page)
  await page.goto('/collections')
  const create = page.getByRole('button', { name: 'New collection', exact: true })
  await create.click()
  await expect(page.getByRole('textbox', { name: 'Collection name' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(create).toBeFocused()
  await create.click()
  await page.getByRole('textbox', { name: 'Collection name' }).fill('Weekend reads')
  await page.getByRole('button', { name: 'Create collection', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Weekend reads' })).toBeVisible()
  await page.getByRole('button', { name: 'Options for Weekend reads' }).click()
  await page.getByRole('menuitem', { name: 'Rename collection' }).click()
  await page.getByRole('textbox', { name: 'Collection name' }).fill('Sunday reads')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: 'Sunday reads' })).toBeVisible()
  await page.getByRole('button', { name: 'Options for Sunday reads' }).click()
  await page.getByRole('menuitem', { name: 'Delete collection' }).click()
  await page.getByRole('button', { name: 'Delete collection', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sunday reads' })).toHaveCount(0)
  await page.goto('/tags')
  await page.getByRole('button', { name: 'New tag' }).click()
  await page.getByRole('textbox', { name: 'Tag name' }).fill('inspiration')
  await page.getByRole('button', { name: 'Create tag', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'inspiration', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Options for inspiration' }).click()
  await page.getByRole('menuitem', { name: 'Rename tag' }).click()
  await page.getByRole('textbox', { name: 'Tag name' }).fill('ideas')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: 'ideas', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Options for ideas' }).click()
  await page.getByRole('menuitem', { name: 'Delete tag' }).click()
  await page.getByRole('button', { name: 'Delete tag', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'ideas', exact: true })).toHaveCount(0)
})

test('signed-out guard, sign-in errors, sign-in and sign-out', async ({ page }, testInfo) => {
  await mockStash(page, { authenticated: false })
  await page.goto('/library')
  await expect(page).toHaveURL(/\/login/)
  await page.screenshot({ path: testInfo.outputPath('sign-in.png'), fullPage: true })
  await page.getByRole('textbox', { name: 'Email address' }).fill('alex@example.test')
  await page.getByLabel('Password', { exact: true }).fill('bad-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Invalid email or password')
  await page.getByLabel('Password', { exact: true }).fill('good-test-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/library/)
  await expect(page.locator('.bookmark-card')).toHaveCount(6)
  await page
    .getByRole('button', { name: 'Account menu', exact: true })
    .filter({ visible: true })
    .click()
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('empty state and expired session', async ({ page }) => {
  await mockStash(page, { empty: true })
  await page.goto('/library')
  await expect(
    page.getByRole('heading', { name: 'Your next good find starts here.' }),
  ).toBeVisible()
})

test('API error state is actionable', async ({ page }) => {
  await mockStash(page, { fail: true })
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Couldn’t load your stash.' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('API rejection expires the session without showing protected data', async ({ page }) => {
  await mockStash(page, { expired: true })
  await page.goto('/library')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText('Please sign in to continue to your stash.')).toBeVisible()
  await expect(page.locator('.bookmark-card')).toHaveCount(0)
})

test('pagination uses the server total and keeps pages separate', async ({ page }) => {
  await mockStash(page, { count: 31 })
  await page.goto('/library')
  await expect(page.locator('.bookmark-card')).toHaveCount(24)
  await expect(page.getByText('Showing 1–24 of 31 bookmarks')).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(7)
  await expect(page.getByText('Showing 25–31 of 31 bookmarks')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(24)
})

test('registration creates an SDK session and opens the library', async ({ page }) => {
  await mockStash(page, { authenticated: false })
  await page.goto('/register')
  await page.getByRole('textbox', { name: 'Your name' }).fill('Alex Morgan')
  await page.getByRole('textbox', { name: 'Email address' }).fill('alex@example.test')
  await page.getByLabel('Password', { exact: true }).fill('good-test-password')
  await page.getByRole('button', { name: 'Create your space', exact: true }).click()
  await expect(page).toHaveURL(/\/library/)
  await expect(page.locator('.bookmark-card')).toHaveCount(6)
})

test('a rejected SDK token request returns to sign-in', async ({ page }) => {
  await mockStash(page, { tokenExpired: true })
  await page.goto('/library')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.locator('.bookmark-card')).toHaveCount(0)
})

test('searchable inline creation selects tags and collection before saving', async ({
  page,
}, testInfo) => {
  const requests = await mockStash(page)
  await page.goto('/library')
  await page
    .getByRole('button', { name: 'Save a link', exact: true })
    .filter({ visible: true })
    .click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByRole('button', { name: 'Choose collection', exact: true }),
  ).toContainText('Inbox')
  await dialog
    .getByRole('textbox', { name: 'Link', exact: true })
    .fill('https://example.com/new-picker-find')
  await dialog.getByRole('textbox', { name: 'Title optional' }).fill('Picker find')
  await dialog.getByRole('button', { name: 'Choose collection', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Search collections', exact: true })
    .fill('Weekend research')
  await page
    .getByRole('menuitem', { name: 'Create collection “Weekend research”', exact: true })
    .click()
  await expect(
    dialog.getByRole('button', { name: 'Choose collection', exact: true }),
  ).toContainText('Weekend research')
  await dialog.getByRole('button', { name: 'Choose tags', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search tags', exact: true }).fill('read')
  await page.getByRole('menuitemcheckbox', { name: 'read-later', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search tags', exact: true }).fill('fresh ideas')
  await page.getByRole('menuitem', { name: 'Create tag “fresh ideas”', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Remove fresh ideas', exact: true })).toHaveCount(
    1,
  )
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'fresh ideas', exact: true }),
  ).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Remove read-later', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('save-with-pickers.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await dialog.getByRole('button', { name: 'Save link', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const create = requests.find((r) => r.method === 'POST' && r.path === '/bookmarks')
  const bucket = requests.find((r) => r.method === 'POST' && r.path === '/buckets')
  const tag = requests.find((r) => r.method === 'POST' && r.path === '/tags')
  expect(bucket?.body).toEqual({ name: 'Weekend research' })
  expect(tag?.body).toEqual({ name: 'fresh ideas' })
  expect(create?.body).toMatchObject({
    title: 'Picker find',
    tag_ids: [expect.any(String)],
    bucket_id: expect.any(String),
  })
  const card = page
    .locator('.bookmark-card')
    .filter({ has: page.getByRole('heading', { name: 'Picker find', exact: true }) })
  await expect(card.getByText('Weekend research', { exact: true })).toBeVisible()
  await expect(card.getByText('#fresh ideas', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Options for Picker find' }).click()
  await page.getByRole('menuitem', { name: 'Edit bookmark', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove fresh ideas', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Remove fresh ideas', exact: true }).click()
  await page.getByRole('button', { name: 'Choose tags', exact: true }).click()
  const search = page.getByRole('textbox', { name: 'Search tags', exact: true })
  await search.fill('A new editing tag')
  await search.press('Enter')
  await expect(
    page.getByRole('button', { name: 'Remove A new editing tag', exact: true }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(card.getByText('#A new editing tag', { exact: true })).toBeVisible()
  await expect(card.getByText('#fresh ideas', { exact: true })).toHaveCount(0)
  await page.goto('/search?q=EDITing%20picker')
  await expect(page.locator('.bookmark-card')).toHaveCount(1)
})

test('picker keyboard navigation and Inbox selection', async ({ page }) => {
  const requests = await mockStash(page)
  await page.goto('/library')
  await page
    .getByRole('button', { name: 'Save a link', exact: true })
    .filter({ visible: true })
    .click()
  await page
    .getByRole('textbox', { name: 'Link', exact: true })
    .fill('https://example.com/inbox-keyboard')
  const trigger = page.getByRole('button', { name: 'Choose collection', exact: true })
  await trigger.click()
  const search = page.getByRole('textbox', { name: 'Search collections', exact: true })
  await expect(search).toBeFocused()
  await search.fill('DESIGN')
  await search.press('ArrowDown')
  await expect(
    page.getByRole('menuitemradio', { name: 'Design inspiration', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(trigger).toContainText('Design inspiration')
  await trigger.click()
  await page.getByRole('menuitemradio', { name: 'Inbox', exact: true }).click()
  await expect(trigger).toContainText('Inbox')
  await page.getByRole('button', { name: 'Save link', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(requests.find((r) => r.method === 'POST' && r.path === '/bookmarks')?.body).toEqual({
    url: 'https://example.com/inbox-keyboard',
    tag_ids: [],
  })
})
