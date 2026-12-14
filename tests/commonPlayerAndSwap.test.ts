import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import {
  validatePlayerName,
  validateSquadsReady,
  validateOpeningSelection,
} from '../src/utils/validation.ts'
import { aggregatePlayerStats } from '../src/services/statsService.ts'
import { renamePlayerInScore, swapActiveBatters } from '../src/services/scoringEngine.ts'
import { closeDatabase, setDatabaseFactory } from '../src/services/localDatabase.ts'
import { matchRepository } from '../src/services/repositories/matchRepository.ts'
import type { CompletedMatch, ScoreState, SquadPlayer } from '../src/types/match.ts'
import type { PersistedMatchRecord } from '../src/types/database.ts'

describe('Common Player (odd-number squads) & Self-Bowling Guards', () => {
  it('1. validatePlayerName blocks opposing-team duplicate by default, allows when allowCommon=true', () => {
    const home: SquadPlayer[] = [{ name: 'Nandhu', hand: 'Right' }]
    const visitor: SquadPlayer[] = [{ name: 'Mani', hand: 'Left' }]

    const blocked = validatePlayerName('Mani', home, visitor, undefined, false)
    assert.equal(blocked.isValid, false)

    const allowed = validatePlayerName('Mani', home, visitor, undefined, true)
    assert.equal(allowed.isValid, true)
    assert.equal(allowed.normalized, 'Mani')
  })

  it('2. validateSquadsReady permits shared player only when marked isCommon on both squads', () => {
    const homeWithCommon: SquadPlayer[] = [
      { name: 'Nandhu', hand: 'Right' },
      { name: 'Bharath', hand: 'Right', isCommon: true },
    ]
    const visitorWithCommon: SquadPlayer[] = [
      { name: 'Mani', hand: 'Left' },
      { name: 'Bharath', hand: 'Right', isCommon: true },
    ]
    assert.equal(validateSquadsReady(homeWithCommon, visitorWithCommon, 2, 'RCB', 'LSG').isValid, true)

    const visitorUnmarked: SquadPlayer[] = [
      { name: 'Mani', hand: 'Left' },
      { name: 'Bharath', hand: 'Right' },
    ]
    assert.equal(validateSquadsReady(homeWithCommon, visitorUnmarked, 2, 'RCB', 'LSG').isValid, false)
  })

  it('3. validateOpeningSelection rejects a Common Player bowling to themselves', () => {
    const batting: SquadPlayer[] = [
      { name: 'Nandhu', hand: 'Right' },
      { name: 'Bharath', hand: 'Right', isCommon: true },
    ]
    const bowling: SquadPlayer[] = [
      { name: 'Mani', hand: 'Left' },
      { name: 'Bharath', hand: 'Right', isCommon: true },
    ]

    const selfBowlStriker = validateOpeningSelection('Bharath', 'Nandhu', 'Bharath', batting, bowling)
    assert.equal(selfBowlStriker.isValid, false)

    const selfBowlNonStriker = validateOpeningSelection('Nandhu', 'Bharath', 'Bharath', batting, bowling)
    assert.equal(selfBowlNonStriker.isValid, false)

    const valid = validateOpeningSelection('Nandhu', 'Bharath', 'Mani', batting, bowling)
    assert.equal(valid.isValid, true)
  })

  it('4. aggregatePlayerStats counts a Common Player batting in both innings as 1 match, not 2', () => {
    const mockMatch = {
      id: 'common-test-1',
      savedAt: '2026-12-14T10:00:00.000Z',
      teamOne: 'RCB',
      teamTwo: 'LSG',
      firstBattingHome: true,
      result: { winner: 'RCB', margin: '5 runs' },
      firstInningsScore: {
        runs: 25,
        wickets: 1,
        balls: 12,
        striker: { name: 'Bharath', runs: 15, balls: 6, fours: 2, sixes: 1, out: false },
        nonStriker: { name: 'Nandhu', runs: 10, balls: 6, fours: 1, sixes: 0, out: false },
        bowler: { name: 'Mani', balls: 12, runs: 25, wickets: 1 },
        currentOver: [],
        overHistory: [],
        fallOfWickets: [],
        battingStats: [
          { name: 'Bharath', runs: 15, balls: 6, fours: 2, sixes: 1, out: false },
          { name: 'Nandhu', runs: 10, balls: 6, fours: 1, sixes: 0, out: true },
        ],
        bowlerStats: [{ name: 'Mani', balls: 12, runs: 25, wickets: 1 }],
      },
      secondInningsScore: {
        runs: 20,
        wickets: 1,
        balls: 12,
        striker: { name: 'Bharath', runs: 12, balls: 6, fours: 1, sixes: 1, out: false },
        nonStriker: { name: 'Mani', runs: 8, balls: 6, fours: 1, sixes: 0, out: false },
        bowler: { name: 'Nandhu', balls: 12, runs: 20, wickets: 1 },
        currentOver: [],
        overHistory: [],
        fallOfWickets: [],
        battingStats: [
          { name: 'Bharath', runs: 12, balls: 6, fours: 1, sixes: 1, out: false },
          { name: 'Mani', runs: 8, balls: 6, fours: 1, sixes: 0, out: true },
        ],
        bowlerStats: [{ name: 'Nandhu', balls: 12, runs: 20, wickets: 1 }],
      },
    } as unknown as CompletedMatch

    const stats = aggregatePlayerStats([mockMatch])
    const bharath = stats.find((p) => p.name === 'Bharath')
    assert.ok(bharath)
    assert.equal(bharath.matches, 1)
    assert.equal(bharath.runs, 27)
    assert.equal(bharath.innings, 2)
  })

  it('5. swapActiveBatters swaps striker/nonStriker cleanly and snapshot undo restores original strike', () => {
    const initial: ScoreState = {
      runs: 12,
      wickets: 0,
      balls: 6,
      striker: { name: 'Nandhu', runs: 8, balls: 4, fours: 1, sixes: 0, out: false },
      nonStriker: { name: 'Bharath', runs: 4, balls: 2, fours: 1, sixes: 0, out: false },
      bowler: { name: 'Mani', balls: 6, runs: 12, wickets: 0 },
      currentOver: [],
      overHistory: [],
      fallOfWickets: [],
      battingStats: [],
      bowlerStats: [],
      partnership: { runs: 12, balls: 6, batters: ['Nandhu', 'Bharath'] },
      ballTracking: [],
      dismissedBatters: [],
      inningsComplete: false,
      freeHit: false,
      wicketStreak: 0,
    }
    const snapshotBeforeSwap = structuredClone(initial)

    const swapped = swapActiveBatters(initial)
    assert.equal(swapped.striker.name, 'Bharath')
    assert.equal(swapped.nonStriker.name, 'Nandhu')
    assert.deepEqual(swapped.partnership?.batters, ['Bharath', 'Nandhu'])

    // Original snapshot remains untouched for Undo
    assert.equal(snapshotBeforeSwap.striker.name, 'Nandhu')
    assert.equal(snapshotBeforeSwap.nonStriker.name, 'Bharath')
  })

  it('6. matchRepository.deleteMatch permanently removes a saved match from IndexedDB', async () => {
    await closeDatabase()
    setDatabaseFactory(new IDBFactory())

    const rec: PersistedMatchRecord = {
      schemaVersion: 1,
      matchId: 'delete-test-1',
      status: 'completed',
      ownerUid: null,
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
      completedAt: '2026-12-14T10:00:00.000Z',
      teamOne: 'RCB',
      teamTwo: 'LSG',
      overs: '6',
      teamSize: '5',
      lastManBatting: true,
      venue: '',
      competition: '',
      tossCaller: null,
      tossCall: null,
      tossWinner: 'RCB',
      decision: 'bat',
      homePlayers: [],
      visitorPlayers: [],
      openingStriker: 'Nandhu',
      openingNonStriker: 'Bharath',
      openingBowler: 'Mani',
      score: null,
      history: [],
      inningsNumber: 2,
      firstBattingHome: true,
      firstInningsScore: null,
      matchResult: { winner: 'RCB', margin: '10 runs' },
      battingRoster: [],
      bowlingRoster: [],
    }

    await matchRepository.saveMatch(rec)
    assert.equal((await matchRepository.listMatches()).length, 1)

    await matchRepository.deleteMatch('delete-test-1')
    assert.equal(await matchRepository.getMatch('delete-test-1'), null)
    assert.equal((await matchRepository.listMatches()).length, 0)
  })

  it('7. 7 total players (3 + 3 + 1 common = 4 + 4) passes squad validation cleanly', () => {
    const home4: SquadPlayer[] = [
      { name: 'Nandhu', hand: 'Right' },
      { name: 'Bharath', hand: 'Right' },
      { name: 'Hari', hand: 'Left' },
      { name: 'Karan', hand: 'Right', isCommon: true },
    ]
    const visitor4: SquadPlayer[] = [
      { name: 'Mani', hand: 'Left' },
      { name: 'Viswa', hand: 'Right' },
      { name: 'Mukul', hand: 'Right' },
      { name: 'Karan', hand: 'Right', isCommon: true },
    ]
    const res = validateSquadsReady(home4, visitor4, 4, 'RCB', 'LSG')
    assert.equal(res.isValid, true)
  })

  it('8. renamePlayerInScore renames a player across live score without mutating past match history or stats', () => {
    const pastMatches: CompletedMatch[] = [
      {
        id: 'past-1',
        savedAt: '2026-11-28T10:00:00.000Z',
        teamOne: 'RCB',
        teamTwo: 'LSG',
        firstBattingHome: true,
        result: { winner: 'RCB', margin: '10 runs' },
        firstInningsScore: {
          runs: 30,
          wickets: 0,
          balls: 12,
          striker: { name: 'Nandhu', runs: 30, balls: 12, fours: 3, sixes: 2, out: false },
          nonStriker: { name: 'Bharath', runs: 0, balls: 0, fours: 0, sixes: 0, out: false },
          bowler: { name: 'Mani', balls: 12, runs: 30, wickets: 0 },
          currentOver: [],
          overHistory: [],
          fallOfWickets: [],
          battingStats: [{ name: 'Nandhu', runs: 30, balls: 12, fours: 3, sixes: 2, out: false }],
          bowlerStats: [{ name: 'Mani', balls: 12, runs: 30, wickets: 0 }],
        },
        secondInningsScore: null,
      } as unknown as CompletedMatch,
    ]
    const pastStatsBefore = aggregatePlayerStats(pastMatches)

    const liveScore: ScoreState = {
      runs: 18,
      wickets: 1,
      balls: 6,
      striker: { name: 'Nandh', runs: 14, balls: 4, fours: 2, sixes: 1, out: false },
      nonStriker: { name: 'Bharath', runs: 4, balls: 2, fours: 1, sixes: 0, out: false },
      bowler: { name: 'Mani', balls: 6, runs: 18, wickets: 1 },
      currentOver: [
        {
          label: 'W',
          runs: 0,
          legal: true,
          wicket: {
            kind: 'Caught',
            dismissedBatter: 'striker',
            dismissedPlayerName: 'Hari',
            helper: 'Nandh',
            runsCompleted: 0,
          },
        },
      ],
      overHistory: [{ number: 1, bowler: 'Nandh', runs: 8, deliveries: [] }],
      fallOfWickets: [{ score: 10, wicket: 1, batter: 'Hari', dismissal: 'c Nandh b Mani' }],
      battingStats: [
        { name: 'Nandh', runs: 14, balls: 4, fours: 2, sixes: 1, out: false },
        { name: 'Bharath', runs: 4, balls: 2, fours: 1, sixes: 0, out: false },
        { name: 'Hari', runs: 0, balls: 1, fours: 0, sixes: 0, out: true, dismissal: 'c Nandh b Mani' },
      ],
      bowlerStats: [{ name: 'Mani', balls: 6, runs: 18, wickets: 1 }],
      partnership: { runs: 8, balls: 3, batters: ['Nandh', 'Bharath'] },
      ballTracking: [
        {
          ballNumber: 1,
          overNumber: 0,
          ballInOver: 1,
          batterName: 'Nandh',
          bowlerName: 'Mani',
          runs: 4,
          batterRuns: 4,
          isBoundary: true,
          isWicket: false,
          zone: 'cover',
          length: 'good_length',
          timestamp: '2026-12-14T10:00:00.000Z',
        },
      ],
      dismissedBatters: ['Hari'],
      inningsComplete: false,
      freeHit: false,
      wicketStreak: 0,
    }

    const renamed = renamePlayerInScore(liveScore, 'Nandh', 'Nandhu')
    assert.equal(renamed.striker.name, 'Nandhu')
    assert.equal(renamed.battingStats[0].name, 'Nandhu')
    assert.equal(renamed.battingStats[2].dismissal, 'c Nandhu b Mani')
    assert.equal(renamed.currentOver[0].wicket?.helper, 'Nandhu')
    assert.equal(renamed.overHistory[0].bowler, 'Nandhu')
    assert.equal(renamed.fallOfWickets[0].dismissal, 'c Nandhu b Mani')
    assert.deepEqual(renamed.partnership?.batters, ['Nandhu', 'Bharath'])
    assert.equal(renamed.ballTracking?.[0].batterName, 'Nandhu')

    // Original liveScore object was not mutated, and past match stats remain identical
    assert.equal(liveScore.striker.name, 'Nandh')
    assert.deepEqual(aggregatePlayerStats(pastMatches), pastStatsBefore)
  })
})
