/* 全量 SVG 结构审计：越界 / 文字重叠 / 缺失 marker / 重复 id / 无效路径 */
"use strict";
const fs=require("fs"),path=require("path"),{spawn}=require("child_process"),http=require("http");
const ROOT=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(ROOT,"物理工作台（手机单文件版）.html"),"utf8");
const data=JSON.parse(html.match(/window\.PHYS_DATA = ([\s\S]*?);\s*<\/script>/)[1]);
const q2m=html.match(/window\.PHYS_Q2 = ([\s\S]*?);\s*\nwindow\.PHYS_DATA/);
const q2=q2m?JSON.parse(q2m[1]):[];
const css=fs.readFileSync("C:/apkbuild_phys/_app.css","utf8");
const items=[];
for(const q of (data.extraQuestions||[]).concat(q2)) if(q.figSvg) items.push({id:q.id+"#fig",title:q.src,svg:q.figSvg});
for(const b of data.books)for(const u of b.u)for(const s of u.s)for(const k of s.k){
  if(k.diagram) items.push({id:k.id+"#diagram",title:k.t,svg:k.diagram});
  if(k.pf){ let i=0; for(const g in k.pf){ for(const svg of k.pf[g]){ i++; items.push({id:k.id+"#pf"+i,title:k.t+" / "+g,svg:svg}); } } }
}
const page=`<!doctype html><meta charset="utf-8"><style>${css}
body{background:#fff;margin:0;padding:8px}
.audit-item{width:358px;margin:0 0 10px;border:1px solid #ddd;padding:4px}
.audit-item h4{font:11px/1.4 sans-serif;margin:2px 0 4px;color:#333}
svg{max-width:100%;height:auto;display:block}
</style>
${items.map((it,i)=>`<div class="audit-item"><h4>${i}. ${it.id}</h4>${String(it.svg).replace(/<svg/,'<svg data-i="'+i+'"')}</div>`).join("")}`;
fs.writeFileSync("C:/apkbuild_phys/svg-audit.html",page);
fs.writeFileSync("C:/apkbuild_phys/svg-audit.json",JSON.stringify(items.map(x=>({id:x.id,title:x.title})),null,1));

const EDGE="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT=9270, TAG=Date.now();
const child=spawn(EDGE,["--headless=new","--disable-gpu","--no-sandbox","--no-first-run","--user-data-dir=C:/apkbuild_phys/edge_audit"+TAG,"--remote-debugging-port="+PORT,"file:///C:/apkbuild_phys/svg-audit.html"],{stdio:"ignore"});
const getJSON=p=>new Promise((res,rej)=>{const q=http.get({host:"127.0.0.1",port:PORT,path:p},r=>{let d="";r.on("data",c=>d+=c);r.on("end",()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})});q.on("error",rej);q.setTimeout(1500,()=>q.destroy(new Error("t")));});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  for(let i=0;i<40;i++){try{if(await getJSON("/json/version"))break}catch(e){}await sleep(250);}
  const page0=(await getJSON("/json/list")).find(t=>t.type==="page"&&t.url.indexOf("svg-audit")>=0)||(await getJSON("/json/list")).find(t=>t.type==="page");
  const ws=new WebSocket(page0.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=()=>j(new Error("ws"));});
  let seq=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}};
  const send=(m,p)=>new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method:m,params:p||{}}));});
  const ev=async e=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return {err:JSON.stringify(r.result.exceptionDetails)};return r.result&&r.result.result?r.result.result.value:null;};
  await sleep(800);
  const out=await ev(`(function(){
    var res=[];
    var allIds={};
    document.querySelectorAll('.audit-item > svg').forEach(function(svg){
      var idx=Number(svg.getAttribute('data-i'));
      var vb=(svg.getAttribute('viewBox')||'').trim().split(/\\s+/).map(Number);
      if(vb.length!==4) return;
      var W=vb[2],H=vb[3];
      var issues=[];
      // 1) 元素越界
      var over=[];
      svg.querySelectorAll('text,circle,rect,line,path,polyline,polygon,ellipse,image,use').forEach(function(el){
        var tag=el.tagName.toLowerCase();
        // animateMotion 载体（无 cx/cy 的圆点）本来就在原点，由动画移动，不算越界
        if(tag==='circle'&&!el.getAttribute('cx')&&!el.getAttribute('cy')&&el.querySelector('animateMotion')) return;
        var bb; try{ bb=el.getBoundingClientRect(); }catch(e){ return; }
        var sr=svg.getBoundingClientRect();
        if(!bb.width&&!bb.height) return;
        var kx=W/Math.max(1,sr.width), ky=H/Math.max(1,sr.height);
        var x1=(bb.left-sr.left)*kx, y1=(bb.top-sr.top)*ky;
        var x2=(bb.right-sr.left)*kx, y2=(bb.bottom-sr.top)*ky;
        if(x1<-6||y1<-6||x2>W+6||y2>H+6){
          over.push(tag+'('+[x1,y1,x2,y2].map(function(v){return Math.round(v);}).join(',')+')'+(el.textContent?':'+el.textContent.slice(0,12):''));
        }
      });
      if(over.length) issues.push('越界 '+over.slice(0,3).join(' | '));
      // 2) 文字重叠
      var ts=[].slice.call(svg.querySelectorAll('text')).filter(function(t){return t.textContent.trim();});
      for(var i=0;i<ts.length;i++)for(var j=i+1;j<ts.length;j++){
        var A=ts[i].getBoundingClientRect(),B=ts[j].getBoundingClientRect();
        var w=Math.min(A.right,B.right)-Math.max(A.left,B.left);
        var h=Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top);
        if(w>2&&h>2){ issues.push('文字重叠 "'+ts[i].textContent.slice(0,12)+'"×"'+ts[j].textContent.slice(0,12)+'" @'+Math.round(A.left)+','+Math.round(A.top)+'-'+Math.round(A.right)+','+Math.round(A.bottom)+' / '+Math.round(B.left)+','+Math.round(B.top)+'-'+Math.round(B.right)+','+Math.round(B.bottom)); i=ts.length; break; }
      }
      // 3) marker 引用缺失
      svg.querySelectorAll('[marker-end],[marker-start],[marker-mid]').forEach(function(el){
        ['marker-end','marker-start','marker-mid'].forEach(function(a){
          var v=el.getAttribute(a); if(!v) return;
          var m=/url\\(#([^)]+)\\)/.exec(v); if(!m) return;
          if(!svg.querySelector('marker#'+m[1])) issues.push('缺 marker #'+m[1]);
        });
      });
      // 4) 空文本 / 非法坐标
      // 注：textContent 里的 “<” 可能来自合法转义 &lt;，此项交给源码扫描，不在此误报
      ['x','y','cx','cy','r','d','width','height'].forEach(function(a){
        svg.querySelectorAll('['+a+']').forEach(function(el){
          var v=el.getAttribute(a)||'';
          if(/NaN|undefined|Infinity/.test(v)) issues.push('非法 '+a+'='+v.slice(0,20));
        });
      });
      // 5) id 重复（跨图）
      svg.querySelectorAll('[id]').forEach(function(el){
        var id=el.id;
        if(allIds[id]){ allIds[id].n++; } else allIds[id]={n:1,idx:idx};
      });
      if(issues.length) res.push({i:idx,issues:issues});
    });
    var dup=[];
    Object.keys(allIds).forEach(function(k){ if(allIds[k].n>1) dup.push(k+'×'+allIds[k].n); });
    return JSON.stringify({count:document.querySelectorAll('.audit-item > svg').length, bad:res, dup:dup.slice(0,20)});
  })()`);
  const r=typeof out==="string"?JSON.parse(out):out;
  console.log("SVG 总数", r.count, "有问题", r.bad.length);
  const meta=JSON.parse(fs.readFileSync("C:/apkbuild_phys/svg-audit.json","utf8"));
  r.bad.slice(0,40).forEach(b=>{
    console.log("-", meta[b.i]?meta[b.i].id:"?", meta[b.i]?meta[b.i].title:"", "\n   ", b.issues.slice(0,3).join("\n    "));
    if(process.env.DUMP){
      const svg=items[b.i].svg;
      console.log("   [TEXTS]");
      (svg.match(/<text[^>]*>[\s\S]*?<\/text>/g)||[]).forEach(t=>console.log("     "+t.replace(/\s+/g," ").slice(0,120)));
    }
  });
  console.log("重复 id:", (r.dup||[]).join(", "));
  ws.close(); child.kill(); setTimeout(()=>process.exit(0),300);
})().catch(e=>{console.error("ERR",e);child.kill();process.exit(1)});
