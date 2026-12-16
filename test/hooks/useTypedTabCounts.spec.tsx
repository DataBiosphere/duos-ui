import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { ZERO_TAB_COUNTS } from 'src/components/data_library/typedCounts'
import { LIBRARY_TAB_COUNTS_QUERY_KEY, useTypedAssetOptions, useTypedSearchEnabled, useTypedTabCounts } from 'src/hooks/useLibraryTabCounts'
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

const renderCounts = (filters = EMPTY_FILTERS, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  renderHook(() => useTypedTabCounts(library, filters, ''), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })

describe('useTypedTabCounts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('counts/4.1-library-no-search.json')))
  })

  it('returns the typed totals when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)

    const { result } = renderCounts()

    await waitFor(() => expect(result.current.data?.[AssetType.STUDIES]).toBe(18))
    expect(result.current.data?.[AssetType.DATASETS]).toBe(42)
    expect(DataSet.searchTyped).toHaveBeenCalledWith({ view: 'counts', scope: { library: null } })
  })

  it('returns null without a request when the flag is off', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(false)

    const { result } = renderCounts()

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it('answers a crossed number range with zero totals, without a request', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)

    const { result } = renderCounts({ ...EMPTY_FILTERS, participantCount: { min: 500, max: 10 } })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(ZERO_TAB_COUNTS)
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })

  it('is refreshed by the invalidation of the counts of its library', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    const { result } = renderCounts(EMPTY_FILTERS, queryClient)
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    await queryClient.invalidateQueries({ queryKey: [LIBRARY_TAB_COUNTS_QUERY_KEY, library.key] })

    await waitFor(() => expect(DataSet.searchTyped).toHaveBeenCalledTimes(2))
  })
})

describe('useTypedAssetOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('assets/1.2-models-tab-options.json')))
  })

  it('asks again only when the request changes, not when an option of the tab is ticked', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { result, rerender } = renderHook(
      ({ filters }) => useTypedAssetOptions(library, AssetType.MODELS, filters, '', true),
      {
        initialProps: { filters: { ...EMPTY_FILTERS, modelLicense: ['MIT'] } },
        wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      },
    )
    await waitFor(() => expect(result.current.data?.modelLicense).toEqual(['MIT', 'Apache-2.0']))

    rerender({ filters: { ...EMPTY_FILTERS, modelLicense: ['MIT', 'Apache-2.0'] } })
    rerender({ filters: { ...EMPTY_FILTERS, modelLicense: ['MIT'], dataType: ['WGS'] } })

    await waitFor(() => expect(DataSet.searchTyped).toHaveBeenCalledTimes(2))
    expect(vi.mocked(DataSet.searchTyped).mock.calls.map(([request]) => request.filters)).toEqual([undefined, [{ key: 'dataType', values: ['WGS'] }]])
  })

  it('offers no options for a crossed number range, rather than the cached ones of the tab without it', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { result, rerender } = renderHook(
      ({ filters }) => useTypedAssetOptions(library, AssetType.MODELS, filters, '', true),
      {
        initialProps: { filters: EMPTY_FILTERS },
        wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      },
    )
    await waitFor(() => expect(result.current.data?.modelLicense).toEqual(['MIT', 'Apache-2.0']))

    rerender({ filters: { ...EMPTY_FILTERS, participantCount: { min: 10, max: 5 } } })

    await waitFor(() => expect(result.current.data).toEqual({}))
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
  })

  it('shows a new tab as loading rather than hold the options of the previous tab', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { result, rerender } = renderHook(
      ({ assetType }) => useTypedAssetOptions(library, assetType, EMPTY_FILTERS, '', true),
      {
        initialProps: { assetType: AssetType.MODELS },
        wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    vi.mocked(DataSet.searchTyped).mockReturnValue(new Promise(() => {}))

    rerender({ assetType: AssetType.WORKSPACES })

    await waitFor(() => expect(result.current.isLoading).toBe(true))
    expect(result.current.data).toBeUndefined()
  })

  it('asks nothing on a tab without facets', () => {
    renderHook(() => useTypedAssetOptions(library, AssetType.STUDIES, EMPTY_FILTERS, '', true), {
      wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>,
    })

    expect(DataSet.searchTyped).not.toHaveBeenCalled()
  })
})

describe('useTypedSearchEnabled', () => {
  it('keeps the flag off when config.json fails to load, so no tab waits on it', async () => {
    vi.mocked(isTypedSearchEnabled).mockRejectedValue(new Error('config.json failed'))
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    const { result } = renderHook(() => useTypedSearchEnabled(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    await waitFor(() => expect(result.current).toBe(false))
  })
})
