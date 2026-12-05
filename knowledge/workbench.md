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
  `NodeOutputAddress.ts` — see below (it no longer extracts ids from the storage path). Put testable logic here, keep
  React files thin.
  `common/NodeOutputAddress.ts` (`isReadableOutputReference`, pure boolean) only confirms a stored output value is a
  well-formed `{remote}<folder>/<nodeId>/<execution folder>/output.<port>.<ext>` reference before the read; it no longer
  extracts the node or port id from the path. The node id and output (port) id are threaded down from the run viewer's
  selected node and selected port: `WorkflowViewer` → `NodeOutputViewer` (passes `nodeId` and its `portId` as
  `outputId`) → `TableOutputView` → `DataService.getNodeData(workflowId, nodeId, outputId, page, limit)`, which calls
  `nodeOutputsApi.getNodeOutputPage` with those explicit path params directly (CONTNM-191, fixed 2026-12-04).
  `TableOutputView` shows "This output has no readable location" for a stored value that is not a readable reference.
- Workflow identity and format version (CONTNM-191, 2026-12-04, not committed): the workbench no longer computes a
  workflow id (`Sha256.ts`, `createHash` and `IWorkflow.id` are gone; the server names every run and schedule with
  `UUID.randomUUID()`). `IWorkflow`/`Workflow` carry `version` instead = the workflow file-format version,
  `WORKFLOW_SUPPORTED_VERSION_MIN`/`_MAX` (both 1) in `@continuum/core` (`continuum-core/src/model/WorkflowFormatVersion.ts`;
  keep within what the platform's `WorkflowFormatVersion` accepts). Pure rules in `common/WorkflowFileVersion.ts`
  (`unsupportedFileVersionReason`, `isSupportedVersion`, `workflowVersionOrDefault`, `UnsupportedWorkflowVersionError`;
  the range is injected so specs can use a wide one). New files get MAX; `WorkflowEditorWidget.parseWorkflow` keeps a
  file's own in-range version (no `version` → silent, MAX), and throws `UnsupportedWorkflowVersionError` for a
  numeric/non-numeric version outside the range on both `loadFileContent` and `reloadFromDisk`: the pane shows
  `UnsupportedWorkflowNotice` (`data-testid` `workflow-editor-unsupported-version`), an error toast, any layout-restored
  workflow is dropped, and `WorkflowDocument.blockSaving` stops any save over the file until it is readable again
  (a refused change while a workflow is open keeps the previous content but blocks saving; the disk-change ordering
  lives in the pure `common/WorkflowReloadDecision.ts` `decideReload`). Opening never writes.
  `restoreState` ignores a persisted state whose version is not supported. Run (`WorkflowEditor.onRun`), validate
  (`useConditionValidation`) and schedule (`ScheduleWorkflowDialog` prop `workflowVersion`) send `workflow.version`
  as is; the default (MAX) is applied once, in `parseWorkflow`. Pitfall: node:test specs cannot import `@continuum/core` at runtime (its `dist`
  has extensionless ESM imports → `ERR_MODULE_NOT_FOUND`); import types only, or pass values in.
  `workflow-editor-extension/src/common/WorkflowModelContract.spec.ts` holds compile-time guards (no `id`, numeric
  `version`) on the generated `ContinuumWorkflowModel` and `IWorkflow`.
  `yarn generate:api` (`scripts/generate-api-clients.sh`) works in this codespace: it uses the node_modules
  `openapi-generator-cli` + Java 21 and downloaded the 7.27.0 jar from Maven Central (verified 2026-12-04).
- Loop runtime counts flow from the generated API-server `NodeData` model into shared `IBaseNodeData`
  (`continuum-core/src/types/IBaseNode.ts`) and `LoopNode.tsx`. `LoopNode` passes structured `iterationCount` and
  effective `maxIterations` to `common/LoopPresentation.ts` for display; configured maximum remains in
  `data.properties.maxIterations` for its editor/header role. Progress messages are passed through verbatim as
  explanatory detail; missing structured values never trigger count extraction from message wording. The generated
  `workflow-editor-extension/src/generated/api-server/models/node-data.ts` is regenerated with `yarn generate:api`,
  never hand-edited.
- Schedule round-trip (MINOR, not yet fixed): the workbench encodes `{workflowName}/{scheduleName}.schedule` as the
  stored schedule `name` and parses it back in `WorkflowRunsTree.splitScheduleUri`,
  `ScheduleWorkflowDialog.refreshSchedules` and `WorkflowRunsCommandContribution.toggleAllSchedules`; each schedule
  response already carries `continuumWorkflowModel.name` (the workflow path), which could be used instead of parsing
  the name the workbench itself encoded.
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
- Pitfall: on a fresh `yarn install` the workspace specs and `tsc --noEmit -p workflow-editor-extension` fail with
  `Cannot find module '@continuum/core'` (and follow-on errors such as `WorkflowRunFull.status`) because
  `continuum-core/dist` is not built. Run `yarn workspace @continuum/core build` first (plain `tsc`, ~1 s, output is
  git-ignored). Verified 2026-12-03: afterwards 341/341 specs pass and tsc is clean.
- Without workbench `node_modules` (VPN): a pure `src/common` module with no package imports can be compiled with a
  borrowed TypeScript, e.g. `node continuum-jsonforms-playground/node_modules/typescript/bin/tsc` (5.9.3) with
  `--typeRoots continuum-docs/node_modules/@types --types node --lib es2021,dom --module commonjs --strictNullChecks
  --noImplicitAny --noUnusedLocals --outDir $(mktemp -d) <file>.ts <file>.spec.ts`, then `node --test <out>/*.spec.js`.
  Add `--esModuleInterop` when a spec default-imports `node:assert/strict`. A browser file that imports the generated
  client type-checks with an `axios` stub `.d.ts` passed via `--baseUrl` (only noise: `common.ts` TS2347 from the
  untyped stub); React components cannot be checked this way. Verified 2026-12-01.
  The whole `tsconfig.test.json` this way gives 10 errors / 6 failing specs (missing `@jsonforms/core`, `dompurify`,
  jsdom; `Array.at` vs lib) that are environment noise, not regressions. Verified 2026-12-01.

## Driving the workbench from Puppeteer (verified 2026-12-01 on the 0.0.15 image behind the chart gateway)
- A bare `mouse.click(x, y, { clickCount: 2 })` does NOT raise `dblclick` in headless Chrome: use `mouse.down({clickCount:1}); up; down({clickCount:2}); up`. Needed for opening a run from the Workflow Runs tree and for opening a node's output dialog in the viewer (both are `onDoubleClick`).
- Run: the canvas has a blue `RUN` button (`button` text "RUN"); a toast "Workflow started successfully" has an "Open Viewer" button. A sample run finishes in ~0.25 s, so record node labels with an in-page 40 ms interval (BUSY -> SUCCESS) instead of polling from Node. Node status text is `SUCCESS` (run status `FINISHED`).
- The MQTT WebSocket (`ws://<host>/mqtt`) is created lazily when a run is watched (`ExecutionService.ts`), not on page load; on load only the Theia socket.io WebSocket exists.
- Node output dialog data comes from `GET /api-server/api/v1/data/<runId>/nodes/<nodeId>/outputs/data`; only a run opened from the Workflow Runs history (full run fetch) has `nodeToOutputMap`.
- Theia remembers its layout in localStorage across page loads in one browser (right side bar tab, open editors): never assume the Workflow Runs panel is visible; the tab click toggles it closed when it is already open.
- A fresh workspace shows the "Do you trust the authors" dialog (button "Yes, I trust the authors"); the Welcome page "New Workflow" opens `Untitled-1.cwf`; Ctrl+S opens a "Save As..." dialog with a Name field. Explorer copy/paste by keyboard does not work headless (no clipboard).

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

- Node Outputs dialog (browser-verified, CONTNM-182 round 1 on a codespace build of branch CONTNM-182): `data-testid="node-output-table"` passed to MUI X `DataGrid` lands on the `.MuiDataGrid-root` div; `node-output-unavailable` is the `role="status"` box. The first read is `GET /api-server/api/v1/data/<workflowId>/nodes/<node>/outputs/<port>?page=0&pageSize=25`; the next-page button sends `page=1` on the same path; a scheduled id's `:` is sent as `%3A`. A 404 shows "Output not available" and logs only the 404 response itself (no uncaught error). The grid shows about 10 of the 25 rows at the default dialog size (virtualised). Double-clicking a viewer node opens the dialog only when the node has an entry in `nodeToOutputMap`. Suite: `continuum-system-tests/suites/ui/node-outputs.mjs`.

## Generated API client drift (verified 2026-12-02, CONTNM-182)
- Regenerate the clients after the **last** core spec change of a ticket: even description-only spec edits change the generated doc comments. `scripts/generate-api-clients.sh` runs without a workbench build when `OPENAPI_GENERATOR=$(command -v openapi-generator)` (Homebrew 7.27.0) is set; run it with `bash scripts/...` (it is not executable, and `bash -lc` trips over sdkman under macOS bash 3).
- In the codespace (verified 2026-12-03) `yarn generate:api` works out of the box with the `@openapitools/openapi-generator-cli` devDependency: its 7.27.0 jar is already cached in `node_modules/@openapitools/openapi-generator-cli/versions/`, so no download is needed. The doctor's "openapi-generator: missing" only means no global executable; it does not block regeneration.
- Offline drift check: generate into a temp dir with the script's flags (`-g typescript-axios`, `supportsES6=true,withSeparateModelsAndApi=true,apiPackage=api,modelPackage=models,useSingleRequestParameter=true`), then `diff -rq -x .openapi-generator` against `workflow-editor-extension/src/generated/<name>`.
- The viewer's workflow id comes from two openers: `WorkflowEditorWidget` (after Run) and the run double-click in `WorkflowRunsWidget`; both set `execution.workflowId` and `execution.id` to the same value.
