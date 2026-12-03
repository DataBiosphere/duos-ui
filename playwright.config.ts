import { defineConfig, devices } from '@playwright/test'
import { BASE_URL, LEGACY_BASE_URL, MOCK_BASE_URL, SHORT_SESSION_BASE_URL, SHORT_SESSION_MAX_AGE_MS, THROTTLE_BASE_URL } from './test/e2e/support/baseUrl'
import {
  callbackUri,
  LEGACY_CONFIG_PATH,
  MOCK_CLIENT_ID,
  MOCK_CLIENT_SECRET,
  MOCK_CONSENT_URL,
  MOCK_OIDC_DISCOVERY_URL,
  postLogoutUri,
} from './test/e2e/mocks/settings'

// Specs that sign in through the mock OIDC provider (DT-4069). Real Consent
// rejects the mock's tokens, so they run against the mock Consent upstream.
// Naming a spec here keeps it out of `chromium`, where real Consent would reject
// every mock token.
const MOCK_SPECS = ['auth.spec.ts', 'session.spec.ts', 'mockHarness.spec.ts', 'showcaseHandoff.spec.ts']
// Specs that need a server of their own, because they change its rate limits.
const THROTTLE_SPECS = ['authThrottle.spec.ts']
// Specs that need a server of their own, because they change its session lifetime.
const SHORT_SESSION_SPECS = ['sessionExpiry.spec.ts']
// Specs for legacy mode (bffEnabled off), where the browser calls showcaseApiUrl directly.
const LEGACY_SPECS = ['legacyMode.spec.ts']
// Specs that run in both modes: in `mock` (bffEnabled on) and in `legacy`. The showcase pages need
// a session (DT-4565), and the mock provider gives one without the role fixture's dev Consent.
const BOTH_MODES_SPECS = ['showcase.spec.ts', 'showcaseSignedOut.spec.ts']

// The four BFF servers use the mock provider as their issuer; the legacy server
// gets no oidcEnv. The role specs never run a callback, so a real B2C issuer
// would only add a discovery call at boot. The mock redirects only to the URIs
// it registers for each base URL.
const oidcEnv = (baseUrl: string): Record<string, string> => ({
  DUOS_AZURE_ISSUER_URL: MOCK_OIDC_DISCOVERY_URL,
  DUOS_AZURE_CLIENT_ID: MOCK_CLIENT_ID,
  DUOS_AZURE_CLIENT_SECRET: MOCK_CLIENT_SECRET,
  DUOS_OAUTH_REDIRECT_URI: callbackUri(baseUrl),
  DUOS_POST_LOGOUT_REDIRECT_URI: postLogoutUri(baseUrl),
})

// Failure evidence for the projects that use only mock data: a trace and a
// screenshot of each failed try, kept in test-results/. Not for `chromium`:
// it types a real access token into the page, and CI uploads test-results/
// to a public repository.
const failureEvidence = {
  trace: 'retain-on-failure',
  screenshot: 'only-on-failure',
} as const

const serverDefaults = {
  command: 'pnpm run serve',
  ignoreHTTPSErrors: true,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI,
}

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      // Role fixture specs, against real dev Consent.
      name: 'chromium',
      testIgnore: [...MOCK_SPECS, ...THROTTLE_SPECS, ...SHORT_SESSION_SPECS, ...LEGACY_SPECS, ...BOTH_MODES_SPECS],
      // Up to three sign-in attempts, each as long as 8 seconds, plus the waits between them.
      timeout: 60_000,
      // Not test-results/, which CI uploads to a public repository: a failed test's
      // error-context.md can show the access token on /backgroundsignin.
      outputDir: 'test-results-chromium',
      use: { ...devices['Desktop Chrome'] },
      retries: process.env.CI ? 1 : 0,
    },
    {
      // OAuth flow and session lifecycle specs, against the mock Consent upstream.
      name: 'mock',
      testMatch: [...MOCK_SPECS, ...BOTH_MODES_SPECS],
      use: { ...devices['Desktop Chrome'], ...failureEvidence, baseURL: MOCK_BASE_URL },
      retries: process.env.CI ? 1 : 0,
    },
    {
      // A throttled callback. No retry: the allowance lasts a minute, so a retry
      // would meet a server that the first attempt already spent.
      name: 'mock-throttle',
      testMatch: THROTTLE_SPECS,
      use: { ...devices['Desktop Chrome'], ...failureEvidence, baseURL: THROTTLE_BASE_URL },
    },
    {
      // Session expiry, on a server whose sessions last 10 seconds.
      name: 'mock-short-session',
      testMatch: SHORT_SESSION_SPECS,
      use: { ...devices['Desktop Chrome'], ...failureEvidence, baseURL: SHORT_SESSION_BASE_URL },
      retries: process.env.CI ? 1 : 0,
    },
    {
      // Legacy mode: no BFF routes and no identity provider. The showcase specs start from a stored
      // legacy session and answer apiUrl in the page (support/showcaseSignIn.ts).
      name: 'legacy',
      testMatch: [...LEGACY_SPECS, ...BOTH_MODES_SPECS],
      use: { ...devices['Desktop Chrome'], ...failureEvidence, baseURL: LEGACY_BASE_URL },
      retries: process.env.CI ? 1 : 0,
    },
  ],
  // Serve the production build through Fastify to exercise its headers and
  // routes. DUOS_API_URL is read once per process, so each Consent upstream
  // needs its own server instance.
  webServer: [
    {
      // The mock OIDC provider and the mock Consent upstream, in one process.
      command: 'pnpm exec tsx test/e2e/mocks/main.ts',
      url: MOCK_OIDC_DISCOVERY_URL,
      ignoreHTTPSErrors: true,
      timeout: 30_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      ...serverDefaults,
      url: `${BASE_URL}/health`,
      env: { PORT: '3000', ...oidcEnv(BASE_URL) },
    },
    {
      ...serverDefaults,
      url: `${MOCK_BASE_URL}/health`,
      env: {
        PORT: '3001',
        ...oidcEnv(MOCK_BASE_URL),
        DUOS_API_URL: MOCK_CONSENT_URL,
        // The same Consent as DUOS_API_URL, so the server turns showcase handoffs on (DT-4354).
        DUOS_SHOWCASE_API_URL: MOCK_CONSENT_URL,
        // The mock provider replaces the role fixture here.
        DUOS_TEST_SIGNIN_ENABLED: 'false',
        // Every mock spec signs in from one IP. Raise the limits so that
        // parallel workers do not throttle each other.
        DUOS_RATE_LIMIT_LOGIN_MAX: '600',
        DUOS_RATE_LIMIT_CALLBACK_MAX: '600',
      },
    },
    {
      ...serverDefaults,
      url: `${THROTTLE_BASE_URL}/health`,
      env: {
        PORT: '3002',
        ...oidcEnv(THROTTLE_BASE_URL),
        DUOS_API_URL: MOCK_CONSENT_URL,
        DUOS_TEST_SIGNIN_ENABLED: 'false',
        DUOS_RATE_LIMIT_LOGIN_MAX: '600',
        DUOS_RATE_LIMIT_CALLBACK_MAX: '1',
      },
    },
    {
      ...serverDefaults,
      url: `${SHORT_SESSION_BASE_URL}/health`,
      env: {
        PORT: '3003',
        ...oidcEnv(SHORT_SESSION_BASE_URL),
        DUOS_API_URL: MOCK_CONSENT_URL,
        DUOS_TEST_SIGNIN_ENABLED: 'false',
        DUOS_SESSION_MAX_AGE_MS: String(SHORT_SESSION_MAX_AGE_MS),
        DUOS_RATE_LIMIT_LOGIN_MAX: '600',
        DUOS_RATE_LIMIT_CALLBACK_MAX: '600',
      },
    },
    {
      // The build's config.json with bffEnabled off and showcaseApiUrl at the
      // mock; see writeLegacyConfig.ts. DUOS_API_URL keeps its value: pointed
      // at the mock, apiUrl's origin would admit the lookup without the CSP's
      // path-scoped showcase source.
      ...serverDefaults,
      command: `pnpm exec tsx test/e2e/support/writeLegacyConfig.ts && ${serverDefaults.command}`,
      url: `${LEGACY_BASE_URL}/health`,
      env: {
        PORT: '3004',
        CONFIG_PATH: LEGACY_CONFIG_PATH,
        // Enforced, so the spec can show what the policy blocks.
        DUOS_CSP_REPORT_ONLY: 'false',
        // The role fixture requires bffEnabled, so the server would not start.
        DUOS_TEST_SIGNIN_ENABLED: 'false',
      },
    },
  ],
})
