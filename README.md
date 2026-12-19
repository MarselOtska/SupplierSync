# SupplierSync

Created by **[Marsel Otska](https://github.com/MarselOtska)** · [Copyright and permissions](LICENSE) · [Dependencies and credits](DEPENDENCIES.md)

SupplierSync turns **CSV, Excel and JSON supplier feeds** into versioned stock updates. It keeps valid rows moving when a supplier sends bad data and resumes delivery when a storefront comes back online.

![SupplierSync sales page with the sync engine and measured recovery results](docs/screenshots/landing.png)

[Try the public sandbox](https://marselotska.github.io/SupplierSync/) · [Operator guide](docs/operations.md) · [Run locally](#run-locally) · [Watch the three-minute replay](web/public/recovery.mp4) · [Explore the architecture](docs/architecture.md) · [Read the incident runbook](docs/incident.md)

## Ownership and permissions

© 2026 Marsel Otska. All rights reserved for original SupplierSync material. You can inspect the project here and fork it under GitHub’s terms. Please obtain written permission before running, adapting, redistributing or deploying the project unless you already have permission under applicable law or GitHub’s terms. Third-party components retain their own licenses.

## Run locally

For authorized local use, install Docker with Compose v2. The default stack runs on your machine with PostgreSQL and Floci for S3 and SQS. Docker pulls the images and builds the .NET 10 services and React web app on the first run.

```sh
git clone https://github.com/MarselOtska/SupplierSync.git
cd SupplierSync
docker compose up --build -d
docker compose ps
```

Open the [sales page](http://localhost:15173/) or go directly to the [operator console](http://localhost:15173/console). The one-shot `init` container exits after configuring the bucket and queues. If a service is still starting, check `docker compose logs --tail 50 init api worker web`.

1. In the console, generate a sample feed and upload it. Follow the row counts until all batches reach the simulated storefront.
2. Download the reject report and find the malformed row. The example below shows 1,001 input rows, one rejection and five delivered batches.
3. In the failure demo, set the storefront offline. Send another sample and watch pending batches accumulate. Restore healthy mode and watch the backlog drain.

![Import status showing a completed upload and a downloadable reject report](docs/screenshots/import-status.png)

<details>
<summary>View the mobile sales page</summary>

<img src="docs/screenshots/mobile.png" width="360" alt="SupplierSync on a mobile screen with the demo link and stock sync illustration">

</details>

## What happens during an outage?

In a recorded local run, one worker imported **20,000 stock records** and rejected one malformed row. Two batches had arrived when the storefront went offline. The remaining 78 finished **115 seconds after recovery**. The final ordering check delivered version 11 after version 12. The destination retained version 12.

Those timings describe one run on Docker ARM64, PostgreSQL 17 and Floci with 250 records per batch. The screenshot below shows a separate, smaller browser test. [Test conditions and trace IDs](docs/results.md)

![Recovery controls and delivered batch counts in the operator console](docs/screenshots/recovery.png)

| Local endpoint | What to inspect |
| --- | --- |
| [Console](http://localhost:15173/console) | Uploads, rejects, delivery status and fault controls |
| [Grafana](http://localhost:15300/d/supplier-ops) | Oldest unfinished job, import duration, failures and dead letters |
| [Jaeger](http://localhost:15686/) | Search the catalog service by import ID and follow the trace through delivery |
| [API readiness](http://localhost:15080/health/ready) | Database connectivity |

## How delivery works

```mermaid
flowchart LR
  Client -->|Create and finalize| API[Ingestion API]
  Client -->|Signed upload| S3[(S3)]
  API -->|Import and outbox| DB[(PostgreSQL)]
  DB --> Relay[Outbox publisher]
  Relay --> IQ[Import queue]
  IQ --> Import[Import consumer]
  S3 -->|Pinned version| Import
  Import -->|Stock, checkpoint and sync jobs| DB
  Import -->|Reject report| S3
  Relay --> SQ[Sync queue]
  SQ --> Sync[Sync consumer]
  Sync -->|Conditional writes| Store[Demo storefront]
```

The two default .NET deployments are the ingestion API and the catalog worker. The worker runs the publisher and separate import and delivery loops. The demo storefront shares the API deployment and owns a separate stock table.

- **Acceptance** pins the exact uploaded object version. A single database transaction stores the import state and the job waiting for publication.
- **Processing** commits each batch with its row checkpoint and outgoing work. A worker can resume after a crash. Redelivery of a completed job is safe.
- **Delivery** checks the version at the destination. An older HTTP request that finishes late cannot overwrite newer stock. Jobs that exhaust their retry budget move to the matching dead-letter queue.

## Reproduce the failure tests

Use Python 3 for the demo. Install AWS CLI v2 for the queue tests. Run these sequentially against an idle local stack because several tests deliberately change storefront mode or restart the worker.

```sh
python3 tests/demo.py           # 20,000 records, outage, recovery and stale write
python3 tests/formats.py        # Excel, JSON and malformed files
python3 tests/upload.py         # Upload replacement and repeated finalize
python3 tests/recovery.py       # Duplicates, timeout, 429 and DLQ redrive
python3 tests/crash.py          # Exit after commit, before acknowledgment
```

The crash test waits for SQS visibility to expire. Allow several minutes. Use `docker compose stop` to pause the demo. See the [web development guide](web/README.md) for browser tests, typography, motion preferences and the optional contact link.

### GitHub Actions

The [integration workflow](docs/integration.yaml.example) is included as an inactive example. To enable it with a GitHub credential authorized to manage workflows, copy it to `.github/workflows/integration.yaml` and commit the file. It starts Compose on an Ubuntu runner, waits for API readiness and exercises uploads, outages, retries and crash recovery.

Weekly dependency checks are configured in [Dependabot](.github/dependabot.yml). The workflow example includes .NET and npm audits, the browser suite and an isolated PostgreSQL restore check.

## Workspace and storefront setup

The console shows supplier cadence, inventory trends and import history. [Configure workspace keys, WooCommerce, Slack, SMTP and optional KEDA scaling](docs/operations.md). The default workspace always uses the simulator. The public sandbox has no API access. Pricing describes a potential pilot and does not forecast revenue.

Explore [Scalar](http://localhost:15080/scalar/v1) or download the [OpenAPI description](http://localhost:15080/openapi/v1.json) after starting Compose. The [100,000-record exercise](docs/results.md#100000-stock-recovery-exercise) measured 12.88 seconds to drain 398 outstanding batches with one local worker.

## Feed formats

The upload contract does not change by format. The worker reads the first bytes of the pinned object: a zip signature means XLSX, a leading `[` means JSON, anything else is CSV. Every format goes through the same validation, batches, reject report, outbox and version checks.

| Format | Shape | Reject line number |
|---|---|---|
| CSV | Header `sku,quantity,version` | File line |
| XLSX | First worksheet. Header row naming sku, quantity and version in any order. Cached cell values only; formulas and macros are never evaluated. | Sheet row |
| JSON | Array of `{"sku": string, "quantity": int, "version": int}` | Array position, from 1 |

Files over `MAX_FEED_BYTES` (default 50 MB) are refused. XLSX packages are checked for entry count, total unpacked size and compression ratio before the Open XML SDK opens them, and the SDK also caps characters per part. XLSX and JSON files are read to the end before anything is applied, so a file that turns out malformed fails as a whole. A whole-file problem ends the import as `failed` with the reason in the reject report; it is not retried.

The console can extract candidate rows from a text PDF locally. Review and select each record before uploading a normalized CSV. Scans require OCR elsewhere. See the [operator guide](docs/operations.md) for limits, CSV column mapping and XLSX aliases.

## Contract

The local bearer token is local-demo and maps to the demo tenant. POST /imports returns an ID and a ten-minute PUT URL. Upload the bytes there and POST /imports/{id}/finalize. The API checks the server-assigned key, pins the S3 version and returns 202 with a Location. GET that URL for processed row count, reject count, delivered and pending batches, and a short-lived reject report URL. A processed import can still be draining to the store.

The CSV feed is a UTF-8 comma-delimited file with the exact header below. Fields are unquoted. SKU is 1–80 ASCII letters, digits, dots, underscores or hyphens. Quantity is a nonnegative 32-bit integer and version is a positive 64-bit integer increasing per tenant and SKU. The first accepted value wins ties. A bad header rejects the file. Invalid data rows appear in the report with physical line numbers.

```csv
sku,quantity,version
A-101,24,12
B-207,0,9
```

Use demo data locally. The web proxy adds a shared bearer token for the demo tenant. Restrict access to the console and fault controls before deploying outside a local environment.

## When Kafka and RabbitMQ are worth operating

Both are opt-in Compose profiles. The default deployment runs neither.

- **Kafka (profile `kafka`): an event stream, not a job queue.** The catalog worker writes StockChanged events to the outbox in the same transaction as the stock change and the sync job. A relay publishes them to `stock-changed` with an idempotent producer, keyed by `tenant:sku`, so each SKU stays ordered within one partition. The `audit` service is an independent consumer group that keeps its own table. To replay, start a new group from offset 0. Run Kafka once a second consumer such as audit, reporting or search needs its own replay or retention. One job queue with one consumer does not justify running a broker cluster, schema discipline and partition planning.
- **RabbitMQ (profile `rabbitmq`): replaces SQS as the work queue for a self-hosted customer.** It is never a second hop. The worker selects the transport with `TRANSPORT`. The RabbitMQ setup uses quorum queues, publisher confirms, manual acknowledgements, prefetch 10 and a five-delivery limit that dead-letters to `{kind}-dlq`, mirroring the SQS redrive policy. Choose it when the customer cannot use AWS but already operates RabbitMQ. On AWS, SQS has no brokers to patch. The raw CSV still needs S3-compatible storage such as MinIO in a self-hosted deployment.

```sh
KAFKA_BOOTSTRAP=kafka:9092 docker compose --profile kafka up -d --build && python3 tests/kafka_replay.py
TRANSPORT=rabbitmq docker compose --profile rabbitmq up -d --build && python3 tests/rabbitmq.py
docker compose --profile kafka --profile rabbitmq stop kafka audit rabbitmq && docker compose up -d   # back to SQS
```

## Deployment and operations

- [System and retry diagrams](docs/diagrams.html) · [Mermaid source](docs/architecture.md)
- [Three-minute trace replay (MP4)](web/public/recovery.mp4)
- [Measured results](docs/results.md) · [Three-minute walkthrough](docs/interview.md)
- [Incident runbook](docs/incident.md)
- [Architecture decisions](docs/decisions.md)
- [Disposable AWS deployment](docs/aws.md)

For a local cluster, run infra/kind.sh. It creates a dedicated suppliersync cluster and uses the running Compose data services. Its kubeconfig lives at infra/.kind-kubeconfig. With that KUBECONFIG, run kubectl -n suppliersync port-forward service/suppliersync-api 15081:8080, then run the same demo with API_URL=http://localhost:15081. Run kubectl rollout restart deployment/suppliersync-worker -n suppliersync during an import and watch the rollout. To switch processing back to Compose, scale the kind worker to zero and run docker compose start worker.

Use docker compose stop to pause the local stack and preserve its data. The AWS deployment uses fixed replicas and scoped workload roles. A commercial storefront adapter is a later milestone. Validate a buyer's integration needs before treating this as a paid offering.
