const CLOUD_HASH_PREFIX = '#live-cloud='
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const DEFAULT_SHARE_CODE_LENGTH = 12
const MIN_SHARE_CODE_LENGTH = 4
const MAX_SHARE_CODE_LENGTH = 12

export function generateLiveShareCode(length = DEFAULT_SHARE_CODE_LENGTH): string {
  if (
    !Number.isInteger(length) ||
    length < MIN_SHARE_CODE_LENGTH ||
    length > MAX_SHARE_CODE_LENGTH
  ) {
    throw new RangeError(
      `Share code length must be an integer between ${MIN_SHARE_CODE_LENGTH} and ${MAX_SHARE_CODE_LENGTH}.`,
    )
  }

  const cryptoObj = globalThis.crypto
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure random number generation (crypto.getRandomValues) is unavailable.')
  }

  const alphabetLength = CODE_ALPHABET.length
  const maxUnbiased = Math.floor(256 / alphabetLength) * alphabetLength
  const bytes = new Uint8Array(length)
  let out = ''

  while (out.length < length) {
    cryptoObj.getRandomValues(bytes)
    for (let i = 0; i < bytes.length && out.length < length; i++) {
      if (bytes[i] < maxUnbiased) {
        out += CODE_ALPHABET[bytes[i] % alphabetLength]
      }
    }
  }

  return out
}

export function buildCloudLiveUrl(shareCode: string, baseUrl?: string): string {
  const cleanCode = shareCode.trim().toUpperCase()
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://scoremate.app/')
  const normalizedBase = origin.split('#')[0].split('?')[0]
  return `${normalizedBase}${CLOUD_HASH_PREFIX}${cleanCode}`
}

export function extractCloudLiveCodeFromUrl(urlOrHash?: string): string | null {
  const target =
    urlOrHash ??
    (typeof window !== 'undefined'
      ? `${window.location.search}${window.location.hash}`
      : '')
  if (!target) return null
  const match = target.match(/(?:#live-cloud=|live-cloud=)([A-Za-z0-9]{4,12})/)
  return match ? match[1].toUpperCase() : null
}
