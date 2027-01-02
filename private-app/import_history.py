"""One-time optional migration of matching legacy flights, after private watchlist is configured."""
import json
from pathlib import Path
from refresh import d1
from fetch import classify

def migrate(data, db=d1):
    active=db("SELECT id,origin,destination,departure,flight_number FROM flights WHERE active=1")["results"]
    index={(f["origin"],f["destination"],f["departure"],f["flight_number"]):f["id"] for f in active}
    count=0
    for old in data.get("flights",{}).values():
        key=(old["origin"],old["dest"],old["depart"][:10],"".join(old["number"].upper().split()))
        if key not in index:
            continue
        good,bad=classify(old.get("history",[]))
        daily={}
        for timestamp,price in sorted(good+bad):
            daily[timestamp[:10]]=(timestamp,price,"review" if [timestamp,price] in bad else "ok")
        for day,(timestamp,price,status) in daily.items():
            r=db("INSERT OR IGNORE INTO observations(flight_id,checked_at,day,status,price,detail) VALUES(?,?,?,?,?,?)",
                 (index[key],timestamp,day,status,price,"legacy daily sample"))
            count+=r["meta"]["changes"]
    return count

if __name__=="__main__":
    path=Path(__file__).resolve().parents[1]/"data.json"
    print("Imported historical daily observations:",migrate(json.loads(path.read_text())))
