import { useState } from 'react'
import {
  Avatar,
  BallPip,
  BallPipRow,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  Dialog,
  EmptyState,
  FlipDigits,
  HeroCard,
  Keypad,
  ListRow,
  PageHeader,
  PrimaryButton,
  RunWorm,
  RunsPerOverChart,
  ScreenShell,
  SearchField,
  SegmentedControl,
  SelectField,
  ShotField,
  Skeleton,
  StatBar,
  StatusChip,
  Stepper,
  TextField,
  Toast,
  Toggle,
  type ShotPoint,
} from '../components/ui'

export function StyleguideScreen({ onExit }: { onExit: () => void }) {
  const [surface, setSurface] = useState<'cream' | 'navy'>('cream')
  const [score, setScore] = useState(86)
  const [chip, setChip] = useState('all')
  const [seg, setSeg] = useState<'Heads' | 'Tails'>('Heads')
  const [toggleOn, setToggleOn] = useState(true)
  const [overs, setOvers] = useState(10)
  const [shot, setShot] = useState<ShotPoint | null>({ x: 76, y: 32 })
  const [sheetOpen, setSheetOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [toastOpen, setToastOpen] = useState(false)

  return (
    <ScreenShell surface={surface} focus>
      <PageHeader
        title="Styleguide"
        onBack={onExit}
        right={<StatusChip status="synced" />}
      />

      <SegmentedControl
        ariaLabel="Preview surface"
        value={surface}
        onChange={setSurface}
        options={[
          { value: 'cream', label: 'Cream surface' },
          { value: 'navy', label: 'Navy (Floodlight)' },
        ]}
      />

      {/* Status chips & Filter chips */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <StatusChip status="synced" />
        <StatusChip status="syncing" />
        <StatusChip status="offline" />
      </div>

      <ChipRow ariaLabel="Filter chips">
        <Chip active={chip === 'all'} onClick={() => setChip('all')}>All</Chip>
        <Chip active={chip === 'top'} onClick={() => setChip('top')}>Top rated</Chip>
        <Chip active={chip === 'pts'} onClick={() => setChip('pts')}>Points &amp; NRR</Chip>
        <Chip mode="badge" tone="ochre">Player of Match</Chip>
      </ChipRow>

      {/* HeroCard + FlipDigits + BallPips + StatBar */}
      <HeroCard className="sw-stack">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
            LSG · CHASING 143
          </span>
          <span className="sw-caption tabular-nums">RRR 15.5</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <FlipDigits value={`${score}/3`} />
          <div style={{ textAlign: 'right' }}>
            <div className="sw-display" style={{ fontSize: '30px', color: 'var(--nv-text)' }}>
              CRR 13.6
            </div>
            <span className="sw-caption">Need 57 off 22</span>
          </div>
        </div>
        <StatBar percent={60} ariaLabel="Chase progress" />
        <BallPipRow>
          <BallPip label="0" state="dot" />
          <BallPip label="1" state="run" />
          <BallPip label="4" state="four" />
          <BallPip label="6" state="six" />
          <BallPip label="W" state="wicket" />
          <BallPip label="Wd" state="extra" />
          <BallPip state="empty" />
        </BallPipRow>
      </HeroCard>

      {/* Card Variants */}
      <div className="sw-grid-2">
        <Card variant="tint-blue" className="sw-stack" style={{ gap: '4px' }}>
          <span className="sw-caption" style={{ color: 'var(--navy)' }}>Host</span>
          <span className="sw-display" style={{ fontSize: '32px' }}>RCB</span>
        </Card>
        <Card variant="tint-ochre" className="sw-stack" style={{ gap: '4px' }}>
          <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>Top Win %</span>
          <span className="sw-display" style={{ fontSize: '32px' }}>58%</span>
        </Card>
      </div>

      <Card variant="dashed-seam" className="sw-stack" style={{ gap: '4px' }}>
        <strong style={{ fontSize: '16px' }}>Start a new match</strong>
        <span className="sw-caption">Dashed seam card variant</span>
      </Card>

      {/* Buttons */}
      <div className="sw-stack">
        <PrimaryButton variant="primary" onClick={() => setScore((s) => s + 4)}>
          Primary (+4 flip)
        </PrimaryButton>
        <PrimaryButton variant="ink" onClick={() => setSheetOpen(true)}>
          Open BottomSheet
        </PrimaryButton>
        <div className="sw-grid-2">
          <PrimaryButton variant="secondary" size="small" onClick={() => setDialogOpen(true)}>
            Open Dialog
          </PrimaryButton>
          <PrimaryButton variant="ghost" size="small" onClick={() => setToastOpen((t) => !t)}>
            Toggle Toast
          </PrimaryButton>
        </div>
        <PrimaryButton disabled>Disabled (40%)</PrimaryButton>
      </div>

      {/* Controls & Inputs */}
      <Card className="sw-stack">
        <SegmentedControl
          ariaLabel="Toss call"
          value={seg}
          onChange={setSeg}
          options={[
            { value: 'Heads', label: 'Heads' },
            { value: 'Tails', label: 'Tails' },
          ]}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600 }}>Free hit on no-ball</span>
          <Toggle checked={toggleOn} onChange={setToggleOn} ariaLabel="Free hit on no-ball" />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600 }}>Overs</span>
          <Stepper value={overs} min={1} max={50} onChange={setOvers} label="Overs" />
        </div>
        <SearchField placeholder="Search teams or players…" />
        <TextField label="Team name" placeholder="Royal Challengers" />
        <TextField label="With error" defaultValue="" error="Team name is required." />
        <SelectField label="Overs per bowler" defaultValue="2">
          <option value="0">Unlimited</option>
          <option value="2">2 overs max</option>
          <option value="4">4 overs max</option>
        </SelectField>
      </Card>

      {/* ListRows + Avatars */}
      <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
        <ListRow
          avatar={<Avatar initials="VK" tone="sand" />}
          title="Virat K."
          caption="RCB · SR 148.2"
          right={412}
          chevron
          onClick={() => {}}
        />
        <ListRow
          avatar={<Avatar initials="JB" tone="blue" />}
          title="Jasprit B."
          caption="MI · Econ 6.1"
          right={24}
          chevron
          onClick={() => {}}
        />
      </Card>

      {/* Navy Keypad + ShotField */}
      <div data-surface="navy" className="sw-hero-card sw-stack">
        <ShotField selected={shot} onSelect={setShot} />
        <Keypad
          onRun={(r) => setScore((s) => s + r)}
          onExtra={() => {}}
          onWicket={() => {}}
          onUndo={() => setScore((s) => Math.max(0, s - 1))}
        />
      </div>

      {/* Charts */}
      <Card className="sw-stack">
        <strong style={{ fontSize: '15px' }}>Run worm</strong>
        <RunWorm
          firstLabel="RCB"
          secondLabel="LSG"
          firstSeries={[8, 19, 31, 44, 58, 72, 89, 108, 125, 142]}
          secondSeries={[10, 22, 35, 48, 62, 74, 86]}
          firstWicketOvers={[3, 7, 9]}
          secondWicketOvers={[2, 5, 6]}
        />
        <hr className="sw-seam-divider" />
        <strong style={{ fontSize: '15px' }}>Runs per over</strong>
        <RunsPerOverChart overs={[8, 11, 12, 13, 14, 14, 17, 19, 17, 17]} />
      </Card>

      {/* Table */}
      <div className="sw-table-wrap">
        <table className="sw-table">
          <thead>
            <tr>
              <th>Team</th>
              <th>P</th>
              <th>W</th>
              <th>L</th>
              <th>NRR</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            <tr className="is-ochre">
              <td>RCB</td>
              <td>10</td>
              <td>7</td>
              <td>3</td>
              <td>+1.240</td>
              <td>14</td>
            </tr>
            <tr>
              <td>LSG</td>
              <td>10</td>
              <td>6</td>
              <td>4</td>
              <td>+0.410</td>
              <td>12</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Loading Skeleton & EmptyState */}
      <Card className="sw-stack">
        <Skeleton width="40%" height={14} />
        <Skeleton width="100%" height={44} />
      </Card>

      <EmptyState
        title="No matches yet"
        description="Start your first street cricket match to track scores and stats."
        actionLabel="Start a match"
        onAction={onExit}
      />

      {toastOpen && <Toast highlight="50*" message="Half-century for Virat!" />}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Wicket"
        titleTone="seam"
      >
        <p className="sw-caption" style={{ margin: 0 }}>
          BottomSheet with 30px top corners, grab handle, Escape close, and focus trap.
        </p>
        <PrimaryButton onClick={() => setSheetOpen(false)}>Confirm wicket</PrimaryButton>
      </BottomSheet>

      <Dialog
        open={dialogOpen}
        title="Leave live match?"
        body="Your match is saved. You can resume from Home at any time."
        primaryLabel="Keep scoring"
        ghostLabel="Leave"
        onPrimary={() => setDialogOpen(false)}
        onClose={() => setDialogOpen(false)}
      />
    </ScreenShell>
  )
}

export default StyleguideScreen
