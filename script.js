"use strict";
/* ---------- DATA (sample/demo data – replace with real hospital feeds) ---------- */
const AREAS = {
  "Hitec City": [17.4435, 78.3772], "Gachibowli": [17.4401, 78.3489], "Madhapur": [17.4483, 78.3915],
  "Banjara Hills": [17.4126, 78.4482], "Jubilee Hills": [17.4325, 78.4071], "Secunderabad": [17.4399, 78.4983],
  "Kukatpally": [17.4948, 78.3996], "LB Nagar": [17.3457, 78.5522], "Charminar": [17.3616, 78.4747],
  "Dilsukhnagar": [17.3688, 78.5247], "Ameerpet": [17.4375, 78.4482], "Uppal": [17.4058, 78.5591]
};
// name, area, lat, lng, phone, [general, icu, ventilator, oxygen], price tier (1-3), tags
const RAW = [
  ["City Care Hospital","Madhapur",17.4500,78.3900,"04000000001",[60,4,3,18],2,["trauma","cath","cardio","pharmacy"]],
  ["Lifeline Multispeciality","Gachibowli",17.4410,78.3520,"04000000002",[85,9,6,25],3,["trauma","cath","cardio","picu","pharmacy"]],
  ["Sunrise Heart Institute","Banjara Hills",17.4140,78.4400,"04000000003",[40,6,4,14],3,["cath","cardio","pharmacy"]],
  ["Metro General Hospital","Ameerpet",17.4360,78.4500,"04000000004",[95,12,8,30],1,["trauma","burn","pharmacy"]],
  ["Little Stars Children's Hospital","Jubilee Hills",17.4300,78.4100,"04000000005",[35,5,2,12],2,["picu","pharmacy"]],
  ["Apex Trauma & Burns Centre","Secunderabad",17.4420,78.5010,"04000000006",[70,8,5,22],2,["trauma","burn","pharmacy"]],
  ["Greenfield Hospital","Kukatpally",17.4930,78.4020,"04000000007",[50,3,1,10],1,["trauma","pharmacy"]],
  ["Riverside Medical Centre","Charminar",17.3630,78.4760,"04000000008",[100,15,10,30],1,["trauma","cath","cardio","burn","picu","pharmacy"]],
  ["Zenith Super Speciality","Hitec City",17.4460,78.3760,"04000000009",[45,2,2,8],3,["cath","cardio"]],
  ["Unity Community Hospital","LB Nagar",17.3470,78.5530,"04000000010",[75,7,4,20],1,["trauma","picu","pharmacy"]],
  ["Crescent Cardiac Care","Dilsukhnagar",17.3700,78.5240,"04000000011",[30,5,3,9],2,["cath","cardio"]],
  ["Harmony Hospital","Uppal",17.4070,78.5570,"04000000012",[55,4,2,15],1,["trauma","pharmacy"]],
  ["Orchid Women & Child Hospital","Jubilee Hills",17.4250,78.4150,"04000000013",[28,6,2,11],2,["picu","pharmacy"]],
  ["Nova Emergency Hospital","Gachibowli",17.4300,78.3400,"04000000014",[65,10,7,26],2,["trauma","burn","cath","pharmacy"]],
  ["Heritage Teaching Hospital","Secunderabad",17.4500,78.4900,"04000000015",[90,14,9,28],1,["trauma","cardio","burn","picu","pharmacy"]]
];
const TAGNAMES = {trauma:"24/7 Trauma Centre",cath:"Cath Lab",cardio:"Cardiology",picu:"Pediatric ICU",burn:"Burn Unit",pharmacy:"24/7 Pharmacy"};
// Bed charges per day in INR by tier (indicative demo values)
const PRICE = {
  1:{gen:1500,icu:7000,vent:4000,oxy:800,er:500},
  2:{gen:3000,icu:12000,vent:6000,oxy:1200,er:1000},
  3:{gen:5500,icu:22000,vent:9000,oxy:2000,er:2000}
};
const HOSP = RAW.map((r,i)=>({id:i,name:r[0],area:r[1],lat:r[2],lng:r[3],phone:r[4],
  beds:{gen:r[5][0],icu:r[5][1],vent:r[5][2],oxy:r[5][3]},price:PRICE[r[6]],tags:r[7],
  ts:Date.now()-(i===6?5.5*3600e3:(3+i*7)*60e3)}));   // hospital #7 is deliberately stale (>4h)
const BEDLABEL = {gen:"General",icu:"ICU",vent:"Ventilator",oxy:"Oxygen"};
const FILTERS = [["icu","ICU bed"],["vent","Ventilator"],["oxy","Oxygen"],["trauma","Trauma"],["cath","Cath Lab"],["cardio","Cardiology"],["picu","Pediatric ICU"],["burn","Burn Unit"],["pharmacy","24/7 Pharmacy"]];
const STALE_MS = 4*3600e3, KEY = "carecompass_state_v1";

/* ---------- STATE ---------- */
let me = {lat:17.4435, lng:78.3772, label:"Hitec City"};
const active = new Set();
let admin = false, map, layer;
const $ = id => document.getElementById(id);

function loadState(){
  try{ const s = JSON.parse(localStorage.getItem(KEY)||"{}");
    HOSP.forEach(h=>{ if(s[h.id]){ h.beds = s[h.id].beds; h.ts = s[h.id].ts; } }); }catch(e){}
}
function saveState(){
  try{ const s={}; HOSP.forEach(h=>s[h.id]={beds:h.beds,ts:h.ts}); localStorage.setItem(KEY,JSON.stringify(s)); }catch(e){}
}

/* ---------- LOGIC ---------- */
function haversine(a,b,c,d){            // km between two lat/lng points
  const R=6371, r=x=>x*Math.PI/180, dLa=r(c-a), dLo=r(d-b);
  const k=Math.sin(dLa/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(dLo/2)**2;
  return 2*R*Math.asin(Math.sqrt(k));
}
function status(h){
  if(h.beds.icu===0) return ["full","ER Full – Divert"];
  if(h.beds.icu<=2 || h.beds.gen<=10) return ["busy","Busy"];
  return ["ok","Normal"];
}
function ago(ts){
  const m=Math.max(0,Math.round((Date.now()-ts)/60000));
  return m<60? m+" mins ago" : Math.floor(m/60)+" hr "+(m%60)+" min ago";
}
const inr = n => "₹"+n.toLocaleString("en-IN");
function etaMin(km){ return Math.max(2, Math.round(km*1.25/30*60*parseFloat($("trafficSel").value))); } // road factor 1.25, 30 km/h base
const dirUrl = h => `https://www.google.com/maps/dir/?api=1&origin=${me.lat},${me.lng}&destination=${h.lat},${h.lng}&travelmode=driving`;

function visible(){
  const radius=parseFloat($("radiusSel").value);
  return HOSP.map(h=>({h,km:haversine(me.lat,me.lng,h.lat,h.lng)}))
    .filter(x=>x.km<=radius)
    .filter(x=>[...active].every(f=> ["icu","vent","oxy"].includes(f)? x.h.beds[f]>0 : x.h.tags.includes(f)))
    .sort((a,b)=>a.km-b.km);
}

/* ---------- RENDER ---------- */
function bedBox(k,n){
  const c = n===0?"zero":n<=3?"low":"";
  return `<div class="bed ${c}"><b>${n}</b><span>${BEDLABEL[k]}</span></div>`;
}
function card({h,km}){
  const [cls,txt]=status(h), stale=Date.now()-h.ts>STALE_MS;
  return `<article class="card ${cls}">
    <div class="head"><div><h3>${h.name}</h3><div class="sub">${h.area}</div></div>
      <span class="badge ${cls}">${cls==="ok"?"✔ ":cls==="busy"?"⚠ ":"✖ "}${txt}</span></div>
    <div class="meta"><span>📍 ${km.toFixed(1)} km</span><span>🚑 ~${etaMin(km)} min</span></div>
    ${stale?`<div class="stale">⚠ Data not updated in over 4 hours – call to confirm beds</div>`:""}
    <div class="upd">Last updated: ${ago(h.ts)}</div>
    <div class="beds">${Object.keys(h.beds).map(k=>bedBox(k,h.beds[k])).join("")}</div>
    <div class="tags">${h.tags.map(t=>`<span class="tag">${TAGNAMES[t]}</span>`).join("")}</div>
    <table class="price"><caption class="muted" style="text-align:left">Indicative charges (per day)</caption>
      <tr><td>General ward bed</td><td>${inr(h.price.gen)}</td></tr>
      <tr><td>ICU bed</td><td>${inr(h.price.icu)}</td></tr>
      <tr><td>Ventilator support</td><td>+ ${inr(h.price.vent)}</td></tr>
      <tr><td>Oxygen bed</td><td>${inr(h.price.oxy)}</td></tr>
      <tr><td>Emergency room fee</td><td>${inr(h.price.er)}</td></tr></table>
    <div class="actions">
      <a class="btn call" href="tel:108">📞 Call 108 Ambulance</a>
      <a class="btn nav" href="${dirUrl(h)}" target="_blank" rel="noopener">🧭 Directions</a>
      <a class="btn" href="tel:${h.phone}">☎ Hospital desk</a>
      <button class="btn alert" data-alert="${h.id}">🔔 Send pre-arrival alert</button>
    </div></article>`;
}

function render(){
  const list=visible();
  $("count").textContent = list.length+" hospitals near "+me.label;
  $("list").innerHTML = list.length? list.map(card).join("")
    : `<div class="panel">No hospital matches. Widen the distance or remove a filter, and call <a href="tel:108">108</a>.</div>`;
  $("gmapsLoc").href=`https://www.google.com/maps/search/?api=1&query=${me.lat},${me.lng}`;
  drawMap(list);
  if(admin) drawAdmin();
}

function drawMap(list){
  if(!window.L) return;
  if(!map){ map=L.map("map"); L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map); layer=L.layerGroup().addTo(map); }
  layer.clearLayers();
  const icon=c=>L.divIcon({className:"",html:`<div class="pin ${c}"></div>`,iconSize:[22,22],iconAnchor:[11,11]});
  L.marker([me.lat,me.lng],{icon:icon("me")}).addTo(layer).bindPopup("<b>You are here</b><br>"+me.label);
  const pts=[[me.lat,me.lng]];
  list.forEach(({h,km})=>{ const [c,t]=status(h); pts.push([h.lat,h.lng]);
    L.marker([h.lat,h.lng],{icon:icon(c)}).addTo(layer).bindPopup(`<b>${h.name}</b><br>${t}<br>ICU: ${h.beds.icu} · ${km.toFixed(1)} km<br><a href="${dirUrl(h)}" target="_blank" rel="noopener">Directions</a>`); });
  map.fitBounds(pts,{padding:[30,30],maxZoom:14});
}

/* ---------- LOCATION ---------- */
function setLoc(lat,lng,label,msg){ me={lat,lng,label}; $("locMsg").textContent=msg||("Location set: "+label); render(); }
async function searchLocation(q){
  const key=Object.keys(AREAS).find(a=>a.toLowerCase()===q.toLowerCase());
  if(key){ $("areaSel").value=key; return setLoc(...AREAS[key],key); }
  $("locMsg").textContent="Searching…";
  try{
    const r=await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q="+encodeURIComponent(q+", Hyderabad, India"));
    const j=await r.json();
    if(!j.length) throw 0;
    setLoc(+j[0].lat,+j[0].lon,q);
  }catch(e){ $("locMsg").innerHTML=`Couldn't find "${q}". Pick an area below or <a target="_blank" rel="noopener" href="https://www.google.com/maps/search/${encodeURIComponent(q)}">search it in Google Maps</a>.`; }
}

/* ---------- ADMIN ---------- */
function drawAdmin(){
  const h=HOSP[$("adminHosp").value||0];
  $("adminBeds").innerHTML = Object.keys(h.beds).map(k=>`
    <div class="arow"><strong>${BEDLABEL[k]} beds</strong>
      <div class="ctr"><button data-k="${k}" data-d="-1" aria-label="Decrease ${BEDLABEL[k]}">−</button>
      <output>${h.beds[k]}</output><button data-k="${k}" data-d="1" aria-label="Increase ${BEDLABEL[k]}">+</button></div></div>`).join("")
    + `<p class="muted">Status: <b>${status(h)[1]}</b> · Updated ${ago(h.ts)}</p>`;
}
function toast(t){ const e=$("toast"); e.textContent=t; e.classList.add("show"); clearTimeout(toast.t); toast.t=setTimeout(()=>e.classList.remove("show"),3500); }

/* ---------- EVENTS ---------- */
function init(){
  loadState();
  $("areaSel").innerHTML=Object.keys(AREAS).map(a=>`<option>${a}</option>`).join("");
  $("adminHosp").innerHTML=HOSP.map(h=>`<option value="${h.id}">${h.name}</option>`).join("");
  $("pills").innerHTML=FILTERS.map(([k,t])=>`<button class="pill" aria-pressed="false" data-f="${k}">${t}</button>`).join("");

  $("pills").onclick=e=>{ const b=e.target.closest("[data-f]"); if(!b) return;
    const on=b.getAttribute("aria-pressed")!=="true"; b.setAttribute("aria-pressed",on); on?active.add(b.dataset.f):active.delete(b.dataset.f); render(); };
  $("areaSel").onchange=e=>setLoc(...AREAS[e.target.value],e.target.value);
  $("radiusSel").onchange=$("trafficSel").onchange=render;
  $("locForm").onsubmit=e=>{ e.preventDefault(); const q=$("locInput").value.trim(); if(q) searchLocation(q); };
  $("gpsBtn").onclick=()=>{
    if(!navigator.geolocation) return toast("GPS not available on this device");
    $("locMsg").textContent="Getting GPS location…";
    navigator.geolocation.getCurrentPosition(p=>setLoc(p.coords.latitude,p.coords.longitude,"your GPS location"),
      ()=>{ $("locMsg").textContent="GPS blocked. Type your area or choose one from the list."; });
  };
  $("list").onclick=e=>{ const b=e.target.closest("[data-alert]"); if(!b) return;
    const h=HOSP[b.dataset.alert];
    try{ const a=JSON.parse(localStorage.getItem("cc_alerts")||"[]"); a.push({h:h.id,t:Date.now(),from:me.label}); localStorage.setItem("cc_alerts",JSON.stringify(a)); }catch(_){}
    toast("Pre-arrival alert sent to "+h.name+" emergency desk. Also call 108."); };

  $("pinBtn").onclick=()=>{ if($("pin").value==="1234"){ admin=true; $("adminLogin").hidden=true; $("adminBody").hidden=false; $("pin").value=""; drawAdmin(); }
    else toast("Wrong PIN"); };
  $("lockBtn").onclick=()=>{ admin=false; $("adminLogin").hidden=false; $("adminBody").hidden=true; };
  $("adminHosp").onchange=drawAdmin;
  $("adminBeds").onclick=e=>{ const b=e.target.closest("[data-k]"); if(!b) return;
    const h=HOSP[$("adminHosp").value]; h.beds[b.dataset.k]=Math.max(0,h.beds[b.dataset.k]+ +b.dataset.d);
    h.ts=Date.now(); saveState(); render(); };

  window.addEventListener("storage",e=>{ if(e.key===KEY){ loadState(); render(); } });  // live sync across tabs
  setInterval(render,60000);                                                              // refresh "x mins ago"
  if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(()=>{});
  render();
}
document.addEventListener("DOMContentLoaded",init);
