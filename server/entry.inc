export default {
 async fetch(req,env){
   const path=new URL(req.url).pathname;
   if(path.startsWith('/api/')) return api(req,env);
   const file=assets[path==='/'?'/index.html':path==='/tutor'?'/tutor.html':path];
   if(!file || !['GET','HEAD'].includes(req.method)) return new Response('Not found',{status:404});
   const body=file.binary?Uint8Array.from(atob(file.body),c=>c.charCodeAt(0)):file.body;
   return new Response(req.method==='HEAD'?null:body,{headers:{'Content-Type':file.type,'Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=()'}});
 },
 async scheduled(event,env,ctx){ctx.waitUntil(retryMessages(env));}
};
