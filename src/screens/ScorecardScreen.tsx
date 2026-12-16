import { useState } from 'react'
import {
  ActionChip,
  Badge,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  HeroCard,
  PageHeader,
  PrimaryButton,
  RunWorm,
  RunsPerOverChart,
  ScreenShell,
  ShotField,
  StatBar,
  type ShotPoint,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import { countMaidens } from '../services/scoringEngine'
import { downloadScorecard } from '../services/exportService'
import type { CricketFieldZone, ScoreState } from '../types/match'

export interface ScorecardScreenProps {
  score: ScoreState
  firstInningsScore: ScoreState | null
  currentTeamName: string
  firstTeamName: string
  overs: number
  onBack: () => void
}

const ZONE_COORDS: Record<CricketFieldZone, { x: number; y: number }> = {
  cover: { x: 82, y: 50 },
  long_off: { x: 74, y: 78 },
  long_on: { x: 26, y: 78 },
  mid_wicket: { x: 18, y: 55 },
  square_leg: { x: 16, y: 42 },
  fine_leg: { x: 30, y: 20 },
  third_man: { x: 70, y: 20 },
  point: { x: 82, y: 36 },
}

function getCumulativeWorm(innings: ScoreState): number[] {
  let acc = 0
  const series = innings.overHistory.map((ov) => {
    acc += ov.runs
    return acc
  })
  if (innings.currentOver.length > 0) {
    acc += innings.currentOver.reduce((s, d) => s + d.runs, 0)
    series.push(acc)
  }
  return series
}

function getRunsPerOver(innings: ScoreState): number[] {
  const arr = innings.overHistory.map((ov) => ov.runs)
  if (innings.currentOver.length > 0) {
    arr.push(innings.currentOver.reduce((s, d) => s + d.runs, 0))
  }
  return arr
}

function getExtrasSummary(innings: ScoreState) {
  const deliveries = [
    ...innings.overHistory.flatMap((ov) => ov.deliveries),
    ...innings.currentOver,
  ]
  const totals = { wides: 0, noBalls: 0, byes: 0, legByes: 0 }
  for (const d of deliveries) {
    if (d.extras) {
      totals.wides += d.extras.wides
      totals.noBalls += d.extras.noBalls
      totals.byes += d.extras.byes
      totals.legByes += d.extras.legByes
    }
  }
  return {
    ...totals,
    total: totals.wides + totals.noBalls + totals.byes + totals.legByes,
  }
}

export function ScorecardScreen({
  score,
  firstInningsScore,
  currentTeamName,
  firstTeamName,
  overs,
  onBack,
}: ScorecardScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const hasTwoInnings = Boolean(firstInningsScore && firstInningsScore !== score)
  const [section, setSection] = useState<'summary' | 'scorecard' | 'wagon' | 'partnerships'>('summary')
  const [selectedInnings, setSelectedInnings] = useState<'first' | 'second'>(
    hasTwoInnings ? 'second' : 'first',
  )
  const [wagonBatter, setWagonBatter] = useState<string>('ALL')
  const [shareOpen, setShareOpen] = useState(false)
  const [shareFormat, setShareFormat] = useState<'story' | 'scorecard' | 'pdf'>('pdf')

  const activeInnings =
    hasTwoInnings && selectedInnings === 'first' ? firstInningsScore! : score
  const activeBatters = activeInnings.battingStats
  const activeBowlers = activeInnings.bowlerStats
  const extras = getExtrasSummary(activeInnings)
  const oversStr = `${Math.floor(activeInnings.balls / 6)}.${activeInnings.balls % 6}`
  const runRate = activeInnings.balls
    ? (activeInnings.runs / (activeInnings.balls / 6)).toFixed(2)
    : '0.00'

  const allBatters = [
    ...(firstInningsScore ? firstInningsScore.battingStats : []),
    ...(hasTwoInnings ? score.battingStats : firstInningsScore ? [] : score.battingStats),
  ]
  const topBatter = [...allBatters].sort((a, b) => b.runs - a.runs)[0] ?? null

  const firstWorm = getCumulativeWorm(firstInningsScore ?? score)
  const secondWorm = hasTwoInnings ? getCumulativeWorm(score) : []
  const rpo = getRunsPerOver(activeInnings)

  const keyMoments: string[] = []
  for (const b of allBatters) {
    if (b.runs >= 50) keyMoments.push(`${b.name} scored ${b.runs} (${b.balls})`)
  }
  for (const fow of activeInnings.fallOfWickets.slice(0, 4)) {
    keyMoments.push(`Wicket ${fow.wicket}: ${fow.batter} out at ${fow.score}`)
  }
  if (keyMoments.length === 0) {
    keyMoments.push(`${currentTeamName} at ${score.runs}/${score.wickets} after ${oversStr} overs`)
  }

  const rawShots = activeInnings.ballTracking ?? []
  const filteredShots: ShotPoint[] = rawShots
    .filter((s) => wagonBatter === 'ALL' || s.batterName === wagonBatter)
    .map((s) => {
      const base = s.zone ? ZONE_COORDS[s.zone] : { x: 50, y: 25 }
      return { x: base.x, y: base.y, runs: s.batterRuns }
    })

  const resultLine =
    hasTwoInnings && firstInningsScore
      ? score.runs > firstInningsScore.runs
        ? `${currentTeamName} won by ${Math.max(1, 10 - score.wickets)} wickets · ${overs} overs`
        : score.runs < firstInningsScore.runs
          ? `${firstTeamName} won by ${firstInningsScore.runs - score.runs} runs · ${overs} overs`
          : `Match tied · ${overs} overs`
      : `${currentTeamName} · ${oversStr} / ${overs} overs`

  function handleExport() {
    void downloadScorecard({
      teamOne: firstTeamName,
      teamTwo: currentTeamName,
      firstBattingHome: true,
      firstInningsScore: firstInningsScore ?? score,
      score: hasTwoInnings ? score : null,
      result: {
        winner:
          hasTwoInnings && firstInningsScore && firstInningsScore.runs > score.runs
            ? firstTeamName
            : currentTeamName,
        margin: `${oversStr} overs`,
      },
    })
    setShareOpen(false)
  }

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader
        title="Match story"
        onBack={onBack}
        right={
          <ActionChip emphasis onClick={() => setShareOpen(true)}>
            Share
          </ActionChip>
        }
      />

      {/* Navy HeroCard */}
      <HeroCard className="sw-stack" style={{ gap: '12px' }}>
        <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--seam-bright)' }}>
          {resultLine}
        </span>

        {hasTwoInnings && firstInningsScore ? (
          <div className="sw-stack" style={{ gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--nv-muted)' }}>
                {firstTeamName}
              </span>
              <span className="sw-display" style={{ fontSize: '44px', color: 'var(--nv-text)' }}>
                {firstInningsScore.runs}/{firstInningsScore.wickets}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--nv-text)' }}>
                {currentTeamName}
              </span>
              <span className="sw-display" style={{ fontSize: '44px', color: 'var(--nv-text)' }}>
                {score.runs}/{score.wickets}
              </span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--nv-text)' }}>
              {currentTeamName}
            </span>
            <span className="sw-display" style={{ fontSize: '44px', color: 'var(--nv-text)' }}>
              {score.runs}/{score.wickets}
            </span>
          </div>
        )}

        {topBatter && (
          <>
            <div style={{ height: '1px', background: 'var(--nv-line)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div className="sw-stack" style={{ gap: '2px' }}>
                <span className="sw-caption">Player of the Match</span>
                <strong style={{ fontSize: '15px', color: 'var(--nv-text)' }}>
                  {topBatter.name}
                </strong>
              </div>
              <Badge tone="ochre">
                {topBatter.runs} ({topBatter.balls})
              </Badge>
            </div>
          </>
        )}
      </HeroCard>

      {/* Section Switcher Chips */}
      <ChipRow ariaLabel="Match story sections">
        <Chip active={section === 'summary'} onClick={() => setSection('summary')}>
          Summary
        </Chip>
        <Chip active={section === 'scorecard'} onClick={() => setSection('scorecard')}>
          Scorecard
        </Chip>
        <Chip active={section === 'wagon'} onClick={() => setSection('wagon')}>
          Wagon wheel
        </Chip>
        <Chip active={section === 'partnerships'} onClick={() => setSection('partnerships')}>
          Partnerships
        </Chip>
      </ChipRow>

      {section === 'summary' && (
        <div className="sw-stack">
          <Card className="sw-stack">
            <strong style={{ fontSize: '15px' }}>Run worm</strong>
            <RunWorm
              firstLabel={firstTeamName}
              secondLabel={hasTwoInnings ? currentTeamName : undefined}
              firstSeries={firstWorm}
              secondSeries={secondWorm}
            />
          </Card>

          <Card className="sw-stack" style={{ gap: '10px' }}>
            <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
              KEY MOMENTS
            </span>
            {keyMoments.map((moment, idx) => (
              <div
                key={idx}
                style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px' }}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: 'var(--surface-accent)',
                    flexShrink: 0,
                  }}
                />
                <span>{moment}</span>
              </div>
            ))}
          </Card>

          {topBatter && (
            <Card variant="tint-ochre" className="sw-stack" style={{ gap: '4px' }}>
              <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>
                Player of the Match
              </span>
              <strong className="sw-display" style={{ fontSize: '30px', color: 'var(--ochre-ink)' }}>
                {topBatter.name}
              </strong>
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ochre-ink)' }}>
                {topBatter.runs} runs off {topBatter.balls} balls ({topBatter.fours} fours, {topBatter.sixes} sixes)
              </span>
            </Card>
          )}

          <PrimaryButton variant="primary" onClick={() => setShareOpen(true)}>
            Share story card
          </PrimaryButton>
        </div>
      )}

      {section === 'scorecard' && (
        <div className="sw-stack">
          {hasTwoInnings && (
            <ChipRow ariaLabel="Switch innings">
              <Chip
                active={selectedInnings === 'first'}
                onClick={() => setSelectedInnings('first')}
              >
                {firstTeamName}
              </Chip>
              <Chip
                active={selectedInnings === 'second'}
                onClick={() => setSelectedInnings('second')}
              >
                {currentTeamName}
              </Chip>
            </ChipRow>
          )}

          {/* Batting Table */}
          <div className="sw-table-wrap">
            <table className="sw-table">
              <thead>
                <tr>
                  <th>Batting</th>
                  <th>R</th>
                  <th>B</th>
                  <th>4s</th>
                  <th>6s</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {activeBatters.map((batter) => (
                  <tr key={batter.name}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{batter.name}</div>
                      <div className="sw-caption" style={{ fontSize: '11px' }}>
                        {batter.out ? batter.dismissal || 'out' : 'not out'}
                      </div>
                    </td>
                    <td><strong>{batter.runs}</strong></td>
                    <td>{batter.balls}</td>
                    <td>{batter.fours}</td>
                    <td>{batter.sixes}</td>
                    <td>{batter.balls ? ((batter.runs / batter.balls) * 100).toFixed(0) : '0'}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <div>Extras</div>
                    <div className="sw-caption" style={{ fontSize: '11px' }}>
                      wd {extras.wides} · nb {extras.noBalls} · b {extras.byes} · lb {extras.legByes}
                    </div>
                  </td>
                  <td colSpan={5}><strong>{extras.total}</strong></td>
                </tr>
                <tr>
                  <td>
                    <div>Total</div>
                    <div className="sw-caption" style={{ fontSize: '11px' }}>
                      {oversStr} overs · RR {runRate}
                    </div>
                  </td>
                  <td colSpan={5}>
                    <span className="sw-display" style={{ fontSize: '20px' }}>
                      {activeInnings.runs}/{activeInnings.wickets}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {activeInnings.fallOfWickets.length > 0 && (
            <Card className="sw-stack" style={{ gap: '6px' }}>
              <span className="sw-caption">Fall of wickets</span>
              <span style={{ fontSize: '13px', lineHeight: 1.45 }}>
                {activeInnings.fallOfWickets
                  .map((f) => `${f.wicket}-${f.score} (${f.batter})`)
                  .join(' · ')}
              </span>
            </Card>
          )}

          {/* Bowling Table */}
          <div className="sw-table-wrap">
            <table className="sw-table">
              <thead>
                <tr>
                  <th>Bowling</th>
                  <th>O</th>
                  <th>M</th>
                  <th>R</th>
                  <th>W</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {activeBowlers.map((bowler) => {
                  const econ = bowler.balls
                    ? (bowler.runs / (bowler.balls / 6)).toFixed(1)
                    : '0.0'
                  return (
                    <tr key={bowler.name}>
                      <td>{bowler.name}</td>
                      <td>
                        {Math.floor(bowler.balls / 6)}.{bowler.balls % 6}
                      </td>
                      <td>{countMaidens(activeInnings, bowler.name)}</td>
                      <td>{bowler.runs}</td>
                      <td style={{ color: bowler.wickets > 0 ? 'var(--surface-accent)' : undefined, fontWeight: 700 }}>
                        {bowler.wickets}
                      </td>
                      <td>{econ}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {rpo.length > 0 && (
            <Card className="sw-stack" style={{ gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '15px' }}>Runs per over</strong>
                <span className="sw-caption tabular-nums">RR {runRate}</span>
              </div>
              <RunsPerOverChart overs={rpo} />
            </Card>
          )}
        </div>
      )}

      {section === 'wagon' && (
        <div className="sw-stack">
          <ChipRow ariaLabel="Filter shots by batter">
            <Chip active={wagonBatter === 'ALL'} onClick={() => setWagonBatter('ALL')}>
              All batters
            </Chip>
            {activeBatters.map((b) => (
              <Chip
                key={b.name}
                active={wagonBatter === b.name}
                onClick={() => setWagonBatter(b.name)}
              >
                {b.name}
              </Chip>
            ))}
          </ChipRow>
          <HeroCard>
            <ShotField
              interactive={false}
              shots={filteredShots}
              label={
                filteredShots.length > 0
                  ? `${filteredShots.length} recorded shots`
                  : 'No shot directions recorded in this innings'
              }
            />
          </HeroCard>
        </div>
      )}

      {section === 'partnerships' && (
        <Card className="sw-stack" style={{ gap: '12px' }}>
          <strong style={{ fontSize: '15px' }}>Active partnership</strong>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: '14px', fontWeight: 600 }}>
              {activeInnings.partnership?.batters.filter(Boolean).join(' & ') ||
                `${activeInnings.striker.name} & ${activeInnings.nonStriker.name}`}
            </span>
            <span className="sw-display" style={{ fontSize: '24px' }}>
              {activeInnings.partnership?.runs ?? 0}{' '}
              <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--surface-muted)' }}>
                ({activeInnings.partnership?.balls ?? 0})
              </span>
            </span>
          </div>
          <StatBar
            percent={Math.min(
              100,
              Math.round(
                ((activeInnings.partnership?.runs ?? 0) / Math.max(1, activeInnings.runs)) * 100,
              ),
            )}
            tone="ochre"
            ariaLabel="Partnership share of total"
          />
        </Card>
      )}

      {/* P10 Share Sheet */}
      <BottomSheet open={shareOpen} onClose={() => setShareOpen(false)} title="Share match">
        <HeroCard className="sw-stack" style={{ gap: '6px', padding: '14px 16px' }}>
          <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
            PREVIEW
          </span>
          <strong className="sw-display" style={{ fontSize: '26px', color: 'var(--nv-text)' }}>
            {firstTeamName} v {currentTeamName}
          </strong>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--seam-bright)' }}>
            {resultLine}
          </span>
        </HeroCard>

        <ChipRow ariaLabel="Share format">
          <Chip active={shareFormat === 'story'} onClick={() => setShareFormat('story')}>
            Story card
          </Chip>
          <Chip active={shareFormat === 'scorecard'} onClick={() => setShareFormat('scorecard')}>
            Full scorecard
          </Chip>
          <Chip active={shareFormat === 'pdf'} onClick={() => setShareFormat('pdf')}>
            PDF
          </Chip>
        </ChipRow>

        <PrimaryButton variant="primary" onClick={handleExport}>
          Share / Save to device
        </PrimaryButton>
      </BottomSheet>
    </ScreenShell>
  )
}

export default ScorecardScreen
