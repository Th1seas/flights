"""Provision FlightWatch on Workers Free without Cloudflare Zero Trust.

Invoked only by the explicit deployment workflow. Never prints secrets, database
identifiers, API response bodies, personal trips, or session cookies.
"""
import datetime as dt
import hashlib
import hmac
import json
import os
import pathlib
import re
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
NAME = "flightwatch-private"
BASE = "https://api.cloudflare.com/client/v4"
TOKEN = os.environ.get("CF_DEPLOY_TOKEN", "")
ACCOUNT = os.environ.get("CF_ACCOUNT_ID", "")
PASSWORD = os.environ.get("FLIGHTWATCH_PASSWORD", "")
SERPAPI = os.environ.get("SERPAPI_KEY", "")


class ApiFailure(Exception):
    def __init__(self, status, codes):
        self.status, self.codes = status, codes


def api(method, path, payload=None, data=None, content_type="application/json"):
    if payload is not None:
        data = json.dumps(payload).encode()
    req = urllib.request.Request(BASE + "/accounts/" + ACCOUNT + path, data=data,
        headers={"Authorization": "Bearer " + TOKEN, "Content-Type": content_type}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.load(resp)
    except urllib.error.HTTPError as ex:
        try:
            errors = json.load(ex).get("errors", [])
            codes = [x["code"] for x in errors if isinstance(x.get("code"), int)]
            hints = set()
            for item in errors:
                msg = str(item.get("message", "")).lower()
                for hint in ("module", "entrypoint", "binding", "ratelimit", "rate limit", "syntax", "compatibility", "script", "missing", "filename", "invalid", "unsupported", "metadata", "dashboard.mjs", "auth.mjs", "worker.mjs", "not found", "multipart"):
                    if hint in msg:
                        hints.add(hint)
            if hints:
                print("Cloudflare error category: " + ", ".join(sorted(hints)))
        except Exception:
            codes = []
        raise ApiFailure(ex.code, codes) from None
    if not body.get("success"):
        raise ApiFailure(0, [x["code"] for x in body.get("errors", []) if isinstance(x.get("code"), int)])
    return body.get("result")


def multipart(metadata, paths):
    boundary = "fw" + secrets.token_hex(16)
    pieces = []
    def add(name, mime, content):
        pieces.extend([("--" + boundary + "\r\n").encode(),
          ('Content-Disposition: form-data; name="' + name + '"' + ('; filename="' + name + '"' if name != 'metadata' else '') + '\r\nContent-Type: ' + mime + "\r\n\r\n").encode(), content, b"\r\n"])
    add("metadata", "application/json", json.dumps(metadata).encode())
    for path in paths:
        add(path, "application/javascript+module", (ROOT / path).read_bytes())
    pieces.append(("--" + boundary + "--\r\n").encode())
    return b"".join(pieces), "multipart/form-data; boundary=" + boundary


def http(url, method="GET", data=None, headers=None):
    req = urllib.request.Request(url, data=data, method=method,
        headers={"User-Agent": "FlightWatch deployment smoke test", **(headers or {})})
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=110) as res:
            return res.status, res.headers, res.read(500000)
    except urllib.error.HTTPError as ex:
        return ex.code, ex.headers, ex.read(500000)
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, {}, b""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main():
    if not TOKEN or not re.fullmatch(r"[a-fA-F0-9]{32}", ACCOUNT):
        sys.exit("Cloudflare setup secrets are missing or invalid.")
    if not 24 <= len(PASSWORD) <= 512:
        sys.exit("FLIGHTWATCH_PASSWORD is missing or shorter than 24 characters.")
    if not SERPAPI:
        sys.exit("SERPAPI_KEY is missing; discovery cannot be deployed.")
    # Only create a workers.dev subdomain if this account does not already have one.
    try:
        subdomain = api("GET", "/workers/subdomain")["subdomain"]
    except ApiFailure as ex:
        if ex.status != 404 or 10007 not in ex.codes:
            raise
        subdomain = api("PUT", "/workers/subdomain", {"subdomain": "flightwatch-" + secrets.token_hex(4)})["subdomain"]
    if not re.fullmatch(r"[a-z0-9-]+", subdomain):
        sys.exit("Unexpected workers.dev subdomain; stopped.")
    print("Workers subdomain ready.")

    databases = api("GET", "/d1/database?name=" + NAME)
    matches = [d for d in databases if d.get("name") == NAME]
    if len(matches) > 1:
        sys.exit("More than one matching D1 database; stopped.")
    if matches:
        database_id = matches[0]["uuid"]
    else:
        database_id = api("POST", "/d1/database", {"name": NAME})["uuid"]
    if not re.fullmatch(r"[a-fA-F0-9-]{36}", database_id):
        sys.exit("Unexpected database identifier; stopped.")
    # Schema is additive, idempotent and contains no personal data.
    for sql in (ROOT / "schema.sql").read_text().split(";"):
        if sql.strip():
            result = api("POST", "/d1/database/" + database_id + "/query", {"sql": sql.strip()})
            if not all(row.get("success") for row in result):
                sys.exit("Database schema could not be verified.")
    print("D1 database and schema ready.")

    # Never overwrite an unrelated Worker. Our deployment carries its own marker tag.
    scripts = api("GET", "/workers/scripts")
    existing = [s for s in scripts if s.get("id") == NAME or s.get("name") == NAME]
    if existing and "flightwatch-dedicated-v2" not in (existing[0].get("tags") or []):
        sys.exit("A Worker with that name already exists without the project marker; stopped.")
    metadata = {
        "main_module": "worker.mjs",
        "compatibility_date": "2026-12-01",
        "tags": ["flightwatch-dedicated-v2"],
        "bindings": [
            {"type": "d1", "name": "DB", "id": database_id},
            {"type": "secret_text", "name": "FLIGHTWATCH_PASSWORD", "text": PASSWORD},
            {"type": "secret_text", "name": "SERPAPI_KEY", "text": SERPAPI},
            {"type": "ratelimit", "name": "LOGIN_LIMITER", "namespace_id": "714293181", "simple": {"limit": 5, "period": 60}},
        ],
    }
    data, content_type = multipart(metadata, ["worker.mjs", "auth.mjs", "dashboard.mjs", "search.mjs"])
    api("PUT", "/workers/scripts/" + NAME, data=data, content_type=content_type)
    api("POST", "/workers/scripts/" + NAME + "/subdomain", {"enabled": True, "previews_enabled": False})
    print("Worker deployed with private login and disabled previews.")
    smoke(subdomain)


def smoke(subdomain):
    origin = "https://" + NAME + "." + subdomain + ".workers.dev"
    print("Dashboard URL: " + origin + "/", flush=True)
    # Check HTTP behavior after propagation; never log bodies or credentials.
    for i in range(12):
        status, _, page = http(origin + "/")
        if status == 200 and b"Shared password" in page:
            break
        time.sleep(5)
    else:
        sys.exit("Worker deployed but login page not yet verified; HTTP status " + str(status))
    status, _, _ = http(origin + "/api/flights")
    if status != 401:
        sys.exit("Unauthenticated API was not denied; do not use the app.")
    data = urllib.parse.urlencode({"password": PASSWORD}).encode()
    status, headers, _ = http(origin + "/login", "POST", data, {"Content-Type": "application/x-www-form-urlencoded", "Origin": origin})
    if status != 303:
        sys.exit("Live sign-in test failed with status " + str(status))
    cookie = headers.get("Set-Cookie", "")
    if not all(flag in cookie for flag in ["Secure", "HttpOnly", "SameSite=Strict"]):
        sys.exit("Secure cookie verification failed.")
    cookie = cookie.split(";")[0]
    status, _, body = http(origin + "/api/flights", headers={"Cookie": cookie})
    if status != 200 or "flights" not in json.loads(body):
        sys.exit("Authenticated D1 read failed.")
    print("Live login and protected database read verified.")
    # Verify the least-privilege scheduler interface with no fare requests.
    service = hmac.new(SERPAPI.encode(), b"flightwatch-daily-service-v1", hashlib.sha256).hexdigest()
    status, _, reply = http(origin+"/api/internal/daily","POST",b'{"verify":true}',{"Authorization":"Bearer "+service,"Content-Type":"application/json"})
    if status != 200 or not json.loads(reply).get("ready"):
        sys.exit("Daily service verification failed.")
    print("Daily service verified without consuming any search.")
    from daily_worker import publish_quote
    if not publish_quote(): print("No current quote in rate file.")
    # One real discovery query (subsequent repeats use our daily cache).
    sample = {"origin":"LHR","destination":"LCA","departure":(dt.datetime.now(dt.timezone.utc).date()+dt.timedelta(days=60)).isoformat()}
    status, _, reply = http(origin+"/api/search","POST",json.dumps(sample).encode(),{"Cookie":cookie,"Origin":origin,"Content-Type":"application/json"})
    if status == 429:
        print("Discovery smoke skipped: free search allowance reserved for daily tracking.")
    elif status != 200:
        sys.exit("Live discovery smoke returned HTTP "+str(status))
    else:
        response=json.loads(reply)
        if not isinstance(response.get("options"),list):
            sys.exit("Discovery result format could not be verified.")
        print("Live flight finder returned "+str(len(response["options"]))+" options.")
        print("Revolut rate "+("verified" if response.get("rate") else "unavailable from source")+".")
    print("Dashboard ready.")


if __name__ == "__main__":
    try:
        if "--verify-only" in sys.argv:
            if not TOKEN or not re.fullmatch(r"[a-fA-F0-9]{32}", ACCOUNT) or not 24 <= len(PASSWORD) <= 512:
                sys.exit("Setup secrets missing.")
            smoke(api("GET", "/workers/subdomain")["subdomain"])
        else:
            main()
    except ApiFailure as ex:
        sys.exit("Cloudflare operation failed: HTTP " + str(ex.status) + " codes " + str(ex.codes))
    except Exception as ex:
        sys.exit("Setup failed (" + type(ex).__name__ + "); no secrets were logged.")
