import { AssetDataUseWire, ClinicalTrialAsset, BiospecimenAsset, IntellectualPropertyAsset, ModelAsset, PresentationAsset, PublicationAsset, FundingResourceAsset, WorkspaceAsset, SortOrder } from 'src/types/library'
import { DatasetTerm } from 'src/types/model'

export interface MatchQuery {
  match: {
    [field: string]: string | number | boolean
  }
}

export interface ExistsQuery {
  exists: {
    field: string
  }
}

export interface TermQuery {
  term: {
    [field: string]: string | number | boolean
  }
}

export interface MatchPhraseQuery {
  match_phrase: {
    [field: string]: string | number
  }
}

export interface MultiMatchQuery {
  multi_match: {
    query: string
    type?: string
    fields: string[]
  }
}

export interface RangeQuery {
  range: {
    [field: string]: {
      gte?: number
      lte?: number
      gt?: number
      lt?: number
    }
  }
}

export interface BoolQuery {
  bool: {
    must?: QueryClause[]
    should?: QueryClause[]
    must_not?: QueryClause[]
    filter?: QueryClause[]
    minimum_should_match?: number
  }
}

export type QueryClause
  = MatchQuery
    | ExistsQuery
    | TermQuery
    | MatchPhraseQuery
    | MultiMatchQuery
    | RangeQuery
    | BoolQuery

export interface ElasticsearchQuery {
  from?: number
  size?: number
  query?: {
    bool: {
      must?: QueryClause[]
      should?: QueryClause[]
      must_not?: QueryClause[]
      filter?: QueryClause[]
      minimum_should_match?: number
    }
  }
  sort?: Array<{
    [field: string]: {
      order: SortOrder
    }
  }>
  aggs?: {
    [key: string]: AggregationDefinition
  }
}

export interface TermsAggregation {
  terms: {
    field: string
    size?: number
    /** Candidates each shard returns before the merge; raise it to make an ordered terms agg exact. */
    shard_size?: number
    /** Bucket ordering, e.g. `{ total_participants: 'desc' }` to rank by a metric sub-aggregation. */
    order?: { [key: string]: SortOrder }
  }
  aggs?: {
    [key: string]: AggregationDefinition
  }
}

export interface CompositeAggregation {
  composite: {
    size: number
    sources: Array<{
      [key: string]: {
        terms: {
          field: string
          /** Composite buckets come back ordered by their sources, so this is the sort. */
          order?: SortOrder
        }
      }
    }>
    after?: {
      [key: string]: string | number
    }
  }
  aggs?: {
    [key: string]: AggregationDefinition
  }
}

export interface TopHitsAggregation {
  top_hits: {
    size: number
    _source?: string[]
  }
}

export interface ValueCountAggregation {
  value_count: {
    field: string
  }
}

export interface SumAggregation {
  sum: {
    field: string
  }
}

export interface CardinalityAggregation {
  cardinality: {
    field: string
  }
}

/**
 * A `filter` aggregation restricts the documents in its scope to those matching
 * the given query clause and exposes them as a single `doc_count` bucket. Used
 * by the tab-counts query to count datasets (which have their own
 * approved-controlled visibility rules) within the shared request.
 */
export interface FilterAggregation {
  filter: QueryClause
  aggs?: {
    [key: string]: AggregationDefinition
  }
}

export type AggregationDefinition
  = TermsAggregation
    | CompositeAggregation
    | TopHitsAggregation
    | ValueCountAggregation
    | SumAggregation
    | CardinalityAggregation
    | FilterAggregation

export interface AggregationBucket {
  key: string | number | { [key: string]: string | number }
  doc_count: number
  [key: string]: unknown
}

export interface AggregationResult {
  buckets?: AggregationBucket[]
  value?: number
  after_key?: {
    [key: string]: string | number
  }
  [key: string]: unknown
}

export interface StudyAggregationBucket {
  /** Composite buckets key by source name; a terms aggregation keys by the field value itself. */
  key: { study_id: number } | number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            description?: string
            piName?: string
            species?: string
            phenotype?: string
            dataCustodianEmail?: string[]
            dataTypes?: string[]
            assets?: {
              models?: PartialModelAsset[]
              workspaces?: PartialWorkspaceAsset[]
            }
          }
        }
      }>
    }
  }
  dataset_count?: {
    value: number
  }
  total_participants?: {
    value: number
  }
  dataset_ids?: {
    buckets: Array<{ key: number }>
  }
  /** Distinct DUO data use codes (`dataUse.primary.code`) across the study's datasets */
  data_use_codes?: {
    buckets: Array<{ key: string }>
  }
  /** Distinct `accessManagement` values across the study's datasets */
  access_management_types?: {
    buckets: Array<{ key: string }>
  }
}

export interface StudyAggregationResponse {
  buckets: StudyAggregationBucket[]
  after_key?: { study_id: number }
}

export const studyIdFromBucketKey = (key: StudyAggregationBucket['key']): number =>
  typeof key === 'number' ? key : key.study_id

/** Raw Elasticsearch document shape for a model asset; derived from ModelAsset so both stay in sync. */
export type PartialModelAsset = Omit<Partial<ModelAsset>, 'cloud' | keyof AssetDataUseWire> & AssetDataUseWire & { cloud?: string[] | string }

/** Bucket shape from a terms aggregation on study.studyId, used for the Models view */
export interface ModelStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            description?: string
            piName?: string
            assets?: {
              models?: PartialModelAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface ModelStudyAggregationResponse {
  buckets: ModelStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a clinical trial asset */
export type PartialClinicalTrialAsset = Partial<ClinicalTrialAsset>

/** Bucket shape from a terms aggregation on study.studyId, used for the Clinical Trials view */
export interface ClinicalTrialStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              clinicalTrials?: PartialClinicalTrialAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface ClinicalTrialStudyAggregationResponse {
  buckets: ClinicalTrialStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a biospecimen asset; an API caller may send a numeric sampleId */
export type PartialBiospecimenAsset = Partial<Omit<BiospecimenAsset, 'sampleId'>> & { sampleId?: string | number }

/** Bucket shape from a terms aggregation on study.studyId, used for the Biospecimens view */
export interface BiospecimenStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              biospecimens?: PartialBiospecimenAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface BiospecimenStudyAggregationResponse {
  buckets: BiospecimenStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a publication asset */
export type PartialPublicationAsset = Partial<PublicationAsset>

/** Bucket shape from a terms aggregation on study.studyId, used for the Publications view */
export interface PublicationStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              publications?: PartialPublicationAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface PublicationStudyAggregationResponse {
  buckets: PublicationStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a presentation asset */
export type PartialPresentationAsset = Partial<PresentationAsset>

/** Bucket shape from a terms aggregation on study.studyId, used for the Presentations view */
export interface PresentationStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              presentations?: PartialPresentationAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface PresentationStudyAggregationResponse {
  buckets: PresentationStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for an intellectual property asset */
export type PartialIntellectualPropertyAsset = Partial<IntellectualPropertyAsset>

/** Bucket shape from a terms aggregation on study.studyId, used for the Intellectual Property view */
export interface IntellectualPropertyStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              intellectualProperties?: PartialIntellectualPropertyAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface IntellectualPropertyStudyAggregationResponse {
  buckets: IntellectualPropertyStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a funding resource asset */
export type PartialFundingResourceAsset = Partial<FundingResourceAsset>

/** Bucket shape from a terms aggregation on study.studyId, used for the funding resource view */
export interface FundingResourceStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              funding?: PartialFundingResourceAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface FundingResourceStudyAggregationResponse {
  buckets: FundingResourceStudyAggregationBucket[]
}

/** Raw Elasticsearch document shape for a workspace asset */
export type PartialWorkspaceAsset = Omit<Partial<WorkspaceAsset>, 'cloud' | keyof AssetDataUseWire> & AssetDataUseWire & { cloud?: string[] | string }

/** Bucket shape from a terms aggregation on study.studyId, used for the Workspaces view */
export interface WorkspaceStudyAggregationBucket {
  key: number
  doc_count: number
  study_details?: {
    hits?: {
      hits?: Array<{
        _source?: {
          study?: {
            studyId?: number
            studyName?: string
            assets?: {
              workspaces?: PartialWorkspaceAsset[]
            }
          }
        }
      }>
    }
  }
}

export interface WorkspaceStudyAggregationResponse {
  buckets: WorkspaceStudyAggregationBucket[]
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  aggregations?: {
    [key: string]: AggregationResult
  }
}

export interface ElasticsearchResponse {
  items: DatasetTerm[]
  total: number
  aggregations?: {
    [key: string]: AggregationResult
  }
}
