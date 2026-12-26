(function(global){
 "use strict";
 const PhysGen = (function(){
  function rng(seed){
   let s = (Number(seed)||Date.now()) >>> 0;
   if(!s) s = 1234567;
   return function(){
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17; s >>>= 0;
    s ^= s << 5; s >>>= 0;
    return (s >>> 0) / 4294967296;
   };
  }
  function pick(r, arr){ return arr[Math.floor(r() * arr.length) % arr.length]; }
  function packOpts(r, correctStr, distractors, qMeta){
   const raw = [{text:correctStr, ok:true, m:"", c:""}];
   const seen = {}; seen[correctStr] = 1;
   for(let i=0;i<distractors.length;i++){
    const d = distractors[i];
    if(!d || !d.text || seen[d.text]) continue;
    seen[d.text] = 1;
    raw.push({text:d.text, ok:false, m:d.m||"思路或公式应用有误", c:d.c||"概念不清"});
    if(raw.length >= 4) break;
   }
   let bump = 1;
   while(raw.length < 4){
    const alt = correctStr + "（误区变体" + (bump++) + "）";
    if(!seen[alt]){ seen[alt]=1; raw.push({text:alt, ok:false, m:"数值计算或单位核对失误", c:"计算错误"}); }
   }
   for(let i=raw.length-1;i>0;i--){
    const j = Math.floor(r()*(i+1));
    const tmp = raw[i]; raw[i] = raw[j]; raw[j] = tmp;
   }
   const LET = "ABCD", opts = [], misc = {};
   let ans = "A";
   raw.forEach((it, idx)=>{
    opts.push(it.text);
    if(it.ok) ans = LET[idx];
    else misc[LET[idx]] = {m:it.m, c:it.c};
   });
   return Object.assign({type:"single", d:2, real:false, opts:opts, ans:ans, misconceptions:misc}, qMeta);
  }

  const TEMPLATES = [
   { id:"proj_flat", cat:"抛体圆周", name:"平抛落地时间与水平射程", kp:["B2U1S1K2"],
    make(r, id){
     const h = pick(r,[0.8, 1.25, 1.8, 2.45, 3.2, 5.0]);
     const v0 = pick(r,[3, 4, 5, 6, 8, 10]);
     const t = Math.sqrt(2*h/10), x = v0*t;
     const ts = t.toFixed(1).replace(/\.0$/,""), xs = x.toFixed(1).replace(/\.0$/,"");
     const figSvg = '<svg class="q-fig-svg" viewBox="0 0 320 155" xmlns="http://www.w3.org/2000/svg"><line x1="20" y1="135" x2="300" y2="135" stroke="var(--muted)" stroke-width="1.5"/><rect x="18" y="45" width="38" height="90" fill="var(--card-alt)" stroke="var(--muted)"/><circle cx="56" cy="45" r="5" fill="var(--primary)"/><path d="M56 45 Q150 45 235 135" fill="none" stroke="var(--primary)" stroke-dasharray="4 3" stroke-width="1.6"/><text x="68" y="38" font-size="11" fill="var(--primary)">v₀='+v0+' m/s</text><text x="20" y="96" font-size="11" fill="var(--muted)">h='+h+' m</text></svg>';
     return packOpts(r, "t="+ts+" s，x="+xs+" m", [
      {text:"t="+ts+" s，x="+(v0*h).toFixed(1).replace(/\.0$/,"")+" m", m:"把高度 h 直接当成落地时间代入 x=v₀t", c:"公式记错"},
      {text:"t="+(2*t).toFixed(1).replace(/\.0$/,"")+" s，x="+(2*x).toFixed(1).replace(/\.0$/,"")+" m", m:"误把平抛时间公式算成 t=2√(2h÷g)", c:"公式记错"},
      {text:"t="+(h/10).toFixed(2)+" s，x="+(v0*h/10).toFixed(2)+" m", m:"把自由落体位移公式 h=½gt² 误当成匀速直线运动", c:"概念不清"}
     ], { id, src:"参数化题 · 平抛运动", k:["B2U1S1K2"], figSvg, animCfg:{type:"projectile",v0:v0,h:h},
      stem:"如图所示，小球以水平初速度 v₀="+v0+" m/s 从高 h="+h+" m 的水平台面边缘水平抛出，g 取 10 m/s²，不计空气阻力。小球在空中运动的时间 t 与水平射程 x 分别为",
      exp:"竖直方向做自由落体运动：由 h=½gt² 得 t=√(2h÷g)=√(2×"+h+"÷10)="+ts+" s；水平方向做匀速直线运动：x=v₀t="+v0+"×"+ts+"="+xs+" m。",
      hints:["水平分运动与竖直分运动相互独立且等时。","竖直方向 h=½gt² 求出落地时间 t，再代入水平方向 x=v₀t。","落地时间只由高度 h 决定，与初速度 v₀ 无关。"]
     });
    }
   },
   { id:"proj_slope", cat:"抛体圆周", name:"斜面平抛飞行时间", kp:["B2U1S1K2"],
    make(r, id){
     const ang = pick(r,[37, 45, 53]);
     const tanA = ang===37?0.75:(ang===45?1:4/3);
     const v0 = pick(r,[4, 5, 6, 8, 10]);
     const t = (2*v0*tanA)/10;
     const ts = Number(t.toFixed(2))+" s";
     const tanTx = ang===37?"¾":(ang===45?"1":"4÷3");
     return packOpts(r, ts, [
      {text:Number((t/2).toFixed(2))+" s", m:"忘记竖直位移 y=½gt² 中的 ½，直接用 gt=v₀tanθ", c:"公式记错"},
      {text:Number((ang===45?(t*1.5):(2*v0/(10*tanA))).toFixed(2))+" s", m:ang===45?"公式系数代错（应为 t=2v₀tanθ÷g）":"把 tanθ = y÷x 上下颠倒写成 x÷y", c:"审题失误"},
      {text:Number((v0/10).toFixed(2))+" s", m:"把斜面上平抛当成速度方向沿斜面求解（应是位移方向沿斜面）", c:"概念不清"},
      {text:Number((t*2).toFixed(2))+" s", m:"分子系数 2 多乘了一次", c:"计算错误"}
     ], { id, src:"参数化题 · 斜面平抛", k:["B2U1S1K2"], animCfg:{type:"projectile",v0:v0,h:1.6},
      stem:"小球从倾角为 "+ang+"° 的足够长斜面顶端以水平速度 v₀="+v0+" m/s 抛出，最终落回斜面上。已知 tan"+ang+"°="+tanTx+"，g 取 10 m/s²，则小球在空中的飞行时间为",
      exp:"小球落回斜面上时，位移偏转角等于斜面倾角：tanθ = y÷x = (½gt²)÷(v₀t) = gt÷(2v₀)，故 t = 2v₀tanθ÷g = 2×"+v0+"×("+tanTx+")÷10 = "+ts+"。",
      hints:["落到斜面上意味着位移方向沿着斜面，而不是速度方向！","写出水平位移 x=v₀t 和竖直位移 y=½gt²，利用 y÷x = tanθ。","注意 ½ 不能漏掉，速度偏角 tanα = 2tanθ。"]
     });
    }
   },
   { id:"incline_slide", cat:"力学基础", name:"斜面滑块加速度与底端速度", kp:["B1U4S1K1","B2U4S2K1"],
    make(r, id){
     const ang = pick(r,[30, 37, 53]);
     const sinA = ang===30?0.5:(ang===37?0.6:0.8);
     const cosA = ang===30?0.866:(ang===37?0.8:0.6);
     const mu = ang===30?0:(pick(r,[0.25, 0.5]));
     const a = ang===30?5:Number((10*(sinA - mu*cosA)).toFixed(2));
     const L = pick(r,[4, 5, 8, 10]);
     const v = Math.sqrt(Math.max(0.1, 2*a*L));
     const vs = v.toFixed(1)+" m/s";
     const as = a.toFixed(1)+" m/s²";
     return packOpts(r, "a="+as+"，v="+vs, [
      {text:mu>0?("a="+(10*sinA).toFixed(1)+" m/s²，v="+Math.sqrt(2*10*sinA*L).toFixed(1)+" m/s"):("a=10.0 m/s²，v="+Math.sqrt(2*10*L).toFixed(1)+" m/s"), m:mu>0?"忽略了斜面对滑块的滑动摩擦力 μmgcosθ":"把斜面下滑误当成自由落体加速度 g", c:"条件遗漏"},
      {text:"a="+(10*cosA).toFixed(1)+" m/s²，v="+Math.sqrt(2*10*cosA*L).toFixed(1)+" m/s", m:"重力沿斜面分力误写成 mgcosθ（应为 mgsinθ）", c:"公式记错"},
      {text:"a="+as+"，v="+(a*L).toFixed(1)+" m/s", m:"把匀加速运动速度位移公式 v²=2aL 漏开平方或写成 v=aL", c:"公式记错"},
      {text:"a="+(a*0.5).toFixed(1)+" m/s²，v="+Math.sqrt(a*L).toFixed(1)+" m/s", m:"正交分解或加速度系数少算了一半", c:"计算错误"}
     ], { id, src:"参数化题 · 斜面动力学", k:["B1U4S1K1","B2U4S2K1"], animCfg:{type:"incline",ang:ang,h:Number((L*sinA).toFixed(2))},
      stem:"倾角 "+ang+"° 的"+(mu===0?"光滑":"粗糙")+"斜面长 L="+L+" m，物块从顶端由静止下滑"+(mu>0?"，动摩擦因数 μ="+mu:"")+"，g 取 10 m/s²。则物块下滑加速度 a 与到达底端速度 v 约为",
      exp:"沿斜面方向合外力 F = mgsin"+ang+"°"+(mu>0?" − μmgcos"+ang+"°":"")+"，得 a="+as+"；由 v²=2aL 得 v=√(2×"+a.toFixed(1)+"×"+L+")≈"+vs+"。",
      hints:["先画重力、支持力"+(mu>0?"和摩擦力":"")+"，沿斜面和垂直斜面建立正交分解坐标系。","支持力 N=mgcosθ，沿斜面方向 ma=mgsinθ"+(mu>0?"−μN":"")+"。","由初速度为零的匀加速公式 v²=2aL 求末速度，切勿忘开根号。"]
     });
    }
   },
   { id:"belt_time", cat:"力学基础", name:"水平传送带总时间", kp:["B1U3S1K2","B1U2S2K1"],
    make(r, id){
     const v = pick(r,[2, 4, 6]);
     const mu = pick(r,[0.2, 0.4, 0.5]);
     const a = mu*10, t1 = v/a, x1 = 0.5*a*t1*t1;
     const L = Number((x1 + pick(r,[2, 4, 6])).toFixed(1));
     const t2 = (L - x1)/v, tot = t1 + t2;
     return packOpts(r, tot.toFixed(2)+" s", [
      {text:(L/v).toFixed(2)+" s", m:"误以为物块一放上去就以带速匀速通过全长", c:"概念不清"},
      {text:Math.sqrt(2*L/a).toFixed(2)+" s", m:"认为物块全程都在匀加速，忽略达到共速后摩擦力消失", c:"条件遗漏"},
      {text:(t1 + L/v).toFixed(2)+" s", m:"把第二段匀速位移仍按全长 L 算，多算了加速段位移 x₁", c:"计算错误"},
      {text:(2*t1 + t2).toFixed(2)+" s", m:"把加速阶段时间算成了 2v÷a，漏掉了 ½ 系数", c:"公式记错"}
     ], { id, src:"参数化题 · 传送带", k:["B1U3S1K2","B1U2S2K1"], animCfg:{type:"belt",v:v,L:L,mu:mu},
      stem:"水平传送带以 v="+v+" m/s 顺时针匀速运行，长 L="+L+" m。将小物块无初速放在左端，动摩擦因数 μ="+mu+"，g 取 10 m/s²。物块到达右端所需总时间为",
      exp:"加速阶段 a=μg="+a.toFixed(1)+" m/s²，加速至共速时间 t₁=v÷a="+t1.toFixed(2)+" s，位移 x₁=½at₁²="+x1.toFixed(2)+" m < L；之后以 v 匀速运动位移 L−x₁="+(L-x1).toFixed(2)+" m，t₂="+t2.toFixed(2)+" s，总时间 t=t₁+t₂="+tot.toFixed(2)+" s。",
      hints:["不能直接套全长匀加速！先算物块加速到与传送带同速需要走多远 x₁。","a=μg，t₁=v÷a，x₁=½at₁²。","由于 x₁ < L，物块先匀加速后匀速，两段时间相加。"]
     });
    }
   },
   { id:"collide_1d", cat:"动量能量", name:"一维碰撞速度与能量损失", kp:["X1U1S1K2","X1U1SX2K2"],
    make(r, id){
     const elastic = r() > 0.5;
     const m1 = pick(r,[1, 2, 3]);
     const m2 = pick(r,[1, 2, 3, 4].filter(x=>x!==m1));
     const v1 = pick(r,[3, 4, 6, 8]);
     if(!elastic){
      const v = (m1*v1)/(m1+m2);
      const dE = 0.5*m1*v1*v1 - 0.5*(m1+m2)*v*v;
      return packOpts(r, "v="+v.toFixed(2)+" m/s，ΔE="+dE.toFixed(1)+" J", [
       {text:"v="+v.toFixed(2)+" m/s，ΔE="+(0.5*(m1+m2)*v*v).toFixed(1)+" J", m:"把碰后剩余动能直接当成了碰撞损失的机械能", c:"公式记错"},
       {text:"v="+(v1/2).toFixed(2)+" m/s，ΔE="+dE.toFixed(1)+" J", m:"未按质量加权求共速，直接取了速度平均值", c:"概念不清"},
       {text:"v="+v.toFixed(2)+" m/s，ΔE=0 J", m:"完全非弹性碰撞机械能不守恒，只有动量守恒", c:"概念不清"},
       {text:"v="+(v1*m2/(m1+m2)).toFixed(2)+" m/s，ΔE="+dE.toFixed(1)+" J", m:"动量守恒分子把主动球质量 m₁ 与静止球 m₂ 搞反", c:"审题失误"}
      ], { id, src:"参数化题 · 非弹性碰撞", k:["X1U1S1K2","X1U1SX2K2"], animCfg:{type:"collision",m1:m1,v1:v1,m2:m2,v2:0,elastic:false},
       stem:"光滑水平面上质量 m₁="+m1+" kg 的小球以 v₁="+v1+" m/s 向右撞向静止的 m₂="+m2+" kg 小球，碰后粘在一起运动。碰后共同速度 v 与损失的机械能 ΔE 分别为",
       exp:"动量守恒：m₁v₁=(m₁+m₂)v，得 v="+v.toFixed(2)+" m/s；损失机械能 ΔE=½m₁v₁² − ½(m₁+m₂)v²="+dE.toFixed(1)+" J。",
       hints:["系统水平方向合外力为零，碰撞过程动量守恒。","完全非弹性碰撞碰后两球共速，代入 m₁v₁=(m₁+m₂)v。","损失的动能等于初动能减去末总动能。"]
      });
     }else{
      const v1p = ((m1-m2)*v1)/(m1+m2), v2p = (2*m1*v1)/(m1+m2);
      return packOpts(r, "v₁'="+v1p.toFixed(2)+" m/s，v₂'="+v2p.toFixed(2)+" m/s", [
       {text:"v₁'="+((m1*v1)/(m1+m2)).toFixed(2)+" m/s，v₂'="+((m1*v1)/(m1+m2)).toFixed(2)+" m/s", m:"把弹性碰撞当成了碰后共速的完全非弹性碰撞", c:"审题失误"},
       {text:"v₁'=0，v₂'="+v1.toFixed(2)+" m/s", m:"只有两球质量严格相等时弹性碰撞才交换速度", c:"条件遗漏"},
       {text:"v₁'="+(-v1).toFixed(2)+" m/s，v₂'="+v2p.toFixed(2)+" m/s", m:"只当成撞在无穷大质量墙壁上的完全反弹", c:"概念不清"},
       {text:"v₁'="+(-v1p).toFixed(2)+" m/s，v₂'="+(v2p/2).toFixed(2)+" m/s", m:"弹性碰撞速度方向符号与系数 2 记反", c:"公式记错"}
      ], { id, src:"参数化题 · 弹性碰撞", k:["X1U1S1K2","X1U1SX2K2"], animCfg:{type:"collision",m1:m1,v1:v1,m2:m2,v2:0,elastic:true},
       stem:"光滑水平面上 m₁="+m1+" kg 的 A 球以 v₁="+v1+" m/s 与静止的 m₂="+m2+" kg 的 B 球发生弹性正碰，碰后 A、B 速度分别为",
       exp:"弹性碰撞动量与动能同时守恒：v₁'=(m₁−m₂)v₁÷(m₁+m₂)="+v1p.toFixed(2)+" m/s，v₂'=2m₁v₁÷(m₁+m₂)="+v2p.toFixed(2)+" m/s。",
       hints:["弹性碰撞需联立动量守恒与机械能守恒方程。","直接记住动碰静结论：v₁'=(m₁−m₂)v₁÷(m₁+m₂)，v₂'=2m₁v₁÷(m₁+m₂)。","注意 m₁<m₂ 时 v₁' 为负值表示反弹。"]
      });
     }
    }
   },
   { id:"circ_bridge", cat:"抛体圆周", name:"拱形桥最高点支持力", kp:["B2U2S1K2"],
    make(r, id){
     const m = pick(r,[800, 1000, 1200, 1500]);
     const R = pick(r,[50, 80, 100]);
     const v = pick(r,[10, 15, 20]);
     const N = m*10 - m*v*v/R;
     return packOpts(r, Math.round(N)+" N", [
      {text:Math.round(m*10 + m*v*v/R)+" N", m:"把凸形桥当成了凹形桥（超重），向心力方向正负号弄反", c:"单位/方向"},
      {text:Math.round(m*10)+" N", m:"认为静止压力等于重力，忘记做圆周运动存在竖直向下的向心加速度", c:"概念不清"},
      {text:Math.round(m*v*v/R)+" N", m:"直接把向心力大小当成了桥面支持力大小", c:"概念不清"},
      {text:Math.round(m*10 - 0.5*m*v*v/R)+" N", m:"向心力公式 mv²÷R 错乘了 ½", c:"公式记错"}
     ], { id, src:"参数化题 · 拱形桥", k:["B2U2S1K2"], animCfg:{type:"circle",mode:"bridge",v:v,m:m,R:R},
      stem:"质量 m="+m+" kg 的汽车以 v="+v+" m/s 经过半径 R="+R+" m 的凸形桥最高点，g 取 10 m/s²，此时汽车对桥面的压力大小为",
      exp:"最高点向心加速度向下，由牛顿第二定律 mg − N = mv²÷R，得 N = "+m+"×10 − "+m+"×"+v+"²÷"+R+" = "+Math.round(N)+" N（处于失重状态）。",
      hints:["向心力指向圆心（在桥顶是竖直向下）。","列出动力学方程：mg − N = mv²÷R。","由牛顿第三定律，压力等于支持力，凸形桥最高点必失重（N < mg）。"]
     });
    }
   },
   { id:"elevator_wt", cat:"力学基础", name:"电梯超重与失重示数", kp:["B1U4S1K2"],
    make(r, id){
     const m = pick(r,[40, 50, 60, 70]);
     const a = pick(r,[1, 2, 3, 4]);
     const mode = Math.floor(r()*4);
     const labels = ["加速上升","减速上升","加速下降","减速下降"];
     const upAcc = (mode===0 || mode===3);
     const N = upAcc ? m*(10+a) : m*(10-a);
     const stateStr = upAcc ? "超重" : "失重";
     return packOpts(r, N+" N（"+stateStr+"）", [
      {text:(upAcc ? m*(10-a) : m*(10+a))+" N（"+(upAcc?"失重":"超重")+"）", m:"单看速度方向（上升/下降）而非加速度方向来判断超重失重！", c:"概念不清"},
      {text:(m*10)+" N（既不超重也不失重）", m:"以为体重计示数永远等于人的重力", c:"概念不清"},
      {text:(m*a)+" N（"+stateStr+"）", m:"忘记体重计测的是支持力 N，不是合外力 ma", c:"公式记错"}
     ], { id, src:"参数化题 · 超重失重", k:["B1U4S1K2"], animCfg:{type:"lift",m:m,a:upAcc?-a:a},
      stem:"质量 m="+m+" kg 的同学站在电梯内体重计上，电梯正在以 a="+a+" m/s² 的加速度「"+labels[mode]+"」（g=10 m/s²）。此时体重计示数及状态为",
      exp:"「"+labels[mode]+"」时加速度方向"+(upAcc?"竖直向上":"竖直向下")+"，由 N − mg = ±ma 得 N = "+m+"×(10"+(upAcc?"+":"−")+a+") = "+N+" N，属于"+stateStr+"。",
      hints:["超重或失重只看加速度方向，与速度是向上还是向下无关！","加速度向上→超重（N=mg+ma）；加速度向下→失重（N=mg−ma）。","「减速下降」加速度方向向上，「减速上升」加速度方向向下。"]
     });
    }
   },
   { id:"pulley_conn", cat:"牛顿定律", name:"滑轮连接体加速度与张力", kp:["B1U4SX3K2","B1U4S1K1"],
    make(r, id){
     const m1 = pick(r,[1, 2, 3, 4]);
     const m2 = pick(r,[2, 3, 4, 6].filter(x=>x!==m1));
     const a = (m2*10)/(m1+m2), T = m1*a;
     return packOpts(r, "a="+a.toFixed(1)+" m/s²，T="+T.toFixed(1)+" N", [
      {text:"a="+a.toFixed(1)+" m/s²，T="+(m2*10).toFixed(1)+" N", m:"误以为悬空物块 B 处于平衡状态，直接把 m₂g 当成绳张力", c:"概念不清"},
      {text:"a=10.0 m/s²，T="+(m1*10).toFixed(1)+" N", m:"把 B 的运动直接当成自由落体，忘记绳子拉力牵制", c:"条件遗漏"},
      {text:"a="+((m2*10)/m1).toFixed(1)+" m/s²，T="+(m2*10).toFixed(1)+" N", m:"整体法求加速度时漏了悬空物块自身质量 m₂", c:"方法不会"},
      {text:"a="+((m1*10)/(m1+m2)).toFixed(1)+" m/s²，T="+((m1*m2*10)/(m1+m2)).toFixed(1)+" N", m:"整体合外力分子把悬空物块 m₂ 错代成了桌面物块 m₁", c:"审题失误"}
     ], { id, src:"参数化题 · 连接体", k:["B1U4SX3K2","B1U4S1K1"], animCfg:{type:"pulley",ang:0,m1:m1,m2:m2},
      stem:"光滑水平桌面上质量 m₁="+m1+" kg 的物块 A 通过轻绳跨过定滑轮与悬空质量 m₂="+m2+" kg 的物块 B 相连，由静止释放（g=10 m/s²）。A 的加速度 a 和绳张力 T 为",
      exp:"整体法：m₂g = (m₁+m₂)a，得 a = "+(m2*10)+"÷"+(m1+m2)+" = "+a.toFixed(1)+" m/s²；隔离 A：T = m₁a = "+T.toFixed(1)+" N（注意 T < m₂g）。",
      hints:["先整体、后隔离是连接体问题的黄金步骤。","整体合外力是 B 的重力 m₂g，总质量是 m₁+m₂。","B 加速向下失重，故绳子拉力 T 一定小于 m₂g。"]
     });
    }
   },
   { id:"circuit_closed", cat:"电路与磁场", name:"闭合电路路端电压与输出功率", kp:["B3U2S1K2"],
    make(r, id){
     const E = pick(r,[6, 9, 12, 18]), rv = pick(r,[1, 2]), R = pick(r,[3, 4, 5, 7]);
     const I = E/(R+rv), U = I*R, P = U*I;
     return packOpts(r, "U="+U.toFixed(1)+" V，P="+P.toFixed(1)+" W", [
      {text:"U="+E.toFixed(1)+" V，P="+(E*E/R).toFixed(1)+" W", m:"忽略电源内阻 r 的分压，直接把路端电压当成了电动势 E", c:"条件遗漏"},
      {text:"U="+U.toFixed(1)+" V，P="+(E*I).toFixed(1)+" W", m:"混淆了电源输出功率 UI 与电源总功率 EI", c:"概念不清"},
      {text:"U="+(I*rv).toFixed(1)+" V，P="+(I*I*rv).toFixed(1)+" W", m:"把内阻压降 Ir 误当成了路端电压 U", c:"公式记错"}
     ], { id, src:"参数化题 · 闭合电路", k:["B3U2S1K2"], animCfg:{type:"circuit",mode:"dyn",E:E,r:rv,R1:R},
      stem:"电源电动势 E="+E+" V、内阻 r="+rv+" Ω，外接定值电阻 R="+R+" Ω 构成闭合电路。则路端电压 U 和电源输出功率 P 分别为",
      exp:"总电流 I = E÷(R+r) = "+E+"÷"+(R+rv)+" = "+I.toFixed(2)+" A；路端电压 U = IR = "+U.toFixed(1)+" V；输出功率 P = UI = "+P.toFixed(1)+" W。",
      hints:["先由闭合电路欧姆定律 I = E÷(R+r) 求总电流。","路端电压 U = E − Ir = IR。","输出功率 P_出 = UI，总功率 P_总 = EI，内耗 P_内 = I²r。"]
     });
    }
   },
   { id:"meter_mod", cat:"电路与磁场", name:"电压表/电流表改装", kp:["B3U2SX2K2"],
    make(r, id){
     const isVolt = r() > 0.45;
     const IgmA = pick(r,[1, 2, 5]), Ig = IgmA*0.001, Rg = pick(r,[100, 200, 500]);
     if(isVolt){
      const U = pick(r,[3, 6, 15]);
      const R = Math.round(U/Ig - Rg);
      return packOpts(r, "串联 "+R+" Ω 电阻", [
       {text:"串联 "+Math.round(U/Ig)+" Ω 电阻", m:"忘记减去表头自身内阻 Rg！", c:"条件遗漏"},
       {text:"并联 "+R+" Ω 电阻", m:"扩大电压表量程需要串联大电阻分压，不是并联分流", c:"概念不清"},
       {text:"串联 "+Math.round(R/10)+" Ω 电阻", m:"毫安换算成安培时小数点错一位（1 mA = 10⁻³ A）", c:"单位/方向"}
      ], { id, src:"参数化题 · 电压表改装", k:["B3U2SX2K2"], animCfg:{type:"circuit",mode:"meter",Ig:Ig,Rg:Rg,U:U},
       stem:"把满偏电流 Ig="+IgmA+" mA、内阻 Rg="+Rg+" Ω 的表头改装成量程 U="+U+" V 的电压表，应当",
       exp:"扩大量程需串联分压电阻 R，满偏时总电阻 R_总 = U÷Ig = "+Math.round(U/Ig)+" Ω，故 R = R_总 − Rg = "+R+" Ω。",
       hints:["电压表串联分压，电流表并联分流。","先算总电阻 U÷Ig，注意把 mA 换算成 A。","别忘减掉表头自身内阻 Rg！"]
      });
     }else{
      const I = pick(r,[0.1, 0.2, 0.6]);
      const R = (Ig*Rg)/(I - Ig);
      const Rs = R.toFixed(2);
      return packOpts(r, "并联约 "+Rs+" Ω 电阻", [
       {text:"串联约 "+Rs+" Ω 电阻", m:"改装电流表应并联小电阻分流，串联只会增大总阻", c:"概念不清"},
       {text:"并联约 "+(R*10).toFixed(2)+" Ω 电阻", m:"mA 与 A 换算小数点移位错误（1 mA = 10⁻³ A）", c:"单位/方向"},
       {text:"并联约 "+(Rg*(I/Ig)).toFixed(0)+" Ω 电阻", m:"把分流比与倍增倍数 n = I÷Ig 乘反了，改装电流表应并联小电阻", c:"公式记错"},
       {text:"并联约 "+(R*2).toFixed(2)+" Ω 电阻", m:"并联分流关系代错系数", c:"计算错误"}
      ], { id, src:"参数化题 · 电流表改装", k:["B3U2SX2K2"], animCfg:{type:"circuit",mode:"meter",Ig:Ig,Rg:Rg,U:I},
       stem:"把满偏电流 Ig="+IgmA+" mA、内阻 Rg="+Rg+" Ω 的表头改装成量程 I="+I+" A 的电流表，应当",
       exp:"扩大电流量程需并联分流电阻 R，表头与 R 电压相等：Ig·Rg = (I − Ig)·R，解得 R ≈ "+Rs+" Ω。",
       hints:["并联分流时两端电压相等：Ig·Rg = (I − Ig)·R。","先把 Ig 换算为 A。","并联后的总阻比 R 还小。"]
      });
     }
    }
   },
   { id:"bfield_circle", cat:"电路与磁场", name:"磁场圆周运动半径与周期", kp:["X2U1S1K2"],
    make(r, id){
     const kv = pick(r,[2, 3, 4]);
     const kB = pick(r,[1, 2, 3].filter(x=>x!==kv));
     const kr = kv/kB;
     const rStr = Number.isInteger(kr)?(kr+" 倍"):(kr.toFixed(2).replace(/0$/,"")+" 倍");
     const tStr = kB===1?"不变":(kB===2?"变为原来的 ½":"变为原来的 ⅓");
     return packOpts(r, "r 变为 "+rStr+"，T "+tStr, [
      {text:"r 变为 "+rStr+"，T 变为 "+kv+" 倍", m:"误以为粒子速度 v 增大后，回旋周期 T=2πm÷(qB) 也会跟着变大！", c:"概念不清"},
      {text:"r 不变，T "+tStr, m:"忘记洛伦兹力提供向心力时半径公式 r=mv÷(qB) 与速度成正比", c:"公式记错"},
      {text:"r 变为 "+(kv*kv/kB).toFixed(2).replace(/\.?0+$/,"")+" 倍，T "+tStr, m:"把半径 r 与速度 v 误认为平方关系", c:"公式记错"}
     ], { id, src:"参数化题 · 洛伦兹力圆周", k:["X2U1S1K2"], animCfg:{type:"lorentz",v:2e6,B:0.5},
      stem:"带电粒子垂直射入匀强磁场做匀速圆周运动。若粒子的速率变为原来的 "+kv+" 倍，磁感应强度变为原来的 "+kB+" 倍，则轨道半径 r 和运动周期 T 分别",
      exp:"由 qvB = mv²÷r 得 r = mv÷(qB)，故 r 变为原来的 "+kv+"÷"+kB+" = "+rStr+"；周期 T = 2πm÷(qB) 与速度 v 无关，故 T "+tStr+"。",
      hints:["洛伦兹力提供向心力：qvB = mv²÷r。","半径公式 r = mv÷(qB)，周期公式 T = 2πr÷v = 2πm÷(qB)。","周期与速率、半径均无关，这是回旋加速器能工作的原因！"]
     });
    }
   },
   { id:"rod_emf", cat:"电磁感应", name:"导体棒切割磁感线电动势与安培力", kp:["X2U2S1K1","X2U2SX2K2"],
    make(r, id){
     const B = pick(r,[0.2, 0.4, 0.5, 0.8]), L = pick(r,[0.5, 1.0]), v = pick(r,[3, 4, 5]), R = pick(r,[0.5, 1.0, 2.0]);
     const E = B*L*v, I = E/R, F = B*I*L;
     return packOpts(r, "E="+E.toFixed(2)+" V，F="+F.toFixed(2)+" N", [
      {text:"E="+E.toFixed(2)+" V，F="+(Math.abs(I-1)<0.01?(F*2):(B*L)).toFixed(2)+" N", m:"算安培力 F=BIL 时忘记先求感应电流 I=E÷R 或代错电阻", c:"条件遗漏"},
      {text:"E="+(B*L*v/2).toFixed(2)+" V，F="+(F/2).toFixed(2)+" N", m:"平动切割错套了转动切割公式 ½BL²ω", c:"公式记错"},
      {text:"E="+E.toFixed(2)+" V，F="+(E*I).toFixed(2)+" N", m:"把发热功率 P=EI 当成了安培力 F", c:"单位/方向"},
      {text:"E="+E.toFixed(2)+" V，F="+(F*R).toFixed(2)+" N", m:"算安培力时漏除以总电阻 R", c:"公式记错"}
     ], { id, src:"参数化题 · 单棒切割", k:["X2U2S1K1","X2U2SX2K2"], animCfg:{type:"rod",L:L,v:v,B:B,R:R},
      stem:"在垂直导轨平面、B="+B+" T 的匀强磁场中，长 L="+L+" m 的导体棒以 v="+v+" m/s 匀速垂直切割磁感线，回路总电阻 R="+R+" Ω。则感应电动势 E 与棒所受安培力 F 为",
      exp:"平动切割电动势 E=BLv="+B+"×"+L+"×"+v+"="+E.toFixed(2)+" V；感应电流 I=E÷R="+I.toFixed(2)+" A；安培力 F=BIL="+F.toFixed(2)+" N。",
      hints:["平动垂直切割电动势公式为 E=BLv。","闭合回路电流 I=E÷R。","安培力 F=BIL = B²L²v÷R，方向用楞次定律判定（总是阻碍相对运动）。"]
     });
    }
   },
   { id:"refract_crit", cat:"光学与近代", name:"全反射临界角与折射", kp:["X1U4S1K1"],
    make(r, id){
     const pair = pick(r,[{n:"√2",val:Math.SQRT2,c:45},{n:"2",val:2,c:30},{n:"2÷√3",val:2/Math.sqrt(3),c:60}]);
     const i0 = pick(r,[30, 45, 60]);
     const tot = i0 >= pair.c;
     const ansTxt = tot ? ("发生全反射（临界角 C="+pair.c+"°）") : ("发生折射（临界角 C="+pair.c+"°，sin r = "+(pair.val*Math.sin(i0*Math.PI/180)).toFixed(2)+"）");
     const fakeC = pair.c===45?30:(90-pair.c);
     return packOpts(r, ansTxt, [
      {text:tot?("正常折射，折射角小于 "+i0+"°"):("发生全反射（临界角 C="+pair.c+"°）"), m:"把「临界角与入射角大小比较」或「光密射向光疏」条件搞反", c:"条件遗漏"},
      {text:"折射角恒等于 "+i0+"°", m:"混淆反射定律与折射定律", c:"概念不清"},
      {text:"临界角 C="+fakeC+"°", m:"临界角公式 sinC = 1÷n 记忆或三角函数计算错误", c:"公式记错"}
     ], { id, src:"参数化题 · 全反射", k:["X1U4S1K1"], animCfg:{type:"refraction",n:pair.val,i0:i0,out:true},
      stem:"一束单色光从折射率 n="+pair.n+" 的玻璃内部射向空气界面，入射角为 "+i0+"°，则光在界面处",
      exp:"由 sinC = 1÷n 得该玻璃的临界角 C="+pair.c+"°。因光从光密介质射向光疏介质，且入射角 "+i0+"° "+(tot?"≥":"<")+" C，故"+(tot?"发生全反射":"正常折射出空气")+"。",
      hints:["全反射两个条件：① 光从光密到光疏；② 入射角 ≥ 临界角 C。","临界角由 sinC = 1÷n 算出。","对比入射角与 C 的大小即可直接判定。"]
     });
    }
   },
   { id:"half_life", cat:"光学与近代", name:"放射性半衰期剩余质量", kp:["X3U3S1K1"],
    make(r, id){
     const m0 = pick(r,[8, 16, 32]), T = pick(r,[3, 5, 8]), k = pick(r,[2, 3, 4]);
     const t = T*k, rem = m0/Math.pow(2,k), decayed = m0 - rem;
     const askDecayed = r() > 0.5;
     const ansStr = (askDecayed ? decayed : rem) + " g";
     const dLinear = Number((m0/k).toFixed(2).replace(/\.?0+$/,""));
     const dShift = m0/Math.pow(2,k+1);
     const dPrev = m0/Math.pow(2,k-1);
     return packOpts(r, ansStr, [
      {text:(askDecayed ? rem : decayed)+" g", m:"审题看反了「剩余质量」与「已衰变质量」！", c:"审题失误"},
      {text:dLinear+" g", m:"把指数衰减 (½)ⁿ 当成了线性除法 m₀÷n", c:"公式记错"},
      {text:dShift+" g", m:"经历的半衰期次数 n=t÷T 多算了一个周期", c:"计算错误"},
      {text:dPrev+" g", m:"经历的半衰期次数 n=t÷T 少算了一个周期", c:"计算错误"}
     ], { id, src:"参数化题 · 半衰期", k:["X3U3S1K1"], animCfg:{type:"decay",m0:m0,T:T},
      stem:"某放射性同位素的半衰期为 "+T+" 天，现有 "+m0+" g 该同位素，经过 "+t+" 天后，"+(askDecayed?"已经发生衰变的质量":"剩余未衰变的质量")+"为",
      exp:"经历半衰期个数 n = t÷T = "+t+"÷"+T+" = "+k+"；剩余质量 m_余 = m₀×(½)ⁿ = "+rem+" g，已衰变质量 = m₀ − m_余 = "+decayed+" g。",
      hints:["先算经过了多少个半衰期：n = t÷T。","剩余质量 m_余 = m₀ × (½)ⁿ。","仔细审题问的是「剩余质量」还是「已经衰变的质量」！"]
     });
    }
   },
   { id:"car_power", cat:"动量能量", name:"汽车恒定功率启动", kp:["B2U4SX3K1"],
    make(r, id){
     const Pkw = pick(r,[40, 60, 80, 90]), f = pick(r,[2000, 2500, 3000]), m = pick(r,[1500, 2000]);
     const vm = (Pkw*1000)/f, vNow = Math.max(5, Math.round(vm*0.5));
     const Fnow = (Pkw*1000)/vNow, aNow = (Fnow - f)/m;
     return packOpts(r, "v_m="+vm.toFixed(1)+" m/s，a="+aNow.toFixed(2)+" m/s²", [
      {text:"v_m="+vm.toFixed(1)+" m/s，a="+(Fnow/m).toFixed(2)+" m/s²", m:"算瞬时加速度时忘记减去阻力 f（a=(F−f)÷m）", c:"条件遗漏"},
      {text:"v_m="+(Pkw/f).toFixed(2)+" m/s，a="+aNow.toFixed(2)+" m/s²", m:"功率单位 kW 忘记换算成 W（1 kW = 1000 W）", c:"单位/方向"},
      {text:"v_m="+(vm*0.5).toFixed(1)+" m/s，a=0 m/s²", m:"误把题目给定的瞬时速度当成最大速度", c:"审题失误"}
     ], { id, src:"参数化题 · 机车启动", k:["B2U4SX3K1"], animCfg:{type:"car",P:Pkw*1000,f:f,m:m},
      stem:"质量 m="+m+" kg 的汽车以恒定功率 P="+Pkw+" kW 在平直公路上启动，所受阻力恒为 f="+f+" N。汽车能达到的最大速度 v_m 以及速度为 "+vNow+" m/s 时的加速度 a 为",
      exp:"达最大速度时牵引力等于阻力 F=f，故 v_m = P÷f = "+(Pkw*1000)+"÷"+f+" = "+vm.toFixed(1)+" m/s；当 v="+vNow+" m/s 时，F=P÷v="+Fnow.toFixed(0)+" N，a=(F−f)÷m="+aNow.toFixed(2)+" m/s²。",
      hints:["最大速度条件是加速度 a=0，即牵引力 F=f。","记得把功率单位 kW 乘 1000 化为瓦特 W！","瞬时牵引力 F=P÷v，再用牛顿第二定律 F−f=ma 求加速度。"]
     });
    }
   },
   { id:"gas_isobaric", cat:"热学", name:"理想气体等压变化与做功", kp:["X3U1SX2K1","X3U1S1K2"],
    make(r, id){
     const p = pick(r,[1, 2])*1e5, V1L = pick(r,[2, 4, 6]), T1 = pick(r,[300, 400]), T2 = T1*1.5;
     const V2L = V1L*1.5, dVm3 = (V2L - V1L)*1e-3, W = p*dVm3;
     return packOpts(r, "V₂="+V2L.toFixed(1)+" L，W="+Math.round(W)+" J", [
      {text:"V₂="+V2L.toFixed(1)+" L，W="+Math.round(p*V2L*1e-3)+" J", m:"计算气体对外做功 W=pΔV 时误用末体积 V₂ 代替 ΔV", c:"公式记错"},
      {text:"V₂="+(V1L*(T2-273)/(T1-273)).toFixed(1)+" L，W="+Math.round(W)+" J", m:"误把摄氏温度代入盖·吕萨克定律（必须用热力学温度 K）", c:"概念不清"},
      {text:"V₂="+V2L.toFixed(1)+" L，W="+(W/1000).toFixed(2)+" J", m:"体积单位 L 换算成 m³（1 L = 10⁻³ m³）搞错数量级", c:"单位/方向"}
     ], { id, src:"参数化题 · 理想气体", k:["X3U1SX2K1","X3U1S1K2"], animCfg:{type:"gas",p:p,V1:V1L*1e-3,T1:T1,T2:T2},
      stem:"一定质量理想气体在压强 p="+(p/1e5)+"×10⁵ Pa 下发生等压膨胀，体积由 V₁="+V1L+" L、温度 T₁="+T1+" K 升温至 T₂="+T2+" K。末态体积 V₂ 及此过程气体对外做的功 W 为",
      exp:"等压变化由 V₁÷T₁ = V₂÷T₂ 得 V₂="+V2L.toFixed(1)+" L；体积变化 ΔV="+(V2L-V1L)+"×10⁻³ m³，对外做功 W=pΔV="+Math.round(W)+" J。",
      hints:["等压变化适用盖·吕萨克定律：V₁÷T₁ = V₂÷T₂（温度用 K）。","等压过程气体对外做功 W = p·(V₂ − V₁)。","注意把体积 L 乘以 10⁻³ 换算为国际单位 m³。"]
     });
    }
   },
   { id:"efield_deflect", cat:"电路与磁场", name:"加速与偏转电场位移", kp:["B3U1S2K1"],
    make(r, id){
     const U1 = pick(r,[200, 400, 500, 800]), U2 = pick(r,[40, 80, 100]), dcm = pick(r,[2, 4]), Lcm = pick(r,[4, 8, 10]);
     const d = dcm*0.01, L = Lcm*0.01;
     const ymm = (U2*L*L)/(4*U1*d)*1000;
     const ys = ymm.toFixed(2)+" mm";
     return packOpts(r, ys, [
      {text:(ymm*2).toFixed(2)+" mm", m:"偏转位移公式 y = U₂L² ÷ (4U₁d) 分母漏掉因子 2（错写为 2U₁d）", c:"公式记错"},
      {text:(ymm*4).toFixed(2)+" mm", m:"忘记动能定理 qU₁=½mv₀² 里的 ½，导致多放大 4 倍", c:"公式记错"},
      {text:(ymm/2).toFixed(2)+" mm", m:"混淆了偏转位移公式 y 与速度偏转角正切 tanθ", c:"概念不清"}
     ], { id, src:"参数化题 · 示波管偏转", k:["B3U1S2K1"], animCfg:{type:"efield",U1:U1,U2:U2,d:d,L:L,m:9.1e-31,q:1.6e-19},
      stem:"电子（不计重力）由静止经加速电压 U₁="+U1+" V 加速后，沿中线垂直进入板长 L="+Lcm+" cm、板间距 d="+dcm+" cm、偏转电压 U₂="+U2+" V 的平行板电场。电子离开电场时侧移量 y 为",
      exp:"加速阶段 qU₁=½mv₀²；偏转阶段 t=L÷v₀，a=qU₂÷(md)，侧移量 y=½at² = U₂L²÷(4U₁d) = "+ys+"（与比荷无关！）。",
      hints:["由 qU₁=½mv₀² 与侧移 y=½(qU₂÷md)(L÷v₀)² 消去比荷。","经典二级结论：侧移量 y = U₂L² ÷ (4U₁d)。","注意把 cm 统一换算为 m 再代入！"]
     });
    }
   }
  ];

  function buildSet(opts){
   opts = opts || {};
   const count = Math.max(1, Math.min(20, Number(opts.count)||8));
   const cat = opts.cat || "全部";
   const kpId = opts.kpId || "";
   const seed = Number(opts.seed) || (Date.now() & 0xfffffff);
   const r = rng(seed);
   let pool = TEMPLATES.slice();
   if(kpId){
    const hit = pool.filter(t=>t.kp.indexOf(kpId)>=0);
    if(hit.length) pool = hit;
   }else if(cat && cat !== "全部"){
    const hit = pool.filter(t=>t.cat===cat);
    if(hit.length) pool = hit;
   }
   const out = [];
   for(let i=0;i<count;i++){
    const tpl = pool[Math.floor(r()*pool.length) % pool.length];
    const qid = "PG_" + tpl.id + "_" + seed.toString(36) + "_" + i;
    const q = tpl.make(r, qid);
    out.push(q);
    if(global.PhysEngine && global.PhysEngine.addQuestion) global.PhysEngine.addQuestion(q);
   }
   return out;
  }

  function listCategories(){
   const set = {"全部":1};
   TEMPLATES.forEach(t=>{ set[t.cat]=1; });
   return Object.keys(set);
  }

  return { TEMPLATES, buildSet, listCategories };
 })();
 global.PhysGen = PhysGen;
 if (typeof module !== "undefined" && module.exports) module.exports = PhysGen;
})(typeof globalThis !== "undefined" ? globalThis : window);
