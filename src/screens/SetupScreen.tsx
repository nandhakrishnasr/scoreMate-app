import { useEffect, useMemo, useRef, useState } from 'react'
import { BottomNav } from '../components/common/BottomNav'
import {
  Avatar,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  FlipDigits,
  HeroCard,
  ListRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SearchField,
  SegmentedControl,
  SelectField,
  StatusChip,
  Stepper,
  TextField,
  Toggle,
} from '../components/ui'
import { useMatch } from '../context/MatchContext'
import { useSeamTheme } from '../context/ThemeContext'
import { teamRepository } from '../services/repositories/teamRepository'
import { aggregateTeamStats, getInitials } from '../services/statsService'
import { getSyncState, subscribeSyncState, type SyncState } from '../services/syncState'
import type { Screen } from '../types/match'

export interface SetupScreenProps {
  teamOne: string
  teamTwo: string
  setTeamOne: (value: string) => void
  setTeamTwo: (value: string) => void
  tossCaller: 'host' | 'visitor' | null
  setTossCaller: (value: 'host' | 'visitor' | null) => void
  tossCall: 'Heads' | 'Tails' | null
  setTossCall: (value: 'Heads' | 'Tails' | null) => void
  tossWinner: 'host' | 'visitor' | null
  setTossWinner: (value: 'host' | 'visitor' | null) => void
  decision: 'bat' | 'bowl'
  setDecision: (value: 'bat' | 'bowl') => void
  message: string
  startMatch: () => void
  setScreen: (screen: Screen) => void
  overs?: string
  setOvers?: (value: string) => void
  freeHitOnNoBall?: boolean
  onToggleFreeHit?: () => void
  activeMatchSummary?: {
    teamOne: string
    teamTwo: string
    runs: number
    wickets: number
    oversText: string
  } | null
  onResumeMatch?: () => void
}

const OVER_PRESETS = ['5', '10', '15', '20'] as const

export function SetupScreen(props: SetupScreenProps) {
  const { state: matchState } = useMatch()
  const { browsingSurface } = useSeamTheme()
  const [view, setView] = useState<'home' | 'setup' | 'toss'>('home')
  const [pickingSlot, setPickingSlot] = useState<'host' | 'visitor' | null>(null)
  const [teamQuery, setTeamQuery] = useState('')
  const [customTeamInput, setCustomTeamInput] = useState('')
  const [customOversOpen, setCustomOversOpen] = useState(false)
  const [coinResult, setCoinResult] = useState<'Heads' | 'Tails' | null>(null)
  const [coinFlipping, setCoinFlipping] = useState(false)
  const [targetFace, setTargetFace] = useState<'Heads' | 'Tails'>('Heads')
  const [flipCount, setFlipCount] = useState(0)
  const [tossMessage, setTossMessage] = useState('')
  const [savedTeamNames, setSavedTeamNames] = useState<string[]>([])
  const [syncState, setSyncState] = useState<SyncState>(() => getSyncState())
  const flipTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    void teamRepository
      .listTeams()
      .then((teams) => {
        if (!active) return
        const names = Array.from(
          new Set(teams.map((t) => t.name.trim()).filter(Boolean)),
        ).sort((a, b) => a.localeCompare(b))
        setSavedTeamNames(names)
      })
      .catch(() => {})
    const unsubSync = subscribeSyncState((s) => setSyncState(s))
    return () => {
      active = false
      unsubSync()
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current)
      }
    }
  }, [])

  function flipCoin() {
    if (coinFlipping) return
    if (!props.tossCaller || !props.tossCall) {
      setTossMessage('Choose the caller and their Heads or Tails call first.')
      return
    }
    setTossMessage('')
    const result = Math.random() < 0.5 ? 'Heads' : 'Tails'
    setTargetFace(result)
    setCoinFlipping(true)
    setFlipCount((prev) => prev + 1)
    flipTimerRef.current = window.setTimeout(() => {
      setCoinResult(result)
      props.setTossWinner(
        result === props.tossCall
          ? props.tossCaller
          : props.tossCaller === 'host'
            ? 'visitor'
            : 'host',
      )
      setCoinFlipping(false)
      flipTimerRef.current = null
    }, 900)
  }

  function updateTossCaller(caller: 'host' | 'visitor') {
    props.setTossCaller(caller)
    if (coinResult && props.tossCall) {
      props.setTossWinner(
        coinResult === props.tossCall
          ? caller
          : caller === 'host'
            ? 'visitor'
            : 'host',
      )
    }
  }

  function updateTossCall(call: 'Heads' | 'Tails') {
    props.setTossCall(call)
    if (coinResult && props.tossCaller) {
      props.setTossWinner(
        coinResult === call
          ? props.tossCaller
          : props.tossCaller === 'host'
            ? 'visitor'
            : 'host',
      )
    }
  }

  const completedMatches = matchState.completedMatches
  const teamStats = useMemo(() => aggregateTeamStats(completedMatches), [completedMatches])
  const teamStatByName = useMemo(() => new Map(teamStats.map((t) => [t.name, t])), [teamStats])
  const allTeamNames = useMemo(
    () => Array.from(new Set([...savedTeamNames, ...teamStats.map((t) => t.name)])).sort((a, b) => a.localeCompare(b)),
    [savedTeamNames, teamStats],
  )
  const totalPlayers = useMemo(() => {
    const names = new Set<string>()
    for (const m of completedMatches) {
      for (const inn of [m.firstInningsScore, m.secondInningsScore]) {
        if (!inn) continue
        for (const b of inn.battingStats ?? []) {
          if (b.name?.trim()) names.add(b.name.trim().toLowerCase())
        }
        for (const bw of inn.bowlerStats ?? []) {
          if (bw.name?.trim()) names.add(bw.name.trim().toLowerCase())
        }
      }
    }
    return names.size
  }, [completedMatches])
  const latestMatch = completedMatches[0] ?? null
  const syncStatus: 'synced' | 'syncing' | 'offline' =
    syncState === 'syncing' ? 'syncing' : syncState === 'offline' || syncState === 'error' ? 'offline' : 'synced'

  const hostName = props.teamOne.trim() || 'Choose host'
  const visitorName = props.teamTwo.trim() || 'Choose visitor'
  const bothTeamsSelected = Boolean(props.teamOne.trim() && props.teamTwo.trim())
  const currentOvers = Number(props.overs ?? matchState.overs) || 10
  const playersPerSide = Number(matchState.teamSize) || 11

  /* ------------------------------------------------------------------------ */
  /* S1: HOME / MATCH HUB                                                     */
  /* ------------------------------------------------------------------------ */
  if (view === 'home') {
    return (
      <ScreenShell surface={browsingSurface}>
        <PageHeader
          title="Match day"
          right={<StatusChip status={syncStatus} />}
        />

        {props.activeMatchSummary && props.onResumeMatch && (
          <HeroCard className="sw-stack" style={{ gap: '12px' }}>
            <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
              IN PROGRESS · OVER {props.activeMatchSummary.oversText}
            </span>
            <FlipDigits
              value={`${props.activeMatchSummary.runs}/${props.activeMatchSummary.wickets}`}
              ariaLabel={`${props.activeMatchSummary.runs} for ${props.activeMatchSummary.wickets}`}
            />
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--nv-text)' }}>
              {props.activeMatchSummary.teamOne} v {props.activeMatchSummary.teamTwo}
            </span>
            <PrimaryButton variant="primary" onClick={props.onResumeMatch}>
              Resume scoring
            </PrimaryButton>
          </HeroCard>
        )}

        {completedMatches.length === 0 && !props.activeMatchSummary ? (
          <EmptyState
            title="No matches yet"
            description="Start your first match to track scores, stats, and points."
            actionLabel="Start a new match"
            onAction={() => setView('setup')}
          />
        ) : (
          <>
            <button
              type="button"
              className="sw-start-card"
              onClick={() => setView('setup')}
            >
              <span className="sw-stack" style={{ gap: '3px' }}>
                <strong style={{ fontSize: '17px', fontWeight: 700 }}>
                  Start a new match
                </strong>
                <span className="sw-caption">Teams, toss, overs</span>
              </span>
              <span className="sw-start-card__plus" aria-hidden="true">
                +
              </span>
            </button>

            <div className="sw-grid-3">
              <button
                type="button"
                className="sw-card sw-stack"
                style={{ textAlign: 'left', gap: '6px', cursor: 'pointer' }}
                onClick={() => props.setScreen('teams')}
              >
                <span className="sw-caption">Teams</span>
                <span className="sw-display" style={{ fontSize: '34px' }}>
                  {allTeamNames.length}
                </span>
              </button>
              <button
                type="button"
                className="sw-card sw-stack"
                style={{ textAlign: 'left', gap: '6px', cursor: 'pointer' }}
                onClick={() => props.setScreen('history')}
              >
                <span className="sw-caption">Matches</span>
                <span className="sw-display" style={{ fontSize: '34px' }}>
                  {completedMatches.length}
                </span>
              </button>
              <button
                type="button"
                className="sw-card sw-card--tint-ochre sw-stack"
                style={{ textAlign: 'left', gap: '6px', cursor: 'pointer' }}
                onClick={() => props.setScreen('players')}
              >
                <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>
                  Players
                </span>
                <span className="sw-display" style={{ fontSize: '34px', color: 'var(--ochre-ink)' }}>
                  {totalPlayers}
                </span>
              </button>
            </div>

            {latestMatch && (
              <button
                type="button"
                className="sw-card sw-stack"
                style={{ textAlign: 'left', gap: '8px', cursor: 'pointer' }}
                onClick={() => props.setScreen('history')}
              >
                <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
                  LAST RESULT
                </span>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                  <strong style={{ fontSize: '16px' }}>
                    {latestMatch.teamOne} v {latestMatch.teamTwo}
                  </strong>
                  <span className="sw-display" style={{ fontSize: '20px' }}>
                    {latestMatch.firstInningsScore?.runs ?? 0}/{latestMatch.firstInningsScore?.wickets ?? 0} ·{' '}
                    {latestMatch.secondInningsScore?.runs ?? 0}/{latestMatch.secondInningsScore?.wickets ?? 0}
                  </span>
                </div>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--surface-accent)' }}>
                  {latestMatch.result.winner === 'Match Drawn' || latestMatch.result.winner === 'Match Tied'
                    ? latestMatch.result.winner
                    : `${latestMatch.result.winner} won ${latestMatch.result.margin ? `by ${latestMatch.result.margin}` : ''}`}
                </span>
              </button>
            )}
          </>
        )}

        <BottomNav active="new" setScreen={props.setScreen} />
      </ScreenShell>
    )
  }

  /* ------------------------------------------------------------------------ */
  /* S3: TOSS (no BottomNav, cream surface)                                   */
  /* ------------------------------------------------------------------------ */
  if (view === 'toss') {
    const winnerName =
      props.tossWinner === 'host'
        ? hostName
        : props.tossWinner === 'visitor'
          ? visitorName
          : null

    return (
      <ScreenShell surface="cream" focus>
        <PageHeader
          title="Toss"
          onBack={() => setView('setup')}
          right={
            <span className="sw-status-chip">
              {hostName} v {visitorName}
            </span>
          }
        />

        <div className="sw-coin-stage">
          <button
            type="button"
            key={flipCount}
            className={`sw-coin ${coinFlipping ? 'is-flipping' : ''}`}
            onClick={flipCoin}
            disabled={coinFlipping}
            aria-label="Flip coin"
          >
            {(coinFlipping ? targetFace : coinResult ?? 'Heads')[0]}
          </button>
        </div>

        <Card className="sw-stack" style={{ gap: '8px' }}>
          <span className="sw-caption">Who is calling?</span>
          <SegmentedControl
            ariaLabel="Who is calling?"
            value={props.tossCaller}
            onChange={updateTossCaller}
            options={[
              { value: 'host', label: hostName },
              { value: 'visitor', label: visitorName },
            ]}
          />
        </Card>

        <Card className="sw-stack" style={{ gap: '8px' }}>
          <span className="sw-caption">Call</span>
          <SegmentedControl
            ariaLabel="Toss call"
            value={props.tossCall}
            onChange={updateTossCall}
            options={[
              { value: 'Heads', label: 'Heads' },
              { value: 'Tails', label: 'Tails' },
            ]}
          />
        </Card>

        <PrimaryButton
          variant="secondary"
          onClick={flipCoin}
          disabled={coinFlipping}
        >
          {coinFlipping ? 'Flipping…' : 'Flip the coin'}
        </PrimaryButton>

        {tossMessage && (
          <p style={{ color: 'var(--surface-accent)', fontSize: '13px', fontWeight: 600, margin: 0 }}>
            {tossMessage}
          </p>
        )}

        {winnerName && (
          <HeroCard className="sw-stack" style={{ gap: '12px' }}>
            <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
              TOSS RESULT
            </span>
            <strong className="sw-display" style={{ fontSize: '30px', color: 'var(--nv-text)' }}>
              {winnerName} won the toss
            </strong>
            <span className="sw-caption">Opted to</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <Chip
                active={props.decision === 'bat'}
                tone={props.decision === 'bat' ? 'seam' : undefined}
                onClick={() => props.setDecision('bat')}
              >
                Bat
              </Chip>
              <Chip
                active={props.decision === 'bowl'}
                tone={props.decision === 'bowl' ? 'seam' : undefined}
                onClick={() => props.setDecision('bowl')}
              >
                Bowl
              </Chip>
            </div>
            <PrimaryButton variant="primary" onClick={props.startMatch}>
              Start match
            </PrimaryButton>
          </HeroCard>
        )}

        {!winnerName && (
          <PrimaryButton variant="ink" onClick={props.startMatch}>
            Start match
          </PrimaryButton>
        )}

        {props.message && (
          <p style={{ color: 'var(--surface-accent)', fontSize: '13px', fontWeight: 600, margin: 0 }}>
            {props.message}
          </p>
        )}
      </ScreenShell>
    )
  }

  /* ------------------------------------------------------------------------ */
  /* S2: NEW MATCH / SETUP + P1 TEAM PICKER                                   */
  /* ------------------------------------------------------------------------ */
  const filteredTeamNames = allTeamNames.filter((name) =>
    name.toLowerCase().includes(teamQuery.trim().toLowerCase()),
  )

  function openTeamPicker(slot: 'host' | 'visitor') {
    setPickingSlot(slot)
    setTeamQuery('')
    setCustomTeamInput(slot === 'host' ? props.teamOne : props.teamTwo)
  }

  function applyPickedTeam(name: string) {
    const trimmed = name.trim()
    if (!trimmed || !pickingSlot) return
    if (pickingSlot === 'host') props.setTeamOne(trimmed)
    else props.setTeamTwo(trimmed)
    setPickingSlot(null)
  }

  return (
    <ScreenShell surface={browsingSurface}>
      <PageHeader title="New match" onBack={() => setView('home')} />

      <div className="sw-grid-2">
        <button
          type="button"
          className="sw-picker-tile sw-picker-tile--host"
          onClick={() => openTeamPicker('host')}
        >
          <span className="sw-caption" style={{ color: 'var(--navy)' }}>
            Host
          </span>
          <span className="sw-picker-tile__name">{hostName}</span>
        </button>
        <button
          type="button"
          className="sw-picker-tile sw-picker-tile--visitor"
          onClick={() => openTeamPicker('visitor')}
        >
          <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>
            Visitor
          </span>
          <span className="sw-picker-tile__name">{visitorName}</span>
        </button>
      </div>

      <div className="sw-stack" style={{ gap: '6px' }}>
        <span className="sw-caption">Overs</span>
        <ChipRow ariaLabel="Overs selection">
          {OVER_PRESETS.map((ov) => (
            <Chip
              key={ov}
              active={String(currentOvers) === ov}
              onClick={() => {
                props.setOvers?.(ov)
                matchState.setOvers(ov)
              }}
            >
              {ov}
            </Chip>
          ))}
          <Chip
            active={!OVER_PRESETS.includes(String(currentOvers) as (typeof OVER_PRESETS)[number])}
            onClick={() => setCustomOversOpen(true)}
          >
            {OVER_PRESETS.includes(String(currentOvers) as (typeof OVER_PRESETS)[number])
              ? 'Custom'
              : `${currentOvers} ov`}
          </Chip>
        </ChipRow>
      </div>

      <Card style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '15px', fontWeight: 600 }}>Players per side</span>
        <Stepper
          value={playersPerSide}
          min={2}
          max={15}
          label="Players per side"
          onChange={(n) => matchState.setTeamSize(String(n))}
        />
      </Card>

      <Card className="sw-stack" style={{ gap: '12px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
          RULES
        </span>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '14px', fontWeight: 600 }}>Free hit on no-ball</span>
          <Toggle
            checked={matchState.matchRules.freeHitEnabled}
            ariaLabel="Free hit on no-ball"
            onChange={(checked) =>
              matchState.setMatchRules((prev) => ({ ...prev, freeHitEnabled: checked }))
            }
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '14px', fontWeight: 600 }}>Wide re-bowl</span>
          <Toggle
            checked={matchState.matchRules.reballWide}
            ariaLabel="Wide re-bowl"
            onChange={(checked) =>
              matchState.setMatchRules((prev) => ({ ...prev, reballWide: checked }))
            }
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '14px', fontWeight: 600 }}>Last man stands</span>
          <Toggle
            checked={matchState.lastManBatting}
            ariaLabel="Last man stands"
            onChange={(checked) => matchState.setLastManBatting(checked)}
          />
        </div>
        <SelectField
          label="Overs per bowler"
          value={String(matchState.matchRules.maxOversPerBowler)}
          onChange={(e) =>
            matchState.setMatchRules((prev) => ({
              ...prev,
              maxOversPerBowler: Number(e.target.value) || 0,
            }))
          }
        >
          <option value="0">Unlimited</option>
          <option value="1">1 over max</option>
          <option value="2">2 overs max</option>
          <option value="3">3 overs max</option>
          <option value="4">4 overs max</option>
        </SelectField>
      </Card>

      <PrimaryButton
        variant="primary"
        disabled={!bothTeamsSelected}
        onClick={() => setView('toss')}
      >
        Continue to toss
      </PrimaryButton>

      {/* P1: Team Picker BottomSheet */}
      <BottomSheet
        open={Boolean(pickingSlot)}
        onClose={() => setPickingSlot(null)}
        title={pickingSlot === 'host' ? 'Host team' : 'Visitor team'}
      >
        <SearchField
          placeholder="Search saved teams…"
          value={teamQuery}
          onChange={(e) => setTeamQuery(e.target.value)}
        />
        <div className="sw-stack" style={{ gap: '0', maxHeight: '34vh', overflowY: 'auto' }}>
          {filteredTeamNames.map((name, idx) => {
            const stat = teamStatByName.get(name)
            const winPct = stat ? Math.round((stat.wins / Math.max(1, stat.played)) * 100) : null
            return (
              <ListRow
                key={name}
                avatar={<Avatar initials={getInitials(name)} tone={idx % 2 === 0 ? 'blue' : 'sand'} />}
                title={name}
                caption={stat ? `${stat.played} played` : 'Saved team'}
                right={winPct !== null ? `${winPct}%` : undefined}
                onClick={() => applyPickedTeam(name)}
              />
            )
          })}
        </div>
        <hr className="sw-seam-divider" />
        <TextField
          label="Create or type team name"
          placeholder="e.g. Royal Challengers"
          value={customTeamInput}
          onChange={(e) => setCustomTeamInput(e.target.value)}
        />
        <PrimaryButton
          variant="primary"
          disabled={!customTeamInput.trim()}
          onClick={() => applyPickedTeam(customTeamInput)}
        >
          Use team
        </PrimaryButton>
      </BottomSheet>

      {/* P3: Custom Overs BottomSheet */}
      <BottomSheet
        open={customOversOpen}
        onClose={() => setCustomOversOpen(false)}
        title="Custom overs"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '15px', fontWeight: 600 }}>Overs per innings</span>
          <Stepper
            value={currentOvers}
            min={1}
            max={50}
            label="Overs per innings"
            onChange={(n) => {
              props.setOvers?.(String(n))
              matchState.setOvers(String(n))
            }}
          />
        </div>
        <PrimaryButton variant="primary" onClick={() => setCustomOversOpen(false)}>
          Apply
        </PrimaryButton>
      </BottomSheet>

      <BottomNav active="new" setScreen={props.setScreen} />
    </ScreenShell>
  )
}

export default SetupScreen
