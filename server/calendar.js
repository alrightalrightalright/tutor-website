import {pinAddress} from '../public/pin.js';
import {need} from './config.js';
import {HOUR} from '../public/duration.js';
const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
const dateValue=v=>Date.parse(v.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'));
function seconds(v) {
  const m=/^P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/.exec(v);
  return m ? (Number(m[1]||0)*604800+Number(m[2]||0)*86400+Number(m[3]||0)*3600+Number(m[4]||0)*60+Number(m[5]||0))*1000 : NaN;
}
export function readBusy(body) {
  const ics=body.replace(/\r?\n[ \t]/g,'');
  need(/^BEGIN:VFREEBUSY\r?$/m.test(ics) && /^END:VFREEBUSY\r?$/m.test(ics),'Calendar availability could not be verified.',503);
  const busy=[];
  for(const line of ics.split(/\r?\n/).filter(l=>/^FREEBUSY[:;]/i.test(l))) {
    const sep=line.indexOf(':'), params=line.slice(0,sep).toUpperCase();
    if(/;FBTYPE=FREE(?:;|$)/.test(params)) continue;
    for(const pair of line.slice(sep+1).split(',')) {
      const [start,end]=pair.split('/'), a=dateValue(start), b=end?.startsWith('P') ? a+seconds(end) : dateValue(end||'');
      need(Number.isFinite(a) && b>a,'Calendar returned an unreadable busy period.',503);
      busy.push([a,b]);
    }
  }
  return busy;
}
function root(env,value) {
  const u=new URL(value);
  need(u.protocol==='https:' && /^(?:[a-z0-9-]+\.)*icloud\.com$/i.test(u.hostname) && !u.username && !u.password && !u.search && !u.hash,'Check the iCloud calendar collection URL.',503);
  return u.href.replace(/\/?$/,'/');
}
const dav=(env,url,method,headers,body)=>fetch(url,{method,headers:{Authorization:'Basic '+btoa(env.ICLOUD_USER+':'+env.ICLOUD_APP_PASSWORD),...headers},body,redirect:'manual',signal:AbortSignal.timeout(12000)});
async function busyAt(env,collection,slots) {
  const start=stamp(slots[0]),end=stamp(slots.at(-1)+HOUR);
  const r=await dav(env,collection,'REPORT',{'Depth':'1','Content-Type':'application/xml'},'<C:free-busy-query xmlns:C="urn:ietf:params:xml:ns:caldav"><C:time-range start="'+start+'" end="'+end+'"/></C:free-busy-query>');
  if(r.status===200) return readBusy(await r.text());
  need([400,403,405,501].includes(r.status),'The tutor’s calendar is temporarily unavailable.',503);
  // Some iCloud collections only expose calendar-query. Ask the server to match
  // overlapping instances, including recurring and all-day events. Treat every match as busy.
  const busy=[];
  for(const t of slots) {
    const xml='<C:calendar-query xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:D="DAV:"><D:prop><D:getetag/></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"><C:time-range start="'+stamp(t)+'" end="'+stamp(t+HOUR)+'"/></C:comp-filter></C:comp-filter></C:filter></C:calendar-query>';
    const check=await dav(env,collection,'REPORT',{'Depth':'1','Content-Type':'application/xml'},xml);
    const body=await check.text();
    need(check.status===207 && /<(?:[\w-]+:)?multistatus[\s/>]/i.test(body) && !/<(?:[\w-]+:)?(?:error|status)[^>]*>[^<]*HTTP\/\S+ [45]/i.test(body),'Calendar availability could not be verified.',503);
    if(/<(?:[\w-]+:)?response[\s>]/i.test(body)) busy.push([t,t+HOUR]);
  }
  return busy;
}
export async function available(env,slots) {
  if(!slots.length) return [];
  const calendars=[...new Set([env.ICLOUD_CALENDAR_URL,...(env.ICLOUD_BUSY_URLS||'').split(',').map(s=>s.trim()).filter(Boolean)].map(url=>root(env,url)))];
  const busy=(await Promise.all(calendars.map(c=>busyAt(env,c,slots)))).flat();
  return slots.filter(t=>!busy.some(([a,b])=>a<t+HOUR && b>t));
}
const eventUrl=(env,id)=>root(env,env.ICLOUD_CALENDAR_URL)+id+'.ics';
export async function exists(env,id) {
  const r=await dav(env,eventUrl(env,id),'GET',{});
  if(r.status===404) return false;
  need(r.ok && (await r.text()).replace(/\r?\n[ \t]/g,'').split(/\r?\n/).includes('UID:'+id+'@little-study-studio'),'Could not verify the calendar event.',503);
  return true;
}
const escapeICS=s=>s.replace(/\\/g,'\\\\').replace(/\r?\n|\r/g,'\\n').replace(/([,;])/g,'\\$1');
function fold(line) {
  let out='',count=0;
  for(const ch of line){const n=new TextEncoder().encode(ch).length;if(count+n>73){out+='\r\n ';count=1}out+=ch;count+=n}
  return out;
}
export async function insertEvent(env,row,data) {
  const place=data.format==='In person' && data.pin
    ? [pinAddress(data.pin),data.address,'https://maps.google.com/?q='+data.pin.join(',')].filter(Boolean).join(' · ')
    : data.format;
  const body=['BEGIN:VCALENDAR','VERSION:2.0',"PRODID:-//Kayla's Tutoring//Lesson Calendar//EN",'BEGIN:VEVENT','UID:'+row.id+'@little-study-studio','DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(row.slot),'DTEND:'+stamp(row.slot+(data.duration??1)*HOUR),'SUMMARY:'+escapeICS(data.subject+' – '+data.name),'LOCATION:'+escapeICS(place),'DESCRIPTION:'+escapeICS(data.grade+' · '+data.phone),'TRANSP:OPAQUE','END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
  const r=await dav(env,eventUrl(env,row.id),'PUT',{'Content-Type':'text/calendar; charset=utf-8','If-None-Match':'*'},body);
  need([200,201,204].includes(r.status) || (r.status===412 && await exists(env,row.id)),'Calendar write is awaiting verification. Retry approval from the dashboard.',503);
}
