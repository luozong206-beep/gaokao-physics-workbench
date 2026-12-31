(function(global){
 "use strict";
 const esc = (global.PhysRender && global.PhysRender.esc) || function(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); };
 const PhysDiag=(function(){
  function grab(s,re){ var m=re.exec(s); return m?m[1]:""; }
  function cleanTex(s){ return String(s||"").replace(/\\\(|\\\)/g,"").replace(/\\theta/g,"θ").replace(/\\mu/g,"μ").replace(/\\lambda/g,"λ").replace(/\\mathrm\{([^}]*)\}/g,"$1"); }
  function detectModel(q){
   var s=String(q.stem||""), k=(q.k||[]).join(" ");
   if(/传送带/.test(s)) return "belt";
   if(/木板|长木板|滑块.*板/.test(s)) return "plank";
   if(/斜面|倾角|\\theta/.test(s)) return "incline";
   if(/双星|行星|卫星|轨道|宇宙速度|天和|火星|引力/.test(s)||/B2U3/.test(k)) return "astro";
   if(/平抛|斜抛|竖直圆周|最高点|离心|圆锥摆|B2U2/.test(s+" "+k)) return "proj_circ";
   if(/导轨|金属棒|导体棒|切割磁感线|电磁感应|线框/.test(s)||/X2U1/.test(k)) return "induct";
   if(/匀强磁场|洛伦兹力|磁感应强度|圆心角|有界磁场|回旋/.test(s)||/B3U3/.test(k)) return "bfield";
   if(/变压器|交变电流|正弦式|远距离输电/.test(s)||/X2U3/.test(k)) return "ac_trans";
   if(/电容器|平行板|匀强电场|电势差|点电荷|等势面/.test(s)||/B3U1/.test(k)) return "efield_cap";
   if(/闭合电路|电动势|内阻|滑动变阻器|伏安特性|电表|电阻率|欧姆表/.test(s)||/B3U2/.test(k)) return "circuit";
   if(/气缸|活塞|水银柱|等温|等容|等压|理想气体|热力学/.test(s)||/X3U1|X3U2/.test(k)) return "gas";
   if(/弹簧|碰撞|动量|反弹|爆炸|滑杆/.test(s)||/X1U1|B2U4/.test(k)) return "spring_mom";
   if(/简谐|单摆|波长|折射|全反射|棱镜|干涉|衍射|横波/.test(s)||/X1U2|X1U3|X1U4/.test(k)) return "wave_opt";
   if(/能级|光电效应|遏止电压|氢原子|半衰期|核反应|波尔/.test(s)||/X3U3|X3U4|X3U5/.test(k)) return "atom";
   return "motion";
  }
  function wrapSvg(body,lbl){
   return '<svg viewBox="0 0 300 165" style="width:100%;max-width:320px;height:auto;display:block;margin:0 auto" xmlns="http://www.w3.org/2000/svg">'
    +'<rect x="2" y="2" width="296" height="161" rx="9" fill="none" stroke="rgba(100,116,139,.2)"/>'
    +body
    +'<text x="10" y="154" font-size="10" font-weight="700" fill="#64748b">'+esc(lbl)+'</text></svg>';
  }
  function arrow(x1,y1,x2,y2,c,t,tx,ty){
   var dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy)||1, ux=dx/len, uy=dy/len;
   var ax=x2-7*ux+3.5*uy, ay=y2-7*uy-3.5*ux, bx=x2-7*ux-3.5*uy, by=y2-7*uy+3.5*ux;
   return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+'" stroke-width="2.1"/>'
    +'<polygon points="'+x2+','+y2+' '+ax.toFixed(1)+','+ay.toFixed(1)+' '+bx.toFixed(1)+','+by.toFixed(1)+'" fill="'+c+'"/>'
    +(t?'<text x="'+(tx!==undefined?tx:(x2+4))+'" y="'+(ty!==undefined?ty:(y2+3))+'" font-size="11" font-weight="700" fill="'+c+'">'+esc(t)+'</text>':"");
  }
  function forQuestion(q){
   if(!q||q.fig||q.figSvg) return null;
   var s=cleanTex(q.stem||"");
   var mdl=detectModel(q);
   if(mdl==="motion" && !/v_?0?\s*=|a\s*=|匀加速|匀减速|刹车|v–t|x–t|位移/.test(s)) return null;
   var ang=Number(grab(s,/(\d+(?:\.\d+)?)\s*[\^°]/)||37); if(ang<15||ang>60) ang=37;
   var rad=ang*Math.PI/180;
   var vStr=grab(s,/v_?0?\s*=\s*(\d+(?:\.\d+)?)/)||"v₀";
   var mStr=grab(s,/m_?1?\s*=\s*(\d+(?:\.\d+)?)/)||"m";
   var bStr=grab(s,/B\s*=\s*(\d+(?:\.\d+)?)/)||"B";
   var rStr=grab(s,/R\s*=\s*(\d+(?:\.\d+)?)/)||"R";
   var eStr=grab(s,/E\s*=\s*(\d+(?:\.\d+)?)/)||"E";
   var body="", label="示意图";

   if(mdl==="incline"){
    var xB=245, yB=134, base=165, h=Math.min(92,Math.round(base*Math.tan(rad)));
    var xT=xB-base, yT=yB-h;
    var mx=(xT+xB)/2, my=(yT+yB)/2, deg=ang;
    var cx=mx+12*Math.sin(rad), cy=my-12*Math.cos(rad);
    label="斜面力学 · θ="+ang+"° · m="+mStr;
    body='<polygon points="'+xT+','+yB+' '+xB+','+yB+' '+xT+','+yT+'" fill="rgba(59,130,246,.12)" stroke="#3b82f6" stroke-width="2"/>'
     +'<path d="M '+(xB-38)+' '+yB+' A 38 38 0 0 1 '+(xB-38*Math.cos(rad)).toFixed(1)+' '+(yB-38*Math.sin(rad)).toFixed(1)+'" fill="none" stroke="#64748b" stroke-width="1.4"/>'
     +'<text x="'+(xB-62)+'" y="'+(yB-7)+'" font-size="11" fill="#475569" font-weight="700">'+ang+'°</text>'
     +'<g transform="translate('+mx.toFixed(1)+','+my.toFixed(1)+') rotate('+deg+')">'
     +'<rect x="-18" y="-24" width="36" height="24" rx="3" fill="#f97316" fill-opacity=".85" stroke="#c2410c" stroke-width="1.6"/>'
     +'<text x="0" y="-8" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">'+esc(mStr)+'</text>'
     +'</g>'
     +arrow(cx,cy,cx,cy+38,"#ef4444","mg",cx+5,cy+34)
     +arrow(cx,cy,cx+34*Math.sin(rad),cy-34*Math.cos(rad),"#10b981","N");
   }else if(mdl==="belt"){
    label="传送带动力学 · v="+vStr;
    body='<rect x="48" y="88" width="204" height="26" rx="13" fill="rgba(100,116,139,.15)" stroke="#64748b" stroke-width="2"/>'
     +'<circle cx="61" cy="101" r="11" fill="none" stroke="#475569" stroke-width="2"/><circle cx="239" cy="101" r="11" fill="none" stroke="#475569" stroke-width="2"/>'
     +'<rect x="78" y="64" width="34" height="24" rx="3" fill="#3b82f6"/><text x="95" y="80" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">'+esc(mStr)+'</text>'
     +arrow(125,74,175,74,"#10b981","v₀="+vStr,178,78)
     +arrow(130,130,192,130,"#f97316","传送方向",196,134);
   }else if(mdl==="plank"){
    label="木板-滑块多体相对运动";
    body='<line x1="25" y1="126" x2="275" y2="126" stroke="#64748b" stroke-width="2"/>'
     +'<rect x="65" y="102" width="160" height="24" rx="3" fill="rgba(59,130,246,.22)" stroke="#2563eb" stroke-width="2"/>'
     +'<text x="165" y="118" font-size="11" font-weight="700" fill="#1d4ed8">木板 M</text>'
     +'<rect x="74" y="78" width="36" height="24" rx="3" fill="#ef4444"/><text x="92" y="94" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">m</text>'
     +arrow(114,88,162,88,"#ef4444","v₀",166,92);
   }else if(mdl==="proj_circ"){
    label="平抛 / 竖直圆周临界模型";
    body='<circle cx="105" cy="84" r="50" fill="none" stroke="#64748b" stroke-dasharray="5 4" stroke-width="1.8"/>'
     +'<circle cx="105" cy="84" r="3" fill="#3b82f6"/><line x1="105" y1="84" x2="105" y2="34" stroke="#3b82f6" stroke-width="1.6"/>'
     +'<circle cx="105" cy="34" r="7" fill="#ef4444"/><text x="114" y="30" font-size="11" font-weight="700" fill="#ef4444">最高点</text>'
     +arrow(105,34,152,34,"#10b981","v",156,37)
     +'<path d="M 105 34 Q 185 36 248 128" fill="none" stroke="#f97316" stroke-dasharray="4 3" stroke-width="2"/>'
     +'<line x1="25" y1="134" x2="275" y2="134" stroke="#64748b" stroke-width="1.6"/>';
   }else if(mdl==="astro"){
    label="万有引力 · 开普勒焦点与变轨";
    body='<ellipse cx="156" cy="84" rx="94" ry="54" fill="none" stroke="#3b82f6" stroke-dasharray="5 3" stroke-width="1.6"/>'
     +'<circle cx="79" cy="84" r="17" fill="none" stroke="#10b981" stroke-width="1.5"/>'
     +'<circle cx="79" cy="84" r="10" fill="#f59e0b"/><text x="79" y="88" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">M</text>'
     +'<circle cx="250" cy="84" r="6" fill="#3b82f6"/><text x="259" y="82" font-size="10" font-weight="700" fill="#3b82f6">m</text>'
     +arrow(250,84,250,48,"#ef4444","v",256,52);
   }else if(mdl==="bfield"){
    label="有界磁场偏转 · B="+bStr;
    body='<rect x="92" y="24" width="128" height="114" fill="rgba(59,130,246,.08)" stroke="#3b82f6" stroke-dasharray="4 3" stroke-width="1.6"/>'
     +'<text x="112" y="48" font-size="13" fill="#3b82f6" font-weight="800">×</text><text x="152" y="48" font-size="13" fill="#3b82f6" font-weight="800">×</text><text x="192" y="48" font-size="13" fill="#3b82f6" font-weight="800">×</text>'
     +'<text x="112" y="88" font-size="13" fill="#3b82f6" font-weight="800">×</text><text x="152" y="88" font-size="13" fill="#3b82f6" font-weight="800">×</text><text x="192" y="88" font-size="13" fill="#3b82f6" font-weight="800">×</text>'
     +'<path d="M 92 104 A 62 62 0 0 1 154 42" fill="none" stroke="#ef4444" stroke-width="2.4"/>'
     +arrow(46,104,92,104,"#10b981","q,v₀",42,96)
     +'<line x1="154" y1="104" x2="154" y2="42" stroke="#64748b" stroke-dasharray="3 3" stroke-width="1.2"/><text x="159" y="75" font-size="10.5" fill="#64748b" font-weight="700">R='+esc(rStr)+'</text>';
   }else if(mdl==="induct"){
    label="导轨切割电磁感应 · B="+bStr;
    body='<line x1="56" y1="42" x2="255" y2="42" stroke="#475569" stroke-width="2.4"/><line x1="56" y1="118" x2="255" y2="118" stroke="#475569" stroke-width="2.4"/>'
     +'<line x1="56" y1="42" x2="56" y2="62" stroke="#475569" stroke-width="2"/><line x1="56" y1="98" x2="56" y2="118" stroke="#475569" stroke-width="2"/>'
     +'<rect x="46" y="62" width="20" height="36" fill="none" stroke="#3b82f6" stroke-width="2"/><text x="56" y="84" text-anchor="middle" font-size="11" font-weight="700" fill="#3b82f6">R</text>'
     +'<line x1="168" y1="36" x2="168" y2="124" stroke="#ef4444" stroke-width="4"/>'
     +arrow(168,80,222,80,"#10b981","v,F",226,84)
     +'<text x="108" y="84" font-size="13" fill="#3b82f6" font-weight="800">× ×</text>';
   }else if(mdl==="ac_trans"){
    label="理想变压器 · n₁:n₂";
    body='<rect x="118" y="34" width="64" height="92" fill="none" stroke="#64748b" stroke-width="5"/><rect x="130" y="46" width="40" height="68" fill="none" stroke="#64748b" stroke-width="2"/>'
     +'<path d="M 85 52 Q 112 52 112 60 Q 112 68 85 68 Q 112 68 112 76 Q 112 84 85 84 Q 112 84 112 92 Q 112 100 85 100" fill="none" stroke="#ef4444" stroke-width="2"/>'
     +'<path d="M 215 56 Q 188 56 188 64 Q 188 72 215 72 Q 188 72 188 80 Q 188 88 215 88" fill="none" stroke="#3b82f6" stroke-width="2"/>'
     +'<text x="50" y="80" font-size="11" font-weight="700" fill="#ef4444">U₁, n₁</text><text x="224" y="80" font-size="11" font-weight="700" fill="#3b82f6">n₂, R</text>';
   }else if(mdl==="efield_cap"){
    label="平行板电容器 / 电场分析";
    body='<line x1="65" y1="42" x2="235" y2="42" stroke="#ef4444" stroke-width="4"/><line x1="65" y1="114" x2="235" y2="114" stroke="#3b82f6" stroke-width="4"/>'
     +'<text x="244" y="46" font-size="11" font-weight="700" fill="#ef4444">+Q</text><text x="244" y="118" font-size="11" font-weight="700" fill="#3b82f6">-Q</text>'
     +arrow(110,48,110,106,"#f97316","E",115,82)
     +'<circle cx="176" cy="78" r="6" fill="#10b981"/><text x="186" y="82" font-size="11" font-weight="700" fill="#10b981">q,m</text>';
   }else if(mdl==="circuit"){
    label="闭合电路拓扑 · E="+eStr;
    body='<rect x="64" y="34" width="172" height="92" fill="none" stroke="#475569" stroke-width="2"/>'
     +'<rect x="115" y="25" width="70" height="18" fill="var(--card)" stroke="#3b82f6" stroke-width="2"/><text x="150" y="38" text-anchor="middle" font-size="10.5" font-weight="700" fill="#3b82f6">R / Rₓ</text>'
     +'<rect x="128" y="114" width="44" height="22" fill="var(--card)" stroke="none"/>'
     +'<line x1="142" y1="112" x2="142" y2="140" stroke="#ef4444" stroke-width="2.5"/><line x1="156" y1="118" x2="156" y2="134" stroke="#ef4444" stroke-width="3.5"/>'
     +'<text x="150" y="106" text-anchor="middle" font-size="11" font-weight="700" fill="#ef4444">E, r</text>'
     +'<circle cx="236" cy="80" r="13" fill="var(--card)" stroke="#10b981" stroke-width="2"/><text x="236" y="84" text-anchor="middle" font-size="11" font-weight="800" fill="#10b981">A</text>';
   }else if(mdl==="gas"){
    label="气缸活塞 / 气体状态方程 pV/T=C";
    body='<path d="M 80 38 L 80 124 L 220 124 L 220 38" fill="none" stroke="#475569" stroke-width="3"/>'
     +'<rect x="82" y="64" width="136" height="12" fill="#94a3b8" stroke="#475569" stroke-width="1.5"/>'
     +'<rect x="82" y="76" width="136" height="46" fill="rgba(59,130,246,.12)"/>'
     +'<text x="150" y="104" text-anchor="middle" font-size="11.5" font-weight="700" fill="#2563eb">理想气体 p, V, T</text>'
     +arrow(150,36,150,62,"#ef4444","p₀S, mg",158,50);
   }else if(mdl==="spring_mom"){
    label="碰撞守恒与弹簧储能模型";
    body='<line x1="30" y1="118" x2="270" y2="118" stroke="#64748b" stroke-width="2"/>'
     +'<rect x="52" y="88" width="34" height="30" rx="3" fill="#ef4444"/><text x="69" y="107" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">m₁</text>'
     +arrow(88,102,126,102,"#ef4444","v₀",102,95)
     +'<path d="M 136 103 L 142 103 L 147 93 L 154 113 L 161 93 L 168 113 L 174 93 L 180 103" fill="none" stroke="#3b82f6" stroke-width="2"/>'
     +'<rect x="180" y="88" width="38" height="30" rx="3" fill="#3b82f6"/><text x="199" y="107" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">m₂</text>';
   }else if(mdl==="wave_opt"){
    label="波动传播 / 光学折射模型";
    body='<line x1="25" y1="84" x2="275" y2="84" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1.2"/>'
     +'<path d="M 35 84 Q 65 34 95 84 T 155 84 T 215 84 T 275 84" fill="none" stroke="#3b82f6" stroke-width="2.4"/>'
     +'<line x1="95" y1="50" x2="215" y2="50" stroke="#ef4444" stroke-width="1.6"/>'
     +'<line x1="95" y1="45" x2="95" y2="84" stroke="#94a3b8" stroke-dasharray="3 2" stroke-width="1.1"/>'
     +'<line x1="215" y1="45" x2="215" y2="84" stroke="#94a3b8" stroke-dasharray="3 2" stroke-width="1.1"/>'
     +'<text x="155" y="43" text-anchor="middle" font-size="11" font-weight="700" fill="#ef4444">λ (完整波长) · v=λ/T</text>';
   }else if(mdl==="atom"){
    label="玻尔能级跃迁与光电效应 hν";
    body='<line x1="55" y1="128" x2="215" y2="128" stroke="#475569" stroke-width="2"/><text x="225" y="132" font-size="10.5" fill="#475569">n=1</text>'
     +'<line x1="55" y1="68" x2="215" y2="68" stroke="#475569" stroke-width="1.6"/><text x="225" y="72" font-size="10.5" fill="#475569">n=2</text>'
     +'<line x1="55" y1="46" x2="215" y2="46" stroke="#475569" stroke-width="1.6"/><text x="225" y="50" font-size="10.5" fill="#475569">n=3</text>'
     +'<line x1="55" y1="30" x2="215" y2="30" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1.4"/><text x="225" y="34" font-size="10.5" fill="#94a3b8">E=0</text>'
     +arrow(135,46,135,126,"#f97316","hν = Eₘ−Eₙ",142,96);
   }else{
    label="运动学矢量过程示意图";
    body='<line x1="40" y1="118" x2="255" y2="118" stroke="#64748b" stroke-width="2"/><line x1="40" y1="118" x2="40" y2="32" stroke="#64748b" stroke-width="2"/>'
     +'<path d="M 40 118 L 135 52 L 220 52" fill="none" stroke="#3b82f6" stroke-width="2.5"/>'
     +'<text x="44" y="34" font-size="11" font-weight="700" fill="#475569">v</text><text x="256" y="122" font-size="11" font-weight="700" fill="#475569">t</text>'
     +arrow(110,94,160,94,"#10b981","x=面积",164,98);
   }
   return {model:mdl, label:label, svg:wrapSvg(body, label)};
  }
  return {forQuestion:forQuestion, detectModel:detectModel};
 })();
 global.PhysDiag=PhysDiag;
 if (typeof module !== "undefined" && module.exports) module.exports = PhysDiag;
})(typeof globalThis !== "undefined" ? globalThis : window);
