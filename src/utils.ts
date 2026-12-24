import { createHmac, randomUUID, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

export interface PublishResult {
  status: 'success' | 'skipped'
  version?: string
  details?: string
}

export function b64url(data: string | Buffer): string {
  const buf = typeof data === 'string' ? Buffer.from(data) : data
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

export function makeJwt(apiKey: string, apiSecret: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = b64url(JSON.stringify({ iss: apiKey, jti: randomUUID(), iat: now, exp: now + 300 }))
  const signature = b64url(createHmac('sha256', apiSecret).update(`${header}.${payload}`).digest())
  return `${header}.${payload}.${signature}`
}

export function makeAppStoreJwt(keyId: string, issuerId: string, privateKey: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }))
  const payload = b64url(JSON.stringify({ iss: issuerId, iat: now, exp: now + 300, aud: 'appstoreconnect-v1' }))
  const signature = b64url(sign('sha256', Buffer.from(`${header}.${payload}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }))
  return `${header}.${payload}.${signature}`
}

export async function assertOk(response: Response, context: string): Promise<void> {
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`${context}: HTTP ${response.status}: ${body}`)
  }
}

export function readVersion(versionFile = 'package.json'): string {
  let versionData: unknown
  try {
    versionData = JSON.parse(readFileSync(versionFile, 'utf8'))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Unable to read version from "${versionFile}": ${detail}`)
  }

  if (
    typeof versionData !== 'object' ||
    versionData === null ||
    !('version' in versionData) ||
    typeof versionData.version !== 'string' ||
    versionData.version.length === 0
  ) {
    throw new Error(`Version file "${versionFile}" must contain a non-empty string "version" field`)
  }

  return versionData.version
}

export function fillVersion(path: string, versionFile?: string): string {
  return path.includes('{version}') ? path.replaceAll('{version}', readVersion(versionFile)) : path
}
