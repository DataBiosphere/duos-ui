# Adding a Data Showcase

A Data Showcase is a public page for one program or partner: `/data` for the flagship and
`/showcase/<key>` for every other showcase. Each showcase is code in this repository. You add or
change one through a pull request (PR). CI checks the rules in this guide; where it cannot, the
guide says that the reviewer does.

This guide is for an engineer who did not build the first showcase. The design decisions are in
consent `docs/plans/data-showcase-delivery-plan.md` (section 3). The lookup that supplies dataset
cards is in [docs/data-showcase-lookup.md](data-showcase-lookup.md).

Before you start, set up a local checkout. [DEVNOTES.md](../DEVNOTES.md) gives the steps (see
"Local Setup"): install the modules and render the config files. The checks in Step 7 need the
modules. The preview in Step 6 needs the config files.

A showcase PR changes three things only:

| What | Where |
| ---- | ----- |
| Images | `src/images/showcase/<key>/` |
| Config | `src/showcases/<key>.ts`, registered in `src/showcases/index.ts` |
| Index entry | `src/showcases/registry.json` |

Do not add partner-specific code to the shared components. If a partner needs a new section type or
field, file a ticket for a product decision.

---

## Step 1: Confirm that the content is public

There is no other document to read for this step. The rule is this section.

DUOS sends its JavaScript to every browser that opens the site, with no sign-in. All showcase
content that you merge to `develop` is in that JavaScript. `status: "hidden"` keeps a route off in
production (local, dev and staging still render it as a preview). It is **not** a privacy control:
the title, copy and image names of a hidden showcase are in the JavaScript for anyone to read.

Merge only content that is cleared for public disclosure. This includes the name of a partner that
is not yet announced. A branch and a PR are public also, because duos-ui is a public repository. Do
not push content, logos or screenshots that are not cleared. Get the clearance before you push the
branch or open the PR.

---

## Step 2: Intake checklist

Get these from the program owner before you start. The program owner approves all copy and claims
in the PR (see [Review roles](#review-roles)).

- [ ] **Owners**: the program owner who approves content, and a contact for later changes
- [ ] **Key**: see the [key rules](#key-rules); it is permanent
- [ ] **Title**: the display title for the index entry; it can change later
- [ ] **Flagship or partner**: the flagship is at `/data`; a partner is at `/showcase/<key>`. The
      first showcase in an empty index must be the flagship (see [Step 5](#step-5-register-the-config-and-add-the-index-entry))
- [ ] **Logos**: the showcase's own logo and at most three partner logos, each with alt text
- [ ] **Colors**: a theme preset (`default`, `blue` or `teal`), and optional `#rrggbb` primary and
      accent overrides. Each override needs a contrast of 4.5:1 or more on white, or CI fails
- [ ] **Dataset identifiers**: production `DUOS-` identifiers, for example `DUOS-000123`
- [ ] **Tools and workspaces**: name, description, tags, launch URL and optional documentation URL
      and thumbnail
- [ ] **Copy**: subtitle, intro, calls to action (label and URL), announcements
- [ ] **Dates**: a `startDate` and an `endDate` (`YYYY-MM-DD`, UTC) for each announcement or event.
      A showcase has no dates of its own; skip this item if there is no announcement or event
- [ ] **Clearance**: confirmation that all of the above is cleared for public disclosure

`DUOS-` identifiers come from a sequence in each environment. A showcase config lists **production**
identifiers, so only production Consent resolves them.

---

## Step 3: Add the images

Put every image in `src/images/showcase/<key>/`. A config names an image by its path below
`src/images`, for example `showcase/example-partner/logo.svg`. CI checks that an image is below
`src/images/showcase/`. It does not check that the directory matches the key; the reviewer does.

Logos follow the standards in [adding-a-data-library.md](adding-a-data-library.md) (Step 1): SVG preferred,
transparent PNG as the fallback, a 256 × 256 canvas, optimized. Hero and card images do not need
the square canvas. CI does not check the canvas or the optimization; the reviewer does. CI enforces
these limits (`test/showcases/guard/assetBudget.ts`):

| Image | Limit |
| ----- | ----- |
| Masthead logo, SVG | 50 KB |
| Masthead logo, PNG | 100 KB |
| Masthead logo, any other format | Not allowed |
| Any other image | 300 KB each |
| All images in one config, together | 1024 KB |

Other rules:

- Allowed extensions: `svg`, `png`, `jpg`, `jpeg`, `webp`, `gif`, `avif`.
- The first masthead logo (`logos[0]`) is the showcase's own logo.
- A partner logo needs alt text. The showcase's own logo can have an empty `alt`; the
  page then uses the index title. Other images can use `alt: ''` only when they are decorative.
- A reviewer reads each SVG in the PR. The page shows an SVG through `<img>` and never inlines it.
- The image of a disabled section still counts toward the budget, because it still ships.
- The file must exist. A path with no file fails with `"<path>" not found below src/images`.

---

## Step 4: Create the config

Create `src/showcases/<key>.ts`. The config lists only what differs from `defaultShowcase`
(`src/showcases/defaults.ts`), where every one of the 23 sections is off.

Not every item from Step 2 goes in the config. This table shows where each one goes:

| Item from Step 2 | Where it goes |
| ---------------- | ------------- |
| Owners | The PR only: the program owner approves there. Not in the code. |
| Key | The file name `src/showcases/<key>.ts`, the image directory, and `key` in the index entry (Step 5) |
| Title | `title` in the index entry (Step 5), not the config. The hero uses it as the page heading, and the masthead shows it when there is no logo. |
| Flagship or partner | `flagship` in the index entry (Step 5) |
| Logos | `sections.masthead.logos`; the first is the showcase's own logo |
| Colors | `branding`: `theme`, and optional `primary` and `accent` |
| Dataset identifiers | `sections['open-access-datasets'].items`; see [Where the dataset identifiers go](#where-the-dataset-identifiers-go) |
| Tools and workspaces | `sections['featured-tools'].items` (tools) and `sections['featured-workspaces'].items` (workspaces), each with `enabled: true`. An item has `id`, `name`, `description`, `tags` and `launchUrl`, and optional `docsUrl` and `thumbnail`. The page does not show a section that has no items. |
| Copy | `sections.hero`: `subtitle`, `intro`, `primaryCtas` (calls to action) and `announcements` |
| Dates | `startDate` and `endDate` in each item of `sections.hero.announcements` |
| Clearance | The PR checklist. Not in the code. |

The example below is a partner. It uses a computed shelf and has no list of identifiers.

```typescript
import type { ShowcasePartialInput } from 'src/types/showcase'

export const examplePartner: ShowcasePartialInput = {
  branding: { theme: 'teal' },
  sections: {
    'masthead': {
      enabled: true,
      logos: [
        { src: 'showcase/example-partner/logo.svg', alt: '' },
        { src: 'showcase/example-partner/funder.svg', alt: 'Example Funder', url: 'https://example.org' },
      ],
    },
    'hero': {
      enabled: true,
      subtitle: 'Genomic data from the Example Partner program',
      intro: 'Cohorts that researchers can request through DUOS.',
      stats: ['studies', 'datasets'],
      scope: { dac: ['Example Partner DAC'] },
      primaryCtas: [{ label: 'Browse the data library', url: '/datalibrary' }],
      onboarding: [],
      announcements: [
        { id: 'spring-release', text: 'Spring data release is available', url: 'https://example.org/release', startDate: '2027-03-01', endDate: '2027-04-30' },
      ],
    },
    'latest-data-releases': { enabled: true, ranking: 'newest', scope: { dac: ['Example Partner DAC'] }, limit: 12 },
  },
}
```

`scope` limits the hero counts or a computed shelf to the datasets of the DACs with exactly these
names. With no `scope`, they cover the whole public catalog, which is not correct for a partner.

How the merge works (`resolveShowcase`):

- A section that you list replaces the default section whole. An enabled section must have every
  required field of its type; `src/showcases/schema.ts` has each shape.
- `branding` takes `theme`, and optional `primary` and `accent` colors in `#rrggbb` form, for
  example `branding: { theme: 'teal', accent: '#0f766e' }`. It merges field by field, so you can
  override one color.
- A flagship config has the same shape as a partner config.
- You can list sections in any order. The merge puts all 23 keys in the fixed order.
- A misspelt section key is kept, so that CI reports it.

### Where the dataset identifiers go

A dataset shelf gets its cards from the public lookup. There are two types:

| Type | Sections | What you write |
| ---- | -------- | -------------- |
| Computed | `latest-data-releases`, and other shelves when they are implemented | A `ranking`. Consent selects the datasets. Optional `pin` puts identifiers first, and `exclude` removes identifiers. |
| Curated | `open-access-datasets` only | `items`: the list of identifiers from Step 2, in the order to show. |

```typescript
'open-access-datasets': {
  enabled: true,
  title: 'Example Partner datasets', // optional; the default title is "Open access datasets"
  items: ['DUOS-000123', 'DUOS-000124'],
},
```

`open-access-datasets` is the only section that accepts a list of identifiers. Consent applies
eligibility, so this shelf shows open datasets only. An identifier that is not eligible gives no
card. If the datasets of the partner are not open, use a computed shelf and `pin`.

Rules that CI checks in the config (`test/showcases/guard/checkShowcase.ts`):

| Rule | Detail |
| ---- | ------ |
| Implemented sections only | You can enable only the keys in `IMPLEMENTED_SECTION_KEYS` (`src/types/showcase.ts`). When this guide was written they were `masthead`, `hero`, `latest-data-releases`, `open-access-datasets`, `featured-tools` and `featured-workspaces`; the code has the current list. |
| URLs | Each `url` or `...Url` field is an `https://` URL, a same-origin path that starts with one `/`, or `#<section key>` for a section that has an anchor (not `masthead` or `hero`). No bare `#`, `//host`, whitespace, backslash or credentials. |
| Logos | At most 4 masthead logos: the showcase's own and three partners. Partner logos need alt text. |
| Featured apps | At most 1 item in `featured-tools` has `featured: true`. CI counts it in a disabled section also. |
| Launch links | A `launchUrl` opens the resource. It cannot be a `#section` link. |
| Dates | `YYYY-MM-DD`, and `endDate` is not before `startDate`. A range includes both ends, in UTC. |
| Item IDs | Each `id` is unique in the whole showcase. IDs are analytics keys; do not change one later. |
| Identifiers | `DUOS-` and exactly six digits, or seven or more digits with no leading zero. For example `DUOS-000123`. |
| Contrast | Primary and accent colors need a contrast of 4.5:1 or more on the white background. In a preview, the page shows the preset color in place of an override that fails, so the preview does not show your color. |
| Dataset shelves | An enabled dataset shelf has `items` or a `ranking`: not both, and not neither. Only `open-access-datasets` accepts `items`. The `ranking` must be one that `SECTION_RANKINGS` (`src/types/showcase.ts`) allows for the section, and `scope` accepts only `dac`. A shelf with both, with neither, or with a wrong `ranking` fails with only `sections.<key>: Invalid input`, so check these three points. |
| Field names | A field that the schema does not have fails with `Unrecognized key: "<name>"`. Check the spelling. |
| Images | See Step 3. |

Dated content appears and expires without a release. Every other change needs a merge and the
daily release.

### Lookup and config limits

Consent enforces these limits on the public lookup, and the config schema has the
same values (`LOOKUP_LIMITS` in `src/types/showcase.ts`). A config over a limit fails CI. A list
over its limit can fail with only `Invalid input` at the section, so check the list lengths against
this table.

| Field | Maximum |
| ----- | ------- |
| `items` in `open-access-datasets` (counted before deduplication) | 200 identifiers |
| `pin` in a computed shelf | 50 identifiers |
| `exclude` in a computed shelf | 200 identifiers |
| `scope.dac` values | 20 |
| `limit` in a computed shelf | 50 (the default is 12) |
| Identifier length | 32 characters |

The lookup also refuses a request body over 64 KiB and more than 120 requests a minute from one
client. See [docs/data-showcase-lookup.md](data-showcase-lookup.md).

---

## Step 5: Register the config and add the index entry

### 5.1 Register the config

Make two changes in `src/showcases/index.ts`. Keep everything else in the file.

First, add one import line:

```typescript
import { examplePartner } from './example-partner'
```

Then add one line to the existing `showcaseConfigs` object, under the key:

```typescript
  'example-partner': examplePartner,
```

Import config files with a relative path here. Other code imports the index as `src/showcases`
only; a test fails any other path to it.

Each index entry needs a config here, and each config here needs an index entry (5.2). CI fails
with `entries: "<key>" has no config` or `configs: "<key>" has no index entry`.

### 5.2 Add the index entry

Add an entry to `entries` in `src/showcases/registry.json`:

```json
{ "key": "example-partner", "title": "Example Partner Data", "status": "hidden", "flagship": false, "order": 1 }
```

| Field | Rule |
| ----- | ---- |
| `key` | See the key rules below. The route comes from the key; there is no `route` field. |
| `title` | The display title. Not empty. You can change it at any time. |
| `status` | `live` or `hidden`. In production a `hidden` entry renders the not-found page; local, dev and staging render it as a preview (Step 6). A new showcase merges `hidden`, and a later PR sets it `live` (Step 8). |
| `flagship` | Exactly one entry is the flagship, served at `/data` only. Every other entry is `false`. |
| `order` | A whole number, 0 or more. Use 0 for the first entry, then one higher than the current highest. CI does not check that it is unique; the reviewer does. |

Every entry needs a config, and every config needs an entry. CI fails if one has no match.

**The flagship comes first.** The flagship is a real showcase: the main DUOS data page at `/data`.
It is not an example. CI fails an index that has entries but not exactly one flagship, so a partner
cannot merge before the flagship is in the index.

- If the index has the flagship, add your partner entry after it. Do not change the flagship.
- If the index is empty, the first showcase that merges must be the flagship. Its entry has
  `"flagship": true` and `"order": 0`, and it needs its own config. Its key follows the key rules,
  so it cannot be `flagship`.
- To try a partner on your computer before the flagship is merged, add a temporary flagship entry
  and config. Do not commit them.

### Key rules

- Lowercase letters and digits, in words joined by single hyphens: `^[a-z0-9]+(-[a-z0-9]+)*$`.
- Not `data` and not `flagship`.
- Unique, and not in `retiredKeys`.
- **Permanent.** The key identifies the showcase in routes, analytics and future subscriptions.
  Never rename a key and never reuse one. To change what visitors see, change `title`.
- A bad key fails three tests at once, and the message is the key pattern. Fix the key first.

---

## Step 6: Preview

Preview a showcase on your own machine, before you open the PR. A pending showcase has no preview
in a shared environment: dev and staging deploy only merged code, and there are no PR preview
deployments.

A preview shows the showcase's layout only: its copy, logos, links, tools and workspaces, but no
dataset shelves and no study or dataset counts. The config lists production `DUOS-` identifiers,
and the same identifier can name a different dataset in another environment, so outside production
the page makes no catalog lookup (DT-4565). The identifiers are checked against production after
the PR merges, before the showcase goes live (Step 8).

1. Keep the entry `"status": "hidden"`. Local, dev and staging render a hidden entry; production
   shows the not-found page.
2. In your local `public/config.json` (Git ignores it), turn the showcase pages on. Only the
   boolean `true` turns them on. Change the file in place: a copy made from `config/dev.json` loses
   fields that the local setup wrote.

   ```sh
   jq '.env = "local" | .showcaseEnabled = true' public/config.json > config.tmp && mv config.tmp public/config.json
   ```

   `env` must be `local`, `dev` or `staging`, or the hidden entry shows the not-found page.
3. Start one server.
   - Legacy mode: `pnpm start` (Vite only), on port 3000.
   - BFF mode: `pnpm run start:bff` (the Fastify server with Vite embedded), on port 443. It needs
     `.env.local`; see [DEVNOTES.md](../DEVNOTES.md).
4. Open `/showcase/<key>`, or `/data` for the flagship. The showcase routes are behind sign-in, so
   sign in when the page asks; it brings you back to the showcase.

The page leaves out the dataset shelves and the hero's study and dataset counts, and the links to
search, dataset and request pages show as text. Links to other websites still open, so you can
check them.

Attach screenshots of the preview to the PR. Keep `status` `"hidden"` until the program owner clears
the launch; the content must be cleared in each case (Step 1).

### Test a request from a showcase

A content preview can't open the dataset or request pages. To test that flow, use synthetic
datasets that belong to your local database, with a local Consent:

Sign-in to a local Consent needs configs rendered after 2026-10-30. Consent trusts the proxy's claim
headers only on loopback (DT-4419), so the proxy must share the app's network
(`network_mode: service:app`) and forward to `localhost:8080`. With an older render, every signed-in
request gets a 401 and DUOS returns you to the home page. Re-run consent's
`scripts/render-configs.sh --write_compose true --write_chart_configs true`.

1. In consent, start the local stack, run `scripts/seed-showcase-fixture.sh` and then
   `scripts/index-es.sh`. The first adds DUOS-990001 to DUOS-990005 to the local database; see
   "Data Showcase fixture" in consent's DEVNOTES.md.
2. In `public/config.json`, set `env` to `local`, `bffEnabled` to `false`, `showcaseEnabled` to
   `true`, and `apiUrl` to the local Consent:

   ```sh
   jq '.env = "local" | .bffEnabled = false | .showcaseEnabled = true | .apiUrl = "https://local.dsde-dev.broadinstitute.org:27443"' public/config.json > config.tmp && mv config.tmp public/config.json
   ```

   The `request-flow-fixture` entry lists your local database's datasets, so unlike a registry
   entry it makes lookups and opens its handoffs outside production.
3. Start the app with the synthetic showcases: `DUOS_E2E_SHOWCASES=true pnpm start`. This variable
   swaps the real index for `test/e2e/showcase/index.ts`. No deployed build sets it.
4. Open `/showcase/request-flow-fixture` and sign in. "Latest data releases" shows DUOS-990001
   (controlled), DUOS-990002 (open) and DUOS-990003 (external). "Open access datasets" shows
   DUOS-990002 only: the lookup leaves out DUOS-990004 and DUOS-990005, which are not eligible.
5. Choose "Request access" on DUOS-990001. The dataset page opens, and "Apply for Access" starts a
   data access request. The button is turned off unless your user has a library card in the local
   database. To review the request, add yourself to "Showcase Fixture DAC" as its chair.

Running the seed again restores the fixture and keeps the requests you made.

---

## Step 7: Run the checks

```sh
git fetch origin
pnpm exec vitest run test/showcases
pnpm run type-check
pnpm run lint
```

How to read the results:

- Each broken rule is one `+ "<path>: <message>"` line in the test failure output.
- If the test summary shows `1 skipped`, the key history check did not run. Run `git fetch origin`
  and run the tests again. A full run shows no skipped tests.
- `pnpm run lint` prints warnings from other files. It passes when it exits with code 0 and reports
  no errors.

`git fetch origin` matters. The key history check compares your `registry.json` with the one on the
PR's base branch. If your machine does not have that revision, the check is **skipped** locally. CI
fetches the base branch and sets `SHOWCASE_BASE_REF`; there, a missing base revision **fails**. To
compare with a different branch locally:

```sh
SHOWCASE_BASE_REF=origin/<branch> pnpm exec vitest run test/showcases/keyHistory.spec.ts
```

The `develop` branch requires a PR to be up to date before merge, so CI always compares with the
current index. If another showcase PR merges first, update your branch.

---

## Step 8: Go live

A PR runs its own code, so its health check gets no production credential and checks links only.
The identifiers of a new showcase are checked after it merges, while it is still `hidden`:

1. Merge the showcase PR with the entry `"status": "hidden"`.
2. In the Actions tab, run "Showcase health check" on `develop`, with `lookup_url` empty. It looks up
   every identifier and pin, `hidden` showcases included, in production Consent. If the
   `SHOWCASE_HEALTH_LOOKUP_URL` repository variable names another Consent, the run checks links
   only. A green run whose
   job summary says the identifiers "were not checked" checked links only; it does not count.
3. If the run reports an unavailable identifier or pin in the showcase, fix the config in a new PR
   and run the check again.
4. When the run reports no problem in the showcase and the program owner clears the launch, open a
   PR that changes only the entry's `status` to `"live"`. Link the passing run in that PR.

A PR that adds or changes identifiers or pins in a showcase that is already `live` goes public when
it merges. Run the check as in item 2 right after it merges, and fix or revert at once if it reports
a problem; until then the page leaves out an unavailable record.

---

## Health check

[![Showcase health check](https://github.com/DataBiosphere/duos-ui/actions/workflows/showcase-health.yml/badge.svg?event=schedule)](https://github.com/DataBiosphere/duos-ui/actions/workflows/showcase-health.yml?query=event%3Aschedule)

`.github/workflows/showcase-health.yml` runs `scripts/showcase-health.ts`. It looks up every
configured identifier and pin in production Consent's authenticated lookup, runs every computed
shelf, and requests every external link. The page itself never waits for it: it hides unavailable
records on its own.

The lookup runs as a DUOS user with only the Researcher role, whose Google service account is named
in the `SHOWCASE_HEALTH_SERVICE_ACCOUNT` repository variable. Only scheduled and manual runs on
`develop` against production Consent get its token. Every other run checks links only and says so;
a scheduled run also warns when the variable is not set or `SHOWCASE_HEALTH_LOOKUP_URL` is not
production.

The account is `duos-showcase-health@broad-dsde-prod.iam.gserviceaccount.com`. Its Workload
Identity binding was granted by hand in the Cloud Console, not through `terraform-ap-deployments`:
that repository's `can_impersonate_service_accounts` trusts every ref of the repository, and this
binding must trust only `develop`. It grants `roles/iam.workloadIdentityUser` to
`principal://iam.googleapis.com/projects/1038484894585/locations/global/workloadIdentityPools/github-wi-pool/subject/repo:DataBiosphere/duos-ui:ref:refs/heads/develop`.
Don't widen it to the repository: a PR can edit the workflow, and every run requests
`id-token: write`.

| When | Checks | Fails when |
| ---- | ------ | ---------- |
| Daily, and on demand from the Actions tab | Every registered showcase, `hidden` ones included | Any failing problem is open, every day it stays open |
| A PR that changes a showcase, its images, the check, or the dependencies (`package.json`, `pnpm-lock.yaml`) | The links of the showcases the PR changes; all of them when it changes a shared file or the dependencies. No identifiers: a PR runs its own code, so it gets no token | Any broken link in those showcases |

| Problem | Fails the run |
| ------- | ------------- |
| Unavailable identifier or pin | Yes |
| Broken link: 404, 410, or no answer, 5xx, 408 or timeout after retries | Yes |
| Lookup failed after retries, or Consent refused the token (401 or 403). The check then skips the remaining dataset checks, and says so | Yes |
| A run on `develop` could not get the lookup token | Yes |
| Empty computed shelf | No |
| Link that could not be verified: any other 4xx, such as 401, 403, 429 or 451, or a redirect to anything but a public `https://` address, which the check does not request. Sites answer automated requests this way, so open these in a browser | No |
| No lookup token, or a lookup URL other than production; the dataset checks are skipped | No |

Links in a disabled section and in an expired item (an announcement past its `endDate`) are not
checked. An item that hasn't started yet is, so a PR finds a bad link before it goes live.

Read the report in the run's job summary. Problems first seen that day are listed above those still
open; Monday's run is the weekly digest and shows how long each problem has been open. A manual run
against another Consent reads no history, and a run that can't read the saved history warns and
shows every problem as new.

The lookup gives a private, removed and nonexistent identifier the same `unavailable` answer, and
the check can't tell them apart. A dataset that is not eligible for its section gets that answer
too, and a pin outside its shelf's `scope` is left out of the ranking, which the check reports the
same way. Look the identifier up in the DUOS catalog with an authorized
account, then fix the config or tell the program owner. The engineering team reads the reports and
passes problems on to program owners. A failed scheduled run emails only the person who last edited
the workflow's cron line; everyone else watches the badge above.

To run it locally, against production by default, as your own DUOS user:

```sh
SHOWCASE_HEALTH_TOKEN="$(gcloud auth print-access-token)" pnpm exec tsx scripts/showcase-health.ts
```

---

## Hiding, retiring and rolling back

| You want to | Do this | Reversible |
| ----------- | ------- | ---------- |
| Take a showcase offline in production for a time | Set `"status": "hidden"` | Yes: set it back to `live` |
| Remove a showcase for good | Retire its key (below) | **No** |
| Replace a showcase with a new identity | Retire the old key, then add a new entry with a new key | No |
| Turn every showcase off | Set `showcaseEnabled` off in the deployed `config.json` | Yes |

A hidden showcase stays in the index, but in production its route shows the "Not Found" page. If you
hide the flagship, `/data` shows that page. Local, dev and staging still render a hidden showcase as
a preview, so hiding takes it off production only.

### Retire a key

1. Remove the entry from `entries` in `registry.json`.
2. Add the key to `retiredKeys` in the same file. This is the tombstone. Add only the key, as a
   string, not the entry: `"retiredKeys": ["example-partner"]`.
3. Remove the config from `showcaseConfigs` and its import from `index.ts`, and delete
   `src/showcases/<key>.ts` and `src/images/showcase/<key>/`.
4. Run the checks (Step 7).

You cannot retire the flagship while other entries stay: CI fails an index that has entries and no
flagship.

A tombstone is permanent. CI fails a PR that removes an entry without a tombstone, deletes a
tombstone, or gives an entry a retired key. A replacement showcase gets a new key; it must not take
over the routes or analytics of the old one.

### Roll back or hotfix

Keep every tombstone. Do not deploy an old artifact or revert `registry.json` to a revision from
before a retirement: that brings a retired identity back. Rebuild the older content on top of the
current `registry.json`. If a revert PR touches `registry.json`, restore the current `retiredKeys`
before you merge; CI fails the PR until you do.

---

## Worked example

Add a partner with the key `example-partner` to an index that already has the flagship.

1. Intake: the program owner supplies the logo, the copy in Step 4 and the clearance.
2. Save `src/images/showcase/example-partner/logo.svg` and `funder.svg`, each below 50 KB.
3. Create `src/showcases/example-partner.ts` with the config in Step 4.
4. Register it in `src/showcases/index.ts` as in Step 5.1.
5. Add the entry in Step 5.2 to `registry.json`, with `order` one higher than the highest.
6. Preview `/showcase/example-partner` as in Step 6, and take screenshots.
7. Run the checks in Step 7.
8. Open the PR, fill in the showcase section of the PR template, and ask the program owner to
   approve.
9. After it merges, check the identifiers and set the entry `live` as in Step 8.

The synthetic showcases in `test/e2e/showcase/index.ts` are a second example that passes every rule.
Only `DUOS_E2E_SHOWCASES=true` compiles them in (`pnpm run build:e2e`, or a local `pnpm start` for
the request-flow test in Step 6), so they never reach a deployed build.

---

## Review roles

| Role | Who | Approves |
| ---- | --- | -------- |
| Engineer | `@DataBiosphere/dsp-data-team-eng`. The default rule in `.github/CODEOWNERS` makes this team the code owner of every path, which includes `src/showcases/` and `src/images/showcase/`. | Code, config, images and CI results. The branch protection of `develop` sets the number of approvals. |
| Program owner | The owner named at intake | Copy, claims, logos and public clearance, by a review or a comment in the PR. |

A showcase PR is ready to merge when both roles approve. The PR template has a section for this.

---

## Testing checklist

### Content

- [ ] The program owner confirmed that all content is cleared for public disclosure
- [ ] The key follows the key rules and is not in `retiredKeys`
- [ ] The index has exactly one flagship
- [ ] `order` is unique, and one higher than the previous highest
- [ ] The image directory name is the key
- [ ] Images are in `src/images/showcase/<key>/`, optimized, and within the limits
- [ ] Each partner logo has alt text
- [ ] Each link is `https://`, a `/path` or a `#section`
- [ ] Each identifier is a production `DUOS-` identifier
- [ ] Each dated item has a correct `startDate` and `endDate`
- [ ] Only implemented sections are enabled

### Checks

- [ ] `git fetch origin` ran before the tests, and the key history test was not skipped
- [ ] `pnpm exec vitest run test/showcases` passes
- [ ] `pnpm run type-check` passes
- [ ] `pnpm run lint` passes
- [ ] The showcase health check passes on the PR, or the PR explains each failure. The PR run checks links only

### Preview

- [ ] The page renders at `/showcase/<key>` (or `/data`) with `showcaseEnabled: true` and `env: local`
- [ ] The page shows no dataset shelves and no study or dataset counts (a preview shows layout only)
- [ ] Logos, colors and copy match what the program owner supplied
- [ ] Each link to another website opens the correct page
- [ ] The page works with a keyboard and at phone, tablet and desktop widths
- [ ] An unknown key shows the not-found page
- [ ] A new showcase's entry is `"status": "hidden"`

### Pull request

- [ ] The showcase section of the PR template is complete
- [ ] The program owner approved in the PR
- [ ] No `public/config.json` change is in the PR

### After merge (not part of the showcase PR)

- [ ] A manual health check run on `develop` checked the identifiers (its summary has no "were not checked" note) and reports no unavailable identifier or pin in the showcase
- [ ] The PR that sets `status` to `"live"` changes nothing else, and links that run
- [ ] For a change to the identifiers of a `live` showcase, a manual run right after merge checked them

---

## Contact

For questions about showcases, contact the DUOS development team.
