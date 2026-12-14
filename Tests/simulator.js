/* Injected ONLY by --simulator --smoke. Run only on an empty disposable simulator. */
(async function(){
  "use strict";
  const send=(action,msg={})=>window.webkit.messageHandlers.takt.postMessage({action,...msg});
  const $=s=>document.querySelector(s);
  const pause=n=>new Promise(resolve=>setTimeout(resolve,n));
  const require=(v,hint)=>{if(!v)throw Error(hint);};
  const expect=async fn=>{
    for(let i=0;i<200;i++){
      const v=await fn();if(v)return v;
      await pause(50);
    }
    throw Error("Did not reach "+fn.toString().slice(0,125));
  };
  const action=async key=>{
    const button=await expect(()=>$('[data-action="'+key+'"]:not([inert] *)'));
    button.click();await pause(100);
  };
  const report=payload=>send("report",{payload:JSON.stringify(payload)});
  const runErrors=[];
  window.addEventListener("error",event=>runErrors.push(event.message));
  window.addEventListener("unhandledrejection",event=>runErrors.push(String(event.reason)));
  try{
    await expect(()=>$('[data-action="setup"]')||$(".page"));
    if(await send("poseMode")){
      await expect(()=>$(".home-head"));
      await action("add");await action("new:tasks");
      const editor=await expect(()=>$("#editForm"));
      const ss="Русский язык",draft="Упражнение 314. Выписать окончания.";
      editor.elements.subject.value=ss;
      editor.elements.text.value=draft;
      const session=Date.now()+"-"+Math.random().toString(16).slice(2,8);
      let signature="",observed="",lastChange=performance.now();
      const poses=[];
      const poll=async()=>{
        const root=document.documentElement;
        const button=$(".sheet-head [data-action=dismiss]");
        const r=button?.getBoundingClientRect();
        const inside=r&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
        const phase={w:innerWidth,h:innerHeight,axis:root.dataset.axis,edge:root.dataset.edge,
          folded:root.classList.contains("folded"),ready:root.dataset.geometry==="native",
          draft:editor.isConnected&&editor.elements.subject.value===ss&&editor.elements.text.value===draft,
          button:!!inside,session};
        const key=JSON.stringify(phase);
        if(key!==observed){observed=key;lastChange=performance.now();}
        if(key!==signature&&performance.now()-lastChange>490){
          signature=key;poses.push(phase);
          await send("poseReport",{payload:JSON.stringify(poses)});
        }
        if(poses.length<64)setTimeout(poll,120);
      };
      await pause(470);await poll();return;
    }
    const boot=await send("load");
    const restarting=!!boot.payload;
    let widgetInspection=null,ocr=null;
    if(!restarting){
      await action("setup");
      const editor=await expect(()=>$("#setupForm"));
      editor.elements.name.value="Такт";editor.elements.group.value="9 А";
      editor.requestSubmit();
      await expect(()=>$(".home-head"));
      await pause(200);
      await action("tab:lessons");await action("addSchedule");await action("new:lessons");
      const lesson=await expect(()=>$("#editForm"));
      lesson.elements.subject.value="Геометрия";
      lesson.elements.from.value="10:00";lesson.elements.to.value="10:45";
      lesson.elements.room.value="309";lesson.requestSubmit();
      await expect(()=>$(".lesson"));
      await pause(430);
      await action("add");await action("new:tasks");
      const item=await expect(()=>$("#editForm"));
      item.elements.subject.value="Геометрия";item.elements.text.value="Задачи 7 и 8";
      item.requestSubmit();await expect(()=>!$(".sheet"));
      await action("settings");await action("widget");
      await expect(()=>$(".wg-card"));
      if(boot.widget){
        await action("toggle:widget");
        const projection=await expect(async()=>{
          const raw=await send("inspectProjection");
          return raw&&JSON.parse(raw).days.length===35&&JSON.parse(raw);
        });
        require(projection.days[0].lessons[0]?.subject==="Геометрия","App Group lost the lesson");
        require(!projection.tasks&&!JSON.stringify(projection).includes("Задачи 7"),"Invalid projection");
      }
      $(".sheet-head [data-action=dismiss]").click();await expect(()=>!$(".sheet"));
    }
    if(boot.widget&&!restarting){
      const pasted=await send("pasteFixture",{accent:"#c9b9ff"});
      require(pasted==="География\nДЗ: Карта","Native paste provider failed");
      ocr=await send("ocrFixture");
      if(ocr.text){
        const today=window.Takt.dayKey();
        const observed=window.Takt.reviewSchool(window.Takt.blank(),ocr.text,today,today);
        ocr.read=observed.rows.map(v=>[v.schoolKind,v.subject,v.room||v.text,v.from,v.to]);
        ocr.success=observed.rows.some(v=>v.schoolKind==="lessons"&&v.subject==="Физика"&&v.from==="08:30"&&v.to==="09:15"&&v.room==="103")
          &&observed.rows.some(v=>v.schoolKind==="tasks"&&v.subject==="Физика"&&v.text==="Повторить главу");
      }
      widgetInspection=await send("nativeChecks");
      require(widgetInspection?.projection,"Provider did not read the App Group file");
      require(widgetInspection.renders===8,"Native widget renders incomplete: "+(widgetInspection.error||widgetInspection.renders));
    }
    const db=JSON.parse((await send("load")).payload);
    require(db.profile.name==="Такт"&&db.tasks.length===1&&db.lessons.length===1,"Read or write failure");
    await action("tab:tasks");await expect(()=>$(".task-body"));
    require($(".task-body").textContent.includes("Задачи 7"),"Task missing");
    await action("tab:grades");await expect(()=>$(".page.grades"));
    await action("settings");await action("import:lessons");await action("school");
    const page=await expect(()=>$("#schoolForm"));
    page.elements.text.value="08:30–09:15 Физика каб. 103\nДЗ: № 77\nОценка: 5×2";
    page.requestSubmit();await expect(()=>$("#reviewForm"));
    require(document.querySelectorAll("#review-records input").length===3,"Incomplete day review");
    $(".sheet-head [data-action=dismiss]").click();await expect(()=>!$(".sheet"));
    require(JSON.parse((await send("load")).payload).grades.length===0,"Unconfirmed import was saved");
    await action("tab:home");await expect(()=>$(".dots-clock"));await pause(1200);
    require($(".dots-clock").width>1&&$(".bubble"),"Empty clock or homework field");
    require([...document.querySelectorAll(".page,.pane,#nav")].every(e=>e.scrollWidth<=e.clientWidth+3),"Layout overflow");
    const root=document.documentElement;
    require(root.dataset.geometry==="native"&&root.style.getPropertyValue("--nt")!=="","No scene geometry");
    require(!runErrors.length,runErrors.join(" | "));
    await report({ok:true,pass:restarting?2:1,widget:boot.widget,width:innerWidth,height:innerHeight,
      axis:root.dataset.axis,edge:root.dataset.edge,scale:devicePixelRatio,widgetInspection,ocr});
  }catch(error){
    await report({ok:false,error:String(error),events:runErrors});
  }
})();
