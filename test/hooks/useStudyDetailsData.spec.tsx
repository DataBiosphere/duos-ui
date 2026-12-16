import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  buildStudyDatasetsQuery,
  useFrequentlyRequestedWithStudies,
  useSimilarStudies,
  useStudyDacIds,
  useStudyDatasets,
  useStudyExportableDatasets,
  useStudySelectableDatasetIds,
} from 'src/hooks/useStudyDetailsData'
import { DataSet } from 'src/libs/ajax/DataSet'
import { isTypedSearchEnabled } from 'src/libs/config'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped } from '../fixtures/typed-search/typedSearchMock'
import { StudyRecommendations } from 'src/libs/ajax/StudyRecommendations'
import { TerraDataRepo } from 'src/libs/ajax/TerraDataRepo'
import { ElasticsearchResponse } from 'src/types/elastic'
import { DatasetTerm, StudyRecommendation, StudyTerm } from 'src/types/model'
import { EnumerateSnapshotModel, SnapshotSummaryModel } from 'src/types/tdrModel'

vi.mock('src/libs/ajax/DataSet', () => ({
  DataSet: {
    searchDatasetIndexV2: vi.fn(),
    searchTyped: vi.fn(),
  },
}))

vi.mock('src/libs/config', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/config')>(),
  isTypedSearchEnabled: vi.fn(async () => false),
}))

vi.mock('src/libs/ajax/StudyRecommendations', () => ({
  StudyRecommendations: {
    getSimilar: vi.fn(),
    getFrequentlyRequestedWith: vi.fn(),
  },
}))

vi.mock('src/libs/ajax/TerraDataRepo', () => ({
  TerraDataRepo: {
    listSnapshotsByDatasetIds: vi.fn(),
  },
}))

const study = {
  studyId: 7,
  studyName: 'Study Seven',
  description: 'Study description',
} as StudyTerm

const datasets = [
  {
    datasetId: 71,
    datasetIdentifier: 'DUOS-000071',
    datasetName: 'Dataset 71',
    participantCount: 10,
    study,
  },
  {
    datasetId: 72,
    datasetIdentifier: 'DUOS-000072',
    datasetName: 'Dataset 72',
    participantCount: 20,
    study,
  },
] as DatasetTerm[]

const makeSearchResponse = () => ({
  hits: {
    total: { value: 42 },
    hits: datasets.map(dataset => ({ _source: dataset })),
  },
  aggregations: {
    study_details: {
      hits: {
        hits: [{ _source: { study } }],
      },
    },
    total_participants: { value: 1234 },
  },
}) as unknown as ElasticsearchResponse

const makeSnapshot = (id: string, duosId: string): SnapshotSummaryModel => ({
  id,
  name: id,
  duosId,
  cloudPlatform: 'gcp',
  resourceLocks: {},
})

let queryClient: QueryClient

const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
})

afterEach(() => {
  queryClient.clear()
  vi.clearAllMocks()
})

describe('buildStudyDatasetsQuery', () => {
  it('builds a page-sized study query using the dataset server sort mapping', () => {
    const query = buildStudyDatasetsQuery(
      '7',
      { page: 2, pageSize: 50 },
      { field: 'dac', order: 'desc' },
    )

    expect(query.from).toBe(100)
    expect(query.size).toBe(50)
    expect(query.query?.bool.must).toContainEqual({ exists: { field: 'study' } })
    expect(query.query?.bool.must).toContainEqual({ match: { 'study.studyId': '7' } })
    expect(query.query?.bool.should).toBeUndefined()
    expect(query.sort).toEqual([{ 'dac.dacName.keyword': { order: 'desc' } }])
    expect(query.aggs).toHaveProperty('study_details')
    expect(query.aggs).toHaveProperty('total_participants')
    expect(query.aggs).not.toHaveProperty('access_management')
    expect(query.aggs).not.toHaveProperty('data_use')
    expect(query.aggs).not.toHaveProperty('data_type')
    expect(query.aggs).not.toHaveProperty('dac')
  })
})

describe('useStudyDatasets', () => {
  it('returns the server page with study metadata and the aggregated participant total', async () => {
    vi.mocked(DataSet.searchDatasetIndexV2).mockResolvedValue(makeSearchResponse())

    const { result } = renderHook(
      () => useStudyDatasets('7', { page: 0, pageSize: 25 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.items).toEqual(datasets)
    expect(result.current.data?.total).toBe(42)
    expect(result.current.data?.study).toEqual(study)
    expect(result.current.data?.participantCount).toBe(1234)
    expect(DataSet.searchDatasetIndexV2).toHaveBeenCalledTimes(1)
  })

  it('does not issue a request without a study id', () => {
    renderHook(
      () => useStudyDatasets('', { page: 0, pageSize: 25 }),
      { wrapper },
    )

    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })
})

describe('the study page with the typed search flag on', () => {
  beforeEach(() => vi.mocked(isTypedSearchEnabled).mockResolvedValue(true))
  afterEach(() => vi.mocked(isTypedSearchEnabled).mockResolvedValue(false))

  // A synthetic study past the old 10,000 window: every other dataset is selectable, all in DAC 3.
  const SELECTION_TOTAL = 12500
  const answerSelection = async (request: TypedSearchRequest) => {
    const { offset } = (request as { page: { offset: number } }).page
    const results = Array.from({ length: Math.min(10000, SELECTION_TOTAL - offset) }, (_, index) => ({
      datasetId: offset + index + 1,
      accessManagement: 'controlled',
      dacApproval: (offset + index) % 2 === 0,
      dacId: 3,
    }))
    return { found: true, response: { view: 'datasets', total: SELECTION_TOTAL, page: { offset, limit: 10000 }, results } } as never
  }

  it('loads the grid page and the header through the typed search', async () => {
    const grid = loadFixture('datasets/1.9-study-page-grid.json')
    const header = loadFixture('studies/6.3-study-page-header.json')
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) =>
      mockSearchTyped(request.view === 'studies' ? header : grid)(request, options))

    const { result } = renderHook(() => useStudyDatasets('7', { page: 0, pageSize: 25 }), { wrapper })

    await waitFor(() => expect(result.current.data?.participantCount).toBe(9800))
    expect(result.current.data?.total).toBe(12)
    expect(result.current.data?.study?.studyName).toBe('Kidney Study')
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request.scope)).toEqual([{ studyId: 7 }, { studyId: 7 }])
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })

  it('shows the grid rows while the header is still loading', async () => {
    const grid = loadFixture('datasets/1.9-study-page-grid.json')
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) =>
      request.view === 'studies' ? new Promise(() => {}) : mockSearchTyped(grid)(request, options))

    const { result } = renderHook(() => useStudyDatasets('7', { page: 0, pageSize: 25 }), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.total).toBe(12)
    expect(result.current.data?.study).toEqual({ studyId: 7, studyName: 'Heart Study' })
  })

  it('returns a not-found page without the cached header once the user can no longer see the study', async () => {
    const grid = loadFixture('datasets/1.9-study-page-grid.json')
    const header = loadFixture('studies/6.3-study-page-header.json')
    let hidden = false
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) => {
      if (hidden && request.view === 'datasets') {
        return Promise.resolve({ found: false, message: 'Not found: studyId' })
      }
      return mockSearchTyped(request.view === 'studies' ? header : grid)(request, options)
    })

    const { result, rerender } = renderHook(
      ({ page }) => useStudyDatasets('7', { page, pageSize: 25 }),
      { wrapper, initialProps: { page: 0 } },
    )
    await waitFor(() => expect(result.current.data?.participantCount).toBe(9800))
    hidden = true
    rerender({ page: 1 })

    await waitFor(() => expect(result.current.data?.notFound).toBe(true))
    expect(result.current.data).toEqual({ items: [], total: 0, notFound: true })
  })

  it('asks for the header once per study, not on each page of the grid', async () => {
    const grid = loadFixture('datasets/1.9-study-page-grid.json')
    const header = loadFixture('studies/6.3-study-page-header.json')
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) =>
      mockSearchTyped(request.view === 'studies' ? header : grid)(request, options))

    const { result, rerender } = renderHook(
      ({ page }) => useStudyDatasets('7', { page, pageSize: 25 }),
      { wrapper, initialProps: { page: 0 } },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    rerender({ page: 1 })
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false))

    const views = vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request.view)
    expect(views.filter(view => view === 'datasets')).toHaveLength(2)
    expect(views.filter(view => view === 'studies')).toHaveLength(1)
  })

  it('still loads the grid when the header fails, naming the study from its rows', async () => {
    const grid = loadFixture('datasets/1.9-study-page-grid.json')
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) =>
      request.view === 'studies' ? Promise.reject(new Error('Search failed')) : mockSearchTyped(grid)(request, options))

    const { result } = renderHook(() => useStudyDatasets('7', { page: 0, pageSize: 25 }), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.total).toBe(12)
    expect(result.current.data?.study).toEqual({ studyId: 7, studyName: 'Heart Study' })
  })

  it('selects every selectable dataset of the study across pages', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(answerSelection)

    const { result } = renderHook(() => useStudySelectableDatasetIds('7', SELECTION_TOTAL, true), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toHaveLength(SELECTION_TOTAL / 2)
    expect(result.current.data?.at(-1)).toBe(SELECTION_TOTAL - 1)
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })

  it('reads the DAC of every dataset of the study across pages', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(answerSelection)

    const { result } = renderHook(() => useStudyDacIds('7', SELECTION_TOTAL, true), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toHaveLength(SELECTION_TOTAL)
    expect(new Set(result.current.data)).toEqual(new Set([3]))
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(2)
  })

  it('reads the selection rows once for both the selectable ids and the DAC ids', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(answerSelection)

    const { result } = renderHook(() => ({
      selectable: useStudySelectableDatasetIds('7', SELECTION_TOTAL, true),
      dacIds: useStudyDacIds('7', SELECTION_TOTAL, true),
    }), { wrapper })

    await waitFor(() => expect(result.current.selectable.isSuccess && result.current.dacIds.isSuccess).toBe(true))
    expect(result.current.selectable.data).toHaveLength(SELECTION_TOTAL / 2)
    expect(result.current.dacIds.data).toHaveLength(SELECTION_TOTAL)
    // Two pages of 10,000, read once.
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(2)
  })

  it('fails rather than select part of the study when the selection does not match the grid count', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(answerSelection)

    const { result } = renderHook(() => useStudySelectableDatasetIds('7', SELECTION_TOTAL + 1, true), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect((result.current.error as Error).message).toBe('The datasets of the study do not match the grid')
  })

  it('leaves out an open dataset and one the DAC has not approved', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValue({
      found: true,
      response: {
        view: 'datasets',
        total: 3,
        page: { offset: 0, limit: 10000 },
        results: [
          { datasetId: 1, accessManagement: 'controlled', dacApproval: true, dacId: 3 },
          { datasetId: 2, accessManagement: 'open', dacApproval: true, dacId: 3 },
          { datasetId: 3, accessManagement: 'controlled', dacApproval: false, dacId: 3 },
        ],
      },
    })

    const { result } = renderHook(() => useStudySelectableDatasetIds('7', 3, true), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([1])
  })
})

describe('useStudyExportableDatasets', () => {
  it('fetches exports for the current page and keeps only snapshots with export roles', async () => {
    const exportable = makeSnapshot('reader-snapshot', 'DUOS-000071')
    const missingRole = makeSnapshot('missing-role-snapshot', 'DUOS-000072')
    const response: EnumerateSnapshotModel = {
      items: [exportable, missingRole],
      roleMap: {
        [exportable.id]: ['reader'],
      },
      filteredTotal: 2,
      total: 2,
      errors: [],
    }
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockResolvedValue(response)

    const { result } = renderHook(
      () => useStudyExportableDatasets('7', datasets),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(TerraDataRepo.listSnapshotsByDatasetIds).toHaveBeenCalledWith([
      'DUOS-000071',
      'DUOS-000072',
    ])
    expect(result.current.data).toEqual({
      'DUOS-000071': [exportable],
    })
  })

  it('does not issue a dependent request without datasets', () => {
    renderHook(
      () => useStudyExportableDatasets('7', []),
      { wrapper },
    )

    expect(TerraDataRepo.listSnapshotsByDatasetIds).not.toHaveBeenCalled()
  })

  it('returns an empty export map when the snapshot lookup fails', async () => {
    vi.mocked(TerraDataRepo.listSnapshotsByDatasetIds).mockRejectedValue(new Error('TDR unavailable'))

    const { result } = renderHook(
      () => useStudyExportableDatasets('7', datasets),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({})
  })
})

const recommendation = (studyId: number, datasetIds: number[]): StudyRecommendation => ({
  studyId,
  studyName: `Recommended ${studyId}`,
  studyDescription: `About ${studyId}`,
  piName: `PI ${studyId}`,
  species: 'Human',
  phenotype: 'Asthma',
  dataTypes: ['WGS'],
  dataUseCodes: ['GRU'],
  accessTypes: ['controlled'],
  datasetCount: datasetIds.length,
  totalParticipants: 900,
  datasetIds,
  modelCount: 1,
  workspaceCount: 0,
})

describe.each([
  { name: 'useSimilarStudies', useList: useSimilarStudies, endpoint: 'getSimilar' as const },
  {
    name: 'useFrequentlyRequestedWithStudies',
    useList: useFrequentlyRequestedWithStudies,
    endpoint: 'getFrequentlyRequestedWith' as const,
  },
])('$name', ({ useList, endpoint }) => {
  it('maps each recommendation onto a study card, in recommended order', async () => {
    vi.mocked(StudyRecommendations[endpoint]).mockResolvedValue([
      recommendation(9, [901]),
      recommendation(3, [301, 302]),
    ])

    const { result } = renderHook(() => useList('1'), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.map(study => study.studyId)).toEqual([9, 3])
    expect(result.current.data?.[1]).toEqual({
      studyId: 3,
      studyName: 'Recommended 3',
      studyDescription: 'About 3',
      piName: 'PI 3',
      species: 'Human',
      phenotype: 'Asthma',
      dataCustodianEmail: [],
      dataTypes: ['WGS'],
      dataUseCodes: ['GRU'],
      accessTypes: ['controlled'],
      datasetCount: 2,
      totalParticipants: 900,
      datasetIds: [301, 302],
      modelCount: 1,
      workspaceCount: 0,
    })
    // The card needs nothing the endpoint did not send
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })

  it('does not recommend the study being viewed', async () => {
    vi.mocked(StudyRecommendations[endpoint]).mockResolvedValue([
      recommendation(1, [101]),
      recommendation(7, [701]),
    ])

    const { result } = renderHook(() => useList('1'), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.map(study => study.studyId)).toEqual([7])
  })

  /**
   * The response a Consent build from before the card fields sends. StudyCard reads the arrays
   * unguarded, so an absent one would take the study page down with it.
   */
  it('defaults the card fields an older Consent build omits', async () => {
    vi.mocked(StudyRecommendations[endpoint]).mockResolvedValue([{
      studyId: 7,
      studyName: 'Recommended 7',
      studyDescription: 'About 7',
      datasetCount: 1,
      datasetIds: [701],
    }])

    const { result } = renderHook(() => useList('1'), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.[0]).toEqual({
      studyId: 7,
      studyName: 'Recommended 7',
      studyDescription: 'About 7',
      piName: '',
      species: '',
      phenotype: '',
      dataCustodianEmail: [],
      dataTypes: [],
      dataUseCodes: [],
      accessTypes: [],
      datasetCount: 1,
      totalParticipants: undefined,
      datasetIds: [701],
      modelCount: 0,
      workspaceCount: 0,
    })
  })
})
