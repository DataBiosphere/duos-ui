import React, { useMemo } from 'react'
import {
  DataGrid,
  GridColDef,
  GridRowSelectionModel,
} from '@mui/x-data-grid'
import { Box, Typography, CircularProgress } from '@mui/material'
import { isEmpty } from 'src/utils/NodashUtil'
import { LibraryDataGridProps, PAGE_SIZE_OPTIONS } from 'src/types/library'
import { assetRegistry, LibraryRow } from 'src/components/data_library/assets'

const EMPTY_RADAR_IDS = new Set<number>()

const LoadingOverlay = () => (
  <Box
    sx={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      height: '100%',
    }}
  >
    <CircularProgress />
  </Box>
)

/** A page's extra columns replace the asset's columns of the same field and follow the rest. */
export const mergeGridColumns = (base: GridColDef[], extraColumns?: GridColDef[]): GridColDef[] => {
  if (!extraColumns || extraColumns.length === 0) return base
  const extraFields = new Set(extraColumns.map(c => c.field))
  return [
    ...base.filter(col => !extraFields.has(col.field)),
    ...extraColumns,
  ]
}

interface LibraryDataGridExtendedProps extends LibraryDataGridProps {
  extraColumns?: GridColDef[]
  checkboxSelection?: boolean
}

export const LibraryDataGrid: React.FC<LibraryDataGridExtendedProps> = ({
  assetType,
  data,
  loading,
  total,
  paginationModel,
  onPaginationChange,
  sortModel,
  onSortChange,
  sortingMode,
  selectedDatasetIds,
  onSelectionChange,
  // No `= {}` default: whether the caller supplies exports at all is the signal for emitting the
  // Export column, and defaulting here erased it before makeColumns could see it. A fresh {} per
  // render also gave the columns memo a new dependency every time.
  exportableDatasets,
  radarEnabledDatasetIds = EMPTY_RADAR_IDS,
  soApprovalModelByDatasetId,
  extraColumns,
  checkboxSelection = true,
}) => {
  const asset = assetRegistry[assetType]

  const columns = useMemo(
    () => mergeGridColumns(
      asset.makeColumns({ exportableDatasets, radarEnabledDatasetIds, soApprovalModelByDatasetId, selectedDatasetIds }),
      extraColumns,
    ),
    [asset, exportableDatasets, radarEnabledDatasetIds, soApprovalModelByDatasetId, selectedDatasetIds, extraColumns],
  )

  const getRowId = (row: LibraryRow) => asset.getRowId(row)

  // Derive which DataGrid rows should appear checked from the set of selected dataset IDs
  const rowSelectionModel: GridRowSelectionModel = useMemo(() => ({
    type: 'include',
    ids: asset.computeRowSelection(
      Array.isArray(data) ? data as LibraryRow[] : [],
      selectedDatasetIds,
    ),
  }), [asset, data, selectedDatasetIds])

  // Applied as a delta over this page's rows: replacing the whole selection would discard
  // anything selected on another page or another tab.
  const handleSelectionChange = (newSelection: GridRowSelectionModel) => {
    const rows = Array.isArray(data) ? data as LibraryRow[] : []
    const pageDatasetIds = asset.selectionToDatasetIds(rows, rows.map(row => asset.getRowId(row)))
    const stillSelected = new Set(asset.selectionToDatasetIds(rows, Array.from(newSelection.ids)))

    const next = new Set(selectedDatasetIds)
    pageDatasetIds.forEach(id => (stillSelected.has(id) ? next.add(id) : next.delete(id)))
    onSelectionChange(Array.from(next))
  }

  const isRowSelectable = (params: { row: LibraryRow }) =>
    params.row ? asset.isRowSelectable(params.row) : false

  if (isEmpty(data)) {
    // Show loading state when data is empty and loading
    if (loading) {
      return (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: '50vh',
          }}
        >
          <CircularProgress />
        </Box>
      )
    }
    // Show empty state only when not loading and no data
    else {
      return (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '50vh',
          }}
        >
          <Typography variant="h6" color="text.secondary">
            No {asset.label.plural.toLowerCase()} found matching your criteria
          </Typography>
        </Box>
      )
    }
  }

  return (
    <Box sx={{ width: '100%', height: '100%' }}>
      <DataGrid
        rows={data as LibraryRow[]}
        columns={columns}
        rowCount={total}
        loading={loading}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        paginationModel={paginationModel}
        paginationMode="server"
        onPaginationModelChange={onPaginationChange}
        sortingMode={sortingMode ?? asset.sortingMode}
        sortModel={sortModel}
        onSortModelChange={(model) => {
          onSortChange(model.map(item => ({
            field: item.field,
            sort: item.sort ?? null,
          })))
        }}
        checkboxSelection={checkboxSelection}
        disableRowSelectionOnClick
        keepNonExistentRowsSelected
        rowSelectionModel={rowSelectionModel}
        onRowSelectionModelChange={handleSelectionChange}
        isRowSelectable={isRowSelectable}
        getRowId={getRowId}
        sx={{
          '& .MuiDataGrid-cell:focus': {
            outline: 'none',
          },
          '& .MuiDataGrid-cell:focus-within': {
            outline: 'none',
          },
          '& .MuiDataGrid-columnHeader:focus': {
            outline: 'none',
          },
          '& .MuiDataGrid-columnHeader:focus-within': {
            outline: 'none',
          },
        }}
        slots={{
          loadingOverlay: LoadingOverlay,
        }}
      />
    </Box>
  )
}

export default LibraryDataGrid
