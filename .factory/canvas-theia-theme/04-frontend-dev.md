# 04 — Frontend development: canvas-theia-theme

Branch `CONTNM-180` (as is, no git writes). Repo `continuum-workbench`, module `workflow-editor-extension` (paths below are
relative to `continuum-workbench/workflow-editor-extension/src/` unless they start with `continuum-workbench/`).

## Round 1

### Tasks

| Task | Status | Notes |
|---|---|---|
| FE-1 Pure Theia → MUI palette mapping | DONE | `common/ThemeColor.ts`, `common/TheiaPaletteMapping.ts` + specs. Chains/guards tuned from real values read off :3002 (see SCOPE/tuning below). |
| FE-2 Wire the bridge | DONE (browser check NOT VERIFIED) | `MuiThemeFactory`, `ContinuumComponentOverrides`, `ContinuumThemeService` rebuilt. The "is the registry up to date when the event fires" question is answered from the Theia source, not the browser: it is **not** guaranteed, so the rebuild is deferred to a microtask. |
| FE-3 Stop mutating the theme, robust CSS variables | DONE (browser check NOT VERIFIED) | Both `theme.palette.background.default = …` assignments, the `colorRegistry` props/params and factory wiring are gone. `toCssVarsThemeOptions` is used in all five widgets that call `experimental_extendTheme`. |
| FE-4 One colour source for edges, handles, loop pieces, controls | DONE (visual check NOT VERIFIED) | Edge/Node/Loop CSS now read `--mui-palette-*` only; loop depth tints made distinct in code. `WorkflowEditor.css` / `WorkflowViewer.css` already used `--mui-palette-*` only — no edit needed. |
| FE-5 Hard-coded colours in dialogs and store | DONE | 19 `#1e1e1e` fallbacks, CEL border, Alert override; `theme.ts` had no importers and is deleted. |
| FE-6 Release note, README, AGENTS, knowledge | DONE | `release/0.0.16` tag does not exist (`git tag | grep -c 0.0.16` → 0). |

### Files changed

Created
- `common/ThemeColor.ts` — `parseThemeColor`, `normalizeThemeColor`, `contrastRatio` (pure).
- `common/TheiaPaletteMapping.ts` — `ROLE_TOKEN_CHAINS`, `ROLE_FALLBACKS`, `PALETTE_ROLES`, `resolveRoleColors`, `mapTheiaPalette(lookup, mode)`, `muiModeForThemeType` (pure, no MUI/Theia imports).
- `common/ThemeColor.spec.ts`, `common/TheiaPaletteMapping.spec.ts`.
- `browser/theme/MuiThemeFactory.ts` — `createMuiTheme(palette, baseOptions)`; never spreads a previous finished theme.
- `browser/theme/ContinuumComponentOverrides.ts` — the shared `MuiAlert`/`MuiCard` overrides moved out of the store; the Alert info override uses `theme.palette.info.main`.
- `browser/theme/CssVarsThemeOptions.ts` — `toCssVarsThemeOptions(theme)`: palette under both `colorSchemes.light` and `.dark`.
- `browser/components/node/useLoopTint.ts` — hook returning the nesting-level tint.

Modified
- `browser/theme/ContinuumThemeService.ts` — `updateMUITheme` = mode → lookup from `ColorRegistry.getCurrentColor` → `mapTheiaPalette` → `createMuiTheme` → store; `scheduleMUIThemeUpdate()` (microtask, coalesced) is triggered by `onDidColorThemeChange` **and** `ColorRegistry.onDidChange`; `toMUIMode` removed (`toMonacoThemeName` kept).
- `browser/store/MUIThemeStore.ts` — initial theme from the factory/fallback dark palette; no hex left.
- `browser/widgets/workflow-editor/WorkflowEditorWidget.tsx`, `WorkflowEditorWidgetFactory.ts`, `workflow-viewer/WorkflowViewerWidget.tsx`, `WorkflowViewerWidgetFactory.ts` — runtime palette mutation, `colorRegistry` props/constructor params/DI removed; `toCssVarsThemeOptions` used.
- `browser/widgets/node-explorer/NodeExplorerWidget.tsx`, `NodeDragOverlay.tsx`, `workflow-runs/WorkflowRunsWidget.tsx` — one-line swap to `experimental_extendTheme(toCssVarsThemeOptions(theme))`.
- `browser/components/node/BaseEdge.css`, `BaseNode.css`, `LoopNode.css` — `--theia-*` colours and hex/`var(x, #hex)` fallbacks removed; resize-handle shadow derived from `--mui-palette-common-black`; member depth tint is `--loop-member-tint` (one rule instead of four depth rules; the `loop-member-depth-N` class names stay in the markup).
- `browser/components/node/BaseNode.tsx`, `LoopNode.tsx` — use `useLoopTint`.
- `common/LoopPresentation.ts` (+ `.spec.ts`) — `loopTintColor(candidates, level)`.
- `browser/components/node-dialog/loop-condition/CelConditionEditor.tsx` (`borderColor: 'error.main'`), `NodeDialog.tsx`, `QueryConditionRenderer.tsx`, `schedule-workflow-dialog/ScheduleWorkflowDialog.tsx`, `node-output-viewer/NodeOutputViewer.tsx`, `table-output-view/SvgViewerDialog.tsx`, `JsonViewerDialog.tsx` — `#1e1e1e` last-resort fallbacks removed.
- Docs: `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md`, `continuum-workbench/README.md`, `continuum-workbench/AGENTS.md`.
- Knowledge: `.claude/knowledge/workbench.md`, `graph.json`, `change-log.md`.

Deleted
- `browser/theme.ts` — dead code (grep: no importer, and `../theme` could even have shadowed the `theme/` directory).

`git -C continuum-workbench diff --stat`: 27 tracked files changed, 173 insertions, 217 deletions, plus 9 new files (8 under `src/`, none outside).

### Tuning decisions (deviations from the proposed table; please confirm)

I read the live `--theia-*` variables from the running :3002 (read-only probe, no theme switch, no state changed). Continuum Dark there:
`focusBorder` = `panel.border` = `#705697`, `button.secondaryBackground` = `#3a3d41` and `editorWidget.border` = `#454545`
(registry **defaults** the theme does not set), `contrastBorder` and `testing.iconPassed` empty, `editor.background` = `panel.background` = `#363c50`,
`foreground` = `#eee7e7`, `editor.foreground` = `#d4d4d4` (also a default). Consequences and changes:

1. `secondary.main` chain is now `contrastBorder → panel.border → editorWidget.border → button.secondaryBackground` (was `button.secondaryBackground` first).
   With the original order Continuum Dark would have resolved to `#3a3d41` (contrast ≈1.0 on `#363c50`), failed the border guard and fallen back to MUI lilac `#ce93d8` — exactly what the feature removes. Now Continuum Dark gets `#705697`; high-contrast themes get their `contrastBorder`.
2. The guards pick the **first chain colour that passes** (text ≥ 4.5:1; border ≥ 1.5:1), then (border only) the accent colour, and only then the MUI default, instead of jumping straight to the default.
3. `text.primary` chain is `foreground → editor.foreground` (was reversed): one palette serves the side panels and dialogs as well as the canvas, and the theme author set `foreground`; `editor.foreground` is a Monaco default in Continuum Dark.
4. Consequence to know: in Continuum Dark `primary` and `secondary` are the same purple, so an unselected node border and the selected one differ only by the glow. A theme-faithful result, but a design call (see user summary).
5. Loop depth tints: with primary = secondary the old `[secondary, primary, info, success]` list painted depths 0 and 1 alike. `loopTintColor` skips repeated colours (depth 0/1/2 → purple/blue/green in Continuum Dark), used for both the loop box and its member nodes.

### Specs added/changed (spec → AC)

| Spec | AC |
|---|---|
| `ThemeColor.spec.ts` — accepted formats (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()/rgba()` comma and space syntax, `hsl()/hsla()`), rejected (undefined, null, empty, `transparent`, fully transparent in every format, `var()`, names, garbage, bad lengths), clamping, contrast maths | AC-3 |
| `TheiaPaletteMapping.spec.ts` — per role and chain position the first usable token wins; only the table's tokens are queried; MUI nesting; fallbacks for undefined/empty/transparent/`var()`/garbage in dark and light; documented fallbacks; never undefined | AC-1, AC-2 |
| same — text, border and distinct-status guards (incl. next-token, accent and static fallbacks); Continuum Dark regression anchored on real values (no `#90caf9`/`#ce93d8`) | AC-4, AC-6 (data) |
| same — `muiModeForThemeType`; purity (deep-equal repeat, inputs and tables unmutated); mode decides the fallback set | AC-5 |
| `LoopPresentation.spec.ts` — `loopTintColor` (repeat skipped, equivalent spellings, wrap-around, invalid levels) | AC-10 (data) |

### Test selectors

No interactive element was added, so no new `data-testid`. Existing hooks the tester can use:
`data-testid="node-settings-button-<nodeId>"`, `data-testid="loop-icon-<nodeId>"`, classes `.react-flow__node`, `.react-flow__node.selected`,
`.react-flow__handle.source|target`, `.react-flow__edge-path`, `.continuum-edge--delivered|--broken`, `.loop-node-body`, `.loop-node-header`,
`.loop-member-badge`, `.node-body.loop-member` (inline `--loop-member-tint`), `.react-flow__resize-control.handle.loop-resize-handle`, `.react-flow__controls button`.
Computed values to compare: `--mui-palette-primary-main` vs `--theia-focusBorder`, `--mui-palette-background-default` vs `--theia-editor-background`.

### How to see it

Open a `.cwf` (Explorer → workflow file) in the workbench: canvas, node cards, handles, edges and zoom controls use the Theia accent. Switch theme with
**F1 → Preferences: Color Theme** (Continuum Dark / Light, a built-in light and dark theme, High Contrast); everything recolours without reload.
Loop: drop a Loop node, nest loops, add member nodes. Dialogs: double-click a node (settings), the schedule dialog, a node's output viewer in a run, the loop CEL editor with an invalid condition (error border).
Fixtures: the example workflows in `continuum-system-tests/docker/example-workflows/` (incl. `iss-orbit-tracker-loop-showcase.cwf`).
**None of this is visible until the workbench bundle is rebuilt and the :3002 container recreated.**

### Verification

| Command | Result |
|---|---|
| `bash -ic 'cd workflow-editor-extension && npx tsc --noEmit -p tsconfig.json'` | PASS (no output) after the last code edit (also re-run after deleting `theme.ts`) |
| `bash -ic 'npx tsc -p tsconfig.test.json --outDir .test-fresh && node --test ".test-fresh/**/*.spec.js"'` (fresh output dir, removed afterwards) | PASS — 274 tests, 274 pass, 0 fail (all existing + new) |
| `bash -ic 'yarn workspace @continuum/workflow-editor-extension test'` (the official script) | **FAIL, environment only** — 409 tests, 408 pass, 1 fail: `.test-out/common/script-editor/KotlinScriptContext.spec.js`. `src/common/script-editor/` does not exist; the file is stale, git-ignored output in `.test-out/` from another branch (dated Nov 28 20:48) that the script's glob still runs. Not touched by this change. |
| Node smoke: `createTheme(mapTheiaPalette(...))` + `experimental_extendTheme(toCssVarsThemeOptions-shaped options)` for Continuum-Dark values, an empty/light theme and an HC-like theme | PASS — 0 MUI warnings; both colour schemes carry the mapped palette; confirms that the old call left the dark scheme at MUI defaults (`#90caf9`) while the new one does not. `--mui-palette-common-black` and `--mui-palette-secondary-light` exist in the generated vars. |
| Read-only probe of :3002 (`--theia-*`, `--mui-palette-*`, `mui-mode`) | done, values quoted above; current build still shows `--mui-palette-primary-main #90caf9`, `secondary-main #ce93d8`, `mui-mode` = `light` |
| `yarn build` / rebuild / restart of :3002 | **NOT RUN** — see ENV |
| Browser ACs AC-6…AC-15, AC-18 | **NOT VERIFIED** — need the rebuilt bundle (ENV). Specifically unverified: that the colour registry holds the new colours after the microtask on a real switch; that `ColorRegistry.onDidChange` does not cause visible churn at startup; the look of Continuum Light (border resolves via `panel.border`/`editorWidget.border` registry defaults, which may be pale); HC themes; the 3-level loop tints; `CssBaseline` painting `body` with `editor.background` not changing the IDE chrome. |
| AC-17 grep | `grep -n "theia\|#[0-9a-f]{3,6}\|rgba" components/node/*.css` → only the `--theia-ui-monospace-font-family` **font** variable (not a colour) remains in `BaseNode.css`/`LoopNode.css`; no hex in `CelConditionEditor.tsx`, `MUIThemeStore.ts`, `BaseNode.css`, `WorkflowEditor.css`, `WorkflowViewer.css`; `grep "#1e1e1e"` over `src/` → none. |

### User actions required

- **Rebuild and recreate the workbench** before any browser test: `:3002` is a docker container (docker-proxy on 3002), i.e. not started by me; I did not build or restart it. Needs the workbench image rebuilt from `continuum-workbench` (or `yarn build` + `yarn start:workbench` on another port) and the container recreated.
- No `package.json` / `yarn.lock` change, no API client regeneration, no backend change.
- Optional: remove the stale `workflow-editor-extension/.test-out/common/script-editor/` (git-ignored build output) so `yarn … test` is green.

### Docs updated

- `release_notes/RELEASE_NOTES_v0.0.16.md`: new Highlights entry; corrected the loop-member depth-colour list and two Loop canvas lines that said "purple".
- `README.md`: workspace table row mentions theme-following colours (no other README section affected).
- `AGENTS.md`: new "Theming" section; loop-member sentence updated for `--loop-member-tint`.
- `.claude/knowledge/workbench.md` (Theming rewritten), `graph.json` (+5 nodes, +5 edges, validated), `change-log.md`.

### SCOPE / questions

- ENV: the `:3002` workbench is docker-managed on the old build; no rebuild/restart performed (not mine to recreate). All browser ACs are NOT VERIFIED here.
- ENV: Node/Yarn only through `bash -ic` (used). `.test-out` contains stale compiled specs (above).
- SCOPE (design): `primary` and `secondary` resolve to the same purple in Continuum Dark (theme defines `focusBorder` and `panel.border` alike). If a visible selected-vs-unselected node border difference is required, that needs a rule in the plan (e.g. a lighter/darker derivation of the border, or a stronger selection style), which would go beyond "colours only".
- SCOPE (minor, done): `divider` still follows the planned chain (`editorWidget.border` first), so in Continuum Dark dividers are Theia's grey default `#454545`, not the purple `panel.border` that the IDE panels use. Left as planned; reorder the chain if the tester finds panels and dialogs look inconsistent.
- Process note: three small mechanical edits (repeated `#1e1e1e` replacement across 6 files, the CSS fallback strip, a one-line swap in 3 widgets) were done with `sed`/a scripted replace instead of the edit tool because the same text repeats in many places; the resulting diff is the intended one.

## Round 2

Fix round for FE-1, FE-2, FE-5 (AC-12 readability) plus review minors FR-7, FR-8. Rule applied (user decision): the Theia accent stays exactly as is for borders and fills; wherever an accent is drawn as text or an icon, a lighter/darker shade of the same hue (or the theme foreground) is used, ≥4.5:1.

### Tasks

| Task | Status | Notes |
|---|---|---|
| FE-1 accent text (tabs, CANCEL/SAVE/SCHEDULE buttons, OUTPUTS tab) | DONE (browser NOT VERIFIED) | New pure `common/ReadableAccent.ts` (`readableAccentOn`, `surfacesWithTints`, `worstContrast`); mapper adds `palette.primary.readable` / `secondary.readable`; `ContinuumComponentOverrides.ts` applies them centrally to MuiButton (text/outlined), IconButton, Tab (selected), Checkbox/Radio (checked), CircularProgress, Link, FormLabel (focused). `main` untouched, so indicators/fills/borders are unchanged. |
| FE-2 LOOP label / icon / `#id` chip | DONE (browser NOT VERIFIED) | CSS `color` uses `var(--mui-palette-secondary-readable, var(--mui-palette-secondary-main))` (loop icon, kind label, loop and node settings buttons, member badge). Spinners (`l-mirage`, `l-hourglass`) use `primary.readable`. Readable shade is computed against canvas, dialog paper and 20 % accent/info/success washes (loop tints at every depth). |
| FE-2 Continuum Light pale borders (1.53:1) | DONE for light modes only | In a light mode the secondary (border) colour must reach 3:1 on the canvas (`MIN_LIGHT_BORDER_CONTRAST`); a failing chain colour is darkened (same hue), e.g. `#c8c8c8` → `#8b8b8b` (3.13:1) on `#f5f5f5`. Dark modes and HC keep their current colours (unchanged path). Side effect: in Continuum Light / Light (Theia) the secondary-based tints (loop wash, chip, target handles, zoom-control border) are a little darker too. |
| FE-5 text.secondary 4.48:1 | DONE | `text.secondary` is shaded to ≥4.5:1 on canvas and paper (`#717171` → `#6c6c6c`, 4.82:1 on `#f5f5f5`). |
| FR-8 guards mutate input | DONE | Guards now return colours; `resolveRoleColors` builds the result immutably. |
| FR-7 unused `loop-member-depth-N` class | DONE | Removed from `BaseNode.tsx` and from AGENTS.md. |
| FE-4 selected-node look in Continuum Dark | NOT CHANGED (accepted) | |

### Files changed
- Created: `common/ReadableAccent.ts`, `common/ReadableAccent.spec.ts`, `common/ReadableAccentMapping.spec.ts`, `browser/theme/PaletteAugmentation.ts` (`readable?` on MUI `PaletteColor`).
- Edited: `common/ThemeColor.ts` (`withLightness`, `lightnessOf`, `blendOver`; `hslToRgb` extracted), `common/TheiaPaletteMapping.ts` (pure guards, `readable`, light border bar, `text.secondary` guard), `browser/theme/ContinuumComponentOverrides.ts`, `browser/components/node/BaseNode.css`, `LoopNode.css`, `BaseNode.tsx`, `workflow-viewer/WorkflowViewer.tsx`.
- Docs: `AGENTS.md` (Theming rule: accent = border/fill, text/icon = readable shade; removed depth-class mention), `release_notes/RELEASE_NOTES_v0.0.16.md`, knowledge (`workbench.md`, `graph.json`, `change-log.md`).

### Specs added/changed (spec → AC)
- `ReadableAccent.spec.ts` (keeps passing accent, lightens on dark, darkens on light, all-surface rule, fallback, exact threshold, tint surfaces, `withLightness`/`blendOver`) → AC-12.
- `ReadableAccentMapping.spec.ts` — for six theme token sets (Continuum Dark/Light, Light/Dark Theia, HC, HC Light; values approximate the live ones): readable accents ≥4.5:1 on canvas, paper and 20 % washes of primary/secondary/info/success; `text.secondary` ≥4.5:1; light-mode border ≥3:1; accent `main` unchanged in Continuum Dark; dark borders unchanged → AC-12, AC-10.

### Test selectors
No new interactive elements. Check computed colours of: selected `.MuiTab-root.Mui-selected`, dialog text buttons (CANCEL / SAVE CHANGES / SCHEDULE WORKFLOW), `.loop-node-kind`, `.loop-node-icon`, `.loop-member-badge`, `[data-testid^="loop-icon-"]`; expect `--mui-palette-primary-readable` / `--mui-palette-secondary-readable` ≥4.5:1 on their surface (borders/indicators still `*-main`).

### How to see it
Continuum Dark: open node settings (gear) or RUN → Schedule Workflow: selected tab and text buttons are now a pale lavender instead of dark purple; loop label/icon and `#id` chip readable. Continuum Light: loop and node borders are a mid grey.

### Verification
| Command | Result |
|---|---|
| `bash -ic 'npx tsc --noEmit -p tsconfig.json'` (workflow-editor-extension) | PASS |
| `tsc -p tsconfig.test.json --outDir .test-fresh` + `node --test ".test-fresh/**/*.spec.js"` (fresh dir, removed) | PASS — 304 tests, 0 fail |
| `bash -ic 'yarn build:workbench'` in `continuum-workbench` | PASS (exit 0; bundle contains `*-readable`) |
| Browser contrast on all six themes | NOT VERIFIED (needs :3005 restarted by the orchestrator, then re-run the `dialogs`/`themefollow` suites) |

### User actions required
Restart the `:3005` `theia start` instance from the rebuilt `lib` (not done by me), then re-run the browser suite. Light-theme border darkening and the pale-lavender text in Continuum Dark are visual changes worth an eyeball.

### Docs updated
AGENTS.md, release note v0.0.16, knowledge graph.

### SCOPE / questions
- Open: readable shades are derived from the theme's own values by contrast, so exact colours differ per theme; the numbers in the specs use token values approximated from the earlier live readings, not re-read from a running instance.
- Not covered (non-text, out of the user's rule): filled controls with `contrastText` on an accent (contained buttons, filled primary chip) keep MUI's contrast text; Switch track.
- Process: the colour maths/mapper edits and two small CSS/docs replacements were applied with scripts (python/sed) rather than the edit tool; resulting diff is as intended.

## Round 3

Fix for FE-6 (browser tester round 2) and FR-15 (review round 2). Option chosen by the user: choose the readable shade against the deepest stacked tint.

### Tasks
| Task | Status | Notes |
|---|---|---|
| FE-6 loop label/icon/member `#id` chip below 4.5:1 when nested | DONE (code + specs; browser NOT VERIFIED) | `secondary.readable` is now also checked against the loop boxes stacked over levels 0..3 (the deepest level with its own look; 16 % tint composited over the enclosing loop, per base surface), and against the member badge (18 % secondary) over the member node tint (10 %) at each level. |
| FR-15 constants not pinned, tie-break untested | DONE | `MIN_TEXT_CONTRAST === 4.5`, `MIN_LIGHT_BORDER_CONTRAST === 3`, loop constants pinned; assertions use literal `4.5` / `3`; new tie-break case (`#777777` → `#585858`); the "must hold on every surface" and "pale grey darkened" assertions made non-vacuous (FR-17 also done). |
| FR-14 (fixtures lack Monaco default tokens) | OPEN | Not trivial: needs token values read from a running instance. In the browser Continuum Light border will be `#5f6a79` (`button.secondaryBackground`), fixtures resolve `#8b8b8b`. Both pass the bars. |
| FR-16 (status colours as text unguarded) | OPEN | Out of the accent rule; the same `readableAccentOn` mechanism would extend to the four status roles. Needs a user decision. |

### Files changed (under `workflow-editor-extension/src`)
- `common/LoopTint.ts` (new): `MAX_LOOP_NESTING_LEVEL` (3), `LOOP_FILL_ALPHA` (0.16), `loopTintColor` moved here (still re-exported from `LoopPresentation.ts`), so the palette mapper does not import the condition builder.
- `common/LoopStackSurfaces.ts` (new, pure): `loopTintCandidates` (single definition of the level→accent order), `loopStackSurfaces`, `loopTextSurfaces`, `LOOP_MEMBER_FILL_AMOUNT`, `LOOP_MEMBER_BADGE_AMOUNT`.
- `common/TheiaPaletteMapping.ts`: `readableAccent` adds `loopTextSurfaces` for the secondary accent only. Primary keeps its old surfaces (dialogs, tabs).
- `common/LoopPresentation.ts`: uses `MAX_LOOP_NESTING_LEVEL`.
- `browser/components/node/useLoopTint.ts`, `LoopNode.tsx`: use `loopTintCandidates` / `LOOP_FILL_ALPHA` so the CSS look and the contrast model cannot drift. Rendering unchanged.
- Specs: `LoopStackSurfaces.spec.ts` (new), `ReadableAccentMapping.spec.ts`, `ReadableAccent.spec.ts`, `LoopPresentation.spec.ts`.
- Docs: `AGENTS.md`, `release_notes/RELEASE_NOTES_v0.0.16.md`, knowledge (`workbench.md`, `graph.json`, `change-log.md`).
- Unchanged: node shape/effects, `secondary.main`/`primary.main`, Continuum Dark border and selection.

### Specs added/changed (spec → AC)
| Spec | AC |
|---|---|
| `LoopStackSurfaces.spec.ts` — one surface per level, level 0 over base and each level over the previous, repeated accent skipped, deepest surface and member badge included, constants pinned | AC-10 |
| `ReadableAccentMapping.spec.ts` — new: secondary readable ≥4.5:1 on every stacked loop surface in all six themes; constants pinned; literal 4.5 / 3 bars | AC-10, AC-12 |
| `ReadableAccent.spec.ts` — tie-break case, non-vacuous fallback assertion | AC-12 |
| `LoopPresentation.spec.ts` — deepest level is 3 | AC-10 |

Mutation check: dropping the loop surfaces for secondary makes 6 mapping specs fail.

### Test selectors
No new elements. Same colour checks as before: `.loop-node-kind`, `.loop-node-icon`, `.loop-member-badge` / `.loop-member-id` against `--mui-palette-secondary-readable` over the composited stack at nesting depths 0–2 (and 3 if built) in all six themes.

### How to see it
Open a workflow with three nested loops plus a member node. In Continuum Dark and HC the LOOP label/icon/`#id` text is now a lighter, less saturated shade (Continuum Dark `#ebe7f1` with the spec fixture, was `#d5cde2`; HC near-white `#f5fbfd`, was cyan `#6fc3df`). Continuum Light and Light (Theia): darker grey (`#393939` with the fixture).

### Verification
| Command | Result |
|---|---|
| `yarn tsc --noEmit -p workflow-editor-extension` | PASS |
| `yarn tsc -p tsconfig.test.json --outDir .test-fresh` + `node --test ".test-fresh/**/*.spec.js"` (fresh dir, removed) | PASS — 321 tests, 0 fail |
| `bash -ic 'yarn build:workbench'` in `continuum-workbench` | PASS (extension `lib` contains `LoopStackSurfaces.js`, `LoopTint.js`) |
| Fixture arithmetic, worst contrast of secondary readable over all loop surfaces | Continuum Dark 4.50, Continuum Light 4.83, HC 4.66, HC Light 4.58 (the two Theia themes pass in the spec) |
| Browser contrast on real themes | NOT VERIFIED (needs `:3005` restarted from the rebuilt lib, then the suite's `readableChecks`) |

### User actions required
Orchestrator: restart `:3005` from the rebuilt lib and re-run the browser suite.

### Docs updated
AGENTS.md, release note v0.0.16, knowledge graph.

### SCOPE / questions
- Trade-off (plain words): to hold 4.5:1 on four stacked loops, the loop label/icon/`#id` colour becomes noticeably paler in Continuum Dark and High Contrast (almost white, hue mostly lost), and darker grey in the light themes. If that looks too washed-out, the alternative is to model fewer nesting levels (e.g. 3 loops instead of 4), which keeps more of the accent colour but lets a fourth nested loop dip under 4.5:1.
- Nesting deeper than level 3 repeats the level-3 tint, so contrast there is not bounded.
- The loop header `#id` (`.loop-node-id`, `text.secondary`) and the gear/collapse icon buttons were not part of this fix; `text.secondary` is guarded on canvas and paper only. Not measured on stacked tints.
- Process: the module split and spec edits were partly done with python scripts rather than the edit tool; the resulting diff is as intended.
