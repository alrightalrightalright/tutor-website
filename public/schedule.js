import {esc} from './ui.js';

const DAY = 86400000;
const zone = 'Asia/Qatar';
const dayKey = time => new Date(time + 3 * 3600000).toISOString().slice(0, 10);
const midnight = day => Date.parse(day + 'T00:00:00+03:00');
const dayLabel = new Intl.DateTimeFormat('en-GB', {timeZone:zone, weekday:'short', day:'numeric', month:'short'});
const timeLabel = new Intl.DateTimeFormat('en-GB', {timeZone:zone, hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const today = () => dayKey(Date.now());
let selectedDay = today();

export function showSchedule(panel, call) {
  panel.innerHTML = `<h2>My calendar</h2><p class="hint">Confirmed lessons and time off · Doha time</p>
    <div class="week-controls"><button type="button" class="secondary" data-prev>Previous week</button>
    <label class="field"><span>Week containing</span><input type="date" data-day-picker></label>
    <button type="button" class="secondary" data-next>Next week</button><button type="button" class="linkbtn" data-today>Today</button></div>
    <div data-agenda aria-live="polite"></div>
    <details class="block-editor"><summary>Block time</summary><form>
    <div class="block-fields"><label class="field">Date<input type="date" name="day" required></label>
    <label class="field">From<input type="time" name="from" value="15:00" required></label>
    <label class="field">Until<input type="time" name="until" value="16:00" required></label></div>
    <label class="field">Label (optional)<input name="label" maxlength="80" placeholder="Unavailable"></label>
    <button type="submit" class="primary">Save block</button></form></details>
    <p role="status" data-feedback></p>`;
  const one = selector => panel.querySelector(selector);
  const picker = one('[data-day-picker]'), agenda = one('[data-agenda]'), form = one('form');
  const feedback = one('[data-feedback]');
  let loadId = 0;
  function entry(item, dayStart) {
    const times = timeLabel.format(Math.max(item.start, dayStart)) + '–' +
      (item.end >= dayStart+DAY ? '24:00' : timeLabel.format(item.end));
    const info = item.kind === 'lesson' ? '<small>'+esc(item.subject)+' · '+esc(item.format)+'</small>' : '<small>Time blocked</small>';
    const remove = item.kind === 'block' ? '<button type="button" class="linkbtn" data-remove-block="'+esc(item.id)+'">Unblock</button>' : '';
    return '<div class="agenda-item"><time>'+times+'</time><div><strong>'+esc(item.label)+'</strong>'+info+'</div>'+remove+'</div>';
  }
  async function load(day) {
    const time = midnight(day);
    if (!Number.isFinite(time)) return;
    selectedDay = day;
    const week = time - new Date(time+3*3600000).getUTCDay()*DAY;
    picker.value = day;
    form.elements.day.value = day;
    form.elements.day.min = today();
    const request = ++loadId;
    agenda.textContent = 'Loading calendar…';
    try {
      const {entries} = await call('week?day='+dayKey(week));
      if (request !== loadId) return;
      agenda.innerHTML = Array.from({length:7}, (_,i)=>{
        const start = week+i*DAY;
        const items = entries.filter(item=>item.start<start+DAY && item.end>start);
        return '<section class="agenda-day"><h3>'+dayLabel.format(start)+(dayKey(start)===today()?' · Today':'')+'</h3>'+
          (items.length ? items.map(item=>entry(item,start)).join('') : '<span class="agenda-empty">No entries</span>')+'</section>';
      }).join('');
    } catch (e) { if (request === loadId) agenda.textContent = e.message; }
  }
  picker.onchange = () => load(picker.value);
  one('[data-prev]').onclick = () => load(dayKey(midnight(selectedDay)-7*DAY));
  one('[data-next]').onclick = () => load(dayKey(midnight(selectedDay)+7*DAY));
  one('[data-today]').onclick = () => load(today());
  form.onsubmit = async event => {
    event.preventDefault();
    const fields = form.elements, day = fields.day.value;
    const instant = field => Date.parse(day+'T'+field.value+':00+03:00');
    const save = one('[type=submit]');
    save.disabled = true;
    try {
      await call('block',{action:'add',start:instant(fields.from),end:instant(fields.until),label:fields.label.value});
      fields.label.value = '';
      await load(day);
      feedback.textContent = 'Time blocked.';
    } catch (e) { feedback.textContent = e.message; }
    finally { save.disabled = false; }
  };
  agenda.onclick = async event => {
    const button = event.target.closest('[data-remove-block]');
    if (!button) return;
    button.disabled = true;
    try {
      await call('block',{action:'remove',id:button.dataset.removeBlock});
      await load(selectedDay);
      feedback.textContent = 'Block removed.';
    } catch (e) { feedback.textContent = e.message; button.disabled = false; }
  };
  load(selectedDay);
}
