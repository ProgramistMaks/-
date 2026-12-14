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
    await expect(async()=>await send("inspectOpening"));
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
      let resumed=0;
      const resume=window.taktResume;
      window.taktResume=(...args)=>{resumed++;return resume(...args);};
      const poll=async()=>{
        const root=document.documentElement;
        const button=$(".sheet-head [data-action=dismiss]");
        const r=button?.getBoundingClientRect();
        const inside=r&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
        const phase={w:innerWidth,h:innerHeight,axis:root.dataset.axis,edge:root.dataset.edge,
          folded:root.classList.contains("folded"),ready:root.dataset.geometry==="native",
          draft:editor.isConnected&&editor.elements.subject.value===ss&&editor.elements.text.value===draft,
          button:!!inside,session,resumed};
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
    let widgetInspection=null,ocr=null,resizeChecks=[];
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
    if(boot.widget&&!restarting){
      // These are synthetic size fixtures in a real iOS WKWebView, deliberately
      // separate from the unmodified XCTest scene that follows both cold launches.
      const original=[innerWidth,innerHeight];
      await action("add");await action("new:tasks");
      const editor=await expect(()=>$("#editForm"));
      editor.elements.subject.value="Русский язык";
      editor.elements.text.value="Упражнение 314";
      const r=document.documentElement;
      const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await pause(500);
      try{
        for(const [size,w,h,fold,axis] of [
          ["wide",951,669,[0,0,0,0],"x"],["wide",951,669,[456,0,39,669],"x"],
          ["tall",669,951,[0,456,669,39],"y"],["tall",669,951,[0,0,0,0],"x"]
        ]){
          await send("sizeFixture",{size});
          await expect(()=>innerWidth===w&&innerHeight===h);
          const wide=w>h;
          window.taktGeometry({w,h,side:wide?1:0,safe:wide?[0,84,0,0]:[34,4,22,4],fold,bar:wide?[164,0]:[0,0],type:100});
          await frame();await pause(320);
          require(r.dataset.axis===axis&&r.classList.contains("folded")===!!fold[2],"Wrong display fixture: "+[w,h,axis,fold,r.dataset.axis]);
          const sheet=$(".sheet"),rect=sheet.getBoundingClientRect();
          const x=$(".sheet-head [data-action=dismiss]").getBoundingClientRect();
          require(x.top>=0&&x.left>=0&&x.right<=w+1&&x.bottom<=h+1,"Close button on another display");
          require(!fold[2]||(wide?rect.left>=fold[0]+fold[2]-1:rect.top>=fold[1]+fold[3]-1),"Fold covers editor "+JSON.stringify(rect));
          require(editor.isConnected&&editor.elements.subject.value==="Русский язык"&&editor.elements.text.value==="Упражнение 314","Draft lost in size fixture");
          resizeChecks.push({w,h,axis,folded:!!fold[2],editor:[rect.left,rect.top,rect.width,rect.height].map(Math.round)});
        }
      }finally{await send("sizeFixture",{size:"restore"});}
      await expect(()=>innerWidth===original[0]&&innerHeight===original[1]);
      await frame();
      require(editor.isConnected&&editor.elements.text.value==="Упражнение 314","Draft lost on restoration");
      $(".sheet-head [data-action=dismiss]").click();await expect(()=>!$(".sheet"));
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
    require(JSON.parse((await send("load")).payload).grades.length===(restarting&&window.TaktSafari?1:0),"Unconfirmed import was saved");
    await action("tab:home");await expect(()=>$(".dots-clock"));await pause(1200);
    require($(".dots-clock").width>1&&$(".bubble"),"Empty clock or homework field");
    require([...document.querySelectorAll(".page,.pane,#nav")].every(e=>e.scrollWidth<=e.clientWidth+3),"Layout overflow");
    const root=document.documentElement;
    require(root.dataset.geometry==="native"&&root.style.getPropertyValue("--nt")!=="","No scene geometry");
    require(!runErrors.length,runErrors.join(" | "));
    const pixels=k=>parseFloat(root.style.getPropertyValue("--"+k));
    const box=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round);};
    const nav=box($("#nav")),clock=box($(".clock-card"));
    const margins={safe:["nt","nr","nb","nl"].map(pixels),bar:["rail-top","rail-bottom"].map(pixels),nav,clock};
    if(root.classList.contains("shared-edge")){
      require(nav[1]>=margins.bar[0]&&nav[1]+nav[3]<=innerHeight-margins.bar[1],"Navigation reaches the status area");
      require(nav[0]+nav[2]<=clock[0]||nav[0]>=clock[0]+clock[2],"Navigation reaches the clock");
      require(clock[2]>innerWidth-137,"A second strip was reserved for navigation");
    }
    let safari=null;
    if(window.TaktSafari){
      require(window.isSecureContext&&!!globalThis.crypto?.subtle,"WebCrypto missing in local diary");
      const box=async command=>JSON.parse(await send("safariBox",{command,argument:""}));
      if(!restarting)require((await box("enable")).status==="waiting","Consent switch failed");
      await send("sgoFixture",{corrected:restarting});
      require((await box("read")).pending,"Missing Swift inbox");
      window.taktResume(false);
      await expect(async()=>!(await box("read")).pending);
      const stored=JSON.parse((await send("load")).payload);
      require(stored.grades.length===1&&stored.grades[0].value===(restarting?5:4)&&
        stored.sourceIndex.records.length===(restarting?2:1),"Automatic grade reconciliation failed");
      require(restarting?!stored.periods&&stored.lessons.some(r=>r.subject==="История"&&r.ordinal===2&&r.from==="09:10"):
         stored.periods?.length===1&&stored.periods[0].period===2,"Missing numbered or timed school lesson");
      const projection=await expect(async()=>{
        const raw=await send("inspectProjection");
        if(!raw||raw.includes("sourceIndex"))return false;
        const rows=JSON.parse(raw).days[1]?.lessons.filter(l=>l.subject==="История");
        return rows?.length===1&&(restarting?rows[0].from==="09:10"&&!rows[0].period:rows[0].period===2&&!rows[0].from)&&raw;
      });
      require(!projection.includes("Тестовый пример"),"Grade note in widget");
      await action("settings");await action("portal");
      await expect(()=>$(".sgo-totals"));
      const layout=$(".sheet-content");
      require(layout.scrollWidth<=layout.clientWidth+2,"Safari sheet overflow");
      safari={count:stored.grades.length,value:stored.grades[0].value,queueEmpty:true};
    }
    await report({ok:true,margins,resizeChecks,safari,pass:restarting?2:1,widget:boot.widget,width:innerWidth,height:innerHeight,
      axis:root.dataset.axis,edge:root.dataset.edge,scale:devicePixelRatio,widgetInspection,ocr});
  }catch(error){
    await report({ok:false,error:String(error),events:runErrors,measured:[innerWidth,innerHeight]});
  }
})();
