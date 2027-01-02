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
            cmd("POST",session+"/window/rect",{"width":1280,"height":900})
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
            # The custom calendar is not dependent on Firefox locale.
            calendar_button=find("#searchForm .date-row button")
            cmd("POST",session+"/element/"+calendar_button+"/click",{})
            wait(lambda: find("#searchForm .calendar:not([hidden]) .cal-grid"))
            labels=cmd("POST",session+"/execute/sync",{"script":"return [...document.querySelectorAll('#searchForm .calendar:not([hidden]) .cal-grid small')].map(e=>e.textContent)","args":[]})
            if labels != ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:
                raise RuntimeError("Calendar week ordering is incorrect.")
            # The month arrow replaces DOM nodes; the calendar must stay open in both directions.
            before=cmd("POST",session+"/execute/sync",{"script":"return document.querySelector('#searchForm .calendar:not([hidden]) .cal-title strong').textContent","args":[]})
            right=find("#searchForm .calendar:not([hidden]) [data-move='1']")
            cmd("POST",session+"/element/"+right+"/click",{})
            after=cmd("POST",session+"/execute/sync",{"script":"return document.querySelector('#searchForm .calendar:not([hidden]) .cal-title strong')?.textContent","args":[]})
            if not after or before==after:
                raise RuntimeError("Next month closed or did not advance.")
            left=find("#searchForm .calendar:not([hidden]) [data-move='-1']")
            cmd("POST",session+"/element/"+left+"/click",{})
            back=cmd("POST",session+"/execute/sync",{"script":"return document.querySelector('#searchForm .calendar:not([hidden]) .cal-title strong')?.textContent","args":[]})
            if back!=before:
                raise RuntimeError("Previous month closed or did not restore month.")
            print("Both calendar navigation arrows work without closing the picker.")
            if not find("#usage"):
                raise RuntimeError("Usage meter missing.")
            print("Firefox native login, Monday-first calendar and finder verified.")
            # Verify the real, free open feed from the deployed Worker, never SerpApi.
            reward = cmd("POST",session+"/execute/async",{"script":"const done=arguments[arguments.length-1]; fetch('/api/avios').then(async r=>{const b=await r.json();done({status:r.status,covered:!!b.routes?.['LON-LCA']&&!!b.routes?.['LCA-LON'],updated:b.updated_at||null})}).catch(()=>done({status:0}));","args":[]})
            if reward.get("status")!=200 or not reward.get("covered") or not reward.get("updated"):
                raise RuntimeError("Live open Avios dataset unavailable: "+str(reward))
            print("Live open Avios route coverage verified; snapshot "+reward["updated"]+".")
            # Exercise the actual deployed UI with a mocked fare response, never a live fare request.
            script = """
            const done=arguments[arguments.length-1], orig=window.fetch, calls=[],mockFlights=[],mockPairs=[];
            window.fetch=async (path,opts)=>{
              const b=opts?.body?JSON.parse(opts.body):null;calls.push({path,body:b});
              if(path==="/api/usage")return Response.json({used:15,plan_limit:250,remaining:235,manual_remaining:100,tracking_reserve:85});
              if(path==="/api/flights")return Response.json({flights:mockFlights,pairs:mockPairs});
              if(path==="/api/avios")return Response.json({epoch:"2030-07-01",days:3,updated_at:new Date().toISOString(),routes:{"NCL-LON":"500","LON-PFO":"400"}});
              if(path==="/api/search"){const inbound=b.leg==="inbound",number=inbound?"FR456":"FR123";return Response.json({options:[{number,airline:"Ryanair",depart:b.departure+" 09:00",arrive:b.departure+" 13:00",duration:240,stops:0,price:90,segments:[{from:inbound?"PFO":"NCL",to:inbound?"NCL":"PFO",number}]},...(!inbound?[{number:"BA100+BA200",airline:"British Airways",depart:b.departure+" 08:00",arrive:b.departure+" 17:00",duration:540,stops:1,price:200,segments:[{from:"NCL",to:"LHR",number:"BA100",depart:b.departure+" 08:00",arrive:b.departure+" 09:00"},{from:"LHR",to:"PFO",number:"BA200",depart:b.departure+" 12:00",arrive:b.departure+" 17:00"}]},{number:"BY123",airline:"TUI",depart:b.departure+" 08:00",arrive:b.departure+" 12:00",duration:240,stops:0,price:null,price_issue:"Unreliable provider quote",segments:[{from:"NCL",to:"PFO",number:"BY123"}]}]:[])],rate:1.2,cached:false});}
              if(path==="/api/favourites"){const id="test-"+(mockFlights.length+1);mockFlights.push({id,trip:b.trip,origin:b.actual_origin,destination:b.actual_destination,departure:b.departure,flight_number:b.number,bag_fee:b.bag_fee,observations:[{status:"ok",day:new Date().toISOString().slice(0,10),price:90,rate:1.2}]});return Response.json({id});}
              if(path==="/api/pairs"){mockPairs.push({id:"pair-test",...b});return Response.json({id:"pair-test"});}
              throw Error("Unexpected route");
            };
            (async()=>{try{
              await ensureAvios(true);
              const form=document.querySelector("#searchForm"), check=(x,msg)=>{if(!x)throw Error(msg)};
              form.elements.origin.value="NCL";form.elements.destination.value="CYPRUS";form.elements.departure.value="01/07/2030";form.elements.return.value="03/07/2030";
              form.elements.flex.checked=true;form.querySelector('button[type=submit]').click();await new Promise(r=>setTimeout(r,80));
              check(!calls.some(c=>c.path==="/api/search"),"Unexpected automatic request");
              const dayButton=document.querySelector("[data-depart='2030-07-01']");check(dayButton,"Nearby-date buttons: "+document.querySelector("#searchError").textContent);dayButton.click();await new Promise(r=>setTimeout(r,150));
              check(calls.filter(c=>c.path==="/api/search").length===1,"Date search");
              const tui=[...document.querySelectorAll("#results article")].find(x=>x.innerText.includes("BY123"));check(tui?.innerText.toLowerCase().includes("price unavailable")&&!tui.innerText.includes("£10,000"),"Invalid TUI fare display");const tuiLink=new URL(tui.querySelector(".actions a").href);check(tuiLink.hostname==="www.tuifly.com"&&tuiLink.searchParams.get("begin")==="2030-07-01"&&tuiLink.searchParams.get("destination")==="PFO","TUI prefilled link");const card=document.querySelector("#results article");check(card&&card.innerText.includes("NCL → PFO"),"Result airport");
              const ba=[...document.querySelectorAll("#results article")].find(x=>x.innerText.includes("BA100+BA200"));check(ba?.innerText.includes("Economy reported")&&ba.innerText.includes("Business reported")&&ba.innerText.includes("not a confirmed seat"),"Avios route badges: "+ba?.querySelector("[data-avios-legs]")?.textContent);check(ba.innerText.includes("25,000–27,500 Avios")&&ba.innerText.includes("43,250–48,000 Avios")&&ba.innerText.includes("Prefer cash")&&ba.innerText.includes("estimated, not a confirmed reward ticket"),"Reward pricing and value: "+ba.innerText);check(calls.filter(c=>c.path==="/api/avios").length===1,"One open reward-data request");
              const directLink=card.querySelector(".actions a");check(directLink&&new URL(directLink.href).hostname==="www.ryanair.com"&&new URL(directLink.href).searchParams.get("dateOut")==="2030-07-01","Official airline booking link");
              check(![...card.querySelectorAll(".actions a")].some(a=>/google|skyscanner/.test(a.href)),"Third-party booking link");
              const picker=card.querySelector("[data-bag-choice]");picker.value="Plus · 20kg checked";picker.dispatchEvent(new Event("input",{bubbles:true}));
              const fee=card.querySelector("[data-bag-fee]");fee.value="20.50";fee.dispatchEvent(new Event("input",{bubbles:true}));
              check(card.querySelector("[data-bag-total]").textContent.includes("£110.5"),"Baggage total");
              card.querySelector("[data-favorite]").click();await new Promise(r=>setTimeout(r,150));
              const f=calls.find(c=>c.path==="/api/favourites");
              check(f?.body.actual_destination==="PFO"&&f?.body.bag_fee===20.5,"Favourite route and fee");
              check(calls.filter(c=>c.path==="/api/search").length===1,"Favourite spent search");
              const inboundDay=document.querySelector("[data-depart='2030-07-03']");check(inboundDay,"Inbound date button");inboundDay.click();await new Promise(r=>setTimeout(r,150));
              const outbound=document.querySelector("#results [data-leg='outbound']"),inbound=document.querySelector("#results [data-leg='inbound']");
              check(outbound?.innerText.includes("NCL → PFO")&&inbound?.innerText.includes("PFO → NCL"),"Separate leg results");
              check(inbound.getBoundingClientRect().left>outbound.getBoundingClientRect().left,"Desktop columns");
              check(calls.filter(c=>c.path==="/api/search").length===2,"Two leg searches");
              document.querySelector("#results [data-leg='outbound'] [data-pair-choice]").click();
              document.querySelector("#results [data-leg='inbound'] [data-pair-choice]").click();
              check(document.querySelector("#tripBuilder").innerText.includes("£180"),"Combined base fare");
              document.querySelector("[data-save-pair]").click();await new Promise(r=>setTimeout(r,300));
              check(mockPairs.length===1&&mockFlights.length===2,"Pair saved without duplicate tracked leg");
              check(document.querySelector("#pairList").innerText.includes("£180"),"Persisted trip total");
              check(calls.filter(c=>c.path==="/api/search").length===2,"Pair must not use a flight search");
              check(document.querySelector("#generateReport")&&document.querySelector("#revokeReport"),"Report access controls");
              form.reset();restoreSearch();check(form.elements.origin.value==="NCL"&&form.elements.destination.value==="CYPRUS"&&form.elements.departure.value==="01/07/2030"&&form.elements.return.value==="03/07/2030"&&form.elements.flex.checked,"Saved search restoration");
              check(calls.filter(c=>c.path==="/api/search").length===2,"Restoring search must not use credits");
              localStorage.removeItem("flightwatch.lastSearch.v1");
              done("PASS");
            }catch(e){done("FAIL: "+e.message)}finally{window.fetch=orig}})();
            """
            result=cmd("POST",session+"/execute/async",{"script":script,"args":[]})
            if result!="PASS":
                print("Mocked interface test: "+str(result))
                raise RuntimeError("Mocked interface verification failed.")
            print("Firefox grouped search, side-by-side legs, remembered search, baggage total and favourite verified without fare credits.")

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
