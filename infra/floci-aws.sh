#!/usr/bin/env bash
# Rehearse infra/aws against Floci instead of a real AWS account.
#   infra/floci-aws.sh up        start Floci with Docker access, apply, deploy, smoke test
#   infra/floci-aws.sh apply | deploy | smoke | destroy | output
# State lives in infra/aws/.floci, never next to real AWS state.
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$root")
work="$root/aws/.floci"
kube="$work/eks.kubeconfig"
name=suppliersync-demo
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
aws_() { aws --endpoint-url http://localhost:14566 "$@"; }
vars=(-var cluster_version=1.33 -var operator_cidr=203.0.113.10/32)

tf() {
  mkdir -p "$work"
  cp "$root/aws/main.tf" "$root/aws/floci/provider_override.tf" "$work/"
  [ -d "$work/.terraform" ] || tofu -chdir="$work" init -input=false >/dev/null
  tofu -chdir="$work" "$@"
}
out() { tf output -raw "$1"; }

floci_up() {
  # EKS (k3s), RDS and the ECR registry run as containers Floci starts itself.
  docker compose -f "$repo/compose.yaml" -f "$repo/compose.floci-docker.yaml" up -d --wait db floci collector
}

deploy() {
  # Floci's k3s does not accept aws eks get-token, so use the cluster's admin kubeconfig.
  docker exec "floci-aws-eks-$name" cat /etc/rancher/k3s/k3s.yaml \
    | sed "s#https://127.0.0.1:6443#$(aws_ eks describe-cluster --name $name --query cluster.endpoint --output text)#" > "$kube"
  export KUBECONFIG="$kube"
  kubectl wait --for=condition=Ready node --all --timeout=120s
  # Docker only allows plain HTTP to loopback registries, so push to Floci's backing
  # registry directly. ECR then lists the image and k3s pulls the ECR URI through Floci.
  for app in api worker; do
    local tag="127.0.0.1:5100/000000000000/us-east-1/$name/$app:demo"
    docker tag "suppliersync-$app:latest" "$tag"
    docker push -q "$tag" >/dev/null
  done
  aws_ ecr describe-images --repository-name "$name/worker" --query 'imageDetails[0].imageTags' --output text
  local floci_ip db_secret db_host db_port pass ecr
  floci_ip=$(docker inspect -f '{{(index .NetworkSettings.Networks "suppliersync_default").IPAddress}}' "$(docker compose -f "$repo/compose.yaml" ps -q floci)")
  collector_ip=$(docker inspect -f '{{(index .NetworkSettings.Networks "suppliersync_default").IPAddress}}' "$(docker compose -f "$repo/compose.yaml" ps -q collector)")
  db_secret=$(aws_ rds describe-db-instances --db-instance-identifier $name --query 'DBInstances[0].MasterUserSecret.SecretArn' --output text)
  pass=$(aws_ secretsmanager get-secret-value --secret-id "$db_secret" --query SecretString --output text | python3 -c 'import json,sys;print(json.load(sys.stdin)["password"])')
  db_host=$(out database_endpoint)
  db_port=$(aws_ rds describe-db-instances --db-instance-identifier $name --query 'DBInstances[0].Endpoint.Port' --output text)
  ecr="000000000000.dkr.ecr.us-east-1.amazonaws.com/$name"
  local floci="http://$floci_ip:4566"
  kubectl create namespace suppliersync --dry-run=client -o yaml | kubectl apply -f -
  kubectl -n suppliersync create secret generic suppliersync-env --dry-run=client -o yaml \
    --from-literal="DATABASE=Host=$db_host;Port=$db_port;Database=suppliersync;Username=supplieradmin;Password=$pass" \
    --from-literal="AWS_ENDPOINT=$floci" --from-literal=PUBLIC_AWS_ENDPOINT=http://localhost:14566 \
    --from-literal=AWS_ACCESS_KEY_ID=test --from-literal=AWS_SECRET_ACCESS_KEY=test --from-literal=AWS_REGION=us-east-1 \
    --from-literal="BUCKET=$(out bucket)" \
    --from-literal="IMPORT_QUEUE=$floci/000000000000/$name-import" --from-literal="SYNC_QUEUE=$floci/000000000000/$name-sync" \
    --from-literal=API_TOKEN=local-demo --from-literal=TENANT=demo --from-literal=STOREFRONT=http://suppliersync-api:8080 \
    --from-literal="OTEL_EXPORTER_OTLP_ENDPOINT=http://$collector_ip:4317" | kubectl apply -f -
  helm upgrade --install suppliersync "$root/chart" -n suppliersync --wait --timeout 5m \
    --set apiImage="$ecr/api:demo" --set workerImage="$ecr/worker:demo" \
    --set roles.api="$(aws_ iam get-role --role-name $name-api --query Role.Arn --output text)" \
    --set roles.worker="$(aws_ iam get-role --role-name $name-worker --query Role.Arn --output text)"
  kubectl -n suppliersync get pods -o wide
}

smoke() {
  export KUBECONFIG="$kube"
  kubectl -n suppliersync port-forward service/suppliersync-api 15082:8080 >/dev/null 2>&1 &
  local pf=$!
  trap 'kill $pf 2>/dev/null' RETURN
  sleep 3
  (cd "$repo/tests" && API_URL=http://localhost:15082 python3 - <<'PY'
import uuid
from demo import call, wait
p = uuid.uuid4().hex[:8]
job = call("POST", "/imports")
path = "/imports/" + job["id"]
body = "sku,quantity,version\n" + "".join(f"{p}-{i},5,3\n" for i in range(1000)) + "bad,-1,1\n"
call("PUT", job["uploadUrl"], body.encode())
call("POST", path + "/finalize")
def done():
    s = call("GET", path)
    return s if s["status"] == "processed" and s["pending"] == 0 else None
s = wait(done, 300)
assert s["rows"] == 1001 and s["rejects"] == 1, s
assert call("GET", f"/fake/stock/{p}-999")["version"] == 3
print("PASS Floci EKS smoke:", job["id"], s)
PY
  )
}

case "${1:-up}" in
  up)      floci_up; tf apply -auto-approve -input=false "${vars[@]}"; deploy; smoke ;;
  apply)   floci_up; tf apply -auto-approve -input=false "${vars[@]}" ;;
  deploy)  deploy ;;
  smoke)   smoke ;;
  destroy) floci_up; aws_ ecr get-login-password >/dev/null  # wakes the registry so repository deletes succeed
           # Floci may finish deleting the VPC after the provider's waiter stalls; if so,
           # interrupt and rerun destroy, which then settles state with no changes.
           tf destroy -auto-approve -input=false "${vars[@]}" ;;
  output)  tf output -json ;;
  *)       echo "usage: $0 up|apply|deploy|smoke|destroy|output" >&2; exit 2 ;;
esac
