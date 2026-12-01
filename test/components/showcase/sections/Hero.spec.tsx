import '@testing-library/jest-dom/vitest'
import React from 'react'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShowcaseHandoffs } from 'src/components/showcase/handoffs'
import {
  ANNOUNCEMENTS_LABEL,
  HERO_STATS_LABEL,
  NEXT_ANNOUNCEMENT_LABEL,
  ONBOARDING_LABEL,
  PREVIOUS_ANNOUNCEMENT_LABEL,
} from 'src/components/showcase/sections/Hero'
import { heroHasContent } from 'src/components/showcase/sections/heroContent'
import { type SectionRegistry, type SectionRegistryEntry, type SectionRendererProps, sectionRegistry } from 'src/components/showcase/sectionRegistry'
import { SHOWCASE_MAIN_HEADING_ID } from 'src/components/showcase/showcaseTemplateContract'
import { ShowcaseTemplate } from 'src/components/showcase/ShowcaseTemplate'
import { lookupShowcaseDatasets, ShowcaseLookupError } from 'src/libs/ajax/ShowcaseCatalog'
import type { Clock } from 'src/showcases/dateWindow'
import { resolveShowcase } from 'src/showcases/defaults'
import { ShowcaseConfigSchema } from 'src/showcases/schema'
import type { RegistryEntry, SectionKey, ShowcaseConfig, ShowcasePartialInput } from 'src/types/showcase'
import { renderWithRouter } from '../../../test-utils'

vi.mock('src/libs/ajax/ShowcaseCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/ajax/ShowcaseCatalog')>(),
  lookupShowcaseDatasets: vi.fn(() => new Promise(() => {})),
}))

const showcase: RegistryEntry = { key: 'quillmere', title: 'Quillmere Data Showcase', status: 'live', flagship: false, order: 1 }

const ContentSection = ({ id, title }: SectionRendererProps<SectionKey>) => (
  <section id={id} aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`}>{title}</h2>
  </section>
)

const hasItems = (section: { items?: readonly unknown[] }) => (section.items ?? []).length > 0

const contentEntry = <K extends SectionKey>(title: string): SectionRegistryEntry<K> => ({
  component: ContentSection as SectionRegistryEntry<K>['component'],
  defaultLabels: { title },
  navigable: true,
  hasRenderableContent: hasItems as SectionRegistryEntry<K>['hasRenderableContent'],
})

/** The real hero, with a test renderer for the workspaces shelf that onboarding links to. */
const registry: SectionRegistry = {
  'hero': sectionRegistry.hero,
  'featured-workspaces': contentEntry('Starter workspaces'),
}

type HeroInput = Extract<NonNullable<ShowcasePartialInput['sections']>['hero'], { enabled: true }>

const emptyHero: HeroInput = { enabled: true, intro: '', stats: [], announcements: [], onboarding: [], primaryCtas: [] }

const workspace = { id: 'ws-1', name: 'Starter', description: 'A workspace', tags: [], launchUrl: 'https://example.org/ws' as const }

const configWith = (hero: Partial<HeroInput>, sections: ShowcasePartialInput['sections'] = {}): ShowcaseConfig =>
  ShowcaseConfigSchema.parse(resolveShowcase({ sections: { hero: { ...emptyHero, ...hero }, ...sections } as ShowcasePartialInput['sections'] }))

const LIVE: ShowcaseHandoffs = { enabled: true, signedIn: true }

/** 2026-11-10, midday UTC. */
const clockAt = (day: string): Clock => () => new Date(`${day}T12:00:00Z`)
const NOV_10 = clockAt('2026-11-10')

const renderHero = (config: ShowcaseConfig, { clock = NOV_10, handoffs = LIVE }: { clock?: Clock, handoffs?: ShowcaseHandoffs } = {}) => renderWithRouter(
  <ShowcaseTemplate entry={showcase} config={config} handoffs={handoffs} lookupsEnabled registry={registry} clock={clock} />,
  { route: '/showcase/quillmere' },
)

const announcement = (id: string, startDate: string, endDate: string, url = `https://example.org/${id}`) =>
  ({ id, text: `Announcement ${id}`, url, startDate, endDate }) as HeroInput['announcements'][number]

const heroRegion = () => document.getElementById('hero')!
const announcements = () => screen.queryByRole('region', { name: ANNOUNCEMENTS_LABEL })

describe('Hero heading', () => {
  it('is the page h1 and the skip link target, with the config title', () => {
    renderHero(configWith({ title: 'Welcome to Quillmere', intro: 'Data for everyone' }))
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent('Welcome to Quillmere')
    expect(heading).toHaveAttribute('id', SHOWCASE_MAIN_HEADING_ID)
    expect(heading).toHaveAttribute('tabindex', '-1')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('falls back to the showcase title when the config sets none', () => {
    renderHero(configWith({ intro: 'Data for everyone' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(showcase.title)
  })

  it('is not a region landmark, so it does not repeat the masthead region\'s name', () => {
    renderHero(configWith({ intro: 'Data for everyone' }))
    expect(heroRegion()).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: showcase.title })).toBeNull()
  })

  it('leaves the h1 to the template when the hero has no content', () => {
    renderHero(configWith({ title: 'Welcome to Quillmere' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(showcase.title)
    expect(document.getElementById('hero')).toBeNull()
  })
})

describe('Hero copy and links', () => {
  it('shows the subtitle and intro', () => {
    renderHero(configWith({ subtitle: 'A partner showcase', intro: 'Data for everyone' }))
    expect(screen.getByText('A partner showcase')).toBeInTheDocument()
    expect(screen.getByText('Data for everyone')).toBeInTheDocument()
  })

  it('renders the calls to action as links, in config order', () => {
    renderHero(configWith({
      primaryCtas: [{ label: 'Browse data', url: '/datalibrary' }, { label: 'Read the guide', url: 'https://example.org/guide' }],
    }))
    const links = within(heroRegion()).getAllByRole('link').map(link => link.textContent)
    expect(links).toEqual(['Browse data', 'Read the guide'])
    expect(screen.getByRole('link', { name: 'Read the guide' })).toHaveAttribute('href', 'https://example.org/guide')
  })

  it('lists the onboarding links under their own heading', () => {
    renderHero(configWith({ onboarding: [{ label: 'Take the tour', url: 'https://example.org/tour' }] }))
    const list = screen.getByRole('list', { name: ONBOARDING_LABEL })
    expect(within(list).getByRole('link', { name: 'Take the tour' })).toBeInTheDocument()
  })

  it('shows a same-page link when its target section is visible', () => {
    renderHero(
      configWith({ onboarding: [{ label: 'Start in a workspace', url: '#featured-workspaces' }] }, { 'featured-workspaces': { enabled: true, items: [workspace] } }),
    )
    expect(screen.getByRole('link', { name: 'Start in a workspace' })).toHaveAttribute('href', '#featured-workspaces')
  })

  it('hides a same-page link, and its empty list, when the target section is not visible', () => {
    renderHero(configWith({
      intro: 'Data for everyone',
      onboarding: [{ label: 'Start in a workspace', url: '#featured-workspaces' }],
      primaryCtas: [{ label: 'See workspaces', url: '#featured-workspaces' }],
    }))
    expect(within(heroRegion()).queryByRole('link')).toBeNull()
    expect(screen.queryByRole('list', { name: ONBOARDING_LABEL })).toBeNull()
    expect(screen.queryByRole('heading', { name: ONBOARDING_LABEL })).toBeNull()
  })
})

describe('Hero announcements', () => {
  const three = [
    announcement('a', '2026-11-01', '2026-11-30'),
    announcement('b', '2026-11-05', '2026-11-20'),
    announcement('c', '2026-10-01', '2026-12-31'),
  ]

  it.each([
    ['the day before the window', '2026-11-09', false],
    ['the first day of the window', '2026-11-10', true],
    ['the last day of the window', '2026-11-12', true],
    ['the day after the window', '2026-11-13', false],
  ])('on %s, shown is %s', (_, day, shown) => {
    renderHero(configWith({ intro: 'Hi', announcements: [announcement('a', '2026-11-10', '2026-11-12')] }), { clock: clockAt(day) })
    expect(screen.queryByText('Announcement a') !== null).toBe(shown)
  })

  it('shows no panel when no announcement is current', () => {
    renderHero(configWith({ intro: 'Hi', announcements: [announcement('a', '2026-01-01', '2026-01-31')] }))
    expect(announcements()).toBeNull()
  })

  it('shows one announcement as a link, with no controls', () => {
    renderHero(configWith({ announcements: [announcement('a', '2026-11-01', '2026-11-30')] }))
    const panel = announcements()!
    expect(within(panel).getByRole('link', { name: 'Announcement a' })).toHaveAttribute('href', 'https://example.org/a')
    expect(within(panel).queryByRole('button')).toBeNull()
    expect(within(panel).queryByText(/of/)).toBeNull()
  })

  it('shows one announcement at a time, with its position', () => {
    renderHero(configWith({ announcements: three }))
    const panel = announcements()!
    expect(within(panel).getByText('1 of 3')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Announcement a' })).toBeInTheDocument()
    // Inactive announcements leave the tab order and the accessibility tree (D6).
    expect(screen.queryByText('Announcement b')).toBeNull()
    expect(screen.queryByText('Announcement c')).toBeNull()
  })

  it('moves forward and back, and wraps at both ends', async () => {
    const user = userEvent.setup()
    renderHero(configWith({ announcements: three }))
    const panel = announcements()!
    const next = within(panel).getByRole('button', { name: NEXT_ANNOUNCEMENT_LABEL })
    const previous = within(panel).getByRole('button', { name: PREVIOUS_ANNOUNCEMENT_LABEL })

    await user.click(next)
    expect(within(panel).getByText('2 of 3')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Announcement b' })).toBeInTheDocument()
    await user.click(next)
    await user.click(next)
    expect(within(panel).getByText('1 of 3')).toBeInTheDocument()
    await user.click(previous)
    expect(within(panel).getByText('3 of 3')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Announcement c' })).toBeInTheDocument()
  })

  it('counts only current announcements', () => {
    renderHero(configWith({ announcements: [...three, announcement('old', '2026-01-01', '2026-01-31')] }))
    expect(within(announcements()!).getByText('1 of 3')).toBeInTheDocument()
  })

  it('leaves out an announcement whose same-page target is not visible', () => {
    renderHero(configWith({
      announcements: [announcement('a', '2026-11-01', '2026-11-30'), announcement('ws', '2026-11-01', '2026-11-30', '#featured-workspaces')],
    }))
    const panel = announcements()!
    expect(within(panel).queryByRole('button')).toBeNull()
    expect(screen.queryByText('Announcement ws')).toBeNull()
  })

  it('uses two desktop columns only when an announcement shows', () => {
    // The grid is the h1's grandparent; its two-column rule lives in the Emotion stylesheet.
    const hasColumns = () => {
      const grid = screen.getByRole('heading', { level: 1 }).parentElement!.parentElement!
      const css = [...document.querySelectorAll('style')].map(style => style.textContent).join('\n')
      return [...grid.classList].some(name => css.includes(`.${name}{grid-template-columns`))
    }
    const { unmount } = renderHero(configWith({ intro: 'Hi', announcements: three }))
    expect(hasColumns()).toBe(true)
    unmount()
    renderHero(configWith({ intro: 'Hi', announcements: [announcement('old', '2026-01-01', '2026-01-31')] }))
    expect(hasColumns()).toBe(false)
  })

  it('announces the new announcement politely when it changes', () => {
    renderHero(configWith({ announcements: three }))
    const link = within(announcements()!).getByRole('link', { name: 'Announcement a' })
    expect(link.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite')
  })
})

describe('Hero announcements across UTC midnight', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const ending = announcement('ending', '2026-11-01', '2026-11-10')
  const starting = announcement('starting', '2026-11-11', '2026-11-30')
  const systemTime: Clock = () => new Date()

  it('swaps the announcements at midnight on an open page', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-10T23:59:30Z') })
    renderHero(configWith({ intro: 'Hi', announcements: [ending, starting] }), { clock: systemTime })
    expect(screen.getByText('Announcement ending')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
    })
    expect(screen.queryByText('Announcement ending')).toBeNull()
    expect(screen.getByText('Announcement starting')).toBeInTheDocument()
  })

  const lasting = announcement('lasting', '2026-11-01', '2026-11-30')
  const pastMidnight = () => act(async () => {
    await vi.advanceTimersByTimeAsync(31_000)
  })

  it('moves focus to the panel heading when the focused control goes away', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-10T23:59:30Z') })
    renderHero(configWith({ intro: 'Hi', announcements: [ending, lasting] }), { clock: systemTime })
    act(() => screen.getByRole('button', { name: NEXT_ANNOUNCEMENT_LABEL }).focus())
    await pastMidnight()
    expect(screen.queryByRole('button', { name: NEXT_ANNOUNCEMENT_LABEL })).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: ANNOUNCEMENTS_LABEL })).toHaveFocus()
  })

  it('moves focus to the page h1 when the panel goes away', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-10T23:59:30Z') })
    renderHero(configWith({ intro: 'Hi', announcements: [ending] }), { clock: systemTime })
    act(() => screen.getByRole('link', { name: 'Announcement ending' }).focus())
    await pastMidnight()
    expect(announcements()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('leaves focus where the visitor moved it', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-10T23:59:30Z') })
    const ctas = [{ label: 'Browse data', url: 'https://example.org/browse' as const }]
    renderHero(configWith({ intro: 'Hi', primaryCtas: ctas, announcements: [ending, lasting] }), { clock: systemTime })
    act(() => screen.getByRole('button', { name: NEXT_ANNOUNCEMENT_LABEL }).focus())
    const browse = screen.getByRole('link', { name: 'Browse data' })
    act(() => browse.focus())
    await pastMidnight()
    expect(browse).toHaveFocus()
  })

  it('checks the day again when a hidden tab shows, as its timer can be late', () => {
    let now = new Date('2026-11-10T23:00:00Z')
    renderHero(configWith({ intro: 'Hi', announcements: [ending, starting] }), { clock: () => now })
    expect(screen.getByText('Announcement ending')).toBeInTheDocument()
    now = new Date('2026-11-11T08:00:00Z')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByText('Announcement starting')).toBeInTheDocument()
  })
})

describe('Hero keyboard order (D7)', () => {
  it('goes intro links, calls to action, onboarding, then the announcement and its controls', async () => {
    const user = userEvent.setup()
    renderHero(configWith({
      primaryCtas: [{ label: 'Browse data', url: 'https://example.org/browse' }],
      onboarding: [{ label: 'Take the tour', url: 'https://example.org/tour' }],
      announcements: [announcement('a', '2026-11-01', '2026-11-30'), announcement('b', '2026-11-01', '2026-11-30')],
    }))
    const order: string[] = []
    for (let i = 0; i < 6; i++) {
      await user.tab()
      const focused = document.activeElement as HTMLElement
      order.push(focused.getAttribute('aria-label') ?? focused.textContent ?? '')
    }
    expect(order).toEqual([
      'Skip to main content',
      'Browse data',
      'Take the tour',
      'Announcement a',
      PREVIOUS_ANNOUNCEMENT_LABEL,
      NEXT_ANNOUNCEMENT_LABEL,
    ])
  })
})

describe('Hero stats', () => {
  const tool = { id: 'tool-1', name: 'Tool', description: 'A tool', tags: [], launchUrl: 'https://example.org/tool' as const }
  const stats = () => screen.queryByRole('list', { name: HERO_STATS_LABEL })
  const statValues = () => within(stats()!).getAllByRole('listitem').map(item => item.textContent)

  it('shows the live counts for the hero scope, labeled distinctly, between the intro and the calls to action', async () => {
    vi.mocked(lookupShowcaseDatasets).mockResolvedValueOnce({ studyCount: 1234, datasetCount: 56 } as never)
    renderHero(configWith(
      {
        intro: 'Data for everyone',
        stats: ['studies', 'datasets', 'tools'],
        scope: { dac: ['DAC-1'] },
        primaryCtas: [{ label: 'Browse data', url: 'https://example.org/browse' }],
      },
      { 'featured-tools': { enabled: true, items: [tool] } },
    ))
    await waitFor(() => expect(stats()).not.toBeNull())
    expect(statValues()).toEqual(['1,234 Studies', '56 Datasets', '1 Tool'])
    expect(lookupShowcaseDatasets).toHaveBeenCalledWith({ mode: 'stats', scope: { dac: ['DAC-1'] } }, expect.anything())

    const intro = screen.getByText('Data for everyone')
    const cta = screen.getByRole('link', { name: 'Browse data' })
    expect(intro.compareDocumentPosition(stats()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(stats()!.compareDocumentPosition(cta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('asks for the whole public catalog when the hero has no scope', async () => {
    vi.mocked(lookupShowcaseDatasets).mockResolvedValueOnce({ studyCount: 1, datasetCount: 2 } as never)
    renderHero(configWith({ stats: ['datasets'] }))
    await waitFor(() => expect(stats()).not.toBeNull())
    expect(lookupShowcaseDatasets).toHaveBeenLastCalledWith({ mode: 'stats' }, expect.anything())
  })

  it('hides a stat that is 0', async () => {
    vi.mocked(lookupShowcaseDatasets).mockResolvedValueOnce({ studyCount: 0, datasetCount: 7 } as never)
    renderHero(configWith({ stats: ['studies', 'datasets', 'tools'] }))
    await waitFor(() => expect(stats()).not.toBeNull())
    expect(statValues()).toEqual(['7 Datasets'])
  })

  it('removes the whole strip, tools included, when the lookup fails (D14)', async () => {
    vi.mocked(lookupShowcaseDatasets).mockRejectedValueOnce(new ShowcaseLookupError('network', 'down'))
    renderHero(
      configWith(
        { stats: ['studies', 'tools'], primaryCtas: [{ label: 'Browse data', url: 'https://example.org/browse' }] },
        { 'featured-tools': { enabled: true, items: [tool] } },
      ),
    )
    await waitFor(() => expect(lookupShowcaseDatasets).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(stats()).toBeNull()
    expect(screen.queryByText(/^[0-9]/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Browse data' })).toBeInTheDocument()
  })

  it('shows nothing while the lookup is loading', () => {
    renderHero(configWith({ stats: ['datasets'], intro: 'Hi' }))
    expect(stats()).toBeNull()
  })

  it('shows the tools count without a lookup when the hero asks only for tools', () => {
    vi.mocked(lookupShowcaseDatasets).mockClear()
    renderHero(configWith({ stats: ['tools'] }, { notebooks: { enabled: true, items: [tool, { ...tool, id: 'tool-2' }] } }))
    expect(statValues()).toEqual(['2 Tools'])
    expect(lookupShowcaseDatasets).not.toHaveBeenCalled()
  })
})

describe('Hero with the real masthead (D7)', () => {
  const withMasthead: SectionRegistry = { ...registry, masthead: sectionRegistry.masthead }

  it('keeps one landmark named for the showcase, and tabs from the masthead into the hero', async () => {
    const user = userEvent.setup()
    const config = configWith(
      {
        primaryCtas: [{ label: 'Browse data', url: 'https://example.org/browse' }],
        announcements: [announcement('a', '2026-11-01', '2026-11-30'), announcement('b', '2026-11-01', '2026-11-30')],
      },
      { 'masthead': { enabled: true, logos: [] }, 'featured-workspaces': { enabled: true, items: [workspace] } },
    )
    renderWithRouter(
      <ShowcaseTemplate entry={showcase} config={config} handoffs={LIVE} lookupsEnabled registry={withMasthead} clock={NOV_10} />,
      { route: '/showcase/quillmere' },
    )
    expect(screen.getAllByRole('region', { name: showcase.title })).toHaveLength(1)

    const order: string[] = []
    for (let i = 0; i < 8; i++) {
      await user.tab()
      const focused = document.activeElement as HTMLElement
      order.push(focused.getAttribute('aria-label') ?? focused.getAttribute('placeholder') ?? focused.textContent ?? '')
    }
    expect(order).toEqual([
      'Skip to main content',
      'Search DUOS datasets',
      'Search',
      'Starter workspaces',
      'Browse data',
      'Announcement a',
      PREVIOUS_ANNOUNCEMENT_LABEL,
      NEXT_ANNOUNCEMENT_LABEL,
    ])
  })
})

describe('heroHasContent', () => {
  const hero = (overrides: Partial<HeroInput>) => ({ ...emptyHero, ...overrides }) as Parameters<typeof heroHasContent>[0]

  it.each([
    ['intro text', { intro: 'Data for everyone' }],
    ['a call to action', { primaryCtas: [{ label: 'Go', url: '/datalibrary' as const }] }],
    ['an onboarding link', { onboarding: [{ label: 'Go', url: '/datalibrary' as const }] }],
    ['an announcement', { announcements: [announcement('a', '2026-01-01', '2026-01-02')] }],
    ['a stat', { stats: ['datasets' as const] }],
  ])('is true with %s', (_, overrides) => {
    expect(heroHasContent(hero(overrides))).toBe(true)
  })

  it.each([
    ['nothing', {}],
    ['only blank intro text', { intro: '  \n ' }],
    ['only a title and subtitle', { title: 'Welcome', subtitle: 'Hello' }],
  ])('is false with %s', (_, overrides) => {
    expect(heroHasContent(hero(overrides))).toBe(false)
  })
})
