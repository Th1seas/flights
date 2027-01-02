"""Trigger one protected daily group at a time; no D1 API token needed."""
import datetime as dt
import hashlib
import hmac
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

URL = "https://flightwatch-private.flightwatch-5a7da9a2.workers.dev/api/internal/daily"
SECRET = os.environ.get("SERPAPI_KEY", "")
def call(verify=False,payload=None):
    if not SECRET:
        raise RuntimeError("SERPAPI_KEY is missing.")
    signature = hmac.new(SECRET.encode(), b"flightwatch-daily-service-v1", hashlib.sha256).hexdigest()
    request = urllib.request.Request(URL, data=json.dumps(payload if payload is not None else {"verify":verify}).encode(), method="POST",
        headers={"Authorization":"Bearer "+signature,"Content-Type":"application/json","User-Agent":"FlightWatch daily job"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=110) as response:
                return json.load(response)
        except urllib.error.HTTPError as ex:
            if ex.code == 409 and attempt < 3:
                time.sleep(8)
                continue
            raise RuntimeError("Private daily job returned HTTP "+str(ex.code)) from None
        except (OSError,ValueError):
            raise RuntimeError("Private daily job connection failed.") from None
    raise RuntimeError("Private daily job is busy.")

def publish_quote():
    path=pathlib.Path(__file__).resolve().parents[1]/"fx-rate.json"
    if not path.exists():return False
    quote=json.loads(path.read_text())
    if not str(quote.get("checked_at","")).startswith(dt.datetime.now(dt.timezone.utc).date().isoformat()):return False
    result=call(payload={"mode":"publish_rate",**quote})
    if result.get("published") is not True:raise RuntimeError("FX quote publication was not confirmed.")
    print("Published same-day Revolut rate; no fare searches made.")
    return True


if __name__ == "__main__":
    try:
        if "--publish-rate" in sys.argv:
            if not publish_quote():sys.exit("No verified current-day Revolut quote to publish.")
        elif "--verify-only" in sys.argv:
            if call(True).get("ready") is not True:
                raise RuntimeError("Private daily service not ready.")
            print("Private daily service authorization verified; no search requested.")
        else:
            checked=searches=issues=charged=0
            charge_known=True
            for _ in range(31):
                result=call()
                checked+=int(result.get("checked",0))
                searches+=int(result.get("searches",0))
                issues+=bool(result.get("issue"))
                if result.get("searches",0) and result.get("charged") is None:charge_known=False
                if isinstance(result.get("charged"),int):charged+=result["charged"]
                if result.get("done"):break
            print(json.dumps({"flights_checked":checked,"searches":searches,"groups_with_issues":issues,"provider_charged":charged if charge_known and not issues else None}))
            if issues:print("::warning::Some watched flights could not be refreshed.")
    except RuntimeError as err:
        sys.exit(str(err))
