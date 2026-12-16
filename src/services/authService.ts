import { Capacitor } from '@capacitor/core'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  signInAnonymously,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  linkWithCredential,
  EmailAuthProvider,
  PhoneAuthProvider,
  type AuthCredential,
  type UserCredential,
  type ConfirmationResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  updateProfile,
} from 'firebase/auth'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import {
  getFirebaseAuth,
  isFirebaseConfigured,
  setCachedAuthUser,
} from './firebase'
import type { AuthUser, CredentialCollisionInfo } from '../types/auth'
import { formatFirebaseUser } from '../types/auth'
import { normalizePhoneNumber } from '../utils/phoneUtils'
import {
  OFFLINE_GUEST_KEY,
  isOfflineGuestActive,
  setOfflineGuestActive,
  mapAuthError,
  setAuthSessionHint,
  setPendingAuthRedirect,
} from '../utils/authUtils'

export {
  OFFLINE_GUEST_KEY,
  isOfflineGuestActive,
  setOfflineGuestActive,
  mapAuthError,
}

export interface PhoneOtpResult {
  verificationId?: string
  confirmationResult?: ConfirmationResult
}

// Track web RecaptchaVerifier so repeat Send/Resend OTP calls never collide
let activeRecaptchaVerifier: RecaptchaVerifier | null = null

function clearRecaptchaVerifier(): void {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear()
    } catch {
      // ignore cleanup error
    }
    activeRecaptchaVerifier = null
  }
}

export const authService = {
  // Check for pending web OAuth redirect sign-in result
  async completeRedirectSignIn(): Promise<AuthUser | null> {
    if (Capacitor.isNativePlatform()) {
      setPendingAuthRedirect(false)
      return null
    }
    try {
      const firebaseAuth = await getFirebaseAuth()
      const result = await getRedirectResult(firebaseAuth)
      if (result?.user) {
        setOfflineGuestActive(false)
        setAuthSessionHint(true)
        setCachedAuthUser(result.user)
        return formatFirebaseUser(result.user)
      }
      return null
    } catch (err) {
      console.warn('Redirect sign-in check warning:', err)
      throw err
    } finally {
      setPendingAuthRedirect(false)
    }
  },
  // 1. Email & Password Sign In
  async signInWithEmail(email: string, pass: string): Promise<AuthUser> {
    setOfflineGuestActive(false)
    const firebaseAuth = await getFirebaseAuth()
    const result = await signInWithEmailAndPassword(firebaseAuth, email.trim(), pass)
    setAuthSessionHint(true)
    setCachedAuthUser(result.user)
    return formatFirebaseUser(result.user)!
  },

  // 2. Email & Password Sign Up
  async signUpWithEmail(email: string, pass: string): Promise<AuthUser> {
    setOfflineGuestActive(false)
    const firebaseAuth = await getFirebaseAuth()
    const result = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), pass)
    setAuthSessionHint(true)
    setCachedAuthUser(result.user)
    return formatFirebaseUser(result.user)!
  },

  // 3. Google Sign-In with Native-to-JS Bridge
  async signInWithGoogle(): Promise<AuthUser> {
    setOfflineGuestActive(false)
    const firebaseAuth = await getFirebaseAuth()
    if (Capacitor.isNativePlatform()) {
      // Step A: Native Google Play / iOS sign-in (skipNativeAuth ensures native plugin returns tokens without creating a duplicate native session)
      const nativeResult = await FirebaseAuthentication.signInWithGoogle({
        skipNativeAuth: true,
        useCredentialManager: false,
      })
      const idToken = nativeResult.credential?.idToken
      if (!idToken) throw new Error('Failed to retrieve native Google credential token.')

      // Step B: Bridge credential to Firebase JS SDK session (canonical session)
      const credential = GoogleAuthProvider.credential(idToken, nativeResult.credential?.accessToken)
      const jsResult = await signInWithCredential(firebaseAuth, credential)
      setAuthSessionHint(true)
      setCachedAuthUser(jsResult.user)
      return formatFirebaseUser(jsResult.user)!
    } else {
      // Web / Dev mode
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      try {
        const result = await signInWithPopup(firebaseAuth, provider)
        setAuthSessionHint(true)
        setCachedAuthUser(result.user)
        return formatFirebaseUser(result.user)!
      } catch (err) {
        const code = (err as { code?: string }).code
        if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
          setPendingAuthRedirect(true)
          await signInWithRedirect(firebaseAuth, provider)
          // Page is redirecting to Google — wait so UI doesn't falsely navigate as guest
          return new Promise<AuthUser>(() => {})
        }
        throw err
      }
    }
  },

  // 4. Apple Sign-In with Native-to-JS Bridge
  async signInWithApple(): Promise<AuthUser> {
    setOfflineGuestActive(false)
    const firebaseAuth = await getFirebaseAuth()
    if (Capacitor.isNativePlatform()) {
      // Step A: Native iOS Apple Sign-In sheet (skipNativeAuth ensures tokens are returned for JS SDK bridging)
      const nativeResult = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true })
      const idToken = nativeResult.credential?.idToken
      if (!idToken) throw new Error('Failed to retrieve native Apple credential token.')

      // Step B: Bridge credential to Firebase JS SDK session
      const provider = new OAuthProvider('apple.com')
      const credential = provider.credential({
        idToken,
        rawNonce: nativeResult.credential?.nonce,
      })
      const jsResult = await signInWithCredential(firebaseAuth, credential)
      setAuthSessionHint(true)
      setCachedAuthUser(jsResult.user)
      return formatFirebaseUser(jsResult.user)!
    } else {
      // Web / Dev mode fallback
      const provider = new OAuthProvider('apple.com')
      const result = await signInWithPopup(firebaseAuth, provider)
      setAuthSessionHint(true)
      setCachedAuthUser(result.user)
      return formatFirebaseUser(result.user)!
    }
  },

  // 5. Send Phone OTP
  async sendPhoneOtp(
    phoneNumber: string,
    recaptchaElementId?: string
  ): Promise<PhoneOtpResult> {
    const validation = normalizePhoneNumber(phoneNumber)
    if (!validation.valid) {
      throw new Error(validation.error || 'Please enter a valid phone number.')
    }
    const cleanPhone = validation.normalized
    if (Capacitor.isNativePlatform()) {
      // Native phone auth uses Play Services SMS Retriever / APNs via phoneCodeSent event
      return new Promise((resolve, reject) => {
        let codeSentListener: { remove: () => void } | undefined
        let failedListener: { remove: () => void } | undefined

        const cleanup = () => {
          codeSentListener?.remove?.()
          failedListener?.remove?.()
        }

        FirebaseAuthentication.addListener('phoneCodeSent', (event) => {
          cleanup()
          resolve({ verificationId: event.verificationId })
        }).then((handle) => {
          codeSentListener = handle
        }).catch((err) => {
          cleanup()
          reject(err)
        })

        FirebaseAuthentication.addListener('phoneVerificationFailed', (event) => {
          cleanup()
          reject(new Error(event.message || 'Phone verification failed.'))
        }).then((handle) => {
          failedListener = handle
        }).catch((err) => {
          cleanup()
          reject(err)
        })

        FirebaseAuthentication.signInWithPhoneNumber({
          phoneNumber: cleanPhone,
          skipNativeAuth: true,
        }).catch((err) => {
          cleanup()
          reject(err)
        })
      })
    } else {
      // Web / Dev mode with clean RecaptchaVerifier lifecycle
      if (!recaptchaElementId) {
        throw new Error('reCAPTCHA container required for web phone authentication.')
      }
      clearRecaptchaVerifier()
      const container = document.getElementById(recaptchaElementId)
      if (container) {
        container.innerHTML = ''
      }
      const firebaseAuth = await getFirebaseAuth()
      const appVerifier = new RecaptchaVerifier(firebaseAuth, recaptchaElementId, {
        size: 'invisible',
      })
      activeRecaptchaVerifier = appVerifier
      try {
        const confirmationResult = await signInWithPhoneNumber(
          firebaseAuth,
          cleanPhone,
          appVerifier
        )
        return { confirmationResult }
      } catch (err) {
        clearRecaptchaVerifier()
        throw err
      }
    }
  },

  // 6. Verify Phone OTP
  async verifyPhoneOtp(
    otpResult: PhoneOtpResult,
    verificationCode: string
  ): Promise<AuthUser> {
    setOfflineGuestActive(false)
    const cleanCode = verificationCode.trim()
    if (Capacitor.isNativePlatform()) {
      if (!otpResult.verificationId) throw new Error('Missing verificationId.')
      const firebaseAuth = await getFirebaseAuth()
      // Bridge credential directly to Firebase JS SDK (do not double-consume verificationId on native first)
      const credential = PhoneAuthProvider.credential(otpResult.verificationId, cleanCode)
      const jsResult = await signInWithCredential(firebaseAuth, credential)
      setAuthSessionHint(true)
      setCachedAuthUser(jsResult.user)
      return formatFirebaseUser(jsResult.user)!
    } else {
      if (!otpResult.confirmationResult) throw new Error('Missing confirmationResult.')
      const result: UserCredential = await otpResult.confirmationResult.confirm(cleanCode)
      clearRecaptchaVerifier()
      setAuthSessionHint(true)
      setCachedAuthUser(result.user)
      return formatFirebaseUser(result.user)!
    }
  },

  // 7. Anonymous / Guest Sign-In (instant offline guest, optional silent Firebase anonymous upgrade)
  async signInAsGuest(): Promise<AuthUser> {
    setOfflineGuestActive(true)
    const guestUser = formatFirebaseUser(null, true)!

    // Silently try Firebase Anonymous Auth in the background without blocking navigation
    if (isFirebaseConfigured() && (typeof navigator === 'undefined' || navigator.onLine)) {
      void getFirebaseAuth()
        .then((firebaseAuth) => signInAnonymously(firebaseAuth))
        .then((res) => {
          setOfflineGuestActive(false)
          setAuthSessionHint(true)
          setCachedAuthUser(res.user)
        })
        .catch(() => {
          // Stay in offline guest mode cleanly
        })
    }

    return guestUser
  },

  // 8. Password Reset Email
  async sendPasswordReset(email: string): Promise<void> {
    const firebaseAuth = await getFirebaseAuth()
    await sendPasswordResetEmail(firebaseAuth, email.trim())
  },

  // 9. Sign Out
  async signOut(): Promise<void> {
    setOfflineGuestActive(false)
    setAuthSessionHint(false)
    setPendingAuthRedirect(false)
    setCachedAuthUser(null)
    if (Capacitor.isNativePlatform()) {
      try {
        await FirebaseAuthentication.signOut()
      } catch {
        // Continue even if native signOut encounters local state warning
      }
    }
    const firebaseAuth = await getFirebaseAuth()
    await firebaseSignOut(firebaseAuth)
  },

  // 10. Account Linking: Upgrade Guest to Permanent Email Account
  async linkGuestWithEmail(email: string, pass: string): Promise<AuthUser | CredentialCollisionInfo> {
    const firebaseAuth = await getFirebaseAuth()
    const currentUser = firebaseAuth.currentUser
    if (!currentUser) throw new Error('No active user session to link.')

    const credential = EmailAuthProvider.credential(email.trim(), pass)
    try {
      const result = await linkWithCredential(currentUser, credential)
      setOfflineGuestActive(false)
      setAuthSessionHint(true)
      setCachedAuthUser(result.user)
      return formatFirebaseUser(result.user)!
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        return {
          email: email.trim(),
          providerId: 'password',
          message: 'An account with this email already exists. Sign in to merge or retain existing data.',
        }
      }
      throw err
    }
  },

  // 11. Account Linking: Upgrade Guest to Google Account
  async linkGuestWithGoogle(): Promise<AuthUser | CredentialCollisionInfo> {
    const firebaseAuth = await getFirebaseAuth()
    const currentUser = firebaseAuth.currentUser
    if (!currentUser) throw new Error('No active user session to link.')

    let credential: AuthCredential
    if (Capacitor.isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle({
        skipNativeAuth: true,
        useCredentialManager: false,
      })
      const idToken = nativeResult.credential?.idToken
      if (!idToken) throw new Error('Failed to retrieve native Google credential.')
      credential = GoogleAuthProvider.credential(idToken, nativeResult.credential?.accessToken)
    } else {
      const provider = new GoogleAuthProvider()
      const popupResult = await signInWithPopup(firebaseAuth, provider)
      credential = GoogleAuthProvider.credentialFromResult(popupResult)!
    }

    try {
      const result = await linkWithCredential(currentUser, credential)
      setOfflineGuestActive(false)
      setAuthSessionHint(true)
      setCachedAuthUser(result.user)
      return formatFirebaseUser(result.user)!
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === 'auth/credential-already-in-use') {
        return {
          email: null,
          providerId: 'google.com',
          message: 'This Google account is already registered. Sign in to that account directly.',
        }
      }
      throw err
    }
  },

  // 12. Account Linking: Upgrade Guest to Apple Account
  async linkGuestWithApple(): Promise<AuthUser | CredentialCollisionInfo> {
    const firebaseAuth = await getFirebaseAuth()
    const currentUser = firebaseAuth.currentUser
    if (!currentUser) throw new Error('No active user session to link.')

    let credential: AuthCredential
    if (Capacitor.isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true })
      const idToken = nativeResult.credential?.idToken
      if (!idToken) throw new Error('Failed to retrieve native Apple credential.')
      const provider = new OAuthProvider('apple.com')
      credential = provider.credential({
        idToken,
        rawNonce: nativeResult.credential?.nonce,
      })
    } else {
      const provider = new OAuthProvider('apple.com')
      const popupResult = await signInWithPopup(firebaseAuth, provider)
      credential = OAuthProvider.credentialFromResult(popupResult)!
    }

    try {
      const result = await linkWithCredential(currentUser, credential)
      setOfflineGuestActive(false)
      setAuthSessionHint(true)
      setCachedAuthUser(result.user)
      return formatFirebaseUser(result.user)!
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code === 'auth/credential-already-in-use') {
        return {
          email: null,
          providerId: 'apple.com',
          message: 'This Apple ID is already registered. Sign in to that account directly.',
        }
      }
      throw err
    }
  },

  // 13. Update User Profile (Display Name & Photo URL)
  async updateUserProfile(profile: { displayName?: string; photoURL?: string | null }): Promise<AuthUser> {
    const firebaseAuth = await getFirebaseAuth()
    const currentUser = firebaseAuth.currentUser
    if (currentUser) {
      // Save local avatar cache immediately
      if (typeof localStorage !== 'undefined') {
        try {
          if (profile.photoURL) {
            localStorage.setItem(`scoremate_avatar_${currentUser.uid}`, profile.photoURL)
          } else if (profile.photoURL === null) {
            localStorage.removeItem(`scoremate_avatar_${currentUser.uid}`)
          }
        } catch {
          // ignore local storage errors
        }
      }

      const updateData: { displayName?: string; photoURL?: string | null } = {}
      if (profile.displayName !== undefined) {
        updateData.displayName = profile.displayName
      }
      // Firebase Auth photoURL requires a valid HTTP(S) URL of <= 2048 chars.
      // Base64 data URLs exceed 2048 chars and will cause Firebase Auth to fail.
      const isHttpUrl =
        Boolean(profile.photoURL) &&
        (profile.photoURL!.startsWith('http://') || profile.photoURL!.startsWith('https://')) &&
        profile.photoURL!.length <= 2048

      if (isHttpUrl) {
        updateData.photoURL = profile.photoURL
      } else if (profile.photoURL === null) {
        updateData.photoURL = null
      }

      try {
        await updateProfile(currentUser, updateData)
      } catch (authErr) {
        console.warn('Firebase Auth updateProfile non-fatal warning:', authErr)
      }

      const formatted = formatFirebaseUser(currentUser)!
      if (profile.displayName !== undefined) formatted.displayName = profile.displayName
      if (profile.photoURL !== undefined) formatted.photoURL = profile.photoURL
      return formatted
    }

    if (isOfflineGuestActive()) {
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
      return formatFirebaseUser(null, true)!
    }

    throw new Error('No active user session to update profile.')
  },
}
