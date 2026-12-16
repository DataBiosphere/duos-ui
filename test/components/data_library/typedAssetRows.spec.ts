import { describe, expect, it } from 'vitest'
import { fromTypedAssetRow, TypedAssetRow } from 'src/components/data_library/typedAssetRows'
import { AssetType } from 'src/types/library'
import { TypedSearchRowsResponse } from 'src/types/typedSearch'
import { loadFixture } from '../../fixtures/typed-search/typedSearchMock'

const firstRow = (path: string): TypedAssetRow =>
  (loadFixture(path).body as TypedSearchRowsResponse<TypedAssetRow>).results[0]

describe('fromTypedAssetRow', () => {
  it('reads a model row, with the data use summary the server derives', () => {
    expect(fromTypedAssetRow(AssetType.MODELS, firstRow('assets/1.1-models-tab.json'))).toEqual({
      modelId: 45,
      studyId: 7,
      studyName: 'Heart Study',
      duosIdentifier: 'DUOS-M-000045',
      name: 'Arrhythmia Classifier',
      description: 'Classifies ECG traces.',
      url: 'https://example.org/models/45',
      format: 'ONNX',
      license: 'MIT',
      cloud: ['GCP'],
      trainedOnDatasets: ['DUOS-000101'],
      maintainer: { name: 'Example Maintainer', email: 'maintainer@example.org' },
      tags: ['cardiology'],
      accessManagement: 'controlled',
      dataUse: { primary: [{ code: 'GRU', description: 'General research use' }], secondary: [] },
    })
  })

  it('reads a workspace row and fills the fields it leaves out', () => {
    expect(fromTypedAssetRow(AssetType.WORKSPACES, firstRow('assets/workspaces-tab.json'))).toEqual(expect.objectContaining({
      workspaceId: 12,
      studyId: 7,
      platform: 'Terra',
      tools: ['Jupyter'],
      description: '',
      tags: [],
      accessManagement: 'controlled',
      dataUse: { primary: [{ code: 'GRU', description: 'General research use' }], secondary: [] },
    }))
  })

  it('reads a biospecimen row and fills a missing value as the Elasticsearch rows do', () => {
    expect(fromTypedAssetRow(AssetType.BIOSPECIMENS, firstRow('assets/1.5-biospecimens-tab.json'))).toEqual(expect.objectContaining({
      biospecimenId: 301,
      sampleId: 'S-0001',
      studyId: 11,
      studyName: 'Tissue Study',
      specimenType: 'BLOOD',
      postMortemInterval: { value: 6, unit: 'HOURS' },
      pathology: '',
      optionalDataUse: '',
    }))
  })

  it('keeps the own id of a clinical trial', () => {
    expect(fromTypedAssetRow(AssetType.CLINICAL_TRIALS, firstRow('assets/1.4-clinical-trials-tab.json'))).toEqual(expect.objectContaining({
      clinicalTrialId: 'CT-1',
      title: 'Heart rhythm trial',
      status: 'Recruiting',
      tags: [],
    }))
  })

  it('reads a publication row with its author names', () => {
    expect(fromTypedAssetRow(AssetType.PUBLICATIONS, firstRow('assets/1.3-publications-tab.json'))).toEqual(expect.objectContaining({
      publicationId: 'PUB-2',
      authorNames: ['Example Author'],
      citation: true,
      journal: 'Nature Genetics',
    }))
  })

  it('gives a presentation without its own id the row id of its position, as the Elasticsearch rows do', () => {
    expect(fromTypedAssetRow(AssetType.PRESENTATIONS, firstRow('assets/1.6-submissions-presentations-tab.json'))).toEqual(expect.objectContaining({
      presentationId: '7-0',
      title: 'Cohort overview',
      citation: false,
      format: 'Poster',
    }))
  })

  it('uses the position of the asset key for that row id', () => {
    const row = { studyId: 9, studyName: 'Lung Study', assetKey: 'pos:3', title: 'Talk' }

    expect(fromTypedAssetRow(AssetType.PRESENTATIONS, row)).toEqual(expect.objectContaining({ presentationId: '9-3' }))
  })

  it('reads an intellectual property row', () => {
    expect(fromTypedAssetRow(AssetType.INTELLECTUAL_PROPERTY, firstRow('assets/intellectual-property-tab.json'))).toEqual(expect.objectContaining({
      ipId: 'IP-1',
      type: 'Patent',
      filingDate: '2021-04-01',
      url: '',
    }))
  })

  it('reads a funding resource row', () => {
    expect(fromTypedAssetRow(AssetType.FUNDING_RESOURCES, firstRow('assets/funding-resources-tab.json'))).toEqual(expect.objectContaining({
      fundingId: 'R01-0001',
      studyId: 9,
      funderName: 'NIH',
      tags: [],
    }))
  })

  it.each([
    AssetType.CLINICAL_TRIALS,
    AssetType.PUBLICATIONS,
    AssetType.PRESENTATIONS,
    AssetType.INTELLECTUAL_PROPERTY,
    AssetType.FUNDING_RESOURCES,
  ])('wraps the tags of a %s row that an older registration holds as one text', (assetType) => {
    const row = { studyId: 9, studyName: 'Lung Study', assetKey: 'pos:0', tags: 'cardiology' }

    expect(fromTypedAssetRow(assetType, row)).toEqual(expect.objectContaining({ tags: ['cardiology'] }))
  })

  it('refuses a tab without asset rows', () => {
    expect(() => fromTypedAssetRow(AssetType.STUDIES, firstRow('assets/1.1-models-tab.json'))).toThrow('The studies tab has no asset rows')
  })
})
