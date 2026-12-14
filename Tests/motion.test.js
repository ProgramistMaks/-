"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/dynamics");
const D=T.dynamics;
test("all 100 digit pairs conserve the correct lit cells at both ends",()=>{
  for(let i=0;i<10;i++)for(let j=0;j<10;j++){
    const paths=D.digitTransition(i,j);
    const visible=t=>paths.filter(p=>p.kind!==t).map(p=>p[t==="out"?"b":"a"].id).sort((a,b)=>a-b);
    assert.deepEqual(visible("in"),D.glyphs[i].map(p=>p.id));
    assert.deepEqual(visible("out"),D.glyphs[j].map(p=>p.id));
    assert.equal(paths.length,Math.max(D.glyphs[i].length,D.glyphs[j].length));
    for(const p of paths.filter(p=>p.kind==="same"))assert.deepEqual(p.a,p.b);
  }
});
test("midnight rollover and each launch style settle at the same clock",()=>{
  for(const style of ["wave","rain","scatter","none"]){
    for(const prior of [null,"23:59:59"]){
      const tracks=D.makeTracks(prior,"00:00:00",style);
      assert.equal(tracks.filter(p=>p.kind!=="out").length,6*D.glyphs[0].length+4);
      for(const row of tracks){
        for(let t=0;t<=1000;t+=9){
          const p=D.dotAt(row,t,!prior);
          assert(Object.values(p).every(Number.isFinite));
          assert(p.radius>=0&&p.radius<=1.1);assert(p.power>=0&&p.power<=1);
        }
        const end=D.dotAt(row,1001,!prior);
        assert.equal(end.x,row.x1);assert.equal(end.y,row.y1);
      }
    }
  }
});
test("droplets stay on-screen and separate after a high velocity drag on compact and wide panels",()=>{
  for (const w of [225,250,276,302,345,353,393,420,514])for(let n=1;n<=5;n++){
    const h=Math.min(208,Math.max(124,w*.45));
    const balls=Array.from({length:n},()=>({}));
    D.place(balls,w,h);balls[0].drag=true;balls[0].vx=700;
    for(let i=0;i<600;i++){
      if(i<30){balls[0].x=w*i/30;balls[0].y=h*.5;}
      else if(i===30){balls[0].drag=false;balls[0].vx=745;balls[0].vy=-653;}
      D.step(balls,w,h,1/120,i/120);
      for(const b of balls){
        assert(Number.isFinite(b.x+b.y+b.vx+b.vy));
        assert(b.x>=b.r&&b.y>=b.r&&b.x+b.r<=w&&b.y+b.r<=h);
      }
    }
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const a=balls[i],b=balls[j];
      assert(Math.hypot(a.x-b.x,a.y-b.y)>a.r+b.r-1);
    }
  }
});
test("input spring is continuous, bounded and settles promptly",()=>{
  for(const period of [.27,.317,.35]){
    assert.equal(D.spring(0,period),0);
    for(let t=.001;t<.6;t+=.001)assert(D.spring(t,period)<=1.025);
    assert(Math.abs(D.spring(.42,period)-1)<.01);
  }
});

test("opening moons follow the same closed orbit and switch depth at the ring edges",()=>{
  const start=D.satellite(0);
  for(let n=0;n<=800;n++){
    const p=D.satellite(n/800);
    assert(Math.abs(Math.hypot(p.x,p.y,p.z)-.87)<1e-10);
    if(n>0&&n<400)assert(p.z>0);
    if(n>400&&n<800)assert(p.z<0);
  }
  const end=D.satellite(1);
  assert(Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z)<1e-10);
});
test("all five homework labels stay clear during 2,340 horizontal and diagonal gestures",()=>{
  const sizes=[[225,124],[245,132],[276,132],[303,145],[353,169],[395,187],[464,166],
               [355,146],[320,193],[520,160],[609,210],[360,140],[438,146]];
  let cases=0,peak=0;
  for(const [w,h] of sizes)for(let k=0;k<5;k++)for(const travel of [0,.32,.61])
  for(const dy of [-.32*h,3,.32*h])for(const fps of [20,30,60,120]){
    const balls=Array.from({length:5},()=>({})),grab=balls[k];
    D.place(balls,w,h);
    for(let i=0;i<60;i++)D.step(balls,w,h,1/120,i/120);
    const frames=Math.round(.54*fps),slices=Math.ceil(120/fps),dx=travel*w*(k<3?1:-1);
    let x=0,y=0;
    for(let i=0;i<frames+Math.round(.8*fps);i++){
      grab.drag=i<frames;
      if(grab.drag){
        const t=(1-Math.cos((i+1)/frames*Math.PI))/2;
        const vx=t*dx-x,vy=t*dy-y;
        grab.x+=vx;grab.y+=vy;x=t*dx;y=t*dy;
        grab.vx=.57*grab.vx+.43*vx*fps;
        grab.vy=.57*grab.vy+.43*vy*fps;
      }
      for(let j=0;j<slices;j++)D.step(balls,w,h,1/fps/slices,.5+i/fps);
      for(let a=0;a<5;a++)for(let b=a+1;b<5;b++){
        const one=balls[a],two=balls[b];
        const radius=one.r*(one.drag?1.06:1)+two.r*(two.drag?1.06:1);
        peak=Math.max(peak,radius-Math.hypot(one.x-two.x,one.y-two.y));
      }
    }
    cases++;
  }
  assert.equal(cases,2340);
  assert.equal(peak,0,"The visual surface of one assignment crossed another");
});
