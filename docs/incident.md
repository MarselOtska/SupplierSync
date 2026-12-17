# Storefront delivery incident

1. Open the SupplierSync operations dashboard. Check oldest unfinished job age, import duration, failed storefront attempts and visible dead letters. The age includes unpublished and dead-lettered work. Queue counts are approximate.
2. Read the import status using its ID. A processed import can still have pending storefront batches. Open Jaeger, select catalog, and follow the trace back to finalize. Use the worker commit log to correlate the import and job IDs. Reject files contain line numbers and reasons.
3. Recover the destination. Locally send an authenticated POST to /fake/fault/healthy. Modes offline, throttle and timeout produce a 503, a 429 and a post-commit timeout respectively. A retry of the same version is safe at this destination. A real adapter with ambiguous write outcomes needs destination idempotency or reconciliation before retry.
4. Watch pending decrease. If a queue reached its five-receive budget, identify the corresponding source queue and fix the cause first. On AWS use StartMessageMoveTask from its matching DLQ, initially at one message per second. On Floci the same command can be run via the init service CLI. Check ListMessageMoveTasks and stop redrive if failures resume. Keep the original job ID.
5. Verify both pending and DLQ depth reach zero. Read a sample of destination quantities and versions. Replay an older version and verify both fields stayed fixed. Record import ID, record count, replicas, fault window, drain duration and any rejects.

## Local redrive command

After resolving the fault, move sync dead letters back to their source queue. Substitute import-dlq for an import incident.

```sh
AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1 \
  aws --endpoint-url http://localhost:14566 sqs start-message-move-task \
  --source-arn arn:aws:sqs:us-east-1:000000000000:sync-dlq \
  --max-number-of-messages-per-second 1
```
