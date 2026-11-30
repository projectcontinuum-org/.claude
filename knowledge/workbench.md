# Workbench

Layout (`continuum-workbench/`): `continuum-workbench` (Theia app, run target), `continuum-workbench-thin`,
`continuum-core` (shared TS types `@continuum/core`; has a `dist/` that must be rebuilt with `npx tsc` after editing
`src/types`), `workflow-editor-extension` (main extension), `workflow-builder-extension` (chat agent).

## workflow-editor-extension (`src/`)

- `browser/components/node/` — `BaseNode.tsx` (settings gear, status), `LoopNode.tsx/.css` (container node; header
  responsive: hides condition → max → "LOOP" id → collapse text becomes icon; collapsed width 300; no variable chips
  in the body), `BaseEdge`.
- `browser/components/workflow-viewer/` — `WorkflowViewer.tsx` (React Flow viewer, top-right status icon + `HistoryGauge`
  green ≤50 %, yellow >50 %, red >80 %), `HistoryGauge.tsx`.
- `browser/widgets/workflow-viewer/WorkflowViewerWidget.tsx` — Theia widget; subscribes to live updates
  (`ExecutionService.watch`) and passes status/outputs/history counts down; for stored runs fetches via
  `WorkflowRunsService`.
- `common/` — pure, unit-tested TS (node:test via `tsconfig.test.json`, which only includes `src/common`): loop topology,
  per-depth loop colours/presentation, carried variables, condition query/validation, `HistoryUsage`, `HttpReply`.
  Put testable logic here, keep React files thin.
- `generated/` — OpenAPI clients (never hand-edit).
- Loop visuals: members get a loop badge and the parent's colour; nested loops use distinct subtle colours per depth.
  The condition editor and `common/FlowVariables.ts` mirror do not yet know about `iteration` (open gap).

## Theming (canvas-theia-theme; browser-verified 558/558 on a :3005 source build; the :3002 docker image is not rebuilt)
- Docs navigation: `continuum-docs/docs/color-themes/` is the top-level Color Themes section for platform 0.0.23 next. It contains the overview (`index.md`), user guide (`workbench-themes.md`) and contributor guide (`workbench-theming.md`); Getting Started's Local Setup page links to the overview.
- Accent as text (fix round): `primary.main`/`secondary.main` stay the Theia border/fill accents; `palette.primary.readable` / `secondary.readable` (custom palette key, `browser/theme/PaletteAugmentation.ts`; CSS `--mui-palette-*-readable`) are lighter/darker shades computed by pure `common/ReadableAccent.ts` (`readableAccentOn`, 4.5:1 on canvas, paper and 20% accent/status washes). MUI Button/IconButton/Tab/Checkbox/Radio/CircularProgress/Link/FormLabel use it via `ContinuumComponentOverrides.ts`; loop label/icon, node `#id` chip and settings buttons via CSS var. Light modes: pale panel-border grey is darkened to >=3:1; `text.secondary` is shaded to >=4.5:1. Dark border behaviour unchanged.

- Bridge: `browser/theme/ContinuumThemeService.ts` → `common/TheiaPaletteMapping.ts` (pure: token chain per MUI role,
  per-mode fallbacks, guards for text contrast ≥4.5, visible node border ≥1.5, distinct status colours) with
  `common/ThemeColor.ts` (colour parsing/contrast) → `theme/MuiThemeFactory.ts` (fixed base `ContinuumComponentOverrides` +
  mapped palette, never the previous theme) → zustand `store/MUIThemeStore.ts`. Specs in `src/common`.
- Timing: `ColorRegistry.getCurrentColor` reads the **Monaco** standalone theme, which `MonacoTextmateService` switches in its
  own `onDidColorThemeChange` listener, so a listener may run before it. The service therefore rebuilds in a microtask
  (coalesced; also triggered by `ColorRegistry.onDidChange`) after the whole event dispatch.
- Read from a running :3002 (Continuum Dark, old build): `--theia-*` vars hold registry **defaults** for tokens the theme does not
  set (e.g. `button.secondaryBackground` `#3a3d41`, `editorWidget.border` `#454545`), `contrastBorder`/`testing.iconPassed` are
  empty, `focusBorder` = `panel.border` = `#705697`, `editor.background` = `panel.background` = `#363c50`. So a theme's
  primary and secondary can be one colour; loop depth tints skip repeats (`common/LoopPresentation.ts` `loopTintColor`,
  `components/node/useLoopTint.ts`, `--loop-member-tint`).
- CssVars: widgets call `experimental_extendTheme(toCssVarsThemeOptions(theme))` (palette under both `colorSchemes.light` and
  `.dark`). Verified in node: passing the finished theme alone leaves the dark scheme at MUI defaults; `mui-mode` in
  localStorage is `light` on the probed session. Widgets no longer assign `theme.palette.*`; `background.default` is
  `editor.background` from the bridge. The unused `src/browser/theme.ts` was deleted.
- Canvas CSS (`components/node/*.css`, `workflow-editor/WorkflowEditor.css`, identical copy in `workflow-viewer/`) reads
  `--mui-palette-*` only (monospace font var `--theia-ui-monospace-font-family` stays). Status colours are MUI tokens in
  `common/ExecutionStatusPresentation.ts`. No MiniMap/Background in either canvas; only `reactflow/dist/base.css` is imported.
- Browser-verified (canvas-theia-theme round 1, :3005 source build): the mapped palette is live in editor and run viewer across the
  six selectable themes (Continuum Light/Dark, Light/Dark/High Contrast/High Contrast Light (Theia)); OS `prefers-color-scheme` has
  no effect (`data-mui-color-scheme` stays `light`, the palette sits in both schemes). Pitfalls found: the React Flow root element
  is `.react-flow.workflow-editor` (one element), so the `.workflow-editor .react-flow { background-color }` rule never matches and
  the visible canvas colour is the Theia dock-panel widget background (`editor.background`); MUI text-variant buttons/tabs use
  `primary.main` (= `focusBorder`) as *text* colour, which is ~1.8:1 on Continuum Dark. The chosen Theia theme is persisted by the
  workbench backend, so a fresh browser starts in the last theme used. No built-in theme has `editor.background` != `panel.background`;
  in a test, redefine it in-page: `window.theia.container` -> `MonacoThemeRegistry.getThemeData/setTheme('continuum-dark', data)` then
  `ThemeService.setCurrentTheme('dark')` and `('continuum-dark')` (see `continuum-system-tests/suites/ui/canvas-theia-theme.mjs`).
  Viewer Cancel returned `406 Not Acceptable` through the :3013 proxy (api-server direct call answers 204); NOT investigated.
- Fixed in round 3: `secondary.readable` is now also chosen against `common/LoopStackSurfaces.ts` `loopTextSurfaces` (loop boxes stacked over levels 0..`MAX_LOOP_NESTING_LEVEL`=3 at `LOOP_FILL_ALPHA` 0.16, plus the member badge over the member tint; constants in `common/LoopTint.ts`, which also holds `loopTintColor` and avoids pulling the condition builder into the palette mapper). Primary keeps the old surfaces. Side effect: HC/Continuum Dark readable becomes near-white. Previously: `secondary.readable` was chosen against single 20 % washes, but nested loops stack their 16 % tints over each other; measure legibility on the composited stack (verified against screenshot pixels: depth 2 label ≈3.6–3.96:1, light themes depth 1 ≈4.4:1). Loop header gear/collapse buttons keep MUI IconButton colours (the emotion class beats `.loop-settings-button`).
- Open pitfalls (review): `BaseNode` passes the unclamped member `nestingDepth` to `useLoopTint` while `LoopNode` clamps to level 3, so member tint beyond depth 3 can differ from its loop box; `LOOP_MEMBER_FILL_AMOUNT` (0.1) / `LOOP_MEMBER_BADGE_AMOUNT` (0.18) in `common/LoopStackSurfaces.ts` mirror `BaseNode.css` without enforcement; status colours used as text are not contrast-guarded; spec fixtures lack Monaco default tokens, so Continuum Light's border is `#8b8b8b` in specs but ~`#5f6a79` in the browser.
- Editor canvas error boundary: `WorkflowEditorWidget.tsx` (`WorkflowEditorWidgetHOC`) wraps `WorkflowEditor` in `components/workflow-editor/WorkflowEditorErrorBoundary.tsx` (fallback `WorkflowEditorLoadError.tsx`, `data-testid` `workflow-editor-load-error` / `-message`), keyed by `editorKey` so a disk reload clears it. Reason: a `.cwf` with a dangling `parentId` (renamed loop id) makes `@reactflow/core` 11.11.4 `updateAbsoluteNodePositions` throw `Parent node <id> not found`, which previously unmounted everything (blank tab). `parseWorkflow` and `orderParentFirst` do not validate/repair dangling parents (open gap). Verified in jsdom: error shown, then cleared on key change; NOT browser-verified.
- Default themes: `continuum-light` / `continuum-dark` (`continuum-workbench/package.json`).
- Pitfall: `yarn workspace @continuum/workflow-editor-extension test` runs every `.test-out/**/*.spec.js`, including stale
  git-ignored output of deleted sources (e.g. `.test-out/common/script-editor/`, one failing). Compile to a fresh `--outDir`
  inside the workspace (JSON fixtures and jsdom resolve relative to it) to judge the real specs.

## Conventions

MUI v5 (`@mui/material`, icons; no `@mui/x-charts` installed). Settings dialog expand/collapse icon is reused for loop
collapse. Specs: `yarn workspace @continuum/workflow-editor-extension test`; typecheck `npx tsc --noEmit`.
Release notes: `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md` (known stale in places).

## PWA (continuum-workbench/continuum-workbench/pwa, verified in headless Chromium on a local backend, port 3009)
- `yarn build` = `theia build` then `yarn build:pwa` (`pwa/build-pwa.js`), because `theia build` re-copies `src-gen/frontend/index.html` to `lib/frontend`; Theia 1.74 has no head extension point (`preloadTemplate` lands in `<body>`), so the manifest link/theme-color/register script are injected into `lib/frontend/index.html` after the build (idempotent via a marker comment). `yarn watch` skips it.
- `sw.js` = generated config (`buildId` = hash of all cacheable file contents, `assets` = files of `lib/frontend` minus `.map`, `.gz`, `.html`, `sw.js`, manifest) + `pwa/service-worker.js`. Cache-first per-build cache `continuum-workbench-<buildId>`; navigations, non-listed paths (`/services`, `/file/...`), non-GET and Range requests are not handled. Reason navigations must stay on the network: the backend sets the `theia-connection-token` cookie (HttpOnly, SameSite=Strict, per server start) when serving pages. Reason for per-build caches: dev-mode chunk names are not content-hashed.
- New worker: `skipWaiting` + `clients.claim`; `register-sw.js` reloads once on `controllerchange` only if the page started with a controller (matches Theia's `reloadOnReconnect`). Manifest link uses `crossorigin="use-credentials"` (auth proxies). Needs HTTPS or localhost.
- Measured: first load registers + fills 92 files; reload served 95 JS/font/wasm files from the worker, 0 from network; `Page.getInstallabilityErrors` empty. `view container is disposed` page errors also occur on the unmodified :3002 image (not caused by this).
- Specs: `yarn workspace @continuum/workbench test` (`pwa/*.spec.js`, plain node; the service worker is run in a `vm` with stubbed `caches`/`fetch`). Thin variant has no PWA step.
