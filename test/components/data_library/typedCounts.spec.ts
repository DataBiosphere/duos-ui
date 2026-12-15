import { describe, expect, it, vi } from 'vitest'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { buildTypedCountsRequest, fetchTypedTabCounts, ZERO_TAB_COUNTS } from 'src/components/data_library/typedCounts'
import { DataSet } from 'src/libs/ajax/DataSet'
import { getBrandedLibrary } from 'src/libs/libraryVersions'
import { AssetType, LibraryVersionNew } from 'src/types/library'
import { TypedSearchRequest } from 'src/types/typedSearch'
import { loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchTyped: vi.fn() } }))

const fullLibrary: LibraryVersionNew = { key: 'duos', title: 'DUOS Data Library', featured: true, order: 0 }
const submissions: LibraryVersionNew = { ...fullLibrary, key: 'submissions', showAllControlled: true }

describe('buildTypedCountsRequest', () => {
  it('builds the request of the full library example', () => {
    expect(buildTypedCountsRequest(fullLibrary, EMPTY_FILTERS, ''))
      .toEqual(loadFixture('counts/4.1-library-no-search.json').request)
  })

  it('builds the request of the branded library example with search and filters', () => {
    const nhgri = { ...fullLibrary, key: 'nhgri', query: getBrandedLibrary(undefined, undefined, 'nhgri').query }
    const filters = { ...EMPTY_FILTERS, dataType: ['WGS'], modelLicense: ['mit'] }

    expect(buildTypedCountsRequest(nhgri, filters, 'cardiac'))
      .toEqual(loadFixture('counts/4.2-library-with-search-and-filters.json').request)
  })

  it('builds the request of the Submissions example', () => {
    expect(buildTypedCountsRequest(submissions, EMPTY_FILTERS, 'kidney'))
      .toEqual(loadFixture('counts/4.3-submissions.json').request)
  })
})

describe('fetchTypedTabCounts', () => {
  it('returns the total of each tab', async () => {
    const fixture = loadFixture('counts/4.2-library-with-search-and-filters.json')
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))

    const counts = await fetchTypedTabCounts(fixture.request as TypedSearchRequest)

    expect(counts[AssetType.STUDIES]).toBe(4)
    expect(counts[AssetType.DATASETS]).toBe(9)
    expect(counts[AssetType.BIOSPECIMENS]).toBe(30)
    expect(Object.keys(counts).sort()).toEqual(Object.values(AssetType).sort())
  })

  it('throws when the response has no totals', async () => {
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('studies/6.1-library-studies-tab.json')))

    await expect(fetchTypedTabCounts(buildTypedCountsRequest(fullLibrary, EMPTY_FILTERS, '')))
      .rejects.toThrow('The typed search returned no counts')
  })
})

describe('ZERO_TAB_COUNTS', () => {
  it('has every tab at zero', () => {
    expect(Object.keys(ZERO_TAB_COUNTS).sort()).toEqual(Object.values(AssetType).sort())
    expect(Object.values(ZERO_TAB_COUNTS).every(count => count === 0)).toBe(true)
  })
})
