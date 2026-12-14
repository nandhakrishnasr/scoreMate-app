import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  validatePlayerName,
  validateSquadsReady,
  validateOpeningSelection,
} from '../src/utils/validation.ts'
import { aggregatePlayerStats } from '../src/services/statsService.ts'
import type { CompletedMatch, SquadPlayer } from '../src/types/match.ts'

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
})
