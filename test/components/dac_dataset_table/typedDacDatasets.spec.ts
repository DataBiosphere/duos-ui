import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildTypedDacDatasetsRequest,
  fetchTypedDacDatasets,
  fetchTypedDacDataUse,
  TYPED_SEARCH_MAX_PAGE_LIMIT,
} from 'src/components/dac_dataset_table/typedDacDatasets'
import { DataSet } from 'src/libs/ajax/DataSet'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { adapterError, asWholeResult, type ConsentErrorBody, loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

const page = (total: number, offset: number, ids: number[], limit = TYPED_SEARCH_MAX_PAGE_LIMIT) => ({
  found: true as const,
  response: {
    view: 'datasets' as const,
    total,
    page: { offset, limit },
    results: ids.map(datasetId => ({ datasetId })),
  },
})

const offsetOf = (request: TypedSearchRequest) => (request as { page: { offset: number } }).page.offset

describe('buildTypedDacDatasetsRequest', () => {
  it('builds the request of the DAC Datasets example', () => {
    expect(buildTypedDacDatasetsRequest([3, 8], 'dacTable'))
      .toEqual(loadFixture('datasets/1.5-dac-datasets.json').request)
  })

  it('builds the request of the Manage DAC example', () => {
    expect(buildTypedDacDatasetsRequest([3], 'dataUse'))
      .toEqual(loadFixture('datasets/1.6-manage-dac.json').request)
  })

  it('sends each DAC once', () => {
    const request = buildTypedDacDatasetsRequest([3, 8, 3], 'dacTable')

    expect(request.scope).toEqual({ dacIds: [3, 8] })
  })
})

describe('fetchTypedDacDatasets', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the rows of the DAC Datasets example', async () => {
    const fixture = asWholeResult(loadFixture('datasets/1.5-dac-datasets.json'))
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const rows = await fetchTypedDacDatasets([3, 8])

    expect(rows.map(row => row.datasetIdentifier)).toContain('DUOS-000101')
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
  })

  it('reads every page of a result past one page of 10,000', async () => {
    const ids = Array.from({ length: 12500 }, (_, index) => index + 1)
    vi.mocked(DataSet.searchTyped).mockImplementation(async (request) => {
      const offset = offsetOf(request)
      return page(12500, offset, ids.slice(offset, offset + TYPED_SEARCH_MAX_PAGE_LIMIT)) as never
    })
    const controller = new AbortController()

    const rows = await fetchTypedDacDatasets([3], controller.signal)

    expect(rows).toHaveLength(12500)
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => offsetOf(request))).toEqual([0, TYPED_SEARCH_MAX_PAGE_LIMIT])
    expect(vi.mocked(DataSet.searchTyped).mock.calls.every(([, options]) => options?.signal === controller.signal)).toBe(true)
  })

  it('continues after the rows read when a page is shorter than the one asked for', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(page(7, 0, [1, 2, 3, 4, 5]) as never)
      .mockResolvedValueOnce(page(7, 5, [6, 7]) as never)

    const rows = await fetchTypedDacDatasets([3])

    expect(rows.map(row => row.datasetId)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => offsetOf(request))).toEqual([0, 5])
  })

  it('returns no rows for DACs without datasets', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValueOnce(page(0, 0, []) as never)

    await expect(fetchTypedDacDatasets([3])).resolves.toEqual([])
  })

  it('fails at an empty page before the total, rather than pass part of the list for all of it', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(page(20000, 0, [1]) as never)
      .mockResolvedValueOnce(page(20000, 1, []) as never)

    await expect(fetchTypedDacDatasets([3])).rejects.toThrow('The datasets of the DACs stopped before their total')
  })

  it('fails when a DAC is not found after the first page', async () => {
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(page(20000, 0, [1]) as never)
      .mockResolvedValueOnce({ found: false, message: 'Not found: dacIds' })

    await expect(fetchTypedDacDatasets([3])).rejects.toThrow('A DAC was not found while its datasets were read')
  })

  it('skips a DAC that the server does not find and reads the rest together, a member-only DAC included', async () => {
    const chairDacId = 3
    const memberDacId = 8
    const staleDacId = 999
    const memberRefusal = loadFixture('datasets/errors/dac-table-for-a-member.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(async (request) => {
      const { dacIds } = request.scope as { dacIds: number[] }
      if (dacIds.includes(staleDacId)) return { found: false, message: 'Not found: dacIds' }
      if (request.projection === 'dacTable' && !dacIds.includes(chairDacId)) {
        throw adapterError(400, memberRefusal.body as ConsentErrorBody)
      }
      if (request.projection === 'dataUse') return page(1, 0, []) as never
      return page(2, 0, dacIds.map(dacId => dacId * 10)) as never
    })

    const rows = await fetchTypedDacDatasets([chairDacId, memberDacId, staleDacId])

    expect(rows.map(row => row.datasetId)).toEqual([30, 80])
    const requests = vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request)
    expect(requests.at(-1)?.scope).toEqual({ dacIds: [chairDacId, memberDacId] })
    expect(requests.filter(request => request.projection === 'dataUse').map(request => request.page))
      .toEqual([{ offset: 0, limit: 0 }, { offset: 0, limit: 0 }, { offset: 0, limit: 0 }])
  })

  it('returns no rows when the server finds none of the DACs', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValue({ found: false, message: 'Not found: dacIds' })

    await expect(fetchTypedDacDatasets([998, 999])).resolves.toEqual([])
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(3)
  })

  it('returns no rows for a single DAC that the server does not find', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/q13-dac-that-does-not-exist.json')))

    await expect(fetchTypedDacDatasets([999])).resolves.toEqual([])
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
  })

  it('throws when the response is not a datasets page', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('counts/4.1-library-no-search.json')))

    await expect(fetchTypedDacDatasets([3])).rejects.toThrow('The typed search returned no datasets page')
  })
})

describe('fetchTypedDacDataUse', () => {
  it('returns no data use for a DAC that the server does not find', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/q13-dac-that-does-not-exist.json')))

    await expect(fetchTypedDacDataUse(999)).resolves.toEqual(new Map())
  })

  it('maps each dataset of the DAC to its data use', async () => {
    const fixture = asWholeResult(loadFixture('datasets/1.6-manage-dac.json'))
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const dataUseById = await fetchTypedDacDataUse(3)

    expect(dataUseById.get(101)?.primary?.map(term => term.code)).toEqual(['HMB'])
    expect(dataUseById.get(101)?.secondary?.map(term => term.code)).toEqual(['NPU'])
  })
})
