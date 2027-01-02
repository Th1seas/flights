"""Private daily refresh; reuse the existing Python fare validation and SerpApi quota."""
import datetime as dt
import json
import os
import pathlib
import re
import sys
import urllib.request
from collections import defaultdict

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from fetch import account, budget_left, search, observations, suspicious


def resolve_database(account_id, token):
    supplied = os.environ.get("CF_DATABASE_ID", "")
    if supplied:
        if not re.fullmatch(r"[a-fA-F0-9-]{36}", supplied):
            raise RuntimeError("Invalid D1 database identifier.")
        return supplied
    # Discover only this app's dedicated database; never guess or print IDs.
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database?name=flightwatch-private"
    req = urllib.request.Request(url, headers={"Authorization":"Bearer "+token})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            result = json.load(response)
        matches = [d["uuid"] for d in result["result"] if d.get("name") == "flightwatch-private"]
        if result.get("success") and len(matches) == 1 and re.fullmatch(r"[a-fA-F0-9-]{36}", matches[0]):
            os.environ["CF_DATABASE_ID"] = matches[0]
            return matches[0]
    except (OSError, ValueError, KeyError, TypeError):
        pass
    raise RuntimeError("Could not locate the dedicated FlightWatch D1 database.") from None


def d1(sql, params=()):
    account_id = os.environ.get("CF_ACCOUNT_ID", "")
    token = os.environ.get("CF_D1_TOKEN", "")
    if not re.fullmatch(r"[a-fA-F0-9]{32}", account_id) or not token:
        raise RuntimeError("D1 credentials are missing or invalid.")
    database_id = resolve_database(account_id, token)
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database/{database_id}/query"
    req = urllib.request.Request(url, data=json.dumps({"sql":sql,"params":list(params)}).encode(),
        headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            result = json.load(response)
        if result.get("success") and result["result"][0].get("success"):
            return result["result"][0]
    except (OSError, ValueError, KeyError, IndexError):
        pass
    raise RuntimeError("D1 request failed; check credentials and database.") from None


def refresh(db=d1, get=search, get_budget=None, now=None):
    now = now or dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    today = now[:10]
    flights = db("SELECT * FROM flights WHERE active=1 AND departure>=? ORDER BY origin,destination,departure,flight_number",(today,))["results"]
    groups = defaultdict(list)
    for flight in flights:
        groups[(flight["origin"],flight["destination"],flight["departure"])].append(flight)
    if len(groups)>6 or len(flights)>30:
        raise RuntimeError("Watchlist exceeds free daily bounds.")
    if not groups:
        return {"searches":0,"ok":0,"review":0,"not_returned":0,"error":0,"budget":0}
    key = os.environ.get("SERPAPI_KEY","")
    if get_budget is None:
        if not key:
            raise RuntimeError("SerpApi credential is missing.")
        get_budget=lambda:budget_left(account(key))
    counts={"searches":0,"ok":0,"review":0,"not_returned":0,"error":0,"budget":0}
    pending=[]
    for group, members in groups.items():
        claim="|".join(group)
        claimed=db("SELECT 1 FROM search_claims WHERE search_key=? AND day=?",(claim,today))["results"]
        if not claimed:
            pending.append((group,members,claim))
    credits=get_budget() if pending else 0
    for (origin,destination,departure),members,claim in pending:
        # Atomic per-day claim prevents duplicate searches from a manual retry.
        claimed=db("INSERT OR IGNORE INTO search_claims(search_key,day) VALUES (?,?)",(claim,today))["meta"]["changes"]
        if not claimed:
            continue
        found={}
        default="budget"
        if credits>0:
            credits-=1
            counts["searches"]+=1
            leg={"name":"private","from":origin,"to":destination,"date":departure}
            try:
                res=get(leg,key)
                err=str(res.get("error","")).lower()
                if err and "any results" not in err:
                    raise RuntimeError("Search error.")
                for price,details in observations(res,leg).values():
                    number="".join(details["number"].upper().split())
                    found[number]=min(price,found.get(number,price))
                default="not_returned"
            except (RuntimeError,ValueError,TypeError,KeyError):
                default="error"
        for f in members:
            price=found.get(f["flight_number"])
            status=default
            if price is not None:
                previous=db("SELECT price FROM observations WHERE flight_id=? AND status='ok' ORDER BY checked_at DESC LIMIT 14",(f["id"],))["results"]
                status="review" if suspicious(price,[p["price"] for p in previous]) else "ok"
            db("INSERT OR IGNORE INTO observations(flight_id,checked_at,day,status,price,detail) VALUES (?,?,?,?,?,?)",
               (f["id"],now,today,status,price,None))
            counts[status]+=1
    return counts


if __name__=="__main__":
    try:
        counts=refresh()
        # Log counts only: no routes, dates, flight numbers, quotes or credentials.
        print(json.dumps(counts))
        if counts["error"] or counts["budget"]:
            print("::warning::Some watched flights could not be refreshed.")
    except RuntimeError as err:
        sys.exit(str(err))
