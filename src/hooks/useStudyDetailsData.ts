import { useMemo, useState } from 'react'
import { keepPreviousData, QueryClient, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  chairOrMemberDacIds,
  RequestActivityAccess,
  requestActivityAccess,
} from 'src/components/dar_analytics/requestActivityAccess'
import { datasetAsset } from 'src/components/data_library/assets/datasetAsset'
import { typedSearchRetryDelay } from 'src/components/data_library/typedDatasets'
import { DataSet } from 'src/libs/ajax/DataSet'
import { isTypedSearchEnabled } from 'src/libs/config'
import {
  fetchTypedStudyGrid,
  fetchTypedStudyHeader,
  fetchTypedStudySelection,
  toTypedStudyDetailsPage,
} from 'src/components/study_details/typedStudyDetails'
import { DatasetMetrics } from 'src/libs/ajax/DatasetMetrics'
import { Study } from 'src/libs/ajax/Study'
import { StudyComments } from 'src/libs/ajax/StudyComments'
import { StudyRecommendations } from 'src/libs/ajax/StudyRecommendations'
import { TerraDataRepo } from 'src/libs/ajax/TerraDataRepo'
import { Storage } from 'src/libs/storage'
import { chain, intersection } from 'src/utils/NodashUtil'
import { AggregationResult, ElasticsearchQuery } from 'src/types/elastic'
import { ExportableDatasets, PaginationState, SortState, StudyCardData } from 'src/types/library'
import { DatasetTerm, StudyTerm, StudyRecommendation } from 'src/types/model'
import { TypedSearchRowsResponse } from 'src/types/typedSearch'
import { EnumerateSnapshotModel, SnapshotSummaryModel } from 'src/types/tdrModel'

const STUDY_ASSETS_QUERY_KEY = 'study-assets'
const STUDY_STALE_TIME = 5 * 60 * 1000

const useStudyAsset = <T>(studyId: string, assetType: string, queryFn: () => Promise<T>) => useQuery({
  queryKey: [STUDY_ASSETS_QUERY_KEY, assetType, studyId],
  enabled: studyId.length > 0,
  queryFn,
  staleTime: STUDY_STALE_TIME,
})

// The page's primary `study` object comes from the Elasticsearch-backed search index, which
// cannot supply metadata when a study has no datasets and doesn't carry PI institution/external
// profile fields. Fetch those from the relational store.
export const usePiDetails = (studyId: string) => useQuery({
  queryKey: [STUDY_ASSETS_QUERY_KEY, 'pi-details', studyId],
  enabled: studyId.length > 0,
  queryFn: () => Study.getById(studyId),
  staleTime: STUDY_STALE_TIME,
})

export const useStudyModels = (studyId: string) =>
  useStudyAsset(studyId, 'models', () => Study.getModels(studyId))

export const useStudyWorkspaces = (studyId: string) =>
  useStudyAsset(studyId, 'workspaces', () => Study.getWorkspaces(studyId))

export const useStudyPresentations = (studyId: string) =>
  useStudyAsset(studyId, 'presentations', () => Study.getPresentations(studyId))

export const useStudyPublications = (studyId: string) =>
  useStudyAsset(studyId, 'publications', () => Study.getPublications(studyId))

export const useStudyClinicalTrials = (studyId: string) =>
  useStudyAsset(studyId, 'clinicalTrials', () => Study.getClinicalTrials(studyId))

export const useStudyIntellectualProperty = (studyId: string) =>
  useStudyAsset(studyId, 'intellectualProperty', () => Study.getIntellectualProperty(studyId))

export const useStudyFundingResources = (studyId: string) =>
  useStudyAsset(studyId, 'fundingResources', () => Study.getFundingResources(studyId))

/**
 * Every page of one study's comments. The offset is deliberately absent: posting invalidates this
 * prefix, so a revision refreshes whichever pages the reader has open rather than only the first.
 */
export const studyCommentsQueryKey = (studyId: string) => [STUDY_ASSETS_QUERY_KEY, 'comments', studyId]

/**
 * A study's comments, a page at a time.
 *
 * The endpoint is paged and its page size is capped, so 'show more' has to fetch the next page
 * and append rather than ask for a bigger one. Every page repeats the study-wide `averageRating`,
 * `total` and `yourComment`, so the first page is enough to read those from.
 */
export const useStudyComments = (studyId: string) => useInfiniteQuery({
  queryKey: studyCommentsQueryKey(studyId),
  enabled: studyId.length > 0,
  initialPageParam: 0,
  queryFn: ({ pageParam }) => StudyComments.listComments(studyId, pageParam),
  getNextPageParam: (lastPage, allPages) => {
    // Two different counts, deliberately. The next offset is how many rows the server has handed
    // over, repeats included, since that is what its offset means. Whether there is more to ask
    // for is judged on distinct ids, because the list de-duplicates: a boundary comment repeated
    // when someone posts mid-paging would otherwise push the raw count to `total` and hide 'Show
    // more' while fewer than `total` comments were actually on screen.
    const fetched = allPages.reduce((count, page) => count + page.comments.length, 0)
    const distinct = new Set(allPages.flatMap(page => page.comments.map(c => c.studyCommentId))).size
    // A page shorter than requested also means the end, so a comment deleted mid-paging cannot
    // leave this asking for an offset past the list forever.
    return distinct < lastPage.total && lastPage.comments.length > 0 ? fetched : undefined
  },
  staleTime: STUDY_STALE_TIME,
})

export const useStudyDarHistory = (studyId: string) => useQuery({
  queryKey: ['study-dar-history', studyId],
  enabled: studyId.length > 0,
  queryFn: () => DatasetMetrics.getStudyStats(studyId),
  staleTime: STUDY_STALE_TIME,
})

export const useStudyResearchOutputs = (studyId: string) => useQuery({
  queryKey: ['study-research-outputs', studyId],
  enabled: studyId.length > 0,
  queryFn: () => DatasetMetrics.getResearchOutputs(studyId),
  staleTime: STUDY_STALE_TIME,
})

/**
 * A study is not a recommendation for itself. A similarity query matches it perfectly, so it can
 * come back in its own results - and the card would link to the page already open, leaving the
 * route unchanged and the click looking broken. Dropped here rather than in the carousel so both
 * sections get it and neither has to know the current id.
 */
const withoutCurrentStudy = (studyId: string) => (recommendations: StudyRecommendation[]) =>
  recommendations.filter(recommendation => String(recommendation.studyId) !== studyId)

/**
 * The endpoints return what the Data Library's Studies tab card shows, so a recommendation maps
 * straight onto one. Custodian emails are the one field a card does not show and none is sent.
 *
 * The card fields are defaulted, as a Consent build older than the one adding them omits them and
 * StudyCard reads the arrays unguarded: an absent one would take the study page down with it. The
 * dataset count and ids predate them. Zero model and workspace counts hide those stats, as a
 * missing participant count does.
 */
const toStudyCard = (recommendation: StudyRecommendation): StudyCardData => ({
  studyId: recommendation.studyId,
  studyName: recommendation.studyName,
  studyDescription: recommendation.studyDescription,
  piName: recommendation.piName ?? '',
  species: recommendation.species ?? '',
  phenotype: recommendation.phenotype ?? '',
  dataCustodianEmail: [],
  dataTypes: recommendation.dataTypes ?? [],
  dataUseCodes: recommendation.dataUseCodes ?? [],
  accessTypes: recommendation.accessTypes ?? [],
  datasetCount: recommendation.datasetCount,
  // Left absent rather than zeroed, so the card hides the stat instead of claiming a count
  totalParticipants: recommendation.totalParticipants,
  datasetIds: recommendation.datasetIds,
  modelCount: recommendation.modelCount ?? 0,
  workspaceCount: recommendation.workspaceCount ?? 0,
})

/** Ranked lists, so the order the endpoint returns is the order the cards keep. */
const toStudyCards = (studyId: string) => (recommendations: StudyRecommendation[]) =>
  withoutCurrentStudy(studyId)(recommendations).map(toStudyCard)

export const useSimilarStudies = (studyId: string) => useQuery({
  queryKey: ['study-recommendations-similar', studyId],
  enabled: studyId.length > 0,
  queryFn: () => StudyRecommendations.getSimilar(studyId),
  select: toStudyCards(studyId),
  staleTime: STUDY_STALE_TIME,
})

export const useFrequentlyRequestedWithStudies = (studyId: string) => useQuery({
  queryKey: ['study-recommendations-frequently-requested-with', studyId],
  enabled: studyId.length > 0,
  queryFn: () => StudyRecommendations.getFrequentlyRequestedWith(studyId),
  select: toStudyCards(studyId),
  staleTime: STUDY_STALE_TIME,
})

export const STUDY_DATASETS_QUERY_KEY = 'study-details-datasets'
export const STUDY_EXPORTS_QUERY_KEY = 'study-details-exports'

const EMPTY_EXPORTABLE_DATASETS: ExportableDatasets = {}

interface StudyDetailsPage {
  items: DatasetTerm[]
  total: number
  study?: Partial<StudyTerm> & Pick<StudyTerm, 'studyId'>
  participantCount?: number
  notFound?: boolean
}

interface StudyDetailsAggregation {
  hits?: {
    hits?: Array<{
      _source?: {
        study?: StudyTerm
      }
    }>
  }
}

export const buildStudyDatasetsQuery = (
  studyId: string,
  pagination: PaginationState,
  sort?: SortState,
): ElasticsearchQuery => {
  const query = datasetAsset.buildQuery(
    [
      { exists: { field: 'study' } },
      { match: { 'study.studyId': studyId } },
    ],
    [],
    pagination,
    sort,
    // Preserve the study page's existing behavior of showing all controlled
    // datasets, including those still awaiting DAC approval.
    { showAllControlled: true },
  )

  return {
    ...query,
    aggs: {
      study_details: {
        top_hits: {
          size: 1,
          _source: ['study.*'],
        },
      },
      total_participants: {
        sum: { field: 'participantCount' },
      },
    },
  }
}

export const STUDY_HEADER_QUERY_KEY = 'study-details-header'

/** The typed header of the study, read once per study rather than with each grid page; null with the flag off. */
const useTypedStudyHeader = (studyId: string) => useQuery({
  queryKey: [STUDY_HEADER_QUERY_KEY, studyId],
  enabled: studyId.length > 0,
  queryFn: async ({ signal }) => (await isTypedSearchEnabled()) ? fetchTypedStudyHeader(studyId, signal) : null,
  staleTime: STUDY_STALE_TIME,
  retryDelay: typedSearchRetryDelay,
})

/** A typed grid page, joined with the header outside the query so neither waits for or caches the other. */
interface TypedStudyGrid {
  typedGrid: TypedSearchRowsResponse<DatasetTerm> | null
}

export const useStudyDatasets = (
  studyId: string,
  pagination: PaginationState,
  sort?: SortState,
) => {
  const header = useTypedStudyHeader(studyId)
  const grid = useQuery({
    queryKey: [STUDY_DATASETS_QUERY_KEY, studyId, pagination, sort],
    enabled: studyId.length > 0,
    // Read the signal only when typed: TanStack Query cancels a query that reads it, and Elasticsearch takes none.
    queryFn: async (context): Promise<StudyDetailsPage | TypedStudyGrid> => {
      if (await isTypedSearchEnabled()) {
        return { typedGrid: await fetchTypedStudyGrid(studyId, pagination, sort, context.signal) }
      }
      const response = await DataSet.searchDatasetIndexV2(
        buildStudyDatasetsQuery(studyId, pagination, sort),
      )
      const page = datasetAsset.transformResponse(response, pagination)
      const studyAggregation = response.aggregations?.study_details as StudyDetailsAggregation | undefined
      const participantAggregation = response.aggregations?.total_participants as AggregationResult | undefined
      const items = page.items as DatasetTerm[]

      return {
        items,
        total: page.total,
        study: studyAggregation?.hits?.hits?.[0]?._source?.study ?? items[0]?.study,
        participantCount: participantAggregation?.value,
      }
    },
    // Hold the previous page's rows while the next one loads, so paging and sorting don't
    // collapse the grid to its empty state and back.
    placeholderData: keepPreviousData,
    staleTime: STUDY_STALE_TIME,
    retryDelay: typedSearchRetryDelay,
  })
  // A header that is loading or failed leaves the grid rows to name the study.
  const data = useMemo((): StudyDetailsPage | undefined => {
    if (grid.data === undefined || !('typedGrid' in grid.data)) {
      return grid.data
    }
    return toTypedStudyDetailsPage(grid.data.typedGrid, header.data ?? null)
  }, [grid.data, header.data])
  return { ...grid, data }
}

export const STUDY_SELECTABLE_IDS_QUERY_KEY = 'study-details-selectable-ids'

/**
 * Every selectable dataset id in the study, not just the ones on the visible grid page, so the
 * default selection can't silently apply for a subset. `enabled` is the caller's job: the grid
 * page already covers the whole study whenever `total` fits in one page, which is the common
 * case, so this only costs a request for studies larger than the page size.
 */
export const STUDY_SELECTION_ROWS_QUERY_KEY = 'study-details-selection-rows'

/**
 * The selection rows of the whole study, cached so the selectable ids and the DAC ids read them once.
 * Rows that do not match the grid's dataset count fail, as a partial selection is worse than none.
 */
const fetchStudySelectionRows = (queryClient: QueryClient, studyId: string, total: number) => queryClient.fetchQuery({
  queryKey: [STUDY_SELECTION_ROWS_QUERY_KEY, studyId, total],
  queryFn: async ({ signal }) => {
    const rows = await fetchTypedStudySelection(studyId, signal)
    if (rows.length !== total) {
      throw new Error('The datasets of the study do not match the grid')
    }
    return rows
  },
  staleTime: STUDY_STALE_TIME,
  // The callers retry; a mismatch above would fail the same way again.
  retry: false,
})

export const useStudySelectableDatasetIds = (studyId: string, total: number, enabled: boolean) => {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: [STUDY_SELECTABLE_IDS_QUERY_KEY, studyId, total],
    enabled: enabled && studyId.length > 0 && total > 0,
    queryFn: async (): Promise<number[]> => {
      if (await isTypedSearchEnabled()) {
        return (await fetchStudySelectionRows(queryClient, studyId, total))
          .filter(dataset => datasetAsset.isRowSelectable(dataset as DatasetTerm))
          .map(dataset => dataset.datasetId)
      }
      const pagination = { page: 0, pageSize: total }
      // Asks for the study's datasets in one request. Elasticsearch refuses a `size` beyond
      // index.max_result_window (10,000 by default), so this is bounded by how large a study can
      // get: the largest in production holds 67 datasets, three orders of magnitude below the
      // limit. If a study ever did exceed it the request fails rather than truncating, and the
      // caller then selects nothing at all and says so, rather than defaulting to the page in view
      // - a partial default is the one outcome worse than none, since 'Apply for Access' would
      // silently request a subset. Paging or a bulk-id endpoint is the fix if studies ever
      // approach that size.
      // Same query the grid runs, so the two can't disagree about which datasets belong here.
      const response = await DataSet.searchDatasetIndexV2(buildStudyDatasetsQuery(studyId, pagination))
      const page = datasetAsset.transformResponse(response, pagination)
      return (page.items as DatasetTerm[])
        .filter(dataset => datasetAsset.isRowSelectable(dataset))
        .map(dataset => dataset.datasetId)
    },
    staleTime: STUDY_STALE_TIME,
    retryDelay: typedSearchRetryDelay,
  })
}

export const STUDY_DAC_IDS_QUERY_KEY = 'study-details-dac-ids'

/**
 * The DAC in charge of each dataset in the study, across the whole study rather than the visible
 * grid page. As for the selectable ids above, `enabled` is the caller's job: the grid page already
 * covers the whole study whenever `total` fits in one page.
 */
export const useStudyDacIds = (studyId: string, total: number, enabled: boolean) => {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: [STUDY_DAC_IDS_QUERY_KEY, studyId, total],
    enabled: enabled && studyId.length > 0 && total > 0,
    queryFn: async (): Promise<Array<number | undefined>> => {
      if (await isTypedSearchEnabled()) {
        return (await fetchStudySelectionRows(queryClient, studyId, total)).map(dataset => dataset.dacId)
      }
      const pagination = { page: 0, pageSize: total }
      // The query the grid and the selectable ids run, so none can disagree about the study's datasets.
      const response = await DataSet.searchDatasetIndexV2(buildStudyDatasetsQuery(studyId, pagination))
      const page = datasetAsset.transformResponse(response, pagination)
      return (page.items as DatasetTerm[]).map(dataset => dataset.dacId)
    },
    staleTime: STUDY_STALE_TIME,
    retryDelay: typedSearchRetryDelay,
  })
}

/**
 * What to offer the signed-in user of the study's reports on denied and pending requests: see
 * `requestActivityAccess`. Undefined while that isn't known yet, so the page can wait instead of
 * showing one answer and then another.
 *
 * Only a chair or member has to wait, since the answer turns on which DACs are in charge of the
 * study's datasets: an admin is always offered them and anyone else never is. Those DACs are read
 * off the grid page once it has `settled`, when it holds the whole study, and from one more
 * request for a larger study. A lookup that fails leaves them unoffered.
 */
export const useStudyRequestActivityAccess = (
  studyId: string,
  page: DatasetTerm[],
  total: number,
  settled: boolean,
): RequestActivityAccess | undefined => {
  const [user] = useState(() => Storage.getCurrentUser())
  const mayBeInCharge = user?.isAdmin !== true && chairOrMemberDacIds(user).length > 0
  const pageHoldsStudy = total <= page.length
  const studyWide = useStudyDacIds(studyId, total, mayBeInCharge && settled && !pageHoldsStudy)
  if (!mayBeInCharge) {
    return requestActivityAccess(user, [])
  }
  if (!settled || (!pageHoldsStudy && studyWide.isPending)) {
    return undefined
  }
  return requestActivityAccess(user, pageHoldsStudy ? page.map(dataset => dataset.dacId) : studyWide.data ?? [])
}

export const useStudyExportableDatasets = (
  studyId: string,
  datasets: DatasetTerm[],
) => {
  const datasetIdentifiers = datasets.map(dataset => dataset.datasetIdentifier)

  return useQuery({
    queryKey: [STUDY_EXPORTS_QUERY_KEY, studyId, datasetIdentifiers],
    enabled: datasetIdentifiers.length > 0,
    queryFn: async (): Promise<ExportableDatasets> => {
      try {
        const snapshots = await TerraDataRepo.listSnapshotsByDatasetIds(datasetIdentifiers) as EnumerateSnapshotModel
        if (snapshots.filteredTotal === 0) return EMPTY_EXPORTABLE_DATASETS

        return chain(snapshots.items)
          .filter((snapshot: SnapshotSummaryModel) =>
            intersection(snapshots.roleMap?.[snapshot.id] ?? [], ['steward', 'reader']).length > 0)
          .groupBy('duosId')
          .value()
      }
      catch {
        return EMPTY_EXPORTABLE_DATASETS
      }
    },
    staleTime: STUDY_STALE_TIME,
  })
}
