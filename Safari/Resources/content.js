// Isolated world in the top-level SGO tab. Read only after local opt-in.
(()=>{
"use strict";
if(window.top!==window||browser.extension?.inIncognitoContext)return;
const reader=globalThis.TaktReader;
const message=msg=>browser.runtime.sendMessage(msg);
let observer=null,timer=0,previous="",running=false,dirty=false,last=0;
function allowed(){
  return reader.canRead(document,location.href);
}
async function inspect(){
  timer=0;
  if(running){dirty=true;return;}
  if(!allowed())return;
  running=true;dirty=false;last=performance.now();
  try{
    const before=location.href;
    const state=await message({action:"state"});
    if(!state?.ticket||!allowed()||before!==location.href)return;
    const page=await reader.scan(document,before);
    if(!page||!allowed()||before!==location.href||dirty)return;
    const snapshot=JSON.stringify({ticket:state.ticket,page});
    if(snapshot===previous)return;
    const result=await message({action:"push",ticket:state.ticket,page});
    if(result?.accepted)previous=snapshot;
  }catch{
    // Do not write page content or errors to browser logs.
  }finally{
    running=false;
    if(dirty)schedule();
  }
}
function schedule(){
  if(!observer||document.hidden)return;
  if(running){dirty=true;return;}
  if(!timer)timer=setTimeout(inspect,Math.max(620,1400-(performance.now()-last)));
}
function stop(){
  observer?.disconnect();observer=null;dirty=false;
  clearTimeout(timer);timer=0;previous="";
}
function watch(){
  stop();
  if(document.hidden||!document.body||!reader.isSite(location.href))return;
  observer=new MutationObserver(schedule);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","aria-hidden","aria-selected","class"]});
  schedule();
}
document.addEventListener("visibilitychange",watch);
window.addEventListener("pagehide",stop);
window.addEventListener("pageshow",watch);
window.addEventListener("popstate",watch);
window.addEventListener("hashchange",watch);
watch();
})();
