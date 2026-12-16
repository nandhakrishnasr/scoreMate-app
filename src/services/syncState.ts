export type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'offline'

export interface SyncDetails {
  state: SyncState
  lastSyncedAt: string | null
  lastError: string | null
  matchesSynced: number
  teamsSynced: number
  playersSynced: number
  conflicts: string[]
}

export type SyncStateListener = (state: SyncState, details: SyncDetails) => void

let currentSyncState: SyncState = 'idle'
let lastSyncedAt: string | null = null
let lastError: string | null = null

const listeners = new Set<SyncStateListener>()

export function getSyncState(): SyncState {
  return currentSyncState
}

export function getSyncDetails(): SyncDetails {
  return {
    state: currentSyncState,
    lastSyncedAt,
    lastError,
    matchesSynced: 0,
    teamsSynced: 0,
    playersSynced: 0,
    conflicts: [],
  }
}

function notifyListeners(): void {
  const details = getSyncDetails()
  for (const listener of listeners) {
    try {
      listener(currentSyncState, details)
    } catch {
      // Ignore listener error
    }
  }
}

export function setSyncState(state: SyncState, error: string | null = null): void {
  currentSyncState = state
  if (error) {
    lastError = error
  }
  if (state === 'synced') {
    lastSyncedAt = new Date().toISOString()
    lastError = null
  }
  notifyListeners()
}

export function subscribeSyncState(listener: SyncStateListener): () => void {
  listeners.add(listener)
  listener(currentSyncState, getSyncDetails())
  return () => {
    listeners.delete(listener)
  }
}
