/**
 * The tab totals through the typed search (`POST /api/search`, the `counts` view), used when the
 * typed search flag is on. Each total equals the `total` of its tab's view with the same scope,
 * search and filters (`typed-search-counts.md`, section 2).
 */
import { toTypedFilters, toTypedScope } from 'src/components/data_library/typedSearchMapping'
import { DataSet } from 'src/libs/ajax/DataSet'
import type { TabCounts } from 'src/hooks/libraryCounts'
import { AssetType, FilterState, LibraryVersionNew } from 'src/types/library'
import { TypedSearchRequest, TYPED_SEARCH_MAX_TEXT_LENGTH } from 'src/types/typedSearch'

export const buildTypedCountsRequest = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
): TypedSearchRequest => {
  const typedFilters = toTypedFilters(filters)
  return {
    view: 'counts',
    scope: toTypedScope(libraryConfig),
    ...(queryTerm.length > 0 && { search: queryTerm.slice(0, TYPED_SEARCH_MAX_TEXT_LENGTH) }),
    ...(typedFilters.length > 0 && { filters: typedFilters }),
  }
}

/** Every tab at zero: the answer to filters that match nothing. */
export const ZERO_TAB_COUNTS: TabCounts = Object.fromEntries(Object.values(AssetType).map(tab => [tab, 0]))

export const fetchTypedTabCounts = async (request: TypedSearchRequest): Promise<TabCounts> => {
  const result = await DataSet.searchTyped(request)
  // The library and owned scopes name no target, so the client never answers "not found" for them.
  if (!result.found || result.response.view !== 'counts') {
    throw new Error('The typed search returned no counts')
  }
  return result.response.totals
}
