import {isQatarPin} from '../public/pin.js';
import {HOUR} from '../public/duration.js';
const subjects = ['Business Studies','English Language','Help with Coursework/Assignments'];
export const defaults = {
  grades: ['Year 9','Year 10 (IGCSE)','Year 11 (IGCSE)','Year 12 (AS)','University'].map((name,i) => ({
    name, subjects:subjects.map((name,j) => ({name, rate:j === 2 ? null : [250,275,275,325,325][i]}))
  })),
  hours: Array.from({length:7}, () => [15,20])
};
export function validateDuration(hours) {
  need(Number.isInteger(hours) && hours >= 1 && hours <= 24, 'Choose a lesson length in whole hours.');
  return hours;
}
export function startsThatFit(slots, duration) {
  const open = new Set(slots);
  return slots.filter(start => lessonSlots(start, duration).every(t => open.has(t)));
}
export function lessonSlots(start, duration) {
  return Array.from({length: duration}, (_, i) => start + i * HOUR);
}
export function need(condition, message, status=400) {
  if (!condition) throw Object.assign(new Error(message),{status});
}
export function cleanString(v,max) {
  return typeof v==='string' && v.trim().length>0 && v.trim().length<=max && !/[\x00-\x08\x0b-\x1f]/.test(v);
}
export function validConfig(c) {
  need(c && Array.isArray(c.grades) && c.grades.length>0 && c.grades.length<=30,'Add between 1 and 30 year groups.');
  const unique = list => new Set(list.map(x=>x.name.trim().toLowerCase())).size === list.length;
  for (const g of c.grades) {
    need(cleanString(g.name,80) && Array.isArray(g.subjects) && g.subjects.length && g.subjects.length<=40,'Each year group needs a name and subjects.');
    for (const s of g.subjects) need(cleanString(s.name,100) && (s.rate===null || (Number.isFinite(s.rate) && s.rate>=0 && s.rate<=10000)), 'Check subject names and rates.');
    need(unique(g.subjects),'Subject names must be unique within a year group.');
  }
  need(unique(c.grades),'Year group names must be unique.');
  need(Array.isArray(c.hours) && c.hours.length===7 && c.hours.every(d=>d===null || (Array.isArray(d) && d.length===2 && d.every(Number.isInteger) && d[0]>=0 && d[1]<=24 && d[0]<d[1])), 'Check weekly hours.');
}
export function slotsFor(day,c,now=Date.now()) {
  need(/^\d{4}-\d\d-\d\d$/.test(day),'Choose a date.');
  const mid = Date.parse(day+'T00:00:00Z');
  need(Number.isFinite(mid) && new Date(mid).toISOString().slice(0,10)===day,'Choose a valid date.');
  const today = Math.floor((now+3*HOUR)/(24*HOUR))*24*HOUR;
  need(mid>=today && mid<today+60*24*HOUR,'Choose a date in the next 60 days.');
  const hours=c.hours[new Date(mid).getUTCDay()];
  if(!hours) return [];
  return Array.from({length:hours[1]-hours[0]},(_,i)=>mid+(hours[0]+i-3)*HOUR).filter(t=>t>now);
}
export const dohaDay=t=>new Date(t+3*HOUR).toISOString().slice(0,10);
export const validPin=isQatarPin;
export function lessonData(b,c) {
  const grade=c.grades.find(g=>g.name===b.grade), subject=grade?.subjects.find(s=>s.name===b.subject);
  need(subject,'This lesson has changed. Please choose the year and subject again.');
  need(b.rate===subject.rate,'The rate has changed. Please review the lesson again.',409);
  need(['Online','In person'].includes(b.format),'Choose a lesson format.');
  need(cleanString(b.firstName,100),'Enter your first name.');
  need(cleanString(b.lastName,100),'Enter your last name.');
  const firstName=b.firstName.trim(), lastName=b.lastName.trim();
  let phone=String(b.phone||'').replace(/[\s()-]/g,'');
  if(/^\d{8}$/.test(phone)) phone='+974'+phone;
  need(/^\+[1-9]\d{7,14}$/.test(phone),'Enter a phone number with its country code.');
  need(b.newStudent===undefined || typeof b.newStudent==='boolean','Check the new student selection.');
  const newStudent=b.newStudent===true;
  if(newStudent)need(validPin(b.pin),'Place the pin in Qatar.');
  need(typeof b.notes==='string' && b.notes.length<=450 && (subject.rate!==null || b.notes.trim().length>0),'Add a short description for a quoted lesson (up to 450 characters).');
  need(b.consent===true,'Please allow WhatsApp updates for this request.');
  const address=newStudent ? (b.address??'') : '';
  need(typeof address==='string' && address.length<=240 && (!address.trim() || cleanString(address,240)),'Check the address (up to 240 characters).');
  return {newStudent,...(newStudent?{pin:b.pin.map(n=>Number(n.toFixed(5))),address:address.trim()}:{}),duration:validateDuration(b.duration===undefined ? 1 : b.duration),grade:grade.name,subject:subject.name,rate:subject.rate,format:b.format,firstName,lastName,name:firstName+' '+lastName,phone,notes:b.notes.trim(),consent:true};
}
