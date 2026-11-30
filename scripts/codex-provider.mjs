import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let running = false;
const adviceSchema = { type: 'object', additionalProperties: false, required: ['summary', 'actions', 'watchlist'], properties: {
 summary: { type: 'string' }, actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'category', 'amount', 'reason'], properties: {
  type: { type: 'string', enum: ['budget'] }, category: { type: 'string' }, amount: { type: 'number' }, reason: { type: 'string' },
 } } }, watchlist: { type: 'array', items: { type: 'string' } },
} };

export async function runCodex(prompt) {
 if(running)throw Error('Codex advice is already running.');
 running=true;
 let work='';
 try {
  work=await mkdtemp(join(tmpdir(),'folio-codex-'));
  const schema=join(work,'schema.json'), output=join(work,'output.json');
  await writeFile(schema,JSON.stringify(adviceSchema),{mode:0o600});
  await new Promise((resolve,reject)=>{
   const child=spawn(process.env.FOLIO_CODEX_BIN||'codex',['exec','-C',work,'-s','read-only','--ephemeral','--skip-git-repo-check','-m',process.env.FOLIO_CODEX_MODEL||'gpt-5.6-luna','-c','model_reasoning_effort="low"','--output-schema',schema,'-o',output,'-'],{stdio:['pipe','ignore','ignore']});
   const timer=setTimeout(()=>{child.kill('SIGTERM');setTimeout(()=>child.kill('SIGKILL'),2000).unref();},120000);
   child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Codex CLI failed.'));});
   child.stdin.on('error',()=>{});
   child.stdin.end('Use no tools. Analyze only the supplied aggregate financial snapshot. '+prompt);
  });
  return await readFile(output,'utf8');
 } finally {running=false;if(work)await rm(work,{recursive:true,force:true});}
}
