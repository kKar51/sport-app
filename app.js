(function(){
'use strict';

/* ---------- elements ---------- */
var view=document.getElementById('view');
var statusEl=document.getElementById('status');
var titleEl=document.getElementById('cycle-title');
var subEl=document.getElementById('cycle-sub');
var stripEl=document.getElementById('strip');
var tabsEl=document.getElementById('tabs');
var gearEl=document.getElementById('gear');

/* ---------- helpers ---------- */
function pad(n){ return String(n).padStart(2,'0'); }
function ymd(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function parseYmd(s){ var p=s.split('-').map(Number); return new Date(p[0],p[1]-1,p[2]); }
function addDays(s,n){ var d=parseYmd(s); d.setDate(d.getDate()+n); return ymd(d); }
function addMonths(s,n){ var d=parseYmd(s),day=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+n); d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate())); return ymd(d); }
function daysBetween(a,b){ return Math.round((parseYmd(b)-parseYmd(a))/864e5); }
function isoDow(s){ var g=parseYmd(s).getDay(); return g===0?7:g; }
function monday(s){ return addDays(s,1-isoDow(s)); }
function todayStr(){ return ymd(new Date()); }
var fmtDayI=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'short'});
var fmtShortI=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'});
var fmtLongI=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'});
var fmtMonthI=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'});
var fmtDateI=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
function fmtDay(s){ var t=fmtDayI.format(parseYmd(s)); return t.charAt(0).toUpperCase()+t.slice(1); }
function fmtShort(s){ return fmtShortI.format(parseYmd(s)); }
function fmtLong(s){ return fmtLongI.format(parseYmd(s)); }
function fmtWhen(ms){ var d=new Date(ms), hm=pad(d.getHours())+':'+pad(d.getMinutes()); return ymd(d)===todayStr()?hm:fmtShortI.format(d)+' '+hm; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function num(v){ if(v==null) return null; var t=String(v).replace(/\s/g,'').replace(',','.'); if(t==='') return null; var n=Number(t); return isFinite(n)?n:null; }
function thousands(v){ return v==null?'—':Math.round(v).toLocaleString('ru-RU'); }
function int(v){ var n=num(v); return n==null?null:Math.round(n); }
function fmtN(n){ if(n==null||n==='') return ''; return String(Math.round(n*100)/100).replace('.',','); }
function signed(n,unit){ if(n==null) return '—'; var r=Math.round(n*10)/10; return (r>0?'+':r<0?'−':'')+fmtN(Math.abs(r))+(unit?' '+unit:''); }
function dash(s){ return String(s).replace('-','–'); }
function range(reps){ var m=String(reps).match(/(\d+)\D+(\d+)/); if(m) return [+m[1],+m[2]]; var n=parseInt(reps,10)||0; return [n,n]; }
function plural(n,a,b,c){ var m10=n%10,m100=n%100; if(m10===1&&m100!==11) return a; if(m10>=2&&m10<=4&&(m100<12||m100>14)) return b; return c; }

/* ---------- local store + GitHub sync ---------- */
var LS_KEY='sport-journal.v1';
var UPGRADE_BACKUP_KEY='sport-journal.backup.before-night-v1';
var DAILY_BACKUP_KEY='sport-journal.backup.before-daily-v1';
var backupError='';
function backupBeforeUpgrade(){
  try{ var raw=localStorage.getItem(LS_KEY); if(raw&&!localStorage.getItem(UPGRADE_BACKUP_KEY)) localStorage.setItem(UPGRADE_BACKUP_KEY,raw);if(raw&&!localStorage.getItem(DAILY_BACKUP_KEY))localStorage.setItem(DAILY_BACKUP_KEY,raw); }
  catch(e){ backupError='Не удалось создать дополнительную копию на телефоне. Скачай копию данных в настройках.'; }
}
var DEFAULT_CFG={owner:'kKar51',repo:'sport',branch:'main',token:''};
var DATA_RE=/^(program\.json|workouts\/\d{4}-\d{2}-\d{2}\.json|body\/\d{4}-\d{2}\.json|food\/\d{4}-\d{2}\.json|food\/estimates\/\d{4}-\d{2}\.json|health\/\d{4}-\d{2}-\d{2}\.json|health\/auto\/\d{4}-\d{2}-\d{2}\.txt)$/;
var Store={cfg:Object.assign({},DEFAULT_CFG),files:{},pending:{},dailyDrafts:{},lastSync:0,lastPull:0,state:'idle',err:'',q:Promise.resolve(),timer:null,persistTimer:null,localErr:''};

function persist(){
  clearTimeout(Store.persistTimer);
  try{ var snapshot={cfg:Store.cfg,files:Store.files,pending:Store.pending,lastSync:Store.lastSync}; if(Object.keys(Store.dailyDrafts).length) snapshot.dailyDrafts=Store.dailyDrafts; localStorage.setItem(LS_KEY,JSON.stringify(snapshot)); Store.localErr=''; }
  catch(e){ Store.localErr='Телефон не дал сохранить записи локально'; }
}
function persistSoon(){ clearTimeout(Store.persistTimer); Store.persistTimer=setTimeout(persist,250); }
function restore(){
  try{
    var raw=localStorage.getItem(LS_KEY); if(!raw) return;
    var o=JSON.parse(raw);
    Store.cfg=Object.assign({},DEFAULT_CFG,o.cfg||{});
    Store.files=o.files||{}; Store.pending=o.pending||{}; Store.lastSync=o.lastSync||0;
    Store.dailyDrafts=o.dailyDrafts&&typeof o.dailyDrafts==='object'&&!Array.isArray(o.dailyDrafts)?o.dailyDrafts:{};
  }catch(e){}
}
function pendingCount(){ return Object.keys(Store.pending).length; }
function hasToken(){ return !!(Store.cfg.token && Store.cfg.token.trim()); }

var API='https://api.github.com';
function repoBase(){ return '/repos/'+encodeURIComponent(Store.cfg.owner.trim())+'/'+encodeURIComponent(Store.cfg.repo.trim()); }
function branch(){ return (Store.cfg.branch||'main').trim()||'main'; }
function encPath(p){ return p.split('/').map(encodeURIComponent).join('/'); }
function gh(method,path,body){
  var h={'Accept':'application/vnd.github+json','Authorization':'Bearer '+Store.cfg.token.trim(),'X-GitHub-Api-Version':'2022-11-28'};
  if(body) h['Content-Type']='application/json';
  return fetch(API+path,{method:method,headers:h,cache:'no-store',keepalive:!!body&&document.visibilityState==='hidden',body:body?JSON.stringify(body):undefined})
    .catch(function(){ var e=new Error('net'); e.kind='net'; throw e; });
}
function httpErr(res){ var e=new Error('http '+res.status); e.kind='http'; e.status=res.status; e.rate=res.headers.get('x-ratelimit-remaining')==='0'; return e; }
function errText(e){
  if(!e) return '';
  if(e.kind==='conflict') return 'В GitHub есть другая версия файла. Обе версии сохранены: скачай копию из настроек для сравнения';
  if(e.kind==='net') return 'Нет сети. Записи в телефоне, отправятся позже';
  switch(e.status){
    case 401: return 'Токен не подходит или истёк';
    case 403: return e.rate?'GitHub временно ограничил запросы':'У токена нет права записи';
    case 404: return 'Репозиторий не найден или токен не даёт к нему доступа';
    case 409: return 'Репозиторий пуст';
    case 422: return 'GitHub отклонил запись';
    default: return 'Ошибка GitHub '+(e.status||'');
  }
}
function b64enc(str){ var bytes=new TextEncoder().encode(str),bin=''; for(var i=0;i<bytes.length;i+=0x8000) bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000)); return btoa(bin); }
function b64dec(b64){ var bin=atob(String(b64).replace(/\s/g,'')),bytes=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i); return new TextDecoder().decode(bytes); }
function serialize(data){ return JSON.stringify(data,null,2)+'\n'; }
function msgFor(p){
  if(p==='program.json') return 'Программа';
  var m=p.match(/^workouts\/(.+)\.json$/); if(m) return 'Тренировка '+m[1];
  m=p.match(/^body\/(.+)\.json$/); if(m) return 'Вес и талия '+m[1];
  m=p.match(/^food\/(.+)\.json$/); if(m) return 'Питание '+m[1];
  m=p.match(/^health\/(.+)\.json$/); if(m) return 'Сон и шаги '+m[1];
  return 'Обновление';
}

function setState(s,e){ Store.state=s; Store.err=e?errText(e):''; paintSync(); }
function paintSync(){
  var n=pendingCount(),t='',cls='status';
  if(Store.localErr){ t=Store.localErr; cls+=' err'; }
  else if(!hasToken()){ t=n?'Только в телефоне: '+n:'GitHub не подключён'; cls+=' warn'; }
  else if(Store.state==='pushing') t='Отправляю…';
  else if(Store.state==='pulling') t='Обновляю…';
  else if(Store.state==='error'){ t=Store.err+(n?' · ждут: '+n:''); cls+=' err'; }
  else if(n) t='Ждёт отправки: '+n;
  else if(Store.lastSync) t='В GitHub · '+fmtWhen(Store.lastSync);
  statusEl.textContent=t; statusEl.className=cls;
}
function enqueue(fn){
  Store.q=Store.q.then(fn).catch(function(e){
    setState('error',e);
    if(S.tab==='settings') soft();
    if(e&&(e.kind==='net'||e.rate)) schedulePush(60000);
  });
  return Store.q;
}
function schedulePush(ms){ clearTimeout(Store.timer); Store.timer=setTimeout(function(){ enqueue(pushAll); },ms==null?15000:ms); }
function syncNow(){ clearTimeout(Store.timer); return enqueue(function(){ return pull().then(pushAll); }); }
function touchPath(path){
  if(SportReviews.isPath(path)) return;
  var f=Store.files[path]; if(!f) return;
  f.data.updatedAt=new Date().toISOString();
  Store.pending[path]=1; persistSoon(); paintSync();
  if(hasToken()) schedulePush();
}

async function putFile(path,text,sha){
  var url=repoBase()+'/contents/'+encPath(path);
  var body={message:msgFor(path),content:b64enc(text),branch:branch()};
  if(sha) body.sha=sha;
  var res=await gh('PUT',url,body);
  if(res.status===409||res.status===422){
    var cur=await gh('GET',url+'?ref='+encodeURIComponent(branch()));
    if(cur.ok){ var cj=await cur.json(); if(cj.content&&b64dec(cj.content)===text) return cj.sha; }
    else if(cur.status!==404) throw httpErr(cur);
    var conflict=new Error('Remote file changed'); conflict.kind='conflict'; throw conflict;
  }
  if(!res.ok) throw httpErr(res);
  var j=await res.json();
  return j.content&&j.content.sha;
}
async function pushAll(){
  if(!hasToken()||!pendingCount()){ if(Store.state!=='error') paintSync(); return; }
  setState('pushing');
  var paths=Object.keys(Store.pending).filter(function(p){return !SportReviews.isPath(p);});
  for(var i=0;i<paths.length;i++){
    var p=paths[i],f=Store.files[p];
    if(!f){ delete Store.pending[p]; continue; }
    var text=serialize(f.data);
    var sha=await putFile(p,text,f.sha);
    if(sha) f.sha=sha;
    if(serialize(f.data)===text) delete Store.pending[p];
    persist();
  }
  Store.lastSync=Date.now(); persist(); setState('ok');
  if(S.tab==='settings') soft();
}
async function pull(){
  if(!hasToken()) return;
  setState('pulling');
  var res=await gh('GET',repoBase()+'/git/trees/'+encodeURIComponent(branch())+'?recursive=1');
  var remote={};
  if(res.status===409){ /* empty repository */ }
  else if(!res.ok) throw httpErr(res);
  else { var j=await res.json(); (j.tree||[]).forEach(function(t){ if(t.type==='blob'&&(DATA_RE.test(t.path)||SportReviews.isPath(t.path))) remote[t.path]=t.sha; }); }
  var paths=Object.keys(remote);
  for(var i=0;i<paths.length;i++){
    var p=paths[i],sha=remote[p],f=Store.files[p];
    if(Store.pending[p]) continue;
    if(f&&f.sha===sha) continue;
    var b=await gh('GET',repoBase()+'/git/blobs/'+sha);
    if(!b.ok) throw httpErr(b);
    var bj=await b.json(),data;
    // The iPhone shortcut uploads its plain SPORT_HEALTH_V1 text; the journal only reads it.
    try{ data=SportReviews.isPath(p)?SportReviews.decode(b64dec(bj.content)):/\.txt$/.test(p)?{format:'sport-health.auto.text',text:b64dec(bj.content)}:JSON.parse(b64dec(bj.content)); }catch(e){ continue; }
    // An input event may have changed this file while the blob was downloading.
    if(Store.pending[p]||Store.files[p]!==f) continue;
    Store.files[p]={sha:sha,data:data};
  }
  Object.keys(Store.files).forEach(function(p){ if(!remote[p]&&!Store.pending[p]&&Store.files[p].sha) delete Store.files[p]; });
  Store.lastPull=Date.now(); Store.lastSync=Date.now();
  persist(); rebuild(); setState('ok'); soft();
}

/* ---------- app state ---------- */
var S={program:null,workouts:{},body:{},food:{},health:{},tab:'overview',date:todayStr(),exSel:null,showMeasure:false,swapOpen:null,calendarMonth:null,returnTab:'overview',healthText:'',healthPreview:null,healthPreviewText:'',healthError:'',healthNotice:null,healthReadSequence:0,healthAuto:{},estimates:{},statsRange:'cycle',statsDaily:'sleep',dailyMessage:{},progress:{kind:'weights',period:30,returnTab:'overview',returnDate:todayStr(),selected:null},strengthPeriod:90,strengthSelected:null};
var TYPES=[['A','Верх A'],['L','Ноги'],['B','Верх B'],['run','Бег'],['rest','Отдых']];

function rebuild(){
  S.program=null; S.workouts={}; S.body={}; S.food={}; S.health={}; S.healthAuto={}; S.estimates={};
  Object.keys(Store.files).forEach(function(p){
    if(SportReviews.isPath(p)) return;
    var d=Store.files[p].data;
    if(p==='program.json') S.program=d;
    else if(p.indexOf('workouts/')===0) S.workouts[p.slice(9,-5)]=d;
    else if(p.indexOf('body/')===0) S.body[p.slice(5,-5)]=d;
    else if(p.indexOf('food/estimates/')===0) S.estimates[p.slice(15,-5)]=d;
    else if(p.indexOf('food/')===0) S.food[p.slice(5,-5)]=d;
    else if(p.indexOf('health/auto/')===0) S.healthAuto[p.slice(12,-4)]=autoHealth(d,p.slice(12,-4));
    else if(p.indexOf('health/')===0) S.health[p.slice(7,-5)]=d;
  });
}
function ensureFile(path,init){ if(!Store.files[path]) Store.files[path]={sha:null,data:init}; return Store.files[path].data; }

/* ---------- program logic ---------- */
function P(){ return S.program; }
function weekOf(d){ var p=P(); if(!p) return 1; return Math.floor(daysBetween(p.start,d)/7)+1; }
function phaseOf(w){
  var p=P();
  if(w<1) return {key:'pre',name:'До старта',hint:'Цикл начинается '+fmtLong(p.start)+'. Вес и пробежки можно записывать уже сейчас.'};
  if(w>p.weeks) return {key:'post',name:'Цикл завершён',hint:'Время итогов: фото, замеры и план следующего цикла.'};
  for(var i=0;i<p.phases.length;i++){ var ph=p.phases[i]; if(w>=ph.from&&w<=ph.to) return ph; }
  return {key:'main',name:'',hint:''};
}
function plannedSets(ex,w){
  var k=phaseOf(w).key;
  if(k==='intro'||k==='pre') return Math.min(ex.sets,2);
  if(k==='deload') return Math.max(1,Math.ceil(ex.sets/2));
  return ex.sets;
}
function plannedType(d){ var p=P(); return (p&&p.schedule&&p.schedule[String(isoDow(d))])||'rest'; }
// Days of a finished cycle keep their meaning: its "map" turns old session keys into the ones that hold those exercises now.
function typeOf(d){ var w=S.workouts[d],t=(w&&w.type)||plannedType(d),m=pastMap(d); return m&&m[t]&&P().sessions[m[t]]?m[t]:t; }
// For counting only: a recorded day without sets but with a run is a run day. The workout screen keeps typeOf, so a gym session can still be started there.
function doneType(d){ var w=S.workouts[d]; return w&&SportStats.recorded(w)&&SportStats.dayStatus(d,w,typeOf(d),d).kind==='run'?'run':typeOf(d); }
function pastMap(d){ var p=P(),best=null; if(!p||!p.start||d>=p.start) return null; ((p.past)||[]).forEach(function(c){ if(c.start&&c.start<=d&&(!best||c.start>best.start)) best=c; }); return best&&best.map; }
// Every training session in the program (calisthenics A/L/B, gym GA/GL/GB…), without run and rest.
function sessionKeys(){ var p=P(); if(!p||!p.sessions) return []; return Object.keys(p.sessions).filter(function(k){ var s=p.sessions[k]; return k!=='run'&&k!=='rest'&&s&&s.items&&s.items.length; }); }
function isGymType(t){ return sessionKeys().indexOf(t)>=0; }
// Programs group sessions so a day can be switched between them; without "programs" every session is one group.
function programs(){ var p=P(); return (p&&p.programs&&p.programs.length)?p.programs:[{key:'all',title:'',sessions:sessionKeys()}]; }
function progOf(t){ var ps=programs(); for(var i=0;i<ps.length;i++) if(ps[i].sessions.indexOf(t)>=0) return ps[i]; return null; }
function typeTitle(t){ var p=P(); if(p&&p.sessions&&p.sessions[t]) return p.sessions[t].title; for(var i=0;i<TYPES.length;i++) if(TYPES[i][0]===t) return TYPES[i][1]; return t; }
function allExercises(){ var p=P(),out=[]; if(!p) return out; sessionKeys().forEach(function(k){ var s=p.sessions[k]; if(s) s.items.forEach(function(ex){ out.push({ex:ex,ses:k}); }); }); return out; }
// An alternative inherits sets, reps, rest and superset from its slot; its own fields win.
function effEx(slot,choice){
  if(!choice||choice===slot.id) return slot;
  var a=(slot.alts||[]).filter(function(x){ return x.id===choice; })[0];
  // An exercise from another program keeps its own sets, reps and units; it fills the slot for that day only.
  if(!a){ var x=findEx(choice); if(!x||x.id!==choice) return slot; var c=Object.assign({},x); c.slot=slot.id; c.slotName=slot.name; c.isAlt=true; c.cross=true; c.alts=slot.alts; return c; }
  var e=Object.assign({},slot,{inc:0,incText:'',unit:undefined,noWeight:false,bw:false,perSide:false,cue:'',start:null,repsUnit:undefined},a);
  e.slot=slot.id; e.slotName=slot.name; e.isAlt=true; e.alts=slot.alts;
  return e;
}
function findEx(id){
  var a=allExercises(),i,j;
  for(i=0;i<a.length;i++) if(a[i].ex.id===id) return a[i].ex;
  for(i=0;i<a.length;i++){ var al=a[i].ex.alts||[]; for(j=0;j<al.length;j++) if(al[j].id===id) return effEx(a[i].ex,id); }
  // Exercises of finished cycles keep their names, units and history.
  var ps=pastSlots();
  for(i=0;i<ps.length;i++) if(ps[i].ex.id===id) return ps[i].ex;
  for(i=0;i<ps.length;i++){ var pa=ps[i].ex.alts||[]; for(j=0;j<pa.length;j++) if(pa[j].id===id) return effEx(ps[i].ex,id); }
  return null;
}
function pastSlots(){ var p=P(),out=[]; ((p&&p.past)||[]).forEach(function(c){ ['A','L','B'].forEach(function(k){ var s=c.sessions&&c.sessions[k]; if(s) s.items.forEach(function(ex){ out.push({ex:ex,cycle:c.title||'Прошлый цикл'}); }); }); }); return out; }
// Which exercise fills a slot on a date: the day's own choice, else the last choice made before it.
function slotChoice(slot,d){
  var wo=S.workouts[d];
  if(wo&&wo.swaps&&wo.swaps[slot.id]) return wo.swaps[slot.id];
  var ds=sortedDates(true);
  // Only the slot's own steps are remembered; a swap from another program stays on its day.
  for(var i=0;i<ds.length;i++){ var dd=ds[i]; if(dd>=d) continue; var w=S.workouts[dd],c=w&&w.swaps&&w.swaps[slot.id]; if(c&&(c===slot.id||(slot.alts||[]).some(function(x){ return x.id===c; }))) return c; }
  return slot.id;
}
function repsWord(ex){ return ex.repsUnit==='с'?'секунд':'повторов'; }
function filled(rows){ return (rows||[]).filter(function(r){ return r&&r.r!=null&&r.r>0; }); }
function sortedDates(desc){ var k=Object.keys(S.workouts).sort(); return desc?k.reverse():k; }
function lastSession(exId,before){
  var ds=sortedDates(true);
  for(var i=0;i<ds.length;i++){ var d=ds[i]; if(d>=before) continue; var w=S.workouts[d]; var rows=filled(w.sets&&w.sets[exId]); if(rows.length) return {date:d,rows:rows}; }
  return null;
}
function maxW(rows){ var m=null; rows.forEach(function(r){ if(r.w!=null&&(m==null||r.w>m)) m=r.w; }); return m; }
function setTxt(ex,r){ if(ex.noWeight) return r.r+(ex.repsUnit?' '+ex.repsUnit:''); if(r.w==null||r.w===0) return r.r+(ex.bw?' повт.':''); return (ex.bw?'+':'')+fmtN(r.w)+'×'+r.r; }
// Top of the range in every working set: sets at the session's top weight, so warm-ups never count and never push a work set out.
function reachedTop(ex,last){
  var hi=range(ex.reps)[1],planned=plannedSets(ex,weekOf(last.date)),lw=maxW(last.rows);
  var work=(ex.noWeight||!lw)?last.rows:last.rows.filter(function(r){ return r.w===lw; });
  return work.length>=planned&&work.every(function(r){ return r.r>=hi; });
}
function hintFor(ex,d,last){
  var w=weekOf(d),ph=phaseOf(w).key,hi=range(ex.reps)[1];
  var res={last:'',advice:'',cls:''};
  if(last) res.last='Прошлый раз, '+fmtShort(last.date)+': '+last.rows.map(function(r){ return setTxt(ex,r); }).join(' · ');
  if(ex.start&&(ph==='intro'||ph==='pre')){ var i=Math.max(0,Math.min(ex.start.length-1,(w<1?1:w)-1)); res.advice='План недели: '+ex.start[i]; return res; }
  if(ph==='deload'){ res.advice='Разгрузка: вес как обычно, подходов меньше'; return res; }
  if(!last){ res.advice=ex.bw?'Свой вес: на '+hi+' повторах оставь 2–3 в запасе':ex.noWeight?'Делай так, чтобы на '+hi+' '+repsWord(ex)+' оставалось 2–3 в запасе':'Подбери вес: на '+hi+' повторах должно оставаться 2–3 в запасе'; return res; }
  var top=reachedTop(ex,last),lw=maxW(last.rows);
  if(top){
    res.cls='up';
    if(ex.noWeight||(ex.bw&&!lw)) res.advice='Пора усложнить: '+ex.incText;
    else if(ex.inc>0&&lw!=null) res.advice='Пора прибавить: '+fmtN(lw+ex.inc)+' '+(ex.unit||'кг');
    else res.advice='Пора прибавить: '+ex.incText;
  } else {
    res.cls='hold';
    res.advice=(lw&&!ex.noWeight)?'Держи '+fmtN(lw)+' '+(ex.unit||'кг')+', добирай до '+hi+' повторов в каждом подходе':'Добирай до '+hi+' '+repsWord(ex)+' в каждом подходе';
  }
  return res;
}
function supersetNote(items,i){
  var key=items[i].superset; if(!key) return '';
  var nums=[]; items.forEach(function(x,j){ if(x.superset===key&&j!==i) nums.push(j+1); });
  return nums.length?'Суперсет с №'+nums.join(', '):'';
}

/* ---------- data edits ---------- */
function getW(d,create){
  if(!S.workouts[d]&&create) S.workouts[d]=ensureFile('workouts/'+d+'.json',{date:d,type:plannedType(d),sets:{},run:{},note:''});
  var w=S.workouts[d]; if(w){ w.sets=w.sets||{}; w.run=w.run||{}; }
  return w;
}
function bodyManual(d,f){ var m=S.body[d.slice(0,7)]; return m&&m[f]&&typeof m[f][d]==='number'?m[f][d]:null; }
// An automatic upload that fails validation is ignored, exactly like an import that was never confirmed.
function autoHealth(d,date){
  if(!d||typeof d.text!=='string'||!window.SportHealth) return null;
  try{ var h=window.SportHealth.parse(d.text); }catch(e){ return null; }
  if(h.date!==date) return null;
  h.source=(h.source||'Apple Health')+' · автоматически'; delete h.receivedAt;
  return h;
}
function healthNumber(h,key){ var v=h&&h.format==='sport-health.day.v1'?h[key]:null; return typeof v==='number'&&isFinite(v)&&v>=0?v:null; }
// A confirmed import keeps priority over the automatic upload for the same day.
function healthRecord(d,f){
  var key=f==='steps'?'steps':f==='sleep'?'sleepHours':f;
  if(healthNumber(S.health[d],key)!=null) return S.health[d];
  return healthNumber(S.healthAuto[d],key)!=null?S.healthAuto[d]:null;
}
function healthValue(d,f){ var h=healthRecord(d,f); return h?healthNumber(h,f==='steps'?'steps':f==='sleep'?'sleepHours':f):null; }
function bodyGet(d,f){ var manual=bodyManual(d,f); return manual!=null?manual:healthValue(d,f); }
function bodySet(d,f,v){
  var key=d.slice(0,7);
  var m=S.body[key]||(S.body[key]=ensureFile('body/'+key+'.json',{weights:{},waist:{}}));
  m[f]=m[f]||{}; if(v==null) delete m[f][d]; else m[f][d]=v;
}
function bodySeries(f){
  var dates={};
  Object.keys(S.body).forEach(function(k){ var o=S.body[k][f]||{}; Object.keys(o).forEach(function(d){ if(typeof o[d]==='number') dates[d]=1; }); });
  if(f==='steps'||f==='sleep') Object.keys(S.health).concat(Object.keys(S.healthAuto)).forEach(function(d){ if(healthValue(d,f)!=null) dates[d]=1; });
  return Object.keys(dates).sort().map(function(d){ return [d,bodyGet(d,f)]; });
}
function healthProvenance(d,f){
  if(healthValue(d,f)==null) return '';
  var h=healthRecord(d,f),source=h.source||'Apple Health',received=Date.parse(h.receivedAt);
  if(bodyManual(d,f)!=null) return 'Вручную · данные часов сохранены отдельно';
  return source+(isFinite(received)?' · обновлено '+fmtWhen(received):'');
}
function paintHealthProvenance(d,f){
  var node=view.querySelector('[data-health-provenance="'+f+'"]');
  if(node){ node.textContent=healthProvenance(d,f); node.hidden=!node.textContent; }
}
function foodDay(d,create){
  var key=d.slice(0,7),m=S.food[key];
  if(!m&&create) m=S.food[key]=ensureFile('food/'+key+'.json',{days:{}});
  if(!m) return null;
  m.days=m.days||{};
  if(!m.days[d]&&create) m.days[d]={meals:{},sweets:null,supp:{}};
  var day=m.days[d]; if(day){ day.meals=day.meals||{}; day.supp=day.supp||{}; }
  return day||null;
}
function touchFood(d){ touchPath('food/'+d.slice(0,7)+'.json'); }
function lastBodyBefore(f,d){ var s=bodySeries(f).filter(function(p){ return p[0]<d; }); return s.length?s[s.length-1][1]:null; }
/* The daily form keeps an independent local draft until explicit Save. */
function sleepParts(d){ var v=bodyGet(d,'sleep'); if(v==null) return {sleepHours:'',sleepMinutes:''}; var minutes=Math.round(v*60); return {sleepHours:String(Math.floor(minutes/60)),sleepMinutes:String(minutes%60)}; }
function dailyValue(d,f){
  var draft=Store.dailyDrafts[d]; if(draft&&draft.fields&&Object.prototype.hasOwnProperty.call(draft.fields,f)) return String(draft.fields[f]);
  if(f==='sleepHours'||f==='sleepMinutes') return sleepParts(d)[f];
  var v=bodyGet(d,f); return v==null?'':fmtN(v);
}
function hasDailyDraft(d){ var draft=Store.dailyDrafts[d]; return !!(draft&&draft.dirty&&Object.keys(draft.dirty).length); }
function changeDailyDraft(f,value,input){
  if(['weights','sleepHours','sleepMinutes','steps','waist','lower'].indexOf(f)<0) return;
  var form=input&&input.closest('.daily-entry'),d=form?form.dataset.dailyDate:S.date,draft=Store.dailyDrafts[d]||(Store.dailyDrafts[d]={fields:{},base:{},dirty:{}}),field=(f==='sleepHours'||f==='sleepMinutes')?'sleep':f,baseline={};
  try{baseline=form?JSON.parse(form.dataset.dailyBase):{};}catch(e){}
  if(!draft.dirty[field]){
    draft.base[field]=Object.prototype.hasOwnProperty.call(baseline,field)?baseline[field]:bodyManual(d,field);
  }
  if(field==='sleep'){var parts=form?{sleepHours:form.querySelector('#in-sleep-hours').value,sleepMinutes:form.querySelector('#in-sleep-minutes').value}:sleepParts(d);draft.fields.sleepHours=parts.sleepHours;draft.fields.sleepMinutes=parts.sleepMinutes;}
  draft.fields[f]=value; draft.dirty[field]=true; delete S.dailyMessage[d]; persist(); paintDailyStatus();
}
function dailyStatus(d){
  if(Store.localErr) return Store.localErr;
  if(S.dailyMessage[d]) return S.dailyMessage[d];
  if(hasDailyDraft(d)) return 'Черновик сохранён на телефоне. Нажми «Сохранить», чтобы записать показатели.';
  return ['weights','sleep','steps','waist','lower'].some(function(f){return bodyGet(d,f)!=null;})?'Показаны сохранённые значения за выбранный день.':'За выбранный день ещё нет записи.';
}
function paintDailyStatus(){ var form=view.querySelector('.daily-entry'),d=form?form.dataset.dailyDate:S.date,el=document.getElementById('daily-status'),button=document.getElementById('daily-save'),cancel=document.getElementById('daily-cancel'); if(el) el.textContent=dailyStatus(d); if(button) button.disabled=!hasDailyDraft(d); if(cancel) cancel.hidden=!hasDailyDraft(d); }
function saveDaily(){
  var form=view.querySelector('.daily-entry'),d=form?form.dataset.dailyDate:S.date,draft=Store.dailyDrafts[d]; if(!draft||!draft.dirty) return;
  var changes={},failure='';
  Object.keys(draft.dirty).forEach(function(f){
    if(['weights','sleep','steps','waist','lower'].indexOf(f)<0) return;
    if(bodyManual(d,f)!==draft.base[f]){ failure='Значение уже изменилось в другой записи. Отмени черновик, чтобы увидеть свежие данные.'; return; }
    if(f==='sleep'){
      var h=String(draft.fields.sleepHours||'').trim(),m=String(draft.fields.sleepMinutes||'').trim();
      if(h===''&&m===''){ changes.sleep=null; return; }
      if((h&&!/^\d+$/.test(h))||(m&&!/^\d+$/.test(m))||Number(h)>24||Number(m)>59||Number(h)*60+Number(m)>1440){ failure='Сон: часы от 0 до 24, минуты от 0 до 59. Общая длительность — не больше 24 часов.'; return; }
      changes.sleep=(Number(h)*60+Number(m))/60; return;
    }
    var text=String(draft.fields[f]==null?'':draft.fields[f]).replace(/\s/g,'');
    if(text===''){ changes[f]=null; return; }
    if(!(f==='steps'?/^\d+$/:/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/).test(text)){ failure='Проверь числа в заполненных полях.'; return; }
    var v=Number(text.replace(',','.')),max=f==='steps'?200000:f==='weights'?500:300;
    if(!isFinite(v)||v>max||(f==='steps'?v<0:v<=0)){ failure=f==='steps'?'Шаги: целое число от 0 до 200 000.':'Проверь вес и замеры: ожидается положительное число.'; return; }
    changes[f]=v;
  });
  if(failure){ S.dailyMessage[d]=failure; paintDailyStatus(); return; }
  var changed=false;
  Object.keys(changes).forEach(function(f){ if(bodyManual(d,f)!==changes[f]){ bodySet(d,f,changes[f]); changed=true; } });
  if(changed) touchPath('body/'+d.slice(0,7)+'.json');
  delete Store.dailyDrafts[d]; persist();
  S.dailyMessage[d]=Store.localErr||((changed?'Сохранено на телефоне':'Изменений нет')+' · '+fmtLong(d)+'.');
  S.date=d;
  if(document.activeElement&&document.activeElement.blur) document.activeElement.blur();
  render();
}
function metricButton(kind,label){ return '<button type="button" class="daily-metric" data-act="metric-open" data-metric="'+kind+'" aria-label="'+esc(label)+': открыть график">'+esc(label)+' '+uiIcon('progress')+'</button>'; }
function renderDailyPanel(extra){
  var d=S.date,show=S.showMeasure||(Store.dailyDrafts[d]&&Store.dailyDrafts[d].dirty&&(Store.dailyDrafts[d].dirty.waist||Store.dailyDrafts[d].dirty.lower));
  var field=function(id,f,kind,label,unit,mode){
    return '<div class="daily-row"><div>'+metricButton(kind,label)+'</div><div class="daily-value"><input id="'+id+'" data-body-draft="'+f+'" inputmode="'+(mode||'decimal')+'" autocomplete="off" placeholder="—" aria-label="'+esc(label+(unit?', '+unit:''))+'" value="'+esc(dailyValue(d,f))+'">'+(unit?'<span>'+esc(unit)+'</span>':'')+'</div></div>';
  };
  var baseline={};['weights','sleep','steps','waist','lower'].forEach(function(f){baseline[f]=bodyManual(d,f);});
  var h='<section class="daily-entry glass" data-daily-date="'+d+'" data-daily-base="'+esc(JSON.stringify(baseline))+'" aria-label="Утренние показатели"><h2 class="td-label">Утро</h2>'+
    field('in-weight','weights','weights','Вес','кг');
  var before=bodySeries('weights').filter(function(x){return x[0]<d;}).slice(-1)[0];
  if(before) h+='<p class="daily-previous">Последний: '+esc(fmtN(before[1]))+' кг · '+esc(fmtShort(before[0]))+'</p>';
  h+='<div class="daily-row"><div>'+metricButton('sleep','Сон')+'</div><div class="daily-value daily-sleep"><input id="in-sleep-hours" data-body-draft="sleepHours" inputmode="numeric" autocomplete="off" placeholder="—" aria-label="Часы сна" value="'+esc(dailyValue(d,'sleepHours'))+'"><span>ч</span><input id="in-sleep-minutes" data-body-draft="sleepMinutes" inputmode="numeric" autocomplete="off" placeholder="—" aria-label="Минуты сна" value="'+esc(dailyValue(d,'sleepMinutes'))+'"><span>мин</span></div></div>'+
    field('in-steps','steps','steps','Шаги','','numeric');
  ['sleep','steps'].forEach(function(f){ var source=healthProvenance(d,f); if(source) h+='<p class="daily-previous">'+esc((f==='sleep'?'Сон: ':'Шаги: ')+source)+'</p>'; });
  var kcal=healthValue(d,'activeKcal'),exercise=healthValue(d,'exerciseMin');
  if(kcal!=null||exercise!=null) h+='<p class="daily-previous" id="daily-activity">Часы: '+esc([kcal!=null?'активные '+thousands(kcal)+' ккал':'',exercise!=null?'упражнения '+exercise+' мин':''].filter(Boolean).join(' · '))+'</p>';
  if(show) h+='<div class="daily-measures">'+field('in-waist','waist','waist','Талия','см')+field('in-lower','lower','lower','Низ живота','см')+'</div>';
  else h+='<button type="button" class="text-button" data-act="show-measure">'+(bodyGet(d,'waist')!=null||bodyGet(d,'lower')!=null?'Изменить замеры тела':'+ Добавить замеры тела')+'</button>';
  var relative=d===todayStr()?'сегодня':d===addDays(todayStr(),-1)?'вчера':fmtShort(d);
  if(extra) h+=extra;
  h+='<div class="daily-actions"><button class="btn" id="daily-save" data-act="daily-save" type="button"'+(!hasDailyDraft(d)?' disabled':'')+'>Сохранить за '+esc(relative)+'</button><button class="text-button" id="daily-cancel" data-act="daily-cancel" type="button"'+(!hasDailyDraft(d)?' hidden':'')+'>Отменить изменения</button></div><p class="daily-status" id="daily-status" role="status" aria-live="polite">'+esc(dailyStatus(d))+'</p></section>';
  return h;
}
function avgBetween(series,from,to){ var v=series.filter(function(p){ return p[0]>=from&&p[0]<=to; }).map(function(p){ return p[1]; }); return v.length?v.reduce(function(a,b){ return a+b; },0)/v.length:null; }

/* ---------- render: header ---------- */
function renderHeader(){
  var p=P();
  gearEl.setAttribute('aria-pressed',String(S.tab==='settings'));
  if(!p){ titleEl.textContent='Журнал зала'; subEl.textContent=hasToken()?'':'Подключи GitHub в настройках'; stripEl.innerHTML=''; return; }
  var t=todayStr(),w=weekOf(t),ph=phaseOf(w);
  if(w<1){ var left=daysBetween(t,p.start); titleEl.textContent='До старта '+left+' '+plural(left,'день','дня','дней'); subEl.textContent=p.title+' · с '+fmtLong(p.start); }
  else if(w>p.weeks){ titleEl.textContent='Цикл завершён'; subEl.textContent=p.title+' · '+p.weeks+' недель позади'; }
  else { titleEl.textContent='Неделя '+w+' из '+p.weeks; subEl.textContent=ph.name; }
  // One header line: the phase strip and program title live in «Прогресс → Программа».
  stripEl.innerHTML='';
}
function navTab(t){ if(t==='progress') return navTab((S.progress&&S.progress.returnTab)||'overview'); if(['reviews','body','history','program'].indexOf(t)>=0) return 'stats'; return ['settings','health'].indexOf(t)>=0?'overview':t; }

/* ---------- sheets: details, calendar, swap and ⓘ slide up from the bottom ---------- */
// A sheet is part of the view, so its buttons use the same data-act handler; the page under it does not scroll.
function tipBtn(text,title){ return text?'<button type="button" class="info" data-act="tip" data-tip="'+esc(text)+'" data-title="'+esc(title||'')+'" aria-label="Пояснение">i</button>':''; }
function sheetWrap(body,closeAct,cls,animate){
  var anim=(animate==null?S.sheetAnim:animate)?' anim':'';
  return '<div class="sh-bd'+anim+'" data-act="'+closeAct+'" aria-hidden="true"></div><section class="sh'+(cls?' '+cls:'')+anim+'" role="dialog" aria-modal="true"><div class="sh-grip" data-act="'+closeAct+'" aria-hidden="true"><i></i></div><button type="button" class="sh-x" data-act="'+closeAct+'" aria-label="Закрыть">✕</button><div class="sh-body">'+body+'</div></section>';
}
function renderSheets(){
  var h='',open=false;
  if(S.calendarMonth){ h+=sheetWrap(renderCalendarBody(),'calendar-close'); open=true; }
  else if(S.swapOpen&&S.tab==='today'){ var sw=swapSheet(S.swapOpen); if(sw){ h+=sheetWrap(sw,'swap-close'); open=true; } }
  else if(S.addEx&&S.tab==='today'){ h+=sheetWrap(addExSheet(),'extra-ex-close'); open=true; }
  else if(S.sheet&&S.tab==='stats'){ var sb=statSheet(S.sheet); if(sb){ h+=sheetWrap(sb,'sheet-close'); open=true; } }
  if(S.tip) h+=sheetWrap('<h2>'+esc(S.tip.title||'Пояснение')+'</h2><p class="sh-text">'+esc(S.tip.text)+'</p>','tip-close','sh-tip',!!S.tipAnim);
  document.body.classList.toggle('sheet-open',open||!!S.tip);
  S.sheetAnim=false; S.tipAnim=false;
  return h;
}
function paintTabs(){ var active=navTab(S.tab); Array.prototype.forEach.call(tabsEl.querySelectorAll('button'),function(b){ b.setAttribute('aria-selected',String(b.dataset.tab===active)); }); }

function uiIcon(name){
  var paths={left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 11h16"/>',back:'<path d="m10 5-7 7 7 7M3 12h18"/>',progress:'<path d="M4 4v16h16M8 15l4-5 4 2 4-6"/>'};
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||'')+'</svg>';
}
function navigate(tab,date){ persist(); S.finishOpen=false; S.sheet=null; S.tip=null; S.addEx=false; if(tab==='stats'&&S.tab!=='stats'){S.statsAnim=true;S.statsSel=null;} S.tab=tab; if(date) S.date=date; S.calendarMonth=null; S.swapOpen=null; render(); window.scrollTo(0,0); }
function overviewLink(tab,label){ return '<button class="overview-link" type="button" data-act="navigate" data-tab="'+tab+'"'+(tab==='body'?' data-date="'+todayStr()+'"':'')+'>'+esc(label)+'<span>Открыть</span></button>'; }
function recordedWorkout(w){ return Object.keys(w.sets||{}).some(function(id){ return filled(w.sets[id]).length; })||!!(w.run&&(w.run.min>0||w.run.km>0)); }
// Today screen: one date for the whole page, the plan, morning numbers, then what else is left to log.
function weekStrip(d){
  var from=monday(d),today=todayStr(),names=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'],h='<div class="td-week" role="group" aria-label="Неделя">';
  for(var i=0;i<7;i++){
    var day=addDays(from,i),st=SportStats.dayStatus(day,S.workouts[day],plannedType(day),today);
    // Fixed rows (weekday, number, dot) so nothing jumps; a green dot is a training, a grey one a run.
    h+='<button type="button" class="td-day k-'+st.kind+(day===d?' sel':'')+(day===today?' now':'')+'" data-act="pick-day" data-date="'+day+'" aria-label="'+esc(fmtDateI.format(parseYmd(day))+' · '+typeTitle(typeOf(day)))+'"'+(day===d?' aria-current="date"':'')+'><span class="wd">'+names[i].toLowerCase()+'</span><span class="dn">'+Number(day.slice(8))+'</span><i class="dot" aria-hidden="true"></i></button>';
  }
  return h+'</div>';
}
function planCard(d){
  var p=P(),type=typeOf(d),wo=S.workouts[d],done=SportStats.recorded(wo),w=weekOf(d),ph=phaseOf(w),past=d<todayStr();
  var next=addDays(d,1),nt=typeOf(next),nextTxt=nt!=='rest'&&nt!=='run'&&p.sessions[nt]?'завтра «'+p.sessions[nt].title+'»':nt==='run'?'завтра бег':'';
  var h='<section class="td-plan glass-tile" aria-labelledby="td-plan-title"><span class="td-label">'+(d===todayStr()?'Сегодня':esc(fmtShort(d)))+'</span>';
  if(type==='run'){
    var r=(wo&&wo.run)||{},target=(p.run&&p.run.days&&p.run.days[String(isoDow(d))])||'';
    h+='<h2 id="td-plan-title">Бег</h2>';
    if(done) h+='<p class="td-done">'+esc([r.min?Math.round(r.min)+' мин':'',r.km?fmtN(r.km)+' км':'',r.hr?'пульс '+fmtN(r.hr):''].filter(Boolean).join(' · '))+'</p>';
    else h+='<p>'+esc(target||'разговорный темп')+' '+tipBtn('Разговорный темп, пульс 135–150. Выше — медленнее или минута шагом.','Бег')+'</p>';
    h+='<button class="btn" type="button" data-act="navigate" data-tab="today" data-date="'+d+'">'+(done?'Открыть пробежку':'Записать бег')+'</button>';
  }else if(type==='rest'){
    h+='<h2 id="td-plan-title">Отдых</h2><p>прогулка 20–30 мин'+(nextTxt?' · '+esc(nextTxt):'')+'</p><button class="text-button" type="button" data-act="navigate" data-tab="today" data-date="'+d+'">Всё-таки тренировался? Записать</button>';
  }else{
    var ses=p.sessions[type],sets=0,exs=0;
    if(wo) Object.keys(wo.sets||{}).forEach(function(id){ var n=filled(wo.sets[id]).length; sets+=n; if(n) exs++; });
    h+='<h2 id="td-plan-title">'+esc(ses?ses.title:typeTitle(type))+'</h2>';
    h+='<p>'+(done?exs+' из '+(ses?ses.items.length:exs)+' упражнений · '+sets+' '+plural(sets,'подход','подхода','подходов'):(ses?ses.items.length+' '+plural(ses.items.length,'упражнение','упражнения','упражнений'):'')+(ph.name?' · '+esc(ph.name.toLowerCase()):''))+' '+tipBtn(ph.hint,ph.name)+'</p>';
    h+='<button class="btn" type="button" data-act="navigate" data-tab="today" data-date="'+d+'">'+(done?'Продолжить запись':past?'Записать тренировку':'Начать тренировку')+'</button>';
  }
  return h+'</section>';
}
// Mood as one segmented scale with words at the ends instead of five separate circles.
function moodRow(d){
  var v=bodyManual(d,'mood');
  return '<div class="td-mood"><span class="td-label">Самочувствие '+tipBtn('Энергия и настроение за день: 1 — тяжело, 5 — отлично. Нажми ещё раз, чтобы снять.','Самочувствие')+'</span><span class="td-mood-btns" role="group" aria-label="Самочувствие">'+[1,2,3,4,5].map(function(n){return '<button type="button" data-act="mood" data-n="'+n+'" aria-pressed="'+(v===n)+'">'+n+'</button>';}).join('')+'</span><span class="td-scale-l" aria-hidden="true"><span>тяжело</span><span>отлично</span></span></div>';
}
function todoRows(d){
  var n=NUT(),rows=[],day=foodDay(d,false);
  if(n){
    var marked=n.meals.filter(function(m){return day&&day.meals[m.id]&&day.meals[m.id].opt;}).length;
    rows.push({ok:marked===n.meals.length,title:'Еда',value:marked+' из '+n.meals.length+' приёмов',tab:'food'});
    var supp=n.supplements.filter(function(s){return day&&day.supp[s.id];}).length;
    rows.push({ok:supp>0,title:'Добавки',value:supp?'отмечено '+supp:'не отмечены',tab:'food'});
  }
  if(isoDow(d)===7) rows.push({ok:bodyManual(d,'waist')!=null,title:'Замер талии',value:bodyManual(d,'waist')!=null?fmtN(bodyManual(d,'waist'))+' см':'воскресенье, утром',act:'show-measure'});
  return '<section class="td-todo glass" aria-labelledby="td-todo-title"><h3 id="td-todo-title" class="td-label">За день</h3>'+rows.map(function(r){
    return '<button type="button" class="td-row'+(r.ok?' ok':'')+'" '+(r.tab?'data-act="navigate" data-tab="'+r.tab+'" data-date="'+d+'"':'data-act="'+r.act+'"')+'><span class="td-row-t">'+esc(r.title)+'</span><span class="td-row-v">'+esc(r.value)+'</span><span class="chev" aria-hidden="true">'+uiIcon('right')+'</span></button>';
  }).join('')+'</section>';
}
function weekTeaser(){
  var p=P(),today=todayStr(),m=weightModel(),k=m.k,w=m.cur,gym=0;
  if(!w) return '';
  for(var i=0;i<7;i++){ var d=addDays(w.from,i),wo=S.workouts[d]; if(d<=today&&SportStats.recorded(wo)&&isGymType(doneType(d))) gym++; }
  var weight=w.partial!=null?'вес '+fmtN(Math.round(w.partial*10)/10)+(w.state==='above'?' · выше коридора':w.state==='below'?' · быстрее цели':' · в коридоре'):'вес — нет замеров';
  return '<button type="button" class="td-teaser" data-act="navigate" data-tab="stats"><span>Неделя '+k+': '+gym+' из '+(((p.goals||{}).week||{}).gym||3)+' залов · '+esc(weight)+'</span><span>Прогресс</span></button>';
}
function renderOverview(){
  var d=S.date;
  // Links to history, body, program and reviews moved to «Прогресс».
  var h=datebar(d)+weekStrip(d)+planCard(d);
  h+=renderDailyPanel(moodRow(d))+todoRows(d);
  if(!hasToken()&&pendingCount()) h+='<p class="small muted">Записи сохранены в этом телефоне. Для резервной копии подключи GitHub в настройках.</p>';
  return h;
}

/* ---------- render: today ---------- */
function datebar(d){
  var p=P(),w=weekOf(d),t=todayStr();
  var rel=d===t?'Сегодня':d===addDays(t,-1)?'Вчера':d===addDays(t,1)?'Завтра':'';
  var weekLbl=(w>=1&&w<=p.weeks)?'неделя '+w:'';
  return '<div class="datebar"><button class="icon-btn" type="button" data-act="prev" aria-label="Предыдущий день">'+uiIcon('left')+'</button>'+
    '<button class="d" type="button" data-act="calendar-toggle" aria-expanded="'+!!S.calendarMonth+'" aria-controls="calendar-panel" aria-label="Выбрать дату: '+esc(fmtDateI.format(parseYmd(d)))+'"><b>'+esc(fmtDay(d))+' '+uiIcon('calendar')+'</b><span>'+esc([rel,weekLbl].filter(Boolean).join(' · ')||' ')+'</span></button>'+
    '<button class="icon-btn" type="button" data-act="next" aria-label="Следующий день">'+uiIcon('right')+'</button></div>';
}
// Month view in a bottom sheet: a dot under every day with a training or a run.
function renderCalendarBody(){
  var first=S.calendarMonth,t=todayStr(),count=new Date(parseYmd(first).getFullYear(),parseYmd(first).getMonth()+1,0).getDate();
  var h='<div class="calendar" id="calendar-panel" aria-labelledby="calendar-title">'+
    '<div class="calendar-head"><button class="icon-btn" type="button" data-act="calendar-prev" aria-label="Предыдущий месяц">'+uiIcon('left')+'</button>'+
    '<h2 id="calendar-title" aria-live="polite">'+esc(fmtMonthI.format(parseYmd(first)))+'</h2>'+
    '<button class="icon-btn" type="button" data-act="calendar-next" aria-label="Следующий месяц">'+uiIcon('right')+'</button></div>'+
    '<div class="calendar-week" aria-hidden="true">'+['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(function(day){ return '<span>'+day+'</span>'; }).join('')+'</div>'+
    '<div class="calendar-days" role="group" aria-label="Дни месяца">';
  for(var i=1;i<isoDow(first);i++) h+='<span aria-hidden="true"></span>';
  for(var day=1;day<=count;day++){
    var d=first.slice(0,8)+pad(day),st=SportStats.dayStatus(d,S.workouts[d],plannedType(d),t),mk=st.kind==='gym'||st.kind==='run'?st.kind:'';
    h+='<button class="calendar-day'+(d>t?' fut':'')+'" type="button" data-act="calendar-day" data-date="'+d+'" aria-label="'+esc(fmtDateI.format(parseYmd(d)))+'" aria-pressed="'+(d===S.date)+'"'+(d===t?' aria-current="date"':'')+'><span>'+day+'</span><i class="dot '+mk+'" aria-hidden="true"></i></button>';
  }
  return h+'</div><div class="calendar-foot"><button class="btn-ghost" type="button" data-act="calendar-today">Сегодня</button></div></div>';
}
function focusDateControl(selector){ var el=view.querySelector(selector); if(el) el.focus({preventScroll:true}); }
function selectDate(d,act){
  persist(); S.date=d; S.showMeasure=false; S.swapOpen=null; S.calendarMonth=null; render();
  focusDateControl('[data-act="'+(act||'calendar-toggle')+'"]');
}
function closeCalendar(){ S.calendarMonth=null; render(); focusDateControl('[data-act="calendar-toggle"]'); }
function calendarKey(e){
  if(!S.calendarMonth) return false;
  if(e.key==='Escape'){ e.preventDefault(); closeCalendar(); return true; }
  var d=e.target.dataset.date,next;
  if(!d||e.target.dataset.act!=='calendar-day') return false;
  if(e.key==='ArrowLeft') next=addDays(d,-1);
  else if(e.key==='ArrowRight') next=addDays(d,1);
  else if(e.key==='ArrowUp') next=addDays(d,-7);
  else if(e.key==='ArrowDown') next=addDays(d,7);
  else if(e.key==='Home') next=monday(d);
  else if(e.key==='End') next=addDays(monday(d),6);
  else if(e.key==='PageUp') next=addMonths(d,-1);
  else if(e.key==='PageDown') next=addMonths(d,1);
  else return false;
  e.preventDefault(); S.calendarMonth=next.slice(0,7)+'-01'; render();
  focusDateControl('[data-date="'+next+'"]'); return true;
}
function renderToday(){
  var d=S.date,w=weekOf(d),ph=phaseOf(w),type=typeOf(d),wo=S.workouts[d];
  var h=datebar(d);
  // The day shows one program's sessions at a time; the switch only changes the list, a tap on a session records it.
  var progs=programs(),cur=(S.dayProg&&S.dayProg.d===d&&progs.filter(function(x){ return x.key===S.dayProg.k; })[0])||progOf(type)||progOf(plannedType(d))||progs[0];
  if(progs.length>1) h+='<div class="st-seg day-prog" role="group" aria-label="Программа дня">'+progs.map(function(x){ return '<button type="button" data-act="day-prog" data-prog="'+esc(x.key)+'" aria-pressed="'+(x.key===cur.key)+'">'+esc(x.title)+'</button>'; }).join('')+'</div>';
  var short=function(t){ var s=typeTitle(t),pre=cur.title?cur.title+' · ':''; return pre&&s.indexOf(pre)===0?s.slice(pre.length):s; };
  h+='<div class="chips" role="group" aria-label="Что сегодня">'+cur.sessions.concat(['run','rest']).map(function(x){
    return '<button class="chip" type="button" data-act="type" data-type="'+x+'" aria-pressed="'+(x===type)+'">'+esc(short(x))+(x===plannedType(d)?'<small> · план</small>':'')+'</button>';
  }).join('')+'</div>';
  if(ph.name) h+='<p class="phase-hint">'+(w>=1?'Неделя '+w+' · ':'')+esc(ph.name.toLowerCase())+' '+tipBtn(ph.hint,ph.name)+'</p>';
  if(type==='rest') h+=restBlock();
  else if(type==='run') h+=runBlock(d,w,wo);
  else h+=sessionBlock(type,d,w,wo);
  var sl=bodyGet(d,'sleep');
  if(sl!=null&&sl<6&&type!=='rest'&&type!=='run') h+='<div class="banner">Сон меньше 6 часов. По правилам программы зал сегодня переносится, вместо него прогулка.</div>';
  h+='<div class="field"><label for="in-note">Заметка</label><textarea id="in-note" data-note="1" rows="2" placeholder="Самочувствие, сон, что мешало">'+esc(wo&&wo.note||'')+'</textarea></div>';
  return h;
}
function quickPanel(d){
  var sunday=isoDow(d)===7;
  var showM=sunday||S.showMeasure||bodyGet(d,'waist')!=null||bodyGet(d,'lower')!=null;
  var f=function(id,field,label,ph,mode,isInt){
    var v=bodyGet(d,field);
    return '<div class="field"><label for="'+id+'">'+esc(label)+'</label><input class="big" id="'+id+'" data-body="'+field+'"'+(isInt?' data-int="1"':'')+' inputmode="'+(mode||'decimal')+'" autocomplete="off" value="'+esc(isInt?(v==null?'':String(Math.round(v))):fmtN(v))+'" placeholder="'+esc(ph)+'">'+((field==='sleep'||field==='steps')?'<small class="health-provenance muted" data-health-provenance="'+field+'"'+(healthValue(d,field)==null?' hidden':'')+'>'+esc(healthProvenance(d,field))+'</small>':'')+'</div>';
  };
  var h='<div class="panel"><div class="quick3">'+
    f('in-weight','weights','Вес, кг',fmtN(lastBodyBefore('weights',d)))+
    f('in-sleep','sleep','Сон, ч','7–8')+
    f('in-steps','steps','Шаги','8000+','numeric',true)+'</div>';
  if(showM) h+='<div class="quick mt12">'+f('in-waist','waist','Талия, см',fmtN(lastBodyBefore('waist',d)))+f('in-lower','lower','Низ живота, см',fmtN(lastBodyBefore('lower',d)))+'</div>';
  h+='</div>';
  var sl=bodyGet(d,'sleep');
  if(sl!=null&&sl<6&&typeOf(d)!=='rest'&&typeOf(d)!=='run') h+='<div class="banner">Сон меньше 6 часов. По правилам программы зал сегодня переносится, вместо него прогулка.</div>';
  if(showM) h+='<p class="small muted">Замер раз в неделю, по воскресеньям: утром натощак, после выдоха, живот не втягивать, лента плотно, но не впивается. Талия — на уровне пупка, низ живота — на 5 см ниже. Ежедневные замеры скачут на 1–3 см и только путают.</p>';
  else h+='<div><button class="btn-ghost" type="button" data-act="show-measure">+ Замер талии и низа живота</button></div>';
  return h;
}
function restBlock(){
  return '<div class="panel"><div class="ses-head"><h2>Отдых</h2><span>восстановление</span></div><p class="muted small mt6">Прогулка по желанию. Если всё-таки тренировался, выбери тип выше: записи сохранятся на этот день.</p></div>';
}
function paceText(r){ if(!(r.min&&r.km)) return ''; var s=Math.round(r.min*60/r.km); return 'Темп '+Math.floor(s/60)+':'+pad(s%60)+' мин/км'; }
function runBlock(d,w,wo){
  var p=P(),r=(wo&&wo.run)||{},run=p.run||{},targets=run.targets||{};
  var tgt=targets[String(w)]||targets['default']||'';
  return '<div class="ses-head"><h2>Бег</h2><span>'+esc(tgt)+'</span></div>'+
    '<div class="panel run">'+
    '<div class="field"><label for="run-min">Минуты</label><input class="big" id="run-min" data-run="min" inputmode="decimal" autocomplete="off" value="'+esc(fmtN(r.min))+'"></div>'+
    '<div class="field"><label for="run-km">Км</label><input class="big" id="run-km" data-run="km" inputmode="decimal" autocomplete="off" value="'+esc(fmtN(r.km))+'"></div>'+
    '<div class="field"><label for="run-hr">Ср. пульс</label><input class="big" id="run-hr" data-run="hr" inputmode="numeric" autocomplete="off" value="'+esc(fmtN(r.hr))+'"></div>'+
    '</div><p class="small" id="run-pace">'+esc(paceText(r))+'</p>'+
    (run.note?'<p class="muted small">'+esc(run.note)+'</p>':'');
}
// Target for one set: the program's week plan while entering the cycle, otherwise double progression from the last session.
function targetFor(ex,d,k,last){
  var w=weekOf(d),ph=phaseOf(w).key,rg=range(ex.reps),lo=rg[0],hi=rg[1];
  if(ex.start&&(ph==='intro'||ph==='pre')){
    var t=ex.start[Math.max(0,Math.min(ex.start.length-1,(w<1?1:w)-1))],m=String(t).match(/(\d+(?:[.,]\d+)?)\s*кг\s*×\s*(\d+)/);
    if(m) return {w:num(m[1]),r:+m[2]};
  }
  if(!last) return null;
  var row=last.rows[k]||last.rows[last.rows.length-1],lw=maxW(last.rows),top=reachedTop(ex,last);
  if(top&&ex.inc>0&&lw!=null&&!ex.noWeight&&!ex.bw) return {w:lw+ex.inc,r:lo};
  // Pull-ups and dips progress by weight on the belt, as the hint says.
  if(top&&ex.bw&&ex.inc>0) return {w:(lw||0)+ex.inc,r:lo};
  // Machines step to the next plate; its weight differs per machine, so the number is left to type.
  if(top&&!ex.noWeight&&!ex.bw&&!(ex.inc>0)&&lw!=null) return {w:null,r:lo,next:true};
  if(ex.noWeight||ex.bw||lw==null) return {w:ex.noWeight?null:(row.w!=null?row.w:null),r:Math.min(hi,Math.max(lo,(row.r||lo)+(top?0:1)))};
  // Weighted lifts hold the working weight; a lighter first set is a warm-up, not the target.
  var atTop=last.rows.filter(function(r){ return r.w===lw; }).reduce(function(m,r){ return Math.max(m,r.r||0); },0);
  return {w:lw,r:Math.min(hi,Math.max(lo,atTop+(top?0:1)))};
}
// Barbell lifts are logged with the bar included; the program can override bar weights in "equipment".
function barFor(ex){
  var eq=SportMuscles.info(ex.id,ex.name).eq,own=(P().equipment)||{};
  if(eq==='barbell') return {name:'Гриф',kg:typeof own.bar==='number'?own.bar:SportMuscles.BARS.barbell};
  if(eq==='ez') return {name:'EZ-гриф',kg:typeof own.ez==='number'?own.ez:SportMuscles.BARS.ez};
  return null;
}
// One line under each exercise: what the logged number means for this equipment.
function weightNote(ex,bar,t){
  if(ex.noWeight) return '';
  if(bar){ var pl=t&&t.w!=null?SportMuscles.plates(t.w,bar.kg):null; return 'Вес общий, с '+(bar.name==='Гриф'?'грифом':'EZ-грифом')+' '+fmtN(bar.kg)+' кг'+(pl?' · на сторону '+(pl.length?pl.map(fmtN).join(' + '):'без блинов'):''); }
  var eq=SportMuscles.info(ex.id,ex.name).eq;
  if(ex.bw) return 'Только доп. вес на поясе, свой вес не прибавляй. Без веса — 0';
  if(eq==='assisted') return 'Противовес гравитрона: меньше число — тяжелее';
  if(/гантел/.test(ex.unit||'')) return 'Вес одной гантели';
  if(eq==='plate') return 'Вес блина, который держишь';
  if(eq==='smith'||eq==='lever') return 'Только блины, гриф или рычаг тренажёра не считаем';
  if(eq==='machine'||eq==='cable') return 'Вес по тренажёру: число на плитке или сумма блинов';
  return '';
}
function targetTxt(ex,t){ if(!t) return ''; if(t.next) return 'следующая плитка × '+t.r; if(ex.noWeight||t.w==null) return t.r+' '+(ex.repsUnit||'повт.'); return (ex.bw?'+':'')+fmtN(t.w)+' '+(ex.unit||'кг')+' × '+t.r; }
function restSeconds(text){ var m=String(text||'').match(/(\d+)/); if(!m) return 90; var n=+m[1]; return /мин/.test(text)?n*60:n; }
// Exercises logged today outside the session's slots: added from the picker, or kept after a swap.
// A slot hidden for one day lives in the day's optional "skip" map; older versions simply ignore it.
function skipped(wo,slotId){ return !!(wo&&wo.skip&&wo.skip[slotId]); }
function extraIds(type,d,wo){
  var ses=P().sessions[type],own={}; if(!ses||!wo||!wo.sets) return [];
  ses.items.forEach(function(slot){ own[effEx(slot,slotChoice(slot,d)).id]=1; });
  return Object.keys(wo.sets).filter(function(id){ return !own[id]&&findEx(id); });
}
function sessionCount(type,d,w,wo){
  var ses=P().sessions[type],done=0,total=0; if(!ses) return {done:0,total:0};
  ses.items.forEach(function(slot){ if(skipped(wo,slot.id)) return; var ex=effEx(slot,slotChoice(slot,d)),n=Math.max(plannedSets(slot,w),((wo&&wo.sets&&wo.sets[ex.id])||[]).length); total+=n; done+=filled(wo&&wo.sets&&wo.sets[ex.id]).length; });
  extraIds(type,d,wo).forEach(function(id){ var rows=wo.sets[id]||[],f=filled(rows).length; total+=Math.max(rows.length,f,1); done+=f; });
  return {done:Math.min(done,total),total:total};
}
// One exercise block. `slot` is the program slot, or null for an exercise added only for today.
function exItem(slot,ex,i,d,w,wo,ses){
  var sid=slot?slot.id:'',planned=slot?plannedSets(slot,w):plannedSets(ex,w),rows=(wo&&wo.sets&&wo.sets[ex.id])||[],n=Math.max(slot?planned:1,rows.length);
  var last=lastSession(ex.id,d),hn=hintFor(ex,d,last),ss=slot?supersetNote(ses.items,i):'',t0=targetFor(ex,d,0,last),doneN=filled(rows).length;
  var bar=barFor(ex),wn=weightNote(ex,bar,t0),two=!ex.noWeight;
  // How-to and the weight rule live under ⓘ; the screen keeps the name, the plan and the sets.
  var why=!slot?'Добавлено только в эту тренировку.':ex.cross?'Замена из другой программы вместо «'+slot.name+'», только на сегодня.':ex.isAlt?'Замена вместо «'+slot.name+'». Выбор запомнится, у каждого упражнения своя история.':'';
  var tip=[ex.cue,wn,why].filter(Boolean).join(' ');
  var h='<li class="ex-row" data-swipe="1"><div class="ex glass ex-in'+(doneN>=planned?' ex-done':'')+'"><div class="ex-top"><span class="ex-n">'+(slot?i+1:'+')+'</span><div class="ex-name"><h3>'+esc(ex.name)+'</h3>'+tipBtn(tip,ex.name)+'</div></div>'+
    '<p class="target">'+planned+' × '+esc(dash(ex.reps))+(ex.repsUnit?' '+esc(ex.repsUnit):'')+(ex.perSide?' на сторону':'')+' · отдых '+esc(ex.rest)+(ss?' · '+esc(ss.toLowerCase()):'')+(ex.cross?' · из другой программы':'')+'</p>';
  if(hn.cls==='up') h+='<p class="up-badge">↑ '+esc(hn.advice.replace(/^Пора (усложнить|прибавить): /,''))+'</p>';
  else if(!last&&!t0&&hn.advice&&ex.start) h+='<p class="target">'+esc(hn.advice)+'</p>';
  if(bar&&rows.some(function(r){ return r&&r.w!=null&&r.w>0&&r.w<bar.kg; })) h+='<p class="plates warn-text">Вес меньше грифа: штанга пишется вместе с грифом</p>';
  // Column headers make the numbers readable: previous result, then today's weight and reps or seconds.
  var wUnit=ex.bw?'+кг':/гантел/.test(ex.unit||'')?'кг ×1':'кг',rUnit=ex.repsUnit==='с'?'с':'повт.';
  h+='<div class="sets"><div class="set g head'+(two?'':' nw')+'" aria-hidden="true"><span>#</span><span>'+(last?esc(fmtShort(last.date)):'прошлый')+'</span>'+(two?'<span>'+wUnit+'</span>':'')+'<span>'+rUnit+'</span><span></span></div>';
  for(var k=0;k<n;k++){
    var r=rows[k]||{},tg=targetFor(ex,d,k,last)||{},done=r.r!=null&&r.r>0,pr=last&&last.rows[k];
    var prev=!pr?'—':ex.noWeight?String(pr.r):(pr.w!=null&&pr.w!==0?(ex.bw?'+':'')+fmtN(pr.w)+' × ':'')+pr.r;
    h+='<div class="set g'+(two?'':' nw')+(done?' done':'')+'"><span class="set-n">'+(k+1)+'</span><span class="set-prev">'+esc(prev)+'</span>';
    if(two) h+='<input class="cell" id="w-'+ex.id+'-'+k+'" data-ex="'+ex.id+'" data-slot="'+sid+'" data-i="'+k+'" data-f="w" inputmode="decimal" autocomplete="off" aria-label="'+esc(ex.name)+', подход '+(k+1)+', вес" value="'+esc(fmtN(r.w))+'" placeholder="'+esc(tg.w!=null?fmtN(tg.w):(ex.bw?'0':''))+'">';
    h+='<input class="cell" id="r-'+ex.id+'-'+k+'" data-ex="'+ex.id+'" data-slot="'+sid+'" data-i="'+k+'" data-f="r" inputmode="numeric" autocomplete="off" aria-label="'+esc(ex.name)+', подход '+(k+1)+', '+(ex.repsUnit==='с'?'секунды':'повторы')+'" value="'+esc(r.r==null?'':r.r)+'" placeholder="'+esc(tg.r!=null?tg.r:'')+'">'+
       '<button class="set-ok" type="button" data-act="set-ok" data-ex="'+ex.id+'" data-slot="'+sid+'" data-i="'+k+'" data-rest="'+restSeconds(ex.rest)+'" aria-pressed="'+done+'" aria-label="'+esc(ex.name)+', подход '+(k+1)+': сделал'+(tg.r!=null?' '+esc(targetTxt(ex,tg)):'')+'"><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 12.5 4 4 8-9"/></svg></i></button></div>';
  }
  h+='</div><div class="ex-foot"><button class="text-button" type="button" data-act="addset" data-ex="'+ex.id+'" data-slot="'+sid+'" data-n="'+n+'">+ подход</button>'+
    (slot?'<button class="text-button" type="button" data-act="swap-open" data-slot="'+slot.id+'">Заменить</button>':'')+'</div>';
  // Swipe left reveals ✕: an added exercise leaves the day, a program slot is hidden for this day only.
  return h+'</div><button class="ex-del" type="button" data-act="ex-del" data-ex="'+ex.id+'" data-slot="'+sid+'" aria-label="Убрать «'+esc(ex.name)+'» из тренировки">✕</button></li>';
}
function sessionBlock(type,d,w,wo){
  var ses=P().sessions[type]; if(!ses) return '';
  var cnt=sessionCount(type,d,w,wo);
  var h='<div class="ses-head"><h2>'+esc(ses.title)+'</h2>'+(ses.sub?'<span>'+esc(ses.sub)+'</span>':'')+'</div>'+
    '<div class="wk-progress"><span id="wk-count">'+cnt.done+' из '+cnt.total+' подходов</span><progress id="wk-bar" max="'+cnt.total+'" value="'+cnt.done+'"></progress></div><ol class="exlist">';
  var hidden=[];
  ses.items.forEach(function(slot,i){ if(skipped(wo,slot.id)){ hidden.push(effEx(slot,slotChoice(slot,d)).name); return; } h+=exItem(slot,effEx(slot,slotChoice(slot,d)),i,d,w,wo,ses); });
  extraIds(type,d,wo).forEach(function(id){ h+=exItem(null,findEx(id),0,d,w,wo,ses); });
  if(hidden.length) h+='<li class="ex-hidden"><span>Скрыто сегодня: '+esc(hidden.join(', '))+'</span><button class="text-button" type="button" data-act="ex-restore">Вернуть</button></li>';
  h+='</ol><button class="btn-ghost add-ex" type="button" data-act="extra-ex-open">+ Упражнение</button>';
  if(ses.after) h+='<p class="after-line">После тренировки '+tipBtn(ses.after,'После тренировки')+'</p>';
  h+='<button class="btn" type="button" data-act="finish">'+(S.finishOpen?'Скрыть итог':'Закончить тренировку')+'</button>';
  if(S.finishOpen) h+=finishSummary(type,d,w,wo);
  return h;
}
// Every exercise of every program with its alternatives, grouped by the main muscle group, for swaps and additions.
var GROUP_ORDER=['Кор','Спина','Грудь','Плечи','Руки','Ноги','Другое'];
function exGroup(ex){
  var m=SportMuscles.info(ex.id,ex.name).muscles,key=Object.keys(m).filter(function(k){ return m[k]>=1; })[0]||Object.keys(m)[0],g='Другое';
  SportMuscles.MUSCLES.forEach(function(x){ if(x.key===key) g=x.group; });
  return g;
}
function exCatalog(){
  var out=[],seen={};
  programs().forEach(function(pg){ pg.sessions.forEach(function(k){ var s=P().sessions[k]; if(!s) return; s.items.forEach(function(slot){
    [slot].concat(slot.alts||[]).forEach(function(c){ if(seen[c.id]) return; seen[c.id]=1; var ex=c===slot?slot:effEx(slot,c.id); out.push({ex:ex,prog:pg.key,progTitle:pg.title,group:exGroup(ex)}); });
  }); }); });
  return out;
}
function slotFor(slotId){
  // The same slot id can exist in both programs (pull-ups, lunges): prefer the session open today.
  var ses=P().sessions[typeOf(S.date)],hit=null;
  if(ses) ses.items.forEach(function(x){ if(x.id===slotId) hit=x; });
  if(!hit) allExercises().forEach(function(a){ if(!hit&&a.ex.id===slotId) hit=a.ex; });
  return hit;
}
function catalogRow(c,act,extra,cur){
  return '<button class="sh-row" type="button" data-act="'+act+'"'+extra+' data-choice="'+c.ex.id+'" data-ex="'+c.ex.id+'"'+(cur!=null?' aria-pressed="'+(c.ex.id===cur)+'"':'')+'><span>'+esc(c.ex.name)+'<small>'+esc(dash(c.ex.reps))+(c.ex.repsUnit?' '+esc(c.ex.repsUnit):'')+(c.progTitle?' · '+esc(c.progTitle.toLowerCase()):'')+'</small></span><b>'+(c.ex.id===cur?'✓':'')+'</b></button>';
}
// Swap in a bottom sheet: the slot's own steps first (remembered), then the same muscle group from the other program (today only).
function swapSheet(slotId){
  var slot=slotFor(slotId); if(!slot) return '';
  var cur=effEx(slot,slotChoice(slot,S.date)).id,pg=progOf(typeOf(S.date)),grp=exGroup(slot),own={};
  [slot].concat(slot.alts||[]).forEach(function(c){ own[c.id]=1; });
  var h='<h2>Заменить: '+esc(slot.name)+'</h2>'+[slot].concat(slot.alts||[]).map(function(c){
    return '<button class="sh-row" type="button" data-act="swap" data-slot="'+slot.id+'" data-choice="'+c.id+'" aria-pressed="'+(c.id===cur)+'"><span>'+esc(c.name)+'<small>'+esc(dash(c.reps||slot.reps))+(c.repsUnit||(!c.reps&&slot.repsUnit)?' '+esc(c.repsUnit||slot.repsUnit):'')+(c.id===slot.id?' · основное':'')+'</small></span><b>'+(c.id===cur?'✓':'')+'</b></button>';
  }).join('')+'<p class="sh-note">Выбор запомнится, у каждого упражнения своя история.</p>';
  var other=exCatalog().filter(function(c){ return !own[c.ex.id]&&c.group===grp&&(!pg||c.prog!==pg.key); });
  if(other.length) h+='<h3>'+esc(grp)+' из другой программы '+tipBtn('Такая замена — только на сегодня: в следующий раз здесь снова упражнение программы. История у каждого упражнения своя.','Из другой программы')+'</h3>'+other.map(function(c){ return catalogRow(c,'swap',' data-slot="'+slot.id+'"',cur); }).join('');
  return h;
}
// Add any exercise of either program to today's workout, grouped by muscle group, core first.
function addExSheet(){
  var wo=S.workouts[S.date],have=(wo&&wo.sets)||{},cat=exCatalog().filter(function(c){ return !have[c.ex.id]; }),h='<h2>Добавить упражнение</h2>';
  GROUP_ORDER.forEach(function(g){ var list=cat.filter(function(c){ return c.group===g; }); if(list.length) h+='<h3>'+esc(g)+'</h3>'+list.map(function(c){ return catalogRow(c,'extra-ex-add','',null); }).join(''); });
  return h+'<p class="sh-note">Добавится только в эту тренировку.</p>';
}
// Summary after the session: counts and new estimated maxima against all earlier sessions.
function finishSummary(type,d,w,wo){
  // Same rules as the progress tab: working sets only, pull-ups with body weight, counterweight never a record.
  var cnt=sessionCount(type,d,w,wo),tons=SportStats.workingTonnage(wo&&wo.sets,function(id){ return liftInfo(id).assisted; }),prs=[];
  Object.keys((wo&&wo.sets)||{}).forEach(function(id){
    var ex=findEx(id); if(!ex||ex.noWeight) return;
    var best=function(rows,x){ var b=bestE1rm(ex,rows,x); return b?b.e:0; };
    var now=best(wo.sets[id],d),before=0;
    sortedDates(false).forEach(function(x){ if(x<d){ var b=best(S.workouts[x].sets&&S.workouts[x].sets[id],x); if(b>before) before=b; } });
    if(now>0&&before>0&&Math.round(now)>Math.round(before)) prs.push(ex.name+': '+fmtN(Math.round(before))+' → '+fmtN(Math.round(now)));
  });
  var h='<section class="panel wk-summary" aria-label="Итог тренировки"><h3>Итог</h3><ul class="list"><li><span>Подходы</span><span>'+cnt.done+' из '+cnt.total+'</span></li></ul>';
  if(prs.length) h+='<p class="small"><b>Новые рекорды</b> '+tipBtn('Расчётный максимум по рабочим подходам до 15 повторов: вес × (1 + повторы / 30).','Рекорды')+' '+esc(prs.join(' · '))+'</p>';
  return h+'</section>';
}
// Rest timer lives outside the view so re-renders do not reset it.
var restTimer={el:null,id:null,hideId:null,until:0};
function startRest(sec){
  if(!sec) return;
  if(!restTimer.el){
    restTimer.el=document.createElement('div'); restTimer.el.className='rest-timer';
    restTimer.el.innerHTML='<span role="status"></span><button type="button" data-rest-adj="-15" aria-label="Убрать 15 секунд">−15</button><button type="button" data-rest-adj="15" aria-label="Добавить 15 секунд">+15</button><button type="button" class="rt-skip" data-rest-skip>Пропустить</button>';
    restTimer.el.addEventListener('click',function(e){
      var b=e.target.closest('button'); if(!b) return;
      if(b.hasAttribute('data-rest-skip')) return stopRest();
      var left=Math.max(0,restTimer.until-Date.now())+(+b.dataset.restAdj)*1000;
      if(left<=0) return stopRest();
      runRest(left);
    });
    document.body.appendChild(restTimer.el);
  }
  runRest(sec*1000);
}
function runRest(ms){
  clearInterval(restTimer.id); clearTimeout(restTimer.hideId);
  restTimer.until=Date.now()+ms; restTimer.el.hidden=false;
  var paint=function(){ var left=Math.max(0,Math.round((restTimer.until-Date.now())/1000)); restTimer.el.firstChild.textContent=left?Math.floor(left/60)+':'+pad(left%60):'Готово'; if(!left){ clearInterval(restTimer.id); restTimer.hideId=setTimeout(stopRest,4000); } };
  paint(); restTimer.id=setInterval(paint,1000);
}
function stopRest(){ clearInterval(restTimer.id); clearTimeout(restTimer.hideId); if(restTimer.el) restTimer.el.hidden=true; }

/* ---------- render: food ---------- */
function NUT(){ var p=P(); return p&&p.nutrition; }
function mealOption(meal,id){ for(var i=0;i<meal.options.length;i++) if(meal.options[i].id===id) return meal.options[i]; return null; }
function foodTotals(day){
  var n=NUT(),res={kcal:0,p:0,onPlan:0,marked:0,unknown:0,unknownP:0,total:n.meals.length};
  if(!day) return res;
  n.meals.forEach(function(meal){
    var m=day.meals[meal.id]; if(!m||!m.opt) return;
    res.marked++;
    if(m.opt==='skip') return;
    if(m.opt==='other'){ if(m.k!=null) res.kcal+=m.k; else res.unknown++; if(m.p!=null) res.p+=m.p; else res.unknownP++; return; }
    var o=mealOption(meal,m.opt); if(o){ res.kcal+=o.kcal; res.p+=o.p; res.onPlan++; }
  });
  (day.extra||[]).forEach(function(x){ if(x.k!=null) res.kcal+=x.k; else res.unknown++; if(x.p!=null) res.p+=x.p; else res.unknownP++; });
  if(day.sweets==='plan') res.kcal+=n.sweets.plan||150;
  else if(day.sweets==='over') res.kcal+=n.sweets.over||450;
  return res;
}
function bar(val,goal,label,unit){
  var pct=Math.max(0,Math.min(100,Math.round(val/goal*100)));
  return '<div class="meter"><div class="meter-top"><span>'+esc(label)+'</span><b>~'+fmtN(Math.round(val))+'</b><span class="muted"> / '+fmtN(goal)+' '+esc(unit)+'</span></div><div class="meter-track"><i class="'+(val>goal*1.1?'over':'')+'" data-w="'+pct+'"></i></div></div>';
}
// Food is logged as text; calories come from the weekly review, so the page never pretends a sum is complete.
function mealWritten(m){ return !!(m&&m.opt&&(m.opt!=='other'||(m.text&&m.text.trim())||m.k!=null||m.p!=null)); }
function foodSummary(d,day){
  var n=NUT(),written=n.meals.filter(function(m){ return mealWritten(day&&day.meals[m.id]); }).length,est=estimateDay(d),tot=foodTotals(day),h='<div class="panel food-sum">';
  h+='<div class="food-sum-row"><span>Записано</span><b>'+written+' из '+n.meals.length+' приёмов</b></div>';
  if(est) h+='<div class="food-sum-row"><span>Оценка разбора</span><b>~'+thousands(est.k)+' ккал · ~'+Math.round(est.p)+' г белка</b></div><p class="small muted">Цель '+thousands(n.targets.kcal)+' ккал и '+n.targets.protein+' г белка.</p>';
  else h+='<p class="small muted">Пиши, что и где ел. Калории и белок посчитает недельный разбор'+(tot.kcal>0?'; по известным числам пока учтено ~'+thousands(tot.kcal)+' ккал':'')+'.</p>';
  return h+'</div>';
}
function yesterdayMeal(d,id){ var y=foodDay(addDays(d,-1),false),m=y&&y.meals[id]; return mealWritten(m)&&m.opt!=='skip'?m:null; }
function mealText(meal,m){ if(!m||!m.opt) return ''; if(m.opt==='other') return m.text||''; if(m.opt==='skip') return 'не ел'; var o=mealOption(meal,m.opt); return o?o.text:''; }
function renderFood(){
  var n=NUT(),d=S.date;
  var h=datebar(d);
  if(!n){ return h+'<div class="panel"><p class="muted small">План питания ещё не загружен. Он появится после синхронизации.</p></div>'; }
  var day=foodDay(d,false);
  h+=foodSummary(d,day)+'<ol class="meals">';
  n.meals.forEach(function(meal){
    var m=(day&&day.meals[meal.id])||{},y=yesterdayMeal(d,meal.id),plan=m.opt&&m.opt!=='other'&&m.opt!=='skip'?mealOption(meal,m.opt):null;
    h+='<li class="meal'+(mealWritten(m)?' meal-done':'')+'"><div class="ses-head"><h3>'+esc(meal.title)+'</h3><span>'+esc(meal.time||'')+'</span></div>';
    if(plan) h+='<p class="meal-selected">Из плана: '+esc(plan.text)+' <small>~'+plan.kcal+' ккал · '+plan.p+' г</small></p>';
    if(m.opt==='skip') h+='<p class="meal-selected">Не ел</p>';
    h+='<input class="txt" id="fo-t-'+meal.id+'" data-food="text" data-meal="'+meal.id+'" autocomplete="off" aria-label="'+esc(meal.title)+': что ел" value="'+esc(m.opt==='other'?(m.text||''):'')+'" placeholder="Что ел: «суп, курица 200 г, морс»">';
    h+='<div class="chips meal-chips">'+
      (y?'<button class="chip" type="button" data-act="meal-copy" data-meal="'+meal.id+'">Как вчера: '+esc(cut(mealText(meal,y),28))+'</button>':'')+
      '<button class="chip" type="button" data-act="meal" data-meal="'+meal.id+'" data-opt="skip" aria-pressed="'+(m.opt==='skip')+'">Не ел</button></div>';
    h+='<details class="meal-options"><summary>Вариант из плана'+(m.opt==='other'?' · ккал и белок, если знаешь':'')+'</summary><div class="opts">';
    meal.options.forEach(function(o){
      h+='<button class="opt" type="button" data-act="meal" data-meal="'+meal.id+'" data-opt="'+o.id+'" aria-pressed="'+(m.opt===o.id)+'"><span>'+esc(o.text)+'</span><small>~'+o.kcal+' ккал · '+o.p+' г белка</small></button>';
    });
    h+='</div>';
    if(m.opt==='other') h+='<div class="two mt8"><div class="field"><label for="fo-k-'+meal.id+'">Ккал</label><input class="txt" id="fo-k-'+meal.id+'" data-food="k" data-meal="'+meal.id+'" inputmode="numeric" autocomplete="off" value="'+esc(m.k==null?'':m.k)+'"></div>'+
      '<div class="field"><label for="fo-p-'+meal.id+'">Белок, г</label><input class="txt" id="fo-p-'+meal.id+'" data-food="p" data-meal="'+meal.id+'" inputmode="numeric" autocomplete="off" value="'+esc(m.p==null?'':m.p)+'"></div></div>';
    h+='</details></li>';
  });
  h+='</ol>';
  var ex=(day&&day.extra)||[];
  h+='<div class="panel"><div class="ses-head"><h3>Ещё что-то</h3><span>перекус, кофе, напиток</span></div>';
  if(ex.length){
    h+='<ul class="extra">'+ex.map(function(x,i){
      var meta=[x.k!=null?'~'+x.k+' ккал':'',x.p!=null?x.p+' г белка':''].filter(Boolean).join(' · ');
      return '<li><span class="x-text">'+esc(x.text)+(meta?'<small>'+esc(meta)+'</small>':'')+'</span><button class="x-del" type="button" data-act="extra-del" data-i="'+i+'" aria-label="Удалить: '+esc(x.text)+'">×</button></li>';
    }).join('')+'</ul>';
  }
  h+='<div class="extra-add"><input class="txt" id="ex-text" autocomplete="off" aria-label="Что ещё съел" placeholder="Капучино 300 мл и банан"><button class="btn" type="button" data-act="extra-add">Добавить</button></div>'+
     '<details class="meal-options"><summary>Ккал и белок, если знаешь</summary><div class="two mt8"><div class="field"><label for="ex-k">Ккал</label><input class="txt" id="ex-k" inputmode="numeric" autocomplete="off"></div>'+
     '<div class="field"><label for="ex-p">Белок, г</label><input class="txt" id="ex-p" inputmode="numeric" autocomplete="off"></div></div></details></div>';
  var sw=day&&day.sweets;
  h+='<div class="panel"><div class="ses-head"><h3>Сладкое</h3><span>'+esc(n.sweets.limit||'')+'</span></div><div class="row mt8">'+
    [['none','Не было'],['plan','По плану'],['over','Больше плана']].map(function(x){ return '<button class="chip" type="button" data-act="sweets" data-val="'+x[0]+'" aria-pressed="'+(sw===x[0])+'">'+x[1]+'</button>'; }).join('')+'</div></div>';
  h+='<div class="panel"><div class="ses-head"><h3>Добавки</h3><span>нажми, что принял</span></div><div class="chips mt8 supp-chips">'+n.supplements.map(function(s){
    return '<button class="chip" type="button" data-act="supp" data-id="'+s.id+'" aria-pressed="'+!!(day&&day.supp[s.id])+'" title="'+esc(s.dose+' · '+s.when)+'">'+esc(s.name.split(' ')[0]==='Витамин'?s.name.replace('Витамин ',''):s.name.split(' ')[0])+'</button>';
  }).join('')+'</div><details class="meal-options"><summary>Дозы и время</summary><ul class="list">'+n.supplements.map(function(s){return '<li><span>'+esc(s.name)+'</span><span>'+esc(s.dose+' · '+s.when)+'</span></li>';}).join('')+'</ul></details></div>';
  // Last 7 days: how many meals were written, with the review estimate where it exists.
  h+='<p class="sec">Неделя</p><div class="panel"><div class="week7">';
  for(var i=6;i>=0;i--){
    var dd=addDays(d,-i),dy=foodDay(dd,false),wr=n.meals.filter(function(m){ return mealWritten(dy&&dy.meals[m.id]); }).length,e=estimateDay(dd);
    var cls=!wr?'none':wr>=n.meals.length?'full':wr>=n.meals.length-1?'most':'low';
    h+='<div class="w7 '+cls+'"><span>'+esc(fmtShortI.format(parseYmd(dd)).replace('.',''))+'</span><b>'+(wr?wr+'/'+n.meals.length:'—')+'</b><small>'+(e?thousands(e.k):dy&&dy.sweets==='over'?'сладкое':' ')+'</small></div>';
  }
  h+='</div><p class="small muted mt8">Сверху — записанные приёмы, снизу — ккал из разбора.</p></div>';
  return h;
}
function cut(s,n){ s=String(s||''); return s.length>n?s.slice(0,n-1)+'…':s; }
function paintMeters(){ Array.prototype.forEach.call(view.querySelectorAll('.pair-b em[data-l]'),function(el){ el.style.left=el.getAttribute('data-l')+'%'; }); Array.prototype.forEach.call(view.querySelectorAll('.meter-track i[data-w],.pair-b i[data-w]'),function(el){ el.style.width=el.getAttribute('data-w')+'%'; }); }
// Stagger index for the entry animation; the page's CSP forbids inline style attributes, so it is set through CSSOM.
function paintStagger(root){ Array.prototype.forEach.call((root||view).querySelectorAll('[data-i]'),function(el){ el.style.setProperty('--i',el.getAttribute('data-i')); }); }
function foodCompleteness(tot){ return (tot.unknown||tot.unknownP)?'Итог неполный · без калорий: '+tot.unknown+' · без белка: '+tot.unknownP:'Сумма внесённых значений. Неотмеченные приёмы пищи не учтены.'; }

/* ---------- render: body ---------- */
function chartSVG(points,avg){
  var cs=getComputedStyle(view),W=Math.max(240,Math.round(view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))),H=220,pl=42,pr=56,pt=14,pb=28;
  var d0=points[0][0],d1=points[points.length-1][0],span=Math.max(1,daysBetween(d0,d1));
  var vals=points.map(function(p){ return p[1]; });
  var lo=Math.min.apply(null,vals),hi=Math.max.apply(null,vals);
  var rg=hi-lo,step=rg<=2?0.5:rg<=5?1:2;
  lo=Math.floor((lo-0.2)/step)*step; hi=Math.ceil((hi+0.2)/step)*step; if(hi-lo<step*2) hi=lo+step*2;
  var x=function(d){ return pl+(W-pl-pr)*daysBetween(d0,d)/span; };
  var y=function(v){ return pt+(H-pt-pb)*(hi-v)/(hi-lo); };
  var s='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Вес по дням и среднее за 7 дней">';
  for(var v=lo;v<=hi+1e-9;v+=step){ var yy=y(v).toFixed(1); s+='<line class="ch-grid" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+yy+'" y2="'+yy+'"/><text class="ch-lbl" fill="#888" x="'+(pl-8)+'" y="'+(+yy+4)+'" text-anchor="end">'+fmtN(v)+'</text>'; }
  s+='<text class="ch-lbl" fill="#888" x="'+pl+'" y="'+(H-8)+'">'+esc(fmtShort(d0))+'</text>';
  if(d1!==d0) s+='<text class="ch-lbl" fill="#888" x="'+(W-pr)+'" y="'+(H-8)+'" text-anchor="end">'+esc(fmtShort(d1))+'</text>';
  points.forEach(function(p){ s+='<circle class="ch-dot" fill="#888" cx="'+x(p[0]).toFixed(1)+'" cy="'+y(p[1]).toFixed(1)+'" r="3.5"/>'; });
  if(avg.length>1) s+='<path class="ch-avg" fill="none" stroke="#1f55c8" d="'+avg.map(function(p,i){ return (i?'L':'M')+x(p[0]).toFixed(1)+' '+y(p[1]).toFixed(1); }).join(' ')+'"/>';
  var e=avg[avg.length-1];
  if(e) s+='<circle class="ch-end" fill="#1f55c8" cx="'+x(e[0]).toFixed(1)+'" cy="'+y(e[1]).toFixed(1)+'" r="5"/><text class="ch-endlbl" fill="#222" x="'+(x(e[0])+9).toFixed(1)+'" y="'+(y(e[1])+4).toFixed(1)+'">'+fmtN(Math.round(e[1]*10)/10)+'</text>';
  return s+'</svg>';
}
function renderBody(){
  var p=P(),t=todayStr(),ws=bodySeries('weights'),wa=bodySeries('waist');
  var a7=avgBetween(ws,addDays(t,-6),t),p7=avgBetween(ws,addDays(t,-13),addDays(t,-7));
  var delta=(a7!=null&&p7!=null)?a7-p7:null;
  var lo=bodySeries('lower'),st=bodySeries('steps');
  var last=function(s){ return s.length?s[s.length-1][1]:null; },first=function(s){ return s.length?s[0][1]:null; };
  var sl=bodySeries('sleep');
  var waistNow=last(wa),lowNow=last(lo),s7=avgBetween(st,addDays(t,-6),t),sl7=avgBetween(sl,addDays(t,-6),t);
  var since=[];
  if(wa.length>1) since.push('талия '+signed(waistNow-first(wa),'см'));
  if(lo.length>1) since.push('низ '+signed(lowNow-first(lo),'см'));
  var h='<div class="ses-head"><h2>Вес и замеры</h2></div>'+datebar(S.date)+quickPanel(S.date)+'<p class="sec">Динамика</p><div class="tiles">'+
    '<div class="tile"><span>Вес, среднее за 7 дней</span><b>'+(a7!=null?fmtN(Math.round(a7*10)/10):'—')+'</b><span class="'+(delta==null?'':delta<=0?'good':'bad')+'">'+(delta==null?'кг':signed(delta,'кг')+' к прошлой неделе')+'</span></div>'+
    '<div class="tile"><span>Талия · низ живота</span><b>'+(waistNow!=null?fmtN(waistNow):'—')+' · '+(lowNow!=null?fmtN(lowNow):'—')+'</b><span>'+esc(since.length?since.join(', ')+' от старта':'см')+'</span></div>'+
    '<div class="tile"><span>Шаги, среднее за 7 дней</span><b class="'+(s7==null?'':s7>=8000?'good':'bad')+'">'+thousands(s7)+'</b><span>цель '+esc(p.stepsTarget||'8–10 тыс.')+'</span></div>'+
    '<div class="tile"><span>Сон, среднее за 7 дней</span><b class="'+(sl7==null?'':sl7>=7?'good':'bad')+'">'+(sl7!=null?fmtN(Math.round(sl7*10)/10):'—')+'</b><span>ч · цель '+esc(p.sleepTarget||'7–8 ч')+'</span></div>'+
    '</div>';
  var from=addDays(t,-55),pts=ws.filter(function(q){ return q[0]>=from; });
  h+='<div class="panel"><p class="sec flush">Вес, 8 недель</p>';
  if(pts.length>=2){
    var avg=pts.map(function(q){ return [q[0],avgBetween(ws,addDays(q[0],-6),q[0])]; });
    h+=chartSVG(pts,avg)+'<div class="legend"><span><i class="dot"></i>утренний вес</span><span><i></i>среднее за 7 дней</span></div>';
  } else h+='<p class="muted small">График появится после двух утренних взвешиваний.</p>';
  h+='</div>';
  var weeks={};
  var wk=function(d){ var m=monday(d); return weeks[m]=weeks[m]||{w:[],waist:null,lower:null,steps:[],sleep:[]}; };
  ws.forEach(function(q){ wk(q[0]).w.push(q[1]); });
  wa.forEach(function(q){ wk(q[0]).waist=q[1]; });
  lo.forEach(function(q){ wk(q[0]).lower=q[1]; });
  st.forEach(function(q){ wk(q[0]).steps.push(q[1]); });
  sl.forEach(function(q){ wk(q[0]).sleep.push(q[1]); });
  var keys=Object.keys(weeks).sort();
  if(keys.length){
    var rows=[],prev=null,mean=function(a){ return a.length?a.reduce(function(x,y){ return x+y; },0)/a.length:null; };
    keys.forEach(function(m){ var o=weeks[m],av=mean(o.w); rows.push({m:m,av:av,n:o.w.length,d:(av!=null&&prev!=null)?av-prev:null,waist:o.waist,lower:o.lower,steps:mean(o.steps),sleep:mean(o.sleep)}); if(av!=null) prev=av; });
    h+='<p class="sec">По неделям</p><div class="panel tbl"><table><thead><tr><th>Неделя</th><th>Ср. вес</th><th>Δ</th><th>Талия</th><th>Шаги, сон</th></tr></thead><tbody>';
    rows.reverse().forEach(function(r){
      h+='<tr><td>'+esc(fmtShort(r.m))+' – '+esc(fmtShort(addDays(r.m,6)))+'<span class="sub">'+r.n+' '+plural(r.n,'взвешивание','взвешивания','взвешиваний')+'</span></td>'+
        '<td>'+(r.av!=null?fmtN(Math.round(r.av*10)/10):'—')+'</td>'+
        '<td class="'+(r.d==null?'':r.d<=0?'good-t':'bad-t')+'">'+signed(r.d)+'</td>'+
        '<td>'+(r.waist!=null?fmtN(r.waist):'—')+(r.lower!=null?'<span class="sub">низ '+fmtN(r.lower)+'</span>':'')+'</td>'+
        '<td>'+(r.steps!=null?fmtN(Math.round(r.steps/100)/10)+' тыс.':'—')+(r.sleep!=null?'<span class="sub">сон '+fmtN(Math.round(r.sleep*10)/10)+' ч</span>':'')+'</td></tr>';
    });
    h+='</tbody></table></div>';
  }
  if(p.milestones&&p.milestones.length){
    h+='<p class="sec">Ориентиры</p><div class="panel tbl"><table><thead><tr><th>Когда</th><th>Вес</th><th>Талия</th></tr></thead><tbody>';
    p.milestones.forEach(function(m){ h+='<tr><td>'+esc(m.when)+(m.note?'<span class="sub">'+esc(m.note)+'</span>':'')+'</td><td>'+esc(m.weight)+'</td><td>'+esc(m.waist)+'</td></tr>'; });
    h+='</tbody></table></div><p class="muted small">Темп '+esc(p.pace||'0,4–0,6 кг в неделю')+'. Смотри на среднее за неделю, а не на отдельные дни: утренний вес скачет на 0,5–1 кг из-за воды и соли.</p>';
  }
  return h;
}

/* ---------- render: history ---------- */
var PROGRESS_INFO={weights:{name:'Вес',unit:'кг'},waist:{name:'Талия',unit:'см'},lower:{name:'Низ живота',unit:'см'},steps:{name:'Шаги',unit:'шагов'},sleep:{name:'Сон',unit:'ч'}};
function progressWidth(){ var cs=getComputedStyle(view); return Math.max(240,Math.round(view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))); }
function progressSource(d,kind){ if(bodyManual(d,kind)!=null) return 'Вручную'; var h=healthRecord(d,kind); return h&&h.source?h.source:'Apple Health'; }
function progressTargets(){
  var p=P()||{},stepsText=String(p.stepsTarget||''),stepMatch=stepsText.replace(/\s/g,'').match(/\d+(?:[.,]\d+)?/),step=stepMatch?Number(stepMatch[0].replace(',','.')):null;
  if(step!=null&&/тыс|thousand|\bk\b/i.test(stepsText)) step*=1000;
  var sleepText=String(p.sleepTarget||''),sleep=sleepText.match(/\d+(?:[.,]\d+)?/g),range=sleep&&sleep.length>=2?sleep.slice(0,2).map(function(n){return Number(n.replace(',','.'));}):null;
  return {steps:isFinite(step)&&step>0?step:null,sleep:range&&range[0]>=0&&range[1]>=range[0]&&range[1]<=24?range:null,stepsLabel:stepsText,sleepLabel:sleepText};
}
function progressModel(){
  var targets=progressTargets(),kind=S.progress.kind;
  return SportProgress.build(kind,bodySeries(kind).map(function(p){return [p[0],p[1],progressSource(p[0],kind)];}),{today:todayStr(),period:S.progress.period,cycleStart:P().start,stepsTarget:targets.steps,sleepTarget:targets.sleep});
}
function progressPeriods(period){ return '<div class="progress-periods" role="group" aria-label="Период графика">'+[[28,'4 недели'],[90,'3 месяца'],['all','Всё время']].map(function(x){return '<button type="button" data-act="progress-period" data-period="'+x[0]+'" aria-pressed="'+String(String(period)===String(x[0]))+'">'+x[1]+'</button>';}).join('')+'</div>'; }
function progressNumber(value,kind){ if(value==null) return '—'; if(kind==='sleep'){var minutes=Math.round(value*60);return Math.floor(minutes/60)+' ч '+minutes%60+' мин';}return kind==='steps'?thousands(value):fmtN(value); }
function progressStats(model){
  var kind=model.kind,info=PROGRESS_INFO[kind],mean=progressNumber(kind==='weights'&&model.mean!=null?Math.round(model.mean*10)/10:model.mean,kind),delta=model.delta==null?'—':kind==='sleep'?signed(Math.round(model.delta*60),'мин'):signed(model.delta,info.unit);
  var label=kind==='steps'?'Среднее за 7 завершённых дней':'Среднее за 7 дней',caption='Данные за '+model.summaryCount+' из 7 дней · '+fmtShort(model.summaryFrom)+'–'+fmtShort(model.summaryTo);
  if(kind==='waist'||kind==='lower'){
    var last=bodySeries(kind).filter(function(x){return x[0]<=todayStr();}).slice(-1)[0];
    mean=last?fmtN(last[1]):'—';label='Последний замер'+(last?' · '+fmtShort(last[0]):'');delta=model.change==null?'—':signed(model.change,info.unit);caption=model.changeFrom?'От '+fmtShort(model.changeFrom)+' до '+fmtShort(model.lastDate):'Для сравнения за 4 недели нужны замеры с интервалом 21–35 дней';
  }
  var h='<div class="progress-summary"><div><span>'+esc(label)+'</span><strong>'+esc(mean)+(kind==='sleep'?'':' <small>'+info.unit+'</small>')+'</strong></div><div><span>'+esc(kind==='waist'||kind==='lower'?'Изменение за 4 недели':'К предыдущим 7 дням')+'</span><strong>'+esc(delta)+'</strong></div></div><p class="small muted">'+esc(caption)+'</p>';
  if(model.delta==null&&kind!=='waist'&&kind!=='lower') h+='<p class="small muted">'+(kind==='weights'?'Для недельного сравнения нужны хотя бы 4 взвешивания в каждой неделе.':'Для недельного сравнения нужны данные хотя бы за 5 дней в каждой неделе.')+'</p>';
  if((kind==='weights'||kind==='waist'||kind==='lower')&&model.sinceStart!=null) h+='<p class="small muted">С первой записи, '+esc(fmtShort(model.sinceFrom))+': '+esc(signed(model.sinceStart,info.unit))+'.</p>';
  if((kind==='steps'||kind==='sleep')&&model.summaryGoalDays!=null) h+='<p class="small muted">'+(kind==='steps'?'Ориентир выполнен':'В диапазоне сна')+': '+model.summaryGoalDays+' из '+model.summaryCount+' дней с данными.</p>';
  return h;
}
function progressDetails(model){
  var date=S.progress.selected,point=model.points.filter(function(p){return p.date===date;})[0],info=PROGRESS_INFO[model.kind];
  if(!point) return '<p class="small muted" id="progress-detail">Веди пальцем по графику или выбери дату ниже.</p>';
  return '<section id="progress-detail" class="progress-detail" aria-live="polite"><b>'+esc(fmtDateI.format(parseYmd(point.date)))+'</b><p>'+(point.value==null?'Нет данных':esc(progressNumber(point.value,model.kind)+(model.kind==='sleep'?'':' '+info.unit)))+(point.partial?' · день ещё не завершён':'')+'</p>'+(point.value!=null?'<p class="small muted">'+esc(point.source||'Вручную')+'</p>':'')+'<button type="button" class="text-button" data-act="progress-edit" data-date="'+point.date+'">'+(point.value==null?'Добавить запись':'Изменить запись')+'</button></section>';
}
function progressDateList(model,rows){
  return '<details class="progress-records"><summary>Записи за период · '+model.count+'</summary><div class="progress-record-list">'+model.points.filter(function(p){return p.value!=null;}).reverse().map(function(p){return '<button type="button" data-act="progress-point" data-date="'+p.date+'" data-value="'+p.value+'"><span>'+esc(fmtShort(p.date))+'</span><span>'+esc(rows&&rows[p.date]?rows[p.date]:progressNumber(p.value,model.kind)+(model.kind==='sleep'?'':' '+(PROGRESS_INFO[model.kind]||{}).unit))+(p.partial?' · неполный день':'')+'</span></button>';}).join('')+'</div></details>';
}
function renderProgress(){
  var model=progressModel(),info=PROGRESS_INFO[model.kind],targets=progressTargets(),goal=model.kind==='steps'?targets.steps:model.kind==='sleep'?targets.sleep:null;
  var h='<button class="back-link" type="button" data-act="progress-back">'+uiIcon('back')+'Назад</button><div class="ses-head"><h2>'+info.name+'</h2><span>'+esc(fmtShort(model.from)+'–'+fmtShort(model.to))+'</span></div>'+progressPeriods(S.progress.period)+'<section class="progress-insights">'+progressStats(model)+'</section>';
  if(hasDailyDraft(S.progress.returnDate))h+='<p class="small muted">График показывает сохранённые записи. Черновик за '+esc(fmtShort(S.progress.returnDate))+' остаётся на главной.</p>';
  h+='<div id="progress-chart-wrap">'+SportProgressView.chart(model,{width:progressWidth(),selectedDate:S.progress.selected,goal:goal})+'</div>';
  if(model.kind==='weights') h+='<div class="progress-legend"><span>● Измерения</span><span class="progress-trend-label">— Среднее за 7 дней</span></div>';
  if(model.kind==='steps'&&targets.steps) h+='<p class="small muted">Ориентир программы: '+esc(targets.stepsLabel)+'. Линия цели — от '+thousands(targets.steps)+' шагов. Сегодняшний день не входит в недельное среднее.</p>';
  if(model.kind==='sleep'&&targets.sleep) h+='<p class="small muted">Диапазон программы: '+esc(targets.sleepLabel)+'. Показана длительность сна.</p>';
  if(!model.count) h+='<p class="muted">За этот период записей нет. Можно выбрать другой период или добавить показатель на главной.</p>';
  h+=progressDetails(model)+progressDateList(model);
  if((model.kind==='weights'||model.kind==='waist')&&Array.isArray(P().milestones))h+='<details class="progress-records"><summary>Ориентиры программы</summary><ul class="list">'+P().milestones.map(function(m){return '<li><span>'+esc(m.when)+'</span><span>'+esc(model.kind==='weights'?m.weight:m.waist)+'</span></li>';}).join('')+'</ul></details>';
  return h;
}
function selectProgressPoint(date){
  if(S.tab==='progress'){
    S.progress.selected=date;var model=progressModel(),detail=document.getElementById('progress-detail');if(detail) detail.outerHTML=progressDetails(model); redrawProgress();
  }else if(S.tab==='history'){S.strengthSelected=date;var detail=document.getElementById('progress-detail');if(detail)detail.outerHTML=strengthDetails(strengthModel());redrawProgress();}
}
function redrawProgress(){
  var host=document.getElementById('progress-chart-wrap');if(!host||!window.SportProgressView) return;
  if(S.tab==='progress'){var targets=progressTargets();host.innerHTML=SportProgressView.chart(progressModel(),{width:progressWidth(),selectedDate:S.progress.selected,goal:S.progress.kind==='steps'?targets.steps:S.progress.kind==='sleep'?targets.sleep:null});}
  else if(S.tab==='history'&&S.exSel){var state=strengthModel();host.innerHTML=SportProgressView.chart(state.model,{width:progressWidth(),selectedDate:S.strengthSelected,title:state.ex&&state.ex.name});}
}
function strengthModel(){
  var ex=findEx(S.exSel),mode=ex&&ex.noWeight?'reps':(S.strengthMode||'weight'),rows={},series=[];
  if(ex) sortedDates(false).filter(function(d){return d<=todayStr();}).forEach(function(d){
    var entries=filled(S.workouts[d].sets&&S.workouts[d].sets[ex.id]);if(mode==='weight')entries=entries.filter(function(r){return typeof r.w==='number'&&isFinite(r.w)&&r.w>=0;});if(!entries.length)return;
    var best=entries.slice().sort(function(a,b){return mode==='reps'?b.r-a.r||(b.w||0)-(a.w||0):(b.w||0)-(a.w||0)||b.r-a.r;})[0];rows[d]=best;series.push([d,mode==='reps'?best.r:(best.w||0),'Тренировка']);
  });
  return {ex:ex,mode:mode,rows:rows,model:SportProgress.build('waist',series,{today:todayStr(),period:S.strengthPeriod,cycleStart:P().start})};
}
function strengthDetails(state){
  var date=S.strengthSelected,row=state.rows[date];
  if(!date)return '<p class="small muted" id="progress-detail">Веди пальцем по графику — покажу подход и тренировку.</p>';
  return '<section id="progress-detail" class="progress-detail" aria-live="polite"><b>'+esc(fmtDateI.format(parseYmd(date)))+'</b><p>'+esc(row?setTxt(state.ex,row):'Записи по этому упражнению нет')+'</p><button type="button" class="text-button" data-act="progress-edit" data-date="'+date+'">Открыть тренировку</button></section>';
}
function renderStrengthProgress(){
  var state=strengthModel(),ex=state.ex,model=state.model;if(!ex)return '';
  var known=model.points.filter(function(p){return p.value!=null;}),last=known[known.length-1],lastRow=last&&state.rows[last.date],previous=null,comparison='Нет сопоставимого подхода за период';
  if(lastRow){
    for(var i=known.length-2;i>=0;i--){var r=state.rows[known[i].date];if((!ex.noWeight&&r.r===lastRow.r)||(r.w||0)===(lastRow.w||0)){previous={date:known[i].date,row:r};break;}}
    if(previous){var delta=!ex.noWeight&&previous.row.r===lastRow.r?(lastRow.w||0)-(previous.row.w||0):lastRow.r-previous.row.r;comparison=signed(delta,!ex.noWeight&&previous.row.r===lastRow.r?(ex.unit||'кг'):repsWord(ex))+' к '+fmtShort(previous.date)+' · '+setTxt(ex,previous.row);}
  }
  var h=progressPeriods(S.strengthPeriod);
  if(!ex.noWeight)h+='<div class="progress-periods" role="group" aria-label="Что показать в упражнении">'+[['weight','Вес'],['reps','Повторы']].map(function(x){return '<button type="button" data-act="strength-mode" data-mode="'+x[0]+'" aria-pressed="'+(state.mode===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
  h+='<div class="progress-summary"><div><span>Последний лучший подход'+(last?' · '+esc(fmtShort(last.date)):'')+'</span><strong>'+esc(lastRow?setTxt(ex,lastRow):'—')+'</strong></div></div><p class="small muted">'+esc(comparison)+'</p><p class="small muted">'+esc(state.mode==='weight'?'Рабочий вес лучших подходов · '+(ex.unit||'кг'):repsWord(ex)+' лучшего подхода')+'. Каждая замена упражнения учитывается отдельно.</p>';
  h+='<div id="progress-chart-wrap">'+SportProgressView.chart(model,{width:progressWidth(),selectedDate:S.strengthSelected,title:ex.name})+'</div>'+strengthDetails(state);
  var labels={};Object.keys(state.rows).forEach(function(d){labels[d]=setTxt(ex,state.rows[d]);});
  return h+progressDateList(model,labels);
}
function renderHistory(){
  var p=P(),all=allExercises();
  if(!S.exSel||!findEx(S.exSel)) S.exSel=all.length?all[0].ex.id:null;
  var h='<div class="field"><label for="ex-select">Упражнение</label><select id="ex-select">';
  var hasData=function(id){ return Object.keys(S.workouts).some(function(d){ var w=S.workouts[d]; return filled(w.sets&&w.sets[id]).length>0; }); };
  var shown={};
  sessionKeys().forEach(function(k){ var s=p.sessions[k]; if(!s) return; h+='<optgroup label="'+esc(s.title)+'">'+s.items.map(function(ex){
    var o='<option value="'+ex.id+'"'+(ex.id===S.exSel?' selected':'')+'>'+esc(ex.name)+'</option>'; shown[ex.id]=1;
    (ex.alts||[]).forEach(function(a){ if(!shown[a.id]&&hasData(a.id)){ shown[a.id]=1; o+='<option value="'+a.id+'"'+(a.id===S.exSel?' selected':'')+'>   замена: '+esc(a.name)+'</option>'; } });
    return o; }).join('')+'</optgroup>'; });
  var past={};
  pastSlots().forEach(function(a){ [a.ex].concat(a.ex.alts||[]).forEach(function(e){ if(!shown[e.id]&&hasData(e.id)){ shown[e.id]=1; (past[a.cycle]=past[a.cycle]||[]).push(e); } }); });
  Object.keys(past).forEach(function(t){ h+='<optgroup label="'+esc(t)+'">'+past[t].map(function(e){ return '<option value="'+e.id+'"'+(e.id===S.exSel?' selected':'')+'>'+esc(e.name)+'</option>'; }).join('')+'</optgroup>'; });
  h+='</select></div>';
  var ex=findEx(S.exSel);
  if(ex){
    var sess=[]; sortedDates(false).forEach(function(d){ var rows=filled(S.workouts[d].sets&&S.workouts[d].sets[ex.id]); if(rows.length) sess.push({d:d,rows:rows}); });
    if(sess.length){
      h+=renderStrengthProgress();
      h+='<div class="panel tbl"><table><thead><tr><th>Дата</th><th>Подходы</th></tr></thead><tbody>';
      sess.slice().reverse().slice(0,20).forEach(function(s){ h+='<tr><td>'+esc(fmtShort(s.d))+'</td><td>'+esc(s.rows.map(function(r){ return setTxt(ex,r); }).join(' · '))+'</td></tr>'; });
      h+='</tbody></table></div>';
    } else h+='<div class="panel"><p class="muted small">Записей по этому упражнению пока нет. Они появятся после первой тренировки.</p></div>';
  }
  var recent=sortedDates(true).filter(function(d){ var w=S.workouts[d],n=0; Object.keys(w.sets||{}).forEach(function(k){ n+=filled(w.sets[k]).length; }); return n>0||(w.run&&w.run.min)||w.note; }).slice(0,14);
  h+='<p class="sec">Последние тренировки</p>';
  if(recent.length){
    h+='<div class="panel"><ul class="list">';
    recent.forEach(function(d){
      var w=S.workouts[d],n=0; Object.keys(w.sets||{}).forEach(function(k){ n+=filled(w.sets[k]).length; });
      var parts=[]; if(n) parts.push(n+' '+plural(n,'подход','подхода','подходов'));
      if(w.run&&w.run.min) parts.push(fmtN(w.run.min)+' мин'+(w.run.km?' · '+fmtN(w.run.km)+' км':''));
      h+='<li><span>'+esc(fmtDay(d))+' · '+esc(typeTitle(doneType(d)))+'</span><span>'+esc(parts.join(' · ')||'заметка')+'</span></li>';
    });
    h+='</ul></div>';
  } else h+='<div class="panel"><p class="muted small">Здесь будет список тренировок и пробежек.</p></div>';
  return h;
}

/* ---------- render: progress tab ---------- */
var TYPE_MARK={A:'A',L:'Н',B:'B',GA:'A',GL:'Н',GB:'B',run:'б'};
function statsWidth(){ return progressWidth(); }
function statsWeek(k){ var p=P(); var from=addDays(p.start,7*(k-1)); return {from:from,to:addDays(from,6)}; }
function estimateDay(d){ var m=S.estimates[d.slice(0,7)],x=m&&m.days&&m.days[d]; return x&&x.total&&x.total.complete?x.total:null; }
// Adaptive weight model: every week aims at last week's real average minus the chosen pace.
function weightModel(){
  var p=P(),today=todayStr(),goal=(p.goals||{}).weight,k=Math.max(1,Math.min(p.weeks,weekOf(today)));
  var series=bodySeries('weights').filter(function(x){return x[0]<=today;}),weeks=SportStats.adaptiveWeeks(series,goal,p.weeks),pace=SportStats.pace(series,today);
  return {goal:goal,k:k,today:today,series:series,weeks:weeks,cur:weeks[k-1],pace:pace,advice:goal?SportStats.weightAdvice(weeks,k,goal.perWeek):null};
}
function statsGoals(k,weeks){
  var w=statsWeek(k),today=todayStr(),gym=0,run=0,steps=[],sleep=[],protein=[];
  for(var d=w.from;d<=w.to;d=addDays(d,1)){
    var wo=S.workouts[d];
    if(d<=today&&SportStats.recorded(wo)){ if(doneType(d)==='run') run++; else if(isGymType(doneType(d))) gym++; }
    var st=bodyGet(d,'steps'),sl=bodyGet(d,'sleep'),e=estimateDay(d);
    if(d<today&&st!=null) steps.push(st);
    if(d<=today&&sl!=null) sleep.push(sl);
    if(e&&typeof e.p==='number') protein.push(e.p);
  }
  var avg=function(a){ return a.length?a.reduce(function(s,x){return s+x;},0)/a.length:null; };
  return SportStats.weekGoals({goals:(P().goals||{}).week,gym:gym,run:run,steps:avg(steps),sleep:avg(sleep),protein:avg(protein),weight:weeks[k-1]});
}
var PACES=[[1,'быстро'],[0.75,'активно'],[0.5,'умеренно'],[0.25,'мягко'],[0,'держать вес'],[-0.25,'набор']];
function paceTxt(v){ return v===0?'держать вес':(v>0?'−':'+')+fmtN(Math.abs(v))+' кг/нед'; }
function paceBlock(m){
  var g=m.goal,h='<button type="button" class="text-button st-pace-btn" data-act="pace-open" aria-expanded="'+!!S.paceOpen+'">Темп цели: '+esc(paceTxt(g.perWeek))+' · изменить</button>';
  if(S.paceOpen) h+='<div class="st-paces" role="group" aria-label="Темп цели">'+PACES.map(function(x){return '<button type="button" data-act="pace-set" data-pace="'+x[0]+'" aria-pressed="'+(g.perWeek===x[0])+'"><b>'+esc(x[0]===0?'0':(x[0]>0?'−':'+')+fmtN(Math.abs(x[0])))+'</b><small>'+esc(x[1])+'</small></button>';}).join('')+'</div><p class="small muted">Цель следующей недели считается от твоего фактического среднего. Сохраняется в программе и синхронизируется.</p>';
  return h;
}
function weightCard(m){
  var c=m.cur;if(!c) return '';
  var h='<div class="st-target"><span>Неделя '+c.week+' · '+esc(fmtShort(c.from))+' – '+esc(fmtShort(c.to))+'</span><b>'+fmtN(Math.round(c.target*10)/10)+' кг <small>цель среднего · коридор '+fmtN(Math.round(c.low*10)/10)+'–'+fmtN(Math.round(c.high*10)/10)+'</small></b>';
  var now=c.partial!=null?'Сейчас '+fmtN(Math.round(c.partial*100)/100)+' кг, '+c.n+' '+plural(c.n,'замер','замера','замеров')+(c.avg==null?' (предварительно)':'')+'.':'';
  var pc=m.pace?' Реальный темп за 3 недели: '+signed(m.pace.perWeek,'кг/нед')+' (±'+fmtN(m.pace.se)+').':'';
  h+='<p>'+esc(now+pc)+(c.basis==='actual'?' Цель — от твоего среднего прошлой недели.':'')+'</p>';
  if(m.advice) h+='<p class="st-advice '+m.advice.kind+'">'+esc(m.advice.text)+'</p>';
  return h+paceBlock(m)+'</div>';
}
function weightReadout(m){
  var d=S.statsSel;if(!d) return '<p class="small muted" id="st-weight-read">Нажми на график, чтобы увидеть день.</p>';
  var v=bodyGet(d,'weights'),tr=SportStats.trendLine(m.series,d,d,3.5)[0];
  return '<p class="small" id="st-weight-read" aria-live="polite"><b>'+esc(fmtDay(d))+'</b>: '+(v!=null?fmtN(v)+' кг':'замера нет')+(tr?' · тренд '+fmtN(Math.round(tr[1]*10)/10):'')+'</p>';
}
// Old saved values ('2w', 'cycle') map to the new history periods.
function statsRange(){ var r=S.statsRange; return r==='4w'||r==='3m'||r==='all'?r:'3m'; }
function cycleMarks(){ var p=P(),out=[]; ((p&&p.past)||[]).concat(p?[p]:[]).forEach(function(c,i,all){ if(c.start&&i>0) out.push({date:c.start,label:'цикл '+(i+1)}); }); return out; }
function weightChartFor(m,width){
  var from=m.series.length?m.series[0][0]:addDays(m.today,-30);
  return SportStats.weightChart({width:width,series:m.series,weeks:m.weeks,today:m.today,range:statsRange(),marks:cycleMarks(),trend:SportStats.trendLine(m.series,from,m.today,3.5),forecast:SportStats.forecast(m.pace,addDays(m.today,7)),selected:S.statsSel});
}
// Main lifts follow the slot: after a swap the chosen exercise is shown with its own history.
function liftInfo(id){ var ex=findEx(id),inf=SportMuscles.info(id,ex&&ex.name); return {ex:ex,muscles:inf.muscles,eq:inf.eq,assisted:inf.eq==='assisted'||/противовес/.test(String(ex&&ex.unit||''))}; }
function bestE1rm(ex,rows,d){
  if(liftInfo(ex.id).assisted) return null;
  var bw=ex.bw?(bodyGet(d,'weights')!=null?bodyGet(d,'weights'):lastBodyBefore('weights',d)):null,best=null;
  SportStats.workingSets(rows).forEach(function(r){ var w=ex.bw?(bw!=null?bw+(r.w||0):null):r.w,e=SportStats.e1rm(w,r.r); if(e!=null&&(!best||e>best.e)) best={e:e,row:r}; });
  return best;
}
function strengthRows(){
  var p=P(),today=todayStr(),ids=((p.goals||{}).lifts)||sessionKeys().map(function(k){var s=p.sessions[k];return s&&s.items[0]&&s.items[0].id;}).filter(Boolean),rows=[],prior=(p.goals||{}).prior||{};
  ids.forEach(function(id){
    var slot=null; allExercises().forEach(function(a){ if(a.ex.id===id) slot=a.ex; });
    var ex=slot?effEx(slot,slotChoice(slot,addDays(today,1))):findEx(id); if(!ex||ex.noWeight) return;
    // A plate held on the body (hyperextension, crunch) is not a lift with a meaningful 1RM.
    if(liftInfo(ex.id).eq==='plate') return;
    var pts=[];
    sortedDates(false).filter(function(d){return d<=today;}).forEach(function(d){ var b=bestE1rm(ex,S.workouts[d].sets&&S.workouts[d].sets[ex.id],d); if(b) pts.push({d:d,e:b.e,row:b.row}); });
    if(!pts.length) return;
    var pr=prior[ex.id],pe=pr?SportStats.e1rm(pr.w,pr.r):null,fit=SportStats.logFit(pts.map(function(x){return [x.d,x.e];})),curve=[];
    if(fit) for(var d=pts[0].d;d<=addDays(pts[pts.length-1].d,14);d=addDays(d,2)) curve.push([d,fit.at(d)]);
    rows.push({ex:ex,slot:slot,points:pts,prior:pe,priorDate:pr&&pr.date,curve:curve,fit:fit});
  });
  return rows;
}
function strengthSection(width){
  var lifts=strengthRows();if(!lifts.length) return '';
  var h='<section class="st-sec" aria-labelledby="st-str"><div class="st-head"><h3 id="st-str">Сила</h3><span>оценка 1ПМ, кг</span></div><div class="st-lifts">'+lifts.map(function(l){
    var pts=l.points,last=pts[pts.length-1],first=pts[0],pct=l.prior?Math.round(last.e/l.prior*100):null,proj=l.fit?l.fit.at(addDays(last.d,14)):null;
    var sub=fmtShort(last.d)+' · '+setTxt(l.ex,last.row)+(l.ex.bw?' + вес тела':'');
    var tags=(l.ex.isAlt?'<i class="st-tag">замена</i>':'')+(pct!=null?'<i class="st-tag'+(pct>=100?' up':'')+'">'+pct+' % от '+esc(l.priorDate?fmtShort(l.priorDate):'прежнего')+'</i>':'')+(proj!=null&&proj>last.e+0.5?'<i class="st-tag soft">через 2 нед ≈'+fmtN(Math.round(proj))+'</i>':'');
    return '<button type="button" class="st-lift" data-act="exercise-history" data-ex="'+esc(l.ex.id)+'"><span>'+esc(l.ex.name)+'<small>'+esc(sub)+'</small>'+(tags?'<span class="st-tags">'+tags+'</span>':'')+'</span>'+SportStats.liftChart({width:120,points:pts.map(function(x){return [x.d,x.e];}),fit:l.curve,prior:l.prior})+'<b>'+fmtN(Math.round(last.e))+(pts.length>1?'<small>'+esc(signed(last.e-first.e,''))+'</small>':'')+'</b></button>';
  }).join('')+'</div>';
  h+='<div class="st-legend"><span><i class="lg-trend"></i>1ПМ по тренировкам</span><span><i class="lg-fc"></i>кривая роста</span><span><i class="lg-prior"></i>уровень до перерыва</span></div>';
  h+='<p class="small muted">1ПМ = вес × (1 + повторы / 30), только рабочие подходы до 15 повторов; разминка (легче 70 % рабочего веса) не считается. Сила растёт быстро в начале и медленнее потом, поэтому кривая логарифмическая — она появляется после трёх тренировок. Вес штанги записывается вместе с грифом.</p>';
  // Strength and weight together: going down on the scale while lifts hold or grow is a good cut.
  var idx=SportStats.strengthIndex(lifts.map(function(l){return l.points.map(function(x){return [x.d,x.e];});}));
  if(idx.length>=2){
    var m=weightModel(),tr=SportStats.trendLine(m.series,idx[0][0],todayStr(),3.5),base=tr.length?tr[0][1]:null;
    var wl=base?tr.filter(function(x,i){return i%2===0||i===tr.length-1;}).map(function(x){return [x[0],Math.round((x[1]/base-1)*1000)/10];}):[];
    var s=idx[idx.length-1][1],w=wl.length?wl[wl.length-1][1]:null;
    h+='<div class="st-sub"><b>Сила и вес</b><span>'+esc('сила '+signed(s,'%')+(w!=null?' · вес '+signed(w,'%'):''))+'</span></div>'+SportStats.indexChart({width:width,lines:[{cls:'st-idx-s',label:'Сила',points:idx},{cls:'st-idx-w',label:'Вес',points:wl}]})+
      '<div class="st-legend"><span><i class="lg-idx-s"></i>сила, среднее по упражнениям</span><span><i class="lg-idx-w"></i>тренд веса</span></div><p class="small muted">Вес вниз, сила ровно или вверх — уходит жир, мышцы остаются.</p>';
  }
  return h+'</section>';
}
function weekSessions(from,to){ var out=[],today=todayStr(); for(var d=from;d<=to&&d<=today;d=addDays(d,1)){ var w=S.workouts[d]; if(w&&w.sets) out.push(w.sets); } return out; }
function volumeSection(width){
  var p=P(),today=todayStr(),mode=S.statsVol||'muscles',off=S.statsVolWeek||0,h='';
  var seg='<div class="st-seg" role="group" aria-label="Как считать объём">'+[['muscles','Мышцы'],['types','Тренировки']].map(function(x){return '<button type="button" data-act="stats-vol" data-mode="'+x[0]+'" aria-pressed="'+(mode===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
  h+='<section class="st-sec" aria-labelledby="st-vol"><div class="st-head"><h3 id="st-vol">Объём</h3>'+seg+'</div>';
  if(mode==='types'){
    var groups=sessionKeys().filter(function(t){return p.sessions[t];}).map(function(t){
      return {label:p.sessions[t].title,data:sortedDates(false).filter(function(d){return d<=today&&typeOf(d)===t;}).map(function(d){return {date:d,t:SportStats.workingTonnage(S.workouts[d].sets,function(id){return liftInfo(id).assisted;})};}).filter(function(x){return x.t>0;})};
    });
    var tv=SportStats.typeVolume({width:width,groups:groups});
    return h+(tv||'<p class="muted small">Тренировок с весами пока нет.</p>')+'<p class="small muted">Вес × повторы рабочих подходов. Каждая тренировка сравнивается только с прошлой такой же; процент — к предыдущей.</p></section>';
  }
  var mon=addDays(monday(today),7*off),from=mon,to=addDays(mon,6),cur=SportStats.muscleSets(weekSessions(from,to),liftInfo),prev=SportStats.muscleSets(weekSessions(addDays(from,-7),addDays(from,-1)),liftInfo);
  var rows=SportMuscles.MUSCLES.filter(function(m){return cur[m.key]||prev[m.key];}).map(function(m){var s=cur[m.key]||0;return {name:m.name,sets:s,prev:prev[m.key]||0,zone:SportMuscles.zone(s).key};});
  var canNext=off<0,canPrev=Object.keys(S.workouts).some(function(d){return d<from;});
  h+='<div class="st-weeknav"><button type="button" class="btn-ghost" data-act="stats-volweek" data-d="-1"'+(canPrev?'':' disabled')+' aria-label="Прошлая неделя">‹</button><span>'+esc(off===0?'Эта неделя':fmtShort(from)+' – '+fmtShort(to))+'</span><button type="button" class="btn-ghost" data-act="stats-volweek" data-d="1"'+(canNext?'':' disabled')+' aria-label="Следующая неделя">›</button></div>';
  if(!rows.length) return h+'<p class="muted small">На этой неделе подходов с весом пока нет.</p></section>';
  h+=SportStats.muscleChart({width:width,rows:rows,label:'Рабочие подходы на мышцу за неделю'});
  var ph=phaseOf(weekOf(from)).key,low=rows.filter(function(r){return r.sets>0&&r.sets<4;}).map(function(r){return r.name.toLowerCase();});
  h+='<div class="st-legend"><span><i class="lg-grow"></i>10–20 подходов — зона роста</span><span><i class="lg-prev"></i>прошлая неделя</span></div>';
  h+='<p class="small muted">Подходы в неделю: основная мышца — 1, вспомогательная — ½. '+(ph==='intro'?'Сейчас вход в цикл, по 2 подхода, поэтому объём ниже зоны роста — так задумано. ':ph==='deload'?'Разгрузка: объём специально вдвое меньше. ':'')+(low.length&&off===0&&ph!=='intro'?'Мало: '+esc(low.join(', '))+'.':'')+'</p>';
  return h+'</section>';
}
/* Progress v18: four cards (weight, strength and skills, regularity, sleep and steps); details slide up in a sheet.
   Every number comes from one function, so the card, the sheet and the weekly letter agree. */
// Until this week has four weigh-ins (Monday morning, for one) the card shows the last full week instead of a dash.
function weightWeek(){
  var p=P(),goal=(p.goals||{}).weight,series=bodySeries('weights').filter(function(x){return x[0]<=todayStr();}),c=SportStats.weekChange(series,todayStr(),goal);
  if(c.n>=4) return c;
  var prev=SportStats.weekChange(series,addDays(c.from,-1),goal); if(prev.avg==null||prev.n<4) return c;
  prev.fallback=true; prev.curN=c.n; return prev;
}
function weightState(c){ return c.state==='inside'?'в цели':c.state==='faster'?'быстрее цели':c.state==='slower'?'медленнее цели':''; }
function trainingWeeks(){
  var ds=sortedDates(false),today=todayStr(),out=[];
  if(!ds.length) return out;
  for(var mon=monday(ds[0]);mon<=today;mon=addDays(mon,7)){
    var n=0,r=0,days={};
    for(var i=0;i<7;i++){ var d=addDays(mon,i),wo=S.workouts[d]; if(d>today||!SportStats.recorded(wo)) continue; if(doneType(d)==='run'){ r++; days[d]='run'; } else { n++; days[d]='gym'; } }
    out.push({from:mon,n:n,run:r,days:days});
  }
  return out;
}
// Exercises of this cycle whose last session hit the top of the range in every set: time for the next step.
function readySlots(){
  var p=P(),out=[],seen={};
  allExercises().forEach(function(a){
    var ex=effEx(a.ex,slotChoice(a.ex,addDays(todayStr(),1))); if(seen[ex.id]) return; seen[ex.id]=1;
    var last=lastSession(ex.id,addDays(todayStr(),1)); if(!last||last.date<p.start) return;
    out.push({ex:ex,last:last,ok:reachedTop(ex,last)});
  });
  return out;
}
function skillRows(){
  var p=P(),prog=(p.programs||[])[0],keys=prog?prog.sessions:sessionKeys(),out=[];
  keys.forEach(function(k){ var s=p.sessions[k]; if(!s) return; s.items.forEach(function(slot){
    var ex=effEx(slot,slotChoice(slot,addDays(todayStr(),1))); if(!ex.noWeight&&!ex.bw) return;
    var hist=[]; sortedDates(false).forEach(function(d){ var rows=filled(S.workouts[d].sets&&S.workouts[d].sets[ex.id]); if(rows.length) hist.push({d:d,best:rows.reduce(function(m,r){return Math.max(m,r.r);},0),w:maxW(rows)}); });
    if(hist.length) out.push({ex:ex,slot:slot,hist:hist});
  }); });
  return out;
}
function liftRows(){ return strengthRows().filter(function(l){ return !l.ex.bw; }); }
function card(kind,label,answer,tone,state,hero,unit,spark,foot){
  return '<button type="button" class="pg-card glass" data-act="sheet-open" data-sheet="'+kind+'"><span class="chev" aria-hidden="true">'+uiIcon('right')+'</span><span class="pg-lbl">'+esc(label)+'</span>'+
    '<span class="pg-ans">'+esc(answer)+(state?' <span class="'+tone+'">· '+esc(state)+'</span>':'')+'</span>'+
    '<span class="pg-body"><span class="pg-hero">'+hero+'<small>'+esc(unit)+'</small></span><span class="pg-spark">'+spark+'</span></span>'+(foot?'<span class="pg-foot">'+foot+'</span>':'')+'</button>';
}
function ladderBar(step,n){ var h='<span class="ladder" aria-label="ступень '+step+' из '+n+'">'; for(var i=1;i<=n;i++) h+='<i'+(i<=step?' class="on"':'')+'></i>'; return h+'</span>'; }
function weeksDots(weeks){
  var list=weeks.slice(-6),W=150,H=72,col=W/Math.max(1,list.length),s=12,g='';
  list.forEach(function(w,i){ var cx=col*(i+0.5); for(var k=0;k<3;k++) g+='<circle class="pg-dot'+(k<w.n?' on':'')+'" cx="'+cx.toFixed(1)+'" cy="'+(H-14-(k+1)*(s+4)+s/2)+'" r="'+s/2+'"/>'; for(var j=0;j<Math.min(2,w.run);j++) g+='<circle class="pg-run" cx="'+(cx-4+j*8).toFixed(1)+'" cy="'+(H-5)+'" r="2.5"/>'; });
  return '<svg class="pg-svg" viewBox="0 0 '+W+' '+H+'" aria-hidden="true">'+g+'</svg>';
}
function weekWeightSpark(series){
  var wk={},today=todayStr(); series.forEach(function(p){ if(p[0]>=addDays(monday(today),-21)){ var m=monday(p[0]); (wk[m]=wk[m]||[]).push(p[1]); } });
  var pts=Object.keys(wk).sort().filter(function(m){return wk[m].length>=4||m===monday(today);}).map(function(m){ return [m,wk[m].reduce(function(a,b){return a+b;},0)/wk[m].length]; });
  if(pts.length<2) return '';
  var W=170,H=56,lo=Math.min.apply(null,pts.map(function(p){return p[1];}))-0.3,hi=Math.max.apply(null,pts.map(function(p){return p[1];}))+0.3;
  var x=function(i){return 6+i*(W-44)/(pts.length-1);},y=function(v){return 6+(hi-v)*(H-12)/(hi-lo);};
  var line=pts.map(function(p,i){return (i?'L':'M')+x(i).toFixed(1)+' '+y(p[1]).toFixed(1);}).join(' '),last=pts[pts.length-1];
  return '<svg class="pg-svg" viewBox="0 0 '+W+' '+H+'" aria-hidden="true"><path class="pg-area" d="'+line+' L'+x(pts.length-1).toFixed(1)+' '+H+' L'+x(0)+' '+H+' Z"/><path class="pg-line" d="'+line+'"/>'+pts.map(function(p,i){return '<circle class="pg-pt'+(i===pts.length-1?' last':'')+'" cx="'+x(i).toFixed(1)+'" cy="'+y(p[1]).toFixed(1)+'" r="'+(i===pts.length-1?4:2.5)+'"/>';}).join('')+'<text class="pg-val" x="'+(x(pts.length-1)+8).toFixed(1)+'" y="'+(y(last[1])+4).toFixed(1)+'">'+fmtN(Math.round(last[1]*10)/10)+'</text></svg>';
}
function sleepWeek(){ var today=todayStr(),mon=monday(today),v=[],pv=[]; for(var i=0;i<7;i++){ var d=addDays(mon,i),q=addDays(mon,i-7); if(d<=today&&bodyGet(d,'sleep')!=null) v.push(bodyGet(d,'sleep')); if(bodyGet(q,'sleep')!=null) pv.push(bodyGet(q,'sleep')); } var a=function(x){return x.length?x.reduce(function(s,y){return s+y;},0)/x.length:null;};
  // Monday before the first synced night: show last week rather than a dash, like the weight card.
  if(!v.length&&pv.length) return {avg:a(pv),n:pv.length,prev:null,fallback:true};
  return {avg:a(v),n:v.length,prev:a(pv)}; }
function stepsWeek(){ var today=todayStr(),mon=monday(today),v=[]; for(var i=0;i<7;i++){ var d=addDays(mon,i); if(d<today&&bodyGet(d,'steps')!=null) v.push(bodyGet(d,'steps')); } if(!v.length){ for(var j=1;j<=7;j++){ var q=addDays(today,-j); if(bodyGet(q,'steps')!=null) v.push(bodyGet(q,'steps')); } } return v.length?v.reduce(function(s,y){return s+y;},0)/v.length:null; }
function hm(h){ var m=Math.round(h*60); return Math.floor(m/60)+' ч '+pad(m%60)+' мин'; }
/* Progress v22 «Неделя к неделе» (decided 25.11.2026): cards answer with weekly numbers; a week answers from four
   entries, otherwise last week does and the running week gets its own line. Charts in the sheets follow the finger. */
function hmS(h){ var m=Math.round(h*60); return Math.floor(m/60)+':'+pad(m%60); }
function cardW(){ return Math.max(240,progressWidth()-34); }
function sheetW(){ return Math.max(240,Math.min(window.innerWidth||375,600)-32); }
function pgCard(kind,label,head,body){
  return '<button type="button" class="pg-card glass" data-act="sheet-open" data-sheet="'+kind+'"><span class="chev" aria-hidden="true">'+uiIcon('right')+'</span><span class="pg-lbl">'+label+'</span>'+(head?'<span class="pg-ans">'+head+'</span>':'')+body+'</button>';
}
function weightData(){
  var p=P(),goal=(p.goals||{}).weight,today=todayStr(),series=bodySeries('weights').filter(function(x){return x[0]<=today;});
  var weeks=SportStats.weeklyMeans(series,today),c=weightWeek(),base=c.fallback?c.avg:c.prevAvg;
  // This week's goal zone hangs off the last full week's mean.
  return {goal:goal,today:today,series:series,weeks:weeks,c:c,changes:SportStats.weekChanges(weeks,goal,today),zone:base!=null&&c.zone?{lo:base+c.zone[0],hi:base+c.zone[1]}:null};
}
function weightHead(c){ return c.shown!=null?esc(signed(c.shown,'кг'))+(c.fallback?' за прошлую неделю':' за неделю')+(c.state?' <span class="'+(c.state==='inside'?'good':'warn')+'">· '+esc(weightState(c))+'</span>':''):c.n+' из 4 замеров'; }
// Skill goal (program.json goals.skill): per line the first session of the cycle against the last one.
function bestRow(rows,kg){ var b=null; rows.forEach(function(r){ var w=r.w||0,bw=b?(b.w||0):0; if(!b||(kg?w>bw||(w===bw&&r.r>b.r):r.r>b.r||(r.r===b.r&&w>bw))) b=r; }); return b; }
function bestCmp(a,b,kg){ var aw=a.w||0,bw=b.w||0; return kg?(aw!==bw?aw-bw:a.r-b.r):(a.r!==b.r?a.r-b.r:aw-bw); }
function bestTxt(r,kg){ return kg?fmtN(r.w||0)+'×'+r.r:(r.w?'+'+fmtN(r.w)+'×':'')+r.r; }
function skillLines(){
  var p=P(),cfg=(p.goals||{}).skill,today=todayStr(),rows=[]; if(!cfg||!cfg.rows) return null;
  cfg.rows.forEach(function(r){
    var ids=r.ids||[r.id],hist=[],seen={};
    sortedDates(false).forEach(function(d){ var w=S.workouts[d]; if(d<p.start||d>today||!w||!w.sets) return; ids.forEach(function(id){ var rs=filled(w.sets[id]); if(rs.length){ hist.push({d:d,id:id,rows:rs}); seen[id]=1; } }); });
    if(!hist.length) return;
    var ex=findEx(hist[hist.length-1].id)||{},kg=!ex.noWeight&&!ex.bw,heavy=!ex.noWeight,many=Object.keys(seen).length>1;
    // `steps` in the config marks a harder variant logged under the same id (pike on the floor → feet on a bench).
    var notes=r.steps||{},nd=Object.keys(notes).sort(),noteAt=function(d){ var n=null; nd.forEach(function(k){ if(k<=d) n=notes[k]; }); return n; };
    // A new ladder step or added weight is a harder exercise, not a drop: it is labelled, never shown as a fall.
    hist.forEach(function(x,i){
      var e=findEx(x.id),pv=hist[i-1]; x.note=noteAt(x.d); if(many&&e) x.name=e.name; else if(x.note) x.name=x.note;
      if(!pv) return;
      if(x.id!==pv.id) x.step=ids.indexOf(x.id)>ids.indexOf(pv.id)?'ступень ↑':'ступень ↓';
      else if(x.note!==pv.note) x.step='ступень ↑';
      else if(heavy&&!kg){ var wa=bestRow(pv.rows,true).w||0,wb=bestRow(x.rows,true).w||0; if(wa!==wb) x.step=wb?'+'+fmtN(wb)+' кг':'без веса'; }
    });
    rows.push({label:r.label||ex.name||ids[0],goal:r.goal||null,ids:ids,hist:hist,kg:kg,heavy:heavy,unit:ex.repsUnit==='с'?'с':kg?'кг':'повт.'});
  });
  return {cfg:cfg,rows:rows};
}
function trainingItems(weeks,k,gymMin){
  var by={},cur=monday(todayStr()),out=[]; weeks.forEach(function(w){ by[w.from]=w; });
  for(var i=k-1;i>=0;i--){ var mon=addDays(cur,-7*i),w=by[mon]||{n:0,run:0},now=mon===cur;
    out.push({lab:now?'эта':SportCharts.dm(mon),top:w.n?String(w.n):'',parts:[{v:w.n,cls:w.n>=gymMin?'good'+(now?' soft':''):'mut'},{v:w.run,cls:'run'}],
      read:SportCharts.span(mon)+' · <b>'+w.n+' '+plural(w.n,'тренировка','тренировки','тренировок')+'</b>'+(w.run?' · бег '+w.run:'')}); }
  return out;
}
function trainingMax(items){ return Math.max(5,Math.max.apply(null,items.map(function(b){ return b.parts[0].v+b.parts[1].v; }))+1); }
// Sleep counts tonight's night; steps of today are not a full day yet.
function recData(kind){ var today=todayStr(),ser=bodySeries(kind).filter(function(x){ return kind==='steps'?x[0]<today:x[0]<=today; }),weeks=SportStats.weeklyMeans(ser,today); return {series:ser,weeks:weeks,pick:SportStats.weekPick(weeks,today,4)}; }
function recHead(kind,avg,goal){
  if(avg==null) return kind==='sleep'?'Сон':'Шаги';
  var ok=avg>=goal; return (kind==='sleep'?'Сон '+hm(avg):'Шаги '+thousands(Math.round(avg/100)*100))+' <span class="'+(ok?'good':'warn')+'">· '+(ok?'в цели':'ниже цели'+(kind==='sleep'?' '+fmtN(goal)+' ч':''))+'</span>';
}
function pairRow(t,v,max,goal,fmt,cls){ return '<span class="pair-t">'+esc(t)+'</span><span class="pair-b"><i class="'+cls+'" data-w="'+Math.min(100,v/max*100).toFixed(1)+'"></i>'+(goal?'<em data-l="'+Math.min(100,goal/max*100).toFixed(1)+'"></em>':'')+'</span><span class="pair-v">'+esc(fmt(v))+'</span>'; }
function recPair(kind,goal){
  var d=recData(kind),pk=d.pick,fmt=kind==='sleep'?hmS:function(v){ return thousands(Math.round(v/100)*100); };
  if(!pk.week) return {html:'',part:pk.part};
  var vals=[pk.week.avg].concat(pk.prev?[pk.prev.avg]:[]),max=Math.max(goal*(kind==='sleep'?1.15:1.5),Math.max.apply(null,vals))*1.05;
  return {html:'<span class="pg-sub">'+recHead(kind,pk.week.avg,goal)+'</span><span class="pair">'+pairRow(SportCharts.span(pk.week.from),pk.week.avg,max,goal,fmt,'')+(pk.prev?pairRow(SportCharts.span(pk.prev.from),pk.prev.avg,max,goal,fmt,'prev'):'')+'</span>',part:pk.part};
}
function renderStats(){
  var p=P(),g=(p.goals||{}).week||{},today=todayStr(),weeks=trainingWeeks(),cw=weeks[weeks.length-1]||{n:0,run:0};
  var minGym=g.gymMin||2,str=SportStats.streak(weeks,today,minGym),ready=readySlots(),ok=ready.filter(function(r){return r.ok;});
  var wd=weightData(),c=wd.c,sinceM=SportProgress.build('weights',wd.series,{today:today,period:'all'}).sinceStart;
  var h='<div class="ses-head"><h2>Прогресс</h2></div>';
  // Weight: the line of weekly means (chosen 26.11 over bars); the weekly bars live in the sheet.
  var wFoot=[c.fallback?'эта неделя: '+c.curN+' из 4 замеров':'',sinceM!=null?signed(sinceM,'кг')+' всего':''].filter(Boolean).join(' · ');
  h+=pgCard('weight','Вес',weightHead(c),(c.avg!=null?'<span class="pg-hero">'+fmtN(Math.round(c.avg*10)/10)+'<small>кг · '+SportCharts.span(c.from)+'</small></span>':'')+
    SportCharts.weightLine({card:true,width:cardW(),h:150,series:wd.series,weeks:wd.weeks,today:today,from:addDays(monday(today),-28),zone:wd.zone,area:true,marks:cycleMarks()})+(wFoot?'<span class="pg-foot">'+esc(wFoot)+'</span>':''));
  var sk=skillLines();
  if(sk&&sk.rows.length){
    var since=sk.rows.reduce(function(m,r){ return !m||r.hist[0].d<m?r.hist[0].d:m; },null);
    h+=pgCard('skill',esc(sk.cfg.title||'Навык')+' · с '+SportCharts.dm(since),'','<span class="cmp">'+sk.rows.map(function(r){
      // Added weight counts first for weighted and bodyweight-plus-weight lines: +10 × 8 beats 12 × bodyweight.
      var a=r.hist[0],b=r.hist[r.hist.length-1],ba=bestRow(a.rows,r.heavy),bb=bestRow(b.rows,r.heavy),d=bestCmp(bb,ba,r.heavy),one=r.hist.length===1;
      var up=a.id!==b.id?r.ids.indexOf(b.id)>r.ids.indexOf(a.id):a.note!==b.note?true:null,now=bestTxt(bb,r.kg);
      var mark=one?'<span class="cmp-eq">новое</span>':up!==null?'<span class="cmp-step">'+(up?'ступень ↑':'ступень ↓')+'</span>':d>0?'<span class="cmp-up">▲</span>':d<0?'<span class="cmp-eq">↓</span>':'<span class="cmp-eq">=</span>';
      return '<span class="cmp-r"><span>'+esc(r.label)+'</span><span class="cmp-was">'+(one?'':esc(bestTxt(ba,r.kg))+' →')+'</span><span class="cmp-now">'+esc(now)+(now.indexOf('×')<0?' '+r.unit:'')+' '+mark+'</span></span>'; }).join('')+'</span>');
  }
  var names=ok.slice(0,3).map(function(r,i){ var n=r.ex.name.replace(/\s*\(.+\)/,'').split(/[ ,]/)[0]; return i?n.toLowerCase():n; }).join(', ');
  var lift=liftRows()[0],lastL=lift&&lift.points[lift.points.length-1];
  h+=card('strength','Сила и навыки',ok.length?ok.length+' '+plural(ok.length,'упражнение готово','упражнения готовы','упражнений готовы')+' к ступени ↑':'Растём по лесенкам','','',String(ok.length),'из '+ready.length,ladderBar(ok.length,Math.max(ready.length,1)),esc(names?names+(ok.length>3?' и ещё '+(ok.length-3):''):'')+(lastL?esc((names?' · ':'')+lift.ex.name.split(' ')[0].toLowerCase()+' '+setTxt(lift.ex,lastL.row)):''));
  var ti=trainingItems(weeks,8,minGym);
  h+=pgCard('reg','Регулярность',str+' '+plural(str,'неделя','недели','недель')+' подряд <span class="muted">· '+cw.n+' из '+(g.gym||3)+'</span>',SportCharts.weekBars({card:true,width:cardW(),h:120,items:ti,max:trainingMax(ti),goal:g.gym||3,goalLabel:'цель',tick:String}));
  var sp=recPair('sleep',g.sleep||7),tp=recPair('steps',g.steps||8000);
  h+=pgCard('rec','Сон и шаги · неделя к неделе','',sp.html+tp.html+(sp.part?'<span class="pg-foot">Эта неделя: сон '+hmS(sp.part.avg)+' · '+sp.part.n+' '+plural(sp.part.n,'ночь','ночи','ночей')+' из 4</span>':''));
  h+='<section class="glass pg-links">'+[['history','История тренировок'],['body','Вес и замеры'],['reviews','Итоги недели и разборы'],['program','Программа']].map(function(x){ return '<button type="button" class="td-row" data-act="navigate" data-tab="'+x[0]+'"'+(x[0]==='body'?' data-date="'+todayStr()+'"':'')+'><span class="td-row-t">'+x[1]+'</span><span class="td-row-v"></span><span class="chev" aria-hidden="true">'+uiIcon('right')+'</span></button>'; }).join('')+'</section>';
  return h;
}
function sheetRow(label,value,tone,sub){ return '<div class="sh-row"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><b class="'+(tone||'')+'">'+value+'</b></div>'; }
function statSheet(kind){
  var p=P(),g=(p.goals||{}).week||{},today=todayStr(),width=sheetW();
  if(kind==='weight'){
    var wd=weightData(),c=wd.c,series=wd.series,wr=S.wRange==='all'?'all':'6';
    var sinceM=SportProgress.build('weights',series,{today:today,period:'all'}).sinceStart,waist=bodySeries('waist').filter(function(x){return x[0]<=today;});
    var h='<h2>'+weightHead(c)+'</h2>';
    h+='<div class="st-seg sh-seg" role="group" aria-label="Период">'+[['6','6 недель'],['all','Всё время']].map(function(x){return '<button type="button" data-act="w-range" data-range="'+x[0]+'" aria-pressed="'+(wr===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
    // Bars answer «in pace?» week by week; the line below shows where the weight goes. Both follow the finger.
    var chs=wr==='all'?wd.changes:wd.changes.slice(-6);
    if(chs.length) h+=SportCharts.weightChange({width:width,h:170,items:chs});
    h+='<h3>Средний вес по неделям</h3>'+SportCharts.weightLine({width:width,h:170,series:series,weeks:wd.weeks,today:today,from:wr==='all'?null:addDays(monday(today),-42),zone:wd.zone,area:true,marks:cycleMarks()});
    if(c.fallback) h+=sheetRow('Эта неделя',c.curN+' из 4 замеров','muted');
    h+=sheetRow(c.fallback?'Средний за прошлую неделю':'Средний за неделю',(c.avg!=null?fmtN(Math.round(c.avg*10)/10)+' кг':'—')+' <small>'+c.n+' из 7</small>');
    if(c.shown!=null) h+=sheetRow('К прошлой неделе',esc(signed(c.shown,'кг')),c.state==='inside'?'good':'warn');
    if(sinceM!=null) h+=sheetRow('Всего',esc(signed(sinceM,'кг')));
    if(waist.length) h+=sheetRow('Талия',fmtN(waist[waist.length-1][1])+' см'+(waist.length>1?' <small>'+esc(signed(waist[waist.length-1][1]-waist[0][1],''))+' всего</small>':''));
    h+='<div class="sh-row"><span>Темп цели '+tipBtn('Цель недели — от '+fmtN(-(c.zone||[0,0])[0])+' до '+fmtN(-(c.zone||[0,0])[1])+' кг к прошлой. Две недели быстрее — +150–200 ккал в день; две медленнее — шаги, потом −150 ккал.','Темп цели')+'</span><b>'+esc(paceTxt(p.goals.weight.perWeek))+'</b></div>';
    h+='<div class="st-paces" role="group" aria-label="Темп цели">'+PACES.map(function(x){return '<button type="button" data-act="pace-set" data-pace="'+x[0]+'" aria-pressed="'+(p.goals.weight.perWeek===x[0])+'"><b>'+esc(x[0]===0?'0':(x[0]>0?'−':'+')+fmtN(Math.abs(x[0])))+'</b><small>'+esc(x[1])+'</small></button>';}).join('')+'</div>';
    return h+'<button type="button" class="sh-link" data-act="navigate" data-tab="body" data-date="'+today+'"><span>Все замеры<small>вес по дням, талия, низ живота</small></span>'+uiIcon('right')+'</button>';
  }
  if(kind==='strength'){
    var ready=readySlots(),ok=ready.filter(function(r){return r.ok;}),h2='<h2>'+(ok.length?ok.length+' '+plural(ok.length,'упражнение готово','упражнения готовы','упражнений готовы')+' к ступени ↑':'Сила и навыки')+'</h2>';
    if(ok.length) h2+='<h3>Готовы ↑ '+tipBtn('Во всех подходах прошлой тренировки — верх диапазона. Следующую ступень выбери через «Заменить» на экране тренировки.','Готовы к ступени')+'</h3>'+ok.map(function(r){ return sheetRow(esc(r.ex.name),'<span class="good">↑</span>','',esc(r.last.rows.map(function(x){return x.r;}).join(' · ')+(r.ex.repsUnit?' '+r.ex.repsUnit:'')+(r.ex.incText?' → '+r.ex.incText:''))); }).join('');
    var sk=skillRows();
    if(sk.length) h2+='<h3>Навыки</h3>'+sk.map(function(s){ var a=s.hist[s.hist.length-1],b=s.hist[s.hist.length-2],u=s.ex.repsUnit==='с'?' с':'',arrow=!b?'<small>новое</small>':a.best>b.best?'<span class="good">↑</span>':a.best<b.best?'<span class="muted">↓</span>':'<span class="muted">→</span>';
      var lad=s.slot.ladder&&s.slot.ladder.length?ladderBar(Math.max(1,s.slot.ladder.indexOf(s.ex.id)+1),s.slot.ladder.length):'';
      return '<button type="button" class="sh-row skill" data-act="exercise-history" data-ex="'+esc(s.ex.id)+'"><span>'+esc(s.ex.name)+'<small>'+esc(fmtShort(a.d))+'</small></span><b>'+(a.w?'+'+fmtN(a.w)+' × ':'')+a.best+u+' '+arrow+'</b>'+lad+'</button>'; }).join('');
    var lifts=liftRows();
    if(lifts.length) h2+='<h3>Зал '+tipBtn('Лучший рабочий подход тренировки, стрелка — к прошлому разу. Расчётный максимум: вес × (1 + повторы / 30).','Зал')+'</h3>'+lifts.map(function(l){ var a=l.points[l.points.length-1],b=l.points[l.points.length-2],arrow=!b?'':a.e>b.e+0.4?'<span class="good">↑</span>':a.e<b.e-0.4?'<span class="muted">↓</span>':'<span class="muted">→</span>';
      return '<button type="button" class="sh-row" data-act="exercise-history" data-ex="'+esc(l.ex.id)+'"><span>'+esc(l.ex.name)+'<small>'+esc(fmtShort(a.d)+(b?' · прошлый '+setTxt(l.ex,b.row):''))+'</small></span><b>'+esc(setTxt(l.ex,a.row))+' '+arrow+'</b></button>'; }).join('');
    // Load per muscle in three states; the exact fractional sets stay under ⓘ.
    var mon=monday(today),cur=SportStats.muscleSets(weekSessions(mon,addDays(mon,6)),liftInfo),mus=SportMuscles.MUSCLES.filter(function(x){return cur[x.key];});
    if(mus.length) h2+='<h3>Нагрузка за неделю '+tipBtn('Рабочие подходы на мышцу: основная — 1, вспомогательная — ½. Мало — меньше 4, много — больше 20.','Нагрузка')+'</h3><div class="mus">'+mus.map(function(x){ var z=SportMuscles.zone(cur[x.key]).key,t=z==='low'?'мало':z==='high'?'много':'норма'; return '<span class="mus-'+(z==='low'?'low':z==='high'?'high':'ok')+'">'+esc(x.name)+' · '+t+'</span>'; }).join('')+'</div>';
    return h2;
  }
  if(kind==='skill'){
    var sk=skillLines(); if(!sk) return '';
    var h5='<h2>'+esc(sk.cfg.title||'Навык')+'</h2>'+(sk.cfg.goal?'<p class="sh-sub">'+esc(sk.cfg.goal)+'</p>':'');
    sk.rows.forEach(function(r){ h5+='<h3>'+esc(r.label)+'</h3>'+SportCharts.exLine({width:width,h:120,hist:r.hist,today:today,kg:r.kg,unit:r.unit,goal:r.goal,label:r.label}); });
    var cps=(sk.cfg.checkpoints||[]).slice().sort(function(a,b){ return a.date<b.date?-1:1; }),next=cps.filter(function(x){ return !x.done&&x.date>=today; })[0];
    if(cps.length) h5+='<h3>Контрольные точки</h3><div class="cp">'+cps.map(function(x){ return '<div class="cp-p'+(x.done?' done':x===next?' next':x.date<today?' past':'')+'"><b>'+esc(SportCharts.dm(x.date))+'</b><span>'+esc(x.text)+'</span></div>'; }).join('')+'</div>';
    return h5;
  }
  if(kind==='reg'){
    var weeks=trainingWeeks(),str=SportStats.streak(weeks,today,g.gymMin||2),names=['пн','вт','ср','чт','пт','сб','вс'],ti=trainingItems(weeks,10,g.gymMin||2);
    var h3='<h2>'+str+' '+plural(str,'неделя','недели','недель')+' подряд '+tipBtn('Неделя засчитана с '+(g.gymMin||2)+' тренировок. Пропуск — пауза, счёт не сгорает.','Регулярность')+'</h2>';
    h3+=SportCharts.weekBars({width:width,h:160,items:ti,max:trainingMax(ti),goal:g.gym||3,goalLabel:'цель '+(g.gym||3),tick:String,label:'Тренировки по неделям'});
    h3+='<h3>По дням</h3><div class="reg-grid"><span></span>'+names.map(function(n){return '<span class="rg-h">'+n+'</span>';}).join('');
    weeks.slice(-6).forEach(function(w){ h3+='<span class="rg-h">'+Number(w.from.slice(8))+'</span>'; for(var i=0;i<7;i++){ var d=addDays(w.from,i); h3+='<span class="rg-c '+(w.days[d]||(d>today?'fut':''))+'" title="'+esc(fmtShort(d))+'"></span>'; } });
    h3+='</div><div class="rg-legend"><span><i class="rg-c gym"></i>тренировка</span><span><i class="rg-c run"></i>бег</span></div>';
    var cw=weeks[weeks.length-1]||{n:0,run:0},tot=weeks.reduce(function(s,w){return s+w.n;},0),runs=weeks.reduce(function(s,w){return s+w.run;},0);
    return h3+sheetRow('Эта неделя',cw.n+' из '+(g.gym||3)+' · бег '+cw.run,'good')+sheetRow('Всего',tot+' '+plural(tot,'тренировка','тренировки','тренировок')+' · '+runs+' '+plural(runs,'пробежка','пробежки','пробежек'));
  }
  if(kind==='rec'){
    var kd=S.statsDaily||'sleep',rk=S.recRange==='13'?13:6,rd=recData(kd),pk=rd.pick,goal=kd==='sleep'?(g.sleep||7):(g.steps||8000),cur=monday(today);
    var fmt=kd==='sleep'?hm:function(v){ return thousands(Math.round(v/100)*100); },tone=function(v){ return v>=goal?'good':kd==='sleep'&&v<6?'warn':'mut'; };
    var h4='<h2>'+recHead(kd,pk.week?pk.week.avg:null,goal)+'</h2>';
    h4+='<div class="st-seg sh-seg" role="group" aria-label="Показатель">'+[['sleep','Сон'],['steps','Шаги']].map(function(x){return '<button type="button" data-act="stats-daily" data-kind="'+x[0]+'" aria-pressed="'+(kd===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
    h4+='<div class="st-seg sh-seg" role="group" aria-label="Период">'+[['6','6 недель'],['13','3 месяца']].map(function(x){return '<button type="button" data-act="rec-range" data-range="'+x[0]+'" aria-pressed="'+(String(rk)===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
    // Weekly averages; a week with fewer than four entries is drawn faint and says so in the readout.
    var byR={},items=[],mons=[]; rd.weeks.forEach(function(w){ byR[w.from]=w; });
    for(var j=rk-1;j>=0;j--){ var mon=addDays(cur,-7*j),w=byR[mon],full=w&&w.n>=4; mons.push(mon);
      items.push({lab:mon===cur?'эта':SportCharts.dm(mon),top:w&&full?(kd==='sleep'?hmS(w.avg):Math.round(w.avg/1000)+'к'):'',parts:[{v:w?w.avg:0,cls:full?tone(w.avg):'mut soft'}],
        read:SportCharts.span(mon)+(w?' · <b>'+fmt(w.avg)+(kd==='steps'?' шагов':'')+'</b>'+(full?'':' · '+w.n+' из 4'):' · нет данных')}); }
    var top=Math.max.apply(null,items.map(function(b){ return b.parts[0].v; }));
    h4+=rd.weeks.length?SportCharts.weekBars({width:width,h:170,items:items,max:kd==='sleep'?Math.max(8,top*1.1):Math.max(goal*1.4,top*1.1),goal:goal,def:pk.week?mons.indexOf(pk.week.from):null,labelEvery:rk>8?2:1,
      tick:kd==='sleep'?function(v){ return v+' ч'; }:function(v){ return v?Math.round(v/1000)+'к':'0'; },label:kd==='sleep'?'Сон по неделям':'Шаги по неделям'}):'<p class="muted small">Записей пока нет.</p>';
    if(pk.week) h4+=sheetRow(SportCharts.span(pk.week.from),fmt(pk.week.avg),tone(pk.week.avg)==='mut'?'':tone(pk.week.avg));
    if(pk.prev) h4+=sheetRow(SportCharts.span(pk.prev.from),fmt(pk.prev.avg));
    if(pk.part) h4+=sheetRow('Эта неделя · '+pk.part.n+' из 4',fmt(pk.part.avg),'muted');
    if(kd==='sleep') h4+='<div class="sh-row"><span>Ночей меньше 6 ч '+tipBtn('Ночь меньше 6 часов — вместо зала прогулка.','Короткий сон')+'</span><b>'+rd.series.filter(function(x){return x[1]<6&&x[0]>=cur;}).length+'</b></div>';
    else h4+=sheetRow('Цель',thousands(goal));
    return h4+'<button type="button" class="sh-link" data-act="metric-open" data-metric="'+kd+'"><span>'+(kd==='sleep'?'Сон по дням':'Шаги по дням')+'<small>все записи и график за любой период</small></span>'+uiIcon('right')+'</button>';
  }
  return '';
}
/* ---------- render: program ---------- */
function renderProgram(){
  var p=P(),end=addDays(p.start,p.weeks*7-1);
  var h='<div class="ses-head"><h2>'+esc(p.title)+'</h2><span>'+esc(fmtLong(p.start))+' – '+esc(fmtLong(end))+'</span></div>';
  h+='<div class="phases">'+p.phases.map(function(ph){ var n=ph.to-ph.from+1; return '<div class="'+ph.key+'"><b>'+esc(ph.name)+'</b>'+(n>1?'нед. '+ph.from+'–'+ph.to:'нед. '+ph.from)+'</div>'; }).join('')+'</div>';
  h+='<div class="panel"><ul class="list">'+p.phases.map(function(ph){ return '<li><span>'+esc(ph.name)+'</span><span>'+esc(ph.hint)+'</span></li>'; }).join('')+'</ul></div>';
  var names={1:'Пн',2:'Вт',3:'Ср',4:'Чт',5:'Пт',6:'Сб',7:'Вс'};
  h+='<p class="sec">Неделя</p><div class="panel"><ul class="list">';
  for(var i=1;i<=7;i++){ var k=p.schedule[String(i)]||'rest'; var extra=k==='run'&&p.run&&p.run.days&&p.run.days[String(i)]?p.run.days[String(i)]:''; h+='<li><span>'+names[i]+'</span><span>'+esc(typeTitle(k))+(extra?' · '+esc(extra):'')+'</span></li>'; }
  h+='</ul>'+(p.minimum?'<p class="small mt8"><b>Минимум на плохую неделю:</b> '+esc(p.minimum)+'</p>':'')+'</div>';
  sessionKeys().forEach(function(k){
    var s=p.sessions[k]; if(!s) return;
    h+='<p class="sec">'+esc(s.title)+(s.sub?' · '+esc(s.sub):'')+'</p><div class="panel tbl"><table><thead><tr><th>#</th><th>Упражнение</th><th>Подходы</th><th>Отдых</th></tr></thead><tbody>';
    s.items.forEach(function(ex,i){ var ss=supersetNote(s.items,i); var alts=(ex.alts||[]).map(function(a){ return a.name; }).join(', '); h+='<tr><td>'+(i+1)+'</td><td>'+esc(ex.name)+'<span class="sub">'+esc([ss,alts?'Замены: '+alts:''].filter(Boolean).join(' · '))+'</span></td><td>'+ex.sets+' × '+esc(dash(ex.reps))+(ex.perSide?' на ст.':'')+'</td><td>'+esc(ex.rest)+'</td></tr>'; });
    h+='</tbody></table></div>';
    if(s.after) h+='<p class="small muted">'+esc(s.after)+'</p>';
  });
  if(p.run) h+='<p class="sec">Бег</p><div class="panel"><p class="small">'+esc(p.run.note||'')+'</p></div>';
  if(p.progression&&p.progression.length) h+='<p class="sec">Как прибавлять вес</p><div class="panel"><ol class="rules">'+p.progression.map(function(r){ return '<li>'+esc(r)+'</li>'; }).join('')+'</ol></div>';
  if(p.rules&&p.rules.length) h+='<p class="sec">Правила</p><div class="panel"><ol class="rules">'+p.rules.map(function(r){ return '<li>'+esc(r)+'</li>'; }).join('')+'</ol></div>';
  var n=p.nutrition;
  if(n){
    h+='<p class="sec">Питание</p><div class="panel"><ul class="list">'+
      '<li><span>Калории</span><span>~'+n.targets.kcal+' ккал</span></li>'+
      '<li><span>Белок</span><span>'+n.targets.protein+' г</span></li>'+
      '<li><span>Жиры</span><span>'+esc(n.targets.fat)+'</span></li>'+
      '<li><span>Углеводы</span><span>'+esc(n.targets.carbs)+'</span></li>'+
      (n.targets.fiber?'<li><span>Клетчатка</span><span>'+esc(n.targets.fiber)+'</span></li>':'')+
      (p.stepsTarget?'<li><span>Шаги</span><span>'+esc(p.stepsTarget)+' в день</span></li>':'')+
      '<li><span>Вода</span><span>'+esc(n.targets.water)+'</span></li></ul></div>';
    if(n.rules&&n.rules.length) h+='<div class="panel"><ol class="rules">'+n.rules.map(function(r){ return '<li>'+esc(r)+'</li>'; }).join('')+'</ol></div>';
    if(n.shopping&&n.shopping.length) h+='<p class="sec">Покупки на неделю</p><div class="panel"><ul class="rules">'+n.shopping.map(function(r){ return '<li>'+esc(r)+'</li>'; }).join('')+'</ul></div>';
  }
  return h;
}

/* ---------- Apple Health import: a separate layer, never manual body data ---------- */
function healthCandidate(parsed){
  var previous=S.health[parsed.date]||{},out=Object.assign({},previous,parsed);
  if(parsed.steps==null&&healthNumber(previous,'steps')!=null) out.steps=previous.steps;
  if(parsed.sleepHours==null&&healthNumber(previous,'sleepHours')!=null){
    out.sleepHours=previous.sleepHours; out.sleepIntervals=previous.sleepIntervals||[];
  }
  ['activeKcal','exerciseMin'].forEach(function(k){ if(parsed[k]==null&&healthNumber(previous,k)!=null) out[k]=previous[k]; });
  return out;
}
function healthSame(a,b){
  var normalized=function(x){
    if(!x) return null;
    return {date:x.date,source:x.source,steps:x.steps==null?null:x.steps,activeKcal:x.activeKcal==null?null:x.activeKcal,exerciseMin:x.exerciseMin==null?null:x.exerciseMin,sleepHours:x.sleepHours==null?null:x.sleepHours,sleepIntervals:(Array.isArray(x.sleepIntervals)?x.sleepIntervals:[]).map(function(i){return {start:i.start,end:i.end};})};
  };
  return JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
}
function renderHealthPreview(){
  var parsed=S.healthPreview;
  if(!parsed) return '';
  var candidate=healthCandidate(parsed),empty=parsed.steps==null&&parsed.sleepHours==null&&parsed.activeKcal==null&&parsed.exerciseMin==null;
  var h='<section class="panel health-preview" aria-labelledby="health-preview-title"><h3 id="health-preview-title">Проверь перед импортом</h3><dl class="health-preview-values">'+
    '<div><dt>Дата</dt><dd id="health-preview-date">'+esc(fmtDateI.format(parseYmd(parsed.date)))+'</dd></div>'+
    '<div><dt>Источник</dt><dd id="health-preview-source">'+esc(parsed.source)+'</dd></div>'+
    '<div><dt>Шаги</dt><dd id="health-preview-steps">'+(candidate.steps==null?'Нет данных':thousands(candidate.steps))+(parsed.steps==null&&candidate.steps!=null?'<small>Сохранится предыдущий импорт</small>':'')+'</dd></div>'+
    '<div><dt>Сон</dt><dd id="health-preview-sleep">'+(candidate.sleepHours==null?'Нет данных':fmtN(candidate.sleepHours)+' ч')+(parsed.sleepHours==null&&candidate.sleepHours!=null?'<small>Сохранится предыдущий импорт</small>':'')+'</dd></div>'+
    '<div><dt>Активность</dt><dd id="health-preview-activity">'+(candidate.activeKcal==null&&candidate.exerciseMin==null?'Нет данных':[candidate.activeKcal!=null?thousands(candidate.activeKcal)+' ккал':'',candidate.exerciseMin!=null?candidate.exerciseMin+' мин':''].filter(Boolean).join(' · '))+'</dd></div></dl>';
  var manual=[];
  if(bodyManual(parsed.date,'steps')!=null) manual.push('шаги — '+thousands(bodyManual(parsed.date,'steps')));
  if(bodyManual(parsed.date,'sleep')!=null) manual.push('сон — '+fmtN(bodyManual(parsed.date,'sleep'))+' ч');
  if(manual.length) h+='<p class="small muted" id="health-manual-warning">Уже внесено вручную: '+esc(manual.join('; '))+'. Ручные значения останутся основными, импорт будет сохранён отдельно.</p>';
  if(empty) return h+'<p class="small muted mt12" id="health-empty">В этой вставке нет шагов и сна. Ничего не будет изменено.</p></section>';
  if(healthSame(S.health[parsed.date],candidate)) h+='<p class="small muted mt12" id="health-already-imported">Эти данные уже импортированы. Повтор не создаст записей и не запустит отправку.</p>';
  return h+'<p class="small muted mt12">Изменится только отдельная запись Apple Health за эту дату.</p><div class="row mt12"><button class="btn" type="button" data-act="health-apply">Импортировать</button></div></section>';
}
function paintHealthPreview(){
  var preview=document.getElementById('health-preview'),error=document.getElementById('health-error');
  if(preview) preview.innerHTML=renderHealthPreview();
  if(error){ error.textContent=S.healthError; error.hidden=!S.healthError; }
}
function previewHealthText(){
  S.healthPreview=null; S.healthPreviewText=''; S.healthError='';
  try{
    if(!window.SportHealth||typeof window.SportHealth.parse!=='function') throw new Error('Модуль импорта не загрузился. Обнови страницу и попробуй снова.');
    S.healthPreview=window.SportHealth.parse(S.healthText);
    S.healthPreviewText=S.healthText;
  }catch(e){ S.healthError=e.message||'Не получилось прочитать данные. Проверь вставленный текст.'; }
  paintHealthPreview();
}
function applyHealthPreview(){
  var parsed=S.healthPreview;
  if(!parsed||S.healthPreviewText!==S.healthText){ S.healthError='Сначала проверь вставленные данные.'; paintHealthPreview(); return; }
  if(parsed.steps==null&&parsed.sleepHours==null&&parsed.activeKcal==null&&parsed.exerciseMin==null){ S.healthError='В этой вставке нет шагов, сна и активности для импорта.'; paintHealthPreview(); return; }
  var candidate=healthCandidate(parsed),previous=S.health[parsed.date],same=healthSame(previous,candidate),count=0;
  if(!same){
    if(parsed.steps!=null&&(!previous||previous.steps!==candidate.steps)) count++;
    if(parsed.sleepHours!=null&&(!previous||previous.sleepHours!==candidate.sleepHours||JSON.stringify(previous.sleepIntervals||[])!==JSON.stringify(candidate.sleepIntervals||[]))) count++;
    ['activeKcal','exerciseMin'].forEach(function(k){ if(parsed[k]!=null&&(!previous||previous[k]!==candidate[k])) count++; });
    var path='health/'+parsed.date+'.json',data=ensureFile(path,{});
    Object.assign(data,candidate); S.health[parsed.date]=data; touchPath(path);
  }
  S.healthNotice={date:parsed.date,text:(same?'Эти данные уже импортированы. Новых показателей: 0.':'Импортировано показателей: '+count+'.')+' Дата: '+fmtLong(parsed.date)+'. Ручные записи сохранены.'};
  S.healthPreview=null; S.healthPreviewText=''; S.healthError='';
  navigate('body',parsed.date);
}
function readHealthClipboard(){
  if(!navigator.clipboard||!navigator.clipboard.readText){ S.healthError='Вставь текст вручную в поле выше.'; paintHealthPreview(); return; }
  var sequence=++S.healthReadSequence;
  navigator.clipboard.readText().then(function(text){
    if(S.tab!=='health'||sequence!==S.healthReadSequence) return;
    S.healthText=text;
    var input=document.getElementById('health-json'); if(input) input.value=text;
    previewHealthText();
  }).catch(function(){
    if(S.tab==='health'&&sequence===S.healthReadSequence){ S.healthError='Не удалось прочитать буфер. Нажми на поле и выбери «Вставить».'; paintHealthPreview(); }
  });
}
function renderHealth(){
  return '<button class="back-link" type="button" data-act="navigate" data-tab="settings">'+uiIcon('back')+'Настройки</button>'+
    '<div class="ses-head"><h2>Сон и шаги из Apple Health</h2></div><p class="small muted" id="health-import-hint">Вставь результат команды на iPhone. Сначала проверь дату и значения, затем нажми «Импортировать».</p>'+
    '<p><a class="text-button" href="health-setup.html" target="_blank" rel="noopener noreferrer">Как настроить команду на iPhone</a></p>'+
    '<div class="field"><label for="health-json">Данные из команды</label><textarea id="health-json" rows="8" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="health-import-hint" placeholder="SPORT_HEALTH_V1…">'+esc(S.healthText)+'</textarea></div>'+
    '<div class="row"><button class="btn" type="button" data-act="health-preview">Проверить данные</button>'+(navigator.clipboard&&navigator.clipboard.readText?'<button class="text-button" type="button" data-act="health-clipboard">Вставить из буфера</button>':'')+'</div>'+
    '<p class="small health-import-error" id="health-error" role="alert"'+(S.healthError?'':' hidden')+'>'+esc(S.healthError)+'</p><div id="health-preview">'+renderHealthPreview()+'</div>';
}

/* ---------- render: settings ---------- */
function renderSettings(){
  var c=Store.cfg,n=pendingCount();
  var h='<div class="ses-head"><h2>Настройки</h2><span>Стекло · версия 22</span></div>';
  h+='<div class="panel"><h3>Apple Health</h3><p class="small muted mt8">Импорт сна и шагов из «Здоровья» через команду на iPhone. Ручные значения сохраняют приоритет.</p><div class="row mt8"><button class="btn" type="button" data-act="health-open">Импортировать сон и шаги</button><a class="text-button" href="health-setup.html" target="_blank" rel="noopener noreferrer">Инструкция</a></div></div>';
  h+='<div class="panel"><h3>Копия данных</h3><p class="small muted mt8">Все записи, включая ожидающие синхронизации. Токен доступа в файл не включается.</p><div class="row mt8"><button type="button" class="btn" data-act="download-backup">Скачать копию данных</button><button type="button" class="btn-ghost" data-act="download-upgrade-backup">Копия до обновления</button></div><p class="small muted mt8" id="backup-msg">'+esc(backupError)+'</p></div>';
  if(Store.state==='error'&&Store.err) h+='<div class="banner">'+esc(Store.err)+'</div>';
  h+='<div class="panel form">'+
    '<div class="field"><label for="cfg-owner">Владелец</label><input class="txt" id="cfg-owner" value="'+esc(c.owner)+'" autocomplete="off" autocapitalize="off" spellcheck="false"></div>'+
    '<div class="field"><label for="cfg-repo">Приватный репозиторий</label><input class="txt" id="cfg-repo" value="'+esc(c.repo)+'" autocomplete="off" autocapitalize="off" spellcheck="false"></div>'+
    '<div class="field"><label for="cfg-branch">Ветка</label><input class="txt" id="cfg-branch" value="'+esc(c.branch)+'" autocomplete="off" autocapitalize="off" spellcheck="false"></div>'+
    '<div class="field"><label for="cfg-token">Токен GitHub</label><input class="txt" id="cfg-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="'+(hasToken()?'сохранён · вставь новый, чтобы заменить':'github_pat_…')+'"></div>'+
    '<div class="row"><button class="btn" type="button" data-act="save-cfg">Сохранить и синхронизировать</button>'+(hasToken()?'<button class="btn-ghost" type="button" data-act="forget-token">Удалить токен</button>':'')+'</div>'+
    '</div>';
  h+='<div class="panel"><ul class="list">'+
    '<li><span>Последняя синхронизация</span><span>'+(Store.lastSync?esc(fmtWhen(Store.lastSync)):'ещё не было')+'</span></li>'+
    '<li><span>Ждут отправки</span><span>'+n+'</span></li>'+
    '<li><span>Файлов в телефоне</span><span>'+Object.keys(Store.files).length+'</span></li>'+
    '</ul><div class="row mt8"><button class="btn-ghost" type="button" data-act="sync">Синхронизировать сейчас</button><button class="btn-ghost" type="button" data-act="copy">Скопировать все данные</button></div>'+
    '<p class="small muted mt6" id="copy-msg"></p><textarea id="copy-area" rows="6" readonly hidden></textarea></div>';
  h+='<p class="sec">Как получить токен</p><div class="panel"><ol class="rules">'+
    '<li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>'+
    '<li>Repository access: <b>Only select repositories</b> → <code>'+esc(c.repo)+'</code>.</li>'+
    '<li>Permissions → Repository permissions → <b>Contents: Read and write</b>. Больше ничего не нужно.</li>'+
    '<li>Срок действия — год. Скопируй токен и вставь его сюда.</li>'+
    '</ol><p class="small muted mt8">Вставляй токен в приложение, открытое с иконки на экране «Домой». У иконки своё хранилище, отдельное от Safari. Токен хранится только в этом телефоне.</p></div>';
  return h;
}
function exportJSON(){ return JSON.stringify({exportedAt:new Date().toISOString(),program:S.program,workouts:S.workouts,body:S.body,food:S.food,health:S.health},null,2); }
function downloadBackup(before){
  var msg=document.getElementById('backup-msg');
  try{
    var data=before?JSON.parse(localStorage.getItem(DAILY_BACKUP_KEY)||localStorage.getItem(UPGRADE_BACKUP_KEY)||'null'):{cfg:Store.cfg,files:Store.files,pending:Store.pending,dailyDrafts:Store.dailyDrafts,lastSync:Store.lastSync};
    if(!data){ if(msg) msg.textContent='Копии до обновления нет. Можно скачать текущие записи.'; return; }
    var c=data.cfg||{},out={format:LS_KEY,exportedAt:new Date().toISOString(),cfg:{owner:c.owner,repo:c.repo,branch:c.branch},files:data.files||{},pending:data.pending||{},lastSync:data.lastSync||0};
    if(data.dailyDrafts&&Object.keys(data.dailyDrafts).length)out.dailyDrafts=data.dailyDrafts;
    var url=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'})),a=document.createElement('a');
    a.href=url; a.download='sport-'+(before?'before-update-':'backup-')+todayStr()+'.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); },60000);
    if(msg) msg.textContent='Копия подготовлена. Сохрани файл в «Файлы».';
  }catch(e){ if(msg) msg.textContent='Не удалось скачать копию. Используй «Скопировать все данные» ниже.'; }
}
function copyData(){
  var txt=exportJSON(),msg=document.getElementById('copy-msg'),ta=document.getElementById('copy-area');
  var fallback=function(){ if(msg) msg.textContent='Скопировать автоматически не получилось: выдели текст ниже и скопируй.'; if(ta){ ta.hidden=false; ta.value=txt; ta.focus(); ta.select(); } };
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ if(msg) msg.textContent='Скопировано. Можно вставить в чат с Claude.'; },fallback);
  else fallback();
}

/* ---------- render: root ---------- */
function renderReviews(){
  var path=S.reviewPath,article=path&&SportReviews.isPath(path)&&SportReviews.article(Store.files[path],path);
  if(path){
    var back='<button type="button" class="back-link" data-act="review-list">'+uiIcon('back')+'Все разборы</button>';
    if(!article)return back+'<div class="empty"><b>Разбор пока не загружен</b>Подключись к сети и нажми «Обновить разборы».<div class="mt12"><button class="btn" type="button" data-act="sync">Обновить разборы</button></div></div>';
    return back+'<article class="review-article"><span class="review-kind">'+esc(article.kind)+'</span><h2 class="review-title" tabindex="-1">'+esc(article.title)+'</h2>'+article.html+'</article>';
  }
  var items=SportReviews.list(Store.files),h='<section class="reviews-head"><h2 tabindex="-1" id="reviews-title">Разборы</h2><p>Итоги недели, питание и рекомендации. Загруженные тексты можно читать без сети.</p></section>';
  if(!items.length)h+='<div class="empty"><b>Разборов пока нет</b>'+(hasToken()?'Новые письма появятся здесь после синхронизации.':'Подключи GitHub в настройках, чтобы загрузить разборы из своего журнала.')+'</div>';
  else h+='<ol class="review-list">'+items.map(function(item){return '<li><button type="button" class="review-card" data-act="review-open" data-path="'+esc(item.path)+'"><small>'+esc(item.kind)+'</small><b>'+esc(item.title)+'</b><span>Читать →</span></button></li>';}).join('')+'</ol>';
  h+='<div class="review-sync"><button class="btn-ghost" type="button" data-act="'+(hasToken()?'sync':'open-settings')+'">'+(hasToken()?'Обновить разборы':'Подключить GitHub')+'</button></div>';
  return h;
}
function render(){
  if(window.SportCharts) SportCharts.reset();
  renderHeader(); paintTabs(); paintSync(); document.body.classList.remove('sheet-open');
  if(S.tab==='settings'){ view.innerHTML=renderSettings(); return; }
  if(S.tab==='health'){ view.innerHTML=renderHealth(); return; }
  if(S.tab==='reviews'){ view.innerHTML=renderReviews(); return; }
  if(!P()){
    var h;
    if(!hasToken()) h='<div class="empty"><b>Подключи GitHub</b>Программа и записи хранятся в твоём приватном репозитории. Один раз вставь токен, и журнал загрузится.<div class="mt12"><button class="btn" type="button" data-act="open-settings">Открыть настройки</button></div></div>';
    else if(Store.state==='error') h='<div class="empty"><b>Не получилось загрузить программу</b>'+esc(Store.err)+'<div class="row mt12"><button class="btn" type="button" data-act="sync">Повторить</button><button class="btn-ghost" type="button" data-act="open-settings">Настройки</button></div></div>';
    else h='<div class="empty"><b>Загружаю журнал</b>Программа и записи подтягиваются из GitHub.</div>';
    view.innerHTML=h; return;
  }
  var out='';
  if(['body','history','program'].indexOf(S.tab)>=0) out+='<button type="button" class="back-link" data-act="navigate" data-tab="stats">'+uiIcon('back')+'Прогресс</button>';
  if(S.tab==='body'&&S.healthNotice&&S.healthNotice.date===S.date) out+='<p class="small muted" data-health-notice role="status">'+esc(S.healthNotice.text)+'</p>';
  if(S.tab!=='overview'&&!hasToken()&&pendingCount()) out+='<div class="banner">Записи пока только в этом телефоне. Подключи GitHub в настройках, чтобы они не потерялись.</div>';
  if(S.tab==='overview') out+=renderOverview();
  else if(S.tab==='today') out+=renderToday();
  else if(S.tab==='food') out+=renderFood();
  else if(S.tab==='body') out+=renderBody();
  else if(S.tab==='history') out+=renderHistory();
  else if(S.tab==='progress') out+=renderProgress();
  else if(S.tab==='stats') out+=renderStats();
  else out+=renderProgram();
  // A re-render inside an open sheet (period, pace, sleep/steps) keeps its scroll position.
  var oldSh=view.querySelector('.sh:not(.sh-tip)'),shTop=oldSh?oldSh.scrollTop:0,fresh=S.sheetAnim;
  view.innerHTML=out+renderSheets();
  var newSh=view.querySelector('.sh:not(.sh-tip)'); if(newSh&&!fresh) newSh.scrollTop=shTop;
  paintMeters(); if(S.tab==='stats') paintStagger();
}
function soft(){
  var a=document.activeElement;
  if(a&&view.contains(a)&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.closest('.calendar'))){ renderHeader(); paintSync(); return; }
  render();
}

/* ---------- events ---------- */
tabsEl.addEventListener('click',function(e){
  var b=e.target.closest('button[data-tab]'); if(!b) return;
  navigate(b.dataset.tab);
});
gearEl.addEventListener('click',function(){ if(S.tab==='settings') navigate(S.returnTab); else {S.returnTab=S.tab; navigate('settings');} });
/* Charts follow the finger: touching a chart shows the nearest day or week above it, sliding moves it.
   CSS touch-action:pan-y keeps vertical scrolling; a sideways slide stays with the chart. The chart element is
   never replaced mid-gesture (that would drop the touch), so only the readout line and the guide move. */
var scrub=null;
function scrubWeek(svg,clientX){
  var id=svg.getAttribute('data-scrub'),r=SportCharts.read[id]; if(!r||!r.x.length) return;
  var b=svg.getBoundingClientRect(),vx=(clientX-b.left)*svg.viewBox.baseVal.width/b.width,i=0;
  for(var k=1;k<r.x.length;k++) if(Math.abs(r.x[k]-vx)<Math.abs(r.x[i]-vx)) i=k;
  var ro=document.getElementById('ro-'+id),sl=svg.querySelector('.sel');
  if(ro) ro.innerHTML=r.t[i];
  if(sl){ sl.setAttribute('x1',r.x[i]); sl.setAttribute('x2',r.x[i]); sl.classList.add('on'); }
}
// Day pages (one metric, one exercise): the details under the chart follow the finger, the chart redraws on release.
function scrubProgress(chart,clientX){
  if(S.tab!=='progress'&&S.tab!=='history') return;
  var box=chart.getBoundingClientRect(),vw=chart.viewBox.baseVal.width,x=(clientX-box.left)*vw/box.width,left=Number(chart.dataset.plotLeft),right=Number(chart.dataset.plotRight),model=S.tab==='progress'?progressModel():strengthModel().model;
  if(!model.points.length) return;
  var ratio=Math.max(0,Math.min(1,(x-left)/(right-left))),bar=model.kind==='steps'||model.kind==='sleep',index=bar?Math.min(model.points.length-1,Math.floor(ratio*model.points.length)):Math.round(ratio*(model.points.length-1)),date=model.points[index].date;
  var g=chart.querySelector('.progress-selected-guide'),gx=String(Math.round(Math.max(left,Math.min(right,x))*10)/10);
  if(!g){ g=document.createElementNS('http://www.w3.org/2000/svg','line'); g.setAttribute('class','progress-selected-guide'); g.setAttribute('y1','0'); g.setAttribute('y2',String(chart.viewBox.baseVal.height)); chart.insertBefore(g,chart.firstChild); }
  g.setAttribute('x1',gx); g.setAttribute('x2',gx);
  if(S.tab==='progress'){ if(S.progress.selected===date) return; S.progress.selected=date; var d1=document.getElementById('progress-detail'); if(d1) d1.outerHTML=progressDetails(model); }
  else { if(S.strengthSelected===date) return; S.strengthSelected=date; var d2=document.getElementById('progress-detail'); if(d2) d2.outerHTML=strengthDetails(strengthModel()); }
}
function scrubAt(x){ if(!view.contains(scrub.el)){ scrub=null; return; } if(scrub.el.id==='progress-chart') scrubProgress(scrub.el,x); else scrubWeek(scrub.el,x); }
view.addEventListener('pointerdown',function(e){
  if(!e.isPrimary||e.button>0) return;
  var el=e.target.closest&&e.target.closest('svg[data-scrub],#progress-chart'); if(!el) return;
  scrub={el:el,id:e.pointerId}; try{ el.setPointerCapture(e.pointerId); }catch(err){}
  scrubAt(e.clientX);
});
view.addEventListener('pointermove',function(e){ if(scrub&&e.pointerId===scrub.id) scrubAt(e.clientX); });
function scrubEnd(e){ if(!scrub||e.pointerId!==scrub.id) return; var el=scrub.el; scrub=null; if(el.id==='progress-chart') redrawProgress(); }
view.addEventListener('pointerup',scrubEnd);
view.addEventListener('pointercancel',scrubEnd);
view.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]'); if(!b||b.disabled) return;
  var act=b.dataset.act;
  if(act==='tip'){ S.tip={title:b.dataset.title,text:b.dataset.tip}; S.tipAnim=true; render(); return; }
  if(act==='tip-close'){ S.tip=null; render(); return; }
  if(act==='sheet-open'){ S.sheet=b.dataset.sheet; S.sheetAnim=true; S.statsSel=null; render(); return; }
  if(act==='sheet-close'){ S.sheet=null; render(); return; }
  if(act==='swap-close'){ S.swapOpen=null; render(); return; }
  if(act==='extra-ex-open'){ S.addEx=true; S.sheetAnim=true; render(); return; }
  if(act==='extra-ex-close'){ S.addEx=false; render(); return; }
  // An added exercise is just another key in the day's sets, so the file format stays the same.
  if(act==='extra-ex-add'){ var xw=getW(S.date,true),xid=b.dataset.ex,xe=findEx(xid); if(!xe) return; if(!xw.sets[xid]) xw.sets[xid]=[]; while(xw.sets[xid].length<plannedSets(xe,weekOf(S.date))) xw.sets[xid].push({w:null,r:null}); touchPath('workouts/'+S.date+'.json'); S.addEx=false; render(); var xi=document.getElementById((xe.noWeight?'r-':'w-')+xid+'-0'); if(xi) xi.scrollIntoView({block:'center'}); return; }
  if(act==='ex-del'){
    var zw=getW(S.date,true),zid=b.dataset.ex,zslot=b.dataset.slot,zn=filled(zw.sets[zid]).length;
    if(zn&&!window.confirm('Убрать упражнение и '+zn+' '+plural(zn,'записанный подход','записанных подхода','записанных подходов')+'?')){ closeSwipes(); return; }
    delete zw.sets[zid];
    if(zslot){ zw.skip=zw.skip||{}; zw.skip[zslot]=true; }
    touchPath('workouts/'+S.date+'.json'); render(); return;
  }
  if(act==='ex-restore'){ var rw=S.workouts[S.date]; if(rw&&rw.skip){ delete rw.skip; touchPath('workouts/'+S.date+'.json'); render(); } return; }
  if(act==='extra-ex-del'){ var dw=S.workouts[S.date],did=b.dataset.ex; if(dw&&dw.sets&&dw.sets[did]&&!filled(dw.sets[did]).length){ delete dw.sets[did]; touchPath('workouts/'+S.date+'.json'); render(); } return; }
  if(act==='navigate') navigate(b.dataset.tab,b.dataset.date);
  else if(act==='review-open'){if(!SportReviews.isPath(b.dataset.path))return;var anchor=b.dataset.anchor;S.reviewPath=b.dataset.path;navigate('reviews');var rt=anchor&&document.getElementById('review-heading-'+anchor);if(rt){rt.focus({preventScroll:true});rt.scrollIntoView();}else{rt=view.querySelector('.review-title');if(rt)rt.focus({preventScroll:true});}}
  else if(act==='review-list'){S.reviewPath=null;render();window.scrollTo(0,0);var rl=document.getElementById('reviews-title');if(rl)rl.focus({preventScroll:true});}
  else if(act==='daily-save') saveDaily();
  else if(act==='daily-cancel'){delete Store.dailyDrafts[S.date];delete S.dailyMessage[S.date];persist();render();}
  else if(act==='metric-open'){if(!PROGRESS_INFO[b.dataset.metric])return;S.progress={kind:b.dataset.metric,period:90,returnTab:S.tab,returnDate:S.date,selected:null};navigate('progress');}
  else if(act==='progress-back') navigate(S.progress.returnTab,S.progress.returnDate);
  else if(act==='progress-period'){var period=b.dataset.period==='all'||b.dataset.period==='cycle'?b.dataset.period:Number(b.dataset.period);if(S.tab==='history'){S.strengthPeriod=period;S.strengthSelected=null;}else{S.progress.period=period;S.progress.selected=null;}render();}
  else if(act==='progress-point') selectProgressPoint(b.dataset.date);
  else if(act==='progress-edit'){
    if(S.tab==='history')navigate('today',b.dataset.date);
    else{var kind=S.progress.kind;S.showMeasure=kind==='waist'||kind==='lower';navigate('overview',b.dataset.date);var input=document.getElementById(kind==='weights'?'in-weight':kind==='sleep'?'in-sleep-hours':'in-'+kind);if(input)input.focus({preventScroll:true});}
  }
  else if(act==='strength-mode'){S.strengthMode=b.dataset.mode;S.strengthSelected=null;render();}
  else if(act==='set-ok'){
    var so=getW(S.date,true),sid=b.dataset.ex,si=+b.dataset.i,sex=findEx(sid);
    if(b.dataset.slot){ so.swaps=so.swaps||{}; so.swaps[b.dataset.slot]=sid; }
    var srows=so.sets[sid]||(so.sets[sid]=[]); while(srows.length<=si) srows.push({w:null,r:null});
    if(!(srows[si].r>0)){
      var wi=document.getElementById('w-'+sid+'-'+si),ri=document.getElementById('r-'+sid+'-'+si);
      var sr=int(ri&&ri.value); if(sr==null) sr=int(ri&&ri.placeholder);
      if(!sr){ if(ri) ri.focus(); return; }
      var sw=sex&&sex.noWeight?null:num(wi&&wi.value); if(sw==null&&!(sex&&sex.noWeight)) sw=num(wi&&wi.placeholder);
      // A weighted set without a weight is not a result: ask for the number instead of saving an empty one.
      if(sw==null&&sex&&!sex.noWeight&&!sex.bw&&wi){ wi.focus(); return; }
      srows[si]=Object.assign({},srows[si],{w:sw,r:sr}); touchPath('workouts/'+S.date+'.json');
    }
    render(); startRest(+b.dataset.rest);
  }
  else if(act==='finish'){ S.finishOpen=!S.finishOpen; render(); }
  else if(act==='meal-copy'){
    var yc=yesterdayMeal(S.date,b.dataset.meal); if(!yc) return;
    var fc=foodDay(S.date,true); fc.meals[b.dataset.meal]=JSON.parse(JSON.stringify(yc)); touchFood(S.date); render();
  }
  else if(act==='pick-day'){ persist(); S.date=b.dataset.date; S.showMeasure=false; S.calendarMonth=null; render(); }
  else if(act==='mood'){ var mv=Number(b.dataset.n); bodySet(S.date,'mood',bodyManual(S.date,'mood')===mv?null:mv); touchPath('body/'+S.date.slice(0,7)+'.json'); render(); }
  else if(act==='stats-range'){S.statsRange=b.dataset.range;render();}
  else if(act==='pace-open'){S.paceOpen=!S.paceOpen;render();}
  else if(act==='pace-set'){var pg=P().goals&&P().goals.weight,pv=Number(b.dataset.pace);if(pg&&isFinite(pv)&&pg.perWeek!==pv){pg.perWeek=pv;touchPath('program.json');}S.paceOpen=false;render();}
  else if(act==='stats-vol'){S.statsVol=b.dataset.mode;render();}
  else if(act==='stats-volweek'){S.statsVolWeek=Math.min(0,(S.statsVolWeek||0)+Number(b.dataset.d));render();}
  else if(act==='stats-daily'){S.statsDaily=b.dataset.kind;render();}
  else if(act==='w-range'){S.wRange=b.dataset.range;render();}
  else if(act==='rec-range'){S.recRange=b.dataset.range;render();}
  else if(act==='exercise-history'){ S.exSel=b.dataset.ex; S.strengthSelected=null; navigate('history'); }
  else if(act==='download-backup'||act==='download-upgrade-backup') downloadBackup(act==='download-upgrade-backup');
  else if(act==='health-open') navigate('health');
  else if(act==='health-preview') previewHealthText();
  else if(act==='health-apply') applyHealthPreview();
  else if(act==='health-clipboard') readHealthClipboard();
  else if(act==='prev'||act==='next') selectDate(addDays(S.date,act==='prev'?-1:1),act);
  else if(act==='calendar-toggle'){
    if(S.calendarMonth) closeCalendar();
    else { persist(); S.calendarMonth=S.date.slice(0,7)+'-01'; S.sheetAnim=true; render(); focusDateControl('[data-date="'+S.date+'"]'); }
  }
  else if(act==='calendar-prev'||act==='calendar-next'){
    S.calendarMonth=addMonths(S.calendarMonth,act==='calendar-prev'?-1:1); render(); focusDateControl('[data-act="'+act+'"]');
  }
  else if(act==='calendar-day') selectDate(b.dataset.date);
  else if(act==='calendar-today') selectDate(todayStr());
  else if(act==='calendar-close') closeCalendar();
  else if(act==='swap-open'){ S.swapOpen=b.dataset.slot; S.sheetAnim=true; render(); }
  else if(act==='swap'){
    var ws=getW(S.date,true); ws.swaps=ws.swaps||{}; ws.swaps[b.dataset.slot]=b.dataset.choice;
    S.swapOpen=null; touchPath('workouts/'+S.date+'.json'); render();
  }
  else if(act==='extra-add'){
    var et=document.getElementById('ex-text'),ek=document.getElementById('ex-k'),ep=document.getElementById('ex-p');
    var txt=et?et.value.trim():''; if(!txt){ if(et) et.focus(); return; }
    var fx=foodDay(S.date,true); fx.extra=fx.extra||[];
    fx.extra.push({text:txt,k:ek?int(ek.value):null,p:ep?int(ep.value):null});
    touchFood(S.date); render();
    var ne=document.getElementById('ex-text'); if(ne) ne.focus();
  }
  else if(act==='extra-del'){
    var fdel=foodDay(S.date,false); if(!fdel||!fdel.extra) return;
    fdel.extra.splice(+b.dataset.i,1); touchFood(S.date); render();
  }
  else if(act==='show-measure'){ S.showMeasure=true; render(); var wi=document.getElementById('in-waist'); if(wi) wi.focus(); }
  else if(act==='day-prog'){ S.dayProg={d:S.date,k:b.dataset.prog}; render(); }
  else if(act==='type'){ var wo=getW(S.date,true); if(wo.type===b.dataset.type) return; wo.type=b.dataset.type; touchPath('workouts/'+S.date+'.json'); render(); }
  else if(act==='addset'){
    var id=b.dataset.ex,n=+b.dataset.n,w=getW(S.date,true);
    if(b.dataset.slot){ w.swaps=w.swaps||{}; w.swaps[b.dataset.slot]=id; }
    var rows=w.sets[id]||(w.sets[id]=[]);
    while(rows.length<n) rows.push({w:null,r:null});
    rows.push({w:null,r:null});
    touchPath('workouts/'+S.date+'.json'); render();
    var ex=findEx(id),el=document.getElementById((ex&&ex.noWeight?'r-':'w-')+id+'-'+n); if(el) el.focus();
  }
  else if(act==='meal'){
    var fd=foodDay(S.date,true),mid=b.dataset.meal,opt=b.dataset.opt,cur=fd.meals[mid]||{};
    if(cur.opt===opt) delete fd.meals[mid];
    else fd.meals[mid]= opt==='other' ? {opt:'other',text:cur.text||'',k:cur.k==null?null:cur.k,p:cur.p==null?null:cur.p} : {opt:opt};
    touchFood(S.date); render();
    if(opt==='other'&&fd.meals[mid]){ var inp=document.getElementById('fo-t-'+mid); if(inp) inp.focus(); }
  }
  else if(act==='sweets'){ var fs=foodDay(S.date,true); fs.sweets= fs.sweets===b.dataset.val?null:b.dataset.val; touchFood(S.date); render(); }
  else if(act==='supp'){ var fp=foodDay(S.date,true),sid=b.dataset.id; if(fp.supp[sid]) delete fp.supp[sid]; else fp.supp[sid]=true; touchFood(S.date); render(); }
  else if(act==='open-settings'){ S.tab='settings'; render(); }
  else if(act==='save-cfg'){
    var v=function(id){ var el=document.getElementById(id); return el?el.value.trim():''; };
    Store.cfg.owner=v('cfg-owner')||DEFAULT_CFG.owner; Store.cfg.repo=v('cfg-repo')||DEFAULT_CFG.repo; Store.cfg.branch=v('cfg-branch')||'main';
    var tk=v('cfg-token'); if(tk) Store.cfg.token=tk;
    Store.state='idle'; Store.err=''; persist(); render();
    syncNow().then(function(){ if(!Store.err&&S.program&&S.tab==='settings'){ S.tab='overview'; } soft(); });
  }
  else if(act==='forget-token'){ Store.cfg.token=''; Store.state='idle'; Store.err=''; persist(); render(); }
  else if(act==='sync'){ syncNow().then(soft); render(); }
  else if(act==='copy'){ copyData(); }
});
view.addEventListener('input',function(e){
  var t=e.target;
  if(t.dataset.bodyDraft){changeDailyDraft(t.dataset.bodyDraft,t.value,t);}
  else if(t.id==='health-json'){
    S.healthText=t.value; S.healthPreview=null; S.healthPreviewText=''; S.healthError=''; S.healthReadSequence++;
    paintHealthPreview();
  } else if(t.dataset.f){
    var wo=getW(S.date,true),id=t.dataset.ex,i=+t.dataset.i;
    if(t.dataset.slot){ wo.swaps=wo.swaps||{}; wo.swaps[t.dataset.slot]=id; }
    var rows=wo.sets[id]||(wo.sets[id]=[]);
    while(rows.length<=i) rows.push({w:null,r:null});
    var row=Object.assign({},rows[i],{w:rows[i].w==null?null:rows[i].w,r:rows[i].r==null?null:rows[i].r});
    row[t.dataset.f]=t.dataset.f==='r'?int(t.value):num(t.value);
    rows[i]=row; touchPath('workouts/'+S.date+'.json');
    var setEl=t.closest('.set'); if(setEl) setEl.classList.toggle('done',row.r!=null&&row.r>0);
    var cnt=sessionCount(typeOf(S.date),S.date,weekOf(S.date),wo),wc=document.getElementById('wk-count'),wb=document.getElementById('wk-bar');
    if(wc) wc.textContent=cnt.done+' из '+cnt.total+' подходов'; if(wb){ wb.max=cnt.total; wb.value=cnt.done; }
  } else if(t.dataset.run){
    var w2=getW(S.date,true); w2.run[t.dataset.run]=num(t.value); touchPath('workouts/'+S.date+'.json');
    var pe=document.getElementById('run-pace'); if(pe) pe.textContent=paceText(w2.run);
  } else if(t.dataset.note){
    var w3=getW(S.date,true); w3.note=t.value; touchPath('workouts/'+S.date+'.json');
  } else if(t.dataset.body){
    bodySet(S.date,t.dataset.body,t.dataset.int?int(t.value):num(t.value)); touchPath('body/'+S.date.slice(0,7)+'.json');
    paintHealthProvenance(S.date,t.dataset.body);
  } else if(t.dataset.food){
    // Typing a meal makes it a free-text entry; clearing everything removes it again.
    var fd=foodDay(S.date,true),mid=t.dataset.meal,m=fd.meals[mid];
    if(!m||m.opt!=='other') m=fd.meals[mid]={opt:'other',text:'',k:null,p:null};
    if(t.dataset.food==='text') m.text=t.value; else m[t.dataset.food]=int(t.value);
    if(!(m.text&&m.text.trim())&&m.k==null&&m.p==null) delete fd.meals[mid];
    touchFood(S.date);
    var li=t.closest('.meal'); if(li) li.classList.toggle('meal-done',!!fd.meals[mid]);
  }
});
view.addEventListener('change',function(e){ if(e.target.id==='ex-select'){ S.exSel=e.target.value;S.strengthSelected=null;render(); } });
view.addEventListener('focusout',function(e){
  var t=e.target;
  if(t.matches&&t.matches('input,textarea')){
    if(t.dataset.body&&bodyManual(S.date,t.dataset.body)==null&&healthValue(S.date,t.dataset.body)!=null){
      var v=healthValue(S.date,t.dataset.body); t.value=t.dataset.int?String(Math.round(v)):fmtN(v);
      paintHealthProvenance(S.date,t.dataset.body);
    }
    persist();
  }
});
// Sheets close with Escape and with a swipe down on the sheet.
document.addEventListener('keydown',function(e){
  if(e.key!=='Escape') return;
  if(S.tip){ S.tip=null; render(); } else if(S.sheet){ S.sheet=null; render(); } else if(S.swapOpen){ S.swapOpen=null; render(); } else if(S.addEx){ S.addEx=false; render(); }
});
// Swipe an exercise card left to reveal ✕. Only a clearly horizontal move counts, so scrolling and typing are untouched.
var exSw=null;
// The whole card slides; ✕ sits behind it on the page background and shows only while the row is dragged or open.
function closeSwipes(except){ Array.prototype.forEach.call(view.querySelectorAll('[data-swipe].swiped,[data-swipe].dragging'),function(li){ if(li!==except){ li.classList.remove('swiped','dragging'); var inn=li.querySelector('.ex-in'),del=li.querySelector('.ex-del'); if(inn) inn.style.transform=''; if(del) del.style.opacity=''; } }); }
view.addEventListener('touchstart',function(e){
  var li=e.target.closest&&e.target.closest('li[data-swipe]'); if(!li||e.target.closest('input')){ exSw=null; return; }
  exSw={li:li,x:e.touches[0].clientX,y:e.touches[0].clientY,dx:0,on:false,open:li.classList.contains('swiped')};
},{passive:true});
view.addEventListener('touchmove',function(e){
  if(!exSw) return; var dx=e.touches[0].clientX-exSw.x,dy=e.touches[0].clientY-exSw.y;
  if(!exSw.on){ if(Math.abs(dx)<10) return; if(Math.abs(dy)>Math.abs(dx)){ exSw=null; return; } exSw.on=true; closeSwipes(exSw.li); exSw.li.classList.add('dragging'); }
  exSw.dx=dx; var shift=Math.max(-96,Math.min(0,(exSw.open?-80:0)+dx)),inn=exSw.li.querySelector('.ex-in'),del=exSw.li.querySelector('.ex-del'); if(inn) inn.style.transform='translateX('+shift+'px)';
  // ✕ fades in only as far as the card has uncovered it, so it never shows through the glass.
  if(del) del.style.opacity=String(Math.max(0,Math.min(1,(-shift-12)/56)));
},{passive:true});
view.addEventListener('touchend',function(){
  if(!exSw) return; var s=exSw; exSw=null; if(!s.on) return;
  var open=(s.open?-80:0)+s.dx<-40,inn=s.li.querySelector('.ex-in');
  var del=s.li.querySelector('.ex-del'); if(del) del.style.opacity='';
  s.li.classList.remove('dragging'); s.li.classList.toggle('swiped',open); if(inn) inn.style.transform=open?'translateX(-80px)':'';
});
view.addEventListener('click',function(e){ if(!(e.target.closest&&e.target.closest('.ex-del'))) closeSwipes(); },true);
var swipeY=null,swipeX=0;
view.addEventListener('touchstart',function(e){ var sh=e.target.closest&&e.target.closest('.sh'); swipeY=sh&&sh.scrollTop<=0?e.touches[0].clientY:null; swipeX=e.touches[0].clientX; },{passive:true});
view.addEventListener('touchend',function(e){
  // A sideways slide along a chart is not a pull-down, even if the finger drifts.
  if(swipeY==null) return; var dy=e.changedTouches[0].clientY-swipeY,dx=Math.abs(e.changedTouches[0].clientX-swipeX); swipeY=null; if(dy<70||dx>dy) return;
  if(S.tip) S.tip=null; else if(S.calendarMonth) S.calendarMonth=null; else if(S.sheet) S.sheet=null; else if(S.swapOpen) S.swapOpen=null; else if(S.addEx) S.addEx=false; else return;
  render();
});
view.addEventListener('keydown',function(e){
  if(calendarKey(e)) return;
  if(e.key==='Enter'&&e.target.dataset.bodyDraft){e.preventDefault();saveDaily();return;}
  if(e.key!=='Enter'||!e.target.classList||!e.target.classList.contains('cell')) return;
  e.preventDefault();
  var cells=Array.prototype.slice.call(view.querySelectorAll('input.cell'));
  var i=cells.indexOf(e.target); if(i>=0&&cells[i+1]) cells[i+1].focus(); else e.target.blur();
});
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='hidden'){ persist(); if(hasToken()&&pendingCount()){ clearTimeout(Store.timer); enqueue(pushAll); } }
  else if(hasToken()&&Date.now()-Store.lastPull>60000) syncNow();
});
window.addEventListener('pagehide',persist);
window.addEventListener('online',function(){ if(hasToken()) syncNow(); });

/* ---------- boot ---------- */
backupBeforeUpgrade(); restore(); rebuild();
if(!hasToken()&&!S.program) S.tab='settings';
render();
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function(){});
if('ResizeObserver' in window) new ResizeObserver(function(){
  // Progress cards scale by CSS; sheet charts are drawn for the width at the moment they open.
  if(S.tab==='stats') return;
  if(S.tab==='progress'||S.tab==='history'){var current=document.getElementById('progress-chart');if(current&&Math.abs(current.viewBox.baseVal.width-progressWidth())>1)redrawProgress();return;}
  if(S.tab!=='body') return;
  var chart=view.querySelector('svg.chart'); if(!chart) return;
  var cs=getComputedStyle(view),width=Math.max(240,Math.round(view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)));
  if(Math.abs(chart.viewBox.baseVal.width-width)<1) return;
  var ws=bodySeries('weights'),pts=ws.filter(function(q){ return q[0]>=addDays(todayStr(),-55); });
  if(pts.length>=2) chart.outerHTML=chartSVG(pts,pts.map(function(q){return [q[0],avgBetween(ws,addDays(q[0],-6),q[0])];}));
}).observe(view);
if(hasToken()) syncNow();
var lastDay=todayStr();
setInterval(function(){var t=todayStr();if(t!==lastDay){var a=document.activeElement,editing=a&&view.contains(a)&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.closest('.calendar'));if(S.date===lastDay&&!editing&&!hasDailyDraft(lastDay))S.date=t;lastDay=t;soft();}},60000);
})();
