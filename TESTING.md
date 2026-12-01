# Testing

## Unit & Component Tests (Vitest + RTL)

| Suite | Command |
|---|---|
| Client | `pnpm test` |
| Server | `pnpm --filter duos-server test` |
| Client watch | `pnpm test:watch` |
| Client coverage | `pnpm test:coverage` |

## Browser Component Tests (Vitest + Playwright)

```sh
pnpm test:browser
```

## E2E Tests (Playwright)

Playwright starts six processes and waits for each one:

| Process | Port | Consent upstream | Project |
|---|---|---|---|
| Mock OIDC provider and mock Consent upstream | 3100 (HTTPS), 3200, 3201 (HTTPS) | — | — |
| Fastify, `pnpm run serve` | 3000 | `DUOS_API_URL` (dev Consent) | `chromium` |
| Fastify, `pnpm run serve` | 3001 | the mock | `mock` |
| Fastify, `pnpm run serve`, one callback a minute | 3002 | the mock | `mock-throttle` |
| Fastify, `pnpm run serve`, sessions last 10 s | 3003 | the mock | `mock-short-session` |
| Fastify, `pnpm run serve`, legacy mode | 3004 | `DUOS_API_URL`; the showcase specs answer it in the page | `legacy` |

The four BFF servers use the mock provider as their issuer; `playwright.config.ts` sets
the `DUOS_AZURE_*` and redirect variables for each one. The servers use the
process environment and built `config.json`; export `.env.local` variables
before running. `vite preview` lacks the BFF routes and security controls.

Prerequisites:

- `server.key` and `server.crt` in the project root: run `./scripts/render-configs.sh`.
  The mock provider serves HTTPS with the same pair. If Node does not trust the
  certificate (CI's is self-signed), set `NODE_EXTRA_CA_CERTS=$PWD/server.crt`.
- `local.dsde-dev.broadinstitute.org` resolving to `127.0.0.1` (use `/etc/hosts`).
- Ports 3000, 3001, 3002, 3003, 3004, 3100, 3200 and 3201 free.

### Path A: public specs

No database or credentials required. Use a fresh shell without `DUOS_TEST_SIGNIN_ENABLED=true`.

```sh
cp config/dev.json public/config.json
CI=false pnpm run build:e2e
pnpm exec playwright test about.spec.ts home.spec.ts status.spec.ts liveness.spec.ts
pnpm exec playwright test csp.spec.ts --grep-invert signed-in
```

### Path B: full suite

`role-access`, `studyTemplate` and the signed-in `csp` case use Google service-account tokens through
`/backgroundsignin` → `POST /auth/test-signin`. This tests role access, not B2C login.

#### 1. Server environment

Set these in `.env.local` (see [.env.example](.env.example)):

| Variable | Value |
|---|---|
| `DUOS_DB_HOST`, `DUOS_DB_PORT` | Host-reachable address (usually `localhost`) and published port; Docker's `db` hostname won't resolve |
| `DUOS_DB_NAME`, `DUOS_DB_USER`, `DUOS_DB_PASSWORD` | Database credentials |
| `DUOS_DB_SSL` | `false` for local Postgres without TLS |
| `DUOS_SESSION_SECRET` | 32+ characters: `openssl rand -base64 32` |
| `DUOS_API_URL` | Consent URL, e.g. `https://consent.dsde-dev.broadinstitute.org` |
| `DUOS_TEST_SIGNIN_ENABLED` | `true` |
| `DUOS_TEST_SIGNIN_EMAILS` | Automation emails, derived in step 3 |

`./scripts/render-configs.sh --write_env true` fills database and API values from dev.

#### 2. Session database

Use either:

- Bundled Postgres: follow [DEVNOTES.md](DEVNOTES.md), then run
  `docker compose --env-file .env.local up -d db`. The dump includes the schema.
- Another database: apply the session and audit schema using the server's database and user:

  ```sh
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f test/e2e/sql/user_sessions.sql
  ```

Keep [the schema copy](test/e2e/sql/user_sessions.sql) aligned with the Consent changesets it lists.
If variables are already exported, omit Compose's `--env-file .env.local`.

#### 3. Role credentials

Fetch the five service-account keys from Secret Manager (`gcloud` and `jq` required).
The generated credentials file is gitignored and owner-readable only; the email helper prints no keys.

```sh
./scripts/render-accounts.sh
set -a
source test/e2e/fixtures/duos-automation.env
source .env.local   # skip if server variables are already exported
set +a
export DUOS_TEST_SIGNIN_ENABLED=true
DUOS_TEST_SIGNIN_EMAILS=$(node scripts/e2e-fixture-emails.mjs)
export DUOS_TEST_SIGNIN_EMAILS
```

#### 4. Build and run

```sh
jq '.bffEnabled = true | .showcaseEnabled = true' config/dev.json > public/config.json
CI=false pnpm run build:e2e
pnpm run test:e2e
```

`build:e2e` compiles in the synthetic showcases (`test/e2e/showcase/`) that `showcase.spec.ts`
loads, in place of the real index; no deployed build uses it. `showcaseEnabled` is the rollout flag
that turns the showcase routes on.

See the [CI workflow](.github/workflows/integration-tests.yml) and
[dev/BEE deployment settings](docs/testing/e2e-role-fixture.md).

#### Fixture rules

- Enabling the fixture requires `env: "dev"`, `bffEnabled: true` and a session DB; otherwise startup fails.
- `https://oauth2.googleapis.com/tokeninfo` must be reachable. Attempts time out after 3 seconds; 5xx, network and JSON failures retry once.
- Tokens need an allowlisted, verified email, email/profile scopes and at least 5 minutes remaining.
- Tokens stay server-side. Sessions end at token expiry without refresh; sign-out is local only.

#### Troubleshooting

| Symptom | Check |
|---|---|
| Server won't start | Server log: missing TLS files or invalid fixture/database configuration |
| Sign-in not enabled | Set `DUOS_TEST_SIGNIN_ENABLED` and `DUOS_TEST_SIGNIN_EMAILS`; restart |
| Sign-in 401 | Server log: failing claim or tokeninfo failure |
| Sign-in 429 | Wait a minute; default limit is 300/min/IP (`DUOS_RATE_LIMIT_TEST_SIGNIN_MAX`) |
| Configuration ignored | Rebuild after config.json changes; restart after environment changes. Playwright reuses running servers outside CI, and a reused server keeps its own environment, not the `playwright.config.ts` values (for example the issuer). Stop anything on ports 3000, 3001, 3002, 3003, 3004, 3100, 3200 and 3201 first. |

### CSP check

`csp.spec.ts` collects browser `securitypolicyviolation` events under the policy
served by Fastify; it does not inject or rewrite the policy. The public flow
covers home and status. The authenticated flow uses the researcher fixture and
covers the console through sign-out. Both expect no collected violations after
their response and UI checkpoints. 

A separate harness case requests https://csp-probe.invalid/probe.png and expects
an img-src violation, verifying that violation collection works. CI uses report-only
mode by default; the test observes violations rather than proving requests are
blocked. If the harness fails, inspect page startup, the CSP header, the probe
assertion, and the collector.

### Mock provider specs

`mockHarness.spec.ts` runs in the `mock` project, and proves that the harness
works. `auth.spec.ts` covers the sign-in and sign-out flow and the callback
errors. `session.spec.ts` (story 6-E) covers access-token refresh: success, a terminal
`invalid_grant`, and a transient 503 that keeps the session.
`authThrottle.spec.ts` runs in `mock-throttle`, on a server that allows one
callback a minute. `sessionExpiry.spec.ts` runs in `mock-short-session`: session
expiry is a different clock from the access token, and
`DUOS_SESSION_MAX_AGE_MS` is read once per process. These specs sign in through the BFF's real OAuth
flow against a mock of the B2C tenant, so they need no credentials. Real
Consent rejects the mock's tokens, so their server forwards to the mock Consent
upstream instead. The mocks are in `test/e2e/mocks/`.

All four servers use the host `local.dsde-dev.broadinstitute.org`, and cookies
ignore ports, so all four set the same `sessionId` cookie. Keep each browser
context on one server; a context that visits two overwrites one session with
the other.

```sh
pnpm exec playwright test --project=mock --project=mock-throttle --project=mock-short-session
```

Use the `mockScenario` fixture from `test/e2e/support/mockProvider.ts`. It
registers a scenario for the test and deletes it afterwards. It adds
`scenario=<key>` to the browser's `/authorize` navigation, and the provider
puts the key into the tokens that it mints. Controls never apply globally, so
parallel workers do not affect each other.

```ts
await mockScenario.configure({ provider: { idp: 'microsoft', accessTokenLifetimeSeconds: 90 } })
await signInThroughMock(page, '/')
await mockScenario.configure({ provider: { refresh: 'server_error' } }) // change it mid-test
expect((await mockScenario.stats()).refreshGrants).toBe(1)
```

| Control | Values | Default |
|---|---|---|
| `provider.idp` | `google`, `microsoft`, `omit` (no `idp` claim) | `google` |
| `provider.email` | any string, or `null` (no `email` claim) | `mock-researcher@example.org` |
| `provider.accessTokenLifetimeSeconds` | positive integer | `3600` |
| `provider.issueRefreshToken` | `true`, `false` | `true` |
| `provider.refresh` | `ok`, `invalid_grant`, `server_error` (503), `hang` (see below) | `ok` |
| `provider.authorizeError` | an OAuth error code, e.g. `access_denied`, or `null` | `null` |
| `consent.userMe` | `200`, `401`, `404`, `409` | `200` |
| `consent.profile` | the 200 body, or `null` for a researcher with the `email` claim who accepted the terms of service | `null` |

`stats()` returns the scenario's authorization, code-grant, refresh-grant and
end-session counts, and every request the mock Consent upstream received, with
its `Authorization` header. `GET /duos-api/api/mock/echo` returns the header
that the upstream received; more than one `Authorization` header is a 400. The
mock Consent upstream also serves, without a token, every path in
`server/src/proxy/unauthenticatedPaths.ts`, as real Consent does; every other
path is 404.

Tokens behave as B2C's do:

- An access token expires after `accessTokenLifetimeSeconds`, and the mock
  Consent upstream then answers 401.
- A refresh that issues a new refresh token revokes the one it redeemed, so
  reusing that gets `invalid_grant`. With `issueRefreshToken: false` the
  redeemed token stays valid, as the BFF keeps using it. A failed refresh keeps
  it too, so a retry after `server_error` can succeed.
- `sub` is fixed at sign-in. Changing `email` mid-test changes only the `email`
  claim of later tokens.
- Deleting a scenario revokes its tokens.

With `hang`, the BFF gives up only at `openid-client`'s 30-second timeout,
which equals Playwright's default test timeout. A spec that uses it must call
`test.setTimeout()` with a longer limit.

The provider keeps two B2C behaviors: without the client ID in `scope` the token
response has no access token, and without `offline_access` it has no refresh
token. It checks the client secret and PKCE, and redirects only to the registered
`/auth/callback` and `/post-logout` URIs of the four servers.

A spec that needs global mock state must run in its own project that depends
on `chromium`, `mock`, `mock-throttle` and `mock-short-session`, with one worker. No spec needs this today.

### Legacy mode

The `legacy` project runs against a server with `bffEnabled` off, where the browser calls Consent's
anonymous `POST /showcase/datasets` itself, at `showcaseApiUrl`
([data-showcase-lookup.md](docs/data-showcase-lookup.md)). Its webServer runs
`test/e2e/support/writeLegacyConfig.ts`, which copies `build/config.json` to the OS temp directory
with `bffEnabled: false` and `showcaseApiUrl` set to the mock (`https://local.dsde-dev.broadinstitute.org:3201`),
and starts the server with `CONFIG_PATH` pointing at the copy. The server enforces its CSP
(`DUOS_CSP_REPORT_ONLY=false`), so a spec can show what the policy blocks, and keeps `DUOS_API_URL`:
the mock's origin must be admitted by the path-scoped showcase source, not by `apiUrl`.

The mock Consent upstream answers the anonymous `/showcase/datasets` on both of its ports, with no token. HTTPS
on 3201 is for the browser, because the enforced policy's `upgrade-insecure-requests` would rewrite
a plain-HTTP URL. It answers a preflight from the legacy origin only, and a POST as
`test/e2e/mocks/showcaseLookup.ts` describes: a contract example's request from
`test/fixtures/showcase/contracts.ts` gets that example's response, another request with a known
mode gets `catalogMock.ts`'s answer, and a request with an `Authorization` header or a cookie is a 400.

The showcase pages are behind sign-in, and their lookup is Consent's authenticated
`POST /api/showcase/datasets` (DT-4565). `showcase.spec.ts` and `showcaseSignedOut.spec.ts` run here
and in `mock`, so the pages are checked in both modes. In `mock` they sign in through the mock
provider, and the mock Consent answers the lookup after its token check. This project has no
identity provider, so `test/e2e/support/showcaseSignIn.ts` starts the page with a stored legacy
session and answers every `apiUrl` request in the page: the lookup from the mock catalog,
`/api/user/me` from the stored user, and anything else with a 404. The signed-out redirect is
checked here, but the return after sign-in only in `mock`. No credentials are needed:

```sh
jq '.showcaseEnabled = true' config/dev.json > public/config.json
CI=false pnpm run build:e2e
pnpm exec playwright test --project=legacy
```

Playwright still starts every webServer, so the other servers' prerequisites apply. To run legacy
specs alone, start `pnpm exec tsx test/e2e/mocks/main.ts` and the legacy server with the command and
environment in `playwright.config.ts` first; outside CI, Playwright reuses a server that answers its
health URL.

### Session cleanup

Role-access, CSP and mock harness tests sign out; other sessions remain stored after expiry. A new
mock spec must sign out too, with `signOutThroughMock` or the UI, or it leaves its session row. The E2E
schema has no scheduled cleanup. Delete only each test's recorded session IDs;
truncating `user_sessions` breaks parallel tests.
