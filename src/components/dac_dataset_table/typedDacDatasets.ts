/**
 * The datasets of DACs through the typed search (`POST /api/search`, the `datasets` view with the
 * `dacIds` scope), used when the typed search flag is on. The server pages at 10,000 rows, so this
 * reads every page.
 */
import { DataSet } from 'src/libs/ajax/DataSet'
import { DatasetTerm, DataUseSummary } from 'src/types/model'
import { TypedSearchRequest, TypedSearchRowsResponse } from 'src/types/typedSearch'

/** The most rows one page may hold (contract section 6). */
export const TYPED_SEARCH_MAX_PAGE_LIMIT = 10000

type DacProjection = 'dacTable' | 'dataUse'

/** A row of the `dataUse` projection. */
export interface DataUseRow {
  datasetId: number
  dataUse?: DataUseSummary
}

export const buildTypedDacDatasetsRequest = (
  dacIds: number[],
  projection: DacProjection,
  offset = 0,
  limit = TYPED_SEARCH_MAX_PAGE_LIMIT,
): TypedSearchRequest => ({
  view: 'datasets',
  scope: { dacIds: [...new Set(dacIds)] },
  projection,
  // The table lists by identifier; the data use lookup has no order to keep.
  ...(projection === 'dacTable' && { sort: { key: 'datasetIdentifier', order: 'asc' as const } }),
  page: { offset, limit },
})

/** The rows of every page, or null when the server does not find one of the DACs. */
const fetchAllPages = async <TRow>(dacIds: number[], projection: DacProjection, signal?: AbortSignal): Promise<TRow[] | null> => {
  const rows: TRow[] = []
  // Each page starts after the rows read, so a short page skips none; a read that stops early fails rather than pass for the whole list.
  for (;;) {
    const result = await DataSet.searchTyped<TRow>(buildTypedDacDatasetsRequest(dacIds, projection, rows.length), { signal })
    if (!result.found) {
      if (rows.length > 0) {
        throw new Error('A DAC was not found while its datasets were read')
      }
      return null
    }
    if (result.response.view !== 'datasets') {
      throw new Error('The typed search returned no datasets page')
    }
    const { results, total } = result.response as TypedSearchRowsResponse<TRow>
    rows.push(...results)
    if (rows.length >= total) {
      return rows
    }
    if (results.length === 0) {
      throw new Error('The datasets of the DACs stopped before their total')
    }
  }
}

/** Whether the server finds the DAC; `dataUse` with no rows, as a Member may not ask for `dacTable` alone. */
const isDacFound = async (dacId: number, signal?: AbortSignal): Promise<boolean> =>
  (await DataSet.searchTyped(buildTypedDacDatasetsRequest([dacId], 'dataUse', 0, 0), { signal })).found

/**
 * Every dataset of the DACs, as the rows of the DAC Datasets table. One DAC the server does not
 * find, such as a stale role, fails the whole request, so the DACs it finds are then read together
 * and that one skipped, as Elasticsearch matched no rows for it.
 */
export const fetchTypedDacDatasets = async (dacIds: number[], signal?: AbortSignal): Promise<DatasetTerm[]> => {
  const rows = await fetchAllPages<DatasetTerm>(dacIds, 'dacTable', signal)
  if (rows !== null) {
    return rows
  }
  const uniqueIds = [...new Set(dacIds)]
  if (uniqueIds.length < 2) {
    return []
  }
  const found = await Promise.all(uniqueIds.map(dacId => isDacFound(dacId, signal)))
  const foundIds = uniqueIds.filter((_, index) => found[index])
  if (foundIds.length === 0) {
    return []
  }
  const foundRows = await fetchAllPages<DatasetTerm>(foundIds, 'dacTable', signal)
  if (foundRows === null) {
    throw new Error('A DAC was not found while its datasets were read')
  }
  return foundRows
}

/** The data use of every dataset of the DAC, by dataset id; none for a DAC the server does not find. */
export const fetchTypedDacDataUse = async (dacId: number, signal?: AbortSignal): Promise<Map<number, DataUseSummary>> => {
  const rows = await fetchAllPages<DataUseRow>([dacId], 'dataUse', signal)
  return new Map((rows ?? []).map(row => [row.datasetId, row.dataUse as DataUseSummary]))
}
