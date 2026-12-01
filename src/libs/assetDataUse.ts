import { AssetDataUseFields, AssetDataUseWire } from 'src/types/library'
import { DataUseSummary } from 'src/types/model'

const isTermList = (value: unknown): boolean =>
  Array.isArray(value) && value.every(term => typeof term === 'object' && term !== null)

/**
 * Before Consent validated these entries, a client could store any key on one, and an index that
 * has not been rebuilt still holds it. The chip maps over the term lists in the grid's value
 * getter, so a summary of another shape would take down the whole grid, not one cell.
 */
const isSummary = (value: unknown): value is DataUseSummary => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const { primary, secondary } = value as Partial<Record<keyof DataUseSummary, unknown>>
  return isTermList(primary) && (secondary === undefined || secondary === null || isTermList(secondary))
}

/**
 * A dataset row calls its summary `dataUse`, and the shared chip reads it from there. An asset keeps
 * the raw object under that name so the registration form can send it back unchanged, so a row
 * takes the summary in its place. The raw object would render no chip at all, with no error.
 */
export const toAssetDataUseFields = (entry: AssetDataUseWire): AssetDataUseFields => ({
  accessManagement: entry.accessManagement ?? undefined,
  dataUse: isSummary(entry.dataUseSummary) ? entry.dataUseSummary : undefined,
})
