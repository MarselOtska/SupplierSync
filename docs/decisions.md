# Architecture decisions

## ADR 1 · Use SQS for independent units of work

One import claims a versioned object. One sync job carries at most 250 accepted stock changes. Each needs an owner, a visibility timeout and a bounded retry budget. SQS Standard supplies those capabilities and a dead-letter queue with no broker hosts to patch. At-least-once delivery moves deduplication into PostgreSQL. A transactional outbox removes the gap between committing stock and requesting delivery. Duplicate publishes remain possible if the publisher crashes before recording success.

## ADR 2 · Reserve Kafka for replayable facts

A reporting consumer may eventually need every accepted stock change, while audit must replay the same history from its own offset. At that point publish StockChanged from the outbox, keyed by tenant and SKU, and specify retention, schema evolution and recovery rules. Putting jobs in a Kafka partition today would require an additional strategy for poison messages and delayed retries. A self-hosted buyer could instead justify replacing SQS with RabbitMQ using confirms, consumer acknowledgments, bounded prefetch and dead lettering.

## ADR 3 · Deploy Kubernetes where a platform team already operates it

The demo exercises rolling deployments, workload identity and resource limits on kind and targets EKS. A single wholesaler with two containers and modest traffic is unlikely to recover the cost of cluster upgrades, NAT and on-call support. For that customer, use ECS Fargate with RDS, S3 and SQS. Revisit Kubernetes if the customer's existing cluster and operational ownership reduce the marginal cost. A paid integration remains a sales hypothesis pending customer interviews.
