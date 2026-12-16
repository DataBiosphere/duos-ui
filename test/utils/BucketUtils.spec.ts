import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { binCollectionToBuckets, Bucket, TypedDatasetLookupError } from 'src/utils/BucketUtils'
import { isUndefined } from 'src/utils/NodashUtil'
import { Match } from 'src/libs/ajax/Match'
import {
  DarCollection,
  DataAccessRequest,
  Dataset,
  DatasetTerm,
  DataUseSummary,
  DataUseTerm,
  DuosUser,
  MatchResult,
  Study,
} from 'src/types/model'
import { DataSet } from 'src/libs/ajax/DataSet'
import { Notifications } from 'src/libs/utils'
import typedDarReview from '../fixtures/typed-search/datasets/1.7-dar-review.json'

// ─── Fixture factories ────────────────────────────────────────────────────────

const makeVotes = (electionId: number, ...voteIds: number[]) =>
  Object.fromEntries(voteIds.map((voteId, i) => {
    const types = ['Chairperson', 'DAC', 'Final']
    return [voteId, { voteId, userId: 1, electionId, rationale: '', type: types[i % 3], displayName: 'User 1', createDate: 0 }]
  }))

const makeElection = (electionId: number, electionType: string, datasetId: number, referenceId: string, voteIds: number[]) => ({
  electionId,
  electionType,
  referenceId,
  datasetId,
  createDate: 0,
  lastUpdate: 0,
  status: 'Open',
  displayId: `DUOS-${String(datasetId).padStart(6, '0')}-1`,
  dulName: 'Test DUL',
  version: 1,
  archived: false,
  votes: makeVotes(electionId, ...voteIds),
})

const createUser: DuosUser = {
  displayName: 'Test User',
  emailPreference: true,
  userId: 1,
  createDate: new Date(),
  isAdmin: false,
  isAlumni: false,
  isChairPerson: false,
  isDataSubmitter: false,
  isMember: false,
  isResearcher: false,
  isSigningOfficial: false,
  roles: [],
  email: 'testuser@example.com',
}

const study: Study = {
  studyId: 1,
  name: 'Test Study',
  description: 'A study for testing',
  dataTypes: ['genomic', 'phenotypic'],
  piName: 'Dr. Test',
  publicVisibility: true,
  datasetIds: [1, 2],
  properties: [],
  createDate: new Date().toISOString(),
  createUserId: 1,
}

const makeDataset = (datasetId: number, dacId: number, dataUse: Dataset['dataUse'] = {} as Dataset['dataUse']): Dataset => ({
  datasetId,
  name: `ds ${datasetId}`,
  alias: datasetId,
  datasetName: `ds ${datasetId}`,
  datasetIdentifier: `DUOS-${String(datasetId).padStart(6, '0')}`,
  dataUse,
  dacId,
  createUserId: 1,
  createUser,
  createDate: new Date(),
  updateDate: new Date(),
  updateUserId: 1,
  translatedDataUse: '',
  deletable: false,
  properties: [],
  study,
  dacApproval: false,
})

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const REF = 'dar-reference-id-1'

const dar_collection: DarCollection = {
  darCollectionId: 1,
  darCode: 'DAR-001',
  createDate: 1,
  updateDate: 1,
  createUserId: 1,
  dars: {
    [REF]: {
      id: 1,
      referenceId: REF,
      collectionId: 1,
      data: {
        projectTitle: 'Test Project',
        piName: 'Test PI Name',
        darCode: 'DAR-001',
        checkNihDataOnly: false,
        rus: '',
        nonTechRus: '',
        diseases: false,
        methods: false,
        aiLlmUse: false,
        controls: false,
        population: false,
        other: false,
        otherText: '',
        forProfit: false,
        oneGender: false,
        gender: '',
        pediatric: false,
        illegalBehavior: false,
        addiction: false,
        sexualDiseases: false,
        stigmatizedDiseases: false,
        vulnerablePopulation: false,
        populationMigration: false,
        psychiatricTraits: false,
        notHealth: false,
        hmb: false,
        status: 'submitted',
        poa: false,
        datasets: [],
        restriction: {},
        validRestriction: true,
        researchPlans: 'Test research plans',
        anvilUse: false,
        cloudUse: false,
        localUse: false,
        cloudProvider: '',
        cloudProviderType: '',
        cloudProviderDescription: '',
        geneticStudiesOnly: false,
        irb: false,
        itDirector: '',
        itDirectorEmail: '',
        signingOfficial: '',
        signingOfficialEmail: '',
        publication: false,
        collaboration: false,
        forensicActivities: false,
        sharingDistribution: false,
        ontologies: [],
        labCollaborators: [],
        internalCollaborators: [],
        externalCollaborators: [],
        dsAcknowledgement: false,
        gsoAcknowledgement: false,
        pubAcknowledgement: false,
        piEmail: 'test@example.com',
        piCountryOfOperation: 'US',
      },
      draft: false,
      progressReport: false,
      expired: false,
      rationale: '',
      rus: {},
      status: 'submitted',
      userId: 1,
      eraCommonsId: 'test-era-commons-id',
      expiresAt: 0,
      createDate: 0,
      submissionDate: 0,
      updateDate: 0,
      elections: {
        1: makeElection(1, 'DataAccess', 1, REF, [1, 2, 3]),
        2: makeElection(2, 'RP', 1, REF, [4, 5, 6]),
        3: makeElection(3, 'DataAccess', 2, REF, [11, 22, 33]),
        4: makeElection(4, 'RP', 2, REF, [44, 55, 66]),
        5: makeElection(5, 'DataAccess', 3, REF, [111, 222, 333]),
        6: makeElection(6, 'RP', 3, REF, [444, 555, 666]),
        7: makeElection(7, 'DataAccess', 4, REF, [1111, 2222, 3333]),
        8: makeElection(8, 'RP', 4, REF, [4444, 5555, 6666]),
        9: makeElection(9, 'DataAccess', 5, REF, [11111, 22222, 33333]),
        10: makeElection(10, 'RP', 5, REF, [44444, 55555, 66666]),
      },
      datasetIds: [1, 2, 3, 4, 5],
    } as unknown as DataAccessRequest,
  },
  datasets: [
    makeDataset(1, 1, { generalUse: true }),
    makeDataset(2, 2, { generalUse: true }),
    makeDataset(3, 3, { generalUse: false, other: 'other restrictions' }),
    makeDataset(4, 4, { generalUse: false, secondaryOther: 'secondary other restrictions' }),
    makeDataset(5, 5),
  ],
}

const match_results = [
  { id: '1', consent: 'DUOS-000001', purpose: REF, match: true, failed: false, abstain: false, createDate: 'Jan 23, 2023', algorithmVersion: 'v5', rationales: [] },
  { id: '2', consent: 'DUOS-000002', purpose: REF, match: true, failed: false, abstain: false, createDate: 'Jan 23, 2023', algorithmVersion: 'v5', rationales: [] },
] as unknown as MatchResult[]

const dataset_terms = [
  { datasetId: 1, datasetName: 'ds 1', datasetIdentifier: 'DUOS-000001', dataUse: { primary: [{ code: 'GRU', description: 'General Research Use' }] }, dacId: 1, dac: { dacId: 1, dacName: 'Test DAC 1', dacEmail: 'email1' } },
  { datasetId: 2, datasetName: 'ds 2', datasetIdentifier: 'DUOS-000002', dataUse: { primary: [{ code: 'GRU', description: 'General Research Use' }] }, dacId: 2, dac: { dacId: 2, dacName: 'Test DAC 2', dacEmail: 'email2' } },
  { datasetId: 3, datasetName: 'ds 3', datasetIdentifier: 'DUOS-000003', dataUse: { primary: [{ code: 'OTHER', description: 'Other Restrictions' }] }, dacId: 3, dac: { dacId: 3, dacName: 'Test DAC 3', dacEmail: 'email3' } },
  { datasetId: 4, datasetName: 'ds 4', datasetIdentifier: 'DUOS-000004', dataUse: { primary: [], secondary: [{ code: 'OTHER', description: 'Other Restrictions' }] }, dacId: 4, dac: { dacId: 4, dacName: 'Test DAC 4', dacEmail: 'email4' } },
  { datasetId: 5, datasetName: 'ds 5', datasetIdentifier: 'DUOS-000005', dacId: 5, dac: { dacId: 5, dacName: 'Test DAC5', dacEmail: 'email5' } },
] as unknown as DatasetTerm[]

const similar_data_use_collection: DarCollection = {
  darCollectionId: 1,
  darCode: 'DAR-001',
  createDate: 1,
  updateDate: 1,
  createUserId: 1,
  dars: {
    [REF]: {
      id: 1,
      referenceId: REF,
      collectionId: 1,
      data: {
        projectTitle: 'Test Project',
        checkNihDataOnly: false,
        rus: 'Test research use statement',
        nonTechRus: 'Non-technical research use statement',
        diseases: false,
        methods: false,
        aiLlmUse: false,
        controls: false,
        population: false,
        other: false,
        otherText: '',
        ontologies: [],
        forProfit: false,
        oneGender: false,
        gender: '',
        pediatric: false,
        illegalBehavior: false,
        addiction: false,
        sexualDiseases: false,
        stigmatizedDiseases: false,
        vulnerablePopulation: false,
        populationMigration: false,
        psychiatricTraits: false,
        notHealth: false,
        hmb: false,
        status: 'submitted',
        poa: false,
        datasets: [],
        restriction: {},
        validRestriction: true,
        researchPlans: 'Test research plans',
        anvilUse: false,
        cloudUse: false,
        localUse: false,
        cloudProvider: '',
        cloudProviderType: '',
        cloudProviderDescription: '',
        geneticStudiesOnly: false,
        irb: false,
        itDirector: '',
        itDirectorEmail: '',
        signingOfficial: '',
        signingOfficialEmail: '',
        publication: false,
        collaboration: false,
        forensicActivities: false,
        sharingDistribution: false,
        labCollaborators: [],
        internalCollaborators: [],
        externalCollaborators: [],
        dsAcknowledgement: false,
        gsoAcknowledgement: false,
        pubAcknowledgement: false,
        piName: 'Test PI Name',
        piEmail: 'test@example.com',
        piCountryOfOperation: 'US',
      },
      draft: false,
      progressReport: false,
      expired: false,
      rationale: '',
      rus: {},
      status: 'submitted',
      userId: 1,
      eraCommonsId: 'test-era-commons-id',
      expiresAt: 0,
      createDate: 0,
      submissionDate: 0,
      updateDate: 0,
      elections: {
        1: makeElection(1, 'DataAccess', 1, REF, [1, 2, 3]),
        2: makeElection(2, 'RP', 1, REF, [4, 5, 6]),
        3: makeElection(3, 'DataAccess', 2, REF, [7, 8, 9]),
        4: makeElection(4, 'RP', 2, REF, [10, 11, 12]),
        5: makeElection(5, 'DataAccess', 3, REF, [13, 14, 15]),
        6: makeElection(6, 'RP', 3, REF, [16, 17, 18]),
        7: makeElection(7, 'DataAccess', 4, REF, [19, 20, 21]),
        8: makeElection(8, 'RP', 4, REF, [22, 23, 24]),
        9: makeElection(9, 'DataAccess', 5, REF, [25, 26, 27]),
        10: makeElection(10, 'RP', 5, REF, [28, 29, 30]),
      },
      datasetIds: [1, 2, 3, 4, 5],
    } as unknown as DataAccessRequest,
  },
  datasets: [
    makeDataset(1, 1, { hmbResearch: true, other: 'Samples and information may not be sold for profit.' }),
    makeDataset(2, 2, { generalUse: true }),
    makeDataset(3, 3, { hmbResearch: true }),
    makeDataset(4, 4, { generalUse: true }),
    makeDataset(5, 5, { hmbResearch: true }),
  ],
}

const similar_data_use_terms = [
  { datasetId: 1, datasetName: 'ds 1', datasetIdentifier: 'DUOS-000001', dataUse: { primary: [{ code: 'HMB', description: 'Health, Medical and Biomedical Research' }, { code: 'OTHER', description: 'Samples and information may not be sold for profit.' }] }, dacId: 1 },
  { datasetId: 2, datasetName: 'ds 2', datasetIdentifier: 'DUOS-000002', dataUse: { primary: [{ code: 'GRU', description: 'General Research Use' }] }, dacId: 2 },
  { datasetId: 3, datasetName: 'ds 3', datasetIdentifier: 'DUOS-000003', dataUse: { primary: [{ code: 'HMB', description: 'Health, Medical and Biomedical Research' }] }, dacId: 3 },
  { datasetId: 4, datasetName: 'ds 4', datasetIdentifier: 'DUOS-000004', dataUse: { primary: [{ code: 'GRU', description: 'General Research Use' }] }, dacId: 4 },
  { datasetId: 5, datasetName: 'ds 5', datasetIdentifier: 'DUOS-000005', dataUse: { primary: [{ code: 'HMB', description: 'Health, Medical and Biomedical Research' }] }, dacId: 5 },
] as unknown as DatasetTerm[]

// ─── Algorithm version fixtures ───────────────────────────────────────────────

// Verbatim from Consent's DataUseMatcherV5, so a reworded rationale surfaces here.
const MISSING_PRIMARY_RATIONALE = 'The dataset is missing a supported primary Data Use and requires manual review.'
const MULTIPLE_PRIMARY_RATIONALE = 'The dataset has multiple primary Data Use categories and requires manual review.'
const OTHER_PRIMARY_RATIONALE = 'The dataset has an Other primary Data Use and requires manual review.'

const GRU: DataUseTerm = { code: 'GRU', description: 'General Research Use' }
const HMB: DataUseTerm = { code: 'HMB', description: 'Health, Medical and Biomedical Research' }
const OTHER: DataUseTerm = { code: 'OTHER', description: 'Other Restrictions' }

const makeMatch = (algorithmVersion: string | undefined, overrides: Partial<MatchResult> = {}): MatchResult => ({
  id: '1',
  consent: 'DUOS-000001',
  purpose: REF,
  match: false,
  abstain: false,
  failed: false,
  createDate: 'Jan 23, 2023',
  algorithmVersion,
  rationales: [],
  ...overrides,
} as unknown as MatchResult)

/** A backend ABSTAIN: V5 records match=false, abstain=true and the rationale for the DAC. */
const abstainMatch = (version: string, rationale: string): MatchResult =>
  makeMatch(version, { match: false, abstain: true, rationales: [rationale] })

/**
 * Bin a single dataset into one bucket so its coalesced algorithm result can be asserted.
 * Filtering to DAC 1 keeps only dataset 1, whose identifier the match rows reference.
 */
const bucketFor = async (dataUse: DataUseSummary | undefined, matches: MatchResult[]): Promise<Bucket> => {
  vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(matches)
  vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue([
    { datasetId: 1, datasetName: 'ds 1', datasetIdentifier: 'DUOS-000001', dataUse, dacId: 1 },
  ] as unknown as DatasetTerm[])

  const buckets = await binCollectionToBuckets(dar_collection, [1])
  return buckets[0]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const verifyBucketElectionsAndDatasets = (buckets: Bucket[]) => {
  for (const b of buckets) {
    for (const e of b.elections) {
      expect(b.datasetIds).toContain(e.datasetId)
    }
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('BucketUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses typed data-use summaries and DAC names in DAR and DUC buckets', async () => {
    const fixtureRows = typedDarReview.response.body.results
    const rows = [fixtureRows[0], { ...fixtureRows[1], dacId: 5, dac: { dacId: 5, dacName: 'Second DAC' } }]
    const datasets = rows.map(row => ({ ...dar_collection.datasets[0], datasetId: row.datasetId, dacId: row.dacId }))
    const lookup = vi.spyOn(DataSet, 'searchTyped').mockResolvedValue({
      found: true,
      response: { ...typedDarReview.response.body, view: 'datasets', results: structuredClone(rows) },
    })
    const legacyLookup = vi.spyOn(DataSet, 'searchDatasetIndex')

    const buckets = await binCollectionToBuckets({ datasets }, [], { typedSearch: true })

    expect(lookup).toHaveBeenCalledExactlyOnceWith({
      view: 'datasets',
      scope: { datasetIds: [101, 102] },
      projection: 'dataUse',
      page: { offset: 0, limit: 2 },
    })
    expect(buckets.map(bucket => bucket.dacs?.[0].dacName)).toEqual(['Broad DAC', 'Second DAC'])
    expect(buckets[0].dataUses?.map(term => term.description)).toEqual([
      'Health/medical/biomedical research',
      'Not-for-profit use only',
    ])
    expect(legacyLookup).not.toHaveBeenCalled()
  })

  it('uses bounded typed batches and discards partial results when a batch returns not found', async () => {
    const ids = Array.from({ length: 10000 }, (_, index) => index + 1)
    const datasets = [...ids, 10001].map(datasetId => ({ ...dar_collection.datasets[0], datasetId }))
    const lookup = vi.spyOn(DataSet, 'searchTyped')
      .mockResolvedValueOnce({
        found: true,
        response: {
          view: 'datasets',
          total: ids.length,
          page: { offset: 0, limit: ids.length },
          results: ids.map(datasetId => ({ datasetId })),
        },
      })
      .mockResolvedValueOnce({ found: false, message: 'Not found: datasetIds' })
    const legacyLookup = vi.spyOn(DataSet, 'searchDatasetIndex')
    await expect(binCollectionToBuckets({ datasets }, [], { typedSearch: true })).rejects.toThrow('One or more datasets could not be found')

    expect(lookup).toHaveBeenNthCalledWith(1, {
      view: 'datasets',
      scope: { datasetIds: ids },
      projection: 'dataUse',
      page: { offset: 0, limit: 10000 },
    })
    expect(lookup).toHaveBeenNthCalledWith(2, {
      view: 'datasets',
      scope: { datasetIds: [10001] },
      projection: 'dataUse',
      page: { offset: 0, limit: 1 },
    })
    expect(legacyLookup).not.toHaveBeenCalled()
  })

  it('separates missing datasets from a failed typed request', async () => {
    const datasets = [dar_collection.datasets[0]]
    const lookup = vi.spyOn(DataSet, 'searchTyped')
    const failure = () => binCollectionToBuckets({ datasets }, [], { typedSearch: true }).catch((error: unknown) => error)

    lookup.mockResolvedValueOnce({ found: false, message: 'Not found: datasetIds' })
    expect(await failure()).toMatchObject({ name: 'TypedDatasetLookupError', missing: true, retryable: false })

    lookup.mockResolvedValueOnce({
      found: true,
      response: { view: 'datasets', total: 0, page: { offset: 0, limit: 1 }, results: [] },
    })
    expect(await failure()).toMatchObject({ name: 'TypedDatasetLookupError', missing: true, retryable: false })

    // Every dataset is present, so the user's selection is not the problem.
    const duplicate = { datasetId: datasets[0].datasetId }
    lookup.mockResolvedValueOnce({
      found: true,
      response: { view: 'datasets', total: 2, page: { offset: 0, limit: 1 }, results: [duplicate, duplicate] },
    })
    expect(await failure()).toMatchObject({ missing: false, retryable: false, retryWaitSeconds: 0 })

    lookup.mockRejectedValueOnce(Object.assign(new Error('slow down'), { response: { status: 429 } }))
    expect(await failure()).toMatchObject({ missing: false, retryable: true, retryWaitSeconds: 60 })

    const cause = Object.assign(new Error('Too many requests'), { response: { status: 429, retryAfterSeconds: 7 } })
    lookup.mockRejectedValueOnce(cause)
    const error = await failure()
    expect(error).toBeInstanceOf(TypedDatasetLookupError)
    expect(error).toMatchObject({ message: 'Too many requests', missing: false, retryable: true, retryWaitSeconds: 7, cause })
  })

  it.each([
    { failure: 'a network failure', status: undefined, retryable: true },
    { failure: 'a 503', status: 503, retryable: true },
    { failure: 'a 400', status: 400, retryable: false },
    { failure: 'a 403', status: 403, retryable: false },
  ])('marks $failure as retryable: $retryable', async ({ status, retryable }) => {
    vi.spyOn(DataSet, 'searchTyped').mockRejectedValue(Object.assign(new Error('failed'), status && { response: { status } }))

    await expect(binCollectionToBuckets({ datasets: [dar_collection.datasets[0]] }, [], { typedSearch: true }))
      .rejects.toMatchObject({ missing: false, retryable })
  })

  it('does not mark a response that is not valid JSON as retryable', async () => {
    vi.spyOn(DataSet, 'searchTyped').mockRejectedValue(new SyntaxError('Unexpected token'))

    await expect(binCollectionToBuckets({ datasets: [dar_collection.datasets[0]] }, [], { typedSearch: true }))
      .rejects.toMatchObject({ missing: false, retryable: false })
  })

  it('asks for a repeated dataset once in the typed lookup', async () => {
    const dataset = dar_collection.datasets[0]
    const lookup = vi.spyOn(DataSet, 'searchTyped').mockResolvedValue({
      found: true,
      response: { view: 'datasets', total: 1, page: { offset: 0, limit: 1 }, results: [{ datasetId: dataset.datasetId }] },
    })

    await binCollectionToBuckets({ datasets: [dataset, dataset] }, [], { typedSearch: true })

    expect(lookup).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ scope: { datasetIds: [dataset.datasetId] } }))
  })

  it('notifies and gives no buckets when the Elasticsearch lookup fails', async () => {
    vi.spyOn(DataSet, 'searchDatasetIndex').mockRejectedValue(new Error('Server error'))
    const showError = vi.spyOn(Notifications, 'showError').mockImplementation(() => {})

    expect(await binCollectionToBuckets({ datasets: [dar_collection.datasets[0]] })).toEqual([])
    expect(showError).toHaveBeenCalledExactlyOnceWith({ text: expect.stringContaining('Error loading Dataset Term information') })
  })

  it('instantiates a collection into buckets', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)

    expect(buckets).not.toHaveLength(0)
    for (const b of buckets) {
      expect(b.key).not.toBe('')
      expect(b.votes).not.toHaveLength(0)
      expect(b.label).not.toBe('')
      expect(b.datasets).not.toHaveLength(0)
      expect(b.datasetIds).not.toHaveLength(0)
      if (b.dataUse) {
        expect(b.dataUse).not.toStrictEqual({})
        expect(b.dataUses).not.toHaveLength(0)
      }
      expect(b.elections).not.toHaveLength(0)
    }
  })

  it('there should be a bucket with two GRU datasets', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)
    const gruBucket = buckets.find(b => b.label === 'GRU')

    expect(gruBucket).toBeDefined()
    expect(gruBucket?.datasets).not.toHaveLength(0)
    expect(gruBucket?.datasets).toHaveLength(2)
  })

  it('there should be a bucket with a primary OTHER dataset', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)
    const other = buckets.find(b => b.label === 'OTHER')

    expect(other).toBeDefined()
    expect(other?.datasets).not.toHaveLength(0)
    expect(other?.datasets).toHaveLength(1)
  })

  it('there should be a bucket with a secondary OTHER dataset', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)
    const secondaryOther = buckets.find(b => b.label === 'OTHER')

    expect(secondaryOther).toBeDefined()
    expect(secondaryOther?.datasets).not.toHaveLength(0)
    expect(secondaryOther?.datasets).toHaveLength(1)
  })

  it('there should be a bucket with an undefined data use', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)
    const missingDataUse = buckets.find(b => isUndefined(b.dataUse))

    expect(missingDataUse).toBeDefined()
    expect(missingDataUse?.datasets).not.toHaveLength(0)
    expect(missingDataUse?.datasets).toHaveLength(1)
    expect(missingDataUse?.dataUse).toBeUndefined()
    expect(missingDataUse?.dataUses).toHaveLength(0)
  })

  it('buckets should be filtered to datasets containing one dac id: 1', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms.filter(d => d.dacId === 1))

    const buckets = await binCollectionToBuckets(dar_collection, [1])

    expect(buckets).toHaveLength(1)
    expect(buckets[0].datasetIds).toHaveLength(1)
    verifyBucketElectionsAndDatasets(buckets)
  })

  it('buckets should be filtered to datasets containing two dac ids: 1 & 5', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms.filter(d => d.dacId === 1 || d.dacId === 5))

    const buckets = await binCollectionToBuckets(dar_collection, [1, 5])

    expect(buckets).toHaveLength(2)
    verifyBucketElectionsAndDatasets(buckets)
  })

  it('match failures should be condensed for a bucket with two failing matches', async () => {
    const failing_matches = [
      { id: '1', consent: 'DUOS-000001', purpose: REF, match: false, failed: false, abstain: true, createDate: 'Jan 23, 2023', algorithmVersion: 'v5', rationales: ['1', '2', '3'] },
      { id: '2', consent: 'DUOS-000002', purpose: REF, match: false, failed: false, abstain: true, createDate: 'Jan 23, 2023', algorithmVersion: 'v5', rationales: ['1', '2', '3', '4', '5'] },
    ] as unknown as MatchResult[]
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(failing_matches)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(dataset_terms)

    const buckets = await binCollectionToBuckets(dar_collection)

    expect(buckets).not.toHaveLength(0)
    let rationaleCheck = false
    for (const b of buckets) {
      if (b.matchResults && b.matchResults.length > 0) {
        expect(b.algorithmResult?.rationales).not.toHaveLength(0)
        expect(b.algorithmResult?.rationales).toHaveLength(5)
        rationaleCheck = true
      }
    }
    expect(rationaleCheck).toBe(true)
  })

  it('correctly buckets data uses when there are similar data use entries', async () => {
    vi.spyOn(Match, 'findMatchBatch').mockResolvedValue(match_results)
    vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue(similar_data_use_terms)

    const buckets = await binCollectionToBuckets(similar_data_use_collection)

    expect(buckets).not.toHaveLength(0)
    // Three distinct data-use patterns → three buckets
    expect(buckets).toHaveLength(3)
    // HMB + Other
    expect(buckets[0].dataUse?.primary?.find((t: DataUseTerm) => t.code === 'HMB')).toBeDefined()
    expect(buckets[0].dataUse?.primary?.find((t: DataUseTerm) => t.code === 'OTHER')).toBeDefined()
    // General Use
    expect(buckets[1].dataUse?.primary?.find((t: DataUseTerm) => t.code === 'GRU')).toBeDefined()
    // HMB only
    expect(buckets[2].dataUse?.primary?.find((t: DataUseTerm) => t.code === 'HMB')).toBeDefined()
    expect(buckets[2].dataUse?.primary?.find((t: DataUseTerm) => t.code === 'OTHER')).toBeUndefined()
  })

  describe('algorithm version handling', () => {
    // Every shape V5 abstains on; each was previously hidden as "N/A" by the v3-only gate.
    const v5AbstainShapes: [string, DataUseSummary | undefined, string][] = [
      ['Other-only primary', { primary: [OTHER] }, OTHER_PRIMARY_RATIONALE],
      ['MULTIPLE(HMB+OTHER)', { primary: [HMB, OTHER] }, MULTIPLE_PRIMARY_RATIONALE],
      ['MULTIPLE(GRU+HMB)', { primary: [GRU, HMB] }, MULTIPLE_PRIMARY_RATIONALE],
      ['NONE', { primary: [] }, MISSING_PRIMARY_RATIONALE],
      ['null data use', undefined, MISSING_PRIMARY_RATIONALE],
    ]

    it.each(v5AbstainShapes)('surfaces a v5 ABSTAIN for %s', async (_shape, dataUse, rationale) => {
      const bucket = await bucketFor(dataUse, [abstainMatch('v5', rationale)])

      expect(bucket.algorithmResult?.result).toBe('Abstain')
      expect(bucket.algorithmResult?.rationales).toContain(rationale)
    })

    it('surfaces a v5 ABSTAIN for a secondary-Other data use, which V5 treats as no primary', async () => {
      const dataUse: DataUseSummary = { primary: [], secondary: [OTHER] }

      const bucket = await bucketFor(dataUse, [abstainMatch('v5', MISSING_PRIMARY_RATIONALE)])

      expect(bucket.algorithmResult?.result).toBe('Abstain')
    })

    // Secondary modifiers are not primary, so V5 matches them normally.
    it.each(['PUB', 'IRB', 'COL', 'GSO', 'MOR', 'POP-M', 'POP-F', 'POP-PD'])(
      'keeps a v5 match on a GRU data use with a secondary %s',
      async (code) => {
        const dataUse: DataUseSummary = { primary: [GRU], secondary: [{ code, description: code }] }

        const bucket = await bucketFor(dataUse, [makeMatch('v5', { match: true })])

        expect(bucket.algorithmResult?.result).toBe('Yes')
      },
    )

    it.each(['v3', 'v4', 'v5'])('trusts a %s result rather than re-deriving abstention', async (version) => {
      const bucket = await bucketFor({ primary: [OTHER] }, [makeMatch(version, { match: true })])

      expect(bucket.algorithmResult?.result).toBe('Yes')
    })

    it.each(['v1', 'v2'])('reports a %s result as uninterpretable rather than suppressing it', async (version) => {
      const matchable = await bucketFor({ primary: [GRU] }, [makeMatch(version, { match: true })])
      const unmatchable = await bucketFor({ primary: [OTHER] }, [makeMatch(version, { match: true })])

      expect(matchable.algorithmResult?.result).toBe('System match unavailable for this algorithm version')
      expect(matchable.algorithmResult?.rationales?.[0]).toContain(version)
      expect(unmatchable.algorithmResult?.result).toBe('System match unavailable for this algorithm version')
    })

    it('reports an unparseable version instead of trusting or hiding it', async () => {
      const bucket = await bucketFor({ primary: [GRU] }, [makeMatch('experimental', { match: true })])

      expect(bucket.algorithmResult?.result).toBe('System match unavailable for this algorithm version')
      expect(bucket.algorithmResult?.rationales?.[0]).toContain('experimental')
    })

    it('trusts a version newer than any this build enumerates', async () => {
      const bucket = await bucketFor({ primary: [OTHER] }, [makeMatch('v99', { match: true })])

      expect(bucket.algorithmResult?.result).toBe('Yes')
    })

    it('reads a missing version as uninterpretable', async () => {
      const bucket = await bucketFor({ primary: [GRU] }, [makeMatch(undefined, { match: true })])

      expect(bucket.algorithmResult?.result).toBe('System match unavailable for this algorithm version')
      expect(bucket.algorithmResult?.rationales?.[0]).toContain('unknown')
    })

    // One data use, so both datasets land in the same bucket and their match rows coalesce.
    const bucketForVersions = async (first: string, second: string) => {
      vi.spyOn(Match, 'findMatchBatch').mockResolvedValue([
        makeMatch(first, { id: '1', consent: 'DUOS-000001', match: true }),
        makeMatch(second, { id: '2', consent: 'DUOS-000002', match: true }),
      ])
      vi.spyOn(DataSet, 'searchDatasetIndex').mockResolvedValue([
        { datasetId: 1, datasetName: 'ds 1', datasetIdentifier: 'DUOS-000001', dataUse: { primary: [GRU] }, dacId: 1 },
        { datasetId: 2, datasetName: 'ds 2', datasetIdentifier: 'DUOS-000002', dataUse: { primary: [GRU] }, dacId: 2 },
      ] as unknown as DatasetTerm[])

      const buckets = await binCollectionToBuckets(dar_collection, [1, 2])
      expect(buckets).toHaveLength(1)
      expect(buckets[0].matchResults).toHaveLength(2)
      return buckets[0]
    }

    it('reports versions DUOS reads differently rather than interpreting the newest', async () => {
      const bucket = await bucketForVersions('v5', 'v2')

      expect(bucket.algorithmResult?.result).toBe('System match unavailable for this algorithm version')
      expect(bucket.algorithmResult?.createDate).toBeUndefined()
      expect(bucket.algorithmResult?.rationales?.[0]).toContain('v2')
      expect(bucket.algorithmResult?.rationales?.[0]).not.toContain('v5')
    })

    it('keeps the suggestion when mixed versions agree on how the result reads', async () => {
      const bucket = await bucketForVersions('v3', 'v5')

      expect(bucket.algorithmResult?.result).toBe('Yes')
    })

    it('reports N/A when no match has been recorded', async () => {
      const bucket = await bucketFor({ primary: [GRU] }, [])

      expect(bucket.algorithmResult?.result).toBe('N/A')
      expect(bucket.algorithmResult?.rationales).toBeUndefined()
    })
  })
})
