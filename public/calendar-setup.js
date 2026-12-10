import {esc} from './ui.js';

export function calendarPanel(panel, data, call, onConnected) {
  panel.innerHTML='<h2>Apple Calendar</h2><p id="calendar-state"></p>'
    +'<button type="button" class="secondary" id="open-calendar"></button>'
    +'<form id="calendar-form" hidden><p>Create an app-specific password under <strong>Sign-In and Security</strong> in your <a href="https://account.apple.com/" target="_blank" rel="noreferrer">Apple Account</a>. Use it here to connect your iCloud calendars.</p>'
    +'<label class="field"><span>Apple Account email</span><input id="apple-email" type="email" autocomplete="off" maxlength="254" required></label>'
    +'<label class="field"><span>App-specific password</span><input id="apple-password" type="password" autocomplete="off" placeholder="xxxx-xxxx-xxxx-xxxx" spellcheck="false" required></label>'
    +'<div id="calendar-choice" hidden><label class="field"><span>Calendar for lessons</span><select id="apple-collection"></select></label><p>Busy events on this calendar block lesson times. Approved lessons are added here.</p></div>'
    +'<button class="primary" id="connect-step">Find my calendars</button> <button class="secondary" type="button" id="cancel-calendar">Cancel</button></form>'
    +'<p role="status" id="calendar-feedback"></p>';
  const el=id=>panel.querySelector('#'+id);
  const form=el('calendar-form'), open=el('open-calendar'), choice=el('calendar-choice');
  const submit=el('connect-step'), feedback=el('calendar-feedback'), select=el('apple-collection');
  const email=el('apple-email'), password=el('apple-password');
  let generation=0;
  function status(){
    el('calendar-state').textContent=data.calendarConnected?'Connected to '+(data.calendarName||'iCloud Calendar')+'.':'No calendar connected.';
    open.textContent=data.calendarConnected?'Change calendar':'Connect Apple Calendar';
  }
  function reset(){
    generation++;choice.hidden=true;select.replaceChildren();submit.textContent='Find my calendars';submit.disabled=false;
    feedback.textContent='';
  }
  function close(){
    reset();form.reset();form.hidden=true;open.hidden=false;
  }
  email.oninput=reset;password.oninput=reset;
  status();
  open.onclick=()=>{open.hidden=true;form.hidden=false;feedback.textContent='';email.focus();};
  el('cancel-calendar').onclick=()=>{close();open.focus();};
  form.onsubmit=async event=>{
    event.preventDefault();
    const ticket=++generation;
    const finding=choice.hidden;
    submit.disabled=true;feedback.textContent=finding?'Looking for writable calendars…':'Checking availability and connecting…';
    try{
      const result=await call('calendar',{action:finding?'list':'connect',email:email.value,password:password.value,...(finding?{}:{url:select.value})});
      if(ticket!==generation)return;
      if(finding){
        select.innerHTML=result.calendars.map(c=>'<option value="'+esc(c.url)+'">'+esc(c.name)+'</option>').join('');
        choice.hidden=false;submit.textContent='Connect selected calendar';feedback.textContent='Choose the calendar Kayla uses for lessons.';select.focus();
      }else{
        close();data.calendarConnected=true;data.calendarName=result.name;status();onConnected();
        feedback.textContent='Calendar connected. '+(data.catalog.tutorPhone?'Your calendar is ready for bookings.':'Save your WhatsApp number under Booking settings to open bookings.');
      }
    }catch(error){if(ticket===generation)feedback.textContent=error.message;}
    finally{if(ticket===generation)submit.disabled=false;}
  };
}
