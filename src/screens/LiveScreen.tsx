import { useState, useEffect, useMemo, useRef } from 'react'
import { SelectionSheet } from '../components/common/SelectionSheet'
import { ScoringSheet } from '../components/scoring/ScoringSheet'
import { ShotTrackerModal } from '../components/scoring/ShotTrackerModal'
import { LiveShareModal } from '../components/modals/LiveShareModal'
import { EditLiveSquadModal } from '../components/modals/EditLiveSquadModal'
import {
  BallPip,
  BallPipRow,
  BottomSheet,
  Dialog,
  FlipDigits,
  HeroCard,
  Keypad,
  ListRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  ShotField,
  StatBar,
  Toast,
  type BallPipState,
  type ShotPoint,
} from '../components/ui'
import { hasBowlerReachedQuota } from '../services/scoringEngine'
import { useMatch } from '../context/MatchContext'
import { createLiveBroadcastChannel } from '../services/liveShareService'
import type {
  ScoreState,
  Screen,
  SquadPlayer,
  CricketFieldZone,
  PitchDeliveryLength,
  LiveMatchSnapshot,
} from '../types/match'

export interface LiveScreenProps {
  score: ScoreState
  firstInningsScore?: ScoreState | null
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
  overs: number
  overNumber: number
  ballNumber: number
  inningsNumber: 1 | 2
  target: number | null
  maxBalls: number
  battingRoster: SquadPlayer[]
  bowlingRoster: SquadPlayer[]
  milestone: string
  shareImage: string | null
  shareLiveUpdate: () => void
  cloudShareCode?: string | null
  cloudStreamError?: string | null
  onToggleCloudLive?: (snapshot: LiveMatchSnapshot) => void
  onPublishCloudSnapshot?: (snapshot: LiveMatchSnapshot) => void
  setScreen: (screen: Screen) => void
  onEndMatch: () => void
  onLeaveMatch: () => void
  endMatchPending: boolean
  onEndMatchPendingChange: (value: boolean) => void
  isEndingMatch: boolean
  endMatchError: string | null
  isFinishing: boolean
  finishError: string | null
  onRetryFinishMatch: () => void
}

function pointToZone(pt: ShotPoint): CricketFieldZone {
  const dx = pt.x - 50
  const dy = pt.y - 50
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI
  if (deg >= -22.5 && deg < 22.5) return 'cover'
  if (deg >= 22.5 && deg < 67.5) return 'long_off'
  if (deg >= 67.5 && deg < 112.5) return 'long_on'
  if (deg >= 112.5 && deg < 157.5) return 'mid_wicket'
  if (deg >= 157.5 || deg < -157.5) return 'square_leg'
  if (deg >= -157.5 && deg < -112.5) return 'fine_leg'
  if (deg >= -112.5 && deg < -67.5) return 'third_man'
  return 'point'
}

export function LiveScreen({
  score,
  firstInningsScore = null,
  teamOne,
  teamTwo,
  firstBattingHome,
  overs,
  overNumber,
  ballNumber,
  inningsNumber,
  target,
  milestone,
  shareImage,
  shareLiveUpdate,
  cloudShareCode = null,
  cloudStreamError = null,
  onToggleCloudLive,
  onPublishCloudSnapshot,
  setScreen,
  maxBalls,
  battingRoster,
  bowlingRoster,
  onEndMatch,
  onLeaveMatch,
  endMatchPending,
  onEndMatchPendingChange,
  isEndingMatch,
  endMatchError,
  isFinishing,
  finishError,
  onRetryFinishMatch,
}: LiveScreenProps) {
  const { scoring, state: matchState } = useMatch()

  const [trackShots, setTrackShots] = useState(() => {
    try {
      return localStorage.getItem('scoreMate_track_shots') === 'true'
    } catch {
      return false
    }
  })
  const [selectedShot, setSelectedShot] = useState<ShotPoint | null>(null)
  const [pendingShot, setPendingShot] = useState<{
    runs: number
    label?: string
  } | null>(null)
  const [shareLiveOpen, setShareLiveOpen] = useState(false)
  const [editSquadsOpen, setEditSquadsOpen] = useState(false)
  const [overflowOpen, setOverflowOpen] = useState(false)
  const [batterSheetOpen, setBatterSheetOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const currentSnapshot = useMemo<LiveMatchSnapshot>(() => {
    return {
      version: 1,
      id: `${teamOne}-${teamTwo}-${overs}`,
      teamOne,
      teamTwo,
      overs,
      inningsNumber,
      firstBattingHome,
      score,
      firstInningsScore,
      target,
      timestamp: new Date().toISOString(),
    }
  }, [teamOne, teamTwo, overs, inningsNumber, firstBattingHome, score, firstInningsScore, target])

  const broadcastChannelRef = useRef<ReturnType<typeof createLiveBroadcastChannel> | null>(null)

  useEffect(() => {
    const channel = createLiveBroadcastChannel()
    broadcastChannelRef.current = channel
    return () => {
      channel.close()
      broadcastChannelRef.current = null
    }
  }, [])

  useEffect(() => {
    broadcastChannelRef.current?.broadcast(currentSnapshot)
  }, [currentSnapshot])

  useEffect(() => {
    onPublishCloudSnapshot?.(currentSnapshot)
  }, [currentSnapshot, onPublishCloudSnapshot])

  // Screen Wake Lock while scoring
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> }
    }
    if (nav.wakeLock?.request) {
      void nav.wakeLock
        .request('screen')
        .then((s) => {
          sentinel = s
        })
        .catch(() => {})
    }
    return () => {
      void sentinel?.release().catch(() => {})
    }
  }, [])

  function triggerHaptic(pattern: number | number[]) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern)
      }
    } catch {
      // Haptics unsupported
    }
  }

  function handleScoreRuns(run: number) {
    triggerHaptic(run >= 4 ? [15, 20, 15] : 10)
    const label = run === 4 ? '4' : run === 6 ? '6' : undefined
    setAnnouncement(
      `${run === 0 ? 'Dot ball' : run === 4 ? 'Four runs' : run === 6 ? 'Six runs' : `${run} runs`}. ${score.runs + run} for ${score.wickets}.`,
    )
    if (selectedShot) {
      scoring.addBall('runs', run, label, undefined, {
        zone: pointToZone(selectedShot),
        length: 'good_length',
      })
      setSelectedShot(null)
    } else if (trackShots) {
      setPendingShot({ runs: run, label })
    } else {
      scoring.addBall('runs', run, label)
    }
  }

  const inningsOver = score.balls >= maxBalls || score.inningsComplete
  const battingTeam =
    inningsNumber === 1
      ? firstBattingHome
        ? teamOne
        : teamTwo
      : firstBattingHome
        ? teamTwo
        : teamOne
  const availableBatters = battingRoster.filter(
    (player) =>
      player.name !== score.striker.name &&
      player.name !== score.nonStriker.name &&
      !score.dismissedBatters.includes(player.name),
  )
  const maxOversPerBowler = matchState.matchRules?.maxOversPerBowler ?? 0
  const activeBatters = new Set(
    [score.striker.name, score.nonStriker.name]
      .filter(Boolean)
      .map((n) => n.trim().toLowerCase()),
  )
  const nonBattingBowlers = bowlingRoster.filter(
    (player) => !activeBatters.has(player.name.trim().toLowerCase()),
  )
  const nonConsecutiveBowlers = nonBattingBowlers.filter(
    (player) => player.name !== score.bowler.name,
  )
  const quotaEligibleBowlers = nonConsecutiveBowlers.filter(
    (player) => !hasBowlerReachedQuota(score, player.name, maxOversPerBowler),
  )
  const availableBowlers =
    quotaEligibleBowlers.length > 0
      ? quotaEligibleBowlers
      : nonConsecutiveBowlers.length > 0
        ? nonConsecutiveBowlers
        : nonBattingBowlers

  const crr = score.balls ? (score.runs / (score.balls / 6)).toFixed(1) : '0.0'
  const runsNeeded = target ? Math.max(0, target - score.runs) : null
  const ballsRemaining = Math.max(0, maxBalls - score.balls)
  const rrr =
    target && !score.inningsComplete && ballsRemaining > 0
      ? (Math.max(0, target - score.runs) / (ballsRemaining / 6)).toFixed(1)
      : null
  const progressPct = target
    ? Math.min(100, Math.round((score.runs / Math.max(1, target)) * 100))
    : Math.min(100, Math.round((score.balls / Math.max(1, maxBalls)) * 100))

  const lastOverRuns =
    score.overHistory.length > 0
      ? score.overHistory[score.overHistory.length - 1].runs
      : null
  const legalInOver = score.currentOver.filter((d) => d.legal).length
  const emptyPipsCount = Math.max(0, 6 - legalInOver)

  const partnershipRuns = score.partnership?.runs ?? 0
  const partnershipBalls = score.partnership?.balls ?? 0
  const partnershipPct = Math.min(
    100,
    Math.round((partnershipRuns / Math.max(1, score.runs)) * 100),
  )
  const bowlerOvers = `${Math.floor(score.bowler.balls / 6)}.${score.bowler.balls % 6}`
  const milestoneNum = milestone ? milestone.match(/(\d+)/)?.[1] : undefined

  return (
    <ScreenShell surface="navy" focus className="sw-shell--live">
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {milestone && (
        <Toast variant="milestone" highlight={milestoneNum} message={milestone} />
      )}
      {!milestone && score.freeHit && (
        <Toast variant="free-hit" message="Free hit active on next delivery" />
      )}

      <PageHeader
        title={`${teamOne} v ${teamTwo}`}
        onBack={onLeaveMatch}
        right={
          <>
            <button
              type="button"
              className="sw-status-chip tabular-nums"
              onClick={() => setScreen('scorecard')}
            >
              {overNumber}.{ballNumber} / {overs} ov
            </button>
            <button
              type="button"
              className="sw-back-btn"
              aria-label="Match actions"
              onClick={() => setOverflowOpen(true)}
            >
              ···
            </button>
          </>
        }
      />

      <div className="sw-live-grid">
        {/* LEFT COLUMN (Scoreboard, Over, Players, Partnership) */}
        <div className="sw-live-col">
          {/* Scoreboard Card */}
          <HeroCard className="sw-stack" style={{ gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
                {target
                  ? `${battingTeam} · CHASING ${target}`
                  : `${battingTeam} · BATTING`}
              </span>
              {score.freeHit ? (
                <span className="sw-free-hit-badge">FREE HIT</span>
              ) : rrr ? (
                <span className="sw-caption tabular-nums">RRR {rrr}</span>
              ) : null}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <FlipDigits
                value={`${score.runs}/${score.wickets}`}
                ariaLabel={`${score.runs} for ${score.wickets}`}
              />
              <div style={{ textAlign: 'right' }}>
                <div className="sw-display" style={{ fontSize: '30px', color: 'var(--nv-text)' }}>
                  CRR {crr}
                </div>
                <span className="sw-caption tabular-nums">
                  {runsNeeded !== null && !score.inningsComplete
                    ? `NEED ${runsNeeded} OFF ${ballsRemaining}`
                    : `${overNumber}.${ballNumber} / ${overs} overs`}
                </span>
              </div>
            </div>

            <StatBar percent={progressPct} ariaLabel="Innings progress" />
          </HeroCard>

          {/* Over Card */}
          <HeroCard className="sw-stack" style={{ gap: '10px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
                THIS OVER
              </span>
              <span className="sw-caption tabular-nums">
                {lastOverRuns !== null ? `LAST OVER ${lastOverRuns}` : 'OVER 1'}
              </span>
            </div>
            <BallPipRow>
              {score.currentOver.map((delivery, index) => {
                const isWicket = Boolean(delivery.wicket || delivery.label === 'W')
                const isSix = delivery.batterRuns === 6 || delivery.label === '6'
                const isFour = delivery.batterRuns === 4 || delivery.label === '4'
                const state: BallPipState = isWicket
                  ? 'wicket'
                  : !delivery.legal
                    ? 'extra'
                    : isSix
                      ? 'six'
                      : isFour
                        ? 'four'
                        : delivery.runs === 0
                          ? 'dot'
                          : 'run'
                return (
                  <BallPip
                    key={`${delivery.label}-${index}`}
                    label={delivery.label}
                    state={state}
                  />
                )
              })}
              {Array.from({ length: emptyPipsCount }).map((_, idx) => (
                <BallPip key={`empty-${idx}`} state="empty" />
              ))}
            </BallPipRow>
          </HeroCard>

          {/* Striker & Non-Striker Cards */}
          <div className="sw-grid-2">
            <button
              type="button"
              className="sw-player-card is-striker"
              onClick={() => setBatterSheetOpen(true)}
            >
              <span className="sw-micro" style={{ color: 'var(--seam-bright)' }}>
                STRIKER
              </span>
              <strong
                style={{
                  fontSize: '15px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: '100%',
                }}
              >
                {score.striker.name}
              </strong>
              <span className="sw-display" style={{ fontSize: '24px', color: 'var(--nv-text)' }}>
                {score.striker.runs}{' '}
                <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--nv-muted)', fontWeight: 500 }}>
                  ({score.striker.balls})
                </span>
              </span>
            </button>

            <button
              type="button"
              className="sw-player-card"
              onClick={() => setBatterSheetOpen(true)}
            >
              <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
                NON-STRIKER
              </span>
              <strong
                style={{
                  fontSize: '15px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: '100%',
                }}
              >
                {score.nonStriker.name || '—'}
              </strong>
              <span className="sw-display" style={{ fontSize: '24px', color: 'var(--nv-text)' }}>
                {score.nonStriker.runs}{' '}
                <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--nv-muted)', fontWeight: 500 }}>
                  ({score.nonStriker.balls})
                </span>
              </span>
            </button>
          </div>

          {score.nonStriker.name && (
            <button
              type="button"
              className="sw-btn sw-btn--small sw-btn--full"
              style={{
                background: 'var(--nv-tile)',
                color: 'var(--nv-text)',
                border: '1px solid var(--nv-line)',
                borderRadius: '14px',
                minHeight: '40px',
              }}
              onClick={() => {
                scoring.swapBatters()
                setAnnouncement(`Strike swapped: ${score.nonStriker.name} is now on strike`)
              }}
            >
              ⇄ Swap strike ({score.nonStriker.name} on strike)
            </button>
          )}

          {/* Partnership & Current Bowler Row */}
          <HeroCard className="sw-stack" style={{ gap: '8px', padding: '12px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span className="sw-caption tabular-nums">
                Partnership {partnershipRuns} ({partnershipBalls})
              </span>
              <span className="sw-caption tabular-nums">
                {score.bowler.name} · {bowlerOvers} · {score.bowler.wickets}/{score.bowler.runs}
              </span>
            </div>
            <StatBar percent={partnershipPct} ariaLabel="Partnership share" />
          </HeroCard>
        </div>

        {/* RIGHT COLUMN (Optional ShotField + Keypad + Terminal states) */}
        <div className="sw-live-col">
          {trackShots && (
            <HeroCard style={{ padding: '12px 16px' }}>
              <ShotField
                selected={selectedShot}
                onSelect={setSelectedShot}
                label={
                  selectedShot
                    ? 'Shot direction set — now tap runs'
                    : 'Tap the field for shot direction (optional)'
                }
              />
            </HeroCard>
          )}

          <Keypad
            disabled={inningsOver}
            onRun={handleScoreRuns}
            onExtra={(kind) => scoring.setScoringModal(kind)}
            onWicket={() => {
              triggerHaptic([25, 25, 25])
              scoring.setScoringModal('wicket')
            }}
            onUndo={() => {
              triggerHaptic(12)
              scoring.undo()
            }}
          />

          {isFinishing && (
            <p className="sw-caption" role="status" style={{ textAlign: 'center' }}>
              Saving match result…
            </p>
          )}
          {finishError && (
            <div className="sw-stack" style={{ alignItems: 'center' }}>
              <span style={{ color: 'var(--seam-bright)', fontSize: '13px', fontWeight: 600 }}>
                {finishError}
              </span>
              <PrimaryButton variant="secondary" size="small" fullWidth={false} onClick={onRetryFinishMatch}>
                Try again
              </PrimaryButton>
            </div>
          )}
          {isEndingMatch && (
            <p className="sw-caption" role="status" style={{ textAlign: 'center' }}>
              Ending match…
            </p>
          )}
          {endMatchError && (
            <span style={{ color: 'var(--seam-bright)', fontSize: '13px', textAlign: 'center' }}>
              {endMatchError}
            </span>
          )}
        </div>
      </div>

      {/* P6: Batter Actions Sheet (Swap strike / Retire) */}
      <BottomSheet
        open={batterSheetOpen}
        onClose={() => setBatterSheetOpen(false)}
        title="Batters"
      >
        <PrimaryButton
          variant="ink"
          disabled={inningsOver || !score.nonStriker.name}
          onClick={() => {
            scoring.swapBatters()
            setBatterSheetOpen(false)
          }}
        >
          Swap strike
        </PrimaryButton>
        <PrimaryButton
          variant="secondary"
          disabled={inningsOver}
          onClick={() => {
            setBatterSheetOpen(false)
            scoring.setScoringModal('wicket')
          }}
        >
          Retire batter
        </PrimaryButton>
      </BottomSheet>

      {/* Overflow Menu Sheet */}
      <BottomSheet
        open={overflowOpen}
        onClose={() => setOverflowOpen(false)}
        title="Match options"
      >
        <div className="sw-stack" style={{ gap: '0' }}>
          <ListRow
            title="Edit squads & names"
            caption="Team size, rename players, add common"
            chevron
            onClick={() => {
              setOverflowOpen(false)
              setEditSquadsOpen(true)
            }}
          />
          <ListRow
            title="Full scorecard"
            chevron
            onClick={() => {
              setOverflowOpen(false)
              setScreen('scorecard')
            }}
          />
          <ListRow
            title="Live stream"
            caption={cloudShareCode ? `Active: ${cloudShareCode}` : 'Share live link'}
            chevron
            onClick={() => {
              setOverflowOpen(false)
              setShareLiveOpen(true)
            }}
          />
          <ListRow
            title="Shot field"
            caption={trackShots ? 'Showing inline field' : 'Hidden'}
            right={trackShots ? 'On' : 'Off'}
            onClick={() => {
              const next = !trackShots
              setTrackShots(next)
              try {
                localStorage.setItem('scoreMate_track_shots', String(next))
              } catch {}
            }}
          />
          <ListRow
            title="5 or 7 runs"
            chevron
            onClick={() => {
              setOverflowOpen(false)
              scoring.setScoringModal('runs')
            }}
          />
          {shareImage && (
            <ListRow
              title="Share live update"
              chevron
              onClick={() => {
                setOverflowOpen(false)
                shareLiveUpdate()
              }}
            />
          )}
          <ListRow
            title="End match"
            danger
            onClick={() => {
              setOverflowOpen(false)
              onEndMatchPendingChange(true)
            }}
          />
        </div>
      </BottomSheet>

      <EditLiveSquadModal
        open={editSquadsOpen}
        onClose={() => setEditSquadsOpen(false)}
        teamOne={teamOne}
        teamTwo={teamTwo}
        firstBattingHome={firstBattingHome}
        inningsNumber={inningsNumber}
        score={score}
        firstInningsScore={firstInningsScore}
      />

      {/* P4 Wicket & P5 Extras Sheets */}
      {scoring.scoringModal && (
        <ScoringSheet
          modal={scoring.scoringModal}
          addBall={scoring.addBall}
          close={() => scoring.setScoringModal(null)}
          selectWicket={scoring.selectWicket}
          freeHit={Boolean(score.freeHit)}
          strikerName={score.striker.name}
          nonStrikerName={score.nonStriker.name}
          onRetireBatter={scoring.retireBatter}
        />
      )}

      {scoring.wicketDetails && (
        <SelectionSheet
          title={
            scoring.wicketDetails.type === 'Caught' ||
            scoring.wicketDetails.type === 'Caught Behind'
              ? 'Who took the catch?'
              : scoring.wicketDetails.type === 'Stumped'
                ? 'Who completed the stumping?'
                : 'Who helped with the run out?'
          }
          options={
            scoring.wicketDetails.type === 'Caught' ||
            scoring.wicketDetails.type === 'Caught Behind'
              ? bowlingRoster.filter((player) => player.name !== score.bowler.name)
              : bowlingRoster
          }
          onSelect={scoring.selectWicketHelper}
        />
      )}

      {scoring.nextBatterOpen && (
        <SelectionSheet
          title="Select next batter"
          options={availableBatters}
          onSelect={scoring.chooseNextBatter}
        />
      )}

      {scoring.nextBowlerOpen && (
        <SelectionSheet
          title="Select next bowler"
          options={availableBowlers.length ? availableBowlers : bowlingRoster}
          onSelect={scoring.chooseNextBowler}
        />
      )}

      {pendingShot && (
        <ShotTrackerModal
          isOpen={Boolean(pendingShot)}
          runs={pendingShot.runs}
          isBoundary={pendingShot.runs === 4 || pendingShot.runs === 6}
          isWicket={false}
          batterName={score.striker.name}
          bowlerName={score.bowler.name}
          onClose={() => {
            scoring.addBall('runs', pendingShot.runs, pendingShot.label)
            setPendingShot(null)
          }}
          onSelect={(zone: CricketFieldZone, length: PitchDeliveryLength) => {
            scoring.addBall('runs', pendingShot.runs, pendingShot.label, undefined, {
              zone,
              length,
            })
            setPendingShot(null)
          }}
        />
      )}

      {shareLiveOpen && (
        <LiveShareModal
          isOpen={shareLiveOpen}
          onClose={() => setShareLiveOpen(false)}
          snapshot={currentSnapshot}
          cloudShareCode={cloudShareCode}
          cloudStreamError={cloudStreamError}
          onToggleCloudLive={
            onToggleCloudLive ? () => onToggleCloudLive(currentSnapshot) : undefined
          }
        />
      )}

      <Dialog
        open={endMatchPending}
        title="End this match?"
        body="The match will be marked as abandoned. This cannot be undone."
        primaryLabel="End match"
        ghostLabel="Continue scoring"
        destructive
        onPrimary={onEndMatch}
        onClose={() => onEndMatchPendingChange(false)}
      />
    </ScreenShell>
  )
}

export default LiveScreen
