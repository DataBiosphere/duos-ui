import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import {
  ASSET_FACET_KEYS,
  buildTypedAssetOptionsRequest,
  buildTypedAssetsRequest,
  fetchTypedAssetOptionValues,
  fetchTypedAssetsPage,
} from 'src/components/data_library/typedAssets'
import { DataSet } from 'src/libs/ajax/DataSet'
import { AssetType, LibraryVersionNew } from 'src/types/library'
import { TypedSearchFilter, TypedSearchRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

const fullLibrary: LibraryVersionNew = { key: 'duos', title: 'DUOS Data Library', featured: true, order: 0 }
const submissions: LibraryVersionNew = { ...fullLibrary, key: 'submissions', showAllControlled: true }

/** The filters in key order: the server reads them as a set. */
const withSortedFilters = (request: unknown) => {
  const { filters, ...rest } = request as TypedSearchRequest & { filters?: TypedSearchFilter[] }
  return filters ? { ...rest, filters: [...filters].sort((a, b) => a.key.localeCompare(b.key)) } : rest
}

beforeEach(() => vi.clearAllMocks())

describe('buildTypedAssetsRequest', () => {
  it('builds the request of the AI Models tab example', () => {
    const filters = { ...EMPTY_FILTERS, modelLicense: ['mit'], dataType: ['WGS'] }
    const request = buildTypedAssetsRequest(fullLibrary, AssetType.MODELS, filters, 'cardiac', { page: 0, pageSize: 25 }, { field: 'name', order: 'asc' })

    expect(withSortedFilters(request)).toEqual(withSortedFilters(loadFixture('assets/1.1-models-tab.json').request))
  })

  it('builds the request of the Submissions Presentations tab example', () => {
    const filters = { ...EMPTY_FILTERS, presentationFormat: ['Poster'] }

    expect(buildTypedAssetsRequest(submissions, AssetType.PRESENTATIONS, filters, '', { page: 0, pageSize: 25 }))
      .toEqual(loadFixture('assets/1.6-submissions-presentations-tab.json').request)
  })

  it('builds the request of a page after row 10,000, which the server pages', () => {
    expect(buildTypedAssetsRequest(fullLibrary, AssetType.BIOSPECIMENS, EMPTY_FILTERS, '', { page: 100, pageSize: 100 }))
      .toEqual(loadFixture('assets/1.8-page-after-row-10000.json').request)
  })

  it('sorts the Maintainer column by the name of the maintainer', () => {
    expect(buildTypedAssetsRequest(fullLibrary, AssetType.MODELS, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }, { field: 'maintainer', order: 'desc' }).sort)
      .toEqual({ key: 'maintainerName', order: 'desc' })
  })

  it('sends no sort for a column that has no sort key', () => {
    expect(buildTypedAssetsRequest(fullLibrary, AssetType.PUBLICATIONS, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }, { field: 'authorNames', order: 'asc' }).sort)
      .toBeUndefined()
  })
})

describe('buildTypedAssetOptionsRequest', () => {
  it('builds the option request of the Publications tab example', () => {
    const filters = { ...EMPTY_FILTERS, publicationPublishedDate: { after: '2020-01-01' } }

    expect(buildTypedAssetOptionsRequest(fullLibrary, AssetType.PUBLICATIONS, filters, ''))
      .toEqual(loadFixture('assets/publications-tab-options.json').request)
  })

  it('leaves out the filters on the facet keys of the tab and keeps every other filter', () => {
    const filters = { ...EMPTY_FILTERS, modelLicense: ['mit'], modelAccessManagement: ['open'], dataType: ['WGS'] }
    const request = buildTypedAssetOptionsRequest(fullLibrary, AssetType.MODELS, filters, 'cardiac') as TypedSearchRequest & { facets: Array<{ key: string }> }

    expect(request.filters).toEqual([{ key: 'dataType', values: ['WGS'] }])
    expect(request.search).toBe('cardiac')
    expect(request.facets.map(facet => facet.key)).toEqual(ASSET_FACET_KEYS[AssetType.MODELS])
    expect(request).toEqual(expect.objectContaining({ page: { offset: 0, limit: 0 } }))
  })
})

describe('fetchTypedAssetsPage', () => {
  it('returns the tab rows and the total', async () => {
    const fixture = loadFixture('assets/1.1-models-tab.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const page = await fetchTypedAssetsPage(AssetType.MODELS, fixture.request as TypedSearchRequest)

    expect(page.total).toBe(3)
    expect(page.items).toEqual([expect.objectContaining({ modelId: 45, license: 'MIT', maintainer: { name: 'Example Maintainer', email: 'maintainer@example.org' } })])
  })

  it('leaves to the server a study with two models that each match one of two row filters, and refilters nothing', async () => {
    // Q12: one study has an MIT PyTorch model and an Apache ONNX model; no single model matches both filters.
    const fixture = loadFixture('assets/q12-models-tab.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))
    const filters = { ...EMPTY_FILTERS, modelLicense: ['mit'], modelFormat: ['onnx'] }
    const request = buildTypedAssetsRequest(fullLibrary, AssetType.MODELS, filters, '', { page: 0, pageSize: 25 })

    const { page, ...withoutPage } = request as TypedSearchRequest & { page: unknown }
    expect(page).toEqual({ offset: 0, limit: 25 })
    expect(withSortedFilters(withoutPage)).toEqual(withSortedFilters(fixture.request))
    await expect(fetchTypedAssetsPage(AssetType.MODELS, request)).resolves.toEqual({ items: [], total: 0, aggregations: {} })
  })

  it('throws when the response is not an assets page', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.1-library-datasets-tab.json')))

    await expect(fetchTypedAssetsPage(AssetType.MODELS, buildTypedAssetsRequest(fullLibrary, AssetType.MODELS, EMPTY_FILTERS, '', { page: 0, pageSize: 25 })))
      .rejects.toThrow('The typed search returned no assets page')
  })
})

describe('fetchTypedAssetOptionValues', () => {
  it('returns the values of each facet of the tab', async () => {
    const fixture = loadFixture('assets/1.2-models-tab-options.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const values = await fetchTypedAssetOptionValues(fixture.request as TypedSearchRequest)

    expect(values.modelLicense).toEqual(['MIT', 'Apache-2.0'])
    expect(values.modelCloud).toEqual(['GCP', 'AWS'])
  })
})
