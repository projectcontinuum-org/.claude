# Plan: Script node editor on a Theia-native Monaco editor (replace the language-server bridge)

Inputs: `01-requirements.md` (READY FOR PLANNING), `spike-report.md`. Questions Q-1..Q-5 are accepted at their recommended
defaults: plain editor + "Open a folder" note without a workspace; hidden `.continuum-scripts/` folder in the first
workspace root; Theia `FileService` (no backend change); one aligned Theia version with the smallest change; only
Kotlin-with-context goes native.

## Decisions taken in this plan (for the developers; review if you disagree)
- **Where the kept code goes.** After the bridge is deleted `@continuum/language-server-extension` would hold only
  `KotlinScriptContext`, `KotlinScriptPrelude`, `PositionMapper` and a few types, and its name and the "generic core"
  AGENTS text would be false. They move into `workflow-editor-extension/src/common/script-editor/` and the workspace
  package is deleted. `GenericityGuard.spec.ts` guarded the generic core from language names; with no generic core left
  it is deleted with the package (it is not re-pointed: nothing generic remains to guard).
- **The plain-fallback language id stays.** `DialogEditorLanguage.ts` keeps mapping `kotlin` → `continuum-kotlin-script`
  (Kotlin tokenizer) for the no-workspace/no-context plain editor, so a plain dialog model never becomes a `kotlin`
  model. The native editor's model is typed by its `.kt` file URI instead.
- **Where specs can run.** `workflow-editor-extension/tsconfig.test.json` compiles only `src/common`, so every unit
  with a spec is Theia-free and lives in `SE` (`src/common/script-editor`): `ScriptFileStore` (against the
  `ScriptFileSystem` interface), `ScriptFolderSweeper`, `HiddenAreaController` (against a minimal editor interface).
  The code under `SB` is only thin Theia/React glue (the `FileService` adapter, `MonacoEditorProvider` factory, hooks,
  components) with no spec of its own, covered by the browser scenarios. Do not widen `tsconfig.test.json` to `src/browser`.
- **Unique package per script** stays (`ctx<id>`), but the id is a fresh random id per opened editor (never a content
  hash, never reused across sessions), and the declarations go to a sibling `ScriptFlowVariables.kt` (no hidden context
  document, no reference counting).
- **Sweep safety with several browser tabs.** Each temp folder holds a lease file touched every 30 s while its editor is
  open; the startup sweep removes only folders whose lease is missing or older than 2 minutes, so a second tab's live
  editors are not deleted.
- **`.gitignore`** is written inside the hidden folder (`*`) by the writer, once; `files.exclude`/`search.exclude` are
  seeded by `scripts/seed-kotlin-settings.js`.
- **Workspace trust** (blocks every VS Code plugin in a fresh config dir): `security.workspace.trust.enabled=false` is
  seeded as a user-overridable default by the same script (see user summary).

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | Every `@theia/*` dependency in every workbench package (`continuum-workbench`, `continuum-workbench-thin`, `workflow-editor-extension`, `workflow-builder-extension`) is an exact version, one version for runtime packages and CLI; `yarn.lock` holds a single version of `@theia/core`, `@theia/monaco`, `@theia/plugin-ext` and no `@theia/ai-*` at a different version | [unit] spec `scripts/theia-versions.spec.js` reads package.jsons and `yarn.lock` |
| AC-2 | `yarn install --frozen-lockfile --ignore-scripts` passes in `continuum-workbench` and the workbench builds (`yarn build:workbench`) with no throwaway patch (no esbuild plugin, no edited build output, no dropped AI package); the `monaco-editor` `.js`-less import and `plugin-vscode-init` `doInitialization` problems are gone or fixed in source | [browser] boot scenario `boot` (build log + boot) ; [review] no patch left |
| AC-3 | A clean-config workbench boots without "Cannot apply @injectable decorator multiple times" and `fwcd.kotlin` activates when the first `.kt` model is created (Kotlin diagnostics appear on a workspace `.kt` file) | [browser] `boot` scenario in `suites/ui/kotlin-lsp.mjs` |
| AC-4 | `KotlinScriptPrelude` builds a script file of `package ctx<id>`, the wrapper header after the user's leading `@file:`/imports, the user text, and a closing `}`; and a sibling `ScriptFlowVariables.kt` of `package ctx<id>` plus the reported declarations; it reports the hidden line ranges | [unit] `KotlinScriptPrelude.spec.ts` |
| AC-5 | Two builds for two editors never share a package id; an id is never reused after dispose | [unit] `ScriptFileNaming.spec.ts` |
| AC-6 | Text taken from the native model returns exactly the user's text (header and closing brace removed; user text containing `}` or imports is preserved) and a programmatic replace puts the user's text back between the same wrapper | [unit] `ScriptModelText.spec.ts` |
| AC-7 | `PositionMapper` still maps positions/offsets between the user text and the full file and still drops diagnostics wholly inside hidden text (specs moved unchanged) | [unit] `PositionMapper.spec.ts` |
| AC-8 | The writer creates `<root>/.continuum-scripts/<id>/{ScriptFlowVariables.kt,Script.kt}` through `FileService`, writes `.continuum-scripts/.gitignore` containing `*` once (not rewritten if present), touches the lease, and `dispose()` deletes the folder; dispose after a write failure does not throw | [unit] `ScriptFileStore.spec.ts` with a fake file system |
| AC-9 | The startup sweep deletes every `.continuum-scripts/<id>` folder with a missing or stale lease, keeps folders with a fresh lease, ignores unrelated entries, and never throws when the folder or workspace is absent | [unit] `ScriptFolderSweeper.spec.ts` (fake clock/fs) |
| AC-10 | The decision "native or plain" is: native only for a language with intelligence (Kotlin) **and** a valid reported context **and** an open workspace root; otherwise plain, and the plain reason is one of `no-workspace` / `no-context` / `other-language` | [unit] `ScriptEditorRoute.spec.ts` |
| AC-11 | With no workspace open, the Script dialog shows a plain editor and a visible note "Open a folder to enable code intelligence"; typing, saving and closing work and nothing throws; opening a folder afterwards (dialog reopened) gives the native editor | [browser] scenario `no-workspace` |
| AC-12 | With a workspace open, `flow.` in the Script dialog offers typed `get`/`set`/`all` completion with signatures, hover shows the KDoc, and `val x: Int = flow.all()` shows a type-mismatch marker within ~2 s | [browser] scenarios `completion`, `hover`, `diagnostics` |
| AC-13 | A new member added to the node-reported `scriptContext` is offered on the next dialog open with no workbench change (context `no-context`/`bad-context` still give a plain editor) | [browser] scenarios `context-member`, `no-context`, `bad-context` |
| AC-14 | The wrapper header and closing brace are hidden when the dialog opens, after a programmatic value replace and after the model changes; markers sit on the correct visible lines | [browser] scenarios `header`, `header-replace` |
| AC-15 | The stored/saved property equals exactly what the user typed (no wrapper text, no package line) and saving is never blocked while the server is cold or absent | [browser] scenario `save`; [unit] AC-6 |
| AC-16 | Two Script dialogs/nodes open in turn and at once, both with errors, each shows only its own diagnostics (no "Conflicting overloads"); two nodes whose contexts declare the same type name do not clash | [browser] scenarios `twodialogs`, `twocontexts` |
| AC-17 | While a dialog is open its folder exists; after close the folder is deleted; the Explorer, quick-open/search and `git status` never show `.continuum-scripts`; killing the browser tab leaves a folder that the next workbench start (new page load) sweeps | [browser] scenarios `cleanup`, `explorer-hidden`, `sweep` |
| AC-18 | Seeding adds `files.exclude` and `search.exclude` entries for `.continuum-scripts` (and `security.workspace.trust.enabled=false`) to `settings.json` without removing the user's other keys or existing excludes, is idempotent and keeps user overrides | [unit] `scripts/seed-kotlin-settings.spec.js` |
| AC-19 | Rest, CreateTable, Claude code controls, the Loop CEL condition editor and the JSON viewer open exactly as before: plain Monaco, no note, no temp folder, no Kotlin model | [browser] scenario `rest-unchanged` (+ CEL), [unit] `ScriptEditorRoute.spec.ts` |
| AC-20 | Exactly one Kotlin language-server JVM exists under the workbench backend while Script dialogs are open (the `fwcd.kotlin` one) and none is a child of the backend itself | [browser] scenario `single-jvm` (process parentage) |
| AC-21 | No bridge remains: package `@continuum/language-server-extension`, its DI bindings, channel path `/services/language-server/*`, `CONTINUUM_LANGUAGE_SERVER_*` env, status chip and `LanguageIntelligence*` files in `workflow-editor-extension` are gone; `yarn test` (root) and workbench build pass; the lockfile has no entry for removed packages (`vscode-jsonrpc` if only the bridge used it) | [unit] root `yarn test`; [review] grep checklist |
| AC-22 | The system-test suites match the new design: no scenario needs the bridge channel; the pure helpers still pass `node --test`; `kotlin-lsp-image.mjs` groups that need the bridge are removed and the rest (`image`, `download`, `launcher`, `seedscript`, `seed`) pass | [unit] `continuum-system-tests` `node --test test/`; [system-api] `kotlin-lsp-image` (needs Docker image) |
| AC-23 | Release notes (with "Upgrade notes": bridge, status chip and `CONTINUUM_LANGUAGE_SERVER_*` removed, workspace folder needed for language features, `kotlin.languageServer.*` settings now govern the dialog), workbench README, `AGENTS.md` (workbench and system-tests), docs page and knowledge graph describe the new design and contain no description of the bridge, and contain no factory IDs | [review] |

Total: **23 acceptance criteria**; AC-2, AC-3, AC-11..AC-17, AC-19, AC-20 and AC-22 depend on a built, booting
workbench or Docker (see "Not verifiable locally").

## Backend tasks
None — no endpoint, OpenAPI, Postgres, Avro, enum or `continuum-feature-base` change: the temp files go through Theia's
`FileService` in the browser, and the node-reported `scriptContext` contract (`ScriptContextReport.kt`) is unchanged.

## Frontend tasks
Repo for all tasks: `continuum-workbench` unless stated. Paths are relative to it. `WEE` = `workflow-editor-extension`,
`SE` = `WEE/src/common/script-editor` (new folder for pure code), `SB` = `WEE/src/browser/script-editor` (new folder for
browser code). Specs: `node --test` via `yarn workspace @continuum/workflow-editor-extension test`.

### FE-1 Align every Theia package to one exact version (gate)
- Repo/module: continuum-workbench (all four Theia-using package.json files, `yarn.lock`).
- Files: `continuum-workbench/package.json` (every `latest` and the mixed `1.74.1` pins; `@theia/cli`), `continuum-workbench-thin/package.json`, `workflow-editor-extension/package.json`, `workflow-builder-extension/package.json`, `language-server-extension/package.json` (until deleted), `yarn.lock`, `scripts/sync-versions.js` if it touches versions, new `scripts/theia-versions.spec.js`.
- Change: the root cause is `latest` ranges resolving to 1.77.0 for four `@theia/ai-*` packages (and the CLI) while the rest is 1.74.1. Pin **every** `@theia/*` (runtime, `@theia/ai-*`, `@theia/cli`) to the same exact version. Default 1.74.1 (keeps the AI packages; the spike only dropped them as a workaround). Only if 1.74.1 versions of a package do not exist or the build still breaks, move **all** to 1.77.0 together (Q-4 option 2). Regenerate `yarn.lock` so no nested `@theia/core`/second `@theia/*` copy remains; add a small spec that fails when any `@theia/*` range is not exact or the lock holds two versions of `@theia/core`.
- Unit tests: `theia-versions.spec.js` (AC-1). Add it to the root `test` script (a node script in `scripts/`).
- Docs: release notes line (Theia versions pinned); AGENTS.md note "all `@theia/*` are exact and equal; never `latest`".
- Depends on: —. Can start now.
- Covers: AC-1

### FE-2 Build and boot gate: remove the root causes properly
- Repo/module: continuum-workbench (`continuum-workbench/`, generated app).
- Files: only what the failing step needs, e.g. `continuum-workbench/package.json` scripts, `webpack`/esbuild config if the CLI still emits esbuild output, `src` import of `monaco-editor/esm/...` in `WEE/src/browser/language/MonacoLanguageRegistration.ts` (add `.js` or use the package's exports path), `README.md` build notes.
- Change: with FE-1 in place, run `yarn install --frozen-lockfile`, `yarn build:workbench` and boot. If the `monaco-editor` exports error, the `plugin-vscode-init` missing `doInitialization`, or the trust dialog still occur, fix them in source/config (no edited build output, no throwaway plugin). Record in the task report which of the three symptoms vanished with the version alignment and which needed a fix. Keep the boot smoke script reusable: the `boot` scenario of FE-14 is its permanent form.
- Unit tests: none beyond existing; verify by build + boot + one `.kt` file in a workspace getting fwcd diagnostics.
- Docs: workbench README "Build" section if a step changed; release notes.
- Depends on: FE-1. **Every task that needs a running workbench (FE-8 integration, FE-9, FE-14) waits for FE-2 DONE.**
- Covers: AC-2, AC-3

### FE-3 Script-editor core: relocate and adapt the pure code
- Repo/module: `WEE`.
- Files: new `SE/KotlinScriptContext.ts`, `SE/KotlinScriptPrelude.ts`, `SE/PositionMapper.ts`, `SE/ScriptEditorTypes.ts` (the few types PositionMapper/Prelude need: `HiddenBlock`, diagnostic range/position types, copied minimal), `SE/ScriptFileNaming.ts`, `SE/ScriptModelText.ts`, and their `.spec.ts` (moved from `language-server-extension/src/kotlin|common`: `KotlinScriptContext.spec`, `KotlinScriptPrelude.spec`, `PositionMapper.spec`, `DialogLanguageId.spec` goes to `WEE/src/common`).
- Change (units, one responsibility each): `KotlinScriptContext` validates the reported context (moved as is). `KotlinScriptPrelude` builds `{scriptFileText, declarationsFileText, hiddenRanges}` for a package id (header after leading `@file:`/imports, closing `}`; declarations as sibling file, no context document). `ScriptFileNaming` creates a fresh `ctx<random>` id and folder names, never reused. `ScriptModelText` has two pure functions: `userTextOf(fullText, plan)` and `fullTextOf(userText, plan)`. `PositionMapper` unchanged in behaviour. Drop `contextDocumentText`/`contextPackage`/`wrapperFunctionName` namespace logic that existed only for the shared context document.
- Unit tests: moved specs updated to the new shapes; new AC-4/AC-5/AC-6 cases (leading imports, `@file:`, user text with `}`, empty text, unicode, CRLF); PositionMapper specs unchanged (AC-7).
- Docs: none yet (FE-12 does AGENTS/README).
- Depends on: —. Can start now (pure code, independent of FE-1/FE-2).
- Covers: AC-4, AC-5, AC-6, AC-7

### FE-4 Temp-file writer: `ScriptFileStore`
- Repo/module: `WEE`.
- Files: `SE/ScriptFileStore.ts` (the logic, takes a `ScriptFileSystem` and a root provider), `SE/ScriptFileSystem.ts` (small interface: write file, delete recursive, exists, list, touch; plus the spec's fake), `SE/ScriptFolderLayout.ts` (pure: folder/file/lease paths, hidden folder name constant `.continuum-scripts`), `SE/ScriptFileStore.spec.ts`, `SB/TheiaScriptFileSystem.ts` (Theia `@injectable` adapter over `FileService` and `WorkspaceService`, no spec), DI binding in `WorkflowEditorExtentionModule.ts`.
- Change: `open(files)` resolves the first workspace root (the root fwcd was initialised with; if none returns `undefined`), writes `.gitignore` (`*`) once, creates the per-editor folder, writes the two files, starts a 30 s lease touch, returns `{scriptUri, update(text), dispose()}`; `dispose` stops the lease, deletes the folder and swallows errors with one warning log (must never block closing/saving). Writes only with `FileService` (never a backend call, no credentials, nothing but script text).
- Unit tests: AC-8 with the fake file system (first-write gitignore, idempotent gitignore, lease interval via fake timer, dispose after failure, no root → `undefined`).
- Docs: none yet.
- Depends on: FE-3 (layout constants, naming, prelude). 
- Covers: AC-8

### FE-5 Startup sweep of leftovers
- Repo/module: `WEE`.
- Files: `SE/ScriptFolderSweepPlan.ts` (pure: given listing + lease ages + now → folders to delete), `SE/ScriptFolderSweeper.ts` (runs the plan through `ScriptFileSystem`), `WEE/src/browser/contribution/ScriptFolderSweepContribution.ts` (`FrontendApplicationContribution`: runs after `WorkspaceService.ready` and again on workspace-root change), `SE/ScriptFolderSweeper.spec.ts`, `SE/ScriptFolderSweepPlan.spec.ts`, binding in the module.
- Change: delete folders under `.continuum-scripts` whose lease is missing or older than 2 minutes; keep fresh ones; ignore anything not shaped like a script folder; never throw; log one line with the count.
- Unit tests: AC-9 (stale, fresh, missing lease, foreign entry, no hidden folder, no workspace, fs error).
- Docs: none yet.
- Depends on: FE-4.
- Covers: AC-9, AC-17 (with FE-14 scenarios)

### FE-6 Route decision and workspace detection
- Repo/module: `WEE`.
- Files: `SE/ScriptEditorRoute.ts` (pure `decideScriptEditorRoute({language, context, hasWorkspaceRoot}) → {kind:'native'} | {kind:'plain', reason}`; reuses `KotlinScriptContext` validation), `SB/useWorkspaceRoot.ts` (glue, no spec) (hook over a small service wrapping `WorkspaceService`, re-renders when roots change), `SB/WorkspaceRequiredNote.tsx` (the visible note, accessible text, role `note`), specs for the route; replaces `SE`-less `LanguageIntelligenceDecision.ts` (deleted in FE-11).
- Change: the route is the only place that decides native vs plain; only Kotlin with a valid context and a workspace root goes native; everything else plain. The note shows only for `no-workspace` of a Kotlin-with-context script.
- Unit tests: AC-10 table test (every combination of language × context valid/invalid/absent × workspace yes/no).
- Docs: none yet.
- Depends on: FE-3.
- Covers: AC-10, AC-11 (logic), AC-19 (logic)

### FE-7 Native editor factory (Theia/Monaco seam)
- Repo/module: `WEE`.
- Files: `SB/NativeMonacoEditorFactory.ts` (`@injectable`, injects Theia `MonacoEditorProvider`; `createInline(uri, host, options)` returns `{editor, model, dispose}`), `SB/NativeEditorFactoryAccess.ts` (the existing pattern for reaching an inversify service from React, like `MonacoInstanceProvider`/stores: a small store or service locator), `SE/HiddenAreaController.ts` (applies `setHiddenAreas` from the plan and re-applies on `onDidChangeModelContent`/after `setValue`; if the API is missing falls back to making the wrapper lines read-only and visible and logs once), `SE/HiddenAreaController.spec.ts` with a fake editor, binding in the module. Isolate all Theia/Monaco internals here so an upgrade touches one folder.
- Change: no `EditorManager` involvement (spike). Editor options match the old wrapper (no minimap, `editContext: false`, `acceptSuggestionOnCommitCharacter:false`, `fixedOverflowWidgets`, wordWrap, `nokey` container with key `stopPropagation`, theme from `MUIThemeStore`).
- Unit tests: `HiddenAreaController` (re-apply after replace, fallback when API absent, dispose).
- Docs: none yet.
- Depends on: FE-3, FE-1 (compile against the aligned Theia version).
- Covers: AC-14 (logic)

### FE-8 Native editor host component
- Repo/module: `WEE`.
- Files: `SB/NativeScriptEditor.tsx` (props: `value`, `context`, `height`, `onChange`; uses `ScriptFileStore`, `NativeMonacoEditorFactory`, `HiddenAreaController`, `ScriptModelText`), `SB/useNativeScriptEditor.ts` (the lifecycle: open store → create editor → wire change/dispose; React-free logic is in the three collaborators), no spec (glue; logic is in the `SE` collaborators and the browser scenarios).
- Change: on mount write files for the value, create the inline editor on `Script.kt`, hide the wrapper, report **user text** through `onChange` (never the wrapper), apply external value changes by `fullTextOf` + re-hide, size by the visible user lines, show nothing blocking while the server warms up, dispose editor then delete folder on unmount (editor first so fwcd gets `didClose` before the file disappears). A write failure falls back to the plain editor with a one-line note, never an exception.
- Unit tests: the collaborators carry the logic; add a small spec for the pure "failed to open → fallback" decision if extracted.
- Docs: none yet.
- Depends on: FE-4, FE-6, FE-7. Browser verification waits for FE-2.
- Covers: AC-12, AC-14, AC-15, AC-16

### FE-9 Wire `CodeEditorRenderer` (single branch point)
- Repo/module: `WEE`.
- Files: `WEE/src/browser/components/node-dialog/CodeEditorRenderer.tsx` (thin delegation: call `decideScriptEditorRoute`; native → `NativeScriptEditor`, plain → existing `MonacoEditorWrapper`, plus `WorkspaceRequiredNote` for `no-workspace`), `CodeEditorRenderer` footer usage removed. `MonacoEditorWrapper.tsx`, `CelConditionEditor.tsx`, `JsonViewerDialog.tsx` are **not** edited (they stay the plain path; `MonacoEditorWrapper`'s `onEditorChange` prop is kept unless unused after FE-11, then removed with its callers' consent).
- Change: the renderer keeps its label/error/height logic; the decision and the two editors are separate collaborators; saved value equals typed text (AC-15).
- Unit tests: AC-10 and AC-19 are covered by `ScriptEditorRoute.spec.ts`; add a render-level spec only if jsdom setup allows.
- Docs: none yet.
- Depends on: FE-6, FE-8.
- Covers: AC-11, AC-19

### FE-10 Seed `files.exclude`, `search.exclude` and the trust default
- Repo/module: `scripts/seed-kotlin-settings.js` (+ `scripts/seed-kotlin-settings.spec.js`), `entrypoint.sh` (no change expected), `README.md`.
- Files: `scripts/seed-kotlin-settings.js`, new `scripts/seed-kotlin-settings.spec.js` (move the seed/pin specs from `language-server-extension/src/node/kotlin/KotlinExtensionConfig.spec.ts` here, plain Node `node --test`, and drop only the assertion that compares the heap with the bridge launch spec `SERVER_JAVA_OPTIONS`; the heap value `-Xmx512m ...` stays seeded and pinned by the spec directly), root `package.json` `test` script.
- Change: merge `.continuum-scripts` into `files.exclude` and `search.exclude` (object-valued keys: add the entry, keep every other entry, never overwrite a user's `false` for it), seed `security.workspace.trust.enabled=false` only while the user has not set it; stay idempotent; keep atomic-write, JSONC and unreadable-file behaviour untouched. The Dockerfile/entrypoint already run this script on every start.
- Unit tests: AC-18 (fresh file, existing excludes, user override preserved, JSONC input, second run identical, unreadable file untouched).
- Docs: workbench README (seeded keys), release notes.
- Depends on: —. Can start now.
- Covers: AC-18

### FE-11 Delete the bridge
- Repo/module: continuum-workbench.
- Files deleted: `language-server-extension/` (all: browser client, node bridge/multiplexer/lifecycle/health/launch spec, `VirtualUriTranslator`, `DiagnosticsNudge`, `LanguageServerStatus.tsx`, `ContextDocuments`, `GenericityGuard.spec.ts`, their specs, test fixtures `echo-language-server.mjs`), `WEE/src/browser/components/node-dialog/LanguageIntelligenceFooter.tsx`, `WEE/src/browser/hooks/useLanguageIntelligence.ts`, `WEE/src/browser/store/LanguageIntelligenceStore.ts`, `WEE/src/browser/contribution/LanguageIntelligenceContribution.ts`, `WEE/src/common/LanguageIntelligenceDecision.(spec.)ts`. Edited: root `package.json` (`workspaces`, `test` script), `continuum-workbench/package.json` and `workflow-editor-extension/package.json` (dependency on the package), `WorkflowEditorExtentionModule.ts` (remove `MonacoInstanceProvider` binding and the language-intelligence contribution; keep the new bindings from FE-4..FE-8), `Dockerfile`/`entrypoint.sh`/`scripts` (remove only bridge-only env such as `CONTINUUM_LANGUAGE_SERVER_*`; keep `CONTINUUM_KOTLIN_LS_HOME`, `CONTINUUM_JAVA_HOME`, `MAVEN_REPOSITORY`, the launcher and the seed), `.github/workflows/ci.yml` if it names the workspace, `yarn.lock` (regenerate; removed packages such as `vscode-jsonrpc` gone if nothing else uses them), stale `lib/` and `.test-out/` build output of the deleted package is not committed.
- Change: remove the code and every reference; `grep -ri "language-server-extension\|LanguageIntelligence\|services/language-server"` over source, package files, Dockerfile, CI is empty except historical release-note text; `DialogEditorLanguage.ts` unchanged.
- Unit tests: root `yarn test` (workflow-editor, workflow-builder, scripts specs) green; no spec references deleted files.
- Docs: release notes "Upgrade notes" (see FE-12).
- Depends on: FE-3, FE-9, FE-10 (specs and code moved first so nothing is lost), FE-1 (lockfile).
- Covers: AC-21

### FE-12 Workbench docs: README, AGENTS.md, release notes
- Repo/module: continuum-workbench.
- Files: `README.md` (module table, Kotlin language server section: now `fwcd.kotlin` only, workspace folder required, hidden `.continuum-scripts/` folder and its exclusion, `kotlin.languageServer.*` settings govern the dialog, removed env vars, project tree), `AGENTS.md` (replace the long `language-server-extension/` row with a short `script-editor` description under `workflow-editor-extension`: units, invariants "typed text is only read / saving never blocked / unserved languages stay plain", Theia-internal seam, `setHiddenAreas`, package id rule, lease/sweep; fix the "second Kotlin server" and CI sentences; add the exact-Theia-pin rule), `release_notes/RELEASE_NOTES_v0.0.16.md` (first check that `release/v0.0.16` does **not** exist as a tag; the file currently describes the bridge: rewrite those paragraphs to the final design instead of appending, add `### Upgrade notes`).
- Change: docs state exactly what the code does after FE-11, with no factory IDs and no bridge description left.
- Unit tests: none (docs).
- Depends on: FE-11.
- Covers: AC-23 (workbench part)

### FE-13 System tests: rewrite the browser suite for the native editor
- Repo/module: continuum-system-tests (`suites/ui/kotlin-lsp.mjs`, `lib/`).
- Files: `suites/ui/kotlin-lsp.mjs` (+ small helpers split into `lib/kotlin-ui-*.mjs` when it grows), `lib/kotlin-script.mjs` and `test/kotlin-script.test.js` (adapt to `ctx<id>` + sibling file; keep `reportedContextFromFeatureSource`), `lib/proc-info.mjs` (single-JVM counting by parentage).
- Change: keep scenario names that still make sense and add new ones. Needs the workbench started **with a workspace folder** (`theia start <workspace>`), new env `WORKSPACE_DIR` (absolute, owned by the test) used for the folder checks. Scenarios: `boot` (no injectable error, fwcd activates on a workspace `.kt`), `completion`, `hover`, `diagnostics`, `valid`, `header` and `header-replace`, `context-member`, `twodialogs`, `twocontexts`, `no-context`, `bad-context`, `save`, `cleanup` (folder exists while open, gone after close), `explorer-hidden` (Explorer, quick-open and `git status` do not list it), `sweep` (plant a stale folder, reload, gone; a fresh-lease folder stays), `no-workspace` (workbench started without a folder: note visible, plain editing and save), `rest-unchanged` (+ CEL condition editor), `single-jvm`, `kt-file` (a real `.kt` file still works), `journey`. Drop bridge-only scenarios (`channel`, `kill-early`, `fallback`, `hung`, `sighelp` unless fwcd supplies it, chip waits, `CHIP_TIMEOUT_MS`, `BACKEND_PID` "bridge" classification). Never write outside `WORKSPACE_DIR`/`SHOT_DIR`.
- Unit tests: `node --test test/` for the changed pure helpers.
- Docs: `AGENTS.md` and `README.md` of the repo (scenario list, env vars) updated in the same task.
- Depends on: FE-2 (workbench boots) and FE-9 (feature complete); writing the scenarios can start after FE-8.
- Covers: AC-3, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-19, AC-20

### FE-14 System tests: remove the bridge suites and fix the image suite
- Repo/module: continuum-system-tests.
- Files: delete `suites/api/kotlin-lsp-bridge.mjs`; delete helpers and their tests that only the bridge used (`lib/theia-client.mjs`, `lib/theia-wire.mjs`, `lib/ws-frames.mjs`, `lib/lsp-session.mjs`, `lib/lsp-capabilities.mjs`, plus `test/theia-wire|ws-frames|lsp-session|lsp-capabilities` tests) after a grep proving no remaining importer; keep `lib/lsp-stdio.mjs` (launcher check over stdio), `proc-info`, `image-probe`, `runner`. `suites/api/kotlin-lsp-image.mjs`: drop the groups/steps that copy and run the bridge suite in the container (`experiment`, `default-idle`, `exhaustion`, `pod-limit` if they exercise the bridge only; keep any that measure the fwcd server), keep `image`, `download`, `launcher`, `seedscript`, `seed`, `asis`, and extend `seed`/`seedscript` for the new keys. `Makefile` (remove `kotlin-lsp` bridge target or repoint to the browser suite), `README.md`, `AGENTS.md` (Ownership/Local Contracts lines for the bridge suites).
- Change: nothing that talks to `/services/language-server/*` remains.
- Unit tests: `node --test test/` green after the deletions.
- Docs: as above.
- Depends on: FE-13 (so the new browser suite is in place before the old checks go), FE-11.
- Covers: AC-22

### FE-15 continuum-docs update (Technical Writer, step 5)
- Repo/module: continuum-docs `docs/` (the unreleased "next" version only).
- Files: `docs/architecture/language-intelligence.md` (rewrite: native Monaco editor over the one `fwcd.kotlin` server, temp files, workspace requirement, lease/sweep, Theia-internal seam, how another language would plug in), `docs/feature-nodes/base-analytics.md` (Editing a Kotlin script: status chip section removed, "open a folder" note, settings, hidden folder), `docs/deployment/workbench-resources.md` ("What the Kotlin language support needs": one server shared with the Kotlin file editor, no bridge idle/restart policy; the 2Gi/4Gi default stays, see open items), `docs/contributing/create-new-nodes/design-the-settings-dialog.md` (`scriptContext` unchanged, mention workspace requirement), `docs/architecture/flow-variables.md` if it mentions the bridge.
- Unit tests: docs build (`npm run build` in continuum-docs) if the environment allows.
- Depends on: FE-13 verified (docs follow verified behaviour). Assigned to the Technical Writer, not a developer.
- Covers: AC-23

### FE-16 Knowledge graph
- Repo/module: `.claude/knowledge/`.
- Files: `workbench.md` (replace the `language-server-extension` section with the script-editor units, pitfalls: workspace needed, package id, hidden areas reset by `setValue`, fwcd keeps deleted files in its model), `dev-environment.md` (exact Theia pin rule, how to boot with a workspace for Kotlin tests), `graph.json` (remove the bridge nodes/edges, add `script-editor` nodes; valid JSON, every edge endpoint defined), `change-log.md` (one line when shipped).
- Unit tests: `jq . graph.json` valid.
- Depends on: FE-13, FE-14 (only verified facts).
- Covers: AC-23

## Dependency graph
```
FE-1 ──► FE-2 ──────────────────────────────┐
  │                                         │
  └──► FE-7 ─┐                              │
FE-3 ─► FE-4 ─► FE-5                        ▼
  │      │                               FE-13 ─► FE-14 ─► FE-16
  ├──► FE-6 ─┴► FE-8 ─► FE-9 ─► FE-11 ─► FE-12        └─► (FE-15 after FE-13)
  └──► FE-7 ───► FE-8                     ▲
FE-10 ───────────────────────────────────┘ (FE-10 → FE-11)
FE-1 ─► FE-11 (lockfile)      FE-9 → FE-13      FE-11 → FE-14
```
Edges, one per line: FE-1→FE-2, FE-1→FE-7, FE-1→FE-11, FE-3→FE-4, FE-3→FE-6, FE-3→FE-7, FE-4→FE-5, FE-4→FE-8,
FE-6→FE-8, FE-7→FE-8, FE-6→FE-9, FE-8→FE-9, FE-3→FE-11, FE-9→FE-11, FE-10→FE-11, FE-11→FE-12, FE-2→FE-13, FE-9→FE-13,
FE-13→FE-14, FE-11→FE-14, FE-13→FE-15, FE-13→FE-16, FE-14→FE-16. No cycles.

Can start immediately: **FE-1, FE-3, FE-10** (in parallel; FE-3 and FE-10 touch no Theia dependency). FE-4, FE-5, FE-6
follow FE-3 (FE-5/FE-6 can run in parallel). FE-2 follows FE-1 and gates every browser verification.

## Test plan
| AC | Verifier | Location |
|---|---|---|
| AC-1 | frontend-developer (unit) | `scripts/theia-versions.spec.js` |
| AC-2 | frontend-developer (build log), frontend-expert (no patch left) | `yarn build:workbench`, FE-2 report |
| AC-3 | frontend-tester | `kotlin-lsp.mjs` `boot` |
| AC-4–AC-7 | frontend-developer (unit) | `WEE/src/common/script-editor/*.spec.ts` |
| AC-8 | frontend-developer (unit) | `SE/ScriptFileStore.spec.ts` |
| AC-9 | frontend-developer (unit) | `SE/ScriptFolderSweeper.spec.ts`, `SE/ScriptFolderSweepPlan.spec.ts` |
| AC-10 | frontend-developer (unit) | `SE/ScriptEditorRoute.spec.ts` |
| AC-11 | frontend-tester | `kotlin-lsp.mjs` `no-workspace` |
| AC-12 | frontend-tester | `completion`, `hover`, `diagnostics`, `valid` |
| AC-13 | frontend-tester | `context-member`, `no-context`, `bad-context` |
| AC-14 | frontend-tester + unit | `header`, `header-replace`; `HiddenAreaController.spec.ts` |
| AC-15 | frontend-tester + unit | `save`; `ScriptModelText.spec.ts` |
| AC-16 | frontend-tester | `twodialogs`, `twocontexts` |
| AC-17 | frontend-tester | `cleanup`, `explorer-hidden`, `sweep` |
| AC-18 | frontend-developer (unit) | `scripts/seed-kotlin-settings.spec.js` |
| AC-19 | frontend-tester + unit | `rest-unchanged` (and CEL); `ScriptEditorRoute.spec.ts` |
| AC-20 | frontend-tester | `single-jvm` |
| AC-21 | frontend-expert (grep checklist), root `yarn test` | repo root |
| AC-22 | frontend-developer (`node --test`), system tester (image suite, Docker) | `continuum-system-tests` |
| AC-23 | frontend-expert / technical writer review | docs, README, AGENTS, release notes, knowledge |

Expert review checklist (frontend-expert): Theia/Monaco internals only in `SB/NativeMonacoEditorFactory`,
`HiddenAreaController`; `ScriptFileStore` never throws out of `dispose` and never blocks save; disposal order
(editor before folder); no `fetch` or backend call; no `MonacoEditorWrapper` plain-path regression; no factory IDs in
code, specs, docs; accessibility of the note; single-responsibility split of the units listed above; no file over ~300 lines.

## Not verifiable locally
- **FE-1/FE-2 lockfile and build**: regenerating `yarn.lock` and `yarn build:workbench` need the npm registry and a
  full Theia webpack build. The environment profile allows Node 24/Yarn 1.22 in `bash -ic`; if the registry or the build
  is blocked by local policy, the lockfile and the build are a **user action** (house rule 6: do not change the
  dependency ranges without a matching lockfile). Everything downstream that needs a running workbench (AC-2, AC-3,
  AC-11…AC-17, AC-19, AC-20) is then NOT VERIFIED.
- **Browser scenarios** need a development (non-minified) workbench, JDK 21 for the bundled Kotlin server
  (`yarn download:kotlin-ls`, needs the network once), the `fwcd.kotlin` plugin (`yarn download:plugins`) and puppeteer
  (present). The no-workspace and workspace cases need two workbench starts.
- **`setHiddenAreas`** is internal Monaco API: behaviour on a later Theia version is only proven by the scenarios on
  the pinned one.
- **AC-22 image suite** needs Docker and the production image built with the new workbench (`IMAGE=…`); the image
  build itself is not part of this plan.
- **Memory claim** (one JVM, ~0.85 GB less per dialog) is measured only by `single-jvm`/process parentage on this machine,
  not on a pod; the pod memory default (2Gi/4Gi) is intentionally left unchanged.
- **Docs build** (`continuum-docs`) needs its `node_modules`; not blocking.

## Open items / user summary (plain language)
- **Workspace trust prompt.** In a brand-new Continuum config folder, Theia shows a "do you trust this workspace?" dialog
  and no VS Code extension (including the Kotlin one) starts until it is answered. The plan seeds "trust prompt off" as a
  default the user can still change, next to the Kotlin settings already seeded. Alternative: leave the prompt and tell
  users to click Trust (then the editor has no features until they do). Default planned: seed it off.
- **Pod memory default.** With one Kotlin server instead of two, the 2Gi/4Gi workbench default could be lowered. Not
  changed here (out of scope); say if you want it revisited.
- **Package removal.** The old `language-server-extension` package is deleted and its small kept parts move into
  `workflow-editor-extension`; anything outside this repo importing it would break (none found in this workspace).

## Changelog
- 2026-11-28: first version of the plan (Q-1..Q-5 accepted at their recommended defaults).
