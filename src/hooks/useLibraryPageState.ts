import { useCallback, useMemo } from 'react'
import { GridColDef } from '@mui/x-data-grid'
import { useLibraryData, useLibraryMetadata } from 'src/hooks/useLibraryData'
import { useLibraryTabCounts, useOptionCorpus, useTypedAssetOptions, useTypedSearchEnabled, useTypedTabCounts } from 'src/hooks/useLibraryTabCounts'
import { ASSET_FACET_KEYS } from 'src/components/data_library/typedAssets'
import { useLibraryUrlState } from 'src/hooks/useLibraryUrlState'
import { computeTabCounts, STUDY_ASSET_TABS } from 'src/hooks/libraryCounts'
import { ActiveFilterChip, AssetType, AvailableFilters, FilterKey, FilterOption, FilterState, LibraryVersionNew, PaginationState, SortOrder } from 'src/types/library'
import { assetRegistry } from 'src/components/data_library/assets'
import { mergeGridColumns } from 'src/components/data_library/LibraryDataGrid'
import {
  EMPTY_FILTERS,
  getExternalActiveFilters,
  getFilterSectionsForAsset,
  removeFilterValue,
} from 'src/components/data_library/filterRegistry'
import { AggregationResult } from 'src/types/elastic'
import { BioSpecimenType, PostMortemIntervalUnit } from 'src/types/model'
import {
  clinicalTrialInterventionSelectOptions,
  clinicalTrialPhaseSelectOptions,
  clinicalTrialStatusSelectOptions,
} from 'src/utils/ClinicalTrialEnumUtils'
import { SecondaryDataUseTerms } from 'src/components/forms/SecondaryDataUseTerms'
import { getFormattedName } from 'src/components/forms/SelectOptionInterface'

// Filters whose options are read off the corpus rather than a static enum.
const CORPUS_DERIVED_OPTION_KEYS: Partial<Record<AssetType, FilterKey[]>> = ASSET_FACET_KEYS

/**
 * Panel wording for the secondary data use codes, keyed by the code the index stores.
 *
 * `SecondaryDataUseTerms` carries the vocabulary the dataset-submission and
 * consent-group forms are worded from, and `getFormattedName` supplies the app's
 * existing `Name (ABBR)` format — the abbreviation is what ties a checkbox to the
 * grid's data use chip, which shows codes only (`HMB-GSO-PUB`).
 *
 * That class covers only the eight restrictions those forms collect, so the codes
 * below fill in the rest of the secondary vocabulary the corpus can hold: the
 * modifiers `consentTranslations` translates for the dataset views, plus the
 * population and non-commercial codes neither source carries. Without them a
 * real, selectable checkbox would read as a bare abbreviation.
 *
 * `OTHER` is spelled out rather than taken from `SecondaryDataUseTerms.OTH`: the form's
 * key does not match what the index stores, and `OTH2` is a label this app synthesizes
 * at render time to tell a secondary other apart from a primary one (see
 * `processDataUseCodes`).
 */
const DATA_USE_MODIFIER_LABELS: Record<string, string> = {
  ...Object.fromEntries(
    SecondaryDataUseTerms.VALUES
      .filter(term => term.key !== SecondaryDataUseTerms.OTH.key)
      .map(term => [term.key, getFormattedName(term)]),
  ),
  'OTHER': 'Other Secondary Restriction (OTH2)',
  'NCTRL': 'No Control Set Use (NCTRL)',
  'NAGR': 'No Aggregate-Level Data Use (NAGR)',
  'NCU': 'Non-Commercial Use Only (NCU)',
  'RS-G': 'Gender-Specific Research (RS-G)',
  'RS-PD': 'Pediatric Research Only (RS-PD)',
  'POP-M': 'Male-Specific Research (POP-M)',
  'POP-F': 'Female-Specific Research (POP-F)',
  'POP-PD': 'Pediatric Research Only (POP-PD)',
  'POP': 'Population Variation Studies (POP)',
}

/**
 * A geographic restriction is the one modifier whose code is not fixed: dbGaP appends
 * the permitted region to it (`GS-US`), so the exact code cannot be enumerated above.
 * Match the family by prefix and keep the region visible — the alternative is the bare
 * code, and the region is the whole substance of the restriction.
 */
const dataUseModifierLabel = (code: string): string =>
  (Object.hasOwn(DATA_USE_MODIFIER_LABELS, code) ? DATA_USE_MODIFIER_LABELS[code] : undefined)
  ?? (code.startsWith('GS-') ? `Geographic Restriction (${code})` : code)

const ACCESS_MANAGEMENT_OPTIONS: FilterOption[] = [
  { value: 'open', label: 'Open Access' },
  { value: 'controlled', label: 'via DUOS' },
  { value: 'external', label: 'External to DUOS' },
]

const DATA_USE_OPTIONS: FilterOption[] = [
  { value: 'HMB', label: 'Health/Medical/Biomedical' },
  { value: 'GRU', label: 'General Research Use' },
  { value: 'DS', label: 'Disease Specific' },
  { value: 'OTHER', label: 'Other Restriction' },
  { value: 'NRES', label: 'No Restrictions' },
]

// The asset tabs list each primary code their rows hold, NPOA included, which the dataset list lacks.
const PRIMARY_DATA_USE_LABELS: Record<string, string> = {
  ...Object.fromEntries(DATA_USE_OPTIONS.map(option => [option.value, option.label])),
  NPOA: 'Population Origins/Ancestry (NPOA)',
}

interface AssetDataUseItem {
  accessManagement?: string
  dataUse?: { primary?: Array<{ code: string }>, secondary?: Array<{ code: string }> }
}

/** The values a tab's rows hold, worded like the dataset filters, so no checkbox matches nothing. */
const assetDataUseOptions = (items: AssetDataUseItem[]) => {
  const present = (codes: Array<string | undefined>) => new Set(codes.filter(Boolean))
  const accessManagement = present(items.map(item => item.accessManagement))
  const primary = [...present(items.flatMap(item => (item.dataUse?.primary ?? []).map(term => term.code)))] as string[]
  const secondary = [...present(items.flatMap(item => (item.dataUse?.secondary ?? []).map(term => term.code)))] as string[]
  return {
    accessManagement: ACCESS_MANAGEMENT_OPTIONS.filter(option => accessManagement.has(option.value)),
    dataUse: primary
      .map(code => ({ value: code, label: PRIMARY_DATA_USE_LABELS[code] ?? code }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    dataUseModifiers: secondary
      .map(code => ({ value: code, label: dataUseModifierLabel(code) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  }
}

const ACCESS_MANAGEMENT_KEYS = new Set<FilterKey>(['modelAccessManagement', 'workspaceAccessManagement'])
const PRIMARY_DATA_USE_KEYS = new Set<FilterKey>(['modelDataUse', 'workspaceDataUse'])
const DATA_USE_MODIFIER_KEYS = new Set<FilterKey>(['modelDataUseModifiers', 'workspaceDataUseModifiers'])

/** The wording of a typed facet value: data use codes get their labels, other values show as they are. */
const typedOptionLabel = (key: FilterKey): ((value: string) => string) => {
  if (PRIMARY_DATA_USE_KEYS.has(key)) {
    return code => (Object.hasOwn(PRIMARY_DATA_USE_LABELS, code) ? PRIMARY_DATA_USE_LABELS[code] : code)
  }
  if (DATA_USE_MODIFIER_KEYS.has(key)) {
    return dataUseModifierLabel
  }
  return value => value
}

/** The options of the typed facets, worded as the options built from the corpus rows are. */
const typedOptions = (valuesByKey: Partial<Record<FilterKey, string[]>>): Partial<AvailableFilters> =>
  Object.fromEntries(Object.entries(valuesByKey).map(([key, values = []]) => {
    const filterKey = key as FilterKey
    if (ACCESS_MANAGEMENT_KEYS.has(filterKey)) {
      return [key, ACCESS_MANAGEMENT_OPTIONS.filter(option => values.includes(option.value))]
    }
    const label = typedOptionLabel(filterKey)
    const unique = [...new Set(values.map(value => value.trim()).filter(Boolean))]
    return [key, unique.map(value => ({ value, label: label(value) })).sort((a, b) => a.label.localeCompare(b.label))]
  }))

/** The selected values of the facet keys of every asset tab, so each selection has an option to show. */
const selectedFacetValues = (filters: FilterState): Partial<Record<FilterKey, string[]>> =>
  Object.fromEntries(Object.values(ASSET_FACET_KEYS)
    .flat()
    .map(key => [key, filters[key] as string[]])
    .filter(([, values]) => values.length > 0))

/** The facet values of the tab with the selected values of every tab, which a facet may not hold. */
const withSelectedValues = (
  facetValues: Partial<Record<FilterKey, string[]>> | undefined,
  filters: FilterState,
): Partial<Record<FilterKey, string[]>> => {
  const selected = selectedFacetValues(filters)
  const keys = new Set([...Object.keys(facetValues ?? {}), ...Object.keys(selected)]) as Set<FilterKey>
  return Object.fromEntries([...keys].map(key => [key, [...(facetValues?.[key] ?? []), ...(selected[key] ?? [])]]))
}

/**
 * @param extraColumnsByTab the columns a page adds to a tab's grid, as it passes them to the grid,
 *   so a sort from the URL is checked against the columns the grid shows
 */
export function useLibraryPageState(
  libraryConfig: LibraryVersionNew,
  defaultTab?: AssetType,
  extraColumnsByTab?: Partial<Record<AssetType, GridColDef[]>>,
) {
  const [urlState, updateUrlState] = useLibraryUrlState(defaultTab)

  const { data: metadata, isLoading: isMetadataLoading } = useLibraryMetadata(libraryConfig)

  const currentAsset = useMemo(() => assetRegistry[urlState.tab], [urlState.tab])

  // The URL's sort is kept only when the tab's grid has that column and can sort on it. A link
  // saved before a column lost its sort, or a hand-written one, would otherwise send a sort on
  // a field the search can't sort, and the search fails; the grid opens unsorted instead.
  // Column props only add columns that can't be sorted, so the columns are built without them.
  const extraColumns = extraColumnsByTab?.[urlState.tab]
  // Keyed on the sort's own fields, not the whole URL state: a new sort object on every page
  // change would give the grid a new sort model, and the grid answers that by going to page 0.
  const { sortField, sortOrder } = urlState
  const sort = useMemo(() => {
    if (!sortField || (sortOrder !== 'asc' && sortOrder !== 'desc')) return undefined
    const column = mergeGridColumns(currentAsset.makeColumns(), extraColumns)
      .find(col => col.field === sortField)
    return column && column.sortable !== false ? { field: sortField, order: sortOrder as SortOrder } : undefined
  }, [sortField, sortOrder, currentAsset, extraColumns])

  // With Elasticsearch, every tab except Studies and Datasets renders from the identical shared
  // `studies` aggregation that the tab-counts query already fetches. Those
  // "study-asset" tabs therefore skip their own data query and derive their grid
  // from that single shared response — one full-corpus request per interaction
  // instead of two (the data query + the counts query returned the same corpus).
  const isStudyAssetTab = STUDY_ASSET_TABS.includes(urlState.tab)

  // With the typed search flag on, every tab reads the typed search, and nothing reads Elasticsearch.
  const typedSearchEnabled = useTypedSearchEnabled()
  const typedAssetTab = isStudyAssetTab && typedSearchEnabled === true
  const usesElasticsearch = typedSearchEnabled === false

  const {
    data: dataQueryResult,
    isFetching: isDataFetching,
    error: dataError,
  } = useLibraryData(
    libraryConfig,
    urlState.tab,
    urlState.filters,
    urlState.query ?? '',
    { page: urlState.page, pageSize: urlState.pageSize },
    sort,
    { enabled: !isStudyAssetTab || typedAssetTab },
  )

  // Tab counts come from a single dedicated query, independent of the active
  // tab, pagination and sort, so they are fetched once and reused as the user
  // pages, sorts, and switches tabs. Study-asset grids reuse its response too.
  const {
    data: tabCountsResponse,
    isFetching: isCountsFetching,
    error: countsError,
  } = useLibraryTabCounts(
    libraryConfig,
    urlState.filters,
    urlState.query ?? '',
    usesElasticsearch,
  )

  // Clauses match whole studies, so a corpus-derived filter would permanently hide
  // its own sibling values. Every other filter stays applied, matching the grid.
  const optionCorpusFilters = useMemo(
    () => (CORPUS_DERIVED_OPTION_KEYS[urlState.tab] ?? []).reduce<FilterState>(
      (cleared, key) => ({ ...cleared, [key]: EMPTY_FILTERS[key] }),
      urlState.filters,
    ),
    [urlState.tab, urlState.filters],
  )
  // Nothing to fetch unless clearing widened anything; the counts response is it.
  const needsOwnCorpus = JSON.stringify(optionCorpusFilters) !== JSON.stringify(urlState.filters)
  const { data: visibleTabCorpus, isPlaceholderData: isCorpusStale } = useOptionCorpus(
    libraryConfig,
    optionCorpusFilters,
    urlState.query ?? '',
    needsOwnCorpus && usesElasticsearch,
  )

  // Each response is paired with the filters it answers, so the transform can
  // re-apply the client-side predicates. Placeholder data answers the previous set.
  const optionCorpusByAsset = useMemo(() => {
    const ownCorpus = !isCorpusStale && visibleTabCorpus
    return new Map(STUDY_ASSET_TABS.map(assetType => [
      assetType,
      assetType === urlState.tab && ownCorpus
        ? { response: ownCorpus, filters: optionCorpusFilters }
        : { response: tabCountsResponse, filters: urlState.filters },
    ]))
  }, [urlState.tab, urlState.filters, optionCorpusFilters, visibleTabCorpus, isCorpusStale, tabCountsResponse])

  // Badge counts are derived at render time from the shared response with the
  // *current* filters — the same inputs the study-asset grids are derived from
  // below — so a badge and its grid always agree, even while a refetch for new
  // filters is in flight and the response is still the previous placeholder.
  // With the typed search flag on, the server counts every tab by the rules of its grid. A failed
  // refetch keeps the totals of the previous filters, so a failure shows no totals.
  const { data: typedTabCounts, isError: isTypedCountsError } = useTypedTabCounts(libraryConfig, urlState.filters, urlState.query ?? '')
  const tabCounts = useMemo(() => {
    if (typedTabCounts) {
      return isTypedCountsError ? undefined : typedTabCounts
    }
    return tabCountsResponse ? computeTabCounts(tabCountsResponse, urlState.filters) : undefined
  }, [typedTabCounts, isTypedCountsError, tabCountsResponse, urlState.filters])

  const {
    data: typedOptionValues,
    isLoading: isOptionsLoading,
    isError: isOptionsError,
  } = useTypedAssetOptions(
    libraryConfig,
    urlState.tab,
    urlState.filters,
    urlState.query ?? '',
    typedAssetTab,
  )

  // Derive the study-asset grid page from the shared tab-counts response using
  // the asset's own transformResponse (which client-side paginates and filters),
  // so a tab's badge and its grid are computed from one identical request and
  // can never disagree. Pagination stays client-side, so paging needs no refetch.
  // Only with Elasticsearch: the typed search pages an asset tab on the server.
  const derivedStudyAssetData = useMemo(() => {
    if (!isStudyAssetTab || !tabCountsResponse) {
      return undefined
    }
    return currentAsset.transformResponse(
      tabCountsResponse,
      { page: urlState.page, pageSize: urlState.pageSize },
      urlState.filters,
    )
  }, [isStudyAssetTab, tabCountsResponse, currentAsset, urlState.page, urlState.pageSize, urlState.filters])

  const derivesStudyAssetTab = isStudyAssetTab && !typedAssetTab
  const data = derivesStudyAssetTab ? derivedStudyAssetData : dataQueryResult
  // Until config.json says which search to use, an asset tab has neither query running yet.
  const isFetching = derivesStudyAssetTab ? isCountsFetching || typedSearchEnabled === undefined : isDataFetching
  const error = derivesStudyAssetTab ? countsError : dataError

  const availableFilters: AvailableFilters = useMemo(() => {
    const dacAgg = (metadata?.dac as AggregationResult)?.buckets || []
    const dataTypeAgg = (metadata?.data_type as AggregationResult)?.buckets || []

    // Options come from the codes the corpus actually contains, the way DAC and Data
    // Type do, so no checkbox can match nothing and no indexed code is unfilterable —
    // the app's three hand-maintained lists of secondary codes disagree with each
    // other, and only the index settles which spelling is real. Counts are deliberately
    // omitted; a code the label map has never heard of still lists, as its bare
    // abbreviation, rather than being dropped from a filter the corpus supports.
    const dataUseModifierAgg = (metadata?.data_use_modifiers as AggregationResult)?.buckets || []
    const dataUseModifierOptions = dataUseModifierAgg
      .map(bucket => bucket.key as string)
      .map(code => ({ value: code, label: dataUseModifierLabel(code) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    const uniqueValues = (values: Array<string | undefined | null>) =>
      [...new Set(values.map(v => v?.trim()).filter(Boolean) as string[])]
        .sort((a, b) => a.localeCompare(b))
        .map(value => ({ value, label: value }))

    // An unbounded page size re-runs the asset's own transform over every study
    // the aggregation returned, so options do not depend on the visible page.
    // STUDIES_AGG caps at 10,000 buckets — the cap the badges already live with.
    const FULL_CORPUS_PAGINATION: PaginationState = { page: 0, pageSize: Number.MAX_SAFE_INTEGER }

    // Corpus keys are cleared upstream; the rest still reject rows here.
    const fullCorpusItems = <T>(assetType: AssetType): T[] => {
      const { response, filters } = optionCorpusByAsset.get(assetType) ?? {}
      return (response
        ? assetRegistry[assetType].transformResponse(response, FULL_CORPUS_PAGINATION, filters).items
        : []) as T[]
    }

    const modelItems = fullCorpusItems<AssetDataUseItem & { format?: string, license?: string, cloud?: string[], tags?: string[] }>(AssetType.MODELS)
    const workspaceItems = fullCorpusItems<AssetDataUseItem & { tools?: string[], platform?: string, cloud?: string[] }>(AssetType.WORKSPACES)
    const modelDataUseOptions = assetDataUseOptions(modelItems)
    const workspaceDataUseOptions = assetDataUseOptions(workspaceItems)
    const presentationItems = fullCorpusItems<{ event?: string, format?: string, access?: string }>(AssetType.PRESENTATIONS)
    const publicationItems = fullCorpusItems<{ journal?: string, access?: string }>(AssetType.PUBLICATIONS)
    const intellectualPropertyItems = fullCorpusItems<{ type?: string, status?: string }>(AssetType.INTELLECTUAL_PROPERTY)
    const fundingResourceItems = fullCorpusItems<{ funderName?: string }>(AssetType.FUNDING_RESOURCES)
    const clinicalTrialItems = fullCorpusItems<{ registry?: string }>(AssetType.CLINICAL_TRIALS)
    const biospecimenItems = fullCorpusItems<{ optionalDataUse?: string }>(AssetType.BIOSPECIMENS)

    return {
      accessManagement: ACCESS_MANAGEMENT_OPTIONS,
      dataUse: DATA_USE_OPTIONS,
      dataUseModifiers: dataUseModifierOptions,
      dataType: dataTypeAgg
        .map(bucket => ({ value: bucket.key as string, label: bucket.key as string, count: bucket.doc_count }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      dac: dacAgg
        .map(bucket => ({ value: bucket.key as string, label: bucket.key as string, count: bucket.doc_count }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      workspaceTools: uniqueValues(workspaceItems.flatMap(item => item.tools || [])),
      workspacePlatform: uniqueValues(workspaceItems.map(item => item.platform)),
      workspaceCloud: uniqueValues(workspaceItems.flatMap(item => item.cloud || [])),
      modelFormat: uniqueValues(modelItems.map(item => item.format)),
      modelLicense: uniqueValues(modelItems.map(item => item.license)),
      modelCloud: uniqueValues(modelItems.flatMap(item => item.cloud || [])),
      modelTags: uniqueValues(modelItems.flatMap(item => item.tags || [])),
      modelAccessManagement: modelDataUseOptions.accessManagement,
      modelDataUse: modelDataUseOptions.dataUse,
      modelDataUseModifiers: modelDataUseOptions.dataUseModifiers,
      workspaceAccessManagement: workspaceDataUseOptions.accessManagement,
      workspaceDataUse: workspaceDataUseOptions.dataUse,
      workspaceDataUseModifiers: workspaceDataUseOptions.dataUseModifiers,
      presentationEvent: uniqueValues(presentationItems.map(item => item.event)),
      presentationFormat: uniqueValues(presentationItems.map(item => item.format)),
      presentationAccess: uniqueValues(presentationItems.map(item => item.access)),
      publicationJournal: uniqueValues(publicationItems.map(item => item.journal)),
      publicationAccess: uniqueValues(publicationItems.map(item => item.access)),
      ipType: uniqueValues(intellectualPropertyItems.map(item => item.type)),
      ipStatus: uniqueValues(intellectualPropertyItems.map(item => item.status)),
      fundingFunderName: uniqueValues(fundingResourceItems.map(item => item.funderName)),
      clinicalTrialStatus: clinicalTrialStatusSelectOptions.map(o => ({ value: o.key, label: o.displayText })),
      clinicalTrialPhase: clinicalTrialPhaseSelectOptions.map(o => ({ value: o.key, label: o.displayText })),
      clinicalTrialInterventionType: clinicalTrialInterventionSelectOptions.map(o => ({ value: o.key, label: o.displayText })),
      clinicalTrialRegistry: uniqueValues(clinicalTrialItems.map(item => item.registry)),
      biospecimenType: Object.values(BioSpecimenType).map(value => ({ value, label: value })),
      biospecimenDataUse: uniqueValues(biospecimenItems.map(item => item.optionalDataUse)),
      biospecimenPostMortemIntervalUnit: Object.values(PostMortemIntervalUnit).map(value => ({ value, label: value })),
      soApprovalModel: [
        { value: 'PER_REQUEST', label: 'Per-Request Approval' },
        { value: 'PRE_AUTHORIZED', label: 'Pre-Authorized Researchers' },
      ],
      instantApproval: [
        { value: 'true', label: 'Yes' },
        { value: 'false', label: 'No' },
      ],
      biospecimenPostMortemIntervalRange: { min: 0, max: 1000000 },
      participantCountRange: { min: 0, max: 100000 },
      // A selection keeps its option while the tab's options load, and on another tab, which no option request reads.
      ...(typedSearchEnabled === true && typedOptions(withSelectedValues(typedOptionValues, urlState.filters))),
    }
  }, [metadata, optionCorpusByAsset, typedOptionValues, typedSearchEnabled, urlState.filters])

  const filterSections = useMemo(
    () => getFilterSectionsForAsset(urlState.tab, availableFilters, urlState.filters),
    [urlState.tab, availableFilters, urlState.filters],
  )

  // Filters set on other tabs are kept in state so they persist across tab
  // switches; surface them here so the panel can show them as removable chips.
  const externalFilters = useMemo(
    () => getExternalActiveFilters(urlState.tab, urlState.filters, availableFilters),
    [urlState.tab, urlState.filters, availableFilters],
  )

  const sortModel = useMemo(
    () => (sort ? [{ field: sort.field, sort: sort.order }] : []),
    [sort],
  )

  // Keep the full filter set when switching tabs so filters applied on one tab
  // remain active (and visible) on the others. The sort is cleared because sort
  // fields are tab-specific: carrying e.g. a Publications `title` sort onto the
  // Datasets tab would send Elasticsearch a sort on an unmapped field and fail
  // the whole query.
  const handleTabChange = useCallback((newAssetType: AssetType) => {
    updateUrlState({ tab: newAssetType, page: 0, sortField: undefined, sortOrder: undefined })
  }, [updateUrlState])

  const handleSearchChange = useCallback((query: string) => {
    updateUrlState({ query, page: 0 })
  }, [updateUrlState])

  // Any filter change resets to the first page: the current page index can
  // exceed the narrowed result set, which would render an empty grid while the
  // count badge still shows matches.
  const handleFiltersChange = useCallback((newFilters: FilterState) => {
    updateUrlState({ filters: newFilters, page: 0 })
  }, [updateUrlState])

  const handleClearFilters = useCallback(() => {
    updateUrlState({ filters: EMPTY_FILTERS, page: 0 })
  }, [updateUrlState])

  // Remove a filter carried over from another tab without switching to it.
  const handleRemoveExternalFilter = useCallback((chip: ActiveFilterChip) => {
    updateUrlState({ filters: removeFilterValue(urlState.filters, chip.key, chip.value), page: 0 })
  }, [updateUrlState, urlState.filters])

  const handleSortChange = useCallback((model: Array<{ field: string, sort: SortOrder | null }>) => {
    if (model.length > 0 && model[0].sort) {
      updateUrlState({ sortField: model[0].field, sortOrder: model[0].sort })
    }
    else {
      updateUrlState({ sortField: undefined, sortOrder: undefined })
    }
  }, [updateUrlState])

  const handleToggleFilters = useCallback(() => {
    updateUrlState({ hideFilters: !urlState.hideFilters })
  }, [updateUrlState, urlState.hideFilters])

  return {
    urlState,
    updateUrlState,
    data,
    isFetching,
    error,
    isMetadataLoading,
    isOptionsLoading,
    isOptionsError,
    availableFilters,
    tabCounts,
    sortingMode: typedAssetTab ? 'server' as const : currentAsset.sortingMode,
    currentAsset,
    filterSections,
    externalFilters,
    sortModel,
    handleTabChange,
    handleSearchChange,
    handleFiltersChange,
    handleClearFilters,
    handleRemoveExternalFilter,
    handleSortChange,
    handleToggleFilters,
  }
}

export type LibraryPageState = ReturnType<typeof useLibraryPageState>
