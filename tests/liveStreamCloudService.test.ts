import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import type { LiveMatchSnapshot } from '../src/types/match.ts'
import {
  cancelPendingCloudPublish,
  publishLiveMatchSnapshot,
  setLiveStreamCloudAdapter,
  stopCloudLiveMatch,
  stripUndefined,
} from '../src/services/liveStreamCloudService.ts'

function makeSnapshot(runs: number, balls: number, overrides: Partial<LiveMatchSnapshot> = {}): LiveMatchSnapshot {
  return {
    version: 1,
    id: 'IND-AUS-20',
    teamOne: 'India',
    teamTwo: 'Australia',
    overs: 20,
    inningsNumber: 1,
    firstBattingHome: true,
    venue: undefined,
    competition: undefined,
    target: null,
    timestamp: `2026-12-15T20:00:${String(balls).padStart(2, '0')}Z`,
    score: {
      runs,
      wickets: 0,
      balls,
      striker: { name: 'Virat', runs, balls, fours: 0, sixes: 0 },
      nonStriker: { name: 'Rohit', runs: 0, balls: 0, fours: 0, sixes: 0 },
      bowler: { name: 'Starc', balls, runs, wickets: 0 },
      currentOver: [],
      overHistory: [],
      battingStats: [{ name: 'Virat', runs, balls, fours: 0, sixes: 0 }],
      bowlerStats: [{ name: 'Starc', balls, runs, wickets: 0 }],
      fallOfWickets: [],
      dismissedBatters: [],
    },
    firstInningsScore: null,
    ...overrides,
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

afterEach(() => {
  setLiveStreamCloudAdapter(null)
})

describe('liveStreamCloudService — coalescing, sanitization, and cancellation', () => {
  it('stripUndefined removes undefined object fields and converts undefined array items to null', () => {
    const input = {
      a: 1,
      b: undefined,
      nested: { keep: 'yes', drop: undefined },
      list: [1, undefined, { x: 2, y: undefined }],
      nullable: null,
      when: new Date('2026-12-15T00:00:00.000Z'),
    }

    const cleaned = stripUndefined(input) as Record<string, unknown>
    assert.equal('b' in cleaned, false)
    assert.deepEqual(cleaned.nested, { keep: 'yes' })
    assert.deepEqual(cleaned.list, [1, null, { x: 2 }])
    assert.equal(cleaned.nullable, null)
    assert.equal(cleaned.when, '2026-12-15T00:00:00.000Z')
  })

  it('skips unchanged snapshot references without re-sanitizing or calling setDoc', async () => {
    let setDocCalls = 0
    let sanitizeCalls = 0
    let lastPayload: Record<string, unknown> | null = null

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 30,
      onSanitize: () => {
        sanitizeCalls += 1
      },
      setLiveMatchDoc: async (_code, payload) => {
        setDocCalls += 1
        lastPayload = payload
      },
      deleteLiveMatchDoc: async () => {},
    })

    const snap = makeSnapshot(12, 6)
    const r1 = await publishLiveMatchSnapshot('abc123', snap)
    const r2 = await publishLiveMatchSnapshot('ABC123', snap)
    const r3 = await publishLiveMatchSnapshot('abc123', snap)

    assert.deepEqual(r1, { ok: true })
    assert.deepEqual(r2, { ok: true })
    assert.deepEqual(r3, { ok: true })
    assert.equal(setDocCalls, 1)
    assert.equal(sanitizeCalls, 1)
    assert.ok(lastPayload)
    assert.equal((lastPayload as Record<string, unknown>).shareCode, 'ABC123')
    assert.equal((lastPayload as Record<string, unknown>).hostUid, 'host-uid-1')
    assert.equal('venue' in ((lastPayload as { snapshot: Record<string, unknown> }).snapshot), false)
  })

  it('allows retrying the same snapshot reference after a failed write', async () => {
    let attempts = 0
    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 0,
      setLiveMatchDoc: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('network down')
      },
      deleteLiveMatchDoc: async () => {},
    })

    const snap = makeSnapshot(4, 1)
    const failed = await publishLiveMatchSnapshot('RETRY1', snap)
    assert.equal(failed.ok, false)
    assert.equal(failed.error, 'network down')

    const retried = await publishLiveMatchSnapshot('RETRY1', snap)
    assert.equal(retried.ok, true)
    assert.equal(attempts, 2)
  })

  it('coalesces rapid scoring updates into leading + single trailing write with latest snapshot', async () => {
    const writtenRuns: number[] = []
    let sanitizeCalls = 0

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 40,
      onSanitize: () => {
        sanitizeCalls += 1
      },
      setLiveMatchDoc: async (_code, payload) => {
        const snap = payload.snapshot as LiveMatchSnapshot
        writtenRuns.push(snap.score.runs)
      },
      deleteLiveMatchDoc: async () => {},
    })

    // Fire 10 rapid ball-scoring updates within the throttle window
    const promises = Array.from({ length: 10 }, (_, idx) =>
      publishLiveMatchSnapshot('BURST1', makeSnapshot((idx + 1) * 4, idx + 1)),
    )

    const results = await Promise.all(promises)
    assert.ok(results.every((r) => r.ok))
    assert.deepEqual(writtenRuns, [4, 40])
    assert.equal(sanitizeCalls, 2)
  })

  it('serializes in-flight setDoc calls and guards out-of-order error resolutions', async () => {
    let activeWrites = 0
    let maxConcurrentWrites = 0
    const deferred: Array<{ resolve: () => void; reject: (err: Error) => void; runs: number }> = []

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 0,
      setLiveMatchDoc: (_code, payload) => {
        activeWrites += 1
        maxConcurrentWrites = Math.max(maxConcurrentWrites, activeWrites)
        const runs = (payload.snapshot as LiveMatchSnapshot).score.runs
        return new Promise<void>((resolve, reject) => {
          deferred.push({
            runs,
            resolve: () => {
              activeWrites -= 1
              resolve()
            },
            reject: (err: Error) => {
              activeWrites -= 1
              reject(err)
            },
          })
        })
      },
      deleteLiveMatchDoc: async () => {},
    })

    // Simulate hook monotonic sequence guard alongside serialized service writes
    let cloudPublishSeq = 0
    let cloudStreamError: string | null = null
    const triggerHookPublish = (snap: LiveMatchSnapshot) => {
      const seq = ++cloudPublishSeq
      return publishLiveMatchSnapshot('SEQ001', snap).then((res) => {
        if (seq !== cloudPublishSeq) return
        if (!res.ok && res.error) cloudStreamError = res.error
        else cloudStreamError = null
      })
    }

    const p1 = triggerHookPublish(makeSnapshot(1, 1))
    const p2 = triggerHookPublish(makeSnapshot(2, 2))
    const p3 = triggerHookPublish(makeSnapshot(6, 3))

    // Only write #1 should be in-flight; #2 and #3 are coalesced in pending
    assert.equal(deferred.length, 1)
    assert.equal(deferred[0].runs, 1)
    assert.equal(maxConcurrentWrites, 1)

    // Write #1 fails, but because seq 3 is now latest, stale error must NOT set cloudStreamError
    deferred[0].reject(new Error('stale write failure'))
    await p1
    assert.equal(cloudStreamError, null)

    // Allow microtask to dispatch coalesced write (#3 with runs=6)
    await delay(5)
    assert.equal(deferred.length, 2)
    assert.equal(deferred[1].runs, 6)
    assert.equal(maxConcurrentWrites, 1)

    deferred[1].resolve()
    await Promise.all([p2, p3])
    assert.equal(cloudStreamError, null)
  })

  it('cancels queued trailing timer inside stopCloudLiveMatch so deleted docs are never recreated', async () => {
    const events: string[] = []

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 50,
      setLiveMatchDoc: async (_code, payload) => {
        const snap = payload.snapshot as LiveMatchSnapshot
        events.push(`set:${snap.score.runs}`)
      },
      deleteLiveMatchDoc: async (code) => {
        events.push(`delete:${code}`)
      },
    })

    // Leading write runs immediately
    await publishLiveMatchSnapshot('STOP01', makeSnapshot(10, 2))
    // Queued trailing write is waiting on the 50ms timer
    const queuedPromise = publishLiveMatchSnapshot('STOP01', makeSnapshot(14, 3))

    // Stop the stream before the trailing timer fires
    await stopCloudLiveMatch('STOP01')
    const queuedResult = await queuedPromise
    assert.equal(queuedResult.ok, true)

    // Wait beyond the throttle window to confirm no stale setDoc fires
    await delay(80)
    assert.deepEqual(events, ['set:10', 'delete:STOP01'])
  })

  it('advances epoch on stopCloudLiveMatch so an in-flight write finishing later does not flush queued snapshots', async () => {
    const events: string[] = []
    let releaseFirstWrite: (() => void) | null = null

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 0,
      setLiveMatchDoc: (_code, payload) => {
        const runs = (payload.snapshot as LiveMatchSnapshot).score.runs
        events.push(`set:${runs}`)
        return new Promise<void>((resolve) => {
          releaseFirstWrite = resolve
        })
      },
      deleteLiveMatchDoc: async (code) => {
        events.push(`delete:${code}`)
      },
    })

    const p1 = publishLiveMatchSnapshot('STOP02', makeSnapshot(5, 1))
    const p2 = publishLiveMatchSnapshot('STOP02', makeSnapshot(11, 2))

    await stopCloudLiveMatch('STOP02')
    releaseFirstWrite?.()

    const [r1, r2] = await Promise.all([p1, p2])
    assert.equal(r1.ok, true)
    assert.equal(r2.ok, true)
    await delay(20)

    // Only the already-started write and delete occurred; queued runs=11 was never dispatched
    assert.deepEqual(events, ['set:5', 'delete:STOP02'])
  })

  it('cancelPendingCloudPublish cancels queued trailing timer on hook unmount', async () => {
    let setDocCalls = 0
    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 50,
      setLiveMatchDoc: async () => {
        setDocCalls += 1
      },
      deleteLiveMatchDoc: async () => {},
    })

    await publishLiveMatchSnapshot('UNMNT1', makeSnapshot(1, 1))
    const queued = publishLiveMatchSnapshot('UNMNT1', makeSnapshot(2, 2))
    cancelPendingCloudPublish('UNMNT1')
    await queued
    await delay(70)

    assert.equal(setDocCalls, 1)
  })

  it('before vs after: dramatically reduces setDoc calls, serializations, and local broadcasts across unrelated renders and rapid scoring bursts', async () => {
    // Simulate 12 unrelated parent re-renders (same snapshot ref) + 8 rapid ball updates
    const initialSnap = makeSnapshot(0, 0)
    const burstSnaps = Array.from({ length: 8 }, (_, idx) => makeSnapshot((idx + 1) * 2, idx + 1))
    const renderSequence: LiveMatchSnapshot[] = [
      initialSnap,
      ...Array.from({ length: 6 }, () => initialSnap), // 6 unrelated re-renders
      ...burstSnaps,                                    // 8 rapid ball updates
      ...Array.from({ length: 6 }, () => burstSnaps[burstSnaps.length - 1]), // 6 more unrelated re-renders
    ]

    // --- BEFORE (unmemoized callback + combined effect + unthrottled JSON clone + setDoc) ---
    let beforeSetDocCalls = 0
    let beforeSerializations = 0
    let beforeLocalBroadcasts = 0
    for (const snap of renderSequence) {
      // Unmemoized onPublishCloudSnapshot changed every render -> combined effect re-ran every render
      beforeLocalBroadcasts += 1
      JSON.parse(JSON.stringify(snap))
      beforeSerializations += 1
      beforeSetDocCalls += 1
    }

    // --- AFTER (memoized callback + split local broadcast effect + coalesced publishLiveMatchSnapshot) ---
    let afterSetDocCalls = 0
    let afterSerializations = 0
    let afterLocalBroadcasts = 0

    setLiveStreamCloudAdapter({
      isConfigured: () => true,
      getCurrentUid: () => 'host-uid-1',
      throttleMs: 40,
      onSanitize: () => {
        afterSerializations += 1
      },
      setLiveMatchDoc: async () => {
        afterSetDocCalls += 1
      },
      deleteLiveMatchDoc: async () => {},
    })

    let prevBroadcastSnap: LiveMatchSnapshot | null = null
    let lastPublishedSnap: LiveMatchSnapshot | null = null
    const pendingPublishes: Array<Promise<{ ok: boolean; error?: string }>> = []

    for (const snap of renderSequence) {
      // Split local broadcast effect only fires when currentSnapshot reference changes
      if (snap !== prevBroadcastSnap) {
        prevBroadcastSnap = snap
        afterLocalBroadcasts += 1
      }
      // Memoized publishCloudSnapshotIfActive skips identical snapshot references
      if (snap !== lastPublishedSnap) {
        lastPublishedSnap = snap
        pendingPublishes.push(publishLiveMatchSnapshot('BENCH1', snap))
      }
    }

    await Promise.all(pendingPublishes)

    assert.equal(beforeSetDocCalls, 21)
    assert.equal(beforeSerializations, 21)
    assert.equal(beforeLocalBroadcasts, 21)

    // 1 leading write (initialSnap) + 1 coalesced trailing write (final burst snapshot)
    assert.equal(afterSetDocCalls, 2)
    assert.equal(afterSerializations, 2)
    // Only 9 actual snapshot changes (initial + 8 balls), 0 redundant broadcasts on unrelated re-renders
    assert.equal(afterLocalBroadcasts, 9)
    assert.ok(afterSetDocCalls < beforeSetDocCalls)
    assert.ok(afterSerializations < beforeSerializations)
    assert.ok(afterLocalBroadcasts < beforeLocalBroadcasts)
  })
})
