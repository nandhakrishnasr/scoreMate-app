import { useState, useMemo, useEffect } from 'react'
import type { ScoreState, MatchResult, PlayerOfMatch } from '../../types/match.ts'
import {
  type PosterType,
  extractMilestoneCandidates,
  generatePlayerOfMatchPoster,
  generateMatchSummaryPoster,
  generateMilestonePoster,
  deliverPoster,
  formatOvers,
  formatEconomy,
} from '../../services/posterService.ts'
import { BottomSheet } from '../ui/Overlays.tsx'
import { PrimaryButton, SegmentedControl, SelectField } from '../ui/index.tsx'

export interface PosterModalProps {
  isOpen: boolean
  onClose: () => void
  result: MatchResult
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
  firstInningsScore: ScoreState | null
  score: ScoreState | null // Second innings score
  playerOfMatch?: PlayerOfMatch | null
  venue?: string
}

export function PosterModal({
  isOpen,
  onClose,
  result,
  teamOne,
  teamTwo,
  firstBattingHome,
  firstInningsScore,
  score,
  playerOfMatch,
  venue,
}: PosterModalProps) {
  const [activeTab, setActiveTab] = useState<PosterType>('player_of_match')
  const [isSharing, setIsSharing] = useState(false)
  const [shareFeedback, setShareFeedback] = useState<string | null>(null)

  const firstTeam = firstBattingHome ? teamOne : teamTwo
  const secondTeam = firstBattingHome ? teamTwo : teamOne

  // Extract milestones (50s, 100s, 3+ wickets)
  const milestoneCandidates = useMemo(() => {
    return extractMilestoneCandidates({
      firstInningsScore,
      secondInningsScore: score,
      teamOne,
      teamTwo,
      firstBattingHome,
    })
  }, [firstInningsScore, score, teamOne, teamTwo, firstBattingHome])

  const [selectedMilestoneIndex, setSelectedMilestoneIndex] = useState(0)

  // Compute best player of match candidate if not explicitly saved
  const resolvedPlayerOfMatch = useMemo(() => {
    if (playerOfMatch && playerOfMatch.name) {
      return playerOfMatch
    }
    // Find highest impact player
    const allBatters = [
      ...(firstInningsScore?.battingStats ?? []).map((b) => ({ ...b, team: firstTeam })),
      ...(score?.battingStats ?? []).map((b) => ({ ...b, team: secondTeam })),
    ]
    const allBowlers = [
      ...(firstInningsScore?.bowlerStats ?? []).map((bw) => ({ ...bw, team: secondTeam })),
      ...(score?.bowlerStats ?? []).map((bw) => ({ ...bw, team: firstTeam })),
    ]

    const playerImpacts = new Map<string, { name: string; team: string; points: number; summary: string }>()

    for (const b of allBatters) {
      const cur = playerImpacts.get(b.name) || { name: b.name, team: b.team, points: 0, summary: '' }
      cur.points += b.runs
      if (b.runs > 0) cur.summary = `${b.runs} runs (${b.balls}b)`
      playerImpacts.set(b.name, cur)
    }

    for (const bw of allBowlers) {
      const cur = playerImpacts.get(bw.name) || { name: bw.name, team: bw.team, points: 0, summary: '' }
      cur.points += bw.wickets * 25
      if (bw.wickets > 0) {
        cur.summary = cur.summary ? `${cur.summary} · ${bw.wickets}/${bw.runs}` : `${bw.wickets}/${bw.runs}`
      }
      playerImpacts.set(bw.name, cur)
    }

    const sorted = [...playerImpacts.values()].sort((a, b) => b.points - a.points)
    const top = sorted[0]
    if (top) {
      return {
        name: top.name,
        team: top.team,
        reason: top.summary || 'Outstanding Performance',
      }
    }

    return {
      name: teamOne,
      team: teamOne,
      reason: 'Match Winner',
    }
  }, [playerOfMatch, firstInningsScore, score, firstTeam, secondTeam, teamOne])

  // Generate poster image data URLs on tab or selection change
  const currentPosterDataUrl = useMemo(() => {
    if (!isOpen) return ''

    if (activeTab === 'player_of_match') {
      // Find full player stats
      const firstInningsBatter = firstInningsScore?.battingStats?.find((b) => b.name === resolvedPlayerOfMatch.name)
      const secondInningsBatter = score?.battingStats?.find((b) => b.name === resolvedPlayerOfMatch.name)
      const firstInningsBowler = firstInningsScore?.bowlerStats?.find((b) => b.name === resolvedPlayerOfMatch.name)
      const secondInningsBowler = score?.bowlerStats?.find((b) => b.name === resolvedPlayerOfMatch.name)

      const runs = (firstInningsBatter?.runs ?? 0) + (secondInningsBatter?.runs ?? 0)
      const balls = (firstInningsBatter?.balls ?? 0) + (secondInningsBatter?.balls ?? 0)
      const fours = (firstInningsBatter?.fours ?? 0) + (secondInningsBatter?.fours ?? 0)
      const sixes = (firstInningsBatter?.sixes ?? 0) + (secondInningsBatter?.sixes ?? 0)
      const wickets = (firstInningsBowler?.wickets ?? 0) + (secondInningsBowler?.wickets ?? 0)
      const runsConceded = (firstInningsBowler?.runs ?? 0) + (secondInningsBowler?.runs ?? 0)
      const bowlerBalls = (firstInningsBowler?.balls ?? 0) + (secondInningsBowler?.balls ?? 0)

      return generatePlayerOfMatchPoster({
        matchSummary: {
          teamOne,
          teamTwo,
          winner: result.winner,
          margin: result.margin,
        },
        player: {
          name: resolvedPlayerOfMatch.name,
          team: resolvedPlayerOfMatch.team,
          reason: resolvedPlayerOfMatch.reason,
          runs: runs > 0 ? runs : undefined,
          balls: balls > 0 ? balls : undefined,
          fours: fours > 0 ? fours : undefined,
          sixes: sixes > 0 ? sixes : undefined,
          strikeRate: balls > 0 ? ((runs / balls) * 100).toFixed(1) : undefined,
          wickets: wickets > 0 ? wickets : undefined,
          overs: bowlerBalls > 0 ? formatOvers(bowlerBalls) : undefined,
          runsConceded: wickets > 0 || runsConceded > 0 ? runsConceded : undefined,
          economy: bowlerBalls > 0 ? formatEconomy(runsConceded, bowlerBalls) : undefined,
        },
      })
    }

    if (activeTab === 'match_summary') {
      return generateMatchSummaryPoster({
        teamOne,
        teamTwo,
        firstTeam,
        secondTeam,
        firstInningsScore,
        secondInningsScore: score,
        result,
        venue,
      })
    }

    if (activeTab === 'milestone') {
      const activeMilestone = milestoneCandidates[selectedMilestoneIndex]
      if (!activeMilestone) return ''
      return generateMilestonePoster({
        matchSummary: {
          teamOne,
          teamTwo,
        },
        milestone: activeMilestone,
      })
    }

    return ''
  }, [
    isOpen,
    activeTab,
    resolvedPlayerOfMatch,
    teamOne,
    teamTwo,
    result,
    firstTeam,
    secondTeam,
    firstInningsScore,
    score,
    venue,
    milestoneCandidates,
    selectedMilestoneIndex,
  ])

  useEffect(() => {
    if (shareFeedback) {
      const timer = setTimeout(() => setShareFeedback(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [shareFeedback])

  if (!isOpen) return null

  async function handleShare() {
    if (!currentPosterDataUrl) return
    setIsSharing(true)
    setShareFeedback(null)

    const prefix = activeTab === 'player_of_match'
      ? `potm-${resolvedPlayerOfMatch.name}`
      : activeTab === 'match_summary'
        ? `match-${teamOne}-vs-${teamTwo}`
        : `milestone-${milestoneCandidates[selectedMilestoneIndex]?.name ?? 'star'}`

    const filename = `${prefix}-scoremate-poster.png`

    try {
      await deliverPoster(currentPosterDataUrl, filename)
      setShareFeedback('Poster shared successfully!')
    } catch {
      setShareFeedback('Failed to share poster.')
    } finally {
      setIsSharing(false)
    }
  }

  const tabOptions: { value: PosterType; label: string }[] = [
    { value: 'player_of_match', label: 'Player of Match' },
    { value: 'match_summary', label: 'Match Result' },
    ...(milestoneCandidates.length > 0
      ? [{ value: 'milestone' as const, label: `Milestones (${milestoneCandidates.length})` }]
      : []),
  ]

  return (
    <BottomSheet open={isOpen} onClose={onClose} title="Match posters">
      <div className="sw-stack-sm">
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={tabOptions}
          ariaLabel="Poster type"
        />

        {activeTab === 'milestone' && milestoneCandidates.length > 1 && (
          <SelectField
            id="milestone-select"
            label="Select milestone"
            value={String(selectedMilestoneIndex)}
            onChange={(e) => setSelectedMilestoneIndex(Number(e.target.value))}
          >
            {milestoneCandidates.map((m, idx) => (
              <option key={`${m.name}-${m.value}-${idx}`} value={idx}>
                {m.name} · {m.title} ({m.value} {m.type})
              </option>
            ))}
          </SelectField>
        )}

        <div
          style={{
            borderRadius: 16,
            overflow: 'hidden',
            border: '1px solid var(--line)',
            background: 'var(--navy)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: 220,
          }}
        >
          {currentPosterDataUrl ? (
            <img
              src={currentPosterDataUrl}
              alt="Match Poster Preview"
              style={{ width: '100%', height: 'auto', maxHeight: 360, objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <span style={{ color: '#8FA0BA', fontSize: 13 }}>Generating high-res card…</span>
          )}
        </div>

        {shareFeedback && (
          <div
            role="status"
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--ochre)',
              color: 'var(--ochre-ink)',
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'center',
            }}
          >
            {shareFeedback}
          </div>
        )}

        <div className="sw-stack-xs">
          <PrimaryButton
            variant="primary"
            fullWidth
            onClick={() => void handleShare()}
            disabled={isSharing || !currentPosterDataUrl}
          >
            {isSharing ? 'Preparing…' : 'Share / Download Poster'}
          </PrimaryButton>
          <PrimaryButton variant="ghost" fullWidth onClick={onClose}>
            Close
          </PrimaryButton>
        </div>
      </div>
    </BottomSheet>
  )
}

export default PosterModal
