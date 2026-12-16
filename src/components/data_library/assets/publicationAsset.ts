import { GridColDef } from '@mui/x-data-grid'
import { ElasticsearchQuery, ElasticsearchResponse, PublicationStudyAggregationResponse, QueryClause, PartialPublicationAsset } from 'src/types/elastic'
import { FilterState, PaginationState, PublicationAsset, SortState } from 'src/types/library'
import { makePublicationColumns } from 'src/components/data_library/columns/publicationColumns'
import { AssetDefinition, ColumnsProps, LibraryPage, LibraryRow, STUDIES_AGG, toStringArray } from 'src/components/data_library/assets/definition'
import { isFilterActive } from 'src/components/data_library/filterRegistry'

// The clauses only pick which studies are aggregated, so every publication of a
// qualifying study comes back and each row needs re-checking here.
const matchesPublicationFilters = (publication: PublicationAsset, filters?: FilterState) => {
  if (!filters) {
    return true
  }

  if (filters.publicationJournal.length > 0 && !filters.publicationJournal.includes(publication.journal || '')) {
    return false
  }

  if (filters.publicationAccess.length > 0 && !filters.publicationAccess.includes(publication.access || '')) {
    return false
  }

  // Inverted bounds build no clause, so they must not narrow rows here either.
  if (!isFilterActive('publicationPublishedDate', filters)) {
    return true
  }

  // A missing date matches neither bound, as the ES range clause does.
  const { after, before } = filters.publicationPublishedDate
  if (after && (!publication.publishedDate || publication.publishedDate < after)) {
    return false
  }
  return !(before && (!publication.publishedDate || publication.publishedDate > before))
}

/** One row of the tab, from an entry of the study's list (Elasticsearch) or a typed search row. */
export const toPublicationRow = (pub: PartialPublicationAsset, studyId: number, studyName: string, index: number): PublicationAsset => ({
  publicationId: pub.publicationId || `${studyId}-${index}`,
  studyId,
  studyName,
  title: pub.title || '',
  pubmedId: pub.pubmedId || '',
  publishedDate: pub.publishedDate || '',
  authors: pub.authors || [],
  authorNames: (pub.authors || []).map((a: { name?: string }) => a.name || '').filter(Boolean),
  bibliographicCitation: pub.bibliographicCitation || '',
  datasetCitation: pub.datasetCitation || '',
  citation: pub.citation ?? false,
  journal: (pub.journal || '').trim(),
  doi: pub.doi || '',
  url: pub.url || '',
  access: (pub.access || '').trim(),
  tags: toStringArray(pub.tags),
})

export const publicationAsset: AssetDefinition = {
  label: { singular: 'Publication', plural: 'Publications' },
  sortingMode: 'client',
  searchFields: [
    'study.studyName',
    'study.description',
    'study.piName',
    'study.assets.publications.title',
    'study.assets.publications.journal',
    'study.assets.publications.doi',
    'study.assets.publications.pubmedId',
    'study.assets.publications.doi',
    'study.assets.publications.authors.name',
    'study.assets.publications.tags',
  ],

  buildQuery(
    queryChunks: QueryClause[],
    filterQuery: QueryClause[],
    _pagination: PaginationState,
    _sort?: SortState,
  ): ElasticsearchQuery {
    // Aggregate by study to extract nested publication assets stored under
    // study.assets.publications; client-side pagination is applied in transformResponse.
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
    const studiesAgg = response.aggregations?.studies as PublicationStudyAggregationResponse | undefined
    const buckets = studiesAgg?.buckets || []
    const publications: PublicationAsset[] = []

    for (const bucket of buckets) {
      const studyData = bucket.study_details?.hits?.hits?.[0]?._source?.study || {}
      const studyPublications = studyData.assets?.publications || []
      for (const [pubIndex, pub] of studyPublications.entries()) {
        // publicationId may be absent from the indexed document; fall back to a
        // composite key so every row in the DataGrid has a unique id.
        const row = toPublicationRow(pub, bucket.key, (studyData as { studyName?: string }).studyName || '', pubIndex)

        if (matchesPublicationFilters(row, filters)) {
          publications.push(row)
        }
      }
    }

    const total = publications.length
    const start = pagination.page * pagination.pageSize
    return {
      items: publications.slice(start, start + pagination.pageSize),
      total,
      aggregations: response.aggregations || {},
    }
  },

  getRowId(row: LibraryRow): string | number {
    return (row as PublicationAsset).publicationId
  },

  isRowSelectable(_row: LibraryRow): boolean {
    // Publications do not participate in dataset-level access requests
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
    return makePublicationColumns() as GridColDef[]
  },
}
