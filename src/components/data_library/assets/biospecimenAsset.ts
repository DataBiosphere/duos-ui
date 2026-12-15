import { GridColDef } from '@mui/x-data-grid'
import { BiospecimenStudyAggregationResponse, ElasticsearchQuery, ElasticsearchResponse, PartialBiospecimenAsset, QueryClause } from 'src/types/elastic'
import { BiospecimenAsset, FilterState, PaginationState, SortState } from 'src/types/library'
import { makeBiospecimenColumns } from 'src/components/data_library/columns/biospecimenColumns'
import { AssetDefinition, ColumnsProps, LibraryPage, LibraryRow, STUDIES_AGG, withRowIds } from 'src/components/data_library/assets/definition'
import { BioSpecimenPreservationMethod, BioSpecimenType, PostMortemIntervalUnit, Sex } from 'src/types/model'
import { isFilterActive } from 'src/components/data_library/filterRegistry'

const includesIgnoreCase = (source: string | undefined, values: string[]) => {
  if (values.length === 0) {
    return true
  }

  const normalizedSource = source?.toLowerCase() || ''
  return values.some(value => normalizedSource.includes(value.toLowerCase()))
}

const matchesCollectionDate = (biospecimen: BiospecimenAsset, filters: FilterState) => {
  // Inverted bounds build no ES clause, so they must not narrow rows here
  // either — otherwise the grid empties while the panel flags the range.
  if (!isFilterActive('biospecimenCollectionDate', filters)) {
    return true
  }

  const { after, before } = filters.biospecimenCollectionDate
  const collectionDate = biospecimen.dateOfCollection || ''
  if (after && collectionDate < after) {
    return false
  }
  return !(before && collectionDate > before)
}

const matchesPostMortemInterval = (biospecimen: BiospecimenAsset, filters: FilterState) => {
  const interval = biospecimen.postMortemInterval
  if (
    filters.biospecimenPostMortemIntervalUnit.length > 0
    && !filters.biospecimenPostMortemIntervalUnit.includes(interval?.unit || '')
  ) {
    return false
  }

  const { min, max } = filters.biospecimenPostMortemInterval
  const value = interval?.value
  if (min !== undefined && (value === undefined || value < min)) {
    return false
  }
  return !(max !== undefined && (value === undefined || value > max))
}

const sampleIdOf = ({ sampleId }: PartialBiospecimenAsset): string =>
  sampleId === undefined || sampleId === null ? '' : String(sampleId).trim()

const matchesBiospecimenFilters = (biospecimen: BiospecimenAsset, filters?: FilterState) => {
  if (!filters) {
    return true
  }

  if (filters.biospecimenType.length > 0 && !filters.biospecimenType.includes(biospecimen.specimenType)) {
    return false
  }

  if (!includesIgnoreCase(biospecimen.optionalDataUse, filters.biospecimenDataUse)) {
    return false
  }

  return matchesCollectionDate(biospecimen, filters) && matchesPostMortemInterval(biospecimen, filters)
}

/** One row of the tab, from an entry of the study's list (Elasticsearch) or a typed search row. */
export const toBiospecimenRow = (biospecimen: PartialBiospecimenAsset & { biospecimenId: number }, studyId: number, studyName: string): BiospecimenAsset => ({
  biospecimenId: biospecimen.biospecimenId,
  sampleId: sampleIdOf(biospecimen),
  studyId,
  studyName,
  duosIdentifier: biospecimen.duosIdentifier || '',
  donorId: biospecimen.donorId || '',
  specimenType: biospecimen.specimenType as BioSpecimenType || '',
  preservationMethod: biospecimen.preservationMethod as BioSpecimenPreservationMethod || '',
  preservationDetails: biospecimen.preservationDetails || '',
  dateOfCollection: biospecimen.dateOfCollection || '',
  postMortemInterval: biospecimen.postMortemInterval || { value: 0, unit: PostMortemIntervalUnit.HOURS },
  sex: biospecimen.sex as Sex || '',
  age: biospecimen.age || 0,
  race: biospecimen.race || '',
  countryOfOrigin: biospecimen.countryOfOrigin || '',
  extractedDiagnoses: biospecimen.extractedDiagnoses || [],
  pathology: biospecimen.pathology || '',
  organization: biospecimen.organization || '',
  sourceSite: biospecimen.sourceSite || '',
  optionalDataUse: biospecimen.optionalDataUse || '',
})

export const biospecimenAsset: AssetDefinition = {
  label: { singular: 'Biospecimen', plural: 'Biospecimens' },
  sortingMode: 'client',
  searchFields: [
    'study.studyName',
    'study.description',
    'study.piName',
    'study.assets.biospecimens.sampleId',
    'study.assets.biospecimens.specimenType',
    'study.assets.biospecimens.donorId',
    'study.assets.biospecimens.duosIdentifier',
  ],

  buildQuery(
    queryChunks: QueryClause[],
    filterQuery: QueryClause[],
    _pagination: PaginationState,
    _sort?: SortState,
  ): ElasticsearchQuery {
    // Aggregate by study to extract nested biospecimen assets stored under
    // study.assets.biospecimens; client-side pagination is applied in transformResponse.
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
    const studiesAgg = response.aggregations?.studies as BiospecimenStudyAggregationResponse | undefined
    const buckets = studiesAgg?.buckets || []
    const biospecimens: BiospecimenAsset[] = []

    for (const bucket of buckets) {
      const studyData = bucket.study_details?.hits?.hits?.[0]?._source?.study || {}
      for (const biospecimen of withRowIds(studyData.assets?.biospecimens, 'biospecimenId')) {
        const row = toBiospecimenRow(biospecimen, bucket.key, studyData.studyName || '')

        if (matchesBiospecimenFilters(row, filters)) {
          biospecimens.push(row)
        }
      }
    }

    const total = biospecimens.length
    const start = pagination.page * pagination.pageSize
    return {
      items: biospecimens.slice(start, start + pagination.pageSize),
      total,
      aggregations: response.aggregations || {},
    }
  },

  getRowId(row: LibraryRow): string | number {
    return (row as BiospecimenAsset).biospecimenId
  },

  isRowSelectable(_row: LibraryRow): boolean {
    // Biospecimens do not participate in dataset-level access requests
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
    return makeBiospecimenColumns() as GridColDef[]
  },
}
