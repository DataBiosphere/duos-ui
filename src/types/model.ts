import externalAccessIcon from 'src/images/external_access.svg'
import openAccessIcon from 'src/images/open_access.svg'
import controlledAccessIcon from 'src/images/controlled_access.svg'

export type AccessManagementType = 'controlled' | 'open' | 'external'

export interface ResponseError {
  readonly response?: {
    readonly data?: ConsentError
    readonly status?: number
  }
}

export interface ConsentError {
  readonly message?: string
  readonly code?: number
}

export type UserRoleName =
  | 'Admin'
  | 'Chairperson'
  | 'Member'
  | 'Researcher'
  | 'Alumni'
  | 'SigningOfficial'
  | 'DataSubmitter'
  | 'ServiceAccount'
  | 'All'

export interface UserRole {
  roleId: number
  name: UserRoleName
  userId: number
  // Server-assigned join id. Absent for a role the client has just granted and not yet refetched.
  userRoleId?: number
  dacId?: number
}

export interface UserStatusInfo {
  adminEnabled?: boolean
  enabled: boolean
  userEmail: string
  userSubjectId: string
  tosAccepted?: boolean
}

export interface ExternalProfiles {
  linkedIn?: string
  ORCID?: string
  throughBio?: string
  institutionalWebsite?: string
  otherUrls?: string[]
}

export interface UserProperty {
  propertyId: number
  userId: number
  propertyKey: string
  propertyValue: string
}

export interface DuosUser {
  createDate: Date
  displayName: string
  email: string
  emailPreference: boolean
  eraCommonsId?: string
  institutionId?: number
  institution?: InstitutionInterface
  isAdmin: boolean
  isAlumni: boolean
  isChairPerson: boolean
  isDataSubmitter: boolean
  isMember: boolean
  isResearcher: boolean
  isSigningOfficial: boolean
  libraryCard?: LibraryCard
  properties?: UserProperty[]
  roles: UserRole[]
  userId: number
  userStatusInfo?: UserStatusInfo
  userData?: {
    externalProfiles?: ExternalProfiles
  }
}

export type DuosUserWithInstitutionId = DuosUser & { institutionId: number }

export interface SimplifiedDuosUser {
  userId: number
  displayName: string
  email: string
}

export interface SigningOfficialUserWithData extends SimplifiedDuosUser {
  institutionId?: number
  institutionName?: string
  userData?: {
    externalProfiles?: ExternalProfiles
  }
}

export interface DAAObject {
  // Define the shape of a DAA object as needed
  daaId: number
  createUserId: number
  createDate: string
  updateUserId: number
  updateDate: string
  initialDacId: number
  file: FileStorageObject
  dacs: Array<DacObject>
}

/**
 * Result body returned by the atomic bulk pre-authorization endpoints
 * (`/api/daa/bulk/...`). The backend operation is all-or-nothing with respect to
 * failure, so `errors` is always empty on a returned summary. `applied` counts only
 * the relationships that actually changed; requested items already in the desired
 * state (re-adding an existing pre-authorization, or removing one that was never
 * present) are no-ops counted under `skipped`, so `applied + skipped === requested`.
 */
export interface DaaBulkRelationResult {
  requested: number
  applied: number
  skipped: number
  errors: string[]
}

export interface DacObject {
  dacId?: number
  dacName?: string
  name?: string
  description?: string
  email?: string
  associatedDaa?: DAAObject
  createDate?: string
  updateDate?: string
  chairpersons?: DuosUser[]
  members?: DuosUser[]
  datasets?: Dataset[]
}

export interface DataAccessAgreement {
  daaId: number
  createUserId: number
  createDate: number
  updateUserId?: number
  updateDate?: number
  file?: FileStorageObject
  dacs?: DacObject[]
}

export interface LibraryCard {
  id: number
  userId: number
  userName: string
  userEmail: string
  createDate: Date
  createUserId: number
  daaIds?: number[]
  daaDetails?: DAADetails[]
}

export interface DAADetails {
  daaId: number
  authorizedBy?: string
}

export type OrganizationType = 'For-Profit' | 'Nonprofit'

export interface InstitutionInterface {
  id: number
  name: string
  itDirectorName?: string
  itDirectorEmail?: string
  institutionUrl?: string
  dunsNumber?: number
  orgChartUrl?: string
  verificationUrl?: string
  verificationFilename?: string
  organizationType?: OrganizationType
  createUser: DuosUser
  createUserId: number
  createDate: string
  updateUser?: DuosUser
  updateUserId?: number
  updateDate?: string
  signingOfficials: SimplifiedDuosUser[]
  domains?: string[]
}

export interface Dataset {
  name: string
  // @deprecated datasetName is deprecated, use name instead
  datasetName?: string
  datasetId: number
  createUserId: number
  createUser: DuosUser
  createDate: Date
  dacId: number
  translatedDataUse: string
  deletable: boolean
  properties: DatasetProperty[]
  study: Study
  alias: number
  datasetIdentifier: string
  objectId?: string
  dataUse: DataUse
  dacApproval?: boolean
  nihInstitutionalCertificationFile?: FileStorageObject
  updateUserId?: number
  updateDate?: Date
  indexedDate?: Date
}

export interface DacTerm {
  dacId: number
  dacName: string
  dacEmail: string
}

interface InstitutionTerm {
  id: number
  name: string
}

export interface UserTerm {
  userId: number
  displayName: string
  institution: InstitutionTerm
}

export interface StudyTerm {
  description: string
  studyName: string
  studyId: number
  phsId: string
  phenotype: string
  species: string
  piName: string
  dataSubmitterEmail: string
  dataSubmitterId: number
  dataCustodianEmail: string[]
  publicVisibility: boolean
  dataTypes: string[]
}

export interface DataUseTerm {
  code: string
  description: string
  manualReview?: boolean
  type?: string
}

export interface DataUseSummary {
  primary: DataUseTerm[]
  secondary?: DataUseTerm[]
}

export interface DatasetTerm {
  datasetId: number
  createUserId: number
  createUserDisplayName: string
  datasetIdentifier: string
  deletable: boolean
  datasetName: string
  participantCount: number
  dataUse: DataUseSummary
  dataLocation: string
  url: string
  requestLocation?: string
  dacId: number
  dacApproval: boolean
  /** Signing Official authorization model resolved by the search index */
  soApprovalModel?: 'PER_REQUEST' | 'PRE_AUTHORIZED'
  /**
   * Whether the dataset's DAC has an automation rule enabled that would auto-approve a matching
   * request for it. Absent when the index could not resolve the DAC's rules.
   */
  instantApprovalEligible?: boolean
  hasInstitutionCertification?: boolean
  accessManagement: string
  approvedUserIds: number[]
  study: StudyTerm
  submitter: UserTerm
  updateUser: UserTerm
  dac: DacTerm
  piName: string
}

export interface AccessManagementSummary {
  name: string
  icon: string
  description: string
}

export const getAccessManagementSummary = (accessManagement: string): AccessManagementSummary => {
  switch (accessManagement) {
    case 'external':
      return {
        name: 'External',
        icon: externalAccessIcon,
        description: 'External access request required',
      }
    case 'open':
      return {
        name: 'Open',
        icon: openAccessIcon,
        description: 'Open access',
      }
    case 'controlled':
      return {
        name: 'Controlled',
        icon: controlledAccessIcon,
        description: 'Controlled access',
      }
    default:
      return {
        name: 'Unknown',
        icon: '',
        description: 'Unknown access management',
      }
  }
}

export interface DataUse {
  // One of the primary fields must be present: generalUse | hmbResearch | diseaseRestrictions | other
  // Otherwise, all other fields are optional.
  generalUse?: boolean
  hmbResearch?: boolean
  diseaseRestrictions?: string[]
  populationOriginsAncestry?: boolean
  methodsResearch?: boolean // when this value is false, it indicates NMDS.
  nonProfitUse?: boolean
  other?: string
  secondaryOther?: string
  ethicsApprovalRequired?: boolean
  collaboratorRequired?: boolean
  geographicalRestrictions?: string
  geneticStudiesOnly?: boolean
  publicationResults?: boolean
  publicationMoratorium?: string
  aiLlmUse?: boolean
  controls?: boolean
  gender?: string
  pediatric?: boolean
  population?: boolean
  illegalBehavior?: boolean
  sexualDiseases?: boolean
  stigmatizeDiseases?: boolean
  vulnerablePopulations?: boolean
  psychologicalTraits?: boolean
  notHealth?: boolean
}

export interface DatasetProperty {
  propertyName: string
  propertyValue: string
}

interface Person {
  name: string
}

interface Contact extends Person {
  email: string
}

export interface Author extends Person {
  orcId?: string
}

export type Maintainer = Contact

export interface StudyComment {
  studyCommentId: number
  studyId: number
  userId: number
  rating: number
  commentText?: string
  createDate: string
  updateDate: string
  displayName: string
  institutionName?: string
}

/**
 * One recommended study, as `/api/metrics/study-recommendations/{studyId}/*` returns it: what a
 * study card shows, so the recommendation sections need no index lookup of their own. The card
 * fields are optional because a Consent build older than the one adding them omits them.
 */
export interface StudyRecommendation {
  studyId: number
  studyName: string
  studyDescription?: string
  piName?: string
  species?: string
  phenotype?: string
  dataTypes?: string[]
  /** Distinct DUO data use codes (e.g. `HMB`, `GRU`) across the study's datasets */
  dataUseCodes?: string[]
  /** Distinct `accessManagement` values (e.g. `open`, `controlled`, `external`) across the study's datasets */
  accessTypes?: string[]
  datasetCount: number
  totalParticipants?: number
  datasetIds: number[]
  modelCount?: number
  workspaceCount?: number
}

/** One page of a study's comments. `GET .../comments` is paged; see `StudyComments.listComments`. */
export interface StudyCommentsSummary {
  comments: StudyComment[]
  /** Across every comment on the study, not just the returned page, so paging does not move it. */
  averageRating?: number
  /** How many comments the study has in total, so the caller can tell whether more pages remain. */
  total: number
  /**
   * The signed-in user's own comment, or absent when they have none. Carried separately because
   * paging puts it on an unpredictable page, and the composer needs it to know whether saving
   * adds a comment or revises one.
   */
  yourComment?: StudyComment
}

export interface Study {
  studyId: number
  name: string
  description: string
  dataTypes: string[]
  piName: string
  piInstitution?: { id: number, name: string }
  piOrcid?: string
  piLinkedinUrl?: string
  piWebsiteUrl?: string
  publicVisibility: boolean
  datasetIds: number[]
  properties: StudyProperty[]
  alternativeDataSharingPlan?: FileStorageObject
  createDate: string // Date?
  createUserId: number
  updateDate?: string // Date?
  updateUserId?: number
  assets?: {
    models?: Array<AiModel>
    workspaces?: Array<Workspace>
    publications?: Array<Publication>
    presentations?: Array<Presentation>
    clinicalTrials?: Array<ClinicalTrial>
    funding?: Array<FundingResource>
    intellectualProperties?: Array<IntellectualProperty>
    biospecimens?: Array<Biospecimen>
  }
}

export interface AiModel {
  /** Server-assigned row id; absent until the study is first saved. */
  modelId?: number
  studyId: string
  name: string
  description: string
  url: string
  cloud?: string[]
  format: string
  license: string
  trainedOnDatasets: string[]
  maintainer: Maintainer
  tags?: string[]
  accessManagement?: AccessManagementType | null
  dataUse?: DataUse | null
}

export interface Workspace {
  /** Server-assigned row id; absent until the study is first saved. */
  workspaceId?: number
  studyId: string
  name: string
  platform: string
  url: string
  cloud?: string[]
  description: string
  tools?: string[]
  /** @deprecated Read-only free text kept from before DT-4305. Use accessManagement. */
  access?: string
  tags?: string[]
  accessManagement?: AccessManagementType | null
  dataUse?: DataUse | null
}

export enum ClinicalTrialStatus {
  ACTIVE_NOT_RECRUITING = 'Active, not recruiting',
  COMPLETED = 'Completed',
  ENROLLING_BY_INVITATION = 'Enrolling by invitation',
  NOT_YET_RECRUITING = 'Not yet recruiting',
  RECRUITING = 'Recruiting',
  SUSPENDED = 'Suspended',
  TERMINATED = 'Terminated',
  WITHDRAWN = 'Withdrawn',
  AVAILABLE = 'Available',
  NO_LONGER_AVAILABLE = 'No longer available',
  TEMPORARILY_NOT_AVAILABLE = 'Temporarily not available',
  APPROVED_FOR_MARKETING = 'Approved for marketing',
  WITHHELD = 'Withheld',
  UNKNOWN = 'Unknown',
}

export enum ClinicalTrialInterventionType {
  BEHAVIORAL = 'Behavioral',
  BIOLOGICAL = 'Biological',
  COMBINATION_PRODUCT = 'Combination product',
  DEVICE = 'Device',
  DIAGNOSTIC_TEST = 'Diagnostic test',
  DIETARY_SUPPLEMENT = 'Dietary supplement',
  DRUG = 'Drug',
  GENETIC = 'Genetic',
  PROCEDURE = 'Procedure',
  RADIATION = 'Radiation',
  OTHER = 'Other',
}

export enum ClinicalTrialPhase {
  NA = 'Not Applicable',
  EARLY_PHASE1 = 'Early Phase 1',
  PHASE1 = 'Phase 1',
  PHASE2 = 'Phase 2',
  PHASE3 = 'Phase 3',
  PHASE4 = 'Phase 4',
}

export interface ClinicalTrial {
  clinicalTrialId: string
  studyId: string
  title: string
  registry: string
  identifier: string
  status: ClinicalTrialStatus
  sponsor: string
  startDate: string
  endDate?: string
  interventionType: ClinicalTrialInterventionType
  description: string
  phase: ClinicalTrialPhase
  url: string
  tags?: string[]
}

export interface FundingResource {
  fundingId: string
  studyId: string
  funderName: string
  funderProgram: string
  grantNumber: string
  projectTitle: string
  startDate?: string
  endDate?: string
  url: string
  tags?: string[]
}

export interface IntellectualProperty {
  ipId: string
  studyId: string
  type: string
  title: string
  assignee: string
  patentNumber: string
  filingDate: string
  status: string
  url: string
  contact: string
  tags?: string[]
}

export enum BioSpecimenType {
  BLOOD = 'BLOOD',
  PLASMA = 'PLASMA',
  SERUM = 'SERUM',
  TISSUE = 'TISSUE',
  SALIVA = 'SALIVA',
  CSF = 'CSF',
  PBMC = 'PBMC',
  TUMOR = 'TUMOR',
  NORMAL_ADJACENT = 'NORMAL_ADJACENT',
}

export enum BioSpecimenPreservationMethod {
  FFPE = 'FFPE',
  FRESH_FROZEN = 'FRESH_FROZEN',
  CRYO_PRESERVED = 'CRYO_PRESERVED',
  RNA_LATER = 'RNA_LATER',
  FORMALIN_FIXED = 'FORMALIN_FIXED',
}

export enum PostMortemIntervalUnit {
  HOURS = 'HOURS',
  MINUTES = 'MINUTES',
  DAYS = 'DAYS',
  WEEKS = 'WEEKS',
}

export enum Sex {
  FEMALE = 'FEMALE',
  MALE = 'MALE',
  UNKNOWN = 'UNKNOWN',
  NOT_REPORTED = 'NOT_REPORTED',
}

export interface Biospecimen {
  /** Server-assigned row id; absent until the study is first saved. */
  biospecimenId?: number
  sampleId?: string
  studyId: string
  donorId: string
  specimenType: BioSpecimenType
  preservationMethod: BioSpecimenPreservationMethod
  preservationDetails?: string
  dateOfCollection?: string
  postMortemInterval?: { value: number, unit: PostMortemIntervalUnit }
  sex?: Sex
  age?: number
  race?: string
  countryOfOrigin?: string // {domain}/api-docs/ISO-3166-countries.json e.g. "United States of America (the)"
  extractedDiagnoses?: string[] // diseaseSpecificUse e.g. "Alzheimer's disease", "Parkinson's disease"
  pathology?: string
  organization: string // e.g. institution/biobank/provider
  sourceSite?: string // e.g. clinic/hospital/collection site
  optionalDataUse?: string // structured policy (same pattern as dataset Data Use, if supported) OR free-text for MVP
}

export interface StudyProperty {
  key: string
  value: string
  type: string
}

export type FileStorageCategory =
  | 'irbCollaborationLetter'
  | 'dataUseLetter'
  | 'alternativeDataSharingPlan'
  | 'nihInstitutionalCertification'
  | 'dataAccessAgreement'
  | 'draftUploadedFile'

export interface FileStorageObject {
  fileStorageObjectId: number
  entityId: string
  fileName: string
  category: FileStorageCategory
  mediaType: string
  createUserId: number
  createDate: number
  updateUserId?: number
  updateDate?: number
  deleteUserId?: number
  deleteDate?: number
  deleted?: boolean
}

export interface ApprovedDataset {
  darId: string
  datasetId: number
  datasetName: string
  dacName: string
  expirationDate: number
}

export interface AcknowledgementMap {
  [key: string]: Acknowledgement
}

export interface Acknowledgement {
  userId: number
  ackKey: string
  firstAcknowledged: number
  lastAcknowledged: number
}

export interface DatasetStatisticsDar {
  updateDate: number
  projectTitle: string
  darCode: string
  nonTechRus: string
  rus?: string
  referenceId: string
  expired: boolean
  /** Absent when the dataset has no study: see DarMetric.yaml. The requester's name is never sent. */
  institutionName?: string
  /** When access began: the collection's earliest approved submission. Every date here is epoch millis. */
  submissionDate?: number
  /** When the DAC first approved the original DAR. Left out when that approval has no recorded date. */
  approvalDate?: number
  /** When the DAC approved each progress report that renewed access, oldest first. */
  progressReportApprovalDates?: number[]
  /** When the term runs out: 365 days after the newest approved submission was submitted. */
  expirationDate?: number
  /** When a closeout ended access before the term ran out. Left out for a closeout filed after it had. */
  closeoutDate?: number
}

/**
 * This interface combines the DataAccessRequest with all fields from the DataAccessRequestData object stored
 * in DataAccessRequest.data field. This model simplifies usages in ProgressReport forms.
 */
export interface CombinedDataAccessRequest extends DataAccessRequest {
  projectTitle: string
  checkNihDataOnly: boolean
  rus: string
  nonTechRus: string
  diseases: boolean
  methods: boolean
  aiLlmUse: boolean
  controls: boolean
  population: boolean
  other: boolean
  otherText: string
  ontologies: string[]
  daaIds?: number[]
  forProfit: boolean
  oneGender: boolean
  gender: string
  pediatric: boolean
  illegalBehavior: boolean
  addiction: boolean
  sexualDiseases: boolean
  stigmatizedDiseases: boolean
  vulnerablePopulation: boolean
  populationMigration: boolean
  psychiatricTraits: boolean
  notHealth: boolean
  hmb: boolean
  poa: boolean
  status: string
  darCode: string
  validRestriction: boolean
  progressReportSummary: string
  intellectualProperties?: Array<IntellectualProperty>
  publications?: Array<Publication>
  presentations?: Array<Presentation>
  dmi?: DataManagementIncident
  researchPlans?: string
  closeoutSupplement?: Closeout
  anvilUse: boolean
  cloudUse: boolean
  localUse: boolean
  cloudProvider: string
  cloudProviderType: string
  cloudProviderDescription: string
  geneticStudiesOnly: boolean
  irb: boolean
  irbDocumentLocation?: string
  irbDocumentName?: string
  irbProtocolExpiration?: string
  itDirector: string
  itDirectorEmail: string
  signingOfficial: string
  signingOfficialEmail: string
  publication: boolean
  collaboration: boolean
  collaborationLetterLocation?: string
  collaborationLetterName?: string
  forensicActivities?: boolean
  sharingDistribution?: boolean
  labCollaborators?: Array<Collaborator>
  internalCollaborators?: Array<Collaborator>
  externalCollaborators?: Array<Collaborator>
  dsAcknowledgement: boolean
  gsoAcknowledgement: boolean
  pubAcknowledgement: boolean
  piName: string
  piEmail: string
  piCountryOfOperation: string
}

export interface DarCollection {
  darCollectionId: number
  darCode: string
  createDate: number
  createUser?: DuosUser
  createUserId: number
  updateDate?: number
  updateUserId?: number
  dars: Record<string, DataAccessRequest>
  datasets: Dataset[]
}

export interface DataUseGroupDataset {
  datasetId: number
  name: string
  datasetIdentifier: string
}

export interface DataUseGroupVote {
  userId: number
  vote?: boolean
  displayName: string
}

/** A collection's datasets grouped by shared data use, as served on the collection summary. */
export interface DataUseGroup {
  key: number[]
  dataUse?: DataUseSummary
  datasets: DataUseGroupDataset[]
  votes: DataUseGroupVote[]
}

export interface DarCollectionSummary {
  actions: string[]
  dacNames: string[]
  dacCode: string
  darCode: string
  darCollectionId: number
  datasetCount: number
  datasetIds: number[]
  expired: boolean
  expiresAt: number
  institutionName: string
  latestReferenceId: string
  name: string
  progressReport: boolean
  referenceIds: string[]
  requiresSOApproval: boolean
  researcherName: string
  soApproverId?: number
  soApproverTimestamp?: number
  status: string
  submissionDate: number
  dataUseGroups?: DataUseGroup[]
}

export interface DataAccessRequest {
  id: number
  referenceId: string
  collectionId: number
  parentId?: number
  data: DataAccessRequestData
  draft: boolean
  progressReport: boolean
  expired: boolean
  expiresAt: number
  userId: number
  createDate: number
  submissionDate: number
  updateDate: number
  datasetIds: number[]
  elections: Record<number, Election>
  eraCommonsId: string
  approvingSigningOfficialApprovedDate?: number
  approvingSigningOfficialUserId?: number
}

export interface DataAccessRequestData {
  projectTitle: string
  checkNihDataOnly: boolean
  rus: string
  nonTechRus: string
  diseases: boolean
  methods: boolean
  aiLlmUse: boolean
  controls: boolean
  population: boolean
  other: boolean
  otherText: string
  ontologies: OntologyEntry[]
  forProfit: boolean
  oneGender: boolean
  gender: string
  pediatric: boolean
  illegalBehavior: boolean
  addiction: boolean
  sexualDiseases: boolean
  stigmatizedDiseases: boolean
  vulnerablePopulation: boolean
  populationMigration: boolean
  psychiatricTraits: boolean
  notHealth: boolean
  hmb: boolean
  status: string
  poa: boolean
  datasets: DatasetEntry[]
  darCode?: string
  restriction: object
  validRestriction: boolean
  progressReportSummary?: string
  intellectualPropertySummary?: string
  publications?: Publication[]
  presentations?: Presentation[]
  dmi?: DataManagementIncident
  researchPlans: string
  closeoutSupplement?: Closeout
  anvilUse: boolean
  cloudUse: boolean
  localUse: boolean
  cloudProvider: string
  cloudProviderType: string
  cloudProviderDescription: string
  geneticStudiesOnly: boolean
  irb: boolean
  irbDocumentLocation?: string
  irbDocumentName?: string
  irbProtocolExpiration?: string
  itDirector: string
  itDirectorEmail: string
  signingOfficial: string
  signingOfficialEmail: string
  publication: boolean
  collaboration: boolean
  collaborationLetterLocation?: string
  collaborationLetterName?: string
  forensicActivities: boolean
  sharingDistribution: boolean
  labCollaborators: Collaborator[]
  internalCollaborators: Collaborator[]
  externalCollaborators: Collaborator[]
  dsAcknowledgement: boolean
  gsoAcknowledgement: boolean
  pubAcknowledgement: boolean
  piName: string
  piEmail: string
  piCountryOfOperation: string
  // Enriched onto the partial DAR data client-side (not part of the wire payload) so
  // downstream consumers can read a single flattened DataAccessRequest-like object.
  elections?: Record<number, Election>
  datasetIds?: number[]
}

export interface OntologyEntry {
  id: string
  label: string
  definition: string
  synonyms: string[]
}

export interface DatasetEntry {
  key: string
  value: string
  label: string
}

export interface DataManagementIncident {
  incidents: string[]
  description: string
}

export interface Closeout {
  reasons: string[]
  otherText: string
  signingOfficialId: number
}

export interface Presenter {
  name?: string
  email?: string
}

export interface Presentation {
  title: string
  date: string
  url?: string
  authors?: string
  datasetCitation?: string
  citation: boolean
  presentationId: string
  studyId: string
  presenter?: Presenter
  event?: string
  location?: string
  format?: string
  access?: string
  tags?: string[]
}

export interface Publication {
  title: string
  pubmedId?: string
  publishedDate: string
  authors: Array<Author>
  bibliographicCitation?: string
  datasetCitation: string
  citation: boolean
  publicationId: string
  studyId: string
  journal: string
  doi: string
  url?: string
  access?: string
  tags?: string[]
}

export type ApproverStatusType = boolean | 'true' | 'false' | undefined

export interface Collaborator {
  approverStatus: boolean
  countryOfOperation: string
  email: string
  eraCommonsId: string
  name: string
  title: string
  uuid: string
}

export interface Election {
  electionId: number
  electionType: string
  finalVote?: boolean
  status: string
  createDate: number
  lastUpdate: number
  finalVoteDate?: string
  referenceId: string
  finalRationale?: string
  finalAccessVote?: boolean
  datasetId: number
  displayId: string
  dulName: string
  version: number
  archived: boolean
  votes: Record<number, Vote>
}

export interface Vote {
  voteId: number
  userId: number
  createDate: string | number
  electionId: number
  displayName: string
  type: string
  vote?: boolean
  rationale?: string
  updateDate?: string | number
  isReminderSent?: boolean
  hasConcerns?: boolean
  electionStatus?: string
}

export interface MatchResult {
  consent: string
  match: boolean
  abstain?: boolean
  algorithmVersion?: string
  rationales: string[]
  createDate: string
  failed: boolean
  id: string
}

export interface AlgorithmResult {
  result: string
  createDate?: string
  rationales?: string[]
  id: string
  failed?: boolean
  match?: boolean
}

export interface VoteHistoryRow extends Vote {
  datasetIdentifier: string
  requestType: string
  electionDate: string | number
}

export interface ElectionWithMemberVotes extends Election {
  datasetIdentifier: string
  requestType: string
  memberVotes: Vote[]
}
