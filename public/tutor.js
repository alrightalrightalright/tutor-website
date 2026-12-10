import {calendarPanel} from './calendar-setup.js';
import {pinAddress} from './pin.js';
import {$,esc,rate,api} from './ui.js';
import {hourLabel, lessonRange, lessonTotal} from './duration.js';
import {decisionText, whatsappLink} from './whatsapp.js';
const key=location.hash.slice(1);if(key){sessionStorage.setItem('studio.tutor',key);history.replaceState(null,'','/tutor');}
const token=sessionStorage.getItem('studio.tutor');
const call=(path,body)=>api('/api/tutor/'+path,body,token);
let data,edited,selected=0;
const tell=s=>$('#notice').textContent=s;
const val=(v,attrs='')=>'<input class="input" '+attrs+' value="'+esc(v)+'">';
const button=(label,attr)=>'<button type="button" class="secondary" '+attr+'>'+label+'</button>';
async function refresh(){data=await call('data');edited=structuredClone(data.catalog);selected=Math.min(selected,edited.grades.length-1);render();}
function render(){
 $('#desk').innerHTML='<section id="calendar-panel" class="panel"></section><section class="panel"><h2>Lesson requests</h2><p class="hint">Confirming adds the lesson to Apple Calendar. Add busy events directly in the connected calendar to block time.</p>'+(!data.live?'<p class="notice" id="booking-setup-hint">'+(data.calendarConnected?'Save your WhatsApp number under Booking settings to open bookings.':'Connect your Apple Calendar above to open bookings.')+'</p>':'')+'<div id="requests"></div><div class="actions">'+button('Refresh requests','id="refresh"')+'</div></section><section class="panel"><h2>Booking settings</h2><label class="field"><span>Your WhatsApp number</span>'+val(edited.tutorPhone?'+'+edited.tutorPhone:'','type="tel" id="tutorPhone" placeholder="+974 XXXX XXXX"')+'</label><h3>Years, subjects and rates</h3><p class="hint">Leave the rate blank for a personal quote. Changes apply to new requests.</p><div id="editor"></div><h3>Weekly lesson hours</h3><p class="hint">Doha time, 24-hour clock. The end is when the last lesson finishes.</p><div id="hours"></div><div class="actions"><button class="primary" id="save">Save booking settings</button></div></section>';
 calendarPanel($('#calendar-panel'),data,call,()=>{
   const hint=$('#booking-setup-hint');
   if(hint && data.catalog.tutorPhone)hint.remove();
   else if(hint)hint.textContent='Save your WhatsApp number under Booking settings to open bookings.';
 });
 $('#requests').innerHTML=data.rows.map(r=>{const d=r.data,waiting=['pending','approving'].includes(r.status);return '<article class="record"><strong>'+esc(d.name)+' · '+esc(r.status)+'</strong><p>'+esc(lessonRange(r.slot,d.duration))+' Doha · '+esc(d.grade)+' · '+esc(d.subject)+' · '+esc(d.format)+' · '+esc(hourLabel(d.duration))+' · '+esc(rate(d.rate))+' · Total '+esc(lessonTotal(d.rate,d.duration))+'</p><p>'+esc(d.phone)+(d.newStudent?' · New student':'')+'</p>'+(d.pin?'<p>'+esc(pinAddress(d.pin))+' · '+(d.address?esc(d.address)+' · ':'')+'<a target="_blank" rel="noreferrer" href="https://maps.google.com/?q='+encodeURIComponent(d.pin.join(','))+'">Open map pin</a></p>':'')+(d.notes?'<p>'+esc(d.notes)+'</p>':'')+(waiting?'<div class="actions">'+(d.rate===null?'<label>Agreed QAR / hr '+val('','type="number" min="1" max="10000" data-quote="'+esc(r.id)+'"')+'</label>':'')+'<button class="primary" data-action="approve" data-id="'+esc(r.id)+'">'+(r.status==='approving'?'Retry approval':'Approve')+'</button>'+(r.status==='pending'?button('Decline','data-action="decline" data-id="'+esc(r.id)+'"'):'')+'</div>':'')+(['confirmed','declined'].includes(r.status)?'<a class="secondary draft-link" target="_blank" rel="noopener noreferrer" href="'+esc(whatsappLink(d.phone,decisionText(r)))+'">'+(r.status==='confirmed'?'Open confirmation in WhatsApp':'Open decline in WhatsApp')+'</a>':'')+'</article>';}).join('')||'<p>No requests yet.</p>';
 document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>run(b,async()=>{const input=document.querySelector('[data-quote="'+b.dataset.id+'"]');await call('decision',{id:b.dataset.id,action:b.dataset.action,quote:input?.value?Number(input.value):null});await refresh();tell('Decision saved. Open the WhatsApp draft and tap Send to tell the student.');}));
 $('#refresh').onclick=e=>run(e.currentTarget,refresh);
 $('#tutorPhone').oninput=e=>{edited.tutorPhone=e.target.value;};
 editor();hours();$('#save').onclick=e=>run(e.currentTarget,async()=>{await call('catalog',{catalog:edited,revision:data.revision});await refresh();tell('Booking settings saved.');});
}
async function run(btn,fn){btn.disabled=true;try{await fn();}catch(e){tell(e.message);$('#notice').scrollIntoView({block:'center'});}finally{btn.disabled=false;}}
function editor(){
 const g=edited.grades[selected];
 $('#editor').innerHTML='<label class="field"><span>Year group to edit</span><select id="choose">'+edited.grades.map((v,i)=>'<option value="'+i+'" '+(i===selected?'selected':'')+'>'+esc(v.name||'New year group')+'</option>').join('')+'</select></label><div class="actions">'+button('Add year group','id="addGrade"')+button('Remove year group','id="removeGrade" '+(edited.grades.length===1?'disabled':''))+'</div><div class="editor"><label class="field"><span>Year group name</span>'+val(g.name,'id="gname" maxlength="80"')+'</label><div id="subjects">'+g.subjects.map((s,i)=>'<div class="pair"><label class="field"><span>Subject</span>'+val(s.name,'data-subject="'+i+'" maxlength="100"')+'</label><label class="field"><span>Rate (QAR / hr)</span>'+val(s.rate??'','type="number" min="0" max="10000" step="0.01" placeholder="By quote" data-rate="'+i+'"')+'</label></div>'+button('Remove subject','data-remove="'+i+'" '+(g.subjects.length===1?'disabled':''))).join('')+'</div><div class="actions">'+button('Add subject','id="addSubject"')+'</div></div>';
 $('#choose').onchange=e=>{selected=+e.target.value;editor();};
 $('#gname').oninput=e=>{g.name=e.target.value;$('#choose').selectedOptions[0].textContent=g.name||'New year group';};
 $('#addGrade').onclick=()=>{edited.grades.push({name:'New year group',subjects:[{name:'New subject',rate:null}]});selected=edited.grades.length-1;editor();$('#gname').select();};
 $('#removeGrade').onclick=()=>{edited.grades.splice(selected,1);selected=0;editor();};
 $('#addSubject').onclick=()=>{g.subjects.push({name:'New subject',rate:null});editor();};
 document.querySelectorAll('[data-subject]').forEach(el=>el.oninput=()=>g.subjects[+el.dataset.subject].name=el.value);
 document.querySelectorAll('[data-rate]').forEach(el=>el.oninput=()=>g.subjects[+el.dataset.rate].rate=el.value===''?null:Number(el.value));
 document.querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{g.subjects.splice(+el.dataset.remove,1);editor();});
}
function hours(){
 $('#hours').innerHTML=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((day,i)=>{const h=edited.hours[i],attr=h?'':' disabled';return '<div class="dayline"><label class="check"><input type="checkbox" data-day="'+i+'" '+(h?'checked':'')+'>'+day+'</label>'+val(h?.[0]??15,'aria-label="'+day+' opening hour" type="number" min="0" max="23" data-hour="'+i+'-0"'+attr)+' to '+val(h?.[1]??20,'aria-label="'+day+' closing hour" type="number" min="1" max="24" data-hour="'+i+'-1"'+attr)+'</div>';}).join('');
 document.querySelectorAll('[data-day]').forEach(el=>el.onchange=()=>{edited.hours[+el.dataset.day]=el.checked?[15,20]:null;hours();});
 document.querySelectorAll('[data-hour]').forEach(el=>el.oninput=()=>{const [d,i]=el.dataset.hour.split('-').map(Number);edited.hours[d][i]=el.value===''?null:Number(el.value);});
}
if(!token)tell('Open the private tutor bookmark to review requests and edit lessons.');else try{await refresh();}catch(e){tell(e.message);}
