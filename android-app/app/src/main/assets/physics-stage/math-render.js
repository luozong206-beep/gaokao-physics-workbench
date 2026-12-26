/* Standalone Paper & Ink LaTeX / Markdown / Math Renderer */
(function (global) {
 "use strict";
 const _katex = global.katex;
 const esc = s => String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
 // 不可信数据（导入备份）进入内联 onclick 前，只允许安全 ID 字符，彻底堵死属性逃逸
 const safeId = s => /^[A-Za-z0-9_-]{1,48}$/.test(String(s==null?"":s)) ? String(s) : "";
 // 拍照图片只接受本机压缩产生的 data URL，拒绝 javascript:/http:/file: 等外链
 const safeImg = u => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u==null?"":u)) ? String(u) : "";
 // 列表摘要用：把裸 LaTeX 命令去掉再截断，避免半截公式或源码外露
 
 const stripTex = s => String(s==null?"":s).replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,"$1/$2").replace(/÷/g,"/").replace(/\\[A-Za-z]+/g,"").replace(/[{}]/g,"").replace(/[$^_\\]/g,"");

 const U_SUP={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-","⁺":"+","ⁿ":"n","ⁱ":"i"};
 const U_SUB={"₀":"0","₁":"1","₂":"2","₃":"3","₄":"4","₅":"5","₆":"6","₇":"7","₈":"8","₉":"9","₊":"+","₋":"-","ₓ":"x","ₙ":"n","ₘ":"m"};
 const U_FRAC={"½":["1","2"],"⅓":["1","3"],"⅔":["2","3"],"¼":["1","4"],"¾":["3","4"],"⅕":["1","5"],"⅖":["2","5"],"⅗":["3","5"],"⅘":["4","5"],"⅙":["1","6"],"⅚":["5","6"],"⅛":["1","8"],"⅜":["3","8"],"⅝":["5","8"],"⅞":["7","8"]};
 const U_GREEK={"Δ":"\\Delta ","Φ":"\\Phi ","Ω":"\\Omega ","α":"\\alpha ","β":"\\beta ","γ":"\\gamma ","ε":"\\varepsilon ","η":"\\eta ","θ":"\\theta ","λ":"\\lambda ","μ":"\\mu ","ν":"\\nu ","π":"\\pi ","ρ":"\\rho ","σ":"\\sigma ","τ":"\\tau ","φ":"\\varphi ","ω":"\\omega "};
 const U_TRIG=/[÷√∛∜½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿⁱ₀₁₂₃₄₅₆₇₈₉₊₋ₓₙₘ]/;
 const CMD_ARG_FOLLOW=new Set(["Delta","Phi","Omega","Sigma","Pi","Theta","Lambda","Gamma","alpha","beta","gamma","delta","epsilon","varepsilon","zeta","eta","theta","vartheta","kappa","lambda","mu","nu","xi","pi","rho","sigma","tau","upsilon","phi","varphi","chi","psi","omega","bar","vec","hat","dot","ddot","tilde","overline","underline","frac","dfrac","tfrac","sqrt","sin","cos","tan","cot","arcsin","arccos","arctan","le","ge","neq","ne","approx","propto","times","cdot","div","sum","to","rightarrow","leftarrow","pm","mp"]);

 function convertSqrtParens(s){
  let out="",i=0;
  while(i<s.length){
   const ch=s[i];
   if(ch!=="√"&&ch!=="∛"&&ch!=="∜"){ out+=ch; i++; continue; }
   const idx=ch==="∛"?"3":(ch==="∜"?"4":"");
   i++;
   while(s[i]===" "||s[i]==="\u00a0") i++;
   let body=null;
   if(s[i]==="("){
    let d=1,j=i+1;
    while(j<s.length&&d>0){
     if(s[j]==="(") d++;
     else if(s[j]===")"){ d--; if(d===0) break; }
     j++;
    }
    if(d===0){ body=s.slice(i+1,j); i=j+1; }
   }else if(s[i]==="{"){
    let d=1,j=i+1;
    while(j<s.length&&d>0){
     if(s[j]==="\\"){ j+=2; continue; }
     if(s[j]==="{") d++;
     else if(s[j]==="}"){ d--; if(d===0) break; }
     j++;
    }
    if(d===0){ body=s.slice(i+1,j); i=j+1; }
   }else{
    const m=/^[A-Za-z0-9₀-₉]+/.exec(s.slice(i));
    if(m){ body=m[0]; i+=m[0].length; }
   }
   if(body===null){ out+="\\sqrt{}"; continue; }
   out+=(idx?("\\sqrt["+idx+"]{"+convertSqrtParens(body)+"}"):("\\sqrt{"+convertSqrtParens(body)+"}"));
  }
  return out;
 }

 function toKatexTex(raw){
  let s=String(raw==null?"":raw).trim();
  // 兼容 \pu{5 m/s^2}
  s=s.replace(/\\pu\{([^{}]*)\}/g,(_,body)=>{
   const clean=body.trim().replace(/\s+/g,"\\;").replace(/\^([0-9+-]+)/g,"^{$1}");
   return "\\mathrm{"+clean+"}";
  });
  // 核素表示：⁴₂He、⁰₋₁e、¹²₆C
  s=s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)([₀₁₂₃₄₅₆₇₈₉₋₊]+)(He|Th|Pa|Kr|Ba|Cs|Sr|Xe|Li|Be|Ne|Na|Mg|Al|Si|Cl|Ar|Ca|Fe|Cr|Ra|Po|Rn|Bi|Pb|Pu|Am|U|C|N|O|H|Y|e|p|n)\b/g,(_,a,b,sym)=>{
   const sup=[...a].map(c=>U_SUP[c]||c).join("");
   const sub=[...b].map(c=>U_SUB[c]||c).join("");
   return "{}^{"+sup+"}_{"+sub+"}\\mathrm{"+sym+"}";
  });
  // 幂次里的 ÷ 与圆括号：r^{3÷2}、^(t÷T)
  s=s.replace(/\^\{([^{}]+)÷([^{}]+)\}/g,"^{$1/$2}");
  s=s.replace(/\^\(([^()]+)÷([^()]+)\)/g,"^{$1/$2}");
  s=s.replace(/\^\(([^()]+)\)/g,"^{$1}");
  // 保护已有的 \text{} / \mathrm{}
  const held=[];
  const holdM=m=>"\x01H"+(held.push(m)-1)+"\x02";
  s=s.replace(/\\(?:text|mathrm)\{[^{}]*\}/g,holdM);
  // 粘连三角函数（如 Flcosα、BILsinθ、Emsinωt）在变量下标前拆分
  s=s.replace(/(^|[^\\])(arcsin|arccos|arctan|sin|cos|tan|cot)(?![A-Za-z])/g,"$1\\$2 ");
  // 带数值的物理单位（含 cm³、kg/m³、m/s² 等，支持前面是普通数字或 10⁵ 这类 Unicode 指数）
  s=s.replace(/((?:\d|[⁰¹²³⁴⁵⁶⁷⁸⁹])\s*)(kg\/m³|g\/cm³|km\/s|m\/s²|m\/s|kg·m\/s|N·m|N\/kg|rad\/s|eV|Pa|Hz|Wb|km|cm³|m³|cm²|m²|cm|mm|kg|m|s²|s|N|J|W|V|A|Ω)(?![A-Za-z\u4e00-\u9fa5₀-₉_])/g,(_,pre,u)=>{
   const cu=u.replace(/·/g,"\\cdot ").replace(/Ω/g,"\\Omega ").replace(/²/g,"^{2}").replace(/³/g,"^{3}");
   const su=cu.replace(/([A-Za-z]+)\^\{([0-9]+)\}$/,"\\mathrm{$1}^{$2}");
   return pre+"\\,"+(su===cu?"\\mathrm{"+cu+"}":su);
  });
  // 物理常见中文下标（V_气1、F合、P出）与 Ek₁、Ep、Em、Ig、Rg、R_total
  s=s.replace(/([A-Za-z])_([\u4e00-\u9fa5]+)([₀-₉0-9]*)/g,(_,v,sub,num)=>{
   const numNorm=num?[...num].map(c=>U_SUB[c]||c).join(""):"";
   return v+"_{\\text{"+sub+"}"+numNorm+"}";
  });
  s=s.replace(/(^|[^A-Za-z\\])([A-Za-z])(合|外|内|出|入|损|机|总|拉|浮|压|船|水|气|相对|其他|甲|乙|丙|丁|行|地|带|停|牵|阻|安|热|光|max|min)([₀-₉0-9]*)(?![A-Za-z\u4e00-\u9fa5])/g,(_,pre,v,sub,num)=>{
   const numNorm=num?[...num].map(c=>U_SUB[c]||c).join(""):"";
   if(sub==="max"||sub==="min") return pre+v+"_{\\"+sub+numNorm+"}";
   return pre+v+"_{\\text{"+sub+"}"+numNorm+"}";
  });
  s=s.replace(/(^|[^A-Za-z\\])E([kpm])([₀-₉0-9]+)(?![A-Za-z])/g,(_,pre,a,num)=>pre+"E_{"+a+[...num].map(c=>U_SUB[c]||c).join("")+"}");
  s=s.replace(/(^|[^A-Za-z\\])E([kpm])(?![A-Za-z])/g,"$1E_$2");
  s=s.replace(/(^|[^A-Za-z\\])([IR])g(?![A-Za-z])/g,"$1$2_g");
  s=s.replace(/_([A-Za-z]{2,})(?![A-Za-z}])/g,(_,sub)=>(sub==="max"||sub==="min")?"_{\\"+sub+"}":"_{"+sub+"}");
  s=s.replace(/_{max}/g,"_{\\max}").replace(/_{min}/g,"_{\\min}");
  // Unicode 上下标
  s=s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿⁱ]+/g,run=>"^{"+[...run].map(c=>U_SUP[c]||"").join("")+"}");
  s=s.replace(/[₀-₉₊₋ₓₙₘ]+/g,run=>"_{"+[...run].map(c=>U_SUB[c]||"").join("")+"}");
  s=s.replace(/([A-Za-z0-9α-ω}])_\{([^{}]+)\}_\{([^{}]+)\}/g,"$1_{$2$3}");
  // 恢复 \text/\mathrm 后再包裹其余裸中文（如 \frac{位移}{时间}、v_{船}）
  s=s.replace(/\x01H(\d+)\x02/g,(_,idx)=>held[Number(idx)]);
  held.length=0;
  s=s.replace(/\\(?:text|mathrm)\{[^{}]*\}/g,holdM);
  s=s.replace(/[\u4e00-\u9fa5]+/g,m=>"\\text{"+m+"}");
  s=s.replace(/\x01H(\d+)\x02/g,(_,idx)=>held[Number(idx)]);
  // Unicode 分数与根号
  s=s.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g,c=>{ const f=U_FRAC[c]; return "\\frac{"+f[0]+"}{"+f[1]+"}"; });
  s=convertSqrtParens(s);
  // 运算符与希腊字母（÷ 与 \div 统一转为竖式分式 \frac{...}{...}）
  s=s.replace(/×/g,"\\times ").replace(/·/g,"\\cdot ");
  s=s.replace(/≤/g,"\\le ").replace(/≥/g,"\\ge ").replace(/≠/g,"\\neq ").replace(/≈/g,"\\approx ").replace(/∝/g,"\\propto ").replace(/→/g,"\\rightarrow ").replace(/←/g,"\\leftarrow ");
  s=s.replace(/[ΔΦΩαβγζηθλμνπρστυφωε]/g,c=>U_GREEK[c]||c);
  s=s.replace(/\\(?:text|mathrm)\{\s*℃\s*\}/g,"^{\\circ}\\mathrm{C}").replace(/℃/g,"^{\\circ}\\mathrm{C}");
  s=s.replace(/′/g,"'").replace(/−/g,"-").replace(/°/g,"^\\circ ");
  s=convertDivToFrac(s);
  return s;
 }

 function stripOuterParen(t){
  t=t.trim();
  if(t.length>=2&&t[0]==="("&&t[t.length-1]===")"){
   let d=0;
   for(let i=0;i<t.length;i++){
    if(t[i]==="(") d++;
    else if(t[i]===")"){
     d--;
     if(d===0) return i===t.length-1?t.slice(1,-1).trim():t;
    }
   }
  }
  return t;
 }
 const FRAC_SEP_CMDS=new Set(["le","ge","neq","ne","approx","propto","rightarrow","leftarrow","to","implies","Rightarrow","Leftrightarrow"]);
 function convertDivToFrac(s){
  s=s.replace(/\\div(?![A-Za-z])/g,"÷");
  let guard=0;
  while(s.indexOf("÷")>=0&&guard++<40){
   const idx=s.indexOf("÷");
   let p=idx-1,b=0,pr=0,br=0;
   while(p>=0){
    const ch=s[p];
    if(ch==="}"){ b++; p--; continue; }
    if(ch==="{"){ if(b>0){ b--; p--; continue; } break; }
    if(ch===")"){ pr++; p--; continue; }
    if(ch==="("){ if(pr>0){ pr--; p--; continue; } break; }
    if(ch==="]"){ br++; p--; continue; }
    if(ch==="["){ if(br>0){ br--; p--; continue; } break; }
    if(b===0&&pr===0&&br===0){
     if((ch===","||ch===";")&&p>0&&s[p-1]==="\\"){ p-=2; continue; }
     if(/[=<>+,;:|!~\r\n，。、；：（？！]|-(?!\})/.test(ch)) break;
     const subLeft=s.slice(0,p+1);
     if(/\\(?:le|ge|neq|ne|approx|propto|rightarrow|leftarrow|to|implies|Rightarrow|Leftrightarrow)\s*$/.test(subLeft)) break;
     if(/(?:^|[^_^])\\text\{[^{}]*\}\s*$/.test(subLeft)) break;
    }
    p--;
   }
   let leftStart=p+1;
   while(leftStart<idx&&s[leftStart]===" ") leftStart++;
   const numRaw=s.slice(leftStart,idx);

   let q=idx+1;
   while(q<s.length&&s[q]===" ") q++;
   b=0; pr=0; br=0;
   while(q<s.length){
    const ch=s[q];
    if(ch==="{"){ b++; q++; continue; }
    if(ch==="}"){ if(b>0){ b--; q++; continue; } break; }
    if(ch==="("){ pr++; q++; continue; }
    if(ch===")"){ if(pr>0){ pr--; q++; continue; } break; }
    if(ch==="["){ br++; q++; continue; }
    if(ch==="]"){ if(br>0){ br--; q++; continue; } break; }
    if(b===0&&pr===0&&br===0){
     if(/[=<>+,;:|÷~\r\n，。、；：）？！]|-(?!\})/.test(ch)) break;
     if(ch==="\\"){
      if(s[q+1]===","||s[q+1]===";"){
       if(/^\\[,;]\s*\\mathrm\{eV\}/.test(s.slice(q))) break;
       q+=2; continue;
      }
      const cm=/^\\([A-Za-z]+)/.exec(s.slice(q));
      if(cm){
       const cmd=cm[1];
       if(FRAC_SEP_CMDS.has(cmd)||cmd==="cdot") break;
       if(cmd==="times"){
        const beforeTrim=s.slice(idx+1,q).trim();
        const afterTimes=s.slice(q+6);
        if(/[0-9]$/.test(beforeTrim)&&/^\s*10(?:\^|\s|$)/.test(afterTimes)){ q+=6; continue; }
        break;
       }
       if((cmd==="mathrm"||cmd==="text")&&q>0&&s[q-1]===" "){
        const prevBeforeSp=s.slice(idx+1,q-1).trim();
        if(!/[0-9]$/.test(prevBeforeSp)) break;
       }
       q+=1+cmd.length;
       continue;
      }
     }
     if(ch===" "){
      const prevSlice=s.slice(idx+1,q);
      const nextSlice=s.slice(q+1);
      if(/\\(?:arcsin|arccos|arctan|sin|cos|tan|cot|times|Delta|Phi|Omega|alpha|beta|gamma|delta|theta|lambda|mu|nu|pi|rho|sigma|tau|phi|varphi|omega|sqrt)\s*$/.test(prevSlice)&&
        /^\s*[A-Za-z0-9(\[{ΔΦΩα-ω\\]/.test(nextSlice)){ q++; continue; }
      if(/[0-9]$/.test(prevSlice)&&/^(?:\\,\s*)?\\mathrm\{(?:kg|g|m|s|cm|mm|km|N|J|W|V|A|Ω|Pa|Hz|Wb|rad)/.test(nextSlice)){ q++; continue; }
      break;
     }
    }
    q++;
   }
   let rightEnd=q;
   while(rightEnd>idx+1&&s[rightEnd-1]===" ") rightEnd--;
   const denRaw=s.slice(idx+1,rightEnd);
   const num=stripOuterParen(numRaw), den=stripOuterParen(denRaw);
   if(!num||!den){
    s=s.slice(0,idx)+"\\div "+s.slice(idx+1);
   }else{
    s=s.slice(0,leftStart)+"\\frac{"+num+"}{"+den+"}"+s.slice(rightEnd);
   }
  }
  return s;
 }

 function texToHtml(src,display){
  if(src==null||src==="") return "";
  const tex=toKatexTex(src);
  try{
   return _katex.renderToString(tex,{displayMode:!!display,output:"html",throwOnError:false,strict:false});
  }catch(_){
   return '<span class="tex">'+esc(String(src))+'</span>';
  }
 }
 function latexToHtml(src){ return texToHtml(src,false); }
 function renderEq(raw){
  if(!raw) return "";
  const s=String(raw);
  if(/^\s*<svg[\s>]/i.test(s)) return s;
  return texToHtml(s,true);
 }

 function readBalancedBrace(s,pos){
  if(s[pos]!=="{") return pos;
  let d=1,j=pos+1;
  while(j<s.length&&d>0){
   if(s[j]==="\\"){ j+=2; continue; }
   if(s[j]==="{") d++;
   else if(s[j]==="}") d--;
   j++;
  }
  return j;
 }
 function isRightMathChar(c){
  return /[A-Za-z0-9_^=+\-−*/÷×·().|<>≤≥≈∝:'′°ΔΦΩα-ω₀-₉₊₋ₙₘₓ⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿⁱ½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞√∛∜]/.test(c);
 }
 function isLeftMathChar(c){
  return /[A-Za-z0-9_^{}=+\-−*/÷×·().|<>≤≥≈∝'′°ΔΦΩα-ω₀-₉₊₋ₙₘₓ⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿⁱ½⅓⅔¼¾√]/.test(c);
 }
 function isChineseChar(c){ return /[\u4e00-\u9fa5]/.test(c); }

 function extractNakedLatex(str,holdFn){
  let s=str.replace(/_{2,}/g,m=>"\x01UL"+m.length+"\x02");
  let out="",i=0;
  while(i<s.length){
   if(s[i]==="\x01"){
    const end=s.indexOf("\x02",i);
    if(end>=0){ out+=s.slice(i,end+1); i=end+1; continue; }
   }
   let anchorHit=false;
   if(s[i]==="\\"&&(/[A-Za-z% \;,]/.test(s[i+1]||""))) anchorHit=true;
   else if((s[i]==="_"||s[i]==="^")&&(s[i+1]==="{"||s[i+1]==="(")) anchorHit=true;
   else if(s[i]==="_"&&/[\u4e00-\u9fa5]/.test(s[i+1]||"")) anchorHit=true;
   else if(/[A-Za-z0-9α-ω]/.test(s[i])&&((s[i+1]==="_"&&(s[i+2]==="{"||/[A-Za-z0-9\u4e00-\u9fa5]/.test(s[i+2]||"")))||(s[i+1]==="^"&&(s[i+2]==="{"||s[i+2]==="("||/[A-Za-z0-9]/.test(s[i+2]||""))))) anchorHit=true;
   else if(s[i]==="÷") anchorHit=true;
   if(!anchorHit){ out+=s[i]; i++; continue; }

   let leftCut=out.length;
   while(leftCut>0){
    const c=out[leftCut-1];
    if(c==="\x02") break;
    if(c==="}"){
     let d=1,p=leftCut-2;
     while(p>=0&&d>0){ if(out[p]==="}") d++; else if(out[p]==="{") d--; p--; }
     if(d===0){ leftCut=p+1; continue; }
     break;
    }
    if(isLeftMathChar(c)){ leftCut--; continue; }
    if(c===" "&&leftCut>=2&&(isLeftMathChar(out[leftCut-2])||(/[A-Za-z]/.test(out[leftCut-3]||"")&&isChineseChar(out[leftCut-2])))){ leftCut--; continue; }
    if(isChineseChar(c)&&leftCut>=2&&(isChineseChar(out[leftCut-2])||/[A-Za-z]/.test(out[leftCut-2]))){
     let p=leftCut-1,steps=0;
     while(p>0&&isChineseChar(out[p-1])&&steps<3){ p--; steps++; }
     if(p>0&&/[A-Za-z]/.test(out[p-1])&&(p-2<0||!/[A-Za-z]/.test(out[p-2]))){ leftCut=p-1; continue; }
    }
    break;
   }
   while(leftCut<out.length&&(out[leftCut]===" "||out[leftCut]===":"||out[leftCut]===")"||out[leftCut]===".")) leftCut++;
   const prefix=out.slice(leftCut);
   out=out.slice(0,leftCut);

   let j=i,lastCmd="";
   while(j<s.length){
    const ch=s[j];
    if(ch==="\x01") break;
    if(ch==="{"){ j=readBalancedBrace(s,j); lastCmd=""; continue; }
    if(ch==="\\"){
     j++;
     if(j<s.length&&/[A-Za-z]/.test(s[j])){
      const st=j;
      while(j<s.length&&/[A-Za-z]/.test(s[j])) j++;
      lastCmd=s.slice(st,j);
      if(s[j]==="["){ const bEnd=s.indexOf("]",j); if(bEnd>=0&&bEnd-j<8) j=bEnd+1; }
     }else if(j<s.length){ j++; lastCmd=""; }
     continue;
    }
    if(isRightMathChar(ch)){
     if(ch==="."&&(!s[j+1]||!/[0-9]/.test(s[j+1]))) break;
     j++; lastCmd=""; continue;
    }
    if(ch==="_"&&/[\u4e00-\u9fa5]/.test(s[j+1]||"")){ j++; continue; }
    if(isChineseChar(ch)&&(s[j-1]==="_"||isChineseChar(s[j-1]))){ j++; continue; }
    if(ch===" "){
     const next=s.slice(j+1);
     if(/^(?:[=+\-−*/÷×·<>≤≥≈∝\\^_]|(?:kg\/m³|g\/cm³|eV|kg·m\/s|N·m|N\/kg|km\/s|m\/s²|m\/s|rad\/s|Pa|Hz|Wb|km|cm³|cm²|cm|mm|kg|m³|m²|s²|m|s|N|J|W|V|A|Ω)(?![A-Za-z\u4e00-\u9fa5]))/.test(next)||
       (s[j-1]==="="||s[j-1]==="+"||s[j-1]==="-")||
       (/[=+\-−÷×·<>≤≥≈∝]/.test(s[j-1]||"")&&/^[A-Za-z0-9(\[{√½⅓⅔¼¾⅕⅖⅗⅘ΔΦΩ\u0391-\u03c9]/.test(next))||
       ((lastCmd&&CMD_ARG_FOLLOW.has(lastCmd)||/(?:arcsin|arccos|arctan|sin|cos|tan|cot)$/.test(s.slice(i,j)))&&/^[A-Za-z0-9(\[{ΔΦΩα-ω]/.test(next))){ j++; continue; }
     break;
    }
    if(isChineseChar(ch)&&/[A-Za-z]/.test(s[j-1]||"")&&/^(?:[=+\-−×·÷⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉\)\],;，。、；：↑↓→⇒\s]|$)/.test(s.slice(j+1))&&"合外内出入损机总拉浮压船水气甲乙丙丁行地带停牵阻安热光".indexOf(ch)>=0){ j++; continue; }
    if(isChineseChar(ch)&&s[j-1]===" "&&s[j-2]==="\\"&&s[j+1]==="\\"){ j++; continue; }
    break;
   }
   while(j>i&&(s[j-1]===" "||s[j-1]==="."||s[j-1]===":")) j--;
   const expr=prefix+s.slice(i,j);
   out+=holdFn(expr);
   i=j;
  }
  return out.replace(/\x01UL(\d+)\x02/g,(_,n)=>"_".repeat(Number(n)));
 }

 function renderLatexInMd(md){
  if(!md) return "";
  const slots=[];
  const hold=html=>{ slots.push(html); return "\x01EQ"+(slots.length-1)+"\x02"; };
  const process=text=>String(text)
   .replace(/\$\$([\s\S]*?)\$\$/g,(_,e)=>hold(texToHtml(e,true)))
   .replace(/\\\[([\s\S]*?)\\\]/g,(_,e)=>hold(texToHtml(e,true)))
   .replace(/\\\(([\s\S]*?)\\\)/g,(_,e)=>hold(texToHtml(e,false)))
   .replace(/\$([^$\n]+)\$/g,(_,e)=>hold(texToHtml(e,false)));
  const parts=String(md).split(/(\x60{3}[\s\S]*?\x60{3}|\x60[^\x60\n]*\x60)/);
  let out="";
  for(let k=0;k<parts.length;k++) out+=(k%2===1)?parts[k]:process(parts[k]);
  return {text:out,restore:html=>html.replace(/\x01EQ(\d+)\x02/g,(_,i)=>slots[Number(i)]||"")};
 }

 function renderMathText(s){
  if(!s) return "";
  if(/^\s*<svg[\s>]/i.test(String(s))) return String(s);
  const r=renderLatexInMd(String(s));
  const extra=[];
  const putHtml=h=>{ const i=extra.push(h)-1; return "\x01BX"+i+"\x02"; };
  let guarded=extractNakedLatex(r.text,expr=>putHtml(texToHtml(expr,false)));
  guarded=guarded.replace(/_{2,}/g,m=>"\x01UL"+m.length+"\x02");
  guarded=guarded.split(/(\x01EQ\d+\x02|\x01BX\d+\x02|\x01UL\d+\x02)/).map(part=>{
   if(!part||part.charCodeAt(0)===1) return part;
   return part.split(/([\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef])/).map(seg=>{
    if(!seg||/[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(seg)) return seg;
    const mm=/^(\s*)([\s\S]*?)(\s*)$/.exec(seg);
    const core=mm?mm[2]:seg;
    if(!core||!U_TRIG.test(core)||core.indexOf("\\")>=0||core.indexOf("\x60")>=0||core.indexOf("\x01")>=0) return seg;
    const k=texToHtml(core,false);
    return (mm[1]||"")+putHtml(k)+(mm[3]||"");
   }).join("");
  }).join("");
  guarded=guarded.replace(/\x01UL(\d+)\x02/g,(_,n)=>"_".repeat(Number(n)));
  let html=esc(guarded).replace(/\n+/g,"<br>");
  html=html.replace(/\x01BX(\d+)\x02/g,(_,i)=>extra[Number(i)]||"");
  return r.restore(html);
 }
 
 function renderRich(md){
  if(!md) return "";
  return esc(md).split(/\n+/).map(p=>'<p>'+p+'</p>').join("");
 }

 function mdSplitRow(line){
  return line.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(c=>c.trim());
 }
 function mdTables(html){
  const lines=html.split("\n"), out=[];
  let i=0, inFence=false;
  while(i<lines.length){
   const l=lines[i];
   if(/^\s*```/.test(l)){ inFence=!inFence; out.push(l); i++; continue; }
   if(!inFence && /^\s*\|.*\|\s*$/.test(l) && i+1<lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i+1])){
    const head=mdSplitRow(l);
    i+=2;
    const rows=[];
    while(i<lines.length && /^\s*\|.*\|\s*$/.test(lines[i])){ rows.push(mdSplitRow(lines[i])); i++; }
    out.push('<div class="md-table-wrap"><table><thead><tr>'+
     head.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
     rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+
     '</tbody></table></div>');
   }else{ out.push(l); i++; }
  }
  return out.join("\n");
 }

 function renderMd(md){
  if(!md) return "";
  const latexed=renderLatexInMd(md);
  const ux=[];
  const holdU=expr=>"\x01UX"+(ux.push(texToHtml(expr,false))-1)+"\x02";
  const usrc=String(latexed.text).split(/(\x60{3}[\s\S]*?\x60{3}|\x60[^\x60\n]*\x60)/).map((chunk,idx)=>{
   if(idx%2===1) return chunk;
   let t=chunk.split(/(\x01EQ\d+\x02)/).map(p=>(!p||p.charCodeAt(0)===1)?p:extractNakedLatex(p,holdU)).join("");
   t=t.replace(/_{2,}/g,m=>"\x01UL"+m.length+"\x02");
   t=t.split(/(\x01EQ\d+\x02|\x01UX\d+\x02|\x01UL\d+\x02)/).map(p=>{
    if(!p||p.charCodeAt(0)===1) return p;
    return p.split(/([\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef])/).map(seg=>{
     if(!seg||/[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(seg)) return seg;
     const mm=/^(\s*)([\s\S]*?)(\s*)$/.exec(seg);
     const core=mm?mm[2]:seg;
     if(!core||!U_TRIG.test(core)||core.indexOf("\\")>=0||core.indexOf("\x60")>=0||core.indexOf("\x01")>=0) return seg;
     return (mm[1]||"")+holdU(core)+(mm[3]||"");
    }).join("");
   }).join("");
   return t.replace(/\x01UL(\d+)\x02/g,(_,n)=>"_".repeat(Number(n)));
  }).join("");
  let out=esc(usrc);
  out=mdTables(out);
  const pre=c=>'<pre style="white-space:pre-wrap;background:var(--card-alt);padding:8px;border-radius:8px">'+c+'</pre>';
  out=out
   .replace(/\x60{3}[a-zA-Z0-9+#-]*\r?\n([\s\S]*?)\x60{3}/g,(_,c)=>pre(c))
   .replace(/\x60{3}([\s\S]*?)\x60{3}/g,(_,c)=>pre(c))
   .replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
   .replace(/^### (.+)$/gm,'<h4 style="margin:10px 0 4px">$1</h4>')
   .replace(/^## (.+)$/gm,'<h3 style="margin:12px 0 5px">$1</h3>')
   .replace(/^[-*] (.+)$/gm,'• $1')
   .split(/\n+/).map(p=>{ const t=p.trim(); return t.startsWith('<')||/^\x01EQ\d+\x02$/.test(t)?p:'<p>'+p+'</p>'; }).join("");
  out=out.replace(/\x01UX(\d+)\x02/g,(_,i)=>ux[Number(i)]||"");
  return latexed.restore(out);
 }


 const PhysRender = {
  esc: esc,
  safeId: safeId,
  safeImg: safeImg,
  stripTex: stripTex,
  toKatexTex: toKatexTex,
  texToHtml: texToHtml,
  latexToHtml: latexToHtml,
  renderEq: renderEq,
  renderMathText: renderMathText,
  renderRich: renderRich,
  renderMd: renderMd
 };
 global.PhysRender = PhysRender;
 if (typeof module !== "undefined" && module.exports) module.exports = PhysRender;
})(typeof globalThis !== "undefined" ? globalThis : window);
