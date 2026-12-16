/**
 * The rows of the `assets` view (`typed-search-assets-registry.md`, section 2) as the rows of each
 * asset tab. Each type reads its row with the builder its Elasticsearch rows use, so both paths trim,
 * wrap and fill the same fields.
 */
import { toBiospecimenRow } from 'src/components/data_library/assets/biospecimenAsset'
import { toClinicalTrialRow } from 'src/components/data_library/assets/clinicalTrialAsset'
import { LibraryRow } from 'src/components/data_library/assets/definition'
import { toFundingResourceRow } from 'src/components/data_library/assets/fundingResourceAsset'
import { toIntellectualPropertyRow } from 'src/components/data_library/assets/intellectualPropertyAsset'
import { toModelRow } from 'src/components/data_library/assets/modelAsset'
import { toPresentationRow } from 'src/components/data_library/assets/presentationAsset'
import { toPublicationRow } from 'src/components/data_library/assets/publicationAsset'
import { toWorkspaceRow } from 'src/components/data_library/assets/workspaceAsset'
import {
  PartialBiospecimenAsset,
  PartialClinicalTrialAsset,
  PartialFundingResourceAsset,
  PartialIntellectualPropertyAsset,
  PartialModelAsset,
  PartialPresentationAsset,
  PartialPublicationAsset,
  PartialWorkspaceAsset,
} from 'src/types/elastic'
import { AssetType } from 'src/types/library'

/** The fields that every row of the `assets` view has. */
export interface TypedAssetRow {
  studyId: number
  studyName?: string
  /** `id:<record id>` or `pos:<position in the study's list>` (registry section 1). */
  assetKey: string
  [field: string]: unknown
}

/** The position of a `pos:` row, which the Elasticsearch rows use in the fallback row id. */
const positionOf = (assetKey: string): number => (assetKey.startsWith('pos:') ? Number(assetKey.slice(4)) : 0)

/** The server returns the derived data use summary as `dataUse`; the entry calls it `dataUseSummary`. */
const withDataUseSummary = (row: TypedAssetRow) => ({ ...row, dataUseSummary: row.dataUse })

export const fromTypedAssetRow = (assetType: AssetType, row: TypedAssetRow): LibraryRow => {
  const studyName = row.studyName ?? ''
  const position = positionOf(row.assetKey)
  switch (assetType) {
    case AssetType.MODELS:
      return toModelRow(withDataUseSummary(row) as unknown as PartialModelAsset & { modelId: number }, row.studyId, studyName)
    case AssetType.WORKSPACES:
      return toWorkspaceRow(withDataUseSummary(row) as unknown as PartialWorkspaceAsset & { workspaceId: number }, row.studyId, studyName)
    case AssetType.BIOSPECIMENS:
      return toBiospecimenRow(row as unknown as PartialBiospecimenAsset & { biospecimenId: number }, row.studyId, studyName)
    case AssetType.CLINICAL_TRIALS:
      return toClinicalTrialRow(row as unknown as PartialClinicalTrialAsset, row.studyId, studyName, position)
    case AssetType.PUBLICATIONS:
      return toPublicationRow(row as unknown as PartialPublicationAsset, row.studyId, studyName, position)
    case AssetType.PRESENTATIONS:
      return toPresentationRow(row as unknown as PartialPresentationAsset, row.studyId, studyName, position)
    case AssetType.INTELLECTUAL_PROPERTY:
      return toIntellectualPropertyRow(row as unknown as PartialIntellectualPropertyAsset, row.studyId, studyName, position)
    case AssetType.FUNDING_RESOURCES:
      return toFundingResourceRow(row as unknown as PartialFundingResourceAsset, row.studyId, studyName, position)
    default:
      throw new Error(`The ${assetType} tab has no asset rows`)
  }
}
