# Workbench

Layout (`continuum-workbench/`): `continuum-workbench` (Theia app, run target), `continuum-workbench-thin`,
`continuum-core` (shared TS types `@continuum/core`; has a `dist/` that must be rebuilt with `npx tsc` after editing
`src/types`), `workflow-editor-extension` (main extension), `workflow-builder-extension` (chat agent).

## workflow-editor-extension (`src/`)

- `browser/components/node/` — `BaseNode.tsx` (settings gear, status), `LoopNode.tsx/.css` (container node; header
  responsive: hides condition → max → "LOOP" id → collapse text becomes icon; collapsed width 300; no variable chips
  in the body), `BaseEdge`.
- `browser/components/workflow-viewer/` — `WorkflowViewer.tsx` (React Flow viewer, top-right status icon + `HistoryGauge`
  green ≤50 %, yellow >50 %, red >80 %), `HistoryGauge.tsx`. Renders the same `BaseNode`/`LoopNode` as the editor and
  passes `onOpenSettings` (opens `NodeDialog` read-only) and `onViewOutputs` (calls the same `setSelectedNodeId` path
  as double-click) to both node types via inline `nodeTypes` wrappers. The canvas is **not** wrapped in
  `NodeRunProvider`/`NodeAvailabilityProvider`, so `NodeRunActions`/`NodeOfflineIcon` return `null` (no Play/Reset,
  no offline icon). Outputs are also reachable via `onNodeDoubleClick` → `NodeOutputViewer` (unchanged). The read-only
  settings props are built by the pure `common/ViewerNodeActions.ts` (`buildReadOnlyNodeDialogProps`,
  `nodeHasViewableOutputs`), which omits `validationWorkflow`/`validationNodeId`/`flowVariableOutputs` so
  `useConditionValidation` no-ops (no server validate call). `BaseNode`/`LoopNode` gain an optional `onViewOutputs`
  prop that renders a table-icon button (`data-testid="node-outputs-button-<id>"`, always visible, no hover opacity)
  in the header before the Settings gear; the editor never sets it (its outputs button is in `NodeRunActions`).
  Implemented CONTNM-219 (2026-12-29). Browser-verified 2026-12-29 (suite `continuum-system-tests/suites/ui/viewer-node-actions.mjs`,
  46/46): plain nodes show `node-settings-button-<id>`/`node-outputs-button-<id>`, a loop shows `loop-settings-button` plus
  `node-outputs-button-<id>` only when the loop box itself has an entry in the run's `nodeToOutputMap` (its members usually do,
  the box itself often does not — a naturally occurring AC-3 case, not forced); both buttons are always visible (computed
  opacity > 0 with no hover/focus/selection); no `node-play-button-*`/`node-reset-button-*`/offline icon anywhere in the
  viewer; double-click still opens outputs; a loop's read-only settings show condition/maxIterations plus the
  `useConditionValidation` "Condition not checked. The validation service may be unavailable." banner (visual confirmation of
  no validate call); a node whose run-record snapshot has no `propertiesSchema` (simulated via response interception) opens the
  dialog read-only with JSONForms' own "No applicable renderer found." in the Properties tab, not a throw or blank page.
- `browser/widgets/workflow-viewer/WorkflowViewerWidget.tsx` — Theia widget; subscribes to live updates
  (`ExecutionService.watch`) and passes status/outputs/history counts down; for stored runs fetches via
  `WorkflowRunsService`. After Terminate it sets NO status itself: it shows the status the platform reports (the live
  update first; the platform pins every update after the terminate signal to `TERMINATED`, so a run that finishes inside
  the 5 s grace window shows `TERMINATED`) and, as fallback for a stuck run that publishes nothing, polls `getRunById`
  via `common/AwaitFinalStatus.ts` (`awaitFinalStatus`, 2 s / 30 s; stops on dispose, a final live status, or a newer
  read-back) and shows the recorded status. The `readbackToken` is taken (`++`) ONLY after a terminate call was
  accepted, right before the poll starts; Cancel and a refused Terminate must not touch it (a stuck run would stay
  RUNNING). When the poll ends with no final status and is not superseded, one warn toast is shown. The rule for
  applying a result is the pure `readbackOutcome`/`isReadbackSettled` in the same module (specs). The module also
  holds the one `TERMINAL_STATUSES`/`isTerminalStatus` (CONTNM-191, 2026-12-06). Browser-verified 2026-12-06 (suite
  `terminate-status.mjs`, 52/52 with the rerun of `again`): the viewer's toolbar status is an ICON in
  `.react-flow__panel.top.right` of the widget `[id^="continuum-workflow-viewer:widget"]` (spinner = RUNNING, MUI
  `PowerSettingsNewIcon` = TERMINATED, `CancelIcon`, `ChecklistRtlSharpIcon`, `ClearSharpIcon`), the Cancel/Terminate
  buttons (`.react-flow__panel.bottom.center`, label text upper-cased by CSS) are shown until the status is final. A
  healthy loop is TERMINATED in the viewer ~0.1-0.2 s after the click (live update); a stuck self-starving run is
  stopped by the api-server 5.0 s after the click and the platform's LIVE update then turns the toolbar (4.9 s), the
  poll having read RUNNING at 0/2/4 s and stopping without another read; only with the live channel down (WebSocket to
  `/mqtt` failing) the read-back shows it, at the first read after the record is final (6.1 s). Platform answers:
  Terminate of a run the api-server already stopped ~5 s earlier is a timing race: 204 (accepted again; a second
  read-back replaces the first) or 404 (Temporal workflow already closed) — both seen in repeated runs; Terminate/Cancel
  of a FINISHED run is 404 "Workflow not found". Theia shows a notification in the toast stack AND the centre list (two
  DOM elements per toast) and shows an identical open message only once. The error toast text is built by
  `common/FailureToast.ts` `failureToastText` and reads "Failed to terminate workflow: 404" once (a real 404 has no
  status text; a browser-simulated one reads "404 Not Found"); verified in the browser (the doubled prefix is fixed).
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
  - Node-definition refresh (shipped, FE round 2026-12-09; open/reload made non-blocking and queued in round 43): `common/NodeDefinitionRefresh.ts` (`refreshNodeDefinitions`,
    `blockingFailures`, `withTimeout`) + `WorkflowNodeDefinitionRefresher`. Open/reload = best-effort, in the background, 5 s timeout per
    lookup counted from request start (`DEFINITION_LOOKUP_TIMEOUT_MS`, exported from `NodeDefinitionRefresh.ts`, shared by the scheduler and Run/Play), failure -> saved definition + `messageService.warn`. Full Run /
    Play = all-or-nothing: `unavailable` (network, 5xx, timeout) and `rejected` (other 4xx, via `DefinitionLookupError.status`,
    message "node definition lookup failed (HTTP n)") block. A 404 (`missing`) means the node type is unregistered and the
    platform cannot run it (task queue comes from the registry; a missing queue is retried up to 500 times, so a run waits
    instead of failing): `common/UnregisteredNodeBlock.ts` blocks a full Run when any node is unregistered and a Play only
    when an unregistered node is in `executionImpact(...).executing` (computed after `select`); expired nodes never block.
    Never claim an unregistered node runs with its saved definition. `common/WorkflowBaseline.ts` `adoptRefreshedBaseline` (pure, specced) decides the
    document baseline: refresh never dirties/writes; `persistRunCache` writes the baseline, so a Play may persist refreshed
    definitions. Open/reload no longer wait for lookups (round 43, see "Round 43" below): `useBackgroundDefinitionRefresh` ->
    `common/BackgroundRefresh.ts`; `reloadFromDisk` renders at once, so there is no `ReloadAfterLookup` any more. Availability
    state rules (`planCheck`, `applyCheckOutcome`, `resetCheckState`, `availabilityRunNote`) are pure in
    `NodeAvailabilityWarning.ts`; the hook sets `checkFailed` on a failed check.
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
- Schedule grouping (CONTNM-191, built 2026-12-06 on workbench branch CONTNM-191, uncommitted; specs + tsc verified,
  browser NOT VERIFIED): the dialog sends `buildCreateScheduleRequest` (`src/common/ScheduleRequest.ts`): label as
  schedule `name` (letters/digits only, `ScheduleLabel.ts`), real workflow path as `continuumWorkflowModel.name`, so a
  scheduled run's `workflowUri` (`WorkflowStatusReporter.kt:96` = `workflow.name`) is the plain path like a manual run's.
  `toSchedule` exposes `IWorkflowSchedule.workflowName` (= `continuumWorkflowModel.name`); `IWorkflowRunItem.scheduleId`
  is new. `ScheduleOwnership.ts` (`isScheduleOfWorkflow`/`schedulesOfWorkflow`, plain `===`) is the one rule for the
  dialog list, `WorkflowRunsCommandContribution.toggleAllSchedules` and the tree. Tree: `RunGroups.ts` (`RunGroup` =
  manual | schedule | scheduled-unlabelled, `runGroupFilter`, order: label case-insensitive then id, manual last, node id
  `schedule:<workflowUri>:<scheduleId|manual|scheduled>`), `RunGroupLoading.ts` (`loadRunGroups(source, workflowPath)`,
  I/O injected as `RunGroupSource`; time filter and page size live in the source closure), `WorkflowRunsService.getRunsByGroup`.
  Failure rules: schedule list fails -> logged, groups = manual + `(scheduled runs)` (`scheduleId=isnotnull=true`); a
  failing group query drops only that group; empty groups hidden. Manual group caption `(manual / deleted schedules)`.
  `ScheduleNode` holds `group: RunGroup`; "Load more" takes the workflow from `parent.parent` (the `WorkflowNode`), never
  from an id string. `WorkflowRunsTree` injects `WorkflowScheduleService` (bound in the tree container if unbound). No
  fallback for old `<path>/<label>.schedule` data (pre-1.0 policy). Pitfall: `workflow_runs.schedule_id` is
  `REFERENCES workflow_schedules ON DELETE SET NULL` (`schema.sql:26`), so runs of a deleted schedule fall into the
  manual group. The backend's own OpenAPI texts still advertise the old encoding until the platform docs task lands, and
  `src/generated/api-server/models/create-workflow-schedule-request.ts` carries that comment until the client is regenerated.
- Run filters on `GET /api/v1/workflow-runs` (verified live 2026-12-05/06 on the local api-server, read-only): manual runs
  need `scheduleId=isnull=true` (27/27 of a tenant's manual runs); `scheduleId==null` and `scheduleId!=null` are
  400 (value of the wrong type); `scheduleId==<uuid>`, `=in=`, `=out=`, `=isnotnull=true` are accepted (200);
  `=out=(...)` excludes null rows (SQL NOT IN). The quoted form `scheduleId=="<uuid>"` (what `runGroupFilter` sends,
  through `rsqlComparison`) is also 200, alone and combined as `workflowUri=="a/b.cwf";scheduleId=isnull=true`
  (probed 2026-12-06 with `x-continuum-user-id: anonymous`); against a real scheduled run it is still unproven here.
- Pitfalls: the UI suites that click the Runs-tree group caption (`loops-dialog.mjs` `openStoredLoopRun`, `node-outputs.mjs`
  `tree`/`scheduled`) now use `MANUAL_GROUP_LABEL` from `suites/ui/lib.mjs` (`(manual / deleted schedules)`; updated
  2026-12-06, not yet run live), and the Runs-tree navigation helpers (`showRunsPanel`, `expandRunFolder(page, runId)`,
  `clickRow`, `visibleRows`, `waitFor`) live in `lib.mjs`; the new `schedule-groups.mjs` relies on MUI/Theia selectors (no
  test ids) such as `button[aria-label="schedule workflow options"]`, `.workflow-runs-toolbar` select and
  `button[aria-label="Refresh"]`, Lumino `.lm-Menu-item` for the right-click menu (all verified live 2026-12-06 against the
  rebuilt :3002 image: 22/23 `schedule-groups` checks pass; the one failure is the product defect below); scheduled run ids are `<scheduleId>-<RFC 3339 seconds>`, so
  two triggers of one schedule inside one second collide (wait >= 2 s). `yarn generate:api` works here through the repo's
  own `node_modules/.bin/openapi-generator-cli` (generator jar from Maven Central) even though the doctor reports a global
  `openapi-generator` as missing.
- Fresh puppeteer browser against the compose workbench (verified 2026-12-06): Theia shows a workspace-trust modal over the
  default workspace `/home/continuum/workspace` that swallows every click (a hidden `Custom` click then finds no From/To
  field). `showRunsPanel` in `suites/ui/lib.mjs` answers it through `trustWorkspace`. The Runs tree folder rows merge a
  single-child folder chain (`a:b/<runId>`); a name's folders are its `workflowUri` split on `/` only
  (`src/common/WorkflowUriPath.ts`), so a colon in the first segment stays in the folder caption (scenario
  `schedule-groups` `uri-colon`; a name starting with `/` would not exercise it). `Open in Editor` (`toFileUri` =
  `new URI().withScheme(scheme).withPath(name)`) on `a:b/<runId>/colon.cwf` opens a tab with id
  `shell-tab-continuum-workflow-editor:widget:file:///a%3Ab/<runId>/colon.cwf` (editor breadcrumb `a:b > <runId> > colon.cwf`);
  the missing file raises a page error `EntryNotFound ... ENOENT ... open 'a:b/<runId>/colon.cwf'` (leading `/` dropped, the
  single-letter `a:` looks like a drive letter to the path layer; NOT VERIFIED as the cause); a normal name gives `open '/systest/...'`.
  The workbench build keeps no `console.log` output (the opener's `canHandle`/`create widgett` logs never reach the page console).
- Runs-tree folder id collision (found 2026-12-06 browser round 2; FIXED in source by the pure `common/WorkflowFolderTree.ts`,
  ids `folder:<full path from the root>`; BROWSER-VERIFIED 2026-12-06 round 3 on the rebuilt image, `uri-colon`: `folder:systest/<id>`
  and `folder:a:b/<id>` are distinct, both expand to their workflows and runs). The row's tree id is in `data-node-id` on the
  expansion toggle (folders/workflows/groups) and in `id` on the caption `.theia-TreeNodeSegmentGrow`.
- Runs-tree "Load more…" for the workflow list (FR-7.1, fixed in source; BROWSER-VERIFIED 2026-12-06 round 4): the sorted distinct-URI
  pages split folders, so the tree is rebuilt from ALL URIs loaded so far (`WorkflowTreeReload.ts` `appendUniqueUris` /
  `carryTreeState`; expanded/selected carried by id; a NEW parent folder that a later page adds starts collapsed, so an old open folder
  is hidden until that parent is opened). Suite: `schedule-groups` `workflows` lays out `<runId>/sub-a/wf-00..10` + `sub-b/wf-11..20`
  (any 11 sorted URIs cross a page boundary) and checks unique ids, open folders kept, Refresh / page-size change reload from page 0.
- Runs-tree rendering pitfall (verified round 3): the tree widget renders only rows near the viewport (53 of 54 rows at 1000 px,
  scroll container = the `overflow-y:auto` ancestor of the rows), so with >~50 rows loaded the root "Load more..." is not in the
  DOM until the tree is scrolled down; a long-lived stack (400+ workflows in 24 h = 9 pages of 50) needs that. Use
  `scrollTreeToEnd` in `suites/ui/lib.mjs` (it picks the first VISIBLE `.theia-TreeNode`, hidden panels hold other trees).
- Runs-tree "Load more..." defect (found 2026-12-06, code unchanged since CONTNM-167; FIXED in the workbench source the same
  day and BROWSER-VERIFIED on the rebuilt image: group paging, and the root list requests page 1, 2, 3, ... once each): `WorkflowRunsTree.loadMore` assigned `parent.children` and
  called `fireChanged()`. Cause (read in `@theia/core` `tree.js` / `tree-widget.js` / `tree-iterator.js`): the widget
  builds its rows with `TopDownTreeIterator` (`pruneSiblings`), which steps through each node's `nextSibling`; direct
  assignment never linked the new nodes, left the old last run pointing at the removed "Load more" row and did not
  register the new nodes in `tree.nodes`, so the view stayed on the old rows (collapse + re-expand worked because
  `resolveChildren` then went through `setChildren`). Fix: `loadMore` passes the merged children to `this.setChildren`
  (it re-links siblings/parents recursively and fires the change); page merging is the pure `common/PageAppend.ts`
  (`appendPage`, drops the clicked row, skips ids already shown). Do NOT use `refresh(parent)` for the root: it would
  reload page 0. The toolbar page size also pages the workflow list; `schedule-groups` `paging` narrows the toolbar with
  the Custom From/To fields (set the `datetime-local` input through the native value setter plus an `input` event) so the
  scenario's workflow stays on page 1.
- Fixed and browser-verified (2026-12-06, item 6 round 4: split folder across pages, unique node ids, open folders stay open, refresh and page-size change reload from page 0): the root workflow list used to merge pages by top-level id, so a folder split by
  a page boundary (the API sorts URIs) was a second top-level row, and with full-path ids it even got the id of a nested
  folder. `WorkflowRunsTree` now keeps every loaded URI (`loadedWorkflowUris`, reset by `loadWorkflowTree(root, 0)`, which
  every root reload goes through: refresh, time filter, page size; a generation counter drops a "Load more" that was loading
  during a reload) and "Load more" rebuilds `workflowFolderTree(allUris)` into the root with one `setChildren`, carrying the
  expanded and selected flags by node id (`common/WorkflowTreeReload.ts`: `appendUniqueUris`, `carryTreeState`; Theia's
  `onNodeRefreshed` then refreshes the expanded children, so an expanded workflow reloads its groups and its expanded groups
  collapse). `mergeFolderChildren` is gone. A failed "Load more" leaves the tree and its "Load more" row unchanged.
  Open (MINOR): the schedule label is sanitised to letters/digits silently; the dialog no longer shows a hint of what
  will be stored (a label `a-b 1` is saved as `ab1`).
- `runGroupFilter` wraps the toolbar time fragment in parentheses (`...;(updatedAt>=...;updatedAt<=...)`): RSQL `,` is OR
  and binds weaker than `;`. Probed 2026-12-06: the api-server accepts the parenthesised group (200).
- Was an open minor defect (seen 2026-12-06 once root "Load more..." works; FIXED in source, see the note above, browser run
  pending): each workflow page built its own folder tree, and a
  single-child folder chain is collapsed per page, so the same logical folder gets different ids on different pages and is
  not merged: at page size 10 over the 24 h window the root showed `.ui-test-tmp` and the sibling row
  `home/continuum/workspace/.ui-test-tmp/systest-…` (should be nested), `systest` plus separate `systest/<runId>` rows. The
  workflows are all reachable, only the folders are duplicated. Suites cope in `lib.mjs` `expandRunFolder` (expands every
  collapsed `systest` row, clicks the root "Load more..." until the run folder shows).
- The Runs tree renders only the rows in view: scenarios that read a long tree (a stack that ran the suites has dozens of
  `systest/<runId>` folders and more than 50 workflows per day) use `launch({ height: 2000 })` and
  `showOnlyRunsSince` (Custom From/To) to keep the tree short.
- Suite pitfalls: MUI buttons are upper-cased by CSS, so `innerText` is `SCHEDULE WORKFLOW` (match case-insensitively);
  a `RegExp` passed into `page.evaluate` as `.source` loses its flags.
- `generated/` — OpenAPI clients (never hand-edit).
- Node Docs tab title: `NodeDocsWidget.updateTitle` uses `nodeDocsTitleLabel(nodeId, displayName)` (`src/common/NodeDocsTitle.ts`):
  `Docs: <display name>`, or `Docs: <whole node id>` when the name is missing/blank; the caption stays the full node id. The
  only opener, `NodeExplorerTreeWidget.openNodeDocumentation`, passes the leaf's `node.name` via `nodeDocsOpenParams` (pure `src/common/NodeDocsOpen.ts`, with `nodeDocsWidgetParams` and `nodeIdOfDocsUri`; no Theia imports, so tree -> widget options -> title is covered by `NodeDocsOpen.spec.ts`) (registry
  `NodeExplorerItem.name`) as the `displayName` open option (`NodeDocsOpenerOptions` -> `NodeDocsWidgetOptions`, also
  through `showNode` for the reused preview tab). Never derive the label by cutting the id at a `.` (it used to give
  `TextNormalizerNodeModel`). `NodeExplorerTreeSearch.getParentPaths` still splits the tree's own `category/sub/node` path
  ids on `/` (ids the frontend builds itself in `NodeExplorerTree.toTreeNode`), not a backend id.
  Pitfall (frontend review): `NodeDocsWidgetFactory` caches widgets by URI, but Theia's `WidgetManager` keys on the full
  serialised widget options, so any new option such as `displayName` becomes part of the cache key; keep such options a
  pure function of the node.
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
- Default themes: Theia `light` / `dark`, chosen once by OS `prefers-color-scheme` (`defaultTheme` object in `continuum-workbench/package.json` and `continuum-workbench-thin/package.json`). It is only the default of `workbench.colorTheme`; a user-picked theme in `~/.continuum/settings.json` wins. Not live: OS changes apply on reload. Continuum Light/Dark stay selectable.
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

## Node status NOT_REQUESTED in the viewer (partial runs; browser-verified 2026-12-07, CONTNM-193)
- `NOT_REQUESTED` (a node a partial run left out: unrelated to the target, or downstream of it; it can still hold a cached output in the run's `nodeToOutputMap`) is the 12th `NodeStatus`, mirrored in `IBaseNode.ts` and `common/ExecutionStatusPresentation.ts` (label "Not requested", `text.disabled`, `working: false`). It is deliberately **badge-less**, so there is no status icon and no tooltip: CONFIGURED, BUSY, PRE/POST_PROCESSING, NOT_REQUESTED and unknown statuses have no badge (`NodeStatusBadge` returns `null`, `NodeStatusPresentation.tsx:43`), and the presentation `description` is used only by the badge tooltip. The spec asserts `badge === undefined`.
- Rendering (six Theia themes, suite `continuum-system-tests/suites/ui/partial-run-status.mjs`, 57 checks, about 4 minutes): class `node-status--not_requested` on the wrapper's direct child `.node-body`, caption and border `--mui-palette-text-disabled`, wrapper `opacity: 0.55`, 2 px dashed border (the shared skipped/cancelled/not-requested group, `components/node/BaseNode.css:183-189`), `.status-badge` present but 0 x 0 px with no svg. Selectors: `.react-flow__node[data-id=...] > .node-body.node-status--not_requested`; for a loop `[data-testid="loop-node-<id>"]`.
- Pitfall: `LoopNode.css:16-24` overrides that group, so a Loop box with SKIPPED, CANCELLED or NOT_REQUESTED status is never dimmed (opacity 1, no border); only its label and its members change (existing behaviour for skipped and cancelled loops).
- Contrast (measured with WCAG, computed and pixel-checked; normal text needs 4.5:1): the 0.55 wrapper opacity fades the caption too, and a child cannot undo a parent's opacity. Caption of SKIPPED, CANCELLED and NOT_REQUESTED: Continuum Dark 1.84, Continuum Light 1.47, Dark (Theia) 2.00, Light (Theia) 1.49, High Contrast 3.08, High Contrast Light 1.97. For comparison SUCCESS is 6.0 (dark) and 3.97 (light), FAILED 3.06 (dark) and 4.35 (light). `text.disabled` has no contrast guard in `TheiaPaletteMapping.ts`. The user accepted the current contrast for this task; no CSS change was made.
- The viewer draws an edge as its recorded status says (DELIVERED -> `continuum-edge--delivered`, BROKEN -> `continuum-edge--broken` plus a break mark, null -> no class), so a green delivered edge can end at a dimmed node that never ran and a broken mark can sit in front of a Not requested node (cached outputs count as delivered; a SKIPPED source gives BROKEN). Changing that is a backend change to the stored edge status.
- Data flow: the workbench derives no run state from node statuses. Run status and icons come verbatim from the orchestrator (`IJobUpdate.status` live, `WorkflowRun.status` on load: `WorkflowViewer.tsx`, `WorkflowRunsTreeWidget.tsx`, `AwaitFinalStatus.ts`); `progressPercentage` is never read (the "0%" ring in the viewer toolbar is the history gauge); `workflowType` is a plain string nobody branches on, so an `IPartialWorkflow` run shows up in the Runs tree and viewer like any run. The viewer (`browser/components/workflow-viewer/WorkflowViewer.tsx`, hosted by `WorkflowViewerWidget.tsx`) loads the record by REST (`getRunById`) and then follows the run's live updates (`ExecutionService.watch`, MQTT), replacing `workflow`, `status` and `nodeToOutputsMap` from each message.
- (Before the Play feature: the workbench had no trigger for a partial run; the Play button now starts one, see the Play section below. For fixtures:) Start a full run over REST, take `data.nodeToOutputMap` from its record, `POST /api/v1/workflow/partial` with `{workflow, targetNodeId, nodeToOutputsMap}`, and open the run from the Runs tree (manual runs sit under `MANUAL_GROUP_LABEL` in `suites/ui/lib.mjs`); the suite does exactly that.
- Output dialog: the workbench requests outputs with the id of the open run. The API follows a cached producer reference for an `IPartialWorkflow` run only after confirming that the caller owns both the partial and producer runs, so same-owner cached outputs may be read through the partial-run id. A missing or foreign producer returns 404 and the dialog shows "Output not available"; a `NOT_REQUESTED` node without an output also has nothing to preview. The API behavior is covered by service tests and the k6 suite; browser rendering of a reused output after this change is NOT VERIFIED.
- Not verified: the live MQTT update of a *running* partial run in the viewer (the optional scenario crashed and was removed), the selection glow, screen readers, browsers other than Chromium.

## Driving the workbench from Puppeteer (verified 2026-12-01 on the 0.0.15 image behind the chart gateway)
- A bare `mouse.click(x, y, { clickCount: 2 })` does NOT raise `dblclick` in headless Chrome: use `mouse.down({clickCount:1}); up; down({clickCount:2}); up`. Needed for opening a run from the Workflow Runs tree and for opening a node's output dialog in the viewer (both are `onDoubleClick`).
- Run: the canvas has a blue `RUN` button (`button` text "RUN"); a toast "Workflow started successfully" has an "Open Viewer" button. A sample run finishes in ~0.25 s, so record node labels with an in-page 40 ms interval (BUSY -> SUCCESS) instead of polling from Node. Node status text is `SUCCESS` (run status `FINISHED`).
- The MQTT WebSocket (`ws://<host>/mqtt`) is created lazily when a run is watched (`ExecutionService.ts`), not on page load; on load only the Theia socket.io WebSocket exists.
- Node output dialog data comes from `GET /api-server/api/v1/data/<runId>/nodes/<nodeId>/outputs/data`; only a run opened from the Workflow Runs history (full run fetch) has `nodeToOutputMap`.
- Theia remembers its layout in localStorage across page loads in one browser (right side bar tab, open editors): never assume the Workflow Runs panel is visible; the tab click toggles it closed when it is already open.
- A fresh workspace shows the "Do you trust the authors" dialog (button "Yes, I trust the authors"); the Welcome page "New Workflow" opens `Untitled-1.cwf`; Ctrl+S opens a "Save As..." dialog with a Name field. Explorer copy/paste by keyboard does not work headless (no clipboard).
- Pitfall (found while browser-testing CONTNM-219's AC-5): when a REST response is modified through `launch()`'s `intercept`
  option to simulate a run-record shape the server never actually sends (e.g. a node snapshot with its `propertiesSchema`
  stripped), the viewer's live MQTT subscription (`WorkflowViewerWidget.ws.onmessage`, opened unconditionally by
  `ExecutionService.watch` regardless of how the initial REST read was served) re-delivers the real, unmodified snapshot and
  silently overwrites the simulated one on `update()`. Block the MQTT WebSocket too (the `terminate-status.mjs` `noLive`
  pattern: override `window.WebSocket` via `page.evaluateOnNewDocument` to redirect any `/mqtt` URL to an unreachable host,
  and allow-list the resulting `live-channel-blocked` connection error) whenever a scenario needs the browser to see ONLY a
  REST-intercepted shape of a run record.

## Conventions

MUI v5 (`@mui/material`, icons; no `@mui/x-charts` installed). Settings dialog expand/collapse icon is reused for loop
collapse. Specs: `yarn workspace @continuum/workflow-editor-extension test`; typecheck `npx tsc --noEmit`.
Release notes: `continuum-workbench/release_notes/RELEASE_NOTES_v0.0.16.md` (known stale in places; no `release/0.0.16` tag exists yet, root `package.json` is `0.0.16`, so that is the file to edit).

## PWA (continuum-workbench/continuum-workbench/pwa, verified in headless Chromium on a local backend, port 3009)
- `yarn build` = `theia build` then `yarn build:pwa` (`pwa/build-pwa.js`), because `theia build` re-copies `src-gen/frontend/index.html` to `lib/frontend`; Theia 1.74 has no head extension point (`preloadTemplate` lands in `<body>`), so the manifest link/theme-color/register script are injected into `lib/frontend/index.html` after the build (idempotent via a marker comment). `yarn watch` skips it.
- `sw.js` = generated config (`buildId` = hash of all cacheable file contents, `assets` = files of `lib/frontend` minus `.map`, `.gz`, `.html`, `sw.js`, manifest) + `pwa/service-worker.js`. Cache-first per-build cache `continuum-workbench-<buildId>`; navigations, non-listed paths (`/services`, `/file/...`), non-GET and Range requests are not handled. Reason navigations must stay on the network: the backend sets the `theia-connection-token` cookie (HttpOnly, SameSite=Strict, per server start) when serving pages. Reason for per-build caches: dev-mode chunk names are not content-hashed.
- New worker: `skipWaiting` + `clients.claim`; `register-sw.js` reloads once on `controllerchange` only if the page started with a controller (matches Theia's `reloadOnReconnect`). Manifest link uses `crossorigin="use-credentials"` (auth proxies). Needs HTTPS or localhost.
- Measured: first load registers + fills 92 files; reload served 95 JS/font/wasm files from the worker, 0 from network; `Page.getInstallabilityErrors` empty. `view container is disposed` page errors also occur on the unmodified :3002 image (not caused by this).
- Specs: `yarn workspace @continuum/workbench test` (`pwa/*.spec.js`, plain node; the service worker is run in a `vm` with stubbed `caches`/`fetch`). Thin variant has no PWA step.

- Node Outputs dialog (browser-verified, CONTNM-182 round 1 on a codespace build of branch CONTNM-182): `data-testid="node-output-table"` passed to MUI X `DataGrid` lands on the `.MuiDataGrid-root` div; `node-output-unavailable` is the `role="status"` box. The first read is `GET /api-server/api/v1/data/<workflowId>/nodes/<node>/outputs/<port>?page=0&pageSize=25`; the next-page button sends `page=1` on the same path; a scheduled id's `:` is sent as `%3A`. A 404 shows "Output not available" and logs only the 404 response itself (no uncaught error). The grid shows about 10 of the 25 rows at the default dialog size (virtualised). Double-clicking a viewer node opens the dialog only when the node has an entry in `nodeToOutputMap`. Suite: `continuum-system-tests/suites/ui/node-outputs.mjs`.

## Generated API client drift (verified 2026-12-02, CONTNM-182)
- CONTNM-203 (2026-12-11): `yarn generate:api` regenerated 9 files under `src/generated/api-server/` (+28/-16) for the springdoc 3.2.1 specs; `tsc --noEmit` and 830 extension tests pass. `scripts/generate-api-clients.sh` works offline from `node_modules/.bin/openapi-generator-cli` (jar cached); verify non-destructively by copying the workbench (symlinked `node_modules`) plus `continuum-platform-core/docs/api` into a temp dir (the script resolves the spec dir as `$root/../continuum-platform-core/docs/api`) and `diff -r`-ing `src/generated/`. Hand-written code does not consume the generated page types (`common/RunsPage.ts` has its own `PagedModel<T>`, `FlowVariablePresentation.ts` its own `inheritedValue?: unknown`), so tightened generated models do not ripple. `release_notes/RELEASE_NOTES_v0.0.16.md` uses `- **Bold title**: ...` bullets plus a PR/Ticket table; keep that style.
- CONTNM-193 (updated 2026-12-08): regenerated `src/generated/api-server/` from the final platform OpenAPI specs with `yarn generate:api`; `node-data.ts` includes `NotRequested`, `workflows-api.ts` includes `startPartialWorkflow`, and `start-partial-workflow-request.ts` is present. The editor extension tests and build pass. Nothing outside `src/generated/` imports `NodeData`, `NodeDataStatusEnum` or `NodeProgressStageStatusEnum`, so status-enum drift was type-level only; there is still no UI trigger for starting a partial run. Regenerate clients after any later core spec change.
- Regenerate the clients after the **last** core spec change of a ticket: even description-only spec edits change the generated doc comments. `scripts/generate-api-clients.sh` runs without a workbench build when `OPENAPI_GENERATOR=$(command -v openapi-generator)` (Homebrew 7.27.0) is set; run it with `bash scripts/...` (it is not executable, and `bash -lc` trips over sdkman under macOS bash 3).
- In the codespace (verified 2026-12-03) `yarn generate:api` works out of the box with the `@openapitools/openapi-generator-cli` devDependency: its 7.27.0 jar is already cached in `node_modules/@openapitools/openapi-generator-cli/versions/`, so no download is needed. The doctor's "openapi-generator: missing" only means no global executable; it does not block regeneration.
- Offline drift check: generate into a temp dir with the script's flags (`-g typescript-axios`, `supportsES6=true,withSeparateModelsAndApi=true,apiPackage=api,modelPackage=models,useSingleRequestParameter=true`), then `diff -rq -x .openapi-generator` against `workflow-editor-extension/src/generated/<name>`.
- The viewer's workflow id comes from two openers: `WorkflowEditorWidget` (after Run) and the run double-click in `WorkflowRunsWidget`; both set `execution.workflowId` and `execution.id` to the same value.
- Node Docs tab in the browser (verified 2026-12-06, CONTNM-191 item 5): the title shows `Docs: <display name>`. A bottom-panel tab is `li#shell-tab-continuum-node-docs:widget:continuum-node-docs://<lower-cased node id>` with class `lm-TabBar-tab` (this Theia has no `p-TabBar-*`); it has **no `title` attribute**: the caption (full node id) appears as a `div.theia-hover` tooltip when the real mouse hovers the tab. The Node Explorer info icon shows only on row hover. A fresh headless browser shows the workspace-trust dialog first. Pitfall (fixed in CONTNM-191, browser-verified 2026-12-06 round 2: double-click pins, preview label computed `font-style: italic`, pinned `normal`, next node opens a second tab): Theia 1.74 Lumino tab classes are `lm-TabBar-*`; `NodeDocsOpenHandler.setupTabDoubleClick` and `continuum-overrides.css` used `p-TabBar-tab`, so a double-click never pinned a preview tab and previews were not italic. Check the served bundle (`docker exec continuum-workbench grep -o "closest(.[^)]*TabBar-tab.)" /app/lib/frontend/workflow-editor-extension_lib_browser_WorkflowEditorExtentionModule_js.js`) to confirm a rebuild finished before blaming a failing check. Still stale: `icons/fa-import.css:16` (`.p-TabBar-tabIcon`, workflow tab icon padding only). Suite: `continuum-system-tests/suites/ui/node-docs.mjs`. Puppeteer `mouse.click` takes `count: 2` for a double click (`clickCount` is ignored).

## Editor mutation paths that bypass the component lock (verified in code 2026-12-08, CONTNM-193 round 2 planning)
- `WorkflowEditor.tsx` guards edits with `isActive` (node/edge changes, connect, delete key, dialog read-only), but `WorkflowEditorWidget.tsx` mutates `this.reactFlow` directly in `addNode` (Node Explorer drop, ~line 438), `pasteNodes`, `cutSelectedNodes`, `undo` and `redo` (`reactFlow.setNodes/setEdges/addEdges`), so any new editor lock must also guard those widget methods. `workflow.active` is persisted into the `.cwf` (it is not a transient run lock). `tsconfig.test.json` compiles only `src/common`, so logic that needs a spec must live there. Round-1 `startPartialWorkflow` has no caller in the editor until the Play feature lands.


## Play on a node: inline partial run, live statuses, editor lock (CONTNM-193 round 2; built with tsc, specs 532 pass, extension `yarn build` ok; browser behaviour NOT VERIFIED yet)
- Pure modules in `workflow-editor-extension/src/common/` (all with specs): `NodeFingerprint` (per-node hash of node data and its upstream), `PartialRunScope` (units: a node, or an outermost loop with its members; `resetScope`, `requiredFeeds`), `PartialRunCache` (`record`/`select`/`evict`; it sends only a cache the platform accepts: the platform's cache-consistency rule is enforced by dropping stale entries and cascading the drop forward in `select`, see "Play is never blocked client-side" below), `MergedRunDisplay` (what the canvas shows), `RunResultInvariant` (spec helper for the "no result without every ancestor validly cached" invariant), `EditorRunState` (reducer: idle/starting/running/ended; failed start restores the previous ended run), `RunStatusOverlay`, `EditorLock`, `NodePlayPresentation`, `PartialRunSession` (start, watch live updates, read the stored run after start / socket close / 30 s quiet, 120 s poll limit then `unconfirmed`), `PartialRunMessages`.
- Wiring: `components/workflow-editor/useEditorRun.ts` owns state, cache ref (recorded once per ended run with the start-time graph) and session; `WorkflowEditor.tsx` derives `isLocked = workflow.active || run locked` (transient, not saved) and passes it as `isActive` to `useLoopCanvas`, which also applies the overlay after `makeDisplayNodes`. Node buttons: `node/NodeRunActions.tsx` reads `NodeRunContext`; `RunStatusPanel.tsx` (Stop; Terminate when CANCELLING); `EditorOutputDialog.tsx` reuses `NodeOutputViewer`; `workflow-viewer/RunStatusIcon.tsx` is shared with the viewer.
- Lock guards: the widget methods listed above call `refuseWhileLocked()` (warning toast); `canUndo`/`canRedo`/`hasClipboardContent` return false while locked. While locked `onNodesChange` passes only select and dimension changes; `nodesDraggable`/`nodesConnectable` are off.
- Right-click entry `workflow-editor.viewNodeOutputs` (shown only when the right-clicked node has outputs; the widget keeps `contextNodeId` after the menu closes).
- Pitfall (design): a live update can be lost (published before the subscription, socket drop), hence the stored-run read; the first final status wins.
- Selectors: `node-play-button-<id>`, `node-reset-button-<id>`, `node-outputs-button-<id>`, `run-status-panel`, `run-status-icon`, `run-stop-button`, `run-terminate-button`, `run-workflow-button`.

### Play fix round 1 (CONTNM-193; specs, tsc and extension build pass; browser NOT VERIFIED)
- A failed Stop dispatches `stop-failed` (Stop enabled again); Stop is offered only per `canRequestStop` (running, no stop under way, not CANCELLING/TERMINATING; never while `starting`).
- `PartialRunSession` re-arms its quiet timer after `unconfirmed`, so polling continues at the quiet-period pace; the panel then shows `run-unlock-button` ("Status unknown - unlock"): `unlock` disposes the session and ends the run with the non-final status `UNKNOWN`, which is never cached.
- `PartialRunSession.start` checks `disposed` after the start request returns, so no watcher leaks when the editor closes mid-start.
- `PartialRunCache.record` stores nothing of a loop unit unless the loop node itself is SUCCESS/WARNING.
- Missing prior results never block Play: `select` returns only still-valid cached ancestors (fingerprint match, required port usable, cached providers retained); any required ancestor not sent is run by the platform. A loop before the target is reused whole only when all members have valid entries (the loop's own entry is optional) and its required feeds are reusable; otherwise the whole loop and downstream cache are dropped for this run. `record` stores succeeded ancestor units of the run. A separate current safeguard can block Play if its preparation fails or it would execute an unregistered node; it checks exactly the node ids sent as reusable. `playBlockedMessage` and `onPlayBlocked` were removed when missing results stopped being a blocker.
- Merged canvas (`common/MergedRunDisplay.ts`, `mergeRunDisplay(state, cache, graph)`): the overlay/Reset/preview read a state that adds every valid cache entry (fingerprint match) of a node not in the latest run (status absent/NOT_REQUESTED), never above an ancestor without a result; live statuses win. `useEditorRun` exposes `displayState` (used by `useLoopCanvas`, `canReset`, `hasOutputs`, preview) and bumps a `cacheVersion` when the cache changes; lock logic still uses the real `runState`. `record` also evicts downstream entries of every unit that executed (not the ones in `reusedNodeIds`) that the run did not itself record; cache entries carry `status` and `runId` (preview reads merged nodes from that run). Browser behaviour NOT VERIFIED.
- Display while a Play is active (rule): `mergeRunDisplay(state, cache, graph, reusedNodeIds)` shows nothing for a node the Play executes again (`PartialRunScope.executionImpact`: the target unit and every ancestor unit with no sent member) or below one that does (before the run reports, the previous run's statuses of those are cleared too); reused results and branches not below an executing unit stay, so the display never has a result under a running ancestor. `useEditorRun.dispatch` settles an ended run into the cache in the same transition (`settleEndedRun`: record on a final status, evict executing + downstream on an unlock), so no render pairs the ended run with the pre-run cache. A cached node without a known `runId` is never merged (no empty workflow id for the viewer). Browser behaviour NOT VERIFIED.
- Stale merged result (trace): the output dialog shows "Output not available" on 404 and "Could not load this output. <message>" on other errors (no blank table). The api-server `CachedOutputLocationChecker` checks only that the location's run row is owned by the caller (same 400 message for foreign and missing runs); it does not check that the parquet file still exists. No eviction on failure (user has not decided).

### Node header strip and the single Play/Reset toggle (CONTNM-193 rounds 3-7)
- Every regular editor node has a header strip (`node-header-<id>`, `BaseNode.tsx`): the node id `#<id>` left-most (`node-header-id`, tooltip "Node ID: <id>"), then the loop-member pill (`loop-icon-<id>`) in the same lead box, then the run controls (`node-header-controls`, `role="toolbar"`, label "Node controls") and Settings (`node-settings-button-<id>`) last, in the right corner. The strip's divider runs edge to edge through `margin: 0 -10px` across the 10 px handle columns (`BaseNode.css`). The status badge no longer shares a row with the buttons.
- The run controls (`NodeRunActions.tsx`) are View outputs (shown only when the displayed state has outputs for the node) and ONE toggle: Reset (`node-reset-button-<id>`, label "Reset: discard this result and everything after it") while the node holds a result in the displayed state, Play (`node-play-button-<id>`, disabled while the editor is locked) otherwise. They are hidden at rest (opacity 0, still in the layout and the tab order, so nothing jumps) and revealed on hover, `:focus-within` or selection of the node; Settings is always visible (`NodeRunActions.css`, `BaseNode.css`).
- Reset clears the node's unit plus everything downstream, in the overlay and in the cache (`resetScope`), so the canvas never holds a result without its ancestors; a finished node is reset before it can be played again.
- Browser-verified on the pre-round-11 build with suite `partial-run-editor.mjs` (165/165: header, hover/focus/selected reveal, three themes, no overlap, id left-most, toggle behaviour, Play on a node with unrun parents, Reset clearing downstream). Rounds 11 and 11b are re-verified in the section after the final-build run (see the change log).
- Round 12 (loop reuse): `select` reuses a required loop only when every non-loop node inside it has a valid cache entry (the loop node's own entry is optional); `executionImpact` already counts a unit with a sent member as reused, so a reused loop is shown, not executing. The backend remains the authority; the editor adds no 400 pre-check. NOT VERIFIED in the browser.

## Saved partial-run results in the .cwf (CONTNM-193 round 15; specs and tsc only, NOT VERIFIED in the browser)
- File format: `{"nodeToOutputsMap": {nodeId: {fingerprint, status, runId, runData, outputs}}, "workflow": {...}}`; always written wrapped, read wrapped or bare (a top-level `workflow` object and no `nodes` = wrapped). `common/WorkflowFileFormat.ts` (`parseWorkflowFile`, `restoreRunCache`, `trustedCache`, `serializeWorkflowFile`); malformed results are ignored, the workflow always opens.
- Wiring: `WorkflowEditorWidget.parseWorkflow` returns workflow + restored cache; `WorkflowEditor` gets `initialRunCache`/`onRunCacheChange`; `useEditorRun` reports the cache after `settleEndedRun` and Reset; `WorkflowDocument.persistRunCache()` writes the saved workflow plus results when there are no unsaved edits (never marks the document dirty); `save()` and `createSnapshot()` write the wrapped form.
- Only the workflow editor reads/writes `.cwf` content in the workbench; the builder extension's `summarizeWorkflow` unwraps. api-server MCP `buildContinuumWorkflow` still returns the bare workflow and the builder agent saves it as is (accepted on read).

## Run/Play preparation, start guard and the stable availability lookup (CONTNM-193 round 41; tsc, 759 specs and extension `yarn build` pass; browser behaviour NOT VERIFIED)
- Run and node Play both prepare by refreshing the embedded node definitions (`WorkflowEditor.refreshForRun`, lookups with the shared `DEFINITION_LOOKUP_TIMEOUT_MS` = 5 s; a hang ends as the "unreachable" blocking path with a message). After the await the lookup result is merged into the LATEST graph (`latestGraphRef`, set every render) by the pure `common/RunPreparation.ts` `completePreparation`, which applies `result.definitions` to the current nodes (so edits made while the lookups were in flight are kept, and a deleted node is not resurrected) and takes nodes AND edges from that one moment. The editor state is updated with a functional `setFlowNodes(current => applyDefinitions(current, definitions))`. A refused lookup (unreachable/timeout/rejected) yields `{error: runBlockedMessage}` and nothing is started.
- `common/StartGuard.ts` (`createStartGuard`, `runExclusive`): ONE guard per editor (`useMemo` in `WorkflowEditor`) shared by `onRun` and `useEditorRun.playNode`; a second Run/Play click while the first is preparing is ignored; the idempotent release token is freed in `finally` (also on a throw/timeout). `onRun` holds the guard through prepare + `activateWorkflow`, and re-checks `isLockedRef.current` after the await (the editor can lock while lookups are in flight).
- `common/PlayDecision.ts`: `decidePlay(preparation, cache, target)` composes `select` -> `playBlock` on exactly the keys of the reused set that is SENT to the platform ("reused set sent => those nodes do not execute"); `decideRun(preparation)` uses `fullRunBlock`. Specs pin the loop cases for `s -> L{m1 -> m2} -> t` with `m2` unregistered (everything cached incl. loop -> allowed; loop members cached but the loop's own entry missing, loop partly cached, only `s` cached, nothing cached, target `m1`/`m2`/`L` -> blocked; target `s` -> allowed) and `PartialRunScope.spec.ts` has an `executionImpact` block with loops. The "prepare failed -> nothing started" ordering is pinned through these pure decisions (the hook is not specced: `tsconfig.test.json` compiles `src/common` only).
- Blocked messages are plain sentences with no lead-in of their own ("The current definition of X could not be loaded because the API server could not be reached. ..."; "Broken (m.Gone) is not registered and cannot run. Register it again, then try again."); the callers add "Could not start the workflow." (Run, via the widget's `handleRunFailure`) or "Could not start the partial run." (`playRejectedMessage`), so the text is no longer doubled.
- Availability lookup stability: `NodeAvailabilityWarning.ts` `nodeModelIndex(nodes)` (id -> model) + `sameNodeModelIndex`, held through `browser/components/workflow-editor/useStableValue.ts` (keeps the previous reference while equal), so the per-node `nodeAvailability` context value is rebuilt only when a node is added/removed/retyped, not on each drag tick. Pitfall: `NodeRunContext` still rebuilds per render (same pattern, left alone).
- `NodeExplorerService.getNodeDefinition` and `getDocumentation` pass the node id through `requirePathSegment` (both are `async`, so a throw is a rejected promise). Superseded in round 42: `getNodeDefinition` goes through the pure `NodeDefinitionRefresh.lookupRegistered`, which answers an id that cannot be a path segment (`SafeEncoding.isPathSegment` false: `''`, `.`, `..`) as not registered (`undefined`) without sending anything, so the user reads "X is not registered and cannot run" instead of "API server could not be reached"; real network/5xx/timeout rejections stay `unavailable`. `getDocumentation` still rejects for such an id.
- Pitfall (spec writing): the title helper used by the `UnregisteredNodeBlock` specs defaults to the node id, which changes the message to "g (m.Gone) ..."; set the title equal to the model to get the bare form.
- Flow-variables request (earlier round, verified in `common/FlowVariablePresentation.ts`): superseded in round 43 by the shared request normaliser below (`normalizeWorkflowForFlowVariables` no longer exists; `buildFlowVariablesQuery` is passed an already normalised workflow by `FlowVariablesService.fetch`). `flowVariablesQueryKey` ignores positions and properties so moving a node does not ask again. `FlowVariablesService` caches 20 answers per key; `useFlowVariables` debounces 300 ms. `EditorOutputDialog` takes a `workflow` prop (the editor's real graph, not the run snapshot).
- Round 42 (tsc, 776 specs, extension `yarn build` pass; browser NOT VERIFIED): (1) `completePreparation` refuses the start with `WORKFLOW_CHANGED_WHILE_PREPARING_MESSAGE` ("The workflow changed while it was being prepared. Try again.") when the graph at return time has a node model that `RefreshResult.lookedUpModels` does not contain (a type added while lookups ran would otherwise skip the refresh and the unregistered check); moves, edits, removals and extra nodes of an already looked-up type proceed; a failed lookup is reported as such first. (2) `lookupRegistered`/`isPathSegment` make `getNodeDefinition('..')` answer "not registered" (see above). (3) `PartialRunMessages.startFailureReason` gives the reason for an unexpected throw: `useEditorRun.playNode` catches around `startPlay` (inside `runExclusive`, guard still released) and dispatches `start-failed` (hands back a `starting` editor, shows "Could not start the partial run. <reason>") unless a run is already `running`; `WorkflowEditor.onRun` has one try/catch around prepare + decide + `activateWorkflow` that calls `onRunFailure(startFailureReason(error))`, and `onRunSuccess` runs after it so a throwing success callback is not reported as a failed start. Not done: a start request that never answers still holds the guard and later clicks are ignored silently (no timeout on `activateWorkflow`/`session.start`).
- Round 43 (browser verified 2026-12-10; `node-availability` 115/115, `partial-run-status` 56/56, `loops` palette/badge 40/40, `partial-run-editor` 210/210): **open and reload never wait for the network.** `WorkflowEditorWidget.loadFileContent`/`reloadFromDisk` render the parsed workflow at once (no `withFreshDefinitions`, no `reloadGeneration`, `ReloadAfterLookup` deleted; the "changed on disk" prompt does not wait for lookups). After the first render `useBackgroundDefinitionRefresh` (mount-once effect) calls the pure `common/BackgroundRefresh.ts` `startBackgroundRefresh(nodes, ports)` (ports `refresh`, `isCurrent`, `apply`, `warn`): the best-effort refresh's definitions go to `WorkflowEditor.adoptDefinitions` (computes the change on `latestGraphRef`; if any, `onDefinitionsRefreshed` -> `WorkflowDocument.adoptRefreshedBaseline` (no dirty, nothing adopted when real unsaved edits exist) THEN functional `setFlowNodes(current => applyDefinitions(current, defs))`, so edits made meanwhile are never overwritten); failures become `messageService.warn` (`onDefinitionWarning`) when the answer arrives; an answer is dropped when the editor unmounted/was replaced (the reload remounts via `key={editorKey}`). **One queue for every per-node lookup.** `common/DefinitionLookupQueue.ts`: `DEFINITION_LOOKUP_CONCURRENCY = 4`, `LookupPriority` (`'background'|'run'`, values 0/1), `TaskQueue` interface (`add(task, priority)`, `clear()`), `DefinitionLookupScheduler(queue, fetchDefinition, timeoutMs)` with `lookup(model, priority)`/`dispose()` and `refreshThroughScheduler`. Dedupe per model (a second caller joins the pending/running entry; a background entry still waiting that a Run needs gets a second run-priority task, and the idempotent `send` makes the stale duplicate a no-op); `withTimeout` is armed INSIDE `send`, i.e. when the request starts (a long queue is not a false 'unreachable'; a timeout frees the slot but cannot abort the HTTP call); `dispose` clears the queue, rejects pending entries with `DefinitionLookupCancelledError` (`NodeDefinitionRefresh.isLookupCancelled`; `refreshNodeDefinitions` rethrows it in both modes; `onRun`/`playNode` ignore it) and ignores late answers. `service/PQueueTaskQueue.ts` (default export) is the ONLY importer of `p-queue`; `WorkflowNodeDefinitionRefresher(nodeExplorer, queue)` owns the scheduler (`refresh(nodes, mode, priority='background')`, `dispose()`); `WorkflowEditorWidget` owns one refresher per widget (disposed through `toDispose`) and passes it down (`WorkflowEditorWidgetHOC` -> `WorkflowEditor` prop `definitionRefresher`). So the cap of 4 is PER OPEN EDITOR, not app-wide. Run/Play call `definitionRefresher.refresh(latestGraphRef.current.nodes, 'all-or-nothing', 'run')`. Availability is unchanged: one batch POST in a debounced effect after mount (`useNodeAvailabilityWarning`), no queue, no timeout. **p-queue wiring** (verified): `workflow-editor-extension/package.json` gained `"p-queue": "^8.1.1"`; `yarn.lock` is unchanged (the `p-queue@^8.1.1` entry resolving 8.1.1 already existed via `@theia/output`; deps `eventemitter3 ^5.0.1`, `p-timeout ^6.1.2`). p-queue 8 is ESM-only (`"type":"module"`, `exports` with `types`+`default`); `import PQueue from 'p-queue'` compiles under `module: commonjs`/`moduleResolution: node`/`esModuleInterop` to `__importDefault(require('p-queue'))`, exactly how `node_modules/@theia/output/lib/browser/output-channel.js` loads it; the Theia app build and browser run passed with this bundle. Specs never import the ESM package (they use a fake `TaskQueue`; `tsconfig.test.json` compiles `src/common` only). Spec timers: `mock.timers.enable({apis:['setTimeout']})` + `afterEach(mock.timers.reset)`; a spec that leaves a lookup unanswered arms a real 5 s timer and fails the whole FILE with an unhandled rejection after the tests end, so drain/dispose every open request in the test. **Run cache vs background refresh:** the cache is restored against the saved definitions at first render; a refresh that changes ports changes the fingerprint, so the stale result stops being shown or reused and `serializeWorkflowFile` drops it (a result badge can show briefly first). **Shared request normaliser:** `common/WorkflowRequestModel.ts` `normalizeWorkflowForRequest` (pure, copy-on-write: returns the same object when nothing is missing) fills only missing/null REQUIRED fields of `ContinuumWorkflowModel` (workflow `name`/`version`; node `type`, `position{x,y}`, `width`, `height`, `selected`, `data.description/title/nodeModel`; edge `sourceHandle`/`targetHandle`), drops an explicit null `active`/`properties`/`propertiesSchema`/`propertiesUISchema` (the model refuses null there), never invents optional fields, node/edge ids or endpoints, never mutates its input; `service/ApiClients.ts` `toWorkflowModel` is the one entry used by `WorkflowService.activateWorkflow`/`startPartialWorkflow`, `FlowVariablesService.fetch`, `WorkflowScheduleService.createSchedule` and `useConditionValidation`; it runs only at the service boundary, so editor state, run-cache fingerprints and the saved `.cwf` keep no defaults. It fixes `POST /api/v1/workflow` answering 400 "Failed to read request" for a node dropped from the palette and never clicked (no `selected`). Any new call that posts a `ContinuumWorkflowModel` must go through `toWorkflowModel`. NodePort `name`/`contentType` are required by the backend but are deliberately not normalised.

  Run/Play preparation joins background lookups for matching node types and waits for all required definition lookups before sending a start. `completePreparation` checks the current graph against `RefreshResult.lookedUpModels`: if a new node type appeared during preparation, the start is refused with "The workflow changed while it was being prepared. Try again." and the next attempt looks it up. Edits, moves, removals and additional nodes of already-looked-up types use the latest graph and do not trigger this refusal. The request boundary uses `normalizeWorkflowForRequest` on a copy; defaults required by the platform are not written into the editor state or saved file.
  Browser evidence: with node definition GETs and the one availability POST delayed 10 s, the canvas rendered immediately; warning and refreshed definitions arrived later, prior edits survived, and the tab stayed clean. A 13-node workflow with 12 models had exactly 4 active queue tasks and one request per model. Run/Play joined existing lookups; queue wait alone did not trigger the 5 s per-request refusal, while hung lookups did. The new-node-type refusal and retry passed in the `guard` scenario. Closing the tab started no more work or warning. A never-clicked palette node worked for Run, Play, validate and Flow Variables. No product defect was found. The separate `partial-run-editor` snapshot was changed to read status and controls in one `page.evaluate`; this fixes its `chainduring` test race. The earlier `stopfail` network error was transient DNS noise; its allow-list was not broadened. Review minors remain: the 4-slot limit is per editor and counts queue slots rather than abortable sockets, a Run across many hung types can wait roughly `ceil(N/4) × 5 s`, and a stale cached badge may briefly appear before a changed definition invalidates it.
