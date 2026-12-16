import { useState } from 'react'
import {
  BottomSheet,
  Card,
  Chip,
  PrimaryButton,
  SegmentedControl,
  Stepper,
} from '../ui'
import { isDismissalAllowedOnFreeHit } from '../../services/scoringEngine'
import type {
  BallKind,
  BatterStatusEvent,
  ScoringModal,
  WicketType,
} from '../../types/match'

export interface ScoringSheetProps {
  modal: Exclude<ScoringModal, null>
  addBall: (kind: BallKind, value?: number, label?: string) => void
  close: () => void
  selectWicket: (
    type: WicketType,
    dismissedBatter?: 'striker' | 'nonStriker',
    runsCompleted?: number
  ) => void
  freeHit?: boolean
  strikerName: string
  nonStrikerName: string
  onRetireBatter: (name: string, status?: BatterStatusEvent) => void
}

const PRIMARY_WICKETS: readonly WicketType[] = [
  'Bowled',
  'Caught',
  'LBW',
  'Run Out',
  'Stumped',
  'Hit Wicket',
]

const OTHER_WICKETS: readonly WicketType[] = [
  'Caught Behind',
  'Caught & Bowled',
  'Run Out (Mankaded)',
  'Retired Hurt',
  'Retired Out',
  'Absent',
]

export function ScoringSheet({
  modal,
  addBall,
  close,
  selectWicket,
  freeHit,
  strikerName,
  nonStrikerName,
  onRetireBatter,
}: ScoringSheetProps) {
  const [selectedWicket, setSelectedWicket] = useState<WicketType | null>(null)
  const [dismissedBatter, setDismissedBatter] = useState<'striker' | 'nonStriker'>('striker')
  const [runsCompleted, setRunsCompleted] = useState(0)
  const [extraRuns, setExtraRuns] = useState(
    modal === 'wide' || modal === 'noBall' ? 0 : 1,
  )

  if (modal === 'wicket') {
    const needsBatterChoice =
      selectedWicket === 'Run Out' ||
      selectedWicket === 'Retired Hurt' ||
      selectedWicket === 'Retired Out' ||
      selectedWicket === 'Absent'

    function handleConfirmWicket() {
      if (!selectedWicket) return
      if (selectedWicket === 'Retired Hurt' || selectedWicket === 'Absent') {
        const name = dismissedBatter === 'nonStriker' && nonStrikerName ? nonStrikerName : strikerName
        onRetireBatter(name, selectedWicket)
        return
      }
      if (selectedWicket === 'Run Out') {
        selectWicket('Run Out', dismissedBatter, runsCompleted)
        return
      }
      if (selectedWicket === 'Retired Out') {
        selectWicket('Retired Out', dismissedBatter, 0)
        return
      }
      selectWicket(selectedWicket)
    }

    return (
      <BottomSheet open onClose={close} title="Wicket" titleTone="seam">
        {freeHit && (
          <Card variant="tint-ochre" style={{ padding: '12px 14px' }}>
            <strong style={{ fontSize: '13px', display: 'block' }}>
              Free hit active
            </strong>
            <span style={{ fontSize: '12px' }}>
              Bowler dismissals disabled. Run Out and Retired Out are permitted.
            </span>
          </Card>
        )}

        <div className="sw-stack" style={{ gap: '8px' }}>
          <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
            HOW OUT?
          </span>
          <div className="sw-grid-3">
            {PRIMARY_WICKETS.map((type) => {
              const allowed = !freeHit || isDismissalAllowedOnFreeHit(type)
              const active = selectedWicket === type
              return (
                <Chip
                  key={type}
                  active={active}
                  disabled={!allowed}
                  style={!allowed ? { opacity: 0.35 } : undefined}
                  onClick={() => setSelectedWicket(type)}
                >
                  {type}
                </Chip>
              )
            })}
          </div>
          <div className="sw-chip-row" aria-label="More dismissal types">
            {OTHER_WICKETS.map((type) => {
              const allowed = !freeHit || isDismissalAllowedOnFreeHit(type)
              const active = selectedWicket === type
              return (
                <Chip
                  key={type}
                  active={active}
                  disabled={!allowed}
                  style={!allowed ? { opacity: 0.35 } : undefined}
                  onClick={() => setSelectedWicket(type)}
                >
                  {type}
                </Chip>
              )
            })}
          </div>
        </div>

        {needsBatterChoice && (
          <div className="sw-stack" style={{ gap: '8px' }}>
            <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
              WHO IS OUT?
            </span>
            <SegmentedControl
              ariaLabel="Who is out?"
              value={dismissedBatter}
              onChange={setDismissedBatter}
              options={
                nonStrikerName
                  ? [
                      { value: 'striker', label: strikerName },
                      { value: 'nonStriker', label: nonStrikerName },
                    ]
                  : [{ value: 'striker', label: strikerName }]
              }
            />
          </div>
        )}

        {selectedWicket === 'Run Out' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
              RUNS COMPLETED
            </span>
            <Stepper
              value={runsCompleted}
              min={0}
              max={4}
              onChange={setRunsCompleted}
              label="Runs completed"
            />
          </div>
        )}

        <PrimaryButton
          variant="primary"
          disabled={!selectedWicket}
          onClick={handleConfirmWicket}
        >
          Confirm wicket
        </PrimaryButton>
      </BottomSheet>
    )
  }

  if (modal === 'runs') {
    return (
      <BottomSheet open onClose={close} title="Extra runs">
        <div className="sw-grid-2">
          <PrimaryButton variant="ink" onClick={() => addBall('runs', 5, '5')}>
            5 runs
          </PrimaryButton>
          <PrimaryButton variant="ink" onClick={() => addBall('runs', 7, '7')}>
            7 runs
          </PrimaryButton>
        </div>
      </BottomSheet>
    )
  }

  const titles: Record<'wide' | 'noBall' | 'bye' | 'legBye', string> = {
    wide: 'Wide ball',
    noBall: 'No ball',
    bye: 'Bye runs',
    legBye: 'Leg bye runs',
  }

  const prefix =
    modal === 'wide'
      ? 'WD'
      : modal === 'noBall'
        ? 'NB'
        : modal === 'bye'
          ? 'B'
          : 'LB'
  const isExtraDelivery = modal === 'wide' || modal === 'noBall'
  const minVal = isExtraDelivery ? 0 : 1
  const quickRuns = isExtraDelivery ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4, 6]

  function submitExtra(runs: number) {
    const label = isExtraDelivery
      ? runs === 0
        ? prefix
        : `${prefix}+${runs}`
      : `${prefix}${runs}`
    addBall(modal, runs, label)
  }

  return (
    <BottomSheet open onClose={close} title={titles[modal]}>
      {modal === 'noBall' && (
        <Card variant="tint-ochre" style={{ padding: '12px 14px' }}>
          <strong style={{ fontSize: '13px' }}>Next ball is a free hit</strong>
        </Card>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <span style={{ fontSize: '14px', fontWeight: 600 }}>
          {modal === 'noBall' ? 'Runs off the bat' : 'Additional runs'}
        </span>
        <Stepper
          value={extraRuns}
          min={minVal}
          max={6}
          onChange={setExtraRuns}
          label="Extra runs"
        />
      </div>

      <div className="sw-chip-row" aria-label="Quick extra runs">
        {quickRuns.map((r) => (
          <Chip
            key={r}
            active={extraRuns === r}
            onClick={() => setExtraRuns(r)}
          >
            {isExtraDelivery ? `${prefix}${r > 0 ? `+${r}` : ''}` : `${r} ${prefix}`}
          </Chip>
        ))}
      </div>

      <PrimaryButton variant="primary" onClick={() => submitExtra(extraRuns)}>
        Add {isExtraDelivery ? `${prefix}${extraRuns > 0 ? ` + ${extraRuns}` : ''}` : `${extraRuns} ${prefix}`}
      </PrimaryButton>
    </BottomSheet>
  )
}

export default ScoringSheet
