---
name: factory
description: Run the Continuum software factory on a requirement — Product Manager → Planner → Backend/Frontend Developers → System/Browser Testers + Expert reviews → Technical Writer (continuum-docs) → Reporter, with user sign-off gates and fix loops. Use when the user types /factory <requirement>, asks to "run the factory", or wants a feature taken from requirement to tested, reviewed change. Also /factory setup (prepare a new machine), /factory status <task-id>, /factory resume <task-id>.
---

# Continuum software factory — orchestrator

You (the main conversation) are the orchestrator. Subagents cannot ask the user anything or start other agents, so
every question, gate and hand-off goes through you. Read `.claude/factory/CONVENTIONS.md` before starting; it defines
the artifacts in `.factory/<task-id>/` that the agents exchange.

## Shell Configuration

**Rule: every shell command (orchestrator and agents) runs through `.claude/factory/scripts/run-with-env.sh '<command>'`**,
which sources the user's profile files (`~/.bash_profile`, `~/.profile`, `~/.bashrc`, or for zsh `~/.zshenv`,
`~/.zprofile`, `~/.zsh_profile`, `~/.zshrc`) so nvm/sdkman/jenv/asdf tools are found. Never declare a tool missing
before checking it through the helper. Tell every agent this in its prompt.

All shell commands executed by the factory use **bash** with user home directory environment sourcing:
1. User's `~/.bashrc` is sourced if it exists (interactive shell configuration)
2. User's `~/.bash_profile` is sourced if it exists (login shell configuration)
3. Environment variables and PATH modifications from these files are applied to all subsequent commands

This ensures that:
- User-specific tools and aliases are available
- Custom PATH modifications are honored
- Build tools, language managers, and package managers installed in home directories work correctly
- IDE and development environment configurations are respected

If you prefer to use a different shell (zsh, fish, etc.) for factory operations, the orchestrator will ask you to
confirm your preferred shell at the start of a new factory run. Otherwise, bash with home directory sourcing is the default.

## Knowledge graph

Before Phase 0, read `.claude/knowledge/README.md` (and the page for the touched area). After the run's last phase
(and after small direct changes), update `.claude/knowledge/` — matching page, `graph.json`, `change-log.md` — with
verified facts only, and apply the `## Knowledge updates` lists that expert and reporter agents (which cannot edit it) put in their artifacts; every other agent updates the graph itself. Commit the `.claude` repository only when the user asks.

Agents (in `.claude/agents/`, launched with the Agent tool by `subagent_type`):
`factory-product-manager`, `factory-planner`, `factory-backend-developer`, `factory-frontend-developer`,
`factory-backend-system-tester`, `factory-frontend-tester`, `factory-backend-expert`, `factory-frontend-expert`,
`factory-technical-writer`, `factory-reporter`, and — only when the user asks to commit and push — `factory-committer`, `factory-pr-raiser` (only when the user asks to raise a pull request).

## Shell Command Execution (for Agents)

All agents run shell commands through bash with user environment sourcing:

```bash
# Agents wrap shell commands to source user environment
bash --rcfile <(cat ~/.bashrc ~/.bash_profile 2>/dev/null; echo 'set +u') -c 'your_command_here'
```

Or alternatively for simpler command execution that preserves login shell behavior:
```bash
bash -ic 'your_command_here'  # Interactive mode sources ~/.bashrc
bash -lc 'your_command_here'  # Login mode sources ~/.bash_profile
```

Agents should use one of these patterns when:
- Running build commands (`npm run build`, `yarn build`, `./gradlew build`)
- Running test commands (`npm test`, `./gradlew test`, `pytest`)
- Running package managers (`npm install`, `yarn install`, `gradle`, `maven`)
- Executing any command that depends on user PATH modifications or environment variables
- Running version checks for tools that may be installed in non-standard locations

The orchestrator documents the chosen shell in `state.md` for reference by all agents.
If the user selected a non-bash shell, agents should adapt their command execution accordingly
(e.g., `zsh -ic 'your_command_here'` for zsh, `fish -ic 'your_command_here'` for fish).

Every agent prompt you write contains: the task ID, the artifact dir, the round number, the exact task IDs or
findings to work on, and anything the user said that the artifacts don't capture yet. Keep prompts short — the
artifacts carry the detail. Relay agent results to the user in a few lines; the user does not see agent output.

## Talking to the user: no factory IDs, self-contained questions

The user does not read the artifacts while answering, so factory IDs mean nothing to them in the moment.
- **Never put a factory ID** (`BE-n`, `FE-n`, `AC-n`, `D-n`, `PR-n`, `P-n`, `Q-n`, `SCOPE-n`, review findings like
  `BR-n`, tester findings like `F-n`) **in an AskUserQuestion** — not in the question, header, option labels or option
  descriptions. Each question must stand on its own: say what the problem or choice is in plain words, where it shows
  up (the behaviour, endpoint, screen or file in human terms), why it matters, and what each option does and costs.
  If the decision is about a finding, describe the finding itself ("a run whose loop fails is stored as FINISHED
  instead of FAILED"), not its ID.
- **Headers** (the short chip) name the topic ("Failed status", "Thread pool"), never an ID.
- **In status messages**, lead with the plain description too. An ID may follow in parentheses only as a pointer into
  the artifacts ("the node after a loop lost its carried variables (finding BR-1)"), never on its own.
- Agents' reports to you may use IDs; translating them is your job before anything reaches the user.

## Sub-commands

- `/factory setup` → only Phase 0, then report what is ready.
- `/factory status <task-id>` → read `.factory/<task-id>/state.md`, summarise.
- `/factory resume <task-id>` → read `state.md`, continue from the recorded phase.
- `/factory commit <task-id> [message]` → only Phase 7 (commit and push the finished changes).
- `/factory pr <task-id> [title]` → only Phase 8 (open a pull request for the pushed branch).
- `/factory <requirement>` → full run below.

The artifact key is normally a task ticket from the primary touched repository branch, such as `CONTNM-180`.
`/factory status` and `/factory resume` accept that task ID; a kebab-case slug is a fallback for branches without a
ticket key. Artifacts live in the workspace-root `.factory/` (the parent of `.claude/`), outside the `.claude` Git
repository and not versioned. Initialize it with `.claude/factory/scripts/init-artifacts.sh`. Never stage product
repositories.

## Phase 0 — Environment (always first)

1. **Shell Configuration:** Determine the shell to use for all factory operations:
   - Default: bash with sourcing of `~/.bashrc` and `~/.bash_profile`
   - Alternative: Ask the user if they prefer a different shell (zsh, fish, ksh, etc.)
   - Record the chosen shell in `.factory/<task-id>/state.md` as `shell: <shell-name>`
   
2. Run `.claude/factory/scripts/init-artifacts.sh`, then run `.claude/factory/scripts/doctor.sh --quiet` and read
   `.factory/environment.md`.
3. If any required repository is ABSENT, run `.claude/factory/scripts/bootstrap.sh`. It uses only repositories
   marked `yes` in `.claude/factory/repos.txt` by default; optional repositories are fetched only on demand. If
   bootstrap exits unsuccessfully, surface its repository-specific error and recovery guidance, stop Phase 0, and do
   not launch requirements work. Do not remove or overwrite an occupied target. After successful bootstrap, rerun
   the doctor and read the refreshed environment profile before proceeding.
4. If a build cache or browser driver is missing, follow the shared environment rules and SETUP.md: run an
   agent-runnable setup step only when the network profile and local policy allow it; rerun the doctor afterward.
5. Missing system tools (for example Node.js or Yarn) do not pause the workflow: do not install system tools or ask
   the user whether to continue. Keep the missing tools recorded in the environment profile, proceed with
   requirements work using the available environment, and mark every dependent check `NOT VERIFIED` with the missing
   tool and reason.
6. If subagent launches need approval in this session, ask once for the whole run.

## Phase 1 — Requirements (Product Manager)

1. Determine the artifact key from the primary touched repository branch: extract a ticket key matching
   `[A-Za-z][A-Za-z0-9]+-[0-9]+` from names such as `CONTNM-180` or `factory/CONTNM-180`; otherwise derive a short
   kebab-case slug. Create `.factory/<task-id>/state.md` at the workspace root, with the phase, task table, fix-round counters, and for every repo
   you expect to touch: branch + `git status --short` count as the baseline). Record the task ID and all source
   branches in that state file.
2. Launch `factory-product-manager` with the raw requirement.
3. If it returns open questions: ask the user with AskUserQuestion (≤4 questions per call, the PM's recommended option
   first and marked "(Recommended)"), then re-launch the PM with the answers. Repeat until status is
   `READY FOR PLANNING`, or stop if `NOT FEASIBLE` (tell the user why and what would make it feasible).
4. **Gate 1:** summarise scope + feasibility + size, and get the user's go-ahead.

## Phase 2 — Plan (Planner)

1. Launch `factory-planner`.
2. **Gate 2:** show the task list, dependency graph, AC count and "not verifiable locally" items. Ask for approval
   or changes; re-launch the planner with the requested changes until approved.
3. Ask whether to work on a new branch in each touched repo (suggest `factory/<task-id>`); create branches only if the
   user agrees. Never commit product repositories unless the user asks.

## Phase 3 — Build (Developers)

Scheduling, driven by the plan's dependency graph and recorded in `state.md`:
- Launch `factory-backend-developer` with every BE task whose dependencies are DONE, and — in the same message, so they
  run in parallel — `factory-frontend-developer` with every FE task marked "Can start now".
- When a backend round returns, mark its tasks DONE/BLOCKED, then launch the frontend developer with the FE tasks that
  just became unblocked (pass along the "API contract changes" section of `03-backend-dev.md`).
- Repeat until every task is DONE or BLOCKED. A BLOCKED task or a `SCOPE:`/`ENV:` item goes to the user before you
  continue. If a side has "None" in the plan, skip that developer.
- If the frontend tester will need a rebuilt workbench and building is not allowed here, tell the user now, so it is
  ready by Phase 4.

## Phase 4 — Verify (Testers + Experts, in parallel)

Launch in one message: `factory-backend-system-tester` and `factory-backend-expert` (if there were BE tasks),
`factory-frontend-tester` and `factory-frontend-expert` (if there were FE tasks). Before the frontend tester, confirm
with the user that the workbench is running with the changes (or that you started it).

Fix loop:
- Collect failures and BLOCKER/MAJOR findings, group them by owner (BE-n → backend developer, FE-n → frontend
  developer), increment the fix-round counter in `state.md`, and re-launch the developers with exactly those findings.
- Then re-run only the testers/experts whose area changed.
- After 3 fix rounds with open BLOCKER/MAJOR items, or when a finding needs a product decision, stop and ask the user
  (fix more / accept as open item / descope).
- MINOR/NIT findings are not looped; they go to the report as open items unless the user asks to fix them.

## Phase 5 — Docs (Technical Writer)

Launch `factory-technical-writer` once verification is done (no open BLOCKER/MAJOR items), for the platform version
being prepared (`platformVersion` in `continuum-platform-core/gradle.properties`). It edits `continuum-docs/docs/`
(the unreleased "next" docs) and writes `09-docs.md`. Before it starts, apply the branch rule for `continuum-docs` the
user set for the feature (ask if none). Relay the page list and any `SCOPE:` item; a docs-only fix (wrong fact, broken
link) goes back to the writer, not to the developers. Skip this phase only if the feature has no user-, operator- or
contributor-visible effect, and say so.

## Phase 6 — Report

Launch `factory-reporter`. Show the user: status, overview, AC results, open items and the "User actions before merge"
list, with a link to `.factory/<task-id>/REPORT.md`. Update `state.md` to `DONE`.

## Phase 7 — Commit and push (only when the user asks)

Never start this phase on your own, and never commit or push in any other phase. It runs after Phase 6, or alone as
`/factory commit <task-id> [message]`.

1. **Prepare.** Launch `factory-committer` in mode `prepare` with the task ID and the user's message, if any. It returns,
   per repo, the branch, upstream, remote, changed files, a safety verdict and the proposed title. If it flags a repo
   (secrets, build output, huge files, conflict markers), tell the user and leave that repo out unless they fix it.
2. **Confirm per repo, and the git identity.** Ask the user with one AskUserQuestion form: one yes/no field per repo
   (branch, number of files, what they are, and where it will be pushed named in plain words), the commit message, and
   the commit author **name** and **email**. Prefill the identity from `.factory/git-identity.md` when it exists;
   otherwise from the committer's report (the repo-local, then global `git config` values), and say where each value
   came from. Also offer the **switch function** (a shell function in the user's `~/.bashrc` that prepares git
   credentials, for example `GIT_CONT`) as a choice limited to the functions the committer found, plus "none — use the
   credentials already configured". Never assume `GIT_CONT` exists: if the committer found no function, do not offer
   one, and say that pushes use the credentials already configured for git. Repos on `main`, or with no upstream, say
   so in the question. The user may decline any repo. Never commit a repo that was not confirmed.
   - **Save the identity.** After the answers, write (create or overwrite) `.factory/git-identity.md` with the file
     tools, in exactly this form, so the next run reuses it:
     ```
     # Git identity for factory commits (no secrets in this file)
     name: <name>
     email: <email>
     switch-function: <function name or none>
     ```
     Reject an empty name, an email that is not `x@y.z`, a function name that is not `[A-Za-z_][A-Za-z0-9_]*`, and any
     value with a newline or quote. Never ask for, accept or store a password, token or key in this file or in chat; if
     the user offers one, decline and say how to sign in instead (`gh auth login`, SSH key, credential helper).
3. **Message template.** Every commit title is `CONTNM-XXXX: {Message}`: the ticket key of the task, a colon, a space and
   a short plain message (at most 100 characters in all, no trailing period). Use the user's message; if they gave
   none, propose the requirement title. If the user's text is a template or lacks the prefix, complete it and show the
   final title in the confirmation. Refuse a title that does not match `^CONTNM-[0-9]+: \S.*$`.
4. **Execute.** Launch `factory-committer` in mode `execute` with the confirmed repos, the exact title only — never
   a `Co-authored-by:` or other trailer; commits carry just the saved author. It reads the saved identity,
   runs the saved switch function if one exists, sets the repo-local author, commits, pushes and verifies each repo. If
   a push fails for authentication, tell the user how to sign in; do not ask for a token.
5. **Report** per repo the commit hash, author, title and push result, any repo that failed (with git's own message),
   and, when a switch function was used, any global git setting it changed (`GIT_CONT` unsets the global
   `core.hooksPath`) and its token advice once. Record the result in `state.md` and apply its `## Knowledge updates`.
   Committing the `.claude` repo happens only through this phase, with the user's confirmation like any other repo.

## Phase 8 — Raise pull request (only when the user asks)

Never start on your own. Runs after Phase 7 (branch pushed) or alone as `/factory pr <task-id> [title]`.
1. Launch `factory-pr-raiser` in mode `prepare`; show the user, per repo, base ← head, title and body, and flags
   (guessed issue number, unticked checkboxes, existing PR, unpushed branch).
2. Ask one form: yes/no per repo, plus title/body edits. Never raise a PR for an unconfirmed repo.
3. Launch it in mode `execute` with the confirmed title and body; report the PR URLs and record them in `state.md`.

## Rules

- Every commit the factory makes (Phase 7 only) has a title of the form `CONTNM-XXXX: {Message}`.
- The commit author is the identity the user gave, saved in `.factory/git-identity.md`; never a hard-coded one.
- Never print, log or store a git token (or the body of a switch function such as `GIT_CONT`).
- Never fabricate an agent's result; if one is still running, say so.
- Never tell the user something passed unless an agent's report shows it passed against the changed code.
- If an agent fails or returns nothing usable, re-launch it once with a clearer prompt, then ask the user.
