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
