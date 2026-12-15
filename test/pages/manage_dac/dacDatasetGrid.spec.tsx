import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchIndexedDataUse } from 'src/pages/manage_dac/dacDatasetGrid'
import { DataSet } from 'src/libs/ajax/DataSet'
import { isTypedSearchEnabled } from 'src/libs/config'
import { DatasetTerm } from 'src/types/model'
import { asWholeResult, loadFixture, mockSearchTyped } from '../../fixtures/typed-search/typedSearchMock'

vi.mock('src/libs/ajax/DataSet', () => ({ DataSet: { searchDatasetIndex: vi.fn(), searchTyped: vi.fn() } }))
vi.mock('src/libs/config', async importOriginal => ({
  ...await importOriginal<typeof import('src/libs/config')>(),
  isTypedSearchEnabled: vi.fn(),
}))

describe('fetchIndexedDataUse', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the data use of the DAC through the typed search when the flag is on', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    const fixture = asWholeResult(loadFixture('datasets/1.6-manage-dac.json'))
    vi.mocked(DataSet.searchTyped).mockImplementation(mockSearchTyped(fixture))
    const controller = new AbortController()

    const dataUseById = await fetchIndexedDataUse(3, controller.signal)

    expect(DataSet.searchTyped).toHaveBeenCalledWith(fixture.request, { signal: controller.signal })
    expect(DataSet.searchDatasetIndex).not.toHaveBeenCalled()
    expect(dataUseById.get(101)?.primary?.[0]?.code).toBe('HMB')
  })

  it('returns no data use for a DAC without datasets', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(true)
    vi.mocked(DataSet.searchTyped).mockResolvedValue({
      found: true,
      response: { view: 'datasets', total: 0, page: { offset: 0, limit: 10000 }, results: [] },
    })

    const dataUseById = await fetchIndexedDataUse(3, new AbortController().signal)

    expect(dataUseById.size).toBe(0)
  })

  it('keeps Elasticsearch when the flag is off', async () => {
    vi.mocked(isTypedSearchEnabled).mockResolvedValue(false)
    const dataUse = { primary: [{ code: 'GRU', description: 'General research use' }], secondary: [] }
    vi.mocked(DataSet.searchDatasetIndex).mockResolvedValue([{ datasetId: 9, dataUse } as unknown as DatasetTerm])
    const controller = new AbortController()

    const dataUseById = await fetchIndexedDataUse(3, controller.signal)

    expect(DataSet.searchDatasetIndex).toHaveBeenCalledWith(
      { from: 0, size: 10000, query: { terms: { dacId: [3] } } },
      { signal: controller.signal },
    )
    expect(DataSet.searchTyped).not.toHaveBeenCalled()
    expect(dataUseById.get(9)).toBe(dataUse)
  })
})
