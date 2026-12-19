#!/usr/bin/env bash
# Start a disposable second API against local Compose without changing the running API.
set -euo pipefail
name="ss-tenant-test-$$"
token=$(openssl rand -hex 24)
export TENANT_KEYS="{\"isolation_test\":\"$token\"}"
docker compose run -d --rm --no-deps --name "$name" -p 127.0.0.1:15881:8080 api >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
base=http://127.0.0.1:15881
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 "$base/health/ready"
auth="Authorization: Bearer $token"
curl -fsS -X PUT -H "$auth" -H 'Content-Type: application/json' -d '{"name":"Isolation fixture","intervalHours":24}' "$base/suppliers"
curl -fsS -H "$auth" "$base/workspace" | python3 -c 'import json,sys; assert any(s["name"]=="Isolation fixture" for s in json.load(sys.stdin)["suppliers"])'
demo="Authorization: Bearer ${API_TOKEN:-local-demo}"
curl -fsS -H "$demo" "$base/workspace" | python3 -c 'import json,sys; assert not any(s["name"]=="Isolation fixture" for s in json.load(sys.stdin)["suppliers"])'
id=$(curl -fsS -X POST -H "$auth" "$base/imports?supplier=Isolation%20fixture" | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
test "$(curl -s -o /dev/null -w '%{http_code}' -H "$demo" "$base/imports/$id")" = 404
test "$(curl -s -o /dev/null -w '%{http_code}' "$base/workspace")" = 401
echo 'PASS tenant supplier and import isolation'
