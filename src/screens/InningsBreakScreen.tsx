import { useState } from 'react'
import { ConfirmModal } from '../components/modals/ConfirmModal'
import {
  Card,
  FlipDigits,
  HeroCard,
  PageHeader,
  PrimaryButton,
  ScreenShell,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { ScoreState } from '../types/match'

export interface InningsBreakScreenProps {
  teamOne: string
  teamTwo: string
  overs: string
  firstBattingHome: boolean
  firstInningsScore: ScoreState
  startSecondInnings: () => void
  onEndMatch?: () => void
}

export function InningsBreakScreen({
  teamOne,
  teamTwo,
  overs,
  firstBattingHome,
  firstInningsScore,
  startSecondInnings,
  onEndMatch,
}: InningsBreakScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [endMatchPending, setEndMatchPending] = useState(false)
  const battingTeam = firstBattingHome ? teamOne : teamTwo
  const chasingTeam = firstBattingHome ? teamTwo : teamOne
  const target = firstInningsScore.runs + 1
  const oversBowled = `${Math.floor(firstInningsScore.balls / 6)}.${firstInningsScore.balls % 6}`
  const totalOvers = Number(overs) || 10
  const reqRate = (target / Math.max(1, totalOvers)).toFixed(2)

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader
        title="Innings break"
        onBack={onEndMatch ? () => setEndMatchPending(true) : undefined}
        right={<span className="sw-status-chip tabular-nums">{overs} ov</span>}
      />

      <HeroCard className="sw-stack" style={{ gap: '12px' }}>
        <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
          FIRST INNINGS COMPLETE · {battingTeam}
        </span>
        <FlipDigits
          value={`${firstInningsScore.runs}/${firstInningsScore.wickets}`}
          ariaLabel={`${firstInningsScore.runs} for ${firstInningsScore.wickets}`}
        />
        <span className="sw-caption tabular-nums">
          {oversBowled} overs bowled
        </span>
      </HeroCard>

      <Card variant="tint-ochre" className="sw-stack" style={{ gap: '6px' }}>
        <span className="sw-micro" style={{ color: 'var(--ochre-ink)' }}>
          CHASE TARGET
        </span>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span className="sw-display" style={{ fontSize: '48px', color: 'var(--ochre-ink)' }}>
            {target}
          </span>
          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--ochre-ink)' }}>
            RRR {reqRate}
          </span>
        </div>
        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ochre-ink)' }}>
          {chasingTeam} need {target} runs to win in {overs} overs
        </span>
      </Card>

      <PrimaryButton variant="primary" onClick={startSecondInnings}>
        Set up {chasingTeam} innings
      </PrimaryButton>

      {onEndMatch && (
        <PrimaryButton
          variant="ghost"
          size="small"
          style={{ borderColor: 'var(--surface-accent)', color: 'var(--surface-accent)' }}
          onClick={() => setEndMatchPending(true)}
        >
          End match
        </PrimaryButton>
      )}

      {endMatchPending && onEndMatch && (
        <ConfirmModal
          title="End this match?"
          message="The match will be marked as abandoned. This cannot be undone."
          confirmLabel="End Match"
          cancelLabel="Continue Match"
          onCancel={() => setEndMatchPending(false)}
          onConfirm={() => {
            setEndMatchPending(false)
            onEndMatch()
          }}
        />
      )}
    </ScreenShell>
  )
}

export default InningsBreakScreen
