"""Run against Compose, or set API_URL and API_TOKEN for a deployed smoke run."""
import json
import os
import sys
import time
import uuid
from urllib.error import URLError
from urllib.request import Request, urlopen

base = os.getenv("API_URL", "http://localhost:15080")
token = os.getenv("API_TOKEN", "local-demo")
prefix = uuid.uuid4().hex[:10]
size = int(sys.argv[1]) if len(sys.argv) > 1 else 20000

def call(method, path, body=None):
    local = path.startswith("/")
    headers = {"Authorization": "Bearer " + token} if local else {}
    if isinstance(body, list):
        headers["Content-Type"] = "application/json"
        body = json.dumps(body).encode()
    req = Request(base + path if local else path, data=body, headers=headers, method=method)
    with urlopen(req, timeout=20) as r:
        data = r.read()
        return json.loads(data) if data and local else data

def stock(n, version):
    return {"tenant": os.getenv("TENANT","demo"), "sku": f"{prefix}-{n}", "quantity": version, "version": version}

def wait(fn, timeout=300):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        result = fn()
        if result:
            return result
        time.sleep(.2)
    raise TimeoutError(fn)

def main():
    def ready():
        try:
            call("GET","/health/ready")
            return True
        except (URLError, ConnectionError):
            return False
    wait(ready)
    started = time.monotonic()
    target = call("POST", "/imports")
    url = "/imports/" + target["id"]
    csv = "sku,quantity,version\n" + "".join(f"{prefix}-{n},12,12\n" for n in range(size)) + "invalid,-1,abc\n"
    call("PUT", target["uploadUrl"], csv.encode())
    call("POST", url + "/finalize")
    call("POST", url + "/finalize")
    def status():
        return call("GET",url)
    if size > 250:
        wait(lambda: status()["delivered"] > 0)
    call("POST","/fake/fault/offline")
    try:
        wait(lambda: status()["status"] == "processed")
        before = status()
        assert before["rejects"] == 1 and before["rows"] == size+1, before
        assert b"invalid_record" in call("GET",before["rejectUrl"])
        time.sleep(3)
    finally:
        recovered = time.monotonic()
        call("POST","/fake/fault/healthy")
    wait(lambda: status()["pending"] == 0)
    recovery = time.monotonic()-recovered
    for version in [12,11]:
        call("PUT","/fake/stock",[stock(0,version)])
    stored = call("GET","/fake/stock/"+stock(0,12)["sku"])
    assert stored["version"] == stored["quantity"] == 12, stored
    print(json.dumps(dict(import_id=target["id"], records=size, replicas=1, pending_at_outage=before["pending"],
                          delivered_at_outage=before["delivered"], recovery_seconds=round(recovery,2), elapsed_seconds=round(time.monotonic()-started,2))))
if __name__ == "__main__":
    main()
