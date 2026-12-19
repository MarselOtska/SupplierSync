# Measured local run

On December 11, 2026, the Compose stack processed 20,000 distinct SKUs and one malformed record. It ran on Docker linux/arm64 with one catalog worker, one sync loop, batch size 250, PostgreSQL 17 and Floci. Each job had a 120-second visibility timeout. The importer used a versioned S3 object.

| Observation | Result |
|---|---:|
| Parsed rows | 20,001 |
| Invalid rows reported | 1 |
| Storefront batches delivered at the outage snapshot | 2 |
| Storefront batches pending at that snapshot | 78 |
| From restoring the storefront until pending reached zero | 115.00 s |
| End-to-end demo duration | 122.11 s |
| Destination version after explicitly sending 12, then 11 | 12 |

Import ID was d5b72f2d-6410-4360-99a4-753ef26a3b28. Trace ID was 46e39c34a0e012c5e2c8ff63d4e17977. Jaeger showed finalize, import, sync attempts and the storefront HTTP writes in that trace. Near the end of recovery, SQS reported an invisible message while visible depth was zero. This single run measures drain latency under those conditions. It does not estimate an AWS SLA or steady-state throughput.

The separate recovery test exercised a timeout after commit, a late version 11 import, duplicate import and sync job IDs, repeated HTTP 429 responses, DLQ transfer after five receives and redrive into the original queue. Final storefront version was 13.

## Rolling deployment on kind

On December 11, 2026, tests/rollout.py imported 20,000 new SKUs through the API running in the local kind cluster, then ran kubectl rollout restart on the worker deployment mid-import. The rollout completed, the import finished with 20,000 rows, zero rejects and 80 delivered batches, and the last SKU reached the fake storefront at version 7. Import ID was 13a685f6-3c96-4dc0-966d-27c4685b4dba. One worker replica, same Compose data services.

## AWS rehearsal on Floci

On December 11, 2026, infra/floci-aws.sh applied infra/aws/main.tf to Floci 2.6.0 with OpenTofu 1.13.11. Apply added 68 resources in 96 seconds. Floci started a k3s v1.33.1 node for EKS, a PostgreSQL container for RDS and a registry for ECR. The API and worker images were pulled from 000000000000.dkr.ecr.us-east-1.amazonaws.com/suppliersync-demo/{api,worker}:demo, and both pods became ready. A 1,001-row smoke import (one invalid row) through the EKS API finished processed with 1 reject, 0 pending and 4 delivered batches. Import 5e3b8bc9-58ef-4c80-a782-98eb056d1e67 was present in the RDS instance. tofu destroy removed the cluster, RDS instance, ECR repositories, bucket and queues. The first pass stalled on the VPC waiter after Floci had already deleted it; a second pass reported no changes and empty state. The Compose bucket and queues were untouched. This is an emulator run. It does not verify IAM authentication, IRSA, real SQS delivery or cost. See docs/aws.md for the gaps.

## Kafka audit replay and RabbitMQ profile

Measured on December 11, 2026, Docker linux/arm64, one catalog worker. Kafka was apache/kafka:4.0.0 in single-node KRaft mode with 3 partitions. RabbitMQ was rabbitmq:4.1.0-management.

tests/kafka_replay.py ran two feeds for 500 SKUs. The first set version 2. The second set version 3 for half the SKUs and a stale version 1 for the other half. The version-aware write applied 750 changes.

```
PASS · 750 applied changes audited once, replay group replay-k69d10e1f rebuilt 750 events from offset 0 in 5.5 s (incl. container start), per-SKU versions ordered, stale v1 rows absent
```

tests/rabbitmq.py ran with TRANSPORT=rabbitmq. The poisoned message was a job ID with no outbox row, published straight to the import queue.

```
PASS · RabbitMQ transport: 2,000 rows, 8 batches delivered in 1.3 s; poisoned job dead-lettered after 5 logged failed attempts in 12.9 s; prefetch [10]; quorum queues with DLX 3003d24f-68b7-4531-b156-8847592f2fde
```

After switching back to SQS, demo.py 2000, upload.py, crash.py and recovery.py all passed again. The replay timing covers a 750-event topic only and is not a throughput figure.

## XLSX and JSON feeds

On December 12, 2026, tests/formats.py ran against the Compose stack with one worker and a healthy fake storefront. Output:

```
PASS xlsx: 501 rows, 1 reject at sheet row 251, 3 batches delivered in 56.4 s (db9145f4-cc42-48b9-8582-9b6acb8fdb6b)
PASS json: 501 rows, 2 rejects at elements 101 and 300, 3 batches delivered in 12.7 s (7fd2bbbf-58e0-4e8a-b66d-71b854031c3e)
PASS zip bomb: failed with xlsx_unpacked_too_large, 0 rows applied, still failed after 3 s (18685966-efb0-4ec7-a35d-e0fe4a951b9d)
PASS truncated json: failed with malformed_json, 0 rows applied, still failed after 3 s (4de7b431-abf0-4026-b5c5-51606a5cea7d)
```

The XLSX timing includes one sync attempt that hit the 5-second storefront timeout and waited for redelivery; the worker log shows `attempt 1 failed with TaskCanceledException`. It is not a parsing cost. These are single runs, not throughput figures.

## 100,000-stock recovery exercise

On 19 December 2026, `python3 tests/demo.py 100000` ran against local Docker Compose, PostgreSQL 17, Floci S3/SQS and the simulated storefront. One catalog worker handled 100,000 distinct SKUs and one malformed row in batches of 250. The outage snapshot showed 2 batches delivered and 398 pending. The queue drained in **12.88 seconds** after restoration. Total elapsed time was **25.84 seconds**. The destination retained version 12 after a late version 11. Import ID was `7c5adad0-5ff1-4158-8ab0-0f4746bffa2a`.

This was one run. Retry timing and the number of invisible messages affect recovery. The public sandbox simulates a halfway outage separately. Neither run measures a live merchant or AWS capacity.

A disposable WordPress site with WooCommerce 11.4.1 dispatched versions 12, 11 and 12 through the companion REST handler. All three returned HTTP 200 and the final stock was 12. The test used an authenticated WordPress user inside WP-CLI. It did not exercise external HTTPS, application-password authentication or a production checkout.
