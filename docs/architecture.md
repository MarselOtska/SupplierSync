# SupplierSync architecture

```mermaid
flowchart LR
  Client[Supplier] -->|Create and finalize| API[Ingestion API]
  Client -->|Signed PUT| S3[(Versioned S3 feed)]
  API -->|Import and job in one commit| PG[(PostgreSQL)]
  PG -->|Unpublished jobs| Pub[Outbox publisher]
  Pub --> IQ[SQS import]
  IQ --> Import[Import consumer]
  S3 -->|Pinned version| Import
  Import -->|Stock, checkpoint and sync job| PG
  Import -->|Reject report| S3
  Pub --> SQ[SQS sync]
  SQ --> Sync[Sync consumer]
  Sync -->|Versioned batch| Store[Fake storefront]
  IQ -.-> IDLQ[Import DLQ]
  SQ -.-> SDLQ[Sync DLQ]
```

The publisher and both consumers run in the catalog worker. The demo storefront shares the API deployment and persists its destination state separately from catalog stock. Each worker replica has one import loop and one storefront loop.

## When Kafka and RabbitMQ are worth operating

Both are opt-in Compose profiles. The default deployment runs neither.

- **Kafka (profile `kafka`): an event stream, not a job queue.** The catalog worker writes StockChanged events to the outbox in the same transaction as the stock change and the sync job. A relay publishes them to `stock-changed` with an idempotent producer, keyed by `tenant:sku`, so each SKU stays ordered within one partition. The `audit` service is an independent consumer group that keeps its own table. To replay, start a new group from offset 0. Run Kafka once a second consumer such as audit, reporting or search needs its own replay or retention. One job queue with one consumer does not justify running a broker cluster, schema discipline and partition planning.
- **RabbitMQ (profile `rabbitmq`): replaces SQS as the work queue for a self-hosted customer.** It is never a second hop. The worker selects the transport with `TRANSPORT`. The RabbitMQ setup uses quorum queues, publisher confirms, manual acknowledgements, prefetch 10 and a five-delivery limit that dead-letters to `{kind}-dlq`, mirroring the SQS redrive policy. Choose it when the customer cannot use AWS but already operates RabbitMQ. On AWS, SQS has no brokers to patch. The raw CSV still needs S3-compatible storage such as MinIO in a self-hosted deployment.

```sh
KAFKA_BOOTSTRAP=kafka:9092 docker compose --profile kafka up -d --build && python3 tests/kafka_replay.py
TRANSPORT=rabbitmq docker compose --profile rabbitmq up -d --build && python3 tests/rabbitmq.py
docker compose --profile kafka --profile rabbitmq stop kafka audit rabbitmq && docker compose up -d   # back to SQS
```

## An ambiguous write

```mermaid
sequenceDiagram
  participant Q as Sync queue
  participant W as Catalog worker
  participant F as Storefront
  participant D as PostgreSQL
  Q->>W: Deliver durable job ID and trace context
  W->>F: Set stock to quantity 40 at version 12
  F->>F: Commit if incoming version is newer
  F--xW: Response times out
  W->>Q: Extend visibility for backoff
  Q->>W: Redeliver same ID
  W->>F: Repeat version 12
  F-->>W: Equal version, success
  W->>D: Mark job done
  W->>Q: Delete receipt
  Note over W,F: A later delivery of version 11 also leaves version 12 intact
```
