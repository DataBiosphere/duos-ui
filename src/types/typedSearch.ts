/**
 * The request and response of consent's typed search endpoint, `POST /api/search` (DT-4512). The
 * contract is `docs/plans/typed-search-contract.md` in consent; section numbers below are its
 * sections. The server owns the filter, facet, sort and projection keys, so they are `string` here.
 */
import type { AssetType } from 'src/types/library'

/** The value of each scope (section 3). `library: null` is the full library. */
interface ScopeValues {
  library: string | null
  ownedByMe: true
  dacIds: number[]
  studyId: number
  datasetIds: number[]
  datasetIdentifiers: string[]
}

/**
 * Exactly one of the scopes `Name`. Each member gives the keys of the other scopes the type
 * `never`, so a request with two scopes does not compile.
 */
type OneScope<Name extends keyof ScopeValues> = {
  [K in Name]: Pick<ScopeValues, K> & { [Other in Exclude<keyof ScopeValues, K>]?: never }
}[Name]

export type TypedSearchScope = OneScope<keyof ScopeValues>

/** The scopes without a DAC, study or dataset: the only scopes of the `assets` and `counts` views. */
export type ScopeWithoutTarget = OneScope<'library' | 'ownedByMe'>

/**
 * A filter has a list of values ("any of") or a range with one or two ends, not both (section 4).
 * The values of a boolean key are booleans; the server refuses `'true'`.
 */
export type TypedSearchFilter =
  | { key: string, values: string[] | boolean[], gte?: never, lte?: never }
  | { key: string, values?: never, gte: string | number, lte?: string | number }
  | { key: string, values?: never, gte?: string | number, lte: string | number }

/** The longest `search` text that the server accepts (section 6); a longer one is a 400. */
export const TYPED_SEARCH_MAX_TEXT_LENGTH = 1000

export interface TypedSearchFacetRequest {
  key: string
  size?: number
}

export interface TypedSearchSort {
  key: string
  order?: 'asc' | 'desc'
}

export interface TypedSearchPage {
  offset: number
  limit: number
}

/** The fields that each view accepts. */
interface CountsFields {
  search?: string
  filters?: TypedSearchFilter[]
}

/** The fields that the views with rows accept as well. */
interface RowsFields extends CountsFields {
  facets?: TypedSearchFacetRequest[]
  sort?: TypedSearchSort
  page?: Partial<TypedSearchPage>
  projection?: string
}

/**
 * A request (section 2). The server refuses a field or a scope that the view does not accept, so
 * each view has its own member: `assetType` goes with `assets` only, `counts` has no rows to page
 * or sort, and only the `datasets` view accepts each scope.
 */
export type TypedSearchRequest =
  | RowsFields & { view: 'datasets', scope: TypedSearchScope, assetType?: never }
  | RowsFields & { view: 'studies', scope: OneScope<'library' | 'ownedByMe' | 'studyId'>, assetType?: never }
  | RowsFields & { view: 'assets', scope: ScopeWithoutTarget, assetType: string }
  | CountsFields & { view: 'counts', scope: ScopeWithoutTarget } & { [Field in 'assetType' | Exclude<keyof RowsFields, keyof CountsFields>]?: never }

/** A request of a view that answers with a page of rows. */
export type TypedSearchRowsRequest = Exclude<TypedSearchRequest, { view: 'counts' }>

export type TypedSearchView = TypedSearchRequest['view']

export interface TypedSearchFacetValue {
  value: string
  count: number
}

/**
 * The response of the `datasets`, `studies` and `assets` views (section 7). `TRow` is the row of
 * the projection: the UI ticket that reads a projection defines it.
 */
export interface TypedSearchRowsResponse<TRow = Record<string, unknown>> {
  view: 'datasets' | 'studies' | 'assets'
  total: number
  page: TypedSearchPage
  results: TRow[]
  /** One entry for each facet key of the request. */
  facets?: Record<string, TypedSearchFacetValue[]>
}

/** The response of the `counts` view: a total for each tab, always all ten. */
export interface TypedSearchCountsResponse {
  view: 'counts'
  totals: Record<`${AssetType}`, number>
}

export type TypedSearchResponse<TRow = Record<string, unknown>> =
  | TypedSearchRowsResponse<TRow>
  | TypedSearchCountsResponse

/**
 * What `DataSet.searchTyped` returns. `found: false` is the 404 of a scope with a target: the DAC,
 * study or dataset does not exist, or the user cannot see it. A page shows it as "not found".
 */
export type TypedSearchResult<TRow = Record<string, unknown>> =
  | { found: true, response: TypedSearchResponse<TRow> }
  | { found: false, message: string }
