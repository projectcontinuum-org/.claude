# Workflow canvas and nodes follow the Theia theme — Feature report
Date: 2026-11-29 · Status: READY WITH OPEN ITEMS

## Overview
The workflow editor, the run viewer, node cards, loop boxes, edges, zoom controls, the node explorer, the runs list and the
node, schedule and output dialogs now take their colours from the active Theia colour theme. Before, only the canvas
background followed the theme; accents stayed at fixed MUI blue and lilac (`#90caf9` / `#ce93d8`). Switching the theme
(F1 → *Preferences: Color Theme*) recolours every open editor, viewer and panel at once, with no reload. Tokens a theme does
not define fall back safely. Text and icons drawn in an accent colour use a lighter or darker shade of the same hue
(≥ 4.5:1), and run states stay distinguishable. Node shape and layout are unchanged. The change is frontend only: no API,
backend or dependency change.

**User story:** As a workflow author I want the React Flow canvas and its nodes (workflow editor and run viewer) to use the
same theme as the main Theia IDE, so the workbench looks like one coherent application.

## How to use it
1. Open a `.cwf` workflow (Explorer → file) or a run in the viewer.
2. **F1 → Preferences: Color Theme** → pick Continuum Dark/Light, Light/Dark (Theia), High Contrast or High Contrast Light.
3. Canvas, nodes, handles, edges, loop boxes, controls and dialogs recolour immediately.
4. Nothing is visible until the workbench image is rebuilt and the `:3002` container recreated (see user actions).

## What changed
| Repo | Area | Change | Key files |
|---|---|---|---|
| continuum-workbench (`CONTNM-180`, uncommitted) | Theme mapping (pure, `src/common`) | Theia token → MUI role chains, per-mode fallbacks, guards (text ≥ 4.5:1, visible border, distinct status colours); colour parsing/contrast; readable accent shades; loop tint + stacked-surface contrast model | `TheiaPaletteMapping.ts`, `ThemeColor.ts`, `ReadableAccent.ts`, `LoopTint.ts`, `LoopStackSurfaces.ts` (+ 5 specs) |
| continuum-workbench | Theme bridge (`src/browser/theme`) | `ContinuumThemeService` rebuilds the MUI theme from the registry in a coalesced microtask; theme built from a fixed base, never from the previous theme; palette published under both CssVars schemes; shared component overrides use readable shades | `ContinuumThemeService.ts`, `MuiThemeFactory.ts`, `ContinuumComponentOverrides.ts`, `CssVarsThemeOptions.ts`, `PaletteAugmentation.ts`, `store/MUIThemeStore.ts` |
| continuum-workbench | Widgets | Runtime `theme.palette.*` mutation and `colorRegistry` injection removed; five widgets use `toCssVarsThemeOptions` | `WorkflowEditorWidget(+Factory)`, `WorkflowViewerWidget(+Factory)`, `NodeExplorerWidget`, `NodeDragOverlay`, `WorkflowRunsWidget` |
| continuum-workbench | Canvas CSS / nodes | Edge, node and loop CSS read `--mui-palette-*` only; loop depth tints via `useLoopTint`; readable shades for loop caption/icon/`#id` chip | `BaseEdge.css`, `BaseNode.css`, `LoopNode.css`, `BaseNode.tsx`, `LoopNode.tsx`, `useLoopTint.ts` |
| continuum-workbench | Dialogs | 19 hard-coded `#1e1e1e` fallbacks removed; CEL invalid border uses `error.main`; dead `theme.ts` deleted | `NodeDialog.tsx`, `CelConditionEditor.tsx`, `ScheduleWorkflowDialog.tsx`, `NodeOutputViewer.tsx`, `JsonViewerDialog.tsx`, `SvgViewerDialog.tsx`, … |
| continuum-workbench | Docs (DOX) | Highlights entry in `RELEASE_NOTES_v0.0.16.md` (no `release/0.0.16` tag), README row, AGENTS.md "Theming" | `release_notes/…v0.0.16.md`, `README.md`, `AGENTS.md` |
| continuum-system-tests (`CONTNM-180`, uncommitted) | Browser suite | New `suites/ui/canvas-theia-theme.mjs` (558 checks, six themes, `ONLY=themefollow\|scheme\|dialogs\|cel\|runs\|deep`); AGENTS/README list it | `suites/ui/canvas-theia-theme.mjs`, `AGENTS.md`, `README.md` |
| continuum-docs (`platform/0.0.23`, uncommitted) | Docs | Two new pages + one "Next" link | see Documentation |

Diff reality check: workbench 28 tracked files (+162/−221) incl. 1 deletion, plus 15 new files under `src/`; system-tests 2 tracked + 1 new;
docs 1 tracked + 2 new. No `package.json`/`yarn.lock` change.

### API changes
None (no endpoint, operationId, spec or generated-client change).

### Documentation
continuum-docs, target **0.0.23** (unreleased → `docs/` "next" only; no snapshot, no `versioned_docs/`). `npm run build` PASS.
- `docs/getting-started/workbench-themes.md` (new) — user page: what follows the theme, how to switch, side effects.
- `docs/architecture/workbench-theming.md` (new) — contributor page: data flow, token chains, readable-accent rule, loop contrast model, limits.
- `docs/getting-started/local-setup.md` — one "Next" link.

### Breaking changes / upgrade notes
No API break. Visual changes users will notice: the Theia accent replaces MUI blue/lilac everywhere in the workbench; in Continuum Dark a
selected node differs from an unselected one by a glow only (same purple border); loop caption/icon/`#id` chip is a paler shade
(near-white in Continuum Dark and High Contrast, dark grey in light themes); light-theme node borders are darkened to ≥ 3:1.

## Acceptance criteria
Browser evidence: round 3, **558/558 checks pass** (round 1: 345/351, round 2: 429/438; both failures fixed). Screenshots:
`.claude/.screenshots/canvas-theia-theme/round-3/`.

| AC | Criterion | Status | Evidence |
|---|---|---|---|
| AC-1 | Mapper returns first resolvable token per role | VERIFIED | `TheiaPaletteMapping.spec.ts` (per role and chain position) |
| AC-2 | Fallbacks for empty/garbage lookups, dark and light | VERIFIED | `TheiaPaletteMapping.spec.ts` |
| AC-3 | Colour formats accepted/rejected | VERIFIED | `ThemeColor.spec.ts` |
| AC-4 | Text/border/status guards | VERIFIED | `TheiaPaletteMapping.spec.ts`, `ReadableAccent*.spec.ts` (thresholds pinned as literals) |
| AC-5 | Mapper purity, mode from theme type | VERIFIED | `TheiaPaletteMapping.spec.ts` |
| AC-6 | Continuum Dark: accent = `focusBorder`, canvas = `editor.background`, no MUI defaults | VERIFIED | browser 17/17 |
| AC-7 | Live switching recolours canvas/nodes/edges/controls/loops | VERIFIED | browser 126/126, 7 switches, no reload |
| AC-8 | Canvas = `editor.background` in editor and viewer | VERIFIED | browser 10/10 (note: the `editor` ≠ `panel` case uses an in-page theme variant, since no shipped theme differs) |
| AC-9 | Six run states + edge states distinguishable | VERIFIED | browser 26/26, real runs (cancelled state produced via a direct api-server call, see open items) |
| AC-10 | Loop colours follow theme, 3 depths distinct | VERIFIED | browser 196/196 incl. a 4-level fixture; label ≥ 4.99:1, member chip ≥ 5.55:1 at depth 0–3 in all six themes |
| AC-11 | High-contrast legibility | VERIFIED | browser 6/6 (HC text 21.0:1, HC Light 14.55:1) |
| AC-12 | Dialogs/panels take Theia colours, readable, IDE chrome unchanged | VERIFIED | browser 134/134; accent text 6.10–8.18:1; `text.secondary` ≥ 4.82:1 (round 1 failed at 1.81:1, fixed) |
| AC-13 | CEL invalid border = `error-main` | VERIFIED | browser 6/6 |
| AC-14 | No MUI warning/uncaught error over theme switches | VERIFIED | browser 6/6 (only pre-existing Theia "view container is disposed") |
| AC-15 | Node shape unchanged, no minimap/grid | VERIFIED | browser 9/9 |
| AC-16 | One palette source, no widget mutation | VERIFIED (review) | frontend review round 1: MET |
| AC-17 | CSS reads `--mui-palette-*` only, no hex fallbacks | VERIFIED (review) | review grep results, round 1: MET |
| AC-18 | Independent of OS `prefers-color-scheme` | VERIFIED | browser 18/18, OS dark/light × Theia light/dark, switched and fresh load |
| AC-19 | tsc + all specs pass | VERIFIED | see Quality (official `yarn … test` script only fails on a stale file) |
| AC-20 | Release note, README, AGENTS, no factory IDs | VERIFIED (review) | review round 1: MET; no-ID grep repeated in rounds 2–3 |

**Counts: 20 VERIFIED, 0 PARTIALLY VERIFIED, 0 NOT VERIFIED.**

## Quality
- **tsc:** `tsc --noEmit` PASS. **Unit tests:** 321 specs pass from a fresh output dir (`tsc -p tsconfig.test.json --outDir .test-fresh`). The official
  `yarn workspace … test` fails only on the stale, git-ignored `.test-out/common/script-editor/KotlinScriptContext.spec.js` (environment, not this change).
  Reviewer independently re-ran a 131-spec subset (pass) and mutation-checked the new specs.
- **Build:** `yarn build:workbench` PASS (bundle contains the new modules).
- **Browser tests:** Puppeteer suite against a **separate build** (`theia start` on `:3005`) via streaming proxy `:3013`, with live platform + workers.
  The `:3002` container was not touched, so the `:3002` image itself has not been exercised.
- **System tests (k6):** not applicable (no backend change).
- **Reviews:** backend — not run (no backend tasks); frontend — **APPROVED** in rounds 1, 2 and 3 (no BLOCKER/MAJOR).
- **Fix rounds used:** 2 of 3 (round 1 → accent text contrast; round 2 → nested-loop label contrast).
- **Docs:** `npm run build` PASS.

### Decisions made by the user
- All requirement decisions took the recommended option: real Theia colours; all panels and dialogs; status/loop colours from the theme with fallback; node shape unchanged; no minimap/grid.
- Selected node in Continuum Dark (same purple border, glow only): **accepted as is**.
- Accent used as text: **keep the Theia accent for borders/fills, use a readable shade for text and icons**.
- Loop label hue loss in High Contrast / Continuum Dark (near-white caption to hold 4.5:1 on four stacked loops): **accepted as a design trade-off**.

## Open items
No BLOCKER/MAJOR. Review findings not RESOLVED:

| ID | Sev | Item |
|---|---|---|
| FR-1 | MINOR | Every `ColorRegistry.onDidChange` rebuilds the MUI theme even when the palette is unchanged (all nodes re-render) |
| FR-2 | MINOR | Cold-start read may precede the Monaco theme switch; works today by accident (not observed failing in browser) |
| FR-3 | MINOR | Microtask coalescing has no spec; subscriptions never disposed (app-lifetime singleton) |
| FR-4 | MINOR | `experimental_extendTheme(toCssVarsThemeOptions(theme))` duplicated in five widgets, no `useMemo`; a shared hook is proposed |
| FR-5 | MINOR | `updateMUITheme` takes a redundant `themeService` parameter |
| FR-6 | MINOR | Remaining spec gaps (light-mode guards, HSL forms, status priority beyond error/info) |
| FR-14 | MINOR | Spec fixtures lack Monaco default tokens; in the browser Continuum Light border is `#5f6a79`, fixtures resolve `#8b8b8b` (both pass 3:1) |
| FR-16 | MINOR | Status colours (warning/error/success/info) drawn as text are not contrast-guarded (e.g. warning 2.86:1 on a light fixture); needs a user decision |
| FR-20 | MINOR | Member tint uses unclamped nesting depth; at depth ≥ 4 member tint differs from its loop box and contrast is unmodelled |
| FR-21 | MINOR | Member tint 10 % / badge 18 % constants mirror `BaseNode.css` but nothing enforces it |
| FR-10..13, 18, 19, 22, 23 | NIT | `useMemo` in `useLoopTint`; `divider` uses grey default vs purple panels; MUI component vars derive from the scheme key (Alert in dark, unconfirmed); `LoopNode.tsx` 326 lines; repeated `readable ?? main`; `ThemeColor.ts` size; import via `LoopPresentation` re-export; surfaces built for paper base too |

Tester observations / not-failures:
- FE-3 (pre-existing): dead CSS selector `.workflow-editor .react-flow` in `WorkflowEditor.css` / `WorkflowViewer.css`; canvas colour actually comes from the Theia dock widget (`editor.background`).
- Loop header gear/collapse icons use MUI's own colour, not `secondary.readable` (≥ 3:1, clears the non-text bar).
- Viewer **Cancel** returns `406 Not Acceptable` through the `:3013` proxy; direct api-server call returns 204. Unrelated to this feature, not investigated.
- Loop depth > 3 repeats the level-3 tint; contrast there is not bounded (stated in the contributor docs page).
- SCOPE (docs placement): user page sits under *Getting Started* because no workbench/usage section exists; confirm or move.

## User actions before merge
1. **Rebuild the workbench image and recreate the `:3002` container** from `continuum-workbench` so the change is visible there (not done).
2. Remove the stale git-ignored `continuum-workbench/workflow-editor-extension/.test-out/common/script-editor/` so `yarn workspace … test` is green.
3. Stop the test processes: `theia start` on `:3005` (PID 464331) and the proxy on `:3013` (PID 122997, `node suites/ui/proxy.mjs`).
4. **Nothing is committed**: commit/PR per repo — `continuum-workbench` (CONTNM-180), `continuum-system-tests` (CONTNM-180), `continuum-docs` (`platform/0.0.23`). No `yarn.lock`, OpenAPI lint or client regeneration is needed.
5. Confirm the docs page placement (Getting Started vs a dedicated Workbench section). At release time maintainers snapshot with `docs:version 0.0.23`.
6. Note: the test runs left the persisted Theia theme on **Continuum Dark** (the workbench stores the chosen theme in its backend); the suite does this by design.
7. Optional: decide on FR-16 (guard status colours used as text) and the loop header gear/collapse icon colour.

## Discrepancies
- `state.md` is stale: it still shows phase 4 / round 1 with FE-1..6 "pending"; the artifacts show all tasks DONE after three developer rounds.
- `04-frontend-dev.md` round 1 counts "27 tracked files / 9 new"; the final diff is 28 tracked / 15 new (later rounds added files). All files listed in 04 appear in the diff and vice versa.
- `continuum-system-tests/AGENTS.md` and `README.md` list `ONLY=themefollow|scheme|dialogs|cel|runs` but the suite also has `ONLY=deep` (added in round 3).
- Knowledge page `workbench.md` Theming heading still says "browser behaviour NOT VERIFIED until the workbench image is rebuilt", although browser tests have since passed.
- No 03/05/07 artifacts: expected (no backend tasks).
- Test-count note: the AC rows in round 3 sum to 554 of the 558 total checks (the 4 missing checks are not itemised in the artifact; the total of 558 passing is as stated by the tester).

## Knowledge updates
1. **`workbench.md` → Theming**: update the heading — browser behaviour is now verified (558/558 on a `:3005` source build); only the `:3002` image is not rebuilt. Evidence: `06-frontend-browser-tests.md` round 3.
2. **`workbench.md` → Pitfalls**: `BaseNode` passes the unclamped member `nestingDepth` to `useLoopTint` while `LoopNode` clamps to level 3 (review FR-20). Evidence: `BaseNode.tsx:62`, `LoopNode.tsx:91`, `common/LoopTint.ts`.
3. **`workbench.md` → Pitfalls**: `LOOP_MEMBER_FILL_AMOUNT` (0.1) / `LOOP_MEMBER_BADGE_AMOUNT` (0.18) mirror `BaseNode.css` but are not enforced (FR-21). Evidence: `common/LoopStackSurfaces.ts`, `BaseNode.css`.
4. **`workbench.md` → Pitfalls**: status colours used as text are not contrast-guarded (FR-16); loop header gear/collapse icons keep MUI's colour; spec fixtures lack Monaco default tokens, so the light border differs between spec (`#8b8b8b`) and browser (`#5f6a79`) (FR-14). Evidence: `08-frontend-review.md` rounds 2–3, `06-frontend-browser-tests.md` round 2.
5. **`dev-environment.md`**: `canvas-theia-theme.mjs` supports `ONLY=deep` (four nested loops) and, like all suites in this area, changes the persisted Theia theme (ends on Continuum Dark); viewer Cancel through the `:3013` proxy returns 406. Evidence: `suites/ui/canvas-theia-theme.mjs:649-671`, `06-frontend-browser-tests.md`.
