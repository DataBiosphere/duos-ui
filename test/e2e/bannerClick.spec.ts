import type { Request, Route } from '@playwright/test'
import { test, expect, signOutThroughMock } from './support/mockProvider'
import { isBannerFeed } from './support/banners'

// The header renders banners above the navigation, so a banner that arrived between the press and
// the release of a click used to move Sign In from under the cursor, and the click was lost.

const BANNER = { id: 'e2e-mid-click', active: true, message: 'Arrived mid-click', level: 'info' }
// The app's GET sends a JSON content type, so the browser asks a preflight first.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }

test('a banner that arrives during a click on Sign In does not stop sign-in', async ({ page, mockScenario }) => {
  let heldRoute: (route: Route) => void = () => {}
  const bannerRequested = new Promise<Route>((resolve) => {
    heldRoute = resolve
  })
  let held = false
  // Registered after the fixture's empty feed, so it answers first. Only the first GET is held.
  await page.route(isBannerFeed, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    if (held) {
      await route.fulfill({ json: [BANNER], headers: CORS })
      return
    }
    held = true
    heldRoute(route)
  })
  const loginRequests: Request[] = []
  page.on('request', (request) => {
    if (request.url().includes('/auth/login')) loginRequests.push(request)
  })

  await page.goto('/')
  const route = await bannerRequested
  const signIn = page.getByRole('button', { name: 'Sign In', exact: true })
  await expect(signIn).toBeVisible()
  // A font swap or an unsized header image would also move Sign In, so let both settle first.
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(() => [...document.querySelectorAll('nav img')].every(img => (img as HTMLImageElement).complete))
  const box = (await signIn.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()

  const bannerReceived = page.waitForEvent('requestfinished', request => request === route.request())
  await route.fulfill({ json: [BANNER], headers: CORS })
  await bannerReceived
  // Once the page has the response, two frames are enough for React to commit the banner, had it not been held.
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/duos-banners-')))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  expect(await signIn.boundingBox()).toEqual(box)

  await page.mouse.up()
  await expect(page).toHaveURL(/\/researcher_console_dashboard$/)
  expect(loginRequests.map(request => request.method())).toEqual(['POST'])
  expect(await mockScenario.stats()).toMatchObject({ authorizations: 1, codeGrants: 1 })

  await signOutThroughMock(page)
})
