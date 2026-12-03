export const $=s=>document.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const rate=n=>n===null?'By quote':n+' QAR / hr';
export const when=t=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',dateStyle:'medium',timeStyle:'short'}).format(t);
export async function api(url,body,token){
 const headers={};if(token)headers.Authorization='Bearer '+token;
 if(body)headers['Content-Type']='application/json';
 const r=await fetch(url,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
 const result=await r.json();if(!r.ok)throw new Error(result.error||'Could not complete the request.');return result;
}
