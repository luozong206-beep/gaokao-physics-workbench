(function(global){
 "use strict";
 const PhysScan=(function(){
  const MAXA=340;    // 边框检测的分析分辨率（长边）
  const MAXOUT=2000;   // 扫描件输出长边（DeepSeek 识图会缩到约 1300×1300，源图更大能保留更多笔迹细节）

  function load(src){
   return new Promise((resolve,reject)=>{
    const im=new Image();
    im.onload=()=>resolve(im);
    im.onerror=()=>reject(new Error("图片解码失败"));
    im.src=src;
   });
  }

  function drawTo(img,maxSide){
   const w0=img.naturalWidth||img.width, h0=img.naturalHeight||img.height;
   if(!w0||!h0) throw new Error("图片尺寸异常");
   const r=Math.min(1,maxSide/Math.max(w0,h0));
   const w=Math.max(1,Math.round(w0*r)), h=Math.max(1,Math.round(h0*r));
   const cv=document.createElement("canvas");
   cv.width=w; cv.height=h;
   const cx=cv.getContext("2d");
   cx.fillStyle="#fff"; cx.fillRect(0,0,w,h);
   cx.drawImage(img,0,0,w,h);
   return cv;
  }

  function grayOf(cx,w,h){
   const d=cx.getImageData(0,0,w,h).data;
   const g=new Uint8ClampedArray(w*h);
   for(let i=0,p=0;i<d.length;i+=4,p++) g[p]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;
   return g;
  }

  /* 可分离 1-2-1 高斯，压掉纸张颗粒与印刷网点 */
  function gauss(g,w,h){
   const t=new Uint8ClampedArray(w*h), o=new Uint8ClampedArray(w*h);
   for(let y=0;y<h;y++){
    const row=y*w;
    for(let x=0;x<w;x++){
     const i=row+x;
     const l=g[x>0?i-1:i], r=g[x<w-1?i+1:i];
     t[i]=(l+2*g[i]+r)>>2;
    }
   }
   for(let y=0;y<h;y++){
    const row=y*w;
    for(let x=0;x<w;x++){
     const i=row+x;
     const u=t[y>0?i-w:i], d=t[y<h-1?i+w:i];
     o[i]=(u+2*t[i]+d)>>2;
    }
   }
   return o;
  }

  function sobel(g,w,h){
   const m=new Uint8ClampedArray(w*h);
   for(let y=1;y<h-1;y++){
    const row=y*w;
    for(let x=1;x<w-1;x++){
     const i=row+x;
     const a=g[i-w-1],b=g[i-w],c=g[i-w+1],d=g[i-1],e=g[i+1],f=g[i+w-1],gg=g[i+w],hh=g[i+w+1];
     const gx=(c+2*e+hh)-(a+2*d+f);
     const gy=(f+2*gg+hh)-(a+2*b+c);
     const v=Math.sqrt(gx*gx+gy*gy);
     m[i]=v>255?255:v;
    }
   }
   return m;
  }

  /* 大津法：类间方差最大的阈值 */
  function otsu(hist,total){
   let sum=0;
   for(let i=0;i<256;i++) sum+=i*hist[i];
   let sumB=0,wB=0,best=-1,thr=0;
   for(let t=0;t<256;t++){
    wB+=hist[t];
    if(!wB) continue;
    const wF=total-wB;
    if(!wF) break;
    sumB+=t*hist[t];
    const mB=sumB/wB, mF=(sum-sumB)/wF;
    const between=wB*wF*(mB-mF)*(mB-mF);
    if(between>best){ best=between; thr=t; }
   }
   return thr;
  }

  function dilate(m,w,h){
   const o=new Uint8ClampedArray(w*h);
   for(let y=0;y<h;y++){
    const row=y*w;
    for(let x=0;x<w;x++){
     if(!m[row+x]) continue;
     const y0=y>0?y-1:0, y1=y<h-1?y+1:h-1;
     const x0=x>0?x-1:0, x1=x<w-1?x+1:w-1;
     for(let yy=y0;yy<=y1;yy++){
      const r2=yy*w;
      for(let xx=x0;xx<=x1;xx++) o[r2+xx]=1;
     }
    }
   }
   return o;
  }

  /* 8 邻域最大连通区域（显式栈，避免递归爆栈） */
  function largestCC(m,w,h){
   const seen=new Uint8Array(w*h), st=new Int32Array(w*h), cur=new Int32Array(w*h);
   let best=null,bestN=0;
   for(let s=0;s<w*h;s++){
    if(!m[s]||seen[s]) continue;
    let top=0,cn=0;
    st[top++]=s; seen[s]=1;
    while(top>0){
     const p=st[--top];
     cur[cn++]=p;
     const x=p%w, y=(p-x)/w;
     const y0=y>0?y-1:0, y1=y<h-1?y+1:h-1;
     const x0=x>0?x-1:0, x1=x<w-1?x+1:w-1;
     for(let yy=y0;yy<=y1;yy++){
      const row=yy*w;
      for(let xx=x0;xx<=x1;xx++){
       const q=row+xx;
       if(m[q]&&!seen[q]){ seen[q]=1; st[top++]=q; }
      }
     }
    }
    if(cn>bestN){ bestN=cn; best=cur.slice(0,cn); }
   }
   return best?{pts:best,n:bestN}:null;
  }

  function boundaryOf(ccMask,pts,w,h){
   const bd=[];
   for(let k=0;k<pts.length;k++){
    const p=pts[k], x=p%w, y=(p-x)/w;
    let edge=false;
    const y0=y>0?y-1:0, y1=y<h-1?y+1:h-1;
    const x0=x>0?x-1:0, x1=x<w-1?x+1:w-1;
    for(let yy=y0;yy<=y1&&!edge;yy++){
     const row=yy*w;
     for(let xx=x0;xx<=x1;xx++){ if(!ccMask[row+xx]){ edge=true; break; } }
    }
    if(edge) bd.push([x,y]);
   }
   return bd;
  }

  /* 以包围盒中心为原点，四个象限各取最远点 —— 与 jscanify 的取角思路一致 */
  function cornersOf(bd){
   let minx=1e9,miny=1e9,maxx=-1,maxy=-1;
   for(let k=0;k<bd.length;k++){
    const p=bd[k];
    if(p[0]<minx) minx=p[0];
    if(p[0]>maxx) maxx=p[0];
    if(p[1]<miny) miny=p[1];
    if(p[1]>maxy) maxy=p[1];
   }
   const cx=(minx+maxx)/2, cy=(miny+maxy)/2;
   const q=[[null,0],[null,0],[null,0],[null,0]];
   for(let k=0;k<bd.length;k++){
    const p=bd[k];
    const left=p[0]<cx, top=p[1]<cy;
    const idx=top?(left?0:1):(left?2:3);
    const d=(p[0]-cx)*(p[0]-cx)+(p[1]-cy)*(p[1]-cy);
    if(d>q[idx][1]){ q[idx][0]=p; q[idx][1]=d; }
   }
   if(!q[0][0]||!q[1][0]||!q[2][0]||!q[3][0]) return null;
   return [q[0][0],q[1][0],q[3][0],q[2][0]];  // TL, TR, BR, BL
  }

  function polyArea(q){
   let s=0;
   for(let i=0;i<4;i++){
    const a=q[i], b=q[(i+1)%4];
    s+=a[0]*b[1]-b[0]*a[1];
   }
   return Math.abs(s)/2;
  }

  function isConvex(q){
   let sign=0;
   for(let i=0;i<4;i++){
    const a=q[i], b=q[(i+1)%4], c=q[(i+2)%4];
    const cr=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
    if(Math.abs(cr)<1e-6) return false;
    const s=cr>0?1:-1;
    if(!sign) sign=s;
    else if(sign!==s) return false;
   }
   return true;
  }

  function okQuad(q,w,h){
   if(!q||!isConvex(q)) return false;
   const a=polyArea(q);
   return a>w*h*0.15 && a<w*h*0.995;
  }

  /* 用画面四周 6% 边带的亮度中位数估计背景色 */
  function bgLuma(g,w,h){
   const bw=Math.max(2,Math.round(Math.min(w,h)*0.06));
   const arr=[];
   for(let y=0;y<h;y++){
    for(let x=0;x<w;x++){
     if(x<bw||x>=w-bw||y<bw||y>=h-bw) arr.push(g[y*w+x]);
    }
   }
   if(!arr.length) return 128;
   arr.sort((a,b)=>a-b);
   return arr[arr.length>>1];
  }

  function guess(cv){
   const w=cv.width, h=cv.height, cx=cv.getContext("2d");
   const g0=grayOf(cx,w,h);
   const g=gauss(g0,w,h);

   /* 方案 A：边缘 + Otsu（jscanify 思路） */
   const mag=sobel(g,w,h);
   const h1=new Array(256).fill(0);
   for(let i=0;i<mag.length;i++) h1[mag[i]]++;
   const t1=otsu(h1,w*h);
   const b1=new Uint8ClampedArray(w*h);
   const cut1=Math.max(16,t1);
   for(let i=0;i<mag.length;i++) b1[i]=mag[i]>cut1?1:0;
   let cc=largestCC(dilate(dilate(b1,w,h),w,h),w,h);
   if(cc&&cc.n>w*h*0.05){
    const mask=new Uint8Array(w*h);
    for(let k=0;k<cc.pts.length;k++) mask[cc.pts[k]]=1;
    const q=cornersOf(boundaryOf(mask,cc.pts,w,h));
    if(okQuad(q,w,h)) return {quad:q,by:"edge"};
   }

   /* 方案 B：亮度差（白纸放在深色桌面时更稳） */
   const bg=bgLuma(g0,w,h);
   const diff=new Uint8ClampedArray(w*h);
   const h2=new Array(256).fill(0);
   for(let i=0;i<g0.length;i++){
    const d=Math.abs(g0[i]-bg);
    diff[i]=d>255?255:d;
    h2[diff[i]]++;
   }
   const t2=otsu(h2,w*h);
   const b2=new Uint8ClampedArray(w*h);
   const cut2=Math.max(14,t2);
   for(let i=0;i<diff.length;i++) b2[i]=diff[i]>cut2?1:0;
   cc=largestCC(dilate(dilate(b2,w,h),w,h),w,h);
   if(cc&&cc.n>w*h*0.08){
    const mask=new Uint8Array(w*h);
    for(let k=0;k<cc.pts.length;k++) mask[cc.pts[k]]=1;
    const q=cornersOf(boundaryOf(mask,cc.pts,w,h));
    if(okQuad(q,w,h)) return {quad:q,by:"luma"};
   }
   return {quad:[[0,0],[w-1,0],[w-1,h-1],[0,h-1]],by:"none"};
  }

  function detect(img){
   const cv=drawTo(img,MAXA);
   const w=cv.width, h=cv.height;
   const r=guess(cv);
   const full=(r.quad[0][0]===0&&r.quad[0][1]===0);
   return {
    ok:r.by!=="none"&&!full,
    by:r.by,
    size:[w,h],
    quad:r.quad.map(p=>[p[0]/w,p[1]/h])
   };
  }

  /* 高斯消元解 8 元一次方程组 */
  function solve(A,b,n){
   for(let i=0;i<n;i++){
    let piv=i;
    for(let r=i+1;r<n;r++){ if(Math.abs(A[r][i])>Math.abs(A[piv][i])) piv=r; }
    if(Math.abs(A[piv][i])<1e-10) return null;
    if(piv!==i){
     const t=A[i]; A[i]=A[piv]; A[piv]=t;
     const tb=b[i]; b[i]=b[piv]; b[piv]=tb;
    }
    const pv=A[i][i];
    for(let r=i+1;r<n;r++){
     const f=A[r][i]/pv;
     if(!f) continue;
     for(let c=i;c<n;c++) A[r][c]-=f*A[i][c];
     b[r]-=f*b[i];
    }
   }
   const x=new Array(n);
   for(let i=n-1;i>=0;i--){
    let s=b[i];
    for(let c=i+1;c<n;c++) s-=A[i][c]*x[c];
    x[i]=s/A[i][i];
   }
   return x;
  }

  /* 四角向质心内缩一点，避免把纸外的桌面边缘带进扫描件 */
  function shrink(quad,f){
   let cx=0,cy=0;
   for(let i=0;i<4;i++){ cx+=quad[i][0]; cy+=quad[i][1]; }
   cx/=4; cy/=4;
   return quad.map(p=>[p[0]+(cx-p[0])*f,p[1]+(cy-p[1])*f]);
  }

  /* 透视矫正：求「目标矩形 → 源四边形」的单应矩阵，逐像素逆映射 + 双线性采样 */
  function warpTo(img,quad,maxOut){
   const sw=img.naturalWidth||img.width, sh=img.naturalHeight||img.height;
   const p=shrink(quad,0.004).map(q=>[q[0]*sw,q[1]*sh]);
   const dist=(a,b)=>Math.sqrt((a[0]-b[0])*(a[0]-b[0])+(a[1]-b[1])*(a[1]-b[1]));
   let W=Math.max(dist(p[0],p[1]),dist(p[3],p[2]));
   let H=Math.max(dist(p[0],p[3]),dist(p[1],p[2]));
   if(!(W>0)||!(H>0)) throw new Error("边框无效");
   const ratio=Math.min(1,(maxOut||MAXOUT)/Math.max(W,H));
   W=Math.max(32,Math.round(W*ratio));
   H=Math.max(32,Math.round(H*ratio));

   const dstPts=[[0,0],[W,0],[W,H],[0,H]];
   const A=[],bv=[];
   for(let i=0;i<4;i++){
    const X=dstPts[i][0], Y=dstPts[i][1], u=p[i][0], v=p[i][1];
    A.push([X,Y,1,0,0,0,-u*X,-u*Y]); bv.push(u);
    A.push([0,0,0,X,Y,1,-v*X,-v*Y]); bv.push(v);
   }
   const h=solve(A,bv,8);
   if(!h) throw new Error("透视变换求解失败");

   const sc=document.createElement("canvas");
   sc.width=sw; sc.height=sh;
   const sx=sc.getContext("2d");
   sx.drawImage(img,0,0,sw,sh);
   let sd;
   try{ sd=sx.getImageData(0,0,sw,sh).data; }
   catch(_){ throw new Error("图片读取失败"); }

   const oc=document.createElement("canvas");
   oc.width=W; oc.height=H;
   const ox=oc.getContext("2d");
   const od=ox.createImageData(W,H);
   const d=od.data;
   const maxU=sw-1.0001, maxV=sh-1.0001;
   for(let y=0;y<H;y++){
    const Y=y+0.5;
    for(let x=0;x<W;x++){
     const X=x+0.5;
     const den=h[6]*X+h[7]*Y+1;
     const u=(h[0]*X+h[1]*Y+h[2])/den;
     const v=(h[3]*X+h[4]*Y+h[5])/den;
     const o=(y*W+x)*4;
     if(u<0||v<0||u>maxU||v>maxV){ d[o]=d[o+1]=d[o+2]=255; d[o+3]=255; continue; }
     const x0=u|0, y0=v|0;
     const x1=x0+1<sw?x0+1:sw-1, y1=y0+1<sh?y0+1:sh-1;
     const fx=u-x0, fy=v-y0, fx1=1-fx, fy1=1-fy;
     const i00=(y0*sw+x0)*4, i10=(y0*sw+x1)*4, i01=(y1*sw+x0)*4, i11=(y1*sw+x1)*4;
     const w00=fx1*fy1, w10=fx*fy1, w01=fx1*fy, w11=fx*fy;
     d[o] =sd[i00]*w00+sd[i10]*w10+sd[i01]*w01+sd[i11]*w11;
     d[o+1]=sd[i00+1]*w00+sd[i10+1]*w10+sd[i01+1]*w01+sd[i11+1]*w11;
     d[o+2]=sd[i00+2]*w00+sd[i10+2]*w10+sd[i01+2]*w01+sd[i11+2]*w11;
     d[o+3]=255;
    }
   }
   ox.putImageData(od,0,0);
   return oc;
  }

  /* 光照图：按 6x6 块求均值再平滑两次，模拟「纸面的明暗分布」 */
  function illumMap(g,W,H){
   const f=6;
   const cw=Math.ceil(W/f), ch=Math.ceil(H/f);
   const sum=new Float32Array(cw*ch), cnt=new Float32Array(cw*ch);
   for(let y=0;y<H;y++){
    const by=(y/f)|0, row=y*W;
    for(let x=0;x<W;x++){
     const k=by*cw+((x/f)|0);
     sum[k]+=g[row+x]; cnt[k]++;
    }
   }
   let cur=new Float32Array(cw*ch);
   for(let k=0;k<cur.length;k++) cur[k]=sum[k]/(cnt[k]||1);
   for(let it=0;it<2;it++){
    const nx=new Float32Array(cw*ch);
    for(let y=0;y<ch;y++){
     for(let x=0;x<cw;x++){
      let s=0,n=0;
      const y0=y>0?y-1:0, y1=y<ch-1?y+1:ch-1;
      const x0=x>0?x-1:0, x1=x<cw-1?x+1:cw-1;
      for(let yy=y0;yy<=y1;yy++){
       const row=yy*cw;
       for(let xx=x0;xx<=x1;xx++){ s+=cur[row+xx]; n++; }
      }
      nx[y*cw+x]=s/n;
     }
    }
    cur=nx;
   }
   return {cw,ch,map:cur};
  }

  /* 去阴影 + 增强 / 二值化，原地改写 canvas */
  function enhance(cv,mode){
   const W=cv.width, H=cv.height, cx=cv.getContext("2d");
   const id=cx.getImageData(0,0,W,H), d=id.data;
   const n=W*H;
   const g=new Float32Array(n);
   for(let i=0,p=0;i<d.length;i+=4,p++) g[p]=(d[i]*77+d[i+1]*150+d[i+2]*29)/256;

   const lm=illumMap(g,W,H);
   const L=new Float32Array(n);
   for(let y=0;y<H;y++){
    const fy=y*lm.ch/H, y0=Math.min(lm.ch-1,fy|0), ty=fy-y0, y1=Math.min(lm.ch-1,y0+1);
    for(let x=0;x<W;x++){
     const fx=x*lm.cw/W, x0=Math.min(lm.cw-1,fx|0), tx=fx-x0, x1=Math.min(lm.cw-1,x0+1);
     const a=lm.map[y0*lm.cw+x0], b=lm.map[y0*lm.cw+x1];
     const c=lm.map[y1*lm.cw+x0], e=lm.map[y1*lm.cw+x1];
     const t1=a+(b-a)*tx, t2=c+(e-c)*tx;
     L[y*W+x]=t1+(t2-t1)*ty;
    }
   }

   const norm=new Float32Array(n);
   for(let i=0;i<n;i++){
    let v=255*(g[i]/Math.max(L[i],48));
    norm[i]=v>255?255:(v<0?0:v);
   }

   if(mode==="bw"){
    const hist=new Array(256).fill(0);
    for(let i=0;i<n;i++) hist[norm[i]|0]++;
    const gt=otsu(hist,n);
    const S=new Float64Array((W+1)*(H+1));
    for(let y=1;y<=H;y++){
     let rs=0;
     const row=y*(W+1), prow=(y-1)*(W+1);
     for(let x=1;x<=W;x++){
      rs+=norm[(y-1)*W+(x-1)];
      S[row+x]=S[prow+x]+rs;
     }
    }
    const R=Math.max(10,Math.round(Math.min(W,H)/14));
    for(let y=0;y<H;y++){
     const y1=y-R>0?y-R:0, y2=y+R<H-1?y+R:H-1;
     for(let x=0;x<W;x++){
      const x1=x-R>0?x-R:0, x2=x+R<W-1?x+R:W-1;
      const a=S[y1*(W+1)+x1], b=S[y1*(W+1)+(x2+1)];
      const c=S[(y2+1)*(W+1)+x1], e=S[(y2+1)*(W+1)+(x2+1)];
      const mean=(e-b-c+a)/((x2-x1+1)*(y2-y1+1));
      const t=Math.min(mean*0.93,gt*1.06);
      const v=norm[y*W+x]<t?0:255;
      const o=(y*W+x)*4;
      d[o]=d[o+1]=d[o+2]=v; d[o+3]=255;
     }
    }
   } else {
    for(let i=0,p=0;i<d.length;i+=4,p++){
     const l=Math.max(L[p],48);
     for(let c=0;c<3;c++){
      let v=255*(d[i+c]/l);
      d[i+c]=v>255?255:(v<0?0:v);
     }
    }
    const hist=new Array(256).fill(0);
    for(let p=0;p<n;p++) hist[((d[p*4]*77+d[p*4+1]*150+d[p*4+2]*29)>>8)]++;
    let lo=0,hi=255,acc=0;
    for(let t=0;t<256;t++){ acc+=hist[t]; if(acc>n*0.02){ lo=t; break; } }
    acc=0;
    for(let t=255;t>=0;t--){ acc+=hist[t]; if(acc>n*0.02){ hi=t; break; } }
    if(hi-lo>24){
     const k=255/(hi-lo);
     for(let i=0;i<d.length;i+=4){
      for(let c=0;c<3;c++){
       let v=(d[i+c]-lo)*k;
       d[i+c]=v>255?255:(v<0?0:v);
      }
     }
    }
   }
   cx.putImageData(id,0,0);
  }

  function plain(img,maxOut){
   const w0=img.naturalWidth||img.width, h0=img.naturalHeight||img.height;
   const r=Math.min(1,(maxOut||MAXOUT)/Math.max(w0,h0));
   const cv=document.createElement("canvas");
   cv.width=Math.max(1,Math.round(w0*r));
   cv.height=Math.max(1,Math.round(h0*r));
   const cx=cv.getContext("2d");
   cx.fillStyle="#fff"; cx.fillRect(0,0,cv.width,cv.height);
   cx.drawImage(img,0,0,cv.width,cv.height);
   return cv.toDataURL("image/jpeg",0.92);
  }

  function render(img,quad,mode,maxOut){
   if(mode==="orig") return plain(img,maxOut);
   const cv=warpTo(img,quad,maxOut);
   enhance(cv,mode==="bw"?"bw":"auto");
   return cv.toDataURL("image/jpeg",mode==="bw"?0.93:0.92);
  }

  return {load,detect,render,plain,MAXOUT};
 })();
 global.PhysScan=PhysScan;
 if (typeof module !== "undefined" && module.exports) module.exports = PhysScan;
})(typeof globalThis !== "undefined" ? globalThis : window);
