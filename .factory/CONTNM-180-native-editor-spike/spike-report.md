# Spike — Theia-native embedded Monaco editor for the Script node, served by `fwcd.kotlin`

## Verdict: **WORKS WITH CAVEATS**

An editor created with `MonacoEditorProvider.createInline(fileUri, host)` on a temp `.kt` file gets real fwcd completion, hover (with KDoc) and diagnostics. There is no bridge and no `EditorManager` involvement. The conditions are listed under "What must hold".

## The key suspicion is disproved

`EditorsAndDocumentsMain` sends the extension host every `MonacoTextModelService` model as a document. The provider-created inline editor's model is one of them. Only *editors* are filtered by `EditorManager.all` and visibility. fwcd attached with `EditorManager.all` empty (`managed: []`).

The "hidden-widget" fallback (`EditorManager.getOrCreateByUri`, `isVisible=false`, `isAttached=false`) also works. It is not needed.

## Evidence

Scenarios were driven with puppeteer against a real workbench on :3005, JDK 21, a temp `THEIA_CONFIG_DIR` seeded by `seed-kotlin-settings.js`, and the unmodified `plugins/fwcd.kotlin`. The driver is `spike/drive.mjs` and the per-scenario results are `spike/result-*.json`. Screenshots are in `.claude/.screenshots/CONTNM-180-native-editor-spike/`.

Test content:
- `ScriptFlowVariables.kt` (`package ctx`, KDoc'd `get`/`set`/`all`) next to `Script.kt`.
- `Script.kt` is `package ctx` + `fun script(row, flow: ScriptFlowVariables): Any? = run {` + body + `}`.
- The body is `val x: Int = flow.all()` and `flow.`.

| Scenario | Result |
|---|---|
| **A. Embedded only, temp folder inside the opened workspace (`inWsOnly`)** | **PASS.** `TYPE_MISMATCH` marker (`Map<String, Any> but Int was expected`) in about 0.5 s (`firstDiagnosticsMs` 505). `flow.` completion gives typed `get(name: String)`, `set(name, value)`, `all()`, with real signatures (`native-inWsOnly-2-completion.png`). Hover gives the diagnostic plus `fun all(): Map<String, Any>` and the KDoc "All flow variables visible to the script." Markers arrive as Monaco model markers and as Theia `ProblemManager` markers. |
| A'. Same, plus an `EditorManager.getOrCreateByUri` hidden widget (`inWsHidden`) | PASS, identical results. `visible=false attached=false`. |
| A''. Same, plus a held model for the sibling file (`inWsHold`) | PASS. Holding the sibling is not needed, because fwcd reads it from disk. |
| **B1. Temp folder outside the workspace, no root added (`holdOnly`)** | **FAIL.** No diagnostics at all, no hover, and "completion" is Monaco word-based only (`current`, `downstream` come from KDoc words). fwcd ignores files outside its workspace roots. |
| **B2. Temp folder added as an extra workspace root (`wsPoke`)** | PASS functionally. But the root shows up in the Explorer (`native-workspace-4-explorer.png`) and is persisted into the multi-root `Untitled-*.theia-workspace`. Stale roots then cause cross-script clashes: "Conflicting overloads ... in file <other temp folder>". Not acceptable as a design. |
| **C. Rapid edits / stale versions (`stale`)** | Nine `setValue` calls within about 0.4 s. The final markers (correct text, correct line numbers) landed in 745 ms. Only two distinct marker sets were seen (old, then final). No stale marker survived. |
| D. First diagnostics | About 0.25–0.5 s per document on a running server. In the cold run the server was activated at page load, and the first markers were already there 1.5 s after the editor was embedded. |
| E. Memory | fwcd JVM RSS (`-Xmx512m` as seeded) was 515 MB just after start and 850–940 MB once analysing. That is one JVM, shared by every embedded editor. The old bridge's server was about 0.85 GB per earlier measurements. Running both would roughly double that. I did not run both together. |

### Gotchas found along the way

- **Unique package per script.** All temp scripts using `package ctx` clash ("Conflicting overloads") when more than one is on the source path. The current `ctx<hash>` package scheme has to stay, or each script needs its own package.
- **Hidden header lines.** `editor.setHiddenAreas([{1..2}])` works on the inline editor's control (`native-hidden-lines.png`). It is internal API. It is reset by `model.setValue`, so it must be re-applied after any programmatic replace. Marker line numbers refer to the real file, so the existing `PositionMapper` offset logic is still needed.
- **fwcd answers from the last compile.** There are no KDoc entries in the completion items (hover has them), as in the earlier spikes.
- **fwcd activates on `onLanguage:kotlin`.** It starts when the first Kotlin model is created, so the activation cost is paid at the first Script dialog, as today.
- **Diagnostic owner.** Markers are owned by a generated `_generated_diagnostic_collection_name_#…` collection from the extension host.

## Mechanism that worked

1. Write `<root>/<hidden-dir>/<hash>/ScriptFlowVariables.kt` (the node-reported declarations, `package ctx<hash>`) and `Script.kt` (wrapped script) through `FileService` or a backend endpoint. `<root>` is the **already-opened workspace folder**.
2. `MonacoEditorProvider.createInline(new URI(fileUri), host, options)`, then `setHiddenAreas` for the wrapper header and the trailing `}`.
3. Do nothing else. The model is picked up by `EditorsAndDocumentsMain` and fwcd handles `didOpen` and `didChange`.
4. On close, dispose the editor and delete the temp folder.

## What must hold (caveats)

- **A workspace is required.** The temp folder must live under a workspace root that fwcd was initialised with. With no workspace open the dialog gets no language features. It needs a fallback, e.g. the existing bridge, or "intelligence unavailable" without a workspace.
- **The Explorer, search and git will see the temp folder.** It needs a `files.exclude` / `search.exclude` entry and a `.gitignore`. Workspace-mode git also shows it as untracked unless ignored.
- **Cleanup must be robust.** A crashed session leaves files. A startup sweep is needed, and fwcd keeps deleted files in its model until it is notified, which showed up as the "Conflicting overloads" clash.
- **Dependence on the user's Kotlin LS settings.** The existing `kotlin.languageServer.*` settings now govern the dialog.
- **Tighter coupling to Theia internals.** `setHiddenAreas` is internal, and the markers come from the plugin's collection.
- **Everything seen here ran on the workaround build** (see below).

## Size estimate of replacing the bridge

`language-server-extension` is about 4.8k source lines plus about 3.7k lines of specs. The renderer side is `MonacoEditorWrapper` (115) plus `CodeEditorRenderer` (125).

Could be **deleted**:
- the browser LSP client (`LspConnection`, `LspMonacoConversion`, `MonacoLspAdapter`, `DocumentSynchronizer`, `ReconnectingTransportSource`, `LanguageSession`, `LanguageIntelligenceService`, `MonacoTypes`);
- the node bridge (`LanguageServerBridge*`, `LanguageServerMultiplexer`, `LanguageServerLifecycle`, `LanguageServerHost/Process`, `LspServerInitializer`, `ServerHealthMonitor`, `ClientMessageGuard`, `KotlinServerLaunchSpec`);
- the nudge and health logic, the virtual-URI translator, and the status chip (the plugin has its own status).

That is roughly 3.5–4k source lines and the matching specs.

Must **remain or be new**:
- `KotlinScriptPrelude` / `KotlinScriptContext` (wrapper and package scheme) and `PositionMapper` (offset mapping). About 400 lines.
- A temp-file writer and cleaner: a small backend endpoint or a `FileService` helper. About 100–150 lines, plus the startup sweep.
- A native-editor React host (`createInline`, hidden-lines re-apply, dispose) replacing the standalone wrapper. About 150–200 lines.
- The `files.exclude` preference seeding in the existing seed script.
- Possibly a fallback or "needs a workspace" notice.

Net: about 3.5k lines less, about 500 new lines, and one fewer JVM. The memory win is real (about 0.85 GB per Script dialog, not two servers). The price is the workspace dependency and the on-disk temp files.

## Environment finding: the HEAD workbench does not build or boot from source

This is independent of the spike but blocked it for a long time:
- `node_modules` was reinstalled, and the Theia CLI is now **1.77.0 (esbuild)** while the runtime packages are **1.74.1**. `yarn.lock` pins `@theia/ai-history`, `ai-ollama`, `ai-core-ui` and `ai-code-completion` at 1.77.0, with nested `@theia/core` copies. The result is "Cannot apply @injectable decorator multiple times" at boot.
- `monaco-editor@0.55.1`'s exports map rejects the `.js`-less imports in `MonacoLanguageRegistration.ts`.
- The esbuild backend emits `plugin-vscode-init.js` as ESM with only a default export. The 1.74.1 plugin host calls `backendInit.doInitialization` and fails, which gives "Cannot find module 'vscode'" and means **no VS Code extension activates**.
- The workspace-trust dialog blocks plugin start in a fresh config dir. `security.workspace.trust.enabled=false` was set in the temp config.

Throwaway workarounds used (all reverted): an esbuild plugin appending `.js` for `monaco-editor/esm/*`, dropping the four 1.77.0 AI packages from the workbench `package.json`, and patching the built `plugin-vscode-init.js` to also `export const doInitialization`. Someone should align the Theia versions in `yarn.lock` before this work is implemented.

## Process notes

Per the no-/tmp rule, backups and scratch lived under `.claude/.scratch-native-spike/` instead of `/tmp`. All of it, the spike probe (`ThrowawayNativeEditorProbe.ts`) and the module binding were removed or restored at the end.
