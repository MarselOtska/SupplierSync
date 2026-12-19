# Operating SupplierSync

[Try the browser sandbox](https://marselotska.github.io/SupplierSync/) for a simulated outage. Only the standalone HTML is published on GitHub Pages. The API, database and uploads run in your own environment.

## Local console

Run `docker compose up -d --build` at the repository root. Open [the console](http://localhost:15173/console), choose **Manage suppliers**, save a name and expected interval, then select that supplier before uploading. The dashboard compares the last processed feed with the interval. This is a delivery schedule monitor. It does not retrieve remote files. The history covers the last 50 imports for the workspace. Select a timestamp for progress and rejects. Bars show catalog units after imports, which can differ from delivered units while jobs are pending.

![Inventory dashboard](screenshots/workspace.png)

For a CSV with unfamiliar headings, check the suggested columns and approve the mapping. A workbook uses its first worksheet. The worker recognizes SKU, Supplier SKU, Item Code or Product Code, Quantity, Available, Qty or Stock, and Version, Revision or Rev. Ambiguous workbook aliases fail validation. Standard CSV, XLSX and JSON retain their original bytes in versioned storage.

Text PDFs are reviewed in the browser. Confirm SKU, quantity and version against the source, correct each line and select only verified records. Check every page because columns and text order can be lost. There is no OCR. Review accepts up to 10 pages and 200 extracted lines. Both PDF review and CSV remapping have a 12 MB limit. Only the normalized CSV leaves the browser on approval. Reject positions refer to that generated CSV.

## Workspace access

The [OpenAPI document](http://localhost:15080/openapi/v1.json) and [Scalar explorer](http://localhost:15080/scalar/v1) describe the API. Supply an Authorization header containing `Bearer <workspace key>` for data requests. Compose uses a shared demo key through nginx. Keep the demo proxy local. Before exposing a production console, remove that fallback and restrict documentation, fault controls and access behind your identity provider.

Configure the same `TENANT_KEYS` JSON object on API and worker, mapping tenant names to unique randomly generated secrets. Reserve the default tenant for the demo. Use **Switch workspace** to enter a key for the current browser tab. Leave it empty to return to the demo. Keys identify a workspace, with no individual roles or user audit trail. Use a secret manager and HTTPS. The AWS sample policy grants storage access to the demo prefix only. Extend it explicitly for provisioned tenants.

## WooCommerce pilot

1. Back up a staging store. Install [the companion plugin](../integrations/woocommerce/suppliersync.php) under wp-content/plugins, activate WooCommerce and the plugin, then define `SUPPLIERSYNC_TENANT` in wp-config.php with the exact non-demo workspace name.
2. Enable independent stock management on each existing SKU. Use a dedicated WordPress account with manage_woocommerce and edit_products capabilities. Create an application password and verify HTTPS forwards the Authorization header.
3. Set worker variables `WOO_URL` (HTTPS site root), `WOO_TENANT`, `WOO_USER` and `WOO_APP_PASSWORD`. Recreate the worker. One configured workspace routes to this store. Other workspaces use the simulator. The console fault controls affect the simulator only.
4. Send a test SKU at version 12, repeat it and send version 11. Verify stock in WooCommerce. The plugin checks a per-product version under a database lock. A retry can revisit items already committed in a partially completed batch. Use transactional tables and test other plugins, caching and order handling before any live rollout. Supplier quantities are absolute and require an agreed policy for orders placed between feeds.

## Alerts, migrations and backup

The worker can notify an operator about failed imports or a third failed attempt. Set `SLACK_WEBHOOK` or configure `SMTP_HOST`, `SMTP_PORT` (587 by default), `SMTP_USER`, `SMTP_PASSWORD`, `ALERT_FROM` and `ALERT_TO`. SMTP requires TLS. Destinations are deployment-wide and best effort. Use a private operations channel. External delivery has not been tested.

The API applies the additive [schema upgrade](../src/Api/Operations.cs) under a PostgreSQL transaction lock. Start the new API before upgrading workers. Take a database backup first and retain the corresponding versioned objects. On an idle local stack, run `bash tests/restore.sh` to restore a fresh dump into a temporary database and compare row counts and checksums for imports, jobs, catalog and destination. The script drops only the temporary database. It does not restore S3 versions or queue messages. Run `bash tests/workspaces.sh` to exercise a second ephemeral API and tenant boundaries. That test leaves fixture data under isolation_test.

## Optional scaling

Install KEDA with AWS workload identity and configure trust for the scaler to use the worker role. Set Helm values `keda.enabled=true`, `keda.region`, `keda.importQueueUrl` and `keda.syncQueueUrl` plus `roles.worker`. Both queues can scale the same deployment. The default target is 20 messages per replica, with one to four replicas. Keep capacity within storefront and database limits. The chart was rendered locally. Live scaler behavior requires an AWS rehearsal.

See [measured runs](results.md), [incident recovery](incident.md) and [dependencies](../DEPENDENCIES.md).
