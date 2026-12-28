# Architecture

Workspace root holds independent git repos side by side (no root repo); `.claude/` is its own repo. Repo list, roles
and required flags: `../factory/repos.txt`. Stack table and house rules: `../factory/CONVENTIONS.md`.

## Repos

| Repo | Role |
|------|------|
| `continuum-platform-core` | Kotlin 2.4.21 / Spring Boot 4.2.0 / Cloud 2026.0.0 / Temporal 1.42.0 / Java 25 / Gradle 9.9.4 (CONTNM-203, platform 0.0.23, implemented on branch CONTNM-203; see dev-environment.md). All backend services. |
| `continuum-workbench` | Theia IDE + React 18 + React Flow + JSONForms (Yarn 1.22, Node 24 via nvm). |
| `continuum-feature-base` (+ `-ai`, `-cheminformatics`, `-knime`, `-template`) | Worker images with `@ContinuumNode` node models. Base nodes live in `features/continuum-feature-analytics`. |
| `continuum-system-tests` | k6 API suites + headless-browser UI suites; `docker/docker-compose.yml` is the local full stack (postgres, temporal, mosquitto, nginx, services). |
| `continuum-docs` | Docusaurus. `docs/` = unreleased "next"; `versioned_docs/` = released. Output storage/read endpoint: `docs/architecture/data-format.md`; node id rule + NUL/charset 400s: `docs/architecture/api-request-rules.md`. |
| `continuum-charts`, `continuum-local-setup` | Helm / compose deploy. |
| `continuum-knowledge-graph`, `graphify-out` | Older auto-generated graph (graphify). Not curated; this folder supersedes it for orientation. |

## Deploy facts (continuum-charts / local-setup; verified 2026-12-01, minikube-quickstart-chart requirements)

- Charts: `continuum-infra` 0.1.5 (own templates for Postgres/Kafka KRaft/Schema Registry/Redpanda Console/Mosquitto/MinIO + subcharts
  temporal 1.0.0, bitnami cassandra/elasticsearch behind `condition`) and `continuum-platform` 0.2.8 (appVersion 0.0.23;
  api-server, orchestration, message-bridge, credentials-server, cluster-manager). No `AGENTS.md`/`release_notes` in the repo;
  rules are in its `CONTRIBUTING.md`. `values-dev.yaml` is in `.helmignore` (not in packaged charts). The platform chart's
  small profile file is `values-minikube.yaml` (README wrongly says `values-dev.yaml`, has stale workbench 0.0.12 +
  `imagePullPolicy: Always`).
- Image tag in the platform chart = `image.tag | global.continuumPlatformVersion | appVersion`, and `values.yaml` sets
  `global.continuumPlatformVersion: "0.0.20"`, so a default install runs 0.0.20 images, not 0.0.23.
- The platform chart has NO workbench, ingress or gateway (all ClusterIP). Workbenches are made per user by the cluster-manager
  API; its `ingress.ftl` is an empty `spec: {}` that only overlays fill.
- The workbench page calls same-origin `/api-server`, `/credentials-manager` and WebSocket `/mqtt` when served at `/`
  (`ApiConfig.ts`); Theia does not proxy them. Reference gateway: `continuum-system-tests/docker/nginx/default.conf`
  (strip prefixes; mosquitto WS listener 1884; 1 h read timeout). A plain port-forward of one Service cannot work.
- Hard-coded names: infra `temporal-search-init/job.yaml` uses `continuum-infra-temporal-frontend:7233`; feature chart defaults
  to `continuum-platform-api-server` and secret `continuum-platform-minio-secret`; workbench `entrypoint.sh` MCP default
  `http://continuum-platform-api-server:8080/mcp`. Release names/`fullnameOverride` must keep these. The search-attribute Job
  is a `post-install,post-upgrade` hook (runs after resources are Ready when `--wait` is used); the Temporal subchart's
  namespace/schema Job is NOT a hook (`schema.useHelmHooks: false`).
- Published artifacts (Docker Hub / gh-pages, checked 2026-12-01): platform images 0.0.23 exist; workbench 0.0.16/0.0.15;
  `continuum-feature-base` newest 0.0.9 (contains starter 0.0.21, verified by `docker cp /app/libs`), cheminformatics 0.0.7;
  platform 0.0.23 rejects workers older than 0.0.23, so no published worker matches 0.0.23. Helm repo index has infra 0.1.0-0.1.5,
  platform 0.2.4-0.2.7; feature charts are NOT published as a Helm repo (index 404).
- Bitnami chart index is now `repo.broadcom.com/bitnami-files`, chart URLs `oci://registry-1.docker.io/bitnamicharts/...`
  (cassandra 12.3.11, elasticsearch 22.1.6 still present); `helm dependency build` of infra pulls them although disabled.
- compose (`continuum-local-setup`): api/orch/bridge 0.0.20, workbench 0.0.13, feature-base 0.0.8, cheminformatics 0.0.6;
  its README says 8 GB RAM / 5 GB disk. The api-server defaults `x-continuum-user-id` to `anonymous`.
- This workstation had no `minikube`/`helm`/`kubectl` (only Docker); the Docker driver's node has its own image store, so
  host images need `minikube image load` or a fresh pull. Download hosts (get.helm.sh, dl.k8s.io, storage.googleapis.com/minikube)
  were reachable.
- BUILT and verified in minikube (minikube-quickstart-chart; plan in `.factory/minikube-quickstart-chart/02-plan.md`): umbrella chart
  `charts/continuum-quickstart` 0.1.0 with `file://` dependencies on infra 0.1.5 + platform 0.2.8 (infra's own deps must be
  `helm dependency build`-ed first), `fullnameOverride`s (`continuum-infra`, `continuum-platform`, `continuum-infra-temporal`)
  so hard-coded names hold, own nginx gateway (`continuum-gateway`, port-forward to `localhost:3002`), static workbench + PVC,
  switchable base worker, pinned platform 0.0.21 / worker 0.0.9 / workbench 0.0.15. Open until a live minikube run:
  hook-vs-`--wait` for the search-attribute Job, memory limits, workbench 0.0.15 vs platform 0.0.21. Implemented by the
  backend developer (no deploy agent exists); tools go to `.factory/tools/bin`, homes redirected under `.factory/tools/`.
- BUILT (round 1, render-verified only, not yet run in a cluster): chart skeleton, `_names.tpl`/`_labels.tpl`, gateway, workbench
  (+samples init container), worker; `helm lint` + `helm template` pass. Verified facts: `source .factory/tools/env.sh` after
  downloading helm v3.16.0 / kubectl v1.37.3 / minikube v1.39.0; `helm repo add temporal …` and `bitnami …` must precede
  `helm dependency build charts/continuum-infra` (Bitnami OCI pulls resolve); `helm package` of the umbrella stores
  `file://` subcharts as directories (`charts/continuum-infra/charts/temporal/…`), not nested `.tgz`; nginx gateway needs
  `absolute_redirect off` (otherwise redirects point at container port 8080) and was syntax-checked with `docker run … nginx -t`.
- BUILT (round 2, render/shell-verified only): `templates/NOTES.txt` + `tests/test-gateway.yaml` (busybox `wget` against gateway routes);
  `scripts/test-quickstart-render.sh` (+ `scripts/lib/{test-harness,render-helpers}.sh`), `scripts/quickstart.sh` (+
  `scripts/lib/quickstart-preflight.sh`, stub test `scripts/test-quickstart-script.sh`), `scripts/verify-quickstart-package.sh`,
  both workflows wired. Verified pitfalls: helm 3.16.0 `install --dry-run[=client]` still needs a reachable cluster and
  `helm template` never prints NOTES — the render test renders NOTES through a throw-away chart copy that wraps the text in a
  ConfigMap; `shellcheck`/`yamllint` are installed with `pip install --target .factory/tools/pylib` (`pylib/bin/shellcheck`).
- LIVE (round 3, verified in minikube v1.39 / Kubernetes 1.37, Docker driver, profile `continuum-qs`; whole stack installs and runs):
  clean install with images cached takes ~2 min (cold: ~11 min on a fast line, ~5 GB download / 10 GB in the node's containerd
  store, 13 GB host disk); peak node memory 4.4-4.9 GiB (pods ~2.9 GiB working set; works under a 6 GiB container cap via
  `docker update --memory 6g --memory-swap 6g <node>`, which is what `minikube --memory` does); `minikube stop/start` recovers all
  pods in ~2.5 min. Verified fixes: (1) the infra chart's search-attribute Job is a post-install hook that is also the only thing
  creating Temporal's `default` namespace, and orchestration-service/worker crash-loop without it while `--wait` waits for them ->
  real deadlock; fix needs no infra change: `continuum-infra.temporal.server.config.namespaces.create: true` (the Temporal schema
  Job creates it). (2) The worker needs `CONTINUUM_CREDENTIALS_SERVER_BASE_URL` (default `http://localhost:8083`) and registers its
  nodes with the api-server once at start-up over Kafka+schema registry, so it must wait for the schema registry too (else the node
  palette stays empty until the worker is restarted). (3) The sample `RESTNode`/`SensorDataPipeline` workflows need a stored
  credential named `credential` and internet; `AnomalyDetector` runs out of the box. Gateway: `/mqtt` WebSocket 101 through nginx,
  Theia socket.io handshake 101 with `Host: $http_host`, `/credentials-manager` -> `/credentials-manager/ui/` 301. Workbench 0.0.15 +
  platform 0.0.21 + worker 0.0.9 work together (no fallback needed); Theia shows a one-off "trust the authors" dialog. All 8 PVCs
  carry `app.kubernetes.io/instance=<release>`, so `kubectl delete pvc -l ...` works; `helm uninstall` leaves hook/test pods until
  the namespace is deleted. Host-specific pitfalls on Ubuntu 26.04 / kernel 7.0: the host AppArmor profile
  `/etc/apparmor.d/mosquitto` attaches by exe path to `/usr/sbin/mosquitto` in the nested container (fopen EACCES, `libressl.cnf
  Permission denied`; fix = unload the profile with sudo, or run the binary from another path), and
  `confluentinc/cp-schema-registry:7.2.2` (JDK 11) dies with "Exception thrown by the agent : NullPointerException" (workaround
  `JAVA_TOOL_OPTIONS=-XX:-UseContainerSupport`; it then got OOMKilled once against its 512 Mi limit). Helm 3.16's 3-way merge keeps
  live `kubectl patch`es across `helm upgrade`.
- FIX ROUND 1 (verified live, profile `continuum-qs`): the gateway nginx now runs from a template (`/etc/nginx/templates/default.conf.template`,
  env `NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1` makes the nginx-unprivileged entrypoint put the cluster DNS into `${NGINX_LOCAL_RESOLVERS}`),
  uses `resolver` + `set $upstream "<svc>.<ns>.svc.cluster.local:<port>"` + `proxy_pass http://$upstream` (nginx's resolver ignores
  search domains; a variable proxy_pass needs an explicit `rewrite ^/prefix/(.*)$ /$1 break;`), so it starts and returns 502 while a
  backend name is unresolved (proved with a bogus upstream). A `map $http_host` guard answers 421 for any Host except localhost /
  127.0.0.1 / [::1] / exactly `continuum-gateway`, `.<ns>`, `.<ns>.svc`, `.<ns>.svc.<clusterDomain>` (never `continuum-gateway.<anything>`: that was a DNS-rebinding bypass, fixed and tested by matching the rendered regex with `grep -Ei`) (+ `gateway.extraAllowedHosts`); `/healthz` is unguarded because kubelet probes by pod IP.
  cp-schema-registry's image default heap is `-Xmx512M` (`SCHEMA_REGISTRY_HEAP_OPTS`), so the 256 Mi override was OOMKilled; quick start
  now keeps 512 Mi; the workaround for the JDK-11 agent NPE on kernel 7.x is `JAVA_TOOL_OPTIONS=-XX:-UseContainerSupport
  SCHEMA_REGISTRY_HEAP_OPTS=-Xmx256M` (working set 255 Mi, no OOM). `helm` stopped with SIGTERM during `--wait` leaves the release
  `failed` (a re-run of `helm upgrade --install` proceeds); `helm uninstall` deletes plain-template PVCs (workbench home!) but not
  StatefulSet PVCs (proven by a real uninstall in the destructive pass: 5 PVCs deleted, 3 DB PVCs stay). `quickstart.sh` runs helm in the background and
  `lib/quickstart-watch.sh` stops it with a hint when mosquitto/schema-registry has >= 5 restarts and is not ready on 3 looks;
  `/sys/kernel/security/apparmor/profiles` is root-only, so the preflight can only warn when `/etc/apparmor.d/mosquitto` exists.
  `kubectl cp <workbench pod>:/home/continuum/workspace ./backup -c workbench` works (the image has tar).
- LIVE-2 round 2 (destructive pass, verified 2026-12-01 on a fresh profile): clean `PROFILE=continuum-qs scripts/quickstart.sh`
  with no terminal stopped itself after ~5 min on mosquitto (AppArmor hint, exit 1, release `failed`); after non-sudo patches
  (mosquitto emptyDir-binary JSON patch + schema-registry `set env`) a re-run finished in 1 min (exit 0). The workarounds survive
  `helm upgrade` and `minikube stop/start`, not `helm uninstall`. Resource names are fixed `continuum-*` whatever the release name
  (so `RELEASE=demo NAMESPACE=demo-ns` works, two releases in one namespace would not). `helm uninstall` deletes 5 PVCs (workbench,
  worker cache, api-server cache, mosquitto data/log) and leaves the 3 StatefulSet PVCs (kafka/minio/postgres) plus the finished
  `search-init` Job and `test-cluster-health` pod; `kubectl delete pvc -l app.kubernetes.io/instance=<rel>` removes the rest. After a
  `minikube stop/start` minikube's storage-provisioner has a new identity and **ignores deletion of PVs created before the restart**
  (PVs stay `Released`, hostpath dirs stay on the node until `minikube delete`); PVs created after the restart are deleted normally.
  Node memory (`docker stats`, 6 GiB cap): peak 4.17 GiB during install, 4.60 GiB while running workflows in the UI. kubectl (even with
  `KUBECONFIG` set) writes `~/.kube/cache` — set `KUBECACHEDIR` in the factory tools env to avoid a system-wide residue.
  Browser/`helm test`/k6 smoke, node-explorer, workflow all pass on the fresh install; old run output (MinIO) still opens after stop/start.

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
| `continuum-gradle-plugin`, `continuum-avro-schemas` | Build tooling and Avro. The plugin sets `protobuf-java.version` 4.36.2 before importing the Boot BOM (single platform line; `ContinuumProtobufPinTest` ties it to the catalog and the Boot BOM, root task `verifyProtobufVersions` checks the platform modules). |

### Kotlin Gradle project boundaries (verified 2026-12-11)

The root `settings.gradle.kts` files include these Kotlin compilation projects:

| Repository | Kotlin projects in its root build |
|------------|----------------------------------|
| `continuum-platform-core` | `continuum-commons`, `continuum-message-bridge`, `continuum-worker-springboot-starter`, `continuum-api-server`, `continuum-orchestration-service`, `continuum-loop-condition`, `continuum-gradle-plugin` (Kotlin DSL), `continuum-cluster-manager`, `continuum-credentials-server` |
| `continuum-feature-base` | `features/continuum-feature-analytics`, `worker` |
| `continuum-feature-ai` | `features/continuum-feature-unsloth`, `features/continuum-feature-claude`, `worker` |
| `continuum-feature-cheminformatics` | `features/continuum-feature-rdkit`, `worker` |
| `continuum-feature-knime` | `features/continuum-feature-knime-executor`, `worker`, `scheduler` |
| `continuum-feature-template` | `features/continuum-feature-hello`, `worker` |

`continuum-platform-core/continuum-avro-schemas` is included but Java-only. The `continuum-platform-core/continuum-knime-base`
directory has a Kotlin build script and Kotlin source, but is **not included** by the root settings and is not part of the
standard core build. The template's `features/continuum-feature-hello-java` is Java-only. KNIME's
`base-image/knime-target-installer` is a separate, self-contained Kotlin Gradle build (its own settings file), invoked
from the base-image Dockerfile rather than included in the repository's root build.

Boot 4.2 / Spring Framework 7.1 behaviours in the services (CONTNM-203, verified): `X-Forwarded-Prefix` is honoured only with `server.request.header.forwarded.strategy: framework` + `use-prefix: true` (api-server and credentials-server `application.yml`; `server.forward-headers-strategy` is deprecated, not removed); `ProblemDetail.instance` is no longer filled automatically, so api-server, cluster-manager and credentials-server each have an identical `config.ProblemDetailInstanceConfig` (an `ErrorResponse.Interceptor` registered with `WebMvcConfigurer.addErrorResponseInterceptors`, applied in the message-converter processors and `ExceptionHandlerExceptionResolver`; commons has no spring-webmvc, hence the copies). `ContinuumNodeActivity` and `KnimeNodeModel.run` fail non-retriably when Temporal 1.42 reports no workflow id (`ActivityInfo.workflowId` is `String?`); `?: ""` remains only for diagnostic labels.

### Jackson 2 / 3 split (verified 2026-12-24; explicit mapper factory 2026-12-25)

Temporal 1.42.0's `JacksonJsonPayloadConverter` uses Jackson 2 (`com.fasterxml.jackson`); Spring REST/Kafka use Jackson 3 (`tools.jackson`, from `spring-boot-starter-json`). Both are on the classpath of `continuum-orchestration-service` and `continuum-worker-springboot-starter` (`build.gradle.kts` declares both `tools.jackson.module:jackson-module-kotlin` and `com.fasterxml.jackson.module:jackson-module-kotlin`).

- Each module owns a `TemporalPayloadMapperFactory` (object in its `config/` package) that builds the Temporal payload `ObjectMapper` explicitly, replacing the `JacksonJsonPayloadConverter.newDefaultObjectMapper()` + `KotlinModule.Builder().build()` static-factory call. The factory sets the same features as Temporal's `newDefaultObjectMapper()` (`WRITE_DATES_AS_TIMESTAMPS=false`, `ADJUST_DATES_TO_CONTEXT_TIME_ZONE=false`, `JavaTimeModule`, `Jdk8Module`, `KotlinModule`, field visibility `ANY`), each documented, so the wire format is unchanged and the configuration is owned and visible. It is a deliberate copy in each module (not shared in commons — commons does not declare `jackson-module-kotlin` as a direct dep, and adding it is out of scope; a future task can consolidate once commons adds it). `DataConverterConfig.kt` (orchestration) and `AutoConfigure.kt` (worker-starter) delegate to their factory to build the `@Primary DataConverter` bean; the worker `ContinuumNodeActivity.FLOW_VARIABLES_MAPPER` (the size-check mapper) also delegates to it.
- Pitfall (verified 2026-12-25): `jackson-datatype-jsr310` (`JavaTimeModule`) and `jackson-datatype-jdk8` (`Jdk8Module`) are `implementation` deps of `temporal-sdk`, so they are on a consumer's *runtime* classpath but hidden from its *compile* classpath. The old `newDefaultObjectMapper()` call compiled because it only needed `JacksonJsonPayloadConverter` (a Temporal class) and the returned `ObjectMapper`; the datatype classes were instantiated inside Temporal's jar. Once a module directly instantiates `JavaTimeModule()`/`Jdk8Module()`, it must declare them as `implementation` deps (orchestration-service: BOM-managed unversioned; worker-starter: pinned `2.21.2` matching its `jackson-module-kotlin` pin). Without them, `Unresolved reference 'JavaTimeModule'` at compile time.
- Model classes in commons (`ContinuumWorkflowModel`, `PortData`, `WorkflowSnapshot`, `WorkflowUpdate`, `NodeProgress`, `IContinuumNodeActivity.NodeActivityOutput`) carry Jackson 2 annotations (`@JsonCreator`, `@JsonProperty`, `@JsonIgnoreProperties`, `@JsonInclude`, `@JsonIgnore`). Jackson 3 reads Jackson 2 annotations too, so the same class works through both mappers. The one Jackson 3-only annotation (`@JsonDeserialize(using = WorkflowVersionDeserializer::class)` on `version`) is intentionally invisible to the Jackson 2 Temporal mapper (the knowledge graph: "only the platform writes those payloads, always from an already validated `Int`").
- `BuiltinNodeRegistrationRequests.kt` (orchestration) and `NodeRegistrationSnapshots.kt` (worker-starter) each use a plain Jackson 2 `ObjectMapper()` to serialize the node manifest JSON for the `FeatureRegistrationRequest` Avro message. Both must serialize `NodeData` the same way.
- `continuum-api-server` no longer carries `runtimeOnly("com.fasterxml.jackson.module:jackson-module-kotlin")` (removed 2026-12-25; `OpenApiSpecTest` passes without it, so springdoc 3.2.1 does not need the Jackson 2 Kotlin module for OpenAPI nullability on this platform version). `continuum-credentials-server` still carries it for springdoc.
- `continuum-cluster-manager` has real Jackson 2 runtime usage (`WorkbenchService`/`OverlayService` with `YAMLFactory`, `AuditLogger` with `jacksonObjectMapper`).
- `continuum-commons` uses Jackson 2 `ObjectMapper()` in `ValidationHelper` (JSON schema validation), `DataRowToMapConverter`, `KnimeNodeModel` (transitive via `temporal-sdk`).
- `continuum-feature-knime` executor no longer pins `jackson-module-kotlin:2.18.2` (removed 2026-12-25); its source uses Jackson 3 (`tools.jackson`) and gets Jackson 2 transitively through the worker starter / Temporal.
- `continuum-knime-base` (not in `settings.gradle.kts`, separate build) uses Jackson 2 `jacksonObjectMapper`/`readValue` in `RowFilterNodeModel`.
- Test config files in orchestration-service (`TestConfig.kt`, `WorkflowFixtures.kt`, `LoopRunHarness.kt`, `PartialWorkflowEnv.kt`, `ContinuumWorkflowTest.kt`, `WorkflowPropertiesValidationTest.kt`, `ContinuumWorkflowLoopPlumbingTest.kt`) and worker-starter (`TestConfig.kt`, `ContinuumNodeActivityFlowVariablesTest.kt`, `ContinuumNodeActivityStorageLayoutTest.kt`) all delegate to the module's `TemporalPayloadMapperFactory` (one source of truth per module).
- `DataConverterLoopFieldsTest.kt` round-trips `ContinuumWorkflowModel` through the Temporal data converter (loop fields, null omission, version, unknown-field tolerance). `DataConverterRoundTripTest.kt` (added 2026-12-25) round-trips `ContinuumWorkflowModel` (with a loop and a member), `PortData` (SUCCESS with a parquet storage-ref, FAILED `$error` with an error message, `$variable` with a flow-variables map) and `NodeActivityOutput` through BOTH the Temporal Jackson 2 data converter and a Spring Jackson 3 mapper (`JsonMapper` + `KotlinModule`), asserting both mappers reproduce the original and agree with each other. Jackson 3 folds `JavaTimeModule` into `jackson-databind` (`tools.jackson.databind.ext.javatime`), so the Spring mapper needs no separate jsr310 registration.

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
- Each loop's `NodeData` may carry nullable `iterationCount` and `maxIterations` runtime integers. The first is the
  one-based current iteration or the most recently entered iteration after termination (`0` if none began); the second
  is the effective limit only after loop settings validate. Nulls are omitted. These fields travel in
  `WorkflowUpdate.workflow` and the matching stored `workflowSnapshot`; they are distinct from the configured loop
  property and are owned by the backend. `LoopRuntimeDataInitializer` clears submitted values before the initial
  `STARTED` update, `LoopRunner` records a validated limit and advances the count only after the history guard admits an
  iteration, and `LoopStatusPublisher` writes the current or last-entered values to live and terminal node data.
  `LoopReset` clears descendant runtime fields when an enclosing loop restarts, so nested values describe only the
  latest nested execution.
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
  **Not the workflow id**: the request body used to carry `continuumWorkflowModel.id` (the workbench's SHA-256 of the
  file path), which the server never used (`WorkflowService.startWorkflow` generates the workflow id as
  `UUID.randomUUID()`). CONTNM-191 (BE-2, platform-core branch `CONTNM-191`, 2026-12-04, not committed) **removed `id`
  from `ContinuumWorkflowModel`** and added **`version: Int`** (workflow file-format version; the platform accepts any version in
  the top-level consts `WORKFLOW_SUPPORTED_VERSION_MIN`..`WORKFLOW_SUPPORTED_VERSION_MAX` of `commons/model/WorkflowFormatVersion.kt`,
  both included, today 1..1, `WorkflowFormatVersion.isSupported(version, min, max)`; required, no default, `@JsonProperty(required = true)` so the Jackson-2 Temporal mapper also fails on a missing
  one — a missing primitive Int would otherwise read as 0). `WorkflowFormatVersionRule` (api-server, called from
  `WorkflowRunValidator`) refuses a version outside the range (below MIN, above MAX, 0, negative; message names the range; its `min`/`max` parameters let tests use a wider range): 400 on start and schedule create, `valid:false` on validate; a
  missing version is the 400 "Failed to read request". No schedule-update endpoint exists. Old runs/schedules are not
  migrated (operators clear them). See `workbench.md` for the FE side. Other clients (CONTNM-191 BE-3, 2026-12-04, not
  committed): the knime scheduler's `KnimeScheduleWorkflowMapper.toWorkflowModel` builds its single-node schedule
  workflow with `version = WORKFLOW_SUPPORTED_VERSION_MAX` and no id (it compiles against the published
  `continuum-commons` — run `./gradlew --offline :continuum-commons:publishToMavenLocal -x test` in platform-core first,
  otherwise `~/.m2` holds the older jar and `ContinuumWorkflowModel(version = ...)` does not compile); system-tests
  `WORKFLOW_SUPPORTED_VERSION_MIN`/`_MAX` (`lib/util.js`) — the suites write the MAX via `renameWorkflow` and `workflowOf`, every `.cwf`/fixture JSON in
  charts, cheminformatics, system-tests carries `"version": 1` and no root `id`; `suites/api/workflow.js` checks missing
  version 400, versions outside the range (MIN-1, MAX+1, 0, -1) 400 on start and `valid:false` on validate, every version in the range validates.
  CONTNM-191 fix round (2026-12-04, not committed): `KnimeScheduleWorkflowMapper` gives its single node the fixed id
  `knime_executor` (const `KNIME_EXECUTOR_NODE_ID`) instead of the KNIME workflow UUID — a node id must match
  `NodeIdRule` (`^[A-Za-z0-9_]{1,64}$`, commons), a UUID has dashes, so every KNIME schedule create was a 400 on a 0.0.23
  api-server (checked against the rule's source and by a test using `NodeIdRule.isValid`; not run against a live
  stack). The KNIME workflow id lives only in the content URL (`extractKnimeWorkflowId`); `toWorkflowModel` no longer
  takes `knimeWorkflowId`. The executor's results folder is `<results>/<workflowId>/<nodeId>/<execution folder>/`, so a
  scheduled run now writes under `knime_executor`.
  **`version` must be a JSON integer** (CONTNM-191 fix round 3 / BE-4, 2026-12-04, not committed; verified
  2026-12-05: all five platform-core module suites pass, including Postgres Testcontainers; system-test unit/check and
  k6 inspect pass; live k6 is not run by request): the `version` creator parameter of
  `ContinuumWorkflowModel` carries `@param:JsonDeserialize(using = WorkflowVersionDeserializer::class)` (the **Jackson 3**
  annotation, `tools.jackson.databind.annotation`; `commons/model/WorkflowVersionDeserializer.kt`). It accepts only a
  `VALUE_NUMBER_INT` token that fits an `Int` and throws `WorkflowVersionNotIntegerException` (a
  `MismatchedInputException` with the fixed `MESSAGE`, which never echoes the input) for `1.9`, `1.0`, `1e0`, `"1"`,
  `true`, `null` (`getNullValue` throws it), `[]`, `{}` and `2147483648`; `required = true` still rejects a missing
  version first (generic "Failed to read request"). Why a property-scoped deserializer: `@JsonFormat(lenient =
  OptBoolean.FALSE)` has no effect on Jackson 3's `IntegerDeserializer` (it coerces floats and numeric strings), and a
  mapper-level `CoercionConfig` would change every `Int` of every model — `Node.width`/`height` sent as `250.0` still
  read as 250 (pinned by `WorkflowVersionStrictReadingTest`). `ApiExceptionHandler.handleHttpMessageNotReadable` finds
  the exception in the cause chain (Spring wraps Jackson's) and uses its fixed `MESSAGE` as `detail` and as the single
  `errors` entry, so start, validate and schedule create answer 400 "Bad Request" naming `version`; only client JSON is
  read through Jackson 3 (the three `@RequestBody` endpoints; the MCP tools never read a `ContinuumWorkflowModel`). The
  **Jackson 2** mappers (Temporal payload, Hibernate JSONB snapshots of runs and schedules) deliberately stay lenient:
  Jackson 2 does not see the Jackson 3 annotation, and only the platform writes those payloads, always from an already
  validated `Int`, i.e. as an integer token (a test pins the written token), so no client JSON reaches them.
- Since CONTNM-182 (built 2026-12-01 on branch `CONTNM-182`, unreleased 0.0.23) everything is keyed by the **workflow id**:
  worker `activity.NodeRunStorageLayout` (pure; `forWorkflow(workflowId, nodeId, cacheStoragePath)`) gives the S3 key
  `<bucket-base-path>/<workflowId>/<nodeId>/output.<port>.parquet`, `PortData.data = "{remote}<workflowId>/<nodeId>/..."`,
  scratch `<cache-storage-path>/<workflowId>-<nodeId>` (flat, per-node; object storage still nests `<workflowId>/<nodeId>/...`) and inputs `.../input.<port>.parquet`. It refuses an empty id, `.`,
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
  empty `warnings`, so it matches the `WorkflowValidationProblem` its JSON-body endpoints document (five since CONTNM-193:
  start, validate, partial start, schedule create, task-queues; `required:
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
- **Per-execution folders (node-run-unique-folder, built 2026-12-03 on CONTNM-182, not committed, verified by unit tests only; local-cache flattened 2026-12-04, verified by unit tests only; 3-segment fallback removed 2026-12-04, verified by unit tests only).** Every worker attempt (first run, retry, loop iteration) gets `activity.ExecutionFolderName.of(Instant.ofEpochMilli(startTimestamp), UUID.randomUUID())` = `<yyyyMMdd>T<HHmmssSSS>Z-<uuid v4>` (UTC, no `:`). `NodeRunStorageLayout.forWorkflow(workflowId, nodeId, executionFolder, cacheStoragePath)` gives LOCAL scratch `<cache>/<wf>-<node>/<exec>` (FLAT, per-node, no shared `<wf>` level — avoids a race where one node's cleanup deletes a shared workflow folder while another node creates a child in it), but OBJECT-STORAGE key `<base>/<wf>/<node>/<exec>/output.<port>.parquet` and reference `{remote}<wf>/<node>/<exec>/output.<port>.parquet` (NESTED, unchanged — the api-server reads this shape). The `-` separator in the flat name is safe: `NodeIdRule` forbids `-` in node ids, so two (workflowId, nodeId) pairs cannot collide after concatenation. The worker's `finally` deletes the execution folder, then the single enclosing `<wf>-<node>` per-node folder when empty and strictly inside the cache root (no shared workflow level to clean up). Nothing deletes S3 objects, so every attempt's copy stays. The node sees `ExecutionContext.nodeExecution` (commons `NodeExecution`, set through a secondary constructor; not part of equality). The api-server now **reads the stored reference**: `NodeOutputService` loads the owned row (`WorkflowRunRepository.findByWorkflowIdAndOwnedBy`, which replaced `findStatusByWorkflowIdAndOwnedBy`), validates the URL ids and paging (400), then calls `NodeOutputReferenceResolver` (exactly 4 segments; a reference without the execution folder is a 404 "Node output not found" without an S3 call) and passes `executionFolder` to `NodeOutputRepository` (key and cache path both include it). KNIME `KNIMEWorkflowExecutorNodeModel` delegates to `KnimeExecutionFolders` (results in `<outputLocation>/<wf>/<node>/<exec>`, working folder `knime_workspace_<exec>`). System-tests `parseStoredPath` requires the execution folder segment; the `oldrun` UI scenario was removed. Pitfall: with Mockito, stub a Kotlin `val` property of a mocked class (`whenever(repo.dataFileExtension)`) or it returns null. `continuum-feature-knime` does not build `--offline` (its `:scheduler` classpath is missing from the cache); without `--offline` it builds.
- Verified 2026-12-03 (node-run-unique-folder requirements): the api-server does NOT read the stored `{remote}` reference; `NodeOutputRepository.getCachedOutputFile` recomputes `<bucket-base-path>/<workflowId>/<nodeId>/output.<outputId>.<ext>` from the URL ids, and the workbench `NodeOutputAddress.ts` accepted only exactly 3 segments after `{remote}` (node-run-unique-folder briefly accepted 3 or 4; the 3-segment fallback was then removed — only exactly 4 segments is valid), as does system-tests `lib/util.js` `parseStoredPath`. Any change to the worker's key shape breaks all three. Nothing in core or feature-base ever deletes objects from S3 (no `deleteObject`/`listObjects`); overwriting the same key is the only bound on storage per node. `KnimeNodeModel` gets no execution id (`ExecutionContext` holds owner, credentials, flow variables only).
- Verified 2026-12-03 (reading code, not live): commons `KnimeNodeModel` overrides only the 4-argument `run(node, inputs, writer, progress)`; the worker calls the 5-argument `run(..., executionContext)` (`ContinuumNodeActivity.kt:420`), which `ProcessNodeModel` sends straight to `execute`, so `KnimeNodeModel`'s render + KNIME start in `<knimeWorkflowRootDir>/<workflowId>/<nodeId>` is never reached by a worker. Its only subclass (`continuum-knime-base` `RowFilterNodeModel`, empty `execute`) is not in core `settings.gradle.kts`. The KNIME node that does run is `continuum-feature-knime` `KNIMEWorkflowExecutorNodeModel` (extends `ProcessNodeModel`): working folder `<tmpdir>/knime_workspace_<uuid>` (deleted), results copied with overwrite to `<outputLocation>/<file>.knwf` (`knime.results.output` / `KNIME_RESULTS_OUTPUT`, default `<tmpdir>/knime-results`), path returned on port `destinationPath`; its S3 upload is a `NotImplementedError` placeholder. `continuum-feature-knime` has no root AGENTS.md and no release_notes folder.
- Verified 2026-12-03 (node-run-unique-folder planning, reading code): `WorkflowRunRepository.findStatusByWorkflowIdAndOwnedBy` has exactly one caller, `NodeOutputService.getOutput`; `WorkflowRunEntity.data` (`WorkflowRunData.nodeToOutputMap: Map<String, Any>`) is the jsonb the bridge writes as received, so a stored reference is read as `nodeToOutputMap[nodeId][portId]["data"]`. `ExecutionContext`'s primary constructor is `(ownerId, credentialFetcher, inputFlowVariables)`; feature-knime and feature-base construct it only in tests. The workbench's generated api-server client (`src/generated/api-server/models/port-data-data.ts`, `workflow-run-data.ts`, `api/node-outputs-api.ts`) copies the storage-layout description text, so a description change in the spec shows up there after `yarn generate:api`. `continuum-feature-knime`: its executor README has a `## Changelog` section (the only release-note place in that repo); repo tags are `continuum-feature-knime-0.1.x` while `gradle.properties` says `featureVersion=0.0.4`. The system-tests `node-outputs.mjs` UI suite (editor/tree/scheduled; the `oldrun` scenario was removed) reads the run by its workflow id.
- api-server: `GET /api/v1/data/{workflowId}/nodes/{nodeId}/outputs/{outputId}` (`getNodeOutputPage`), ownership via
  `existsByWorkflowIdAndOwnedBy` first. Id rules in `repository.NodeOutputIdRules`: workflow id `^[A-Za-z0-9._:-]{1,255}$`,
  node/output `^[A-Za-z0-9._-]{1,255}$`, never `.`/`..`. `WorkflowRun` has no `runId`. `schema.sql` drops the `run_id`
  column and `ix_workflow_runs_run_id` with `IF EXISTS`; the bridge `schema.sql` no longer adds it.
- Partial run and output reads (implementation and focused tests verified 2026-12-08): `NodeOutputService.getOutput` owner-scopes the requested run first. `NodeOutputReferenceResolver.resolve` validates the stored `{remote}` reference shape, node, port and execution folder; a different producer id is allowed only for the `IPartialWorkflow` Temporal type. The service then owner-scopes that producer run too and reads the file using its id; missing and foreign producers both return `404 Node output not found`. Thus reused and unrelated cached outputs can be read through the partial-run id only when both runs belong to the caller; they can also be read by producer id. Ordinary runs still reject cross-run references. Executed outputs use the partial-run id; `NOT_REQUESTED` without output remains 404. Same-owner reads for reused and unrelated outputs are asserted in the current k6 suite; missing/foreign producer cases are covered by `NodeOutputServiceTest`. Browser rendering of the reused-node output was not verified after this API behavior changed.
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
  never carry a different status; this includes `FINISHED`/`FAILED` from `publishCompletion()`, so a run that finishes
  inside the 5 s terminate grace window is reported `TERMINATED` (the OpenAPI terminate text says such a run keeps its
  status: platform-docs question, not changed; item 7, 2026-12-06). The api-server runs `schema.sql` on every start (`spring.sql.init.mode: always`) and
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
- Readers: `NodeExplorerController` children/search, `findByNodeId` (Caffeine 30 s, `@Cacheable(..., unless = "#result == null")`:
  a miss is never cached, so a first registration is visible on the next call; only a changed manifest of an already-cached
  node lags up to 30 s; metadata, docs, validation, MCP),
  `findByNodeIdIn` (task-queue resolution; orchestrator `InitializeActivity` retries up to 500 times on a missing node).
  `WorkflowService.startWorkflow`/`createSchedule` return 400 for an unregistered node.
- Exact-id metadata read (verified 2026-12-09): `NodeExplorerService.getNodeMetadata(nodeId)` reads `node_manifest`
  through `NodeTreeEntryRepository.findByNodeId` and returns `ContinuumWorkflowModel.NodeData?`; this lookup does not
  apply the palette expiry filter. Public `GET /api/v1/node-explorer/nodes/{nodeId}` returns that complete registered
  definition, including schemas, ports, defaults and display metadata; it returns 404 only when no registry row exists.
  The workbench's refresh-on-open/run behavior is separate and remains unimplemented until its client integration ships.
- Batch availability (verified 2026-12-09): `POST /api/v1/node-explorer/nodes/availability` (`getNodeAvailability`, body
  `{nodeIds}` max 500, deduped) → `{nodes:[{nodeId,status}]}` with enum `LIVE|EXPIRED|UNKNOWN`; `NodeAvailabilityService`
  runs one query (`NodeTreeEntryRepository.findAvailabilityByNodeIdIn`, DTO projection `NodeAvailabilityRow`, liveness =
  `NodeTreeVisibility.LIVE_NODE`, DB clock); no row = UNKNOWN; an id can have several rows (unique per node id + parent), any
  live row makes it LIVE (Postgres test `an id registered in two places is live when any of its rows is live...`). Not
  cached, not user-scoped. Covered by a Postgres Testcontainers test.
  Its 400 has two body shapes: the limit / blank-id / over-long-id checks throw `InvalidRequestException`, which
  `ApiExceptionHandler.handleInvalidRequest` turns into a plain `ProblemDetail` (no `errors`/`warnings`); an unreadable body
  (`[null]`, `{"nodeIds":null}`, `{}`, a bare array) or a NUL character is the refused-body problem with one `errors` entry and an
  empty `warnings` (NUL `pointer` is `/nodeIds/0`). The spec documents the 400 as `ProblemDetail` (both shapes satisfy it, the
  response description says which case has which; `WorkflowValidationProblem` would wrongly require `errors`/`warnings` on the
  plain ones). `OpenApiSpecTest` pins the limits (`maxItems`/`maxLength` 500), the three statuses and this 400 contract.
- Definition and availability endpoints, black-box facts (verified live 2026-12-09 on api-server `64c7557d3de1`,
  `suites/api/node-explorer.js` 132/132): `GET /nodes/{nodeId}` is 200 `application/json` NodeData (`id, description, title,
  subTitle, icon, nodeModel, busy, inputs, outputs, properties, propertiesSchema, propertiesUISchema, status, nodeProgress,
  retryOptions`) and equals the search's `nodeInfo`; CreateTable has `inputs: null` and output `data`; the Loop
  (`org.projectcontinuum.core.builtin.Loop`) has no ports and default settings `maxIterations 50, onLimit fail,
  onNonBooleanResult fail, check after, condition vars["iteration"] < 5`; the same answer for every tenant; an expired but
  stored node (`RegistryTtlProbeNode`) is 200 with empty ports and absent from search; matching is exact (lower case, a prefix
  and a trailing space are 404); unknown id is 404 `application/problem+json` `{detail:"No definition registered for this
  node", instance:<path>, status:404, title:"Not Found"}`; POST is 405; `%00` / `%2F` in the id get a Tomcat HTML 400 before
  the application; `GET /nodes/availability` falls into the definition route (404) so a node id can never be `availability`.
  `POST /nodes/availability`: distinct ids in first-seen order, case-sensitive, `{"nodes":[]}` for an empty list; 500 ids and
  500 copies of one id are 200 (one item), 501 ids are 400 even when identical (the raw count is checked): "At most 500 node
  ids may be requested at once, got 501"; an id of 500 characters is fine, 501 is 400 ("longer than 500 characters"); a blank
  id is 400 "Node id at index N must not be blank"; an id with a NUL is 400 "Invalid request body"; truncated JSON, non-JSON,
  an empty body, `{}`, null/string/object `nodeIds`, a bare array and a null/object/list element are all 400 "Failed to read
  request"; `text/plain` is 415; a numeric or boolean element is coerced to a string (UNKNOWN) and an unknown extra field is
  ignored (lenient binding, not asserted). A node built from the GET definition passes `POST /api/v1/workflow/validate` with no
  "differ from the registered node" warning, and a copy with an extra port or a changed `propertiesSchema` draws one.
- Run type (verified live 2026-12-09): a partial run's `workflowType` in the API record, the run-list RSQL filter
  `workflowType=="IPartialWorkflow"` (`size` up to 500), the Temporal type (`temporal workflow describe`) and the Kafka
  snapshot (`data.workflowType`, key = workflow id) are all `IPartialWorkflow`; full runs are `IContinuumWorkflow`; no new run
  has the former name `PartialWorkflow`. Runs stored before the rename keep `PartialWorkflow` (933 `workflow_runs` rows and 645
  Temporal executions on the system-test stack, none Running): there is no alias, so such a run reading an output it reused from
  another run through its own id is 404 "Node output not found" (the producer's id still gives 200), because the cross-run
  permission is `run.workflowType == PARTIAL_WORKFLOW_TYPE`. A full run cannot carry a foreign output reference over the API, so
  "a full run cannot cross-read" cannot be tested black-box.
- Pitfall: any time-based expiry must use the Kafka record time, not bridge processing time, or a replayed backlog revives
  dead workers; and a bridge outage longer than the TTL empties the palette until the next heartbeat.
- Verified while planning CONTNM-185 (pitfalls): `insertCategoryIfAbsent` (`INSERT … ON CONFLICT DO NOTHING RETURNING id`) burns a BIGSERIAL
  value even when the category exists, so per-heartbeat registration should look the category up first. As of CONTNM-203
  scope extension 2, all five feature repos (base, ai, cheminformatics, knime, template) pin `continuumPlatformVersion`
  0.0.23 and build on Gradle 9.9.4/JDK 25. `continuum-system-tests/docker/docker-compose.yml` pins published feature images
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
