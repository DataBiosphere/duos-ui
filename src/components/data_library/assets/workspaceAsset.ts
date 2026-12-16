import { GridColDef } from '@mui/x-data-grid'
import { ElasticsearchQuery, ElasticsearchResponse, WorkspaceStudyAggregationResponse, QueryClause, PartialWorkspaceAsset } from 'src/types/elastic'
import { FilterState, WorkspaceAsset, PaginationState, SortState } from 'src/types/library'
import { makeWorkspaceColumns } from 'src/components/data_library/columns/workspaceColumns'
import { matchesAssetDataUseFilters, toAssetDataUseFields } from 'src/libs/assetDataUse'
import { AssetDefinition, ColumnsProps, LibraryPage, LibraryRow, STUDIES_AGG, toStringArray, withRowIds } from 'src/components/data_library/assets/definition'

const includesIgnoreCase = (source: string | undefined, values: string[]) => {
  if (values.length === 0) {
    return true
  }

  const normalizedSource = source?.toLowerCase() || ''
  return values.some(value => normalizedSource.includes(value.toLowerCase()))
}

// The Elasticsearch clauses for these filters only decide which *studies* enter
// the shared aggregation; every workspace of a qualifying study comes back, so
// each row must be re-checked here or the grid (and the tab-count badge derived
// from this same function) includes workspaces that don't match the filter.
const matchesWorkspaceFilters = (workspace: WorkspaceAsset, filters?: FilterState) => {
  if (!filters) {
    return true
  }

  if (
    filters.workspaceTools.length > 0
    && !(workspace.tools || []).some(tool => includesIgnoreCase(tool, filters.workspaceTools))
  ) {
    return false
  }

  if (!includesIgnoreCase(workspace.platform, filters.workspacePlatform)) {
    return false
  }

  if (filters.workspaceCloud.length > 0 && !(workspace.cloud || []).some(cloud => includesIgnoreCase(cloud, filters.workspaceCloud))) {
    return false
  }

  return matchesAssetDataUseFilters(workspace, {
    accessManagement: filters.workspaceAccessManagement,
    dataUse: filters.workspaceDataUse,
    dataUseModifiers: filters.workspaceDataUseModifiers,
  })
}

/** One row of the tab, from an entry of the study's list (Elasticsearch) or a typed search row. */
export const toWorkspaceRow = (workspace: PartialWorkspaceAsset & { workspaceId: number }, studyId: number, studyName: string): WorkspaceAsset => ({
  workspaceId: workspace.workspaceId,
  studyId,
  studyName,
  duosIdentifier: workspace.duosIdentifier || '',
  name: workspace.name || '',
  platform: (workspace.platform || '').trim(),
  url: workspace.url || '',
  description: workspace.description || '',
  tools: toStringArray(workspace.tools),
  cloud: toStringArray(workspace.cloud),
  tags: toStringArray(workspace.tags),
  ...toAssetDataUseFields(workspace),
})

export const workspaceAsset: AssetDefinition = {
  label: { singular: 'Workspace', plural: 'Workspaces' },
  sortingMode: 'client',
  searchFields: [
    'study.studyName',
    'study.description',
    'study.piName',
    'study.assets.workspaces.name',
    'study.assets.workspaces.platform',
    'study.assets.workspaces.description',
    'study.assets.workspaces.tools',
    'study.assets.workspaces.cloud',
    'study.assets.workspaces.tags',
    'study.assets.workspaces.url',
    'study.assets.workspaces.duosIdentifier',
  ],

  buildQuery(
    queryChunks: QueryClause[],
    filterQuery: QueryClause[],
    _pagination: PaginationState,
    _sort?: SortState,
  ): ElasticsearchQuery {
    // Aggregate by study to extract nested workspace assets stored under
    // study.assets.workspaces; client-side pagination is applied in transformResponse.
    return {
      size: 0,
      query: {
        bool: {
          must: queryChunks,
          ...(filterQuery.length > 0 && { filter: filterQuery }),
        },
      },
      aggs: {
        studies: STUDIES_AGG,
      },
    }
  },

  transformResponse(response: ElasticsearchResponse, pagination: PaginationState, filters?: FilterState): LibraryPage {
    const studiesAgg = response.aggregations?.studies as WorkspaceStudyAggregationResponse | undefined
    const buckets = studiesAgg?.buckets || []
    const workspaces: WorkspaceAsset[] = []

    for (const bucket of buckets) {
      const studyData = bucket.study_details?.hits?.hits?.[0]?._source?.study || {}
      for (const workspace of withRowIds(studyData.assets?.workspaces, 'workspaceId')) {
        const row = toWorkspaceRow(workspace, bucket.key, studyData.studyName || '')

        if (matchesWorkspaceFilters(row, filters)) {
          workspaces.push(row)
        }
      }
    }

    const total = workspaces.length
    const start = pagination.page * pagination.pageSize
    return {
      items: workspaces.slice(start, start + pagination.pageSize),
      total,
      aggregations: response.aggregations || {},
    }
  },

  getRowId(row: LibraryRow): string | number {
    return (row as WorkspaceAsset).workspaceId
  },

  isRowSelectable(_row: LibraryRow): boolean {
    // Workspaces do not participate in dataset-level access requests
    return false
  },

  computeRowSelection(_data: LibraryRow[], _selectedDatasetIds: number[]): Set<string | number> {
    return new Set()
  },

  selectionToDatasetIds(_data: LibraryRow[], _selectedRowIds: (string | number)[]): number[] {
    return []
  },

  getStudyIdsForSelection(_data: LibraryRow[], _selectedDatasetIds: number[]): number[] {
    return []
  },

  makeColumns(_props?: ColumnsProps): GridColDef[] {
    return makeWorkspaceColumns() as GridColDef[]
  },
}
