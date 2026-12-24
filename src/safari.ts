import * as core from '@actions/core'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'

import { assertOk, fillVersion, makeAppStoreJwt, readVersion, type PublishResult } from './utils'

const BASE_URL = 'https://api.appstoreconnect.apple.com'

const PACKAGE_TYPES: Record<string, { platform: string; uti: string }> = {
	'.pkg': { platform: 'MAC_OS', uti: 'com.apple.pkg' },
	'.ipa': { platform: 'IOS', uti: 'com.apple.ipa' },
}

const EDITABLE_VERSION_STATES = [
	'PREPARE_FOR_SUBMISSION',
	'READY_FOR_REVIEW',
	'DEVELOPER_REJECTED',
	'REJECTED',
	'METADATA_REJECTED',
	'INVALID_BINARY',
]

type Api = <T>(method: 'GET' | 'POST' | 'PATCH', path: string, data?: object) => Promise<T>

interface Release {
	appId: string
	platform: string
	version: string
	buildNumber: string
}

interface Resource<T = unknown> {
	id: string
	attributes: T
}

interface BuildUploadFile {
	uploadOperations: Array<{
		method: string
		url: string
		offset: number
		length: number
		requestHeaders: Array<{ name: string; value: string }>
	}>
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

interface Version {
	versionString: string
	appVersionState: string
}

interface ReviewSubmission {
	state: string
}

interface ReviewSubmissionItem {
	relationships?: { appStoreVersion?: { data?: { id: string } | null } }
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

function createApi(keyId: string, issuerId: string, privateKey: string): Api {
	return async <T>(method: string, path: string, data?: object) => {
		for (let attempt = 1; ; attempt++) {
			const response = await fetch(`${BASE_URL}${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${makeAppStoreJwt(keyId, issuerId, privateKey)}`,
					'Content-Type': 'application/json',
				},
				...(data && { body: JSON.stringify({ data }) }),
			})

			// App Store Connect occasionally rejects valid tokens
			const retryable =
				[401, 429].includes(response.status) || (method === 'GET' && response.status >= 500)
			if (retryable && attempt < 3) {
				await sleep(5_000)
				continue
			}

			await assertOk(response, `Safari ${method} ${path}`)
			if (response.status === 204) return undefined as T
			return ((await response.json()) as { data: T }).data
		}
	}
}

async function poll<T>(
	context: string,
	check: () => Promise<T | undefined>,
	intervalMs = 15_000,
	timeoutMs = 1_800_000,
): Promise<T> {
	const deadline = Date.now() + timeoutMs

	while (Date.now() < deadline) {
		await sleep(intervalMs)
		const result = await check()
		if (result !== undefined) return result
	}

	throw new Error(`${context} timed out after ${timeoutMs / 1000}s`)
}

function relationship(type: string, id: string) {
	return { data: { type, id } }
}

async function uploadPackage(
	api: Api,
	{ appId, platform, version, buildNumber }: Release,
	packagePath: string,
	uti: string,
): Promise<string> {
	const packageData = readFileSync(packagePath)

	const upload = await api<Resource>('POST', '/v1/buildUploads', {
		type: 'buildUploads',
		attributes: { cfBundleShortVersionString: version, cfBundleVersion: buildNumber, platform },
		relationships: { app: relationship('apps', appId) },
	})
	const file = await api<Resource<BuildUploadFile>>('POST', '/v1/buildUploadFiles', {
		type: 'buildUploadFiles',
		attributes: {
			assetType: 'ASSET',
			fileName: basename(packagePath),
			fileSize: packageData.byteLength,
			uti,
		},
		relationships: { buildUpload: relationship('buildUploads', upload.id) },
	})

	for (const { method, url, offset, length, requestHeaders } of file.attributes.uploadOperations) {
		const response = await fetch(url, {
			method,
			headers: requestHeaders.map(({ name, value }): [string, string] => [name, value]),
			body: packageData.subarray(offset, offset + length),
		})
		await assertOk(response, 'Safari upload')
	}

	await api('PATCH', `/v1/buildUploadFiles/${file.id}`, {
		type: 'buildUploadFiles',
		id: file.id,
		attributes: { uploaded: true },
	})
	return upload.id
}

async function findBuild(api: Api, release: Release): Promise<Resource<Build> | undefined> {
	const query = new URLSearchParams({
		'filter[app]': release.appId,
		'filter[version]': release.buildNumber,
		'filter[preReleaseVersion.version]': release.version,
		'filter[preReleaseVersion.platform]': release.platform,
	})
	const [build] = await api<Array<Resource<Build>>>('GET', `/v1/builds?${query}`)
	return build
}

async function prepareVersion(
	api: Api,
	{ appId, platform, version }: Release,
	buildId: string,
): Promise<string> {
	const query = new URLSearchParams({
		'filter[platform]': platform,
		'filter[appVersionState]': EDITABLE_VERSION_STATES.join(','),
	})
	let [appVersion] = await api<Array<Resource<Version>>>(
		'GET',
		`/v1/apps/${appId}/appStoreVersions?${query}`,
	)

	if (!appVersion) {
		appVersion = await api<Resource<Version>>('POST', '/v1/appStoreVersions', {
			type: 'appStoreVersions',
			attributes: { platform, versionString: version },
			relationships: { app: relationship('apps', appId) },
		})
	} else if (appVersion.attributes.versionString !== version) {
		await api('PATCH', `/v1/appStoreVersions/${appVersion.id}`, {
			type: 'appStoreVersions',
			id: appVersion.id,
			attributes: { versionString: version },
		})
	}

	await api('PATCH', `/v1/appStoreVersions/${appVersion.id}/relationships/build`, {
		type: 'builds',
		id: buildId,
	})
	return appVersion.id
}

async function setReleaseNotes(
	api: Api,
	{ appId, platform }: Release,
	versionId: string,
	releaseNotes: string,
): Promise<void> {
	const query = new URLSearchParams({ 'filter[platform]': platform, limit: '2' })
	const versions = await api<Resource[]>('GET', `/v1/apps/${appId}/appStoreVersions?${query}`)
	if (versions.length === 1) {
		core.info('  First version of the app, skipping release notes')
		return
	}

	let notes: Record<string, string> | undefined
	try {
		notes = JSON.parse(releaseNotes)
	} catch {
		// Plain text, used for all locales
	}

	const localizations = await api<Array<Resource<{ locale: string }>>>(
		'GET',
		`/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=200`,
	)
	for (const { id, attributes } of localizations) {
		const whatsNew = notes ? notes[attributes.locale] : releaseNotes
		if (!whatsNew) continue
		await api('PATCH', `/v1/appStoreVersionLocalizations/${id}`, {
			type: 'appStoreVersionLocalizations',
			id,
			attributes: { whatsNew },
		})
	}
}

async function cancelSubmission(api: Api, id: string): Promise<void> {
	const path = `/v1/reviewSubmissions/${id}`
	await api('PATCH', path, { type: 'reviewSubmissions', id, attributes: { canceled: true } })
	await poll(
		'Safari cancel submission',
		async () => {
			const { attributes } = await api<Resource<ReviewSubmission>>('GET', path)
			return attributes.state === 'COMPLETE' || undefined
		},
		5_000,
		300_000,
	)
}

async function submitForReview(
	api: Api,
	{ appId, platform }: Release,
	versionId: string,
): Promise<string> {
	const query = new URLSearchParams({
		'filter[app]': appId,
		'filter[platform]': platform,
		'filter[state]': 'READY_FOR_REVIEW,UNRESOLVED_ISSUES',
	})
	const openSubmissions = await api<Array<Resource<ReviewSubmission>>>(
		'GET',
		`/v1/reviewSubmissions?${query}`,
	)

	let submissionId: string | undefined
	let versionAdded = false

	for (const { id, attributes } of openSubmissions) {
		const items = await api<ReviewSubmissionItem[]>(
			'GET',
			`/v1/reviewSubmissions/${id}/items?include=appStoreVersion`,
		)
		const versionIds = items.map((item) => item.relationships?.appStoreVersion?.data?.id)
		const rejected = attributes.state === 'UNRESOLVED_ISSUES'

		if (rejected && !versionIds.includes(versionId)) continue
		if (versionIds.some((itemVersionId) => itemVersionId !== versionId)) {
			throw new Error(
				'Safari: An open review submission contains other items, submit or remove it in App Store Connect first',
			)
		}

		if (rejected) {
			core.info('  Canceling the rejected submission of this version')
			await cancelSubmission(api, id)
		} else {
			submissionId = id
			versionAdded = versionIds.length > 0
		}
	}

	if (!submissionId) {
		const submission = await api<Resource>('POST', '/v1/reviewSubmissions', {
			type: 'reviewSubmissions',
			attributes: { platform },
			relationships: { app: relationship('apps', appId) },
		})
		submissionId = submission.id
	}

	if (!versionAdded) {
		await api('POST', '/v1/reviewSubmissionItems', {
			type: 'reviewSubmissionItems',
			relationships: {
				reviewSubmission: relationship('reviewSubmissions', submissionId),
				appStoreVersion: relationship('appStoreVersions', versionId),
			},
		})
	}

	// Submitting can fail until the version has switched to this state
	await poll(
		'Safari version status',
		async () => {
			const { attributes } = await api<Resource<Version>>(
				'GET',
				`/v1/appStoreVersions/${versionId}`,
			)
			return attributes.appVersionState === 'READY_FOR_REVIEW' || undefined
		},
		5_000,
		150_000,
	).catch(() => core.info('  Version is not marked as ready for review yet, submitting anyway'))

	const submitted = await api<Resource<ReviewSubmission>>(
		'PATCH',
		`/v1/reviewSubmissions/${submissionId}`,
		{ type: 'reviewSubmissions', id: submissionId, attributes: { submitted: true } },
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

	const { platform, uti } = packageType
	const buildNumber = core.getInput('safari-build-number', { required: true })
	const version = core.getInput('safari-version') || readVersion(versionFile)
	const shouldPublish = core.getInput('safari-publish') !== 'false'
	const releaseNotes = core.getInput('safari-release-notes')
	const release = { appId, platform, version, buildNumber }
	const api = createApi(keyId, issuerId, privateKey)

	// Upload
	if (await findBuild(api, release)) {
		core.info(`Safari: Build ${buildNumber} of version ${version} already exists, skipping upload`)
	} else {
		core.info(`Safari: Uploading ${packagePath} (platform: ${platform}, build: ${buildNumber})`)
		const uploadId = await uploadPackage(api, release, packagePath, uti)
		core.info(`  Upload ID: ${uploadId}`)
		core.setOutput('safari-upload-id', uploadId)

		// Poll until processed
		core.info('Safari: Waiting for upload to be processed')
		const { state, errors } = await poll('Safari upload', async () => {
			const upload = await api<Resource<BuildUpload>>('GET', `/v1/buildUploads/${uploadId}`)
			core.info(`  Upload state: ${upload.attributes.state.state}`)
			const done = ['COMPLETE', 'FAILED'].includes(upload.attributes.state.state)
			return done ? upload.attributes.state : undefined
		})
		core.setOutput('safari-upload-state', state)

		if (state === 'FAILED') {
			const details = errors?.map(({ code, description }) => `${description} (${code})`)
			throw new Error(`Safari: Upload failed: ${details?.join('\n') || 'unknown error'}`)
		}
	}

	// Publish
	if (!shouldPublish) {
		core.info('Safari: Skipping publish')
		return { status: 'success', version, details: 'Uploaded, not published' }
	}

	core.info('Safari: Waiting for build to be available')
	const build = await poll('Safari build', async () => {
		const found = await findBuild(api, release)
		core.info(`  Build state: ${found?.attributes.processingState ?? 'not available yet'}`)
		return found?.attributes.processingState === 'PROCESSING' ? undefined : found
	})
	core.setOutput('safari-build-id', build.id)

	if (build.attributes.processingState !== 'VALID') {
		throw new Error(`Safari: Unexpected build state "${build.attributes.processingState}"`)
	}

	core.info('Safari: Submitting for review')
	const versionId = await prepareVersion(api, release, build.id)
	core.setOutput('safari-version-id', versionId)
	await setReleaseNotes(api, release, versionId, releaseNotes)

	const reviewState = await submitForReview(api, release, versionId)
	core.setOutput('safari-review-state', reviewState)
	core.info(`Safari: Done, state: ${reviewState}`)

	return {
		status: 'success',
		version,
		details: `Platform: ${platform}, review state: ${reviewState}`,
	}
}
