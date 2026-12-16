import { useState } from 'react'
import { InningsCharts } from '../components/scoring/InningsCharts'
import { PosterModal } from '../components/modals/PosterModal'
import {
  Card,
  HeroCard,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SelectField,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { MatchResult, PlayerOfMatch, ScoreState } from '../types/match'
import { downloadScorecard } from '../services/exportService'

export interface ResultScreenProps {
  result: MatchResult
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
  firstInningsScore: ScoreState | null
  score: ScoreState | null
  onPlayerOfMatch: (player: PlayerOfMatch) => void
  onNewMatch: () => void
  onStartSuperOver?: () => void
  onBack?: () => void
}

export function ResultScreen({
  result,
  teamOne,
  teamTwo,
  firstBattingHome,
  firstInningsScore,
  score,
  onPlayerOfMatch,
  onNewMatch,
  onStartSuperOver,
  onBack,
}: ResultScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const firstTeam = firstBattingHome ? teamOne : teamTwo
  const secondTeam = firstBattingHome ? teamTwo : teamOne
  const firstScore = firstInningsScore?.runs ?? 0
  const secondScore = score?.runs ?? 0

  const candidateMap = new Map<
    string,
    { name: string; runs: number; wickets: number; team: string }
  >()
  const addCandidate = (
    name: string,
    team: string,
    runs: number,
    wickets: number,
  ) => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === 'Choose next batter') return
    const key = `${team}::${trimmed}`
    const existing = candidateMap.get(key)
    if (existing) {
      existing.runs += runs
      existing.wickets += wickets
    } else {
      candidateMap.set(key, { name: trimmed, runs, wickets, team })
    }
  }
  for (const player of firstInningsScore?.battingStats ?? []) {
    addCandidate(player.name, firstTeam, player.runs, 0)
  }
  for (const player of score?.battingStats ?? []) {
    addCandidate(player.name, secondTeam, player.runs, 0)
  }
  for (const bowler of firstInningsScore?.bowlerStats ?? []) {
    addCandidate(bowler.name, secondTeam, 0, bowler.wickets)
  }
  for (const bowler of score?.bowlerStats ?? []) {
    addCandidate(bowler.name, firstTeam, 0, bowler.wickets)
  }
  const playerCandidates = Array.from(candidateMap.values()).map((candidate) => {
    const parts: string[] = []
    if (candidate.runs > 0) parts.push(`${candidate.runs} runs`)
    if (candidate.wickets > 0) {
      parts.push(`${candidate.wickets} ${candidate.wickets === 1 ? 'wicket' : 'wickets'}`)
    }
    return {
      ...candidate,
      reason: parts.join(' & ') || '0 runs',
    }
  })
  const manOfMatch = playerCandidates
    .filter((player) => player.runs > 0 || player.wickets > 0)
    .sort(
      (a, b) =>
        b.runs + b.wickets * 20 - (a.runs + a.wickets * 20) ||
        b.wickets - a.wickets ||
        b.runs - a.runs,
    )[0]

  const [selectedPlayer, setSelectedPlayer] = useState(manOfMatch?.name ?? '')
  const [playerOfMatchSaved, setPlayerOfMatchSaved] = useState(false)
  const [showPosterModal, setShowPosterModal] = useState(false)
  const selectedPlayerData =
    playerCandidates.find((player) => player.name === selectedPlayer) ?? manOfMatch

  function handleDownloadScorecard() {
    void downloadScorecard({
      result,
      teamOne,
      teamTwo,
      firstBattingHome,
      firstInningsScore,
      score,
      selectedPlayerData,
    })
  }

  const headline =
    result.winner === 'Match Drawn' || result.winner === 'Match Tied'
      ? result.winner
      : `${result.winner} won`

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader title="Match result" onBack={onBack} />

      {/* Navy Result HeroCard */}
      <HeroCard className="sw-stack" style={{ gap: '12px' }}>
        <span className="sw-micro" style={{ color: 'var(--seam-bright)' }}>
          MATCH COMPLETE
        </span>
        <div>
          <strong className="sw-display" style={{ fontSize: '40px', color: 'var(--nv-text)', display: 'block' }}>
            {headline}
          </strong>
          {result.margin && (
            <span className="sw-caption" style={{ fontSize: '14px' }}>
              by {result.margin}
            </span>
          )}
        </div>

        <div style={{ height: '1px', background: 'var(--nv-line)' }} />

        <div className="sw-stack" style={{ gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--nv-text)' }}>
              {firstTeam}
            </span>
            <span className="sw-display" style={{ fontSize: '28px', color: 'var(--nv-text)' }}>
              {firstScore}/{firstInningsScore?.wickets ?? 0}{' '}
              <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--nv-muted)', fontWeight: 500 }}>
                ({firstInningsScore ? `${Math.floor(firstInningsScore.balls / 6)}.${firstInningsScore.balls % 6}` : '0.0'} ov)
              </span>
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--nv-text)' }}>
              {secondTeam}
            </span>
            <span className="sw-display" style={{ fontSize: '28px', color: 'var(--nv-text)' }}>
              {secondScore}/{score?.wickets ?? 0}{' '}
              <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--nv-muted)', fontWeight: 500 }}>
                ({score ? `${Math.floor(score.balls / 6)}.${score.balls % 6}` : '0.0'} ov)
              </span>
            </span>
          </div>
        </div>
      </HeroCard>

      {result.winner === 'Match Tied' && onStartSuperOver && (
        <Card variant="dashed-seam" className="sw-stack" style={{ gap: '8px' }}>
          <span className="sw-micro" style={{ color: 'var(--surface-accent)' }}>
            TIE-BREAKER
          </span>
          <strong style={{ fontSize: '16px' }}>Scores are level — play a Super Over</strong>
          <span className="sw-caption">1 over per side · 2 wickets max · {secondTeam} bats first.</span>
          <PrimaryButton variant="primary" onClick={onStartSuperOver}>
            Play Super Over
          </PrimaryButton>
        </Card>
      )}

      {/* Suggested Player of the Match (Ochre Highlight Card) */}
      {manOfMatch && (
        <Card variant="tint-ochre" className="sw-stack" style={{ gap: '4px' }}>
          <span className="sw-micro" style={{ color: 'var(--ochre-ink)' }}>
            SUGGESTED PLAYER OF THE MATCH
          </span>
          <strong className="sw-display" style={{ fontSize: '30px', color: 'var(--ochre-ink)' }}>
            {manOfMatch.name}
          </strong>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ochre-ink)' }}>
            {manOfMatch.team} · {manOfMatch.reason}
          </span>
        </Card>
      )}

      {/* Player of the Match Picker */}
      {playerCandidates.length > 0 && (
        <Card className="sw-stack" style={{ gap: '10px' }}>
          <SelectField
            label="Player of the Match"
            value={selectedPlayer}
            onChange={(event) => {
              setSelectedPlayer(event.target.value)
              setPlayerOfMatchSaved(false)
            }}
          >
            {playerCandidates
              .filter((player) => player.runs > 0 || player.wickets > 0)
              .map((player) => (
                <option key={`${player.team}-${player.name}`} value={player.name}>
                  {player.name} · {player.reason}
                </option>
              ))}
          </SelectField>
          {selectedPlayerData && (
            <PrimaryButton
              variant="ink"
              size="small"
              onClick={() => {
                onPlayerOfMatch({
                  name: selectedPlayerData.name,
                  team: selectedPlayerData.team,
                  reason: selectedPlayerData.reason,
                })
                setPlayerOfMatchSaved(true)
              }}
            >
              {playerOfMatchSaved ? 'Player of the Match saved' : 'Save Player of the Match'}
            </PrimaryButton>
          )}
        </Card>
      )}

      {/* Analytics Charts */}
      <InningsCharts
        firstInningsScore={firstInningsScore}
        secondInningsScore={score}
        firstTeam={firstTeam}
        secondTeam={secondTeam}
      />

      {/* Action Buttons */}
      <div className="sw-stack" style={{ gap: '8px' }}>
        <PrimaryButton variant="primary" onClick={handleDownloadScorecard}>
          Download scorecard PDF
        </PrimaryButton>
        <PrimaryButton variant="secondary" onClick={() => setShowPosterModal(true)}>
          Share match posters
        </PrimaryButton>
        <PrimaryButton variant="ghost" onClick={onNewMatch}>
          New match
        </PrimaryButton>
      </div>

      <PosterModal
        isOpen={showPosterModal}
        onClose={() => setShowPosterModal(false)}
        result={result}
        teamOne={teamOne}
        teamTwo={teamTwo}
        firstBattingHome={firstBattingHome}
        firstInningsScore={firstInningsScore}
        score={score}
        playerOfMatch={
          selectedPlayerData
            ? {
                name: selectedPlayerData.name,
                team: selectedPlayerData.team,
                reason: selectedPlayerData.reason,
              }
            : null
        }
      />
    </ScreenShell>
  )
}

export default ResultScreen
