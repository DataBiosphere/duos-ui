import { describe, expect, it } from 'vitest'
import { matchesAssetDataUseFilters, toAssetDataUseFields } from 'src/libs/assetDataUse'
import { AssetDataUseWire } from 'src/types/library'

const summary = {
  primary: [{ code: 'HMB', description: 'Health/medical/biomedical research' }],
  secondary: [{ code: 'NPU', description: 'Not-for-profit use only' }],
}

describe('toAssetDataUseFields', () => {
  it('puts the summary in dataUse, not the raw DataUse', () => {
    const fields = toAssetDataUseFields({ accessManagement: 'open', dataUse: { hmbResearch: true }, dataUseSummary: summary })
    expect(fields).toEqual({ accessManagement: 'open', dataUse: summary })
  })

  it('turns null values into empty fields', () => {
    expect(toAssetDataUseFields({ accessManagement: null, dataUseSummary: null })).toEqual({ accessManagement: undefined, dataUse: undefined })
  })

  /**
   * Before Consent validated these entries, a client could store any key on one, and an index
   * that has not been rebuilt still holds it. The chip calls map on the term lists, so a summary
   * of another shape would throw in the grid's value getter and take down the whole grid.
   */
  it.each([
    ['primary is not a list', { primary: 'HMB' }],
    ['secondary is not a list', { primary: [], secondary: { code: 'NPU' } }],
    ['the summary is not an object', 'HMB'],
    ['a term is not an object', { primary: [null] }],
    ['a description is not a string', { primary: [{ code: 'DS', description: 7 }] }],
    ['a code is not a string', { primary: [], secondary: [{ code: 1 }, { code: 2 }] }],
  ])('drops a summary when %s', (_case, dataUseSummary) => {
    const fields = toAssetDataUseFields({ dataUseSummary } as unknown as AssetDataUseWire)
    expect(fields.dataUse).toBeUndefined()
  })

  it('keeps a term whose description is null', () => {
    const noDescription = { primary: [{ code: 'GRU', description: null }] }
    const fields = toAssetDataUseFields({ dataUseSummary: noDescription } as unknown as AssetDataUseWire)
    expect(fields.dataUse).toEqual(noDescription)
  })

  // The pill renders the value as its label, and React throws on an object child
  it.each([
    ['an object', { value: 'open' }],
    ['an unknown string', 'Open'],
    ['a number', 7],
  ])('drops an access management value that is %s', (_case, accessManagement) => {
    const fields = toAssetDataUseFields({ accessManagement } as unknown as AssetDataUseWire)
    expect(fields.accessManagement).toBeUndefined()
  })

  it('keeps a summary that has no secondary terms', () => {
    const primaryOnly = { primary: summary.primary }
    expect(toAssetDataUseFields({ dataUseSummary: primaryOnly }).dataUse).toEqual(primaryOnly)
  })
})

describe('matchesAssetDataUseFilters', () => {
  const none = { accessManagement: [], dataUse: [], dataUseModifiers: [] }
  const row = { accessManagement: 'controlled' as const, dataUse: summary }

  it('matches every row when no filter is set, including one without data use', () => {
    expect(matchesAssetDataUseFilters(row, none)).toBe(true)
    expect(matchesAssetDataUseFilters({}, none)).toBe(true)
  })

  it.each([
    ['access management', { accessManagement: ['open', 'controlled'] }, true],
    ['access management', { accessManagement: ['open'] }, false],
    ['a primary code', { dataUse: ['GRU', 'HMB'] }, true],
    ['a primary code', { dataUse: ['GRU'] }, false],
    ['a modifier', { dataUseModifiers: ['NPU'] }, true],
    ['a modifier', { dataUseModifiers: ['PUB'] }, false],
  ])('filters by %s (%j matches: %s)', (_name, filters, expected) => {
    expect(matchesAssetDataUseFilters(row, { ...none, ...filters })).toBe(expected)
  })

  it('combines the filters with AND', () => {
    expect(matchesAssetDataUseFilters(row, { accessManagement: ['controlled'], dataUse: ['HMB'], dataUseModifiers: ['PUB'] })).toBe(false)
    expect(matchesAssetDataUseFilters(row, { accessManagement: ['controlled'], dataUse: ['HMB'], dataUseModifiers: ['NPU'] })).toBe(true)
  })

  it('leaves out a row without data use or access management once a filter is set', () => {
    expect(matchesAssetDataUseFilters({}, { ...none, accessManagement: ['open'] })).toBe(false)
    expect(matchesAssetDataUseFilters({}, { ...none, dataUse: ['HMB'] })).toBe(false)
    expect(matchesAssetDataUseFilters({ dataUse: { primary: [] } }, { ...none, dataUseModifiers: ['NPU'] })).toBe(false)
  })
})
