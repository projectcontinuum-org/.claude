# Workflows, loops and flow variables

## Execution

- `ContinuumWorkflow` (Temporal) runs a DAG. `WorkflowDagExecutor` picks ready nodes (`NodeReadiness`), builds node
  inputs (`getNodeInputs`), dispatches activities, and merges flow variables (`FlowVariableMerger`).
- Replay safety: workflow code must stay deterministic; `Workflow.getInfo()` reads are fine. `WorkflowStatusReporter`
  publishes only when not replaying.

## Loop node (`org.projectcontinuum.core.builtin.Loop`)

- Properties: condition (CEL), maxIterations, onLimit, onNonBooleanResult, check position (before / after).
- Code: `orchestration/workflow/loop/` — `LoopRunner` (iteration engine, `checkCondition`, `iterationOf`),
  `LoopRunState`, `LoopReset` (clears member state per iteration), `LoopCarriedVariables`, `LoopHistoryGuard`,
  `WorkflowLoops` (topology lookups incl. `iterationOf(nodeId)` = innermost running loop's iteration), condition
  evaluators/timeboxed runner. Nested loops are supported; members inherit the innermost loop.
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

## Factory conventions note
- The backend-developer agent follows a "comment generously" rule (KDoc on every function/property, `//` step labels, given/when/then in tests, no factory IDs). A comments-only round can be verified by a comment-stripped diff against a snapshot.

- Default activity retry policy: `setMaximumAttempts(500)` in `continuum-orchestration-service/.../workflow/WorkflowActivityInitializer.kt` (a node can override it), so a non-final exception in a worker activity is retried up to 500 times. Throw a non-retriable `NodeRuntimeException` for permanent input errors (verified CONTNM-182).
- Fixed (CONTNM-182, 2026-12-02): the worker used to skip the S3 download when `input.<port>.parquet` already existed, so a retry or loop iteration 2 on the same pod read iteration 1's input (confirmed by reading the code and by a failing-before/passing-after unit test). `ContinuumNodeActivity.run` now calls `resetNodeFolder` at the start of every attempt and `prepareNodeInputs` always downloads.
