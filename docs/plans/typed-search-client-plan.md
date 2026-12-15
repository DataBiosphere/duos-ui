# Typed Search Client and Migration Flag — Plan

Ticket: [DT-4512](https://broadworkbench.atlassian.net/browse/DT-4512) (backlog U1, epic
[DT-4500](https://broadworkbench.atlassian.net/browse/DT-4500), "Retire Elasticsearch: move DUOS
search to PostgreSQL").

**Status: proposal (2026-12-03), corrected on 2026-12-04 and 2026-12-07.** Slices 1, 2, 3 and 6
are merged (#4209). Slices 4 and 5 remain; sections 4.4 and 4.5 take in the review of the merged
slices. Section 7 lists the questions for the team; they are still open.

## 1. Purpose

Consent replaces its two Elasticsearch search endpoints with one typed endpoint,
`POST /api/search`. DT-4512 gives duos-ui a client for that endpoint, a flag for the migration, and
shared mocks, so that the UI tickets that follow can each move one page and merge on their own.

DT-4512 moves no page. With the flag off or on, every page keeps its search requests of today.

The contract is in the consent repository, under `docs/plans/`:

- `typed-search-contract.md`: the endpoint, the request, the response, the limits and the errors.
- `typed-search-examples-datasets.md`, `typed-search-studies.md`, `typed-search-examples-assets.md`
  and `typed-search-counts.md`: the examples of each view.
- `elasticsearch-to-postgresql-plan.md`: the design. Its section 9.2 puts the duos-ui change
  behind a feature flag.

## 2. Search in duos-ui today

- `src/libs/ajax/DataSet.ts` has two search methods. `searchDatasetIndex` posts an Elasticsearch
  query to `/api/dataset/search/index` and returns `DatasetTerm[]`. `searchDatasetIndexV2` posts
  to `/api/dataset/search/index/v2` and returns `ElasticsearchResponse` (rows, a total and
  aggregations).
- The callers build Elasticsearch queries and read Elasticsearch shapes (`src/types/elastic.ts`):
  the Data Library and Submissions hooks (`useLibraryData`, `useLibraryTabCounts`,
  `useStudyDetailsData`), `DatasetStatistics`, `DACDatasets`, the Manage DAC grids and
  `BucketUtils`.
- No code calls `/api/search`, and no test shares a search fixture: each spec builds its own rows.
- A rollout flag is a key of `config.json` with a reader in `src/libs/config.ts`, for example
  `showcaseEnabled` and `isShowcaseEnabled()`. The reader returns true only for the value `true`.

## 3. Decisions

| Topic | Decision |
| --- | --- |
| Flag | `typedSearchEnabled` in `config.json`, read by `isTypedSearchEnabled()`. Absent, or any value other than `true`, keeps the existing provider. |
| What the flag gates in DT-4512 | Nothing. DT-4512 adds the reader and tests both states of it. Each later UI ticket uses the reader for the page that it moves. |
| Client | One method, `DataSet.searchTyped`, that posts a typed request to `/api/search`. |
| A 404 from the endpoint | For a scope with a target, the client returns a "not found" result and does not throw. Section 4.2 gives the rule and the reason. |
| The dataset page | `DatasetStatistics` keeps its Elasticsearch request. DT-4518 moves it, and then shows "not found" for the "not found" result. The contract (section 3) gives this page change to DT-4512, so the contract needs a correction in consent (section 7, question 2). |
| Shared mocks | The fixtures of consent, copied without a change, with the consent commit that they come from. |
| Contract test | Checks written by hand for the shape of each fixture. No schema library. |

## 4. The slices

Each slice is one pull request to `develop`, from its own branch. No slice has more than 400
changed lines, except slice 3.

| # | Slice | Files | Lines (estimate) | Needs first |
| --- | --- | --- | --- | --- |
| 1 | The migration flag | `src/libs/config.ts`, `public/config-example.json`, `test/libs/config.spec.ts` | 70 | — |
| 2 | The types and the client method | `src/types/typedSearch.ts` (new), `src/libs/ajax/DataSet.ts`, `test/libs/ajax/DataSet.spec.ts` | 300 | — |
| 3 | The fixtures | `test/fixtures/typed-search/` (new) | 2,150 | — |
| 4 | The mock helper and the contract test | `test/fixtures/typed-search/` (TypeScript files and `SOURCE.md`), one spec | 300 | 2 and 3 (merged) |
| 5 | No sort on the Dataset Submitter column | `src/components/data_library/columns/submissionColumns.tsx`, a new spec | 40 | — |
| 6 | The correction of the 404 rule in this plan | `docs/plans/typed-search-client-plan.md` | 50 | — |

### 4.1 Slice 1: the flag

- Add `typedSearchEnabled?: boolean` to `ConfigType`, an exported `isTypedSearchEnabled()`, and
  `Config.isTypedSearchEnabled()`, as `showcaseEnabled` has.
- Add `"typedSearchEnabled": false` to `public/config-example.json`.
- Tests: the reader returns true for `true` only (`false`, `"true"`, `1` and an absent key give
  false).
- The deployed `config.json` of each environment comes from another repository. A later ticket
  sets the flag there; without the key the flag is off.

### 4.2 Slice 2: the types and the client

Types, in `src/types/typedSearch.ts`:

- `TypedSearchRequest`: `view`, `assetType`, `scope`, `search`, `filters`, `facets`, `sort`, `page`
  and `projection`, as section 2 of the contract defines them. The scope is one of the six
  scopes of the contract (`library`, `ownedByMe`, `dacIds`, `studyId`, `datasetIds` and
  `datasetIdentifiers`). Each member of the union gives the keys of the other scopes the type
  `never`, so that a request with two scopes does not compile; a union without this accepts it.
  Each view has its own member, with the scopes and the fields that the view accepts: `studies`
  takes `library`, `ownedByMe` or `studyId`; `assets` and `counts` take `library` or `ownedByMe`;
  `assets` needs `assetType`; `counts` has no `facets`, `sort`, `page` or `projection`.
- `TypedSearchResponse`: for the `datasets`, `studies` and `assets` views, `view`, `total`, `page`,
  `results` and an optional `facets` (a list of `value` and `count` for each key). For the `counts`
  view, `view` and the named totals.
- Rows: the type of a row is a parameter of the response type, with a default of
  `Record<string, unknown>`. DT-4512 does not define the row type of each projection. The UI
  ticket that reads a projection defines its row type from the examples document of the view.
- Filter, facet and sort keys are `string`. The server registry owns the keys.

Client, in `src/libs/ajax/DataSet.ts`:

```ts
searchTyped: async <TRow = Record<string, unknown>>(
  request: TypedSearchRequest,
  options: { signal?: AbortSignal } = {},
): Promise<TypedSearchResult<TRow>>
```

```ts
type TypedSearchResult<TRow> =
  | { found: true, response: TypedSearchResponse<TRow> }
  | { found: false, message: string }
```

- The method posts to `` `${await Config.getApiUrl()}/api/search` `` with `Config.authOpts()`, as
  the two methods of today do. The BFF proxy passes each path under `/duos-api/`, so the server of
  duos-ui needs no change.
- A 404 means that a target of the scope (a DAC, a study, a dataset) does not exist or that the
  user cannot see it; the two have the same body (contract, section 9). A page shows this as "not
  found", not as a failure. The method names 404 in `callerHandledStatuses`, so that the fetch
  adapter leaves the report to the method, and returns `{ found: false, message }` with the
  message of the body.
- A 404 is "not found" only if all three of these hold. Otherwise the method reports the error
  (`reportError`) and throws, as `ShowcaseCatalog.ts` does for a 403 that is not a role refusal:
  - the scope has a target (`dacIds`, `studyId`, `datasetIds` or `datasetIdentifiers`). The
    `library` and `ownedByMe` scopes have no target, so the contract gives them no 404;
  - the body is a consent error body with `code` 404 and a `message`;
  - the `message` does not start with `Unable to find requested path:`.

  A server that has no `POST /api/search` also answers 404: the flag is on before consent has the
  endpoint, or after a rollback of consent. This must be a failure that the monitoring sees, not
  an empty page. The body does not show the difference, because consent answers a path that it
  does not have with the same body shape (`NotFoundExceptionMapper` and `JsonErrorHandler` in
  consent):

  ```json
  { "message": "Unable to find requested path: /api/search", "code": 404 }
  ```

  So the method reads the start of the message. Section 7, question 2, asks whether the contract
  must fix a message for the 404 of a target instead.
- If the caller aborted the request (`signal`), the method throws the error that it caught and
  does not report it, even when that error is a 404.
- A 429 is also in `callerHandledStatuses`. The method throws for it, and the error then carries
  `retryAfterSeconds` from the `Retry-After` header, which the fetch adapter adds only for a
  status that the caller handles. The 429 has no body (contract, section 9).
- Each other error status (400, 401, 403, 413, 500, 504) throws, as the methods of today do. The
  caller reads the message with `extractError`.
- Tests: the URL, the body and the options; the `signal`; a 404 with the consent body on a target
  scope gives `{ found: false, message }`; a 404 on the `library` scope, a 404 without the consent
  body, and a 404 with the message of a path that consent does not have, are reported and throw; a
  404 after an abort throws and is not reported; a 429 throws with `retryAfterSeconds`; another
  failure throws; a consent error body (`{ message, code }`) reaches the caller.

### 4.3 Slice 3: the fixtures

- Copy the fixtures of consent, `src/test/resources/fixtures/typed-search/`, to
  `test/fixtures/typed-search/`: the `README.md` and the folders `datasets/`, `studies/`,
  `assets/` and `counts/` (100 files, 2,339 lines at consent commit `81c145b86`). Each file is one
  example: a user, a request, and a response with its status.
- Do not copy `registry/` and `self-test/`. The README of consent says that they are not fixtures:
  they serve the request checks of the consent tests.
- Add a `SOURCE.md` with the consent commit and the command that compares the copy with that
  commit. A change to a fixture starts in consent; duos-ui copies it again.
- This pull request is larger than 400 lines. It has no new content: the consent pull requests
  that added or changed these files (#3350, #3353 to #3360, #3380, #3386 and #3389) reviewed and
  merged each one, and the description of the pull request says so.

### 4.4 Slice 4: the mock helper and the contract test

- A helper module in `test/fixtures/typed-search/` loads a fixture by its path and gives a spec its
  request and its response. It also gives a mock of `DataSet.searchTyped` that answers with the
  response of one fixture, so that a UI ticket tests a page against the examples of the contract.
  The helper gives the request of a 200, a 403 or a 404 fixture as a `TypedSearchRequest`, and the
  request of a 400 fixture as `unknown`.
- The mock answers as the method does: the body of a 200 as `{ found: true, response }`, a 404 as
  `{ found: false, message }`, and a 400 or a 403 as a rejection with the error that the fetch
  adapter throws: an `Error` whose `message` is the message of the body, with `response.status`
  and `response.data`. `extractError` reads that `message`. If
  the `signal` of the call is aborted, the mock rejects, as the method does (section 4.2).
- The mock gives the message of the fixture, `Not found: <scope key>` for a 404, not a message
  that a spec makes up. A review of slice 2 asked for the specs to use the messages of the
  contract (#4210).
- The fixtures at the commit of `SOURCE.md` have four statuses: 200 (58 files), 400 (26), 403 (3)
  and 404 (12). The 400 fixtures hold requests that break the contract on purpose. They are not
  typed requests, and the test does not check their shape. The 403 fixtures are valid typed
  requests: the server refuses them for the role of the user, not for their shape.
- The contract test runs for each fixture file:
  - for a 200, a 403 or a 404, the request has the shape of `TypedSearchRequest` as slice 2 has
    it. The cross-review of slice 2, before its pull request, restricted that type by view, and
    the check follows it:
    - a known view, and exactly one scope, which the view accepts: each scope for `datasets`;
      `library`, `ownedByMe` or `studyId` for `studies`; `library` or `ownedByMe` for `assets`
      and `counts`;
    - the value of the scope has its type: `ownedByMe` is `true`, `studyId` is a number,
      `dacIds` and `datasetIds` are lists of numbers, and `datasetIdentifiers` is a list of
      strings;
    - only the fields that the view accepts: `assetType` with `assets`, where it is required, and
      no `facets`, `sort`, `page` or `projection` with `counts`;
    - the values of a filter are all strings or all booleans, or the filter is a range.
  - the check rejects the ten 400 fixtures that break these rules: `assets/errors/dac-scope`,
    `assets/errors/no-asset-type`, `counts/errors/asset-type`, `counts/errors/facets`,
    `counts/errors/page`, `counts/errors/study-scope`, `datasets/errors/asset-type-on-datasets`,
    `datasets/errors/two-scope-keys`, `studies/errors/asset-type-on-studies` and
    `studies/errors/dac-scope`. The other 15 break rules that only the server knows (the keys of the
    registry, the limits, the projections of a role), and the check accepts them;
  - `DataSet.searchTyped` sends the request without a change. A request of a 400 fixture goes in
    through a cast in the test;
  - for a 200, the method returns the body, and the body has the shape of its view: `total`,
    `page`, `results`, and each facet as a list of `value` and `count`; or, for `counts`, exactly
    the ten totals of `AssetType`, each a number;
  - for a 404, the method returns `{ found: false, message }` with the message of the fixture. If a
    new copy of the fixtures has a 404 that the method does not treat as "not found" (a scope
    without a target, a `code` that is not 404, a message that is not a string, or a message that
    starts with `Unable to find requested path:`), this test fails. Another wording, for example
    `Study 999 not found`, still passes: the client accepts it, which is the open point of section
    7, question 2 (the review of slice 2, #4210);
  - for a 400 or a 403, the method throws, and the error carries the message of the fixture.
- The test fails for a fixture file that it cannot classify, or for a status that is not one of
  the four, so a new file of consent is not skipped in silence.
- `SOURCE.md` says today that no test of duos-ui reads the fixtures. This slice changes that
  sentence to name the contract test and the helper.
- The review of slice 3 asked for smaller pull requests (#4211). This slice stays under 400
  changed lines. If it does not, the helper and the contract test go in two pull requests, the
  helper first.

### 4.5 Slice 5: the Dataset Submitter column

- The Dataset Submitter column of the Submissions page has a sort today. The grid sends the sort to
  the server with the field name `datasetSubmitter`, which Elasticsearch does not have, and the
  contract has no sort key for it. The registry of consent (`typed-search-datasets-registry.md`,
  section 1) already says that duos-ui turns sorting off on that column in DT-4512.
- Set `sortable: false` on the column, as the Dataset Custodian column has.
- No spec tests the columns of the Submissions page today: the spec of `DatasetSubmissions` mocks
  them. This slice adds `test/components/data_library/columns/submissionColumns.spec.tsx`, which
  checks that the Dataset Submitter and Dataset Custodian columns have no sort.
- This slice changes what a user sees, so it needs the sign-off of the product owner. The sign-off
  is not given yet.

### 4.6 Slice 6: the correction of the 404 rule

- The first version of section 4.2 said that a 404 without the consent error body comes from a
  server that has no `POST /api/search`. The review of slice 2 found that this is wrong: consent
  answers a path that it does not have with the consent error body.
- This slice corrects section 4.2 to the rule that slice 2 has, and adds the open point to
  section 7, question 2. It changes this document only.

## 5. Not in DT-4512

- A page that sends a typed request. The tickets that DT-4512 blocks do this: DT-3850, DT-3853,
  DT-4517, DT-4518, DT-4519, DT-4520, DT-4521 and DT-4522.
- The row type of each projection, and the map from the filters, the brands and the sorts of the
  library to the typed keys (DT-3850).
- The removal of the Elasticsearch types and methods.
- The value of the flag in each environment.
- A consent test that fixes the message of a target 404. The review of slice 2 asked for one
  (#4210); it belongs to the consent ticket that adds `POST /api/search`, and its form depends on
  the answer to section 7, question 2.

## 6. Security

No direct security impact. DT-4512 adds a client method, test fixtures and a flag that is off by
default. No page calls the typed endpoint yet, and the server applies the access rules. The request
has no field for a user, a role or a visibility rule (contract, sections 1 and 3).

## 7. Questions for the team

1. **The flag.** Is one flag for all pages correct, or does each page need its own flag, so that
   the pages can change one at a time in production?
2. **The 404.** Is a "not found" result from the client better than an error that each page must
   inspect? The contract (section 3) says that DT-4512 maps the 404 of the dataset page to "not
   found". This plan gives the page change to DT-4518, which moves that page. If the team
   agrees, a consent pull request corrects that sentence of the contract.

   A second point: the client now excludes one known message (section 4.2). If consent changes the
   words of that message, a server without the endpoint gives "not found" in silence for a scope
   with a target. The alternative is that the contract fixes the message of a target 404, for
   example a message that starts with `Not found: ` as the fixtures have, and that the client
   accepts only that message. Then a change of the words gives a reported error. Today the contract
   (section 9) fixes no message for a 404, and the README of the fixtures says that the messages are
   examples, so this needs a consent pull request before consent adds the endpoint, a change to the
   client, and a new copy of the fixtures. Does the team want it?
3. **Row types.** Is it correct that DT-4512 leaves the row type of each projection to the UI
   ticket that reads it?
4. **The fixtures.** Is a copy with a recorded commit sufficient, or must a check in CI compare the
   copy with consent?
5. **The contract test.** Are the shape checks of section 4.4 sufficient, without a schema library?
