# Architecture

Workspace root holds independent git repos side by side (no root repo); `.claude/` is its own repo. Repo list, roles
and required flags: `../factory/repos.txt`. Stack table and house rules: `../factory/CONVENTIONS.md`.

## Repos

| Repo | Role |
|------|------|
| `continuum-platform-core` | Kotlin 2.2 / Spring Boot 4 / Temporal / Kafka / Gradle (JDK 21). All backend services. |
| `continuum-workbench` | Theia IDE + React 18 + React Flow + JSONForms (Yarn 1.22, Node 24 via nvm). |
| `continuum-feature-base` (+ `-ai`, `-cheminformatics`, `-knime`, `-template`) | Worker images with `@ContinuumNode` node models. Base nodes live in `features/continuum-feature-analytics`. |
| `continuum-system-tests` | k6 API suites + headless-browser UI suites; `docker/docker-compose.yml` is the local full stack (postgres, temporal, mosquitto, nginx, services). |
| `continuum-docs` | Docusaurus. `docs/` = unreleased "next"; `versioned_docs/` = released. Output storage/read endpoint: `docs/architecture/data-format.md`; node id rule + NUL/charset 400s: `docs/architecture/api-request-rules.md`. |
| `continuum-charts`, `continuum-local-setup` | Helm / compose deploy. |
| `continuum-knowledge-graph`, `graphify-out` | Older auto-generated graph (graphify). Not curated; this folder supersedes it for orientation. |

## continuum-platform-core modules

| Module | Purpose |
|--------|---------|
| `continuum-commons` | Shared models: `ContinuumWorkflowModel`, `WorkflowUpdate`/`WorkflowUpdateEvent`, `FlowVariables` constants, loop validation (`validation/loop/LoopBudget`). |
| `continuum-orchestration-service` | Temporal workflow `ContinuumWorkflow`: DAG execution (`WorkflowDagExecutor`), loops (`workflow/loop/*`), progress + updates (`WorkflowStatusReporter`). |
| `continuum-loop-condition` | CEL condition evaluation for loops (`vars["name"]`). |
| `continuum-worker-springboot-starter` | SDK workers use: `@ContinuumNode`, node model base classes, default flow variables, progress signals. |
| `continuum-message-bridge` | Consumes workflow updates → MQTT to the UI and `workflow_runs.data` in Postgres (`WorkflowExecutionSnapshotToDbSyncHandler`). |
| `continuum-api-server` | REST API (OpenAPI committed at `docs/api/continuum-api-server.openapi.yaml`), node registry, runs, outputs. |
| `continuum-credentials-server`, `continuum-cluster-manager` | Credentials store/UI; worker cluster management. |
| `continuum-gradle-plugin`, `continuum-avro-schemas`, `continuum-knime-base` | Build tooling, Avro, KNIME translation. |

## Runtime data flow

```
workbench ──REST──> api-server ──start──> Temporal ──> orchestration-service (ContinuumWorkflow)
                                                          │ dispatch node activities (task queues)
                                                          ▼
                                            worker (feature-*) runs NodeModel.execute
                                                          │ progress signals / outputs (Parquet in object store)
orchestration WorkflowStatusReporter.publishUpdate ──Kafka──> message-bridge ──MQTT──> workbench (live viewer)
                                                                         └──> Postgres workflow_runs.data (history list)
```

- Update payload `WorkflowUpdate`: executionUUID, progressPercentage, status, nodeToOutputsMap, timestamps, workflow
  snapshot, ownedBy, workflowType/uri, scheduleId, **historyEventCount, historyEventLimit** (nullable; limit is
  Temporal's 51,200). No run id since CONTNM-182; the class is `@JsonIgnoreProperties(ignoreUnknown = true)` so older
  orchestrators' events with removed fields still deserialize.
- The stored `workflow_runs.data` (API `WorkflowRunData`) holds only `workflowSnapshot` + `nodeToOutputMap` — live-only
  fields like history counts are NOT in it.
- Frontend ↔ backend contract: workbench uses generated typescript-axios clients in
  `continuum-workbench/workflow-editor-extension/src/generated/` from the committed OpenAPI spec. Live updates use the
  websocket/MQTT types in `continuum-workbench/continuum-core/src/types` (`IJobUpdate`, `IExecution`).
- Docker image tags: compose pulls published `0.0.x` images; a local `jibDockerBuild` retags the same name.

## Node output storage and ids (verified 2026-12-01, platform 0.0.23 main)

- Ids: **workflow id** = Temporal workflow id of one execution (fresh UUID per ad-hoc start in `WorkflowService`;
  schedule action uses the schedule id, Temporal then derives each scheduled run's id from it as
  `<scheduleId>-<RFC 3339 UTC time, seconds>`, e.g. `8cb9f94b-84f3-44b3-8e38-3e477d5578c4-2026-12-01T16:03:43Z` —
  it contains `:`; verified live 2026-12-01 by `suites/api/schedules.js` on the CONTNM-182 stack, and its outputs
  are stored under that id and read back with 200). It is `workflow_runs.workflow_id` (PK), the Kafka key, `executionUUID`, and the id of
  `/workflow-runs/{id}`, cancel and terminate. **Run id** = Temporal attempt id, new on reset/continue-as-new. No
  continue-as-new and no workflow retry exists in code, so the two are 1:1 unless an operator resets.
- Since CONTNM-182 (built 2026-12-01 on branch `CONTNM-182`, unreleased 0.0.23) everything is keyed by the **workflow id**:
  worker `activity.NodeRunStorageLayout` (pure; `forWorkflow(workflowId, nodeId, cacheStoragePath)`) gives the S3 key
  `<bucket-base-path>/<workflowId>/<nodeId>/output.<port>.parquet`, `PortData.data = "{remote}<workflowId>/<nodeId>/..."`,
  scratch `<cache-storage-path>/<workflowId>/<nodeId>` and inputs `.../input.<port>.parquet`. It refuses an empty id, `.`,
  `..`, `/`, `\` or an id escaping the cache root (non-retriable -> `$error`), and accepts `:` (scheduled ids). Since
  CONTNM-182 fix round 1 it refuses the **node id** by the same rule too (in `forWorkflow`, and again in
  `nodeCacheFolder`/`inputFile`/`outputFileKey`), and `inputFile` refuses a port id with `/` or `\`; before that (and in
  0.0.22) a node key like `../../x` wrote outside the cache folder. Since fix round 2 every id with a control character (NUL, tab, line break) is
  refused too, and `InvalidPathException` from `Path.resolve` inside the guard counts as unsafe (before, a NUL id threw a
  plain exception that Temporal retried up to 500 times). Since fix round 3 (user decision) node ids must match
  `commons/validation/NodeIdRule.kt` `^[A-Za-z0-9_]{1,64}$`: `WorkflowValidator` reports it via `NodeKeyFormatRule`
  (both modes; a `$` key gets only the reserved-prefix error), so start and schedule create are 400 problem+json
  before any row or Temporal call (a NUL key is no longer a 500), and `NodeRunStorageLayout` applies the same rule as
  the second layer. The read side `NodeOutputIdRules` stays wider (`.`/`-`) for pre-rule outputs. Workbench node keys
  are numeric strings (`WorkflowEditorWidget` `nextId: () => (++this.maxNodeId).toString()`); the workbench shows the
  400 `detail` (`common/StartWorkflowResult.ts`). Ids outside the rule found 2026-12-01: orchestration test resource
  `skipped-input-3node.cwf.json` (`skip-me`), system-test `lib/loopscenarios.js` (`src-x`, and `c-1` in `laterMemberWinsLoop`; both rewritten in system tests round 4), and the `data.js`
  unsafe-key checks; every shipped example `.cwf` in the feature/charts/local-setup repos passes.
  Since fix round 4 every api-server JSON `@RequestBody` is scanned before binding (`controller.NulCharacterRequestBodyAdvice`,
  `util.JsonNulCharacterScanner`, Jackson 3 streaming parser): a NUL in any string or key is 400 "Invalid request body" with
  `pointer` (JSON pointer), one `errors` entry and empty `warnings`; so a NUL node key is now answered by this check, not by
  the node id rule. jsonb writers in this repo: api-server `workflow_runs.data` (start) and `workflow_schedules.workflow`
  (schedule create), both covered; the message bridge writes `workflow_runs.data` and `node_tree_entries.extensions` from
  Kafka events (not HTTP); the credentials server stores `credentials.data` and `credential_types.schema`/`ui_schema` in jsonb.
  Verified (fix round 5, Testcontainers PostgreSQL 16): before its own check, a NUL in a credential data key or a type
  schema/UI schema was a 500 ("unsupported Unicode escape sequence"), in the description a 500 ("invalid byte sequence
  for encoding UTF8: 0x00"), and a NUL in a credential value was a 201 (values are stored encrypted). The credentials
  server now has a copy of the advice and scanner (`credentials.controller.NulCharacterRequestBodyAdvice`,
  `credentials.util.JsonNulCharacterScanner`): 400 "Invalid request body" with `detail`, legacy `error` and `pointer`.
  Pitfall: H2 (the module's default test DB) accepts NUL, so only `NulCharacterRequestBodyPostgresTest` shows the DB effect.
  The two copies could move into `continuum-commons` later.
  Charset (fix round 6, verified with MockMvc and spring-web 7.0.7 sources): `AbstractJacksonHttpMessageConverter.readJavaType`
  reads raw bytes (Jackson auto-detects UTF-8/16/32) when the declared charset is UTF-8/16/32 (any byte order) or
  US-ASCII, and wraps any other charset (e.g. ISO-8859-1) in an `InputStreamReader`. A raw-byte scan therefore missed a
  NUL in a Latin-1 body with a non-ASCII byte. Both advices now go through `util.JsonBodyCharsets` and scan decoded text
  for non-Unicode charsets; strict decoding failure -> `UndecodableRequestBodyException` -> 400 "Invalid request body"
  without `pointer`. An unknown charset name never reaches the advice: `MediaType.parseMediaType` throws and Spring
  answers 415 "Could not parse Content-Type"; both exception handlers override `handleHttpMediaTypeNotSupported` and turn
  that case (detected from the raw header) into the same 400, but only when the media type before the first `;` is
  `application/json` or a `+json` type (`JsonBodyCharsets.namesUnsupportedCharset`); `text/plain;charset=klingon`
  keeps its 415 (fix round 7). The api-server also overrides `handleHttpMessageNotReadable`: a malformed body keeps
  Spring's 400 "Bad Request" / detail "Failed to read request" and gets one `errors` entry with that detail plus an
  empty `warnings`, so it matches the `WorkflowValidationProblem` its four body endpoints document (`required:
  [errors, warnings]`). Verified by MockMvc tests (round 7); the credentials server keeps its own shape. OpenAPI: `pointer` is declared on api-server
  `ProblemDetail` and `WorkflowValidationProblem`; validate and task-queues 400s reference `WorkflowValidationProblem`.
  Verified live (system tests round 5, images rebuilt from fix rounds 5+6, credentials-server image rebuilt too):
  api-server start/validate with `charset=ISO-8859-1`, a raw 0xE9 byte and an escaped NUL -> 400 with the pointer; a
  valid Latin-1 body -> 200 and the stored snapshot holds the decoded `é`; `charset=<unknown>` -> 400 "Invalid request
  body" ("names a charset this server does not support"), no pointer; windows-1252 byte 0x81 -> 400, no pointer;
  `text/plain` -> 415. Credentials server: NUL in a data key (pointer `/data/us\u0000er`), description, secret value,
  update description, type schema -> 400 with `detail`=`error` and `pointer`, nothing stored, no value echoed; the same
  for Latin-1 bodies; a valid Latin-1 credential round-trips decoded; unknown charset -> 400, `text/plain` -> 415.
  Verified live (system tests round 6, api-server + credentials-server images rebuilt from fix round 7): in both
  services `text/plain;charset=klingon` -> 415 "Could not parse Content-Type.", `application/json;charset=klingon` -> 400
  "Invalid request body"; api-server malformed JSON on start/validate -> 400 "Bad Request", `errors` =
  `[{"message":"Failed to read request"}]`, `warnings: []`, no body content echoed.
  Verified live (system tests round 2, `suites/api/data.js`): `POST /api/v1/workflow` with node key `../escape` returns
  200; the run is `FAILED`, its `nodeToOutputMap` holds only `../escape` (`$error` "Node id '../escape' cannot be used
  as a storage folder ..." plus `$variable`), downstream nodes never run, and nothing is written to MinIO or the worker cache.
  Verified live (round 3): a node key `a\u0001b` is accepted at start too and the run is `FAILED` about 6 s later with
  the control-character `$error`. A NUL (`a\u0000b`) never reaches the worker: `POST /api/v1/workflow` is **500**,
  because Postgres `jsonb` rejects `\u0000` (SQLState 22P05) on the `workflow_runs` insert in `WorkflowService.startWorkflow`,
  which runs before `WorkflowClient.start`, so no row and no Temporal workflow remain (known gap in `data.js`, want 400).
  Verified live (system tests round 4, images rebuilt from fix round 4): `../escape` and `a\u0001b` node keys are now 400
  "Invalid workflow" at start (errors[].node = raw key, message names the pattern) and at schedule create; validate gives
  200 `valid:false`. A NUL in a node key, node property value, workflow id or edge id is 400 "Invalid request body" with
  `pointer` `/nodes/2/id`, `/nodes/0/data/properties/column`, `/id`, `/edges/0/id` (schedule: `/continuumWorkflowModel/...`),
  and the response never contains a NUL. No run row is stored (`workflow-runs?filter=workflowUri==...` is empty).
  `KnimeNodeModel.resolveWorkflowDir(workflowId, nodeId)` keys by workflow id. Before CONTNM-182 (and in released 0.0.22)
  all of these used the Temporal run id.
- Downstream nodes download inputs from the `{remote}` string in `PortData`, not from a recomputed path.
- api-server: `GET /api/v1/data/{workflowId}/nodes/{nodeId}/outputs/{outputId}` (`getNodeOutputPage`), ownership via
  `existsByWorkflowIdAndOwnedBy` first. Id rules in `repository.NodeOutputIdRules`: workflow id `^[A-Za-z0-9._:-]{1,255}$`,
  node/output `^[A-Za-z0-9._-]{1,255}$`, never `.`/`..`. `WorkflowRun` has no `runId`. `schema.sql` drops the `run_id`
  column and `ix_workflow_runs_run_id` with `IF EXISTS`; the bridge `schema.sql` no longer adds it.
- Status guard (commons `model.WorkflowRunStatuses`, `TERMINAL_SQL_LIST` const interpolated into `@Query`): "first final
  status wins". Bridge upsert: `WHERE status NOT IN (terminal) OR EXCLUDED.status = workflow_runs.status`; api-server
  `markTerminated` changes only PENDING/STARTED/RUNNING rows. An operator Temporal reset of a finished run is not reflected.
  Cancel then terminate leaves the record `CANCELLED` (`notifyCancelling` publishes `CANCELLED` at once) while Temporal
  shows terminated (user-accepted). Both writers guard inside one SQL statement, so under PostgreSQL READ COMMITTED the
  `WHERE` is re-checked on the locked row and there is no lost update between them.
- Workbench: `DataService.getNodeData` must take the execution's workflow id (FE-3 of CONTNM-182; `common/NodeOutputAddress.ts`).
  System tests (CONTNM-182): `lib/util.js parseStoredPath` returns `{nodeId, outputId}`, `storedUnder(ref, workflowId)` /
  `storedReferencesOf(record)` check the first segment, `lib/workflows.js outputPath(workflowId, o, page, size)`.
  Live: a hostile workflow id is 404 (ownership runs before the id rules), not 400; the 400s are unit-tested only.
- Pitfall: the only conflicting writer to `workflow_runs.status` besides the bridge is the api-server's `markTerminated`;
  per-run events are ordered (Kafka key = workflow id). `ContinuumNodeActivityHeartbeat` was deleted (CONTNM-182).
- Verified 2026-12-01: after `notifyCancelling`/`notifyTerminating` the orchestrator pins every later event to that
  terminal status (`WorkflowStatusReporter.pinTerminalStatus`, `effectiveStatus`), so a run's own events after a stop
  never carry a different status. The api-server runs `schema.sql` on every start (`spring.sql.init.mode: always`) and
  `ddl-auto: none`. `continuum-system-tests` uses `runId`/`RUN_ID`/`newRunId` for the *test-run* prefix
  (`systest-<runId>`), unrelated to Temporal's run id; since CONTNM-182 nothing there carries a Temporal run id.

## Conventions pointers

AGENTS.md (DOX) chains per repo; release notes `release_notes/RELEASE_NOTES_v<ver>.md` per change (core: `platformVersion`
in `gradle.properties`, currently 0.0.23; workbench: root `package.json` version, 0.0.16); Kotlin named arguments
mandatory; no git writes by agents.

## Node registry (verified for CONTNM-185)

- Writers (after CONTNM-185 wave 2): worker `FeatureRegistrationPublisher` (reads every `ContinuumNodeModel` once into
  `NodeRegistrationSnapshots`, sends all nodes at `ApplicationReadyEvent` and then every `registration.interval-seconds`
  through a commons `RegistrationHeartbeat` on thread `feature-registration`; one `workerId` per process; `ttlSeconds` in
  every message) and the orchestrator's `BuiltinNodeRegistrationPublisher` (Loop, task queue `$builtin`; 5 start-up
  retries, plus `BuiltinNodeRegistrationHeartbeat` every interval with the same worker id, first beat one interval after
  start) publish Avro
  `FeatureRegistrationRequest` to `continuum-core-event-FeatureRegistration`; `continuum-message-bridge`
  (`FeatureRegistrationHandler` → `RegistrationExpiryPolicy` → `NodeTreeSyncService`) upserts `node_tree_entries` (tree of CATEGORY / CONTINUUM_NODE rows,
  unique `(node_id, parent_id)`, so replicas share one row, last writer wins). The bridge owns the DDL (`schema.sql`,
  create-if-absent, so new columns need `ALTER TABLE ... IF NOT EXISTS`); the api-server only reads.
- Bridge expiry rule (verified by tests): `expires_at = min(Kafka record timestamp (KafkaHeaders.RECEIVED_TIMESTAMP), now) +
  clamp(ttl, min-ttl-seconds 30, max-ttl-seconds 3600)`; no ttl → NULL (row still stored, node not listed); expiry not after
  now → message skipped (backlog replay does not resurrect nodes); missing timestamp → now + WARN. Per-message handler logs
  are DEBUG. Properties: worker/orchestrator `continuum.core.{worker,orchestration}.registration.{interval-seconds 60,
  ttl-seconds 180, jitter-percent 10}` (invalid → bean creation fails, service does not start), bridge
  `continuum.core.bridge.registration.{min,max}-ttl-seconds`. Verified live (2026-12-01): the Kafka binder delivers
  `kafka_receivedTimestamp`; DB `expires_at` has ms precision and equals producer send time + TTL, no missing-timestamp WARN.
  Still NOT VERIFIED live: two replicas, clock skew/`LogAppendTime`, a bridge outage longer than the TTL.
- Pitfalls: `@Query` SQL strings cannot carry `--` comments (documented in KDoc above each query); the legacy system-test
  phase can pass on a `RegistryTtlProbeNode` row left by an earlier run (it persists, hidden).
- Test recipe: a `ApplicationContextRunner` with `withUserConfiguration(<properties class>)` proves `@Value` defaults,
  overrides, env-var names (add a `SystemEnvironmentPropertySource` in `withInitializer`) and fail-fast; the starter's
  `FeatureRegistrationPublisher` default `Clock` constructor parameter is honoured by Spring (wiring test passes).
  The commons `VirtualTimeScheduler` is a commons *test* class: the starter and orchestrator tests carry their own copies.
- `last_seen_at` is set to the bridge's processing time and read by nothing. No row is ever
  deleted except on a category change.
- Readers: `NodeExplorerController` children/search, `findByNodeId` (Caffeine 30 s; metadata, docs, validation, MCP),
  `findByNodeIdIn` (task-queue resolution; orchestrator `InitializeActivity` retries up to 500 times on a missing node).
  `WorkflowService.startWorkflow`/`createSchedule` return 400 for an unregistered node.
- Pitfall: any time-based expiry must use the Kafka record time, not bridge processing time, or a replayed backlog revives
  dead workers; and a bridge outage longer than the TTL empties the palette until the next heartbeat.
- Verified while planning CONTNM-185 (pitfalls): `insertCategoryIfAbsent` (`INSERT … ON CONFLICT DO NOTHING RETURNING id`) burns a BIGSERIAL
  value even when the category exists, so per-heartbeat registration should look the category up first. The feature repos
  (base, ai, cheminformatics, knime) pin `continuumPlatformVersion` to the platform version being prepared (0.0.23); the template
  repo pins an older one (0.0.21). `continuum-system-tests/docker/docker-compose.yml` pins published feature images
  (`continuum-feature-base:0.0.10`, `…cheminformatics:0.0.7`), so palette behaviour changes in the starter need locally
  rebuilt worker images to test. The api-server has its own `schema.sql` (init mode always) and may add idempotent
  `ALTER TABLE IF EXISTS node_tree_entries …` for columns the bridge owns.
- Implemented so far (CONTNM-185 wave 1; the rest is in the plan): Avro `FeatureRegistrationRequest.ttlSeconds` (optional,
  default null); `expires_at TIMESTAMPTZ NULL` on `node_tree_entries` (bridge `schema.sql` CREATE + `ALTER … IF NOT EXISTS`,
  api-server `schema.sql` the same `ALTER`); `NodeTreeEntryRepository.upsertNodeEntry` / `NodeTreeSyncService.sync` take
  `expiresAt` (written on every placement, also NULL; since wave 2 the bridge handler passes the policy result);
  `NodeTreeSyncService` looks a category up before inserting. api-server `NodeTreeVisibility` holds the SQL rule: a node is
  listed iff `type='CONTINUUM_NODE' AND expires_at IS NOT NULL AND expires_at > now()`, a category iff a listed node exists
  below it (correlated `WITH RECURSIVE` inside `EXISTS`, outer alias must be `n`); `findRootChildren`,
  `findChildrenByParentId`, `searchNodes` use it, `findByNodeId`/`findByNodeIdIn` do not. commons `registration` package has
  `RegistrationTiming` (defaults 60/180/10, validation), `RegistrationHeartbeat`, `DelayedTaskScheduler`.
- Test recipe (verified): Postgres tests build a plain Spring Data JDBC context over a Testcontainers container
  (`NodeTreePostgresFixture` in the bridge and in the api-server tests) so the real `@Query` strings run. The fixture must
  NOT be a `@Configuration` in the api-server test tree: full-context `@SpringBootTest`s scan it and fail with a bean
  override error. The api-server needs `JdbcConfig`'s `PGobject`→String converter to read the `JSON` manifest column
  (the fixture reuses it). `INSERT … ON CONFLICT DO UPDATE` still draws a sequence id per call, so node rows burn ids on
  every heartbeat (harmless for BIGSERIAL); categories no longer do. Testcontainers 1.21.3 is now in the api-server too.
- System tests (CONTNM-185 wave 3, written and unit-tested; the live run is NOT VERIFIED here): `continuum-system-tests`
  `suites/api/node-registry-ttl.js` runs ONE `PHASE` per k6 call (`renewal`, `hidden`, `returned`, `legacy`, `legacy-ttl`)
  because the worker is stopped/started from outside; `scripts/registry-ttl.sh` (`make registry-ttl`, not in `make api`)
  recreates bridge + orchestrator + feature-base with `docker/docker-compose.registry-ttl.yml` (interval 5 s, TTL 15 s,
  bridge min TTL 5 s because the bridge raises a shorter TTL to its minimum, default 30), runs the phases, and an exit trap
  restores the stack. The legacy phases publish a synthetic node (`org.projectcontinuum.systest.RegistryTtlProbeNode`) with
  `kafka-avro-console-producer` in the `schema-registry` container using the previous schema (no `ttlSeconds`) and then the
  current one (messages built by `lib/registryprobe.js`/`scripts/registry-probe.mjs`; `--broker-list kafka1:19092`, topic
  `continuum-core-event-FeatureRegistration`, schema registered under the default `<topic>-value` subject: NOT VERIFIED).
  The renewal phase's baseline (task queues, documentation digests, categories) reaches later phases through
  `REGISTRY_STATE_FILE`: written by `handleSummary` from `data.setup_data`, read with `open()` at load. Verified by running k6
  v2.4.0 against a mock palette server: `handleSummary` gets `setup_data` and `root_group.checks` (an array); process env
  vars reach `__ENV` without `-e`; a custom `handleSummary` drops k6's own summary (the suite prints its checks itself).
  Pitfall: the pinned published feature images predate the TTL, so on the new platform their nodes are never listed and every
  suite that needs them in the palette (`node-explorer`, `loops`, `workflow`) needs locally built images.
- Pitfalls found in review (CONTNM-185): every heartbeat rewrites `node_manifest`, `documentation_markdown` and `extensions` of the node row
  (`NodeTreeEntryRepository.upsertNodeEntry` `DO UPDATE SET`), so write volume scales with nodes × replicas × documentation size
  (harmless at 58 nodes; follow-up idea: update only `expires_at`/`last_seen_at` when the payload is unchanged). The worker heartbeat
  sends nodes sequentially on the single `feature-registration` thread and the next wait starts after the round returns, so a slow
  `StreamBridge.send` stretches a round (magnitude UNCONFIRMED). The bridge handler decides the expiry before parsing the manifest.
- Docs: `continuum-platform-core/docs/feature-registration-system.md` was rewritten for this feature (it still described
  `registered_nodes`); the release notes carry an Upgrade warning (workers on an older starter vanish from palette/search/MCP,
  order bridge → api-server → workers, mixed-replica flicker, NTP, outage behaviour). `continuum-docs` pages are the
  technical writer's later task (list in `.factory/CONTNM-185/02-plan.md`).

- Atomic node-file downloads (CONTNM-182, verified 2026-12-02): the worker (`ContinuumNodeActivity.downloadFromS3`) and the api-server (`NodeOutputRepository.getCachedOutputFile`) download to `<final>.<uuid>.tmp` beside the final file and `Files.move(..., ATOMIC_MOVE, REPLACE_EXISTING)` it into place; a `finally` deletes only that temp file. Reason: the worker skips the download when `input.<port>.parquet` exists (retry reuse), and the api-server serves an existing cache file, so a direct-to-final download left truncated files for retries and half-written files for concurrent readers, and the old api-server error cleanup deleted the shared cache file. Rule: never download straight to a path another reader or retry trusts by existence.
