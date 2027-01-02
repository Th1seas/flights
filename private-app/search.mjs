// Shared search cache and rate guard for interactive discovery and daily watchlist.
const CAP=200, MAX_OPTIONS=100, FX_URL="https://www.revolut.com/en-GB/currency-converter/convert-gbp-to-eur-exchange-rate/";
const today=()=>new Date().toISOString().slice(0,10);
const stamp=()=>new Date().toISOString();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const unhex=s=>Uint8Array.from(s.match(/../g),b=>parseInt(b,16));
const encoder=new TextEncoder();
const routeKey=r=>[r.origin,r.destination,r.departure].join("|");
const CY=new Set(["LCA","PFO"]);
const airports=a=>a==="CYPRUS"?["LCA","PFO"]:[a];
export const groupRoute=r=>CY.has(r.origin)&&CY.has(r.destination)?r:({...r,origin:CY.has(r.origin)?"CYPRUS":r.origin,destination:CY.has(r.destination)?"CYPRUS":r.destination});
const matches=(option,r)=>airports(r.origin).includes(option.segments[0].from)&&airports(r.destination).includes(option.segments.at(-1).to);
const filtered=(cache,r)=>cache&&({...cache,options:cache.options.filter(o=>matches(o,r))});
export class SearchError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export function route(input){
  const origin=String(input.origin||"").trim().toUpperCase(),destination=String(input.destination||"").trim().toUpperCase(),departure=String(input.departure||"");
  if(!(/^[A-Z]{3}$/.test(origin)||origin==="CYPRUS")||!(/^[A-Z]{3}$/.test(destination)||destination==="CYPRUS")||airports(origin).some(x=>airports(destination).includes(x)))throw new SearchError("Choose two different airport codes.");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(departure)||!Number.isFinite(Date.parse(departure))||new Date(departure).toISOString().slice(0,10)!==departure||departure<today())throw new SearchError("Choose a valid future departure date.");
  return {origin,destination,departure};
}
const flightNo=s=>String(s||"").toUpperCase().replace(/\s/g,"");
const safeText=(s,max=100)=>String(s||"").slice(0,max);
const validPrice=p=>Number.isFinite(p)&&p>0&&p<10000;
// TUI's old booking platform has surfaced near-£10,000 placeholders for summer 2027 UK departures.
const tuiMigrationQuote=o=>o.price>=9000&&String(o.depart||"").slice(0,10)>="2027-05-01"&&o.stops===0&&(/^(BY|TOM)[0-9]/i.test(o.number||"")||/^TUI(?: Airways)?$/i.test(o.airline||""));
const sanitizeOption=o=>tuiMigrationQuote(o)?{...o,price:null,price_issue:"TUI booking migration: unreliable provider quote"}:o.price!=null&&!validPrice(o.price)?{...o,price:null,price_issue:"Unreliable provider quote"}:o;
const effectivePrice=o=>validPrice(o.price)?o.price:Infinity;
export function parseOptions(result,r){
  const found=new Map();
  let search_url=null;try{const u=new URL(result.search_metadata?.google_flights_url);if(u.protocol==="https:"&&u.hostname==="www.google.com"&&u.pathname.startsWith("/travel/flights"))search_url=u.href;}catch{}
  const options=[...(Array.isArray(result.best_flights)?result.best_flights:[]),...(Array.isArray(result.other_flights)?result.other_flights:[])];
  for(const item of options.slice(0,250)){
    const parts=item.flights;
    if(!Array.isArray(parts)||parts.length<1||parts.length>4||!Number.isFinite(item.price)||item.price<=0||!Number.isFinite(item.total_duration)||item.total_duration<=0)continue;
    const segments=parts.map(f=>({number:flightNo(f.flight_number),airline:safeText(f.airline,80),from:safeText(f.departure_airport?.id,3),to:safeText(f.arrival_airport?.id,3),depart:safeText(f.departure_airport?.time,30),arrive:safeText(f.arrival_airport?.time,30),duration:Number(f.duration)||null}));
    if(segments.some(s=>!(/^[A-Z0-9]{2,3}[0-9]{1,5}[A-Z]?$/.test(s.number))||!/^[A-Z]{3}$/.test(s.from)||!/^[A-Z]{3}$/.test(s.to)||!/^\d{4}-\d{2}-\d{2}/.test(s.depart)||!/^\d{4}-\d{2}-\d{2}/.test(s.arrive)))continue;
    if(!airports(r.origin).includes(segments[0].from)||!airports(r.destination).includes(segments.at(-1).to)||!segments[0].depart.startsWith(r.departure))continue;
    if(segments.some((s,i)=>i>0&&segments[i-1].to!==s.from))continue; // do not silently offer airport transfers as normal connections
    const number=segments.map(s=>s.number).join("+");
    const option=sanitizeOption({number,airline:[...new Set(segments.map(s=>s.airline).filter(Boolean))].join(" / "),depart:segments[0].depart,arrive:segments.at(-1).arrive,duration:Math.round(item.total_duration),stops:segments.length-1,price:Math.round(item.price),segments,...(search_url?{search_url}:{})});
    // Keep exact itinerary and lowest quoted fare for that itinerary.
    const identity=[segments[0].from,segments.at(-1).to,number].join("|");const prev=found.get(identity);if(!prev||effectivePrice(option)<effectivePrice(prev))found.set(identity,option);
  }
  return [...found.values()].sort((a,b)=>effectivePrice(a)-effectivePrice(b)||a.duration-b.duration).slice(0,MAX_OPTIONS);
}
export function rankOptions(options,mode="best"){
  const candidates=[...options];
  // Transparent trade-off: extra £12 equivalent per flight hour and £45 per stop.
  const score=o=>effectivePrice(o)+o.duration*0.2+o.stops*45+(o.price>=2000?10000:0);
  const tie=(a,b)=>effectivePrice(a)-effectivePrice(b)||a.duration-b.duration||a.number.localeCompare(b.number);
  const paphos=o=>o.segments[0].from==="PFO"||o.segments.at(-1).to==="PFO"?1:0;
  return candidates.sort((a,b)=>Number(!validPrice(a.price))-Number(!validPrice(b.price))||(mode==="cheap"?tie(a,b):mode==="fast"?a.duration-b.duration||a.stops-b.stops||tie(a,b):((a.stops===0?0:1)-(b.stops===0?0:1))||(score(a)+50*paphos(a))-(score(b)+50*paphos(b))||a.stops-b.stops||tie(a,b)));
}
export function parseRate(html){
  const marker=html.toLowerCase().indexOf("our current rate");
  const windows=marker>=0?[html.slice(Math.max(0,marker-100),marker+5000),html.slice(0,500000)]:[html.slice(0,500000)];
  for(const part of windows){
    const normalized=part.replace(/&pound;|&#163;|&#xA3;/gi,"£").replace(/&euro;|&#8364;|&#x20AC;/gi,"€").replace(/&nbsp;|&#160;/gi," ").replace(/<[^>]*>/g," ").replace(/\s+/g," ");
    const m=normalized.match(/£\s*1(?:\.00)?\s*=\s*€\s*([0-9]+[.,][0-9]{2,6})/);
    if(m){const rate=Number(m[1].replace(",","."));if(rate>0.5&&rate<2)return rate;}
  }
  return null;
}
async function fx(env,day=today()){
  const cached=await env.DB.prepare("SELECT rate,checked_at FROM fx_rates WHERE day=?").bind(day).first();
  return cached||{rate:null,checked_at:null};
}
// Published via a verified public Revolut quote, not an authenticated bank API.
// This also updates same-day estimates created before the daily quote was available.
export async function publishRate(env,input){
  const rate=input.rate,checked_at=String(input.checked_at||""),day=today();
  if(input.source!==FX_URL||!Number.isFinite(rate)||rate<=0.5||rate>=2||!checked_at.startsWith(day)||!Number.isFinite(Date.parse(checked_at))||Date.parse(checked_at)>Date.now()+300000)throw new SearchError("Invalid or stale Revolut quote.",400);
  const old=await env.DB.prepare("SELECT rate,checked_at FROM fx_rates WHERE day=?").bind(day).first();
  const actual=old?.rate!=null?old:{rate,checked_at};
  await env.DB.prepare("INSERT INTO fx_rates(day,rate,checked_at) VALUES (?,?,?) ON CONFLICT(day) DO UPDATE SET rate=excluded.rate,checked_at=excluded.checked_at WHERE fx_rates.rate IS NULL").bind(day,actual.rate,actual.checked_at).run();
  await env.DB.prepare("UPDATE search_cache SET rate=?,rate_at=? WHERE day=? AND rate IS NULL").bind(actual.rate,actual.checked_at,day).run();
  await env.DB.prepare("INSERT OR IGNORE INTO observation_fx(flight_id,day,rate,rate_at) SELECT o.flight_id,o.day,?,? FROM observations o JOIN flights f ON o.flight_id=f.id WHERE o.day=? AND o.price IS NOT NULL").bind(actual.rate,actual.checked_at,day).run();
  return {published:true,rate:actual.rate,checked_at:actual.checked_at};
}
async function provider(env,path,params={}){
  if(!env.SERPAPI_KEY)throw new SearchError("Flight search is not configured.",503);
  const url=new URL("https://serpapi.com/"+path);
  for(const [k,v] of Object.entries({...params,api_key:env.SERPAPI_KEY}))url.searchParams.set(k,String(v));
  try{
    const res=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(80000)});
    if(!res.ok)throw Error();
    return await res.json();
  }catch{throw new SearchError("Flight data provider unavailable. Try again later.",502);}
}
export function availableBudget(info){
  if(info.plan_monthly_price===null||info.plan_monthly_price===undefined||String(info.plan_monthly_price).trim()===""||Number(info.plan_monthly_price)!==0||info.this_month_usage===null||info.plan_searches_left===null||!Number.isFinite(Number(info.this_month_usage))||!Number.isFinite(Number(info.plan_searches_left)))throw new SearchError("Cannot verify free plan or remaining searches. No paid search was made.",503);
  return Math.max(0,Math.floor(Math.min(CAP-Number(info.this_month_usage),Number(info.plan_searches_left))));
}
async function reserveForTracked(env,r,day,renewal){
  const groups=(await env.DB.prepare("SELECT DISTINCT origin,destination,departure FROM flights WHERE active=1 AND departure>=?").bind(day).all()).results;
  const d=new Date(day+"T00:00:00Z");
  const validRenewal=typeof renewal==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(renewal)&&Date.parse(renewal)>Date.parse(day)&&Date.parse(renewal)-Date.parse(day)<=35*86400000;
  const monthEnd=new Date(validRenewal?Date.parse(renewal)-86400000:d.getTime()+30*86400000).toISOString().slice(0,10);
  let reserve=0;
  for(const g of new Map(groups.map(g=>[routeKey(groupRoute(g)),groupRoute(g)])).values()){
    const through=g.departure<monthEnd?g.departure:monthEnd;
    const days=Math.max(0,Math.round((Date.parse(through)-Date.parse(day))/86400000)+1);
    reserve+=days;
    const cached=await env.DB.prepare("SELECT 1 FROM search_cache WHERE search_key=? AND day=?").bind(routeKey(g),day).first();
    if(cached||(r&&routeKey(g)===routeKey(r)))reserve--;
  }
  return Math.max(0,reserve);
}
function decodeCache(row){
  return row?{...row,options:JSON.parse(row.results||"[]").map(sanitizeOption),cached:true}:null;
}
async function cacheKey(env,key,day=today()){
  return decodeCache(await env.DB.prepare("SELECT day,checked_at,status,results,rate,rate_at FROM search_cache WHERE search_key=? AND day=?").bind(key,day).first());
}
export async function cachedSearch(env,r,day=today()){
  const exact=await cacheKey(env,routeKey(r),day);if(exact)return exact;
  const grouped=groupRoute(r);
  if(routeKey(grouped)!==routeKey(r)&&grouped.origin!==grouped.destination)return filtered(await cacheKey(env,routeKey(grouped),day),r);
  return null;
}
export async function usage(env){
  const info=await provider(env,"account.json"),available=availableBudget(info);
  const reserve=await reserveForTracked(env,null,today(),info.plan_renewal_date);
  return {used:Number(info.this_month_usage),plan_limit:Number(info.searches_per_month)||Number(info.this_month_usage)+Number(info.plan_searches_left),remaining:Number(info.plan_searches_left),app_remaining:available,tracking_reserve:reserve,shortfall:Math.max(0,reserve-available),manual_remaining:Math.max(0,available-reserve),renewal:typeof info.plan_renewal_date==="string"?info.plan_renewal_date:null};
}
async function claimLock(env){
  const owner=crypto.randomUUID(),now=Date.now();
  const lock=await env.DB.prepare("INSERT INTO search_mutex(id,owner,expires) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE search_mutex.expires<?").bind(owner,now+120000,now).run();
  if(!lock.meta.changes)throw new SearchError("Another flight search is running. Please try again in a moment.",409);
  return owner;
}
export async function calendarSearch(env,input){
  const r=route(input),day=today();
  if(r.origin==="CYPRUS"||r.destination==="CYPRUS")throw new SearchError("Use the date buttons for combined Cyprus searches, or select a specific airport for price previews.");
  const shift=n=>new Date(Date.parse(r.departure)+n*86400000).toISOString().slice(0,10);
  const start=shift(-1)<day?day:shift(-1),end=shift(1),key="calendar|"+routeKey(r);
  let existing=await cacheKey(env,key,day);if(existing)return {...existing,prices:existing.options.filter(x=>validPrice(x.price))};
  const owner=await claimLock(env);
  try{
    existing=await cacheKey(env,key,day);if(existing)return {...existing,prices:existing.options.filter(x=>validPrice(x.price))};
    const info=await provider(env,"account.json");if(availableBudget(info)<=await reserveForTracked(env,null,day,info.plan_renewal_date))throw new SearchError("Free allowance reserved for daily tracking.",429);
    const result=await provider(env,"search.json",{engine:"google_flights_calendar",departure_id:r.origin,arrival_id:r.destination,type:2,date_range_start:start,date_range_end:end,currency:"GBP",gl:"uk",hl:"en",stops:0});
    if(result.error&&!Array.isArray(result.prices))throw new SearchError("Calendar prices are unavailable.",502);
    const prices=(Array.isArray(result.prices)?result.prices:[]).filter(x=>typeof x.outbound_date==="string"&&x.outbound_date>=start&&x.outbound_date<=end&&validPrice(x.price)).map(x=>({date:x.outbound_date,price:Math.round(x.price)}));
    const exchange=await fx(env,day),checked_at=stamp();
    await env.DB.prepare("INSERT INTO search_cache(search_key,day,checked_at,status,results,rate,rate_at) VALUES (?,?,?,?,?,?,?)").bind(key,day,checked_at,"ok",JSON.stringify(prices),exchange.rate,exchange.checked_at).run();
    return {prices,checked_at,rate:exchange.rate,cached:false};
  }finally{await env.DB.prepare("DELETE FROM search_mutex WHERE id=1 AND owner=?").bind(owner).run();}
}
export async function search(env,input,{interactive=true}={}){
  const requested=route(input),day=today();
  const g=groupRoute(requested);const r=!interactive&&g.origin!==g.destination?g:requested,key=routeKey(r);
  let existing=await cachedSearch(env,requested,day);if(existing)return existing;
  const owner=await claimLock(env);
  try{
    existing=await cachedSearch(env,requested,day);if(existing)return existing;
    const info=await provider(env,"account.json"),credit=availableBudget(info);
    const reserve=interactive?await reserveForTracked(env,r,day,info.plan_renewal_date):0;
    if(credit<=reserve)throw new SearchError(interactive?"Free search limit reserved for your daily watchlist. Try a previously searched route/date.":"Free monthly search budget reached.",429);
    const fetched=stamp();
    const result=await provider(env,"search.json",{engine:"google_flights",departure_id:airports(r.origin).join(","),arrival_id:airports(r.destination).join(","),outbound_date:r.departure,type:2,stops:0,currency:"GBP",gl:"uk",hl:"en",deep_search:"true"});
    const err=String(result.error||"").toLowerCase();
    if(err&&!err.includes("any results")&&!err.includes("no results"))throw new SearchError("Flight provider did not return reliable results.",502);
    const options=parseOptions(result,r);
    let charged=null;if(!interactive){try{const after=await provider(env,"account.json"),delta=Number(after.this_month_usage)-Number(info.this_month_usage);if(Number.isInteger(delta)&&delta>=0&&delta<=1)charged=delta;}catch{}}
    const exchange=await fx(env,day);
    await env.DB.prepare("INSERT INTO search_cache(search_key,day,checked_at,status,results,rate,rate_at) VALUES (?,?,?,?,?,?,?)").bind(key,day,fetched,"ok",JSON.stringify(options),exchange.rate,exchange.checked_at).run();
    return filtered({day,checked_at:fetched,status:"ok",options,rate:exchange.rate,rate_at:exchange.checked_at,cached:false,charged},requested);
  }finally{
    await env.DB.prepare("DELETE FROM search_mutex WHERE id=1 AND owner=?").bind(owner).run();
  }
}
export async function record(env,f,cache,option){
  const price=option?.price??null;
  let status=option?.price_issue?"review":price==null?"not_returned":"ok";
  if(price!=null){
    const past=(await env.DB.prepare("SELECT price FROM observations WHERE flight_id=? AND status='ok' ORDER BY checked_at DESC LIMIT 14").bind(f.id).all()).results.map(x=>x.price).sort((a,b)=>a-b);
    const mid=Math.floor(past.length/2),median=past.length?(past.length%2?past[mid]:(past[mid-1]+past[mid])/2):0;
    if(price>=2000||(median>0&&price>5*median&&price-median>300))status="review";
  }
  await env.DB.prepare("INSERT OR IGNORE INTO observations(flight_id,checked_at,day,status,price,detail) VALUES (?,?,?,?,?,?)").bind(f.id,cache.checked_at,cache.day,status,price,option?.price_issue??null).run();
  if(price!=null&&cache.rate!=null)await env.DB.prepare("INSERT OR IGNORE INTO observation_fx(flight_id,day,rate,rate_at) VALUES (?,?,?,?)").bind(f.id,cache.day,cache.rate,cache.rate_at).run();
  if(option)await env.DB.prepare("INSERT INTO flight_metadata(flight_id,airline,depart,arrive,duration,stops,segments) VALUES (?,?,?,?,?,?,?) ON CONFLICT(flight_id) DO UPDATE SET airline=excluded.airline,depart=excluded.depart,arrive=excluded.arrive,duration=excluded.duration,stops=excluded.stops,segments=excluded.segments").bind(f.id,option.airline,option.depart,option.arrive,option.duration,option.stops,JSON.stringify(option.segments)).run();
  return status;
}
export async function authorizedService(request,env){
  const sig=request.headers.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if(!sig||!env.SERPAPI_KEY)return false;
  const key=await crypto.subtle.importKey("raw",encoder.encode(env.SERPAPI_KEY),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return crypto.subtle.verify("HMAC",key,unhex(sig),encoder.encode("flightwatch-daily-service-v1"));
}
export async function dailyNext(env){
  const day=today(),g=await env.DB.prepare("SELECT f.origin,f.destination,f.departure FROM flights f WHERE f.active=1 AND f.departure>=? AND NOT EXISTS (SELECT 1 FROM observations o WHERE o.flight_id=f.id AND o.day=?) GROUP BY f.origin,f.destination,f.departure ORDER BY f.departure,f.origin,f.destination LIMIT 1").bind(day,day).first();
  if(!g)return {done:true,checked:0};
  const items=(await env.DB.prepare("SELECT f.id,f.flight_number FROM flights f WHERE f.active=1 AND f.origin=? AND f.destination=? AND f.departure=? AND NOT EXISTS (SELECT 1 FROM observations o WHERE o.flight_id=f.id AND o.day=?)").bind(g.origin,g.destination,g.departure,day).all()).results;
  let cache;
  try{cache=await search(env,g,{interactive:false});}
  catch(e){
    if(e.status===409)throw e; // retry busy lock without falsely marking prices unavailable
    const status=e.status===429?"budget":"error";
    for(const f of items)await env.DB.prepare("INSERT OR IGNORE INTO observations(flight_id,checked_at,day,status,price) VALUES (?,?,?,?,NULL)").bind(f.id,stamp(),day,status).run();
    return {done:false,checked:items.length,searches:0,issue:status};
  }
  for(const f of items)await record(env,f,cache,cache.options.find(o=>o.number===f.flight_number));
  return {done:false,checked:items.length,searches:cache.cached?0:1,charged:cache.cached?0:cache.charged};
}
