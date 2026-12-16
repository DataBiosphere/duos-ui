import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { useLibraryData, useLibraryMetadata } from 'src/hooks/useLibraryData'
import { DataSet } from 'src/libs/ajax/DataSet'
import { isTypedSearchEnabled } from 'src/libs/config'
import { AssetType, LibraryVersionNew } from 'src/types/library'
import { loadFixture, mockSearchTyped } from '../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn(), searchDatasetIndexV2: vi.fn() } }))
vi.mock('src/libs/config', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/config')>(),
  isTypedSearchEnabled: vi.fn(),
}))

const library: LibraryVersionNew = { key: 'duos', title: 'DUOS Data Library', featured: true, order: 0 }

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

const esResponse = { hits: { total: { value: 1 }, hits: [{ _source: { datasetId: 9 } }] }, aggregations: {} }

describe('useLibraryData with the typed search flag', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.1-library-datasets-tab.json')))
    vi.mocked(DataSet.searchDatasetIndexV2).mockResolvedValue(esResponse as never)
  })

  it('loads the Datasets tab through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.DATASETS, EMPTY_FILTERS, '', { page: 1, pageSize: 25 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data?.total).toBe(42))
    expect(DataSet.searchTyped).toHaveBeenCalledWith({
      view: 'datasets',
      scope: { library: null },
      page: { offset: 25, limit: 25 },
    })
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })

  it('answers a crossed number range with no rows, as Elasticsearch does, without a request', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const crossed = { ...EMPTY_FILTERS, participantCount: { min: 500, max: 10 } }

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.DATASETS, crossed, '', { page: 0, pageSize: 25 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess && !result.current.isPlaceholderData).toBe(true))
    expect(result.current.data).toEqual({ items: [], total: 0, aggregations: {} })
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it('keeps Elasticsearch when the flag is off', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(false)

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.DATASETS, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data?.total).toBe(1))
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it('loads the Studies tab through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('studies/6.1-library-studies-tab.json')))

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.STUDIES, EMPTY_FILTERS, '', { page: 0, pageSize: 12 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data?.total).toBe(18))
    expect(DataSet.searchTyped).toHaveBeenCalledWith({
      view: 'studies',
      scope: { library: null },
      page: { offset: 0, limit: 12 },
    })
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })

  it('answers a crossed number range on the Studies tab with no rows, without a request', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const crossed = { ...EMPTY_FILTERS, participantCount: { min: 500, max: 10 } }

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.STUDIES, crossed, '', { page: 0, pageSize: 12 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess && !result.current.isPlaceholderData).toBe(true))
    expect(result.current.data).toEqual({ items: [], total: 0, aggregations: {} })
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it('loads an asset tab through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('assets/1.1-models-tab.json')))

    const { result } = renderHook(
      () => useLibraryData(library, AssetType.MODELS, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data?.total).toBe(3))
    expect(result.current.data?.items).toEqual([expect.objectContaining({ modelId: 45, studyId: 7 })])
    expect(DataSet.searchTyped).toHaveBeenCalledWith({
      view: 'assets',
      assetType: 'models',
      scope: { library: null },
      page: { offset: 0, limit: 25 },
    })
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })
})

describe('useLibraryMetadata with the typed search flag', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads the five facets through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.2-facet-metadata.json')))

    const { result } = renderHook(() => useLibraryMetadata(library), { wrapper })

    await waitFor(() => expect(result.current.data?.dac).toEqual({ buckets: [{ key: 'Broad DAC', doc_count: 3000 }] }))
    expect(DataSet.searchDatasetIndexV2).not.toHaveBeenCalled()
  })
})
