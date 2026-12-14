// Isolated world in the top-level SGO tab. Read only after local opt-in.
(()=>{
"use strict";
if(window.top!==window||browser.extension?.inIncognitoContext)return;
const reader=globalThis.TaktReader;
const message=msg=>browser.runtime.sendMessage(msg);
let observer=null,timer=0,previous="",running=false,dirty=false,last=0,generation=0;
const relevant="table,[role=table],[role=grid],[role=listitem],article,.lesson,.lesson-card,.diary-lesson,.diary-entry,.schedule-item,.homework-card,.grade-card,.lesson-item,h1,h2,h3,h4,h5,h6,[role=heading],.student-name,.current-student,.learner-name,.selected-student,.date-header,.day-title,.lesson-date,.day-header,.diary-date,.diary-day-header";
function changesInDiary(changes){
  // Ignore ticking clocks, animations and page chrome outside the diary.
  if(!observer||document.hidden)return;
  for(const entry of changes){
    const target=entry.target.nodeType===1?entry.target:entry.target.parentElement;
    if(target?.closest(relevant)){schedule();return;}
    if(entry.type==="attributes"&&entry.attributeName!=="class"&&target?.querySelector(relevant)){schedule();return;}
    for(const node of entry.addedNodes){
      if(node.nodeType===1&&(node.matches(relevant)||node.querySelector(relevant))){schedule();return;}
    }
  }
}
function allowed(){
  return reader.canRead(document,location.href);
}
async function inspect(){
  timer=0;
  if(running){dirty=true;return;}
  if(!allowed())return;
  running=true;dirty=false;last=performance.now();
  try{
    const before=location.href,turn=generation;
    const state=await message({action:"state"});
    if(turn!==generation||!allowed()||before!==location.href)return;
    if(!state?.ticket){
      if(state?.status==="off")stop();
      return;
    }
    const page=await reader.scan(document,before);
    if(!page||turn!==generation||!allowed()||before!==location.href||dirty)return;
    const snapshot=JSON.stringify({ticket:state.ticket,page});
    if(snapshot===previous)return;
    const result=await message({action:"push",ticket:state.ticket,page});
    if(turn===generation&&(result?.accepted||result?.status==="unreadable"))previous=snapshot;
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
  generation++;observer?.disconnect();observer=null;dirty=false;
  clearTimeout(timer);timer=0;previous="";
}
function watch(){
  stop();
  if(document.hidden||!document.body||!reader.isSite(location.href))return;
  observer=new MutationObserver(changesInDiary);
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
