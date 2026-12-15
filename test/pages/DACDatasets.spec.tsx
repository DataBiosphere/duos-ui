import React from 'react'
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import DACDatasets from 'src/pages/DACDatasets'
import { DataSet } from 'src/libs/ajax/DataSet'
import { Storage } from 'src/libs/storage'
import { Notifications } from 'src/libs/utils'
import { DatasetTerm, DuosUser } from 'src/types/model'
import { isTypedSearchEnabled } from 'src/libs/config'
import { asWholeResult, loadFixture, mockSearchTyped } from '../fixtures/typed-search/typedSearchMock'

const mockNavigate = vi.fn()

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('src/libs/ajax/DataSet', () => ({
  DataSet: { searchDatasetIndex: vi.fn(), searchTyped: vi.fn() },
}))

vi.mock('src/libs/config', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/config')>(),
  isTypedSearchEnabled: vi.fn(),
}))

vi.mock('src/libs/storage', () => ({
  Storage: { getCurrentUser: vi.fn() },
}))

vi.mock('src/libs/utils', async (importActual) => {
  const actual = await importActual<typeof import('src/libs/utils')>()
  return {
    ...actual,
    Notifications: { showError: vi.fn(), showSuccess: vi.fn() },
    getSearchFilterFunctions: () => ({
      datasetTerms: (searchTerm: string, datasets: DatasetTerm[]) =>
        datasets.filter(d => d.datasetName.toLowerCase().includes(searchTerm.toLowerCase())),
    }),
  }
})

vi.mock('src/libs/theme', () => ({
  Styles: {
    PAGE: {},
    SEARCH_ACTION_HEADER_SECTION: {},
  },
}))

vi.mock('src/hooks/usePageTitle', () => ({
  usePageTitle: vi.fn(),
}))

vi.mock('src/components/TableHeaderSection', () => ({
  default: ({ title, description }: { title: string, description: string }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('src/components/SearchBar', () => ({
  default: ({ handleSearchChange }: { handleSearchChange: (v: string) => void }) => (
    <input
      aria-label="search"
      onChange={e => handleSearchChange(e.target.value)}
    />
  ),
}))

vi.mock('src/components/dac_dataset_table/DACDatasetsTable', () => ({
  DACDatasetsTable: ({ datasets, isLoading }: { datasets: DatasetTerm[], isLoading: boolean }) => (
    <div data-testid="dac-datasets-table" data-loading={String(isLoading)}>
      {datasets.map(d => <span key={d.datasetId}>{d.datasetName}</span>)}
    </div>
  ),
}))

vi.mock('src/components/dac_dataset_table/DACDatasetConstants.js', () => ({
  DACDatasetTableColumnOptions: {
    DUOS_ID: 'duos_id',
    PHS_ID: 'phs_id',
    DATASET_NAME: 'dataset_name',
    STUDY_NAME: 'study_name',
    DATA_SUBMITTER: 'data_submitter',
    DATA_CUSTODIAN: 'data_custodian',
    DATA_USE: 'data_use',
    CERTIFICATION_LINK: 'certification_link',
    STATUS: 'status',
  },
}))

vi.mock('src/components/AddObjectButton', () => ({
  default: ({ label, onClick }: { label: string, onClick: () => void }) => (
    <button onClick={onClick}>{label}</button>
  ),
}))

vi.mock('@mui/icons-material/AddCircleOutlineOutlined', () => ({
  default: () => null,
}))

const testDatasets: DatasetTerm[] = [
  { datasetId: 1, datasetName: 'Dataset Alpha' } as DatasetTerm,
  { datasetId: 2, datasetName: 'Dataset Beta' } as DatasetTerm,
]

const makeUser = (dacIds: number[]): DuosUser =>
  ({
    userId: 99,
    roles: dacIds.map((id, i) => ({
      dacId: id,
      roleId: i + 1,
      name: 'Chairperson' as const,
      userId: 99,
      userRoleId: i + 1,
    })),
  }) as DuosUser

describe('DACDatasets', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(false)
  })

  it('loads the datasets of every DAC of the user through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const fixture = asWholeResult(loadFixture('datasets/1.5-dac-datasets.json'))
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([3, 8]))

    await act(async () => render(<DACDatasets />))

    expect(DataSet.searchTyped).toHaveBeenCalledWith(fixture.request, { signal: expect.any(AbortSignal) })
    expect(DataSet.searchDatasetIndex).not.toHaveBeenCalled()
    expect(screen.getByText('Adult Sequencing Cohort')).toBeInTheDocument()
  })

  it('stops the typed read and shows no error when the user leaves the page', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockImplementation((_request, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([3]))

    const { unmount } = await act(async () => render(<DACDatasets />))
    const signal = vi.mocked(DataSet.searchTyped).mock.calls[0][1]?.signal
    await act(async () => unmount())

    expect(signal?.aborted).toBe(true)
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  it('lists and searches the rows of a DAC where the user is only a Member, which have no personal fields', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(loadFixture('datasets/1.5-dac-datasets-chair-and-member.json')))
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([3, 8]))

    await act(async () => render(<DACDatasets />))
    expect(screen.getByText('Adult Sequencing Cohort')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('search'), { target: { value: 'other' } })

    expect(screen.getByText('Other Cohort')).toBeInTheDocument()
    expect(screen.queryByText('Adult Sequencing Cohort')).not.toBeInTheDocument()
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  it('shows an empty table without an error when the DACs have no datasets', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue({
      found: true,
      response: { view: 'datasets', total: 0, page: { offset: 0, limit: 10000 }, results: [] },
    })
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([3]))

    await act(async () => render(<DACDatasets />))

    expect(screen.getByTestId('dac-datasets-table')).toBeEmptyDOMElement()
    expect(screen.getByTestId('dac-datasets-table')).toHaveAttribute('data-loading', 'false')
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  it('still lists the datasets of the other DACs when the server does not find one of them', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const found = asWholeResult(loadFixture('datasets/1.5-dac-datasets.json'))
    const notFound = loadFixture('datasets/q13-dac-that-does-not-exist.json')
    vi.mocked(DataSet.searchTyped).mockImplementation((request, options) => {
      const { dacIds } = request.scope as { dacIds: number[] }
      return mockSearchTyped(dacIds.includes(999) ? notFound : found)(request, options)
    })
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([3, 999]))

    await act(async () => render(<DACDatasets />))

    expect(screen.getByText('Adult Sequencing Cohort')).toBeInTheDocument()
    expect(Notifications.showError).not.toHaveBeenCalled()
  })

  it('renders the page title and description', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(screen.getByText('My DAC\'s Datasets')).toBeInTheDocument()
    expect(screen.getByText('View the status of datasets submitted to your Data Access Committee')).toBeInTheDocument()
  })

  it('fetches datasets from elasticsearch on mount', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5, 10]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(DataSet.searchDatasetIndex).toHaveBeenCalledTimes(1)
  })

  it('passes loaded datasets to the table', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(screen.getByText('Dataset Alpha')).toBeInTheDocument()
    expect(screen.getByText('Dataset Beta')).toBeInTheDocument()
  })

  it('shows loading state while fetching', () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockReturnValue(new Promise(() => {}))
    render(<DACDatasets />)
    expect(screen.getByTestId('dac-datasets-table')).toHaveAttribute('data-loading', 'true')
  })

  it('clears loading state after fetch completes', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(screen.getByTestId('dac-datasets-table')).toHaveAttribute('data-loading', 'false')
  })

  it('shows an error when user has no DAC associations', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([]))
    await act(async () => render(<DACDatasets />))
    expect(Notifications.showError).toHaveBeenCalledWith({
      text: 'User does not have any DAC associations',
    })
    expect(DataSet.searchDatasetIndex).not.toHaveBeenCalled()
  })

  it('shows an error when the elasticsearch fetch fails', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockRejectedValue(new Error('network error'))
    await act(async () => render(<DACDatasets />))
    expect(Notifications.showError).toHaveBeenCalledWith({
      text: 'Failed to load Elasticsearch index',
    })
  })

  it('renders the search bar', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(screen.getByRole('textbox', { name: 'search' })).toBeInTheDocument()
  })

  it('filters the dataset list when searching', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue(testDatasets)
    await act(async () => render(<DACDatasets />))
    expect(screen.getByText('Dataset Alpha')).toBeInTheDocument()
    expect(screen.getByText('Dataset Beta')).toBeInTheDocument()
    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'search' }), { target: { value: 'Alpha' } })
    })
    expect(screen.getByText('Dataset Alpha')).toBeInTheDocument()
    expect(screen.queryByText('Dataset Beta')).not.toBeInTheDocument()
  })

  it('navigates to the data submission form when ADD DATASET is clicked', async () => {
    vi.mocked(Storage.getCurrentUser).mockReturnValue(makeUser([5]))
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([])
    await act(async () => render(<DACDatasets />))
    fireEvent.click(screen.getByText('ADD DATASET'))
    expect(mockNavigate).toHaveBeenCalledWith('/data_submission_form')
  })
})
