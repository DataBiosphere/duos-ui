import { describe, it, expect } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import { makeMockParams, makeRenderCellHelper } from './columnTestUtils'
import { makeModelColumns } from 'src/components/data_library/columns/modelColumns'
import { ModelAsset } from 'src/types/library'
import { DataUseSummary } from 'src/types/model'

const makeRow = (overrides: Partial<ModelAsset> = {}): ModelAsset => ({
  modelId: 1,
  studyId: 42,
  studyName: 'Test Study',
  name: 'My Model',
  description: 'A test model',
  url: 'https://example.com/model',
  format: 'ONNX',
  license: 'MIT',
  cloud: ['AWS'],
  trainedOnDatasets: [],
  maintainer: { name: 'Jane Doe', email: 'jane@example.com' },
  tags: ['genomics', 'classification'],
  ...overrides,
})

const mockParams = (value: unknown, row: Partial<ModelAsset> = {}) =>
  makeMockParams(value, makeRow(row))

const renderCell = makeRenderCellHelper<ModelAsset>(makeModelColumns, makeRow)

describe('makeModelColumns — Model Name column', () => {
  it('renders the model name text', () => {
    renderCell('name', 'ResNet-50')
    expect(screen.getByText('ResNet-50')).toBeInTheDocument()
  })

  it('renders an empty cell gracefully when name is absent', () => {
    const { container } = renderCell('name', '')
    expect(container.textContent?.trim()).toBe('')
  })
})

describe('makeModelColumns — Study column', () => {
  it('renders a link with the study name', () => {
    renderCell('studyName', 'Genome Atlas', { studyId: 7 })
    expect(screen.getByText('Genome Atlas')).toBeInTheDocument()
  })

  it('links to /studies/:studyId', () => {
    const { container } = renderCell('studyName', 'Genome Atlas', { studyId: 7 })
    expect(container.querySelector('a[href="/studies/7"]')).toBeInTheDocument()
  })
})

describe('makeModelColumns — Format column', () => {
  it('renders the format text', () => {
    renderCell('format', 'ONNX')
    expect(screen.getByText('ONNX')).toBeInTheDocument()
  })

  it('renders an empty cell when format is absent', () => {
    const { container } = renderCell('format', '')
    expect(container.textContent?.trim()).toBe('')
  })
})

describe('makeModelColumns — License column', () => {
  it('renders the license text', () => {
    renderCell('license', 'Apache-2.0')
    expect(screen.getByText('Apache-2.0')).toBeInTheDocument()
  })

  it('renders an empty cell when license is absent', () => {
    const { container } = renderCell('license', '')
    expect(container.textContent?.trim()).toBe('')
  })
})

describe('makeModelColumns — Cloud column', () => {
  it('renders nothing when cloud array is empty', () => {
    const col = makeModelColumns().find(c => c.field === 'cloud')!
    const result = col.renderCell!(mockParams(undefined, { cloud: [] }))
    expect(result).toBeNull()
  })

  it('renders a chip per cloud provider', () => {
    renderCell('cloud', undefined, { cloud: ['AWS', 'GCP'] })
    expect(screen.getByText('AWS')).toBeInTheDocument()
    expect(screen.getByText('GCP')).toBeInTheDocument()
  })

  it('shows "+N" overflow chip when there are more than 3 cloud providers', () => {
    const { container } = renderCell('cloud', undefined, { cloud: ['AWS', 'GCP', 'Azure', 'OCI'] })
    expect(container.querySelectorAll('.MuiChip-root')).toHaveLength(4)
    expect(screen.getByText('+1')).toBeInTheDocument()
  })
})

describe('makeModelColumns — Maintainer column', () => {
  it('renders the maintainer name', () => {
    renderCell('maintainer', 'Alice Smith', { maintainer: { name: 'Alice Smith', email: 'alice@example.com' } })
    expect(screen.getByText('Alice Smith')).toBeInTheDocument()
  })

  it('renders an empty cell when maintainer name is absent', () => {
    const { container } = renderCell('maintainer', '', { maintainer: { name: '', email: '' } })
    expect(container.textContent?.trim()).toBe('')
  })
})

describe('makeModelColumns — URL column', () => {
  it('renders "Link" as a clickable anchor when url is present', () => {
    const { container } = renderCell('url', 'https://huggingface.co/my-model')
    const link = container.querySelector('a[href="https://huggingface.co/my-model"]')!
    expect(link).toBeInTheDocument()
    expect(link).toHaveTextContent('Link')
  })

  it('renders nothing when url is absent', () => {
    const col = makeModelColumns().find(c => c.field === 'url')!
    const result = col.renderCell!(mockParams(''))
    expect(result).toBeNull()
  })

  it('sets target="_blank" and rel="noopener noreferrer" for external links', () => {
    const { container } = renderCell('url', 'https://example.com')
    const link = container.querySelector('a[href="https://example.com"]')!
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('makeModelColumns — Tags column', () => {
  it('renders nothing when tags array is empty', () => {
    const col = makeModelColumns().find(c => c.field === 'tags')!
    const result = col.renderCell!(mockParams(undefined, { tags: [] }))
    expect(result).toBeNull()
  })

  it('renders up to 3 chips for 3 tags', () => {
    const { container } = renderCell('tags', undefined, { tags: ['genomics', 'classification', 'vision'] })
    expect(container.querySelectorAll('.MuiChip-root')).toHaveLength(3)
    expect(screen.getByText('genomics')).toBeInTheDocument()
    expect(screen.getByText('classification')).toBeInTheDocument()
    expect(screen.getByText('vision')).toBeInTheDocument()
  })

  it('shows "+N" overflow chip when there are more than 3 tags', () => {
    const { container } = renderCell('tags', undefined, { tags: ['t1', 't2', 't3', 't4', 't5'] })
    expect(container.querySelectorAll('.MuiChip-root')).toHaveLength(4)
    expect(screen.getByText('+2')).toBeInTheDocument()
  })

  it('does not show an overflow chip for exactly 3 tags', () => {
    const { container } = renderCell('tags', undefined, { tags: ['a', 'b', 'c'] })
    const chips = container.querySelectorAll('.MuiChip-root')
    expect(chips).toHaveLength(3)
    chips.forEach(chip => expect(chip.textContent).not.toMatch(/^\+\d+$/))
  })
})

const summary: DataUseSummary = {
  primary: [{ code: 'HMB', description: 'Health/medical/biomedical research' }],
  secondary: [{ code: 'NPU', description: 'Not-for-profit use only' }],
}

describe('makeModelColumns — Access Management column', () => {
  it('renders the access management pill', () => {
    renderCell('accessManagement', 'controlled', { accessManagement: 'controlled' })
    expect(screen.getByText('via DUOS')).toBeInTheDocument()
  })

  it('renders an empty cell when access management is absent', () => {
    const col = makeModelColumns().find(c => c.field === 'accessManagement')!
    expect(col.renderCell!(mockParams(undefined, { accessManagement: undefined }))).toBeNull()
  })
})

describe('makeModelColumns — Data Use column', () => {
  it('renders one chip with the data use codes', () => {
    renderCell('dataUse', undefined, { dataUse: summary })
    expect(screen.getByText('HMB-NPU')).toBeInTheDocument()
  })

  it('renders an empty cell when the row has no data use', () => {
    const col = makeModelColumns().find(c => c.field === 'dataUse')!
    expect(col.renderCell!(mockParams(undefined, { dataUse: undefined }))).toBeNull()
  })
})

describe('makeModelColumns — column structure', () => {
  it('returns 11 column definitions', () => {
    expect(makeModelColumns()).toHaveLength(11)
  })

  it('defines expected fields', () => {
    const fields = makeModelColumns().map(c => c.field)
    expect(fields).toEqual(['name', 'studyName', 'duosIdentifier', 'accessManagement', 'dataUse', 'format', 'license', 'cloud', 'maintainer', 'url', 'tags'])
  })

  it('marks url and tags as non-sortable', () => {
    const cols = makeModelColumns()
    expect(cols.find(c => c.field === 'url')?.sortable).toBe(false)
    expect(cols.find(c => c.field === 'tags')?.sortable).toBe(false)
  })
})
