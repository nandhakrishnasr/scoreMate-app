const CLOUD_HASH_PREFIX = '#live-cloud='
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateLiveShareCode(length = 6): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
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
