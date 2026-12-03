/*
 * SPT Coretax page (#tax): documents, review, guided walkthrough and All Values over one shared draft.
 * Loaded by auth.js after app.js; app.js renders <div id="tax-root"> and calls window.FolioTax.mount().
 * Rules, registry and arithmetic live in tax-registry.js (window.Folio.tax). Server API: /api/tax/* (server/tax.js).
 */
(()=>{
const T=window.Folio.tax, api=window.Folio.api;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaultYear=()=>{const d=new Date();return d.getMonth()>=9?d.getFullYear():d.getFullYear()-1;};
const STATE_LABEL={missing:'Missing',extracted:'Extracted, check it',estimated:'Estimated',needs_review:'Needs review',confirmed:'Confirmed',not_applicable:'Not applicable'};
const STATE_MARK={missing:'○',extracted:'◐',estimated:'≈',needs_review:'!',confirmed:'✓',not_applicable:'–'};
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');

let root=null, meta=null, year=defaultYear(), draft=null, revision=0, documents=[], revisions=[], mode='data', search='', open=new Set(['employment','withholding','cash']);
let saveState='idle', saveTimer=null, saving=null, loadError='', revealed=new Set(), consent=false, busy='', notice='';

// ---------- data ----------
async function load(){
 loadError='';busy='Loading';render();
 try{
  meta??=await api('tax');
  if(!meta.configured){busy='';render();return;}
  const r=await api('tax/'+year);
  draft=r.draft;revision=r.revision;documents=r.documents;revisions=r.revisions;saveState=r.draft?'saved':'idle';
 }catch(e){loadError=e.message;}
 busy='';render();
}
function ensureDraft(){if(!draft){draft=T.newDraft(year);}return draft;}
function change(mutate){
 ensureDraft();mutate(draft);
 saveState='dirty';clearTimeout(saveTimer);saveTimer=setTimeout(save,700);render();
}
async function save(){
 if(saving){saveTimer=setTimeout(save,400);return;}
 clearTimeout(saveTimer);
 const snapshot=structuredClone(draft);
 saveState='saving';status();
 saving=api('tax/'+year,{draft:snapshot,revision},'PUT').then(r=>{
  revision=r.revision;saveState=JSON.stringify(snapshot)===JSON.stringify(draft)?'saved':'dirty';
  if(saveState==='dirty')saveTimer=setTimeout(save,300);
 }).catch(e=>{saveState=e.status===409?'conflict':'error';notice=e.message;}).finally(()=>{saving=null;status();});
}
window.addEventListener('beforeunload',e=>{if(['dirty','saving','error'].includes(saveState)){e.preventDefault();}});

// field helpers
const fieldAt=ref=>{
 const p=ref.split('.');
 if(p[0]==='facts')return draft?.facts[p[1]];
 if(p[0]==='records')return draft?.records[p[1]]?.find(r=>r.id===p[2])?.fields[p[3]];
 return null;
};
function setField(ref,patch){
 change(d=>{
  const p=ref.split('.');
  let holder;
  if(p[0]==='facts')holder=d.facts,p.splice(0,1);
  else{const row=d.records[p[1]].find(r=>r.id===p[2]);holder=row.fields;p.splice(0,3);}
  const prev=holder[p[0]]??T.emptyField();
  holder[p[0]]={...prev,...patch,...(prev.state==='extracted'&&patch.value!==undefined&&prev.original===undefined?{original:prev.value}:{})};
 });
}
function typeOf(ref){
 const p=ref.split('.');
 if(p[0]==='facts'){const q=T.QUESTIONS.find(x=>x.key===p[1]);return q?.type??(p[1]==='coretaxResult'?'money':'text');}
 return T.RECORDS[p[1]]?.fields.find(f=>f[0]===p[3])?.[2]??'text';
}
function parseInput(type,text){
 const t=String(text).trim();
 if(!t)return {value:null};
 if(type==='money'){const v=T.parseRupiah(t);return v===null?{error:'Enter an amount like 1.557.344'}:{value:v};}
 if(type==='date'){const m=/^(\d{2})-(\d{2})-(\d{4})$/.exec(t)||/^(\d{4})-(\d{2})-(\d{2})$/.exec(t);if(!m)return {error:'Use dd-mm-yyyy'};const iso=m[1].length===4?`${m[1]}-${m[2]}-${m[3]}`:`${m[3]}-${m[2]}-${m[1]}`;return Number.isFinite(Date.parse(iso))?{value:iso}:{error:'Not a real date'};}
 if(type==='year')return /^\d{4}$/.test(t)?{value:t}:{error:'Use four digits'};
 return {value:t.slice(0,300)};
}
const display=(f,type)=>{
 if(!f||f.value===null||f.value==='')return '';
 if(type==='money')return new Intl.NumberFormat('id-ID').format(T.senToRupiah(f.value));
 if(type==='date'){const [y,m,d]=f.value.split('-');return `${d}-${m}-${y}`;}
 return String(f.value);
};
const masked=v=>{const s=String(v);return s.length<=4?'••••':'•••• '+s.slice(-4);};

// ---------- actions ----------
async function copy(btn){
 const f=fieldAt(btn.dataset.ref)??JSON.parse(btn.dataset.fixed??'null'), text=T.copyText(f,btn.dataset.type);
 if(text===null){announce('Not ready to copy: confirm the value first.');return;}
 try{await navigator.clipboard.writeText(text);btn.dataset.copied='1';btn.querySelector('span').textContent='Copied';announce('Copied '+btn.dataset.label);setTimeout(()=>{if(btn.isConnected){delete btn.dataset.copied;btn.querySelector('span').textContent='Copy';}},1600);}
 catch{announce('Copy failed. Select the value and copy it by hand.');}
}
function announce(text){const live=root?.querySelector('#tax-live');if(live){live.textContent='';setTimeout(()=>live.textContent=text,30);}}
async function upload(input){
 const kind=root.querySelector('#tax-kind').value;
 for(const file of input.files){
  if(file.size>10*1024*1024){notice=file.name+' is larger than 10 MB.';continue;}
  busy='Uploading '+file.name;render();
  try{
   const res=await fetch('/api/tax/'+year+'/documents?kind='+encodeURIComponent(kind)+'&name='+encodeURIComponent(file.name),{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});
   const body=await res.json();
   if(!res.ok)throw Error(body.error||'Upload failed.');
   if(body.duplicate)notice=file.name+' is already uploaded for '+year+'. It was not added twice.';
   else documents.push(body.document);
  }catch(e){notice=e.message;}
 }
 busy='';input.value='';render();
}
async function extract(id,again=false){
 if(!consent){
  const ok=confirm('Reading a document sends its pages to '+(meta.processor||'the configured AI provider')+' through this server. The answer only fills suggestions you review. Continue?');
  if(!ok)return;consent=true;
 }
 busy='Reading the document';render();
 try{
  const r=await api('tax/documents/'+id+'/extract',{again});
  applyExtraction(r,id);
 }catch(e){notice=e.message;}
 busy='';render();
}
function applyExtraction({extraction,document:doc},documentId){
 const added=[],skipped=[];
 change(d=>{
  for(const rec of extraction.records){
   const spec=T.RECORDS[rec.kind];
   const fields=Object.fromEntries(Object.entries(rec.fields).map(([k,v])=>[k,{value:v.value,state:v.state,origin:'document',sources:[{documentId,...(v.source.page?{page:v.source.page}:{}),...(v.source.excerpt?{excerpt:v.source.excerpt}:{})}]}]));
   const key=spec.dedupe&&fields[spec.dedupe]?.value;
   const norm=v=>String(v).replace(/[\s.\-/]/g,'').toUpperCase();
   if(key&&d.records[rec.kind].some(r=>r.fields[spec.dedupe]?.value&&norm(r.fields[spec.dedupe].value)===norm(key))){skipped.push(spec.title);continue;}
   d.records[rec.kind].push({id:uid(),fields,...(spec.needsClassification?{classification:'pending'}:{})});added.push(spec.title);open.add(rec.kind);
  }
  for(const [k,v] of Object.entries(extraction.filing??{}))if(!d.filing[k])d.filing[k]=v.value;
 });
 notice=[added.length?'Added for review: '+added.join(', ')+'.':'No values were added.',skipped.length?' Already present, not added again: '+skipped.join(', ')+'.':'',...(extraction.notes??[]).map(n=>' Note: '+n)].join('');
}
async function removeDocument(id){
 if(!confirm('Delete this document from Folio? Values you already confirmed stay in the draft.'))return;
 try{await api('tax/documents/'+id,{},'DELETE');documents=documents.filter(x=>x.id!==id);}catch(e){notice=e.message;}
 render();
}
async function carry(from){
 try{const r=await api('tax/'+year+'/carry',{from});draft=r.draft;revision=0;notice='Stable account and asset details copied from '+from+'. Confirm each one is still yours on 31 December '+year+'; balances, income and withholding start empty.';await save();}
 catch(e){notice=e.message;}
 render();
}
async function restore(rev){
 if(!confirm('Replace the current draft with revision '+rev+'? The current state stays in the history.'))return;
 try{const r=await api('tax/'+year+'/revisions/'+rev);draft=r.draft;saveState='dirty';await save();notice='Revision '+rev+' restored as a new revision.';}
 catch(e){notice=e.message;}
 render();
}
async function deleteYear(){
 const typed=prompt('This deletes the '+year+' draft, its history and every uploaded document. Type '+year+' to confirm.');
 if(typed!==String(year))return;
 try{await api('tax/'+year,{confirm:year},'DELETE');draft=null;revision=0;documents=[];revisions=[];notice='Tax year '+year+' deleted.';}catch(e){notice=e.message;}
 render();
}
function exportDraft(){
 const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),taxYear:year,draft,documents:documents.map(({id,name,kind,mime,size,createdAt})=>({id,name,kind,mime,size,createdAt}))},null,1)],{type:'application/json'});
 const a=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:'folio-spt-'+year+'.json'});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

// ---------- render ----------
const chip=f=>{const s=f?.state??'missing';return `<span class="tax-state tax-state-${s}"><b aria-hidden="true">${STATE_MARK[s]}</b>${STATE_LABEL[s]}</span>`;};
function copyButton(ref,type,label,f,fixed){
 const ok=T.copyText(f,type)!==null;
 return `<button type="button" class="btn tax-copy" data-act="copy" data-ref="${esc(ref)}" data-type="${type}" data-label="${esc(label)}"${fixed?` data-fixed="${esc(JSON.stringify(f))}"`:''} ${ok?'':'disabled aria-disabled="true"'} aria-label="${ok?'Copy '+esc(label):esc(label)+' is not ready to copy'}"><span>${ok?'Copy':'Pending'}</span></button>`;
}
function valueText(f,type,ref,sensitive){
 const v=display(f,type);
 if(!v)return '<span class="tax-missing">No value</span>';
 const hidden=sensitive&&!revealed.has(ref);
 return `<span class="tax-value${type==='money'?' tax-num':''}">${esc(hidden?masked(v):v)}</span>`+(sensitive?` <button type="button" class="text-button" data-act="reveal" data-ref="${esc(ref)}" aria-pressed="${!hidden}">${hidden?'Show':'Hide'}</button>`:'');
}
function sourceText(f){
 const s=f?.sources?.[0];if(!s)return f?.origin==='carry_forward'?'<small>From last year, confirm it</small>':'';
 const doc=documents.find(d=>d.id===s.documentId);
 return `<small class="tax-source">From ${esc(doc?.name??'a deleted document')}${s.page?', page '+s.page:''}${s.excerpt?': “'+esc(s.excerpt)+'”':''}${doc?` <a class="text-button" href="/api/tax/documents/${esc(doc.id)}" target="_blank" rel="noopener">Open source</a>`:''}</small>`;
}
function editor(ref,label,type,f,opt={}){
 const id='f-'+ref.replace(/[^a-z0-9]/gi,'-');
 const input=opt.options?`<select id="${id}" data-edit="${esc(ref)}"><option value="">Choose…</option>${opt.options.map(o=>`<option${f?.value===o?' selected':''}>${esc(o)}</option>`).join('')}</select>`
  :`<input id="${id}" data-edit="${esc(ref)}" ${type==='money'?'inputmode="decimal"':type==='year'?'inputmode="numeric" maxlength="4"':''} value="${esc(opt.sensitive&&!revealed.has(ref)&&f?.value?'':display(f,type))}" placeholder="${opt.sensitive&&f?.value&&!revealed.has(ref)?esc(masked(display(f,type)))+' (hidden)':type==='date'?'dd-mm-yyyy':type==='money'?'0':''}" autocomplete="off">`;
 const canConfirm=f&&f.value!==null&&f.value!==''&&f.state!=='confirmed';
 return `<div class="tax-field"><label for="${id}">${esc(label)}${opt.optional?' <small>(optional)</small>':''}</label>${opt.hint?`<small>${esc(opt.hint)}</small>`:''}<div class="tax-field-row">${input}${chip(f)}${canConfirm?`<button type="button" class="btn" data-act="confirm" data-ref="${esc(ref)}">Confirm</button>`:''}${opt.optional||!f||f.state==='not_applicable'?'':''}</div>${f?.original!==undefined&&f.original!==null?`<small>Originally read as ${esc(display({value:f.original},type))}</small>`:''}${sourceText(f)}<p class="tax-error" data-error-for="${esc(ref)}" role="alert" hidden></p></div>`;
}
function headerHtml(){
 const years=[...new Set([defaultYear(),defaultYear()-1,year,...(meta?.drafts??[]).map(d=>d.taxYear)])].sort((a,b)=>b-a);
 return `<header class="page-heading"><div><h1>SPT Coretax</h1><p>Prepare your SPT Tahunan from your documents, then copy each value into Coretax.</p></div>
 <div class="cluster"><label class="tax-year"><span>Tax year</span><select data-act="year">${years.map(y=>`<option value="${y}"${y===year?' selected':''}>${y}</option>`).join('')}</select></label></div></header>
 <p class="tax-years"><b>Tahun Pajak ${year}</b> (income earned January to December ${year}), reported in ${year+1}.</p>`;
}
function status(){
 const el=root?.querySelector('#tax-save');if(!el)return;
 const text={idle:'Not saved yet',dirty:'Unsaved changes',saving:'Saving…',saved:'All changes saved',error:'Not saved. ',conflict:'Changed in another window. '}[saveState];
 el.innerHTML=esc(text)+(saveState==='error'?'<button type="button" class="text-button" data-act="retry">Try again</button>':saveState==='conflict'?'<button type="button" class="text-button" data-act="reload">Reload</button>':'');
 el.dataset.state=saveState;
}
function gateBanner(){
 const v=T.REGISTRY.verified;
 if(v&&v.taxYear===year)return '';
 return `<div class="tax-gate" role="note"><b>Check before you file.</b> Field names and steps follow the Coretax screens observed for tax year ${T.REGISTRY.observedTaxYear}. They have not been checked against the ${year} form yet, so compare each label with what Coretax shows. Folio's estimate is not a DJP determination.</div>`;
}
function documentsHtml(){
 const extraction=meta.extraction;
 return `<section class="panel tax-panel" aria-labelledby="tax-docs-h"><div class="panel-title"><div><h2 id="tax-docs-h">Documents</h2><p>BPA1, bank and broker tax reports, loan statements, last year's SPT. Files are encrypted on this server and only you can open them.</p></div></div>
 <div class="tax-upload"><label>Document type<select id="tax-kind">${Object.entries(meta.kinds).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
 <label class="btn primary tax-file">Upload files<input type="file" data-act="upload" accept="application/pdf,image/png,image/jpeg,image/webp,image/heic,.heic" multiple></label></div>
 <small>PDF, PNG, JPG, WEBP or HEIC, up to 10 MB each. ${extraction?'You can ask '+esc(meta.processor)+' to read a document; you review every value before it can be copied.':'Automatic reading is not set up on this server, so enter values by hand below.'}</small>
 ${documents.length?`<ul class="tax-docs">${documents.map(d=>`<li><div><b>${esc(d.name)}</b><small>${esc(meta.kinds[d.kind]??d.kind)} · ${(d.size/1024).toFixed(0)} KB${d.extracted?' · read':''}</small></div><div class="tax-doc-actions">
  <a class="btn" href="/api/tax/documents/${esc(d.id)}" target="_blank" rel="noopener">Open</a>
  ${extraction?`<button type="button" class="btn" data-act="extract" data-id="${esc(d.id)}">${d.extracted?'Use reading again':'Read with Codex'}</button>`:''}
  <button type="button" class="btn" data-act="remove-doc" data-id="${esc(d.id)}" aria-label="Delete ${esc(d.name)}">Delete</button></div></li>`).join('')}</ul>`:'<p class="empty">No documents for this year yet.</p>'}</section>`;
}
function factsHtml(){
 const d=draft??T.newDraft(year);
 const ptkpField=d.facts.ptkp, sources=d.facts.sources;
 const chosen=new Set(String(sources?.value??'').split(', ').filter(Boolean));
 return `<section class="panel tax-panel" aria-labelledby="tax-facts-h"><div class="panel-title"><div><h2 id="tax-facts-h">Your situation</h2><p>Answers drive which Coretax steps you get. Suggestions come from your data; confirm each one.</p></div></div>
 <div class="tax-grid">${editor('facts.ptkp','Penghasilan Tidak Kena Pajak (status PTKP)','text',ptkpField,{options:T.PTKP_STATUSES,hint:'Marital and dependent status at the start of the tax year'})}
 <fieldset class="tax-field"><legend>Sumber Penghasilan</legend><div class="tax-checks">${T.SOURCES.map(s=>`<label><input type="checkbox" data-act="source" value="${esc(s)}"${chosen.has(s)?' checked':''}> ${esc(s)}</label>`).join('')}</div>${chip(sources)}</fieldset>
 ${T.QUESTIONS.map(q=>{const f=d.facts[q.key], s=q.suggest(d);return editor('facts.'+q.key,q.code+' '+q.label,q.type,f,{options:q.options,hint:s&&f?.value!==s?'Suggested from your data: '+s:''});}).join('')}</div></section>`;
}
function recordsHtml(){
 const d=draft??T.newDraft(year);
 const dups=T.duplicates(d);
 return Object.entries(T.RECORDS).map(([kind,spec])=>{
  const rows=d.records[kind]??[];
  const isOpen=open.has(kind)||rows.length>0&&rows.some(r=>Object.values(r.fields).some(f=>f.state!=='confirmed'));
  return `<details class="panel tax-panel tax-kind"${isOpen?' open':''} data-kind="${kind}"><summary><h2>${esc(spec.title)} <small>${esc(spec.section)}</small></h2><span>${rows.length} ${rows.length===1?'row':'rows'}</span></summary>
  ${spec.unverifiedForm?'<p class="tax-warn">The full Coretax form for this section was not captured. Check every label against the screen.</p>':''}
  ${rows.map((row,i)=>{
   const dup=dups.find(x=>x.kind===kind&&x.ids[1]===row.id);
   const out=kind==='debt'&&T.debtOutOfYear(row,year);
   return `<article class="tax-row${row.excluded?' tax-excluded':''}" aria-label="${esc(spec.title)} ${i+1}"><div class="tax-row-head"><b>${esc(spec.title)} ${i+1}</b><div class="cluster">
    ${row.carried?`<label class="tax-inline"><input type="checkbox" data-act="owned" data-kind="${kind}" data-id="${esc(row.id)}"${row.ownershipConfirmed?' checked':''}> Still owned on 31 December ${year}</label>`:''}
    <button type="button" class="btn" data-act="confirm-row" data-kind="${kind}" data-id="${esc(row.id)}">Confirm all</button>
    <button type="button" class="btn" data-act="exclude" data-kind="${kind}" data-id="${esc(row.id)}">${row.excluded?'Include again':'Leave out'}</button>
    <button type="button" class="btn" data-act="delete-row" data-kind="${kind}" data-id="${esc(row.id)}" aria-label="Delete ${esc(spec.title)} ${i+1}">Delete</button></div></div>
    ${dup?'<p class="tax-warn" role="alert">Same '+esc(spec.fields.find(f=>f[0]===spec.dedupe)[1])+' as another row. Keep one, or Coretax gets a duplicate.</p>':''}
    ${out?'<p class="tax-warn">This loan started after 31 December '+year+', so it is left out of this year.</p>':''}
    ${spec.needsClassification?`<div class="tax-classify"><label>Tax treatment<select data-act="classify" data-kind="${kind}" data-id="${esc(row.id)}"><option value="pending"${row.classification!=='confirmed'?' selected':''}>Not confirmed yet</option><option value="confirmed"${row.classification==='confirmed'?' selected':''}>Confirmed with an official source</option></select></label><small>Whether this income is final, non-final or exempt depends on the rule and your case. Folio never decides it, and zero withholding does not make it tax free.</small></div>`:''}
    <div class="tax-grid">${spec.fields.map(([key,label,type,opt={}])=>editor(`records.${kind}.${row.id}.${key}`,label,type,row.fields[key],opt)).join('')}</div>
    ${kind==='otherIncome'?fxHelper(row):''}</article>`;}).join('')}
  <button type="button" class="btn" data-act="add-row" data-kind="${kind}">Add ${esc(spec.title.toLowerCase())}</button></details>`;
 }).join('');
}
function fxHelper(row){
 const a=row.fields.foreignAmount?.value, r=row.fields.rate?.value;
 const sen=a&&r?T.decimalTimesRateToSen(a,r):null;
 return sen===null?'':`<p class="tax-fx">${esc(a)} × ${esc(r)} = Rp${new Intl.NumberFormat('id-ID',{minimumFractionDigits:2}).format(sen/100)} (rounded Rp${new Intl.NumberFormat('id-ID').format(T.senToRupiah(sen))}). <button type="button" class="text-button" data-act="fx" data-id="${esc(row.id)}" data-sen="${sen}">Use as Penghasilan Neto</button> Whether this rate applies is your decision.</p>`;
}
function estimateHtml(){
 const e=T.estimate(draft??T.newDraft(year)), rp=T.formatRupiah;
 const c=draft?.facts.coretaxResult, diff=T.ready(c)?c.value-e.result:null;
 return `<section class="panel tax-panel tax-estimate" aria-labelledby="tax-est-h"><div class="panel-title"><div><h2 id="tax-est-h">Estimate</h2><p>Deterministic, from your confirmed values and rule set ${esc(e.rule??'')}. Final-tax income is not part of it.</p></div><span class="tax-result tax-result-${e.complete?'ok':'open'}">${e.complete?'':'<b aria-hidden="true">!</b> '}${esc(e.label)}</span></div>
 <dl class="tax-dl"><dt>Penghasilan neto</dt><dd class="tax-num">${rp(e.neto)}</dd><dt>PTKP</dt><dd class="tax-num">${rp(e.ptkp)}</dd><dt>Penghasilan Kena Pajak</dt><dd class="tax-num">${rp(e.pkp)}</dd><dt>PPh Terutang</dt><dd class="tax-num">${rp(e.tax)}</dd><dt>Kredit pajak</dt><dd class="tax-num">${rp(e.credited)}</dd><dt>${e.result>0?'Kurang bayar':e.result<0?'Lebih bayar':'Selisih'}</dt><dd class="tax-num">${rp(Math.abs(e.result??0))}</dd>
 ${diff!==null?`<dt>Coretax differs by</dt><dd class="tax-num">${rp(Math.abs(diff))}${diff?' — find the missing or duplicated row':' (matches)'}</dd>`:''}</dl>
 ${e.reasons?.length?`<details><summary>Why it is incomplete (${e.reasons.length})</summary><ul>${e.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></details>`:''}
 <details><summary>Rule sources</summary><ul>${(e.sources??[]).map(s=>`<li><a class="text-button" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a> <small>checked ${esc(s.checkedAt)}</small></li>`).join('')}</ul></details></section>`;
}
function guidedHtml(){
 const steps=T.buildSteps(draft??T.newDraft(year));
 let at=steps.findIndex(s=>s.id===draft?.ui?.step);if(at<0)at=0;
 const s=steps[at], doneCount=steps.filter(x=>x.done).length;
 const queue=steps.filter(x=>x.pending.length);
 return `<section class="panel tax-guide" aria-labelledby="tax-step-h">
 <div class="tax-guide-top"><span>Step ${at+1} of ${steps.length}</span><span>${doneCount} done</span></div>
 <div class="progress" role="progressbar" aria-label="Steps done" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${doneCount}"><span style="width:${doneCount*100/steps.length}%"></span></div>
 <p class="tax-nav-path">${s.nav.map(esc).join(' <span aria-hidden="true">›</span> ')}</p>
 <h2 id="tax-step-h" tabindex="-1">${esc(s.title)} <small>${esc(s.group)}</small></h2>
 <p class="tax-action">${esc(s.action)}</p>
 ${s.unverifiedForm?'<p class="tax-warn">Not every field of this Coretax form was captured. Check the labels on screen.</p>':''}
 ${s.rows.length?`<ul class="tax-values">${s.rows.map(r=>valueRow(r)).join('')}</ul>`:''}
 ${s.pending.length?`<p class="tax-warn" role="status">Waiting for: ${s.pending.map(esc).join(', ')}. You can move on and come back.</p>`:''}
 ${s.stale?'<p class="tax-warn" role="status">A value changed after you finished this step. Check it in Coretax again.</p>':''}
 ${s.id==='submit'?bpeHtml():''}
 <div class="tax-guide-actions"><button type="button" class="btn" data-act="step" data-to="${at-1}"${at?'':' disabled'}>Back</button>
 <a class="btn" href="${esc(T.REGISTRY.portal)}" target="_blank" rel="noopener noreferrer">Open Coretax</a>
 <button type="button" class="btn${s.done?'':' primary'}" data-act="done" data-step="${esc(s.id)}" data-digest="${esc(s.digest)}" aria-pressed="${s.done}" ${s.pending.length&&!s.done?'disabled aria-disabled="true"':''}>${s.done?'Done ✓':'I did this in Coretax'}</button>
 <button type="button" class="btn" data-act="step" data-to="${at+1}"${at<steps.length-1?'':' disabled'}>Next</button></div>
 <p class="tax-note">Copying a value does not change Coretax. You mark a step done after you entered it there.</p></section>
 ${queue.length?`<section class="panel tax-panel"><h2>Review queue</h2><ul class="tax-queue">${queue.map(q=>`<li><button type="button" class="text-button" data-act="step" data-to="${steps.indexOf(q)}">${esc(q.title)}</button> <small>${esc(q.pending.join(', '))}</small></li>`).join('')}</ul></section>`:''}`;
}
function valueRow(r){
 const f=r.field;
 return `<li class="tax-value-row"><div><span class="tax-label">${esc(r.label)}</span>${chip(f)}${r.suggested&&f?.value!==r.suggested?`<small>Suggested: ${esc(r.suggested)}</small>`:''}</div><div class="tax-value-copy">${valueText(f,r.type,r.ref,r.sensitive)}${copyButton(r.ref,r.type,r.label,f,r.ref.startsWith('fixed:'))}</div></li>`;
}
function bpeHtml(){
 const f=draft?.filing??{};
 return `<div class="tax-grid tax-bpe"><div class="tax-field"><label for="bpe-n">Nomor BPE</label><input id="bpe-n" data-filing="bpeNumber" value="${esc(f.bpeNumber??'')}"></div><div class="tax-field"><label for="bpe-d">Tanggal BPE</label><input id="bpe-d" data-filing="bpeDate" placeholder="dd-mm-yyyy" value="${esc(f.bpeDate??'')}"></div>
 <div class="tax-field"><label for="bpe-doc">Archived BPE or final SPT</label><select id="bpe-doc" data-filing="documentId"><option value="">Choose an uploaded document…</option>${documents.map(d=>`<option value="${esc(d.id)}"${f.documentId===d.id?' selected':''}>${esc(d.name)}</option>`).join('')}</select></div></div>
 ${f.bpeNumber&&f.documentId?'<p class="tax-ok" role="status"><b aria-hidden="true">✓</b> Filing receipt archived.</p>':''}`;
}
function allValuesHtml(){
 const steps=T.buildSteps(draft??T.newDraft(year)), q=search.trim().toLowerCase();
 const groups=new Map();
 for(const s of steps){
  const rows=s.rows.filter(r=>!q||(r.label+' '+s.title+' '+s.group+' '+display(r.field,r.type)).toLowerCase().includes(q));
  if(!rows.length&&q)continue;
  if(!groups.has(s.group))groups.set(s.group,[]);
  groups.get(s.group).push({...s,rows});
 }
 return `<section class="panel tax-panel"><label class="tax-search">Search values<input type="search" data-act="search" value="${esc(search)}" placeholder="NPWP, Saldo, L-1 D…"></label></section>
 ${[...groups].map(([g,list])=>`<details class="panel tax-panel" open><summary><h2>${esc(g)}</h2><span>${list.filter(s=>s.done).length}/${list.length} done</span></summary>
 ${list.map(s=>`<div class="tax-all-step"><div class="tax-row-head"><b>${esc(s.title)}</b><button type="button" class="btn" data-act="done" data-step="${esc(s.id)}" data-digest="${esc(s.digest)}" aria-pressed="${s.done}" ${s.pending.length&&!s.done?'disabled aria-disabled="true"':''}>${s.done?'Done ✓':'Mark done'}</button></div>
 ${s.rows.length?`<ul class="tax-values">${s.rows.map(valueRow).join('')}</ul>`:`<p class="tax-note">${esc(s.action)}</p>`}</div>`).join('')}</details>`).join('')||'<p class="empty">No value matches.</p>'}`;
}
function historyHtml(){
 const previous=(meta.drafts??[]).filter(d=>d.taxYear<year).map(d=>d.taxYear);
 return `<section class="panel tax-panel" aria-labelledby="tax-hist-h"><div class="panel-title"><div><h2 id="tax-hist-h">History and data</h2><p>Every save is kept, newest first. Restoring adds a new revision.</p></div></div>
 ${!draft&&previous.length?`<p>Start from last year: <button type="button" class="btn" data-act="carry" data-from="${previous[0]}">Copy stable details from ${previous[0]}</button> <small>Account numbers, asset identities and purchase details only. Balances, income and withholding stay empty.</small></p>`:''}
 ${revisions.length?`<ul class="tax-revs">${revisions.slice(0,12).map(r=>`<li>Revision ${r.revision} <small>${new Date(r.createdAt*1000).toLocaleString()}</small>${r.revision!==revision?` <button type="button" class="text-button" data-act="restore" data-rev="${r.revision}">Restore</button>`:' <small>(current)</small>'}</li>`).join('')}</ul>`:'<p class="empty">No saved revisions yet.</p>'}
 <div class="cluster tax-data-actions"><button type="button" class="btn" data-act="export"${draft?'':' disabled'}>Export ${year} as JSON</button><button type="button" class="btn" data-act="delete-year">Delete ${year} data</button></div></section>`;
}
function render(){
 if(!root?.isConnected)return;
 const focusId=document.activeElement?.id, caret=document.activeElement?.selectionStart;
 if(!meta){root.innerHTML=busy?'<p class="empty" role="status">Loading your tax workspace…</p>':`<p class="empty" role="alert">${esc(loadError||'Could not load.')} <button type="button" class="text-button" data-act="reload">Try again</button></p>`;return;}
 if(!meta.configured){root.innerHTML=headerHtml()+'<section class="panel tax-panel"><h2>Tax storage is not set up</h2><p>The server needs FOLIO_TAX_KEY before Folio can store tax documents. See docs/TAX.md.</p></section>';return;}
 const tabs=[['data','Data'],['guided','Guided steps'],['all','All values']];
 root.innerHTML=headerHtml()+gateBanner()+
  `<div class="tax-bar"><div class="tax-tabs" role="tablist" aria-label="Views">${tabs.map(([k,l])=>`<button type="button" role="tab" id="tab-${k}" aria-selected="${mode===k}" aria-controls="tax-view" tabindex="${mode===k?0:-1}" data-act="mode" data-mode="${k}">${l}</button>`).join('')}</div><p id="tax-save" class="tax-save" aria-live="polite"></p></div>`+
  (loadError?`<p class="tax-warn" role="alert">${esc(loadError)} <button type="button" class="text-button" data-act="reload">Try again</button></p>`:'')+
  (notice?`<p class="tax-notice" role="status">${esc(notice)} <button type="button" class="text-button" data-act="dismiss">Dismiss</button></p>`:'')+
  (busy?`<p class="tax-busy" role="status">${esc(busy)}…</p>`:'')+
  `<div id="tax-view" role="tabpanel" aria-labelledby="tab-${mode}">`+
  (mode==='data'?documentsHtml()+factsHtml()+recordsHtml()+estimateHtml()+historyHtml():mode==='guided'?guidedHtml()+estimateHtml():allValuesHtml())+
  '</div><p id="tax-live" class="sr-only" aria-live="polite"></p>';
 status();
 if(focusId){const el=document.getElementById(focusId);if(el){el.focus({preventScroll:true});if(caret!=null&&el.setSelectionRange&&el.type!=='number')try{el.setSelectionRange(caret,caret);}catch{}}}
}

// ---------- events ----------
function onClick(e){
 const b=e.target.closest('[data-act]');if(!b||!root.contains(b)||b.matches('select,input'))return;
 const a=b.dataset.act, row=()=>draft.records[b.dataset.kind].find(r=>r.id===b.dataset.id);
 if(a==='copy')return copy(b);
 if(a==='reveal'){revealed.has(b.dataset.ref)?revealed.delete(b.dataset.ref):revealed.add(b.dataset.ref);return render();}
 if(a==='mode'){mode=b.dataset.mode;return render();}
 if(a==='confirm')return setField(b.dataset.ref,{state:'confirmed',reviewedAt:new Date().toISOString()});
 if(a==='confirm-row')return change(()=>{for(const f of Object.values(row().fields))if(f.value!==null&&f.value!=='')Object.assign(f,{state:'confirmed',reviewedAt:new Date().toISOString()});});
 if(a==='exclude')return change(()=>{const r=row();r.excluded=!r.excluded;});
 if(a==='delete-row'){if(confirm('Delete this row?'))change(d=>{d.records[b.dataset.kind]=d.records[b.dataset.kind].filter(r=>r.id!==b.dataset.id);});return;}
 if(a==='add-row'){const k=b.dataset.kind;open.add(k);return change(d=>d.records[k].push({id:uid(),fields:{},...(T.RECORDS[k].needsClassification?{classification:'pending'}:{})}));}
 if(a==='fx')return change(d=>{const r=d.records.otherIncome.find(x=>x.id===b.dataset.id);r.fields.net={value:T.senToRupiah(Number(b.dataset.sen))*100,state:'confirmed',origin:'calculation',sources:[],reviewedAt:new Date().toISOString()};});
 if(a==='step'){const to=Number(b.dataset.to),steps=T.buildSteps(draft??T.newDraft(year));if(steps[to]){change(d=>{d.ui={step:steps[to].id};});requestAnimationFrame(()=>root.querySelector('#tax-step-h')?.focus());}return;}
 if(a==='done')return change(d=>{if(d.progress[b.dataset.step]?.digest===b.dataset.digest)delete d.progress[b.dataset.step];else d.progress[b.dataset.step]={digest:b.dataset.digest,at:new Date().toISOString().slice(0,19)};});
 if(a==='extract')return extract(b.dataset.id,documents.find(d=>d.id===b.dataset.id)?.extracted&&false);
 if(a==='remove-doc')return removeDocument(b.dataset.id);
 if(a==='carry')return carry(Number(b.dataset.from));
 if(a==='restore')return restore(Number(b.dataset.rev));
 if(a==='export')return exportDraft();
 if(a==='delete-year')return deleteYear();
 if(a==='retry')return save();
 if(a==='reload'){meta=null;return load();}
 if(a==='dismiss'){notice='';return render();}
}
function onChange(e){
 const t=e.target;
 if(t.dataset.act==='year'){if(['dirty','saving'].includes(saveState))save();year=Number(t.value);draft=null;revealed.clear();notice='';return load();}
 if(t.dataset.act==='upload')return upload(t);
 if(t.dataset.act==='source'){const chosen=[...root.querySelectorAll('[data-act=source]:checked')].map(x=>x.value);return setField('facts.sources',{value:chosen.length?T.SOURCES.filter(s=>chosen.includes(s)).join(', '):null,state:chosen.length?'confirmed':'missing',origin:'manual'});}
 if(t.dataset.act==='owned')return change(d=>{d.records[t.dataset.kind].find(r=>r.id===t.dataset.id).ownershipConfirmed=t.checked;});
 if(t.dataset.act==='classify')return change(d=>{d.records[t.dataset.kind].find(r=>r.id===t.dataset.id).classification=t.value;});
 if(t.dataset.filing){return change(d=>{d.filing={...d.filing};if(t.value)d.filing[t.dataset.filing]=t.value.slice(0,120);else delete d.filing[t.dataset.filing];});}
 if(t.dataset.edit){
  const ref=t.dataset.edit, type=typeOf(ref), err=root.querySelector(`[data-error-for="${CSS.escape(ref)}"]`);
  const parsed=parseInput(type,t.value);
  if(parsed.error){if(err){err.textContent=parsed.error;err.hidden=false;}t.setAttribute('aria-invalid','true');return;}
  // A value the user types or picks is their own reviewed entry.
  setField(ref,{value:parsed.value,state:parsed.value===null?'missing':'confirmed',origin:'manual',reviewedAt:new Date().toISOString()});
 }
}
function onInput(e){if(e.target.dataset.act==='search'){search=e.target.value;render();}}
function onKey(e){
 const tab=e.target.closest('[role=tab]');
 if(tab&&['ArrowLeft','ArrowRight'].includes(e.key)){const list=[...root.querySelectorAll('[role=tab]')],i=list.indexOf(tab),next=list[(i+(e.key==='ArrowRight'?1:list.length-1))%list.length];mode=next.dataset.mode;render();root.querySelector('#tab-'+mode)?.focus();}
}

window.FolioTax={
 mount(el){
  const first=!root;
  root=el;
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);root.addEventListener('input',onInput);root.addEventListener('keydown',onKey);
  if(first||!meta)load();else render();
 }
};
})();
