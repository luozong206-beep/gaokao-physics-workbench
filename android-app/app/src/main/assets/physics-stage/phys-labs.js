/* Extracted 25+ Interactive Physics Labs (Adapter-driven, decoupled from monolithic HTML UI) */
(function(root){
 "use strict";
 root.createPhysLabs = function(deps){
  const global = root;
  const document = root.document;
  const D = deps.D;
  const E = deps.E;
  const S = deps.S;
  const PhysStore = deps.S;
  global.PhysStore = deps.S;
  const R = deps.R;
  const UI = deps.UI;
  const esc = R.esc;
  const rmt = R.renderMathText;
  const renderView = deps.renderView;
  const toast = deps.toast;
  const App = deps.App;
  const PhysAI = deps.PhysAI;
  const PhysAudio = deps.PhysAudio;
  const PhysDiag = deps.PhysDiag || root.PhysDiag;
  const PhysFlaws = deps.PhysFlaws || [];
  if (!global.PhysFlaws && PhysFlaws.length) global.PhysFlaws = PhysFlaws;
  const SensorLab=(function(){
  let active=false, simMode=false, simTimer=null, buf=[], t0=0;
  let audioActive=false, webAudioCtx=null, webAudioStream=null, webAudioRaf=0;
  let lastAudio={db:-60,hz:0,bins:new Array(16).fill(0),wave:new Array(64).fill(0)};
  let elevMass=50, pendLenCm=40, fallHeightCm=40;

  function stopAll(){
   active=false; simMode=false; audioActive=false;
   clearInterval(simTimer); simTimer=null;
   if(webAudioRaf && typeof cancelAnimationFrame==="function") cancelAnimationFrame(webAudioRaf);
   webAudioRaf=0;
   try{ if(global.PhysNative&&global.PhysNative.stopSensor) global.PhysNative.stopSensor(); }catch(_){}
   try{ if(global.PhysNative&&global.PhysNative.stopAudioMonitor) global.PhysNative.stopAudioMonitor(); }catch(_){}
   try{ global.removeEventListener("devicemotion",onBrowserMotion); }catch(_){}
   try{ global.removeEventListener("deviceorientation",onBrowserOrient); }catch(_){}
   try{ if(webAudioStream) webAudioStream.getTracks().forEach(t=>t.stop()); webAudioStream=null; }catch(_){}
   try{ if(webAudioCtx) webAudioCtx.close(); webAudioCtx=null; }catch(_){}
   updateBtn();
  }

  function updateBtn(){
   const b=document.getElementById("sen-toggle-btn");
   if(b) b.textContent=(active||audioActive)?(simMode?"停止模拟":"停止采集"):"▶ 开启真实传感器";
  }

  function pushSample(tMs,ax,ay,az,gx,gy,gz,linZ){
   if(!active) return;
   if(!t0) t0=tMs;
   const t=(tMs-t0)/1000;
   const amag=Math.sqrt(ax*ax+ay*ay+az*az);
   buf.push({t,ax,ay,az,gx,gy,gz,linZ,amag});
   if(buf.length>180) buf.shift();
   drawCanvas();
   updateMetrics();
  }

  global.__sensorSample=function(t,ax,ay,az,gx,gy,gz,linZ){ pushSample(t,ax,ay,az,gx,gy,gz,linZ); };
  global.__audioSample=function(db,hz,binsJson,waveJson){
   try{
    lastAudio={db:Number(db)||-60,hz:Number(hz)||0,bins:JSON.parse(binsJson||"[]"),wave:JSON.parse(waveJson||"[]")};
    drawAudioCanvas();
    updateMetrics();
   }catch(_){}
  };
  global.__audioPerm=function(ok){
   if(ok){ toast("麦克风已授权，正在启动声学分析…"); startReal(); }
   else toast("未授予麦克风权限，可使用上方「模拟标准音测试」");
  };
  global.__sensorPaused=function(){
   if(!simMode){ active=false; audioActive=false; updateBtn(); }
  };

  function onBrowserMotion(e){
   const ag=e.accelerationIncludingGravity||{x:0,y:0,z:9.8};
   const a=e.acceleration||{x:0,y:0,z:0};
   const rr=e.rotationRate||{alpha:0,beta:0,gamma:0};
   pushSample(Date.now(),Number(ag.x)||0,Number(ag.y)||0,Number(ag.z)||9.8,
    (Number(rr.beta)||0)*Math.PI/180,(Number(rr.gamma)||0)*Math.PI/180,(Number(rr.alpha)||0)*Math.PI/180,Number(a.z)||0);
  }
  function onBrowserOrient(e){ /* 仅保底激活 */ }

  function startReal(){
   stopAll();
   buf=[]; t0=0; simMode=false;
   const exp=UI.lab.sensorExp||"elevator";
   if(exp==="acoustic"){
    audioActive=true; updateBtn();
    if(global.PhysNative&&global.PhysNative.startAudioMonitor){
     const ok=global.PhysNative.startAudioMonitor();
     if(!ok){ audioActive=false; updateBtn(); toast("请在系统弹窗允许麦克风权限后再点一次"); }
     return;
    }
    if(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia){
     navigator.mediaDevices.getUserMedia({audio:true}).then(stream=>{
      webAudioStream=stream;
      const AC=global.AudioContext||global.webkitAudioContext;
      webAudioCtx=new AC();
      const src=webAudioCtx.createMediaStreamSource(stream);
      const an=webAudioCtx.createAnalyser(); an.fftSize=2048;
      src.connect(an);
      const td=new Float32Array(an.fftSize), fd=new Uint8Array(an.frequencyBinCount);
      const tick=()=>{
       if(!audioActive) return;
       an.getFloatTimeDomainData(td);
       an.getByteFrequencyData(fd);
       let sum=0; for(let i=0;i<td.length;i++) sum+=td[i]*td[i];
       const rms=Math.sqrt(sum/td.length);
       const db=rms>1e-6?20*Math.log10(rms):-80;
       let maxI=1, maxV=0;
       const sr=webAudioCtx.sampleRate||44100;
       for(let i=2;i<fd.length/2;i++){ if(fd[i]>maxV){ maxV=fd[i]; maxI=i; } }
       const hz=maxV>25?(maxI*sr/an.fftSize):0;
       const bins=[]; for(let b=0;b<16;b++){ bins.push((fd[Math.min(fd.length-1,2+b*6)]||0)/255); }
       const wave=[]; const step=Math.floor(td.length/64);
       for(let w=0;w<64;w++) wave.push(td[w*step]||0);
       lastAudio={db,hz,bins,wave};
       drawAudioCanvas(); updateMetrics();
       if(typeof requestAnimationFrame==="function") webAudioRaf=requestAnimationFrame(tick);
      };
      tick();
     }).catch(()=>{ audioActive=false; updateBtn(); toast("无法访问麦克风，请用下方模拟测试音体验"); });
     return;
    }
    audioActive=false; updateBtn();
    toast("当前环境不支持麦克风实时采集，请用下方「模拟声波测试」");
    return;
   }

   active=true; updateBtn();
   if(global.PhysNative&&global.PhysNative.startSensor){
    const mode=(exp==="pendulum"?"gyro":"accel");
    global.PhysNative.startSensor(mode,35);
    return;
   }
   if(typeof DeviceMotionEvent!=="undefined"){
    if(typeof DeviceMotionEvent.requestPermission==="function"){
     DeviceMotionEvent.requestPermission().then(st=>{
      if(st==="granted") global.addEventListener("devicemotion",onBrowserMotion);
      else { active=false; updateBtn(); toast("未授予动作传感器权限"); }
     }).catch(()=>{ active=false; updateBtn(); });
    }else{
     global.addEventListener("devicemotion",onBrowserMotion);
     toast("已开启网页传感器采集（若桌面无传感器可点「模拟实测波形」）");
    }
   }else{
    active=false; updateBtn();
    toast("当前设备无运动传感器，请点击「模拟实测波形」");
   }
  }

  function startSim(){
   stopAll();
   buf=[]; t0=Date.now(); simMode=true;
   const exp=UI.lab.sensorExp||"elevator";
   if(exp==="acoustic"){
    audioActive=true; updateBtn();
    const freqs=[440, 523.3, 659.3, 880];
    let step=0;
    simTimer=setInterval(()=>{
     if(!audioActive) return;
     step++;
     const f=freqs[Math.floor(step/30)%freqs.length];
     const bins=[];
     for(let b=0;b<16;b++){
      const bf=60*Math.pow(3600/60,(b+0.5)/16);
      const dist=Math.abs(Math.log2(bf/f));
      bins.push(Math.max(0.05,Math.min(1,Math.exp(-dist*dist*12)+Math.random()*0.06)));
     }
     const wave=[];
     for(let i=0;i<64;i++) wave.push(Math.sin(2*Math.PI*f*(i/16000)+step*0.3)*0.65);
     lastAudio={db:-18.4+Math.sin(step*0.2)*1.2,hz:f,bins,wave};
     drawAudioCanvas(); updateMetrics();
    },70);
    return;
   }
   active=true; updateBtn();
   simTimer=setInterval(()=>{
    const now=Date.now();
    const dt=(now-t0)/1000;
    if(exp==="elevator"){
     const cyc=dt%9.0;
     let az=0;
     if(cyc>1.0&&cyc<3.2) az=2.2*Math.sin(Math.PI*(cyc-1.0)/2.2);
     else if(cyc>5.0&&cyc<7.2) az=-2.2*Math.sin(Math.PI*(cyc-5.0)/2.2);
     pushSample(now,0.05,0.05,9.8+az,0,0,0,az);
    }else if(exp==="pendulum"){
     const L=Math.max(0.15,pendLenCm/100);
     const T=2*Math.PI*Math.sqrt(L/9.80), w=2*Math.PI/T;
     const gx=1.4*Math.exp(-dt*0.03)*Math.cos(w*dt);
     pushSample(now,0.2*Math.sin(w*dt),0,9.8,gx,0,0,0);
    }else if(exp==="freefall"){
     const cyc=dt%4.5;
     const tFall=Math.sqrt(2*(fallHeightCm/100)/9.80);
     let az=9.8;
     if(cyc>1.2&&cyc<1.2+tFall) az=0.25+Math.random()*0.2;
     else if(cyc>=1.2+tFall&&cyc<1.2+tFall+0.18) az=24.0;
     pushSample(now,0,0,az,0,0,0,az-9.8);
    }
   },40);
  }

  function analyzePendulum(){
   const crossings=[];
   for(let i=1;i<buf.length;i++){
    if(buf[i-1].gx<0 && buf[i].gx>=0) crossings.push(buf[i].t);
   }
   if(crossings.length<2) return null;
   const periods=[];
   for(let j=1;j<crossings.length;j++){
    const p=crossings[j]-crossings[j-1];
    if(p>0.35&&p<4.5) periods.push(p);
   }
   if(!periods.length) return null;
   const T=periods.reduce((a,b)=>a+b,0)/periods.length;
   const L=pendLenCm/100;
   const g=4*Math.PI*Math.PI*L/(T*T);
   const err=Math.abs(g-9.80)/9.80*100;
   return {T,g,err,n:periods.length};
  }

  function analyzeFreefall(){
   let inFall=false, startT=0, bestDt=0, peakA=0;
   for(let i=0;i<buf.length;i++){
    const s=buf[i];
    if(s.amag>peakA) peakA=s.amag;
    if(!inFall && s.amag<3.0){ inFall=true; startT=s.t; }
    else if(inFall && s.amag>4.5){
     const dt=s.t-startT;
     if(dt>0.08&&dt<1.5) bestDt=dt;
     inFall=false;
    }
   }
   if(!bestDt) return {dt:0,g:0,peakA};
   const h=fallHeightCm/100;
   return {dt:bestDt,g:2*h/(bestDt*bestDt),peakA};
  }

  function drawCanvas(){
   const cv=document.getElementById("sensor-cv"); if(!cv||!cv.getContext) return;
   const cx=cv.getContext("2d"), w=cv.width, h=cv.height;
   cx.clearRect(0,0,w,h);
   const exp=UI.lab.sensorExp||"elevator";
   // 基线
   cx.strokeStyle="rgba(120,130,160,.3)"; cx.lineWidth=1;
   cx.beginPath(); cx.moveTo(0,h/2); cx.lineTo(w,h/2); cx.stroke();
   if(buf.length<2) return;
   cx.strokeStyle="#3730a3"; cx.lineWidth=2.2; cx.beginPath();
   for(let i=0;i<buf.length;i++){
    const x=i/(Math.max(1,buf.length-1))*w;
    let val=0;
    if(exp==="elevator") val=buf[i].linZ/5.0;
    else if(exp==="pendulum") val=buf[i].gx/2.0;
    else val=(buf[i].amag-9.8)/16.0;
    const y=Math.max(8,Math.min(h-8,h/2 - val*(h*0.42)));
    if(i===0) cx.moveTo(x,y); else cx.lineTo(x,y);
   }
   cx.stroke();
  }

  function drawAudioCanvas(){
   const cv=document.getElementById("sensor-cv"); if(!cv||!cv.getContext) return;
   const cx=cv.getContext("2d"), w=cv.width, h=cv.height;
   cx.clearRect(0,0,w,h);
   const half=h*0.45;
   // 上半：时域波形
   cx.strokeStyle="#3730a3"; cx.lineWidth=1.8; cx.beginPath();
   const wave=lastAudio.wave||[];
   for(let i=0;i<wave.length;i++){
    const x=i/(Math.max(1,wave.length-1))*w;
    const y=half*0.5 - (Number(wave[i])||0)*(half*0.42);
    if(i===0) cx.moveTo(x,y); else cx.lineTo(x,y);
   }
   cx.stroke();
   // 下半：16 段频谱条
   const bins=lastAudio.bins||[];
   const bw=w/Math.max(1,bins.length);
   for(let b=0;b<bins.length;b++){
    const bh=Math.max(2,(Number(bins[b])||0)*(h-half-12));
    cx.fillStyle="#b45309";
    cx.fillRect(b*bw+2, h-bh-4, Math.max(4,bw-4), bh);
   }
  }

  function updateMetrics(){
   const el=document.getElementById("sensor-metrics"); if(!el) return;
   const exp=UI.lab.sensorExp||"elevator";
   if(exp==="elevator"){
    const last=buf[buf.length-1]||{linZ:0};
    const a=last.linZ;
    const N=Math.max(0,elevMass*(9.8+a));
    const st=a>0.4?"超重":(a<-0.4?"失重":"平稳");
    const maxN=buf.length?Math.max.apply(null,buf.map(s=>elevMass*(9.8+s.linZ))):elevMass*9.8;
    const minN=buf.length?Math.min.apply(null,buf.map(s=>elevMass*(9.8+s.linZ))):elevMass*9.8;
    el.innerHTML='<div class="stat-chip"><b>'+(a>=0?"+":"")+a.toFixed(2)+' m/s²</b><span>净加速度</span></div>'+
     '<div class="stat-chip"><b>'+Math.round(N)+' N</b><span>视重 ('+st+')</span></div>'+
     '<div class="stat-chip"><b>'+Math.round(maxN)+' / '+Math.round(minN)+' N</b><span>峰值超重/失重</span></div>';
   }else if(exp==="pendulum"){
    const res=analyzePendulum();
    el.innerHTML='<div class="stat-chip"><b>'+(res?res.T.toFixed(3)+" s":"等待周期…")+'</b><span>周期 T'+(res?" ("+res.n+"次)":"")+'</span></div>'+
     '<div class="stat-chip"><b>'+(res?res.g.toFixed(2)+" m/s²":"—")+'</b><span>实测 g</span></div>'+
     '<div class="stat-chip"><b>'+(res?res.err.toFixed(1)+"%":"—")+'</b><span>相对误差</span></div>';
   }else if(exp==="freefall"){
    const res=analyzeFreefall();
    el.innerHTML='<div class="stat-chip"><b>'+(res.dt?res.dt.toFixed(3)+" s":"等待释放…")+'</b><span>下落时间 Δt</span></div>'+
     '<div class="stat-chip"><b>'+(res.g?res.g.toFixed(2)+" m/s²":"—")+'</b><span>由 2h÷Δt² 算 g</span></div>'+
     '<div class="stat-chip"><b>'+res.peakA.toFixed(1)+' m/s²</b><span>峰值冲击</span></div>';
   }else{
    const lam=lastAudio.hz>10?(340/lastAudio.hz).toFixed(2)+" m":"—";
    el.innerHTML='<div class="stat-chip"><b>'+(lastAudio.hz>10?lastAudio.hz.toFixed(1)+" Hz":"—")+'</b><span>主频 f</span></div>'+
     '<div class="stat-chip"><b>'+lastAudio.db.toFixed(1)+' dB</b><span>相对声强</span></div>'+
     '<div class="stat-chip"><b>'+lam+'</b><span>声波波长 λ</span></div>';
   }
  }

  function saveReport(){
   const exp=UI.lab.sensorExp||"elevator";
   const met=document.getElementById("sensor-metrics");
   const tx=(met?met.textContent:"").replace(/\s+/g," ").slice(0,120);
   PhysStore.addLabLog({kind:"sensor",title:"传感器实验 · "+exp,summary:tx||"完成采集"});
   toast("实验记录已保存");
  }

  function setExp(id){ stopAll(); UI.lab.sensorExp=id; renderView("none"); }
  function setParam(k,v){
   const pv=document.getElementById("sen-pv");
   if(k==="m"){ elevMass=Math.max(20,Math.min(120,Number(v)||50)); if(pv) pv.textContent=elevMass+" kg"; }
   if(k==="L"){ pendLenCm=Math.max(15,Math.min(150,Number(v)||40)); if(pv) pv.textContent=pendLenCm+" cm"; }
   if(k==="h"){ fallHeightCm=Math.max(15,Math.min(150,Number(v)||40)); if(pv) pv.textContent=fallHeightCm+" cm"; }
   updateMetrics();
  }

  function render(){
   const exp=UI.lab.sensorExp||"elevator";
   const tabs=[["elevator","电梯超重失重"],["pendulum","单摆测 g"],["freefall","自由落体"],["acoustic","声波频谱"]];
   const desc={
    elevator:"对应题 S014：坐电梯或垂直上下平动手机，实时测净加速度 a 与体重计视重 N=m(g+a)。",
    pendulum:"绕水平轴轻晃手机模拟单摆（或挂绳微幅摆动），自动检测过零周期 T 并推算 g=4π²L÷T²。",
    freefall:"请在厚软垫上方轻放！自动捕捉失重悬空区间 Δt（|a|<3 m/s²）并反推 g=2h÷Δt²。",
    acoustic:"实时采集麦克风声波时域波形与频谱，测出主频 f（Hz）并估算波长 λ=340÷f。"
   }[exp];
   const paramHtml=exp==="elevator"
    ? '<div class="anim-sl-row"><label>质量 m</label><input type="range" min="30" max="100" step="5" value="'+elevMass+'" oninput="PhysLabs.sensorParam(\'m\',this.value)"><span id="sen-pv">'+elevMass+' kg</span></div>'
    : exp==="pendulum"
    ? '<div class="anim-sl-row"><label>摆长 L</label><input type="range" min="20" max="120" step="5" value="'+pendLenCm+'" oninput="PhysLabs.sensorParam(\'L\',this.value)"><span id="sen-pv">'+pendLenCm+' cm</span></div>'
    : exp==="freefall"
    ? '<div class="anim-sl-row"><label>释放高度 h</label><input type="range" min="20" max="100" step="5" value="'+fallHeightCm+'" oninput="PhysLabs.sensorParam(\'h\',this.value)"><span id="sen-pv">'+fallHeightCm+' cm</span></div>'
    : '<div class="mini-note">试着吹口哨、拍手，或点「模拟信号」观察 440~880 Hz 频率峰值变化。</div>';

   return '<div class="seg">'+tabs.map(t=>'<button class="'+(exp===t[0]?"on":"")+'" onclick="PhysLabs.sensorExp(\''+t[0]+'\')">'+t[1]+'</button>').join("")+'</div>'+
    '<div class="card"><div class="card-title"><span>手机物理传感器实验室</span><span class="tag pri">真机传感 + 仿真</span></div>'+
    '<div class="mini-note" style="margin-bottom:9px">'+desc+'</div>'+
    '<canvas id="sensor-cv" class="lab-cv" width="340" height="170"></canvas>'+
    '<div class="stat-row" id="sensor-metrics"><div class="stat-chip"><b>就绪</b><span>点击下方按钮开始</span></div></div>'+
    '<div style="margin-top:8px">'+paramHtml+'</div>'+
    '<div class="btn-row" style="margin-top:10px">'+
     '<button class="btn primary" id="sen-toggle-btn" onclick="PhysLabs.sensorToggleReal()">▶ 开启真实传感器</button>'+
     '<button class="btn" onclick="PhysLabs.sensorSim()">模拟实测波形</button>'+
     '<button class="btn ghost" onclick="PhysLabs.sensorSave()">记录本次数据</button>'+
    '</div></div>';
  }

  function toggleReal(){ if(active||audioActive) stopAll(); else startReal(); }
  return {render,setExp,setParam,toggleReal,startSim,stopAll,saveReport};
 })();

 /* ==================== 3. 受力分析画图判分实验室 ==================== */
 const FbdLab=(function(){
  const FORCES=[
   {id:"G",name:"重力 G",color:"#c02643",trap:false},
   {id:"N",name:"支持力 N",color:"#15803d",trap:false},
   {id:"f",name:"摩擦力 f",color:"#b45309",trap:false},
   {id:"F",name:"推/拉力 F",color:"#3730a3",trap:false},
   {id:"Fa",name:"安培力 F安",color:"#7c3aed",trap:false},
   {id:"slide",name:"下滑力(陷阱)",color:"#6b7288",trap:true},
   {id:"centri",name:"向心力(陷阱)",color:"#6b7288",trap:true}
  ];
  // 角度约定：SVG 屏幕坐标，0°=向右，90°=向下，180°=向左，270°=向上
  const SCENES=[
   {id:"fbd_slope_rest",kp:"B1U3SX3K1",title:"静止在 30° 粗糙斜面上的物块",cx:160,cy:115,
    bg:'<polygon points="40,185 280,185 280,50" fill="var(--card)" stroke="var(--muted)" stroke-width="1.6"/><g transform="translate(160,115) rotate(-30)"><rect x="-18" y="-12" width="36" height="24" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/></g>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:240,desc:"垂直斜面向上"},{id:"f",deg:330,desc:"沿斜面向上（静摩擦）"}]},
   {id:"fbd_slope_down",kp:"B1U3S1K2",title:"沿 30° 粗糙斜面加速下滑的物块",cx:160,cy:115,
    bg:'<polygon points="40,185 280,185 280,50" fill="var(--card)" stroke="var(--muted)" stroke-width="1.6"/><g transform="translate(160,115) rotate(-30)"><rect x="-18" y="-12" width="36" height="24" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/></g>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:240,desc:"垂直斜面向上"},{id:"f",deg:330,desc:"沿斜面向上（阻碍下滑）"}]},
   {id:"fbd_slope_smooth",kp:"B1U4S1K1",title:"沿 30° 光滑斜面下滑的物块",cx:160,cy:115,
    bg:'<polygon points="40,185 280,185 280,50" fill="var(--card)" stroke="var(--muted)" stroke-width="1.6"/><g transform="translate(160,115) rotate(-30)"><rect x="-18" y="-12" width="36" height="24" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/></g>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:240,desc:"垂直斜面向上"}]},
   {id:"fbd_belt",kp:"B1U3S1K2",title:"刚放上向右运行水平传送带的物块",cx:160,cy:115,
    bg:'<rect x="30" y="132" width="260" height="22" rx="11" fill="var(--card)" stroke="var(--muted)" stroke-width="1.5"/><rect x="142" y="102" width="36" height="28" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:270,desc:"竖直向上"},{id:"f",deg:0,desc:"水平向右（提供加速动力）"}]},
   {id:"fbd_table_pull",kp:"B1U3SX3K3",title:"水平向右拉 F 但仍静止在桌面上的物块",cx:160,cy:115,
    bg:'<line x1="30" y1="132" x2="290" y2="132" stroke="var(--muted)" stroke-width="2"/><rect x="140" y="100" width="40" height="30" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:270,desc:"竖直向上"},{id:"F",deg:0,desc:"水平向右"},{id:"f",deg:180,desc:"水平向左（静摩擦=F）"}]},
   {id:"fbd_wall_press",kp:"B1U3SX3KD1",title:"被水平压力 F 紧压在右侧竖直墙上静止",cx:160,cy:115,
    bg:'<rect x="180" y="40" width="22" height="150" fill="var(--card)" stroke="var(--muted)" stroke-width="1.6"/><rect x="144" y="98" width="34" height="34" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"F",deg:0,desc:"水平向右（外加压墙力）"},{id:"N",deg:180,desc:"水平向左（墙对物块弹力）"},{id:"f",deg:270,desc:"竖直向上（静摩擦平衡重力）"}]},
   {id:"fbd_bridge",kp:"B2U2S1K2",title:"汽车通过凸形拱桥最高点（未腾空）",cx:160,cy:100,
    bg:'<path d="M40 165 A140 140 0 0 1 280 165" fill="none" stroke="var(--muted)" stroke-width="2.5"/><rect x="140" y="88" width="40" height="22" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:270,desc:"竖直向上（G > N）"}]},
   {id:"fbd_loop_top",kp:"B2U2SX2K2",title:"小球恰好通过光滑竖直圆轨道最高点",cx:160,cy:76,
    bg:'<circle cx="160" cy="126" r="56" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 3"/><circle cx="160" cy="76" r="11" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下（临界时 N=0，切勿画向心力！）"}]},
   {id:"fbd_ampere_rail",kp:"X2U1S1K1",title:"水平导轨上向右滑行且切割磁感线（B向里）",cx:160,cy:115,
    bg:'<line x1="30" y1="132" x2="290" y2="132" stroke="var(--muted)" stroke-width="2"/><text x="70" y="70" font-size="14" fill="var(--muted)">× × × B向里</text><rect x="144" y="100" width="32" height="30" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>',
    req:[{id:"G",deg:90,desc:"竖直向下"},{id:"N",deg:270,desc:"竖直向上"},{id:"Fa",deg:180,desc:"水平向左（阻碍向右运动）"}]}
  ];

  let idx=0, activeForce="G", drawn=[], result=null, dragging=false;

  function angDiff(a,b){
   let d=Math.abs(((a-b)%360+540)%360-180);
   return d;
  }

  function setScene(i){ idx=(i+SCENES.length)%SCENES.length; drawn=[]; result=null; renderView("none"); }
  function selectByQid(qid){
   const map={S001:2,S003:6,S004:3,S013:4,S014:6,S018:7,S022:2,R021:0,S028:8};
   idx=(map[qid]!==undefined)?map[qid]:0;
   drawn=[]; result=null;
  }
  function setForce(fid){ activeForce=fid; result=null; updateOverlay(); renderToolbar(); }
  function clearArrows(){ drawn=[]; result=null; updateOverlay(); }
  function setQuickDir(deg){
   const existing=drawn.find(x=>x.id===activeForce);
   if(existing) existing.deg=deg;
   else drawn.push({id:activeForce,deg:deg});
   result=null; updateOverlay();
  }

  function bindDrag(){
   const svg=document.getElementById("fbd-svg");
   if(!svg||svg.__fbdBound) return;
   svg.__fbdBound=true;
   const sc=()=>SCENES[idx];
   const toSvg=ev=>{
    const r=svg.getBoundingClientRect?svg.getBoundingClientRect():{left:0,top:0,width:320,height:220};
    return [(ev.clientX-r.left)*(320/(r.width||320)), (ev.clientY-r.top)*(220/(r.height||220))];
   };
   const applyPt=ev=>{
    const p=toSvg(ev), s=sc();
    const dx=p[0]-s.cx, dy=p[1]-s.cy;
    if(dx*dx+dy*dy<64) return;
    let deg=Math.round((Math.atan2(dy,dx)*180/Math.PI+360)%360);
    // 吸附到 15° 刻度，方便手机手指精准对齐
    deg=Math.round(deg/15)*15%360;
    const ex=drawn.find(x=>x.id===activeForce);
    if(ex) ex.deg=deg; else drawn.push({id:activeForce,deg:deg});
    result=null; updateOverlay();
   };
   svg.addEventListener("pointerdown",ev=>{ dragging=true; if(svg.setPointerCapture) try{svg.setPointerCapture(ev.pointerId);}catch(_){} applyPt(ev); });
   svg.addEventListener("pointermove",ev=>{ if(dragging){ ev.preventDefault(); applyPt(ev); } });
   const end=()=>{ dragging=false; };
   svg.addEventListener("pointerup",end); svg.addEventListener("pointercancel",end);
  }

  function updateOverlay(){
   const g=document.getElementById("fbd-arrows"); if(!g) return;
   const sc=SCENES[idx], L=54;
   let h="";
   drawn.forEach(a=>{
    const f=FORCES.find(x=>x.id===a.id)||{name:a.id,color:"#3730a3"};
    const rad=a.deg*Math.PI/180, x2=sc.cx+L*Math.cos(rad), y2=sc.cy+L*Math.sin(rad);
    const tx=sc.cx+(L+12)*Math.cos(rad), ty=sc.cy+(L+12)*Math.sin(rad);
    h+='<line x1="'+sc.cx+'" y1="'+sc.cy+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="'+f.color+'" stroke-width="2.8" marker-end="url(#fbd-ar-'+(f.trap?"trap":f.id)+')"/>';
    h+='<text x="'+tx.toFixed(1)+'" y="'+ty.toFixed(1)+'" font-size="11" font-weight="700" fill="'+f.color+'" text-anchor="middle">'+f.id+'</text>';
   });
   if(result){
    sc.req.forEach(r=>{
     const rad=r.deg*Math.PI/180, x2=sc.cx+(L+6)*Math.cos(rad), y2=sc.cy+(L+6)*Math.sin(rad);
     h+='<line x1="'+sc.cx+'" y1="'+sc.cy+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="#15803d" stroke-width="1.8" stroke-dasharray="4 3" opacity=".85"/>';
    });
   }
   g.innerHTML=h;
   const fb=document.getElementById("fbd-feedback");
   if(fb) fb.innerHTML=result?result.html:"";
  }

  function renderToolbar(){
   const bar=document.getElementById("fbd-palette"); if(!bar) return;
   bar.innerHTML=FORCES.map(f=>'<button class="fbd-chip '+(f.trap?"trap ":"")+(activeForce===f.id?"on":"")+'" onclick="PhysLabs.fbdForce(\''+f.id+'\')">'+f.name+'</button>').join("");
  }

  function grade(){
   const sc=SCENES[idx];
   if(!drawn.length){ toast("先在图中拖动或点选方向画出受力箭头"); return; }
   const issues=[]; let pts=0;
   const traps=drawn.filter(a=>a.id==="slide"||a.id==="centri");
   traps.forEach(t=>{
    if(t.id==="slide") issues.push("多画了「下滑力」：下滑力不是独立力，而是重力沿斜面的分力！");
    if(t.id==="centri") issues.push("多画了「向心力」：向心力是效果力，只能由重力/弹力/摩擦力充当，不能单独画出！");
   });
   const reqIds={};
   sc.req.forEach(r=>{
    reqIds[r.id]=r;
    const d=drawn.find(x=>x.id===r.id);
    if(!d){ issues.push("漏画了「"+r.id+"」（"+r.desc+"）"); return; }
    const diff=angDiff(d.deg,r.deg);
    if(diff<=25){ pts++; }
    else issues.push("「"+r.id+"」方向偏了 "+Math.round(diff)+"°（正确方向："+r.desc+"）");
   });
   drawn.forEach(d=>{
    if(!d.id.match(/slide|centri/) && !reqIds[d.id]) issues.push("多画了不存在的「"+d.id+"」");
   });
   const rawScore=Math.max(0,Math.round((pts/Math.max(1,sc.req.length))*100 - traps.length*25 - drawn.filter(d=>!reqIds[d.id]&&!d.id.match(/slide|centri/)).length*15));
   PhysStore.recordFbd(sc.id,rawScore);
   const qMock={id:"FBD_"+sc.id,k:[sc.kp]};
   PhysStore.recordAttempt(qMock,{ms:25000,confidence:"sure"},rawScore>=85,rawScore>=85?"":"概念不清",rawScore/100);
   result={score:rawScore, html:'<div class="reveal-panel '+(rawScore>=85?"ok":"err")+'">'+
    '<b>得分：'+rawScore+' 分</b>（绿虚线为标准受力方向）'+
    (issues.length?'<div style="margin-top:6px;line-height:1.65">'+issues.map(x=>'<div>'+x+'</div>').join("")+'</div>':'<div style="margin-top:5px">受力完全准确，没有漏力、多力或错向！</div>')+
    '</div>'};
   updateOverlay();
  }

  function render(){
   const sc=SCENES[idx];
   const doneMap=(PhysStore.getStateSync()||{}).fbdDone||{};
   const doneCount=Object.keys(doneMap).length;
   setTimeout(bindDrag,0);
   setTimeout(updateOverlay,0);
   return (UI.sessionSaved?'<div style="margin-bottom:8px"><button class="btn sm primary" style="width:100%" onclick="App.navBack()">← 返回刚才的答题继续作答</button></div>':'')+
    '<div class="card"><div class="card-title"><span>受力分析画图判分</span><span class="tag pri">已完成 '+doneCount+'/'+SCENES.length+'</span></div>'+
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">'+
     '<button class="btn sm" onclick="PhysLabs.fbdScene('+(idx-1)+')">‹ 上一场景</button>'+
     '<b style="font-size:13px;text-align:center;flex:1">'+(idx+1)+'. '+sc.title+'</b>'+
     '<button class="btn sm" onclick="PhysLabs.fbdScene('+(idx+1)+')">下一场景 ›</button>'+
    '</div>'+
    '<div class="mini-note" style="margin-bottom:6px">① 先选下方力的名称 ② 在物体中心按住往受力方向拖动（或点方向快捷按钮）</div>'+
    '<div id="fbd-palette" class="fbd-palette">'+FORCES.map(f=>'<button class="fbd-chip '+(f.trap?"trap ":"")+(activeForce===f.id?"on":"")+'" onclick="PhysLabs.fbdForce(\''+f.id+'\')">'+f.name+'</button>').join("")+'</div>'+
    '<svg id="fbd-svg" class="fbd-stage" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg"><defs>'+
     '<marker id="fbd-ar-G" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#c02643"/></marker>'+
     '<marker id="fbd-ar-N" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#15803d"/></marker>'+
     '<marker id="fbd-ar-f" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#b45309"/></marker>'+
     '<marker id="fbd-ar-F" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#3730a3"/></marker>'+
     '<marker id="fbd-ar-Fa" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#7c3aed"/></marker>'+
     '<marker id="fbd-ar-trap" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#6b7288"/></marker>'+
    '</defs>'+sc.bg+'<circle cx="'+sc.cx+'" cy="'+sc.cy+'" r="4" fill="var(--fg)"/><g id="fbd-arrows"></g></svg>'+
    '<div style="display:flex;gap:5px;justify-content:center;flex-wrap:wrap;margin-top:8px">'+
     [[270,"↑上"],[90,"↓下"],[180,"←左"],[0,"→右"],[240,"↖垂斜上"],[330,"↗沿斜上"],[150,"↙沿斜下"]].map(d=>'<button class="btn sm ghost" style="min-height:32px;padding:3px 8px" onclick="PhysLabs.fbdDir('+d[0]+')">'+d[1]+'</button>').join("")+
    '</div>'+
    '<div class="btn-row" style="margin-top:10px">'+
     '<button class="btn primary" onclick="PhysLabs.fbdGrade()">✓ 提交受力判定</button>'+
     '<button class="btn ghost" onclick="PhysLabs.fbdClear()">清空重画</button>'+
    '</div>'+
    '<div id="fbd-feedback"></div></div>';
  }

  return {render,setScene,selectByQid,setForce,setQuickDir,clearArrows,grade};
 })();

 /* ==================== 4. 实验数据处理与误差模拟 ==================== */
 const ExpSimLab=(function(){
  let seed=101;
  let sw={unbal:false,overbal:false,heavy:false,innerConn:false,missR:false};
  function nextSeed(){ seed=(seed*1664525+1013904223)>>>0; return seed; }
  function setSim(k){ UI.lab.expSimId=k; renderView("none"); }
  function toggleSw(k){
   sw[k]=!sw[k];
   if(k==="unbal" && sw.unbal) sw.overbal=false;
   if(k==="overbal" && sw.overbal) sw.unbal=false;
   renderView("none");
  }
  function regen(){ nextSeed(); renderView("none"); }

  function tapeData(){
   const aTrue=1.6 + (seed%7)*0.3, T=0.1;
   const xs=[];
   for(let i=0;i<6;i++){
    const jitter=((seed*(i+3)%17)-8)*0.015;
    const cm=(1.8 + aTrue*100*T*T*(i+0.5))*1.0 + jitter;
    xs.push(Number(cm.toFixed(2)));
   }
   const dx=((xs[3]+xs[4]+xs[5])-(xs[0]+xs[1]+xs[2]))/100;
   const aCalc=dx/(9*T*T);
   return {T,xs,dx,aCalc};
  }

  function checkTape(){
   const d=tapeData();
   const inp=Number((document.getElementById("expsim-ans")||{}).value);
   const out=document.getElementById("expsim-fb"); if(!out) return;
   if(!isFinite(inp)||inp<=0){ out.innerHTML='<div class="reveal-panel err">请输入你用逐差法算出的加速度数值（m/s²）</div>'; return; }
   const err=Math.abs(inp-d.aCalc)/d.aCalc*100;
   out.innerHTML='<div class="reveal-panel '+(err<=5?"ok":"err")+'">'+
    (err<=5?'计算准确！':'误差 '+err.toFixed(1)+'%：')+
    ' 逐差 Δx = ('+d.xs[3]+'+'+d.xs[4]+'+'+d.xs[5]+')−('+d.xs[0]+'+'+d.xs[1]+'+'+d.xs[2]+') = '+(d.dx*100).toFixed(2)+' cm；'+
    'a = Δx ÷ (9T²) = <b>'+d.aCalc.toFixed(2)+' m/s²</b>（你的回答：'+inp.toFixed(2)+' m/s²）。</div>';
  }

  function checkSlope(){
   const inp=Number((document.getElementById("expsim-ans")||{}).value);
   const out=document.getElementById("expsim-fb"); if(!out) return;
   const sim=UI.lab.expSimId;
   if(sim==="af_curve"){
    const Mtrue=0.40;
    const ok=Math.abs(inp-Mtrue)<=0.04;
    out.innerHTML='<div class="reveal-panel '+(ok?"ok":"err")+'">'+(ok?'读图准确！':'提示：')+' a−F 图像线性段斜率 k = 1÷M，本实验小车真值质量 M = 0.40 kg（若勾「不满足 m≪M」，F 越大曲线向下弯曲斜率变小，表明整体分母 M+m 变大）。</div>';
   }else if(sim==="ui_power"){
    const E=1.50, r=0.50, RV=12.0, RA=0.35;
    const Emeas=sw.innerConn?E:(E/(1+r/RV));
    const rMeas=sw.innerConn?(r+RA):(r/(1+r/RV));
    out.innerHTML='<div class="reveal-panel ok">拟合结果（与上方曲线一致）：E_测 = '+Emeas.toFixed(2)+' V，r_测 = '+rMeas.toFixed(2)+' Ω（真值 E=1.50 V，r=0.50 Ω）。'+
     (sw.innerConn?'（电流表相对电源内接：E_测 准确，但 r_测 = r + R_A 偏大！）':'（电流表相对电源外接：受电压表分流影响，E_测 = E÷(1+r÷R_V) 偏小，r_测 = r∥R_V 偏小！）')+'</div>';
   }
  }

  function renderPlot(kind){
   let pts=[], idealPts=[], note="", xLabel="", yLabel="", dataNote="";
   if(kind==="af_curve"){
    xLabel="F / N"; yLabel="a / (m·s⁻²)";
    const M=0.40, F0=sw.unbal?0.18:(sw.overbal?-0.16:0);
    for(let i=0;i<6;i++){
     const F=0.2+i*0.2;
     let a=(F-F0)/(M+(sw.heavy?(F/10):0));
     a=Math.max(0,a);
     pts.push([F,a]);
     idealPts.push([F,F/M]);
    }
    dataNote="参考读数（线性段）：F=0.40 N 时 a="+pts[1][1].toFixed(2)+" m/s²，F=0.80 N 时 a="+pts[3][1].toFixed(2)+" m/s²（斜率 k = Δa÷ΔF = 1÷M）。";
    note=(sw.unbal?"未平衡摩擦力 → 图像交于 F 轴正半轴（F>0 时 a 仍为 0）":"")+(sw.overbal?"平衡过度 → 图像交于 a 轴正半轴（F=0 时已有加速度）":"")+(sw.heavy?" · m 不再远小于 M → 后端向下弯曲！":"");
   }else if(kind==="ui_power"){
    xLabel="I / A"; yLabel="U / V";
    const E=1.50, r=0.50, RV=12.0, RA=0.35;
    for(let i=0;i<6;i++){
     const I=0.1+i*0.1;
     const U=sw.innerConn?(E-I*(r+RA)):((E-I*r)/(1+r/RV));
     pts.push([I,U]);
     idealPts.push([I,E-I*r]);
    }
    dataNote="参考读数：I=0.10 A 时 U="+pts[0][1].toFixed(2)+" V，I=0.50 A 时 U="+pts[4][1].toFixed(2)+" V。";
    note=sw.innerConn?"电流表内接：纵截距 E 准（1.50 V），斜率 r_测 = r+R_A = 0.85 Ω 偏大":"电流表外接：电压表分流使 E_测 = 1.44 V < 1.50 V，r_测 = 0.48 Ω < 0.50 Ω";
   }else{
    xLabel="L / m"; yLabel="T² / s²";
    const Lvals=[0.4,0.5,0.6,0.7,0.8,0.9];
    const dr=sw.missR?0.05:0;
    Lvals.forEach(L=>{
     const T2=4*Math.PI*Math.PI*(L+dr)/9.8;
     pts.push([L,T2]); idealPts.push([L,4*Math.PI*Math.PI*L/9.8]);
    });
    dataNote="参考读数：L=0.40 m 时 T²="+pts[0][1].toFixed(2)+" s²，L=0.90 m 时 T²="+pts[5][1].toFixed(2)+" s²（斜率 k = 4π²÷g ≈ 4.03）。";
    note=sw.missR?"漏加摆球半径：图像左移出现正纵截距，但斜率 k 不变，算出的 g 依然准确！":"标准 T²−L 图像过原点，斜率 k = 4π² ÷ g。";
   }
   const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]).concat(idealPts.map(p=>p[1]));
   const xMax=Math.max.apply(null,xs)*1.12, yMax=Math.max.apply(null,ys)*1.15;
   const sx=x=>46+x/xMax*246, sy=y=>154-y/yMax*116;
   const pLine=pts.map(p=>sx(p[0]).toFixed(1)+","+sy(p[1]).toFixed(1)).join(" ");
   const iLine=idealPts.map(p=>sx(p[0]).toFixed(1)+","+sy(p[1]).toFixed(1)).join(" ");
   let grid="";
   for(let g=1;g<=3;g++){
    const xv=xMax*g/3, yv=yMax*g/3;
    const gx=sx(xv).toFixed(1), gy=sy(yv).toFixed(1);
    grid+='<line x1="'+gx+'" y1="154" x2="'+gx+'" y2="158" stroke="var(--muted)" stroke-width="1"/><text x="'+gx+'" y="170" font-size="9.5" fill="var(--muted)" text-anchor="middle">'+xv.toFixed(2)+'</text>';
    grid+='<line x1="42" y1="'+gy+'" x2="46" y2="'+gy+'" stroke="var(--muted)" stroke-width="1"/><text x="39" y="'+(Number(gy)+3).toFixed(1)+'" font-size="9.5" fill="var(--muted)" text-anchor="end">'+yv.toFixed(2)+'</text>';
   }
   return '<svg viewBox="0 0 320 185" style="width:100%;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'+
    '<line x1="46" y1="154" x2="300" y2="154" stroke="var(--muted)" stroke-width="1.3"/>'+
    '<line x1="46" y1="154" x2="46" y2="24" stroke="var(--muted)" stroke-width="1.3"/>'+
    grid+
    '<text x="38" y="167" font-size="9.5" fill="var(--muted)" text-anchor="end">0</text>'+
    '<text x="298" y="148" font-size="10" font-weight="700" fill="var(--fg)" text-anchor="end">'+xLabel+'</text>'+
    '<text x="50" y="20" font-size="10" font-weight="700" fill="var(--fg)">'+yLabel+'</text>'+
    '<polyline points="'+iLine+'" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="4 3"/>'+
    '<polyline points="'+pLine+'" fill="none" stroke="var(--primary)" stroke-width="2.2"/>'+
    pts.map(p=>'<circle cx="'+sx(p[0]).toFixed(1)+'" cy="'+sy(p[1]).toFixed(1)+'" r="4" fill="var(--err)"/>').join("")+
    '<text x="195" y="20" font-size="10" fill="var(--muted)">虚线：理想 · 实线：实测</text>'+
    '</svg><div class="mini-note" style="margin-top:5px">'+dataNote+'</div><div class="mini-note">'+(note||"当前处于理想对照状态，请拨动下方误差开关观察曲线变化")+'</div>';
  }

  function render(){
   const sim=UI.lab.expSimId||"tape_diff";
   const tabs=[["tape_diff","纸带逐差法"],["af_curve","a-F 系统误差"],["ui_power","测 E 与 r"],["pend_t2l","T²-L 图像"]];
   let body="";
   if(sim==="tape_diff"){
    const d=tapeData();
    body='<div class="mini-note">已知打点周期 T=0.1 s（每 5 个点取一计数点），相邻计数点间距如下（cm）：</div>'+
     '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:9px 0">'+
     d.xs.map((v,i)=>'<div class="stat-chip"><b>'+v+' cm</b><span>x'+(i+1)+'</span></div>').join("")+'</div>'+
     '<div style="display:flex;gap:8px;align-items:center"><input type="number" step="0.01" id="expsim-ans" placeholder="算出 a (m/s²)，保留2位小数"><button class="btn primary" style="flex-shrink:0" onclick="PhysLabs.expCheckTape()">验证计算</button></div>'+
     '<div class="btn-row" style="margin-top:8px"><button class="btn sm ghost" onclick="PhysLabs.expRegen()">换一组实验数据</button></div>';
   }else if(sim==="af_curve"){
    body=renderPlot("af_curve")+
     '<div class="rubric-chips" style="margin-top:8px">'+
      '<span class="rubric-chip '+(sw.unbal?"on":"")+'" onclick="PhysLabs.expSw(\'unbal\')">未平衡摩擦力</span>'+
      '<span class="rubric-chip '+(sw.overbal?"on":"")+'" onclick="PhysLabs.expSw(\'overbal\')">平衡过度</span>'+
      '<span class="rubric-chip '+(sw.heavy?"on":"")+'" onclick="PhysLabs.expSw(\'heavy\')">不满足 m≪M</span>'+
     '</div>'+
     '<div style="display:flex;gap:8px;align-items:center;margin-top:9px"><input type="number" step="0.01" id="expsim-ans" placeholder="估算小车质量 M (kg)"><button class="btn primary" style="flex-shrink:0" onclick="PhysLabs.expCheckSlope()">核对质量</button></div>';
   }else if(sim==="ui_power"){
    var sch='<svg viewBox="0 0 360 122" style="width:100%;height:auto;background:var(--card-alt);border:1px solid var(--border);border-radius:10px;margin-bottom:8px">'
     +'<text x="14" y="16" font-size="10" font-weight="700" fill="var(--primary)">'+(sw.innerConn?'电流表相对电源内接（V 测 E−I(r+R_A)）':'电流表相对电源外接（V 测路端电压，存在 I_V 分流）')+'</text>'
     +'<rect x="44" y="28" width="96" height="58" rx="4" fill="none" stroke="var(--primary)" stroke-width="1.2" stroke-dasharray="4 3"/>'
     +'<text x="66" y="81" font-size="8.2" fill="var(--primary)">E=1.50V, r=0.50Ω</text>'
     +'<line x1="60" y1="54" x2="80" y2="54" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="80" y1="40" x2="80" y2="68" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="89" y1="46" x2="89" y2="62" stroke="var(--fg)" stroke-width="3"/>'
     +'<line x1="89" y1="54" x2="132" y2="54" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="112" y1="54" x2="112" y2="48" stroke="none"/>'
     +'<rect x="104" y="48" width="22" height="12" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5"/>'
     +'<text x="115" y="57" text-anchor="middle" font-size="8.5" fill="var(--fg)">r</text>'
     +'<line x1="60" y1="54" x2="60" y2="104" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="60" y1="104" x2="130" y2="104" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="158" y1="104" x2="310" y2="104" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="130" y1="104" x2="156" y2="104" stroke="var(--primary)" stroke-width="2"/><circle cx="130" cy="104" r="2.2" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/><circle cx="158" cy="104" r="2.2" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/><text x="144" y="96" font-size="9" text-anchor="middle" fill="var(--muted)">S</text>'
     +(sw.innerConn
      // 内接：(A) 在虚线左端内部/串联主干内、位于 (V) 节点内侧 -> V 接在 x=204 之后
      ? ('<line x1="132" y1="54" x2="160" y2="54" stroke="var(--fg)" stroke-width="1.8"/><circle cx="172" cy="54" r="12" fill="var(--card)" stroke="var(--warn)" stroke-width="1.9"/><text x="172" y="58" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--warn)">A</text><line x1="184" y1="54" x2="220" y2="54" stroke="var(--fg)" stroke-width="1.8"/><circle cx="204" cy="54" r="3" fill="var(--fg)"/><circle cx="204" cy="104" r="3" fill="var(--fg)"/><line x1="204" y1="54" x2="204" y2="68" stroke="var(--ok)" stroke-width="1.6"/><line x1="204" y1="92" x2="204" y2="104" stroke="var(--ok)" stroke-width="1.6"/><circle cx="204" cy="80" r="12" fill="var(--card)" stroke="var(--ok)" stroke-width="1.9"/><text x="204" y="84" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ok)">V</text>')
      // 外接：(V) 直接跨接在虚线电源旁 x=160，(A) 在其右侧 x=208 串接 Rp
      : ('<line x1="132" y1="54" x2="196" y2="54" stroke="var(--fg)" stroke-width="1.8"/><circle cx="160" cy="54" r="3" fill="var(--fg)"/><circle cx="160" cy="104" r="3" fill="var(--fg)"/><line x1="160" y1="54" x2="160" y2="68" stroke="var(--ok)" stroke-width="1.6"/><line x1="160" y1="92" x2="160" y2="104" stroke="var(--ok)" stroke-width="1.6"/><circle cx="160" cy="80" r="12" fill="var(--card)" stroke="var(--ok)" stroke-width="1.9"/><text x="160" y="84" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ok)">V</text><circle cx="208" cy="54" r="12" fill="var(--card)" stroke="var(--warn)" stroke-width="1.9"/><text x="208" y="58" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--warn)">A</text><line x1="220" y1="54" x2="246" y2="54" stroke="var(--fg)" stroke-width="1.8"/>')
     )
     // 右侧滑动变阻器 Rp
     +'<line x1="220" y1="54" x2="310" y2="54" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="310" y1="54" x2="310" y2="64" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<rect x="303" y="64" width="14" height="28" fill="var(--card)" stroke="var(--fg)" stroke-width="1.7"/>'
     +'<line x1="310" y1="92" x2="310" y2="104" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="292" y1="78" x2="302" y2="78" stroke="var(--accent)" stroke-width="1.8"/>'
     +'<polygon points="300,75 300,81 305,78" fill="var(--accent)"/>'
     +'<text x="322" y="82" font-size="9.5" fill="var(--muted)">Rₚ</text>'
     +'</svg>';
    body=sch+renderPlot("ui_power")+
     '<div class="rubric-chips" style="margin-top:8px">'+
      '<span class="rubric-chip '+(sw.innerConn?"on":"")+'" onclick="PhysLabs.expSw(\'innerConn\')">切换：电流表内接</span>'+
     '</div>'+
     '<div class="btn-row" style="margin-top:9px"><button class="btn primary" onclick="PhysLabs.expCheckSlope()">查看本接法系统误差定量结论</button></div>';
   }else{
    body=renderPlot("pend_t2l")+
     '<div class="rubric-chips" style="margin-top:8px">'+
      '<span class="rubric-chip '+(sw.missR?"on":"")+'" onclick="PhysLabs.expSw(\'missR\')">摆长漏加小球半径 r</span>'+
     '</div>';
   }
   return '<div class="seg">'+tabs.map(t=>'<button class="'+(sim===t[0]?"on":"")+'" onclick="PhysLabs.expSim(\''+t[0]+'\')">'+t[1]+'</button>').join("")+'</div>'+
    '<div class="card"><div class="card-title"><span>实验数据处理与误差模拟器</span><span class="tag pri">可调系统误差</span></div>'+body+'<div id="expsim-fb"></div></div>';
  }
  return {render,setSim,toggleSw,regen,checkTape,checkSlope};
 })();

 /* ==================== 5. 仪器读数无限练 ==================== */
 const MeterLab=(function(){
  let curQ=null, streak=0, total=0, okN=0;

  function gen(kind){
   kind=kind||UI.lab.meterKind||"micrometer";
   if(kind==="micrometer"){
    const valMm=Math.round((1.5+Math.random()*8.0)*1000)/1000; // 1.500..9.500 mm，0.001 mm 步进
    const mainHalf=Math.floor(valMm*2)/2;
    const drum=(valMm-mainHalf)*100; // 0..49.9
    const ans=valMm.toFixed(3);
    const edgeX=26+mainHalf*18; // 每 mm 占 18 px，半毫米 9 px，更易看清
    let ticks="";
    for(let i=0;i<=10;i++){
     const x=26+i*18;
     if(x<=edgeX+0.5){
      ticks+='<line x1="'+x+'" y1="88" x2="'+x+'" y2="70" stroke="var(--fg)" stroke-width="1.3"/>';
      if(i%5===0) ticks+='<text x="'+(x-3)+'" y="64" font-size="10.5" fill="var(--fg)">'+i+'</text>';
     }
     if(x+9<=edgeX+0.5){
      ticks+='<line x1="'+(x+9)+'" y1="88" x2="'+(x+9)+'" y2="101" stroke="var(--muted)" stroke-width="1.3"/>';
     }
    }
    const baseTick=Math.floor(drum);
    let dticks="";
    for(let k=-4;k<=4;k++){
     const dVal=(baseTick+k+50)%50;
     const dy=88-(baseTick+k-drum)*11;
     if(dy<50||dy>124) continue;
     const isFive=(dVal%5===0);
     dticks+='<line x1="'+edgeX.toFixed(1)+'" y1="'+dy.toFixed(1)+'" x2="'+(edgeX+(isFive?18:12)).toFixed(1)+'" y2="'+dy.toFixed(1)+'" stroke="var(--primary)" stroke-width="'+(isFive?1.5:1.1)+'"/>';
     if(isFive) dticks+='<text x="'+(edgeX+22).toFixed(1)+'" y="'+(dy+3.5).toFixed(1)+'" font-size="10.5" font-weight="700" fill="var(--primary)">'+dVal+'</text>';
    }
    const svg='<svg viewBox="0 0 320 150" style="width:100%;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'+
     '<rect x="16" y="54" width="'+(edgeX-16).toFixed(1)+'" height="66" fill="var(--card)" stroke="var(--muted)" stroke-width="1.3"/>'+
     '<line x1="20" y1="88" x2="'+(edgeX+14).toFixed(1)+'" y2="88" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="4 2"/>'+ticks+
     '<rect x="'+edgeX.toFixed(1)+'" y="46" width="66" height="82" rx="4" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>'+dticks+
     '<line x1="'+(edgeX-10).toFixed(1)+'" y1="88" x2="'+(edgeX+10).toFixed(1)+'" y2="88" stroke="var(--err)" stroke-width="1.6"/>'+
     '<text x="18" y="140" font-size="10.5" fill="var(--muted)">螺旋测微器（红线处估读至 0.001 mm，末位 0 不能省，允差 ±0.002 mm）</text></svg>';
    curQ={kind,svg,ans,unit:"mm",prec:3,tip:"主尺露出 "+mainHalf.toFixed(1)+" mm，可动套筒红线对准 "+drum.toFixed(1)+" 格（"+(drum*0.01).toFixed(3)+" mm），合读 "+ans+" mm。"};
   }else if(kind==="vernier"){
    const div=[10,20,50][Math.floor(Math.random()*3)];
    const step=1/div;
    const kTick=Math.floor(Math.random()*(div-1))+1;
    const mainInt=Math.floor(11+Math.random()*18); // 11..28 mm
    const val=mainInt + kTick*step;
    const prec=(div===10?1:2);
    const ans=val.toFixed(prec);
    const mmStart=Math.floor((mainInt-4)/10)*10; // 严格对齐整厘米起始刻度
    const pxPerMm=(div===50?4.6:(div===20?7.0:8.5));
    const totalMm=Math.ceil(285/pxPerMm);
    const ox=18;
    let mt="", vt="";
    for(let dm=0;dm<=totalMm;dm++){
     const mm=mmStart+dm;
     const x=ox+dm*pxPerMm;
     if(x>306) break;
     const isCm=(mm%10===0), isHalf=(mm%5===0);
     mt+='<line x1="'+x.toFixed(1)+'" y1="68" x2="'+x.toFixed(1)+'" y2="'+(isCm?44:(isHalf?52:58))+'" stroke="var(--fg)" stroke-width="'+(isCm?1.4:1)+'"/>';
     if(isCm) mt+='<text x="'+x.toFixed(1)+'" y="38" font-size="10" font-weight="700" fill="var(--fg)" text-anchor="middle">'+(mm/10)+' cm</text>';
    }
    const v0x=ox + (mainInt - mmStart + kTick*step)*pxPerMm;
    const vW=div*(1-1/div)*pxPerMm + 12;
    for(let j=0;j<=div;j++){
     const vx=v0x + j*(1-1/div)*pxPerMm;
     const isHit=(j===kTick);
     const isMajor=(div===50?(j%10===0):(j%5===0));
     vt+='<line x1="'+vx.toFixed(1)+'" y1="70" x2="'+vx.toFixed(1)+'" y2="'+(isHit?92:(isMajor?86:81))+'" stroke="'+(isHit?"var(--err)":"var(--primary)")+'" stroke-width="'+(isHit?1.9:(isMajor?1.2:0.8))+'"/>';
     if(isMajor) vt+='<text x="'+vx.toFixed(1)+'" y="103" font-size="9" fill="var(--primary)" text-anchor="middle">'+j+'</text>';
    }
    const svg='<svg viewBox="0 0 320 142" style="width:100%;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'+
     mt+'<rect x="'+(v0x-5).toFixed(1)+'" y="70" width="'+vW.toFixed(1)+'" height="39" fill="var(--primary-soft)" opacity=".45" stroke="var(--primary)"/>'+vt+
     '<text x="16" y="131" font-size="10.5" fill="var(--muted)">'+div+' 分度游标卡尺（精确度 '+step.toFixed(prec)+' mm · 红线标出第 '+kTick+' 格对齐，不估读）</text></svg>';
    curQ={kind,svg,ans,unit:"mm",prec,tip:"主尺 0 刻度左侧整毫米为 "+mainInt+" mm，游标第 "+kTick+" 格对齐（+"+(kTick*step).toFixed(prec)+" mm），合读 "+ans+" mm（游标卡尺不估读）。"};
   }else{
    // 双量程电流/电压表或欧姆表
    const isOhm=(kind==="multimeter");
    const ranges=isOhm?[{name:"×10 Ω",mult:10,unit:"Ω"},{name:"×100 Ω",mult:100,unit:"Ω"}]:[{name:"0~0.6 A",max:0.6,unit:"A"},{name:"0~3 A",max:3.0,unit:"A"},{name:"0~15 V",max:15,unit:"V"}];
    const rg=ranges[Math.floor(Math.random()*ranges.length)];
    const tick=Math.floor(5+Math.random()*21); // 5..25 / 30 格
    let valStr="", valNum=0;
    if(isOhm){
     const ohmTicks=[5,6,8,10,12,14,15,18,20,25,30];
     const base=ohmTicks[Math.floor(Math.random()*ohmTicks.length)];
     valNum=base*rg.mult; valStr=String(valNum);
     const ang=-55 + (1 - Math.min(1,base/35))*110;
     const rad=(ang-90)*Math.PI/180, nx=160+88*Math.cos(rad), ny=126+88*Math.sin(rad);
     const svg='<svg viewBox="0 0 320 155" style="width:100%;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'+
      '<path d="M52 108 A112 112 0 0 1 268 108" fill="none" stroke="var(--muted)" stroke-width="2"/>'+
      '<line x1="160" y1="126" x2="'+nx.toFixed(1)+'" y2="'+ny.toFixed(1)+'" stroke="var(--err)" stroke-width="2.4"/>'+
      '<circle cx="160" cy="126" r="6" fill="var(--fg)"/>'+
      '<text x="160" y="56" font-size="13" font-weight="700" fill="var(--primary)" text-anchor="middle">指针停在表盘 '+base+' 刻度处 · 档位 '+rg.name+'</text>'+
      '<text x="160" y="146" font-size="11" fill="var(--muted)" text-anchor="middle">欧姆表读数 = 表盘示数 × 倍率</text></svg>';
     curQ={kind,svg,ans:valStr,unit:"Ω",prec:0,tip:"表盘示数 "+base+" × 倍率 "+rg.mult+" = "+valStr+" Ω。"};
    }else{
     valNum=(tick/30)*rg.max;
     const prec=rg.max===0.6?2:(rg.max===3?2:1);
     valStr=valNum.toFixed(prec);
     const ang=-55 + (tick/30)*110;
     const rad=(ang-90)*Math.PI/180, nx=160+86*Math.cos(rad), ny=126+86*Math.sin(rad);
     let sc="";
     for(let t=0;t<=30;t++){
      const a2=(-55+t/30*110-90)*Math.PI/180;
      const r1=102, r2=(t%10===0?86:(t%5===0?91:96));
      sc+='<line x1="'+(160+r1*Math.cos(a2)).toFixed(1)+'" y1="'+(126+r1*Math.sin(a2)).toFixed(1)+'" x2="'+(160+r2*Math.cos(a2)).toFixed(1)+'" y2="'+(126+r2*Math.sin(a2)).toFixed(1)+'" stroke="var(--fg)" stroke-width="'+(t%5===0?1.4:0.9)+'"/>';
      if(t%10===0){
       const lb=(t/30*rg.max).toFixed(rg.max===0.6?1:0);
       sc+='<text x="'+(160+74*Math.cos(a2)).toFixed(1)+'" y="'+(126+74*Math.sin(a2)+4).toFixed(1)+'" font-size="10" fill="var(--primary)" text-anchor="middle">'+lb+'</text>';
      }
     }
     const svg='<svg viewBox="0 0 320 155" style="width:100%;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'+
      sc+'<line x1="160" y1="126" x2="'+nx.toFixed(1)+'" y2="'+ny.toFixed(1)+'" stroke="var(--err)" stroke-width="2.4"/>'+
      '<circle cx="160" cy="126" r="5" fill="var(--fg)"/>'+
      '<text x="160" y="146" font-size="11" fill="var(--muted)" text-anchor="middle">量程 '+rg.name+'（共 30 小格 · 当前指向第 '+tick+' 格）</text></svg>';
     curQ={kind,svg,ans:valStr,unit:rg.unit,prec,tip:"每小格 "+(rg.max/30).toFixed(3)+" "+rg.unit+"，指向第 "+tick+" 格，读数为 "+valStr+" "+rg.unit+"。"};
    }
   }
   return curQ;
  }

  function setKind(k){ UI.lab.meterKind=k; curQ=null; renderView("none"); }
  function next(){ gen(UI.lab.meterKind); renderView("none"); }
  function check(){
   if(!curQ) return;
   const raw=((document.getElementById("meter-ans")||{}).value||"").trim();
   const out=document.getElementById("meter-fb"); if(!out) return;
   if(!raw){ toast("请先输入读数"); return; }
   const vNum=Number(raw), tNum=Number(curQ.ans);
   total++;
   let ok=false, msg="";
   const tol=(curQ.kind==="micrometer")?0.0021:(Math.pow(10,-curQ.prec)*0.6);
   if(isFinite(vNum)&&Math.abs(vNum-tNum)<=tol){
    const dec=(raw.split(".")[1]||"").length;
    if(curQ.prec>0 && dec!==curQ.prec){
     msg="数值对了，但有效数字位数不对！本题应保留 <b>"+curQ.prec+" 位小数</b>（末位 0 不能省，应填 "+curQ.ans+"）。";
    }else{ ok=true; okN++; streak++; msg="读数与有效数字完全正确！"+curQ.tip; }
   }else{
    streak=0; msg="读数有误，正确答案是 <b>"+curQ.ans+" "+curQ.unit+"</b>。"+curQ.tip;
   }
   out.innerHTML='<div class="reveal-panel '+(ok?"ok":"err")+'">'+msg+'</div>';
  }

  function render(){
   const kind=UI.lab.meterKind||"micrometer";
   if(!curQ || curQ.kind!==kind) gen(kind);
   const tabs=[["micrometer","螺旋测微器"],["vernier","游标卡尺"],["multimeter","多用电表"],["ammeter","电流/电压表"]];
   return '<div class="seg">'+tabs.map(t=>'<button class="'+(kind===t[0]?"on":"")+'" onclick="PhysLabs.meterKind(\''+t[0]+'\')">'+t[1]+'</button>').join("")+'</div>'+
    '<div class="card"><div class="card-title"><span>仪器读数无限练</span><span class="tag ok">连对 '+streak+' · 正确 '+okN+'/'+total+'</span></div>'+
    curQ.svg+
    '<div style="display:flex;gap:8px;align-items:center;margin-top:10px">'+
     '<input type="text" id="meter-ans" placeholder="输入读数（含末位 0），单位 '+curQ.unit+'" onkeydown="if(event.key===\'Enter\')PhysLabs.meterCheck()">'+
     '<button class="btn primary" style="flex-shrink:0" onclick="PhysLabs.meterCheck()">判定</button>'+
    '</div>'+
    '<div id="meter-fb"></div>'+
    '<div class="btn-row" style="margin-top:10px"><button class="btn" onclick="PhysLabs.meterNext()">下一题（随机刻度）</button></div></div>';
  }
  return {render,setKind,next,check};
 })();

 /* ==================== 6. 物理找茬训练（离线 + AI 伪解答抓虫） ==================== */
 const FlawLab=(function(){
  let idx=0, picked={}, checked=false, aiFlaw=null;
  function current(){ return aiFlaw || (global.PhysFlaws&&global.PhysFlaws[idx]) || null; }
  function toggleStep(i){
   if(checked) return;
   picked[i]=!picked[i];
   renderView("none",true);
  }
  function nextOffline(){ aiFlaw=null; picked={}; checked=false; idx=(idx+1)%(global.PhysFlaws?global.PhysFlaws.length:1); renderView("none"); }
  function submit(){
   const fl=current(); if(!fl) return;
   const sel=Object.keys(picked).filter(k=>picked[k]).map(Number);
   if(!sel.length){ toast("请先点击你认为出错的那一步"); return; }
   checked=true;
   const trueIdx=fl.steps.map((s,i)=>s.flawed?i:-1).filter(i=>i>=0);
   const ok=(sel.length===trueIdx.length && sel.every(i=>trueIdx.indexOf(i)>=0));
   PhysStore.recordFlaw(fl.id,ok);
   if(fl.kp) PhysStore.recordAttempt({id:"FLAW_"+fl.id,k:[fl.kp]},{ms:20000,confidence:"sure"},ok,ok?"":"审题失误");
   renderView("none",true);
   toast(ok?"火眼金睛！准确揪出错误步骤":"再对比正确改法看看坑在哪里");
  }
  async function genAiFlaw(){
   if(!App.aiReady()) return;
   toast("AI 正在构造带隐蔽陷阱的伪解答…",3000);
   const rpt=E.computeMastery();
   const kp=(rpt.gapList[0]&&rpt.gapList[0].kp)||E.kpList[Math.floor(Math.random()*E.kpList.length)];
   try{
    const raw=await PhysAI.chat([
     {role:"system",content:"你是高中物理教研员。请针对指定考点出一道「找茬题」：给出题干，然后故意写一个含 1 处典型学生易错陷阱的 3 步解法。只输出 JSON：{\"title\":\"标题\",\"stem\":\"题干\",\"steps\":[{\"text\":\"① ...\",\"flawed\":false},{\"text\":\"② ...\",\"flawed\":true,\"reason\":\"错在哪里\",\"fix\":\"正确写法\"},{\"text\":\"③ ...\",\"flawed\":false}]}"},
     {role:"user",content:"考点："+kp.t+"（"+kp.p.slice(0,2).join("；")+"）"}
    ],{maxTokens:900,noFormulaRule:true});
    const obj=App.parsePhotoJson(raw);
    if(obj&&obj.stem&&Array.isArray(obj.steps)&&obj.steps.length>=2){
     aiFlaw=Object.assign({id:"AI_FLAW_"+Date.now(),kp:kp.id},obj);
     picked={}; checked=false; renderView("none");
     toast("AI 找茬题已就绪，请点击出错的步骤");
    }else toast("AI 返回结构不完整，请重试");
   }catch(e){ toast("生成失败："+e.message); }
  }
  function render(){
   const fl=current(); if(!fl) return '<div class="card">暂无找茬题</div>';
   const doneN=Object.keys((PhysStore.getStateSync()||{}).flawDone||{}).length;
   return '<div class="card"><div class="card-title"><span>物理找茬 · 伪解答抓虫</span><span class="tag pri">已破 '+doneN+' 案</span></div>'+
    '<div class="mini-note" style="margin-bottom:8px">下面是一份看似严谨但暗藏物理漏洞的解答，请<b>点击你认为出错的步骤</b>再提交！</div>'+
    '<div style="font-weight:750;font-size:14px;margin-bottom:6px">'+esc(fl.title||"")+'</div>'+
    '<div style="font-size:13.5px;line-height:1.7;margin-bottom:10px">'+rmt(fl.stem)+'</div>'+
    fl.steps.map((st,i)=>{
     let cls="flaw-step";
     if(checked){
      if(st.flawed) cls+=" ok";
      else if(picked[i]) cls+=" bad";
     }else if(picked[i]) cls+=" picked";
     return '<div class="'+cls+'" onclick="PhysLabs.flawPick('+i+')">'+rmt(st.text)+
      (checked&&st.flawed?'<div style="margin-top:6px;font-size:12px;color:var(--ok)"><b>漏洞所在：</b>'+esc(st.reason||"")+'<br><b>正确写法：</b>'+rmt(st.fix||"")+'</div>':'')+
     '</div>';
    }).join("")+
    '<div class="btn-row" style="margin-top:10px">'+
     (!checked?'<button class="btn primary" onclick="PhysLabs.flawSubmit()">提交抓虫结果</button>':'<button class="btn ok" onclick="PhysLabs.flawNext()">下一道找茬 ›</button>')+
     '<button class="btn" onclick="PhysLabs.flawGenAi()">AI 出找茬题</button>'+
    '</div></div>';
  }
  return {render,toggleStep,submit,nextOffline,genAiFlaw};
 })();

 /* ==================== F. 电路拓扑接线实验室（Kirchhoff 节点导纳求解 + 误接诊断） ==================== */
 const CircuitLab=(function(){
  const SCENES=[
   {
    id:"bulb_vi",title:"描绘小灯泡伏安特性曲线",needDiv:true,needIo:"outer",
    Rx:10,Ra:0.5,Rv:3000,Rh:20,
    goal:"要求小灯泡电压从 0 开始连续可调，且灯泡电阻约 \\(R_x=10\\,\\Omega\\)（远小于 \\(R_V\\)），应选分压式 + 电流表外接。"
   },
   {
    id:"wire_rho",title:"测定金属丝电阻率（低阻约 5 Ω）",needDiv:false,needIo:"outer",
    Rx:5,Ra:0.2,Rv:3000,Rh:20,
    goal:"低阻 \\(R_x=5\\,\\Omega\\) 优先采用限流式节能调节，因 \\(R_x^2=25 < R_A R_V=600\\) 应选电流表外接。"
   },
   {
    id:"high_rx",title:"伏安法测较大待测电阻（约 500 Ω）",needDiv:true,needIo:"inner",
    Rx:500,Ra:0.5,Rv:3000,Rh:20,
    goal:"滑动变阻器仅 \\(20\\,\\Omega\\ll R_x\\)，必须分压式才能明显调压；且 \\(R_x^2 > R_A R_V\\)，应选电流表内接。"
   }
  ];
    const TERMS=[
   {id:"En",label:"-",name:"电源-",x:72,y:192,grp:"E"},{id:"Ep",label:"+",name:"电源+",x:144,y:192,grp:"E"},
   {id:"S1",label:"S1",name:"开关左",x:196,y:192,grp:"S"},{id:"S2",label:"S2",name:"开关右",x:268,y:192,grp:"S"},
   {id:"RhL",label:"下L",name:"滑变左",x:72,y:130,grp:"Rh"},{id:"RhP",label:"滑P",name:"滑片上",x:170,y:96,grp:"Rh"},{id:"RhR",label:"下R",name:"滑变右",x:268,y:130,grp:"Rh"},
   {id:"Ap",label:"A+",name:"电流+",x:88,y:44,grp:"A"},{id:"An",label:"A-",name:"电流-",x:164,y:44,grp:"A"},
   {id:"Rx1",label:"x1",name:"待测左",x:208,y:44,grp:"Rx"},{id:"Rx2",label:"x2",name:"待测右",x:292,y:44,grp:"Rx"},
   {id:"Vp",label:"V+",name:"电压+",x:208,y:76,grp:"V"},{id:"Vn",label:"V-",name:"电压-",x:292,y:76,grp:"V"}
  ];
  const T_MAP={}; TERMS.forEach(t=>{ T_MAP[t.id]=t; });
  const COLORS=["#4F46E5","#0EA5E9","#10B981","#F59E0B","#EC4899","#8B5CF6","#14B8A6","#EF4444"];
  let idx=0, sel=null, wires=[], wiper=0.55, fb=null;

  function solve(wList,sc,wp){
   const NAMES=TERMS.map(t=>t.id), idOf={};
   NAMES.forEach((n,i)=>{ idOf[n]=i; });
   const p=NAMES.map((_,i)=>i);
   const find=x=>p[x]===x?x:(p[x]=find(p[x]));
   const unite=(a,b)=>{ const ra=find(a),rb=find(b); if(ra!==rb) p[rb]=ra; };
   (wList||[]).forEach(w=>{ if(idOf[w[0]]!==undefined&&idOf[w[1]]!==undefined) unite(idOf[w[0]],idOf[w[1]]); });
   unite(idOf.S1,idOf.S2); // 闭合并联开关闭合检验电路
   const rEn=find(idOf.En), rEp=find(idOf.Ep);
   if(rEn===rEp) return {deadShort:true,I_E:999,I_A:0,U_V:0,U_Rx:0,I_Rx:0,sameNetShort:true};
   const roots=Array.from(new Set(NAMES.map((_,i)=>find(i))));
   const varMap={}; let nv=0;
   roots.forEach(r=>{ if(r!==rEn&&r!==rEp) varMap[r]=nv++; });
   const E=3.0, A=[], b=[];
   for(let i=0;i<nv;i++){ A.push(new Array(nv).fill(0)); A[i][i]=1e-9; b.push(0); }
   let gDirect=0;
   const addR=(n1,n2,R)=>{
    const r1=find(idOf[n1]), r2=find(idOf[n2]);
    if(r1===r2) return;
    const g=1/R;
    const u1=r1===rEn?-2:(r1===rEp?-1:varMap[r1]);
    const u2=r2===rEn?-2:(r2===rEp?-1:varMap[r2]);
    if((u1===-1&&u2===-2)||(u1===-2&&u2===-1)){ gDirect+=g; return; }
    if(u1>=0){ A[u1][u1]+=g; if(u2===-1) b[u1]+=g*E; else if(u2>=0){ A[u1][u2]-=g; A[u2][u1]-=g; A[u2][u2]+=g; } }
    else if(u2>=0){ A[u2][u2]+=g; if(u1===-1) b[u2]+=g*E; }
   };
   const w=Math.max(0.05,Math.min(0.95,wp==null?0.5:wp)), Rh=sc.Rh||20;
   addR("RhL","RhP",Rh*w); addR("RhP","RhR",Rh*(1-w));
   addR("Rx1","Rx2",sc.Rx); addR("Ap","An",sc.Ra); addR("Vp","Vn",sc.Rv);
   const Vv=new Array(nv).fill(0);
   for(let col=0;col<nv;col++){
    let piv=col;
    for(let r=col+1;r<nv;r++) if(Math.abs(A[r][col])>Math.abs(A[piv][col])) piv=r;
    const tR=A[col]; A[col]=A[piv]; A[piv]=tR;
    const tb=b[col]; b[col]=b[piv]; b[piv]=tb;
    if(Math.abs(A[col][col])<1e-12) continue;
    for(let r=col+1;r<nv;r++){
     const f=A[r][col]/A[col][col];
     for(let c=col;c<nv;c++) A[r][c]-=f*A[col][c];
     b[r]-=f*b[col];
    }
   }
   for(let i=nv-1;i>=0;i--){
    let s=b[i];
    for(let j=i+1;j<nv;j++) s-=A[i][j]*Vv[j];
    Vv[i]=Math.abs(A[i][i])>1e-12?s/A[i][i]:0;
   }
   const getV=n=>{ const r=find(idOf[n]); if(r===rEn) return 0; if(r===rEp) return E; return Vv[varMap[r]]||0; };
   let I_E=gDirect*E;
   [["RhL","RhP",Rh*w],["RhP","RhR",Rh*(1-w)],["Rx1","Rx2",sc.Rx],["Ap","An",sc.Ra],["Vp","Vn",sc.Rv]].forEach(e=>{
    const ra=find(idOf[e[0]]), rc=find(idOf[e[1]]);
    if(ra===rEp&&rc!==rEp) I_E+=(E-getV(e[1]))/e[2];
    else if(rc===rEp&&ra!==rEp) I_E+=(E-getV(e[0]))/e[2];
   });
   const I_A=(getV("Ap")-getV("An"))/sc.Ra, U_V=getV("Vp")-getV("Vn"), U_Rx=getV("Rx1")-getV("Rx2");
   return {deadShort:I_E>3.5, I_E, I_A, U_V, U_Rx:Math.abs(U_Rx), I_Rx:Math.abs(U_Rx)/sc.Rx,
    netOf:n=>find(idOf[n])};
  }

  function presetWires(mode,sc){
      if(mode==="ideal"){
    if(sc.id==="bulb_vi") return [["Ep","S1"],["S2","RhR"],["RhL","En"],["RhP","Ap"],["An","Rx1"],["Rx2","RhL"],["Vp","Rx1"],["Vn","Rx2"]];
    if(sc.id==="wire_rho") return [["Ep","S1"],["S2","RhR"],["RhP","Ap"],["An","Rx1"],["Rx2","En"],["Rx1","Vp"],["Rx2","Vn"]];
    return [["Ep","S1"],["S2","RhR"],["RhL","En"],["RhP","Ap"],["An","Rx1"],["Rx2","RhL"],["Vp","Ap"],["Vn","Rx2"]];
   }
   if(mode==="short") return [["Ep","S1"],["S2","Ap"],["An","En"]];
   if(mode==="rev_pol"){
    const ok=presetWires("ideal",sc);
    return ok.map(w=>w.map(t=>t==="Ap"?"An":(t==="An"?"Ap":t)));
   }
      if(mode==="wrong_io"){
    if(sc.needIo==="outer") return [["Ep","S1"],["S2","RhR"],["RhL","En"],["RhP","Ap"],["An","Rx1"],["Rx2","RhL"],["Vp","Ap"],["Vn","Rx2"]];
    return [["Ep","S1"],["S2","RhR"],["RhL","En"],["RhP","Ap"],["An","Rx1"],["Rx2","RhL"],["Vp","Rx1"],["Vn","Rx2"]];
   }
   if(mode==="fixed_rh") return [["Ep","S1"],["S2","RhR"],["RhL","Ap"],["An","Rx1"],["Rx2","En"],["Rx1","Vp"],["Rx2","Vn"]];
   return [];
  }

  function grade(){
   const sc=SCENES[idx];
   if(wires.length<2){ fb={ok:false,score:0,msg:"导线连接不足，请将电源、开关、滑变、待测电阻与电表接入闭合回路。"}; renderView("none"); return; }
   const sLo=solve(wires,sc,0.08), sMid=solve(wires,sc,wiper), sHi=solve(wires,sc,0.92);
   if(sMid.deadShort||sLo.deadShort||sHi.deadShort){
    fb={ok:false,score:0,msg:"检测到电源或电流表直接短接（干路电流 "+sMid.I_E.toFixed(1)+" A 过载烧毁）！切勿让电流表或导线不经负载直接跨接电源正负极。"};
    renderView("none"); return;
   }
   if(wires.length<4){ fb={ok:false,score:0,msg:"导线连接不足，请将电源、开关、滑变、待测电阻与电表接入闭合回路。"}; renderView("none"); return; }
   const errs=[], warns=[];
   let score=100;
   const absIA=Math.abs(sMid.I_A), absUV=Math.abs(sMid.U_V);
   if(sMid.U_Rx<0.02){ errs.push("待测电阻 \\(R_x\\) 两端几乎无电压，未接入主工作支路"); score-=55; }
   if(absIA<1e-4 && sMid.I_Rx>1e-3){ errs.push("电流表未串入测流支路（读数为 0）"); score-=25; }
   if(absIA>0 && sMid.I_A<-1e-4){ errs.push("电流表正负接线柱接反（指针反偏）"); score-=20; }
   if(absUV>0 && sMid.U_V<-1e-3){ errs.push("电压表正负接线柱接反（指针反偏）"); score-=20; }
   if(absUV>2.7 && absIA<0.002 && sc.Rx<100){ errs.push("电压表疑似串联进干路（内阻极大导致电流几乎为 0，电压表示数接近电源电动势）"); score-=40; }
   // 滑变调节性检测：对比 wiper=0.08 与 wiper=0.92 的 U_Rx 跨度
   const uMin=Math.min(sLo.U_Rx,sHi.U_Rx), uMax=Math.max(sLo.U_Rx,sHi.U_Rx);
   const isFixedRh=Math.abs(uMax-uMin)<0.08 && wires.some(w=>w[0]==="RhL"||w[1]==="RhL") && wires.some(w=>w[0]==="RhR"||w[1]==="RhR") && !wires.some(w=>w[0]==="RhP"||w[1]==="RhP");
   const isDivider=uMax>1.4 && uMin<0.45 && Math.abs(uMax-uMin)>0.9;
   const isLimiter=uMin>=0.4 && Math.abs(uMax-uMin)>0.25;
   if(isFixedRh){ errs.push("滑变同时接了两个下端接线柱（上端滑片悬空），滑变退化为定值电阻 \\(20\\,\\Omega\\)，无法调压！"); score-=30; }
   else if(Math.abs(uMax-uMin)<0.08 && sMid.U_Rx>=0.02){ warns.push("滑动变阻器未起到分压/限流作用，请按一上一下或分压三端接法重连"); score-=20; }
   else if(sc.needDiv && !isDivider){ errs.push("本实验要求电压从零开始大范围可调，应接成「分压式」（当前仅限流范围 \\("+uMin.toFixed(2)+"\\sim"+uMax.toFixed(2)+"\\,\\mathrm{V}\\)）"); score-=25; }
   else if(!sc.needDiv && isDivider){ warns.push("低阻限流即可满足且更节能，你使用了分压式（虽可行但空耗较大）"); score-=10; }
   // 内外接拓扑判断
   const nRx1=sMid.netOf("Rx1"), nRx2=sMid.netOf("Rx2"), nVp=sMid.netOf("Vp"), nVn=sMid.netOf("Vn"), nAp=sMid.netOf("Ap"), nAn=sMid.netOf("An");
   const vSet=new Set([nVp,nVn]), rxSet=new Set([nRx1,nRx2]);
   const isOuter=vSet.has(nRx1)&&vSet.has(nRx2)&&!(vSet.has(nAp)&&vSet.has(nAn));
   const isInner=!isOuter && (vSet.has(nAp)||vSet.has(nAn)) && (vSet.has(nRx1)||vSet.has(nRx2));
   if(!isOuter&&!isInner){ errs.push("电压表未并联在 \\(R_x\\)（或 \\(R_x+A\\)）两端"); score-=25; }
   else if(sc.needIo==="outer" && !isOuter){ errs.push("满足 \\(R_x^2 < R_A R_V\\) 属于小电阻，应采用「电流表外接法」减小电流表分压系统误差（当前为内接）"); score-=25; }
   else if(sc.needIo==="inner" && !isInner){ errs.push("满足 \\(R_x^2 > R_A R_V\\) 属于大电阻，应采用「电流表内接法」减小电压表分流系统误差（当前为外接）"); score-=25; }

   score=Math.max(0,Math.min(100,score));
   const rMeas=absIA>1e-6?(absUV/absIA):0;
   const statLine="实测示数：\\(U_V="+sMid.U_V.toFixed(2)+"\\,\\mathrm{V}\\)，\\(I_A="+(sMid.I_A*1000).toFixed(1)+"\\,\\mathrm{mA}\\)，计算 \\(R_{\\text{测}}="+rMeas.toFixed(1)+"\\,\\Omega\\)（真值 \\("+sc.Rx+"\\,\\Omega\\)）。";
   if(score>=90){
    fb={ok:true,score,msg:"接线拓扑完全准确（得分 "+score+"）！"+(warns.length?" 提示："+warns.join("；")+"。":"")+statLine};
    try{ if(S.recordCircuit) S.recordCircuit(sc.id,score); }catch(_){}
   }else{
    fb={ok:false,score,msg:"发现接线问题（得分 "+score+"）："+errs.concat(warns).join("；")+"。"+statLine};
   }
   renderView("none");
  }

  function setScene(i){ idx=(Number(i)||0)%SCENES.length; wires=[]; sel=null; fb=null; renderView("none"); }
  function tapTerm(id){
   if(!T_MAP[id]) return;
   if(!sel){ sel=id; renderView("none"); return; }
   if(sel===id){ sel=null; renderView("none"); return; }
   const exist=wires.findIndex(w=>(w[0]===sel&&w[1]===id)||(w[0]===id&&w[1]===sel));
   if(exist>=0) wires.splice(exist,1);
   else wires.push([sel,id]);
   sel=null; fb=null; renderView("none");
  }
  function undoWire(){ if(wires.length){ wires.pop(); sel=null; fb=null; renderView("none"); } }
  function clearWires(){ wires=[]; sel=null; fb=null; renderView("none"); }
  function setWiper(v){ wiper=Math.max(0.05,Math.min(0.95,Number(v)||0.5)); renderView("none"); }
  function loadPreset(mode){ wires=presetWires(mode,SCENES[idx]); sel=null; fb=null; renderView("none"); }

  function routeSchematicWire(id1, id2, laneIdx){
   const a=T_MAP[id1], b=T_MAP[id2];
   if(!a||!b) return "";
   const key = id1 < id2 ? (id1+"-"+id2) : (id2+"-"+id1);
   // 标准教科书正交走线路径（分压/限流/内外接均不跨过任何元件符号）
   const routes={
    "Ep-S1":  "M 144 192 L 196 192",
    "RhR-S2": "M 268 192 L 268 130",
    "En-RhL": "M 72 192 L 72 130",
    "Ap-RhP": "M 170 96 L 76 96 L 76 44 L 88 44",
    "An-Rx1": "M 164 44 L 208 44",
    "RhL-Rx2": "M 292 44 L 326 44 L 326 154 L 50 154 L 50 130 L 72 130",
    "En-Rx2": "M 292 44 L 326 44 L 326 212 L 50 212 L 50 192 L 72 192",
    "RhL-Rx1": "M 208 44 L 208 24 L 50 24 L 50 130 L 72 130",
    "Rx1-Vp": "M 208 44 L 208 76",
    "Rx2-Vn": "M 292 44 L 292 76",
    "Ap-Vp":  "M 88 44 L 88 76 L 208 76",
    "RhL-Ap": "M 72 130 L 56 130 L 56 44 L 88 44",
    "En-S2":  "M 268 192 L 268 214 L 72 214 L 72 192",
    "Ap-S2":  "M 268 192 L 268 164 L 56 164 L 56 44 L 88 44",
    "An-En":  "M 164 44 L 164 22 L 42 22 L 42 192 L 72 192"
   };
   if(routes[key]) return routes[key];
   const off=((laneIdx%5)-2)*5;
   if(Math.abs(a.x-b.x)<6) return "M "+a.x+" "+a.y+" L "+(a.x+off)+" "+a.y+" L "+(b.x+off)+" "+b.y+" L "+b.x+" "+b.y;
   if(Math.abs(a.y-b.y)<6) return "M "+a.x+" "+a.y+" L "+a.x+" "+(a.y+off)+" L "+b.x+" "+(b.y+off)+" L "+b.x+" "+b.y;
   return "M "+a.x+" "+a.y+" L "+b.x+" "+a.y+" L "+b.x+" "+b.y;
  }

  function render(){
   const sc=SCENES[idx], sim=solve(wires,sc,wiper);
   const doneMap=(S.getStateSync()||{}).circuitDone||{};
   const doneN=Object.keys(doneMap).length;
   const deg={};
   wires.forEach(w=>{ deg[w[0]]=(deg[w[0]]||0)+1; deg[w[1]]=(deg[w[1]]||0)+1; });
   const lines=wires.map((w,i)=>{
    const d=routeSchematicWire(w[0],w[1],i); if(!d) return "";
    return '<path d="'+d+'" fill="none" stroke="'+COLORS[i%COLORS.length]+'" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>';
   }).join("");
   const nodes=TERMS.map(t=>{
    const isOn=(sel===t.id), used=(deg[t.id]||0)>0;
    const col=t.id.endsWith("p")||t.id==="Ep"?"#EF4444":(t.id.endsWith("n")||t.id==="En"?"#3B82F6":"#475569");
    const junc=(deg[t.id]||0)>=2?'<circle cx="'+t.x+'" cy="'+t.y+'" r="3.6" fill="var(--fg)"/>':"";
    const tx=(t.id==="RhP")?(t.x+16):(t.id==="Vp"?(t.x-13):(t.id==="Vn"?(t.x+13):t.x));
    const ty=(t.id==="RhP")?(t.y+3):((t.id==="Vp"||t.id==="Vn")?(t.y-4):((t.y<=50)?(t.y-10):(t.y>=185?(t.y+13):(t.y-10))));
    return '<g class="cir-pad" onclick="PhysLabs.cirTap(\''+t.id+'\')">'
     +'<circle cx="'+t.x+'" cy="'+t.y+'" r="11" fill="transparent"/>'
     +junc
     +'<circle cx="'+t.x+'" cy="'+t.y+'" r="'+(isOn?5.6:(used?4.2:4.8))+'" fill="'+(used?'var(--card)':'var(--card)')+'" stroke="'+col+'" stroke-width="'+(isOn?2.4:1.7)+'" class="'+(isOn?'cir-term-on':'')+'"/>'
     +'<text x="'+tx+'" y="'+ty+'" text-anchor="middle" font-size="8.2" font-weight="700" fill="var(--muted)">'+esc(t.label)+'</text></g>';
   }).join("");
   const wx=120+wiper*100;
   const swClosed=wires.length>=2 && !!fb;
   const loadSym=sc.id==="bulb_vi"
    ? '<line x1="208" y1="44" x2="237" y2="44" stroke="var(--fg)" stroke-width="1.8"/><line x1="263" y1="44" x2="292" y2="44" stroke="var(--fg)" stroke-width="1.8"/><circle cx="250" cy="44" r="13" fill="var(--card)" stroke="var(--primary)" stroke-width="1.9"/><line x1="241" y1="35" x2="259" y2="53" stroke="var(--primary)" stroke-width="1.6"/><line x1="259" y1="35" x2="241" y2="53" stroke="var(--primary)" stroke-width="1.6"/><text x="250" y="25" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--primary)">L ('+sc.Rx+'Ω)</text>'
    : '<line x1="208" y1="44" x2="228" y2="44" stroke="var(--fg)" stroke-width="1.8"/><line x1="272" y1="44" x2="292" y2="44" stroke="var(--fg)" stroke-width="1.8"/><rect x="228" y="36" width="44" height="16" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/><text x="250" y="47" text-anchor="middle" font-size="9" font-weight="700" fill="var(--primary)">Rₓ '+sc.Rx+'Ω</text>';
   const aStr=sim.deadShort?"OL":((sim.I_A*1000).toFixed(1)+"mA");
   const vStr=sim.deadShort?"0.00V":(sim.U_V.toFixed(2)+"V");
   const svg='<svg viewBox="0 0 360 232" style="width:100%;height:auto;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'
    // 1. 电流表 A（串联在 top-left，导线止于圆周边缘）
    +'<line x1="88" y1="44" x2="113" y2="44" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="139" y1="44" x2="164" y2="44" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<circle cx="126" cy="44" r="13" fill="var(--card)" stroke="var(--primary)" stroke-width="1.9"/>'
    +'<text x="126" y="48" text-anchor="middle" font-size="11" font-weight="700" fill="var(--primary)">A</text>'
    +'<text x="126" y="25" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--fg)">'+aStr+'</text>'
    // 2. 待测电阻 Rₓ / 小灯泡 L（top-right）
    +loadSym
    // 3. 电压表 V（位于 Rx 正下方 y=76，方便外接/内接切换）
    +'<line x1="208" y1="76" x2="237" y2="76" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="263" y1="76" x2="292" y2="76" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<circle cx="250" cy="76" r="13" fill="var(--card)" stroke="var(--ok)" stroke-width="1.9"/>'
    +'<text x="250" y="80" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ok)">V</text>'
    +'<text x="250" y="99" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--ok)">'+vStr+'</text>'
    // 4. 滑动变阻器 Rp（中层标准电阻框 + 垂直箭头滑片 P）
    +'<line x1="72" y1="130" x2="120" y2="130" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="220" y1="130" x2="268" y2="130" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<rect x="120" y="122" width="100" height="16" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="170" y1="96" x2="170" y2="108" stroke="var(--fg)" stroke-width="1.7"/>'
    +'<line x1="170" y1="108" x2="'+wx.toFixed(1)+'" y2="108" stroke="var(--accent)" stroke-width="1.8"/>'
    +'<line x1="'+wx.toFixed(1)+'" y1="108" x2="'+wx.toFixed(1)+'" y2="120" stroke="var(--accent)" stroke-width="2"/>'
    +'<polygon points="'+(wx-3.2).toFixed(1)+',117 '+(wx+3.2).toFixed(1)+',117 '+wx.toFixed(1)+',122" fill="var(--accent)"/>'
    +'<text x="'+(wx+6).toFixed(1)+'" y="114" font-size="8.5" font-weight="700" fill="var(--accent)">P</text>'
    +'<text x="170" y="150" text-anchor="middle" font-size="8.8" fill="var(--muted)">滑动变阻器 Rₚ (20 Ω)</text>'
    // 5. 直流电源 E（底层左侧标准长短竖线：长正短粗负）
    +'<line x1="72" y1="192" x2="102" y2="192" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="114" y1="192" x2="144" y2="192" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="102" y1="183" x2="102" y2="201" stroke="var(--fg)" stroke-width="3.2"/>'
    +'<line x1="114" y1="175" x2="114" y2="209" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<text x="108" y="171" text-anchor="middle" font-size="8.8" font-weight="700" fill="var(--fg)">E=3V</text>'
    // 6. 开关 S（底层右侧标准单刀开关）
    +'<line x1="196" y1="192" x2="216" y2="192" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="248" y1="192" x2="268" y2="192" stroke="var(--fg)" stroke-width="1.8"/>'
    +'<line x1="216" y1="192" x2="'+(swClosed?248:244)+'" y2="'+(swClosed?192:178)+'" stroke="var(--primary)" stroke-width="2.1"/>'
    +'<circle cx="216" cy="192" r="2.3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5"/>'
    +'<circle cx="248" cy="192" r="2.3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5"/>'
    +'<text x="232" y="174" text-anchor="middle" font-size="8.8" font-weight="700" fill="var(--muted)">S</text>'
    +lines+nodes+'</svg>';
   return '<div class="card">'
    +'<div class="card-title"><span>电路图接线拓扑实验台</span><span class="tag ok">已通关 '+doneN+'/'+SCENES.length+'</span></div>'
    +'<div class="seg" style="margin-bottom:8px">'+SCENES.map((s,i)=>'<button class="'+(i===idx?'on':'')+'" onclick="PhysLabs.cirScene('+i+')">'+(i+1)+'. '+esc(s.title.slice(0,7))+'</button>').join("")+'</div>'
    +'<div style="font-size:12.5px;line-height:1.65;margin-bottom:8px">'+rmt(sc.goal)+'</div>'
    +svg
    +'<div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px"><span>滑片 P：<b>'+Math.round(wiper*100)+'%</b></span><input type="range" min="0.08" max="0.92" step="0.04" value="'+wiper+'" style="flex:1;min-width:0" oninput="PhysLabs.cirWiper(this.value)"></div>'
    +'<div class="mini-note">'+(sel?'已选中 <b>'+esc(T_MAP[sel].name)+'</b>，点击目标接线柱连接正交导线（再点已连两端可拆除）':'点击两个接线柱即可用标准电路图正交导线相连；当前已连 '+wires.length+' 根导线')+'</div>'
    +'<div class="btn-row" style="margin-top:8px">'
     +'<button class="btn pri" onclick="PhysLabs.cirGrade()">闭合开关测线判分</button>'
     +'<button class="btn sm ghost" onclick="PhysLabs.cirUndo()">↩ 撤销导线</button>'
     +'<button class="btn sm ghost" onclick="PhysLabs.cirClear()">清空重接</button>'
    +'</div>'
    +'<div class="btn-row" style="margin-top:6px">'
     +'<button class="btn sm" onclick="PhysLabs.cirPreset(\'ideal\')">演示标准接法</button>'
     +'<button class="btn sm ghost" onclick="PhysLabs.cirPreset(\'wrong_io\')">内/外接对比</button>'
     +'<button class="btn sm ghost" onclick="PhysLabs.cirPreset(\'fixed_rh\')">两下端错接</button>'
     +'<button class="btn sm ghost" onclick="PhysLabs.cirPreset(\'short\')">短路警示</button>'
    +'</div>'
    +(fb?'<div class="reveal-panel '+(fb.ok?'ok':'err')+'" id="cir-feedback" style="margin-top:9px;font-size:12.5px;line-height:1.7">'+rmt(fb.msg)+'</div>':'')
    +'</div>';
  }
  return {render,setScene,tapTerm,undoWire,clearWires,setWiper,loadPreset,grade,solve};
 })();

 /* ==================== G. 磁场圆周轨迹动态探究（放缩圆 / 旋转圆 / 磁聚焦） ==================== */
 const BFieldLab=(function(){
  let mode="strip", vScale=1.15, angDeg=45, Bdir=1;
  function calcStrip(vs,dir){
   const d=100, r=d*vs, x0=95, y0=170, xc=x0+dir*r, yc=y0;
   const touch=r<=d;
   let ex,ey,theta;
   if(touch){
    theta=Math.PI; ex=x0+2*dir*r; ey=y0;
   }else{
    const cosT=(r-d)/r;
    theta=Math.asin(Math.max(-1,Math.min(1,d/r)));
    const dx=Math.sqrt(Math.max(0,r*r-d*d));
    ex=x0+dir*(r-dx); ey=y0-d;
   }
   const chord=2*r*Math.sin(theta/2);
   const tFrac=theta/(2*Math.PI);
   const sw=dir===1?1:0;
   const large=theta>Math.PI?1:0;
   const path="M "+x0+" "+y0+" A "+r.toFixed(1)+" "+r.toFixed(1)+" 0 "+large+" "+sw+" "+ex.toFixed(1)+" "+ey.toFixed(1);
   return {r,theta,chord,tFrac,ex,ey,xc,yc,path,touch,critR:d};
  }
  function calcHalf(vs,deg,dir){
   const r=65*vs, a=deg*Math.PI/180, x0=180, y0=148;
   // 粒子从 x=180 右偏上方射入右半平面 x>180：v0=(sin a, -cos a)
   const xc=x0+dir*r*Math.cos(a), yc=y0+dir*r*Math.sin(a);
   const chord=2*r*Math.sin(a);
   const ey=y0-chord, ex=x0;
   const theta=dir===1?(2*Math.PI-2*a):(2*a);
   const sw=dir===1?1:0, large=theta>Math.PI?1:0;
   const path="M "+x0+" "+y0+" A "+r.toFixed(1)+" "+r.toFixed(1)+" 0 "+large+" "+sw+" "+ex.toFixed(1)+" "+ey.toFixed(1);
   return {r,theta,chord,tFrac:theta/(2*Math.PI),ex,ey,xc,yc,path};
  }
  function calcCircle(vs,deg,dir){
   const R0=72, cx=180, cy=112, r=R0*vs, b=(deg-45)*0.65*Math.PI/180;
   const x0=cx, y0=cy+R0;
   // v0=(sin b, -cos b), 旋转+90*dir得指向圆心O'的单位向量: dir*(cos b, sin b)
   const xc=x0+dir*r*Math.cos(b), yc=y0+dir*r*Math.sin(b);
   // 圆 (cx,cy,R0) 与圆 (xc,yc,r) 求除入口点 (x0,y0) 外的另一交点
   const d=Math.hypot(xc-cx,yc-cy);
   let ex=x0, ey=y0-R0, theta=Math.PI/2;
   if(d>1e-3 && d<R0+r && d>Math.abs(R0-r)){
    const a=(R0*R0-r*r+d*d)/(2*d), h=Math.sqrt(Math.max(0,R0*R0-a*a));
    const px=cx+a*(xc-cx)/d, py=cy+a*(yc-cy)/d;
    const p1={x:px+h*(yc-cy)/d,y:py-h*(xc-cx)/d};
    const p2={x:px-h*(yc-cy)/d,y:py+h*(xc-cx)/d};
    const d1=Math.hypot(p1.x-x0,p1.y-y0), d2=Math.hypot(p2.x-x0,p2.y-y0);
    const exit=(d1>d2)?p1:p2;
    ex=exit.x; ey=exit.y;
    const phi0=Math.atan2(y0-yc,x0-xc), phi1=Math.atan2(ey-yc,ex-xc);
    let dphi=(dir===1)?(phi1-phi0):(phi0-phi1);
    while(dphi<=0) dphi+=2*Math.PI;
    while(dphi>2*Math.PI) dphi-=2*Math.PI;
    theta=dphi;
   }
   const chord=Math.hypot(ex-x0,ey-y0), sw=dir===1?1:0, large=theta>Math.PI?1:0;
   const path="M "+x0+" "+y0+" A "+r.toFixed(1)+" "+r.toFixed(1)+" 0 "+large+" "+sw+" "+ex.toFixed(1)+" "+ey.toFixed(1);
   return {r,R0,theta,chord,tFrac:theta/(2*Math.PI),ex,ey,xc,yc,path,focused:Math.abs(vs-1)<0.06};
  }

  function setMode(m){ mode=m; renderView("none"); }
  function setParam(k,v){ if(k==="v") vScale=Number(v)||1; else if(k==="a") angDeg=Number(v)||45; renderView("none"); }
  function toggleDir(){ Bdir=-Bdir; renderView("none"); }

  function render(){
   let g, bg="", note="", x0=95, y0=170;
   if(mode==="strip"){
    g=calcStrip(vScale,Bdir);
    const sym=Bdir===1?"×":"·";
    bg='<rect x="20" y="70" width="320" height="100" fill="var(--primary-soft)" opacity=".55" stroke="var(--primary)" stroke-dasharray="4 3"/>'
     +'<line x1="20" y1="70" x2="340" y2="70" stroke="var(--primary)" stroke-width="1.5"/>'
     +'<line x1="20" y1="170" x2="340" y2="170" stroke="var(--primary)" stroke-width="1.5"/>'
     +'<circle cx="'+(x0+Bdir*100)+'" cy="170" r="100" fill="none" stroke="#94A3B8" stroke-dasharray="3 3"/>'
     +'<text x="320" y="90" font-size="12" fill="var(--primary)">B('+sym+')</text>';
    note=g.touch
     ?"未穿透：\\(r \\le d\\)，粒子作半圆运动返回下边界，偏向角恒为 \\(\\pi\\)，时间恒为 \\(t=\\frac{1}{2}T\\)（与速度无关）。"
     :"已穿透上边界：\\(r > d\\)，由几何 \\(\\sin\\theta=\\frac{d}{r}=\\frac{qBd}{mv}\\)，时间 \\(t=\\frac{\\theta}{2\\pi}T\\)。";
   }else if(mode==="half"){
    x0=180; y0=148; g=calcHalf(vScale,angDeg,Bdir);
    bg='<rect x="180" y="20" width="160" height="175" fill="var(--primary-soft)" opacity=".55"/>'
     +'<line x1="180" y1="20" x2="180" y2="195" stroke="var(--primary)" stroke-width="2"/>'
     +'<text x="320" y="40" font-size="12" fill="var(--primary)">B('+(Bdir===1?'×':'·')+')</text>';
    note="直边界同侧出射具有高度对称性：偏向角 \\(\\theta="+(Bdir===1?"2\\pi-2\\alpha":"2\\alpha")+"\\)，调节速度 \\(v\\) 只放缩半径，「运动时间 \\(t=\\frac{\\theta}{2\\pi}T\\) 保持定值」！";
   }else{
    x0=180; y0=184; g=calcCircle(vScale,angDeg,Bdir);
    bg='<circle cx="180" cy="112" r="72" fill="var(--primary-soft)" opacity=".55" stroke="var(--primary)" stroke-width="1.8"/>'
     +'<circle cx="180" cy="112" r="2.5" fill="var(--primary)"/>'
     +'<text x="262" y="42" font-size="12" fill="var(--primary)">R₀ 圆形磁场 ('+(Bdir===1?'×':'·')+')</text>';
    note=g.focused
     ?"「磁聚焦条件命中」（\\(r=R_0\\)）：所有从入射点射入的粒子出射方向完全平行水平方向！"
     :"当轨迹半径与磁场半径满足 \\(r=R_0\\)（把滑块拉到 \\(1.00\\times\\)）时出现「磁聚焦/发散」奇观；偏向角 \\(\\theta="+Math.round(g.theta*180/Math.PI)+"^\\circ\\)。";
   }
   const svg='<svg viewBox="0 0 360 212" style="width:100%;height:auto;background:var(--card-alt);border:1px solid var(--border);border-radius:10px">'
    +bg
    +'<line x1="'+g.xc.toFixed(1)+'" y1="'+g.yc.toFixed(1)+'" x2="'+x0+'" y2="'+y0+'" stroke="#94A3B8" stroke-dasharray="3 2"/>'
    +'<line x1="'+g.xc.toFixed(1)+'" y1="'+g.yc.toFixed(1)+'" x2="'+g.ex.toFixed(1)+'" y2="'+g.ey.toFixed(1)+'" stroke="#94A3B8" stroke-dasharray="3 2"/>'
    +'<line x1="'+x0+'" y1="'+y0+'" x2="'+g.ex.toFixed(1)+'" y2="'+g.ey.toFixed(1)+'" stroke="#10B981" stroke-width="1.3" stroke-dasharray="4 3"/>'
    +'<path d="'+g.path+'" fill="none" stroke="#EF4444" stroke-width="2.8" stroke-linecap="round"/>'
    +'<circle cx="'+x0+'" cy="'+y0+'" r="4" fill="#4F46E5"/><circle cx="'+g.ex.toFixed(1)+'" cy="'+g.ey.toFixed(1)+'" r="4" fill="#10B981"/>'
    +'<circle cx="'+g.xc.toFixed(1)+'" cy="'+g.yc.toFixed(1)+'" r="3" fill="#F59E0B"/>'
    +'<text x="'+(g.xc+5).toFixed(1)+'" y="'+(g.yc-4).toFixed(1)+'" font-size="9" fill="#F59E0B">O′</text></svg>';
   return '<div class="card">'
    +'<div class="card-title"><span>磁场放缩圆与旋转圆探索仪</span><button class="btn sm ghost" onclick="PhysLabs.bfDir()">磁场：'+(Bdir===1?'⊗ 向里':'⊙ 向外')+'</button></div>'
    +'<div class="seg" style="margin-bottom:8px">'
     +'<button class="'+(mode==='strip'?'on':'')+'" onclick="PhysLabs.bfMode(\'strip\')">平行双边界</button>'
     +'<button class="'+(mode==='half'?'on':'')+'" onclick="PhysLabs.bfMode(\'half\')">半空间斜射</button>'
     +'<button class="'+(mode==='circle'?'on':'')+'" onclick="PhysLabs.bfMode(\'circle\')">圆形磁聚焦</button>'
    +'</div>'
    +svg
    +'<div style="margin-top:8px;font-size:12px">'
     +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:5px"><span style="width:94px">速度倍率 <b>'+vScale.toFixed(2)+'×</b></span><input type="range" min="0.40" max="2.10" step="0.05" value="'+vScale+'" style="flex:1;min-width:0" oninput="PhysLabs.bfParam(\'v\',this.value)"></div>'
     +(mode!=='strip'?'<div style="display:flex;align-items:center;gap:8px"><span style="width:94px">入射角 <b>'+angDeg+'°</b></span><input type="range" min="20" max="75" step="5" value="'+angDeg+'" style="flex:1;min-width:0" oninput="PhysLabs.bfParam(\'a\',this.value)"></div>':'')
    +'</div>'
    +'<div class="bf-grid">'
     +'<div class="bf-stat"><b>'+vScale.toFixed(2)+' d₀</b><span>轨迹半径 r</span></div>'
     +'<div class="bf-stat"><b>'+Math.round(g.theta*180/Math.PI)+'°</b><span>偏向角 θ</span></div>'
     +'<div class="bf-stat"><b>'+(g.chord/100).toFixed(2)+' d₀</b><span>运动弦长</span></div>'
     +'<div class="bf-stat"><b>'+(g.tFrac).toFixed(3)+' T</b><span>磁场内时间</span></div>'
    +'</div>'
    +'<div class="reveal-panel ok" style="margin-top:9px;font-size:12.5px;line-height:1.7">'+rmt(note)+'</div>'
    +'<div class="mini-note" style="margin-top:6px">'+rmt("核心口诀：先定圆心 \\(O'\\)（洛伦兹力与 \\(v\\) 垂直）、再求半径 \\(r=\\frac{mv}{qB}\\)、最后用偏向角 \\(\\theta\\) 算时间 \\(t=\\frac{\\theta}{2\\pi}T\\)。")+'</div>'
    +'</div>';
  }
  return {render,setMode,setParam,toggleDir,calcStrip,calcHalf,calcCircle};
 })();

 /* ==================== H. 高考方法特训：量纲/极值秒杀 + 多过程时间轴拆解 ==================== */
 const MethodLab=(function(){
  const LIMITS=[
   {
    q:"用绳吊着小球摆动时，小角度单摆周期候选式 \\(T=2\\pi\\sqrt{\\frac{g}{L}}\\) 是否合理？",
    opts:["合理，量纲就是时间 T","直接秒杀排除：量纲是 s⁻¹，且长度 L 越大周期应越长"],
    ans:1,
    exp:"量纲检算：\\([\\sqrt{g\\div L}]=\\sqrt{\\mathrm{m\\cdot s^{-2}\\div m}}=\\mathrm{s}^{-1}\\) 为频率而非时间；单摆越长摆动越慢，\\(L\\) 必须在分子：\\(T=2\\pi\\sqrt{\\frac{L}{g}}\\)。"
   },
   {
    q:"粗糙斜面上物体向上初滑的候选位移 \\(x=\\frac{v_0^2}{2g(\\sin\\theta-\\mu\\cos\\theta)}\\)（斜坡倾角 \\(\\theta\\)），如何秒杀？",
    opts:["取极端 \\(\\mu=0\\) 对，故式子正确","取极端 \\(\\theta\\to 0\\) 且 \\(\\mu>0\\)，分母变负导致位移为负！正确分母是 \\(+\\mu\\cos\\theta\\)"],
    ans:1,
    exp:"上滑时重力下滑分力与滑动摩擦力「同向」减速，合力应为 \\(mg(\\sin\\theta+\\mu\\cos\\theta)\\)。令 \\(\\theta=0\\) 平地减速若按错式会得出负分母荒谬解，1 秒排除。"
   },
   {
    q:"质量 \\(m_1\\) 以 \\(v_0\\) 弹性正碰静止的 \\(m_2\\)，碰后 \\(m_1\\) 速度 \\(v_1=\\frac{m_1-m_2}{m_1+m_2}v_0\\)，用极值检验判断是否自洽：",
    opts:["令 \\(m_2\\to\\infty\\)（撞墙）得 \\(v_1=-v_0\\)；令 \\(m_1=m_2\\) 得 \\(v_1=0\\)，均符合物理直觉，正确","应该出现负号在分子外面"],
    ans:0,
    exp:"三条特值全通：① \\(m_1=m_2\\implies v_1=0\\)（交换速度）；② \\(m_2\\gg m_1\\implies v_1\\approx -v_0\\)（原速弹回）；③ 量纲 \\([m_1\\div m_1]=1\\)，完全自洽。"
   },
   {
    q:"匀强电场偏转极板（电压 \\(U\\)，板长 \\(L\\)，间距 \\(d\\)）中粒子的偏转角正切候选式 \\(\\tan\\varphi=\\frac{qUL^2}{mdv_0^2}\\)：",
    opts:["错误！检查量纲左侧无量纲，右侧分母少了个 \\(L\\)（多了一个长度 \\(\\mathrm{m}\\)）","量纲正确"],
    ans:0,
    exp:"末态竖直速度 \\(v_y=at=\\frac{qU}{md}\\cdot\\frac{L}{v_0}\\)，故 \\(\\tan\\varphi=\\frac{v_y}{v_0}=\\frac{qUL}{mdv_0^2}\\)。记住只有侧移 \\(y\\) 才带 \\(L^2\\)，\\(\\tan\\varphi\\) 只带 \\(L^1\\)！"
   },
   {
    q:"人造卫星在半径 \\(r\\) 轨道匀速圆周运动，第一宇宙速度与轨道速度候选式 \\(v=\\sqrt{\\frac{Gm}{r}}\\)（\\(m\\) 为卫星质量）：",
    opts:["正确，卫星质量越大速度越快","秒杀排除：卫星轨道速度与自身质量无关，分子应为中心天体质量 M"],
    ans:1,
    exp:"由 \\(G\\frac{Mm}{r^2}=m\\frac{v^2}{r}\\) 约去卫星质量 \\(m\\)，得 \\(v=\\sqrt{\\frac{GM}{r}}\\)。令卫星质量变为 \\(2m\\) 轨道速度不变，立即排错。"
   }
  ];
  const TIMELINES=[
   {
    id:"conveyor",title:"水平传送带：物块无初速滑上（长度 L 足够长）",
    stages:[
     {name:"阶段① 共速前（0 → v_物 = v_带）",clues:["有滑动摩擦生热","速度从 0 线性增至 v_带"],choices:["牛顿第二定律 + 运动学/动能定理","机械能守恒定律"],ans:0,why:"传送带摩擦力做正功且存在相对摩擦生热 \\(Q=f\\cdot x_{\\text{相}}\\)，物块及系统机械能均不守恒！"},
     {name:"阶段② 共速后（v_物 = v_带）",clues:["无相对滑动趋势","摩擦力降为 0"],choices:["受力平衡做匀速直线运动","继续按 μmg 加速"],ans:0,why:"达到共同速度后静摩擦需求为 0，物块保持匀速直至离开传送带。"}
    ]
   },
   {
    id:"elastic_loop",title:"物块弹性正碰静止小球，随后小球冲上光滑圆轨道最高点",
    stages:[
     {name:"阶段① 极短碰撞过程",clues:["内力远大于外力","弹性碰撞无动能损失"],choices:["动量守恒 + 机械能守恒（一动碰一静结论）","仅列动能定理"],ans:0,why:"碰撞瞬间合外力冲量忽略，且明确弹性碰撞，必须同时联立动量守恒与机械能守恒。"},
     {name:"阶段② 沿光滑半圆轨道上升到最高点",clues:["仅有重力做功（弹力垂直速度不做功）","最高点需满足 \\(mg \\le \\frac{mv^2}{R}\\)"],choices:["机械能守恒 + 最高点向心力牛二方程","动量守恒定律"],ans:0,why:"轨面支持力对小球产生向心冲量，小球动量不守恒；但支持力始终与速度垂直不做功，故机械能守恒。"}
    ]
   },
   {
    id:"double_rod",title:"光滑导轨上动杆 M 以 v₀ 射入，带动初静止等宽杆 N（有垂直磁场 B）",
    stages:[
     {name:"阶段① 加速与减速过渡阶段（两杆速度不等）",clues:["双杆安培力大小相等方向相反","电流逐渐减小至零"],choices:["系统合外力为0，总动量守恒；不能用能量守恒求最终速度","两杆机械能总和保持不变"],ans:0,why:"两杆合外力 \\(F_M+F_N=BIL-BIL=0\\)，全程总动量守恒；部分机械能转化为焦耳热，可用动量求共同速度再反算生热 \\(Q=\\Delta E_k\\)。"},
     {name:"阶段② 达到共同速度后",clues:["回路磁通量变化率 \\(\\frac{\\Delta\\Phi}{\\Delta t}=0\\)","\\(I=0\\)"],choices:["安培力为 0，两杆共速匀速运动","继续因感应电流减速"],ans:0,why:"双杆等速同向切割时电动势等大反向，总电动势与感应电流皆为 0。"}
    ]
   }
  ];
  let tab="limit", lIdx=0, lPick=null, tIdx=0, tPicks={}, tChecked=false;

  function setTab(t){ tab=t; renderView("none"); }
  function pickLimit(i){
   lPick=i;
   const cur=LIMITS[lIdx];
   if(i===cur.ans){
    try{ if(S.recordMethod) S.recordMethod("lim_"+lIdx,true); }catch(_){}
   }
   renderView("none");
  }
  function nextLimit(){ lIdx=(lIdx+1)%LIMITS.length; lPick=null; renderView("none"); }
  function setTl(i){ tIdx=(Number(i)||0)%TIMELINES.length; tPicks={}; tChecked=false; renderView("none"); }
  function pickStage(si,ci){ if(tChecked) return; tPicks[si]=ci; renderView("none"); }
  function submitTl(){
   tChecked=true;
   const cur=TIMELINES[tIdx];
   const allOk=cur.stages.every((st,si)=>tPicks[si]===st.ans);
   if(allOk){
    try{ if(S.recordMethod) S.recordMethod("tl_"+cur.id,true); }catch(_){}
   }
   renderView("none");
  }

  function render(){
   const doneMap=(S.getStateSync()||{}).methodDone||{};
   const doneN=Object.keys(doneMap).length;
   const header='<div class="card"><div class="card-title"><span>秒杀方法与多过程拆解训练</span><span class="tag ok">掌握 '+doneN+'/8</span></div>'
    +'<div class="seg" style="margin-bottom:4px">'
     +'<button class="'+(tab==='limit'?'on':'')+'" onclick="PhysLabs.methTab(\'limit\')">量纲与极值秒杀 ('+(lIdx+1)+'/'+LIMITS.length+')</button>'
     +'<button class="'+(tab==='timeline'?'on':'')+'" onclick="PhysLabs.methTab(\'timeline\')">多过程规律配对 ('+(tIdx+1)+'/'+TIMELINES.length+')</button>'
    +'</div></div>';
   if(tab==="limit"){
    const cur=LIMITS[lIdx], picked=lPick!==null, isOk=lPick===cur.ans;
    return header+'<div class="card">'
     +'<div style="font-size:14px;line-height:1.8;font-weight:600;margin-bottom:10px">'+rmt(cur.q)+'</div>'
     +cur.opts.map((o,i)=>{
      const cls=(picked&&i===cur.ans)?"correct":(picked&&i===lPick&&!isOk?"wrong":(lPick===i?"sel":""));
      return '<div class="opt-item '+cls+'" onclick="PhysLabs.methPick('+i+')"><span class="letter">'+"AB"[i]+'</span><span>'+rmt(o)+'</span></div>';
     }).join("")
     +(picked?'<div class="reveal-panel '+(isOk?'ok':'err')+'" style="margin-top:8px;font-size:12.5px;line-height:1.7"><b>'+(isOk?'✓ 秒杀成功！':'✕ 差一点，注意辨析：')+'</b>'+rmt(cur.exp)+'</div>':'')
     +'<div class="btn-row" style="margin-top:10px"><button class="btn pri" onclick="PhysLabs.methNext()">下一题 ›</button></div>'
     +'</div>';
   }
   const cur=TIMELINES[tIdx];
   const allDone=cur.stages.every((st,si)=>tPicks[si]===st.ans);
   return header+'<div class="card">'
    +'<div class="seg" style="margin-bottom:8px">'+TIMELINES.map((x,i)=>'<button class="'+(i===tIdx?'on':'')+'" onclick="PhysLabs.methTl('+i+')">'+(i+1)+'. '+esc(x.title.slice(0,5))+'</button>').join("")+'</div>'
    +'<div style="font-size:13.5px;font-weight:700;margin-bottom:8px">'+esc(cur.title)+'</div>'
    +cur.stages.map((st,si)=>{
     const p=tPicks[si], ok=tChecked&&p===st.ans, bad=tChecked&&p!==st.ans;
     return '<div class="meth-step" style="'+(ok?'border-color:var(--ok)':(bad?'border-color:var(--err)':''))+'">'
      +'<div style="font-weight:700;font-size:13px">'+esc(st.name)+'</div>'
      +'<div class="mini-note">'+st.clues.map(c=>'• '+esc(c)).join("　")+'</div>'
      +'<div class="meth-picks">'+st.choices.map((ch,ci)=>'<span class="cause-chip '+(p===ci?'on':'')+'" onclick="PhysLabs.methStagePick('+si+','+ci+')">'+esc(ch)+'</span>').join("")+'</div>'
      +(tChecked?'<div class="mini-note" style="margin-top:6px;color:'+(ok?'var(--ok)':'var(--err)')+'">'+(ok?'✓ 配对正确：':'✕ 陷阱提醒：')+rmt(st.why)+'</div>':'')
     +'</div>';
    }).join("")
    +'<div class="btn-row" style="margin-top:9px">'
     +(tChecked?'<button class="btn pri" onclick="PhysLabs.methTl('+(tIdx+1)+')">切换下一多过程 ›</button>':'<button class="btn pri" onclick="PhysLabs.methStageSubmit()">校验各阶段规律</button>')
    +'</div>'
    +(tChecked?'<div class="reveal-panel '+(allDone?'ok':'err')+'" style="margin-top:8px">'+(allDone?'多过程规律与守恒判据全对！':'请注意摩擦生热、碰撞与支撑力冲量导致的守恒条件破坏。')+'</div>':'')
    +'</div>';
  }
  return {render,setTab,pickLimit,nextLimit,setTl,pickStage,submitTl};
 })();

 global.PhysAudio=PhysAudio;

 /* ==================== I. 图像 ↔ 物理情景双向联动实验室 (GraphMotionLab) ==================== */
 const GraphMotionLab=(function(){
  var mode="vt", tFrac=0.55, segState=[1,0,-1], rodSpd=4, Bval=1.2, Rval=2.0, loadR=2.0;
  function calc(m, opts){
   var o=opts||{};
   if(m==="em"){
    var B=(o.B!==undefined)?o.B:Bval, v=(o.v!==undefined)?o.v:rodSpd, R=(o.R!==undefined)?o.R:Rval, L=0.5, width=1.6, frac=(o.t!==undefined)?o.t:tFrac;
    var xmax=3.2, x=frac*xmax, inField=(x>=0.6 && x<=0.6+width), E=inField?(B*L*v):0, I=E/R;
    var phi=0; if(x>0.6) phi=B*L*Math.min(width, x-0.6);
    var q=phi/R;
    return {mode:"em",x:x,inField:inField,B:B,L:L,v:v,R:R,E:E,I:I,phi:phi,q:q,t:x/v};
   }
   if(m==="ui"){
    var E0=6.0, r0=2.0, Rl=(o.R!==undefined)?o.R:loadR;
    var Iu=E0/(Rl+r0), Uu=Iu*Rl, P=Uu*Iu, eta=Rl/(Rl+r0)*100, Pmax=E0*E0/(4*r0);
    return {mode:"ui",E:E0,r:r0,R:Rl,I:Iu,U:Uu,P:P,eta:eta,Pmax:Pmax};
   }
   var sgs=o.segs||segState, fracT=(o.t!==undefined)?o.t:tFrac;
   var T=6.0, tc=fracT*T, dt=2.0, v=2.0, x=0, aCur=0, segEnds=[2,4,6], vHist=[v], xHist=[0];
   for(var k=0;k<3;k++){
    var ak=sgs[k]*2.0;
    vHist.push(v+ak*dt);
    xHist.push(xHist[k]+v*dt+0.5*ak*dt*dt);
    v=vHist[k+1];
   }
   v=2.0; x=0;
   for(var k=0;k<3;k++){
    var t0=k*dt, t1=(k+1)*dt, ak=sgs[k]*2.0;
    if(tc<=t0) break;
    var tau=Math.min(tc,t1)-t0;
    x+=v*tau+0.5*ak*tau*tau;
    v+=ak*tau;
    aCur=ak;
   }
   return {mode:"vt",t:tc,T:T,v:v,x:x,a:aCur,segs:sgs,vHist:vHist,xHist:xHist};
  }
  function setMode(m){ mode=m; renderView(); }
  function setScrub(v){ tFrac=Math.max(0,Math.min(1,Number(v))); renderView(); }
  function setRod(k,v){ if(k==="B") Bval=Number(v); if(k==="v") rodSpd=Number(v); if(k==="R") Rval=Number(v); if(k==="loadR") loadR=Number(v); renderView(); }
  function cycleSeg(idx){
   segState[idx]=(segState[idx]===1?0:(segState[idx]===0?-1:1));
   if(typeof S!=="undefined"&&S.recordConcept) S.recordConcept("gm_vt",true);
   renderView();
  }
  function render(){
   var c=calc(mode,{});
   var topBar='<div class="card"><div class="card-title"><span>图像 ↔ 情景双向联动实验室</span><span class="tag pri">斜率与面积同步</span></div>'
    +'<div class="seg" style="margin-bottom:8px">'
    +'<button class="'+(mode==="vt"?"on":"")+'" onclick="PhysLabs.graphMode(\'vt\')">v-t 与滑块运动</button>'
    +'<button class="'+(mode==="em"?"on":"")+'" onclick="PhysLabs.graphMode(\'em\')">Φ-t / E-t 电磁感应</button>'
    +'<button class="'+(mode==="ui"?"on":"")+'" onclick="PhysLabs.graphMode(\'ui\')">U-I 面积与输出功率</button>'
    +'</div>';
   if(mode==="vt"){
    var W=360, px=34, pw=300, midY=128, vScale=6.5;
    var pts=[], poly=['M '+px+' '+midY];
    for(var i=0;i<=3;i++){
     var sx=px+i*(pw/3), sy=midY-c.vHist[i]*vScale;
     pts.push([sx,sy]); poly.push('L '+sx.toFixed(1)+' '+sy.toFixed(1));
    }
    var curX=px+(c.t/c.T)*pw, curY=midY-c.v*vScale;
    var areaPts=['M '+px+' '+midY];
    for(var k=0;k<3;k++){
     var t0=k*2, t1=(k+1)*2;
     if(c.t>=t1){ areaPts.push('L '+pts[k][0].toFixed(1)+' '+pts[k][1].toFixed(1)); areaPts.push('L '+pts[k+1][0].toFixed(1)+' '+pts[k+1][1].toFixed(1)); }
     else if(c.t>t0){ areaPts.push('L '+pts[k][0].toFixed(1)+' '+pts[k][1].toFixed(1)); areaPts.push('L '+curX.toFixed(1)+' '+curY.toFixed(1)); break; }
     else break;
    }
    areaPts.push('L '+curX.toFixed(1)+' '+midY+' Z');
    var bx=40+Math.max(0,Math.min(270,(c.x/32)*270));
    var aPts=[];
    for(var k=0;k<3;k++){
     var x0=px+k*(pw/3), x1=px+(k+1)*(pw/3), ay=204-c.segs[k]*16;
     aPts.push('<line x1="'+x0.toFixed(1)+'" y1="'+ay+'" x2="'+x1.toFixed(1)+'" y2="'+ay+'" stroke="var(--accent)" stroke-width="2.4"/>');
    }
    var svg='<svg class="c-svg" viewBox="0 0 360 236" xmlns="http://www.w3.org/2000/svg">'
     +'<defs><marker id="gmAr" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L5 3 L0 6 z" fill="#4f46e5"/></marker></defs>'
     +'<rect x="20" y="10" width="320" height="44" rx="8" fill="var(--card)" stroke="var(--border)"/>'
     +'<line x1="34" y1="42" x2="326" y2="42" stroke="var(--fg)" stroke-width="1.6"/>'
     +'<rect x="'+bx.toFixed(1)+'" y="22" width="22" height="20" rx="3" fill="var(--primary)" opacity=".88"/>'
     +'<line x1="'+(bx+11).toFixed(1)+'" y1="32" x2="'+(bx+11+Math.max(-28,Math.min(28,c.v*4.5))).toFixed(1)+'" y2="32" stroke="var(--warn)" stroke-width="2" marker-end="url(#gmAr)"/>'
     +'<text x="26" y="21" font-size="9.5" font-weight="700" fill="var(--muted)">物理赛道：x='+c.x.toFixed(1)+' m</text>'
     +'<path d="'+areaPts.join(" ")+'" fill="var(--primary)" opacity=".2"/>'
     +'<line x1="'+px+'" y1="68" x2="'+px+'" y2="174" stroke="var(--muted)" stroke-width="1.4"/>'
     +'<line x1="'+px+'" y1="'+midY+'" x2="'+(px+pw+10)+'" y2="'+midY+'" stroke="var(--muted)" stroke-width="1.4"/>'
     +'<text x="'+(px-5)+'" y="76" text-anchor="end" font-size="9" font-weight="700" fill="var(--fg)">v</text>'
     +'<text x="'+(px+pw+12)+'" y="'+(midY+3)+'" font-size="9" fill="var(--muted)">t/s</text>'
     +'<path d="'+poly.join(" ")+'" fill="none" stroke="var(--primary)" stroke-width="2.4"/>'
     +'<line x1="'+curX.toFixed(1)+'" y1="70" x2="'+curX.toFixed(1)+'" y2="222" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 3"/>'
     +'<circle cx="'+curX.toFixed(1)+'" cy="'+curY.toFixed(1)+'" r="4.5" fill="var(--err)"/>'
     +'<text x="190" y="84" text-anchor="middle" font-size="9" fill="var(--primary)">阴影面积 = 位移 x（横轴下方记负值）</text>'
     +'<line x1="'+px+'" y1="184" x2="'+px+'" y2="226" stroke="var(--muted)" stroke-width="1.2"/>'
     +'<line x1="'+px+'" y1="204" x2="'+(px+pw+10)+'" y2="204" stroke="var(--muted)" stroke-width="1.2"/>'
     +'<text x="'+(px-5)+'" y="207" text-anchor="end" font-size="9" font-weight="700" fill="var(--accent)">a</text>'
     +aPts.join("")
     +'</svg>';
    var nm=["匀加速 (+2)","匀速 (0)","匀减 (-2)"];
    var btns=[0,1,2].map(function(i){
     var lbl=c.segs[i]===1?nm[0]:(c.segs[i]===0?nm[1]:nm[2]);
     return '<button class="btn sm" style="flex:1" onclick="PhysLabs.graphSeg('+i+')">段'+(i+1)+'：'+lbl+'</button>';
    }).join("");
    return topBar+svg
     +'<div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px"><span>游标 t：<b>'+c.t.toFixed(2)+' s</b></span><input type="range" min="0" max="1" step="0.02" value="'+tFrac+'" style="flex:1;min-width:0" oninput="PhysLabs.graphScrub(this.value)"></div>'
     +'<div style="display:flex;gap:6px;margin-top:7px">'+btns+'</div>'
     +'<div class="bf-grid"><div class="bf-stat"><b>'+c.t.toFixed(2)+' s</b><span>时刻 t</span></div><div class="bf-stat"><b>'+c.v.toFixed(1)+' m/s</b><span>速度 v</span></div><div class="bf-stat"><b>'+c.a.toFixed(1)+' m/s²</b><span>切线斜率 a</span></div><div class="bf-stat"><b>'+c.x.toFixed(1)+' m</b><span>积分面积 x</span></div></div>'
     +'<div class="mini-note">物理直觉：v-t 折线斜率直接决定下方 a-t 台阶高度；v 过零点后，横轴以下面积对应向反方向折返位移。</div></div>';
   }
   if(mode==="em"){
    var rx=36+c.x/3.2*268, f0=36+0.6/3.2*268, f1=36+2.2/3.2*268;
    var svg='<svg class="c-svg" viewBox="0 0 360 232" xmlns="http://www.w3.org/2000/svg">'
     +'<text x="'+((f0+f1)/2).toFixed(1)+'" y="14" text-anchor="middle" font-size="10" font-weight="700" fill="var(--primary)">匀强磁场 B = '+c.B.toFixed(1)+' T</text>'
     +'<rect x="'+f0.toFixed(1)+'" y="20" width="'+(f1-f0).toFixed(1)+'" height="56" fill="var(--primary-soft)" stroke="var(--primary)" stroke-dasharray="4 3"/>'
     +'<line x1="28" y1="28" x2="328" y2="28" stroke="var(--fg)" stroke-width="1.8"/><line x1="28" y1="68" x2="328" y2="68" stroke="var(--fg)" stroke-width="1.8"/>'
     +'<line x1="28" y1="28" x2="28" y2="68" stroke="var(--fg)" stroke-width="1.8"/><rect x="21" y="40" width="14" height="16" fill="var(--card)" stroke="var(--primary)"/><text x="28" y="51" text-anchor="middle" font-size="8.5" fill="var(--primary)">R</text>'
     +'<text x="'+((f0+f1)/2).toFixed(1)+'" y="51" text-anchor="middle" font-size="12" fill="var(--primary)" opacity=".55">×  ×  ×  ×</text>'
     +'<rect x="'+rx.toFixed(1)+'" y="24" width="7" height="48" rx="2" fill="'+(c.inField?'var(--warn)':'var(--muted)')+'"/>'
     +'<line x1="40" y1="104" x2="40" y2="156" stroke="var(--muted)"/><line x1="40" y1="156" x2="328" y2="156" stroke="var(--muted)"/>'
     +'<text x="34" y="112" text-anchor="end" font-size="9" fill="var(--primary)">Φ</text>'
     +'<polyline points="40,156 '+f0.toFixed(1)+',156 '+f1.toFixed(1)+',108 320,108" fill="none" stroke="var(--primary)" stroke-width="2.2"/>'
     +'<line x1="40" y1="174" x2="40" y2="220" stroke="var(--muted)"/><line x1="40" y1="218" x2="328" y2="218" stroke="var(--muted)"/>'
     +'<text x="34" y="184" text-anchor="end" font-size="9" fill="var(--err)">E</text>'
     +'<rect x="'+f0.toFixed(1)+'" y="182" width="'+(f1-f0).toFixed(1)+'" height="36" fill="var(--err)" opacity="'+(c.inField?'.26':'.10')+'"/>'
     +'<polyline points="40,218 '+f0.toFixed(1)+',218 '+f0.toFixed(1)+',182 '+f1.toFixed(1)+',182 '+f1.toFixed(1)+',218 320,218" fill="none" stroke="var(--err)" stroke-width="2.1"/>'
     +'<line x1="'+rx.toFixed(1)+'" y1="20" x2="'+rx.toFixed(1)+'" y2="222" stroke="var(--ok)" stroke-width="1.3" stroke-dasharray="3 3"/>'
     +'</svg>';
    return topBar+svg
     +'<div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px"><span>导棒位置：<b>'+c.x.toFixed(2)+' m</b></span><input type="range" min="0" max="1" step="0.02" value="'+tFrac+'" style="flex:1;min-width:0" oninput="PhysLabs.graphScrub(this.value)"></div>'
     +'<div class="anim-sl-row"><label>磁感应 B</label><input type="range" min="0.4" max="2.4" step="0.2" value="'+Bval+'" oninput="PhysLabs.graphSet(\'B\',this.value)"><span>'+Bval.toFixed(1)+' T</span></div>'
     +'<div class="anim-sl-row"><label>拉棒速度 v</label><input type="range" min="1" max="8" step="0.5" value="'+rodSpd+'" oninput="PhysLabs.graphSet(\'v\',this.value)"><span>'+rodSpd.toFixed(1)+' m/s</span></div>'
     +'<div class="bf-grid"><div class="bf-stat"><b>'+c.phi.toFixed(2)+' Wb</b><span>累计磁通 Φ</span></div><div class="bf-stat"><b>'+c.E.toFixed(2)+' V</b><span>E=ΔΦ÷Δt</span></div><div class="bf-stat"><b>'+c.I.toFixed(2)+' A</b><span>感应电流 I</span></div><div class="bf-stat"><b>'+c.q.toFixed(2)+' C</b><span>通过电荷 q</span></div></div>'
     +'<div class="mini-note">对照结论：Φ-t 图斜率决定瞬时电动势 E；只穿过匀强区才有电流，总电荷量 q = ΔΦ÷R 只与磁通变化相关而与速度 v 无关！</div></div>';
   }
   var maxI=3.0, maxU=6.0, px=46, py=20, pw=260, ph=150;
   var ix=px+(c.I/maxI)*pw, uy=py+ph-(c.U/maxU)*ph, wRect=ix-px, hRect=(py+ph)-uy;
   var pSvg='<svg class="c-svg" viewBox="0 0 360 198" xmlns="http://www.w3.org/2000/svg">'
    +'<rect x="'+px+'" y="'+uy.toFixed(1)+'" width="'+wRect.toFixed(1)+'" height="'+hRect.toFixed(1)+'" fill="var(--ok)" opacity=".22" stroke="var(--ok)" stroke-dasharray="4 3"/>'
    +'<line x1="'+px+'" y1="'+py+'" x2="'+px+'" y2="'+(py+ph)+'" stroke="var(--muted)" stroke-width="1.6"/>'
    +'<line x1="'+px+'" y1="'+(py+ph)+'" x2="'+(px+pw+14)+'" y2="'+(py+ph)+'" stroke="var(--muted)" stroke-width="1.6"/>'
    +'<line x1="'+px+'" y1="'+py+'" x2="'+(px+pw)+'" y2="'+(py+ph)+'" stroke="var(--primary)" stroke-width="2.4"/>'
    +'<circle cx="'+ix.toFixed(1)+'" cy="'+uy.toFixed(1)+'" r="5.2" fill="var(--err)"/>'
    +'<text x="'+(px+wRect/2).toFixed(1)+'" y="'+(uy+hRect/2+4).toFixed(1)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ok)">面积 P出='+c.P.toFixed(2)+' W</text>'
    +'<text x="'+(px-6)+'" y="'+(py+4)+'" text-anchor="end" font-size="9.5" fill="var(--fg)">E=6V</text>'
    +'<text x="'+(px+pw)+'" y="'+(py+ph+14)+'" text-anchor="middle" font-size="9.5" fill="var(--fg)">I短路=3A</text>'
    +'<text x="172" y="28" font-size="9.2" fill="var(--muted)">Pmax = E²÷(4r) = '+c.Pmax.toFixed(2)+' W（R=r=2Ω）</text>'
    +'</svg>';
   return topBar+pSvg
    +'<div class="anim-sl-row" style="margin-top:8px"><label>外电阻 R</label><input type="range" min="0.4" max="8.0" step="0.2" value="'+loadR+'" oninput="PhysLabs.graphSet(\'loadR\',this.value)"><span>'+loadR.toFixed(1)+' Ω</span></div>'
    +'<div class="bf-grid"><div class="bf-stat"><b>'+c.I.toFixed(2)+' A</b><span>电流 I</span></div><div class="bf-stat"><b>'+c.U.toFixed(2)+' V</b><span>路端 U</span></div><div class="bf-stat"><b>'+c.P.toFixed(2)+' W</b><span>输出 P出</span></div><div class="bf-stat"><b>'+c.eta.toFixed(0)+'%</b><span>电源效率 η</span></div></div>'
    +'<div class="mini-note">几何直觉：闭合电路 U-I 直线下最大内接矩形在「外接中点」(R=r)处取到，此时 P出 最大但效率 η=50%。</div></div>';
  }
  return {render:render,setMode:setMode,setScrub:setScrub,setRod:setRod,cycleSeg:cycleSeg,calc:calc};
 })();

 /* ==================== J. 等效电路自动揉直步进器 (EqCircuitLab) ==================== */
 const EqCircuitLab=(function(){
  var CASES=[
   {
    id:"meter_mix", title:"1. 含表混联判定",
    desc:"看似 R₁、R₂、R₃ 纠缠在同一框里，用「去表 → 标等势 → 拉直 → 回挂」四步一眼看穿串并联。",
    ask:"最终化简后，R₁、R₂、R₃ 的真实连接关系及 (V) 测量对象是？",
    opts:["三电阻串联，V 测电源路端电压","R₁ 与 R₂ 并联后再与 R₃ 串联，V 测并联段电压","R₂ 与 R₃ 并联后与 R₁ 串联，A 测 R₁ 电流"], ans:1,
    why:"用理想电流表短接、电压表摘除并标注节点电势后，R₁ 与 R₂ 共同跨接在电势区间 φ₁-φ₂ 之间（并联），再串联 R₃ 回负极；电压表跨接 φ₁-φ₂，正测并联部分电压。",
    steps:[
     {name:"原混淆图",note:"绕线穿过 R₁ 与 R₂，且电流表 (A) 和电压表 (V) 混在一起。"},
     {name:"去表简化",note:"将理想电压表 (V) 暂视作断路摘除，理想电流表 (A) 暂视作无阻导线。"},
     {name:"等势标色",note:"左侧导线共等势点 a（红），中间汇合节点共等势点 b（蓝），右回负极点 c（绿）。"},
     {name:"揉直+回挂",note:"R₁、R₂ 都接在红 a—蓝 b 间（并联），串联 R₃（蓝 b—绿 c），再挂回 V 与 A。"}
    ]
   },
   {
    id:"bridge_short", title:"2. 绕线短接/全并联",
    desc:"上下多出两条交叉导线，看似复杂电桥，其实三个电阻全挂在同一对正负等势点上！",
    ask:"经等势节点合并后，R₁、R₂、R₃ 与电源构成什么连接？",
    opts:["R₁ 被导线完全短路","三个电阻 R₁、R₂、R₃ 纯并联","R₁ 与 R₂ 串联后与 R₃ 并联"], ans:1,
    why:"上下两根导线把四个节点分成红（φ正）与蓝（φ负）两组等势点，每个电阻左端连红、右端连蓝，完全并联！",
    steps:[
     {name:"原交叉图",note:"R₁、R₂、R₃ 串联主干之外，多了两根跨线把节点斜连在一起。"},
     {name:"标红负导线",note:"紧盯从电源正极直接连出的实心导线，凡能无阻碍到达的节点全标为等势红点 a。"},
     {name:"标蓝等势点",note:"另一组紧连电源负极的跨越导线节点全标为等势蓝点 b。"},
     {name:"拉开纯并联",note:"确认每个电阻两端分别为 a、b，一键摆成标准三支路并联电路。"}
    ]
   },
   {
    id:"pot_div", title:"3. 滑变分压等效拆解",
    desc:"滑动变阻器分压接法中，滑片 P 把变阻器分为 R左、R右 两段，其中一段直接与负载 R_L 并联。",
    ask:"当滑片 P 向右滑动时，并联总阻及灯泡两端电压 U_L 如何变化？",
    opts:["P 右移使 R左 与 R_L 并联部分增大，分压增大 U_L 升高","P 右移使 R_L 被短路，U_L 降为 0","U_L 只取决于电源电动势，与滑片无关"], ans:0,
    why:"等效揉直为「(R左 // R_L) 再与 R右 串联」：P 右移时 R左 增大、并联总电阻增大，同时 R右 减小，根据串联分压可知 U_L 明显增大。",
    steps:[
     {name:"分压原图",note:"电源接变阻器全长两端，负载 R_L 一端接左下 L，另一端接滑片 P。"},
     {name:"切分 R左/R右",note:"把滑动变阻器沿滑片 P 切成左段 R左 与右段 R右 两个等效电阻。"},
     {name:"等势标出支路",note:"左端与负载左同为等势红点 a，滑片 P 与负载右同为等势蓝点 b。"},
     {name:"等效串并联",note:"清晰呈现在 R_L 与 R左 并联后，再与剩余电阻 R右 串联分压的标准框架。"}
    ]
   }
  ];
  var idx=0, step=0, picked=-1;
  function setScene(i){ idx=((i%CASES.length)+CASES.length)%CASES.length; step=0; picked=-1; renderView(); }
  function setStep(s){ step=Math.max(0,Math.min(3,s)); renderView(); }
  function pickAns(k){ picked=k; if(k===CASES[idx].ans && typeof S!=="undefined"&&S.recordConcept) S.recordConcept("eqcir_"+CASES[idx].id,true); renderView(); }
  function drawCaseSvg(c, st){
   var s='<svg class="c-svg" viewBox="0 0 360 194" xmlns="http://www.w3.org/2000/svg">';
   if(c.id==="meter_mix"){
    if(st<3){
     var wCol=st>=2?"var(--err)":"var(--fg)", mCol=st>=2?"var(--primary)":"var(--fg)", rCol=st>=2?"var(--ok)":"var(--fg)";
     var showV=st===0;
     s+='<line x1="60" y1="54" x2="108" y2="54" stroke="'+wCol+'" stroke-width="2"/><rect x="108" y="45" width="38" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="127" y="58" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₁</text><line x1="146" y1="54" x2="202" y2="54" stroke="'+mCol+'" stroke-width="2"/>';
     s+='<line x1="84" y1="54" x2="84" y2="104" stroke="'+wCol+'" stroke-width="2"/><line x1="84" y1="104" x2="112" y2="104" stroke="'+wCol+'" stroke-width="2"/>';
     if(st===1){ s+='<line x1="112" y1="104" x2="146" y2="104" stroke="var(--muted)" stroke-dasharray="4 3" stroke-width="2"/><text x="129" y="96" text-anchor="middle" font-size="8.5" fill="var(--muted)">A 视为导线</text>'; }
     else{ s+='<circle cx="129" cy="104" r="10" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/><text x="129" y="108" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--primary)">A</text>'; }
     s+='<line x1="139" y1="104" x2="160" y2="104" stroke="'+wCol+'" stroke-width="2"/><rect x="160" y="95" width="36" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="178" y="108" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₂</text><line x1="196" y1="104" x2="202" y2="104" stroke="'+mCol+'" stroke-width="2"/><line x1="202" y1="54" x2="202" y2="104" stroke="'+mCol+'" stroke-width="2"/>';
     s+='<line x1="202" y1="78" x2="232" y2="78" stroke="'+mCol+'" stroke-width="2"/><rect x="232" y="69" width="38" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="251" y="82" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₃</text><line x1="270" y1="78" x2="306" y2="78" stroke="'+rCol+'" stroke-width="2"/><line x1="306" y1="78" x2="306" y2="152" stroke="'+rCol+'" stroke-width="2"/>';
     s+='<line x1="60" y1="54" x2="60" y2="152" stroke="'+wCol+'" stroke-width="2"/><line x1="60" y1="152" x2="166" y2="152" stroke="'+wCol+'" stroke-width="2"/><line x1="178" y1="152" x2="306" y2="152" stroke="'+rCol+'" stroke-width="2"/>';
     s+='<line x1="166" y1="142" x2="166" y2="162" stroke="var(--primary)" stroke-width="2"/><line x1="178" y1="146" x2="178" y2="158" stroke="var(--fg)" stroke-width="3"/><text x="172" y="176" text-anchor="middle" font-size="9" fill="var(--muted)">E</text>';
     s+='<line x1="84" y1="54" x2="84" y2="26" stroke="var(--ok)" stroke-width="1.3" '+(showV?'':'stroke-dasharray="3 3" opacity=".35"')+'/><line x1="202" y1="54" x2="202" y2="26" stroke="var(--ok)" stroke-width="1.3" '+(showV?'':'stroke-dasharray="3 3" opacity=".35"')+'/><line x1="84" y1="26" x2="132" y2="26" stroke="var(--ok)" '+(showV?'':'opacity=".35"')+'/><line x1="156" y1="26" x2="202" y2="26" stroke="var(--ok)" '+(showV?'':'opacity=".35"')+'/><circle cx="144" cy="26" r="10" fill="var(--card)" stroke="var(--ok)" '+(showV?'':'opacity=".35"')+'/><text x="144" y="30" text-anchor="middle" font-size="9" font-weight="700" fill="var(--ok)">'+(showV?'V':'V摘除')+'</text>';
     if(st>=2) s+='<circle cx="84" cy="54" r="4" fill="var(--err)"/><text x="72" y="48" font-size="9.5" font-weight="700" fill="var(--err)">a</text><circle cx="202" cy="78" r="4" fill="var(--primary)"/><text x="208" y="68" font-size="9.5" font-weight="700" fill="var(--primary)">b</text><circle cx="306" cy="78" r="4" fill="var(--ok)"/><text x="313" y="82" font-size="9.5" font-weight="700" fill="var(--ok)">c</text>';
    } else {
     s+='<text x="180" y="20" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">标准等效拓扑：(R₁ // R₂) + R₃，V 测 ab 并联端</text>';
     s+='<line x1="50" y1="88" x2="82" y2="88" stroke="var(--err)" stroke-width="2"/><circle cx="82" cy="88" r="4" fill="var(--err)"/><text x="74" y="80" font-size="9" fill="var(--err)">a</text>';
     s+='<line x1="82" y1="88" x2="82" y2="58" stroke="var(--fg)" stroke-width="1.8"/><line x1="82" y1="58" x2="114" y2="58" stroke="var(--fg)" stroke-width="1.8"/><rect x="114" y="49" width="44" height="18" fill="var(--card)" stroke="var(--primary)"/><text x="136" y="62" text-anchor="middle" font-size="9.5" fill="var(--primary)">R₁</text><line x1="158" y1="58" x2="190" y2="58" stroke="var(--fg)" stroke-width="1.8"/><line x1="190" y1="58" x2="190" y2="88" stroke="var(--fg)" stroke-width="1.8"/>';
     s+='<line x1="82" y1="88" x2="82" y2="114" stroke="var(--fg)" stroke-width="1.8"/><line x1="82" y1="114" x2="100" y2="114" stroke="var(--fg)" stroke-width="1.8"/><circle cx="110" cy="114" r="9" fill="var(--card)" stroke="var(--primary)"/><text x="110" y="117" text-anchor="middle" font-size="8.5" fill="var(--primary)">A</text><line x1="119" y1="114" x2="132" y2="114" stroke="var(--fg)" stroke-width="1.8"/><rect x="132" y="105" width="40" height="18" fill="var(--card)" stroke="var(--primary)"/><text x="152" y="118" text-anchor="middle" font-size="9.5" fill="var(--primary)">R₂</text><line x1="172" y1="114" x2="190" y2="114" stroke="var(--fg)" stroke-width="1.8"/><line x1="190" y1="114" x2="190" y2="88" stroke="var(--fg)" stroke-width="1.8"/>';
     s+='<circle cx="190" cy="88" r="4" fill="var(--primary)"/><text x="195" y="80" font-size="9" fill="var(--primary)">b</text><line x1="190" y1="88" x2="226" y2="88" stroke="var(--fg)" stroke-width="2"/><rect x="226" y="79" width="44" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="248" y="92" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₃</text><line x1="270" y1="88" x2="310" y2="88" stroke="var(--ok)" stroke-width="2"/>';
     s+='<line x1="82" y1="88" x2="82" y2="34" stroke="var(--ok)" stroke-dasharray="3 2"/><line x1="190" y1="88" x2="190" y2="34" stroke="var(--ok)" stroke-dasharray="3 2"/><line x1="82" y1="34" x2="124" y2="34" stroke="var(--ok)"/><line x1="148" y1="34" x2="190" y2="34" stroke="var(--ok)"/><circle cx="136" cy="34" r="10" fill="var(--card)" stroke="var(--ok)"/><text x="136" y="38" text-anchor="middle" font-size="9" font-weight="700" fill="var(--ok)">V</text>';
     s+='<line x1="50" y1="88" x2="50" y2="156" stroke="var(--err)" stroke-width="1.8"/><line x1="310" y1="88" x2="310" y2="156" stroke="var(--ok)" stroke-width="1.8"/><line x1="50" y1="156" x2="168" y2="156" stroke="var(--err)" stroke-width="1.8"/><line x1="180" y1="156" x2="310" y2="156" stroke="var(--ok)" stroke-width="1.8"/><line x1="168" y1="146" x2="168" y2="166" stroke="var(--primary)" stroke-width="2"/><line x1="180" y1="150" x2="180" y2="162" stroke="var(--fg)" stroke-width="3"/>';
    }
   } else if(c.id==="bridge_short"){
    if(st<3){
     var aC=st>=1?"var(--err)":"var(--fg)", bC=st>=2?"var(--primary)":"var(--fg)";
     s+='<line x1="56" y1="90" x2="86" y2="90" stroke="'+aC+'" stroke-width="2"/>';
     s+='<rect x="86" y="81" width="42" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="107" y="94" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₁</text>';
     s+='<line x1="128" y1="90" x2="158" y2="90" stroke="'+bC+'" stroke-width="2"/>';
     s+='<rect x="158" y="81" width="42" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="179" y="94" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₂</text>';
     s+='<line x1="200" y1="90" x2="230" y2="90" stroke="'+aC+'" stroke-width="2"/>';
     s+='<rect x="230" y="81" width="42" height="18" fill="var(--card)" stroke="var(--fg)"/><text x="251" y="94" text-anchor="middle" font-size="9.5" fill="var(--fg)">R₃</text>';
     s+='<line x1="272" y1="90" x2="306" y2="90" stroke="'+bC+'" stroke-width="2"/>';
     s+='<path d="M72 90 L72 48 L215 48 L215 90" fill="none" stroke="'+aC+'" stroke-width="2"/>';
     s+='<path d="M143 90 L143 128 L290 128 L290 90" fill="none" stroke="'+bC+'" stroke-width="2"/>';
     s+='<line x1="56" y1="90" x2="56" y2="158" stroke="'+aC+'" stroke-width="2"/><line x1="306" y1="90" x2="306" y2="158" stroke="'+bC+'" stroke-width="2"/><line x1="56" y1="158" x2="170" y2="158" stroke="'+aC+'" stroke-width="2"/><line x1="182" y1="158" x2="306" y2="158" stroke="'+bC+'" stroke-width="2"/><line x1="170" y1="148" x2="170" y2="168" stroke="var(--primary)" stroke-width="2"/><line x1="182" y1="152" x2="182" y2="164" stroke="var(--fg)" stroke-width="3"/>';
     if(st>=1){ s+='<circle cx="72" cy="90" r="3.6" fill="var(--err)"/><circle cx="215" cy="90" r="3.6" fill="var(--err)"/><text x="72" y="42" text-anchor="middle" font-size="9" fill="var(--err)">等势 a</text>'; }
     if(st>=2){ s+='<circle cx="143" cy="90" r="3.6" fill="var(--primary)"/><circle cx="290" cy="90" r="3.6" fill="var(--primary)"/><text x="215" y="142" text-anchor="middle" font-size="9" fill="var(--primary)">等势 b</text>'; }
    } else {
     s+='<text x="180" y="20" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">三个电阻全接在红 a — 蓝 b 间：标准并联！</text>';
     [46,82,118].forEach(function(yy,k){
      s+='<line x1="90" y1="'+yy+'" x2="152" y2="'+yy+'" stroke="var(--fg)" stroke-width="1.8"/><rect x="152" y="'+(yy-9)+'" width="56" height="18" fill="var(--card)" stroke="var(--primary)"/><text x="180" y="'+(yy+4)+'" text-anchor="middle" font-size="9.5" fill="var(--primary)">R'+(k+1)+'</text><line x1="208" y1="'+yy+'" x2="270" y2="'+yy+'" stroke="var(--fg)" stroke-width="1.8"/>';
     });
     s+='<line x1="90" y1="46" x2="90" y2="160" stroke="var(--err)" stroke-width="2.2"/><line x1="270" y1="46" x2="270" y2="160" stroke="var(--primary)" stroke-width="2.2"/><line x1="90" y1="160" x2="174" y2="160" stroke="var(--err)" stroke-width="2"/><line x1="186" y1="160" x2="270" y2="160" stroke="var(--primary)" stroke-width="2"/><line x1="174" y1="150" x2="174" y2="170" stroke="var(--primary)" stroke-width="2"/><line x1="186" y1="154" x2="186" y2="166" stroke="var(--fg)" stroke-width="3"/>';
     s+='<circle cx="90" cy="82" r="4" fill="var(--err)"/><text x="78" y="85" font-size="9" fill="var(--err)">a</text><circle cx="270" cy="82" r="4" fill="var(--primary)"/><text x="278" y="85" font-size="9" fill="var(--primary)">b</text>';
    }
   } else {
    if(st<3){
     var colL=st>=1?"var(--warn)":"var(--fg)", colR=st>=1?"var(--ok)":"var(--fg)";
     s+='<line x1="68" y1="108" x2="108" y2="108" stroke="var(--err)" stroke-width="2"/><rect x="108" y="100" width="70" height="16" fill="var(--card)" stroke="'+colL+'" stroke-width="1.8"/><rect x="178" y="100" width="70" height="16" fill="var(--card)" stroke="'+colR+'" stroke-width="1.8"/><line x1="248" y1="108" x2="292" y2="108" stroke="var(--ok)" stroke-width="2"/>';
     s+='<text x="143" y="111" text-anchor="middle" font-size="8.5" fill="'+colL+'">'+(st>=1?'R左':'Rₚ')+'</text><text x="213" y="111" text-anchor="middle" font-size="8.5" fill="'+colR+'">'+(st>=1?'R右':'')+'</text>';
     s+='<line x1="178" y1="84" x2="178" y2="98" stroke="var(--primary)" stroke-width="2"/><polygon points="175,95 181,95 178,100" fill="var(--primary)"/><line x1="178" y1="84" x2="178" y2="48" stroke="var(--primary)" stroke-width="1.8"/>';
     s+='<line x1="68" y1="108" x2="68" y2="48" stroke="var(--err)" stroke-width="2"/><line x1="68" y1="48" x2="100" y2="48" stroke="var(--err)" stroke-width="2"/><rect x="100" y="40" width="50" height="16" fill="var(--card)" stroke="var(--fg)"/><text x="125" y="51" text-anchor="middle" font-size="9" fill="var(--fg)">负载 RL</text><line x1="150" y1="48" x2="178" y2="48" stroke="var(--primary)" stroke-width="2"/>';
     s+='<line x1="68" y1="108" x2="68" y2="156" stroke="var(--err)" stroke-width="2"/><line x1="292" y1="108" x2="292" y2="156" stroke="var(--ok)" stroke-width="2"/><line x1="68" y1="156" x2="172" y2="156" stroke="var(--err)" stroke-width="2"/><line x1="184" y1="156" x2="292" y2="156" stroke="var(--ok)" stroke-width="2"/><line x1="172" y1="146" x2="172" y2="166" stroke="var(--primary)" stroke-width="2"/><line x1="184" y1="150" x2="184" y2="162" stroke="var(--fg)" stroke-width="3"/>';
     if(st>=2) s+='<circle cx="68" cy="108" r="4" fill="var(--err)"/><text x="56" y="102" font-size="9" fill="var(--err)">a</text><circle cx="178" cy="84" r="4" fill="var(--primary)"/><text x="184" y="80" font-size="9" fill="var(--primary)">b(P)</text>';
    } else {
     s+='<text x="180" y="20" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">等效模型：(R左 // RL) 再与 R右 串联分压</text>';
     s+='<line x1="56" y1="86" x2="86" y2="86" stroke="var(--err)" stroke-width="2"/><line x1="86" y1="86" x2="86" y2="56" stroke="var(--fg)"/><line x1="86" y1="56" x2="120" y2="56" stroke="var(--fg)"/><rect x="120" y="47" width="44" height="18" fill="var(--card)" stroke="var(--primary)"/><text x="142" y="60" text-anchor="middle" font-size="9.5" fill="var(--primary)">RL</text><line x1="164" y1="56" x2="196" y2="56" stroke="var(--fg)"/><line x1="196" y1="56" x2="196" y2="86" stroke="var(--fg)"/>';
     s+='<line x1="86" y1="86" x2="86" y2="112" stroke="var(--fg)"/><line x1="86" y1="112" x2="120" y2="112" stroke="var(--fg)"/><rect x="120" y="103" width="44" height="18" fill="var(--card)" stroke="var(--warn)"/><text x="142" y="116" text-anchor="middle" font-size="9.5" fill="var(--warn)">R左</text><line x1="164" y1="112" x2="196" y2="112" stroke="var(--fg)"/><line x1="196" y1="112" x2="196" y2="86" stroke="var(--fg)"/>';
     s+='<line x1="196" y1="86" x2="230" y2="86" stroke="var(--fg)" stroke-width="2"/><rect x="230" y="77" width="46" height="18" fill="var(--card)" stroke="var(--ok)"/><text x="253" y="90" text-anchor="middle" font-size="9.5" fill="var(--ok)">R右</text><line x1="276" y1="86" x2="310" y2="86" stroke="var(--ok)" stroke-width="2"/>';
     s+='<line x1="56" y1="86" x2="56" y2="156" stroke="var(--err)" stroke-width="2"/><line x1="310" y1="86" x2="310" y2="156" stroke="var(--ok)" stroke-width="2"/><line x1="56" y1="156" x2="174" y2="156" stroke="var(--err)" stroke-width="2"/><line x1="186" y1="156" x2="310" y2="156" stroke="var(--ok)" stroke-width="2"/><line x1="174" y1="146" x2="174" y2="166" stroke="var(--primary)" stroke-width="2"/><line x1="186" y1="150" x2="186" y2="162" stroke="var(--fg)" stroke-width="3"/>';
    }
   }
   return s+'</svg>';
  }
  function render(){
   var c=CASES[idx], curS=c.steps[step];
   var doneMap=(S.getStateSync()||{}).conceptDone||{};
   var okN=CASES.filter(function(x){return !!doneMap["eqcir_"+x.id];}).length;
   return '<div class="card">'
    +'<div class="card-title"><span>等效电路揉直步进器</span><span class="tag ok">已掌握 '+okN+'/'+CASES.length+'</span></div>'
    +'<div class="seg" style="margin-bottom:8px">'+CASES.map(function(x,i){return '<button class="'+(i===idx?'on':'')+'" onclick="PhysLabs.eqScene('+i+')">'+esc(x.title)+'</button>';}).join("")+'</div>'
    +'<div class="mini-note" style="margin-bottom:6px">'+esc(c.desc)+'</div>'
    +drawCaseSvg(c, step)
    +'<div class="eq-steps">'+c.steps.map(function(st,si){return '<button class="eq-step-btn '+(si===step?'on':'')+'" onclick="PhysLabs.eqStep('+si+')">'+(si+1)+'. '+esc(st.name)+'</button>';}).join("")+'</div>'
    +'<div class="reveal-panel" style="background:var(--card-alt);margin:4px 0;font-size:12.5px"><b>第 '+(step+1)+' 步解析：</b>'+rmt(curS.note)+'</div>'
    +'<div class="btn-row" style="margin-top:6px"><button class="btn sm ghost" onclick="PhysLabs.eqStep('+(step-1)+')">‹ 上一步</button><button class="btn sm pri" onclick="PhysLabs.eqStep('+(step+1)+')">下一步揉直 ›</button></div>'
    +'</div>'
    +'<div class="card"><div class="card-title"><span>看穿电路检验</span></div>'
    +'<div style="font-size:13px;font-weight:700;margin-bottom:6px">'+rmt(c.ask)+'</div>'
    +c.opts.map(function(o,k){
     var cls='opt-btn';
     if(picked>=0){ if(k===c.ans) cls+=' ok'; else if(k===picked) cls+=' err'; }
     return '<button class="'+cls+'" style="margin:5px 0;text-align:left;width:100%" onclick="PhysLabs.eqPick('+k+')">'+rmt(o)+'</button>';
    }).join("")
    +(picked>=0?'<div class="reveal-panel '+(picked===c.ans?'ok':'err')+'" style="margin-top:8px">'+(picked===c.ans?'判读准确！':'再用「等势标色」核对每个电阻两端点！')+'<br>'+rmt(c.why)+'</div>':'')
    +'</div>';
  }
  return {render:render,setScene:setScene,setStep:setStep,pickAns:pickAns};
 })();

 /* ==================== K. 隐含条件显微镜与临界状态对比 (BoundaryLab) ==================== */
 const BoundaryLab=(function(){
  var CASES=[
   {
    id:"cut_string_spring", title:"1. 绳 vs 弹簧瞬断",
    quotePre:"小球由轻弹簧与水平细绳共同拉住处于平衡状态，现将", quoteHot:"细绳瞬间剪断", quotePost:"的一刹那，求两物加速度突变情况。",
    hotHint:"物理黑话解码：「瞬断瞬间」意味着时间 Δt→0！轻绳/轻杆只需微小弹性恢复即可形变消失，拉力 T 瞬间突变为 0；轻弹簧宏观形变量来不及改变，弹力 F=kx 瞬时严格保持不变！",
    paramName:"调节原绳角 θ", min:15, max:65, def:37, unit:"°", critVal:37,
    renderFrames:function(val){
     var tanV=Math.tan(val*Math.PI/180), g=10, aStr=(g*tanV).toFixed(2);
     return '<svg class="c-svg" viewBox="0 0 360 154" xmlns="http://www.w3.org/2000/svg">'
      +'<rect x="10" y="10" width="164" height="134" rx="8" fill="var(--card)" stroke="var(--primary)"/><text x="92" y="26" text-anchor="middle" font-size="10" font-weight="700" fill="var(--primary)">① 剪断细绳（弹簧不断）</text>'
      +'<circle cx="92" cy="84" r="10" fill="var(--primary)"/><line x1="92" y1="36" x2="92" y2="74" stroke="var(--warn)" stroke-width="2" stroke-dasharray="3 2"/><line x1="92" y1="84" x2="128" y2="84" stroke="var(--err)" stroke-width="1.5" stroke-dasharray="2 3"/><text x="122" y="76" font-size="9" fill="var(--err)">T→0 突变!</text><text x="92" y="114" text-anchor="middle" font-size="9" fill="var(--fg)">F弹=mg÷cosθ 不变</text><text x="92" y="130" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--primary)">a = g·tanθ = '+aStr+' m/s²</text>'
      +'<rect x="186" y="10" width="164" height="134" rx="8" fill="var(--card)" stroke="var(--ok)"/><text x="268" y="26" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">② 剪断弹簧（细绳还在）</text>'
      +'<circle cx="268" cy="84" r="10" fill="var(--ok)"/><line x1="268" y1="36" x2="268" y2="74" stroke="var(--muted)" stroke-dasharray="2 2"/><text x="268" y="54" text-anchor="middle" font-size="9" fill="var(--ok)">T切向瞬时置零</text><line x1="268" y1="84" x2="226" y2="84" stroke="var(--ok)" stroke-width="2"/><text x="268" y="114" text-anchor="middle" font-size="9" fill="var(--fg)">仅沿切线向下摆动初态</text><text x="268" y="130" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ok)">沿径向瞬间受力重组</text>'
      +'</svg>';
    },
    tri:function(val){
     var aStr=(10*Math.tan(val*Math.PI/180)).toFixed(2);
     return [["剪断前平衡","合力为 0，T=mg·tanθ，a=0"],["剪断细绳 0+","F弹保持不变，T 归 0，a="+aStr+" m/s² 水平向左"],["剪断弹簧 0+","若竖直弹簧断裂仅受重力与水平约束重组"]];
    }
   },
   {
    id:"just_slide", title:"2. 恰好不滑动临界",
    quotePre:"质量 2 kg 物块置于倾角可调的粗糙斜面上（μ=0.5，g=10），现增大倾角使物块", quoteHot:"恰好不向下滑动", quotePost:"，分析静摩擦跃迁。",
    hotHint:"物理黑话解码：「恰好不滑动」即静摩擦达到最大静摩擦力（常近似 f_max = μmgcosθ），同时 θ_临界 = arctan(μ) ≈ 26.6°。超过此角度一瞬间，静摩擦转变为动摩擦并发起加速！",
    paramName:"斜面倾角 θ", min:10, max:45, def:27, unit:"°", critVal:26.6,
    renderFrames:function(val){
     var rad=val*Math.PI/180, gx=20*Math.sin(rad), fmax=0.5*20*Math.cos(rad), slide=gx>fmax+0.01;
     var a=slide?((gx-fmax)/2).toFixed(2):"0.00";
     return '<svg class="c-svg" viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg">'
      +'<polygon points="38,128 220,128 220,'+(128-Math.round(Math.tan(rad)*150)).toFixed(0)+'" fill="var(--primary-soft)" stroke="var(--fg)"/>'
      +'<circle cx="148" cy="96" r="10" fill="'+(slide?'var(--err)':'var(--ok)')+'"/>'
      +'<text x="242" y="42" font-size="10.5" font-weight="700" fill="'+(slide?'var(--err)':'var(--ok)')+'">'+(slide?'已越过临界：滑下！':'✓ 静平衡自锁')+'</text>'
      +'<text x="242" y="66" font-size="9.5" fill="var(--fg)">下滑分力 = '+gx.toFixed(1)+' N</text>'
      +'<text x="242" y="86" font-size="9.5" fill="var(--fg)">最大静摩 = '+fmax.toFixed(1)+' N</text>'
      +'<text x="242" y="108" font-size="10" font-weight="700" fill="var(--primary)">当前加速度 a = '+a+' m/s²</text>'
      +'</svg>';
    },
    tri:function(val){
     return [["临界前 (θ < 26.6°)","静摩擦随角增大，f = mg·sinθ < μmg·cosθ，a=0"],["临界瞬间 (θ ≈ 26.6°)","f 达到上限 f_max = μmg·cosθ，a 仍为 0"],["临界后 (θ > 26.6°)","静摩擦无法再增，转为滑动摩擦并产生 a"]];
    }
   },
   {
    id:"rope_vs_rod", title:"3. 绳 vs 杆过最高点",
    quotePre:"小球在竖直面内绕 O 点圆周运动，当小球以不同速度 v 到达最高点时，分别用", quoteHot:"恰好通过最高点", quotePost:"比较细绳与轻杆临界。",
    hotHint:"物理黑话解码：细绳「只能拉、不能顶」，最高点临界张力 T=0 → 重力完全充当向心力，v_min = √(gR)；轻杆「能拉也能顶」，速度哪怕小到 v_min = 0，杆可提供向上支持力 N=mg！",
    paramName:"最高点速度 v（取 R=1 m, √gR≈3.16）", min:0.5, max:5.5, def:3.2, unit:" m/s", critVal:3.16,
    renderFrames:function(val){
     var gR=3.162, failRope=(val<gR), T_rope=Math.max(0,val*val-10), F_rod=val*val-10;
     return '<svg class="c-svg" viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg">'
      +'<rect x="10" y="10" width="164" height="130" rx="8" fill="var(--card)" stroke="'+(failRope?'var(--err)':'var(--ok)')+'"/>'
      +'<text x="92" y="28" text-anchor="middle" font-size="10" font-weight="700" fill="var(--primary)">轻绳（仅单向拉力）</text>'
      +'<circle cx="92" cy="70" r="32" fill="none" stroke="var(--muted)" stroke-dasharray="3 3"/><circle cx="92" cy="38" r="7" fill="'+(failRope?'var(--err)':'var(--ok)')+'"/>'
      +'<text x="92" y="114" text-anchor="middle" font-size="9.5" fill="'+(failRope?'var(--err)':'var(--ok)')+'">'+(failRope?'绳松脱坠落！(v<√gR)':'安全通过！拉力 T='+T_rope.toFixed(1)+' N')+'</text>'
      +'<rect x="186" y="10" width="164" height="130" rx="8" fill="var(--card)" stroke="var(--primary)"/>'
      +'<text x="268" y="28" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">轻杆（可拉可支撑）</text>'
      +'<circle cx="268" cy="70" r="32" fill="none" stroke="var(--muted)" stroke-dasharray="3 3"/><circle cx="268" cy="38" r="7" fill="var(--ok)"/>'
      +'<text x="268" y="114" text-anchor="middle" font-size="9.5" fill="var(--fg)">'+(F_rod<0?('杆向上顶 N='+Math.abs(F_rod).toFixed(1)+' N'):('杆向下拉 T='+F_rod.toFixed(1)+' N'))+'</text>'
      +'</svg>';
    },
    tri:function(val){
     return [["低于 √gR (v < 3.16)","轻绳脱离轨迹做斜抛；轻杆提供向上支持力 N=mg−mv²÷R"],["临界点 (v = √gR)","绳拉力与杆弹力同为 0，仅重力提供向心力"],["高于 √gR (v > 3.16)","绳和杆均提供指向圆心的向下拉力"]];
    }
   },
   {
    id:"plate_block", title:"4. 板块相对滑动临界",
    quotePre:"木板 M=2 kg 放光滑水平面，上方物块 m=1 kg（μ=0.2, g=10），向右拉力 F 不断增大直至两物体", quoteHot:"刚要发生相对滑动", quotePost:"。",
    hotHint:"物理黑话解码：物块加速靠静摩擦，其最大加速度天花板 a_c = μg = 2 m/s²！用整体法反推临界拉力 F_c = (M+m)a_c = 6 N。超 6 N 后两者分道扬镳！",
    paramName:"水平外力 F", min:1, max:12, def:6, unit:" N", critVal:6,
    renderFrames:function(val){
     var slip=val>6.0, am=slip?2.0:(val/3), aM=slip?((val-2)/2):(val/3);
     return '<svg class="c-svg" viewBox="0 0 360 144" xmlns="http://www.w3.org/2000/svg">'
      +'<line x1="20" y1="110" x2="340" y2="110" stroke="var(--fg)" stroke-width="1.6"/>'
      +'<rect x="86" y="84" width="128" height="26" fill="var(--primary-soft)" stroke="var(--primary)"/><text x="150" y="101" text-anchor="middle" font-size="9.5" fill="var(--primary)">板 M=2kg aM='+aM.toFixed(2)+'</text>'
      +'<rect x="116" y="60" width="48" height="24" fill="var(--card)" stroke="'+(slip?'var(--err)':'var(--ok)')+'" stroke-width="1.8"/><text x="140" y="76" text-anchor="middle" font-size="9" fill="var(--fg)">am='+am.toFixed(2)+'</text>'
      +'<text x="180" y="28" text-anchor="middle" font-size="10.5" font-weight="700" fill="'+(slip?'var(--err)':'var(--ok)')+'">'+(slip?'已产生相对滑动（am < aM）':'✓ 共速整体同加速（am = aM）')+'</text>'
      +'<text x="180" y="45" text-anchor="middle" font-size="9.5" fill="var(--muted)">临界阈值 F_c = (M+m)μg = 6.0 N</text>'
      +'</svg>';
    },
    tri:function(val){
     return [["共速阶段 (F ≤ 6 N)","静摩擦按需分配，二者保持相对静止同 a"],["临界瞬间 (F = 6 N)","静摩擦恰好达极限 f_max=2 N，a_m = a_M = 2 m/s²"],["裂变阶段 (F > 6 N)","物块加速度锁死在 μg=2 m/s²，木板高速甩出"]];
    }
   }
  ];
  var idx=0, val=CASES[0].def, showHint=true;
  function setScene(i){ idx=((i%CASES.length)+CASES.length)%CASES.length; val=CASES[idx].def; showHint=true; renderView(); }
  function togglePhrase(){ showHint=!showHint; if(showHint&&typeof S!=="undefined"&&S.recordConcept) S.recordConcept("bd_"+CASES[idx].id,true); renderView(); }
  function setParam(v){ val=Number(v); if(typeof S!=="undefined"&&S.recordConcept) S.recordConcept("bd_"+CASES[idx].id,true); renderView(); }
  function render(){
   var c=CASES[idx], tri=c.tri(val);
   var stageIdx=(Math.abs(val-c.critVal)<0.35)?1:(val<c.critVal?0:2);
   return '<div class="card">'
    +'<div class="card-title"><span>隐含条件显微镜与临界对照</span><span class="tag pri">物理黑话翻译</span></div>'
    +'<div class="seg" style="margin-bottom:6px">'+CASES.map(function(x,i){return '<button class="'+(i===idx?'on':'')+'" onclick="PhysLabs.bdScene('+i+')">'+esc(x.title)+'</button>';}).join("")+'</div>'
    +'<div class="bd-quote">「'+esc(c.quotePre)+'<span class="bd-phrase '+(showHint?'on':'')+'" onclick="PhysLabs.bdPhrase()">'+esc(c.quoteHot)+'</span>'+esc(c.quotePost)+'」<div class="mini-note" style="margin-top:4px">点击黄色高光「物理黑话」可开关临界解码翻译</div></div>'
    +(showHint?'<div class="reveal-panel ok" style="margin:6px 0;font-size:12.5px;line-height:1.65"><b>条件解码：</b>'+rmt(c.hotHint)+'</div>':'')
    +c.renderFrames(val)
    +'<div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px"><span>'+esc(c.paramName)+'：<b>'+val+esc(c.unit)+'</b></span><input type="range" min="'+c.min+'" max="'+c.max+'" step="'+(c.max>10?1:0.2)+'" value="'+val+'" style="flex:1;min-width:0" oninput="PhysLabs.bdParam(this.value)"></div>'
    +'<div class="bd-3grid">'+tri.map(function(tr,ti){return '<div class="bd-fbox '+(ti===stageIdx?'active':'')+'"><b style="color:var(--primary)">'+esc(tr[0])+'</b><br>'+rmt(tr[1])+'</div>';}).join("")+'</div>'
    +'</div>';
  }
  return {render:render,setScene:setScene,togglePhrase:togglePhrase,setParam:setParam};
 })();

 /* ==================== L. 极限退化与公式推演沙盘 (FormulaSandboxLab) ==================== */
 const FormulaSandboxLab=(function(){
  var CASES=[
   {
    id:"elastic_col", title:"1. 一维弹性碰撞极限",
    name:"质量比 k = m₁ ÷ m₂", min:0.05, max:20, def:1.0, step:0.05,
    presets:[["m₁≪m₂ 碰墙",0.05],["m₁=m₂ 等质量",1.0],["m₁≫m₂ 大碰小",20.0]],
    renderBody:function(k){
     var c1=(k-1)/(k+1), c2=(2*k)/(k+1), small=k<0.15, equal=Math.abs(k-1)<0.08, big=k>8;
     var clsM='<span class="'+(equal?'term-fade':'')+'">(m₁−m₂)÷(m₁+m₂)</span>', cls2m='<span class="'+(small?'term-fade':'term-hot')+'">2m₁÷(m₁+m₂)</span>';
     var msg=equal?"等质量一动碰一静：第一项严格归 0，发生完全速度交换（v₁′=0，v₂′=v₁）！":(small?"小球碰大墙（m₁≪m₂）：k→0 使 v₂′→0、v₁′→−v₁，近似原速反弹！":(big?"保龄球碰乒乓球（m₁≫m₂）：第一项趋近 1，大球几乎不变速，被撞小球以 2v₁ 飞出！":"拖动参数向极端靠近，观察分式各比重项的此消彼长。"));
     var bSvg='<svg class="c-svg" viewBox="0 0 360 116" xmlns="http://www.w3.org/2000/svg">'
      +'<line x1="140" y1="12" x2="140" y2="104" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="2 2"/>'
      +'<text x="140" y="10" text-anchor="middle" font-size="8.5" fill="var(--muted)">0 速基线</text>'
      +'<line x1="28" y1="58" x2="332" y2="58" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>'
      +'<text x="16" y="34" font-size="10" fill="var(--primary)" font-weight="700">v₁′ = '+c1.toFixed(2)+' v₁</text>'
      +'<rect x="'+(c1>=0?140:(140+c1*70)).toFixed(1)+'" y="22" width="'+Math.max(2,Math.abs(c1*70)).toFixed(1)+'" height="16" rx="3" fill="'+(c1>=0?'var(--primary)':'var(--err)')+'"/>'
      +'<text x="16" y="88" font-size="10" fill="var(--ok)" font-weight="700">v₂′ = '+c2.toFixed(2)+' v₁</text>'
      +'<rect x="140" y="76" width="'+Math.max(2,c2*70).toFixed(1)+'" height="16" rx="3" fill="var(--ok)"/>'
      +'</svg>';
     return '<div class="fs-eq">v₁′ = '+clsM+'·v₁<br>v₂′ = '+cls2m+'·v₁</div>'+bSvg+'<div class="reveal-panel ok" style="margin-top:8px;font-size:12.5px">'+msg+'</div>';
    }
   },
   {
    id:"power_match", title:"2. 电源输出功率匹配",
    name:"内外阻比 x = R ÷ r", min:0.1, max:5.0, def:1.0, step:0.05,
    presets:[["R≪r 接近短路",0.15],["R=r 匹配取极值",1.0],["R≫r 高效稳压",4.5]],
    renderBody:function(x){
     var pFrac=4*x/((x+1)*(x+1)), eta=x/(x+1)*100, atPeak=Math.abs(x-1)<0.08;
     var clsMid='<span class="'+(atPeak?'term-hot':'')+'">2 + R÷r + r÷R</span>';
     var pts=[]; for(var i=0;i<=40;i++){ var xi=0.1+i*0.1225; var py=104-(4*xi/((xi+1)*(xi+1)))*78; pts.push((32+xi/5*296).toFixed(1)+','+py.toFixed(1)); }
     var cx=32+x/5*296, cy=104-pFrac*78;
     var svg='<svg class="c-svg" viewBox="0 0 360 120" xmlns="http://www.w3.org/2000/svg">'
      +'<polyline points="'+pts.join(" ")+'" fill="none" stroke="var(--primary)" stroke-width="2.2"/>'
      +'<line x1="91.2" y1="22" x2="91.2" y2="104" stroke="var(--warn)" stroke-dasharray="3 3"/>'
      +'<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="4.8" fill="var(--err)"/>'
      +'<text x="95" y="20" font-size="9" fill="var(--warn)">R=r 峰值 (P÷Pmax=100%)</text>'
      +'<text x="240" y="66" font-size="10" font-weight="700" fill="var(--primary)">P÷Pmax='+(pFrac*100).toFixed(0)+'%</text>'
      +'<text x="240" y="84" font-size="10" font-weight="700" fill="var(--ok)">效率 η='+eta.toFixed(0)+'%</text>'
      +'</svg>';
     var msg=atPeak?"均值不等式取等：R÷r = r÷R = 1，电源输出功率达上限 Pmax = E²÷(4r)！":(x<1?"R < r 区间：内阻分压大、效率低于 50%，此时增大 R 反而提高输出功率。":"R > r 区间：路端电压逼近电动势 E，电源效率提升至 "+eta.toFixed(0)+"%。");
     return '<div class="fs-eq">P出 = E² ÷ [r·('+clsMid+')]</div>'+svg+'<div class="reveal-panel ok" style="margin-top:8px;font-size:12.5px">'+msg+'</div>';
    }
   },
   {
    id:"gravity_h", title:"3. 万有引力与高度退化",
    name:"轨道高度 h ÷ R", min:0.0, max:6.0, def:0.0, step:0.1,
    presets:[["近地 h=0 黄金代换",0.0],["低轨空间站",0.1],["同步轨 h≈5.6R",5.6]],
    renderBody:function(hr){
     var gFrac=1/((1+hr)*(1+hr)), vFrac=Math.sqrt(1/(1+hr)), near=(hr<0.15);
     var msg=near?"近地特例 (h≪R)：分母中的 +h 项可忽略，直接退化为黄金代换 GM = gR² 及第一宇宙速度 7.9 km/s！":"高空轨道 (h="+hr.toFixed(1)+"R)：+h 项绝不可省略，向心加速度降至地面的 "+(gFrac*100).toFixed(1)+"%，线速度降至 "+(vFrac*100).toFixed(1)+"%。";
     var rBar=240*vFrac, gBar=240*gFrac;
     var svg='<svg class="c-svg" viewBox="0 0 360 88" xmlns="http://www.w3.org/2000/svg">'
      +'<text x="16" y="28" font-size="10" fill="var(--primary)">重力 g(h)÷g₀</text><rect x="102" y="16" width="'+gBar.toFixed(1)+'" height="16" rx="4" fill="var(--primary)"/>'
      +'<text x="16" y="60" font-size="10" fill="var(--ok)">环速 v(h)÷v₁</text><rect x="102" y="48" width="'+rBar.toFixed(1)+'" height="16" rx="4" fill="var(--ok)"/>'
      +'</svg>';
     return '<div class="fs-eq">g(h) = GM ÷ (R <span class="'+(near?'term-fade':'term-hot')+'">+ h</span>)² ，v = √(GM ÷ (R <span class="'+(near?'term-fade':'term-hot')+'">+ h</span>))</div>'+svg+'<div class="reveal-panel ok" style="margin-top:8px;font-size:12.5px">'+msg+'</div>';
    }
   }
  ];
  var idx=0, kVal=1.0;
  function setScene(i){ idx=((i%CASES.length)+CASES.length)%CASES.length; kVal=CASES[idx].def; renderView(); }
  function setParam(v){ kVal=Number(v); if(typeof S!=="undefined"&&S.recordConcept) S.recordConcept("fs_"+CASES[idx].id,true); renderView(); }
  function render(){
   var c=CASES[idx];
   return '<div class="card">'
    +'<div class="card-title"><span>极限退化与公式推演沙盘</span><span class="tag pri">直觉+特例秒杀</span></div>'
    +'<div class="seg" style="margin-bottom:6px">'+CASES.map(function(x,i){return '<button class="'+(i===idx?'on':'')+'" onclick="PhysLabs.fsScene('+i+')">'+esc(x.title)+'</button>';}).join("")+'</div>'
    +c.renderBody(kVal)
    +'<div style="display:flex;align-items:center;gap:8px;margin-top:9px;font-size:12px"><span>'+esc(c.name)+'：<b>'+kVal.toFixed(2)+'</b></span><input type="range" min="'+c.min+'" max="'+c.max+'" step="'+c.step+'" value="'+kVal+'" style="flex:1;min-width:0" oninput="PhysLabs.fsParam(this.value)"></div>'
    +'<div class="btn-row" style="margin-top:7px">'+c.presets.map(function(pr){return '<button class="btn sm" onclick="PhysLabs.fsParam('+pr[1]+')">'+esc(pr[0])+'</button>';}).join("")+'</div>'
    +'</div>';
  }
  return {render:render,setScene:setScene,setParam:setParam};
 })();

 global.PhysAudio=PhysAudio;

 /* ==================== M. 原图画草稿叠加层 (DiagramPad) ==================== */
 const DiagramPad=(function(){
  var tool="pen", color="#ef4444", activeStroke=null;
  function setTool(t){ tool=t; renderView("none",true); }
  function setColor(c){ color=c; renderView("none",true); }
  function drawStroke(ctx,w,h,st){
   var pts=st.pts||[]; if(pts.length<2) return;
   ctx.save(); ctx.strokeStyle=st.c||"#ef4444"; ctx.fillStyle=st.c||"#ef4444";
   ctx.lineWidth=2.4; ctx.lineCap="round"; ctx.lineJoin="round";
   if(st.t==="arrow"){
    var x0=pts[0][0]*w, y0=pts[0][1]*h, x1=pts[pts.length-1][0]*w, y1=pts[pts.length-1][1]*h;
    ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.stroke();
    var ang=Math.atan2(y1-y0,x1-x0), hl=10;
    ctx.beginPath(); ctx.moveTo(x1,y1);
    ctx.lineTo(x1-hl*Math.cos(ang-0.42),y1-hl*Math.sin(ang-0.42));
    ctx.lineTo(x1-hl*Math.cos(ang+0.42),y1-hl*Math.sin(ang+0.42));
    ctx.closePath(); ctx.fill();
   }else if(st.t==="angle"){
    var ax0=pts[0][0]*w, ay0=pts[0][1]*h, ax1=pts[pts.length-1][0]*w, ay1=pts[pts.length-1][1]*h;
    ctx.beginPath(); ctx.setLineDash([4,3]); ctx.moveTo(ax0,ay0); ctx.lineTo(ax1,ay1);
    ctx.moveTo(ax0,ay0); ctx.lineTo(ax0+48,ay0); ctx.stroke(); ctx.setLineDash([]);
    var dx=ax1-ax0, dy=ay0-ay1, deg=Math.round(Math.abs(Math.atan2(dy,dx)*180/Math.PI));
    ctx.font="bold 12px sans-serif";
    ctx.fillText(deg+"°",ax0+14,ay0-6);
   }else{
    ctx.beginPath(); ctx.moveTo(pts[0][0]*w,pts[0][1]*h);
    for(var i=1;i<pts.length;i++) ctx.lineTo(pts[i][0]*w,pts[i][1]*h);
    ctx.stroke();
   }
   ctx.restore();
  }
  function paint(cv,qid,extra){
   if(!cv||!cv.getContext) return;
   var rect=cv.getBoundingClientRect();
   var w=Math.max(120,Math.round(rect.width||cv.clientWidth||300));
   var h=Math.max(90,Math.round(rect.height||cv.clientHeight||180));
   var dpr=(typeof window!=="undefined"&&window.devicePixelRatio)?Math.min(window.devicePixelRatio,2):1;
   var pw=Math.round(w*dpr), ph=Math.round(h*dpr);
   if(cv.width!==pw||cv.height!==ph){ cv.width=pw; cv.height=ph; }
   var ctx=cv.getContext("2d"); if(!ctx) return;
   if(ctx.setTransform) ctx.setTransform(dpr,0,0,dpr,0,0);
   ctx.clearRect(0,0,w,h);
   var list=global.PhysStore.getScratchpad(qid)||[];
   for(var i=0;i<list.length;i++) drawStroke(ctx,w,h,list[i]);
   if(extra) drawStroke(ctx,w,h,extra);
  }
  function mount(){
   if(typeof document==="undefined") return;
   var cvs=document.querySelectorAll(".dpad-canvas[data-qid]");
   for(var i=0;i<cvs.length;i++){
    (function(cv){
     var qid=cv.getAttribute("data-qid");
     paint(cv,qid,null);
     if(cv.classList.contains("readonly")||cv.__dpBound) return;
     cv.__dpBound=true;
     function rel(ev){
      var r=cv.getBoundingClientRect();
      var cx=ev.clientX!==undefined?ev.clientX:(ev.touches&&ev.touches[0]?ev.touches[0].clientX:0);
      var cy=ev.clientY!==undefined?ev.clientY:(ev.touches&&ev.touches[0]?ev.touches[0].clientY:0);
      return [Math.max(0,Math.min(1,(cx-r.left)/Math.max(1,r.width))),Math.max(0,Math.min(1,(cy-r.top)/Math.max(1,r.height)))];
     }
     cv.addEventListener("pointerdown",function(e){
      e.preventDefault();
      activeStroke={t:tool,c:color,pts:[rel(e)]};
     });
     cv.addEventListener("pointermove",function(e){
      if(!activeStroke) return;
      e.preventDefault();
      var p=rel(e);
      if(activeStroke.t==="pen") activeStroke.pts.push(p);
      else activeStroke.pts[1]=p;
      paint(cv,qid,activeStroke);
     });
     function finish(){
      if(!activeStroke) return;
      if(activeStroke.pts.length>=2){
       var list=(global.PhysStore.getScratchpad(qid)||[]).slice();
       list.push(activeStroke);
       global.PhysStore.saveScratchpad(qid,list);
      }
      activeStroke=null;
      paint(cv,qid,null);
     }
     cv.addEventListener("pointerup",finish);
     cv.addEventListener("pointercancel",finish);
    })(cvs[i]);
   }
  }
  function undo(qid){
   var list=(global.PhysStore.getScratchpad(qid)||[]).slice();
   if(list.length) list.pop();
   global.PhysStore.saveScratchpad(qid,list);
   renderView("none",true);
  }
  function clear(qid){
   global.PhysStore.saveScratchpad(qid,[]);
   renderView("none",true);
  }
  function renderBar(qid){
   var clrs=["#ef4444","#2563eb","#16a34a","#f59e0b"];
   return '<div class="dpad-bar">'
    +'<button type="button" class="dpad-tool '+(tool==="pen"?"on":"")+'" onclick="PhysLabs.dpTool(\'pen\')">画笔</button>'
    +'<button type="button" class="dpad-tool '+(tool==="arrow"?"on":"")+'" onclick="PhysLabs.dpTool(\'arrow\')">↗️ 矢量箭头</button>'
    +'<button type="button" class="dpad-tool '+(tool==="angle"?"on":"")+'" onclick="PhysLabs.dpTool(\'angle\')">量角器</button>'
    +clrs.map(function(c){return '<button type="button" class="dpad-clr '+(color===c?"on":"")+'" style="background:'+c+'" onclick="PhysLabs.dpClr(\''+c+'\')" aria-label="画笔颜色"></button>';}).join("")
    +'<button type="button" class="dpad-tool" onclick="PhysLabs.dpUndo(\''+esc(qid)+'\')">↩ 撤销</button>'
    +'<button type="button" class="dpad-tool" style="color:var(--err)" onclick="PhysLabs.dpClear(\''+esc(qid)+'\')">清空</button>'
    +'</div>';
  }
  return {mount:mount,setTool:setTool,setColor:setColor,undo:undo,clear:clear,renderBar:renderBar};
 })();

 /* ==================== N. 计算题数值/单位/有效数字自动判分 (PhysGrader) ==================== */
 const NumericGrader=(function(){
  var UNITS={
   "m":{dim:"len",k:1}, "cm":{dim:"len",k:1e-2}, "mm":{dim:"len",k:1e-3}, "km":{dim:"len",k:1e3}, "nm":{dim:"len",k:1e-9}, "μm":{dim:"len",k:1e-6}, "um":{dim:"len",k:1e-6},
   "kg":{dim:"mass",k:1}, "g":{dim:"mass",k:1e-3}, "mg":{dim:"mass",k:1e-6}, "t":{dim:"mass",k:1e3},
   "s":{dim:"time",k:1}, "ms":{dim:"time",k:1e-3}, "μs":{dim:"time",k:1e-6}, "min":{dim:"time",k:60}, "h":{dim:"time",k:3600},
   "m/s":{dim:"vel",k:1}, "m·s^-1":{dim:"vel",k:1}, "m·s⁻¹":{dim:"vel",k:1}, "km/h":{dim:"vel",k:1/3.6}, "cm/s":{dim:"vel",k:1e-2},
   "m/s²":{dim:"acc",k:1}, "m/s^2":{dim:"acc",k:1}, "m·s^-2":{dim:"acc",k:1}, "m·s⁻²":{dim:"acc",k:1}, "cm/s²":{dim:"acc",k:1e-2},
   "N":{dim:"force",k:1}, "kN":{dim:"force",k:1e3}, "mN":{dim:"force",k:1e-3},
   "J":{dim:"eng",k:1}, "kJ":{dim:"eng",k:1e3}, "mJ":{dim:"eng",k:1e-3},
   "eV":{dim:"ev",k:1}, "keV":{dim:"ev",k:1e3}, "MeV":{dim:"ev",k:1e6},
   "W":{dim:"pow",k:1}, "kW":{dim:"pow",k:1e3}, "MW":{dim:"pow",k:1e6}, "mW":{dim:"pow",k:1e-3},
   "V":{dim:"volt",k:1}, "kV":{dim:"volt",k:1e3}, "mV":{dim:"volt",k:1e-3},
   "A":{dim:"cur",k:1}, "mA":{dim:"cur",k:1e-3}, "μA":{dim:"cur",k:1e-6}, "uA":{dim:"cur",k:1e-6},
   "Ω":{dim:"res",k:1}, "ohm":{dim:"res",k:1}, "kΩ":{dim:"res",k:1e3}, "MΩ":{dim:"res",k:1e6},
   "V/m":{dim:"efield",k:1}, "kV/m":{dim:"efield",k:1e3}, "N/C":{dim:"efield",k:1},
   "T":{dim:"bfield",k:1}, "mT":{dim:"bfield",k:1e-3},
   "Wb":{dim:"flux",k:1}, "mWb":{dim:"flux",k:1e-3},
   "Hz":{dim:"freq",k:1}, "kHz":{dim:"freq",k:1e3}, "MHz":{dim:"freq",k:1e6},
   "Pa":{dim:"press",k:1}, "kPa":{dim:"press",k:1e3}, "MPa":{dim:"press",k:1e6}, "cmHg":{dim:"cmhg",k:1},
   "m³":{dim:"vol",k:1}, "m^3":{dim:"vol",k:1}, "L":{dim:"vol",k:1e-3}, "dm³":{dim:"vol",k:1e-3}, "dm^3":{dim:"vol",k:1e-3}, "cm³":{dim:"vol",k:1e-6}, "cm^3":{dim:"vol",k:1e-6}, "mL":{dim:"vol",k:1e-6},
   "kg·m/s":{dim:"mom",k:1}, "N·s":{dim:"mom",k:1},
   "Ω·m":{dim:"rho",k:1}, "Ω·cm":{dim:"rho",k:1e-2},
   "C":{dim:"chg",k:1}, "mC":{dim:"chg",k:1e-3}, "μC":{dim:"chg",k:1e-6}, "uC":{dim:"chg",k:1e-6},
   "°":{dim:"deg",k:1}, "deg":{dim:"deg",k:1}, "rad":{dim:"rad",k:1}, "rad/s":{dim:"omega",k:1},
   "N/m":{dim:"k",k:1}, "N/cm":{dim:"k",k:100}, "kg/m³":{dim:"den",k:1}, "kg/m^3":{dim:"den",k:1}, "g/cm³":{dim:"den",k:1000}, "g/cm^3":{dim:"den",k:1000},
   "cm/s^2":{dim:"acc",k:1e-2},
   "C/kg":{dim:"qm",k:1}, "C·kg^-1":{dim:"qm",k:1}, "C·kg⁻¹":{dim:"qm",k:1}
  };
  var EXTRA_AUTO={
   "R141":[{label:"待测电阻 R_x",val:990,unit:"Ω",tol:0.03,sigfig:3}],
   "R137":[{label:"(1) 压缩量 ΔL",val:6.05,unit:"cm",tol:0.02,sigfig:3},{label:"(3) 劲度系数",val:48.6,unit:"N/m",tol:0.03,sigfig:3}],
   "R138":[{label:"(2) 滑行时间",val:0.2,unit:"s",tol:0.03,sigfig:1}],
   "R139":[{label:"气体压强",val:1.3e5,unit:"Pa",tol:0.04,sigfig:2}],
   "R102":[{label:"冰墩墩质量",val:127,unit:"g",tol:0.04,sigfig:3}],
   "R103":[{label:"折射率 n",val:1.51,unit:"",tol:0.03,sigfig:3}],
   "R104":[{label:"(2) 最大速率",val:4,unit:"m/s",tol:0.03,sigfig:1},{label:"(3) 上升距离",val:0.089,unit:"m",tol:0.05,sigfig:2}],
   "R105":[{label:"水底压强",val:3.0e5,unit:"Pa",tol:0.03,sigfig:2},{label:"水深 h",val:20,unit:"m",tol:0.03,sigfig:2}],
   "R107":[{label:"(1) 阻力做功大小",val:440,unit:"J",tol:0.02,sigfig:2},{label:"(2) 支持力",val:380,unit:"N",tol:0.02,sigfig:2}],
   "S041":[{label:"(1) 动能增量 ΔEk",val:0.90,unit:"J",tol:0.03,sigfig:2},{label:"(2) 势能减少 ΔEp",val:0.98,unit:"J",tol:0.03,sigfig:2}],
   "S042":[{label:"(1) 电动势 E",val:1.5,unit:"V",tol:0.03,sigfig:2},{label:"(2) 内阻 r",val:0.5,unit:"Ω",tol:0.05,sigfig:1}],
   "S043":[{label:"金属丝电阻率",val:1.0e-6,unit:"Ω·m",tol:0.05,sigfig:2}],
   "S044":[{label:"(1) 侧移量 y",val:6.25e-3,unit:"m",tol:0.04,sigfig:3}],
   "S045":[{label:"(1) 外力功率",val:0.32,unit:"W",tol:0.03,sigfig:2}],
   "S046":[{label:"(1) 末态体积 V₂",val:3.0e-3,unit:"m³",tol:0.03,sigfig:2},{label:"(2) 对外做功",val:100,unit:"J",tol:0.03,sigfig:3}]
  };
  function normUnit(u){
   var s=String(u||"").trim().replace(/\s+/g,"").replace(/\*+/g,"·");
   if(UNITS[s]) return {raw:s,def:UNITS[s]};
   var keys=Object.keys(UNITS);
   for(var i=0;i<keys.length;i++){
    if(keys[i].toLowerCase()===s.toLowerCase()) return {raw:keys[i],def:UNITS[keys[i]]};
   }
   return s?{raw:s,def:null}:{raw:"",def:{dim:"",k:1}};
  }
  function countSigFigs(mantissa){
   var s=String(mantissa||"").replace(/^[+\-]+/,"");
   if(!s || !/\d/.test(s)) return 0;
   if(s.indexOf(".")>=0){
    var noDot=s.replace(/\./g,"").replace(/^0+/,"");
    return noDot.length||1;
   }
   var stripped=s.replace(/^0+/,"").replace(/0+$/,"");
   return stripped.length||1;
  }
  function parse(str){
   var raw=String(str||"").trim();
   if(!raw) return null;
   var supMap={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-"};
   function mapSup(t){ return String(t||"").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g,function(c){ return supMap[c]||c; }); }
   // Convert scientific-notation Unicode superscript exponents (e.g. 1.5×10⁻³) before parsing, while preserving ²/³ in trailing units (m/s², m³)
   var s=raw.replace(/[×✕＊]/g,"*").replace(/[−—–]/g,"-")
    .replace(/(\*?\s*10)\s*([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/g,function(_,p1,exp){ return p1+"^"+mapSup(exp); })
    .replace(/([+\-]?(?:\d+\.?\d*|\.\d+))\s*\^\s*([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/g,function(_,b,exp){ return b+"^"+mapSup(exp); });
   var val=NaN, sig=0, rest="";
   var mSci=/^([+\-]?(?:\d+\.?\d*|\.\d+))\s*\*\s*10\s*\^\s*\(?([+\-]?\d+)\)?([\s\S]*)$/.exec(s);
   if(mSci){
    val=Number(mSci[1])*Math.pow(10,Number(mSci[2]));
    sig=countSigFigs(mSci[1]); rest=mSci[3];
   }else{
    var mTen=/^([+\-]?)10\s*\^\s*\(?([+\-]?\d+)\)?([\s\S]*)$/.exec(s);
    if(mTen){
     val=(mTen[1]==="-"?-1:1)*Math.pow(10,Number(mTen[2]));
     sig=1; rest=mTen[3];
    }else{
     var mE=/^([+\-]?(?:\d+\.?\d*|\.\d+))[eE]([+\-]?\d+)([\s\S]*)$/.exec(s);
     if(mE){
      val=Number(mE[1]+"e"+mE[2]);
      sig=countSigFigs(mE[1]); rest=mE[3];
     }else{
      var mRad=/^([+\-]?(?:\d+\.?\d*)?)√(\d+\.?\d*)([\s\S]*)$/.exec(s);
      if(mRad){
       var coef=mRad[1]==="-"?-1:(mRad[1]===""||mRad[1]==="+"?1:Number(mRad[1]));
       val=coef*Math.sqrt(Number(mRad[2]));
       sig=3; rest=mRad[3];
      }else{
       var mFrac=/^([+\-]?\d+\.?\d*)\s*\/\s*(\d+\.?\d*)([\s\S]*)$/.exec(s);
       if(mFrac){
        val=Number(mFrac[1])/Number(mFrac[2]);
        sig=Math.max(countSigFigs(mFrac[1]),countSigFigs(mFrac[2])); rest=mFrac[3];
       }else{
        var mNum=/^([+\-]?(?:\d+\.?\d*|\.\d+))([\s\S]*)$/.exec(s);
        if(mNum){
         val=Number(mNum[1]);
         sig=countSigFigs(mNum[1]); rest=mNum[2];
        }
       }
      }
     }
    }
   }
   if(isNaN(val)) return null;
   // Restore superscript ²/³ inside unit tail if converted above cleanly
   var uRaw=String(rest||"").trim().replace(/\/s2$/,"/s²").replace(/\/m3$/,"/m³").replace(/\/cm3$/,"/cm³").replace(/^m3$/,"m³");
   var uInfo=normUnit(uRaw);
   return {val:val,sig:sig,unit:uInfo.raw,uDef:uInfo.def,siVal:uInfo.def?(val*uInfo.def.k):val};
  }
  function grade(userStr,spec){
   spec=spec||{};
   var parsed=parse(userStr);
   if(!parsed) return {ok:false,valOk:false,unitOk:false,sigOk:false,score:0,msg:"未能识别数值，请按如 4.0 m/s 或 1.5×10^-3 A 输入"};
   var expU=normUnit(spec.unit||"");
   var expSi=expU.def?(Number(spec.val)*expU.def.k):Number(spec.val);
   var tol=Number(spec.tol)||0.02;
   var unitOk=true, valOk=false, sigOk=true;
   if(expU.raw){
    if(!parsed.unit) unitOk=false;
    else if(!parsed.uDef||!expU.def) unitOk=(parsed.unit.toLowerCase()===expU.raw.toLowerCase());
    else unitOk=(parsed.uDef.dim===expU.def.dim);
   }
   var compareVal=(unitOk&&parsed.uDef&&expU.def)?parsed.siVal:parsed.val;
   var targetVal=(unitOk&&expU.def)?expSi:Number(spec.val);
   var denom=Math.max(1e-12,Math.abs(targetVal));
   if(Math.abs(targetVal)<1e-12) valOk=Math.abs(compareVal)<=0.02;
   else valOk=(Math.abs(compareVal-targetVal)/denom)<=tol;
   if(spec.sigfig && valOk){
    if(parsed.sig>0 && Math.abs(parsed.sig-Number(spec.sigfig))>0) sigOk=false;
   }
   var score=0, msg="";
   if(!valOk){
    score=0;
    msg="数值偏差较大（参考约 "+spec.val+(spec.unit?" "+spec.unit:"")+"）";
   }else if(!unitOk){
    score=0.6;
    msg=parsed.unit?("数值正确，但单位量纲有误（应为 "+spec.unit+"）"):("数值正确，但漏写单位（应带 "+spec.unit+"）");
   }else if(!sigOk){
    score=0.85;
    msg="数值与单位均对，但有效数字位数欠规范（建议 "+spec.sigfig+" 位，当前为 "+parsed.sig+" 位）";
   }else{
    score=1.0;
    msg="数值、单位（含换算）与有效数字全部准确！";
   }
   return {ok:(score>=0.99),valOk:valOk,unitOk:unitOk,sigOk:sigOk,score:score,msg:msg};
  }
  function getAutoAns(q){
   if(!q) return null;
   return (q.autoAns&&q.autoAns.length)?q.autoAns:(EXTRA_AUTO[q.id]||null);
  }
  function gradeAll(q,inputs){
   var specs=getAutoAns(q); if(!specs||!specs.length) return null;
   var items=[], sum=0;
   for(var i=0;i<specs.length;i++){
    var r=grade((inputs&&inputs[i])||"",specs[i]);
    r.label=specs[i].label||("第"+(i+1)+"问");
    items.push(r); sum+=r.score;
   }
   return {items:items,avgRate:Number((sum/specs.length).toFixed(2))};
  }
  return {parse:parse,countSigFigs:countSigFigs,grade:grade,gradeAll:gradeAll,getAutoAns:getAutoAns};
 })();
 global.PhysGrader=NumericGrader;

 /* ==================== S. 名校模拟题参数联动 SVG 自动配图引擎 (PhysDiag) ==================== */
 // PhysDiag injected via deps

 /* ==================== O. 看图识模型（3 秒限时）(ModelFlashLab) ==================== */
 const ModelFlashLab=(function(){
  var MODELS=[
   {k:"block_belt",t:"板块 / 传送带 / 连接体",tip:"破题口：共速判定+静滑突变+相对位移算热",eq:"f = μN，Q = f·Δx，牛顿第二定律分段"},
   {k:"proj_circ",t:"平抛与竖直圆周临界",tip:"破题口：正交分运动+最高点临界（绳√gR vs 杆0）",eq:"x=v₀t, y=½gt², mg±N=mv²/R"},
   {k:"equil",t:"共点力平衡与动态三角形",tip:"破题口：三力构建封闭矢量三角形+整体隔离",eq:"ΣFx=0, ΣFy=0, 正弦定理/相似三角形"},
   {k:"astro",t:"天体环绕与变轨双星",tip:"破题口：万有引力供向心+高轨低速长周期",eq:"GMm/r² = mv²/r = mω²r"},
   {k:"circuit_dyn",t:"闭合电路动态与等效",tip:"破题口：串反并同+先定支路再算路端+功率极值",eq:"U=E-Ir, P出=I²R（R=r最大）"},
   {k:"elec_exp",t:"电学实验电路与量程",tip:"破题口：大内偏大小外偏小+零起必分压",eq:"R测=U/I，Rx ≷ √(R_A R_V)"},
   {k:"bfield",t:"磁场偏转与有界圆形轨迹",tip:"破题口：找圆心+画弦垂+圆心角等于速度偏转角",eq:"R=mv/(qB), t=(θ/2π)T"},
   {k:"em_induct",t:"电磁感应导轨切割",tip:"破题口：E=BLv→I→F安→动力学收尾平衡态",eq:"q=ΔΦ/R总, W外=ΔEk+Q热"},
   {k:"ac_trans",t:"交变电流与理想变压器",tip:"破题口：等效电阻法反推原线圈+输电线损I²R",eq:"U₁/U₂=n₁/n₂, ΔP=I²R线"},
   {k:"opt_wave_gas",t:"光学折射 / 机械波 / 气缸",tip:"破题口：全反射临界C+水银柱受力平衡+理想气态方程",eq:"sinC=1/n, pV/T=C, v=λf"}
  ];
  var POOL=[
   {qid:"S004",m:"block_belt"},{qid:"R122",m:"block_belt"},{qid:"R129",m:"block_belt"},{qid:"S015",m:"block_belt"},
   {qid:"S002",m:"proj_circ"},{qid:"S017",m:"proj_circ"},{qid:"S018",m:"proj_circ"},{qid:"R120",m:"proj_circ"},{qid:"R006",m:"proj_circ"},{qid:"R135",m:"proj_circ"},
   {qid:"R001",m:"equil"},{qid:"R132",m:"equil"},{qid:"R137",m:"equil"},{qid:"S016",m:"equil"},
   {qid:"R113",m:"astro"},{qid:"S020",m:"astro"},
   {qid:"S005",m:"circuit_dyn"},{qid:"S026",m:"circuit_dyn"},{qid:"R108",m:"circuit_dyn"},
   {qid:"R141",m:"elec_exp"},{qid:"S027",m:"elec_exp"},{qid:"S042",m:"elec_exp"},{qid:"S043",m:"elec_exp"},
   {qid:"R007",m:"bfield"},{qid:"R008",m:"bfield"},{qid:"R013",m:"bfield"},{qid:"S029",m:"bfield"},
   {qid:"R136",m:"em_induct"},{qid:"R127",m:"em_induct"},{qid:"S030",m:"em_induct"},{qid:"S031",m:"em_induct"},{qid:"S045",m:"em_induct"},
   {qid:"R015",m:"ac_trans"},{qid:"R110",m:"ac_trans"},{qid:"R121",m:"ac_trans"},{qid:"R124",m:"ac_trans"},{qid:"S006",m:"ac_trans"},
   {qid:"R112",m:"opt_wave_gas"},{qid:"R139",m:"opt_wave_gas"},{qid:"R140",m:"opt_wave_gas"},{qid:"R126",m:"opt_wave_gas"},{qid:"S007",m:"opt_wave_gas"},{qid:"S008",m:"opt_wave_gas"}
  ];
  var idx=0, timed=true, leftMs=3000, startedAt=0, timerId=null, picked=null, opts=[], usedMs=0;
  function stopTimer(){ if(timerId){ clearInterval(timerId); timerId=null; } }
  function buildRound(i){
   stopTimer();
   idx=((i%POOL.length)+POOL.length)%POOL.length;
   picked=null; leftMs=3000; startedAt=Date.now(); usedMs=0;
   var item=POOL[idx], list=[item.m];
   var cands=MODELS.map(function(x){return x.k;}).filter(function(k){return k!==item.m;});
   // deterministic rotation mix
   for(var s=0;s<3&&cands.length;s++){
    var p=(idx*3+s*5+7)%cands.length;
    list.push(cands.splice(p,1)[0]);
   }
   // deterministic shuffle
   for(var j=list.length-1;j>0;j--){
    var k=(idx+j*3)%list.length;
    var tmp=list[j]; list[j]=list[k]; list[k]=tmp;
   }
   opts=list;
   if(timed && typeof document!=="undefined"){
    timerId=setInterval(function(){
     if(UI.tab!=="lab"||UI.lab.mode!=="modelflash"||picked){ stopTimer(); return; }
     leftMs=Math.max(0,3000-(Date.now()-startedAt));
     var bar=document.getElementById("mf-timer-bar");
     var txt=document.getElementById("mf-timer-txt");
     var fig=document.getElementById("mf-fig-box");
     if(bar) bar.style.width=(leftMs/30)+"%";
     if(txt) txt.textContent=(leftMs/1000).toFixed(1)+" 秒";
     if(leftMs<=0){
      stopTimer();
      if(fig) fig.classList.add("mflash-blur");
     }
    },100);
   }
  }
  function init(){ if(!opts.length) buildRound(0); }
  function toggleTimed(){ timed=!timed; buildRound(idx); renderView("none",true); }
  function next(){ buildRound(idx+1); renderView("none",true); }
  function choose(k){
   if(picked) return;
   stopTimer();
   picked=k;
   usedMs=Math.max(100,Date.now()-startedAt);
   var item=POOL[idx];
   global.PhysStore.recordModelStat(item.m, k===item.m);
   renderView("none",true);
  }
  function render(){
   init();
   var item=POOL[idx];
   var q=E.getQuestion(item.qid)||D.questions[0];
   var fig=(q&&q.fig&&R.safeImg(q.fig))?('<img src="'+R.safeImg(q.fig)+'" alt="模型原图">'):((q&&q.figSvg)?q.figSvg:'<div class="mini-note">（图示准备中）</div>');
   var mObj=MODELS.find(function(x){return x.k===item.m;})||MODELS[0];
   var stats=global.PhysStore.getModelStats();
   var totOk=0, totAll=0;
   Object.keys(stats).forEach(function(k){ totOk+=stats[k].ok||0; totAll+=stats[k].tot||0; });
   var blurred=(timed&&!picked&&leftMs<=0);
   return '<div class="card">'
    +'<div class="card-title"><span>3秒看图识物理模型</span><span class="tag pri">'+(idx+1)+'/'+POOL.length+' · 累计 '+totOk+'/'+totAll+'</span></div>'
    +'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">'
    +'<span class="mini-note">只看配图瞬间判定解题母模型，练就考场条件反射</span>'
    +'<button type="button" class="btn sm ghost" style="min-height:30px;padding:2px 8px" onclick="PhysLabs.mfToggleTimed()">'+(timed?"3秒限时":"不限时")+'</button>'
    +'</div>'
    +(timed&&!picked?'<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><div class="bar-track" style="flex:1"><div class="bar-fill" id="mf-timer-bar" style="width:'+(leftMs/30)+'%"></div></div><span class="mono" id="mf-timer-txt" style="font-size:12px;font-weight:800">'+(leftMs/1000).toFixed(1)+' 秒</span></div>':"")
    +'<div class="mflash-fig '+(blurred?"mflash-blur":"")+'" id="mf-fig-box">'+fig+(blurred?'<div class="mflash-cover">3 秒已到，请直接凭记忆选择模型</div>':"")+'</div>'
    +'<div style="display:flex;flex-direction:column;gap:7px;margin-top:8px">'
    +opts.map(function(okKey){
     var mo=MODELS.find(function(x){return x.k===okKey;})||MODELS[0];
     var cls="opt-btn";
     if(picked){ if(okKey===item.m) cls+=" ok"; else if(okKey===picked) cls+=" err"; }
     return '<button type="button" class="'+cls+'" onclick="PhysLabs.mfPick(\''+okKey+'\')">'+esc(mo.t)+'</button>';
    }).join("")
    +'</div>'
    +(picked?('<div class="reveal-panel '+(picked===item.m?"ok":"err")+'" style="margin-top:10px">'
     +'<div style="font-weight:800;margin-bottom:4px">'+(picked===item.m?"识别正确":"识别偏差")+' · 用时 '+(usedMs/1000).toFixed(1)+' 秒 · 正解：'+esc(mObj.t)+'</div>'
     +'<div class="mini-note" style="color:var(--fg)"><b>破题思路：</b>'+esc(mObj.tip)+'</div>'
     +'<div class="mini-note" style="color:var(--fg);margin-top:2px"><b>核心公式：</b>'+esc(mObj.eq)+'</div>'
     +'<div class="btn-row" style="margin-top:8px">'
     +'<button type="button" class="btn sm" onclick="App.startSingle(\''+item.qid+'\')">去练对应原题（'+esc(q.src||item.qid)+'）</button>'
     +'<button type="button" class="btn sm primary" onclick="PhysLabs.mfNext()">下一张图 ›</button>'
     +'</div></div>'):"")
    +'</div>';
  }
  return {render:render,pick:choose,next:next,toggleTimed:toggleTimed,POOL:POOL,MODELS:MODELS};
 })();

 /* ==================== P. 情境题信息提取训练 (InfoExtractLab) ==================== */
 const InfoExtractLab=(function(){
  var CASES=[
   {id:"ext_brake",title:"1. 汽车紧急刹车问题",tokens:[
    {t:"一辆重型货车在平直公路上以 ",role:"noise"},{t:"20 m/s 的初速度",role:"given",tip:"已知初速度 v₀=20 m/s"},
    {t:"匀速行驶，遇到前方障碍物后立即 ",role:"noise"},{t:"紧急刹车做匀减速运动",role:"hidden",tip:"隐含条件：刹车停下后不再倒退，必须先算停车时间"},
    {t:"，刹车加速度大小为 ",role:"noise"},{t:"5 m/s²",role:"given",tip:"已知加速度 a=-5 m/s²"},
    {t:"，求 ",role:"noise"},{t:"刹车后 6 秒内货车的位移大小",role:"target",tip:"所求量：6 s 内的真实位移（先判 t_停=4 s < 6 s）"},{t:"。",role:"noise"}
   ]},
   {id:"ext_circ",title:"2. 轻绳竖直圆周最高点",tokens:[
    {t:"长为 L 的轻绳系着质量为 m 的小球",role:"given",tip:"已知轻绳长度 L 与小球质量 m"},{t:"在竖直面内绕 O 点转动，",role:"noise"},
    {t:"当小球恰好能通过圆周最高点时",role:"hidden",tip:"核心隐含条件：轻绳张力 T=0，仅由重力提供向心力 mg=mv²/L"},
    {t:"，不计空气阻力，求 ",role:"noise"},
    {t:"小球经过最高点时的速率与最低点绳的张力",role:"target",tip:"所求量：v_顶=√(gL) 与 T_底=6mg"},{t:"。",role:"noise"}
   ]},
   {id:"ext_belt",title:"3. 传送带无初速轻放",tokens:[
    {t:"水平传送带以 ",role:"noise"},{t:"v = 4 m/s 恒定运行",role:"given",tip:"已知传送带速率 4 m/s"},
    {t:"，将质量 m 的煤块 ",role:"noise"},{t:"无初速度轻放在左端",role:"hidden",tip:"隐含条件：初始瞬间速度 v₀=0，滑动摩擦力向前做加速动力"},
    {t:"，若传送带 ",role:"noise"},{t:"足够长",role:"hidden",tip:"隐含条件：煤块必定在离开前达到与传送带共速，之后静置无摩擦"},
    {t:"，求 ",role:"noise"},{t:"煤块在传送带上留下的划痕长度",role:"target",tip:"所求量：相对位移 Δx=x_带-x_块"},{t:"。",role:"noise"}
   ]},
   {id:"ext_star",title:"4. 宇宙双星系统",tokens:[
    {t:"宇宙中两颗恒星 A、B 质量分别为 ",role:"noise"},{t:"m₁ 和 m₂、间距 L",role:"given",tip:"已知质量与固定间距 L"},
    {t:"，忽略其他天体作用，",role:"noise"},{t:"在彼此万有引力下组成稳定双星系统",role:"hidden",tip:"三大隐含：共轴同周期同角速度 ω；r₁+r₂=L；向心力等大 m₁ω²r₁=m₂ω²r₂"},
    {t:"，求 ",role:"noise"},{t:"双星运转周期 T",role:"target",tip:"所求量：T=2π√(L³/(G(m₁+m₂)))"},{t:"。",role:"noise"}
   ]},
   {id:"ext_cap",title:"5. 平行板电容器油滴",tokens:[
    {t:"一平行板电容器 ",role:"noise"},{t:"充电后断开直流电源",role:"hidden",tip:"核心隐含条件：极板带电量 Q 保持守恒，只改间距 d 时场强 E 不变"},
    {t:"，板间有一 ",role:"noise"},{t:"带电油滴恰能静止悬浮",role:"hidden",tip:"受力隐含：重力与向上电场力平衡 qE=mg"},
    {t:"，若仅 ",role:"noise"},{t:"将上极板向下微移使板距变为 d/2",role:"given",tip:"操作改变量：d 减半"},
    {t:"，判断 ",role:"noise"},{t:"油滴如何运动及极板电压变化",role:"target",tip:"所求量：Q不变 E不变故油滴仍静止，C加倍 U减半"},{t:"。",role:"noise"}
   ]},
   {id:"ext_em",title:"6. 光滑导轨单杆收尾",tokens:[
    {t:"间距为 L 的光滑金属导轨置于匀强磁场 B 中，左端接电阻 R，",role:"noise"},
    {t:"导体棒受水平恒定外力 F 从静止拉动",role:"given",tip:"已知恒力 F、v₀=0"},
    {t:"，经过足够长时间后 ",role:"noise"},{t:"导体棒达到最大稳定速度并匀速前进",role:"hidden",tip:"收尾临界隐含：加速度 a=0，外力等于安培力 F=B²L²vₘ/R"},
    {t:"，求 ",role:"noise"},{t:"稳定时的最大速度 vₘ",role:"target",tip:"所求量：vₘ = FR/(B²L²)"},{t:"。",role:"noise"}
   ]},
   {id:"ext_bfield",title:"7. 粒子磁场相切边界",tokens:[
    {t:"一带正电粒子（比荷 q/m）垂直边界射入宽为 ",role:"noise"},{t:"d、磁感应强度 B 的条形磁场",role:"given",tip:"已知宽度 d 与场强 B"},
    {t:"，要求粒子 ",role:"noise"},{t:"恰好不从右侧边界射出",role:"hidden",tip:"几何临界隐含：圆轨迹与右边界相切，轨道半径 R = d"},
    {t:"，求 ",role:"noise"},{t:"粒子入射的最大速度 vₘₐₓ",role:"target",tip:"所求量：vₘₐₓ = qBd/m"},{t:"。",role:"noise"}
   ]},
   {id:"ext_gas",title:"8. 导热气缸缓慢膨胀",tokens:[
    {t:"一定质量理想气体封闭在 ",role:"noise"},{t:"导热性能良好、与外界温度 T 相同",role:"hidden",tip:"热学隐含：过程为等温过程，理想气体内能 ΔU=0"},
    {t:"的气缸中，活塞 ",role:"noise"},{t:"缓慢移动至体积翻倍",role:"hidden",tip:"准静态隐含：任一瞬间活塞内外受力平衡（无冲击加减速）"},
    {t:"，已知初始压强 ",role:"noise"},{t:"p₀ = 1.0×10⁵ Pa",role:"given",tip:"已知初态压强"},
    {t:"，求 ",role:"noise"},{t:"末态气体压强 p₂",role:"target",tip:"所求量：p₂=0.5×10⁵ Pa"},{t:"。",role:"noise"}
   ]},
   {id:"ext_wave",title:"9. 机械波波形多解",tokens:[
    {t:"一列简谐横波沿 x 轴正方向传播，已知 ",role:"noise"},{t:"波长 λ = 8 m",role:"given",tip:"已知波长 8 m"},
    {t:"，在 Δt = 0.2 s 内波形向前移了一段距离，且 ",role:"noise"},{t:"已知 Δt < T（小于一个周期）",role:"hidden",tip:"去多解隐含：传播距离必然小于一个波长 λ，唯一解"},
    {t:"，测得波峰首次移过 ",role:"noise"},{t:"2 m",role:"given",tip:"已知传播距离 2 m"},
    {t:"，求 ",role:"noise"},{t:"该列波的波速 v",role:"target",tip:"所求量：v=2÷0.2=10 m/s"},{t:"。",role:"noise"}
   ]},
   {id:"ext_photo",title:"10. 光电效应遏止电压",tokens:[
    {t:"已知金属钠的 ",role:"noise"},{t:"逸出功 W₀ = 2.29 eV",role:"given",tip:"已知逸出功"},
    {t:"，用某单色紫外光照射光电管时，调节反向电压至 ",role:"noise"},{t:"电流表指针刚好指零（测得遏止电压 U_c）",role:"hidden",tip:"能量隐含：最大初动能光电子恰好在到达阳极时速度减为零，eU_c = E_km"},
    {t:"，求 ",role:"noise"},{t:"照射光子的能量 hν",role:"target",tip:"所求量：hν = eU_c + W₀"},{t:"。",role:"noise"}
   ]},
   {id:"ext_plank",title:"11. 木板滑块临界不掉落",tokens:[
    {t:"光滑水平面上静止放置一长为 L 的木板，质量 m 的滑块从左端滑上，",role:"noise"},
    {t:"滑块恰好没有从木板右端滑下",role:"hidden",tip:"双临界隐含：滑块到达木板最右端瞬间两者速度恰相等且相对位移恰为 L"},
    {t:"，",role:"noise"},{t:"已知初速度 v₀ 和质量比",role:"given",tip:"已知初速度与两物体质量比"},{t:"，求 ",role:"noise"},{t:"木板最小长度与摩擦生热 Q",role:"target",tip:"所求量：动量守恒求共速 + Q = ΔE_k"},{t:"。",role:"noise"}
   ]},
   {id:"ext_slope",title:"12. 光滑曲面与平抛衔接",tokens:[
    {t:"质量 m 的滑块从 ",role:"noise"},{t:"光滑曲面顶端由静止滑下",role:"hidden",tip:"能量隐含：无摩擦阻力做功，滑到底端机械能严格守恒 mgh=½mv²"},
    {t:"，离开水平末端后做平抛运动，末端离地 ",role:"noise"},{t:"高度 H = 0.8 m",role:"given",tip:"已知抛出高度 H"},
    {t:"，求 ",role:"noise"},{t:"滑块落地时的水平射程",role:"target",tip:"所求量：x = v₀√(2H/g)"},{t:"。",role:"noise"}
   ]}
  ];
  var cIdx=0, brush="hidden", marks={}, submitted=false;
  function setCase(i){ cIdx=((i%CASES.length)+CASES.length)%CASES.length; marks={}; submitted=false; renderView("none",true); }
  function setBrush(b){ brush=b; renderView("none",true); }
  function toggleTok(ti){
   if(submitted) return;
   if(brush==="clear") delete marks[ti];
   else marks[ti]=brush;
   renderView("none",true);
  }
  function submit(){
   submitted=true;
   var c=CASES[cIdx], gold=0, hit=0, missed=[];
   for(var i=0;i<c.tokens.length;i++){
    var tk=c.tokens[i];
    if(tk.role!=="noise"){
     gold++;
     if(marks[i]===tk.role) hit++;
     else if(tk.role==="hidden") missed.push(tk);
    }
   }
   var rate=gold?(hit/gold):1;
   global.PhysStore.recordConcept(c.id, rate>=0.65);
   renderView("none",true);
  }
  function render(){
   var c=CASES[cIdx];
   var diag="";
   if(submitted){
    var gold=0, hit=0, missed=[];
    for(var i=0;i<c.tokens.length;i++){
     var tk=c.tokens[i];
     if(tk.role!=="noise"){
      gold++;
      if(marks[i]===tk.role) hit++;
      else missed.push(tk);
     }
    }
    diag='<div class="reveal-panel '+(hit===gold?"ok":"warn")+'" style="margin-top:8px">'
     +'<div style="font-weight:800;margin-bottom:4px">提取召回率：'+hit+'/'+gold+'（'+Math.round(hit/Math.max(1,gold)*100)+'%）</div>'
     +(missed.length?missed.map(function(m){return '<div class="mini-note" style="color:var(--fg);margin-top:3px">• <b>['+(m.role==="hidden"?"漏掉隐含条件":(m.role==="given"?"已知量":"所求量"))+']</b> 「'+esc(m.t)+'」→ '+esc(m.tip)+'</div>';}).join(""):'<div class="mini-note" style="color:var(--ok)">关键已知量、隐含条件与目标量全部精准锁定！</div>')
     +'</div>';
   }
   return '<div class="card">'
    +'<div class="card-title"><span>情境题信息提取训练</span><span class="tag pri">'+(cIdx+1)+'/'+CASES.length+'</span></div>'
    +'<div class="seg v5-seg" style="margin-bottom:6px">'+CASES.slice(0,6).map(function(x,i){return '<button class="'+(i===cIdx?"on":"")+'" onclick="PhysLabs.extCase('+i+')">'+(i+1)+'</button>';}).join("")
    +CASES.slice(6).map(function(x,i){var ri=i+6;return '<button class="'+(ri===cIdx?"on":"")+'" onclick="PhysLabs.extCase('+ri+')">'+(ri+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:750;font-size:13px;margin-bottom:4px">'+esc(c.title)+'</div>'
    +'<div class="mini-note">先选画笔类型，再点击下方题干短语标注（橙色「隐含条件」最关键）：</div>'
    +'<div class="dpad-bar">'
    +'<button type="button" class="dpad-tool '+(brush==="given"?"on":"")+'" onclick="PhysLabs.extBrush(\'given\')">已知量</button>'
    +'<button type="button" class="dpad-tool '+(brush==="hidden"?"on":"")+'" onclick="PhysLabs.extBrush(\'hidden\')">隐含条件</button>'
    +'<button type="button" class="dpad-tool '+(brush==="target"?"on":"")+'" onclick="PhysLabs.extBrush(\'target\')">所求量</button>'
    +'<button type="button" class="dpad-tool '+(brush==="clear"?"on":"")+'" onclick="PhysLabs.extBrush(\'clear\')">⬜ 擦除</button>'
    +'</div>'
    +'<div class="ext-passage">'
    +c.tokens.map(function(tk,ti){
     var cls="ext-tok";
     if(submitted && tk.role!=="noise"){
      cls+=" "+tk.role+(marks[ti]!==tk.role?" missed":"");
     }else if(marks[ti]){
      cls+=" "+marks[ti];
     }
     return '<span class="'+cls+'" onclick="PhysLabs.extTok('+ti+')">'+esc(tk.t)+'</span>';
    }).join("")
    +'</div>'
    +'<div class="btn-row">'
    +(!submitted?'<button type="button" class="btn primary" onclick="PhysLabs.extSubmit()">提交诊断</button>':'<button type="button" class="btn primary" onclick="PhysLabs.extCase('+(cIdx+1)+')">下一道情境题 ›</button>')
    +'<button type="button" class="btn ghost" onclick="PhysLabs.extCase('+cIdx+')">重置标注</button>'
    +'</div>'
    +diag
    +'</div>';
  }
  return {render:render,setCase:setCase,setBrush:setBrush,toggleTok:toggleTok,submit:submit,CASES:CASES};
 })();

 /* ==================== Q. 实验器材选择与量程匹配 (ApparatusLab) ==================== */
 const ApparatusLab=(function(){
  var SCENES=[
   {id:"app_wire",title:"1. 测金属丝电阻率",desc:"电源 E=3.0 V（内阻约0.5 Ω），待测电阻丝 Rₓ≈5 Ω，要求电流从零调压多测几组数据。",
    E:3.0, Rx:5.0, uMax:2.5, iMax:0.45,
    ams:[{k:"A1",txt:"A1（0–0.6 A，内阻 0.2 Ω）",range:0.6,ra:0.2},{k:"A2",txt:"A2（0–3.0 A，内阻 0.05 Ω）",range:3.0,ra:0.05}],
    vms:[{k:"V1",txt:"V1（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–10 Ω，额定 2 A）",rmax:10},{k:"R2",txt:"R2（0–2000 Ω，额定 0.5 A）",rmax:2000}],
    needDiv:true, wantExt:true, why:"Rₓ=5 Ω 远小于 √(0.2×3000)≈24.5 Ω 应外接；需从零调压应选分压式 + 小阻值滑变 R1。"},
   {id:"app_bulb",title:"2. 描绘小灯泡伏安曲线",desc:"小灯泡标称「2.5 V 0.30 A」（R≈8.3 Ω），电源 E=3.0 V，需从 0–2.5 V 平滑测量。",
    E:3.0, Rx:8.3, uMax:2.5, iMax:0.30,
    ams:[{k:"A1",txt:"A1（0–0.6 A，内阻 0.5 Ω）",range:0.6,ra:0.5},{k:"A2",txt:"A2（0–3.0 A，内阻 0.1 Ω）",range:3.0,ra:0.1}],
    vms:[{k:"V1",txt:"V1（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–10 Ω，额定 1.5 A）",rmax:10},{k:"R2",txt:"R2（0–1000 Ω，额定 0.3 A）",rmax:1000}],
    needDiv:true, wantExt:true, why:"小灯泡电阻仅几欧姆须外接；从零调压必须采用分压式配小阻值 R1，且 0.30 A/0.6 A=50% 偏角合格！"},
   {id:"app_bigR",title:"3. 测未知大电阻 Rₓ",desc:"电源 E=12 V，待测电阻 Rₓ≈2.4 kΩ，估测最大电流约 5.0 mA（0.005 A）。",
    E:12.0, Rx:2400, uMax:11.5, iMax:0.0048,
    ams:[{k:"A1",txt:"A1（0–10 mA，内阻 20 Ω）",range:0.01,ra:20},{k:"A2",txt:"A2（0–0.6 A，内阻 0.5 Ω）",range:0.6,ra:0.5}],
    vms:[{k:"V1",txt:"V1（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–20 Ω，额定 1 A）",rmax:20},{k:"R2",txt:"R2（0–2000 Ω，额定 0.2 A）",rmax:2000}],
    needDiv:true, wantExt:false, why:"大电阻 Rₓ=2400 Ω > √(20×15000)≈548 Ω 须用内接法；若选 20 Ω 限流完全调不动 2400 Ω，只能选分压 R1（或同量级大变阻器限流），电表选 10 mA + 15 V。"},
   {id:"app_cell",title:"4. 测一节干电池 E 与 r",desc:"旧干电池 E≈1.5 V，内阻 r≈1.0 Ω，电流控制在 0.1–0.5 A，选用限流电路测 U–I。",
    E:1.5, Rx:3.0, uMax:1.45, iMax:0.45,
    ams:[{k:"A1",txt:"A1（0–0.6 A，内阻 0.2 Ω）",range:0.6,ra:0.2},{k:"A2",txt:"A2（0–3.0 A，内阻 0.05 Ω）",range:3.0,ra:0.05}],
    vms:[{k:"V1",txt:"V1（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–20 Ω，额定 1 A）",rmax:20},{k:"R2",txt:"R2（0–2000 Ω，额定 0.2 A）",rmax:2000}],
    needDiv:false, wantExt:true, why:"干电池 E=1.5 V 需 0–3 V 电压表，最大电流约 0.45 A 用 0.6 A 电流表；限流配 0–20 Ω 小滑变调节灵敏，且外阻远小于 Rv 通常相对电源外接（R_V 分流较小，或明确电流表位置）。"},
   {id:"app_half",title:"5. 测高内阻毫安表前级特性",desc:"待测元件电阻约 100 Ω，电源 E=6.0 V，电流约 50 mA，电压约 5.0 V。",
    E:6.0, Rx:100, uMax:5.0, iMax:0.05,
    ams:[{k:"A1",txt:"A1（0–100 mA，内阻 5 Ω）",range:0.1,ra:5},{k:"A2",txt:"A2（0–0.6 A，内阻 0.5 Ω）",range:0.6,ra:0.5}],
    vms:[{k:"V1",txt:"V1（0–6.0 V，内阻 6 kΩ）",range:6.0,rv:6000},{k:"V2",txt:"V2（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000}],
    rhs:[{k:"R1",txt:"R1（0–100 Ω，额定 1 A）",rmax:100},{k:"R2",txt:"R2（0–5 Ω，额定 2 A）",rmax:5}],
    needDiv:false, wantExt:true, why:"临界电阻 √(5×6000)≈173 Ω > 100 Ω 应外接；5 V 超 3 V 表量程会烧表，必须选 6.0 V；电流 50 mA 在 100 mA 达 50% 偏角。"},
   {id:"app_volt",title:"6. 校准 0–3 V 电压表电路",desc:"对 3 V 满偏电压表逐格核对零点至 3.0 V 全刻度（R_V=3.0 kΩ），电源 E=4.5 V，监测总电流约 1.5 mA（标准对照表量程匹配）。",
    E:4.5, Rx:3000, uMax:3.0, iMax:0.001,
    ams:[{k:"A1",txt:"A1（0–2.0 mA，内阻 50 Ω）",range:0.002,ra:50},{k:"A2",txt:"A2（0–100 mA，内阻 5 Ω）",range:0.1,ra:5}],
    vms:[{k:"V1",txt:"V1（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–20 Ω，分压调节）",rmax:20},{k:"R2",txt:"R2（0–50 Ω，限流调节）",rmax:50}],
    needDiv:true, wantExt:false, why:"校准电表必须零起至满偏故用分压电路（20 Ω 小滑变）；R_V=3000 Ω > √(50×3000)=387 Ω 须内接。"},
   {id:"app_ntc",title:"7. 热敏电阻室温特性曲线",desc:"NTC 热敏电阻在低温端电阻 Rₓ≈120 Ω，需测 0–5.0 V 连续电压，最大电流约 42 mA。",
    E:6.0, Rx:120, uMax:5.0, iMax:0.042,
    ams:[{k:"A1",txt:"A1（0–50 mA，内阻 10 Ω）",range:0.05,ra:10},{k:"A2",txt:"A2（0–0.6 A，内阻 0.5 Ω）",range:0.6,ra:0.5}],
    vms:[{k:"V1",txt:"V1（0–6.0 V，内阻 6 kΩ）",range:6.0,rv:6000},{k:"V2",txt:"V2（0–15 V，内阻 15 kΩ）",range:15.0,rv:15000}],
    rhs:[{k:"R1",txt:"R1（0–20 Ω，额定 1.5 A）",rmax:20},{k:"R2",txt:"R2（0–5000 Ω，额定 0.1 A）",rmax:5000}],
    needDiv:true, wantExt:true, why:"需从零连续调节必选分压式 + 小阻值 R1；Rₓ=120 Ω < √(10×6000)=245 Ω 应外接；50 mA 和 6 V 量程偏转都在 80% 以上。"},
   {id:"app_mid",title:"8. 限流法测中等电阻 Rₓ",desc:"E=6.0 V，Rₓ≈40 Ω，只需在小范围微调，用限流电路保护并保证偏转率达 1/3 以上。",
    E:6.0, Rx:40, uMax:5.0, iMax:0.125,
    ams:[{k:"A1",txt:"A1（0–0.2 A，内阻 1 Ω）",range:0.2,ra:1},{k:"A2",txt:"A2（0–3.0 A，内阻 0.05 Ω）",range:3.0,ra:0.05}],
    vms:[{k:"V1",txt:"V1（0–6.0 V，内阻 6 kΩ）",range:6.0,rv:6000},{k:"V2",txt:"V2（0–3.0 V，内阻 3 kΩ）",range:3.0,rv:3000}],
    rhs:[{k:"R1",txt:"R1（0–50 Ω，额定 1 A）",rmax:50},{k:"R2",txt:"R2（0–2 Ω，额定 3 A）",rmax:2}],
    needDiv:false, wantExt:true, why:"Rₓ=40 Ω < √(1×6000)≈77.5 Ω 应外接；限流电路中滑变总阻值应与 Rₓ 相当（选 50 Ω，2 Ω 几乎无法限流调节）；选 0.2 A 和 6.0 V 防过载且过半偏。"}
  ];
  var sIdx=0, sel={am:"A1",vm:"V1",rh:"R1",sup:"div",meas:"ext"}, checked=false;
  function setScene(i){ sIdx=((i%SCENES.length)+SCENES.length)%SCENES.length; checked=false; renderView("none",true); }
  function pickOpt(k,v){ sel[k]=v; checked=false; renderView("none",true); }
  function evaluate(sc,pick){
   var am=sc.ams.find(function(x){return x.k===pick.am;})||sc.ams[0];
   var vm=sc.vms.find(function(x){return x.k===pick.vm;})||sc.vms[0];
   var rh=sc.rhs.find(function(x){return x.k===pick.rh;})||sc.rhs[0];
   var iFrac=sc.iMax/am.range, uFrac=sc.uMax/vm.range;
   var safetyOk=(iFrac<=1.01 && uFrac<=1.01);
   var accOk=(iFrac>=0.333 && iFrac<=1.01 && uFrac>=0.333 && uFrac<=1.01);
   var supWant=sc.needDiv?"div":"lim";
   var supOk=(pick.sup===supWant) && (sc.needDiv?(rh.rmax<=100):(rh.rmax>=sc.Rx*0.5));
   var crit=Math.sqrt(am.ra*vm.rv);
   var realWant=(sc.Rx<=crit)?"ext":"int";
   var measOk=(pick.meas===realWant);
   var allOk=(safetyOk&&accOk&&supOk&&measOk);
   return {am:am,vm:vm,rh:rh,iFrac:iFrac,uFrac:uFrac,safetyOk:safetyOk,accOk:accOk,supOk:supOk,measOk:measOk,crit:crit,realWant:realWant,allOk:allOk};
  }
  function checkNow(){
   checked=true;
   var ev=evaluate(SCENES[sIdx],sel);
   global.PhysStore.recordConcept(SCENES[sIdx].id,ev.allOk);
   renderView("none",true);
  }
  function dialSvg(title,frac,ok){
   var fShow=Math.max(0,Math.min(1.08,frac));
   var angDeg=-65+fShow*130, rad=angDeg*Math.PI/180;
   var cx=68, cy=66, x2=cx+42*Math.sin(rad), y2=cy-42*Math.cos(rad);
   var clr=!ok?"#ef4444":(frac>=0.333?"#10b981":"#f59e0b");
   return '<svg viewBox="0 0 136 82" style="width:100%;max-width:155px;background:var(--card);border:1px solid var(--border);border-radius:8px">'
    +'<path d="M 22 48 A 50 50 0 0 1 114 48" fill="none" stroke="var(--border)" stroke-width="6"/>'
    +'<path d="M 52 20 A 50 50 0 0 1 114 48" fill="none" stroke="rgba(16,185,129,.35)" stroke-width="6"/>'
    +'<line x1="'+cx+'" y1="'+cy+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="'+clr+'" stroke-width="2.5" stroke-linecap="round"/>'
    +'<circle cx="'+cx+'" cy="'+cy+'" r="3.5" fill="var(--fg)"/>'
    +'<text x="68" y="77" text-anchor="middle" font-size="10" font-weight="700" fill="'+clr+'">'+title+' 偏转 '+Math.round(frac*100)+'%</text></svg>';
  }
  function render(){
   var sc=SCENES[sIdx], ev=evaluate(sc,sel);
   var diag="";
   if(checked){
    diag='<div class="reveal-panel '+(ev.allOk?"ok":"warn")+'" style="margin-top:9px">'
     +'<div style="font-weight:800;margin-bottom:6px">'+(ev.allOk?"实验方案四维全过，安全且精准！":"实验方案存在扣分项，请按提示调整")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)">1. <b>安全校核：</b>'+(ev.safetyOk?"未超量程":"有烧表风险（偏转已超过 100%）")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)">2. <b>精度校核(≥1/3)：</b>'+(ev.accOk?"均落在 [33%,100%] 最佳读数区":"偏转过小(<33%)或超量程，读数相对误差大")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)">3. <b>供电与滑变：</b>'+(ev.supOk?"分压/限流与变阻器阻值匹配得当":"供电接法或滑变规格不当（"+(sc.needDiv?"零起应选分压+小阻滑变":"限流应配同量级滑变")+"）")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)">4. <b>内外接判定：</b>临界值 √(R_A·R_V)≈'+Math.round(ev.crit)+' Ω，Rₓ='+sc.Rx+' Ω → '+(ev.measOk?"选法正确":"应选"+(ev.realWant==="ext"?"外接法(测偏小)":"内接法(测偏大)"))+'</div>'
     +'<div class="mini-note" style="margin-top:5px"><b>原理点评：</b>'+esc(sc.why)+'</div>'
     +'</div>';
   }
   return '<div class="card">'
    +'<div class="card-title"><span>电学实验器材选择与量程匹配</span><span class="tag pri">'+(sIdx+1)+'/'+SCENES.length+'</span></div>'
    +'<div class="seg v5-seg" style="margin-bottom:6px">'+SCENES.map(function(x,i){return '<button class="'+(i===sIdx?"on":"")+'" onclick="PhysLabs.appScene('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px">'+esc(sc.title)+'</div>'
    +'<div class="mini-note" style="margin:4px 0 8px;color:var(--fg)">'+esc(sc.desc)+'</div>'
    +'<div class="exp-label">① 选电流表</div><div class="app-opt-grid">'+sc.ams.map(function(o){return '<button type="button" class="app-opt '+(sel.am===o.k?"on":"")+'" onclick="PhysLabs.appPick(\'am\',\''+o.k+'\')">'+esc(o.txt)+'</button>';}).join("")+'</div>'
    +'<div class="exp-label">② 选电压表</div><div class="app-opt-grid">'+sc.vms.map(function(o){return '<button type="button" class="app-opt '+(sel.vm===o.k?"on":"")+'" onclick="PhysLabs.appPick(\'vm\',\''+o.k+'\')">'+esc(o.txt)+'</button>';}).join("")+'</div>'
    +'<div class="exp-label">③ 选滑动变阻器</div><div class="app-opt-grid">'+sc.rhs.map(function(o){return '<button type="button" class="app-opt '+(sel.rh===o.k?"on":"")+'" onclick="PhysLabs.appPick(\'rh\',\''+o.k+'\')">'+esc(o.txt)+'</button>';}).join("")+'</div>'
    +'<div class="exp-label">④ 供电接法 & 测量接法</div><div class="app-opt-grid">'
    +'<button type="button" class="app-opt '+(sel.sup==="div"?"on":"")+'" onclick="PhysLabs.appPick(\'sup\',\'div\')">分压式（从零连续调）</button>'
    +'<button type="button" class="app-opt '+(sel.sup==="lim"?"on":"")+'" onclick="PhysLabs.appPick(\'sup\',\'lim\')">限流式（节能省事）</button>'
    +'<button type="button" class="app-opt '+(sel.meas==="ext"?"on":"")+'" onclick="PhysLabs.appPick(\'meas\',\'ext\')">电流表外接（测小电阻）</button>'
    +'<button type="button" class="app-opt '+(sel.meas==="int"?"on":"")+'" onclick="PhysLabs.appPick(\'meas\',\'int\')">电流表内接（测大电阻）</button>'
    +'</div>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0">'
    +dialSvg("电流表",ev.iFrac,ev.iFrac<=1.01&&ev.iFrac>=0.333)
    +dialSvg("电压表",ev.uFrac,ev.uFrac<=1.01&&ev.uFrac>=0.333)
    +'</div>'
    +'<button type="button" class="btn primary" style="width:100%" onclick="PhysLabs.appCheck()">检验实验方案（四维定量打分）</button>'
    +diag
    +'</div>';
  }
  return {render:render,setScene:setScene,pickOpt:pickOpt,checkNow:checkNow,evaluate:evaluate,SCENES:SCENES};
 })();

 /* ==================== R. 同模型真题演变时间轴 (TimelineLab) ==================== */
 const TimelineLab=(function(){
  var CHAINS=[
   {id:"tl_dyn",title:"板块·斜坡·力学多过程",nodes:[
    {yr:"2021·广东",qid:"R132",tag:"杠杆斜拉+摩擦平衡",note:"从传统斜面滑块升级到中国古代农具曲辕犁矢量受力拆解"},
    {yr:"2022·广东",qid:"R104",tag:"套环滑杆+多阶段能量",note:"从日常开伞抽象出多物体碰撞耦合与摩擦生热"},
    {yr:"2023·广东",qid:"R107",tag:"圆弧滑道+摩擦功率",note:"结合曲面支持力变力与滑动摩擦能量分配"},
    {yr:"2025·广东",qid:"R129",tag:"开瓶器变阻力+功率",note:"首次将线性变化的静/滑拔出阻力和时间功率函数融合进生活实物"}
   ]},
   {id:"tl_em",title:"电磁感应导轨与能量",nodes:[
    {yr:"2021·广东",qid:"R136",tag:"不等宽双导轨稳定态",note:"从单棒匀场切割转为前后双窄宽导轨分段稳定收尾"},
    {yr:"2023·湖南",qid:"R127",tag:"双导轨下滑+反接极值",note:"结合倾斜导轨收尾速度、瞬间加速度突变与冲量求相对位移"},
    {yr:"仿真演练",qid:"S045",tag:"经典单杆功率账本",note:"夯实 F外=F安 与总焦耳热 Q=I²Rt 全额守恒转化"},
    {yr:"2025·名校",qid:"M0088",tag:"高阶切割功率计算",note:"强化电磁阻尼、电荷量与外力功率快速建模"}
   ]},
   {id:"tl_bf",title:"复合场与带电粒子轨迹",nodes:[
    {yr:"2022·广东",qid:"R007",tag:"立体截面分区域磁场",note:"从二维平面正方形磁场拓展到三维立方体对角面交界运动"},
    {yr:"2022·广东",qid:"R008",tag:"磁控管 E×B 正交偏转",note:"结合真空管实际工业器件考察摆线与轨迹包络边界"},
    {yr:"2022·湖南",qid:"R108",tag:"多组平行板 E·B 串联",note:"由加速场进入分区域磁偏转并与定值电阻分压挂钩"},
    {yr:"仿真演练",qid:"S029",tag:"圆周轨道偏转核心",note:"回顾 R=mv/(qB) 与偏转角核心几何关系"}
   ]},
   {id:"tl_ast",title:"天体物理与深空变轨",nodes:[
    {yr:"2021·广东",qid:"R131",tag:"天和核心舱近地巡航",note:"围绕空间站轨道周期、向心加速度与失重状态定性定量辨析"},
    {yr:"2022·广东",qid:"R002",tag:"祝融号火星越冬周期",note:"由开普勒第三定律计算行星公转与光照周期比例"},
    {yr:"2022·湖南",qid:"R017",tag:"火星地球会合与偏转",note:"行星冲日会合周期与公转角度追及合成"},
    {yr:"2024·广东",qid:"R113",tag:"深空背罩降落伞动力学",note:"把探测器星球表面气动减速与行星重力 g 估算结合"}
   ]},
   {id:"tl_mom",title:"动量碰撞与多体守恒",nodes:[
    {yr:"2021·广东",qid:"R138",tag:"算盘算珠碰撞与阈值",note:"把动量定理、动能定理融进古算盘多珠相继阻尼模型"},
    {yr:"2022·湖南",qid:"R014",tag:"查德威克轰击氢核发现",note:"用经典完全弹性碰撞公式精确反推未知中子质量"},
    {yr:"2023·广东",qid:"R026",tag:"电动窗帘多滑块相继拉动",note:"串联挂钩依次启动瞬间动量损失与总冲量计算"},
    {yr:"2024·广东",qid:"R114",tag:"光滑双斜坡滑块碰撞",note:"结合弹性/非弹性碰撞后反冲上升高度比例比较"}
   ]},
   {id:"tl_gas",title:"热学气体实验与气缸",nodes:[
    {yr:"2021·广东",qid:"R139",tag:"注射器注气抽液定量",note:"气体总物质的量叠加的变质量（克拉珀龙/分压拼接）玻意耳模型"},
    {yr:"2022·广东",qid:"R105",tag:"玻璃瓶测水深",note:"通过水深压强 P=P₀+ρgh 耦合气体等温体积压缩"},
    {yr:"2022·广东",qid:"R142",tag:"空调热力学第二定律",note:"微观耗能做功使热量逆向传出的制冷循环判别"},
    {yr:"2023·湖南",qid:"R126",tag:"刹车助力双气室逐次抽气",note:"升级至多气室多次等温连通增量递推模型"}
   ]},
   {id:"tl_exp",title:"电学实验与表头测量",nodes:[
    {yr:"2022·全国甲",qid:"R141",tag:"非理想微安表内阻测定",note:"双路替代/等效并联法测量表头内阻精确读数"},
    {yr:"2022·广东",qid:"R101",tag:"弹性导电绳电阻率探究",note:"突破刚性金属丝，测随拉伸长度动态变化的导电橡皮绳"},
    {yr:"仿真演练",qid:"S042",tag:"U-I 图求电池 E 与 r",note:"强化伏安法纵截距与斜率系统误差方向判别"},
    {yr:"仿真演练",qid:"S043",tag:"测金属丝电阻率通法",note:"串联螺旋测微器、外接法与 πd²/4 公式规范计算"}
   ]},
   {id:"tl_opt",title:"光学全反射与波动干涉",nodes:[
    {yr:"2021·广东",qid:"R140",tag:"光学传感器边界临界触发",note:"由三棱镜与圆柱介质全反射转向工业光控触发角度推导"},
    {yr:"2023·广东",qid:"R109",tag:"防窥屏视角几何限制",note:"折射定律结合多层微百叶屏障立体光路边界"},
    {yr:"2023·广东",qid:"R023",tag:"声波探测与回波周期",note:"回波传播时延结合多普勒频率测量"},
    {yr:"2024·广东",qid:"R112",tag:"双色单色光同界面折射",note:"聚焦红绿光折射率差异、光速差异与全反射先后顺序"}
   ]}
  ];
  var cIdx=0;
  function setChain(i){ cIdx=((i%CHAINS.length)+CHAINS.length)%CHAINS.length; renderView("none",true); }
  function render(){
   var ch=CHAINS[cIdx];
   return '<div class="card">'
    +'<div class="card-title"><span>同模型高考真题演变时间轴</span><span class="tag pri">'+(cIdx+1)+'/'+CHAINS.length+'</span></div>'
    +'<div class="mini-note">纵览 2021–2025 真题在同一物理模型下的设问升级与情境迁移轨迹</div>'
    +'<div class="seg v5-seg" style="margin:7px 0">'+CHAINS.map(function(x,i){return '<button class="'+(i===cIdx?"on":"")+'" onclick="PhysLabs.tlChain('+i+')">'+esc(x.title)+'</button>';}).join("")+'</div>'
    +'<div class="tl-wrap">'
    +ch.nodes.map(function(nd){
     var q=E.getQuestion(nd.qid);
     var stemPreview=q?(esc(R.stripTex(q.stem).slice(0,42))+"…"):"（对应真题已入库）";
     return '<div class="tl-node">'
      +'<div style="margin-bottom:4px"><span class="tl-yr">'+esc(nd.yr)+'</span><span class="tag ok">'+esc(nd.tag)+'</span></div>'
      +'<div style="font-size:12.5px;font-weight:700;line-height:1.5;color:var(--fg)">演变点：'+esc(nd.note)+'</div>'
      +'<div class="mini-note" style="margin-top:4px">'+stemPreview+'</div>'
      +(q?'<button type="button" class="btn sm" style="margin-top:6px" onclick="App.startSingle(\''+q.id+'\')">去练这道题（'+esc(q.id)+'）</button>':"")
      +'</div>';
    }).join("")
    +'</div>'
    +'</div>';
  }
  return {render:render,setChain:setChain,CHAINS:CHAINS};
 })();

 /* ==================== T. 计算大题「不硬算·只列核心方程」快训 (EqBuilderLab) ==================== */
 const EqBuilderLab=(function(){
  var SCENES=[
   {id:"eq_inc",title:"1. 粗糙斜面向上匀加速",stem:"质量 m 的物块静置在倾角 θ 的斜面上，动摩擦因数 μ，受平行斜面向上的恒力 F 拉动上滑，经时间 t 撤去 F，求上滑总距离与速度。",
    chips:[
     {id:"c1",txt:"F − mgsinθ − μmgcosθ = ma₁",ok:true,pts:3,why:"采分核心：沿斜面正交分解列牛二律"},
     {id:"c2",txt:"撤 F 后：mgsinθ + μmgcosθ = ma₂",ok:true,pts:3,why:"采分核心：重力分力与阻力同向阻碍上滑"},
     {id:"c3",txt:"临界约束：F > mgsinθ + μmgcosθ（能启动）",ok:true,pts:2,why:"临界隐含：拉力必须克服向下合力才能向上滑"},
     {id:"w1",txt:"F − μmg = ma₁",ok:false,pts:0,why:"易错：正压力 N = mgcosθ 而非 mg，且漏了 mgsinθ"},
     {id:"w2",txt:"机械能守恒：½mv² = mgh",ok:false,pts:0,why:"错用条件：有外力 F 与摩擦力 μmgcosθ 做功，机械能不守恒"}
    ]},
   {id:"eq_belt",title:"2. 倾斜传送带无初速放物块",stem:"与水平面夹角 θ 的传送带以 v₀ 顺时针上行，底端轻放质量 m 物块（μ > tanθ），求共速前加速位移与摩擦生热。",
    chips:[
     {id:"c1",txt:"共速前：μmgcosθ − mgsinθ = ma",ok:true,pts:3,why:"采分核心：共速前物块滞后于带，滑动摩擦力沿斜面向上"},
     {id:"c2",txt:"共速条件 t₁ = v₀ ÷ a，带移 x带 = v₀t₁",ok:true,pts:2,why:"时间与传送带位移"},
     {id:"c3",txt:"生热 Q = μmgcosθ · (x带 − x块)",ok:true,pts:3,why:"采分核心：热能必须乘以相对滑动路程 Δx"},
     {id:"w1",txt:"生热 Q = ½mv₀²",ok:false,pts:0,why:"大错特错：倾斜传送带摩擦热既含动能又含重力势能增量，绝不等于 ½mv₀²！"},
     {id:"w2",txt:"共速后物块不再受力 a=0 且 f=0",ok:false,pts:0,why:"误区：倾斜面上共速后仍需静摩擦力 f = mgsinθ 维持匀速！"}
    ]},
   {id:"eq_circ",title:"3. 轻绳竖直圆周最高点接平抛",stem:"长 L 轻绳拉质量 m 小球恰好过竖直圆周最高点后立即断绳平抛，平台底端离地高 H，求落地水平位移。",
    chips:[
     {id:"c1",txt:"最高点临界：mg = mv₁² ÷ L",ok:true,pts:3,why:"绳最高点 T=0 时临界速度 v₁ = √(gL)"},
     {id:"c2",txt:"平抛竖直方向：H + 2L = ½gt²",ok:true,pts:3,why:"最高点离地高度为 平台/底端高度 + 直径 2L"},
     {id:"c3",txt:"水平射程 x = v₁ · t",ok:true,pts:2,why:"水平匀速运动"},
     {id:"w1",txt:"最高点速度最小为 0",ok:false,pts:0,why:"混淆绳与杆：轻绳只能拉不能撑，最高点最小速率必须是 √(gL)"},
     {id:"w2",txt:"平抛下落时间 H = ½gt²",ok:false,pts:0,why:"漏算几何高度：从圆最高点飞出，离圆最低点还高一个直径 2L"}
    ]},
   {id:"eq_bf",title:"4. 平行边界磁场粒子恰好穿出",stem:"宽 d 的垂直条形匀强磁场 B，正电荷 (q, m) 垂直左边界射入，要求恰好垂直或相切从右边界边界边角穿出（最大速度临界）。",
    chips:[
     {id:"c1",txt:"洛伦兹力充当向心力：qv₀B = mv₀² ÷ R",ok:true,pts:3,why:"基础动力学圆周方程"},
     {id:"c2",txt:"相切几何约束：R = d（垂入射相切临界）",ok:true,pts:3,why:"核心几何关：圆轨迹与右边界相切意味着半径等于磁场宽度 d"},
     {id:"c3",txt:"磁场内偏转时间 t = (θ ÷ 2π) · (2πm ÷ qB)",ok:true,pts:2,why:"由圆心角占周期比例求时间"},
     {id:"w1",txt:"洛伦兹力做正功 W = ½mv² − ½mv₀²",ok:false,pts:0,why:"铁律：洛伦兹力始终垂直速度，永远不做功"},
     {id:"w2",txt:"偏转直径 2R = d",ok:false,pts:0,why:"画图看清圆心位置：圆心在左边界上，向右延伸到右边界相切的距离是 1 个 R"}
    ]},
   {id:"eq_rod",title:"5. 双导轨单杆恒力拉动收尾态",stem:"宽 L 光滑水平导轨左端接电阻 R，置磁场 B 中，质量 m 金属棒受恒力 F 从静止拉动至稳定，求最大速度与热量 Q（已知位移 x）。",
    chips:[
     {id:"c1",txt:"瞬时电动势与电流：I = BLv ÷ (R + r)",ok:true,pts:2,why:"注意是否含棒内阻 r，总电阻相加"},
     {id:"c2",txt:"收尾匀速临界：F = B²L²vₘ ÷ (R + r)",ok:true,pts:3,why:"a = 0 时外力与安培力平衡"},
     {id:"c3",txt:"全程能量守恒：Fx = ½mvₘ² + Q总",ok:true,pts:3,why:"外力做功转化为棒动能与回路总焦耳热"},
     {id:"w1",txt:"金属棒始终做匀加速直线运动 x = ½at²",ok:false,pts:0,why:"速度增大导致安培阻力增大，加速度逐渐减小为零，绝非匀加速"},
     {id:"w2",txt:"安培力冲量仅由平均速度 ½vₘ 求得",ok:false,pts:0,why:"安培力冲量必须用电荷量法 B·L·q = B²L²x ÷ (R+r)，切勿直接套 ½vₘ"}
    ]},
   {id:"eq_star",title:"6. 宇宙双星系统求运转周期",stem:"恒星 A（质量 m₁）与恒星 B（质量 m₂）相距 L，在相互万有引力下组成稳定双星，求共同运转周期 T。",
    chips:[
     {id:"c1",txt:"对 A：Gm₁m₂ ÷ L² = m₁ω²r₁",ok:true,pts:3,why:"引力分母是两星间距 L²，向心半径是各绕质心半径 r₁"},
     {id:"c2",txt:"对 B：Gm₁m₂ ÷ L² = m₂ω²r₂",ok:true,pts:3,why:"双星角速度 ω 与周期 T 严格相等"},
     {id:"c3",txt:"几何耦合约束：r₁ + r₂ = L",ok:true,pts:2,why:"两圆心位于间距连线上，这是消去 r₁、r₂ 求 T 的必列约束"},
     {id:"w1",txt:"Gm₁m₂ ÷ r₁² = m₁ω²r₁",ok:false,pts:0,why:"经典大错：引力公式分母必须填双星总间距 L，而非轨道半径 r₁"},
     {id:"w2",txt:"m₁v₁² ÷ r₁ = m₂v₂² ÷ r₂，所以线速度 v₁ = v₂",ok:false,pts:0,why:"角速度相同，而 v = ωr 与质量成反比（m₁r₁=m₂r₂ ⇒ m₁v₁=m₂v₂）"}
    ]},
   {id:"eq_cir",title:"7. 闭合电路最大输出功率问题",stem:"电源电动势 E、内阻 r，外接滑动变阻器 R 与定值电阻 R₀ 串联，求电源最大输出功率及 R 上消耗最大功率的条件。",
    chips:[
     {id:"c1",txt:"全电路欧姆定律：I = E ÷ (R + R₀ + r)",ok:true,pts:2,why:"总内阻+总外阻串联"},
     {id:"c2",txt:"电源输出最大条件：R + R₀ = r（仅外总阻等内阻）",ok:true,pts:3,why:"若 R+R₀ 无法等于 r，则越接近 r 输出越大"},
     {id:"c3",txt:"R 本身最大功率：等效内阻 R = r + R₀",ok:true,pts:3,why:"把定值 R₀ 视作伪内阻 r' = r + R₀"},
     {id:"w1",txt:"不论求什么功率最大，都是外阻无穷大最好",ok:false,pts:0,why:"外阻无穷大时效率虽近 100%，但电流为零，输出功率也趋近于 0"},
     {id:"w2",txt:"电源效率越高输出功率一定越大",ok:false,pts:0,why:"η = R外÷(R外+r) 单调递增，输出功率在 R外=r 时才达峰值（此时效率仅 50%）"}
    ]},
   {id:"eq_gas",title:"8. 开口向上竖直气缸双态平衡",stem:"导热良好竖直气缸内活塞质量 m、截面 S，封闭高 h₁ 气柱（外界 p₀）。倒置气缸缓慢达新平衡，求末态气柱高度 h₂。",
    chips:[
     {id:"c1",txt:"初态平衡压强：p₁ = p₀ + mg ÷ S",ok:true,pts:3,why:"活塞重力向下压气体"},
     {id:"c2",txt:"倒置末态压强：p₂ = p₀ − mg ÷ S",ok:true,pts:3,why:"倒置后重力向下拉开活塞，气体压强小于外界 p₀"},
     {id:"c3",txt:"等温玻意耳定律：p₁·h₁·S = p₂·h₂·S",ok:true,pts:2,why:"导热缓慢即等温变化 p₁V₁=p₂V₂"},
     {id:"w1",txt:"倒置后气体压强仍为 p₀ + mg ÷ S",ok:false,pts:0,why:"方向弄反！倒置后活塞重力阻碍向里压，使闭气压强减压"},
     {id:"w2",txt:"直接使用 p₁ ÷ T₁ = p₂ ÷ T₂ 而漏了体积变化",ok:false,pts:0,why:"活塞可移动，体积并非恒定（不是等容变化！）"}
    ]}
  ];
  var sIdx=0, picks={}, checked=false;
  function setScene(i){ sIdx=((i%SCENES.length)+SCENES.length)%SCENES.length; picks={}; checked=false; renderView("none",true); }
  function toggleChip(cid){ if(checked) return; picks[cid]=!picks[cid]; renderView("none",true); }
  function submit(){
   checked=true;
   var sc=SCENES[sIdx], score=0, full=0, wrongPick=0;
   for(var i=0;i<sc.chips.length;i++){
    var c=sc.chips[i];
    if(c.ok){ full+=c.pts; if(picks[c.id]) score+=c.pts; }
    else if(picks[c.id]) wrongPick++;
   }
   var passed=(score>=full&&wrongPick===0);
   global.PhysStore.recordConcept(sc.id, passed);
   renderView("none",true);
  }
  function render(){
   var sc=SCENES[sIdx], score=0, full=0, wrongList=[], missList=[];
   for(var i=0;i<sc.chips.length;i++){
    var c=sc.chips[i];
    if(c.ok){ full+=c.pts; if(picks[c.id]) score+=c.pts; else missList.push(c); }
    else if(picks[c.id]) wrongList.push(c);
   }
   var diag="";
   if(checked){
    var net=Math.max(0,score-wrongList.length*2);
    diag='<div class="reveal-panel '+((score===full&&!wrongList.length)?"ok":"warn")+'" style="margin-top:8px">'
     +'<div style="font-weight:800;margin-bottom:4px">方程采分评估：'+net+' / '+full+' 分'+(wrongList.length?('（错选伪方程倒扣 '+(wrongList.length*2)+' 分）'):'')+'</div>'
     +(missList.length?missList.map(function(m){return '<div class="mini-note" style="color:var(--err);margin-top:3px">• <b>漏列 (+'+m.pts+'分)：</b>'+rmt(m.txt)+' → '+rmt(m.why)+'</div>';}).join(""):"")
     +(wrongList.length?wrongList.map(function(w){return '<div class="mini-note" style="color:var(--warn);margin-top:3px">• <b>误列伪式：</b>'+rmt(w.txt)+' → '+rmt(w.why)+'</div>';}).join(""):"")
     +(!missList.length&&!wrongList.length?'<div class="mini-note" style="color:var(--ok)">核心定律与隐藏边界条件一字不落，稳拿满分方程分！</div>':"")
     +'</div>';
   }
   return '<div class="card">'
    +'<div class="card-title"><span>大题只列核心方程快训（不硬算）</span><span class="tag pri">'+(sIdx+1)+'/'+SCENES.length+'</span></div>'
    +'<div class="mini-note">高考物理大题按关键方程与临界约束踩分。30秒只点选必备核心方程与隐藏边界，剔除错式伪公式：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+SCENES.map(function(x,i){return '<button class="'+(i===sIdx?"on":"")+'" onclick="PhysLabs.ebScene('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:4px">'+esc(sc.title)+'</div>'
    +'<div style="font-size:12.5px;line-height:1.65;padding:8px 9px;border-radius:9px;background:var(--card-alt);border:1px solid var(--border);margin-bottom:8px">'+rmt(sc.stem)+'</div>'
    +'<div class="exp-label">点选此题必列的核心方程（含临界约束）：</div>'
    +'<div class="eq-chip-pool">'
    +sc.chips.map(function(c){
     var cls="eq-chip";
     if(checked){
      if(c.ok&&picks[c.id]) cls+=" ok";
      else if(!c.ok&&picks[c.id]) cls+=" err";
      else if(c.ok) cls+=" on";
     }else if(picks[c.id]) cls+=" on";
     return '<button type="button" class="'+cls+'" onclick="PhysLabs.ebPick(\''+c.id+'\')"><span>'+rmt(c.txt)+(checked?' ['+(c.ok?('+'+c.pts+'分'):'错式')+']':'')+'</span></button>';
    }).join("")
    +'</div>'
    +'<div class="btn-row">'
    +(!checked?'<button type="button" class="btn primary" onclick="PhysLabs.ebCheck()">核对方程采分点</button>':'<button type="button" class="btn primary" onclick="PhysLabs.ebScene('+(sIdx+1)+')">下一道大题模型 ›</button>')
    +'<button type="button" class="btn ghost" onclick="PhysLabs.ebScene('+sIdx+')">重置</button>'
    +'</div>'
    +diag
    +'</div>';
  }
  return {render:render,setScene:setScene,toggleChip:toggleChip,submit:submit,SCENES:SCENES};
 })();

 /* ==================== U. AI 错步闭环「同病灶微特训」 (MicroDrillLab) ==================== */
 const MicroDrillLab=(function(){
  var PATHOLOGIES=[
   {k:"vector_sign",title:"矢量正交分解与符号方向",badge:"高频第1名",
    re:/负号|方向|正交|分解|斜面|分力|矢量|夹角/,kpRx:/^B1U3|^B1U4/,
    badEq:"沿斜面只算 f = μmg，或合力方向默认正方向不做移项",
    goodEq:"先建沿斜面与垂直斜面两轴：N = mgcosθ，再按运动趋势标定静/滑摩擦方向！"},
   {k:"stop_time",title:"刹车/往返临界先判停下时间",badge:"必坑陷阱",
    re:/刹车|停|时间|减速/,kpRx:/^B1U1|^B1U2/,
    badEq:"直接把 t=6 s 代入 x = v₀t + ½at² 得出倒车位移",
    goodEq:"见减速必先算 t停 = v₀ ÷ a：若 t ≥ t停，真实位移 = v₀² ÷ (2a)！"},
   {k:"rel_motion",title:"传送带/木板相对滑动与生热",badge:"压轴高频",
    re:/传送带|木板|相对|划痕|生热/,kpRx:/^B1U4|^B2U4/,
    badEq:"摩擦生热写成 f·x物，或共速后仍继续加滑动摩擦力",
    goodEq:"Q = f·Δx相（只乘位移差）；共速瞬间立即二次判定滑与静或共速匀速！"},
   {k:"ampere_dir",title:"磁场左手与电磁右手定则",badge:"电学易混",
    re:/左手|右手|洛伦兹|安培|圆心角|感生/,kpRx:/^B3U3|^X2U1/,
    badEq:"磁感线穿过方向正负电荷没反转四指，或画圆心角忽略偏转半径垂直速度",
    goodEq:"左手定力、右手定感生电；负电荷反向四指；圆心在入/出射速度的两条垂线交点！"},
   {k:"crit_boundary",title:"圆周绳杆临界与脱轨判据",badge:"临界条件",
    re:/临界|最高点|恰好|脱轨|不掉落/,kpRx:/^B2U2/,
    badEq:"轻绳最高点最小速度错套为 0，或忽略向心力是所有合力而非独立力",
    goodEq:"轻绳/内轨：v_min = √(gR)（N=0）；轻杆/圆管：v_min = 0（可支撑）！"},
   {k:"circuit_meter",title:"电表内外接与分压限流偏角",badge:"实验重灾区",
    re:/内接|外接|分压|限流|量程|内阻|偏转/,kpRx:/^B3U2/,
    badEq:"不管 Rx 大小硬选内接，或未先选小于总阻 1/3 的分压小滑变",
    goodEq:"比 Rx 与 √(R_A·R_V)：大内偏大、小外偏小；从零调压必选分压 + 小阻滑变！"},
   {k:"energy_loss",title:"能量与动量守恒适用边界",badge:"多过程卡点",
    re:/能量|机械能|动量|碰撞|守恒/,kpRx:/^B2U4|^X1U1/,
    badEq:"碰撞直接默认机械能守恒，或弹簧拉动木板过程外力不为零硬套动量守恒",
    goodEq:"无摩擦/无弹簧内损耗才机械能守恒；外力合力为零（或某轴合外力零）才列动量守恒！"},
   {k:"sigfig_unit",title:"有效数字估读与单位换算",badge:"无辜扣分",
    re:/有效数字|单位|cm|mm|科学/,kpRx:/^B3U2|^X1U3/,
    badEq:"结果写成 2 A 忽略两位有效数字 2.0 A，或 cm 当 m 直接代入",
    goodEq:"按题目已知量有效位数对齐（如 0.089 m），先全部化成国际单位制再代公式！"}
  ];
  function aggregate(){
   var stats=(global.PhysStore&&global.PhysStore.getErrorSteps)?global.PhysStore.getErrorSteps():{};
   var st=(global.PhysStore&&global.PhysStore.getStateSync)?(global.PhysStore.getStateSync()||{}):{};
   var attempts=st.attempts||[];
   var counts={};
   for(var i=0;i<PATHOLOGIES.length;i++) counts[PATHOLOGIES[i].k]=Number(stats[PATHOLOGIES[i].k])||0;
   for(var j=0;j<attempts.length;j++){
    var a=attempts[j];
    if(!a||Number(a.scoreRate)>=0.85) continue;
    var txt=String(a.cause||"")+" "+String((E.getQuestion(a.qid)||{}).stem||"");
    for(var p=0;p<PATHOLOGIES.length;p++){
     if(PATHOLOGIES[p].re.test(txt)) counts[PATHOLOGIES[p].k]++;
    }
   }
   return PATHOLOGIES.map(function(p){ return {def:p,cnt:counts[p.k]||0}; }).sort(function(a,b){ return b.cnt-a.cnt; });
  }
  var activeKey=null;
  function select(k){ activeKey=k; renderView("none",true); }
  function getDrillQids(k){
   var p=PATHOLOGIES.find(function(x){return x.k===k;})||PATHOLOGIES[0];
   var list=D.questions.filter(function(q){ return (q.k||[]).some(function(kid){ return p.kpRx.test(kid); })||p.re.test(q.stem||""); });
   // Prefer real / sim / calc questions first
   list.sort(function(a,b){
    var sa=(a.real?2:(a.figSvg?1:0)), sb=(b.real?2:(b.figSvg?1:0));
    return sb-sa;
   });
   return list.slice(0,3).map(function(q){return q.id;});
  }
  function startDrill(k){
   var qids=getDrillQids(k);
   if(!qids.length){ toast("未找到匹配题目"); return; }
   App.navPush(); UI.tab="practice";
   // Start 3-question focused micro-drill
   var p=PATHOLOGIES.find(function(x){return x.k===k;})||PATHOLOGIES[0];
   App.startCustomSet(qids, "同病灶微特训 · "+p.title);
  }
  function render(){
   var ranked=aggregate();
   var curKey=activeKey||ranked[0].def.k;
   var cur=(ranked.find(function(x){return x.def.k===curKey;})||ranked[0]).def;
   var totalHits=ranked.reduce(function(s,x){return s+x.cnt;},0);
   var qids=getDrillQids(cur.k);
   return '<div class="card">'
    +'<div class="card-title"><span>AI 错步闭环 · 同病灶微特训</span><span class="tag pri">'+(totalHits?('捕获 '+totalHits+' 次错步'):'8大病灶图谱')+'</span></div>'
    +'<div class="mini-note">自动聚合「纸面拍照 AI 判分（firstErrorStep）」与错因分布，点击病灶立刻对比纠偏并开练 3 道精选题：</div>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0">'
    +ranked.map(function(it){
     var on=(it.def.k===cur.k);
     return '<button type="button" class="app-opt '+(on?"on":"")+'" onclick="PhysLabs.mdPick(\''+it.def.k+'\')">'
      +'<div style="display:flex;justify-content:space-between;align-items:center"><b>'+esc(it.def.title)+'</b>'+(it.cnt?'<span class="tag err">'+it.cnt+'次</span>':'<span class="tag">'+esc(it.def.badge)+'</span>')+'</div>'
      +'</button>';
    }).join("")
    +'</div>'
    +'<div class="reveal-panel" style="background:var(--card-alt);margin-top:4px">'
    +'<div style="font-weight:800;margin-bottom:5px">病灶诊断对照：'+esc(cur.title)+'</div>'
    +'<div class="vdiff-row">'
    +'<div class="vdiff-col" style="border-color:var(--err);background:var(--err-soft)"><b style="color:var(--err)">典型错式</b><div>'+rmt(cur.badEq)+'</div></div>'
    +'<div class="vdiff-col" style="border-color:var(--ok);background:var(--ok-soft)"><b style="color:var(--ok)">规范正式</b><div>'+rmt(cur.goodEq)+'</div></div>'
    +'</div>'
    +'<div class="mini-note" style="margin-top:4px">已匹配同病灶微特训题组：'+qids.join("、")+'</div>'
    +'<button type="button" class="btn primary" style="width:100%;margin-top:7px" onclick="PhysLabs.mdStart(\''+cur.k+'\')">启动 3 题同病灶靶向回炉</button>'
    +'</div>'
    +'</div>';
  }
  return {render:render,select:select,startDrill:startDrill,aggregate:aggregate,getDrillQids:getDrillQids,PATHOLOGIES:PATHOLOGIES};
 })();

 /* ==================== V. 实验异常现象反推故障台 (FaultLab) ==================== */
 const FaultLab=(function(){
  var SCENES=[
   {id:"flt_open",title:"1. 伏安法测电阻：电表异常反差",symptom:"闭合开关瞬间：电流表 A 指针几乎不动（示数为 0），而电压表 V 指针偏转接近电源电动势 E！",
    svg:'<svg viewBox="0 0 280 120" style="width:100%;max-width:300px;height:auto"><rect x="44" y="22" width="192" height="76" fill="none" stroke="#64748b" stroke-width="2"/><rect x="115" y="12" width="50" height="20" fill="var(--card)" stroke="#ef4444" stroke-width="2"/><text x="140" y="26" text-anchor="middle" font-size="11" font-weight="800" fill="#ef4444">Rx 断路?</text><path d="M 95 22 L 95 58 L 185 58 L 185 22" fill="none" stroke="#3b82f6" stroke-width="1.8"/><circle cx="140" cy="58" r="12" fill="var(--card)" stroke="#3b82f6" stroke-width="2"/><text x="140" y="62" text-anchor="middle" font-size="11" font-weight="800" fill="#3b82f6">V≈E</text><circle cx="62" cy="60" r="11" fill="var(--card)" stroke="#64748b" stroke-width="2"/><text x="62" y="64" text-anchor="middle" font-size="10" font-weight="800" fill="#ef4444">A=0</text></svg>',
    opts:[
     {k:"a",t:"与电压表 V 并联的待测电阻 Rx 发生断路（电压表串联进干路测得近电源电动势）",ok:true},
     {k:"b",t:"待测电阻 Rx 发生局部短路",ok:false},
     {k:"c",t:"电流表 A 内部烧毁断路",ok:false},
     {k:"d",t:"滑动变阻器全部接入最大阻值",ok:false}
    ],
    fix:"Rx 断路后，高内阻电压表 V 串联进入主回路：R_V ≈ 3000 Ω 远大于外阻，分走几乎全部电源电动势 U ≈ E，电流 I ≈ E ÷ R_V 极微弱使电流表近 0！"},
   {id:"flt_rheo",title:"2. 滑片移动时电压电流几乎不动",symptom:"串联限流电路中，把滑动变阻器从最左端拉到最右端，电流表和电压表示数几乎一动不动（且一直较大）！",
    svg:'<svg viewBox="0 0 280 120" style="width:100%;max-width:300px;height:auto"><rect x="60" y="42" width="160" height="32" fill="none" stroke="#3b82f6" stroke-width="2.2"/><text x="140" y="62" text-anchor="middle" font-size="11" font-weight="700" fill="#3b82f6">滑动变阻器金属杆短接两端</text><circle cx="72" cy="36" r="5" fill="#ef4444"/><circle cx="208" cy="36" r="5" fill="#ef4444"/><text x="140" y="96" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ef4444">接入上方两接线柱（或均接下端变定值电阻）</text></svg>',
    opts:[
     {k:"a",t:"滑变同时接了上面两个接线柱（等效导线短路），或下面两柱且示数一直很小（等效定值最大阻）",ok:true},
     {k:"b",t:"开关接触不良导致断路",ok:false},
     {k:"c",t:"电压表内阻太小导致分流严重",ok:false},
     {k:"d",t:"电流表量程选大了",ok:false}
    ],
    fix:"正确必须「一上一下」！同时接两上柱时电阻丝完全旁路（电流大且不可调）；同时接两下柱则全部电阻丝定死接入（电流小且不可调）。"},
   {id:"flt_rev",title:"3. 通电瞬间表头指针向左反偏",symptom:"试触开关的一瞬间，电流表指针猛地向左打过零刻度线碰壁，随时可能弯针损坏！",
    svg:'<svg viewBox="0 0 280 110" style="width:100%;max-width:300px;height:auto"><path d="M 70 86 A 70 70 0 0 1 210 86" fill="none" stroke="#94a3b8" stroke-width="6"/><line x1="140" y1="86" x2="72" y2="54" stroke="#ef4444" stroke-width="3"/><text x="140" y="102" text-anchor="middle" font-size="11" font-weight="800" fill="#ef4444">正负接线柱反接（电流从负流出正进错误）</text></svg>',
    opts:[
     {k:"a",t:"电表正、负接线柱接反了（应遵循「红进黑出 / 正入负出」）",ok:true},
     {k:"b",t:"待测电阻阻值过大",ok:false},
     {k:"c",t:"滑动变阻器阻值太小",ok:false},
     {k:"d",t:"没有进行机械调零",ok:false}
    ],
    fix:"机械调零偏差只会偏移半格到一格；通电猛烈反偏到左尽头必是正负接线柱（或电池极性）反接，必须立刻断电对调接线。"},
   {id:"flt_tick",title:"4. 打点计时器打出的不是圆点而是短线",symptom:"在研究匀变速直线运动实验中，纸带抽拉完取下一看，一个个计时点变成了长短不一的短横线甚至拖影划痕！",
    svg:'<svg viewBox="0 0 280 95" style="width:100%;max-width:300px;height:auto"><rect x="20" y="25" width="240" height="44" fill="rgba(245,158,11,.1)" stroke="#64748b" stroke-width="1.5"/><line x1="42" y1="47" x2="58" y2="47" stroke="#ef4444" stroke-width="3.5"/><line x1="86" y1="47" x2="105" y2="47" stroke="#ef4444" stroke-width="3.5"/><line x1="140" y1="47" x2="162" y2="47" stroke="#ef4444" stroke-width="3.5"/><text x="140" y="84" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ef4444">振针过低（或复写纸压得太紧 / 电压过高）</text></svg>',
    opts:[
     {k:"a",t:"振针位置压得过低（撞击接触纸带时间过长），摩擦阻力变大且拖出短线",ok:true},
     {k:"b",t:"改成了直流电源",ok:false},
     {k:"c",t:"没有平衡小车摩擦力",ok:false},
     {k:"d",t:"交流电源频率低于 50 Hz",ok:false}
    ],
    fix:"振针过高会漏点/打不出点；振针过低会一直压蹭纸带拉出短线且增大纸带阻尼导致加速度测量偏小！"},
   {id:"flt_bulb",title:"5. 断开开关时小灯泡突然先闪亮一下再熄灭",symptom:"线圈 L 与灯泡 A 并联电路正常闭合稳定后，突然断开开关 S 的瞬间，灯泡反而比之前明显亮一下再熄灭！",
    svg:'<svg viewBox="0 0 280 110" style="width:100%;max-width:300px;height:auto"><rect x="64" y="24" width="152" height="62" fill="none" stroke="#64748b" stroke-width="2"/><text x="140" y="18" text-anchor="middle" font-size="11" font-weight="700" fill="#3b82f6">线圈 R_L &lt; 灯泡 R_A ⇒ 稳态 I_L &gt; I_A</text><text x="140" y="60" text-anchor="middle" font-size="11.5" font-weight="800" fill="#f97316">断电自感：I_L 突过灯泡反向闪亮！</text></svg>',
    opts:[
     {k:"a",t:"并非故障，而是线圈直流电阻 R_L < 灯泡电阻 R_A（稳态时 I_L > I_A），断电自感电流流过灯泡所致",ok:true},
     {k:"b",t:"灯泡灯丝瞬间烧断短路了",ok:false},
     {k:"c",t:"电源突然输出了高压脉冲",ok:false},
     {k:"d",t:"电容器瞬间反向放电击穿",ok:false}
    ],
    fix:"经典自感判定：只有当原稳态 I_L > I_A 时才会闪亮；若 R_L ≥ R_A（即 I_L ≤ I_A），断开只见逐渐熄灭而不会闪亮！"},
   {id:"flt_af",title:"6. a-F 图像不过原点，在横轴 F 上有正截距",symptom:"探究牛顿第二定律保持小车质量 M 不变，作出的 a-F 图线向右平移，拉力大到一定值后才开始有加速度！",
    svg:'<svg viewBox="0 0 260 110" style="width:100%;max-width:280px;height:auto"><line x1="40" y1="90" x2="230" y2="90" stroke="#64748b" stroke-width="1.8"/><line x1="40" y1="90" x2="40" y2="15" stroke="#64748b" stroke-width="1.8"/><line x1="88" y1="90" x2="215" y2="26" stroke="#ef4444" stroke-width="2.5"/><text x="160" y="103" font-size="10.5" fill="#ef4444" font-weight="700">未平衡摩擦力或垫高倾角过小</text></svg>',
    opts:[
     {k:"a",t:"未平衡摩擦力，或木板右端垫高倾角过小，必须先消耗一段拉力抵消摩擦",ok:true},
     {k:"b",t:"木板右端垫得过高（平衡过度）",ok:false},
     {k:"c",t:"未满足砝码质量 m 远小于小车质量 M（该失真使末端下弯而非截距）",ok:false},
     {k:"d",t:"打点计时器电源电压过低",ok:false}
    ],
    fix:"横轴截距=欠平衡；纵轴截距（F=0 时已有 a）=木板垫太高过平衡；末端弯曲下垂=砝码质量 m 不再远小于 M！"},
   {id:"flt_ohm",title:"7. 多用电表欧姆档测小电阻：指针几乎偏到右端尽头",symptom:"选 ×100 档刚调零测量一个未知电阻 Rₓ，指针咻地一声摆到了最右端 0 Ω 刻度线附近，刻度挤作一团根本读不准！",
    svg:'<svg viewBox="0 0 280 110" style="width:100%;max-width:300px;height:auto"><path d="M 70 86 A 70 70 0 0 1 210 86" fill="none" stroke="#94a3b8" stroke-width="6"/><line x1="140" y1="86" x2="206" y2="54" stroke="#f59e0b" stroke-width="3"/><text x="140" y="102" text-anchor="middle" font-size="11" font-weight="800" fill="#f59e0b">偏角过大 → 电阻太小 → 应换更小倍率档后重欧姆调零</text></svg>',
    opts:[
     {k:"a",t:"所选倍率过大，被测电阻阻值小，应换用更小倍率（如 ×10 或 ×1）并重新进行欧姆调零",ok:true},
     {k:"b",t:"所选倍率过小，应换用 ×1k 大倍率",ok:false},
     {k:"c",t:"表内电池电动势变大",ok:false},
     {k:"d",t:"红黑表笔正负插反了",ok:false}
    ],
    fix:"欧姆刻度「左大右小」！指针偏太右（近 0 Ω）说明实际电阻比中值电阻小得多，必须调小倍率并再次短接红黑表笔欧姆调零！"},
   {id:"flt_micro",title:"8. 螺旋测微器未闭合时 0 刻线没对齐（零误差）",symptom:"测量小钢珠前先把测微螺杆旋紧闭合，发现可动刻度零线停在固定刻度横线上方第 2 格（显示 0.02 mm），之后读数为 3.45 mm。",
    svg:'<svg viewBox="0 0 280 100" style="width:100%;max-width:300px;height:auto"><rect x="30" y="24" width="220" height="52" rx="6" fill="none" stroke="#64748b" stroke-width="1.8"/><text x="140" y="46" text-anchor="middle" font-size="11" font-weight="700" fill="#3b82f6">未夹物时已提前读出 +0.02 mm 正零差</text><text x="140" y="66" text-anchor="middle" font-size="11" font-weight="800" fill="#10b981">真实值 = 测量读数 3.45 − 0.02 = 3.43 mm</text></svg>',
    opts:[
     {k:"a",t:"存在正零点误差，真实直径应减去初读数：3.45 − 0.02 = 3.43 mm",ok:true},
     {k:"b",t:"真实直径应再加上去：3.45 + 0.02 = 3.47 mm",ok:false},
     {k:"c",t:"直接取平均读数不修正",ok:false},
     {k:"d",t:"螺旋测微器估读到 0.1 mm 即可",ok:false}
    ],
    fix:"闭合时若多出 +0.02 mm，说明每次测量读数都会固定偏大 0.02 mm，因此真实值 = 测量值 − 零点初读数（若零线在下方 −0.02 则相减即加上去）。"}
  ];
  var sIdx=0, pick=null;
  function setScene(i){ sIdx=((i%SCENES.length)+SCENES.length)%SCENES.length; pick=null; renderView("none",true); }
  function choose(k){
   if(pick) return;
   pick=k;
   var sc=SCENES[sIdx], opt=sc.opts.find(function(o){return o.k===k;});
   global.PhysStore.recordConcept(sc.id, !!(opt&&opt.ok));
   renderView("none",true);
  }
  function render(){
   var sc=SCENES[sIdx], pickedOpt=pick?sc.opts.find(function(o){return o.k===pick;}):null;
   return '<div class="card">'
    +'<div class="card-title"><span>异常实验现象反推故障诊断台</span><span class="tag pri">'+(sIdx+1)+'/'+SCENES.length+'</span></div>'
    +'<div class="mini-note">由考场真实异常表象反推断路/短路/错接根因，攻克近年新高考实验压轴失分问：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+SCENES.map(function(x,i){return '<button class="'+(i===sIdx?"on":"")+'" onclick="PhysLabs.fltScene('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px">'+esc(sc.title)+'</div>'
    +'<div style="font-size:12.5px;line-height:1.6;padding:8px 9px;margin:5px 0;border-radius:9px;background:rgba(245,158,11,.12);border-left:3px solid var(--warn)"><b>异常现象：</b>'+rmt(sc.symptom)+'</div>'
    +'<div class="wave-svg-box">'+sc.svg+'</div>'
    +'<div style="display:flex;flex-direction:column;gap:7px;margin-top:6px">'
    +sc.opts.map(function(o){
     var cls="opt-btn";
     if(pick){ if(o.ok) cls+=" ok"; else if(o.k===pick) cls+=" err"; }
     return '<button type="button" class="'+cls+'" onclick="PhysLabs.fltPick(\''+o.k+'\')"><span>'+rmt(o.t)+'</span></button>';
    }).join("")
    +'</div>'
    +(pick?('<div class="reveal-panel '+(pickedOpt&&pickedOpt.ok?"ok":"err")+'" style="margin-top:9px">'
     +'<div style="font-weight:800;margin-bottom:4px">'+(pickedOpt&&pickedOpt.ok?"故障定位精准！":"误诊提示")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)"><b>原理解析：</b>'+rmt(sc.fix)+'</div>'
     +'<button type="button" class="btn sm primary" style="margin-top:7px" onclick="PhysLabs.fltScene('+(sIdx+1)+')">下一道故障场景 ›</button></div>'):"")
    +'</div>';
  }
  return {render:render,setScene:setScene,choose:choose,SCENES:SCENES};
 })();

 /* ==================== W. 多过程因果多米诺推演器 (CausalDominoLab) ==================== */
 const CausalDominoLab=(function(){
  var CHAINS=[
   {id:"dm_rod",title:"1. 单杆恒力切割收尾链",toggles:[{k:"constF",lbl:"恒定外力 F"},{k:"constP",lbl:"恒定功率 P"}],
    branches:{
     constF:{nodes:[
      {t:"① 触发源：棒从静止受恒力 F 加速（初速度 v=0 → F合 = F）"},
      {t:"② 电磁响应：速度 v 增大 ⇒ 感生电动势 E = BLv ↑ ⇒ I = BLv ÷ R总 ↑"},
      {t:"③ 受力反馈：安培阻力 F安 = BIL = B²L²v ÷ R总 ↑（方向始终阻碍向右运动）"},
      {t:"④ 拐点结果：a = (F − F安) ÷ m 渐减小；当 F安 = F 时 a = 0 达最大速度 vₘ = FR总 ÷ B²L² 并永远匀速！",warn:true}
     ]},
     constP:{nodes:[
      {t:"① 触发源：电动机维持恒功率 P 牵引导体棒前进（F牵 = \\(\\frac{P}{v}\\)）"},
      {t:"② 双重变化：随着 v ↑，一方面 F牵 = \\(\\frac{P}{v}\\) 减小，另一方面阻力 F安 = B²L²v ÷ R总 增大"},
      {t:"③ 收尾拐点：当 P ÷ vₘ = B²L²vₘ ÷ R总 时 a = 0 ⇒ vₘ = √(P·R总) ÷ (BL)",warn:true},
      {t:"④ 注意：恒功率下安培力冲量仍只用电量 B·L·q 算，但牵引功直接 W牵 = Pt 极简洁！"}
     ]}
    }},
   {id:"dm_cap",title:"2. 平行板电容器动静边界链",toggles:[{k:"on",lbl:"一直闭合接电源 (U恒定)"},{k:"off",lbl:"充电后断开开关 (Q恒定)"}],
    branches:{
     on:{nodes:[
      {t:"① 前提约束：电源锁死板间电压 U 不变（移动极板会有电荷充放电流）"},
      {t:"② 改间距 d 缩小：C = εS ÷ (4πkd) ↑ ⇒ 带电量 Q = CU ↑（电源继续向极板充电）"},
      {t:"③ 场强变化：E = U ÷ d ↑！悬浮带电油滴受向上电场力 qE > mg，立刻向上加速！",warn:true},
      {t:"④ 电势坑：若下板接地，中间点 P 随 E 增大与地电势差 φ_P = E·h 变大（与接地极板距离决定）"}
     ]},
     off:{nodes:[
      {t:"① 前提约束：断开开关后电荷无路可逃，极板总带电量 Q 严格守恒"},
      {t:"② 改间距 d 缩小：C = εS ÷ (4πkd) ↑ ⇒ 电压 U = Q ÷ C ↓ 反而降低！"},
      {t:"③ 惊人不变结论：E = 4πkQ ÷ (εS) 与板距 d 完全无关！只改 d 时 E 纹丝不动，油滴继续悬停静止！",warn:true},
      {t:"④ 反常拐点：但若「插入电介质 ε↑」或「错开正对面积 S↓」，Q不变而 E 就会立刻改变！切勿把“E不变”乱套到 ε 或 S 变化里！"}
     ]}
    }},
   {id:"dm_cir",title:"3. 闭合电路动态与“串反并同”边界",toggles:[{k:"rPos",lbl:"一般干路有内阻 (r>0)"},{k:"ideal",lbl:"理想电源无内阻 (r=0)"}],
    branches:{
     rPos:{nodes:[
      {t:"① 触发源：某并联支路滑动变阻器 R 阻值减小"},
      {t:"② 主干效应：外电路总电阻 R外 ↓ ⇒ 干路总电流 I总 = E ÷ (R外+r) ↑ ⇒ 内电压 Ir ↑ ⇒ 路端电压 U = E − Ir ↓"},
      {t:"③ 串反并同检验：与 R 并联的支路电压同减 ⇒ 电流 I并 ↓；主干或串接分支电流 I串 ↑",warn:true},
      {t:"④ 避坑提醒：口诀仅当「只有一个阻值变化、其余纯阻固定、电源 E/r 恒定」时严格成立！含二极管或非线性元件必须逐步按欧姆定律重推！"}
     ]},
     ideal:{nodes:[
      {t:"① 前提突变：理想电压源 r = 0，无论外电路如何调整，路端电压始终被死死锁在 U = E！",warn:true},
      {t:"② 分支独立：另一并联固定支路电压始终等于 E，其电流、功率纹丝不动（串反并同里的“电压变”彻底失效为 0 变化）"},
      {t:"③ 总电流响应：改变 R 仅改变自身所在支路电流及总电流 I总 = I₁ + I₂"}
     ]}
    }},
   {id:"dm_belt",title:"4. 传送带摩擦突变与能量拐点",toggles:[{k:"low",lbl:"物块 v₀ < v带（滞后加速）"},{k:"high",lbl:"物块 v₀ > v带（超前减速）"}],
    branches:{
     low:{nodes:[
      {t:"① 初态相对滑动：物块比带慢，相对带向后滑 ⇒ 受到向前的滑动摩擦力 f = μmg ⇒ 匀加速 a = μg"},
      {t:"② 共速拐点：当 v块 追上 v带 后，假设水平传送带 ⇒ 滑动摩擦力瞬间消失变为 0！",warn:true},
      {t:"③ 能量账：之后匀速，生热 Q = f·(v带t − ½at²) = ½m(v带² − v₀²)（水平且 v₀=0 时正好多赚的动能等于耗散热量）"}
     ]},
     high:{nodes:[
      {t:"① 初态相对滑动：物块比带快，相对带向前滑 ⇒ 受到向后的滑动摩擦力 f = μmg ⇒ 匀减速 a = −μg"},
      {t:"② 共速拐点：物块减速到与带共速后若无其他外力则一同匀速；若带长不足以共速，则全程未停仍在向前滑离",warn:true},
      {t:"③ 反直觉结论：高速物块减速时「传送带被拖着做正功」还是摩擦力对物块做负功？物块动能减少量 = 生热 Q + 对传送带做功/电动机少输出的电能！"}
     ]}
    }},
   {id:"dm_two",title:"5. 不等宽双金属棒无外力滑行",toggles:[{k:"sameW",lbl:"等宽平行导轨 (L₁=L₂)"},{k:"diffW",lbl:"不等宽阶梯导轨 (L₁=2L₂)"}],
    branches:{
     sameW:{nodes:[
      {t:"① 触发源：棒 1 以 v₀ 射入，切割产生电流使棒 1 减速、棒 2 受同大小反方向安培力加速"},
      {t:"② 安培力等大反向：系统合外力严格为零 ⇒ 全程总动量守恒 m₁v₀ = (m₁+m₂)v共",warn:true},
      {t:"③ 终态条件：最终两棒速度严格相等 E₁ = E₂ ⇒ 净电动势为 0，电流停在 0"}
     ]},
     diffW:{nodes:[
      {t:"① 致命陷阱突变：宽 L₁ ≠ L₂ 时 F₁ = BI·2L₂ ≠ F₂ = BI·L₂！系统总合外力不再为零，总动量不守恒！",warn:true},
      {t:"② 真正稳定条件：回路感生净电动势为零 ⇒ BL₁v₁ = BL₂v₂ ⇒ 稳态速度比 v₁ ÷ v₂ = L₂ ÷ L₁ = 1 ÷ 2（速度不再相等！）",warn:true},
      {t:"③ 正确列式：利用全过程分别对两棒列动量定理冲量比 Δp₁ ÷ Δp₂ = −L₁ ÷ L₂ 联立消去 ∑BILΔt"}
     ]}
    }},
   {id:"dm_self",title:"6. 通电/断电自感多米诺开关",toggles:[{k:"close",lbl:"闭合开关 S 接通瞬间"},{k:"open",lbl:"稳定后突然断开开关 S"}],
    branches:{
     close:{nodes:[
      {t:"① 触发瞬间：开关刚接通，电感线圈磁通量突然从 0 剧增"},
      {t:"② 自感抗拒：线圈产生极大反向自感电动势，相当于「瞬间断路」只走纯电阻/灯泡支路！",warn:true},
      {t:"③ 最终演进：随电流接近稳态，变化率 ΔI÷Δt → 0，自感电动势消失，线圈变回仅算自身极小直流电阻"}
     ]},
     open:{nodes:[
      {t:"① 触发瞬间：开关断开，电源切断；纯电阻支路原本的向右电流瞬间降为 0"},
      {t:"② 线圈接管回路：电感极力维持原向右电流不变，把线圈 L 变成电源，驱动电流「反方向倒灌」过并联灯泡！",warn:true},
      {t:"③ 闪亮充要条件：断开前稳态线圈电流必须严格大于灯泡电流（即 R_L < R_灯），才会先突闪后熄灭"}
     ]}
    }}
  ];
  var cIdx=0, modeMap={}, activeStep=99;
  function setChain(i){ cIdx=((i%CHAINS.length)+CHAINS.length)%CHAINS.length; activeStep=99; renderView("none",true); }
  function setMode(k){ var ch=CHAINS[cIdx]; modeMap[ch.id]=k; activeStep=0; renderView("none",true); }
  function stepNext(){
   var ch=CHAINS[cIdx], m=modeMap[ch.id]||ch.toggles[0].k;
   var len=ch.branches[m].nodes.length;
   activeStep=(activeStep>=len-1)?0:(activeStep+1);
   renderView("none",true);
  }
  function showAll(){ activeStep=99; renderView("none",true); }
  function render(){
   var ch=CHAINS[cIdx], curMode=modeMap[ch.id]||ch.toggles[0].k;
   var br=ch.branches[curMode];
   return '<div class="card">'
    +'<div class="card-title"><span>多过程因果多米诺推演器</span><span class="tag pri">'+(cIdx+1)+'/'+CHAINS.length+'</span></div>'
    +'<div class="mini-note">点击上方模型与边界切换开关，顺着物理因果链步步推演，彻底告别死记“串反并同”：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+CHAINS.map(function(x,i){return '<button class="'+(i===cIdx?"on":"")+'" onclick="PhysLabs.dmChain('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:5px">'+esc(ch.title)+'</div>'
    +'<div class="seg" style="margin-bottom:8px">'+ch.toggles.map(function(tg){return '<button class="'+(tg.k===curMode?"on":"")+'" onclick="PhysLabs.dmMode(\''+tg.k+'\')">'+esc(tg.lbl)+'</button>';}).join("")+'</div>'
    +'<div class="dom-chain">'
    +br.nodes.map(function(nd,ni){
     var vis=(ni<=activeStep);
     var cls="dom-node"+(vis?(nd.warn?" warn":" on"):"");
     return (ni>0?'<div class="dom-arrow">'+(vis?'⬇ 因果触发':'⋮')+'</div>':'')
      +'<div class="'+cls+'" style="'+(vis?'':'opacity:.38')+'">'+rmt(nd.t)+'</div>';
    }).join("")
    +'</div>'
    +'<div class="btn-row">'
    +'<button type="button" class="btn primary" onclick="PhysLabs.dmStep()">▶ 推进下一因果环节</button>'
    +'<button type="button" class="btn ghost" onclick="PhysLabs.dmAll()">展开全链条</button>'
    +'</div>'
    +'</div>';
  }
  return {render:render,setChain:setChain,setMode:setMode,stepNext:stepNext,showAll:showAll,CHAINS:CHAINS};
 })();
 /* ==================== X. 母题条件微扰开关（一题多变对照台） (VariantDialLab) ==================== */
 const VariantDialLab=(function(){
  var ROOTS=[
   {id:"vd_circ",title:"1. 竖直圆周最高点：轻绳 vs 轻杆",
    svg:'<svg viewBox="0 0 260 120" style="width:100%;max-width:280px;height:auto"><circle cx="130" cy="64" r="42" fill="none" stroke="#64748b" stroke-dasharray="4 3" stroke-width="1.6"/><circle cx="130" cy="64" r="3" fill="#3b82f6"/><line x1="130" y1="64" x2="130" y2="22" stroke="#ef4444" stroke-width="2.4"/><circle cx="130" cy="22" r="7" fill="#ef4444"/><text x="144" y="25" font-size="11" font-weight="700" fill="#ef4444">最高点临界</text></svg>',
    aLabel:"A. 轻绳 / 光滑内轨道",bLabel:"B. 轻杆 / 光滑圆管",
    diffs:[
     {item:"受力方向",a:"只能向下拉（T ≥ 0）",b:"既可拉又可向上支撑（F可正可负）"},
     {item:"临界速度",a:"v_min = √(gR)",b:"v_min = 0"},
     {item:"临界切换点",a:"v < √(gR) 必提前脱离圆轨斜抛",b:"0 < v < √(gR) 杆产生向上支持力；v > √(gR) 转为向下拉力"}
    ]},
   {id:"vd_inc",title:"2. 斜面上下滑：光滑 vs 粗糙动摩擦",
    svg:'<svg viewBox="0 0 260 120" style="width:100%;max-width:280px;height:auto"><polygon points="40,104 220,104 40,26" fill="rgba(59,130,246,.12)" stroke="#3b82f6" stroke-width="2"/><rect x="108" y="42" width="26" height="18" transform="rotate(23 121 51)" fill="#f97316"/><text x="160" y="54" font-size="11" font-weight="700" fill="#f97316">倾角 θ · μ vs tanθ</text></svg>',
    aLabel:"A. 光滑斜面 (μ = 0)",bLabel:"B. 粗糙斜面 (μ > 0)",
    diffs:[
     {item:"往返加速度",a:"上滑 a₁ = gsinθ 与下滑 a₂ = gsinθ 对称相等",b:"上滑 g(sinθ+μcosθ) 大于下滑 g(sinθ−μcosθ)，绝不对称！"},
     {item:"到达同高耗时",a:"上滑时间 = 下滑时间",b:"同一段位移：上滑加速度大则耗时更短，下滑较慢耗时更长"},
     {item:"机械能守恒",a:"严格守恒，回底端速率等于初速率",b:"往返总耗散 ΔE = μmgcosθ·总路程"}
    ]},
   {id:"vd_bf",title:"3. 矩形有界磁场：垂直入射 vs 斜入射 θ",
    svg:'<svg viewBox="0 0 260 120" style="width:100%;max-width:280px;height:auto"><rect x="75" y="16" width="110" height="88" fill="rgba(59,130,246,.08)" stroke="#3b82f6" stroke-dasharray="4 3" stroke-width="1.6"/><path d="M 75 76 A 48 48 0 0 1 123 28" fill="none" stroke="#ef4444" stroke-width="2.2"/><text x="130" y="65" text-anchor="middle" font-size="11" font-weight="700" fill="#3b82f6">×× 边界相切 R 变了！</text></svg>',
    aLabel:"A. 垂直左边界射入",bLabel:"B. 与边界斜夹角 30° 射入",
    diffs:[
     {item:"贴右边界临界半径",a:"圆心就在左边界，相切临界：R = d",b:"向上偏斜或向下偏斜对称不再：R(1 ± sin30°) = d"},
     {item:"穿透极限角",a:"从同侧飞出必经过半圆 θ = π，时间 = ½T",b:"从左边界射回圆心角为 2(π−30°) 或 2×30°，对称弦角互补"},
     {item:"速度放缩不变性",a:"所有飞回粒子出射角依然垂直边界",b:"保持「入角多少，出射还偏多少」对称性"}
    ]},
   {id:"vd_vm",title:"4. 伏安测电阻：理想表 vs 真实电表内阻",
    svg:'<svg viewBox="0 0 260 110" style="width:100%;max-width:280px;height:auto"><rect x="40" y="20" width="180" height="70" fill="none" stroke="#64748b" stroke-width="2"/><text x="130" y="58" text-anchor="middle" font-size="11.5" font-weight="800" fill="#2563eb">R测 = U/I 系统误差来自 R_A 与 R_V</text></svg>',
    aLabel:"A. 理想电表 (R_A=0, R_V→∞)",bLabel:"B. 非理想真实表（考虑分压/分流）",
    diffs:[
     {item:"外接测量值 R测",a:"I = I_Rx，R测 = Rx 精确无误",b:"测量值实际是 Rx // R_V 的并联值：R测 < R真（测得偏小！）"},
     {item:"内接测量值 R测",a:"U = U_Rx，R测 = Rx 精确无误",b:"测量值实际是 Rx + R_A 的串联值：R测 > R真（测得偏大！）"},
     {item:"U-I 图像斜率修正",a:"E测 = E真，r测 = r真",b:"若电压表接电源两端，由于 R_V 分流使得 E测 < E真、r测 < r真"}
    ]},
   {id:"vd_col",title:"5. 一维弹性碰撞：等质量 vs 轻碰重/重碰轻",
    svg:'<svg viewBox="0 0 260 100" style="width:100%;max-width:280px;height:auto"><line x1="25" y1="74" x2="235" y2="74" stroke="#64748b" stroke-width="2"/><circle cx="72" cy="58" r="14" fill="#ef4444"/><circle cx="155" cy="58" r="16" fill="#3b82f6"/><text x="130" y="28" text-anchor="middle" font-size="11" font-weight="700" fill="#10b981">弹性碰撞速度表达式微扰对照</text></svg>',
    aLabel:"A. m₁ = m₂ 等质量正碰",bLabel:"B. m₁ ≪ m₂ 乒乓球撞铅球",
    diffs:[
     {item:"碰后 m₁ 速度 v₁'",a:"瞬间完全交换速度：v₁' = 0",b:"原速大反弹：v₁' ≈ −v₀"},
     {item:"被碰体速度 v₂'",a:"m₂ 带走全部初速度：v₂' = v₀",b:"重球几乎纹丝不动：v₂' ≈ 2m₁v₀ ÷ m₂ ≈ 0"},
     {item:"动量传递极值坑",a:"最大动能传递发生在 m₁ = m₂！",b:"但若重球撞轻球（m₁≫m₂），轻球被弹飞以高达 2v₀ 速度冲出去"}
    ]},
   {id:"vd_gas",title:"6. 闭气绝热压缩 vs 等温缓慢压缩",
    svg:'<svg viewBox="0 0 260 110" style="width:100%;max-width:280px;height:auto"><rect x="65" y="22" width="130" height="72" fill="rgba(59,130,246,.1)" stroke="#475569" stroke-width="2"/><line x1="65" y1="54" x2="195" y2="54" stroke="#f97316" stroke-width="4"/><text x="130" y="80" text-anchor="middle" font-size="11" font-weight="700" fill="#2563eb">等温 Q<0 vs 绝热 Q=0</text></svg>',
    aLabel:"A. 导热良好·缓慢等温压缩",bLabel:"B. 绝热气缸·快速推压 (Q = 0)",
    diffs:[
     {item:"温度与内能 ΔU",a:"T 恒定不变，故理想气体 ΔU = 0",b:"外界做正功 W > 0 且不散热 ⇒ ΔU = W > 0 ⇒ 温度急剧升高！"},
     {item:"末态压强大小",a:"体积减半压强刚好翻倍 p₂ = 2p₁",b:"由于 T 也同步上升，绝热压缩末压强严格大于 2p₁！"},
     {item:"热力学第一定律吸放热",a:"W > 0 且 ΔU = 0 ⇒ Q = −W < 0（向外界放热等于做功）",b:"Q = 0，全部功留作内能升温"}
    ]}
  ];
  var rIdx=0, pick="a";
  function setRoot(i){ rIdx=((i%ROOTS.length)+ROOTS.length)%ROOTS.length; renderView("none",true); }
  function setBranch(b){ pick=b; renderView("none",true); }
  function render(){
   var rt=ROOTS[rIdx];
   return '<div class="card">'
    +'<div class="card-title"><span>母题条件微扰开关（一题多变）</span><span class="tag pri">'+(rIdx+1)+'/'+ROOTS.length+'</span></div>'
    +'<div class="mini-note">物理改一个字结论天差地别：拨动下方条件开关，瞬间对照失效方程与临界突变点：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+ROOTS.map(function(x,i){return '<button class="'+(i===rIdx?"on":"")+'" onclick="PhysLabs.vdRoot('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:4px">'+esc(rt.title)+'</div>'
    +'<div class="wave-svg-box">'+rt.svg+'</div>'
    +'<div class="seg" style="margin:6px 0">'
    +'<button class="'+(pick==="a"?"on":"")+'" onclick="PhysLabs.vdBranch(\'a\')">'+esc(rt.aLabel)+'</button>'
    +'<button class="'+(pick==="b"?"on":"")+'" onclick="PhysLabs.vdBranch(\'b\')">'+esc(rt.bLabel)+'</button>'
    +'</div>'
    +rt.diffs.map(function(df){
     return '<div style="margin-bottom:7px"><div style="font-size:11.5px;font-weight:800;color:var(--primary);margin-bottom:3px">'+esc(df.item)+'</div>'
      +'<div class="vdiff-row">'
      +'<div class="vdiff-col '+(pick==="a"?"chg":"")+'"><b>原条件 A：</b><div>'+rmt(df.a)+'</div></div>'
      +'<div class="vdiff-col '+(pick==="b"?"chg":"")+'"><b>微扰条件 B：</b><div>'+rmt(df.b)+'</div></div>'
      +'</div></div>';
    }).join("")
    +'</div>';
  }
  return {render:render,setRoot:setRoot,setBranch:setBranch,ROOTS:ROOTS};
 })();

 /* ==================== Y. 双参考系同屏对照台 (RefFrameLab) ==================== */
 const RefFrameLab=(function(){
  var SCENES=[
   {id:"rf_belt",title:"1. 传送带无初速放煤块（v₀=0, v带=4 m/s）",
    note:"看右图！在传送带随动参考系中，煤块初速度为 −4 m/s 一直匀减速停下，划痕 Δx 就是煤块退行的纯距离！",
    leftLbl:"地面静止系（看煤块加速前进）",rightLbl:"传送带随动系（看煤块向左退滑留划痕）",
    evalAt:function(p){
     // p in [0,1], total t = 2s, a=2 m/s^2 -> v=4 at t=2s
     var t=p*2.0, xBelt=4*t, xBlk=t*t, vBlk=2*t, dRel=xBelt-xBlk, Q=0.2*10*dRel;
     return {t:t, xBelt:xBelt, xBlk:xBlk, dRel:dRel, vBlk:vBlk, vRel:vBlk-4, Q:Q,
      statL:"v块="+vBlk.toFixed(1)+" m/s · x块="+xBlk.toFixed(2)+" m · x带="+xBelt.toFixed(2)+" m",
      statR:"v相对="+(vBlk-4).toFixed(1)+" m/s · 划痕 Δx="+dRel.toFixed(2)+" m · 生热 Q="+Q.toFixed(1)+" J (对标 m=1kg)"};
    }},
   {id:"rf_plank",title:"2. 光滑面木板-滑块相对停下（m=1kg, M=2kg, v₀=6 m/s）",
    note:"质心系/木板系对照：地面系算各自动能差，而在随动共速终点里净损耗恰好是相对动能 ½μ_折 v₀²！",
    leftLbl:"地面静止系",rightLbl:"木板随动系（观察相对滑行停止）",
    evalAt:function(p){
     var t=p*1.2, vCo=2.0, vM=6-3.33*t, vP=1.67*t;
     if(vM<vCo){ vM=vCo; vP=vCo; }
     var xM=3.6*p, xP=1.2*p, dRel=Math.max(0,xM-xP);
     var Q=12*p;
     return {t:t, xBelt:xP*2.2, xBlk:xM*2.2, dRel:dRel*2.2, vBlk:vM, vRel:vM-vP, Q:Q,
      statL:"v滑="+vM.toFixed(1)+" m/s · v板="+vP.toFixed(1)+" m/s（终共速 2.0 m/s）",
      statR:"相对速度="+(vM-vP).toFixed(1)+" m/s · 相对滑移 Δx="+dRel.toFixed(2)+" m · 生热 "+Q.toFixed(1)+" J"};
    }},
   {id:"rf_spring",title:"3. 弹簧连接体对撞（m₁=m₂=1kg, 初始 v₀=4 m/s）",
    note:"弹簧压缩最短瞬间，两球在「质心系」里同步瞬间静止！全部相对动能 ½(½m)v₀² 100% 变成弹性势能 Ep_max！",
    leftLbl:"地面系（双球向右整体漂移+伸缩）",rightLbl:"质心系（对称双向压缩与弹回）",
    evalAt:function(p){
     var ang=p*Math.PI;
     var xCo=2.0*p*4.0;
     var comp=Math.sin(ang);
     var ep=4.0*comp*comp;
     return {t:p, xBelt:xCo+1.5*(1-0.6*comp), xBlk:xCo-1.5*(1-0.6*comp), dRel:1.5+1.2*comp, vBlk:2*(1+Math.cos(ang)), vRel:4*Math.cos(ang), Q:ep,
      statL:"质心速度 v共=2.0 m/s · 弹性势能 Ep="+ep.toFixed(2)+" J",
      statR:"质心系看两球对称相向减速至 0，最大 Ep = 4.00 J（½mv₀² 仅用一半！）"};
    }},
   {id:"rf_car",title:"4. 匀加速车厢抛球/摆线（a = g 水平向右）",
    note:"站在加速车厢非惯性系里，等效多出一个向左的惯性力 F惯 = ma，车厢内自由下落与单摆等同“斜重力场” g' = √(g²+a²)！",
    leftLbl:"地面系（竖直下落 + 车向前追逃）",rightLbl:"加速车厢系（物体向后斜直线飘落 θ=45°）",
    evalAt:function(p){
     var xCar=3.0*p*p, xBall=0.5*p*2, yBall=p*p*3.8, dRel=Math.max(0,xCar-xBall);
     return {t:p, xBelt:xCar*1.4, xBlk:xBall*1.4, dRel:dRel*1.4, vBlk:p*9.8, vRel:p*4.5, Q:yBall,
      statL:"地面看小球竖直自由下落（或初速水平抛），车厢右侧地板向前跑开",
      statR:"车内看轨迹呈清晰 45° 斜直线（等效竖直场沿合力方向）"};
    }}
  ];
  var sIdx=0, phase=0.45, playing=false, rafId=null;
  function stop(){ if(rafId){ clearInterval(rafId); rafId=null; } playing=false; }
  function setScene(i){ stop(); sIdx=((i%SCENES.length)+SCENES.length)%SCENES.length; phase=0.35; renderView("none",true); }
  function setPhase(v){ stop(); phase=Math.max(0,Math.min(1,Number(v)||0)); renderView("none",true); }
  function togglePlay(){
   if(playing){ stop(); renderView("none",true); return; }
   playing=true;
   rafId=setInterval(function(){
    phase+=0.04;
    if(phase>1) phase=0;
    var host=document.getElementById("rf-host");
    if(!host){ stop(); return; }
    host.innerHTML=renderPanes();
   },75);
   renderView("none",true);
  }
  function renderPanes(){
   var sc=SCENES[sIdx], st=sc.evalAt(phase);
   var bxL=Math.min(225,Math.max(30,36+st.xBlk*24)), bxP=Math.min(225,Math.max(30,36+st.xBelt*24));
   var bxR=Math.min(225,Math.max(30,150-st.dRel*22));
   var svgL='<svg viewBox="0 0 280 76" style="width:100%;height:auto">'
    +'<line x1="16" y1="58" x2="264" y2="58" stroke="#64748b" stroke-width="2"/>'
    +'<rect x="'+(bxP-18).toFixed(1)+'" y="46" width="52" height="12" rx="3" fill="rgba(59,130,246,.3)" stroke="#2563eb" stroke-width="1.5"/>'
    +'<rect x="'+(bxL-12).toFixed(1)+'" y="26" width="24" height="20" rx="3" fill="#ef4444"/><text x="'+bxL.toFixed(1)+'" y="40" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">m</text>'
    +'<text x="16" y="16" font-size="10" font-weight="700" fill="#475569">参考标尺 0 ───────▶ +x (地面不动)</text></svg>';
   var svgR='<svg viewBox="0 0 280 76" style="width:100%;height:auto">'
    +'<line x1="16" y1="58" x2="264" y2="58" stroke="#64748b" stroke-width="2"/>'
    +'<rect x="92" y="46" width="96" height="12" rx="3" fill="rgba(16,185,129,.25)" stroke="#059669" stroke-width="1.5"/>'
    +'<line x1="'+bxR.toFixed(1)+'" y1="52" x2="152" y2="52" stroke="#f97316" stroke-width="3" stroke-dasharray="4 2"/>'
    +'<rect x="'+(bxR-12).toFixed(1)+'" y="26" width="24" height="20" rx="3" fill="#f97316"/><text x="'+bxR.toFixed(1)+'" y="40" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">m</text>'
    +'<text x="16" y="16" font-size="10" font-weight="700" fill="#059669">随动零点锁定（直接读出相对划痕/间距）</text></svg>';
   return '<div class="ref-grid">'
    +'<div class="ref-pane"><div class="ref-pane-hd"><span>'+esc(sc.leftLbl)+'</span></div>'+svgL+'<div class="mini-note" style="color:var(--fg)">'+esc(st.statL)+'</div></div>'
    +'<div class="ref-pane" style="border-color:var(--ok)"><div class="ref-pane-hd"><span>'+esc(sc.rightLbl)+'</span></div>'+svgR+'<div class="mini-note" style="color:var(--ok);font-weight:700">'+esc(st.statR)+'</div></div>'
    +'</div>';
  }
  function render(){
   var sc=SCENES[sIdx];
   return '<div class="card">'
    +'<div class="card-title"><span>双参考系同屏对照台</span><span class="tag pri">'+(sIdx+1)+'/'+SCENES.length+'</span></div>'
    +'<div class="mini-note">地面参考系 vs 随动/质心参考系并排运行，看懂「相对位移算热量」与质心瞬间动能极限：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+SCENES.map(function(x,i){return '<button class="'+(i===sIdx?"on":"")+'" onclick="PhysLabs.rfScene('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px">'+esc(sc.title)+'</div>'
    +'<div class="mini-note" style="margin:3px 0 6px;color:var(--fg)">'+esc(sc.note)+'</div>'
    +'<div id="rf-host">'+renderPanes()+'</div>'
    +'<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><button type="button" class="btn sm primary" onclick="PhysLabs.rfPlay()">'+(playing?"暂停":"同步演示")+'</button>'
    +'<input type="range" min="0" max="1" step="0.02" value="'+phase+'" style="flex:1;min-width:0" oninput="PhysLabs.rfPhase(this.value)"></div>'
    +'</div>';
  }
  return {render:render,setScene:setScene,setPhase:setPhase,togglePlay:togglePlay,stop:stop,SCENES:SCENES};
 })();

 /* ==================== Z. 机械波多解穷举 & 棱镜光路临界器 (WaveOpticsLab) ==================== */
 const WaveOpticsLab=(function(){
  var tab="wave", dir=1, dx=2, nSol=0, lam=8, dt=0.4;
  var incDeg=35, nRed=1.45, nVio=1.62;
  function setTab(t){ tab=t; renderView("none",true); }
  function setDir(d){ dir=d; renderView("none",true); }
  function setN(n){ nSol=Math.max(0,Math.min(3,Number(n)||0)); renderView("none",true); }
  function setInc(v){ incDeg=Math.max(5,Math.min(82,Number(v)||35)); renderView("none",true); }
  function renderWave(){
   // Draw t=0 solid blue wave & t=dt dashed orange wave
   var shiftPx=(dir>0)?((dx+nSol*lam)/lam*96):(-(dx+nSol*lam)/lam*96);
   var pts0=[], pts1=[];
   for(var x=0;x<=260;x+=4){
    var y0=65-28*Math.sin((x/96)*2*Math.PI);
    var y1=65-28*Math.sin(((x-shiftPx)/96)*2*Math.PI);
    pts0.push((x+20)+","+y0.toFixed(1));
    pts1.push((x+20)+","+y1.toFixed(1));
   }
   var dist=dx+nSol*lam;
   var v=(dist/dt).toFixed(1), T=((lam*dt)/dist).toFixed(2);
   return '<div class="seg" style="margin-bottom:7px"><button class="on" onclick="PhysLabs.woTab(\'wave\')">机械波多解穷举仪</button><button class="" onclick="PhysLabs.woTab(\'opt\')">光路折射与全反射临界</button></div>'
    +'<div class="mini-note">已知波长 λ = 8 m、Δt = 0.4 s 内波形至少移过 2 m。切换方向与周期倍数 n，查看全部合理多解：</div>'
    +'<div class="wave-svg-box"><svg viewBox="0 0 300 128" style="width:100%;max-width:320px;height:auto">'
    +'<line x1="16" y1="65" x2="288" y2="65" stroke="#94a3b8" stroke-width="1.2"/>'
    +'<polyline points="'+pts0.join(" ")+'" fill="none" stroke="#3b82f6" stroke-width="2.4"/>'
    +'<polyline points="'+pts1.join(" ")+'" fill="none" stroke="#f97316" stroke-width="2.2" stroke-dasharray="5 3"/>'
    +'<text x="20" y="18" font-size="10.5" font-weight="700" fill="#3b82f6">━━ t=0 实线波形</text>'
    +'<text x="150" y="18" font-size="10.5" font-weight="700" fill="#f97316">┄┄ t=0.4 s 虚线波形</text>'
    +'<text x="150" y="116" text-anchor="middle" font-size="11" font-weight="800" fill="#10b981">'+(dir>0?"向右 +x 传播":"向左 −x 传播")+' · 整数周期 n='+nSol+' · 传播 Δx = '+(dir>0?dx:(lam-dx))+'+'+nSol+'λ</text>'
    +'</svg></div>'
    +'<div class="seg" style="margin-bottom:6px"><button class="'+(dir>0?"on":"")+'" onclick="PhysLabs.woDir(1)">向右传播 (+x)</button><button class="'+(dir<0?"on":"")+'" onclick="PhysLabs.woDir(-1)">向左传播 (−x)</button></div>'
    +'<div class="seg" style="margin-bottom:6px">'+[0,1,2,3].map(function(n){return '<button class="'+(n===nSol?"on":"")+'" onclick="PhysLabs.woN('+n+')">n = '+n+'</button>';}).join("")+'</div>'
    +'<div class="reveal-panel ok" style="margin-top:4px">'
    +'<div><b>当前通解方程：</b>传播距离 Δs = '+((dir>0?dx:(lam-dx))+nSol*lam)+' m（'+(dir>0?"右行通式 (nλ+2)":"左行通式 (nλ+6)")+'）</div>'
    +'<div class="mini-note" style="color:var(--fg);margin-top:3px"><b>波速 v =</b> '+(((dir>0?dx:(lam-dx))+nSol*lam)/dt).toFixed(1)+' m/s · <b>周期 T =</b> '+(lam/(((dir>0?dx:(lam-dx))+nSol*lam)/dt)).toFixed(3)+' s</div>'
    +'</div>';
  }
  function renderOpt(){
   var critRed=Math.asin(1/nRed)*180/Math.PI, critVio=Math.asin(1/nVio)*180/Math.PI;
   var rad=incDeg*Math.PI/180;
   var ix=150, iy=78, x0=ix-62*Math.sin(rad), y0=iy+62*Math.cos(rad);
   var xr=ix+62*Math.sin(rad), yr=iy+62*Math.cos(rad);
   var redTir=(incDeg>=critRed), vioTir=(incDeg>=critVio);
   var outRed="", outVio="";
   if(!redTir){
    var rAng=Math.asin(nRed*Math.sin(rad));
    outRed='<line x1="'+ix+'" y1="'+iy+'" x2="'+(ix+62*Math.sin(rAng)).toFixed(1)+'" y2="'+(iy-62*Math.cos(rAng)).toFixed(1)+'" stroke="#ef4444" stroke-width="2.3"/>';
   }
   if(!vioTir){
    var vAng=Math.asin(nVio*Math.sin(rad));
    outVio='<line x1="'+ix+'" y1="'+iy+'" x2="'+(ix+62*Math.sin(vAng)).toFixed(1)+'" y2="'+(iy-62*Math.cos(vAng)).toFixed(1)+'" stroke="#8b5cf6" stroke-width="2.1"/>';
   }
   return '<div class="seg" style="margin-bottom:7px"><button class="" onclick="PhysLabs.woTab(\'wave\')">机械波多解穷举仪</button><button class="on" onclick="PhysLabs.woTab(\'opt\')">光路折射与全反射临界</button></div>'
    +'<div class="mini-note">由玻璃介质（下，n紫=1.62 > n红=1.45）射向空气（上），拖动入射角观察紫光先全反射消失、红光后消失！</div>'
    +'<div class="wave-svg-box"><svg viewBox="0 0 300 148" style="width:100%;max-width:320px;height:auto">'
    +'<rect x="20" y="78" width="260" height="62" fill="rgba(59,130,246,.12)"/>'
    +'<line x1="20" y1="78" x2="280" y2="78" stroke="#475569" stroke-width="2"/>'
    +'<line x1="150" y1="12" x2="150" y2="138" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1.2"/>'
    +'<line x1="'+x0.toFixed(1)+'" y1="'+y0.toFixed(1)+'" x2="'+ix+'" y2="'+iy+'" stroke="#f59e0b" stroke-width="2.6"/>'
    +'<line x1="'+ix+'" y1="'+iy+'" x2="'+xr.toFixed(1)+'" y2="'+yr.toFixed(1)+'" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3"/>'
    +outRed+outVio
    +'<text x="26" y="28" font-size="10.5" font-weight="700" fill="#64748b">空气 (n=1.00)</text>'
    +'<text x="26" y="132" font-size="10.5" font-weight="700" fill="#2563eb">介质玻璃 (入射角 '+incDeg+'°)</text>'
    +'</svg></div>'
    +'<div style="display:flex;align-items:center;gap:8px;margin:6px 0"><span style="font-size:12px;font-weight:700">入射角 θ：'+incDeg+'°</span><input type="range" min="5" max="75" step="1" value="'+incDeg+'" style="flex:1;min-width:0" oninput="PhysLabs.woInc(this.value)"></div>'
    +'<div class="reveal-panel '+((redTir||vioTir)?"warn":"ok")+'">'
    +'<div><b>紫光 (n=1.62，临界角 '+critVio.toFixed(1)+'°)：</b>'+(vioTir?"折射光已消失，发生全反射！":"正常折射射出空气")+'</div>'
    +'<div style="margin-top:3px"><b>红光 (n=1.45，临界角 '+critRed.toFixed(1)+'°)：</b>'+(redTir?"折射光已消失，发生全反射！":"正常折射射出空气")+'</div>'
    +'</div>';
  }
  function render(){
   return '<div class="card">'
    +'<div class="card-title"><span>波动多解与几何光路临界实验室</span><span class="tag pri">选修一</span></div>'
    +(tab==="wave"?renderWave():renderOpt())
    +'</div>';
  }
  return {render:render,setTab:setTab,setDir:setDir,setN:setN,setInc:setInc};
 })();

 /* ==================== AA2. 物理里的数学卡点专训 (MathBridgeLab) ==================== */
 const MathBridgeLab=(function(){
  var CASES=[
   {id:"mb_aux",title:"1. 辅助角公式求斜拉最小力",
    stem:"质量 m 的物体置于水平桌面，动摩擦因数 μ，用仰角 θ 斜向上拉物体匀速前进，已知拉力 F = μmg ÷ (cosθ + μsinθ)，何时拉力 F 取得最小值？",
    opts:[
     {k:"a",t:"将分母合成为 √(1+μ²)·sin(θ+φ)，当 tanθ = μ（即 θ 等于摩擦角）时 F_min = μmg ÷ √(1+μ²)",ok:true},
     {k:"b",t:"水平拉 θ = 0° 时肯定最省力（F_min = μmg）",ok:false},
     {k:"c",t:"θ = 45° 时恒取极小值",ok:false}
    ],why:"辅助角合一铁律：a·cosθ + b·sinθ 最大值永远是 √(a²+b²)，此时 tanθ = b ÷ a = μ（向上斜拉减轻了正压力，比平拉更省力！）"},
   {id:"mb_geo",title:"2. 圆形有界磁场找圆心弦垂半径法",
    stem:"粒子以速度 v 径直正对半径 R₀ 圆形磁场圆心 O 射入，偏转角 60° 后射出，怎么用 1 步几何算出轨道圆半径 r？",
    opts:[
     {k:"a",t:"正对圆心射入速度垂直圆周半径 ⇒ 径向直连对称三角形，直接得 r = R₀ ÷ tan(60° ÷ 2) = √3 R₀",ok:true},
     {k:"b",t:"直接用弦长公式 2r·sin60° = R₀",ok:false},
     {k:"c",t:"轨迹半径必等于磁场半径 r = R₀",ok:false}
    ],why:"圆心连入/出射点的半径垂直于速度，而磁场圆心连入射点本身也是速度方向 ⇒ 构成两直角对称直角三角形，半偏向角 θ÷2 正对磁场半径 R₀！"},
   {id:"mb_quad",title:"3. 匀变速追及二次方程判别式临界",
    stem:"甲以 v₀ 匀速追从静止加速 a 的乙（初始相距 Δx₀），列位移相等化为 ½at² − v₀t + Δx₀ = 0，何时恰好追不上又不相撞？",
    opts:[
     {k:"a",t:"判别式 Δ = v₀² − 2aΔx₀ ≤ 0 ⇒ 当且仅当两车速度相等时刻仍有距离余量或恰好 Δ=0 擦身",ok:true},
     {k:"b",t:"只要 Δ > 0 就只有一次相遇",ok:false},
     {k:"c",t:"判别式 Δ = 0 代表永远追不上且越甩越远",ok:false}
    ],why:"二次函数视角与“共速判据”完全等效：Δ > 0 有两解（追上一次再被反超一次）；Δ = 0 唯一切点正好共速；Δ < 0 无实根追不上！"},
   {id:"mb_ineq",title:"4. 均值不等式求闭合电路外阻极值",
    stem:"输出功率 P = E²R ÷ (R + r)² = E² ÷ (R + r²÷R + 2r)，如何用均值不等式一眼锁定峰值条件与双解 R₁R₂ 规律？",
    opts:[
     {k:"a",t:"当且仅当 R = r² ÷ R 即 R = r 时分母最小输出功率最大 P_max = E² ÷ (4r)；且任意两等功率电阻必满足 R₁R₂ = r²",ok:true},
     {k:"b",t:"当 R₁ + R₂ = r 时两阻值输出功率相等",ok:false},
     {k:"c",t:"R 越大输出功率越大",ok:false}
    ],why:"由均值不等式 ab ≤ ((a+b)÷2)² 及对称双解 R₁·R₂ = r²（比如 r=4 Ω 时，R₁=2 Ω 和 R₂=8 Ω 输出功率严格相等！）"},
   {id:"mb_star",title:"5. 双星轨道半径比与总周期消元技巧",
    stem:"已知双星间距 L、角速度 ω 相等且 m₁ω²r₁ = m₂ω²r₂，怎么 2 步消掉 r₁ 求周期 T？",
    opts:[
     {k:"a",t:"由质量反比得 r₁ = m₂L ÷ (m₁+m₂)，代入 Gm₁m₂ ÷ L² = m₁(4π²÷T²)r₁ 两边约去 m₁m₂ 得 T = 2π√(L³÷G(m₁+m₂))",ok:true},
     {k:"b",t:"把 L ÷ 2 直接当作 r₁ 代入牛顿万有引力公式",ok:false},
     {k:"c",t:"令 r₁ = m₁L ÷ (m₁+m₂) 正比于质量",ok:false}
    ],why:"距离 L 越重的一方离共同质心越近（反比按对方质量占比），消元后分母出现质量之和 m₁ + m₂！"},
   {id:"mb_sum",title:"6. 微元累加 ∑iΔt = q 在导轨变加速中的收割",
    stem:"两根未知规律变化的变加速切割导轨过程滑过距离 x，已知平均电阻 R，不用求瞬时 v(t) 怎么立刻求出总电荷量与末速差？",
    opts:[
     {k:"a",t:"对微小时间内 BILΔt = mΔv 两边累加求和得 BL·q = m(v₂−v₁)，且总电量 q = ΔΦ ÷ R总 = BLx ÷ R总！",ok:true},
     {k:"b",t:"先算末速再按 q = ½(I₀+I_t)·t 求平均值",ok:false},
     {k:"c",t:"变加速运动不能使用动量定理累加",ok:false}
    ],why:"非匀变速过程中平均电流不一定等于首尾电流一半，但法拉第平均电动势乘时间 q = ΔΦ ÷ R 永远精确无条件成立！"}
  ];
  var idx=0, pick=null;
  function setIdx(i){ idx=((i%CASES.length)+CASES.length)%CASES.length; pick=null; renderView("none",true); }
  function choose(k){
   if(pick) return;
   pick=k;
   var c=CASES[idx], o=c.opts.find(function(x){return x.k===k;});
   global.PhysStore.recordConcept(c.id, !!(o&&o.ok));
   renderView("none",true);
  }
  function render(){
   var c=CASES[idx], po=pick?c.opts.find(function(x){return x.k===pick;}):null;
   return '<div class="card">'
    +'<div class="card-title"><span>物理里的数学卡点专训（最后2步）</span><span class="tag pri">'+(idx+1)+'/'+CASES.length+'</span></div>'
    +'<div class="mini-note">物理方程列对了却总在辅助角、均值不等式、弦垂几何或微元消元前卡壳？专练这 6 把数学钥匙：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+CASES.map(function(x,i){return '<button class="'+(i===idx?"on":"")+'" onclick="PhysLabs.mbIdx('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:4px">'+esc(c.title)+'</div>'
    +'<div style="font-size:12.5px;line-height:1.6;padding:8px;border-radius:9px;background:var(--card-alt);border:1px solid var(--border);margin-bottom:8px">'+rmt(c.stem)+'</div>'
    +c.opts.map(function(o){
     var cls="opt-btn";
     if(pick){ if(o.ok) cls+=" ok"; else if(o.k===pick) cls+=" err"; }
     return '<button type="button" class="'+cls+'" style="margin-bottom:6px" onclick="PhysLabs.mbPick(\''+o.k+'\')"><span>'+rmt(o.t)+'</span></button>';
    }).join("")
    +(pick?('<div class="reveal-panel '+(po&&po.ok?"ok":"err")+'" style="margin-top:6px">'
     +'<div style="font-weight:800;margin-bottom:4px">'+(po&&po.ok?"数学收割精确！":"卡点思路偏了")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)">'+rmt(c.why)+'</div>'
     +'<button type="button" class="btn sm primary" style="margin-top:6px" onclick="PhysLabs.mbIdx('+(idx+1)+')">下一道数学卡点 ›</button></div>'):"")
    +'</div>';
  }
  return {render:render,setIdx:setIdx,choose:choose,CASES:CASES};
 })();

 /* ==================== AB2. 高考命题人反设陷阱工坊 (TrapSetterLab) ==================== */
 const TrapSetterLab=(function(){
  var ITEMS=[
   {id:"ts_brake",title:"1. 刹车位移防超算命题陷阱",stem:"汽车初速度 v₀=20 m/s 刹车做 a=−5 m/s² 匀减速运动，求 6 秒内位移（正解：t停=4 s ⇒ x=40 m）。作为命题人，以下哪 3 个错误数字最能诱捕粗心考生？",
    choices:[
     {id:"t1",txt:"30 m（直接按 t=6 s 硬代 x = 20×6 − ½×5×36 = 30 m）",deadly:true,why:"超级高杀伤率：80% 没先判断停车时间的学生都会精准算成 30 m！"},
     {id:"t2",txt:"60 m（漏掉 ½ 写成 v₀t−½·0 或 20×4 − ½×5×4² 等粗心算术）",deadly:true,why:"中杀伤率：常见把减速当匀速或符号乘错"},
     {id:"t3",txt:"210 m（误把刹车加速当正向加速 +5 m/s² 代入）",deadly:true,why:"高迷惑性：正负号代入相反结果刚好凑整"},
     {id:"w1",txt:"39.9999 m（毫无意义的小数）",deadly:false,why:"无效干扰项：学生一眼看出不可能选这种无规律小数"},
     {id:"w2",txt:"−120 km/h（连单位都不是位移 m）",deadly:false,why:"送分破绽：单位维度完全不对，起不到欺骗作用"}
    ]},
   {id:"ts_cap",title:"2. 电容器断开后场强不变命题陷阱",stem:"电容器充电断开电源后将上板下移使间距减半 d' = d/2，油滴原先静止（正解：C翻倍、U减半、E不变、油滴仍静止）。如何编出高杀伤力错项？",
    choices:[
     {id:"t1",txt:"电压 U 保持不变，故 d 减半后场强 E 加倍，油滴向上加速",deadly:true,why:"顶级错项：专骗分不清「接电源 U 不变」与「断电源 Q 不变」的学生"},
     {id:"t2",txt:"带电量 Q 减半，因为电容增大而电量平摊",deadly:true,why:"经典逻辑误区：把断开极板的守恒电量 Q 误认成会流失"},
     {id:"t3",txt:"场强 E 变为原来一半，油滴向下做匀加速运动",deadly:true,why:"高诱捕力：顺着 U 减半误用 E=U÷d 但忘 d 也减半"},
     {id:"w1",txt:"油滴变成正电电荷并立刻消失",deadly:false,why:"荒谬破绽：违背电荷守恒常识"}
    ]},
   {id:"ts_rope",title:"3. 绳杆竖直圆周最高点反命题陷阱",stem:"轻绳拉球刚好通过半径 R=0.9 m 竖直最高点（正解 v=√(gR)=3 m/s）。选出最有水平的 3 个陷阱错项：",
    choices:[
     {id:"t1",txt:"0 m/s（故意拿轻杆/光滑圆管最高点临界 0 来混淆）",deadly:true,why:"最致命错项！每年大把学生混用轻绳与轻杆模型临界速度"},
     {id:"t2",txt:"3√2 m/s 或 6 m/s（误把绳子重力充当半圆动能差或直径 2R 当 R 代入）",deadly:true,why:"常见计算坑：把 R 误代成 2R 算出 √(2gR)"},
     {id:"t3",txt:"受重力、拉力和一个独立的「向心力」共三个力",deadly:true,why:"经典概念诱饵：专抓乱画独立向心力的学生"},
     {id:"w1",txt:"速率等于光速 3×10⁸ m/s",deadly:false,why:"低级凑数：不可能选"}
    ]},
   {id:"ts_flux",title:"4. 翻转线圈磁通量变化 ΔΦ 命题陷阱",stem:"面积 S 线圈在 B 磁场中垂直放置（Φ₁=BS），翻转 180° 后（正解：|ΔΦ| = 2BS）。作为命题人怎么设坑？",
    choices:[
     {id:"t1",txt:"0 Wb（误认为转动一周回原对称面 Φ₂ = Φ₁ 相减为 0）",deadly:true,why:"头号错项！忽视磁通量正反面穿透方向规定，少乘 2 倍"},
     {id:"t2",txt:"BS（误以 Φ₂ = 0 来算 ΔΦ = BS − 0）",deadly:true,why:"把旋转 180° 错当成旋转 90°"},
     {id:"t3",txt:"½BS（混入正弦三角因子错误）",deadly:true,why:"记忆模糊诱骗"},
     {id:"w1",txt:"BS·T²（单位都不是 Wb）",deadly:false,why:"量纲明显错误"}
    ]}
  ];
  var idx=0, picks={}, checked=false;
  function setIdx(i){ idx=((i%ITEMS.length)+ITEMS.length)%ITEMS.length; picks={}; checked=false; renderView("none",true); }
  function toggle(id){ if(checked) return; picks[id]=!picks[id]; renderView("none",true); }
  function check(){
   checked=true;
   var it=ITEMS[idx], hit=0, bad=0;
   it.choices.forEach(function(c){ if(c.deadly&&picks[c.id]) hit++; if(!c.deadly&&picks[c.id]) bad++; });
   global.PhysStore.recordConcept(it.id, hit>=3&&bad===0);
   renderView("none",true);
  }
  function render(){
   var it=ITEMS[idx], hit=0, bad=0;
   it.choices.forEach(function(c){ if(c.deadly&&picks[c.id]) hit++; if(!c.deadly&&picks[c.id]) bad++; });
   return '<div class="card">'
    +'<div class="card-title"><span>高考命题人反设陷阱工坊</span><span class="tag pri">'+(idx+1)+'/'+ITEMS.length+'</span></div>'
    +'<div class="mini-note">换位当一次命题老师：挑出最具欺骗性、最能抓到学生常见错因的「高杀伤干扰项」（选 3 个致命陷阱）：</div>'
    +'<div class="seg v5-seg" style="margin:6px 0">'+ITEMS.map(function(x,i){return '<button class="'+(i===idx?"on":"")+'" onclick="PhysLabs.tsIdx('+i+')">'+(i+1)+'</button>';}).join("")+'</div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:4px">'+esc(it.title)+'</div>'
    +'<div style="font-size:12.5px;line-height:1.6;padding:8px;border-radius:9px;background:var(--card-alt);border:1px solid var(--border);margin-bottom:8px">'+rmt(it.stem)+'</div>'
    +it.choices.map(function(c){
     var cls="opt-btn";
     if(checked){ if(c.deadly&&picks[c.id]) cls+=" ok"; else if(!c.deadly&&picks[c.id]) cls+=" err"; else if(c.deadly) cls+=" on"; }
     else if(picks[c.id]) cls+=" on";
     return '<button type="button" class="'+cls+'" style="margin-bottom:6px" onclick="PhysLabs.tsPick(\''+c.id+'\')"><span>'+rmt(c.txt)+(checked?('<div class="mini-note" style="margin-top:3px;color:var(--fg)">'+rmt(c.why)+'</div>'):"")+'</span></button>';
    }).join("")
    +'<div class="btn-row">'
    +(!checked?'<button type="button" class="btn primary" onclick="PhysLabs.tsCheck()">评估干扰项杀伤力</button>':'<button type="button" class="btn primary" onclick="PhysLabs.tsIdx('+(idx+1)+')">下一道反命题 ›</button>')
    +'<button type="button" class="btn ghost" onclick="PhysLabs.tsIdx('+idx+')">重置</button>'
    +'</div>'
    +(checked?'<div class="reveal-panel '+((hit===3&&bad===0)?"ok":"warn")+'" style="margin-top:8px"><b>命题命中率：'+hit+'/3 个致命陷阱</b>'+(bad?('（选了 '+bad+' 个低级无效破绽选项）'):'')+' — 看透出题人套路后做选择题再难掉坑！</div>':"")
    +'</div>';
  }
  return {render:render,setIdx:setIdx,toggle:toggle,check:check,ITEMS:ITEMS};
 })();

 /* ==================== AC2. 45分钟考场时间预算与科学跳题模拟器 (TriageArenaLab) ==================== */
 const TriageArenaLab=(function(){
  var DECK=[
   {id:"tr1",tag:"单选第1题·稳拿",pts:4,estMin:1.2,trap:false,title:"衰变方程守恒秒杀",stem:"²³⁸₉₂U 经一次 α 衰变后变为新核 X，X 的质量数与核电荷数为（速答）",opts:["234 与 90","234 与 94","238 与 90"],ans:0},
   {id:"tr2",tag:"单选第3题·稳拿",pts:4,estMin:1.5,trap:false,title:"理想变压器功率匹配",stem:"理想变压器匝数比 n₁:n₂ = 2:1，副线圈接 22 Ω 纯电阻输出 220 W，原线圈输入功率与电流约",opts:["220 W，0.5 A","440 W，1.0 A","220 W，2.0 A"],ans:0},
   {id:"tr3",tag:"多选第8题·高耗陷阱 ",pts:6,estMin:9.5,trap:true,title:"多过程三体嵌套多临界极值（硬骨头！）",stem:"倾斜双段不等宽导轨含电容充电与弹簧反复碰撞五阶段极值区间判定，至少需要推 6 行代数方程才敢确定 C/D 边界……",opts:["立刻死磕推演 (扣减 9.5 分钟预算!)"],ans:0},
   {id:"tr4",tag:"单选第5题·稳拿",pts:4,estMin:1.8,trap:false,title:"天体高轨低速长周期",stem:"同一中心天体两颗圆轨道卫星轨道半径 r_A > r_B，下列必定成立的是",opts:["A 周期更大、线速度更小","A 周期更小、角速度更大","A 加速度更大"],ans:0},
   {id:"tr5",tag:"多选第9题·中档拿下",pts:6,estMin:2.5,trap:false,title:"平行板电容器 Q 不变改间距",stem:"充电后断开电源，下板下移使间距 d 增大（其他不变），电容器电压与油滴运动状态",opts:["电压 U 增大，场强不变油滴仍静止","电压减小，场强减小油滴下落","电压不变"],ans:0},
   {id:"tr6",tag:"计算第15(3)问·超高耗陷阱 ",pts:5,estMin:11.0,trap:true,title:"压轴粒子三次跨磁边界轨迹放缩极限问",stem:"需要几何分类讨论 3 种打到右壁/上壁的不同圆心角边界，考场极易耗时超过 11 分钟！",opts:["硬着头皮手推 11 分钟"],ans:0},
   {id:"tr7",tag:"实验第一问·稳拿分",pts:6,estMin:2.0,trap:false,title:"电表内外接法与游标卡尺读数",stem:"待测小电阻 Rx ≈ 4 Ω（A 内阻 0.5 Ω，V 内阻 3 kΩ）与螺旋测微器基线 2.500 mm",opts:["电流表外接法 + 估读到 0.001 mm","电流表内接法 + 0.01 mm"],ans:0},
   {id:"tr8",tag:"计算第14(1)(2)问·稳拿基础分",pts:8,estMin:3.5,trap:false,title:"光滑曲面+平抛基础列式得分",stem:"滑块从高 h=1.8 m 曲面静止滑下平抛，只做前面稳拿的机械能守恒速率与平抛时间",opts:["v₀ = 6 m/s，规范列两式拿下 8 分"],ans:0}
  ];
  var cur=0, budget=25.0, gotPts=0, tackled=0, skippedTraps=0, hitTraps=0, done=false, log=[];
  function reset(){ cur=0; budget=25.0; gotPts=0; tackled=0; skippedTraps=0; hitTraps=0; done=false; log=[]; renderView("none",true); }
  function act(mode,optIdx){
   if(done) return;
   var q=DECK[cur];
   if(mode==="skip"){
    if(q.trap) skippedTraps++;
    budget=Math.max(0,budget-0.4);
    log.push({t:q.title,act:"战略先跳过 (-0.4m)",pts:0,good:q.trap});
   }else{
    budget=Math.max(0,budget-q.estMin);
    tackled++;
    if(q.trap){ hitTraps++; gotPts+=Math.round(q.pts*0.4); log.push({t:q.title,act:"陷入硬磕 (-"+q.estMin+"m)",pts:Math.round(q.pts*0.4),good:false}); }
    else if(optIdx===q.ans){ gotPts+=q.pts; log.push({t:q.title,act:"稳拿全分 (-"+q.estMin+"m)",pts:q.pts,good:true}); }
    else { log.push({t:q.title,act:"选错 (-"+q.estMin+"m)",pts:0,good:false}); }
   }
   cur++;
   if(cur>=DECK.length||budget<=0.3){ done=true; global.PhysStore.recordConcept("triage_arena",gotPts>=28); }
   renderView("none",true);
  }
  function render(){
   var maxPts=DECK.reduce(function(s,x){return s+x.pts;},0);
   if(done){
    // Compare user triage score vs brute-force (gets stuck on tr3=9.5m and tr6=11m -> runs out before tr7/tr8!)
    var brutePts=16;
    return '<div class="card">'
     +'<div class="card-title"><span>考场抉择复盘战绩</span><span class="tag ok">'+gotPts+' / '+maxPts+' 分</span></div>'
     +'<div class="tri-stat">'
     +'<div class="tri-box"><b>'+gotPts+'</b><span>科学跳题得分</span></div>'
     +'<div class="tri-box"><b style="color:var(--err)">'+brutePts+'</b><span>死磕到底约得分</span></div>'
     +'<div class="tri-box"><b style="color:var(--ok)">'+(skippedTraps)+'/2</b><span>成功避开耗时坑</span></div>'
     +'</div>'
     +'<div class="reveal-panel '+(gotPts>=26?"ok":"warn")+'">'
     +'<b>策略差异洞察：</b>'+(gotPts>=26?"你精准绕开了消耗 20 分钟的 2 道多过程硬骨头，稳稳吃下后面实验与基础计算高性价比大餐！":"前面在 9～11 分钟超难题消耗了太多预算，导致后面本来稳拿的 14 分大餐没时间动笔！")
     +'</div>'
     +'<div style="margin-top:8px">'+log.map(function(l){return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid var(--border)"><span>'+esc(l.t)+'</span><span style="font-weight:700;color:'+(l.good?"var(--ok)":"var(--warn)")+'">'+esc(l.act)+(l.pts?(' +'+l.pts):'')+'</span></div>';}).join("")+'</div>'
     +'<button type="button" class="btn primary" style="width:100%;margin-top:9px" onclick="PhysLabs.trReset()">再来一局考场预算训练</button>'
     +'</div>';
   }
   var q=DECK[cur];
   return '<div class="card">'
    +'<div class="card-title"><span>考场时间预算与跳题决策赛</span><span class="tag pri">'+(cur+1)+'/'+DECK.length+'</span></div>'
    +'<div class="mini-note">共 25 分钟压轴残局预算：遇到超过 8 分钟高耗硬骨头果断「先跳保大局」，把时间留给高性价比实验和计算第一问！</div>'
    +'<div class="tri-stat" style="margin-top:6px">'
    +'<div class="tri-box"><b style="color:'+(budget<6?"var(--err)":"var(--primary)")+'">'+budget.toFixed(1)+' m</b><span>剩余预算</span></div>'
    +'<div class="tri-box"><b style="color:var(--ok)">'+gotPts+' 分</b><span>当前实得</span></div>'
    +'<div class="tri-box"><b>'+skippedTraps+'</b><span>避坑跳题</span></div>'
    +'</div>'
    +'<div style="margin-bottom:5px"><span class="tag '+(q.trap?"warn":"ok")+'">'+esc(q.tag)+'</span> <span class="tag">分值 '+q.pts+' 分 · 预计耗时 '+q.estMin+' 分</span></div>'
    +'<div style="font-weight:800;font-size:13.5px;margin-bottom:4px">'+esc(q.title)+'</div>'
    +'<div style="font-size:12.5px;line-height:1.6;padding:8px;border-radius:9px;background:var(--card-alt);border:1px solid var(--border);margin-bottom:8px">'+esc(q.stem)+'</div>'
    +q.opts.map(function(o,oi){
     return '<button type="button" class="opt-btn" style="margin-bottom:6px" onclick="PhysLabs.trDo('+oi+')">强攻选中：'+esc(o)+'</button>';
    }).join("")
    +'<button type="button" class="btn ghost" style="width:100%" onclick="PhysLabs.trSkip()">太耗时先标记跳过（只花 0.4 分钟审题保大局）</button>'
    +'</div>';
  }
  return {render:render,reset:reset,act:act,DECK:DECK};
 })();

 /* ==================== AD2. 费米数量级与生活物理常识快估赛 (FermiLab) ==================== */
 const FermiLab=(function(){
  var PROBLEMS=[
   {id:"fm1",t:"我国「复兴号」高铁在 350 km/h 满负荷巡航时的牵引总功率约为",opts:["10² W (电风扇级)","10⁴ W (小轿车空调)","10⁷ W (约 10 MW 兆瓦级)","10¹⁰ W (三峡大坝)"],ans:2,why:"v ≈ 97 m/s，整列 8 节编组迎风+轨道阻约 10⁵ N，由 P = Fv ≈ 10⁵ × 10² = 10⁷ W（实际约 9.6 MW）！"},
   {id:"fm2",t:"成年人双脚立正静止站立在水平地面上时，对地面产生的压强约为",opts:["10² Pa","1.5×10⁴ Pa（约 0.15 个标准大气压）","10⁷ Pa","10⁹ Pa"],ans:1,why:"体重约 60 kg (mg≈600 N)，双脚触地面积约 400 cm² = 0.04 m²，故 p = 600 ÷ 0.04 = 1.5×10⁴ Pa！"},
   {id:"fm3",t:"一台额定功率 1.5 kW 的家用壁挂空调连续制冷运行 8 小时的耗电量约为",opts:["0.12 度","1.2 度","12 度（12 kW·h）","120 度"],ans:2,why:"1 度电 = 1 kW·h，故 W = P·t = 1.5 kW × 8 h = 12 kW·h = 12 度！"},
   {id:"fm4",t:"20000 mAh（额定电压 3.7 V）智能手机充电宝满电储存的电能数量级约为",opts:["2.7×10⁵ J（约 0.07 度电）","7.4×10² J","2.7×10⁸ J","3.7×10¹⁰ J"],ans:0,why:"Q = 20 A·h = 72000 C，W = UQ = 3.7 × 72000 ≈ 2.66×10⁵ J（难怪坐飞机上限卡在 100 W·h = 3.6×10⁵ J）！"},
   {id:"fm5",t:"绕近地轨道运行的空间站（如中国天和核心舱，距地面 400 km）绕地一周周期约为",opts:["9 分钟","92 分钟（约 1.5 小时）","24 小时","365 天"],ans:1,why:"近地第一宇宙速度 7.9 km/s，绕地球周长约 2π×6770 km ≈ 42500 km ⇒ T ≈ 5400 s ≈ 90 分钟！"},
   {id:"fm6",t:"原子直径数量级与原子核直径数量级相比，大约大几倍",opts:["10 倍","10⁵ 倍（10⁻¹⁰ m vs 10⁻¹⁵ m）","10² 倍","10¹² 倍"],ans:1,why:"原子直径 ≈ 10⁻¹⁰ m（1 Å），原子核 ≈ 10⁻¹⁵ m，卢瑟福 α 散射正是据此推算「原子内部极其空旷」差了十万倍！"},
   {id:"fm7",t:"我国普通家庭空调开启工作时，干路接入的电流大约处于哪个数量级",opts:["0.05 A","5–10 A","500 A","10⁴ A"],ans:1,why:"家电压 U = 220 V，功率 1.1–2.2 kW，由 I = P ÷ U 得电流约为 5–10 A！"},
   {id:"fm8",t:"一枚 5 号普通干电池的电动势，与高压线输电常用电压分别是",opts:["1.5 V 与 110 kV～500 kV","15 V 与 220 V","3.7 V 与 36 V","220 V 与 380 V"],ans:0,why:"常见电压锚点：干电池 1.5 V，铅蓄电池 2 V，手机锂电 3.7 V，安全电压 ≤36 V，家用 220 V，高压输电百千伏级别。"},
   {id:"fm9",t:"中学生以正常慢跑速度 3 m/s 跑上三楼（楼层净高共上升 6 m）期间克服重力做功与动能数量级比值",opts:["重力功 mgh 比动能 ½mv² 大约 10 倍以上（mgh ≈ 3600 J vs ½mv² ≈ 270 J）","两者完全同大小","动能比重力势能大 100 倍"],ans:0,why:"h=6 m 对应势能比速率 3 m/s (h等价≈v²÷2g=0.45 m) 大 13 倍！"},
   {id:"fm10",t:"一盏教室 40 W LED 日光灯正常发光时，每秒钟向四周释放的光子总数数量级约为",opts:["10⁸ 个","10¹⁵ 个","10²⁰ 个","10³⁰ 个"],ans:2,why:"可见光单个光子能量 E = hc÷λ ≈ 3.3×10⁻¹⁹ J，每秒总能量 40 J ⇒ N ≈ 40 ÷ (3.3×10⁻¹⁹) ≈ 10²⁰ 个！"},
   {id:"fm11",t:"太阳辐射到达地球大气上界的太阳常数（垂直面积功率密度）约 1.4 kW/m²，估算正午太阳光垂直照射 100 m² 屋顶一小时的总光能",opts:["5×10⁵ J","5×10⁸ J（500 MJ）","5×10¹³ J"],ans:1,why:"总功率 P = 1400 × 100 = 1.4×10⁵ W，一小时 3600 s ⇒ W = 1.4×10⁵ × 3600 ≈ 5.04×10⁸ J！"},
   {id:"fm12",t:"高二物理学生用手向上丢一只乒乓球，离手能跳到头顶上 1 m 高，则离手时初速度大小约为",opts:["0.45 m/s","4.5 m/s","45 m/s"],ans:1,why:"v = √(2gh) = √(2×10×1) ≈ 4.47 m/s ≈ 4.5 m/s！"}
  ];
  var idx=0, pick=null, rightCnt=0, totCnt=0;
  function setIdx(i){ idx=((i%PROBLEMS.length)+PROBLEMS.length)%PROBLEMS.length; pick=null; renderView("none",true); }
  function choose(oi){
   if(pick!==null) return;
   pick=oi; totCnt++;
   var ok=(oi===PROBLEMS[idx].ans);
   if(ok) rightCnt++;
   global.PhysStore.recordConcept(PROBLEMS[idx].id, ok);
   renderView("none",true);
  }
  function render(){
   var p=PROBLEMS[idx];
   return '<div class="card">'
    +'<div class="card-title"><span>费米数量级与物理常识快估赛</span><span class="tag pri">'+(idx+1)+'/'+PROBLEMS.length+' · 对 '+rightCnt+'/'+totCnt+'</span></div>'
    +'<div class="fermi-anchors">'
    +'<span class="fermi-anc">g≈10 m/s²</span><span class="fermi-anc">R地≈6400 km</span><span class="fermi-anc">p₀≈10⁵ Pa</span><span class="fermi-anc">e≈1.6×10⁻¹⁹ C</span><span class="fermi-anc">hν_可见≈3×10⁻¹⁹ J</span>'
    +'</div>'
    +'<div class="mini-note">利用上述 5 大基石常数做量级估算，告别生活题“多一个零少一个零”低级丢分：</div>'
    +'<div style="font-size:13.5px;font-weight:750;line-height:1.6;margin:8px 0">'+rmt(p.t)+'</div>'
    +p.opts.map(function(o,oi){
     var cls="opt-btn";
     if(pick!==null){ if(oi===p.ans) cls+=" ok"; else if(oi===pick) cls+=" err"; }
     return '<button type="button" class="'+cls+'" style="margin-bottom:6px" onclick="PhysLabs.fmPick('+oi+')"><span>'+rmt(o)+'</span></button>';
    }).join("")
    +(pick!==null?('<div class="reveal-panel '+(pick===p.ans?"ok":"err")+'" style="margin-top:6px">'
     +'<div style="font-weight:800;margin-bottom:4px">'+(pick===p.ans?"数量级拿捏准确！":"数量级差了一档")+'</div>'
     +'<div class="mini-note" style="color:var(--fg)"><b>量级拆解：</b>'+rmt(p.why)+'</div>'
     +'<button type="button" class="btn sm primary" style="margin-top:6px" onclick="PhysLabs.fmIdx('+(idx+1)+')">下一题快估 ›</button></div>'):"")
    +'</div>';
  }
  return {render:render,setIdx:setIdx,choose:choose,PROBLEMS:PROBLEMS};
 })();
 const PhysLabs={
  sensorExp:SensorLab.setExp, sensorParam:SensorLab.setParam, sensorToggleReal:SensorLab.toggleReal,
  sensorSim:SensorLab.startSim, sensorSave:SensorLab.saveReport, sensorStop:SensorLab.stopAll,
  fbdScene:FbdLab.setScene, fbdForce:FbdLab.setForce, fbdDir:FbdLab.setQuickDir, fbdClear:FbdLab.clearArrows, fbdGrade:FbdLab.grade, fbdSelectByQid:FbdLab.selectByQid,
  expSim:ExpSimLab.setSim, expSw:ExpSimLab.toggleSw, expRegen:ExpSimLab.regen, expCheckTape:ExpSimLab.checkTape, expCheckSlope:ExpSimLab.checkSlope,
  meterKind:MeterLab.setKind, meterNext:MeterLab.next, meterCheck:MeterLab.check,
  flawPick:FlawLab.toggleStep, flawSubmit:FlawLab.submit, flawNext:FlawLab.nextOffline, flawGenAi:FlawLab.genAiFlaw,
  cirScene:CircuitLab.setScene, cirTap:CircuitLab.tapTerm, cirUndo:CircuitLab.undoWire, cirClear:CircuitLab.clearWires, cirWiper:CircuitLab.setWiper, cirPreset:CircuitLab.loadPreset, cirGrade:CircuitLab.grade, cirSolve:CircuitLab.solve,
  bfMode:BFieldLab.setMode, bfParam:BFieldLab.setParam, bfDir:BFieldLab.toggleDir, bfCalcStrip:BFieldLab.calcStrip, bfCalcCircle:BFieldLab.calcCircle,
  methTab:MethodLab.setTab, methPick:MethodLab.pickLimit, methNext:MethodLab.nextLimit, methTl:MethodLab.setTl, methStagePick:MethodLab.pickStage, methStageSubmit:MethodLab.submitTl,
  renderSensor:SensorLab.render, renderFbd:FbdLab.render, renderExpSim:ExpSimLab.render, renderMeter:MeterLab.render, renderFlaw:FlawLab.render,
  renderCircuit:CircuitLab.render, renderBField:BFieldLab.render, renderMethod:MethodLab.render,
  graphMode:GraphMotionLab.setMode, graphScrub:GraphMotionLab.setScrub, graphSet:GraphMotionLab.setRod, graphSeg:GraphMotionLab.cycleSeg, graphCalc:GraphMotionLab.calc, renderGraph:GraphMotionLab.render,
  eqScene:EqCircuitLab.setScene, eqStep:EqCircuitLab.setStep, eqPick:EqCircuitLab.pickAns, renderEqCir:EqCircuitLab.render,
  bdScene:BoundaryLab.setScene, bdPhrase:BoundaryLab.togglePhrase, bdParam:BoundaryLab.setParam, renderBoundary:BoundaryLab.render,
  fsScene:FormulaSandboxLab.setScene, fsParam:FormulaSandboxLab.setParam, renderSandbox:FormulaSandboxLab.render,
  mountDiagramPad:DiagramPad.mount, dpTool:DiagramPad.setTool, dpClr:DiagramPad.setColor, dpUndo:DiagramPad.undo, dpClear:DiagramPad.clear, dpBar:DiagramPad.renderBar,
  mfPick:ModelFlashLab.pick, mfNext:ModelFlashLab.next, mfToggleTimed:ModelFlashLab.toggleTimed, renderModelFlash:ModelFlashLab.render,
  extCase:InfoExtractLab.setCase, extBrush:InfoExtractLab.setBrush, extTok:InfoExtractLab.toggleTok, extSubmit:InfoExtractLab.submit, renderInfoExtract:InfoExtractLab.render,
  appScene:ApparatusLab.setScene, appPick:ApparatusLab.pickOpt, appCheck:ApparatusLab.checkNow, renderApparatus:ApparatusLab.render,
  tlChain:TimelineLab.setChain, renderTimeline:TimelineLab.render,
  ebScene:EqBuilderLab.setScene, ebPick:EqBuilderLab.toggleChip, ebCheck:EqBuilderLab.submit, renderEqBuild:EqBuilderLab.render,
  mdPick:MicroDrillLab.select, mdStart:MicroDrillLab.startDrill, renderMicroDrill:MicroDrillLab.render,
  fltScene:FaultLab.setScene, fltPick:FaultLab.choose, renderFault:FaultLab.render,
  dmChain:CausalDominoLab.setChain, dmMode:CausalDominoLab.setMode, dmStep:CausalDominoLab.stepNext, dmAll:CausalDominoLab.showAll, renderDomino:CausalDominoLab.render,
  vdRoot:VariantDialLab.setRoot, vdBranch:VariantDialLab.setBranch, renderVarDial:VariantDialLab.render,
  rfScene:RefFrameLab.setScene, rfPhase:RefFrameLab.setPhase, rfPlay:RefFrameLab.togglePlay, renderRefFrame:RefFrameLab.render,
  woTab:WaveOpticsLab.setTab, woDir:WaveOpticsLab.setDir, woN:WaveOpticsLab.setN, woInc:WaveOpticsLab.setInc, renderWaveOpt:WaveOpticsLab.render,
  mbIdx:MathBridgeLab.setIdx, mbPick:MathBridgeLab.choose, renderMathBridge:MathBridgeLab.render,
  tsIdx:TrapSetterLab.setIdx, tsPick:TrapSetterLab.toggle, tsCheck:TrapSetterLab.check, renderTrapSetter:TrapSetterLab.render,
  trDo:function(i){ TriageArenaLab.act("do",i); }, trSkip:function(){ TriageArenaLab.act("skip"); }, trReset:TriageArenaLab.reset, renderTriage:TriageArenaLab.render,
  fmIdx:FermiLab.setIdx, fmPick:FermiLab.choose, renderFermi:FermiLab.render,
  _models:{ModelFlashLab:ModelFlashLab,InfoExtractLab:InfoExtractLab,ApparatusLab:ApparatusLab,TimelineLab:TimelineLab,
   EqBuilderLab:EqBuilderLab,MicroDrillLab:MicroDrillLab,FaultLab:FaultLab,CausalDominoLab:CausalDominoLab,
   VariantDialLab:VariantDialLab,RefFrameLab:RefFrameLab,WaveOpticsLab:WaveOpticsLab,MathBridgeLab:MathBridgeLab,
   TrapSetterLab:TrapSetterLab,TriageArenaLab:TriageArenaLab,FermiLab:FermiLab}
 };
 global.PhysLabs=PhysLabs;
  return {
   PhysLabs: PhysLabs,
   SensorLab: SensorLab,
   FbdLab: FbdLab,
   ExpSimLab: ExpSimLab,
   MeterLab: MeterLab,
   FlawLab: FlawLab,
   CircuitLab: CircuitLab,
   BFieldLab: BFieldLab,
   MethodLab: MethodLab,
   GraphMotionLab: GraphMotionLab,
   EqCircuitLab: EqCircuitLab,
   BoundaryLab: BoundaryLab,
   FormulaSandboxLab: FormulaSandboxLab,
   DiagramPad: DiagramPad,
   NumericGrader: NumericGrader,
   ModelFlashLab: ModelFlashLab,
   InfoExtractLab: InfoExtractLab,
   ApparatusLab: ApparatusLab,
   TimelineLab: TimelineLab,
   EqBuilderLab: EqBuilderLab,
   MicroDrillLab: MicroDrillLab,
   FaultLab: FaultLab,
   CausalDominoLab: CausalDominoLab,
   VariantDialLab: VariantDialLab,
   RefFrameLab: RefFrameLab,
   WaveOpticsLab: WaveOpticsLab,
   MathBridgeLab: MathBridgeLab,
   TrapSetterLab: TrapSetterLab,
   TriageArenaLab: TriageArenaLab,
   FermiLab: FermiLab
  };
 };
})(typeof globalThis !== "undefined" ? globalThis : window);
