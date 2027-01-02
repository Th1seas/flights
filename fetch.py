"""One daily check of configured flight legs. Raw observations are preserved."""
import datetime as dt
import json
import math
import os
import statistics
import sys
import urllib.parse
import urllib.request

MONTHLY_CAP = 200
REVIEW_ABOVE_GBP = 2000


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(path, value):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(value, f)
    os.replace(tmp, path)


def request(endpoint, params):
    # Avoid logging exception URLs, which could contain the API secret.
    try:
        with urllib.request.urlopen(
            "https://serpapi.com/" + endpoint + "?" + urllib.parse.urlencode(params),
            timeout=90,
        ) as response:
            return json.load(response)
    except (OSError, ValueError):
        raise RuntimeError("SerpApi request failed; check account and network.") from None


def account(key):
    return request("account.json", {"api_key": key})


def budget_left(info):
    """Fail closed if we cannot establish remaining free credit."""
    try:
        if float(info["plan_monthly_price"]) != 0:
            raise ValueError
        return max(0, min(MONTHLY_CAP - int(info["this_month_usage"]),
                          int(info["plan_searches_left"])))
    except (KeyError, TypeError, ValueError):
        raise RuntimeError("Cannot verify a free SerpApi plan and quota.") from None


def search(leg, key):
    return request("search.json", dict(
        engine="google_flights", api_key=key, departure_id=leg["from"],
        arrival_id=leg["to"], outbound_date=leg["date"], type=2, stops=1,
        currency="GBP", gl="uk", hl="en", deep_search="true"))


def valid_price(price):
    return (isinstance(price, (int, float)) and not isinstance(price, bool)
            and math.isfinite(price) and price > 0)


def suspicious(price, accepted):
    """Flag, rather than discard, implausible prices; never treat them as verified."""
    if not valid_price(price) or price >= REVIEW_ABOVE_GBP:
        return True
    if accepted:
        baseline = statistics.median(accepted[-14:])
        return price > 5 * baseline and price - baseline > 300
    return False


def classify(history):
    accepted, review = [], []
    for timestamp, price in history:
        if suspicious(price, [p for _, p in accepted]):
            review.append([timestamp, price])
        else:
            accepted.append([timestamp, price])
    return accepted, review


def observations(response, leg):
    found = {}
    for option in response.get("best_flights", []) + response.get("other_flights", []):
        flights = option.get("flights", [])
        price = option.get("price")
        if len(flights) != 1 or not valid_price(price):
            continue
        f = flights[0]
        d, a = f.get("departure_airport", {}), f.get("arrival_airport", {})
        if not (f.get("flight_number") and d.get("id") and a.get("id")
                and d.get("time") and a.get("time")
                and d["id"] in leg["from"].split(",")
                and a["id"] in leg["to"].split(",")
                and d["time"].startswith(leg["date"])):
            continue
        key = f'{leg["date"]} {f["flight_number"]} {d["id"]}-{a["id"]}'
        # The same flight may appear in multiple fare offers. Keep cheapest quoted fare.
        if key not in found or price < found[key][0]:
            found[key] = (price, dict(leg=leg["name"], airline=f.get("airline"),
                number=f["flight_number"], origin=d["id"], dest=a["id"],
                depart=d["time"], arrive=a["time"]))
    return found


def update(data, legs, get, credits, now, key):
    alerts, failures = [], []
    today = now[:10]
    for leg in legs:
        name = leg["name"]
        info = data["legs"].setdefault(name, {})
        if leg["date"] < today:
            continue
        if info.get("checked", "")[:10] == today:
            continue
        if credits <= 0:
            failures.append("Free search budget reached.")
            break
        credits -= 1
        try:
            res = get(leg, key)
            # Known no-results responses are not transport or account failures.
            error = str(res.get("error", ""))
            if error and "any results" not in error.lower():
                raise RuntimeError("SerpApi returned a search error.")
            found = observations(res, leg)
        except (RuntimeError, ValueError, TypeError, KeyError):
            info["attempted"] = now
            info["error"] = "Price check failed. Previous fares are not current."
            failures.append("Price check failed for a configured leg.")
            continue
        data["legs"][name] = dict(checked=now, count=len(found),
                                 insights=res.get("price_insights") or {})
        for flight_key, (price, details) in found.items():
            rec = data["flights"].setdefault(flight_key, {"history": []})
            rec.update(details)
            accepted, _ = classify(rec["history"])
            if not suspicious(price, [p for _, p in accepted]):
                old = [p for _, p in accepted]
                unique_days = {t[:10] for t, _ in accepted}
                if len(unique_days) >= 14 and price < min(old):
                    alerts.append(f'New low £{price}: {details["airline"]} {details["number"]}')
            rec["history"].append([now, price])
    for rec in data["flights"].values():
        rec["usable_history"], rec["review_history"] = classify(rec["history"])
    return alerts, failures


def main():
    key = os.environ.get("SERPAPI_KEY", "")
    if not key:
        sys.exit("SERPAPI_KEY is missing.")
    data = load("data.json", {"flights": {}, "legs": {}})
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes")
    legs = load("trip.json", {"legs": []})["legs"]
    pending = [leg for leg in legs if leg["date"] >= now[:10]
               and data["legs"].get(leg["name"], {}).get("checked", "")[:10] != now[:10]]
    try:
        credits = budget_left(account(key)) if pending else 0
    except RuntimeError as err:
        sys.exit(str(err))
    alerts, failures = update(data, legs, search, credits, now, key)
    save("data.json", data)
    with open("alerts.txt", "w") as f:
        f.write("\n".join(alerts))
    with open("check-status.txt", "w") as f:
        f.write("\n".join(failures))
    if failures:
        print("Some prices could not be refreshed; saved successful checks.")


if __name__ == "__main__":
    main()
