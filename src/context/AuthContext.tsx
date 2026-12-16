import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import type { User } from 'firebase/auth'
import {
  getCurrentUid,
  getFirebaseAuth,
  isFirebaseAuthLoaded,
  isFirebaseConfigured,
  setCachedAuthUser,
} from '../services/firebase'
import type { PhoneOtpResult } from '../services/authService'
import {
  hasPendingAuthRedirect,
  isOfflineGuestActive,
  mapAuthError,
  setAuthSessionHint,
  setOfflineGuestActive,
  setPendingAuthRedirect,
  shouldRestoreAuthSession,
} from '../utils/authUtils'
import type { AuthUser, AuthStatus, CredentialCollisionInfo } from '../types/auth'
import { formatFirebaseUser } from '../types/auth'

export interface AuthContextValue {
  user: AuthUser | null
  status: AuthStatus
  loading: boolean
  isGuest: boolean
  emailVerified: boolean
  error: string | null
  setError: (msg: string | null) => void
  signInWithEmail: (email: string, pass: string) => Promise<AuthUser>
  signUpWithEmail: (email: string, pass: string) => Promise<AuthUser>
  signInWithGoogle: () => Promise<AuthUser>
  signInWithApple: () => Promise<AuthUser>
  sendPhoneOtp: (phone: string, recaptchaId?: string) => Promise<PhoneOtpResult>
  verifyPhoneOtp: (otpResult: PhoneOtpResult, code: string) => Promise<AuthUser>
  continueAsGuest: () => Promise<AuthUser>
  sendPasswordReset: (email: string) => Promise<void>
  signOut: () => Promise<void>
  linkGuestWithEmail: (email: string, pass: string) => Promise<AuthUser | CredentialCollisionInfo>
  linkGuestWithGoogle: () => Promise<AuthUser | CredentialCollisionInfo>
  linkGuestWithApple: () => Promise<AuthUser | CredentialCollisionInfo>
  updateUserProfile: (profile: { displayName?: string; photoURL?: string | null }) => Promise<AuthUser>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() =>
    isOfflineGuestActive() ? formatFirebaseUser(null, true) : null
  )
  const [status, setStatus] = useState<AuthStatus>(() =>
    isOfflineGuestActive() ? 'offline_guest' : 'unauthenticated'
  )
  const [error, setError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const authUnsubRef = useRef<(() => void) | null>(null)
  const observerAttachedRef = useRef(false)

  const attachAuthObserver = useCallback(async () => {
    if (observerAttachedRef.current) return
    observerAttachedRef.current = true
    try {
      const [auth, { onAuthStateChanged }] = await Promise.all([
        getFirebaseAuth(),
        import('firebase/auth'),
      ])
      if (!mountedRef.current) {
        observerAttachedRef.current = false
        return
      }
      authUnsubRef.current = onAuthStateChanged(
        auth,
        (firebaseUser: User | null) => {
          if (!mountedRef.current) return
          setCachedAuthUser(firebaseUser)
          if (firebaseUser) {
            setAuthSessionHint(true)
            setUser(formatFirebaseUser(firebaseUser))
            setStatus('authenticated')
            // Trigger background sync for authenticated user
            void import('../services/syncService.ts').then(({ syncService }) => syncService.syncAll())
          } else {
            setAuthSessionHint(false)
            void import('../services/syncService.ts').then(({ syncService }) =>
              syncService.invalidateSession()
            )
            if (isOfflineGuestActive()) {
              setUser(formatFirebaseUser(null, true))
              setStatus('offline_guest')
            } else {
              setUser(null)
              setStatus('unauthenticated')
            }
          }
        },
        (err) => {
          console.warn('Firebase onAuthStateChanged error, falling back:', err)
          if (!mountedRef.current) return
          setCachedAuthUser(null)
          setAuthSessionHint(false)
          if (isOfflineGuestActive()) {
            setUser(formatFirebaseUser(null, true))
            setStatus('offline_guest')
          } else {
            setUser(null)
            setStatus('unauthenticated')
          }
        }
      )
    } catch (err) {
      observerAttachedRef.current = false
      console.warn('Deferred Firebase Auth load failed, continuing offline:', err)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true

    if (shouldRestoreAuthSession()) {
      void (async () => {
        // Complete any pending web OAuth redirect sign-in before attaching the state observer
        if (hasPendingAuthRedirect()) {
          try {
            const { authService } = await import('../services/authService')
            const redirectUser = await authService.completeRedirectSignIn()
            if (mountedRef.current && redirectUser) {
              setAuthSessionHint(true)
              setUser(redirectUser)
              setStatus('authenticated')
            }
          } catch (err) {
            if (mountedRef.current) {
              setError(mapAuthError(err))
            }
          }
        }
        if (mountedRef.current) {
          await attachAuthObserver()
        }
      })()
    }

    return () => {
      mountedRef.current = false
      authUnsubRef.current?.()
      authUnsubRef.current = null
      observerAttachedRef.current = false
    }
  }, [attachAuthObserver])

  const signInWithEmail = useCallback(async (email: string, pass: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const u = await authService.signInWithEmail(email, pass)
      setUser(u)
      setStatus('authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const signUpWithEmail = useCallback(async (email: string, pass: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const u = await authService.signUpWithEmail(email, pass)
      setUser(u)
      setStatus('authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const signInWithGoogle = useCallback(async () => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const u = await authService.signInWithGoogle()
      setUser(u)
      setStatus('authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const signInWithApple = useCallback(async () => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const u = await authService.signInWithApple()
      setUser(u)
      setStatus('authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const sendPhoneOtp = useCallback(async (phone: string, recaptchaId?: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      return await authService.sendPhoneOtp(phone, recaptchaId)
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [])

  const verifyPhoneOtp = useCallback(async (otpResult: PhoneOtpResult, code: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const u = await authService.verifyPhoneOtp(otpResult, code)
      setUser(u)
      setStatus('authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const continueAsGuest = useCallback(async () => {
    setError(null)
    try {
      if (!isFirebaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setOfflineGuestActive(true)
        const guestUser = formatFirebaseUser(null, true)!
        setUser(guestUser)
        setStatus('offline_guest')
        return guestUser
      }
      const { authService } = await import('../services/authService')
      const u = await authService.signInAsGuest()
      setUser(u)
      setStatus(u.isOfflineGuest ? 'offline_guest' : 'authenticated')
      void attachAuthObserver()
      return u
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const sendPasswordReset = useCallback(async (email: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      await authService.sendPasswordReset(email)
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [])

  const signOut = useCallback(async () => {
    setError(null)
    setOfflineGuestActive(false)
    setAuthSessionHint(false)
    setPendingAuthRedirect(false)
    const shouldCallFirebaseSignOut = isFirebaseAuthLoaded() || Boolean(getCurrentUid())
    setCachedAuthUser(null)
    try {
      if (shouldCallFirebaseSignOut) {
        const [{ syncService }, { authService }] = await Promise.all([
          import('../services/syncService.ts'),
          import('../services/authService'),
        ])
        syncService.invalidateSession()
        await authService.signOut()
      }
      setUser(null)
      setStatus('unauthenticated')
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [])

  const linkGuestWithEmail = useCallback(async (email: string, pass: string) => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const res = await authService.linkGuestWithEmail(email, pass)
      if ('isAnonymous' in res) {
        setUser(res)
        setStatus('authenticated')
        void attachAuthObserver()
      }
      return res
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const linkGuestWithGoogle = useCallback(async () => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const res = await authService.linkGuestWithGoogle()
      if ('isAnonymous' in res) {
        setUser(res)
        setStatus('authenticated')
        void attachAuthObserver()
      }
      return res
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const linkGuestWithApple = useCallback(async () => {
    setError(null)
    try {
      const { authService } = await import('../services/authService')
      const res = await authService.linkGuestWithApple()
      if ('isAnonymous' in res) {
        setUser(res)
        setStatus('authenticated')
        void attachAuthObserver()
      }
      return res
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [attachAuthObserver])

  const updateUserProfile = useCallback(async (profile: { displayName?: string; photoURL?: string | null }) => {
    setError(null)
    try {
      if (!isFirebaseAuthLoaded() && !getCurrentUid() && isOfflineGuestActive()) {
        let savedDisplayName = profile.displayName ?? 'Guest Player'
        let savedPhotoURL = profile.photoURL ?? null
        try {
          const raw = localStorage.getItem('scoremate-offline-guest-profile')
          if (raw) {
            const parsed = JSON.parse(raw)
            if (profile.displayName === undefined && parsed.displayName) savedDisplayName = parsed.displayName
            if (profile.photoURL === undefined && parsed.photoURL !== undefined) savedPhotoURL = parsed.photoURL
          }
        } catch {}
        localStorage.setItem('scoremate-offline-guest-profile', JSON.stringify({
          displayName: savedDisplayName,
          photoURL: savedPhotoURL,
        }))
        const updated = formatFirebaseUser(null, true)!
        setUser(updated)
        return updated
      }
      const { authService } = await import('../services/authService')
      const updated = await authService.updateUserProfile(profile)
      setUser(updated)
      return updated
    } catch (err) {
      const msg = mapAuthError(err)
      setError(msg)
      throw new Error(msg)
    }
  }, [])

  const value: AuthContextValue = {
    user,
    status,
    loading: status === 'loading',
    isGuest: Boolean(user?.isAnonymous || user?.isOfflineGuest),
    emailVerified: user?.emailVerified ?? false,
    error,
    setError,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
    sendPhoneOtp,
    verifyPhoneOtp,
    continueAsGuest,
    sendPasswordReset,
    signOut,
    linkGuestWithEmail,
    linkGuestWithGoogle,
    linkGuestWithApple,
    updateUserProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
