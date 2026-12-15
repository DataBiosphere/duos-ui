/**
 * The Studies tab through the typed search (`POST /api/search`, the `studies` view), used when the
 * typed search flag is on. The rows are `StudyAggregation`s already (`typed-search-studies.md`,
 * section 5), so the cards and the Submissions table read them unchanged.
 */
import { toTypedFilters, toTypedScope, toTypedSort } from 'src/components/data_library/typedSearchMapping'
import { LibraryPage } from 'src/components/data_library/assets/definition'
import { searchTypedRows } from 'src/components/data_library/typedDatasets'
import { FilterState, LibraryVersionNew, PaginationState, SortState, StudyAggregation } from 'src/types/library'
import { TypedSearchRowsRequest, TYPED_SEARCH_MAX_TEXT_LENGTH } from 'src/types/typedSearch'

/** A study row; the `library` projection leaves out the custodian email, and a field may be absent. */
type TypedStudyRow = Partial<StudyAggregation> & Pick<StudyAggregation, 'studyId'>

/** The row with the defaults that the Elasticsearch rows get, so the cards can read every field. */
const toStudyAggregation = (row: TypedStudyRow): StudyAggregation => ({
  studyId: row.studyId,
  studyName: row.studyName ?? '',
  studyDescription: row.studyDescription ?? '',
  piName: row.piName ?? '',
  species: row.species ?? '',
  phenotype: row.phenotype ?? '',
  dataCustodianEmail: row.dataCustodianEmail ?? [],
  dataTypes: row.dataTypes ?? [],
  dataUseCodes: row.dataUseCodes ?? [],
  accessTypes: row.accessTypes ?? [],
  datasetCount: row.datasetCount ?? 0,
  totalParticipants: row.totalParticipants ?? 0,
  datasetIds: row.datasetIds ?? [],
  modelCount: row.modelCount ?? 0,
  workspaceCount: row.workspaceCount ?? 0,
})

export const buildTypedStudiesRequest = (
  libraryConfig: LibraryVersionNew,
  filters: FilterState,
  queryTerm: string,
  pagination: PaginationState,
  sort?: SortState,
): TypedSearchRowsRequest => {
  const scope = toTypedScope(libraryConfig)
  const typedFilters = toTypedFilters(filters)
  // The library projection withholds the custodian email, so the server refuses an order by it.
  const typedSort = toTypedSort('studies', sort)
  const permittedSort = typedSort?.key === 'dataCustodianEmail' && 'library' in scope ? undefined : typedSort
  return {
    view: 'studies',
    scope,
    ...(queryTerm.length > 0 && { search: queryTerm.slice(0, TYPED_SEARCH_MAX_TEXT_LENGTH) }),
    ...(typedFilters.length > 0 && { filters: typedFilters }),
    ...(permittedSort && { sort: permittedSort }),
    page: { offset: pagination.page * pagination.pageSize, limit: pagination.pageSize },
  }
}

export const fetchTypedStudiesPage = async (request: TypedSearchRowsRequest): Promise<LibraryPage> => {
  const response = await searchTypedRows<TypedStudyRow>(request)
  return { items: response.results.map(toStudyAggregation), total: response.total, aggregations: {} }
}
