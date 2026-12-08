/* 生成可安装的网页版（PWA）：pwa/index.html + manifest + service worker + 图标
 * 单文件版仍用于 APK；网页版仅多出 manifest 与离线缓存，不改应用逻辑。
 */
"use strict";
const fs=require("fs"),path=require("path"),{spawn}=require("child_process"),http=require("http");
const ROOT=path.resolve(__dirname,"..");
const OUT=path.join(ROOT,"pwa");
const EDGE="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT=9360, TAG=Date.now();

const html=fs.readFileSync(path.join(ROOT,"物理工作台（手机单文件版）.html"),"utf8");
fs.mkdirSync(OUT,{recursive:true});

const headTags = `
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#0d1122">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="物理工作台">
<link rel="apple-touch-icon" href="icon-192.png">`;
const swScript = `
<script>
(function(){
  if(location.protocol!=="http:"&&location.protocol!=="https:") return;
  if(!("serviceWorker" in navigator)) return;
  var hadController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange",function(){
    if(!hadController) return;                       // 首次安装不刷新
    if(document.querySelector(".sheet-panel")) return;        // 弹层打开时不打断
    if(document.querySelector("#view-body .q-stem")) return;  // 正在做题时不打断
    try{ if(sessionStorage.getItem("phys-sw-reload")) return; sessionStorage.setItem("phys-sw-reload","1"); }catch(_){}
    location.reload();
  });
  window.addEventListener("load",function(){
    navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(function(reg){
      try{ reg.update(); }catch(_){}
    }).catch(function(){});
  });
})();
</script>`;
const vm=require("vm");
const headIdx=html.indexOf("</head>");
const firstBodyIdx=html.indexOf("<body");
if(headIdx<0||(firstBodyIdx>=0&&headIdx>firstBodyIdx)) throw new Error("未找到文档闭合 </head>");
let out=html.slice(0,headIdx)+headTags+"\n"+html.slice(headIdx);
// Service Worker 的脚本受 script-src 约束：网页版必须放行 'self'；APK 版本不受影响
out=out.replace("script-src 'unsafe-inline' 'unsafe-eval'","script-src 'self' 'unsafe-inline' 'unsafe-eval'");
out=out.replace("object-src 'none'","worker-src 'self'; object-src 'none'");
// 必须定位文档末尾最后一个 </body>，绝不能命中代码字符串里的 "</body>"
const bodyCloseIdx=out.lastIndexOf("</body>");
const lastScriptEnd=out.lastIndexOf("</script>");
if(bodyCloseIdx<0||bodyCloseIdx<lastScriptEnd) throw new Error("未找到文档末尾 </body>");
out=out.slice(0,bodyCloseIdx)+swScript+"\n"+out.slice(bodyCloseIdx);
// 自检：确保生成后的 pwa/index.html 全部 <script> 块可正常编译且没有被 swScript 截断
const pwaScripts=[...out.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
if(pwaScripts.length<4) throw new Error("PWA script 块数量异常: "+pwaScripts.length);
pwaScripts.forEach((c,i)=>{ new vm.Script(c,{filename:"pwa-script-"+i+".js"}); });
fs.writeFileSync(path.join(OUT,"index.html"),out);

fs.writeFileSync(path.join(OUT,"manifest.webmanifest"),JSON.stringify({
  name:"物理工作台 · 高考物理复习",short_name:"物理工作台",lang:"zh-CN",
  start_url:"./index.html",scope:"./",display:"standalone",orientation:"portrait",
  background_color:"#0d1122",theme_color:"#0d1122",
  description:"错题复习、考点图解、模拟卷与学习计划，离线可用。",
  icons:[{src:"icon-192.png",sizes:"192x192",type:"image/png",purpose:"any"},
         {src:"icon-512.png",sizes:"512x512",type:"image/png",purpose:"any maskable"}]
},null,2));

const BUILD_ID = String(Date.now());
fs.writeFileSync(path.join(OUT,"sw.js"),`/* 物理工作台离线缓存：页面网络优先（更新即生效），图标缓存优先 */
const BUILD="${BUILD_ID}";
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
  const isDoc = req.mode==="navigate" || /\\.(html|js|webmanifest)$/.test(url.pathname) || url.pathname.charAt(url.pathname.length-1)==="/";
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
`);

/* 图标：用 Edge 渲染同一套矢量图，输出 192 / 512 */
const svg=`<svg viewBox="0 0 108 108" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22306e"/><stop offset="0.55" stop-color="#1b2559"/><stop offset="1" stop-color="#0d1122"/></linearGradient></defs>
<rect width="108" height="108" rx="24" fill="url(#g)"/>
<g fill="none" stroke="#A5B4FC" stroke-width="3"><ellipse cx="54" cy="54" rx="24" ry="9.5"/><ellipse cx="54" cy="54" rx="24" ry="9.5" transform="rotate(60 54 54)"/><ellipse cx="54" cy="54" rx="24" ry="9.5" transform="rotate(120 54 54)" stroke="#818CF8"/></g>
<circle cx="54" cy="54" r="7" fill="#FBBF24"/><circle cx="80" cy="47" r="4" fill="#FDE68A"/><circle cx="33" cy="68" r="3.2" fill="#E0E7FF"/><circle cx="76" cy="74" r="2.6" fill="#A5B4FC"/></svg>`;
fs.writeFileSync("C:/apkbuild_phys/pwa-icon.html",`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${svg}`);

const child=spawn(EDGE,["--headless=new","--disable-gpu","--no-sandbox","--no-first-run","--user-data-dir=C:/apkbuild_phys/edge_pwa"+TAG,"--remote-debugging-port="+PORT,"file:///C:/apkbuild_phys/pwa-icon.html"],{stdio:"ignore"});
const getJSON=p=>new Promise((res,rej)=>{const q=http.get({host:"127.0.0.1",port:PORT,path:p},r=>{let d="";r.on("data",c=>d+=c);r.on("end",()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})});q.on("error",rej);q.setTimeout(1500,()=>q.destroy(new Error("t")));});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  for(let i=0;i<40;i++){try{if(await getJSON("/json/version"))break}catch(e){}await sleep(250);}
  const pg=(await getJSON("/json/list")).find(t=>t.type==="page"&&t.url.indexOf("pwa-icon")>=0);
  if(!pg) throw new Error("Edge 未打开图标页");
  const ws=new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=()=>j(new Error("ws"));});
  let seq=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}};
  const send=(m,p)=>new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method:m,params:p||{}}));});
  await send("Emulation.setDefaultBackgroundColorOverride",{color:{r:0,g:0,b:0,a:0}});
  for(const size of [192,512]){
    await send("Emulation.setDeviceMetricsOverride",{width:size,height:size,deviceScaleFactor:1,mobile:false});
    await sleep(200);
    const s=await send("Page.captureScreenshot",{format:"png",clip:{x:0,y:0,width:size,height:size,scale:1}});
    fs.writeFileSync(path.join(OUT,"icon-"+size+".png"),Buffer.from(s.result.data,"base64"));
  }
  ws.close();child.kill();
  console.log("PWA 已生成：pwa/index.html + manifest + sw.js + 192/512 图标");
})().catch(e=>{console.error(e);child.kill();process.exit(1)});
