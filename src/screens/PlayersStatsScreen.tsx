import { useMemo, useState, useRef, type ChangeEvent } from 'react'
import { BottomNav } from '../components/common/BottomNav'
import {
  Avatar,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  Dialog,
  EmptyState,
  FlipDigits,
  HeroCard,
  ListRow,
  PageHeader,
  PrimaryButton,
  RunsPerOverChart,
  ScreenShell,
  SearchField,
  SegmentedControl,
  TextField,
} from '../components/ui'
import { useSeamTheme } from '../context/ThemeContext'
import type { CompletedMatch, PlayerStat, Screen } from '../types/match'
import { loadPlayerImages, savePlayerImages } from '../services/storageService'
import { aggregatePlayerStats, getInitials } from '../services/statsService'
import { usePlayerStats } from '../hooks/useDatabaseStats'
import { filterPlayers } from '../utils/search'
import { PlayerH2HView } from '../components/analytics/PlayerH2HView'

export interface PlayersStatsScreenProps {
  matches: CompletedMatch[]
  stats?: PlayerStat[]
  setScreen: (screen: Screen) => void
}

export function PlayersStatsScreen({
  matches,
  stats: propStats,
  setScreen,
}: PlayersStatsScreenProps) {
  const { browsingSurface } = useSeamTheme()
  const dbStats = usePlayerStats()
  const stats = propStats ?? dbStats
  const localPlayerStats = useMemo(() => aggregatePlayerStats(matches), [matches])
  const playerStats = localPlayerStats.length > 0 ? localPlayerStats : stats

  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
  const [activeStatTab, setActiveStatTab] = useState<'batting' | 'bowling' | 'fielding' | 'career'>('batting')
  const [playerImages, setPlayerImages] = useState<Record<string, string>>(loadPlayerImages())
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [boardMode, setBoardMode] = useState<'batting' | 'bowling' | 'all-round'>('batting')
  const [addPlayerOpen, setAddPlayerOpen] = useState(false)
  const [newPlayerName, setNewPlayerName] = useState('')
  const [newPlayerRole, setNewPlayerRole] = useState<'Batter' | 'Bowler' | 'All-rounder' | 'Keeper'>('Batter')
  const [newPlayerHand, setNewPlayerHand] = useState<'Right' | 'Left'>('Right')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  const player = playerStats.find((entry) => entry.name === selectedPlayer) ?? null
  const playerImageInput = useRef<HTMLInputElement | null>(null)

  const filteredStats = useMemo(
    () =>
      [...filterPlayers(playerStats, search)].sort((a, b) => {
        if (boardMode === 'batting') return b.runs - a.runs || b.strikeRate - a.strikeRate
        if (boardMode === 'bowling') return b.wickets - a.wickets || a.economy - b.economy
        return b.runs + b.wickets * 20 - (a.runs + a.wickets * 20)
      }),
    [playerStats, search, boardMode],
  )

  function handlePlayerImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file || !selectedPlayer) return
    const reader = new FileReader()
    reader.onload = () => {
      const image = String(reader.result ?? '')
      const next = { ...playerImages, [selectedPlayer]: image }
      setPlayerImages(next)
      savePlayerImages(next)
    }
    reader.readAsDataURL(file)
  }

  /* ------------------------------------------------------------------------ */
  /* S8: PLAYER DETAIL (no BottomNav)                                         */
  /* ------------------------------------------------------------------------ */
  if (player) {
    const recentRuns = matches
      .slice(0, 10)
      .map((m) => {
        const b1 = m.firstInningsScore?.battingStats.find((p) => p.name === player.name)
        const b2 = m.secondInningsScore?.battingStats.find((p) => p.name === player.name)
        return b1?.runs ?? b2?.runs ?? 0
      })
      .reverse()

    return (
      <ScreenShell surface={browsingSurface} focus>
        <PageHeader
          title={player.name}
          onBack={() => setSelectedPlayer(null)}
          right={<Chip mode="action" onClick={() => playerImageInput.current?.click()}>Edit</Chip>}
        />
        <input
          ref={playerImageInput}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handlePlayerImageUpload}
        />

        <HeroCard className="sw-stack" style={{ gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Avatar
                size="lg"
                tone="ochre"
                initials={getInitials(player.name)}
                src={playerImages[player.name]}
                alt={player.name}
              />
              <div>
                <strong style={{ fontSize: '18px', display: 'block', color: 'var(--nv-text)' }}>
                  {player.name}
                </strong>
                <span className="sw-caption">{player.matches} matches</span>
              </div>
            </div>
            <FlipDigits size="sm" value={player.runs} ariaLabel={`${player.runs} career runs`} />
          </div>

          <div
            className="sw-grid-3"
            style={{ paddingTop: '10px', borderTop: '1px solid var(--nv-line)' }}
          >
            <div>
              <span className="sw-display" style={{ fontSize: '26px', color: 'var(--nv-text)' }}>
                {player.matches}
              </span>
              <div className="sw-caption">Matches</div>
            </div>
            <div>
              <span className="sw-display" style={{ fontSize: '26px', color: 'var(--nv-text)' }}>
                {player.strikeRate ? player.strikeRate.toFixed(1) : '0.0'}
              </span>
              <div className="sw-caption">Strike rate</div>
            </div>
            <div>
              <span className="sw-display" style={{ fontSize: '26px', color: 'var(--nv-text)' }}>
                {player.average ? player.average.toFixed(1) : '0.0'}
              </span>
              <div className="sw-caption">Average</div>
            </div>
          </div>
        </HeroCard>

        <div className="sw-grid-2">
          <Card variant="tint-blue" className="sw-stack" style={{ gap: '4px' }}>
            <span className="sw-caption" style={{ color: 'var(--navy)' }}>Best score</span>
            <span className="sw-display" style={{ fontSize: '34px' }}>{player.best}</span>
          </Card>
          <Card variant="tint-sand" className="sw-stack" style={{ gap: '4px' }}>
            <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>Wickets</span>
            <span className="sw-display" style={{ fontSize: '34px' }}>{player.wickets ?? 0}</span>
          </Card>
        </div>

        {recentRuns.some((r) => r > 0) && (
          <Card className="sw-stack" style={{ gap: '8px' }}>
            <strong style={{ fontSize: '15px' }}>Recent innings</strong>
            <RunsPerOverChart overs={recentRuns} label="Runs per recent innings" />
          </Card>
        )}

        <ChipRow ariaLabel="Player stat tabs">
          <Chip active={activeStatTab === 'batting'} onClick={() => setActiveStatTab('batting')}>
            Batting
          </Chip>
          <Chip active={activeStatTab === 'bowling'} onClick={() => setActiveStatTab('bowling')}>
            Bowling
          </Chip>
          <Chip active={activeStatTab === 'fielding'} onClick={() => setActiveStatTab('fielding')}>
            Fielding
          </Chip>
          <Chip active={activeStatTab === 'career'} onClick={() => setActiveStatTab('career')}>
            Career &amp; H2H
          </Chip>
        </ChipRow>

        {activeStatTab === 'career' && (
          <Card>
            <PlayerH2HView playerName={player.name} playerStat={player} matches={matches} />
          </Card>
        )}

        {activeStatTab === 'batting' && (
          <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
            <ListRow title="Innings" right={player.innings} />
            <ListRow title="Runs" right={player.runs} />
            <ListRow title="Balls faced" right={player.balls} />
            <ListRow title="Fours / Sixes" right={`${player.fours}/${player.sixes}`} />
            <ListRow title="50s / 100s" right={`${player.fifties}/${player.hundreds}`} />
            <ListRow title="Not outs" right={player.notOuts} />
          </Card>
        )}

        {activeStatTab === 'bowling' && (
          <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
            <ListRow
              title="Overs"
              right={
                player.bowlingBalls
                  ? `${Math.floor(player.bowlingBalls / 6)}.${player.bowlingBalls % 6}`
                  : '0.0'
              }
            />
            <ListRow title="Wickets" right={player.wickets ?? 0} />
            <ListRow title="Runs conceded" right={player.runsConceded ?? 0} />
            <ListRow title="Maidens" right={player.maidens ?? 0} />
            <ListRow title="Economy" right={player.economy ? player.economy.toFixed(2) : '0.00'} />
          </Card>
        )}

        {activeStatTab === 'fielding' && (
          <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
            <ListRow title="Catches" right={player.catches ?? 0} />
            <ListRow title="Run outs" right={player.runOuts ?? 0} />
            <ListRow title="Stumpings" right={player.stumpings ?? 0} />
          </Card>
        )}

        <PrimaryButton
          variant="ghost"
          style={{ borderColor: 'var(--surface-accent)', color: 'var(--surface-accent)' }}
          onClick={() => setDeleteDialogOpen(true)}
        >
          Remove profile photo
        </PrimaryButton>

        <Dialog
          open={deleteDialogOpen}
          title="Remove profile photo?"
          body={`Clear the custom avatar for ${player.name}? Match statistics will be preserved.`}
          primaryLabel="Remove photo"
          destructive
          onPrimary={() => {
            const next = { ...playerImages }
            delete next[player.name]
            setPlayerImages(next)
            savePlayerImages(next)
            setDeleteDialogOpen(false)
          }}
          onClose={() => setDeleteDialogOpen(false)}
        />
      </ScreenShell>
    )
  }

  /* ------------------------------------------------------------------------ */
  /* S7: PLAYERS LEADERBOARD                                                  */
  /* ------------------------------------------------------------------------ */
  return (
    <ScreenShell surface={browsingSurface}>
      <PageHeader
        title="Players"
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Chip active={searchOpen} onClick={() => setSearchOpen((p) => !p)}>
              {searchOpen ? 'Close' : 'Search'}
            </Chip>
            <Chip
              mode="action"
              emphasis
              onClick={() => {
                setNewPlayerName('')
                setAddPlayerOpen(true)
              }}
            >
              + Player
            </Chip>
          </div>
        }
      />

      <ChipRow ariaLabel="Players category">
        <Chip active={boardMode === 'batting'} onClick={() => setBoardMode('batting')}>
          Batting
        </Chip>
        <Chip active={boardMode === 'bowling'} onClick={() => setBoardMode('bowling')}>
          Bowling
        </Chip>
        <Chip active={boardMode === 'all-round'} onClick={() => setBoardMode('all-round')}>
          All-round
        </Chip>
      </ChipRow>

      {searchOpen && (
        <SearchField
          autoFocus
          placeholder="Search players…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}

      {filteredStats.length === 0 ? (
        <EmptyState
          icon="user-round"
          title="No player records yet"
          description="Completed matches create career player statistics."
          actionLabel="Start a match"
          onAction={() => setScreen('setup')}
        />
      ) : (
        <Card style={{ paddingTop: '4px', paddingBottom: '4px' }}>
          {filteredStats.map((entry, idx) => (
            <ListRow
              key={entry.name}
              avatar={
                <Avatar
                  initials={getInitials(entry.name)}
                  src={playerImages[entry.name]}
                  tone={idx % 2 === 0 ? 'sand' : 'blue'}
                />
              }
              title={entry.name}
              caption={
                boardMode === 'batting'
                  ? `${entry.matches} matches · SR ${entry.strikeRate.toFixed(1)}`
                  : boardMode === 'bowling'
                    ? `${entry.matches} matches · Econ ${entry.economy.toFixed(1)}`
                    : `${entry.runs} runs · ${entry.wickets} wkts`
              }
              right={
                boardMode === 'batting'
                  ? entry.runs
                  : boardMode === 'bowling'
                    ? entry.wickets
                    : `${entry.runs}/${entry.wickets}`
              }
              chevron
              onClick={() => {
                setSelectedPlayer(entry.name)
                setActiveStatTab(boardMode === 'bowling' ? 'bowling' : 'batting')
              }}
            />
          ))}
        </Card>
      )}

      {/* P11: Add Player BottomSheet */}
      <BottomSheet
        open={addPlayerOpen}
        onClose={() => setAddPlayerOpen(false)}
        title="Add player"
      >
        <TextField
          label="Player name"
          placeholder="e.g. Rohit S."
          value={newPlayerName}
          onChange={(e) => setNewPlayerName(e.target.value)}
        />
        <div className="sw-stack" style={{ gap: '6px' }}>
          <span className="sw-caption">Role</span>
          <ChipRow ariaLabel="Player role">
            {(['Batter', 'Bowler', 'All-rounder', 'Keeper'] as const).map((r) => (
              <Chip key={r} active={newPlayerRole === r} onClick={() => setNewPlayerRole(r)}>
                {r}
              </Chip>
            ))}
          </ChipRow>
        </div>
        <div className="sw-stack" style={{ gap: '6px' }}>
          <span className="sw-caption">Batting hand</span>
          <SegmentedControl
            ariaLabel="Batting hand"
            value={newPlayerHand}
            onChange={setNewPlayerHand}
            options={[
              { value: 'Right', label: 'Right-hand' },
              { value: 'Left', label: 'Left-hand' },
            ]}
          />
        </div>
        <PrimaryButton
          variant="primary"
          disabled={!newPlayerName.trim()}
          onClick={() => {
            setAddPlayerOpen(false)
            setScreen('setup')
          }}
        >
          Save player
        </PrimaryButton>
      </BottomSheet>

      <BottomNav active="players" setScreen={setScreen} />
    </ScreenShell>
  )
}

export default PlayersStatsScreen
