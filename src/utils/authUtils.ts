export const OFFLINE_GUEST_KEY = 'scoremate-offline-guest'
export const AUTH_SESSION_HINT_KEY = 'scoremate-auth-session-hint'
export const PENDING_AUTH_REDIRECT_KEY = 'scoremate-pending-auth-redirect'

// Pending OAuth redirect markers expire after 10 minutes so abandoned redirects don't linger
const PENDING_REDIRECT_TTL_MS = 10 * 60 * 1000

// Convert raw Firebase error codes into human-readable user messages
export function mapAuthError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'An unexpected error occurred. Please try again.'
  const code = (err as { code?: string }).code ?? ''
  const message = (err as { message?: string }).message ?? ''

  switch (code) {
    case 'auth/admin-restricted-operation':
      return 'Anonymous sign-in is disabled in Firebase Console. Please enable Anonymous provider under Authentication > Sign-in method.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.'
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.'
    case 'auth/network-request-failed':
      return 'Network unavailable. Please check your internet connection.'
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please try again later.'
    case 'auth/invalid-phone-number':
      return 'Please enter a valid phone number with country code (e.g. +1 555 123 4567).'
    case 'auth/invalid-verification-code':
      return 'Invalid or expired OTP code. Please check and try again.'
    case 'auth/code-expired':
      return 'OTP has expired. Please request a new code.'
    case 'auth/quota-exceeded':
      return 'SMS quota exceeded for today. Please try again later.'
    case 'auth/credential-already-in-use':
      return 'This credential is already linked to another account.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.'
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Please allow popups or try again.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console (Authentication → Settings → Authorized domains).'
    case 'auth/operation-not-allowed':
      return 'This sign-in method is disabled in Firebase Console (Authentication → Sign-in method).'
    case 'auth/requires-recent-login':
      return 'Please re-authenticate and try again.'
    default:
      if (message.includes('16') || message.includes('Account reauth failed')) {
        return 'Google Sign-In failed [16]. Please ensure the Android SHA-1 fingerprint is registered in Firebase Console.'
      }
      if (message.includes('format of the phone number') || message.includes('E.164')) {
        return 'Please enter a valid phone number with country code (e.g. +91 98765 43210).'
      }
      if (message.includes('BILLING_NOT_ENABLED') || message.includes('billing')) {
        return 'Phone authentication requires enabling Phone Provider or adding test numbers in Firebase Console.'
      }
      if (message.includes('offline') || message.includes('network')) {
        return 'Network error. Please verify your connection.'
      }
      return message || 'Authentication failed. Please try again.'
  }
}

// Check if device is in offline guest mode
export function isOfflineGuestActive(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(OFFLINE_GUEST_KEY) === 'true'
  } catch {
    return false
  }
}

export function setOfflineGuestActive(active: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (active) {
      localStorage.setItem(OFFLINE_GUEST_KEY, 'true')
    } else {
      localStorage.removeItem(OFFLINE_GUEST_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

// Lightweight local hint indicating a returning signed-in Firebase session
export function hasAuthSessionHint(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(AUTH_SESSION_HINT_KEY) === 'true'
  } catch {
    return false
  }
}

export function setAuthSessionHint(active: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (active) {
      localStorage.setItem(AUTH_SESSION_HINT_KEY, 'true')
    } else {
      localStorage.removeItem(AUTH_SESSION_HINT_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

// Short-lived marker indicating a web OAuth redirect sign-in is pending completion
export function hasPendingAuthRedirect(now = Date.now()): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    const raw = localStorage.getItem(PENDING_AUTH_REDIRECT_KEY)
    if (!raw) return false
    const ts = Number(raw)
    if (!Number.isFinite(ts) || now - ts > PENDING_REDIRECT_TTL_MS || now < ts - 60_000) {
      localStorage.removeItem(PENDING_AUTH_REDIRECT_KEY)
      return false
    }
    return true
  } catch {
    return false
  }
}

export function setPendingAuthRedirect(pending: boolean, now = Date.now()): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (pending) {
      localStorage.setItem(PENDING_AUTH_REDIRECT_KEY, String(now))
    } else {
      localStorage.removeItem(PENDING_AUTH_REDIRECT_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

export function shouldRestoreAuthSession(now = Date.now()): boolean {
  return hasAuthSessionHint() || hasPendingAuthRedirect(now)
}
