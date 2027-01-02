"""Render saved FlightWatch HTML in offline Firefox with synthetic data only."""
import base64, json, os, pathlib, shutil, subprocess, tempfile, time, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parent
OUT=ROOT/"screenshots"
OUT.mkdir(exist_ok=True)
VERSIONS=[
    ("01-original-tracker", "2fccc228cca2f261bd1da90bc5d9fc7c5f2ac022", "index.html", "Original tracker", "Simple direct-flight cards, favourites and manual baggage estimates."),
    ("02-reliable-daily-checks", "f96fa80336753f94195a307e1779f985f00c92ce", "index.html", "Reliable daily checks", "Last successful check and stale or unusual fare warnings."),
    ("03-private-flight-search", "96b8dc32f30f1b28fb3b6dd40e1ea165b25b5a58", "private-app/dashboard.mjs", "Private search dashboard", "Airport and date search, ranking, tracking controls and GBP/EUR pricing."),
    ("04-cyprus-and-budget", "5665184b1e218f84a699c56c6574a97aba80828e", "private-app/dashboard.mjs", "Cyprus search and budget", "Grouped Cyprus airports, date flexibility, usage meter and selectable baggage options."),
]
MOCK=r"""
<script>
const demoDay = n => new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const demoISO = n => new Date(Date.now()+n*86400000).toISOString();
const demoDate = demoDay(42), demoReturn = demoDay(48), demoRate = 1.17;
const demoOptions = [
 {airline:"easyJet",number:"U29001",price:94,depart:demoDate+" 07:10",arrive:demoDate+" 13:45",duration:275,stops:0,segments:[{from:"LGW",to:"LCA",depart:demoDate+" 07:10",arrive:demoDate+" 13:45",number:"U29001"}]},
 {airline:"Ryanair",number:"FR9002",price:109,depart:demoDate+" 12:20",arrive:demoDate+" 18:55",duration:275,stops:0,segments:[{from:"LGW",to:"PFO",depart:demoDate+" 12:20",arrive:demoDate+" 18:55",number:"FR9002"}]}
];
const demoObservations = (prices) => prices.map((price,i)=>({day:demoDay(-i),status:"ok",price,rate:demoRate,rate_at:demoISO(-i)}));
const demoFlights = demoOptions.map((o,i)=>({id:"mock-"+i,trip:"Example holiday",origin:"LGW",destination:o.segments[0].to,departure:demoDate,flight_number:o.number,airline:o.airline,depart:o.depart,arrive:o.arrive,stops:0,duration:o.duration,bag_fee:30,observations:demoObservations(i?[109,98,112,101]:[94,108,116,124])}));
const demoChecked=demoISO(0);
const legacy = {legs:{"Outbound":{checked:demoChecked,count:2,insights:{typical_price_range:[75,155]}},"Return":{checked:demoChecked,count:1,insights:{typical_price_range:[80,160]}}},flights:{
 "mock-a":{leg:"Outbound",airline:"easyJet",number:"U29001",origin:"LGW",dest:"LCA",depart:demoDate+" 07:10",arrive:demoDate+" 13:45",history:[[demoISO(-3),124],[demoISO(-2),116],[demoISO(-1),108],[demoChecked,94]]},
 "mock-b":{leg:"Outbound",airline:"Ryanair",number:"FR9002",origin:"LGW",dest:"PFO",depart:demoDate+" 12:20",arrive:demoDate+" 18:55",history:[[demoISO(-3),101],[demoISO(-2),112],[demoISO(-1),98],[demoChecked,109]]},
 "mock-c":{leg:"Return",airline:"easyJet",number:"U29003",origin:"LCA",dest:"LGW",depart:demoReturn+" 15:10",arrive:demoReturn+" 18:20",history:[[demoISO(-3),132],[demoISO(-2),119],[demoISO(-1),117],[demoChecked,120]]}
}};
window.fetch=async (url,opt)=>{
 const route=String(url);
 let obj;
 if(route.endsWith("data.json")) obj=legacy;
 else if(route==="/api/flights") obj={flights:demoFlights};
 else if(route==="/api/usage") obj={used:24,plan_limit:250,remaining:226,manual_remaining:180,tracking_reserve:46,shortfall:0,renewal:demoDay(25)};
 else if(route==="/api/search"){const req=JSON.parse(opt.body);obj={options:(req.destination==="CYPRUS"?demoOptions:demoOptions.map(o=>({...o,segments:o.segments.map(x=>({...x,to:req.destination}))}))),cached:true,rate:demoRate,rate_at:demoISO(0)}}
 else if(route==="/api/calendar") obj={prices:[{date:demoDay(41),price:108},{date:demoDate,price:94},{date:demoDay(43),price:118}],rate:demoRate};
 else throw Error("Blocked network: "+route);
 return new Response(JSON.stringify(obj),{status:200,headers:{"Content-Type":"application/json"}});
};
</script>
"""
CSP="""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'">"""
BASE="http://127.0.0.1:4446"
def cmd(method,path,body=None):
    raw=json.dumps(body).encode() if body is not None else None
    req=urllib.request.Request(BASE+path,data=raw,method=method,headers={"Content-Type":"application/json"})
    try:
        with urllib.request.urlopen(req,timeout=40) as response:
            return json.load(response)["value"]
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read().decode()[:1000]) from None
def wait(fn):
    stop=time.monotonic()+25
    while time.monotonic()<stop:
        try:
            if val:=fn(): return val
        except Exception: pass
        time.sleep(.2)
    raise RuntimeError("Browser did not reach expected visual state")
def page_html(ref,path,tmp):
    raw=subprocess.check_output(["git","show",ref+":"+path])
    if path.endswith(".mjs"):
        module=tmp/"snapshot.mjs"
        module.write_bytes(raw)
        raw=subprocess.check_output(["node","--input-type=module","-e","import {HTML} from "+json.dumps(module.as_uri())+"; process.stdout.write(HTML)"])
    return raw.decode()
def main():
    driver=shutil.which("geckodriver") or str(pathlib.Path(os.environ.get("GECKOWEBDRIVER",""))/"geckodriver")
    with tempfile.TemporaryDirectory() as work, subprocess.Popen([driver,"--port","4446","--log","fatal"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
        tmp=pathlib.Path(work)
        wait(lambda:cmd("GET","/status").get("ready"))
        value=cmd("POST","/session",{"capabilities":{"alwaysMatch":{"browserName":"firefox","moz:firefoxOptions":{"args":["-headless"],"prefs":{"ui.systemUsesDarkTheme":0,"signon.rememberSignons":False}}}}})
        session="/session/"+value["sessionId"]
        act=lambda script:cmd("POST",session+"/execute/sync",{"script":script,"args":[]})
        def screenshot(name):
            act("window.scrollTo(0,0)")
            time.sleep(.3)
            png=base64.b64decode(cmd("GET",session+"/moz/screenshot/full"))
            if not png.startswith(b"\x89PNG") or len(png)<10000:raise RuntimeError("Screenshot invalid")
            (OUT/(name+".png")).write_bytes(png)
            print(name,len(png),flush=True)
        try:
            cmd("POST",session+"/window/rect",{"width":1060,"height":1350,"x":0,"y":0})
            for i,(name,ref,path,title,desc) in enumerate(VERSIONS):
                html=page_html(ref,path,tmp)
                html=html.replace('<meta charset="utf-8">','<meta charset="utf-8">'+CSP,1)
                html=html.replace("<script>",MOCK+"<script>",1)
                banner='<div style="background:#fff7d6;border:1px solid #d5b54f;color:#5a4600;font:600 12px system-ui;padding:8px 12px;margin:0 0 16px;border-radius:6px;max-width:760px">HISTORICAL DEMO &middot; '+title+' &middot; FICTIONAL FLIGHTS AND PRICES</div>'
                if "<body>" in html:html=html.replace("<body>","<body>"+banner,1)
                else:html=html.replace("<h1>",banner+"<h1>",1)
                page=tmp/(name+".html")
                page.write_text(html)
                cmd("POST",session+"/url",{"url":page.as_uri()})
                if i<2:
                    try:wait(lambda:act("return document.querySelectorAll('article').length>=2"))
                    except Exception:
                        print("Legacy page state:",act("return document.body.innerText.slice(0,600)"),flush=True)
                        raise
                else:
                    act("const mockDate=new Date(Date.now()+42*86400000).toISOString().slice(0,10); const f=document.getElementById('searchForm'); f.elements.origin.value='LGW'; f.elements.destination.value="+json.dumps("CYPRUS" if i==3 else "LCA")+"; f.elements.departure.value="+("mockDate.split('-').reverse().join('/')" if i==3 else "mockDate")+"; f.elements.trip.value='Example holiday'; f.querySelector('button[type=submit]').click();")
                    wait(lambda:act("return document.querySelectorAll('#results article').length>=1"))
                screenshot(name)
                if i==3:
                    act("document.getElementById('watchTab').click()")
                    wait(lambda:act("return document.querySelectorAll('#list article').length>=2 && !document.getElementById('watchlist').hidden"))
                    screenshot("05-current-watchlist")
            readme=["# FlightWatch visual history","","Rendered from the exact saved source versions with offline fictional flight data. No live searches, credentials or personal watchlist details used.",""]
            for name,ref,path,title,desc in VERSIONS:
                readme.extend([f"## {title}",desc,f"Commit `{ref}`.",f"![{title}]({name}.png)",""])
            readme.extend(["## Current watchlist","The tracking and price-history screen from the fourth release.","![Example watchlist](05-current-watchlist.png)",""])
            (OUT/"README.md").write_text("\n".join(readme))
        finally:
            try:cmd("DELETE",session)
            finally:proc.terminate()
if __name__=="__main__":main()
