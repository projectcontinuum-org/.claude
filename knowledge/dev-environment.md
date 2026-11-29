# Dev environment and gotchas (verified on the maintainer's Linux box)

Shell: bash; source `~/.bashrc`/`~/.bash_profile` per the factory shell rules.

| Need | Command |
|------|---------|
| Node/Yarn | `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use 24` |
| Gradle | JDK 21 required (default JDK 25 breaks it): `export JAVA_HOME=$HOME/.sdkman/candidates/java/21.0.11-tem PATH=$JAVA_HOME/bin:$PATH`; add `--offline` |
| Platform tests | `./gradlew :continuum-orchestration-service:test :continuum-message-bridge:test :continuum-commons:test --offline` |
| Workbench specs/types | in `workflow-editor-extension`: `npx tsc --noEmit`; `yarn -s test` |
| Docs build | in `continuum-docs`: `npm run build` |
| Rebuild orchestrator image | `./gradlew :continuum-orchestration-service:jibDockerBuild`, then in `continuum-system-tests/docker`: `docker compose up -d --no-deps --force-recreate continuum-orchestration-service` |
| Run workbench for screenshots | in `continuum-workbench/continuum-workbench`: `./node_modules/.bin/theia start --plugins=local-dir:./plugins --port 3005`; then in `continuum-system-tests`: `WORKBENCH_UPSTREAM=http://127.0.0.1:3005 PROXY_PORT=3013 node suites/ui/proxy.mjs`; drive with `suites/ui/lib.mjs` |

## Gotchas

- **Screenshots/images are never versioned.** Agents write them to `.claude/.screenshots/<task-id>/round-<n>/`
  (ignored by `.claude/.gitignore`; use `SHOT_DIR=<abs path>` for `continuum-system-tests/suites/ui`). Reports cite the path only.

- "Feature not working" after a backend change → the running docker container is probably the old published image
  (this happened with `iteration` in CEL). Rebuild + recreate, then confirm inside the container.
- Worker image `continuum-feature-base:0.0.10` lacks newer node changes (e.g. Kotlin `flow`) until rebuilt.
- `continuum-system-tests/suites/ui/canvas-theia-theme.mjs` supports `ONLY=deep` (four nested loops); like the other suites in this area it changes the persisted Theia theme (ends on Continuum Dark). Viewer Cancel through the :3013 proxy returns 406: investigated, it is the platform, not the proxy (see the next bullet).
- UI suites review (2026-11-29, ui-system-tests-review): `bash -ic 'make ui'` with `WORKBENCH_URL=http://127.0.0.1:3013 PASSTHROUGH=1 SHOT_DIR PUPPETEER_PATH` works (node only on the interactive PATH; env reaches the recipe) but takes ~26 min and exits 2 (3 stale checks: loops.mjs corner hit-area (zoom 1.157 after the first drop refits an empty canvas to 2.0 then 3 zoom-outs), loops.mjs CEL-only badge (Loop header hides condition chip + badge below ~700 css px width), loops-dialog collapsed-viewer `▸ expand` text (now an icon button)). `loops.mjs`/`loops-dialog.mjs` print no totals; `ONLY` is exact-match in loops-dialog (comma lists and unknown names run nothing and exit 0). Default run of loops-dialog skips design/dragout/mouse/payload/collapse/dbl/r5*. The compose nginx on :3002 routes `/credentials-manager` (what the product calls) but `proxy.mjs`/`lib.mjs` forward `/credentials-server`. Transient SCHEDULED in the viewer lasts ~45 ms (only the node downstream of the slow Create Table is observable); the theme suite's 25 ms polling recorder can miss it under load.
- `pkill`/`killall` are blocked: use `pgrep` then `kill <pid>`.
- UI suites fix round (ui-system-tests-review round 1): `continuum-system-tests/suites/ui` now has shared pieces in `lib.mjs` (`runScenarios`, `finishSuite`, `widenLoop`, `openSideTab`, `setTheme`), pure helpers `only.mjs` (strict `ONLY`: comma list, unknown name exits 1, `requires`) and `browser-errors.mjs` (allow-list: Theia "view container is disposed", favicon 404, plugin-host Node deprecation notice, Kotlin LS launch failure in a local build); each scenario records one "no unexpected browser console errors or HTTP 4xx/5xx" check; `make ui` refuses `ONLY`; `npm run check` also syntax-checks `suites/ui/*.mjs`; `npm test` has `test/ui.test.js`. Loops >= 900 px wide where the header chip/CEL-only badge is read. `proxy.mjs`/`lib.mjs` route `/credentials-manager`. Facts verified: the viewer's Cancel (and Terminate) 406 is the platform: the generated client sends `Accept: application/problem+json` only while the api-server controller is `produces = application/json`, so `curl -X POST -H 'Accept: application/problem+json' :8080/api/v1/workflow/x/cancel` is 406 and `Accept: */*` is 404/204; the proxy forwards headers untouched. In `setTheme`, typing a theme name into Theia's colour-theme quick pick makes Theia throw `Cannot read properties of undefined (reading 'id')` per keystroke; click the row instead. Right side bar tabs have no title/aria-label; find them by `.lm-TabBar-tabLabel` text ("Node Explorer", "Workflow Runs"); the Schedule options button has `aria-label="schedule workflow options"`. A MutationObserver on class changes is the reliable way to see the ~45 ms SCHEDULED state.
- Workbench `tsconfig.test.json` only compiles `src/common`; specs elsewhere are not run.
- After editing `continuum-core/src/types`, run `npx tsc` in `continuum-core` so `dist/` types update.
- Do not commit product repos unless asked. Co-authored-by trailer rule applies when committing.
- Be honest in reports: state what was not rebuilt/run in a browser.
