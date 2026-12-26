// MARKEZ MESSAGE - serveur de test, sans dépendances. Démarrage : node server.js
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const PORT=process.env.PORT||3000;
const FILE=process.env.DATA_FILE||path.join(__dirname,"data.json");
let DB={users:{},tokens:{},msgs:[],seq:0,cids:{}};
try{DB=Object.assign(DB,JSON.parse(fs.readFileSync(FILE,"utf8")));}catch(e){}
let tm=null;
function save(){clearTimeout(tm);tm=setTimeout(()=>{try{fs.writeFileSync(FILE,JSON.stringify(DB));}catch(e){console.error("sauvegarde impossible:",e.message);}},500);}
const clients={},tries={};
const FDIR=path.join(path.dirname(FILE),"files");try{fs.mkdirSync(FDIR,{recursive:true});}catch(e){}
DB.files=DB.files||{};DB.groups=DB.groups||{};DB.backups=DB.backups||{};DB.statuses=DB.statuses||[];DB.reports=DB.reports||[];DB.posts=DB.posts||[];DB.payreqs=DB.payreqs||[];
function canSee(p,me){return p.from===me||((p.aud||[]).includes(me)&&!isBlocked(me,p.from));}
function pushEv(p,ev,o){(clients[p]||[]).forEach(r=>r.write("event: "+ev+"\ndata: "+JSON.stringify(o)+"\n\n"));}
function objU(m){return{id:m.id,dl:m.dl||0,rd:m.rd||0,rx:m.rx||{},del:!!m.del};}
function touch(m){m.upd=Date.now();const o=objU(m);pushEv(m.from,"upd",o);pushEv(m.to,"upd",o);}
function cleanEph(e){e=+e;return[3600,86400,604800].includes(e)?e:0;}
function exOf(e){const s=cleanEph(e);return s?Date.now()+s*1000:undefined;}
const callq={};let cseq=0;
function purgeEph(){const n=Date.now();let ch=false;for(const m of DB.msgs){if(m.ex&&m.ex<=n&&!m.del){m.del=true;m.text="";delete m.rp;if(m.file){if(DB.files[m.file.id]){try{fs.unlinkSync(path.join(FDIR,m.file.id));}catch(e){}delete DB.files[m.file.id];}delete m.file;}ch=true;}}if(ch)save();}
function cleanRp(r){return r&&typeof r==="object"?{text:String(r.text||"").slice(0,100),who:String(r.who||"").slice(0,40)}:undefined;}const sg={};
function slim(k){const n=Date.now(),a=(sg[k]=(sg[k]||[]).filter(x=>n-x<600000));a.push(n);return a.length>40;}
function push(m){m.id=++DB.seq;m.ts=Date.now();DB.msgs.push(m);(clients[m.to]||[]).forEach(r=>r.write("event: msg\ndata: "+JSON.stringify(m)+"\n\n"));return m;}
function limitBytes(p){return(isPrem(p)?800:300)*1048576;}
function usedBytes(p){return Object.values(DB.files).filter(f=>f.from===p).reduce((a,f)=>a+f.size,0);}
const PH=/^\+[1-9]\d{6,14}$/;
function out(res,code,obj){res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(obj));}
function body(req,max){max=max||20000;return new Promise((ok,ko)=>{let d="";req.on("data",c=>{d+=c;if(d.length>max){ko(new Error("Requête trop grande"));req.destroy();}});req.on("end",()=>{try{ok(d?JSON.parse(d):{});}catch(e){ko(new Error("JSON invalide"));}});});}
function hash(pw,salt){return crypto.scryptSync(pw,salt,32).toString("hex");}
const ADMIN_PAGE=`<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Administration</title><body style="font-family:sans-serif;padding:16px;max-width:420px;margin:auto"><h2>Activer Premium</h2><p>À utiliser seulement après avoir vérifié un vrai paiement.</p><input id=k type=password placeholder="Clé d'administration" style="width:100%;padding:10px;margin:6px 0"><input id=p placeholder="Numéro (+237...)" style="width:100%;padding:10px;margin:6px 0"><input id=d value=30 type=number style="width:100%;padding:10px;margin:6px 0"><button onclick="go('premium')" style="padding:10px;width:100%;margin:6px 0">Activer Premium (nombre de jours ci-dessus)</button><button onclick="go('free')" style="padding:10px;width:100%">Repasser en gratuit</button><h2>Paiements</h2><input id=i placeholder="Identifiant de la demande" style="width:100%;padding:10px;margin:6px 0"><button onclick="call('/api/admin/payreqs',{key:k.value})" style="padding:10px;width:100%;margin:6px 0">Voir les demandes en attente</button><button onclick="call('/api/admin/payok',{key:k.value,id:i.value,ok:true})" style="padding:10px;width:100%;margin:6px 0">Valider le paiement (+30 jours)</button><button onclick="call('/api/admin/payok',{key:k.value,id:i.value,ok:false})" style="padding:10px;width:100%">Refuser</button><h2>Modération</h2><button onclick="call('/api/admin/reports',{key:k.value})" style="padding:10px;width:100%;margin:6px 0">Voir les signalements</button><button onclick="call('/api/admin/ban',{key:k.value,phone:p.value,on:true})" style="padding:10px;width:100%;margin:6px 0">Suspendre ce numéro</button><button onclick="call('/api/admin/ban',{key:k.value,phone:p.value,on:false})" style="padding:10px;width:100%">Réactiver ce numéro</button><pre id=o></pre><script>async function call(u,b){const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});o.textContent=JSON.stringify(await r.json(),null,1);}async function go(pl){const r=await fetch('/api/admin/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:k.value,phone:p.value,plan:pl,days:d.value})});o.textContent=JSON.stringify(await r.json(),null,1);}</script>`;
function isBlocked(by,who){const u=DB.users[by];return !!u&&Array.isArray(u.blocked)&&u.blocked.includes(who);}
function adminOk(b){const K=process.env.ADMIN_KEY;if(!K)return false;const k=Buffer.from(String(b.key||"")),KK=Buffer.from(K);return k.length===KK.length&&crypto.timingSafeEqual(k,KK);}
function isPrem(p){const u=DB.users[p];return !!u&&u.plan==="premium"&&(!u.until||u.until>Date.now());}
const DAY=86400000;
function days(phone){return isPrem(phone)?7:5;}
function newToken(phone){const k=crypto.randomBytes(24).toString("hex");DB.tokens[k]={phone,exp:Date.now()+days(phone)*DAY};save();return k;}
function session(phone,name){const token=newToken(phone);return{token,phone,name,plan:isPrem(phone)?"premium":"free",until:DB.users[phone].until||null,exp:DB.tokens[token].exp};}
function who(req,url){const h=req.headers.authorization||"";const k=h.startsWith("Bearer ")?h.slice(7):url.searchParams.get("token");const t=DB.tokens[k];if(!t)return null;let p;if(typeof t==="string")p=t;else{if(t.exp<Date.now()){delete DB.tokens[k];return null;}p=t.phone;}return DB.users[p]&&DB.users[p].banned?null:p;}
function limited(req){const ip=req.socket.remoteAddress,n=Date.now();const a=(tries[ip]=(tries[ip]||[]).filter(x=>n-x<600000));a.push(n);return a.length>20;}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://x");
 try{
  const ST={"/manifest.webmanifest":["manifest.webmanifest","application/manifest+json"],"/sw.js":["sw.js","text/javascript"],"/icon-192.png":["icon-192.png","image/png"],"/icon-512.png":["icon-512.png","image/png"]};
  if(req.method==="GET"&&ST[url.pathname]){return fs.readFile(path.join(__dirname,ST[url.pathname][0]),(e,d)=>{if(e){res.writeHead(404);return res.end("introuvable");}res.writeHead(200,{"Content-Type":ST[url.pathname][1]});res.end(d);});}
  if(req.method==="GET"&&url.pathname==="/"){
   return fs.readFile(path.join(__dirname,"index.html"),(e,d)=>{if(e){res.writeHead(404);return res.end("index.html manquant");}res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(d);});}
  if(req.method==="POST"&&(url.pathname==="/api/register"||url.pathname==="/api/login")){
   if(limited(req))return out(res,429,{error:"Trop d'essais, réessayez plus tard"});
   const b=await body(req),phone=String(b.phone||""),pw=String(b.password||"");
   if(!PH.test(phone))return out(res,400,{error:"Numéro invalide (format +indicatif...)"});
   if(url.pathname==="/api/register"){
    const name=String(b.name||"").trim().slice(0,30);
    if(!name)return out(res,400,{error:"Nom requis"});
    if(pw.length<6)return out(res,400,{error:"Mot de passe : 6 caractères minimum"});
    if(DB.users[phone])return out(res,409,{error:"Ce numéro est déjà inscrit"});
    const salt=crypto.randomBytes(16).toString("hex");
    DB.users[phone]={name,salt,hash:hash(pw,salt)};
    return out(res,200,session(phone,name));}
   const u=DB.users[phone];
   if(!u||!crypto.timingSafeEqual(Buffer.from(hash(pw,u.salt)),Buffer.from(u.hash)))return out(res,401,{error:"Numéro ou mot de passe incorrect"});
   if(u.banned)return out(res,403,{error:"Compte suspendu"});return out(res,200,session(phone,u.name));}
  if(url.pathname==="/api/admin/reports"&&req.method==="POST"){if(limited(req))return out(res,429,{error:"Trop d'essais"});const b=await body(req);if(!adminOk(b))return out(res,401,{error:"Clé incorrecte ou administration désactivée"});return out(res,200,{reports:DB.reports.slice(-50).reverse()});}
  if(url.pathname==="/api/admin/ban"&&req.method==="POST"){if(limited(req))return out(res,429,{error:"Trop d'essais"});const b=await body(req);if(!adminOk(b))return out(res,401,{error:"Clé incorrecte ou administration désactivée"});const u=DB.users[String(b.phone||"")];if(!u)return out(res,404,{error:"Numéro non inscrit"});if(b.on)u.banned=true;else delete u.banned;save();return out(res,200,{phone:b.phone,banned:!!u.banned});}
  if(url.pathname==="/api/admin/payreqs"&&req.method==="POST"){if(limited(req))return out(res,429,{error:"Trop d'essais"});const b=await body(req);if(!adminOk(b))return out(res,401,{error:"Clé incorrecte ou administration désactivée"});return out(res,200,{list:DB.payreqs.filter(r=>r.status==="pending").map(r=>({id:r.id,phone:r.from,name:DB.users[r.from]&&DB.users[r.from].name,method:r.method,ref:r.ref,amount:r.amount,date:new Date(r.ts).toISOString()}))});}
  if(url.pathname==="/api/admin/payok"&&req.method==="POST"){if(limited(req))return out(res,429,{error:"Trop d'essais"});const b=await body(req);if(!adminOk(b))return out(res,401,{error:"Clé incorrecte ou administration désactivée"});const r=DB.payreqs.find(x=>x.id===String(b.id||""));if(!r||r.status!=="pending")return out(res,404,{error:"Demande introuvable ou déjà traitée"});
   let until=null;if(b.ok){const u=DB.users[r.from];if(u){const base=Math.max(Date.now(),isPrem(r.from)&&u.until?u.until:0);u.plan="premium";u.until=base+30*86400000;until=u.until;}r.status="ok";}else r.status="refused";r.dec=Date.now();save();return out(res,200,{id:r.id,status:r.status,until});}
  if(url.pathname==="/admin"&&req.method==="GET"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});return res.end(ADMIN_PAGE);}
  if(url.pathname==="/api/admin/plan"&&req.method==="POST"){
   if(!process.env.ADMIN_KEY)return out(res,404,{error:"Administration désactivée (ADMIN_KEY non défini)"});
   if(limited(req))return out(res,429,{error:"Trop d'essais"});
   const b=await body(req),k=Buffer.from(String(b.key||"")),K=Buffer.from(process.env.ADMIN_KEY);
   if(k.length!==K.length||!crypto.timingSafeEqual(k,K))return out(res,401,{error:"Clé incorrecte"});
   const phone=String(b.phone||"");if(!DB.users[phone])return out(res,404,{error:"Numéro non inscrit"});
   if(b.plan==="premium"){const d=Math.min(Math.max(parseInt(b.days,10)||30,1),366);DB.users[phone].plan="premium";DB.users[phone].until=Date.now()+d*86400000;}else{DB.users[phone].plan="free";delete DB.users[phone].until;}
   save();return out(res,200,{phone,plan:isPrem(phone)?"premium":"free",until:DB.users[phone].until||null});}
  const me=who(req,url);
  if(!me)return out(res,401,{error:"Connexion requise"});
  if(url.pathname==="/api/visible"&&req.method==="POST"){const b=await body(req);DB.users[me].visible=!!b.v;save();return out(res,200,{visible:DB.users[me].visible});}
  if(url.pathname==="/api/suggest"){const q=(url.searchParams.get("q")||"").replace(/\D/g,"");if(q.length<5)return out(res,200,{list:[]});if(slim(me))return out(res,429,{error:"Trop de recherches, patientez"});
   return out(res,200,{list:Object.entries(DB.users).filter(([p,u])=>u.visible&&p!==me&&!isBlocked(p,me)&&!isBlocked(me,p)&&p.replace(/\D/g,"").includes(q)).slice(0,5).map(([p,u])=>({phone:p,name:u.name}))});}
  if(url.pathname==="/api/group"&&req.method==="POST"){
   const b=await body(req),name=String(b.name||"").trim().slice(0,40);
   if(!name)return out(res,400,{error:"Nom du groupe requis"});
   const ms=[...new Set([me,...(Array.isArray(b.members)?b.members:[]).map(String).filter(p=>DB.users[p])])];
   if(ms.length<2)return out(res,400,{error:"Ajoutez au moins un membre inscrit"});
   if(ms.length>30)return out(res,400,{error:"30 membres maximum"});
   const gid=crypto.randomBytes(8).toString("hex");DB.groups[gid]={name,owner:me,members:ms};
   ms.filter(p=>p!==me).forEach(p=>push({from:me,name:DB.users[me].name,to:p,text:"👥 "+DB.users[me].name+" vous a ajouté au groupe « "+name+" »",gid,gname:name,members:ms}));
   save();return out(res,200,{gid,members:ms});}
  if(url.pathname==="/api/discover"){if(slim(me))return out(res,429,{error:"Trop de recherches, patientez"});
   return out(res,200,{list:Object.entries(DB.users).filter(([p,u])=>u.visible&&p!==me&&!isBlocked(p,me)&&!isBlocked(me,p)).sort(()=>Math.random()-.5).slice(0,8).map(([p,u])=>({phone:p,name:u.name}))});}
  if(url.pathname==="/api/backup"){
   if(req.method==="POST"){const b=await body(req,2200000),d=String(b.data||"");if(!d||d.length>2000000)return out(res,400,{error:"Sauvegarde vide ou trop grande (2 Mo maximum)"});DB.backups[me]={ts:Date.now(),data:d};save();return out(res,200,{ts:DB.backups[me].ts,size:d.length});}
   const k=DB.backups[me];return k?out(res,200,k):out(res,404,{error:"Aucune sauvegarde dans le cloud"});}
  if(url.pathname==="/api/ack"&&req.method==="POST"){const b=await body(req),ids=(Array.isArray(b.ids)?b.ids:[]).slice(0,200).map(Number);for(const m of DB.msgs){if(m.to===me&&!m.dl&&!m.gid&&ids.includes(m.id)){m.dl=Date.now();touch(m);}}save();return out(res,200,{ok:true});}
  if(url.pathname==="/api/read"&&req.method==="POST"){const b=await body(req),f=String(b.from||"");for(const m of DB.msgs){if(m.to===me&&m.from===f&&!m.rd&&!m.gid){const n=Date.now();m.rd=n;if(!m.dl)m.dl=n;touch(m);}}save();return out(res,200,{ok:true});}
  if(url.pathname==="/api/updates"){const t=+url.searchParams.get("t")||0,L=[];for(let i=DB.msgs.length-1;i>=0&&L.length<300;i--){const m=DB.msgs[i];if(m.upd>t&&(m.from===me||m.to===me))L.push(objU(m));}return out(res,200,{list:L,now:Date.now()});}
  if(url.pathname==="/api/typing"&&req.method==="POST"){const b=await body(req),to=String(b.to||"");if(DB.users[to]&&!isBlocked(to,me)&&!DB.users[me].hide)pushEv(to,"typ",{from:me});return out(res,200,{ok:true});}
  if(url.pathname==="/api/presence"){const p=String(url.searchParams.get("phone")||""),u=DB.users[p];if(!u||u.hide||DB.users[me].hide||isBlocked(p,me))return out(res,200,{});return out(res,200,{online:!!(clients[p]&&clients[p].size),last:u.seen||null});}
  if(url.pathname==="/api/prefs"&&req.method==="POST"){const b=await body(req);if(b.hide)DB.users[me].hide=true;else delete DB.users[me].hide;save();return out(res,200,{hide:!!DB.users[me].hide});}
  if(url.pathname==="/api/react"&&req.method==="POST"){const b=await body(req),e=String(b.e||"").slice(0,8),m=DB.msgs.find(x=>x.id===+b.sid);if(!m||m.gid||(m.from!==me&&m.to!==me))return out(res,404,{error:"Message introuvable"});m.rx=m.rx||{};if(!e||m.rx[me]===e)delete m.rx[me];else m.rx[me]=e;touch(m);save();return out(res,200,{rx:m.rx});}
  if(url.pathname==="/api/delmsg"&&req.method==="POST"){const b=await body(req),m=DB.msgs.find(x=>x.id===+b.sid);if(!m||m.from!==me)return out(res,404,{error:"Message introuvable"});if(Date.now()-m.ts>3600000)return out(res,403,{error:"Trop tard : suppression pour tous possible pendant 1 heure"});
   m.del=true;m.text="";if(m.file){if(DB.files[m.file.id]){try{fs.unlinkSync(path.join(FDIR,m.file.id));}catch(e){}delete DB.files[m.file.id];}delete m.file;}delete m.rp;touch(m);save();return out(res,200,{ok:true});}
  if(url.pathname==="/api/ice"){let ice=null;try{ice=JSON.parse(process.env.ICE_SERVERS||"null");}catch(e){}return out(res,200,{iceServers:ice||[{urls:"stun:stun.l.google.com:19302"}]});}
  if(url.pathname==="/api/call"&&req.method==="POST"){const b=await body(req),to=String(b.to||""),type=String(b.type||"");
   if(!["offer","answer","ice","end","busy"].includes(type))return out(res,400,{error:"Signal inconnu"});
   if(!DB.users[to]||isBlocked(to,me))return out(res,404,{error:"Contact indisponible"});
   if(JSON.stringify(b.data||null).length>20000)return out(res,400,{error:"Signal trop grand"});
   const s={id:++cseq,from:me,name:DB.users[me].name,type,data:b.data,ts:Date.now()};
   callq[to]=(callq[to]||[]).filter(x=>Date.now()-x.ts<90000);callq[to].push(s);pushEv(to,"call",s);return out(res,200,{ok:true});}
  if(url.pathname==="/api/callpoll"){const a=+url.searchParams.get("after")||0;callq[me]=(callq[me]||[]).filter(x=>Date.now()-x.ts<90000);return out(res,200,{list:callq[me].filter(x=>x.id>a)});}
  if(url.pathname==="/api/pay/info"){return out(res,200,{info:process.env.PAY_INFO||"",monthly:3000,currency:"FCFA"});}
  if(url.pathname==="/api/pay/request"&&req.method==="POST"){const b=await body(req),ref=String(b.ref||"").trim().slice(0,40),method=["orange","momo"].includes(b.method)?b.method:"";
   if(ref.length<4||!method)return out(res,400,{error:"Choisissez le moyen de paiement et saisissez la référence de la transaction (4 caractères minimum)"});
   if(DB.payreqs.filter(r=>r.from===me&&r.status==="pending").length>=3)return out(res,429,{error:"3 demandes en attente maximum"});
   const r={id:crypto.randomBytes(4).toString("hex"),from:me,method,ref,plan:"monthly",amount:3000,ts:Date.now(),status:"pending"};DB.payreqs.push(r);if(DB.payreqs.length>1000)DB.payreqs.shift();save();return out(res,200,{id:r.id});}
  if(url.pathname==="/api/pay/mine"){return out(res,200,{list:DB.payreqs.filter(r=>r.from===me).slice(-5).reverse().map(r=>({id:r.id,method:r.method,ref:r.ref,ts:r.ts,status:r.status}))});}
  if(url.pathname==="/api/post"&&req.method==="POST"){const b=await body(req),text=String(b.text||"").trim().slice(0,500);if(!text)return out(res,400,{error:"Publication vide"});if(slim(me+":p"))return out(res,429,{error:"Trop de publications, patientez"});
   const aud=[...new Set((Array.isArray(b.to)?b.to:[]).map(String))].filter(p=>DB.users[p]&&p!==me&&!isBlocked(p,me)).slice(0,200);
   const p={id:crypto.randomBytes(6).toString("hex"),from:me,name:DB.users[me].name,text,ts:Date.now(),aud,likes:[],comments:[]};DB.posts.push(p);if(DB.posts.length>2000)DB.posts.shift();save();return out(res,200,{id:p.id});}
  if(url.pathname==="/api/feed"){const bl=DB.users[me].blocked||[];return out(res,200,{list:DB.posts.filter(p=>canSee(p,me)&&!bl.includes(p.from)).slice(-40).reverse().map(p=>({id:p.id,from:p.from,name:p.name,text:p.text,ts:p.ts,mine:p.from===me,likes:p.likes.length,liked:p.likes.includes(me),comments:p.comments.slice(-30).map(c=>({id:c.id,name:c.name,text:c.text,ts:c.ts,mine:c.from===me}))}))});}
  if(url.pathname==="/api/like"&&req.method==="POST"){const b=await body(req),p=DB.posts.find(x=>x.id===String(b.id||""));if(!p||!canSee(p,me))return out(res,404,{error:"Publication introuvable"});const i=p.likes.indexOf(me);if(i>=0)p.likes.splice(i,1);else p.likes.push(me);save();return out(res,200,{likes:p.likes.length,liked:i<0});}
  if(url.pathname==="/api/comment"&&req.method==="POST"){const b=await body(req),p=DB.posts.find(x=>x.id===String(b.id||"")),text=String(b.text||"").trim().slice(0,300);if(!p||!canSee(p,me))return out(res,404,{error:"Publication introuvable"});if(!text)return out(res,400,{error:"Commentaire vide"});if(slim(me+":c"))return out(res,429,{error:"Trop de commentaires, patientez"});if(p.comments.length>=200)return out(res,400,{error:"Trop de commentaires"});
   const c={id:crypto.randomBytes(4).toString("hex"),from:me,name:DB.users[me].name,text,ts:Date.now()};p.comments.push(c);save();return out(res,200,{comment:{id:c.id,name:c.name,text:c.text,ts:c.ts,mine:true}});}
  if(url.pathname==="/api/post/delete"&&req.method==="POST"){const b=await body(req),n=DB.posts.length;DB.posts=DB.posts.filter(p=>!(p.id===String(b.id||"")&&p.from===me));save();return out(res,200,{deleted:n-DB.posts.length});}
  if(url.pathname==="/api/community"&&req.method==="POST"){const b=await body(req),name=String(b.name||"").trim().slice(0,40),desc=String(b.desc||"").trim().slice(0,140);if(!name)return out(res,400,{error:"Nom requis"});if(slim(me+":g"))return out(res,429,{error:"Trop de créations, patientez"});
   const gid=crypto.randomBytes(8).toString("hex");DB.groups[gid]={name,owner:me,members:[me],pub:true,desc};save();return out(res,200,{gid,name,n:1});}
  if(url.pathname==="/api/communities"){const q=(url.searchParams.get("q")||"").toLowerCase().slice(0,40);return out(res,200,{list:Object.entries(DB.groups).filter(([id,g])=>g.pub&&(!q||g.name.toLowerCase().includes(q)||(g.desc||"").toLowerCase().includes(q))).slice(0,30).map(([id,g])=>({gid:id,name:g.name,desc:g.desc||"",n:g.members.length,joined:g.members.includes(me)}))});}
  if(url.pathname==="/api/community/join"&&req.method==="POST"){const b=await body(req),g=DB.groups[String(b.gid||"")];if(!g||!g.pub)return out(res,404,{error:"Communauté introuvable"});if(!g.members.includes(me)){if(g.members.length>=100)return out(res,400,{error:"Communauté pleine (100 membres)"});g.members.push(me);save();}return out(res,200,{gid:String(b.gid),name:g.name,n:g.members.length});}
  if(url.pathname==="/api/community/leave"&&req.method==="POST"){const b=await body(req),g=DB.groups[String(b.gid||"")];if(g){g.members=g.members.filter(p=>p!==me);save();}return out(res,200,{ok:true});}
  if(url.pathname==="/api/block"&&req.method==="POST"){const b=await body(req),p=String(b.phone||"");if(!DB.users[p]||p===me)return out(res,404,{error:"Numéro introuvable"});const u=DB.users[me];u.blocked=(u.blocked||[]).filter(x=>x!==p);if(b.on)u.blocked.push(p);if(u.blocked.length>500)u.blocked.shift();save();return out(res,200,{blocked:u.blocked});}
  if(url.pathname==="/api/report"&&req.method==="POST"){const b=await body(req),p=String(b.phone||"");if(!DB.users[p])return out(res,404,{error:"Numéro introuvable"});if(slim(me+":r"))return out(res,429,{error:"Trop de signalements, patientez"});DB.reports.push({id:crypto.randomBytes(4).toString("hex"),from:me,phone:p,reason:String(b.reason||"").slice(0,40),msgs:(Array.isArray(b.msgs)?b.msgs:[]).slice(-5).map(x=>String(x).slice(0,300)),ts:Date.now()});if(DB.reports.length>300)DB.reports.shift();save();return out(res,200,{ok:true});}
  if(url.pathname==="/api/status"&&req.method==="POST"){const b=await body(req),text=String(b.text||"").trim().slice(0,200);if(!text)return out(res,400,{error:"Statut vide"});
   DB.statuses=DB.statuses.filter(s=>Date.now()-s.ts<DAY);if(DB.statuses.filter(s=>s.from===me).length>=10)return out(res,429,{error:"10 statuts maximum par 24 h"});
   const to=[...new Set((Array.isArray(b.to)?b.to:[]).map(String))].filter(p=>DB.users[p]&&p!==me&&!isBlocked(p,me)).slice(0,100);
   const s={id:crypto.randomBytes(6).toString("hex"),from:me,name:DB.users[me].name,text,bg:/^#[0-9a-f]{6}$/i.test(String(b.bg))?b.bg:"#00c896",ts:Date.now(),to};DB.statuses.push(s);save();return out(res,200,{id:s.id});}
  if(url.pathname==="/api/statuses"){DB.statuses=DB.statuses.filter(s=>Date.now()-s.ts<DAY);const bl=DB.users[me].blocked||[];return out(res,200,{list:DB.statuses.filter(s=>s.from===me||(s.to.includes(me)&&!bl.includes(s.from))).map(s=>({id:s.id,from:s.from,name:s.name,text:s.text,bg:s.bg,ts:s.ts,mine:s.from===me}))});}
  if(url.pathname==="/api/status/delete"&&req.method==="POST"){const b=await body(req),n=DB.statuses.length;DB.statuses=DB.statuses.filter(s=>!(s.id===b.id&&s.from===me));save();return out(res,200,{deleted:n-DB.statuses.length});}
  if(url.pathname==="/api/refresh"&&req.method==="POST"){const h=req.headers.authorization||"",k=h.startsWith("Bearer ")?h.slice(7):url.searchParams.get("token");DB.tokens[k]={phone:me,exp:Date.now()+days(me)*DAY};save();return out(res,200,{plan:isPrem(me)?"premium":"free",until:DB.users[me].until||null,blocked:DB.users[me].blocked||[],exp:DB.tokens[k].exp});}
  if(url.pathname==="/api/upload"&&req.method==="POST"){
   for(const [k,f] of Object.entries(DB.files))if(!f.to&&Date.now()-f.ts>3600000){try{fs.unlinkSync(path.join(FDIR,k));}catch(e){}delete DB.files[k];}
   const b=await body(req,4500000),buf=Buffer.from(String(b.data||""),"base64");
   if(!buf.length||buf.length>3000000)return out(res,400,{error:"Fichier vide ou trop gros (3 Mo maximum)"});
   if(usedBytes(me)+buf.length>limitBytes(me))return out(res,413,{error:"Stockage serveur plein ("+limitBytes(me)/1048576+" Mo)"});
   const id=crypto.randomBytes(12).toString("hex");fs.writeFileSync(path.join(FDIR,id),buf);
   DB.files[id]={from:me,to:null,ts:Date.now(),name:String(b.name||"fichier").slice(0,80),type:String(b.type||"application/octet-stream").slice(0,60),size:buf.length};save();
   return out(res,200,{fid:id});}
  if(url.pathname.startsWith("/api/file/")){
   const id=url.pathname.slice(10),f=/^[a-f0-9]{24}$/.test(id)?DB.files[id]:null;
   if(!f||f.to!==me)return out(res,404,{error:"Fichier introuvable"});
   const buf=fs.readFileSync(path.join(FDIR,id));res.writeHead(200,{"Content-Type":f.type,"Content-Length":buf.length});res.end(buf);
   try{fs.unlinkSync(path.join(FDIR,id));}catch(e){}delete DB.files[id];save();return;}
  if(url.pathname==="/api/lookup"){const u=DB.users[url.searchParams.get("phone")];return out(res,200,{exists:!!u,name:u?u.name:null});}
  if(url.pathname==="/api/sync"){const s=+url.searchParams.get("since")||0;return out(res,200,{msgs:DB.msgs.filter(m=>m.to===me&&m.id>s).slice(0,200)});}
  if(url.pathname==="/api/send"&&req.method==="POST"){
   const b=await body(req),to=String(b.to||""),text=String(b.text||"").slice(0,2000),cid=String(b.cid||"");
   if(!text.trim()&&!b.fid)return out(res,400,{error:"Message vide"});
   if(b.gid){const g=DB.groups[String(b.gid)];if(!g||!g.members.includes(me))return out(res,404,{error:"Groupe introuvable"});
    const key=me+":"+cid;if(cid&&DB.cids[key])return out(res,200,{id:DB.cids[key],dup:true});
    let last=0;g.members.filter(p=>p!==me&&!isBlocked(p,me)).forEach(p=>{last=push({from:me,name:DB.users[me].name,to:p,text,gid:String(b.gid),gname:g.name,rp:cleanRp(b.rp),ex:exOf(b.eph)}).id;});
    if(cid)DB.cids[key]=last;save();return out(res,200,{id:last,ts:Date.now()});}
   if(!DB.users[to])return out(res,404,{error:"Ce numéro n'est pas encore inscrit"});
   if(isBlocked(to,me)){const f0=DB.files[String(b.fid||"")];if(f0&&f0.from===me&&!f0.to){try{fs.unlinkSync(path.join(FDIR,String(b.fid)));}catch(e){}delete DB.files[String(b.fid)];}return out(res,200,{id:0,ts:Date.now()});}
   const key=me+":"+cid;
   if(cid&&DB.cids[key])return out(res,200,{id:DB.cids[key],dup:true});
   let file;const fid=String(b.fid||"");if(fid){const f=DB.files[fid];if(!f||f.from!==me||f.to)return out(res,400,{error:"Pièce jointe invalide"});f.to=to;file={id:fid,name:f.name,type:f.type,size:f.size};}
   const m={id:++DB.seq,from:me,name:DB.users[me].name,to,text,ts:Date.now(),file,rp:cleanRp(b.rp),ex:exOf(b.eph)};
   DB.msgs.push(m);if(cid)DB.cids[key]=m.id;save();
   (clients[to]||[]).forEach(r=>r.write("event: msg\ndata: "+JSON.stringify(m)+"\n\n"));
   return out(res,200,{id:m.id,ts:m.ts});}
  if(url.pathname==="/api/events"){
   res.writeHead(200,{"Content-Type":"text/event-stream","Cache-Control":"no-store",Connection:"keep-alive","X-Accel-Buffering":"no"});res.write(":"+" ".repeat(2048)+"\n\n");
   (clients[me]=clients[me]||new Set()).add(res);
   const hb=setInterval(()=>res.write(": ping\n\n"),25000);
   req.on("close",()=>{clearInterval(hb);clients[me].delete(res);if(DB.users[me]){DB.users[me].seen=Date.now();save();}});return;}
  out(res,404,{error:"Introuvable"});
 }catch(e){out(res,400,{error:e.message});}
});
purgeEph();setInterval(purgeEph,60000).unref();
server.listen(PORT,()=>console.log("MARKEZ serveur sur le port "+PORT));
