import type { CompletedMatch, ScoreState, MatchResult } from '../types/match.ts'
import { deliverFile } from '../utils/fileDelivery.ts'

export type PosterType = 'player_of_match' | 'match_summary' | 'milestone'

export interface MilestoneCandidate {
  name: string
  team: string
  type: 'runs' | 'wickets'
  title: string // e.g. "FIFTY!", "CENTURY!", "3-WICKET HAUL!"
  value: number // runs scored or wickets taken
  balls?: number
  fours?: number
  sixes?: number
  strikeRate?: string
  overs?: string
  runsConceded?: number
  economy?: string
}

export interface PlayerOfMatchData {
  name: string
  team: string
  runs?: number
  balls?: number
  fours?: number
  sixes?: number
  strikeRate?: string
  wickets?: number
  overs?: string
  runsConceded?: number
  economy?: string
  reason?: string
}

export interface TopPerformer {
  name: string
  highlight: string
  subtext: string
}

export interface MatchSummaryPosterOptions {
  teamOne: string
  teamTwo: string
  firstTeam: string
  secondTeam: string
  firstInningsScore: ScoreState | null
  secondInningsScore: ScoreState | null
  result: MatchResult
  venue?: string
  date?: string
}

export interface PlayerOfMatchPosterOptions {
  matchSummary: {
    teamOne: string
    teamTwo: string
    winner: string
    margin?: string
  }
  player: PlayerOfMatchData
}

export interface MilestonePosterOptions {
  matchSummary: {
    teamOne: string
    teamTwo: string
  }
  milestone: MilestoneCandidate
}

export function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`
}

export function formatEconomy(runs: number, balls: number): string {
  if (balls === 0) return '0.0'
  const overs = balls / 6
  return (runs / overs).toFixed(1)
}

/**
 * Extracts players who achieved notable milestones:
 * - 50+ or 100+ runs in batting
 * - 3+ wickets in bowling
 */
export function extractMilestoneCandidates(match: {
  firstInningsScore: ScoreState | null
  secondInningsScore: ScoreState | null
  teamOne: string
  teamTwo: string
  firstBattingHome: boolean
}): MilestoneCandidate[] {
  const candidates: MilestoneCandidate[] = []
  const firstBattingTeam = match.firstBattingHome ? match.teamOne : match.teamTwo
  const secondBattingTeam = match.firstBattingHome ? match.teamTwo : match.teamOne

  for (const b of match.firstInningsScore?.battingStats ?? []) {
    if (b.runs >= 50) {
      candidates.push({
        name: b.name,
        team: firstBattingTeam,
        type: 'runs',
        title: b.runs >= 100 ? 'CENTURY!' : 'HALF-CENTURY!',
        value: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0',
      })
    }
  }

  for (const bw of match.firstInningsScore?.bowlerStats ?? []) {
    if (bw.wickets >= 3) {
      candidates.push({
        name: bw.name,
        team: secondBattingTeam,
        type: 'wickets',
        title: bw.wickets >= 5 ? '5-WICKET HAUL!' : `${bw.wickets}-WICKET HAUL!`,
        value: bw.wickets,
        overs: formatOvers(bw.balls),
        runsConceded: bw.runs,
        economy: formatEconomy(bw.runs, bw.balls),
      })
    }
  }

  for (const b of match.secondInningsScore?.battingStats ?? []) {
    if (b.runs >= 50) {
      candidates.push({
        name: b.name,
        team: secondBattingTeam,
        type: 'runs',
        title: b.runs >= 100 ? 'CENTURY!' : 'HALF-CENTURY!',
        value: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0',
      })
    }
  }

  for (const bw of match.secondInningsScore?.bowlerStats ?? []) {
    if (bw.wickets >= 3) {
      candidates.push({
        name: bw.name,
        team: firstBattingTeam,
        type: 'wickets',
        title: bw.wickets >= 5 ? '5-WICKET HAUL!' : `${bw.wickets}-WICKET HAUL!`,
        value: bw.wickets,
        overs: formatOvers(bw.balls),
        runsConceded: bw.runs,
        economy: formatEconomy(bw.runs, bw.balls),
      })
    }
  }

  return candidates.sort((a, b) => b.value - a.value)
}

/**
 * Extracts top batters and bowlers from an innings.
 */
export function extractTopPerformers(
  score: ScoreState | null,
  teamName: string,
): {
  topBatters: TopPerformer[]
  topBowlers: TopPerformer[]
} {
  if (!score) return { topBatters: [], topBowlers: [] }

  const sortedBatters = [...(score.battingStats ?? [])]
    .filter((b) => b.runs > 0)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 2)
    .map((b) => ({
      name: b.name,
      highlight: `${b.runs}${b.out ? '' : '*'} (${b.balls})`,
      subtext: `${b.fours}×4, ${b.sixes}×6 · SR ${b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(0) : 0}`,
    }))

  const sortedBowlers = [...(score.bowlerStats ?? [])]
    .filter((bw) => bw.wickets > 0 || bw.balls > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 2)
    .map((bw) => ({
      name: bw.name,
      highlight: `${bw.wickets}/${bw.runs}`,
      subtext: `${formatOvers(bw.balls)} ov · Econ ${formatEconomy(bw.runs, bw.balls)}`,
    }))

  void teamName
  return { topBatters: sortedBatters, topBowlers: sortedBowlers }
}

// =============================================================================
// SEAM & WHITES EDITORIAL POSTER CANVAS PRIMITIVES
// =============================================================================

const FONT_DISPLAY = '"Barlow Condensed", "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif'
const FONT_SANS = '"DM Sans", -apple-system, BlinkMacSystemFont, sans-serif'

const SW_NAVY = '#0F1B2D'
const SW_NAVY_CARD = '#162540'
const SW_NAVY_TRACK = '#26385A'
const SW_NAVY_LINE = '#3A4C6B'
const SW_CREAM = '#F6F1E7'
const SW_MUTED = '#8FA0BA'

interface PosterPalette {
  accent: string
  pillText: string
  accentMuted: string
  accentTint: string
}

const PALETTES: Record<'ochre' | 'seam' | 'cream', PosterPalette> = {
  ochre: {
    accent: '#D9B26A',
    pillText: '#3A2E12',
    accentMuted: 'rgba(217, 178, 106, 0.35)',
    accentTint: 'rgba(217, 178, 106, 0.14)',
  },
  seam: {
    accent: '#FF4D5E',
    pillText: '#FFFFFF',
    accentMuted: 'rgba(255, 77, 94, 0.35)',
    accentTint: 'rgba(209, 39, 59, 0.16)',
  },
  cream: {
    accent: '#F6F1E7',
    pillText: '#0F1B2D',
    accentMuted: 'rgba(246, 241, 231, 0.32)',
    accentTint: 'rgba(246, 241, 231, 0.12)',
  },
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  initialSize: number,
  fontWeight: string,
  fontFamily: string,
  minSize = 24,
): number {
  let size = initialSize
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 4
  }
  return size
}

function drawHairline(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = 'rgba(255, 255, 255, 0.12)',
  width = 1.5,
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()
}

function drawPillTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  textColor: string,
  fontSize = 20,
) {
  ctx.save()
  ctx.font = `700 ${fontSize}px ${FONT_DISPLAY}`
  const padX = 20
  const w = ctx.measureText(text).width + padX * 2
  const h = fontSize + 20
  ctx.fillStyle = bgColor
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 8)
  ctx.fill()
  ctx.fillStyle = textColor
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(text, x + padX, y + h / 2 + 1)
  ctx.restore()
  return w
}

/**
 * Clean architectural carbon canvas with subtle diagonal pitch lines,
 * sharp 1px editorial margin frame, and top broadcast accent rule.
 */
function drawEditorialCanvas(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  palette: PosterPalette,
  watermarkText?: string,
) {
  // Flat Floodlight Navy ground (no gradients)
  ctx.fillStyle = SW_NAVY
  ctx.fillRect(0, 0, W, H)

  // Crisp 10px Seam Red top rule
  ctx.fillStyle = '#D1273B'
  ctx.fillRect(0, 0, W, 10)

  // Giant subtle ghost numeral watermark on right edge
  if (watermarkText) {
    ctx.save()
    ctx.font = `700 420px ${FONT_DISPLAY}`
    ctx.fillStyle = 'rgba(246, 241, 231, 0.04)'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(watermarkText, W - 40, 620)
    ctx.restore()
  }

  // Signature Seam & Whites dashed stitch editorial frame
  ctx.save()
  ctx.strokeStyle = SW_NAVY_LINE
  ctx.lineWidth = 2
  ctx.setLineDash([10, 7])
  ctx.strokeRect(48, 48, W - 96, H - 96)
  ctx.restore()

  void palette
}

/**
 * Masthead: Seam Red cricket-ball stitch mark + SCOREMATE wordmark on left,
 * wide-tracked uppercase category label on right.
 */
function drawMasthead(
  ctx: CanvasRenderingContext2D,
  W: number,
  categoryLabel: string,
  palette: PosterPalette,
) {
  const mx = 84
  const my = 108

  ctx.save()
  // Flat Seam Red ball emblem
  ctx.fillStyle = '#D1273B'
  ctx.beginPath()
  ctx.arc(mx + 10, my - 7, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = SW_CREAM
  ctx.lineWidth = 1.5
  ctx.setLineDash([2.5, 2])
  ctx.beginPath()
  ctx.arc(mx + 10, my - 7, 6.5, -0.7, 0.7)
  ctx.stroke()
  ctx.setLineDash([])

  ctx.font = `700 28px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('SCOREMATE', mx + 32, my + 2)

  ctx.font = `700 20px ${FONT_DISPLAY}`
  ctx.fillStyle = palette.accent
  ctx.textAlign = 'right'
  ctx.fillText(categoryLabel.toUpperCase(), W - mx, my)
  ctx.restore()

  drawHairline(ctx, mx, my + 28, W - mx, my + 28, SW_NAVY_TRACK, 1.5)
}

/**
 * Clean editorial footer bar inside the frame.
 */
function drawEditorialFooter(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  leftText: string,
  rightText = 'SCOREMATE.APP',
) {
  const mx = 84
  const fy = H - 82
  drawHairline(ctx, mx, fy - 34, W - mx, fy - 34, SW_NAVY_TRACK, 1.5)

  ctx.save()
  ctx.font = `600 17px ${FONT_SANS}`
  ctx.fillStyle = SW_MUTED
  ctx.textAlign = 'left'
  ctx.fillText(leftText.toUpperCase(), mx, fy)

  ctx.font = `700 18px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.textAlign = 'right'
  ctx.fillText(rightText, W - mx, fy)
  ctx.restore()
}

/**
 * Horizontal editorial stat strip with vertical hairline dividers (no boxy cards).
 */
function drawStatStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  items: { label: string; value: string; accent?: boolean }[],
  palette: PosterPalette,
) {
  const colW = width / items.length
  drawHairline(ctx, x, y, x + width, y, SW_NAVY_TRACK, 1.5)
  drawHairline(ctx, x, y + 146, x + width, y + 146, SW_NAVY_TRACK, 1.5)

  items.forEach((item, idx) => {
    const cx = x + idx * colW
    if (idx > 0) {
      drawHairline(ctx, cx, y + 22, cx, y + 124, SW_NAVY_TRACK, 1.5)
    }

    ctx.save()
    ctx.textAlign = 'left'
    const padL = idx === 0 ? 0 : 28

    ctx.font = `600 16px ${FONT_SANS}`
    ctx.fillStyle = SW_MUTED
    ctx.fillText(item.label.toUpperCase(), cx + padL, y + 48)

    const valSize = fitText(ctx, item.value, colW - padL - 16, 48, '700', FONT_DISPLAY, 24)
    ctx.font = `700 ${valSize}px ${FONT_DISPLAY}`
    ctx.fillStyle = item.accent ? palette.accent : SW_CREAM
    ctx.fillText(item.value, cx + padL, y + 110)
    ctx.restore()
  })
}

/**
 * 1. Player of the Match Editorial Poster (1080 x 1350)
 */
export function generatePlayerOfMatchPoster(options: PlayerOfMatchPosterOptions): string {
  if (typeof document === 'undefined') return ''

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const { player, matchSummary } = options
  const W = canvas.width
  const H = canvas.height
  const mx = 84
  const contentW = W - mx * 2
  const palette = PALETTES.ochre

  const hasRuns = (player.runs ?? 0) > 0
  const hasWickets = (player.wickets ?? 0) > 0
  const heroFigure = hasRuns
    ? `${player.runs}`
    : hasWickets
      ? `${player.wickets}/${player.runsConceded ?? 0}`
      : 'MVP'

  drawEditorialCanvas(ctx, W, H, palette, heroFigure)
  drawMasthead(ctx, W, 'Player of the Match', palette)

  // Team tag + Player name (bold left-aligned editorial header)
  drawPillTag(ctx, mx, 184, player.team.toUpperCase(), palette.accent, palette.pillText, 20)

  ctx.save()
  const nameUpper = player.name.toUpperCase()
  const nameSize = fitText(ctx, nameUpper, contentW, 92, '700', FONT_DISPLAY, 44)
  ctx.font = `700 ${nameSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.textAlign = 'left'
  ctx.fillText(nameUpper, mx, 336)
  ctx.restore()

  // Monumental Hero Stat Block
  ctx.save()
  ctx.textAlign = 'left'
  const heroSize = fitText(ctx, heroFigure, contentW * 0.65, 210, '700', FONT_DISPLAY, 110)
  ctx.font = `700 ${heroSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = palette.accent
  ctx.fillText(heroFigure, mx - 6, 560)

  const heroW = ctx.measureText(heroFigure).width
  ctx.font = `700 32px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_MUTED
  const heroUnit = hasRuns
    ? `RUNS${player.balls ? ` (${player.balls} BALLS)` : ''}`
    : hasWickets
      ? `WICKETS${player.overs ? ` (${player.overs} OV)` : ''}`
      : 'MATCH WINNER'
  ctx.fillText(heroUnit, mx + Math.min(heroW + 24, contentW - 320), 550)

  // Secondary performance line (all-rounder detail or reason)
  ctx.font = `600 28px ${FONT_SANS}`
  ctx.fillStyle = SW_CREAM
  const subtitleParts: string[] = []
  if (hasRuns && hasWickets) {
    subtitleParts.push(`ALL-ROUND DISPLAY  ·  ${player.wickets}/${player.runsConceded ?? 0} (${player.overs ?? '0'} OV)`)
  } else if (player.reason) {
    subtitleParts.push(player.reason.toUpperCase())
  }
  if (subtitleParts.length > 0) {
    ctx.fillText(subtitleParts[0], mx, 624)
  }
  ctx.restore()

  // Editorial 4-column hairline stat strip
  const stripItems =
    hasRuns
      ? [
          { label: 'Strike Rate', value: player.strikeRate || '0.0', accent: true },
          { label: 'Fours', value: `${player.fours ?? 0}` },
          { label: 'Sixes', value: `${player.sixes ?? 0}` },
          hasWickets
            ? { label: 'Bowling', value: `${player.wickets}/${player.runsConceded ?? 0}` }
            : { label: 'Balls', value: `${player.balls ?? 0}` },
        ]
      : [
          { label: 'Wickets', value: `${player.wickets ?? 0}`, accent: true },
          { label: 'Overs', value: player.overs || '0.0' },
          { label: 'Runs', value: `${player.runsConceded ?? 0}` },
          { label: 'Economy', value: player.economy || '0.0' },
        ]

  drawStatStrip(ctx, mx, 695, contentW, stripItems, palette)

  // Match Result Anchor Block (flat navy card with Seam Red bar)
  const resY = 935
  ctx.save()
  ctx.fillStyle = SW_NAVY_CARD
  ctx.fillRect(mx, resY, contentW, 185)
  ctx.fillStyle = '#D1273B'
  ctx.fillRect(mx, resY, 8, 185)

  ctx.textAlign = 'left'
  ctx.font = `700 20px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_MUTED
  ctx.fillText(
    `${matchSummary.teamOne.toUpperCase()}   VS   ${matchSummary.teamTwo.toUpperCase()}`,
    mx + 36,
    resY + 62,
  )

  const winText =
    matchSummary.winner === 'Match Drawn' || matchSummary.winner === 'Match Tied'
      ? matchSummary.winner.toUpperCase()
      : `${matchSummary.winner.toUpperCase()} WON${matchSummary.margin ? ` BY ${matchSummary.margin.toUpperCase()}` : ''}`
  const winSize = fitText(ctx, winText, contentW - 64, 44, '700', FONT_DISPLAY, 24)
  ctx.font = `700 ${winSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.fillText(winText, mx + 36, resY + 128)
  ctx.restore()

  drawEditorialFooter(ctx, W, H, 'Official Match Award · Live Cricket Scoring')
  return canvas.toDataURL('image/png')
}

/**
 * 2. Match Result Editorial Poster (1080 x 1350)
 */
export function generateMatchSummaryPoster(options: MatchSummaryPosterOptions): string {
  if (typeof document === 'undefined') return ''

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const {
    firstTeam,
    secondTeam,
    firstInningsScore,
    secondInningsScore,
    result,
    venue,
  } = options
  const W = canvas.width
  const H = canvas.height
  const mx = 84
  const contentW = W - mx * 2
  const palette = PALETTES.seam

  drawEditorialCanvas(ctx, W, H, palette, 'FT')
  drawMasthead(ctx, W, 'Full Time · Result', palette)

  // Bold Result Headline
  const winnerTitle =
    result.winner === 'Match Drawn' || result.winner === 'Match Tied'
      ? result.winner.toUpperCase()
      : `${result.winner.toUpperCase()} WON`

  ctx.save()
  ctx.textAlign = 'left'
  const titleSize = fitText(ctx, winnerTitle, contentW, 82, '700', FONT_DISPLAY, 38)
  ctx.font = `700 ${titleSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.fillText(winnerTitle, mx, 256)

  if (result.margin) {
    ctx.font = `700 30px ${FONT_DISPLAY}`
    ctx.fillStyle = PALETTES.ochre.accent
    ctx.fillText(`BY ${result.margin.toUpperCase()}`, mx, 304)
  }
  ctx.restore()

  // Split Broadcast Scoreboard Block
  const boardY = 350
  const boardH = 260
  const halfW = contentW / 2

  ctx.save()
  ctx.fillStyle = SW_NAVY_CARD
  ctx.fillRect(mx, boardY, contentW, boardH)
  drawHairline(ctx, mx, boardY, mx + contentW, boardY, SW_NAVY_TRACK, 1.5)
  drawHairline(ctx, mx, boardY + boardH, mx + contentW, boardY + boardH, SW_NAVY_TRACK, 1.5)
  drawHairline(ctx, mx + halfW, boardY + 28, mx + halfW, boardY + boardH - 28, SW_NAVY_TRACK, 1.5)

  const drawInningsCol = (
    x: number,
    inningsLabel: string,
    teamName: string,
    innings: ScoreState | null,
    isWinner: boolean,
  ) => {
    const pad = 32
    ctx.textAlign = 'left'
    ctx.font = `600 16px ${FONT_SANS}`
    ctx.fillStyle = isWinner ? PALETTES.ochre.accent : SW_MUTED
    ctx.fillText(inningsLabel, x + pad, boardY + 46)

    const tSize = fitText(ctx, teamName.toUpperCase(), halfW - pad * 2, 32, '700', FONT_DISPLAY, 20)
    ctx.font = `700 ${tSize}px ${FONT_DISPLAY}`
    ctx.fillStyle = SW_CREAM
    ctx.fillText(teamName.toUpperCase(), x + pad, boardY + 88)

    const scoreStr = innings ? `${innings.runs}/${innings.wickets}` : '—'
    ctx.font = `700 88px ${FONT_DISPLAY}`
    ctx.fillStyle = isWinner ? PALETTES.ochre.accent : SW_CREAM
    ctx.fillText(scoreStr, x + pad, boardY + 188)

    if (innings) {
      const rr = innings.balls > 0 ? (innings.runs / (innings.balls / 6)).toFixed(2) : '0.00'
      ctx.font = `600 19px ${FONT_SANS}`
      ctx.fillStyle = SW_MUTED
      ctx.fillText(`${formatOvers(innings.balls)} OVERS  ·  RR ${rr}`, x + pad, boardY + 228)
    }
  }

  drawInningsCol(mx, '1ST INNINGS', firstTeam, firstInningsScore, result.winner === firstTeam)
  drawInningsCol(mx + halfW, '2ND INNINGS', secondTeam, secondInningsScore, result.winner === secondTeam)
  ctx.restore()

  // Key Performers Ledger (clean editorial rows, zero nested boxes)
  const firstPerf = extractTopPerformers(firstInningsScore, firstTeam)
  const secondPerf = extractTopPerformers(secondInningsScore, secondTeam)

  const drawPerfColumn = (
    x: number,
    yStart: number,
    colWidth: number,
    teamLabel: string,
    batters: TopPerformer[],
    bowlers: TopPerformer[],
  ) => {
    let cy = yStart
    ctx.save()
    ctx.textAlign = 'left'
    ctx.font = `700 19px ${FONT_DISPLAY}`
    ctx.fillStyle = PALETTES.ochre.accent
    ctx.fillText(teamLabel.toUpperCase(), x, cy)
    cy += 18
    drawHairline(ctx, x, cy, x + colWidth, cy, SW_NAVY_TRACK, 1.5)
    cy += 42

    const rows = [
      ...batters.map((b) => ({ ...b, kind: 'BAT' })),
      ...bowlers.map((bw) => ({ ...bw, kind: 'BOWL' })),
    ].slice(0, 4)

    for (const row of rows) {
      ctx.font = `700 22px ${FONT_SANS}`
      ctx.fillStyle = SW_CREAM
      ctx.textAlign = 'left'
      ctx.fillText(row.name.slice(0, 18), x, cy)

      ctx.font = `700 26px ${FONT_DISPLAY}`
      ctx.fillStyle = row.kind === 'BAT' ? SW_CREAM : palette.accent
      ctx.textAlign = 'right'
      ctx.fillText(row.highlight, x + colWidth, cy)

      ctx.font = `500 16px ${FONT_SANS}`
      ctx.fillStyle = SW_MUTED
      ctx.textAlign = 'left'
      ctx.fillText(row.subtext, x, cy + 26)

      cy += 64
      drawHairline(ctx, x, cy - 18, x + colWidth, cy - 18, SW_NAVY_TRACK, 1)
    }
    ctx.restore()
  }

  const perfColW = (contentW - 48) / 2
  drawPerfColumn(mx, 690, perfColW, `${firstTeam} · Performers`, firstPerf.topBatters, secondPerf.topBowlers)
  drawPerfColumn(mx + perfColW + 48, 690, perfColW, `${secondTeam} · Performers`, secondPerf.topBatters, firstPerf.topBowlers)

  drawEditorialFooter(
    ctx,
    W,
    H,
    venue ? `Venue: ${venue}` : 'Official Match Summary · Live Cricket Scoring',
  )
  return canvas.toDataURL('image/png')
}

/**
 * 3. Milestone Editorial Poster (1080 x 1350)
 */
export function generateMilestonePoster(options: MilestonePosterOptions): string {
  if (typeof document === 'undefined') return ''

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const { milestone, matchSummary } = options
  const W = canvas.width
  const H = canvas.height
  const mx = 84
  const contentW = W - mx * 2

  const isCenturyOrFifer =
    (milestone.type === 'runs' && milestone.value >= 100) ||
    (milestone.type === 'wickets' && milestone.value >= 5)
  const palette = isCenturyOrFifer ? PALETTES.ochre : PALETTES.seam

  const cleanTitle = milestone.title.replace(/!+$/, '').toUpperCase()
  const heroFigure =
    milestone.type === 'runs'
      ? `${milestone.value}`
      : `${milestone.value}/${milestone.runsConceded ?? 0}`

  drawEditorialCanvas(ctx, W, H, palette, heroFigure)
  drawMasthead(ctx, W, 'Match Milestone', palette)

  // Category Pill + Milestone Title
  drawPillTag(ctx, mx, 184, cleanTitle, palette.accent, palette.pillText, 22)

  // Player Name & Team
  ctx.save()
  const nameUpper = milestone.name.toUpperCase()
  const nameSize = fitText(ctx, nameUpper, contentW, 88, '700', FONT_DISPLAY, 42)
  ctx.font = `700 ${nameSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.textAlign = 'left'
  ctx.fillText(nameUpper, mx, 336)

  ctx.font = `700 24px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_MUTED
  ctx.fillText(milestone.team.toUpperCase(), mx, 382)
  ctx.restore()

  // Monumental Hero Numeral
  ctx.save()
  ctx.textAlign = 'left'
  const heroSize = fitText(ctx, heroFigure, contentW, 250, '700', FONT_DISPLAY, 140)
  ctx.font = `700 ${heroSize}px ${FONT_DISPLAY}`
  ctx.fillStyle = palette.accent
  ctx.fillText(heroFigure, mx - 8, 660)

  ctx.font = `700 28px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  const subline =
    milestone.type === 'runs'
      ? `RUNS OFF ${milestone.balls ?? 0} BALLS  ·  SR ${milestone.strikeRate ?? '0.0'}`
      : `WICKETS IN ${milestone.overs ?? '0'} OVERS  ·  ECON ${milestone.economy ?? '0.0'}`
  ctx.fillText(subline, mx, 725)
  ctx.restore()

  // 4-Column Editorial Stat Strip
  const stripItems =
    milestone.type === 'runs'
      ? [
          { label: 'Fours', value: `${milestone.fours ?? 0}`, accent: true },
          { label: 'Sixes', value: `${milestone.sixes ?? 0}`, accent: true },
          { label: 'Strike Rate', value: `${milestone.strikeRate ?? '0.0'}` },
          { label: 'Boundary Runs', value: `${(milestone.fours ?? 0) * 4 + (milestone.sixes ?? 0) * 6}` },
        ]
      : [
          { label: 'Wickets', value: `${milestone.value}`, accent: true },
          { label: 'Overs', value: `${milestone.overs ?? '0'}` },
          { label: 'Runs', value: `${milestone.runsConceded ?? 0}` },
          { label: 'Economy', value: `${milestone.economy ?? '0.0'}` },
        ]

  drawStatStrip(ctx, mx, 800, contentW, stripItems, palette)

  // Matchup Context Bar
  ctx.save()
  ctx.fillStyle = SW_NAVY_CARD
  ctx.fillRect(mx, 1020, contentW, 110)
  ctx.fillStyle = palette.accent
  ctx.fillRect(mx, 1020, 8, 110)

  ctx.textAlign = 'left'
  ctx.font = `600 16px ${FONT_SANS}`
  ctx.fillStyle = SW_MUTED
  ctx.fillText('FIXTURE', mx + 32, 1060)

  ctx.font = `700 32px ${FONT_DISPLAY}`
  ctx.fillStyle = SW_CREAM
  ctx.fillText(
    `${matchSummary.teamOne.toUpperCase()}   VS   ${matchSummary.teamTwo.toUpperCase()}`,
    mx + 32,
    1104,
  )
  ctx.restore()

  drawEditorialFooter(ctx, W, H, 'Match Milestone · Scored with ScoreMate')
  return canvas.toDataURL('image/png')
}

/**
 * Delivers generated poster via native share sheet or web download.
 */
export async function deliverPoster(dataUrl: string, filename: string): Promise<void> {
  const safeFilename = filename.toLowerCase().replace(/[^a-z0-9_.-]/g, '-')
  await deliverFile({
    filename: safeFilename.endsWith('.png') ? safeFilename : `${safeFilename}.png`,
    content: dataUrl,
    mimeType: 'image/png',
    isBase64: true,
  })
}

/**
 * Generates and delivers a Seam & Whites scorecard summary PNG for a completed match.
 */
export function exportMatchImage(match: CompletedMatch): void {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 780
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Floodlight Navy canvas with Cream typography & Seam Red / Ochre accents
  ctx.fillStyle = SW_NAVY
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = SW_NAVY_TRACK
  ctx.lineWidth = 2
  ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64)

  ctx.fillStyle = SW_CREAM
  ctx.font = `700 44px ${FONT_DISPLAY}`
  ctx.fillText(`${match.teamOne.toUpperCase()}  VS  ${match.teamTwo.toUpperCase()}`, 64, 102)

  ctx.font = `700 28px ${FONT_DISPLAY}`
  ctx.fillStyle = '#D9B26A'
  ctx.fillText(
    match.result.winner === 'Match Drawn' || match.result.winner === 'Match Tied'
      ? match.result.winner.toUpperCase()
      : `${match.result.winner.toUpperCase()} WON`,
    64,
    146,
  )

  drawHairline(ctx, 64, 170, canvas.width - 64, 170, SW_NAVY_TRACK, 1.5)

  ctx.font = `700 26px ${FONT_SANS}`
  ctx.fillStyle = SW_CREAM
  ctx.fillText(
    `${match.teamOne}: ${match.firstInningsScore?.runs ?? 0}/${match.firstInningsScore?.wickets ?? 0}`,
    64,
    218,
  )
  ctx.fillText(
    `${match.teamTwo}: ${match.secondInningsScore?.runs ?? 0}/${match.secondInningsScore?.wickets ?? 0}`,
    64,
    258,
  )

  let y = 320
  ctx.font = `500 22px ${FONT_SANS}`
  for (const innings of [match.firstInningsScore, match.secondInningsScore]) {
    if (!innings) continue
    for (const player of innings.battingStats) {
      if (y > canvas.height - 72) break
      ctx.fillStyle = SW_CREAM
      ctx.fillText(
        `${player.name}  ${player.runs} (${player.balls})`,
        64,
        y,
      )
      ctx.fillStyle = SW_MUTED
      ctx.fillText(player.out ? (player.dismissal ?? 'Out') : 'Not out', 460, y)
      y += 34
    }
  }

  const dataUrl = canvas.toDataURL('image/png')
  const safeTeamOne = match.teamOne.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team1'
  const safeTeamTwo = match.teamTwo.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'team2'
  void deliverPoster(dataUrl, `${safeTeamOne}-vs-${safeTeamTwo}-scorecard.png`)
}

/**
 * Generates a Seam & Whites live-score share PNG for an in-progress innings.
 */
export function createLiveScoreImage(
  score: ScoreState,
  teamOne: string,
  teamTwo: string,
  inningsNumber: 1 | 2,
): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = SW_NAVY
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = SW_NAVY_TRACK
  ctx.lineWidth = 2
  ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64)

  ctx.fillStyle = '#D9B26A'
  ctx.font = `700 28px ${FONT_DISPLAY}`
  ctx.fillText(`${teamOne.toUpperCase()}  VS  ${teamTwo.toUpperCase()}`, 64, 92)

  ctx.fillStyle = '#E5384A'
  ctx.font = `700 22px ${FONT_SANS}`
  ctx.fillText(
    `${inningsNumber === 1 ? '1st' : '2nd'} innings · Over ${Math.floor(score.balls / 6)}`,
    64,
    134,
  )

  ctx.fillStyle = SW_CREAM
  ctx.font = `700 84px ${FONT_DISPLAY}`
  ctx.fillText(`${score.runs}/${score.wickets}`, 64, 240)

  ctx.font = `500 24px ${FONT_SANS}`
  ctx.fillStyle = SW_MUTED
  ctx.fillText(
    `${Math.floor(score.balls / 6)}.${score.balls % 6} overs · Run rate ${score.balls ? (score.runs / (score.balls / 6)).toFixed(2) : '0.00'}`,
    64,
    288,
  )

  drawHairline(ctx, 64, 324, canvas.width - 64, 324, SW_NAVY_TRACK, 1.5)

  ctx.fillStyle = SW_MUTED
  ctx.font = `700 18px ${FONT_SANS}`
  ctx.fillText('THIS OVER', 64, 368)

  ctx.fillStyle = SW_CREAM
  ctx.font = `700 28px ${FONT_DISPLAY}`
  ctx.fillText(
    score.currentOver.map((delivery) => delivery.label).join('   ') || '—',
    64,
    414,
  )

  ctx.fillStyle = SW_CREAM
  ctx.font = `600 22px ${FONT_SANS}`
  ctx.fillText(
    `Striker: ${score.striker.name}   ${score.striker.runs} (${score.striker.balls})`,
    64,
    492,
  )
  ctx.fillStyle = SW_MUTED
  ctx.fillText(
    `Non-striker: ${score.nonStriker.name}   ${score.nonStriker.runs} (${score.nonStriker.balls})`,
    64,
    534,
  )

  return canvas.toDataURL('image/png')
}
