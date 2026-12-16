import { useQuery } from '@tanstack/react-query'
import { DataSet } from 'src/libs/ajax/DataSet'
import { ElasticsearchQuery, ElasticsearchResponse, QueryClause } from 'src/types/elastic'
import { AssetType, FilterKey, FilterState, LibraryVersionNew } from 'src/types/library'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { ALL_SEARCH_FIELDS } from 'src/components/data_library/assets'
import { buildCommonQueryClauses } from 'src/hooks/useLibraryData'
import { buildCountAggregations, TabCounts } from 'src/hooks/libraryCounts'
import { isTypedSearchEnabled } from 'src/libs/config'
import { buildTypedCountsRequest, fetchTypedTabCounts, ZERO_TAB_COUNTS } from 'src/components/data_library/typedCounts'
import { hasCrossedNumberRange } from 'src/components/data_library/typedSearchMapping'
import { typedSearchRetryDelay } from 'src/components/data_library/typedDatasets'
import { ASSET_FACET_KEYS, buildTypedAssetOptionsRequest, fetchTypedAssetOptionValues } from 'src/components/data_library/typedAssets'

export const LIBRARY_TAB_COUNTS_QUERY_KEY = 'library-tab-counts'

/**
 * Build the standalone `size: 0` Elasticsearch query that yields the counts for
 * every tab at once. This query is independent of the active tab, pagination and
 * sort, so its result is fetched once per (library, filters, search term) and
 * shared across all tabs — the data grids never carry the count aggregations.
 */
const buildTabCountsQuery = (
  queryChunks: QueryClause[],
  filterQuery: QueryClause[],
  showAllControlled?: boolean,
): ElasticsearchQuery => ({
  size: 0,
  query: {
    bool: {
      must: queryChunks,
      ...(filterQuery.length > 0 && { filter: filterQuery }),
    },
  },
  aggs: buildCountAggregations(showAllControlled),
})

/**
 * Fetch the shared counts response for every Data Library tab in one request.
 *
 * The query uses the base clauses required to render each tab (study-exists
 * check, branded-library filter, search term over the union of every asset's
 * fields) plus every active filter, regardless of which tab it was set on, so
 * the counts reflect the combined filter rules and behave like facets.
 *
 * The query does not depend on the active tab, pagination or sort, so the result
 * is cached and reused as the user pages, sorts, and switches tabs.
 *
 * The raw response is returned rather than precomputed counts: the caller
 * (`useLibraryPageState`) derives both the badge counts and the study-asset
 * grids from it with the *current* filters, so the two can never disagree —
 * even while a refetch is in flight and this hook is serving the previous
 * response as placeholder data.
 */
const tabCountsQueryOptions = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
) => ({
  queryKey: [
    LIBRARY_TAB_COUNTS_QUERY_KEY,
    libraryConfig.key,
    filters,
    queryTerm,
  ],
  queryFn: async (): Promise<ElasticsearchResponse> => {
    const { queryChunks, filterQuery } = buildCommonQueryClauses(
      libraryConfig,
      filters,
      queryTerm,
      ALL_SEARCH_FIELDS,
    )
    const query = buildTabCountsQuery(queryChunks, filterQuery, libraryConfig.showAllControlled)
    return DataSet.searchDatasetIndexV2(query)
  },
  staleTime: 5 * 60 * 1000, // 5 minutes
  retry: 1,
  // Keep the previous counts visible while a new query loads to avoid flicker.
  placeholderData: (previousData?: ElasticsearchResponse) => previousData,
})

export const useLibraryTabCounts = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
  enabled = true,
) => useQuery({ ...tabCountsQueryOptions(libraryConfig, filters, queryTerm), enabled })

/**
 * The tab totals of the typed search, or `null` when the flag is off and the badges come from the
 * Elasticsearch counts response. The key starts like the Elasticsearch one, so invalidating the
 * counts of a library refreshes both.
 */
export const useTypedTabCounts = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
) => useQuery({
  queryKey: [LIBRARY_TAB_COUNTS_QUERY_KEY, libraryConfig.key, 'typed', filters, queryTerm],
  queryFn: async (): Promise<TabCounts | null> => {
    if (!await isTypedSearchEnabled()) {
      return null
    }
    // The server refuses a crossed range, which the grids answer with no rows.
    if (hasCrossedNumberRange(filters)) {
      return ZERO_TAB_COUNTS
    }
    return fetchTypedTabCounts(buildTypedCountsRequest(libraryConfig, filters, queryTerm))
  },
  staleTime: 5 * 60 * 1000,
  retry: 1,
  retryDelay: typedSearchRetryDelay,
  placeholderData: (previousData?: TabCounts | null) => previousData,
})

/** The typed search flag, or undefined until config.json is read; a config that fails to load keeps it off. */
export const useTypedSearchEnabled = (): boolean | undefined => useQuery({
  queryKey: ['typed-search-enabled'],
  queryFn: () => isTypedSearchEnabled().catch(() => false),
  staleTime: Infinity,
}).data

export const TYPED_ASSET_OPTIONS_QUERY_KEY = 'library-typed-asset-options'

/** The option values of an asset tab from the typed search, when the flag is on (see `typedAssets`). */
export const useTypedAssetOptions = (
  libraryConfig: LibraryVersionNew,
  assetType: AssetType,
  filters: FilterState,
  queryTerm: string,
  enabled: boolean,
) => {
  const isAssetTab = assetType in ASSET_FACET_KEYS
  // Keyed on the request, which leaves out the tab's own facet filters, so ticking an option asks nothing new.
  const request = isAssetTab
    ? buildTypedAssetOptionsRequest(libraryConfig, assetType as keyof typeof ASSET_FACET_KEYS, filters, queryTerm)
    : undefined
  // The request leaves out a crossed range, so the key carries it.
  const crossed = hasCrossedNumberRange(filters)
  return useQuery({
    queryKey: [TYPED_ASSET_OPTIONS_QUERY_KEY, libraryConfig.key, request, crossed],
    // The server refuses a crossed range, which the grids answer with no rows, so there is nothing to offer.
    queryFn: async (): Promise<Partial<Record<FilterKey, string[]>>> => crossed ? {} : fetchTypedAssetOptionValues(request as TypedSearchRequest),
    enabled: enabled && isAssetTab,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    retryDelay: typedSearchRetryDelay,
    // Only within a tab: another tab's options name other filters, so a new tab shows as loading instead.
    placeholderData: (previousData, previousQuery) =>
      (previousQuery?.queryKey[2] as TypedSearchRequest | undefined)?.assetType === request?.assetType ? previousData : undefined,
  })
}

export const LIBRARY_OPTION_CORPUS_QUERY_KEY = 'library-option-corpus'

/**
 * The corpus a tab's options come from, scoped by every filter but its own.
 * Leaner than the counts query because options only read `study.assets.*` and
 * never the badge aggregations. Disabled when the counts response already is it.
 */
export const useOptionCorpus = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
  enabled: boolean,
) => useQuery({
  queryKey: [LIBRARY_OPTION_CORPUS_QUERY_KEY, libraryConfig.key, filters, queryTerm],
  queryFn: async (): Promise<ElasticsearchResponse> => {
    const { queryChunks, filterQuery } = buildCommonQueryClauses(
      libraryConfig,
      filters,
      queryTerm,
      ALL_SEARCH_FIELDS,
    )
    return DataSet.searchDatasetIndexV2({
      size: 0,
      query: {
        bool: {
          must: queryChunks,
          ...(filterQuery.length > 0 && { filter: filterQuery }),
        },
      },
      aggs: {
        studies: {
          terms: { field: 'study.studyId', size: 10000 },
          aggs: {
            study_details: {
              top_hits: { size: 1, _source: ['study.studyId', 'study.assets.*'] },
            },
          },
        },
      },
    })
  },
  enabled,
  staleTime: 5 * 60 * 1000,
  retry: 1,
  placeholderData: (previousData?: ElasticsearchResponse) => previousData,
})
