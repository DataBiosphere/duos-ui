import React from 'react'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DuosHeader, { headerTabsConfig } from 'src/components/DuosHeader'
import { visibleSubTabs } from 'src/components/navigation/subTabVisibility'
import { RESEARCHER_DASHBOARD_ROUTE } from 'src/pages/researcher_console/researcherConsoleRoutes'
import { MY_INSTITUTION_LIBRARY_ROUTE, SO_DASHBOARD_ROUTE } from 'src/pages/signing_official_console/signingOfficialConsoleRoutes'
import { Navigation } from 'src/libs/utils'
import { Storage } from 'src/libs/storage'
import { useUserIsLogged } from 'src/hooks/useSession'
import { NavigationStateProvider } from 'src/contexts/NavigationStateContext'
import { DuosUser } from 'src/types/model'
import { Auth, reportUnconfirmedSignOut } from 'src/libs/auth/auth'
import { NotificationService, dismissBanner, isBannerVisible, onBannerDismissed } from 'src/libs/notificationService'
import { bannerDismissalBus } from '../test-utils'
import type { Banner } from 'src/libs/notificationService'

vi.mock('src/hooks/useSession', () => ({
  useUserIsLogged: vi.fn(),
}))

vi.mock('src/libs/notificationService', () => ({
  NotificationService: {
    getActiveBanners: vi.fn().mockResolvedValue([]),
  },
  dismissBanner: vi.fn(),
  isBannerVisible: vi.fn().mockReturnValue(true),
  onBannerDismissed: vi.fn(() => () => {}),
}))

vi.mock('src/components/modals/SupportRequestModal', () => ({
  SupportRequestModal: ({ showModal, onCloseRequest }: { showModal: boolean, onCloseRequest: () => void }) => (
    showModal ? <button onClick={onCloseRequest}>Close support request</button> : null
  ),
}))

vi.mock('src/libs/auth/auth', () => ({
  Auth: {
    signOut: vi.fn().mockResolvedValue({ status: 'confirmed' }),
  },
  reportUnconfirmedSignOut: vi.fn(),
}))

vi.mock('src/components/NavigationTabsComponent', () => ({
  NavigationTabsComponent: ({ makeNotifications, tabs, initialTab, isLogged, DuosLogo, orientation, contactUsButton, supportrequestModal, signOut }: {
    makeNotifications: () => React.ReactNode
    tabs: Array<{ label: string, children?: Array<{ label: string }> }>
    initialTab: number
    isLogged: boolean
    DuosLogo: string
    orientation: string
    contactUsButton: React.ReactNode
    supportrequestModal: React.ReactNode
    signOut: () => void
  }) => (
    <div>
      {/* Like the real component; without it the only banners are the mobile ones, hidden at jsdom's 1024px width. */}
      {makeNotifications()}
      {orientation === 'horizontal' && <img src={DuosLogo} alt="DUOS Logo" />}
      {orientation === 'horizontal' && isLogged && (
        <button onClick={signOut}>header sign out</button>
      )}
      {isLogged && tabs.map((tab, i) => (
        <div key={tab.label}>
          <button role="tab" className={i === initialTab ? 'Mui-selected' : ''}>
            {tab.label}
          </button>
          {i === initialTab && tab.children?.map(child => (
            <button key={child.label} role="tab">
              {child.label}
            </button>
          ))}
        </div>
      ))}
      {!isLogged && contactUsButton}
      {orientation === 'horizontal' && supportrequestModal}
    </div>
  ),
}))

const mockUser: DuosUser = {
  createDate: new Date(),
  displayName: 'Test User',
  email: 'test@example.com',
  emailPreference: false,
  isAdmin: false,
  isAlumni: false,
  isChairPerson: false,
  isDataSubmitter: false,
  isMember: false,
  isResearcher: true,
  isSigningOfficial: false,
  roles: [],
  userId: 1,
}

const defaultUser: DuosUser = {
  createDate: new Date(),
  displayName: '',
  email: '',
  emailPreference: false,
  isAdmin: false,
  isAlumni: false,
  isChairPerson: false,
  isDataSubmitter: false,
  isMember: false,
  isResearcher: false,
  isSigningOfficial: false,
  roles: [],
  userId: 0,
}

const dismissalBus = bannerDismissalBus()

beforeEach(() => {
  vi.clearAllMocks()
  dismissalBus.reset()
  vi.mocked(onBannerDismissed).mockImplementation(dismissalBus.subscribe)
  vi.mocked(dismissBanner).mockImplementation(dismissalBus.publish)
})

afterEach(() => vi.restoreAllMocks())

const mountHeader = async (path: string, user?: DuosUser) => {
  // Auth state comes from the BFF session probe now, not localStorage.
  vi.mocked(useUserIsLogged).mockReturnValue(!!user)
  vi.spyOn(Storage, 'getCurrentUser').mockReturnValue(user ?? defaultUser)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <NavigationStateProvider>
          <Routes>
            <Route path="*" element={<DuosHeader classes={{ drawerPaper: '' }} />} />
          </Routes>
        </NavigationStateProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await act(async () => {})
}

/**
 * Mounts the header at `path` and hands back a function that navigates to `destination` within the
 * same NavigationStateProvider. This is the only way to exercise the navigation-context tier: a
 * fresh mount always starts with `activeTab` undefined.
 */
const mountHeaderThenNavigate = async (path: string, destination: string, user: DuosUser) => {
  vi.mocked(useUserIsLogged).mockReturnValue(true)
  vi.spyOn(Storage, 'getCurrentUser').mockReturnValue(user)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  const GoToDestination: React.FC = () => {
    const navigate = useNavigate()
    return <button onClick={() => navigate(destination)}>go to destination</button>
  }

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <NavigationStateProvider>
          <Routes>
            <Route
              path="*"
              element={(
                <>
                  <DuosHeader classes={{ drawerPaper: '' }} />
                  <GoToDestination />
                </>
              )}
            />
          </Routes>
        </NavigationStateProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await act(async () => {})

  return () => {
    fireEvent.click(screen.getByRole('button', { name: 'go to destination' }))
  }
}

describe('DuosHeader', () => {
  describe('Unauthenticated User', () => {
    it('displays the DUOS logo', async () => {
      await mountHeader('/home')
      expect(screen.getAllByAltText('DUOS Logo').length).toBeGreaterThan(0)
    })

    it('displays Contact Us button', async () => {
      await mountHeader('/home')
      expect(screen.getByRole('button', { name: /Contact Us/ })).toBeInTheDocument()
    })
  })

  describe('Authenticated Researcher', () => {
    it('displays Researcher Console tab', async () => {
      await mountHeader(RESEARCHER_DASHBOARD_ROUTE, mockUser)
      expect(screen.getByRole('tab', { name: 'Researcher Console' })).toBeInTheDocument()
    })

    // The section pages are registered as sub-tabs only so their URLs resolve to this tab; the
    // Dashboard's tiles are the only advertised route to them, so the bar must not list them.
    it('keeps the Researcher Console section pages out of the sub-tab bar', () => {
      const researcherConsole = headerTabsConfig.find(tab => tab.label === 'Researcher Console')

      expect(visibleSubTabs(researcherConsole?.children, { ...mockUser, isDataSubmitter: true }))
        .toEqual([])
    })
  })

  describe('Authenticated Admin', () => {
    it('displays Admin Console tab', async () => {
      await mountHeader('/admin_manage_dar_collections', { ...mockUser, isAdmin: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'Admin Console' })).toBeInTheDocument()
    })

    it('displays the DAA Associations subtab for an admin', async () => {
      await mountHeader('/admin_manage_dar_collections', { ...mockUser, isAdmin: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'DAA Associations' })).toBeInTheDocument()
    })

    it('points the Admin Console DAA Associations subtab at the admin route', () => {
      const adminConsole = headerTabsConfig.find(tab => tab.label === 'Admin Console')
      const daaAssociations = adminConsole?.children?.find(subTab => subTab.label === 'DAA Associations')

      expect(daaAssociations?.link).toEqual('/admin_daa_associations')
    })

    it('lands the Admin Console tab on its Dashboard, which hides the sub-tab bar', () => {
      const adminConsole = headerTabsConfig.find(tab => tab.label === 'Admin Console')

      expect(adminConsole?.link).toEqual('/admin_console/dashboard')
      expect(adminConsole?.children?.[0]).toEqual({
        label: 'Dashboard',
        link: '/admin_console/dashboard',
        hideSubTabBar: true,
      })
    })

    it('highlights Admin Console on its Dashboard', async () => {
      await mountHeader('/admin_console/dashboard', { ...mockUser, isAdmin: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'Admin Console' })).toHaveClass('Mui-selected')
    })

    it('lists Metrics under the Admin Console and highlights the console there', async () => {
      await mountHeader('/admin_console/metrics', { ...mockUser, isAdmin: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'Admin Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Metrics' })).toBeInTheDocument()
    })

    it('highlights Admin Console on /admin_daa_associations', async () => {
      await mountHeader('/admin_daa_associations', { ...mockUser, isAdmin: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'Admin Console' })).toHaveClass('Mui-selected')
    })
  })

  describe('Authenticated Signing Official', () => {
    it('displays SO Console tab', async () => {
      await mountHeader('/signing_official_console/library_cards', { ...mockUser, isSigningOfficial: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'SO Console' })).toBeInTheDocument()
    })
  })

  describe('Authenticated DAC Console', () => {
    it('displays DAC Console tab for a chairperson', async () => {
      await mountHeader('/dac_console', { ...mockUser, isChairPerson: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'DAC Console' })).toBeInTheDocument()
    })

    it('displays DAC Console tab for a member', async () => {
      await mountHeader('/dac_console', { ...mockUser, isMember: true, isResearcher: false })
      expect(screen.getByRole('tab', { name: 'DAC Console' })).toBeInTheDocument()
    })

    it('keeps dashboard-only destinations out of the sub-tab bar', () => {
      const dacConsole = headerTabsConfig.find(tab => tab.label === 'DAC Console')

      expect(visibleSubTabs(dacConsole?.children, { ...mockUser, isChairPerson: true }))
        .toEqual([])
    })

    it('selects the DAC Console tab on its Manage DACs route without navigation state', async () => {
      const adminChair = {
        ...mockUser,
        isAdmin: true,
        isChairPerson: true,
        isResearcher: false,
      }
      await mountHeader('/dac_console/manage_dac', adminChair)

      expect(screen.getByRole('tab', { name: 'DAC Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Admin Console' })).not.toHaveClass('Mui-selected')
    })
  })

  describe('Data Library tab', () => {
    it.each([
      ['an admin', { isAdmin: true }],
      ['a signing official', { isSigningOfficial: true }],
      ['a DAC chair', { isChairPerson: true }],
      ['a DAC member', { isMember: true }],
      ['a researcher', { isResearcher: true }],
    ])('renders for %s', async (_label, roles) => {
      await mountHeader('/profile', { ...mockUser, isResearcher: false, ...roles })
      expect(screen.getByRole('tab', { name: 'Data Library' })).toBeInTheDocument()
    })

    it('is the first tab in the bar', () => {
      expect(headerTabsConfig[0].label).toEqual('Data Library')
      expect(headerTabsConfig[0].link).toEqual('/datalibrary')
    })

    it('highlights the Data Library and no console on /datalibrary', async () => {
      const everyRole = { ...mockUser, isAdmin: true, isSigningOfficial: true, isChairPerson: true }
      await mountHeader('/datalibrary', everyRole)

      expect(screen.getByRole('tab', { name: 'Data Library' })).toHaveClass('Mui-selected')
      for (const console of ['Admin Console', 'SO Console', 'DAC Console', 'Researcher Console']) {
        expect(screen.getByRole('tab', { name: console })).not.toHaveClass('Mui-selected')
      }
    })

    it('stays highlighted on the other library versions', async () => {
      await mountHeader('/datalibrary/anvil', mockUser)
      expect(screen.getByRole('tab', { name: 'Data Library' })).toHaveClass('Mui-selected')
    })

    it.each([
      '/studies/123',
      '/studies/name/Framingham%20Heart%20Study',
      '/dataset/DUOS-000001',
    ])('stays highlighted on a fresh load of %s', async (path) => {
      const everyRole = {
        ...mockUser,
        isAdmin: true,
        isSigningOfficial: true,
        isChairPerson: true,
        isMember: true,
      }
      await mountHeader(path, everyRole)

      expect(screen.getByRole('tab', { name: 'Data Library' })).toHaveClass('Mui-selected')
      for (const console of ['Admin Console', 'SO Console', 'DAC Console', 'Researcher Console']) {
        expect(screen.getByRole('tab', { name: console })).not.toHaveClass('Mui-selected')
      }
    })

    // The hidden /studies/ and /dataset/ registrations above are there for a cold load only. A
    // detail page opened from inside a console has to leave that console highlighted, otherwise the
    // highlight flips back and forth as the user moves between the results and a study.
    it.each([
      ['SO Console', MY_INSTITUTION_LIBRARY_ROUTE, '/studies/123'],
      ['Admin Console', '/manage_dac', '/dataset/DUOS-000001'],
    ])('leaves %s highlighted when %s links out to %s', async (consoleLabel, from, to) => {
      const everyRole = {
        ...mockUser,
        isAdmin: true,
        isSigningOfficial: true,
        isChairPerson: true,
        isMember: true,
      }
      const goToDetailPage = await mountHeaderThenNavigate(from, to, everyRole)
      expect(screen.getByRole('tab', { name: consoleLabel })).toHaveClass('Mui-selected')

      goToDetailPage()

      expect(screen.getByRole('tab', { name: consoleLabel })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Data Library' })).not.toHaveClass('Mui-selected')
    })

    // The consoles used to carry their own copy of the Data Library sub-tab; the top-level tab
    // replaces all of them.
    it('is the only Data Library entry in the nav config', () => {
      const nested = headerTabsConfig.flatMap(tab => tab.children ?? [])
        .filter(subTab => subTab.link.startsWith('/datalibrary'))
        .map(subTab => subTab.link)

      // The SO's institution-scoped view is the one exception - it is a console section.
      expect(nested).toEqual([MY_INSTITUTION_LIBRARY_ROUTE])
    })

    it('is not a console, so it is never the post-login landing page', async () => {
      const navigate = vi.fn()
      await Navigation.console({ ...mockUser, isSigningOfficial: true, isResearcher: false }, navigate)

      expect(navigate).toHaveBeenCalledWith(SO_DASHBOARD_ROUTE)
    })
  })

  describe('My Institution\'s Data Library', () => {
    const signingOfficial = { ...mockUser, isSigningOfficial: true, isResearcher: false }

    it('highlights SO Console rather than Data Library', async () => {
      await mountHeader(MY_INSTITUTION_LIBRARY_ROUTE, signingOfficial)

      expect(screen.getByRole('tab', { name: 'SO Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Data Library' })).not.toHaveClass('Mui-selected')
    })

    // The SO Console Dashboard tile is the only advertised route to it now.
    it('is kept out of the SO Console sub-tab bar', () => {
      const soConsole = headerTabsConfig.find(tab => tab.label === 'SO Console')

      expect(visibleSubTabs(soConsole?.children, signingOfficial).map(subTab => subTab.label))
        .toEqual(['Dashboard', 'Researcher Status', 'Data Access Requests', 'DAR Approvals', 'DAA Associations'])
    })
  })

  describe('Contact Us Button', () => {
    it('displays Contact Us icon and text', async () => {
      await mountHeader('/home')
      expect(screen.getByAltText('Contact Us Icon')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Contact Us/ })).toHaveTextContent('Contact Us')
    })

    it('changes color on hover', async () => {
      await mountHeader('/home')
      const button = screen.getByRole('button', { name: /Contact Us/ })
      expect(button).toHaveStyle({ color: '#ffffff' })
      fireEvent.mouseEnter(button)
      expect(button).toHaveStyle({ color: '#2FA4E7' })
      fireEvent.mouseLeave(button)
      expect(button).toHaveStyle({ color: '#ffffff' })
    })

    it('opens the support request modal and closes it again', async () => {
      await mountHeader('/home')
      expect(screen.queryByRole('button', { name: 'Close support request' })).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Contact Us/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Close support request' }))
      expect(screen.queryByRole('button', { name: 'Close support request' })).not.toBeInTheDocument()
    })
  })

  describe('Tab Highlighting', () => {
    it('highlights Researcher Console on its dashboard route', async () => {
      await mountHeader(RESEARCHER_DASHBOARD_ROUTE, mockUser)
      expect(screen.getByRole('tab', { name: 'Researcher Console' })).toHaveClass('Mui-selected')
    })

    // Every Researcher Console section must stay in headerTabsConfig. A section that matches no
    // tab entry leaves urlDerivedTab at -1, and the header then highlights whichever console the
    // user happens to have first - Admin, for this fixture.
    it.each([
      '/researcher_console',
      '/datasets',
      '/dataset_submissions',
    ])('highlights Researcher Console on %s for admin+researcher', async (path) => {
      await mountHeader(path, { ...mockUser, isAdmin: true, isDataSubmitter: true })
      expect(screen.getByRole('tab', { name: 'Researcher Console' })).toHaveClass('Mui-selected')
    })

    it('highlights Admin Console on /admin_manage_dar_collections for admin+researcher', async () => {
      await mountHeader('/admin_manage_dar_collections', { ...mockUser, isAdmin: true, isResearcher: true })
      expect(screen.getByRole('tab', { name: 'Admin Console' })).toHaveClass('Mui-selected')
    })

    // A DAR application and its progress report are registered by `search` fragment, so a fresh
    // load or refresh of one - no click, so no activeTab context to fall back on - resolves to
    // the console that owns it rather than to the Data Library tab sitting at index 0.
    it.each([
      '/dar_application_review/999',
      '/dar_application/999',
      '/progress_report_application/999',
    ])('highlights Researcher Console on a fresh load of %s', async (path) => {
      await mountHeader(path, mockUser)

      expect(screen.getByRole('tab', { name: 'Researcher Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Data Library' })).not.toHaveClass('Mui-selected')
    })

    it('highlights Researcher Console on a fresh load of a DAR application for admin+researcher', async () => {
      await mountHeader('/dar_application_review/999', { ...mockUser, isAdmin: true })

      expect(screen.getByRole('tab', { name: 'Researcher Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Admin Console' })).not.toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Data Library' })).not.toHaveClass('Mui-selected')
    })

    // /dar_collection/:collectionId is shared by researchers, DAC members and signing officials,
    // so it is deliberately registered with no console - the last-resort fallback has to carry it.
    it.each([
      '/dar_collection/123',
      '/profile',
    ])('falls back to the first console, not the Data Library, on %s', async (path) => {
      await mountHeader(path, { ...mockUser, isAdmin: true })

      expect(screen.getByRole('tab', { name: 'Admin Console' })).toHaveClass('Mui-selected')
      expect(screen.getByRole('tab', { name: 'Data Library' })).not.toHaveClass('Mui-selected')
    })

    // Data Library is the only tab such a user has, so the fallback still has to land on it.
    it('falls back to the Data Library for a user with no console', async () => {
      await mountHeader('/profile', { ...mockUser, isResearcher: false })

      expect(screen.getByRole('tab', { name: 'Data Library' })).toHaveClass('Mui-selected')
    })
  })

  describe('Sign out (story 5-E)', () => {
    it('hands the navigation to Auth.signOut rather than navigating itself', async () => {
      vi.mocked(Auth.signOut).mockResolvedValue({ status: 'confirmed' })
      await mountHeader('/datalibrary', mockUser)

      fireEvent.click(screen.getByRole('button', { name: 'header sign out' }))

      await waitFor(() => expect(Auth.signOut).toHaveBeenCalledWith('/home'))
      expect(reportUnconfirmedSignOut).not.toHaveBeenCalled()
    })

    it('reports an unconfirmed sign-out instead of claiming success', async () => {
      vi.mocked(Auth.signOut).mockResolvedValue({ status: 'unconfirmed' })
      await mountHeader('/datalibrary', mockUser)

      fireEvent.click(screen.getByRole('button', { name: 'header sign out' }))

      await waitFor(() => expect(reportUnconfirmedSignOut).toHaveBeenCalledOnce())
    })
  })

  describe('Banner notifications', () => {
    it('does not render a banner the user has already dismissed', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { id: 'banner-1', active: true, message: 'Already dismissed', level: 'info' },
      ])
      vi.mocked(isBannerVisible).mockReturnValue(false)

      await mountHeader('/home')

      expect(screen.queryByText('Already dismissed')).not.toBeInTheDocument()
    })

    it('renders an active banner that has not been dismissed', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { id: 'banner-2', active: true, message: 'Still active', level: 'info' },
      ])
      vi.mocked(isBannerVisible).mockReturnValue(true)

      await mountHeader('/home')

      expect(screen.getByRole('alert')).toHaveTextContent('Still active')
    })

    it('holds a banner that arrives during a press until the pointer is released', async () => {
      let resolveBanners: (banners: Banner[]) => void = () => {}
      vi.mocked(NotificationService.getActiveBanners).mockReturnValue(new Promise((resolve) => {
        resolveBanners = resolve
      }))
      vi.mocked(isBannerVisible).mockReturnValue(true)
      await mountHeader('/home')

      act(() => {
        window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 1, button: 0 }))
      })
      await act(async () => {
        resolveBanners([{ id: 'banner-mid-click', active: true, message: 'Arrived mid-click', level: 'info' }])
      })
      expect(screen.queryByText('Arrived mid-click')).not.toBeInTheDocument()

      act(() => {
        window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, button: 0 }))
        window.dispatchEvent(new Event('click'))
      })
      expect(await screen.findByRole('alert')).toHaveTextContent('Arrived mid-click')
    })

    it('does not show a held banner that was dismissed before the release', async () => {
      let resolveBanners: (banners: Banner[]) => void = () => {}
      vi.mocked(NotificationService.getActiveBanners).mockReturnValue(new Promise((resolve) => {
        resolveBanners = resolve
      }))
      vi.mocked(isBannerVisible).mockReturnValue(true)
      await mountHeader('/home')

      act(() => {
        window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 1, button: 0 }))
      })
      await act(async () => {
        resolveBanners([{ id: 'banner-dismissed-mid-click', active: true, message: 'Dismissed elsewhere', level: 'info' }])
      })
      vi.mocked(isBannerVisible).mockReturnValue(false)
      await act(async () => {
        window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, button: 0 }))
        window.dispatchEvent(new Event('click'))
        await new Promise(resolve => setTimeout(resolve))
      })

      expect(screen.queryByText('Dismissed elsewhere')).not.toBeInTheDocument()
    })

    it('keeps a held banner when a header control updates in the same batch', async () => {
      let resolveBanners: (banners: Banner[]) => void = () => {}
      vi.mocked(NotificationService.getActiveBanners).mockReturnValue(new Promise((resolve) => {
        resolveBanners = resolve
      }))
      vi.mocked(isBannerVisible).mockReturnValue(true)
      await mountHeader('/home')
      vi.useFakeTimers()
      try {
        act(() => {
          window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 1, button: 0 }))
        })
        await act(async () => {
          resolveBanners([{ id: 'banner-batched', active: true, message: 'Held then hovered', level: 'info' }])
        })
        act(() => {
          window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, button: 0 }))
          window.dispatchEvent(new Event('click'))
        })
        // The handler below closes over the render from before the banner was applied.
        act(() => {
          vi.advanceTimersByTime(0)
          fireEvent.mouseEnter(screen.getByRole('button', { name: /Contact Us/ }))
        })
      }
      finally {
        vi.useRealTimers()
      }

      expect(screen.getByRole('alert')).toHaveTextContent('Held then hovered')
    })

    it('dismisses a banner and removes it from view when its close button is clicked', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { id: 'banner-3', active: true, message: 'Dismiss me', level: 'info' },
      ])
      vi.mocked(isBannerVisible).mockReturnValue(true)

      await mountHeader('/home')
      expect(screen.getByRole('alert')).toHaveTextContent('Dismiss me')

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))

      expect(dismissBanner).toHaveBeenCalledWith('banner-3')
      expect(screen.queryByText('Dismiss me')).not.toBeInTheDocument()
    })

    it('leaves the other active banners showing when one is dismissed', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { id: 'banner-4', active: true, message: 'Dismiss me', level: 'info' },
        { id: 'banner-5', active: true, message: 'Keep me', level: 'warning' },
      ])
      vi.mocked(isBannerVisible).mockReturnValue(true)

      await mountHeader('/home')

      fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss notification' })[0])

      expect(dismissBanner).toHaveBeenCalledExactlyOnceWith('banner-4')
      expect(screen.queryByText('Dismiss me')).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Keep me')
    })

    it('spaces stacked banners apart on the header navy, without adding space above the first', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { id: 'banner-7', active: true, message: 'First', level: 'info' },
        { id: 'banner-8', active: true, message: 'Second', level: 'info' },
      ])
      vi.mocked(isBannerVisible).mockReturnValue(true)

      await mountHeader('/home')

      const [first, second] = screen.getAllByRole('alert')
      expect(first).toHaveStyle({ marginTop: '0px' })
      expect(second).toHaveStyle({ marginTop: '8px' })
      expect(first.parentElement).toHaveStyle({ backgroundColor: '#00243c' })
    })

    it('skips a feed entry that carries no id, and keeps the rest', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue([
        { active: true, message: 'No id here', level: 'info' },
        { id: 'banner-6', active: true, message: 'Well formed', level: 'info' },
      ] as Banner[])
      vi.mocked(isBannerVisible).mockImplementation((banner): banner is Banner => Boolean(banner?.id))

      await mountHeader('/home')

      expect(screen.queryByText('No id here')).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Well formed')
    })

    // useUserIsLogged is undefined until the session probe lands; filtering then would read the

    // GCS serves the banner feed, so a malformed payload must not take the header down with it.
    it('renders no banners when the feed does not come back as a list', async () => {
      vi.mocked(NotificationService.getActiveBanners).mockResolvedValue(null as unknown as Banner[])

      await mountHeader('/home')

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
