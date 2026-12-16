import { getCurrentUid, isFirebaseConfigured } from './firebase.ts'
import { getFirestoreDb } from './firestore.ts'
import type { LiveMatchSnapshot } from '../types/match.ts'
export {
  generateLiveShareCode,
  buildCloudLiveUrl,
  extractCloudLiveCodeFromUrl,
} from '../utils/liveStreamUtils.ts'

export async function publishLiveMatchSnapshot(
  shareCode: string,
  snapshot: LiveMatchSnapshot,
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured()) {
    return { ok: false, error: 'Firebase is not configured.' }
  }
  const uid = getCurrentUid()
  if (!uid) {
    return { ok: false, error: 'Sign in with Google or email to enable real-time cloud streaming.' }
  }
  const cleanCode = shareCode.trim().toUpperCase()
  try {
    const [firestoreDb, { doc, setDoc }] = await Promise.all([
      getFirestoreDb(),
      import('firebase/firestore'),
    ])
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
  if (!isFirebaseConfigured() || !getCurrentUid()) return
  try {
    const [firestoreDb, { doc, deleteDoc }] = await Promise.all([
      getFirestoreDb(),
      import('firebase/firestore'),
    ])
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
