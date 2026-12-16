/**
 * The study page through the typed search (`POST /api/search`, the `studyId` scope), used when the
 * typed search flag is on: the dataset grid, the header of the `studies` view, and the selection
 * rows of the whole study (`typed-search-studies.md`, section 5; dataset examples 1.9 and 1.10).
 */
import { toTypedSort } from 'src/components/data_library/typedSearchMapping'
import { DataSet } from 'src/libs/ajax/DataSet'
import { PaginationState, SortState } from 'src/types/library'
import { DatasetTerm, StudyTerm } from 'src/types/model'
import { TypedSearchRequest, TypedSearchRowsResponse } from 'src/types/typedSearch'

/** The most rows one page may hold (contract section 6). */
const MAX_PAGE_LIMIT = 10000

/** A row of the `header` projection of the `studies` view. */
interface StudyHeaderRow {
  studyId: number
  studyName?: string
  studyDescription?: string
  dataTypes?: string[]
  piName?: string
  phenotype?: string
  species?: string
  dataCustodianEmail?: string[]
  totalParticipants?: number
}

/** A row of the `selection` projection: what the selection and the DAC lookup read. */
export type StudySelectionRow = Pick<DatasetTerm, 'datasetId' | 'accessManagement' | 'dacApproval' | 'dacId'>

export interface TypedStudyDetailsPage {
  items: DatasetTerm[]
  total: number
  study?: Partial<StudyTerm> & Pick<StudyTerm, 'studyId'>
  participantCount?: number
  /** The server found no study of this id that the user can see; it answers hidden and unknown studies alike. */
  notFound?: boolean
}

/** The study id of the route, or undefined when it cannot name a study. */
const toStudyId = (studyId: string): number | undefined => {
  if (!/^[1-9]\d*$/.test(studyId)) {
    return undefined
  }
  const id = Number(studyId)
  return Number.isSafeInteger(id) ? id : undefined
}

/** One page of rows, or null for a study that the server does not find or the user cannot see. */
const searchRows = async <TRow>(request: TypedSearchRequest, signal?: AbortSignal): Promise<TypedSearchRowsResponse<TRow> | null> => {
  const result = await DataSet.searchTyped<TRow>(request, { signal })
  if (!result.found) {
    return null
  }
  if (result.response.view !== request.view) {
    throw new Error(`The typed search returned no ${request.view} page`)
  }
  return result.response as TypedSearchRowsResponse<TRow>
}

export const buildTypedStudyGridRequest = (studyId: number, pagination: PaginationState, sort?: SortState): TypedSearchRequest => {
  const typedSort = toTypedSort('datasets', sort)
  return {
    view: 'datasets',
    scope: { studyId },
    ...(typedSort && { sort: typedSort }),
    page: { offset: pagination.page * pagination.pageSize, limit: pagination.pageSize },
  }
}

export const buildTypedStudyHeaderRequest = (studyId: number): TypedSearchRequest => ({
  view: 'studies',
  scope: { studyId },
  page: { offset: 0, limit: 1 },
})

export const buildTypedStudySelectionRequest = (studyId: number, offset: number): TypedSearchRequest => ({
  view: 'datasets',
  scope: { studyId },
  projection: 'selection',
  page: { offset, limit: MAX_PAGE_LIMIT },
})

const toStudyTerm = (header: StudyHeaderRow): Partial<StudyTerm> & Pick<StudyTerm, 'studyId'> => ({
  studyId: header.studyId,
  studyName: header.studyName,
  description: header.studyDescription,
  dataTypes: header.dataTypes,
  piName: header.piName,
  phenotype: header.phenotype,
  species: header.species,
  dataCustodianEmail: header.dataCustodianEmail,
})

/** The grid page of the study, or null for a study that the server does not find. */
export const fetchTypedStudyGrid = async (
  studyId: string,
  pagination: PaginationState,
  sort?: SortState,
  signal?: AbortSignal,
): Promise<TypedSearchRowsResponse<DatasetTerm> | null> => {
  const id = toStudyId(studyId)
  return id === undefined ? null : searchRows<DatasetTerm>(buildTypedStudyGridRequest(id, pagination, sort), signal)
}

/** The header of the study, or null for a study that is hidden, unknown, or without datasets. */
export const fetchTypedStudyHeader = async (studyId: string, signal?: AbortSignal): Promise<StudyHeaderRow | null> => {
  const id = toStudyId(studyId)
  if (id === undefined) {
    return null
  }
  const header = await searchRows<StudyHeaderRow>(buildTypedStudyHeaderRequest(id), signal)
  return header?.results[0] ?? null
}

/**
 * The page of the study grid with its header. Without a header, such as for the creator of a
 * dataset of a hidden study, the grid rows name the study and give the participant total, as the
 * Elasticsearch aggregations did; the page then falls back to the study record as it does today.
 * A grid that is not found drops the header too, as a cached header can outlive the user's access.
 */
export const toTypedStudyDetailsPage = (
  grid: TypedSearchRowsResponse<DatasetTerm> | null,
  header: StudyHeaderRow | null,
): TypedStudyDetailsPage => {
  if (grid === null) {
    return { items: [], total: 0, notFound: true }
  }
  const items = grid.results
  const total = grid.total
  const counts = items.map(item => item.participantCount).filter((count): count is number => typeof count === 'number')
  // Every row must have a count, or the sum is not the study's total.
  const summable = items.length > 0 && items.length >= total && counts.length === items.length
  const summedCount = summable ? counts.reduce((sum, count) => sum + count, 0) : undefined
  return {
    items,
    total,
    study: header ? toStudyTerm(header) : items[0]?.study,
    participantCount: header ? header.totalParticipants : summedCount,
  }
}

/** The selection rows of every dataset of the study, read page by page, so none is left out. */
export const fetchTypedStudySelection = async (studyId: string, signal?: AbortSignal): Promise<StudySelectionRow[]> => {
  const id = toStudyId(studyId)
  if (id === undefined) {
    return []
  }
  const rows: StudySelectionRow[] = []
  let firstTotal: number | undefined
  // A partial selection is worse than none, so a read that stops early fails rather than return part of the study.
  // The lookup runs only for a study whose grid has datasets, so a study not found is such a read too.
  for (;;) {
    const response = await searchRows<StudySelectionRow>(buildTypedStudySelectionRequest(id, rows.length), signal)
    if (response === null) {
      throw new Error('The study was not found while its datasets were read')
    }
    firstTotal ??= response.total
    if (response.total !== firstTotal) {
      throw new Error('The datasets of the study changed while they were read')
    }
    rows.push(...response.results)
    if (rows.length >= response.total) {
      // A dataset that left and another that joined between pages keep the total but repeat or skip a row.
      if (new Set(rows.map(row => row.datasetId)).size !== response.total) {
        throw new Error('The datasets of the study changed while they were read')
      }
      return rows
    }
    if (response.results.length === 0) {
      throw new Error('The datasets of the study stopped before their total')
    }
  }
}
