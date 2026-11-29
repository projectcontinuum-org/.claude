# Workflow canvas and nodes follow the Theia IDE theme
Status: READY FOR PLANNING

## User story
As a workflow author I want the React Flow canvas and its nodes (workflow editor and run viewer) to use the same
colours as the surrounding Theia IDE, in whichever Theia colour theme is active, so that the canvas looks like part of
the IDE and not like a separate MUI app.

User-visible outcome: switching the Theia colour theme (Continuum Light/Dark, a built-in Theia theme, high-contrast)
immediately recolours the canvas background, node cards, borders, handles, edges, zoom controls, loop containers,
status colours and node settings button, with no reload.

Input kind: requirement. The wording "same theme as main Theia IDE" could mean only light/dark, or the real Theia colours.
Question 1 settles it. I recommend the real colours.

## Context — what exists today
Paths are relative to `continuum-workbench/workflow-editor-extension/src/browser/`.

**A Theia → MUI bridge already exists, but it is thin.**
- `theme/ContinuumThemeService.ts` `updateMUITheme()` runs on start and on every `ThemeService.onDidColorThemeChange`.
  It writes only 3 things into the zustand `store/MUIThemeStore.ts`: MUI `palette.mode` (dark/light, hc maps to dark/light),
  `palette.background.default/paper` = Theia `panel.background`, and the Monaco theme name.
  It sets no `primary`, `secondary`, `error`, `warning`, `info`, `success`, `text`, `divider` or `action`.
- Every widget (`widgets/workflow-editor/WorkflowEditorWidget.tsx:673-698`, `widgets/workflow-viewer/WorkflowViewerWidget.tsx:188-210`,
  node explorer, runs, drag overlay) wraps its content in `ThemeProvider` plus an empty `CssVarsProvider`.
  That `CssVarsProvider` publishes the `--mui-palette-*` CSS variables on `:root`.
- Both canvas widgets then do `theme.palette.background.default = colorRegistry.getCurrentColor("editor.background")`
  inside a `useEffect` that depends only on `[reactFlow]`. This mutates the theme object once, on mount. It is not
  re-applied on a theme switch. After a switch the canvas probably falls back to `panel.background`.
  In the two Continuum themes both are `#363c50`, so it is invisible there. It would show in built-in Theia themes.
  NOT VERIFIED at runtime.

**Verified in the running workbench on :3002** (headless Chromium, Continuum Dark active, `body.theia-dark`):

| CSS variable | Value | Meaning |
|---|---|---|
| `--mui-palette-primary-main` | `#90caf9` | MUI default light blue, not a Theia colour |
| `--mui-palette-secondary-main` | `#ce93d8` | MUI default lilac, not a Theia colour |
| `--theia-focusBorder` | `#705697` | the Continuum accent |
| `--mui-palette-background-default` | `#363c50` | matches Theia, via the bridge |

So the canvas follows Theia for light/dark and background. All accent, status and border colours are MUI defaults,
unrelated to the Theia theme.

**Canvas CSS and TSX: mostly palette-driven, partly Theia-driven**
- `components/node/BaseNode.css`:
  - node border = `--mui-palette-secondary-main`; selected = `--mui-palette-primary-main`;
  - handles: source = primary, target = secondary;
  - status borders use `--mui-palette-info/error/text-disabled`;
  - background is `color-mix(--mui-palette-background-default 50%)` with `backdrop-filter: blur`;
  - loop-member tint per depth uses secondary/primary/info/success;
  - hard-coded fallbacks only (`#1e1e1e`, `#90caf9`, `#777`).
- `components/node/BaseEdge.css`: edges use `--theia-focusBorder` and `--theia-errorForeground` (already Theia);
  delivered edges use `--mui-palette-success-main`; loop-scoped edges use `--mui-palette-secondary-light`.
  Edges and handles therefore come from two different colour sources.
- `components/node/LoopNode.css` / `LoopNode.tsx:148-165`: mostly `--mui-palette-*` with `--theia-*` fallbacks.
  Depth tint is `[secondary, primary, info, success]` at 16 %. Resize-handle shadow is `rgba(0,0,0,.45)`.
- `components/workflow-editor/WorkflowEditor.css` and `components/workflow-viewer/WorkflowViewer.css`
  (identical copies): canvas background, controls buttons (border = secondary), hover = `action.hover`.
  Only `<Controls />` is rendered. **There is no MiniMap, no `<Background>` dot grid and no `colorMode`.**
  Only `reactflow/dist/base.css` is imported, not `style.css`, so React Flow brings almost no colours of its own.
- Status colours come from `common/ExecutionStatusPresentation.ts` as MUI palette tokens (`info.main`, `success.main`,
  `error.main`, `warning.main`, `text.disabled`). `BaseNode.tsx`, `NodeStatusPresentation.tsx`, `LoopNode.tsx` and
  `WorkflowViewer.tsx` use MUI `color="success"` and similar.
  **Consequence: fixing the palette once in the bridge recolours nearly all of this with no per-component change.**
- Genuinely hard-coded colours near the canvas:
  - `components/node-dialog/loop-condition/CelConditionEditor.tsx:28` — error border `#c62828`;
  - `#1e1e1e` as a last-resort fallback in the node settings dialog, output viewers and schedule dialog
    (`NodeDialog.tsx`, `NodeOutputViewer.tsx`, `SvgViewerDialog.tsx`, `JsonViewerDialog.tsx`, `ScheduleWorkflowDialog.tsx`,
    `QueryConditionRenderer.tsx`) — harmless while the palette is set;
  - `store/MUIThemeStore.ts` and `theme.ts` — MuiAlert info background `#60a5fa`
    (`theme.ts` has no importer I could find; likely dead code);
  - `style/continuum-overrides.css` — global scrollbar thumb `#705697` and preload background `#292D3E`.
    These are IDE-wide, not canvas.
- Not themed by this work (already Theia-driven): Monaco editors in the node dialog (`monacoTheme` from the Theia theme),
  the node docs widget (uses `--theia-*`).
- Themes available: `defaultTheme` = `continuum-light` / `continuum-dark` (`continuum-workbench/package.json`);
  both Monaco/colour JSONs are in `theme/ContinuumLightTheme.ts` and `theme/ContinuumDarkTheme.ts`.
  Theia's own built-in themes are also selectable.
- Tests: `common/` has node:test specs (`tsconfig.test.json` includes only `src/common`). Browser code has none.
  Theming logic must be pure and live in `common/` to be unit-testable.

## Feasibility

| Part | Verdict | Evidence | Notes |
|---|---|---|---|
| Canvas background, node cards, borders, handles, edges, controls, loop containers, status colours follow the active Theia theme | FEASIBLE | `ContinuumThemeService.updateMUITheme`; the CSS and TSX above already read `--mui-palette-*` | Fill in the missing palette roles from Theia colour tokens (`ColorRegistry`) in the one existing bridge. Most components need no change. |
| Live switching without reload | FEASIBLE | the bridge already subscribes to `onDidColorThemeChange` and widgets read the zustand store | Fix the one-time `background.default` mutation so editor background survives switches. |
| Edges/handles/loop pieces mix `--theia-*` and `--mui-palette-*` | FEASIBLE WITH CHANGES | `BaseEdge.css`, `BaseNode.css` | Pick one source of truth (the palette, now fed by Theia). A few CSS rules change. |
| Colours hard-coded in canvas-adjacent code | FEASIBLE | `CelConditionEditor.tsx:28`, fallbacks, `MUIThemeStore`/`theme.ts` | Small replacements with `theme.palette.error.main` and similar. |
| Minimap | NOT APPLICABLE AS STATED | no `MiniMap` in either canvas | Nothing to theme. Adding one is a new feature (Question 5). |
| Node settings dialog, output viewers, schedule dialog, side widgets | FEASIBLE (mostly free) | all use the same MUI palette | They change automatically when the palette changes. They need a visual check, not new code. |
| High-contrast themes (`hc`, `hcLight`) | FEASIBLE WITH CHANGES | `toMUIMode` collapses hc to dark/light | Needs contrast and border checks. MUI will use Theia `contrastBorder` only if mapped. |
| Verification | FEASIBLE | Node 24 and Yarn available via `bash -ic`, workbench on :3002, puppeteer in `.factory/tools` | Specs: `yarn workspace @continuum/workflow-editor-extension test`, `tsc --noEmit`. Theme-switch screenshots by puppeteer. No Chromium-family browser is installed, so headless runs use puppeteer's bundled Chromium. |

- **Repos:** `continuum-workbench` only (frontend, `workflow-editor-extension`). No backend, API, OpenAPI, generated client,
  Postgres/Avro/Parquet or `@continuum/core` change. No multi-tenancy or security impact (colours only).
- **Compatibility:** the visible look changes (accent colours shift from MUI blue/lilac to the Theia accent).
  Add a short release note to `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md`
  (workbench `package.json` is 0.0.16). First check that no `release/0.0.16` tag exists. If it does, ask via the orchestrator.
  The workbench README or `AGENTS.md` for the module needs a DOX pass.
- **Likely design (for the planner, not final):** a pure function in `common/` maps a Theia colour lookup to the MUI palette
  roles, with a documented fallback per role. `ContinuumThemeService` calls it, so it is unit-testable without a browser.
  Remove the per-widget `background.default` mutation. Dedupe the two identical CSS files only if kept in scope.

**Size: S–M.** The core is one mapping function plus a bridge change, a handful of CSS and TSX replacements and visual
verification across themes. L if the minimap or a visual redesign of nodes is added.

## Scope
**In scope (recommended defaults):**
- Canvas background, React Flow controls, node cards (normal/selected/status/loop-member), handles, edges (normal, delivered,
  broken, loop-scoped), loop container and header, loop badge, settings button, resize handles, viewer status icon and history gauge.
- Palette bridge: feed `primary`, `secondary`, `error`, `warning`, `info`, `success`, `text`, `divider` and `action` from
  Theia colour tokens, with fallbacks when a theme does not define a token.
- Keep editor background correct across live theme switches.
- Replace hard-coded colours on the canvas and in the loop/node dialogs.
- Unit tests for the mapping and fallbacks. Browser check of Continuum Dark and Light, one built-in Theia theme and one
  high-contrast theme, comparing before and after screenshots.
- Release note, README/AGENTS DOX.

**Out of scope:**
- Adding a minimap or background grid (unless Question 5 says yes).
- Changing node layout, sizes, fonts or behaviour.
- Redefining the Continuum colour themes themselves.
- IDE-wide items: global scrollbar colour, preload background.
- Monaco editor theming (already follows Theia).
- Backend or API.

**Assumptions (obvious defaults):**
- Theme changes apply live, with no reload.
- Persisted workflows contain no colours, so nothing needs migrating. Loop colours are derived at render time.
- Theia colour tokens to use are standard: `focusBorder`, `button.background`, `editor.background`, `editor.foreground`,
  `descriptionForeground`, `editorError.foreground`, `editorWarning.foreground`, `editorInfo.foreground`,
  `testing.iconPassed`, `editorWidget.border`, `list.hoverBackground`. The planner will confirm each exists in the Theia
  version used.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Some Theia themes lack a token, e.g. no `testing.iconPassed` | A role renders with a wrong or invisible colour | Per-role fallback chain, ending in the current MUI defaults; unit-test the fallbacks. |
| Primary/secondary change affects the whole workbench, not only the canvas (node explorer, runs, dialogs, buttons all share one MUI theme) | Visible change outside the canvas | Intended, and consistent with "follow Theia". Review those screens in the browser test. If the user wants only the canvas, a canvas-scoped theme is needed (Question 2). |
| Low contrast between node card, canvas and accent in some themes (translucent card with `backdrop-filter`) | Unreadable nodes | Check contrast in 4 themes, and a minimum-contrast rule for node text. |
| Status colours (success/error/running) become indistinguishable in a theme | Loses run-state meaning | Keep icons and dashed/solid border shape as a second cue (already present). Fallback to MUI semantics if tokens are too close. |
| Loop depth tints (secondary/primary/info/success) lose distinction when mapped to few Theia colours | Nested loops look identical | Keep depth distinction through the border width and opacity already in `LoopPresentation`. Verify with 3 nested loops. |
| `theme.palette` mutation and the double `createTheme` in the bridge cause stale renders | Background wrong after a switch | Compute the whole palette once in the bridge. Remove the mutation. Add a test. |
| Theia built-in themes are not available offline or not selectable in this build | Cannot verify a third theme | Verify with the Continuum themes plus whichever others the theme picker lists. Report anything not verified. |

## Size
S–M (frontend only, one repo). See Feasibility.

## Draft acceptance outcomes
1. **Given** Continuum Dark is active and a workflow is open in the editor, **when** I look at the canvas, **then** the
   background is the Theia editor background and node borders, handles, edges and the selected-node highlight use the Theia
   accent colour, not MUI default blue/lilac.
2. **Given** a workflow is open, **when** I switch the Theia colour theme from dark to light (and back), **then** the canvas,
   nodes, edges, controls and loop containers recolour immediately with no reload and nothing is left in the old colours.
3. **Given** a built-in Theia theme with a different editor background to its panel background is active, **when** I switch
   to it after the editor is open, **then** the canvas background matches the editor background.
4. **Given** a run with scheduled, busy, success, failed, skipped and cancelled nodes, **when** I view it in dark and light themes,
   **then** each state is distinguishable by colour and by border style or icon.
5. **Given** a loop with nested loops and member nodes, **when** the theme changes, **then** the loop container, header, badge and
   resize handles follow the theme and nested depths remain distinguishable.
6. **Given** a high-contrast Theia theme is active, **when** I view the canvas, **then** node text, borders and handles are visible.
7. **Given** a Theia theme that omits one of the colour tokens used, **when** the canvas renders, **then** a sensible fallback
   colour is used and nothing is invisible.
8. **Given** I open the node settings dialog, the output viewer or the schedule dialog from the canvas, **when** I change the
   theme, **then** they match the IDE colours too (subject to Question 2).
9. **Given** the unit specs run, **then** the palette mapping function and its fallbacks are covered, and `tsc --noEmit` and the
   existing specs still pass.

## Decisions
See Round 2 below.

## Open questions (closed in Round 2)

**Q-1. How closely should the canvas follow Theia: only light/dark, or the actual Theia theme colours?**
Today the canvas already switches between light and dark and uses the Theia background, but its accent colours
(selected-node highlight, handles, borders, button hover) are MUI's default blue and lilac, so they never change with the
Theia theme.
1. **(Recommended) Use the actual Theia theme colours.** Accent, borders, text and status colours (success/error/warning/info)
   come from the active Theia theme, so Continuum Dark shows the Continuum purple. Changing the theme recolours everything.
   One mapping in the existing theme bridge, with fallbacks for themes that lack a colour.
2. Light/dark only. Keep MUI's default blue/lilac accents and just make them readable in both modes. Smallest change, but the
   canvas still will not match the IDE's accent colours.

**Q-2. Should the new colours apply only to the canvas and nodes, or to every workbench panel that uses the same styling?**
Node explorer, workflow runs list, node settings dialog, output viewers and schedule dialog share the same MUI colour setup.
Changing the accent colours will change them too.
1. **(Recommended) Apply to all of them.** One consistent look and the least code. Includes a visual check of those screens.
2. Canvas, nodes and the dialogs opened from them only. Side panels (node explorer, runs) keep their current colours.
   Needs a separate canvas-only theme, so slightly more code and two looks to maintain.
3. Canvas and nodes only. The dialogs and panels keep the current colours. Same extra cost as option 2, and the dialogs may
   look mismatched next to the recoloured canvas.

**Q-3. How should run-status and loop colours (success, failed, running, warning, nested-loop tints) be chosen?**
1. **(Recommended) From the Theia theme with fallback.** Use the theme's own error, warning, info and "test passed" colours so
   statuses sit well with each theme. Where a theme does not define one, fall back to the standard colours. Status
   icons and dashed/solid borders stay as an extra cue.
2. Fixed, theme-independent status colours. Always the same green/red/amber/blue, for instant recognition, but they can clash
   with some themes.

**Q-4. Should nodes keep their current look, or take on Theia's flatter widget style?**
Nodes are now translucent, blurred cards with 10px rounded corners and a 2px coloured border.
1. **(Recommended) Keep the shape, effects and layout; change only the colours.** Lowest risk of readability regressions and
   keeps the style familiar.
2. Restyle to Theia widget styling: opaque editor-widget background, 1px border, no blur, no glow on selection.
   Closer to the IDE, but changes how workflows look to every user and needs wider visual review. L-size.

**Q-5. The canvas has no minimap, and no background dot grid. Do you want either added?**
Your request mentioned the minimap, but neither canvas renders one, only the zoom controls.
1. **(Recommended) No, theme only what exists.** The minimap is a new feature and can be requested separately.
2. Add a minimap that follows the theme. Includes where it sits, node colours in it and whether it appears in the run viewer.
   Adds about half a day and a layout decision.
3. Add a theme-coloured background dot grid only.

---

# Round 2 — answers folded in
Status: READY FOR PLANNING

## Decisions
All five questions were answered with the recommended option. The Open questions above are now closed.
- **D-1 (was Q-1): use the actual Theia theme colours.** Accent, border, text and status colours come from the active Theia
  theme via the existing `ContinuumThemeService` bridge. This is not a light/dark-only change.
- **D-2 (was Q-2): apply to all workbench panels and dialogs.** The shared MUI theme is recoloured once. Node explorer, runs
  list, node settings dialog, output viewers and schedule dialog change too. No canvas-scoped second theme.
  A visual check of those screens is part of verification.
- **D-3 (was Q-3): status and loop colours from the Theia theme, with fallback.** error, warning, info and "passed" colours
  are taken from Theia tokens. A missing token falls back to the standard MUI semantic colour. Icons and dashed/solid
  borders stay as a second cue.
- **D-4 (was Q-4): keep node shape, effects and layout.** Translucent blurred card, 10px radius, 2px border and layout stay.
  Only colours change.
- **D-5 (was Q-5): no minimap and no background grid.** Theme only what exists today (zoom controls). Neither is added.

## Final scope
**In scope**
- Complete the palette bridge in `ContinuumThemeService` (frontend only, `continuum-workbench/workflow-editor-extension`).
  It maps `primary`, `secondary`, `error`, `warning`, `info`, `success`, `text`, `divider`, `action` and
  `background.default/paper` from Theia colour tokens, with a per-role fallback. The mapping is a pure function in
  `src/common/` with node:test specs.
- Remove the one-time `background.default` mutation in `WorkflowEditorWidget.tsx` and `WorkflowViewerWidget.tsx`. The editor
  background must survive live theme switches.
- Make edges, handles and loop pieces read from a single colour source (the palette, now fed by Theia).
  This means a few changes in `BaseEdge.css` and `BaseNode.css`.
- Replace the hard-coded colours on the canvas and in the dialogs it opens (`CelConditionEditor.tsx:28` and the
  `#1e1e1e` last-resort fallbacks where sensible).
- Visual check in Continuum Dark, Continuum Light, one built-in Theia theme and one high-contrast theme, plus the side panels
  and dialogs (D-2).
- Release note in `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md` (check first that no 0.0.16 tag exists),
  and a DOX update for the module.

**Out of scope**
- Minimap, background grid, node restyle (shape, blur, border width, layout, fonts).
- Redefining the Continuum themes. IDE-wide items (global scrollbar colour, preload background).
- Monaco theming (already follows Theia). Backend, API, OpenAPI, data model, `@continuum/core`.

## Size
**S–M**, frontend only, one repo. Not larger than M because Q-4 and Q-5 kept it theme-only. D-2 adds a review of the side
panels but no extra code.

## Residual risks
1. **Whole-workbench accent change (D-2).** Buttons, the explorer and the dialogs shift from MUI blue/lilac to the Theia
   accent. This is intended, but it is a visible change. It is mitigated by the release note and the screenshot review.
2. **Missing tokens.** A Theia theme may omit a token (e.g. `testing.iconPassed`). Mitigated by fallbacks and unit tests.
3. **Contrast.** The translucent card with `backdrop-filter` may be low-contrast on some themes. It is checked in 4 themes.
   Because D-4 keeps the card style, any fix must be a colour change, not a restyle.
4. **Status/loop distinction.** Fewer distinct Theia colours can blur success/info and nested-loop depths. The existing
   icons, border styles and `LoopPresentation` depth cues remain. Verify with 3 nested loops.
5. **Verification limits.** The Theia theme picker contents and the runtime behaviour after a switch are NOT VERIFIED yet.
   Only headless Chromium via puppeteer is available, and there is no system browser.
6. **Release-note target.** If a `release/0.0.16` tag already exists, the note belongs in a new version file. Ask via the
   orchestrator in that case.

## Open questions
None.
