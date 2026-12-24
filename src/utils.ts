import { createHmac, randomUUID, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

export interface PublishResult {
  status: 'success' | 'skipped'
  version?: string
  details?: string
}

function encodeJwt(header: object, payload: object, signer: (input: string) => Buffer): string {
  const input = [header, payload].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.')
  return `${input}.${signer(input).toString('base64url')}`
}

export function makeJwt(apiKey: string, apiSecret: string): string {
  const now = Math.floor(Date.now() / 1000)
  return encodeJwt(
    { alg: 'HS256', typ: 'JWT' },
    { iss: apiKey, jti: randomUUID(), iat: now, exp: now + 300 },
    input => createHmac('sha256', apiSecret).update(input).digest(),
  )
}

export function makeAppStoreJwt(keyId: string, issuerId: string, privateKey: string): string {
  const now = Math.floor(Date.now() / 1000)
  return encodeJwt(
    { alg: 'ES256', kid: keyId, typ: 'JWT' },
    { iss: issuerId, iat: now, exp: now + 300, aud: 'appstoreconnect-v1' },
    input => sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }),
  )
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
