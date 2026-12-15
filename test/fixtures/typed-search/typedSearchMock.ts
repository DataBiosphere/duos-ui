/**
 * The typed search fixtures of consent (DT-4512), for tests only: a spec loads a fixture, and a mock
 * of `DataSet.searchTyped` answers with the response of that fixture. `SOURCE.md` says where the
 * fixtures come from. The plan is section 4.4 of `docs/plans/typed-search-client-plan.md`.
 *
 *     vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))
 *     vi.mocked(DataSet.searchTyped).mockImplementation(
 *       mockSearchTyped(loadFixture('datasets/1.1-library-datasets-tab.json')))
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { DataSet } from 'src/libs/ajax/DataSet'
import { AssetType } from 'src/types/library'
import type { TypedSearchRequest, TypedSearchResponse } from 'src/types/typedSearch'

/** The error body of consent. */
export interface ConsentErrorBody {
  message: string
  code: number
}

interface FixtureInfo {
  /** The path under this folder, for example `datasets/1.1-library-datasets-tab.json`. */
  path: string
  example: string
  source: string
  user: unknown
}

/**
 * One fixture. The request of a 400 breaks the contract on purpose, so it is `unknown`; a 403 is a
 * valid request that the role of the user may not send.
 */
export type TypedSearchFixture =
  | FixtureInfo & { status: 200, request: TypedSearchRequest, body: TypedSearchResponse }
  | FixtureInfo & { status: 403 | 404, request: TypedSearchRequest, body: ConsentErrorBody }
  | FixtureInfo & { status: 400, request: unknown, body: ConsentErrorBody }

export const FIXTURE_STATUSES: readonly number[] = [200, 400, 403, 404]

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const isListOf = (value: unknown, test: (item: unknown) => boolean): boolean => Array.isArray(value) && value.every(test)

const isString = (value: unknown): value is string => typeof value === 'string'

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

const isRangeEnd = (value: unknown): boolean => value === undefined || isString(value) || isNumber(value)

/** The scopes of each view, and the type of the value of each scope (`src/types/typedSearch.ts`). */
const SCOPE_VALUE: Record<string, (value: unknown) => boolean> = {
  library: value => value === null || isString(value),
  ownedByMe: value => value === true,
  dacIds: value => isListOf(value, isNumber),
  studyId: isNumber,
  datasetIds: value => isListOf(value, isNumber),
  datasetIdentifiers: value => isListOf(value, isString),
}

const VIEW_SCOPES: Record<string, readonly string[]> = {
  datasets: Object.keys(SCOPE_VALUE),
  studies: ['library', 'ownedByMe', 'studyId'],
  assets: ['library', 'ownedByMe'],
  counts: ['library', 'ownedByMe'],
}

const COUNTS_FIELDS = ['view', 'scope', 'search', 'filters']
const ROWS_FIELDS = [...COUNTS_FIELDS, 'facets', 'sort', 'page', 'projection']
const VIEW_FIELDS: Record<string, readonly string[]> = {
  datasets: ROWS_FIELDS,
  studies: ROWS_FIELDS,
  assets: [...ROWS_FIELDS, 'assetType'],
  counts: COUNTS_FIELDS,
}

const isFilter = (filter: unknown): boolean => {
  if (!isObject(filter) || !isString(filter.key)) return false
  if (filter.values !== undefined) {
    const lists = isListOf(filter.values, isString) || isListOf(filter.values, isBoolean)
    return lists && filter.gte === undefined && filter.lte === undefined
  }
  return (filter.gte !== undefined || filter.lte !== undefined) && isRangeEnd(filter.gte) && isRangeEnd(filter.lte)
}

const isFacet = (facet: unknown): boolean =>
  isObject(facet) && isString(facet.key) && (facet.size === undefined || isNumber(facet.size))

const isSort = (sort: unknown): boolean =>
  isObject(sort) && isString(sort.key) && (sort.order === undefined || sort.order === 'asc' || sort.order === 'desc')

const isPage = (page: unknown): boolean =>
  isObject(page) && (page.offset === undefined || isNumber(page.offset)) && (page.limit === undefined || isNumber(page.limit))

/** The fields other than `view` and `scope`, and the test of each value. */
const FIELD_VALUE: Record<string, (value: unknown) => boolean> = {
  assetType: isString,
  search: isString,
  filters: value => isListOf(value, isFilter),
  facets: value => isListOf(value, isFacet),
  sort: isSort,
  page: isPage,
  projection: isString,
}

/**
 * Why `request` is not a `TypedSearchRequest`, or an empty list if it is one: a known view, one
 * scope that the view accepts, only the fields that the view accepts, and a value of the right type
 * in each field. The rules that only the server knows (the keys of the registry, the limits, the
 * projections of a role) are not checked.
 */
export const requestProblems = (request: unknown): string[] => {
  if (!isObject(request)) return ['the request is not an object']
  const view = request.view
  if (!isString(view) || !Object.hasOwn(VIEW_FIELDS, view)) return [`unknown view: ${String(view)}`]
  const problems: string[] = []
  const scope = request.scope
  const scopeKeys = isObject(scope) ? Object.keys(scope) : []
  if (!isObject(scope) || scopeKeys.length !== 1) {
    problems.push(`the scope must have one key, not ${scopeKeys.length}`)
  }
  else if (!VIEW_SCOPES[view].includes(scopeKeys[0])) {
    problems.push(`the ${view} view does not accept the ${scopeKeys[0]} scope`)
  }
  else if (!SCOPE_VALUE[scopeKeys[0]](scope[scopeKeys[0]])) {
    problems.push(`the value of the ${scopeKeys[0]} scope has the wrong type`)
  }
  for (const [field, value] of Object.entries(request)) {
    if (!VIEW_FIELDS[view].includes(field)) problems.push(`the ${view} view does not accept ${field}`)
    else if (field in FIELD_VALUE && !FIELD_VALUE[field](value)) problems.push(`${field} has the wrong type`)
  }
  if (view === 'assets' && request.assetType === undefined) problems.push('the assets view needs assetType')
  return problems
}

const isFacetValues = (values: unknown): boolean =>
  isListOf(values, value => isObject(value) && isString(value.value) && isNumber(value.count))

const ASSET_TYPES: readonly string[] = Object.values(AssetType)

/**
 * Why `body` is not the response of `view`, or an empty list: `total`, `page`, `results` and each
 * facet as a list of `value` and `count`; or, for `counts`, exactly the ten totals of `AssetType`.
 */
export const responseProblems = (view: string, body: unknown): string[] => {
  if (!isObject(body)) return ['the body is not an object']
  if (body.view !== view) return [`the body is for the ${String(body.view)} view, not ${view}`]
  if (view === 'counts') {
    const totals = isObject(body.totals) ? body.totals : {}
    const keys = Object.keys(totals).sort()
    const problems = keys.join() === [...ASSET_TYPES].sort().join() ? [] : [`the totals are ${keys.join(', ')}`]
    return Object.values(totals).every(isNumber) ? problems : [...problems, 'a total is not a number']
  }
  const problems: string[] = []
  if (!isNumber(body.total)) problems.push('total is not a number')
  if (!isObject(body.page) || !isNumber(body.page.offset) || !isNumber(body.page.limit)) problems.push('page needs offset and limit')
  if (!isListOf(body.results, isObject)) problems.push('results is not a list of rows')
  if (body.facets !== undefined && !(isObject(body.facets) && Object.values(body.facets).every(isFacetValues))) {
    problems.push('a facet is not a list of value and count')
  }
  return problems
}

const isConsentErrorBody = (body: unknown, status: number): body is ConsentErrorBody =>
  isObject(body) && isString(body.message) && body.code === status

/**
 * A fixture from its parsed file. Throws for a file that this module cannot classify: a status that
 * is not one of `FIXTURE_STATUSES`, a request of a 200, a 403 or a 404 that is not a
 * `TypedSearchRequest`, or a body that does not fit the status.
 */
export const parseFixture = (path: string, file: unknown): TypedSearchFixture => {
  const fail = (reason: string): never => {
    throw new Error(`${path}: ${reason}`)
  }
  if (!isObject(file) || !isObject(file.response)) return fail('no response')
  const { status, body } = file.response
  if (!isNumber(status) || !FIXTURE_STATUSES.includes(status)) return fail(`the status ${String(status)} is not one of ${FIXTURE_STATUSES.join(', ')}`)
  const info = { path, example: String(file.example), source: String(file.source), user: file.user }
  if (status !== 400) {
    const problems = requestProblems(file.request)
    if (problems.length > 0) fail(`the request is not a TypedSearchRequest: ${problems.join('; ')}`)
  }
  if (status === 200) {
    const request = file.request as TypedSearchRequest
    const problems = responseProblems(request.view, body)
    if (problems.length > 0) fail(`the body is not a response of the ${request.view} view: ${problems.join('; ')}`)
    return { ...info, status, request, body: body as TypedSearchResponse }
  }
  if (!isConsentErrorBody(body, status)) return fail(`the body is not a consent error body with code ${status}`)
  if (status === 400) return { ...info, status, request: file.request, body }
  return { ...info, status: status as 403 | 404, request: file.request as TypedSearchRequest, body }
}

/** The path of each fixture file under this folder, sorted. */
export const fixturePaths = (): string[] =>
  readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
    .filter(path => path.endsWith('.json'))
    .map(path => path.split(sep).join('/'))
    .sort()

/** The fixture at `path` under this folder, for example `datasets/1.1-library-datasets-tab.json`. */
export const loadFixture = (path: string): TypedSearchFixture =>
  parseFixture(path, JSON.parse(readFileSync(join(__dirname, path), 'utf8')))

/** The error that the fetch adapter throws for an error status (`throwResponseError`). */
export const adapterError = (status: number, body: ConsentErrorBody): Error & { response: { status: number, data: ConsentErrorBody } } =>
  Object.assign(new Error(body.message), { response: { status, data: body } })

// The rule of `DataSet.searchTyped` for a 404 that means "not found" (plan, section 4.2).
const UNMATCHED_PATH_MESSAGE = 'Unable to find requested path:'
const TARGET_SCOPES = ['dacIds', 'studyId', 'datasetIds', 'datasetIdentifiers']
const isNotFound = (request: TypedSearchRequest, body: ConsentErrorBody): boolean =>
  TARGET_SCOPES.some(key => (request.scope as Record<string, unknown>)[key] !== undefined)
  && !body.message.startsWith(UNMATCHED_PATH_MESSAGE)

/**
 * A stand-in for `DataSet.searchTyped` that answers each call as the method answers the response of
 * `fixture`: the body of a 200 as `{ found: true }`, a 404 as `{ found: false }` with the message of
 * the fixture when the request of the call has a scope with a target, and any other error as the
 * error of the fetch adapter. An aborted call rejects with the reason of its signal, as `fetch`
 * does. The mock does not call `reportError`.
 */
export const mockSearchTyped = (fixture: TypedSearchFixture): typeof DataSet.searchTyped =>
  (async (request: TypedSearchRequest, options: { signal?: AbortSignal } = {}) => {
    if (options.signal?.aborted) throw options.signal.reason
    if (fixture.status === 200) return { found: true, response: fixture.body }
    if (fixture.status === 404 && isNotFound(request, fixture.body)) return { found: false, message: fixture.body.message }
    throw adapterError(fixture.status, fixture.body)
  }) as typeof DataSet.searchTyped

/**
 * The fixture with a `total` equal to the rows it shows. An example shows a few rows of a larger
 * total, so a caller that reads every page would otherwise ask again for the rows it lacks.
 */
export const asWholeResult = (fixture: TypedSearchFixture): TypedSearchFixture =>
  fixture.status === 200 && 'results' in fixture.body
    ? { ...fixture, body: { ...fixture.body, total: fixture.body.results.length } }
    : fixture
