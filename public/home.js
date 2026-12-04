/*
 * Home (#home): chat with the Folio agent. Drawer with pages and chats, suggestion stack, composer with voice input.
 * Loaded by auth.js after app.js; app.js renders <div id="home-root"> and calls window.FolioHome.mount().
 * Server: /api/agent/* (server/agent.js). Motion: critically damped springs, interruptible, reduced-motion aware.
 */
(()=>{
const F=window.Folio, A=()=>window.FolioApp;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;
const ICON={chat:'<path d="M5 5h14v10H9l-4 4z"/>',arrow:'<path d="M5 12h13M13 6l6 6-6 6"/>',bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',belloff:'<path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l1.5 2H8M10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>',lock:'<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',down:'<path d="M12 5v14M6 13l6 6 6-6"/>',camera:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',image:'<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m20 16-5-5-9 8.5"/>',clip:'<path d="m21 11-8.6 8.6a5 5 0 0 1-7-7l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L16 7"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',menu:'<path d="M4 8h16M4 16h11"/>',send:'<path d="M12 19V5M6 11l6-6 6 6"/>',mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',plus:'<path d="M12 5v14M5 12h14"/>',
 compose:'<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>',search:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
 moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
 mem:'<path d="M7 4h10v17l-5-3.5L7 21z"/>',
 trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'};
// The header Fio is alive: a page that turns its head, looks around, blinks, glances up while thinking, squints at
// errors and hops with ^^ eyes when an answer lands. State lives here so a re-render keeps the same pose.
const FIO_LIVE='<svg class="fio live" viewBox="-4 -4 72 72" aria-hidden="true"><g class="fio-body"><path class="fio-page" d="M14 8h26l12 12v30a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z"/><path class="fio-fold" d="M40 8v8a4 4 0 0 0 4 4h8z"/><g class="fio-look"><g class="fio-eyes"><ellipse cx="23" cy="34" rx="3.2" ry="4.4"/><ellipse cx="37" cy="34" rx="3.2" ry="4.4"/></g><path class="fio-joy" d="M19.5 35.5q3.5-5 7 0M33.5 35.5q3.5-5 7 0"/></g></g></svg>';
const fio={mood:'idle',gx:0,gy:0,timer:0,blinkT:0,still:matchMedia('(prefers-reduced-motion: reduce)')};
const fioEl=()=>root?.isConnected?root.querySelector('.fio.live'):null;
function fioPaint(){const el=fioEl();if(!el)return;el.style.setProperty('--gx',fio.gx);el.style.setProperty('--gy',fio.gy);el.dataset.mood=fio.mood;}
function fioLook(gx,gy){fio.gx=gx;fio.gy=gy;fioPaint();}
function fioBlink(twice){const el=fioEl();if(!el||fio.still.matches)return;el.classList.add('blink');setTimeout(()=>{el.classList.remove('blink');if(twice)setTimeout(()=>fioBlink(false),140);},110);}
function fioHop(kind){const el=fioEl();if(!el||fio.still.matches)return;
 const k=kind==='joy'?[{transform:'translateY(0) scale(1,1)'},{transform:'translateY(2px) scale(1.08,.9)',offset:.18},{transform:'translateY(-9px) scale(.95,1.06)',offset:.45},{transform:'translateY(0) scale(1.05,.94)',offset:.75},{transform:'translateY(0) scale(1,1)'}]
  :kind==='squish'?[{transform:'scale(1,1)'},{transform:'scale(1.12,.86)',offset:.3},{transform:'scale(.96,1.05)',offset:.65},{transform:'scale(1,1)'}]
  :[{transform:'translateX(0)'},{transform:'translateX(-3px)',offset:.25},{transform:'translateX(3px)',offset:.5},{transform:'translateX(-2px)',offset:.75},{transform:'translateX(0)'}];
 el.animate(k,{duration:kind==='joy'?720:kind==='squish'?420:420,easing:'cubic-bezier(.3,.7,.4,1)'});}
function fioTick(){clearTimeout(fio.timer);if(document.hidden||fio.still.matches){fio.timer=setTimeout(fioTick,4000);return;}
 const r=Math.random();
 if(fio.mood==='think'){fioLook(r<.5?-4:4,-3.5);if(r<.3)fioBlink();fio.timer=setTimeout(fioTick,700+Math.random()*500);return;}
 if(fio.mood==='type'){fioLook(Math.random()*2-1,3.5);fio.timer=setTimeout(fioTick,1500);return;}
 if(fio.mood!=='idle'){fio.timer=setTimeout(fioTick,1200);return;}
 if(r<.22)fioLook(0,0);else if(r<.85)fioLook(Math.round((Math.random()*2-1)*45)/10,Math.round((Math.random()*2-1)*30)/10);
 else{const el=fioEl();el?.classList.add('squint');setTimeout(()=>fioEl()?.classList.remove('squint'),700);}
 if(Math.random()<.35)fioBlink(Math.random()<.25);
 fio.timer=setTimeout(fioTick,1600+Math.random()*2600);}
function fioMood(m,ms){fio.mood=m;fioPaint();if(m==='joy'){fioLook(0,-1);fioHop('joy');}if(m==='sad'){fioLook(0,3);fioHop('shake');}
 if(ms)setTimeout(()=>{if(fio.mood===m){fio.mood='idle';fioLook(0,0);}},ms);fioTick();}

const svg=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICON[n]+'</svg>';

const PERSONAS=[
 {id:'fio',name:'Fio',tag:'Signature · Gen Z money bestie',hello:['ok bestie, what did we buy','spill. income? expense? a crime?','your wallet called. it misses you']},
 {id:'boss',name:'The Boss',tag:'Calm, strategic, flat cap energy',hello:['Sit down. Tell me about the money.','Every rupiah has a place. Where did this one go?','The ledger is open.']},
 {id:'latenight',name:'Late Night',tag:'Absurd talk-show host',hello:['Welcome back to the show! Tonight: your finances.','Folks, what are we logging tonight?','Our first guest: your bank balance.']},
 {id:'millennial',name:'Millennial',tag:'Burnt out, still budgeting',hello:['ok, deep breath. what are we tracking?','no judgement. ok, a little judgement.','iced coffee in hand. go.']},
 {id:'butler',name:'The Butler',tag:'Impeccably dry, British',hello:['Good day. How may I tidy your accounts?','The ledger awaits your instruction.','Shall we account for today\'s indulgences?']}];
const persona=()=>PERSONAS.find(p=>p.id===localStorage.getItem('folio-persona'))||PERSONAS[0];
let root=null, chatId=null, messages=[], chats=[], sending=false, draft='', cardAt=0, listening=null, chatFilter='';

// ---------- spring (critically damped, interruptible from the live value) ----------
function spring(from,to,velocity,onFrame,{response=.38}={}){
 const w=2*Math.PI/response;let x=from-to,v=velocity,last=performance.now(),id;
 const done=new Promise(resolve=>{
  const step=now=>{const dt=Math.min(.032,(now-last)/1000);last=now;
   const a=-w*w*x-2*w*v;v+=a*dt;x+=v*dt;onFrame(to+x);
   if(Math.abs(x)<.4&&Math.abs(v)<4){onFrame(to);resolve();}else id=requestAnimationFrame(step);};
  if(reduced()){onFrame(to);resolve();}else id=requestAnimationFrame(step);
 });
 return {done,stop:()=>cancelAnimationFrame(id)};
}
const project=(v,d=.998)=>v/1000*d/(1-d);

// ---------- theme ----------
const theme={get:()=>document.documentElement.dataset.theme==='light'?'light':'dark',
 set(t){document.documentElement.classList.add('theme-fade');document.documentElement.dataset.theme=t;localStorage.setItem('folio-theme',t);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',t==='light'?'#f7f7f7':'#000000');setTimeout(()=>document.documentElement.classList.remove('theme-fade'),400);}};

// ---------- drawer ----------
let drawer, scrim, drawerX=0, anim=null;
function ensureDrawer(){
 if(drawer)return;
 scrim=Object.assign(document.createElement('div'),{className:'drawer-scrim',hidden:true});
 drawer=Object.assign(document.createElement('aside'),{className:'drawer',hidden:true});
 drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');drawer.setAttribute('aria-label','Folio menu');
 document.body.append(scrim,drawer);
 scrim.addEventListener('click',closeDrawer);
 drawer.addEventListener('click',onClick);
 drawer.addEventListener('input',e=>{if(e.target.id==='chat-filter'){chatFilter=e.target.value;drawerChats();}});
 drawer.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer();});
 let start=null;
 drawer.addEventListener('pointerdown',e=>{if(e.target.closest('input,button,a')&&e.pointerType==='mouse')return;anim?.stop();start={x:e.clientX,y:e.clientY,base:drawerX,hist:[[e.clientX,e.timeStamp]],dragging:false,id:e.pointerId};});
 drawer.addEventListener('pointermove',e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(!start.dragging){if(Math.abs(dx)<10||Math.abs(dy)>Math.abs(dx)){if(Math.abs(dy)>10)start=null;return;}start.dragging=true;drawer.setPointerCapture(start.id);}
  const w=drawer.offsetWidth;let x=start.base+dx;if(x>0)x=x*.25/(1+x/w);setDrawer(Math.max(-w,x));start.hist.push([e.clientX,e.timeStamp]);if(start.hist.length>5)start.hist.shift();});
 const end=()=>{if(!start)return;const s=start;start=null;if(!s.dragging)return;
  const [a,b]=[s.hist[0],s.hist[s.hist.length-1]],v=b[1]>a[1]?(b[0]-a[0])/((b[1]-a[1])/1000):0;
  const w=drawer.offsetWidth;drawerX+project(v)<-w/2?closeDrawer(v):animateDrawer(0,v);};
 drawer.addEventListener('pointerup',end);drawer.addEventListener('pointercancel',end);
}
function setDrawer(x){drawerX=x;const w=drawer.offsetWidth||320;drawer.style.transform=`translate3d(${x}px,0,0)`;scrim.style.opacity=String(Math.max(0,1+x/w));}
function animateDrawer(to,v=0){anim?.stop();anim=spring(drawerX,to,v,setDrawer);return anim.done;}
async function openDrawer(){
 ensureDrawer();renderDrawer();pushState().then(on=>{if(on)renderDrawer();});drawer.hidden=false;scrim.hidden=false;document.querySelector('.shell')?.setAttribute('inert','');
 setDrawer(-drawer.offsetWidth);await new Promise(requestAnimationFrame);animateDrawer(0);
 drawer.querySelector('a,button')?.focus({preventScroll:true});
 loadChats();
}
async function closeDrawer(v=0){
 if(!drawer||drawer.hidden)return;document.querySelector('.shell')?.removeAttribute('inert');
 const w=drawer.offsetWidth;await animateDrawer(-w,typeof v==='number'?v:0);
 if(drawerX<=-w+1){drawer.hidden=true;scrim.hidden=true;}
 root?.querySelector('[data-act=menu]')?.focus({preventScroll:true});
}
// ---------- notifications (Web Push) and lock ----------
// iOS offers push only to the home-screen app (Safari: Share, Add to Home Screen), and only after a tap.
let pushOn=false;
const swReady=()=>'serviceWorker' in navigator?navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready):Promise.reject(Error('nosw'));
async function pushState(){try{const r=await swReady();pushOn=!!(await r.pushManager?.getSubscription())&&Notification.permission==='granted';}catch{pushOn=false;}return pushOn;}
const key64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function togglePush(){
 if(!('PushManager' in window)||!('Notification' in window))return A().toast(/iPhone|iPad/.test(navigator.userAgent)?'Open Folio from your Home Screen first (Safari: Share, then Add to Home Screen).':'This browser cannot show notifications.');
 try{
  const reg=await swReady(), sub=await reg.pushManager.getSubscription();
  if(pushOn&&sub){await F.api('push',{endpoint:sub.endpoint},'DELETE').catch(()=>{});await sub.unsubscribe();pushOn=false;A().toast('Notifications off on this device.');}
  else{
   if(await Notification.requestPermission()!=='granted')return A().toast('Notifications are blocked. Allow them in Settings, Notifications, Folio.');
   const {key}=await F.api('push/key');
   const s=sub||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key64(key)});
   await F.api('push',s.toJSON());pushOn=true;await F.api('push/test',{});A().toast('Notifications on. A test is on its way.');
  }
 }catch(e){A().toast(e.message||'Notifications could not be changed.');}
 renderDrawer();
}
async function lock(){try{await F.api('logout',{});}catch{}location.replace('/');}
function renderDrawer(){
 const pages=A().pages.filter(p=>p[0]!=='home'), page=location.hash.slice(1)||'home';
 drawer.innerHTML=`<header class="index-head"><img src="mark.svg" alt="" width="28" height="28"><span class="folio-word">folio<i>.</i></span><span class="index-label">Index</span></header><nav class="drawer-nav" aria-label="Pages"><a href="#home" class="drawer-link"${page==='home'?' aria-current="page"':''}>${svg('chat')}Fio</a>
  ${pages.map(([id,name,sym])=>`<a href="#${id}" class="drawer-link"${page===id?' aria-current="page"':''}>${A().icon(sym)}${esc(name)}</a>`).join('')}</nav>
  <section class="drawer-chats" aria-labelledby="chats-h"><h2 id="chats-h">Chats</h2><label class="drawer-search">${svg('search')}<input id="chat-filter" type="search" placeholder="Search chats" aria-label="Search chats" value="${esc(chatFilter)}"></label><ul id="chat-list"></ul></section>
  <div class="drawer-foot"><button type="button" class="pill-new" data-act="new">${svg('compose')}New</button><div class="drawer-tools">
  <button type="button" class="round" data-act="theme" aria-label="Switch to ${theme.get()==='light'?'dark':'light'} mode">${svg(theme.get()==='light'?'moon':'sun')}</button>
  <button type="button" class="round" data-act="memory" aria-label="What Folio remembers">${svg('mem')}</button>
  <button type="button" class="round" data-act="notify" aria-label="${pushOn?'Turn off notifications':'Turn on notifications'}" aria-pressed="${pushOn}">${svg(pushOn?'bell':'belloff')}</button>
  <button type="button" class="round" data-act="settings" aria-label="Settings">${svg('gear')}</button>
  <button type="button" class="round" data-act="lock" aria-label="Lock Folio">${svg('lock')}</button></div></div>`;
 drawerChats();
}
function drawerChats(){
 const list=drawer?.querySelector('#chat-list');if(!list)return;
 const q=chatFilter.trim().toLowerCase(), rows=chats.filter(c=>!q||c.title.toLowerCase().includes(q));
 list.innerHTML=rows.length?rows.map(c=>`<li><button type="button" class="chat-link" data-act="open-chat" data-id="${c.id}"${c.id===chatId?' aria-current="true"':''}><span class="chat-title">${esc(c.title)}</span><time class="chat-when">${esc(shortDay(c.updatedAt))}</time></button></li>`).join(''):`<li class="drawer-empty">${chats.length?'No chat matches.':'Your chats appear here.'}</li>`;
}
const shortDay=t=>{if(!t)return '';const d=new Date(t<1e12?t*1000:t),n=new Date();return d.toDateString()===n.toDateString()?d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});};
async function loadChats(){try{chats=(await F.api('agent/chats')).chats;drawerChats();}catch{}}

// ---------- suggestions ----------
function suggestions(){
 const s=A().state(), out=[], day=new Date().toISOString().slice(0,10), month=day.slice(0,7);
 const away=d=>Math.round((Date.parse(d)-Date.parse(day))/864e5);
 if('PushManager' in window&&window.Notification?.permission==='default')out.push({icon:'bell',title:'Turn on reminders',text:'Fio pings you before bills and debts are due.',act:'notify',ask:''});
 const spent=c=>(s.transactions??[]).filter(t=>t.type==='expense'&&!t.balanceAdjustment&&t.date.startsWith(month)&&t.category===c).reduce((n,t)=>n+t.amount*(t.rate||1),0);
 for(const b of s.budgets??[]){const used=spent(b.category);if(used>b.amount*(b.rate||1)*.9)out.push({icon:'budget',title:b.title+' budget '+(used>b.amount*(b.rate||1)?'is over':'is almost gone'),text:'Ask Folio where it went and what to trim.',ask:'Why is my '+b.title+' budget '+(used>b.amount*(b.rate||1)?'over':'almost used up')+' this month?'});}
 for(const d of s.debts??[]){if(d.due&&away(d.due)>=0&&away(d.due)<=7)out.push({icon:'debt',title:d.title+' is due '+(away(d.due)?'in '+away(d.due)+' days':'today'),text:'Record a payment when it goes out.',ask:'I paid my '+d.title+' debt today'});}
 const soon=(s.subscriptions??[]).filter(x=>x.status==='active'&&x.due).sort((a,b)=>a.due<b.due?-1:1)[0];
 if(soon)out.push({icon:'subscription',title:'Pay '+soon.title,text:'Due '+soon.due+'. Log it and move the next due date.',ask:'I paid my '+soon.title+' subscription today'});
 const acc=(s.accounts??[])[0];
 out.push({icon:'transaction',title:'Log a purchase',text:'Say what you bought and Folio files it'+(acc?' under '+acc.name:'')+'.',ask:'I spent Rp 50.000 on lunch'+(acc?' from '+acc.name:'')});
 out.push({icon:'dashboard',title:'How am I doing this month?',text:'Income, spending and what changed.',ask:'How much did I spend this month compared with last month?'});
 if(!(s.goals??[]).length)out.push({icon:'goal',title:'Start a savings goal',text:'Name it, set a target and a date.',ask:'Create a goal: emergency fund Rp 30.000.000 by December'});
 else out.push({icon:'budget',title:'Set a budget',text:'Cap a category for the month.',ask:'Set a monthly food budget of Rp 2.000.000'});
 return out;
}

// ---------- render ----------
// The running head of a ledger page: weekday, date and the page of the year.
function runningHead(){const d=new Date(),start=new Date(d.getFullYear(),0,0),n=Math.floor((d-start)/864e5);return d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+' · p. '+n;}
function ledgerHtml(){
 const l=A().ledger?.();if(!l)return '';
 const cell=(k,v,c='')=>`<div class="ledger-cell${c}"><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
 return `<dl class="ledger" aria-label="Today">${cell('You have',l.total)}${cell('Out today',l.spent)}${l.left!==null?cell('Left today',l.left,' is-plan'):''}</dl>`;
}
function greeting(){
 const h=new Date().getHours(), raw=(F.user?.name||F.user?.email||document.getElementById('account-name')?.textContent||'').split(/[@\s.]/)[0], name=raw&&raw[0].toUpperCase()+raw.slice(1);
 const part=h<11?'Morning':h<15?'Afternoon':h<19?'Evening':'Hi again';
 return part+(name?', '+name:'');
}
const changeText=c=>({add:'Added',update:'Updated',append:'Recorded',delete:'Delete',settings:'Updated settings'}[c.op]||c.op)+(c.label?' '+c.label:'')+(c.collection?' · '+c.collection.replace(/s$/,'').replace(/([A-Z])/g,' $1').toLowerCase():'');
const attachHtml=m=>{const t=m.thumbs||(m.meta?.attachments||[]).map(name=>({name,url:''}));return t.length?`<div class="msg-files">${t.map(f=>f.url?`<img src="${f.url}" alt="${esc(f.name)}">`:`<span class="file-chip">${svg('clip')}${esc(f.name)}</span>`).join('')}</div>`:'';};
// Small safe Markdown: escape first, then **bold**, `code`, [text](https://...), "- " lists, "# " headings, blank-line paragraphs.
function md(text){
 const inline=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
 return text.trim().split(/\n{2,}/).map(block=>{
  const lines=block.split('\n');
  if(lines.every(l=>/^\s*([-*•]|\d+[.)])\s+/.test(l)))return `<ul>${lines.map(l=>`<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/,''))}</li>`).join('')}</ul>`;
  if(/^#{1,4}\s/.test(lines[0]))return `<h4>${inline(lines[0].replace(/^#+\s*/,''))}</h4>${lines.length>1?`<p>${lines.slice(1).map(inline).join('<br>')}</p>`:''}`;
  return `<p>${lines.map(inline).join('<br>')}</p>`;
 }).join('');
}
// A long answer arrives as a short first bubble and the details below it, the way a person texts.
const parts=t=>{const p=t.trim().split(/\n{2,}/);return p.length>1&&t.length>200&&p[0].length<=220?[p[0],p.slice(1).join('\n\n')]:[t];};
const when=m=>m.at||(m.createdAt?(m.createdAt<1e12?m.createdAt*1000:m.createdAt):0);
function stamp(m,i){
 const t=when(m),prev=i?when(messages[i-1]):0;if(!t||(prev&&t-prev<30*60e3))return '';
 const d=new Date(t),today=new Date(),y=new Date(Date.now()-864e5),hm=d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
 const day=d.toDateString()===today.toDateString()?'Today':d.toDateString()===y.toDateString()?'Yesterday':d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
 return `<li class="stamp" aria-hidden="true">${day} ${hm}</li>`;
}
function messageHtml(m,i){
 if(m.role==='user')return `<li class="msg user">${attachHtml(m)}${m.text?`<p>${esc(m.text)}</p>`:''}${m.failed?`<button type="button" class="msg-retry" data-act="retry" data-i="${i}">Not sent · Try again</button>`:messages[i+1]?.role==='assistant'&&i===lastUser()?'<small class="msg-seen">Seen</small>':''}</li>`;
 const meta=m.meta||{}, page=meta.page&&A().pages.find(p=>p[0]===meta.page);
 const changes=meta.changes?.length?`<ul class="msg-changes">${meta.changes.map(c=>`<li>${esc(changeText(c))}</li>`).join('')}</ul>`:'';
 const status={applied:`<span class="msg-state ok">${A().icon('check')}Done</span><button type="button" class="msg-btn" data-act="undo" data-id="${m.id}">Undo</button>`,
  pending:`<span class="msg-state warn">Needs your OK</span><button type="button" class="msg-btn danger" data-act="confirm" data-id="${m.id}">Delete</button><button type="button" class="msg-btn" data-act="cancel" data-id="${m.id}">Keep</button>`,
  undone:'<span class="msg-state">Undone</span>',cancelled:'<span class="msg-state">Kept, nothing deleted</span>',rejected:'',error:''}[meta.status]??'';
 const mem=meta.memory?.filter(x=>x.op==='remember').map(x=>`<li>${svg('mem')}Remembered: ${esc(x.label)}</li>`).join('');
 return `<li class="msg bot${m.fresh?' fresh':''}"><div class="msg-body">${parts(m.text).map((t,k,a)=>`<div class="bubble" style="--k:${k}"><div class="md${t.length>700&&!m.fresh?' clamp':''}">${md(t)}</div>${t.length>700&&!m.fresh?'<button type="button" class="show-more" data-act="more">Show more</button>':''}${k===a.length-1?changes:''}</div>`).join('')}${mem?`<ul class="msg-memory">${mem}</ul>`:''}
  ${status||page?`<div class="msg-actions">${status}${page?`<a class="msg-btn" href="#${page[0]}">Open ${esc(page[1])}</a>`:''}</div>`:''}${meta.provider?`<small class="msg-via">${esc(meta.provider)}${meta.skills?.length?' · '+meta.skills.map(esc).join(', '):''}</small>`:''}</div></li>`;
}
function render(){
 if(!root?.isConnected)return;
 const cards=suggestions(), empty=!messages.length;
 root.innerHTML=`<div class="home-top"><button type="button" class="round" data-act="menu" aria-label="Open menu">${svg('menu')}</button><div class="folio-head"><span class="folio-word">folio<i>.</i></span><span class="folio-date">${esc(runningHead())}</span></div><button type="button" class="persona-chip" data-act="persona" aria-haspopup="true" aria-expanded="false" aria-label="Personality: ${esc(persona().name)}. Change">${FIO_LIVE}<span class="persona-name">${esc(persona().name)}</span></button><button type="button" class="round" data-act="new" aria-label="New chat">${svg('compose')}</button></div>
 ${empty?`<section class="home-page" aria-labelledby="hello-h"><h1 id="hello-h">${esc(greeting())}</h1><p class="hello-sub">${esc(persona().hello[new Date().getDate()%3])}</p>
  ${ledgerHtml()}
  <h2 class="page-rule">Try saying</h2><ul class="prompts">${cards.map(c=>`<li><button type="button" class="prompt" data-act="${c.act||'suggest'}" data-ask="${esc(c.ask)}"><span class="prompt-ico">${A().icon(c.icon)}</span><span class="prompt-text"><b>${esc(c.title)}</b><small>${esc(c.text)}</small></span><span class="prompt-go" aria-hidden="true">${svg('arrow')}</span></button></li>`).join('')}</ul></section>`
 :`<ol class="thread" aria-label="Conversation" aria-live="polite">${messages.map((m,i)=>stamp(m,i)+messageHtml(m,i)).join('')}${sending?`<li class="msg bot typing" role="status"><div class="status-row"><span class="status">${statusHtml()}</span><span class="dots"><i></i><i></i><i></i></span></div></li>`:''}</ol>`}
 ${attached.length?`<div class="tray">${attached.map((f,i)=>`<span class="tray-item">${f.url?`<img src="${f.url}" alt="">`:svg('clip')}<small>${esc(f.name)}</small><button type="button" data-act="unattach" data-i="${i}" aria-label="Remove ${esc(f.name)}">${svg('x')}</button></span>`).join('')}</div>`:''}
 <button type="button" class="jump round" data-act="jump" aria-label="Jump to latest" hidden>${svg('down')}</button>
 <form class="composer${draft.includes('\n')||draft.length>34||attached.length?' tall':''}" data-act="send-form"><input type="file" id="attach" accept="image/*,application/pdf" multiple hidden><input type="file" id="photos" accept="image/*" multiple hidden><input type="file" id="camera" accept="image/*" capture="environment" hidden><button type="button" class="round soft" data-act="quick" aria-label="Quick actions" aria-expanded="false">${svg('plus')}</button>
  <label class="sr-only" for="ask">Message Folio</label><textarea id="ask" rows="1" placeholder="Message ${esc(persona().name)}" enterkeyhint="enter" autocomplete="off">${esc(draft)}</textarea>
  <button type="${draft.trim()||attached.length?'submit':'button'}" class="round ${draft.trim()||attached.length?'solid':'soft'}" data-act="${draft.trim()||attached.length?'send':'mic'}" aria-label="${draft.trim()||attached.length?'Send':'Speak'}"${!draft.trim()&&!attached.length&&!speech()?' hidden':''}${listening?' aria-pressed="true"':''}>${svg(draft.trim()||attached.length?'send':'mic')}</button></form>
 <div class="persona-menu" id="persona-menu" role="menu" hidden>${PERSONAS.map(p=>`<button type="button" role="menuitemradio" aria-checked="${p.id===persona().id}" class="persona-item" data-act="pick-persona" data-id="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.tag)}</small></button>`).join('')}</div><div class="quick" id="quick" role="menu" aria-label="Add to message" hidden><p class="quick-h" aria-hidden="true">Attach</p><div class="quick-files">${[['camera','camera','Camera'],['attach','image','Photo or file']].map(([id,ic,l])=>`<button type="button" role="menuitem" class="quick-file" data-act="pick" data-for="${id}"><span class="qf-ico">${svg(ic)}</span>${l}</button>`).join('')}</div><p class="quick-h" aria-hidden="true">Start a line</p><div class="quick-text">${[['Expense','I spent Rp  on  from '],['Income','I received Rp  salary into '],['Pay subscription','I paid my  subscription today'],['New goal','Create a goal: '],['Budget','Set a monthly budget for  of Rp ']].map(([l,t])=>`<button type="button" role="menuitem" class="quick-item" data-act="prefill" data-text="${esc(t)}"><span class="qi-mark" aria-hidden="true">${l==='Income'?'+':l==='Expense'?'−':'·'}</span>${esc(l)}</button>`).join('')}</div></div>`;
 bindStack();sizeInput();fioPaint();
 if(!empty&&pin!=='keep')requestAnimationFrame(()=>scrollTo({top:document.body.scrollHeight,behavior:reduced()?'auto':'smooth'}));
 pin='bottom';jumpBtn();
}
const speech=()=>window.SpeechRecognition||window.webkitSpeechRecognition;
function sizeInput(){const t=root.querySelector('#ask');if(t){t.closest('.composer')?.classList.toggle('tall',t.value.includes('\n')||t.value.length>34||attached.length>0);t.style.height='auto';t.style.height=Math.min(180,t.scrollHeight)+'px';}}

// swipeable suggestion stack: 1:1 drag, velocity projection decides next/back, spring home otherwise
function bindStack(){
 const stack=root.querySelector('.stack');if(!stack)return;
 let s=null;
 stack.addEventListener('pointerdown',e=>{const card=e.target.closest('.stack-card[data-n="0"]');if(!card)return;s={card,x:e.clientX,hist:[[e.clientX,e.timeStamp]],moved:false};});
 stack.addEventListener('pointermove',e=>{if(!s)return;const dx=e.clientX-s.x;if(!s.moved&&Math.abs(dx)<10)return;if(!s.moved){s.moved=true;s.card.setPointerCapture(e.pointerId);s.card.classList.add('dragging');}
  s.card.style.transform=`translate3d(${dx}px,0,0) rotate(${dx/40}deg)`;s.hist.push([e.clientX,e.timeStamp]);if(s.hist.length>5)s.hist.shift();});
 const end=async e=>{if(!s)return;const {card,moved,hist}=s,dx=e.clientX-s.x;s=null;if(!moved)return;card.classList.remove('dragging');
  card.dataset.dragged='1';setTimeout(()=>delete card.dataset.dragged,50);
  const [a,b]=[hist[0],hist[hist.length-1]],v=b[1]>a[1]?(b[0]-a[0])/((b[1]-a[1])/1000):0, w=card.offsetWidth, land=dx+project(v);
  const set=x=>card.style.transform=`translate3d(${x}px,0,0) rotate(${x/40}deg)`;
  if(Math.abs(land)>w/2){await spring(dx,Math.sign(land)*w*1.3,v,set,{response:.3}).done;cardAt=(cardAt+1)%suggestions().length;render();}
  else spring(dx,0,v,set).done.then(()=>card.style.transform='');};
 stack.addEventListener('pointerup',end);stack.addEventListener('pointercancel',end);
 stack.addEventListener('keydown',e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){const n=suggestions().length;cardAt=(cardAt+(e.key==='ArrowRight'?1:n-1))%n;render();root.querySelector('.stack-card[data-n="0"]')?.focus();}});
}

// ---------- actions ----------
let pin='bottom';
// A new answer lands with its first line just under the header (you read from the top), not scrolled to its end.
function anchorReply(){
 requestAnimationFrame(()=>{
  const el=[...root.querySelectorAll('.msg.bot')].pop();if(!el)return;
  const head=(root.querySelector('.home-top')?.offsetHeight||110)+8, bar=(root.querySelector('.composer')?.offsetHeight||70)+90;
  const r=el.getBoundingClientRect(), fits=r.height<innerHeight-head-bar;
  scrollTo({top:fits?document.body.scrollHeight:r.top+scrollY-head,behavior:reduced()?'auto':'smooth'});
  messages.forEach(m=>delete m.fresh);
 });
}
// Round "jump to latest" button when the newest message is out of view.
function jumpBtn(){const b=root?.querySelector('.jump');if(b)b.hidden=!messages.length||document.body.scrollHeight-scrollY-innerHeight<240;}
addEventListener('scroll',()=>jumpBtn(),{passive:true});
const lastUser=()=>messages.map(m=>m.role).lastIndexOf('user');
const cid=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>b.toString(16).padStart(2,'0')).join('');
// Network drops retry with the same clientId; the server answers a repeat from storage instead of applying twice.
// The answer streams (NDJSON): status lines update the live row in place, 'done' carries the payload. A drop or a 425
// ("still working" on a retry) waits and asks again with the same clientId.
let status=null;
const STATUS_ICON={search:'🔎',photo:'🧾',swap:'🔁',check:'✍️'};
function setStatus(s){status=s;const el=root?.querySelector('.typing .status');if(el)el.innerHTML=statusHtml();}
const statusHtml=()=>status?`<span class="status-ico" aria-hidden="true">${STATUS_ICON[status.icon]||'💭'}</span><span class="status-text">${esc(status.text)}</span>`:'';
async function stream(body){
 const res=await fetch('/api/agent',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify(body)});
 if(!(res.headers.get('content-type')||'').includes('ndjson')){const v=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(Error(v.error||'Folio could not answer just now.'),{status:res.status});return v;}
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';
 for(;;){
  const {value,done}=await reader.read();if(done)break;buf+=value;
  let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(!line)continue;const o=JSON.parse(line);
   if(o.type==='status')setStatus(o);else if(o.type==='done')return o;else if(o.type==='error')throw Object.assign(Error(o.error),{status:o.status||500});}
 }
 throw Error('cut');
}
async function post(body){
 for(let attempt=0;;attempt++){
  try{return await stream(body);}
  catch(e){if((e.status&&e.status!==425)||attempt>=8)throw e;setStatus({icon:'swap',text:'Reconnecting'});await new Promise(r=>setTimeout(r,Math.min(6000,1500*(attempt+1))));}
 }
}
let attached=[];
// Phone photos are downscaled to 2000 px JPEG before upload (a 12 MP shot drops from ~4 MB to ~400 KB); PDFs go as they are.
async function prepare(file){
 if(file.type==='application/pdf'){if(file.size>8e6)throw Error('PDF is over 8 MB.');return {name:file.name,mime:file.type,base64:await b64(file),url:''};}
 if(!file.type.startsWith('image/'))throw Error('Attach a photo or a PDF.');
 try{
  const bmp=await createImageBitmap(file),k=Math.min(1,2000/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');
  c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  const base64=await b64(blob);return {name:file.name.replace(/\.\w+$/,'')+'.jpg',mime:'image/jpeg',base64,url:'data:image/jpeg;base64,'+base64};
 }catch{if(file.size>8e6)throw Error('Photo is over 8 MB.');return {name:file.name,mime:file.type,base64:await b64(file),url:''};}
}
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(blob);});
async function attach(list){
 for(const f of [...list].slice(0,3-attached.length)){try{attached.push(await prepare(f));}catch(e){A().toast(e.message);}}
 render();root.querySelector('#ask')?.focus({preventScroll:true});
}
let fioAfter='joy';
async function send(text,retry){
 text=text.trim();if((!text&&!attached.length&&!retry)||sending)return;
 const mine=retry??{role:'user',text,clientId:cid(),files:attached.map(({name,mime,base64})=>({name,mime,base64})),thumbs:attached.map(f=>({name:f.name,url:f.url}))};
 if(!retry)attached=[];
 if(retry)retry.failed=false;else messages.push(mine);
 draft='';sending=true;fio.mood='think';status={icon:mine.files?.length?'photo':'search',text:mine.files?.length?'Reading your file':'Thinking'};mine.at=Date.now();render();
 try{
  const r=await post({message:text,chatId,revision:F.revision,timeZone:tz,persona:persona().id,clientId:mine.clientId,...(mine.files?.length?{files:mine.files}:{})});
  chatId=r.chatId;
  if(r.workspace)A().apply(r.workspace,r.revision);
  messages.push({...(r.message??{role:'assistant',text:r.reply,meta:{status:'error'}}),at:Date.now(),fresh:true});
  if(r.message?.meta?.status==='applied')haptic();
  fioAfter=r.message?.meta?.status==='error'||r.error?'sad':'joy';
 }catch(e){fioAfter='sad';if(!e.status){mine.failed=true;}else messages.push({role:'assistant',text:e.status===409?'Your workspace changed in another window. Reload Folio, then ask again.':e.message||'Folio could not answer just now.',meta:{status:'error'}});}
 sending=false;status=null;pin='keep';render();anchorReply();loadChats();
 fioMood(fioAfter,fioAfter==='joy'?1400:1800);
}
const haptic=()=>{try{navigator.vibrate?.(10);}catch{}};
async function act(id,kind){
 try{const r=await F.api('agent/messages/'+id+'/'+kind,{});
  const m=messages.find(x=>x.id===id);if(m)m.meta=r.meta;
  if(r.workspace)A().apply(r.workspace,r.revision);else if(r.revision)F.revision=r.revision;
  A().toast(kind==='undo'?'Change undone.':kind==='confirm'?'Deleted.':'Nothing was deleted.');
 }catch(e){A().toast(e.message||'That did not work.');}
 render();
}
async function openChat(id){
 try{messages=(await F.api('agent/chats/'+id)).messages;chatId=id;}catch(e){A().toast(e.message);}
 await closeDrawer();if(location.hash!=='#home')location.hash='#home';else render();
}
function newChat(){chatId=null;messages=[];draft='';closeDrawer();if(location.hash!=='#home')location.hash='#home';else render();root?.querySelector('#ask')?.focus();}
function listen(){
 const R=speech();if(!R)return;
 if(listening){listening.stop();return;}
 listening=new R();listening.lang=navigator.language||'id-ID';listening.interimResults=true;
 listening.onresult=e=>{draft=[...e.results].map(r=>r[0].transcript).join('');const t=root.querySelector('#ask');if(t){t.value=draft;sizeInput();}};
 listening.onend=()=>{listening=null;render();};listening.onerror=()=>{listening=null;A().toast('Voice input is not available here.');};
 // Show the listening state first: start() can block while the browser opens the microphone (press budget).
 // The tap's user activation lasts seconds, so starting on the next task still counts as the tap.
 render();setTimeout(()=>{try{listening?.start();}catch{listening=null;A().toast('Voice input is not available here.');render();}},0);
}
function onClick(e){
 const b=e.target.closest('[data-act]');if(!b)return;
 const a=b.dataset.act;
 if(a==='menu')return openDrawer();
 if(a==='new')return newChat();
 if(a==='open-chat')return openChat(b.dataset.id);
 if(a==='theme'){theme.set(theme.get()==='light'?'dark':'light');return renderDrawer();}
 if(a==='settings'){closeDrawer();return A().settings();}
 if(a==='memory'){closeDrawer();return showMemory();}
 if(a==='notify')return togglePush();
 if(a==='lock')return lock();
 if(a==='forget')return F.api('agent/memory/'+b.dataset.id,{},'DELETE').then(showMemory).catch(e=>A().toast(e.message));
 if(a==='suggest'){if(b.dataset.dragged)return;return send(b.dataset.ask);}
 if(a==='mic')return listen();
 if(a==='pick'){root.querySelector('#quick').hidden=true;return root.querySelector('#'+b.dataset.for).click();}
 if(a==='jump')return scrollTo({top:document.body.scrollHeight,behavior:reduced()?'auto':'smooth'});
 if(a==='unattach'){attached.splice(Number(b.dataset.i),1);return render();}
 if(a==='retry'){const m=messages[Number(b.dataset.i)];return send(m.text,m);}
 if(a==='more'){b.previousElementSibling.classList.remove('clamp');b.remove();return;}
 if(a==='persona'){const m=root.querySelector('#persona-menu');m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden));if(!m.hidden)m.querySelector('[aria-checked=true]')?.focus();return;}
 if(a==='pick-persona'){localStorage.setItem('folio-persona',b.dataset.id);render();A().toast(persona().name+' is on.');return;}
 if(a==='quick'){const q=root.querySelector('#quick');q.hidden=!q.hidden;b.setAttribute('aria-expanded',String(!q.hidden));if(!q.hidden){q.style.bottom=Math.round(innerHeight-root.querySelector('.composer').getBoundingClientRect().top+10)+'px';q.querySelector('button')?.focus({focusVisible:false,preventScroll:true});}return;}
 if(a==='prefill'){draft=b.dataset.text;render();const t=root.querySelector('#ask');t.focus();const at=draft.indexOf('  ');t.setSelectionRange(at<0?draft.length:at+1,at<0?draft.length:at+1);return;}
 if(['undo','confirm','cancel'].includes(a))return act(b.dataset.id,a);
 if(b.closest('.drawer')&&b.matches('a'))closeDrawer();
}

async function showMemory(){
 let rows=[];try{rows=(await F.api('agent/memory')).memory;}catch(e){return A().toast(e.message);}
 A().openModal('What Folio remembers','<p class="form-note">Facts from your chats that Folio uses to personalise answers. Tell Folio "forget …" or delete one here.</p>'+(rows.length?'<ul class="memory-list">'+rows.map(r=>`<li><span>${esc(r.text)}</span><button type="button" class="msg-btn" data-act="forget" data-id="${r.id}">Delete</button></li>`).join('')+'</ul>':'<p class="empty">Nothing yet. Try "my salary lands in MyBCA on the 25th".</p>'));
}
document.getElementById('dialog')?.addEventListener('click',onClick);
// Chats live on the server, so every device opens where the last one left off; returning to the app picks up
// messages sent from another device. New chat in the drawer still starts fresh.
let resumed=false;
async function resume(){
 if(sending||draft.trim())return;
 try{
  if(!chatId){const list=(await F.api('agent/chats')).chats;chats=list;if(!list.length)return;chatId=list[0].id;}
  const id=chatId,m=(await F.api('agent/chats/'+id)).messages;
  if(id!==chatId||sending)return;
  if(m.length!==messages.length||m.at(-1)?.id!==messages.at(-1)?.id){messages=m;if(root?.isConnected)render();}
 }catch{}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&root?.isConnected)resume();});
window.FolioHome={
 // Overview's plan card opens the chat with a starter message (not sent).
 prefill(text){draft=String(text||'');pin='bottom';setTimeout(()=>{const t=root?.querySelector('#ask');if(t){t.focus();t.setSelectionRange(t.value.length,t.value.length);}},350);},
 mount(el){root=el;fioTick();if(!resumed){resumed=true;resume();}
  el.addEventListener('click',onClick);
  el.addEventListener('submit',e=>{e.preventDefault();send(root.querySelector('#ask').value);});
  el.addEventListener('input',e=>{if(e.target.id!=='ask')return;if(!sending){const m=e.target.value.trim()?'type':'idle';if(fio.mood!==m&&(fio.mood==='idle'||fio.mood==='type'))fioMood(m);}const had=!!draft.trim();draft=e.target.value;sizeInput();if(had!==!!draft.trim()){const pos=e.target.selectionStart;render();const t=root.querySelector('#ask');t.focus();t.setSelectionRange(pos,pos);}});
  el.addEventListener('change',e=>{if(['attach','photos','camera'].includes(e.target.id)&&e.target.files?.length){attach(e.target.files);e.target.value='';}});
  el.addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])];if(f.length){e.preventDefault();attach(f);}});
  el.addEventListener('keydown',e=>{if(e.target.id==='ask'&&e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();send(e.target.value);}if(e.key==='Escape'){const q=root.querySelector('#quick');if(q&&!q.hidden){q.hidden=true;root.querySelector('[data-act=quick]')?.focus();}}});
  render();
 },
 openDrawer, closeDrawer,
};
document.addEventListener('click',e=>{if(e.target.closest('[data-act=menu]')&&!root?.contains(e.target))openDrawer();});
window.addEventListener('hashchange',()=>{if(drawer&&!drawer.hidden)closeDrawer();});
})();
