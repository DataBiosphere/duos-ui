import { describe, expect, it, vi } from 'vitest'
import { createHealthLookup, DEFAULT_LOOKUP_ORIGIN, lookupToken, lookupUrl } from 'src/showcases/health/lookup'
import type { LookupRequestInput } from 'src/types/showcase'

const URL_ = 'https://consent.example.org/api/showcase/datasets'
const IDENTIFIERS: Extract<LookupRequestInput, { mode: 'identifiers' }> = { mode: 'identifiers', section: 'open-access-datasets', identifiers: ['DUOS-000123', 'DUOS-000999'] }
const RANKING: Extract<LookupRequestInput, { mode: 'ranking' }> = { mode: 'ranking', section: 'latest-data-releases', ranking: 'newest' }

const SUMMARY = { identifier: 'DUOS-000123', title: 'Example Cohort', accessManagement: 'open', dacName: null, consentCodes: ['GRU'], participantCount: 10, availableDate: '2026-09-30', accessUrl: null }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

const setup = (...responses: Array<Response | Error>) => {
  const fetchMock = vi.fn<typeof fetch>()
  responses.forEach(response => response instanceof Error ? fetchMock.mockRejectedValueOnce(response) : fetchMock.mockResolvedValueOnce(response))
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined)
  const lookup = createHealthLookup({ url: URL_, token: 'test-token', fetch: fetchMock, retry: { attempts: 3, baseDelayMs: 10, maxDelayMs: 1_000, sleep } })
  return { fetchMock, sleep, lookup }
}

describe('lookupUrl', () => {
  it('defaults to production Consent', () => {
    expect(lookupUrl(undefined)).toBe(`${DEFAULT_LOOKUP_ORIGIN}/api/showcase/datasets`)
    expect(lookupUrl('  ')).toBe(`${DEFAULT_LOOKUP_ORIGIN}/api/showcase/datasets`)
  })

  it('keeps only the origin of a configured URL', () => {
    expect(lookupUrl('https://consent.dsde-dev.broadinstitute.org/api/other?x=1')).toBe('https://consent.dsde-dev.broadinstitute.org/api/showcase/datasets')
  })

  it.each(['not a url', 'ftp://consent.example.org', 'javascript:alert(1)'])('rejects %j', (value) => {
    expect(() => lookupUrl(value)).toThrow(/showcase lookup URL/)
  })
})

describe('lookupToken', () => {
  const PRODUCTION = lookupUrl(undefined)

  it('uses the token only for production Consent', () => {
    expect(lookupToken(PRODUCTION, 'test-token', true)).toEqual({ token: 'test-token' })
    expect(lookupToken(lookupUrl('https://consent.dsde-dev.broadinstitute.org'), 'test-token', true)).toEqual({ skipped: 'not-production' })
  })

  it('skips a run without a token, and marks one that expected a token as failed', () => {
    expect(lookupToken(PRODUCTION, undefined, false)).toEqual({ skipped: 'no-token' })
    expect(lookupToken(PRODUCTION, undefined, true)).toEqual({ skipped: 'token-failed' })
  })

  it('skips another Consent without failing, even when the expected token is missing', () => {
    expect(lookupToken(lookupUrl('https://consent.dsde-dev.broadinstitute.org'), undefined, true)).toEqual({ skipped: 'not-production' })
  })
})

describe('createHealthLookup', () => {
  it('posts the request as JSON with the token', async () => {
    const { fetchMock, lookup } = setup(json({ datasets: [SUMMARY] }))

    await lookup(IDENTIFIERS)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(URL_)
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual(IDENTIFIERS)
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json', 'Accept': 'application/json', 'Authorization': 'Bearer test-token', 'X-App-ID': 'DUOS' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('returns the parsed response for its mode', async () => {
    const { lookup } = setup(json({ datasets: [SUMMARY, { identifier: 'DUOS-000999', status: 'unavailable' }] }))

    expect(await lookup(IDENTIFIERS)).toEqual({ kind: 'ok', data: { datasets: [SUMMARY, { identifier: 'DUOS-000999', status: 'unavailable' }] } })
  })

  it('refuses to send the token over http', () => {
    expect(() => createHealthLookup({ url: 'http://consent.example.org/api/showcase/datasets', token: 'test-token' })).toThrow(/not https/)
  })

  it.each([401, 403])('marks the lookup unreachable at once when Consent refuses the token with %i', async (status) => {
    const { fetchMock, lookup } = setup(new Response(null, { status }))

    expect(await lookup(IDENTIFIERS)).toEqual({ kind: 'failed', reason: `Consent refused the token with ${status}`, unreachable: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a 503', new Response(null, { status: 503 })],
    ['a 408', new Response(null, { status: 408 })],
    ['a 429', new Response(null, { status: 429 })],
    ['a network error', new TypeError('fetch failed')],
  ])('retries %s before answering', async (_, first) => {
    const { fetchMock, lookup } = setup(first, json({ datasets: [] }))

    expect(await lookup(RANKING)).toEqual({ kind: 'ok', data: { datasets: [] } })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([429, 503, 408])('waits for the Retry-After of a %i', async (status) => {
    const { sleep, lookup } = setup(new Response(null, { status, headers: { 'retry-after': '3' } }), json({ datasets: [] }))

    await lookup(RANKING)

    expect(sleep).toHaveBeenCalledWith(1_000)
  })

  it('fails once the retries run out, with the last reason', async () => {
    const { fetchMock, lookup } = setup(new Response(null, { status: 502 }), new Response(null, { status: 503 }), new Response(null, { status: 504 }))

    expect(await lookup(RANKING)).toEqual({ kind: 'failed', reason: 'the lookup answered 504, after 3 attempts', unreachable: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('fails a 400 at once', async () => {
    const { fetchMock, lookup } = setup(json({ message: 'identifiers exceeds 200' }, 400))

    expect(await lookup(IDENTIFIERS)).toEqual({ kind: 'failed', reason: 'the lookup answered 400', unreachable: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a response whose body is cut off', async () => {
    const cutOff = new Response(new ReadableStream({ pull: controller => controller.error(new TypeError('terminated')) }), { status: 200 })
    const { fetchMock, lookup } = setup(cutOff, json({ datasets: [] }))

    expect(await lookup(RANKING)).toEqual({ kind: 'ok', data: { datasets: [] } })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not follow a redirect, which could carry the token elsewhere', async () => {
    const { fetchMock, lookup } = setup(new Response(null, { status: 301, headers: { location: 'https://consent.example.org/api/showcase/datasets' } }))

    expect(await lookup(IDENTIFIERS)).toEqual({ kind: 'failed', reason: 'the lookup redirected with 301', unreachable: false })
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe('manual')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails a body that is not JSON', async () => {
    const { lookup } = setup(new Response('<html>', { status: 200 }))

    expect(await lookup(IDENTIFIERS)).toEqual({ kind: 'failed', reason: 'the lookup returned a body that is not JSON', unreachable: false })
  })

  it('fails a response outside the contract for its mode', async () => {
    // A ranking response never carries an unavailable result.
    const { lookup } = setup(json({ datasets: [{ identifier: 'DUOS-000999', status: 'unavailable' }] }))

    expect(await lookup(RANKING)).toEqual({ kind: 'failed', reason: 'the lookup returned a response outside the contract', unreachable: false })
  })
})
