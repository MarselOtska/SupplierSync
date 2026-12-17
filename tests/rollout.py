"""Run after infra/kind.sh, with port-forward and KUBECONFIG set for suppliersync."""
import os
import subprocess
import uuid
from demo import call, wait

assert os.getenv("API_URL"),"Set API_URL to the kind API port-forward"
ns=["kubectl","--context","kind-suppliersync","-n","suppliersync"]
prefix=uuid.uuid4().hex[:8]
def main():
    job=call("POST","/imports")
    path="/imports/"+job["id"]
    body="sku,quantity,version\n"+"".join(f"{prefix}-{i},4,7\n" for i in range(20000))
    call("PUT",job["uploadUrl"],body.encode())
    call("POST",path+"/finalize")
    wait(lambda:call("GET",path)["rows"]>0)
    subprocess.run(ns+["rollout","restart","deployment/suppliersync-worker"],check=True)
    subprocess.run(ns+["rollout","status","deployment/suppliersync-worker","--timeout=180s"],check=True)
    def drained():
        status=call("GET",path)
        return status if status["status"]=="processed" and status["pending"]==0 else None
    status=wait(drained,300)
    assert status["rows"]==20000 and status["rejects"]==0 and status["delivered"]==80,status
    assert call("GET","/fake/stock/"+prefix+"-19999")["version"]==7
    print("PASS · kind rolling deployment with 20,000 stock records and 80 delivered batches", job["id"])
if __name__=="__main__":
    main()
