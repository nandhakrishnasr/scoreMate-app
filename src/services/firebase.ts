import type { FirebaseApp } from 'firebase/app'
import type { Auth, User } from 'firebase/auth'

export interface FirebaseClientConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket?: string
  messagingSenderId?: string
  appId: string
  measurementId?: string
}

// Safe environment variable accessor compatible with Vite and Node.js test runners
const globalProcess =
  typeof globalThis !== 'undefined' && 'process' in globalThis
    ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    : undefined

const env: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as unknown as Record<string, string | undefined>)
    : globalProcess?.env ?? {}

// Fallback configuration using standard placeholders when environment variables are not yet provided
const firebaseConfig: FirebaseClientConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyDemoScoreMateKeyPlaceholder',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'scoremate-app.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'scoremate-app',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'scoremate-app.appspot.com',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789012',
  appId: env.VITE_FIREBASE_APP_ID || '1:123456789012:web:demoScoreMateAppId',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID,
}

export function isFirebaseConfigured(): boolean {
  return (
    Boolean(env.VITE_FIREBASE_API_KEY) &&
    env.VITE_FIREBASE_API_KEY !== 'AIzaSyDemoScoreMateKeyPlaceholder'
  )
}

let appPromise: Promise<FirebaseApp> | null = null
let authPromise: Promise<Auth> | null = null
let authInstance: Auth | null = null

/**
 * Lightweight auth holder that does NOT statically import the Firebase SDK.
 * Kept in sync once Firebase Auth loads, and supports direct `currentUser`
 * overrides in unit tests without pulling `firebase/auth` into the bundle.
 */
export const firebaseAuth: { currentUser: User | null } = {
  currentUser: null,
}

export function setCachedAuthUser(user: User | null): void {
  firebaseAuth.currentUser = user
}

export function getCurrentUid(): string | null {
  return authInstance?.currentUser?.uid ?? firebaseAuth.currentUser?.uid ?? null
}

export function isFirebaseAuthLoaded(): boolean {
  return authInstance !== null
}

export async function getFirebaseApp(): Promise<FirebaseApp> {
  if (!appPromise) {
    appPromise = import('firebase/app')
      .then(({ initializeApp, getApps, getApp }) => {
        return getApps().length ? getApp() : initializeApp(firebaseConfig)
      })
      .catch((err) => {
        appPromise = null
        throw err
      })
  }
  return appPromise
}

export async function getFirebaseAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = Promise.all([getFirebaseApp(), import('firebase/auth')])
      .then(([app, { getAuth }]) => {
        const auth = getAuth(app)
        authInstance = auth
        return auth
      })
      .catch((err) => {
        authPromise = null
        throw err
      })
  }
  return authPromise
}
