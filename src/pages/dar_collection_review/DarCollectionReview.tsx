import React, { useCallback, useEffect, useRef, useState } from 'react'
import { User } from 'src/libs/ajax/User'
import TabControl from 'src/components/TabControl'
import ReviewHeader from './ReviewHeader'
import { reviewTabsSx, tabContainerColor } from './reviewTabStyles'
import { compact, get, isEmpty, map, toLower, uniq } from 'src/utils/NodashUtil'
import { updateFinalVote } from 'src/utils/DarCollectionUtils'
import { binCollectionToBuckets, Bucket } from 'src/utils/BucketUtils'
import { Navigation, Notifications } from 'src/libs/utils'
import { Storage } from 'src/libs/storage'
import MultiDatasetVotingTab from './MultiDatasetVotingTab'
import { Collections } from 'src/libs/ajax/Collections'
import DataAccessRequestApplication from '../dar_application/DataAccessRequestApplication'
import VotingHistory from './VotingHistory'
import ManualReviewWarningBanner from 'src/components/ManualReviewWarningBanner'
import { APPROVED_VOTETYPES, ElectionStatus, ElectionType, userHasOpenDataAccessElection } from 'src/utils/DarUtils'
import { extractError } from 'src/utils/ErrorUtils.js'
import Alert from '@mui/material/Alert'
import { useNavigate, useParams } from 'react-router'
import { usePageTitle } from 'src/hooks/usePageTitle'
import { DarCollection, DuosUser, DataAccessRequestData } from 'src/types/model'

interface DarCollectionReviewProps {
  adminPage?: boolean
  readOnly?: boolean
}

const tabsForUser = (user: DuosUser, buckets: Bucket[], adminPage = false): Record<string, string> => {
  if (adminPage) {
    return {
      fullDAR: 'Full DAR',
      chairVote: 'Chair Vote',
      votingHistory: 'Voting History',
    }
  }
  const allVoteRecords = buckets.flatMap(b => b.votes)
  const myMemberVotes = allVoteRecords
    .map(vr => vr['dataAccess'])
    .flatMap(vg => vg.memberVotes)
    .filter(v => v.userId === user.userId)
  const myChairVotes = allVoteRecords
    .map(vr => vr['dataAccess'])
    .flatMap(vg => vg.chairpersonVotes)
    .filter(v => v.userId === user.userId)
  // The Vote tab, when present, is always the left-most tab.
  const updatedTabs: Record<string, string> = {}
  if (!isEmpty(myMemberVotes)) {
    updatedTabs.memberVote = 'Vote'
  }
  updatedTabs.fullDAR = 'Full DAR'
  // Only show a standalone Chair Vote tab when the user has no member votes;
  // when both exist, chair voting is folded into the Member Vote tab.
  if (!isEmpty(myChairVotes) && isEmpty(myMemberVotes)) {
    updatedTabs.chairVote = 'Chair Vote'
  }
  if (userIsDacUser(user)) {
    updatedTabs.votingHistory = 'Voting History'
  }
  return updatedTabs
}

const getApprovedDatasetsFromLatestDar = (darCollection: DarCollection, dacIds: number[]): string[] => {
  const getMostRecentSubmittedDar = (darCollection: DarCollection) => {
    const dars = Object.values(darCollection.dars || {})
    const submittedDars = dars.filter(d => !d.draft)
    if (submittedDars.length === 0) return submittedDars[0]
    return submittedDars.reduce((latest, current) =>
      new Date(current.submissionDate ?? 0) > new Date(latest.submissionDate ?? 0) ? current : latest, submittedDars[0])
  }

  const getClosedDataAccessElections = (mostRecentDar: ReturnType<typeof getMostRecentSubmittedDar>) => {
    if (!mostRecentDar) return []
    const elections = Object.values(mostRecentDar.elections || {})
    return elections.filter(
      e => e.electionType === ElectionType.DATA_ACCESS && e.status === ElectionStatus.CLOSED,
    )
  }

  const getApprovedDatasetIdFromElection = (election: ReturnType<typeof getClosedDataAccessElections>[number]) => {
    const electionVotes = Object.values(election.votes || {})
    const hasApprovedVote = electionVotes.some(
      vote => vote.vote === true && APPROVED_VOTETYPES.includes(vote.type ?? ''),
    )
    if (hasApprovedVote) {
      return election.datasetId
    }
    return null
  }

  const getApprovedDatasetNames = (darCollection: DarCollection, approvedDatasetIdsSet: Set<number>, dacIds: number[]): string[] => {
    return Array.from(approvedDatasetIdsSet)
      .filter((datasetId) => {
        if (dacIds.length === 0) return true // admin page
        const dataset = darCollection.datasets?.find(ds => ds.datasetId === datasetId)
        return dacIds.includes(dataset?.dacId ?? -1)
      })
      .map((datasetId) => {
        const dataset = darCollection.datasets?.find(ds => ds.datasetId === datasetId)
        return dataset?.name ?? ''
      })
  }

  const mostRecentDar = getMostRecentSubmittedDar(darCollection)
  const darElections = getClosedDataAccessElections(mostRecentDar)
  const approvedDatasetIdsSet = new Set<number>()

  darElections.forEach((darElection) => {
    const approvedDatasetId = getApprovedDatasetIdFromElection(darElection)
    if (approvedDatasetId) {
      approvedDatasetIdsSet.add(approvedDatasetId)
    }
  })

  return getApprovedDatasetNames(darCollection, approvedDatasetIdsSet, dacIds)
}

const userIsDacUser = (user: DuosUser): boolean => {
  return user.roles?.some(role => role.roleId === 2 || role.roleId === 1) ?? false
}

/** The first DAR data and the first reference ID in the collection. They can come from different DARs. */
const getDarDetails = (collection: DarCollection): { darInfo?: Partial<DataAccessRequestData>, referenceIdForDocuments?: string } => {
  const dars = Object.values(collection.dars)
  return {
    darInfo: dars.find(d => !isEmpty(d.data))?.data,
    referenceIdForDocuments: dars.find(d => !isEmpty(d.referenceId))?.referenceId,
  }
}

/** Each DAR gets its own page instance, so no state or late request carries over to another DAR. */
export default function DarCollectionReview({ adminPage = false, readOnly = false }: Readonly<DarCollectionReviewProps>) {
  const params = useParams()
  const collectionId = Number(params.collectionId)
  return <CollectionReview key={`${adminPage}-${collectionId}`} collectionId={collectionId} adminPage={adminPage} readOnly={readOnly} />
}

function CollectionReview({ collectionId, adminPage, readOnly }: Readonly<Required<DarCollectionReviewProps> & { collectionId: number }>) {
  usePageTitle('DAR Review')
  const navigate = useNavigate()
  const [collection, setCollection] = useState<DarCollection | Record<string, never>>({})
  const [collectionWithHistory, setCollectionWithHistory] = useState<DarCollection | Record<string, never>>({})
  const [darInfo, setDarInfo] = useState<Partial<DataAccessRequestData>>({})
  const [referenceIdForDocuments, setReferenceIdForDocuments] = useState<string | undefined>()
  const [approvedDatasets, setApprovedDatasets] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [subcomponentLoading, setSubcomponentLoading] = useState(true)
  const [tabs, setTabs] = useState<Record<string, string>>({
    fullDAR: 'Full DAR',
  })
  // The tab that the user opened. Until they open one, or while a failed load takes it away, the
  // page shows the left-most tab (Vote when the user has one).
  const [openedTab, setOpenedTab] = useState<string>()
  const tabLabels = Object.values(tabs)
  const selectedTab = openedTab !== undefined && tabLabels.includes(openedTab) ? openedTab : tabLabels[0]
  const [researcherProfile, setResearcherProfile] = useState<DuosUser | Record<string, never>>({})
  const [dataUseBuckets, setDataUseBuckets] = useState<Bucket[]>([])
  // Only the newest init may update the page, so a slow one cannot show older votes.
  const latestRequest = useRef(0)
  const mounted = useRef(false)
  const [dacIds, setDacIds] = useState<number[]>([])
  const [canVote, setCanVote] = useState<boolean | undefined>(undefined)

  const init = useCallback(async () => {
    // A vote that finishes after the user leaves still calls this.
    if (!mounted.current) return
    const user = Storage.getCurrentUser()
    const request = ++latestRequest.current
    const superseded = () => !mounted.current || request !== latestRequest.current
    try {
      const collection = await Collections.getCollectionById(collectionId)
      if (adminPage || userIsDacUser(user)) {
        const withHistory = await Collections.getCollectionByIdWithElectionHistory(collectionId)
        if (superseded()) return
        setCollectionWithHistory(withHistory)
      }

      const { darInfo, referenceIdForDocuments } = getDarDetails(collection)

      // If this is NOT an admin view, we need to filter buckets by the user's DACs
      const dacIds: number[] = adminPage ? [] : uniq(compact(map(user.roles, r => r.dacId)))

      // Parallelize async calls
      const [researcherProfile, processedBuckets] = await Promise.all([
        User.getById(collection.createUserId),
        binCollectionToBuckets(collection, dacIds),
      ])

      if (superseded()) return

      const approvedDatasetNames = getApprovedDatasetsFromLatestDar(collection || { dars: {} } as DarCollection, dacIds)

      setDataUseBuckets(processedBuckets)
      setCollection(collection)
      setDarInfo(darInfo ?? {})
      setResearcherProfile(researcherProfile)
      setApprovedDatasets(approvedDatasetNames)
      setTabs(tabsForUser(user, processedBuckets, adminPage))
      setDacIds(dacIds)
      setIsLoading(false)
      setSubcomponentLoading(false)
      setReferenceIdForDocuments(referenceIdForDocuments)
      setCanVote(userHasOpenDataAccessElection(collection, user.userId))
    }
    catch {
      if (superseded()) return
      Notifications.showError({
        text: 'Error initializing Data Access Request collection page. You have been redirected to your console',
      })
      await Navigation.console(user, navigate)
    }
  }, [adminPage, navigate, collectionId])

  // Votes are grouped into buckets (by DataUse), so applying a final vote will update all votes in the  bucket.
  // Define updateFinalVote as a callback function so that its function definition can be updated alongside dataUseBucket
  const updateFinalVoteFn = useCallback((key: string, votePayload: Record<string, unknown>, voteIds: number[]) => {
    return updateFinalVote({ key, votePayload, voteIds, dataUseBuckets, setDataUseBuckets })
  }, [dataUseBuckets])

  // Before the effect that loads the DAR, because init does nothing while this is false.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    try {
      // Intentionally setting loading state at effect start.
      // oxlint-disable-next-line react/react-compiler
      setIsLoading(true)
      setSubcomponentLoading(true)
      init()
    }
    catch (error) {
      const message = extractError(error)
      Notifications.showError({ text: 'Failed to initialize collection: ' + message })
    }
  }, [init])

  useEffect(() => {
    try {
      if (toLower(openedTab ?? '') === 'chair vote') {
        // Intentionally setting loading state when switching tabs.
        // oxlint-disable-next-line react/react-compiler
        setSubcomponentLoading(true)
        init()
      }
    }
    catch {
      Notifications.showError({
        text: 'Failed to initialize collection for chair tab',
      })
    }
  }, [openedTab, init])

  return (
    <div className="collection-review-page">
      <div className="review-page-header" style={{ padding: '0 clamp(0.8rem, 2.5vw, 2.2rem)' }}>
        {canVote === false && (
          <Alert severity="warning" data-cy="vote-read-only-warning" sx={{ my: 1 }}>
            This vote page is read-only. Click vote on the DAR table entry or look at the voting history tab for details.
          </Alert>
        )}
        <ReviewHeader
          darCode={get(collection, 'darCode') || '- -'}
          projectTitle={get(darInfo, 'projectTitle') || '- -'}
          userName={get(researcherProfile, 'displayName') || '- -'}
          institutionName={get(researcherProfile, 'institution.name') || '- -'}
          approvedDatasets={approvedDatasets}
          isLoading={isLoading}
          readOnly={readOnly || adminPage}
          email={get(researcherProfile, 'email')}
          researcherExternalProfiles={get(researcherProfile, 'userData.externalProfiles')}
          externalCollaborators={darInfo.externalCollaborators}
          internalCollaborators={darInfo.internalCollaborators}
          internalLabStaff={darInfo.labCollaborators}
          signingOfficialName={darInfo.signingOfficial}
          signingOfficialEmail={darInfo.signingOfficialEmail}
          researcherInstitutionId={get(researcherProfile, 'institutionId')}
          itDirectorEmail={darInfo.itDirector}
          anvilStorage={darInfo.anvilUse}
          localComputing={darInfo.localUse}
          cloudComputing={darInfo.cloudUse}
          cloudProvider={darInfo.cloudProvider}
          cloudProviderDescription={darInfo.cloudProviderDescription}
          referenceId={referenceIdForDocuments}
          collaborationLetterLocation={darInfo.collaborationLetterLocation}
          collaborationLetterName={darInfo.collaborationLetterName}
          darInfo={darInfo}
        />
        <ManualReviewWarningBanner darInfo={darInfo} />
      </div>
      <div className="review-page-body" style={{ marginTop: '1rem', padding: '1rem clamp(0.8rem, 2.5vw, 2.2rem) 0', backgroundColor: tabContainerColor }}>
        <TabControl
          labels={tabLabels}
          selectedTab={selectedTab}
          setSelectedTab={setOpenedTab}
          isLoading={isLoading}
          sx={reviewTabsSx}
          isDisabled={isLoading || subcomponentLoading}
        />
        {selectedTab === tabs.fullDAR && (
          <DataAccessRequestApplication
            existingDarsReadOnlyMode={true}
            embedded={true}
            draftDar={false}
            isProgressReportApplication={false}
            collection={collection}
          />
        )}
        {!adminPage && selectedTab === tabs.memberVote && (
          <MultiDatasetVotingTab
            collection={collection}
            buckets={dataUseBuckets}
            isChair={false}
            readOnly={readOnly}
            isLoading={isLoading || subcomponentLoading}
            updateFinalVote={updateFinalVoteFn}
            reloadFn={init}
          />
        )}
        {selectedTab === tabs.chairVote && (
          <MultiDatasetVotingTab
            collection={collection}
            buckets={dataUseBuckets}
            isChair={true}
            isLoading={isLoading || subcomponentLoading}
            adminPage={adminPage}
            readOnly={readOnly}
            updateFinalVote={updateFinalVoteFn}
            reloadFn={init}
          />
        )}
        {selectedTab === tabs.votingHistory && (
          <VotingHistory
            darCollection={collectionWithHistory as DarCollection}
            dacIds={dacIds}
          />
        )}
      </div>
    </div>
  )
}
