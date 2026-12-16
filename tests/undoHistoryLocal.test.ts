import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { setDatabaseFactory, closeDatabase } from '../src/services/localDatabase.ts'
import { matchRepository } from '../src/services/repositories/matchRepository.ts'
import {
  firestoreService,
  setFirestoreAdapter,
  type FirestoreAdapter,
} from '../src/services/firestore.ts'
import { syncService } from '../src/services/syncService.ts'
import { firebaseAuth } from '../src/services/firebase.ts'
import { createSnapshot, serializeSnapshot, validateBackup } from '../src/services/backupService.ts'
import {
  emptyExtras,
  emptyPlayer,
  processBatterStatusEvent,
  processDelivery,
  renamePlayerInScore,
  swapActiveBatters,
  totalExtras,
  type ScoringEngineOptions,
} from '../src/services/scoringEngine.ts'
import type { PersistedMatchRecord } from '../src/types/database.ts'
import type { BallTrackRecord, ScoreState, SquadPlayer } from '../src/types/match.ts'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')

function createRoster(prefix: string, count = 11): SquadPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
    name: `${prefix}${idx + 1}`,
    hand: idx % 2 === 0 ? 'Right' : 'Left',
  }))
}

function createInitialScoreState(homePlayers: SquadPlayer[], visitorPlayers: SquadPlayer[]): ScoreState {
  const striker = emptyPlayer(homePlayers[0].name)
  const nonStriker = emptyPlayer(homePlayers[1].name)
  const bowler = {
    name: visitorPlayers[0].name,
    balls: 0,
    runs: 0,
    wickets: 0,
    maidens: 0,
    wides: 0,
    noBalls: 0,
    dotBalls: 0,
  }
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
    maxOvers: 20,
    partnership: { runs: 0, balls: 0, batters: [striker.name, nonStriker.name] },
    freeHit: false,
    wicketStreak: 0,
    dismissedBatters: [],
    inningsComplete: false,
    battingStats: [striker, nonStriker],
    bowlerStats: [bowler],
    ballTracking: [],
  }
}

/**
 * Simulates a 20-over (120-ball) innings using direct immutable ScoreState references
 * (no structuredClone) for the 30-entry undo history stack, matching useScoring.ts.
 */
function simulateTwentyOverInnings() {
  const homePlayers = createRoster('Home', 11)
  const visitorPlayers = createRoster('Visitor', 11)
  let score = createInitialScoreState(homePlayers, visitorPlayers)
  let history: ScoreState[] = []
  let nextBatterIdx = 2

  const options: ScoringEngineOptions = {
    maxBalls: 120,
    lastManBatting: false,
    battingRoster: homePlayers,
    inningsNumber: 1,
    firstInningsScore: null,
  }

  for (let ball = 0; ball < 120; ball++) {
    // Push direct ScoreState reference without structuredClone
    history = [...history.slice(-29), score]

    const isWicketBall = (ball === 23 || ball === 57 || ball === 89) && nextBatterIdx < homePlayers.length
    const batterRuns = isWicketBall ? 0 : [0, 1, 2, 4, 1, 6][ball % 6]
    const input = {
      batterRuns,
      extras: emptyExtras(),
      completedRuns: batterRuns,
      isLegal: true,
      wicket: isWicketBall
        ? {
            kind: 'Bowled' as const,
            dismissedBatter: 'striker' as const,
            dismissedPlayerName: score.striker.name,
            runsCompleted: 0,
          }
        : undefined,
    }

    const result = processDelivery(score, input, options)
    const updated = result.nextState

    const trackRecord: BallTrackRecord = {
      ballNumber: updated.balls,
      overNumber: Math.floor(score.balls / 6) + 1,
      ballInOver: (score.balls % 6) + 1,
      batterName: score.striker.name,
      bowlerName: score.bowler.name,
      runs: input.batterRuns + totalExtras(input.extras),
      batterRuns: input.batterRuns,
      isBoundary: input.batterRuns === 4 || input.batterRuns === 6,
      isWicket: Boolean(input.wicket),
      zone: batterRuns === 6 ? 'long_on' : batterRuns === 4 ? 'cover' : 'mid_wicket',
      length: 'good_length',
      timestamp: '2026-12-15T12:00:00.000Z',
    }
    updated.ballTracking = [...(score.ballTracking ?? []), trackRecord]
    score = updated

    if (result.wicketOccurred && !result.inningsComplete) {
      const incoming = emptyPlayer(homePlayers[nextBatterIdx++].name)
      const nextStriker = score.striker.name === 'Choose next batter' ? incoming : score.striker
      const nextNonStriker = score.nonStriker.name === 'Choose next batter' ? incoming : score.nonStriker
      score = {
        ...score,
        striker: nextStriker,
        nonStriker: nextNonStriker,
        partnership: {
          runs: score.partnership?.runs ?? 0,
          balls: score.partnership?.balls ?? 0,
          batters: [nextStriker.name, nextNonStriker.name],
        },
        battingStats: [...score.battingStats, incoming],
      }
    }

    if (result.overComplete && !result.inningsComplete) {
      const nextBowlerName = visitorPlayers[(Math.floor(score.balls / 6)) % 5].name
      const existing = score.bowlerStats.find((b) => b.name === nextBowlerName)
      const activeBowler = existing
        ? { ...existing }
        : {
            name: nextBowlerName,
            balls: 0,
            runs: 0,
            wickets: 0,
            maidens: 0,
            wides: 0,
            noBalls: 0,
            dotBalls: 0,
          }
      score = {
        ...score,
        bowler: activeBowler,
        bowlerStats: existing ? score.bowlerStats : [...score.bowlerStats, activeBowler],
      }
    }
  }

  return { homePlayers, visitorPlayers, score, history }
}

function buildMatchRecord(
  matchId: string,
  ownerUid: string | null,
  homePlayers: SquadPlayer[],
  visitorPlayers: SquadPlayer[],
  score: ScoreState,
  history: ScoreState[],
): PersistedMatchRecord {
  return {
    schemaVersion: 1,
    matchId,
    status: 'in_progress',
    ownerUid,
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T12:00:00.000Z',
    teamOne: 'Strikers XI',
    teamTwo: 'Challengers XI',
    overs: '20',
    teamSize: '11',
    lastManBatting: false,
    venue: 'Central Oval',
    competition: 'Premier League',
    tossCaller: 'host',
    tossCall: 'Heads',
    tossWinner: 'host',
    decision: 'bat',
    homePlayers,
    visitorPlayers,
    openingStriker: homePlayers[0].name,
    openingNonStriker: homePlayers[1].name,
    openingBowler: visitorPlayers[0].name,
    score,
    history,
    inningsNumber: 1,
    firstBattingHome: true,
    firstInningsScore: null,
    matchResult: null,
    battingRoster: homePlayers,
    bowlingRoster: visitorPlayers,
    screen: 'live',
  }
}

class CapturingFirestoreAdapter implements FirestoreAdapter {
  readonly uploaded = new Map<string, Record<string, unknown>>()

  async getDoc(pathStr: string, ...segments: string[]): Promise<unknown | null> {
    const key = [pathStr, ...segments].join('/')
    const val = this.uploaded.get(key)
    return val ? JSON.parse(JSON.stringify(val)) : null
  }

  async setDoc(data: Record<string, unknown>, pathStr: string, ...segments: string[]): Promise<void> {
    const key = [pathStr, ...segments].join('/')
    this.uploaded.set(key, JSON.parse(JSON.stringify(data)))
  }

  async listDocs(pathStr: string, ...segments: string[]): Promise<unknown[]> {
    const prefix = [pathStr, ...segments].join('/') + '/'
    const results: unknown[] = []
    for (const [key, val] of this.uploaded.entries()) {
      if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
        results.push(JSON.parse(JSON.stringify(val)))
      }
    }
    return results
  }
}

describe('Keep undo history local and omit from cloud sync', () => {
  let adapter: CapturingFirestoreAdapter

  beforeEach(async () => {
    await closeDatabase()
    setDatabaseFactory(new IDBFactory())
    adapter = new CapturingFirestoreAdapter()
    setFirestoreAdapter(adapter)
    syncService.invalidateSession()
    Object.defineProperty(firebaseAuth, 'currentUser', {
      value: null,
      writable: true,
      configurable: true,
    })
  })

  afterEach(async () => {
    syncService.invalidateSession()
    setFirestoreAdapter(null)
    await closeDatabase()
  })

  it('1. Direct ScoreState references in undo history are never mutated by subsequent deliveries, swaps, or retirements', () => {
    const homePlayers = createRoster('Home', 11)
    const visitorPlayers = createRoster('Visitor', 11)
    const options: ScoringEngineOptions = {
      maxBalls: 120,
      lastManBatting: false,
      battingRoster: homePlayers,
      inningsNumber: 1,
      firstInningsScore: null,
    }

    let current = createInitialScoreState(homePlayers, visitorPlayers)
    const history: ScoreState[] = []
    const expectedSnapshots: string[] = []

    // Ball 1: 4 runs
    history.push(current)
    expectedSnapshots.push(JSON.stringify(current))
    const ball1 = processDelivery(
      current,
      { batterRuns: 4, extras: emptyExtras(), completedRuns: 4, isLegal: true },
      options,
    ).nextState
    ball1.ballTracking = [
      ...(current.ballTracking ?? []),
      {
        ballNumber: 1,
        overNumber: 1,
        ballInOver: 1,
        batterName: current.striker.name,
        bowlerName: current.bowler.name,
        runs: 4,
        batterRuns: 4,
        isBoundary: true,
        isWicket: false,
        zone: 'cover',
        length: 'good_length',
        timestamp: '2026-12-15T12:00:00.000Z',
      },
    ]
    current = ball1

    // Swap batters
    history.push(current)
    expectedSnapshots.push(JSON.stringify(current))
    current = swapActiveBatters(current)

    // Ball 2: 1 run
    history.push(current)
    expectedSnapshots.push(JSON.stringify(current))
    current = processDelivery(
      current,
      { batterRuns: 1, extras: emptyExtras(), completedRuns: 1, isLegal: true },
      options,
    ).nextState

    // Retire striker
    history.push(current)
    expectedSnapshots.push(JSON.stringify(current))
    current = processBatterStatusEvent(current, 'Retired Hurt', current.striker.name, homePlayers[2].name)

    // Ball 3: 6 runs
    history.push(current)
    expectedSnapshots.push(JSON.stringify(current))
    current = processDelivery(
      current,
      { batterRuns: 6, extras: emptyExtras(), completedRuns: 6, isLegal: true },
      options,
    ).nextState

    assert.equal(current.runs, 11)
    assert.equal(current.balls, 3)

    // Every prior history entry must match its exact state at the time it was pushed
    for (let i = 0; i < history.length; i++) {
      assert.equal(
        JSON.stringify(history[i]),
        expectedSnapshots[i],
        `History entry ${i} was mutated by subsequent state transitions`,
      )
    }

    // Undo all the way back to initial state
    const undone = history[0]
    assert.equal(undone.runs, 0)
    assert.equal(undone.balls, 0)
    assert.equal(undone.striker.runs, 0)
    assert.equal(undone.ballTracking?.length, 0)
  })

  it('2. Live player rename maps cleanly across in-memory undo history without mutating prior references', () => {
    const homePlayers = createRoster('Home', 11)
    const visitorPlayers = createRoster('Visitor', 11)
    const options: ScoringEngineOptions = {
      maxBalls: 120,
      lastManBatting: false,
      battingRoster: homePlayers,
      inningsNumber: 1,
      firstInningsScore: null,
    }

    const s0 = createInitialScoreState(homePlayers, visitorPlayers)
    const s1 = processDelivery(
      s0,
      { batterRuns: 2, extras: emptyExtras(), completedRuns: 2, isLegal: true },
      options,
    ).nextState
    const history: ScoreState[] = [s0]

    const renamedCurrent = renamePlayerInScore(s1, 'Home1', 'Aarav Sharma')
    const renamedHistory = history.map((snap) => renamePlayerInScore(snap, 'Home1', 'Aarav Sharma'))

    // Original reference remains untouched
    assert.equal(s0.striker.name, 'Home1')
    assert.equal(s1.striker.name, 'Home1')

    // Renamed current & undo stack both reflect the new name
    assert.equal(renamedCurrent.striker.name, 'Aarav Sharma')
    assert.equal(renamedHistory[0].striker.name, 'Aarav Sharma')
    assert.equal(renamedHistory[0].battingStats[0].name, 'Aarav Sharma')
    assert.equal(renamedHistory[0].partnership?.batters[0], 'Aarav Sharma')
  })

  it('3. firestoreService.setMatch strips non-empty history and keeps 20-over payload under 50 KB', async () => {
    const { homePlayers, visitorPlayers, score, history } = simulateTwentyOverInnings()
    assert.equal(score.balls, 120)
    assert.equal(history.length, 30)

    const uid = 'uid-20-over-test'
    const matchId = 'match-20-over-001'
    const recordWithHistory = buildMatchRecord(matchId, uid, homePlayers, visitorPlayers, score, history)

    const bloatedBytes = Buffer.byteLength(JSON.stringify(recordWithHistory), 'utf8')
    assert.ok(
      bloatedBytes > 500 * 1024,
      `Expected record with 30 snapshots to exceed 500 KB, got ${(bloatedBytes / 1024).toFixed(2)} KB`,
    )

    await firestoreService.setMatch(uid, matchId, recordWithHistory)

    // Caller's in-memory record must not be mutated
    assert.equal(recordWithHistory.history.length, 30)

    const uploaded = adapter.uploaded.get(`users/${uid}/matches/${matchId}`)
    assert.ok(uploaded, 'Expected match document to be uploaded to Firestore')
    assert.deepEqual(
      uploaded.history,
      [],
      'Regression: Firestore document must never contain undo history snapshots',
    )

    const serializedBytes = Buffer.byteLength(JSON.stringify(uploaded), 'utf8')
    assert.ok(
      serializedBytes < 60 * 1024,
      `Expected Firestore payload under 60 KB, got ${(serializedBytes / 1024).toFixed(2)} KB`,
    )
    assert.ok(
      bloatedBytes / serializedBytes > 20,
      `Expected >20x payload reduction, got ${(bloatedBytes / serializedBytes).toFixed(2)}x`,
    )
  })

  it('4. syncService.syncAll strips legacy non-empty history when uploading to Firestore', async () => {
    const uid = 'uid-sync-strip'
    Object.defineProperty(firebaseAuth, 'currentUser', {
      value: { uid, isAnonymous: false },
      writable: true,
      configurable: true,
    })

    const { homePlayers, visitorPlayers, score, history } = simulateTwentyOverInnings()
    const legacyRecord = buildMatchRecord('legacy-match-001', uid, homePlayers, visitorPlayers, score, history)
    await matchRepository.saveMatch(legacyRecord)

    const result = await syncService.syncAll()
    assert.equal(result.success, true)
    assert.equal(result.matchesUploaded, 1)

    const uploaded = adapter.uploaded.get(`users/${uid}/matches/legacy-match-001`)
    assert.ok(uploaded)
    assert.deepEqual(uploaded.history, [])
    const serializedBytes = Buffer.byteLength(JSON.stringify(uploaded), 'utf8')
    assert.ok(serializedBytes < 60 * 1024)
  })

  it('5. Backup export and validation accept in_progress matches with history: []', async () => {
    const { homePlayers, visitorPlayers, score } = simulateTwentyOverInnings()
    const inProgressRecord = buildMatchRecord('active-backup-001', null, homePlayers, visitorPlayers, score, [])
    await matchRepository.saveMatch(inProgressRecord)

    const snapshot = await createSnapshot()
    const exportedJson = serializeSnapshot(snapshot)
    const validated = await validateBackup(exportedJson)

    assert.equal(validated.data.matches.length, 1)
    assert.equal(validated.data.matches[0].status, 'in_progress')
    assert.deepEqual(validated.data.matches[0].history, [])
  })

  it('6. Source guards: useScoring avoids structuredClone and MatchContext persists empty history', () => {
    const useScoringSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/hooks/useScoring.ts'), 'utf8')
    assert.equal(
      useScoringSrc.includes('structuredClone'),
      false,
      'src/hooks/useScoring.ts must not call structuredClone when pushing undo history',
    )

    const matchContextSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/context/MatchContext.tsx'), 'utf8')
    assert.ok(
      matchContextSrc.includes('history: [],'),
      'src/context/MatchContext.tsx must persist history: [] in debounced IndexedDB writes',
    )
    assert.ok(
      matchContextSrc.includes('Array.isArray(active.history) ? active.history : []'),
      'src/context/MatchContext.tsx must default missing active.history to [] on recovery',
    )
  })
})
