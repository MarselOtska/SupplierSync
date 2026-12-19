#!/usr/bin/env bash
# Run against the idle Compose demo. No data leaves the db container.
set -euo pipefail
docker compose exec -T db bash -se <<'SCRIPT'
set -euo pipefail
target="restore_test_${RANDOM}_$$"
createdb -U demo "$target"
trap 'dropdb -U demo "$target"' EXIT
pg_dump -U demo -Fc suppliersync | pg_restore -U demo --exit-on-error -d "$target"
fingerprint() {
  psql -X -v ON_ERROR_STOP=1 -At -U demo -d "$1" -c '
    SELECT count(*),sum(hashtextextended(row_to_json(s)::text,0)) FROM "Stocks" s;
    SELECT count(*),sum(hashtextextended(row_to_json(i)::text,0)) FROM "Imports" i;
    SELECT count(*),sum(hashtextextended(row_to_json(j)::text,0)) FROM "Jobs" j;
    SELECT count(*),sum(hashtextextended(row_to_json(d)::text,0)) FROM destination d;'
}
before=$(fingerprint suppliersync)
after=$(fingerprint "$target")
test "$before" = "$after"
echo 'Verified restored catalog, imports, jobs and storefront.'
SCRIPT
