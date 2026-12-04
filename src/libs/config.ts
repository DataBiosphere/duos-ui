import { Storage } from 'src/libs/storage'
import { envGroups } from 'src/utils/EnvironmentUtils'

interface ConfigType {
  env: string
  apiUrl: string
  bannersUrl?: string
  bardApiUrl: string
  ecmApiUrl: string
  hash: string
  tag: string
  tdrApiUrl: string
  terraUrl: string
  bffEnabled?: boolean
  showcaseApiUrl?: string
  showcaseEnabled?: boolean
  showcaseHandoffsEnabled?: boolean
  typedSearchEnabled?: boolean
}

let configPromise: Promise<ConfigType> | null = null

const loadConfig = async (): Promise<ConfigType> => {
  if (!configPromise) {
    configPromise = fetch('/config.json').then(res => res.json())
  }
  return configPromise
}

class ConfigClass {
  async getConfig(): Promise<ConfigType> {
    return loadConfig()
  }

  async getEnv(): Promise<string> {
    return getEnv()
  }

  async getApiUrl(): Promise<string> {
    return getApiUrl()
  }

  async getUpstreamApiUrl(): Promise<string> {
    return getUpstreamApiUrl()
  }

  async getBannersUrl(): Promise<string> {
    return getBannersUrl()
  }

  async getBardApiUrl(): Promise<string> {
    return getBardApiUrl()
  }

  async getEcmApiUrl(): Promise<string> {
    return getEcmApiUrl()
  }

  async getECMUrl(): Promise<string> {
    return getECMUrl()
  }

  async getHash(): Promise<string> {
    return getHash()
  }

  async isBffEnabled(): Promise<boolean> {
    return isBffEnabled()
  }

  async getProject(): Promise<string> {
    return getProject()
  }

  async getShowcaseApiUrl(): Promise<string> {
    return getShowcaseApiUrl()
  }

  async isShowcaseEnabled(): Promise<boolean> {
    return isShowcaseEnabled()
  }

  async isShowcaseHandoffsEnabled(): Promise<boolean> {
    return isShowcaseHandoffsEnabled()
  }

  async isTypedSearchEnabled(): Promise<boolean> {
    return isTypedSearchEnabled()
  }

  async getTag(): Promise<string> {
    return getTag()
  }

  async getTdrApiUrl(): Promise<string> {
    return getTdrApiUrl()
  }

  async getTerraUrl(): Promise<string> {
    return getTerraUrl()
  }

  authOpts(token: string | undefined = Token.getToken()) {
    return authOpts(token)
  }

  jsonBody(body: unknown) {
    return jsonBody(body)
  }

  multiPartOpts(token: string | undefined = Token.getToken()) {
    return multiPartOpts(token)
  }

  textPlain() {
    return textPlain()
  }
}

export const Config = new ConfigClass()

export const getEnv = async (): Promise<string> => {
  const config = await loadConfig()
  return config.env
}

// Keep these prefixes aligned with server/src/proxy/.
const BFF_API_PREFIX = '/duos-api'
const BFF_ECM_PREFIX = '/ecm-api'
const BFF_TDR_PREFIX = '/tdr-api'
export const BFF_BARD_PREFIX = '/bard-api'

// Public routes must match server/src/proxy/publicProxy.ts. Every route under
// this prefix is unauthenticated, so the adapter exempts the whole prefix from CSRF.
export const BFF_PUBLIC_PREFIX = '/public'
export const BFF_PUBLIC_FEATURES_PREFIX = `${BFF_PUBLIC_PREFIX}/features`
export const BFF_PUBLIC_METRICS_PREFIX = `${BFF_PUBLIC_PREFIX}/metrics`
export const BFF_PUBLIC_SHOWCASE_DATASETS_PATH = `${BFF_PUBLIC_PREFIX}/showcase/datasets`

// Shared with the adapter's CSRF exemption and metrics error-reporting guard.
export const BFF_PUBLIC_METRICS_EVENT_PATH = `${BFF_PUBLIC_METRICS_PREFIX}/event`

/**
 * Base URL for DUOS API calls.
 */
export const getApiUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.bffEnabled === true ? BFF_API_PREFIX : config.apiUrl
}

/**
 * The un-proxied Consent API base URL, regardless of the BFF cutover.
 */
export const getUpstreamApiUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.apiUrl
}

/**
 * The public GCS object holding this environment's notification banners, or ''
 * when none is configured. See docs/notification-banners.md.
 */
export const getBannersUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.bannersUrl ?? ''
}

/**
 * The Consent origin for legacy-mode showcase lookups, or '' when none is
 * configured. Independent of apiUrl: content previews read production.
 */
export const getShowcaseApiUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.showcaseApiUrl ?? ''
}

export const getBardApiUrl = async (): Promise<string> => { // Mixpanel
  const config = await loadConfig()
  return config.bardApiUrl
}

// Post-cutover, ECM calls ride the session-authenticated BFF proxy: the
// browser no longer holds the bearer token ECM requires (Epic 3, story 3-I).
export const getEcmApiUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.bffEnabled === true ? BFF_ECM_PREFIX : config.ecmApiUrl
}

export const getECMUrl = async (): Promise<string> => {
  return await getEcmApiUrl()
}

export const getHash = async (): Promise<string> => {
  const config = await loadConfig()
  return config.hash
}

export const isBffEnabled = async (): Promise<boolean> => {
  const config = await loadConfig()
  return config.bffEnabled === true
}

/**
 * The Data Showcase rollout flag (DT-4353). The public showcase pages render only when config.json
 * sets `showcaseEnabled` to `true`; absent or any other value keeps every showcase route off.
 */
export const isShowcaseEnabled = async (): Promise<boolean> => {
  const config = await loadConfig()
  return config.showcaseEnabled === true
}

/**
 * The showcase environment binding (DT-4354). `true` says the showcase lookup reads this
 * environment's own catalog, so a showcase may hand visitors off to this environment's search,
 * dataset and request pages. The server derives it from the lookup and API URLs
 * (server/src/config.ts), so a content preview that reads production gets `false`: its
 * production `DUOS-` identifiers can name other datasets here. Absent or any other value keeps
 * every handoff off.
 *
 * Legacy mode also checks the URLs here (DT-4358): `pnpm start` serves `public/config.json` as it
 * is, with no server to derive the value, so a file copied from a deployed environment can say
 * `true` while `showcaseApiUrl` points at production. The handoffs open only when the file says
 * `true` and `showcaseApiUrl` has the `apiUrl` origin, the server's own rule. In BFF mode the
 * lookup origin is a server setting the browser can't see, so the served value stands. That value
 * is derived only when the Fastify server serves the file (`start:server` or a deployment); a raw
 * file with `bffEnabled: true` under `pnpm start` is not checked, and BFF routes don't exist there.
 */
export const isShowcaseHandoffsEnabled = async (): Promise<boolean> => {
  const config = await loadConfig()
  if (config.showcaseHandoffsEnabled !== true) return false
  if (config.bffEnabled === true) return true
  const lookup = httpOrigin(config.showcaseApiUrl)
  return lookup !== undefined && lookup === httpOrigin(config.apiUrl)
}

/** The http(s) origin of a configured URL, or undefined for anything else (server/src/config.ts). */
const httpOrigin = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : undefined
  }
  catch {
    return undefined
  }
}

/**
 * The typed search migration flag (DT-4512). A page that has moved to the typed search endpoint
 * (`POST /api/search`) uses it only when config.json sets `typedSearchEnabled` to `true`; absent
 * or any other value keeps the existing search provider.
 */
export const isTypedSearchEnabled = async (): Promise<boolean> => {
  const config = await loadConfig()
  return config.typedSearchEnabled === true
}

/**
 * True when `status: 'hidden'` showcase entries may render, so a reviewer can preview one before
 * it goes live (DT-4358, S4.2). One image is deployed to every environment, so this reads `env`
 * from config.json, not the build. Only `local`, `dev` and `staging` (`envGroups.NON_PROD`) turn it
 * on; `prod`, any other value, or none keeps hidden entries not found, as in production.
 */
export const isShowcaseHiddenPreviewEnabled = async (): Promise<boolean> => {
  const config = await loadConfig()
  return (envGroups.NON_PROD as readonly unknown[]).includes(config.env)
}

/**
 * True only when config.json names the production environment (DT-4565). Showcase configs list
 * production `DUOS-` identifiers, so only production may look them up. Any other value, or none,
 * is not production.
 */
export const isProductionEnv = async (): Promise<boolean> => {
  const config = await loadConfig()
  return config.env === 'prod'
}

export const getProject = async (): Promise<string> => {
  const env = await getEnv()
  return `broad-duos-${env}`
}

export const getTag = async (): Promise<string> => {
  const config = await loadConfig()
  return config.tag
}

// Same as getEcmApiUrl: TDR snapshot enumeration authenticates with the
// user's token, attached server-side by the proxy post-cutover (story 3-J).
export const getTdrApiUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.bffEnabled === true ? BFF_TDR_PREFIX : config.tdrApiUrl
}

export const getTerraUrl = async (): Promise<string> => {
  const config = await loadConfig()
  return config.terraUrl
}

export const Token = {
  // Note that there are multiple tokens available in OidcUser. There is an encoded JWT stored in id_token,
  // access_token, and refresh_token. There is also a Google OAuth2 access token stored in profile.idp_access_token
  // Favor the idp_access_token which bypasses all AzureB2C error cases and fall back to the regular id_token if the
  // Google token is not present.
  getToken: () => {
    return Storage.getOidcUser()?.profile?.idp_access_token || Storage.getOidcUser()?.id_token
  },
}

export const authOpts = (token: string | undefined = Token.getToken()) => ({
  headers: {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/json',
    'X-App-ID': 'DUOS',
  },
})

export const jsonBody = (body: unknown) => ({
  body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json' },
})

export const multiPartOpts = (token: string | undefined = Token.getToken()) => ({
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'multipart/form-data',
    'X-App-ID': 'DUOS',
  },
})

export const textPlain = () => ({
  headers: {
    'Accept': 'text/plain',
    'X-App-ID': 'DUOS',
  },
})
