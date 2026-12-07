import {pinAddress,isQatarPin,devicePinControl} from './pin.js';
import {$,esc,rate,api} from './ui.js';
import {hourLabel, lessonRange, lessonTotal} from './duration.js';
import {requestText} from './whatsapp.js';
const storageKey='little-study-studio.student.v1';
const stage=$('#stage'), error='<p class="error" role="alert" id="error"></p>';
const day=t=>new Date(t+10800000).toISOString().slice(0,10);
const formats=['In person','Online'];
const state={id:crypto.randomUUID(),grade:0,subject:0,format:formats[0],slot:null,duration:1,day:day(Date.now()+86400000),name:'',newStudent:false,phone:'+974 ',pin:null,address:'',notes:'',consent:false,remember:false};
let catalog,live=false,step=0,generation=0,map,addressLookup=Promise.resolve();
try{
 const saved=JSON.parse(localStorage.getItem(storageKey));
 if(saved){
   for(const key of ['name','phone'])if(typeof saved[key]==='string')state[key]=saved[key];
   state.remember=true;
   localStorage.setItem(storageKey,JSON.stringify({name:state.name,phone:state.phone}));
 }
}catch{}
const grade=()=>catalog.grades[state.grade],subject=()=>grade().subjects[state.subject];
function updateSummary(){
 const rows=[['Year group',grade().name],['Subject',subject().name],['Format',state.format],['Hourly rate',rate(subject().rate)],['Duration',hourLabel(state.duration)],['Time',state.slot?lessonRange(state.slot,state.duration):'Choose a time']];
 $('#summary').innerHTML=rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('');
 $('#total').textContent=lessonTotal(subject().rate,state.duration);
}
function move(n,focus=true){
 ++generation;step=n;if(map){map.remove();map=null;}
 document.querySelectorAll('.steps li').forEach((item,i)=>{if(i===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');});
 updateSummary();if(n===0)lesson();if(n===1)time();if(n===2)details();
 if(focus){const h=stage.querySelector('h2');if(h){h.tabIndex=-1;h.focus();}}
}
const select=(id,list,current)=>'<select id="'+id+'">'+list.map((v,i)=>'<option value="'+i+'" '+(i===current?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
const field=(name,html)=>'<label class="field"><span>'+name+'</span>'+html+'</label>';
const formatIcon=format=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(format==='Online'?'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>':'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>')+'</svg>';
function lesson(){
 stage.innerHTML='<h2>Choose your lesson</h2><p class="sub">Pick your year group, subject and how you’d like to meet.</p><div class="pair">'+field('Year group',select('grade',catalog.grades.map(g=>g.name),state.grade))+field('Subject',select('subject',grade().subjects.map(s=>s.name),state.subject))+'</div><fieldset><legend>Lesson format</legend><div class="formats">'+formats.map(f=>'<button class="format" data-format="'+f+'" aria-pressed="'+(state.format===f)+'">'+formatIcon(f)+f+'</button>').join('')+'</div></fieldset><div class="actions"><button class="primary" id="next">Choose a time</button></div>';
 $('#grade').onchange=e=>{state.grade=+e.target.value;state.subject=0;lesson();updateSummary();$('#grade').focus();};
 $('#subject').onchange=e=>{state.subject=+e.target.value;updateSummary();};
 document.querySelectorAll('[data-format]').forEach(b=>b.onclick=()=>{state.format=b.dataset.format;document.querySelectorAll('[data-format]').forEach(x=>x.setAttribute('aria-pressed',x===b));updateSummary();});
 $('#next').onclick=()=>move(1);
}
function time(){
 const longestDay=Math.max(1,...catalog.hours.filter(Boolean).map(([start,end])=>end-start));
 const durations=Array.from({length:longestDay},(_,i)=>'<option value="'+(i+1)+'" '+(state.duration===i+1?'selected':'')+'>'+hourLabel(i+1)+'</option>').join('');
 stage.innerHTML='<h2>Pick a time</h2><p class="sub">Choose your lesson length and start time. All times are in Doha (GMT+3).</p>'+(!live?'<p class="notice">Preview times only. The tutor is still connecting live booking.</p>':'')+field('Lesson length','<select id="duration">'+durations+'</select>')+field('Lesson date','<input type="date" id="date" min="'+day(Date.now())+'" max="'+day(Date.now()+59*86400000)+'" value="'+esc(state.day)+'">')+'<div class="times" id="times" aria-live="polite"></div>'+error+'<div class="actions"><button class="secondary" id="back">Back</button><button class="primary" id="next" disabled>Continue to details</button></div>';
 $('#back').onclick=()=>move(0);$('#next').onclick=()=>move(2);
 $('#duration').onchange=e=>{state.duration=Number(e.target.value);state.slot=null;updateSummary();loadSlots();};
 $('#date').onchange=e=>{state.day=e.target.value;state.slot=null;updateSummary();loadSlots();};loadSlots();
}
async function loadSlots(){
 const current=++generation, target=$('#times');$('#next').disabled=true;target.textContent='Checking times…';$('#error').textContent='';
 try{const result=await api('/api/slots?day='+encodeURIComponent(state.day)+'&duration='+state.duration);if(current!==generation)return;
 live=result.live;if(!result.slots.includes(state.slot))state.slot=null;updateSummary();
 target.innerHTML=result.slots.map(t=>'<button class="time" data-time="'+t+'" aria-pressed="'+(state.slot===t)+'">'+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',hour:'numeric',minute:'2-digit',hour12:true}).format(t)+'</button>').join('')||'<p>No start times fit this lesson. Try another date or a shorter lesson.</p>';
 $('#next').disabled=!state.slot;target.querySelectorAll('button').forEach(b=>b.onclick=()=>{state.slot=+b.dataset.time;target.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));$('#next').disabled=false;updateSummary();});
 }catch(e){if(current===generation){target.textContent='';$('#error').textContent=e.message;}}
}
let leaflet, locationRequested=false;
function loadMap(){
 if(window.L)return Promise.resolve(window.L);
 if(!leaflet)leaflet=new Promise((resolve,reject)=>{
 const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';css.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';css.crossOrigin='anonymous';document.head.append(css);
 const js=document.createElement('script');js.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';js.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';js.crossOrigin='anonymous';js.onload=()=>resolve(window.L);js.onerror=()=>{leaflet=null;reject()};document.head.append(js);
 });return leaflet;
}
function showMap(refreshDraft){
 const target=$('#map'), coords=$('#coords'), address=$('#address'), hint=$('#addressStatus');
 const pinLabel=$('#pinLabel'), pinName=$('#pinName'), locate=$('#locate'), locationStatus=$('#locationStatus');
 let marker, revision=0, coordinatesEdited=false;
 function renderPin(){
   const name=$('#name').value.trim().split(/\s+/)[0];
   pinName.textContent=name ? name+'’s Pin' : 'Your Pin';
   pinLabel.textContent=state.pin ? pinAddress(state.pin) : 'Choose a location';
   refreshDraft();
 }
 $('#name').oninput=renderPin;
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
     address.value=result.address;state.address=result.address;refreshDraft();
     hint.textContent=result.address?'Check the suggested building details against your blue plate.':'You can add a building or landmark.';
   }catch{
     if(version===revision && target.isConnected)hint.textContent='You can add building or entrance details manually.';
   }
 }
 address.oninput=()=>{device.cancel();++revision;state.address=address.value;refreshDraft();hint.textContent='Your address will be shared with the map pin.';};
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
   +'<div class="pin-summary"><span class="pin-icon">'+formatIcon('In person')+'</span><div><strong id="pinName">Your Pin</strong><output id="pinLabel" aria-live="polite"></output></div></div>'
   +field('Building or entrance details','<input id="address" autocomplete="off" maxlength="240" placeholder="Building, street, zone or landmark" value="'+esc(state.address)+'">')
   +'<p class="hint" id="addressStatus" role="status">The pin is used to look up the nearest building.</p>'
   +'<details><summary>Enter coordinates manually</summary>'+field('Latitude, longitude','<input id="coords" placeholder="25.2854, 51.5310" value="'+esc(state.pin?.join(', ')||'')+'">')+'</details>'
   +'<p class="hint">Address data from <a href="https://services.gisqatar.org.qa/server/rest/services/Vector/QARS_WGS84_LOCATOR/GeocodeServer" target="_blank" rel="noreferrer">Qatar GIS</a> and place names from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>.</p>';
}
function details(){
 const input=(key,attr)=>'<input id="'+key+'" '+attr+' value="'+esc(state[key])+'">';
 stage.innerHTML='<h2>Your details</h2><p class="sub">Your tutor uses these details to review your request.</p>'+(!live?'<p class="notice">Preview only. You can explore this form without entering personal details.</p>':'')+'<form id="form">'+field('Full name',input('name','required maxlength="100" autocomplete="name"'))+field('WhatsApp phone number',input('phone','required type="tel" autocomplete="tel"'))+'<label class="check"><input type="checkbox" id="newStudent" aria-controls="studentLocation" '+(state.newStudent?'checked':'')+'>I’m a new student</label><div id="studentLocation"></div>'+field(subject().rate===null?'Assignment details for your quote':'Lesson notes (optional)','<textarea maxlength="450" id="notes" '+(subject().rate===null?'required':'')+'>'+esc(state.notes)+'</textarea>')+'<label class="check"><input type="checkbox" id="remember" '+(state.remember?'checked':'')+'>Remember my details on this device</label><button type="button" class="linkbtn" id="forget">Forget my details</button><label class="check"><input type="checkbox" id="consent" required '+(state.consent?'checked':'')+'>I agree to share my booking details with the tutor on WhatsApp and receive their decision by WhatsApp.</label>'+error+'<div class="actions"><button type="button" class="secondary" id="back">Back</button><button class="primary" id="send" '+(!live?'disabled':'')+'>Request lesson &amp; open WhatsApp</button></div></form>';
 let refreshDraft=()=>{};
 if(!live){
   const example=document.createElement('details');
   example.className='draft-example';
   example.innerHTML='<summary>Preview a WhatsApp request</summary><p class="hint">Example details for the selected lesson.</p><pre></pre>';
   refreshDraft=()=>{if(example.open)example.querySelector('pre').textContent=requestText('example1',state.slot,{grade:grade().name,subject:subject().name,rate:subject().rate,format:state.format,duration:state.duration,name:'Example student',phone:'+974 XXXX XXXX',newStudent:state.newStudent,pin:state.pin,address:state.address,notes:''});};
   example.ontoggle=refreshDraft;
   stage.querySelector('form').before(example);
 }
 const renderLocation=()=>{
   const panel=$('#studentLocation');
   if(map){map.remove();map=null;}
   $('#name').oninput=null;
   if(state.newStudent){
     panel.innerHTML=locationFields();
     showMap(refreshDraft);
   }else{
     panel.replaceChildren();
     state.pin=null;state.address='';locationRequested=false;
     addressLookup=Promise.resolve();
   }
   refreshDraft();
 };
 $('#newStudent').onchange=e=>{
   state.newStudent=e.target.checked;
   $('#error').textContent='';
   renderLocation();
 };
 renderLocation();
 const sync=()=>{
   for(const k of ['name','phone','notes'])state[k]=$('#'+k).value;
   state.remember=$('#remember').checked;state.consent=$('#consent').checked;
   if(state.newStudent){state.pin=readPin();state.address=$('#address').value;}
 };
 $('#back').onclick=()=>{sync();move(1);};
 $('#remember').onchange=e=>{if(!e.target.checked){try{localStorage.removeItem(storageKey)}catch{}}};
 $('#forget').onclick=()=>{try{localStorage.removeItem(storageKey)}catch{}Object.assign(state,{name:'',newStudent:false,phone:'+974 ',pin:null,address:'',remember:false,consent:false});move(2);};
 $('#form').onsubmit=async e=>{e.preventDefault();if(!live)return;sync();if(state.newStudent && !state.pin){$('#error').textContent='Choose a location in Qatar.';return;}
 $('#send').disabled=true;try{
 await addressLookup;
 if(!$('#send'))return;
 sync();
 const {pin,address,...booking}=state;
 const saved=await api('/api/request',{...booking,...(state.newStudent?{pin,address}:{}),grade:grade().name,subject:subject().name,rate:subject().rate});
 try{if(state.remember)localStorage.setItem(storageKey,JSON.stringify({name:state.name,phone:state.phone}));else localStorage.removeItem(storageKey);}catch{}
 if(map){map.remove();map=null;}
 stage.innerHTML='<h2>Request saved</h2><p>Your lesson request is pending tutor approval. Tap <strong>Send</strong> in WhatsApp to share the booking details.</p><p class="hint">Reference '+esc(state.id.slice(0,8).toUpperCase())+'</p><div class="actions"><a class="secondary" href="/">Request another lesson</a><a id="openDraft" class="primary" target="_blank" rel="noopener noreferrer">Open WhatsApp draft</a></div>';
 $('#openDraft').href=saved.whatsappUrl;
 window.location.assign(saved.whatsappUrl);
 }catch(x){if($('#send')){$('#error').textContent=x.message;$('#send').disabled=false;}}};
}
try{const r=await api('/api/catalog');catalog=r.catalog;live=r.live;move(0,false);}catch{stage.innerHTML='<p class="error">Lesson options could not be loaded. Please refresh to try again.</p>';}
