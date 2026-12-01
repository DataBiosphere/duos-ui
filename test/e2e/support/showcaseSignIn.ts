import type { Page, Route, TestInfo } from '@playwright/test'
import { UNAUTHENTICATED_PATHS } from '../../../server/src/proxy/unauthenticatedPaths'
import { MOCK_AUTHENTICATED_LOOKUP_PATH } from '../mocks/settings'
import { answerLookup } from '../mocks/showcaseLookup'
import { signInThroughMock } from './mockProvider'

/**
 * Signs the page in before a showcase visit (DT-4565: the showcase routes are behind sign-in).
 *
 * - `mock` (BFF mode): the BFF's real OAuth flow against the mock provider. The BFF proxies the
 *   lookup to the mock Consent, which answers it after its token check.
 * - `legacy`: this project has no identity provider, and its `apiUrl` is dev Consent. So the page
 *   starts with a stored legacy session (`OidcUser` and `CurrentUser` in localStorage), and this
 *   page answers every `apiUrl` request itself: a 401 without the stored token (except Consent's
 *   public paths), else the lookup
 *   from the mock catalog, `/api/user/me` from the stored user, and anything else with a 404. A real Consent would reject the token, and
 *   the client signs out on a 401.
 */

const LEGACY_USER = {
  userId: 1,
  displayName: 'Showcase Researcher',
  email: 'showcase.researcher@example.org',
  roles: [{ roleId: 5, name: 'Researcher' }],
}

const ONE_HOUR_SECONDS = 3600

/** Seeded as the stored user's `id_token`, which `Token.getToken()` sends when there is no
 * `idp_access_token`. The stub answers only this exact bearer token. */
const LEGACY_TOKEN = 'legacy-e2e-token'

export const isLegacy = (testInfo: TestInfo): boolean => testInfo.project.name === 'legacy'

/** The page calls `apiUrl` cross-origin, so every answer needs CORS, and a preflight its own. */
export const corsHeaders = async (route: Route): Promise<Record<string, string>> => {
  const origin = await route.request().headerValue('origin')
  return origin === null ? {} : { 'access-control-allow-origin': origin, 'vary': 'Origin' }
}

export const answerPreflight = async (route: Route): Promise<void> => route.fulfill({
  status: 204,
  headers: {
    ...await corsHeaders(route),
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'authorization, content-type, accept, x-app-id',
  },
})

async function answerLegacyApi(route: Route): Promise<void> {
  const request = route.request()
  if (request.method() === 'OPTIONS') return answerPreflight(route)
  const { pathname } = new URL(request.url())
  const json = async (status: number, body: unknown) =>
    route.fulfill({ status, headers: await corsHeaders(route), contentType: 'application/json', body: JSON.stringify(body) })
  // As Consent would: an /api path without the session's token is a 401, and the client signs out.
  // Consent's public paths, such as /oauth2/configuration, take no token.
  const tokenNeeded = !UNAUTHENTICATED_PATHS.has(pathname)
  if (tokenNeeded && await request.headerValue('authorization') !== `Bearer ${LEGACY_TOKEN}`) return json(401, { message: 'Unauthorized' })
  if (request.method() === 'POST' && pathname === MOCK_AUTHENTICATED_LOOKUP_PATH) {
    const { status, body } = await answerLookup(request.postData() ?? '').catch(() => ({ status: 400, body: { message: 'bad lookup' } }))
    return json(status, body)
  }
  if (request.method() === 'GET' && pathname === '/api/user/me') return json(200, LEGACY_USER)
  return json(404, { message: `No stub for ${pathname}` })
}

async function signInLegacy(page: Page): Promise<void> {
  const { apiUrl } = await (await page.request.get('/config.json')).json() as { apiUrl: string }
  const apiOrigin = new URL(apiUrl).origin
  // Registered first, so a spec's own stubs, registered later, still win.
  await page.route(url => url.origin === apiOrigin, answerLegacyApi)
  await page.addInitScript(({ user, token, exp }) => {
    localStorage.setItem('OidcUser', JSON.stringify({ id_token: token, token_type: 'Bearer', profile: { exp } }))
    localStorage.setItem('CurrentUser', JSON.stringify(user))
  }, { user: LEGACY_USER, token: LEGACY_TOKEN, exp: Math.floor(Date.now() / 1000) + ONE_HOUR_SECONDS })
}

export async function signInForShowcase(page: Page, testInfo: TestInfo): Promise<void> {
  if (isLegacy(testInfo)) {
    await signInLegacy(page)
    return
  }
  await signInThroughMock(page, '/')
}
