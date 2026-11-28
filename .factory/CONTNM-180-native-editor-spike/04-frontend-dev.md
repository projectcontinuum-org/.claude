# Frontend development report

## Adapted task list for the clean base (branch `CONTNM-180-native-editor`, from b8db88b)

The plan's tasks, re-cut for a base that has no bridge, no `language-server-extension`, no `src/kotlin`. All code lives
in `workflow-editor-extension` (`SE` = `src/common/script-editor`, pure and spec'd; `SB` = `src/browser/script-editor`,
Theia/React glue). Reused from the old branch with `git show efdfe8a:<path>`: the Kotlin context validator, the prelude,
`PositionMapper`, `DialogEditorLanguage`, the three scripts, Dockerfile/entrypoint lines, the plugin pin.

| Task | Plan task | Adapted content (dependency order) |
|---|---|---|
| T1 | FE-1 | Pin every `@theia/*` (4 package.json files, incl. `@theia/cli`) to one exact version (1.74.1); regenerate `yarn.lock`; `scripts/theia-versions.spec.js` |
| T2 | FE-2 | Build + boot gate: `yarn build:workbench`, boot with a clean config dir, fwcd activates; record which symptoms remain |
| T3 | FE-10 + plugin | `fwcd.kotlin` pinned plugin (`pluginChecksums`), `install-pinned-plugins.js`, `seed-kotlin-settings.js` (+ `files.exclude`/`search.exclude`/trust default, spec), `download-kotlin-ls.sh`, launcher, Dockerfile, entrypoint, `.gitignore` |
| T4 | FE-3 | `SE`: `KotlinScriptContext`, `KotlinScriptPrelude`, `PositionMapper`, `ScriptFileNaming`, `ScriptModelText` (+ specs) and `DialogEditorLanguage` (+ spec, `continuum-kotlin-script` id registered for the plain editor) |
| T5 | FE-4, FE-5 | `ScriptFolderLayout`, `ScriptFileSystem`, `ScriptFileStore`, `ScriptFolderSweepPlan`, `ScriptFolderSweeper` (+ specs); Theia adapter, sweep contribution |
| T6 | FE-6 | `ScriptEditorRoute` (+ spec), `useWorkspaceRoot`, `WorkspaceRequiredNote` |
| T7 | FE-7, FE-8 | `HiddenAreaController` (+ spec), `NativeMonacoEditorFactory`, services store/contribution, `NativeScriptEditor` + hook |
| T8 | FE-9 | `CodeEditorRenderer`: single branch point native / plain (+ note) |
| T9 | FE-11 | Never added (no bridge on this base): nothing to delete; `grep` proves no bridge references |
| T10 | FE-12 | README, AGENTS.md, release notes v0.0.16 |
| T11 | FE-13 | continuum-system-tests: native browser suite added alongside the existing bridge suites (not deleted) |
| T12 | FE-14 | Not done: the bridge suites stay on `CONTNM-180`; noted in the report |
| T13 | proof | Unit specs, `tsc`, workbench build, real-browser proof |


## Round 1

### Tasks
| Task | Status | Notes |
|---|---|---|
| T1 Theia pin | DONE | All `@theia/*` exact `1.74.1` in 4 package.json; `yarn.lock` regenerated (single `@theia/core`); `scripts/theia-versions.spec.js` 3/3 |
| T2 build + boot | DONE | `yarn build:workbench` and clean rebuild succeed; booted on :3005 with a clean seeded config dir, fwcd activated (server answered completion/hover/diagnostics) |
| T3 plugin, seed, Docker | DONE | pinned `fwcd.kotlin` 0.2.36 + checksum, scripts restored, seed adds trust default + `files.exclude`/`search.exclude` (merged, idempotent), Dockerfile/entrypoint/.gitignore. Docker image NOT built |
| T4 SE pure units | DONE | context, prelude, position mapper, naming, model text, dialog language |
| T5 temp files + sweep | DONE | store with lease, sweeper, Theia adapter, contribution (start + workspace change) |
| T6 route + note | DONE | `ScriptEditorRoute`, `useWorkspaceRoot`, `WorkspaceRequiredNote` |
| T7 native host | DONE | `HiddenAreaController` (+ cursor clamp, found by the browser run: Ctrl+End put the cursor after the hidden closing brace), factory, services store, `NativeScriptSession`, hook, component |
| T8 renderer | DONE | `CodeEditorRenderer` is the single branch point; also fixes options being read from the wrong prop |
| T9 bridge removal | DONE (never added) | grep for `language-server-extension|LanguageIntelligence|services/language-server` in the workbench: no hits |
| T10 docs | DONE | README, AGENTS.md, release notes v0.0.16 (not yet tagged) |
| T11 system tests | DONE | `suites/ui/kotlin-native.mjs` added next to the bridge suites |
| T12 bridge suites | NOT DONE by design | left in place on branch CONTNM-180, noted in system-tests README/AGENTS.md |
| T13 proof | DONE with NOT VERIFIED items below | |

### Files changed
continuum-workbench: `package.json` (root + continuum-workbench + thin + builder + editor), `yarn.lock`, `Dockerfile`, `entrypoint.sh`, `.gitignore`, `README.md`, `AGENTS.md`, `release_notes/RELEASE_NOTES_v0.0.16.md`; `scripts/{theia-versions.spec.js,seed-kotlin-settings.js,seed-kotlin-settings.spec.js,install-pinned-plugins.js,download-kotlin-ls.sh,kotlin-language-server-launcher.sh}`; `workflow-editor-extension/src/common/{DialogEditorLanguage,script-editor/*}`; `src/browser/script-editor/*` (TheiaScriptFileSystem, TheiaWorkspaceRootSource, NativeMonacoEditorFactory, ScriptEditorServicesStore, ScriptEditorContribution, NativeScriptSession, useNativeScriptEditor, NativeScriptEditor, useWorkspaceRoot, WorkspaceRequiredNote); `WorkflowEditorExtentionModule.ts`, `CodeEditorRenderer.tsx`, `MonacoLanguageRegistration.ts`, `tsconfig.json` (excludes `*.testing.ts`). continuum-system-tests: `suites/ui/kotlin-native.mjs`, `README.md`, `AGENTS.md`.

### Specs added/changed (spec → AC)
Pure units under `src/common/script-editor/*.spec.ts` → script file layout, hidden wrapper, exact stored text, sweep, route decision, cursor clamp; `DialogEditorLanguage.spec.ts` → plain editor never wakes fwcd; `scripts/seed-kotlin-settings.spec.js` → seeded settings/exclude/trust/pin; `scripts/theia-versions.spec.js` → exact Theia pin. Mapping to numbered ACs is for the orchestrator: no AC ids are in code.

### Test selectors
`script-editor-native` (native host div), `script-editor-workspace-note` (no-workspace note), `script-editor-unavailable-note` (native failed, plain shown); existing `node-settings-button-<id>`.

### How to see it
Open a `.cwf` with a Kotlin Script node in a workspace folder, click the node's gear → Kotlin Script field is the native editor: `flow.` completes, hover on `set`, type mismatch is flagged. Files appear under `<workspace>/.continuum-scripts/` while open. Without a folder: plain editor with "Open a folder to enable code intelligence".

### Verification
- `yarn workspace @continuum/workflow-editor-extension test` → PASS (322 tests)
- `node --test scripts/*.spec.js` → PASS (16)
- `yarn tsc --noEmit -p workflow-editor-extension` → PASS
- `yarn build:workbench` → PASS
- `continuum-system-tests`: `node --test test/*.test.js` → PASS (175); `node --check suites/ui/kotlin-native.mjs` PASS
- Real browser, `suites/ui/kotlin-native.mjs` against a workbench on :3005 (JDK 21, temp seeded config, temp workspace): 20 passed, 0 failed, 1 NOT VERIFIED (explorer). Screenshots in `.claude/.screenshots/CONTNM-180-native-editor/`.
- NOT VERIFIED: no-workspace fallback in a browser (route unit-tested only; the dialog cannot be opened without a workspace to hold the .cwf); Explorer exclusion in a browser (settings seeded and spec'd; tree not rendered behind the dialog); Docker image build and the image's seeded config; second browser tab with live leases; Windows paths; fresh-config trust default through the real Dockerfile; `yarn test` as a whole root script (parts run individually).

### User actions required
Rebuild/restart any running workbench. Nothing to regenerate. `yarn.lock` was regenerated (commit it). Old bridge suites and the branch CONTNM-180 are untouched.

### Docs updated
README (prerequisites, scripts), AGENTS.md (Theia pin rule, script editor), release notes v0.0.16, system-tests README/AGENTS.md.

### SCOPE / questions
Trust default (`security.workspace.trust.enabled=false`) is seeded as a user-overridable default; a workspace folder is required for code intelligence; the bridge suites in system-tests remain.

## Fix round 1
### Tasks
| Finding | Status | Notes |
|---|---|---|
| FR-1 trust | DONE (browser: trusted path only) | Seed no longer sets `security.workspace.trust.enabled`. `WorkspaceRootSource` gained `isTrusted`/`onTrustChange` (Theia `WorkspaceTrustService`); `useWorkspaceTrust` hook; route reason `untrusted`; `WorkspaceTrustNote` "Trust this workspace to enable code intelligence". README/release note say trust is approved once. Seed specs updated. Not seeded: `kotlin.scripts.enabled=false` (release note mentions it as an option). |
| FR-2 options | DONE | `src/common/CodeEditorOptions.ts` + spec (freemarker2/markdown/json/rows/defaults/only kotlin native). Release note names the per-node behaviour change. One-off browser check of Rest/Claude/CreateTable dialogs: NOT VERIFIED. |
| FR-3 lease | DONE | Renewal rewrites files if `Script.kt` vanished (not after dispose); sweep re-runs every lease expiry; boundary spec. |
| FR-4 symlinks | DONE | `ScriptFileSystem.isSymbolicLink` (Theia: `FileStat.isSymbolicLink`); store, sweeper and cleanup refuse symlinked folders; fake FS + specs. |
| FR-5 | DONE | Context memoised by `JSON.stringify` content key. |
| FR-6 | DONE | Suite asserts the model contains the typed text. |
| FR-7/FR-8 | DONE | Release note (settings.json comments dropped, backup kept, paths rewritten each start); AGENTS.md line on re-running `kotlin-native.mjs` after a Theia/Monaco bump. |
| Seed drift | DONE | Spec compares seed folder with `SCRIPTS_FOLDER`. |

### Files changed
workflow-editor-extension: `common/CodeEditorOptions.ts(+spec)`, `common/script-editor/{ScriptEditorRoute,ScriptFileStore,ScriptFileSystem,ScriptFolderSweeper,FakeFileSystem.testing}.ts` and specs; `browser/script-editor/{TheiaWorkspaceRootSource,TheiaScriptFileSystem,ScriptEditorContribution}.ts`, new `useWorkspaceTrust.ts`, `WorkspaceTrustNote.tsx`; `CodeEditorRenderer.tsx`. `scripts/seed-kotlin-settings.js(+spec)`. Docs: README, AGENTS.md, release notes v0.0.16. continuum-system-tests `suites/ui/kotlin-native.mjs`. Bridge suites untouched.

### Test selectors
New: `script-editor-trust-note` (untrusted workspace). Existing: `script-editor-native`, `script-editor-workspace-note`, `script-editor-unavailable-note`.

### Verification
- Editor specs: 333 PASS; script specs 17 PASS; `tsc --noEmit` PASS; system-test unit tests 175 PASS; `yarn build:workbench` PASS.
- `kotlin-native.mjs` on live workbench (:3005, temp config, JDK 21, trust left default; `openWorkflow` approves the prompt): 20 pass, 0 fail, 1 NOT VERIFIED (Explorer not rendered behind dialog). Processes stopped by PID, temp dirs removed; screenshots in `.claude/.screenshots/CONTNM-180-native-editor/fix1/`.
- NOT VERIFIED: the untrusted-workspace note in a browser (suite always approves trust); two tabs sweeping; symlink refusal against the real Theia file service (unit-tested with the fake only); Rest/Claude/CreateTable dialogs in a browser; Docker image.

### User actions required
Rebuild/restart the workbench; commit `yarn.lock`; delete the stale `~/.continuum` trust-off seeding if previously applied (an existing settings.json may still hold `security.workspace.trust.enabled=false` from the earlier seed).

### Docs updated
README, AGENTS.md, release notes v0.0.16, knowledge graph (`workbench.md`, `change-log.md`).

### SCOPE / questions
"Server never becoming ready" detection was not added; only the trust service is used.

## Round 2
### Tasks
| Task | Status | Notes |
|---|---|---|
| Basic mode for Kotlin editors without a valid scriptContext | DONE | `decideScriptEditorRoute` no longer takes a context (reasons: other-language, no-workspace, untrusted); `scriptWrapper(id, undefined)` gives `package ctx<id>` + `fun script(): Any? = run {`; `declarationsText` optional in the store (no `ScriptFlowVariables.kt`, also not on lease recovery); context optional through `NativeScriptSession`, `useNativeScriptEditor`, `NativeScriptEditor`; `CodeEditorRenderer` drops the context condition. A malformed report is parsed to `undefined` and never reaches the wrapper. |
| Docs | DONE | AGENTS.md, release note v0.0.16, continuum-docs `feature-nodes/base-analytics.md` and `architecture/language-intelligence.md` (source docs only; `build/` and versioned docs untouched). |
| System suite | DONE | New scenario `basic` in `kotlin-native.mjs`; the earlier scenarios still use a reported context. |

### Files changed
`common/script-editor/{ScriptEditorRoute,KotlinScriptPrelude,ScriptFileStore}.ts` + specs, `common/CodeEditorOptions.spec.ts`, `browser/script-editor/{NativeScriptSession,useNativeScriptEditor}.ts`, `NativeScriptEditor.tsx`, `CodeEditorRenderer.tsx`; suite `kotlin-native.mjs`.

### Specs
Route spec (kotlin native whatever reported; other languages plain), neutral wrapper spec, store spec (no declarations file, also on recovery), options spec (malformed report still native). Editor specs 320 pass (fewer than before only because the route's context-permutation loops were removed).

### Test selectors
Unchanged (`script-editor-native` etc.).

### Verification
- Editor specs 320 PASS; `tsc` PASS; build PASS; system-test unit tests 175 PASS.
- Live workbench (:3005, temp config, JDK 21): `kotlin-native.mjs` 29 pass, 0 fail, 1 NOT VERIFIED (Explorer). `basic` scenario: native editor without report; folder holds `.lease`+`Script.kt` only; neutral wrapper; type mismatch marker; `java.util.ArrayList<String>().` offers add/remove/addAll; `listOf(1).` offers size/contains/first; saved text is exactly the typed text; folder removed on close; malformed report gives basic mode and its content is not in the file. Processes stopped by PID, temp dirs removed; screenshots in `.claude/.screenshots/CONTNM-180-native-editor/round2/`.
- NOT VERIFIED: the Docker image; untrusted-workspace note in a browser.

### Findings worth knowing
The language server does not complete package segments: `java.util.` alone offers only unrelated top-level items. Members of Java and Kotlin expressions, and type errors, work. The release note and docs therefore say "Java classes" without promising package-path completion.

### User actions required
Rebuild/restart the workbench.
