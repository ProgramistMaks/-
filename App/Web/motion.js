/* Visible motion is coordinated on the display clock. Static scenes sleep until a boundary. */
(function(global){
"use strict";
const T=global.Takt,D=T.dynamics;
const reduce=matchMedia("(prefers-reduced-motion: reduce)");
let lowPower=false,options=T.blank().settings;
let clocks=[],field=null,balls=[],weather=null,flakes=[],weatherKind="off",activeLayer=null;
let width=0,height=0,frame=0,wakeTimer=0,prev=0,skyTime=0,simTime=0,boostUntil=0,observer;
let drawSkyAt=0,skySignature="",held=null;
const moving=()=>options.motion&&!reduce.matches;
const canDrift=()=>moving()&&!lowPower;
const contentVisible=()=>!document.hidden;
const stillEnough=()=>!canDrift()&&!held&&performance.now()>boostUntil;
function configure(canvas,ceiling=3){
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(T.layout.drawingScale(),ceiling);
  const c=canvas.getContext("2d");
  const pw=Math.round(w*ratio),ph=Math.round(h*ratio);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  c.setTransform(ratio,0,0,ratio,0,0);
  return {canvas,w,h,c,visible:true};
}
function star(c,x,y,r){
  c.moveTo(x,y-r);
  c.quadraticCurveTo(x,y,x+r,y);c.quadraticCurveTo(x,y,x,y+r);
  c.quadraticCurveTo(x,y,x-r,y);c.quadraticCurveTo(x,y,x,y-r);
}
function paths(c,x,y,r,shape){
  if(shape==="square"){
    if(c.roundRect)c.roundRect(x-r,y-r,2*r,2*r,r*.3);
    else c.rect(x-r,y-r,2*r,2*r);
  }else if(shape==="star")star(c,x,y,r*1.32);
  else {c.moveTo(x+r,y);c.arc(x,y,r,0,Math.PI*2);}
}
function configureClock(canvas){
  const view=configure(canvas);
  const full=options.seconds&&canvas.dataset.short!=="1";
  const cols=full?39:25,unit=Math.min(view.w/cols,view.h/7);
  const ox=(view.w-unit*(cols-1))/2,oy=(view.h-unit*6)/2;
  const base=new Path2D(),dotSize=unit*.069;
  for(let col=0;col<cols;col++)for(let row=0;row<7;row++){
    const x=ox+col*unit,y=oy+row*unit;
    base.moveTo(x+dotSize,y);base.arc(x,y,dotSize,0,Math.PI*2);
  }
  return {...view,cols,unit,ox,oy,base,full,label:null,tracks:[],lastPaint:0,finish:0,dirty:true};
}
function clockLabel(now,full){
  return T.pad(options.h24?now.getHours():now.getHours()%12||12)+":"+T.pad(now.getMinutes())+(full?":"+T.pad(now.getSeconds()):"");
}
function paintClock(block,now,time,animated){
  const {c,w,h,canvas,unit,ox,oy,base,full}=block;
  if(!w||!h||!block.visible)return false;
  const label=clockLabel(now,full);
  if(label!==block.label){
    const first=!block.label;
    const play=animated&&options.transition!=="none"&&(!first||block.enter);
    block.tracks=D.makeTracks(block.label,label,options.transition);
    block.label=label;block.initial=first;block.begin=time;
    block.finish=play?time+(first?850:440):0;
    block.dirty=true;
    canvas.setAttribute("aria-label",label+(options.h24?"":now.getHours()>=12?" PM":" AM"));
  }
  if(!block.dirty&&block.finish===0)return false;
  if(!animated||time>=block.finish)block.finish=0;
  if(block.finish&&time-block.lastPaint<7)return true;
  block.lastPaint=time;block.dirty=false;
  const age=block.finish?time-block.begin:1000;
  c.clearRect(0,0,w,h);c.fillStyle="#fbfaff";c.globalAlpha=.265;c.fill(base);
  const radius=unit*.492*options.radius/100;
  const dot={};
  if(!block.finish){
    c.globalAlpha=1;
    for(const colon of [false,true]){
      c.fillStyle=colon?T.accents[options.accent]:"#fbfaff";
      c.beginPath();
      for(const track of block.tracks){
        if(track.kind==="out"||track.isColon!==colon)continue;
        paths(c,ox+track.x1*unit,oy+track.y1*unit,radius,options.shape);
      }
      c.fill();
    }
  }else{
    for(const track of block.tracks){
      D.dotAt(track,age,block.initial,dot);
      if(dot.power<.01||dot.radius<.01)continue;
      c.globalAlpha=dot.power;
      c.fillStyle=track.isColon?T.accents[options.accent]:"#fbfaff";
      c.beginPath();paths(c,ox+dot.x*unit,oy+dot.y*unit,radius*dot.radius,options.shape);c.fill();
    }
  }
  c.globalAlpha=1;
  return block.finish>0;
}
// These compositor animations need no JavaScript frame loop, including for depth changes.
let orbits=[],planet=null,planetSize=0;
function configureIntro(){
  const target=document.querySelector(".planet");
  const diameter=target?.offsetWidth||0;
  if(!target||target!==planet||!canDrift()||diameter!==planetSize){
    for(const animation of orbits)animation.cancel();
    orbits=[];planet=target;planetSize=diameter;
  }
  if(!target||!diameter||!canDrift()||!target.animate)return;
  if(!orbits.length){
    const paths=Array.from({length:193},(_,i)=>{
      const {x,y,z}=D.satellite(i/192);
      const transform="translate(-50%,-50%) translate3d("+(x*diameter).toFixed(2)+"px,"+(y*diameter).toFixed(2)+"px,0) scale("+(1+.13*z).toFixed(3)+")";
      return {offset:i/192,transform};
    });
    for(const [name,phase] of [[".s1",.49],[".s2",.969]]){
      const moon=document.querySelector(name);if(!moon)continue;
      const duration=38500;
      const timing={duration,iterations:Infinity,delay:-duration*phase,easing:"linear"};
      orbits.push(moon.animate(paths,timing));
      orbits.push(moon.animate([
        {zIndex:3,offset:0},{zIndex:3,offset:.49999},{zIndex:0,offset:.5},{zIndex:0,offset:1}
      ],timing));
    }
  }
  const pause=!!activeLayer||document.hidden;
  for(const a of orbits){
    if(pause&&a.playState!=="paused")a.pause();
    else if(!pause&&a.playState==="paused")a.play();
  }
}
function makeWeather(force=false){
  const canvas=document.querySelector(".sheet:not(.leaving) #skyPreview")||document.getElementById("weather");if(!canvas)return;
  const mini=canvas.id==="skyPreview";
  const month=new Date().getMonth();
  const type=options.effect==="season"?["snow","petal","star","leaf"][Math.floor(((month+1)%12)/3)]:options.effect;
  const signature=[innerWidth,innerHeight,type,options.density,T.layout.drawingScale(),lowPower,moving()].join("/");
  if(skySignature===signature&&canvas===weather?.canvas&&canvas.clientWidth===weather.w&&canvas.clientHeight===weather.h&&!force)return;
  skySignature=signature;
  weather=configure(canvas,type==="star"?2:1.55);
  const {w,h,c}=weather;
  c.clearRect(0,0,w,h);flakes=[];weatherKind=type;
  canvas.classList.toggle("twinkle",type==="star"&&canDrift());
  if(type==="off"||options.density===0||!w||!h)return;
  let seed=501;
  const rand=()=>{seed=(seed*48271)%2147483647;return seed/2147483647;};
  const count=Math.floor(options.density*(type==="star"?1.8:.94)*Math.min(1.48,w*h/(mini?79000:305000)));
  for(let i=0;i<count;i++){
    const z=rand();
    flakes.push({x:rand()*w,y:rand()*h,angle:rand()*6.28,alpha:.15+z*.51,
      r:type==="star"?.46+rand()**3*1.4:type==="snow"?.6+z*2:2+z*4.2,speed:14+z*32,swing:7+rand()*19});
  }
  paintSky(0);
}
function paintSky(dt) {
  if(!flakes.length||!weather)return;
  const {c,w,h}=weather;
  c.clearRect(0,0,w,h);
  skyTime+=dt;
  for(const p of flakes){
    const phase=skyTime*.98+p.angle;
    c.globalAlpha=p.alpha;
    if(weatherKind==="star"){
      c.fillStyle="#f2edff";c.beginPath();
      if(p.r>1.55)star(c,p.x,p.y,p.r*2.35);else c.arc(p.x,p.y,p.r,0,6.29);
      c.fill();continue;
    }
    p.y+=dt*p.speed;
    if(p.y>h+14)p.y=-14;
    const x=p.x+Math.sin(phase)*p.swing+Math.sin(phase*.47)*11;
    if(weatherKind==="snow"){
      c.fillStyle="#fff";c.beginPath();c.arc(x,p.y,p.r,0,6.29);c.fill();continue;
    }
    const leaf=weatherKind==="leaf";
    c.save();c.translate(x,p.y);c.rotate(phase+Math.sin(phase*.8)*.72);
    c.scale(p.r,Math.max(.38,p.r*(.28+Math.abs(Math.cos(phase*1.6))*.67)));
    c.fillStyle=leaf?(p.speed>33?"#ffbb77":"#ed9068"):(p.speed>32?"#ffa6ca":"#f3d9fa");
    c.beginPath();c.moveTo(0,-1.23);
    if(leaf){c.bezierCurveTo(.83,-.35,.8,.44,0,1.3);c.bezierCurveTo(-.78,.44,-.8,-.4,0,-1.23);}
    else{c.bezierCurveTo(.75,-.42,1.14,.84,.33,.98);c.lineTo(0,.71);c.lineTo(-.28,.97);c.bezierCurveTo(-1.18,.92,-.92,-.43,0,-1.23);}
    c.fill();c.restore();
  }
  c.globalAlpha=1;
}
function drawBodies(){
  for(const b of balls){
    const x=(b.x-b.r).toFixed(2),y=(b.y-b.r).toFixed(2);
    const pos="translate3d("+x+"px,"+y+"px,0)";
    if(pos!==b.pos){b.pos=pos;b.el.style.transform=pos;}
  }
}
function arrangeBodies(){
  if(!field)return;
  width=field.clientWidth;height=field.clientHeight;
  held=null;
  D.place(balls,width,height);
  for(const b of balls){
    b.el.style.width=b.el.style.height=2*b.r+"px";
    b.el.style.setProperty("--type",Math.max(11,Math.min(16,b.r*.36))+"px");
    b.el.classList.remove("held");
  }
  drawBodies();
}
function prepareField(){
  field=document.getElementById("bubbles");balls=[];held=null;
  if(!field)return;
  for(const el of field.querySelectorAll(".bubble")){
    const b={el,drag:false,dist:0,cancelClick:false};
    balls.push(b);
    el.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||held)return;
      b.cancelClick=false;b.dist=0;
      if(!moving())return;
      el.setPointerCapture?.(e.pointerId);
      b.drag=true;held=b;b.id=e.pointerId;b.px=e.clientX;b.py=e.clientY;b.vx=b.vy=0;
      b.at=performance.now();el.classList.add("held");
      ensureFrame();
    };
    el.onpointermove=e=>{
      if(held!==b||e.pointerId!==b.id)return;
      const dx=e.clientX-b.px,dy=e.clientY-b.py,time=performance.now();
      b.dist+=Math.hypot(dx,dy);
      b.x+=dx;b.y+=dy;
      const delta=Math.max(8,time-b.at);
      b.vx=D.lerp(b.vx,D.clamp(dx*1000/delta,-790,790),.43);
      b.vy=D.lerp(b.vy,D.clamp(dy*1000/delta,-790,790),.43);
      b.at=time;b.px=e.clientX;b.py=e.clientY;
      if(b.dist>8)b.cancelClick=true;
      ensureFrame();
    };
    const release=e=>{
      if(held!==b)return;
      if(e.type==="pointercancel"||performance.now()-b.at>85)b.vx=b.vy=0;
      b.drag=false;held=null;boostUntil=performance.now()+1650;
      el.classList.remove("held");ensureFrame();
    };
    el.onpointercancel=el.onlostpointercapture=el.onpointerup=release;
    el.onclick=e=>{
      if(b.cancelClick&&e.detail!==0){e.stopPropagation();e.preventDefault();}
      b.cancelClick=false;
    };
  }
  arrangeBodies();
}
function driveBodies(dt){
  const slices=Math.max(1,Math.ceil(dt*120));
  for(let step=0;step<slices;step++){
    simTime+=dt/slices;
    D.step(balls,width,height,dt/slices,simTime,canDrift());
  }
  drawBodies();
}
function cancel(){
  if(frame)cancelAnimationFrame(frame);
  clearTimeout(wakeTimer);frame=0;wakeTimer=0;
}
function ensureFrame(){
  if(frame||!contentVisible())return;
  clearTimeout(wakeTimer);wakeTimer=0;
  frame=requestAnimationFrame(tick);
}
function tick(time){
  frame=0;if(!contentVisible())return;
  const now=new Date();
  const dt=prev?Math.min(.045,Math.max(0,(time-prev)/1000)):0;
  const movement=moving(),overlay=!!activeLayer;
  let again=false,clockWake=Infinity;
  for(const block of clocks){
    if(!block.visible||!block.canvas.isConnected||overlay&&!block.canvas.closest(".sheet"))continue;
    if(paintClock(block,now,time,movement))again=true;
    clockWake=Math.min(clockWake,block.full?1000:60000);
  }
  const sky=canDrift()&&(!overlay||weather?.canvas.id==="skyPreview")&&weatherKind!=="star"&&flakes.length>0;
  if(sky&&time-drawSkyAt>=31){
    paintSky(Math.min(.06,(time-drawSkyAt)/1000));drawSkyAt=time;
  }
  if(!overlay&&field?.isConnected&&field.visible!==false&&balls.length&&!stillEnough()&&movement){
    if(dt>.007||!prev){driveBodies(dt);prev=time;}
    again=true;
  }else prev=0;
  if(again)ensureFrame();
  else if(sky)wakeTimer=setTimeout(ensureFrame,Math.max(12,28-(performance.now()-drawSkyAt)));
  else if(Number.isFinite(clockWake))wakeTimer=setTimeout(ensureFrame,clockWake-Date.now()%clockWake+5);
}
function resubscribe(enter=false){
  observer?.disconnect();observer=null;
  clocks=Array.from(document.querySelectorAll(".dots-clock:not(.leaving *)"),configureClock);
  activeLayer=document.querySelector(".sheet:not(.leaving)");
  configureIntro();
  const now=new Date(),time=performance.now();
  for(const c of clocks){
    c.enter=enter&&(!activeLayer||activeLayer.contains(c.canvas));
    paintClock(c,now,time,moving());
  }
  if(global.IntersectionObserver){
    observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.target===field)field.visible=entry.isIntersecting;
        const clock=clocks.find(b=>b.canvas===entry.target);if(clock)clock.visible=entry.isIntersecting;
      }
      ensureFrame();
    });
    if(field?.isConnected)observer.observe(field);
    for(const c of clocks)observer.observe(c.canvas);
  }
  cancel();prev=0;ensureFrame();
}
function resize(){
  makeWeather();
  if(field?.isConnected&&(width!==field.clientWidth||height!==field.clientHeight))arrangeBodies();
  resubscribe();
}
function mount(settings,enter=false){
  options=settings;prepareField();makeWeather();resubscribe(enter);
}
function refresh(settings,replay=false){
  options=settings;makeWeather();resubscribe(replay);
}
function setLowPower(flag){
  if(lowPower===!!flag)return;
  lowPower=!!flag;document.body.classList.toggle("low-power",lowPower);
  if(lowPower)boostUntil=0;
  refresh(options);
}
document.addEventListener("visibilitychange",()=>{
  cancel();prev=0;
  if(!document.hidden){makeWeather();resubscribe();}else configureIntro();
});
reduce.addEventListener?.("change",()=>{refresh(options);if(reduce.matches)T.fx?.stop();});
global.Takt.motion={mount,refresh,resize,setLowPower,moving};
})(globalThis);
