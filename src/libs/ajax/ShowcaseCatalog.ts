import { fetchPost, reportError } from 'src/libs/ajax/fetchAdapter'
import { Config } from 'src/libs/config'
import {
  AllResponseSchema,
  IdentifiersResponseSchema,
  RankingResponseSchema,
  StatsResponseSchema,
} from 'src/showcases/schema'
import type {
  AllResponse,
  IdentifiersResponse,
  LookupRequestInput,
  RankingResponse,
  StatsResponse,
} from 'src/types/showcase'

/**
 * Showcase catalog lookups as the signed-in user (DT-4565): Consent's `POST /api/showcase/datasets`
 * through `fetchAdapter`, like any other `/api` call. In BFF mode the adapter sends the session
 * cookie and CSRF token instead of the bearer header; in either mode a 401 signs the user out.
 * A 400, a 429 and Consent's role refusal (a 403) are expected answers here (the rate limit is one budget per user across `api/`,
 * and a page makes one lookup per shelf), so the adapter leaves them unreported.
 */

type LookupMode = LookupRequestInput['mode']

interface LookupResponses {
  identifiers: IdentifiersResponse
  ranking: RankingResponse
  all: AllResponse
  stats: StatsResponse
}

// Parsing enforces the contract, including http(s)-only access URLs.
const RESPONSE_SCHEMAS = {
  identifiers: IdentifiersResponseSchema,
  ranking: RankingResponseSchema,
  all: AllResponseSchema,
  stats: StatsResponseSchema,
} as const

const LOOKUP_PATH = '/api/showcase/datasets'

/** Statuses the adapter leaves unreported. A 403 is checked here: only Consent's role refusal is an
 * answer, and any other 403 is reported (`lookupError`). */
const EXPECTED_ERROR_STATUSES: readonly number[] = [400, 403, 429]

/** `forbidden` is Consent's role refusal: a signed-in user without a role the lookup allows, such as
 * a signing official who is not also a researcher. */
export type ShowcaseLookupFailure = 'network' | 'http' | 'forbidden' | 'invalid_response'

export class ShowcaseLookupError extends Error {
  readonly reason: ShowcaseLookupFailure
  /** The HTTP status, when a response arrived. */
  readonly status?: number
  /** From Retry-After on a 429. */
  readonly retryAfterSeconds?: number

  constructor(reason: ShowcaseLookupFailure, message: string, options: { status?: number, retryAfterSeconds?: number, cause?: unknown } = {}) {
    super(message, { cause: options.cause })
    this.name = 'ShowcaseLookupError'
    this.reason = reason
    this.status = options.status
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

interface AdapterError {
  message: string
  response?: { status: number, data?: { message?: unknown, code?: unknown }, retryAfterSeconds?: number }
}

/**
 * Consent's error shape on a 403: `{ message, code: 403 }`, from its ForbiddenExceptionMapper. The
 * `@RolesAllowed` refusal's message is Jersey's "User not authorized.", so this checks the shape,
 * not the text. A CSRF rejection from the BFF (`{ error }`), or a page from something in front of
 * Consent, has another shape.
 */
const isRoleRefusal = (data: { message?: unknown, code?: unknown } | undefined): boolean =>
  data?.code === 403 && typeof data.message === 'string'

/** The adapter's error as a lookup error: an HTTP status when a response arrived, else network. */
const lookupError = (error: unknown, url: string): ShowcaseLookupError => {
  const { message, response } = error as AdapterError
  if (response === undefined) {
    return new ShowcaseLookupError('network', 'Showcase lookup could not reach the server', { cause: error })
  }
  const { status, data, retryAfterSeconds } = response
  if (status === 403 && isRoleRefusal(data)) {
    return new ShowcaseLookupError('forbidden', message, { status, cause: error })
  }
  // The adapter skipped the report on the status alone; a 403 that is not a role refusal is a failure.
  if (status === 403) void reportError(url, status)
  return new ShowcaseLookupError('http', message, { status, retryAfterSeconds, cause: error })
}

async function send(request: LookupRequestInput, signal?: AbortSignal): Promise<string> {
  const { headers } = Config.authOpts()
  const url = `${await Config.getApiUrl()}${LOOKUP_PATH}`
  try {
    const { data } = await fetchPost<string>(url, request, {
      headers: { ...headers, 'Content-Type': 'application/json' },
      responseType: 'text',
      callerHandledStatuses: EXPECTED_ERROR_STATUSES,
      signal,
    })
    return data
  }
  catch (error) {
    // A caller's cancellation is not a lookup failure.
    if (signal?.aborted) throw error
    throw lookupError(error, url)
  }
}

/** Resolve one lookup; the response type follows the request's mode. */
export async function lookupShowcaseDatasets<M extends LookupMode>(
  request: Extract<LookupRequestInput, { mode: M }>,
  signal?: AbortSignal,
): Promise<LookupResponses[M]> {
  const text = await send(request, signal)

  let body: unknown
  try {
    body = JSON.parse(text)
  }
  catch (error) {
    throw new ShowcaseLookupError('invalid_response', 'Showcase lookup returned a body that is not JSON', { status: 200, cause: error })
  }

  const parsed = RESPONSE_SCHEMAS[request.mode].safeParse(body)
  if (!parsed.success) {
    throw new ShowcaseLookupError('invalid_response', 'Showcase lookup returned a response outside the contract', { status: 200, cause: parsed.error })
  }
  return parsed.data as LookupResponses[M]
}
