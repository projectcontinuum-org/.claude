# Browser test report: native Script editor (CONTNM-180-native-editor)

## Round 1 (independent of the developer's suite)

### Environment
- Workbench: branch `CONTNM-180-native-editor`, `yarn build:workbench` (turbo cache hit, up to date), run with `theia start --port 3005` on a temp seeded `THEIA_CONFIG_DIR` (seed script output: bundled fwcd server, trust off, `files.exclude`/`search.exclude`), a temp workspace folder, JDK 21.0.11-tem (SDKMAN). A second instance on :3006 with a fresh config dir was used for the no-workspace case.
- Driver: Puppeteer (factory tools dir), headless Chromium, 1700x1000. Own script (not `suites/ui/kotlin-native.mjs`); node probes only via DOM (no Monaco/webpack hooks).
- Screenshots: `.claude/.screenshots/CONTNM-180-native-editor/round-2/`.
- Temp dirs, temp config dirs and both workbench process trees (by PID) removed/stopped; `~/.continuum` untouched.

### AC coverage
| AC | Scenario | Result | Evidence |
|---|---|---|---|
| AC-12 | Kotlin Script dialog on a workspace `.cwf`: `flow.` completion lists `get(name: String)`, `set(...)`, `all()`; hover on `set` shows `fun set(name: String, value: Any?): Unit` + KDoc; `val x: Int = "oops"` gets a squiggle, hover says "Type mismatch: inferred type is String but Int was expected (TYPE_MISMATCH)" | PASS | `ac12-dialog-open.png`, `ac12-completion.png`, `ac12-hover.png`, `ac12-error-hover.png`, `ac12-diagnostics.png` |
| AC-14 | Rendered lines show only the user's text (no `package`/wrapper/closing brace), line numbers start at 1 | PASS (opening only; replace/model-change covered by unit specs) | `ac12-dialog-open.png` |
| AC-15 | Typed `flow.set("a", 1)\nval x: Int = "oops"\n`, Save changes, Ctrl+S: stored `script` equals exactly the typed text | PASS | `.cwf` read from disk (script string compared) |
| AC-16 | Two independent browsers on the same `.cwf`, both dialogs open: two distinct folders, each shows its own error squiggle and only its own text; closing A removes one folder and leaves B working, closing B leaves none | PASS | `ac16-tab-a.png`, `ac16-tab-b.png` |
| AC-17 folder lifecycle | `.continuum-scripts/ctx...` exists while open, is gone after Cancel/Save | PASS | folder listing |
| AC-17 sweep | Tab killed with dialog open leaves the folder; next page load removes it once its lease is older than the 120 s expiry (a load within 120 s correctly keeps it, as it may belong to a live tab) | PASS (by design: not swept before expiry) | folder listing |
| AC-17 Explorer | Explorer open, dialog open, `.continuum-scripts` exists on disk: tree shows `expl.cwf`, `main.cwf`, `visible.txt`, not `.continuum-scripts` | PASS | `ac17-explorer-dialog-open.png` |
| AC-11 | No folder open (Explorer "NO FOLDER OPENED"; an empty `.theia-workspace`), `.cwf` opened via File > Open: dialog shows a plain Monaco editor, note "Open a folder to enable code intelligence", no native host, typing works, Save writes the text, no folder created, no page errors | PASS (see Caveat 1) | `ac11-no-workspace-dialog.png`, `ac11-no-workspace-typed.png` |
| AC-19 | Node with JSON (`format: code`) and CEL (`language: cel`) code controls: both plain Monaco, no note, no native host, no temp folder, typing works | PASS (Rest/CreateTable/Claude nodes themselves not available without the platform stack; simulated with equivalent UI schema) | `ac19-other-editors.png` |
| Theme | Dark theme (`workbench.colorTheme=dark`): diagnostics and completion work, readable | PASS | `dark-theme-completion.png` |
| AC-13, AC-20 | context-member / bad-context, single JVM | NOT VERIFIED (not requested; AC-13 only no-context path is unit-tested) | |

### Failures
None.

### Findings / caveats (not failures)
1. **A no-folder workbench cannot be reached by simply opening a `.cwf`.** With nothing open, `File > Open...` on a file makes Theia open the file's parent as the workspace (the workbench then ran fwcd on my home folder and showed "Unable to watch for file changes in this large workspace"; the native editor and `~/.continuum-scripts` appeared). Also, a plain `http://host/` reload re-opens the most recent workspace. Users get the plain+note editor only when no folder is open at all (e.g. a `.theia-workspace` with no folders, as tested). Worth knowing for the docs/system test; not a defect of the editor.
2. Page error `view container is disposed` (Theia, when the dialog's tab is torn down) and the `DEP0040 punycode` plugin-host warning appeared; both are Theia/plugin noise, not related to the feature. `/api-server` 404s expected without the stack.
3. A killed tab's folder survives up to 120 s (lease expiry) and appears in the workspace meanwhile (hidden from Explorer/search by settings).
4. Screenshots of the same name are overwritten by reruns; the shown set is from the last run.

### Console & network errors observed
`pageerror: view container is disposed` (Theia), `DEP0040 punycode` (plugin host); no feature errors.

### Files changed
None in product code. Throwaway scripts and temp dirs removed. This report and the screenshots only.
