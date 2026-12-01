import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatasetSummaryInput, RegistryEntry, ShowcasePartialInput } from 'src/types/showcase'

/**
 * The cross-environment collision case (DT-4358; delivery plan section 3, "Dataset identifiers
 * across environments"). `DUOS-` identifiers come from a sequence in each environment, so one
 * identifier can name different datasets in production and dev. A registry config lists
 * production identifiers, so outside production its page makes no lookup and links no dataset,
 * even when `config.json` says `showcaseHandoffsEnabled: true` (DT-4565).
 *
 * This runs the real config.json reader, `loadShowcase` and page; only the index, the lookup and the
 * session are stand-ins.
 */

const DEV = 'https://consent.dsde-dev.broadinstitute.org'
const PROD = 'https://consent.dsde-prod.broadinstitute.org'
const IDENTIFIER = 'DUOS-000123'

const partner: RegistryEntry = { key: 'collision-partner', title: 'Collision Partner Data', status: 'live', flagship: false, order: 1 }

vi.mock('src/showcases', () => ({
  showcaseEntries: [partner],
  showcaseConfigs: {
    'collision-partner': {
      sections: {
        // An authored handoff, so a test can see the handoffs' state without any card.
        'hero': { enabled: true, intro: '', stats: [], announcements: [], onboarding: [], primaryCtas: [{ label: 'View the cohort', url: '/dataset/DUOS-000123' }] },
        'latest-data-releases': { enabled: true, ranking: 'newest' },
      },
    } satisfies ShowcasePartialInput,
  },
  retiredShowcaseKeys: [],
  catalogFixtureKeys: [],
}))
vi.mock('src/libs/ajax/ShowcaseCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/ajax/ShowcaseCatalog')>(),
  lookupShowcaseDatasets: vi.fn(),
}))
vi.mock('src/hooks/useSession', () => ({ useUserIsLogged: vi.fn(() => true) }))
vi.mock('src/pages/NotFound', () => ({ default: () => <div>Not found</div> }))

/** The record each environment's catalog holds under the same identifier. */
const RECORDS: Record<string, DatasetSummaryInput> = {
  [PROD]: { identifier: IDENTIFIER, title: 'Production Cohort', accessManagement: 'controlled', dacName: 'Production DAC', consentCodes: ['GRU'], participantCount: 500, availableDate: '2026-10-01', accessUrl: null },
  [DEV]: { identifier: IDENTIFIER, title: 'Dev Test Cohort', accessManagement: 'controlled', dacName: 'Dev DAC', consentCodes: ['GRU'], participantCount: 5, availableDate: '2026-10-01', accessUrl: null },
}

/** Loads the page with a legacy-mode config.json for `env`, whose API and lookup read `origin`. */
const renderWith = async (env: 'dev' | 'prod', origin: string) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    json: () => Promise.resolve({
      env,
      apiUrl: origin,
      bffEnabled: false,
      showcaseEnabled: true,
      showcaseApiUrl: origin,
      // As the server derives it: the lookup reads this environment's own Consent.
      showcaseHandoffsEnabled: true,
    }),
  }))
  const { lookupShowcaseDatasets } = await import('src/libs/ajax/ShowcaseCatalog')
  vi.mocked(lookupShowcaseDatasets).mockResolvedValue({ datasets: [RECORDS[origin]] } as never)
  const { ShowcasePage } = await import('src/components/showcase/ShowcasePage')
  render(
    <MemoryRouter initialEntries={[`/showcase/${partner.key}`]}>
      <Routes>
        <Route path="/showcase/:key" element={<ShowcasePage route="key" />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1, name: partner.title })
  // The hero renders the authored call to action whether or not it is a link.
  await screen.findByText('View the cohort')
  return lookupShowcaseDatasets
}

const datasetLinks = () => Array.from(document.querySelectorAll<HTMLAnchorElement>(`a[href="/dataset/${IDENTIFIER}"]`))

describe(`one identifier, ${IDENTIFIER}, in two environments`, () => {
  beforeEach(() => {
    // config.json is cached for the module's life, so each case loads it fresh.
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('in dev, makes no lookup and links no dataset, though the binding flag is on', async () => {
    const lookup = await renderWith('dev', DEV)
    expect(lookup).not.toHaveBeenCalled()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    // The authored call to action names the identifier too, and stays text.
    expect(datasetLinks()).toEqual([])
  })

  it('in production, shows the production record and links its request action', async () => {
    await renderWith('prod', PROD)
    const card = await screen.findByRole('article')
    expect(within(card).getByRole('heading')).toHaveTextContent('Production Cohort')
    // The card's request action and the authored call to action.
    expect(datasetLinks()).toHaveLength(2)
  })
})
