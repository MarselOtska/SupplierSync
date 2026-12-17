"""Prove a redelivered import survives exit between commit and SQS delete."""
import time
import subprocess
import uuid
from demo import call, wait
from recovery import aws, endpoint, sql

def compose(*args):
    subprocess.run(["docker","compose",*args],check=True)

def main():
    wait(lambda:sql('SELECT count(*) FROM "Jobs" WHERE NOT "Done"')=="0",240)
    compose("stop","worker")
    time.sleep(6)  # Let the emulator finish any outstanding five-second long poll.
    name="suppliersync-crash-"+uuid.uuid4().hex[:8]
    try:
        compose("run","-d","--no-deps","--name",name,"-e","CRASH_AFTER_JOB=import","worker")
        target=call("POST","/imports")
        sku=uuid.uuid4().hex
        call("PUT",target["uploadUrl"],f"sku,quantity,version\n{sku},8,3\n".encode())
        path="/imports/"+target["id"]
        call("POST",path+"/finalize")
        code=subprocess.check_output(["docker","wait",name],timeout=200,text=True).strip()
        assert code=="73",code
        # The receipt is still in flight. SQS redelivers after its visibility timeout.
        assert sql(f"""SELECT "Done" FROM "Jobs" WHERE "Kind"='import' AND "ImportId"='{target["id"]}'""")=="t"
    finally:
        subprocess.run(["docker","rm","-f",name],check=False)
        compose("up","-d","--no-deps","worker")
    wait(lambda:call("GET",path)["pending"]==0)
    def queue_empty():
        counts=aws("get-queue-attributes","--queue-url",endpoint+"/000000000000/import",
                   "--attribute-names","ApproximateNumberOfMessages","ApproximateNumberOfMessagesNotVisible",
                   "--query","Attributes.*","--output","text")
        return len(counts.split())==2 and all(int(x)==0 for x in counts.split())
    wait(queue_empty,180)
    assert sql(f"""SELECT count(*) FROM "Jobs" WHERE "ImportId"='{target["id"]}'""")=="2"
    assert call("GET","/fake/stock/"+sku)["version"]==3
    print("PASS · process exited 73 after commit, original receipt redelivered, one sync job persisted")
if __name__=="__main__":
    main()
