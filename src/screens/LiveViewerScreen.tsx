import { useState, useEffect } from 'react'
import { InningsCharts } from '../components/scoring/InningsCharts.tsx'
import {
  BallPip,
  BallPipRow,
  BottomSheet,
  Card,
  FlipDigits,
  HeroCard,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  StatusChip,
  TextField,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { LiveMatchSnapshot } from '../types/match.ts'
import { createLiveBroadcastChannel, decodeLiveMatchFromUrl } from '../services/liveShareService.ts'
import { subscribeToCloudLiveMatch } from '../services/liveStreamCloudService.ts'

export interface LiveViewerScreenProps {
  initialSnapshot: LiveMatchSnapshot | null
  cloudShareCode?: string | null
  onExit: () => void
}

function pipStateForLabel(label: string, legal: boolean): 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra' {
  const upper = label.toUpperCase()
  if (upper.includes('W') && !upper.includes('WD')) return 'wicket'
  if (!legal || upper.includes('WD') || upper.includes('NB')) return 'extra'
  if (label === '4') return 'four'
  if (label === '6') return 'six'
  if (label === '0' || label === '·') return 'dot'
  return 'run'
}

export function LiveViewerScreen({
  initialSnapshot,
  cloudShareCode = null,
  onExit,
}: LiveViewerScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [snapshot, setSnapshot] = useState<LiveMatchSnapshot | null>(initialSnapshot)
  const [cloudError, setCloudError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [importInput, setImportInput] = useState('')

  useEffect(() => {
    if (!cloudShareCode) return
    const unsubscribe = subscribeToCloudLiveMatch(
      cloudShareCode,
      (updated) => {
        setSnapshot(updated)
        setCloudError(null)
        setLastUpdated(new Date())
      },
      (err) => {
        setCloudError(err)
      },
    )
    return () => unsubscribe()
  }, [cloudShareCode])

  useEffect(() => {
    const channel = createLiveBroadcastChannel((updated) => {
      setSnapshot((prev) => {
        if (
          !prev ||
          updated.id === prev.id ||
          (updated.teamOne === prev.teamOne && updated.teamTwo === prev.teamTwo)
        ) {
          setLastUpdated(new Date())
          return updated
        }
        return prev
      })
    })

    const handleHashChange = () => {
      const decoded = decodeLiveMatchFromUrl()
      if (decoded) {
        setSnapshot(decoded)
        setLastUpdated(new Date())
      }
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => {
      channel.close()
      window.removeEventListener('hashchange', handleHashChange)
    }
  }, [])

  if (!snapshot) {
    return (
      <ScreenShell surface={browsingSurface} focus>
        <PageHeader
          title={cloudShareCode ? `Live · ${cloudShareCode}` : 'Live Spectator'}
          onBack={onExit}
        />
        <Card className="sw-stack" style={{ gap: '12px', textAlign: 'center', padding: '28px 18px' }}>
          {cloudError ? (
            <>
              <span style={{ color: 'var(--surface-accent)', fontSize: '14px', fontWeight: 600 }}>
                {cloudError}
              </span>
              <PrimaryButton variant="secondary" onClick={onExit}>
                Back to ScoreMate
              </PrimaryButton>
            </>
          ) : (
            <span className="sw-caption">
              Connecting to live match stream {cloudShareCode ? `(${cloudShareCode})` : ''}…
            </span>
          )}
        </Card>
      </ScreenShell>
    )
  }

  const score = snapshot.score
  const battingTeam =
    snapshot.inningsNumber === 1
      ? snapshot.firstBattingHome
        ? snapshot.teamOne
        : snapshot.teamTwo
      : snapshot.firstBattingHome
        ? snapshot.teamTwo
        : snapshot.teamOne

  const overs = snapshot.overs
  const overNumber = Math.floor(score.balls / 6)
  const ballNumber = score.balls % 6
  const crrOrRrrLabel = snapshot.target && !score.inningsComplete ? 'RRR' : 'CRR'
  const crrOrRrrValue =
    snapshot.target && !score.inningsComplete && score.balls < overs * 6
      ? (Math.max(0, snapshot.target - score.runs) / ((overs * 6 - score.balls) / 6)).toFixed(2)
      : score.balls
        ? (score.runs / (score.balls / 6)).toFixed(2)
        : '0.00'

  function handleManualUpdate() {
    if (!importInput.trim()) return
    const decoded = decodeLiveMatchFromUrl(importInput.trim())
    if (decoded) {
      setSnapshot(decoded)
      setLastUpdated(new Date())
      setShowImportDialog(false)
      setImportInput('')
    } else {
      window.alert('Invalid live match link. Please paste a valid ScoreMate live URL.')
    }
  }

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader
        title={`${snapshot.teamOne} v ${snapshot.teamTwo}`}
        onBack={onExit}
        right={<StatusChip status={cloudError ? 'offline' : 'synced'} />}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="sw-micro" style={{ color: cloudError ? 'var(--surface-accent)' : 'var(--surface-win)' }}>
          {cloudError ? 'Stream offline' : 'Live spectator'}
        </span>
        <span className="sw-caption tabular-nums">
          Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
      </div>

      {cloudError && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: '14px',
            border: '1.5px solid var(--surface-accent)',
            color: 'var(--surface-accent)',
            fontSize: '12px',
            fontWeight: 600,
          }}
        >
          {cloudError}
        </div>
      )}

      {/* Navy Hero Scoreboard */}
      <HeroCard className="sw-stack" style={{ gap: '12px' }}>
        <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
          {snapshot.inningsNumber === 1 ? `${battingTeam} · 1st innings` : `${battingTeam} · chase`}
          {snapshot.venue ? ` · ${snapshot.venue}` : ''}
        </span>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <FlipDigits
            value={`${score.runs}/${score.wickets}`}
            ariaLabel={`${score.runs} for ${score.wickets}`}
          />
          <div style={{ textAlign: 'right' }}>
            <span className="sw-display tabular-nums" style={{ fontSize: '26px', color: 'var(--nv-text)', display: 'block' }}>
              {crrOrRrrLabel} {crrOrRrrValue}
            </span>
            <span className="sw-caption tabular-nums" style={{ color: 'var(--nv-muted)' }}>
              {overNumber}.{ballNumber} / {overs} ov
            </span>
          </div>
        </div>

        {score.freeHit && (
          <span
            className="sw-micro"
            style={{
              alignSelf: 'flex-start',
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'var(--ochre)',
              color: 'var(--ochre-ink)',
            }}
          >
            Free hit
          </span>
        )}

        {snapshot.target && !score.inningsComplete && (
          <span className="sw-caption tabular-nums" style={{ color: 'var(--ochre)' }}>
            Need {Math.max(0, snapshot.target - score.runs)} runs from {Math.max(0, overs * 6 - score.balls)} balls
          </span>
        )}
        {score.inningsComplete && (
          <span className="sw-caption" style={{ color: 'var(--nv-muted)' }}>
            Innings complete
          </span>
        )}
      </HeroCard>

      {/* Batters */}
      <Card className="sw-stack" style={{ gap: '8px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>At the crease</span>
        {[score.striker, score.nonStriker?.name ? score.nonStriker : null]
          .filter(Boolean)
          .map((batter, idx) => (
            <div
              key={`${batter!.name}-${idx}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                paddingTop: idx > 0 ? '8px' : 0,
                borderTop: idx > 0 ? '1px solid var(--surface-line)' : 'none',
              }}
            >
              <div>
                <strong style={{ fontSize: '15px' }}>
                  {batter!.name}{idx === 0 ? ' *' : ''}
                </strong>
                <span className="sw-caption" style={{ display: 'block' }}>
                  {batter!.fours}×4 · {batter!.sixes}×6 · SR{' '}
                  {batter!.balls ? ((batter!.runs / batter!.balls) * 100).toFixed(0) : '0'}
                </span>
              </div>
              <span className="sw-display tabular-nums" style={{ fontSize: '24px' }}>
                {batter!.runs} <small style={{ fontSize: '13px', fontFamily: 'var(--font-body)', color: 'var(--surface-muted)' }}>({batter!.balls})</small>
              </span>
            </div>
          ))}
      </Card>

      {/* Bowler & This Over */}
      <Card className="sw-stack" style={{ gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div>
            <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>Bowler</span>
            <strong style={{ fontSize: '15px' }}>{score.bowler.name}</strong>
          </div>
          <span className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
            {score.bowler.wickets ?? 0}/{score.bowler.runs ?? 0}{' '}
            <small style={{ fontSize: '12px', fontFamily: 'var(--font-body)', color: 'var(--surface-muted)' }}>
              ({Math.floor((score.bowler.balls ?? 0) / 6)}.{(score.bowler.balls ?? 0) % 6} ov)
            </small>
          </span>
        </div>

        <BallPipRow ariaLabel="Current over">
          {score.currentOver?.length ? (
            score.currentOver.map((delivery, index) => (
              <BallPip
                key={`${delivery.label}-${index}`}
                label={delivery.label}
                state={pipStateForLabel(delivery.label, delivery.legal)}
              />
            ))
          ) : (
            <span className="sw-caption">No deliveries in this over yet</span>
          )}
        </BallPipRow>
      </Card>

      <InningsCharts
        firstInningsScore={snapshot.firstInningsScore || score}
        secondInningsScore={snapshot.firstInningsScore ? score : null}
        firstTeam={snapshot.teamOne}
        secondTeam={snapshot.teamTwo}
      />

      <div className="sw-stack" style={{ gap: '8px' }}>
        <PrimaryButton variant="secondary" onClick={() => setShowImportDialog(true)}>
          Paste latest live link
        </PrimaryButton>
        <PrimaryButton variant="primary" onClick={onExit}>
          Open full scorer app
        </PrimaryButton>
      </div>

      <BottomSheet
        open={showImportDialog}
        onClose={() => setShowImportDialog(false)}
        title="Paste live link"
      >
        <span className="sw-caption">
          Paste an updated ScoreMate live match URL shared by the scorer:
        </span>
        <TextField
          label="Live match URL"
          placeholder="https://...#live=..."
          value={importInput}
          onChange={(e) => setImportInput(e.target.value)}
        />
        <div className="sw-stack" style={{ gap: '8px' }}>
          <PrimaryButton variant="primary" onClick={handleManualUpdate}>
            Load update
          </PrimaryButton>
          <PrimaryButton variant="ghost" onClick={() => setShowImportDialog(false)}>
            Cancel
          </PrimaryButton>
        </div>
      </BottomSheet>
    </ScreenShell>
  )
}

export default LiveViewerScreen
