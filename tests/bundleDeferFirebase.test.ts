import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import {
  AUTH_SESSION_HINT_KEY,
  OFFLINE_GUEST_KEY,
  PENDING_AUTH_REDIRECT_KEY,
  hasAuthSessionHint,
  hasPendingAuthRedirect,
  isOfflineGuestActive,
  mapAuthError,
  setAuthSessionHint,
  setOfflineGuestActive,
  setPendingAuthRedirect,
  shouldRestoreAuthSession,
} from '../src/utils/authUtils.ts'
import {
  buildCloudLiveUrl,
  extractCloudLiveCodeFromUrl,
  generateLiveShareCode,
} from '../src/utils/liveStreamUtils.ts'
import {
  getSyncDetails,
  getSyncState,
  setSyncState,
  subscribeSyncState,
} from '../src/services/syncState.ts'
import {
  firebaseAuth,
  getCurrentUid,
  isFirebaseAuthLoaded,
  setCachedAuthUser,
} from '../src/services/firebase.ts'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')
const DIST_INDEX_HTML = path.join(ROOT_DIR, 'dist', 'index.html')

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

describe('Deferred Firebase Loading & Startup Bundle Regression', () => {
  it('1. dist/index.html does not modulepreload vendor-firebase or firestore and stays under payload budget', () => {
    if (!fs.existsSync(DIST_INDEX_HTML)) {
      execFileSync('npx', ['vite', 'build'], { cwd: ROOT_DIR, stdio: 'pipe' })
    }

    const html = fs.readFileSync(DIST_INDEX_HTML, 'utf8')
    const jsRefs = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1])

    assert.ok(jsRefs.length > 0, 'Expected at least one initial JS asset in dist/index.html')

    for (const ref of jsRefs) {
      assert.doesNotMatch(
        ref,
        /vendor-firebase/i,
        `vendor-firebase must not be in the initial dist/index.html preload list (found ${ref})`,
      )
      assert.doesNotMatch(
        ref,
        /\/firestore-/i,
        `firestore chunk must not be in the initial dist/index.html preload list (found ${ref})`,
      )
    }

    let totalRawBytes = 0
    let totalGzipBytes = 0
    for (const ref of jsRefs) {
      const fullPath = path.join(ROOT_DIR, 'dist', ref)
      assert.ok(fs.existsSync(fullPath), `Preloaded asset missing on disk: ${fullPath}`)
      const buf = fs.readFileSync(fullPath)
      totalRawBytes += buf.length
      totalGzipBytes += zlib.gzipSync(buf).length
    }

    const totalRawKb = totalRawBytes / 1024
    const totalGzipKb = totalGzipBytes / 1024

    assert.ok(
      totalRawKb < 400,
      `Initial preloaded JS raw size (${totalRawKb.toFixed(2)} KB) must be under 400 KB`,
    )
    assert.ok(
      totalGzipKb < 125,
      `Initial preloaded JS gzip size (${totalGzipKb.toFixed(2)} KB) must be under 125 KB`,
    )
  })

  it('2. Importing firebase.ts does not eagerly initialize Firebase Auth SDK', () => {
    assert.strictEqual(isFirebaseAuthLoaded(), false)
    const prevUser = firebaseAuth.currentUser
    try {
      setCachedAuthUser(null)
      assert.strictEqual(getCurrentUid(), null)
      setCachedAuthUser({ uid: 'cached-uid-1' } as never)
      assert.strictEqual(getCurrentUid(), 'cached-uid-1')
    } finally {
      setCachedAuthUser(prevUser)
    }
  })

  describe('3. authUtils session hint, redirect marker TTL, and error mapping', () => {
    const originalLocalStorage = globalThis.localStorage

    beforeEach(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: createMockLocalStorage(),
        writable: true,
        configurable: true,
      })
    })

    afterEach(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        writable: true,
        configurable: true,
      })
    })

    it('defaults to no session hint and no pending redirect', () => {
      assert.strictEqual(hasAuthSessionHint(), false)
      assert.strictEqual(hasPendingAuthRedirect(), false)
      assert.strictEqual(shouldRestoreAuthSession(), false)
      assert.strictEqual(isOfflineGuestActive(), false)
    })

    it('sets and clears auth session hint cleanly', () => {
      setAuthSessionHint(true)
      assert.strictEqual(localStorage.getItem(AUTH_SESSION_HINT_KEY), 'true')
      assert.strictEqual(hasAuthSessionHint(), true)
      assert.strictEqual(shouldRestoreAuthSession(), true)

      setAuthSessionHint(false)
      assert.strictEqual(localStorage.getItem(AUTH_SESSION_HINT_KEY), null)
      assert.strictEqual(hasAuthSessionHint(), false)
      assert.strictEqual(shouldRestoreAuthSession(), false)
    })

    it('sets, validates, expires, and clears pending OAuth redirect markers', () => {
      const t0 = 1_700_000_000_000
      setPendingAuthRedirect(true, t0)
      assert.strictEqual(localStorage.getItem(PENDING_AUTH_REDIRECT_KEY), String(t0))
      assert.strictEqual(hasPendingAuthRedirect(t0 + 30_000), true)
      assert.strictEqual(shouldRestoreAuthSession(t0 + 30_000), true)

      // Expired after 10 minutes -> returns false and removes stale marker
      assert.strictEqual(hasPendingAuthRedirect(t0 + 11 * 60 * 1000), false)
      assert.strictEqual(localStorage.getItem(PENDING_AUTH_REDIRECT_KEY), null)
    })

    it('tracks offline guest flag and maps known Firebase error codes', () => {
      setOfflineGuestActive(true)
      assert.strictEqual(localStorage.getItem(OFFLINE_GUEST_KEY), 'true')
      assert.strictEqual(isOfflineGuestActive(), true)

      setOfflineGuestActive(false)
      assert.strictEqual(isOfflineGuestActive(), false)

      assert.strictEqual(
        mapAuthError({ code: 'auth/network-request-failed' }),
        'Network unavailable. Please check your internet connection.',
      )
      assert.strictEqual(
        mapAuthError({ code: 'auth/wrong-password' }),
        'Incorrect email or password.',
      )
    })
  })

  it('4. syncState notifies subscribers without loading Firebase', () => {
    const observed: string[] = []
    const unsub = subscribeSyncState((state) => {
      observed.push(state)
    })

    setSyncState('syncing')
    setSyncState('error', 'Temporary network error')
    assert.strictEqual(getSyncState(), 'error')
    assert.strictEqual(getSyncDetails().lastError, 'Temporary network error')

    setSyncState('synced')
    assert.strictEqual(getSyncState(), 'synced')
    assert.strictEqual(getSyncDetails().lastError, null)
    assert.ok(getSyncDetails().lastSyncedAt)

    setSyncState('idle')
    unsub()

    assert.ok(observed.includes('syncing'))
    assert.ok(observed.includes('error'))
    assert.ok(observed.includes('synced'))
    assert.strictEqual(observed.at(-1), 'idle')
  })

  it('5. liveStreamUtils generates codes, builds URLs, and extracts cloud codes', () => {
    const code = generateLiveShareCode(6)
    assert.strictEqual(code.length, 6)
    assert.match(code, /^[A-Z2-9]{6}$/)

    const url = buildCloudLiveUrl('ab12cd', 'https://scoremate.app/index.html#old')
    assert.strictEqual(url, 'https://scoremate.app/index.html#live-cloud=AB12CD')
    assert.strictEqual(extractCloudLiveCodeFromUrl(url), 'AB12CD')
    assert.strictEqual(extractCloudLiveCodeFromUrl('https://scoremate.app/'), null)
  })
})
