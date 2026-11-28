# Kotlin Script editor on a Theia-native Monaco editor — Feature report
Date: 2026-11-28 · Status: READY WITH OPEN ITEMS

## Overview
The Script node dialog now uses Theia's own Monaco editor on a temporary `.kt` file inside the open workspace. The existing `fwcd.kotlin` plugin serves it, so users get typed completion (`flow.get/set/all`), hover with KDoc and live type errors. The custom language-server bridge is not needed: one shared Kotlin JVM replaces it (spike: about 0.5 GB at start, 0.85–0.95 GB while analysing). The wrapper lines are hidden and the stored script is exactly what the user typed. Without a trusted, open workspace the dialog falls back to a plain editor with a short note.

User story: as a workflow author I want real Kotlin intelligence in the Script dialog without a second language-server stack, so the workbench is lighter and easier to maintain.

Spike verdict (`spike-report.md`): **WORKS WITH CAVEATS**. The temp folder must be under the opened workspace root; an extra-root route was rejected.

## How to use it
Open a workspace folder, open a `.cwf` with a Kotlin Script node, click the node's gear. Type `flow.` for completion, hover `set` for docs, write `val x: Int = "oops"` to see the error. Files live under `<workspace>/.continuum-scripts/ctx<id>/` while the dialog is open (hidden from Explorer and search, git-ignored by its own `.gitignore`). With no folder open, or an untrusted one, the editor is plain and shows "Open a folder…" or "Trust this workspace…". Rebuild and restart the workbench after pulling.

## What changed
| Repo | Area | Change | Key files |
|---|---|---|---|
| continuum-workbench (branch `CONTNM-180-native-editor`, from b8db88b, uncommitted) | Theia pin | All `@theia/*` pinned to exact 1.74.1 (fixes the 1.77/1.74 mix that broke boot); `scripts/theia-versions.spec.js` | 4× `package.json`, `yarn.lock` |
| continuum-workbench | Plugin and seed | `fwcd.kotlin` 0.2.36 checksum-pinned; seed writes `kotlin.*`, `files.exclude`/`search.exclude` for `.continuum-scripts`, server config | `scripts/install-pinned-plugins.js`, `seed-kotlin-settings.js`(+spec), `download-kotlin-ls.sh`, `kotlin-language-server-launcher.sh`, `Dockerfile`, `entrypoint.sh`, `.gitignore` |
| continuum-workbench | Pure units | Script context, prelude, position mapper, naming, model text, route decision, hidden-area and cursor clamp, temp-file layout, store with lease, sweep plan and sweeper | `workflow-editor-extension/src/common/script-editor/*`, `DialogEditorLanguage.ts`, `CodeEditorOptions.ts` (+specs) |
| continuum-workbench | Theia glue | Native editor host, file-system adapter, services store, sweep on start and workspace change, trust and workspace hooks and notes | `src/browser/script-editor/*`, `WorkflowEditorExtentionModule.ts`, `MonacoLanguageRegistration.ts` |
| continuum-workbench | Renderer | `CodeEditorRenderer` is the single branch point (native or plain). It now reads `language`/`rows` from `uischema.options` (they were read from a prop JSONForms never passes) | `CodeEditorRenderer.tsx` |
| continuum-workbench | Docs | README, AGENTS.md, release notes v0.0.16 | |
| continuum-system-tests (branch `CONTNM-180`, uncommitted) | Browser suite | New `suites/ui/kotlin-native.mjs`; README and AGENTS.md | |
| continuum-docs (branch `platform/0.0.23`, uncommitted) | Docs | 4 pages updated (below) | |

Diff stat, workbench vs b8db88b: 16 modified files, +199/−89, plus untracked scripts, specs and the new `script-editor` folders.

### API changes
None.

### Documentation
continuum-docs, platform 0.0.23 (`docs/`, unreleased). Pages: `architecture/language-intelligence.md` (rewritten), `deployment/workbench-resources.md`, `feature-nodes/base-analytics.md`, `contributing/create-new-nodes/design-the-settings-dialog.md`. `npm run build` PASS, no broken links. No sidebar change. The orchestrator corrected one line: `.continuum-scripts` has its own `.gitignore`, so users need not add it.

### Breaking changes / upgrade notes
- A workspace folder must be open and trusted for code intelligence (the Theia trust dialog is answered once).
- Seed rewrites `settings.json` as plain JSON (comments lost, one backup kept) and rewrites `kotlin.languageServer.path` and `kotlin.java.home` on every pod start.
- Behaviour change in other code editors: Rest (`freemarker2`), Claude (`freemarker2`, `markdown`, `json`) and CreateTable (`freemarker`→`freemarker2`) now honour `language` and `rows`. Before, all were Kotlin with 15 rows. Named in the release note.
- The old bridge stays on branch `CONTNM-180` with its system-test suites (`kotlin-lsp.mjs`); they are not deleted here (task T12 deliberately not done).

## Acceptance criteria
Requirements list outcomes without numeric IDs; AC numbers are those used by the browser tester.

| AC | Criterion | Status | Evidence |
|---|---|---|---|
| AC-12 | Typed completion, KDoc hover, type-mismatch marker | VERIFIED | Browser test; `ac12-*.png` |
| AC-14 | Wrapper hidden, lines start at 1 | VERIFIED (opening); replace and model change by unit specs only | `ac12-dialog-open.png`; `HiddenAreaController.spec`, `PositionMapper.spec` |
| AC-15 | Stored script equals typed text | VERIFIED | `.cwf` read from disk |
| AC-16 | Two dialogs, own diagnostics, no clashes | VERIFIED (two browsers) | `ac16-tab-a/b.png` |
| AC-17 | Folder deleted on close; stale folder swept; hidden from Explorer | VERIFIED (sweep only after lease expiry, by design) | folder listings; `ac17-explorer-dialog-open.png` |
| AC-11 | No workspace: plain editor with note, save works | VERIFIED (empty `.theia-workspace`) | `ac11-*.png` |
| Untrusted workspace note | Plain editor with trust note | NOT VERIFIED in a browser; route unit-tested | suite always approves trust |
| AC-19 | JSON and CEL controls stay plain | VERIFIED with simulated UI schema | `ac19-other-editors.png` |
| AC-19 | Rest, Claude, CreateTable dialogs in a browser | NOT VERIFIED (`CodeEditorOptions.spec` only) | |
| AC-13 / AC-20 | Context members, single JVM | NOT VERIFIED (AC-13 no-context path is unit-tested) | |
| Theme | Dark theme usable | VERIFIED | `dark-theme-completion.png` |
| Boot | Clean build and boot, fwcd activates | VERIFIED (dev run, `yarn build:workbench`) | `04` T2; Docker image NOT VERIFIED |
| Lifecycle edge cases | Two tabs sweeping; symlink refusal on the real file service | NOT VERIFIED (fake file system specs only) | |

Counts: VERIFIED 9, PARTIALLY VERIFIED 0, NOT VERIFIED 5 (AC-14 and AC-19 simulated are counted VERIFIED with the caveats shown).

## Quality
- Unit tests: editor 333 PASS, scripts 17 PASS, `tsc --noEmit` PASS, `yarn build:workbench` PASS, system-test unit tests 175 PASS. All from the dev report; not re-run by the reporter.
- System tests: no platform stack needed; `kotlin-native.mjs` run in a real browser: 20 pass, 0 fail, 1 NOT VERIFIED (Explorer, hidden behind the dialog). The old bridge suites are untouched.
- Browser tests (independent, round 1, before fix round 1): PASS, no failures. Fix round 1 changed trust, lease, symlink and options behaviour and was covered only by the developer's suite.
- Reviews: backend n/a; frontend CHANGES REQUESTED (0 blocker, 2 major, 5 minor, 2 nit), then addressed in fix round 1. **No re-review was run.**
- Fix rounds used: 1.

## Open items
- Review findings are marked DONE by the developer but **not re-reviewed**: FR-1 trust, FR-2 options, FR-3 lease, FR-4 symlinks, FR-5 key, FR-6 suite assertion, FR-7 release note, FR-8 AGENTS note, seed drift. Treat as unconfirmed by a reviewer.
- FR-9 [NIT] system-test suite uses `os.tmpdir()`, consistent with sibling suites. Not changed.
- Not seeded: `kotlin.scripts.enabled=false`; only mentioned in the release note as an option.
- NOT VERIFIED: untrusted-workspace note, two tabs sweeping, symlink refusal on the real file service, Rest/Claude/CreateTable dialogs in a browser, Docker image, Windows paths, memory on a pod, Explorer exclusion beyond the one browser run, AC-13/AC-20.
- A killed tab's folder stays up to 120 s. Opening a file with no folder open makes Theia adopt its parent as workspace, so the plain-editor case is reachable only with an empty workspace.
- Detecting "server never becoming ready" was not added.

### Decisions to flag
1. Workspace trust is left at the Theia default, not disabled (fix round 1 removed the seeded `security.workspace.trust.enabled=false`). A trust prompt appears once per workspace; the dialog shows a note until trusted.
2. Other code editors now honour `language`/`rows` (visible change to Rest, Claude, CreateTable).
3. Pod memory default left at 2Gi/4Gi (not changed or measured on a pod).
4. An existing `settings.json` may still hold `security.workspace.trust.enabled=false` from the earlier seed; remove it by hand.

## User actions before merge
1. Rebuild and restart any running workbench.
2. Commit `yarn.lock` and the rest of the uncommitted work in continuum-workbench (branch `CONTNM-180-native-editor`), continuum-system-tests (`CONTNM-180`) and continuum-docs (`platform/0.0.23`).
3. Check existing `~/.continuum` and pod PVC `settings.json` for a leftover `security.workspace.trust.enabled=false`.
4. Build the Docker image and boot it with a fresh config dir.
5. Optionally have the frontend expert re-review the fix round, and browser-check Rest/Claude/CreateTable dialogs and the untrusted-workspace note.
6. Decide the pod memory default. Tag v0.0.16 notes when released. No client regeneration or OpenAPI lint is needed.

## Discrepancies
- The git diffs match the dev report's file lists; no unlisted changes found.
- `09-docs.md` says the four docs pages "had been committed earlier"; they now show as uncommitted modifications on `platform/0.0.23`.
- `09-docs.md` says users must add `.continuum-scripts` to git ignore; this was corrected (the folder has its own `.gitignore`).
- The dev report's fix-round "knowledge graph" update is outside the diffs checked here (`.claude` is not in the repos).
- The spike's workaround patches (esbuild plugin, dropped AI packages, patched plugin-vscode-init) were reverted; the Theia pin replaces them.

## Knowledge updates
1. **workbench.md** — Script dialog uses a native Theia Monaco editor (`MonacoEditorProvider.createInline`) on `<first workspace root>/.continuum-scripts/ctx<16 chars>/Script.kt`, served by `fwcd.kotlin`. Route in `src/common/script-editor/ScriptEditorRoute.ts` (native only with a valid `scriptContext`, an open folder and a trusted workspace); single branch point `CodeEditorRenderer.tsx`; glue in `src/browser/script-editor/`. Evidence: those files.
2. **workbench.md** — Temp-file lifecycle: `ScriptFileStore` lease renewed every 30 s, valid 120 s, rewrites files if `Script.kt` vanishes; `ScriptFolderSweeper` runs at start, on workspace change and every lease expiry; only `^ctx[a-z0-9]{16}$` folders are deleted; symlinked folders are refused; `.continuum-scripts/.gitignore` is `*`. Evidence: `ScriptFolderLayout.ts`, `ScriptFolderSweepPlan.ts`, `ScriptFileStore.ts`.
3. **workbench.md** — `CodeEditorRenderer` formerly read `options` from a prop JSONForms never passes (all editors were Kotlin/15 rows); it now uses `uischema.options` via `CodeEditorOptions.ts`; only `kotlin` with a context is native. Evidence: `CodeEditorOptions.spec.ts`.
4. **workbench.md** — The plain Kotlin editor uses Monaco id `continuum-kotlin-script` because a `kotlin` model starts the fwcd JVM. Evidence: `DialogEditorLanguage.ts`.
5. **dev-environment.md** — `seed-kotlin-settings.js` (run by `yarn start` and `entrypoint.sh`) writes `kotlin.*`, `files.exclude`/`search.exclude` and the fwcd `config.json`; it rewrites `settings.json` as plain JSON with one backup; it does not touch workspace trust. `THEIA_CONFIG_DIR` overrides the config dir. Evidence: the script and its spec.
6. **dev-environment.md** — All `@theia/*` exact 1.74.1 (4 package.json plus `yarn.lock`), enforced by `scripts/theia-versions.spec.js`; the earlier 1.77 mix caused "Cannot apply @injectable decorator multiple times" and no plugin activation. `fwcd.kotlin` 0.2.36 is checksum-pinned. Evidence: `package.json`, `spike-report.md`.
7. **dev-environment.md** — `continuum-system-tests/suites/ui/kotlin-native.mjs` needs a dev-build workbench, a seeded config dir and JDK 21, with no platform stack; the bridge suites live on branch `CONTNM-180`. Evidence: suite header.
8. **workbench.md** (pitfall) — With no folder open, `File > Open` on a file makes Theia open the parent as workspace, so the no-workspace plain editor appears only with an empty workspace. Evidence: `06-browser-test.md` caveat 1.
9. **workbench.md** (pitfall) — Theia's trust service gates the native editor; an existing settings.json may still carry `security.workspace.trust.enabled=false` from an earlier seed. Evidence: `04-frontend-dev.md` fix round 1.
