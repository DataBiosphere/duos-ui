import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { useLibraryPageState } from 'src/hooks/useLibraryPageState'
import { useLibraryUrlState } from 'src/hooks/useLibraryUrlState'
import { DataSet } from 'src/libs/ajax/DataSet'
import { isTypedSearchEnabled } from 'src/libs/config'
import { AssetType, LibraryVersionNew } from 'src/types/library'
import { DatasetTerm, StudyTerm } from 'src/types/model'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped, TypedSearchFixture } from '../fixtures/typed-search/typedSearchMock'

vi.mock('src/hooks/useLibraryUrlState')
vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn(), searchDatasetIndexV2: vi.fn() } }))
vi.mock('src/libs/config', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/config')>(),
  isTypedSearchEnabled: vi.fn(),
}))

/** The library of the Submissions page (`DatasetSubmissions.tsx`): every dataset the user owns. */
const submissions: LibraryVersionNew = {
  key: 'submissions-7',
  title: 'My Data Submissions',
  featured: true,
  order: 0,
  query: {
    bool: {
      should: [
        { term: { createUserId: 7 } },
        { term: { 'study.dataSubmitterId': 7 } },
        { term: { 'study.dataCustodianEmail': 'dana@example.org' } },
      ],
      minimum_should_match: 1,
    },
  },
  showAllControlled: true,
}

const emptyElasticsearch = { hits: { total: { value: 0 }, hits: [] }, aggregations: {} }

const setTab = (tab: AssetType, query = '', filters = EMPTY_FILTERS) => vi.mocked(useLibraryUrlState).mockReturnValue([
  { library: 'submissions', tab, filters, query, page: 0, pageSize: 25, hideFilters: false },
  vi.fn(),
] as unknown as ReturnType<typeof useLibraryUrlState>)

/** The Submissions example of each view, so a request a test does not set up still gets its own view. */
const SUBMISSIONS_FIXTURES = {
  datasets: 'datasets/1.4-submissions-datasets-tab.json',
  studies: 'studies/6.2-submissions-studies-table.json',
  counts: 'counts/4.3-submissions.json',
  assets: 'assets/1.6-submissions-presentations-tab.json',
} as const

/** Answers each request with the fixture of its view. */
const answerByView = (fixtures: Partial<Record<TypedSearchRequest['view'], TypedSearchFixture>>) =>
  vi.mocked(DataSet.searchTyped).mockImplementation((request, options) =>
    mockSearchTyped(fixtures[request.view] ?? loadFixture(SUBMISSIONS_FIXTURES[request.view]))(request, options))

const renderSubmissions = () => renderHook(() => useLibraryPageState(submissions), {
  wrapper: ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {children}
    </QueryClientProvider>
  ),
})

const typedRequests = () => vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request)

describe('the Submissions page with the typed search flag on', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchDatasetIndexV2).mockResolvedValue(emptyElasticsearch as never)
  })

  it('asks for the grid and the badges in the owned scope, with the same search and filters', async () => {
    setTab(AssetType.DATASETS, 'kidney', { ...EMPTY_FILTERS, accessManagement: ['controlled'] })
    answerByView({
      datasets: loadFixture('datasets/1.4-submissions-datasets-tab.json'),
      counts: loadFixture('counts/4.3-submissions.json'),
    })

    const { result } = renderSubmissions()

    await waitFor(() => expect(result.current.tabCounts?.[AssetType.DATASETS]).toBe(6))
    expect(result.current.tabCounts?.[AssetType.STUDIES]).toBe(2)
    await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
    const requests = typedRequests()
    const filters = [{ key: 'accessManagement', values: ['controlled'] }]
    expect(requests).toContainEqual({ view: 'datasets', scope: { ownedByMe: true }, search: 'kidney', filters, page: { offset: 0, limit: 25 } })
    expect(requests).toContainEqual({ view: 'counts', scope: { ownedByMe: true }, search: 'kidney', filters })
    expect(requests.every(request => JSON.stringify(request.scope) === JSON.stringify({ ownedByMe: true }))).toBe(true)
  })

  it('lists the datasets of the owner with the fields of the Submissions columns', async () => {
    setTab(AssetType.DATASETS)
    answerByView({ datasets: loadFixture('datasets/1.4-submissions-datasets-tab.json') })

    const { result } = renderSubmissions()

    await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
    const [row] = (result.current.data?.items ?? []) as DatasetTerm[]
    expect(row).toEqual(expect.objectContaining({ datasetId: 101, deletable: true, createUserDisplayName: 'Dana Submitter' }))
    expect(row.study?.dataCustodianEmail).toEqual(['custodian@example.org'])
  })

  it('lists a controlled dataset that awaits DAC approval', async () => {
    setTab(AssetType.DATASETS)
    const pending = { datasetId: 102, datasetName: 'Pending Cohort', accessManagement: 'controlled', dacApproval: false, deletable: true }
    const counts = loadFixture('counts/4.3-submissions.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(async (request, options) =>
      request.view === 'counts'
        ? mockSearchTyped(counts)(request, options)
        : { found: true, response: { view: 'datasets', total: 1, page: { offset: 0, limit: 25 }, results: [pending] } })

    const { result } = renderSubmissions()

    await waitFor(() => expect(result.current.data?.items).toEqual([pending]))
    // The page asks for every owned dataset, with no filter that would leave out one awaiting approval.
    expect(typedRequests()).toContainEqual({ view: 'datasets', scope: { ownedByMe: true }, page: { offset: 0, limit: 25 } })
  })

  it('lists the studies of a Data Submitter who is their data custodian, as well as those they created', async () => {
    setTab(AssetType.STUDIES)
    answerByView({ studies: loadFixture('studies/q15-custodian.json') })

    const { result } = renderSubmissions()

    await waitFor(() => expect(result.current.data?.items).toHaveLength(2))
    const studies = result.current.data?.items as Array<Pick<StudyTerm, 'studyId'>>
    expect(studies.map(study => study.studyId)).toEqual([50, 51])
    expect(typedRequests().find(request => request.view === 'studies')?.scope).toEqual({ ownedByMe: true })
    expect(typedRequests().find(request => request.view === 'counts')?.scope).toEqual({ ownedByMe: true })
  })

  it('surfaces the server\'s refusal of the owned scope', async () => {
    setTab(AssetType.STUDIES)
    answerByView({ studies: loadFixture('studies/q15-researcher-custodian.json') })

    const { result } = renderSubmissions()

    await waitFor(() => expect(result.current.error).toBeTruthy())
    expect((result.current.error as Error).message).toBe('Not permitted: ownedByMe')
    // The grid query retries once whatever the test client sets.
    expect(typedRequests().filter(request => request.view === 'studies')).toHaveLength(2)
  })
})
