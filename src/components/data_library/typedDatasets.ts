/**
 * The Datasets tab and the filter metadata through the typed search (`POST /api/search`, the
 * `datasets` view), used when the typed search flag is on.
 */
import { toTypedFilters, toTypedScope, toTypedSort } from 'src/components/data_library/typedSearchMapping'
import { LibraryPage } from 'src/components/data_library/assets/definition'
import { DataSet } from 'src/libs/ajax/DataSet'
import { AggregationResult } from 'src/types/elastic'
import { FilterState, LibraryVersionNew, PaginationState, SortState } from 'src/types/library'
import { DatasetTerm } from 'src/types/model'
import {
  TypedSearchFacetRequest,
  TypedSearchFacetValue,
  TypedSearchRowsRequest,
  TypedSearchRowsResponse,
  TYPED_SEARCH_MAX_TEXT_LENGTH,
} from 'src/types/typedSearch'

/**
 * The five facets of the filter panel, under the aggregation names that the panel reads. The data
 * use modifiers need more than the default 10 values (`typed-search-datasets-registry.md`).
 */
const DATASET_FACETS: ReadonlyArray<TypedSearchFacetRequest & { aggregation: string }> = [
  { key: 'accessManagement', aggregation: 'access_management' },
  { key: 'dataUse', aggregation: 'data_use' },
  { key: 'dataUseModifiers', aggregation: 'data_use_modifiers', size: 50 },
  { key: 'dataType', aggregation: 'data_type' },
  { key: 'dac', aggregation: 'dac' },
]

export const buildTypedDatasetsRequest = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
  pagination: PaginationState,
  sort?: SortState,
): TypedSearchRowsRequest => {
  const typedFilters = toTypedFilters(filters)
  const typedSort = toTypedSort('datasets', sort)
  return {
    view: 'datasets',
    scope: toTypedScope(libraryConfig),
    ...(queryTerm.length > 0 && { search: queryTerm.slice(0, TYPED_SEARCH_MAX_TEXT_LENGTH) }),
    ...(typedFilters.length > 0 && { filters: typedFilters }),
    ...(typedSort && { sort: typedSort }),
    page: { offset: pagination.page * pagination.pageSize, limit: pagination.pageSize },
  }
}

/** The facet metadata: every facet of the library page, with no row and no filter. */
export const buildTypedFacetMetadataRequest = (libraryConfig: LibraryVersionNew): TypedSearchRowsRequest => ({
  view: 'datasets',
  scope: toTypedScope(libraryConfig),
  facets: DATASET_FACETS.map(({ key, size }) => (size === undefined ? { key } : { key, size })),
  page: { offset: 0, limit: 0 },
})

/** The facets in the shape of the Elasticsearch aggregations that the filter panel reads. */
export const facetsToAggregations = (
  facets: Record<string, TypedSearchFacetValue[]> = {},
): Record<string, AggregationResult> =>
  Object.fromEntries(DATASET_FACETS
    .filter(({ key }) => facets[key] !== undefined)
    .map(({ key, aggregation }) => [
      aggregation,
      { buckets: facets[key].map(({ value, count }) => ({ key: value, doc_count: count })) },
    ]))

/** One page of the view of `request`, which must have a scope without a target. */
export const searchTypedRows = async <TRow>(request: TypedSearchRowsRequest): Promise<TypedSearchRowsResponse<TRow>> => {
  const result = await DataSet.searchTyped<TRow>(request)
  // The library and owned scopes name no target, so the client never answers "not found" for them.
  if (!result.found || result.response.view !== request.view) {
    throw new Error(`The typed search returned no ${request.view} page`)
  }
  return result.response as TypedSearchRowsResponse<TRow>
}

const searchDatasets = (request: TypedSearchRowsRequest) => searchTypedRows<DatasetTerm>(request)

export const fetchTypedDatasetsPage = async (request: TypedSearchRowsRequest): Promise<LibraryPage> => {
  const response = await searchDatasets(request)
  return { items: response.results, total: response.total, aggregations: facetsToAggregations(response.facets) }
}

export const fetchTypedFacetMetadata = async (libraryConfig: LibraryVersionNew): Promise<Record<string, AggregationResult>> =>
  facetsToAggregations((await searchDatasets(buildTypedFacetMetadataRequest(libraryConfig))).facets)

const MAX_RETRY_DELAY_MS = 30000

/**
 * The wait before a retry, at most 30 seconds: the `Retry-After` of a 429 (`DataSet.searchTyped`
 * leaves it to the caller), otherwise the TanStack Query default.
 */
export const typedSearchRetryDelay = (failureCount: number, error: unknown): number => {
  const seconds = (error as { response?: { retryAfterSeconds?: number } } | null)?.response?.retryAfterSeconds
  return Math.min(seconds === undefined ? 1000 * 2 ** failureCount : seconds * 1000, MAX_RETRY_DELAY_MS)
}
