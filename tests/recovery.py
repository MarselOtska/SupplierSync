"""Compose-only integration scenarios. Run with the demo idle."""
import os
import subprocess
import time
import uuid
from demo import call, wait

def run(*args):
    return subprocess.check_output(args,text=True).strip()

def sql(query):
    return run("docker","compose","exec","-T","db","psql","-U","demo","-Atc",query,"suppliersync")

endpoint = "http://localhost:14566"
os.environ.update(AWS_ACCESS_KEY_ID="test",AWS_SECRET_ACCESS_KEY="test",AWS_DEFAULT_REGION="us-east-1")
def aws(*args):
    return run("aws","--endpoint-url",endpoint,"sqs",*args)

def submit(sku, version):
    target=call("POST","/imports")
    call("PUT",target["uploadUrl"],f"sku,quantity,version\n{sku},{version},{version}\n".encode())
    path="/imports/"+target["id"]
    call("POST",path+"/finalize")
    wait(lambda:call("GET",path)["status"]=="processed")
    return target["id"],path

def main():
    sku=uuid.uuid4().hex
    # Destination commits before the client times out. Then SQS retries the ID.
    call("POST","/fake/fault/timeout")
    try:
        first,path=submit(sku,12)
        wait(lambda:sql(f"SELECT version FROM destination WHERE sku='{sku}'")=="12")
        time.sleep(6)
    finally:
        call("POST","/fake/fault/healthy")
    wait(lambda:call("GET",path)["pending"]==0)
    _,older=submit(sku,11)
    assert call("GET",older)["pending"]==0
    assert call("GET","/fake/stock/"+sku)["version"]==12
    for kind in ["import","sync"]:
        job=sql(f"""SELECT "Id" FROM "Jobs" WHERE "Kind"='{kind}' AND "ImportId"='{first}'""")
        aws("send-message","--queue-url",endpoint+"/000000000000/"+kind,"--message-body",job)
    call("POST","/fake/fault/throttle")
    try:
        _,blocked=submit(sku,13)
        dlq=endpoint+"/000000000000/sync-dlq"
        wait(lambda:int(aws("get-queue-attributes","--queue-url",dlq,"--attribute-names","ApproximateNumberOfMessages","--query","Attributes.ApproximateNumberOfMessages","--output","text"))>0,180)
    finally:
        call("POST","/fake/fault/healthy")
    aws("start-message-move-task","--source-arn","arn:aws:sqs:us-east-1:000000000000:sync-dlq","--max-number-of-messages-per-second","1")
    wait(lambda:call("GET",blocked)["pending"]==0)
    assert call("GET","/fake/stock/"+sku)["version"]==13
    assert sql(f"""SELECT count(*) FROM "Jobs" WHERE "ImportId"='{first}'""")=="2"
    print("PASS · duplicate import and sync IDs, stale feed, timeout after commit, 429, DLQ and redrive")
if __name__=="__main__":
    main()
