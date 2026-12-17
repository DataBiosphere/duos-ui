import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ResearcherInfo from 'src/pages/dar_application/ResearcherInfo'
import { DataAccessAgreements } from 'src/pages/dar_application/DataAccessAgreements'
import DataAccessRequest, { OntologyOption } from 'src/pages/dar_application/DataAccessRequest'
import ResearchPurposeStatement from 'src/pages/dar_application/ResearchPurposeStatement'
import { translateDataUseRestrictionsFromDataUseArray, TranslationEntry } from 'src/libs/dataUseTranslation'
import { Navigation, Notifications } from 'src/libs/utils'
import { AsyncConfirmationDialog } from 'src/components/AsyncConfirmationDialog'
import { DismissibleBanner } from 'src/components/DismissibleBanner'
import { PageHeading } from 'src/components/PageHeading'
import { User } from 'src/libs/ajax/User'
import { DataSet } from 'src/libs/ajax/DataSet'
import { DAR } from 'src/libs/ajax/DAR'
import { Collections } from 'src/libs/ajax/Collections'
import { NotificationService, Banner, visibleBanner } from 'src/libs/notificationService'
import { Storage } from 'src/libs/storage'
import 'src/pages/dar_application/DataAccessRequestApplication.css'
import DucAddendum from 'src/pages/dar_application/DucAddendum'
import { Metrics } from 'src/libs/ajax/Metrics'
import eventList from 'src/libs/events'
import ReactMarkdown from 'react-markdown'
import { SpinnerComponent } from 'src/components/SpinnerComponent'
import loadingImage from 'src/images/loading-indicator.svg'
import { ConditionalAccordion } from 'src/components/forms/ConditionalAccordion'
import { ProgressReportApplication } from 'src/pages/dar_application/ProgressReportApplication'
import { ScrollableTabs } from 'src/pages/dar_application/ScrollableTabs'
import { tabElementId } from 'src/pages/dar_application/stepTabs'
import { normalizeDaaIds, validateDARFormData, validationFailed, DARFormValidationResult } from 'src/utils/darFormUtils'
import { assign, cloneDeep, get, isArray, isEmpty, isEqual, isNil, isString, map, merge, set } from 'src/utils/NodashUtil'
import { usePageTitle } from 'src/hooks/usePageTitle'
import { stepTabsSx } from 'src/pages/dar_collection_review/reviewTabStyles'
import { Countries } from 'src/libs/ajax/Countries'
import useAsyncCacheFetch from 'src/hooks/useAsyncCacheFetch'
import VotingHistoryOverview from 'src/pages/dar_application/VotingHistoryOverview'
import { buildVoteRecords, getDarStatus } from 'src/pages/dar_application/votingHistoryData'
import { nextProgressReportNumber, requestTypeLabel } from 'src/utils/ProgressReportUtils'
import { useNavigate, useParams } from 'react-router'
import {
  CombinedDataAccessRequest,
  DarCollection,
  DataAccessRequest as DataAccessRequestModel,
  Dataset,
  DuosUser,
  SimplifiedDuosUser,
} from 'src/types/model'
import { ValidationError } from 'src/pages/dar_application/FormValidationState'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import { inlineIconSx } from 'src/libs/inlineIcon'
import { useAfterPointerRelease } from 'src/hooks/useAfterPointerRelease'

// Constants
const RESEARCHER_INFO_TAB_ID = 'researcher-info'
const DATA_ACCESS_REQUEST_TAB_ID = 'data-access-request'
const RESEARCH_PURPOSE_STATEMENT_TAB_ID = 'research-purpose'
const DATA_ACCESS_AGREEMENTS_TAB_ID = 'data-access-agreements'
const PROGRESS_REPORT_TAB_ID_PREFIX = 'progress-report-'
const PROGRESS_REPORT_APPLICATION_TAB_ID = 'progress-report-app'
const ADDENDUM_TAB_ID = 'addendum'
const CURRENT_DAR_TAB_ID = `${PROGRESS_REPORT_TAB_ID_PREFIX}0`
const VOTING_HISTORY_TAB_ID = 'voting-history-info'

interface AppTab {
  name: string
  id: string
  showStep?: boolean
}

const ApplicationTabs: AppTab[] = [
  { name: 'Researcher Information', id: RESEARCHER_INFO_TAB_ID },
  { name: 'Data Access Request', id: DATA_ACCESS_REQUEST_TAB_ID },
  { name: 'Research Purpose Statement', id: RESEARCH_PURPOSE_STATEMENT_TAB_ID },
]

// This component's form state is a superset of CombinedDataAccessRequest: `researcher` is a
// display-name string used for validation/piName-fallback (separate from the `researcher`
// DuosUser state), and `profileName`/`pubmedId`/`scientificUrl` are legacy fields that are no
// longer read anywhere but are still submitted with the DAR, so they're preserved here.
type DarFormData = Omit<Partial<CombinedDataAccessRequest>, 'ontologies'> & {
  ontologies?: OntologyOption[]
  researcher?: string
  institution?: string
  profileName?: string
  pubmedId?: string
  scientificUrl?: string
}

const fetchAllDatasets = async (dsIds: number[]): Promise<Dataset[]> => {
  const filteredDatasetIds = dsIds.filter(id => !isNil(id) && Number.isInteger(id) && id > 0)
  if (isEmpty(filteredDatasetIds)) {
    return []
  }

  // filter just for safety
  return DataSet.getDatasetsByIds(filteredDatasetIds)
}

const resolvePageTitle = (isProgressReportApplication: boolean, existingDarsReadOnlyMode?: boolean) => {
  if (isProgressReportApplication) return 'Progress Report'
  if (existingDarsReadOnlyMode) return 'DAR Application Review'
  return 'DAR Application'
}

type ApplicationPageHeadingProps = Pick<DarFormData, 'darCode' | 'projectTitle'> & {
  readOnly?: boolean
}

const ApplicationPageHeading = ({ readOnly, darCode, projectTitle }: ApplicationPageHeadingProps) => (
  <div className={darCode === null ? 'col-lg-12 col-md-12 col-sm-12 ' : 'col-lg-12 col-md-12 col-sm-9 '}>
    <PageHeading
      id="dar-application-heading"
      title={(readOnly ? darCode : 'Data Access Request Application') ?? ''}
      description={readOnly ? projectTitle : 'Please complete the fields below to request access to data.'}
    />
  </div>
)

interface ApplicationTabsInput {
  readOnly?: boolean
  isProgressReportApplication: boolean
  dars: DataAccessRequestModel[]
  darCode?: string | null
  embedded?: boolean
}

/** Editing shows the four form steps; review shows one tab per progress report instead. */
const buildApplicationTabs = ({ readOnly, isProgressReportApplication, dars, darCode, embedded }: ApplicationTabsInput): AppTab[] => {
  if (!readOnly) {
    return [...ApplicationTabs, { name: 'Data Access Agreements (DAA)', id: DATA_ACCESS_AGREEMENTS_TAB_ID }]
  }
  // A progress report being drafted has no DAR of its own yet, so it needs a tab adding for it.
  const draftTab = isProgressReportApplication
    ? [{ name: `Progress Report ${nextProgressReportNumber(dars)}`, id: PROGRESS_REPORT_APPLICATION_TAB_ID, showStep: false }]
    : []
  const reportTabs = dars.map((dar, index) => {
    // Ids follow position so each tab stays unique; the label comes from the shared numbering
    const position = dars.length - index - 1
    const itemLabel = index === dars.length - 1 ? darCode : requestTypeLabel(dar, dars)
    return { name: itemLabel ?? '', id: `${PROGRESS_REPORT_TAB_ID_PREFIX}${position}`, showStep: false }
  })
  // The voting page has its own Voting History tab; only the standalone pages need this one.
  const votingTab = embedded ? [] : [{ name: 'Voting History', id: VOTING_HISTORY_TAB_ID, showStep: false }]
  return [...draftTab, ...reportTabs, ...votingTab]
}

/** The header the voting history reads, with the placeholders it expects for a DAR still in draft. */
const toVotingHistoryDar = (formData: DarFormData, votes: ReturnType<typeof buildVoteRecords>) => ({
  referenceId: formData.darCode || '',
  piName: formData.piName || '',
  institution: formData.institution || '',
  status: getDarStatus(votes),
})

const stepTabsLayout = (embedded?: boolean) => embedded
  ? { orientation: 'horizontal' as const, sx: stepTabsSx, formClassName: 'forms-v2 forms-v2--flush' }
  : { orientation: 'vertical' as const, sx: undefined, formClassName: 'forms-v2' }

const eRACommonsDestinationFor = (dataRequestId?: string) =>
  isNil(dataRequestId) ? 'dar_application' : `dar_application/${dataRequestId}`

const stepContainerClassNameFor = (readOnly?: boolean) =>
  readOnly ? 'accordion-step-container' : 'step-container'

const pageContainerProps = (readOnly?: boolean) => readOnly
  ? { className: 'application-information-page', style: { padding: '2% 3%', backgroundColor: 'white' } }
  : { className: 'container', style: { padding: '0 0 2%' } }

interface PreviousProgressReportsProps {
  dars: DataAccessRequestModel[]
  datasets: Dataset[]
  researcher: DuosUser
  countriesOfOperation: string[]
  panelProps: (id: string) => Record<string, string | undefined>
}

/** The earlier progress reports in a collection; the newest is rendered by the current-DAR section. */
const PreviousProgressReports = ({ dars, datasets, researcher, countriesOfOperation, panelProps }: PreviousProgressReportsProps) => (
  <div className="dar-summary">
    <h3>Previous Updates</h3>
    {dars.slice(0, -1).map((dar, index) => {
      const sectionId = `${PROGRESS_REPORT_TAB_ID_PREFIX}${dars.length - index - 1}`
      return (
        <div key={dar.referenceId} id={sectionId} {...panelProps(sectionId)}>
          <ConditionalAccordion
            condition={true}
            title={requestTypeLabel(dar, dars)}
            defaultExpanded={index === 0}
          >
            <ProgressReportApplication
              readOnlyMode={true}
              datasets={datasets}
              dar={merge({}, dar?.data, dar) as CombinedDataAccessRequest}
              researcher={researcher}
              countriesOfOperation={countriesOfOperation}
            />
          </ConditionalAccordion>
        </div>
      )
    })}
  </div>
)

export interface DataAccessRequestApplicationProps {
  draftDar: boolean
  isProgressReportApplication: boolean
  existingDarsReadOnlyMode?: boolean
  // Set only by DarCollectionReview's Full DAR tab, whose own header already carries the
  // DAR code and project title. The read-only routes render this page standalone.
  embedded?: boolean
  collection?: DarCollection | Record<string, never>
}

const DataAccessRequestApplication = (props: Readonly<DataAccessRequestApplicationProps>) => {
  const params = useParams()
  const { collectionId, dataRequestId } = params
  const navigate = useNavigate()
  const [formData, setFormData] = useState<DarFormData>({
    datasetIds: [],
    daaIds: [],
    darCode: undefined,
    labCollaborators: [],
    internalCollaborators: [],
    externalCollaborators: [],
    checkNihDataOnly: false,
    rus: '',
    nonTechRus: '',
    oneGender: undefined,
    methods: undefined,
    aiLlmUse: undefined,
    controls: undefined,
    population: undefined,
    hmb: undefined,
    poa: undefined,
    diseases: undefined,
    ontologies: [],
    other: undefined,
    otherText: '',
    forProfit: undefined,
    gender: '',
    pediatric: undefined,
    illegalBehavior: undefined,
    addiction: undefined,
    sexualDiseases: undefined,
    stigmatizedDiseases: undefined,
    vulnerablePopulation: undefined,
    populationMigration: undefined,
    psychiatricTraits: undefined,
    notHealth: undefined,
    researcher: '',
    piName: '',
    piEmail: '',
    piCountryOfOperation: Countries.DEFAULT_COUNTRY,
    projectTitle: '',
    profileName: '',
    pubmedId: '',
    scientificUrl: '',
    signingOfficial: '',
    signingOfficialEmail: '',
    itDirector: '',
    itDirectorEmail: '',
    anvilUse: undefined,
    localUse: undefined,
    cloudUse: undefined,
    cloudProvider: '',
    cloudProviderType: '',
    cloudProviderDescription: '',
    gsoAcknowledgement: false,
    pubAcknowledgement: false,
    dsAcknowledgement: false,
    irbDocumentLocation: '',
    irbDocumentName: '',
    irbProtocolExpiration: '',
    collaborationLetterLocation: '',
    collaborationLetterName: '',
  })

  const { existingDarsReadOnlyMode, embedded, draftDar, isProgressReportApplication, collection } = props

  usePageTitle(resolvePageTitle(isProgressReportApplication, existingDarsReadOnlyMode))

  const [formValidation, setFormValidation] = useState<DARFormValidationResult>({
    researcherInfoErrors: {},
    darErrors: {},
    rusErrors: {},
    nihValid: true,
  })

  const [nihValid, setNihValid] = useState(true)
  const [showNihValidationError, setShowNihValidationError] = useState(false)

  const [disableOkBtn, setDisableOkBtn] = useState(false)

  const [labCollaboratorsCompleted, setLabCollaboratorsCompleted] = useState(true)
  const [internalCollaboratorsCompleted, setInternalCollaboratorsCompleted] = useState(true)
  const [externalCollaboratorsCompleted, setExternalCollaboratorsCompleted] = useState(true)

  const [showDialogSave, setShowDialogSave] = useState(false)
  const [showDialogSubmit, setShowDialogSubmit] = useState(false)

  const [tab, setTab] = useState<string | undefined>(undefined)
  const [notificationData, setNotificationData] = useState<Banner | null | undefined>(undefined)
  const afterPointerRelease = useAfterPointerRelease()
  const clearBanner = useCallback(() => setNotificationData(null), [])

  const [researcher, setResearcher] = useState<DuosUser | Record<string, never>>({})
  const [allSigningOfficials, setAllSigningOfficials] = useState<SimplifiedDuosUser[]>([])

  const [uploadedIrbDocument, setUploadedIrbDocument] = useState<File | null>(null)
  const [uploadedCollaborationLetter, setUploadedCollaborationLetter] = useState<File | null>(null)

  const [isLoading, setIsLoading] = useState(true)
  const [isAttested, setIsAttested] = useState(false)

  const [showAddendum, setShowAddendum] = useState(false)

  const [countriesOfOperation, setCountriesOfOperation] = useState<string[]>([])

  // helper function to coordinate local state changes as well as updates to form data on the parent
  const formFieldChange = useCallback(({ key, value }: { key: string, value: unknown }) => {
    setFormData(
      (formData) => {
        return {
          ...formData,
          [key]: value,
        } as DarFormData
      },
    )
  }, [])

  const formValidationChange = useCallback((section: keyof DARFormValidationResult, { key, validation }: { key: string | Array<string | number>, validation: ValidationError }) => {
    setFormValidation((formValidation) => {
      const newFormValidation = cloneDeep(formValidation)
      if (isArray(key)) {
        set(newFormValidation, [section, ...key].map(String), validation)
      }
      else {
        set(newFormValidation, [section, key], validation)
      }
      return newFormValidation
    })
  }, [])

  const batchFormFieldChange = useCallback((updates: Record<string, unknown>) => {
    setFormData((formData) => {
      return {
        ...formData,
        ...updates,
      } as DarFormData
    })
  }, [])

  const onDaaIdsChange = useCallback((ids: number[]) => {
    const normalizedIds = normalizeDaaIds(ids)
    setFormData((prevFormData) => {
      if (isEqual(prevFormData.daaIds, normalizedIds)) {
        return prevFormData
      }
      return {
        ...prevFormData,
        daaIds: normalizedIds,
      }
    })
  }, [])

  const updateCollaborationLetter = (letter: File | undefined) => {
    batchFormFieldChange({
      collaborationLetterName: '',
      collaborationLetterLocation: '',
    })
    setUploadedCollaborationLetter(letter ?? null)
  }

  const updateIrbDocument = (document: File | undefined, expiration: string) => {
    batchFormFieldChange({
      irbDocumentName: '',
      irbDocumentLocation: '',
      irbProtocolExpiration: expiration,
    })
    setUploadedIrbDocument(document ?? null)
  }

  // Initialize cache with collection if available
  const initialCollectionCache: Record<number, DarCollection> = collection && 'darCollectionId' in collection && collection.darCollectionId
    ? { [collection.darCollectionId]: collection as DarCollection }
    : {}

  const { fetchWithCache: fetchCollectionWithCache } = useAsyncCacheFetch<number, DarCollection>(initialCollectionCache)
  const { fetchWithCache: fetchDarWithCache } = useAsyncCacheFetch<string, DataAccessRequestModel>({})

  const getDarCollection = useCallback(
    (id: string) => fetchCollectionWithCache(Number(id), Collections.getCollectionById),
    [fetchCollectionWithCache],
  )
  const getPartialDarRequest = useCallback(
    (darId: string) => fetchDarWithCache(darId, DAR.getPartialDarRequest),
    [fetchDarWithCache],
  )

  const [reverseOrderedDARs, setReverseOrderedDARs] = useState<DataAccessRequestModel[]>([])
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [selectedDatasets, setSelectedDatasets] = useState<Dataset[]>([])
  const [dataUseTranslations, setDataUseTranslations] = useState<(TranslationEntry | undefined)[][]>([])

  // Guards the fire-and-forget promises below against resolving after unmount - without
  // it, a late resolution (e.g. in a test that unmounts before the mock promise settles)
  // can trip React's "document is not defined anymore" invariant during effect cleanup.
  const isMountedRef = useRef(true)
  useEffect(() => {
    return () => {
      isMountedRef.current = false
    }
  }, [])

  React.useEffect(() => {
    fetchAllDatasets(formData.datasetIds ?? []).then((datasets) => {
      if (!isMountedRef.current) return
      setDatasets(datasets)
      setSelectedDatasets(datasets)
    })
  }, [formData.datasetIds])

  useEffect(() => {
    translateDataUseRestrictionsFromDataUseArray(datasets.map(ds => ds.dataUse)).then((translations) => {
      if (!isMountedRef.current) return
      setDataUseTranslations(translations)
    })
  }, [datasets])

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (existingDarsReadOnlyMode && collectionId) {
          const { createUser } = await getDarCollection(collectionId)
          if (!isMountedRef.current) return
          setResearcher(createUser ?? {})
        }
        else {
          const response = await User.getMe()
          const signingOfficials = await User.getSOsForCurrentUser()
          if (!isMountedRef.current) return
          setResearcher(response)
          setAllSigningOfficials(signingOfficials)
        }
      }
      catch {
        if (!isMountedRef.current) return
        setShowDialogSave(false)
        Notifications.showError({ text: 'Error displaying user information. Please try again in a few moments.' })
      }
    }
    void fetchData()
  }, [existingDarsReadOnlyMode, collectionId, getDarCollection])

  const resolveInitialFormData = useCallback(async (): Promise<DarFormData> => {
    if (!isNil(collectionId)) {
      // Review existing DAR application - retrieves all datasets in the collection
      // Besides the datasets, DARs split off from the collection should have the same formData
      const { dars, datasets } = await getDarCollection(collectionId)

      // Add elections to DAR data passed into form, to enable showing approved datasets
      const darEntries = dars ? Object.values(dars) : []
      darEntries.forEach((dar) => {
        dar.data.elections = dar.elections
        dar.data.datasetIds = dar.datasetIds
      })
      // TS thinks that collection.dars is an object, but it is a map
      const darMap = new Map(Object.entries(dars || {}))
      const newReverseOrderedDARs = [...darMap.values()].sort((a, b) => b.id - a.id)
      setReverseOrderedDARs(newReverseOrderedDARs)
      // form data = the "root" DAR's data
      const darId = darEntries.length > 0 ? darEntries.toSorted((a, b) => a.id - b.id)[0].referenceId : undefined
      const nextFormData: DarFormData = darId ? await getPartialDarRequest(darId) : {}

      // This is a collection, so we need to get the datasets and datasetIds from the collection
      nextFormData.datasetIds = map(datasets, ds => get(ds, 'datasetId'))
      return nextFormData
    }

    if (isNil(dataRequestId)) {
      // Lastly, try to get the form data from local storage and clear out whatever was there previously
      const storedFormData = Storage.getData<DarFormData>('dar_application')
      Storage.removeData('dar_application')
      return storedFormData ?? {}
    }

    // Handle the case where we have an existing DAR id
    // Same endpoint works for any dataRequestId, not just partials.
    return getPartialDarRequest(dataRequestId)
  }, [collectionId, dataRequestId, getDarCollection, getPartialDarRequest])

  const init = useCallback(async () => {
    const nextFormData = await resolveInitialFormData()
    if (!isMountedRef.current) return

    const isResearcherEmpty = isNil(researcher) || isEmpty(researcher)
    const researcherEmail = isResearcherEmpty ? '' : (researcher as DuosUser).email
    nextFormData.researcher = isResearcherEmpty ? '' : (researcher as DuosUser).displayName
    nextFormData.piName = existingDarsReadOnlyMode ? nextFormData.piName : nextFormData.researcher
    nextFormData.piEmail = existingDarsReadOnlyMode ? nextFormData.piEmail : researcherEmail
    nextFormData.institution = isResearcherEmpty || isNil((researcher as DuosUser).institution) ? '' : (researcher as DuosUser).institution?.name
    nextFormData.userId = (researcher as DuosUser).userId

    batchFormFieldChange(nextFormData)
    setIsLoading(false)
  }, [researcher, existingDarsReadOnlyMode, resolveInitialFormData, batchFormFieldChange])

  const baseApplicationTabs = useMemo<AppTab[]>(
    () => buildApplicationTabs({
      readOnly: existingDarsReadOnlyMode,
      isProgressReportApplication,
      dars: reverseOrderedDARs,
      darCode: formData.darCode,
      embedded,
    }),
    [formData.darCode, isProgressReportApplication, existingDarsReadOnlyMode, embedded, reverseOrderedDARs],
  )

  const applicationTabs = useMemo<AppTab[]>(
    () => showAddendum
      ? [...baseApplicationTabs, { name: 'Addendum', id: ADDENDUM_TAB_ID, showStep: false }]
      : baseApplicationTabs,
    [baseApplicationTabs, showAddendum],
  )

  React.useEffect(() => {
    // oxlint-disable-next-line react/react-compiler
    init()
    NotificationService.getBannerObjectById('eRACommonsOutage').then((notificationData) => {
      if (!isMountedRef.current) return
      afterPointerRelease(() => setNotificationData(visibleBanner(notificationData)))
    })
    Countries.getCountries().then((isoCountriesData: string[]) => {
      if (!isMountedRef.current) return
      setCountriesOfOperation(isoCountriesData)
    })
  }, [init, afterPointerRelease])

  // Can't do uploads in parallel since endpoints are post and they both alter attributes in JSON column
  // If done in parallel, updated attribute of one document will be overwritten by the outdated value on the other
  const saveDARDocuments = async (uploadedIrbDocument: File | null, uploadedCollaborationLetter: File | null, referenceId: string): Promise<DataAccessRequestModel> => {
    const irbUpdate = await DAR.uploadDARDocument(uploadedIrbDocument, referenceId, 'irbDocument')
    const collaborationUpdate = await DAR.uploadDARDocument(uploadedCollaborationLetter, referenceId, 'collaborationDocument')
    return assign(irbUpdate.data ?? {}, collaborationUpdate.data ?? {}) as DataAccessRequestModel
  }

  const updateDraftResponse = async (formattedFormData: Record<string, unknown>, referenceId: string | undefined) => {
    let darPartialResponse
    if (!isNil(referenceId) && !isEmpty(referenceId)) {
      darPartialResponse = await DAR.updateDarDraft(formattedFormData, referenceId)
    }
    else {
      darPartialResponse = await DAR.postDarDraft(formattedFormData)
    }
    return darPartialResponse
  }

  const getErrorTabId = (validation: DARFormValidationResult, isResearcherInfoValid: boolean): string => {
    if (!isEmpty(validation.researcherInfoErrors) || !isResearcherInfoValid) {
      return RESEARCHER_INFO_TAB_ID
    }
    if (!isEmpty(validation.darErrors)) {
      return DATA_ACCESS_REQUEST_TAB_ID
    }
    // Only reached once the other sections are clean, so the RUS is what failed.
    return RESEARCH_PURPOSE_STATEMENT_TAB_ID
  }

  const addDucAddendumTab = () => {
    setShowAddendum(true)
  }

  const removeAddendumTab = () => {
    setShowAddendum(false)
    // The tab strip selects by index, so leaving the departing tab selected leaves it with none.
    setTab(DATA_ACCESS_AGREEMENTS_TAB_ID)
  }

  const attemptSubmit = async (): Promise<boolean> => {
    const validation = validateDARFormData({
      formData,
      datasets: selectedDatasets,
      dataUseTranslations,
      irbDocument: uploadedIrbDocument,
      collaborationLetter: uploadedCollaborationLetter,
      researcher: researcher as DuosUser,
      labCollaboratorsCompleted,
      internalCollaboratorsCompleted,
      externalCollaboratorsCompleted,
    })
    setFormValidation(validation)

    const hasLibraryCard = !isNil((researcher as DuosUser).libraryCard)

    const isInvalidForm = validationFailed(validation) || !nihValid || !hasLibraryCard
    setShowNihValidationError(!nihValid)

    if (isInvalidForm) {
      setTab(getErrorTabId(validation, nihValid && hasLibraryCard))
    }
    else {
      // noinspection ES6MissingAwait
      Metrics.captureEvent(eventList.dar, { action: 'attest' })
      setIsAttested(true)
      setTab(ADDENDUM_TAB_ID)
      addDucAddendumTab()
    }

    return !isInvalidForm
  }

  const doSubmit = () => {
    attemptSubmit().then((isValid) => {
      if (isValid) {
        setShowDialogSubmit(true)
      }
    })
  }

  const submitDARFormData = async () => {
    const userId = Storage.getCurrentUser().userId
    const formattedFormData: Record<string, unknown> = cloneDeep(formData)

    for (const key in formattedFormData) {
      const value = formattedFormData[key]
      if (isString(value) && value.trim().length === 0) {
        formattedFormData[key] = undefined
      }
    }
    formattedFormData.userId = userId
    formattedFormData.daaIds = normalizeDaaIds(formData.daaIds)

    try {
      const referenceId = formData.referenceId
      let darPartialResponse = await updateDraftResponse(formattedFormData, referenceId)
      const updatedReferenceId = darPartialResponse.referenceId

      if (!isNil(uploadedIrbDocument) || !isNil(uploadedCollaborationLetter)) {
        darPartialResponse = await saveDARDocuments(uploadedIrbDocument, uploadedCollaborationLetter, updatedReferenceId)
      }
      const updatedFormData = assign(formattedFormData, darPartialResponse)
      await DAR.postDar(updatedFormData)
      setShowDialogSubmit(false)
      await Navigation.console(Storage.getCurrentUser(), navigate)
    }
    catch (error) {
      setShowDialogSubmit(false)

      const responseError = error as { response?: { status?: number, data?: { code?: string, message?: string } } }

      // Make DAR editable if we get a 400 (Bad Request) or a 413 (a document over the upload limit).
      // The addendum tab goes with the attestation, as it does on cancel - otherwise it lingers
      // pointing at nothing.
      if (responseError.response?.status === 400 || responseError.response?.status === 413) {
        setIsAttested(false)
        removeAddendumTab()
      }

      if (responseError.response?.data?.code && responseError.response.data.message) {
        Notifications.showError(
          {
            text: <ReactMarkdown>{responseError.response.data.message}</ReactMarkdown>,
            timeout: 6000,
          },
        )
      }
      else if (responseError.response?.status === 413) {
        // A proxy's 413 has no message of Consent's; trying again would only send the same file.
        Notifications.showError(
          {
            text: 'A document is over the upload limit. Please upload a smaller file.',
            timeout: 6000,
          },
        )
      }
      else {
        Notifications.showError(
          {
            text: 'Error saving Data Access Request. Please try again in a few moments.',
            timeout: 6000,
          },
        )
      }
    }
  }

  const onSaveConfirmation = (selectedOk: boolean) => async () => {
    setDisableOkBtn(true)
    if (selectedOk) {
      await saveDarDraft()
      setDisableOkBtn(false)
    }
    else {
      setShowDialogSave(false)
      setDisableOkBtn(false)
    }
  }

  const onSubmitConfirmation = (selectedOk: boolean) => async () => {
    setDisableOkBtn(true)
    if (selectedOk) {
      await submitDARFormData()
      setDisableOkBtn(false)
    }
    else {
      setShowDialogSubmit(false)
      setDisableOkBtn(false)
    }
  }

  const saveDarDraft = async () => {
    const formattedFormData: Record<string, unknown> = cloneDeep(formData)
    // DAR datasetIds needs to be a list of ids
    formattedFormData.datasetIds = selectedDatasets.map(d => d.datasetId)
    formattedFormData.daaIds = normalizeDaaIds(formData.daaIds)

    // Make sure we navigate back to the current DAR after saving.
    try {
      const referenceId = formData.referenceId
      let darPartialResponse = await updateDraftResponse(formattedFormData, referenceId)
      setDatasets(await DataSet.getDatasetsByIds(formData.datasetIds ?? []))
      const updatedReferenceId = darPartialResponse.referenceId
      if (isNil(dataRequestId)) {
        navigate('/dar_application/' + updatedReferenceId, { replace: true })
      }
      // execute saveDARDocuments method only if documents are required for the DAR
      // value can be determined from activeDULQuestions, which is populated on Step 2 where document upload occurs
      if (!isNil(uploadedIrbDocument) || !isNil(uploadedCollaborationLetter)) {
        darPartialResponse = await saveDARDocuments(uploadedIrbDocument, uploadedCollaborationLetter, updatedReferenceId)
      }
      batchFormFieldChange({ ...darPartialResponse })
      setShowDialogSave(false)
      setDisableOkBtn(false)
    }
    catch (error) {
      setShowDialogSave(false)
      setDisableOkBtn(false)
      const responseError = error as { response?: { data?: { code?: string, message?: string } } }
      if (responseError.response?.data?.code && responseError.response.data.message) {
        Notifications.showError({
          text: <ReactMarkdown>{responseError.response.data.message}</ReactMarkdown>,
          severity: 'error',
          timeout: 6000,
        })
      }
      else {
        Notifications.showError({
          text: 'Error saving Data Access Request. Please try again in a few moments.',
          severity: 'error',
        })
      }
    }
  }

  const votes = useMemo(
    () => embedded ? [] : buildVoteRecords(reverseOrderedDARs, datasets),
    [embedded, reverseOrderedDARs, datasets],
  )

  const dar = toVotingHistoryDar(formData, votes)

  // Which sections render is mode-dependent, so a section only claims panel semantics when
  // the step tabs actually offer the tab that labels it.
  const panelProps = (id: string) => applicationTabs.some(tab => tab.id === id)
    ? { 'role': 'tabpanel', 'aria-labelledby': tabElementId(id) }
    : {}

  const back = () => {
    navigate(-1)
  }

  const eRACommonsDestination = eRACommonsDestinationFor(dataRequestId)
  const stepContainerClassName = stepContainerClassNameFor(existingDarsReadOnlyMode)
  const tabsLayout = stepTabsLayout(embedded)
  // Attesting freezes the form the same way review mode does.
  const fieldsAreReadOnly = existingDarsReadOnlyMode || isAttested

  if (isLoading) {
    return (
      <SpinnerComponent
        loadingImage={loadingImage}
      />
    )
  }

  return (
    <div>
      <div {...pageContainerProps(existingDarsReadOnlyMode)}>
        <div className="col-lg-12 col-md-12 col-sm-12 col-xs-12">
          <div className="row no-margin">
            <DismissibleBanner banner={notificationData} onDismissed={clearBanner} />
            {!embedded && (
              <ApplicationPageHeading
                readOnly={existingDarsReadOnlyMode}
                darCode={formData.darCode}
                projectTitle={formData.projectTitle}
              />
            )}
            {formData.darCode !== null
              && !existingDarsReadOnlyMode
              && (
                <div className="col-lg-2 col-md-3 col-sm-3 col-xs-12 no-padding">
                  <button id="btn_back" type="button" onClick={back} className="btn-primary btn-back">
                    <ChevronLeftIcon sx={inlineIconSx} />
                    {' '}
                    Back
                  </button>
                </div>
              )}
          </div>
        </div>

        <div style={{ clear: 'both' }} />
        <form name="form" noValidate={true} className={tabsLayout.formClassName}>
          <ScrollableTabs
            applicationTabs={applicationTabs}
            formSelectedTabId={tab}
            onTabChange={setTab}
            orientation={tabsLayout.orientation}
            sx={tabsLayout.sx}
          />

          <div id="form-views">
            <AsyncConfirmationDialog
              title="Save changes?"
              disableOkBtn={disableOkBtn}
              disableNoBtn={disableOkBtn}
              showModal={showDialogSave}
              action={{ label: 'Yes', handler: onSaveConfirmation }}
            >
              <div className="dialog-description">
                Are you sure you want to save this Data Access Request? Previous changes will be overwritten.
              </div>
            </AsyncConfirmationDialog>
            <AsyncConfirmationDialog
              title="Submit Data Access Request?"
              disableOkBtn={disableOkBtn}
              disableNoBtn={disableOkBtn}
              showModal={showDialogSubmit}
              action={{ label: 'Yes', handler: onSubmitConfirmation }}
            >
              <div className="dialog-description">
                Are you sure you want to submit this Data Access Request? This cannot be undone.
              </div>
            </AsyncConfirmationDialog>

            {isProgressReportApplication && (
              <div id={PROGRESS_REPORT_APPLICATION_TAB_ID} {...panelProps(PROGRESS_REPORT_APPLICATION_TAB_ID)} className="dar-steps">
                <ConditionalAccordion
                  condition={false}
                  title={`Progress Report ${nextProgressReportNumber(reverseOrderedDARs)}`}
                >
                  <ProgressReportApplication
                    readOnlyMode={false}
                    datasets={datasets}
                    dar={merge({}, reverseOrderedDARs[0]?.data, reverseOrderedDARs[0]) as CombinedDataAccessRequest}
                    researcher={researcher as DuosUser}
                    countriesOfOperation={countriesOfOperation}
                  />
                </ConditionalAccordion>
              </div>
            )}
            {existingDarsReadOnlyMode && reverseOrderedDARs.length > 1 && (
              <PreviousProgressReports
                dars={reverseOrderedDARs}
                datasets={datasets}
                researcher={researcher as DuosUser}
                countriesOfOperation={countriesOfOperation}
                panelProps={panelProps}
              />
            )}
            <div id={CURRENT_DAR_TAB_ID} {...panelProps(CURRENT_DAR_TAB_ID)} className={existingDarsReadOnlyMode ? 'dar-summary' : 'dar-steps'}>
              {existingDarsReadOnlyMode && (
                <h3>
                  {formData.darCode}
                  {' '}
                  Summary
                </h3>
              )}
              <div id={RESEARCHER_INFO_TAB_ID} {...panelProps(RESEARCHER_INFO_TAB_ID)} className={stepContainerClassName}>
                <ConditionalAccordion
                  condition={!!existingDarsReadOnlyMode}
                  title="Step 1: Researcher Information"
                  defaultExpanded={reverseOrderedDARs.length === 1}
                >
                  <ResearcherInfo
                    readOnlyMode={fieldsAreReadOnly}
                    includeInstructions={!existingDarsReadOnlyMode}
                    darCode={formData.darCode}
                    formData={formData}
                    validation={formValidation.researcherInfoErrors}
                    formValidationChange={val => formValidationChange('researcherInfoErrors', val)}
                    eRACommonsDestination={eRACommonsDestination}
                    formFieldChange={formFieldChange}
                    onNihStatusUpdate={setNihValid}
                    showNihValidationError={showNihValidationError}
                    researcher={researcher as DuosUser}
                    allSigningOfficials={allSigningOfficials}
                    setLabCollaboratorsCompleted={setLabCollaboratorsCompleted}
                    setInternalCollaboratorsCompleted={setInternalCollaboratorsCompleted}
                    setExternalCollaboratorsCompleted={setExternalCollaboratorsCompleted}
                    countriesOfOperation={countriesOfOperation}
                    eraCommonsId={reverseOrderedDARs.at(-1)?.eraCommonsId}
                  />
                </ConditionalAccordion>
              </div>

              <div id={DATA_ACCESS_REQUEST_TAB_ID} {...panelProps(DATA_ACCESS_REQUEST_TAB_ID)} className={stepContainerClassName}>
                <ConditionalAccordion
                  condition={!!existingDarsReadOnlyMode}
                  title="Step 2: Data Access Request"
                >
                  <DataAccessRequest
                    formData={formData}
                    readOnlyMode={fieldsAreReadOnly}
                    includeInstructions={!existingDarsReadOnlyMode}
                    datasets={datasets}
                    validation={formValidation.darErrors}
                    formValidationChange={(val: { key: string, validation: ValidationError }) => formValidationChange('darErrors', val)}
                    dataUseTranslations={dataUseTranslations}
                    formFieldChange={formFieldChange}
                    batchFormFieldChange={batchFormFieldChange}
                    uploadedCollaborationLetter={uploadedCollaborationLetter}
                    updateCollaborationLetter={updateCollaborationLetter}
                    uploadedIrbDocument={uploadedIrbDocument}
                    updateUploadedIrbDocument={updateIrbDocument}
                    setSelectedDatasets={setSelectedDatasets}
                    referenceId={formData.referenceId}
                  />
                </ConditionalAccordion>
              </div>

              <div id={RESEARCH_PURPOSE_STATEMENT_TAB_ID} {...panelProps(RESEARCH_PURPOSE_STATEMENT_TAB_ID)} className={stepContainerClassName}>
                <ConditionalAccordion
                  condition={!!existingDarsReadOnlyMode}
                  title="Step 3: Research Purpose Statement"
                >
                  <ResearchPurposeStatement
                    darCode={formData.darCode}
                    readOnlyMode={fieldsAreReadOnly}
                    validation={formValidation.rusErrors}
                    formValidationChange={(val: { key: string, validation: ValidationError }) => formValidationChange('rusErrors', val)}
                    formFieldChange={formFieldChange}
                    formData={formData}
                  />
                </ConditionalAccordion>
              </div>

              {existingDarsReadOnlyMode
                ? <div />
                : (
                    <div id={DATA_ACCESS_AGREEMENTS_TAB_ID} {...panelProps(DATA_ACCESS_AGREEMENTS_TAB_ID)} className="step-container">
                      <DataAccessAgreements
                        datasets={selectedDatasets}
                        onDaaIdsChange={onDaaIdsChange}
                        researcherDaaIds={(researcher as DuosUser).libraryCard?.daaIds}
                        isDraft={draftDar}
                        cancelAttest={() => {
                          setIsAttested(false)
                          removeAddendumTab()
                        }}
                        isAttested={isAttested}
                        attest={() => {
                          void attemptSubmit()
                        }}
                        save={() => setShowDialogSave(true)}
                      />
                    </div>
                  )}

              {isAttested
                && (
                  <div id={ADDENDUM_TAB_ID} {...panelProps(ADDENDUM_TAB_ID)} className="step-container">
                    <DucAddendum
                      doSubmit={doSubmit}
                      save={() => setShowDialogSave(true)}
                      isLoading={isLoading}
                      datasets={selectedDatasets}
                    />
                  </div>
                )}

              {!isEmpty(votes)
                && (
                  <div id={VOTING_HISTORY_TAB_ID} {...panelProps(VOTING_HISTORY_TAB_ID)} className={stepContainerClassName}>
                    <VotingHistoryOverview dar={dar} votes={votes} />
                  </div>
                )}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default DataAccessRequestApplication
