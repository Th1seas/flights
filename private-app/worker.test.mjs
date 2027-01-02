import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.mjs";
import { sessionCookie } from "./auth.mjs";
import { parseRate, parseOptions, availableBudget, rankOptions, publishRate } from "./search.mjs";
import { createHmac } from "node:crypto";

function setup(){
 const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){const stmt=db.prepare(sql);return {bind(...params){return {all:async()=>({results:stmt.all(...params)}),first:async()=>stmt.get(...params),run:async()=>({meta:stmt.run(...params)})}}}}};
 const env={DB,SERPAPI_KEY:"test-only-serp-key",FLIGHTWATCH_PASSWORD:"test-only-strong-random-password-12345",LOGIN_LIMITER:{limit:async()=>({success:true})}};
 const origin="https://test.example";
 async function req(path,method="GET",body,auth=true,requestOrigin=origin){
   const cookie=auth===true?(await sessionCookie(env,origin)).split(";")[0]:typeof auth==="string"?auth:"";
   const headers={"Content-Type":typeof body==="string"?"application/x-www-form-urlencoded":"application/json","Origin":requestOrigin,...(cookie?{Cookie:cookie}:{})};
   return worker.fetch(new Request(origin+path,{method,headers,...(body?{body:typeof body==="string"?body:JSON.stringify(body)}:{})}),env,{});
 }
 return {db,req,env};
}
const flight=(i=0)=>({trip:"Demo trip",origin:"AAA",destination:"BBB",departure:`2030-07-${String(i+1).padStart(2,"0")}`,flight_number:"XX123",target:150,bag_fee:0});
test("rejects unauthenticated and forged sessions",async()=>{
 const {req,env}=setup();assert.equal((await req("/api/flights","GET",undefined,false)).status,401);
 const forged=await sessionCookie({...env,FLIGHTWATCH_PASSWORD:"unrelated-test-password-never-valid"}, "https://test.example");
 assert.equal((await req("/api/flights","GET",undefined,forged.split(";")[0])).status,401);
 const login=await req("/","GET",undefined,false);
 assert.match(await login.text(),/Shared password/);
 assert.equal(login.headers.get("referrer-policy"),"same-origin");
});
test("login checks password, origin, rate limit, and sets a secure signed cookie",async()=>{
 const {req,env}=setup();
 assert.equal((await req("/login","POST","password=wrong",false)).status,401);
 const payload=new URLSearchParams({password:env.FLIGHTWATCH_PASSWORD}).toString();
 assert.equal((await req("/login","POST",payload,false,"https://other.example")).status,403);
 const r=await req("/login","POST",payload,false);
 assert.equal(r.status,303);assert.equal(r.headers.get("location"),"/");
 const cookie=r.headers.get("set-cookie");
 for(const flag of ["Secure","HttpOnly","SameSite=Strict","Path=/"])assert.ok(cookie.includes(flag));
 assert.equal((await req("/api/flights","GET",undefined,cookie.split(";")[0])).status,200);
 const logout=await req("/logout","POST",undefined,cookie.split(";")[0]);
 assert.match(logout.headers.get("set-cookie"),/Max-Age=0/);
 env.LOGIN_LIMITER={limit:async()=>({success:false})};
 assert.equal((await req("/login","POST",payload,false)).status,429);
 env.FLIGHTWATCH_PASSWORD="replacement-test-only-secret-90870";
 assert.equal((await req("/api/flights","GET",undefined,cookie.split(";")[0])).status,401);
});
test("authentication fails closed if missing configuration",async()=>{
 const {req,env}=setup();delete env.FLIGHTWATCH_PASSWORD;
 assert.equal((await req("/","GET",undefined,false)).status,503);
 assert.equal((await req("/api/flights","GET",undefined,false)).status,503);
});
test("add, list, edit and archive",async()=>{
 const {req}=setup();let r=await req("/api/flights","POST",flight());assert.equal(r.status,201);const {id}=await r.json();
 assert.equal((await req("/api/flights","POST",flight())).status,409);
 r=await req("/api/flights","GET");assert.equal((await r.json()).flights.length,1);
 r=await req("/api/flights/"+id,"PATCH",{trip:"Updated",target:120,bag_fee:30});assert.equal(r.status,200);
 r=await req("/api/flights");const changed=(await r.json()).flights[0];assert.equal(changed.bag_fee,30);assert.equal(changed.target,undefined);
 assert.equal((await req("/api/flights/"+id,"DELETE")).status,200);
 assert.equal((await (await req("/api/flights")).json()).flights.length,0);
 assert.equal((await req("/api/flights","POST",flight())).status,201);
});
test("budget cap groups same route/date but denies seventh route/day",async()=>{
 const {req}=setup();for(let i=0;i<6;i++)assert.equal((await req("/api/flights","POST",flight(i))).status,201);
 assert.equal((await req("/api/flights","POST",{...flight(),flight_number:"XX456"})).status,201);
 assert.equal((await req("/api/flights","POST",flight(6))).status,409);
});
test("invalid flight and cross origin write rejected",async()=>{
 const {req}=setup();
 assert.equal((await req("/api/flights","POST",{...flight(),departure:"2030-02-31"})).status,400);
 assert.equal((await req("/api/flights","POST",flight(),true,"https://other.example")).status,403);
});
test("dashboard delivered only to authorized user",async()=>{
 const {req}=setup();const r=await req("/");assert.equal(r.status,200);assert.match(await r.text(),/Track a flight/);
 assert.equal(r.headers.get("cache-control"),"no-store");
 assert.equal(r.headers.get("referrer-policy"),"same-origin");
});
test("dashboard decision logic avoids treating stale or suspicious prices as current",async()=>{
 const vm=await import("node:vm");const {HTML}=await import("./dashboard.mjs");
 const script=HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
 const el={};const document={getElementById(id){return el[id]??={}}};
 const context={document,fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(script,context);
 const date=new Date().toISOString().slice(0,10);
 const f={...flight(),observations:[{status:"ok",price:100,day:date}]};
 const state=vm.runInNewContext("state",context);
 assert.equal(state(f).label,"Current");
 assert.equal(state({...f,bag_fee:80}).total,180);
 assert.equal(state({...f,bag_fee:null}).total,null);
 assert.equal(state({...f,observations:[{status:"review",price:9951,day:date}]}).total,null);
 assert.equal(state({...f,observations:[{status:"ok",price:100,day:"2000-01-01"}]}).label,"Verify");
});

const sampleRoute={origin:"AAA",destination:"BBB",departure:"2030-07-01"};
const segment=(from,to,number,depart,arrive)=>({flight_number:number,airline:"Example Air",departure_airport:{id:from,time:depart},arrival_airport:{id:to,time:arrive},duration:120});
const fixture={best_flights:[{price:100,total_duration:120,flights:[segment("AAA","BBB","XX 123","2030-07-01 09:00","2030-07-01 11:00")]},{price:40,total_duration:300,flights:[segment("AAA","CCC","XX 234","2030-07-01 08:00","2030-07-01 10:00"),segment("CCC","BBB","XX 345","2030-07-01 11:00","2030-07-01 13:00")]}],other_flights:[{price:90,total_duration:120,flights:[segment("AAA","BBB","XX123","2030-07-01 09:00","2030-07-01 11:00")]}]};
test("Revolut exact rate parsing and invalid data fallback",()=>{
 assert.equal(parseRate("<p>Our current rate</p><div>&pound;1 = &euro;1.1973</div>"),1.1973);
 assert.equal(parseRate("£1 = €0.0000"),null);
 assert.equal(parseRate("No data"),null);
});
test("parse exact options, connecting segments, dedupe and price rankings",()=>{
 const options=parseOptions(fixture,sampleRoute);
 assert.equal(options.length,2);
 assert.equal(options.find(x=>x.number==="XX123").price,90);
 assert.equal(options.find(x=>x.number==="XX234+XX345").stops,1);
 assert.equal(rankOptions(options,"cheap")[0].price,40);
 assert.equal(rankOptions(options,"fast")[0].duration,120);
 assert.equal(rankOptions(options,"best")[0].stops,0);
});
test("free account cap and paid accounts fail closed",()=>{
 assert.equal(availableBudget({plan_monthly_price:0,this_month_usage:190,plan_searches_left:60}),10);
 assert.throws(()=>availableBudget({plan_monthly_price:25,this_month_usage:0,plan_searches_left:1000}));
 assert.throws(()=>availableBudget({plan_monthly_price:null,this_month_usage:0,plan_searches_left:100}));
});
test("discovery caches same day, favourites save price and EUR, daily reuses cache",async()=>{
 const {env,req}=setup();const oldFetch=globalThis.fetch;let searches=0,fx=0;
 await publishRate(env,{rate:1.1973,checked_at:new Date().toISOString(),source:"https://www.revolut.com/en-GB/currency-converter/convert-gbp-to-eur-exchange-rate/"});
 globalThis.fetch=async input=>{
   const url=new URL(input);
   if(url.hostname==="www.revolut.com"){fx++;return new Response("<p>Our current rate</p><p>£1 = €1.1973</p>");}
   if(url.pathname==="/account.json")return Response.json({plan_monthly_price:0,this_month_usage:10,plan_searches_left:240});
   if(url.pathname==="/search.json"){searches++;return Response.json(fixture);}
   throw Error("Unexpected request");
 };
 try{
   assert.equal((await req("/api/search","POST",sampleRoute,false)).status,401);
   const first=await req("/api/search","POST",sampleRoute);assert.equal(first.status,200);const data=await first.json();
   assert.equal(data.rate,1.1973);assert.equal(data.options.length,2);
   const second=await req("/api/search","POST",sampleRoute);assert.equal((await second.json()).cached,true);assert.equal(searches,1);assert.equal(fx,0);
   const favorite=await req("/api/favourites","POST",{...sampleRoute,number:"XX234+XX345",trip:"Test trip"});assert.equal(favorite.status,201);
   const manual=await req("/api/flights","POST",{...sampleRoute,trip:"Test trip",flight_number:"XX123",bag_fee:0});assert.equal(manual.status,201);
   const watched=(await (await req("/api/flights")).json()).flights;
   assert.equal(watched.find(f=>f.flight_number==="XX234+XX345").observations[0].rate,1.1973);
   assert.equal((await req("/api/internal/daily","POST",{},false)).status,401);
   const sig=createHmac("sha256",env.SERPAPI_KEY).update("flightwatch-daily-service-v1").digest("hex");
   const daily=()=>worker.fetch(new Request("https://test.example/api/internal/daily",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+sig},body:"{}"}),env,{});
   assert.equal((await (await daily()).json()).checked,1);
   assert.equal((await (await daily()).json()).done,true);
   assert.equal(searches,1);assert.equal(fx,0);
   const after=(await (await req("/api/flights")).json()).flights;
   assert.equal(after.find(f=>f.flight_number==="XX123").observations[0].price,90);
 }finally{globalThis.fetch=oldFetch;}
});
test("discovery refuses to consume remaining free daily reserve",async()=>{
 const {req}=setup();const oldFetch=globalThis.fetch;let searchCount=0;
 globalThis.fetch=async input=>{const url=new URL(input);if(url.pathname==="/account.json")return Response.json({plan_monthly_price:0,this_month_usage:199,plan_searches_left:51});searchCount++;throw Error("unexpected search")};
 try{
   await req("/api/flights","POST",flight());
   const r=await req("/api/search","POST",{...sampleRoute,origin:"CCC"});
   assert.equal(r.status,429);assert.equal(searchCount,0);
 }finally{globalThis.fetch=oldFetch}
});

test("published quote backfills same-day search and observation FX; stale quote refused",async()=>{
 const {env,db}=setup(),day=new Date().toISOString().slice(0,10),time=new Date().toISOString();
 db.prepare("INSERT INTO search_cache(search_key,day,checked_at,status,results) VALUES (?,?,?,?,?)").run("AAA|BBB|2030-07-01",day,time,"ok","[]");
 await publishRate(env,{rate:1.1973,checked_at:time,source:"https://www.revolut.com/en-GB/currency-converter/convert-gbp-to-eur-exchange-rate/"});
 assert.equal(db.prepare("SELECT rate FROM search_cache").get().rate,1.1973);
 await assert.rejects(publishRate(env,{rate:1.2,checked_at:"2000-01-01T00:00:00Z",source:"https://www.revolut.com/en-GB/currency-converter/convert-gbp-to-eur-exchange-rate/"}));
});

test("Cyprus grouped discovery includes only LCA/PFO and favourites retain exact airports",async()=>{
 const {env,req}=setup();const oldFetch=globalThis.fetch;let queries=0;
 const r={origin:"NCL",destination:"CYPRUS",departure:"2030-07-01"};
 const result={best_flights:["PFO","LCA","ECN"].map((a,i)=>({price:100+i,total_duration:240,flights:[segment("NCL",a,"XX"+(100+i),"2030-07-01 09:00","2030-07-01 13:00")]}))};
 globalThis.fetch=async input=>{
   const url=new URL(input);
   if(url.pathname==="/account.json")return Response.json({plan_monthly_price:0,this_month_usage:15+queries,plan_searches_left:235-queries,searches_per_month:250});
   queries++;assert.equal(url.searchParams.get("arrival_id"),"LCA,PFO");return Response.json(result);
 };
 try{
   const first=await (await req("/api/search","POST",r)).json();assert.equal(first.options.length,2);
   const pfo=await (await req("/api/search","POST",{...r,destination:"PFO"})).json();assert.equal(pfo.cached,true);assert.equal(pfo.options.length,1);assert.equal(queries,1);
   const favorite=await req("/api/favourites","POST",{...r,number:"XX100",actual_origin:"NCL",actual_destination:"PFO",bag_fee:23.45});
   assert.equal(favorite.status,201);
   const watched=(await (await req("/api/flights")).json()).flights[0];assert.equal(watched.destination,"PFO");assert.equal(watched.bag_fee,23.45);
   const meter=await (await req("/api/usage")).json();assert.equal(meter.used,16);assert.equal(meter.remaining,234);assert.equal(queries,1);
   assert.equal((await req("/api/usage","GET",undefined,false)).status,401);
 }finally{globalThis.fetch=oldFetch}
});
test("daily scheduler shares a grouped request for tracked PFO and LCA flights",async()=>{
 const {env,req}=setup();const old=globalThis.fetch;let queries=0;
 const r={trip:"Home",origin:"NCL",departure:"2030-07-01"};
 for(const [a,n] of [["PFO","XX100"],["LCA","XX101"]])assert.equal((await req("/api/flights","POST",{...r,destination:a,flight_number:n})).status,201);
 globalThis.fetch=async input=>{const url=new URL(input);if(url.pathname==="/account.json")return Response.json({plan_monthly_price:0,this_month_usage:15+queries,plan_searches_left:235-queries});
   queries++;assert.equal(url.searchParams.get("arrival_id"),"LCA,PFO");return Response.json({best_flights:[["PFO","XX100"],["LCA","XX101"]].map(([a,n])=>({price:100,total_duration:240,flights:[segment("NCL",a,n,"2030-07-01 09:00","2030-07-01 13:00")]}))});
 };
 try{
  const {dailyNext}=await import("./search.mjs");
  const a=await dailyNext(env),b=await dailyNext(env),c=await dailyNext(env);assert.equal(a.searches+b.searches,1);assert.equal(a.charged+b.charged,1);assert.equal(a.checked+b.checked,2);assert.equal(c.done,true);assert.equal(queries,1);
  const items=(await (await req("/api/flights")).json()).flights;assert.ok(items.every(f=>f.observations[0].price===100));
 }finally{globalThis.fetch=old}
});
test("calendar preview uses one query and caches results, rejects unsupported grouped preview",async()=>{
 const {req}=setup();const old=globalThis.fetch;let q=0;
 globalThis.fetch=async input=>{const url=new URL(input);if(url.pathname==="/account.json")return Response.json({plan_monthly_price:0,this_month_usage:15,plan_searches_left:235});
 q++;assert.equal(url.searchParams.get("engine"),"google_flights_calendar");assert.equal(url.searchParams.get("date_range_start"),"2030-06-30");assert.equal(url.searchParams.get("date_range_end"),"2030-07-02");return Response.json({prices:[{outbound_date:"2030-06-30",price:40},{outbound_date:"2030-07-01",price:50},{outbound_date:"2030-07-02",price:80},{outbound_date:"2030-07-03",price:5}]});};
 try{
  const a=await (await req("/api/calendar","POST",sampleRoute)).json();assert.equal(a.prices.length,3);assert.equal(a.cached,false);
  const b=await (await req("/api/calendar","POST",sampleRoute)).json();assert.equal(b.cached,true);assert.equal(q,1);
  assert.equal((await req("/api/calendar","POST",{...sampleRoute,destination:"CYPRUS"})).status,400);assert.equal(q,1);
 }finally{globalThis.fetch=old}
});
test("date parsing and display in actual dashboard script",async()=>{
 const vm=await import("node:vm");const {HTML}=await import("./dashboard.mjs");
 const el={},document={getElementById(id){return el[id]??={}}},context={document,fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(HTML.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 assert.equal(vm.runInNewContext('toISO("31/12/2030")',context),"2030-12-31");assert.equal(vm.runInNewContext('toISO("31/02/2030")',context),"");assert.equal(vm.runInNewContext('displayDate("2030-12-31")',context),"31/12/2030");
 assert.match(HTML,/Cyprus \(Larnaca \+ Paphos\)/);assert.match(HTML,/Mon","Tue","Wed","Thu","Fri","Sat","Sun/);
});
test("best gives Larnaca a small preference without overriding much better Paphos options",()=>{
 const l={number:"XX100",price:200,duration:250,stops:0,segments:[{from:"NCL",to:"LCA"}]};
 const p={number:"XX101",price:50,duration:100,stops:0,segments:[{from:"NCL",to:"PFO"}]};
 assert.equal(rankOptions([p,l],"best")[0],p);const equal={...p,price:l.price,duration:l.duration};assert.equal(rankOptions([equal,l],"best")[0],l);assert.equal(rankOptions([p,l],"cheap")[0],p);assert.equal(rankOptions([p,l],"fast")[0],p);
});

test("booking links go directly to airline domains, with no third-party redirect",async()=>{
 const vm=await import("node:vm");const {HTML}=await import("./dashboard.mjs");const el={},document={getElementById(id){return el[id]??={}}},context={document,URLSearchParams,URL,fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(HTML.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 const flight={number:"FR123",depart:"2030-07-01 09:00",segments:[{from:"NCL",to:"PFO"}],stops:0};const fn=vm.runInNewContext("booking",context);
 const ryanair=new URL(fn(flight).url);assert.equal(ryanair.hostname,"www.ryanair.com");assert.equal(ryanair.searchParams.get("dateOut"),"2030-07-01");assert.equal(ryanair.searchParams.get("destinationIata"),"PFO");
 const ba=new URL(fn({...flight,number:"BA123",stops:1,segments:[{from:"NCL",to:"LHR"},{from:"LHR",to:"LCA"}]}).url);assert.equal(ba.hostname,"www.britishairways.com");assert.equal(ba.pathname,"/travel/book/public/en_gb/flightList");assert.equal(ba.searchParams.get("onds"),"NCL-LCA_2030-07-01");assert.equal(ba.searchParams.get("ad"),"1");
 const wizz=new URL(fn({...flight,number:"W6123"}).url);assert.equal(wizz.hostname,"www.wizzair.com");assert.match(wizz.pathname,/NCL\/PFO\/2030-07-01/);
 const jet2=new URL(fn({...flight,number:"LS123"}).url);assert.equal(jet2.hostname,"app.jet2.com");assert.match(jet2.pathname,/newcastle\/paphos/);assert.equal(jet2.searchParams.get("from"),"2030-07-01");assert.equal(fn({...flight,number:"XX123"}).url,null);
 const tui=new URL(fn({...flight,number:"BY123",depart:"2027-03-03 09:00"}).url);assert.equal(tui.hostname,"www.tui.co.uk");assert.equal(tui.pathname,"/flight/search");assert.equal(tui.searchParams.get("flyingFrom[]"),"NCL");assert.equal(tui.searchParams.get("flyingTo[]"),"PFO");assert.equal(tui.searchParams.get("depDate"),"2027-03-03");assert.equal(tui.searchParams.get("adults"),"1");assert.equal(tui.searchParams.get("isOneWay"),"true");
 const tuireturn=new URL(fn({...flight,number:"TOM123",segments:[{from:"PFO",to:"NCL"}]}).url);assert.equal(tuireturn.hostname,"www.tuifly.com");assert.equal(tuireturn.pathname,"/en/booking/select/");assert.equal(tuireturn.searchParams.get("origin"),"PFO");assert.equal(tuireturn.searchParams.get("destination"),"NCL");assert.equal(tuireturn.searchParams.get("begin"),"2030-07-01");assert.equal(tuireturn.searchParams.get("isOneWay"),"true");
 const ez=fn({...flight,number:"U2123",segments:[{from:"LGW",to:"LCA"}]});assert.equal(ez.url,"https://www.easyjet.com/en/cheap-flights/london-gatwick/cyprus-larnaca");assert.match(ez.label,/select date/);
 const a3=new URL(fn({...flight,number:"A3123",segments:[{from:"LCA",to:"ATH"}]}).url);assert.equal(a3.hostname,"en.aegeanair.com");assert.equal(a3.searchParams.get("dep"),"LCA");assert.equal(a3.searchParams.get("arr"),"ATH");assert.equal(a3.searchParams.get("month"),"2030-7");
 const cy=fn({...flight,number:"CY123",segments:[{from:"STN",to:"LCA"}]});assert.equal(cy.url,"https://www.cyprusairways.com/en/flights-from-london-to-larnaka");assert.match(cy.label,/select date/);
});

test("£10k provider placeholders remain trackable, never treated as a fare",async()=>{
 const {env,db,req}=setup(),day=new Date().toISOString().slice(0,10),r={origin:"NCL",destination:"PFO",departure:"2030-07-01"};
 const result={best_flights:[{price:10000,total_duration:240,flights:[segment("NCL","PFO","BY123","2030-07-01 09:00","2030-07-01 13:00")]},{price:120,total_duration:240,flights:[segment("NCL","PFO","XX123","2030-07-01 09:00","2030-07-01 13:00")]}]};
 const options=parseOptions(result,r);assert.equal(options[0].price,120);assert.equal(options[1].price,null);assert.equal(options[1].price_issue,"TUI booking migration: unreliable provider quote");
 const near=parseOptions({best_flights:[{...result.best_flights[0],price:9951},{...result.best_flights[1],price:9951}]},r);assert.equal(near.find(o=>o.number==="BY123").price,null);assert.equal(near.find(o=>o.number==="XX123").price,9951);
 assert.equal(parseOptions({best_flights:[{...result.best_flights[0],price:115}]},r)[0].price,115);
 for(const mode of ["best","cheap","fast"])assert.equal(rankOptions(options,mode)[0].number,"XX123");
 const stale={...options[1],price:9951};delete stale.price_issue;
 db.prepare("INSERT INTO search_cache(search_key,day,checked_at,status,results) VALUES (?,?,?,?,?)").run("NCL|PFO|2030-07-01",day,new Date().toISOString(),"ok",JSON.stringify([stale]));
 const cached=await (await req("/api/search","POST",r)).json();assert.equal(cached.options[0].price,null);
 const favorite=await req("/api/favourites","POST",{...r,number:"BY123",trip:"Test"});assert.equal(favorite.status,201);
 const tracked=(await (await req("/api/flights")).json()).flights[0];assert.equal(tracked.observations[0].price,null);assert.equal(tracked.observations[0].status,"review");
});

test("Avios endpoint is private, validates and caches open BA route snapshots without SerpApi",async()=>{
 const {req}=setup(),old=globalThis.fetch;let calls=0;
 globalThis.fetch=async input=>{
   calls++;assert.equal(String(input),"https://raw.githubusercontent.com/intUnderflow/rewardflights.lucy.sh-data/main/availability.json");
   return Response.json({schema:1,t:Math.floor(Date.now()/1000),epoch:"2030-07-01",days:3,routes:{"LON-LCA":{a:{BA:"540"}},"NCL-LON":{a:{BA:"500",EI:"000"}},"LON-PFO":{a:{BA:"abc"}},"BAD":{a:{BA:"000"}}}});
 };
 try{
  assert.equal((await req("/api/avios","GET",undefined,false)).status,401);assert.equal(calls,0);
  const a=await req("/api/avios");assert.equal(a.status,200);const data=await a.json();
  assert.deepEqual(data.routes,{"LON-LCA":"540","NCL-LON":"500"});assert.equal(data.days,3);
  assert.equal((await req("/api/avios")).status,200);assert.equal(calls,1);
 }finally{globalThis.fetch=old}
});
test("Avios route/day badges use segment dates and distinguish unavailable data, no reports and stale snapshots",async()=>{
 const vm=await import("node:vm");const {HTML}=await import("./dashboard.mjs");const el={},document={getElementById(id){return el[id]??={}}},context={document,fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(HTML.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 const legs=vm.runInNewContext('aviosLegs({number:"BA100+BA200",depart:"2030-07-01 09:00",segments:[{from:"NCL",to:"LHR",number:"BA100",depart:"2030-07-01 09:00"},{from:"LGW",to:"LCA",number:"BA200",depart:"2030-07-02 01:00"}]})',context);
 assert.equal(legs.length,2);assert.equal(legs[0].to,"LON");assert.equal(legs[1].from,"LON");assert.equal(legs[1].day,"2030-07-02");
 const render=vm.runInNewContext("renderAvios",context),now=Date.parse("2027-01-02T18:00:00Z");
 const feed={epoch:"2030-07-01",days:3,updated_at:"2027-01-02T00:00:00Z",routes:{"NCL-LON":"500","LON-LCA":"040"}};
 const html=render(legs,feed,now);assert.match(html,/Economy reported/);assert.match(html,/Business reported/);assert.match(html,/not a confirmed seat on this flight/);
 assert.match(render([{...legs[1],day:"2030-07-03"}],feed,now),/No seats reported/);
 assert.match(render([{...legs[1],day:"2030-07-04"}],feed,now),/Availability unknown/);
 assert.match(render(legs,feed,now+48*3600000),/Snapshot outdated/);
 assert.doesNotMatch(render(legs,feed,now+48*3600000),/Economy reported/);
});

test("shortlisted pairs reuse tracked legs, reject mismatched routes and remove only the pair",async()=>{
 const {req,db}=setup(),out={trip:"Cyprus",origin:"NCL",destination:"LCA",departure:"2030-07-01",flight_number:"BA100",bag_fee:20},back={trip:"Cyprus",origin:"PFO",destination:"NCL",departure:"2030-07-10",flight_number:"BY200",bag_fee:0};
 const a=await (await req("/api/flights","POST",out)).json(),b=await (await req("/api/flights","POST",back)).json();
 const bad=await (await req("/api/flights","POST",{...back,origin:"MAN",flight_number:"XX300"})).json();
 assert.equal((await req("/api/pairs","POST",{trip:"Cyprus",outbound_id:a.id,inbound_id:bad.id})).status,400);
 assert.equal((await req("/api/pairs","POST",{trip:"Cyprus",outbound_id:b.id,inbound_id:a.id})).status,400);
 const input={trip:"Cyprus",outbound_id:a.id,inbound_id:b.id};
 assert.equal((await req("/api/pairs","POST",input,false)).status,401);
 const resp=await req("/api/pairs","POST",input);assert.equal(resp.status,201);const p=await resp.json();
 const payload=await (await req("/api/flights")).json();assert.equal(payload.pairs.length,1);assert.equal(payload.pairs[0].id,p.id);assert.equal(payload.flights.length,3);
 assert.equal((await (await req("/api/pairs","POST",input)).json()).id,p.id);
 assert.equal((await req("/api/pairs/"+p.id,"DELETE")).status,200);
 const after=await (await req("/api/flights")).json();assert.equal(after.pairs.length,0);assert.equal(after.flights.length,3);
});
test("private read-only report link excludes unauthorised callers, can be rotated and revoked, and never starts fare searches",async()=>{
 const {env,req,db}=setup(),old=globalThis.fetch;let queries=0;
 globalThis.fetch=async input=>{assert.equal(new URL(input).pathname,"/account.json");queries++;return Response.json({plan_monthly_price:0,this_month_usage:15,plan_searches_left:235,searches_per_month:250})};
 try{
  await req("/api/flights","POST",flight());
  assert.equal((await req("/api/report")).status,401);
  assert.equal((await req("/api/report-access","POST",undefined,false)).status,401);
  assert.equal((await req("/api/report-access","POST",undefined,true,"https://other.example")).status,403);
  const a=await (await req("/api/report-access","POST")).json(),token=new URL(a.link).hash.slice(1);
  assert.match(token,/^[0-9a-f]{64}$/);assert.notEqual(db.prepare("SELECT token_hash FROM report_access").get().token_hash,token);
  const request=(key,route="/api/report",method="GET")=>worker.fetch(new Request("https://test.example"+route,{method,headers:{"Authorization":"Bearer "+key,"Origin":"https://test.example"}}),env,{});
  const first=await request(token);assert.equal(first.status,200);const data=await first.json();assert.equal(data.flights.length,1);assert.equal(data.usage.used,15);assert.equal(queries,1);
  assert.equal((await request(token,"/api/flights")).status,401);
  assert.equal((await request(token,"/api/report-access","POST")).status,401);
  const b=await (await req("/api/report-access","POST")).json(),newToken=new URL(b.link).hash.slice(1);
  assert.equal((await request(token)).status,401);assert.equal((await request(newToken)).status,200);
  assert.equal((await req("/api/report-access","DELETE")).status,200);assert.equal((await request(newToken)).status,401);
  assert.equal(queries,2);
 }finally{globalThis.fetch=old}
});
test("pair guidance compares only joint same-day observations and labels missing current fares",async()=>{
 const vm=await import("node:vm");const {HTML}=await import("./dashboard.mjs");const el={},document={getElementById(id){return el[id]??={}}},context={document,fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(HTML.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 const fn=vm.runInNewContext("jointPair",context),now=new Date(),date=now.toISOString().slice(0,10),y=new Date(now-86400000).toISOString().slice(0,10),older=new Date(now-172800000).toISOString().slice(0,10),abo={departure:"2030-07-01",bag_fee:20};
 const out={...abo,observations:[{status:"ok",day:date,price:90,rate:1.2},{status:"ok",day:y,price:120},{status:"ok",day:older,price:1}]};
 const back={...abo,observations:[{status:"ok",day:date,price:100,rate:1.2},{status:"ok",day:y,price:110}]};
 const s=fn(out,back);assert.equal(s.base,190);assert.equal(s.total,230);assert.equal(s.low,190);assert.equal(s.change,-40);assert.match(s.guidance,/observed low/);
 assert.equal(fn(out,{...back,observations:[{status:"review",day:date,price:9951},...back.observations.slice(1)]}).base,null);
});


test("BA reward estimates use both segments, 2027 peak dates and cabin-specific comparisons",async()=>{
 const {estimateAvios}=await import("./dashboard.mjs");
 const o={number:"BA100+BA200",segments:[{from:"NCL",to:"LHR",number:"BA100",depart:"2027-06-18",airline:"British Airways"},{from:"LHR",to:"LCA",number:"BA200",depart:"2027-06-18",airline:"British Airways"}]};
 let e=estimateAvios(o,194);assert.equal(e.economy.points_min,27500);assert.equal(e.economy.points_max,27500);assert.equal(e.economy.estimated_cash_gbp,5);assert.equal(e.business.points_min,48000);assert.equal(e.business.estimated_cash_gbp,40);assert.equal(e.economy.value_min_pence,.69);assert.equal(e.economy.recommendation,"Prefer cash");assert.equal(e.business.break_even_min_gbp,520);assert.equal(e.business.value_min_pence,undefined);
 e=estimateAvios({...o,segments:o.segments.map(s=>({...s,depart:"2027-06-17"}))},400);assert.equal(e.economy.points_min,25000);assert.equal(e.business.points_min,43250);assert.equal(e.economy.recommendation,"Consider Avios");
 e=estimateAvios({...o,segments:o.segments.map(s=>({...s,depart:"2030-07-01"}))});assert.equal(e.economy.points_min,25000);assert.equal(e.economy.points_max,27500);assert.equal(e.economy.recommendation,undefined);
 assert.ok(estimateAvios({...o,segments:[{...o.segments[0],airline:"American Airlines"}]},194).reason);
 assert.ok(estimateAvios({...o,segments:[{...o.segments[0],to:"XYZ"}]},194).reason);
 assert.equal(estimateAvios({number:"FR123",segments:[{number:"FR123",from:"NCL",to:"PFO"}]},194),null);
});

test("Avios flags highlight 1.5p and 2p thresholds without overstating uncertain pricing",async()=>{
 const {estimateAvios}=await import("./dashboard.mjs");
 const o={number:"BA123",segments:[{from:"LHR",to:"LCA",number:"BA123",depart:"2027-06-17"}]};
 assert.equal(estimateAvios(o,227.5).economy.value_flag,"standout");
 assert.equal(estimateAvios(o,302.5).economy.value_flag,"excellent");
 assert.equal(estimateAvios(o,200).economy.value_flag,null);
 assert.equal(estimateAvios(o,227.5).business.standout_min_gbp,421.25);
 const unknown={...o,segments:[{...o.segments[0],depart:"2028-06-17"}]};
 assert.equal(estimateAvios(unknown,227.5).economy.value_flag,"possible_standout");
 assert.equal(estimateAvios(o).economy.value_flag,undefined);
 const vm=await import("node:vm"),{HTML}=await import("./dashboard.mjs"),el={},context={document:{getElementById(id){return el[id]??={}}},fetch:()=>new Promise(()=>{})};
 vm.runInNewContext(HTML.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 const render=vm.runInNewContext("aviosPrice",context);
 assert.match(render({...o,price:227.5}),/Standout value · 1.5p\+/);
 assert.match(render({...o,price:302.5}),/Excellent value · 2p\+/);
 assert.doesNotMatch(render({...o,price:200}),/Standout value · 1.5p\+/);
});
