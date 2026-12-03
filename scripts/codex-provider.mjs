import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractionSchema } from '../server/tax.js';
import { agentSchema } from '../server/agent.js';

const run = (bin, args, ms) => new Promise((resolve, reject) => {
 const child = spawn(bin, args, { stdio: 'ignore' });
 const timer = setTimeout(() => child.kill('SIGKILL'), ms);
 child.once('error', reject); child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error(bin + ' failed.')); });
});
const EXT = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' };
// Tax documents become PNG page images for `codex exec -i`: PDF pages via pdftoppm (first 8), HEIC via ImageMagick.
async function documentImages(work, files) {
 const { readdir } = await import('node:fs/promises');
 const f = files?.[0]; const ext = EXT[f?.mime];
 if (!ext || typeof f.base64 !== 'string') throw Error('Unsupported document.');
 const source = join(work, 'document.' + ext);
 await writeFile(source, Buffer.from(f.base64, 'base64'), { mode: 0o600 });
 if (ext === 'pdf') { await run('pdftoppm', ['-r', '110', '-png', '-l', '8', source, join(work, 'page')], 60000); return (await readdir(work)).filter(n => /^page-\d+\.png$/.test(n)).sort().map(n => join(work, n)); }
 if (ext === 'heic') { await run('convert', [source, join(work, 'page-1.png')], 60000); return [join(work, 'page-1.png')]; }
 return [source];
}

let running = false;
const adviceSchema = { type: 'object', additionalProperties: false, required: ['summary', 'actions', 'watchlist'], properties: {
 summary: { type: 'string' }, actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'category', 'amount', 'reason'], properties: {
  type: { type: 'string', enum: ['budget'] }, category: { type: 'string' }, amount: { type: 'number' }, reason: { type: 'string' },
 } } }, watchlist: { type: 'array', items: { type: 'string' } },
} };
const assistantSchema = { type: 'object', additionalProperties: false, required: ['summary', 'workspaceJson'], properties: {
 summary: { type: 'string' }, workspaceJson: { type: 'string' },
} };

export async function runCodex(prompt, mode = 'advice', files) {
 if(running)throw Error('Codex advice is already running.');
 running=true;
 let work='';
 try {
  work=await mkdtemp(join(tmpdir(),'folio-codex-'));
  const schema=join(work,'schema.json'), output=join(work,'output.json');
  await writeFile(schema,JSON.stringify(mode==='tax'?extractionSchema:mode==='agent'?agentSchema:mode==='assistant'?assistantSchema:adviceSchema),{mode:0o600});
  const images=mode==='tax'?await documentImages(work,files):[];
  if(mode==='tax'&&!images.length)throw Error('No pages.');
  await new Promise((resolve,reject)=>{
   const child=spawn(process.env.FOLIO_CODEX_BIN||'codex',['exec','-C',work,'-s','read-only','--ephemeral','--skip-git-repo-check','-m',process.env.FOLIO_CODEX_MODEL||'gpt-5.6-luna','-c','model_reasoning_effort="low"','--output-schema',schema,'-o',output,...images.map(image=>'--image='+image),'-'],{stdio:['pipe','ignore','ignore']});
   const timer=setTimeout(()=>{child.kill('SIGTERM');setTimeout(()=>child.kill('SIGKILL'),2000).unref();},mode==='tax'?240000:120000);
   child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Codex CLI failed.'));});
   child.stdin.on('error',()=>{});
   child.stdin.end('Use no tools. '+(mode==='tax'?'Read only the attached document images as data. ':mode==='agent'?'Answer as the Folio agent using only the supplied workspace data. ':mode==='assistant'?'Edit only the supplied Folio workspace and return the complete result. ':'Analyze only the supplied aggregate financial snapshot. ')+prompt);
  });
  return await readFile(output,'utf8');
 } finally {running=false;if(work)await rm(work,{recursive:true,force:true});}
}

/**
 * Claude fallback through the Claude Code CLI signed in on this host (the owner's plan; no API key), the same way
 * TableTap runs its Claude jobs: cheapest model, no tools, no session kept, answer forced to the agent schema.
 */
export async function runClaude(prompt) {
 const bin=process.env.FOLIO_CLAUDE_BIN||join(process.env.HOME||'','.npm-global/bin/claude');
 return await new Promise((resolve,reject)=>{
  const child=spawn(bin,['-p','--model',process.env.FOLIO_CLAUDE_MODEL||'claude-haiku-5-5','--tools','','--no-session-persistence','--output-format','json','--json-schema',JSON.stringify(agentSchema)],{stdio:['pipe','pipe','ignore'],env:{...process.env,ECC_HOOKS_ENABLED:'false'}});
  let out='';child.stdout.setEncoding('utf8');child.stdout.on('data',d=>{out+=d;if(out.length>1_000_000)child.kill('SIGKILL');});
  const timer=setTimeout(()=>child.kill('SIGKILL'),120000);
  child.once('error',reject);
  child.once('exit',code=>{clearTimeout(timer);
   try{const r=JSON.parse(out);if(code!==0||r.is_error)throw Error('Claude CLI failed.');resolve(JSON.stringify(r.structured_output??JSON.parse(r.result)));}catch(e){reject(e);}});
  child.stdin.on('error',()=>{});
  child.stdin.end('Use no tools. Answer as the Folio agent using only the supplied workspace data. '+prompt);
 });
}
