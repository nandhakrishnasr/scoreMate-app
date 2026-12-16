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

export interface SecondOpeningScreenProps {
  teamOne: string
  teamTwo: string
  overs: string
  firstBattingHome: boolean
  battingRoster: SquadPlayer[]
  bowlingRoster: SquadPlayer[]
  openingStriker: string
  openingNonStriker: string
  openingBowler: string
  setOpeningStriker: (value: string) => void
  setOpeningNonStriker: (value: string) => void
  setOpeningBowler: (value: string) => void
  beginSecondInnings: () => void
  playerMessage: string
  setScreen: (screen: Screen) => void
}

export function SecondOpeningScreen({
  teamOne,
  teamTwo,
  overs,
  firstBattingHome,
  battingRoster,
  bowlingRoster,
  openingStriker,
  openingNonStriker,
  openingBowler,
  setOpeningStriker,
  setOpeningNonStriker,
  setOpeningBowler,
  beginSecondInnings,
  playerMessage,
  setScreen,
}: SecondOpeningScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const [selecting, setSelecting] = useState<'striker' | 'nonStriker' | 'bowler' | null>(null)
  const battingTeam = firstBattingHome ? teamTwo : teamOne
  const bowlingTeam = firstBattingHome ? teamOne : teamTwo

  const getLabel = (name: string, players: SquadPlayer[]) => {
    const found = players.find((p) => p.name === name)
    return found ? `${name} · ${found.hand}-hand` : 'Tap to choose'
  }

  return (
    <ScreenShell surface={browsingSurface} focus>
      <PageHeader title="Second innings" onBack={() => setScreen('innings-break')} />

      <div className="sw-stack" style={{ gap: '4px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
          {battingTeam} chase · {overs} overs
        </span>
        <span className="sw-caption">
          Select the opening chase pair and the opening bowler for {bowlingTeam}.
        </span>
      </div>

      <Card className="sw-stack" style={{ gap: '4px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)', marginBottom: '4px' }}>
          Opening batters · {battingTeam}
        </span>
        <ListRow
          title="Striker"
          caption={getLabel(openingStriker, battingRoster)}
          chevron
          onClick={() => setSelecting('striker')}
        />
        <ListRow
          title="Non-striker"
          caption={getLabel(openingNonStriker, battingRoster)}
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
          caption={getLabel(openingBowler, bowlingRoster)}
          chevron
          onClick={() => setSelecting('bowler')}
        />
      </Card>

      {playerMessage && (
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
          {playerMessage}
        </div>
      )}

      <PrimaryButton variant="primary" onClick={beginSecondInnings}>
        Start chase →
      </PrimaryButton>

      {selecting === 'striker' && (
        <SelectionSheet
          title="Select striker"
          options={battingRoster}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            setOpeningStriker(name)
            setSelecting(null)
          }}
        />
      )}
      {selecting === 'nonStriker' && (
        <SelectionSheet
          title="Select non-striker"
          options={battingRoster}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            setOpeningNonStriker(name)
            setSelecting(null)
          }}
        />
      )}
      {selecting === 'bowler' && (
        <SelectionSheet
          title="Select bowler"
          options={bowlingRoster}
          onClose={() => setSelecting(null)}
          onSelect={(name) => {
            setOpeningBowler(name)
            setSelecting(null)
          }}
        />
      )}
    </ScreenShell>
  )
}

export default SecondOpeningScreen
