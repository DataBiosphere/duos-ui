import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS } from 'src/components/data_library/filterRegistry'
import { hasCrossedNumberRange, toTypedFilters, toTypedScope, toTypedSort } from 'src/components/data_library/typedSearchMapping'
import { getBrandedLibrary } from 'src/libs/libraryVersions'
import { FilterState, LibraryVersionNew, SortState } from 'src/types/library'

const library = (overrides: Partial<LibraryVersionNew> = {}): LibraryVersionNew => ({
  key: 'duos',
  title: 'DUOS Data Library',
  featured: true,
  order: 0,
  ...overrides,
})

const withFilters = (overrides: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTERS, ...overrides })

describe('toTypedScope', () => {
  it('sends the full library as null', () => {
    expect(toTypedScope(library())).toEqual({ library: null })
  })

  it('sends a brand without rules of its own as the full library', () => {
    const terra = getBrandedLibrary(undefined, undefined, 'terra')
    expect(toTypedScope(library({ key: 'terra', query: terra.query }))).toEqual({ library: null })
  })

  it('sends a branded library by its key, in lower case', () => {
    const nhgri = getBrandedLibrary(undefined, undefined, 'NHGRI')
    expect(toTypedScope(library({ key: 'NHGRI', query: nhgri.query }))).toEqual({ library: 'nhgri' })
  })

  it('sends the institution library by its key, not the institution of the browser', () => {
    const mine = getBrandedLibrary(42, 'Some University', 'myinstitution')
    const scope = toTypedScope(library({ key: 'myinstitution', query: mine.query }))

    expect(scope).toEqual({ library: 'myinstitution' })
    expect(JSON.stringify(scope)).not.toContain('42')
  })

  it('sends the Submissions page as owned by the user, without an ownership query', () => {
    const submissions = library({
      key: 'submissions-7',
      query: { bool: { should: [{ term: { createUserId: 7 } }] } },
      showAllControlled: true,
    })

    expect(toTypedScope(submissions)).toEqual({ ownedByMe: true })
  })

  it('sends no visibility rule for a researcher', () => {
    const scope = toTypedScope(library({ restrictToPublicVisibility: true }))

    expect(scope).toEqual({ library: null })
  })
})

describe('toTypedFilters', () => {
  it('sends no filter when none is set', () => {
    expect(toTypedFilters(EMPTY_FILTERS)).toEqual([])
  })

  it('sends each multi-select by its own key, with every value', () => {
    const filters = withFilters({
      dataType: ['WGS', 'RNA-seq'],
      dac: ['Broad DAC'],
      dataUseModifiers: ['NPU'],
      publicationJournal: ['Nature'],
    })

    expect(toTypedFilters(filters)).toEqual(expect.arrayContaining([
      { key: 'dataType', values: ['WGS', 'RNA-seq'] },
      { key: 'dac', values: ['Broad DAC'] },
      { key: 'dataUseModifiers', values: ['NPU'] },
      { key: 'publicationJournal', values: ['Nature'] },
    ]))
    expect(toTypedFilters(filters)).toHaveLength(4)
  })

  it('sends the instant approval choice as a boolean value', () => {
    expect(toTypedFilters(withFilters({ instantApproval: false }))).toEqual([
      { key: 'instantApproval', values: [false] },
    ])
  })

  it('sends a number range with one or two ends', () => {
    expect(toTypedFilters(withFilters({ participantCount: { min: 100 } }))).toEqual([
      { key: 'participantCount', gte: 100 },
    ])
    expect(toTypedFilters(withFilters({ biospecimenPostMortemInterval: { min: 0, max: 12 } }))).toEqual([
      { key: 'biospecimenPostMortemInterval', gte: 0, lte: 12 },
    ])
  })

  it('sends a date range from its own bounds', () => {
    expect(toTypedFilters(withFilters({ publicationPublishedDate: { before: '2024-12-31' } }))).toEqual([
      { key: 'publicationPublishedDate', lte: '2024-12-31' },
    ])
    expect(toTypedFilters(withFilters({ fundingDate: { startDate: '2020-01-01', endDate: '2022-01-01' } }))).toEqual([
      { key: 'fundingDate', gte: '2020-01-01', lte: '2022-01-01' },
    ])
  })

  it('leaves out a date bound that is not YYYY-MM-DD, which the server would refuse', () => {
    expect(toTypedFilters(withFilters({ publicationPublishedDate: { after: '2024-12' } }))).toEqual([])
    expect(toTypedFilters(withFilters({ ipFiledDate: { after: '2024-12', before: '2025-01-31' } }))).toEqual([
      { key: 'ipFiledDate', lte: '2025-01-31' },
    ])
  })

  it('leaves out a crossed range, which the server would refuse', () => {
    const filters = withFilters({
      participantCount: { min: 500, max: 10 },
      ipFiledDate: { after: '2025-01-01', before: '2020-01-01' },
    })

    expect(toTypedFilters(filters)).toEqual([])
  })

  it('leaves out a filter that was cleared', () => {
    const cleared = withFilters({ dac: [], instantApproval: undefined, participantCount: {}, presentationDate: { after: '' } })

    expect(toTypedFilters(cleared)).toEqual([])
  })
})

describe('toTypedSort', () => {
  it('sends a sort key of the view with its order', () => {
    expect(toTypedSort('datasets', { field: 'participantCount', order: 'desc' })).toEqual({ key: 'participantCount', order: 'desc' })
    expect(toTypedSort('studies', { field: 'datasetCount', order: 'desc' })).toEqual({ key: 'datasetCount', order: 'desc' })
  })

  it('sends no sort for a column the view cannot sort', () => {
    expect(toTypedSort('datasets', { field: 'datasetSubmitter', order: 'asc' })).toBeUndefined()
    expect(toTypedSort('studies', { field: 'datasetName', order: 'asc' })).toBeUndefined()
  })

  it('sends no order that is not asc or desc', () => {
    const sort = { field: 'datasetName', order: 'up' } as unknown as SortState
    expect(toTypedSort('datasets', sort)).toEqual({ key: 'datasetName' })
  })

  it('sends no sort when the grid has none', () => {
    expect(toTypedSort('datasets')).toBeUndefined()
  })
})

describe('hasCrossedNumberRange', () => {
  it('finds a number range whose bounds cross', () => {
    expect(hasCrossedNumberRange(withFilters({ participantCount: { min: 500, max: 10 } }))).toBe(true)
    expect(hasCrossedNumberRange(withFilters({ biospecimenPostMortemInterval: { min: 2, max: 1 } }))).toBe(true)
  })

  it('accepts a range with one end or with ends in order', () => {
    expect(hasCrossedNumberRange(withFilters({ participantCount: { min: 500 } }))).toBe(false)
    expect(hasCrossedNumberRange(withFilters({ participantCount: { min: 10, max: 10 } }))).toBe(false)
    expect(hasCrossedNumberRange(EMPTY_FILTERS)).toBe(false)
  })
})
