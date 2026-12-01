import { describe, expect, it } from 'vitest'
import { toAssetDataUseFields } from 'src/libs/assetDataUse'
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
  ])('drops a summary when %s', (_case, dataUseSummary) => {
    const fields = toAssetDataUseFields({ dataUseSummary } as unknown as AssetDataUseWire)
    expect(fields.dataUse).toBeUndefined()
  })

  it('keeps a summary that has no secondary terms', () => {
    const primaryOnly = { primary: summary.primary }
    expect(toAssetDataUseFields({ dataUseSummary: primaryOnly }).dataUse).toEqual(primaryOnly)
  })
})
