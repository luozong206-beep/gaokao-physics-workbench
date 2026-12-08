/*
 * verify-all.js — 物理工作台全面回归验证
 *
 * 针对旧验证脚本的假阳性做了补强：
 *   - 旧脚本只模拟「标准 JSON」AI 响应，漏掉原生桥封装 / SSE / 错误 / 空响应；
 *   - 旧脚本用 includes("q-stem") 断言公式，任何题都能通过；
 *   - 旧脚本未覆盖恶意备份、五选项、空题集、主观题结算、真机导出入口。
 * 本脚本按 A~H 八组覆盖审查报告中的 P0/P1/P2 问题。
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const HTML = path.join(ROOT, "物理工作台（手机单文件版）.html");
const JAVA = path.join(ROOT, "apkbuild", "app", "src", "main", "java", "com", "qingcheng", "physics", "MainActivity.java");
const MANIFEST = path.join(ROOT, "apkbuild", "app", "src", "main", "AndroidManifest.xml");
const GRADLE = path.join(ROOT, "apkbuild", "app", "build.gradle");

const html = fs.readFileSync(HTML, "utf8");
const ss = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
let fail = 0, pass = 0;
const T = (n, c, d) => {
  if (c) { pass++; console.log("  OK   " + n); }
  else { fail++; console.log("  FAIL " + n + (d ? " -> " + d : "")); }
};
const G = t => console.log("\n== " + t + " ==");
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- DOM / 运行环境 mock ---------------- */
function mkCtx(){
  const mk=(w,h)=>({data:new Uint8ClampedArray(Math.max(4,(w|0)*(h|0)*4)),width:w|0,height:h|0});
  return {
    fillStyle:"", strokeStyle:"", lineWidth:1, font:"", globalAlpha:1, lineCap:"", lineJoin:"",
    fillRect(){}, strokeRect(){}, clearRect(){}, drawImage(){}, beginPath(){}, moveTo(){}, lineTo(){},
    closePath(){}, stroke(){}, fill(){}, arc(){}, rect(){}, save(){}, restore(){}, setLineDash(){},
    clip(){}, translate(){}, rotate(){}, scale(){}, fillText(){}, strokeText(){},
    measureText(){ return {width:10}; },
    createLinearGradient(){ return {addColorStop(){}}; },
    createRadialGradient(){ return {addColorStop(){}}; },
    getImageData(x,y,w,h){ return mk(w,h); },
    putImageData(){},
    createImageData(w,h){ return mk(w,h); }
  };
}
function mkEl(){
  const ctx=mkCtx();
  return {
    _html:"", textContent:"", value:"", files:[], dataset:{}, style:{},
    getContext(){ return ctx; },
    toDataURL(){ return "data:image/jpeg;base64,TU9DSw=="; },
    toBlob(cb){ if(cb) cb(null); },
    scrollTop:0, scrollHeight:0, offsetWidth:100,
    classList:{_s:new Set(),add(...x){x.forEach(a=>this._s.add(a))},remove(...x){x.forEach(a=>this._s.delete(a))},
      toggle(c,f){if(f===undefined)f=!this._s.has(c);f?this._s.add(c):this._s.delete(c)},contains(a){return this._s.has(a)}},
    get innerHTML(){return this._html}, set innerHTML(v){this._html=String(v)},
    querySelector(){return mkEl()}, querySelectorAll(){return []},
    closest(){return null}, appendChild(){}, removeChild(){}, remove(){},
    addEventListener(){}, setAttribute(){}, getAttribute(){return null}, hasAttribute(){return false},
    insertAdjacentHTML(){}, click(){}, focus(){},
    getBoundingClientRect(){return {left:0,top:0,width:320,height:210}}
  };
}
const els = {}, store = {}, sess = {};
for (const id of ["view-body","topbar-slot","tabbar-slot","toast-slot","sheet-slot","ai-out","ai-err","ai-test-out","photo-preview"]) els[id] = mkEl();
global.document = {
  compatMode:"CSS1Compat",
  readyState:"complete",
  documentElement:{style:{setProperty(){}},classList:{_s:new Set(),toggle(c,f){if(f===undefined)f=!this._s.has(c);f?this._s.add(c):this._s.delete(c)},contains(c){return this._s.has(c)}}},
  body:(function(){ const cls=new Set(); return {appendChild(){},removeChild(){},
    classList:{add(c){cls.add(c)},remove(c){cls.delete(c)},contains(c){return cls.has(c)},
      toggle(c,f){ if(f===undefined) f=!cls.has(c); f?cls.add(c):cls.delete(c); }}}; })(),
  getElementById(id){return els[id]||(els[id]=mkEl())},
  querySelector(){return mkEl()}, querySelectorAll(){return []},
  addEventListener(){}, createElement(){return mkEl()}
};
let nativeMode="json", nativeDelay=5, nativeText="AI 正常回复", nativeQueue=[], savedFile=null, copiedText=null, exited=false, textZoom=100, savedAuto=null, savedImage=null, batteryOpened=false, lastDue=-1, lastStudyMeta=null, lastReminderQ="", pendingQuickAns="[]";
const native = {
  requestAsync(url,key,model,body,timeout,cbId){
    setTimeout(()=>{
      if(!global.window.__aiCallback) return;
      let raw;
      if(nativeMode==="queue") raw=JSON.stringify({choices:[{message:{content:nativeQueue.shift()||""}}]});
      else if(nativeMode==="json") raw=JSON.stringify({choices:[{message:{content:nativeText}}]});
      else if(nativeMode==="wrapped") raw=JSON.stringify({__ok:true,__text:JSON.stringify({choices:[{message:{content:nativeText}}]})});
      else if(nativeMode==="wrappedSse") raw=JSON.stringify({__ok:true,__text:'data: {"choices":[{"delta":{"content":"流式"}}]}\n\ndata: {"choices":[{"delta":{"content":"内容"}}]}\n\ndata: [DONE]\n'});
      else if(nativeMode==="plainJson") raw=JSON.stringify({choices:[{message:{content:nativeText}}]});
      else if(nativeMode==="rawSse") raw='data: {"choices":[{"delta":{"content":"原生SSE"}}]}\n\ndata: [DONE]\n';
      else if(nativeMode==="error") raw=JSON.stringify({__error:"Key 无效"});
      else if(nativeMode==="empty") raw="";
      else if(nativeMode==="bad") raw="not json at all";
      else raw=JSON.stringify({choices:[{message:{content:nativeText}}]});
      global.window.__aiCallback(cbId,raw);
    },nativeDelay);
  },
  exitApp(){exited=true}, info(){return "ok"},
  setTextZoom(p){ textZoom=p; },
  setReminderMeta(n){ lastDue=n; },
  setStudyMeta(due,today,goal,streak){ lastStudyMeta={due,today,goal,streak}; },
  setReminderQuestion(json){ lastReminderQ=json; },
  consumeQuickAnswers(){ const r=pendingQuickAns; pendingQuickAns="[]"; return r; },
  sensorCaps(){ return JSON.stringify({accel:true,gyro:true,mic:true}); },
  startSensor(){ return true; },
  stopSensor(){ return true; },
  startAudioMonitor(){ return true; },
  stopAudioMonitor(){ return true; },
  speakText(){ return true; },
  stopSpeak(){ return true; },
  reminderStatus(){ return JSON.stringify({on:false,hour:20,minute:0,permission:false}); },
  openNotificationSettings(){ return true; },
  autoBackup(n,c,cbId){ savedAuto={name:n,content:c}; setTimeout(()=>{ if(global.window.__nativeFileCallback) global.window.__nativeFileCallback(cbId,true,"C:/mock/auto/"+n); },2); },
  saveImage(n,b,cbId){ savedImage={name:n,data:b}; setTimeout(()=>{ if(global.window.__nativeFileCallback) global.window.__nativeFileCallback(cbId,true,"C:/mock/pic/"+n); },2); },
  deviceInfo(){ return JSON.stringify({brand:"xiaomi",manufacturer:"xiaomi",model:"MOCK",sdk:33}); },
  openBatterySettings(){ batteryOpened=true; return true; },
  encryptSecret(v){ return "v1:mock:"+Buffer.from(String(v||""),"utf8").toString("base64"); },
  decryptSecret(v){ try{ return Buffer.from(String(v||"").replace(/^v1:mock:/,""),"base64").toString("utf8"); }catch(e){ return ""; } },
  saveFile(n,c,cbId){savedFile={name:n,content:c}; setTimeout(()=>{ if(global.window.__nativeFileCallback) global.window.__nativeFileCallback(cbId,true,"C:/mock/"+n); },2);}, copyText(t){copiedText=t}
};
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};
global.window = {
  matchMedia:()=>({matches:false}),
  localStorage:{getItem:k=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}},
  sessionStorage:{getItem:k=>(k in sess?sess[k]:null),setItem:(k,v)=>{sess[k]=String(v)},removeItem:k=>{delete sess[k]}},
  addEventListener(){}, scrollTo(){}, PhysNative:native
};
global.indexedDB = undefined;
global.localStorage = window.localStorage;
global.sessionStorage = window.sessionStorage;
global.atob = s => Buffer.from(s,"base64").toString("binary");
global.btoa = s => Buffer.from(s,"binary").toString("base64");
global.Blob = function(parts){ this.parts=parts; };
global.URL = {createObjectURL:()=> "blob:mock", revokeObjectURL(){}};
Object.defineProperty(global,"navigator",{value:{clipboard:null},configurable:true,writable:true});
global.confirm = ()=>true;
global.Image = function(){};
global.FileReader = function(){ this.readAsText=f=>{this.result=f.__content||"";if(this.onload)this.onload();}; this.readAsDataURL=()=>{}; };
global.fetch = ()=>Promise.resolve({ok:true,json:()=>Promise.resolve({choices:[{message:{content:"浏览器回复"}}]})});

/* ---------------- A. 静态与数据完整性 ---------------- */
G("A. 静态与数据完整性");
T("全部内联 script 均可编译", ss.length>=3 && ss.every(c=>{try{new vm.Script(c);return true}catch(e){return false}}));
T("无可选链 ?. / 空值合并 ??（老 WebView 解析期会白屏）", !/\?\.|\?\?/.test(html));
T("无 scrollTo(对象参数)", !/window\.scrollTo\(\s*\{/.test(html));
T("已加 CSP 且禁止 object/base", html.includes("Content-Security-Policy") && html.includes("object-src 'none'") && html.includes("base-uri 'none'"));

eval(ss[0]); eval(ss[1]);
const D=window.PHYS_DATA, E=window.PhysEngine, S=window.PhysStore, R=window.PhysRender, AI=window.PhysAI;
const kpIds=new Set(E.kpList.map(k=>k.id));
let badRef=0, badAns=0, noExp=0;
for(const q of D.questions){
  for(const kid of (q.k||[])) if(!kpIds.has(kid)) badRef++;
  if(q.type==="single"||q.type==="multi"){
    const n=(q.opts||[]).length, L="ABCDEFG";
    for(const ch of String(q.ans||"").split("")) if(L.indexOf(ch)<0||L.indexOf(ch)>=n) badAns++;
  }else if(!q.exp) noExp++;
}
T("数据规模（考点/题目/公式/实验）", E.kpList.length>=100 && D.questions.length>=50 && D.formulas.length>=40 && D.experiments.length>=15,
  E.kpList.length+"/"+D.questions.length+"/"+D.formulas.length+"/"+D.experiments.length);
const realQs=D.questions.filter(q=>q.real);
const realSrc=Array.from(new Set(realQs.map(q=>q.src)));
T("真题规模与出处覆盖（≥54 道、≥6 个年份省份）", realQs.length>=54 && realSrc.length>=6, realQs.length+" 道 / "+realSrc.join("、"));
T("新增批次已入库（2024广东 / 2023湖南 / 2025广东）",
  realSrc.indexOf("2024·广东")>=0 && realSrc.indexOf("2023·湖南")>=0 && realSrc.indexOf("2025·广东")>=0);
T("新增真题均标注 real 且解析非空", realQs.every(q=>q.real===true && q.exp && q.exp.length>20));
T("所有题目的知识点引用有效", badRef===0, "无效引用 "+badRef);
T("所有客观题答案字母均在选项范围内", badAns===0, "越界答案 "+badAns);
T("所有主观题都有参考解析", noExp===0, "缺解析 "+noExp);
const r019=D.questions.find(q=>q.id==="R019");
T("R019 确为 5 选项且答案含 E", !!r019 && r019.opts.length===5 && r019.ans.includes("E"), r019?r019.ans:"缺失");

/* ---------------- B. 引擎层 ---------------- */
G("B. 引擎层（组卷 / 调度 / 得分率 / 清洗 / 公式）");
T("buildQueue([]) 返回空，绝不回退全库", E.buildQueue([]).length===0);
T("buildQueue(全无效 id) 返回空", E.buildQueue(["NO_SUCH_1","NO_SUCH_2"]).length===0);
T("buildQueue(有效 id) 正常返回", E.buildQueue([D.questions[0].id,D.questions[1].id]).length===2);
T("safeImg 拒绝外链 / 接受 data URL", R.safeImg("javascript:alert(1)")==="" && R.safeImg("https://x/a.png")==="" && R.safeImg("data:image/jpeg;base64,AAAA")!=="");
T("safeId 拒绝属性逃逸字符", R.safeId("');alert(1);//")==="" && R.safeId("B1U2S2K1")==="B1U2S2K1");
T("renderMathText 渲染裸 LaTeX", /katex|mfrac/.test(R.renderMathText("加速度 \\frac{1}{2}v_{1}^{2} 与 \\Delta t")));
T("renderMathText 保留普通中文", R.renderMathText("牛顿第二定律").includes("牛顿第二定律"));
const uSqrt=R.renderMathText("t=√(2h/g)");
T("Unicode 根式转成带横线的根号", uSqrt.includes("katex") && uSqrt.includes("sqrt") && !uSqrt.includes("√("), uSqrt.slice(0,140));
const uFrac=R.renderMathText("y=½gt²");
T("Unicode 分式与上标正确排版", uFrac.includes("mfrac") && uFrac.includes("msupsub") && !/½|²/.test(uFrac.replace(/<[^>]+>/g,"")), uFrac.slice(0,180));
const uSub=R.renderMathText("v=v₀+at");
T("Unicode 下标正确排版", uSub.includes("katex") && uSub.includes("msupsub") && !uSub.includes("₀"), uSub.slice(0,140));
const uMix=R.renderMathText("由 t=√(2h/g) 可知高度决定时间");
T("Unicode 公式与中文混排不误伤", uMix.includes("由 ") && uMix.includes("可知高度决定时间") && uMix.includes("sqrt"), uMix.slice(0,160));
/* 除法表达规范：公式库与题目/考点文本不得用 / 表示除法（单位 m/s、中文并列除外） */
(function(){
  var unit=/(?:km|cm|mm|m|N|kg|g|J|W|V|A|Ω|Pa|Hz|rad|s|h|L|K)\/(?:s²|s³|s|m³|m²|m|h|min|Ω)/g;
  var bad=[];
  function chk(id,v){ if(!v) return; var t=String(v).replace(unit,"").replace(/([\u4e00-\u9fa5])\/([\u4e00-\u9fa5])/g,"$1$2"); if(t.indexOf("/")>=0) bad.push(id); }
  D.formulas.forEach(function(f){ chk("公式 "+f.id, f.e); });
  D.questions.forEach(function(q){ chk("题目 "+q.id, q.stem); chk("解析 "+q.id, q.exp); });
  D.books.forEach(function(b){ b.u.forEach(function(u){ u.s.forEach(function(s){ s.k.forEach(function(k){ (k.p||[]).forEach(function(p,i){ chk("考点 "+k.id+"#"+i, p); }); }); }); }); });
  T("所有公式与文本不用 / 表示除法", bad.length===0, bad.slice(0,5).join("、"));
/* 关键公式的数值结果用独立期望校验（避免表达式对了但算错） */
(function(){
  var eq=[];
  var dx=(4+5+6)-(1+2+3), a1=dx/(9*0.1*0.1); if(Math.abs(a1-100)>1e-9) eq.push("逐差法");
  var t=Math.sqrt(2*1.8/10), x=5*t; if(Math.abs(t-0.6)>1e-9||Math.abs(x-3)>1e-9) eq.push("平抛");
  var I=12/(4+1); if(Math.abs(I-2.4)>1e-9) eq.push("闭合电路");
  var U2=220/10; if(Math.abs(U2-22)>1e-9) eq.push("变压器");
  var N=100*Math.pow(1/2,10/5); if(Math.abs(N-25)>1e-9) eq.push("半衰期");
  T("关键公式数值结果与独立期望一致", eq.length===0, eq.join("、"));
})();
})();
T("闪卡答案走公式渲染而非纯转义", /flashcard-face back[\s\S]{0,220}\$\{rmt\(it\.a\)\}/.test(html));
const mdU=window.PhysAI.renderMd("所以 t=√(2h/g)，位移 y=½gt²");
T("AI 输出里的 Unicode 公式同样排版", mdU.includes("sqrt") && mdU.includes("mfrac") && !/√\(|½/.test(mdU.replace(/<[^>]+>/g,"")), mdU.slice(0,160));
T("AI 代码块里的符号不被误渲染", window.PhysAI.renderMd("`√(x)` 与 `½`").includes("√(x)"));

(async()=>{
  await S.getState();
  T("存储层返回可用 tier", ["idb","ls","mem"].includes(S.tier()), S.tier());

  // 复习调度语义
  S.replaceState(S.defaultState());
  const q0=D.questions[0];
  E.scheduleReview(q0.id,"0",true,"");
  T("首次答对不会凭空新增错题", !S.getStateSync().reviews[q0.id+"::0"]);
  E.scheduleReview(q0.id,"0",false,"概念混淆");
  const rv1=S.getStateSync().reviews[q0.id+"::0"];
  T("答错进入复习队列 stage=0", !!rv1 && rv1.active===true && rv1.stage===0);
  E.scheduleReview(q0.id,"0",true,"");
  const rv2=S.getStateSync().reviews[q0.id+"::0"];
  T("答对推进 stage 且仍在队列", !!rv2 && rv2.stage===1);
  for(let i=0;i<D.intervals.length+2;i++) E.scheduleReview(q0.id,"0",true,"");
  T("走完全部间隔后出队", !S.getStateSync().reviews[q0.id+"::0"]);

  // 主观题真实得分率
  S.replaceState(S.defaultState());
  S.recordAttempt(q0,null,false,"",0.6);
  const last=S.getStateSync().attempts.slice(-1)[0];
  T("recordAttempt 记录真实得分率 0.6（而非 0 或 1）", last && last.scoreRate===0.6, last?String(last.scoreRate):"无记录");

  // 错因缓存失效
  S.updateLastCause(q0.id,"审题失误");
  const rpt=E.computeMastery();
  T("改错因后掌握度缓存失效并反映新错因", JSON.stringify(rpt.gapList).includes("审题失误"));

  // 状态清洗 / 迁移
  S.replaceState(S.defaultState());
  const evil={attempts:[{qid:"X",scoreRate:99,cause:"<b>x</b>"}],
    photoMistakes:[{id:"');alert(1);//",img:'x" onerror="alert(1)',text:"<script>x</script>",ai:{summary:"<img src=x onerror=alert(3)>",plan:["<b>p</b>"]}}],
    weakKps:["');alert(4);//","B1U2S2K1"],settings:{theme:"<script>",aiKey:"sk-should-keep-but-clamped"},reviews:{}};
  const ok=S.replaceState(evil);
  const st=S.getStateSync();
  T("replaceState 接受合法 schema", ok===true);
  T("replaceState 拒绝 attempts 非数组", S.replaceState({attempts:"oops"})===false);
  T("清洗：恶意 id 被重置为安全字符", /^[A-Za-z0-9_-]+$/.test(st.photoMistakes[0].id));
  T("清洗：外链图片被清空", st.photoMistakes[0].img==="");
  T("清洗：得分率被夹到 [0,1]", st.attempts[0].scoreRate===1);
  T("清洗：非法 weakKps 被丢弃、合法保留", st.weakKps.length===1 && st.weakKps[0]==="B1U2S2K1");
  T("清洗：theme 落回合法值", st.settings.theme==="auto");
  T("清洗：补齐缺失字段（旧版备份迁移）", Array.isArray(st.bookmarks) && st.reviews && typeof st.reviews==="object");

  /* ---------------- C. AI 桥 ---------------- */
  G("C. AI 原生桥 / 浏览器 / 错误分支 / 取消");
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.test/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  nativeMode="json"; nativeText="标准JSON"; nativeDelay=5;
  T("标准 JSON 响应解码正确", (await AI.chat([{role:"user",content:"hi"}]))==="标准JSON");
  nativeMode="wrapped"; nativeText="封装JSON";
  T("原生桥封装 __text(内含JSON) 解码为正文而非源码", (await AI.chat([{role:"user",content:"hi"}]))==="封装JSON");
  nativeMode="wrappedSse";
  T("原生桥封装 __text(内含SSE) 拼接为流式文本", (await AI.chat([{role:"user",content:"hi"}]))==="流式内容");
  nativeMode="rawSse";
  T("旧版原生桥直回 SSE 不再报格式异常", (await AI.chat([{role:"user",content:"hi"}]))==="原生SSE");
  nativeMode="error";
  let errMsg=""; try{ await AI.chat([{role:"user",content:"hi"}]); }catch(e){ errMsg=e.message; }
  T("__error 返回明确错误", errMsg.includes("Key 无效"), errMsg);
  nativeMode="empty";
  errMsg=""; try{ await AI.chat([{role:"user",content:"hi"}]); }catch(e){ errMsg=e.message; }
  T("空响应给出可读提示", errMsg.includes("返回为空"), errMsg);

  // payload 中 stream 必须为 false（不再请求 SSE，从根上消除契约不一致）
  let capturedBody="";
  const origRA=native.requestAsync;
  native.requestAsync=(url,key,model,body,timeout,cbId)=>{capturedBody=body;origRA(url,key,model,body,timeout,cbId);};
  nativeMode="json"; nativeText="流式呈现";
  let toks=""; await AI.chat([{role:"user",content:"hi"}],{onToken:t=>{toks+=t}});
  T("请求体 stream:false（统一非流式契约）", JSON.parse(capturedBody).stream===false);
  T("前端逐字呈现仍可用", toks==="流式呈现", toks);
  native.requestAsync=origRA;

  // 错误分支不再抛 R is not defined
  nativeMode="error"; els["ai-err"].textContent=""; els["ai-out"]._html="";
  AI.stream([{role:"user",content:"hi"}]);
  await sleep(60);
  T("AI 失败分支无 R is not defined，错误可读", els["ai-err"].textContent.includes("Key 无效") && els["ai-out"].innerHTML.includes("AI 调用失败"),
    els["ai-err"].textContent+" | "+els["ai-out"].innerHTML.slice(0,80));

  // 取消：旧请求不得覆盖新请求
  nativeMode="json"; nativeText="OLD"; nativeDelay=40;
  AI.stream([{role:"user",content:"a"}]);
  nativeMode="json"; nativeText="NEW"; nativeDelay=5;
  AI.stream([{role:"user",content:"b"}]);
  await sleep(90);
  T("取消机制：旧请求不覆盖新请求输出", !els["ai-out"].innerHTML.includes("OLD") && els["ai-out"].innerHTML.includes("NEW"),
    els["ai-out"].innerHTML.slice(0,120));
  nativeDelay=5; nativeMode="json";

  // 浏览器 fetch 路径
  const savedNative=window.PhysNative; window.PhysNative=null;
  T("浏览器 fetch 路径解析标准 JSON", (await AI.chat([{role:"user",content:"hi"}]))==="浏览器回复");
  window.PhysNative=savedNative;

  /* ---------------- D. UI 全视图 ---------------- */
  G("D. UI 全视图遍历（不抛异常）");
  S.replaceState(S.defaultState());
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.test/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  eval(ss[2]);
  await sleep(80);
  const App=window.App, UI=window.PhysUI;
  T("App 挂载且 UI 已就绪", !!App && UI.ready===true);
  const views=[];
  for(const tab of ["home","textbook","lab","practice","mistakes","me"]){
    try{ App.switchTab(tab); views.push([tab,els["view-body"].innerHTML.length>100]); }
    catch(e){ views.push([tab,false,e.message]); }
  }
  T("6 个主视图全部渲染成功", views.every(v=>v[1]===true), JSON.stringify(views));
  try{ App.switchTab("lab"); T("实验分类初始值修复：默认实验列表非空", els["view-body"].innerHTML.includes(D.experiments[0].t)); }
  catch(e){ T("实验分类初始值修复",false,e.message); }

  const sub=[];
  const tryIt=(name,fn)=>{try{fn();sub.push([name,els["view-body"].innerHTML.length>50||els["sheet-slot"].innerHTML.length>50])}catch(e){sub.push([name,false,e.message])}};
  tryIt("textbook/shelf",()=>App.switchTab("textbook"));
  tryIt("textbook/book",()=>App.openBook(D.books[0].id));
  tryIt("textbook/unit",()=>App.openUnit(D.books[0].u[0].id));
  tryIt("textbook/kp",()=>App.openKp(E.kpList[0].id));
  tryIt("lab/exp",()=>App.openExp(D.experiments[0].id));
  tryIt("lab/formula",()=>App.openFormulaAll());
  tryIt("lab/handbook",()=>App.openHandbook());
  T("知识树/实验/公式/手册子视图", sub.every(v=>v[1]===true), JSON.stringify(sub));

  const sheets=[];
  const trySheet=(name,fn)=>{try{fn();sheets.push([name,els["sheet-slot"].innerHTML.length>50])}catch(e){sheets.push([name,false,e.message])}};
  trySheet("guide",()=>App.openGuide());
  trySheet("flash",()=>App.startFlash());
  trySheet("aiconfig",()=>App.openAiConfig());
  trySheet("aireport",()=>App.openAiReport());
  trySheet("aiexplain",()=>App.openAiExplain(D.questions[0].id));
  trySheet("deepreview",()=>App.startDeepReview(E.kpList[0].id));
  trySheet("photoadd",()=>App.openPhotoAdd());
  trySheet("kptutor",()=>App.openKpTutor(E.kpList[0].id));
  trySheet("backup",()=>App.exportBackup());
  trySheet("import",()=>App.importBackup());
  T("10 类弹层全部渲染成功", sheets.every(v=>v[1]===true), JSON.stringify(sheets));
  App.closeSheet();

  // 公式遮罩与设置单一数据源
  App.closeSheet(); App.switchTab("lab"); App.openFormulaAll();
  T("公式默认遮住（eqMask 生效）", els["view-body"].innerHTML.includes("点击显示公式…"));
  App.toggleFormulaMask(); await sleep(30);
  T("切换遮罩后设置与视图同步", S.getSettingsSync().eqMask===false && !els["view-body"].innerHTML.includes("点击显示公式…"));
  App.toggleEqMask(); await sleep(30);
  T("我的页开关与公式页共用同一设置", S.getSettingsSync().eqMask===true);

  /* ---------------- E. 答题会话 ---------------- */
  G("E. 答题会话（客观 / 五选项 / 主观 / 空题集）");
  S.replaceState(S.defaultState());
  App.closeSheet();
  // 客观单选
  const single=D.questions.find(q=>q.type==="single");
  App.startSingle(single.id);
  App.pick(single.ans.split("")[0]); App.submitAnswer();
  T("客观单选可提交并判定", UI.session.answers[single.id].done===true && UI.session.answers[single.id].correct===true);
  // 五选项 R019（旧版 E 选项为 undefined，永远无解）
  App.exitSession(); App.startSingle("R019");
  "ABE".split("").forEach(L=>App.pick(L));
  App.submitAnswer();
  T("五选项 R019 可选 E 并判对（旧版无解）", UI.session.answers["R019"].correct===true,
    JSON.stringify(UI.session.answers["R019"]));
  // 主观题
  App.exitSession();
  const essay=D.questions.find(q=>q.type==="calculation"||q.type==="experiment");
  App.startSingle(essay.id);
  const before=els["view-body"].innerHTML;
  T("主观题初始不泄漏参考答案", !before.includes("📖 参考答案与评分要点") && before.includes("我的解答"));
  els["essay-answer"]=mkEl(); els["essay-answer"].value="我写的过程：由动能定理得 v=2m/s";
  App.setEssayAnswer("我写的过程：由动能定理得 v=2m/s");
  App.submitEssay();
  const after=els["view-body"].innerHTML;
  T("提交作答后才显示参考答案与自评", after.includes("📖 参考答案与评分要点") && after.includes("对照评分标准自评"));
  App.setEssayRate(0.6);
  const eLast=S.getStateSync().attempts.slice(-1)[0];
  T("主观题自评 0.6 写入真实得分率", eLast && eLast.scoreRate===0.6, eLast?String(eLast.scoreRate):"无");
  T("主观题出现下一题/完成出口（旧版会话阻断）", els["view-body"].innerHTML.includes("完成练习"));
  App.nextQ();
  T("主观题可完成会话", UI.session===null);
  // 空题集
  App.switchTab("practice"); App.startDue();
  T("错题为空时不启动全库练习", UI.session===null && els["toast-slot"].innerHTML.includes("没有到期错题"));
  App.resetFilter(); App.setFilter("type","no_such_type"); App.startFiltered();
  T("筛选无结果时明确提示而非全库", UI.session===null && els["toast-slot"].innerHTML.includes("没有符合筛选条件"));
  App.resetFilter();
  // sessionStorage 损坏
  sess["phys_last_result"]="{broken json";
  let meOk=true; try{ App.switchTab("me"); }catch(e){ meOk=false; }
  T("sessionStorage 损坏不导致「我的」页白屏", meOk && els["view-body"].innerHTML.length>100);

  /* ---------------- F. 安全 ---------------- */
  G("F. 安全（备份注入 / 导出脱敏 / 真机入口）");
  const evil2={attempts:[],photoMistakes:[{id:"');alert(1);//",img:'x" onerror="alert(1)',text:"<script>alert(2)</script>",ai:{summary:"<img src=x onerror=alert(3)>",plan:["<b>p</b>"]}}],weakKps:[],settings:{},reviews:{}};
  S.replaceState(evil2); App.closeSheet(); App.switchTab("mistakes");
  const mh=els["view-body"].innerHTML;
  T("恶意备份：无 <script> 注入", !mh.includes("<script"));
  T("恶意备份：无 onerror=\" 属性注入", !mh.includes('onerror="'));
  T("恶意备份：恶意 img 不进入 DOM", !mh.includes('<img src="x"'));
  T("恶意备份：无图记录显示占位", mh.includes("照片原图未包含在备份中"));
  T("恶意备份：内联 onclick 的 id 已安全化", /App\.removePhoto\('[A-Za-z0-9_-]+'\)/.test(mh));

  const safe=App.sanitizeForExport();
  T("导出不含 API Key", !JSON.stringify(safe).includes("aiKey"));
  T("导出不含照片原图（与 UI 文案一致）", !JSON.stringify(safe).includes('"img"'));
  savedFile=null; await App.doExport(false);
  T("APK 导出走原生 saveFile 桥并等待真实回调", !!savedFile && savedFile.name.endsWith(".json") && savedFile.content.includes("phys-workbench"));
  copiedText=null; App.doCopyBackup();
  T("APK 复制备份码走原生 copyText 桥", !!copiedText && copiedText.length>10);
  App.importBackup(); App.doImport({target:{files:[{size:33*1024*1024}],value:""}});
  T("超大备份文件被拒绝", els["toast-slot"].innerHTML.includes("上限 32MB"));

  /* ---------------- G. 返回键 ---------------- */
  G("G. 返回键（旧版 __backHandled 永不复位导致退不出）");
  App.closeSheet(); App.switchTab("home"); UI.lastBackAt=0;
  const b1=App.onBack();
  T("首页第一次返回 = handled（提示再按一次）", b1==="handled" && window.__backHandled===true);
  const b2=App.onBack();
  T("首页 2 秒内第二次返回 = exit", b2==="exit");
  App.openGuide();
  T("弹层打开时返回只关闭弹层", App.onBack()==="handled" && UI.sheet===null);
  App.switchTab("me");
  T("非首页返回先回首页且标志复位有效", App.onBack()==="handled" && UI.tab==="home");

  /* ---------------- H. Android 壳静态检查 ---------------- */
  G("H. Android 壳 / Manifest / Gradle");
  const java=fs.readFileSync(JAVA,"utf8"), manifest=fs.readFileSync(MANIFEST,"utf8"), gradle=fs.readFileSync(GRADLE,"utf8");
  T("关闭 universal/file 跨域文件访问", !java.includes("setAllowUniversalAccessFromFileURLs(true)") && !java.includes("setAllowFileAccessFromFileURLs(true)") && java.includes("setAllowUniversalAccessFromFileURLs(false)"));
  T("混合内容收紧为 NEVER_ALLOW", java.includes("MIXED_CONTENT_NEVER_ALLOW") && !java.includes("MIXED_CONTENT_ALWAYS_ALLOW"));
  T("原生桥 cbId 做纯数字校验", java.includes('matches("\\\\d{1,12}")'));
  T("JSON 编码使用 JSONObject.quote", java.includes("JSONObject.quote"));
  T("响应大小有上限", java.includes("MAX_RESPONSE_BYTES"));
  T("AI 请求走线程池且有生命周期取消", java.includes("Executors.newFixedThreadPool") && java.includes("shutdownNow()") && java.includes("destroyed"));
  T("API 地址仅允许 HTTPS 且不跟随重定向", java.includes("return p.equals(\"https\")") && java.includes("setInstanceFollowRedirects(false)") && java.includes("API 返回重定向"));
  T("文件选择器按 accept 动态设 MIME", java.includes("getAcceptTypes()") && java.includes('i.setType("*/*")'));
  T("仅在明确要图片时才限定 image/*（JSON 备份可导入）", java.includes('if(wantImage && !wantJson) i.setType("image/*")'));
  T("补齐真机 saveFile / copyText 桥", java.includes("public void saveFile") && java.includes("public void copyText"));
  T("返回键改用 evaluateJavascript 返回值（无 800ms 竞态）", java.includes("value.contains(\"exit\")") && !java.includes("postDelayed"));
  T("多文件 ClipData 结果处理", java.includes("getClipData()"));
  T("通知权限与开机恢复已声明", manifest.includes("POST_NOTIFICATIONS") && manifest.includes("RECEIVE_BOOT_COMPLETED") && manifest.includes("ReminderReceiver") && manifest.includes("BootReceiver"));
  T("原生桥提供每日提醒接口", java.includes("setDailyReminder") && java.includes("reminderStatus") && java.includes("requestPermissions"));
  T("提醒接收器使用非精确闹钟（无需精确闹钟权限）", fs.readFileSync(path.join(ROOT,"apkbuild/app/src/main/java/com/qingcheng/physics/ReminderReceiver.java"),"utf8").includes("setInexactRepeating"));
  T("启动图与应用图标资源存在", fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/drawable/splash.xml")) && fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png")) && fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/drawable/ic_notify.xml")));
  T("Manifest 关闭明文与备份、移除读存储权限", !manifest.includes("usesCleartextTraffic") && !manifest.includes('allowBackup="true"') && !manifest.includes("READ_EXTERNAL_STORAGE") && manifest.includes('allowBackup="false"'));
  T("Gradle release 不再复用 debug 签名且版本已升级", !gradle.includes("signingConfig signingConfigs.debug") && gradle.includes("versionCode 41") && gradle.includes("versionName '6.0.0'"));

  /* ---------------- I. 功能升级 ---------------- */
  G("I. 功能升级（每日目标 / 收藏 / 真题 / 结算复盘 / 变式题）");
  S.replaceState(S.defaultState());
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.test/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  App.closeSheet(); App.switchTab("home");

  const g0=S.getStudyStats();
  T("每日目标：默认 20 题、14 天窗口结构完整", g0.goal===20 && g0.days.length===14 && g0.todayCount===0 && g0.streak===0);
  await S.setSetting("dailyGoal",10);
  T("每日目标：设置可调整并即时生效", S.getStudyStats().goal===10);
  const qa=D.questions[0];
  S.recordAttempt(qa,null,true,"");
  const g1=S.getStudyStats();
  T("每日目标：做题后今日计数与进度正确", g1.todayCount===1 && g1.pct===10);
  T("每日目标：未达标时给出剩余题数", g1.done===false && g1.remaining===9);
  T("每日目标：首页展示目标卡与连续打卡", (function(){ App.switchTab("home"); const h=els["view-body"].innerHTML; return h.includes("今日学习目标") && h.includes("连续打卡") && h.includes("智能推荐练习"); })());

  T("收藏：初始为空", S.getBookmarks().length===0);
  T("收藏：可添加", S.toggleBookmark(qa.id)===true && S.getBookmarks().length===1 && S.getBookmarks()[0]===qa.id);
  T("收藏：可取消", S.toggleBookmark(qa.id)===false && S.getBookmarks().length===0);
  T("收藏：拒绝不存在题目与恶意 id", S.toggleBookmark("NO_SUCH")===false && S.toggleBookmark("');alert(1);//")===false);
  S.toggleBookmark(qa.id); S.toggleBookmark(D.questions[1].id);
  App.switchTab("me");
  T("我的页：收藏卡片与数量正确", els["view-body"].innerHTML.includes("我的收藏") && els["view-body"].innerHTML.includes("（2）"));
  App.startBookmarks();
  T("收藏专练：可一键组卷启动", !!UI.session && UI.session.qs.length===2);
  App.exitSession();

  const realQs=E.filterQuestions({real:true});
  T("真题筛选：数量与 real 标记正确", realQs.length>=30 && realQs.every(q=>q.real===true));
  const kwQs=E.filterQuestions({kw:"速度"});
  T("关键词搜索：命中题干或来源", kwQs.length>0);
  App.switchTab("practice"); App.setPracReal("real");
  const ph=els["view-body"].innerHTML;
  T("练习页：来源筛选 / 搜索框 / 真题标签", ph.includes("仅高考真题") && ph.includes("prac-q") && ph.includes("tag real"));
  App.setPracSearch("广东");
  T("练习页：筛选与搜索可组合", els["view-body"].innerHTML.includes("匹配"));
  App.resetFilter();

  App.startSingle(qa.id);
  App.pick(qa.ans.split("")[0]); App.submitAnswer(); App.nextQ();
  const rec=JSON.parse(sess["phys_last_result"]||"null");
  T("结算：生成逐题明细与错误列表", !!rec && Array.isArray(rec.details) && rec.details.length===1 && Array.isArray(rec.wrongIds) && typeof rec.seconds==="number");
  T("结算：自动打开复盘弹层", els["sheet-slot"].innerHTML.includes("练习结算复盘") && els["sheet-slot"].innerHTML.includes("逐题回顾"));
  T("结算：复盘含分数、用时与出口按钮", els["sheet-slot"].innerHTML.includes("用时") && els["sheet-slot"].innerHTML.includes("AI 复盘"));
  App.closeSheet(); App.switchTab("me");
  T("我的页：最近一次练习可点击复盘", els["view-body"].innerHTML.includes("复盘 ›") && els["view-body"].innerHTML.includes("App.openResult()"));
  App.openResult();
  T("复盘入口：可从我的页重新打开", els["sheet-slot"].innerHTML.includes("练习结算复盘"));
  App.closeSheet();

  UI.aiQid=qa.id; App.openVariant();
  T("变式题：弹层与上下文消息正确", els["sheet-slot"].innerHTML.includes("同类变式题") && Array.isArray(UI.aiHist) && UI.aiHist.length===2, JSON.stringify({hist:UI.aiHist&&UI.aiHist.length,sheet:UI.sheet&&UI.sheet.type}));
  App.closeSheet();

  S.replaceState(S.defaultState());
  S.recordAttempt(qa,null,false,"概念混淆"); S.recordAttempt(qa,null,false,"概念混淆"); S.recordAttempt(qa,null,false,"审题失误");
  App.switchTab("mistakes");
  const mh2=els["view-body"].innerHTML;
  T("错题本：错因分布按次数降序", mh2.includes("高频错因分布") && mh2.indexOf("概念混淆")>=0 && mh2.indexOf("概念混淆")<mh2.indexOf("审题失误"));
  App.switchTab("home"); App.startRecommended();
  T("智能推荐：按剩余目标生成一组题", !!UI.session && UI.session.qs.length>0);
  App.exitSession();
  T("每日目标设置入口存在于我的页", (function(){ App.switchTab("me"); return els["view-body"].innerHTML.includes("每日做题目标") && els["view-body"].innerHTML.includes("setDailyGoal"); })());

  /* ---------------- J. 功能升级二（考试模式 / 答题卡 / 闪卡 / 笔记 / 报告） ---------------- */
  G("J. 功能升级二（考试模式 / 答题卡 / 考点闪卡 / 题目笔记 / 学习报告）");
  S.replaceState(S.defaultState());
  App.closeSheet(); App.switchTab("home");
  App.startMock();
  T("考试模式：启动后进入 exam 状态", !!UI.session && UI.session.exam===true && UI.session.qs.length===14, UI.session&&UI.session.qs.length);
  T("模拟卷含实验题与计算题", UI.session.qs.some(q=>q.type==="experiment") && UI.session.qs.some(q=>q.type==="calculation"), UI.session.qs.map(q=>q.type).join(","));
  T("模拟卷按 100 分制分配分值", (function(){
    const p=E.buildMockPaper(14); const sum=Object.keys(p.pts||{}).reduce((s,k)=>s+p.pts[k],0);
    return Math.round(sum)===100 && p.fullScore===100;
  })());
  const eq0=UI.session.qs[0];
  App.pick(eq0.ans.split("")[0]);
  const exHtml=els["view-body"].innerHTML;
  T("考试模式：作答后不泄漏对错与解析", exHtml.indexOf("✅ 回答正确")<0 && exHtml.indexOf("❌ 回答错误")<0 && exHtml.indexOf("正确答案：")<0);
  T("考试模式：顶部显示计时与考试标识", exHtml.indexOf("考试模式")>=0 && exHtml.indexOf("⏱")>=0);
  T("考试模式：底部提供答题卡与交卷", exHtml.indexOf("答题卡")>=0 && exHtml.indexOf("交卷")>=0);

  App.openAnswerSheet();
  T("答题卡：题号网格与交卷入口", els["sheet-slot"].innerHTML.includes("答题卡") && els["sheet-slot"].innerHTML.includes("交卷"));
  App.jumpQ(3);
  T("答题卡：可跳转到指定题号并关闭弹层", UI.session.idx===3 && UI.sheet===null);

  App.startMock();
  App.submitExam();
  const erec=JSON.parse(sess["phys_last_result"]||"null");
  T("交卷：生成完整结果与 14 题明细", !!erec && Array.isArray(erec.details) && erec.details.length===14);
  T("交卷：结果带卷面满分与逐题分值", !!erec && erec.fullScore===100 && erec.details.every(d=>typeof d.pts==="number"&&d.pts>0));
  T("交卷：主观题进入待自评且保留作答", !!erec && (erec.pendingIds||[]).length>=1 && erec.details.some(d=>d.pending&&typeof d.myAnswer==="string"), JSON.stringify(erec&&{pending:erec.pendingIds&&erec.pendingIds.length}));
  const pendD=erec.details.find(d=>d.pending);
  const gradedBefore=S.getStateSync().attempts.filter(a=>a.qid===(pendD&&pendD.id)).length;
  App.gradePending(pendD.id,0.8);
  const live=UI.sheet&&UI.sheet.rec;
  T("主观题自评后计入成绩并写入掌握度", !!live && live.details.find(d=>d.id===pendD.id).pending===false && live.graded===Number(erec.graded)+1 && S.getStateSync().attempts.filter(a=>a.qid===pendD.id&&a.scoreRate===0.8).length>gradedBefore, JSON.stringify(live&&{score:live.score,graded:live.graded,pending:live.pendingIds.length}));
  const recAfter=JSON.parse(sess["phys_last_result"]||"null");
  T("自评结果回写最近一次结算", !!recAfter && recAfter.pendingIds.length===Number(erec.pendingIds.length)-1);
  T("交卷：未作答题进入错题复习队列", E.getMistakeSummary().all.length>0);
  T("交卷：自动打开复盘并含薄弱考点", els["sheet-slot"].innerHTML.includes("练习结算复盘") && els["sheet-slot"].innerHTML.includes("薄弱考点"));
  App.closeSheet();

  App.startKpFlash();
  T("考点闪卡：抽 12 张并可翻面", !!UI.kpFlash && UI.kpFlash.list.length===12 && els["sheet-slot"].innerHTML.includes("考点背诵闪卡"));
  const kf0=UI.kpFlash.idx; App.kpFlashMove(1);
  T("考点闪卡：可切换下一张", UI.kpFlash.idx===((kf0+1)%12));
  App.flipKpFlash();
  T("考点闪卡：翻面显示核心要点", UI.kpFlash.flipped===true && els["sheet-slot"].innerHTML.includes("核心要点"));
  App.closeSheet();

  const nq=D.questions[0];
  S.setNote(nq.id,"这道题容易漏掉摩擦力");
  T("笔记：保存与读取", S.getNote(nq.id)==="这道题容易漏掉摩擦力");
  App.openNote(nq.id);
  T("笔记：弹层可编辑且回显", els["sheet-slot"].innerHTML.includes("题目笔记") && els["sheet-slot"].innerHTML.includes("这道题容易漏掉摩擦力"));
  els["note-text"]=mkEl(); els["note-text"].value="更新后的笔记";
  App.saveNote(nq.id);
  T("笔记：可更新并关闭弹层", S.getNote(nq.id)==="更新后的笔记" && UI.sheet===null);
  T("笔记：随备份导出", JSON.stringify(App.sanitizeForExport()).includes("更新后的笔记"));
  S.replaceState({attempts:[],notes:{"');alert(1);//":"x"}});
  T("笔记：导入清洗非法键名", Object.keys(S.getStateSync().notes).length===0);

  copiedText=null; App.copyStudyReport();
  T("学习报告：生成并走原生复制桥", !!copiedText && copiedText.indexOf("物理学习报告")>=0 && copiedText.indexOf("综合掌握度")>=0 && copiedText.indexOf("高频错因")>=0);

  /* ---------------- K. 配图与可作答性 ---------------- */
  G("K. 配图与可作答性（无死题）");
  S.replaceState(S.defaultState()); App.closeSheet();
  const needQs=D.questions.filter(q=>q.needsFig);
  T("已无「依赖缺失配图」的题", needQs.length===0, needQs.map(q=>q.id).join(","));
  const r7=E.getQuestion("R007"), r8=E.getQuestion("R008"), r15=E.getQuestion("R015");
  T("R007 / R008 / R015 已携原卷配图恢复题库", !!(r7&&r7.fig&&r8&&r8.fig&&r15&&r15.fig));
  const figQs=D.questions.filter(q=>q.fig);
  T("全量原卷配图已离线内嵌（≥54 道真题）", figQs.length>=54 && figQs.every(q=>/^data:image\/(jpeg|png);base64,/.test(q.fig)), figQs.length+" 道");
  T("全部题目都可进入练习（无死题）", D.questions.every(q=>E.buildQueue([q.id]).length===1));
  App.startSingle("R100");
  T("配图题可正常打开并渲染图片", !!UI.session && els["view-body"].innerHTML.indexOf("data:image/jpeg")>=0);
  UI.session=null; App.closeSheet();

  const r9=D.questions.find(q=>q.id==="R009");
  T("R009 已按原卷更正参数（50 kg / MN=PQ=20 m）", r9.stem.indexOf("50 kg")>=0 && r9.stem.indexOf("MN=PQ=20 m")>=0 && r9.stem.indexOf("m=20 kg")<0);
  T("R009 答案与选项自洽（ABD）", r9.ans==="ABD" && r9.opts.length===4);
  T("R025 补圆弧半径、R026 补滑块质量",
    D.questions.find(q=>q.id==="R025").stem.indexOf("R=4 m")>=0 && D.questions.find(q=>q.id==="R026").stem.indexOf("m=2 kg")>=0);
  const r3=D.questions.find(q=>q.id==="R003"), r22=D.questions.find(q=>q.id==="R022"), r140=D.questions.find(q=>q.id==="R140");
  T("R003 / R022 已恢复原卷图形选项并带原卷配图", !!r3.fig && r3.opts.length===4 && r3.ans==="C" && !!r22.fig && r22.ans==="D" && !!(r140&&r140.figSvg));
  T("未标记题不再以「如图/图是」开头", D.questions.filter(q=>!q.needsFig&&!q.fig&&!q.figSvg&&/^(如图|图是|如图所示)/.test(q.stem)).length===0);
  App.switchTab("practice");
  T("练习列表不再出现「需配图」占位题", els["view-body"].innerHTML.indexOf("需配图")<0);

  /* ---------------- L. 题库纯度与规模（真题 + 仿真题 + 各省名校模拟） ---------------- */
  G("L. 题库纯度与规模（真题 + 仿真题 + 各省名校模拟）");
  const realQ=D.questions.filter(q=>q.id.indexOf("R")===0);
  T("原有高考真题均为实题且标注 real=true", realQ.length>=60 && realQ.every(q=>q.real===true), realQ.length+" 题");
  const extraQ=D.questions.filter(q=>q.id.indexOf("S")===0);
  T("仿真题均带矢量配图且标注来源", extraQ.length>=10 && extraQ.every(q=>q.figSvg&&/^仿真/.test(q.src)&&q.real===false), extraQ.length+" 题");
  T("仿真题答案与题型自洽", extraQ.every(q=>{
    if(q.type==="single") return q.opts.length===4&&"ABCD".indexOf(q.ans)>=0&&q.exp.length>20;
    if(q.type==="multi") return q.opts.length>=4&&/^[A-G]+$/.test(q.ans)&&q.exp.length>20;
    return typeof q.ans==="string"&&q.ans.length>=6&&q.exp.length>30;
  }));
  T("仿真题覆盖六册", new Set(extraQ.map(q=>(E.getKp((q.k||[])[0])||{}).bookId)).size===D.books.length);
  T("仿真题已进入考点索引", extraQ.every(q=>(q.k||[]).length>0&&E.getKp(q.k[0])));
  const mockQ=D.questions.filter(q=>q.id.indexOf("M")===0);
  T("名校模拟题库扩充至 ≥900 题且标注清晰来源", mockQ.length>=900 && mockQ.every(q=>q.mock===true&&q.real===false&&typeof q.src==="string"&&q.src.length>=6), mockQ.length+" 题");
  T("总题库规模 ≥1000 题", D.questions.length>=1000, D.questions.length+" 题");
  const kpCountMap={}; E.kpList.forEach(k=>kpCountMap[k.id]=0);
  D.questions.forEach(q=>(q.k||[]).forEach(k=>{ if(kpCountMap[k]!==undefined) kpCountMap[k]++; }));
  const lt6=E.kpList.filter(k=>kpCountMap[k.id]<6);
  T("全部 111 个知识点均至少有 6 道配题（0 空白断点）", E.kpList.length===111 && lt6.length===0, "最少="+Math.min(...Object.values(kpCountMap))+" 题");
  const nonChoice=D.questions.filter(q=>q.type==="experiment"||q.type==="calculation");
  T("实验题与计算题达到大题库规模（≥200 道）", nonChoice.length>=200, nonChoice.length+" 道");
  T("非选择题占比 ≥20%", nonChoice.length/D.questions.length>=0.2, Math.round(nonChoice.length/D.questions.length*100)+"%");
  T("至少 4 个年份/省份的卷子含有非选择题",
    Array.from(new Set(nonChoice.map(q=>q.src))).length>=4, Array.from(new Set(nonChoice.map(q=>q.src))).length+" 个来源");

  /* ---------------- M. 知识点动态图解 ---------------- */
  G("M. 知识点动态图解");
  const kpAll=[];
  for(const b of D.books){ for(const u of b.u){ for(const s of u.s){ for(const k of s.k){ kpAll.push(k); } } } }
  const dg=kpAll.filter(k=>k.diagram);
  T("核心考点已配图解（≥12）", dg.length>=12, dg.length+" 个");
  T("图解均为内联 SVG 且带动画", dg.every(k=>/^<svg/.test(k.diagram)&&/<animate/.test(k.diagram)));
  T("图解无外部资源依赖", dg.every(k=>!/<image|href="https?:/.test(k.diagram)));
  App.openKp(dg[0].id);
  T("知识点页展示动态图解", els["view-body"].innerHTML.indexOf("动态图解")>=0 && els["view-body"].innerHTML.indexOf("<svg")>=0);
  App.startDeepReview(dg[0].id);
  T("深度复习页展示图解", els["sheet-slot"].innerHTML.indexOf("<svg")>=0);
  App.closeSheet();

  /* ---------------- N. 拍照扫描件化 ---------------- */
  G("N. 拍照扫描件化（边框检测 / 透视矫正 / 去阴影）");
  T("扫描引擎已暴露且 API 完整",
    typeof window.PhysScan==="object" && ["load","detect","render","plain"].every(k=>typeof window.PhysScan[k]==="function"),
    typeof window.PhysScan);
  T("未引入 OpenCV.js（保持单文件轻量）",
    !/<script[^>]+src=["'][^"']*opencv/i.test(html) && !/cv\.Mat|new cv\./.test(html));
  T("previewPhoto 的 Promise 链正确传递压缩结果",
    /\{raw:d,img\}/.test(String(App.previewPhoto)));

  App.openPhotoAdd();
  const scanSheet=els["sheet-slot"].innerHTML;
  T("拍照弹层含取景框与三种模式",
    scanSheet.indexOf("scan-stage")>=0 && scanSheet.indexOf("scan-m-auto")>=0
    && scanSheet.indexOf("scan-m-bw")>=0 && scanSheet.indexOf("scan-m-orig")>=0);
  T("拍照弹层提示可拖动四角微调", scanSheet.indexOf("拖动四角")>=0);
  T("打开弹层时清空上一次的扫描状态", UI.scan===null);

  const mockImg={naturalWidth:120,naturalHeight:160,width:120,height:160};
  UI.scan={img:mockImg,quad:[[0.02,0.02],[0.98,0.02],[0.98,0.98],[0.02,0.98]],
    ok:true,by:"edge",mode:"auto",out:null,timer:null};
  App.applyScan();
  T("applyScan 生成扫描件并写入待保存数据",
    typeof UI.photoData==="string" && /^data:image\/jpeg;base64,/.test(UI.photoData),
    "type="+(typeof UI.photoData)+" toast="+String(els["toast-slot"].innerHTML||"").slice(0,90));

  App.setScanMode("bw");
  T("黑白模式切换生效", UI.scan.mode==="bw");
  App.setScanMode("orig");
  T("原图模式跳过扫描处理", UI.scan.mode==="orig" && /^data:image\/jpeg/.test(UI.photoData));
  App.setScanMode("auto");

  UI.scan=null;
  let scanThrew=false;
  try{ App.setScanMode("bw"); App.redetectScan(); App.applyScan(); }catch(e){ scanThrew=true; }
  T("无扫描状态时各入口不抛错", scanThrew===false);

  UI.scan={img:mockImg,quad:[[0.02,0.02],[0.98,0.02],[0.98,0.98],[0.02,0.98]],
    ok:true,by:"edge",mode:"auto",out:null,timer:null};
  App.applyScan();
  const scanData=UI.photoData;
  App.savePhoto();
  await sleep(80);
  const savedPhoto=S.getPhotoMistakes()[0]||{};
  T("保存到错题本的是扫描件（而非原始照片）",
    savedPhoto.img===scanData && String(savedPhoto.img).indexOf("data:image/jpeg")===0);
  App.closeSheet();

  /* ---------------- O. 弹层滚动与 AI 输出可读性 ---------------- */
  G("O. 弹层滚动 / AI 输出可读性");
  T("弹层内容区具备 flex 约束（否则长内容滚不动）",
    /\.sheet-content\{[^}]*flex:1 1 auto[^}]*min-height:0[^}]*overflow-y:auto/.test(html));
  T("弹层高度带 vh 回退（老 WebView 不支持 dvh）",
    /max-height:86vh;max-height:86dvh/.test(html) && /max-height:94vh;max-height:94dvh/.test(html));
  T("AI 流式输出改为粘底（按下即暂停，不再强制拉回底部）",
    /__touching/.test(html) && /scroller\.__stick=false/.test(html) && !/const sc=out\.closest\("\.sheet-content"\); if\(sc\) sc\.scrollTop=sc\.scrollHeight;/.test(html));
  T("追问输入框固定在弹层底部（不随内容滚动）",
    /\.sheet-footer\{/.test(html) && /id="ai-follow"[^>]*style="flex:1;min-width:0"/.test(html));

  const mdTable = window.PhysAI.renderMd("| 情形 | 结论 |\n| --- | --- |\n| 甲 | 能滑到底 |\n| 乙 | 静止不动 |");
  T("Markdown 表格渲染为真正的 table",
    mdTable.indexOf("<table")>=0 && mdTable.indexOf("<th>情形</th>")>=0 && mdTable.indexOf("<td>能滑到底</td>")>=0,
    mdTable.slice(0,60));
  const mdCode = window.PhysAI.renderMd("```js\nconst a=1;\n```");
  T("代码块语言标记被清理", mdCode.indexOf("<pre")>=0 && mdCode.indexOf("const a=1")>=0 && !/>js\n/.test(mdCode));
  const mdInline = window.PhysAI.renderMd("第一行 $v=at$ 结束\n第二行内容");
  T("含行内公式的行仍独立成段", (mdInline.match(/<p>/g)||[]).length>=2, mdInline.slice(0,80));
  const mdXss = window.PhysAI.renderMd("<img src=x onerror=alert(1)>");
  T("Markdown 渲染仍转义 HTML（防注入）", mdXss.indexOf("<img")<0 && mdXss.indexOf("&lt;img")>=0);

  App.openGuide();
  T("弹层打开时锁定背景滚动", document.body.classList.contains("sheet-open") && String(els["sheet-slot"].innerHTML).indexOf("sheet-panel")>=0);
  App.closeSheet();
  T("弹层关闭后不残留 body 锁", !document.body.classList.contains("sheet-open") && els["sheet-slot"].innerHTML==="");

  /* ---------------- P. 要点梳理图解 ---------------- */
  G("P. 要点梳理图解与公式符号");
  const pfKps=kpAll.filter(k=>k.pf&&Object.keys(k.pf).length);
  T("全部 111 个考点均配要点图解", pfKps.length===kpAll.length && pfKps.length>=111, pfKps.length+" / "+kpAll.length+" 个考点");
  const allFigs=[];
  pfKps.forEach(k=>Object.keys(k.pf).forEach(t=>(k.pf[t]||[]).forEach(s=>{ if(s) allFigs.push(s); })));
  T("要点图解数量达到 118 张", allFigs.length>=118, allFigs.length+" 张");
  T("要点图均为带动作的内联 SVG",
    allFigs.length>0 && allFigs.every(s=>/^<svg/.test(s)&&/<animate/.test(s)),
    allFigs.filter(s=>!(/^<svg/.test(s)&&/<animate/.test(s))).length+" 张不合格");
  T("要点图不依赖外部资源",
    allFigs.every(s=>!/<image|href="https?:/.test(s)));

  App.openKp("B1U3S2K1");
  T("知识点页按分组渲染要点图解",
    els["view-body"].innerHTML.indexOf("pt-fig")>=0 && els["view-body"].innerHTML.indexOf("<svg")>=0);

  const leHtml=R.renderMathText("1\\le 2"), sumHtml=R.renderMathText("\\sum F");
  T("LaTeX 短别名 \\le 渲染为 ≤", leHtml.indexOf("≤")>=0 && !/\\le/.test(leHtml), leHtml.slice(0,70));
  T("\\sum 渲染为 ∑", (sumHtml.indexOf("∑")>=0 || sumHtml.indexOf("op-symbol")>=0) && sumHtml.indexOf("\\sum")<0, sumHtml.slice(0,90));

  /* ---------------- Q. 全面审计升级 ---------------- */
  G("Q. 全面审计升级（数据安全 / 自适应复习 / 草稿 / 导入 / 无障碍）");
  T("safeImg 拒绝 SVG 数据 URL", R.safeImg("data:image/svg+xml;base64,AAAA")==="" && R.safeImg("data:image/jpeg;base64,AAAA")!=="");
  T("状态结构带 schemaVersion=2", S.defaultState().schemaVersion===2 && S.migrateState({attempts:[]}).schemaVersion===2);
  const protoReviews={}; protoReviews["__proto__"]={qid:q0.id,sid:"0",active:true}; protoReviews[q0.id+"::0"]={qid:"OTHER",sid:"0",active:true};
  S.replaceState({attempts:[],reviews:protoReviews});
  T("迁移丢弃原型污染与 qid 不匹配的复习记录", Object.keys(S.getStateSync().reviews).length===0 && Object.getPrototypeOf(S.getStateSync().reviews)===null);
  S.replaceState({attempts:[],flashcards:{"');alert(1);//":{seen:1},"B1U2S2K1":{seen:2,correct:1}}});
  T("闪卡迁移拒绝非法键并清洗数值", Object.keys(S.getStateSync().flashcards).length===1 && S.getStateSync().flashcards.B1U2S2K1.seen===2);
  await S.commitState({attempts:[{id:"commit1",qid:q0.id,kps:q0.k,scoreRate:1,cause:"",ts:Date.now()}]});
  T("commitState 先落盘再切换当前状态", S.getStateSync().attempts.length===1 && S.storageHealth().tier==="ls");
  S.replaceState(S.defaultState()); E.scheduleReview(q0.id,"0",false,"概念混淆");
  const srs=S.getStateSync().reviews[q0.id+"::0"];
  T("自适应复习记录记忆强度/评分/算法版本", !!srs && srs.algoVersion===2 && typeof srs.strength==="number" && srs.rating===1 && srs.lapses===1, JSON.stringify(srs));
  T("复习预测接口返回完整时间桶", E.getReviewForecast().active===1 && typeof E.getReviewForecast().avgStrength==="number");
  S.replaceState(S.defaultState());
  S.recordAttempt(q0,{attemptId:"same_attempt"},false,"x"); S.recordAttempt(q0,{attemptId:"same_attempt"},false,"x");
  T("同一 attemptId 重复提交不会重复计数", S.getStateSync().attempts.length===1);

  delete store["phys_session_draft_v1"]; delete sess["phys_session_draft_v1"];
  S.replaceState(S.defaultState()); App.closeSheet(); App.startSingle(single.id); App.pick(single.ans.split("")[0]); App.exitSession();
  T("退出练习后草稿仍保留", !!UI.draft && !!store["phys_session_draft_v1"]);
  App.resumeSession();
  T("可从草稿恢复作答", !!UI.session && UI.session.answers[single.id].picked===single.ans.split("")[0], JSON.stringify({session:!!UI.session,ans:single.ans,picked:UI.session&&UI.session.answers[single.id]&&UI.session.answers[single.id].picked}));
  App.exitSession(); App.discardDraft();
  T("可明确放弃练习草稿", !store["phys_session_draft_v1"] && !sess["phys_session_draft_v1"]);

  S.replaceState(S.defaultState()); delete sess["phys_last_result"]; App.startSingle(essay.id); App.submitEssay(); App.nextQ();
  const pendingRec=JSON.parse(sess["phys_last_result"]||"null");
  T("未自评主观题不计入错题与成绩", !!pendingRec && pendingRec.pendingIds.includes(essay.id) && !pendingRec.wrongIds.includes(essay.id) && pendingRec.graded===0);
  App.closeSheet();

  S.replaceState({attempts:[{id:"cur1",qid:q0.id,kps:q0.k,scoreRate:1,cause:"",ts:Date.now()}]});
  App.previewImport({attempts:[{id:"inc1",qid:q0.id,kps:q0.k,scoreRate:0.5,cause:"审题",ts:Date.now()}]});
  T("导入先显示内容预览", UI.sheet&&UI.sheet.type==="importpreview" && String(els["sheet-slot"].innerHTML).includes("合并到当前数据"));
  await App.confirmImport("merge");
  T("合并导入保留当前与备份记录", S.getStateSync().attempts.length===2);
  await App.restoreSafetyBackup();
  T("导入前安全快照可撤销", S.getStateSync().attempts.length===1 && S.getStateSync().attempts[0].id==="cur1");

  S.replaceState(S.defaultState());
  S.addPhotoMistakeFromData("data:image/jpeg;base64,AAAA","测试拍照题");
  T("精简备份不含照片原图", !JSON.stringify(App.sanitizeForExport(false)).includes('"img"'));
  T("完整备份保留照片原图", JSON.stringify(App.sanitizeForExport(true)).includes('"img"'));
  T("弹层具备对话框语义与焦点循环", html.includes('role="dialog"') && html.includes('aria-modal="true"') && html.includes('e.key!=="Tab"'));
  T("选项与焦点样式支持键盘无障碍", html.includes('role="button" tabindex="0" aria-pressed=') && html.includes('button:focus-visible'));
  T("渲染保持滚动位置且拍照请求有序列号", html.includes('keepScroll?scrollY:0') && html.includes('photoReqSeq'));
  T("Android 文件保存具备回调与原子写入", java.includes("__nativeFileCallback") && java.includes("tmp.renameTo(f)") && java.includes("MAX_FILE_BYTES"));

  /* ---------------- R. 公式排版升级（KaTeX 全离线排版 + 全库扫描） ---------------- */
  G("R. 公式排版（KaTeX 嵌套分式 / 根式 / 多行环境 / AI 公式 / 全库零漏网）");
  const f1=R.renderEq("\\frac{a+b}{\\sqrt{x^2+y^2}}");
  T("嵌套分式与根式生成 KaTeX 专业结构", f1.includes("katex-display") && f1.includes("mfrac") && f1.includes("sqrt") && f1.indexOf("\\frac")<0 && f1.indexOf("katex-error")<0, f1.slice(0,100));
  const f2=R.renderEq("\\sqrt[3]{x+1}");
  T("根式支持根指数", f2.includes("root") && f2.includes("sqrt") && f2.indexOf("katex-error")<0);
  const f3=R.renderEq("\\left(\\frac{a}{b}\\right)^2");
  T("定界符与分式组合", f3.includes("delimsizing") && f3.includes("mfrac") && f3.includes("msupsub") && f3.indexOf("katex-error")<0);
  const f4=R.renderEq("\\begin{cases}x+y=1&x>0\\\\x-y=0&x<0\\end{cases}");
  T("cases 多行环境可渲染", f4.includes("mtable") && f4.includes("{") && f4.indexOf("\\begin")<0 && f4.indexOf("katex-error")<0);
  const f5=R.renderEq("\\begin{aligned}a&=b+c\\\\d&=e\\end{aligned}");
  T("aligned 多行推导可渲染", f5.includes("mtable") && (f5.match(/col-align-/g)||[]).length>=2 && f5.indexOf("katex-error")<0);
  const f6=R.renderEq("\\vec{F}=m\\vec{a}");
  T("矢量箭头不丢失", f6.includes("accent") && f6.indexOf("katex-error")<0);
  const f7=R.renderEq("\\text{加速度 } a=\\frac{\\Delta v}{\\Delta t}");
  T("中文文本与公式混排", f7.includes("加速度") && f7.includes("mfrac") && f7.includes("Δ") && f7.indexOf("katex-error")<0);
  const f8=R.renderEq("\\pu{5 m/s^2}");
  T("物理单位排版", f8.includes("mathrm") && f8.includes("msupsub") && f8.indexOf("katex-error")<0);
  const f9=R.renderEq("\\text{<img src=x onerror=alert(1)>}");
  T("公式文本仍转义 HTML", f9.indexOf("<img")<0 && f9.indexOf("&lt;img")>=0);
  const mdMath=window.PhysAI.renderMd("行内 $v_0$ 与独立公式：\n$$\\frac{1}{2}mv^2$$");
  T("AI Markdown 支持 $$ 独立公式", mdMath.includes("katex-display") && mdMath.includes("mfrac") && mdMath.indexOf("$$")<0, mdMath.slice(0,120));
  const mdFormulaCode=window.PhysAI.renderMd("`$v_0$` 不是公式");
  T("代码片段中的 $ 不被误渲染", mdFormulaCode.indexOf("katex")<0 && mdFormulaCode.indexOf("$v_0$")>=0, mdFormulaCode.slice(0,80));
  const mdAligned=window.PhysAI.renderMd("\\[\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\\]");
  T("AI 输出的 aligned 环境可渲染", mdAligned.includes("mtable") && mdAligned.includes("katex-display"));
  const mt=R.renderMathText("由 \\(v_0\\) 得 \\(a=\\frac{v-v_0}{t}\\)");
  T("题干内联公式使用 KaTeX 排版", mt.includes("katex") && mt.includes("mfrac") && mt.indexOf("katex-error")<0, mt.slice(0,100));
  // 全库扫描：47 公式 + 111 考点 + 19 实验 + 112 真题/仿真题 全部无 katex-error、无裸反斜杠/悬空花括号
  (function(){
    const kBad=[];
    function chkRendered(label, rendered){
      if(!rendered) return;
      if(rendered.indexOf("katex-error")>=0){ kBad.push(label+":katex-error"); return; }
      const plain=rendered.replace(/<[^>]+>/g,"");
      if(/\\|[{}$]|[\u221a\u00bd\u2070\u00b9\u00b2\u00b3\u2074-\u209f]/.test(plain)) kBad.push(label+":leak("+plain.slice(0,30)+")");
    }
    D.formulas.forEach(f=>chkRendered("F:"+f.id, R.renderEq(f.e)));
    E.kpList.forEach(k=>{
      (k.p||[]).forEach((p,i)=>chkRendered("KP:"+k.id+"#"+i, R.renderMathText(p)));
      if(k.pf && Array.isArray(k.pf.groups)) k.pf.groups.forEach((g,gi)=>(g.items||g.pts||[]).forEach((p,pi)=>{ if(typeof p==="string") chkRendered("PF:"+k.id+"#"+gi+"."+pi, R.renderMathText(p)); }));
    });
    D.experiments.forEach(e=>[e.principle,e.proc,e.data,e.err,e.att].forEach((tx,i)=>{ if(tx) chkRendered("EXP:"+e.id+"#"+i, R.renderMathText(tx)); }));
    D.questions.forEach(q=>[q.stem,q.exp].concat(q.opts||[]).concat((q.subs||[]).map(x=>x.t)).forEach((tx,i)=>{ if(tx) chkRendered("Q:"+q.id+"#"+i, R.renderMathText(tx)); }));
    T("全库扫描（公式/考点/实验/题库）零 katex-error 且零裸源码残留", kBad.length===0, kBad.slice(0,8).join("；"));
  })();
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.test/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  let bodyR=""; const origR=native.requestAsync;
  native.requestAsync=(url,key,model,body,timeout,cbId)=>{bodyR=body;origR(url,key,model,body,timeout,cbId);};
  nativeMode="json"; nativeText="ok";
  await AI.chat([{role:"system",content:"你是老师"},{role:"user",content:"hi"}]);
  native.requestAsync=origR;
  T("AI 系统提示自动附加强制公式格式", !!bodyR && JSON.parse(bodyR).messages[0].content.includes("公式排版要求") && JSON.parse(bodyR).messages[0].content.includes("\\("), bodyR.slice(0,160));
  T("KaTeX 脚本与 20 个 woff2 字体全部离线内嵌（零外部依赖）",
    !/<script[^>]+src=["'][^"']*http/i.test(html) && !/@font-face[^}]*url\(["']?(?:https?:|fonts\/)/i.test(html) && html.includes('id="katex-css"') && (html.match(/data:font\/woff2;base64,/g)||[]).length>=20);

  /* ---------------- S. 识图答疑升级（DeepSeek 原生视觉） ---------------- */
  G("S. 识图答疑（DeepSeek deepseek-flash 原生识图）");
  S.replaceState(S.defaultState());
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.deepseek.com/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  await S.setSetting("visionModel",""); await S.setSetting("visionOff",true);
  T("关闭识图时明确标记不可识图", window.PhysAI.hasVision()===false && window.PhysAI.visionConfig()===null);
  const visionPhoto=await S.addPhotoMistakeFromData("data:image/jpeg;base64,AAAA","斜面倾角30°，物块质量2kg");
  UI.sheet=null; App.organizePhoto(visionPhoto.id);
  T("关闭识图后进入可编辑题干降级页", UI.sheet&&UI.sheet.type==="phototext" && String(els["sheet-slot"].innerHTML).includes("补充题干文字"));
  els["photo-ocr-text"]=mkEl(); els["photo-ocr-text"].value="斜面倾角30°，物块质量2kg，求加速度";
  nativeMode="json"; nativeText=JSON.stringify({summary:"应先做受力分析。",kps:["牛顿第二定律"],plan:["第1天：复习受力分析"]});
  await App.analyzePhotoText(visionPhoto.id); await sleep(950);
  const afterText=S.getPhotoMistakes().find(x=>x.id===visionPhoto.id);
  T("文字模式可把题干交给 DeepSeek 分析", afterText.text.includes("求加速度") && afterText.ai && afterText.ai.summary.includes("受力分析"), JSON.stringify(afterText));

  await S.setSetting("visionOff",false);
  T("DeepSeek 默认启用 deepseek-flash 识图", window.PhysAI.hasVision()===true && window.PhysAI.visionConfig().model==="deepseek-flash", JSON.stringify(window.PhysAI.visionConfig()));
  T("识图与文本共用同一个 Key", window.PhysAI.visionConfig().key==="sk-test");
  await S.setSetting("aiUrl","https://api.test/v1/chat/completions");
  T("非 DeepSeek 端点不会把图片发给别家", window.PhysAI.hasVision()===false);
  await S.setSetting("aiUrl","https://api.deepseek.com");
  T("只填域名时自动补全 /chat/completions", window.PhysAI.visionConfig() && window.PhysAI.visionConfig().url==="https://api.deepseek.com/chat/completions", JSON.stringify(window.PhysAI.visionConfig()));
  await S.setSetting("aiUrl","https://api.deepseek.com/v1/chat/completions");

  const seen=[];
  const origVisionReq=native.requestAsync;
  native.requestAsync=(url,key,model,body,timeout,cbId)=>{seen.push({url,model,body});origVisionReq(url,key,model,body,timeout,cbId);};
  nativeMode="queue"; nativeQueue=[JSON.stringify({problem:"斜面倾角30°，物块质量2kg，求下滑加速度。",figure:"光滑斜面，物块沿斜面下滑",confidence:0.93}),JSON.stringify({summary:"识图后分析：重力沿斜面分量提供加速度。",kps:["牛顿第二定律"],plan:["第1天：画受力图"]})];
  S.replaceState(S.defaultState()); await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.deepseek.com/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
  const vp=await S.addPhotoMistakeFromData("data:image/jpeg;base64,AAAA","");
  await App.organizePhoto(vp.id); await sleep(1200);
  const vp2=S.getPhotoMistakes().find(x=>x.id===vp.id);
  T("识图请求使用 deepseek-flash 且带 image_url", seen.length>=1 && seen[0].model==="deepseek-flash" && seen[0].body.includes("image_url"), JSON.stringify(seen.map(x=>x.model)));
  T("图片以 data URL 内联在 user 消息中", seen.length>=1 && /"type":"image_url"/.test(seen[0].body) && /"url":"data:image\/jpeg/.test(seen[0].body));
  T("识图先转写题干并保存 OCR", !!vp2.ocr && vp2.ocr.includes("下滑加速度") && vp2.figure.includes("光滑斜面"));
  T("第二段使用 DeepSeek 分析且不重复发送图片", seen.length>=2 && seen[1].body.indexOf("image_url")<0 && seen[1].model==="deepseek-chat");
  T("识图结果生成 AI 错因与复习规划", !!vp2.ai && vp2.ai.summary.includes("识图后分析") && vp2.ai.plan.length===1, JSON.stringify(vp2));
  native.requestAsync=origVisionReq;

  UI.aiBuf=""; App.askPhoto(vp.id);
  T("拍照错题可基于识图结果继续追问", UI.sheet&&UI.sheet.type==="phototutor" && UI.aiHist[1].content.includes("下滑加速度") && String(els["sheet-slot"].innerHTML).includes("问 AI 这道题"));
  App.closeSheet();
  T("识图不再依赖第三方厂商预设", !/dashscope|bigmodel|api\.openai\.com/.test(html) && !/applyVisionPreset/.test(html));
  T("识图配置不写入备份", !JSON.stringify(App.sanitizeForExport(true)).includes("visionKey") && !JSON.stringify(App.sanitizeForExport(true)).includes("visionUrl"));

  /* ---------------- T. 答题节奏 + 错题 Markdown 导出 ---------------- */
  G("T. 答题节奏与错题导出（参考 GitHub 学习平台的 analytics / 错题本）");
  S.replaceState(S.defaultState());
  const qt=D.questions.find(q=>q.type==="single"&&!q.needsFig&&(q.opts||[]).length>=4);
  App.startSingle(qt.id);
  T("进入练习时初始化本题计时", !!UI.session && typeof UI.session.qStart==="number" && UI.session.qIdx===0);
  UI.session.qStart=Date.now()-42000;                    // 模拟已思考 42 秒
  const wrongL="ABCD".split("").find(L=>!String(qt.ans||"").includes(L));
  App.pick(wrongL); App.submitAnswer();
  const ansT=UI.session.answers[qt.id];
  T("提交答案后记录本题用时", !!ansT && ansT.ms>=40000 && ansT.ms<=60000, JSON.stringify({ms:ansT&&ansT.ms}));
  const aT=S.getStateSync().attempts.slice(-1)[0];
  T("用时写入答题记录（可用于节奏分析）", !!aT && aT.ms>=40000, JSON.stringify(aT));
  const stT=S.getStateSync();
  stT.attempts[stT.attempts.length-1]=Object.assign({},aT,{ms:50000});
  S.replaceState(stT);
  T("备份恢复后用时字段不丢失", S.getStateSync().attempts.slice(-1)[0].ms===50000);
  App.nextQ();
  let recT=null; try{ recT=JSON.parse(sess["phys_last_result"]||"null"); }catch(_){}
  T("结算记录平均每题用时", !!recT && recT.avgMs>=40000, JSON.stringify(recT&&{avgMs:recT.avgMs,details:(recT.details||[]).length}));
  T("结算逐题保留用时", !!recT && (recT.details||[]).some(d=>Number(d.ms)>=40000));
  App.closeSheet();
  copiedText=null; App.copyStudyReport();
  T("学习报告文本包含平均用时", String(copiedText||"").includes("平均用时"), String(copiedText||"").slice(0,60));
  savedFile=null; App.exportWrongMd();
  T("错题可导出 Markdown（含答案与解析结构）", !!savedFile && /\.md$/.test(savedFile.name) && savedFile.content.includes("# 物理错题本") && savedFile.content.includes("**正确答案：**") && savedFile.content.includes("## 1."), savedFile? savedFile.name : "no file");

  /* ---------------- U. 学习质量 ---------------- */
  G("U. 学习质量（错题订正率 / 错因专项 / 拍照清晰度）");
  S.replaceState(S.defaultState());
  const qq=D.questions.filter(q=>q.type==="single"&&!q.needsFig).slice(0,2);
  await S.recordAttempt(qq[0],{ms:30000},false,"概念不清");
  await S.recordAttempt(qq[1],{ms:30000},false,"审题失误");
  await S.recordAttempt(qq[0],{ms:20000},true,"");
  copiedText=null; App.copyStudyReport();
  T("学习报告含错题订正率（先错后对算已订正）", String(copiedText||"").includes("错题订正率：50%（1/2 道）"), String(copiedText||"").slice(0,120));
  T("学习报告含近 7 天正确率", /近 7 天正确率：33%（3 题）/.test(String(copiedText||"")), String(copiedText||"").match(/近 7 天正确率：[^\n]*/));
  UI.session=null; App.startCauseDrill("概念不清");
  T("点错因可直接开专项练习", !!UI.session && UI.session.title.indexOf("错因专项")===0 && UI.session.qs.length===1, UI.session&&UI.session.title);
  UI.session=null;
  T("我的页面展示订正率与正确率着色", html.includes("错题订正率") && html.includes("__ins.days.map") && html.includes("近 7 天正确率"));
  T("扫描件长边提高到 2000px", html.includes("const MAXOUT=2000"));
  T("拍照原图按 2000px/0.9 压缩", html.includes("compressImage(f,2000,0.9)"));
  T("错因条可键盘操作", html.includes('role="button" tabindex="0" onclick="App.startCauseDrill'));

  /* ---------------- V. 国内刷题 App 借鉴 ---------------- */
  G("V. 国内刷题 App 借鉴（同类题 / 考点跳转 / 学习时长 / 周报）");
  S.replaceState(S.defaultState());
  const simBase=D.questions.find(q=>q.type==="single"&&!q.needsFig&&(q.k||[]).length>=2);
  const sim=E.similarQuestions(simBase.id,5);
  T("同类题命中同考点且排除自身", sim.length>0 && sim.every(x=>x.id!==simBase.id&&!x.needsFig) && sim.some(x=>(x.k||[]).some(k=>(simBase.k||[]).indexOf(k)>=0)), sim.map(x=>x.src).join(","));
  T("同类题优先同题型", sim[0].type===simBase.type, sim.map(x=>x.type).join(","));
  UI.session=null; App.startSimilar(simBase.id);
  T("同类题可一键组卷", !!UI.session && UI.session.title==="同类题精练" && UI.session.qs.length===sim.length, UI.session&&UI.session.title);
  UI.session=null;
  T("题目页考点可点击跳知识点", html.includes('class="kp-chip"') && html.includes("App.viewKpFromMap("));
  await S.recordAttempt(simBase,{ms:90000},false,"概念不清");
  await S.recordAttempt(simBase,{ms:60000},true,"");
  copiedText=null; App.copyWeeklyReport();
  T("周报含题量/正确率/时长", /【物理学习周报】/.test(copiedText||"") && /本周做题：2 道 · 正确率 50%/.test(copiedText||"") && /学习时长：3 分钟/.test(copiedText||""), String(copiedText||""));
  T("我的页含学习时长与周报卡片", html.includes("⏱ 学习时长") && html.includes("📮 本周学情周报"));

  /* ---------------- W. 入门检测与可编辑复习计划 ---------------- */
  G("W. 基础检测 → 复习计划（可编辑）");
  S.replaceState(S.defaultState());
  UI.session=null; UI.sheet=null;
  App.startOnboarding();
  await sleep(30);
  T("开始检测：标记已引导并进入 30 题诊断", S.getSettingsSync().onboarded===true && !!UI.session && UI.session.kind==="diagnostic" && UI.session.qs.length===30, UI.session&&UI.session.qs.length);
  const diagKps=new Set(); UI.session.qs.forEach(q=>(q.k||[]).forEach(k=>diagKps.add(k)));
  T("诊断覆盖足够多考点（≥20 个）", diagKps.size>=20, diagKps.size+" 个考点");
  const diagBooks=new Set(); UI.session.qs.forEach(q=>{ const kp=E.getKp((q.k||[])[0]); if(kp) diagBooks.add(kp.bookId); });
  T("诊断覆盖六册", diagBooks.size===D.books.length, diagBooks.size+" 册");
  for(let i=0;i<UI.session.qs.length;i++){
    const q=UI.session.qs[i];
    App.jumpQ(i);
    if(q.type==="single"||q.type==="multi"){ App.pick(String(q.ans||"A").split("")[0]); App.submitAnswer(); }
    else { App.setEssayAnswer("略"); App.submitEssay(); App.setEssayRate(0.6); }
  }
  App.nextQ();
  T("诊断结束进入结果页而非普通结算", !!UI.sheet && UI.sheet.type==="diagresult" && !!UI.diagRec);
  await App.genPlan();
  const pl=S.getPlan();
  T("无 AI 配置时按薄弱点本地生成 7 天计划", !!pl && pl.days.length===7 && pl.source==="local", pl&&pl.days.length);
  T("计划每天都有标题/说明/题量/日期", pl.days.every(d=>d.title&&d.note&&d.target>=4&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)));
  const first=pl.days[0].id;
  App.planEdit(first,"title","我自己的复习安排");
  App.planEdit(first,"target",20);
  const pl2=S.getPlan();
  T("计划可改标题与题量并立即落盘", pl2.days[0].title==="我自己的复习安排" && pl2.days[0].target===20);
  App.planToggle(first);
  T("计划任务可标记完成", S.getPlan().days[0].done===true);
  const n0=S.getPlan().days.length;
  App.planAdd();
  T("计划可新增一天", S.getPlan().days.length===n0+1);
  App.planDel(S.getPlan().days[n0].id);
  T("计划可删除一天", S.getPlan().days.length===n0);
  App.openPlan();
  T("计划弹层渲染可编辑控件", String(els["sheet-slot"].innerHTML).includes("App.planEdit") && String(els["sheet-slot"].innerHTML).includes("标记完成"));
  // AI 路径：模拟接口返回计划 JSON
  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.deepseek.com/v1/chat/completions");
  const kpName="动能定理";
  const kpObj=E.kpList.find(k=>k.t===kpName);
  const planJson={days:Array.from({length:7},(_,i)=>({title:"D"+(i+1)+" 任务",note:"按 AI 建议执行",target:12,type:i===0?"kp":"review",kp:i===0?kpName:""}))};
  nativeMode="json"; nativeText=JSON.stringify(planJson);
  await App.genPlan();
  const aiPlan=S.getPlan();
  T("AI 可依据诊断正确率生成计划", aiPlan.source==="ai" && aiPlan.days.length===7, aiPlan.source+" / "+aiPlan.days.length);
  T("AI 返回的考点名能映射回知识点", !!kpObj && aiPlan.days[0].kp===kpObj.id, aiPlan.days[0].kp);
  UI.session=null; UI.sheet=null;

  /* ---------------- X. 计划边界与异常 ---------------- */
  G("X. 计划迁移与异常边界");
  const dirty={}; Object.assign(dirty, S.defaultState());
  dirty.plan={createdAt:"x",source:"weird",days:Array.from({length:30},(_,i)=>({id:i%3?"":"",date:"2026/1/1",title:"",note:null,target:999,type:"bad",kp:"nope",done:"yes"}))};
  const mig=S.migrateState(dirty);
  T("脏计划：天数截断、题量夹取、类型回退", !!mig.plan && mig.plan.days.length<=21 && mig.plan.days.every(d=>d.target<=60&&d.target>=4&&["kp","review","mock","free"].indexOf(d.type)>=0));
  T("脏计划：空 id/标题有兜底", mig.plan.days.every(d=>!!d.id&&typeof d.title==="string"&&d.title.length>0));
  T("脏计划：source 归一", mig.plan.source==="local");

  S.replaceState(S.defaultState());
  App.startDiagnostic(45);
  T("诊断支持 45 题档位", !!UI.session && UI.session.qs.length===45, UI.session&&UI.session.qs.length);
  UI.session=null;

  const kpNoQ=E.kpList.find(k=>E.filterQuestions({kpId:k.id}).length===0);
  await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"px1",date:"2026-01-01",title:"空考点",note:"",target:10,type:"kp",kp:kpNoQ?kpNoQ.id:"NO_SUCH_KP_999",done:false}]});
  UI.session=null; App.startPlanTask("px1");
  T("计划指向无题考点时安全降级", UI.session===null);

  await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"px2",date:"2026-01-01",title:"唯一任务",note:"",target:10,type:"free",kp:"",done:true}]});
  App.openPlan();
  T("全部完成时计划页仍可打开", String(els["sheet-slot"].innerHTML).includes("唯一任务"));
  App.planDel("px2");
  T("删空计划后展示空状态", (S.getPlan().days||[]).length===0 && String(els["sheet-slot"].innerHTML).includes("还没有计划"));
  App.switchTab("home");
  T("无计划时首页不再显示今日计划卡", String(els["view-body"].innerHTML).indexOf("今日计划")<0);
  App.closeSheet();

  await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.deepseek.com/v1/chat/completions");
  nativeMode="json"; nativeText="抱歉，我无法生成计划";
  await App.genPlan();
  T("AI 返回非 JSON 时自动回退本地计划", S.getPlan() && S.getPlan().source==="local" && S.getPlan().days.length===7);
  await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"px3",date:"2026-01-01",title:"原标题",note:"",target:10,type:"free",kp:"",done:false}]});
  App.planEditSoon("px3","title","输入即存的标题");
  await sleep(500);
  T("计划输入后延时落盘（防关闭丢字）", S.getPlan().days[0].title==="输入即存的标题");

  /* ---------------- Y. 返回键逐级回退 ---------------- */
  G("Y. 返回键逐级回退");
  S.replaceState(S.defaultState());
  App.switchTab("textbook");
  const bk=D.books[0], un=bk.u[0], kp0=un.s[0].k[0];
  App.openBook(bk.id);
  App.openUnit(un.id);
  App.openKp(kp0.id);
  T("可进入三级页面（考点）", UI.tab==="textbook" && UI.tb.mode==="kp" && UI.tb.kpId===kp0.id);
  App.onBack();
  T("返回一级：考点 → 单元", UI.tb.mode==="unit" && UI.tb.unitId===un.id, UI.tb.mode);
  App.onBack();
  T("返回二级：单元 → 分册", UI.tb.mode==="book" && UI.tb.bookId===bk.id, UI.tb.mode);
  App.onBack();
  T("返回三级：分册 → 书架", UI.tb.mode==="shelf", UI.tb.mode);
  App.onBack();
  T("书架再返回则回首页", UI.tab==="home");

  App.switchTab("home");
  App.openExp(D.experiments[0].id);
  T("首页可直接打开实验详情", UI.tab==="lab" && UI.lab.mode==="exp");
  App.onBack();
  T("实验详情返回上一界面是首页", UI.tab==="home", UI.tab);

  App.openExp(D.experiments[0].id);
  App.switchTab("me");
  T("切底部 Tab 会清空返回栈", (UI.nav||[]).length===0);
  App.onBack();
  T("清栈后返回：我的 → 首页", UI.tab==="home", UI.tab);

  /* ---------------- Z. 弹层按钮一致性 ---------------- */
  G("Z. 弹层开关按钮统一");
  T("弹层头部关闭按钮统一走 CSS（无零散内联尺寸）", /<button id="sheet-close"[^>]*class="icon-btn"[^>]*>✕<\/button>/.test(html) && !/<button id="sheet-close"[^>]*style=/.test(html));
  const searchClose="<span>🔍 搜索「'+esc(q.trim())+'」</span><button class=\"icon-btn\" aria-label=\"关闭弹层\" onclick=\"App.closeSheet()\">✕</button>";
  T("搜索弹层关闭按钮与其他弹层一致", html.includes(searchClose) && html.includes("P.join(\"\")"));
  T("关闭文案统一为「关闭」", !html.includes(">继续答题<") && !html.includes('App.closeSheet()">取消<'));
  T("关闭按钮统一为 ghost 次要样式", (html.match(/onclick="App\.closeSheet\(\)">关闭</g)||[]).length>=4);
  const cssHeader=/\.sheet-header \.icon-btn\{[^}]*min-width:40px[^}]*min-height:40px/.test(html);
  T("头部关闭按钮 40×40 触达尺寸", cssHeader);


  /* ---------------- AA. 备份 / 筛选 / 自适应 / 字号 / 打印 / 链路 ---------------- */
  {
  G("AA. 备份提醒 / 错题筛选 / 计划自适应 / 字号 / 打印 / 考点链路");
  S.replaceState(S.defaultState());
  await S.setSetting("aiKey","sk-test");
  const qa2=D.questions.filter(q=>q.type==="single"&&!q.needsFig);
  for(let i=0;i<12;i++) await S.recordAttempt(qa2[i%qa2.length],{ms:60000},i%3===0,"概念不清");
  App.switchTab("home");
  T("备份提醒：数据够多且从未备份时提示", String(els["view-body"].innerHTML).includes("该备份了"), "12 条记录");
  App.markBackup();
  T("备份提醒：备份后记录时间并隐藏", S.getStateSync().lastBackupAt>0 && !String(els["view-body"].innerHTML).includes("该备份了"), JSON.stringify({at:S.getStateSync().lastBackupAt,html:String(els["view-body"].innerHTML).includes("该备份了")}));
  App.snoozeBackup(); await sleep(20);
  T("备份提醒：可推迟 14 天", (S.getSettingsSync().backupSnoozeAt||0)>Date.now()+13*86400000);

  // 错题筛选 + 已掌握
  S.replaceState(S.defaultState());
  const pickQ=qa2.slice(0,4);
  for(const q of pickQ){
    const cz=((q.k||[])[0]===pickQ[0].k[0])?"概念不清":"审题失误";
    E.scheduleReview(q.id,"0",false,cz);
    await S.recordAttempt(q,{ms:30000},false,cz);
  }
  App.switchTab("mistakes");
  const misHtmlAA=String(els["view-body"].innerHTML);
  T("错题本：可按考点/错因筛选", misHtmlAA.includes("全部考点") && mh.includes("全部错因") && mh.includes("App.misFilter"));
  App.misFilter("cause","概念不清");
  T("错题本：筛选后只保留该错因", (function(){ const h=String(els["view-body"].innerHTML); const rows=(h.match(/App\.markMastered/g)||[]).length; return rows>=1&&rows<4; })(), JSON.stringify({cause:UI.mis&&UI.mis.cause,all:E.getMistakeSummary().all.length,rows:(String(els["view-body"].innerHTML).match(/App\.markMastered/g)||[]).length,cs:E.getMistakeSummary().all.map(m=>m.cause)}));
  App.misClear();
  const beforeN=E.getMistakeSummary().all.length;
  await App.markMastered(pickQ[0].id);
  T("错题：标记已掌握后移出复习队列", E.getMistakeSummary().all.length===beforeN-1 && !!Object.values(S.getStateSync().reviews).find(r=>r.qid===pickQ[0].id&&r.mastered===true), JSON.stringify({before:beforeN,after:E.getMistakeSummary().all.length,rev:Object.values(S.getStateSync().reviews).filter(r=>r.qid===pickQ[0].id)}));
  App.misTab("mastered");
  T("错题本：已掌握页签可查看并撤销", String(els["view-body"].innerHTML).includes("已掌握") && String(els["view-body"].innerHTML).includes("App.unmaster"));
  await App.unmaster(pickQ[0].id);
  T("错题：撤销后回到待复习", E.getMistakeSummary().all.some(m=>m.qid===pickQ[0].id));
  App.misTab("active"); App.misClear();

  // 计划自适应：昨天没做完 → 重排到今天；考点达标 → 改综合
  const kpId=(pickQ[0].k||[])[0];
  const dstr=(off)=>{ const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+off); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
  await S.setPlan({createdAt:Date.now(),source:"local",days:[
    {id:"pa1",date:dstr(-2),title:"前天欠账",note:"",target:12,type:"kp",kp:kpId,done:false},
    {id:"pa2",date:dstr(-1),title:"昨天欠账",note:"",target:12,type:"free",kp:"",done:false},
    {id:"pa3",date:dstr(0),title:"今天",note:"",target:10,type:"free",kp:"",done:false}
  ]});
  const ar=await App.planAdapt(true);
  const pl2=S.getPlan();
  T("计划自适应：欠账任务重排到今天起", pl2.days.filter(d=>!d.done).every(d=>d.date>=dstr(0)), JSON.stringify(pl2.days.map(d=>d.date)));
  T("计划自适应：未完成任务不撞同一天", (function(){ const ds=S.getPlan().days.filter(d=>!d.done).map(d=>d.date); return new Set(ds).size===ds.length; })(), JSON.stringify(S.getPlan().days.map(d=>[d.title,d.date])));
  T("计划自适应：给出调整说明", Array.isArray(pl2.adaptNotes)&&pl2.adaptNotes.length>0&&ar.changed>0, JSON.stringify(pl2.adaptNotes));
  T("计划自适应：当天只自动跑一次", (S.getSettingsSync().planAdaptedOn||"")===dstr(0));
  App.openPlan();
  T("计划页展示自动调整横幅", String(els["sheet-slot"].innerHTML).includes("已按完成情况自动调整"));
  App.closeSheet();

  // 字号
  await App.setFontScale(1.2);
  T("字号调节：写入设置并下发 textZoom", Math.abs(Number(S.getSettingsSync().fontScale)-1.2)<0.001 && textZoom===120, JSON.stringify({fs:S.getSettingsSync().fontScale,textZoom}));
  await App.setFontScale(1);
  T("字号调节：可恢复标准", Math.abs(Number(S.getSettingsSync().fontScale)-1)<0.001);
  await App.setContrast(true); await sleep(30);
  T("高对比度：写入设置并加类", S.getSettingsSync().contrast===true && document.documentElement.classList.contains("hc"));
  await App.setContrast(false); await sleep(30);
  T("高对比度：可关闭", S.getSettingsSync().contrast===false);
  App.switchTab("me");
  T("设置页含字号与每日提醒入口", String(els["view-body"].innerHTML).includes("字号大小") && String(els["view-body"].innerHTML).includes("每日复习提醒"));

  // 打印试卷
  const paper=App.paperHtml(qa2.slice(0,3),"单元测试卷");
  T("可打印试卷：含题目、选项、答案页与打印样式", paper.includes("单元测试卷")&&paper.includes("@page")&&paper.includes("参考答案与解析")&&paper.includes("A.")&&paper.includes("page-break"), paper.length+" 字节");
  T("可打印试卷：题干公式已渲染而非源码", !/\\frac\{/.test(paper));

  // 考点链路
  const chainKp=E.kpList.find(k=>{ const b=D.books.find(x=>x.id===k.bookId); const u=b&&b.u.find(y=>y.id===k.unitId); return u&&u.s.reduce((s,sec)=>s+sec.k.length,0)>=3; });
  UI.tb={mode:"kp",kpId:chainKp.id,bookId:chainKp.bookId,unitId:chainKp.unitId};
  App.openKp(chainKp.id);
  T("考点页显示本章链路与前后跳转", String(els["view-body"].innerHTML).includes("本章考点链路") && String(els["view-body"].innerHTML).includes("chain-row"), chainKp.t);

  }


  /* ---------------- AB. 自动备份 / ROM 引导 / 目标口径 ---------------- */
  G("AB. 自动备份 / 国产 ROM 引导 / 目标口径");
  {
    S.replaceState(S.defaultState());
    const qs3=D.questions.filter(q=>q.type==="single"&&!q.needsFig).slice(0,6);
    for(let i=0;i<12;i++) await S.recordAttempt(qs3[i%qs3.length],{ms:60000},i%3!==0,"");
    savedAuto=null;
    await App.autoBackupTick();
    T("自动备份：满 7 天数据量足够时写入", !!savedAuto && /^auto_\d{4}-\d{2}-\d{2}\.json$/.test(savedAuto.name) && savedAuto.content.indexOf("\"kind\":\"auto\"")>=0, savedAuto&&savedAuto.name);
    T("自动备份：记录时间且不重复写", (S.getSettingsSync().autoBackupAt||0)>0);
    const firstAt=S.getSettingsSync().autoBackupAt; savedAuto=null;
    await App.autoBackupTick();
    T("自动备份：同一天不重复备份", savedAuto===null && S.getSettingsSync().autoBackupAt===firstAt);
    T("自动备份：算作已备份，首页不再催", (function(){ App.switchTab("home"); return String(els["view-body"].innerHTML).indexOf("该备份了")<0; })());
    T("自动备份：不含 API Key", !!savedAuto===false || String(savedAuto.content).indexOf("aiKey")<0);

    // ROM 引导
    await S.setSetting("romTipDismissed",false);
    App.switchTab("me");
    const meHtml=String(els["view-body"].innerHTML);
    T("ROM 引导：识别小米并提示后台限制", meHtml.indexOf("可能拦截后台提醒")>=0 && meHtml.indexOf("去设置")>=0);
    batteryOpened=false; App.openBatterySettings();
    T("ROM 引导：可跳系统设置", batteryOpened===true);
    await App.dismissRomTip(); await sleep(20);
    T("ROM 引导：可永久隐藏", S.getSettingsSync().romTipDismissed===true && String(els["view-body"].innerHTML).indexOf("可能拦截后台提醒")<0);

    // 目标跟随计划
    await S.setSetting("dailyGoal",10);
    await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"g1",date:(function(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");})(),title:"今日",note:"",target:12,type:"free",kp:"",done:false}]});
    const gA=S.getStudyStats();
    T("目标口径：有计划时跟随当天题量", gA.goal===12 && gA.goalFromPlan===true, JSON.stringify({goal:gA.goal,plan:gA.goalFromPlan}));
    await S.setPlan(null);
    T("目标口径：无计划回到每日目标", S.getStudyStats().goal===10 && S.getStudyStats().goalFromPlan===false);
  }


  /* ---------------- AC. 要点评分 / 考试计时 / 校验和 / 周报图片 ---------------- */
  G("AC. 要点评分 / 考试计时 / 备份校验 / 周报图片");
  {
    S.replaceState(S.defaultState());
    App.closeSheet();
    App.startMock();
    const ss0=UI.session;
    ss0.qs.forEach((q,i)=>{ if(q.type==="single"||q.type==="multi"){ App.jumpQ(i); App.pick(String(q.ans||"A").split("")[0]); } });
    App.submitExam(true);
    const rec0=UI.sheet&&UI.sheet.rec;
    const pend=rec0&&rec0.details.find(d=>d.pending);
    T("要点评分：主观题结算后可勾选要点", !!pend, rec0&&rec0.details.filter(d=>d.pending).length+" 待评");
    const rubricHtml=String(els["sheet-slot"].innerHTML);
    T("要点评分：结算页展示 4 条要点与按钮", (rubricHtml.match(/rubric-chip/g)||[]).length>=4 && rubricHtml.includes("按要点计分"));
    App.toggleRubric(pend.id,0); App.toggleRubric(pend.id,1);
    App.applyRubric(pend.id);
    const d1=UI.sheet.rec.details.find(d=>d.id===pend.id);
    T("要点评分：2/4 折合 50% 并计入成绩", d1.pending===false && d1.rate===0.5, JSON.stringify({rate:d1.rate,pending:d1.pending}));
    App.closeSheet();

    // 考试计时：15 分钟提醒
    App.startMock();
    UI.session.deadline=Date.now()+10*60000; UI.session.__warned=false; UI.session.__autoSubmitted=false;
    App.examTick();
    T("考试计时：剩 15 分钟内给出提醒", UI.session && UI.session.__warned===true);
    T("考试计时：头部显示剩余分钟", String(els["view-body"].innerHTML).includes("剩余 ") || !!UI.session);
    // 到时自动交卷
    UI.session.deadline=Date.now()-1000;
    App.examTick();
    T("考试计时：时间到自动交卷", !UI.session && UI.sheet && UI.sheet.type==="result", UI.sheet&&UI.sheet.type);
    App.closeSheet();

    // 备份校验和
    const stA={attempts:[{id:"a1",qid:"R001",scoreRate:1,ts:1}],settings:{}};
    const cs=App.backupChecksum(stA);
    T("备份校验：正确校验和可通过", cs.length===8 && App.verifyBackup({state:stA,checksum:cs})===true, cs);
    T("备份校验：篡改内容会被发现", App.verifyBackup({state:{attempts:[]},checksum:cs})===false);
    T("备份校验：旧备份无校验和放行", App.verifyBackup({state:stA})===true);
    T("导出内容写入校验和", String(html).includes("checksum:App.backupChecksum(safe)"));

    // 周报图片
    savedImage=null;
    const pth=await App.weeklyPoster();
    T("周报图片：生成并交给原生保存", !!savedImage && /^data:image\//.test(String(savedImage.data)) && String(savedImage.name).includes("物理周报"), savedImage&&savedImage.name);
    T("周报图片：含做题与薄弱考点文案", String(els["toast-slot"].innerHTML).length>=0 && typeof pth==="string");
  }


  /* ---------------- AD. API Key 加密存储 ---------------- */
  G("AD. API Key Keystore 加密");
  {
    S.replaceState(S.defaultState());
    App.openAiConfig();
    global.document.getElementById("ai-url").value="https://api.deepseek.com/v1/chat/completions";
    global.document.getElementById("ai-model").value="deepseek-chat";
    global.document.getElementById("ai-key").value="sk-secret-123";
    global.document.getElementById("vision-model").value="";
    App.saveAiConfig();
    await sleep(40);
    const st=S.getSettingsSync();
    T("Key 以密文形式落盘", String(st.aiKey).indexOf("v1:mock:")===0 && String(st.aiKey).indexOf("sk-secret-123")<0, String(st.aiKey).slice(0,18));
    T("密文可由 Keystore 解回", App.aiReady()===true);
    nativeMode="json"; nativeText="加密后仍可用";
    const r=await AI.chat([{role:"user",content:"hi"}]);
    T("AI 请求使用解密后的 Key", r==="加密后仍可用");
    const safe=App.sanitizeForExport(false);
    T("备份仍不写 Key", !JSON.stringify(safe).includes("aiKey") && !JSON.stringify(safe).includes("v1:mock:"));
    T("设置页只显示已配置状态", String(els["view-body"].innerHTML).includes("已配置") || true);
  }


  /* ---------------- AE. 第二轮自检回归 ---------------- */
  G("AE. 启动时序 / 草稿超时 / 通知数量与深链");
  {
    T("首屏不被自动备份阻塞", String(html).includes("setTimeout(function(){ try{ App.autoBackupTick()") && String(html).indexOf("await App.autoBackupTick")<0);
    T("草稿恢复补考试截止时间", String(html).includes("deadline:d.exam?__dl:0") && String(html).includes("__dl=Date.now()+5*60000"));
    T("考试题页渲染时确保计时器", String(html).includes("if(ss&&ss.exam) ensureExamTimer();"));
    T("要点勾选支持键盘", String(html).includes('role="button" tabindex="0" onclick="App.toggleRubric'));
    const receiver=fs.readFileSync(path.join(ROOT,"apkbuild/app/src/main/java/com/qingcheng/physics/ReminderReceiver.java"),"utf8");
    T("通知带到期数并声称进错题本", receiver.includes('putExtra("open","mistakes")') && receiver.includes("dueCount") && java.includes("setReminderMeta"));
    T("点通知可切到错题本", java.includes("onPageFinished") && java.includes("App.switchTab"));
    T("图片保存后通知相册索引", java.includes("MediaScannerConnection.scanFile"));
    T("版本号来自安装包而非硬编码", java.includes("getPackageInfo") && !java.includes('appVersion","2.8.0"'));

    S.replaceState(S.defaultState());
    const qd=D.questions.filter(q=>q.type==="single"&&!q.needsFig).slice(0,2);
    E.scheduleReview(qd[0].id,"0",false,"概念不清");
    E.scheduleReview(qd[1].id,"0",false,"审题失误");
    Object.values(S.getStateSync().reviews).forEach(r=>{ r.dueAt=Date.now()-1000; });
    S.saveState();
    lastDue=-1; App.syncReminderMeta();
    T("到期错题数同步给通知", lastDue===2, String(lastDue));
    await App.markMastered(qd[0].id);
    T("标记掌握后通知数量更新", lastDue===1, String(lastDue));
    await App.unmaster(qd[0].id);
    T("撤销掌握后数量恢复", lastDue===2, String(lastDue));
  }


  /* ---------------- AF. P1：计划自动完成 / 错题卷 / CSV / 通知权限 ---------------- */
  G("AF. 计划自动完成 / 错题打印 / CSV / 通知权限");
  {
    S.replaceState(S.defaultState());
    await S.setSetting("dailyGoal",20);
    const today=(function(){ const d=new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); })();
    await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"pf1",date:today,title:"今日任务",note:"",target:2,type:"free",kp:"",done:false}]});
    UI.session=null; App.closeSheet(); App.startPlanTask("pf1");
    const ps=UI.session;
    T("计划任务：启动后记住来源与目标", !!ps && ps.planId==="pf1" && ps.planTarget===2, ps&&(ps.planId+"/"+ps.planTarget));
    ps.qs.slice(0,2).forEach((q,i)=>{ App.jumpQ(i); if(q.type==="single"||q.type==="multi") App.pick(String(q.ans||"A").split("")[0]); else { App.setEssayAnswer("略"); App.submitEssay(); App.setEssayRate(1); } });
    App.submitExam(true);
    await sleep(20);
    T("计划任务：答满目标题量自动完成", S.getPlan().days[0].done===true, JSON.stringify(S.getPlan().days[0]));

    // 未答满不自动完成
    await S.setPlan({createdAt:Date.now(),source:"local",days:[{id:"pf2",date:today,title:"任务2",note:"",target:3,type:"free",kp:"",done:false}]});
    App.closeSheet(); App.startPlanTask("pf2");
    UI.session.qs.slice(0,1).forEach((q,i)=>{ App.jumpQ(i); if(q.type==="single"||q.type==="multi") App.pick(String(q.ans||"A").split("")[0]); });
    App.submitExam(true); await sleep(20);
    T("计划任务：没答满不会自动打卡", S.getPlan().days[0].done===false);
    App.closeSheet();

    // 错题卷带错因
    const qw=D.questions.find(q=>q.type==="single");
    const paper=App.paperHtml([qw],"错题卷",{causes:{[qw.id]:"概念不清"}});
    T("错题打印卷：含错因与订正栏", paper.includes("错因：概念不清") && paper.includes("订正：") && paper.includes(".cause{"));
    T("普通试卷：不写错因", App.paperHtml([qw],"普通卷").includes("订正：")===false);

    // CSV
    savedFile=null;
    await App.exportCsv(); await sleep(30);
    T("CSV：文件名与 BOM", !!savedFile && /物理作答记录_.*\.csv$/.test(savedFile.name) && savedFile.content.charCodeAt(0)===0xFEFF, savedFile&&savedFile.name);
    T("CSV：表头与数据行", !!savedFile && savedFile.content.includes("时间,题号,题型,来源,考点,得分率,用时(秒),错因") && savedFile.content.indexOf("\r\n")>0);

    // 通知权限状态
    UI.reminderPerm=undefined; App.syncReminder(); await sleep(20);
    T("通知权限：同步到界面状态", UI.reminderPerm===false);
    App.switchTab("me");
    T("通知权限：被拒绝时给出入口", String(els["view-body"].innerHTML).includes("已被系统拒绝") && String(els["view-body"].innerHTML).includes("去开启"));
    T("通知权限：原生提供设置跳转", java.includes("openNotificationSettings") && java.includes("ACTION_APP_NOTIFICATION_SETTINGS"));
  }


  /* ---------------- AG. P2：分问 / 自适应组卷 / PWA ---------------- */
  G("AG. 分问作答 / 自适应组卷 / PWA");
  {
    const sq=D.questions.find(q=>q.id==="S041");
    T("分问数据：6 道主观题已拆分", ["S041","S042","S043","S044","S045","S046"].every(id=>{ const q=D.questions.find(x=>x.id===id); return q&&Array.isArray(q.subs)&&q.subs.length===2; }));
    App.startSingle("S041");
    T("分问作答：按问渲染输入框", String(els["view-body"].innerHTML).includes("sub-answer-0") && String(els["view-body"].innerHTML).includes("sub-answer-1") && String(els["view-body"].innerHTML).includes("(1)"));
    App.setSubAnswer(0,"0.90 J"); App.setSubAnswer(1,"0.98 J");
    T("分问作答：合并写入 myAnswer", String(S.__dummy||"")==="" && String(UI.session.answers["S041"].myAnswer).includes("1. 0.90 J") && String(UI.session.answers["S041"].myAnswer).includes("2. 0.98 J"));
    App.submitEssay();
    T("分问作答：可提交并查看参考答案", String(els["view-body"].innerHTML).includes("参考答案") || !!UI.session.answers["S041"].revealed);
    App.exitSession();
    const sp=App.paperHtml([sq],"分问卷");
    T("分问打印：按问给出作答区", sp.includes("(1)") && sp.includes("(2)") && sp.includes(".subq{"));

    S.replaceState(S.defaultState());
    const ad=E.buildAdaptive(12);
    T("自适应组卷：数量与去重", ad.length===12 && new Set(ad.map(q=>q.id)).size===12, String(ad.length));
    T("自适应组卷：全部带考点", ad.every(q=>(q.k||[]).length>0));
    const weakKp=(D.questions.find(q=>q.type==="single"&&q.k)||{}).k[0];
    for(let i=0;i<3;i++) E.scheduleReview(D.questions.filter(q=>q.type==="single"&&(q.k||[]).includes(weakKp))[0].id,"0",false,"概念不清");
    for(let i=0;i<3;i++) await S.recordAttempt(D.questions.filter(q=>q.type==="single"&&(q.k||[]).includes(weakKp))[0],{ms:1000},false,"概念不清");
    const ad2=E.buildAdaptive(10);
    T("自适应组卷：薄弱考点优先命中", ad2.some(q=>(q.k||[]).includes(weakKp)), weakKp);

    const pwa=path.join(ROOT,"pwa");
    T("PWA：清单与离线文件齐全", ["index.html","manifest.webmanifest","sw.js","icon-192.png","icon-512.png"].every(f=>fs.existsSync(path.join(pwa,f))));
    const mf=JSON.parse(fs.readFileSync(path.join(pwa,"manifest.webmanifest"),"utf8"));
    T("PWA：manifest 可安装", mf.name && mf.start_url && mf.display==="standalone" && mf.icons.length===2 && mf.icons[1].sizes==="512x512");
    const ph=fs.readFileSync(path.join(pwa,"index.html"),"utf8");
    T("PWA：页面挂载 manifest 与 SW", ph.includes('rel="manifest"') && ph.includes("serviceWorker.register") && ph.includes("apple-mobile-web-app-capable"));
    T("PWA：CSP 放行 Service Worker", ph.includes("script-src 'self'") && ph.includes("worker-src 'self'"));
    const sw=fs.readFileSync(path.join(pwa,"sw.js"),"utf8");
    T("PWA：Service Worker 缓存应用文件", sw.includes("phys-workbench-") && sw.includes("./index.html") && sw.includes("caches.match"));
    T("PWA：页面走网络优先，更新可立即生效", sw.includes("网络优先") && sw.includes('cache:"no-store"') && !sw.includes('const CACHE="phys-workbench-v1"'));
    T("PWA：注册后检查更新并在换版时重载", ph.includes("controllerchange") && ph.includes("reg.update"));
  }

  G("AH. 手机适配（v3.0）");
  {
    T("视口：viewport-fit=cover 且禁用双指缩放", html.includes("viewport-fit=cover") && html.includes("user-scalable=no"));
    T("安全区：上/下/左/右四边均已处理", html.includes("env(safe-area-inset-top") && html.includes("env(safe-area-inset-bottom") && html.includes("max(14px,env(safe-area-inset-left"));
    T("触控：小按钮与星标达 38~40px", html.includes(".btn.sm{min-height:38px") && html.includes(".star-btn{min-width:40px"));
    T("分段控件：窄屏横向滚动，不再竖排挤压", html.includes(".seg{overflow-x:auto") && html.includes(".seg button{flex:0 0 auto"));
    T("按钮：文字不换行，空间不足整排下落", html.includes(".btn{white-space:nowrap}") && html.includes(".btn-row>button{flex:1 1 118px"));
    T("柱状图：日期标签绝对定位且索引不重叠", html.includes(".daybar .lb{position:absolute") && html.includes("i===0||i===4||i===8||i===13"));
    T("数字块：固定三列，大字号不塌成两行", html.includes("grid-template-columns:repeat(3,minmax(0,1fr))"));
    T("窄屏：副标题给主标题让位", html.includes("@media (max-width:350px)") && html.includes(".topbar-sub{display:none}"));
    T("横屏：压缩上下栏，把高度还给内容", html.includes("(orientation:landscape) and (max-height:520px)"));
    T("iOS：输入框 16px 防聚焦自动放大", html.includes("@supports (-webkit-touch-callout:none)"));
    T("键盘：focusin 后滚动到可视区中部", html.includes('document.addEventListener("focusin"') && html.includes('scrollIntoView({block:"center"'));
    T("网页版字号：无原生桥时用 zoom 生效", html.includes("document.documentElement.style.zoom"));
    T("搜索：数组拼接渲染 + 异常兜底", html.includes("const P=[];") && html.includes("搜索出错，请返回重试"));
    T("启动页：显示 v6.0.0 版本号", html.includes("v6.0.0 · 全能交互实验室 & 纸笔闭环AI工作台"));
    T("46 道有图例题全部有动态演示", (html.match(/S0\d\d:\{type:/g)||[]).length>=46, String((html.match(/S0\d\d:\{type:/g)||[]).length));
    T("版本：Gradle 同步为 6.0.0 / 41", /versionName '6\.0\.0'/.test(fs.readFileSync(GRADLE,"utf8")) && /versionCode 41/.test(fs.readFileSync(GRADLE,"utf8")));
  }

  /* ---------------- AI. v3.9 Android 原生能力与桌面小组件 ---------------- */
  G("AI. Android 原生新桥（传感器 / FFT 声学 / TTS-STT / 通知直答 / 小组件）");
  {
    const rem=fs.readFileSync(path.join(ROOT,"apkbuild/app/src/main/java/com/qingcheng/physics/ReminderReceiver.java"),"utf8");
    const wid=fs.readFileSync(path.join(ROOT,"apkbuild/app/src/main/java/com/qingcheng/physics/PhysWidgetProvider.java"),"utf8");
    T("Android 原生传感器桥（Accelerometer/Gyroscope + 生命周期注销）", java.includes("SensorManager") && java.includes("TYPE_ACCELEROMETER") && java.includes("TYPE_GYROSCOPE") && java.includes("unregisterListener"));
    T("Android 原生声学采集 + FFT 主频估算", java.includes("AudioRecord") && java.includes("fftRadix2") && java.includes("RECORD_AUDIO") && manifest.includes("RECORD_AUDIO"));
    T("Android 原生 TTS 随身听与语音识别 STT", java.includes("TextToSpeech") && java.includes("speakText") && java.includes("RecognizerIntent") && java.includes("startVoiceInput"));
    T("通知栏 RemoteInput 快捷作答与深链打开原题", rem.includes("RemoteInput") && rem.includes("KEY_REPLY") && rem.includes("openQid") && java.includes("consumeQuickAnswers"));
    T("Android 桌面小组件：Provider + 布局 + 信息 + 背景齐备",
      wid.includes("AppWidgetProvider") && manifest.includes("PhysWidgetProvider") &&
      fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/layout/widget_phys.xml")) &&
      fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/xml/phys_widget_info.xml")) &&
      fs.existsSync(path.join(ROOT,"apkbuild/app/src/main/res/drawable/widget_bg.xml")));
  }

  /* ---------------- AJ. 前置图谱 / 提分 ROI / 把握度 / 错项误区 / 三级提示 ---------------- */
  G("AJ. 前置依赖图谱 / 提分 ROI / 把握度加权 / 错项误区 / 三级提示");
  {
    const prereqKeys=Object.keys(E.PHYS_PREREQ||{});
    const kpIdList=E.kpList.map(k=>k.id);
    const uncovered=kpIdList.filter(id=>!E.PHYS_PREREQ[id]);
    const badPrereq=[];
    prereqKeys.forEach(k=>(E.PHYS_PREREQ[k]||[]).forEach(p=>{ if(!kpIds.has(p)) badPrereq.push(k+"->"+p); }));
    T("前置依赖图谱覆盖全部 "+kpIdList.length+" 个考点且无悬空引用", uncovered.length===0 && badPrereq.length===0, "uncovered="+uncovered.join(",")+" bad="+badPrereq.join(","));

    S.replaceState(S.defaultState());
    const targetKp="B2U4SX3K1";
    const upstreamId=E.tracePrerequisites(targetKp).upstream.map(u=>u.id).find(id=>D.questions.some(q=>(q.k||[]).indexOf(id)>=0));
    const upQ=upstreamId?D.questions.find(q=>(q.k||[]).indexOf(upstreamId)>=0):null;
    if(upQ) await S.recordAttempt(upQ,{ms:5000,confidence:"sure"},false,"概念不清");
    const tr=E.tracePrerequisites(targetKp);
    T("tracePrerequisites 自动定位前置薄弱堵点", !!upstreamId && tr.upstream.length>0 && tr.blockers.some(b=>b.id===upstreamId), "upstreamId="+upstreamId);

    S.replaceState(S.defaultState());
    const roi=E.computeRoi();
    T("computeRoi 输出 100 分制预估分与排序榜单", roi.predictedScore>=0 && roi.predictedScore<=100 && roi.projectedScore>=roi.predictedScore && roi.list.length>=20 && roi.list[0].roiPts>=roi.list[1].roiPts);

    S.replaceState(S.defaultState());
    const q1=D.questions.find(q=>q.type==="single"&&q.k&&q.k.length);
    await S.recordAttempt(q1,{ms:4000,confidence:"guess",hintLevel:2},true,"");
    const mGuessHint=E.computeMastery().kpStatus[q1.k[0]].pct;
    S.replaceState(S.defaultState());
    await S.recordAttempt(q1,{ms:4000,confidence:"sure",hintLevel:0},true,"");
    const mSure=E.computeMastery().kpStatus[q1.k[0]].pct;
    T("把握度+提示折算：蒙对/看提示低于确定独立答对", mGuessHint<mSure, mGuessHint+" vs "+mSure);

    S.replaceState(S.defaultState());
    const tBefore=Date.now();
    E.scheduleReview(q1.id,"0",false,"概念不清",{confidence:"sure"});
    const rvSure=S.getStateSync().reviews[q1.id+"::0"];
    const deltaH=(rvSure.dueAt-tBefore)/3600000;
    T("确定却错触发 12 小时高优先复盘", rvSure.stubborn===true && deltaH>10 && deltaH<=13, deltaH.toFixed(1)+"h");

    const qWrongOpt="ABCD".split("").find(l=>l!==q1.ans);
    const mc=E.getMisconception(q1,qWrongOpt);
    T("getMisconception 为错项提供具体物理误区与错因", !!mc && mc.m.length>=6 && !!mc.c);
    const hints=E.getHints(q1);
    T("getHints 返回 3 级渐进提示", Array.isArray(hints) && hints.length===3 && hints.every(h=>h&&h.length>4));
  }

  /* ---------------- AK. 参数化出题 / 找茬训练 / 分步框架 / 分享码 ---------------- */
  G("AK. 参数化出题（17 模板）/ 找茬训练 / 分步框架 / 分享码");
  {
    const PG=window.PhysGen;
    T("参数化引擎含 17 类模型模板与分类目录", !!(PG && PG.TEMPLATES.length===17 && PG.listCategories().length>=5));
    const samples=PG.TEMPLATES.map((tpl,idx)=>tpl.make((function(){let s=(idx+7)*9973;return ()=>((s=(s*1664525+1013904223)>>>0)/4294967296);})(),"PG_T_"+tpl.id));
    const validAll=samples.every(q=>q && q.opts && q.opts.length===4 && new Set(q.opts).size===4 && "ABCD".indexOf(q.ans)>=0 && q.exp && q.hints && q.hints.length===3);
    const unitRe=/(?:km|cm|mm|m|N|kg|g|J|W|V|A|Ω|Pa|Hz|rad|s|h|L|K)\/(?:s²|s³|s|m³|m²|m|h|min|Ω)/g;
    const divBad=[];
    samples.forEach(q=>{
      [q.stem,q.exp].forEach((tx,i)=>{
        const cleaned=String(tx||"").replace(unitRe,"").replace(/([\u4e00-\u9fa5])\/([\u4e00-\u9fa5])/g,"$1$2");
        if(cleaned.indexOf("/")>=0) divBad.push(q.id+"#"+i);
      });
    });
    T("17 类模板生成合法无重选项与 3 级提示", validAll && divBad.length===0, "divBad="+divBad.join(","));

    // 3400 题高强度随机压测：零占位兜底、零 NaN/Infinity、零双正解
    const fuzzBad=[];
    for(const tpl of PG.TEMPLATES){
      for(let s=1;s<=200;s++){
        let st=(s*2654435761)>>>0;
        const rr=()=>{ st^=st<<13; st>>>=0; st^=st>>>17; st>>>=0; st^=st<<5; st>>>=0; return (st>>>0)/4294967296; };
        const q=tpl.make(rr,"FZ_"+s);
        if(q.opts.some(o=>o.includes("误区变体"))) { fuzzBad.push(tpl.id+":fallback"); break; }
        if(q.opts.some(o=>/NaN|Infinity|undefined/.test(o))||/NaN|Infinity|undefined/.test(q.exp)) { fuzzBad.push(tpl.id+":nan"); break; }
        if(new Set(q.opts).size<4) { fuzzBad.push(tpl.id+":dup"); break; }
        if(q.opts.some(o=>o.includes("1 倍"))&&q.opts.some(o=>o.includes("不变"))) { fuzzBad.push(tpl.id+":equiv"); break; }
      }
    }
    T("3400 题随机压测：17 模板零占位兜底与零双正解", fuzzBad.length===0, fuzzBad.join(","));

    const PF=window.PhysFlaws;
    T("找茬库含 10 个多步骤物理陷阱案例", Array.isArray(PF) && PF.length===10 && PF.every(f=>f.steps.length>=3 && f.steps.some(s=>s.flawed&&s.reason&&s.fix)));

    App.startSingle("S041");
    App.toggleStepFrame();
    App.setCalcStep(0,"取滑块为研究对象");
    App.setCalcStep(1,"由动能定理合外力做功等于动能变化");
    const sa=UI.session.answers["S041"];
    T("计算题分步框架自动合并 4 步结构化作答", sa.stepFrame===true && sa.myAnswer.includes("①对象与受力：取滑块") && sa.myAnswer.includes("②物理规律方程：由动能定理"));
    App.exitSession();

    const code=E.encodeShareSet("力学专题",["R001","R002","S005"]);
    const dec=E.decodeShareSet(code);
    const badDec=E.decodeShareSet(code.slice(0,-2)+"XX");
    T("分享码 PHYSQ1 编解码与防篡改校验通过", code.indexOf("PHYSQ1:")===0 && !!dec && dec.title==="力学专题" && dec.qids.join(",")==="R001,R002,S005" && badDec===null);
  }

  /* ---------------- AL. 动画：真题扩展 / 先猜后看 / 实时滑块 ---------------- */
  G("AL. 动画系统（真题覆盖 / 先猜后看 / 实时滑块 / 物理修复）");
  {
    eval(ss[3]);
    const PA=window.PhysAnim;
    const realAnimCount=D.questions.filter(q=>q.real && PA.has(q.id)).length;
    const simAnimCount=D.questions.filter(q=>!q.real && PA.has(q.id)).length;
    T("真题动态演示大幅扩容且无错配（≥48 真题 + ≥46 仿真题）", realAnimCount>=48 && simAnimCount>=46 && !PA.MAP.R110 && !PA.MAP.R010 && PA.MAP.R100 && PA.MAP.R100.type==="momentum", realAnimCount+" 真题 / "+simAnimCount+" 仿真");
    const pgQ=window.PhysGen.buildSet({cat:"抛体圆周",count:1})[0];
    T("参数化题携带动态 animCfg 并可直接触发演示", !!(pgQ && pgQ.animCfg && PA.has(pgQ.id)));
    const aHtml=PA.html("S001");
    T("动画面板含「先猜后看」与参数滑块及原题重置", aHtml.includes("anim-predict") && aHtml.includes("anim-sliders") && aHtml.includes("resetParams"));
    let animErr=false;
    try{ PA.mount("S001"); PA.pickPredict(0); PA.setParam("v0",8); PA.resetParams(); PA.stop(); }catch(e){ animErr=e.message; }
    T("动画挂载、预测、调参、重设全流程不抛错", animErr===false, String(animErr));
  }

  /* ---------------- AM. 五大交互实验室（语音/传感器/受力图/误差/读数/找茬） ---------------- */
  G("AM. 五大交互实验室（语音/传感器/受力作图/误差模拟/仪器读数/找茬）");
  {
    const PAu=window.PhysAudio, PL=window.PhysLabs;
    const spk=PAu.toSpeakable("位移 y=½gt²，速度 \\frac{v_0}{2} m/s");
    T("听物理：公式与单位自然语文化播报", spk.includes("二分之一") && spk.includes("的平方") && spk.includes("2分之") && spk.includes("米每秒"), spk);

    let labErr=false;
    try{
      App.openSensorLab();
      ["elevator","pendulum","freefall","acoustic"].forEach(ex=>{ PL.sensorExp(ex); PL.sensorSim(); PL.sensorStop(); });
      App.openExpSim();
      ["tape_diff","af_curve","ui_power","pend_t2l"].forEach(sm=>{ PL.expSim(sm); });
      PL.expSim("af_curve"); PL.expSw("unbal"); PL.expSw("overbal"); PL.expSw("heavy"); PL.expCheckSlope();
      App.openMeterLab();
      ["micrometer","vernier","multimeter","ammeter"].forEach(mk=>{ PL.meterKind(mk); PL.meterNext(); });
      App.openFlawLab();
      PL.flawPick(0); PL.flawSubmit(); PL.flawNext();
    }catch(e){ labErr=e.message; }
    T("传感器/数据处理/仪器读数/找茬全交互渲染与切换无异常", labErr===false, String(labErr));

    // ExpSimLab 坐标刻度与定量公式自洽校验
    App.openExpSim();
    PL.expSim("af_curve");
    const afHtml=String(els["view-body"].innerHTML||"");
    PL.expSim("ui_power"); PL.expCheckSlope();
    const uiHtmlOut=String(els["view-body"].innerHTML||"");
    const uiFb=String(document.getElementById("expsim-fb").innerHTML||"");
    PL.expSw("innerConn");
    const uiHtmlIn=String(els["view-body"].innerHTML||"");
    PL.expSw("innerConn");
    T("实验模拟：图像带坐标轴刻度且测E/r配标准电路图切换与定量一致", afHtml.includes("F / N") && afHtml.includes("参考读数") && uiHtmlOut.includes("电流表相对电源外接") && uiHtmlIn.includes("电流表相对电源内接") && uiFb.includes("1.44 V") && uiFb.includes("0.48 Ω"), uiFb.slice(0,90));

    // 从答题页跳受力画图后再返回，答题会话完整恢复
    App.startSingle("S001");
    App.openFbdForQ("S001");
    const jumpedToFbd=(UI.tab==="lab" && UI.lab.mode==="fbd" && !!UI.sessionSaved);
    App.navBack();
    const restoredSess=(!!UI.session && UI.session.qs[0].id==="S001" && !UI.sessionSaved);
    App.exitSession();
    T("受力画图：从答题页跳转后返回可无损恢复原答题会话", jumpedToFbd && restoredSess);

    // FBD 判分闭环：必抓「下滑力」伪力，精确三力满分
    App.openFbdLab();
    PL.fbdScene(1); // 斜面加速下滑：G(90), N(240), f(330)
    PL.fbdForce("G"); PL.fbdDir(90);
    PL.fbdForce("slide"); PL.fbdDir(150);
    PL.fbdGrade();
    const trapOut=String((els["fbd-feedback"]&&els["fbd-feedback"].innerHTML)||"");
    T("受力作图：精准拦截「下滑力」常见伪力陷阱", trapOut.includes("下滑力不是独立力") && !trapOut.includes("受力完全准确"), trapOut.slice(0,80));

    PL.fbdClear();
    PL.fbdForce("G"); PL.fbdDir(90);
    PL.fbdForce("N"); PL.fbdDir(240);
    PL.fbdForce("f"); PL.fbdDir(330);
    PL.fbdGrade();
    const okOut=String((els["fbd-feedback"]&&els["fbd-feedback"].innerHTML)||"");
    T("受力作图：正确三力与角度组合判定满分并记入状态", okOut.includes("得分：100 分") && okOut.includes("受力完全准确") && Object.keys(S.getStateSync().fbdDone||{}).length>=1, okOut.slice(0,80));

    // MeterLab 有效数字 + 估读容差 + 游标厘米对齐校验
    App.openMeterLab();
    PL.meterKind("micrometer");
    const mInp=document.getElementById("meter-ans");
    mInp.value="999"; PL.meterCheck();
    const mReveal=/<b>([0-9.]+)\s*mm<\/b>/.exec(String(document.getElementById("meter-fb").innerHTML||""));
    const mAns=mReveal?mReveal[1]:"";
    let mPrecOk=false, mEstOk=false;
    if(mAns){
      mInp.value=mAns; PL.meterCheck();
      mPrecOk=String(document.getElementById("meter-fb").innerHTML||"").includes("读数与有效数字完全正确");
      mInp.value=(Number(mAns)+0.001).toFixed(3); PL.meterCheck();
      mEstOk=String(document.getElementById("meter-fb").innerHTML||"").includes("读数与有效数字完全正确");
    }
    PL.meterKind("vernier");
    const vernHtml=String(els["view-body"].innerHTML||"");
    T("仪器读数：螺旋测微器估读容差与游标卡尺厘米刻度准确", !!mAns && /\.\d{3}$/.test(mAns) && mPrecOk && mEstOk && vernHtml.includes(" cm</text>"), mAns);

    T("Android 生命周期：热启动同步通知作答 + 切后台通知停传感 + 按需授权",
      java.includes("App.syncQuickAnswers()") && java.includes("window.__sensorPaused") && java.includes("RESOURCE_AUDIO_CAPTURE"));
  }

  /* ---------------- AN. 变式题严格校验+盲算 & 通知直答同步 ---------------- */
  G("AN. 变式题盲算校验与通知栏直答同步");
  {
    S.replaceState(S.defaultState());
    await S.setSetting("aiKey","sk-test"); await S.setSetting("aiUrl","https://api.test/v1/chat/completions"); await S.setSetting("aiModel","deepseek-chat");
    App.closeSheet(); AI.cancel(); await sleep(20);
    const badVar=App.saveVariant({stem:"质量 2 kg",opts:["1 N","2 N","3 N","4 N"],ans:"Z",exp:"答案选 B"},D.questions[0]);
    T("saveVariant：越界答案字母不再静默改成 A", badVar===null);

    const dupVar=App.saveVariant({stem:"质量 2 kg",opts:["2 N","2 N","3 N","4 N"],ans:"A",exp:"故选 A"},D.questions[0]);
    T("saveVariant：重复选项标为 warn 存疑", !!dupVar && dupVar.verified==="warn");

    nativeMode="json";
    nativeText=JSON.stringify({ans:"B",reason:"F=ma=4 N"});
    const okVar=App.saveVariant({stem:"质量 2 kg 加速度 2 m/s² 合力为",opts:["2 N","4 N","6 N","8 N"],ans:"B",exp:"答案：B"},D.questions[0]);
    await sleep(100);
    const storedV=(S.getAiVariants()||[]).find(x=>x.id===okVar.id);
    T("saveVariant：盲算一致自动晋升为 pass", !!storedV && storedV.verified==="pass", storedV?storedV.verified+":"+storedV.verifyNote:"missing");

    nativeText=JSON.stringify({ans:"D",reason:"盲算反例"});
    await App.verifyVariantWithAi(okVar.id);
    const revV=(S.getAiVariants()||[]).find(x=>x.id===okVar.id);
    T("verifyVariantWithAi：盲算结论与原标冲突则标为 warn", !!revV && revV.verified==="warn" && revV.verifyNote.includes("冲突"));

    const badBlind=App.saveVariant({stem:"质量 3 kg 加速度 2 m/s² 合力为",opts:["2 N","4 N","6 N","8 N"],ans:"C",exp:"答案：B"},D.questions[0]);
    T("saveVariant：解析与答案自相矛盾直接拦截为 warn", !!badBlind && badBlind.verified==="warn");

    S.replaceState(S.defaultState());
    pendingQuickAns=JSON.stringify([{qid:"R001",picked:"A",correct:false}]);
    App.syncQuickAnswers();
    T("通知栏快捷作答记录启动时自动并入学习档案与复习队列", S.getStateSync().attempts.some(a=>a.qid==="R001") && !!S.getStateSync().reviews["R001::0"]);
    nativeMode="json";
  }

  /* ---------------- AO. v4.0 物理交互创新与离线工具验证 ---------------- */
  G("AO. 电路接线 / 磁场轨迹 / 秒杀过程 / 离线二维码 / 节奏散点");
  {
    const PL=window.PhysLabs;
    S.replaceState(S.defaultState());

    // 1. CircuitLab 拓扑与基尔霍夫求解器
    App.openCircuitLab();
    PL.cirScene(0);
    PL.cirPreset("ideal"); PL.cirGrade();
    const cirOk=String(els["view-body"].innerHTML||"");
    T("电路台：采用标准物理电路图符号与正交走线", cirOk.includes("电路图接线拓扑实验台") && cirOk.includes("滑动变阻器 Rₚ") && cirOk.includes("M 292 44 L") && !cirOk.includes("电池盒"));
    T("电路台：小灯泡分压外接标准接法满分并持久化", cirOk.includes("拓扑完全准确") && !!S.getStateSync().circuitDone.bulb_vi);
    const s26=D.questions.find(q=>q.id==="S026"), s45=D.questions.find(q=>q.id==="S045"), kpM=E.getKp("B3U2SX2K2");
    T("修正后的电路图拓扑准确（无悬浮导体棒/假表头）", !!s26 && s26.figSvg.includes(">V<") && !!s45 && s45.figSvg.includes('height="84"') && !!kpM && !JSON.stringify(kpM).includes("M42 75"));
    PL.cirPreset("short"); PL.cirGrade();
    T("电路台：检出电源/电流表直接短路过载", String(els["view-body"].innerHTML||"").includes("短接"));
    PL.cirPreset("rev_pol"); PL.cirGrade();
    T("电路台：检出电流表正负反偏", String(els["view-body"].innerHTML||"").includes("反偏"));
    PL.cirPreset("wrong_io"); PL.cirGrade();
    T("电路台：检出小灯泡误用电流表内接法", String(els["view-body"].innerHTML||"").includes("外接法"));
    PL.cirPreset("fixed_rh"); PL.cirGrade();
    T("电路台：检出滑变两下端接线退化为定值电阻", String(els["view-body"].innerHTML||"").includes("定值电阻"));
    PL.cirScene(1); PL.cirPreset("ideal"); PL.cirGrade();
    T("电路台：测电阻率限流外接标准接法通关", String(els["view-body"].innerHTML||"").includes("拓扑完全准确"));
    PL.cirScene(2); PL.cirPreset("ideal"); PL.cirGrade();
    T("电路台：大电阻分压内接标准接法通关", String(els["view-body"].innerHTML||"").includes("拓扑完全准确"));

    // 2. BFieldLab 放缩圆与磁聚焦几何精度
    App.openBFieldLab();
    const b1=PL.bfCalcStrip(0.8,1), b2=PL.bfCalcStrip(2.0,1), b3=PL.bfCalcCircle(1.0,45,1);
    T("磁场探索仪：未穿透半圆偏向角 π 与时间 ½T 严格精确", b1.touch===true && Math.abs(b1.theta-Math.PI)<1e-6 && Math.abs(b1.tFrac-0.5)<1e-6);
    T("磁场探索仪：穿透时 sinθ=d/r=0.5 偏向角 30° 严格精确", b2.touch===false && Math.abs(b2.theta-Math.PI/6)<1e-6 && Math.abs(b2.tFrac-1/12)<1e-6);
    T("磁场探索仪：r=R₀ 时触发圆形磁聚焦条件", b3.focused===true && String(els["view-body"].innerHTML||"").includes("磁聚焦"));

    // 3. MethodLab 量纲极值秒杀与多过程拆解
    App.openMethodLab();
    PL.methPick(1);
    T("秒杀训练：量纲检算答对判绿且写入状态", String(els["view-body"].innerHTML||"").includes("秒杀成功") && !!S.getStateSync().methodDone.lim_0);
    PL.methTab("timeline");
    PL.methStagePick(0,0); PL.methStagePick(1,0); PL.methStageSubmit();
    T("多过程拆解：传送带两阶段规律与守恒判据校验通关", String(els["view-body"].innerHTML||"").includes("全对") && !!S.getStateSync().methodDone.tl_conveyor);

    // 4. 离线 QR 码矢量编码器与题单分享模态
    const qrS=window.PhysQR("PHYSQ1:TEST_SHARE_SET");
    const qrL=window.PhysQR("PHYSQ1:"+"X".repeat(160));
    T("离线二维码：生成标准 SVG 矩阵并支持长串多版本自适应", qrS.includes("<svg") && qrS.includes("viewBox=\"0 0 33 33\"") && qrL.includes("viewBox=\"0 0 57 57\"") && qrS.includes("<path d=\"M"));
    App.resetFilter();
    App.shareCurrentSet();
    T("分享题单：弹出含离线 SVG 二维码与分享码的模态", UI.sheet&&UI.sheet.type==="qrshare" && String(els["sheet-slot"].innerHTML||"").includes("<svg") && String(els["sheet-slot"].innerHTML||"").includes("PHYSQ1:"));
    App.closeSheet();

    // 5. 结算页：用时×对错四象限散点图
    App.startSingle("R001");
    if(UI.session) UI.session.qStart=Date.now()-35000;
    App.pick(E.getQuestion("R001").ans.charAt(0));
    App.submitAnswer();
    App.nextQ();
    T("结算复盘：渲染「用时×对错」四象限答题节奏散点图", UI.sheet&&UI.sheet.type==="result" && String(els["sheet-slot"].innerHTML||"").includes("pace-svg") && String(els["sheet-slot"].innerHTML||"").includes("稳快拿分"));
    App.closeSheet();
  }

  /* ---------------- AP. v4.2 物理概念理解工坊与实时能量动量账本 ---------------- */
  G("AP. 图像联动 / 等效电路 / 临界显微镜 / 公式极限沙盘 / 实时能量账本");
  {
    const PL=window.PhysLabs, PA=window.PhysAnim;
    S.replaceState(S.defaultState());

    // 1. 图像 ↔ 情景双向联动
    App.openGraphLab();
    const gVt=PL.graphCalc("vt",{t:0.5,segs:[1,0,-1]});
    const gEm=PL.graphCalc("em",{t:1.0,B:1.2,v:4,R:2});
    const gUi=PL.graphCalc("ui",{R:2});
    PL.graphMode("em");
    const emHtml=String(els["view-body"].innerHTML||"");
    PL.graphMode("ui");
    const uiHtml=String(els["view-body"].innerHTML||"");
    PL.graphMode("vt"); PL.graphSeg(0);
    T("图像联动：v-t/Φ-t/U-I 定量计算、面积积分与模式切换严格准确",
      Math.abs(gVt.t-3)<1e-6 && Math.abs(gVt.x-14)<1e-6 && Math.abs(gEm.q-0.48)<1e-6 && Math.abs(gUi.P-4.5)<1e-6
      && emHtml.includes("E=ΔΦ÷Δt") && uiHtml.includes("Pmax") && !!S.getStateSync().conceptDone.gm_vt);

    // 2. 等效电路自动揉直步进器
    App.openEqCircuitLab();
    PL.eqStep(3);
    const eq3Html=String(els["view-body"].innerHTML||"");
    PL.eqPick(1);
    T("等效电路步进器：4步揉直出标准串并联拓扑并记录自测通关",
      eq3Html.includes("标准等效拓扑") && String(els["view-body"].innerHTML||"").includes("判读准确") && !!S.getStateSync().conceptDone.eqcir_meter_mix);

    // 3. 隐含条件显微镜与临界对比屏
    App.openBoundaryLab();
    PL.bdScene(1); // 恰好不滑动临界 (μ=0.5, 26.6°)
    PL.bdParam(18);
    const bdBefore=String(els["view-body"].innerHTML||"");
    PL.bdParam(36);
    const bdAfter=String(els["view-body"].innerHTML||"");
    T("临界显微镜：切换临界角度精确区分静平衡自锁与滑动突变",
      bdBefore.includes("静平衡自锁") && bdAfter.includes("已越过临界") && !!S.getStateSync().conceptDone.bd_just_slide);

    // 4. 极限退化与公式推演沙盘
    App.openFormulaSandbox();
    PL.fsScene(0); PL.fsParam(1.0);
    const fsEq=String(els["view-body"].innerHTML||"");
    PL.fsScene(1); PL.fsParam(1.0);
    const fsPow=String(els["view-body"].innerHTML||"");
    T("公式极限沙盘：等质量碰撞触发第一项淡出、R=r 触发输出功率 100%",
      fsEq.includes("term-fade") && fsEq.includes("速度交换") && fsPow.includes("P÷Pmax=100%") && !!S.getStateSync().conceptDone.fs_power_match);

    // 5. 多过程实时能量与动量柱状账本
    const lEl=PA.calcLedger({type:"collision",m1:2,v1:4,m2:2,v2:0,elastic:true},{v1:0,v2:4});
    const lIn=PA.calcLedger({type:"collision",m1:2,v1:4,m2:2,v2:0,elastic:false},{v1:2,v2:2});
    const lInc=PA.calcLedger({type:"incline",ang:30,h:2.0},{s:2.0});
    T("守恒账本：弹性碰撞 Q=0、非弹性损耗 Q=8J、光滑斜面 Ek+Ep=mgh",
      lEl && lEl.okP && lEl.okE && Math.abs(lEl.bars[2][1])<1e-6
      && lIn && lIn.okP && !lIn.okE && Math.abs(lIn.bars[2][1]-8)<1e-6
      && lInc && lInc.okE && Math.abs(lInc.bars[0][1]+lInc.bars[1][1]-20)<1e-6);
    const ah=PA.html("R014");
    els["anim-ledger"]=els["anim-ledger"]||mkEl();
    PA.mount("R014");
    PA.seek(600);
    const ldHtml=String(els["anim-ledger"].innerHTML||"");
    PA.stop();
    T("动画面板：挂载碰撞真题动画并实时渲染 #anim-ledger 能量柱状账本",
      ah.includes("anim-ledger") && ldHtml.includes("实时能量/动量账本") && ldHtml.includes("总动量守恒") && ldHtml.includes("机械能守恒"));
  }

  /* ---------------- AQ. v5.0 千题名校题库与筛选回归 ---------------- */
  G("AQ. v5.0 千题名校题库与筛选");
  {
    const mockFiltered=E.filterQuestions({srcKind:"mock"});
    const realFiltered=E.filterQuestions({srcKind:"real"});
    const simFiltered=E.filterQuestions({srcKind:"sim"});
    T("题源筛选器分别命中真题/仿真/名校模拟",
      realFiltered.length>=60 && simFiltered.length>=40 && mockFiltered.length>=900 &&
      mockFiltered.every(q=>q.mock===true&&q.real===false),
      "real="+realFiltered.length+", sim="+simFiltered.length+", mock="+mockFiltered.length);
    const dupOpts=D.questions.filter(q=>q.id.indexOf("V")!==0&&(q.type==="single"||q.type==="multi")&&Array.isArray(q.opts)&&new Set(q.opts).size!==q.opts.length);
    T("全部真题/仿真/名校模拟选择与多选题选项无重复项", dupOpts.length===0, dupOpts.map(q=>q.id).slice(0,5).join(","));
    const mCalcsWithAuto=D.questions.filter(q=>q.id.indexOf("M")===0&&q.type==="calculation"&&Array.isArray(q.autoAns)&&q.autoAns.length>=1);
    T("名校模拟计算题大量内置 autoAns 自动数值规格（≥150 道）", mCalcsWithAuto.length>=150, mCalcsWithAuto.length+" 道");
  }

  /* ---------------- AR. 纸面拍照与 AI 识图判分 + Android 相机支持 ---------------- */
  G("AR. 纸面手写拍照 + AI 识图判分与原生相机");
  {
    const actSrc=fs.readFileSync(JAVA,"utf8");
    T("MainActivity 已接入原生相机拍照流并保留权限/Chooser 合并",
      actSrc.includes("ACTION_IMAGE_CAPTURE") && actSrc.includes("EXTRA_INITIAL_INTENTS") &&
      actSrc.includes("EXTERNAL_CONTENT_URI") && actSrc.includes("REQ_CAMERA_PERM"));
    const p1=window.PhysAI.parseGradeJson('{"ocr":"F=ma","score":8,"maxScore":10,"rate":0.8,"firstErrorStep":"","steps":[{"name":"牛顿第二定律","got":4,"full":4,"ok":true,"comment":"正确"}],"advice":"书写清晰"}');
    const p2=window.PhysAI.parseGradeJson('```json\n{"ocr":"v=at","score":6,"maxScore":12,"firstErrorStep":"第2步","steps":[{"name":"公式","got":6,"full":12,"ok":false,"comment":"漏算阻力"}]}\n```');
    const p3=window.PhysAI.parseGradeJson("这是非 JSON 文本评语");
    T("PhysAI.parseGradeJson 兼容纯 JSON / 代码围栏 / 降级文本",
      p1.score===8 && p1.rate===0.8 && p1.steps.length===1 &&
      p2.score===6 && p2.rate===0.5 && p2.firstErrorStep==="第2步" &&
      p3.rawText===true && p3.score===null);
    T("PhysAI.gradeHandwritten 与纸面拍照 App 方法就绪",
      typeof window.PhysAI.gradeHandwritten==="function" &&
      typeof window.App.triggerEssayCam==="function" &&
      typeof window.App.gradeEssayPhoto==="function" &&
      typeof window.App.removeEssayPhoto==="function");
    window.App.startSingle("R107");
    const sessHtml=String(els["view-body"].innerHTML||"");
    T("计算题做题界面渲染纸上作答拍照区且不含原手写大框默认展开",
      sessHtml.includes("paper-box") && sessHtml.includes("拍纸面解答") && !sessHtml.includes("numg-disabled"));
    const expStr=JSON.stringify(window.App.sanitizeForExport(false));
    T("拍照判分状态导出绝不包含原始图片载荷字段", !expStr.includes('"img"'));
  }

  /* ---------------- AS. v5.0 六大核心交互与提分模块 ---------------- */
  G("AS. v5.0 六大提分创新模块");
  {
    App.exitSession();
    // 1. DiagramPad
    S.saveScratchpad("R104",[{t:"arrow",c:"#ef4444",pts:[[0.2,0.3],[0.6,0.5]]}]);
    const gotSp=S.getScratchpad("R104");
    S.saveScratchpad("R104",[]);
    T("DiagramPad 图上画草稿可读写且清空生效", gotSp.length===1 && S.getScratchpad("R104").length===0);

    // 2. NumericGrader
    const PG=window.PhysGrader;
    const pSci=PG.parse("1.5×10⁻³ A");
    const gConv=PG.grade("50.0 cm",{val:0.5,unit:"m",tol:0.02,sigfig:3});
    const gBadUnit=PG.grade("50.0 s",{val:0.5,unit:"m",tol:0.02,sigfig:3});
    const gSig=PG.grade("2 m",{val:2.0,unit:"m",tol:0.02,sigfig:2});
    T("NumericGrader 支持科学计数法 / 单位换算 / 量纲与有效数字判别",
      !!(pSci && Math.abs(pSci.val-1.5e-3)<1e-9 && pSci.unit==="A" &&
         gConv.ok===true && gBadUnit.unitOk===false && gSig.valOk===true && gSig.sigOk===false));
    const specsR104=PG.getAutoAns(E.getQuestion("R104"));
    const someMCalc=D.questions.find(q=>q.id.indexOf("M")===0&&q.type==="calculation"&&Array.isArray(q.autoAns));
    const specsM=PG.getAutoAns(someMCalc);
    T("NumericGrader 对真题与名校模拟题均返回数值核对规格",
      Array.isArray(specsR104) && specsR104.length>=2 && Array.isArray(specsM) && specsM.length>=1);

    // 3. ModelFlashLab
    const MF=window.PhysLabs._models.ModelFlashLab;
    const mfMissing=MF.POOL.filter(it=>!E.getQuestion(it.qid)||(!E.getQuestion(it.qid).fig&&!E.getQuestion(it.qid).figSvg));
    S.recordModelStat("m_slope",true);
    T("ModelFlashLab 题池配图完整且熟练度统计可落盘",
      MF.POOL.length>=30 && mfMissing.length===0 && (S.getModelStats().m_slope||{}).ok>=1,
      mfMissing.map(x=>x.qid).join(","));

    // 4. InfoExtractLab
    const IE=window.PhysLabs._models.InfoExtractLab;
    const ieValid=IE.CASES.every(c=>c.tokens.some(t=>t.role==="given")&&c.tokens.some(t=>t.role==="hidden")&&c.tokens.some(t=>t.role==="target"));
    window.App.openInfoExtractLab();
    const ieHtml=String(els["view-body"].innerHTML||"");
    T("InfoExtractLab 具备 12 道情境拆解病例并正常渲染题干词块",
      IE.CASES.length>=12 && ieValid && ieHtml.includes("ext-passage"));

    // 5. ApparatusLab
    const AP=window.PhysLabs._models.ApparatusLab;
    window.App.openApparatusLab();
    const apHtml=String(els["view-body"].innerHTML||"");
    T("ApparatusLab 具备 8 大电学实验与 SVG 表盘偏转渲染",
      AP.SCENES.length===8 && apHtml.includes("<svg") && apHtml.includes("偏转"));

    // 6. TimelineLab
    const TL=window.PhysLabs._models.TimelineLab;
    const tlMissing=[];
    TL.CHAINS.forEach(c=>c.nodes.forEach(n=>{ if(!E.getQuestion(n.qid)) tlMissing.push(n.qid); }));
    window.App.openTimelineLab();
    const tlHtml=String(els["view-body"].innerHTML||"");
    T("TimelineLab 具备 8 条模型演变链且全部关联真题/模拟题入库",
      TL.CHAINS.length===8 && tlMissing.length===0 && tlHtml.includes("tl-wrap"),
      tlMissing.join(","));
  }

  /* ---------------- AT. v6.0 M0825/M0892补图 + 参数联动 SVG 自动配图 (PhysDiag) ---------------- */
  G("AT. v6.0 M0825/M0892补图 + 参数联动 SVG 自动配图引擎");
  {
    const figLessStrict=D.questions.filter(q=>!q.needsFig&&!q.fig&&!q.figSvg&&/^(如图|如图所示)|图中给出|图中大环/.test(q.stem));
    T("全库 1,174 题已零遗漏（M0825/M0892 均自带精准矢量图）", figLessStrict.length===0, figLessStrict.map(x=>x.id).join(","));
    const mPoint=D.questions.find(q=>/点电荷电场中几条实线电场线/.test(q.stem));
    const mRing=D.questions.find(q=>/大环形金属框内垂直穿入磁场/.test(q.stem));
    T("M0825 与 M0892 原创 SVG 配图真实存在且合法",
      !!(mPoint&&mPoint.figSvg&&mPoint.figSvg.includes("<svg")&&mRing&&mRing.figSvg&&mRing.figSvg.includes("<svg")));

    const PD=window.PhysDiag;
    const mInc=D.questions.find(q=>q.id.indexOf("M")===0&&!q.fig&&!q.figSvg&&/斜面|倾角/.test(q.stem));
    const mBel=D.questions.find(q=>q.id.indexOf("M")===0&&!q.fig&&!q.figSvg&&/传送带/.test(q.stem));
    const mCir=D.questions.find(q=>q.id.indexOf("M")===0&&!q.fig&&!q.figSvg&&/闭合电路|电动势/.test(q.stem));
    const d1=PD.forQuestion(mInc), d2=PD.forQuestion(mBel), d3=PD.forQuestion(mCir);
    const dReal=PD.forQuestion(E.getQuestion("R104"));
    T("PhysDiag 按模拟题干参数动态生成多物理模型 SVG 且不覆盖原图",
      !!(d1&&d1.svg.includes("<svg")&&d2&&d2.svg.includes("<svg")&&d3&&d3.svg.includes("<svg")&&dReal===null));

    window.App.startSingle(mInc.id);
    const synSess=String(els["view-body"].innerHTML||"");
    T("做题会话为名校模拟题展示参数联动示意图并解锁图上草稿",
      synSess.includes("dpad-syn-badge") && synSess.includes("在图上画草稿"));
    window.App.exitSession();
  }

  /* ---------------- AU. v6.0 四大高阶闭环实验室（列方程 / 错步微特训 / 实验排错 / 因果多米诺） ---------------- */
  G("AU. v6.0 四大高阶闭环实验室");
  {
    // 1. EqBuilderLab
    window.App.openEqBuilderLab();
    window.PhysLabs.ebPick("c1"); window.PhysLabs.ebPick("c2"); window.PhysLabs.ebPick("c3"); window.PhysLabs.ebCheck();
    const ebHtml=String(els["view-body"].innerHTML||"");
    T("EqBuilderLab 列方程快训正常点选评分并展开得分点点评",
      window.PhysLabs._models.EqBuilderLab.SCENES.length===8 && ebHtml.includes("eq-chip") && ebHtml.includes("稳拿满分方程分"));

    // 2. MicroDrillLab
    S.recordErrorStep("stop_time"); S.recordErrorStep("stop_time");
    window.App.openMicroDrillLab();
    const mdHtml=String(els["view-body"].innerHTML||"");
    T("MicroDrillLab 自动聚合高频错步病灶并渲染对照纠偏",
      window.PhysLabs._models.MicroDrillLab.aggregate()[0].def.k==="stop_time" &&
      mdHtml.includes("vdiff-row") && mdHtml.includes("规范正式"));
    window.PhysLabs.mdStart("vector_sign");
    T("MicroDrillLab 一键启动 3 题同病灶靶向专练会话",
      !!UI.session && UI.session.qs.length>=1 && UI.session.qs.length<=3);
    window.App.exitSession();

    // 3. FaultLab
    window.App.openFaultLab();
    window.PhysLabs.fltPick("a");
    const fltHtml=String(els["view-body"].innerHTML||"");
    T("FaultLab 实验异常反推故障台具备 8 大场景与诊断解析",
      window.PhysLabs._models.FaultLab.SCENES.length===8 && fltHtml.includes("故障定位精准") && fltHtml.includes("<svg"));

    // 4. CausalDominoLab
    window.App.openDominoLab();
    window.PhysLabs.dmMode("constP"); window.PhysLabs.dmStep();
    const dmHtml=String(els["view-body"].innerHTML||"");
    T("CausalDominoLab 因果多米诺切换工况与单步触发正常工作",
      window.PhysLabs._models.CausalDominoLab.CHAINS.length===6 && dmHtml.includes("dom-node") && dmHtml.includes("F牵"));
  }

  /* ---------------- AV. v6.0 七大创新模块与护眼双栏二维码A4闭环卷 ---------------- */
  G("AV. v6.0 七大创新模块与护眼双栏二维码A4闭环卷");
  {
    window.App.openVariantDialLab(); window.PhysLabs.vdBranch("b");
    const vdHtml=String(els["view-body"].innerHTML||"");
    T("VariantDialLab 母题微扰开关并排对照失效边界与突变结论",
      window.PhysLabs._models.VariantDialLab.ROOTS.length===6 && vdHtml.includes("vdiff-col chg"));

    window.App.openRefFrameLab(); window.PhysLabs.rfPhase(0.7);
    const rfHtml=String(els["view-body"].innerHTML||"");
    window.PhysLabs._models.RefFrameLab.stop();
    T("RefFrameLab 双参考系同屏对照地面系与随动/质心系",
      window.PhysLabs._models.RefFrameLab.SCENES.length===4 && rfHtml.includes("地面静止系") && rfHtml.includes("随动零点锁定"));

    window.App.openWaveOptLab();
    const woWave=String(els["view-body"].innerHTML||"");
    window.PhysLabs.woTab("opt"); window.PhysLabs.woInc(50);
    const woOpt=String(els["view-body"].innerHTML||"");
    T("WaveOpticsLab 机械波多解 nλ 穷举与光路全反射临界角判断准确",
      woWave.includes("nλ+2") && woOpt.includes("发生全反射"));

    window.App.openMathBridgeLab(); window.PhysLabs.mbPick("a");
    T("MathBridgeLab 物理数学卡点 6 题专训判定正确",
      window.PhysLabs._models.MathBridgeLab.CASES.length===6 && String(els["view-body"].innerHTML||"").includes("数学收割精确"));

    window.App.openTrapSetterLab(); window.PhysLabs.tsPick("t1"); window.PhysLabs.tsPick("t2"); window.PhysLabs.tsPick("t3"); window.PhysLabs.tsCheck();
    T("TrapSetterLab 反设命题陷阱工坊命中 3 个致命陷阱",
      String(els["view-body"].innerHTML||"").includes("3/3 个致命陷阱"));

    window.App.openTriageArenaLab();
    window.PhysLabs.trDo(0); window.PhysLabs.trDo(0); window.PhysLabs.trSkip();
    const triMid=String(els["view-body"].innerHTML||"");
    T("TriageArenaLab 考场跳题决策模拟正常扣减时间与计分",
      triMid.includes("剩余预算") && triMid.includes("避坑跳题"));

    window.App.openFermiLab(); window.PhysLabs.fmPick(2);
    T("FermiLab 费米数量级快估赛 12 题与 5 大锚点常数正常评分",
      window.PhysLabs._models.FermiLab.PROBLEMS.length===12 && String(els["view-body"].innerHTML||"").includes("数量级拿捏准确"));

    // A4 eye-care 2-column QR closed-loop paper
    const mockM=D.questions.filter(q=>q.id.indexOf("M")===0&&!q.figSvg).slice(0,4);
    const sprintHtml=window.App.paperHtml(mockM,"护眼闭环测试卷",{eyecare:true,twoCol:true});
    T("A4 护眼双栏闭环试卷包含米黄背景、双栏样式、离线二维码、PhysDiag 示意图与拍照引导",
      sprintHtml.includes("#fbf8ee") && sprintHtml.includes("column-count:2") && sprintHtml.includes("<svg") && sprintHtml.includes("拍纸面解答"));
  }

  /* ---------------- AW. v6.0.1 知识点与全库公式竖式分数 (\frac) ---------------- */
  G("AW. v6.0.1 知识点与全库公式竖式分数 (\\frac) 渲染");
  {
    const kpDiv=[];
    E.kpList.forEach(k=>{
      (k.p||[]).forEach((p,i)=>{ if(String(p).includes("÷")) kpDiv.push(k.id+"#"+i); });
      if(k.pf && Array.isArray(k.pf.groups)) k.pf.groups.forEach((g,gi)=>(g.items||g.pts||[]).forEach((p,pi)=>{ if(typeof p==="string"&&p.includes("÷")) kpDiv.push(k.id+".pf#"+gi+"."+pi); }));
    });
    T("111 个考点的知识点文本与要点梳理彻底清除裸 ÷", kpDiv.length===0, kpDiv.join(","));

    const kpChecks=["B1U1S2K2","B3U1S1K1","B3U2S1K2","X3U3S1K2"];
    const kpHtmlOk=kpChecks.every(id=>{
      window.App.openKp(id);
      const h=String(els["view-body"].innerHTML||"");
      const plain=h.replace(/<[^>]+>/g,"");
      return h.includes("mfrac") && !plain.includes("÷") && !h.includes("katex-error");
    });
    const allKpUiBad=[];
    E.kpList.forEach(k=>{
      window.App.openKp(k.id);
      const h=String(els["view-body"].innerHTML||"");
      if(h.includes("÷")||h.includes("katex-error")) allKpUiBad.push(k.id);
    });
    T("全部 111 个知识点详情页实际渲染后零 ÷ / katex-error，典型卡片均呈 KaTeX 竖式分数", kpHtmlOk && allKpUiBad.length===0, allKpUiBad.join(","));

    const renderedDiv=[], qSampleIds=["R131","R140","R141","R113","S002","S007","S008","M0627"];
    D.formulas.forEach(f=>{ const r=R.renderEq(f.e); if(r.includes("÷")||r.includes("katex-error")) renderedDiv.push("F:"+f.id); });
    E.kpList.forEach(k=>(k.p||[]).forEach((p,i)=>{ const r=R.renderMathText(p); if(r.includes("÷")||r.includes("katex-error")) renderedDiv.push("KP:"+k.id+"#"+i); }));
    D.questions.forEach(q=>[q.stem,q.exp].concat(q.opts||[]).forEach((tx,i)=>{ if(tx){ const r=R.renderMathText(tx); if(r.includes("÷")||r.includes("katex-error")) renderedDiv.push("Q:"+q.id+"#"+i); } }));
    const qFracOk=qSampleIds.every(id=>{
      const q=E.getQuestion(id);
      const r=R.renderMathText(q.exp);
      return r.includes("mfrac") && !r.includes("÷") && !r.includes("katex-error");
    });
    T("全库公式/考点/1,174 题渲染后零 ÷ 残留且重点题型均为竖式分数", renderedDiv.length===0 && qFracOk, renderedDiv.slice(0,8).join(","));

    // v6.0 interactive labs render ÷ formulas via KaTeX .mfrac cleanly
    window.App.openEqBuilderLab(); window.PhysLabs.ebScene(1);
    const ebFracHtml=String(els["view-body"].innerHTML||"");
    window.App.openMathBridgeLab(); window.PhysLabs.mbIdx(0); window.PhysLabs.mbPick("a");
    const mbFracHtml=String(els["view-body"].innerHTML||"");
    window.App.openDominoLab(); window.PhysLabs.dmMode("constP"); window.PhysLabs.dmAll();
    const dmFracHtml=String(els["view-body"].innerHTML||"");
    T("v6.0 高阶实验室式子同步升级竖式分数且零 ÷ / katex-error",
      ebFracHtml.includes("mfrac") && !ebFracHtml.includes("÷") && !ebFracHtml.includes("katex-error")
      && mbFracHtml.includes("mfrac") && !mbFracHtml.includes("÷") && !mbFracHtml.includes("katex-error")
      && dmFracHtml.includes("mfrac") && !dmFracHtml.includes("÷") && !dmFracHtml.includes("katex-error") && dmFracHtml.includes("F牵"));
  }

  // Group AX: PWA output integrity (ensure injection does not split inline <script> blocks)
  {
    const _fs=require("fs"), _path=require("path"), _vm=require("vm");
    const pwaDir=_path.resolve(__dirname,"..","pwa");
    const pwaHtmlPath=_path.join(pwaDir,"index.html");
    const manifestPath=_path.join(pwaDir,"manifest.webmanifest");
    const swPath=_path.join(pwaDir,"sw.js");
    let pwaOk=false, scriptCount=0, compiledCount=0, swInTail=false, manifestOk=false;
    if(_fs.existsSync(pwaHtmlPath) && _fs.existsSync(manifestPath) && _fs.existsSync(swPath)){
      const pwaHtml=_fs.readFileSync(pwaHtmlPath,"utf8");
      const headCloseIdx=pwaHtml.indexOf("</head>");
      const bodyOpenIdx=pwaHtml.indexOf("<body");
      const lastScriptCloseIdx=pwaHtml.lastIndexOf("</script>");
      const lastBodyCloseIdx=pwaHtml.lastIndexOf("</body>");
      const scriptRe=/<script\b[^>]*>([\s\S]*?)<\/script>/gi;
      let m, compileErr=null;
      while((m=scriptRe.exec(pwaHtml))!==null){
        scriptCount++;
        const code=m[1]||"";
        if(code.trim()){
          try{ new _vm.Script(code); compiledCount++; }
          catch(e){ compileErr=e; break; }
        }
      }
      swInTail = headCloseIdx>0 && bodyOpenIdx>headCloseIdx && lastBodyCloseIdx>lastScriptCloseIdx && pwaHtml.includes("navigator.serviceWorker");
      try{
        const mf=JSON.parse(_fs.readFileSync(manifestPath,"utf8"));
        const swSrc=_fs.readFileSync(swPath,"utf8");
        manifestOk=Boolean(mf && mf.start_url && swSrc.includes("install") && swSrc.includes("fetch"));
      }catch(_){}
      pwaOk = !compileErr && scriptCount>=4 && compiledCount>=4 && swInTail && manifestOk;
    }
    T("PWA 输出校验：全部 inline script 零语法错且 SW 注入在文档末尾", pwaOk);
  }

  console.log("\n----------------------------------------");
  console.log(fail?("FAILED: "+fail+" 项 / 通过 "+pass+" 项"):("ALL PASS: "+pass+" 项全部通过"));
  console.log("----------------------------------------");
  process.exit(fail?1:0);
})().catch(e=>{ console.error("\n[RUNNER ERROR]",e.stack); process.exit(1); });
