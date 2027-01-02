const AVIOS_CHART=[["ABZ AMS BHD BSL EGC BER BLL BOD BRU CMF CGN CPH DUB DUS EDI FRA GVA GLA GOT GNB GCI HAM HAJ INN INV JER LUX LYS MAN MRS LIN MXP MPL MUC NCL NCE NUE CDG PRG RTM SZG EAS TLN TLS TRN ZRH",10000,10750,16500,18000,2.5,20],["ALC ALG BCN BRI BIA BLQ BDS BUD CAG DBV FAO FSC FLR GIB GRZ IBZ KRK LIS LJU MAD AGP MAH NAP OLB OSL PMO PMI PSA PEG OPO RMI FCO SVQ SPU ARN TIV VLC VCE VRN VIE WAW",13000,14000,22000,24500,2.5,20],["AGA AYT ATH BJV OTP CTA CHQ CFU DLM FUE FNC LPA HER IST IVL KLX EFL KGS ACE LCA MLA RAK JMK PFO PVK PDL RBA KEF RHO RVN JTR JSI SOF SKG TIA TFS TOS ZTH",15000,16750,26750,30000,2.5,20],["AMM CAI SSH TBS TLV",15000,16750,26750,30000,52.5,130]];
const AVIOS_CALENDAR=["1-3","11-14,18-22","25-29","2-4,8-12,29-30","1-3,27-31","4-6,18-20,25-27","3-5,9-12,14-19,21-31","1-31","3-5,10-12,17-19,24-26","21-24,28-31","20,28-29","11-12,17-24,26-31"];
export function estimateAvios(option, cashFare=null) {
 const segments=option.segments||[];
 const ba=segments.filter(s=>/^BA[0-9]/i.test(s.number||(segments.length===1?option.number:"")||""));
 if(!ba.length&&!/^BA[0-9]/i.test(option.number||""))return null;
 const result={eligibility:"BA-marketed flight; reward candidate if operated by BA or an eligible partner; exact seat unconfirmed",source:"Published short-haul reward chart (Aug 2026) and 2027 peak calendar (Dec 2026)",valuation_pence:1,standout_pence:1.5,excellent_pence:2};
 if(!ba.length||ba.length!==segments.length||ba.some(s=>s.airline&&!/british airways|^BA$|euroflyer|cityflyer/i.test(s.airline)))return {...result,reason:"Mixed, unknown or partner airlines: BA pricing not established."};
 const london=a=>["LHR","LGW","LCY","LON"].includes(a);
 const legs=ba.map((s,i)=>{
  const dest=london(s.from)&&!london(s.to)?s.to:london(s.to)&&!london(s.from)?s.from:"";
  const row=AVIOS_CHART.find(r=>r[0].split(" ").includes(dest));
  if(!row)return null;
  const day=String(s.depart||(i===0?option.depart:"")||"").slice(0,10),m=Number(day.slice(5,7)),d=Number(day.slice(8,10));
  const known=/^2027-[0-9]{2}-[0-9]{2}$/.test(day)&&m>=1&&m<=12&&d>=1&&d<=31;
  const peak=known?AVIOS_CALENDAR[m-1].split(",").some(range=>{const [a,b]=range.split("-").map(Number);return d>=a&&d<=(b??a)}):null;
  return {route:s.from+"–"+s.to,day,peak,eco:[peak===true?row[2]:row[1],peak===false?row[1]:row[2]],biz:[peak===true?row[4]:row[3],peak===false?row[3]:row[4]],ecoCash:row[5],bizCash:row[6]};
 });
 if(legs.some(x=>!x))return {...result,reason:"Reward chart not available for every leg; check BA for the itinerary price."};
 const totals=(a,c)=>({points_min:legs.reduce((t,l)=>t+l[a][0],0),points_max:legs.reduce((t,l)=>t+l[a][1],0),estimated_cash_gbp:legs.reduce((t,l)=>t+l[c],0)});
 const economy=totals("eco","ecoCash"),business=totals("biz","bizCash");
 for(const cabin of [economy,business]){
  cabin.break_even_min_gbp=cabin.estimated_cash_gbp+cabin.points_min/100;
  cabin.break_even_max_gbp=cabin.estimated_cash_gbp+cabin.points_max/100;
  cabin.standout_min_gbp=cabin.estimated_cash_gbp+cabin.points_min*1.5/100;
  cabin.standout_max_gbp=cabin.estimated_cash_gbp+cabin.points_max*1.5/100;
 }
 if(typeof cashFare==="number"&&Number.isFinite(cashFare)&&cashFare>0){
  const net=cashFare-economy.estimated_cash_gbp;
  const a=net*100/economy.points_max,b=net*100/economy.points_min;
  economy.value_min_pence=Math.round(Math.min(a,b)*100)/100;
  economy.value_max_pence=Math.round(Math.max(a,b)*100)/100;
  const low=Math.min(a,b),high=Math.max(a,b);
  economy.value_flag=low>=2?"excellent":low>=1.5?"standout":high>=1.5?"possible_standout":null;
  economy.recommendation=low>=1?"Consider Avios":high<1?"Prefer cash":"Depends on peak price";
 }
 return {...result,legs,connections:legs.length>1,economy,business};
}
export const HTML=`<!doctype html>
<html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>FlightWatch</title>
<style>
:root{color-scheme:light dark;--accent:#126d62;--line:#8097a040;--surface:#8899a012;--page:#f5f8fa;--card:#fff;--ink:#172e3b;color:var(--ink)}@media(prefers-color-scheme:dark){:root{--page:#101c26;--card:#192934;--ink:#e7f2f5;--accent:#147b69}}*{box-sizing:border-box}body{font:16px system-ui;margin:auto;max-width:1280px;padding:26px 16px 48px;line-height:1.45;background:var(--page)}h1{font-size:30px;margin:0}h2{font-size:20px;margin:24px 0 8px}p{margin:8px 0}small,.muted{opacity:.77}.top{display:flex;align-items:center;justify-content:space-between;gap:12px}.summary,article,.card{border:1px solid var(--line);border-radius:16px;padding:18px;margin:12px 0;background:var(--card);box-shadow:0 2px 6px #00000008}.summary{background:#147b6915}button,input,select{font:inherit;padding:10px;border:1px solid var(--line);border-radius:9px;min-width:0}button{cursor:pointer;background:var(--surface)}button.primary,button[aria-pressed=true]{color:white;background:var(--accent);border-color:var(--accent)}button:disabled{opacity:.6;cursor:default}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.row>*{flex:1}label{display:block;font-size:14px;font-weight:600;margin:8px 0}label input,label select{display:block;width:100%;margin-top:5px}.price{font-size:26px;font-weight:750}.euro{font-size:18px;font-weight:600;opacity:.8}.pill{display:inline-block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:4px 9px;border-radius:22px;border:1px solid}.low,.down{color:#0a8c68}.verify,.up{color:#c77700}.current{color:#64748b}article h3{margin:0 0 4px;font-size:17px}svg{width:100%;height:44px}.actions{display:flex;justify-content:space-between;gap:8px;margin-top:12px;flex-wrap:wrap}.actions button{font-size:14px}.notice{font-size:14px;margin:8px 0}.error{color:#b43e30;min-height:1.2em}.tabs{display:flex;gap:9px;margin:18px 0}.tabs button{flex:1;font-weight:700}.sort{display:flex;gap:6px;flex-wrap:wrap}.sort button{font-size:14px}.flight-details{font-size:14px}.flight-details strong{font-size:18px}.search-head{display:flex;gap:10px;justify-content:space-between;align-items:baseline}.watch-star{font-weight:700;white-space:nowrap}.inline{display:inline-flex;align-items:center;gap:7px}.inline input{width:auto;margin:0}.tag{background:var(--surface);border-radius:8px;padding:3px 7px;font-size:12px}[hidden]{display:none!important}.subtle{font-size:14px}.segment{padding-left:12px;border-left:2px solid var(--line);margin:7px 0}
.usage{padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card);margin-top:16px;font-size:13px}.usage progress{width:100%;height:6px;accent-color:var(--accent);display:block;margin:7px 0}.airline-link{font-size:14px;color:var(--accent);text-decoration:underline;text-underline-offset:3px}.date-row{display:flex;gap:6px;align-items:center}.date-row input{min-width:0;flex:1}.date-row button{flex:none;padding:9px}.date-wrap{position:relative}.calendar{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px;position:absolute;z-index:5;top:100%;left:0;min-width:245px;box-shadow:0 5px 25px #0002}.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}.cal-grid button{font-size:12px;padding:7px 3px;border:0}.cal-grid small{font-size:11px;padding:5px 0}.cal-title{display:flex;align-items:center;justify-content:space-between;font-size:13px;margin:0 0 6px}.bag-panel{border-top:1px solid var(--line);margin-top:10px;padding-top:8px}.bag-panel summary{cursor:pointer;font-size:14px;font-weight:650}.bag-panel select,.bag-panel input{padding:8px;margin:3px 0;width:100%;font-size:14px}.bag-panel label{font-size:12px}.route-label{font-size:12px;color:var(--ink);opacity:.75}.flex-options{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.flex-options button{font-size:13px}.search-head h2{margin-bottom:4px}.price{color:var(--ink);letter-spacing:-.02em;margin:10px 0 7px}.actions{align-items:center}.actions .watch-star{background:var(--accent);color:white}.actions .watch-star:disabled{background:var(--surface);color:var(--ink)}@media(max-width:520px){body{padding:16px 12px 36px}h1{font-size:26px}.card,article{padding:14px}.row{align-items:stretch}.row>label{flex:1 1 43%}.calendar{left:auto;right:0}.actions button{flex:1}.price{font-size:24px}.cal-grid button{padding:8px 4px}}
.avios-status{display:block;font-size:12px;margin:6px 0 2px;max-width:100%;line-height:1.55}.avios-economy,.avios-business,.avios-other,.avios-unknown{display:inline-block;border:1px solid var(--line);border-radius:8px;padding:2px 6px;margin:2px 3px 1px 0}.avios-economy{border-color:#0a8c68;color:#0a8c68}.avios-business{border-color:#478dce;color:#478dce}.avios-value-flag{display:inline-block;border:1px solid #0a8c68;border-radius:8px;padding:3px 7px;margin:3px 0;font-weight:700;color:var(--accent);background:#0a8c681a}.avios-value-flag.excellent{border-color:#bf8b25;background:#bf8b251c}.avios-source{font-size:11px;opacity:.8}.flight-columns{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}.leg-column{min-width:0}.leg-heading{font-size:21px;margin:12px 0 4px;color:var(--accent)}.search-head h2{font-size:17px;margin-top:8px}.search-head small{text-align:right}#watchlist{max-width:900px;margin:auto}.pair-choice{border-color:var(--line)}.pair-choice[aria-pressed=true]{background:var(--accent);color:white}.trip-builder{border-color:#147b6966}.pair-leg{padding:9px 0;border-bottom:1px solid var(--line);font-size:14px}.pair-summary strong{font-size:19px}.pair-report input{width:100%;margin-top:7px}.pair-report summary{cursor:pointer}@media(min-width:950px){.flight-columns.split{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}}
</style>
<body><header class="top"><div><h1>FlightWatch</h1><p class="muted">Find once. Track daily.</p></div><form method="post" action="/logout"><button type="submit">Sign out</button></form></header>
<div id="usage" class="usage" aria-live="polite">Checking free search allowance…</div><nav class="tabs" aria-label="FlightWatch sections"><button id="findTab" aria-pressed="true">Find flights</button><button id="watchTab" aria-pressed="false">Watchlist</button></nav>
<datalist id="airports"><option value="CYPRUS" label="Cyprus (Larnaca + Paphos)"></option><option value="NCL" label="Newcastle upon Tyne"></option><option value="LCA" label="Larnaca"></option><option value="PFO" label="Paphos"></option><option value="LHR" label="London Heathrow"></option><option value="LGW" label="London Gatwick"></option><option value="STN" label="London Stansted"></option><option value="LTN" label="London Luton"></option><option value="LCY" label="London City"></option><option value="SEN" label="London Southend"></option><option value="EDI" label="Edinburgh"></option><option value="MAN" label="Manchester"></option><option value="LBA" label="Leeds Bradford"></option></datalist>
<section id="finder">
<form id="searchForm" class="card"><h2 style="margin-top:0">Find your next flight</h2>
<div class="row"><label>From<input name="origin" list="airports" maxlength="6" placeholder="NCL" required autocomplete="off"></label><label>To<input name="destination" list="airports" maxlength="6" placeholder="LCA" required autocomplete="off"></label></div>
<div class="row"><label>Outbound date<input name="departure" inputmode="numeric" placeholder="DD/MM/YYYY" maxlength="10" data-date required></label><label>Return date (optional)<input name="return" inputmode="numeric" placeholder="DD/MM/YYYY" maxlength="10" data-date></label></div>
<label class="inline"><input name="flex" type="checkbox">Flexible by ±1 day</label><p class="notice muted">Flexible search shows nearby date choices; exact airport pairs can preview prices with one search. Cyprus is Larnaca + Paphos only.</p><label>Trip name (optional)<input name="trip" maxlength="60" placeholder="e.g. Cyprus weekend"></label>
<p class="notice muted">One adult, economy. Return searches show separately priced one-way legs, not a quoted round-trip ticket. Searches are cached for the day. A new exact date costs at most one search per leg, including combined Cyprus airports.</p>
<button class="primary" type="submit" style="width:100%">Search flights</button></form>
<p id="searchStatus" role="status" class="muted"></p><p id="searchError" role="alert" class="error"></p>
<div id="filters" hidden><div class="sort"><button id="best" aria-pressed="true">Best overall</button><button id="cheap" aria-pressed="false">Cheapest</button><button id="fast" aria-pressed="false">Fastest</button></div><label class="inline"><input id="direct" type="checkbox">Direct only</label><p class="notice muted">Best overall prioritises direct flights, balances price and duration, and favours Larnaca over Paphos (£50 equivalent).</p></div>
<div id="tripBuilder" hidden></div><div id="flexResults"></div><div id="results"></div>
</section>
<section id="watchlist" hidden><div class="top"><h2>Favourite flights</h2><button class="primary" id="toggle">+ Add manually</button></div>
<section class="summary" id="summary">Loading your watchlist…</section>
<form id="form" class="card" hidden><h2 id="formTitle">Track a flight</h2><label>Trip or group<input name="trip" maxlength="60" placeholder="e.g. Summer in Cyprus" required></label>
<div class="row"><label>From<input name="origin" list="airports" maxlength="6" placeholder="NCL" required autocomplete="off"></label><label>To<input name="destination" list="airports" maxlength="6" placeholder="LCA" required autocomplete="off"></label></div>
<div class="row"><label>Departure date<input name="departure" inputmode="numeric" placeholder="DD/MM/YYYY" maxlength="10" data-date required></label><label>Flight number<input name="flight_number" placeholder="XX123" maxlength="40" required></label></div>
<label>Extra baggage £ (optional)<input name="bag_fee" type="number" min="0" max="10000" step="0.01" placeholder="0 if no bag"></label>
<p class="notice muted">Enter the actual airport (not the Cyprus group). Checked once daily. Bag cost is your estimate; always confirm the total with the airline.</p>
<div class="row"><button type="submit" class="primary">Save flight</button><button type="button" id="cancel">Cancel</button></div></form><p id="error" role="alert" class="error"></p>
<div id="pairList"></div><main id="list"></main><details class="card pair-report"><summary>Connect daily phone / Dot reports</summary><p class="notice">Generate a revocable read-only report link and share it privately with your Dot. It cannot change your watchlist, book flights or start fare searches. Generating a new link revokes the old one.</p><div class="row"><button id="generateReport" type="button">Generate report link</button><button id="revokeReport" type="button">Revoke link</button></div><input id="reportLink" aria-label="Private report link" readonly hidden><p id="reportStatus" role="status" class="notice"></p></details></section>
<footer><small>Google Flights fare estimates, excluding any unquoted baggage. Euros use the published Revolut rate captured with the check, before any plan-specific fees. Confirm the price with the airline.</small></footer>
<script>
const AVIOS_CHART=${JSON.stringify(AVIOS_CHART)},AVIOS_CALENDAR=${JSON.stringify(AVIOS_CALENDAR)};
${estimateAvios.toString()}

const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const cash=v=>v==null?"—":"£"+Number(v).toLocaleString("en-GB",{maximumFractionDigits:2});
const euro=(v,rate)=>v==null||!rate?"": "€"+(v*rate).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
const dual=(v,rate)=>cash(v)+(euro(v,rate)?" · "+euro(v,rate):v!=null?" · EUR unavailable":"");
const priceLine=(v,rate)=>cash(v)+(euro(v,rate)?" <span class='euro'>"+euro(v,rate)+"</span>":" <small style='font-size:12px'>"+(v!=null?"EUR unavailable":"")+"</small>");
const mins=n=>n==null?"":Math.floor(n/60)+"h "+String(n%60).padStart(2,"0")+"m";
const clock=t=>String(t||"").split(" ").at(-1).slice(0,5);
const date=t=>String(t||"").slice(0,10);
const displayDate=t=>{const [y,m,d]=date(t).split("-");return y&&m&&d?d+"/"+m+"/"+y:""};
const toISO=t=>{if(!t)return "";const a=String(t).split("/");if(a.length!==3||!/^[0-9]{2}$/.test(a[0])||!/^[0-9]{2}$/.test(a[1])||!/^[0-9]{4}$/.test(a[2]))return "";const iso=a[2]+"-"+a[1]+"-"+a[0];return Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:""};
const nameAirport=a=>a==="CYPRUS"?"Cyprus (LCA/PFO)":a;
let flights=[],pairs=[],editId=null,searches=[],sortMode="best",tripName="",expanded=new Set(),flexRoutes=[],bags=new Map(),showReturn=false,pairChoice={outbound:null,inbound:null};
const validAirport=a=>/^(?:[A-Z]{3}|CYPRUS)$/.test(a);
function saveSearch(b){try{localStorage.setItem("flightwatch.lastSearch.v1",JSON.stringify({origin:b.origin,destination:b.destination,departure:b.departure,return:b.return,flex:!!b.flex}))}catch{}}
function restoreSearch(){try{
 const last=JSON.parse(localStorage.getItem("flightwatch.lastSearch.v1")||"null");if(!last)return;
 const fields=$("searchForm").elements,today=new Date().toISOString().slice(0,10);
 if(validAirport(last.origin))fields.origin.value=last.origin;if(validAirport(last.destination))fields.destination.value=last.destination;
 if(last.departure>=today&&toISO(displayDate(last.departure))===last.departure){fields.departure.value=displayDate(last.departure);if(last.return>=last.departure&&toISO(displayDate(last.return))===last.return)fields.return.value=displayDate(last.return)}
 fields.flex.checked=last.flex===true;
}catch{}}
function legColumns(id,columns){const el=$(id);el.className="flight-columns"+(showReturn?" split":"");el.innerHTML=(showReturn?["outbound","inbound"]:["outbound"]).map(leg=>"<section class='leg-column' data-leg='"+leg+"'><h2 class='leg-heading'>"+(leg==="outbound"?"Outbound":"Inbound")+"</h2>"+(columns[leg]||"<p class='muted'>No flights loaded yet.</p>")+"</section>").join("")}

async function usage(){try{const u=await api("/api/usage");$("usage").innerHTML="<strong>"+u.used+" / "+u.plan_limit+" monthly searches used</strong> · "+u.remaining+" provider credits left<progress max='"+u.plan_limit+"' value='"+u.used+"'></progress>"+u.manual_remaining+" available for new searches · "+u.tracking_reserve+" needed for tracking"+(u.shortfall?" · WARNING: "+u.shortfall+" credits short at daily frequency":"")+(u.renewal?" · renews "+esc(displayDate(u.renewal)):"");}catch{$("usage").textContent="Allowance balance unavailable; searches still protected by the free cap."}}
function dateControls(){
 if(!document.querySelectorAll)return;
 for(const input of document.querySelectorAll("[data-date]")){
  const wrap=document.createElement("span");wrap.className="date-wrap";input.before(wrap);
  const row=document.createElement("span");row.className="date-row";wrap.append(row);row.append(input);
  const toggle=document.createElement("button");toggle.type="button";toggle.textContent="▦";toggle.setAttribute("aria-label","Open calendar");row.append(toggle);
  const cal=document.createElement("span");cal.className="calendar";cal.hidden=true;wrap.append(cal);
  let month;
  const render=()=>{const year=month.getUTCFullYear(),m=month.getUTCMonth(),first=(new Date(Date.UTC(year,m,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(year,m+1,0)).getUTCDate();
   let grid=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(x=>"<small>"+x+"</small>").join("")+"<span></span>".repeat(first);
   for(let d=1;d<=days;d++){const iso=new Date(Date.UTC(year,m,d)).toISOString().slice(0,10);grid+="<button type='button' data-day='"+iso+"' "+(iso<new Date().toISOString().slice(0,10)?"disabled":"")+">"+d+"</button>"}
   cal.innerHTML="<span class='cal-title'><button type='button' data-move='-1' aria-label='Previous month'>‹</button><strong>"+month.toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"})+"</strong><button type='button' data-move='1' aria-label='Next month'>›</button></span><span class='cal-grid'>"+grid+"</span>";
  };
  toggle.onclick=()=>{if(input.disabled)return;cal.hidden=!cal.hidden;if(!cal.hidden){const selected=toISO(input.value);const now=selected?new Date(selected):new Date();month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));render()}};
  cal.onclick=e=>{e.preventDefault();e.stopPropagation();if(e.target.dataset.move){month=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+Number(e.target.dataset.move),1));render()}else if(e.target.dataset.day){input.value=displayDate(e.target.dataset.day);cal.hidden=true;input.focus()}};
  document.addEventListener("click",e=>{if(!e.composedPath().includes(wrap))cal.hidden=true});
  wrap.addEventListener("keydown",e=>{if(e.key==="Escape")cal.hidden=true});
 }
}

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
 else if(latest&&latest.day===today&&latest.status==="review")reason=(/^(BY|TOM)[0-9]/i.test(f.flight_number||"")&&f.departure>="2027-05-01"&&(latest.price==null||latest.price>=9000))?"TUI migrated its booking system; verify the fare on TUI fly.":latest.price==null?"No reliable fare from Google Flights; check the airline directly.":"Unusual price; confirm directly.";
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
async function refresh(){try{const data=await api("/api/flights");flights=data.flights;pairs=data.pairs||[];draw();drawSearch()}catch(e){$("error").textContent=e.message;$("summary").textContent="Unable to load your watchlist."}}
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
     html+="<article><div class='top'><div><h3>"+esc(f.origin)+" → "+esc(f.destination)+" · "+esc(f.flight_number)+"</h3>"+aviosFlag({...watchOption(f),price:s.current?s.amount:null})+"<small>"+esc(displayDate(f.departure))+(f.airline?" · "+esc(f.airline):"")+(f.duration?" · "+mins(f.duration):"")+"</small></div><span class='pill "+s.style+"'>"+s.label+"</span></div>"+(f.depart?"<p class='flight-details'>"+esc(clock(f.depart))+" → "+esc(clock(f.arrive))+" · "+(f.stops===0?"Direct":f.stops+" stop(s)")+"</p>":"")+"<p class='price'>"+(s.current?priceLine(s.amount,s.latest.rate):"—")+" <small style='font-size:12px'>base fare</small></p><p>"+(s.total==null?(f.bag_fee==null?"Baggage not included":"Estimated total unavailable"):dual(s.total,s.latest?.rate)+" estimated total")+"</p><p class='notice'>"+esc(s.reason)+"</p><small>"+esc(change)+(s.low?" · lowest "+esc(dual(s.low.price,s.low.rate)):"")+(s.last&&!s.current?" · last usable fare "+esc(dual(s.last.price,s.last.rate)):"")+"</small>"+(s.latest?.rate?"<p class='muted subtle'>Revolut £1 = €"+s.latest.rate.toFixed(4)+" · "+esc(displayDate(s.latest.rate_at))+"</p>":"")+(history.length>1?"<svg viewBox='0 0 300 44' preserveAspectRatio='none'><polyline points='"+points+"' fill='none' stroke='currentColor' stroke-width='2'/></svg>":"")+"<div class='actions'>"+airlineActions(watchOption(f))+"<button data-edit='"+esc(f.id)+"'>Edit trip / baggage</button><button data-archive='"+esc(f.id)+"'>Stop tracking</button></div></article>";
   }
 }
 $("list").innerHTML=html;drawPairs();
}
function jointPair(out,back){
 const a=state(out),b=state(back),current=a.current&&b.current&&a.amount!=null&&b.amount!=null;
 const base=current?a.amount+b.amount:null,bagKnown=out.bag_fee!=null&&back.bag_fee!=null;
 const both=new Map(b.good.map(o=>[o.day,o]));
 const history=a.good.flatMap(o=>both.has(o.day)?[{day:o.day,price:o.price+both.get(o.day).price}]:[]).sort((x,y)=>y.day.localeCompare(x.day));
 const previous=history.find(o=>o.day!==date(new Date().toISOString()));
 const low=history.length?Math.min(...history.map(o=>o.price)):null,change=current&&previous?base-previous.price:null;
 const departureDays=Math.ceil((Date.parse(out.departure)-Date.parse(date(new Date().toISOString())))/86400000);
 let guidance="Wait for both current fares; don't use stale or unusual quotes.";
 if(current){
  if(departureDays<=7)guidance="Departure is close; check and consider booking if satisfactory.";
  else if(history.length<2)guidance="Early baseline; collect more prices unless this already suits you.";
  else if(base<=low)guidance="At its observed low; worth considering booking.";
  else if(departureDays<=21)guidance="Departure approaching; review the price and availability soon.";
  else guidance="Above its observed low; continue watching if dates and availability allow.";
 }
 return {base,total:current&&bagKnown?base+out.bag_fee+back.bag_fee:null,rate:a.latest?.rate||b.latest?.rate||null,low,change,guidance};
}
function pairLeg(f,label){
 const o=watchOption(f),link=booking(o),s=state(f);
 return "<div class='pair-leg'><strong>"+esc(label+" · "+f.origin+" → "+f.destination+" · "+f.flight_number)+"</strong><br>"+esc(displayDate(f.departure))+(f.depart?" · "+esc(clock(f.depart))+" → "+esc(clock(f.arrive)):"")+" · "+esc(s.current?dual(s.amount,s.latest.rate):"Today's fare unavailable")+(link.url?" · <a class='airline-link' href='"+esc(link.url)+"' target='_blank' rel='noopener noreferrer'>Airline</a>":"")+"</div>";
}
function drawPairs(){
 const byId=new Map(flights.map(f=>[f.id,f])),groups=new Map();
 for(const p of pairs){const a=byId.get(p.outbound_id),b=byId.get(p.inbound_id);if(!a||!b)continue;if(!groups.has(p.trip))groups.set(p.trip,[]);groups.get(p.trip).push({p,a,b,s:jointPair(a,b)})}
 let html="";
 for(const [name,items] of groups){
  items.sort((x,y)=>(x.s.base??Infinity)-(y.s.base??Infinity));const cheapest=items[0].s.base;
  html+="<h2>"+esc(name)+" · shortlisted trips</h2>";
  items.forEach(({p,a,b,s},i)=>{
   const cross=a.destination!==b.origin||a.origin!==b.destination;
   html+="<article class='pair-summary'><div class='top'><strong>Option "+(i+1)+"</strong>"+(cheapest!=null&&s.base===cheapest?"<span class='pill down'>Lowest base fare</span>":"")+"</div>"+pairLeg(a,"Outbound")+pairLeg(b,"Return")+"<p class='price'>"+(s.base==null?"—":priceLine(s.base,s.rate))+" <small style='font-size:12px'>combined base fare</small></p><p>"+(s.total==null?"Baggage not fully quoted; compare base fares.":esc(dual(s.total,s.rate))+" estimated total with baggage")+"</p>"+(cross?"<p class='notice'>Different outbound/return airports; allow for ground travel.</p>":"")+"<p class='notice'>"+esc(s.guidance)+"</p><small>"+(s.change==null?"No comparable previous pair check":s.change===0?"Unchanged":esc(cash(Math.abs(s.change)))+(s.change<0?" lower":" higher")+" than previous comparable check")+(s.low==null?"":" · observed low "+esc(cash(s.low)))+"</small><div class='actions'><button data-remove-pair='"+esc(p.id)+"'>Remove pair</button></div></article>";
  });
 }
 $("pairList").innerHTML=html;
}
$("pairList").onclick=async e=>{const id=e.target.dataset.removePair;if(id&&confirm("Remove this combination? Both individual flights stay tracked.")){try{await api("/api/pairs/"+id,{method:"DELETE"});await refresh()}catch(err){$("error").textContent=err.message}}};
$("generateReport").onclick=async()=>{try{const data=await api("/api/report-access",{method:"POST"});$("reportLink").hidden=false;$("reportLink").value=data.link;$("reportLink").select();$("reportStatus").textContent="Copy this private link to your Dot once. It remains valid until revoked or replaced."}catch(err){$("reportStatus").textContent=err.message}};
$("revokeReport").onclick=async()=>{if(!confirm("Revoke the existing private report link?"))return;try{await api("/api/report-access",{method:"DELETE"});$("reportLink").value="";$("reportLink").hidden=true;$("reportStatus").textContent="Report access revoked."}catch(err){$("reportStatus").textContent=err.message}};
function form(f){
 editId=f?.id||null;$("form").reset();$("form").hidden=false;$("formTitle").textContent=f?"Edit trip and baggage":"Track a flight";
 for(const n of ["trip","origin","destination","departure","flight_number","bag_fee"]){const e=$("form").elements[n];e.value=n==="departure"?displayDate(f?.[n]):f?.[n]??"";e.disabled=!!f&&["origin","destination","departure","flight_number"].includes(n)}
 $("form").scrollIntoView({behavior:"smooth"});
}
$("toggle").onclick=()=>form(null);$("cancel").onclick=()=>{$("form").hidden=true};
$("form").onsubmit=async e=>{e.preventDefault();$("error").textContent="";const b=Object.fromEntries(new FormData(e.target));if(!editId){b.departure=toISO(b.departure);if(!b.departure){$("error").textContent="Enter a valid departure date (DD/MM/YYYY).";return}}const button=e.submitter||e.target.querySelector('button[type=submit]');button.disabled=true;try{await api("/api/flights"+(editId?"/"+editId:""),{method:editId?"PATCH":"POST",body:JSON.stringify(b)});$("form").hidden=true;await refresh();await usage()}catch(e){$("error").textContent=e.message}finally{button.disabled=false}};
$("list").onclick=async e=>{if(e.target.dataset.copy){await copyDetails(e.target);return}const edit=e.target.dataset.edit,id=e.target.dataset.archive;if(edit)form(flights.find(f=>f.id===edit));if(id&&confirm("Stop tracking this flight? Its history will be kept.")){try{await api("/api/flights/"+id,{method:"DELETE"});await refresh();await usage()}catch(e){$("error").textContent=e.message}}};
function rank(options){
 const effectivePrice=o=>Number.isFinite(o.price)&&o.price>0&&o.price<10000?o.price:Infinity;
 const score=o=>effectivePrice(o)+o.duration*0.2+o.stops*45+(o.price>=2000?10000:0);
 const compare=(a,b)=>effectivePrice(a)-effectivePrice(b)||a.duration-b.duration||a.number.localeCompare(b.number);
 const paphos=o=>o.segments[0].from==="PFO"||o.segments.at(-1).to==="PFO"?1:0;
 return [...options].sort((a,b)=>Number(!Number.isFinite(effectivePrice(a)))-Number(!Number.isFinite(effectivePrice(b)))||(sortMode==="cheap"?compare(a,b):sortMode==="fast"?a.duration-b.duration||a.stops-b.stops||compare(a,b):((a.stops===0?0:1)-(b.stops===0?0:1))||(score(a)+50*paphos(a))-(score(b)+50*paphos(b))||compare(a,b)));
}
const flightIdentity=o=>o.segments[0].from+"|"+o.segments.at(-1).to+"|"+o.number;
const packages=o=>{
 const key=o.number.slice(0,2);
 if(o.stops)return {items:["Cabin bag","Checked bag"],policy:null};
 if(key==="FR"||key==="RK")return {items:["Regular / Priority · 10kg cabin","Plus · 20kg checked","10kg checked bag","20kg checked bag","Flexi Plus"],policy:"https://help.ryanair.com/hc/en-gb/articles/12888036565521-Ryanair-s-Bag-Policy"};
 if(["U2","EZ","EJ","EC"].includes(key)||/easyjet/i.test(o.airline))return {items:["Large cabin bag","15kg hold bag","23kg hold bag","Inclusive Plus"],policy:"https://www.easyjet.com/en/help/baggage/cabin-bags"};
 if(key==="LS")return {items:["22kg hold bag","Guaranteed cabin bag"],policy:"https://www.jet2.com/en/baggage"};
 if(["W6","W9","W4"].includes(key))return {items:["WIZZ Priority / trolley bag","10kg checked bag","20kg checked bag","26kg checked bag","32kg checked bag","WIZZ Go","WIZZ Plus"],policy:"https://ssr-weu2.wizzair.com/en-gb/help-centre/booking-information-and-services/baggage/baggage-allowance"};
 if(key==="A3")return {items:["Light","Flex","ComfortFlex","Extra checked bag"],policy:"https://en.aegeanair.com/travel-info/travelling-with-aegean/fares-classes/compare-fare-classes/"};
 return {items:["Extra cabin bag","Checked bag","Airline fare bundle"],policy:null};
};
function booking(o){
 const from=o.segments[0].from,to=o.segments.at(-1).to,when=date(o.depart),code=o.number.slice(0,2);
 if(code==="BA"&&/^[A-Z]{3}$/.test(from)&&/^[A-Z]{3}$/.test(to)&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(when)){
  const params=new URLSearchParams({onds:from+"-"+to+"_"+when,ad:"1",yad:"0",ch:"0",inf:"0",cabin:"M",flex:"LOWEST",ond:"1"});
  return {url:"https://www.britishairways.com/travel/book/public/en_gb/flightList?"+params.toString(),label:"British Airways · route & date"};
 }
 if(!o.stops&&code==="LS"){
  const slug={NCL:"newcastle",LCA:"larnaca",PFO:"paphos",LGW:"london-gatwick",LTN:"london-luton",STN:"london-stansted",EDI:"edinburgh",MAN:"manchester",LBA:"leeds-bradford",BFS:"belfast",BHX:"birmingham",BOH:"bournemouth",BRS:"bristol",EMA:"east-midlands",GLA:"glasgow",LPL:"liverpool",JER:"jersey"};
  if(slug[from]&&slug[to])return {url:"https://app.jet2.com/en/cheap-flights/"+slug[from]+"/"+slug[to]+"?from="+encodeURIComponent(when)+"&adults=1&children&infants=0&preselect=true",label:"Jet2 · route & date"};
 }
 if(!o.stops&&["FR","RK"].includes(code)){
  const params=new URLSearchParams({adults:"1",teens:"0",children:"0",infants:"0",dateOut:when,dateIn:"",discount:"0",isReturn:"false",promoCode:"",originIata:from,destinationIata:to,tpAdults:"1",tpTeens:"0",tpChildren:"0",tpInfants:"0",tpStartDate:when,tpEndDate:"",tpDiscount:"0",tpPromoCode:"",tpOriginIata:from,tpDestinationIata:to});
  return {url:"https://www.ryanair.com/gb/en/trip/flights/select?"+params.toString(),label:"Ryanair · route & date"};
 }
 if(!o.stops&&["W6","W9","W4"].includes(code)){
  return {url:"https://www.wizzair.com/en-gb/booking/select-flight/"+encodeURIComponent(from)+"/"+encodeURIComponent(to)+"/"+encodeURIComponent(when)+"/null/1/0/0/null",label:"Wizz Air · route & date"};
 }
 if(!o.stops&&(code==="BY"||/^TOM[0-9]/.test(o.number)||/^TUI Airways$/i.test(o.airline||""))&&/^[A-Z]{3}$/.test(from)&&/^[A-Z]{3}$/.test(to)&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(when)){
  if(when>="2027-05-01"){
   const params=new URLSearchParams({search:"true",language:"en",origin:from,destination:to,begin:when,adults:"1",children:"0",childAge:"",choiceSearch:"true",searchType:"pricegrid",nearByAirports:"true",currency:"false",isOneWay:"true"});
   return {url:"https://www.tuifly.com/en/booking/select/?"+params.toString(),label:"TUI fly · route & date"};
  }
  const params=new URLSearchParams({"flyingFrom[]":from,"flyingTo[]":to,depDate:when,adults:"1",children:"0",childAge:"",choiceSearch:"true",searchType:"pricegrid",nearByAirports:"false",currency:"false",isOneWay:"true"});
  return {url:"https://www.tui.co.uk/flight/search?"+params.toString(),label:"TUI · route & date"};
 }
 if(!o.stops&&(["U2","EZ","EJ","EC"].includes(code)||/easyjet/i.test(o.airline||""))){
  const slug={NCL:"newcastle",LCA:"cyprus-larnaca",PFO:"cyprus-paphos",LGW:"london-gatwick",LTN:"london-luton",EDI:"edinburgh",MAN:"manchester",BFS:"belfast-intl",BHX:"birmingham",BRS:"bristol",GLA:"glasgow",LPL:"liverpool"};
  const allowed={LCA:["NCL","LGW","LTN","MAN","BFS","BHX","BRS","GLA","LPL"],PFO:["LGW","LTN","MAN","BRS","EDI","LPL"]};
  if(slug[from]&&slug[to]&&(allowed[from]?.includes(to)||allowed[to]?.includes(from)))return {url:"https://www.easyjet.com/en/cheap-flights/"+slug[from]+"/"+slug[to],label:"easyJet · route calendar (select date)"};
 }
 if(code==="A3"&&/^[A-Z]{3}$/.test(from)&&/^[A-Z]{3}$/.test(to)&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(when)){
  const params=new URLSearchParams({type:"O",dep:from,arr:to,month:when.slice(0,4)+"-"+Number(when.slice(5,7))});
  return {url:"https://en.aegeanair.com/flight-deals/low-fare-calendar/?"+params.toString(),label:"Aegean · route & month (select date)"};
 }
 if(!o.stops&&code==="CY"){
  if(from==="LCA"&&to==="STN")return {url:"https://www.cyprusairways.com/en/flights-from-larnaka-to-london",label:"Cyprus Airways · route calendar (select date)"};
  if(from==="STN"&&to==="LCA")return {url:"https://www.cyprusairways.com/en/flights-from-london-to-larnaka",label:"Cyprus Airways · route calendar (select date)"};
 }
 const sites={FR:"https://www.ryanair.com/gb/en",RK:"https://www.ryanair.com/gb/en",U2:"https://www.easyjet.com/en",EZ:"https://www.easyjet.com/en",EJ:"https://www.easyjet.com/en",EC:"https://www.easyjet.com/en",LS:"https://www.jet2.com/en",W6:"https://www.wizzair.com/en-gb",W9:"https://www.wizzair.com/en-gb",W4:"https://www.wizzair.com/en-gb",A3:"https://en.aegeanair.com/",BA:"https://www.britishairways.com/",LH:"https://www.lufthansa.com/",CY:"https://book.cyprusairways.com/booking/",KL:"https://www.klm.com/",AF:"https://www.airfrance.com/",BY:"https://www.tui.co.uk/flight/",OS:"https://www.austrian.com/",LX:"https://www.swiss.com/",LO:"https://www.lot.com/",GQ:"https://www.skyexpress.gr/en"};
 return {url:sites[code]||null,label:o.stops?"First airline website (connection)":"Airline website · enter route/date"};
}
const aviosPossible=o=>o.segments.length>0&&o.segments.every(s=>["BA","IB","AA","AY","QR","CX","JL","QF","MH","RJ","AT","AS","FJ","WY","EI","VY"].includes((s.number||o.number||"").slice(0,2)));
let aviosData=null,aviosLoading=null,aviosAttempt=0;
const metro=a=>["LHR","LGW","LCY","LTN","STN","SEN"].includes(a)?"LON":a;
function aviosLegs(o){
 const legs=[];
 for(const [i,s] of o.segments.entries()){
  const number=s.number||(o.segments.length===1?o.number:"");
  if(!/^BA[0-9]/i.test(number||""))continue;
  const from=metro(s.from),to=metro(s.to),day=date(s.depart||(i===0?o.depart:""));
  if(!/^[A-Z]{3}$/.test(from)||!/^[A-Z]{3}$/.test(to)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day))continue;
  legs.push({from,to,day,number});
 }
 return legs;
}
function renderAvios(legs,data,now=Date.now()){
 const fresh=!!data&&Number.isFinite(Date.parse(data.updated_at))&&now-Date.parse(data.updated_at)<=36*3600000&&now-Date.parse(data.updated_at)>=-300000;
 const tags=[["Economy",1,"economy"],["Premium economy",2,"other"],["Business",4,"business"],["First",8,"other"]];
 const rows=legs.map(l=>{
  let value=null;
  if(fresh){
   const bits=data.routes[l.from+"-"+l.to],i=Math.round((Date.parse(l.day)-Date.parse(data.epoch))/86400000);
   if(typeof bits==="string"&&i>=0&&i<data.days&&i<bits.length){const n=parseInt(bits[i],16);if(Number.isFinite(n))value=n;}
  }
  const badges=value===null?"<span class='avios-unknown'>Availability unknown</span>":value===0?"<span class='avios-unknown'>No seats reported</span>":tags.filter(t=>value&t[1]).map(t=>"<span class='avios-"+t[2]+"'>"+t[0]+" reported</span>").join("");
  return "<div><strong>"+esc(l.from+" → "+l.to)+"</strong> · "+esc(displayDate(l.day))+" "+badges+"</div>";
 }).join("");
 const updated=fresh?"Snapshot "+esc(displayDate(data.updated_at))+" "+esc(data.updated_at.slice(11,16))+" UTC":data?"Snapshot outdated; check BA":aviosLoading?"Checking open data…":"Open data unavailable; check BA";
 return rows+"<small class='avios-source'>Route/date only, not a confirmed seat on this flight. "+updated+" · <a class='airline-link' href='https://rewardflights-data.lucy.sh/' target='_blank' rel='noopener noreferrer'>RewardFlights (ODbL)</a></small>";
}
function refreshAviosBadges(){
 for(const el of document.querySelectorAll?.("[data-avios-legs]")||[]){try{el.innerHTML=renderAvios(JSON.parse(el.dataset.aviosLegs),aviosData)}catch{}}
}
function ensureAvios(force=false){
 if(aviosLoading)return force?aviosLoading.then(()=>ensureAvios(true)):aviosLoading;
 if(!force&&Date.now()-aviosAttempt<10*60000)return Promise.resolve();
 aviosAttempt=Date.now();
 aviosLoading=api("/api/avios").then(v=>{aviosData=v}).catch(()=>{}).finally(()=>{aviosLoading=null;refreshAviosBadges()});
 return aviosLoading;
}
function aviosPrice(o){
 const estimate=estimateAvios(o,o.price);
 if(!estimate)return "";
 if(!estimate.economy)return "<small class='avios-source'>"+esc(estimate.eligibility)+". "+esc(estimate.reason)+"</small>";
 const fmt=n=>n.toLocaleString("en-GB"),range=(a,b)=>a===b?fmt(a):fmt(a)+"–"+fmt(b),money=n=>"£"+n.toFixed(2);
 const line=(name,c)=>"<div><strong>"+name+"</strong> · "+range(c.points_min,c.points_max)+" Avios + ~"+money(c.estimated_cash_gbp)+"</div>";
 const e=estimate.economy,b=estimate.business;
 const flag=e.value_flag==="excellent"?"★ Excellent value · 2p+ per Avios":e.value_flag==="standout"?"★ Standout value · 1.5p+ per Avios":e.value_flag==="possible_standout"?"Potential standout value · depends on peak pricing":"";
 const badge=flag?"<div><span class='avios-value-flag "+esc(e.value_flag)+"'>"+esc(flag)+"</span></div>":"";
 const value=e.recommendation?"<div><strong>"+esc(e.recommendation)+"</strong> · "+e.value_min_pence.toFixed(2)+(e.value_min_pence===e.value_max_pence?"":"–"+e.value_max_pence.toFixed(2))+"p/Avios (economy base fare)</div>":"<small>Current cash fare unavailable for comparison.</small>";
 const dates=estimate.legs.map(l=>l.route+" "+(l.peak===null?"peak status unknown":l.peak?"peak":"off-peak")).join(" · ");
 return "<div class='avios-status'><small class='avios-source'>BA reward candidate · estimated, not a confirmed reward ticket</small>"+line("Economy",e)+line("Business",b)+badge+value+"<details><summary>Value & assumptions</summary><small>At 1p/Avios, business is worth considering if comparable business cash fare exceeds "+money(b.break_even_min_gbp)+(b.break_even_min_gbp===b.break_even_max_gbp?"":"–"+money(b.break_even_max_gbp))+". For standout value at 1.5p/Avios, a comparable business cash fare would need to be "+money(b.standout_min_gbp)+(b.standout_min_gbp===b.standout_max_gbp?"":"–"+money(b.standout_max_gbp))+" or higher. No business cash quote available. "+esc(dates)+". Per person, one-way; most Avios / least cash option. "+(estimate.connections?"Sum of sectors, actual connecting quote may differ. ":"")+"Baggage and vouchers not included in comparison. <a href='https://www.turningleftforless.com/british-airways-short-haul-award-chart/' target='_blank' rel='noopener noreferrer'>Reward chart Aug 2026</a> · <a href='https://seatpigeon.com/guides/avios-peak-dates-2027/' target='_blank' rel='noopener noreferrer'>2027 peak calendar</a>. Confirm the exact award and price with BA before transferring points.</small></details></div>";
}
function aviosFlag(o){
 const legs=aviosLegs(o);if(!legs.length&&!aviosPossible(o))return "";
 const link=" <a class='tag airline-link' href='https://www.britishairways.com/content/the-british-airways-club/avios/spending-avios/reward-availability' target='_blank' rel='noopener noreferrer'>BA · verify exact reward seat &amp; price</a>";
 if(!legs.length)return link+aviosPrice(o);
 ensureAvios();
 return aviosPrice(o)+link+"<div class='avios-status' data-avios-legs='"+esc(JSON.stringify(legs))+"'>"+renderAvios(legs,aviosData)+"</div>";
}
function airlineActions(o){
 const link=booking(o),details=[o.airline||"",o.number,o.segments[0].from+" → "+o.segments.at(-1).to,displayDate(o.depart),String(o.depart||"").length>10?clock(o.depart):""].filter(Boolean).join(" · ");
 return (link.url?"<a class='airline-link' href='"+esc(link.url)+"' target='_blank' rel='noopener noreferrer'>"+esc(link.label)+"</a>":"<small>Direct airline link unavailable</small>")+"<button type='button' data-copy='"+esc(details)+"'>Copy flight details</button>";
}
function watchOption(f){
 let segments;
 try{segments=JSON.parse(f.segments)}catch{}
 if(!Array.isArray(segments)||!segments.length)segments=[{from:f.origin,to:f.destination,number:f.flight_number,depart:f.departure,airline:f.airline}];
 return {number:f.flight_number,airline:f.airline,depart:f.depart||f.departure,stops:f.stops??(segments.length-1),segments};
}
async function copyDetails(button){
 try{await navigator.clipboard.writeText(button.dataset.copy);button.textContent="Copied";}catch{button.textContent=button.dataset.copy;}
}
function baggage(s,o,i){
 if(o.price==null)return "<p class='notice muted'>Baggage total unavailable until the airline confirms a fare.</p>";
 const id=i+"|"+flightIdentity(o),p=packages(o),chosen=bags.get(id)||{choice:"",fee:""};
 return "<details class='bag-panel' "+(chosen.choice?"open":"")+"><summary>Baggage & fare options</summary><label>Choose package<select data-bag-choice='"+esc(id)+"'><option value=''>Base fare / no extra bag</option>"+p.items.map(x=>"<option "+(chosen.choice===x?"selected":"")+">"+esc(x)+"</option>").join("")+"</select></label><div data-bag-form='"+esc(id)+"' "+(!chosen.choice?"hidden":"")+"><small>Live bundle fee not provided. Enter the extra cost quoted by the airline.</small><label>Extra cost (£)<input type='number' min='0' max='10000' step='0.01' placeholder='Unknown' data-bag-fee='"+esc(id)+"' value='"+esc(chosen.fee)+"'></label><strong data-bag-total='"+esc(id)+"'>"+(chosen.fee!==""&&chosen.choice?esc(dual(o.price+Number(chosen.fee),s.rate))+" estimated total":"Total unavailable until fee entered")+"</strong></div>"+(p.policy?"<br><a class='airline-link' target='_blank' rel='noopener noreferrer' href='"+esc(p.policy)+"'>Official baggage options</a>":"")+"</details>";
}
function selectedLeg(key){
 const choice=pairChoice[key];if(!choice)return null;
 const s=searches[choice.i],o=s?.options.find(x=>flightIdentity(x)===choice.identity);
 if(!s||!o)return null;
 const existing=flights.find(f=>f.origin===o.segments[0].from&&f.destination===o.segments.at(-1).to&&f.departure===s.route.departure&&f.flight_number===o.number);
 const bag=bags.get(choice.i+"|"+choice.identity),fee=existing?existing.bag_fee:bag?.choice&&bag.fee!==""?Number(bag.fee):null;
 return {s,o,existing,fee};
}
function legChoiceText(leg,label){
 return leg?"<strong>"+esc(label+": "+leg.o.segments[0].from+" → "+leg.o.segments.at(-1).to+" · "+leg.o.number)+"</strong><br>"+esc(displayDate(leg.s.route.departure))+" · "+esc(clock(leg.o.depart))+" → "+esc(clock(leg.o.arrive))+" · "+esc(dual(leg.o.price,leg.s.rate)):"<strong>"+label+":</strong> Choose a flight below.";
}
function drawPairBuilder(){
 const box=$("tripBuilder");box.hidden=!showReturn||!searches.length;if(box.hidden){box.innerHTML="";return}
 const a=selectedLeg("outbound"),b=selectedLeg("inbound"),base=a?.o.price!=null&&b?.o.price!=null?a.o.price+b.o.price:null,full=base!=null&&a.fee!=null&&b.fee!=null?base+a.fee+b.fee:null,rate=a?.s.rate||b?.s.rate;
 const invalid=a&&b&&b.o.depart<a.o.arrive;
 box.innerHTML="<section class='card trip-builder'><h2 style='margin-top:0'>Compare a return trip</h2><p class='notice muted'>Pick one outbound and one return from the results. Save as a shortlisted pair to compare daily totals. Already tracked flights reuse their baggage settings.</p><div class='flight-columns split'><div class='pair-leg'>"+legChoiceText(a,"Outbound")+"</div><div class='pair-leg'>"+legChoiceText(b,"Return")+"</div></div>"+(a&&b?"<p class='price'>"+(base==null?"Price unavailable":priceLine(base,rate))+" <small>combined base fare</small></p><p>"+(full==null?"Baggage not fully quoted.":esc(dual(full,rate))+" estimated total with baggage.")+"</p>":"")+(invalid?"<p class='error'>Return departs before outbound arrival.</p>":"")+"<div class='actions'><button class='primary' data-save-pair "+(!a||!b||invalid?"disabled":"")+">Save & track pair</button><button data-clear-pair>Clear selection</button></div><p id='pairStatus' role='status' class='notice'></p></section>";
}
async function trackLeg(leg){
 if(leg.existing)return leg.existing.id;
 const {s,o,fee}=leg;
 const r=await api("/api/favourites",{method:"POST",body:JSON.stringify({...s.route,number:o.number,actual_origin:o.segments[0].from,actual_destination:o.segments.at(-1).to,trip:tripName.slice(0,60),bag_fee:fee})});
 return r.id;
}
$("tripBuilder").onclick=async e=>{
 if(e.target.dataset.clearPair!==undefined){pairChoice={outbound:null,inbound:null};drawSearch();return}
 if(e.target.dataset.savePair===undefined||e.target.disabled)return;
 const a=selectedLeg("outbound"),b=selectedLeg("inbound");if(!a||!b)return;
 e.target.disabled=true;
 try{const outbound_id=await trackLeg(a),inbound_id=await trackLeg(b);await api("/api/pairs",{method:"POST",body:JSON.stringify({trip:tripName.slice(0,60),outbound_id,inbound_id})});await refresh();await usage();$("pairStatus").textContent="Pair saved. Choose another combination or open Watchlist."}
 catch(err){await refresh();await usage();$("pairStatus").textContent=err.message+" If a leg was added before the error it remains in Watchlist."}
};
function drawSearch(){
 if(!searches.length)return;
 $("filters").hidden=false;const columns={outbound:"",inbound:""};
 for(let i=0;i<searches.length;i++){
   const s=searches[i],r=s.route;let html="";const options=rank(s.options.filter(o=>!$("direct").checked||o.stops===0));
   html+="<div class='search-head'><h2>"+esc(nameAirport(r.origin))+" → "+esc(nameAirport(r.destination))+"</h2><small>"+esc(displayDate(r.departure))+" · "+options.length+" options</small></div><small>"+(s.cached?"Saved daily search":"Checked just now")+(s.rate?" · Revolut £1 = €"+s.rate.toFixed(4)+" · "+esc(displayDate(s.rate_at)):" · Revolut rate unavailable")+"</small>";
   const visible=expanded.has(i)?options:options.slice(0,8);
   if(!visible.length)html+="<p>No matching flights. Try a different date or allow connections.</p>";
   for(const o of visible){
     const tracked=flights.some(f=>f.origin===o.segments[0].from&&f.destination===o.segments.at(-1).to&&f.departure===r.departure&&f.flight_number===o.number);
     const identity=flightIdentity(o);const arrivalDay=date(o.arrive)!==r.departure?" ("+esc(displayDate(o.arrive))+")":"";
     html+="<article><div class='top'><div><h3>"+esc(o.airline||o.number)+"</h3><small>"+esc(o.number)+" · "+esc(o.segments[0].from)+" → "+esc(o.segments.at(-1).to)+"</small>"+aviosFlag(o)+"</div><span class='tag'>"+(o.stops===0?"Direct":o.stops+" stop"+(o.stops===1?"":"s"))+"</span></div><p class='flight-details'><strong>"+esc(clock(o.depart))+" → "+esc(clock(o.arrive))+"</strong>"+arrivalDay+" · "+mins(o.duration)+"</p>"+(o.stops?o.segments.map(x=>"<p class='segment flight-details'>"+esc(x.from)+" "+esc(clock(x.depart))+" → "+esc(x.to)+" "+esc(clock(x.arrive))+" · "+esc(x.number)+"</p>").join(""):"")+"<p class='price'>"+(o.price==null?"<span class='pill verify'>Price unavailable</span>":priceLine(o.price,s.rate)+" <small style='font-size:12px'>base fare</small>")+"</p>"+(o.price==null?"<p class='notice'>"+(o.price_issue?.startsWith("TUI booking migration")?"TUI moved summer bookings to TUI fly; use the link for the current fare.":"No reliable fare from Google Flights; check the airline directly.")+"</p>":o.price>=2000?"<p class='notice'>Unusually high quote. Verify with the airline.</p>":"")+baggage(s,o,i)+"<div class='actions'>"+airlineActions(o)+(showReturn?"<button class='pair-choice' aria-pressed='"+(pairChoice[r.leg]?.i===i&&pairChoice[r.leg]?.identity===identity)+"' data-pair-choice='"+i+"' data-identity='"+esc(identity)+"'>"+(pairChoice[r.leg]?.i===i&&pairChoice[r.leg]?.identity===identity?"✓ Selected":"Select "+(r.leg==="inbound"?"return":"outbound"))+"</button>":"")+"<button class='watch-star' data-favorite='"+i+"' data-number='"+esc(o.number)+"' data-identity='"+esc(identity)+"' "+(tracked?"disabled":"")+">"+(tracked?"★ Tracking":"☆ Track flight")+"</button></div></article>";
   }
   if(options.length>8&&!expanded.has(i))html+="<button data-more='"+i+"'>Show all "+options.length+" results</button>";
   columns[r.leg==="inbound"?"inbound":"outbound"]+=html;
 }
 legColumns("results",columns);drawPairBuilder();
}
for(const name of ["best","cheap","fast"]){$(name).onclick=()=>{sortMode=name;for(const b of ["best","cheap","fast"])$(b).setAttribute("aria-pressed",b===name);drawSearch()}}
$("direct").onchange=drawSearch;
$("results").onclick=async e=>{
 if(e.target.dataset.copy){await copyDetails(e.target);return}
 if(e.target.dataset.pairChoice!==undefined){const i=Number(e.target.dataset.pairChoice),s=searches[i],identity=e.target.dataset.identity;if(s?.options.some(o=>flightIdentity(o)===identity)){pairChoice[s.route.leg]={i,identity};drawSearch()}return}
 const i=e.target.dataset.favorite;if(e.target.dataset.more!==undefined){expanded.add(Number(e.target.dataset.more));drawSearch();return}
 if(i===undefined)return;const s=searches[Number(i)],number=e.target.dataset.number,identity=e.target.dataset.identity,o=s.options.find(x=>flightIdentity(x)===identity),bag=bags.get(i+"|"+identity);if(!o)return;const button=e.target;button.disabled=true;$("searchError").textContent="";
 try{await api("/api/favourites",{method:"POST",body:JSON.stringify({...s.route,number,actual_origin:o.segments[0].from,actual_destination:o.segments.at(-1).to,trip:tripName,bag_fee:bag?.choice&&bag.fee!==""?Number(bag.fee):null})});$("searchStatus").textContent="Flight added to your watchlist.";await refresh();await usage()}
 catch(err){$("searchError").textContent=err.message;button.disabled=false}
};
$("results").oninput=e=>{const id=e.target.dataset.bagChoice||e.target.dataset.bagFee;if(!id)return;const [i,...rest]=id.split("|"),o=searches[Number(i)]?.options.find(x=>flightIdentity(x)===rest.join("|"));if(!o)return;const panel=e.target.closest(".bag-panel"),choice=panel.querySelector("[data-bag-choice]").value,feeInput=panel.querySelector("[data-bag-fee]");const old=bags.get(id);if(e.target.dataset.bagChoice&&old?.choice!==choice)feeInput.value="";const fee=feeInput.value!==""&&feeInput.validity.valid?feeInput.value:"";bags.set(id,{choice,fee});panel.querySelector("[data-bag-form]").hidden=!choice;panel.querySelector("[data-bag-total]").textContent=choice&&fee!==""?dual(o.price+Number(fee),searches[Number(i)].rate)+" estimated total":"Total unavailable until fee entered";drawPairBuilder();};
const offsetDate=(t,n)=>new Date(Date.parse(t)+n*86400000).toISOString().slice(0,10);
function drawFlex(){
 const columns={outbound:"",inbound:""};flexRoutes.forEach((r,i)=>{columns[r.leg==="inbound"?"inbound":"outbound"]+="<section class='card'><strong>"+esc(nameAirport(r.origin))+" → "+esc(nameAirport(r.destination))+"</strong><p class='notice muted'>"+(r.prices?"Lowest calendar estimates, not specific flights.":r.origin==="CYPRUS"||r.destination==="CYPRUS"?"Choose a date; one grouped search for both Cyprus airports.":"Preview the nearby dates for one search, then choose a flight date.")+"</p><div class='flex-options'>"+[-1,0,1].map(n=>offsetDate(r.departure,n)).filter(d=>d>=new Date().toISOString().slice(0,10)).map(d=>{const quote=r.prices?.find(p=>p.date===d);return "<button data-flex='"+i+"' data-depart='"+d+"'>"+esc(displayDate(d))+(quote?" · "+esc(dual(quote.price,r.rate)):"")+"</button>"}).join("")+"</div>"+(!r.prices&&r.origin!=="CYPRUS"&&r.destination!=="CYPRUS"?"<button data-preview='"+i+"'>Preview prices (1 search)</button>":"")+"</section>"});legColumns("flexResults",columns);
}
async function runRoute(r){const result=await api("/api/search",{method:"POST",body:JSON.stringify(r)});searches.push({...result,route:r});drawSearch();await usage()}
$("flexResults").onclick=async e=>{
 const i=e.target.dataset.preview??e.target.dataset.flex;if(i===undefined||e.target.disabled)return;const r=flexRoutes[Number(i)],button=e.target;button.disabled=true;$("searchError").textContent="";
 try{if(e.target.dataset.preview!==undefined){const res=await api("/api/calendar",{method:"POST",body:JSON.stringify(r)});r.prices=res.prices;r.rate=res.rate;drawFlex();await usage()}else{const chosen={origin:r.origin,destination:r.destination,departure:button.dataset.depart,leg:r.leg};if(!searches.some(s=>s.route.origin===chosen.origin&&s.route.destination===chosen.destination&&s.route.departure===chosen.departure)){await runRoute(chosen)}$("searchStatus").textContent="Choose a favourite to track."}}catch(err){$("searchError").textContent=err.message;await usage()}finally{button.disabled=false}
};
$("searchForm").onsubmit=async e=>{
 e.preventDefault();const button=e.submitter||e.target.querySelector('button[type=submit]'),b=Object.fromEntries(new FormData(e.target));b.origin=b.origin.trim().toUpperCase();b.destination=b.destination.trim().toUpperCase();
 const rawReturn=b.return;b.departure=toISO(b.departure);b.return=toISO(b.return);if(!b.departure||(rawReturn&&!b.return)||b.departure<new Date().toISOString().slice(0,10)){$("searchError").textContent="Enter dates as DD/MM/YYYY.";return}
 if(b.return&&b.return<b.departure){$("searchError").textContent="Return date must be on or after the outbound date.";return}
 if(!validAirport(b.origin)||!validAirport(b.destination)||b.origin===b.destination){$("searchError").textContent="Choose two different valid airport codes.";return}
 saveSearch(b);showReturn=!!b.return;
 button.disabled=true;searches=[];expanded=new Set();bags=new Map();flexRoutes=[];pairChoice={outbound:null,inbound:null};$("tripBuilder").hidden=true;$("flexResults").textContent="";$("results").textContent="";$("filters").hidden=true;$("searchError").textContent="";$("searchStatus").textContent="Searching for flights…";
 tripName=b.trip.trim()||nameAirport(b.origin)+" → "+nameAirport(b.destination);
 const routes=[{origin:b.origin,destination:b.destination,departure:b.departure,leg:"outbound"}];
 if(b.return)routes.push({origin:b.destination,destination:b.origin,departure:b.return,leg:"inbound"});
 if(b.flex){flexRoutes=routes;drawFlex();$("searchStatus").textContent="Select dates to search; no credits used yet.";button.disabled=false;return}
 const failures=[];
 try{
  for(const r of routes){try{await runRoute(r)}catch(err){failures.push(r.origin+" → "+r.destination+": "+err.message)}}
  $("searchStatus").textContent=searches.length?"Choose a favourite to track.":"No results available.";
  $("searchError").textContent=failures.join(" ");
 }finally{button.disabled=false;await usage()}
};
dateControls();restoreSearch();refresh();usage();
</script></body></html>`;
