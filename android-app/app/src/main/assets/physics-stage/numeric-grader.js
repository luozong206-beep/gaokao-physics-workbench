(function(global){
 "use strict";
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
 if (typeof module !== "undefined" && module.exports) module.exports = NumericGrader;
})(typeof globalThis !== "undefined" ? globalThis : window);
