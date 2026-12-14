import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyExtras,
  emptyPlayer,
  hasBowlerReachedQuota,
  processDelivery,
} from '../src/services/scoringEngine.ts'
import {
  computeTournamentStandings,
  listCompetitions,
} from '../src/services/tournamentService.ts'
import {
  buildCloudLiveUrl,
  extractCloudLiveCodeFromUrl,
  generateLiveShareCode,
} from '../src/services/liveStreamCloudService.ts'
import type { CompletedMatch, ScoreState } from '../src/types/match.ts'

function makeScore(overrides: Partial<ScoreState> = {}): ScoreState {
  const striker = emptyPlayer('Virat')
  const nonStriker = emptyPlayer('Rohit')
  const bowler = { name: 'Bumrah', balls: 0, runs: 0, wickets: 0 }
  return {
    runs: 0,
    wickets: 0,
    balls: 0,
    striker,
    nonStriker,
    bowler,
    currentOver: [],
    overHistory: [],
    fallOfWickets: [],
    maxOvers: 6,
    partnership: { runs: 0, balls: 0, batters: ['Virat', 'Rohit'] },
    freeHit: false,
    wicketStreak: 0,
    dismissedBatters: [],
    inningsComplete: false,
    battingStats: [striker, nonStriker],
    bowlerStats: [bowler],
    ...overrides,
  }
}

describe('Phase D — Gully Rules Pack, Tournament NRR/Caps & Cloud Live Stream', () => {
  it('Gully Rules: disables Free Hit after No-Ball when freeHitEnabled is false', () => {
    const state = makeScore()
    const res = processDelivery(
      state,
      {
        batterRuns: 0,
        extras: { ...emptyExtras(), noBalls: 1 },
        completedRuns: 0,
        isLegal: false,
      },
      {
        maxBalls: 36,
        lastManBatting: false,
        battingRoster: [
          { name: 'Virat', hand: 'Right' },
          { name: 'Rohit', hand: 'Right' },
          { name: 'Surya', hand: 'Right' },
        ],
        inningsNumber: 1,
        firstInningsScore: null,
        rules: { freeHitEnabled: false },
      },
    )

    assert.equal(res.nextState.runs, 1)
    assert.equal(res.nextState.freeHit, false)
  })

  it('Gully Rules: hasBowlerReachedQuota detects bowlers at max overs limit', () => {
    const state = makeScore({
      bowlerStats: [
        { name: 'Bumrah', balls: 12, runs: 14, wickets: 2 },
        { name: 'Shami', balls: 6, runs: 8, wickets: 1 },
      ],
    })

    assert.equal(hasBowlerReachedQuota(state, 'Bumrah', 2), true)
    assert.equal(hasBowlerReachedQuota(state, 'Shami', 2), false)
    assert.equal(hasBowlerReachedQuota(state, 'Bumrah', 0), false)
  })

  it('Tournament: computes Points Table, ICC NRR, Orange Cap, and Purple Cap', () => {
    const inn1 = makeScore({
      runs: 60,
      wickets: 2,
      balls: 36,
      maxOvers: 6,
      inningsComplete: true,
      battingStats: [
        { name: 'Virat', runs: 42, balls: 20, fours: 4, sixes: 2, out: false },
        { name: 'Rohit', runs: 18, balls: 16, fours: 2, sixes: 0, out: true },
      ],
      bowlerStats: [{ name: 'Starc', balls: 12, runs: 22, wickets: 2 }],
    })
    const inn2 = makeScore({
      runs: 62,
      wickets: 1,
      balls: 30,
      maxOvers: 6,
      inningsComplete: true,
      battingStats: [
        { name: 'Head', runs: 48, balls: 18, fours: 5, sixes: 3, out: false },
      ],
      bowlerStats: [{ name: 'Bumrah', balls: 12, runs: 16, wickets: 1 }],
    })

    const match: CompletedMatch = {
      id: 'm1',
      savedAt: '2026-11-30T12:00:00.000Z',
      teamOne: 'Mumbai',
      teamTwo: 'Sydney',
      firstBattingHome: true,
      firstInningsScore: inn1,
      secondInningsScore: inn2,
      result: { winner: 'Sydney', margin: '9 wickets' },
      competition: 'Street Premier League',
    }

    assert.deepEqual(listCompetitions([match]), ['Street Premier League'])

    const summary = computeTournamentStandings([match], 'Street Premier League')
    assert.equal(summary.standings.length, 2)
    assert.equal(summary.standings[0].name, 'Sydney')
    assert.equal(summary.standings[0].points, 2)
    // Sydney: 62/5 overs = 12.400 RR; conceded 60/6 = 10.000 RR => +2.400 NRR
    assert.equal(summary.standings[0].nrr, 2.4)
    assert.equal(summary.standings[1].name, 'Mumbai')
    assert.equal(summary.standings[1].nrr, -2.4)
    assert.equal(summary.orangeCap?.name, 'Head')
    assert.equal(summary.orangeCap?.primaryStat, 48)
    assert.equal(summary.purpleCap?.name, 'Starc')
    assert.equal(summary.purpleCap?.primaryStat, 2)
  })

  it('Super Over: maxWickets=2 ends innings after 2 wickets even with 11-player squad', () => {
    const squad11 = Array.from({ length: 11 }, (_, i) => ({
      name: `Player ${i + 1}`,
      hand: 'Right' as const,
    }))
    const state = makeScore({ wickets: 1, maxOvers: 1 })
    const res = processDelivery(
      state,
      {
        batterRuns: 0,
        extras: emptyExtras(),
        completedRuns: 0,
        isLegal: true,
        wicket: {
          kind: 'Bowled',
          dismissedBatter: 'striker',
          dismissedPlayerName: 'Virat',
          runsCompleted: 0,
        },
      },
      {
        maxBalls: 6,
        maxWickets: 2,
        lastManBatting: false,
        battingRoster: squad11,
        inningsNumber: 1,
        firstInningsScore: null,
      },
    )

    assert.equal(res.nextState.wickets, 2)
    assert.equal(res.inningsComplete, true)
  })

  it('Cloud Live Stream: generates and parses #live-cloud share codes cleanly', () => {
    const code = generateLiveShareCode(6)
    assert.match(code, /^[A-Z0-9]{6}$/)
    const url = buildCloudLiveUrl(code, 'https://scoremate.app/')
    assert.equal(url, `https://scoremate.app/#live-cloud=${code}`)
    assert.equal(extractCloudLiveCodeFromUrl(url), code)
    assert.equal(extractCloudLiveCodeFromUrl('https://scoremate.app/#other=123'), null)
  })
})
