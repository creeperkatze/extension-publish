import * as core from '@actions/core'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { assertOk, fillVersion, makeAppStoreJwt, readVersion, type PublishResult } from './utils'

const BASE_URL = 'https://api.appstoreconnect.apple.com'

const PACKAGE_TYPES: Record<string, { platform: Platform; uti: string }> = {
  '.pkg': { platform: 'MAC_OS', uti: 'com.apple.pkg' },
  '.ipa': { platform: 'IOS', uti: 'com.apple.ipa' },
}

const EDITABLE_VERSION_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
]

type Platform = 'MAC_OS' | 'IOS'

interface Credentials {
  keyId: string
  issuerId: string
  privateKey: string
}

interface Resource<T = unknown> {
  id: string
  attributes: T
  relationships?: Record<string, { data?: unknown }>
}

interface UploadOperation {
  method: string
  url: string
  offset: number
  length: number
  requestHeaders: Array<{ name: string; value: string }>
}

interface BuildUploadFile {
  uploadOperations: UploadOperation[]
}

interface BuildUpload {
  state: {
    state: 'AWAITING_UPLOAD' | 'PROCESSING' | 'FAILED' | 'COMPLETE'
    errors?: Array<{ code: string; description: string }>
  }
}

interface Build {
  processingState: 'PROCESSING' | 'FAILED' | 'INVALID' | 'VALID'
}

interface VersionLocalization {
  locale: string
}

interface ReviewSubmission {
  state: string
}

async function request<T>(
  credentials: Credentials,
  context: string,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  data?: Record<string, unknown>,
): Promise<T> {
  const token = makeAppStoreJwt(credentials.keyId, credentials.issuerId, credentials.privateKey)
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(data && { 'Content-Type': 'application/json' }),
    },
    ...(data && { body: JSON.stringify({ data }) }),
  })
  await assertOk(response, context)
  return ((await response.json()) as { data: T }).data
}

function relationship(type: string, id: string) {
  return { data: { type, id } }
}

async function uploadPackage(
  credentials: Credentials,
  appId: string,
  packagePath: string,
  platform: Platform,
  uti: string,
  version: string,
  buildNumber: string,
): Promise<string> {
  const packageData = readFileSync(packagePath)

  const upload = await request<Resource>(credentials, 'Safari create upload', 'POST', '/v1/buildUploads', {
    type: 'buildUploads',
    attributes: { cfBundleShortVersionString: version, cfBundleVersion: buildNumber, platform },
    relationships: { app: relationship('apps', appId) },
  })

  const file = await request<Resource<BuildUploadFile>>(credentials, 'Safari reserve file', 'POST', '/v1/buildUploadFiles', {
    type: 'buildUploadFiles',
    attributes: {
      assetType: 'ASSET',
      fileName: basename(packagePath),
      fileSize: packageData.byteLength,
      uti,
    },
    relationships: { buildUpload: relationship('buildUploads', upload.id) },
  })

  for (const operation of file.attributes.uploadOperations) {
    const response = await fetch(operation.url, {
      method: operation.method,
      headers: operation.requestHeaders.map(({ name, value }): [string, string] => [name, value]),
      body: packageData.subarray(operation.offset, operation.offset + operation.length),
    })
    await assertOk(response, 'Safari upload')
  }

  await request(credentials, 'Safari commit file', 'PATCH', `/v1/buildUploadFiles/${file.id}`, {
    type: 'buildUploadFiles',
    id: file.id,
    attributes: {
      uploaded: true,
      sourceFileChecksums: {
        file: { hash: createHash('md5').update(packageData).digest('hex'), algorithm: 'MD5' },
      },
    },
  })

  return upload.id
}

async function poll<T>(
  context: string,
  check: () => Promise<T | undefined>,
  intervalMs = 15_000,
  timeoutMs = 1_800_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, intervalMs))
    const result = await check()
    if (result !== undefined) return result
  }

  throw new Error(`${context} timed out after ${timeoutMs / 1000}s`)
}

async function waitForUpload(credentials: Credentials, uploadId: string): Promise<BuildUpload['state']> {
  return poll('Safari upload processing', async () => {
    const upload = await request<Resource<BuildUpload>>(
      credentials,
      'Safari upload status',
      'GET',
      `/v1/buildUploads/${uploadId}`,
    )
    const { state } = upload.attributes
    core.info(`  Upload state: ${state.state}`)
    return state.state === 'COMPLETE' || state.state === 'FAILED' ? state : undefined
  })
}

async function waitForBuild(
  credentials: Credentials,
  appId: string,
  platform: Platform,
  version: string,
  buildNumber: string,
): Promise<Resource<Build>> {
  const query = new URLSearchParams({
    'filter[app]': appId,
    'filter[version]': buildNumber,
    'filter[preReleaseVersion.version]': version,
    'filter[preReleaseVersion.platform]': platform,
  })

  return poll('Safari build processing', async () => {
    const [build] = await request<Array<Resource<Build>>>(credentials, 'Safari build status', 'GET', `/v1/builds?${query}`)
    core.info(`  Build state: ${build?.attributes.processingState ?? 'not available yet'}`)
    return build && build.attributes.processingState !== 'PROCESSING' ? build : undefined
  })
}

async function prepareVersion(
  credentials: Credentials,
  appId: string,
  platform: Platform,
  version: string,
  buildId: string,
): Promise<string> {
  const query = new URLSearchParams({
    'filter[platform]': platform,
    'filter[appVersionState]': EDITABLE_VERSION_STATES.join(','),
  })
  const [existing] = await request<Resource[]>(
    credentials,
    'Safari find version',
    'GET',
    `/v1/apps/${appId}/appStoreVersions?${query}`,
  )

  if (existing) {
    await request(credentials, 'Safari update version', 'PATCH', `/v1/appStoreVersions/${existing.id}`, {
      type: 'appStoreVersions',
      id: existing.id,
      attributes: { versionString: version },
      relationships: { build: relationship('builds', buildId) },
    })
    return existing.id
  }

  const created = await request<Resource>(credentials, 'Safari create version', 'POST', '/v1/appStoreVersions', {
    type: 'appStoreVersions',
    attributes: { platform, versionString: version },
    relationships: { app: relationship('apps', appId), build: relationship('builds', buildId) },
  })
  return created.id
}

function parseReleaseNotes(releaseNotes: string): string | Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(releaseNotes)
    if (typeof parsed === 'object' && parsed !== null) return parsed as Record<string, string>
  } catch {
    // Not JSON, use as plain text
  }
  return releaseNotes
}

async function setReleaseNotes(credentials: Credentials, versionId: string, releaseNotes: string): Promise<void> {
  const notes = parseReleaseNotes(releaseNotes)
  const localizations = await request<Array<Resource<VersionLocalization>>>(
    credentials,
    'Safari fetch localizations',
    'GET',
    `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=200`,
  )

  for (const { id, attributes } of localizations) {
    const whatsNew = typeof notes === 'string' ? notes : notes[attributes.locale]
    if (!whatsNew) continue
    await request(credentials, 'Safari set release notes', 'PATCH', `/v1/appStoreVersionLocalizations/${id}`, {
      type: 'appStoreVersionLocalizations',
      id,
      attributes: { whatsNew },
    })
  }
}

async function submitForReview(
  credentials: Credentials,
  appId: string,
  platform: Platform,
  versionId: string,
): Promise<string> {
  const query = new URLSearchParams({
    'filter[app]': appId,
    'filter[platform]': platform,
    'filter[state]': 'READY_FOR_REVIEW',
    include: 'items',
  })
  const [draft] = await request<Resource[]>(credentials, 'Safari find submission', 'GET', `/v1/reviewSubmissions?${query}`)
  const draftItems = draft?.relationships?.['items']?.data

  if (Array.isArray(draftItems) && draftItems.length > 0) {
    throw new Error('Safari: A draft review submission with other items already exists, submit or remove it in App Store Connect first')
  }

  const submission = draft ?? await request<Resource>(credentials, 'Safari create submission', 'POST', '/v1/reviewSubmissions', {
    type: 'reviewSubmissions',
    attributes: { platform },
    relationships: { app: relationship('apps', appId) },
  })

  await request(credentials, 'Safari add version to submission', 'POST', '/v1/reviewSubmissionItems', {
    type: 'reviewSubmissionItems',
    relationships: {
      reviewSubmission: relationship('reviewSubmissions', submission.id),
      appStoreVersion: relationship('appStoreVersions', versionId),
    },
  })

  const submitted = await request<Resource<ReviewSubmission>>(
    credentials,
    'Safari submit for review',
    'PATCH',
    `/v1/reviewSubmissions/${submission.id}`,
    { type: 'reviewSubmissions', id: submission.id, attributes: { submitted: true } },
  )
  return submitted.attributes.state
}

export async function publishToSafari(): Promise<PublishResult> {
  const keyId = core.getInput('safari-api-key-id')
  const issuerId = core.getInput('safari-api-issuer-id')
  const privateKey = core.getInput('safari-api-private-key')
  const appId = core.getInput('safari-app-id')
  const versionFile = core.getInput('version-file') || undefined
  const rawPackagePath = core.getInput('safari-package-path')
  const packagePath = fillVersion(rawPackagePath, versionFile)

  if (!keyId && !issuerId && !privateKey && !appId && !packagePath) {
    core.info('Safari: No inputs provided, skipping')
    return { status: 'skipped', details: 'No inputs provided' }
  }

  const packageType = PACKAGE_TYPES[extname(packagePath).toLowerCase()]
  if (!packageType) {
    throw new Error(`Safari: "${packagePath}" must be a signed .pkg (macOS) or .ipa (iOS) file`)
  }

  const buildNumber = core.getInput('safari-build-number', { required: true })
  const version = core.getInput('safari-version') || readVersion(versionFile)
  const shouldPublish = core.getInput('safari-publish') !== 'false'
  const releaseNotes = core.getInput('safari-release-notes')
  const { platform, uti } = packageType
  const credentials = { keyId, issuerId, privateKey }

  // Upload
  core.info(`Safari: Uploading ${packagePath} (platform: ${platform}, version: ${version}, build: ${buildNumber})`)
  const uploadId = await uploadPackage(credentials, appId, packagePath, platform, uti, version, buildNumber)
  core.info(`  Upload ID: ${uploadId}`)
  core.setOutput('safari-upload-id', uploadId)

  // Poll until processed
  core.info('Safari: Waiting for upload to be processed')
  const upload = await waitForUpload(credentials, uploadId)
  core.setOutput('safari-upload-state', upload.state)

  if (upload.state === 'FAILED') {
    const errors = upload.errors?.map(({ code, description }) => `${description} (${code})`).join('\n')
    throw new Error(`Safari: Upload failed: ${errors || 'unknown error'}`)
  }

  // Publish
  if (!shouldPublish) {
    core.info('Safari: Skipping publish')
    return { status: 'success', version, details: `Uploaded, not published (upload state: ${upload.state})` }
  }

  core.info('Safari: Waiting for build to be available')
  const build = await waitForBuild(credentials, appId, platform, version, buildNumber)
  core.setOutput('safari-build-id', build.id)

  if (build.attributes.processingState !== 'VALID') {
    throw new Error(`Safari: Unexpected build state "${build.attributes.processingState}"`)
  }

  core.info('Safari: Submitting for review')
  const versionId = await prepareVersion(credentials, appId, platform, version, build.id)
  core.setOutput('safari-version-id', versionId)
  if (releaseNotes) await setReleaseNotes(credentials, versionId, releaseNotes)

  const reviewState = await submitForReview(credentials, appId, platform, versionId)
  core.setOutput('safari-review-state', reviewState)
  core.info(`Safari: Done, state: ${reviewState}`)

  return { status: 'success', version, details: `Platform: ${platform}, review state: ${reviewState}` }
}
