# Data Showcase Catalog Lookup

Showcase pages (`/data` and `/showcase/:key`) are behind sign-in. They get dataset summaries and
hero counts from Consent's `POST /api/showcase/datasets` as the signed-in user (DT-4565). This
document is the duos-ui side of that contract: how the browser calls the lookup, which environments
make lookups, and what each failure looks like. The request and response shapes are the zod schemas
in `src/showcases/schema.ts`. The decisions behind them are in consent
`docs/plans/data-showcase-contracts.md`, `docs/plans/data-showcase-delivery-plan.md` (section 3) and
`docs/plans/data-showcase-authenticated-plan.md`.

## How the browser reaches the lookup

Call `lookupShowcaseDatasets(request, signal?)` from `src/libs/ajax/ShowcaseCatalog.ts`. It posts to
`${apiUrl}/api/showcase/datasets` through `fetchAdapter`, like any other `/api` call: in BFF mode
with the session cookie and CSRF token, in legacy mode with the bearer token. A 401 signs the user
out. A 400, a 429 and Consent's role refusal (403) are expected answers, so the adapter leaves them
unreported.

The client parses every response with the contract schema for the request's mode. A response
outside the contract fails, so an unsafe value (for example an `accessUrl` with the `javascript:`
scheme) does not reach a renderer.

## Which environments make lookups

The lookup reads the Consent at `apiUrl`, the same one as the signed-in pages. It needs no setting
of its own.

| Environment | Lookups | Why |
| ----------- | ------- | --- |
| Production | Every showcase | Showcase configs list production identifiers. |
| Local, dev and staging | Catalog fixture showcases only | `DUOS-` identifiers come from a sequence in each environment, so a registry entry outside production makes no lookup and opens no handoff: the preview shows its layout only (DT-4565). A manual health check run on `develop` checks the identifiers against production before the showcase goes live. See Steps 6 and 8 in [data-showcase.md](data-showcase.md). |
| Functional test (request flows) | The `request-flow-fixture` showcase | Synthetic datasets seeded in the local database (consent's `scripts/seed-showcase-fixture.sh`). The lookup and the handoffs read the same database. Dev and staging have no seeded fixture. |

## Rollout flag

`showcaseEnabled` in `config.json` turns the showcase pages on. Only the boolean `true` turns them on;
a missing key or any other value leaves them off. While it is off, `/data` and every
`/showcase/:key` render the not-found page, whatever the index says. With it on, a route renders only
a `live`, unretired entry that has a config; the flagship renders at `/data` only. A hidden or
unknown key gets the same not-found page. The exception is a preview: when `env` in `config.json` is
`local`, `dev` or `staging`, a `hidden` entry renders as if it were `live`, so a reviewer can see it
before it goes live. Any other `env`, `prod` or a missing one included, keeps hidden entries not
found. `loadShowcase` in
`src/components/showcase/loadShowcase.ts` applies these rules. Enabling the flag is the
launch, and turning it off is the rollback (delivery plan, S5.1).

## Failures

Consent checks the request against the contract and answers 400 `{"message": "..."}` for one outside
it. Its rate limit is one budget per user across `api/` (a 429 with `Retry-After`).

The client turns each failure into a `ShowcaseLookupError`:

| `reason` | When | Also carries |
| -------- | ---- | ------------ |
| `network` | The request did not get a response | — |
| `forbidden` | Consent's role refusal: a signed-in user without a role the lookup allows, such as a signing official who is not also a researcher | `status` |
| `http` | Any other non-2xx status | `status`; `message` from a Consent 400; `retryAfterSeconds` from a 429 |
| `invalid_response` | The body is not JSON, or it is outside the contract | `status` |

A page shows a failed lookup as a retryable unavailable state. It never shows mock data in its
place.

## Tests and the mock

`test/fixtures/showcase/catalogMock.ts` is an in-memory lookup with the client's signature. Its rows
are synthetic and come from the examples in `test/fixtures/showcase/contracts.ts`. It is under
`test/`, so a deployed build cannot import it. Use it in a unit test like this:

```ts
vi.mock('src/libs/ajax/ShowcaseCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/ajax/ShowcaseCatalog')>(),
  lookupShowcaseDatasets: vi.fn(),
}))
vi.mocked(lookupShowcaseDatasets).mockImplementation(createShowcaseCatalogMock())
```

Mock only `lookupShowcaseDatasets`. A bare `vi.mock('src/libs/ajax/ShowcaseCatalog')` also mocks
`ShowcaseLookupError`: an error a test builds is then not an `Error`, and has no message, `reason`,
`status` or `retryAfterSeconds`, so error and retry handling can't be tested.

The mock does not check Consent's input limits. Test those against Consent.

## The anonymous route

Consent's anonymous `POST /showcase/datasets`, the BFF's `/public/showcase/datasets` proxy
(`DUOS_SHOWCASE_API_URL`), the legacy `showcaseApiUrl` setting and its CSP source remain from the
first design, but the client no longer calls them, and the anonymous route stays off in every
deployed Consent.
