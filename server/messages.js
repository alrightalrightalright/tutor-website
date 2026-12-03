import {hourLabel,lessonRange,lessonTotal} from '../public/duration.js';
const normal=s=>String(s).replace(/\s+/g,' ').trim()||'None';
export async function deliver(env,row,kind) {
  const now=Date.now(),db=env.DB;
  const held=await db.prepare("UPDATE messages SET state='sending',lease=? WHERE booking=? AND kind=? AND (state='waiting' OR (state='sending' AND lease<?))").bind(now+120000,row.id,kind,now).run();
  if(!held.meta.changes) return;
  try {
    const d=JSON.parse(row.data), request=kind==='request';
    const rate=d.rate===null?'Quote requested':d.rate+' QAR per hour, '+lessonTotal(d.rate,d.duration)+' total';
    const time=lessonRange(row.slot,d.duration)+' Doha time ('+hourLabel(d.duration)+')';
    const values=request?[d.name,d.school,d.phone,d.grade,d.subject,d.format,time,rate,'https://maps.google.com/?q='+d.pin.join(','),d.notes||'None']:[d.name,kind==='confirmed'?'confirmed':'declined',d.subject,time,d.format,rate];
    const response=await fetch('https://graph.facebook.com/'+env.WA_GRAPH_VERSION+'/'+encodeURIComponent(env.WA_PHONE_ID)+'/messages',{method:'POST',headers:{Authorization:'Bearer '+env.WA_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:(request?env.TUTOR_WHATSAPP:d.phone).replace(/\D/g,''),type:'template',template:{name:request?env.WA_REQUEST_TEMPLATE:env.WA_DECISION_TEMPLATE,language:{code:env.WA_LANGUAGE||'en'},components:[{type:'body',parameters:values.map(v=>({type:'text',text:normal(v)}))}]}}),signal:AbortSignal.timeout(12000)});
    if(!response.ok || !(await response.json()).messages?.[0]?.id) throw new Error('Messaging service unavailable.');
    await db.prepare("UPDATE messages SET state='accepted',lease=0 WHERE booking=? AND kind=?").bind(row.id,kind).run();
  } catch {
    await db.prepare("UPDATE messages SET state='waiting',lease=0 WHERE booking=? AND kind=?").bind(row.id,kind).run();
  }
}
