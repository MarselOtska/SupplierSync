# Three-minute failure and recovery walkthrough

**0:00–0:35 · Accept the feed.** Start tests/demo.py on the running stack. Show the import ID, its raw object version and the import job. Explain the single commit at finalize and the ten-minute upload URL.

**0:35–1:15 · Follow the outage.** Open Grafana's SupplierSync operations dashboard, then use Jaeger's catalog service with an import_id tag. Select a failing sync span. Follow its parent to the import consumer and API finalize request. The import can finish parsing while delivery remains pending. The report lists the invalid row by number.

**1:15–2:05 · Recover the backlog.** The script switches the fake storefront back to healthy. Watch pending reach zero and note the measured drain time. For a sustained outage use tests/recovery.py to demonstrate five receives followed by rate-limited DLQ redrive. A post-commit timeout produces the same retry without applying a stock change twice.

**2:05–2:40 · Challenge the ordering.** Read the test SKU, send version 12 again and version 11 last. Read the stored version and quantity. The conditional write at the storefront protects concurrent and reordered HTTP completions.

**2:40–3:00 · Explain the trade-off.** One worker replica has a dedicated import and sync loop. Growing the sync consumer pool raises downstream pressure. Show the queue-age graph and throttles before proposing more replicas. Cite the observed result with its dataset, emulator, batch size and worker count.
