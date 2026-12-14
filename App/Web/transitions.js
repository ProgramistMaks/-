/* Interruptible, compositor-driven transitions. Layout is measured only at the seams. */
(function(global){
"use strict";
const T=global.Takt,{spring,lerp,clamp}=T.dynamics;
const ease="cubic-bezier(.2,.8,.2,1)";
const smooth="cubic-bezier(.28,.64,.34,1)";
const $=(s,p=document)=>p.querySelector(s),all=(s,p=document)=>Array.from(p.querySelectorAll(s));
const active=new Set(),handlers=new WeakMap();
const on=()=>T.motion.moving()&&typeof Element.prototype.animate==="function"&&!document.hidden;
function stop(){
  for(const a of [...active])a.cancel();
  active.clear();all(".fleck,.check-burst").forEach(el=>el.remove());
}
function retireDetached(){
  // A tab or sheet redraw replaces complete subtrees. Letting their animations
  // finish in the background retains all descendants during rapid switches.
  for(const a of active){
    if(a.effect?.target?.isConnected)continue;
    active.delete(a);
    a.cancel();
  }
}
function play(el,frames,duration=280,options={},channel="base"){
  if(!el||!on())return null;
  let slots=handlers.get(el);
  if(!slots){slots=new Map();handlers.set(el,slots);}
  slots.get(channel)?.cancel();
  const a=el.animate(frames,{duration,easing:ease,fill:"backwards",...options});
  active.add(a);slots.set(channel,a);
  const clear=()=>{active.delete(a);if(slots.get(channel)===a)slots.delete(channel);};
  a.finished.then(()=>{
    clear();
    // WebKit can keep a finished SVG or transform effect until a later
    // style update. These effects have no forwards fill to preserve.
    if(!options.fill||options.fill==="backwards"||options.fill==="none")a.cancel();
  },clear);
  return a;
}
function springFrames(factory,ms=430,period=.31,damping=.81,velocity=0){
  const n=Math.max(15,Math.round(ms/14));
  return Array.from({length:n+1},(_,i)=>{
    const u=i/n,step=i===n?1:spring(u*ms/1000,period,damping,velocity);
    return {...factory(step,u),offset:u};
  });
}
function settle(el,frames,ms,delay=0,channel="base"){
  return play(el,frames,ms,{easing:"linear",delay},channel);
}
const translate=(x,y)=>"translate3d("+x.toFixed(2)+"px,"+y.toFixed(2)+"px,0)";
function onscreen(r){return r&&r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0;}
const rect=el=>el?.getBoundingClientRect();
const delta=(old,current)=>[old.x+old.width/2-current.x-current.width/2,old.y+old.height/2-current.y-current.height/2];
function lensState(selector){
  const el=$(selector);
  if(!el)return null;
  const item=$(".on",el);
  if(!item)return null;
  return {rect:rect($(".lens",el)||item),key:item.dataset.action};
}
function lens(selector,before,accent=false){
  const parent=$(selector);if(!parent)return;
  const item=$(".on",parent);if(!item)return;
  const lens=document.createElement("span");
  lens.className="lens"+(accent?" lens-accent":"");lens.setAttribute("aria-hidden","true");
  parent.querySelector(".lens")?.remove();item.append(lens);parent.classList.add("with-lens");
  if(!before||before.key===item.dataset.action||!on()||!onscreen(before.rect))return;
  const next=rect(lens),[dx,dy]=delta(before.rect,next);
  const vertical=Math.abs(dy)>Math.abs(dx);
  const intensity=Math.min(.18,Math.hypot(dx,dy)/650);
  settle(lens,springFrames((f,u)=>{
    const s=Math.sin(Math.PI*Math.min(1,u*2.7))*intensity;
    return {transform:translate(dx*(1-f),dy*(1-f))+" scale("+(1+s*(vertical?-.54:1))+","+(1+s*(vertical?1:-.54))+")"};
  },405,.317,.804),405);
  const symbol=$(".i",item);
  if(symbol)settle(symbol,springFrames(f=>({transform:"translateY("+((1-f)*3)+"px) scale("+(.78+f*.22)+")"}),340,.25,.58),340,54);
}
function lensReset(){
  [".tabs",".page .seg",".page .day-row",".sheet:not(.leaving) .seg"].forEach(s=>lens(s,null,s.includes("day-row")));
}
function measureRows(){
  const nodes=all(".page .task,.page .lesson,.page .subject,.page .grade-row,.page .bubble");
  const map=new Map();
  if(nodes.length>170||!on())return map;
  for(const n of nodes){
    const box=rect(n);
    if(!onscreen(box))continue;
    const id=n.dataset.action||$("[data-action]",n)?.dataset.action;
    if(id)map.set(id,box);
  }
  return map;
}
function capture(){
  return {
    active:$("nav [aria-current=page]")?.dataset.action?.split(":")[1],
    nav:lensState(".tabs"),seg:lensState(".page .seg"),day:lensState(".page .day-row"),
    rows:measureRows(),progress:rect($(".task-progress .track div"))?.width,
    scroll:$("#main").scrollTop
  };
}
function toggleState(){
  return new Map(all(".sheet:not(.leaving) .toggle").map(el=>[el.closest("[data-action]")?.dataset.action,
    {enabled:el.classList.contains("on"),bg:getComputedStyle(el).backgroundColor,knob:getComputedStyle($(".knob",el)).backgroundColor}]));
}
function popColor(){
  const item=$(".colors .selected");
  if(!item||!on())return;
  settle(item,springFrames(f=>({transform:"scale("+(.76+.24*f)+")"}),425,.298,.54),425);
  const mark=$(".i",item);
  if(mark)settle(mark,springFrames((f,t)=>({transform:"rotate("+(-14*(1-f))+"deg) scale("+(.45+.55*f)+")",opacity:Math.min(1,t*3)}),320,.224,.68),320,32);
}
function knobs(before){
  if(before.color!==$(".sheet .colors .selected")?.dataset.action)popColor();
  for(const el of all(".sheet .toggle")){
    const key=el.closest("[data-action]")?.dataset.action,prev=before.knobs.get(key);
    const enabled=el.classList.contains("on");
    if(!prev||prev.enabled===enabled)continue;
    const knob=$(".knob",el);
    const bg=getComputedStyle(el).backgroundColor,color=getComputedStyle(knob).backgroundColor;
    play(el,[{backgroundColor:prev.bg},{backgroundColor:bg}],210);
    play(knob,[{backgroundColor:prev.knob},{backgroundColor:color}],160,{},"tint");
    settle(knob,springFrames((f,u)=>{
      const s=Math.sin(Math.PI*Math.min(1,u*2.35));
      return {transform:"translateX("+(17*(enabled?f:1-f))+"px) scale("+(1+s*.15)+","+(1-s*.075)+")"};
    },340,.24,.71),340);
  }
}
function sheetCapture(){
  return {seg:lensState(".sheet:not(.leaving) .seg"),sizes:lensState(".sheet:not(.leaving) .wg-sizes"),frame:rect($(".sheet:not(.leaving)")),
    key:$(".sheet:not(.leaving)")?.dataset.key,
    color:$(".sheet .colors .selected")?.dataset.action,knobs:toggleState(),
    size:$(".wg-card")?.getBoundingClientRect(),
    rows:new Map(all(".layout-row").map(n=>[$("[data-action]",n)?.dataset.action,rect(n)]))};
}
function adjustRows(snapshot,entering){
  const list=all(".page .task,.page .lesson,.page .subject,.page .grade-row");
  if(!list.length||list.length>170)return;
  const read=[];
  for(const node of list){
    const box=rect(node);if(!onscreen(box))continue;
    const id=node.dataset.action||$("[data-action]",node)?.dataset.action;
    read.push({node,box,previous:snapshot.rows.get(id)});
  }
  read.forEach(({node,box,previous},index)=>{
    if(!previous||entering){
      if(!entering&&snapshot.rows.size===0)return;
      play(node,[{opacity:0,transform:"translate3d(0,10px,0) scale(.989)"},{opacity:1,transform:"none"}],268,{delay:entering?Math.min(index*19+15,127):14});
    }else{
      const [x,y]=delta(previous,box);if(Math.abs(y)+Math.abs(x)<2)return;
      settle(node,springFrames(f=>({transform:translate(x*(1-f),y*(1-f))}),400,.31,.87),400);
    }
  });
}
function pageAfter(snap,tab,entering){
  retireDetached();
  if(!document.querySelector(".page"))return;
  lens(".tabs",snap.nav);lens(".page .seg",snap.active===tab?snap.seg:null);lens(".page .day-row",snap.day,true);
  if(!on())return;
  const tabs=["home","tasks","lessons","grades"];
  const first=!snap.active;
  const direction=first?0:Math.sign(tabs.indexOf(tab)-tabs.indexOf(snap.active));
  const dayChanged=snap.day&&lensState(".page .day-row")?.key!==snap.day.key;
  const segmentChanged=snap.seg&&lensState(".page .seg")?.key!==snap.seg.key;
  const changed=entering||!!dayChanged||!!segmentChanged;
  if(entering){
    const page=$(".page");
    play(page,[{opacity:.05,transform:translate(direction*22,first?14:3)},{opacity:1,transform:"none"}],276);
    const buttons=all(".home-head .round,.page>header .round");
    buttons.forEach((b,i)=>play(b,[{opacity:0,transform:"scale(.8)"},{opacity:1,transform:"scale(1)"}],220,{delay:24+i*24}));
    all(".bubble").forEach((ball,i)=>{
      settle(ball,springFrames((f,t)=>({scale:String(.48+.52*f),opacity:Math.min(t*4,1)}),550,.352,.69),550,110+i*34,"pop");
    });
    if(tab==="home"){
      const bell=$("#bell"),assistant=$(".assistant");
      play(bell,[{opacity:0,transform:"translateY(12px)"},{opacity:1,transform:"none"}],355,{delay:55});
      play(assistant,[{opacity:0,transform:"translateY(13px)"},{opacity:1,transform:"none"}],335,{delay:128});
      const arc=$(".progress-val");
      if(arc)play(arc,[{strokeDasharray:"0 100"},{strokeDasharray:arc.getAttribute("stroke-dasharray")}],720,{delay:100});
      all(".graph-dots").forEach((v,i)=>play(v,[{transform:"scaleY(.04)",opacity:.4},{transform:"none",opacity:1}],410,{delay:138+i*25}));
    }
    const plot=$(".spark polyline");
    if(plot){
      const length=plot.getTotalLength();
      if(length>0)play(plot,[{strokeDasharray:length,strokeDashoffset:length},{strokeDasharray:length,strokeDashoffset:0}],620,{delay:72});
    }
  }
  if(tab==="home"&&!entering&&snap.rows.size){
    const next=all(".bubble");
    for(const n of next){
      const from=snap.rows.get(n.dataset.action);
      if(!from)continue;
      const [x,y]=delta(from,rect(n));
      if(Math.abs(x)+Math.abs(y)>8&&Math.abs(y)<350){
        settle(n,springFrames(f=>({translate:(x*(1-f))+"px "+(y*(1-f))+"px"}),490,.372,.8),490,0,"drift");
      }
    }
  }
  const prog=$(".task-progress .track div");
  if(prog&&snap.progress!==undefined){
    const dest=rect(prog).width;
    if(Math.abs(dest-snap.progress)>1){
      play(prog,[{width:snap.progress+"px"},{width:dest+"px"}],308);
    }
  }
  if(changed)play($(".page .empty"),[{opacity:0,transform:"translateY(10px)"},{opacity:1,transform:"none"}],265,{delay:58});
  adjustRows(snap,changed);
}
function burst(origin,complete){
  if(!on()||!onscreen(origin))return;
  const x=origin.x+origin.width/2,y=origin.y+origin.height/2;
  const marker=document.createElement("span");
  marker.style.left=x+"px";marker.style.top=y+"px";
  marker.className="check-burst";marker.innerHTML=T.icon(complete?"check":"refresh",22);
  document.body.appendChild(marker);
  const lifted=play(marker,[
    {opacity:.85,transform:"scale(.56)",offset:0},
    {opacity:1,transform:"scale(1.05) translateY(-4px)",offset:.25},
    {opacity:1,transform:"scale(.94) translateY(-8px)",offset:.55},
    {opacity:0,transform:"scale(.5) translateY(-25px)",offset:1}
  ],470,{easing:smooth});
  lifted?.finished.then(()=>marker.remove(),()=>marker.remove());
  if(!complete)return;
  const check=$(".i path",marker);
  play(check,[{strokeDashoffset:"26",strokeDasharray:"26"},{strokeDashoffset:"0",strokeDasharray:"26"}],210,{delay:32});
  for(let i=0;i<8;i++){
    const angle=Math.PI*i/4+.22,rad=34+12*(i%3);
    const vx=Math.cos(angle)*rad,vy=Math.sin(angle)*rad;
    const piece=document.createElement("i");
    piece.className="fleck";piece.style.left=x+"px";piece.style.top=y+"px";
    document.body.appendChild(piece);
    const a=play(piece,[
      {transform:translate(0,0)+" scale(.3)",opacity:0},
      {transform:translate(vx*.43,vy*.43-4)+" scale(1)",opacity:1,offset:.21},
      {transform:translate(vx,vy+6)+" scale(.16)",opacity:0}
    ],410+i*9,{easing:"cubic-bezier(.13,.56,.27,1)"});
    a?.finished.then(()=>piece.remove(),()=>piece.remove());
  }
}
function enterSheet(before,depth,opening,backing,dismiss){
  retireDetached();
  const sheet=$(".sheet"),shade=$(".shade");
  const first=opening&&depth===1;
  lens(".sheet .seg",before.seg);lens(".sheet .wg-sizes",before.sizes);
  document.body.classList.add("has-panel");
  drag(sheet,shade,dismiss);
  if(!on())return;
  if(!opening&&!backing)knobs(before);
  if(first){
    const distance=Math.min(800,sheet.offsetHeight+55);
    settle(sheet,springFrames((f,t)=>({transform:translate(0,distance*(1-f)),opacity:Math.min(1,.5+t*5)}),510,.328,.87),510);
    play(shade,[{opacity:0},{opacity:1}],215);
  }else if(opening||backing){
    const direction=backing?-1:1;
    play($(".sheet-content",sheet),[{opacity:0,transform:translate(30*direction,0)},{opacity:1,transform:"none"}],270);
    play($("#sheetTitle",sheet),[{opacity:.18,transform:translate(12*direction,0)},{opacity:1,transform:"none"}],240);
    const dy=(before.frame?.y??0)-sheet.getBoundingClientRect().y;
    if(Math.abs(dy)>1)settle(sheet,springFrames(f=>({transform:translate(0,clamp(dy,-82,134)*(1-f))}),390,.296,.89),390);
  }else if(before.key==="widget"&&before.size){
    const card=$(".wg-card",sheet),dest=rect(card);if(!card||!dest.width)return;
    const ratio=before.size.width/dest.width;
    if(Math.abs(ratio-1)>.02||Math.abs(before.size.height-dest.height)>1){
      settle(card,springFrames((f,t)=>({transform:"scale("+lerp(clamp(ratio,.84,1.14),1,f)+")",opacity:.34+.66*Math.min(t*4,1)}),420,.32,.78),420);
    }
  }else if(before.key==="layout"){
    all(".layout-row",sheet).forEach(n=>{
      const from=before.rows.get($("[data-action]",n)?.dataset.action);
      if(!from)return;
      const dy=from.y-rect(n).y;
      if(Math.abs(dy)>5)settle(n,springFrames(f=>({transform:translate(0,dy*(1-f))}),395,.337,.84),395);
    });
  }else if(before.key==="ask"){
    play($(".talk:last-of-type .reply",sheet)||all(".reply",sheet).at(-1),[{opacity:0,transform:"scale(.98) translateY(9px)"},{opacity:1,transform:"none"}],240);
  }
}
function exitSheet(host){
  const sheet=$(".sheet",host),shade=$(".shade",host);
  document.body.classList.remove("has-panel");
  if(!sheet||!on()){host.replaceChildren();return;}
  sheet.classList.add("leaving");shade.classList.add("leaving");
  sheet.inert=true;shade.inert=true;
  const current=getComputedStyle(sheet).transform,fade=getComputedStyle(shade).opacity;
  const distance=innerHeight-sheet.getBoundingClientRect().y+125;
  const ms=clamp(170+distance*.082,178,250);
  const a=play(sheet,[{transform:current,opacity:1},{transform:translate(0,distance+sheet.offsetHeight*.6),opacity:.2}],ms,{easing:"cubic-bezier(.33,.04,.62,.9)"});
  play(shade,[{opacity:fade},{opacity:0}],ms-16,{easing:smooth,fill:"both"});
  const remove=()=>{sheet.remove();shade.remove();};
  if(a)a.finished.then(remove,remove);else remove();
}
function drag(sheet,shade,dismiss){
  let pan=null,block=false;
  sheet.addEventListener("pointerdown",e=>{
    if(!e.target.closest(".sheet-head,.grip")||e.target.closest("button")||!e.isPrimary||e.button!==0)return;
    const time=performance.now();
    pan={y:e.clientY,last:e.clientY,dy:0,v:0,at:time,id:e.pointerId,h:sheet.offsetHeight};
    sheet.setPointerCapture?.(e.pointerId);
  });
  sheet.addEventListener("pointermove",e=>{
    if(!pan||e.pointerId!==pan.id)return;
    const t=performance.now(),delta=e.clientY-pan.y;
    if(Math.abs(delta)>3&&!block){block=true;handlers.get(sheet)?.get("base")?.cancel();handlers.get(shade)?.get("base")?.cancel();}
    if(!block)return;
    pan.dy=delta<0?-Math.sqrt(-delta)*1.8:delta;
    pan.v=lerp(pan.v,(e.clientY-pan.last)/Math.max(t-pan.at,6),.54);pan.last=e.clientY;pan.at=t;
    if(on()){
      sheet.style.transform=translate(0,pan.dy);
      shade.style.opacity=String(1-clamp(pan.dy/pan.h,0,.92));
    }
  });
  function release(e){
    if(!pan||pan.id!==e.pointerId)return;
    const p=pan;pan=null;block=false;
    const velocity=performance.now()-p.at<85?p.v:0;
    if(e.type==="pointerup"&&(p.dy>Math.min(p.h*.26,132)||(velocity>.64&&p.dy>24))){dismiss();return;}
    const opacity=getComputedStyle(shade).opacity;
    sheet.style.transform="";shade.style.opacity="";
    if(Math.abs(p.dy)>3&&on()){
      settle(sheet,springFrames(f=>({transform:translate(0,p.dy*(1-f))}),412,.303,.77,clamp(-velocity*1000/p.dy,-8,12)),412);
      play(shade,[{opacity},{opacity:1}],210);
    }
  }
  for(const name of ["pointerup","pointercancel","lostpointercapture"])sheet.addEventListener(name,release);
}
// A vertical gesture stays with the scrolling pane. Only capture a finger
// after it is clearly moving horizontally, and leave the system edges free.
function bindCalendar(change){
  for(const area of all(".page.lessons .day-row,.page.lessons .lesson-list,.page.lessons .secondary-pane .empty")){
    let held=null,swiped=false,blockClickUntil=0;
    const week=area.classList.contains("day-row");
    area.addEventListener("pointerdown",e=>{
      if(!e.isPrimary||e.button!==0||e.clientX<22||e.clientX>innerWidth-22)return;
      blockClickUntil=0;swiped=false;
      held={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,t:performance.now(),
        dx:0,v:0,offset:0,width:area.clientWidth};
    });
    area.addEventListener("pointermove",e=>{
      const g=held;
      if(!g||e.pointerId!==g.id)return;
      const dx=e.clientX-g.x,dy=e.clientY-g.y;
      if(!swiped){
        if(Math.hypot(dx,dy)<9)return;
        if(Math.abs(dx)<1.4*Math.abs(dy)){held=null;return;}
        swiped=true;area.setPointerCapture?.(g.id);handlers.get(area)?.get("base")?.cancel();
      }
      const time=performance.now();
      g.v=lerp(g.v,clamp((e.clientX-g.last)/Math.max(7,time-g.t),-2.8,2.8),.54);
      g.dx=dx;g.last=e.clientX;g.t=time;
      if(on()){
        const distance=Math.min(g.width*.35,110);
        g.offset=distance*Math.tanh(dx/distance);
        area.style.transform=translate(g.offset,0);
        area.style.opacity=String(1-.38*Math.abs(g.offset)/distance);
      }
    });
    function finish(e){
      if(!held||e.pointerId!==held.id)return;
      const g=held;held=null;
      if(!swiped)return;
      swiped=false;blockClickUntil=performance.now()+360;
      const velocity=performance.now()-g.t<85?g.v:0;
      const commit=Math.abs(g.dx)>Math.min(88,g.width*.21)||(Math.abs(g.dx)>=25&&g.dx*velocity>0&&Math.abs(velocity)>.59);
      const old=area.style.opacity;
      area.style.transform="";area.style.opacity="";
      const step=-Math.sign(g.dx);
      if(e.type==="pointerup"&&commit&&area.isConnected&&change(step*(week?7:1))){
        if(week)switchWeek(step);
        else if(on()){
          const dest=$(".page.lessons .lesson-list,.page.lessons .secondary-pane .empty");
          const start=step*Math.min(97,g.width*.25);
          settle(dest,springFrames((f,t)=>({transform:translate(start*(1-f),0),opacity:.2+.8*Math.min(t*3,1)}),388,.305,.88,Math.abs(velocity)*2),388);
        }
      }else if(g.offset&&on()){
        settle(area,springFrames(f=>({transform:translate(g.offset*(1-f),0),opacity:lerp(+old,1,clamp(f,0,1))}),380,.28,.8,clamp(-velocity*1000/g.offset,-5,9)),380);
      }
    }
    for(const ev of ["pointerup","pointercancel","lostpointercapture"])area.addEventListener(ev,finish);
    area.addEventListener("click",e=>{
      if(e.detail&&performance.now()<blockClickUntil){e.preventDefault();e.stopPropagation();blockClickUntil=0;}
    },true);
  }
}
function switchWeek(direction){
  if(!on())return;
  for(const el of all(".week-row>.grow,.day-row,.lesson-list,.calendar .empty")){
    play(el,[{opacity:.2,transform:translate(direction*32,0)},{opacity:1,transform:"none"}],318);
  }
}
function resize(){
  requestAnimationFrame(lensReset);
}
global.addEventListener("resize",resize);
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
global.Takt.fx={capture,pageAfter,sheetCapture,enterSheet,exitSheet,stop,lensReset,play,burst,switchWeek,bindCalendar,popColor};
})(globalThis);
