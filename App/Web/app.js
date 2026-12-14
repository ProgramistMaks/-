(function(global){
"use strict";
const T=global.Takt;
const {icon:I,pad,monthDay,labelDate,fullDays,weekdays,dayKey,localDate,isDay,shift,weekday,monday,week,minutes,hhmm,upper,plural,lessonCount,taskCount,uid,norm,fixed,active,average,group,subjects,current,dayLessons,sortTasks,check}=T;
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const E=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const names={home:"Стена",tasks:"ДЗ",lessons:"Уроки",grades:"Оценки"};
const types={tasks:"Задание",lessons:"Урок",grades:"Оценка"};
const titles={tasks:"Добавить задание",lessons:"Добавить урок",grades:"Добавить оценку"};
const sections={clock:["Часы","clock"],bell:["Сейчас и дальше","bell"],tasks:["Капли заданий","tasks"],assistant:["Помощник","assist"],week:["Нагрузка на неделю","lessons"],grades:["Средний балл","grades"],portal:["Моя школа","portal"]};
const shortNames={"английский язык":"Англ.","русский язык":"Русский","физическая культура":"Физ-ра","физкультура":"Физ-ра","литература":"Лит-ра","математика":"Матем.","обществознание":"Общ.","информатика":"Инф.","геометрия":"Геом.","география":"Геогр.","биология":"Био.","технология":"Технол."};
const short=s=>shortNames[norm(s)]||(s.length>8?s.slice(0,6)+"…":s);
const tabTitles={home:"Стена",tasks:"Домашка",lessons:"Уроки",grades:"Оценки"};
const ACCENT_NAMES={luna:"Луна",lime:"Лайм",white:"Белый",cherry:"Вишня",sky:"Лёд",peach:"Персик"};
const dbKey="takt.v1";
const PORTAL="https://www.gosuslugi.ru/school/schedule";
const native=global.webkit?.messageHandlers?.takt;
let state=T.blank(),started=false,ready=false,tab="home",date=dayKey(),lastDay=dayKey(),taskFilter="active",gradeFilter="subject",gradePeriod="all",query="",looking=false;
let sheets=[],freshPhoto=null,focusBefore=null,localLock=false,widgetOK=false,importBuffer=null,preview=null,undo=null,lastScene="",lastMinute="",busy=false;
let startStep=0,noticeTimer,queryHistory=[],pendingSave=Promise.resolve(),lastRoute="",scrolls={};
const motionOK=()=>state.settings.motion&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
const B=(action,body,cls="",label="",attrs="")=>`<button type="button" class="${cls}" data-action="${E(action)}"${label?` aria-label="${E(label)}"`:""} ${attrs}>${body}</button>`;
const C=(action,name,label,cls="",size=21)=>B(action,I(name,size),"round "+cls,label);
const btn=(a,t,icon,cls="primary")=>B(a,(icon?I(icon):"")+E(t),"wide "+cls);
const small=(text,cls="")=>`<div class="eyebrow ${cls}">${text}</div>`;
const lead=(text,cls="")=>`<p class="lead ${cls}">${text}</p>`;
const rail=(a,icon,title,sub="",extra="",cls="",attrs="")=>B(a,`<span class="rail-icon">${I(icon,21)}</span><span class="grow"><b>${E(title)}</b>${sub?`<small>${E(sub)}</small>`:""}</span>${extra||I("chevron",17,"muted")}`,"rail "+cls,"",attrs);
const pill=(text,cls="")=>`<span class="pill ${cls}">${text}</span>`;
const cap=(text,action="")=>`<div class="cap">${small(text)}${action}</div>`;
const empty=(icon,title,sub,a,label)=>`<div class="empty"><span class="empty-icon">${I(icon,26)}</span><b>${E(title)}</b>${lead(E(sub))}${a?btn(a,label,"plus","secondary"):""}</div>`;
const field=(label,content,cls="")=>`<label class="field ${cls}"><span>${E(label)}</span>${content}</label>`;
const input=(name,value="",placeholder="",type="text",extra="")=>`<input type="${type}" name="${name}" value="${E(value)}" placeholder="${E(placeholder)}" ${extra}>`;
const options=(name,choices,selected,extra="")=>`<select name="${name}" ${extra}>${Object.entries(choices).map(([v,t])=>`<option value="${E(v)}"${String(selected)===v?" selected":""}>${E(t)}</option>`).join("")}</select>`;
const submit=label=>`<button type="submit" class="wide primary">${E(label)}</button>`;
const seg=(key,values,val,cls="")=>`<div class="seg ${cls}">${Object.entries(values).map(([v,label])=>B(key+":"+v,E(label),val===v?"on":"","",`aria-pressed="${val===v}"`)).join("")}</div>`;
const toggle=(v)=>`<span class="toggle ${v?"on":""}" aria-hidden="true"><i class="knob"></i></span>`;
const switchRow=(key,name,title,sub="",val=state.settings[key])=>rail("toggle:"+key,name,title,sub,toggle(val),"",`role="switch" aria-checked="${!!val}"`);
const marker=()=>`<span class="logo" aria-hidden="true">${Array.from({length:16},(_,i)=>`<i class="d${i}"></i>`).join("")}</span>`;
const avatar=(big=false,photo=state.profile.avatar)=>`<span class="avatar ${big?"big":""}">${photo?`<img src="${E(photo)}" alt="">`:E(Array.from(state.profile.name.trim())[0]?.toLocaleUpperCase("ru")||"Т")}</span>`;
function toast(message,id="",label=""){
  clearTimeout(noticeTimer);
  const el=$("#notice");
  el.innerHTML=`<span>${E(message)}</span>${id?B(id,E(label),"text-link"):""}`;
  el.classList.add("shown");
  noticeTimer=setTimeout(hideToast,id?6000:3100);
}
function hideToast(){$("#notice").classList.remove("shown");}
function warn(error){
  const target=$(".feedback");
  const description=error?.message||(typeof error==="string"&&error)||"Не удалось выполнить действие.";
  if(target){target.textContent=description;target.scrollIntoView({block:"nearest"});}
  else toast(description);
}
async function call(action,data={}){
  if(native)return native.postMessage({action,...data});
  if(action==="load")return {payload:localStorage.getItem(dbKey)||"",lock:false,widget:false};
  if(action==="save"){localStorage.setItem(dbKey,data.payload);return true;}
  if(action==="erase"){localStorage.removeItem(dbKey);return true;}
  if(action==="portal"){global.open(PORTAL,"_blank","noopener,noreferrer");return true;}
  if(action==="export"){
    const url=URL.createObjectURL(new Blob([data.text],{type:data.filename.endsWith(".ics")?"text/calendar":"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=data.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    return true;
  }
  if(action==="haptic"||action==="schedule"||action==="syncWidget")return true;
  throw Error("Эта функция доступна в приложении на iPhone.");
}
function haptic(strength="light"){if(native&&state.settings.haptics)call("haptic",{strength}).catch(()=>{});}
function widgetPayload(data,force=false){
  return JSON.stringify(T.projection(data,dayKey(),force||data.settings.widget));
}
let bellEnabled=false,bellStatus="",bellUntil=0,bellQueue=Promise.resolve();
function bellAction(command,data=state){
  if(!bellEnabled)return Promise.resolve();
  const work=async()=>{
    const ticket=command==="stop"?null:T.bellTicket(data);
    if(command==="start")check(ticket,"Сейчас нет урока или перемены.");
    const old=bellStatus;
    const value=await call("bell",{command,payload:JSON.stringify(ticket)});
    check(["ready","disabled","running"].includes(value),"Проверь настройки Live Activities.");
    bellStatus=value;bellUntil=value==="running"?ticket?.end||0:0;
    if(currentSheet()?.key==="activity"&&(value!==old||command!=="status"))showSheet();
  };
  bellQueue=bellQueue.catch(()=>{}).then(work);
  return bellQueue;
}
// Keep App Group publication independent of notifications. A suspended page can
// resume while a save is in flight. Drop superseded snapshots and drain writes
// before erasure so no older schedule can reappear on a locked screen.
let systemQueue=Promise.resolve(),generation=0,erasing=false;
function refreshSystem(data=state) {
  if(!native||erasing)return systemQueue;
  const revision=++generation;
  const send=async(action,options,complaint)=>{
    try{await call(action,options());}
    catch{if(revision===generation)toast(complaint);}
  };
  systemQueue=systemQueue.then(async()=>{
    if(revision!==generation)return;
    await Promise.all([
      send("schedule",()=>({items:T.reminders(data),allow:data.settings.notify}),"Не удалось обновить напоминания."),
      bellEnabled&&bellAction("status",data).catch(()=>{}),
      widgetOK&&send("syncWidget",()=>({payload:widgetPayload(data)}),"Не удалось обновить виджет.")
    ]);
  });
  return systemQueue;
}
async function eraseLocal(){
  erasing=true;generation++;
  try{
    await pendingSave.catch(()=>{});await systemQueue;await bellQueue.catch(()=>{});
    await call("erase");state=T.blank();started=false;localLock=false;resetUI();dismiss();render(true,true);
  }finally{erasing=false;}
}
async function persist(candidate=state,system=true) {
  const clean=T.restore(candidate),payload=JSON.stringify(clean);
  check(payload.length<2796203||new TextEncoder().encode(payload).byteLength<=8388608,"Дневник занимает больше 8 МБ. Уменьши размер данных и повтори сохранение.");
  const save=pendingSave.catch(()=>{}).then(async()=>{
    await call("save",{payload});state=clean;started=true;
    if(system)void refreshSystem(clean);
  });
  pendingSave=save;
  await save;
}
function applyStyle(){
  const s=state.settings;
  document.documentElement.style.setProperty("--accent",T.accents[s.accent]);
  document.body.classList.toggle("still",!s.motion);
}
function palette(){
  return `<div class="colors">${Object.entries(T.accents).map(([name,value])=>B("accent:"+name,`<span style="background:${value}">${state.settings.accent===name?I("check",21):""}</span>`,state.settings.accent===name?"selected":"",ACCENT_NAMES[name],`aria-pressed="${state.settings.accent===name}"`)).join("")}</div>`;
}
function clock(short=false) {return `<canvas role="img" aria-label="Текущее время" data-short="${short?1:0}" class="dots-clock ${state.settings.seconds&&!short?"six":""}"></canvas>`;}
function intro(){
  if(!startStep)return `<div class="welcome">
    <div class="wordmark">${marker()}Такт</div>
    <div class="planet-scene" aria-hidden="true">
      <div class="halo"></div><div class="orbit o1"></div><div class="orbit o2"></div>
      <div class="planet"></div><div class="orbit o3"></div>
      <span class="satellite s1"></span><span class="satellite s2"></span><span class="satellite s3"></span>
      ${I("assist",32,"glint g1")}${I("assist",16,"glint g2")}
    </div>
    <div class="intro-body"><h1>Дневник<br>в твоём <em>ритме</em></h1>
    <p>Уроки, домашние задания и оценки.<br>Всё под рукой, даже без интернета.</p>
    <div class="stack">${B("setup",`<span>Настроить дневник</span>${I("forward",23)}`,"wide primary split")}
    ${btn("portal","«Моя школа» через Госуслуги","portal","secondary")}</div>
    ${B("restoreFile","Восстановить из копии","quiet wide")}
    </div></div>`;
  return `<div class="setup">${C("welcome","back","Назад")}
    <section class="setup-title">${small("Профиль на этом iPhone")}<h1>Как тебя зовут?</h1></section>
    <form id="setupForm" class="stack">
    ${profileFields()}
    <section class="box preview"><div class="date-row"><span>${upper(fullDays[weekday(dayKey())])}</span><span>${monthDay(dayKey())}</span></div>${clock(true)}</section>
    <div>${small("Цвет дневника")}${palette()}</div>
    <div class="feedback" role="alert"></div>${submit("Готово")}
    ${lead("Имя и фото можно пропустить. Всё сохраним на устройстве.","center tiny")}</form></div>`;
}
function profileFields(){
  return `<div class="row photo-row">${B("photo",avatar(true,freshPhoto??state.profile.avatar)+`<span class="camera">${I("plus",14)}</span>`,"photo","Выбрать фото")}
  <div class="grow stack tight">${field("Имя",input("name",state.profile.name,"Твоё имя","text",'maxlength="36" autocomplete="given-name"'))}</div></div>
  ${field("Класс",input("group",state.profile.group,"Например, 9 Б","text",'maxlength="28"'))}
  <input hidden id="imageInput" type="file" accept="image/*">`;
}
function bar(){
  return `<div class="tabs">${Object.entries(names).map(([k,v])=>B("tab:"+k,I(k,20)+`<span>${v}</span>`,k===tab?"on":"",v,k===tab?'aria-current="page"':"")).join("")}</div>${C("add","plus","Добавить","add",30)}`;
}
function head(){
  if(tab!=="home")return `<header class="row"><h1 class="grow">${tabTitles[tab]}</h1>
    ${tab==="tasks"?C("search","search","Поиск",looking?"lit":""):tab==="lessons"?C("pick","lessons","Выбрать дату"):C("period","sliders","Выбрать период",gradePeriod==="all"?"":"lit")}
    ${C("settings","dots","Настройки")}</header>`;
  const name=state.profile.name.trim();
  return `<header class="row home-head">${B("profile",avatar(),"plain","Профиль")}
    <div class="grow"><h1>${name?"Привет, "+E(name):"Моя стена"}</h1>
    <div class="subline">${state.profile.group?E(state.profile.group)+" · ":""}${week(dayKey())}-я неделя · ${week(dayKey())%2?"нечётная":"чётная"}</div></div>
    ${C("layout","edit","Изменить стену","",19)}${C("settings","sliders","Настройки")}</header>`;
}
function ring(value,text,size=58){
  return `<span class="progress" style="--size:${size}px"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28"/><circle class="progress-val" pathLength="100" stroke-dasharray="${T.clamp(100*value,.1,100)} 100" cx="32" cy="32" r="28"/></svg><span>${text}</span></span>`;
}
function summary(s){
  const {mode,lesson:l,index,list,next,seconds,progress}=s;
  if(mode==="empty")return B("addSchedule",`<span class="mini-plate">${I("lessons",24)}</span><span class="grow"><b>Составить расписание</b><small>Добавь уроки или перенеси из «Моей школы»</small></span>${I("plus")}`,"box row start-card");
  if(mode==="done"||mode==="free"){
    const title=mode==="done"?"Уроки окончены":"Сегодня без уроков";
    const line=next?labelDate(next.day)+" в "+next.lesson.from+" · "+next.lesson.subject:"Добавить следующий урок";
    return B(next?"jump:"+next.day:"new:lessons",`<span class="mini-plate">${I(mode==="done"?"checkCircle":"moon",25)}</span><span class="grow"><b>${title}</b><small>${E(line)}</small></span>${I("chevron",17,"muted")}`,"box row start-card");
  }
  const inClass=mode==="class",isBreak=mode==="break";
  const label=inClass?`Урок ${index+1} из ${list.length}`:isBreak?"Перемена":"До первого урока";
  const bottom=inClass?(next&&next.day===s.today?"Дальше · "+next.lesson.subject+(next.lesson.room?" · "+T.roomName(next.lesson.room):""):"Последний урок · до "+l.to):"Начало в "+l.from;
  const count=seconds<60?seconds:Math.ceil(seconds/60);
  const remaining=seconds>5940?`<b>${Math.floor(seconds/3600)}</b><small>ч ${pad(Math.floor(seconds%3600/60))} м</small>`:`<b>${count}</b><small>${seconds<60?"сек":"мин"}</small>`;
  return B("jump:"+s.today,`<div class="grow"><div class="line live">${small(`<i class="live-dot"></i>${label}`)}${l.room?pill(E(T.roomName(l.room))):""}</div>
    <strong>${E(l.subject)}</strong>
    <small>${inClass?E(bottom):"В "+l.from+" · до "+l.to}</small></div>
    ${ring(progress,remaining,69)}`,"box now row",label+", "+l.subject+", "+T.remaining(seconds));
}
function droplets(){
  const rows=active(state);
  if(!rows.length)return `<div class="section">${cap("Домашние задания",I("checkCircle",16,"accent"))}
    ${B("new:tasks",`<span class="mini-plate ink">${I("tasks",22)}</span><span class="grow"><b>${state.tasks.length?"Всё сделано":"Пока нет заданий"}</b><small>Записать новое задание</small></span>${I("plus")}`,"row start-card box")}</div>`;
  return `<section class="section drops">${cap(`Капли ДЗ <span class="count">${rows.length}</span>`,B("tab:tasks","Все "+I("chevron",14),"text-link"))}
    <div id="bubbles">${rows.slice(0,5).map((t,index)=>{
      const days=T.diff(t.day,dayKey());
      const desc=days<0?"Просрок":days===0?"Сегодня":days===1?"Завтра":days<7?"Через "+days+" дн.":monthDay(t.day,true);
      return B("detail:"+t.id,`${t.star?I("star",12,"starred"):""}<b>${E(short(t.subject))}</b><small>${desc}</small>`,`bubble b${index} ${days<0?"late":""}`,t.subject+", "+desc+", "+t.text.slice(0,120));
    }).join("")}</div></section>`;
}
function weekChart(){
  const base=monday(dayKey());
  const days=Array.from({length:7},(_,i)=>shift(base,i)),counts=days.map(d=>dayLessons(state,d).length);
  return `<section class="section">${cap("Уроков на неделе",`<span class="muted text-sm">${counts.reduce((a,b)=>a+b,0)}</span>`)}
  <div class="box week-graph">${days.map((d,i)=>B("jump:"+d,`<span class="graph-dots">${Array.from({length:Math.min(counts[i],9)},()=>"<i></i>").join("")}</span><b>${weekdays[i]}</b>`,d===dayKey()?"on":"",weekdays[i]+", "+lessonCount(counts[i]))).join("")}</div></section>`;
}
function wall(){
  const s=current(state),today=s.today;
  const views={
    clock:()=>`<section class="clock-card"><div class="date-row"><span>${fullDays[weekday(today)]}</span><span>${monthDay(today)}${state.settings.h24?"":new Date().getHours()<12?" · AM":" · PM"}</span></div>${clock()}</section>`,
    bell:()=>`<section id="bell">${summary(s)}</section>`,
    tasks:droplets,
    assistant:()=>B("ask",`${I("assist",26,"accent")}<span class="grow">Спросить у Такта</span><span class="send-icon">${I("up",18)}</span>`,"assistant row"),
    week:weekChart,
    portal:()=>B("portal",`<span class="rail-icon">${I("portal",22)}</span><span class="grow"><b>Моя школа</b><small>Перенести уроки, ДЗ и оценки</small></span>${I("exit",18,"muted")}`,"box rail school-rail"),
    grades:()=>B("tab:grades",`${I("grades",23,"accent")}<span class="grow">Средний балл</span><b>${fixed(average(state.grades))}</b>${I("chevron",16)}`,"box rail")
  };
  return `<div class="wall">${state.settings.layout.filter(k=>!state.settings.hidden.includes(k)).map(k=>views[k]()).join("")}</div>`;
}
const batch={tasks:24,history:32,subjects:32,subject:48};
let shown={...batch};
function moreButton(kind,total){
  if(total<=shown[kind])return "";
  return btn("more:"+kind,"Показать ещё "+Math.min(total-shown[kind],batch[kind])+" · осталось "+(total-shown[kind]),"plus","secondary");
}
function taskRow(t){
  return `<div class="task box row ${t.done?"finished":""} ${t.star&&!t.done?"priority":""}">${B("complete:"+t.id,`<span>${t.done?I("check",18):""}</span>`,"check-btn",t.done?"Вернуть в активные":"Выполнено")}
      ${B("detail:"+t.id,`<b>${E(t.subject)}${t.star?I("star",14,"starred"):""}</b><p>${E(t.text)}</p>`,"task-body grow")}
      ${C("edit:tasks:"+t.id,"edit","Изменить задание","bare",18)}</div>`;
}
function matchingTasks(){
  const needle=norm(query);
  return state.tasks.filter(t=>(taskFilter==="all"||(taskFilter==="done")===t.done)&&(!needle||norm(t.subject+" "+t.text).includes(needle))).sort(sortTasks);
}
// Render only the new slice. A page may end halfway through a day.
function datedRows(items,kind,start=0,last=null){
  const today=dayKey(),isTask=kind==="tasks",create=isTask?taskRow:gradeRow;
  let html="",index=0;
  for(const [d,rows] of group(items,t=>t.day)){
    if(index>=shown[kind])break;
    const offset=index;index+=rows.length;
    if(index<=start)continue;
    const cells=rows.slice(Math.max(start-offset,0),shown[kind]-offset).map(create).join("");
    if(last?.dataset.day===d){last.lastElementChild.insertAdjacentHTML("beforeend",cells);continue;}
    const header=isTask?cap(`${d<today&&rows.some(r=>!r.done)?'<i class="live-dot danger"></i>':""}${labelDate(d)}${Math.abs(T.diff(d,today))<=2?" · "+weekdays[weekday(d)]+", "+monthDay(d,true):""}`,`<span class="muted text-sm">${rows.length}</span>`):cap(labelDate(d));
    html+=`<section class="section" data-day="${d}">${header}<div class="stack tight">${cells}</div></section>`;
  }
  return html+moreButton(kind,items.length);
}
function tasksList(){
  const matches=matchingTasks();
  if(!matches.length){
    if(query)return empty("search","Ничего не нашлось","Проверь название предмета или слова из задания.");
    if(taskFilter==="done")return empty("checkCircle","Тут будут готовые задания","Нажми на кружок слева от задания, когда закончишь.");
    return empty("tasks",state.tasks.length?"Всё сделано":"Пока нет домашних заданий","Добавляй дедлайны и отмечай важные задания звёздочкой.","new:tasks","Добавить задание");
  }
  return datedRows(matches,"tasks");
}
function tasksPage(){
  const all=state.tasks.length,done=all-active(state).length;
  return `<div class="stack">
    ${seg("filter",{active:"Активные",all:"Все",done:"Готово"},taskFilter)}
    ${looking?`<label class="search-wrap row">${I("search",19)}${input("query",query,"Найти задание","search",'aria-label="Найти задание" maxlength="160"')}</label>`:""}
    ${all&&!looking?`<div class="row task-progress"><span>Готово ${done} из ${all}</span><div class="track grow"><div style="width:${100*done/all}%"></div></div></div>`:""}
    <div class="stack" id="list">${tasksList()}</div>
  </div>`;
}
function lessonsPage(){
  const base=monday(date),w=week(date),rows=dayLessons(state,date),now=current(state);
  const title=monthDay(base,true)+" – "+monthDay(shift(base,6),true);
  const holiday=state.holidays.includes(date);
  const plans=new Map();
  for(const t of state.tasks){
    if(t.day!==date||t.done)continue;
    const k=norm(t.subject);plans.set(k,1+(plans.get(k)||0));
  }
  return `<div class="stack calendar">
    <div class="row week-row">${C("week:-1","back","Предыдущая неделя","bare")}
      ${B("pick",`<b>${title}</b><small>${w}-я неделя · ${w%2?"нечётная":"чётная"}</small>`,"grow")}
      ${C("week:1","chevron","Следующая неделя","bare")}</div>
    <div class="day-row">${Array.from({length:7},(_,i)=>{
      const key=shift(base,i),chosen=key===date;
      return B("jump:"+key,`<span>${weekdays[i]}</span><b>${Number(key.slice(-2))}</b><i class="${key===now.today?"today":dayLessons(state,key).length?"busy":""}"></i>`,chosen?"on":"",upper(fullDays[i])+", "+monthDay(key),`aria-pressed="${chosen}"`);
    }).join("")}</div>
    ${cap(`${labelDate(date)} · ${holiday?"Выходной":lessonCount(rows.length)}`,date!==now.today?B("today","Сегодня","text-link"):B("dayMenu","Изменить "+I("sliders",15),"text-link"))}
    ${rows.length?`<div class="lesson-list">${rows.map((l,i)=>{
      const live=now.mode==="class"&&date===now.today&&now.lesson.id===l.id;
      const gap=i>0?minutes(l.from)-minutes(rows[i-1].to):0;
      const count=plans.get(norm(l.subject))||0;
      return `${gap>=20?`<div class="gap">${I("clock",14)} Перемена · ${gap} мин</div>`:""}
        ${B("lesson:"+l.id,`<span class="times"><b>${l.from}</b><small>${l.to}</small></span><i class="vline"></i>
        <span class="grow"><b>${i+1}. ${E(l.subject)}</b>
        <small>${[l.room&&E(T.roomName(l.room,true)),E(l.teacher),l.repeat==="once"&&"Разовый урок"].filter(Boolean).join(" · ")||E(T.repeats[l.repeat])}</small></span>
        ${live?pill("Идёт","dark"):count?pill("ДЗ "+count):I("chevron",17,"muted")}`,"lesson box row "+(live?"live-now":""))}`;
    }).join("")}</div>`:empty(holiday?"moon":"lessons",holiday?"В расписании выходной":"Здесь пока нет уроков",holiday?"Обычные занятия на этот день скрыты.":(state.lessons.length?"Добавь занятие на выбранную дату.":"Перенеси расписание из файла или добавь первый урок."),holiday?"holiday":"addSchedule",holiday?"Вернуть уроки":"Добавить уроки")}
    ${rows.length?btn("new:lessons","Добавить урок","plus","secondary"):""}
    ${state.lessons.length||rows.length?btn("dayMenu","Настроить день","sliders","quiet"):btn("import:lessons","Перенести расписание","download","quiet")}
  </div>`;
}
function matchingGrades(){
  let min="",max=dayKey();
  if(gradePeriod==="week")min=monday(max);
  if(gradePeriod==="month")min=max.slice(0,8)+"01";
  if(gradePeriod==="term")min=String(Number(max.slice(0,4))-(+max.slice(5,7)<9?1:0))+"-09-01";
  return state.grades.slice().reverse().filter(g=>gradePeriod==="all"||(g.day>=min&&g.day<=max)).sort((a,b)=>b.day.localeCompare(a.day));
}
const periodNames={all:"За всё время",week:"Эта неделя",month:"Этот месяц",term:"Учебный год"};
const gradeBubble=g=>`<span class="score g${g.value}">${g.value}${g.weight>1?`<sup>×${g.weight}</sup>`:""}</span>`;
function gradeCard(rows){
  const avg=average(rows);
  const trend=rows.slice(0,16).reverse();
  const pts=trend.map((g,i)=>[i*126/Math.max(1,trend.length-1)+6,(5-g.value)*13+7]);
  const plot=pts.length>1?`<svg role="img" aria-label="Последние оценки по порядку" class="spark" viewBox="0 0 138 69"><path d="M6 7h126M6 33h126M6 59h126" stroke="currentColor" opacity=".14" stroke-dasharray="2 4"/><polyline points="${pts.map(p=>p.join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5"/><circle fill="currentColor" cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4"/></svg>`:I("grades",49,"graphic");
  return B("period",`<span class="grow">${small("Средний балл")}<strong>${fixed(avg)}</strong><small>${periodNames[gradePeriod]} · ${rows.length} ${plural(rows.length,"оценка","оценки","оценок")}</small></span>${plot}`,"box row grade-card");
}
function gradeRow(g){
  return B("edit:grades:"+g.id,`${gradeBubble(g)}<span class="grow"><b>${E(g.subject)}</b><small>${E(g.note||"Вес "+g.weight)} · ${monthDay(g.day,true)}</small></span>${I("chevron",17,"muted")}`,"box row grade-row");
}
function subjectsList(rows,start=0){
  const sets=group(rows,g=>norm(g.subject)).sort((a,b)=>a[0].localeCompare(b[0],"ru"));
  return sets.slice(start,shown.subjects).map(([,list])=>B("subject:"+list[0].id,`<span class="row"><b class="grow">${E(list[0].subject)}</b><b class="accent">${fixed(average(list))}</b>${I("chevron",16,"muted")}</span><span class="scores">${list.slice(0,6).map(gradeBubble).join("")}${list.length>6?`<small>+${list.length-6}</small>`:""}</span>`,"box subject")).join("")+moreButton("subjects",sets.length);
}
function subjectGrades(id){
  const key=norm(state.grades.find(g=>g.id===id).subject);
  return matchingGrades().filter(r=>norm(r.subject)===key);
}
function expandList(kind,element){
  if(!Object.hasOwn(batch,kind))return;
  const start=shown[kind];
  shown[kind]+=batch[kind];
  const last=element.previousElementSibling,wasFocused=element===document.activeElement;
  const end=last?.lastElementChild?.lastElementChild;
  let markup;
  if(kind==="subject"){
    const rows=subjectGrades(currentSheet().params.id);
    markup=rows.slice(start,shown.subject).map(gradeRow).join("")+moreButton(kind,rows.length);
  }else if(kind==="subjects")markup=subjectsList(matchingGrades(),start);
  else markup=datedRows(kind==="tasks"?matchingTasks():matchingGrades(),kind,start,element.previousElementSibling);
  element.insertAdjacentHTML("beforebegin",markup);
  const after=end?.nextElementSibling||last?.nextElementSibling;
  element.remove();
  if(wasFocused)(after?.matches("button")?after:after?.querySelector("button"))?.focus({preventScroll:true});
  $("#announce").textContent="Загружены следующие записи";
}
function gradesPage(){
  const rows=matchingGrades();
  return `<div class="stack">${rows.length?gradeCard(rows):state.grades.length?btn("period",periodNames[gradePeriod],"clock","secondary"):""}
    ${seg("gradeFilter",{subject:"По предметам",date:"По датам"},gradeFilter)}
    ${rows.length?`<div class="stack tight">${gradeFilter==="subject"?
      subjectsList(rows):datedRows(rows,"history")}</div>`:empty("grades","Пока нет оценок",state.grades.length?"Выбери другой период.":"Добавь оценку и её вес. Посмотри, сколько пятёрок нужно до цели.",state.grades.length?"period":"new:grades",state.grades.length?"Изменить период":"Добавить оценку")}</div>`;
}
function extraPanel(){
  if(tab==="home"){
    const now=current(state);
    const forDay=now.lesson?dayKey():now.next?.day;
    const plans=forDay?dayLessons(state,forDay).filter(l=>forDay!==dayKey()||l.to>now.lesson.from):[];
    const schedule=plans.length?'<div class="hero-details">'+cap(labelDate(forDay)+" · уроки")+'<div class="box">'+plans.slice(0,4).map(l=>B("jump:"+forDay,'<span>'+E(l.subject)+'</span><small>'+l.from+'</small>',"compact-row")).join("")+'</div></div>':"";
    const tasks=active(state);
    const deadlines=tasks.length?'<div class="hero-details">'+cap("Ближайшие задания")+'<div class="box">'+tasks.slice(0,4).map(t=>B("detail:"+t.id,'<span>'+E(t.subject)+'</span><small>'+E(labelDate(t.day))+'</small>',"compact-row")).join("")+'</div></div>':"";
    return [schedule,deadlines];
  }
  if(tab==="lessons"){
    const rows=active(state).filter(t=>t.day===date);
    return `<section class="section">${cap("Задания к этому дню")}
      <div class="box group">${rows.slice(0,4).map(t=>rail("detail:"+t.id,"tasks",t.subject,t.text.slice(0,98))).join("")}
      ${rail("taskOnDate","plus","Записать задание",monthDay(date))}</div></section>`;
  }
  if(tab==="tasks"){
    const open=active(state);
    const upcoming=group(open,t=>t.day);
    return `<div class="stack">${upcoming.length?`<section>${cap("Ближайшие сроки")}
      <div class="box group">${upcoming.slice(0,4).map(([d,items])=>rail("jump:"+d,"lessons",labelDate(d),taskCount(items.length))).join("")}</div></section>`:""}
      ${btn("new:tasks","Новое задание","plus","secondary")}</div>`;
  }
  if(tab==="grades"){
    const rows=matchingGrades();
    return `<div class="stack">${rows.length?`<section>${cap("Распределение оценок")}
      <div class="box stack tight">${[5,4,3,2,1].map(n=>{
        const count=rows.filter(g=>g.value===n).length;
        return `<div class="row"><b class="g${n}">${n}</b><div class="track grow"><div style="width:${100*count/rows.length}%"></div></div><small>${count}</small></div>`;
      }).join("")}</div></section>`:""}${btn("new:grades","Добавить оценку","plus","secondary")}</div>`;
  }
  return "";
}

function render(animate=false,top=false){
  const prior=T.fx.capture();
  const paneScroll=top?[]:$$('.pane').map(el=>el.scrollTop);
  applyStyle();
  const main=$("#main"),nav=$("#nav"),y=top?0:main.scrollTop;
  main.innerHTML=started?`<div class="page ${tab} ${animate?"enter":""}">${head()}${({home:wall,tasks:tasksPage,lessons:lessonsPage,grades:gradesPage})[tab]()}</div>`:intro();
  if(started)T.layout.prepare(tab,extraPanel());
  if(started&&tab==="lessons")T.fx.bindCalendar(step=>{
    if(busy||sheets.length)return false;
    const day=shift(date,step);
    if(!isDay(day))return false;
    haptic();navigate("lessons",day);
    $("#announce").textContent=labelDate(day)+", "+lessonCount(dayLessons(state,day).length);
    return true;
  });
  main.classList.toggle("initial",!started);
  nav.hidden=!started;nav.innerHTML=started?bar():"";
  main.scrollTop=y;
  $$(".pane").forEach((el,i)=>{el.scrollTop=paneScroll[i]||0;});
  T.motion.mount(state.settings,animate);
  if(started)T.fx.pageAfter(prior,tab,animate);
  else if(animate&&startStep)T.fx.play($(".setup"),[{opacity:.1,transform:"translateY(17px)"},{opacity:1,transform:"none"}],320);
  lastDay=dayKey();lastMinute=Math.floor(Date.now()/60000);
  if(ready)planPulse();
}
function navigate(key,d=null){
  if(!names[key])return;
  const previous=tab;scrolls[tab]=$("#main").scrollTop;tab=key;
  if(isDay(d))date=d;
  dismiss();render(previous!==key,true);
  $("#main").scrollTop=previous===key||d?0:scrolls[tab]||0;
  $("#announce").textContent=tabTitles[key];
}
function updateLive(){
  if(!ready||document.hidden||!started)return;
  updateWidgetPreview();
  if(bellUntil&&bellUntil<=Date.now()){bellUntil=0;void bellAction("status").catch(()=>{});}
  if(currentSheet()?.key==="activity")updateActivity();
  const day=dayKey(),now=Math.floor(Date.now()/60000);
  if(day!==lastDay){
    if(date===lastDay)date=day;render(false);void refreshSystem();return;
  }
  if(now!==lastMinute&&tab==="lessons"&&!sheets.length)render(false);
  if(tab==="home"&&$("#bell")){
    const s=current(state);
    const key=[s.mode,s.lesson?.id,Math.ceil(s.seconds/60),s.seconds<60?s.seconds:0,now].join("/");
    if(lastScene!==key){$("#bell").innerHTML=summary(s);lastScene=key;}
  }
  lastMinute=now;
}

function sheetTitle(title,back=false){
  return `<div class="sheet-head row">${back?C("back","back","Назад","bare"):""}<h2 class="grow" id="sheetTitle">${E(title)}</h2>${C("dismiss","close","Закрыть","small",20)}</div>`;
}
const currentSheet=()=>sheets[sheets.length-1];
function show(key,params={},replace=false){
  if(!sheets.length)focusBefore=document.activeElement;
  if(replace)sheets.pop();
  if(currentSheet())currentSheet().scroll=$(".sheet-content")?.scrollTop||0;
  sheets.push({key,params,scroll:0});
  showSheet(true);
}
function back(){
  if(sheets.length>1){sheets.pop();showSheet(false,true);}else dismiss();
}
function dismiss(){
  if(!sheets.length)return;
  sheets=[];freshPhoto=null;preview=null;importBuffer=null;
  T.fx.exitSheet($("#modal"));$("#shell").inert=false;$("#shell").removeAttribute("aria-hidden");
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
  focusBefore=null;T.motion.refresh(state.settings);if(ready)planPulse();
}
function showSheet(animate=false,returning=false){
  const sheet=currentSheet();if(!sheet)return;
  const {key,params:p}=sheet;
  const previous=T.fx.sheetCapture();
  const y=returning?sheet.scroll:animate?0:$(".sheet-content")?.scrollTop||0;
  const [title,content]=modalView(key,p);
  $("#modal").innerHTML=`<div class="shade ${animate?"opening":""}" data-action="dismiss"></div>
  <section class="sheet ${animate?"opening":""} sheet-${key}" data-key="${key}" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="grip"></div>${sheetTitle(title,sheets.length>1)}
    <div class="sheet-content">${content}<div class="feedback" role="alert"></div></div></section>`;
  $("#shell").inert=true;$("#shell").setAttribute("aria-hidden","true");
  if(key==="ask")$(".sheet-content").scrollTop=$(".sheet-content").scrollHeight;
  else $(".sheet-content").scrollTop=y;
  const close=$(".sheet-head [data-action=dismiss]");close?.focus({preventScroll:true});
  T.motion.refresh(state.settings);
  T.fx.enterSheet(previous,sheets.length,animate,returning,()=>{if(!busy)dismiss();});
  if(ready)planPulse();
}
function editor(p){
  const {kind,id}=p,record=state[kind].find(r=>r.id===id);
  const day=record?.day||p.day||(kind==="tasks"?shift(dayKey(),1):kind==="lessons"?date:dayKey());
  const r=record||p.draft||{};
  const last=dayLessons(state,day).at(-1);
  const start=last?Math.min(minutes(last.to)+10,1374):510;
  const name=p.subject||r.subject||"";
  const list=subjects(state);
  let body=field("Предмет",input("subject",name,"Например, алгебра","text",'maxlength="72" required autocomplete="off"'));
  if(list.length)body+=`<div class="chip-row">${list.map((s,i)=>B("choose:"+i,E(s),"chip")).join("")}</div>`;
  if(kind==="lessons"){
    body+=field("Дата",input("day",day,"","date",'required min="1900-01-01" max="2199-12-31"'))+
      field("Повтор",options("repeat",T.repeats,r.repeat||(state.holidays.includes(day)?"once":"week")))+
      `<div class="pair">${field("Начало",input("from",r.from||hhmm(start),"","time","required"))}${field("Конец",input("to",r.to||hhmm(start+45),"","time","required"))}</div>`+
      field("Кабинет",input("room",r.room,"Номер или корпус","text",'maxlength="48"'))+
      field("Преподаватель",input("teacher",r.teacher,"Можно пропустить","text",'maxlength="100"'));
    if(r.repeat&&r.repeat!=="once")body+=lead("Правки применятся ко всем повторам этого урока.","tiny");
  }else if(kind==="tasks"){
    body+=field("Что сделать",`<textarea name="text" required maxlength="4000" rows="4" placeholder="Упражнение, страницы или заметка">${E(r.text)}</textarea>`)+
      field("Сдать к",input("day",day,"","date",'required min="1900-01-01" max="2199-12-31"'))+
      `<div class="chip-row">${B("due:0","Сегодня","chip")}${B("due:1","Завтра","chip")}${B("due:lesson","К следующему уроку","chip")}</div>
      <label class="row checkbox">${I("star",20)}<span class="grow">Важное</span><input type="checkbox" name="star" ${r.star?"checked":""}></label>`;
  }else{
    body+=`<div>${small("Оценка")}<div class="marks">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="value" value="${n}" ${n===(r.value||5)?"checked":""}><span>${n}</span></label>`).join("")}</div></div>
      <div class="pair">${field("Дата",input("day",day,"","date",`required min="1900-01-01" max="${dayKey()}"`))}
      ${field("Вес",options("weight",Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,"× "+(i+1)])),r.weight||1))}</div>
      ${field("За что",input("note",r.note,"Например, контрольная","text",'maxlength="500"'))}`;
  }
  return `<form id="editForm" class="stack">${body}${submit(id?"Сохранить":titles[kind])}
    ${id?btn("remove:"+kind+":"+id,kind==="lessons"&&r.repeat!=="once"?"Удалить повторяющийся урок":"Удалить","trash","destructive quiet"):""}</form>`;
}
function lessonView(id){
  const l=state.lessons.find(x=>x.id===id);
  const tasks=active(state).filter(t=>norm(t.subject)===norm(l.subject)&&t.day===date);
  return [l.subject,`<div class="stack">${lead(E(labelDate(date))+" · "+l.from+"–"+l.to+" · "+(minutes(l.to)-minutes(l.from))+" мин")}
    <div class="box group">
      ${l.room?`<div class="rail">${I("pin")}<b>${E(T.roomName(l.room,true))}</b></div>`:""}
      ${l.teacher?`<div class="rail">${I("book")}<b>${E(l.teacher)}</b></div>`:""}
      <div class="rail">${I("refresh")}<b>${T.repeats[l.repeat]}</b></div></div>
    ${bellEnabled&&date===dayKey()&&current(state).lesson?.id===id&&T.bellTicket(state)?`<div class="box group">${bellLink()}</div>`:""}
    ${tasks.length?`<div class="box group">${tasks.slice(0,6).map(x=>rail("detail:"+x.id,"tasks",x.text)).join("")}${tasks.length>6?rail("tab:tasks","tasks","Все задания"):""}</div>`:""}
    <div class="box group">${rail("fromLesson:tasks:"+id,"tasks","Записать задание")+
      rail("fromLesson:grades:"+id,"grades","Добавить оценку")+
      rail("edit:lessons:"+id,"edit","Изменить урок")}</div>
    ${l.repeat!=="once"?btn("skip:"+id,"Отменить только "+monthDay(date),"minus","quiet destructive"):""}</div>`];
}
function detailView(id){
  const t=state.tasks.find(x=>x.id===id);
  return [t.subject,`<div class="stack">${small((t.done?"Готово":t.star?"Важное":"К сдаче")+" · "+labelDate(t.day)+" · "+monthDay(t.day))}
    <div class="box task-text">${E(t.text)}</div>
    ${btn("complete:"+id,t.done?"Вернуть в активные":"Готово","check")}
    ${btn("edit:tasks:"+id,"Изменить","edit","secondary")}</div>`];
}
function subjectView(id){
  const g=state.grades.find(x=>x.id===id);
  const rows=subjectGrades(id);
  return [g.subject,`<div class="stack">${gradeCard(rows)}<div class="box calc stack">
    ${small("План по оценкам")}<div class="pair">
      ${field("Цель",options("target",{"3.5":"3,50","4":"4,00","4.5":"4,50","4.6":"4,60","4.7":"4,70","4.75":"4,75","4.8":"4,80","4.9":"4,90","5":"5,00"},"4.5"))}
      ${field("Если получить",options("sim",{"1":"1","2":"2","3":"3","4":"4","5":"5"},"5"))}
    </div><div id="simulation">${forecast(rows,4.5,5)}</div>${lead("Прогноз для новых оценок с весом 1. Итог выставляет учитель.","tiny")}</div>
    ${btn("fromGrade:"+id,"Добавить оценку","plus","secondary")}
    <div class="stack tight">${rows.slice(0,shown.subject).map(gradeRow).join("")}${moreButton("subject",rows.length)}</div></div>`];
}
function forecast(rows,goal,next){
  const count=T.requiredFives(rows,goal);
  const result=count===0?"Цель уже достигнута":!Number.isFinite(count)?"Точное среднее 5,00 уже недостижимо":"До цели "+count+" "+plural(count,"пятёрка","пятёрки","пятёрок");
  return `<b>${result}</b>${lead("С новой оценкой средний балл станет "+fixed(average([...rows,{value:next,weight:1}]))+".")}`;
}
function dayView(){
  const holiday=state.holidays.includes(date);
  const skipped=state.lessons.filter(l=>l.skip.includes(date));
  return ["Настроить день",`<div class="stack">${lead(upper(fullDays[weekday(date)])+", "+monthDay(date))}
    <div class="box group">${rail("holiday","moon",holiday?"Вернуть обычные уроки":"Сделать выходным","Только на эту дату. Разовые уроки останутся.")+
    rail("copyDay","copy","Скопировать уроки на другую дату")+
    rail("import:lessons","download","Перенести расписание")}</div>
    ${skipped.length?`${small("Отменённые уроки")}<div class="box group">${skipped.map(x=>rail("unskip:"+x.id,"refresh","Вернуть "+x.subject,x.from+"–"+x.to)).join("")}</div>`:""}</div>`];
}
function layoutView(){
  const s=state.settings;
  return ["Моя стена",`<div class="stack">${lead("Выбери блоки и их порядок. Кружки с заданиями можно двигать пальцем.")}
  <div class="box group">${s.layout.map((k,i)=>`<div class="rail layout-row">
    ${B("block:"+k,`${I(sections[k][1],20)}<span class="grow">${sections[k][0]}</span>${toggle(!s.hidden.includes(k))}`,"row grow","Показать блок «"+sections[k][0]+"»",`aria-pressed="${!s.hidden.includes(k)}"`)}
    ${B("move:"+k+":-1",I("up",18),"round bare","Выше",i===0?"disabled":"")}
    ${B("move:"+k+":1",I("down",18),"round bare","Ниже",i===s.layout.length-1?"disabled":"")}</div>`).join("")}</div>
  ${btn("dismiss","Готово","check")}</div>`];
}
function settingsView(){
  const s=state.settings;
  return ["Настройки",`<div class="stack">
    ${B("profile",avatar()+`<span class="grow"><b>${E(state.profile.name||"Мой профиль")}</b><small>${E(state.profile.group||"Имя, класс и фото")}</small></span>${I("chevron",17)}`,"box row start-card")}
    <div class="box group">
    ${rail("style","palette","Оформление",ACCENT_NAMES[s.accent]+" · "+T.effects[s.effect])}
    ${rail("layout","home","Редактор стены")}
    ${rail("alerts","bell","Напоминания",s.notify?"Включены":"Выключены")}
    ${rail("widget","widget","Виджет «Сейчас»")}</div>
    ${small("Школьные данные")}<div class="box group">
    ${rail("portal","portal","Моя школа","Госуслуги · перенести день")}
    ${rail("import:lessons","download","Перенести данные","Текст, снимок экрана или календарь")}
    ${rail("backup","folder","Копии и экспорт")}</div>
    <div class="box group">
    ${native?rail("lock","gesture","Блокировка дневника","Face ID, Touch ID или код iPhone",toggle(localLock)):""}
    ${rail("privacy","privacy","Конфиденциальность")}
    ${rail("confirmErase","trash","Очистить дневник","","","destructive")}</div>
    <div class="wordmark foot">${marker()} ТАКТ · 1.1</div></div>`];
}
function styleView(){
  const s=state.settings;
  return ["Оформление",`<div class="stack">
    <div class="preview box" id="sampleClock"><canvas id="skyPreview" aria-hidden="true"></canvas>${clock()}</div>
    <section>${small("Цвет")}${palette()}</section>
    <section>${small("Фон")}<div class="choices">${Object.entries(T.effects).map(([v,n])=>B("effect:"+v,E(n),"chip "+(s.effect===v?"on":""),"",`aria-pressed="${s.effect===v}"`)).join("")}</div></section>
    ${field("Количество частиц",input("density",s.density,"","range",'min="0" max="100"'))}
    ${field("Появление часов",options("transition",{wave:"Волна",rain:"Дождь",scatter:"Из россыпи",none:"Без эффекта"},s.transition))}
    <div>${small("Форма точек")}${seg("shape",{round:"Круг",square:"Квадрат",star:"Звезда"},s.shape)}</div>
    ${field("Размер точек",input("radius",s.radius,"","range",'min="30" max="100"'))}
    <div class="box group">${switchRow("seconds","clock","Показывать секунды")}${switchRow("h24","clock","24-часовой формат")}${switchRow("motion","assist","Анимации","Учитываем настройки движения iOS")}${native?switchRow("haptics","gesture","Тактильный отклик"):""}</div>
    ${btn("dismiss","Готово","check")}</div>`];
}

const portalModes={
  scan:{icon:"scan",label:"Снимки",task:"Сохрани в «Фото» снимок расписания, ДЗ или оценки.",next:"Вернись в «Такт» и выбери снимок в открывшемся окне."},
  paste:{icon:"copy",label:"Буфер",task:"Скопируй текст задания или снимок дневника.",next:"Вернись в «Такт» и нажми системную кнопку «Вставить»."},
  file:{icon:"folder",label:"Файл",task:"Сохрани таблицу или календарь в «Файлы», если есть выгрузка.",next:"Вернись в «Такт» и выбери CSV, TSV, TXT или ICS."}
};
function portalView(p){
  const inline=!!native&&!localLock;
  const section=tab==="tasks"?"tasks":tab==="grades"?"grades":"lessons";
  const method=p.mode||"scan",hint=portalModes[method];
  return ["Моя школа",`<div class="stack portal-flow">
    <div class="portal-card box">
      <div class="school-badge">${I("portal",18)} gosuslugi.ru</div>
      <b>Волгоградская область</b>
      ${lead("Вход через Госуслуги действует в «Моей школе». «Такт» не получает записи автоматически.")}
    </div>
    ${native?`<section class="stack tight">
      ${small("Что перенести после входа")}
      <div class="portal-tabs" role="group" aria-label="Способ переноса">
        ${Object.entries(portalModes).map(([v,obj])=>B("portalMode:"+v,I(obj.icon,18)+E(obj.label),method===v?"on":"","",`aria-pressed="${method===v}"`)).join("")}
      </div>
      <div class="portal-steps" aria-live="polite">
        <p><span>1</span>${hint.task}</p><p><span>2</span>${hint.next}</p>
      </div>
    </section>`:lead("Перенеси текст или таблицу после возврата в дневник.")}
    <div class="stack tight">
      ${btn("openPortal:external","Открыть «Мою школу»","exit")}
      ${inline?btn("openPortal","Открыть в окне Safari","forward","quiet"):""}
    </div>
    <div class="box group">${rail("school","download","Перенести день","У меня уже есть данные")}
      ${started?rail("import:"+section,"lessons","По разделам","Уроки, ДЗ, оценки или iCalendar"):rail("setup","forward","Настроить дневник","Можно начать с пустого расписания")}</div>
    ${lead("Выбирай только учебные записи. Не передавай экран входа, пароли и коды.","tiny")}
  </div>`];
}

function schoolView(p){
  const example="Пн, 14 декабря\n08:30–09:15 Алгебра каб. 201\nДЗ: № 58, 60\nОценка: 5×2";
  return ["Перенести день",`<form id="schoolForm" class="stack">
    <div class="school-source" role="status" aria-live="polite" aria-atomic="true">
      <div class="school-badge">${I("privacy",16)} Только на этом устройстве</div>
      ${lead(p.expired?"После перехода прошло больше 15 минут. Выбери источник ещё раз.":p.quick?"Выбери данные из «Моей школы». Сначала появится список для проверки.":"Выбери расписание, задание или карточку оценки из «Моей школы». Подойдёт и таблица из «Сетевого города».")}
    </div>
    <div class="box group">${native?rail("schoolScan","scan","Снимки дневника","До 7 снимков с датами и предметами")+rail("schoolPaste","copy","Из буфера","Скопированный снимок или текст"):""}
      ${rail("schoolFile","folder","Открыть таблицу",p.quick?"CSV, TSV, TXT или календарь ICS":"CSV, TSV или текстовый файл")}</div>
    ${field("Для строк без даты",input("day",p.draft?.day||date,"","date","required"))}
    ${field("Текст из дневника",`<textarea name="text" rows="5" spellcheck="false" maxlength="200000" required placeholder="${E(example)}">${E(p.draft?.text||"")}</textarea>`)}
    ${lead("Уроки добавятся на указанную дату без повторов. Если срок ДЗ отличается от даты урока, добавь отдельную строку «Задано на 15.12».","tiny")}
    ${submit("Проверить записи")}
    <details class="box instructions school-how"><summary>Как оформить таблицу</summary>
      <p>В первой строке укажи названия столбцов, например «Дата», «Время», «Предмет», «Кабинет», «Домашнее задание», «Оценка». Можно оставить только нужные столбцы. Для нескольких отметок подойдёт запись «5 4×2».</p>
      <p>Не добавляй снимки страниц входа, имена других учеников и личные данные.</p>
    </details></form>`];
}
// An OS return event is a cue to ask the user for data. It never indicates
// a successful sign-in. Native code consumes each return ticket only once.
let returningToSchool=false,awaitingSchool=false,returnHint=false;
function planSchoolReturn(){
  if(!native)return;
  awaitingSchool=true;
  scheduleSchoolReturn();
}
function scheduleSchoolReturn(){
  if(!ready||!awaitingSchool||returningToSchool||busy||erasing||document.hidden)return;
  // A dismissed sheet can still be animating out for up to 250 ms.
  // Never wait on it or append data to its detached form.
  const key=currentSheet()?.key;
  if(key&&(key==="review"||key==="school"&&$("#schoolForm textarea")?.value.trim()||key!=="school"&&$(".sheet:not(.leaving) form"))){
    if(!returnHint)toast("Перенос доступен после закрытия формы.");
    returnHint=true;return;
  }
  returnHint=false;awaitingSchool=false;
  returningToSchool=true;
  void perform(async()=>{
    let token;
    try{token=await call("takeSchoolReturn");}
    catch(error){
      if(currentSheet()?.key!=="school"||!$("#schoolForm"))show("school",{quick:true});
      throw error;
    }
    if(!token?.mode&&!token?.type)return;
    const mode=token.mode;
    if(currentSheet()?.key!=="school"||!$("#schoolForm"))show("school",{quick:true,draft:{day:dayKey()},expired:mode==="expired"});
    const form=$("#schoolForm");
    if(!form)return;
    currentSheet().params.quick=true;
    if(token.type){receiveSchoolFile(form,token);return;}
    if(Object.hasOwn(portalModes,mode))await acquireSchool(form,mode);
  }).finally(()=>{
    returningToSchool=false;
    if(awaitingSchool)queueMicrotask(scheduleSchoolReturn);
  });
}
global.taktSchoolReturn=planSchoolReturn;
document.addEventListener("visibilitychange",scheduleSchoolReturn);
function schoolStatus(form,message,success=false){
  if(!form?.isConnected)return;
  const source=form.querySelector(".school-source");
  source.innerHTML=`<div class="school-badge">${I(success?"checkCircle":"privacy",16)} ${success?"Текст добавлен":"Только на этом устройстве"}</div>${lead(E(message))}`;
}
global.taktSchoolReading=(index,total)=>{
  const form=$("#schoolForm");
  if(!form?.querySelector(".scanning")||!Number.isInteger(index)||!Number.isInteger(total)||index<1||index>total||total>7)return;
  schoolStatus(form,total===1?"Распознаю снимок на iPhone…":"Распознаю снимок "+index+" из "+total+"…");
};
function checkedSchoolText(text){
  check(!T.looksLikeSignIn(text),"Похоже на экран входа. Выбери только расписание, оценку или задание без паролей и кодов.");
  return text;
}
function prepareSchoolReview(form){
  const f=Object.fromEntries(new FormData(form));
  const result=T.reviewSchool(state,checkedSchoolText(f.text),f.day,dayKey());
  if(!result.rows.length&&!result.duplicates){
    if(result.issues.length){
      schoolStatus(form,"Не получилось собрать записи. Уточни дату и текст, затем проверь ещё раз.");
      form.elements.text.scrollIntoView({block:"center"});
      throw Error(result.issues[0].message);
    }
    throw Error("Нет учебных записей. Выбери снимок с предметом и временем, заданием или оценкой.");
  }
  currentSheet().params.draft=f;
  preview=result;
  show("review");
}
function receiveSchoolFile(form,attachment){
  if(!form?.isConnected||!attachment?.type)return;
  if(attachment.type==="image"){appendSchoolText(form,attachment.value);return;}
  check(attachment.type==="table"||attachment.type==="calendar","Выбери файл с расписанием.");
  check(typeof attachment.value==="string"&&attachment.value.length<=2796204,"Слишком большой файл. Выбери файл до 2 МБ.");
  const text=T.decodeSchool(Uint8Array.from(atob(attachment.value),c=>c.charCodeAt(0)));
  if(attachment.type==="calendar"||/^BEGIN:VCALENDAR\b/i.test(text.trimStart())){
    const result=T.preview(state,T.parseICS(checkedSchoolText(text)));
    check(result.rows.length||result.issues.length||result.duplicates,"В календаре нет занятий.");
    currentSheet().params.draft=Object.fromEntries(new FormData(form));
    preview=result;show("review");return;
  }
  appendSchoolText(form,text);
}
async function acquireSchool(form,mode){
  if(!form?.isConnected||form.querySelector(".scanning"))return;
  const action={scan:"schoolScan",paste:"schoolPaste",file:"schoolFile"}[mode];
  const button=form.querySelector('[data-action="'+action+'"]');
  if(!button)return;
  button.classList.add("scanning");button.setAttribute("aria-busy","true");
  const quick=currentSheet().params.quick;
  if(quick)schoolStatus(form,{scan:"Выбери снимки дневника. Обработка идёт на iPhone.",paste:"Нажми «Вставить», чтобы передать текст или снимок.",file:"Выбери сохранённую таблицу или календарь."}[mode]);
  try{
    if(mode==="file"){
      const attachment=await call("schoolFile");
      if(attachment?.type){receiveSchoolFile(form,attachment);return;}
    }else{
      const raw=mode==="scan"?await call("scan",{batch:true}):await call("pasteSchool",{accent:T.accents[state.settings.accent]});
      if(raw){appendSchoolText(form,raw);return;}
    }
    if(quick)schoolStatus(form,"Ничего не выбрано. Можешь повторить перенос или выбрать другой способ.");
  }catch(error){
    if(form.isConnected)schoolStatus(form,form.elements.text.value?"Предыдущий текст сохранён в форме. Проверь его или выбери другой источник.":"Записи не изменились. Можно выбрать другой снимок, текст или файл.");
    throw error;
  }finally{button.classList.remove("scanning");button.removeAttribute("aria-busy");}
}
function appendSchoolText(form,raw){
  if(!raw||!form?.isConnected||form!==$("#schoolForm"))return;
  const area=form.elements.text;
  const before=area.value.trim();
  const content=[before,checkedSchoolText(raw.trim())].filter(Boolean).join("\n\n— Следующий документ —\n\n");
  check(content.length<=area.maxLength,"Слишком много текста. Выбери меньше дней.");
  area.value=content;
  schoolStatus(form,"Проверь даты и нажми «Проверить записи».",true);
  if(currentSheet().params.quick&&!before&&content){
    prepareSchoolReview(form);return;
  }
  area.scrollIntoView({block:"center"});
}
function schoolSummary(){
  const title={lessons:"Уроки",tasks:"ДЗ",grades:"Оценки"};
  if(preview.kind!=="day")return "";
  return `<div class="school-counts">${Object.keys(title).map(kind=>{
    const all=preview.rows.reduce((n,r)=>n+Number(r.schoolKind===kind),0);
    if(!all)return "";
    const count=preview.rows.reduce((n,r,i)=>n+Number(r.schoolKind===kind&&!preview.excluded.has(i)),0);
    return B("chooseSchool:"+kind,`<span>${I(kind,17)} ${title[kind]}</span><b>${count} <small>из ${all}</small></b>`,count?"on":"","",`aria-pressed="${count===all}"`);
  }).join("")}</div>`;
}
function alertsView(){
  const s=state.settings;
  return ["Напоминания",`<div class="stack">
    ${lead("Уведомления о начале занятий и незакрытых заданиях на завтра. Ближайшие события обновляются при открытии дневника.")}
    <form class="stack" id="alertsForm">
      ${field("За сколько до урока",options("alertLead",{0:"Не напоминать",2:"2 минуты",5:"5 минут",10:"10 минут",15:"15 минут",30:"30 минут"},s.alertLead))}
      ${field("Проверить ДЗ на завтра",input("remindAt",s.remindAt,"","time","required"))}
      ${lead("Название предмета и кабинет могут отображаться на заблокированном экране. В настройках iOS можно скрыть превью.","tiny")}
      ${submit(s.notify?"Сохранить":"Разрешить напоминания")}
    </form>${s.notify?btn("silence","Отключить","minus","quiet destructive"):""}</div>`];
}
function bellLink(){
  return rail("activity","clock","До звонка",bellStatus==="running"?"Таймер на экране блокировки":"Экран блокировки и Dynamic Island",bellStatus==="running"?pill("Идёт"):"");
}
function timerText(n){
  return (n>=3600?Math.floor(n/3600)+":":"")+pad(Math.floor(n/60)%60)+":"+pad(n%60);
}
function activityView(){
  const item=T.bellTicket(state);
  const title="До звонка",running=bellStatus==="running";
  if(!item)return [title,empty("clock","Таймер отдыхает","Открой этот раздел во время урока или перемены. Таймер можно включить и в карточке текущего урока.","tab:lessons","Перейти к урокам")];
  const text=timerText(Math.max(0,Math.ceil((item.end-Date.now())/1000)));
  const disabled=bellStatus==="disabled";
  return [title,`<div class="stack">
    <div class="activity-preview" data-end="${item.end}" data-start="${item.start}">
      <div class="island-pill" aria-hidden="true">${I(item.pause?"clock":"book",16)}<span></span><b>${text}</b></div>
      <div class="activity-box">
        <div class="row"><div class="grow">
          <div class="wg-brow">${marker()}${E(item.label)}</div>
          <strong>${E(item.title)}</strong></div><b class="activity-time">${text}</b></div>
        <span class="wg-track"><i style="transform:scaleX(${T.clamp((Date.now()-item.start)/(item.end-item.start),0,1)})"></i></span>
        ${item.room||item.following?`<div class="activity-detail">
          ${item.room?`<span>${I("pin",14)} ${E(T.roomName(item.room,true))}</span>`:""}
          ${item.following?`<span>${I("forward",14)} ${E(item.following)}</span>`:""}</div>`:""}
      </div>
    </div>
    ${lead(running?"Таймер включён. После звонка он остановится. Карточка может оставаться на экране, пока ты снова не откроешь Такт.":disabled?"Чтобы включить таймер, разреши Live Activities для «Такта» в настройках iPhone.":"iPhone покажет таймер, предмет и кабинет на экране блокировки и в Dynamic Island, если она доступна.")}
    ${running?btn("bellAction:stop","Убрать таймер","minus","secondary"):disabled?btn("bellAction:status","Проверить разрешение","refresh","secondary"):btn("bellAction:start",item.pause?"Включить до начала урока":"Включить до конца урока","clock")}
    ${lead("Запуск на один урок или перемену. Если изменишь время или предмет, таймер остановится.","tiny")}</div>`];
}
function updateActivity(){
  const preview=$(".activity-preview"),now=Date.now();
  if(!preview){if(T.bellTicket(state))showSheet();return;}
  const start=+preview.dataset.start,end=+preview.dataset.end;
  if(end<=now||now<start){showSheet();return;}
  const text=timerText(Math.ceil((end-now)/1000));
  for(const node of $$(".activity-time,.island-pill b"))node.textContent=text;
  $(".activity-box .wg-track i").style.transform="scaleX("+T.clamp((now-start)/(end-start),0,1)+")";
}
let widgetSize="medium",widgetFace="springboard",widgetDate="";
function widgetPreview(){
  const view=T.widgetStatus(T.projection(state));
  widgetDate=dayKey();
  const timer=view.end?`<b class="wg-time" data-end="${+view.end}" data-start="${+view.begin}">${view.timer}</b>`:"";
  if(widgetFace==="lock"){
    return `<div class="wg-card wg-lock">
      <div class="wg-inline" aria-label="Строчный">${I("lessons",14)}<span>${E(view.inline)}</span></div>
      <div class="wg-lock-time">${pad(new Date().getHours())}:${pad(new Date().getMinutes())}</div>
      <div class="wg-accessories">
        <div class="wg-circle" aria-label="Круглый">${view.number?`<b>${view.number}</b>${timer}`:I("lessons",23)}</div>
        <div class="wg-rect" aria-label="Прямоугольный"><strong>${E(view.title)}</strong>
        <div>${view.room?`<span>${E(T.roomName(view.room,true))}</span>`:""}${timer||`<span>${E(view.subtitle)}</span>`}</div></div>
      </div>
    </div>`;
  }
  const hero=`<div class="wg-hero"><div class="wg-brow">${marker()}<span>${E(view.status)}</span></div>
    <div><strong>${E(view.title)}</strong><small>${E(view.subtitle)}</small></div>
    ${view.end?`<div class="wg-count">${timer}
      <span class="wg-track"><i style="transform:scaleX(${view.progress})"></i></span></div>`:
    view.tasks?.length?`<span class="wg-foot">${I("tasks",15)} ДЗ · ${view.totalTasks}</span>`:I("lessons",19,"accent")}
    ${widgetSize==="medium"&&view.shortNext?`<div class="wg-short">${I("forward",13)}<span>${E(view.shortNext)}</span></div>`:""}</div>`;
  const rows=view.rows.map(r=>`<div class="wg-line ${r.hot?"wg-hot":r.past?"wg-past":""}"><i></i><b>${E(r.title)}</b><small>${r.from}</small></div>`).join("");
  const agenda=`<div class="wg-list">${view.agendaLabel?`<span class="wg-upcoming">${E(view.agendaLabel)}</span>`:""}${rows||`<div class="wg-free">${I("moon",24,"accent")}<b>Сегодня без уроков</b></div>`}</div>`;
  const week=`<div class="wg-task-head"><b>Уроки · ближайшие 7 дней</b><span>${view.week.reduce((n,d)=>n+d.lessons,0)}</span></div>
    <div class="wg-chart">${view.week.map(d=>`<div class="wg-column" aria-label="${d.label}, ${lessonCount(d.lessons)}">
      <b>${d.lessons}</b>${Array.from({length:8},(_,i)=>`<i class="${8-i<=d.lessons?"lit":""}"></i>`).join("")}<small>${d.label}</small></div>`).join("")}</div>`;
  const large=widgetSize==="large"?`<div class="wg-lower">${view.following?`<div class="wg-next">${I("forward",15)}<span>${E(view.following)}</span></div>`:""}
    ${view.tasks?`<div class="wg-task-head"><b>Домашние задания</b><span>${view.totalTasks}</span>${I("chevron",14)}</div>
      ${view.tasks.length?view.tasks.slice(0,3).map(t=>`<div class="wg-task">${t.star?I("star",12,"starred accent"):"<i></i>"}<b>${E(t.subject)}</b><small class="${t.day<=widgetDate?"wg-urgent":""}">${t.due}</small></div>`).join(""):`<span class="wg-foot">${I("checkCircle",16)} Всё сделано</span>`}`:
    week}</div>`:"";
  return `<div class="wg-card wg-${widgetSize}"><div class="wg-main">${hero}${widgetSize!=="small"?agenda:""}</div>${large}</div>`;
}
function updateWidgetPreview(){
  if(currentSheet()?.key!=="widget")return;
  const timers=$$(".wg-time"),timer=timers[0],track=$(".wg-track i");
  const now=new Date();
  if(dayKey(now)!==widgetDate||(timer&&+timer.dataset.end<=+now)){
    $(".wg-holder").innerHTML=widgetPreview();return;
  }
  const lock=$(".wg-lock-time");
  if(lock)lock.textContent=pad(now.getHours())+":"+pad(now.getMinutes());
  if(!timer)return;
  const end=+timer.dataset.end,start=+timer.dataset.start;
  const n=Math.max(0,Math.ceil((end-now)/1000));
  for(const el of timers)el.textContent=timerText(n);
  if(track)track.style.transform="scaleX("+T.clamp((now-start)/(end-start),0,1)+")";
}
function widgetView(){
  const s=state.settings;
  return ["Виджет «Сейчас»",`<div class="stack">
    ${seg("widgetFace",{springboard:"Домой",lock:"Блокировка"},widgetFace,"wg-switch")}
    ${widgetFace==="springboard"?seg("widgetSize",{small:"Малый",medium:"Средний",large:"Большой"},widgetSize,"wg-sizes"):""}
    <div class="wg-holder">${widgetPreview()}</div>
    ${lead("Превью по твоему дневнику. Цвет и размер зависят от настроек iOS.","tiny center")}
    <div class="box group">
    ${bellEnabled?bellLink():""}
    ${widgetOK?switchRow("widget","widget","Показывать расписание","После первой разблокировки iPhone виджет сможет обновлять предметы, время и кабинеты и на заблокированном экране."):""}
    ${switchRow("widgetTasks","tasks","Показывать ДЗ","Количество, три ближайших предмета и сроки. Текст и оценки остаются в дневнике.")}
    </div>
    ${widgetOK?lead("Зажми свободное место на экране «Домой», выбери «Изменить» → «Добавить виджет» и найди «Такт». Для экрана блокировки зажми его и выбери «Настроить». Содержимое виджета может быть видно до разблокировки.","tiny"):
    lead("В этой установке доступен вариант для Scriptable. Для виджета WidgetKit нужна общая группа App Groups у приложения и расширения.","tiny")}
    ${btn("export:scriptable","Сохранить для Scriptable","upload",widgetOK?"secondary":"primary")}
    <details class="instructions box"><summary>Как добавить в Scriptable</summary><ol>
    <li>Сохрани файл .js в папку Scriptable на iCloud Drive. В папке будут твои уроки${s.widgetTasks?" и сроки ДЗ":""}.</li>
    <li>В приложении Scriptable открой скрипт «Такт» и запусти его для проверки.</li>
    <li>Добавь на экран виджет Scriptable. В меню «Изменить виджет» выбери свой скрипт.</li>
    </ol>${lead("Экспорт охватывает 35 дней. После изменений обнови файл. Время следующего обновления виджета определяет iOS.","tiny")}</details>
    ${btn("export:calendar","Расписание для календаря","lessons","quiet")}
    </div>`];
}

function askView(){
  return ["Спросить у Такта",`<div class="stack">
    <div class="box intro-assist row">${I("assist",28,"accent")}<span>По твоим записям · на устройстве</span></div>
    ${queryHistory.length?queryHistory.map(({q,a},j)=>`<div class="talk"><p class="mine">${E(q)}</p><p class="reply">${E(a.text)}</p>${a.action?B("follow:"+j,E(a.title)+" "+I("chevron",17),"text-link"):""}</div>`).join(""):`<h3>Что подсказать?</h3>`}
    <div class="choices">${T.askExamples.map((q,i)=>B("sample:"+i,E(q),"chip")).join("")}</div>
    ${queryHistory.length?"":lead("Можно и поручить. Например, «Запиши ДЗ по алгебре на завтра: № 214». Ты проверишь запись перед сохранением.","tiny")}
    <form id="askForm" class="row ask-form">${input("q","","Вопрос или поручение","text",'maxlength="350" aria-label="Вопрос или поручение" required autocomplete="off"')}<button type="submit" class="round lit" aria-label="Спросить">${I("up",22)}</button></form></div>`];
}
function importView(p){
  const k=p.kind,base=importBuffer?.day||(k==="lessons"?date:k==="tasks"?shift(dayKey(),1):dayKey());
  const help={lessons:"Пн\n08:30–09:15 Алгебра каб. 201\n09:25–10:10 Биология каб. 307",tasks:"Алгебра: § 15, задачи 41 и 42\nИстория: прочитать главу 8",grades:"Физика: 5 4 5×2\nИстория: 4 5"}[k];
  return ["Перенос данных",`<div class="stack">
    ${seg("importKind",{lessons:"Уроки",tasks:"ДЗ",grades:"Оценки"},k)}
    <div class="box group">
      ${rail("school","book","Перенести день","Уроки, задания и оценки вместе")}
      ${native?rail("ocr","scan","Распознать скриншот","Только на iPhone. Проверь текст перед сохранением."):""}
      ${k==="lessons"?rail("calendarFile","lessons","Календарь iCalendar (.ics)"):""}</div>
    <form id="importForm" class="stack">
      ${field(k==="lessons"?"Дата или неделя":k==="tasks"?"Срок сдачи":"Дата оценки",input("day",base,"","date","required"))}
      ${k==="lessons"?field("Повтор",options("repeat",T.repeats,importBuffer?.repeat||"week")):""}
      ${field("Вставь текст по образцу",`<textarea name="text" rows="6" placeholder="${E(help)}" required maxlength="200000" spellcheck="false">${E(importBuffer?.text||"")}</textarea>`)}
      ${lead(k==="lessons"?"Дата задаёт день для строк без заголовка. Время в формате 08:30–09:15. Можно добавить заголовки Пн, Вт и другие.":k==="grades"?"×2 означает двойной вес. Перед предметом можно указать дату в формате 12.09.2026.":"Одна строка — одно задание. Дату можно указать перед предметом, например 12.09.2026.","tiny")}
      ${submit("Проверить записи")}
    </form></div>`];
}
const reviewSize=24;
function reviewControls(){
  const {rows,page,excluded}=preview;
  const first=page*reviewSize,count=rows.length,last=Math.min(count,first+reviewSize);
  return `<div class="stack tight">
    ${count>reviewSize?`<div class="review-pagination row">
      ${B("reviewPage:-1",I("back",19),"round","Предыдущие записи",first?"":"disabled")}
      <span class="muted text-sm" role="status">${first+1}–${last} из ${count}</span>
      ${B("reviewPage:1",I("chevron",19),"round","Следующие записи",last<count?"":"disabled")}</div>`:""}
    <div class="row select-row">${B("selectAll","Выбрать все","text-link")}${B("selectNone","Снять выбор","text-link")}</div>
    <div id="review-records" class="box group">${rows.slice(first,last).map((r,index)=>{
      const type=r.schoolKind||preview.kind;
      const detail=type==="lessons"?[r.from+"–"+r.to,r.room&&T.roomName(r.room),T.repeats[r.repeat]].filter(Boolean).join(" · "):type==="tasks"?r.text:[r.value,"вес "+r.weight,r.note].filter(Boolean).join(" · ");
      const i=first+index;
      return `<label class="rail checkbox"><input type="checkbox" name="take" value="${i}" ${excluded.has(i)?"":"checked"}><span class="grow"><b>${E(r.subject)} · ${weekdays[weekday(r.day)]}, ${monthDay(r.day,true)}</b><small>${r.schoolKind?(types[type]+" · "):""}${E(detail)}</small></span></label>`;
    }).join("")}</div></div>`;
}
function reviewTally(){
  const count=preview.rows.length-preview.excluded.size;
  const button=$("#reviewForm [type=submit]");
  button.disabled=count===0;
  if($("#school-counts"))$("#school-counts").innerHTML=schoolSummary();
  button.textContent=count?"Сохранить · "+count+" из "+preview.rows.length:"Выбери записи";
}
function reviewView(){
  const {rows,issues,duplicates}=preview;
  preview.page??=0;
  preview.excluded??=new Set();
  return [!rows.length&&duplicates&&!issues.length?"Уже в дневнике":"Проверь записи",`<div class="stack">${lead(!rows.length&&duplicates&&!issues.length?"Все записи уже есть. Повторно ничего добавлять не нужно.":"Распознано "+rows.length+(duplicates?" · совпадений пропущено "+duplicates:"")+(issues.length?" · требуют внимания "+issues.length:"")+".")}
    ${preview.kind==="day"&&rows.length?`<div id="school-counts">${schoolSummary()}</div>`:""}
    ${issues.length?`<details class="box errors instructions" ${rows.length&&preview.kind==="day"?"":"open"}><summary>Предупреждения · ${issues.length}</summary>${issues.slice(0,20).map(it=>`<p>${E(it.line.slice(0,180))}<br>${E(it.message)}</p>`).join("")}${issues.length>20?lead("Показаны первые 20 предупреждений. Проверь исходный текст.","tiny"):""}</details>`:""}
    ${rows.length?`<form id="reviewForm" class="stack"><div id="review-controls">${reviewControls()}</div>
      <div class="review-save">${submit("Сохранить · "+(rows.length-preview.excluded.size)+" из "+rows.length)}</div></form>`:""}${btn("back",preview.kind==="day"?"Исправить текст":"Вернуться","back","quiet")}</div>`];
}
function modalView(key,p) {
  switch(key){
    case "profile":return ["Профиль",`<form id="profileForm" class="stack">${profileFields()}${(freshPhoto??state.profile.avatar)?btn("noPhoto","Убрать фото","minus","quiet"):""}${submit("Сохранить")}</form>`];
    case "settings":return settingsView();
    case "layout":return layoutView();
    case "style":return styleView();
    case "portal":return portalView(p);
    case "school":return schoolView(p);
    case "ask":return askView();
    case "alerts":return alertsView();
    case "activity":return activityView();
    case "widget":return widgetView();
    case "edit":return [p.id?"Изменить":titles[p.kind],editor(p)];
    case "detail":return detailView(p.id);
    case "lesson":return lessonView(p.id);
    case "subject":return subjectView(p.id);
    case "dayMenu":return dayView();
    case "add":return ["Добавить",`<div class="stack"><div class="box group">${["tasks","lessons","grades"].map(k=>rail("new:"+k,k,types[k])).join("")}</div>
    <div class="box group">${rail("import:"+((tab==="home")?"lessons":tab),"download","Перенести данные")}${rail("portal","portal","Открыть «Мою школу»")}</div></div>`];
    case "addSchedule":return ["Добавить уроки",`<div class="box group">${rail("school","scan","Перенести день","«Моя школа» и «Сетевой город»")}${rail("new:lessons","plus","Один урок","Разово, каждую неделю или через неделю")}${rail("import:lessons","download","Перенести расписание","Файл .ics, текст или снимок экрана")}${rail("portal","portal","Открыть «Мою школу»")}</div>`];
    case "pick":case "copyDay":return [key==="pick"?"К дате":"Скопировать уроки",`<form class="stack" id="dateForm">${field("Дата",input("day",key==="pick"?date:shift(date,1),"","date",'min="1900-01-01" max="2199-12-31" required'))}${key==="copyDay"?lead("На выбранную дату добавятся разовые уроки. Совпадающие по времени занятия будут пропущены."):""}${submit(key==="pick"?"Перейти":"Скопировать")}</form>`];
    case "period":return ["Период",`<div class="box group">${Object.entries(periodNames).map(([v,n])=>rail("periodChoice:"+v,"lessons",n,"",gradePeriod===v?I("check",20,"accent"):"")).join("")}</div>`];
    case "privacy":return ["Конфиденциальность",`<div class="stack">${lead("Записи и фото хранятся на iPhone. Помощник и распознавание текста работают локально. Аналитики и рекламы нет. Системное резервное копирование зависит от настроек iCloud.")}
    ${lead("«Моя школа» откроется в системном браузере или приложении Госуслуг. Такт не читает пароли, коды и страницу входа. Для переноса данных ты сам выбираешь текст, файл или снимок экрана.")}
    ${lead("Виджет и уведомления могут показать расписание на заблокированном экране. Файлы экспорта содержат данные в открытом виде. Храни их в надёжном месте.")}</div>`];
    case "import":return importView(p);
    case "review":return reviewView();
    case "backup":return ["Копии и экспорт",`<div class="stack"><div class="box group">
      ${rail("export:json","upload","Сохранить копию","Дневник, профиль и оформление · JSON")}
      ${rail("restoreFile","refresh","Восстановить из копии")}
      ${rail("export:calendar","lessons","Сохранить календарь","Уроки на ближайшие 5 недель · ICS")}</div>
      ${lead("Копия не зашифрована. Не отправляй её незнакомым людям.","tiny")}</div>`];
    case "confirmRestore":return ["Восстановить дневник?",`<div class="stack">${lead("В файле "+lessonCount(p.data.lessons.length)+", "+taskCount(p.data.tasks.length)+" и "+p.data.grades.length+" "+plural(p.data.grades.length,"оценка","оценки","оценок")+". Текущие записи будут заменены. Виджет и уведомления нужно будет включить заново.")}
      ${btn("doRestore","Восстановить","refresh")}${btn("back","Отмена",null,"quiet")}</div>`];
    case "confirmErase":return ["Очистить дневник?",`<div class="stack">${lead("Все локальные записи, фото и настройки будут удалены. Сохрани копию, если они ещё нужны. Внешние файлы и учётная запись на портале останутся без изменений.")}
      ${btn("export:json","Сохранить копию","upload","secondary")}${btn("erase","Удалить безвозвратно","trash","destructive secondary")}${btn("back","Отмена",null,"quiet")}</div>`];
    case "confirmRemove":return ["Удалить запись?",`<div class="stack">${lead(E(p.row.subject)+(p.kind==="lessons"&&p.row.repeat!=="once"?" · будут удалены все повторы этого урока.":""))}${btn("doRemove","Удалить","trash","destructive secondary")}${btn("back","Отмена",null,"quiet")}</div>`];
    default:throw Error("Этот раздел пока недоступен.");
  }
}

let revision=0;
async function saveData(next,notification,undoable=true){
  const before=state;
  await persist(next);revision++;undo=null;
  dismiss();
  render();
  if(undoable){undo={revision,before};toast(notification,"undo","Отменить");}else if(notification)toast(notification);
}
async function setOptions(update,redraw=true,replay=false){
  const candidate={...state,settings:{...state.settings,...update}};
  if(started)await persist(candidate,["widget","widgetTasks","notify","alertLead","remindAt","accent"].some(k=>k in update));
  else state=candidate;
  undo=null;applyStyle();
  if(!state.settings.motion)T.fx.stop();
  if(redraw&&started){
    render(false);
    if(sheets.length)showSheet();
  }
  if(replay)T.motion.refresh(state.settings,true);
}
function defaultSheet(key){return ["add","settings","style","layout","profile","ask","portal","widget","alerts","privacy","dayMenu","pick","period","addSchedule","backup","confirmErase"].includes(key);}
function ask(text){
  check(text.trim(),"Напиши вопрос.");
  queryHistory.push({q:text.trim(),a:T.answer(state,text)});
  queryHistory=queryHistory.slice(-8);showSheet();
}
function pickFile(accept,handle,table=false){
  const picker=document.createElement("input");picker.type="file";picker.accept=accept;picker.hidden=true;
  picker.onchange=async()=>{
    try {
      const file=picker.files?.[0];if(!file)return;
      check(file.size<=8*1024*1024,"Файл больше 8 МБ.");
      const text=table?T.decodeSchool(new Uint8Array(await file.arrayBuffer())):(await file.text()).replace(/^\uFEFF/,"");
      await handle(text);
    }catch(error){warn(error);}
    finally{picker.remove();}
  };
  picker.oncancel=()=>picker.remove();document.body.appendChild(picker);picker.click();
}
async function route(action,element){
  const [key,a,b]=action.split(":");
  const p=currentSheet()?.params;
  if(key!=="undo")hideToast();
  if(defaultSheet(key)){if(key==="profile")freshPhoto=null;show(key);return;}
  if(key==="subject")shown.subject=batch.subject;
  if(["lesson","detail","subject"].includes(key)){show(key,{id:a});return;}
  switch(key){
    case "taskOnDate":show("edit",{kind:"tasks",day:date});return;
    case "tab":navigate(a);return;
    case "goRoute":openDestination(a);return;
    case "back":back();return;
    case "dismiss":dismiss();return;
    case "setup":dismiss();startStep=1;freshPhoto=null;render(true,true);return;
    case "welcome":startStep=0;freshPhoto=null;render(true,true);return;
    case "jump":navigate("lessons",a);return;
    case "today":navigate("lessons",dayKey());return;
    case "week":{
      const target=shift(date,7*Number(a));check(isDay(target),"Дата вне диапазона.");date=target;render();T.fx.switchWeek(+a);return;}
    case "photo":$("#imageInput").click();return;
    case "noPhoto":freshPhoto="";$(".photo .avatar").outerHTML=avatar(true,"");element.hidden=true;return;
    case "more":expandList(a,element);return;
    case "search":shown.tasks=batch.tasks;looking=!looking;query="";render();if(looking)$("input[name=query]").focus();return;
    case "filter":shown.tasks=batch.tasks;taskFilter=a;render();return;
    case "gradeFilter":gradeFilter=a;render();return;
    case "periodChoice":shown.history=batch.history;shown.subjects=batch.subjects;gradePeriod=a;dismiss();navigate("grades");return;
    case "new":show("edit",{kind:a,day:a==="lessons"?tab==="lessons"?date:dayKey():undefined});return;
    case "edit":show("edit",{kind:a,id:b});return;
    case "fromLesson":{
      const l=state.lessons.find(x=>x.id===b);
      const due=T.nextLesson(state,date,l.subject)?.day||shift(date,1);
      show("edit",{kind:a,day:a==="tasks"?due:date>dayKey()?dayKey():date,subject:l.subject});return;
    }
    case "fromGrade":show("edit",{kind:"grades",subject:state.grades.find(x=>x.id===a).subject});return;
    case "choose":$("input[name=subject]").value=subjects(state)[Number(a)];return;
    case "due":{
      const subject=$("input[name=subject]").value.trim();
      const when=a==="lesson"?(subject&&T.nextLesson(state,dayKey(),subject)?.day):shift(dayKey(),Number(a));
      check(when,subject?"Не нашёл следующий урок по этому предмету.":"Сначала укажи предмет.");
      $("input[name=day]").value=when;const note=$(".feedback");if(note)note.textContent="";return;
    }
    case "complete":{
      const t=state.tasks.find(x=>x.id===a);if(!t)return;
      const origin=element?.getBoundingClientRect();
      const tasks=state.tasks.map(r=>r.id!==a?r:{...r,done:!r.done});
      await saveData({...state,tasks},t.done?"Вернул в активные":"Задание выполнено");T.fx.burst(origin,!t.done);haptic("success");return;}
    case "undo":{
      if(undo&&undo.revision===revision){const previous=undo.before;undo=null;await saveData(previous,"Отменено",false);}return;
    }
    case "remove":show("confirmRemove",{kind:a,row:state[a].find(r=>r.id===b)});return;
    case "doRemove":await saveData({...state,[p.kind]:state[p.kind].filter(x=>x.id!==p.row.id)},"Запись удалена");return;
    case "skip":case "unskip":{
      const lessons=state.lessons.map(l=>l.id===a?{...l,skip:key==="skip"?[...l.skip,date]:l.skip.filter(d=>d!==date)}:l);
      if(key==="unskip"){
        const rows=dayLessons({...state,lessons},date);
        check(!rows.some((r,i)=>i>0&&rows[i-1].to>r.from),"На это время уже есть другой урок.");
      }
      await saveData({...state,lessons},key==="skip"?"Урок отменён на "+monthDay(date):"Урок возвращён");return;
    }
    case "holiday":{
      const had=state.holidays.includes(date),holidays=had?state.holidays.filter(d=>d!==date):[...state.holidays,date];
      if(had){const rows=dayLessons({...state,holidays},date);check(!rows.some((r,i)=>i>0&&rows[i-1].to>r.from),"Сначала перенеси разовые уроки, которые пересекаются с обычными.");}
      await saveData({...state,holidays},had?"Уроки возвращены":"Выходной · "+monthDay(date));return;
    }
    case "copyDay":check(dayLessons(state,date).length,"Нет уроков для копирования.");show("copyDay");return;
    case "accent":{
      await setOptions({accent:a},started,true);
      if(!started){$(".colors").outerHTML=palette();T.fx.popColor();}return;
    }
    case "effect":case "shape":await setOptions({[key]:a},true,key==="shape");return;
    case "activity":await bellAction("status");show("activity");return;
    case "bellAction":await bellAction(a);if(a!=="status")haptic("success");return;
    case "widgetFace":widgetFace=a;showSheet();return;
    case "widgetSize":widgetSize=a;showSheet();return;
    case "toggle":await setOptions({[a]:!state.settings[a]},true,a==="seconds");return;
    case "block":{
      const hidden=new Set(state.settings.hidden);
      if(hidden.has(a))hidden.delete(a);else hidden.add(a);
      check(hidden.size<T.blocks.length,"Оставь на стене хотя бы один блок.");
      await setOptions({hidden:[...hidden]});return;
    }
    case "move":{
      const layout=[...state.settings.layout],i=layout.indexOf(a),j=i+Number(b);
      if(j>=0&&j<layout.length){[layout[i],layout[j]]=[layout[j],layout[i]];await setOptions({layout});}return;
    }
    case "school":{
      if($("#importForm"))importBuffer=Object.fromEntries(new FormData($("#importForm")));
      show("school",{draft:currentSheet()?.key==="import"?{...importBuffer}:null});return;
    }
    case "schoolFile":{
      const form=$("#schoolForm");
      if(p.quick&&native)return acquireSchool(form,"file");
      pickFile(".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain",text=>appendSchoolText(form,text),true);return;
    }
    case "schoolPaste":case "schoolScan":
      return acquireSchool($("#schoolForm"),key==="schoolScan"?"scan":"paste");
    case "portalMode":{
      if(Object.hasOwn(portalModes,a)&&p.mode!==a){
        p.mode=a;
        const buttons=$$(".portal-tabs button");
        buttons.forEach(el=>{
          const active=el.dataset.action==="portalMode:"+a;
          el.classList.toggle("on",active);
          el.setAttribute("aria-pressed",String(active));
        });
        const hint=portalModes[a],steps=$(".portal-steps");
        steps.innerHTML=`<p><span>1</span>${hint.task}</p><p><span>2</span>${hint.next}</p>`;
        if(motionOK())steps.animate([{opacity:.35,transform:"translateY(4px)"},{opacity:1,transform:"none"}],{duration:225,easing:"ease-out"});
      }
      return;
    }
    case "chooseSchool":{
      const group=preview.rows.map((r,i)=>r.schoolKind===a?i:-1).filter(i=>i>=0);
      const all=group.every(i=>!preview.excluded.has(i));
      group.forEach(i=>{if(all)preview.excluded.add(i);else preview.excluded.delete(i);});
      $$("input[name=take]").forEach(el=>{el.checked=!preview.excluded.has(+el.value);});
      reviewTally();return;
    }
    case "openPortal":{
      const mode=p.mode||"scan";
      const success=await call("portal",{external:a==="external",mode});
      check(success,"Не удалось открыть «Мою школу». Можно перенести данные вручную.");
      if(currentSheet()?.params===p)show("school",{quick:!!native,draft:{day:dayKey()}});
      return;
    }
    case "sample":ask(T.askExamples[+a]);return;
    case "follow":{
      const response=queryHistory[+a].a;
      if(response.action==="draft"){show("edit",response.draft);return;}
      dismiss();
      if(response.action.startsWith("tab:"))navigate(response.action.split(":")[1],response.day);
      else await route(response.action);return;
    }
    case "silence":await setOptions({notify:false});back();toast("Напоминания выключены");return;
    case "lock":localLock=!!(await call("lock",{enable:!localLock}));showSheet();return;
    case "import":importBuffer=null;show("import",{kind:a});return;
    case "importKind":{
      const form=$("#importForm");
      if(form){
        const previous=Object.fromEntries(new FormData(form));
        p.drafts??={};p.drafts[p.kind]=previous;
        importBuffer=p.drafts[a]||{text:previous.text};
      }
      p.kind=a;showSheet();return;
    }
    case "calendarFile":
      pickFile(".ics,text/calendar",text=>{
        importBuffer=Object.fromEntries(new FormData($("#importForm")));
        preview=T.preview(state,T.parseICS(text));check(preview.rows.length||preview.issues.length||preview.duplicates,"В файле нет уроков.");show("review");
      });return;
    case "ocr":{
      const result=await call("scan");
      if(result&&$("#importForm textarea")){
        const area=$("#importForm textarea");
        const content=[area.value.trim(),result.trim()].filter(Boolean).join("\n");
        check(content.length<=area.maxLength,"Слишком много текста. Сохрани текущие записи и повтори распознавание.");
        area.value=content;toast("Проверь распознанный текст");
      }return;
    }
    case "reviewPage":{
      preview.page=T.clamp(preview.page+Number(a),0,Math.ceil(preview.rows.length/reviewSize)-1);
      const controls=$("#review-controls");
      controls.innerHTML=reviewControls();
      controls.scrollIntoView({block:"start"});reviewTally();return;
    }
    case "selectAll":case "selectNone":{
      preview.excluded=key==="selectAll"?new Set():new Set(preview.rows.keys());
      $$("input[name=take]").forEach(el=>{el.checked=key==="selectAll";});
      reviewTally();return;
    }
    case "restoreFile":
      pickFile(".json,application/json",text=>{
        let data;
        try{data=JSON.parse(text);}catch{throw Error("Не удалось прочитать файл. Выбери копию JSON.");}
        const clean=T.restore(data);clean.settings.notify=false;clean.settings.widget=false;clean.settings.widgetTasks=false;
        show("confirmRestore",{data:clean});
      });return;
    case "doRestore":
      if(bellEnabled)await bellAction("stop");
      await persist(p.data);resetUI();ready=true;lastRoute="";dismiss();render(true,true);toast("Дневник восстановлен");return;
    case "export":{
      if(a!=="json")check(state.lessons.length||(a==="scriptable"&&state.settings.widgetTasks&&active(state).length),"Сначала добавь уроки.");
      const data=a==="json"?JSON.stringify(state):a==="calendar"?T.exportICS(state):T.scriptable(widgetPayload(state,true));
      const ext=a==="json"?"json":a==="calendar"?"ics":"js";
      await call("export",{text:data,filename:a==="scriptable"?"Такт.js":"Takt-"+dayKey()+"."+ext});return;
    }
    case "erase":await eraseLocal();return;
  }
}
function resetUI(){
  widgetFace="springboard";widgetSize="medium";widgetDate="";shown={...batch};bellUntil=0;bellStatus="";
  tab="home";startStep=0;date=dayKey();taskFilter="active";gradeFilter="subject";gradePeriod="all";
  query="";looking=false;freshPhoto=null;importBuffer=null;preview=null;queryHistory=[];undo=null;scrolls={};
}
async function handleForm(form){
  const data=new FormData(form),f=Object.fromEntries(data),p=currentSheet()?.params;
  switch(form.id){
    case "profileForm":case "setupForm":{
      const profile={name:f.name.trim(),group:f.group.trim(),avatar:freshPhoto??state.profile.avatar};
      await persist({...state,profile},false);undo=null;freshPhoto=null;dismiss();render(true,true);return;
    }
    case "editForm":{
      const {id,kind}=p,old=state[kind].find(r=>r.id===id);
      let row={id:id||uid(),subject:f.subject,day:f.day};
      if(kind==="lessons"){
        row=T.cleanRow(kind,{...row,from:f.from,to:f.to,room:f.room,repeat:f.repeat,teacher:f.teacher,skip:old?.repeat===f.repeat&&weekday(old.day)===weekday(f.day)?old.skip:[]});
        check(row.repeat==="once"||row.repeat==="week"||row.repeat===(week(row.day)%2?"odd":"even"),"Выбери дату на подходящей неделе для первого урока.");
        const hit=T.conflict(state,row);
        check(!hit,"В это время уже есть урок «"+hit?.subject+"».");
      }else if(kind==="tasks"){
        row=T.cleanRow(kind,{...row,text:f.text,star:data.has("star"),done:old?.done||false});
      }else{
        check(f.day<=dayKey(),"Оценку нельзя поставить за будущую дату.");
        row=T.cleanRow(kind,{...row,value:+f.value,weight:+f.weight,note:f.note});
      }
      const records=id?state[kind].map(r=>r.id===id?row:r):[...state[kind],row];
      if(!id&&kind==="tasks"){taskFilter="active";query="";looking=false;}
      if(!id&&kind==="grades")gradePeriod="all";
      const goTo=kind==="lessons"&&!id&&tab==="lessons";
      await saveData({...state,[kind]:records},id?"Изменения сохранены":kind==="tasks"?"Задание добавлено":kind==="grades"?"Оценка добавлена":"Урок добавлен");
      if(goTo)navigate("lessons",row.day);
      haptic("success");return;
    }
    case "dateForm":{
      check(isDay(f.day),"Проверь дату.");
      if(currentSheet().key==="pick"){navigate("lessons",f.day);return;}
      check(date!==f.day,"Выбери другую дату.");
      const rows=dayLessons(state,date).map(l=>({...l,day:f.day,repeat:"once",id:uid(),skip:[]}));
      const pending=T.preview(state,{kind:"lessons",rows,issues:[]}).rows;
      check(pending.length,"Все уроки пересекаются с уже добавленными.");
      await saveData({...state,lessons:[...state.lessons,...pending]},"Скопировано "+pending.length+" из "+rows.length);
      navigate("lessons",f.day);return;
    }
    case "askForm":ask(f.q);return;
    case "alertsForm":{
      const status=await call("allowNotifications");
      check(status,"Разреши уведомления для «Такта» в настройках iPhone.");
      await setOptions({notify:true,remindAt:f.remindAt,alertLead:+f.alertLead});back();toast("Напоминания включены");return;
    }
    case "schoolForm":prepareSchoolReview(form);return;
    case "importForm":{
      importBuffer=f;preview=T.preview(state,T.parseText(f.text,p.kind,f.day,f.repeat,dayKey()));
      check(preview.rows.length||preview.issues.length||preview.duplicates,"Не вижу записей. Проверь текст.");show("review");return;
    }
    case "reviewForm":{
      const {kind,rows}=preview;
      const selected=rows.filter((_,i)=>!preview.excluded.has(i));check(selected.length,"Выбери хотя бы одну запись.");
      if(kind==="day"){
        const lesson=selected.find(r=>r.schoolKind==="lessons");
        await saveData(T.insertSchool(state,selected),"Добавлено записей · "+selected.length);
        taskFilter="active";query="";looking=false;gradePeriod="all";
        navigate(lesson?"lessons":selected[0].schoolKind,lesson?.day||null);return;
      }
      await saveData({...state,[kind]:[...state[kind],...selected]},"Добавлено записей · "+selected.length);
      if(kind==="tasks"){taskFilter="active";query="";looking=false;}
      if(kind==="grades")gradePeriod="all";
      navigate(kind,kind==="lessons"&&selected[0].repeat==="once"?selected[0].day:null);return;
    }
  }
}

async function perform(fn){
  if(busy)return;
  busy=true;
  const error=$(".feedback");if(error)error.textContent="";
  try{await fn();}catch(e){warn(e);}finally{busy=false;if(awaitingSchool)queueMicrotask(scheduleSchoolReturn);}
}
async function setPhoto(file){
  check(file.size<20*1024*1024,"Фото должно быть меньше 20 МБ.");
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;
    try{await img.decode();}catch{throw Error("Не удалось открыть фото. Выбери другое.");}
    const size=Math.min(img.naturalWidth,img.naturalHeight);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=240;
    const c=canvas.getContext("2d");c.fillStyle="#111";c.fillRect(0,0,240,240);
    c.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,240,240);
    freshPhoto=canvas.toDataURL("image/jpeg",.83);
    $(".photo .avatar").outerHTML=avatar(true,freshPhoto);
  }finally{URL.revokeObjectURL(url);}
}
document.addEventListener("click",event=>{
  const target=event.target.closest("[data-action]");if(!target||target.disabled)return;
  event.preventDefault();
  const action=target.dataset.action;
  if(action!=="dismiss"&&action!=="undo")haptic();
  void perform(()=>route(action,target));
});
document.addEventListener("submit",event=>{
  event.preventDefault();void perform(()=>handleForm(event.target));
});
document.addEventListener("input",event=>{
  const el=event.target;
  if(el.name==="query"){shown.tasks=batch.tasks;query=el.value;$("#list").innerHTML=tasksList();}
  if(el.name==="density"||el.name==="radius"){
    T.motion.refresh({...state.settings,[el.name]:+el.value});
  }
});
document.addEventListener("change",event=>{
  const el=event.target;
  if(el.name==="take"&&preview){
    if(el.checked)preview.excluded.delete(Number(el.value));else preview.excluded.add(Number(el.value));
    reviewTally();return;
  }
  if(el.id==="imageInput"&&el.files[0]){void perform(()=>setPhoto(el.files[0]));return;}
  if(el.name==="from"&&T.isTime(el.value)&&!currentSheet()?.params.id){
    $("input[name=to]").value=hhmm(Math.min(1439,minutes(el.value)+45));
  }
  if(el.name==="target"||el.name==="sim"){
    const id=currentSheet().params.id,name=norm(state.grades.find(g=>g.id===id).subject);
    $("#simulation").innerHTML=forecast(matchingGrades().filter(g=>norm(g.subject)===name),+$("select[name=target]").value,+$("select[name=sim]").value);
  }
  if(["density","radius","transition"].includes(el.name)){
    const value=el.name==="transition"?el.value:+el.value;
    void perform(()=>setOptions({[el.name]:value},true,el.name==="transition"));
  }
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&sheets.length)back();
  if(event.key==="Tab"&&sheets.length){
    const focusable=$$(".sheet button:not([disabled]),.sheet input:not([hidden]),.sheet textarea,.sheet select");
    if(event.shiftKey&&document.activeElement===focusable[0]){event.preventDefault();focusable.at(-1)?.focus();}
    else if(!event.shiftKey&&document.activeElement===focusable.at(-1)){event.preventDefault();focusable[0]?.focus();}
  }
});
let touch=null;
document.addEventListener("touchstart",event=>{
  const target=event.target;
  if(event.touches.length!==1||target.closest("input,textarea,select,.bubble,.chip-row")){touch=null;return;}
  const t=event.touches[0];
  touch={x:t.clientX,y:t.clientY,when:Date.now(),page:!!target.closest(".calendar")};
},{passive:true});
document.addEventListener("touchend",event=>{
  if(!touch)return;
  const dx=event.changedTouches[0].clientX-touch.x,dy=event.changedTouches[0].clientY-touch.y;
  if(!busy&&Date.now()-touch.when<750){
    if(touch.page&&Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.6&&!sheets.length){
      void perform(()=>route(dx>0?"week:-1":"week:1"));
    }
  }
  touch=null;
},{passive:true});
document.addEventListener("touchcancel",()=>{touch=null;});
function fitKeyboard(){
  const v=global.visualViewport;if(!v)return;
  const extra=Math.max(0,innerHeight-v.height-v.offsetTop);
  document.documentElement.style.setProperty("--keyboard",extra>90?extra+"px":"0px");
}
global.visualViewport?.addEventListener("resize",fitKeyboard);
global.visualViewport?.addEventListener("scroll",fitKeyboard);
let pulse=0;
function startPulse(){
  clearTimeout(pulse);
  if(document.hidden)return;
  updateLive();planPulse();
}
function planPulse(){
  clearTimeout(pulse);
  if(document.hidden)return;
  const status=started&&tab==="home"?current(state):null;
  const seconds=currentSheet()?.key==="widget"&&!!$(".wg-time")||currentSheet()?.key==="activity"&&!!$(".activity-time")||status?.seconds>0&&status.seconds<=60;
  const interval=seconds?1000:60000;
  pulse=setTimeout(startPulse,Math.max(30,interval-Date.now()%interval+12));
}
document.addEventListener("visibilitychange",startPulse);
function openDestination(value){
  if(value==="next"){
    const currentDay=current(state);
    navigate("lessons",!currentDay.lesson&&currentDay.next?currentDay.next.day:currentDay.today);
  }else if(Object.hasOwn(names,value))navigate(value,value==="lessons"?dayKey():null);
}
global.taktRoute=value=>{
  if(!ready){lastRoute=value;return;}
  if(!started||!["next","lessons","tasks"].includes(value))return;
  if($(".sheet form")||currentSheet()?.key==="review"){
    toast("Открыть "+(value==="tasks"?"задания":"уроки")+" и закрыть форму?","goRoute:"+value,"Открыть");return;
  }
  openDestination(value);
};
global.taktResume=lowPower=>{T.motion.setLowPower(!!lowPower);startPulse();if(started)void refreshSystem();};
async function init(){
  try{
    const result=await call("load");
    localLock=!!result.lock;widgetOK=!!result.widget;bellEnabled=!!result.bell;T.motion.setLowPower(result.lowPower);
    if(result.payload){state=T.restore(JSON.parse(result.payload));started=true;}
    fitKeyboard();render(true,true);ready=true;
    if(lastRoute||result.route)global.taktRoute(lastRoute||result.route);
    if(result.schoolReturn||awaitingSchool)planSchoolReturn();
    if(started)void refreshSystem();
    startPulse();
  }catch{
    ready=false;$("#nav").hidden=true;
    $("#main").innerHTML=`<section class="setup"><h1>Не удалось открыть дневник</h1>${lead("Сохранённые данные не изменены. Разблокируй iPhone и попробуй снова.")}
      <button type="button" class="wide primary" id="retry">Повторить</button>${btn("restoreFile","Восстановить из копии","refresh","secondary")}</section>`;
    $("#retry").onclick=()=>global.location.reload();
  }
}
void init();
})(globalThis);
