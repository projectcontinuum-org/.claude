# Workflows, loops and flow variables

## Execution

- `ContinuumWorkflow` (Temporal) runs a DAG. `WorkflowDagExecutor` picks ready nodes (`NodeReadiness`), builds node
  inputs (`getNodeInputs`), dispatches activities, and merges flow variables (`FlowVariableMerger`).
- Two workflow types share one run lifecycle: `ContinuumWorkflow` (`start`) and `PartialWorkflow` (`runPartial`, runs
  only a target node plus the ancestors it needs, reusing given outputs) are thin `@WorkflowImpl`s delegating to
  `ContinuumWorkflowRun`. A subclass cannot be used: Temporal registers a class under every `@WorkflowInterface` it
  implements, so a `ContinuumWorkflow` subclass fails with "IContinuumWorkflow workflow type is already registered".
  Query/signals live once in `IWorkflowRunControl` (commons), extended by both interfaces.
- Partial run (orchestration `workflow/partial`; the pure rules `PartialRunRequestValidator`/`PartialRunPlanner`/`PartialRunGraph`/`PartialRunPlan` and `LoopTopology` live in `continuum-commons` `workflow.partial`/`workflow.loop`, shared by the api-server and the worker): `PartialRunPreparer` = validate -> plan (`PartialRunPlanner`, loops collapsed by
  `PartialRunGraph`) -> mark (`PartialRunMarker`) before any stub/status/search attribute. Statuses: reused required
  node `SUCCESS`, everything else `NOT_REQUESTED` (settled: counted done, never scheduled; `LoopRunner` never starts a
  `NOT_REQUESTED` loop). Rejection = non-retryable `ApplicationFailure` `INVALID_PARTIAL_REQUEST` (thrown outside
  `execute`'s try; `PartialWorkflow` upserts `Continuum:ExecutionStatus` FAILED before rethrowing, otherwise it would stay
  `UNKNOWN` from `WorkflowService.kt:70`). This rejection occurs before `execute` and publishes no status event (asserted by `PartialWorkflowTest`); the REST endpoint rejects the request before starting Temporal. Validator also requires the given outputs to be upstream-closed (every
  ancestor of a node with output has output; loop = one unit, "has output" = node or any member cached; missing loop
  ancestor named by loop id), so backtracking = all ancestors, cached reused, uncached run. The `ContinuumWorkflowRun`
  extraction needed no `Workflow.getVersion`: command order is unchanged and the replay tests are green. Verified against recorded histories (one-off check, 2026-12-07): all 64 `IContinuumWorkflow` histories recorded by the build before this change (cancelled, completed, failed, terminated; ordinary runs, loops, cancel and terminate signals) and all 376 recorded by this build (partial runs included) replay on the new classes without a non-determinism error (see `dev-environment.md` for the recipe and the replayer's TERMINATED limitation). The worker trusts the given outputs; the api-server endpoint checks them (below). No UI trigger yet.
- `POST /api/v1/workflow/partial` (`PartialWorkflowController`, `startPartialWorkflow` -> `WorkflowService.startPartialWorkflow`):
  stages (1) `requireValidWorkflow`, (2) `PartialRunRequestChecker` (maps the shared commons validator's violations; never
  copy the rules), (3) `CachedOutputLocationChecker` = tenant check: each table output must be
  `{remote}<wf>/<node>/<folder>/output.<port>.parquet` of its own node/port under a run owned by `x-continuum-user-id`
  (`existsByWorkflowIdAndOwnedBy`); foreign and nonexistent run give the identical 400 message. Row save/Temporal start/
  owner context/orphan cleanup = `WorkflowRunStarter`, shared with `startWorkflow`. A rejected request writes no row.
  Checkers are built inside `WorkflowService` so `@Import(WorkflowService::class)` slice tests need no extra beans. Tests use `fixtures.PartialWorkflowEnv`.
- Partial run, behaviour verified live (system suite `workflow-partial.js`, 379 checks): stage order is workflow validation, partial rules (errors without `node`), cached locations (errors with `node`); the first stage with a problem answers, HTTP 400, before any run row or Temporal start. A cached entry is `{data, status, tableSpec[], contentType}` (`application/parquet` for a table port, `application/json` for `$variable`); an entry without those fields is "Failed to read request". A foreign, a missing and a partial run's outputs location give the same "does not point to an output of one of your runs." with `node`. Loops: a loop before the target with a member cached is valid and runs again with its cache replaced; a target inside the loop, or the loop node itself, runs the whole loop; an output in the loop body or after the loop next to an earlier target is rejected; the loop node is named by its id as a missing ancestor; the record has no output entry for the loop node. A node's `$variable` output holds only its own variables: a loop condition with `check: before` observes the cached seed's variable, and without that entry the loop fails ("flow variable ... is not set") and the run is `FAILED`. Cancel and terminate work as for any run (204, record `CANCELLED`/`TERMINATED` within about 0.25 s, another tenant gets 404; a cancelled run's node status reaches the record a moment after the run's status, and a loop stays `BUSY` as last reported). While a partial run is `RUNNING` its record already holds `NOT_REQUESTED`. `workflowType` in the run record is `PartialWorkflow` (other runs `IContinuumWorkflow`).
- Partial run, reading outputs: the run record keeps the producer's reference for reused nodes and unrelated nodes with preserved cached outputs. `NodeOutputService` permits that cross-run reference only when the requested run is a `PartialWorkflow`; it owner-scopes both the partial run and the producer run to the caller. With the same owner, reads through either the partial-run id or producer id work; a missing or foreign producer is `404 Node output not found`, and ordinary runs do not follow cross-run references. The partial run's own executed outputs use its id; an unrequested node without a cached output has no output to read. The live k6 suite checks same-owner reads for reused and unrelated cached outputs, and the API service tests cover missing/foreign producer behavior.
- Partial run, strict cache validation: each required ancestor unit and each required source port along dependency edges to the target needs a reusable result. A node entry with no output ports, a failed/error-only entry, or a missing required port cannot satisfy that requirement; the shared commons validator rejects it before any dispatch. Empty or omitted `nodeToOutputsMap` is valid only when there are no required ancestor units (for example, a root target); required ancestor loops rerun as a whole after their external source outputs are validated. Cached outputs elsewhere must still be upstream-closed.
- Rolling back (verified live 2026-12-07 on the `*-before-contnm-193` images, same database): the old api-server answers 500 on `GET /api/v1/workflow-runs/{id}` for a stored partial run that holds `NOT_REQUESTED` (Jackson: unknown enum value for `NodeStatus`), while the list endpoint (it does not decode the node data) and every run without that value read normally (HTTP 200); it has no `/api/v1/workflow/partial` (404). The old orchestration worker fails the workflow task of a `PartialWorkflow` start with `Unknown workflow type "PartialWorkflow". Known types are [IContinuumWorkflow]`; Temporal retries it (4 attempts in 35 s) with no new history event, so the run never starts and stays open until it is terminated. The feature adds no database migration, and the previous build's ordinary-run suites (smoke, tenancy, workflow, runs, schedules, data, node-run-folders, loops, and the terminate-status, canvas-theia-theme and loops browser suites) all passed on the old images against the same database.
- Replay safety: workflow code must stay deterministic; `Workflow.getInfo()` reads are fine. `WorkflowStatusReporter`
  publishes only when not replaying.

## Loop node (`org.projectcontinuum.core.builtin.Loop`)

- Properties: condition (CEL), maxIterations, onLimit, onNonBooleanResult, check position (before / after).
- Code: `orchestration/workflow/loop/` — `LoopRunner` (iteration engine, `checkCondition`, `iterationOf`),
  `LoopRunState`, `LoopReset` (clears member state and nested runtime counts per iteration),
  `LoopRuntimeDataInitializer` (clears submitted runtime values before the first update), `LoopCarriedVariables`,
  `LoopHistoryGuard`, `WorkflowLoops` (topology lookups incl. `iterationOf(nodeId)` = innermost running loop's
  iteration), condition evaluators/timeboxed runner. Nested loops are supported; members inherit the innermost loop.
- Run-model contract: loop `NodeData` has optional nullable `iterationCount` and `maxIterations` integers. The count is
  the one-based current iteration or the most recently entered iteration after the loop ends (`0` if none began);
  the maximum is the effective limit only after loop settings validate. Nulls are omitted from JSON. These are
  backend-owned runtime values, distinct from the configured loop property, and travel in live workflow updates and
  persisted run snapshots. Orchestration clears request-supplied values before `STARTED`; the count advances only
  after the history guard admits an iteration, and a nested loop's values reset when its enclosing loop restarts it.
- Condition CEL gets the flow variables as `vars["name"]`; read-only `iteration` is `vars["iteration"]` (iteration that
  just ended; 0 before the first). Loop-validation helpers in `continuum-commons/.../validation/loop`.

## Flow variables

- Default SDK variables per node: `<prefix>.executionStatus|errorMessage|startTimestamp|endTimestamp|durationMs|
  inputCount|outputCount`. Platform-injected: `iteration` (read-only; never carried, never inherited, stripped by
  `LoopCarriedVariables.afterIteration` and `FlowVariableMerger.available`).
- Variables inherit downstream along edges; 64 KiB cap; a node's `$variable` output holds only its own variables.
- Kotlin Script node: `flow.get/set/all` (`ScriptFlowVariables.kt`). Reference page:
  `continuum-docs/docs/architecture/flow-variables.md`.
- Since the node id rule (`^[A-Za-z0-9_]{1,64}$`, CONTNM-182) the `DefaultFlowVariables.prefix` sanitising (`[^A-Za-z0-9_]`
  -> `_`) never changes a valid id, and node type names have no `_`, so two nodes can no longer share a default-variable
  name. Tests of same-name carry/clash behaviour need nodes that set a chosen name: `continuum-system-tests` uses two
  Kotlin Script nodes (`flow.set("sharedName", ...)`). Verified live 2026-12-01: a Kotlin Script node's `$variable` holds
  the set name next to its `kotlinScriptNode_<id>.*` defaults. Pitfall: the script runs once per row on a cold engine;
  1,000 rows (the fixture's default CreateTable) did not finish in 4 min, 3 rows took about 10 s.
  Verified 2026-12-01 (system tests round 4): starting the two Kotlin Script loop scenarios together with the other
  loops.js batch got the feature-base JVM OOM-killed by the Colima VM kernel (global OOM, 7.7 GiB VM, `docker inspect`
  `OOMKilled=false` because the container has no memory limit; seen only in `colima ssh -- sudo dmesg`). The restart
  policy brings the worker back, and Temporal retries the activity minutes later. The suite now runs them as a separate
  batch with a 300 s window.

## Temporal history limits

- Hard: 51,200 events / 50 MiB per run. Loop guard stops earlier: `LoopBudget.MAX_HISTORY_EVENTS = 40_000`, 40 MiB
  (`LoopHistoryGuard`, `RunHistory.TEMPORAL` reads `historyLength`/`historySize`).
- Cost model: 10 events per member node per iteration + 1 per condition check (`LoopBudget`, verified by
  `ContinuumWorkflowLoopHistoryBudgetTest`).
- Workflow updates expose `historyEventCount` / `historyEventLimit(51,200)`; viewer shows a gauge.

## Tests worth knowing

`ContinuumWorkflowLoopTest` (+ `LoopRunHarness`, `LoopFixtures`, fake node activity with `flowVariablesByInvocation`),
`CelIterationVariableTest` (loop-condition), `KotlinScriptNodeModelTest`, shared case lists
`loop-carry-cases.json` / `loop-condition-builder-cases.json` in the workbench `src/common`.
`continuum-system-tests/suites/api/loops.js` polls tenant-scoped `GET /api/v1/workflow-runs/{workflowId}` records and
checks structured active and stored loop counts, failed and zero-iteration outcomes, effective limits, nested re-entry,
and replacement of submitted runtime fields. Verified live on the rebuilt stack 2026-12-05 (281/281 checks after the
completion-message singularization). The Puppeteer `ONLY=run` viewer scenario passed 14/14 checks: live and terminal
counts, stored snapshots, and the stored viewer all use structured values; progress-message wording is asserted only
as human-readable message content, never as the count source.

## Factory conventions note
- The backend-developer agent follows a "comment generously" rule (KDoc on every function/property, `//` step labels, given/when/then in tests, no factory IDs). A comments-only round can be verified by a comment-stripped diff against a snapshot.

- Default activity retry policy: `setMaximumAttempts(500)` in `continuum-orchestration-service/.../workflow/WorkflowActivityInitializer.kt` (a node can override it), so a non-final exception in a worker activity is retried up to 500 times. Throw a non-retriable `NodeRuntimeException` for permanent input errors (verified CONTNM-182).
- Fixed (CONTNM-182, 2026-12-02): the worker used to skip the S3 download when `input.<port>.parquet` already existed, so a retry or loop iteration 2 on the same pod read iteration 1's input (confirmed by reading the code and by a failing-before/passing-after unit test). `ContinuumNodeActivity.run` now calls `resetNodeFolder` at the start of every attempt and `prepareNodeInputs` always downloads.
