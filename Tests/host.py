"""Test double for message dispatch only. Provides no Apple frameworks or account."""
native_test="""
(() => {
 let db=window.beginData||"",lock=false,projection="",bell=null;
 window.requests=[];
 window.nextError="";
 const bridge={postMessage:async msg=>{
   const {action,payload}=msg;window.requests.push(msg);
   if(window.nextError===action){window.nextError="";throw new Error("Сбой записи");}
   if(window.pauseAction===action){
     window.pauseAction="";
     await new Promise(resolve=>{window.resumeAction=resolve});
   }
   switch(action){
    case "load":return {payload:db,lock,widget:!window.testStandalone,bell:!window.testStandalone,lowPower:true,route:""};
    case "lock":return lock=msg.enable;
    case "pasteFixture":return "География\\nДЗ: Карта";
    case "pasteSchool":return "География\\nДЗ: Карта";
    case "scan":return "Чт\\n09:00 – 09:45\\nБиология\\nКаб. 115";
    case "save":db=payload;break;
    case "erase":db="";lock=false;bell=null;projection="";break;
    case "bell":{
        if(window.liveDisabled)return "disabled";
        if(msg.command==="stop"||bell!==payload)bell=null;
        if(msg.command==="start"&&payload!=="null")bell=payload;
        return bell?"running":"ready";
    }
    case "export": case "allowNotifications": case "haptic": case "portal":
    case "schedule":break;
    case "syncWidget":projection=msg.payload;break;
    case "ocrFixture":return {simulated:true,text:"Физика\\n08:30–09:15\\nКаб. 103\\nДомашнее задание\\nПовторить главу"};
    case "nativeChecks":return {projection:!!projection, renders:8, simulated:true};
    case "inspectProjection":return projection;
    case "sizeFixture":return new Promise(done=>{
        window.requestedSize=msg.size;window.resizeDone=()=>{window.requestedSize="";done(true);};
    });
    case "inspectOpening":return true;
    case "poseMode":return !!window.poseMode;
    case "poseReport":window.poseReport=JSON.parse(payload);break;
    case "report":window.result=JSON.parse(payload);break;
    default:throw new Error("Unknown bridge action "+action);
   }
   return true;
 }};
 Object.defineProperty(globalThis,"webkit",{value:{messageHandlers:{takt:bridge}},configurable:true});
})()"""
