/* Handle arbitrary scene sizes and asymmetric safe areas, preserving the existing DOM. */
(function(global){
"use strict";
const root=document.documentElement;
let geometry=null,queued=false,last="";
const px=(key,n)=>root.style.setProperty("--"+key,Math.max(0,Math.round(n))+"px");
function bounds(w,h,meta={}){
  const valid=Math.abs((meta.w||w)-w)<3&&Math.abs((meta.h||h)-h)<3;
  const [t,r,b,l]=valid&&meta.safe||[0,0,0,0];
  const [fx,fy,fw,fh]=valid&&meta.fold||[0,0,0,0];
  let edge=valid?Number(meta.side)||0:0;
  let axis="";
  if(fh>=h*.54&&fx-l>206&&w-r-fx-fw>206)axis="x";
  if(fw>=w*.54&&fy-t>175&&h-b-fy-fh>175)axis="y";
  // UIKit may already reserve a full column along the system's vertical edge.
  // Align the app's buttons below the status cluster, keeping content outside it.
  // Landscape phones without a vertical bar continue to honour both safe insets.
  const sideInset=edge>0?r:l;
  const systemStrip=!!edge&&sideInset>=52;
  if(!edge&&w>=h*1.16&&h>=300)edge=1;
  if(axis==="y"||w-r-l<(systemStrip?275:365)||h-t-b<275)edge=0;
  const nav=(!edge?0:h>=430?75:63);
  const shared=!!edge&&systemStrip;
  const railInset=shared?Math.round(global.Takt.clamp(sideInset*.57-nav/2,4,16)):(edge>0?r:l);
  const leftReserve=edge<0?Math.max(l,railInset+nav):l;
  const rightReserve=edge>0?Math.max(r,railInset+nav):r;
  const x1=leftReserve,x2=w-rightReserve;
  const bar=valid&&meta.bar?[...meta.bar]:[0,0];
  if(shared){
    const cluster=bar[1]>bar[0]?1:0;
    bar[cluster]=Math.max(bar[cluster],Math.min(172,h*.30));
  }
  const usable=x2-x1;
  if(!axis&&usable>=606&&h>=395)axis="x";
  const seam=fh>=h*.54&&fx>200?fx:Math.round((x1+x2)/2);
  const end=fh>=h*.54&&fx>200?fx+fw:seam;
  const bottom=h-b-(edge?5:82);
  let splitLeft,splitRight;
  if(axis==="x"){
    splitLeft=[x1,t,seam-x1-3,bottom-t];
    splitRight=[end+3,t,x2-end-3,bottom-t];
  }else if(axis==="y"){
    splitLeft=[x1,t,usable,fy-t-5];
    splitRight=[x1,fy+fh+5,usable,bottom-fy-fh-5];
  }
  const compact=axis==="x"&&Math.min(splitLeft[2],splitRight[2])<355;
  return {axis,edge,t,r,b,l,x1,x2,usable,splitLeft,splitRight,compact,nav,bar,shared,railInset};
}
function drawingScale(){
  const nativeScale=Number(geometry?.scale100)/100;
  return nativeScale>0&&nativeScale<=5?nativeScale:global.devicePixelRatio||1;
}
function arrange(force=false){
  queued=false;
  const w=innerWidth,h=innerHeight;
  const info=bounds(w,h,geometry||{});
  const type=Math.min(1.7,Math.max(1,(Number(geometry?.type)||100)/100));
  const opaque=!!geometry?.opaque;
  const signature=JSON.stringify([w,h,info,type,opaque,drawingScale(),Math.round(global.visualViewport?.height||h),Math.round(global.visualViewport?.offsetTop||0)]);
  if(!force&&last===signature)return;
  last=signature;
  const {t,r,b,l,x1,x2,axis,edge,nav,bar,compact,splitLeft,splitRight}=info;
  root.style.setProperty("--reading",type);
  root.classList.toggle("enlarged",type>1.015);
  root.classList.toggle("very-large",type>1.25);
  root.classList.toggle("opaque",opaque);
  root.dataset.axis=axis;root.dataset.edge=edge===1?"right":edge===-1?"left":"";
  root.classList.toggle("narrow-panes",Boolean(compact));
  root.classList.toggle("shared-edge",info.shared);
  px("rail-inset",info.railInset);
  for (const [k,v] of Object.entries({nt:t,nr:r,nb:b,nl:l,navwidth:nav,"rail-top":Math.max(t,bar[0]),"rail-bottom":Math.max(b,bar[1]),"edge-left":x1,"edge-right":w-x2}))px(k,v);
  const boxes=[splitLeft,splitRight];
  if(axis)boxes.forEach((rect,i)=>rect.forEach((n,j)=>px("p"+i+["x","y","w","h"][j],n)));
  const keyboard=Math.max(0,h-(global.visualViewport?.height||h)-(global.visualViewport?.offsetTop||0));
  const folded=geometry?.fold?.some(Boolean)&&axis;
  let modal=[l,t,w-r-l,h-t-b];
  if(folded=== "x")modal=[splitRight[0],t,splitRight[2],h-t-b];
  if(folded=== "y")modal=keyboard>100?splitLeft:[l,splitRight[1],w-r-l,h-b-splitRight[1]];
  ["mx","my","mw","mh"].forEach((key,i)=>px(key,modal[i]));
  root.classList.toggle("folded",!!folded);
  px("mkeyboard",Math.max(0,modal[1]+modal[3]-(h-keyboard)));
  const hasInput=document.activeElement?.matches("textarea,input,select");
  if(hasInput&&keyboard>0)requestAnimationFrame(()=>document.activeElement?.scrollIntoView?.({block:"nearest"}));
  if(!force){global.Takt?.motion?.resize?.();global.Takt?.fx?.lensReset?.();}
}
function request(){if(!queued){queued=true;requestAnimationFrame(()=>arrange());}}
global.taktGeometry=data=>{geometry=data;root.dataset.geometry="native";request();};
global.addEventListener("resize",request);
global.visualViewport?.addEventListener("resize",request);
global.visualViewport?.addEventListener("scroll",request);
function prepare(tab,extra){
  const page=document.querySelector(".page");if(!page)return;
  const head=page.firstElementChild,body=head.nextElementSibling;
  let nodes=[head,...body.children];
  const first=document.createElement("section"),second=document.createElement("section");
  first.className="pane primary-pane";second.className="pane secondary-pane";
  if(tab==="lessons")page.classList.add("calendar");
  if(tab==="home"){
    const secondary=nodes.filter(n=>n.classList.contains("section")||n.classList.contains("rail"));
    if(nodes.length>2&&!secondary.length)secondary.push(nodes.at(-1));
    if(secondary.length===nodes.length-1)secondary.shift();
    nodes.forEach((n,i)=>{n.style.order=i;(secondary.includes(n)?second:first).append(n);});
  }else{
    const split=tab==="lessons"?4:nodes.length-1;
    nodes.forEach((n,i)=>(i<split?first:second).append(n));
  }
  if(tab==="home"&&Array.isArray(extra)){
    [first,second].forEach((el,i)=>{if(extra[i])el.insertAdjacentHTML("beforeend",extra[i]);});
  }else if(extra){const box=document.createElement("div");box.className="wide-only";box.innerHTML=extra;first.append(box);}
  if(!second.childElementCount)second.innerHTML='<div class="wide-only"></div>';
  if(tab==="home"&&!second.querySelector(":not(.wide-only)"))page.classList.add("one-block");
  page.replaceChildren(first,second);arrange(true);
}
global.Takt.layout={prepare,bounds,arrange,drawingScale};
arrange(true);
})(globalThis);
