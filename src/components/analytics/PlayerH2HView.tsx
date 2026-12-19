import { useState, useMemo } from 'react'
import type { CompletedMatch, PlayerStat } from '../../types/match.ts'
import {
  getPlayerHeadToHeadByTeam,
  getPlayerRecentMatchLog,
  getPlayerMilestoneBadges,
} from '../../services/playerAnalyticsService.ts'
import { Badge, Card, SegmentedControl } from '../ui'

export interface PlayerH2HViewProps {
  playerName: string
  playerStat: PlayerStat
  matches: CompletedMatch[]
}

export function PlayerH2HView({ playerName, playerStat, matches }: PlayerH2HViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'opponents' | 'log'>('opponents')

  const opponentRecords = useMemo(() => {
    return getPlayerHeadToHeadByTeam(playerName, matches)
  }, [playerName, matches])

  const matchLogs = useMemo(() => {
    return getPlayerRecentMatchLog(playerName, matches, 8)
  }, [playerName, matches])

  const badges = useMemo(() => {
    return getPlayerMilestoneBadges(playerStat)
  }, [playerStat])

  return (
    <div className="sw-stack" style={{ gap: '14px' }}>
      {/* Career Milestones */}
      <Card className="sw-stack" style={{ gap: '10px' }}>
        <span className="sw-micro" style={{ color: 'var(--surface-muted)' }}>
          CAREER MILESTONES
        </span>
        <div className="sw-grid-2" style={{ gap: '8px' }}>
          {badges.map((badge) => (
            <div
              key={badge.id}
              title={`${badge.title}: ${badge.desc} (${badge.progress})`}
              style={{
                background: badge.earned ? 'var(--ochre)' : 'var(--sand)',
                color: badge.earned ? 'var(--ochre-ink)' : 'var(--surface-muted)',
                borderRadius: '14px',
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                opacity: badge.earned ? 1 : 0.72,
              }}
            >
              <span style={{ fontSize: '18px', lineHeight: 1, flexShrink: 0 }} aria-hidden="true">
                {badge.icon}
              </span>
              <div style={{ minWidth: 0 }}>
                <strong
                  style={{
                    display: 'block',
                    fontSize: '13px',
                    fontWeight: 700,
                    lineHeight: 1.2,
                    color: badge.earned ? 'var(--ochre-ink)' : 'var(--surface-text)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {badge.title}
                </strong>
                <span
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 600,
                    marginTop: '2px',
                    color: badge.earned ? 'var(--ochre-ink)' : 'var(--surface-muted)',
                  }}
                >
                  {badge.earned ? 'Unlocked' : badge.progress || 'In progress'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Opponents / Match Log Switcher */}
      <SegmentedControl<'opponents' | 'log'>
        ariaLabel="Career breakdown view"
        value={activeSubTab}
        onChange={setActiveSubTab}
        options={[
          { value: 'opponents', label: `Opponents (${opponentRecords.length})` },
          { value: 'log', label: `Match Log (${matchLogs.length})` },
        ]}
      />

      {/* Opponents Breakdown */}
      {activeSubTab === 'opponents' && (
        <div className="sw-stack" style={{ gap: '10px' }}>
          {opponentRecords.length === 0 ? (
            <Card>
              <span className="sw-caption">No opponent records available yet.</span>
            </Card>
          ) : (
            opponentRecords.map((opp) => (
              <Card key={opp.opponentTeam} className="sw-stack" style={{ gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '15px', fontWeight: 700 }}>
                    vs {opp.opponentTeam}
                  </strong>
                  <Badge>
                    {opp.matches} {opp.matches === 1 ? 'match' : 'matches'}
                  </Badge>
                </div>

                <div
                  className="sw-grid-3"
                  style={{
                    gap: '10px 8px',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--surface-line)',
                  }}
                >
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      RUNS
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.runs}
                    </strong>
                  </div>
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      AVG
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.battingAvg}
                    </strong>
                  </div>
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      SR
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.strikeRate}
                    </strong>
                  </div>
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      BEST
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.best}
                    </strong>
                  </div>
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      WKTS
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.wickets}
                    </strong>
                  </div>
                  <div>
                    <span className="sw-micro" style={{ color: 'var(--surface-muted)', display: 'block' }}>
                      ECON
                    </span>
                    <strong className="sw-display tabular-nums" style={{ fontSize: '22px' }}>
                      {opp.economy}
                    </strong>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Chronological Match Log */}
      {activeSubTab === 'log' && (
        <div className="sw-stack" style={{ gap: '10px' }}>
          {matchLogs.length === 0 ? (
            <Card>
              <span className="sw-caption">No individual match performances recorded yet.</span>
            </Card>
          ) : (
            matchLogs.map((log) => (
              <Card key={log.matchId} className="sw-stack" style={{ gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <strong style={{ fontSize: '15px', fontWeight: 700, display: 'block' }}>
                      vs {log.opponent}
                    </strong>
                    <span className="sw-caption">{log.date}</span>
                  </div>
                  <Badge>{log.winner}</Badge>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {log.batting ? (
                    <Badge tone="ochre">
                      {log.batting.runs}
                      {log.batting.notOut ? '*' : ''} ({log.batting.balls}b)
                      {log.batting.fours > 0 ? ` · ${log.batting.fours}×4` : ''}
                      {log.batting.sixes > 0 ? ` · ${log.batting.sixes}×6` : ''}
                    </Badge>
                  ) : (
                    <Badge>Did not bat</Badge>
                  )}
                  {log.bowling && log.bowling.overs !== '0.0' && (
                    <Badge tone="seam">
                      {log.bowling.wickets}/{log.bowling.runs} ({log.bowling.overs} ov)
                    </Badge>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default PlayerH2HView
