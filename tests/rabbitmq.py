"""Run with: TRANSPORT=rabbitmq docker compose --profile rabbitmq up -d --build"""
import base64
import json
import subprocess
import time
import uuid
from urllib.request import Request, urlopen
from demo import call, wait

admin = "http://localhost:15672/api"
auth = "Basic " + base64.b64encode(b"demo:demo").decode()

def mgmt(method, path, body=None):
    req = Request(admin + path, data=json.dumps(body).encode() if body else None, method=method,
                  headers={"Authorization": auth, "Content-Type": "application/json"})
    with urlopen(req, timeout=10) as r:
        return json.loads(r.read() or b"null")

def main():
    transport = subprocess.run(["docker", "compose", "exec", "-T", "worker", "printenv", "TRANSPORT"], capture_output=True, text=True).stdout.strip()
    assert transport == "rabbitmq", "worker is not on the RabbitMQ profile"
    wait(lambda: len(mgmt("GET", "/consumers")) >= 2, 60)
    prefetch = sorted({c["prefetch_count"] for c in mgmt("GET", "/consumers")})
    args = mgmt("GET", "/queues/%2F/import")["arguments"]
    assert args["x-queue-type"] == "quorum" and args["x-dead-letter-routing-key"] == "import-dlq", args

    prefix = "r" + uuid.uuid4().hex[:8]
    started = time.monotonic()
    job = call("POST", "/imports")
    call("PUT", job["uploadUrl"], ("sku,quantity,version\n" + "".join(f"{prefix}-{i},3,4\n" for i in range(2000))).encode())
    call("POST", f"/imports/{job['id']}/finalize")
    def drained():
        s = call("GET", f"/imports/{job['id']}")
        return s if s["status"] == "processed" and s["pending"] == 0 else None
    status = wait(drained, 180)
    elapsed = time.monotonic() - started
    assert status["rows"] == 2000 and status["delivered"] == 8, status
    assert call("GET", f"/fake/stock/{prefix}-1999")["version"] == 4

    # A job ID with no outbox row fails on every delivery and must land in the DLQ, not loop forever.
    before = mgmt("GET", "/queues/%2F/import-dlq")["messages"]
    poison = str(uuid.uuid4())
    sent = time.monotonic()
    assert mgmt("POST", "/exchanges/%2F/amq.default/publish", {"properties": {"delivery_mode": 2}, "routing_key": "import", "payload": poison, "payload_encoding": "string"})["routed"]
    wait(lambda: mgmt("GET", "/queues/%2F/import-dlq")["messages"] > before, 120)
    to_dlq = time.monotonic() - sent
    attempts = subprocess.run(["docker", "compose", "logs", "--since", "3m", "worker"], capture_output=True, text=True).stdout.count(poison)
    got = mgmt("POST", "/queues/%2F/import-dlq/get", {"count": 50, "ackmode": "ack_requeue_true", "encoding": "auto"})
    assert any(m["payload"] == poison for m in got), "poisoned job not in import-dlq"
    print(f"PASS · RabbitMQ transport: 2,000 rows, 8 batches delivered in {elapsed:.1f} s; poisoned job dead-lettered "
          f"after {attempts} logged failed attempts in {to_dlq:.1f} s; prefetch {prefetch}; quorum queues with DLX", job["id"])

if __name__ == "__main__":
    main()
