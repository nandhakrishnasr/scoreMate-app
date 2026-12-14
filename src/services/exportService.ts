import { Capacitor } from '@capacitor/core'
import { deliverFile } from '../utils/fileDelivery'
import { countMaidens } from './scoringEngine'
import type { CompletedMatch, MatchResult, PlayerOfMatch, ScoreState } from '../types/match'

export { countMaidens }

export function csvCell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`
}

export function exportMatchCsv(match: CompletedMatch) {
  const rows: (string | number)[][] = [
    ['Team', 'Player', 'Status', 'Runs', 'Balls', '4s', '6s', 'Strike rate'],
  ]
  for (const innings of [match.firstInningsScore, match.secondInningsScore]) {
    if (!innings) continue
    const team =
      innings === match.firstInningsScore
        ? match.firstBattingHome
          ? match.teamOne
          : match.teamTwo
        : match.firstBattingHome
          ? match.teamTwo
          : match.teamOne
    for (const player of innings.battingStats)
      rows.push([
        team,
        player.name,
        player.out ? player.dismissal ?? 'Out' : 'Not out',
        player.runs,
        player.balls,
        player.fours,
        player.sixes,
        player.balls ? ((player.runs / player.balls) * 100).toFixed(2) : '0.00',
      ])
  }
  const csvContent = rows.map((row) => row.map(csvCell).join(',')).join('\n')
  const safeTeamOne = match.teamOne.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team1'
  const safeTeamTwo = match.teamTwo.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team2'
  const filename = `${safeTeamOne}-vs-${safeTeamTwo}-scorecard.csv`
  void deliverFile({
    filename,
    content: csvContent,
    mimeType: 'text/csv',
  })
}

export type DownloadScorecardOptions = {
  result: MatchResult
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
  firstInningsScore: ScoreState | null
  score: ScoreState | null
  selectedPlayerData?: PlayerOfMatch | null
}

function computeExtrasBreakdown(innings: ScoreState) {
  let wides = 0
  let noBalls = 0
  let byes = 0
  let legByes = 0
  let penalty = 0
  const allDeliveries = [
    ...(innings.overHistory ?? []).flatMap((o) => o.deliveries),
    ...(innings.currentOver ?? []),
  ]
  for (const d of allDeliveries) {
    if (d.extras) {
      wides += d.extras.wides ?? 0
      noBalls += d.extras.noBalls ?? 0
      byes += d.extras.byes ?? 0
      legByes += d.extras.legByes ?? 0
      penalty += d.extras.penalty ?? 0
    }
  }
  const total = wides + noBalls + byes + legByes + penalty
  return { total, wides, noBalls, byes, legByes, penalty }
}

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`
}

function formatRunRate(runs: number, balls: number): string {
  if (!balls) return '0.00'
  return (runs / (balls / 6)).toFixed(2)
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`
}

export async function downloadScorecard({
  result,
  teamOne,
  teamTwo,
  firstBattingHome,
  firstInningsScore,
  score,
  selectedPlayerData,
}: DownloadScorecardOptions) {
  const { jsPDF } = await import('jspdf')
  const firstTeam = firstBattingHome ? teamOne : teamTwo
  const secondTeam = firstBattingHome ? teamTwo : teamOne
  const firstScore = firstInningsScore?.runs ?? 0
  const secondScore = score?.runs ?? 0

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 14
  const contentW = pageW - margin * 2
  const bottomLimit = pageH - 18

  // Seam & Whites Editorial PDF palette
  const NAVY: [number, number, number] = [15, 27, 45] // #0F1B2D Floodlight Navy
  const NAVY_CARD: [number, number, number] = [22, 37, 64] // #162540
  const SEAM: [number, number, number] = [209, 39, 59] // #D1273B Seam Red
  const OCHRE: [number, number, number] = [217, 178, 106] // #D9B26A Pitch Ochre
  const OCHRE_SOFT: [number, number, number] = [249, 241, 224] // Warm ochre tint
  const OCHRE_INK: [number, number, number] = [58, 46, 18] // #3A2E12
  const WIN: [number, number, number] = [46, 125, 79] // #2E7D4F Cricket Pitch Win
  const CREAM: [number, number, number] = [246, 241, 231] // #F6F1E7 Cricket Whites
  const PAPER: [number, number, number] = [255, 253, 248] // #FFFDF8
  const MUTED: [number, number, number] = [91, 100, 120] // #5B6478
  const NAVY_MUTED: [number, number, number] = [143, 160, 186] // #8FA0BA
  const LINE: [number, number, number] = [231, 223, 205] // #E7DFCD

  let y = 0

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage()
      y = 16
    }
  }

  // --- 1. Top Seam & Whites Header Banner ---
  const headerH = 42
  pdf.setFillColor(...NAVY)
  pdf.rect(0, 0, pageW, headerH, 'F')
  // Seam Red top accent bar
  pdf.setFillColor(...SEAM)
  pdf.rect(0, 0, pageW, 2.4, 'F')

  // Brand kicker + Date
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9)
  pdf.setTextColor(...OCHRE)
  pdf.text('SCOREMATE  ·  OFFICIAL MATCH SCORECARD', margin, 11)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.setTextColor(...NAVY_MUTED)
  const dateLabel = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  pdf.text(dateLabel, pageW - margin, 11, { align: 'right' })

  // Matchup Title
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(18)
  pdf.setTextColor(...CREAM)
  pdf.text(
    truncateText(`${firstTeam.toUpperCase()}  vs  ${secondTeam.toUpperCase()}`, 44),
    margin,
    22,
  )

  // Result Pill (Pitch Ochre with Navy ink)
  const resultText =
    result.winner === 'Match Drawn' || result.winner === 'Match Tied'
      ? result.winner.toUpperCase()
      : `${result.winner.toUpperCase()} WON${result.margin ? ` BY ${result.margin.toUpperCase()}` : ''}`
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9.5)
  const pillW = Math.min(contentW, pdf.getTextWidth(resultText) + 12)
  pdf.setFillColor(...OCHRE)
  pdf.roundedRect(margin, 27.5, pillW, 8.5, 2.5, 2.5, 'F')
  pdf.setTextColor(...OCHRE_INK)
  pdf.text(resultText, margin + 6, 33.1)

  y = headerH + 7

  // --- 2. Match Summary Cards (Side-by-Side) ---
  const cardGap = 5
  const cardW = (contentW - cardGap) / 2
  const cardH = 22

  const drawTeamCard = (
    x: number,
    inningsLabel: string,
    teamName: string,
    runs: number,
    wickets: number,
    balls: number,
    isWinner: boolean,
  ) => {
    pdf.setFillColor(...(isWinner ? OCHRE_SOFT : PAPER))
    pdf.setDrawColor(...(isWinner ? OCHRE : LINE))
    pdf.setLineWidth(isWinner ? 0.5 : 0.35)
    pdf.roundedRect(x, y, cardW, cardH, 3, 3, 'FD')

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7.5)
    pdf.setTextColor(...(isWinner ? OCHRE_INK : MUTED))
    pdf.text(inningsLabel.toUpperCase(), x + 4.5, y + 6)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.setTextColor(...NAVY)
    pdf.text(truncateText(teamName, 20), x + 4.5, y + 12.5)

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(...MUTED)
    pdf.text(
      `${formatOvers(balls)} ov  ·  RR ${formatRunRate(runs, balls)}`,
      x + 4.5,
      y + 18,
    )

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(16)
    pdf.setTextColor(...NAVY)
    pdf.text(`${runs}/${wickets}`, x + cardW - 4.5, y + 14, { align: 'right' })
  }

  drawTeamCard(
    margin,
    '1st Innings',
    firstTeam,
    firstScore,
    firstInningsScore?.wickets ?? 0,
    firstInningsScore?.balls ?? 0,
    result.winner === firstTeam,
  )
  drawTeamCard(
    margin + cardW + cardGap,
    '2nd Innings',
    secondTeam,
    secondScore,
    score?.wickets ?? 0,
    score?.balls ?? 0,
    result.winner === secondTeam,
  )
  y += cardH + 5

  // --- 3. Player of the Match Highlight Strip ---
  if (selectedPlayerData) {
    pdf.setFillColor(...OCHRE_SOFT)
    pdf.setDrawColor(...OCHRE)
    pdf.setLineWidth(0.45)
    pdf.roundedRect(margin, y, contentW, 13.5, 2.5, 2.5, 'FD')

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7.5)
    pdf.setTextColor(...OCHRE_INK)
    pdf.text('PLAYER OF THE MATCH', margin + 4.5, y + 5.2)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10.5)
    pdf.setTextColor(...NAVY)
    pdf.text(
      `${selectedPlayerData.name}  (${selectedPlayerData.team})`,
      margin + 4.5,
      y + 10.6,
    )

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9.5)
    pdf.setTextColor(...SEAM)
    pdf.text(selectedPlayerData.reason, pageW - margin - 4.5, y + 9.2, {
      align: 'right',
    })
    y += 18.5
  }

  // --- 4. Structured Innings Scorecard Renderer ---
  const colBat = {
    name: margin + 3,
    status: margin + 52,
    r: margin + 124,
    b: margin + 137,
    fours: margin + 150,
    sixes: margin + 163,
    sr: pageW - margin - 3,
  }
  const colBowl = {
    name: margin + 3,
    o: margin + 108,
    m: margin + 124,
    r: margin + 140,
    w: margin + 156,
    er: pageW - margin - 3,
  }

  const renderInnings = (innings: ScoreState | null, team: string, label: string) => {
    if (!innings) return

    ensureSpace(34)

    // Innings Header Bar
    pdf.setFillColor(...NAVY_CARD)
    pdf.roundedRect(margin, y, contentW, 9.5, 2, 2, 'F')
    pdf.setFillColor(...SEAM)
    pdf.rect(margin, y, 2.4, 9.5, 'F')

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(...CREAM)
    pdf.text(`${label.toUpperCase()}  ·  ${truncateText(team, 28)}`, margin + 5, y + 6.2)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(...OCHRE)
    pdf.text(
      `${innings.runs}/${innings.wickets}  (${formatOvers(innings.balls)} ov · RR ${formatRunRate(innings.runs, innings.balls)})`,
      pageW - margin - 4,
      y + 6.2,
      { align: 'right' },
    )
    y += 11.5

    // Batting Table Header
    const drawBattingHeader = () => {
      pdf.setFillColor(...CREAM)
      pdf.rect(margin, y, contentW, 7, 'F')
      pdf.setDrawColor(...LINE)
      pdf.setLineWidth(0.25)
      pdf.line(margin, y + 7, pageW - margin, y + 7)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(7.5)
      pdf.setTextColor(...MUTED)
      pdf.text('BATTER', colBat.name, y + 4.8)
      pdf.text('DISMISSAL', colBat.status, y + 4.8)
      pdf.text('R', colBat.r, y + 4.8, { align: 'right' })
      pdf.text('B', colBat.b, y + 4.8, { align: 'right' })
      pdf.text('4s', colBat.fours, y + 4.8, { align: 'right' })
      pdf.text('6s', colBat.sixes, y + 4.8, { align: 'right' })
      pdf.text('SR', colBat.sr, y + 4.8, { align: 'right' })
      y += 7
    }

    drawBattingHeader()

    const batters = innings.battingStats.filter(
      (p) => p.name && p.name !== 'Choose next batter',
    )
    batters.forEach((player, idx) => {
      if (y + 6.8 > bottomLimit) {
        pdf.addPage()
        y = 16
        drawBattingHeader()
      }
      if (idx % 2 === 1) {
        pdf.setFillColor(...PAPER)
        pdf.rect(margin, y, contentW, 6.5, 'F')
      }
      pdf.setDrawColor(...LINE)
      pdf.setLineWidth(0.15)
      pdf.line(margin, y + 6.5, pageW - margin, y + 6.5)

      const isNotOut =
        !player.out &&
        (player.name === innings.striker.name ||
          player.name === innings.nonStriker.name ||
          player.balls > 0)
      const status = player.out
        ? player.dismissal ?? 'out'
        : isNotOut
          ? 'not out'
          : 'yet to bat'
      const sr = player.balls
        ? ((player.runs / player.balls) * 100).toFixed(1)
        : '0.0'

      pdf.setFont('helvetica', isNotOut ? 'bold' : 'normal')
      pdf.setFontSize(8.5)
      pdf.setTextColor(...NAVY)
      pdf.text(
        truncateText(isNotOut ? `${player.name}*` : player.name, 22),
        colBat.name,
        y + 4.6,
      )

      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.setTextColor(...(isNotOut ? WIN : MUTED))
      pdf.text(truncateText(status, 34), colBat.status, y + 4.6)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8.5)
      pdf.setTextColor(...NAVY)
      pdf.text(String(player.runs), colBat.r, y + 4.6, { align: 'right' })

      pdf.setFont('helvetica', 'normal')
      pdf.setTextColor(...MUTED)
      pdf.text(String(player.balls), colBat.b, y + 4.6, { align: 'right' })
      pdf.text(String(player.fours), colBat.fours, y + 4.6, { align: 'right' })
      pdf.text(String(player.sixes), colBat.sixes, y + 4.6, { align: 'right' })
      pdf.text(sr, colBat.sr, y + 4.6, { align: 'right' })

      y += 6.5
    })

    // Extras & Total Footer Row
    ensureSpace(14)
    const ex = computeExtrasBreakdown(innings)
    const extrasDetail = `Extras: ${ex.total} (wd ${ex.wides}, nb ${ex.noBalls}, b ${ex.byes}, lb ${ex.legByes}${ex.penalty ? `, p ${ex.penalty}` : ''})`
    pdf.setFillColor(...CREAM)
    pdf.rect(margin, y, contentW, 7.2, 'F')
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(...MUTED)
    pdf.text(extrasDetail, colBat.name, y + 4.9)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(...NAVY)
    pdf.text(
      `TOTAL: ${innings.runs}/${innings.wickets} (${formatOvers(innings.balls)} ov)`,
      colBat.sr,
      y + 4.9,
      { align: 'right' },
    )
    y += 9

    // Fall of Wickets (if any)
    if (innings.fallOfWickets && innings.fallOfWickets.length > 0) {
      const fowText =
        'Fall of Wickets: ' +
        innings.fallOfWickets
          .map((f) => `${f.wicket}-${f.score} (${f.batter})`)
          .join(', ')
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7.8)
      pdf.setTextColor(...MUTED)
      const lines = pdf.splitTextToSize(fowText, contentW - 4) as string[]
      ensureSpace(lines.length * 4 + 3)
      pdf.text(lines, margin + 2, y + 2.5)
      y += lines.length * 4 + 3.5
    }

    // Bowling Table
    ensureSpace(16)
    const drawBowlingHeader = () => {
      pdf.setFillColor(...CREAM)
      pdf.rect(margin, y, contentW, 7, 'F')
      pdf.setDrawColor(...LINE)
      pdf.setLineWidth(0.25)
      pdf.line(margin, y + 7, pageW - margin, y + 7)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(7.5)
      pdf.setTextColor(...MUTED)
      pdf.text('BOWLER', colBowl.name, y + 4.8)
      pdf.text('O', colBowl.o, y + 4.8, { align: 'right' })
      pdf.text('M', colBowl.m, y + 4.8, { align: 'right' })
      pdf.text('R', colBowl.r, y + 4.8, { align: 'right' })
      pdf.text('W', colBowl.w, y + 4.8, { align: 'right' })
      pdf.text('ECON', colBowl.er, y + 4.8, { align: 'right' })
      y += 7
    }

    drawBowlingHeader()

    innings.bowlerStats.forEach((bowler, idx) => {
      if (y + 6.8 > bottomLimit) {
        pdf.addPage()
        y = 16
        drawBowlingHeader()
      }
      if (idx % 2 === 1) {
        pdf.setFillColor(...PAPER)
        pdf.rect(margin, y, contentW, 6.5, 'F')
      }
      pdf.setDrawColor(...LINE)
      pdf.setLineWidth(0.15)
      pdf.line(margin, y + 6.5, pageW - margin, y + 6.5)

      const maidens =
        bowler.maidens !== undefined
          ? bowler.maidens
          : countMaidens(innings, bowler.name)
      const econ = bowler.balls
        ? (bowler.runs / (bowler.balls / 6)).toFixed(2)
        : '0.00'

      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8.5)
      pdf.setTextColor(...NAVY)
      pdf.text(truncateText(bowler.name, 34), colBowl.name, y + 4.6)

      pdf.setTextColor(...MUTED)
      pdf.text(formatOvers(bowler.balls), colBowl.o, y + 4.6, { align: 'right' })
      pdf.text(String(maidens), colBowl.m, y + 4.6, { align: 'right' })
      pdf.text(String(bowler.runs), colBowl.r, y + 4.6, { align: 'right' })

      pdf.setFont('helvetica', bowler.wickets > 0 ? 'bold' : 'normal')
      pdf.setTextColor(...(bowler.wickets > 0 ? SEAM : NAVY))
      pdf.text(String(bowler.wickets), colBowl.w, y + 4.6, { align: 'right' })

      pdf.setFont('helvetica', 'normal')
      pdf.setTextColor(...MUTED)
      pdf.text(econ, colBowl.er, y + 4.6, { align: 'right' })

      y += 6.5
    })

    y += 8
  }

  renderInnings(firstInningsScore, firstTeam, '1st Innings')
  renderInnings(score, secondTeam, '2nd Innings')

  // --- 5. Page Footers ---
  const totalPages = pdf.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p)
    pdf.setDrawColor(...LINE)
    pdf.setLineWidth(0.25)
    pdf.line(margin, pageH - 12, pageW - margin, pageH - 12)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    pdf.setTextColor(...MUTED)
    pdf.text('ScoreMate  ·  Street cricket, scored cleanly', margin, pageH - 7.5)
    pdf.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, {
      align: 'right',
    })
  }

  const safeFirst = firstTeam.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team1'
  const safeSecond = secondTeam.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team2'
  const filename = `${safeFirst}-vs-${safeSecond}-scorecard.pdf`
  if (Capacitor.isNativePlatform()) {
    const dataUri = pdf.output('datauristring')
    void deliverFile({
      filename,
      content: dataUri,
      mimeType: 'application/pdf',
      isBase64: true,
    })
  } else {
    pdf.save(filename)
  }
}

export function exportMatchesToCsv(completedMatches: CompletedMatch[]) {
  if (!completedMatches.length) return
  const rows: (string | number)[][] = [
    ['Team', 'Player', 'Runs', 'Balls', '4s', '6s', 'SR'],
  ]
  for (const match of completedMatches) {
    for (const innings of [match.firstInningsScore, match.secondInningsScore]) {
      if (!innings) continue
      const team =
        innings === match.firstInningsScore
          ? match.firstBattingHome
            ? match.teamOne
            : match.teamTwo
          : match.firstBattingHome
            ? match.teamTwo
            : match.teamOne
      for (const player of innings.battingStats)
        rows.push([
          team,
          player.name,
          player.runs,
          player.balls,
          player.fours,
          player.sixes,
          player.balls
            ? ((player.runs / player.balls) * 100).toFixed(2)
            : '0.00',
        ])
    }
  }
  const csvContent = rows.map((row) => row.map(csvCell).join(',')).join('\n')
  const link = document.createElement('a')
  link.download = 'scoremate-all-matches.csv'
  if (Capacitor.isNativePlatform()) {
    void deliverFile({
      filename: 'scoremate-all-matches.csv',
      content: csvContent,
      mimeType: 'text/csv',
    })
  } else {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' })
    link.href = URL.createObjectURL(blob)
    link.click()
    URL.revokeObjectURL(link.href)
  }
}
