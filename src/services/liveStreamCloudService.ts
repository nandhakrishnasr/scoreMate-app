import { getCurrentUid, isFirebaseConfigured } from './firebase.ts'
import { getFirestoreDb } from './firestore.ts'
import type { LiveMatchSnapshot } from '../types/match.ts'

const CLOUD_HASH_PREFIX = '#live-cloud='
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const DEFAULT_SHARE_CODE_LENGTH = 12
const MIN_SHARE_CODE_LENGTH = 4
const MAX_SHARE_CODE_LENGTH = 12
export const DEFAULT_CLOUD_PUBLISH_THROTTLE_MS = 250

export interface CloudPublishResult {
  ok: boolean
  error?: string
}

export interface LiveStreamCloudAdapter {
  isConfigured: () => boolean
  getCurrentUid: () => string | null
  setLiveMatchDoc: (shareCode: string, payload: Record<string, unknown>) => Promise<void>
  deleteLiveMatchDoc: (shareCode: string) => Promise<void>
  now?: () => number
  throttleMs?: number
  onSanitize?: (snapshot: LiveMatchSnapshot) => void
}

const defaultCloudAdapter: LiveStreamCloudAdapter = {
  isConfigured: () => isFirebaseConfigured(),
  getCurrentUid: () => firebaseAuth.currentUser?.uid ?? null,
  setLiveMatchDoc: async (shareCode, payload) => {
    const ref = doc(firestoreDb, 'liveMatches', shareCode)
    await setDoc(ref, payload)
  },
  deleteLiveMatchDoc: async (shareCode) => {
    const ref = doc(firestoreDb, 'liveMatches', shareCode)
    await deleteDoc(ref)
  },
  now: () => Date.now(),
  throttleMs: DEFAULT_CLOUD_PUBLISH_THROTTLE_MS,
}

let activeCloudAdapter: LiveStreamCloudAdapter = defaultCloudAdapter

interface PendingCloudPublish {
  snapshot: LiveMatchSnapshot
  uid: string
  resolvers: Array<(res: CloudPublishResult) => void>
}

interface ShareCodePublishState {
  epoch: number
  inFlight: boolean
  lastDispatchedAt: number
  timer: ReturnType<typeof setTimeout> | null
  pending: PendingCloudPublish | null
  lastPublishedSnapshot: LiveMatchSnapshot | null
}

const publishStates = new Map<string, ShareCodePublishState>()

function getOrCreatePublishState(cleanCode: string): ShareCodePublishState {
  let state = publishStates.get(cleanCode)
  if (!state) {
    state = {
      epoch: 0,
      inFlight: false,
      lastDispatchedAt: 0,
      timer: null,
      pending: null,
      lastPublishedSnapshot: null,
    }
    publishStates.set(cleanCode, state)
  }
  return state
}

export function setLiveStreamCloudAdapter(adapter: LiveStreamCloudAdapter | null): void {
  for (const state of publishStates.values()) {
    if (state.timer !== null) {
      clearTimeout(state.timer)
      state.timer = null
    }
    state.epoch += 1
    if (state.pending) {
      const resolvers = state.pending.resolvers
      state.pending = null
      for (const resolve of resolvers) {
        resolve({ ok: true })
      }
    }
  }
  publishStates.clear()
  activeCloudAdapter = adapter ?? defaultCloudAdapter
}

export function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value
  }
  if (value instanceof Date) {
    return value.toISOString() as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefined(item))) as unknown as T
  }
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      out[key] = stripUndefined(val)
    }
  }
  return out as T
}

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

function getNow(): number {
  return activeCloudAdapter.now ? activeCloudAdapter.now() : Date.now()
}

function getThrottleMs(): number {
  return activeCloudAdapter.throttleMs ?? DEFAULT_CLOUD_PUBLISH_THROTTLE_MS
}

function scheduleTrailingFlush(cleanCode: string, state: ShareCodePublishState): void {
  if (state.inFlight || state.timer !== null || !state.pending) return
  const elapsed = getNow() - state.lastDispatchedAt
  const delay = Math.max(0, getThrottleMs() - elapsed)
  if (delay === 0) {
    void flushPendingPublish(cleanCode, state)
    return
  }
  state.timer = setTimeout(() => {
    state.timer = null
    void flushPendingPublish(cleanCode, state)
  }, delay)
}

async function flushPendingPublish(cleanCode: string, state: ShareCodePublishState): Promise<void> {
  if (state.inFlight || !state.pending) return
  const batch = state.pending
  state.pending = null
  const dispatchEpoch = state.epoch
  state.inFlight = true
  state.lastDispatchedAt = getNow()
  state.lastPublishedSnapshot = batch.snapshot

  let result: CloudPublishResult
  try {
    activeCloudAdapter.onSanitize?.(batch.snapshot)
    const cleanSnapshot = stripUndefined(batch.snapshot)
    await activeCloudAdapter.setLiveMatchDoc(cleanCode, {
      shareCode: cleanCode,
      hostUid: batch.uid,
      snapshot: cleanSnapshot,
      updatedAt: new Date(getNow()).toISOString(),
    })
    result = { ok: true }
  } catch (err) {
    if (state.epoch === dispatchEpoch && state.lastPublishedSnapshot === batch.snapshot) {
      state.lastPublishedSnapshot = null
    }
    result = {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to publish live stream.',
    }
  } finally {
    state.inFlight = false
  }

  const finalResult: CloudPublishResult = state.epoch !== dispatchEpoch ? { ok: true } : result
  for (const resolve of batch.resolvers) {
    resolve(finalResult)
  }

  if (state.epoch === dispatchEpoch && state.pending) {
    scheduleTrailingFlush(cleanCode, state)
  }
}

export function publishLiveMatchSnapshot(
  shareCode: string,
  snapshot: LiveMatchSnapshot,
): Promise<CloudPublishResult> {
  if (!activeCloudAdapter.isConfigured()) {
    return Promise.resolve({ ok: false, error: 'Firebase is not configured.' })
  }
  const uid = activeCloudAdapter.getCurrentUid()
  if (!uid) {
    return Promise.resolve({
      ok: false,
      error: 'Sign in with Google or email to enable real-time cloud streaming.',
    })
  }
  const cleanCode = shareCode.trim().toUpperCase()
  const state = getOrCreatePublishState(cleanCode)

  if (!state.pending && state.lastPublishedSnapshot === snapshot) {
    return Promise.resolve({ ok: true })
  }

  return new Promise<CloudPublishResult>((resolve) => {
    if (state.pending) {
      state.pending.snapshot = snapshot
      state.pending.uid = uid
      state.pending.resolvers.push(resolve)
    } else {
      state.pending = {
        snapshot,
        uid,
        resolvers: [resolve],
      }
    }

    if (!state.inFlight) {
      scheduleTrailingFlush(cleanCode, state)
    }
  })
}

export function cancelPendingCloudPublish(shareCode: string): void {
  const cleanCode = shareCode.trim().toUpperCase()
  const state = publishStates.get(cleanCode)
  if (!state) return
  if (state.timer !== null) {
    clearTimeout(state.timer)
    state.timer = null
  }
  state.epoch += 1
  state.lastPublishedSnapshot = null
  if (state.pending) {
    const resolvers = state.pending.resolvers
    state.pending = null
    for (const resolve of resolvers) {
      resolve({ ok: true })
    }
  }
}

export async function stopCloudLiveMatch(shareCode: string): Promise<void> {
  const cleanCode = shareCode.trim().toUpperCase()
  cancelPendingCloudPublish(cleanCode)
  if (!activeCloudAdapter.isConfigured() || !activeCloudAdapter.getCurrentUid()) return
  try {
    await activeCloudAdapter.deleteLiveMatchDoc(cleanCode)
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
  let disposed = false
  let unsubFirestore: (() => void) | null = null

  void Promise.all([getFirestoreDb(), import('firebase/firestore')])
    .then(([firestoreDb, { doc, onSnapshot }]) => {
      if (disposed) return
      const ref = doc(firestoreDb, 'liveMatches', cleanCode)
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          if (disposed) return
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
          if (disposed) return
          onError?.(err.message || 'Could not connect to live stream.')
        },
      )
    })
    .catch((err) => {
      if (disposed) return
      onError?.(err instanceof Error ? err.message : 'Could not connect to live stream.')
    })

  return () => {
    disposed = true
    unsubFirestore?.()
  }
}
