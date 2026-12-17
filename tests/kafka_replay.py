"""Run with: KAFKA_BOOTSTRAP=kafka:9092 docker compose --profile kafka up -d --build"""
import subprocess
import time
import uuid
from demo import call, wait

prefix = "k" + uuid.uuid4().hex[:8]

def sql(query):
    out = subprocess.run(["docker", "compose", "exec", "-T", "db", "psql", "-U", "demo", "-d", "suppliersync", "-Atc", query],
                         check=True, capture_output=True, text=True).stdout
    return [line.split("|") for line in out.strip().splitlines()]

def run_import(rows):
    job = call("POST", "/imports")
    call("PUT", job["uploadUrl"], ("sku,quantity,version\n" + "".join(rows)).encode())
    call("POST", f"/imports/{job['id']}/finalize")
    wait(lambda: call("GET", f"/imports/{job['id']}")["status"] == "processed", 120)
    return job["id"]

def audited(group):
    return int(sql(f"SELECT count(*) FROM audit_events WHERE consumer_group='{group}' AND sku LIKE '{prefix}-%'")[0][0])

def check_order(group):
    rows = sql(f"SELECT sku, topic_partition, version FROM audit_events WHERE consumer_group='{group}' AND sku LIKE '{prefix}-%' ORDER BY sku, topic_partition, topic_offset")
    seen = {}
    for sku, partition, version in rows:
        seen.setdefault(sku, []).append((partition, int(version)))
    for sku, events in seen.items():
        assert len({p for p, _ in events}) == 1, (sku, events)
        versions = [v for _, v in events]
        assert versions == sorted(set(versions)), (sku, versions)
    return seen

def main():
    run_import([f"{prefix}-{i},10,2\n" for i in range(500)])
    # Second feed: half newer (v3, applied), half stale (v1, ignored by the version-aware write).
    run_import([f"{prefix}-{i},{20 if i < 250 else 5},{3 if i < 250 else 1}\n" for i in range(500)])
    applied = 500 + 250
    wait(lambda: audited("audit") >= applied, 120)
    time.sleep(2)
    assert audited("audit") == applied, audited("audit")
    live = check_order("audit")
    assert sum(len(v) for v in live.values()) == applied
    assert live[f"{prefix}-0"] and [v for _, v in live[f"{prefix}-0"]] == [2, 3]
    assert [v for _, v in live[f"{prefix}-499"]] == [2]

    group = "replay-" + prefix
    started = time.monotonic()
    container = subprocess.run(["docker", "compose", "--profile", "kafka", "run", "-d", "--no-deps", "-e", "AUDIT_GROUP=" + group, "audit"],
                               check=True, capture_output=True, text=True).stdout.strip().splitlines()[-1]
    try:
        wait(lambda: audited(group) >= applied, 180)
        replay_seconds = time.monotonic() - started
        time.sleep(2)
        assert audited(group) == applied
        check_order(group)
        total = sql(f"SELECT count(*) FROM audit_events WHERE consumer_group='{group}'")[0][0]
    finally:
        subprocess.run(["docker", "rm", "-f", container], capture_output=True)
    print(f"PASS · {applied} applied changes audited once, replay group {group} rebuilt {total} events from offset 0 "
          f"in {replay_seconds:.1f} s (incl. container start), per-SKU versions ordered, stale v1 rows absent")

if __name__ == "__main__":
    main()
