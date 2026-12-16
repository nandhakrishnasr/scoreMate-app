import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8')
}

describe('UI Primitives Accessibility Audit (WCAG 2.2 SC 4.1.2 & 1.3.1)', () => {
  const uiIndex = readRepoFile('src/components/ui/index.tsx')
  const seamCss = readRepoFile('src/styles/seam.css')

  it('1. FlipDigits uses .sr-only text instead of aria-label on outer generic span', () => {
    const flipMatch = uiIndex.match(/export function FlipDigits[\s\S]*?^}/m)
    assert.ok(flipMatch, 'FlipDigits must exist in src/components/ui/index.tsx')
    const flipSrc = flipMatch[0]

    assert.doesNotMatch(
      flipSrc,
      /aria-label=/,
      'FlipDigits must not attach aria-label to a generic span',
    )
    assert.match(
      flipSrc,
      /<span className="sr-only">\{ariaLabel \?\? textValue\}<\/span>/,
      'FlipDigits must render ariaLabel ?? String(value) inside .sr-only span',
    )
    assert.match(
      flipSrc,
      /className="sw-flip-sep" aria-hidden="true"/,
      'FlipDigits separators must remain aria-hidden="true"',
    )
    assert.match(
      flipSrc,
      /className="sw-flip-tile" aria-hidden="true"/,
      'FlipDigits tiles must remain aria-hidden="true"',
    )
  })

  it('2. BallPipRow uses role="list" and BallPip uses role="listitem" with .sr-only text', () => {
    const ballPipMatch = uiIndex.match(/export function BallPip\([\s\S]*?^}/m)
    assert.ok(ballPipMatch, 'BallPip must exist in src/components/ui/index.tsx')
    const ballPipSrc = ballPipMatch[0]

    assert.match(ballPipSrc, /role="listitem"/, 'BallPip must declare role="listitem"')
    assert.doesNotMatch(
      ballPipSrc,
      /aria-label=/,
      'BallPip must not attach aria-label to its span',
    )
    assert.match(
      ballPipSrc,
      /<span className="sr-only">\{accessibleText\}<\/span>/,
      'BallPip must render accessible text inside .sr-only span',
    )
    assert.match(
      ballPipSrc,
      /<span aria-hidden="true">\{state === 'empty' \? '·' : label\}<\/span>/,
      'BallPip must hide visible glyph with aria-hidden="true"',
    )

    const rowMatch = uiIndex.match(/export function BallPipRow[\s\S]*?^}$/m)
    assert.ok(rowMatch, 'BallPipRow must exist in src/components/ui/index.tsx')
    const rowSrc = rowMatch[0]

    assert.match(rowSrc, /role="list"/, 'BallPipRow must declare role="list"')
    assert.match(rowSrc, /aria-label=\{ariaLabel\}/, 'BallPipRow must expose aria-label')
  })

  it('3. Chip defines typed toggle, action, and badge modes and restricts aria-pressed to toggle', () => {
    assert.match(uiIndex, /export interface ToggleChipProps/, 'ToggleChipProps must be exported')
    assert.match(uiIndex, /export interface ActionChipProps/, 'ActionChipProps must be exported')
    assert.match(uiIndex, /export interface BadgeChipProps/, 'BadgeChipProps must be exported')
    assert.match(
      uiIndex,
      /export type ChipProps = ToggleChipProps \| ActionChipProps \| BadgeChipProps/,
      'ChipProps must be a discriminated union of toggle, action, and badge props',
    )

    const chipMatch = uiIndex.match(/export function Chip\([\s\S]*?^}/m)
    assert.ok(chipMatch, 'Chip must exist in src/components/ui/index.tsx')
    const chipSrc = chipMatch[0]

    const ariaPressedMatches = chipSrc.match(/aria-pressed=\{active\}/g) ?? []
    assert.equal(
      ariaPressedMatches.length,
      1,
      'Chip must emit aria-pressed={active} only in toggle mode',
    )
    assert.match(chipSrc, /if \(props\.mode === 'badge'\)/, 'Chip must handle badge mode')
    assert.match(chipSrc, /if \(props\.mode === 'action'\)/, 'Chip must handle action mode')
    assert.match(chipSrc, /<span[\s\S]*?sw-chip sw-chip--badge/, 'Badge mode must render a span')
  })

  it('4. seam.css sets cursor: default on span badge chips', () => {
    assert.match(
      seamCss,
      /span\.sw-chip,\s*\.sw-chip--badge\s*\{[^}]*cursor:\s*default;/,
      'seam.css must set cursor: default on span.sw-chip / .sw-chip--badge',
    )
  })

  it('5. ScoringSheet uses ChipRow instead of raw .sw-chip-row divs with aria-label', () => {
    const scoringSheet = readRepoFile('src/components/scoring/ScoringSheet.tsx')
    assert.doesNotMatch(
      scoringSheet,
      /<div[^>]*className="sw-chip-row"[^>]*aria-label=/,
      'ScoringSheet must not use raw div.sw-chip-row with aria-label',
    )
    assert.match(
      scoringSheet,
      /<ChipRow ariaLabel="More dismissal types">/,
      'ScoringSheet must use ChipRow for More dismissal types',
    )
    assert.match(
      scoringSheet,
      /<ChipRow ariaLabel="Quick extra runs">/,
      'ScoringSheet must use ChipRow for Quick extra runs',
    )
  })

  it('6. Migrated callers specify explicit action/badge modes and explicit active on toss toggles', () => {
    const scorecard = readRepoFile('src/screens/ScorecardScreen.tsx')
    assert.match(scorecard, /<Chip mode="action" emphasis onClick=\{\(\) => setShareOpen\(true\)\}>/)
    assert.match(scorecard, /<Chip mode="badge" tone="ochre">/)

    const styleguide = readRepoFile('src/screens/StyleguideScreen.tsx')
    assert.match(styleguide, /<Chip mode="badge" tone="ochre">Player of Match<\/Chip>/)

    const setup = readRepoFile('src/screens/SetupScreen.tsx')
    assert.match(setup, /active=\{props\.decision === 'bat'\}/)
    assert.match(setup, /active=\{props\.decision === 'bowl'\}/)

    const teams = readRepoFile('src/screens/TeamsScreen.tsx')
    assert.match(teams, /<Chip mode="action" onClick=\{\(\) => teamImageInput\.current\?\.click\(\)\}>Edit<\/Chip>/)

    const playersStats = readRepoFile('src/screens/PlayersStatsScreen.tsx')
    assert.match(playersStats, /<Chip mode="action" onClick=\{\(\) => playerImageInput\.current\?\.click\(\)\}>Edit<\/Chip>/)
    assert.match(playersStats, /<Chip\s+mode="action"\s+emphasis/)

    const history = readRepoFile('src/screens/HistoryScreen.tsx')
    assert.match(history, /<Chip mode="action" onClick=\{\(\) => setFilterSheetOpen\(true\)\}>/)
    assert.match(history, /<Chip mode="action" onClick=\{\(\) => setPosterMatch\(match\)\}>Poster<\/Chip>/)

    const players = readRepoFile('src/screens/PlayersScreen.tsx')
    assert.match(players, /<Chip\s+mode="action"\s+disabled=\{isPulling === team\}/)
    assert.match(players, /<Chip\s+mode="action"\s+emphasis\s+onClick=\{\(\) => openPlayerForm\('home', undefined, undefined, true\)\}/)

    const editSquad = readRepoFile('src/components/modals/EditLiveSquadModal.tsx')
    assert.match(editSquad, /<Chip mode="action" disabled=\{teamLimit <= minAllowedSize\}/)
    assert.match(editSquad, /<Chip mode="action" disabled=\{teamLimit >= 15\}/)
  })
})
