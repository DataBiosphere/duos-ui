/**
 * The asset tabs through the typed search (`POST /api/search`, the `assets` view), used when the
 * typed search flag is on: each tab's rows, sorted and paged by the server, and its option lists
 * (`typed-search-assets-registry.md` and `typed-search-examples-assets.md` in consent).
 */
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { LibraryPage } from 'src/components/data_library/assets/definition'
import { fromTypedAssetRow, TypedAssetRow } from 'src/components/data_library/typedAssetRows'
import { toTypedFilters, toTypedScope, toTypedSort } from 'src/components/data_library/typedSearchMapping'
import { DataSet } from 'src/libs/ajax/DataSet'
import { AssetType, FilterKey, FilterState, LibraryVersionNew, PaginationState, SortState } from 'src/types/library'
import { TypedSearchRequest, TypedSearchRowsResponse, TYPED_SEARCH_MAX_TEXT_LENGTH } from 'src/types/typedSearch'

type StudyAssetType = Exclude<AssetType, AssetType.STUDIES | AssetType.DATASETS>

/** The keys whose options come from each tab's rows: its facet keys (registry section 5). */
export const ASSET_FACET_KEYS: Record<StudyAssetType, FilterKey[]> = {
  [AssetType.MODELS]: ['modelAccessManagement', 'modelDataUse', 'modelDataUseModifiers', 'modelFormat', 'modelLicense', 'modelCloud', 'modelTags'],
  [AssetType.WORKSPACES]: ['workspaceAccessManagement', 'workspaceDataUse', 'workspaceDataUseModifiers', 'workspaceTools', 'workspacePlatform', 'workspaceCloud'],
  [AssetType.PRESENTATIONS]: ['presentationEvent', 'presentationFormat', 'presentationAccess'],
  [AssetType.PUBLICATIONS]: ['publicationJournal', 'publicationAccess'],
  [AssetType.INTELLECTUAL_PROPERTY]: ['ipType', 'ipStatus'],
  [AssetType.FUNDING_RESOURCES]: ['fundingFunderName'],
  [AssetType.CLINICAL_TRIALS]: ['clinicalTrialRegistry'],
  [AssetType.BIOSPECIMENS]: ['biospecimenDataUse'],
}

/** Every value of a facet: the limit of the contract (section 6). */
const FACET_SIZE = 10000

const searchText = (queryTerm: string) => (queryTerm.length > 0 ? { search: queryTerm.slice(0, TYPED_SEARCH_MAX_TEXT_LENGTH) } : {})

export const buildTypedAssetsRequest = (
  libraryConfig: LibraryVersionNew,
  assetType: StudyAssetType,
  filters: FilterState,
  queryTerm: string,
  pagination: PaginationState,
  sort?: SortState,
): TypedSearchRequest => {
  const typedFilters = toTypedFilters(filters)
  const typedSort = toTypedSort(assetType, sort)
  return {
    view: 'assets',
    assetType,
    scope: toTypedScope(libraryConfig),
    ...searchText(queryTerm),
    ...(typedFilters.length > 0 && { filters: typedFilters }),
    ...(typedSort && { sort: typedSort }),
    page: { offset: pagination.page * pagination.pageSize, limit: pagination.pageSize },
  }
}

/**
 * The option lists of a tab: every facet of the tab, without the filters on its own facet keys, so
 * a selected value does not hide its siblings, and with every other filter (registry section 5).
 */
export const buildTypedAssetOptionsRequest = (
  libraryConfig: LibraryVersionNew,
  assetType: StudyAssetType,
  filters: FilterState,
  queryTerm: string,
): TypedSearchRequest => {
  const facetKeys = ASSET_FACET_KEYS[assetType]
  const cleared = facetKeys.reduce<FilterState>((next, key) => ({ ...next, [key]: EMPTY_FILTERS[key] }), filters)
  const typedFilters = toTypedFilters(cleared)
  return {
    view: 'assets',
    assetType,
    scope: toTypedScope(libraryConfig),
    ...searchText(queryTerm),
    ...(typedFilters.length > 0 && { filters: typedFilters }),
    facets: facetKeys.map(key => ({ key, size: FACET_SIZE })),
    page: { offset: 0, limit: 0 },
  }
}

const searchAssets = async (request: TypedSearchRequest): Promise<TypedSearchRowsResponse<TypedAssetRow>> => {
  const result = await DataSet.searchTyped<TypedAssetRow>(request)
  // The library and owned scopes name no target, so the client never answers "not found" for them.
  if (!result.found || result.response.view !== 'assets') {
    throw new Error('The typed search returned no assets page')
  }
  return result.response as TypedSearchRowsResponse<TypedAssetRow>
}

export const fetchTypedAssetsPage = async (assetType: StudyAssetType, request: TypedSearchRequest): Promise<LibraryPage> => {
  const response = await searchAssets(request)
  return { items: response.results.map(row => fromTypedAssetRow(assetType, row)), total: response.total, aggregations: {} }
}

/** The values of each facet of the tab, for the panel to word as options. */
export const fetchTypedAssetOptionValues = async (request: TypedSearchRequest): Promise<Partial<Record<FilterKey, string[]>>> => {
  const response = await searchAssets(request)
  return Object.fromEntries(Object.entries(response.facets ?? {}).map(([key, buckets]) => [key, buckets.map(bucket => bucket.value)]))
}
