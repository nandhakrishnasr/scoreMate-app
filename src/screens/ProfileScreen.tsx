import { useState, useEffect, useRef, type ChangeEvent } from 'react'
import Icon from '../components/Icon'
import { BottomNav } from '../components/common/BottomNav'
import {
  Avatar,
  Card,
  Dialog,
  HeroCard,
  ListRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SegmentedControl,
  StatusChip,
  Toggle,
} from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useMatch } from '../context/MatchContext'
import { useSeamTheme, type SeamThemeMode } from '../context/ThemeContext'
import { useSettings } from '../context/SettingsContext'
import { aggregatePlayerStats } from '../services/statsService'
import { AuthModal } from '../components/modals/AuthModal'
import { RestoreConfirmModal } from '../components/modals/RestoreConfirmModal'
import { googleDriveService } from '../services/googleDriveService'
import {
  executeDriveBackup,
  executeDriveDownload,
  executeDriveDisconnect,
  executeRestore,
  inspectBackupSummary,
  sanitizeUserFacingError,
  formatLastBackupTime,
  type BackupUIOperation,
  type BackupStatusMessage,
  type BackupInspectionSummary,
} from '../services/backupUIController'
import { settingsRepository } from '../services/repositories/settingsRepository'
import { cropAndCompressImage, uploadProfilePhoto, getInitials } from '../services/imageService'
import type { Screen } from '../types/match'
import type { RestoreMode } from '../types/database'

export interface ProfileScreenProps {
  setScreen: (screen: Screen) => void
  openSettings?: () => void
  onReloadMatches?: () => void | Promise<void>
}

export function ProfileScreen({ setScreen, openSettings: propOpenSettings, onReloadMatches }: ProfileScreenProps) {
  const contextOpenSettings = useSettings()
  const openSettings = propOpenSettings || contextOpenSettings || (() => {})

  const {
    user,
    isGuest,
    signOut,
    updateUserProfile,
    linkGuestWithEmail,
    linkGuestWithGoogle,
    linkGuestWithApple,
  } = useAuth()

  // Cloud & Backup state
  const [operation, setOperation] = useState<BackupUIOperation>('idle')
  const [statusMessage, setStatusMessage] = useState<BackupStatusMessage | null>(null)
  const [driveConnected, setDriveConnected] = useState<boolean>(() => googleDriveService.isConnected())
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null)
  const [autoBackupEnabled, setAutoBackupEnabled] = useState<boolean>(true)

  // Restore Modal State
  const [restoreModalOpen, setRestoreModalOpen] = useState(false)
  const [pendingRestoreContent, setPendingRestoreContent] = useState<string | null>(null)
  const [pendingRestoreSummary, setPendingRestoreSummary] = useState<BackupInspectionSummary | null>(null)

  // Edit Profile Modal State
  const [editProfileOpen, setEditProfileOpen] = useState(false)
  const [editDisplayName, setEditDisplayName] = useState(user?.displayName || '')
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(user?.photoURL || null)
  const [pendingPhotoBlob, setPendingPhotoBlob] = useState<Blob | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)

  // Guest Account Linking Modal State
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [collisionInfo, setCollisionInfo] = useState<string | null>(null)
  const [linkLoading, setLinkLoading] = useState(false)
  const [syncViewOpen, setSyncViewOpen] = useState(false)
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false)
  const { mode: themeMode, setMode: setThemeMode, browsingSurface } = useSeamTheme()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  const isBusy = operation !== 'idle'

  // Fetch Drive status, last backup, and autoBackup toggle on mount
  useEffect(() => {
    let active = true
    void settingsRepository.getLastSuccessfulDriveBackupAt().then((ts) => {
      if (active) setLastBackupAt(ts)
    }).catch(() => {})

    void settingsRepository.isAutoBackupEnabled().then((enabled) => {
      if (active) setAutoBackupEnabled(enabled)
    }).catch(() => {})

    if (googleDriveService.isConnected()) {
      void googleDriveService.findBackupFile().catch(() => {})
    } else {
      void googleDriveService.authorize(false).then(() => {
        if (active) setDriveConnected(true)
      }).catch(() => {})
    }
    return () => {
      active = false
    }
  }, [])

  function openEditModal() {
    setEditDisplayName(user?.displayName || (isGuest ? 'Guest Player' : ''))
    setEditPhotoPreview(user?.photoURL || null)
    setPendingPhotoBlob(null)
    setProfileError(null)
    setEditProfileOpen(true)
  }

  // --- Profile Photo Handlers ---

  async function handlePhotoFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setProfileError(null)
      const { blob, dataUrl } = await cropAndCompressImage(file, 512, 0.85)
      setPendingPhotoBlob(blob)
      setEditPhotoPreview(dataUrl)
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to process selected image.')
    } finally {
      if (e.target) e.target.value = ''
    }
  }

  function handleRemovePhoto() {
    setPendingPhotoBlob(null)
    setEditPhotoPreview(null)
  }

  async function handleSaveProfile() {
    const trimmedName = editDisplayName.trim()
    if (!trimmedName) {
      setProfileError('Display name cannot be empty.')
      return
    }

    setSavingProfile(true)
    setProfileError(null)

    try {
      let finalPhotoURL = editPhotoPreview

      // If a new photo was selected and user is authenticated, upload to Firebase Storage with quick timeout
      if (pendingPhotoBlob && user?.uid && !user.isOfflineGuest) {
        try {
          const downloadUrl = await uploadProfilePhoto(user.uid, pendingPhotoBlob, 3000)
          finalPhotoURL = downloadUrl
        } catch (uploadErr) {
          console.warn('Firebase Storage upload failed or timed out, keeping local avatar:', uploadErr)
          // Fall back gracefully to dataUrl
        }
      }

      await updateUserProfile({
        displayName: trimmedName,
        photoURL: finalPhotoURL,
      })

      setEditProfileOpen(false)
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  // --- Auth Handlers ---

  async function handleSignOut() {
    try {
      googleDriveService.clearToken()
      setDriveConnected(false)
      await signOut()
    } catch {
      // Offline/network failure should not prevent local navigation to login screen
    } finally {
      setScreen('login')
    }
  }

  async function handleLinkEmail(email: string, pass: string) {
    setLinkLoading(true)
    try {
      const res = await linkGuestWithEmail(email, pass)
      if ('message' in res) {
        setCollisionInfo(res.message)
      } else {
        setShowLinkModal(false)
      }
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Failed to link account.')
    } finally {
      setLinkLoading(false)
    }
  }

  async function handleLinkGoogle() {
    setLinkLoading(true)
    try {
      const res = await linkGuestWithGoogle()
      if ('message' in res) {
        setCollisionInfo(res.message)
      }
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Failed to link Google account.')
    } finally {
      setLinkLoading(false)
    }
  }

  async function handleLinkApple() {
    setLinkLoading(true)
    try {
      const res = await linkGuestWithApple()
      if ('message' in res) {
        setCollisionInfo(res.message)
      }
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Failed to link Apple account.')
    } finally {
      setLinkLoading(false)
    }
  }

  // --- Google Drive Backup Handlers ---

  async function handleConnectDrive() {
    if (isBusy) return
    setOperation('connecting')
    setStatusMessage({ type: 'info', text: 'Connecting to Google Drive…' })
    try {
      await googleDriveService.authorize(true)
      setDriveConnected(true)
      setStatusMessage({
        type: 'success',
        text: 'Google Drive connected successfully.',
      })
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: sanitizeUserFacingError(err),
      })
    } finally {
      setOperation('idle')
    }
  }

  async function handleDriveBackup() {
    if (isBusy) return
    setOperation('backing_up_drive')
    setStatusMessage({ type: 'info', text: 'Backing up to Google Drive…' })
    try {
      const res = await executeDriveBackup()
      if (res.success) {
        setDriveConnected(true)
        const ts = await settingsRepository.getLastSuccessfulDriveBackupAt()
        setLastBackupAt(ts)
        setStatusMessage({
          type: 'success',
          text: 'Backup successfully uploaded to Google Drive.',
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Google Drive backup failed.',
        })
      }
    } finally {
      setOperation('idle')
    }
  }

  async function handleDriveRestore() {
    if (isBusy) return
    setOperation('downloading_drive')
    setStatusMessage({ type: 'info', text: 'Downloading backup from Google Drive…' })
    try {
      const res = await executeDriveDownload()
      if (res.success && res.content) {
        const summary = inspectBackupSummary(res.content)
        setPendingRestoreContent(res.content)
        setPendingRestoreSummary(summary)
        setRestoreModalOpen(true)
        setStatusMessage(null)
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Failed to download backup from Google Drive.',
        })
      }
    } finally {
      setOperation('idle')
    }
  }

  async function handleConfirmRestore(mode: RestoreMode) {
    if (!pendingRestoreContent || isBusy) return
    setOperation('restoring')
    setStatusMessage({ type: 'info', text: 'Restoring backup data…' })

    try {
      const isAuthenticated = Boolean(user && !user.isOfflineGuest)
      const res = await executeRestore(pendingRestoreContent, mode, isAuthenticated)

      if (res.localSuccess) {
        if (onReloadMatches) {
          await onReloadMatches()
        }
      }

      setStatusMessage({
        type: res.statusType,
        text: res.message,
      })
      setRestoreModalOpen(false)
      setPendingRestoreContent(null)
      setPendingRestoreSummary(null)
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: sanitizeUserFacingError(err),
      })
    } finally {
      setOperation('idle')
    }
  }

  async function handleDriveDisconnect() {
    if (isBusy) return
    setOperation('connecting')
    try {
      const res = await executeDriveDisconnect()
      setDriveConnected(false)
      if (res.success) {
        setStatusMessage({
          type: 'info',
          text: 'Google Drive disconnected.',
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Failed to disconnect Google Drive.',
        })
      }
    } finally {
      setOperation('idle')
    }
  }

  async function handleAutoBackupToggle(e: ChangeEvent<HTMLInputElement>) {
    const checked = e.target.checked
    setAutoBackupEnabled(checked)
    await settingsRepository.setAutoBackupEnabled(checked)
  }

  // Determine provider display badge
  const providerLabel = isGuest
    ? 'Local guest account'
    : user?.providerIds?.includes('google.com')
      ? 'Google account'
      : user?.providerIds?.includes('apple.com')
        ? 'Apple account'
        : user?.providerIds?.includes('password')
          ? 'Email account'
          : user?.providerIds?.includes('phone')
            ? 'Phone account'
            : 'ScoreMate account'

  const displayName = user?.displayName || (isGuest ? 'Guest Player' : 'Player')
  const email = user?.email
  const phoneNumber = user?.phoneNumber
  const photoURL = user?.photoURL
  const { state: matchState } = useMatch()
  const completedMatches = matchState.completedMatches
  const allPlayerStats = aggregatePlayerStats(completedMatches)
  const totalRuns = allPlayerStats.reduce((sum, p) => sum + p.runs, 0)
  const totalWickets = allPlayerStats.reduce((sum, p) => sum + p.wickets, 0)
  const bestScore = allPlayerStats.reduce((max, p) => Math.max(max, p.best), 0)
  const potmCount = completedMatches.filter((m) => Boolean(m.playerOfMatch)).length

  const syncStatus: 'synced' | 'syncing' | 'offline' =
    operation !== 'idle' ? 'syncing' : driveConnected ? 'synced' : 'offline'

  /* ------------------------------------------------------------------------ */
  /* S12: SYNC & BACKUP SUB-SCREEN (no BottomNav)                             */
  /* ------------------------------------------------------------------------ */
  if (syncViewOpen) {
    return (
      <ScreenShell surface={browsingSurface} focus>
        <PageHeader title="Sync" onBack={() => setSyncViewOpen(false)} />

        {!driveConnected && (
          <Card variant="tint-ochre" style={{ padding: '12px 16px' }}>
            <strong style={{ fontSize: '13px', color: 'var(--ochre-ink)' }}>
              Offline: local changes are saved on this device and will sync once connected.
            </strong>
          </Card>
        )}

        <Card className="sw-stack" style={{ gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <StatusChip
              status={syncStatus}
              label={driveConnected ? 'Connected' : 'Not connected'}
            />
            <span className="sw-caption">
              {driveConnected ? formatLastBackupTime(lastBackupAt) : 'Never synced'}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: '14px', display: 'block' }}>Auto sync</strong>
              <span className="sw-caption">Automatic 7-day Google Drive backup</span>
            </div>
            <Toggle
              checked={autoBackupEnabled}
              disabled={isBusy}
              ariaLabel="Toggle automatic backup"
              onChange={(checked) =>
                void handleAutoBackupToggle({
                  target: { checked },
                } as ChangeEvent<HTMLInputElement>)
              }
            />
          </div>

          {!driveConnected ? (
            <PrimaryButton
              variant="primary"
              disabled={isBusy}
              onClick={handleConnectDrive}
            >
              {operation === 'connecting' ? 'Connecting…' : 'Connect Google Drive'}
            </PrimaryButton>
          ) : (
            <div className="sw-stack" style={{ gap: '8px' }}>
              <PrimaryButton
                variant="primary"
                disabled={isBusy}
                onClick={handleDriveBackup}
              >
                {operation === 'backing_up_drive' ? 'Backing up…' : 'Sync now'}
              </PrimaryButton>
              <PrimaryButton
                variant="secondary"
                disabled={isBusy}
                onClick={handleDriveRestore}
              >
                {operation === 'downloading_drive' ? 'Downloading…' : 'Restore from backup'}
              </PrimaryButton>
              <PrimaryButton
                variant="ghost"
                size="small"
                disabled={isBusy}
                style={{ borderColor: 'var(--seam)', color: 'var(--seam)' }}
                onClick={handleDriveDisconnect}
              >
                Disconnect Drive
              </PrimaryButton>
            </div>
          )}
        </Card>

        {statusMessage && (
          <Card style={{ padding: '12px 16px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{statusMessage.text}</span>
          </Card>
        )}
      </ScreenShell>
    )
  }

  return (
    <ScreenShell surface={browsingSurface}>
      <PageHeader
        title="Profile"
        right={<StatusChip status={syncStatus} />}
      />

      {/* S11 Navy HeroCard */}
      <HeroCard className="sw-stack" style={{ gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <button
            type="button"
            onClick={openEditModal}
            aria-label="Edit profile"
            style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
          >
            <Avatar
              size="lg"
              tone="seam"
              initials={getInitials(displayName)}
              src={photoURL}
              alt={displayName}
            />
          </button>
          <div className="sw-stack" style={{ gap: '3px', minWidth: 0 }}>
            <strong
              className="sw-display"
              style={{
                fontSize: '28px',
                color: 'var(--nv-text)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {displayName}
            </strong>
            <span className="sw-caption">
              {email || phoneNumber || providerLabel}
            </span>
          </div>
        </div>

        <div
          className="sw-grid-3"
          style={{ paddingTop: '12px', borderTop: '1px solid var(--nv-line)' }}
        >
          <div>
            <span className="sw-display" style={{ fontSize: '28px', color: 'var(--nv-text)' }}>
              {completedMatches.length}
            </span>
            <div className="sw-caption">Matches</div>
          </div>
          <div>
            <span className="sw-display" style={{ fontSize: '28px', color: 'var(--nv-text)' }}>
              {totalRuns}
            </span>
            <div className="sw-caption">Runs</div>
          </div>
          <div>
            <span className="sw-display" style={{ fontSize: '28px', color: 'var(--nv-text)' }}>
              {totalWickets}
            </span>
            <div className="sw-caption">Wickets</div>
          </div>
        </div>
      </HeroCard>

      {/* Two Tiles: ochre Best score, tint-blue Player of the Match */}
      <div className="sw-grid-2">
        <Card variant="tint-ochre" className="sw-stack" style={{ gap: '6px', minHeight: '104px', justifyContent: 'space-between' }}>
          <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>Best score</span>
          <span className="sw-display" style={{ fontSize: '34px', color: 'var(--ochre-ink)' }}>
            {bestScore}
          </span>
        </Card>
        <Card variant="tint-blue" className="sw-stack" style={{ gap: '6px', minHeight: '104px', justifyContent: 'space-between' }}>
          <span className="sw-caption" style={{ color: 'var(--navy)' }}>Player of the Match</span>
          <span className="sw-display" style={{ fontSize: '34px', color: 'var(--navy)' }}>
            {potmCount}
          </span>
        </Card>
      </div>

      {/* Theme Mode (Auto / Light / Floodlight) */}
      <Card className="sw-stack" style={{ gap: '8px' }}>
        <span className="sw-caption">Theme</span>
        <SegmentedControl<SeamThemeMode>
          ariaLabel="App surface theme"
          value={themeMode}
          onChange={setThemeMode}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'light', label: 'Cream' },
            { value: 'floodlight', label: 'Floodlight' },
          ]}
        />
      </Card>

      {/* Settings List Card */}
      <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
        <ListRow
          title="Scoring rules"
          caption={matchState.matchRules?.freeHitEnabled !== false ? 'Free hit on' : 'Custom'}
          chevron
          onClick={openSettings}
        />
        <ListRow
          title="Sync & backup"
          caption={driveConnected ? 'Google Drive connected' : 'Local only'}
          chevron
          onClick={() => setSyncViewOpen(true)}
        />
        <ListRow
          title="Edit profile"
          caption="Name and avatar"
          chevron
          onClick={openEditModal}
        />
        <ListRow
          title="Export all scorecards"
          caption="History & PDF exports"
          chevron
          onClick={() => setScreen('history')}
        />
        <ListRow
          title="Sign out"
          danger
          onClick={() => setSignOutConfirmOpen(true)}
        />
      </Card>

      {isGuest && (
        <Card className="sw-stack" style={{ gap: '10px' }}>
          <strong style={{ fontSize: '15px' }}>Link your guest account</strong>
          <span className="sw-caption">
            Keep match history and career stats synced across devices.
          </span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <PrimaryButton
              variant="primary"
              size="small"
              fullWidth={false}
              disabled={linkLoading || isBusy}
              onClick={() => setShowLinkModal(true)}
            >
              Create account
            </PrimaryButton>
            <PrimaryButton
              variant="ink"
              size="small"
              fullWidth={false}
              disabled={linkLoading || isBusy}
              onClick={handleLinkGoogle}
            >
              Link Google
            </PrimaryButton>
            <PrimaryButton
              variant="ink"
              size="small"
              fullWidth={false}
              disabled={linkLoading || isBusy}
              onClick={handleLinkApple}
            >
              Link Apple
            </PrimaryButton>
          </div>
        </Card>
      )}

      {/* D5: Sign Out Dialog */}
      <Dialog
        open={signOutConfirmOpen}
        title="Sign out of ScoreMate?"
        body="Your local matches remain saved on this device."
        primaryLabel="Sign out"
        destructive
        onPrimary={() => {
          setSignOutConfirmOpen(false)
          void handleSignOut()
        }}
        onClose={() => setSignOutConfirmOpen(false)}
      />

      {/* Hidden File / Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoFileSelected}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        style={{ display: 'none' }}
        onChange={handlePhotoFileSelected}
      />

      {/* Edit Profile Modal */}
      {editProfileOpen && (
        <div className="settings-backdrop" onClick={() => !savingProfile && setEditProfileOpen(false)}>
          <div className="settings-modal edit-profile-dialog" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="sheet-close"
              onClick={() => !savingProfile && setEditProfileOpen(false)}
              aria-label="Close"
              disabled={savingProfile}
            >
              <Icon name="x" size={16} />
            </button>

            <div className="settings-head">
              <span className="section-kicker">PROFILE</span>
              <h3>Edit Profile</h3>
            </div>

            {profileError && (
              <div className="backup-feedback-banner error" style={{ marginBottom: '12px' }}>
                <span>{profileError}</span>
              </div>
            )}

            {/* Photo preview and controls */}
            <div className="edit-photo-section">
              <div className="edit-photo-preview-wrapper">
                {editPhotoPreview ? (
                  <img src={editPhotoPreview} alt="Preview" className="edit-photo-preview" />
                ) : (
                  <div className="edit-photo-placeholder">
                    <span>{getInitials(editDisplayName || 'Player')}</span>
                  </div>
                )}
              </div>

              <div className="edit-photo-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={savingProfile}
                  style={{ fontSize: '12px', padding: '8px 12px' }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  Choose photo
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={savingProfile}
                  style={{ fontSize: '12px', padding: '8px 12px' }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  Take photo
                </button>
                {editPhotoPreview && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleRemovePhoto}
                    disabled={savingProfile}
                    style={{ fontSize: '12px', padding: '8px 12px', color: 'var(--danger)' }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Display Name Input */}
            <div className="edit-field" style={{ marginTop: '16px' }}>
              <label htmlFor="edit-name-input" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: '6px' }}>
                DISPLAY NAME
              </label>
              <input
                id="edit-name-input"
                type="text"
                className="edit-text-input"
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                placeholder="Enter your name"
                maxLength={40}
                disabled={savingProfile}
                style={{
                  width: '100%',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  color: 'var(--soft)',
                  fontSize: '14px',
                  outline: 'none',
                }}
              />
            </div>

            {/* Read-only account info */}
            {email && (
              <div className="edit-field-readonly" style={{ marginTop: '12px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--muted)', display: 'block' }}>
                  EMAIL ADDRESS
                </span>
                <span style={{ fontSize: '13px', color: 'var(--muted)' }}>{email}</span>
              </div>
            )}
            {phoneNumber && (
              <div className="edit-field-readonly" style={{ marginTop: '12px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--muted)', display: 'block' }}>
                  PHONE NUMBER
                </span>
                <span style={{ fontSize: '13px', color: 'var(--muted)' }}>{phoneNumber}</span>
              </div>
            )}

            <div className="dialog-button-row" style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setEditProfileOpen(false)}
                disabled={savingProfile}
                style={{ flex: 1 }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={handleSaveProfile}
                disabled={savingProfile}
                style={{ flex: 1 }}
              >
                {savingProfile ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Dialog */}
      <RestoreConfirmModal
        isOpen={restoreModalOpen}
        isRestoring={operation === 'restoring'}
        backupSummary={pendingRestoreSummary}
        onCancel={() => {
          setRestoreModalOpen(false)
          setPendingRestoreContent(null)
          setPendingRestoreSummary(null)
        }}
        onConfirm={handleConfirmRestore}
      />

      {/* Account Linking Modal for Guests */}
      {showLinkModal && (
        <AuthModal
          type="create"
          close={() => setShowLinkModal(false)}
          onSubmitCreate={handleLinkEmail}
        />
      )}

      {/* Collision Modal */}
      {collisionInfo && (
        <AuthModal
          type="collision"
          collisionMessage={collisionInfo}
          close={() => setCollisionInfo(null)}
          onSwitchToSignIn={() => {
            setCollisionInfo(null)
            handleSignOut()
          }}
        />
      )}

      {/* Bottom Navigation */}
      <BottomNav active="profile" setScreen={setScreen} />
    </ScreenShell>
  )
}

export default ProfileScreen
