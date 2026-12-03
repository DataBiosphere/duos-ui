import { describe, expect, it, vi } from 'vitest'
import { checkLink, checkLinks, collectLinks, type LinkShowcase, USER_AGENT } from 'src/showcases/health/checkLinks'

const showcase = (key: string, sections: Record<string, unknown>, status: 'live' | 'hidden' = 'live'): LinkShowcase =>
  ({ entry: { key, status }, config: { sections } as never })

const PARTNER = showcase('partner', {
  'hero': { enabled: true, cta: { label: 'Explore', url: 'https://partner.example.org/' } },
  'featured-tools': {
    enabled: true,
    items: [
      { id: 'tool-1', launchUrl: 'https://tools.example.org/launch', docsUrl: '/help' },
      { id: 'tool-2', launchUrl: 'https://partner.example.org/', url: '#latest-data-releases' },
    ],
  },
  'notebooks': { enabled: false, items: [{ id: 'nb', url: 'https://off.example.org/' }] },
})

const FLAGSHIP = showcase('flagship-key', { hero: { enabled: true, cta: { label: 'Go', url: 'https://partner.example.org/' } } }, 'hidden')

const answer = (status: number, headers: Record<string, string> = {}) => new Response(status === 204 || status === 304 ? null : 'body', { status, headers })

const setup = (respond: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const fetchMock = vi.fn<typeof fetch>(async (url, init) => respond(String(url), init ?? {}))
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined)
  return { fetchMock, sleep, options: { fetch: fetchMock, retry: { attempts: 3, baseDelayMs: 10, maxDelayMs: 1_000, sleep } } }
}

const methods = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([, init]) => (init as RequestInit).method)

describe('collectLinks', () => {
  it('collects each external link once, with every place it appears', () => {
    const links = collectLinks([PARTNER, FLAGSHIP])

    expect([...links.keys()]).toEqual(['https://partner.example.org/', 'https://tools.example.org/launch'])
    expect(links.get('https://partner.example.org/')).toEqual([
      { showcase: 'partner', status: 'live', path: 'sections.hero.cta.url' },
      { showcase: 'partner', status: 'live', path: 'sections.featured-tools.items.1.launchUrl' },
      { showcase: 'flagship-key', status: 'hidden', path: 'sections.hero.cta.url' },
    ])
  })

  it('skips expired announcements, and checks current ones and those not started yet', () => {
    const hero = showcase('partner', {
      hero: {
        enabled: true,
        announcements: [
          { id: 'past', text: 'Past', url: 'https://past.example.org/', startDate: '2026-01-01', endDate: '2026-01-31' },
          { id: 'now', text: 'Now', url: 'https://now.example.org/', startDate: '2026-11-01', endDate: '2026-11-30' },
          { id: 'later', text: 'Later', url: 'https://later.example.org/', startDate: '2026-12-01', endDate: '2026-12-31' },
        ],
      },
    })

    expect([...collectLinks([hero], () => new Date('2026-11-13T12:00:00Z')).keys()]).toEqual(['https://now.example.org/', 'https://later.example.org/'])
  })

  it('keeps a section\'s links whatever its own event dates are', () => {
    const conference = showcase('partner', {
      'community-conference': { enabled: true, startDate: '2026-05-01', endDate: '2026-05-03', registration: { state: 'open', url: 'https://conference.example.org/register' } },
    })

    expect([...collectLinks([conference], () => new Date('2026-11-13T12:00:00Z')).keys()]).toEqual(['https://conference.example.org/register'])
  })

  it('skips same-origin paths, anchors and disabled sections', () => {
    const urls = [...collectLinks([PARTNER]).keys()]

    expect(urls).not.toContain('/help')
    expect(urls).not.toContain('#latest-data-releases')
    expect(urls).not.toContain('https://off.example.org/')
  })
})

describe('checkLink', () => {
  it('accepts a successful HEAD with one request, named generically', async () => {
    const { fetchMock, options } = setup(() => answer(200))

    expect(await checkLink('https://ok.example.org/', options)).toEqual({ kind: 'ok' })
    expect(methods(fetchMock)).toEqual(['HEAD'])
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ 'User-Agent': USER_AGENT })
  })

  it('tries GET when a site rejects HEAD', async () => {
    const { fetchMock, options } = setup((_, init) => answer(init.method === 'HEAD' ? 405 : 200))

    expect(await checkLink('https://ok.example.org/', options)).toEqual({ kind: 'ok' })
    expect(methods(fetchMock)).toEqual(['HEAD', 'GET'])
  })

  it('tries GET when HEAD gets no answer at all', async () => {
    const { fetchMock, options } = setup((_, init) => {
      if (init.method === 'HEAD') throw new TypeError('fetch failed', { cause: new Error('socket hang up') })
      return answer(200)
    })

    expect(await checkLink('https://ok.example.org/', options)).toEqual({ kind: 'ok' })
    expect(methods(fetchMock)).toEqual(['HEAD', 'GET'])
  })

  it('waits for the Retry-After of a HEAD 429 before any GET', async () => {
    let calls = 0
    const { fetchMock, sleep, options } = setup(() => ++calls === 1 ? answer(429, { 'retry-after': '30' }) : answer(200))

    expect(await checkLink('https://busy.example.org/', options)).toEqual({ kind: 'ok' })
    expect(methods(fetchMock)).toEqual(['HEAD', 'HEAD'])
    expect(sleep).toHaveBeenCalledWith(1_000)
  })

  it('retries a 408 like a 5xx', async () => {
    let calls = 0
    const { options } = setup(() => answer(++calls <= 2 ? 408 : 200))

    expect(await checkLink('https://slow.example.org/', options)).toEqual({ kind: 'ok' })
  })

  it.each([404, 410])('reports %i as broken without retrying', async (status) => {
    const { fetchMock, options } = setup(() => answer(status))

    expect(await checkLink('https://gone.example.org/', options)).toEqual({ kind: 'broken', httpStatus: status, reason: `answered ${status}` })
    expect(methods(fetchMock)).toEqual(['HEAD', 'GET'])
  })

  it.each([401, 403, 400, 405, 451])('reports %i as unverified, since sites answer bots that way', async (status) => {
    const { options } = setup(() => answer(status))

    expect(await checkLink('https://guarded.example.org/', options)).toEqual({ kind: 'unverified', httpStatus: status, reason: `answered ${status}` })
  })

  it('retries a 5xx and accepts the answer that follows', async () => {
    let calls = 0
    const { sleep, options } = setup(() => answer(++calls <= 2 ? 503 : 200))

    expect(await checkLink('https://flaky.example.org/', options)).toEqual({ kind: 'ok' })
    expect(sleep).toHaveBeenCalledTimes(1)
  })

  it('reports a 5xx that outlasts the retries as broken', async () => {
    const { fetchMock, options } = setup(() => answer(502))

    expect(await checkLink('https://down.example.org/', options)).toEqual({ kind: 'broken', httpStatus: 502, reason: 'answered 502, after 3 attempts' })
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('reports a link that never answers as broken, after retrying', async () => {
    const { fetchMock, options } = setup(() => {
      throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND nowhere.example.org') })
    })

    expect(await checkLink('https://nowhere.example.org/', options)).toEqual({
      kind: 'broken',
      reason: 'no answer (fetch failed: getaddrinfo ENOTFOUND nowhere.example.org), after 3 attempts',
    })
    // HEAD, then GET, on each attempt.
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('honors Retry-After and reports a 429 that never clears as unverified', async () => {
    const { sleep, options } = setup(() => answer(429, { 'retry-after': '0' }))

    expect(await checkLink('https://busy.example.org/', options)).toEqual({ kind: 'unverified', httpStatus: 429, reason: 'answered 429, after 3 attempts' })
    // A Retry-After of 0 still waits the backoff.
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([10, 20])
  })

  const redirect = (location: string) => answer(302, { location })

  it('follows redirects itself, to public https hosts only', async () => {
    const { fetchMock, options } = setup(url => url === 'https://old.example.org/a' ? redirect('/b') : url === 'https://old.example.org/b' ? redirect('https://new.example.org/') : answer(200))

    expect(await checkLink('https://old.example.org/a', options)).toEqual({ kind: 'ok' })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['https://old.example.org/a', 'https://old.example.org/b', 'https://new.example.org/'])
    expect(fetchMock.mock.calls.every(([, init]) => init?.redirect === 'manual')).toBe(true)
  })

  it.each([
    ['http://plain.example.org/', 'http://plain.example.org'],
    ['https://169.254.169.254/latest/meta-data', 'https://169.254.169.254'],
    ['https://[::1]/', 'https://[::1]'],
    ['https://localhost:8443/', 'https://localhost:8443'],
    ['https://vault.internal/', 'https://vault.internal'],
    ['https://localhost./', 'https://localhost.'],
    ['https://metadata.google.internal./', 'https://metadata.google.internal.'],
    ['https://intranet/', 'https://intranet'],
  ])('does not request a redirect to %s, and reports the link as unverified', async (target, shown) => {
    const { fetchMock, options } = setup(() => redirect(target))

    expect(await checkLink('https://moved.example.org/', options)).toEqual({ kind: 'unverified', reason: `redirects to ${shown}, which the check does not request` })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['https://moved.example.org/', 'https://moved.example.org/'])
  })

  it('reports a redirect loop as broken', async () => {
    const { options } = setup(() => redirect('https://loop.example.org/'))

    expect(await checkLink('https://loop.example.org/', options)).toEqual({ kind: 'broken', reason: 'no answer (more than 10 redirects), after 3 attempts' })
  })
})

describe('checkLinks', () => {
  it('reports broken and unverified links separately, each with its locations', async () => {
    const { fetchMock, options } = setup(url => answer(url.startsWith('https://tools.') ? 404 : 403))

    const report = await checkLinks([PARTNER, FLAGSHIP], options)

    expect(report.checked).toBe(2)
    expect(report.broken).toEqual([{
      url: 'https://tools.example.org/launch',
      httpStatus: 404,
      reason: 'answered 404',
      locations: [{ showcase: 'partner', status: 'live', path: 'sections.featured-tools.items.0.launchUrl' }],
    }])
    expect(report.unverified.map(finding => [finding.url, finding.locations.length])).toEqual([['https://partner.example.org/', 3]])
    // One HEAD and one GET per link, however often it appears.
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('requests one host one link at a time, and several hosts at once', async () => {
    const pages = (host: string) => ({ enabled: true, items: [1, 2, 3].map(n => ({ id: `${host}-${n}`, url: `https://${host}.example.org/${n}` })) })
    const active = new Map<string, number>()
    let mostPerHost = 0
    let mostAtOnce = 0
    const { options } = setup(async (url) => {
      const { host } = new URL(url)
      active.set(host, (active.get(host) ?? 0) + 1)
      mostPerHost = Math.max(mostPerHost, active.get(host) ?? 0)
      mostAtOnce = Math.max(mostAtOnce, [...active.values()].reduce((sum, count) => sum + count, 0))
      await new Promise(resolve => setTimeout(resolve, 1))
      active.set(host, (active.get(host) ?? 0) - 1)
      return answer(200)
    })

    const report = await checkLinks([showcase('partner', { 'featured-tools': pages('a'), 'notebooks': pages('b') })], options)

    expect(report.checked).toBe(6)
    expect(mostPerHost).toBe(1)
    expect(mostAtOnce).toBe(2)
  })

  it('reports a value that is not a URL as broken and checks the other links', async () => {
    const { options } = setup((url) => {
      if (!URL.canParse(url)) throw new TypeError('Invalid URL')
      return answer(200)
    })

    const report = await checkLinks([showcase('partner', { hero: { enabled: true, cta: { url: 'https://' }, more: { url: 'https://ok.example.org/' } } })], options)

    expect(report.checked).toBe(2)
    expect(report.broken.map(finding => finding.url)).toEqual(['https://'])
  })

  it('requests nothing when there are no links', async () => {
    const { fetchMock, options } = setup(() => answer(200))

    expect(await checkLinks([], options)).toEqual({ checked: 0, broken: [], unverified: [] })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
