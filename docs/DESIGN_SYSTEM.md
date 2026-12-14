# ScoreMate Design System — "Seam & Whites"

> **Single Source of Truth** for ScoreMate's visual language, tokens, components, charts, match posters, and shareable PDF scorecards.
>
> **Live Interactive Preview:** Open `/styleguide` (or `#styleguide`) in the running app (`src/screens/StyleguideScreen.tsx`).
>
> **Implementation Files:**
> - Tokens: `src/styles/tokens.css`
> - Component Styles: `src/styles/seam.css`
> - Theme Provider: `src/context/ThemeContext.tsx`
> - UI Primitives: `src/components/ui/index.tsx`, `src/components/ui/Overlays.tsx`, `src/components/ui/Charts.tsx`
> - Icons: `src/components/Icon.tsx`

---

## 1. Design Principles

ScoreMate is built for **street, turf, and club cricket scored one-handed outdoors**. Every design choice optimizes for instant legibility in bright sunlight, night floodlights, and high-pressure overs.

1. **Flat Color Blocks + Dashed Seam Lines Only**
   - No drop shadows, no box glows, no text glows, no backdrop blurs (`backdrop-filter: none`), and no decorative gradients.
   - Visual hierarchy comes from **surface contrast** (Cream vs. Paper vs. Floodlight Navy), **scale** (`Barlow Condensed` numerals), and **cricket-ball dashed seam dividers** (`2px dashed`).
2. **Two Surfaces, One Brand**
   - **Cricket Whites (`cream`):** Warm linen daylight surface (`#F6F1E7`) for browsing, setup, teams, players, history, and profile.
   - **Floodlight (`navy`):** High-contrast stadium navy (`#0F1B2D`) for live match scoring and optional dark browsing.
3. **One-Handed Thumb Ergonomics**
   - Every interactive control meets a **`44px` minimum touch target** (`--touch-min: 44px`).
   - Primary actions sit in the lower thumb zone; destructive or infrequent actions move into sheets or overflow menus.
4. **Cricket-Native Semantics**
   - Colors always mean the same cricket event everywhere in the app, charts, posters, and PDFs:
     - **Seam Red (`#D1273B` / `#FF4D5E`)**: Primary CTAs, Wickets, Sixes, active stitch accents.
     - **Pitch Ochre (`#D9B26A`)**: Fours, Target/Chase callouts, Player of the Match, milestones.
     - **Pitch Win (`#2E7D4F`)**: Wins, Not Out, Synced status.
5. **Tabular Numerals Everywhere**
   - All scores, overs, run rates, strike rates, and economies use `font-variant-numeric: tabular-nums` so numbers never jitter between balls.

---

## 2. Surfaces & Theme Modes

ScoreMate scopes surface tokens using `data-surface="cream"` and `data-surface="navy"` (managed by `ThemeProvider` / `useSeamTheme()`).

| Theme Mode (`ThemeContext`) | Browsing Screens | Live Scoring Screen (`LiveScreen`) | Overlays (`BottomSheet` / `Dialog`) |
| :--- | :--- | :--- | :--- |
| **`auto`** (default) | `cream` | `navy` (always Floodlight) | Always `cream` |
| **`light`** (Cream) | `cream` | `navy` | Always `cream` |
| **`floodlight`** | `navy` | `navy` | Always `cream` |

> **Overlay Token Reset Rule:** `.sw-sheet` and `.sw-dialog` explicitly reset `--surface-*` tokens back to **Cream** (`#F6F1E7` / `#FFFDF8` / `#0F1B2D` ink) so sheets opened from the Navy `LiveScreen` (e.g., Wicket, Extras, Next Batter) always remain crisp and legible.

---

## 3. Color Palette & Tokens

### 3.1 Cricket Whites (`data-surface="cream"`)

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--cream` / `--surface-bg` | `#F6F1E7` | Primary screen canvas |
| `--paper` / `--surface-card` | `#FFFDF8` | Cards, inputs, secondary buttons |
| `--navy` / `--surface-text` | `#0F1B2D` | Primary ink, display headings, dark pills |
| `--muted` / `--surface-muted` | `#5B6478` | Captions, metadata, secondary labels |
| `--line` / `--surface-line` | `#E7DFCD` | Hairline borders, tracks, dividers |
| `--seam` / `--surface-accent` | `#D1273B` | Primary CTA fill, wickets, active seam border |
| `--seam-40` | `rgba(209, 39, 59, 0.4)` | Dashed section dividers |
| `--ochre` | `#D9B26A` | 4-run tiles, PoTM cards, Chase target cards |
| `--ochre-ink` | `#3A2E12` | High-contrast text on `--ochre` fills |
| `--win` | `#2E7D4F` | Win indicators, Not Out, Synced dot |
| `--tint-blue` | `#DCE8F5` | Soft stat highlight cards / avatars |
| `--tint-sand` | `#EFE6D2` | Warm neutral pills & secondary tiles |

### 3.2 Floodlight Navy (`data-surface="navy"`)

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--nv-bg` | `#0F1B2D` | Live screen & hero card background |
| `--nv-card` | `#162540` | Cards on navy surface |
| `--nv-tile` | `#1C2C47` | Flip-digit tiles, keypad run buttons |
| `--nv-track` | `#26385A` | Progress tracks, subtle dividers on navy |
| `--nv-line` | `#3A4C6B` | Dashed outlines, secondary borders on navy |
| `--nv-muted` | `#8FA0BA` | Captions & secondary labels on navy |
| `--nv-text` | `#F6F1E7` | Primary text on navy |
| `--seam-bright` | `#FF4D5E` | High-contrast accent & focus ring on navy |
| `--six` | `#E5384A` | Six-run keypad button & six-run pips |

### 3.3 Cricket Event Semantic Mapping

| Event | App UI & Ball Pips | Wagon Wheel / Pitch Map | Match Posters | PDF Scorecard |
| :--- | :--- | :--- | :--- | :--- |
| **Dot ball (`0`)** | `--nv-tile` / `--muted` | `#5B6478` / `#8FA0BA` | `#8FA0BA` | `#5B6478` |
| **Singles / 2s / 3s** | `--nv-text` (`#F6F1E7`) | `#F6F1E7` / `#B8C4D8` | `#F6F1E7` | `#0F1B2D` |
| **Four (`4`)** | `--ochre` (`#D9B26A`) + `--ochre-ink` | `#D9B26A` | `#D9B26A` | `#D9B26A` |
| **Six (`6`)** | `--six` (`#E5384A`) + `#FFFFFF` | `#FF4D5E` | `#FF4D5E` | `#D1273B` |
| **Wicket (`W`)** | `--seam` (`#D1273B`) + `#FFFFFF` | `#D1273B` / `#FF4D5E` | `#D1273B` | `#D1273B` |
| **Win / Not Out** | `--win` (`#2E7D4F`) | — | `#D9B26A` | `#2E7D4F` |

---

## 4. Typography

- **Display Font (`--font-display`):** `Barlow Condensed` (weights `600`, `700`) — page titles, team headers, scorelines, flip digits, keypad numbers, poster headlines.
- **Body Font (`--font-body`):** `DM Sans` (weights `400`, `500`, `600`, `700`) — UI copy, buttons, forms, tables, captions, micro labels.

| Token | Size | Font | Weight | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--text-flip-digit` | `46px` | `Barlow Condensed` | `700` | Live scoreboard flip digits |
| `--text-score-line` | `40px` | `Barlow Condensed` | `700` | Hero totals & result scores |
| `--text-page-title` | `38px` | `Barlow Condensed` | `700` | Top-level `PageHeader` titles |
| `--text-big-stat` | `34px` | `Barlow Condensed` | `700` | KPI tiles (Matches, Runs, Best Score) |
| `--text-flip-digit-sm` | `30px` | `Barlow Condensed` | `700` | Compact flip digits (Login, Break) |
| `--text-keypad` | `30px` | `Barlow Condensed` | `700` | Live scoring run keypad buttons |
| `--text-card-title` | `16px` | `DM Sans` | `700` | Card headings & list row titles |
| `--text-body` | `14px` | `DM Sans` | `400–600` | Standard prose, inputs, buttons |
| `--text-caption` | `12px` | `DM Sans` | `500` | Secondary metadata & helper text |
| `--text-micro` | `11px` | `DM Sans` | `700` | Uppercase kickers (`letter-spacing: 1.2px`) |

---

## 5. Spacing, Shape & Layout

### 5.1 Spacing Scale (`4px` base)
- `--space-1`: `4px` · `--space-2`: `8px` · `--space-gap`: `10px` · `--space-3`: `12px` · `--space-4`: `16px` · `--space-screen`: `18px` (horizontal screen gutter) · `--space-5`: `20px` · `--space-6`: `24px`.

### 5.2 Border Radii
- `--radius-hero`: `28px` (Navy hero cards, dialogs)
- `--radius-sheet`: `30px` (Bottom sheet top corners)
- `--radius-card`: `24px` (Standard cards)
- `--radius-keypad`: `20px` (Live scoring keypad tiles)
- `--radius-field` / `--radius-btn-sm`: `16px` (Inputs, selects, small buttons)
- `--radius-pill`: `999px` (Primary buttons, chips, segmented controls, bottom nav)

### 5.3 Dashed Seam Borders
- `--seam-divider`: `2px dashed var(--seam-40)` — horizontal section dividers
- `--seam-primary`: `2px dashed var(--seam)` — featured creation CTAs ("Start a new match", "Add player", "Super Over")

### 5.4 Viewport & Platform Rules
- **Native Android / iOS (`html.capacitor-native`):** Always full-bleed `100%` width × `100dvh`, zero outer frame, respecting `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- **Desktop Browser Preview (`html:not(.capacitor-native)` on `@media (min-width: 520px) and (hover: hover) and (pointer: fine)`):** Centered `390px` mobile frame on `#E8E1D3` canvas.
- **Bottom Nav Clearance:** Non-focus screens use `padding-bottom: 124px` inside `.sw-shell` so the last interactive element always clears the floating `BottomNav`.

---

## 6. Component Library

Always compose screens from these primitives rather than creating ad-hoc styled `div`/`button` markup:

| Component | Import Path | Purpose & Variants |
| :--- | :--- | :--- |
| `ScreenShell` | `src/components/ui` | Root screen wrapper (`surface="cream" \| "navy"`, `focus` hides bottom-nav clearance) |
| `PageHeader` | `src/components/ui` | Title + optional circular Back button + right slot (`StatusChip` / overflow menu) |
| `HeroCard` | `src/components/ui` | Always Floodlight Navy (`#0F1B2D`) summary block (scores, profile, match result) |
| `Card` | `src/components/ui` | `default` (`--paper`), `tint-ochre` (`--ochre` + `--ochre-ink`), `tint-blue`, `seam-dashed` |
| `PrimaryButton` | `src/components/ui` | `primary` (`--seam`), `secondary` (`--paper`), `ink` (`--navy`), `ghost`, `destructive`; `size="default" \| "small"` |
| `SegmentedControl` | `src/components/ui` | Pill tab/mode switcher (Theme, Email/OTP, Run Rate / Wagon Wheel / Pitch Map, Posters) |
| `Chip` / `ChipRow` | `src/components/ui` | Filter pills, overs presets, status tags |
| `StatusChip` | `src/components/ui` | Live sync status pill (`Synced`, `Offline`, `Guest`) |
| `FlipDigits` | `src/components/ui` | Mechanical scoreboard flip-tile numerals (`size="default" \| "sm"`) |
| `BallPip` / `BallPipRow` | `src/components/ui` | Over-by-over delivery pips (`empty`, `dot`, `run`, `four`, `six`, `wicket`, `extra`) |
| `Keypad` | `src/components/ui` | Live scoring run & action grid (0–6, Wicket, Extras, Undo) |
| `TextField` / `SelectField` / `SearchField` | `src/components/ui` | Flat form controls with `--surface-card` fill and `--surface-line` border |
| `Toggle` / `Stepper` | `src/components/ui` | Match rules switches & numeric steppers |
| `Avatar` / `ListRow` | `src/components/ui` | Player/team rows (avoid nesting a `<button>` inside an interactive `<ListRow>` button) |
| `BottomSheet` / `Dialog` | `src/components/ui/Overlays` | Accessible modals & sheets with Cream token reset, Escape-to-close, focus handling |
| `ShotField` / `RunWorm` / `RunsPerOverChart` | `src/components/ui/Charts` | Flat Seam & Whites cricket data visualizations |
| `BottomNav` | `src/components/common/BottomNav` | Floating Floodlight Navy pill (`Home`, `Teams`, `Players`, `History`, `Me`) with flat Cream active pill |
| `Icon` | `src/components/Icon` | `2px`-stroke `currentColor` inline SVGs (no raster icon PNGs) |

---

## 7. Motion, Haptics & Accessibility

- **Motion Tokens:** `--duration-fast: 150ms`, `--duration-flip: 180ms`, `--duration-base: 250ms`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`.
- **Reduced Motion:** `tokens.css` collapses all animations/transitions to `0.01ms` under `@media (prefers-reduced-motion: reduce)`.
- **Focus Visibility:** All focusable elements show a `2px solid var(--surface-focus)` ring (`--seam` on cream, `--seam-bright` on navy) with `2px` offset.
- **Live Announcements:** Live scoring events announce deliveries, wickets, and milestones via an `aria-live="polite"` region.
- **No Nested Interactive Elements:** Never place a `<button>` inside another `<button>` (e.g., use sibling action buttons or a non-button row container when a row has a delete/edit button).

---

## 8. Do's & Don'ts

### Do
- Use CSS custom properties from `src/styles/tokens.css` (`var(--navy)`, `var(--seam)`, `var(--ochre)`, `var(--cream)`, `var(--line)`).
- Use `HeroCard` for primary match/profile summaries and `Card variant="tint-ochre"` for standout highlights (Chase Target, Player of the Match).
- Keep all charts, posters (`posterService.ts`), and PDF scorecards (`exportService.ts`) aligned with the Seam & Whites palette.

### Don't
- **Never** add `box-shadow`, `text-shadow`, `backdrop-filter: blur(...)`, or neon gradients.
- **Never** use legacy emerald (`#34d399` / `#10b981`), teal (`#2dd4bf`), or cyan (`#38bdf8`) accents.
- **Never** hardcode `#FFFFFF` text on surfaces that could inherit Cream mode; always use `var(--surface-text)` or explicit surface-scoped tokens.
- **Never** ship emoji icons in tab bars or navigation pills; use clean text or `Icon` SVGs.
