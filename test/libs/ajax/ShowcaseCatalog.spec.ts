import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { lookupShowcaseDatasets, ShowcaseLookupError } from 'src/libs/ajax/ShowcaseCatalog'
import { Config } from 'src/libs/config'
import { ErrorReporter } from 'src/libs/ErrorReporter'
import type { LookupRequestInput } from 'src/types/showcase'
import { lookupExamples, type LookupExample } from '../../fixtures/showcase/contracts'

vi.mock('src/libs/ErrorReporter', () => ({ ErrorReporter: { report: vi.fn() } }))
vi.mock('src/libs/ajax/csrf', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/ajax/csrf')>(),
  getCsrfToken: vi.fn().mockResolvedValue('csrf-token'),
}))

const API_URL = 'https://consent.dsde-dev.broadinstitute.org'
const LEGACY_URL = `${API_URL}/api/showcase/datasets`
const BFF_URL = '/duos-api/api/showcase/datasets'

const IDENTIFIERS: Extract<LookupRequestInput, { mode: 'identifiers' }> = { mode: 'identifiers', section: 'open-access-datasets', identifiers: ['DUOS-000123'] }

const accepted = lookupExamples.filter((example): example is Extract<LookupExample, { status: 200 }> => example.status === 200)

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })
}

// reportError is not awaited; a macrotask lets its pending report land.
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

describe('ShowcaseCatalog', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse({ datasets: [] }))
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(ErrorReporter.report).mockClear()
    vi.spyOn(Config, 'isBffEnabled').mockResolvedValue(false)
    vi.spyOn(Config, 'getApiUrl').mockImplementation(async () => (await Config.isBffEnabled() ? '/duos-api' : API_URL))
    vi.spyOn(Config, 'getBardApiUrl').mockResolvedValue('https://bard.example.org')
    vi.spyOn(Config, 'authOpts').mockReturnValue({ headers: { 'Authorization': 'Bearer user-token', 'Accept': 'application/json', 'X-App-ID': 'DUOS' } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const lastInit = (): RequestInit => fetchMock.mock.calls.at(-1)?.[1] as RequestInit
  const lastHeaders = (): Record<string, string> => lastInit().headers as Record<string, string>

  describe('the authenticated route (DT-4565)', () => {
    it('posts to the BFF proxy for Consent in BFF mode, with the CSRF token and no bearer token', async () => {
      vi.mocked(Config.isBffEnabled).mockResolvedValue(true)

      await lookupShowcaseDatasets(IDENTIFIERS)

      expect(fetchMock.mock.calls[0][0]).toBe(BFF_URL)
      expect(lastHeaders()['X-CSRF-Token']).toBe('csrf-token')
      expect(Object.keys(lastHeaders()).map(name => name.toLowerCase())).not.toContain('authorization')
    })

    it('posts to Consent with the user\'s token in legacy mode', async () => {
      await lookupShowcaseDatasets(IDENTIFIERS)

      expect(fetchMock.mock.calls[0][0]).toBe(LEGACY_URL)
      expect(lastInit().method).toBe('POST')
      expect(lastInit().body).toBe(JSON.stringify(IDENTIFIERS))
      expect(lastHeaders().Authorization).toBe('Bearer user-token')
      expect(lastHeaders()['Content-Type']).toBe('application/json')
    })

    it('passes the abort signal through', async () => {
      const controller = new AbortController()

      await lookupShowcaseDatasets(IDENTIFIERS, controller.signal)

      expect(lastInit().signal).toBe(controller.signal)
    })

    it('rethrows a cancellation unchanged', async () => {
      const controller = new AbortController()
      controller.abort()
      fetchMock.mockRejectedValue(controller.signal.reason)

      await expect(lookupShowcaseDatasets(IDENTIFIERS, controller.signal)).rejects.toBe(controller.signal.reason)
    })
  })

  describe('responses', () => {
    it.each(accepted.map(example => [example.name, example] as const))('parses the contract example: %s', async (_, example) => {
      fetchMock.mockResolvedValue(jsonResponse(example.response))

      const result = await lookupShowcaseDatasets(example.request as LookupRequestInput)

      expect(result).toEqual(example.response)
    })

    it('rejects a response that breaks the contract, such as a javascript: access URL', async () => {
      const [first] = accepted
      const unsafe = { datasets: [{ ...(first.response as { datasets: object[] }).datasets[0], accessUrl: 'javascript:alert(1)' }] }
      fetchMock.mockResolvedValue(jsonResponse(unsafe))

      const error = await lookupShowcaseDatasets(first.request as LookupRequestInput).catch((e: unknown) => e)

      expect((error as ShowcaseLookupError).reason).toBe('invalid_response')
    })

    it('rejects a body that is not JSON', async () => {
      fetchMock.mockResolvedValue(new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }))

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e)

      expect((error as ShowcaseLookupError).reason).toBe('invalid_response')
    })

    it('carries the Consent message on a 400', async () => {
      const message = 'Unrecognized field "limit" for mode "stats"'
      fetchMock.mockResolvedValue(jsonResponse({ message }, { status: 400 }))

      const error = await lookupShowcaseDatasets({ mode: 'stats' }).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error.reason).toBe('http')
      expect(error.status).toBe(400)
      expect(error.message).toBe(message)
      await settle()
      expect(ErrorReporter.report).not.toHaveBeenCalled()
    })

    it('carries Retry-After on a 429 with no body', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 429, headers: { 'retry-after': '17' } }))

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error.reason).toBe('http')
      expect(error.status).toBe(429)
      expect(error.retryAfterSeconds).toBe(17)
      await settle()
      expect(ErrorReporter.report).not.toHaveBeenCalled()
    })

    // Consent's @RolesAllowed refusal, through its ForbiddenExceptionMapper.
    // Consent's error shape. The @RolesAllowed refusal is Jersey's "User not authorized.", which
    // ForbiddenExceptionMapper passes through; it uses "Forbidden" only for an empty message.
    it.each([
      ['the @RolesAllowed refusal', { message: 'User not authorized.', code: 403 }],
      ['a refusal with no message', { message: 'Forbidden', code: 403 }],
    ])('treats %s as forbidden, and does not report it', async (_label, body) => {
      fetchMock.mockResolvedValue(jsonResponse(body, { status: 403 }))

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error.reason).toBe('forbidden')
      expect(error.status).toBe(403)
      await settle()
      expect(ErrorReporter.report).not.toHaveBeenCalled()
    })

    it.each([
      ['a CSRF rejection', jsonResponse({ error: 'csrf_validation_failed' }, { status: 403 })],
      ['JSON without Consent\'s code', jsonResponse({ message: 'Forbidden' }, { status: 403 })],
      ['a page that is not JSON', new Response('<html>Forbidden</html>', { status: 403, headers: { 'content-type': 'text/html' } })],
    ])('keeps %s as an http error, and reports it once', async (_label, response) => {
      fetchMock.mockResolvedValue(response)

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error.reason).toBe('http')
      expect(error.status).toBe(403)
      await vi.waitFor(() => expect(ErrorReporter.report).toHaveBeenCalledOnce())
    })

    it('reports any other failed status, and carries it', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ message: 'down' }, { status: 503 }))

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error).toBeInstanceOf(ShowcaseLookupError)
      expect(error.reason).toBe('http')
      expect(error.status).toBe(503)
      await vi.waitFor(() => expect(ErrorReporter.report).toHaveBeenCalledOnce())
    })

    it('reports a network failure as a network error', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

      const error = await lookupShowcaseDatasets(IDENTIFIERS).catch((e: unknown) => e) as ShowcaseLookupError

      expect(error.reason).toBe('network')
      expect(error.status).toBeUndefined()
    })
  })
})
