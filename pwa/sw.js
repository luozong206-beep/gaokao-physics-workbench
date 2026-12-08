/* 物理工作台离线缓存：页面网络优先（更新即生效），图标缓存优先 */
const BUILD="1796750665427";
const CACHE="phys-workbench-"+BUILD;
const ASSETS=["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).catch(()=>{}).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(
    ks.filter(k=>k.indexOf("phys-workbench-")===0&&k!==CACHE).map(k=>caches.delete(k))
  )).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const req=e.request;
  if(req.method!=="GET") return;
  let url;
  try{ url=new URL(req.url); }catch(_){ return; }
  if(url.origin!==location.origin) return;
  const isDoc = req.mode==="navigate" || /\.(html|js|webmanifest)$/.test(url.pathname) || url.pathname.charAt(url.pathname.length-1)==="/";
  if(isDoc){
    // 网络优先：断网时回退到缓存，联网时永远拿最新版
    e.respondWith(fetch(req,{cache:"no-store"}).then(resp=>{
      try{ const copy=resp.clone(); caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{}); }catch(_){}
      return resp;
    }).catch(()=>caches.match(req).then(hit=>hit||caches.match("./index.html"))));
    return;
  }
  e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(resp=>{
    try{ const copy=resp.clone(); caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{}); }catch(_){}
    return resp;
  }).catch(()=>caches.match("./index.html"))));
});
