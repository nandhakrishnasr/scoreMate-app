import { useId, useState, useMemo, useRef, type ChangeEvent } from 'react'
import Icon from '../components/Icon'
import { BottomNav } from '../components/common/BottomNav'
import {
  Avatar,
  Card,
  Dialog,
  HeroCard,
  ListRow,
  ModalContainer,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SegmentedControl,
  StatusChip,
} from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useMatch } from '../context/MatchContext'
import { useSeamTheme, type SeamThemeMode } from '../context/ThemeContext'
import { useSettings } from '../context/SettingsContext'
import { aggregatePlayerStats } from '../services/statsService'
import { AuthModal } from '../components/modals/AuthModal'
import { RestoreConfirmModal } from '../components/modals/RestoreConfirmModal'
import { syncService } from '../services/syncService'
import {
  executeLocalExport,
  executeRestore,
  inspectBackupSummary,
  sanitizeUserFacingError,
  type BackupUIOperation,
  type BackupStatusMessage,
  type BackupInspectionSummary,
} from '../services/backupUIController'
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

  // Restore Modal State
  const [restoreModalOpen, setRestoreModalOpen] = useState(false)
  const [pendingRestoreContent, setPendingRestoreContent] = useState<string | null>(null)
  const [pendingRestoreSummary, setPendingRestoreSummary] = useState<BackupInspectionSummary | null>(null)
  const editProfileTitleId = useId()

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
  const backupFileInputRef = useRef<HTMLInputElement | null>(null)

  const isBusy = operation !== 'idle'
  const isCloudSignedIn = Boolean(user && !user.isOfflineGuest && !isGuest)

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

  // --- Firestore Sync & Local JSON Backup Handlers ---

  async function handleCloudSync() {
    if (isBusy) return
    setOperation('syncing')
    setStatusMessage({ type: 'info', text: 'Syncing with Firestore cloud…' })
    try {
      const res = await syncService.syncAll()
      if (onReloadMatches) {
        await onReloadMatches()
      }
      setStatusMessage({
        type: 'success',
        text: `Cloud synced (${res.matchesUploaded} uploaded, ${res.matchesDownloaded} downloaded).`,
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

  async function handleExportJson() {
    if (isBusy) return
    setOperation('exporting')
    setStatusMessage({ type: 'info', text: 'Generating JSON backup…' })
    try {
      const res = await executeLocalExport()
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `Backup exported (${res.filename ?? 'scoremate_backup.json'}).`,
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Failed to export JSON backup.',
        })
      }
    } finally {
      setOperation('idle')
    }
  }

  async function handleBackupFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const content = await file.text()
      const summary = inspectBackupSummary(content)
      setPendingRestoreContent(content)
      setPendingRestoreSummary(summary)
      setRestoreModalOpen(true)
      setStatusMessage(null)
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: sanitizeUserFacingError(err),
      })
    } finally {
      if (e.target) e.target.value = ''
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

  // Determine provider display badge
  const providerLabel = !user
    ? 'Not signed in · Local only'
    : isGuest
      ? 'Local guest account'
      : user.providerIds?.includes('google.com')
        ? 'Google account'
        : user.providerIds?.includes('apple.com')
          ? 'Apple account'
          : user.providerIds?.includes('password')
            ? 'Email account'
            : user.providerIds?.includes('phone')
              ? 'Phone account'
              : 'ScoreMate account'

  const displayName = user?.displayName || (isGuest ? 'Guest Player' : 'Player')
  const email = user?.email
  const phoneNumber = user?.phoneNumber
  const photoURL = user?.photoURL
  const { state: matchState } = useMatch()
  const completedMatches = matchState.completedMatches
  const allPlayerStats = useMemo(() => aggregatePlayerStats(completedMatches), [completedMatches])
  const totalRuns = allPlayerStats.reduce((sum, p) => sum + p.runs, 0)
  const totalWickets = allPlayerStats.reduce((sum, p) => sum + p.wickets, 0)
  const bestScore = allPlayerStats.reduce((max, p) => Math.max(max, p.best), 0)
  const potmCount = completedMatches.filter((m) => Boolean(m.playerOfMatch)).length

  const syncStatus: 'synced' | 'syncing' | 'offline' =
    operation !== 'idle' ? 'syncing' : isCloudSignedIn ? 'synced' : 'offline'

  /* ------------------------------------------------------------------------ */
  /* S12: SYNC & BACKUP SUB-SCREEN (no BottomNav)                             */
  /* ------------------------------------------------------------------------ */
  if (syncViewOpen) {
    return (
      <ScreenShell surface={browsingSurface} focus>
        <PageHeader title="Sync & backup" onBack={() => setSyncViewOpen(false)} />

        {!isCloudSignedIn && (
          <Card variant="tint-ochre" style={{ padding: '12px 16px' }}>
            <strong style={{ fontSize: '13px', color: 'var(--ochre-ink)' }}>
              Local mode: matches are saved on this device. Sign in to sync with Firestore cloud.
            </strong>
          </Card>
        )}

        <Card className="sw-stack" style={{ gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <StatusChip
              status={syncStatus}
              label={isCloudSignedIn ? 'Firestore synced' : 'Local only'}
            />
            <span className="sw-caption">
              {completedMatches.length} {completedMatches.length === 1 ? 'match' : 'matches'}
            </span>
          </div>

          {isCloudSignedIn ? (
            <PrimaryButton
              variant="primary"
              disabled={isBusy}
              onClick={handleCloudSync}
            >
              {operation === 'syncing' ? 'Syncing…' : 'Sync with cloud now'}
            </PrimaryButton>
          ) : (
            <PrimaryButton
              variant="primary"
              disabled={isBusy}
              onClick={() => setScreen('login')}
            >
              Sign in for cloud sync
            </PrimaryButton>
          )}
        </Card>

        <Card className="sw-stack" style={{ gap: '10px' }}>
          <div>
            <strong style={{ fontSize: '15px', display: 'block' }}>Local JSON backup</strong>
            <span className="sw-caption">
              Export or restore all matches, teams, and players as a single JSON file.
            </span>
          </div>
          <div className="sw-stack" style={{ gap: '8px' }}>
            <PrimaryButton
              variant="secondary"
              disabled={isBusy}
              onClick={handleExportJson}
            >
              {operation === 'exporting' ? 'Exporting…' : 'Export JSON backup'}
            </PrimaryButton>
            <PrimaryButton
              variant="secondary"
              disabled={isBusy}
              onClick={() => backupFileInputRef.current?.click()}
            >
              {operation === 'restoring' ? 'Restoring…' : 'Import JSON backup'}
            </PrimaryButton>
          </div>
        </Card>

        {statusMessage && (
          <Card style={{ padding: '12px 16px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{statusMessage.text}</span>
          </Card>
        )}

        <input
          ref={backupFileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleBackupFileSelected}
        />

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
          caption={isCloudSignedIn ? 'Firestore cloud + JSON' : 'Local JSON backup'}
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
        {isCloudSignedIn ? (
          <ListRow
            title="Sign out"
            danger
            onClick={() => setSignOutConfirmOpen(true)}
          />
        ) : (
          <ListRow
            title="Sign in"
            caption="Sync matches & stats across devices"
            chevron
            onClick={() => setScreen('login')}
          />
        )}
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
      <ModalContainer
        open={editProfileOpen}
        onClose={() => !savingProfile && setEditProfileOpen(false)}
        dismissible={!savingProfile}
        ariaLabelledBy={editProfileTitleId}
        backdropClassName="settings-backdrop"
        modalClassName="settings-modal edit-profile-dialog"
      >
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
          <h3 id={editProfileTitleId}>Edit Profile</h3>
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
              <label htmlFor="edit-name-input" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--surface-muted)', display: 'block', marginBottom: '6px' }}>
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
                  background: 'var(--surface-card)',
                  border: '1px solid var(--surface-control-border)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  color: 'var(--surface-text)',
                  fontSize: '14px',
                  outline: 'none',
                }}
              />
            </div>

            {/* Read-only account info */}
            {email && (
              <div className="edit-field-readonly" style={{ marginTop: '12px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--surface-muted)', display: 'block' }}>
                  EMAIL ADDRESS
                </span>
                <span style={{ fontSize: '13px', color: 'var(--surface-muted)' }}>{email}</span>
              </div>
            )}
            {phoneNumber && (
              <div className="edit-field-readonly" style={{ marginTop: '12px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--surface-muted)', display: 'block' }}>
                  PHONE NUMBER
                </span>
                <span style={{ fontSize: '13px', color: 'var(--surface-muted)' }}>{phoneNumber}</span>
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
      </ModalContainer>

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
