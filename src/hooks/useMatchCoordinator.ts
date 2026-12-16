import { useCallback, useEffect, useRef, useState } from 'react'
import { useScoring } from './useScoring'
import { ACTIVE_MATCH_KEY } from '../services/storageService'
import { createLiveScoreImage } from '../services/posterService'
import { emptyPlayer } from '../services/scoringEngine'
import { matchRepository } from '../services/repositories/matchRepository.ts'
import { generateUUID } from '../utils/uuid'
import { getCurrentUid } from '../services/firebase'
import type { PersistedMatchRecord } from '../types/database.ts'
import { persistSquadToRepositories } from '../services/squadService'
import type { MatchState } from '../context/MatchContext'
import { DEFAULT_MATCH_RULES, type CompletedMatch, type MatchResult, type ScoreState } from '../types/match'
import { validateTeamMatchup, validateOpeningSelection } from '../utils/validation'
import { generateLiveShareCode } from '../utils/liveStreamUtils'
import type { LiveMatchSnapshot } from '../types/match'

function syncMatchIfAuthenticated(targetMatchId: string): void {
  if (!getCurrentUid()) return
  void import('../services/syncService.ts').then(({ syncService }) =>
    syncService.syncMatch(targetMatchId),
  )
}

export function useMatchCoordinator(matchState: MatchState) {
  const {
    matchId,
    setMatchId,
    teamOne,
    teamTwo,
    overs,
    teamSize,
    lastManBatting,
    matchRules,
    tossWinner,
    decision,
    homePlayers,
    visitorPlayers,
    openingStriker,
    openingNonStriker,
    openingBowler,
    score,
    history,
    inningsNumber,
    firstBattingHome,
    firstInningsScore,
    battingRoster,
    bowlingRoster,
    setScreen,
    setTeamOne,
    setTeamTwo,
    setOvers,
    setTeamSize,
    setLastManBatting,
    setMatchRules,
    setVenue,
    setCompetition,
    setTossCaller,
    setTossCall,
    setTossWinner,
    setDecision,
    setHomePlayers,
    setVisitorPlayers,
    setOpeningStriker,
    setOpeningNonStriker,
    setOpeningBowler,
    setScore,
    setHistory,
    setCompletedMatches,
    setInningsNumber,
    setFirstBattingHome,
    setFirstInningsScore,
    setMatchResult,
    setBattingRoster,
    setBowlingRoster,
    setMessage,
    flushPending,
  } = matchState

  const [playerMessage, setPlayerMessage] = useState('')
  const [milestone, setMilestone] = useState('')
  const [shareImage, setShareImage] = useState<string | null>(null)
  const [cloudShareCode, setCloudShareCode] = useState<string | null>(null)
  const [cloudStreamError, setCloudStreamError] = useState<string | null>(null)
  const lastPublishedSnapshotRef = useRef<LiveMatchSnapshot | null>(null)
  const cloudPublishSeqRef = useRef(0)
  const prevScoreRef = useRef<ScoreState | null>(null)
  const milestoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const prev = prevScoreRef.current
    prevScoreRef.current = score

    if (!score || !prev) return
    // Ignore undo / innings reset transitions
    if (score.balls < prev.balls || score.runs < prev.runs) return

    let nextMilestone = ''

    if ((score.wicketStreak ?? 0) >= 3 && (prev.wicketStreak ?? 0) < 3) {
      nextMilestone = `🎩 Hat-trick for ${score.bowler.name}!`
    } else if (score.bowler.wickets === 5 && prev.bowler.wickets < 5) {
      nextMilestone = `🔥 5-wicket haul for ${score.bowler.name}!`
    } else {
      for (const batter of score.battingStats) {
        const prevBatter = prev.battingStats.find((p) => p.name === batter.name)
        const prevRuns = prevBatter?.runs ?? 0
        if (batter.runs >= 100 && prevRuns < 100) {
          nextMilestone = `💯 Century for ${batter.name}! (${batter.runs} off ${batter.balls})`
          break
        }
        if (batter.runs >= 50 && prevRuns < 50) {
          nextMilestone = `🏏 Half-century for ${batter.name}! (${batter.runs} off ${batter.balls})`
          break
        }
      }
    }

    if (!nextMilestone) {
      const curPart = score.partnership?.runs ?? 0
      const prevPart = prev.partnership?.runs ?? 0
      if (curPart >= 100 && prevPart < 100) {
        nextMilestone = `🤝 100-run partnership!`
      } else if (curPart >= 50 && prevPart < 50) {
        nextMilestone = `🤝 50-run partnership!`
      } else if (
        score.overHistory.length > prev.overHistory.length &&
        (score.bowler.maidens ?? 0) > (prev.bowler.maidens ?? 0)
      ) {
        const lastOver = score.overHistory.at(-1)
        if (lastOver) nextMilestone = `🎯 Maiden over by ${lastOver.bowler}!`
      }
    }

    if (nextMilestone) {
      setMilestone(nextMilestone)
      if (milestoneTimerRef.current) clearTimeout(milestoneTimerRef.current)
      milestoneTimerRef.current = setTimeout(() => {
        setMilestone('')
        milestoneTimerRef.current = null
      }, 3500)
    }
  }, [score])

  useEffect(() => {
    return () => {
      if (milestoneTimerRef.current) clearTimeout(milestoneTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!cloudShareCode) return
    return () => {
      cloudPublishSeqRef.current += 1
      lastPublishedSnapshotRef.current = null
      void import('../services/liveStreamCloudService').then(({ cancelPendingCloudPublish }) => {
        cancelPendingCloudPublish(cloudShareCode)
      })
    }
  }, [cloudShareCode])

  // ---------------------------------------------------------------------------
  // Terminal persistence state — exposed so LiveScreen can show loading / error
  // ---------------------------------------------------------------------------
  const [isFinishing, setIsFinishing] = useState(false)
  const [finishError, setFinishError] = useState<string | null>(null)
  // Stores the finalScore snapshot so retryFinishMatch() can replay the write
  const pendingFinalScoreRef = useRef<ScoreState | null>(null)

  const maxBalls = Math.max(1, Number(overs) || 8) * 6
  const parsedTeamSize = Math.max(2, Number(teamSize) || battingRoster.length || 11)
  const effectiveSquadSize = battingRoster.length > 0
    ? Math.min(battingRoster.length, parsedTeamSize)
    : parsedTeamSize
  const maxWickets = lastManBatting
    ? effectiveSquadSize
    : Math.max(1, effectiveSquadSize - 1)
  const overNumber = score ? Math.floor(score.balls / 6) : 0
  const ballNumber = score ? score.balls % 6 : 0

  // ---------------------------------------------------------------------------
  // resetMatchState — shared helper called after successful terminal persistence.
  // Clears all active-match state and navigates to Setup.
  // ---------------------------------------------------------------------------
  function resetMatchState() {
    setMatchId(null)
    setTeamOne('')
    setTeamTwo('')
    setOvers('8')
    setTeamSize('11')
    setLastManBatting(false)
    setMatchRules(DEFAULT_MATCH_RULES)
    setVenue('')
    setCompetition('')
    setTossCaller(null)
    setTossCall(null)
    setTossWinner(null)
    setDecision('bat')
    setHomePlayers([])
    setVisitorPlayers([])
    setOpeningStriker('')
    setOpeningNonStriker('')
    setOpeningBowler('')
    setScore(null)
    setHistory([])
    setInningsNumber(1)
    setFirstBattingHome(true)
    setFirstInningsScore(null)
    setMatchResult(null)
    scoring.resetModals()
    setBattingRoster([])
    setBowlingRoster([])
    setMessage('')
    setMilestone('')
    setShareImage(null)
    if (cloudShareCode) {
      const codeToStop = cloudShareCode
      cloudPublishSeqRef.current += 1
      lastPublishedSnapshotRef.current = null
      void import('../services/liveStreamCloudService').then(({ stopCloudLiveMatch }) =>
        stopCloudLiveMatch(codeToStop),
      )
      setCloudShareCode(null)
      setCloudStreamError(null)
    }
    setScreen('setup')
  }

  const scoring = useScoring({
    score,
    setScore,
    history,
    setHistory,
    maxBalls,
    maxWickets,
    lastManBatting,
    matchRules,
    battingRoster,
    inningsNumber,
    firstInningsScore,
    teamOne,
    teamTwo,
    onFirstInningsComplete: (completedScore) => {
      setFirstInningsScore(completedScore)
      setScreen('innings-break')
    },
    onSecondInningsComplete: finishMatch,
    createShareImage: createLiveScoreImage,
    onShareImage: setShareImage,
  })

  function startMatch() {
    const matchup = validateTeamMatchup(teamOne, teamTwo)
    if (!matchup.isValid) {
      setMessage(matchup.error)
      return
    }
    setMessage('')
    setTeamOne(matchup.teamOne)
    setTeamTwo(matchup.teamTwo)
    if (!matchId) {
      const newId = generateUUID()
      setMatchId(newId)
    }
    setScreen('match-options')
  }

  function continueToRoster() {
    if (!teamSize || Number(teamSize) < 2 || Number(teamSize) > 25) {
      setMessage('Choose between 2 and 25 players per team.')
      return
    }
    setMessage('')
    setScreen('roster')
  }

  function beginInnings() {
    const battingIsHome =
      (tossWinner === 'host' && decision === 'bat') ||
      (tossWinner === 'visitor' && decision === 'bowl')
    const battingPlayers = battingIsHome ? homePlayers : visitorPlayers
    const bowlingPlayers = battingIsHome ? visitorPlayers : homePlayers
    const validation = validateOpeningSelection(
      openingStriker,
      openingNonStriker,
      openingBowler,
      battingPlayers,
      bowlingPlayers
    )
    if (!validation.isValid) {
      setPlayerMessage(validation.error)
      return
    }
    setPlayerMessage('')
    setBattingRoster(battingPlayers)
    setBowlingRoster(bowlingPlayers)
    setFirstBattingHome(battingIsHome)
    setInningsNumber(1)
    setScore({
      runs: 0,
      wickets: 0,
      balls: 0,
      striker: emptyPlayer(openingStriker),
      nonStriker: emptyPlayer(openingNonStriker),
      bowler: { name: openingBowler, balls: 0, runs: 0, wickets: 0 },
      currentOver: [],
      overHistory: [],
      fallOfWickets: [],
      maxOvers: Number(overs) || 8,
      partnership: {
        runs: 0,
        balls: 0,
        batters: [openingStriker, openingNonStriker],
      },
      freeHit: false,
      wicketStreak: 0,
      dismissedBatters: [],
      inningsComplete: false,
      battingStats: [
        emptyPlayer(openingStriker),
        emptyPlayer(openingNonStriker),
      ],
      bowlerStats: [{ name: openingBowler, balls: 0, runs: 0, wickets: 0 }],
    })
    setHistory([])
    setScreen('live')
  }

  function startSecondInnings() {
    setScreen('second-opening')
    setPlayerMessage('')
    setOpeningStriker('')
    setOpeningNonStriker('')
    setOpeningBowler('')
  }

  function beginSecondInnings() {
    const battingPlayers = firstBattingHome ? visitorPlayers : homePlayers
    const bowlingPlayers = firstBattingHome ? homePlayers : visitorPlayers
    const validation = validateOpeningSelection(
      openingStriker,
      openingNonStriker,
      openingBowler,
      battingPlayers,
      bowlingPlayers
    )
    if (!validation.isValid) {
      setPlayerMessage(validation.error)
      return
    }
    setPlayerMessage('')
    setBattingRoster(battingPlayers)
    setBowlingRoster(bowlingPlayers)
    setInningsNumber(2)
    setScore({
      runs: 0,
      wickets: 0,
      balls: 0,
      striker: emptyPlayer(openingStriker),
      nonStriker: emptyPlayer(openingNonStriker),
      bowler: { name: openingBowler, balls: 0, runs: 0, wickets: 0 },
      currentOver: [],
      overHistory: [],
      fallOfWickets: [],
      maxOvers: Number(overs) || 8,
      target: (firstInningsScore?.runs ?? 0) + 1,
      partnership: {
        runs: 0,
        balls: 0,
        batters: [openingStriker, openingNonStriker],
      },
      freeHit: false,
      wicketStreak: 0,
      dismissedBatters: [],
      inningsComplete: false,
      battingStats: [
        emptyPlayer(openingStriker),
        emptyPlayer(openingNonStriker),
      ],
      bowlerStats: [{ name: openingBowler, balls: 0, runs: 0, wickets: 0 }],
    })
    setHistory([])
    scoring.resetModals()
    setScreen('live')
  }

  // ---------------------------------------------------------------------------
  // finishMatch — called when second innings completes (natural completion)
  //
  // Sequence:
  //   1. Build the completed record from the current state snapshot
  //   2. setIsFinishing(true) — live screen shows "Saving match result…"
  //   3. await matchRepository.saveMatch(completedRecord) — explicit IndexedDB write
  //   4. On success:
  //      a. flushPending() — cancels any queued debounce write that would
  //         overwrite the completed record with an in_progress snapshot
  //      b. Clear matchId and active-match localStorage key
  //      c. Commit result objects to React state
  //      d. Navigate to result screen
  //   5. On failure:
  //      a. setFinishError() — live screen shows error + retry button
  //      b. matchId is unchanged — match remains in_progress and fully recoverable
  // ---------------------------------------------------------------------------
  function finishMatch(finalScore: ScoreState) {
    const target = (firstInningsScore?.runs ?? 0) + 1
    const chaseTeam = firstBattingHome ? teamTwo : teamOne
    const firstTeam = firstBattingHome ? teamOne : teamTwo
    const currentMatchId = matchId || generateUUID()

    const resultObj: MatchResult =
      finalScore.runs === target - 1
        ? { winner: 'Match Tied', margin: '' }
        : finalScore.runs >= target
          ? {
              winner: chaseTeam,
              margin: `${Math.max(0, maxWickets - finalScore.wickets)} wickets to spare`,
            }
          : {
              winner: firstTeam,
              margin: `${Math.max(0, target - 1 - finalScore.runs)} runs`,
            }

    const completed: CompletedMatch = {
      id: currentMatchId,
      savedAt: new Date().toISOString(),
      teamOne,
      teamTwo,
      firstBattingHome,
      firstInningsScore,
      secondInningsScore: finalScore,
      result: resultObj,
      venue: matchState.venue,
      competition: matchState.competition,
    }

    const completedRecord: PersistedMatchRecord = {
      schemaVersion: 1,
      matchId: currentMatchId,
      status: 'completed',
      ownerUid: getCurrentUid(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      teamOne,
      teamTwo,
      overs,
      teamSize,
      lastManBatting,
      matchRules,
      venue: matchState.venue,
      competition: matchState.competition,
      tossCaller: matchState.tossCaller,
      tossCall: matchState.tossCall,
      tossWinner: matchState.tossWinner,
      decision: matchState.decision,
      homePlayers,
      visitorPlayers,
      openingStriker,
      openingNonStriker,
      openingBowler,
      score: finalScore,
      history: [],
      inningsNumber,
      firstBattingHome,
      firstInningsScore,
      matchResult: resultObj,
      battingRoster,
      bowlingRoster,
      screen: 'result',
    }

    pendingFinalScoreRef.current = finalScore
    setIsFinishing(true)
    setFinishError(null)

    void (async () => {
      try {
        await matchRepository.saveMatch(completedRecord)
        void persistSquadToRepositories(teamOne, homePlayers, completedRecord.ownerUid)
        void persistSquadToRepositories(teamTwo, visitorPlayers, completedRecord.ownerUid)
        // Cancel any queued debounce write before clearing matchId so the
        // MatchContext cleanup cannot overwrite the completed record.
        flushPending()
        syncMatchIfAuthenticated(currentMatchId)
        // Only commit to React state after successful persistence
        setCompletedMatches((items) => [
          completed,
          ...items.filter((item) => item.id !== completed.id),
        ])
        setMatchResult(resultObj)
        setMatchId(null)
        localStorage.removeItem(ACTIVE_MATCH_KEY)
        setIsFinishing(false)
        pendingFinalScoreRef.current = null
        if (cloudShareCode) {
          const codeToStop = cloudShareCode
          cloudPublishSeqRef.current += 1
          lastPublishedSnapshotRef.current = null
          void import('../services/liveStreamCloudService').then(({ stopCloudLiveMatch }) =>
            stopCloudLiveMatch(codeToStop),
          )
          setCloudShareCode(null)
          setCloudStreamError(null)
        }
        setScreen('result')
      } catch {
        setIsFinishing(false)
        setFinishError(
          'Could not save match result. Please check your storage and try again.',
        )
        // matchId is unchanged — match remains in_progress and recoverable
      }
    })()
  }

  /**
   * Re-runs the finishMatch IndexedDB write using the stored final score snapshot.
   * Call this when finishError is set and isFinishing is false.
   */
  function retryFinishMatch() {
    const finalScore = pendingFinalScoreRef.current
    if (!finalScore || isFinishing) return
    finishMatch(finalScore)
  }

  async function shareLiveUpdate() {
    if (!shareImage) return
    const response = await fetch(shareImage)
    const blob = await response.blob()
    const file = new File(
      [blob],
      `${teamOne}-vs-${teamTwo}-over-update.png`,
      { type: 'image/png' }
    )
    if (navigator.share && navigator.canShare?.({ files: [file] }))
      await navigator.share({
        title: `${teamOne} vs ${teamTwo}`,
        text: 'Live score update',
        files: [file],
      })
    else {
      const link = document.createElement('a')
      link.href = shareImage
      link.download = file.name
      link.click()
    }
  }

  // ---------------------------------------------------------------------------
  // endMatch — user explicitly ends the match (abandoned lifecycle)
  //
  // Sequence:
  //   1. await markMatchAbandoned — explicit IndexedDB write
  //   2. On success: reset all state and navigate to Setup
  //   3. On failure: throws — caller (App.tsx) shows error, state is NOT cleared
  //      (match remains in_progress and fully recoverable)
  // ---------------------------------------------------------------------------
  async function endMatch(): Promise<void> {
    const abandonedId = matchId
    if (abandonedId) {
      // Explicit await — do not clear state before persistence is confirmed
      await matchRepository.markMatchAbandoned(abandonedId)
      // Sync is best-effort; not blocking the user flow
      syncMatchIfAuthenticated(abandonedId)
    }
    localStorage.removeItem(ACTIVE_MATCH_KEY)
    resetMatchState()
  }

  function startNewMatch() {
    if (matchId) {
      const abandonedId = matchId
      void matchRepository.markMatchAbandoned(abandonedId).then(() => {
        syncMatchIfAuthenticated(abandonedId)
      })
    }
    localStorage.removeItem(ACTIVE_MATCH_KEY)
    resetMatchState()
  }

  /**
   * Launches a 1-over Super Over tie-breaker with the same teams & squads.
   * Per ICC Super Over rules: 1 over, 2 wickets max (3 batters), chasing team bats first.
   */
  function startSuperOver() {
    const newId = generateUUID()
    setMatchId(newId)
    setOvers('1')
    setTeamSize('3')
    setLastManBatting(false)
    const baseComp = matchState.competition.replace(/\s*·\s*Super Over$/i, '').trim()
    setCompetition(baseComp ? `${baseComp} · Super Over` : 'Super Over')
    // Team that batted second in the main match bats first in the Super Over
    const superOverFirstHome = !firstBattingHome
    setTossWinner(superOverFirstHome ? 'host' : 'visitor')
    setDecision('bat')
    setFirstBattingHome(superOverFirstHome)
    setInningsNumber(1)
    setFirstInningsScore(null)
    setMatchResult(null)
    setScore(null)
    setHistory([])
    setOpeningStriker('')
    setOpeningNonStriker('')
    setOpeningBowler('')
    scoring.resetModals()
    setPlayerMessage('')
    setMilestone('')
    setShareImage(null)
    setScreen('opening-select')
  }

  async function toggleCloudLive(snapshot: LiveMatchSnapshot) {
    if (cloudShareCode) {
      const codeToStop = cloudShareCode
      cloudPublishSeqRef.current += 1
      lastPublishedSnapshotRef.current = null
      setCloudShareCode(null)
      setCloudStreamError(null)
      const { stopCloudLiveMatch } = await import('../services/liveStreamCloudService')
      await stopCloudLiveMatch(codeToStop)
      return
    }
    const seq = ++cloudPublishSeqRef.current
    const newCode = generateLiveShareCode()
    const { publishLiveMatchSnapshot } = await import('../services/liveStreamCloudService')
    const res = await publishLiveMatchSnapshot(newCode, snapshot)
    if (seq !== cloudPublishSeqRef.current) return
    if (res.ok) {
      lastPublishedSnapshotRef.current = snapshot
      setCloudShareCode(newCode)
      setCloudStreamError(null)
    } else {
      setCloudStreamError(res.error ?? 'Could not start real-time cloud stream.')
    }
  }

  const publishCloudSnapshotIfActive = useCallback(
    (snapshot: LiveMatchSnapshot) => {
      if (!cloudShareCode) return
      if (lastPublishedSnapshotRef.current === snapshot) return
      lastPublishedSnapshotRef.current = snapshot
      const seq = ++cloudPublishSeqRef.current
      void import('../services/liveStreamCloudService')
        .then(({ publishLiveMatchSnapshot }) => {
          if (seq !== cloudPublishSeqRef.current) return null
          return publishLiveMatchSnapshot(cloudShareCode, snapshot)
        })
        .then((res) => {
          if (!res || seq !== cloudPublishSeqRef.current) return
          if (!res.ok && res.error) {
            if (lastPublishedSnapshotRef.current === snapshot) {
              lastPublishedSnapshotRef.current = null
            }
            setCloudStreamError(res.error)
          } else {
            setCloudStreamError(null)
          }
        })
    },
    [cloudShareCode],
  )

  return {
    scoring,
    maxBalls,
    overNumber,
    ballNumber,
    milestone,
    shareImage,
    shareLiveUpdate,
    cloudShareCode,
    cloudStreamError,
    toggleCloudLive,
    publishCloudSnapshotIfActive,
    playerMessage,
    startMatch,
    continueToRoster,
    beginInnings,
    startSecondInnings,
    beginSecondInnings,
    endMatch,
    startNewMatch,
    startSuperOver,
    isFinishing,
    finishError,
    retryFinishMatch,
  }
}
