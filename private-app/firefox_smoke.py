"""Exercise the actual native form submission in Firefox without logging secrets."""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time
import urllib.request

BASE = "http://127.0.0.1:4445"
ORIGIN = "https://flightwatch-private.flightwatch-5a7da9a2.workers.dev/"
PASSWORD = os.environ.get("FLIGHTWATCH_PASSWORD", "")
ELEMENT = "element-6066-11e4-a52e-4f735466cecf"


def cmd(method, path, body=None):
    raw = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(BASE + path, data=raw, method=method, headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(request, timeout=40) as response:
        return json.load(response)["value"]


def wait(fn, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            result = fn()
            if result:
                return result
        except Exception:
            pass
        time.sleep(0.5)
    raise RuntimeError("Firefox did not reach expected page.")


def main():
    if len(PASSWORD) < 24:
        sys.exit("Missing browser test login secret.")
    driver = shutil.which("geckodriver") or str(pathlib.Path(os.environ.get("GECKOWEBDRIVER","")) / "geckodriver")
    with subprocess.Popen([driver, "--port", "4445", "--log", "fatal"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
        session = None
        try:
            wait(lambda: cmd("GET","/status").get("ready"))
            value = cmd("POST","/session",{"capabilities":{"alwaysMatch":{"browserName":"firefox","moz:firefoxOptions":{"args":["-headless"],"prefs":{"signon.rememberSignons":False}}}}})
            session = "/session/" + value["sessionId"]
            cmd("POST",session+"/url",{"url":ORIGIN})
            def find(selector):
                return cmd("POST",session+"/element",{"using":"css selector","value":selector})[ELEMENT]
            field = wait(lambda: find("input[name=password]"))
            cmd("POST",session+"/element/"+field+"/value",{"text":PASSWORD})
            button = find("form[action='/login'] button")
            cmd("POST",session+"/element/"+button+"/click",{})
            wait(lambda: find("#findTab"))
            wait(lambda: find("#searchForm"))
            if not find("#airports"):
                raise RuntimeError("Airport options missing.")
            print("Firefox native login and find-flights interface verified.")
            button = find("form[action='/logout'] button")
            cmd("POST",session+"/element/"+button+"/click",{})
            wait(lambda: find("input[name=password]"))
            print("Firefox native logout form verified.")
        except Exception as ex:
            sys.exit("Firefox verification failed (" + type(ex).__name__ + "); no private data logged.")
        finally:
            if session:
                try:
                    cmd("DELETE",session)
                except Exception:
                    pass
            proc.terminate()


if __name__ == "__main__":
    main()
