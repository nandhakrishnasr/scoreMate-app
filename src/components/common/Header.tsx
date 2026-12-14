import type { ReactNode } from 'react'
import { useContext, useState, useEffect } from 'react'
import Icon from '../Icon'
import { NavigationContext } from '../../context/NavigationContext.ts'
import { AuthContext } from '../../context/AuthContext'
import { firebaseAuth } from '../../services/firebase.ts'
import { syncService, type SyncState, type SyncDetails } from '../../services/syncService.ts'
import { formatFirebaseUser, type AuthUser } from '../../types/auth.ts'
import { isOfflineGuestActive } from '../../services/authService.ts'

export interface HeaderProps {
  title: ReactNode
  onBack?: () => void
  action?: string
  onAction?: () => void
  onProfileClick?: () => void
  hideBrand?: boolean
  showProfileAvatar?: boolean
  chipText?: ReactNode
  chipTone?: 'white' | 'ink'
  onChipClick?: () => void
  showSyncChip?: boolean
}

export function Header({
  title,
  onBack,
  action,
  onAction,
  chipText,
  chipTone = 'white',
  onChipClick,
  showSyncChip = false,
}: HeaderProps) {
  useContext(NavigationContext)
  const authContext = useContext(AuthContext)
  const [syncState, setSyncState] = useState<SyncState>(syncService.getSyncState())
  const [syncDetails, setSyncDetails] = useState<SyncDetails>(() => syncService.getSyncDetails())
  const [localAuthUser, setLocalAuthUser] = useState<AuthUser | null>(() => {
    if (firebaseAuth.currentUser) {
      return formatFirebaseUser(firebaseAuth.currentUser)
    }
    if (isOfflineGuestActive()) {
      return formatFirebaseUser(null, true)
    }
    return null
  })

  useEffect(() => {
    const unsubAuth = firebaseAuth.onAuthStateChanged((user) => {
      if (user) {
        setLocalAuthUser(formatFirebaseUser(user))
      } else if (isOfflineGuestActive()) {
        setLocalAuthUser(formatFirebaseUser(null, true))
      } else {
        setLocalAuthUser(null)
      }
    })
    const unsubSync = syncService.subscribeSyncState((state, details) => {
      setSyncState(state)
      setSyncDetails(details)
    })
    return () => {
      unsubAuth()
      unsubSync()
    }
  }, [])

  const authUser = authContext?.user ?? localAuthUser
  const isGuest = !authUser || authUser.isAnonymous || authUser.isOfflineGuest
  const isOnlineAuth = Boolean(authUser && !isGuest)

  const syncLabel =
    syncState === 'syncing'
      ? 'Syncing'
      : syncState === 'offline'
        ? 'Offline'
        : syncState === 'error'
          ? 'Sync error'
          : isOnlineAuth
            ? 'Synced'
            : 'Local'

  return (
    <header className="sm-header topbar">
      <div className="sm-header__left">
        {onBack && (
          <button
            type="button"
            className="sm-back-btn"
            onClick={onBack}
            aria-label="Go back"
          >
            <Icon name="chevron-left" size={20} />
          </button>
        )}
        <h1 className="sm-header__title">{title}</h1>
      </div>

      <div className="sm-header__right">
        {chipText !== undefined ? (
          onChipClick ? (
            <button
              type="button"
              className={`sm-header-chip sm-header-chip--${chipTone} tabular-nums`}
              onClick={onChipClick}
            >
              {chipText}
            </button>
          ) : (
            <span className={`sm-header-chip sm-header-chip--${chipTone} tabular-nums`}>
              {chipText}
            </span>
          )
        ) : showSyncChip ? (
          <button
            type="button"
            className="sm-header-chip sm-header-chip--white"
            onClick={() => {
              if (syncState === 'error' && syncDetails.lastError) {
                console.error('[SyncIndicator] Last sync error:', syncDetails.lastError)
              }
              if (isOnlineAuth) {
                void syncService.syncAll()
              }
            }}
            aria-label={`Sync status: ${syncLabel}`}
          >
            {syncLabel}
          </button>
        ) : null}

        {action && onAction && (
          <button
            type="button"
            className="sm-header-chip sm-header-chip--white"
            onClick={onAction}
            aria-label={action}
          >
            {action}
          </button>
        )}
      </div>
    </header>
  )
}

export default Header
