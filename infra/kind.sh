#!/usr/bin/env bash
# Reuse the Compose data plane. Only the dedicated cluster is changed.
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECONFIG="${KUBECONFIG_SUPPLIERSYNC:-$PWD/infra/.kind-kubeconfig}"
cluster=suppliersync
if [[ "${SKIP_BUILD:-0}" == 1 ]]; then
  docker compose up -d --no-build
else
  docker compose up -d --build
fi
docker compose stop worker
if ! kind get clusters | grep -qx "$cluster"; then
  kind create cluster --name "$cluster" --kubeconfig "$KUBECONFIG"
fi
kind export kubeconfig --name "$cluster" --kubeconfig "$KUBECONFIG"
kind load docker-image suppliersync-api:latest suppliersync-worker:latest --name "$cluster"
network=suppliersync_default
node="$cluster-control-plane"
if ! docker network inspect "$network" --format '{{range .Containers}}{{println .Name}}{{end}}' | grep -qx "$node"; then
  docker network connect "$network" "$node"
fi
ip() { docker inspect --format '{{(index .NetworkSettings.Networks "suppliersync_default").IPAddress}}' "$(docker compose ps -q "$1")"; }
kubectl create namespace suppliersync --dry-run=client -o yaml | kubectl apply -f -
floci="http://$(ip floci):4566"
kubectl -n suppliersync create secret generic suppliersync-env --dry-run=client -o yaml \
 --from-literal="DATABASE=Host=$(ip db);Database=suppliersync;Username=demo;Password=demo" \
 --from-literal="AWS_ENDPOINT=$floci" --from-literal=PUBLIC_AWS_ENDPOINT=http://localhost:14566 \
 --from-literal=AWS_ACCESS_KEY_ID=test --from-literal=AWS_SECRET_ACCESS_KEY=test --from-literal=AWS_REGION=us-east-1 \
 --from-literal=BUCKET=supplier-feeds --from-literal="IMPORT_QUEUE=$floci/000000000000/import" \
 --from-literal="SYNC_QUEUE=$floci/000000000000/sync" --from-literal=API_TOKEN=local-demo --from-literal=TENANT=demo \
 --from-literal=STOREFRONT=http://suppliersync-api:8080 --from-literal="OTEL_EXPORTER_OTLP_ENDPOINT=http://$(ip collector):4317" | kubectl apply -f -
helm upgrade --install suppliersync infra/chart -n suppliersync --wait --timeout 4m
