export const HTML=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>FlightWatch</title>
<style>
:root{color-scheme:light dark;--accent:#147b69}*{box-sizing:border-box}body{font:16px system-ui;margin:auto;max-width:680px;padding:24px 16px 48px;line-height:1.45}h1{font-size:30px;margin:0}h2{font-size:21px;margin:24px 0 8px}p{margin:8px 0}small,.muted{opacity:.77}.top{display:flex;align-items:center;justify-content:space-between;gap:12px}.summary,article,form{border:1px solid #8886;border-radius:16px;padding:16px;margin:12px 0}.summary{background:#147b6915}button,input{font:inherit;padding:10px;border:1px solid #8888;border-radius:9px;min-width:0}button{cursor:pointer}button.primary{color:#fff;background:var(--accent);border:0}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.row>*{flex:1}label{display:block;font-size:14px;font-weight:600;margin:8px 0}label input{display:block;width:100%;margin-top:5px}.price{font-size:28px;font-weight:750}.pill{display:inline-block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:4px 9px;border-radius:22px;border:1px solid}.book{color:#0a8c68}.verify{color:#c77700}.wait{color:#64748b}article h3{margin:0 0 4px;font-size:17px}svg{width:100%;height:44px}.actions{display:flex;justify-content:space-between;gap:8px;margin-top:12px}.actions button{font-size:13px}.notice{font-size:14px;margin:8px 0}#error{color:#b43e30;min-height:1.2em}#form[hidden]{display:none}
</style>
<body><div class="top"><div><h1>FlightWatch</h1><p class="muted">One daily check. Less searching.</p></div><div><button class="primary" id="toggle">+ Add flight</button> <form method="post" action="/logout" style="border:0;padding:0;margin:6px 0 0;text-align:right"><button type="submit">Sign out</button></form></div></div>
<section class="summary" id="summary">Loading your watchlist…</section>
<form id="form" hidden><h2 id="formTitle">Track a flight</h2><label>Trip or group<input name="trip" maxlength="60" placeholder="e.g. Summer in Cyprus" required></label>
<div class="row"><label>From (airport)<input name="origin" maxlength="3" placeholder="NCL" required></label><label>To (airport)<input name="destination" maxlength="3" placeholder="LCA" required></label></div>
<div class="row"><label>Departure date<input name="departure" type="date" required></label><label>Flight number<input name="flight_number" placeholder="XX123" maxlength="10" required></label></div>
<div class="row"><label>Target total £ (optional)<input name="target" type="number" min="1" max="10000" step="1"></label><label>Extra baggage £ (optional)<input name="bag_fee" type="number" min="0" max="10000" step="1" placeholder="0 if no bag"></label></div>
<p class="notice muted">Fares checked tomorrow morning. Bag cost is your estimate; always confirm the total on the airline website. Flights sharing a route and date use the same search.</p>
<div class="row"><button type="submit" class="primary">Save flight</button><button type="button" id="cancel">Cancel</button></div></form><p id="error" role="alert"></p>
<main id="list"></main><footer><small>Prices are Google Flights estimates in GBP, not guaranteed booking quotes. No automated booking or paid search overages.</small></footer>
<script>
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const cash=v=>v==null?"—":"£"+v;
let flights=[],editId=null;
const usable=f=>f.observations.filter(o=>o.status==="ok"&&o.price!=null);
function state(f){
 const latest=f.observations[0],good=usable(f),today=new Date().toISOString().slice(0,10);
 const current=latest&&latest.day===today&&latest.status==="ok";
 const amount=current?latest.price:null,total=amount!=null&&f.bag_fee!=null?amount+f.bag_fee:null;
 const last=good[0],prev=good.find(o=>o.day!==latest?.day);
 const change=current&&prev?latest.price-prev.price:null;
 const low=good.length?Math.min(...good.map(o=>o.price)):null;
 let label="Verify",reason="No check today yet.";
 if(latest&&latest.day===today&&latest.status==="not_returned")reason="Not returned by Google Flights; check the airline.";
 else if(latest&&latest.day===today&&latest.status==="review")reason="Unusual price; confirm directly.";
 else if(latest&&latest.day===today&&latest.status==="budget")reason="Free search limit reached.";
 else if(latest&&latest.day===today&&latest.status==="error")reason="Search failed; previous prices may be stale.";
 else if(current){
   const days=Math.ceil((Date.parse(f.departure)-Date.parse(today))/86400000);
   if(f.bag_fee==null){label="Verify";reason="Add estimated baggage cost (0 for none) to compare totals.";}
   else if(f.target!=null&&total<=f.target){label="Book";reason="Within your target total; confirm directly.";}
   else if(days<=7){label="Verify";reason="Departure is close; review booking now.";}
   else if(f.target!=null){label="Wait";reason="Above your target. Check again tomorrow.";}
   else {label="Wait";reason="No target set; monitor, not a price prediction.";}
 }
 return {latest,good,current,amount,total,last,change,low,label,reason};
}
async function api(path,options){
 const r=await fetch(path,{...options,headers:{"Content-Type":"application/json"}});
 if(r.status===401){location.reload();throw Error("Please sign in again.");}
 if(!r.ok){let msg="Request failed.";try{msg=(await r.json()).error||msg}catch{}throw Error(msg)}
 return r.json();
}
async function refresh(){try{flights=(await api("/api/flights")).flights;draw()}catch(e){$("error").textContent=e.message;$("summary").textContent="Unable to load your watchlist."}}
function draw(){
 const states=flights.map(f=>[f,state(f)]),books=states.filter(x=>x[1].label==="Book").length,verify=states.filter(x=>x[1].label==="Verify").length;
 $("summary").innerHTML="<strong>"+flights.length+" tracked · "+books+" within target · "+verify+" need review</strong><p>"+(flights.length?"Latest check status, grouped by trip. No extra searches when you open this page.":"Add a flight you're considering and check back tomorrow.")+"</p>";
 const groups=new Map();for(const [f,s] of states){if(!groups.has(f.trip))groups.set(f.trip,[]);groups.get(f.trip).push([f,s])}
 let html="";
 for(const [name,items] of groups){
   html+="<h2>"+esc(name)+"</h2>";
   items.sort((a,b)=>(a[1].total??Infinity)-(b[1].total??Infinity));
   for(const [f,s] of items){
     const history=s.good.slice(0,30).reverse().map(o=>o.price),lo=Math.min(...history),hi=Math.max(...history);
     const points=history.map((v,i)=>(300*i/Math.max(1,history.length-1))+","+(40-(v-lo)/(hi-lo||1)*35)).join(" ");
     const change=s.change==null?"No previous usable check":s.change===0?"Unchanged":(s.change<0?"↓ ":"↑ ")+cash(Math.abs(s.change))+" since previous usable check";
     html+="<article><div class='top'><div><h3>"+esc(f.origin)+" → "+esc(f.destination)+" · "+esc(f.flight_number)+"</h3><small>"+esc(f.departure)+"</small></div><span class='pill "+s.label.toLowerCase()+"'>"+s.label+"</span></div><p class='price'>"+(s.current?cash(s.amount):"—")+" <small style='font-size:13px'>base fare</small></p><p>"+(s.total==null?"Total not available":cash(s.total)+" estimated total")+" · target "+cash(f.target)+"</p><p class='notice'>"+esc(s.reason)+"</p><small>"+esc(change)+" · lowest usable "+cash(s.low)+(s.last&&!s.current?" · last usable fare "+cash(s.last.price):"")+"</small>"+(history.length>1?"<svg viewBox='0 0 300 44' preserveAspectRatio='none'><polyline points='"+points+"' fill='none' stroke='currentColor' stroke-width='2'/></svg>":"")+"<div class='actions'><button data-edit='"+f.id+"'>Edit trip / budget</button><button data-archive='"+f.id+"'>Stop tracking</button></div></article>";
   }
 }
 $("list").innerHTML=html;
}
function form(f){
 editId=f?.id||null;$("form").reset();$("form").hidden=false;$("formTitle").textContent=f?"Edit trip and budget":"Track a flight";
 for(const n of ["trip","origin","destination","departure","flight_number","target","bag_fee"]){const e=$("form").elements[n];e.value=f?.[n]??"";e.disabled=!!f&&["origin","destination","departure","flight_number"].includes(n)}
 $("form").scrollIntoView({behavior:"smooth"});
}
$("toggle").onclick=()=>form(null);$("cancel").onclick=()=>{$("form").hidden=true};
$("form").onsubmit=async e=>{e.preventDefault();$("error").textContent="";const b=Object.fromEntries(new FormData(e.target));const button=e.submitter;button.disabled=true;try{await api("/api/flights"+(editId?"/"+editId:""),{method:editId?"PATCH":"POST",body:JSON.stringify(b)});$("form").hidden=true;await refresh()}catch(e){$("error").textContent=e.message}finally{button.disabled=false}};
$("list").onclick=async e=>{const edit=e.target.dataset.edit,id=e.target.dataset.archive;if(edit)form(flights.find(f=>f.id===edit));if(id&&confirm("Stop tracking this flight? Its history will be kept.")){try{await api("/api/flights/"+id,{method:"DELETE"});await refresh()}catch(e){$("error").textContent=e.message}}};
refresh();
</script></body></html>`;
