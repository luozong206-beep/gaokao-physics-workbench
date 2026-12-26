(function(global){
 "use strict";
 const encodeQrSvg=(function(){
  const VERS=[
   null,
   [1,21,[],26,[[1,19,7]]],
   [2,25,[6,18],44,[[1,34,10]]],
   [3,29,[6,22],70,[[1,55,15]]],
   [4,33,[6,26],100,[[1,80,20]]],
   [5,37,[6,30],134,[[1,108,26]]],
   [6,41,[6,34],172,[[2,68,18]]],
   [7,45,[6,22,38],196,[[2,78,20]]],
   [8,49,[6,24,42],242,[[2,97,24]]],
   [9,53,[6,26,46],292,[[2,116,30]]],
   [10,57,[6,28,50],346,[[2,68,18],[2,69,18]]],
   [11,61,[6,30,54],404,[[4,81,20]]],
   [12,65,[6,32,58],466,[[2,92,24],[2,93,24]]]
  ];
  const EXP=new Array(512), LOG=new Array(256);
  for(let i=0,x=1;i<255;i++){ EXP[i]=x; LOG[x]=i; x<<=1; if(x&0x100) x^=0x11d; }
  for(let i=255;i<512;i++) EXP[i]=EXP[i-255];
  const gfMul=(a,b)=>(a===0||b===0)?0:EXP[LOG[a]+LOG[b]];
  function rsEcc(data,len){
   let p=[1];
   for(let i=0;i<len;i++){
    const np=new Array(p.length+1).fill(0), r=EXP[i];
    for(let j=0;j<p.length;j++){ np[j]^=p[j]; np[j+1]^=gfMul(p[j],r); }
    p=np;
   }
   const res=data.concat(new Array(len).fill(0));
   for(let i=0;i<data.length;i++){
    const c=res[i]; if(c!==0) for(let j=0;j<p.length;j++) res[i+j]^=gfMul(p[j],c);
   }
   return res.slice(data.length);
  }
  function encodeMatrix(text){
   const bytes=[]; const str=String(text||"");
   for(let i=0;i<str.length;i++){
    let c=str.charCodeAt(i);
    if(c<0x80) bytes.push(c);
    else if(c<0x800) bytes.push(0xc0|(c>>6),0x80|(c&0x3f));
    else if(c>=0xd800&&c<=0xdbff&&i+1<str.length){
     const n=str.charCodeAt(++i); c=0x10000+((c-0xd800)<<10)+(n-0xdc00);
     bytes.push(0xf0|(c>>18),0x80|((c>>12)&0x3f),0x80|((c>>6)&0x3f),0x80|(c&0x3f));
    }else bytes.push(0xe0|(c>>12),0x80|((c>>6)&0x3f),0x80|(c&0x3f));
   }
   let spec=null;
   for(let v=1;v<VERS.length;v++){
    const cap=VERS[v][4].reduce((s,b)=>s+b[0]*b[1],0);
    const hdr=4+(v<=9?8:16);
    if(bytes.length*8+hdr<=cap*8){ spec=VERS[v]; break; }
   }
   if(!spec) return null;
   const ver=spec[0], N=spec[1], alignPos=spec[2], bDefs=spec[4];
   const dataCap=bDefs.reduce((s,b)=>s+b[0]*b[1],0);
   const bits=[];
   const pushB=(val,l)=>{ for(let k=l-1;k>=0;k--) bits.push((val>>k)&1); };
   pushB(4,4); pushB(bytes.length,ver<=9?8:16);
   bytes.forEach(b=>pushB(b,8));
   for(let k=0;k<4&&bits.length<dataCap*8;k++) bits.push(0);
   while(bits.length%8!==0) bits.push(0);
   const dataBytes=[];
   for(let i=0;i<bits.length;i+=8){ let v=0; for(let j=0;j<8;j++) v=(v<<1)|bits[i+j]; dataBytes.push(v); }
   let pi=0; while(dataBytes.length<dataCap) dataBytes.push(pi++%2===0?0xec:0x11);
   const blocks=[]; let off=0;
   bDefs.forEach(def=>{ for(let k=0;k<def[0];k++){ const d=dataBytes.slice(off,off+def[1]); off+=def[1]; blocks.push({d,e:rsEcc(d,def[2])}); } });
   const cw=[], maxD=Math.max.apply(null,blocks.map(b=>b.d.length)), maxE=Math.max.apply(null,blocks.map(b=>b.e.length));
   for(let i=0;i<maxD;i++) blocks.forEach(b=>{ if(i<b.d.length) cw.push(b.d[i]); });
   for(let i=0;i<maxE;i++) blocks.forEach(b=>{ if(i<b.e.length) cw.push(b.e[i]); });
   const mat=Array.from({length:N},()=>new Array(N).fill(0)), isFn=Array.from({length:N},()=>new Array(N).fill(false));
   const setFn=(r,c,v)=>{ if(r>=0&&r<N&&c>=0&&c<N){ mat[r][c]=v?1:0; isFn[r][c]=true; } };
   const putFinder=(r0,c0)=>{ for(let dr=-1;dr<=7;dr++) for(let dc=-1;dc<=7;dc++){ const inB=dr>=0&&dr<=6&&dc>=0&&dc<=6; setFn(r0+dr,c0+dc,inB&&(dr===0||dr===6||dc===0||dc===6||(dr>=2&&dr<=4&&dc>=2&&dc<=4))); } };
   putFinder(0,0); putFinder(0,N-7); putFinder(N-7,0);
   for(let i=8;i<N-8;i++){ setFn(6,i,i%2===0); setFn(i,6,i%2===0); }
   setFn(N-8,8,1);
   const inFinder=(r,c)=>(r<=8&&c<=8)||(r<=8&&c>=N-8)||(r>=N-8&&c<=8);
   alignPos.forEach(ar=>alignPos.forEach(ac=>{
    if(inFinder(ar,ac)) return;
    for(let dr=-2;dr<=2;dr++) for(let dc=-2;dc<=2;dc++) setFn(ar+dr,ac+dc,Math.max(Math.abs(dr),Math.abs(dc))!==1);
   }));
   for(let i=0;i<9;i++) if(i!==6){ isFn[8][i]=true; isFn[i][8]=true; }
   for(let i=0;i<8;i++){ isFn[8][N-1-i]=true; isFn[N-1-i][8]=true; }
   if(ver>=7){
    let vb=ver; for(let k=0;k<12;k++) vb=(vb<<1)^((vb>>11)*0x1f25);
    const vi=(ver<<12)|vb;
    for(let i=0;i<18;i++){ const b=(vi>>i)&1, a=Math.floor(i/3), c=i%3; setFn(a,N-11+c,b); setFn(N-11+c,a,b); }
   }
   // Zigzag placement
   let bi=0, up=-1;
   for(let col=N-1;col>=1;col-=2){
    if(col===6) col--;
    for(let step=0;step<N;step++){
     const r=up<0?(N-1-step):step;
     for(let dc=0;dc<2;dc++){
      const c=col-dc;
      if(isFn[r][c]) continue;
      const byteIdx=bi>>3, bitIdx=7-(bi&7);
      mat[r][c]=byteIdx<cw.length?((cw[byteIdx]>>bitIdx)&1):0;
      bi++;
     }
    }
    up=-up;
   }
   // Try 8 masks + format BCH(15,5)
   const maskFn=[
    (r,c)=>(r+c)%2===0, (r)=>r%2===0, (_,c)=>c%3===0, (r,c)=>(r+c)%3===0,
    (r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0, (r,c)=>((r*c)%2+(r*c)%3)===0,
    (r,c)=>(((r*c)%2+(r*c)%3)%2)===0, (r,c)=>(((r+c)%2+(r*c)%3)%2)===0
   ];
   const FMT=[0x77c4,0x72f3,0x7daa,0x789d,0x662f,0x6318,0x6c41,0x6976];
   let best=null, bestScore=1e9;
   for(let m=0;m<8;m++){
    const grid=mat.map(row=>row.slice());
    for(let r=0;r<N;r++) for(let c=0;c<N;c++) if(!isFn[r][c]&&maskFn[m](r,c)) grid[r][c]^=1;
    const fv=FMT[m];
    for(let i=0;i<6;i++){ const b=(fv>>i)&1; grid[8][N-1-i]=b; grid[i][8]=b; }
    grid[8][N-7]=(fv>>6)&1; grid[7][8]=(fv>>6)&1;
    grid[8][N-8]=(fv>>7)&1; grid[8][8]=(fv>>7)&1;
    grid[8][7]=(fv>>8)&1; grid[N-7][8]=(fv>>8)&1;
    for(let i=9;i<15;i++){ const b=(fv>>i)&1; grid[8][14-i]=b; grid[N-15+i][8]=b; }
    let sc=0, dark=0;
    for(let r=0;r<N;r++){
     let run=1;
     for(let c=0;c<N;c++){
      dark+=grid[r][c];
      if(c>0){ if(grid[r][c]===grid[r][c-1]) run++; else{ if(run>=5) sc+=3+(run-5); run=1; } }
      if(r<N-1&&c<N-1&&grid[r][c]===grid[r][c+1]&&grid[r][c]===grid[r+1][c]&&grid[r][c]===grid[r+1][c+1]) sc+=3;
     }
     if(run>=5) sc+=3+(run-5);
    }
    for(let c=0;c<N;c++){
     let run=1;
     for(let r=1;r<N;r++){ if(grid[r][c]===grid[r-1][c]) run++; else{ if(run>=5) sc+=3+(run-5); run=1; } }
     if(run>=5) sc+=3+(run-5);
    }
    sc+=Math.abs(Math.round(dark*100/(N*N))-50)*2;
    if(sc<bestScore){ bestScore=sc; best=grid; }
   }
   return {ver,N,grid:best};
  }
  return function(text){
   const res=encodeMatrix(text);
   if(!res) return "";
   const N=res.N, q=4, sz=N+2*q;
   let d="";
   for(let r=0;r<N;r++) for(let c=0;c<N;c++) if(res.grid[r][c]) d+="M"+(c+q)+","+(r+q)+"h1v1h-1z";
   return '<svg viewBox="0 0 '+sz+' '+sz+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PHYSQ1 题单二维码">'
    +'<rect width="'+sz+'" height="'+sz+'" fill="#fff"/><path d="'+d+'" fill="#111"/></svg>';
  };
 })();
 global.PhysQR=encodeQrSvg;
 if (typeof module !== "undefined" && module.exports) module.exports = encodeQrSvg;
})(typeof globalThis !== "undefined" ? globalThis : window);
