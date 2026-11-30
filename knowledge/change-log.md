# Feature history (newest first)

Append an entry after each feature. One line of what + where.

- Factory artifacts moved out of the `.claude` repo: `.factory/` is now a plain, unversioned directory at the workspace root (no symlink, `record-artifacts.sh` removed); `init-artifacts.sh`, `doctor.sh`, CONVENTIONS, SKILL and README updated.
- ui-system-tests-review fix round: UI suites made strict and complete (see dev-environment.md): `loops` 48/48, `loops-dialog` 13 scenarios by default (113+ checks), `canvas-theia-theme` 562/566 with the viewer-Cancel 406 now a failing check (platform defect: client sends `Accept: application/problem+json`, api-server `produces=application/json`); stale checks fixed, ONLY strict, browser errors fail runs via an allow-list.
- ui-system-tests-review (verification only): `make ui` run end to end = exit 2; loops 40 pass/2 fail, loops-dialog 56/1, canvas-theia-theme 558/558. Failures are stale tests, not product regressions (see dev-environment.md).

## CONTNM-180 (loops) — uncommitted at time of writing
- Workflow viewer history gauge (`historyEventCount/Limit`, green/yellow/red at 50/80 %): workbench `HistoryGauge.tsx`.
- Orchestrator publishes `historyEventCount` + `historyEventLimit` (51,200) in every `WorkflowUpdate`: `WorkflowStatusReporter`, `WorkflowUpdate.kt`.
- Loop node no longer shows flow-variable chips in its body (`LoopNode.tsx`, `WorkflowViewer.tsx`).
- `docs/architecture/flow-variables.md` documents all default flow variables.
- Read-only `iteration` flow variable for nodes in loops and loop conditions (`vars["iteration"]`).
- Kotlin Script node `flow` binding to read/set flow variables (`ScriptFlowVariables.kt`).
- CEL confirm dialog background fixed; BaseNode settings gear; collapsed loop width 300; icon-only collapse toggle;
  responsive loop header; styled resize handles.
- Loop members: loop badge, parent colour, distinct colour per nesting depth.

Open gaps: workbench condition editor/`FlowVariables.ts` unaware of `iteration`; workbench release notes v0.0.16 stale;
`LoopRuntimePresentation`/`LoopViewerLayout` helpers now unused.

## CONTNM-180 (later)
- Showcase workflow `continuum-system-tests/docker/example-workflows/iss-orbit-tracker-loop-showcase.cwf`, built with the api-server MCP tools (validate: valid, 0 warnings). Loop over CreateTable -> REST (wheretheiss.at) -> Kotlin Script (`flow.set` travelledKm); condition `vars["travelledKm"] < 100.0`, max 15, stop-with-warning. After the loop: JsonExploder -> REST reverse-geocode -> Kotlin Script report. NOT run live: deployed feature-base:0.0.10 worker may lack the Kotlin `flow` binding.
- REST and CreateTable FreeMarker templates only see `row`, not flow variables or `iteration`.
- History gauge thresholds: green <=50, yellow >50, red >80. Screenshots go to `.claude/.screenshots/` (git-ignored).
- MCP endpoint: POST http://localhost:3002/api-server/mcp (streamable HTTP, SSE-framed).
- Showcase workflow now RUN live end to end (satellite, fetch, measure x N, unpack, geocode, report all executed). Two worker bugs found and fixed in continuum-feature-base: (1) RestNodeModel had a leftover `executionContext.getCredential("credential")` that made every REST run fail and retry forever ("stuck"); removed. (2) Worker pinned kotlin-compiler-embeddable 2.2.0 but scripting jars 2.2.21 -> NoSuchMethodError in Kotlin Script; pinned all kotlin compiler/scripting artifacts to 2.2.21 in worker/build.gradle.kts. Image rebuilt (jibDockerBuild) and worker recreated locally; not committed.
- Kotlin version mismatch fix moved from feature-base into the Gradle plugin (continuum-gradle-plugin): new `continuum { kotlinVersion }` (default 2.2.21) sets `kotlin.version` so the Spring Boot BOM aligns kotlin-compiler/scripting jars. feature-base worker/build.gradle.kts workaround reverted. Verified: plugin published to mavenLocal, worker image has 2.2.21 compiler/scripting, showcase run had 0 errors. Needs a plugin release for CI/consumers.
- LoopNode: the run message (e.g. "Stopped at the limit of N iterations") is now also a tooltip on the status label and shown in the collapsed loop; before it only appeared in the expanded loop body. Backend already sent it in nodeProgress.message. tsc clean; workbench not rebuilt/not viewed in browser.
- MCP workflow builder layout (WorkflowSpecLayout.kt): loop padding 40->60 px sides/bottom, header 60->110 px so members clear the loop's status/iteration text. Tests updated, api-server mcp tests pass; api-server image not rebuilt, showcase .cwf still has old layout.

## canvas-theia-theme (workbench, 0.0.16)
- Canvas, nodes, loop boxes, edges, controls, side panels and dialogs take their colours from the active Theia theme: pure `common/TheiaPaletteMapping.ts` + `ThemeColor.ts` (token chains, fallbacks, contrast/distinct-status guards), `theme/MuiThemeFactory.ts`, microtask-deferred rebuild in `ContinuumThemeService`, `toCssVarsThemeOptions` for the `--mui-palette-*` publisher, no runtime `theme.palette` mutation, hex/`--theia-*` colour fallbacks removed from canvas CSS and dialogs, dead `browser/theme.ts` deleted, loop depth tints skip repeated accent colours. Browser behaviour NOT VERIFIED at dev time (the :3002 workbench is a docker container on the old build).
- canvas-theia-theme browser verification (round 1): new `continuum-system-tests/suites/ui/canvas-theia-theme.mjs` (editor/viewer/dialog/CEL/scheme scenarios, `ONLY=themefollow|scheme|dialogs|cel|runs`); 345/351 checks pass; findings: accent text on Continuum Dark ~1.8:1, loop "LOOP" label/icon ~1.4–1.7:1, dead `.workflow-editor .react-flow` CSS selector, viewer Cancel 406 via proxy.
- canvas-theia-theme fix round: accent text/icon colours use readable shades (`ReadableAccent.ts`, `*.readable` palette keys, MUI component overrides); light-mode node border darkened to >=3:1; mapper guards made pure; unused `loop-member-depth-N` class removed.
- canvas-theia-theme round-3 browser re-test: 558/558 checks pass; loop label/icon ≥4.99:1 and member #id chip ≥5.55:1 at nesting depth 0–3 in all six themes (FE-6 closed). Suite has a `deep` scenario (`ONLY=deep`, four nested loops).
- canvas-theia-theme round-2 browser re-test: 429/438 checks pass (accent text on Continuum Dark 7.12:1, light borders 5.04:1, text.secondary 4.82:1); open: LOOP label/icon and member #id chip below 4.5:1 on stacked loop tints (FE-6).
- canvas-theia-theme fix round 3: `secondary.readable` is chosen against loop boxes stacked to the deepest nesting level plus the member badge (`common/LoopStackSurfaces.ts`, `common/LoopTint.ts`), so loop caption/icon/`#id` chip hold 4.5:1 at every depth; contrast bars pinned with literals in specs.
- canvas-theia-theme docs: user page `continuum-docs/docs/color-themes/workbench-themes.md` and contributor page `docs/color-themes/workbench-theming.md` added to unreleased docs (0.0.23 next); docs build passes.
- Color Themes docs section (0.0.23 next): created a top-level category with a short overview and moved the existing user and contributor guides under `continuum-docs/docs/color-themes/`; Local Setup links to the overview.
- Workbench is an installable PWA: manifest, icons, per-build cache-first service worker generated by `yarn build:pwa` (`continuum-workbench/continuum-workbench/pwa`); pages and backend calls are never cached (release notes v0.0.16).
- Workflow editor shows an error message instead of a blank page when the canvas throws while drawing a workflow (error boundary around `WorkflowEditor`, reset by a disk reload).
- Loop membership field renamed `parentNode` -> `parentId` everywhere (CONTNM-186; platform 0.0.23 and workbench 0.0.16 unreleased, so no migration): Kotlin `ContinuumWorkflowModel.Node.parentId` (JSON `parentId`), OpenAPI spec, generated `WorkflowNode.parentId`, `@continuum/core` `IBaseNode`, editor common modules, `.cwf` fixtures/examples, system tests, docs. React Flow 11.11.4 has `parentNode` deprecated in favour of `parentId`. `PasteHandler.preparePaste` (src/common) holds the paste logic.
