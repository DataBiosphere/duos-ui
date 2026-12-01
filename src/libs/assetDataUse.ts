import { AssetDataUseFields, AssetDataUseWire } from 'src/types/library'

/**
 * A dataset row calls its summary `dataUse`, and the shared chip reads it from there. An asset keeps
 * the raw object under that name so the registration form can send it back unchanged, so a row
 * takes the summary in its place. The raw object would render no chip at all, with no error.
 */
export const toAssetDataUseFields = (entry: AssetDataUseWire): AssetDataUseFields => ({
  accessManagement: entry.accessManagement ?? undefined,
  dataUse: entry.dataUseSummary ?? undefined,
})
