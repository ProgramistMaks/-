/* Deterministic motion models, in CSS points and seconds. No timers or DOM here. */
(function(global){
"use strict";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>1-(1-t)**3;
// Unit step of an underdamped spring. v is the initial velocity in lengths / second.
function spring(t,period=.34,damping=.81,v=0){
  if(t<=0)return 0;
  const w=Math.PI*2/period,a=w*damping,b=w*Math.sqrt(1-damping*damping);
  return 1-Math.exp(-a*t)*(Math.cos(b*t)+(a-v)/b*Math.sin(b*t));
}
const glyphs=[
  ["01110","10001","10001","10001","10001","10001","01110"],
  ["00100","01100","10100","00100","00100","00100","11111"],
  ["01110","10001","00001","00010","00100","01000","11111"],
  ["11110","00001","00001","01110","00001","00001","11110"],
  ["00010","00110","01010","10010","11111","00010","00010"],
  ["11111","10000","10000","11110","00001","00001","11110"],
  ["01110","10000","10000","11110","10001","10001","01110"],
  ["11111","00001","00010","00100","01000","01000","01000"],
  ["01110","10001","10001","01110","10001","10001","01110"],
  ["01110","10001","10001","01111","00001","00001","01110"]
].map(segments=>segments.flatMap((row,y)=>Array.from(row,(v,x)=>v==="1"?{x,y,id:y*5+x}:null).filter(Boolean)));
const colon=[{x:0,y:2,id:0},{x:0,y:4,id:1}];
const dist=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
const nearest=(a,targets)=>targets.reduce((winner,x)=>dist(a,x)<dist(a,winner)?x:winner);
// A minimum-cost, one-to-one assignment for the lights that must move.
// Always pass the smaller set first. Stable lights stay fixed between digits.
function assign(from,to){
  const n=from.length,m=to.length;
  if(!n)return [];
  const u=new Float64Array(n+1),v=new Float64Array(m+1),a=new Int16Array(m+1),prev=new Int16Array(m+1);
  for(let i=1;i<=n;i++){
    a[0]=i;
    let j=0;
    const min=new Float64Array(m+1).fill(Infinity),used=new Uint8Array(m+1);
    do{
      used[j]=1;
      const row=a[j];let delta=Infinity,next=0;
      for(let k=1;k<=m;k++)if(!used[k]){
        const d=dist(from[row-1],to[k-1])-u[row]-v[k];
        if(d<min[k]){min[k]=d;prev[k]=j;}
        if(min[k]<delta){delta=min[k];next=k;}
      }
      for(let k=0;k<=m;k++){
        if(used[k]){u[a[k]]+=delta;v[k]-=delta;}
        else min[k]-=delta;
      }
      j=next;
    }while(a[j]);
    do{const t=prev[j];a[j]=a[t];j=t;}while(j);
  }
  const result=[];
  for(let i=1;i<=m;i++)if(a[i])result.push([from[a[i]-1],to[i-1]]);
  return result;
}
const transitions=new Map();
function digitTransition(a,b){
  const key=a+":"+b;
  if(transitions.has(key))return transitions.get(key);
  const old=glyphs[a],next=glyphs[b],items=[];
  const keep=old.filter(o=>next.some(n=>n.id===o.id));
  const disappear=old.filter(x=>!keep.includes(x));
  const appear=next.filter(n=>!keep.some(k=>k.id===n.id));
  for (const point of keep)items.push({a:point,b:point,kind:"same"});
  const shrink=disappear.length>=appear.length;
  const pairs=shrink?assign(appear,disappear).map(([p,q])=>[q,p]):assign(disappear,appear);
  for(const [a,b] of pairs)items.push({a,b,kind:"move"});
  for(const a of disappear)if(!pairs.some(p=>p[0]===a))items.push({a,b:nearest(a,next),kind:"out"});
  for(const b of appear)if(!pairs.some(p=>p[1]===b))items.push({a:nearest(b,old),b,kind:"in"});
  transitions.set(key,items);
  return items;
}
function makeTracks(before,after,style){
  const tracks=[];
  const columns=after.length===8?[0,6,12,14,20,26,28,34]:[0,6,12,14,20];
  const intro=!before||before.length!==after.length;
  for(let i=0;i<after.length;i++){
    const ch=after[i],offset=columns[i],isColon=ch===":";
    const cells=isColon?colon:glyphs[+ch];
    const change=!intro&&ch!==before[i];
    const points=change?digitTransition(+before[i],+ch):cells.map(p=>({a:p,b:p,kind:intro?"enter":"same"}));
    for (const {a,b,kind} of points){
      let x0=offset+a.x,y0=a.y, x1=offset+b.x,y1=b.y;
      const seed=(((offset+b.id)*167+89*a.id+223*i)%257)/257;
      let delay=0,arc=0;
      if(kind==="enter"){
        if(style==="rain"){
          x0+=.3*(seed-.5);y0=-1.5-seed*3;delay=(6-b.y)*22+seed*165;
        }else if(style==="scatter"){
          x0+=Math.cos(seed*29)*(3+6*seed);y0+=Math.sin(seed*29)*6;
          arc=(seed-.5)*3;delay=seed*240;
        }else{
          delay=(x1/(after.length===8?39:25))*260+(6-b.y)*9;
          y0+=2.1;arc=.24;
        }
      }else if(kind!=="same"){
        delay=8*Math.min(y0,y1)+seed*28;
        arc=((a.id+b.id)%2?1:-1)*Math.min(.54,Math.hypot(x1-x0,y1-y0)*.24);
      }
      const dx=x1-x0,dy=y1-y0,len=Math.max(.5,Math.hypot(dx,dy));
      tracks.push({x0,y0,x1,y1,kind,isColon,delay,ax:-dy/len*arc,ay:dx/len*arc});
    }
  }
  return tracks;
}
function dotAt(track,age,initial,point={}){
  const {x0,y0,x1,y1,kind,delay,ax,ay}=track;
  if(!initial&&kind==="same"||age>=950){
    point.x=x1;point.y=y1;point.power=kind==="out"?0:1;point.radius=1;return point;
  }
  const duration=initial?500:326;
  const t=clamp((age-delay)/duration,0,1);
  const f=t===1?1:spring(t*duration/1000,initial?.365:.274,.8);
  const arc=Math.sin(t*Math.PI)*(1-.4*t);
  point.x=lerp(x0,x1,f)+ax*arc;point.y=lerp(y0,y1,f)+ay*arc;
  point.power=kind==="out"?1-ease(t):kind==="enter"||kind==="in"?Math.min(1,t*3.1):1;
  point.radius=kind==="move"?1-.22*arc:kind==="same"?1:kind==="out"?1-t:clamp(f,0,1.08);
  return point;
}
// A circular orbit seen obliquely. The projected major and minor axes match the drawn ring.
function satellite(fraction){
  const phase=fraction*Math.PI*2,tilt=-22*Math.PI/180;
  const x=.87*Math.cos(phase),y=.23*Math.sin(phase),z=Math.sqrt(.87*.87-.23*.23)*Math.sin(phase);
  return {x:x*Math.cos(tilt)-y*Math.sin(tilt),y:x*Math.sin(tilt)+y*Math.cos(tilt),z};
}
function place(balls,width,height){
  const layouts=[
    [[.5,.5,1.22]],
    [[.31,.43,1.18],[.68,.56,.98]],
    [[.22,.44,1.1],[.51,.60,.94],[.79,.38,1.02]],
    [[.18,.56,1.1],[.43,.30,.93],[.60,.70,.87],[.83,.4,.99]],
    [[.17,.54,1.03],[.39,.26,.88],[.5,.73,.96],[.67,.31,.89],[.85,.64,.82]]
  ];
  const layout=layouts[balls.length-1]||[];
  balls.forEach((b,i)=>{
    const [u,v,scale]=layout[i];
    b.r=Math.min(width*.1335,52,height*(balls.length===5?.253:.264))*scale;
    b.x=b.tx=u*width;b.y=b.ty=v*height;b.vx=b.vy=0;b.drag=false;
  });
  step(balls,width,height,0,0,false);
}
function wall(b,w,h){
  const xl=b.r+4,xr=w-b.r-4,yt=b.r+4,yb=h-b.r-4;
  if(b.x<xl||b.x>xr){
    b.x=clamp(b.x,xl,xr);
    if(!b.drag&&(b.x===xl&&b.vx<0||b.x===xr&&b.vx>0))b.vx*=-.42;
  }
  if(b.y<yt||b.y>yb){
    b.y=clamp(b.y,yt,yb);
    if(!b.drag&&(b.y===yt&&b.vy<0||b.y===yb&&b.vy>0))b.vy*=-.42;
  }
}
function step(balls,w,h,dt,time,drift=true){
  if(!w||!h)return;
  let dragging=false;
  for(let i=0;i<balls.length;i++){
    const a=balls[i];
    if(a.drag)dragging=true;
    if(!a.drag){
      const tx=a.tx+(drift?Math.cos(time*.92+i*2.7)*6:0);
      const ty=a.ty+(drift?Math.sin(time*1.1+i*2.1)*7:0);
      a.vx+=((tx-a.x)*23-6.5*a.vx)*dt;
      a.vy+=((ty-a.y)*23-6.5*a.vy)*dt;
      a.x+=a.vx*dt;a.y+=a.vy*dt;
    }
    wall(a,w,h);
  }
  // Push the neighbours first. If pinned against a wall, let the grabbed
  // droplet yield too, instead of drawing one homework title on top of another.
  // Stop as soon as the contact constraints are satisfied.
  for(let pass=0;pass<(dragging?32:16);pass++){
    let adjusted=false;
    for(let i=0;i<balls.length;i++){
      const a=balls[i];
      for(let j=i+1;j<balls.length;j++){
        const b=balls[j];
        const radius=a.r*(a.drag?1.06:1)+b.r*(b.drag?1.06:1)+6;
        let dx=b.x-a.x,dy=b.y-a.y;
        if(dx*dx+dy*dy>=radius*radius)continue;
        if(dx===0&&dy===0){dx=.01;dy=.01;}
        const distance=Math.hypot(dx,dy),nx=dx/distance,ny=dy/distance;
        const heldWeight=pass<2?0:.45;
        const invA=(a.drag?heldWeight:1)/(a.r*a.r),invB=(b.drag?heldWeight:1)/(b.r*b.r);
        if(!invA&&!invB)continue;
        const ma=invA/(invA+invB),mb=1-ma;
        const depth=radius-distance;
        a.x-=nx*depth*ma;a.y-=ny*depth*ma;
        b.x+=nx*depth*mb;b.y+=ny*depth*mb;
        if(pass===0){
          const relative=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
          if(relative<0){
            const impulse=Math.min(800,-relative*1.47);
            a.vx-=nx*impulse*ma;a.vy-=ny*impulse*ma;
            b.vx+=nx*impulse*mb;b.vy+=ny*impulse*mb;
          }
        }
        wall(a,w,h);wall(b,w,h);
        if(depth>.09)adjusted=true;
      }
    }
    if(!adjusted)break;
  }
}
const D={satellite,spring,lerp,ease,clamp,glyphs,digitTransition,makeTracks,dotAt,place,step};
global.Takt.dynamics=D;
})(globalThis);
