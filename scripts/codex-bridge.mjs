import { createServer } from 'node:http';
import { chmod, lstat, unlink } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { cliControl, runClaude, runCodex } from './codex-provider.mjs';

process.umask(0o077);
const socket=process.env.FOLIO_CODEX_SOCKET;
if(!socket||!isAbsolute(socket))throw Error('FOLIO_CODEX_SOCKET must be an absolute Unix socket path.');
try {
 const current=await lstat(socket);
 if(!current.isSocket())throw Error('FOLIO_CODEX_SOCKET already exists and is not a socket.');
 await unlink(socket);
} catch(error) {if(error.code!=='ENOENT')throw error;}

const server=createServer(async(request,response)=>{
 if(request.method==='POST'&&request.url.startsWith('/control')){
  // Settings → AI sign-in. The socket is 0600 and only the Folio app reaches it.
  let body='';request.setEncoding('utf8');request.on('data',c=>{body+=c;if(body.length>8192)request.destroy();});
  request.on('end',async()=>{try{const {action,kind,code}=JSON.parse(body||'{}');const result=JSON.stringify(await cliControl(action,kind,code));response.writeHead(200,{'content-type':'application/json'}).end(result);}
   catch(error){response.writeHead(400,{'content-type':'application/json'}).end(JSON.stringify({error:String(error?.message||'failed').slice(0,200)}));}});
  return;
 }
 if(request.method!=='POST'||request.url!=='/advice'){response.writeHead(404).end();return;}
 let body='', oversized=false;
 request.setEncoding('utf8');
 request.on('data',chunk=>{body+=chunk;if(body.length>16_000_000){oversized=true;request.destroy();}});
 request.on('end',async()=>{
  if(oversized)return;
  try {
   const parsed=JSON.parse(body);
   if(typeof parsed.prompt!=='string'||!parsed.prompt||parsed.prompt.length>1_100_000||!['advice','assistant','tax','agent','claude-agent'].includes(parsed.mode??'advice'))throw Error('Invalid prompt.');
   if(parsed.mode==='tax'&&!(Array.isArray(parsed.files)&&parsed.files.length===1))throw Error('Invalid files.');
   if(parsed.model!==undefined&&!(typeof parsed.model==='string'&&/^[\w.:/@-]{1,80}$/.test(parsed.model)))throw Error('Invalid model.');
   if(parsed.files!==undefined&&!(Array.isArray(parsed.files)&&parsed.files.length<=3&&['tax','agent','claude-agent'].includes(parsed.mode)))throw Error('Invalid files.');
   const result=parsed.mode==='claude-agent'?await runClaude(parsed.prompt,parsed.files,parsed.model):await runCodex(parsed.prompt,parsed.mode??'advice',parsed.files,parsed.model);
   response.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(result)}).end(result);
  } catch(error) {console.error('Folio Codex bridge request failed:',error.name);response.writeHead(502).end();}
 });
});
server.listen(socket,async()=>{await chmod(socket,0o600);console.log('Folio Codex bridge listening on '+socket);});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(async()=>{await unlink(socket).catch(()=>{});process.exit();}));
