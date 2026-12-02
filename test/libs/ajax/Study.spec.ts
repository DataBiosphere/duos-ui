import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Config } from 'src/libs/config'
import { fetchGet } from 'src/libs/ajax/fetchAdapter'
import { Study } from 'src/libs/ajax/Study'
import { extractConsentError, extractError } from 'src/utils/ErrorUtils'

vi.mock('src/libs/config', () => ({
  Config: {
    getApiUrl: vi.fn(),
    authOpts: vi.fn(),
  },
}))

vi.mock('src/libs/ajax/fetchAdapter', () => ({
  fetchGet: vi.fn(),
}))

const headers = {
  headers: {
    'Authorization': 'Bearer token',
    'Accept': 'application/json',
    'X-App-ID': 'DUOS',
  },
}

describe('Study', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(Config.getApiUrl).mockResolvedValue('https://duos.example.org')
    vi.mocked(Config.authOpts).mockReturnValue(headers)
    vi.mocked(fetchGet).mockResolvedValue({ data: [] })
  })

  describe('getStudyNames', () => {
    it('fetches study names and returns the data array', async () => {
      const names = ['Study A', 'Study B']
      vi.mocked(fetchGet).mockResolvedValue({ data: names })

      const result = await Study.getStudyNames()

      expect(Config.getApiUrl).toHaveBeenCalledOnce()
      expect(Config.authOpts).toHaveBeenCalledOnce()
      expect(fetchGet).toHaveBeenCalledWith(
        'https://duos.example.org/api/dataset/studyNames',
        headers,
      )
      expect(result).toEqual(names)
    })

    it('propagates fetch failures from the API call', async () => {
      vi.mocked(fetchGet).mockRejectedValueOnce(new Error('network failure'))

      await expect(Study.getStudyNames()).rejects.toThrow('network failure')
    })

    it('propagates ConsentError rejections so callers can extract a useful error', async () => {
      const consentError = { message: 'Unauthorized access to study names', code: 401 }
      vi.mocked(fetchGet).mockRejectedValueOnce(consentError)

      const error = await Study.getStudyNames().then(
        () => {
          throw new Error('expected getStudyNames to reject')
        },
        e => e,
      )

      expect(extractConsentError(error)).toEqual(consentError)
      expect(extractError(error)).toBe('Unauthorized access to study names')
    })
  })

  describe('getDatasets', () => {
    it('fetches the datasets of a study from their own endpoint', async () => {
      const datasets = [{ datasetId: 1 }, { datasetId: 2 }]
      vi.mocked(fetchGet).mockResolvedValue({ data: datasets })

      const result = await Study.getDatasets(7)

      expect(fetchGet).toHaveBeenCalledWith(
        'https://duos.example.org/api/dataset/study/7/datasets',
        headers,
      )
      expect(result).toEqual(datasets)
    })

    it('propagates ConsentError rejections so a hidden study reads as not found', async () => {
      const consentError = { message: 'Entity not found', code: 404 }
      vi.mocked(fetchGet).mockRejectedValueOnce(consentError)

      const error = await Study.getDatasets(7).then(
        () => { throw new Error('expected rejection') },
        e => e,
      )

      expect(extractConsentError(error)).toEqual(consentError)
    })
  })

  /**
   * The asset endpoints return the submitted DataUse with the summary Consent computes from it.
   * The data use chip reads a summary from `dataUse`, so the raw object must not reach the row.
   */
  describe.each([
    ['getModels', 'models', Study.getModels],
    ['getWorkspaces', 'workspaces', Study.getWorkspaces],
  ] as const)('%s', (_name, path, getAssets) => {
    const summary = { primary: [{ code: 'HMB', description: 'Health/medical/biomedical research' }] }

    it('requests the study\'s assets', async () => {
      await getAssets(42)

      expect(fetchGet).toHaveBeenCalledWith(`https://duos.example.org/api/dataset/study/42/assets/${path}`, headers)
    })

    it('puts the data use summary in dataUse', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({
        data: [{ name: 'An asset', accessManagement: 'open', dataUse: { hmbResearch: true }, dataUseSummary: summary }],
      })

      const [asset] = await getAssets(42)

      expect(asset.dataUse).toEqual(summary)
      expect(asset.accessManagement).toBe('open')
      expect(asset.name).toBe('An asset')
    })

    // Consent passes non-object entries through, and one of them must not hide the other rows
    it('skips an entry that is not an object', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({ data: [null, 'legacy', [1], { name: 'An asset' }] })

      const assets = await getAssets(42)

      expect(assets.map(asset => asset.name)).toEqual(['An asset'])
    })

    it('leaves dataUse empty when the asset has no summary', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({ data: [{ name: 'An asset', dataUse: { hmbResearch: true } }] })

      const [asset] = await getAssets(42)

      expect(asset.dataUse).toBeUndefined()
    })
  })

  describe('getPublications', () => {
    it('requests the study\'s publications', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({ data: [] })

      await Study.getPublications(42)

      expect(fetchGet).toHaveBeenCalledWith(
        'https://duos.example.org/api/dataset/study/42/assets/publications',
        headers,
      )
    })

    /**
     * The payload carries authors either flattened as authorNames or structured as authors[],
     * depending on how the study was registered. The cards read authorNames, so the structured
     * shape has to be flattened here or the byline renders empty.
     */
    it('flattens authors[] when authorNames is absent', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({
        data: [{
          title: 'A paper',
          authors: [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }],
        }],
      })

      const [publication] = await Study.getPublications(42)

      expect(publication.authorNames).toEqual(['Ada Lovelace', 'Alan Turing'])
    })

    it('keeps authorNames when the payload already carries them', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({
        data: [{ title: 'A paper', authorNames: ['Grace Hopper'], authors: [{ name: 'ignored' }] }],
      })

      const [publication] = await Study.getPublications(42)

      expect(publication.authorNames).toEqual(['Grace Hopper'])
    })

    it('leaves an empty byline when the payload carries neither', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({ data: [{ title: 'A paper' }] })

      const [publication] = await Study.getPublications(42)

      expect(publication.authorNames).toEqual([])
      expect(publication.studyName).toBe('')
    })

    it('drops an author entry with no name rather than rendering a blank', async () => {
      vi.mocked(fetchGet).mockResolvedValueOnce({
        data: [{ title: 'A paper', authors: [{ name: 'Ada Lovelace' }, { name: '' }] }],
      })

      const [publication] = await Study.getPublications(42)

      expect(publication.authorNames).toEqual(['Ada Lovelace'])
    })
  })
})
