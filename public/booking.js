import {pinAddress,isQatarPin,devicePinControl} from './pin.js';
import {$,esc,rate,api} from './ui.js';
import {hourLabel,lessonTotal} from './duration.js';

const storageKey='little-study-studio.student.v1';
const state={pin:null,address:''};
const id=crypto.randomUUID(), form=$('#form');
const day=t=>new Date(t+10800000).toISOString().slice(0,10);
const timeLabel=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',hour:'numeric',minute:'2-digit',hour12:true});
const field=(name,html)=>'<label>'+name+html+'</label>';
let catalog,live=false,loading=true,sending=false,generation=0,map,addressLookup=Promise.resolve();


let leaflet, locationRequested=false;
function loadMap(){
 if(window.L)return Promise.resolve(window.L);
 if(!leaflet)leaflet=new Promise((resolve,reject)=>{
 const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';css.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';css.crossOrigin='anonymous';document.head.append(css);
 const js=document.createElement('script');js.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';js.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';js.crossOrigin='anonymous';js.onload=()=>resolve(window.L);js.onerror=()=>{leaflet=null;reject()};document.head.append(js);
 });return leaflet;
}
function showMap(){
 const target=$('#map'), coords=$('#coords'), address=$('#address'), hint=$('#addressStatus');
 const pinLabel=$('#pinLabel'), pinName=$('#pinName'), locate=$('#locate'), locationStatus=$('#locationStatus');
 let marker, revision=0, coordinatesEdited=false;
 function renderPin(){
   const name=$('#firstName').value.trim();
   pinName.textContent=name ? name+'’s Pin' : 'Your Pin';
   pinLabel.textContent=state.pin ? pinAddress(state.pin) : 'Choose a location';

 }
 $('#firstName').oninput=renderPin;
 renderPin();
 const device=devicePinControl(navigator.geolocation,locate,locationStatus,point=>{
   selectPin(point);
   map?.setView(state.pin,16);
 });
 async function lookup(pin){
   const version=++revision;
   hint.textContent='Looking up the nearest address…';
   try{
     const result=await api('/api/address',{pin});
     if(version!==revision || !target.isConnected)return;
     address.value=result.address;state.address=result.address;
     hint.textContent=result.address?'Check the suggested building details against your blue plate.':'You can add a building or landmark.';
   }catch{
     if(version===revision && target.isConnected)hint.textContent='You can add building or entrance details manually.';
   }
 }
 address.oninput=()=>{device.cancel();++revision;state.address=address.value;hint.textContent='Your address will be shared with the map pin.';};
 const paint=pin=>{
   if(!map)return;
   if(marker){marker.setLatLng(pin);return;}
   marker=window.L.marker(pin,{draggable:true,alt:'Selected location',title:'Drag to adjust the pin',
     icon:window.L.divIcon({className:'map-pin',html:'<span></span>',iconSize:[26,34],iconAnchor:[13,32]})}).addTo(map);
   marker.on('dragend',()=>{const point=marker.getLatLng();selectPin([point.lat,point.lng]);});
 };
 const selectPin=point=>{
   device.cancel();
   coords.value=point.map(n=>n.toFixed(5)).join(', ');
   const pin=readPin();
   if(!pin){
     if(marker){marker.remove();marker=null;}
     ++revision;state.pin=null;state.address='';address.value='';renderPin();hint.textContent='Place the pin in Qatar.';return;
   }
   paint(pin);
   if(state.pin && pin.every((v,i)=>v===state.pin[i]) && state.address){renderPin();return;}
   state.pin=pin;state.address='';address.value='';renderPin();addressLookup=lookup(pin);
 };
 coords.oninput=()=>{device.cancel();if(marker){marker.remove();marker=null;}coordinatesEdited=true;++revision;state.pin=null;state.address='';address.value='';renderPin();hint.textContent='Finish entering the coordinates to look up the address.';};
 coords.onblur=()=>{if(!coordinatesEdited)return;coordinatesEdited=false;const p=readPin();if(p){selectPin(p);map?.setView(p,16);}else{hint.textContent='Enter valid coordinates in Qatar.';}};
 if(state.pin && !state.address)addressLookup=lookup(state.pin);
 if(!locationRequested){locationRequested=true;device.request();}
 loadMap().then(L=>{
   if(!target.isConnected)return;
   map=L.map(target,{scrollWheelZoom:false,minZoom:7,maxBounds:[[24.1,50.3],[26.6,52.1]]}).setView(state.pin||[25.2854,51.531],state.pin?16:11);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
   if(state.pin)paint(state.pin);
   map.on('click',({latlng})=>selectPin([latlng.lat,latlng.lng]));
 }).catch(()=>{if(target.isConnected)target.textContent='Map unavailable. Enter coordinates below to choose your location.';});
}
function readPin(){const bits=$('#coords').value.split(',').map(s=>s.trim());if(bits.length!==2||bits.some(v=>!v))return null;const p=bits.map(Number);return isQatarPin(p)?p:null;}
function locationFields(){
 return '<strong>Location in Qatar</strong><p class="hint">Allow location access to place your pin, or tap the map to choose a lesson location.</p>'
   +'<button type="button" id="locate" class="secondary">Use my current location</button><p class="hint" role="status" id="locationStatus"></p>'
   +'<div class="map" id="map" aria-label="Map of Qatar"></div>'
   +'<div class="pin-summary"><div><strong id="pinName">Your Pin</strong><output id="pinLabel" aria-live="polite"></output></div></div>'
   +field('Building or entrance details','<input id="address" autocomplete="off" maxlength="240" placeholder="Building, street, zone or landmark" value="'+esc(state.address)+'">')
   +'<p class="hint" id="addressStatus" role="status">The pin is used to look up the nearest building.</p>'
   +'<details><summary>Enter coordinates manually</summary>'+field('Latitude, longitude','<input id="coords" placeholder="25.2854, 51.5310" value="'+esc(state.pin?.join(', ')||'')+'">')+'</details>'
   +'<p class="hint">Address data from <a href="https://services.gisqatar.org.qa/server/rest/services/Vector/QARS_WGS84_LOCATOR/GeocodeServer" target="_blank" rel="noreferrer">Qatar GIS</a> and place names from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>.</p>';
}

function clearSaved(){
  try {localStorage.removeItem(storageKey);} catch {}
  $('#forget').hidden=true;
}
try {
  const saved=JSON.parse(localStorage.getItem(storageKey));
  if(saved){
    const [given='',...family]=typeof saved.name==='string'?saved.name.trim().split(/\s+/):[];
    $('#firstName').value=saved.firstName??given;
    $('#lastName').value=saved.lastName??family.join(' ');
    $('#phone').value=saved.phone||'';
    $('#remember').checked=true;
    $('#forget').hidden=false;
  }
} catch {}
$('#forget').onclick=()=>{
  clearSaved();
  $('#firstName').value=''; $('#lastName').value=''; $('#phone').value=''; $('#remember').checked=false;
  $('#firstName').dispatchEvent(new Event('input'));
};
$('#remember').onchange=e=>{if(!e.target.checked)clearSaved();};
$('#newStudent').onchange=e=>{
  if(map){map.remove();map=null;}
  $('#firstName').oninput=null;
  $('#error').textContent='';
  if(e.target.checked){
    $('#studentLocation').innerHTML=locationFields();
    showMap();
  } else {
    $('#studentLocation').replaceChildren();
    state.pin=null;state.address='';locationRequested=false;addressLookup=Promise.resolve();
  }
};

const grade=()=>catalog.grades[Number($('#grade').value)];
const subject=()=>grade().subjects[Number($('#subject').value)];
function options(select,labels){
  select.replaceChildren(...labels.map((label,i)=>new Option(label,String(i))));
}
function price(){
  const hourly=subject().rate, duration=Number($('#duration').value);
  $('#price').textContent=hourly===null?'Price by quote':rate(hourly)+' · '+lessonTotal(hourly,duration)+' total';
  $('#notes').required=hourly===null;
  $('#notes-label').textContent=hourly===null?'Assignment details for your quote':'Lesson notes (optional)';
}
function subjects(){options($('#subject'),grade().subjects.map(s=>s.name));price();}
function enableSend(){$('#send').disabled=sending || loading || !live || !$('#slot').value;}
async function loadSlots(){
  const request=++generation, slot=$('#slot');
  loading=true; slot.disabled=true; slot.replaceChildren(new Option('Checking times…','')); enableSend();
  $('#error').textContent='';
  try{
    const result=await api('/api/slots?day='+encodeURIComponent($('#date').value)+'&duration='+$('#duration').value);
    if(request!==generation)return;
    live=result.live;
    $('#availability').textContent=live?'':'Booking is currently closed. Times shown are examples.';
    slot.replaceChildren(new Option(result.slots.length?'Select a start time':'No times available for this date and length',''),
      ...result.slots.map(t=>new Option(timeLabel.format(t),String(t))));
    slot.disabled=!result.slots.length;
  }catch(e){
    if(request!==generation)return;
    slot.replaceChildren(new Option('Times unavailable','')); $('#error').textContent=e.message;
  }finally{if(request===generation){loading=false;enableSend();}}
}
$('#slot').onchange=enableSend;
$('#date').onchange=loadSlots;
$('#duration').onchange=()=>{price();loadSlots();};
$('#grade').onchange=subjects;
$('#subject').onchange=price;
form.onsubmit=async event=>{
  event.preventDefault();
  if(sending || loading || !live || !$('#slot').value)return;
  const newStudent=$('#newStudent').checked;
  if(newStudent && !readPin()){$('#error').textContent='Choose a location in Qatar.';return;}
  sending=true; enableSend(); form.inert=true;
  $('#error').textContent='';
  try{
    await addressLookup;
    const firstName=$('#firstName').value.trim(), lastName=$('#lastName').value.trim(), phone=$('#phone').value.trim();
    const request={id,firstName,lastName,phone,newStudent,...(newStudent?{pin:readPin(),address:$('#address').value}:{}),
      grade:grade().name,subject:subject().name,rate:subject().rate,format:$('#format').value,
      duration:Number($('#duration').value),slot:Number($('#slot').value),notes:$('#notes').value,consent:$('#consent').checked};
    const result=await api('/api/request',request);
    try{if($('#remember').checked)localStorage.setItem(storageKey,JSON.stringify({firstName,lastName,phone}));else clearSaved();}catch{}
    if(map){map.remove();map=null;}
    $('#stage').innerHTML='<h1>Request saved</h1><p>Your lesson is pending tutor approval. Tap Send in WhatsApp to share your request.</p><p>Reference '+esc(id.slice(0,8).toUpperCase())+'</p><div class="actions"><a href="/">Request another lesson</a><a id="openDraft" target="_blank" rel="noopener noreferrer">Open WhatsApp draft</a></div>';
    $('#openDraft').href=result.whatsappUrl;
    window.location.assign(result.whatsappUrl);
  }catch(e){if(form.isConnected){form.inert=false;sending=false;enableSend();$('#error').textContent=e.message;}}
};
try{
  const result=await api('/api/catalog');catalog=result.catalog;live=result.live;
  options($('#grade'),catalog.grades.map(g=>g.name));
  const longest=Math.max(1,...catalog.hours.filter(Boolean).map(([start,end])=>end-start));
  $('#duration').replaceChildren(...Array.from({length:longest},(_,i)=>new Option(hourLabel(i+1),String(i+1))));
  $('#date').min=day(Date.now());$('#date').max=day(Date.now()+59*86400000);$('#date').value=day(Date.now()+86400000);
  subjects();await loadSlots();
}catch{$('#error').textContent='Lesson options could not be loaded. Refresh to try again.';}
