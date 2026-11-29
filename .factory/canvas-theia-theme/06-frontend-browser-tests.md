# 06 — Frontend browser tests: canvas-theia-theme

## Round 1

### Environment

| | |
|---|---|
| App under test | NEW build, `theia start` from source on `http://127.0.0.1:3005`, fronted by the streaming proxy `http://127.0.0.1:3013` (`continuum-system-tests/suites/ui/proxy.mjs`; `/api-server`, `/credentials-server`, `/mqtt`). All runs used `WORKBENCH_URL=http://127.0.0.1:3013 PASSTHROUGH=1`. |
| Platform | api-server :8080, credentials :8083 up; `continuum-feature-base` and `-cheminformatics` workers running, so real runs reached SCHEDULED, BUSY, SUCCESS, FAILED, SKIPPED and CANCELLED. |
| Driver / browser | Puppeteer 25.19.0 (`.claude/.factory/tools`), its bundled headless Chromium (149), viewport 1700×1000, headless. Node 24 via `bash -ic`. |
| Workbench build | built from the changed source; confirmed by `--mui-palette-primary-main` = `--theia-focusBorder` in the live page (the old :3002 build gives `#90caf9`). The `:3002` container was only used for one read-only console baseline (no theme change). |
| Durable suite | `continuum-system-tests/suites/ui/canvas-theia-theme.mjs` (`ONLY=themefollow\|scheme\|dialogs\|cel\|runs`). DOX pass done: `continuum-system-tests/AGENTS.md` + `README.md` list it. |
| Full run | `351 checks, 345 pass, 6 fail` (the 6 failures are two findings, FE-1 and a marginal FE-5, below). Raw data: `.claude/.screenshots/canvas-theia-theme/round-1/samples-themefollow.json`, `console-themefollow.json`. |
| Themes | all six selectable themes were driven: Continuum (Light), Continuum (Dark), Light (Theia), Dark (Theia), High Contrast (Theia), **High Contrast Light (Theia)** (so AC-11 covers both `hc` and `hcLight`). Switching used the user's path (F1 → "Preferences: Color Theme" → pick the row), no reload. |
| Side effect | the workbench persists the chosen theme in its backend; the suite ends on Continuum Dark and the last run left :3005 on Continuum Dark. |

Fixtures (temp workspace `systest-<runId>-loops-*`, removed at the end): `nested.cwf` (Create Table, Conditional Splitter, three nested loops N1 > N2 > N3 with members and an in-loop edge); `status.cwf` (ok → okS, invalid-JSON table `bad` → badS, 1.5 M-row table `slow` → slowS); `cancel.cwf` (ok → okS, 6 M-row `slow` → slowS, cancelled while busy); `cel.cwf` (loop with a CEL-only condition).

### AC coverage

Screenshot directory for every row: `.claude/.screenshots/canvas-theia-theme/round-1/` (file names below).

| AC | Scenario | Result | Evidence |
|---|---|---|---|
| AC-6 | Continuum Dark, `nested.cwf` open, `plain` node selected. `--mui-palette-primary-main` = `--theia-focusBorder` = `rgb(112, 86, 151)`; selected node border `rgb(112, 86, 151)`; visible canvas background `rgb(54, 60, 80)` = `--theia-editor-background`; no element under `.react-flow` and neither root variable computes `rgb(144, 202, 249)` / `rgb(206, 147, 216)` (computed-style scan of every element: 0 hits). 17/17 checks. See note N-1 on what paints the canvas. | **PASS** | `01-themefollow-continuum-dark.png` |
| AC-7 | Seven live switches Dark → Light → Dark → Dark(Theia) → Light(Theia) → HC → HC Light → Continuum Dark, no reload. After each: palette (`primary`, `secondary`, `background-default`) equals the documented chain from the live `--theia-*` values, canvas, node card (50 % `background-default`), node border = `secondary`, selected border = `primary`, source handles = `primary`, target handles = `secondary`, edge stroke = `primary`, zoom-control border/background/icon, and the sampled set differs from the previous theme. The final Continuum Dark equals the first Continuum Dark on every sampled colour. Also repeated on the run viewer in six themes (0 deviations). 126 checks. | **PASS** | `02-themefollow-1-contLight.png` … `02-themefollow-7-contDark.png`, `51-viewer-*.png` |
| AC-8 | (a) Built-in themes: `editor.background` = `panel.background` in all six, so they cannot show the difference (viewer canvas = `editor.background` in all six: PASS). (b) A variant made inside the page from the workbench's own theme registry (`window.theia.container` → `MonacoThemeRegistry.setTheme('continuum-dark', …)` with `editor.background` `#003344`, `panel.background` `#aa2200`, then `ThemeService.setCurrentTheme('dark')` / `('continuum-dark')`; a real colour-theme change, no reload): viewer canvas `rgb(0, 51, 68)` = `editor.background`; `--mui-palette-background-default` `rgb(0, 51, 68)`, `background-paper` `rgb(170, 34, 0)`; viewer node card is `rgb(0, 51, 68)` at 50 %; switching to the already open editor tab: canvas `rgb(0, 51, 68)`. Side panels kept their own colour (`left` `rgb(51, 56, 77)`). | **PASS** (variant technique is test-only, see N-2) | `52-ac8-viewer-variant.png`, `53-ac8-editor-variant.png` |
| AC-9 | Real runs in Continuum Dark and Continuum Light; the six states were captured by an in-page recorder (25 ms): SCHEDULED, BUSY, SUCCESS, FAILED, SKIPPED (run A), CANCELLED (run B, see N-3). Cues, Dark: success border `rgb(112, 86, 151)` + green caption `rgb(137, 209, 133)` + CheckCircle; failed border/caption `rgb(241, 76, 76)` + Cancel icon; busy `rgb(89, 164, 249)` solid + spinner; scheduled `rgb(89, 164, 249)` **dashed** + Schedule icon; skipped and cancelled `rgba(204, 204, 204, 0.5)` dashed, opacity 0.55, SkipNext vs Block icon. Light: same structure with `rgb(229, 20, 0)` / `rgb(56, 138, 52)` / `rgb(0, 99, 211)` / `rgba(97, 97, 97, 0.5)`. All captured colours equal the theme's `error-main`, `success-main`, `info-main`, `text-disabled`. No pair is identical in colour and shape; pairs that share a colour (busy/scheduled, skipped/cancelled) differ by dash and/or icon. Edges in six themes: delivered `success-main` solid, broken `error-main` dashed `6px, 4px`, plain `primary-main`. 26 checks. | **PASS** (note N-4) | `50-run-status-contDark-scheduled.png`, `…-busy.png`, `…-failed.png`, `50-run-cancel-contDark-cancelled.png`, the `contLight` equivalents, `51-viewer-*.png` |
| AC-10 | Three nesting levels + members in all seven theme states. Depth 0/1/2 backgrounds differ: Continuum Dark `rgba(112, 86, 151, 0.16)` / `rgba(89, 164, 249, 0.16)` / `rgba(137, 209, 133, 0.16)` (secondary / info / success); each is a 16 % tint of a theme accent. Loop border dashed in `secondary-main` (alpha 0.62/0.72/0.82); header divider = `divider`; loop icon and "LOOP" label = `secondary-main`; resize handles (loop selected) border = `secondary-main`, fill = `background-paper` in every theme. 28 checks. Legibility of the loop label/icon is a separate finding (FE-2). | **PASS** (+FE-2) | `03-loops-1-contLight.png` … `03-loops-7-contDark.png` |
| AC-11 | High Contrast and High Contrast Light, card = translucent `background-default` over the canvas. HC: node text 21.0:1, border `rgb(111, 195, 223)` opaque 10.55:1, handles 8.18 (source) / 10.55 (target). HC Light: text 14.55:1, border `rgb(15, 74, 133)` 8.98:1, handles 5.47 / 8.98. | **PASS** | `03-loops-5-hc.png`, `03-loops-6-hcLight.png` |
| AC-12 | Per theme (six): node settings dialog, schedule dialog, node output viewer (double-click a node in a run), node explorer, workflow runs list. **Passes:** dialog paper = `background-paper` in every theme; selected tab and text buttons = `primary-main` (accent equals the Theia accent); no MUI default accent (`#90caf9 #ce93d8 #1976d2 #9c27b0`) anywhere on the page with the explorer open; explorer tree text 8.97 / 5.68 / 10.38 / 6.19 / 21.0 / 14.55:1; runs toolbar uses theme colours; **IDE chrome** (body, shell, top bar, side bars, main panel, status bar, tabs, activity bar) is identical with the canvas open and in a second browser with no workflow opened, in all six themes (no leakage from `CssBaseline`). **Fails:** accent-coloured text (selected tab, CANCEL / SAVE CHANGES / SCHEDULE WORKFLOW, OUTPUTS tab) on Continuum Dark is `rgb(112, 86, 151)` on `rgb(54, 60, 80)` = **1.81:1** (see FE-1); other themes 3.35–3.96:1 (below 4.5, above 3). | **FAIL** (readability on Continuum Dark, FE-1) | `30-dialog-settings-*.png`, `31-dialog-schedule-*.png`, `32-explorer-*.png`, `33-runs-*.png`, `54-output-viewer-*.png` |
| AC-13 | Loop with CEL-only condition, invalid text `vars["a" >` typed. Border colour of the editor box = `--mui-palette-error-main`: Continuum Dark `rgb(241, 76, 76)`, Continuum Light `rgb(229, 20, 0)`, High Contrast `rgb(244, 135, 113)`; never `rgb(198, 40, 40)` (`#c62828`). Valid condition keeps the neutral border (`rgb(238, 231, 231)`, `rgb(97, 97, 97)`, `rgb(255, 255, 255)`). | **PASS** | `41-cel-invalid-contDark.png`, `41-cel-invalid-contLight.png`, `41-cel-invalid-hc.png` |
| AC-14 | Console collected over: load, 7 live switches (editor), 6 themes with 3 dialogs/panels each, 4 + 2 first loads, the run-viewer session with variant theme. MUI/palette warnings: **0**. Uncaught errors other than the pre-existing Theia `view container is disposed` (5× on load, also on the old :3002 build, plus one 404 for a missing resource, also on :3002): **0**. | **PASS** | `console-themefollow.json` |
| AC-15 | Card: `border-radius` 10px, `border-width` 2px, `backdrop-filter` blur(8px), background = `background-default` at alpha 0.5, `min-width` 200px / `min-height` 100px, font "Fira Mono". `git diff` of `BaseNode.css` touches none of these. `.react-flow__minimap` and `.react-flow__background`: 0 in the editor and 0 in the viewer (six themes). | **PASS** | `02-themefollow-2-contDark.png`, `51-viewer-contDark.png` |
| AC-18 | OS `prefers-color-scheme: dark` with Theia themes Continuum Dark, Dark, Light, Continuum Light, and OS `light` with Continuum Light, Dark, Light, Continuum Dark (`matchMedia` confirmed the emulation each time): after every switch `--mui-palette-*` and every sampled element equal the mapped palette; no `#90caf9`/`#ce93d8`. Fresh load (no switch) with OS dark + persisted Continuum (Light), and OS light + persisted Continuum (Dark): palette correct. `data-mui-color-scheme` stays `light` throughout (the palette is published under both colour schemes). 18 checks. | **PASS** | `20-scheme-os-dark-contLight.png`, `20-scheme-os-light-contDark.png`, `21-scheme-firstload-os-*.png` |

Items the developer listed as NOT VERIFIED, now answered: registry holds the new colours after a switch (all 7 live switches and the variant theme map correctly, so the microtask rebuild works); `ColorRegistry.onDidChange` caused no MUI warning or error at start-up (visual churn not measured); Continuum Light look (borders resolve to a pale `rgb(200, 200, 200)`, FE-2); HC themes fine; three-level tints distinct; `CssBaseline` does not change the IDE chrome.

### Failures

**FE-1 (AC-12, medium) — accent-coloured text is unreadable on Continuum Dark.**
Steps: Continuum Dark → open a node's settings (gear), or RUN dropdown → Schedule Workflow, or double-click a node in a run viewer.
Expected: tab labels and text buttons readable (the plan's text bar is 4.5:1; WCAG minimum for UI text 3:1). Actual: selected tab, CANCEL, SAVE CHANGES, SCHEDULE WORKFLOW, OUTPUTS use `primary-main` = `rgb(112, 86, 151)` (`--theia-focusBorder`) on the dialog paper `rgb(54, 60, 80)` = **1.81:1**. Other themes: Continuum Light `rgb(151, 105, 220)` on `rgb(245, 245, 245)` 3.59:1; Dark (Theia) `rgb(0, 127, 212)` on `rgb(30, 30, 30)` 3.96:1; Light (Theia) `rgb(0, 144, 241)` on white 3.35:1; HC 8.18:1, HC Light 5.47:1. Cause: `primary.main` is a border colour (`focusBorder`) used by MUI as text colour; only `text.primary` has a contrast guard.
Screenshots: `31-dialog-schedule-contDark.png`, `30-dialog-settings-contDark.png`, `54-output-viewer-contDark.png`. → frontend developer (palette guard for `primary`, or a text variant of the accent).

**FE-2 (AC-10/AC-12, medium) — secondary colour used as text/icon and as a border is very pale in the Continuum themes.**
Loop "LOOP" label, loop icon and the node `#id` chip use `secondary-main` as text on the loop tint: Continuum Dark `rgb(112, 86, 151)` ≈ 1.65:1, Continuum Light `rgb(200, 200, 200)` ≈ 1.44:1, Light (Theia) ≈ 1.55:1 (depth 0; deeper levels ≈ 1.0–1.05:1 because the tint is the same hue). In Continuum Light the node border, target handles and zoom-control border are `rgb(200, 200, 200)` on `rgb(245, 245, 245)` = 1.53:1 (just over the 1.5 guard). The loop and node borders are visible but the loop label and icon are practically invisible. Screenshots: `03-loops-2-contDark.png`, `03-loops-1-contLight.png`, `03-loops-4-light.png`. → frontend developer (design decision, see summary).

**FE-3 (low, pre-existing, informational) — dead CSS selector.** `.workflow-editor .react-flow { background-color; color }` in `WorkflowEditor.css` and `WorkflowViewer.css` never matches: the React Flow root is one element carrying both classes (`<div class="react-flow workflow-editor">`), its own `background-color` is `rgba(0, 0, 0, 0)`. The visible canvas colour comes from the Theia dock widget behind it (`continuum-workflow-editor:widget:…` / `continuum-workflow-viewer:widget:…`), which Theia paints with `editor.background`. Result is correct today (AC-6/AC-8 pass) but is not guaranteed by the bridge. The `.workflow-editor .react-flow__controls …` rules do match (descendants).

**FE-4 (SCOPE, design, from the developer's note) — selected vs unselected node border.** In Continuum Dark `primary-main` = `secondary-main` = `rgb(112, 86, 151)`: the selected node border equals the unselected one; only the glow (`box-shadow` 40 %/30 % tints) differs; source and target handles are the same colour. Screenshot: `01-themefollow-continuum-dark.png` (node `#plain` selected).

**FE-5 (very low) — marginal text contrast.** Continuum Light unselected tab / `text.secondary` `rgb(113, 113, 113)` on `rgb(245, 245, 245)` = 4.48:1 (4.5 bar). Reported as 3 failing check lines for the three dialogs; no action needed unless the 4.5 bar is strict.

### Console & network errors observed

- Console, whole run: only pre-existing Theia messages (5× `view container is disposed` page error; one 404 for a missing resource; keybinding `shift+cmd+n` / `shift+cmd+w` warnings; chat agent `@Universal`; unsupported activation event; "Linked preference … not found"). The same page errors and 404 appear on the untouched :3002 build. No MUI palette/theme warning, no React error.
- **Not related to the theme change (BE/unrelated, N-3):** viewer **Cancel** → confirm shows "Failed to cancel workflow: Error: Failed to cancel workflow: 406 Not Acceptable" (through the :3013 proxy). The same `POST /api/v1/workflow/<id>/cancel` sent straight to :8080 with `Accept: */*` returns 204 and the run turns CANCELLED.

### Notes (how things were verified, plain facts)

- **N-1** Visible canvas colour = nearest opaque ancestor (the Theia dock widget div); computed in every sample (`canvasPaintedBy`).
- **N-2** No built-in theme has `editor.background` ≠ `panel.background` and `workbench.colorCustomizations` is not supported by this build (checked with a `.theia/settings.json`). AC-8 therefore uses the in-page registry variant above; it exercises the real theme-change path but the theme itself is not a shipped one.
- **N-3** Cancelled state: the UI cancel call fails with 406, so the same cancel call was repeated directly against the api-server to produce a CANCELLED run; the colours checked are those the viewer rendered for it.
- **N-4** AC-9 reading: "differ in colour and in border style or icon" is met as "every pair of states differs in colour, dash or icon". Skipped/cancelled share the colour (`text.disabled`) and differ only by icon (SkipNext / Block) and caption; busy/scheduled share `info.main` and differ by dashed vs solid border and icon/spinner. This pairing is the pre-existing presentation mapping, not new.
- Contrast numbers ignore alpha for borders with alpha < 1 (Dark (Theia) node border is 35 % grey: reported 4.22:1 for the opaque grey, lower in effect). Not part of an AC.

### Files changed

- Created `continuum-system-tests/suites/ui/canvas-theia-theme.mjs` (durable suite).
- Edited `continuum-system-tests/AGENTS.md`, `continuum-system-tests/README.md` (DOX: suite + `ONLY` values + persisted-theme side effect).
- Knowledge: `.claude/knowledge/workbench.md` (browser-verified Theming facts and pitfalls), `graph.json` (+1 node, +1 edge, validated), `change-log.md`.
- No product code changed. Screenshots only under `.claude/.screenshots/canvas-theia-theme/round-1/` (76 PNG files plus two JSON dumps).

---

## Round 2

### Environment

Same stack as round 1: rebuilt workbench restarted on `:3005`, proxy `:3013` unchanged, Puppeteer 25.19.0 headless, six themes, same fixtures. Screenshots: `.claude/.screenshots/canvas-theia-theme/round-2/` (same file names as round 1).

Suite updated for the new rules (`continuum-system-tests/suites/ui/canvas-theia-theme.mjs`):
- Accent text must equal `--mui-palette-primary-readable` / `secondary-readable` and reach 4.5:1 (round 1 accepted 3:1).
- New `readableChecks`: readable shades, `text.secondary`, the light-theme border bar (≥3:1), LOOP label/icon on the **stacked** loop tints, and the `#id` chip.
- The `secondary-main` check accepts the light-theme change.
- `themefollow` now switches to Continuum Dark first. My first attempt started on whatever theme was still persisted, so its AC-6 and round-trip lines were discarded and the scenario re-run. All numbers below come from that re-run, plus `scheme`/`dialogs`/`cel`/`runs` from the full run.

Final tally: **438 checks, 429 pass, 9 fail**. All 9 failures are one finding (FE-6).

### AC coverage (round 2)

| AC | Result | Computed evidence |
|---|---|---|
| AC-6 | **PASS** (17/17) | Continuum Dark unchanged: `primary-main` = `focusBorder` = `rgb(112, 86, 151)`, selected border the same, canvas `rgb(54, 60, 80)` = `editor.background`. 0 elements compute `#90caf9`/`#ce93d8`. |
| AC-7 | **PASS** (126/126) | Seven live switches without reload; palette, canvas, node, handles, edges and controls match. The final Continuum Dark equals the first. Dark and HC borders (regression check) are identical to round 1: Continuum Dark `rgb(112, 86, 151)`, Dark (Theia) `rgba(128, 128, 128, 0.35)`, HC `rgb(111, 195, 223)`, HC Light `rgb(15, 74, 133)`. |
| AC-8 | **PASS** (10/10) | Six themes plus the in-page variant (`editor.background` `#003344`, `panel.background` `#aa2200`): viewer and editor canvas `rgb(0, 51, 68)`, `background-paper` `rgb(170, 34, 0)`. |
| AC-9 | **PASS** (26/26) | Real runs showed all six states in Continuum Dark and Light. Colours equal the `error`, `success`, `info` and `text-disabled` tokens. Edges delivered/broken/plain are as in round 1. |
| AC-10 | **FAIL** (68 pass / 9 fail) | Fills, borders, tints and resize handles follow the theme, and the three depths differ (as in round 1). LOOP label and icon now use `secondary.readable` and pass 4.5:1 at depth 0 in every theme: Continuum Light 5.14, Continuum Dark 6.52, Dark 5.78, Light 5.15, HC 8.46, HC Light 6.85. The 9 failures are FE-6 below. |
| AC-11 | **PASS** (6/6) | HC: text 21.0:1, border 10.55:1, handles 8.18/10.55. HC Light: text 14.55:1, border 8.98:1, handles 5.47/8.98. Unchanged. |
| AC-12 | **PASS** (134/134) | Details follow the table. |
| AC-13 | **PASS** (6/6) | Error border = `error-main`: Continuum Dark `rgb(241, 76, 76)`, Light `rgb(229, 20, 0)`, HC `rgb(244, 135, 113)`. |
| AC-14 | **PASS** (5/5) | 0 MUI/palette warnings. 0 uncaught errors besides the pre-existing Theia "view container is disposed". |
| AC-15 | **PASS** (9/9) | 10px radius, 2px border, blur(8px), alpha 0.5, min 200×100. No minimap or grid in editor or viewer. |
| AC-18 | **PASS** (18/18) | OS dark and OS light, with both light and dark Theia themes, switched and freshly loaded: palette correct. |

AC-12 detail:
- **FE-1:** the selected tab and the CANCEL, SAVE CHANGES, SCHEDULE WORKFLOW and OUTPUTS text are now `primary.readable`. The tab indicator stays `primary-main`. This holds in the node settings, schedule and node output dialogs.

  | Theme | Accent text on dialog paper |
  |---|---|
  | Continuum Dark | **7.12:1** (was 1.81) |
  | Continuum Light | 6.44 |
  | Dark (Theia) | 7.39 |
  | Light (Theia) | 6.10 |
  | HC | 8.18 |
  | HC Light | 6.54 |
- **Neutral text:** dialog neutral text is ≥4.5 everywhere.
- **FE-5:** `text.secondary` is 4.82:1 in Continuum Light (was 4.48). Others: Light (Theia) 4.88, Continuum Dark 5.34, Dark 5.78, HC 10.02, HC Light 5.49.
- **`secondary.readable`** on canvas and paper: Continuum Light 6.30, Continuum Dark 7.12, Dark 7.09, Light 6.38, HC 10.55, HC Light 8.98.
- **Chrome and defaults:** IDE chrome is still identical with and without the canvas in all six themes, and no MUI-default accent appears anywhere.

### Round-1 findings re-checked

| Finding | Round 2 |
|---|---|
| FE-1 accent text unreadable (1.81:1) | **Fixed.** 7.12:1 in Continuum Dark and ≥6.10:1 in every theme and dialog. Screenshots: `31-dialog-schedule-contDark.png`, `30-dialog-settings-contDark.png`, `54-output-viewer-contDark.png`. |
| FE-2 pale loop label/icon/`#id` chip/borders | **Partly fixed.** Pale light-theme borders are fixed: Continuum Light node border and target handles are now `rgb(95, 106, 121)` on `rgb(245, 245, 245)` = **5.04:1** (was 1.53), and Light (Theia) is 5.49:1. Dark and HC borders are unchanged. LOOP label/icon are fixed at depth 0 in all themes but not at deeper nesting (FE-6). |
| FE-3 dead `.workflow-editor .react-flow` selector | Not part of this round; unchanged (informational). |
| FE-4 selected vs unselected border in Continuum Dark | Accepted as-is, not counted. Unchanged: both `rgb(112, 86, 151)`. |
| FE-5 `text.secondary` 4.48:1 | **Fixed.** 4.82:1. |

### Failures

**FE-6 (AC-10, low–medium): loop label/icon and member `#id` chip are still below 4.5:1 on nested loops and in light themes.**

The readable shade is chosen against single 20 % washes. Nested loops stack their 16 % tints, each drawn over the enclosing level. I measured contrast on the alpha-composited stack and checked it against real screenshot pixels:

| Depth / theme | Computed surface | Screenshot pixel |
|---|---|---|
| depth 2, Continuum Dark | `rgb(78, 101, 119)` | `rgb(77, 100, 118)` |
| depth 2, Continuum Light | `rgb(176, 187, 222)` | `rgb(174, 186, 221)` |

LOOP label/icon contrast by nesting depth (failures in bold):

| Theme | Readable shade | Depth 0 | Depth 1 | Depth 2 |
|---|---|---|---|---|
| Continuum Dark | `rgb(213, 205, 226)` | 6.52 | 5.18 | **3.96** |
| Dark (Theia) | `rgb(169, 169, 169)` | 5.78 | 4.94 | **3.81** |
| Continuum Light | `rgb(82, 91, 104)` | 5.14 | **4.40** | **3.60** |
| Light (Theia) | `rgb(86, 96, 110)` | 5.15 | **4.36** | **3.57** |
| High Contrast | `rgb(111, 195, 223)` | 8.46 | 6.65 | 5.13 |
| High Contrast Light | `rgb(15, 74, 133)` | 6.85 | 5.57 | 4.62 |

Member `#id` chip (a member of a depth-1 loop): Continuum Light **3.93**, Light (Theia) **3.92**. The others pass: Continuum Dark 5.08, Dark 4.97, HC 5.60, HC Light 4.98.

Everything else in the rule holds. Three-level nesting is the AC-10 scenario; one or two levels pass in the dark themes.

Screenshots: `03-loops-1-contLight.png`, `03-loops-2-contDark.png`, `03-loops-3-dark.png`, `03-loops-4-light.png`. → frontend developer: compute the readable shade against the stacked tints, or against the worst surface at the deepest supported level.

**Observation (not a failure):** the loop header gear/collapse icon buttons are not `secondary.readable`.
- **Computed colours:** `rgba(0, 0, 0, 0.54)` in light themes (3.83–4.25:1 on the stacked tints) and `rgb(255, 255, 255)` in dark themes (6.08–13.58:1). They clear the 3:1 non-text bar.
- **Likely cause:** MUI's own IconButton colour wins over the `.loop-settings-button` rule; this contradicts the dev note.

**Observation:** in Continuum Light and Light (Theia), the new border colour `rgb(95, 106, 121)` is the theme's `button.secondaryBackground` (third chain entry), a blue-grey rather than a darkened `rgb(200, 200, 200)`. It is well above the 3:1 bar.

### Console & network errors observed

Same as round 1: only pre-existing Theia messages (5× "view container is disposed", one 404, keybinding and chat-agent warnings). No MUI warning, no React error. The viewer Cancel 406 through the proxy (not theme related) reproduces as before. The cancelled state was produced with the direct api-server call.

### Files changed

- `continuum-system-tests/suites/ui/canvas-theia-theme.mjs` (round-2 expectations, `readableChecks`, pre-switch to Continuum Dark).
- `.claude/knowledge/change-log.md` and `workbench.md` (round-2 findings).
- No product code changed.
- The workbench was left on **Continuum Dark**; a fresh load shows body classes `vs-dark continuum-dark theia-dark`.
- All browsers started by this round are closed. A headless Chromium started at 01:20 (pid 241187 and children) is not from this round's runs and was left alone.

---

## Round 3

### Environment

Same stack: rebuilt workbench restarted on `:3005`, proxy `:3013` unchanged, Puppeteer 25.19.0 headless, six themes. Screenshots: `.claude/.screenshots/canvas-theia-theme/round-3/`.

Suite additions (`continuum-system-tests/suites/ui/canvas-theia-theme.mjs`):
- **`deep` scenario:** a new four-level fixture (loops D1 > D2 > D3 > D4, a member at every level), so loop depth 3 is covered in all six themes. Run with `ONLY=deep`.
- **Chip surface:** the member `#id` chip is now measured against its real layers: the stacked loop tints of the member's own loop, the card at 50 %, the member node tint, and the chip itself. The member's loop is found by geometry.
- **Not changed:** the 3-level `nested.cwf` fixture and the rest of the suite.

Full run: **558 checks, 558 pass, 0 fail.**

### AC coverage (round 3)

| AC | Result | Evidence |
|---|---|---|
| AC-6 | **PASS** (17/17) | Continuum Dark unchanged: primary = `focusBorder` = `rgb(112, 86, 151)`, canvas = `editor.background`. No `#90caf9`/`#ce93d8`. |
| AC-7 | **PASS** (126/126) | Seven live switches without reload; all mapped colours match. Borders in dark and HC themes are unchanged from round 1. |
| AC-8 | **PASS** (10/10) | Six themes plus the in-page `editor.background` ≠ `panel.background` variant. |
| AC-9 | **PASS** (26/26) | Real runs showed all six states in Dark and Light. |
| AC-10 | **PASS** (196/196) | Loop label, icon and member chips pass 4.5:1 at every depth in every theme (tables below). |
| AC-11 | **PASS** (6/6) | HC text 21.0:1, border 10.55:1. HC Light text 14.55:1, border 8.98:1. |
| AC-12 | **PASS** (134/134) | Dialog accent text: Continuum Dark 7.12, Continuum Light 6.44, Dark 7.39, Light 6.10, HC 8.18, HC Light 6.54. `text.secondary`: 4.82 / 5.34 / 5.78 / 4.88 / 10.02 / 5.49 (Continuum Light / Continuum Dark / Dark / Light / HC / HC Light). IDE chrome is unchanged by the canvas. |
| AC-13 | **PASS** (6/6) | CEL error border = `error-main` in Dark, Light and HC. |
| AC-14 | **PASS** (6/6) | No MUI warning and no uncaught error beyond the pre-existing Theia "view container is disposed". |
| AC-15 | **PASS** (9/9) | 10px / 2px / blur(8px) / alpha 0.5 / min 200×100. No minimap or grid. |
| AC-18 | **PASS** (18/18) | OS dark and OS light with both Theia dark and light themes; switched and freshly loaded. |

### FE-6 re-check: LOOP label and icon, composited contrast (4.5:1 bar)

The label colour is the `secondary.readable` shade for each theme (it changed from round 2 because it is now chosen for the deepest stack). Contrast is computed on the alpha-composited stack of loop tints. All values pass.

| Theme | Label colour | Depth 0 | Depth 1 | Depth 2 | Depth 3 (`deep.cwf`) |
|---|---|---|---|---|---|
| Continuum Dark | `rgb(235, 231, 241)` | 8.22 | 6.53 | 4.99 | 5.00 |
| Continuum Light | `rgb(46, 51, 58)` | 9.52 | 8.15 | 6.67 | 5.86 |
| Dark (Theia) | `rgb(225, 225, 225)` | 10.38 | 8.88 | 6.86 | 5.15 |
| Light (Theia) | `rgb(50, 56, 64)` | 9.55 | 8.09 | 6.62 | 5.76 |
| High Contrast | `rgb(236, 247, 251)` | 15.45 | 12.14 | 9.37 | 6.84 |
| High Contrast Light | `rgb(8, 38, 69)` | 11.67 | 9.49 | 7.87 | 6.34 |

(Round 2 values for comparison: Continuum Dark 6.52 / 5.18 / 3.96, Continuum Light 5.14 / 4.40 / 3.60.)

The model was cross-checked against real pixels in the Continuum Dark screenshot at depth 2: computed surface `rgb(78, 101, 119)`, pixel `rgb(77, 100, 118)`. Continuum Light depth-2 header pixel `rgb(174, 186, 221)` against computed `rgb(176, 187, 222)`.

Member `#id` chip text on its real layers (chip text = `secondary.readable`, id text identical):

| Theme | Member of depth 0 | Member of depth 1 | Member of depth 2 | Member of depth 3 |
|---|---|---|---|---|
| Continuum Dark | 7.47 | 6.38 | 5.55 | 6.23 |
| Continuum Light | 7.58 | 7.25 | 6.49 | 6.39 |
| Dark (Theia) | 10.38 | 9.15 | 7.70 | 6.49 |
| Light (Theia) | 7.56 | 7.22 | 6.50 | 6.37 |
| High Contrast | 10.25 | 9.73 | 8.69 | 7.42 |
| High Contrast Light | 8.64 | 8.17 | 7.58 | 6.81 |

(Round 2 chip: Continuum Light 3.93 and Light (Theia) 3.92, now 7.25 and 7.22 at depth 1.)

`secondary.readable` on the canvas and dialog paper: Continuum Light 11.67, Continuum Dark 8.98, Dark 12.75, Light 11.83, HC 19.26, HC Light 15.29 (all well above 4.5).

Screenshots: `03-loops-1-contLight.png` … `03-loops-7-contDark.png` (three levels) and `60-deep-contDark.png`, `60-deep-contLight.png`, `60-deep-dark.png`, `60-deep-light.png`, `60-deep-hc.png`, `60-deep-hcLight.png` (four levels).

### Failures

None.

### Observations (carried over, not failures)

- **Gear/collapse icons:** the loop header gear and collapse icon buttons still use MUI's own icon colour (`rgba(0, 0, 0, 0.54)` in light themes, white in dark themes), not `secondary.readable`. Both clear the 3:1 non-text bar.
- **Round-3 fixture quirk:** in the 4-level fixture the depth-3 loop overlaps a member node. This is a fixture layout quirk, not a product issue.
- **Unrelated, unchanged:** the viewer Cancel returns 406 through the proxy.

### Files changed

- `continuum-system-tests/suites/ui/canvas-theia-theme.mjs`: `deep` scenario, per-badge layered chip check, chip loop-depth detection.
- No product code changed.
- The workbench was left on **Continuum Dark**: a fresh load shows body classes `vs-dark continuum-dark theia-dark`.
- All browsers started this round are closed (no `canvas-theia-theme` process remains).
