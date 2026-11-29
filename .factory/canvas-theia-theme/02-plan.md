# Plan: Workflow canvas and nodes follow the Theia IDE theme

Task ID `canvas-theia-theme`. Source: `01-requirements.md` Round 2 (D-1..D-5, READY FOR PLANNING).
Repo: `continuum-workbench` only, module `workflow-editor-extension`. Paths below are relative to
`continuum-workbench/workflow-editor-extension/src/` unless they start with `continuum-workbench/`.

DOX read: `continuum-workbench/AGENTS.md` (release notes, README, Loop canvas section, specs live in `src/common`).
No nested `AGENTS.md` exists on the touched paths.

## Findings that shape the plan (verified in the code)

1. `experimental_extendTheme(theme)` is called in every widget (`WorkflowEditorWidget.tsx:~671`, `WorkflowViewerWidget.tsx:~188`,
   node explorer, runs, drag overlay) with the finished MUI theme as *options* and no `colorSchemes`. In MUI 5.18
   (`@mui/material/styles/experimental_extendTheme.js` l.62-74) `options.palette` becomes the **light** scheme palette and the
   **dark** scheme is rebuilt from MUI defaults. `--mui-palette-*` on `:root` is therefore only correct while the active
   CssVars scheme is the one carrying our palette. Today it works because the CssVars default mode is `light`
   (the Continuum Dark palette is sitting in the "light" slot). FE-3 must make this robust, not rely on it.
2. `ContinuumThemeService.updateMUITheme` runs on `ThemeService.onDidColorThemeChange`. It reads `ColorRegistry.getCurrentColor`.
   Whether the registry already holds the *new* theme's colours when that event fires is NOT VERIFIED; FE-2 verifies it in the
   browser and, if stale, also subscribes to `ColorRegistry.onDidChange`.
3. `createTheme({...state.theme, palette})` in the bridge feeds the previous *finished* theme back in as options. FE-2 builds the
   theme from a fixed base (the store's component overrides) so no stale palette value survives a switch.
4. `<CssBaseline />` is rendered in the editor and viewer widgets and paints `body` with `background.default`. If
   `background.default` becomes `editor.background`, check that the IDE chrome does not change (FE-3, AC-13).
5. `common/` specs run via `tsconfig.test.json` (`src/common` only, node:test). All new logic goes there; no MUI/Theia imports.
6. Release-note target: root `package.json` version is `0.0.16`; `release_notes/RELEASE_NOTES_v0.0.16.md` exists; `git tag`
   shows 14 tags, all `release/v0.0.x-alpha` style, none for 0.0.16 (re-check `git tag | grep 0.0.16` before writing).

## Palette mapping (proposed, FE-1 confirms every token id against the installed Theia 1.74.1 at runtime)

Each role = first token in the chain that resolves to a usable colour, else the fallback (MUI default for the current `mode`).
A colour is usable when it parses as `#rgb/#rrggbb/#rrggbbaa/rgb()/rgba()/hsl()/hsla()` and is not fully transparent.

| MUI role | Theia token chain | Fallback (dark / light) |
|---|---|---|
| `primary.main` | `focusBorder` → `button.background` | `#90caf9` / `#1976d2` |
| `secondary.main` (node border, controls border) | `button.secondaryBackground` → `editorWidget.border` → `panel.border` | `#ce93d8` / `#9c27b0` |
| `error.main` | `editorError.foreground` → `errorForeground` | `#f44336` / `#d32f2f` |
| `warning.main` | `editorWarning.foreground` | `#ffa726` / `#ed6c02` |
| `info.main` | `editorInfo.foreground` | `#29b6f6` / `#0288d1` |
| `success.main` | `testing.iconPassed` → `charts.green` → `editorGutter.addedBackground` | `#66bb6a` / `#2e7d32` |
| `text.primary` | `editor.foreground` → `foreground` | `#fff` / `rgba(0,0,0,.87)` |
| `text.secondary` | `descriptionForeground` | `rgba(255,255,255,.7)` / `rgba(0,0,0,.6)` |
| `text.disabled` | `disabledForeground` | `rgba(255,255,255,.5)` / `rgba(0,0,0,.38)` |
| `divider` | `editorWidget.border` → `panel.border` → `contrastBorder` | `rgba(255,255,255,.12)` / `rgba(0,0,0,.12)` |
| `action.hover` | `list.hoverBackground` | `rgba(255,255,255,.08)` / `rgba(0,0,0,.04)` |
| `background.default` | `editor.background` → `panel.background` | `#121212` / `#fff` |
| `background.paper` | `panel.background` → `editorWidget.background` | `#121212` / `#fff` |

Guards (pure, unit-tested): (a) `text.primary` must reach 4.5:1 against `background.default`, else it falls back;
(b) `secondary.main` must differ visibly from `background.default` (contrast ≥ 1.5:1), else it falls back;
(c) `success`/`info`/`error`/`warning` that resolve to the same colour as another status role fall back individually so run
states stay distinguishable (D-3). Final chains and thresholds may be tuned by the developer from the browser check, as long as
the specs are updated with them.

## Acceptance criteria

| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | `mapTheiaPalette` returns, for every role in the table above, the first resolvable token of its chain (lookup returns different values per token; the chain order is asserted) | [unit] |
| AC-2 | With an empty lookup, or a lookup returning `undefined`, `""`, `transparent`, `var(--x)` or garbage, every role gets its documented fallback for the given mode (`dark`, `light`) and no role is `undefined` | [unit] |
| AC-3 | `normalizeThemeColor` accepts `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()/rgba()/hsl()/hsla()`, rejects fully transparent and unparsable values, so MUI `createTheme` never throws on a Theia colour | [unit] |
| AC-4 | Contrast guards: text below 4.5:1 on the background falls back; a border equal to the background falls back; two status roles with an identical colour do not both keep it | [unit] |
| AC-5 | The mapping is pure: same input gives a deep-equal output, the lookup object is not mutated, and mode comes from the Theia theme type (`dark`/`hc` → dark, `light`/`hcLight` → light) | [unit] |
| AC-6 | Continuum Dark, editor open: computed `--mui-palette-primary-main` equals `--theia-focusBorder`; the selected node's border colour equals it; the canvas background equals `--theia-editor-background`; no canvas or node element computes `#90caf9` or `#ce93d8` | [browser] |
| AC-7 | With a workflow open, switching Continuum Dark → Continuum Light → Continuum Dark recolours canvas, node card, node border, handles, edges, zoom controls and a loop container with no reload; each sampled element's computed colour matches the expected Theia variable after every switch (nothing keeps the old colour) | [browser] |
| AC-8 | With the editor and the run viewer already open, switching to a built-in Theia theme whose `editor.background` differs from its `panel.background` makes the canvas background equal `editor.background` in both | [browser] |
| AC-9 | In a run viewer with scheduled, busy, success, failed, skipped and cancelled nodes (dark and light), the six states differ in colour **and** in border style or icon; the delivered and broken edges differ from a plain edge | [browser] |
| AC-10 | A loop with three nesting levels and member nodes: container fill, border, header, loop badge and resize handles follow the active theme in dark and light, and the three depth levels have different computed backgrounds | [browser] |
| AC-11 | In a high-contrast theme (`hc` and, if selectable, `hcLight`), node text reaches 4.5:1 against its card background, and node border and handles are not transparent and reach 3:1 against the canvas | [browser] |
| AC-12 | Node settings dialog, node output viewer, schedule dialog, node explorer and workflow runs list open in Continuum Dark and Light and a built-in theme, take the Theia colours (computed accent equals the Theia accent), stay readable, and the IDE chrome (body, side bar, menus) did not change colour because of the canvas widget | [browser] |
| AC-13 | The loop-condition CEL editor shows its invalid-condition border in the palette error colour (computed colour equals `--mui-palette-error-main`, not `#c62828`) | [browser] |
| AC-14 | No MUI palette warning or uncaught error appears in the browser console while loading the workbench and switching themes five times | [browser] |
| AC-15 | Node shape is unchanged: 10 px radius, 2 px border, translucent blurred card, same sizes; no MiniMap and no Background grid exist in editor or viewer | [browser] |
| AC-16 | `ContinuumThemeService` publishes one palette computed from Theia; neither canvas widget assigns `theme.palette.*` any more; the HOCs read the theme only from the store | [review] |
| AC-17 | Edges, handles, loop pieces and controls read colours from `--mui-palette-*` only (no `--theia-*` in `BaseEdge.css`/`BaseNode.css`/`LoopNode.css`/`WorkflowEditor.css`/`WorkflowViewer.css`); no hard-coded hex colour remains in `CelConditionEditor.tsx`, the six `#1e1e1e` fallbacks, `MUIThemeStore.ts`; `theme.ts` removed or justified | [review] (grep result recorded) |
| AC-18 | The CSS-variable publisher stays correct in both Theia light and dark themes independent of the OS colour scheme: `--mui-palette-*` on `:root` equals the mapped palette after a switch, also when the browser is emulated as `prefers-color-scheme: dark` while a light Theia theme is active (and vice versa) | [browser] |
| AC-19 | `yarn workspace @continuum/workflow-editor-extension test` and `tsc --noEmit` pass, all existing specs still pass | [unit] |
| AC-20 | Release note under "Highlights" in `RELEASE_NOTES_v0.0.16.md` (no `release/0.0.16` tag), root `README.md` and `AGENTS.md` (Theming) updated, no factory IDs in code, comments, specs, notes or docs | [review] |

## Backend tasks

None — frontend only. The requirements confirm no API, OpenAPI, generated client, data model, `@continuum/core` or
platform change. The orchestrator skips the backend developer and the backend system tester (no k6 coverage applies).

## Frontend tasks

### FE-1 Pure Theia → MUI palette mapping (+ specs)
- Repo/module: `continuum-workbench` / `workflow-editor-extension`
- Files (create):
  - `common/ThemeColor.ts` — `normalizeThemeColor(value)`: validates/normalises a CSS colour string, returns `undefined` for
    unusable ones; `contrastRatio(a, b)` helper. Single responsibility: colour parsing and maths.
  - `common/TheiaPaletteMapping.ts` — `ThemeColorLookup = (tokenId: string) => string | undefined`, the role table
    (`ROLE_TOKEN_CHAINS`, `ROLE_FALLBACKS` per mode as plain data), `mapTheiaPalette(lookup, mode): MappedPalette`
    (a plain object shaped like MUI `PaletteOptions`, no MUI import), and the guards. One small function per guard.
  - `common/ThemeColor.spec.ts`, `common/TheiaPaletteMapping.spec.ts`.
- Change: implement the table and guards above as pure functions. Adding a role later = a new table row, not a new branch
  (open/closed). Keep functions < 40 lines.
- Unit tests: chain order per role (AC-1), fallbacks for `undefined`/empty/transparent/`var()`/garbage in both modes (AC-2),
  all accepted/rejected colour formats (AC-3), the three guards (AC-4), purity and mode derivation (AC-5). Mode derivation
  lives in a pure `muiModeForThemeType(type)` here, moved out of `ContinuumThemeService`.
- Docs: none yet (FE-6).
- Depends on: —. **Can start now.**
- Covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-19

### FE-2 Wire the bridge to the full palette
- Repo/module: same
- Files (create): `theme/MuiThemeFactory.ts` — `createMuiTheme(palette, baseOptions)`: builds the MUI `Theme` from a fixed base
  (the store's component overrides) plus the mapped palette; no spreading of a previous finished theme. Thin, no logic.
  (modify): `theme/ContinuumThemeService.ts` — `updateMUITheme` becomes: derive mode (FE-1), build a `ThemeColorLookup` from
  `this.colorRegistry.getCurrentColor`, call `mapTheiaPalette`, call the factory, set the store. Remove the local
  `toMUIMode` (keep `toMonacoThemeName`). Thin delegation only.
- Change: also verify in the browser (see AC-7/AC-8) that the registry holds the *new* colours when
  `onDidColorThemeChange` fires. If it does not, additionally call `updateMUITheme` from `colorRegistry.onDidChange`
  (debounced to one store write per change) and record this in the dev report.
- Unit tests: none beyond FE-1 (browser glue); the developer records the browser evidence that `--mui-palette-primary-main`
  changes after a switch.
- Docs: none yet (FE-6).
- Depends on: FE-1.
- Covers: AC-6, AC-7, AC-8, AC-14, AC-16

### FE-3 Stop mutating the theme in the widgets; make the CSS variables robust
- Repo/module: same
- Files (modify): `widgets/workflow-editor/WorkflowEditorWidget.tsx` (HOC effect at ~l.676-681; `colorRegistry` prop and
  field), `widgets/workflow-editor/WorkflowEditorWidgetFactory.ts`, `widgets/workflow-viewer/WorkflowViewerWidget.tsx`
  (~l.191-196), `widgets/workflow-viewer/WorkflowViewerWidgetFactory.ts`.
  (create, only if needed per below): `theme/CssVarsThemeOptions.ts` — `toCssVarsThemeOptions(theme)` puts the bridged palette
  under both `colorSchemes.light.palette` and `colorSchemes.dark.palette` so `--mui-palette-*` is correct in whichever
  scheme the CssVars provider selects.
- Change:
  1. Delete the `theme.palette.background.default = colorRegistry.getCurrentColor("editor.background")` assignments, the
     now-unused `colorRegistry` props/constructor params and the factory wiring. `useEffect` keeps only `setReactflow`.
     `background.default` now comes from the bridge (`editor.background`), `background.paper` stays `panel.background`.
  2. Check the CssVars scheme behaviour in the running workbench (Finding 1). Use `toCssVarsThemeOptions` in the editor
     and viewer widgets (and in the three other widgets that call `experimental_extendTheme(theme)`, as a one-line swap) if
     `:root` variables go wrong with an emulated `prefers-color-scheme` or after a switch. If they are already correct for
     every case in AC-18, leave the widgets as they are and record the evidence.
  3. Check that `CssBaseline` painting `body` with the new `background.default` does not change the IDE chrome.
- Unit tests: none (glue). Browser evidence required in the dev report.
- Docs: none yet (FE-6).
- Depends on: FE-2.
- Covers: AC-8, AC-12, AC-16, AC-18

### FE-4 One colour source for edges, handles, loop pieces and controls
- Repo/module: same
- Files (modify): `components/node/BaseEdge.css` (replace the three `--theia-focusBorder` / `--theia-errorForeground`
  usages with `--mui-palette-primary-main` / `--mui-palette-error-main`), `components/node/BaseNode.css` (drop hard-coded
  fallbacks `#1e1e1e`, `#90caf9`, `#777`; keep structure, radius, blur, border width), `components/node/LoopNode.css`
  (resize-handle shadow `rgba(0,0,0,.45)` → derived from `--mui-palette-common-black`), `components/node/LoopNode.tsx` only if
  the depth tint array needs tuning (see Change), `components/workflow-editor/WorkflowEditor.css` and
  `components/workflow-viewer/WorkflowViewer.css` (same edits in both copies; do not dedupe them, that is out of scope).
- Change: colours only (D-4). If the browser check shows two loop depth tints collapse to the same colour in a theme, adjust the
  per-depth palette-role list in `LoopNode.tsx:~160` or add opacity steps through the existing `LoopPresentation` values
  (a colour/opacity change, never a restyle). Dialog and side-panel styling stays as is.
- Unit tests: none for CSS. If the tint selection is changed, extract it as a pure function in `common/LoopPresentation.ts`
  with a spec in `LoopPresentation.spec.ts`.
- Docs: none yet (FE-6).
- Depends on: — (the edits are independent); the visual check needs FE-2. **Can start now.**
- Covers: AC-6, AC-7, AC-9, AC-10, AC-11, AC-15, AC-17

### FE-5 Replace hard-coded colours in the dialogs and store
- Repo/module: same
- Files (modify):
  - `components/node-dialog/loop-condition/CelConditionEditor.tsx:28` — error border via `sx` palette lookup
    (`error.main`); tidy the odd template literal.
  - `#1e1e1e` last-resort fallbacks: `components/node-dialog/NodeDialog.tsx` (4×), `components/node-dialog/loop-condition/QueryConditionRenderer.tsx` (1×),
    `components/schedule-workflow-dialog/ScheduleWorkflowDialog.tsx` (4×), `components/node-output-viewer/NodeOutputViewer.tsx` (4×),
    `components/node-output-viewer/table-output-view/SvgViewerDialog.tsx` (3×), `JsonViewerDialog.tsx` (3×). Replace
    `theme.palette.background.paper || theme.palette.background.default || '#1e1e1e'` with `theme.palette.background.paper`
    (the bridge always defines it).
  - `store/MUIThemeStore.ts` — `MuiAlert` info override `#60a5fa` replaced by a palette-based value (`theme.palette.info.main`
    through the style-override callback). Keep the `MuiCard` override.
  - `theme.ts` — `grep` for importers; if none, delete the file (dead code with a hard-coded colour); if one exists, keep it and
    report it. Do not touch `ContinuumDarkTheme.ts`/`ContinuumLightTheme.ts` or `style/continuum-overrides.css` (out of scope).
- Change: one-line replacements; no behaviour changes. Leave `BaseNodeIcon.tsx` (static artwork) alone.
- Unit tests: none (no logic). `tsc --noEmit` must pass.
- Docs: none yet (FE-6).
- Depends on: —. **Can start now.** (Verified visually after FE-2.)
- Covers: AC-12, AC-13, AC-17

### FE-6 Release note, README, AGENTS, knowledge
- Repo/module: `continuum-workbench` root docs
- Files (modify): `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md` (confirm no `release/0.0.16` tag first; if one
  exists, stop and report to the orchestrator), `continuum-workbench/README.md` (workspace/structure text for theming if
  relevant; otherwise state "no README section affected" in the report), `continuum-workbench/AGENTS.md`
  (a short Theming rule: the palette is mapped from Theia colour tokens in one place, specs live in `src/common`, CSS reads
  `--mui-palette-*` only, never assign to `theme.palette` at runtime).
- Change: "Highlights" line — canvas, nodes, side panels and dialogs now take their colours from the active Theia theme;
  accent colours change from MUI blue/lilac to the Theia accent; live theme switching. State the actual behaviour and reason,
  no factory IDs. Correct any existing release-note line that this makes untrue.
- Unit tests: —
- Docs: this task is the docs. `.claude/knowledge/workbench.md` "Theming" section: update to the new bridge once FE-2/FE-3 are DONE
  (graph.json node if a module is added).
- Depends on: FE-1, FE-2, FE-3, FE-4, FE-5.
- Covers: AC-20

## Dependency graph

```
FE-1 → FE-2 → FE-3 ─┐
FE-4 (edit now; verify after FE-2) ───┼→ FE-6
FE-5 (edit now; verify after FE-2) ───┘
```
No backend task. No cycles. Can start immediately: FE-1, FE-4, FE-5 (independent files). FE-2 after FE-1, FE-3 after FE-2.

## Test plan

| AC | Verifier | Where |
|---|---|---|
| AC-1..AC-5 | frontend-developer (unit) | `common/ThemeColor.spec.ts`, `common/TheiaPaletteMapping.spec.ts` |
| AC-19 | frontend-developer, frontend-tester | `yarn workspace @continuum/workflow-editor-extension test`, `npx tsc --noEmit` (via `bash -ic`) |
| AC-6, AC-7, AC-8 | frontend-tester | puppeteer scenario "theme-follow" against :3002: open a `.cwf`, read computed styles + `--theia-*` / `--mui-palette-*` vars, switch themes (command palette "Preferences: Color Theme" or the `workbench.colorTheme` preference), compare, screenshot before/after into `.claude/.screenshots/canvas-theia-theme/round-<n>/` |
| AC-9 | frontend-tester | run viewer scenario: start a run from the live stack (api-server :8080 is up); states beyond SCHEDULED/BUSY need a worker — see "Not verifiable locally" |
| AC-10 | frontend-tester | workflow with 3 nested loops + members, dark and light |
| AC-11 | frontend-tester | high-contrast theme, computed contrast ratios from the DOM |
| AC-12, AC-13 | frontend-tester | open dialogs/panels in three themes; CEL editor with an invalid condition |
| AC-14 | frontend-tester | collect `console` messages during five theme switches |
| AC-15 | frontend-tester | computed `border-radius`/`border-width`/`backdrop-filter`; query for `.react-flow__minimap`, `.react-flow__background` (absent) |
| AC-18 | frontend-tester | `page.emulateMediaFeatures` `prefers-color-scheme` both ways with light and dark Theia themes |
| AC-16, AC-17, AC-20 | frontend-expert | review checklist: no `theme.palette.` assignments, grep for hex colours and `--theia-` in the five CSS files, DOX/release-note/README, no factory IDs, size/SOLID (no unit > ~40 lines) |

Backend-system-tester: no scenario. Backend-expert: not needed.

## Not verifiable locally

- **Workbench bundle must be rebuilt to see any change in a browser** (`yarn build` in `continuum-workbench`, then restart on :3002).
  `node_modules` is present and the registry reachable, so this is allowed, but it is slow. Browser ACs are not verified until the
  bundle is rebuilt; the tester must say which build they ran against.
- **Node/Yarn are only available through `bash -ic`** (profile says MISSING in a plain shell). Treat as present, per policy.
- **Theme list**: which Theia built-in and high-contrast themes are selectable in this build is NOT VERIFIED. If no `hcLight` is
  listed, AC-11 covers `hc` only; report it.
- **Run states for AC-9**: SUCCESS/FAILED/SKIPPED/CANCELLED/BUSY need a worker (a `continuum-feature-base` worker). If none is
  running, the tester reports those states `NOT VERIFIED` rather than inventing a snapshot, or asks the orchestrator for the stack.
- **No system Chromium**: browser checks use puppeteer's bundled Chromium from `.factory/tools`. No headed run. No Playwright.
- No `package.json` or `yarn.lock` change is planned. If the developer finds one is needed, they must report it as a user action.

## Changelog

- Round 1: initial plan.
