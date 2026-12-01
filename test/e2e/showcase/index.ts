/**
 * A synthetic showcase index for the Playwright specs (DT-4424). `pnpm run build:e2e` sets
 * DUOS_E2E_SHOWCASES, and `vite.config.ts` then resolves `src/showcases` to this module instead of
 * the real index. A developer can also set it with `pnpm start` for the local request-flow test
 * below. No deployed build sets that variable, so these entries never reach a deployed build
 * (`test/showcases/e2eShowcases.spec.ts` checks both).
 *
 * The content is fictional. It passes the same schema and CI-guard rules as a real entry.
 *
 * `request-flow-fixture` is for request-flow testing by hand, not for the Playwright specs
 * (DT-4358). It names the synthetic datasets that consent's `scripts/seed-showcase-fixture.sh`
 * seeds in a local database, DUOS-990001 to DUOS-990005, so a local build with this variable,
 * pointed at that local Consent, runs the real lookup, sign-in, dataset page and access request on
 * records that belong to that database. Production identifiers name other datasets there.
 */
import type { RegistryEntry, ShowcasePartialInput } from 'src/types/showcase'
import { E2E_FLAGSHIP, E2E_HIDDEN, E2E_PARTNER, E2E_REGISTRY_STAND_IN, E2E_REQUEST_FLOW } from './entries'

export { E2E_FLAGSHIP, E2E_HIDDEN, E2E_PARTNER, E2E_REGISTRY_STAND_IN, E2E_REQUEST_FLOW }

export const showcaseEntries: readonly RegistryEntry[] = [E2E_FLAGSHIP, E2E_PARTNER, E2E_HIDDEN, E2E_REQUEST_FLOW, E2E_REGISTRY_STAND_IN]

/**
 * Every entry but the registry stand-in names synthetic datasets, which the specs stub or each
 * environment's own catalog holds, so each makes lookups and opens handoffs everywhere (DT-4565).
 */
export const catalogFixtureKeys: readonly string[] = [E2E_FLAGSHIP.key, E2E_PARTNER.key, E2E_HIDDEN.key, E2E_REQUEST_FLOW.key]

export const retiredShowcaseKeys: readonly string[] = []

export const showcaseConfigs: Readonly<Record<string, ShowcasePartialInput>> = {
  // The guard rejects an enabled section with no renderer yet, so each section PR turns its
  // section on here along with its Playwright checks. The masthead is S3.2 (showcaseHandoff.spec).
  'e2e-flagship': { sections: { masthead: { enabled: true, logos: [] } } },
  // The hero is S3.3. Its announcement dates are wide, so the build doesn't go stale.
  'quillmere': {
    branding: { theme: 'teal' },
    sections: {
      'hero': {
        enabled: true,
        subtitle: 'A synthetic partner showcase',
        intro: 'Fictional cohorts for testing the showcase template.',
        // Needs a stats lookup, so the specs can see the counts appear and, for a refused user, go.
        stats: ['studies', 'datasets'],
        primaryCtas: [{ label: 'Browse the data library', url: '/datalibrary' }, { label: 'About DUOS', url: '/' }],
        // Jumps to the workspaces shelf (S3.4).
        onboarding: [{ label: 'Start in a workspace', url: '#featured-workspaces' }],
        announcements: [
          { id: 'one', text: 'First synthetic announcement', url: 'https://example.org/one', startDate: '2026-01-01', endDate: '2099-12-31' },
          { id: 'two', text: 'Second synthetic announcement', url: 'https://example.org/two', startDate: '2026-01-01', endDate: '2099-12-31' },
        ],
      },
      // S3.3. The spec stubs its lookup, so the shelf doesn't depend on the catalog it reaches.
      'latest-data-releases': { enabled: true, ranking: 'newest' },
      // S3.3, curated. The spec stubs its lookup too.
      'open-access-datasets': { enabled: true, items: ['DUOS-000902'] },
      // S3.4. The featured app is listed second, so the spec checks that it still comes first.
      'featured-tools': {
        enabled: true,
        items: [
          { id: 'app-viewer', name: 'Synthetic Viewer', description: 'A fictional data viewer.', tags: ['visualization'], launchUrl: 'https://example.org/viewer' },
          { id: 'app-notebooks', name: 'Synthetic Notebooks', description: 'A fictional notebook service.', tags: ['analysis'], launchUrl: 'https://example.org/notebooks', docsUrl: 'https://example.org/notebooks/docs', featured: true },
          // A public DUOS path, so its link opens whether or not this build turns the handoffs on.
          { id: 'app-status', name: 'DUOS status', description: 'The DUOS status page.', tags: [], launchUrl: '/status' },
        ],
      },
      // S3.4. Enough workspaces to overflow the shelf on a phone. Only the first has a thumbnail, so
      // the spec can compare a card with an image against cards without one.
      'featured-workspaces': {
        enabled: true,
        items: [
          { id: 'ws-gwas', name: 'Synthetic GWAS Workspace', description: 'A fictional starter workspace.', tags: ['GWAS'], thumbnail: { src: 'showcase/e2e-flagship/logo.svg', alt: '' }, launchUrl: 'https://example.org/workspaces/gwas', docsUrl: 'https://example.org/workspaces/gwas/docs' },
          { id: 'ws-rna', name: 'Synthetic RNA Workspace', description: 'A fictional starter workspace.', tags: ['RNA-seq'], launchUrl: 'https://example.org/workspaces/rna' },
          { id: 'ws-imaging', name: 'Synthetic Imaging Workspace', description: 'A fictional starter workspace.', tags: [], launchUrl: 'https://example.org/workspaces/imaging' },
        ],
      },
    },
  },
  'e2e-hidden': {},
  'request-flow-fixture': {
    sections: {
      // Scoped to the seeded DAC, so the shelf shows the fixture's three eligible datasets
      // (DUOS-990001 controlled, -990002 open, -990003 external) whatever else the database holds.
      // The name must match consent's scripts/sql/showcase-fixture.sql.
      'latest-data-releases': { enabled: true, ranking: 'newest', scope: { dac: ['Showcase Fixture DAC'] } },
      // Curated: DUOS-990004 (not DAC-approved) and DUOS-990005 (private study) are not eligible,
      // so the lookup leaves them out and the shelf shows DUOS-990002 only.
      'open-access-datasets': { enabled: true, items: ['DUOS-990002', 'DUOS-990004', 'DUOS-990005'] },
    },
  },
  // DT-4565. A shelf and hero counts that need lookups, so the spec can show that outside
  // production this page makes none, and in production it does.
  'registry-stand-in': {
    sections: {
      'hero': { enabled: true, subtitle: 'A stand-in for a registry entry', intro: 'Synthetic copy.', stats: ['studies', 'datasets'], announcements: [], onboarding: [], primaryCtas: [] },
      'open-access-datasets': { enabled: true, items: ['DUOS-000902'] },
    },
  },
}

export { showcaseRoute } from '../../../src/showcases/index'
