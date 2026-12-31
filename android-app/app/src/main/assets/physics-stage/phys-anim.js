/* ===== 例题动态演示引擎（解析解驱动，非录像） =====
  每个模型给出 draw/step/pose/read：draw 建场景，step 算物理量，pose 更新图形，read 出读数。
  坐标系统一 360x230；所有动画由题目参数实时计算，可暂停、拖动、变速。 */
(function(){
 "use strict";
 var W=360,H=230;
 var AR='<defs>'+
  '<marker id="ar-g" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#6b7288"/></marker>'+
  '<marker id="ar-r" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#c02643"/></marker>'+
  '<marker id="ar-o" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#15803d"/></marker>'+
  '<marker id="ar-y" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 z" fill="#b45309"/></marker>'+
  '</defs>';

 var MAP={
  S002:{type:"projectile",v0:5,h:1.8},
  S017:{type:"projectile",v0:5,h:1.2,onSlope:true},
  S022:{type:"incline",ang:30,h:1.8},
  S004:{type:"belt",v:2,L:3,mu:0.2},
  S009:{type:"collision",m1:1,v1:4,m2:3,v2:0,elastic:false},
  S037:{type:"collision",m1:2,v1:6,m2:4,v2:0,elastic:true},
  S003:{type:"circle",mode:"bridge",v:10,m:1000,R:50},
  S018:{type:"circle",mode:"vertical",v:2,R:0.4},
  S033:{type:"shm",A:0.2,T:1.0},
  S010:{type:"shm",A:0.1,T:0.44},
  S008:{type:"wave",lam:4,T:0.2},
  S034:{type:"wave",lam:4,T:0.2},
  S031:{type:"rod",L:0.5,v:2,B:0.4,R:0.5},
  S045:{type:"rod",L:0.5,v:2,B:0.4,R:0.5},
  S044:{type:"efield",U1:500,U2:100,d:0.02,L:0.05,m:9.1e-31,q:1.6e-19},
  S024:{type:"efield",U1:0,U2:40,d:0.02,L:0.12,m:9.1e-31,q:1.6e-19,neg:true},
  S014:{type:"lift",m:50,a:2},
  S021:{type:"car",P:60000,f:2000,m:2000},
  S001:{type:"pulley",ang:30,m1:2,m2:3},
  S015:{type:"pulley",ang:0,m1:2,m2:3},
  S005:{type:"circuit",mode:"dyn",E:12,r:1,R1:4},
  S026:{type:"circuit",mode:"fault"},
  S027:{type:"circuit",mode:"meter",Ig:0.001,Rg:100,U:3},
  S007:{type:"refraction",n:1.732,i0:60},
  S035:{type:"refraction",n:1.414,i0:45,out:true},
  S011:{type:"graph",mode:"vt"},
  S012:{type:"graph",mode:"xt"},
  S042:{type:"graph",mode:"ui"},
  S025:{type:"capacitor",U:10,d0:0.02,d1:0.05},
  S029:{type:"lorentz",v:2e6,B:0.5},
  S039:{type:"levels"},
  S040:{type:"decay",m0:4,T:5},
  S013:{type:"friction",m:2,F:4,mu:0.3},
  S016:{type:"vector",f1:6,f2:8},
  S023:{type:"vector",coulomb:true},
  S028:{type:"ampere",B:0.4,I:2,L:0.5},
  S030:{type:"lenz"},
  S038:{type:"photoelectric"},
  S041:{type:"tape"},
  S046:{type:"gas",p:1e5,V1:2e-3,T1:300,T2:450},
  S019:{type:"gear"},
  S020:{type:"satellite"},
  S006:{type:"transformer"},
  S032:{type:"transmission"},
  S036:{type:"momentum",m:0.5,v1:8,v2:6,ct:0.1},
  S043:{type:"micrometer"},
  /* 真题映射：让高考真题同样可交互动画演示、预测与调参 */
  R001:{type:"vector",f1:6,f2:6},
  R002:{type:"satellite"},
  R003:{type:"incline",ang:30,h:2.2},
  R004:{type:"transformer"},
  R005:{type:"levels"},
  R006:{type:"projectile",v0:6,h:1.8},
  R009:{type:"car",P:570,f:35,m:50},
  R012:{type:"vector",coulomb:true},
  R013:{type:"ampere",B:0.5,I:2,L:0.6},
  R014:{type:"collision",m1:1,v1:6,m2:14,v2:0,elastic:true},
  R016:{type:"graph",mode:"vt"},
  R017:{type:"satellite"},
  R018:{type:"friction",m:2,F:5,mu:0.25},
  R019:{type:"gas",p:1e5,V1:2e-3,T1:300,T2:420},
  R020:{type:"decay",m0:8,T:4},
  R021:{type:"friction",m:2,F:6,mu:0.3},
  R022:{type:"graph",mode:"vt"},
  R023:{type:"wave",lam:3,T:0.2},
  R024:{type:"transformer"},
  R025:{type:"circle",mode:"vertical",v:6,R:4},
  R026:{type:"collision",m1:2,v1:2,m2:2,v2:0,elastic:false},
  R100:{type:"momentum",m:0.2,v1:6,v2:4.5,ct:0.05},
  R103:{type:"refraction",n:1.5,i0:45},
  R104:{type:"collision",m1:1,v1:4,m2:2,v2:0,elastic:false},
  R105:{type:"gas",p:1e5,V1:2e-3,T1:300,T2:450},
  R106:{type:"momentum",m:0.5,v1:8,v2:6,ct:0.08},
  R107:{type:"circle",mode:"vertical",v:6,R:4},
  R108:{type:"lorentz",v:2e6,B:0.5},
  R109:{type:"refraction",n:1.5,i0:45},
  R112:{type:"refraction",n:1.5,i0:55,out:true},
  R113:{type:"lift",m:50,a:2},
  R114:{type:"collision",m1:2,v1:5,m2:2,v2:1,elastic:true},
  R116:{type:"wave",lam:4,T:0.4},
  R119:{type:"refraction",n:1.33,i0:50,out:true},
  R120:{type:"circle",mode:"vertical",v:2.8,R:0.4},
  R121:{type:"gear"},
  R123:{type:"shm",A:0.15,T:0.6},
  R124:{type:"transmission"},
  R125:{type:"photoelectric"},
  R126:{type:"gas",p:1e5,V1:2e-3,T1:300,T2:380},
  R127:{type:"rod",L:0.6,v:3,B:0.5,R:0.5},
  R128:{type:"micrometer"},
  R130:{type:"decay",m0:4,T:7},
  R131:{type:"satellite"},
  R132:{type:"vector",f1:8,f2:6},
  R133:{type:"gear"},
  R134:{type:"transformer"},
  R135:{type:"projectile",v0:6,h:2.0},
  R136:{type:"rod",L:0.5,v:2.5,B:0.4,R:0.5},
  R138:{type:"collision",m1:1,v1:4,m2:1,v2:0,elastic:false},
  R139:{type:"gas",p:1e5,V1:2e-3,T1:300,T2:390},
  R140:{type:"refraction",n:1.52,i0:45,out:true}
 };

 var MODELS={};

 /* ---------- 1. 平抛 ---------- */
 MODELS.projectile={
  dur:function(c){return Math.sqrt(2*c.h/10)*2.1;},
  draw:function(c){
   var g=10,tf=Math.sqrt(2*c.h/g),xm=c.v0*tf;
   var px=function(x){return 44+x/xm*246;},py=function(y){return 188-y/c.h*112;};
   var pts=[],i,t;
   for(i=0;i<=48;i++){t=tf*i/48;pts.push(px(c.v0*t).toFixed(1)+","+py(c.h-0.5*g*t*t).toFixed(1));}
   var h='';
   h+='<line x1="26" y1="188" x2="344" y2="188" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<rect x="14" y="'+py(c.h)+'" width="30" height="'+(188-py(c.h))+'" fill="var(--card)" stroke="var(--muted)" stroke-width="1.2"/>';
   h+='<text x="14" y="'+(py(c.h)-6)+'" class="kl" fill="var(--muted)">h='+c.h+' m</text>';
   h+='<polyline points="'+pts.join(" ")+'" fill="none" stroke="var(--primary)" stroke-width="1.5" stroke-dasharray="5 4" opacity=".5"/>';
   h+='<line data-k="vx" stroke="#15803d" stroke-width="2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="vy" stroke="#c02643" stroke-width="2" marker-end="url(#ar-r)"/>';
   h+='<line data-k="v" stroke="#b45309" stroke-width="1.8" stroke-dasharray="4 3" marker-end="url(#ar-y)"/>';
   h+='<circle data-k="ball" r="7" fill="var(--primary)" stroke="#fff" stroke-width="1.4"/>';
   h+='<text x="150" y="30" class="kl" fill="var(--muted)">v₀ = '+c.v0+' m/s 水平抛出</text>';
   return h;
  },
  step:function(t,c){var g=10,tp=t/2.1;return {t:tp,x:c.v0*tp,y:c.h-0.5*g*tp*tp,vx:c.v0,vy:g*tp};},
  pose:function(s,c,set){
   var g=10,tf=Math.sqrt(2*c.h/g),xm=c.v0*tf;
   var X=44+s.x/xm*246,Y=188-s.y/c.h*112,k=8;
   set("ball",{cx:X,cy:Y});
   var vx=s.vx*k,vy=Math.min(s.vy*k,72);
   set("vx",{x1:X,y1:Y,x2:X+vx,y2:Y});
   set("vy",{x1:X,y1:Y,x2:X,y2:Y+vy});
   set("v",{x1:X,y1:Y,x2:X+vx,y2:Y+vy});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["水平位移",s.x.toFixed(2)+" m"],["离地高度",s.y.toFixed(2)+" m"],["竖直速度",s.vy.toFixed(1)+" m/s"]];}
 };

 /* ---------- 2. 斜面下滑 ---------- */
 MODELS.incline={
  dur:function(c){var rad=c.ang*Math.PI/180,a=10*Math.sin(rad),L=c.h/Math.sin(rad);return Math.sqrt(2*L/a)*1.35;},
  draw:function(c){
   var rad=c.ang*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad);
   var x0=64,y0=188,len=204,x1=x0+len*co,y1=y0-len*si;
   var h='';
   h+='<polygon points="'+x0+','+y0+' '+x1.toFixed(1)+','+y0+' '+x0+','+y1.toFixed(1)+'" fill="var(--card)" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<text x="'+(x1-44).toFixed(0)+'" y="'+(y0-6)+'" class="kl" fill="var(--muted)">'+c.ang+'°</text>';
   h+='<text x="14" y="138" class="kl" fill="var(--muted)">h='+c.h+' m</text>';
   h+='<g data-k="blk"><rect x="-13" y="-18" width="26" height="18" rx="3" fill="var(--primary)"/></g>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="g" stroke="#c02643" stroke-width="2" marker-end="url(#ar-r)"/>';
   h+='<text x="180" y="34" class="kl" fill="var(--muted)" text-anchor="middle">光滑斜面，由顶端静止下滑</text>';
   return h;
  },
  step:function(t,c){var rad=c.ang*Math.PI/180,a=10*Math.sin(rad),L=c.h/Math.sin(rad),tp=t/1.35;var s=Math.min(0.5*a*tp*tp,L);return {t:tp,s:s,v:a*tp,a:a,L:L};},
  pose:function(s,c,set){
   var rad=c.ang*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad);
   var x0=64,y0=188,len=204,yTop=y0-len*si,u=0.08+0.84*(s.s/s.L);
   var sx=x0+len*u*co,sy=yTop+len*u*si;
   var cx=sx+9*si,cy=sy-9*co;
   set("blk",{transform:"translate("+sx.toFixed(1)+","+sy.toFixed(1)+") rotate("+c.ang+")"});
   var k=10,v=Math.min(s.v*k,70);
   set("v",{x1:cx,y1:cy,x2:cx+v*co,y2:cy+v*si});
   set("g",{x1:cx,y1:cy,x2:cx,y2:cy+40});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["沿斜面位移",s.s.toFixed(2)+" m"],["速度",s.v.toFixed(2)+" m/s"],["加速度",s.a.toFixed(1)+" m/s²"]];}
 };

 /* ---------- 3. 传送带 ---------- */
 MODELS.belt={
  dur:function(c){var a=c.mu*10,t1=c.v/a,L1=0.5*a*t1*t1,t2=Math.max(0,(c.L-L1)/c.v);return t1+t2+0.3;},
  draw:function(c){
   var h='';
   h+='<rect x="34" y="150" width="292" height="22" rx="11" fill="var(--card)" stroke="var(--muted)" stroke-width="1.4"/>';
   for(var i=0;i<12;i++){h+='<line x1="'+(46+i*24)+'" y1="153" x2="'+(46+i*24)+'" y2="169" stroke="var(--muted)" stroke-width="1" opacity=".5"/>';}
   h+='<circle cx="46" cy="161" r="9" fill="none" stroke="var(--muted)" stroke-width="1.4"/><circle cx="314" cy="161" r="9" fill="none" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<rect data-k="blk" x="0" y="0" width="34" height="26" rx="3" fill="var(--primary)"/>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="f" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<text x="34" y="192" class="kl" fill="var(--muted)">带速 '+c.v+' m/s · L='+c.L+' m · μ='+c.mu+'</text>';
   h+='<text x="232" y="34" class="kl" fill="var(--muted)">物块无初速放上左端</text>';
   return h;
  },
  step:function(t,c){
   var a=c.mu*10,t1=c.v/a,L1=0.5*a*t1*t1;
   var s,v;
   if(t<t1){v=a*t;s=0.5*a*t*t;}
   else {v=c.v;s=L1+c.v*(t-t1);}
   if(s>c.L){s=c.L;v=c.v;}
   return {t:t,s:s,v:v,a:t<t1?a:0,slip:t<t1};
  },
  pose:function(s,c,set){
   var X=36+s.s/c.L*250;
   set("blk",{x:X,y:124});
   var v=Math.min(s.v*18,44);
   set("v",{x1:X+17,y1:124,x2:X+17+v,y2:124});
   if(s.slip){set("f",{x1:X+17,y1:140,x2:X+17+30,y2:140,opacity:1});}
   else {set("f",{x1:X+17,y1:140,x2:X+17,y2:140,opacity:0});}
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["物块速度",s.v.toFixed(2)+" m/s"],["位移",s.s.toFixed(2)+" m"],["摩擦力",s.slip?"向右（加速）":"零（共速）"]];}
 };

 /* ---------- 4. 一维碰撞 ---------- */
 MODELS.collision={
  dur:function(c){return 2.6;},
  draw:function(c){
   var h='';
   h+='<line x1="24" y1="176" x2="344" y2="176" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<circle data-k="a" r="16" fill="var(--primary)"/>';
   h+='<circle data-k="b" r="16" fill="#15803d"/>';
   h+='<text data-k="la" x="0" y="0" class="kl" fill="var(--primary)">A</text>';
   h+='<text data-k="lb" x="0" y="0" class="kl" fill="#15803d">B</text>';
   h+='<line data-k="va" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<line data-k="vb" stroke="#b45309" stroke-width="2.2" marker-end="url(#ar-y)"/>';
   h+='<text x="24" y="34" class="kl" fill="var(--muted)">mₐ='+c.m1+' kg · vₐ='+c.v1+' m/s　mᵦ='+c.m2+' kg · vᵦ='+c.v2+' m/s</text>';
   h+='<text x="24" y="208" class="kl" fill="var(--fg)">'+(c.elastic?"弹性碰撞：动量、动能同时守恒":"完全非弹性碰撞：碰后共速")+'</text>';
   return h;
  },
  step:function(t,c){
   var tc=1.0, v1p, v2p, x1, x2, xa=78, xb=268, xc=172;
   if(c.elastic){
    v1p=((c.m1-c.m2)*c.v1+2*c.m2*c.v2)/(c.m1+c.m2);
    v2p=((c.m2-c.m1)*c.v2+2*c.m1*c.v1)/(c.m1+c.m2);
   } else { v1p=v2p=(c.m1*c.v1+c.m2*c.v2)/(c.m1+c.m2); }
   var before=t<tc;
   if(before){var u=t/tc;x1=xa+(xc-xa)*u;x2=xb+(xc-xb)*u;}
   else{
    var dt=t-tc;
    x1=xc+v1p*dt*22; x2=xc+v2p*dt*22;
    if(!c.elastic) x2=x1+34;
   }
   return {t:t,x1:x1,x2:x2,v1:before?c.v1:v1p,v2:before?c.v2:v2p,v1p:v1p,v2p:v2p};
  },
  pose:function(s,c,set){
   set("a",{cx:s.x1,cy:158});set("b",{cx:s.x2,cy:158});
   set("la",{x:s.x1-4,y:164});set("lb",{x:s.x2-4,y:164});
   var k=13;
   set("va",{x1:s.x1,y1:118,x2:s.x1+s.v1*k,y2:118,opacity:s.v1?1:0});
   set("vb",{x1:s.x2,y1:118,x2:s.x2+s.v2*k,y2:118,opacity:s.v2?1:0});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["A 速度",s.v1.toFixed(2)+" m/s"],["B 速度",s.v2.toFixed(2)+" m/s"],["总动量",(c.m1*s.v1+c.m2*s.v2).toFixed(2)+" kg·m/s"]];}
 };

 /* ---------- 5. 圆周（拱桥 / 竖直圆轨道） ---------- */
 MODELS.circle={
  dur:function(c){return c.mode==="bridge"?3.4:2.6;},
  draw:function(c){
   var h='';
   if(c.mode==="bridge"){
    h+='<path d="M50 176 A130 130 0 0 1 310 176" fill="none" stroke="var(--muted)" stroke-width="3"/>';
    h+='<line x1="20" y1="176" x2="340" y2="176" stroke="var(--muted)" stroke-width="1.2"/>';
    h+='<text x="150" y="196" class="kl" fill="var(--muted)">拱桥半径 R='+c.R+' m</text>';
    h+='<g data-k="car"><rect x="-16" y="-10" width="32" height="16" rx="3" fill="var(--primary)"/></g>';
   }else{
    h+='<circle cx="180" cy="120" r="76" fill="none" stroke="var(--muted)" stroke-width="2.4" stroke-dasharray="6 4"/>';
    h+='<circle cx="180" cy="120" r="3" fill="var(--muted)"/>';
    h+='<circle data-k="car" r="9" fill="var(--primary)" stroke="#fff" stroke-width="1.4"/>';
    h+='<text x="120" y="214" class="kl" fill="var(--muted)">竖直圆轨道 R='+c.R+' m，恰好过最高点</text>';
   }
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="a" stroke="#c02643" stroke-width="2.2" stroke-dasharray="4 3" marker-end="url(#ar-r)"/>';
   h+='<text x="24" y="30" class="kl" fill="var(--muted)">速度沿切线，向心力指向圆心</text>';
   return h;
  },
  step:function(t,c){
   var ang;
   if(c.mode==="bridge"){ ang=-1.15+t/3.4*2.3; }
   else { ang=-Math.PI/2+t/2.6*Math.PI*2; }
   var R=c.mode==="bridge"?130:76;
   var cx=c.mode==="bridge"?180:180, cy=c.mode==="bridge"?176:120;
   var x=cx+R*Math.sin(ang), y=cy-R*Math.cos(ang);
   if(c.mode==="bridge"){ y=cy-R*Math.cos(ang); }
   var N=c.mode==="bridge"? c.m*c.v*c.v/c.R : 0;
   return {t:t,x:x,y:y,ang:ang,R:R,cx:cx,cy:cy,v:c.v,N:N,mode:c.mode,m:c.m};
  },
  pose:function(s,c,set){
   var nx=(s.cx-s.x)/s.R, ny=(s.cy-s.y)/s.R;
   var tx=Math.cos(s.ang), ty=Math.sin(s.ang);
   if(s.mode==="bridge") set("car",{transform:"translate("+(s.x-nx*8).toFixed(1)+","+(s.y-ny*8).toFixed(1)+") rotate("+(s.ang*180/Math.PI).toFixed(1)+")"});
   else set("car",{cx:s.x,cy:s.y});
   var L=34;
   set("v",{x1:s.x,y1:s.y,x2:s.x+tx*L,y2:s.y+ty*L});
   set("a",{x1:s.x,y1:s.y,x2:s.x+nx*26,y2:s.y+ny*26});
  },
  read:function(s,c){
   if(s.mode==="bridge"){
    var mg=s.m*10, N=mg-s.m*c.v*c.v/c.R;
    return [["时间",s.t.toFixed(2)+" s"],["速度",c.v.toFixed(1)+" m/s"],["支持力 N",Math.round(N)+" N"],["状态",N<mg?"失重":"—"]];
   }
   return [["时间",s.t.toFixed(2)+" s"],["速度",c.v.toFixed(2)+" m/s"],["半径",c.R+" m"],["向心加速度",(c.v*c.v/c.R).toFixed(1)+" m/s²"]];
  }
 };

 /* ---------- 6. 简谐运动 ---------- */
 MODELS.shm={
  dur:function(c){return c.T*2;},
  draw:function(c){
   var h='';
   h+='<line x1="30" y1="74" x2="30" y2="122" stroke="var(--fg)" stroke-width="2.4"/>';
   h+='<line x1="26" y1="118" x2="210" y2="118" stroke="var(--muted)" stroke-width="2"/>';
   h+='<path data-k="spr" fill="none" stroke="var(--primary)" stroke-width="2" stroke-linejoin="round"/>';
   h+='<rect data-k="blk" x="0" y="0" width="34" height="30" rx="3" fill="var(--primary)"/>';
   h+='<line x1="30" y1="150" x2="230" y2="150" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>';
   h+='<text x="118" y="166" class="kl" fill="var(--muted)">O</text>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2" marker-end="url(#ar-o)"/>';
   h+='<line x1="238" y1="120" x2="338" y2="120" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>';
   h+='<line x1="238" y1="54" x2="238" y2="150" stroke="var(--muted)" stroke-width="1"/>';
   h+='<polyline data-k="trace" fill="none" stroke="var(--accent)" stroke-width="1.6"/>';
   h+='<circle data-k="dot" r="4" fill="var(--err)"/>';
   h+='<text x="252" y="44" class="kl" fill="var(--muted)">x–t 图像</text>';
   h+='<text x="30" y="196" class="kl" fill="var(--fg)">x = A sin(ωt)，A='+c.A+' m，T='+c.T+' s</text>';
   return h;
  },
  step:function(t,c){
   var w=2*Math.PI/c.T, x=c.A*Math.sin(w*t), v=c.A*w*Math.cos(w*t), a=-w*w*x;
   return {t:t,x:x,v:v,a:a,w:w};
  },
  pose:function(s,c,set){
   var X=122+s.x/c.A*46;
   var xEnd=X-17, span=Math.max(12,xEnd-38), sd="M30 103 L34 103";
   for(var si=0;si<10;si++){
    var sx=34+span*(si+0.5)/10, sy=103+(si%2===0?-8:8);
    sd+=" L"+sx.toFixed(1)+" "+sy;
   }
   sd+=" L"+(xEnd-4).toFixed(1)+" 103 L"+xEnd.toFixed(1)+" 103";
   set("spr",{d:sd});
   set("blk",{x:X-17,y:88});
   var k=70;
   set("v",{x1:X,y1:78,x2:X+s.v*k,y2:78,opacity:Math.abs(s.v)>0.02?1:0});
   var pts=[],i,tt;
   for(i=0;i<=56;i++){tt=s.t*i/56;pts.push((238+tt/(c.T*2)*100).toFixed(1)+","+(120-c.A*Math.sin(2*Math.PI/c.T*tt)/c.A*46).toFixed(1));}
   set("trace",{points:pts.join(" ")});
   set("dot",{cx:238+s.t/(c.T*2)*100,cy:120-s.x/c.A*46});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["位移 x",s.x.toFixed(3)+" m"],["速度 v",s.v.toFixed(2)+" m/s"],["加速度",s.a.toFixed(1)+" m/s²"]];}
 };

 /* ---------- 7. 机械波 ---------- */
 MODELS.wave={
  dur:function(c){return c.T*2;},
  draw:function(c){
   var h='';
   h+='<line x1="26" y1="112" x2="340" y2="112" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4 3"/>';
   h+='<path data-k="w" fill="none" stroke="var(--primary)" stroke-width="2.2"/>';
   h+='<line data-k="pp" x1="238" y1="112" x2="238" y2="70" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="3 2"/>';
   h+='<circle data-k="p" r="5" fill="var(--err)"/>';
   h+='<text x="244" y="86" class="kl" fill="var(--err)">P</text>';
   h+='<line x1="292" y1="40" x2="330" y2="40" stroke="#b45309" stroke-width="2" marker-end="url(#ar-y)"/>';
   h+='<text x="252" y="32" class="kl" fill="#b45309">传播方向</text>';
   h+='<text x="26" y="204" class="kl" fill="var(--fg)">λ='+c.lam+' m · T='+c.T+' s · v=λ/T</text>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">质点只在平衡位置上下振动</text>';
   return h;
  },
  step:function(t,c){
   var A=38, lam=c.lam, T=c.T;
   return {t:t,A:A,lam:lam,T:T,v:lam/T,ph:2*Math.PI*t/T,P:238};
  },
  pose:function(s,c,set){
   var pts=[],i,x,xx,yy;
   for(i=0;i<=72;i++){
    xx=26+(340-26)*i/72;
    var u=(xx-26)/314*2*Math.PI*2;
    yy=112-s.A*Math.sin(u-s.ph);
    pts.push(xx.toFixed(1)+","+yy.toFixed(1));
   }
   set("w",{d:"M"+pts.join(" L")});
   var px=238;
   var u=(px-26)/314*2*Math.PI*2;
   var py=112-s.A*Math.sin(u-s.ph);
   set("p",{cx:px,cy:py});
   set("pp",{x1:px,y1:112,x2:px,y2:py});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["波速 v",(s.lam/s.T).toFixed(1)+" m/s"],["周期 T",s.T+" s"],["传播距离",(s.v*s.t).toFixed(2)+" m"]];}
 };

 /* ---------- 8. 导体棒切割磁感线 ---------- */
 MODELS.rod={
  dur:function(c){return 2.6;},
  draw:function(c){
   var h='';
   h+='<line x1="40" y1="76" x2="330" y2="76" stroke="var(--muted)" stroke-width="2"/>';
   h+='<line x1="40" y1="164" x2="330" y2="164" stroke="var(--muted)" stroke-width="2"/>';
   h+='<line x1="40" y1="76" x2="40" y2="104" stroke="var(--muted)" stroke-width="2"/>';
   h+='<line x1="40" y1="136" x2="40" y2="164" stroke="var(--muted)" stroke-width="2"/>';
   h+='<rect x="32" y="104" width="16" height="32" fill="var(--card)" stroke="var(--muted)" stroke-width="2"/>';
   h+='<text x="13" y="124" class="kl" fill="var(--muted)">R</text>';
   h+='<text x="58" y="52" class="kl" fill="var(--muted)">× 磁场 B='+c.B+' T 垂直纸面向里</text>';
   for(var i=0;i<7;i++){h+='<text x="'+(70+i*36)+'" y="124" class="kl" fill="var(--muted)" opacity=".6">×</text>';}
   h+='<line data-k="rod" stroke="#b45309" stroke-width="4"/>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="F" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<text x="40" y="196" class="kl" fill="var(--fg)">E=BLv　I=E/R　F安=BIL</text>';
   h+='<text x="40" y="30" class="kl" fill="var(--muted)">导体棒匀速右移，切割磁感线</text>';
   return h;
  },
  step:function(t,c){
   var x=0.2+c.v*t, E=c.B*c.L*c.v, I=E/c.R, F=c.B*I*c.L;
   return {t:t,x:x,E:E,I:I,F:F,v:c.v};
  },
  pose:function(s,c,set){
   var X=50+Math.min((s.x-0.2)/5.2,1)*266;
   set("rod",{x1:X,y1:74,x2:X,y2:166});
   set("v",{x1:X+2,y1:118,x2:X+34,y2:118});
   set("F",{x1:X-2,y1:100,x2:X-30,y2:100});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["位移",s.x.toFixed(2)+" m"],["电动势",s.E.toFixed(2)+" V"],["安培力",s.F.toFixed(2)+" N"]];}
 };

 /* ---------- 9. 带电粒子在平行板间偏转 ---------- */
 MODELS.efield={
  dur:function(c){return 2.4;},
  draw:function(c){
   var h='';
   h+='<line x1="60" y1="66" x2="270" y2="66" stroke="#c02643" stroke-width="3"/>';
   h+='<line x1="60" y1="146" x2="270" y2="146" stroke="var(--primary)" stroke-width="3"/>';
   h+='<text x="66" y="58" class="kl" fill="#c02643">+ + + + +</text>';
   h+='<text x="66" y="164" class="kl" fill="var(--primary)">− − − − −</text>';
   h+='<line x1="60" y1="106" x2="270" y2="106" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4 3"/>';
   h+='<path data-k="tr" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="5 3"/>';
   h+='<circle data-k="e" r="5" fill="var(--err)"/>';
   h+='<line x1="282" y1="50" x2="282" y2="162" stroke="var(--muted)" stroke-width="2"/>';
   h+='<text x="40" y="196" class="kl" fill="var(--fg)">垂直进入偏转电场：水平匀速 + 竖直匀加速</text>';
   h+='<text x="40" y="30" class="kl" fill="var(--muted)">板长 '+(c.L*100).toFixed(0)+' cm，间距 '+(c.d*100).toFixed(0)+' cm，U₂='+c.U2+' V</text>';
   return h;
  },
  step:function(t,c){
   var v0=Math.sqrt(2*c.U1*c.q/c.m)||1.3e7;
   var a=c.q*c.U2/(c.m*c.d);
   var t1=c.L/v0;
   var tpAll=t/2.4*t1*1.45, tp=Math.min(tpAll,t1);
   var y=0.5*a*tp*tp;
   return {t:t,tp:tpAll,v0:v0,a:a,t1:t1,y:y,x:v0*tpAll,xm:v0*tpAll/c.L};
  },
  pose:function(s,c,set){
   var X=70+Math.min(s.xm,1.12)*196;
   var Y=106-Math.min(s.y/(c.d*0.5),1)*38;
   set("e",{cx:X,cy:Y});
   var pts=[],i,tt,tp,yy,xx;
   for(i=0;i<=40;i++){
    tt=s.t*i/40;
    tp=tt/2.4*s.t1*1.45;
    xx=70+Math.min(s.v0*tp/c.L,1.12)*196;
    yy=106-Math.min(0.5*s.a*tp*tp/(c.d*0.5),1)*38;
    pts.push(xx.toFixed(1)+","+yy.toFixed(1));
   }
   set("tr",{d:"M"+pts.join(" L")});
  },
  read:function(s,c){return [["物理时间",(s.tp*1e9).toFixed(1)+" ns"],["水平位移",(s.x*100).toFixed(2)+" cm"],["竖直偏移",(s.y*1000).toFixed(2)+" mm"],["加速度",(s.a/1e15).toFixed(1)+"×10¹⁵ m/s²"]];}
 };

 /* ---------- 10. 电梯超重与失重 ---------- */
 MODELS.lift={
  dur:function(c){return 2.4;},
  draw:function(c){
   var h='';
   h+='<rect x="96" y="52" width="150" height="130" rx="8" fill="none" stroke="var(--primary)" stroke-width="2"/>';
   h+='<line x1="110" y1="168" x2="232" y2="168" stroke="var(--muted)" stroke-width="2"/>';
   h+='<g data-k="man"><circle cx="171" cy="104" r="11" fill="var(--muted)"/><rect x="158" y="117" width="26" height="34" rx="5" fill="var(--muted)"/></g>';
   h+='<line data-k="a" x1="222" y1="90" x2="222" y2="132" stroke="#c02643" stroke-width="2.4" marker-end="url(#ar-r)"/>';
   h+='<line data-k="N" x1="158" y1="166" x2="158" y2="138" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="G" x1="184" y1="118" x2="184" y2="156" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<text x="230" y="112" class="kl" fill="#c02643">a</text>';
   h+='<text x="140" y="136" class="kl" fill="#15803d">N</text>';
   h+='<text x="190" y="152" class="kl" fill="#c02643">G</text>';
   var dirTxt=c.a>0?"向下加速":(c.a<0?"向上加速":"匀速/静止");
   var stTxt=c.a>0?"失重（N < G）":(c.a<0?"超重（N > G）":"平衡（N = G）");
   h+='<text x="252" y="100" class="kl" fill="var(--err)">a='+Math.abs(c.a)+' m/s²</text>';
   h+='<text x="252" y="120" class="kl" fill="var(--muted)">'+dirTxt+'</text>';
   h+='<text x="40" y="200" class="kl" fill="var(--fg)">N = m(g−a) → '+stTxt+'</text>';
   return h;
  },
  step:function(t,c){return {t:t,y:Math.sin(t*2)*c.a*2};},
  pose:function(s,c,set){
   set("a",{y1:c.a<0?132:90,y2:c.a<0?90:132,opacity:c.a===0?0:1});
   set("N",{y2:c.a<0?126:(c.a>0?146:134)});
  },
  read:function(s,c){var N=c.m*(10-c.a);var st=c.a>0?"失重":(c.a<0?"超重":"平衡");return [["时间",s.t.toFixed(2)+" s"],["加速度",(c.a>0?"↓ ":"↑ ")+Math.abs(c.a)+" m/s²"],["支持力 N",Math.round(N)+" N"],["状态",st]];}
 };

 /* ---------- 11. 汽车恒定功率启动 ---------- */
 MODELS.car={
  dur:function(c){return 3.2;},
  draw:function(c){
   var h='';
   h+='<line x1="30" y1="168" x2="340" y2="168" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<g data-k="car"><rect x="-22" y="-14" width="44" height="16" rx="4" fill="var(--primary)"/><circle cx="-10" cy="4" r="5" fill="var(--fg)"/><circle cx="10" cy="4" r="5" fill="var(--fg)"/></g>';
   h+='<line data-k="F" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="f" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<polyline data-k="vt" fill="none" stroke="var(--accent)" stroke-width="1.8"/>';
   h+='<line x1="246" y1="120" x2="336" y2="120" stroke="var(--muted)" stroke-width="1"/>';
   h+='<line x1="246" y1="56" x2="246" y2="120" stroke="var(--muted)" stroke-width="1"/>';
   h+='<text x="256" y="46" class="kl" fill="var(--muted)">v–t</text>';
   h+='<text x="30" y="200" class="kl" fill="var(--fg)">P 恒定：v 增大 → F=P/v 减小 → a 减小</text>';
   return h;
  },
  step:function(t,c){
   var vmax=c.P/c.f, tao=c.m*vmax/c.P;
   var v=vmax*(1-Math.exp(-t/tao)), F=c.P/Math.max(v,1), a=(F-c.f)/c.m;
   return {t:t,v:v,a:a,F:F,vmax:vmax,tao:tao};
  },
  pose:function(s,c,set){
   var X=58+Math.min(s.v/s.vmax,1)*74;
   set("car",{transform:"translate("+X.toFixed(1)+",158)"});
   set("F",{x1:X+22,y1:150,x2:X+22+Math.min(s.F/900,44),y2:150});
   set("f",{x1:X-22,y1:150,x2:X-22-18,y2:150});
   var pts=[],i,tt,vv;
   for(i=0;i<=40;i++){
    tt=s.t*i/40;
    vv=s.vmax*(1-Math.exp(-tt/s.tao));
    pts.push((246+tt/3.2*88).toFixed(1)+","+(120-vv/s.vmax*62).toFixed(1));
   }
   set("vt",{points:pts.join(" ")});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["速度",s.v.toFixed(1)+" m/s"],["牵引力",Math.round(s.F)+" N"],["加速度",s.a.toFixed(1)+" m/s²"]];}
 };

 /* ---------- 12. 滑轮连接体 ---------- */
 MODELS.pulley={
  dur:function(c){return 2.6;},
  draw:function(c){
   var h='';
   if(c.ang){
    var rad=c.ang*Math.PI/180,x0=38,y0=192,len=168;
    var x1=x0+len*Math.cos(rad),y1=y0-len*Math.sin(rad);
    h+='<polygon points="'+x0+','+y0+' '+(x1+26).toFixed(0)+','+y0+' '+x1.toFixed(0)+','+y1.toFixed(0)+'" fill="var(--card)" stroke="var(--muted)" stroke-width="1.3"/>';
    h+='<text x="'+(x0+len*Math.cos(rad)-16).toFixed(0)+'" y="'+(y0-6)+'" class="kl" fill="var(--muted)">'+c.ang+'°</text>';
    h+='<circle cx="'+(x1+16).toFixed(0)+'" cy="'+(y1-4).toFixed(0)+'" r="12" fill="none" stroke="var(--muted)" stroke-width="2"/>';
    h+='<line data-k="r1" stroke="var(--muted)" stroke-width="1.4"/>';
    h+='<line data-k="r2" stroke="var(--muted)" stroke-width="1.4"/>';
    h+='<g data-k="A"><rect x="-12" y="-9" width="24" height="18" rx="3" fill="var(--primary)"/></g>';
    h+='<g data-k="B"><rect x="-14" y="-14" width="28" height="28" rx="3" fill="#15803d"/></g>';
    h+='<text x="16" y="28" class="kl" fill="var(--muted)">A='+c.m1+' kg 在斜面 · B='+c.m2+' kg 悬挂</text>';
   }else{
    h+='<line x1="30" y1="150" x2="270" y2="150" stroke="var(--muted)" stroke-width="1.4"/>';
    h+='<circle cx="286" cy="150" r="12" fill="none" stroke="var(--muted)" stroke-width="2"/>';
    h+='<line data-k="r1" stroke="var(--muted)" stroke-width="1.4"/>';
    h+='<line data-k="r2" stroke="var(--muted)" stroke-width="1.4"/>';
    h+='<g data-k="A"><rect x="-13" y="-16" width="26" height="16" rx="3" fill="var(--primary)"/></g>';
    h+='<g data-k="B"><rect x="-14" y="-14" width="28" height="28" rx="3" fill="#15803d"/></g>';
    h+='<text x="16" y="28" class="kl" fill="var(--muted)">A='+c.m1+' kg 在桌面 · B='+c.m2+' kg 悬挂</text>';
   }
   h+='<text x="16" y="212" class="kl" fill="var(--fg)">同一根绳：a 相同，T 处处相等</text>';
   return h;
  },
  step:function(t,c){
   var rad=c.ang*Math.PI/180;
   var a=(c.m2*10-c.m1*10*Math.sin(rad))/(c.m1+c.m2);
   var L=c.ang?3.6:3.0;
   var absA=Math.max(0.05,Math.abs(a));
   var tm=Math.sqrt(2*L/absA);
   var tp=Math.min(t/2.6*tm*1.05,tm);
   var s=Math.abs(a)<0.02?0:0.5*a*tp*tp;
   return {t:tp,s:s,a:a,v:a*tp,T:c.m2*(10-a),L:L};
  },
  pose:function(s,c,set){
   var u=Math.max(0,Math.min(0.5+s.s/(s.L*1.8),1));
   if(s.a>=0) u=Math.min(Math.max(0,s.s/s.L),1);
   if(c.ang){
    var rad=c.ang*Math.PI/180,x0=38,y0=192,len=168;
    var bx=x0+len*u*Math.cos(rad),by=y0-len*u*Math.sin(rad)-10;
    set("A",{transform:"translate("+bx.toFixed(1)+","+by.toFixed(1)+") rotate("+(-c.ang)+")"});
    var px=x0+len*Math.cos(rad)+16,py=y0-len*Math.sin(rad)-4;
    var byy=py+22+u*82;
    set("B",{transform:"translate("+(px+12).toFixed(1)+","+byy.toFixed(1)+")"});
    set("r1",{x1:bx,y1:by,x2:px-12*Math.sin(rad),y2:py-12*Math.cos(rad)});
    set("r2",{x1:px+12,y1:py,x2:px+12,y2:byy-14});
   }else{
    var ax=44+u*210;
    set("A",{transform:"translate("+ax.toFixed(1)+",142)"});
    var bx2=302,by2=162+u*62;
    set("B",{transform:"translate("+bx2+","+by2.toFixed(1)+")"});
    set("r1",{x1:ax+13,y1:140,x2:286,y2:138});
    set("r2",{x1:298,y1:150,x2:302,y2:by2-14});
   }
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["加速度",s.a.toFixed(1)+" m/s²"],["速度",s.v.toFixed(2)+" m/s"],["绳张力 T",s.T.toFixed(1)+" N"]];}
 };

 /* ---------- 13. 闭合电路动态 / 故障 / 电表改装 ---------- */
 MODELS.circuit={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   if(c.mode==="meter"){
    h+='<line x1="48" y1="88" x2="112" y2="88" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<circle cx="136" cy="88" r="22" fill="var(--card)" stroke="var(--primary)" stroke-width="2"/>';
    h+='<text x="136" y="94" text-anchor="middle" class="kl" fill="var(--primary)">G</text>';
    h+='<line x1="158" y1="88" x2="206" y2="88" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<rect x="206" y="74" width="60" height="28" rx="4" fill="var(--card)" stroke="var(--warn)" stroke-width="2"/>';
    h+='<text x="236" y="93" text-anchor="middle" class="kl" fill="var(--warn)">R</text>';
    h+='<line x1="266" y1="88" x2="314" y2="88" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<circle cx="48" cy="88" r="3.5" fill="var(--fg)"/><circle cx="314" cy="88" r="3.5" fill="var(--fg)"/>';
    h+='<path d="M60 130 q18 -10 36 0" fill="none" stroke="var(--accent)" stroke-width="2" marker-end="url(#ar-y)"/>';
    h+='<text x="60" y="150" class="kl" fill="var(--muted)">通满偏电流 Ig 时，表头电压 Ug=IgRg</text>';
    h+='<text x="60" y="172" class="kl" fill="var(--fg)">串联分压：R = U/Ig − Rg</text>';
    h+='<text x="60" y="196" class="kl" fill="var(--primary)">R = 3/0.001 − 100 = 2900 Ω</text>';
    return h;
   }
   if(c.mode==="fault"){
    h+='<line x1="66" y1="62" x2="110" y2="62" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<circle cx="124" cy="62" r="14" fill="var(--card)" stroke="var(--err)" stroke-width="2"/><text x="124" y="67" text-anchor="middle" class="kl" fill="var(--err)">L1</text>';
    h+='<line x1="138" y1="62" x2="212" y2="62" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<circle data-k="l2" cx="226" cy="62" r="14" fill="var(--card)" stroke="var(--err)" stroke-width="2"/><text x="226" y="67" text-anchor="middle" class="kl" fill="var(--err)">L2</text>';
    h+='<line data-k="cut" x1="218" y1="50" x2="234" y2="74" stroke="var(--err)" stroke-width="2.4"/>';
    h+='<line x1="240" y1="62" x2="298" y2="62" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<line x1="298" y1="62" x2="298" y2="160" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<line x1="66" y1="160" x2="298" y2="160" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<line x1="66" y1="62" x2="66" y2="100" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<line x1="52" y1="100" x2="80" y2="100" stroke="var(--primary)" stroke-width="2.6"/><line x1="58" y1="112" x2="74" y2="112" stroke="var(--fg)" stroke-width="3.2"/>';
    h+='<line x1="66" y1="112" x2="66" y2="160" stroke="var(--muted)" stroke-width="1.8"/>';
    h+='<circle cx="182" cy="62" r="3" fill="var(--fg)"/><circle cx="270" cy="62" r="3" fill="var(--fg)"/>';
    h+='<line x1="182" y1="62" x2="182" y2="114" stroke="var(--primary)" stroke-width="1.6"/>';
    h+='<line x1="270" y1="62" x2="270" y2="114" stroke="var(--primary)" stroke-width="1.6"/>';
    h+='<line x1="182" y1="114" x2="210" y2="114" stroke="var(--primary)" stroke-width="1.6"/>';
    h+='<line x1="242" y1="114" x2="270" y2="114" stroke="var(--primary)" stroke-width="1.6"/>';
    h+='<circle cx="226" cy="114" r="16" fill="var(--card)" stroke="var(--primary)" stroke-width="2"/><text x="226" y="119" text-anchor="middle" class="kl" fill="var(--primary)">V</text>';
    h+='<text x="16" y="192" class="kl" fill="var(--err)">→ L2 断路：电压表经 L1 串入，示数近电源电压</text>';
    return h;
   }
   h+='<line x1="68" y1="64" x2="132" y2="64" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<rect x="132" y="56" width="52" height="16" rx="2" fill="var(--card)" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<text x="158" y="68" text-anchor="middle" class="kl" fill="var(--muted)">R₁</text>';
   h+='<line x1="184" y1="64" x2="276" y2="64" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<line x1="276" y1="64" x2="276" y2="88" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<rect x="268" y="88" width="16" height="50" rx="2" fill="var(--card)" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<text x="291" y="96" class="kl" fill="var(--muted)">R₂</text>';
   h+='<line data-k="slideWire" x1="254" y1="112" x2="254" y2="168" stroke="var(--err)" stroke-width="1.8"/>';
   h+='<polygon data-k="slide" points="0,0" fill="var(--err)"/>';
   h+='<line x1="68" y1="168" x2="166" y2="168" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<circle cx="180" cy="168" r="14" fill="var(--card)" stroke="var(--primary)" stroke-width="2"/><text x="180" y="173" text-anchor="middle" class="kl" fill="var(--primary)">A</text>';
   h+='<line x1="194" y1="168" x2="256" y2="168" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<line x1="68" y1="64" x2="68" y2="104" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<line x1="54" y1="104" x2="82" y2="104" stroke="var(--primary)" stroke-width="2.6"/><line x1="60" y1="114" x2="76" y2="114" stroke="var(--fg)" stroke-width="3.2"/>';
   h+='<line x1="68" y1="114" x2="68" y2="168" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<text x="48" y="116" text-anchor="end" class="kl" fill="var(--muted)">E,r</text>';
   h+='<circle cx="276" cy="76" r="2.8" fill="var(--fg)"/><circle cx="254" cy="154" r="2.8" fill="var(--fg)"/>';
   h+='<line x1="276" y1="76" x2="322" y2="76" stroke="var(--primary)" stroke-width="1.4"/><line x1="322" y1="76" x2="322" y2="99" stroke="var(--primary)" stroke-width="1.4"/>';
   h+='<circle cx="322" cy="114" r="15" fill="var(--card)" stroke="var(--primary)" stroke-width="2"/><text x="322" y="119" text-anchor="middle" class="kl" fill="var(--primary)">V</text>';
   h+='<line x1="322" y1="129" x2="322" y2="154" stroke="var(--primary)" stroke-width="1.4"/><line x1="322" y1="154" x2="254" y2="154" stroke="var(--primary)" stroke-width="1.4"/>';
   h+='<text data-k="ii" x="68" y="198" class="kl" fill="var(--fg)">I = 0.00 A</text>';
   h+='<text data-k="uu" x="210" y="198" class="kl" fill="var(--fg)">U₂ = 0.00 V</text>';
   h+='<text x="68" y="216" class="kl" fill="var(--muted)">滑片下移：R₂↑ → I↓ → U₂↑</text>';
   return h;
  },
  step:function(t,c){
   if(c.mode!=="dyn") return {t:t};
   var u=0.15+t/3.0*0.7;
   var R2=0.5+7.5*u;
   var I=c.E/(c.r+c.R1+R2);
   var U2=I*R2;
   return {t:t,u:u,R2:R2,I:I,U2:U2,P:c.E*I};
  },
  pose:function(s,c,set){
   if(c.mode!=="dyn") return;
   var y=90+s.u*46;
   set("slideWire",{x1:254,y1:y.toFixed(1),x2:254,y2:168});
   set("slide",{points:(267)+","+y+" "+(259)+","+(y-5)+" "+(259)+","+(y+5)});
   var ii=document.querySelector("[data-k='ii']"),uu=document.querySelector("[data-k='uu']");
   if(ii) ii.textContent="I = "+s.I.toFixed(2)+" A";
   if(uu) uu.textContent="U₂ = "+s.U2.toFixed(2)+" V";
  },
  read:function(s,c){
   if(c.mode==="meter") return [["满偏电流","1 mA"],["表头内阻","100 Ω"],["量程","3 V"],["串联电阻","2900 Ω"]];
   if(c.mode==="fault") return [["故障","L2 断路"],["电压表","有示数"],["电流","几乎为零"],["结论","电压表内阻很大"]];
   return [["R₂",s.R2.toFixed(1)+" Ω"],["电流 I",s.I.toFixed(2)+" A"],["电压 U₂",s.U2.toFixed(2)+" V"],["总功率",s.P.toFixed(1)+" W"]];
  }
 };

 /* ---------- 14. 光的折射与全反射 ---------- */
 MODELS.refraction={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<line x1="20" y1="130" x2="340" y2="130" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="180" y1="30" x2="180" y2="210" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4 3"/>';
   h+='<text x="24" y="122" class="kl" fill="var(--muted)">空气</text>';
   h+='<text x="24" y="150" class="kl" fill="var(--primary)">玻璃 n='+c.n+'</text>';
   h+='<line data-k="in" stroke="#b45309" stroke-width="2.2" marker-end="url(#ar-y)"/>';
   h+='<line data-k="ref" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="refl" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="5 4"/>';
   h+='<circle cx="180" cy="130" r="4" fill="var(--fg)"/>';
   h+='<text data-k="ang" x="196" y="60" class="kl" fill="#b45309">i = 0°</text>';
   h+='<text x="20" y="26" class="kl" fill="var(--muted)">入射角连续增大，观察折射角变化</text>';
   return h;
  },
  step:function(t,c){
   var iMax=c.i0*Math.PI/180;
   var i=0.08+(t/3.0)*iMax*1.05;
   if(i>iMax) i=iMax;
   var si=Math.sin(i);
   var C=Math.asin(1/c.n);
   var total=!!c.out&&si*c.n>=1;
   var r=total?0:Math.asin(Math.min(1,c.out?(si*c.n):(si/c.n)));
   return {t:t,i:i*180/Math.PI,r:r*180/Math.PI,C:C*180/Math.PI,total:total,iR:i,rR:r};
  },
  pose:function(s,c,set){
   var L=82;
   if(c.out){
    var sx2=180-L*Math.sin(s.iR),sy2=130+L*Math.cos(s.iR);
    var ex2=180+L*Math.sin(s.rR),ey2=130-L*Math.cos(s.rR);
    set("in",{x1:sx2,y1:sy2,x2:180-8*Math.sin(s.iR),y2:130+8*Math.cos(s.iR)});
    if(s.total){set("ref",{opacity:0,x1:180,y1:130,x2:180,y2:130});}
    else{set("ref",{opacity:1,x1:180+8*Math.sin(s.rR),y1:130-8*Math.cos(s.rR),x2:ex2,y2:ey2});}
    set("refl",{x1:180+6*Math.sin(s.iR),y1:130+6*Math.cos(s.iR),x2:180+L*Math.sin(s.iR),y2:130+L*Math.cos(s.iR),opacity:s.total?1:0.55});
   }else{
    var sx=180-L*Math.sin(s.iR),sy=130-L*Math.cos(s.iR);
    var ex=180+L*Math.sin(s.rR),ey=130+L*Math.cos(s.rR);
    set("in",{x1:sx,y1:sy,x2:180-8*Math.sin(s.iR),y2:130-8*Math.cos(s.iR)});
    if(s.total){set("ref",{opacity:0,x1:180,y1:130,x2:180,y2:130});}
    else{set("ref",{opacity:1,x1:180+8*Math.sin(s.rR),y1:130+8*Math.cos(s.rR),x2:ex,y2:ey});}
    set("refl",{x1:180+6*Math.sin(s.iR),y1:130-6*Math.cos(s.iR),x2:180+L*Math.sin(s.iR),y2:130-L*Math.cos(s.iR),opacity:s.total?1:0.5});
   }
   var el=document.querySelector("[data-k='ang']");
   if(el) el.textContent="i = "+s.i.toFixed(0)+"°　r = "+(s.total?"全反射":s.r.toFixed(0)+"°");
  },
  read:function(s,c){return [["入射角 i",s.i.toFixed(0)+"°"],["折射角 r",s.total?"—":s.r.toFixed(0)+"°"],["临界角 C",s.C.toFixed(1)+"°"],["状态",s.total?"全反射":"折射+反射"]];}
 };

 /* ---------- 15. 图像题（v-t / x-t / U-I） ---------- */
 MODELS.graph={
  dur:function(c){return 3.2;},
  draw:function(c){
   var h='';
   h+='<line x1="40" y1="168" x2="336" y2="168" stroke="var(--muted)" stroke-width="1.3"/>';
   h+='<line x1="40" y1="168" x2="40" y2="44" stroke="var(--muted)" stroke-width="1.3"/>';
   if(c.mode==="vt"){
    h+='<polyline data-k="line" fill="none" stroke="var(--primary)" stroke-width="2.2"/>';
    h+='<circle data-k="dot" r="5" fill="var(--err)"/>';
    h+='<line data-k="drop" stroke="var(--err)" stroke-width="1" stroke-dasharray="3 3"/>';
    h+='<text x="300" y="186" class="kl" fill="var(--muted)">t/s</text>';
    h+='<text x="14" y="52" class="kl" fill="var(--muted)">v</text>';
    h+='<text x="40" y="30" class="kl" fill="var(--muted)">0–4 s 匀加速 · 4–6 s 匀速 · 6–8 s 匀减速</text>';
   }else if(c.mode==="xt"){
    h+='<polyline data-k="la" fill="none" stroke="var(--primary)" stroke-width="2"/>';
    h+='<polyline data-k="lb" fill="none" stroke="#15803d" stroke-width="2"/>';
    h+='<circle data-k="da" r="4.5" fill="var(--primary)"/>';
    h+='<circle data-k="db" r="4.5" fill="#15803d"/>';
    h+='<circle data-k="hit" r="5" fill="none" stroke="var(--err)" stroke-width="2"/>';
    h+='<text x="300" y="186" class="kl" fill="var(--muted)">t/s</text>';
    h+='<text x="14" y="52" class="kl" fill="var(--muted)">x/m</text>';
    h+='<text x="40" y="30" class="kl" fill="var(--muted)">A 匀速 · B 减速，交点即相遇</text>';
   }else{
    h+='<g data-k="pts"></g>';
    h+='<line data-k="fit" stroke="var(--err)" stroke-width="1.8" stroke-dasharray="5 3"/>';
    h+='<text x="300" y="186" class="kl" fill="var(--muted)">I/A</text>';
    h+='<text x="14" y="52" class="kl" fill="var(--muted)">U/V</text>';
    h+='<text x="40" y="30" class="kl" fill="var(--muted)">斜率绝对值 = 内阻 r，纵截距 = E</text>';
   }
   return h;
  },
  step:function(t,c){
   var u=t/3.2;
   if(c.mode==="vt"){
    var tp=u*8, v, a, x;
    if(tp<4){v=2*tp;a=2;x=tp*tp;}
    else if(tp<6){v=8;a=0;x=16+8*(tp-4);}
    else{v=8-4*(tp-6);a=-4;x=32+8*(tp-6)-2*(tp-6)*(tp-6);}
    return {t:tp,v:v,a:a,x:x};
   }
   if(c.mode==="xt"){
    var tt=u*6;
    var xa=10*tt, xb=-25+20*tt-tt*tt;
    return {t:tt,xa:xa,xb:xb,d:xb-xa};
   }
   var n=Math.min(6,Math.floor(u*7));
   return {t:u,n:n};
  },
  pose:function(s,c,set){
   if(c.mode==="vt"){
    var X=40+s.t/8*290, Y=168-s.v/8*110;
    var pts=[],i,tt,vv;
    for(i=0;i<=40;i++){tt=s.t*i/40;vv=tt<4?2*tt:(tt<6?8:8-4*(tt-6));pts.push((40+tt/8*290).toFixed(1)+","+(168-vv/8*110).toFixed(1));}
    set("line",{points:pts.join(" ")});
    set("dot",{cx:X,cy:Y});
    set("drop",{x1:X,y1:Y,x2:X,y2:168});
   }else if(c.mode==="xt"){
    var ptsa=[],ptsb=[],i2,tt2;
    for(i2=0;i2<=30;i2++){tt2=s.t*i2/30;ptsa.push((40+tt2/6*290).toFixed(1)+","+(168-(10*tt2+30)/90*110).toFixed(1));ptsb.push((40+tt2/6*290).toFixed(1)+","+(168-(-25+20*tt2-tt2*tt2+30)/90*110).toFixed(1));}
    set("la",{points:ptsa.join(" ")});set("lb",{points:ptsb.join(" ")});
    set("da",{cx:40+s.t/6*290,cy:168-(s.xa+30)/90*110});
    set("db",{cx:40+s.t/6*290,cy:168-(s.xb+30)/90*110});
    var hx=40+5/6*290,hy=168-(50+30)/90*110;
    set("hit",{cx:hx,cy:hy,opacity:s.t>=5?1:0.15});
   }else{
    var g=document.querySelector("[data-k='pts']");
    if(g){
     var html="",k,ii,uu;
     for(k=0;k<s.n;k++){
      ii=0.1+k*0.1;uu=1.5-0.5*ii;
      html+='<circle cx="'+(50+ii/0.7*250).toFixed(1)+'" cy="'+(150-uu/1.6*100).toFixed(1)+'" r="3.6" fill="var(--primary)"/>';
     }
     g.innerHTML=html;
    }
    set("fit",{x1:50,y1:150-1.5/1.6*100,x2:50+0.65/0.7*250,y2:150-1.175/1.6*100});
   }
  },
  read:function(s,c){
   if(c.mode==="vt") return [["时间",s.t.toFixed(1)+" s"],["速度",s.v.toFixed(1)+" m/s"],["加速度",s.a.toFixed(0)+" m/s²"],["位移",s.x.toFixed(0)+" m"]];
   if(c.mode==="xt") return [["时间",s.t.toFixed(1)+" s"],["A 位置",s.xa.toFixed(0)+" m"],["B 位置",s.xb.toFixed(1)+" m"],["间距",s.d.toFixed(1)+" m"]];
   return [["电动势 E","1.5 V"],["内阻 r","0.5 Ω"],["数据点",s.n+" 组"],["短路电流","3.0 A"]];
  }
 };

 /* ---------- 16. 电容器动态 ---------- */
 MODELS.capacitor={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<line data-k="L" x1="120" y1="60" x2="120" y2="160" stroke="var(--primary)" stroke-width="4"/>';
   h+='<line data-k="R" x1="150" y1="60" x2="150" y2="160" stroke="var(--primary)" stroke-width="4"/>';
   h+='<text x="96" y="54" class="kl" fill="var(--primary)">+</text>';
   h+='<text data-k="d" x="150" y="180" class="kl" fill="var(--muted)">d</text>';
   h+='<line x1="120" y1="190" x2="120" y2="210" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="150" y1="190" x2="150" y2="210" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="60" y1="210" x2="120" y2="210" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="150" y1="210" x2="250" y2="210" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="70" y1="204" x2="70" y2="216" stroke="var(--primary)" stroke-width="2.8"/>';
   h+='<line x1="58" y1="208" x2="58" y2="212" stroke="var(--muted)" stroke-width="2.4"/>';
      h+='<text x="222" y="72" class="kl" fill="var(--muted)">S 闭合</text>';
   h+='<text x="222" y="90" class="kl" fill="var(--muted)">U 恒定</text>';
   h+='<g data-k="ef"></g>';
   h+='<text data-k="e" x="222" y="128" class="kl" fill="var(--err)">E ↓</text>';
   h+='<text data-k="q" x="222" y="148" class="kl" fill="var(--primary)">Q ↓</text>';
   return h;
  },
  step:function(t,c){
   var u=t/3.0, d=c.d0+(c.d1-c.d0)*u;
   var C=1/d, Q=C*c.U, E=c.U/d;
   return {t:t,d:d,C:C,Q:Q,E:E,Cn:C/(1/c.d0),Qn:Q/(c.U/c.d0),En:E/(c.U/c.d0)};
  },
  pose:function(s,c,set){
   var x2=120+s.d*900;
   set("R",{x1:x2,y1:60,x2:x2,y2:160});
   set("d",{x:x2+4,y:180});
   var ef=document.querySelector("[data-k='ef']");
   if(ef){var eh="";for(var ei=0;ei<5;ei++){var ey=72+ei*22;eh+='<line x1="122" y1="'+ey+'" x2="'+x2+'" y2="'+ey+'" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 4" opacity=".55"/>';}ef.innerHTML=eh;}
   set("e",{});set("q",{});
   var e=document.querySelector("[data-k='e']"),q=document.querySelector("[data-k='q']");
   if(e) e.textContent="E = U/d → 变小";
   if(q) q.textContent="Q = CU → 变小";
  },
  read:function(s,c){return [["板间距 d",(s.d*100).toFixed(1)+" cm"],["电容 C",s.Cn.toFixed(2)+" C₀"],["电荷量 Q",s.Qn.toFixed(2)+" Q₀"],["场强 E",s.En.toFixed(2)+" E₀"]];}
 };

 /* ---------- 17. 洛伦兹力圆周 ---------- */
 MODELS.lorentz={
  dur:function(c){return 2.8;},
  draw:function(c){
   var h='';
   h+='<rect x="46" y="40" width="270" height="170" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.4"/>';
   for(var i=0;i<5;i++)for(var j=0;j<3;j++){h+='<text x="'+(66+i*52)+'" y="'+(70+j*56)+'" class="kl" fill="var(--muted)" opacity=".55">×</text>';}
   h+='<circle data-k="r1" cx="70" cy="0" r="0" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="5 4"/>';
   h+='<circle data-k="r2" cx="70" cy="0" r="0" fill="none" stroke="var(--warn)" stroke-width="1.2" stroke-dasharray="5 4"/>';
   h+='<circle data-k="p" r="6" fill="var(--err)"/>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.2" marker-end="url(#ar-o)"/>';
   h+='<line data-k="f" stroke="#c02643" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<text x="46" y="228" class="kl" fill="var(--fg)">r = mv/(qB)：v 变 2 倍 → r 变 2 倍，T 不变</text>';
   h+='<text x="240" y="30" class="kl" fill="var(--muted)">B 垂直纸面向里</text>';
   return h;
  },
  step:function(t,c){
   var u=t/2.8;
   var big=u>0.52;
   var v=big?c.v*2:c.v;
   var r=(1.67e-27*v)/(1.6e-19*c.B);
   var rpx=Math.max(14,Math.min(44,r*520));
   var th=big?((u-0.52)/0.48)*Math.PI:(u/0.52)*Math.PI;
   var cy=120-rpx;
   var x=70+rpx*Math.sin(th), y=cy+rpx*Math.cos(th);
   return {t:t,v:v,r:r,rpx:rpx,th:th,x:x,y:y,cy:cy,big:big,T:2*Math.PI*1.67e-27/(1.6e-19*c.B)};
  },
  pose:function(s,c,set){
   var r0=Math.max(14,Math.min(44,(1.67e-27*c.v)/(1.6e-19*c.B)*520));
   set("r1",{cx:70,cy:120-r0,r:r0,opacity:s.big?0.3:0.8});
   set("r2",{cx:70,cy:120-r0*2,r:r0*2,opacity:s.big?0.8:0.25});
   set("p",{cx:s.x,cy:s.y});
   var tx=Math.cos(s.th),ty=-Math.sin(s.th);
   set("v",{x1:s.x,y1:s.y,x2:s.x+tx*26,y2:s.y+ty*26});
   var nx=(70-s.x)/s.rpx,ny=(s.cy-s.y)/s.rpx;
   set("f",{x1:s.x,y1:s.y,x2:s.x+nx*24,y2:s.y+ny*24});
  },
  read:function(s,c){return [["速度 v",(s.v/1e6).toFixed(1)+"×10⁶ m/s"],["半径 r",(s.r*100).toFixed(1)+" cm"],["周期 T",(s.T*1e9).toFixed(1)+" ns"],["阶段",s.big?"v 加倍":"v 原速"]];}
 };

 /* ---------- 18. 氢原子能级 ---------- */
 MODELS.levels={
  dur:function(c){return 2.4;},
  draw:function(c){
   var h='';
   var ys=[172,94,66,50];
   for(var i=0;i<4;i++){
    h+='<line x1="60" y1="'+ys[i]+'" x2="230" y2="'+ys[i]+'" stroke="var(--primary)" stroke-width="2"/>';
    h+='<text x="238" y="'+(ys[i]+4)+'" class="kl" fill="var(--primary)">n='+(i+1)+'</text>';
   }
   h+='<text x="60" y="190" class="kl" fill="var(--muted)">−13.6 eV</text>';
   h+='<text x="160" y="90" class="kl" fill="var(--muted)">−3.40 eV</text>';
   h+='<text x="160" y="62" class="kl" fill="var(--muted)">−1.51 eV</text>';
   h+='<circle data-k="e" r="5.5" fill="var(--err)"/>';
   h+='<line data-k="jump" stroke="var(--err)" stroke-width="1.8" stroke-dasharray="4 3"/>';
   h+='<path data-k="ph" fill="none" stroke="var(--accent)" stroke-width="2"/>';
   h+='<text x="46" y="30" class="kl" fill="var(--muted)">n=3 → n=2 跃迁，放出一个光子</text>';
   h+='<text x="46" y="216" class="kl" fill="var(--fg)">ΔE = E₃ − E₂ = 1.89 eV</text>';
   return h;
  },
  step:function(t,c){
   var u=Math.min(t/1.2,1);
   var y=66+(94-66)*u;
   return {t:t,y:y,u:u,E:1.89,nu:4.57e14,lam:656};
  },
  pose:function(s,c,set){
   set("e",{cx:120,cy:s.y});
   set("jump",{x1:120,y1:66,x2:120,y2:Math.max(s.y,68)});
   var ph="";
   if(s.u>=1){
    var p=((s.t-1.2)%1.2)/1.2;
    var x0=150+p*90;
    for(var i=0;i<4;i++){
     ph+=(i?" L":"M")+(x0+i*14)+" 80 q7 -9 14 0";
    }
   }
   set("ph",{d:ph||"M0 0"});
  },
  read:function(s,c){return [["跃迁","n=3 → n=2"],["能量差","1.89 eV"],["光子频率","4.57×10¹⁴ Hz"],["波长","656 nm"]];}
 };

 /* ---------- 19. 半衰期 ---------- */
 MODELS.decay={
  dur:function(c){return 3.2;},
  draw:function(c){
   var h='';
   h+='<line x1="46" y1="172" x2="330" y2="172" stroke="var(--muted)" stroke-width="1.3"/>';
   h+='<line x1="46" y1="172" x2="46" y2="44" stroke="var(--muted)" stroke-width="1.3"/>';
   h+='<path data-k="curve" fill="none" stroke="var(--primary)" stroke-width="2.2"/>';
   h+='<circle data-k="dot" r="5" fill="var(--err)"/>';
   h+='<line data-k="drop" stroke="var(--err)" stroke-width="1" stroke-dasharray="3 3"/>';
   for(var i=1;i<=3;i++){
    var xx=46+i*5/15*280;
    h+='<line x1="'+xx.toFixed(1)+'" y1="44" x2="'+xx.toFixed(1)+'" y2="172" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 4" opacity=".6"/>';
    h+='<text x="'+(xx-8).toFixed(1)+'" y="186" class="kl" fill="var(--muted)">'+i+'T</text>';
   }
   h+='<text x="300" y="190" class="kl" fill="var(--muted)">t/天</text>';
   h+='<text x="16" y="50" class="kl" fill="var(--muted)">m/g</text>';
   h+='<text x="46" y="30" class="kl" fill="var(--muted)">每过一个半衰期，剩余质量减半</text>';
   return h;
  },
  step:function(t,c){
   var tt=t/3.2*15;
   var m=c.m0*Math.pow(0.5,tt/c.T);
   return {t:tt,m:m,n:tt/c.T};
  },
  pose:function(s,c,set){
   var pts=[],i,tt,mm,m0=c.m0||4;
   for(i=0;i<=60;i++){tt=s.t*i/60;mm=m0*Math.pow(0.5,tt/c.T);pts.push((46+tt/15*280).toFixed(1)+","+(172-mm/m0*118).toFixed(1));}
   set("curve",{d:"M"+pts.join(" L")});
   var X=46+s.t/15*280,Y=172-s.m/m0*118;
   set("dot",{cx:X,cy:Y});
   set("drop",{x1:X,y1:Y,x2:X,y2:172});
  },
  read:function(s,c){return [["经过时间",s.t.toFixed(1)+" 天"],["剩余质量",s.m.toFixed(2)+" g"],["半衰期数",s.n.toFixed(1)+" 个"],["半衰期",c.T+" 天"]];}
 };

 /* ---------- 20. 静摩擦与最大静摩擦 ---------- */
 MODELS.friction={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<line x1="26" y1="140" x2="334" y2="140" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<rect data-k="blk" x="0" y="0" width="52" height="34" rx="3" fill="var(--primary)"/>';
   h+='<line data-k="F" stroke="#15803d" stroke-width="2.4" marker-end="url(#ar-o)"/>';
   h+='<line data-k="f" stroke="#c02643" stroke-width="2.4" marker-end="url(#ar-r)"/>';
   h+='<text data-k="ft" x="0" y="0" class="kl" fill="#15803d">F</text>';
   h+='<line x1="220" y1="150" x2="330" y2="150" stroke="var(--muted)" stroke-width="1"/>';
   h+='<line x1="220" y1="150" x2="220" y2="56" stroke="var(--muted)" stroke-width="1"/>';
   h+='<polyline data-k="fl" fill="none" stroke="var(--accent)" stroke-width="1.8"/>';
   h+='<circle data-k="fd" r="4" fill="var(--err)"/>';
   h+='<text x="226" y="48" class="kl" fill="var(--muted)">f–F 图</text>';
   h+='<text x="26" y="186" class="kl" fill="var(--fg)">f 随 F 增大；超过 fmax 后变为滑动摩擦</text>';
   return h;
  },
  step:function(t,c){
   var u=t/3.0, F=u*9;
   var fmax=c.mu*c.m*10, f=F<fmax?F:fmax*0.92;
   return {t:t,F:F,f:f,fmax:fmax,slip:F>fmax};
  },
  pose:function(s,c,set){
   set("blk",{x:60,y:106});
   var L=Math.min(s.F*7,58);
   set("F",{x1:112,y1:122,x2:112+L,y2:122});
   set("f",{x1:60,y1:122,x2:60-Math.min(s.f*7,48),y2:122});
   var pts=[],i,FF,ff;
   for(i=0;i<=50;i++){
    FF=i/50*9;
    ff=FF<s.fmax?FF:s.fmax*0.92;
    pts.push((220+FF/9*104).toFixed(1)+","+(150-ff/7*88).toFixed(1));
   }
   set("fl",{points:pts.join(" ")});
   set("fd",{cx:220+Math.min(s.F,9)/9*104,cy:150-Math.min(s.f,7)/7*88});
  },
  read:function(s,c){return [["拉力 F",s.F.toFixed(1)+" N"],["摩擦力 f",s.f.toFixed(1)+" N"],["最大静摩擦",s.fmax.toFixed(1)+" N"],["状态",s.slip?"滑动":"静止"]];}
 };

 /* ---------- 21. 力的合成 / 库仑平衡 ---------- */
 MODELS.vector={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   if(c.coulomb){
    h+='<line x1="30" y1="120" x2="330" y2="120" stroke="var(--muted)" stroke-width="1.2"/>';
    h+='<circle cx="76" cy="120" r="12" fill="var(--err)"/><text x="70" y="125" class="kl" fill="#fff">+q</text>';
    h+='<circle cx="286" cy="120" r="18" fill="var(--primary)"/><text x="276" y="125" class="kl" fill="#fff">+4q</text>';
    h+='<circle data-k="px" r="8" fill="var(--ok)"/>';
    h+='<text x="60" y="96" class="kl" fill="var(--muted)">A</text>';
    h+='<text x="280" y="96" class="kl" fill="var(--muted)">B</text>';
    h+='<text data-k="lab" x="0" y="0" class="kl" fill="var(--ok)">平衡点</text>';
    h+='<text x="30" y="196" class="kl" fill="var(--fg)">kq/x² = 4kq/(x+L)² → x = L（在 A 外侧）</text>';
    return h;
   }
   h+='<line data-k="f1" stroke="var(--primary)" stroke-width="2.6" marker-end="url(#ar-g)"/>';
   h+='<line data-k="f2" stroke="#15803d" stroke-width="2.6" marker-end="url(#ar-o)"/>';
   h+='<line data-k="fr" stroke="var(--accent)" stroke-width="2.4" stroke-dasharray="5 3" marker-end="url(#ar-y)"/>';
   h+='<line data-k="d1" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>';
   h+='<line data-k="d2" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>';
   h+='<circle cx="70" cy="162" r="4" fill="var(--fg)"/>';
   h+='<text x="52" y="180" class="kl" fill="var(--muted)">O</text>';
   h+='<text data-k="deg" x="20" y="30" class="kl" fill="var(--muted)">夹角 0°</text>';
   h+='<text x="20" y="212" class="kl" fill="var(--fg)">F = √(F₁²+F₂²+2F₁F₂cosθ)</text>';
   return h;
  },
  step:function(t,c){
   if(c.coulomb){
    var u=Math.min(t/2.0,1);
    return {t:t,u:u,x:76+(36-76)*u};
   }
   var u=t/3.0;
   var th=u*Math.PI/2;
   var f1=c.f1,f2=c.f2;
   var fr=Math.sqrt(f1*f1+f2*f2+2*f1*f2*Math.cos(th));
   return {t:t,th:th,fr:fr,deg:th*180/Math.PI,k:4.2};
  },
  pose:function(s,c,set){
   if(c.coulomb){
    set("px",{cx:s.x,cy:120});
    var lb=document.querySelector("[data-k='lab']");
    if(lb){lb.setAttribute("x",s.x-24);lb.setAttribute("y",142);}
    return;
   }
   var ox=70,oy=162,k=13;
   var x1=ox+c.f1*k, y1=oy;
   var x2=ox+c.f2*k*Math.cos(s.th), y2=oy-c.f2*k*Math.sin(s.th);
   set("f1",{x1:ox,y1:oy,x2:x1,y2:y1});
   set("f2",{x1:ox,y1:oy,x2:x2,y2:y2});
   set("fr",{x1:ox,y1:oy,x2:x1+x2-ox,y2:y1+y2-oy});
   set("d1",{x1:x2,y1:y2,x2:x1+x2-ox,y2:y1+y2-oy});
   set("d2",{x1:x1,y1:y1,x2:x1+x2-ox,y2:y1+y2-oy});
   var dg=document.querySelector("[data-k='deg']");
   if(dg) dg.textContent="夹角 "+s.deg.toFixed(0)+"°　合力 "+s.fr.toFixed(1)+" N";
  },
  read:function(s,c){
   if(c.coulomb) return [["位置","A 外侧"],["距 A","1 个 L"],["距 B","2 个 L"],["受力","平衡"]];
   return [["F₁",c.f1+" N"],["F₂",c.f2+" N"],["夹角",s.deg.toFixed(0)+"°"],["合力",s.fr.toFixed(1)+" N"]];
  }
 };

 /* ---------- 22. 安培力 ---------- */
 MODELS.ampere={
  dur:function(c){return 2.8;},
  draw:function(c){
   var h='';
   h+='<rect x="56" y="46" width="250" height="150" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.3"/>';
   for(var i=0;i<5;i++)for(var j=0;j<3;j++){h+='<text x="'+(76+i*48)+'" y="'+(76+j*50)+'" class="kl" fill="var(--muted)" opacity=".55">×</text>';}
   h+='<line data-k="rod" x1="180" y1="56" x2="180" y2="186" stroke="var(--accent)" stroke-width="5"/>';
   h+='<line data-k="cur" x1="180" y1="176" x2="180" y2="76" stroke="var(--err)" stroke-width="2.2" marker-end="url(#ar-r)"/>';
   h+='<line data-k="F" stroke="#15803d" stroke-width="2.8" marker-end="url(#ar-o)"/>';
   h+='<text x="190" y="70" class="kl" fill="var(--err)">I</text>';
   h+='<text data-k="Fv" x="120" y="112" class="kl" fill="#15803d">F</text>';
   h+='<text x="56" y="214" class="kl" fill="var(--fg)">左手定则：B 向里、I 向上 → F 向左</text>';
   h+='<text x="56" y="26" class="kl" fill="var(--muted)">F = BIL = '+c.B+'×'+c.I+'×'+c.L+' N</text>';
   return h;
  },
  step:function(t,c){return {t:t,F:c.B*c.I*c.L,p:(t/2.8)%1};},
  pose:function(s,c,set){
   var L=40+s.F*90;
   set("F",{x1:178,y1:120,x2:178-L,y2:120});
   var fv=document.querySelector("[data-k='Fv']");
   if(fv){fv.setAttribute("x",178-L-4);fv.setAttribute("y",112);}
  },
  read:function(s,c){return [["磁感应强度",c.B+" T"],["电流",c.I+" A"],["有效长度",c.L+" m"],["安培力",s.F.toFixed(2)+" N"]];}
 };

 /* ---------- 23. 楞次定律 ---------- */
 MODELS.lenz={
  dur:function(c){return 2.6;},
  draw:function(c){
   var h='';
   h+='<ellipse cx="180" cy="140" rx="66" ry="16" fill="none" stroke="var(--primary)" stroke-width="2.6"/>';
   h+='<ellipse cx="180" cy="128" rx="66" ry="16" fill="none" stroke="var(--primary)" stroke-width="1.4" opacity=".5"/>';
   h+='<g data-k="mag"><rect x="158" y="30" width="44" height="26" fill="var(--primary)"/><rect x="158" y="56" width="44" height="26" fill="var(--err)"/><text x="172" y="48" class="kl" fill="#fff">S</text><text x="172" y="74" class="kl" fill="#fff">N</text></g>';
   h+='<line data-k="v" stroke="#b45309" stroke-width="2" marker-end="url(#ar-y)"/>';
   h+='<path data-k="ind" fill="none" stroke="#15803d" stroke-width="2" marker-end="url(#ar-o)"/>';
   h+='<text data-k="it" x="266" y="126" class="kl" fill="#15803d">感应电流</text>';
   h+='<text x="26" y="196" class="kl" fill="var(--fg)">N 极向下靠近：线圈上端感应出 N 极（排斥）</text>';
   h+='<text x="26" y="216" class="kl" fill="var(--muted)">俯视：感应电流逆时针</text>';
   return h;
  },
  step:function(t,c){
   var u=Math.min(t/2.2,1);
   return {t:t,y:40+u*62,u:u};
  },
  pose:function(s,c,set){
   set("mag",{transform:"translate(0,"+s.y.toFixed(1)+")"});
   set("v",{x1:180+s.u*0,y1:s.y+84,x2:180,y2:s.y+104,opacity:s.u<0.95?1:0});
   var d="";
   if(s.u>0.6){
    d="M116 124 q62 -20 126 0";
   }
   set("ind",{d:d||"M0 0",opacity:s.u>0.6?1:0});
  },
  read:function(s,c){return [["磁铁位置",s.u<0.99?"靠近中":"已靠近"],["磁通量","向下增大"],["感应磁场","向上"],["电流（俯视）","逆时针"]];}
 };

 /* ---------- 24. 光电效应 ---------- */
 MODELS.photoelectric={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<rect x="110" y="66" width="10" height="90" fill="var(--primary)"/>';
   h+='<rect x="270" y="66" width="10" height="90" fill="var(--muted)"/>';
   h+='<text x="100" y="172" class="kl" fill="var(--primary)">K</text>';
   h+='<text x="274" y="172" class="kl" fill="var(--muted)">A</text>';
   h+='<path data-k="ray" fill="none" stroke="var(--accent)" stroke-width="2"/>';
   for(var i=0;i<3;i++){h+='<circle data-k="e'+i+'" r="4" fill="var(--err)"/>';}
   h+='<line x1="60" y1="196" x2="280" y2="196" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<circle cx="170" cy="196" r="12" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/><text x="166" y="201" class="kl" fill="var(--primary)">A</text>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">增大频率（强度不变）：光子能量变大</text>';
   h+='<text x="26" y="222" class="kl" fill="var(--fg)">Ek = hν − W₀ 增大 → 遏止电压增大，光电流不变</text>';
   return h;
  },
  step:function(t,c){
   var u=t/3.0;
   var nu=1+u*0.8;
   return {t:t,u:u,nu:nu,Ek:0.5+u*0.5,Uc:0.5+u*0.5};
  },
  pose:function(s,c,set){
   var pts=[],i,xx,yy;
   for(i=0;i<=20;i++){xx=24+i*4.2;yy=96+Math.sin(i/2.2)*7;pts.push(xx.toFixed(1)+","+yy.toFixed(1));}
   set("ray",{d:"M"+pts.join(" L")});
   for(var k=0;k<3;k++){
    var ph=((s.t*0.6+k*0.33)%1);
    var ex=118+ph*146, ey=112+Math.sin(k*2+ph*3)*16 - ph*10;
    set("e"+k,{cx:ex,cy:ey,opacity:1-ph*0.15});
   }
  },
  read:function(s,c){return [["相对频率",s.nu.toFixed(2)+" ν₀"],["最大初动能",s.Ek.toFixed(2)+" eV"],["遏止电压",s.Uc.toFixed(2)+" V"],["光电流","不变"]];}
 };

 /* ---------- 25. 打点计时器纸带 ---------- */
 MODELS.tape={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<rect x="150" y="26" width="70" height="24" rx="4" fill="var(--card)" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<text x="158" y="42" class="kl" fill="var(--muted)">计时器</text>';
   h+='<rect x="168" y="50" width="34" height="150" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.2"/>';
   h+='<g data-k="dots"></g>';
   h+='<rect data-k="wt" x="184" y="0" width="18" height="18" rx="2" fill="var(--primary)"/>';
   h+='<line x1="60" y1="200" x2="320" y2="200" stroke="var(--muted)" stroke-width="1.2"/>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">重物自由下落，纸带上的点距越来越大</text>';
   h+='<text x="26" y="222" class="kl" fill="var(--fg)">ΔEk = ½mv² = 0.90 J　ΔEp = mgh = 0.98 J</text>';
   return h;
  },
  step:function(t,c){
   var u=t/3.0, tp=u*0.32;
   return {t:t,u:u,tp:tp,h:0.5*9.8*tp*tp,v:9.8*tp};
  },
  pose:function(s,c,set){
   set("wt",{y:52+s.u*140});
   var g=document.querySelector("[data-k='dots']");
   if(g){
    var html="",i,tp,y;
    for(i=0;i<12;i++){
     tp=i/11*s.tp;
     y=52+0.5*9.8*tp*tp/0.5*150;
     if(y<200) html+='<circle cx="185" cy="'+y.toFixed(1)+'" r="2.2" fill="var(--fg)"/>';
    }
    g.innerHTML=html;
   }
  },
  read:function(s,c){return [["时间",s.tp.toFixed(2)+" s"],["下落高度",(0.5*9.8*s.tp*s.tp).toFixed(3)+" m"],["速度",s.v.toFixed(2)+" m/s"],["点距","逐渐增大"]];}
 };

 /* ---------- 26. 气缸等压变化 ---------- */
 MODELS.gas={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<rect x="60" y="76" width="240" height="76" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="2"/>';
   h+='<rect data-k="pist" x="150" y="78" width="12" height="72" fill="var(--primary)"/>';
   h+='<line data-k="rod" x1="162" y1="114" x2="248" y2="114" stroke="var(--primary)" stroke-width="4"/>';
   h+='<text data-k="gas" x="90" y="118" class="kl" fill="var(--muted)">理想气体</text>';
   h+='<line x1="60" y1="176" x2="300" y2="176" stroke="var(--muted)" stroke-width="1"/>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">缓慢加热：压强不变，温度升高，体积变大</text>';
   h+='<text x="26" y="202" class="kl" fill="var(--fg)">V/T = 常量 → V₂ = V₁·T₂/T₁</text>';
   return h;
  },
  step:function(t,c){
   var u=t/3.0;
   var T=c.T1+(c.T2-c.T1)*u;
   var V=c.V1*T/c.T1;
   var W=c.p*(V-c.V1);
   return {t:t,u:u,T:T,V:V,W:W};
  },
  pose:function(s,c,set){
   var x=Math.max(82,Math.min(266,150+(s.V-c.V1)/Math.max(c.V1*0.5,1e-6)*85));
   set("pist",{x:x});
   set("rod",{x1:x+12,x2:x+12+36});
  },
  read:function(s,c){return [["温度",s.T.toFixed(0)+" K"],["体积",(s.V*1000).toFixed(2)+" L"],["压强",(c.p/1e5).toFixed(1)+"×10⁵ Pa"],["对外做功",s.W.toFixed(0)+" J"]];}
 };

 /* ---------- 27. 皮带传动 ---------- */
 MODELS.gear={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<circle cx="120" cy="120" r="54" fill="none" stroke="var(--muted)" stroke-width="2.4"/>';
   h+='<circle cx="120" cy="120" r="6" fill="var(--muted)"/>';
   h+='<g data-k="s1"><line x1="120" y1="120" x2="120" y2="70" stroke="var(--primary)" stroke-width="2.4"/></g>';
   h+='<circle cx="272" cy="120" r="27" fill="none" stroke="var(--muted)" stroke-width="2.4"/>';
   h+='<circle cx="272" cy="120" r="5" fill="var(--muted)"/>';
   h+='<g data-k="s2"><line x1="272" y1="120" x2="272" y2="96" stroke="#15803d" stroke-width="2.4"/></g>';
   h+='<line x1="120" y1="66" x2="272" y2="93" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<line x1="120" y1="174" x2="272" y2="147" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<text x="96" y="192" class="kl" fill="var(--primary)">大轮 r</text>';
   h+='<text x="256" y="166" class="kl" fill="#15803d">小轮 r/2</text>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">皮带不打滑：边缘线速度大小相同</text>';
   h+='<text x="26" y="216" class="kl" fill="var(--fg)">v 相同 → ω = v/r → ω_A : ω_B = 1 : 2</text>';
   return h;
  },
  step:function(t,c){
   var w1=t/3.0*Math.PI*2*0.8;
   return {t:t,w1:w1,w2:w1*2};
  },
  pose:function(s,c,set){
   set("s1",{transform:"rotate("+(s.w1*57.3).toFixed(1)+" 120 120)"});
   set("s2",{transform:"rotate("+(s.w2*57.3).toFixed(1)+" 272 120)"});
  },
  read:function(s,c){return [["ω_A",s.w1.toFixed(2)+" rad/s"],["ω_B",s.w2.toFixed(2)+" rad/s"],["ω_A:ω_B","1 : 2"],["边缘线速度","相同"]];}
 };

 /* ---------- 28. 卫星变轨与周期 ---------- */
 MODELS.satellite={
  dur:function(c){return 3.4;},
  draw:function(c){
   var h='';
   h+='<circle cx="180" cy="120" r="20" fill="var(--primary)"/>';
   h+='<text x="175" y="125" class="kl" fill="#fff">M</text>';
   h+='<circle cx="180" cy="120" r="62" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="5 4"/>';
   h+='<circle cx="180" cy="120" r="104" fill="none" stroke="var(--warn)" stroke-width="1.4" stroke-dasharray="5 4"/>';
   h+='<text x="238" y="60" class="kl" fill="var(--warn)">4r</text>';
   h+='<text x="238" y="112" class="kl" fill="var(--muted)">r</text>';
   h+='<circle data-k="sat" r="6" fill="var(--err)"/>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">r → 4r：T 由 T 变为 8T（T ∝ r^1.5）</text>';
   h+='<text x="26" y="216" class="kl" fill="var(--fg)">r 越大：v 越小，T 越大</text>';
   return h;
  },
  step:function(t,c){var u=t/3.4;return {t:t,u:u,th:u*Math.PI*2,big:u>0.55};},
  pose:function(s,c,set){
   var r=s.big?104:62;
   set("sat",{cx:180+r*Math.sin(s.th),cy:120-r*Math.cos(s.th)});
  },
  read:function(s,c){return [["轨道半径",s.big?"4r":"r"],["周期",s.big?"8T":"T"],["线速度",s.big?"v/2":"v"],["规律","T ∝ r^1.5"]];}
 };

 /* ---------- 29. 理想变压器 ---------- */
 MODELS.transformer={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<circle cx="62" cy="112" r="14" fill="var(--card)" stroke="var(--primary)" stroke-width="2"/><path d="M54 112 q4 -6 8 0 q4 6 8 0" fill="none" stroke="var(--primary)" stroke-width="1.8"/>';
   h+='<line x1="62" y1="98" x2="62" y2="70" stroke="var(--muted)" stroke-width="1.8"/><line x1="62" y1="70" x2="146" y2="70" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<line x1="62" y1="126" x2="62" y2="154" stroke="var(--muted)" stroke-width="1.8"/><line x1="62" y1="154" x2="146" y2="154" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<path d="M146 70 q-10 7 0 14 q-10 7 0 14 q-10 7 0 14 q-10 7 0 14 q-10 7 0 14 q-10 7 0 14" fill="none" stroke="var(--primary)" stroke-width="2.2"/>';
   h+='<line x1="172" y1="62" x2="172" y2="162" stroke="var(--muted)" stroke-width="2.4"/><line x1="182" y1="62" x2="182" y2="162" stroke="var(--muted)" stroke-width="2.4"/>';
   h+='<path d="M208 70 q10 21 0 42 q10 21 0 42" fill="none" stroke="var(--err)" stroke-width="2.2"/>';
   h+='<line x1="208" y1="70" x2="296" y2="70" stroke="var(--muted)" stroke-width="1.8"/><line x1="208" y1="154" x2="296" y2="154" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<line x1="296" y1="70" x2="296" y2="92" stroke="var(--muted)" stroke-width="1.8"/><rect x="288" y="92" width="16" height="40" fill="var(--card)" stroke="var(--err)" stroke-width="1.8"/><text x="310" y="116" class="kl" fill="var(--err)">R</text><line x1="296" y1="132" x2="296" y2="154" stroke="var(--muted)" stroke-width="1.8"/>';
   h+='<text x="108" y="116" text-anchor="middle" class="kl" fill="var(--primary)">n₁=10</text><text x="242" y="116" text-anchor="middle" class="kl" fill="var(--err)">n₂=1</text>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">理想变压器：U₁/U₂ = n₁/n₂，P 不变</text>';
   h+='<text x="26" y="200" class="kl" fill="var(--fg)">220 V → 22 V；I₂=1 A → I₁=0.1 A</text>';
   h+='<text x="26" y="222" class="kl" fill="var(--primary)">P = 22 W</text>';
   return h;
  },
  step:function(t,c){return {t:t};},
  pose:function(s,c,set){},
  read:function(s,c){return [["U₁","220 V"],["U₂","22 V"],["I₁","0.1 A"],["输入功率","22 W"]];}
 };

 /* ---------- 30. 远距离输电 ---------- */
 MODELS.transmission={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<rect x="18" y="82" width="54" height="44" rx="5" fill="var(--card)" stroke="var(--muted)" stroke-width="1.6"/><text x="45" y="108" text-anchor="middle" class="kl" fill="var(--muted)">发电机</text>';
   h+='<line x1="72" y1="94" x2="96" y2="94" stroke="var(--muted)" stroke-width="1.6"/><line x1="72" y1="114" x2="96" y2="114" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<rect x="96" y="78" width="52" height="52" rx="5" fill="var(--card)" stroke="var(--primary)" stroke-width="1.6"/><text x="122" y="108" text-anchor="middle" class="kl" fill="var(--primary)">升压</text>';
   h+='<line x1="148" y1="90" x2="180" y2="90" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<rect x="180" y="82" width="32" height="16" fill="var(--card)" stroke="var(--err)" stroke-width="1.6"/><text x="196" y="94" text-anchor="middle" class="kl" fill="var(--err)">R</text>';
   h+='<line x1="212" y1="90" x2="244" y2="90" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="148" y1="118" x2="244" y2="118" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<line x1="156" y1="128" x2="236" y2="128" stroke="var(--err)" stroke-width="1.6" stroke-dasharray="5 5"><animate attributeName="stroke-dashoffset" from="0" to="-20" dur="0.9s" repeatCount="indefinite"/></line>';
   h+='<text x="196" y="74" text-anchor="middle" class="kl" fill="var(--err)">I线</text>';
   h+='<rect x="244" y="78" width="52" height="52" rx="5" fill="var(--card)" stroke="var(--ok)" stroke-width="1.6"/><text x="270" y="108" text-anchor="middle" class="kl" fill="var(--ok)">降压</text>';
   h+='<line x1="296" y1="94" x2="316" y2="94" stroke="var(--muted)" stroke-width="1.6"/><line x1="296" y1="114" x2="316" y2="114" stroke="var(--muted)" stroke-width="1.6"/>';
   h+='<text x="318" y="108" class="kl" fill="var(--fg)">用户</text>';
   h+='<text x="26" y="30" class="kl" fill="var(--muted)">输送功率不变，电压升高 10 倍</text>';
   h+='<text x="26" y="164" class="kl" fill="var(--fg)">P损 = I²R，I 变为 1/10 → P损 变为 1/100</text>';
   h+='<text x="26" y="190" class="kl" fill="var(--primary)">U 升 10 倍 → 线损降至 1%</text>';
   return h;
  },
  step:function(t,c){return {t:t};},
  pose:function(s,c,set){},
  read:function(s,c){return [["输电电压","10 U"],["线路电流","I/10"],["线损功率","P/100"],["结论","高压输电省电"]];}
 };

 /* ---------- 31. 动量定理（撞墙） ---------- */
 MODELS.momentum={
  dur:function(c){return 2.6;},
  draw:function(c){
   var h='';
   h+='<line x1="20" y1="150" x2="320" y2="150" stroke="var(--muted)" stroke-width="1.2"/>';
   h+='<rect x="296" y="46" width="16" height="104" fill="var(--muted)"/>';
   
   h+='<circle data-k="ball" r="10" fill="var(--primary)"/>';
   h+='<line data-k="v" stroke="#15803d" stroke-width="2.4" marker-end="url(#ar-o)"/>';
   h+='<line data-k="imp" stroke="#c02643" stroke-width="2.4" marker-end="url(#ar-r)"/>';
   h+='<text x="24" y="30" class="kl" fill="var(--muted)">0.5 kg · 8 m/s 撞墙 · 6 m/s 反弹</text>';
   h+='<text x="24" y="196" class="kl" fill="var(--fg)">Δp = m(v₂−v₁) = 0.5×(−6−8) = −7 kg·m/s</text>';
   h+='<text x="24" y="218" class="kl" fill="var(--primary)">F = Δp/Δt = 7/0.1 = 70 N（方向向左）</text>';
   return h;
  },
  step:function(t,c){
   var u=t/2.6, tc=0.5;
   var x;
   if(u<tc){ x=120+u/tc*150; }
   else { x=270-(u-tc)/(1-tc)*140; }
   return {t:t,x:x,v:u<tc?c.v1:-c.v2,hit:u>=tc};
  },
  pose:function(s,c,set){
   set("ball",{cx:s.x,cy:136});
   var dir=s.v>0?1:-1, L=Math.min(Math.abs(s.v)*8,50);
   set("v",{x1:s.x,y1:112,x2:s.x+dir*L,y2:112});
   set("imp",{x1:s.x,y1:160,x2:s.x-30,y2:160,opacity:s.hit?1:0});
  },
  read:function(s,c){return [["时间",s.t.toFixed(2)+" s"],["速度",s.v.toFixed(0)+" m/s"],["动量变化","−7 kg·m/s"],["平均作用力","70 N"]];}
 };

 /* ---------- 32. 螺旋测微器 ---------- */
 MODELS.micrometer={
  dur:function(c){return 3.0;},
  draw:function(c){
   var h='';
   h+='<rect x="40" y="96" width="150" height="16" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.3"/>';
   for(var i=0;i<=10;i++){h+='<line x1="'+(52+i*13)+'" y1="96" x2="'+(52+i*13)+'" y2="'+(i%5?102:108)+'" stroke="var(--muted)" stroke-width="1"/>';}
   h+='<text x="40" y="88" class="kl" fill="var(--muted)">主尺（mm）</text>';
   h+='<rect x="190" y="82" width="22" height="44" fill="var(--card)" stroke="var(--muted)" stroke-width="1.4"/>';
   h+='<rect data-k="drum" x="212" y="82" width="60" height="44" fill="var(--card)" stroke="var(--primary)" stroke-width="1.6"/>';
   for(var j=0;j<8;j++){h+='<line data-k="g'+j+'" x1="'+(218+j*7)+'" y1="84" x2="'+(218+j*7)+'" y2="92" stroke="var(--primary)" stroke-width="1"/>';}
   h+='<line x1="240" y1="66" x2="240" y2="82" stroke="var(--err)" stroke-width="2"/>';
   h+='<text x="40" y="30" class="kl" fill="var(--muted)">测直径 d=0.500 mm（估读到 0.001 mm）</text>';
   h+='<text x="40" y="166" class="kl" fill="var(--fg)">ρ = πd²R/(4L) = 3.14×(0.5×10⁻³)²×5.0/(4×1.00)</text>';
   h+='<text x="40" y="190" class="kl" fill="var(--primary)">≈ 9.8×10⁻⁷ Ω·m</text>';
   return h;
  },
  step:function(t,c){return {t:t,ang:t/3.0*720};},
  pose:function(s,c,set){
   set("drum",{transform:"rotate("+(s.ang%360).toFixed(0)+" 242 104)"});
  },
  read:function(s,c){return [["主尺","0 mm"],["套筒","50.0 格"],["直径 d","0.500 mm"],["电阻率","9.8×10⁻⁷ Ω·m"]];}
 };

 /* 先预测再看动画：暴露直觉误区 */
 var PREDICTS={
  projectile:{ask:"先预测：若把水平初速度 v₀ 增大一倍，小球落地时间会怎样？",opts:["减半","不变","加倍"],ans:1,exp:"落地时间 t=√(2h÷g) 只取决于高度 h，与水平初速度 v₀ 无关！"},
  incline:{ask:"先预测：同一斜面，若把物块质量加倍，下滑到底端的时间会变吗？",opts:["缩短","不变","变长"],ans:1,exp:"光滑或同 μ 斜面加速度 a=g(sinθ−μcosθ) 与质量 m 无关！"},
  belt:{ask:"先预测：无初速放上传送带的物块，加速到与带同速之后，摩擦力如何变化？",opts:["依然向右","反向向左","瞬间变为零"],ans:2,exp:"共速后无相对滑动趋势，摩擦力立即消失，物块匀速前进。"},
  collision:{ask:"先预测：弹性正碰且两球质量相等时，碰后主动球 A 的速度会？",opts:["继续前冲","瞬间静止（交换速度）","立即反弹"],ans:1,exp:"质量相等的弹性碰撞会完整交换速度，A 静止、B 以 A 原速飞出。"},
  circle:{ask:"先预测：物体过拱形桥顶或竖直轨道最高点时，向心力指向哪个方向？",opts:["竖直向上","竖直向下（指向圆心）","沿切线向前"],ans:1,exp:"做圆周运动的向心力永远指向圆心；在最高点即竖直向下！"},
  shm:{ask:"先预测：弹簧振子经过平衡位置 O 时，哪两个物理量刚好为零？",opts:["速度与动能","位移与加速度","速度与回复力"],ans:1,exp:"平衡位置 x=0、a=0、F=0，但此时速度与动能达到最大值！"},
  wave:{ask:"先预测：横波向右传播过程中，介质中的质点 P 会跟着波向右移动吗？",opts:["随波向右飘移","只上下振动不随波迁移","只左右来回振动"],ans:1,exp:"机械波传播的是振动形式和能量，质点只在各自平衡位置附近上下振动。"},
  rod:{ask:"先预测：导体棒向右切割磁感线时，棒受到的安培力方向总是？",opts:["向右助推","向左阻碍运动","垂直导轨向上"],ans:1,exp:"楞次定律「来拒去留」：感应电流所受安培力总是阻碍导体的相对运动。"},
  efield:{ask:"先预测：电子经 U₁ 加速再进 U₂ 偏转，如果把加速电压 U₁ 增大，侧移量 y 会？",opts:["变大","变小","不变"],ans:1,exp:"U₁ 增大使水平速度 v₀ 变快、在板间停留时间 t 缩短，y=U₂L²÷(4U₁d) 减小。"},
  lift:{ask:"先预测：电梯加速下降和减速上升时，人处于超重还是失重？",opts:["加速下降失重，减速上升超重","两者都是失重","两者都是超重"],ans:1,exp:"二者加速度方向都竖直向下，所以都处于失重状态（视重小于重力）！"},
  car:{ask:"先预测：汽车以恒定功率 P 启动并加速时，牵引力 F 和加速度 a 如何变化？",opts:["都增大","都减小","F 减小，a 增大"],ans:1,exp:"随着速度 v 增大，由 P=Fv 知牵引力 F 减小，合外力 F−f 减小，加速度逐渐减为零。"},
  pulley:{ask:"先预测：B 悬空加速下落带动 A 运动时，绳子拉力 T 与 B 的重力 m₂g 相比？",opts:["T > m₂g","T = m₂g","T < m₂g"],ans:2,exp:"B 向下加速处于失重状态，m₂g − T = m₂a，故绳拉力一定小于 B 的重力。"},
  circuit:{ask:"先预测：滑动变阻器 R₂ 阻值增大时，电路总电流 I 和路端电压 U 如何变化？",opts:["I 减小，U 减小","I 减小，U 增大","I 增大，U 减小"],ans:1,exp:"外阻变大导致总电流 I 减小、内阻分压 Ir 减小，故路端电压 U=E−Ir 增大。"},
  refraction:{ask:"先预测：发生全反射时，光是从哪种介质射向哪种介质？",opts:["光疏射向光密","光密射向光疏","两种都可以"],ans:1,exp:"全反射必须同时满足：光密→光疏，且入射角 ≥ 临界角 C。"},
  graph:{ask:"先预测：在 v-t 图像中，图线与时间轴围成的面积和图线斜率分别表示？",opts:["斜率是位移，面积是加速度","斜率是加速度，面积是位移","斜率是速度，面积是路程"],ans:1,exp:"v-t 图：斜率代表加速度，面积代表位移（t 轴下方计为负位移）。"},
  capacitor:{ask:"先预测：电容器始终接在电源两端时增大板间距 d，场强 E 和电量 Q 怎样变？",opts:["E 不变，Q 减小","E 减小，Q 减小","E 增大，Q 增大"],ans:1,exp:"接电源时电压 U 不变：d 增大使 E=U÷d 减小，C 减小使 Q=CU 同步减小。"},
  lorentz:{ask:"先预测：带电粒子垂直进入匀强磁场，若速度增大一倍，转一圈的周期 T 会？",opts:["减半","不变","加倍"],ans:1,exp:"周期 T=2πm÷(qB) 与速度 v 和半径 r 均无关！"},
  levels:{ask:"先预测：氢原子从高能级 n=3 跃迁到低能级 n=2 时，是吸收还是放出光子？",opts:["吸收光子","放出光子","不吸不放"],ans:1,exp:"由高能级向低能级跃迁能量减少，向外放出能量为 ΔE = E₃ − E₂ 的光子。"},
  decay:{ask:"先预测：把某放射性元素加热到 1000°C 或压成化合物，半衰期 T 会变吗？",opts:["变短","不变","变长"],ans:1,exp:"半衰期由原子核内部结构决定，与温度、压强、化合态等外部条件完全无关！"},
  friction:{ask:"先预测：物块静止在桌面且最大静摩擦 6 N，现用 4 N 拉仍静止，摩擦力多大？",opts:["6 N","4 N","0 N"],ans:1,exp:"物体静止时受静摩擦力，由平衡条件决定（等于拉力 4 N），绝不能用 μN！"},
  vector:{ask:"先预测：两个大小不变的力夹角从 0° 逐渐增大到 180°，合力大小怎样变化？",opts:["一直增大","一直减小","先减后增"],ans:1,exp:"夹角 θ 越大 cosθ 越小，合力 F=√(F₁²+F₂²+2F₁F₂cosθ) 从 F₁+F₂ 单调减小到 |F₁−F₂|。"},
  ampere:{ask:"先预测：若同时把通电导线中的电流反向、磁场方向也反向，安培力方向会？",opts:["反向","不变","变为零"],ans:1,exp:"应用左手定则两次反向（负负得正），安培力方向保持不变！"},
  lenz:{ask:"先预测：磁铁 N 极靠近线圈时，线圈会产生排斥还是吸引磁铁的力？",opts:["吸引磁铁","排斥磁铁（阻碍靠近）","没有作用力"],ans:1,exp:"楞次定律「来拒去留」：靠近时排斥（阻碍靠近），远离时吸引（阻碍离开）。"},
  photoelectric:{ask:"先预测：保持入射光频率大于截止频率不变，仅增大光强，光电子最大初动能会？",opts:["增大","不变","减小"],ans:1,exp:"由光电效应方程 Ek=hν−W₀，最大初动能只由入射光频率和金属逸出功决定！"},
  tape:{ask:"先预测：自由下落纸带相邻相等时间 T 内的位移之差 Δx 满足什么规律？",opts:["越来越小","恒定等于 gT²","与时间成反比"],ans:1,exp:"匀变速直线运动重要推论：相邻相等时间间隔位移差 Δx = aT² 为恒定值。"},
  gas:{ask:"先预测：一定质量理想气体等压升温膨胀时，温度升高一倍（热力学温度），体积会？",opts:["减半","加倍","不变"],ans:1,exp:"由盖·吕萨克定律 V÷T = 常量（注意必须用热力学温度 K），V 与 T 成正比。"},
  gear:{ask:"先预测：皮带传动不打滑时，大轮边缘和小轮边缘哪两个物理量相等？",opts:["角速度相等","线速度大小相等","向心加速度相等"],ans:1,exp:"同皮带边缘线速度 v 相等；同轴转动角速度 ω 相等。"},
  satellite:{ask:"先预测：卫星变轨到更高的圆轨道后，线速度 v 和周期 T 分别怎么变？",opts:["v 变大，T 变大","v 变小，T 变大","v 变小，T 变小"],ans:1,exp:"高轨低速大周期：半径 r 越大，线速度 v=√(GM÷r) 越小，周期 T 越大。"},
  transformer:{ask:"先预测：理想变压器副线圈所接用电器增多（负载电阻变小），原线圈输入功率会？",opts:["不变","增大","减小"],ans:1,exp:"副线圈电压不变、总阻减小导致输出功率增大，理想变压器输入功率跟随同步增大。"},
  transmission:{ask:"先预测：远距离输电输送总功率不变，若把输电电压提高 5 倍，线损功率变为原来的？",opts:["1/5","1/25","1/10"],ans:1,exp:"由 I=P÷U，电流降为 1/5，由 P_损=I²R 得线损降为原来的 1/25！"},
  momentum:{ask:"先预测：碰撞中垫上缓冲海绵延长作用时间 Δt，平均冲击力 F 会怎么变？",opts:["增大","减小","不变"],ans:1,exp:"动量变化 Δp 相同，由 F=Δp÷Δt，延长作用时间可显著减小平均冲击力。"},
  micrometer:{ask:"先预测：螺旋测微器读数时，精确度能读到小数点后几位（单位 mm）？",opts:["1 位（0.1 mm）","2 位（0.01 mm）","3 位（0.001 mm）"],ans:2,exp:"螺旋测微器主尺 0.5 mm 刻度配合 50 格可动套筒再估读一位，精确到 0.001 mm！"}
 };

 /* 交互调参滑块定义 */
 var SLIDERS={
  projectile:[{k:"v0",l:"初速度 v₀",min:2,max:12,step:1,u:"m/s"},{k:"h",l:"高度 h",min:0.8,max:5.0,step:0.2,u:"m"}],
  incline:[{k:"ang",l:"倾角 θ",min:15,max:60,step:5,u:"°"},{k:"h",l:"高度 h",min:0.8,max:4.0,step:0.2,u:"m"}],
  belt:[{k:"v",l:"带速 v",min:1,max:6,step:0.5,u:"m/s"},{k:"mu",l:"摩擦因数 μ",min:0.1,max:0.6,step:0.05,u:""},{k:"L",l:"带长 L",min:2,max:6,step:0.5,u:"m"}],
  collision:[{k:"m1",l:"质量 m₁",min:1,max:6,step:1,u:"kg"},{k:"v1",l:"初速 v₁",min:2,max:8,step:1,u:"m/s"},{k:"m2",l:"质量 m₂",min:1,max:6,step:1,u:"kg"}],
  shm:[{k:"A",l:"振幅 A",min:0.05,max:0.30,step:0.05,u:"m"},{k:"T",l:"周期 T",min:0.4,max:2.0,step:0.2,u:"s"}],
  wave:[{k:"lam",l:"波长 λ",min:2,max:8,step:1,u:"m"},{k:"T",l:"周期 T",min:0.1,max:1.0,step:0.1,u:"s"}],
  rod:[{k:"B",l:"磁场 B",min:0.2,max:1.0,step:0.1,u:"T"},{k:"v",l:"速度 v",min:1,max:6,step:0.5,u:"m/s"},{k:"R",l:"电阻 R",min:0.2,max:2.0,step:0.2,u:"Ω"}],
  efield:[{k:"U1",l:"加速电压 U₁",min:200,max:1000,step:100,u:"V"},{k:"U2",l:"偏转电压 U₂",min:20,max:200,step:20,u:"V"}],
  lift:[{k:"m",l:"质量 m",min:30,max:90,step:5,u:"kg"},{k:"a",l:"加速度 a(负向上)",min:-4,max:4,step:1,u:"m/s²"}],
  car:[{k:"P",l:"功率 P(W)",min:20000,max:100000,step:10000,u:"W"},{k:"f",l:"阻力 f",min:1000,max:4000,step:500,u:"N"}],
  pulley:[{k:"ang",l:"斜面角 θ",min:0,max:60,step:15,u:"°"},{k:"m1",l:"物块 m₁",min:1,max:5,step:1,u:"kg"},{k:"m2",l:"悬挂 m₂",min:1,max:5,step:1,u:"kg"}],
  circuit:[{k:"E",l:"电动势 E",min:6,max:24,step:3,u:"V"},{k:"r",l:"内阻 r",min:0.5,max:3.0,step:0.5,u:"Ω"},{k:"R1",l:"定阻 R₁",min:1,max:8,step:1,u:"Ω"}],
  refraction:[{k:"n",l:"折射率 n",min:1.2,max:2.0,step:0.1,u:""},{k:"i0",l:"最大入射角",min:20,max:75,step:5,u:"°"}],
  capacitor:[{k:"U",l:"电压 U",min:5,max:30,step:5,u:"V"},{k:"d1",l:"末间距 d₁",min:0.03,max:0.08,step:0.01,u:"m"}],
  lorentz:[{k:"v",l:"速率 v",min:1e6,max:4e6,step:0.5e6,u:"m/s"},{k:"B",l:"磁感应强度 B",min:0.2,max:1.0,step:0.1,u:"T"}],
  decay:[{k:"m0",l:"初质量 m₀",min:2,max:16,step:2,u:"g"},{k:"T",l:"半衰期 T",min:2,max:10,step:1,u:"天"}],
  friction:[{k:"m",l:"质量 m",min:1,max:5,step:1,u:"kg"},{k:"mu",l:"摩擦因数 μ",min:0.1,max:0.6,step:0.05,u:""}],
  vector:[{k:"f1",l:"分力 F₁",min:2,max:12,step:1,u:"N"},{k:"f2",l:"分力 F₂",min:2,max:12,step:1,u:"N"}],
  ampere:[{k:"B",l:"磁场 B",min:0.2,max:1.0,step:0.1,u:"T"},{k:"I",l:"电流 I",min:1,max:6,step:0.5,u:"A"},{k:"L",l:"长度 L",min:0.2,max:1.2,step:0.1,u:"m"}],
  gas:[{k:"T2",l:"末温度 T₂",min:320,max:600,step:20,u:"K"},{k:"p",l:"压强 p",min:50000,max:200000,step:50000,u:"Pa"}],
  momentum:[{k:"v1",l:"初速 v₁",min:2,max:12,step:1,u:"m/s"},{k:"v2",l:"弹速 v₂",min:2,max:10,step:1,u:"m/s"}]
 };

 var cur=null,raf=0,last=0;

 function getBaseCfg(id){
  if(MAP[id]) return MAP[id];
  var q=(window.PhysEngine&&window.PhysEngine.getQuestion)?window.PhysEngine.getQuestion(id):null;
  return (q&&q.animCfg)?q.animCfg:null;
 }

 function has(id){return !!getBaseCfg(id);}

 function cloneCfg(c){
  var o={}; for(var k in c){ if(c.hasOwnProperty(k)) o[k]=c[k]; } return o;
 }

 function formatParamVal(sl, v){
  if(sl.k==="v" && sl.max>=1e6) return (Number(v)/1e6).toFixed(1)+"×10⁶";
  if(sl.k==="p" && sl.max>=1e4) return (Number(v)/1e5).toFixed(1)+"×10⁵";
  return Number(v)+(sl.u?" "+sl.u:"");
 }

 function slidersHtml(cfg){
  if(!cfg) return "";
  if(cfg.type==="circuit" && cfg.mode!=="dyn") return "";
  if(cfg.type==="vector" && cfg.coulomb) return "";
  var list=SLIDERS[cfg.type];
  var extra="";
  if(cfg.type==="collision"){
   extra='<div class="anim-sl-row"><label>碰撞类型</label><button class="btn sm '+(cfg.elastic?"primary":"")+'" style="flex:1;min-height:32px" onclick="PhysAnim.toggleFlag(\'elastic\')">'+(cfg.elastic?"弹性碰撞（点击切换）":"完全非弹性（点击切换）")+'</button></div>';
  }
  if(cfg.type==="refraction"){
   extra='<div class="anim-sl-row"><label>传播方向</label><button class="btn sm '+(cfg.out?"primary":"")+'" style="flex:1;min-height:32px" onclick="PhysAnim.toggleFlag(\'out\')">'+(cfg.out?"玻璃 → 空气（可全反射）":"空气 → 玻璃")+'</button></div>';
  }
  if((!list||!list.length)&&!extra) return "";
  var rows=(list||[]).map(function(sl){
   var v=(cfg[sl.k]!==undefined)?cfg[sl.k]:sl.min;
   return '<div class="anim-sl-row"><label>'+sl.l+'</label>'+
    '<input type="range" min="'+sl.min+'" max="'+sl.max+'" step="'+sl.step+'" value="'+v+'" oninput="PhysAnim.setParam(\''+sl.k+'\',this.value)">'+
    '<span data-pv="'+sl.k+'">'+formatParamVal(sl,v)+'</span></div>';
  }).join("")+extra;
  return '<div class="anim-sliders"><div class="anim-sliders-hd"><span>实时参数探究（拖动即重算物理量）</span>'+
   '<button class="btn sm ghost" style="min-height:28px;padding:2px 8px" onclick="PhysAnim.resetParams()">↺ 原题参数</button></div>'+rows+'</div>';
 }

 function predictHtml(cfg){
  var p=cfg?PREDICTS[cfg.type]:null;
  if(!p) return "";
  return '<div class="anim-predict" id="anim-predict">'+
   '<div class="anim-predict-q">'+p.ask+'</div>'+
   '<div class="anim-predict-opts">'+p.opts.map(function(o,idx){
    return '<button type="button" data-pidx="'+idx+'" onclick="PhysAnim.pickPredict('+idx+')">'+o+'</button>';
   }).join("")+'</div>'+
   '<div class="mini-note" id="anim-predict-fb" style="margin-top:6px">选好预测后立即开始播放验证；<a href="javascript:void(0)" onclick="PhysAnim.skipPredict()" style="color:var(--primary)">跳过预测直接看</a></div>'+
  '</div>';
 }

 function html(id){
  var cfg=getBaseCfg(id);
  if(!cfg) return '<div class="center-empty">这道题暂无动态演示</div>';
  return '<div class="anim-box">'+
   predictHtml(cfg)+
   '<div class="anim-stage" id="anim-stage"></div>'+
   '<div class="anim-readout" id="anim-readout"></div>'+
   '<div class="anim-ledger" id="anim-ledger" style="display:none"></div>'+
   '<div class="anim-ctrl">'+
    '<button class="anim-btn" id="anim-play" onclick="PhysAnim.toggle()" aria-label="播放或暂停">▶</button>'+
    '<input type="range" id="anim-seek" min="0" max="1000" value="0" oninput="PhysAnim.seek(this.value)" aria-label="播放进度">'+
    '<button class="anim-btn" id="anim-spd" onclick="PhysAnim.speed()" aria-label="播放速度">1×</button>'+
    '<button class="anim-btn" id="anim-reset" onclick="PhysAnim.reset()" aria-label="重播">↺</button>'+
   '</div>'+
   '<div id="anim-sliders-slot">'+slidersHtml(cfg)+'</div>'+
   '<div class="mini-note" id="anim-note"></div>'+
  '</div>';
 }

 function calcLedger(cfg, s){
  if(!cfg||!s) return null;
  var t=cfg.type;
  if(t==="collision"){
   var e0=0.5*cfg.m1*cfg.v1*cfg.v1+0.5*cfg.m2*cfg.v2*cfg.v2;
   var ek=0.5*cfg.m1*s.v1*s.v1+0.5*cfg.m2*s.v2*s.v2;
   var q=Math.max(0,e0-ek), tot=Math.max(0.01,e0);
   var pTot=cfg.m1*s.v1+cfg.m2*s.v2;
   return {tagP:"总动量守恒 (p="+pTot.toFixed(1)+" kg·m/s)",okP:true,tagE:cfg.elastic?"机械能守恒":"内损 Q="+q.toFixed(1)+" J",okE:!!cfg.elastic,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["势能 Ep",0,tot,"var(--ok)"],["损耗 Q",q,tot,"var(--err)"]]};
  }
  if(t==="incline"){
   var rad=cfg.ang*Math.PI/180, curH=Math.max(0,cfg.h-s.s*Math.sin(rad)), e0=10*cfg.h, ep=10*curH, ek=Math.max(0,e0-ep), tot=Math.max(0.01,e0);
   return {tagP:"动量不守恒 (有下滑合外力)",okP:false,tagE:"机械能严格守恒",okE:true,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["势能 Ep",ep,tot,"var(--ok)"],["摩擦 Q",0,tot,"var(--err)"]]};
  }
  if(t==="projectile"){
   var g=10, tf=Math.sqrt(2*cfg.h/g), tc=Math.min(s.t,tf), yC=Math.max(0,cfg.h-0.5*g*tc*tc), vy=g*tc;
   var e0=0.5*cfg.v0*cfg.v0+g*cfg.h, ep=g*yC, ek=0.5*(cfg.v0*cfg.v0+vy*vy), tot=Math.max(0.01,e0);
   return {tagP:"水平分动量守恒 (p_x=mv₀)",okP:true,tagE:"机械能严格守恒",okE:true,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["势能 Ep",ep,tot,"var(--ok)"],["损耗 Q",0,tot,"var(--err)"]]};
  }
  if(t==="shm"){
   var ek=0.5*s.v*s.v, ep=0.5*s.w*s.w*s.x*s.x, tot=Math.max(0.001,0.5*s.w*s.w*cfg.A*cfg.A);
   return {tagP:"合外力不为零（动量变化）",okP:false,tagE:"简谐机械能守恒",okE:true,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["势能 Ep",ep,tot,"var(--ok)"],["损耗 Q",0,tot,"var(--err)"]]};
  }
  if(t==="rod"){
   var q=(s.I*s.I*cfg.R)*s.t, ek=0.5*cfg.v*cfg.v, tot=Math.max(0.01,ek+(s.I*s.I*cfg.R)*3.0);
   return {tagP:"外力 F外=F安 维持匀速",okP:true,tagE:"外功全部转化为焦耳热 Q",okE:false,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["电能 Q",q,tot,"var(--err)"],["总增能",ek+q,tot,"var(--ok)"]]};
  }
  if(t==="car"){
   var ek=0.5*cfg.m*s.v*s.v, wEng=cfg.P*s.t, qF=Math.max(0,wEng-ek), tot=Math.max(0.01,cfg.P*3.0);
   return {tagP:"牵引力变化，动量渐增至极值",okP:false,tagE:"机车功 P·t = Ek + W阻",okE:false,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["克阻 Q",qF,tot,"var(--err)"],["总功 Pt",wEng,tot,"var(--ok)"]]};
  }
  if(t==="momentum"){
   var e1=0.5*cfg.m*cfg.v1*cfg.v1, e2=0.5*cfg.m*cfg.v2*cfg.v2, ek=s.hit?e2:e1, q=s.hit?Math.max(0,e1-e2):0, tot=Math.max(0.01,e1);
   return {tagP:"受墙壁外冲量，方向反转",okP:false,tagE:q>0.01?"撞击生热 Q="+q.toFixed(1)+" J":"完全弹性反弹",okE:q<0.01,
    bars:[["动能 Ek",ek,tot,"var(--primary)"],["势能 Ep",0,tot,"var(--ok)"],["碰撞 Q",q,tot,"var(--err)"]]};
  }
  return null;
 }

 function renderLedger(ld){
  var box=document.getElementById("anim-ledger");
  if(!box) return;
  if(!ld){ box.style.display="none"; return; }
  box.style.display="block";
  var hd='<div class="ledger-hd"><span>实时能量/动量账本</span><div>'
   +'<span class="tag '+(ld.okP?'ok':'warn')+'" style="margin-right:4px">'+ld.tagP+'</span>'
   +'<span class="tag '+(ld.okE?'ok':'err')+'">'+ld.tagE+'</span></div></div>';
  var rows=ld.bars.map(function(b){
   var pct=Math.max(0,Math.min(100,b[1]/b[2]*100));
   return '<div class="ledger-row"><span class="ledger-lbl">'+b[0]+'</span>'
    +'<div class="ledger-track"><div class="ledger-fill" style="width:'+pct.toFixed(1)+'%;background:'+b[3]+'"></div></div>'
    +'<span class="ledger-val">'+b[1].toFixed(1)+' J</span></div>';
  }).join("");
  box.innerHTML=hd+rows;
 }

 function redrawScene(){
  if(!cur) return;
  var stage=document.getElementById("anim-stage");
  if(!stage) return;
  stage.innerHTML='<svg class="anim-svg" viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" role="img">'+AR+cur.m.draw(cur.cfg)+'</svg>';
  var refs={},nodes=stage.querySelectorAll("[data-k]");
  for(var i=0;i<nodes.length;i++) refs[nodes[i].getAttribute("data-k")]=nodes[i];
  cur.refs=refs;
  cur.dur=cur.m.dur(cur.cfg);
  var r0=cur.m.read(cur.m.step(0,cur.cfg),cur.cfg),cells=[];
  for(var j=0;j<r0.length;j++) cells.push('<div class="anim-cell"><b data-r="'+j+'">'+r0[j][1]+'</b><span>'+r0[j][0]+'</span></div>');
  if(cur.readout) cur.readout.innerHTML=cells.join("");
  cur.readEls=cur.readout?cur.readout.querySelectorAll("[data-r]"):[];
  renderLedger(calcLedger(cur.cfg, cur.m.step(0,cur.cfg)));
 }

 function mount(id){
  stop();
  var base=getBaseCfg(id);
  var cfg=base?cloneCfg(base):null, m=cfg?MODELS[cfg.type]:null;
  if(!cfg||!m) return;
  var hasPredict=!!PREDICTS[cfg.type];
  cur={id:id,baseCfg:cloneCfg(base),cfg:cfg,m:m,dur:m.dur(cfg),t:0,speed:1,playing:!hasPredict,predicted:!hasPredict,refs:{},
   readout:document.getElementById("anim-readout"),seek:document.getElementById("anim-seek"),
   note:document.getElementById("anim-note")};
  redrawScene();
  if(cur.note) cur.note.textContent="先用上方问题预测物理规律，再拖动滑块改参数对比结果！";
  paint();
  last=0;
  if(cur.playing) raf=requestAnimationFrame(loop);
 }

 function pickPredict(idx){
  if(!cur) return;
  var p=PREDICTS[cur.cfg.type]; if(!p) return;
  cur.predicted=true;
  var box=document.getElementById("anim-predict");
  if(box){
   var btns=box.querySelectorAll("button[data-pidx]");
   for(var i=0;i<btns.length;i++){
    btns[i].disabled=true;
    if(i===p.ans) btns[i].className="ok";
    else if(i===idx) btns[i].className="no";
   }
   var fb=document.getElementById("anim-predict-fb");
   if(fb) fb.innerHTML=(idx===p.ans?'<b style="color:var(--ok)">直觉准确！</b> ':'<b style="color:var(--err)">直觉纠偏：</b> ')+p.exp;
  }
  cur.t=0; cur.playing=true; last=0;
  if(!raf) raf=requestAnimationFrame(loop);
  paint();
 }

 function skipPredict(){
  if(!cur) return;
  cur.predicted=true;
  var box=document.getElementById("anim-predict");
  if(box) box.style.display="none";
  cur.playing=true; last=0;
  if(!raf) raf=requestAnimationFrame(loop);
  paint();
 }

 function setParam(key, val){
  if(!cur) return;
  cur.cfg[key]=Number(val);
  var sls=SLIDERS[cur.cfg.type]||[];
  for(var i=0;i<sls.length;i++){
   if(sls[i].k===key){
    var el=document.querySelector('[data-pv="'+key+'"]');
    if(el) el.textContent=formatParamVal(sls[i], cur.cfg[key]);
   }
  }
  cur.t=0; cur.playing=true; last=0;
  redrawScene();
  paint();
  if(!raf) raf=requestAnimationFrame(loop);
 }

 function toggleFlag(key){
  if(!cur) return;
  cur.cfg[key]=!cur.cfg[key];
  var slSlot=document.getElementById("anim-sliders-slot");
  if(slSlot) slSlot.innerHTML=slidersHtml(cur.cfg);
  cur.t=0; cur.playing=true; last=0;
  redrawScene();
  paint();
  if(!raf) raf=requestAnimationFrame(loop);
 }

 function resetParams(){
  if(!cur||!cur.baseCfg) return;
  cur.cfg=cloneCfg(cur.baseCfg);
  var slSlot=document.getElementById("anim-sliders-slot");
  if(slSlot) slSlot.innerHTML=slidersHtml(cur.cfg);
  cur.t=0; cur.playing=true; last=0;
  redrawScene();
  paint();
  if(!raf) raf=requestAnimationFrame(loop);
 }

 function paint(){
  if(!cur) return;
  var s=cur.m.step(cur.t,cur.cfg);
  var set=function(k,o){var el=cur.refs[k];if(!el)return;for(var a in o){if(o.hasOwnProperty(a))el.setAttribute(a,o[a]);}};
  cur.m.pose(s,cur.cfg,set);
  var rows=cur.m.read(s,cur.cfg);
  for(var i=0;i<rows.length&&i<cur.readEls.length;i++) cur.readEls[i].textContent=rows[i][1];
  renderLedger(calcLedger(cur.cfg, s));
  if(cur.seek) cur.seek.value=String(Math.round(cur.t/Math.max(0.01,cur.dur)*1000));
  var pb=document.getElementById("anim-play");
  if(pb) pb.textContent=cur.playing?"||":">";
 }

 function loop(ts){
  if(!cur){raf=0;return;}
  if(!last) last=ts;
  var dt=(ts-last)/1000; last=ts;
  if(dt>0.12) dt=0.12;
  if(cur.playing){
   cur.t+=dt*cur.speed;
   if(cur.t>=cur.dur){cur.t=cur.dur;cur.playing=false;}
  }
  paint();
  if(cur.playing) raf=requestAnimationFrame(loop); else raf=0;
 }

 function stop(){if(raf){cancelAnimationFrame(raf);raf=0;}cur=null;last=0;}

 function toggle(){
  if(!cur) return;
  if(!cur.playing&&cur.t>=cur.dur-0.001) cur.t=0;
  cur.playing=!cur.playing; last=0;
  if(cur.playing&&!raf) raf=requestAnimationFrame(loop);
  paint();
 }
 function seek(v){
  if(!cur) return;
  cur.playing=false;
  cur.t=Math.max(0,Math.min(cur.dur,Number(v)/1000*cur.dur));
  paint();
 }
 function speed(){
  if(!cur) return;
  cur.speed=cur.speed===1?0.5:(cur.speed===0.5?2:1);
  var b=document.getElementById("anim-spd"); if(b) b.textContent=cur.speed+"×";
 }
 function reset(){
  if(!cur) return;
  cur.t=0;cur.playing=true;last=0;
  if(!raf) raf=requestAnimationFrame(loop);
  paint();
 }

 window.PhysAnim={has:has,html:html,mount:mount,stop:stop,toggle:toggle,seek:seek,speed:speed,reset:reset,
  pickPredict:pickPredict,skipPredict:skipPredict,setParam:setParam,toggleFlag:toggleFlag,resetParams:resetParams,
  MAP:MAP,PREDICTS:PREDICTS,SLIDERS:SLIDERS,calcLedger:calcLedger};
})();
