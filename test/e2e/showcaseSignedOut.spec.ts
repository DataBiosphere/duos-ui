import { test, expect, type Page } from '@playwright/test'
import { E2E_PARTNER } from './showcase/entries'
import { stubEmptyBanners } from './support/banners'
import { signInForShowcase } from './support/showcaseSignIn'
import { expectSignInPage } from './support/session'

// The showcase routes are behind sign-in (DT-4565). Runs in `mock` (bffEnabled on) and `legacy`.

const PARTNER_PATH = `/showcase/${E2E_PARTNER.key}`
// A partner link with a query string, which the sign-in redirect keeps.
const PARTNER_LINK = `${PARTNER_PATH}?ref=partner-site`

const showcaseHeading = (page: Page) => page.locator('main').getByRole('heading', { level: 1 })

/** Every showcase lookup the page sends: the BFF proxy in BFF mode, `apiUrl` in legacy mode. */
const recordLookups = (page: Page): string[] => {
  const lookups: string[] = []
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.endsWith('/showcase/datasets')) lookups.push(sent.url())
  })
  return lookups
}

for (const path of ['/data', PARTNER_LINK]) {
  test(`a signed-out visit to ${path} goes to sign-in, keeps the return path, and looks nothing up`, async ({ page }) => {
    const lookups = recordLookups(page)
    await page.goto(path)
    await expectSignInPage(page, path)
    await expect(page.locator('.showcase-template')).toHaveCount(0)
    expect(lookups).toEqual([])
  })
}

test('signing in from the redirect returns to the showcase, which shows its cards', async ({ page }, testInfo) => {
  // Legacy sign-in is a B2C popup, which this project has no provider for. Legacy covers the
  // redirect above and the signed-in page in showcase.spec.ts.
  test.skip(testInfo.project.name === 'legacy', 'needs the mock provider')
  await stubEmptyBanners(page)
  await page.goto(PARTNER_LINK)
  await expectSignInPage(page, PARTNER_LINK)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()

  await expect(page).toHaveURL(url => url.pathname + url.search === PARTNER_LINK)
  await expect(showcaseHeading(page)).toHaveText(E2E_PARTNER.title)
  // The lookup reads the mock Consent through the BFF, as the signed-in user.
  await expect(page.locator('#latest-data-releases').getByRole('article')).not.toHaveCount(0)
})

test('a signed-in visit shows dataset cards from the authenticated lookup', async ({ page }, testInfo) => {
  const lookups = recordLookups(page)
  await signInForShowcase(page, testInfo)
  await page.goto(PARTNER_PATH)
  await expect(showcaseHeading(page)).toHaveText(E2E_PARTNER.title)
  await expect(page.locator('#latest-data-releases').getByRole('article')).not.toHaveCount(0)
  expect(lookups.every(url => new URL(url).pathname.endsWith('/api/showcase/datasets'))).toBe(true)
})
