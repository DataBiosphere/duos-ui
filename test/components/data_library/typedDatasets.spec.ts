import { describe, expect, it, vi } from 'vitest'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import {
  buildTypedDatasetsRequest,
  buildTypedFacetMetadataRequest,
  facetsToAggregations,
  fetchTypedDatasetsPage,
  fetchTypedFacetMetadata,
  typedSearchRetryDelay,
} from 'src/components/data_library/typedDatasets'
import { DataSet } from 'src/libs/ajax/DataSet'
import { getBrandedLibrary } from 'src/libs/libraryVersions'
import { LibraryVersionNew } from 'src/types/library'
import { loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

const fullLibrary: LibraryVersionNew = { key: 'duos', title: 'DUOS Data Library', featured: true, order: 0 }

describe('buildTypedDatasetsRequest', () => {
  it('pages by offset and limit', () => {
    const request = buildTypedDatasetsRequest(fullLibrary, EMPTY_FILTERS, '', { page: 2, pageSize: 25 })

    expect(request).toEqual({ view: 'datasets', scope: { library: null }, page: { offset: 50, limit: 25 } })
  })

  it('sends the search, the filters and the sort', () => {
    const filters = { ...EMPTY_FILTERS, dataType: ['WGS'], participantCount: { min: 100 } }
    const request = buildTypedDatasetsRequest(fullLibrary, filters, 'sequencing', { page: 0, pageSize: 25 }, { field: 'datasetName', order: 'asc' })

    expect(request).toEqual({
      view: 'datasets',
      scope: { library: null },
      search: 'sequencing',
      filters: [{ key: 'dataType', values: ['WGS'] }, { key: 'participantCount', gte: 100 }],
      sort: { key: 'datasetName', order: 'asc' },
      page: { offset: 0, limit: 25 },
    })
  })

  it('cuts the search to the longest text that the server accepts', () => {
    const request = buildTypedDatasetsRequest(fullLibrary, EMPTY_FILTERS, 'a'.repeat(1001), { page: 0, pageSize: 25 })

    expect(request.search).toBe('a'.repeat(1000))
  })

  it('is the branded library request of the contract', () => {
    const nhgri = { ...fullLibrary, key: 'nhgri', query: getBrandedLibrary(undefined, undefined, 'nhgri').query }

    expect(buildTypedDatasetsRequest(nhgri, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }))
      .toEqual(loadFixture('datasets/1.3-branded-library.json').request)
  })

  it('is the Submissions request of the contract', () => {
    const submissions = { ...fullLibrary, key: 'submissions-7', query: {}, showAllControlled: true }

    expect(buildTypedDatasetsRequest(submissions, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }, { field: 'datasetName', order: 'asc' }))
      .toEqual(loadFixture('datasets/1.4-submissions-datasets-tab.json').request)
  })
})

describe('buildTypedFacetMetadataRequest', () => {
  it('is the facet metadata request of the contract', () => {
    expect(buildTypedFacetMetadataRequest(fullLibrary)).toEqual(loadFixture('datasets/1.2-facet-metadata.json').request)
  })
})

describe('facetsToAggregations', () => {
  it('names each facet as the filter panel reads it', () => {
    const aggregations = facetsToAggregations({
      dac: [{ value: 'Broad DAC', count: 30 }],
      dataUseModifiers: [{ value: 'NPU', count: 8 }],
    })

    expect(aggregations).toEqual({
      dac: { buckets: [{ key: 'Broad DAC', doc_count: 30 }] },
      data_use_modifiers: { buckets: [{ key: 'NPU', doc_count: 8 }] },
    })
  })

  it('gives no aggregation without facets', () => {
    expect(facetsToAggregations(undefined)).toEqual({})
  })
})

describe('fetchTypedDatasetsPage', () => {
  it('returns the rows and the total of the page', async () => {
    const fixture = loadFixture('datasets/1.1-library-datasets-tab.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const page = await fetchTypedDatasetsPage(buildTypedDatasetsRequest(fullLibrary, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }))

    expect(page.total).toBe(42)
    expect(page.items[0]).toMatchObject({ datasetId: 101, study: { studyId: 7 }, dac: { dacName: 'Broad DAC' } })
  })

  it('returns an empty page', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValue({
      found: true,
      response: { view: 'datasets', total: 0, page: { offset: 0, limit: 25 }, results: [] },
    })

    const page = await fetchTypedDatasetsPage(buildTypedDatasetsRequest(fullLibrary, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }))

    expect(page).toEqual({ items: [], total: 0, aggregations: {} })
  })

  it('fails when the search finds no page', async () => {
    vi.mocked(DataSet.searchTyped).mockResolvedValue({ found: false, message: 'Not found: library' })

    await expect(fetchTypedDatasetsPage(buildTypedDatasetsRequest(fullLibrary, EMPTY_FILTERS, '', { page: 0, pageSize: 25 })))
      .rejects.toThrow('The typed search returned no datasets page')
  })
})

describe('fetchTypedFacetMetadata', () => {
  it('returns the five facets as aggregations', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.2-facet-metadata.json')))

    const metadata = await fetchTypedFacetMetadata(fullLibrary)

    expect(Object.keys(metadata).sort()).toEqual(['access_management', 'dac', 'data_type', 'data_use', 'data_use_modifiers'])
    expect(metadata.data_type).toEqual({ buckets: [{ key: 'WGS', doc_count: 1500 }, { key: 'RNA-seq', doc_count: 600 }] })
  })
})

describe('typedSearchRetryDelay', () => {
  it('waits for the Retry-After of a 429', () => {
    expect(typedSearchRetryDelay(0, { response: { status: 429, retryAfterSeconds: 7 } })).toBe(7000)
  })

  it('waits at most 30 seconds for a long Retry-After', () => {
    expect(typedSearchRetryDelay(0, { response: { status: 429, retryAfterSeconds: 3600 } })).toBe(30000)
  })

  it('backs off as TanStack Query does without a Retry-After', () => {
    expect(typedSearchRetryDelay(0, new Error('boom'))).toBe(1000)
    expect(typedSearchRetryDelay(2, { response: { status: 500 } })).toBe(4000)
    expect(typedSearchRetryDelay(10, null)).toBe(30000)
  })
})
