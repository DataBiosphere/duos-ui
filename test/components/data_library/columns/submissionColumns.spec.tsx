import { describe, it, expect, vi } from 'vitest'
import { makeSubmissionColumns } from 'src/components/data_library/columns/submissionColumns'

const column = (field: string) => makeSubmissionColumns(vi.fn()).find(c => c.field === field)

describe('submissionColumns — sorting', () => {
  // The Submissions grid sorts on the server and sends the column's field as the sort field. The
  // search has no field of either name, so a sort on either column would fail the request.
  it.each(['datasetSubmitter', 'datasetCustodian'])('does not sort the %s column', (field) => {
    expect(column(field)).toBeDefined()
    expect(column(field)?.sortable).toBe(false)
  })
})
