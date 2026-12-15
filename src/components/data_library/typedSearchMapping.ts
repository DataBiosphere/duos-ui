/**
 * The Data Library controls as typed search keys (`POST /api/search`). The filter keys of the
 * library are the keys of the server registry (`typed-search-datasets-registry.md` and
 * `typed-search-assets-registry.md` in consent), so a filter keeps its name and only its value
 * changes shape. The server adds every visibility rule itself, so nothing here sends one.
 */
import { DATE_RANGE_BOUNDS, isFilterActive } from 'src/components/data_library/filterRegistry'
import { FilterKey, FilterState, LibraryVersionNew, SortState } from 'src/types/library'
import { ScopeWithoutTarget, TypedSearchFilter, TypedSearchSort } from 'src/types/typedSearch'

/** The sort keys of each view and asset type (contract section 5); the grid fields use the same names. */
const SORT_KEYS = {
  datasets: ['datasetName', 'studyName', 'accessManagement', 'dac', 'datasetIdentifier', 'participantCount'],
  studies: ['studyName', 'totalParticipants', 'datasetCount', 'phenotype', 'species', 'piName', 'dataCustodianEmail'],
  models: ['name', 'studyName', 'duosIdentifier', 'format', 'license', 'maintainerName', 'accessManagement'],
  workspaces: ['name', 'studyName', 'duosIdentifier', 'platform', 'description', 'accessManagement'],
  biospecimens: ['studyName', 'duosIdentifier', 'sampleId', 'specimenType', 'donorId', 'dateOfCollection'],
  clinical_trials: ['title', 'studyName', 'identifier', 'status', 'phase', 'interventionType', 'sponsor', 'startDate'],
  publications: ['title', 'studyName', 'journal', 'publishedDate', 'pubmedId', 'doi', 'access', 'citation'],
  presentations: ['title', 'studyName', 'event', 'date', 'location', 'format', 'access', 'citation'],
  intellectual_properties: ['title', 'studyName', 'type', 'patentNumber', 'assignee', 'status', 'filingDate', 'contact'],
  funding_resources: ['studyName', 'fundingId', 'funderName', 'funderProgram', 'grantNumber', 'projectTitle', 'startDate'],
} as const

/** A grid field whose sort key has another name: the Maintainer column shows `maintainer.name`. */
const SORT_KEY_OF_FIELD: Record<string, string> = { maintainer: 'maintainerName' }

type RangeKey = 'participantCount' | 'biospecimenPostMortemInterval'
type DateRangeKey = keyof typeof DATE_RANGE_BOUNDS

const RANGE_KEYS: readonly RangeKey[] = ['participantCount', 'biospecimenPostMortemInterval']

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The scope of a library page. The Submissions page lists what the user owns, and the server
 * reads the owner from the session; a branded library sends its key, and the server holds its
 * rules; the full library sends `null`.
 */
export const toTypedScope = (libraryConfig: LibraryVersionNew): ScopeWithoutTarget => {
  if (libraryConfig.showAllControlled) {
    return { ownedByMe: true }
  }
  if (libraryConfig.query === undefined || libraryConfig.query === null) {
    return { library: null }
  }
  return { library: libraryConfig.key.toLowerCase() }
}

const range = (key: string, gte?: string | number, lte?: string | number): TypedSearchFilter | undefined => {
  if (gte !== undefined && lte !== undefined) return { key, gte, lte }
  if (gte !== undefined) return { key, gte }
  if (lte !== undefined) return { key, lte }
  return undefined
}

/**
 * A number range whose bounds cross. The panel still shows it as applied and Elasticsearch matches
 * nothing for it, but the server refuses it, so a typed page answers it with no rows.
 */
export const hasCrossedNumberRange = (filters: FilterState): boolean =>
  RANGE_KEYS.some((key) => {
    const { min, max } = filters[key]
    return min !== undefined && max !== undefined && min > max
  })

/** The filter of a key isFilterActive accepts, so it is set, and a date range is not inverted. */
const toTypedFilter = (key: FilterKey, filters: FilterState): TypedSearchFilter | undefined => {
  if (key === 'instantApproval') {
    return { key, values: [filters.instantApproval as boolean] }
  }
  if ((RANGE_KEYS as readonly string[]).includes(key)) {
    const { min, max } = filters[key as RangeKey]
    if (min !== undefined && max !== undefined && min > max) return undefined
    return range(key, min, max)
  }
  if (key in DATE_RANGE_BOUNDS) {
    const [lower, upper] = DATE_RANGE_BOUNDS[key as DateRangeKey]
    const value = filters[key as DateRangeKey] as Record<string, string | undefined>
    const isoDate = (bound?: string) => (bound && ISO_DATE.test(bound) ? bound : undefined)
    return range(key, isoDate(value[lower]), isoDate(value[upper]))
  }
  return { key, values: filters[key] as string[] }
}

/** Every active filter, whichever tab set it, as the Elasticsearch query combines them today. */
export const toTypedFilters = (filters: FilterState): TypedSearchFilter[] =>
  (Object.keys(filters) as FilterKey[])
    .filter(key => isFilterActive(key, filters))
    .map(key => toTypedFilter(key, filters))
    .filter((filter): filter is TypedSearchFilter => filter !== undefined)

/** The sort of a grid, or none when the view has no key for its column, which the server refuses. */
export const toTypedSort = (view: keyof typeof SORT_KEYS, sort?: SortState): TypedSearchSort | undefined => {
  const key = sort && (SORT_KEY_OF_FIELD[sort.field] ?? sort.field)
  return sort && key && (SORT_KEYS[view] as readonly string[]).includes(key)
    ? { key, ...(sort.order === 'asc' || sort.order === 'desc' ? { order: sort.order } : {}) }
    : undefined
}
