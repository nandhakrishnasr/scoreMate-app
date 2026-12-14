# ScoreMate Design System Rule ("Seam & Whites")

When creating or modifying any UI screen, component, chart, modal, poster, or PDF export in ScoreMate, follow `docs/DESIGN_SYSTEM.md` strictly:

1. **Palette & Tokens Only:** Use CSS variables from `src/styles/tokens.css` (`--cream` `#F6F1E7`, `--paper` `#FFFDF8`, `--navy` `#0F1B2D`, `--muted` `#5B6478`, `--line` `#E7DFCD`, `--seam` `#D1273B`, `--ochre` `#D9B26A` / `--ochre-ink` `#3A2E12`, `--win` `#2E7D4F`, plus Floodlight Navy `--nv-*` tokens). Never introduce legacy emerald (`#10b981`/`#34d399`), cyan (`#38bdf8`), purple, or un-tokenized colors.
2. **Flat Surfaces Only:** Zero `box-shadow`, zero `text-shadow`, zero `backdrop-filter` blur, and zero decorative gradients. Use flat color blocks and dashed seam lines (`--seam-divider` / `--seam-primary`).
3. **Typography:** Use `Barlow Condensed` (`--font-display`) for headings, scorelines, and big KPIs, and `DM Sans` (`--font-body`) for UI text. Always apply `tabular-nums` to scores and stats.
4. **Use Shared Primitives:** Build screens with `ScreenShell`, `PageHeader`, `HeroCard`, `Card`, `PrimaryButton`, `SegmentedControl`, `Chip`, `TextField`, `SelectField`, `Toggle`, `Stepper`, `ListRow`, `BottomSheet`, and `Dialog` from `src/components/ui/`.
5. **Surface & Overlay Safety:** Live scoring uses `surface="navy"`; browsing screens use `useSeamTheme().browsingSurface`; `BottomSheet` and `Dialog` always reset to Cream surface tokens.
6. **Touch & Platform Ergonomics:** Maintain `44px` minimum touch targets, `124px` bottom padding on screens with `BottomNav`, and full-bleed edge-to-edge layout on `html.capacitor-native`. Never nest `<button>` inside `<button>`.
