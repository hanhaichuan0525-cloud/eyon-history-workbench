import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const root=import.meta.dirname;
const port=Number(process.env.EYON_SOURCE_PREVIEW_PORT || 54491);
const routes=new Map([
  ['/',[path.join(root,'index.html'),'text/html; charset=utf-8']],
  ['/adapter.js',[path.join(root,'adapter.js'),'text/javascript; charset=utf-8']],
  ['/alchemy-preview.js',[path.join(root,'alchemy-preview.js'),'text/javascript; charset=utf-8']],
  ['/model-baseline.js',[path.resolve(root,'../shadow-court/overview-model.js'),'text/javascript; charset=utf-8']],
  ['/build/workbench.js',[path.join(root,'build/workbench.js'),'text/javascript; charset=utf-8']],
  ['/build/alchemy-preview-tools.js',[path.join(root,'build/alchemy-preview-tools.js'),'text/javascript; charset=utf-8']],
]);
for(const name of await readdir(path.join(root,'build/assets'))) if (/^[\w.-]+\.(webp|woff2)$/.test(name)) routes.set('/build/assets/'+name,[path.join(root,'build/assets',name),name.endsWith('.woff2')?'font/woff2':'image/webp']);
createServer(async(req,res)=>{ const item=routes.get(new URL(req.url,'http://127.0.0.1').pathname); if(!item){res.writeHead(404);res.end();return;}
  try{const bytes=await readFile(item[0]);res.writeHead(200,{'Content-Type':item[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);}catch{res.writeHead(404);res.end('Source preview unavailable');}
}).listen(port,'127.0.0.1',()=>console.log(`Actual source preview: http://127.0.0.1:${port}/?state=active`));
