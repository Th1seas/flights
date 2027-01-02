import { HTML, estimateAvios } from "./dashboard.mjs";
import { configured, authenticated, verifyPassword, sessionCookie, expiredCookie, loginPage } from "./auth.mjs";
import { route, search, cachedSearch, record, dailyNext, authorizedService, rankOptions, SearchError, publishRate, usage, calendarSearch } from "./search.mjs";
// Open, independently collected route/day Avios data. No user travel details are sent to the source.
const AVIOS_URL="https://raw.githubusercontent.com/intUnderflow/rewardflights.lucy.sh-data/main/availability.json";
let awardCache=null,awardRequest=null;
export async function rewardAvailability(){
  if(awardCache&&Date.now()-awardCache.fetchedAt<60*60*1000)return awardCache.data;
  if(awardRequest)return awardRequest;
  awardRequest=(async()=>{
    try{
      const res=await fetch(AVIOS_URL,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(6000)});
      if(!res.ok)throw Error();
      const raw=await res.text();if(raw.length>2000000)throw Error();
      const v=JSON.parse(raw);
      if(v.schema!==1||!/^\d{4}-\d{2}-\d{2}$/.test(v.epoch)||!Number.isFinite(Date.parse(v.epoch))||!Number.isInteger(v.days)||v.days<1||v.days>1000||!Number.isFinite(v.t)||v.t<=0||v.t*1000>Date.now()+300000||!v.routes||Array.isArray(v.routes)||typeof v.routes!=="object")throw Error();
      const routes={};
      for(const [key,r] of Object.entries(v.routes)){
        const availability=r?.a?.BA;
        if(/^[A-Z]{3}-[A-Z]{3}$/.test(key)&&typeof availability==="string"&&availability.length===v.days&&/^[0-9A-F]+$/.test(availability))routes[key]=availability;
      }
      if(!Object.keys(routes).length)throw Error();
      const data={epoch:v.epoch,days:v.days,updated_at:new Date(v.t*1000).toISOString(),routes};
      awardCache={data,fetchedAt:Date.now()};return data;
    }catch{if(awardCache)return awardCache.data;throw new SearchError("Reward-seat data unavailable.",502);}
    finally{awardRequest=null;}
  })();
  return awardRequest;
}
const MAX_ACTIVE_SEARCHES=6;
const MAX_ACTIVE_FLIGHTS=30;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Frame-Options":"DENY",
  "Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const response=(body,status=200,type="application/json; charset=utf-8")=>new Response(type.startsWith("application/json")?JSON.stringify(body):body,{status,headers:{...headers,"Content-Type":type}});
const error=(message,status=400)=>response({error:message},status);
const day=()=>new Date().toISOString().slice(0,10);
function normalize(input,allowMulti=false) {
  const num=v=>v===""||v==null?null:Number(v);
  const airport=v=>String(v||"").trim().toUpperCase();
  const result={trip:String(input.trip||"").trim(),origin:airport(input.origin),destination:airport(input.destination),
    departure:String(input.departure||""),flight_number:String(input.flight_number||"").toUpperCase().replace(/\s/g,""),
    target:null,bag_fee:num(input.bag_fee)};
  if(!result.trip||result.trip.length>60)throw Error("Enter a trip name (up to 60 characters).");
  if(!/^[A-Z]{3}$/.test(result.origin)||!/^[A-Z]{3}$/.test(result.destination)||result.origin===result.destination)throw Error("Enter two different three-letter airport codes.");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(result.departure)||!Number.isFinite(Date.parse(result.departure))||new Date(result.departure).toISOString().slice(0,10)!==result.departure||result.departure<day())throw Error("Choose a valid future departure date.");
  if(!(allowMulti?/^[A-Z0-9]{2,3}[0-9]{1,5}[A-Z]?(?:\+[A-Z0-9]{2,3}[0-9]{1,5}[A-Z]?){0,3}$/:/^[A-Z0-9]{2,3}[0-9]{1,5}[A-Z]?$/).test(result.flight_number))throw Error("Enter a flight number, e.g. XX123.");
  if(result.bag_fee!==null&&(!Number.isFinite(result.bag_fee)||Math.abs(result.bag_fee*100-Math.round(result.bag_fee*100))>0.00001||result.bag_fee<0||result.bag_fee>10000))throw Error("Enter a non-negative bag fee, up to two decimal places.");
  return result;
}
async function list(env){
  const flights=(await env.DB.prepare("SELECT f.*,m.airline,m.depart,m.arrive,m.duration,m.stops,m.segments FROM flights f LEFT JOIN flight_metadata m ON m.flight_id=f.id WHERE f.active=1 AND f.departure>=? ORDER BY f.trip,f.departure,f.id").bind(day()).all()).results;
  const rows=(await env.DB.prepare("SELECT o.*,x.rate,x.rate_at FROM observations o JOIN flights f ON o.flight_id=f.id LEFT JOIN observation_fx x ON x.flight_id=o.flight_id AND x.day=o.day WHERE f.active=1 AND f.departure>=? ORDER BY o.checked_at DESC").bind(day()).all()).results;
  const byId={};
  for(const row of rows)(byId[row.flight_id]??=[]).push(row);
  return flights.map(({target,...f})=>({...f,observations:byId[f.id]||[]}));
}
async function listPairs(env){
 return (await env.DB.prepare("SELECT p.* FROM trip_pairs p JOIN flights a ON a.id=p.outbound_id JOIN flights b ON b.id=p.inbound_id WHERE a.active=1 AND b.active=1 AND a.departure>=? AND b.departure>=? ORDER BY p.trip,p.created_at").bind(day(),day()).all()).results;
}
const tripAirport=a=>["LCA","PFO"].includes(a)?"CYPRUS":["LHR","LGW","LCY","LTN","STN","SEN"].includes(a)?"LON":a;
async function savePair(env,input){
 const trip=String(input.trip||"").trim(),a=String(input.outbound_id||""),b=String(input.inbound_id||"");
 if(!trip||trip.length>60||a===b||!(/^[a-f0-9-]{36}$/.test(a)&&/^[a-f0-9-]{36}$/.test(b)))return error("Choose two tracked flights and a trip name.");
 const query=id=>env.DB.prepare("SELECT f.*,m.depart,m.arrive FROM flights f LEFT JOIN flight_metadata m ON m.flight_id=f.id WHERE f.id=? AND f.active=1 AND f.departure>=?").bind(id,day()).first();
 const [out,back]=await Promise.all([query(a),query(b)]);
 if(!out||!back)return error("Both flights must be in your active watchlist.",409);
 if(tripAirport(out.origin)!==tripAirport(back.destination)||tripAirport(out.destination)!==tripAirport(back.origin)||back.departure<out.departure||(out.arrive&&back.depart&&back.depart<out.arrive))return error("Choose a return that reverses the trip and departs after arrival.");
 const found=await env.DB.prepare("SELECT id FROM trip_pairs WHERE trip=? AND outbound_id=? AND inbound_id=?").bind(trip,a,b).first();
 if(found)return response({id:found.id,existing:true});
 if((await listPairs(env)).length>=30)return error("Remove an unused shortlisted pair first (maximum 30).",409);
 const id=crypto.randomUUID();
 await env.DB.prepare("INSERT OR IGNORE INTO trip_pairs(id,trip,outbound_id,inbound_id,created_at) VALUES (?,?,?,?,?)").bind(id,trip,a,b,new Date().toISOString()).run();
 const saved=await env.DB.prepare("SELECT id FROM trip_pairs WHERE trip=? AND outbound_id=? AND inbound_id=?").bind(trip,a,b).first();
 return response({id:saved.id},201);
}
const reportHash=async token=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
async function reportAllowed(request,env){
 const auth=request.headers.get("Authorization")||"",match=auth.match(/^Bearer ([0-9a-f]{64})$/);
 if(!match)return false;
 return !!await env.DB.prepare("SELECT id FROM report_access WHERE id=1 AND token_hash=?").bind(await reportHash(match[1])).first();
}
function reportAwards(f,feed){
 let segments;try{segments=JSON.parse(f.segments)}catch{}
 if(!Array.isArray(segments)||!segments.length)segments=[{from:f.origin,to:f.destination,number:f.flight_number,depart:f.departure}];
 const fresh=feed&&Date.now()-Date.parse(feed.updated_at)<=36*3600000;
 const metro=a=>tripAirport(a)==="LON"?"LON":a;
 return segments.filter(s=>/^BA[0-9]/.test(s.number||"")).map(s=>{
  const route=metro(s.from)+"-"+metro(s.to),day=String(s.depart||"").slice(0,10),i=Math.round((Date.parse(day)-Date.parse(feed?.epoch))/86400000);
  const bit=fresh&&i>=0&&i<feed.days?feed.routes[route]?.[i]:null,n=parseInt(bit,16);
  return {route,day,cabins:Number.isFinite(n)?[["Economy",1],["Premium economy",2],["Business",4],["First",8]].filter(c=>n&c[1]).map(c=>c[0]):null,updated_at:feed?.updated_at??null,note:"Route/day report, not confirmed individual-flight availability."};
 });
}
function reportEstimate(f){
 let segments;try{segments=JSON.parse(f.segments)}catch{}
 if(!Array.isArray(segments)||!segments.length)segments=[{from:f.origin,to:f.destination,number:f.flight_number,depart:f.departure,airline:f.airline}];
 const latest=f.observations[0],price=latest?.status==="ok"&&latest.day===day()?latest.price:null;
 return estimateAvios({segments,number:f.flight_number,depart:f.depart||f.departure},price);
}
async function reportPayload(env){
 const [flights,pairs,stats]=await Promise.all([list(env),listPairs(env),usage(env).catch(()=>null)]);
 const feed=flights.some(f=>/(^|\+)BA[0-9]/.test(f.flight_number||""))?await rewardAvailability().catch(()=>null):null;
 return {generated_at:new Date().toISOString(),usage:stats,pairs,flights:flights.map(f=>({...f,observations:f.observations.slice(0,30),avios:reportAwards(f,feed),avios_estimate:reportEstimate(f)}))};
}
// The fragment stays in the private browser and is never sent in URLs or access logs.
const REPORT_HTML='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FlightWatch private read-only report</title><style>body{font:15px system-ui;margin:20px;max-width:1000px}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>FlightWatch daily report</h1><p id="status">Loading private snapshot…</p><pre id="report"></pre><script>(async()=>{const token=location.hash.slice(1);history.replaceState(null,"",location.pathname);try{const r=await fetch("/api/report",{headers:{Authorization:"Bearer "+token}});if(!r.ok)throw Error();document.getElementById("report").textContent=JSON.stringify(await r.json(),null,2);document.getElementById("status").textContent="Read-only snapshot. No fare search was triggered."}catch{document.getElementById("status").textContent="This report link is invalid or revoked. Generate a new one in FlightWatch."}})();</script></html>';
async function add(env,f){
  const existing=await env.DB.prepare("SELECT id,active FROM flights WHERE origin=? AND destination=? AND departure=? AND flight_number=?").bind(f.origin,f.destination,f.departure,f.flight_number).first();
  if(existing?.active)return error("This exact flight is already tracked.",409);
  const id=existing?.id||crypto.randomUUID();
  // One conditional statement: prevent concurrent additions exceeding free daily limit.
  const result=await env.DB.prepare(`INSERT INTO flights(id,trip,origin,destination,departure,flight_number,target,bag_fee,active,created_at)
  SELECT ?,?,?,?,?,?,?,?,1,? WHERE
    (SELECT COUNT(*) FROM flights WHERE active=1 AND departure>=?) < ?
    AND ((SELECT COUNT(*) FROM (SELECT DISTINCT CASE WHEN origin IN ('LCA','PFO') THEN 'CYPRUS' ELSE origin END AS a,CASE WHEN destination IN ('LCA','PFO') THEN 'CYPRUS' ELSE destination END AS b,departure FROM flights WHERE active=1 AND departure>=?)) < ?
      OR EXISTS(SELECT 1 FROM flights WHERE active=1 AND (CASE WHEN origin IN ('LCA','PFO') THEN 'CYPRUS' ELSE origin END)=(CASE WHEN ? IN ('LCA','PFO') THEN 'CYPRUS' ELSE ? END) AND (CASE WHEN destination IN ('LCA','PFO') THEN 'CYPRUS' ELSE destination END)=(CASE WHEN ? IN ('LCA','PFO') THEN 'CYPRUS' ELSE ? END) AND departure=?))
  ON CONFLICT(origin,destination,departure,flight_number) DO UPDATE SET active=1,trip=excluded.trip,target=excluded.target,bag_fee=excluded.bag_fee`)
  .bind(id,f.trip,f.origin,f.destination,f.departure,f.flight_number,f.target,f.bag_fee,new Date().toISOString(),day(),MAX_ACTIVE_FLIGHTS,day(),MAX_ACTIVE_SEARCHES,f.origin,f.origin,f.destination,f.destination,f.departure).run();
  if(!result.meta.changes)return error("Free daily allowance: six distinct grouped route/date searches and up to 30 flights. Archive an unused flight first.",409);
  return response({id},201);
}
async function body(request){
  if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))throw Error("Expected JSON.");
  const text=await request.text();if(text.length>4096)throw Error("Request too large.");
  return JSON.parse(text);
}
export default {
  async fetch(request,env,ctx){
    try{
      const url=new URL(request.url),method=request.method;
      if(url.protocol!=="https:")return error("HTTPS required.",403);
      if(!configured(env))return error("Private FlightWatch setup is incomplete.",503);
      // Only the daily service route uses its own cryptographic credential; all browser mutations retain CSRF protection.
      if(method==="POST"&&url.pathname==="/api/internal/daily"){
        if(!await authorizedService(request,env))return error("Service authorization required.",401);
        const input=await body(request);
        if(input.mode==="publish_rate")return response(await publishRate(env,input));
        if(input.verify===true){
          await env.DB.prepare("SELECT COUNT(*) AS n FROM search_cache").bind().first();
          return response({ready:true});
        }
        return response(await dailyNext(env));
      }
      if(!["GET","HEAD"].includes(method)&&request.headers.get("Origin")!==url.origin)return error("Same-origin request required.",403);
      if(method==="GET"&&url.pathname==="/report")return response(REPORT_HTML,200,"text/html; charset=utf-8");
      if(method==="GET"&&url.pathname==="/api/report"){
        if(!await reportAllowed(request,env))return error("Read-only report authorization required.",401);
        return response(await reportPayload(env));
      }
      if(method==="POST"&&url.pathname==="/login"){
        if(!env.LOGIN_LIMITER)return error("Login unavailable.",503);
        const limit=await env.LOGIN_LIMITER.limit({key:request.headers.get("CF-Connecting-IP")||"unknown"});
        if(!limit.success)return error("Too many attempts. Try again in a minute.",429);
        if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/x-www-form-urlencoded"))return error("Expected login form.",400);
        if(Number(request.headers.get("Content-Length"))>2048)return error("Request too large.",413);
        const raw=await request.text();
        if(raw.length>2048)return error("Request too large.",413);
        const password=new URLSearchParams(raw).get("password");
        if(!await verifyPassword(env,password))return response(loginPage(true),401,"text/html; charset=utf-8");
        return new Response(null,{status:303,headers:{...headers,"Location":"/","Set-Cookie":await sessionCookie(env,url.origin)}});
      }
      const signedIn=await authenticated(request,env);
      if(method==="POST"&&url.pathname==="/logout"){
        return new Response(null,{status:303,headers:{...headers,"Location":"/","Set-Cookie":expiredCookie}});
      }
      if(!signedIn){
        if(method==="GET"&&url.pathname==="/")return response(loginPage(),200,"text/html; charset=utf-8");
        return error("Sign-in required.",401);
      }
      if(method==="GET"&&url.pathname==="/")return response(HTML,200,"text/html; charset=utf-8");
      if(method==="GET"&&url.pathname==="/api/usage")return response(await usage(env));
      if(method==="GET"&&url.pathname==="/api/avios")return response(await rewardAvailability());
      if(method==="POST"&&url.pathname==="/api/calendar"){const c=await calendarSearch(env,await body(request));return response({prices:c.prices,rate:c.rate,cached:c.cached});}
      if(method==="GET"&&url.pathname==="/api/flights")return response({flights:await list(env),pairs:await listPairs(env)});
      if(method==="POST"&&url.pathname==="/api/pairs")return await savePair(env,await body(request));
      const pairMatch=url.pathname.match(/^\/api\/pairs\/([a-f0-9-]{36})$/);
      if(pairMatch&&method==="DELETE"){
        const p=await env.DB.prepare("DELETE FROM trip_pairs WHERE id=?").bind(pairMatch[1]).run();
        return p.meta.changes?response({removed:true}):error("Pair not found.",404);
      }
      if(url.pathname==="/api/report-access"&&method==="POST"){
        const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
        await env.DB.prepare("INSERT INTO report_access(id,token_hash,created_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash,created_at=excluded.created_at").bind(await reportHash(token),new Date().toISOString()).run();
        return response({link:url.origin+"/report#"+token},201);
      }
      if(url.pathname==="/api/report-access"&&method==="DELETE"){
        await env.DB.prepare("DELETE FROM report_access WHERE id=1").bind().run();return response({revoked:true});
      }
      if(method==="POST"&&url.pathname==="/api/search"){
        const result=await search(env,await body(request));
        return response({options:rankOptions(result.options),checked_at:result.checked_at,day:result.day,rate:result.rate,rate_at:result.rate_at,cached:result.cached});
      }
      if(method==="POST"&&url.pathname==="/api/favourites"){
        const input=await body(request),r=route(input),cache=await cachedSearch(env,r);
        if(!cache)return error("Search results expired. Search this route and date again.",409);
        const selected=cache.options.find(o=>o.number===input.number&&(!input.actual_origin||o.segments[0].from===input.actual_origin)&&(!input.actual_destination||o.segments.at(-1).to===input.actual_destination));
        if(!selected)return error("That flight was not found in your search results.",404);
        let f;try{f=normalize({...r,origin:selected.segments[0].from,destination:selected.segments.at(-1).to,trip:input.trip||r.origin+" → "+r.destination,flight_number:selected.number,bag_fee:input.bag_fee},true)}catch(e){return error(e.message)}
        const saved=await add(env,f);
        if(saved.status!==201)return saved;
        const {id}=await saved.json();
        await record(env,{id},cache,selected);
        return response({id},201);
      }
      if(method==="POST"&&url.pathname==="/api/flights"){let f;try{f=normalize(await body(request))}catch(e){return error(e.message)}return await add(env,f);}
      const match=url.pathname.match(/^\/api\/flights\/([a-f0-9-]{36})$/);
      if(match&&method==="DELETE"){
        const r=await env.DB.prepare("UPDATE flights SET active=0 WHERE id=? AND active=1").bind(match[1]).run();
        return r.meta.changes?response({archived:true}):error("Flight not found.",404);
      }
      if(match&&method==="PATCH"){
        const f=await env.DB.prepare("SELECT * FROM flights WHERE id=? AND active=1").bind(match[1]).first();
        if(!f)return error("Flight not found.",404);
        let b;try{const input=await body(request);b=normalize({...f,trip:input.trip??f.trip,bag_fee:input.bag_fee},true)}catch(e){return error(e.message)}
        await env.DB.prepare("UPDATE flights SET trip=?,target=?,bag_fee=? WHERE id=?").bind(b.trip,b.target,b.bag_fee,match[1]).run();
        return response({updated:true});
      }
      return error("Not found",404);
    }catch(e){if(e instanceof SearchError)return error(e.message,e.status);return error("Could not load FlightWatch. Please retry.",503);}
  }
};
export { normalize };
