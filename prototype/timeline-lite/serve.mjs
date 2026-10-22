import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const assets=resolve(root,'../../src/ui/assets/court');
const routes=new Map([
  ['/',[resolve(root,'index.html'),'text/html; charset=utf-8']],
  ['/index.html',[resolve(root,'index.html'),'text/html; charset=utf-8']],
  ['/timeline.css',[resolve(root,'timeline.css'),'text/css; charset=utf-8']],
  ['/timeline.js',[resolve(root,'timeline.js'),'text/javascript; charset=utf-8']],
  ['/model-baseline.js',[resolve(root,'../shadow-court/overview-model.js'),'text/javascript; charset=utf-8']],
  ['/assets/title.webp',[resolve(assets,'court-title.webp'),'image/webp']],
  ['/assets/crest.webp',[resolve(assets,'crest.webp'),'image/webp']],
  ['/assets/prose.woff2',[resolve(assets,'LXGWZhenKaiGB-Regular.woff2'),'font/woff2']],
]);
createServer(async(req,res)=>{
  const item=routes.get(new URL(req.url,'http://127.0.0.1').pathname);
  if(!item){res.writeHead(404);res.end();return;}
  try{const bytes=await readFile(item[0]);res.writeHead(200,{'Content-Type':item[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);}catch{res.writeHead(404);res.end('Preview file unavailable');}
}).listen(54490,'127.0.0.1',()=>console.log('Light timeline preview: http://127.0.0.1:54490/'));
