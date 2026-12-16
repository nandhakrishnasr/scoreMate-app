import { useState } from 'react'
import {
  Avatar,
  BottomSheet,
  Card,
  Chip,
  ListRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SegmentedControl,
  TextField,
  Toggle,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import { validatePlayerName, validateSquadsReady } from '../utils/validation'
import { getPreviousSquadForTeam } from '../services/squadService'
import { getInitials } from '../services/statsService'
import type { Screen, SquadPlayer } from '../types/match'

export interface PlayersScreenProps {
  teamOne: string
  teamTwo: string
  overs: string
  venue: string
  competition: string
  tossWinner: 'host' | 'visitor' | null
  teamSize: string
  setTeamSize?: (value: string) => void
  homePlayers: SquadPlayer[]
  visitorPlayers: SquadPlayer[]
  setHomePlayers: (value: SquadPlayer[] | ((items: SquadPlayer[]) => SquadPlayer[])) => void
  setVisitorPlayers: (value: SquadPlayer[] | ((items: SquadPlayer[]) => SquadPlayer[])) => void
  openingStriker: string
  openingNonStriker: string
  openingBowler: string
  setOpeningStriker: (value: string) => void
  setOpeningNonStriker: (value: string) => void
  setOpeningBowler: (value: string) => void
  beginInnings: () => void
  setScreen: (screen: Screen) => void
}

export function PlayersScreen(props: PlayersScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const teamLimit = Number(props.teamSize) || 11
  const homeTeam = props.teamOne || 'Host Team'
  const visitorTeam = props.teamTwo || 'Visitor Team'

  const [playerTeam, setPlayerTeam] = useState<'home' | 'visitor' | null>(null)
  const [editingPlayer, setEditingPlayer] = useState<{ team: 'home' | 'visitor'; index: number } | null>(null)
  const [playerDraft, setPlayerDraft] = useState('')
  const [playerHand, setPlayerHand] = useState<'Right' | 'Left'>('Right')
  const [playerCommon, setPlayerCommon] = useState(false)
  const [playerMessage, setPlayerMessage] = useState('')
  const [isPulling, setIsPulling] = useState<'home' | 'visitor' | null>(null)
  const [squadNotice, setSquadNotice] = useState<{
    team: 'home' | 'visitor'
    text: string
  } | null>(null)

  function handleBeginInnings() {
    const ready = validateSquadsReady(
      props.homePlayers,
      props.visitorPlayers,
      teamLimit,
      homeTeam,
      visitorTeam,
    )
    if (!ready.isValid) {
      setPlayerMessage(ready.error)
      return
    }
    setPlayerMessage('')
    props.beginInnings()
  }

  function adjustTeamSize(delta: number) {
    if (!props.setTeamSize) return
    const minAllowed = Math.max(2, props.homePlayers.length, props.visitorPlayers.length)
    const next = Math.max(minAllowed, Math.min(15, teamLimit + delta))
    props.setTeamSize(String(next))
  }

  function openPlayerForm(team: 'home' | 'visitor', currentPlayer?: SquadPlayer, index?: number, defaultCommon = false) {
    const players = team === 'home' ? props.homePlayers : props.visitorPlayers
    if (!currentPlayer && !defaultCommon && players.length >= teamLimit) return
    setPlayerTeam(team)
    setEditingPlayer(currentPlayer && index !== undefined ? { team, index } : null)
    setPlayerDraft(currentPlayer?.name ?? '')
    setPlayerHand(currentPlayer?.hand ?? 'Right')
    setPlayerCommon(currentPlayer?.isCommon ?? defaultCommon)
    setPlayerMessage('')
  }

  function closePlayerForm() {
    setPlayerTeam(null)
    setEditingPlayer(null)
    setPlayerCommon(false)
    setPlayerMessage('')
  }

  function addPlayer() {
    if (!playerTeam) return
    const currentSquad = playerTeam === 'home' ? props.homePlayers : props.visitorPlayers
    const opposingSquad = playerTeam === 'home' ? props.visitorPlayers : props.homePlayers

    const validation = validatePlayerName(
      playerDraft,
      currentSquad,
      opposingSquad,
      editingPlayer?.index,
      playerCommon,
    )
    if (!validation.isValid) {
      setPlayerMessage(validation.error)
      return
    }

    const normalizedName = validation.normalized
    const lowerNew = normalizedName.toLowerCase()
    const nextPlayer: SquadPlayer = {
      name: normalizedName,
      hand: playerHand,
      ...(playerCommon ? { isCommon: true } : {}),
    }

    if (editingPlayer) {
      const oldName = currentSquad[editingPlayer.index]?.name ?? ''
      const oldLower = oldName.trim().toLowerCase()
      const updateTeam = editingPlayer.team === 'home' ? props.setHomePlayers : props.setVisitorPlayers
      const updateOpposing = editingPlayer.team === 'home' ? props.setVisitorPlayers : props.setHomePlayers

      if (playerCommon) {
        const existsInOpposing = opposingSquad.some((p) => p.name.trim().toLowerCase() === oldLower || p.name.trim().toLowerCase() === lowerNew)
        if (!existsInOpposing && opposingSquad.length >= teamLimit) {
          if (props.setTeamSize && teamLimit < 15) {
            props.setTeamSize(String(opposingSquad.length + 1))
          } else {
            setPlayerMessage('The other team has already reached its player limit.')
            return
          }
        }
        updateOpposing((items) => {
          const idx = items.findIndex((p) => p.name.trim().toLowerCase() === oldLower || p.name.trim().toLowerCase() === lowerNew)
          if (idx >= 0) return items.map((p, i) => (i === idx ? nextPlayer : p))
          return [...items, nextPlayer]
        })
      } else {
        // If unmarking common, remove common flag on any matching opposing entry
        updateOpposing((items) =>
          items.filter((p) => !(p.isCommon && p.name.trim().toLowerCase() === oldLower)),
        )
      }

      updateTeam((items) =>
        items.map((player, idx) => (idx === editingPlayer.index ? nextPlayer : player)),
      )
    } else {
      if (playerCommon) {
        const homeHas = props.homePlayers.some((p) => p.name.trim().toLowerCase() === lowerNew)
        const visitorHas = props.visitorPlayers.some((p) => p.name.trim().toLowerCase() === lowerNew)
        const nextHomeLen = homeHas ? props.homePlayers.length : props.homePlayers.length + 1
        const nextVisitorLen = visitorHas ? props.visitorPlayers.length : props.visitorPlayers.length + 1
        const neededLimit = Math.max(teamLimit, nextHomeLen, nextVisitorLen)
        if (neededLimit > teamLimit) {
          if (props.setTeamSize && neededLimit <= 15) {
            props.setTeamSize(String(neededLimit))
          } else {
            setPlayerMessage('Both teams need an open slot to add a common player.')
            return
          }
        }
        props.setHomePlayers((items) => {
          const idx = items.findIndex((p) => p.name.trim().toLowerCase() === lowerNew)
          if (idx >= 0) return items.map((p, i) => (i === idx ? nextPlayer : p))
          return [...items, nextPlayer]
        })
        props.setVisitorPlayers((items) => {
          const idx = items.findIndex((p) => p.name.trim().toLowerCase() === lowerNew)
          if (idx >= 0) return items.map((p, i) => (i === idx ? nextPlayer : p))
          return [...items, nextPlayer]
        })
      } else {
        if (currentSquad.length >= teamLimit) {
          setPlayerMessage('This team has reached its player limit.')
          return
        }
        if (playerTeam === 'home') {
          props.setHomePlayers((items) => [...items, nextPlayer])
        } else {
          props.setVisitorPlayers((items) => [...items, nextPlayer])
        }
      }
    }
    closePlayerForm()
  }

  function removePlayer(team: 'home' | 'visitor', index: number) {
    const setPlayers = team === 'home' ? props.setHomePlayers : props.setVisitorPlayers
    const removedName = (team === 'home' ? props.homePlayers : props.visitorPlayers)[index]?.name
    setPlayers((items) => items.filter((_, i) => i !== index))
    if (removedName === props.openingStriker) props.setOpeningStriker('')
    if (removedName === props.openingNonStriker) props.setOpeningNonStriker('')
    if (removedName === props.openingBowler) props.setOpeningBowler('')
  }

  async function handlePullPreviousSquad(team: 'home' | 'visitor', rawName: string) {
    const teamName = rawName.trim()
    if (!teamName) return
    const opposingSquad = team === 'home' ? props.visitorPlayers : props.homePlayers
    setIsPulling(team)
    setSquadNotice(null)
    setPlayerMessage('')
    try {
      const result = await getPreviousSquadForTeam(teamName, opposingSquad, teamLimit)
      if (result.players.length > 0) {
        const updateSquad = team === 'home' ? props.setHomePlayers : props.setVisitorPlayers
        updateSquad(result.players)
        setSquadNotice({ team, text: `Loaded ${result.players.length} players from last match.` })
      } else {
        setSquadNotice({ team, text: `No previous squad found for ${teamName}.` })
      }
    } catch {
      setSquadNotice({ team, text: 'Could not load previous squad.' })
    } finally {
      setIsPulling(null)
    }
  }

  const renderTeamSquadCard = (
    team: 'home' | 'visitor',
    label: string,
    teamName: string,
    players: SquadPlayer[],
  ) => (
    <Card className="sw-stack" style={{ gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <div>
          <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
            {label}
          </span>
          <strong className="sw-display" style={{ fontSize: '26px', display: 'block', marginTop: '2px' }}>
            {teamName}
          </strong>
        </div>
        <span className="sw-status-chip tabular-nums" style={{ background: 'var(--cream)' }}>
          {players.length}/{teamLimit}
        </span>
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <Chip
          mode="action"
          disabled={isPulling === team}
          onClick={() => { void handlePullPreviousSquad(team, teamName) }}
        >
          {isPulling === team ? 'Loading…' : 'Pull previous squad'}
        </Chip>
      </div>

      {squadNotice?.team === team && (
        <span className="sw-caption">{squadNotice.text}</span>
      )}

      {players.length > 0 && (
        <div>
          {players.map((p, idx) => (
            <div
              key={`${p.name}-${idx}`}
              style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <ListRow
                  avatar={<Avatar initials={getInitials(p.name)} tone={p.isCommon ? 'ochre' : team === 'home' ? 'blue' : 'sand'} />}
                  title={p.name}
                  caption={p.isCommon ? `${p.hand}-hand · Common player` : `${p.hand}-hand`}
                  onClick={() => openPlayerForm(team, p, idx)}
                />
              </div>
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => removePlayer(team, idx)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--surface-accent)',
                  fontSize: '20px',
                  fontWeight: 700,
                  minWidth: '44px',
                  minHeight: '44px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {players.length < teamLimit && (
        <button
          type="button"
          className="sw-start-card"
          style={{ padding: '12px 14px' }}
          onClick={() => openPlayerForm(team)}
        >
          <span style={{ fontSize: '14px', fontWeight: 700 }}>Add player</span>
          <span className="sw-start-card__plus" style={{ width: '34px', height: '34px', minWidth: '34px', fontSize: '22px' }}>
            +
          </span>
        </button>
      )}
    </Card>
  )

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader
        title="Team players"
        onBack={() => props.setScreen('match-options')}
        right={
          <span className="sw-status-chip tabular-nums">
            {props.overs} ov
          </span>
        }
      />

      {props.tossWinner && (
        <Card variant="tint-sand" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: '14px' }}>{homeTeam} v {visitorTeam}</strong>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>
            {props.tossWinner === 'host' ? homeTeam : visitorTeam} won toss
          </span>
        </Card>
      )}

      {props.setTeamSize && (
        <Card style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Players per team</strong>
            <span className="sw-caption">
              Includes any common player (e.g. 7 total = 3 + 3 + 1 common = 4 each)
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <Chip
              mode="action"
              disabled={teamLimit <= Math.max(2, props.homePlayers.length, props.visitorPlayers.length)}
              onClick={() => adjustTeamSize(-1)}
            >
              −
            </Chip>
            <strong className="sw-display tabular-nums" style={{ fontSize: '22px', minWidth: '24px', textAlign: 'center' }}>
              {teamLimit}
            </strong>
            <Chip
              mode="action"
              disabled={teamLimit >= 15}
              onClick={() => adjustTeamSize(1)}
            >
              +
            </Chip>
          </div>
        </Card>
      )}

      {teamLimit < 15 && (
        <Card variant="tint-ochre" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
          <div>
            <strong style={{ fontSize: '14px', color: 'var(--ochre-ink)', display: 'block' }}>
              Odd number of players?
            </strong>
            <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>
              Add a common player to both teams (auto-expands team size if full)
            </span>
          </div>
          <Chip
            mode="action"
            emphasis
            onClick={() => openPlayerForm('home', undefined, undefined, true)}
          >
            + Common
          </Chip>
        </Card>
      )}

      {renderTeamSquadCard('home', 'HOST TEAM', homeTeam, props.homePlayers)}
      {renderTeamSquadCard('visitor', 'VISITOR TEAM', visitorTeam, props.visitorPlayers)}

      {playerMessage && (
        <p style={{ color: 'var(--surface-accent)', fontSize: '13px', fontWeight: 600, margin: 0 }}>
          {playerMessage}
        </p>
      )}

      <PrimaryButton variant="primary" onClick={handleBeginInnings}>
        Start innings
      </PrimaryButton>

      <BottomSheet
        open={Boolean(playerTeam)}
        onClose={closePlayerForm}
        title={editingPlayer ? 'Edit player' : 'Add player'}
      >
        <TextField
          autoFocus
          label="Player name"
          placeholder="Enter player name"
          value={playerDraft}
          onChange={(e) => setPlayerDraft(e.target.value)}
          error={playerMessage || undefined}
        />
        <div className="sw-stack" style={{ gap: '6px' }}>
          <span className="sw-caption">Batting hand</span>
          <SegmentedControl<'Right' | 'Left'>
            ariaLabel="Batting hand"
            value={playerHand}
            onChange={setPlayerHand}
            options={[
              { value: 'Right', label: 'Right-hand' },
              { value: 'Left', label: 'Left-hand' },
            ]}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <strong style={{ fontSize: '14px', display: 'block' }}>Common player (both teams)</strong>
            <span className="sw-caption">Plays for both {homeTeam} and {visitorTeam}</span>
          </div>
          <Toggle
            checked={playerCommon}
            ariaLabel="Common player for both teams"
            onChange={setPlayerCommon}
          />
        </div>
        <PrimaryButton variant="primary" onClick={addPlayer}>
          {editingPlayer ? 'Save changes' : playerCommon ? 'Add to both squads' : 'Add to squad'}
        </PrimaryButton>
      </BottomSheet>
    </ScreenShell>
  )
}

export default PlayersScreen
