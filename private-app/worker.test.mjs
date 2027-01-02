import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.mjs";

function setup(){
 const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){const stmt=db.prepare(sql);return {bind(...params){return {all:async()=>({results:stmt.all(...params)}),first:async()=>stmt.get(...params),run:async()=>({meta:stmt.run(...params)})}}}}};
 const env={DB,ALLOWED_EMAILS:"allowed@example.com"};
 const ctx={access:{getIdentity:async()=>({email:"allowed@example.com"})}};
 async function req(path,method="GET",body,auth=ctx,origin="https://test.example"){
   return worker.fetch(new Request("https://test.example"+path,{method,headers:{"Content-Type":"application/json","Origin":origin},...(body?{body:JSON.stringify(body)}:{})}),env,auth);
 }
 return {db,req};
}
const flight=(i=0)=>({trip:"Demo trip",origin:"AAA",destination:"BBB",departure:`2030-07-${String(i+1).padStart(2,"0")}`,flight_number:"XX123",target:150,bag_fee:0});
test("rejects unauthenticated and non-allowlisted users",async()=>{
 const {req}=setup();assert.equal((await req("/api/flights","GET",undefined,{})).status,403);
 assert.equal((await req("/api/flights","GET",undefined,{access:{getIdentity:async()=>({email:"other@example.com"})}})).status,403);
});
test("add, list, edit and archive",async()=>{
 const {req}=setup();let r=await req("/api/flights","POST",flight());assert.equal(r.status,201);const {id}=await r.json();
 assert.equal((await req("/api/flights","POST",flight())).status,409);
 r=await req("/api/flights","GET");assert.equal((await r.json()).flights.length,1);
 r=await req("/api/flights/"+id,"PATCH",{trip:"Updated",target:120,bag_fee:30});assert.equal(r.status,200);
 r=await req("/api/flights");assert.equal((await r.json()).flights[0].target,120);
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
 assert.equal((await req("/api/flights","POST",flight(),undefined,"https://other.example")).status,403);
});
test("dashboard delivered only to authorized user",async()=>{
 const {req}=setup();const r=await req("/");assert.equal(r.status,200);assert.match(await r.text(),/Track a flight/);
 assert.equal(r.headers.get("cache-control"),"no-store");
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
 assert.equal(state(f).label,"Book");
 assert.equal(state({...f,bag_fee:80}).label,"Wait");
 assert.equal(state({...f,bag_fee:null}).label,"Verify");
 assert.equal(state({...f,observations:[{status:"review",price:9951,day:date}]}).total,null);
 assert.equal(state({...f,observations:[{status:"ok",price:100,day:"2000-01-01"}]}).label,"Verify");
});
