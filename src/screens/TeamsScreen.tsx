import { useMemo, useState, useRef, type ChangeEvent } from 'react'
import { BottomNav } from '../components/common/BottomNav'
import {
  ActionChip,
  Avatar,
  BallPip,
  BallPipRow,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  FlipDigits,
  HeroCard,
  PageHeader,
  PrimaryButton,
  ScreenShell,
  SearchField,
  SelectField,
  StatBar,
  TextField,
  type CardVariant,
} from '../components/ui'
import { useMatch } from '../context/MatchContext'
import { useSeamTheme } from '../context/ThemeContext'
import type { CompletedMatch, Screen, TeamStat } from '../types/match'
import { loadTeamImages, saveTeamImages } from '../services/storageService'
import { aggregateTeamStats, getInitials } from '../services/statsService'
import { computeTournamentStandings, listCompetitions } from '../services/tournamentService'
import { useTeamStats } from '../hooks/useDatabaseStats'
import { filterTeams } from '../utils/search'
import { TeamH2HComparison } from '../components/analytics/TeamH2HComparison'

export interface TeamsScreenProps {
  matches: CompletedMatch[]
  stats?: TeamStat[]
  setScreen: (screen: Screen) => void
}

const TILE_CYCLE: readonly CardVariant[] = ['tint-blue', 'tint-sand', 'paper', 'paper']
const TEAM_SWATCHES = ['#0F1B2D', '#D1273B', '#D9B26A', '#2E7D4F', '#2B4C7E', '#5B6478'] as const

function getWinPct(team: TeamStat): number {
  return Math.round((team.wins / Math.max(1, team.played)) * 100)
}

export function TeamsScreen({ matches, stats: propStats, setScreen }: TeamsScreenProps) {
  const { state: matchState } = useMatch()
  const { browsingSurface } = useSeamTheme()
  const dbStats = useTeamStats()
  const stats = propStats ?? dbStats
  const teamStats = useMemo(
    () => (stats.length > 0 ? stats : aggregateTeamStats(matches)),
    [stats, matches],
  )

  const [selectedTeam, setSelectedTeam] = useState<string | null>(null)
  const [selectedOpponent, setSelectedOpponent] = useState('')
  const [teamImages, setTeamImages] = useState<Record<string, string>>(loadTeamImages())
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<'all' | 'top' | 'tournament'>('all')
  const [selectedCompetition, setSelectedCompetition] = useState('ALL')
  const [createTeamOpen, setCreateTeamOpen] = useState(false)
  const [newTeamName, setNewTeamName] = useState('')
  const [newTeamColor, setNewTeamColor] = useState<string>(TEAM_SWATCHES[0])

  const teamImageInput = useRef<HTMLInputElement | null>(null)
  const competitions = useMemo(() => listCompetitions(matches), [matches])
  const tournamentSummary = useMemo(
    () => computeTournamentStandings(matches, selectedCompetition),
    [matches, selectedCompetition],
  )
  const selectedTeamStat = teamStats.find((team) => team.name === selectedTeam) ?? null

  const opponents = selectedTeam
    ? Array.from(
        new Set(
          matches
            .filter((match) => match.teamOne === selectedTeam || match.teamTwo === selectedTeam)
            .map((match) => (match.teamOne === selectedTeam ? match.teamTwo : match.teamOne)),
        ),
      ).sort()
    : []

  const teamMatches = matches
    .filter((match) => match.teamOne === selectedTeam || match.teamTwo === selectedTeam)
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))

  const selectedMatches = teamMatches.filter(
    (match) =>
      !selectedOpponent ||
      match.teamOne === selectedOpponent ||
      match.teamTwo === selectedOpponent,
  )

  const baseFiltered = filterTeams(teamStats, search)
  const orderedTeams =
    activeTab === 'top'
      ? [...baseFiltered].sort((a, b) => getWinPct(b) - getWinPct(a) || b.wins - a.wins)
      : [...baseFiltered].sort((a, b) => b.played - a.played || b.wins - a.wins)

  const heroTeam = orderedTeams[0] ?? null
  const gridTeams = orderedTeams.slice(1)

  function handleTeamImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file || !selectedTeam) return
    const reader = new FileReader()
    reader.onload = () => {
      const image = String(reader.result ?? '')
      const nextImages = { ...teamImages, [selectedTeam]: image }
      setTeamImages(nextImages)
      saveTeamImages(nextImages)
    }
    reader.readAsDataURL(file)
  }

  /* ------------------------------------------------------------------------ */
  /* S6: TEAM DETAIL (no BottomNav)                                           */
  /* ------------------------------------------------------------------------ */
  if (selectedTeamStat) {
    const lastFive = teamMatches.slice(0, 5)
    const h2hWins = selectedMatches.filter((m) => m.result.winner === selectedTeamStat.name).length
    const h2hPct = selectedMatches.length
      ? Math.round((h2hWins / selectedMatches.length) * 100)
      : 0

    return (
      <ScreenShell surface={browsingSurface} focus>
        <PageHeader
          title={selectedTeamStat.name}
          onBack={() => setSelectedTeam(null)}
          right={
            <ActionChip onClick={() => teamImageInput.current?.click()}>Edit</ActionChip>
          }
        />
        <input
          ref={teamImageInput}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleTeamImageUpload}
        />

        <HeroCard className="sw-stack" style={{ gap: '14px', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Avatar
              size="lg"
              tone="ochre"
              initials={getInitials(selectedTeamStat.name)}
              src={teamImages[selectedTeamStat.name]}
              alt={selectedTeamStat.name}
            />
            <div style={{ minWidth: 0 }}>
              <div className="sw-display" style={{ fontSize: '42px', color: 'var(--seam-bright)' }}>
                {getWinPct(selectedTeamStat)}%
              </div>
              <span className="sw-caption">{selectedTeamStat.played} played</span>
            </div>
          </div>

          <div
            className="sw-stack"
            style={{ gap: '6px', paddingTop: '12px', borderTop: '1px solid var(--nv-line)' }}
          >
            <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
              RECORD (W – L – D)
            </span>
            <div style={{ overflowX: 'auto' }}>
              <FlipDigits
                size="sm"
                value={`${selectedTeamStat.wins}-${selectedTeamStat.losses}-${selectedTeamStat.draws}`}
                ariaLabel={`${selectedTeamStat.wins} wins, ${selectedTeamStat.losses} losses, ${selectedTeamStat.draws} draws`}
              />
            </div>
          </div>

          {lastFive.length > 0 && (
            <div className="sw-stack" style={{ gap: '6px' }}>
              <span className="sw-micro" style={{ color: 'var(--nv-muted)' }}>
                RECENT FORM
              </span>
              <BallPipRow ariaLabel="Last 5 match results">
                {lastFive.map((m) => {
                  const won = m.result.winner === selectedTeamStat.name
                  const draw = m.result.winner === 'Match Drawn' || m.result.winner === 'Match Tied'
                  return (
                    <BallPip
                      key={m.id}
                      label={draw ? 'D' : won ? 'W' : 'L'}
                      state={draw ? 'extra' : won ? 'win-outline' : 'loss-outline'}
                    />
                  )
                })}
              </BallPipRow>
            </div>
          )}
        </HeroCard>

        <Card className="sw-stack" style={{ gap: '10px' }}>
          <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
            HEAD TO HEAD
          </span>
          <SelectField
            aria-label="Filter opponent"
            value={selectedOpponent}
            onChange={(e) => setSelectedOpponent(e.target.value)}
          >
            <option value="">All opponents ({teamMatches.length})</option>
            {opponents.map((opp) => (
              <option key={opp} value={opp}>
                {opp}
              </option>
            ))}
          </SelectField>

          {selectedMatches.length > 0 && (
            <div className="sw-stack" style={{ gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600 }}>
                <span>{selectedTeamStat.name}: {h2hWins}W</span>
                <span>{selectedMatches.length} meetings</span>
              </div>
              <StatBar percent={h2hPct} ariaLabel="Head to head win rate" />
            </div>
          )}

          {selectedOpponent && (
            <TeamH2HComparison
              teamA={selectedTeamStat.name}
              teamB={selectedOpponent}
              matches={matches}
            />
          )}

          <div className="sw-stack" style={{ gap: '8px' }}>
            {selectedMatches.slice(0, 5).map((m) => (
              <div
                key={m.id}
                style={{
                  padding: '10px 0',
                  borderBottom: '1px solid var(--surface-line)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div>
                  <strong style={{ fontSize: '14px', display: 'block' }}>
                    {m.teamOne} v {m.teamTwo}
                  </strong>
                  <span className="sw-caption">{m.result.margin || m.result.winner}</span>
                </div>
                <span className="sw-caption tabular-nums">
                  {new Date(m.savedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <PrimaryButton
          variant="primary"
          onClick={() => {
            matchState.setTeamOne(selectedTeamStat.name)
            setScreen('setup')
          }}
        >
          Start match with this team
        </PrimaryButton>
      </ScreenShell>
    )
  }

  /* ------------------------------------------------------------------------ */
  /* S5: TEAMS LIST & POINTS TABLE                                            */
  /* ------------------------------------------------------------------------ */
  return (
    <ScreenShell surface={browsingSurface}>
      <PageHeader
        title="Teams"
        right={<span className="sw-status-chip tabular-nums">{teamStats.length}</span>}
      />

      <ChipRow ariaLabel="Teams filter">
        <Chip active={activeTab === 'all'} onClick={() => setActiveTab('all')}>
          All
        </Chip>
        <Chip active={activeTab === 'top'} onClick={() => setActiveTab('top')}>
          Top rated
        </Chip>
        <Chip active={activeTab === 'tournament'} onClick={() => setActiveTab('tournament')}>
          Points &amp; NRR
        </Chip>
      </ChipRow>

      {activeTab === 'tournament' ? (
        <section className="sw-stack" aria-label="Tournament standings">
          {competitions.length > 0 && (
            <SelectField
              aria-label="Filter by competition"
              value={selectedCompetition}
              onChange={(e) => setSelectedCompetition(e.target.value)}
            >
              <option value="ALL">All Matches ({matches.length})</option>
              {competitions.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </SelectField>
          )}

          {(tournamentSummary.orangeCap || tournamentSummary.purpleCap) && (
            <div className="sw-grid-2">
              <Card variant="tint-ochre" className="sw-stack" style={{ gap: '4px' }}>
                <span className="sw-caption" style={{ color: 'var(--ochre-ink)' }}>
                  Orange Cap
                </span>
                <strong className="sw-display" style={{ fontSize: '22px', color: 'var(--ochre-ink)' }}>
                  {tournamentSummary.orangeCap?.name ?? '—'}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--ochre-ink)' }}>
                  {tournamentSummary.orangeCap?.secondaryText ?? 'No runs yet'}
                </span>
              </Card>
              <Card variant="tint-blue" className="sw-stack" style={{ gap: '4px' }}>
                <span className="sw-caption" style={{ color: 'var(--navy)' }}>
                  Purple Cap
                </span>
                <strong className="sw-display" style={{ fontSize: '22px', color: 'var(--navy)' }}>
                  {tournamentSummary.purpleCap?.name ?? '—'}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--navy)' }}>
                  {tournamentSummary.purpleCap?.secondaryText ?? 'No wickets yet'}
                </span>
              </Card>
            </div>
          )}

          {tournamentSummary.standings.length === 0 ? (
            <EmptyState
              icon="trending-up"
              title="No standings yet"
              description="Complete a match to generate the Points Table and Net Run Rate."
              actionLabel="Start a match"
              onAction={() => setScreen('setup')}
            />
          ) : (
            <div className="sw-table-wrap">
              <table className="sw-table">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>P</th>
                    <th>W</th>
                    <th>L</th>
                    <th>NR</th>
                    <th>NRR</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {tournamentSummary.standings.map((row, idx) => (
                    <tr key={row.name} className={idx === 0 ? 'is-ochre' : undefined}>
                      <td>{row.name}</td>
                      <td>{row.played}</td>
                      <td>{row.wins}</td>
                      <td>{row.losses}</td>
                      <td>{row.ties}</td>
                      <td>{row.nrr >= 0 ? `+${row.nrr.toFixed(3)}` : row.nrr.toFixed(3)}</td>
                      <td><strong>{row.points}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <>
          <SearchField
            placeholder="Search teams…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {orderedTeams.length === 0 ? (
            <EmptyState
              icon="users"
              title={search ? 'No teams found' : 'No team records yet'}
              description={
                search ? 'Try a different search term.' : 'Finished matches will appear here.'
              }
              actionLabel={search ? 'Clear search' : 'Start a match'}
              onAction={() => (search ? setSearch('') : setScreen('setup'))}
            />
          ) : (
            <section className="sw-stack" aria-label="Teams list">
              {heroTeam && (
                <button
                  type="button"
                  className="sw-hero-card sw-stack"
                  style={{ textAlign: 'left', width: '100%', cursor: 'pointer', gap: '8px' }}
                  onClick={() => {
                    setSelectedTeam(heroTeam.name)
                    setSelectedOpponent('')
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                    <span className="sw-display" style={{ fontSize: '26px', color: 'var(--nv-text)' }}>
                      {heroTeam.name}
                    </span>
                    <span className="sw-caption tabular-nums">{heroTeam.played} played</span>
                  </div>
                  <span className="sw-display" style={{ fontSize: '52px', color: 'var(--seam-bright)' }}>
                    {getWinPct(heroTeam)}%
                  </span>
                  <span className="sw-caption tabular-nums">
                    {heroTeam.wins} W · {heroTeam.losses} L · {heroTeam.draws} D
                  </span>
                </button>
              )}

              {gridTeams.length > 0 && (
                <div className="sw-grid-2">
                  {gridTeams.map((team, idx) => {
                    const variant = TILE_CYCLE[idx % TILE_CYCLE.length]
                    return (
                      <button
                        key={team.name}
                        type="button"
                        className={`sw-card sw-card--${variant}`}
                        style={{
                          textAlign: 'left',
                          width: '100%',
                          minHeight: '132px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                        onClick={() => {
                          setSelectedTeam(team.name)
                          setSelectedOpponent('')
                        }}
                      >
                        <strong
                          style={{
                            fontSize: '15px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '100%',
                          }}
                        >
                          {team.name}
                        </strong>
                        <span className="sw-display" style={{ fontSize: '34px' }}>
                          {getWinPct(team)}%
                        </span>
                        <span className="sw-caption tabular-nums">
                          {team.wins} · {team.losses} · {team.played}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Floating + Team button above BottomNav */}
      <button
        type="button"
        className="sw-btn sw-btn--ink sw-btn--small"
        style={{
          position: 'fixed',
          right: 'max(18px, calc(50% - 197px))',
          bottom: '94px',
          zIndex: 35,
          borderRadius: '999px',
        }}
        onClick={() => {
          setNewTeamName('')
          setCreateTeamOpen(true)
        }}
      >
        + Team
      </button>

      {/* P2: Create Team BottomSheet */}
      <BottomSheet
        open={createTeamOpen}
        onClose={() => setCreateTeamOpen(false)}
        title="New team"
      >
        <TextField
          label="Team name"
          placeholder="e.g. Mumbai Strikers"
          value={newTeamName}
          onChange={(e) => setNewTeamName(e.target.value)}
        />
        <div className="sw-stack" style={{ gap: '6px' }}>
          <span className="sw-caption">Team color</span>
          <div style={{ display: 'flex', gap: '10px' }}>
            {TEAM_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => setNewTeamColor(hex)}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  background: hex,
                  border: newTeamColor === hex ? '3px solid var(--surface-accent)' : '2px solid transparent',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>
        <PrimaryButton
          variant="primary"
          disabled={!newTeamName.trim()}
          onClick={() => {
            matchState.setTeamOne(newTeamName.trim())
            setCreateTeamOpen(false)
            setScreen('setup')
          }}
        >
          Save &amp; start match
        </PrimaryButton>
      </BottomSheet>

      <BottomNav active="teams" setScreen={setScreen} />
    </ScreenShell>
  )
}

export default TeamsScreen
