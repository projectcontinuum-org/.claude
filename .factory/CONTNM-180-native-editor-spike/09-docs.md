# Docs — Theia-native Kotlin Script editor
## Round 1
### Target version
Platform 0.0.23 (unreleased; branch `platform/0.0.23` of continuum-docs). Edited `docs/` (next) only; no snapshot run.

### Pre-existing local changes in continuum-docs (left untouched)
None at start (`git status` clean). The four pages below had been committed earlier for the bridge design.

### Pages
| Page | Created/Updated | What a reader learns | Source |
|---|---|---|---|
| `architecture/language-intelligence.md` | Rewritten | Native Monaco editor on a temp file under `<workspace>/.continuum-scripts`, served by `fwcd.kotlin`; which editor is chosen when; hidden wrapper, position mapping, per-script package, cleanup/lease/symlinks, Theia 1.74.1 pin | spike-report.md, 04-frontend-dev.md, workbench `script-editor/*`, `CodeEditorOptions.ts` |
| `deployment/workbench-resources.md` | Updated | One shared server (~0.5 GB start, 0.85–0.95 GB analysing); workspace must be writable and trusted; seeded Java options; removed the bridge's idle-stop/restart/two-server rows | spike-report.md, `seed-kotlin-settings.js`, release notes v0.0.16 |
| `feature-nodes/base-analytics.md` | Updated | Temp file in `.continuum-scripts`, the three plain-editor notes and remedies, other code editors honour language/rows; removed status chip | `WorkspaceRequiredNote/TrustNote`, `CodeEditorRenderer.tsx`, release notes |
| `contributing/create-new-nodes/design-the-settings-dialog.md` | Updated | `scriptContext` needs open trusted workspace; `language`/`rows` honoured on every code control | `CodeEditorOptions.ts` |

### Sidebar / navigation changes
None.

### Verification
- `bash -ic 'npm run build'` in continuum-docs → PASS (static files generated, no broken links).

### Not documented on purpose
NOT VERIFIED items: untrusted-workspace note in a browser, symlink refusal on the real file service, two tabs sweeping, Docker image build, Windows paths, Explorer exclusion in a browser. Docs state designed behaviour only. The old bridge suites and the bridge branch are not described. Memory figures are the spike's measurements; the pod default (2Gi/4Gi) is unchanged.

### SCOPE / questions
None. Note: `.continuum-scripts` is not in git ignore automatically in the user's repo; the docs tell users to add it (release notes say it is ignored by git — worth confirming).
