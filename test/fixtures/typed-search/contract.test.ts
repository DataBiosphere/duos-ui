import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPost, reportError } from 'src/libs/ajax/fetchAdapter'
import { DataSet } from 'src/libs/ajax/DataSet'
import { extractError } from 'src/utils/ErrorUtils'
import type { TypedSearchRequest } from 'src/types/typedSearch'
import { adapterError, fixturePaths, loadFixture, mockSearchTyped, parseFixture, requestProblems, responseProblems } from './typedSearchMock'
import type { TypedSearchFixture } from './typedSearchMock'

vi.mock('src/libs/config', () => ({
  Config: { getApiUrl: vi.fn(async () => 'https://consent.test'), authOpts: vi.fn(() => ({})) },
}))

vi.mock('src/libs/ajax/fetchAdapter', () => ({
  fetchGet: vi.fn(),
  fetchPost: vi.fn(),
  fetchDelete: vi.fn(),
  fetchMultipart: vi.fn(),
  reportError: vi.fn(),
}))

vi.mock('src/utils/FileDownload', () => ({ fileDownload: vi.fn() }))

// The 400 fixtures whose request breaks a rule that the client can check (plan, section 4.4). The
// other 400 fixtures break rules that only the server knows.
const REJECTED_BY_THE_CLIENT = [
  'assets/errors/dac-scope.json',
  'assets/errors/no-asset-type.json',
  'counts/errors/asset-type.json',
  'counts/errors/facets.json',
  'counts/errors/page.json',
  'counts/errors/study-scope.json',
  'datasets/errors/asset-type-on-datasets.json',
  'datasets/errors/two-scope-keys.json',
  'studies/errors/asset-type-on-studies.json',
  'studies/errors/dac-scope.json',
]

// A request of a 400 fixture goes to the method through a cast: it breaks the contract on purpose.
const requestOf = (fixture: TypedSearchFixture) => fixture.request as TypedSearchRequest

/** What a call gives: its result, or the error that it throws. */
const outcome = (call: Promise<unknown>): Promise<{ result?: unknown, error?: unknown }> =>
  call.then(result => ({ result }), (error: unknown) => ({ error }))

const answer = (fixture: TypedSearchFixture) => {
  if (fixture.status === 200) vi.mocked(fetchPost).mockResolvedValue({ data: fixture.body })
  else vi.mocked(fetchPost).mockRejectedValue(adapterError(fixture.status, fixture.body))
}

describe('the typed search fixtures of consent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has a fixture of each status', () => {
    const statuses = new Set(fixturePaths().map(path => loadFixture(path).status))

    expect([...statuses].sort()).toEqual([200, 400, 403, 404])
  })

  it.each(fixturePaths())('%s: searchTyped sends the request and answers as the contract says', async (path) => {
    const fixture = loadFixture(path)
    answer(fixture)

    const { result, error } = await outcome(DataSet.searchTyped(requestOf(fixture)))

    expect(fetchPost).toHaveBeenCalledWith('https://consent.test/api/search', fixture.request, expect.anything())
    if (fixture.status === 200) {
      expect(result).toEqual({ found: true, response: fixture.body })
    }
    else if (fixture.status === 404) {
      expect(result).toEqual({ found: false, message: fixture.body.message })
      expect(reportError).not.toHaveBeenCalled()
    }
    else {
      expect(result).toBeUndefined()
      expect(extractError(error)).toBe(fixture.body.message)
      expect((error as { response: { status: number } }).response.status).toBe(fixture.status)
    }
  })

  it.each(fixturePaths())('%s: the mock answers as searchTyped does', async (path) => {
    const fixture = loadFixture(path)
    answer(fixture)

    const fromMethod = await outcome(DataSet.searchTyped(requestOf(fixture)))
    const fromMock = await outcome(mockSearchTyped(fixture)(requestOf(fixture)))

    expect(fromMock).toEqual(fromMethod)
  })

  it('rejects the requests of exactly the 400 fixtures that break a rule of the client', () => {
    const rejected = fixturePaths().filter(path => requestProblems(loadFixture(path).request).length > 0)

    expect(rejected).toEqual(REJECTED_BY_THE_CLIENT)
    for (const path of rejected) expect(loadFixture(path).status).toBe(400)
  })
})

describe('the typed search mock', () => {
  it('answers a 404 to a request without a target as searchTyped does: it throws', async () => {
    const fixture = loadFixture('datasets/1.8-dataset-page-unknown.json')
    const library: TypedSearchRequest = { view: 'datasets', scope: { library: null } }
    answer(fixture)

    const fromMethod = await outcome(DataSet.searchTyped(library))
    const fromMock = await outcome(mockSearchTyped(fixture)(library))

    expect(fromMethod.error).toBeDefined()
    expect(fromMock).toEqual(fromMethod)
  })

  it('rejects with the reason of an aborted signal, as fetch does', async () => {
    const controller = new AbortController()
    controller.abort()
    const fixture = loadFixture('datasets/1.1-library-datasets-tab.json')

    await expect(mockSearchTyped(fixture)(requestOf(fixture), { signal: controller.signal })).rejects.toBe(controller.signal.reason)
  })
})

describe('parseFixture', () => {
  const file = (status: number, request: unknown, body: unknown) => ({ example: 'e', source: 's', user: {}, request, response: { status, body } })
  const library: TypedSearchRequest = { view: 'datasets', scope: { library: null } }

  it.each([
    ['a status that is not a fixture status', file(500, library, { message: 'Search failed', code: 500 }), /the status 500/],
    ['a 403 with a request that is not typed', file(403, { view: 'counts', scope: { studyId: 1 } }, { message: 'No', code: 403 }), /not a TypedSearchRequest/],
    ['a 404 without the consent error body', file(404, library, { error: 'Not Found' }), /consent error body/],
    ['a 200 with a body of another view', file(200, library, { view: 'studies', total: 0, page: { offset: 0, limit: 1 }, results: [] }), /studies view/],
  ])('refuses %s', (_name, content, reason) => {
    expect(() => parseFixture('x.json', content)).toThrow(reason)
  })

  it('names a view that is a property of every object as unknown', () => {
    expect(requestProblems({ view: 'constructor', scope: { library: null } })).toEqual(['unknown view: constructor'])
  })
})

describe('responseProblems', () => {
  it('needs exactly the ten totals of the counts view', () => {
    const totals = { studies: 1, datasets: 1, models: 1, workspaces: 1, clinical_trials: 1, biospecimens: 1, publications: 1, presentations: 1, intellectual_properties: 1 }

    expect(responseProblems('counts', { view: 'counts', totals })).toHaveLength(1)
    expect(responseProblems('counts', { view: 'counts', totals: { ...totals, funding_resources: 1 } })).toEqual([])
  })

  it('needs each facet as a list of value and count', () => {
    const body = { view: 'datasets', total: 0, page: { offset: 0, limit: 1 }, results: [], facets: { dataUse: [{ value: 'GRU' }] } }

    expect(responseProblems('datasets', body)).toEqual(['a facet is not a list of value and count'])
  })
})
