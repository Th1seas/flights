export const HTML=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>FlightWatch</title>
<style>
:root{color-scheme:light dark;--accent:#147b69;--line:#8885;--surface:#8881}*{box-sizing:border-box}body{font:16px system-ui;margin:auto;max-width:760px;padding:24px 16px 48px;line-height:1.45}h1{font-size:30px;margin:0}h2{font-size:20px;margin:24px 0 8px}p{margin:8px 0}small,.muted{opacity:.77}.top{display:flex;align-items:center;justify-content:space-between;gap:12px}.summary,article,.card{border:1px solid var(--line);border-radius:16px;padding:16px;margin:12px 0}.summary{background:#147b6915}button,input,select{font:inherit;padding:10px;border:1px solid var(--line);border-radius:9px;min-width:0}button{cursor:pointer;background:var(--surface)}button.primary,button[aria-pressed=true]{color:white;background:var(--accent);border-color:var(--accent)}button:disabled{opacity:.6;cursor:default}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.row>*{flex:1}label{display:block;font-size:14px;font-weight:600;margin:8px 0}label input,label select{display:block;width:100%;margin-top:5px}.price{font-size:26px;font-weight:750}.euro{font-size:18px;font-weight:600;opacity:.8}.pill{display:inline-block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:4px 9px;border-radius:22px;border:1px solid}.low,.down{color:#0a8c68}.verify,.up{color:#c77700}.current{color:#64748b}article h3{margin:0 0 4px;font-size:17px}svg{width:100%;height:44px}.actions{display:flex;justify-content:space-between;gap:8px;margin-top:12px;flex-wrap:wrap}.actions button{font-size:14px}.notice{font-size:14px;margin:8px 0}.error{color:#b43e30;min-height:1.2em}.tabs{display:flex;gap:9px;margin:18px 0}.tabs button{flex:1;font-weight:700}.sort{display:flex;gap:6px;flex-wrap:wrap}.sort button{font-size:14px}.flight-details{font-size:14px}.flight-details strong{font-size:18px}.search-head{display:flex;gap:10px;justify-content:space-between;align-items:baseline}.watch-star{font-weight:700;white-space:nowrap}.inline{display:inline-flex;align-items:center;gap:7px}.inline input{width:auto;margin:0}.tag{background:var(--surface);border-radius:8px;padding:3px 7px;font-size:12px}[hidden]{display:none!important}.subtle{font-size:14px}.segment{padding-left:12px;border-left:2px solid var(--line);margin:7px 0}
</style>
<body><header class="top"><div><h1>FlightWatch</h1><p class="muted">Find once. Track daily.</p></div><form method="post" action="/logout"><button type="submit">Sign out</button></form></header>
<nav class="tabs" aria-label="FlightWatch sections"><button id="findTab" aria-pressed="true">Find flights</button><button id="watchTab" aria-pressed="false">Watchlist</button></nav>
<datalist id="airports"><option value="NCL" label="Newcastle upon Tyne"></option><option value="LCA" label="Larnaca"></option><option value="PFO" label="Paphos"></option><option value="LHR" label="London Heathrow"></option><option value="LGW" label="London Gatwick"></option><option value="STN" label="London Stansted"></option><option value="LTN" label="London Luton"></option><option value="LCY" label="London City"></option><option value="SEN" label="London Southend"></option><option value="EDI" label="Edinburgh"></option><option value="MAN" label="Manchester"></option><option value="LBA" label="Leeds Bradford"></option></datalist>
<section id="finder">
<form id="searchForm" class="card"><h2 style="margin-top:0">Find your next flight</h2>
<div class="row"><label>From<input name="origin" list="airports" maxlength="3" placeholder="NCL" required autocomplete="off"></label><label>To<input name="destination" list="airports" maxlength="3" placeholder="LCA" required autocomplete="off"></label></div>
<div class="row"><label>Outbound date<input name="departure" type="date" required></label><label>Return date (optional)<input name="return" type="date"></label></div>
<label>Trip name (optional)<input name="trip" maxlength="60" placeholder="e.g. Cyprus weekend"></label>
<p class="notice muted">One adult, economy. Return searches show separately priced one-way legs, not a quoted round-trip ticket. Searches are cached for the day.</p>
<button class="primary" type="submit" style="width:100%">Search flights</button></form>
<p id="searchStatus" role="status" class="muted"></p><p id="searchError" role="alert" class="error"></p>
<div id="filters" hidden><div class="sort"><button id="best" aria-pressed="true">Best overall</button><button id="cheap" aria-pressed="false">Cheapest</button><button id="fast" aria-pressed="false">Fastest</button></div><label class="inline"><input id="direct" type="checkbox">Direct only</label><p class="notice muted">Best overall prioritises direct flights, then balances price and duration.</p></div>
<div id="results"></div>
</section>
<section id="watchlist" hidden><div class="top"><h2>Favourite flights</h2><button class="primary" id="toggle">+ Add manually</button></div>
<section class="summary" id="summary">Loading your watchlist…</section>
<form id="form" class="card" hidden><h2 id="formTitle">Track a flight</h2><label>Trip or group<input name="trip" maxlength="60" placeholder="e.g. Summer in Cyprus" required></label>
<div class="row"><label>From<input name="origin" list="airports" maxlength="3" placeholder="NCL" required autocomplete="off"></label><label>To<input name="destination" list="airports" maxlength="3" placeholder="LCA" required autocomplete="off"></label></div>
<div class="row"><label>Departure date<input name="departure" type="date" required></label><label>Flight number<input name="flight_number" placeholder="XX123" maxlength="40" required></label></div>
<label>Extra baggage £ (optional)<input name="bag_fee" type="number" min="0" max="10000" step="1" placeholder="0 if no bag"></label>
<p class="notice muted">Checked once daily. Bag cost is your estimate; always confirm the total with the airline.</p>
<div class="row"><button type="submit" class="primary">Save flight</button><button type="button" id="cancel">Cancel</button></div></form><p id="error" role="alert" class="error"></p>
<main id="list"></main></section>
<footer><small>Google Flights fare estimates, excluding any unquoted baggage. Euros use the published Revolut rate captured with the check, before any plan-specific fees. Confirm the price with the airline.</small></footer>
<script>
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const cash=v=>v==null?"—":"£"+Number(v).toLocaleString("en-GB",{maximumFractionDigits:2});
const euro=(v,rate)=>v==null||!rate?"": "€"+(v*rate).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
const dual=(v,rate)=>cash(v)+(euro(v,rate)?" · "+euro(v,rate):v!=null?" · EUR unavailable":"");
const priceLine=(v,rate)=>cash(v)+(euro(v,rate)?" <span class='euro'>"+euro(v,rate)+"</span>":" <small style='font-size:12px'>"+(v!=null?"EUR unavailable":"")+"</small>");
const mins=n=>n==null?"":Math.floor(n/60)+"h "+String(n%60).padStart(2,"0")+"m";
const clock=t=>String(t||"").split(" ").at(-1).slice(0,5);
const date=t=>String(t||"").slice(0,10);
let flights=[],editId=null,searches=[],sortMode="best",tripName="",expanded=new Set();
function tab(name){$("finder").hidden=name!=="find";$("watchlist").hidden=name!=="watch";$("findTab").setAttribute?.("aria-pressed",name==="find");$("watchTab").setAttribute?.("aria-pressed",name==="watch");if(name==="watch")refresh()}
$("findTab").onclick=()=>tab("find");$("watchTab").onclick=()=>tab("watch");
const usable=f=>f.observations.filter(o=>o.status==="ok"&&o.price!=null);
function state(f){
 const latest=f.observations[0],good=usable(f),today=new Date().toISOString().slice(0,10);
 const current=latest&&latest.day===today&&latest.status==="ok";
 const amount=current?latest.price:null,total=amount!=null&&f.bag_fee!=null?amount+f.bag_fee:null;
 const last=good[0],prev=good.find(o=>o.day!==latest?.day);
 const change=current&&prev?latest.price-prev.price:null;
 const low=good.length?good.reduce((a,b)=>a.price<=b.price?a:b):null;
 let label="Verify",reason="No check today yet.",style="verify";
 if(latest&&latest.day===today&&latest.status==="not_returned")reason="Not returned by Google Flights; check the airline.";
 else if(latest&&latest.day===today&&latest.status==="review")reason="Unusual price; confirm directly.";
 else if(latest&&latest.day===today&&latest.status==="budget")reason="Free search limit reached.";
 else if(latest&&latest.day===today&&latest.status==="error")reason="Search failed; previous prices may be stale.";
 else if(current){
   if(change!=null&&change<0){label=latest.price===low?.price?"New low":"Price down";style="down";reason="Lower than the previous usable price.";}
   else if(change!=null&&change>0){label="Price up";style="up";reason="Higher than the previous usable price.";}
   else {label="Current";style="current";reason=change===0?"Unchanged since the previous check.":"First usable price.";}
   const days=Math.ceil((Date.parse(f.departure)-Date.parse(today))/86400000);
   if(days<=7)reason+=" Departure is close; check before waiting.";
 }
 return {latest,good,current,amount,total,last,change,low,label,style,reason};
}
async function api(path,options){
 const r=await fetch(path,{...options,headers:{"Content-Type":"application/json"}});
 if(r.status===401){location.reload();throw Error("Please sign in again.");}
 if(!r.ok){let msg="Request failed.";try{msg=(await r.json()).error||msg}catch{}throw Error(msg)}
 return r.json();
}
async function refresh(){try{flights=(await api("/api/flights")).flights;draw();drawSearch()}catch(e){$("error").textContent=e.message;$("summary").textContent="Unable to load your watchlist."}}
function draw(){
 const states=flights.map(f=>[f,state(f)]),down=states.filter(x=>x[1].style==="down").length,verify=states.filter(x=>x[1].style==="verify").length;
 $("summary").innerHTML="<strong>"+flights.length+" tracked · "+down+" price drops · "+verify+" need review</strong><p>"+(flights.length?"Latest check status, grouped by trip. No extra searches when you open this page.":"Star a flight from Find flights to track it here.")+"</p>";
 const groups=new Map();for(const [f,s] of states){if(!groups.has(f.trip))groups.set(f.trip,[]);groups.get(f.trip).push([f,s])}
 let html="";
 for(const [name,items] of groups){
   html+="<h2>"+esc(name)+"</h2>";
   items.sort((a,b)=>(a[1].amount??Infinity)-(b[1].amount??Infinity));
   for(const [f,s] of items){
     const history=s.good.slice(0,30).reverse().map(o=>o.price),lo=Math.min(...history),hi=Math.max(...history);
     const points=history.map((v,i)=>(300*i/Math.max(1,history.length-1))+","+(40-(v-lo)/(hi-lo||1)*35)).join(" ");
     const change=s.change==null?"No previous usable check":s.change===0?"Unchanged":(s.change<0?"↓ ":"↑ ")+dual(Math.abs(s.change),s.latest?.rate)+" since previous usable check";
     html+="<article><div class='top'><div><h3>"+esc(f.origin)+" → "+esc(f.destination)+" · "+esc(f.flight_number)+"</h3><small>"+esc(f.departure)+(f.airline?" · "+esc(f.airline):"")+(f.duration?" · "+mins(f.duration):"")+"</small></div><span class='pill "+s.style+"'>"+s.label+"</span></div>"+(f.depart?"<p class='flight-details'>"+esc(clock(f.depart))+" → "+esc(clock(f.arrive))+" · "+(f.stops===0?"Direct":f.stops+" stop(s)")+"</p>":"")+"<p class='price'>"+(s.current?priceLine(s.amount,s.latest.rate):"—")+" <small style='font-size:12px'>base fare</small></p><p>"+(s.total==null?(f.bag_fee==null?"Baggage not included":"Estimated total unavailable"):dual(s.total,s.latest?.rate)+" estimated total")+"</p><p class='notice'>"+esc(s.reason)+"</p><small>"+esc(change)+(s.low?" · lowest "+esc(dual(s.low.price,s.low.rate)):"")+(s.last&&!s.current?" · last usable fare "+esc(dual(s.last.price,s.last.rate)):"")+"</small>"+(s.latest?.rate?"<p class='muted subtle'>Revolut £1 = €"+s.latest.rate.toFixed(4)+" · "+esc(date(s.latest.rate_at))+"</p>":"")+(history.length>1?"<svg viewBox='0 0 300 44' preserveAspectRatio='none'><polyline points='"+points+"' fill='none' stroke='currentColor' stroke-width='2'/></svg>":"")+"<div class='actions'><button data-edit='"+esc(f.id)+"'>Edit trip / baggage</button><button data-archive='"+esc(f.id)+"'>Stop tracking</button></div></article>";
   }
 }
 $("list").innerHTML=html;
}
function form(f){
 editId=f?.id||null;$("form").reset();$("form").hidden=false;$("formTitle").textContent=f?"Edit trip and baggage":"Track a flight";
 for(const n of ["trip","origin","destination","departure","flight_number","bag_fee"]){const e=$("form").elements[n];e.value=f?.[n]??"";e.disabled=!!f&&["origin","destination","departure","flight_number"].includes(n)}
 $("form").scrollIntoView({behavior:"smooth"});
}
$("toggle").onclick=()=>form(null);$("cancel").onclick=()=>{$("form").hidden=true};
$("form").onsubmit=async e=>{e.preventDefault();$("error").textContent="";const b=Object.fromEntries(new FormData(e.target));const button=e.submitter;button.disabled=true;try{await api("/api/flights"+(editId?"/"+editId:""),{method:editId?"PATCH":"POST",body:JSON.stringify(b)});$("form").hidden=true;await refresh()}catch(e){$("error").textContent=e.message}finally{button.disabled=false}};
$("list").onclick=async e=>{const edit=e.target.dataset.edit,id=e.target.dataset.archive;if(edit)form(flights.find(f=>f.id===edit));if(id&&confirm("Stop tracking this flight? Its history will be kept.")){try{await api("/api/flights/"+id,{method:"DELETE"});await refresh()}catch(e){$("error").textContent=e.message}}};
function rank(options){
 const score=o=>o.price+o.duration*0.2+o.stops*45+(o.price>=2000?10000:0);
 const compare=(a,b)=>a.price-b.price||a.duration-b.duration||a.number.localeCompare(b.number);
 return [...options].sort((a,b)=>sortMode==="cheap"?compare(a,b):sortMode==="fast"?a.duration-b.duration||a.stops-b.stops||compare(a,b):((a.stops===0?0:1)-(b.stops===0?0:1))||score(a)-score(b)||compare(a,b));
}
function drawSearch(){
 if(!searches.length)return;
 $("filters").hidden=false;let html="";
 for(let i=0;i<searches.length;i++){
   const s=searches[i],r=s.route;const options=rank(s.options.filter(o=>!$("direct").checked||o.stops===0));
   html+="<div class='search-head'><h2>"+esc(r.origin)+" → "+esc(r.destination)+"</h2><small>"+esc(r.departure)+" · "+options.length+" options</small></div><small>"+(s.cached?"Saved daily search":"Checked just now")+(s.rate?" · Revolut £1 = €"+s.rate.toFixed(4)+" · "+esc(date(s.rate_at)):" · Revolut rate unavailable")+"</small>";
   const visible=expanded.has(i)?options:options.slice(0,8);
   if(!visible.length)html+="<p>No matching flights. Try a different date or allow connections.</p>";
   for(const o of visible){
     const tracked=flights.some(f=>f.origin===r.origin&&f.destination===r.destination&&f.departure===r.departure&&f.flight_number===o.number);
     const arrivalDay=date(o.arrive)!==r.departure?" ("+esc(date(o.arrive))+")":"";
     html+="<article><div class='top'><div><h3>"+esc(o.airline||o.number)+"</h3><small>"+esc(o.number)+"</small></div><span class='tag'>"+(o.stops===0?"Direct":o.stops+" stop"+(o.stops===1?"":"s"))+"</span></div><p class='flight-details'><strong>"+esc(clock(o.depart))+" → "+esc(clock(o.arrive))+"</strong>"+arrivalDay+" · "+mins(o.duration)+"</p>"+(o.stops?o.segments.map(x=>"<p class='segment flight-details'>"+esc(x.from)+" "+esc(clock(x.depart))+" → "+esc(x.to)+" "+esc(clock(x.arrive))+" · "+esc(x.number)+"</p>").join(""):"")+"<p class='price'>"+priceLine(o.price,s.rate)+"</p>"+(o.price>=2000?"<p class='notice'>Unusually high quote. Verify with the airline.</p>":"")+"<div class='actions'><small>Base fare · baggage may cost extra</small><button class='watch-star' data-favorite='"+i+"' data-number='"+esc(o.number)+"' "+(tracked?"disabled":"")+">"+(tracked?"★ Tracking":"☆ Track flight")+"</button></div></article>";
   }
   if(options.length>8&&!expanded.has(i))html+="<button data-more='"+i+"'>Show all "+options.length+" results</button>";
 }
 $("results").innerHTML=html;
}
for(const name of ["best","cheap","fast"]){$(name).onclick=()=>{sortMode=name;for(const b of ["best","cheap","fast"])$(b).setAttribute("aria-pressed",b===name);drawSearch()}}
$("direct").onchange=drawSearch;
$("results").onclick=async e=>{
 const i=e.target.dataset.favorite;if(e.target.dataset.more!==undefined){expanded.add(Number(e.target.dataset.more));drawSearch();return}
 if(i===undefined)return;const s=searches[Number(i)],number=e.target.dataset.number;const button=e.target;button.disabled=true;$("searchError").textContent="";
 try{await api("/api/favourites",{method:"POST",body:JSON.stringify({...s.route,number,trip:tripName})});$("searchStatus").textContent="Flight added to your watchlist.";await refresh()}
 catch(err){$("searchError").textContent=err.message;button.disabled=false}
};
$("searchForm").onsubmit=async e=>{
 e.preventDefault();const button=e.submitter,b=Object.fromEntries(new FormData(e.target));b.origin=b.origin.trim().toUpperCase();b.destination=b.destination.trim().toUpperCase();
 if(b.return&&b.return<b.departure){$("searchError").textContent="Return date must be on or after the outbound date.";return}
 button.disabled=true;searches=[];expanded=new Set();$("results").textContent="";$("filters").hidden=true;$("searchError").textContent="";$("searchStatus").textContent="Searching for flights…";
 tripName=b.trip.trim()||b.origin+" → "+b.destination;
 const routes=[{origin:b.origin,destination:b.destination,departure:b.departure}];
 if(b.return)routes.push({origin:b.destination,destination:b.origin,departure:b.return});
 const failures=[];
 try{
  for(const r of routes){try{const result=await api("/api/search",{method:"POST",body:JSON.stringify(r)});searches.push({...result,route:r});drawSearch()}catch(err){failures.push(r.origin+" → "+r.destination+": "+err.message)}}
  $("searchStatus").textContent=searches.length?"Choose a favourite to track.":"No results available.";
  $("searchError").textContent=failures.join(" ");
 }finally{button.disabled=false}
};
refresh();
</script></body></html>`;
