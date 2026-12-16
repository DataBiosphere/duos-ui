import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DatasetStatistics from 'src/pages/DatasetStatistics'
import { DataSet } from 'src/libs/ajax/DataSet'
import { DatasetMetrics } from 'src/libs/ajax/DatasetMetrics'
import { DarMetrics } from 'src/libs/ajax/DarMetrics'
import { TerraDataRepo } from 'src/libs/ajax/TerraDataRepo'
import { DAC } from 'src/libs/ajax/DAC'
import { Storage } from 'src/libs/storage'
import { Config } from 'src/libs/config'
import { DatasetStatisticsDar, DatasetTerm, DataUseSummary } from 'src/types/model'
import { SnapshotSummaryModel } from 'src/types/tdrModel'
import typedDatasetPage from '../fixtures/typed-search/datasets/1.8-dataset-page.json'

// Mock the AJAX modules
vi.mock('src/libs/ajax/DataSet')
vi.mock('src/libs/ajax/DatasetMetrics')
vi.mock('src/libs/ajax/TerraDataRepo')
vi.mock('src/libs/ajax/DAC')
// The trend reports the page asks consent for, each empty
vi.mock('src/libs/ajax/DarMetrics', () => {
  const emptyReport = () => Promise.resolve({
    from: '2026-01-01',
    to: '2026-03-31',
    bucket: 'QUARTER',
    total: 0,
    unmeasured: 0,
    buckets: [],
    rows: [],
  })
  return {
    DarMetrics: {
      getVolume: vi.fn(emptyReport),
      getDecisions: vi.fn(emptyReport),
      getDatasetDecisions: vi.fn(emptyReport),
      getDecisionTurnaround: vi.fn(emptyReport),
      getDatasetDecisionTurnaround: vi.fn(emptyReport),
      getExpirations: vi.fn(emptyReport),
      getRenewals: vi.fn(emptyReport),
    },
  }
})

// Mock fetch for config.json
const mockConfig = {
  env: 'ci',
  hash: '',
  tag: '',
  bardApiUrl: '',
  apiUrl: '',
  terraUrl: '',
  tdrApiUrl: '',
  ecmApiUrl: '',
  features: {},
}

const originalFetch = globalThis.fetch
// oxlint-disable-next-line @typescript-eslint/no-explicit-any
globalThis.fetch = vi.fn((url: any) => {
  if (url === '/config.json' || url.endsWith?.('/config.json')) {
    return Promise.resolve(
      new Response(JSON.stringify(mockConfig), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }
  return originalFetch(url)
}) as typeof fetch

const mockDatasetTerm: DatasetTerm = {
  datasetId: 1,
  createUserId: 1,
  createUserDisplayName: 'Test User',
  datasetIdentifier: 'DUOS-000001',
  deletable: true,
  datasetName: 'Test Dataset',
  accessManagement: 'controlled',
  dataLocation: 'TDR Location',
  url: 'https://example.com/dataset',
  dacId: 1,
  dacApproval: true,
  approvedUserIds: [],
  piName: 'Dr. Test PI',
  dataUse: { primary: [] } as DataUseSummary,
  study: {
    studyId: 101,
    studyName: 'Test Study',
    description: 'A test study',
    phenotype: 'Genomic',
    piName: 'Dr. Test PI',
    phsId: '',
    species: '',
    dataSubmitterEmail: '',
    dataSubmitterId: 1,
    dataCustodianEmail: ['custodian@example.com'],
    publicVisibility: true,
    dataTypes: [],
  },
  submitter: { userId: 1, displayName: 'Test User', institution: { id: 1, name: 'Test' } },
  updateUser: { userId: 1, displayName: 'Test User', institution: { id: 1, name: 'Test' } },
  dac: { dacId: 1, dacName: 'Test DAC', dacEmail: 'dac@test.org' },
  participantCount: 100,
}

const mockDarsResponse: DatasetStatisticsDar[] = [
  {
    darCode: 'DAR-001',
    projectTitle: 'Test Project',
    updateDate: new Date('2026-04-30').getTime(),
    expired: false,
    nonTechRus: 'A test data access request',
    referenceId: '12345',
  },
]

const buildSnapshot = (id: string, name: string): SnapshotSummaryModel => ({
  id,
  name,
  duosId: 'DUOS-000001',
  cloudPlatform: 'gcp',
  resourceLocks: {},
})

const buildTdrResponse = (
  items: SnapshotSummaryModel[],
  roleMap: Record<string, string[]>,
) => ({
  filteredTotal: items.length,
  total: items.length,
  items,
  roleMap,
  errors: [],
})

const mockEmptyTdrResponse = buildTdrResponse([], {})

const mockTdrResponseWithSnapshot = buildTdrResponse(
  [buildSnapshot('snapshot-abc', 'Snapshot ABC')],
  { 'snapshot-abc': ['reader'] },
)

const mockTdrResponseWithStewardSnapshot = buildTdrResponse(
  [buildSnapshot('snapshot-xyz', 'Snapshot XYZ')],
  { 'snapshot-xyz': ['steward'] },
)

const mockTdrResponseWithMultipleSnapshots = buildTdrResponse(
  [buildSnapshot('snapshot-abc', 'Snapshot ABC'), buildSnapshot('snapshot-xyz', 'Snapshot XYZ')],
  { 'snapshot-abc': ['reader'], 'snapshot-xyz': ['steward'] },
)

const mockTdrResponseWithoutRole = buildTdrResponse(
  [buildSnapshot('snapshot-abc', 'Snapshot ABC')],
  { 'snapshot-abc': ['discoverer'] },
)

describe('DatasetStatistics', () => {
  let queryClient: QueryClient

  const renderDatasetStatistics = ({
    dataset = mockDatasetTerm,
    identifier = 'DUOS-000001',
    dars = mockDarsResponse,
    tdrResponse = mockEmptyTdrResponse,
    tdrError,
    darsError,
    dacRules = [],
  }: {
    dataset?: DatasetTerm
    identifier?: string
    dars?: DatasetStatisticsDar[]
    tdrResponse?: ReturnType<typeof buildTdrResponse>
    tdrError?: Error
    darsError?: unknown
    dacRules?: unknown[]
  } = {}) => {
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([dataset])
    if (darsError) {
      vi.mocked(DatasetMetrics.getDatasetStats).mockRejectedValue(darsError)
    }
    else {
      vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(dars)
    }
    vi.mocked(DAC.fetchDACbotRules).mockResolvedValue(dacRules as never)

    if (tdrError) {
      vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockRejectedValue(tdrError)
    }
    else {
      vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(tdrResponse as unknown as Awaited<ReturnType<typeof TerraDataRepo.listSnapshotsByDatasetIds>>)
    }

    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dataset/${identifier}`]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    })
    vi.clearAllMocks()
    vi.spyOn(Config, 'isTypedSearchEnabled').mockResolvedValue(false)
  })

  afterEach(() => {
    vi.mocked(Config.isTypedSearchEnabled).mockRestore()
  })

  it('renders the dataset details page', async () => {
    renderDatasetStatistics({ dataset: mockDatasetTerm })

    expect(await screen.findByText(/DUOS-000001 - Test Dataset/)).toBeTruthy()
    expect(await screen.findByText('Test Study')).toBeTruthy()
    expect(await screen.findByText('Dr. Test PI')).toBeTruthy()
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it.each([
    { identifier: 'duos-000101', scope: { datasetIdentifiers: ['duos-000101'] } },
    { identifier: 'DUOS-D101', scope: { datasetIds: [101] } },
  ])('requests typed detail for $identifier when the flag is enabled', async ({ identifier, scope }) => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue({
      found: true,
      response: { ...typedDatasetPage.response.body, view: 'datasets' },
    })
    renderDatasetStatistics({ identifier })

    expect(await screen.findByText(/DUOS-000101 - Adult Sequencing Cohort/)).toBeTruthy()
    expect(await screen.findByText('Heart Study')).toBeTruthy()
    expect(DataSet.searchTyped).toHaveBeenCalledExactlyOnceWith({
      view: 'datasets',
      scope,
      projection: 'detail',
      page: { offset: 0, limit: 1 },
    })
    expect(DatasetMetrics.getDatasetStats).toHaveBeenCalledWith(101)
    expect(DataSet.searchDatasetIndex).not.toHaveBeenCalled()
  })

  it('leaves a missing typed dataset empty without loading its history', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue({ found: false, message: 'Not found: datasetIdentifiers' })
    renderDatasetStatistics({ identifier: 'DUOS-999999' })

    expect(await screen.findByText(/Dataset DUOS-999999 not found/)).toBeTruthy()
    expect(DatasetMetrics.getDatasetStats).not.toHaveBeenCalled()
    expect(DataSet.searchDatasetIndex).not.toHaveBeenCalled()
  })

  it('formats Markdown in the study description', async () => {
    renderDatasetStatistics({
      dataset: { ...mockDatasetTerm, study: { ...mockDatasetTerm.study, description: '**Study ID:**E5204' } },
    })

    expect((await screen.findByText('Study ID:')).tagName).toBe('STRONG')
    expect(screen.queryByText(/\*\*/)).toBeNull()
  })

  it('shows the instant approval badge when the search index marked the dataset eligible', async () => {
    renderDatasetStatistics({
      dataset: { ...mockDatasetTerm, instantApprovalEligible: true },
    })

    expect(await screen.findByText('Instant approval eligible')).toBeInTheDocument()
    expect(DAC.fetchDACbotRules).not.toHaveBeenCalled()
  })

  it('does not show the instant approval badge when the index marked the dataset ineligible', async () => {
    renderDatasetStatistics({ dataset: { ...mockDatasetTerm, instantApprovalEligible: false } })

    expect(await screen.findByText(/DUOS-000001 - Test Dataset/)).toBeTruthy()
    expect(screen.queryByText('Instant approval eligible')).not.toBeInTheDocument()
  })

  it('does not show the instant approval badge when the index supplied no flag', async () => {
    renderDatasetStatistics()

    expect(await screen.findByText(/DUOS-000001 - Test Dataset/)).toBeTruthy()
    expect(screen.queryByText('Instant approval eligible')).not.toBeInTheDocument()
  })

  it('shows Data Location when no exportable snapshots are available', async () => {
    renderDatasetStatistics()

    expect(await screen.findByText(/Data Location/)).toBeTruthy()
    expect(await screen.findByText('TDR Location')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /export to/i })).toBeNull()
  })

  it('shows "Export to..." dropdown with a Terra option when TDR returns a snapshot with reader role', async () => {
    renderDatasetStatistics({ tdrResponse: mockTdrResponseWithSnapshot })

    expect(await screen.findByText(/Data Location/)).toBeTruthy()
    expect(await screen.findByText('TDR Location')).toBeTruthy()
    const exportButton = await screen.findByRole('button', { name: /export to/i })
    fireEvent.click(exportButton)

    const terraItem = await screen.findByText('Terra')
    const anchor = terraItem.closest('a')
    expect(anchor).toBeTruthy()
    expect(anchor?.getAttribute('href')).toContain('snapshot-abc')
  })

  it('shows "Export to..." dropdown with a Terra option when TDR returns a snapshot with steward role', async () => {
    renderDatasetStatistics({ tdrResponse: mockTdrResponseWithStewardSnapshot })

    expect(await screen.findByText('TDR Location')).toBeTruthy()
    const exportButton = await screen.findByRole('button', { name: /export to/i })
    fireEvent.click(exportButton)

    const terraItem = await screen.findByText('Terra')
    const anchor = terraItem.closest('a')
    expect(anchor?.getAttribute('href')).toContain('snapshot-xyz')
  })

  it('does not show export dropdown for snapshots without reader or steward role', async () => {
    renderDatasetStatistics({ tdrResponse: mockTdrResponseWithoutRole })

    expect(screen.queryByRole('button', { name: /export to/i })).toBeNull()
    expect(await screen.findByText(/Data Location/)).toBeTruthy()
    expect(await screen.findByText('TDR Location')).toBeTruthy()
  })

  it('offers a Terra option per snapshot, differentiated by name, when multiple snapshots are returned', async () => {
    renderDatasetStatistics({ tdrResponse: mockTdrResponseWithMultipleSnapshots })

    expect(await screen.findByText('TDR Location')).toBeTruthy()

    const exportButton = await screen.findByRole('button', { name: /export to/i })
    fireEvent.click(exportButton)

    expect(await screen.findAllByText('Terra')).toHaveLength(2)

    const abcLink = screen.getByText('Snapshot ABC').closest('a')
    const xyzLink = screen.getByText('Snapshot XYZ').closest('a')
    expect(abcLink?.getAttribute('href')).toContain('snapshot-abc')
    expect(xyzLink?.getAttribute('href')).toContain('snapshot-xyz')
  })

  it('handles TDR API errors gracefully and shows Data Location', async () => {
    renderDatasetStatistics({ tdrError: new Error('TDR API unavailable') })

    expect(screen.queryByRole('button', { name: /export to/i })).toBeNull()
    expect(await screen.findByText(/Data Location/)).toBeTruthy()
    expect(await screen.findByText('TDR Location')).toBeTruthy()
  })

  it('displays data access requests for the dataset', async () => {
    renderDatasetStatistics()

    expect(await screen.findByText(/Data Access Requests for this dataset/)).toBeTruthy()
    expect(await screen.findByText('Test Project')).toBeTruthy()
    expect(screen.getByText('Current')).toBeTruthy()
  })

  /**
   * consent gates GET /api/metrics/dar-summaries/{datasetId} on being able to read the dataset, so
   * a dataset whose study is unpublished answers 403 to everyone but its owners. The dataset
   * itself still loaded, so only this section is withheld - and saying so beats the generic
   * "unable to retrieve" the failure would otherwise read as.
   */
  it('explains who can see the request history when the study is not published', async () => {
    const forbidden = Object.assign(new Error('User does not have permission'), {
      response: { status: 403 },
    })
    renderDatasetStatistics({ darsError: forbidden })

    // Announced to assistive tech: <output> carries an implicit status role, so a revert to a
    // plain div would fail here rather than silently stop announcing.
    const notice = await screen.findByRole('status')
    // Describes the refusal without asserting why: a 403 can also come from a disabled account
    // or a proxy, and the page should not state a cause it does not know.
    expect(notice.textContent).toMatch(/do not have access to this dataset's data access request history/)
    expect(notice.textContent).toMatch(/While a study is unpublished/)
    // Distinct from a study that simply has no requests yet
    expect(
      screen.queryByText(/No granted data access requests yet/),
    ).not.toBeInTheDocument()
    // The rest of the page is unaffected
    expect(await screen.findByText(/Data Access Requests for this dataset/)).toBeTruthy()
  })

  /**
   * The page is not remounted between datasets: the route parameter changes and the effect
   * re-runs against the same component state. Without a reset, the previous dataset's request
   * history stayed on screen beside the restriction notice, and returning to a readable dataset
   * kept the notice.
   */
  it('does not carry one dataset\'s history or restriction to the next', async () => {
    const forbidden = Object.assign(new Error('User does not have permission'), {
      response: { status: 403 },
    })
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([mockDatasetTerm])
    vi.mocked(DAC.fetchDACbotRules).mockResolvedValue([] as never)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds)
      .mockResolvedValue(mockEmptyTdrResponse as unknown as Awaited<ReturnType<typeof TerraDataRepo.listSnapshotsByDatasetIds>>)
    // Readable first, then refused
    vi.mocked(DatasetMetrics.getDatasetStats)
      .mockResolvedValueOnce(mockDarsResponse)
      .mockRejectedValue(forbidden)

    // A real in-app navigation: MemoryRouter reads initialEntries only on mount, so changing
    // the route has to go through the router for the component to stay mounted.
    const GoToNextDataset = () => {
      const navigate = useNavigate()
      return <button onClick={() => navigate('/dataset/DUOS-000002')}>next dataset</button>
    }
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dataset/DUOS-000001']}>
          <GoToNextDataset />
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Test Project')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'next dataset' }))

    expect(await screen.findByRole('status')).toHaveTextContent('do not have access')
    // The first dataset's history is gone rather than sitting beside the notice
    expect(screen.queryByText('Test Project')).not.toBeInTheDocument()
  })

  /**
   * The reset cleared the history and the restriction but not the dataset itself. If the next
   * lookup throws or matches no single dataset, both paths stop without setting one, so the
   * previous dataset's page stayed on screen under the new URL - and Apply for Access would
   * have drafted a request against that stale dataset.
   */
  it('does not leave the previous dataset on screen when the next lookup fails', async () => {
    vi.mocked(DAC.fetchDACbotRules).mockResolvedValue([] as never)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds)
      .mockResolvedValue(mockEmptyTdrResponse as unknown as Awaited<ReturnType<typeof TerraDataRepo.listSnapshotsByDatasetIds>>)
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(mockDarsResponse)
    vi.mocked(DataSet.searchDatasetIndex)
      .mockResolvedValueOnce([mockDatasetTerm])
      .mockRejectedValue(new Error('index lookup failed'))

    const GoToNextDataset = () => {
      const navigate = useNavigate()
      return <button onClick={() => navigate('/dataset/DUOS-000002')}>next dataset</button>
    }
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dataset/DUOS-000001']}>
          <GoToNextDataset />
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(new RegExp(mockDatasetTerm.datasetIdentifier))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'next dataset' }))

    // The first dataset's page is gone rather than sitting under the second dataset's URL, so
    // Apply for Access cannot draft a request against it.
    await waitFor(() =>
      expect(screen.queryByText(new RegExp(mockDatasetTerm.datasetIdentifier))).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Apply for Access' })).not.toBeInTheDocument()
  })

  it('still reports a genuine server failure as an error', async () => {
    const serverError = Object.assign(new Error('boom'), { response: { status: 500 } })
    renderDatasetStatistics({ darsError: serverError })

    expect(await screen.findByText(/Data Access Requests for this dataset/)).toBeTruthy()
    expect(
      screen.queryByText(/do not have access to this dataset's data access request history/),
    ).not.toBeInTheDocument()
  })

  it('displays empty message when no data access requests exist', async () => {
    renderDatasetStatistics({ dars: [] })

    expect(
      await screen.findByText(/No granted data access requests yet/),
    ).toBeTruthy()
  })

  const historyHeading = () => screen.findByText(/^Data Access Requests for this dataset/)
  const noTrendRequests = () =>
    Object.values(DarMetrics).every(report => vi.mocked(report).mock.calls.length === 0)
  // The dataset is under DAC 1. Set for each test: nothing here restores a spy between tests.
  const viewAs = (user: object) => vi.spyOn(Storage, 'getCurrentUser').mockReturnValue(user as never)
  const viewAsAdmin = () => viewAs({ isAdmin: true, roles: [] })
  const viewAsChairOf = (dacId: number) =>
    viewAs({ isAdmin: false, roles: [{ name: 'Chairperson', dacId, roleId: 2, userId: 42 }] })
  const viewAsResearcher = () => viewAs({ isAdmin: false, roles: [{ name: 'Researcher', roleId: 5, userId: 42 }] })
  const requestActivityReports = [
    DarMetrics.getVolume,
    DarMetrics.getDatasetDecisions,
    DarMetrics.getDatasetDecisionTurnaround,
  ]

  it('counts the data access requests in the heading once they load', async () => {
    renderDatasetStatistics()

    expect((await historyHeading()).textContent).toBe('Data Access Requests for this dataset (1)')
  })

  it('counts none when the dataset has no data access requests', async () => {
    renderDatasetStatistics({ dars: [] })

    expect((await historyHeading()).textContent).toBe('Data Access Requests for this dataset (0)')
  })

  /** A refusal or a failure is not "no requests", so neither may read as "(0)". */
  it.each([['is refused', 403], ['fails to load', 500]])(
    'shows no count when the request history %s',
    async (_outcome, status) => {
      renderDatasetStatistics({
        darsError: Object.assign(new Error('nope'), { response: { status } }),
      })

      expect((await historyHeading()).textContent).toBe('Data Access Requests for this dataset')
    },
  )

  it('shows an admin the dataset\'s DAR trends once its request history has loaded', async () => {
    viewAsAdmin()
    renderDatasetStatistics()

    expect(await screen.findByText('Data Access Request Trends')).toBeInTheDocument()
    expect(await screen.findByRole('tab', { name: 'Volume' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(DarMetrics.getVolume).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 1, target: { kind: 'dataset', id: mockDatasetTerm.datasetId } }),
    ))
    // The per-DAR reports reflect a DAR's other datasets, so the page never asks for them
    fireEvent.click(screen.getByRole('tab', { name: 'Decisions' }))
    await waitFor(() => expect(DarMetrics.getDatasetDecisions).toHaveBeenCalled())
    expect(DarMetrics.getDecisions).not.toHaveBeenCalled()
  })

  it('shows trends for a dataset nobody has requested yet', async () => {
    viewAsAdmin()
    renderDatasetStatistics({ dars: [] })

    expect(await screen.findByRole('tab', { name: 'Volume' })).toBeInTheDocument()
  })

  /**
   * Consent gates the trends as it gates the history. Whoever is refused the history is not shown
   * trends, and is not the cause of requests that could only be refused too.
   */
  it.each([['is refused', 403], ['fails to load', 500]])(
    'shows and asks for no trends when the request history %s',
    async (_outcome, status) => {
      viewAsAdmin()
      renderDatasetStatistics({
        darsError: Object.assign(new Error('nope'), { response: { status } }),
      })

      await historyHeading()
      expect(screen.queryByText('Data Access Request Trends')).not.toBeInTheDocument()
      expect(screen.queryByRole('tab')).not.toBeInTheDocument()
      expect(noTrendRequests()).toBe(true)
    },
  )

  /**
   * Volume, decisions and turnaround count requests that were denied or are still pending. Those
   * are for admins and the dataset's DAC; reading the dataset is not enough to be offered them.
   */
  it('offers a reader who is neither an admin nor on the dataset\'s DAC only the report on granted access', async () => {
    viewAsResearcher()
    renderDatasetStatistics()

    expect(await screen.findByRole('region', { name: 'Expiration and renewal' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    await waitFor(() => expect(DarMetrics.getRenewals).toHaveBeenCalledWith(
      expect.objectContaining({ target: { kind: 'dataset', id: mockDatasetTerm.datasetId } }),
    ))
    expect(DarMetrics.getExpirations).toHaveBeenCalled()
    requestActivityReports.forEach(report => expect(report).not.toHaveBeenCalled())
  })

  it('offers every report to a chair of the dataset\'s DAC', async () => {
    viewAsChairOf(mockDatasetTerm.dacId)
    renderDatasetStatistics()

    expect(await screen.findByRole('tab', { name: 'Volume' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab')).toHaveLength(4)
    // One DAC is in charge of a dataset, so there is no narrower scope to state
    expect(screen.queryByText(/datasets your DACs are in charge of/)).not.toBeInTheDocument()
  })

  /** A dataset no DAC is in charge of, such as an open-access one, has no DAC to offer them to. */
  it('offers the reports on a dataset with no DAC to an admin alone', async () => {
    const noDac = { ...mockDatasetTerm, dacId: undefined } as unknown as DatasetTerm
    viewAsChairOf(mockDatasetTerm.dacId)
    const { unmount } = renderDatasetStatistics({ dataset: noDac })
    expect(await screen.findByRole('region', { name: 'Expiration and renewal' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    unmount()

    viewAsAdmin()
    renderDatasetStatistics({ dataset: noDac })
    expect(await screen.findByRole('tab', { name: 'Volume' })).toBeInTheDocument()
  })

  it('offers a chair of another DAC only the report on granted access', async () => {
    viewAsChairOf(mockDatasetTerm.dacId + 1)
    renderDatasetStatistics()

    expect(await screen.findByRole('region', { name: 'Expiration and renewal' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    requestActivityReports.forEach(report => expect(report).not.toHaveBeenCalled())
  })
})

// access management, field display, identifier variants
describe('DatasetStatistics', () => {
  let queryClient: QueryClient

  const mockDataset = {
    datasetId: 1975,
    name: 'ExternalAccessTestJL1',
    datasetName: 'ExternalAccessTestJL1',
    datasetIdentifier: 'DUOS-000682',
    participantCount: 100,
    dataUse: {
      primary: [{ code: 'GRU', description: 'Data is available for general research use.' }],
      secondary: [],
    },
    study: {
      studyId: 5854,
      studyName: 'ExternalAccessTestJL1',
      description: 'A description for ExternalAccessTestJL1',
      publicVisibility: true,
      piName: 'Dr. Make',
      dataTypes: ['Hybrid Capture'],
      datasetIds: [1975, 1976, 1977],
    },
    deletable: false,
    createDate: 'Nov 2, 2023',
    createUserId: 3396,
    alias: 682,
    updateDate: 1730999135936,
    updateUserId: 3351,
  }

  const mount = (dataset: object, path = `/dataset/${mockDataset.datasetIdentifier}`) => {
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([dataset as never])
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue([])
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(mockEmptyTdrResponse as never)
    vi.mocked(DAC.fetchDACbotRules).mockResolvedValue([])
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    vi.clearAllMocks()
  })

  it('Renders the correct dataset from a DUOS-xxx identifier path parameter', async () => {
    mount(mockDataset)
    expect(await screen.findByText(new RegExp(mockDataset.datasetIdentifier))).toBeInTheDocument()
  })

  it('Renders the correct dataset from a DUOS-D{id} identifier path parameter', async () => {
    mount(mockDataset, `/dataset/DUOS-D${mockDataset.datasetId}`)
    expect(await screen.findByText(new RegExp(mockDataset.datasetIdentifier))).toBeInTheDocument()
  })

  it('Displays Controlled Access Dataset Apply Button', async () => {
    const controlled = { ...mockDataset, accessManagement: 'controlled' }
    mount(controlled)
    await screen.findByText(new RegExp(controlled.datasetIdentifier))
    expect(document.body).toHaveTextContent(controlled.datasetName)
    expect(await screen.findByText('Apply for Access')).toBeInTheDocument()
  })

  /**
   * This route is public, so a visitor with no library card reaches it. It offered the request
   * action ungated while every other entry point disabled it, which is the inconsistency the
   * shared predicate exists to prevent.
   */
  it('disables the apply button without Active Researcher Status', async () => {
    vi.spyOn(Storage, 'getCurrentUser').mockReturnValue({ libraryCard: null } as never)
    mount({ ...mockDataset, accessManagement: 'controlled' })

    expect(await screen.findByRole('button', { name: 'Apply for Access' })).toBeDisabled()
  })

  it('enables the apply button for a user holding a card', async () => {
    vi.spyOn(Storage, 'getCurrentUser').mockReturnValue({ libraryCard: { cardNumber: '1' } } as never)
    mount({ ...mockDataset, accessManagement: 'controlled' })

    expect(await screen.findByRole('button', { name: 'Apply for Access' })).toBeEnabled()
  })

  it('Displays External Access Language With Location', async () => {
    const external = { ...mockDataset, accessManagement: 'external', url: 'https://duos.org' }
    mount(external)
    await screen.findByText(new RegExp(external.datasetIdentifier))
    expect(document.body).toHaveTextContent(external.datasetName)
    expect(await screen.findByText(/This dataset is externally managed/)).toBeInTheDocument()
    expect(await screen.findByText(/Requests cannot be made via DUOS/)).toBeInTheDocument()
    expect(await screen.findByText(/must be made directly through/)).toBeInTheDocument()
  })

  it('Displays External Access Language Without Location', async () => {
    const external = { ...mockDataset, accessManagement: 'external' }
    mount(external)
    await screen.findByText(new RegExp(external.datasetIdentifier))
    expect(document.body).toHaveTextContent(external.datasetName)
    expect(await screen.findByText(/This dataset is externally managed/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText(/must be made directly through/)).not.toBeInTheDocument()
    })
  })

  it('Displays Open Access Language With Location', async () => {
    const open = { ...mockDataset, accessManagement: 'open', url: 'https://duos.org' }
    mount(open)
    await screen.findByText(new RegExp(open.datasetIdentifier))
    expect(document.body).toHaveTextContent(open.datasetName)
    expect(await screen.findByText(/This dataset is open access/)).toBeInTheDocument()
    expect(await screen.findByText(/and can be accessed directly/)).toBeInTheDocument()
  })

  it('Displays Open Access Language Without Location', async () => {
    const open = { ...mockDataset, accessManagement: 'open' }
    mount(open)
    await screen.findByText(new RegExp(open.datasetIdentifier))
    expect(document.body).toHaveTextContent(open.datasetName)
    expect(await screen.findByText(/This dataset is open access/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText(/and can be accessed directly/)).not.toBeInTheDocument()
    })
  })

  it('Displays with no additional properties', async () => {
    mount(mockDataset)
    expect(await screen.findByText(new RegExp(mockDataset.datasetIdentifier))).toBeInTheDocument()
  })

  it('Displays All Data Custodian Emails', async () => {
    const dataCustodians = ['foo@bar.com', 'bar@baz.com']
    const withCustodians = {
      ...mockDataset,
      study: { ...mockDataset.study, dataCustodianEmail: dataCustodians },
    }
    mount(withCustodians)
    expect(await screen.findByText(/Data Custodian/)).toBeInTheDocument()
    for (const email of dataCustodians) {
      expect(await screen.findByText(new RegExp(email))).toBeInTheDocument()
    }
  })

  it('Does not display the Data Use field for open datasets', async () => {
    const open = { ...mockDataset, accessManagement: 'open' }
    mount(open)
    await screen.findByText(new RegExp(open.datasetIdentifier))
    expect(screen.queryByText(/^Data Use/)).not.toBeInTheDocument()
  })

  it('Displays the Data Use field for controlled datasets', async () => {
    const controlled = { ...mockDataset, accessManagement: 'controlled' }
    mount(controlled)
    expect(await screen.findByText(/Data Use/)).toBeInTheDocument()
    expect(await screen.findByText(new RegExp(mockDataset.dataUse.primary[0].code))).toBeInTheDocument()
  })

  it('Displays the Principal Investigator field', async () => {
    mount(mockDataset)
    expect(await screen.findByText(/Principal Investigator/)).toBeInTheDocument()
    expect(await screen.findByText(mockDataset.study.piName)).toBeInTheDocument()
  })

  it('Displays the Request Location field as a link when present', async () => {
    const requestLocationUrl = 'https://request.example.org/apply'
    const withRequestLocation = { ...mockDataset, requestLocation: requestLocationUrl }
    mount(withRequestLocation)
    expect(await screen.findByText(/Request Location/)).toBeInTheDocument()
    expect(document.querySelector(`a[href="${requestLocationUrl}"]`)).toBeInTheDocument()
  })

  it('Does not display the Request Location field when absent', async () => {
    const withoutRequestLocation = { ...mockDataset }
    mount(withoutRequestLocation)
    await screen.findByText(new RegExp(mockDataset.datasetIdentifier))
    expect(screen.queryByText(/Request Location/)).not.toBeInTheDocument()
  })

  it('Displays DAR section with data', async () => {
    const darsData: DatasetStatisticsDar[] = [{
      darCode: 'DAR-123',
      projectTitle: 'Test Project',
      updateDate: new Date('2023-01-01').getTime(),
      nonTechRus: 'Test summary',
      expired: false,
      referenceId: 'abc',
    }]
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([mockDataset as never])
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(darsData)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(mockEmptyTdrResponse as never)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dataset/${mockDataset.datasetIdentifier}`]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText(/Data Access Requests for this dataset/)).toBeInTheDocument()
    expect(await screen.findByText('Test Project')).toBeInTheDocument()
  })

  /**
   * The requester's institution, not the study's PI shown elsewhere on this page. The dataset page
   * carried neither until the per-dataset summaries started reporting it, and the study page's
   * cards name the same thing, so the two surfaces describe a granted request the same way.
   */
  it('names the requesting institution on each DAR', async () => {
    const darsData: DatasetStatisticsDar[] = [{
      darCode: 'DAR-123',
      projectTitle: 'Test Project',
      updateDate: new Date('2023-01-01').getTime(),
      nonTechRus: 'Test summary',
      expired: false,
      referenceId: 'abc',
      institutionName: 'Broad Institute',
    }]
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([mockDataset as never])
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(darsData)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(mockEmptyTdrResponse as never)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dataset/${mockDataset.datasetIdentifier}`]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Institution: Broad Institute')).toBeInTheDocument()
  })

  /** The field is optional on the payload, so an absent one must not render an empty label. */
  it('says so when a DAR carries no requester institution', async () => {
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([mockDataset as never])
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(mockDarsResponse)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(mockEmptyTdrResponse as never)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dataset/${mockDataset.datasetIdentifier}`]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Institution: Not provided')).toBeInTheDocument()
  })

  it('Displays message when no DARs exist', async () => {
    mount(mockDataset)
    expect(await screen.findByText(/No granted data access requests yet/)).toBeInTheDocument()
  })

  it('Displays DAR section with expired data', async () => {
    const expired = new Date()
    expired.setFullYear(expired.getFullYear() - 2)
    const dateTime = expired.getTime()

    const darsData: DatasetStatisticsDar[] = [{
      darCode: 'DAR-123',
      projectTitle: 'Test Project',
      updateDate: dateTime,
      submissionDate: dateTime,
      rus: 'Test research use statement',
      nonTechRus: 'Test summary',
      expired: true,
      referenceId: 'abc',
    }]

    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([mockDataset as never])
    vi.mocked(DatasetMetrics.getDatasetStats).mockResolvedValue(darsData)
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(mockEmptyTdrResponse as never)

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dataset/${mockDataset.datasetIdentifier}`]}>
          <Routes>
            <Route path="/dataset/:datasetIdentifier" element={<DatasetStatistics />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/Data Access Requests for this dataset/)).toBeInTheDocument()
    expect(await screen.findByText('Test Project')).toBeInTheDocument()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(screen.getByText('Submitted').nextElementSibling).toHaveTextContent(expired.toLocaleDateString())
    // Hidden until asked for, as on the study page, then each under its own label
    expect(screen.queryByText('Test research use statement')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show research use statement and summary' }))
    expect(screen.getByText('Research Use Statement')).toBeInTheDocument()
    expect(screen.getByText('Test research use statement')).toBeInTheDocument()
    expect(screen.getByText('Non-Technical Summary')).toBeInTheDocument()
    expect(screen.getByText(darsData[0].nonTechRus)).toBeInTheDocument()
  })
})
