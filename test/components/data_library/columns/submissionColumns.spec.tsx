import { describe, expect, it, vi } from 'vitest'
import { makeSubmissionColumns } from 'src/components/data_library/columns/submissionColumns'

const submitter = (options?: { submitterSortable?: boolean }) =>
  makeSubmissionColumns(vi.fn(), options).find(column => column.field === 'datasetSubmitter')!

describe('makeSubmissionColumns', () => {
  it('sorts by the Dataset Submitter by default', () => {
    expect(submitter().sortable).toBe(true)
  })

  it('does not sort by the Dataset Submitter when told not to', () => {
    expect(submitter({ submitterSortable: false }).sortable).toBe(false)
  })
})
