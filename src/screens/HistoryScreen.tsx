import { useState, type ChangeEvent } from 'react'
import { BottomNav } from '../components/common/BottomNav'
import {
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  Dialog,
  EmptyState,
  HeroCard,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SelectField,
} from '../components/ui'
import { ScorecardScreen } from './ScorecardScreen'
import { useSeamTheme } from '../context/ThemeContext'
import type { CompletedMatch, Screen } from '../types/match'
import { ACTIVE_MATCH_KEY, COMPLETED_MATCHES_KEY } from '../services/storageService'
import { exportMatchCsv } from '../services/exportService'
import { exportMatchImage } from '../services/posterService'
import { deliverFile } from '../utils/fileDelivery'
import { Capacitor } from '@capacitor/core'
import { PosterModal } from '../components/modals/PosterModal'
import { openDatabase, isIndexedDBAvailable } from '../services/localDatabase'
import { getCurrentUid } from '../services/firebase'
import { STORES } from '../types/database'

export interface HistoryScreenProps {
  matches: CompletedMatch[]
  onBack: () => void
  onImport: (matches: CompletedMatch[]) => void
  setScreen: (screen: Screen) => void
}

function formatMatchResult(winner: string, margin?: string): string {
  if (winner === 'Match Drawn' || winner === 'Match Tied') return winner
  if (!margin) return `${winner} won`
  const trimmed = margin.trim()
  const lower = trimmed.toLowerCase()
  if (lower.startsWith(winner.toLowerCase())) return trimmed
  if (lower.startsWith('won by')) return `${winner} ${trimmed}`
  if (lower.startsWith('by ')) return `${winner} won ${trimmed}`
  return `${winner} won by ${trimmed}`
}

function formatDateHeading(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Earlier'
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function HistoryScreen({
  matches,
  onImport,
  setScreen,
}: HistoryScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [filterChip, setFilterChip] = useState<'all' | 'won' | 'lost'>('all')
  const [teamFilter, setTeamFilter] = useState('ALL')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [posterMatch, setPosterMatch] = useState<CompletedMatch | null>(null)
  const [selectedScorecard, setSelectedScorecard] = useState<CompletedMatch | null>(null)
  const [matchToDelete, setMatchToDelete] = useState<CompletedMatch | null>(null)

  async function confirmDeleteMatch(match: CompletedMatch) {
    setMatchToDelete(null)
    const remaining = matches.filter((m) => m.id !== match.id)
    try {
      localStorage.setItem(COMPLETED_MATCHES_KEY, JSON.stringify(remaining))
    } catch {
      // ignore storage errors
    }
    if (isIndexedDBAvailable()) {
      try {
        const db = await openDatabase()
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORES.MATCHES, 'readwrite')
          tx.objectStore(STORES.MATCHES).delete(match.id)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      } catch {
        // ignore IDB delete warning
      }
    }
    const uid = getCurrentUid()
    if (uid) {
      void import('../services/firestore')
        .then(({ firestoreService }) => firestoreService.deleteMatch(uid, match.id))
        .catch(() => {})
    }
    onImport(remaining)
  }

  const orderedMatches = [...matches].sort((first, second) => {
    const firstTime = Date.parse(first.savedAt)
    const secondTime = Date.parse(second.savedAt)
    return (Number.isNaN(secondTime) ? 0 : secondTime) - (Number.isNaN(firstTime) ? 0 : firstTime)
  })

  const allTeams = Array.from(
    new Set(matches.flatMap((m) => [m.teamOne, m.teamTwo]).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b))

  const filteredMatches = orderedMatches.filter((m) => {
    if (teamFilter !== 'ALL' && m.teamOne !== teamFilter && m.teamTwo !== teamFilter) {
      return false
    }
    if (filterChip === 'won') return m.result.winner === m.teamOne
    if (filterChip === 'lost') return m.result.winner === m.teamTwo
    return true
  })

  const latestMatch = filteredMatches[0] ?? null
  const remainingMatches = filteredMatches.slice(1)

  const groupedByDate = remainingMatches.reduce<Array<{ label: string; items: CompletedMatch[] }>>(
    (groups, match) => {
      const label = formatDateHeading(match.savedAt)
      const existing = groups.find((g) => g.label === label)
      if (existing) existing.items.push(match)
      else groups.push({ label, items: [match] })
      return groups
    },
    [],
  )

  function exportBackup() {
    const payload = { active: localStorage.getItem(ACTIVE_MATCH_KEY), completed: matches }
    const link = document.createElement('a')
    link.download = 'scoremate-backup.json'
    if (Capacitor.isNativePlatform()) {
      void deliverFile({
        filename: 'scoremate-backup.json',
        content: JSON.stringify(payload, null, 2),
        mimeType: 'application/json',
      })
    } else {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      link.href = URL.createObjectURL(blob)
      link.click()
      URL.revokeObjectURL(link.href)
    }
  }

  function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result)) as {
          active?: string | null
          completed?: CompletedMatch[]
        }
        if (payload.active) localStorage.setItem(ACTIVE_MATCH_KEY, payload.active)
        if (payload.completed) {
          localStorage.setItem(COMPLETED_MATCHES_KEY, JSON.stringify(payload.completed))
          localStorage.removeItem('scoremate-localstorage-migrated-v1')
          onImport(payload.completed)
        }
        window.location.reload()
      } catch {
        window.alert('This backup file is not valid.')
      }
    }
    reader.readAsText(file)
  }

  if (selectedScorecard && selectedScorecard.secondInningsScore) {
    const firstTeam = selectedScorecard.firstBattingHome
      ? selectedScorecard.teamOne
      : selectedScorecard.teamTwo
    const secondTeam = selectedScorecard.firstBattingHome
      ? selectedScorecard.teamTwo
      : selectedScorecard.teamOne
    return (
      <ScorecardScreen
        score={selectedScorecard.secondInningsScore}
        firstInningsScore={selectedScorecard.firstInningsScore}
        currentTeamName={secondTeam}
        firstTeamName={firstTeam}
        overs={
          selectedScorecard.firstInningsScore?.maxOvers ||
          Math.max(1, Math.ceil((selectedScorecard.firstInningsScore?.balls ?? 60) / 6))
        }
        onBack={() => setSelectedScorecard(null)}
      />
    )
  }

  return (
    <ScreenShell surface={browsingSurface}>
      <PageHeader
        title="History"
        right={
          <>
            <span className="sw-status-chip tabular-nums">{matches.length}</span>
            <Chip mode="action" onClick={() => setFilterSheetOpen(true)}>
              {teamFilter === 'ALL' ? 'Filter' : teamFilter}
            </Chip>
          </>
        }
      />

      <ChipRow ariaLabel="History result filter">
        <Chip active={filterChip === 'all'} onClick={() => setFilterChip('all')}>
          All
        </Chip>
        <Chip active={filterChip === 'won'} onClick={() => setFilterChip('won')}>
          Won
        </Chip>
        <Chip active={filterChip === 'lost'} onClick={() => setFilterChip('lost')}>
          Lost
        </Chip>
      </ChipRow>

      {filteredMatches.length === 0 ? (
        <EmptyState
          icon="history"
          title="No matches found"
          description={
            matches.length === 0
              ? 'Completed matches will appear here.'
              : 'Try resetting your active filters.'
          }
          actionLabel={matches.length === 0 ? 'Start a match' : 'Reset filters'}
          onAction={() => {
            if (matches.length === 0) setScreen('setup')
            else {
              setFilterChip('all')
              setTeamFilter('ALL')
            }
          }}
        />
      ) : (
        <div className="sw-stack">
          {latestMatch && (() => {
            const firstName = latestMatch.firstBattingHome
              ? latestMatch.teamOne
              : latestMatch.teamTwo
            const secondName = latestMatch.firstBattingHome
              ? latestMatch.teamTwo
              : latestMatch.teamOne
            const firstWon = latestMatch.result.winner === firstName
            const secondWon = latestMatch.result.winner === secondName
            return (
              <HeroCard className="sw-stack" style={{ gap: '12px' }}>
                <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
                  LATEST
                </span>
                <div
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  onClick={() => setSelectedScorecard(latestMatch)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedScorecard(latestMatch)
                    }
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '15px', fontWeight: 600, color: firstWon ? 'var(--nv-text)' : 'var(--nv-muted)' }}>
                      {firstName}
                    </span>
                    <span
                      className="sw-display"
                      style={{
                        fontSize: '26px',
                        color: firstWon || !secondWon ? 'var(--nv-text)' : 'var(--nv-muted)',
                      }}
                    >
                      {latestMatch.firstInningsScore?.runs ?? 0}/{latestMatch.firstInningsScore?.wickets ?? 0}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '15px', fontWeight: 600, color: secondWon ? 'var(--nv-text)' : 'var(--nv-muted)' }}>
                      {secondName}
                    </span>
                    <span
                      className="sw-display"
                      style={{
                        fontSize: '26px',
                        color: secondWon || !firstWon ? 'var(--nv-text)' : 'var(--nv-muted)',
                      }}
                    >
                      {latestMatch.secondInningsScore?.runs ?? 0}/{latestMatch.secondInningsScore?.wickets ?? 0}
                    </span>
                  </div>
                </div>
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--seam-bright)' }}>
                  {formatMatchResult(latestMatch.result.winner, latestMatch.result.margin)}
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <PrimaryButton
                    variant="primary"
                    size="small"
                    fullWidth={false}
                    onClick={() => setPosterMatch(latestMatch)}
                  >
                    Share scorecard
                  </PrimaryButton>
                  <PrimaryButton
                    variant="ghost"
                    size="small"
                    fullWidth={false}
                    onClick={() => exportMatchCsv(latestMatch)}
                  >
                    CSV
                  </PrimaryButton>
                  <PrimaryButton
                    variant="ghost"
                    size="small"
                    fullWidth={false}
                    style={{ color: 'var(--seam-bright)', borderColor: 'var(--nv-line)' }}
                    onClick={() => setMatchToDelete(latestMatch)}
                  >
                    Delete
                  </PrimaryButton>
                </div>
              </HeroCard>
            )
          })()}

          {groupedByDate.map((group) => (
            <div key={group.label} className="sw-stack" style={{ gap: '8px' }}>
              <span
                className="sw-caption"
                style={{
                  position: 'sticky',
                  top: 0,
                  background: 'var(--surface-bg)',
                  padding: '4px 0',
                  zIndex: 2,
                  fontWeight: 700,
                }}
              >
                {group.label}
              </span>
              {group.items.map((match) => (
                <Card key={match.id} className="sw-stack" style={{ gap: '8px' }}>
                  <button
                    type="button"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      textAlign: 'left',
                      width: '100%',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                    onClick={() => setSelectedScorecard(match)}
                  >
                    <span className="sw-stack" style={{ gap: '3px', minWidth: 0 }}>
                      <strong style={{ fontSize: '15px', color: 'var(--surface-text)' }}>
                        {match.teamOne} v {match.teamTwo}
                      </strong>
                      <span className="sw-caption">
                        {formatMatchResult(match.result.winner, match.result.margin)}
                      </span>
                    </span>
                    <span style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span className="sw-display" style={{ fontSize: '20px', display: 'block' }}>
                        {match.firstInningsScore?.runs ?? 0}/{match.firstInningsScore?.wickets ?? 0} ·{' '}
                        {match.secondInningsScore?.runs ?? 0}/{match.secondInningsScore?.wickets ?? 0}
                      </span>
                      <span className="sw-caption tabular-nums">
                        {match.firstInningsScore?.maxOvers ||
                          Math.max(1, Math.ceil((match.firstInningsScore?.balls ?? 0) / 6))}{' '}
                        ov
                      </span>
                    </span>
                  </button>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <Chip mode="action" onClick={() => setPosterMatch(match)}>Poster</Chip>
                    <Chip mode="action" onClick={() => exportMatchCsv(match)}>CSV</Chip>
                    <Chip mode="action" onClick={() => exportMatchImage(match)}>Image</Chip>
                    <Chip
                      mode="action"
                      onClick={() => setMatchToDelete(match)}
                      style={{ color: 'var(--surface-accent)' }}
                    >
                      Delete
                    </Chip>
                  </div>
                </Card>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="sw-grid-2" style={{ marginTop: '4px' }}>
        <PrimaryButton variant="secondary" size="small" onClick={exportBackup}>
          Backup data
        </PrimaryButton>
        <label
          className="sw-btn sw-btn--secondary sw-btn--small sw-btn--full"
          style={{ position: 'relative', overflow: 'hidden' }}
        >
          Import backup
          <input
            type="file"
            accept="application/json"
            onChange={importBackup}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
          />
        </label>
      </div>

      <Dialog
        open={Boolean(matchToDelete)}
        title="Delete match?"
        body={
          matchToDelete
            ? `Permanently delete ${matchToDelete.teamOne} v ${matchToDelete.teamTwo} from this device and cloud sync?`
            : ''
        }
        primaryLabel="Delete match"
        destructive
        onPrimary={() => {
          if (matchToDelete) void confirmDeleteMatch(matchToDelete)
        }}
        onClose={() => setMatchToDelete(null)}
      />

      {/* P9: History Filters BottomSheet */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter history"
      >
        <SelectField
          label="Team"
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
        >
          <option value="ALL">All teams</option>
          {allTeams.map((team) => (
            <option key={team} value={team}>
              {team}
            </option>
          ))}
        </SelectField>
        <div className="sw-stack" style={{ gap: '6px' }}>
          <span className="sw-caption">Result</span>
          <ChipRow ariaLabel="Result filter">
            <Chip active={filterChip === 'all'} onClick={() => setFilterChip('all')}>
              All
            </Chip>
            <Chip active={filterChip === 'won'} onClick={() => setFilterChip('won')}>
              Won
            </Chip>
            <Chip active={filterChip === 'lost'} onClick={() => setFilterChip('lost')}>
              Lost
            </Chip>
          </ChipRow>
        </div>
        <span className="sw-caption tabular-nums">
          {filteredMatches.length} {filteredMatches.length === 1 ? 'match' : 'matches'} found
        </span>
        <div className="sw-grid-2">
          <PrimaryButton
            variant="ghost"
            size="small"
            onClick={() => {
              setTeamFilter('ALL')
              setFilterChip('all')
            }}
          >
            Reset
          </PrimaryButton>
          <PrimaryButton
            variant="primary"
            size="small"
            onClick={() => setFilterSheetOpen(false)}
          >
            Apply
          </PrimaryButton>
        </div>
      </BottomSheet>

      <BottomNav active="history" setScreen={setScreen} />

      {posterMatch && (
        <PosterModal
          isOpen={Boolean(posterMatch)}
          onClose={() => setPosterMatch(null)}
          result={posterMatch.result}
          teamOne={posterMatch.teamOne}
          teamTwo={posterMatch.teamTwo}
          firstBattingHome={posterMatch.firstBattingHome}
          firstInningsScore={posterMatch.firstInningsScore}
          score={posterMatch.secondInningsScore}
          venue={posterMatch.venue}
        />
      )}
    </ScreenShell>
  )
}

export default HistoryScreen
