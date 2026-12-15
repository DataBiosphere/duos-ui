import { describe, expect, it, vi } from 'vitest'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { buildTypedStudiesRequest, fetchTypedStudiesPage } from 'src/components/data_library/typedStudies'
import { DataSet } from 'src/libs/ajax/DataSet'
import { LibraryVersionNew } from 'src/types/library'
import { TypedSearchRowsRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

const fullLibrary: LibraryVersionNew = { key: 'duos', title: 'DUOS Data Library', featured: true, order: 0 }
const submissions: LibraryVersionNew = { ...fullLibrary, key: 'submissions', showAllControlled: true }

describe('buildTypedStudiesRequest', () => {
  it('builds the request of the Studies tab example', () => {
    const fixture = loadFixture('studies/6.1-library-studies-tab.json')
    const filters = { ...EMPTY_FILTERS, dataType: ['WGS'] }

    const request = buildTypedStudiesRequest(fullLibrary, filters, 'heart', { page: 0, pageSize: 12 }, { field: 'totalParticipants', order: 'desc' })

    expect(request).toEqual(fixture.request)
  })

  it('builds the request of the Submissions Studies table example', () => {
    const fixture = loadFixture('studies/6.2-submissions-studies-table.json')

    const request = buildTypedStudiesRequest(submissions, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }, { field: 'piName', order: 'asc' })

    expect(request).toEqual(fixture.request)
  })

  it('pages by offset and limit', () => {
    const request = buildTypedStudiesRequest(fullLibrary, EMPTY_FILTERS, '', { page: 3, pageSize: 12 })

    expect(request).toEqual({ view: 'studies', scope: { library: null }, page: { offset: 36, limit: 12 } })
  })

  it('drops an order by the custodian email in the library, where the server refuses it', () => {
    const sort = { field: 'dataCustodianEmail', order: 'asc' as const }

    expect(buildTypedStudiesRequest(fullLibrary, EMPTY_FILTERS, '', { page: 0, pageSize: 12 }, sort).sort).toBeUndefined()
    expect(buildTypedStudiesRequest(submissions, EMPTY_FILTERS, '', { page: 0, pageSize: 25 }, sort).sort)
      .toEqual({ key: 'dataCustodianEmail', order: 'asc' })
  })
})

describe('fetchTypedStudiesPage', () => {
  it('returns the study rows and the total, with no custodian email in the library projection', async () => {
    const fixture = loadFixture('studies/6.1-library-studies-tab.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const page = await fetchTypedStudiesPage(fixture.request as TypedSearchRowsRequest)

    expect(page.total).toBe(18)
    expect(page.aggregations).toEqual({})
    expect(page.items).toEqual([expect.objectContaining({
      studyId: 7,
      datasetCount: 3,
      totalParticipants: 4200,
      datasetIds: [101, 102, 105],
      dataCustodianEmail: [],
    })])
  })

  it('keeps the custodian email of the submission projection', async () => {
    const fixture = loadFixture('studies/6.2-submissions-studies-table.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const page = await fetchTypedStudiesPage(fixture.request as TypedSearchRowsRequest)

    expect(page.items).toEqual([expect.objectContaining({ dataCustodianEmail: ['custodian@example.org'] })])
  })

  it('gives each field that a row leaves out the default of the Elasticsearch rows', async () => {
    const fixture = loadFixture('studies/q6-library-researcher.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const page = await fetchTypedStudiesPage(fixture.request as TypedSearchRowsRequest)

    expect(page.items).toEqual([{
      studyId: 44,
      studyName: 'Kidney Function Study',
      studyDescription: '',
      piName: '',
      species: '',
      phenotype: '',
      dataCustodianEmail: [],
      dataTypes: [],
      dataUseCodes: [],
      accessTypes: [],
      datasetCount: 1,
      totalParticipants: 300,
      datasetIds: [],
      modelCount: 0,
      workspaceCount: 0,
    }])
  })

  it('throws when the response is not a studies page', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.1-library-datasets-tab.json')))

    await expect(fetchTypedStudiesPage(buildTypedStudiesRequest(fullLibrary, EMPTY_FILTERS, '', { page: 0, pageSize: 12 })))
      .rejects.toThrow('The typed search returned no studies page')
  })
})
