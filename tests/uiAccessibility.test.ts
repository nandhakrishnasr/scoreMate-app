import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')
const UI_INDEX_PATH = path.join(ROOT_DIR, 'src/components/ui/index.tsx')
const SEAM_CSS_PATH = path.join(ROOT_DIR, 'src/styles/seam.css')
const SCORING_SHEET_PATH = path.join(ROOT_DIR, 'src/components/scoring/ScoringSheet.tsx')

describe('UI Accessibility — Explicit ARIA Roles & Split Chip Controls', () => {
  const uiSource = fs.readFileSync(UI_INDEX_PATH, 'utf8')
  const cssSource = fs.readFileSync(SEAM_CSS_PATH, 'utf8')

  it('1. FlipDigits exposes role="img" with aria-label and hides child spans with aria-hidden="true"', () => {
    const flipBlock = uiSource.slice(
      uiSource.indexOf('export function FlipDigits'),
      uiSource.indexOf('/* BallPip & BallPipRow')
    )
    assert.match(flipBlock, /role="img"/)
    assert.match(flipBlock, /aria-label=\{ariaLabel \?\? String\(value\)\}/)
    assert.match(flipBlock, /className="sw-flip-sep" aria-hidden="true"/)
    assert.match(flipBlock, /className="sw-flip-tile" aria-hidden="true"/)
  })

  it('2. BallPip exposes role="img" with aria-label and wraps visible glyph in aria-hidden="true"', () => {
    const pipBlock = uiSource.slice(
      uiSource.indexOf('export function BallPip('),
      uiSource.indexOf('export function BallPipRow(')
    )
    assert.match(pipBlock, /role="img"/)
    assert.match(pipBlock, /aria-label=\{state === 'empty' \? 'Empty ball' : label \|\| state\}/)
    assert.match(pipBlock, /<span aria-hidden="true">\{state === 'empty' \? '·' : label\}<\/span>/)
  })

  it('3. BallPipRow exposes role="group" with aria-label', () => {
    const rowBlock = uiSource.slice(
      uiSource.indexOf('export function BallPipRow('),
      uiSource.indexOf('/* StatBar')
    )
    assert.match(rowBlock, /className="sw-pip-row" role="group" aria-label=\{ariaLabel\}/)
  })

  it('4. Chip, ActionChip, and Badge enforce distinct semantics', () => {
    const chipBlock = uiSource.slice(
      uiSource.indexOf('export interface ChipProps'),
      uiSource.indexOf('export function ChipRow(')
    )
    assert.match(chipBlock, /export interface ChipProps[\s\S]*?\bactive: boolean\b/)
    assert.match(chipBlock, /aria-pressed=\{active\}/)

    const actionChipBlock = chipBlock.slice(
      chipBlock.indexOf('export function ActionChip('),
      chipBlock.indexOf('export interface BadgeProps')
    )
    assert.match(actionChipBlock, /<button/)
    assert.doesNotMatch(actionChipBlock, /aria-pressed/)

    const badgeBlock = chipBlock.slice(chipBlock.indexOf('export function Badge('))
    assert.match(badgeBlock, /<span/)
    assert.match(badgeBlock, /sw-chip--badge/)
    assert.doesNotMatch(badgeBlock, /<button/)
    assert.doesNotMatch(badgeBlock, /aria-pressed/)
  })

  it('5. seam.css defines .sw-chip--badge with cursor: default and no active scale transform', () => {
    assert.match(cssSource, /\.sw-chip--badge\s*\{[\s\S]*?cursor:\s*default;/)
    assert.match(cssSource, /\.sw-chip--badge:active:not\(:disabled\)\s*\{\s*transform:\s*none;\s*\}/)
  })

  it('6. ScoringSheet uses ChipRow instead of raw .sw-chip-row divs with aria-label', () => {
    const sheetSource = fs.readFileSync(SCORING_SHEET_PATH, 'utf8')
    assert.doesNotMatch(sheetSource, /<div\s+className="sw-chip-row"[^>]*aria-label/)
    assert.match(sheetSource, /<ChipRow\s+ariaLabel="More dismissal types">/)
    assert.match(sheetSource, /<ChipRow\s+ariaLabel="Quick extra runs">/)
  })

  it('7. TypeScript rejects passing active to ActionChip, onClick to Badge, or omitting active on Chip', () => {
    const tmpParent = path.join(ROOT_DIR, 'node_modules/.tmp')
    fs.mkdirSync(tmpParent, { recursive: true })
    const tmpDir = fs.mkdtempSync(path.join(tmpParent, 'scoremate-ts-check-'))
    const testTsx = path.join(tmpDir, 'typecheck.tsx')
    const testTsconfig = path.join(tmpDir, 'tsconfig.json')
    try {
      const uiImport = path.relative(tmpDir, path.join(ROOT_DIR, 'src/components/ui/index.tsx')).replace(/\\/g, '/')
      fs.writeFileSync(
        testTsx,
        [
          `import { Chip, ActionChip, Badge } from '${uiImport}'`,
          `export const validChip = <Chip active={true}>Toggle</Chip>`,
          `export const validAction = <ActionChip emphasis onClick={() => {}}>Action</ActionChip>`,
          `export const validBadge = <Badge tone="ochre">Static</Badge>`,
          `// @ts-expect-error ActionChip must reject active prop`,
          `export const invalidAction = <ActionChip active>Bad</ActionChip>`,
          `// @ts-expect-error Badge must reject onClick prop`,
          `export const invalidBadge = <Badge onClick={() => {}}>Bad</Badge>`,
          `// @ts-expect-error Chip requires active prop`,
          `export const invalidChip = <Chip>Bad</Chip>`,
          '',
        ].join('\n'),
        'utf8'
      )
      fs.writeFileSync(
        testTsconfig,
        JSON.stringify({
          extends: path.join(ROOT_DIR, 'tsconfig.app.json'),
          include: [testTsx],
        }),
        'utf8'
      )
      const tscScript = path.join(ROOT_DIR, 'node_modules/typescript/bin/tsc')
      try {
        execFileSync(process.execPath, [tscScript, '--project', testTsconfig, '--noEmit'], {
          cwd: ROOT_DIR,
          encoding: 'utf8',
          stdio: 'pipe',
        })
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string }
        assert.fail(`tsc failed:\n${e.stdout ?? ''}\n${e.stderr ?? ''}`)
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
