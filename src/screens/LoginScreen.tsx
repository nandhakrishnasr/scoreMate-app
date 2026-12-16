import { useState, useEffect, type FormEvent } from 'react'
import { AuthModal } from '../components/modals/AuthModal'
import {
  Card,
  FlipDigits,
  HeroCard,
  PrimaryButton,
  ScreenShell,
  SegmentedControl,
  TextField,
} from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useSeamTheme } from '../context/ThemeContext'
import type { PhoneOtpResult } from '../services/authService'
import { mapAuthError } from '../utils/authUtils'
import { normalizePhoneNumber } from '../utils/phoneUtils'
import type { Screen } from '../types/match'

export interface LoginScreenProps {
  setScreen: (screen: Screen) => void
  resumeScreen?: Screen
}

export function LoginScreen({ setScreen, resumeScreen }: LoginScreenProps) {
  const targetScreen = resumeScreen || 'setup'
  const { browsingSurface } = useSeamTheme()
  const {
    error: authError,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
    sendPhoneOtp,
    verifyPhoneOtp,
    continueAsGuest,
    sendPasswordReset,
  } = useAuth()

  const [mode, setMode] = useState<'email' | 'phone'>('email')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [otpResult, setOtpResult] = useState<PhoneOtpResult | null>(null)
  const [resendCooldown, setResendCooldown] = useState(0)

  const [modal, setModal] = useState<'create' | 'forgot' | 'collision' | null>(null)
  const [collisionMessage, setCollisionMessage] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setInterval(() => {
      setResendCooldown((prev) => prev - 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [resendCooldown])

  async function handleEmailSignIn(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    const formData = event?.currentTarget ? new FormData(event.currentTarget) : null
    const resolvedEmail = (email || String(formData?.get('email') ?? '')).trim()
    const resolvedPassword = password || String(formData?.get('password') ?? '')
    if (!resolvedEmail || !resolvedPassword) {
      setErrorMessage('Please enter both your email and password.')
      return
    }
    setErrorMessage('')
    setLoading(true)
    try {
      await signInWithEmail(resolvedEmail, resolvedPassword)
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleCreateAccount(createEmail: string, createPass: string) {
    setErrorMessage('')
    try {
      await signUpWithEmail(createEmail, createPass)
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    }
  }

  async function handleForgotPassword(resetEmail: string) {
    setErrorMessage('')
    try {
      await sendPasswordReset(resetEmail)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    }
  }

  async function handleSendOtp() {
    const validation = normalizePhoneNumber(phone)
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Please enter a valid phone number.')
      return
    }
    setErrorMessage('')
    setLoading(true)
    try {
      const res = await sendPhoneOtp(validation.normalized, 'recaptcha-container')
      setOtpResult(res)
      setResendCooldown(60)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyOtp() {
    if (!otpResult || otp.length < 6) {
      setErrorMessage('Please enter the 6-digit OTP code.')
      return
    }
    setErrorMessage('')
    setLoading(true)
    try {
      await verifyPhoneOtp(otpResult, otp.trim())
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage('')
    setLoading(true)
    try {
      await signInWithGoogle()
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleAppleSignIn() {
    setErrorMessage('')
    setLoading(true)
    try {
      await signInWithApple()
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleGuestContinue() {
    setErrorMessage('')
    setLoading(true)
    try {
      await continueAsGuest()
      setScreen(targetScreen)
    } catch (err: unknown) {
      setErrorMessage(mapAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <ScreenShell surface={browsingSurface} focus>
      {/* Navy Brand Hero */}
      <HeroCard
        className="sw-stack"
        style={{ gap: '10px', alignItems: 'flex-start' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <h1
            className="sw-display"
            style={{ fontSize: '42px', color: 'var(--nv-text)', margin: 0 }}
          >
            ScoreMate
          </h1>
          <FlipDigits size="sm" value="0/0" ariaLabel="ScoreMate" />
        </div>
        <span className="sw-caption">
          Sign in to sync matches, teams, and stats across devices.
        </span>
      </HeroCard>

      {/* Sign-in Card */}
      <Card className="sw-stack" style={{ gap: '14px' }}>
        <SegmentedControl<'email' | 'phone'>
          ariaLabel="Sign in method"
          value={mode}
          onChange={(next) => {
            setMode(next)
            setErrorMessage('')
          }}
          options={[
            { value: 'email', label: 'Email' },
            { value: 'phone', label: 'Phone OTP' },
          ]}
        />

        {mode === 'email' ? (
          <form className="sw-stack" style={{ gap: '12px' }} onSubmit={(e) => { void handleEmailSignIn(e) }}>
            <TextField
              label="Email address"
              name="email"
              placeholder="name@example.com"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
            />

            <div className="sw-stack" style={{ gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="sw-field__label" htmlFor="login-password">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setModal('forgot')}
                  disabled={loading}
                  style={{
                    background: 'transparent',
                    border: 0,
                    color: 'var(--surface-accent)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="login-password"
                name="password"
                className="sw-field__input"
                placeholder="Enter password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={loading}
              />
            </div>

            <div className="sw-grid-2" style={{ marginTop: '2px' }}>
              <PrimaryButton
                type="submit"
                variant="primary"
                disabled={loading}
              >
                {loading ? 'Signing in…' : 'Sign in'}
              </PrimaryButton>
              <PrimaryButton
                variant="secondary"
                style={{ border: '1px solid var(--line)' }}
                onClick={() => {
                  setModal('create')
                  setErrorMessage('')
                }}
                disabled={loading}
              >
                Create account
              </PrimaryButton>
            </div>
          </form>
        ) : (
          <div className="sw-stack" style={{ gap: '12px' }}>
            <TextField
              label="Phone number"
              placeholder="e.g. 9876543210 or +91 98765 43210"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={loading || Boolean(otpResult)}
            />

            {otpResult && (
              <>
                <TextField
                  label="6-digit verification code"
                  placeholder="123456"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(event) =>
                    setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  disabled={loading}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => { void handleSendOtp() }}
                    disabled={resendCooldown > 0 || loading}
                    style={{
                      background: 'transparent',
                      border: 0,
                      color: resendCooldown > 0 ? 'var(--surface-muted)' : 'var(--surface-accent)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: resendCooldown > 0 ? 'default' : 'pointer',
                      padding: 0,
                    }}
                  >
                    {resendCooldown > 0
                      ? `Resend code in ${resendCooldown}s`
                      : 'Resend code'}
                  </button>
                </div>
              </>
            )}

            <PrimaryButton
              variant="primary"
              onClick={() => {
                if (otpResult) void handleVerifyOtp()
                else void handleSendOtp()
              }}
              disabled={loading}
            >
              {loading
                ? 'Processing…'
                : otpResult
                  ? 'Verify OTP'
                  : 'Send OTP'}
            </PrimaryButton>
          </div>
        )}

        <div id="recaptcha-container" />

        {(errorMessage || authError) && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '14px',
              border: '1.5px solid var(--surface-accent)',
              color: 'var(--surface-accent)',
              fontSize: '13px',
              fontWeight: 600,
              lineHeight: 1.35,
            }}
          >
            {errorMessage || authError}
          </div>
        )}

        <hr className="sw-seam-divider" />

        <div className="sw-grid-2">
          <PrimaryButton
            variant="ink"
            size="small"
            onClick={() => { void handleGoogleSignIn() }}
            disabled={loading}
          >
            Google
          </PrimaryButton>
          <PrimaryButton
            variant="ink"
            size="small"
            onClick={() => { void handleAppleSignIn() }}
            disabled={loading}
          >
            Apple
          </PrimaryButton>
        </div>

        <PrimaryButton
          variant="ghost"
          size="small"
          onClick={() => { void handleGuestContinue() }}
          disabled={loading}
        >
          {loading ? 'Please wait…' : 'Skip and continue as guest'}
        </PrimaryButton>
      </Card>

      {modal && (
        <AuthModal
          type={modal}
          initialEmail={email}
          collisionMessage={collisionMessage}
          close={() => {
            setModal(null)
            setCollisionMessage('')
          }}
          onSubmitCreate={handleCreateAccount}
          onSubmitForgot={handleForgotPassword}
          onSwitchToSignIn={() => {
            setModal(null)
            setMode('email')
          }}
        />
      )}
    </ScreenShell>
  )
}

export default LoginScreen
