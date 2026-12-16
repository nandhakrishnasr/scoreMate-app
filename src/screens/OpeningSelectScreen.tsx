import { useState } from 'react'
import { SelectionSheet } from '../components/common/SelectionSheet'
import {
  Card,
  ListRow,
  PageHeader,
  PrimaryButton,
  ScreenShell,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { Screen, SquadPlayer } from '../types/match'

export interface OpeningSelectScreenProps {
  teamOne: string
  teamTwo: string
  overs: string
  tossWinner: 'host' | 'visitor' | null
  decision: 'bat' | 'bowl'
  homePlayers: SquadPlayer[]
  visitorPlayers: SquadPlayer[]
  openingStriker: string
  openingNonStriker: string
  openingBowler: string
  setOpeningStriker: (value: string) => void
  setOpeningNonStriker: (value: string) => void
  setOpeningBowler: (value: string) => void
  beginInnings: () => void
  playerMessage: string
  setScreen: (screen: Screen) => void
}

export function OpeningSelectScreen(props: OpeningSelectScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [selecting, setSelecting] = useState<'striker' | 'nonStriker' | 'bowler' | null>(null)
  const battingIsHome =
    (props.tossWinner === 'host' && props.decision === 'bat') ||
    (props.tossWinner === 'visitor' && props.decision === 'bowl')
  const battingPlayers = battingIsHome ? props.homePlayers : props.visitorPlayers
  const bowlingPlayers = battingIsHome ? props.visitorPlayers : props.homePlayers
  const battingTeam = battingIsHome ? props.teamOne : props.teamTwo
  const bowlingTeam = battingIsHome ? props.teamTwo : props.teamOne

  const getLabel = (name: string, players: SquadPlayer[]) => {
    const found = players.find((p) => p.name === name)
    return found ? `${name} · ${found.hand}-hand` : 'Tap to choose'
  }

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader title="Opening lineup" onBack={() => props.setScreen('roster')} />

      <div className="sw-stack" style={{ gap: '4px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
          {battingTeam} batting first · {props.overs} overs
        </span>
        <span className="sw-caption">
          Select the two opening batters and the first bowler.
        </span>
      </div>

      <Card className="sw-stack" style={{ gap: '4px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)', marginBottom: '4px' }}>
          Opening batters · {battingTeam}
        </span>
        <ListRow
          title="Striker"
          caption={getLabel(props.openingStriker, battingPlayers)}
          chevron
          onClick={() => setSelecting('striker')}
        />
        <ListRow
          title="Non-striker"
          caption={getLabel(props.openingNonStriker, battingPlayers)}
          chevron
          onClick={() => setSelecting('nonStriker')}
        />
      </Card>

      <Card className="sw-stack" style={{ gap: '4px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)', marginBottom: '4px' }}>
          Opening bowler · {bowlingTeam}
        </span>
        <ListRow
          title="Bowler"
          caption={getLabel(props.openingBowler, bowlingPlayers)}
          chevron
          onClick={() => setSelecting('bowler')}
        />
      </Card>

      {props.playerMessage && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: '14px',
            border: '1.5px solid var(--surface-accent)',
            color: 'var(--surface-accent)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          {props.playerMessage}
        </div>
      )}

      <PrimaryButton variant="primary" onClick={props.beginInnings}>
        Start innings →
      </PrimaryButton>

      {selecting === 'striker' && (
        <SelectionSheet
          title="Select striker"
          options={battingPlayers}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            props.setOpeningStriker(name)
            setSelecting(null)
          }}
        />
      )}
      {selecting === 'nonStriker' && (
        <SelectionSheet
          title="Select non-striker"
          options={battingPlayers}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            props.setOpeningNonStriker(name)
            setSelecting(null)
          }}
        />
      )}
      {selecting === 'bowler' && (
        <SelectionSheet
          title="Select bowler"
          options={bowlingPlayers}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            props.setOpeningBowler(name)
            setSelecting(null)
          }}
        />
      )}
    </ScreenShell>
  )
}

export default OpeningSelectScreen
