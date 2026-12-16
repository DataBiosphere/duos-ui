import { chain, filter, includes, isEmpty, isNil } from 'src/utils/NodashUtil'
import { Match } from 'src/libs/ajax/Match'
import { DataSet } from 'src/libs/ajax/DataSet'
import { ElasticsearchQuery } from 'src/types/elastic'
import { processVotesForBucket } from './DarCollectionUtils'
import { processMatchData } from './VoteUtils'
import {
  AlgorithmResult,
  DacTerm,
  DarCollection,
  DataAccessRequest,
  Dataset,
  DataUseSummary,
  DataUseTerm,
  Election,
  MatchResult,
  Vote,
} from 'src/types/model'
import { Notifications } from 'src/libs/utils'
import { extractError, extractStatus } from 'src/utils/ErrorUtils'
import { ControlledAccessType } from 'src/libs/dataUseTranslation'

export type BucketDac = Pick<DacTerm, 'dacId' | 'dacName'>

interface DatasetBucketTerm {
  datasetId: number
  dacId?: number
  dac?: BucketDac
  dataUse?: DataUseSummary
}

// The wait when a 429 has no Retry-After that the browser can read, as in the showcase shelves.
const RATE_LIMIT_FALLBACK_SECONDS = 60

const rateLimitWaitSeconds = (error: unknown): number => {
  if (extractStatus(error) !== 429) return 0
  const { response } = error as { response: { retryAfterSeconds?: number } }
  return response.retryAfterSeconds ?? RATE_LIMIT_FALLBACK_SECONDS
}

/**
 * A failure with no status (such as a network failure), a 429, or a 5xx can go away. Any other
 * answer stays the same, and so does a body that is not valid JSON (a `SyntaxError`).
 */
const isTemporaryFailure = (error: unknown): boolean => {
  if (error instanceof SyntaxError) return false
  const status = extractStatus(error)
  return status === undefined || status === 429 || status >= 500
}

/** The typed dataset lookup did not give every requested dataset. */
export class TypedDatasetLookupError extends Error {
  /** The server answered without one or more of the datasets. */
  readonly missing: boolean
  /** The same request can succeed later. */
  readonly retryable: boolean
  /** Seconds to wait before a retry: more than 0 only after a 429. */
  readonly retryWaitSeconds: number

  constructor(message: string, { missing = false, retryable = false, cause }: { missing?: boolean, retryable?: boolean, cause?: unknown } = {}) {
    super(message, { cause })
    this.name = 'TypedDatasetLookupError'
    this.missing = missing
    this.retryable = retryable
    this.retryWaitSeconds = rateLimitWaitSeconds(cause)
  }
}

interface BucketOptions {
  /**
   * Look the data use terms up with the typed Consent search. A failed lookup then rejects with a
   * `TypedDatasetLookupError`, where the Elasticsearch lookup notifies the user and gives no buckets.
   */
  typedSearch?: boolean
}

export interface Bucket {
  key: string
  label: string
  datasets: Dataset[]
  datasetIds: number[]
  dataUse?: DataUseSummary
  dataUses?: DataUseTerm[]
  elections: Election[]
  votes: Record<string, VoteGroup>[]
  matchResults: MatchResult[]
  algorithmResult?: AlgorithmResult
  dacs?: BucketDac[]
}

interface VoteGroup {
  chairpersonVotes: Vote[]
  memberVotes: Vote[]
  finalVotes: Vote[]
  radarVotes?: Vote[]
}

/**
 * Entry method into bundling up datasets into groups based on common data use restrictions.
 *
 * Step 1: Map all datasets to distinct buckets based on data use
 *      a: Pull out the data use translations for the bucket's dataUse
 *      b: Populate translated dataUses
 * Step 2: Pull out match data based on dataset that the match data applies to.
 * Step 3: Pull all Data Access elections for those datasets into the buckets
 * Step 4: Pull all votes up to a top level bucket field for easier iteration
 * Step 5: Set the bucket key/label from the dataUse + dataset ids
 * Step 6: Coalesce the algorithm decision per bucket
 */
export const binCollectionToBuckets = async (collection: Pick<DarCollection, 'datasets'> & Partial<Pick<DarCollection, 'dars'>>, dacIds: number[] = [], { typedSearch = false }: BucketOptions = {}): Promise<Bucket[]> => {
  const buckets: Bucket[] = []
  const recentDar = findRecentDar(collection)
  // Find all match results for this collection. This will be placed into each
  // bucket based on the dataset that the match applies to in step 1.a
  const matchData: MatchResult[] = recentDar.referenceId ? await Match.findMatchBatch([recentDar.referenceId]) : []
  // If we need to restrict the datasets to a particular DAC, do that here.
  const datasets: Dataset[] = filterDatasetsByDACs(dacIds, collection.datasets)
  // Find the DatasetTerms which have preprocessed DataUse objects.
  const terms = await getDatasetTerms(datasets, typedSearch)
  // Terms don't come with type-specification so we need to modify that manually
  if (terms) {
    for (const term of terms) {
      if (term.dataUse?.primary) {
        for (const dut of term.dataUse.primary) {
          dut.type = ControlledAccessType.permissions
        }
      }
      if (term.dataUse?.secondary) {
        for (const dut of term.dataUse.secondary) {
          dut.type = ControlledAccessType.modifiers
        }
      }
    }
  }
  // Create a map of DataUse to a list of datasets. This will serve as the basis for bucketing datasets by DataUse.
  // Note that we need to use a string value of the DataUse object to ensure that we can use it as a key in a Map.
  const datasetTermMap: Map<string, Dataset[]> = new Map<string, Dataset[]>()
  if (terms) {
    for (const term of terms) {
      const stringValue = JSON.stringify(term.dataUse)
      const matchingDataset = datasets.find((dataset: Dataset) => dataset.datasetId === term.datasetId)
      if (matchingDataset) {
        if (datasetTermMap.has(stringValue)) {
          datasetTermMap.get(stringValue)!.push(matchingDataset)
        }
        else {
          datasetTermMap.set(stringValue, [matchingDataset])
        }
      }
    }
  }
  // Iterate through the datasetTermMap to create buckets
  const iterator = datasetTermMap.keys()
  for (const key of iterator) {
    const dataUseSummary: DataUseSummary = isNil(key) ? undefined : JSON.parse(key)
    const datasets: Dataset[] = datasetTermMap.get(key) || []
    const datasetIds = datasets?.map((dataset: Dataset) => dataset.datasetId)
    const dacIds = datasets?.map((dataset: Dataset) => dataset.dacId) || []
    const dacs = terms
      .filter(term => term.dacId !== undefined && dacIds.includes(term.dacId))
      .map(term => term.dac)
      .filter(dac => !isNil(dac))
      .filter((dac, index, self) => self.findIndex(d => d.dacId === dac.dacId) === index)

    const bucket: Bucket = {
      key: '',
      label: '',
      datasets: datasets,
      datasetIds: datasetIds,
      dataUse: dataUseSummary,
      dataUses: [...dataUseSummary?.primary || [], ...dataUseSummary?.secondary || []],
      elections: [],
      votes: [],
      matchResults: [],
      dacs: dacs,
    }
    buckets.push(bucket)
  }

  // The following steps are all bucket-centric, so we can process them in a single loop
  // Steps 2-6
  for (const b of buckets) {
    // Step 2: Find match results for each dataset in bucket
    for (const m of matchData) {
      for (const dataset of b.datasets) {
        if (dataset.datasetIdentifier.toLowerCase() === m.consent.toLowerCase()) {
          b.matchResults.push(m)
        }
      }
    }

    // Step 3: Populate elections for datasets in this bucket
    b.elections = findElectionsForDatasets(recentDar, b.datasetIds)

    // Step 4: Populate votes for each bucket
    b.votes.push(processVotesForBucket(b.elections))

    // Step 5: Generate bucket key and label
    b.key = 'bucket-' + b.datasetIds.join('-')
    b.label = b.dataUses?.map((du: DataUseTerm) => du.code).join(', ') || 'Undefined Data Use'

    // Step 6: Coalesce match results into a single result per bucket
    b.algorithmResult = calculateAlgorithmResultForBucket(b)
  }

  return buckets
}

const findRecentDar = ({ dars }: Partial<Pick<DarCollection, 'dars'>>): DataAccessRequest =>
  Object.values(dars ?? {}).sort((a, b) => b.id - a.id).at(0) || {} as DataAccessRequest

/** The elections that `binCollectionToBuckets` puts in the buckets once the data use terms load. */
export const findBucketElections = (collection: Pick<DarCollection, 'datasets' | 'dars'>, dacIds: number[]): Election[] =>
  findElectionsForDatasets(findRecentDar(collection), filterDatasetsByDACs(dacIds, collection.datasets).map(dataset => dataset.datasetId))

/**
 * Find all elections (in a dar) with a dataset id in the provided list of dataset ids.
 * Ensures that all elections are DataAccess elections.
 */
const findElectionsForDatasets = (dar: DataAccessRequest, datasetIds: number[]): Election[] => {
  return dar.elections
    ? Object.values(dar.elections)
        .filter((e: Election) => datasetIds.includes(e.datasetId) && e.electionType === 'DataAccess')
    : []
}

/**
 * Optionally filter a list of collection datasets by the dac ids provided.
 */
const filterDatasetsByDACs = (dacIds: number[], datasets: Dataset[]): Dataset[] => {
  return isEmpty(dacIds)
    ? datasets
    : filter(datasets, (dataset: Dataset) => includes(dacIds, dataset.dacId))
}

/**
 * From v3 on Consent decides ABSTAIN and supplies the rationale the DAC reads. A floor rather than
 * an allowlist, so a newer matcher does not blank every suggestion until this UI is redeployed.
 */
const FIRST_BACKEND_ABSTAINING_VERSION = 3

const UNRECOGNIZED_ALGORITHM_RESULT = 'System match unavailable for this algorithm version'

// The dataset_id migration restamped the rows that predated the version column, so an absent
// version is a row DUOS can no longer account for rather than a legacy one.
const isInterpretableVersion = (version: string | undefined): boolean => {
  const majorVersion = /^v(\d+)$/.exec(version ?? '')
  return !!majorVersion && Number(majorVersion[1]) >= FIRST_BACKEND_ABSTAINING_VERSION
}

/**
 * Generate the summary of algorithm results suitable for display in the UI
 *
 * Five potential cases:
 *  1. No matches
 *  2. A stale or unknown algorithm version - no result can be interpreted
 *  3. Exactly one match or N matches that are all the same - easy case
 *  4. Abstain is true and match is false - decision is abstained
 *  5. N matches - not all the same - very confusing case
 */
const calculateAlgorithmResultForBucket = (bucket: Bucket): AlgorithmResult => {
  if (isEmpty(bucket.matchResults)) {
    return { result: 'N/A', createDate: undefined, rationales: undefined, id: bucket.key }
  }

  const versions: (string | undefined)[] = chain(bucket.matchResults)
    .map((m: MatchResult) => m.algorithmVersion)
    .uniq()
    .value()
  const unreadableVersions = versions.filter(v => !isInterpretableVersion(v))
  if (!isEmpty(unreadableVersions)) {
    // No single createDate applies when the rows come from runs DUOS reads differently.
    return {
      result: UNRECOGNIZED_ALGORITHM_RESULT,
      createDate: undefined,
      rationales: [
        `This match includes results from algorithm version ${unreadableVersions.map(v => v ?? 'unknown').join(', ')}, `
        + 'which DUOS cannot interpret. Please vote without a system suggestion.',
      ],
      id: bucket.key,
    }
  }

  // Check on all possible true/false values in the matches.
  // If all matches are the same, we can merge them into a single match object for display.
  // If they are not all the same, we have to punt this decision solely to the DAC.
  const matchVals: boolean[] = chain(bucket.matchResults)
    .map((m: MatchResult) => m.match)
    .uniq()
    .value()

  const abstain = hasRecordedAbstention(bucket.matchResults)

  // check results based on matchVals
  if (matchVals.length === 1) {
    const rationales: string[] = chain(bucket.matchResults)
      .flatMap((match: MatchResult) => match.rationales)
      .uniq()
      .value()
    const { createDate, failed, id, match } = bucket.matchResults[0]
    const matchResult = { createDate, rationales, failed, id, match }
    if (abstain) {
      return {
        result: 'Abstain',
        createDate,
        rationales,
        id,
      }
    }
    else {
      return {
        result: processMatchData(matchResult),
        createDate,
        rationales,
        id,
      }
    }
  }
  else {
    // Different match values? Provide a custom message
    return {
      result: 'Unable to determine a system match',
      createDate: undefined,
      rationales: ['Algorithm matched both true and false for this combination of datasets'],
      id: bucket.key,
    }
  }
}

/** One abstention is enough: the algorithm declined on a dataset, so the bucket has no answer. */
const hasRecordedAbstention = (matchResults: MatchResult[]): boolean =>
  matchResults.some((m: MatchResult) => m.abstain === true)

// The typed search contract caps datasetIds and page.limit at 10,000 per request.
const DATASET_ID_BATCH_LIMIT = 10000

const getTypedDatasetTerms = async (datasets: Dataset[]): Promise<DatasetBucketTerm[]> => {
  const ids = [...new Set(datasets.map(dataset => dataset.datasetId))]
  const terms: DatasetBucketTerm[] = []
  for (let offset = 0; offset < ids.length; offset += DATASET_ID_BATCH_LIMIT) {
    const batch = ids.slice(offset, offset + DATASET_ID_BATCH_LIMIT)
    const result = await DataSet.searchTyped<DatasetBucketTerm>({
      view: 'datasets',
      scope: { datasetIds: batch },
      projection: 'dataUse',
      page: { offset: 0, limit: batch.length },
    }).catch((error: unknown) => {
      throw new TypedDatasetLookupError(extractError(error), { retryable: isTemporaryFailure(error), cause: error })
    })
    if (!result.found) throw new TypedDatasetLookupError('One or more datasets could not be found', { missing: true })
    if (result.response.view !== 'datasets') throw new Error('Dataset lookup returned an unexpected view')
    const returnedIds = new Set(result.response.results.map(term => term.datasetId))
    if (batch.some(id => !returnedIds.has(id))) {
      throw new TypedDatasetLookupError('Dataset lookup did not return all requested datasets', { missing: true })
    }
    if (result.response.results.length !== batch.length) throw new Error('Dataset lookup returned unexpected datasets')
    terms.push(...result.response.results)
  }
  return terms
}

/**
 * Helper function to retrieve DatasetTerms for a list of datasets. This is primarily used to get the pre-processed
 * data use information so the UI doesn't have to reprocess it.
 */
const getDatasetTerms = async (datasets: Dataset[], typedSearch: boolean): Promise<DatasetBucketTerm[]> => {
  if (typedSearch) {
    try {
      return await getTypedDatasetTerms(datasets)
    }
    catch (error) {
      if (error instanceof TypedDatasetLookupError) throw error
      throw new TypedDatasetLookupError(extractError(error), { cause: error })
    }
  }

  try {
    return await DataSet.searchDatasetIndex({
      from: 0,
      size: 10000,
      query: {
        bool: {
          must: [
            { match: { _index: 'dataset' } },
            { terms: { _id: datasets.map(dataset => dataset.datasetId) } },
          ],
        },
      },
    } as ElasticsearchQuery)
  }
  catch (error) {
    const errorMessage = extractError(error)
    Notifications.showError({ text: `Error loading Dataset Term information for datasets: ${errorMessage}` })
    return []
  }
}
