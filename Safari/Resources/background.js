// Safari passes the message to this extension's own native handler on iOS.
// No external messaging, browsing history, tabs permission or network requests.
"use strict";
function validSource(sender){
  if(!sender.tab||sender.tab.incognito||sender.frameId!==0)return false;
  try{
    const u=new URL(sender.url);
    return u.origin==="https://sgo.volganet.ru"&&
      !/(?:login|logon|logout|sign[-_]?in|auth|oauth|sso|esia|password|account|callback|redirect|register|recover|token|consent|challenge|profile|settings)/iu.test(u.pathname+u.hash.split("?")[0]);
  }catch{return false;}
}
browser.runtime.onMessage.addListener((request,sender,reply)=>{
  if(sender.id&&sender.id!==browser.runtime.id)return false;
  const popup=sender.url===browser.runtime.getURL("popup.html");
  if(!request||typeof request!=="object")return false;
  let outbound;
  if(popup&&request.action==="summary")outbound={action:"summary"};
  else if(!popup&&validSource(sender)){
    if(request.action==="state")outbound={action:"state"};
    else if(request.action==="push"&&typeof request.ticket==="string"&&request.ticket.length===36&&
      Array.isArray(request.page?.changes)&&request.page.changes.length<=420){
      outbound={action:"push",ticket:request.ticket,page:request.page};
    }
  }
  if(!outbound||JSON.stringify(outbound).length>360000)return false;
  browser.runtime.sendNativeMessage("app.takt.schooldiary",outbound)
    .then(result=>reply(result),()=>reply({status:"unavailable"}));
  return true;
});
