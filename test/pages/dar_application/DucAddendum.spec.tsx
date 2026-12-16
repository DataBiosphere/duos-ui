import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import DucAddendum from 'src/pages/dar_application/DucAddendum'
import { Config } from 'src/libs/config'
import * as BucketUtils from 'src/utils/BucketUtils'
import type { DatasetTerm, Dataset, DuosUser, StudyTerm, UserTerm } from 'src/types/model'
import type { TypedSearchResult } from 'src/types/typedSearch'

vi.mock('src/libs/ajax/DataSet', () => ({
  DataSet: {
    searchDatasetIndex: vi.fn(),
    searchTyped: vi.fn(),
  },
}))

vi.mock('src/libs/utils', async (importOriginal) => {
  const original = await importOriginal<typeof import('src/libs/utils')>()
  return {
    ...original,
    Notifications: {
      ...original.Notifications,
      showError: vi.fn(),
    },
  }
})

import { DataSet } from 'src/libs/ajax/DataSet'
import { Notifications } from 'src/libs/utils'

const makeUserTerm = (): UserTerm => ({
  userId: 0,
  displayName: 'user',
  institution: {} as UserTerm['institution'],
})

const makeStudyTerm = (): StudyTerm => ({
  description: 'description',
  studyName: 'study',
  studyId: 0,
  phsId: 'phs000000',
  phenotype: 'phenotype',
  species: 'species',
  piName: 'pi',
  dataSubmitterEmail: 'submitter@example.test',
  dataSubmitterId: 0,
  dataCustodianEmail: [],
  publicVisibility: true,
  dataTypes: [],
})

const makeDatasetTerm = (overrides: Partial<DatasetTerm> = {}): DatasetTerm => ({
  datasetId: 0,
  createUserId: 0,
  createUserDisplayName: 'user',
  datasetIdentifier: 'DUOS-123456',
  deletable: true,
  datasetName: 'dataset',
  participantCount: 1,
  dataUse: {
    primary: [{ code: 'foo', description: 'bar' }],
    secondary: [{ code: 'foo', description: 'bar' }],
  },
  dataLocation: 'somewhere',
  url: 'some url',
  dacId: 0,
  dacApproval: true,
  accessManagement: 'access',
  approvedUserIds: [0],
  study: makeStudyTerm(),
  submitter: makeUserTerm(),
  updateUser: makeUserTerm(),
  dac: {
    dacId: 0,
    dacName: 'some name',
    dacEmail: 'some email',
  },
  piName: 'pi name',
  ...overrides,
})

const makeDataset = ({ datasetId, datasetIdentifier, datasetName, dacId }: { datasetId: number, datasetIdentifier: string, datasetName: string, dacId: number }): Dataset => ({
  name: datasetName,
  datasetName,
  datasetId,
  createUserId: 1,
  createUser: {} as DuosUser,
  createDate: new Date('2026-01-01'),
  dacId,
  translatedDataUse: 'General Use',
  deletable: true,
  properties: [],
  study: {} as Dataset['study'],
  alias: datasetId,
  datasetIdentifier,
  dataUse: {},
})

const mockDatasets: Dataset[] = [
  makeDataset({ datasetId: 1, datasetIdentifier: 'DUOS-1001', datasetName: 'Test Dataset 1', dacId: 1 }),
  makeDataset({ datasetId: 2, datasetIdentifier: 'DUOS-1002', datasetName: 'Test Dataset 2', dacId: 2 }),
]

const renderDucAddendum = async (datasets: Dataset[]) => {
  await act(async () => {
    render(
      <DucAddendum
        datasets={datasets}
        isLoading={false}
        save={vi.fn()}
        doSubmit={vi.fn()}
      />,
    )
  })
}

describe('DucAddendum', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(Config, 'isTypedSearchEnabled').mockResolvedValue(false)
  })

  it('renders the addendum table with selected datasets', async () => {
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([
      makeDatasetTerm({ datasetId: 1, dacId: 1, dac: { dacId: 1, dacName: 'DAC 0001', dacEmail: 'foo@bar.com' } }),
      makeDatasetTerm({ datasetId: 2, dacId: 2, dac: { dacId: 2, dacName: 'DAC 0002', dacEmail: 'bar@foo.com' } }),
    ])

    await renderDucAddendum(mockDatasets)

    expect(screen.getByText('Addendum')).toBeInTheDocument()
    expect(screen.getByText(/Please review the datasets you requested/)).toBeInTheDocument()

    expect(screen.getByText('Dataset ID')).toBeInTheDocument()
    expect(screen.getByText('Dataset Name')).toBeInTheDocument()
    expect(screen.getByText('DAC')).toBeInTheDocument()
    expect(screen.getByText('Acknowledgment')).toBeInTheDocument()

    expect(screen.getByText('DUOS-1001')).toBeInTheDocument()
    expect(screen.getByText('Test Dataset 1')).toBeInTheDocument()
    expect(screen.getByText('DAC 0001')).toBeInTheDocument()

    expect(screen.getByText('DUOS-1002')).toBeInTheDocument()
    expect(screen.getByText('Test Dataset 2')).toBeInTheDocument()
    expect(screen.getByText('DAC 0002')).toBeInTheDocument()
  })

  it('shows an error when relevant DAC information cannot be loaded', async () => {
    vi.mocked(DataSet.searchDatasetIndex).mockRejectedValue(new Error('DAC information could not be found'))

    await renderDucAddendum([mockDatasets[0]])

    expect(Notifications.showError).toHaveBeenCalledWith({
      text: 'Error loading Dataset Term information for datasets: DAC information could not be found',
    })
  })

  it('shows "N/A" when the DAC information is missing entirely', async () => {
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([
      makeDatasetTerm({ datasetId: 1, dac: undefined }),
    ])

    await renderDucAddendum([mockDatasets[0]])

    expect(screen.getByText('DUOS-1001')).toBeInTheDocument()
    expect(screen.getByText('Test Dataset 1')).toBeInTheDocument()
    expect(screen.getByText('N/A')).toBeInTheDocument()
  })

  it('blocks submit when a requested dataset is unavailable through typed search', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    let resolve!: (result: TypedSearchResult) => void
    const promise = new Promise<TypedSearchResult>((settle) => {
      resolve = settle
    })
    vi.mocked(DataSet.searchTyped).mockReturnValue(promise)

    await renderDucAddendum(mockDatasets)

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => resolve({ found: false, message: 'Not found: datasetIds' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Unable to load all requested datasets. Review your dataset selection, and save your changes before submitting. Contact support if this continues.')
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  const foundFirstDataset: TypedSearchResult = {
    found: true,
    response: {
      view: 'datasets',
      total: 1,
      page: { offset: 0, limit: 1 },
      results: [{ datasetId: 1, dacId: 1, dac: { dacId: 1, dacName: 'DAC 0001' } }],
    },
  }

  const clickTryAgain = () => act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  })

  it('offers a retry, not a selection review, when the typed lookup fails', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped)
      .mockRejectedValueOnce(Object.assign(new Error('Server error'), { response: { status: 503 } }))
      .mockResolvedValueOnce(foundFirstDataset)

    await renderDucAddendum([mockDatasets[0]])

    expect(screen.getByRole('alert')).toHaveTextContent('Try again before submitting')
    expect(screen.getByRole('alert')).not.toHaveTextContent('Review your dataset selection')
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()

    await clickTryAgain()

    expect(screen.getByRole('heading', { name: 'Addendum' })).toHaveFocus()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('DAC 0001')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
  })

  it.each([
    { failure: 'the server refuses the lookup', mockFailure: () => vi.mocked(DataSet.searchTyped).mockRejectedValue(Object.assign(new Error('Forbidden'), { response: { status: 403 } })) },
    { failure: 'the bucketing throws', mockFailure: () => {
      vi.mocked(DataSet.searchTyped).mockResolvedValue(foundFirstDataset)
      vi.spyOn(BucketUtils, 'binCollectionToBuckets').mockRejectedValueOnce(new Error('unexpected'))
    } },
  ])('explains why submit is off, with no retry, when $failure', async ({ mockFailure }) => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    mockFailure()

    await renderDucAddendum([mockDatasets[0]])

    expect(screen.getByRole('alert')).toHaveTextContent('you cannot submit this request now')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  })

  it('holds the retry for the Retry-After of a 429', async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
      vi.mocked(DataSet.searchTyped)
        .mockRejectedValueOnce(Object.assign(new Error('Too many requests'), { response: { status: 429, retryAfterSeconds: 2 } }))
        .mockResolvedValueOnce(foundFirstDataset)

      await renderDucAddendum([mockDatasets[0]])
      await clickTryAgain()
      expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Try again' })).toHaveAccessibleDescription('You can try again in 2 seconds.')

      await act(() => vi.advanceTimersByTimeAsync(1000))
      await clickTryAgain()
      expect(DataSet.searchTyped).toHaveBeenCalledTimes(1)

      await act(() => vi.advanceTimersByTimeAsync(1000))
      await clickTryAgain()
      expect(DataSet.searchTyped).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('waits for the newest selection and ignores a late lookup of an older one', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    const settle: ((result: TypedSearchResult) => void)[] = []
    vi.mocked(DataSet.searchTyped).mockImplementation(() => new Promise((resolve) => {
      settle.push(resolve)
    }))
    const addendum = (datasets: Dataset[]) => <DucAddendum datasets={datasets} isLoading={false} save={vi.fn()} doSubmit={vi.fn()} />
    const submit = () => screen.getByRole('button', { name: 'Submit' })
    const first = [mockDatasets[0]]
    const second = [mockDatasets[1]]
    const { rerender } = render(addendum(first))
    await act(async () => {})
    await act(async () => settle[0](foundFirstDataset))
    expect(submit()).toBeEnabled()

    await act(async () => rerender(addendum(second)))
    expect(submit()).toBeDisabled()

    await act(async () => rerender(addendum([...first])))
    await act(async () => settle[2](foundFirstDataset))
    await act(async () => settle[1]({ found: false, message: 'Not found: datasetIds' }))
    expect(submit()).toBeEnabled()
    expect(screen.getByText('Test Dataset 1')).toBeInTheDocument()
  })

  it('does not hold submit for the lookup when typed search is off', async () => {
    vi.mocked(DataSet.searchDatasetIndex).mockReturnValue(new Promise(() => {}))

    await renderDucAddendum(mockDatasets)

    expect(DataSet.searchDatasetIndex).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
  })

  it('asks for a reload when the search flag cannot be read', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockRejectedValueOnce(new Error('config.json failed'))

    await renderDucAddendum([mockDatasets[0]])

    expect(screen.getByRole('alert')).toHaveTextContent('Reload the page before submitting')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('enables submit after the typed lookup returns every requested dataset', async () => {
    vi.mocked(Config.isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue(foundFirstDataset)

    await renderDucAddendum([mockDatasets[0]])

    expect(screen.getByText('DAC 0001')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
  })
})
