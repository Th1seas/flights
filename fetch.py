import json, os, sys, datetime, urllib.parse, urllib.request

def load(path, default):
    try:
        with open(path) as f: return json.load(f)
    except FileNotFoundError: return default

def search(leg, key):
    q = dict(engine="google_flights", api_key=key, departure_id=leg["from"], arrival_id=leg["to"],
             outbound_date=leg["date"], type=2, stops=1, currency="GBP", gl="uk", hl="en", deep_search="true")
    url = "https://serpapi.com/search.json?" + urllib.parse.urlencode(q)
    with urllib.request.urlopen(url, timeout=120) as r: return json.load(r)

def main(get=search):
    data = load("data.json", {"flights": {}, "legs": {}})
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes")
    alerts = []
    for leg in load("trip.json", None)["legs"]:
        res = get(leg, os.environ.get("SERPAPI_KEY", ""))
        error = res.get("error", "")
        if error and "any results" not in error: sys.exit("SerpApi: " + error)
        found = [o for o in res.get("best_flights", []) + res.get("other_flights", [])
                 if len(o.get("flights", [])) == 1 and "price" in o]
        data["legs"][leg["name"]] = {"checked": now, "count": len(found),
                                     "insights": res.get("price_insights", {})}
        for o in found:
            f = o["flights"][0]
            d, a = f["departure_airport"], f["arrival_airport"]
            key = f'{leg["date"]} {f.get("flight_number")} {d["id"]}-{a["id"]}'
            rec = data["flights"].setdefault(key, {"history": []})
            rec.update(leg=leg["name"], airline=f.get("airline"), number=f.get("flight_number"),
                       origin=d["id"], dest=a["id"], depart=d["time"], arrive=a["time"])
            old = [p for _, p in rec["history"]]
            if len(old) >= 14 and o["price"] < min(old):
                alerts.append(f'New low £{o["price"]}: {rec["airline"]} {rec["number"]} {d["time"]}')
            rec["history"].append([now, o["price"]])
    with open("data.json", "w") as f: json.dump(data, f)
    with open("alerts.txt", "w") as f: f.write("\n".join(alerts))

if __name__ == "__main__": main()
