import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildTypedStudyGridRequest,
  buildTypedStudyHeaderRequest,
  buildTypedStudySelectionRequest,
  fetchTypedStudyGrid,
  fetchTypedStudyHeader,
  fetchTypedStudySelection,
  toTypedStudyDetailsPage,
} from 'src/components/study_details/typedStudyDetails'
import { DataSet } from 'src/libs/ajax/DataSet'
import { PaginationState, SortState } from 'src/types/library'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped, TypedSearchFixture } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

/** Answers each request with the fixture of its view. */
const byView = (fixtures: Record<string, TypedSearchFixture>) =>
  ((request: TypedSearchRequest, options?: { signal?: AbortSignal }) =>
    mockSearchTyped(fixtures[request.view])(request, options)) as typeof DataSet.searchTyped

/** The grid and the header together, as `useStudyDatasets` combines them. */
const fetchTypedStudyDetailsPage = async (studyId: string, pagination: PaginationState, sort?: SortState, signal?: AbortSignal) =>
  toTypedStudyDetailsPage(
    await fetchTypedStudyGrid(studyId, pagination, sort, signal),
    await fetchTypedStudyHeader(studyId, signal),
  )

const offsetOf = (request: TypedSearchRequest) => (request as { page: { offset: number } }).page.offset

const selectionPage = (total: number, offset: number, limit: number, ids: number[]) => ({
  found: true as const,
  response: {
    view: 'datasets' as const,
    total,
    page: { offset, limit },
    results: ids.map(datasetId => ({ datasetId, accessManagement: 'controlled', dacApproval: true, dacId: 3 })),
  },
})

beforeEach(() => vi.clearAllMocks())

describe('the study page requests', () => {
  it('builds the grid request of the study page example', () => {
    expect(buildTypedStudyGridRequest(7, { page: 0, pageSize: 25 }, { field: 'datasetName', order: 'asc' }))
      .toEqual(loadFixture('datasets/1.9-study-page-grid.json').request)
  })

  it('builds the header request of the study page example', () => {
    expect(buildTypedStudyHeaderRequest(42)).toEqual(loadFixture('studies/6.3-study-page-header.json').request)
  })

  it('builds the two selection requests of the study page example', () => {
    expect(buildTypedStudySelectionRequest(7, 0)).toEqual(loadFixture('datasets/1.10-study-page-selection.json').request)
    expect(buildTypedStudySelectionRequest(7, 10000)).toEqual(loadFixture('datasets/1.10-study-page-selection-page-2.json').request)
  })
})

describe('fetchTypedStudyDetailsPage', () => {
  it('returns the grid page with the header of the study and its participant total', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(byView({
      datasets: loadFixture('datasets/1.9-study-page-grid.json'),
      studies: loadFixture('studies/6.3-study-page-header.json'),
    }))
    const signal = new AbortController().signal

    const page = await fetchTypedStudyDetailsPage('7', { page: 0, pageSize: 25 }, { field: 'datasetName', order: 'asc' }, signal)

    expect(page.total).toBe(12)
    expect(page.items.map(item => item.datasetId)).toEqual([101])
    expect(page.study).toEqual({
      studyId: 42,
      studyName: 'Kidney Study',
      description: 'A study of kidney function.',
      dataTypes: ['WES'],
      piName: 'Example PI',
      phenotype: 'Chronic kidney disease',
      species: 'Human',
      dataCustodianEmail: ['custodian@example.org'],
    })
    expect(page.participantCount).toBe(9800)
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request.scope)).toEqual([{ studyId: 7 }, { studyId: 7 }])
    expect(vi.mocked(DataSet.searchTyped).mock.calls.every(([, options]) => options?.signal === signal)).toBe(true)
  })

  it('has no header for a study without datasets, so the page falls back to the study record', async () => {
    const header = loadFixture('studies/6.3-study-page-header-no-datasets.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(async (request, options) =>
      request.view === 'studies'
        ? mockSearchTyped(header)(request, options)
        : selectionPage(0, 0, 25, []))

    const page = await fetchTypedStudyDetailsPage('43', { page: 0, pageSize: 25 })

    expect(page).toEqual({ items: [], total: 0, study: undefined, participantCount: undefined })
    expect(page.participantCount).toBeUndefined()
  })

  it('names the study from the grid rows when the header is hidden, as for the creator of one dataset', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(byView({
      datasets: loadFixture('datasets/q6-study-page-grid-dataset-creator.json'),
      studies: loadFixture('studies/q6-study-page-dataset-creator.json'),
    }))

    const page = await fetchTypedStudyDetailsPage('42', { page: 0, pageSize: 25 })

    expect(page.items.map(item => item.datasetId)).toEqual([105])
    expect(page.study).toEqual({ studyId: 42, studyName: 'Kidney Study' })
    // The row has no participant count, so there is no total to show.
    expect(page.participantCount).toBeUndefined()
  })

  it('sums the participants of the grid rows without a header when the page holds the whole study', () => {
    const grid = { view: 'datasets' as const, total: 2, page: { offset: 0, limit: 25 }, results: [
      { datasetId: 1, participantCount: 10 },
      { datasetId: 2, participantCount: 15 },
    ] as never[] }

    expect(toTypedStudyDetailsPage(grid, null).participantCount).toBe(25)
    expect(toTypedStudyDetailsPage({ ...grid, total: 30 }, null).participantCount).toBeUndefined()
    // A row without a count makes the sum partial, so there is no total to show.
    const partial = { ...grid, results: [{ datasetId: 1, participantCount: 10 }, { datasetId: 2 }] as never[] }
    expect(toTypedStudyDetailsPage(partial, null).participantCount).toBeUndefined()
  })

  it('answers a study that the server does not find with an empty page', async () => {
    const notFound = loadFixture('studies/q13-study-that-does-not-exist.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(byView({ datasets: notFound, studies: notFound }))

    await expect(fetchTypedStudyDetailsPage('999', { page: 0, pageSize: 25 })).resolves.toEqual({
      items: [],
      total: 0,
      notFound: true,
    })
  })

  it('drops the header when the grid is not found, as a cached header can outlive the access of the user', () => {
    const header = { studyId: 42, studyName: 'Kidney Study', dataCustodianEmail: ['custodian@example.org'], totalParticipants: 9800 }

    expect(toTypedStudyDetailsPage(null, header)).toEqual({ items: [], total: 0, notFound: true })
  })

  it.each(['', 'abc', '0', '1.5', '0x10', '1e1', '+7', '007', ' 7 '])('sends no request for the study id %j', async (studyId) => {
    await expect(fetchTypedStudyDetailsPage(studyId, { page: 0, pageSize: 25 })).resolves.toEqual({ items: [], total: 0, notFound: true })
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })
})

describe('fetchTypedStudySelection', () => {
  it('reads every page of a study past the old 10,000 window', async () => {
    const ids = Array.from({ length: 12500 }, (_, index) => index + 1)
    vi.mocked(DataSet.searchTyped).mockImplementation(async (request) => {
      const offset = offsetOf(request)
      return selectionPage(12500, offset, 10000, ids.slice(offset, offset + 10000)) as never
    })

    const rows = await fetchTypedStudySelection('7')

    expect(rows).toHaveLength(12500)
    expect(rows.at(-1)?.datasetId).toBe(12500)
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => offsetOf(request))).toEqual([0, 10000])
  })

  it('continues after the rows read when a page is shorter than the one asked for', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(selectionPage(5, 0, 3, [1, 2, 3]) as never)
      .mockResolvedValueOnce(selectionPage(5, 3, 3, [4, 5]) as never)

    const rows = await fetchTypedStudySelection('7')

    expect(rows.map(row => row.datasetId)).toEqual([1, 2, 3, 4, 5])
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => offsetOf(request))).toEqual([0, 3])
  })

  it('returns no rows for a study without datasets', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValueOnce(selectionPage(0, 0, 10000, []) as never)

    await expect(fetchTypedStudySelection('7')).resolves.toEqual([])
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
  })

  it('fails at an empty page before the total, rather than loop or return part of the study', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(selectionPage(20000, 0, 10000, [1]) as never)
      .mockResolvedValueOnce(selectionPage(20000, 10000, 10000, []) as never)

    await expect(fetchTypedStudySelection('7')).rejects.toThrow('The datasets of the study stopped before their total')
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(2)
  })

  it('fails rather than return part of the study when a later page is not found', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(selectionPage(20000, 0, 10000, [1]) as never)
      .mockResolvedValueOnce({ found: false, message: 'Not found: studyId' })

    await expect(fetchTypedStudySelection('7')).rejects.toThrow('The study was not found while its datasets were read')
  })

  it('fails for a study that the server does not find, whose grid had datasets', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('studies/q13-study-that-does-not-exist.json')))

    await expect(fetchTypedStudySelection('999')).rejects.toThrow('The study was not found while its datasets were read')
  })

  it('fails when the total changes between pages, rather than return part of the study', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(selectionPage(20000, 0, 10000, Array.from({ length: 10000 }, (_, index) => index + 1)) as never)
      .mockResolvedValueOnce(selectionPage(10500, 10000, 10000, [10001]) as never)

    await expect(fetchTypedStudySelection('7')).rejects.toThrow('The datasets of the study changed while they were read')
  })

  it('fails when a dataset leaves and another joins between pages, so a row repeats under the same total', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(selectionPage(5, 0, 3, [1, 2, 3]) as never)
      .mockResolvedValueOnce(selectionPage(5, 3, 3, [3, 4]) as never)

    await expect(fetchTypedStudySelection('7')).rejects.toThrow('The datasets of the study changed while they were read')
  })
})
