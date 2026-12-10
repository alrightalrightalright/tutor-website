import {readFile,writeFile,readdir,mkdir,copyFile} from 'node:fs/promises';
const assets={};
for(const file of await readdir('public')){
 const binary=/\.webp$/.test(file);
 const type=({'html':'text/html; charset=utf-8','css':'text/css','js':'text/javascript','webp':'image/webp','svg':'image/svg+xml'})[file.split('.').pop()];
 assets['/'+file]={type,binary,body:await readFile('public/'+file,binary?'base64':'utf8')};
}
const modules=await Promise.all(['public/duration','public/pin','server/config','server/calendar','server/icloud','server/address','public/whatsapp','server/app'].map(async name=>(await readFile(name+'.js','utf8')).replace(/^import .*?;\r?\n/gm,'').replace(/^export /gm,'')));
const end=await readFile('server/entry.inc','utf8');
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',modules.join('\n')+'\nconst assets='+JSON.stringify(assets)+';\n'+end);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
