import { useState } from 'react'
import {
  ActionChip,
  Avatar,
  BottomSheet,
  Card,
  ListRow,
  PrimaryButton,
  SegmentedControl,
  TextField,
  Toggle,
} from '../ui'
import { useMatch } from '../../context/MatchContext'
import { renamePlayerInScore } from '../../services/scoringEngine'
import { getInitials } from '../../services/statsService'
import { validatePlayerName } from '../../utils/validation'
import type { ScoreState, SquadPlayer } from '../../types/match'

export interface EditLiveSquadModalProps {
  open: boolean
  onClose: () => void
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
  inningsNumber: 1 | 2
  score: ScoreState
  firstInningsScore?: ScoreState | null
}

function hasParticipatedInScore(name: string, score: ScoreState | null | undefined): boolean {
  if (!score) return false
  const lower = name.trim().toLowerCase()
  if (
    score.striker.name.trim().toLowerCase() === lower ||
    score.nonStriker.name.trim().toLowerCase() === lower ||
    score.bowler.name.trim().toLowerCase() === lower
  ) {
    return true
  }
  if (score.battingStats.some((b) => b.name.trim().toLowerCase() === lower)) return true
  if (score.bowlerStats.some((b) => b.name.trim().toLowerCase() === lower)) return true
  if (score.dismissedBatters.some((b) => b.trim().toLowerCase() === lower)) return true
  return false
}

export function EditLiveSquadModal({
  open,
  onClose,
  teamOne,
  teamTwo,
  firstBattingHome,
  inningsNumber,
  score,
  firstInningsScore = null,
}: EditLiveSquadModalProps) {
  const { state: matchState } = useMatch()
  const [selectedTeam, setSelectedTeam] = useState<'home' | 'visitor'>('home')
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [addDraft, setAddDraft] = useState('')
  const [addCommon, setAddCommon] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [notice, setNotice] = useState('')

  const homeTeam = teamOne || 'Host Team'
  const visitorTeam = teamTwo || 'Visitor Team'
  const teamLimit = Math.max(2, Number(matchState.teamSize) || 11)
  const isHomeBatting = inningsNumber === 1 ? firstBattingHome : !firstBattingHome

  const currentSquad = selectedTeam === 'home' ? matchState.homePlayers : matchState.visitorPlayers
  const opposingSquad = selectedTeam === 'home' ? matchState.visitorPlayers : matchState.homePlayers

  const minAllowedSize = Math.max(
    2,
    matchState.homePlayers.length,
    matchState.visitorPlayers.length,
    score.wickets + (matchState.lastManBatting ? 1 : 2),
  )

  function syncSquads(nextHome: SquadPlayer[], nextVisitor: SquadPlayer[]) {
    matchState.setHomePlayers(nextHome)
    matchState.setVisitorPlayers(nextVisitor)
    matchState.setBattingRoster(isHomeBatting ? nextHome : nextVisitor)
    matchState.setBowlingRoster(isHomeBatting ? nextVisitor : nextHome)
  }

  function handleAdjustTeamSize(delta: number) {
    const next = Math.max(minAllowedSize, Math.min(15, teamLimit + delta))
    if (next === teamLimit) return
    matchState.setTeamSize(String(next))
    setErrorMsg('')
    setNotice(`Team size updated to ${next} players per team for this match.`)
  }

  function startRename(index: number) {
    setEditingIndex(index)
    setRenameDraft(currentSquad[index]?.name ?? '')
    setErrorMsg('')
    setNotice('')
  }

  function handleSaveRename() {
    if (editingIndex === null) return
    const targetPlayer = currentSquad[editingIndex]
    if (!targetPlayer) return

    const validation = validatePlayerName(
      renameDraft,
      currentSquad,
      opposingSquad,
      editingIndex,
      Boolean(targetPlayer.isCommon),
    )
    if (!validation.isValid) {
      setErrorMsg(validation.error)
      return
    }

    const oldName = targetPlayer.name
    const newName = validation.normalized
    const oldLower = oldName.trim().toLowerCase()

    if (oldName === newName) {
      setEditingIndex(null)
      return
    }

    const renameInList = (list: SquadPlayer[]) =>
      list.map((p) => (p.name.trim().toLowerCase() === oldLower ? { ...p, name: newName } : p))

    const nextHome =
      selectedTeam === 'home' || targetPlayer.isCommon
        ? renameInList(matchState.homePlayers)
        : matchState.homePlayers
    const nextVisitor =
      selectedTeam === 'visitor' || targetPlayer.isCommon
        ? renameInList(matchState.visitorPlayers)
        : matchState.visitorPlayers

    syncSquads(nextHome, nextVisitor)

    // Rename inside current match state ONLY (never touches completedMatches or past history)
    matchState.setScore((cur) => (cur ? renamePlayerInScore(cur, oldName, newName) : cur))
    if (firstInningsScore) {
      matchState.setFirstInningsScore(renamePlayerInScore(firstInningsScore, oldName, newName))
    }
    matchState.setHistory((items) => items.map((snap) => renamePlayerInScore(snap, oldName, newName)))

    if (matchState.openingStriker.trim().toLowerCase() === oldLower) matchState.setOpeningStriker(newName)
    if (matchState.openingNonStriker.trim().toLowerCase() === oldLower) matchState.setOpeningNonStriker(newName)
    if (matchState.openingBowler.trim().toLowerCase() === oldLower) matchState.setOpeningBowler(newName)

    setEditingIndex(null)
    setRenameDraft('')
    setErrorMsg('')
    setNotice(`Renamed "${oldName}" to "${newName}" for this match.`)
  }

  function handleAddPlayer() {
    const validation = validatePlayerName(addDraft, currentSquad, opposingSquad, undefined, addCommon)
    if (!validation.isValid) {
      setErrorMsg(validation.error)
      return
    }

    const newPlayer: SquadPlayer = {
      name: validation.normalized,
      hand: 'Right',
      ...(addCommon ? { isCommon: true } : {}),
    }
    const lowerNew = validation.normalized.toLowerCase()

    let nextHome = matchState.homePlayers
    let nextVisitor = matchState.visitorPlayers

    if (addCommon) {
      const homeHas = nextHome.some((p) => p.name.trim().toLowerCase() === lowerNew)
      const visitorHas = nextVisitor.some((p) => p.name.trim().toLowerCase() === lowerNew)
      const neededLimit = Math.max(
        teamLimit,
        homeHas ? nextHome.length : nextHome.length + 1,
        visitorHas ? nextVisitor.length : nextVisitor.length + 1,
      )
      if (neededLimit > 15) {
        setErrorMsg('Maximum 15 players per team reached.')
        return
      }
      if (neededLimit > teamLimit) {
        matchState.setTeamSize(String(neededLimit))
      }
      nextHome = homeHas
        ? nextHome.map((p) => (p.name.trim().toLowerCase() === lowerNew ? newPlayer : p))
        : [...nextHome, newPlayer]
      nextVisitor = visitorHas
        ? nextVisitor.map((p) => (p.name.trim().toLowerCase() === lowerNew ? newPlayer : p))
        : [...nextVisitor, newPlayer]
    } else {
      if (currentSquad.length >= teamLimit) {
        if (teamLimit < 15) {
          matchState.setTeamSize(String(currentSquad.length + 1))
        } else {
          setErrorMsg('Maximum 15 players per team reached.')
          return
        }
      }
      if (selectedTeam === 'home') {
        nextHome = [...nextHome, newPlayer]
      } else {
        nextVisitor = [...nextVisitor, newPlayer]
      }
    }

    syncSquads(nextHome, nextVisitor)
    setAddDraft('')
    setAddCommon(false)
    setErrorMsg('')
    setNotice(
      addCommon
        ? `Added "${newPlayer.name}" as a common player on both teams.`
        : `Added "${newPlayer.name}" to ${selectedTeam === 'home' ? homeTeam : visitorTeam}.`,
    )
  }

  function handleRemoveBenchPlayer(index: number) {
    const player = currentSquad[index]
    if (!player) return
    if (hasParticipatedInScore(player.name, score) || hasParticipatedInScore(player.name, firstInningsScore)) {
      setErrorMsg(`${player.name} has already batted or bowled in this match and cannot be removed.`)
      return
    }
    const lower = player.name.trim().toLowerCase()
    const nextHome =
      selectedTeam === 'home' || player.isCommon
        ? matchState.homePlayers.filter((p) => p.name.trim().toLowerCase() !== lower)
        : matchState.homePlayers
    const nextVisitor =
      selectedTeam === 'visitor' || player.isCommon
        ? matchState.visitorPlayers.filter((p) => p.name.trim().toLowerCase() !== lower)
        : matchState.visitorPlayers

    syncSquads(nextHome, nextVisitor)
    setErrorMsg('')
    setNotice(`Removed "${player.name}" from this match.`)
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setEditingIndex(null)
        setErrorMsg('')
        setNotice('')
        onClose()
      }}
      title="Edit squads & names"
    >
      <div className="sw-stack" style={{ gap: '12px' }}>
        <span className="sw-caption">
          Changes apply to this match only — past match history and player stats are not affected.
        </span>

        {/* Players per team stepper */}
        <Card style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Players per team</strong>
            <span className="sw-caption">Includes any common player</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ActionChip disabled={teamLimit <= minAllowedSize} onClick={() => handleAdjustTeamSize(-1)}>
              −
            </ActionChip>
            <strong className="sw-display tabular-nums" style={{ fontSize: '22px', minWidth: '24px', textAlign: 'center' }}>
              {teamLimit}
            </strong>
            <ActionChip disabled={teamLimit >= 15} onClick={() => handleAdjustTeamSize(1)}>
              +
            </ActionChip>
          </div>
        </Card>

        {/* Team switcher */}
        <SegmentedControl<'home' | 'visitor'>
          ariaLabel="Select team to edit"
          value={selectedTeam}
          onChange={(team) => {
            setSelectedTeam(team)
            setEditingIndex(null)
            setErrorMsg('')
          }}
          options={[
            { value: 'home', label: `${homeTeam} (${matchState.homePlayers.length}/${teamLimit})` },
            { value: 'visitor', label: `${visitorTeam} (${matchState.visitorPlayers.length}/${teamLimit})` },
          ]}
        />

        {/* Player list */}
        <div className="sw-stack" style={{ gap: '2px', maxHeight: '220px', overflowY: 'auto' }}>
          {currentSquad.map((p, idx) => {
            const participated =
              hasParticipatedInScore(p.name, score) ||
              hasParticipatedInScore(p.name, firstInningsScore)

            if (editingIndex === idx) {
              return (
                <div key={`${p.name}-${idx}`} className="sw-stack" style={{ gap: '8px', padding: '8px 0' }}>
                  <TextField
                    autoFocus
                    label={`Rename ${p.name}`}
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <PrimaryButton variant="primary" size="small" onClick={handleSaveRename}>
                      Save name
                    </PrimaryButton>
                    <PrimaryButton
                      variant="secondary"
                      size="small"
                      onClick={() => {
                        setEditingIndex(null)
                        setErrorMsg('')
                      }}
                    >
                      Cancel
                    </PrimaryButton>
                  </div>
                </div>
              )
            }

            return (
              <div key={`${p.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <ListRow
                    avatar={
                      <Avatar
                        initials={getInitials(p.name)}
                        tone={p.isCommon ? 'ochre' : selectedTeam === 'home' ? 'blue' : 'sand'}
                      />
                    }
                    title={p.name}
                    caption={p.isCommon ? 'Common player · Tap to rename' : 'Tap to rename'}
                    onClick={() => startRename(idx)}
                  />
                </div>
                {!participated && (
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => handleRemoveBenchPlayer(idx)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--surface-accent)',
                      fontSize: '20px',
                      fontWeight: 700,
                      minWidth: '40px',
                      minHeight: '40px',
                      cursor: 'pointer',
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* Add new player mid-match */}
        <Card variant="tint-sand" className="sw-stack" style={{ gap: '8px', padding: '12px' }}>
          <TextField
            label="Add player to match"
            placeholder="Enter player name"
            value={addDraft}
            onChange={(e) => setAddDraft(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <span className="sw-caption">Common player (both teams)</span>
            <Toggle
              checked={addCommon}
              ariaLabel="Add as common player for both teams"
              onChange={setAddCommon}
            />
          </div>
          <PrimaryButton variant="secondary" size="small" onClick={handleAddPlayer}>
            {addCommon ? '+ Add common player' : `+ Add to ${selectedTeam === 'home' ? homeTeam : visitorTeam}`}
          </PrimaryButton>
        </Card>

        {errorMsg && (
          <span style={{ color: 'var(--surface-accent)', fontSize: '13px', fontWeight: 600 }}>{errorMsg}</span>
        )}
        {notice && !errorMsg && (
          <span style={{ color: 'var(--pitch)', fontSize: '13px', fontWeight: 600 }}>{notice}</span>
        )}
      </div>
    </BottomSheet>
  )
}

export default EditLiveSquadModal
