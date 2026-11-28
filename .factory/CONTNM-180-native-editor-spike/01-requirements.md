# Script node editor on a Theia-native Monaco editor (replace the custom language-server bridge)
Status: READY FOR PLANNING

## User story
As a node author/workflow user I want the Script node's code editor to get completion, hover and diagnostics from the
existing `fwcd.kotlin` VS Code extension through Theia's own Monaco plumbing, so that Continuum no longer ships and
maintains its own LSP bridge (browser client + node multiplexer + second Kotlin server), and the editor still shows the
node-reported `row`/`flow` context from CONTNM-180-dynamic-bindings.

User-visible outcome: unchanged feel in the Script dialog (typed `flow.` completion, KDoc hover, type-error markers,
hidden wrapper lines), but served by the one Kotlin server Theia already runs; about 0.85 GB less memory per open Script
dialog; a workspace folder is now needed for language features.

## Context — what exists today
- Spike verdict **WORKS WITH CAVEATS**: `.claude/.factory/CONTNM-180-native-editor-spike/spike-report.md`
  (drivers/results in `spike/`). `MonacoEditorProvider.createInline(fileUri, host)` on a temp `.kt` file under the opened
  workspace gets diagnostics (~0.5 s), typed completion and KDoc hover from the unmodified `fwcd.kotlin`; no
  `EditorManager` involvement needed. Temp folder outside the workspace root: no features at all. Adding it as an extra
  root works but pollutes Explorer and the saved `.theia-workspace`, and stale roots clash. Rejected.
- Earlier work: `.claude/.factory/CONTNM-180/` (bridge, fix rounds, pod memory default) and
  `.claude/.factory/CONTNM-180-dynamic-bindings/REPORT.md` (node reports `options.scriptContext =
  {language, bindings, declarations}` on the `script` control; workbench builds prelude from it; `ScriptContextReport.kt`
  in continuum-feature-base is the backend source and stays unchanged).
- Workbench code (`continuum-workbench/`):
  - `language-server-extension/` (~4.8k source lines + ~3.7k spec lines): browser LSP client, node bridge/multiplexer,
    lifecycle/health, Kotlin launch spec, status chip. Candidate for deletion.
  - Kept: `src/kotlin/KotlinScriptContext.ts` (parse/validate reported context), `KotlinScriptPrelude.ts` (wrapper +
    `ctx<hash>` package), `src/common/PositionMapper.ts`, `GenericityGuard.spec.ts` (re-point).
  - `workflow-editor-extension/src/browser/components/monaco/MonacoEditorWrapper.tsx` (115 lines) and
    `node-dialog/CodeEditorRenderer.tsx` (125 lines): the **shared** renderer, wired in `NodeDialog.tsx`; also reused by
    `loop-condition/CelConditionEditor.tsx` and used for other code controls (Rest, CreateTable, Claude, per the
    requirement). `LanguageIntelligenceFooter.tsx` is the status chip.
  - `scripts/seed-kotlin-settings.js` seeds `kotlin.languageServer.*` settings (to also seed `files.exclude`).
- Environment: `.claude/.factory/environment.md` (JDK 21 only; workbench builds subject to local policy).

## Feasibility
| Part | Verdict | Evidence | Notes |
|---|---|---|---|
| Embedded inline editor on temp file, fwcd serving it | FEASIBLE WITH CHANGES | spike scenarios A, A', A'', C, D | Needs workspace; temp folder under root; unique package per script (`ctx<hash>` kept). |
| Keep node-reported `scriptContext` | FEASIBLE | spike mechanism step 1; `KotlinScriptContext.ts`/`KotlinScriptPrelude.ts` | Declarations written as a sibling `ScriptFlowVariables.kt` next to `Script.kt`; fwcd reads sibling from disk (A''). Context-document sharing/ref-counting code is no longer needed. |
| Hidden wrapper lines | FEASIBLE WITH CHANGES | spike `native-hidden-lines.png` | `setHiddenAreas` is internal API; reset by `model.setValue`, so re-apply on every programmatic replace and on model change. `PositionMapper` stays for marker/offset mapping. |
| Delete bridge, one JVM | FEASIBLE | spike scenario E | fwcd JVM 515→940 MB, shared by all editors; old bridge server ~0.85 GB. Not measured with both running. |
| No-workspace behaviour | FEASIBLE WITH CHANGES | spike B1 (fails silently) | Must be an explicit decision (Q-1). |
| Shared renderer (Rest/CreateTable/Claude/CEL) | FEASIBLE WITH CHANGES | `CodeEditorRenderer.tsx`, `CelConditionEditor.tsx` | Only languages with a registered intelligence (Kotlin) use the native path; all others must keep a plain Monaco editor. Plain `MonacoEditorWrapper` path must survive untouched for them. |
| Build baseline | **BLOCKER, resolve first** | spike "Environment finding" | Theia CLI 1.77.0 (esbuild) vs runtime 1.74.1; `yarn.lock` pins four `@theia/ai-*` at 1.77.0 with nested `@theia/core`; boot fails with "Cannot apply @injectable decorator multiple times"; `monaco-editor@0.55.1` exports rejects `.js`-less imports; esbuild `plugin-vscode-init.js` lacks `doInitialization` so no VS Code extension activates; workspace-trust dialog blocks plugin start. Without a bootable workbench, nothing here is verifiable. |

API/data impact: none on backend or OpenAPI (unless the temp-file writer is a new backend endpoint — see Q-3; default is
none, use Theia `FileService`). No Postgres/Avro/enum impact. Multi-tenancy: temp files are workbench-local under the
user's own workspace; no credentials written; script text is user content on local disk (note for docs). Compatibility:
removes `language-server-extension` settings/commands/UI chip; any user relying on the bridge route or its preferences
gets a release-note "Upgrade notes" entry. Behaviour is now governed by the user's `kotlin.languageServer.*` settings.
Verification limit: needs a real workbench with a Java 21 fwcd server and puppeteer; only runnable once the Theia
version mismatch is fixed.

## Scope
**In scope**
1. Align Theia versions (runtime, CLI, `yarn.lock`, the four `@theia/ai-*` packages), fix the `monaco-editor` import
   and `plugin-vscode-init` issues properly (no throwaway patches) so the workbench builds and boots with plugins
   activating. First task; gate for everything else.
2. New native-editor host (React) using `MonacoEditorProvider.createInline`, with dispose, `setHiddenAreas`
   re-apply, and marker/offset mapping via `PositionMapper`.
3. Temp-file service: write `<workspace-root>/<hidden-dir>/<hash>/ScriptFlowVariables.kt` + `Script.kt`
   (`package ctx<hash>`), delete on close, startup sweep of leftovers, restart-safe.
4. Seed/ensure `files.exclude`, `search.exclude` and a `.gitignore` entry for the hidden dir.
5. Wire `CodeEditorRenderer` so Kotlin-with-context goes native; other languages and CEL stay on plain Monaco.
6. Delete the bridge: browser LSP client, node bridge/multiplexer/lifecycle/health/launch spec, virtual-URI translator,
   nudge logic, status chip, their specs, DI bindings, preferences; update `GenericityGuard.spec`.
7. Behaviour with no workspace open (per Q-1). Specs, README, release notes with Upgrade notes, docs page update,
   knowledge-graph update.

**Out of scope**: changes to the node-reported context contract or to continuum-feature-base; replacing `fwcd.kotlin`;
KDoc in completion items (server limitation); native editors for non-Kotlin languages; fixing Theia internals;
auto-creating a workspace for the user (unless Q-1 option chosen).

**Assumptions**: the workspace root fwcd was initialised with is the first/only opened folder; fwcd keeps running as the
Theia plugin host process; `kotlin.languageServer.*` settings are seeded as today.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Theia 1.77 CLI vs 1.74.1 runtime mismatch (see Feasibility) | Workbench cannot boot; no plugin activates; work unverifiable | Make it task 1; pick one version (recommend runtime→1.77 only if all packages follow, otherwise CLI/ai-packages→1.74.1) and prove with a boot + fwcd-activation smoke test before any feature code |
| Workspace not open, or temp dir not under fwcd root | Silent loss of all language features | Detect via `WorkspaceService`; explicit notice + degraded plain editor (Q-1); resolve root from fwcd's initialised root, not just any root |
| Explorer / search / git pollution by temp dir | Users see or commit junk | `files.exclude`, `search.exclude`, `.gitignore` (written once); hidden dir name; cleanup on close |
| Stale files after crash; fwcd keeps deleted files in model | "Conflicting overloads" clashes, ghost diagnostics | Startup sweep; unique `ctx<hash>` package per script; delete file then close model; never reuse a hash across sessions |
| Package clash between scripts | Wrong diagnostics across scripts | Keep `ctx<hash>` scheme (spike gotcha); test two scripts open concurrently |
| `setHiddenAreas` is internal and reset by `setValue` | Wrapper lines visible or wrong offsets | Re-apply after every replace; fall back to read-only visible wrapper if API missing; keep `PositionMapper` specs |
| Shared renderer regression (Rest/CreateTable/Claude/CEL) | Other code controls break | Branch at one place; keep `MonacoEditorWrapper` plain path; browser regression on each |
| Memory: one fwcd JVM (515–940 MB) instead of two | Benefit, but fwcd now long-lived/shared; `-Xmx512m` seed may be tight | Keep seeded heap; document; measure after change |
| Coupling to Theia/Monaco internals and plugin marker owner | Breaks on Theia upgrades | Isolate in one host module with a spec; note in docs |
| User's own Kotlin LS settings now govern the dialog | Different behaviour per user | Document; keep seed defaults |
| Prod pod/workbench-in-container without a workspace | No intelligence | Same degraded path; workbench image seeds a default workspace (Q-1) |

## Size
**L** overall. Roughly −3.5k source lines (plus their specs) and +~500 new lines. Version alignment alone may be M
and carries the highest schedule uncertainty. Backend: none (default). Frontend: all.

## Draft acceptance outcomes
- Given a workspace is open and a Kotlin Script node dialog opens, When the user types `flow.`, Then typed
  `get/set/all` completion appears with real signatures; hover shows KDoc; `val x: Int = flow.all()` shows a type
  mismatch marker within ~1 s.
- Given the node reports a new member in `scriptContext`, When the dialog opens after a worker rebuild, Then it is
  offered with no workbench change.
- Given the wrapper header and closing brace, When the dialog is shown or the value is replaced programmatically, Then
  those lines stay hidden and markers appear on the correct visible lines.
- Given two Script dialogs/nodes open in turn or at once, When both have errors, Then each shows only its own
  diagnostics (no "Conflicting overloads").
- Given the dialog is closed, When the user checks the workspace and Explorer, Then the temp folder is deleted, never
  appears in Explorer/search/git status, and a crashed prior session's leftovers are swept at startup.
- Given no workspace is open, When a Script dialog opens, Then the user sees the behaviour chosen in Q-1, editing and
  saving still work, and nothing throws.
- Given a Rest/CreateTable/Claude/CEL code control, When opened, Then it behaves exactly as before.
- Given the change is shipped, When the workbench runs, Then exactly one Kotlin language-server JVM exists and no
  bridge code, port, preference or status chip remains.
- Given a clean install, When the workbench is built and booted, Then it boots without the injectable-decorator error
  and `fwcd.kotlin` activates.

## Decisions
Autopilot (user away): the defaults below are adopted until the user says otherwise.
- D-1 Route: native embedded editor replaces the bridge (as requested). Temp folder must be under the opened workspace;
  extra-root route rejected (spike B2).
- D-2 Theia version mismatch is resolved first, as a separate gate.

## Open questions
(Not blocking; recommended option is the default being planned.)
- **Q-1 What should the Script dialog do when no workspace folder is open?**
  1. **(Recommended)** Plain code editor with a visible note "Open a folder to enable code intelligence"; no language
     features, saving works. Cheapest; no bridge code retained.
  2. Keep a reduced copy of the old bridge as fallback. Full features everywhere, but keeps the code and second JVM we
     are trying to delete.
  3. Auto-create and open a hidden default workspace folder. Features always on, but changes the user's workspace
     state unexpectedly.
- **Q-2 Where should temp script files live and how are they hidden?**
  1. **(Recommended)** A hidden folder (e.g. `.continuum-scripts/`) in the first workspace root, hidden via seeded
     `files.exclude`/`search.exclude` plus a self-written `.gitignore` inside it; deleted on dialog close and swept at
     startup.
  2. Visible folder with no hiding. Simpler, but shows up in Explorer and git.
- **Q-3 How are the temp files written and cleaned up?**
  1. **(Recommended)** Theia `FileService` from the workbench, no backend change.
  2. New backend endpoint. Sturdier cleanup after crashes, but adds API/OpenAPI work and a tenancy surface.
- **Q-4 Which Theia version should the workbench settle on?**
  1. **(Recommended)** Whichever aligns everything with the smallest change and a green boot test — currently
     dropping/pinning the four `@theia/ai-*` packages and the CLI to 1.74.1; upgrading everything to 1.77.0 only if
     the monaco/plugin-host issues resolve cleanly.
  2. Upgrade all to 1.77.0 now. Newer, but larger and riskier.
- **Q-5 Do other code controls (Rest, CreateTable, Claude, CEL) get native editors too?**
  1. **(Recommended)** No: only Kotlin-with-context goes native; others keep the plain Monaco editor.
  2. Yes where a language server exists. Out of scope today; none of them has one.
