import { AccessManagement, AssetDataUseFields, AssetDataUseWire } from 'src/types/library'
import { AccessManagementType, DataUseSummary, DataUseTerm } from 'src/types/model'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

// The chip calls string methods on both fields, so a number in either one throws
const isTerm = (value: unknown): boolean =>
  isObject(value)
  && typeof value.code === 'string'
  && (value.description === undefined || value.description === null || typeof value.description === 'string')

const isTermList = (value: unknown): boolean => Array.isArray(value) && value.every(isTerm)

/**
 * Before Consent validated these entries, a client could store any key on one, and an index that
 * has not been rebuilt still holds it. The chip reads the terms in the grid's value getter, and
 * nothing catches a render error, so a summary of another shape would blank the whole page.
 */
const isSummary = (value: unknown): value is DataUseSummary => {
  if (!isObject(value)) {
    return false
  }
  const { primary, secondary } = value
  return isTermList(primary) && (secondary === undefined || secondary === null || isTermList(secondary))
}

const ACCESS_MANAGEMENT_VALUES: readonly unknown[] = Object.values(AccessManagement)

// The pill renders the value as its label, and React throws on an object child
const isAccessManagement = (value: unknown): value is AccessManagementType =>
  ACCESS_MANAGEMENT_VALUES.includes(value)

/** Consent passes entries that are not objects through unchanged, as legacy data can hold them. */
export const isAssetEntry = (value: unknown): value is AssetDataUseWire =>
  isObject(value) && !Array.isArray(value)

/**
 * A dataset row calls its summary `dataUse`, and the shared chip reads it from there. An asset keeps
 * the raw object under that name so the registration form can send it back unchanged, so a row
 * takes the summary in its place. The raw object would render no chip at all, with no error.
 */
export const toAssetDataUseFields = (entry: AssetDataUseWire): AssetDataUseFields => ({
  accessManagement: isAccessManagement(entry.accessManagement) ? entry.accessManagement : undefined,
  dataUse: isSummary(entry.dataUseSummary) ? entry.dataUseSummary : undefined,
})

export interface AssetDataUseFilters {
  accessManagement: string[]
  dataUse: string[]
  dataUseModifiers: string[]
}

const hasAnyCode = (terms: DataUseTerm[] | undefined, codes: string[]) =>
  codes.length === 0 || (terms ?? []).some(term => codes.includes(term.code))

/** Each list matches any of its values, and the lists combine with AND, like the dataset filters. */
export const matchesAssetDataUseFilters = (row: AssetDataUseFields, filters: AssetDataUseFilters): boolean =>
  (filters.accessManagement.length === 0 || (row.accessManagement !== undefined && filters.accessManagement.includes(row.accessManagement)))
  && hasAnyCode(row.dataUse?.primary, filters.dataUse)
  && hasAnyCode(row.dataUse?.secondary, filters.dataUseModifiers)
