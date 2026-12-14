import type { CompletedMatch, ScoreState } from '../types/match.ts'

export interface TournamentTeamRow {
  name: string
  played: number
  wins: number
  losses: number
  ties: number
  points: number
  runsFor: number
  oversFaced: number
  runsAgainst: number
  oversBowled: number
  nrr: number
}

export interface CapLeader {
  name: string
  team: string
  primaryStat: number
  secondaryText: string
}

export interface TournamentSummary {
  competition: string
  matchCount: number
  standings: TournamentTeamRow[]
  orangeCap: CapLeader | null
  purpleCap: CapLeader | null
}

/**
 * Returns effective overs faced for NRR calculation.
 * Per ICC rules, if a batting side is bowled all out before completing their
 * full allocation of overs, their full scheduled overs (maxOvers) are used.
 */
function effectiveOversForNrr(
  innings: ScoreState,
  wasAllOut: boolean,
): number {
  const actualOvers = innings.balls / 6
  if (wasAllOut && innings.maxOvers && innings.maxOvers > actualOvers) {
    return innings.maxOvers
  }
  return actualOvers
}

export function listCompetitions(matches: CompletedMatch[]): string[] {
  const set = new Set<string>()
  for (const m of matches) {
    const comp = m.competition?.trim()
    if (comp) set.add(comp)
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function computeTournamentStandings(
  matches: CompletedMatch[],
  competition = 'ALL',
): TournamentSummary {
  const filtered =
    competition === 'ALL'
      ? matches
      : matches.filter((m) => (m.competition?.trim() || '') === competition)

  const table = new Map<string, TournamentTeamRow>()
  const ensureTeam = (name: string): TournamentTeamRow => {
    const existing = table.get(name)
    if (existing) return existing
    const row: TournamentTeamRow = {
      name,
      played: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      points: 0,
      runsFor: 0,
      oversFaced: 0,
      runsAgainst: 0,
      oversBowled: 0,
      nrr: 0,
    }
    table.set(name, row)
    return row
  }

  const battingTotals = new Map<
    string,
    { name: string; team: string; runs: number; balls: number }
  >()
  const bowlingTotals = new Map<
    string,
    { name: string; team: string; wickets: number; runs: number; balls: number }
  >()

  for (const match of filtered) {
    const firstTeam = match.firstBattingHome ? match.teamOne : match.teamTwo
    const secondTeam = match.firstBattingHome ? match.teamTwo : match.teamOne
    const rowA = ensureTeam(firstTeam)
    const rowB = ensureTeam(secondTeam)

    rowA.played += 1
    rowB.played += 1

    const winner = match.result?.winner ?? ''
    if (winner === 'Match Tied' || winner === 'Match Drawn') {
      rowA.ties += 1
      rowB.ties += 1
      rowA.points += 1
      rowB.points += 1
    } else if (winner === firstTeam) {
      rowA.wins += 1
      rowA.points += 2
      rowB.losses += 1
    } else if (winner === secondTeam) {
      rowB.wins += 1
      rowB.points += 2
      rowA.losses += 1
    }

    const inn1 = match.firstInningsScore
    const inn2 = match.secondInningsScore

    if (inn1) {
      const allOut1 =
        inn1.inningsComplete &&
        Boolean(inn1.maxOvers) &&
        inn1.balls < (inn1.maxOvers ?? 0) * 6
      const ov1 = effectiveOversForNrr(inn1, allOut1)
      rowA.runsFor += inn1.runs
      rowA.oversFaced += ov1
      rowB.runsAgainst += inn1.runs
      rowB.oversBowled += ov1

      for (const p of inn1.battingStats) {
        if (!p.name || p.name === 'Choose next batter') continue
        const key = `${firstTeam}::${p.name}`
        const cur = battingTotals.get(key) ?? {
          name: p.name,
          team: firstTeam,
          runs: 0,
          balls: 0,
        }
        cur.runs += p.runs
        cur.balls += p.balls
        battingTotals.set(key, cur)
      }
      for (const b of inn1.bowlerStats) {
        if (!b.name) continue
        const key = `${secondTeam}::${b.name}`
        const cur = bowlingTotals.get(key) ?? {
          name: b.name,
          team: secondTeam,
          wickets: 0,
          runs: 0,
          balls: 0,
        }
        cur.wickets += b.wickets
        cur.runs += b.runs
        cur.balls += b.balls
        bowlingTotals.set(key, cur)
      }
    }

    if (inn2) {
      const target = (inn1?.runs ?? 0) + 1
      const chased = inn2.runs >= target
      const allOut2 =
        !chased &&
        inn2.inningsComplete &&
        Boolean(inn2.maxOvers) &&
        inn2.balls < (inn2.maxOvers ?? 0) * 6
      const ov2 = effectiveOversForNrr(inn2, allOut2)
      rowB.runsFor += inn2.runs
      rowB.oversFaced += ov2
      rowA.runsAgainst += inn2.runs
      rowA.oversBowled += ov2

      for (const p of inn2.battingStats) {
        if (!p.name || p.name === 'Choose next batter') continue
        const key = `${secondTeam}::${p.name}`
        const cur = battingTotals.get(key) ?? {
          name: p.name,
          team: secondTeam,
          runs: 0,
          balls: 0,
        }
        cur.runs += p.runs
        cur.balls += p.balls
        battingTotals.set(key, cur)
      }
      for (const b of inn2.bowlerStats) {
        if (!b.name) continue
        const key = `${firstTeam}::${b.name}`
        const cur = bowlingTotals.get(key) ?? {
          name: b.name,
          team: firstTeam,
          wickets: 0,
          runs: 0,
          balls: 0,
        }
        cur.wickets += b.wickets
        cur.runs += b.runs
        cur.balls += b.balls
        bowlingTotals.set(key, cur)
      }
    }
  }

  const standings = Array.from(table.values())
    .map((row) => {
      const rfRate = row.oversFaced > 0 ? row.runsFor / row.oversFaced : 0
      const raRate = row.oversBowled > 0 ? row.runsAgainst / row.oversBowled : 0
      return {
        ...row,
        nrr: Number((rfRate - raRate).toFixed(3)),
      }
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.nrr - a.nrr ||
        b.wins - a.wins ||
        a.name.localeCompare(b.name),
    )

  const topBatter = Array.from(battingTotals.values())
    .filter((b) => b.runs > 0)
    .sort((a, b) => {
      if (b.runs !== a.runs) return b.runs - a.runs
      const srA = a.balls > 0 ? a.runs / a.balls : 0
      const srB = b.balls > 0 ? b.runs / b.balls : 0
      return srB - srA
    })[0]

  const topBowler = Array.from(bowlingTotals.values())
    .filter((b) => b.wickets > 0)
    .sort((a, b) => {
      if (b.wickets !== a.wickets) return b.wickets - a.wickets
      const ecoA = a.balls > 0 ? a.runs / (a.balls / 6) : 99
      const ecoB = b.balls > 0 ? b.runs / (b.balls / 6) : 99
      return ecoA - ecoB
    })[0]

  return {
    competition,
    matchCount: filtered.length,
    standings,
    orangeCap: topBatter
      ? {
          name: topBatter.name,
          team: topBatter.team,
          primaryStat: topBatter.runs,
          secondaryText: `${topBatter.runs} runs · SR ${
            topBatter.balls > 0
              ? ((topBatter.runs / topBatter.balls) * 100).toFixed(1)
              : '0.0'
          }`,
        }
      : null,
    purpleCap: topBowler
      ? {
          name: topBowler.name,
          team: topBowler.team,
          primaryStat: topBowler.wickets,
          secondaryText: `${topBowler.wickets} ${
            topBowler.wickets === 1 ? 'wkt' : 'wkts'
          } · Econ ${
            topBowler.balls > 0
              ? (topBowler.runs / (topBowler.balls / 6)).toFixed(2)
              : '0.00'
          }`,
        }
      : null,
  }
}
