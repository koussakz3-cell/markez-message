const C="markez-v1";
self.addEventListener("install",()=>{self.skipWaiting();});
self.addEventListener("activate",e=>{e.waitUntil(self.clients.claim());});
self.addEventListener("push",e=>{
 let data={};
 try{data=e.data?e.data.json():{};}catch(_){data={body:e.data?e.data.text():"Vous avez reçu un message"};}
 e.waitUntil(self.registration.showNotification(data.title||"MARKEZ MESSAGE",{body:data.body||"Vous avez reçu un message",icon:"/icon-192.png",badge:"/icon-192.png",data:{url:data.url||"/"},tag:data.tag||"markez-message"}));
});
self.addEventListener("notificationclick",e=>{
 e.notification.close();
 const target=new URL(e.notification.data&&e.notification.data.url||"/",self.location.origin).href;
 e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{
  for(const client of list){if(client.url.startsWith(self.location.origin)&&"focus"in client)return client.focus();}
  return self.clients.openWindow(target);
 }));
});
self.addEventListener("fetch",e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=="GET"||u.origin!==location.origin||u.pathname.startsWith("/api/"))return;
 e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));return r;}).catch(async()=>(await caches.match(e.request))||(await caches.match("/"))||Response.error()));
});
