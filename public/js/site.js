/* Talent Progress shared script */
const $=id=>document.getElementById(id);
const mk=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n};
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* mobile menu + active link */
(function(){
 const m=$('menu'),b=$('bg');if(!m||!b)return;
 b.onclick=()=>{const o=m.classList.toggle('open');b.setAttribute('aria-expanded',o)};
 m.addEventListener('click',e=>{if(e.target.closest('a')){m.classList.remove('open');b.setAttribute('aria-expanded',false)}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){m.classList.remove('open');b.setAttribute('aria-expanded',false)}});
 const p=location.pathname.replace(/\/+$/,'').replace(/\.html$/,'')||'/';
 m.querySelectorAll('a.l').forEach(a=>{const h=a.getAttribute('href');if(h===p||(h==='/'&&(p==='/'||p==='/index')))a.classList.add('on')});
})();

/* reveal on scroll, staggered inside each group */
(function(){
 const els=[...document.querySelectorAll('.rv')];
 const seen=new Map();
 els.forEach(el=>{const p=el.parentElement,i=seen.get(p)||0;seen.set(p,i+1);el.style.setProperty('--d',Math.min(i*.09,.6)+'s')});
 if(reduce||!('IntersectionObserver' in window)){els.forEach(e=>e.classList.add('in'));return}
 const io=new IntersectionObserver((en,o)=>en.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in');o.unobserve(x.target)}}),{threshold:.12,rootMargin:'0px 0px -6% 0px'});
 els.forEach(e=>io.observe(e));
})();

/* animated figures: count up from 0 and stop exactly on the final figure */
(function(){
 const fmt=(n,c)=>c?n.toLocaleString('en-IN'):String(n);
 const els=[...document.querySelectorAll('.num')];
 const render=(el,p)=>{
  const pre=el.dataset.pre||'',suf=el.dataset.suf||'',c=el.dataset.comma;
  if(el.dataset.zero){el.style.opacity=p;return}
  if(el.dataset.a){el.textContent=Math.round(el.dataset.a*p)+'\u2013'+Math.round(el.dataset.b*p)+suf;return}
  el.textContent=pre+fmt(Math.round(el.dataset.to*p),c)+suf};
 const run=el=>{
  if(el.dataset.done)return;el.dataset.done=1;
  if(reduce){render(el,1);return}
  const t0=performance.now(),D=2200;
  (function step(t){const k=Math.min((t-t0)/D,1),e=1-Math.pow(1-k,4);render(el,e);if(k<1)requestAnimationFrame(step);else render(el,1)})(t0)};
 if(!reduce)els.forEach(el=>render(el,0));
 const io=new IntersectionObserver((en,o)=>en.forEach(x=>{if(x.isIntersecting){run(x.target);o.unobserve(x.target)}}),{threshold:.35});
 els.forEach(el=>io.observe(el));
})();

/* published notices (Updates) */
(async function(){
 let list=[];
 try{const r=await fetch('/api/notices');list=await r.json()}catch(e){}
 if(!Array.isArray(list)||!list.length)return;
 const ul=$('ulink');if(ul)ul.hidden=false;
 const box=$('ulist');if(!box)return;
 const fmt=i=>new Date(i).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
 const sz=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
 list.forEach(n=>{
  const row=mk('article','ni'),t=mk('time',null,fmt(n.createdAt));t.dateTime=n.createdAt;
  const body=mk('div');body.appendChild(mk('h3',null,n.title));
  if(n.message)body.appendChild(mk('p',null,n.message));
  row.append(t,body);
  if(n.pdf){const a=mk('div','acts'),d=mk('a','btn sm','Download PDF ('+sz(n.pdf.size)+')');d.href='/files/'+n.pdf.id;d.setAttribute('download',n.pdf.name);
   const v=mk('a','btn sm o','View');v.href='/files/'+n.pdf.id+'?view=1';v.target='_blank';v.rel='noopener';a.append(d,v);row.appendChild(a)}
  box.appendChild(row)});
 $('updates').hidden=false;
})();

/* contact links (email, WhatsApp, social) managed from the admin Settings */
window.loadSite=async function(){
 let c={};try{c=await (await fetch('/api/site')).json()}catch(e){}
 const em=c.email||'shreyas@talentprogress.in';
 document.querySelectorAll('.js-mail').forEach(a=>{a.href='mailto:'+em;const t=a.querySelector('.t');(t||a).textContent=em});
 const num=String(c.whatsapp||'').replace(/\D/g,''),li=/^https:\/\/([a-z0-9-]+\.)?linkedin\.com\//i.test(c.linkedin||'')?c.linkedin:'';
 const wl=num?'https://wa.me/'+num+'?text='+encodeURIComponent('Hello Talent Progress, I would like to know more about your HR services.'):'';
 const xl=/^https:\/\/([a-z0-9-]+\.)?(x|twitter)\.com\//i.test(c.x||'')?c.x:'',ig=/^https:\/\/([a-z0-9-]+\.)?instagram\.com\//i.test(c.instagram||'')?c.instagram:'';
 [['wa',wl],['cwa',wl],['fwa',wl],['cli',li],['fli',li],['cx',xl],['fx',xl],['cig',ig],['fig',ig]].forEach(([id,h])=>{const a=$(id);if(!a)return;a.hidden=!h;if(h)a.href=h});
};
loadSite();

/* careers: search, browse dropdowns, apply */
if($('jbar')){
const dlg=$('ap');let applyJob=null;
function openApply(j){applyJob=j||null;$('apt').textContent=j?'Apply: '+j.title:'Share your resume';$('aps').textContent='';$('aps').className='dst';$('apb').disabled=false;dlg.showModal()}
const chev='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
const JS={jobs:[],meta:{industries:[],functions:[]},q:'',loc:'',cat:null,open:null};
const TABS=[['industry','Browse jobs by Industry'],['function','Browse jobs by Function'],['location','Browse jobs by Location'],['popular','Browse popular jobs']];
const norm=s=>String(s||'').trim().toLowerCase();
function visible(skip){
 return JS.jobs.filter(j=>{
  const q=norm(JS.q);if(q&&!norm([j.title,j.description,j.industry,j.function,j.type].join(' ')).includes(q))return false;
  const l=norm(JS.loc);if(l&&!norm(j.location).includes(l))return false;
  const c=JS.cat;if(c&&skip!==true){
   if(c.kind==='industry'&&j.industry!==c.value)return false;
   if(c.kind==='function'&&j.function!==c.value)return false;
   if(c.kind==='location'&&norm(j.location)!==norm(c.value))return false;
   if(c.kind==='popular'&&j.id!==c.id)return false}
  return true})}
function renderTabs(){
 const t=$('jtabs');t.innerHTML='';
 TABS.forEach(([k,label])=>{const b=mk('button','jt');b.type='button';b.setAttribute('aria-expanded',JS.open===k);b.innerHTML=label+' '+chev;
  b.onclick=e=>{e.stopPropagation();JS.open=JS.open===k?null:k;renderTabs();renderPanel()};t.appendChild(b)})}
function renderPanel(){
 const p=$('jpanel'),k=JS.open;p.hidden=!k;if(!k)return;p.innerHTML='';
 let items=[];
 if(k==='industry')items=JS.meta.industries.map(v=>[v,JS.jobs.filter(j=>j.industry===v).length,{kind:'industry',value:v}]);
 if(k==='function')items=JS.meta.functions.map(v=>[v,JS.jobs.filter(j=>j.function===v).length,{kind:'function',value:v}]);
 if(k==='location'){const seen={};JS.jobs.forEach(j=>{const v=(j.location||'').trim();if(v)seen[norm(v)]=seen[norm(v)]||[v,0,{kind:'location',value:v}],seen[norm(v)][1]++});items=Object.values(seen).sort((a,b)=>a[0].localeCompare(b[0]))}
 if(k==='popular')items=JS.jobs.filter(j=>j.popular).map(j=>[j.title,null,{kind:'popular',value:j.title,id:j.id}]);
 if(!items.length){p.appendChild(mk('p','none',k==='popular'?'No popular jobs are highlighted right now.':'No locations are listed yet.'));return}
 items.forEach(([label,n,cat])=>{const b=mk('button',n===0?'z':'');b.type='button';b.appendChild(document.createTextNode(label));if(n!==null)b.appendChild(mk('i',null,n));
  b.onclick=()=>{JS.cat=cat;JS.open=null;renderTabs();renderPanel();renderJobs();$('jobs').scrollIntoView({behavior:reduce?'auto':'smooth',block:'nearest'})};p.appendChild(b)})}
const KL={industry:'Industry',function:'Function',location:'Location',popular:'Popular'};
function renderJobs(){
 const box=$('jobs'),act=$('jactive');box.innerHTML='';act.innerHTML='';
 const chip=(txt,fn)=>{const c=mk('span','chip',txt),x=mk('button',null,'\u00d7');x.type='button';x.setAttribute('aria-label','Remove filter '+txt);x.onclick=fn;c.appendChild(x);act.appendChild(c)};
 if(JS.cat)chip(KL[JS.cat.kind]+': '+JS.cat.value,()=>{JS.cat=null;renderJobs()});
 if(JS.q.trim())chip('Title: '+JS.q.trim(),()=>{JS.q='';$('jq').value='';renderJobs()});
 if(JS.loc.trim())chip('Location: '+JS.loc.trim(),()=>{JS.loc='';$('jlq').value='';renderJobs()});
 const list=visible();
 if(JS.jobs.length)act.appendChild(mk('span','cnt',list.length+(list.length===1?' opening':' openings')));
 if(!JS.jobs.length){box.appendChild(mk('p','empty','No openings are listed right now. You can still share your resume and we will keep it for upcoming roles.'));return}
 if(!list.length){const p=mk('p','empty','No openings match your search. ');const c=mk('button',null,'Clear all filters');c.type='button';c.onclick=()=>{JS.q=JS.loc='';JS.cat=null;$('jq').value=$('jlq').value='';renderJobs()};p.appendChild(c);box.appendChild(p);return}
 list.forEach(j=>{
  const row=mk('article','ni'),body=mk('div');body.appendChild(mk('h3',null,j.title));
  const tags=mk('div');[j.type,j.industry,j.function].filter(Boolean).forEach(t=>tags.appendChild(mk('span','jtag',t)));body.appendChild(tags);
  if(j.location)body.appendChild(mk('div','jmeta',j.location));
  if(j.description)body.appendChild(mk('p',null,j.description));
  const b=mk('button','btn sm','Apply');b.type='button';b.onclick=()=>openApply(j);
  row.append(body,b);box.appendChild(row)})}
$('jbar').addEventListener('submit',e=>{e.preventDefault();JS.q=$('jq').value;JS.loc=$('jlq').value;JS.open=null;renderTabs();renderPanel();renderJobs()});
['jq','jlq'].forEach(i=>$(i).addEventListener('input',()=>{JS.q=$('jq').value;JS.loc=$('jlq').value;renderJobs()}));
document.addEventListener('click',e=>{if(JS.open&&!e.target.closest('#jtabs,#jpanel')){JS.open=null;renderTabs();renderPanel()}});
window.loadJobs=async function(){
 try{JS.meta=await (await fetch('/api/job-meta')).json()}catch(e){}
 let jobs=[];try{jobs=await (await fetch('/api/jobs')).json()}catch(e){}
 JS.jobs=Array.isArray(jobs)?jobs:[];renderTabs();renderPanel();renderJobs();
};
$('genapply').onclick=()=>openApply(null);$('apx').onclick=()=>dlg.close();
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
const b64=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]);r.onerror=rej;r.readAsDataURL(f)});
$('apf').addEventListener('submit',async ev=>{
 ev.preventDefault();const s=$('aps'),b=$('apb'),f=$('apr').files[0];
 const bad=m=>{s.className='dst er';s.textContent=m};
 if(!$('apn').value.trim()||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($('ape').value))return bad('Enter your name and a valid email.');
 if(!f)return bad('Please choose your resume file.');
 if(!/\.(pdf|docx?)$/i.test(f.name))return bad('Resume must be a PDF, DOC or DOCX file.');
 if(f.size>5*1024*1024)return bad('Resume is larger than 5 MB. Please compress it.');
 b.disabled=true;s.className='dst';s.textContent='Sending…';
 try{const r=await fetch('/api/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   name:$('apn').value,email:$('ape').value,phone:$('app').value,note:$('apm').value,jobId:applyJob?applyJob.id:null,website:$('apw').value,
   resume:{name:f.name,data:await b64(f)}})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not send your resume.');
  $('apf').reset();s.className='dst ok';s.textContent='Thank you! Your resume has been received.';setTimeout(()=>dlg.close(),2200);
 }catch(e){bad(e.message||'Could not send. Please try again.');b.disabled=false}
});

loadJobs();
}

if($('f')){
/* contact form */
$('f').addEventListener('submit',async function(ev){
 ev.preventDefault();const s=$('s'),b=$('b');
 const body={name:$('n').value,email:$('e').value,phone:$('p').value,message:$('m').value,website:$('w').value};
 if(!body.name.trim()||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)||body.message.trim().length<5){s.className='st er';s.textContent='Enter your name, a valid email and a short message.';return}
 b.disabled=true;s.className='st';s.textContent='Sending…';
 try{const r=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not send your message.');
  this.reset();s.className='st ok';s.textContent='Message sent. I’ll reply within a couple of working days.';
 }catch(e){s.className='st er';s.textContent=e.message||'Could not send your message. Try again or email directly.'}
 b.disabled=false;});

}

/* WhatsApp updates popup (bottom-right, all public pages) */
(function(){
 var LINK='https://chat.whatsapp.com/EvEHpbeGpQc8rCQ9VNXZHk',KEY='tp_wa_popup_closed',DAYS=7,DELAY=3500;
 try{var t=+localStorage.getItem(KEY);if(t&&Date.now()-t<DAYS*864e5)return}catch(e){}
 var el=document.createElement('aside');
 el.className='wp';el.setAttribute('aria-label','Join our WhatsApp updates group');el.hidden=true;
 el.innerHTML='<button class="wp-x" type="button" aria-label="Close">&times;</button>'+
  '<div class="wp-h"><span class="wp-i"><svg viewBox="0 0 24 24" width="22" height="22" fill="#fff" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.78h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88M20.46 3.49A11.8 11.8 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.9 11.9 0 0 0 5.68 1.45c6.56 0 11.9-5.34 11.9-11.89 0-3.18-1.24-6.17-3.48-8.42"/></svg></span><div><strong>Get HR updates on WhatsApp</strong><span>Join our group for notices, hiring insights and policy updates.</span></div></div>'+
  '<div class="wp-b"><a class="wp-go" href="'+LINK+'" target="_blank" rel="noopener">Join the WhatsApp group</a>'+
  '<img class="wp-qr" src="/img/wa-group-qr.svg" alt="QR code to join the WhatsApp group" width="84" height="84" loading="lazy"></div>';
 function close(){el.classList.remove('on');setTimeout(function(){el.hidden=true},300);try{localStorage.setItem(KEY,String(Date.now()))}catch(e){}}
 function show(){document.body.appendChild(el);el.hidden=false;requestAnimationFrame(function(){requestAnimationFrame(function(){el.classList.add('on')})});
  el.querySelector('.wp-x').addEventListener('click',close);
  el.querySelector('.wp-go').addEventListener('click',function(){try{localStorage.setItem(KEY,String(Date.now()))}catch(e){}});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&el.classList.contains('on'))close()})}
 setTimeout(show,DELAY);
})();

/* Fixed WhatsApp logo (bottom-right, all public pages) */
(function(){
 var LINK='https://chat.whatsapp.com/EvEHpbeGpQc8rCQ9VNXZHk';
 var a=document.createElement('a');a.className='wpf';a.href=LINK;a.target='_blank';a.rel='noopener';
 a.setAttribute('aria-label','Join our WhatsApp channel');
 a.innerHTML='<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false"><defs><linearGradient id="wpfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#62DA5E"/><stop offset="1" stop-color="#15902B"/></linearGradient></defs><path d="M32 2.5C16.3 2.5 3.5 14.8 3.5 30c0 5.1 1.5 9.9 4 14L3 61l17.4-4.6C24 58 28 59 32 59c15.700 0 28.500-12.300 28.500-29S47.700 2.500 32 2.500z" fill="#fff" stroke="#D9D9D9" stroke-width="1"/><path d="M32 8C19.100 8 8.800 18 8.800 30c0 4.200 1.200 8.100 3.300 11.400L8.500 53.800l12.200-3.300C24.200 52.200 28 53 32 53c12.900 0 23.200-10 23.200-23S44.900 8 32 8z" fill="url(#wpfg)"/><g transform="translate(17.6 15.6) scale(1.25)"><path fill="#fff" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></g></svg><span class="wpf-t">Join our WhatsApp channel</span>';
 function add(){document.body.appendChild(a)}
 if(document.body)add();else document.addEventListener('DOMContentLoaded',add);
})();
