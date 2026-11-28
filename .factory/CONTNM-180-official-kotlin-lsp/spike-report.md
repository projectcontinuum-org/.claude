# Spike: official JetBrains Kotlin LSP vs fwcd.kotlin in the workbench

Verdict: **STAY ON FWCD FOR NOW** (re-evaluate when the official server leaves Alpha and its licence allows redistribution).

Tested: `JetBrains.kotlin-server` vsix 0.0.86 (the linux-amd64 file attached to GitHub release v271.2085.0), run in a throwaway Theia workbench on :3005 with its own THEIA_CONFIG_DIR and plugins dir. No product file was changed. fwcd baseline for the same suite: `kotlin-native.mjs` 20 pass / 0 fail / 1 NOT VERIFIED.

## 1. Facts re-verified

| Question | Result |
|---|---|
| Licence | Repo `LICENSE.txt` is Apache-2.0, but the README says the server is "partially closed-source" (proprietary parts of Air/Fleet) and the project is **Alpha**. The vsix ships the **JetBrains Free Plugin License Agreement v1.0 (2025-09-15)**: free for commercial use, but non-transferable and non-sublicensable. §3.4(d) forbids giving the plugin to third parties without written permission. §3.4(c) forbids derivative works (repackaging, modifying). §3.4(f) forbids using it to build a competing product. JetBrains may discontinue it with 30 days' notice. Baking it into our Docker image is therefore redistribution and needs written permission or legal review. The safe pattern is for the end user to download it. |
| Distributable | The vsix is on download.jetbrains.com. Published SHA-256 `e7e25b31…af203d3b` matched the downloaded file. `<file>.sha256` URLs exist. Open VSX `JetBrains/kotlin-server` latest is **0.0.162** (2026-11-25), a newer build than the release vsix, with per-platform files, sigzip and sha256. **0.0.162 was not tested.** |
| Size | vsix 376,434,380 B (359 MiB). Unpacked **1.2 GB**: server/lib 563 MB, server/plugins 404 MB, JBR 183 MB. fwcd is about 90 MB in total. |
| Java | It bundles **JBR 25** (`minRequiredJavaVersion` 25) and needs no system JDK. Our JDK 21 is irrelevant to it. Extension engines: node >=22.20, vscode ^1.105.1. |
| First-run gate | The server does not start until `intellij.region` and `intellij.dataSharing` are set. Otherwise a "Complete Setup" wizard appears. I seeded `europe` / `none` in settings.json. The operator would pick a region and data-sharing consent on the user's behalf, which is a legal/consent question. A licence-activation path exists but was not triggered. |
| Launch | `lsp-router` then `intellij-server --socket=127.0.0.1:0 --multi-client --idle-timeout 10s`, a loopback TCP server, not stdio. It writes a per-workspace RocksDB index and an instance dir under `$XDG_CACHE_HOME/JetBrains/IntelliJServer`. |
| `.kts` | The extension contributes only language `kotlin` with extension `.kt`. No `.kts` support. The script editor uses `.kt`, so this is a minor issue, but `.kts` is not handled. |

## 2. Measurements

| Metric | Official server | fwcd (earlier spike) |
|---|---|---|
| Process start after opening a file (incl. extension activation) | about 3.5 s | not re-measured |
| First syntax-error marker, bare folder | about 5.6 s | fwcd reports none |
| RSS, bare folder | 690–740 MB | run with `-Xmx512m` |
| RSS, imported Maven project | about 0.9–2.0 GB (default `-Xmx2048m`) | |
| Maven import + indexing | about 5.6 s import, about 12.5 s to index 45,576 files | |
| Idle shutdown | about 10 s after the last client leaves | |

## 3. Scenario results (same scenarios as `kotlin-native.mjs`)

**Bare workspace folder (what the Script editor uses: `.continuum-scripts/ctx…/` with sibling declarations).**
Server log: `Project import skipped … no supported build system found in the project root`. There is no module, so there is no stdlib and no semantic analysis.

- Syntax error marker ("Expecting ')'"): **works**, about 5.6 s. This is an advantage over fwcd.
- Type mismatch marker (`val n: Int = "text"`): **none** in 60 s.
- `flow.` completion: only Monaco word-based suggestions. `get`/`set`/`all` are absent.
- Hover on `set` (KDoc): empty.
- Suite result: 3 pass, 3 fail (diagnostics, completion, hover).

**Imported Maven project** (pom.xml with kotlin-stdlib 2.2.20, `src/main/kotlin/Hello.kt` with a type error).

- The import succeeded, but it needs an external `mvn` binary (the first attempt failed with "Cannot run program mvn") plus network. Gradle is analogous.
- **No marker appeared** in Theia after 150 s, nor after a 70 s run with a typed edit after indexing. The server log shows no exception, only "Updated 0 files" lines.
- The cause is **not root-caused**. Hypotheses: diagnostics are pull-based and Theia's VS Code API shim does not trigger them, or API-version mismatch (the extension wants vscode ^1.105.1). Either way the extension does not work out of the box in our Theia.
- I did not complete the `workspace.json` / `intellij.projects` type `json` route (a hand-made project model with stdlib for the bare folder). The server class layout suggests it is possible, but it is unverified. It would also require generating a model per script folder.

## 4. Why not switch

1. **Does not work in our setup today.** A bare folder gets syntax errors only, with no types, completion or hover. The only supported way to get semantics is a Gradle/Maven import, which needs build tools and network in the image, and even then no semantic diagnostics reached the Theia editor in my tests.
2. **Licence blocks baking it into our image** (§3.4 above), and it needs a region and consent seeded on behalf of users.
3. **Weight.** About 1.2 GB on disk (vs about 90 MB) and 0.7–2 GB RSS (vs a 512 MB heap). The current Helm pod floor would have to rise.
4. **Maturity.** Alpha, no `.kts`, and it uses a socket launcher with an idle timeout that does not fit our launcher script.
5. fwcd deprecation is real but has no near-term cost: the pin is checksummed and the stdlib repo workaround is already in place.

## 5. Size estimate if we switched later (rough, L)

| Area | Change |
|---|---|
| Pins | New `theiaPlugins` entry and checksum in package.json (per-platform vsix from Open VSX or download.jetbrains.com); drop fwcd pin. |
| `install-pinned-plugins.js` | Platform-specific download (amd64/arm64) and checksum verification; roughly +40 lines. Runtime or first-run download if the licence forbids baking it in. |
| Seed settings | `seed-kotlin-settings.js` and spec: `intellij.region`, `intellij.dataSharing`, `intellij.buildTool`, `intellij.additionalJvmArgs` (Xmx, system/log paths). Needs a consent decision. |
| Dockerfile / entrypoint | Remove `download-kotlin-ls.sh` and the launcher; add Maven or Gradle (or a generated `workspace.json`); +1.2 GB image; larger pod memory; writable XDG cache dir. |
| Script editor | A generated project model or `pom.xml` with kotlin-stdlib for each `.continuum-scripts/ctx…` folder, plus the declarations file; this is the main risk. |
| Licence notice | Third-party notice and EULA handling for JetBrains terms. |
| Tests | `kotlin-native.mjs` scenario updates, readiness timing, per-scenario expectations (syntax markers now exist), seed-settings spec. |
| Docs / release notes | Admin docs (memory, consent, offline install), release notes. |

## 6. Not verified

- Open VSX 0.0.162 (the newest build).
- Root cause of the missing semantic diagnostics in Theia with a Maven project.
- `workspace.json` / `intellij.projects` json importer for a bare folder.
- Gradle import; arm64 build.
- `.kts` behaviour beyond the manifest.
- Memory with a capped `-Xmx`.
- Whether JetBrains would grant written permission to redistribute.

## 7. Revisit trigger

Re-test when the server is out of Alpha, JetBrains documents redistribution terms (or provides a supported download flow), and a no-build-system mode (single-file or workspace.json) gives stdlib-aware analysis. Retry then with Open VSX's latest build.
