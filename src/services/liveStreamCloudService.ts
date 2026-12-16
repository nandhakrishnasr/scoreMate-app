import { doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore'
import { firebaseAuth, isFirebaseConfigured } from './firebase.ts'
import { firestoreDb } from './firestore.ts'
import type { LiveMatchSnapshot } from '../types/match.ts'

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

export async function publishLiveMatchSnapshot(
  shareCode: string,
  snapshot: LiveMatchSnapshot,
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured()) {
    return { ok: false, error: 'Firebase is not configured.' }
  }
  const uid = firebaseAuth.currentUser?.uid
  if (!uid) {
    return { ok: false, error: 'Sign in with Google or email to enable real-time cloud streaming.' }
  }
  const cleanCode = shareCode.trim().toUpperCase()
  try {
    const cleanSnapshot = JSON.parse(JSON.stringify(snapshot)) as LiveMatchSnapshot
    const ref = doc(firestoreDb, 'liveMatches', cleanCode)
    await setDoc(ref, {
      shareCode: cleanCode,
      hostUid: uid,
      snapshot: cleanSnapshot,
      updatedAt: new Date().toISOString(),
    })
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to publish live stream.',
    }
  }
}

export async function stopCloudLiveMatch(shareCode: string): Promise<void> {
  if (!isFirebaseConfigured() || !firebaseAuth.currentUser?.uid) return
  try {
    const ref = doc(firestoreDb, 'liveMatches', shareCode.trim().toUpperCase())
    await deleteDoc(ref)
  } catch {
    // Best-effort cleanup
  }
}

function isValidLiveMatchSnapshot(value: unknown): value is LiveMatchSnapshot {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<LiveMatchSnapshot>
  return (
    typeof s.teamOne === 'string' &&
    typeof s.teamTwo === 'string' &&
    typeof s.overs === 'number' &&
    (s.inningsNumber === 1 || s.inningsNumber === 2) &&
    Boolean(s.score) &&
    typeof s.score === 'object' &&
    typeof s.score?.runs === 'number' &&
    typeof s.score?.wickets === 'number' &&
    typeof s.score?.balls === 'number'
  )
}

export function subscribeToCloudLiveMatch(
  shareCode: string,
  onUpdate: (snapshot: LiveMatchSnapshot) => void,
  onError?: (message: string) => void,
): () => void {
  if (!isFirebaseConfigured()) {
    onError?.('Live cloud stream is unavailable offline.')
    return () => {}
  }
  const cleanCode = shareCode.trim().toUpperCase()
  const ref = doc(firestoreDb, 'liveMatches', cleanCode)
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onError?.(`Live stream "${cleanCode}" has ended or was not found.`)
        return
      }
      const data = snap.data() as { snapshot?: unknown }
      if (isValidLiveMatchSnapshot(data?.snapshot)) {
        onUpdate(data.snapshot)
      } else {
        onError?.('Received malformed live match data.')
      }
    },
    (err) => {
      onError?.(err.message || 'Could not connect to live stream.')
    },
  )
}
