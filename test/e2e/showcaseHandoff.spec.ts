import { test, expect, signOutThroughMock } from './support/mockProvider'
import { expectSignInPage } from './support/session'

// The masthead search handoff (DT-4354, S3.2), end to end against the mock provider. The flagship
// is behind sign-in (DT-4565), so a visitor signs in from the redirect, comes back to it, and
// searches into the data library. The synthetic flagship (test/e2e/showcase) turns the masthead on
// and is a catalog fixture; the mock server's API is the mock Consent, so handoffs open.

const SEARCH = 'heart & lung'
const LIBRARY_RETURN_PATH = `/datalibrary?${new URLSearchParams({ query: SEARCH }).toString()}`

test('a masthead search after sign-in lands on the library with the same query', async ({ page, mockScenario }) => {
  await page.goto('/data')
  await expectSignInPage(page, '/data')
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/data')

  const search = page.getByRole('searchbox', { name: 'Search DUOS datasets' })
  await search.fill(SEARCH)
  await search.press('Enter')

  await expect(page).toHaveURL(url => url.pathname + url.search === LIBRARY_RETURN_PATH)
  expect(await mockScenario.stats()).toMatchObject({ authorizations: 1, codeGrants: 1 })

  await signOutThroughMock(page)
})
