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
| `continuum-docs` | Docusaurus. `docs/` = unreleased "next"; `versioned_docs/` = released. |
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
  snapshot, ownedBy, workflowType/uri, scheduleId, runId, **historyEventCount, historyEventLimit** (nullable; limit is
  Temporal's 51,200).
- The stored `workflow_runs.data` (API `WorkflowRunData`) holds only `workflowSnapshot` + `nodeToOutputMap` — live-only
  fields like history counts are NOT in it.
- Frontend ↔ backend contract: workbench uses generated typescript-axios clients in
  `continuum-workbench/workflow-editor-extension/src/generated/` from the committed OpenAPI spec. Live updates use the
  websocket/MQTT types in `continuum-workbench/continuum-core/src/types` (`IJobUpdate`, `IExecution`).
- Docker image tags: compose pulls published `0.0.x` images; a local `jibDockerBuild` retags the same name.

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
