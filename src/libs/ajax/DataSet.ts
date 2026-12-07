import { Config } from 'src/libs/config'
import { fileDownload } from 'src/utils/FileDownload'
import { fetchDelete, fetchGet, fetchMultipart, fetchPost, reportError } from 'src/libs/ajax/fetchAdapter'
import { Dataset, DatasetTerm } from 'src/types/model'
import { DatasetRegistrationSchemaV1, Study } from 'src/pages/data_submission/v2/v2-models'
import { Study as StudyApi } from 'src/libs/ajax/Study'
import { ElasticsearchQuery, ElasticsearchResponse } from 'src/types/elastic'
import type { TypedSearchRequest, TypedSearchResponse, TypedSearchResult, TypedSearchScope } from 'src/types/typedSearch'

/**
 * The error statuses of the typed search that the fetch adapter leaves to `searchTyped`: a 404 can
 * be the answer "not found", and a 429 (the rate limit) is for the caller to wait on.
 */
const TYPED_SEARCH_HANDLED_STATUSES: readonly number[] = [404, 429]

/**
 * The start of consent's 404 message for a path that no resource has (`NotFoundExceptionMapper`).
 * This 404 has the same body shape as the 404 for a target, so only the message tells them apart.
 */
const UNMATCHED_PATH_MESSAGE = 'Unable to find requested path:'

/** The `library` and `ownedByMe` scopes name no DAC, study or dataset, so they have no 404. */
const scopeHasTarget = (scope: TypedSearchScope): boolean =>
  scope.dacIds !== undefined || scope.studyId !== undefined
  || scope.datasetIds !== undefined || scope.datasetIdentifiers !== undefined

export const DataSet = {
  /**
   * Fetch the list of all dataset names.
   * @returns Promise resolving to an array of dataset name strings
   */
  getDatasetNames: async (): Promise<string[]> => {
    const url = `${await Config.getApiUrl()}/api/dataset/datasetNames`
    const res = await fetchGet<string[]>(url, Config.authOpts())
    return res.data
  },

  /**
   * Register a new dataset using multipart form data.
   * @param registration FormData containing the dataset registration payload
   * @returns Promise resolving to the created Dataset
   */
  registerDataset: async (registration: FormData): Promise<Dataset> => {
    const url = `${await Config.getApiUrl()}/api/dataset/v3`
    const res = await fetchMultipart<Dataset>(url, registration, Config.multiPartOpts())
    return res.data
  },

  /**
   * Fetch multiple datasets by their numeric IDs.
   * @param ids Array of dataset IDs
   * @returns Promise resolving to an array of Dataset objects
   */
  getDatasetsByIds: async (ids: number[]): Promise<Dataset[]> => {
    const url = `${await Config.getApiUrl()}/api/dataset/batch?ids=${ids.join('&ids=')}`
    const res = await fetchGet<Dataset[]>(url, Config.authOpts())
    return res.data
  },

  /**
   * Search the v1 dataset index with an Elasticsearch query.
   * @param query Elasticsearch query body
   * @param options Additional fetch options (e.g. `{ signal }` to support cancellation)
   * @returns Promise resolving to an array of DatasetTerm results
   */
  searchDatasetIndex: async (query: ElasticsearchQuery, options: { signal?: AbortSignal } = {}): Promise<DatasetTerm[]> => {
    const url = `${await Config.getApiUrl()}/api/dataset/search/index`
    const config = { ...Config.authOpts(), ...options }
    const res = await fetchPost<DatasetTerm[]>(url, query, config)
    return res.data
  },

  /**
   * Search the v2 dataset index with an Elasticsearch query.
   * @param query Elasticsearch query body
   * @returns Promise resolving to an ElasticsearchResponse with items, total, and aggregations
   */
  searchDatasetIndexV2: async (query: ElasticsearchQuery): Promise<ElasticsearchResponse> => {
    const url = `${await Config.getApiUrl()}/api/dataset/search/index/v2`
    const res = await fetchPost<ElasticsearchResponse>(url, query, Config.authOpts())
    return res.data
  },

  /**
   * Search with consent's typed search endpoint (DT-4512). A 404 for the target of the scope gives
   * `{ found: false, message }`; each other failure throws, and a 429 then carries
   * `response.retryAfterSeconds`.
   * @param request The typed search request
   * @param options Additional fetch options (e.g. `{ signal }` to support cancellation)
   * @returns Promise resolving to the response, or to "not found"
   */
  searchTyped: async <TRow = Record<string, unknown>>(
    request: TypedSearchRequest,
    options: { signal?: AbortSignal } = {},
  ): Promise<TypedSearchResult<TRow>> => {
    const url = `${await Config.getApiUrl()}/api/search`
    const config = { ...Config.authOpts(), ...options, callerHandledStatuses: TYPED_SEARCH_HANDLED_STATUSES }
    try {
      const res = await fetchPost<TypedSearchResponse<TRow>>(url, request, config)
      return { found: true, response: res.data }
    }
    catch (error) {
      // A caller's cancellation is not a failure of the search.
      if (options.signal?.aborted) throw error
      const response = (error as { response?: { status?: number, data?: { message?: unknown, code?: unknown } } } | null)?.response
      if (response?.status === 404) {
        const message = response.data?.message
        const isConsentBody = response.data?.code === 404 && typeof message === 'string'
        if (isConsentBody && scopeHasTarget(request.scope) && !message.startsWith(UNMATCHED_PATH_MESSAGE)) {
          return { found: false, message }
        }
        // The adapter left the report to this method. A 404 that is not consent's answer for a
        // target means that the server has no typed search endpoint: a failure, not an empty page.
        void reportError(url, 404)
      }
      throw error
    }
  },

  /**
   * Fetch a single dataset by its numeric ID.
   * @param datasetId The dataset ID
   * @returns Promise resolving to the Dataset
   */
  getDataSetsByDatasetId: async (datasetId: number): Promise<Dataset> => {
    const url = `${await Config.getApiUrl()}/api/dataset/v2/${datasetId}`
    const res = await fetchGet<Dataset>(url, Config.authOpts())
    return res.data
  },

  /**
   * Delete a dataset by its object identifier.
   * @param datasetObjectId The dataset object ID or numeric ID
   * @returns Promise resolving to `{ status: 200 }` on success
   */
  deleteDataset: async (datasetObjectId: number | string): Promise<{ status: 200 }> => {
    const url = `${await Config.getApiUrl()}/api/dataset/${datasetObjectId}`
    await fetchDelete<void>(url, Config.authOpts())
    return { status: 200 }
  },

  /**
   * Update a dataset (v3) using multipart form data with a PUT request.
   * @param datasetId The dataset ID to update
   * @param datasetAndFiles FormData containing updated dataset fields and files
   * @returns Promise resolving to the updated Dataset
   */
  updateDatasetV3: async (datasetId: number | string, datasetAndFiles: FormData): Promise<Dataset> => {
    const url = `${await Config.getApiUrl()}/api/dataset/v3/${datasetId}`
    const res = await fetchMultipart<Dataset>(url, datasetAndFiles, Config.multiPartOpts(), 'PUT')
    return res.data
  },

  /**
   * Fetch a study by its ID, as the data-submission form's editable `Study` shape.
   * @param studyId The study ID
   * @returns Promise resolving to the Study
   */
  getStudyById: async (studyId: number | string): Promise<Study> => StudyApi.getById<Study>(studyId),

  /**
   * Fetch the datasets of a study, which the study payload no longer embeds.
   * @param studyId The study ID whose datasets to fetch
   * @returns Promise resolving to the study's datasets the caller may read
   */
  getStudyDatasets: async (studyId: number | string): Promise<Dataset[]> => StudyApi.getDatasets(studyId),

  /**
   * Fetch a study as a registration document.
   * @param studyId The study ID
   * @returns Promise resolving to the study's registration document
   */
  getStudyRegistration: async (studyId: number | string): Promise<DatasetRegistrationSchemaV1> =>
    StudyApi.getRegistration<DatasetRegistrationSchemaV1>(studyId),

  /**
   * Update a study using multipart form data with a PUT request.
   * @param studyId The study ID to update
   * @param studyObject FormData containing the updated study payload
   * @returns Promise resolving to the updated Study
   */
  updateStudy: async (studyId: number | string, studyObject: FormData): Promise<Study> => {
    const url = `${await Config.getApiUrl()}/api/dataset/study/${studyId}`
    const res = await fetchMultipart<Study>(url, studyObject, Config.multiPartOpts(), 'PUT')
    return res.data
  },

  /**
   * Download the NIH Institutional Certification file for a dataset.
   * @param datasetId The dataset ID whose certification file should be downloaded
   * @returns Promise that resolves when the download is triggered
   */
  getNIHInstitutionalCertification: async (datasetId: number | undefined): Promise<void> => {
    if (datasetId === undefined) return
    const datasetInfo = await DataSet.getDataSetsByDatasetId(datasetId)
    const fileName = datasetInfo.nihInstitutionalCertificationFile?.fileName ?? ''
    const authOpts = {
      ...Config.authOpts(),
      responseType: 'blob' as const,
      headers: {
        ...Config.authOpts().headers,
        'Content-Type': 'application/octet-stream',
        'Accept': 'application/octet-stream',
      },
    }
    const url = `${await Config.getApiUrl()}/api/dataset/${datasetId}/nihInstitutionalCertification`
    const res = await fetchGet<Blob>(url, authOpts)
    fileDownload(res.data, fileName)
  },
}
