"""Prove finalize pins the uploaded object and a replacement cannot alter a queued import."""
import uuid
from urllib.error import HTTPError
from demo import call, wait
from recovery import sql
from crash import compose

def main():
    key=uuid.uuid4().hex
    target=call("POST","/imports")
    path="/imports/"+target["id"]
    try:
        call("POST",path+"/finalize")
    except HTTPError as e:
        assert e.code==409
    else:
        raise AssertionError("finalized before upload")
    compose("stop","worker")
    try:
        call("PUT",target["uploadUrl"],f"sku,quantity,version\n{key},21,1\ninvalid,-2,7\n".encode())
        call("POST",path+"/finalize")
        call("PUT",target["uploadUrl"],f"sku,quantity,version\n{key},99,2\n".encode())
        call("POST",path+"/finalize")
    finally:
        compose("start","worker")
    def finished():
        s=call("GET",path)
        return s if s["status"]=="processed" and s["pending"]==0 else None
    status=wait(finished)
    assert status["rows"]==2 and status["rejects"]==1
    assert b"3,invalid_record" in call("GET",status["rejectUrl"])
    assert call("GET","/fake/stock/"+key)["quantity"]==21
    assert sql(f"""SELECT count(*) FROM "Jobs" WHERE "Kind"='import' AND "ImportId"='{target["id"]}'""")=="1"
    print("PASS · missing upload rejected, pinned input survived overwrite, repeated finalize deduplicated")
if __name__=="__main__":
    main()
