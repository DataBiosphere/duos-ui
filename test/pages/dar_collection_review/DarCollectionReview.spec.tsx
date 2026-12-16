import React, { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Link, MemoryRouter, Routes, Route } from 'react-router'
import DarCollectionReview from 'src/pages/dar_collection_review/DarCollectionReview'
import { Config } from 'src/libs/config'
import { Collections } from 'src/libs/ajax/Collections'
import { User } from 'src/libs/ajax/User'
import { Storage } from 'src/libs/storage'
import { Match } from 'src/libs/ajax/Match'
import { DataSet } from 'src/libs/ajax/DataSet'
import { Navigation, Notifications } from 'src/libs/utils'
import { VOTE_TYPES } from 'src/utils/DarUtils'
import { DarCollection, Dataset, DatasetTerm, DuosUser, MatchResult } from 'src/types/model'
import type { TypedSearchResult } from 'src/types/typedSearch'

// Default tab, so it mounts in every test; its /config.json fetch rejects unhandled under Node.
vi.mock('src/pages/dar_application/DataAccessRequestApplication', () => ({
  default: () => <div data-testid="full-dar" />,
}))

vi.mock('src/libs/ajax/Collections', () => ({
  Collections: {
    getCollectionById: vi.fn(),
    getCollectionByIdWithElectionHistory: vi.fn(),
  },
}))

vi.mock('src/libs/ajax/User', () => ({
  User: {
    getById: vi.fn(),
    getUserRelevantDatasets: vi.fn(),
    getSOsForInstitution: vi.fn(),
  },
}))

vi.mock('src/libs/storage', () => ({
  Storage: {
    getCurrentUser: vi.fn(),
  },
}))

vi.mock('src/libs/ajax/Match', () => ({
  Match: {
    findMatchBatch: vi.fn(),
  },
}))

vi.mock('src/libs/ajax/DataSet', () => ({
  DataSet: {
    searchDatasetIndex: vi.fn(),
    searchTyped: vi.fn(),
  },
}))

vi.mock('src/libs/utils', async (importActual) => {
  const actual = await importActual<typeof import('src/libs/utils')>()
  return {
    ...actual,
    Navigation: { ...actual.Navigation, console: vi.fn() },
    Notifications: { showError: vi.fn(), showWarning: vi.fn(), showInformation: vi.fn() },
  }
})

const dar = {
  darCollectionId: 777,
  darCode: 'DAR-XXX',
  createDate: 1669229413840,
  createUser: {
    userId: 7,
    email: 'Bob.Jones@prodigy.com',
    displayName: 'Bob Jones',
    createDate: 1668229413840,
    roles: null,
    properties: [],
    emailPreference: true,
    institutionId: 90210,
    eraCommonsId: 'HERMAN',
    institution: {
      id: 90210,
      name: 'Ace Industries',
    },
    libraryCard: {
      id: 182,
      userId: 7,
      institutionId: 90210,
      userName: 'Bob Jones',
      userEmail: 'Bob.Jones@prodigy.com',
      createDate: 1667817915000,
      createUserId: 5555,
    },
  },
  createUserId: 7,
  dars: {
    'dars-id-123': {
      id: 2147,
      referenceId: 'dars-id-123',
      collectionId: 777,
      data: {
        institution: 'Ace Industries',
        projectTitle: 'Collection of sleep apnea samples',
        researcher: 'Bob Jones',
        rus: 'One good RUS\n',
        nonTechRus: 'One non-technical RUS\n',
        diseases: true,
        stigmatizedDiseases: true,
        aiLlmUse: false,
        darCode: 'DAR-XXX',
        createDate: 1667971415440,
        datasetIds: [13],
        datasetDetail: [],
        anvilUse: false,
        localUse: true,
        labCollaborators: [],
        internalCollaborators: [],
        externalCollaborators: [],
      },
      draft: false,
      userId: 7,
      createDate: 1667970929000,
      submissionDate: 1669229413840,
      updateDate: 1669229413840,
      elections: {
        8888: {
          electionId: 8888,
          electionType: 'DataAccess',
          status: 'Open',
          createDate: 1669062648000,
          referenceId: 'dars-id-123',
          datasetId: 13,
          votes: {
            8675: { voteId: 8675, vote: true, userId: 4444, createDate: 1669062648000, updateDate: 1669120753000, electionId: 8888, rationale: '', type: 'DAC', displayName: 'Beth Johnson' },
            8676: { voteId: 8676, userId: 11111, createDate: 1669062648000, electionId: 8888, type: 'DAC', displayName: 'Ted Lasso' },
            8677: { voteId: 8677, userId: 11111, createDate: 1669062648000, electionId: 8888, type: 'Chairperson', displayName: 'Ted Lasso' },
            8678: { voteId: 8678, userId: 11111, createDate: 1669062648000, electionId: 8888, type: VOTE_TYPES.FINAL, displayName: 'Ted Lasso' },
            8680: { voteId: 8680, userId: 9988, createDate: 1669062648000, electionId: 8888, type: 'DAC', displayName: 'Stuart Williams' },
            8684: { voteId: 8684, userId: 4585, createDate: 1669062648000, electionId: 8888, type: 'DAC', displayName: 'Sue Smith' },
            8674: { voteId: 8685, userId: 33333, createDate: 1669062648000, electionId: 8888, type: 'DAC', displayName: 'DAC Member1' },
          },
        },
        1776: {
          electionId: 1776,
          electionType: 'RP',
          status: 'Open',
          createDate: 1669062648000,
          referenceId: 'dars-id-123',
          datasetId: 13,
          votes: {
            8688: { voteId: 8688, userId: 9988, createDate: 1669062648000, electionId: 1776, type: 'DAC', displayName: 'Stuart Williams' },
            8689: { voteId: 8689, userId: 9988, createDate: 1669062648000, electionId: 1776, type: 'Chairperson', displayName: 'Stuart Williams' },
            8685: { voteId: 8685, userId: 4444, createDate: 1669062648000, electionId: 1776, type: 'DAC', displayName: 'Beth Johnson' },
            8686: { voteId: 8686, userId: 11111, createDate: 1669062648000, electionId: 1776, type: 'DAC', displayName: 'Ted Lasso' },
            8687: { voteId: 8687, userId: 11111, createDate: 1669062648000, electionId: 1776, type: 'Chairperson', displayName: 'Ted Lasso' },
          },
        },
      },
      datasetIds: [13],
    },
  },
  datasets: [
    {
      datasetId: 13,
      name: 'Sleep Apnea',
      datasetName: 'Sleep Apnea',
      createDate: 1567123200000,
      updateDate: 1643730658770,
      updateUserId: 11111,
      alias: 999,
      datasetIdentifier: 'DUOS-00999',
      dataUse: {
        diseaseRestrictions: ['https://purl.obolibrary.org/obo/DOID_0050847'],
        populationOriginsAncestry: true,
        controlSetOption: 'Yes',
      },
      dacId: 1,
      consentId: 'B177D3C2-CDD8-4153-9CBF-AE4F0C34609A',
      deletable: false,
      properties: [],
      dacApproval: true,
      study: { piName: 'Lisa Simpson, Betty White' },
    },
  ],
} as unknown as DarCollection

const researcher = {
  userId: 7,
  email: 'Bob.Jones@prodigy.com',
  displayName: 'Bob Jones',
  createDate: 1668229413840,
  roles: null,
} as unknown as DuosUser

const chair = {
  userId: 11111,
  displayName: 'Ted Lasso',
  roles: [{ dacId: 1, userRoleId: 586, userId: 11111, roleId: 2, name: 'Chairperson' }],
} as unknown as DuosUser

const admin = {
  userId: 22222,
  displayName: 'Admin1',
  roles: [{ userRoleId: 587, userId: 22222, roleId: 4, name: 'Admin' }],
} as unknown as DuosUser

const member = {
  userId: 33333,
  displayName: 'DAC Member1',
  roles: [{ dacId: 1, userRoleId: 588, userId: 33333, roleId: 1, name: 'Member' }],
} as unknown as DuosUser

const matchResponse = [
  {
    id: 911,
    consent: 'DUOS-00099',
    purpose: 'dars-id-123',
    match: true,
    failed: false,
    abstain: false,
    createDate: 1668729600000,
    algorithmVersion: 'v5',
    rationales: [],
  },
] as unknown as MatchResult[]

const dacDatasets = [
  {
    datasetId: 13,
    dacId: 3,
    consentId: 'B177D3C2-CDD8-4153-9CBF-AE4F0C34609A',
    alias: 999,
    datasetIdentifier: 'DUOS-000999',
    properties: [{ propertyName: 'Dataset Name', propertyValue: 'Sleep Apnea' }],
    dataUse: { generalUse: true },
  },
] as unknown as Dataset[]

const terms = [
  {
    datasetId: 13,
    name: 'Sleep Apnea',
    datasetName: 'Sleep Apnea',
    datasetIdentifier: 'DUOS-00999',
    dataUse: { primary: [{ code: 'POA', description: 'POA' }] },
    dacId: 1,
  },
] as unknown as DatasetTerm[]

const renderReview = (props = {}) =>
  render(
    <MemoryRouter initialEntries={['/dar_collection/777']}>
      <Routes>
        <Route path="/dar_collection/:collectionId" element={<DarCollectionReview {...props} />} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(Config, 'isTypedSearchEnabled').mockResolvedValue(false)
  vi.mocked(Collections.getCollectionById).mockResolvedValue(dar)
  vi.mocked(Collections.getCollectionByIdWithElectionHistory).mockResolvedValue(dar)
  vi.mocked(User.getById).mockResolvedValue(researcher)
  vi.mocked(User.getSOsForInstitution).mockResolvedValue([])
  vi.mocked(User.getUserRelevantDatasets).mockResolvedValue(dacDatasets)
  vi.mocked(Match.findMatchBatch).mockResolvedValue(matchResponse)
  vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(terms)
})

const READ_ONLY_WARNING = /This vote page is read-only/

describe('DAR Review', () => {
  // The chair and members hold votes on this collection's open election, so only the
  // researcher lands on the read-only page.
  it('warns above the review header when the user has no vote on this collection', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    const { container } = renderReview({ adminPage: false })

    const warning = await screen.findByText(READ_ONLY_WARNING)
    const darCode = container.querySelector('.dar-code')!

    expect(warning.compareDocumentPosition(darCode) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('omits the read-only warning when the user has an open vote', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    await screen.findByText('Vote')
    expect(screen.queryByText(READ_ONLY_WARNING)).not.toBeInTheDocument()
  })

  it('renders one manual-review warning while the Vote tab is open', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    const alerts = await screen.findAllByRole('alert')
    const banners = alerts.filter(alert => alert.getAttribute('data-cy') === 'manual-review-warning-banner')

    expect(banners).toHaveLength(1)
  })

  it('renders Vote tab (not Chair Vote) for Chairs', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    expect(await screen.findByText('Vote')).toBeInTheDocument()

    expect(screen.getByText('Voting History')).toBeInTheDocument()
    expect(screen.getByText('Full DAR')).toBeInTheDocument()
    expect(screen.queryByText('Chair Vote')).not.toBeInTheDocument()
  })

  it('renders the Vote tab as the left-most tab for Chairs', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    const { container } = renderReview({ adminPage: false })

    expect(await screen.findByText('Vote')).toBeInTheDocument()

    const tabLabels = Array.from(container.querySelectorAll('.tab-list button')).map(tab => tab.textContent)
    expect(tabLabels[0]).toBe('Vote')
  })

  it('shows dataset list when Vote tab is clicked (Chair)', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    expect(await screen.findByText('Vote')).toBeInTheDocument()
    expect(screen.queryByTestId('dataset-list')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Vote'))

    expect(await screen.findByText('Sleep Apnea')).toBeInTheDocument()
  })

  it('opens on the Vote tab without clicking when the user has one', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    // Vote is the left-most tab, so its content renders on load with no interaction.
    expect(await screen.findByText('Sleep Apnea')).toBeInTheDocument()
  })

  it('opens on Full DAR when the user has no Vote tab', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    const { container } = renderReview({ adminPage: false })

    await screen.findByText('Full DAR')
    const tabLabels = Array.from(container.querySelectorAll('.tab-list button')).map(tab => tab.textContent)

    expect(tabLabels[0]).toBe('Full DAR')
    expect(screen.queryByText('Sleep Apnea')).not.toBeInTheDocument()
  })

  it('renders Vote tab (not Chair Vote) for Members', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText('Vote')).toBeInTheDocument()

    expect(screen.getByText('Voting History')).toBeInTheDocument()
    expect(screen.getByText('Full DAR')).toBeInTheDocument()
    expect(screen.queryByText('Chair Vote')).not.toBeInTheDocument()
  })

  it('renders no vote tabs for Researchers', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    renderReview({ adminPage: false })

    expect(await screen.findByText('Full DAR')).toBeInTheDocument()

    expect(screen.queryByText('Voting History')).not.toBeInTheDocument()
    expect(screen.queryByText('Chair Vote')).not.toBeInTheDocument()
    expect(screen.queryByText('Vote')).not.toBeInTheDocument()
  })

  it('shows a tab that exists when a refresh takes the open vote tab away', async () => {
    // With no member vote, the chair gets the Chair Vote tab, and opening it loads the DAR again.
    const chairOnlyDar = structuredClone(dar)
    delete Object.values(chairOnlyDar.dars)[0].elections![8888].votes![8676]
    vi.mocked(Collections.getCollectionById).mockResolvedValue(chairOnlyDar)
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValueOnce(structuredClone(terms)).mockRejectedValueOnce(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    renderReview({ adminPage: false })

    fireEvent.click(await screen.findByText('Chair Vote'))

    expect(await screen.findByTestId('full-dar')).toBeInTheDocument()
    expect(screen.queryByText('Chair Vote')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Full DAR' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps the newest load of the same DAR when an older one finishes last', async () => {
    // StrictMode runs the load effect twice, so two loads of one DAR overlap.
    let resolveOlder!: (collection: DarCollection) => void
    vi.mocked(Collections.getCollectionById)
      .mockImplementationOnce(() => new Promise<DarCollection>((resolve) => {
        resolveOlder = resolve
      }))
      .mockResolvedValueOnce({ ...dar, darCode: 'DAR-NEW' })
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/dar_collection/777']}>
          <Routes>
            <Route path="/dar_collection/:collectionId" element={<DarCollectionReview />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    )
    expect(await screen.findByText(/DAR-NEW/)).toBeInTheDocument()

    await act(async () => resolveOlder({ ...dar, darCode: 'DAR-OLD' }))

    expect(screen.getByText(/DAR-NEW/)).toBeInTheDocument()
    expect(screen.queryByText(/DAR-OLD/)).not.toBeInTheDocument()
  })

  describe('when the user opens another DAR before the first one loads', () => {
    const nextDar = { ...dar, darCollectionId: 778, darCode: 'DAR-778' }
    let resolveFirst!: (collection: DarCollection) => void
    let rejectFirst!: (error: Error) => void

    beforeEach(async () => {
      vi.mocked(Collections.getCollectionById).mockImplementation(id => id === 777
        ? new Promise<DarCollection>((resolve, reject) => {
            resolveFirst = resolve
            rejectFirst = reject
          })
        : Promise.resolve(nextDar))
      vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
      render(
        <MemoryRouter initialEntries={['/dar_collection/777']}>
          <Link to="/dar_collection/778">next</Link>
          <Routes>
            <Route path="/dar_collection/:collectionId" element={<DarCollectionReview />} />
          </Routes>
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByText('next'))
      expect(await screen.findByText(/DAR-778/)).toBeInTheDocument()
    })

    it('ignores the late result of the first one', async () => {
      await act(async () => resolveFirst(dar))

      expect(screen.getByText(/DAR-778/)).toBeInTheDocument()
      expect(screen.queryByText(/DAR-XXX/)).not.toBeInTheDocument()
    })

    it('does not redirect when the first one fails late', async () => {
      await act(async () => rejectFirst(new Error('Server error')))

      expect(screen.getByText(/DAR-778/)).toBeInTheDocument()
      expect(Notifications.showError).not.toHaveBeenCalled()
      expect(Navigation.console).not.toHaveBeenCalled()
    })
  })

  it.each([
    { failure: 'a dataset is not found', mockLookup: () => vi.mocked(DataSet.searchTyped).mockResolvedValue({ found: false, message: 'Not found: datasetIds' }) },
    { failure: 'the request fails', mockLookup: () => vi.mocked(DataSet.searchTyped).mockRejectedValue(new Error('Too many requests')) },
  ])('stays on the page with a notification when the typed lookup fails because $failure', async ({ mockLookup }) => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    mockLookup()
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText(/Unable to load the data use terms/)).toBeInTheDocument()
    expect(screen.getByText('Full DAR')).toBeInTheDocument()
    expect(Notifications.showError).toHaveBeenCalledExactlyOnceWith({ text: expect.stringContaining('Error loading data use terms') })
    expect(Navigation.console).not.toHaveBeenCalled()
  })

  it('still redirects when something other than the typed lookup fails', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockRejectedValue(new Error('config.json failed'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    renderReview({ adminPage: false })

    await waitFor(() => expect(Navigation.console).toHaveBeenCalledTimes(1))
    expect(Notifications.showError).toHaveBeenCalledExactlyOnceWith({ text: expect.stringContaining('You have been redirected to your console') })
  })

  const foundTerms: TypedSearchResult = {
    found: true,
    response: {
      view: 'datasets',
      total: 1,
      page: { offset: 0, limit: 1 },
      results: [{ datasetId: 13, dacId: 1, dataUse: { primary: [{ code: 'POA', description: 'POA' }] } }],
    },
  }

  it('tells a member that voting needs the data use terms, and restores the Vote tab on a retry', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValueOnce(new Error('Server error')).mockResolvedValueOnce(structuredClone(foundTerms))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText(/you cannot vote until they load/)).toBeInTheDocument()
    expect(screen.queryByText('Vote')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(document.querySelector('.review-page-header')).toHaveFocus()

    expect(await screen.findByRole('tab', { name: 'Vote' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText(/you cannot vote until they load/)).not.toBeInTheDocument()
  })

  it('offers no retry when a dataset is not available', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue({ found: false, message: 'Not found: datasetIds' })
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText(/one or more datasets in this request are not available/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('offers no retry when the server refuses the lookup', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValue(Object.assign(new Error('Forbidden'), { response: { status: 403 } }))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText(/Contact support if this continues/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it.each([
    { status: 'Open', readOnlyWarnings: 0 },
    { status: 'Closed', readOnlyWarnings: 1 },
  ])('shows $readOnlyWarnings read-only warnings when the lookup fails and the election is $status', async ({ status, readOnlyWarnings }) => {
    // Loading the buckets marks the votes of the shared DAR with the election status, so use a copy without the marks.
    const unmarkedDar = structuredClone(dar) as DarCollection
    Object.values(unmarkedDar.dars).flatMap(d => Object.values(d.elections ?? {})).forEach((election) => {
      election.status = status
      Object.values(election.votes).forEach((vote) => {
        delete vote.electionStatus
      })
    })
    vi.mocked(Collections.getCollectionById).mockResolvedValue(unmarkedDar)
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValue(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText(/you cannot vote until they load/)).toBeInTheDocument()
    expect(screen.queryAllByText(READ_ONLY_WARNING)).toHaveLength(readOnlyWarnings)
  })

  it('does not mention a failed lookup to a user who has no vote', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValue(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(researcher)
    renderReview({ adminPage: false })

    // The warning renders only after the page has loaded the collection.
    expect(await screen.findByText(READ_ONLY_WARNING)).toBeInTheDocument()
    expect(screen.queryByText(/Unable to load the data use terms/)).not.toBeInTheDocument()
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  const withNewerDar = () => {
    const first = Object.values(dar.dars)[0]
    return { ...dar, dars: { ...dar.dars, newer: { ...first, id: first.id + 1, referenceId: 'newer', elections: {} } } } as DarCollection
  }
  const withOtherDac = () => {
    const [dataset] = dar.datasets!
    return { ...dar, datasets: [{ ...dataset, dacId: 2 }, { ...dataset, datasetId: 14, dacId: 1 }] } as DarCollection
  }

  it.each([
    { reason: 'their vote is on an older DAR', collection: withNewerDar },
    { reason: 'their vote is on a dataset of another DAC', collection: withOtherDac },
  ])('does not mention a failed lookup when $reason, because they get no vote tab', async ({ collection }) => {
    vi.mocked(Collections.getCollectionById).mockResolvedValue(collection())
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValue(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    renderReview({ adminPage: false })

    expect(await screen.findByText('Voting History')).toBeInTheDocument()
    expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/Unable to load the data use terms/)).not.toBeInTheDocument()
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  it('takes voting down, not the page body, when a refresh fails', async () => {
    // With no member vote, the chair gets the Chair Vote tab, and opening it loads the DAR again.
    const chairOnlyDar = structuredClone(dar)
    delete Object.values(chairOnlyDar.dars)[0].elections![8888].votes![8676]
    vi.mocked(Collections.getCollectionById).mockResolvedValue(chairOnlyDar)
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValueOnce(structuredClone(foundTerms)).mockRejectedValueOnce(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(chair)
    const { container } = renderReview({ adminPage: false })

    fireEvent.click(await screen.findByText('Chair Vote'))

    expect(await screen.findByText(/you cannot vote until they load/)).toBeInTheDocument()
    expect(screen.queryByText('Chair Vote')).not.toBeInTheDocument()
    expect(screen.queryByText('Sleep Apnea')).not.toBeInTheDocument()
    expect(container.querySelector('[data-testid="full-dar"]')).toBeInTheDocument()
  })

  it('drops the loaded votes from the Chair Vote tab of an admin when a refresh fails', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped)
      .mockResolvedValueOnce(structuredClone(foundTerms))
      .mockResolvedValueOnce(structuredClone(foundTerms))
      .mockRejectedValueOnce(new Error('Server error'))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(admin)
    renderReview({ adminPage: true })

    fireEvent.click(await screen.findByText('Chair Vote'))
    expect(await screen.findByText('Sleep Apnea')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Full DAR'))
    fireEvent.click(screen.getByText('Chair Vote'))

    expect(await screen.findByText(/you cannot vote until they load/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Chair Vote' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('Sleep Apnea')).not.toBeInTheDocument()
  })

  it('keeps the tab that the user opened through a retry', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockRejectedValueOnce(new Error('Server error')).mockResolvedValueOnce(structuredClone(foundTerms))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
    const { container } = renderReview({ adminPage: false })

    await screen.findByText(/you cannot vote until they load/)
    fireEvent.click(screen.getByText('Voting History'))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Vote')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Voting History' })).toHaveAttribute('aria-selected', 'true')
    expect(container.querySelector('[data-testid="full-dar"]')).not.toBeInTheDocument()
  })

  it('starts a new wait when a second lookup has the same Retry-After', async () => {
    vi.useFakeTimers()
    try {
      const tooMany = Object.assign(new Error('Too many requests'), { response: { status: 429, retryAfterSeconds: 30 } })
      vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
      vi.mocked(DataSet.searchTyped).mockRejectedValue(tooMany)
      vi.mocked(Storage.getCurrentUser).mockReturnValue(admin)
      renderReview({ adminPage: true })
      const tryAgain = () => screen.getByRole('button', { name: 'Try again' })

      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(tryAgain()).toHaveAttribute('aria-disabled', 'true')
      await act(() => vi.advanceTimersByTimeAsync(30000))
      expect(tryAgain()).not.toHaveAttribute('aria-disabled')

      // Opening the tab loads the DAR again.
      fireEvent.click(screen.getByText('Chair Vote'))
      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(DataSet.searchTyped).toHaveBeenCalledTimes(2)
      expect(tryAgain()).toHaveAttribute('aria-disabled', 'true')
    }
    finally {
      vi.useRealTimers()
    }
  })

  describe('when the user opens another DAR with typed search on', () => {
    const nextDar = { ...dar, darCollectionId: 778, darCode: 'DAR-778' }

    const renderWithLink = () => render(
      <MemoryRouter initialEntries={['/dar_collection/777']}>
        <Link to="/dar_collection/778">next</Link>
        <Routes>
          <Route path="/dar_collection/:collectionId" element={<DarCollectionReview />} />
        </Routes>
      </MemoryRouter>,
    )

    it('does not report a late failure of the first one', async () => {
      let rejectFirst!: (error: Error) => void
      vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
      vi.mocked(DataSet.searchTyped)
        .mockImplementationOnce(() => new Promise((_, reject) => {
          rejectFirst = reject
        }))
        .mockResolvedValueOnce(structuredClone(foundTerms))
      vi.mocked(Collections.getCollectionById).mockImplementation(id => Promise.resolve(id === 777 ? dar : nextDar))
      vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
      renderWithLink()
      await waitFor(() => expect(DataSet.searchTyped).toHaveBeenCalledTimes(1))

      fireEvent.click(screen.getByText('next'))
      expect(await screen.findByText(/DAR-778/)).toBeInTheDocument()
      await act(async () => rejectFirst(new Error('Server error')))

      expect(Notifications.showError).not.toHaveBeenCalled()
      expect(screen.queryByText(/Unable to load the data use terms/)).not.toBeInTheDocument()
    })

    it('does not carry the alert of the first one over', async () => {
      vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
      vi.mocked(DataSet.searchTyped).mockRejectedValueOnce(new Error('Server error'))
      vi.mocked(Collections.getCollectionById).mockImplementation(id => id === 777 ? Promise.resolve(dar) : new Promise(() => {}))
      vi.mocked(Storage.getCurrentUser).mockReturnValue(member)
      renderWithLink()
      expect(await screen.findByText(/Unable to load the data use terms/)).toBeInTheDocument()

      fireEvent.click(screen.getByText('next'))

      expect(screen.queryByText(/Unable to load the data use terms/)).not.toBeInTheDocument()
    })
  })

  it('renders Chair Vote tab (not Vote) for Admins', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(admin)
    renderReview({ adminPage: true })

    expect(await screen.findByText('Chair Vote')).toBeInTheDocument()

    expect(screen.getByText('Voting History')).toBeInTheDocument()
    expect(screen.getByText('Full DAR')).toBeInTheDocument()
    expect(screen.queryByText('Member')).not.toBeInTheDocument()
  })
})
