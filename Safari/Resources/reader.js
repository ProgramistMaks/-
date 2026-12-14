/* Read rendered, labelled diary records only. No account or transport code. */
(function(root){
"use strict";
const tidy=s=>String(s||"").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu,"").replace(/\s+/gu," ").trim();
const fold=s=>tidy(s).toLowerCase().replace(/ё/g,"е");
const pad=v=>String(v).padStart(2,"0");
const monthNames="января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
const dayNames="воскресенье понедельник вторник среда четверг пятница суббота".split(" ");
const shortDays="вс пн вт ср чт пт сб".split(" ");
function ordinal(text){
  const n=tidy(text).match(/^(?:№\s*)?([1-9]|1[0-5])(?:\.|[-‑]й)?(?:\s*урок)?$/iu);
  return n?+n[1]:0;
}
const timeRange=/(?:^|\s|\()([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:[-‐−‑–—→]|до)\s*|\s+)([01]?\d|2[0-3])[:.]([0-5]\d)(?=$|\s|\))/iu;
const headings="h1,h2,h3,h4,h5,h6,[role=heading],.day-title,.diary-day-header,.day-header,.date-header,.lesson-date,.diary-date,time";
const dayLabels=/^(?:дневник|расписание|расписание уроков|домашние задания|оценки|успеваемость|дата)(?:\s+на)?[,: ]+/iu;
const empty=/^(?:|—|–|-|нет|не задано|без задания|не выставлена|отсутствует|нет домашнего задания|не задано домашнее задание|нет задания)$/iu;
const disallowed=/https?:\/\/|www\.|[\w.-]+@[\w.-]+|парол[ьяе]|код подтверждения|одноразовый код|госуслуг|авторизаци|войти в|[\u0000-\u0008\u000B-\u001F]/iu;
const safe=(v,n)=>v.length>0&&v.length<=n&&!disallowed.test(v);
const denied="script,style,noscript,template,form input,input,textarea,select,option,button[type=submit],nav,footer,aside,[role=navigation],[role=dialog],[role=menu],dialog,iframe,canvas,svg,[contenteditable]:not([contenteditable=false]),[inert],[hidden],[aria-hidden=true]";
const columnRules=[
 ["day",/^(?:дата(?: урока| занятия| проведения| получения оценки)?|день(?: недели)?)$/u],
 ["number",/^(?:№(?: п\/п| урока| занятия)?|номер(?: урока)?|урок)$/u],
 ["subject",/^(?:(?:учебный )?предмет(?:ы| и учитель| и кабинет| и тема урока| класс| и группа|, кабинет|, учитель)?|наименование (?:учебного )?предмета|название предмета|учебная дисциплина|дисциплина|занятие)$/u],
 ["time",/^(?:время(?: урока| занятия| проведения| проведения урока| звонков)?|звонки|начало и конец)$/u],
 ["from",/^начало(?: урока)?$/u],["to",/^(?:окончание|конец)(?: урока)?$/u],
 ["room",/^(?:каб(?:инет)?|ауд(?:итория)?|№ кабинета|каб №|кабинет №)$/u],
 ["task",/^(?:д\s*\/?\s*з|задано|на дом|домашн(?:ее|ие) задани[ея](?: к уроку)?|дом задани[ея]|задани[ея](?: на дом| к уроку)?|текст задания)$/u],
 ["due",/^(?:срок(?: сдачи| выполнения)?|к дате|задано на|выполнить до|сдать до)$/u],
 ["grade",/^(?:отметк[аи]|оценк[аи]|балл|оценка за урок)$/u],
 ["weight",/^вес(?: оценки)?$/u],["note",/^(?:вид работы|тип работы|за что|тема работы|вид задания)$/u]
];
const column=s=>columnRules.find(([,re])=>re.test(fold(s).replace(/[.:]/gu,"")))?.[0]||"";
function localToday(){
  // School dates are civil dates in Volgograd, irrespective of the device zone.
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Volgograd",day:"2-digit",month:"2-digit",year:"numeric"}).formatToParts(new Date());
  const field=t=>parts.find(p=>p.type===t).value;
  return [field("year"),field("month"),field("day")].join("-");
}
function dateKey(input,today){
  let s=fold(input).replace(dayLabels,"").replace(/\s*\((?:сегодня|вчера|завтра)\)$/iu,"").replace(/(?:,\s*)?\s*г\.?$/u,"");
  if(s==="сегодня")return today;
  if(s==="вчера"||s==="завтра")return new Date(Date.parse(today)+(s==="вчера"?-1:1)*86400000).toISOString().slice(0,10);
  let weekday=-1;
  for(let i=0;i<7;i++){
    const re=new RegExp("^(?:"+dayNames[i]+"|"+shortDays[i]+")[., :]+|[ ,·(]+(?:"+dayNames[i]+"|"+shortDays[i]+")[.)]*$","u");
    if(re.test(s)){weekday=i;s=s.replace(re,"").trim();break;}
  }
  s=s.replace(/^(сегодня|вчера|завтра)[ ,·:]+/u,"").replace(/\s*г\.?$/u,"").replace(/^\((.+)\)$/,"$1");
  let parts=s.match(/^(\d{4})-(\d\d)-(\d\d)$/u);
  let y,m,d;
  if(parts){[,y,m,d]=parts;}
  else if((parts=s.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?$/u))){
    [,d,m,y]=parts;
  }else if((parts=s.match(/^(\d{1,2}) ([а-я]{3,9})\.?(?:,? (\d{4}))?$/u))){
    d=parts[1];m=monthNames.findIndex(name=>name===parts[2]||name.slice(0,3)===parts[2]||(parts[2]==="сент"&&name==="сентября"))+1;y=parts[3];
  }else return "";
  const year=+today.slice(0,4);
  const years=y?[+y+(y.length===2?2000:0)]:[year-1,year,year+1];
  for(const a of years){
    if(a<2000||a>year+1)continue;
    const instant=new Date(Date.UTC(a,+m-1,+d));
    if(+d!==instant.getUTCDate()||+m!==instant.getUTCMonth()+1||(weekday!==-1&&weekday!==instant.getUTCDay()))continue;
    if(!y&&Math.abs(instant.getTime()-Date.parse(today))>150*86400000)continue;
    return a+"-"+pad(m)+"-"+pad(d);
  }
  return "";
}
function marks(value,weight){
  const v=fold(value).replace(/^(?:оценк[аи]|отметк[аи])\s*:?\s*/u,"");
  if(!v||empty.test(v))return [];
  if(weight&&!/^(?:[1-9]|10)$/.test(weight))return null;
  const items=v.replace(/([1-5])\s*\((?:вес\s*[:=]?\s*)?(10|[1-9])\)/gu,"$1×$2").replace(/\s*[xх×*]\s*/gu,"×").split(/[\s,;/]+/u);
  if(items.length>6||weight&&items.length!==1)return null;
  const result=[];
  for(const text of items){
    const m=text.match(/^([1-5])(?:×([1-9]|10))?$/u);
    if(!m||(weight&&m[2]&&weight!==m[2]))return null;
    result.push({value:+m[1],weight:+(m[2]||weight||1)});
  }
  return result;
}
function isSite(url){
  try{
    const u=new URL(url);
    return u.origin==="https://sgo.volganet.ru"&&!u.username&&!u.password&&
      !/(?:login|logon|logout|sign[-_]?in|auth|oauth|sso|esia|password|account|callback|redirect|register|recover|token|consent|challenge|profile|settings)/iu.test(u.pathname+u.hash.split("?")[0]);
  }catch{return false;}
}
const canRead=(doc,url)=>isSite(url)&&doc.visibilityState==="visible"&&
 !doc.querySelector('input[type="password"],input[autocomplete~="username"],input[autocomplete~="one-time-code"],input[autocomplete~="current-password"],[role="dialog"][aria-modal="true"]:not([hidden])');
function environment(doc){
  const cache=new WeakMap();
  function shown(el){
    if(!el)return false;
    if(cache.has(el))return cache.get(el);
    const style=doc.defaultView.getComputedStyle(el);
    const result=!el.matches(denied)&&style.display!=="none"&&style.visibility!=="hidden"&&style.visibility!=="collapse"&&
      style.contentVisibility!=="hidden"&&Number(style.opacity)>0&&(!el.parentElement||shown(el.parentElement));
    cache.set(el,result);return result;
  }
  const visible=el=>!!el&&shown(el)&&el.getClientRects().length!==0;
  // Never serialize the page or collect form values, URLs, image data or markup.
  function lines(el,max=500){
    if(!visible(el))return [];
    let text="",nodes=0;
    function walk(node){
      if(++nodes>512||text.length>max*3)return;
      if(node.nodeType===3){text+=node.nodeValue;return;}
      if(node.nodeType!==1||!shown(node))return;
      if(node.tagName==="BR"){text+="\n";return;}
      const block=/^(?:P|DIV|LI|TR|H[1-6]|SECTION|ARTICLE|DT|DD)$/.test(node.tagName);
      if(block)text+="\n";
      for(const child of node.childNodes)walk(child);
      if(block)text+="\n";
    }
    walk(el);
    if(nodes>512||text.length>max*3)return [];
    const result=text.split(/\n/).map(tidy).filter(Boolean);
    return result.join(" ").length<=max?result:[];
  }
  const read=(el,max)=>lines(el,max).join(" ");
  function dateAbove(el,today){
    for(let node=el,level=0;node&&level<5;node=node.parentElement,level++){
      let p=node.previousElementSibling;
      for(let i=0;p&&i<18;i++,p=p.previousElementSibling){
        if(!visible(p))continue;
        if(p.matches("table, [role=table], [role=grid]"))break;
        const h=p.matches(headings)?p:p.querySelector(headings);
        if(h){
          const value=read(h,90);
          const day=dateKey(value,today);
          if(day)return day;
          if(/\d[./-]\d|\d+\s+[а-я]{3}/iu.test(value))return "";
        }else if(p.childElementCount<=2){
          const day=dateKey(read(p,60),today);
          if(day)return day;
        }
      }
    }
    return "";
  }
  return {visible,lines,read,dateAbove};
}
// Some schedules use one date per column, with times down the side.
// Read a matrix only with explicit column dates and an unambiguous row label.
function parseGrid(body,today,env,accept,miss,context){
  const {visible,read,lines}=env;
  const cells=tr=>Array.from(tr.cells||tr.querySelectorAll('[role=gridcell],[role=columnheader],[role=cell],[role=rowheader]'));
  let axis=null;
  for(const tr of body){
    if(!visible(tr))continue;
    const cs=cells(tr);
    if(cs.length<3||cs.length>40)continue;
    const labels=cs.map(c=>read(c,80)),keys=labels.map(column);
    const subject=keys.indexOf("subject"),time=keys.indexOf("time"),number=keys.indexOf("number");
    if((time>=0||number>=0||subject>=0)&&labels.length>=3){
      const days=labels.map(v=>dateKey(v,today));
      const dates=days.filter(Boolean);
      if(dates.length>=2&&new Set(dates).size===dates.length){
        if(subject>=0&&time<0&&context.marks)axis={type:"grades",days,subject};
        else if(subject<0&&(time>=0||number>=0)&&context.schedule)axis={type:"lessons",days,time,number};
        if(axis)continue;
      }
    }
    if(!axis||cs.length!==axis.days.length||cs.some(c=>c.colSpan>1||c.rowSpan>1))continue;
    for(const [i,day] of axis.days.entries()){
      if(!day||!visible(cs[i]))continue;
      const fragments=lines(cs[i],290);
      if(!fragments.length||empty.test(fragments.join(" ")))continue;
      if(axis.type==="grades"){
        const grade=fragments.join(" ");
        if(marks(grade)?.length)accept({subject:read(cs[axis.subject],72),grade},day);
        else miss();
      }else{
        const period=read(cs[axis.time],60)||read(cs[axis.number],60);
        const timing=period.match(timeRange)?.[0]||fragments.find(f=>timeRange.test(f));
        const n=read(cs[axis.number],10);
        const slot=context.bells.get(String(ordinal(n)));
        if(!timing&&!slot&&!ordinal(n)){miss();continue;}
        const title=read(cs[i].querySelector(".subject-name,.lesson-name,.lesson-subject,.subject"),72)||
          fragments.find(v=>!timeRange.test(v)&&!/^(?:каб|ауд\.|учитель[: ])/iu.test(v));
        const room=fragments.find(v=>/^(?:каб(?:инет)?\.?|ауд\.)\s*[:№]?\s*[\p{L}\d.-]+$/iu.test(v))||"";
        if(title)accept({subject:title,time:timing||slot,room,number:n},day);
      }
    }
  }
  return !!axis;
}
// Optional, same-page bell schedule. Ambiguous shifts are never guessed.
function readBells(tables,env){
  const {visible,read}=env;
  const result=new Map();
  for(const table of tables){
    if(!visible(table)||!table.rows||table.rows.length>25)continue;
    const caption=read(table.caption,80)||read(table.previousElementSibling,80);
    if(!/^(?:расписание звонков|звонки)(?:$|[ (])/iu.test(caption))continue;
    let labels=null;
    for(const tr of table.rows){
      if(!visible(tr))continue;
      const cs=Array.from(tr.cells).map(c=>read(c,52));
      if(!labels){
        const headers=cs.map(column);
        if(headers.includes("number")&&(headers.includes("time")||headers.includes("from")&&headers.includes("to")))labels=headers;
        continue;
      }
      const n=String(ordinal(cs[labels.indexOf("number")]));
      const time=cs[labels.indexOf("time")]||[cs[labels.indexOf("from")],cs[labels.indexOf("to")]].join("–");
      if(!/^(?:[1-9]|1[0-5])$/.test(n)||!timeRange.test(time))continue;
      if(result.has(n)&&result.get(n)!==time)return new Map();
      result.set(n,time);
    }
  }
  return result;
}
function parseTable(table,today,env,accept,miss,context){
  const {visible,read,dateAbove,lines}=env;
  if(!visible(table))return;
  const body=table.matches("table")?Array.from(table.rows):Array.from(table.querySelectorAll("[role=row]"));
  if(body.length>500)return;
  if((context.schedule||context.marks)&&parseGrid(body,today,env,accept,miss,context))return;
  let cols=[],day=dateKey(read(table.caption,80),today)||dateAbove(table,today),spans=new Map();
  for(const tr of body){
    if(!visible(tr)||tr.closest("table,[role=table],[role=grid]")!==table)continue;
    const cells=Array.from(tr.cells||tr.querySelectorAll('[role=gridcell],[role=columnheader],[role=cell],[role=rowheader]'));
    if(!cells.length||cells.length>40)continue;
    if(cells.length===1){
      day=dateKey(read(cells[0],90),today)||"";
      spans.clear();
      continue;
    }
    const header=cells.map(c=>column(read(c,60)));
    if(header.includes("subject")&&header.some(k=>["task","grade","time","from","number"].includes(k))){
      cols=header;spans.clear();
      if(new Set(cols.filter(Boolean)).size!==cols.filter(Boolean).length)cols=[];
      continue;
    }
    if(!cols.length)continue;
    const values={};
    const row=[];
    for(const [i,entry] of spans){
      row[i]=entry.cell;
      if(--entry.left===0)spans.delete(i);
    }
    let i=0;
    for(const cell of cells){
      while(row[i])i++;
      if(cell.colSpan>1){i+=cell.colSpan;continue;}
      row[i]=cell;
      if(cell.rowSpan>1)spans.set(i,{cell,left:cell.rowSpan-1});
      i++;
    }
    if(row.length!==cols.length){miss();continue;}
    for(const [index,key] of cols.entries()){
      if(!key||!row[index])continue;
      const cell=row[index];
      if(key==="subject"){
        const title=cell.querySelector(".subject-name,.lesson-name,.discipline-name");
        const parts=lines(cell,320);
        values.subject=read(title,72)||parts[0]||"";
        values.room=parts.find(v=>/^(?:каб(?:инет)?\.?|ауд\.)\s*[:№]?\s*[\p{L}\d.-]+$/iu.test(v))||"";
        values.extraTime=parts.find(v=>timeRange.test(v))||"";
      }else if(key==="grade"){
        const individual=Array.from(cell.querySelectorAll(".mark,.grade,.grade-value,.mark-value")).filter(visible)
          .filter(v=>!v.querySelector(".mark,.grade,.grade-value,.mark-value"));
        values.grade=individual.length?individual.map(v=>read(v,20)).join(" "):read(cell,100);
      }else values[key]=read(cell,key==="task"?4000:key==="note"?500:100);
    }
    if(cols.includes("day"))day=dateKey(values.day,today);
    if(!values.time&&!values.from&&!values.extraTime&&context.bells.has(String(ordinal(values.number))))values.time=context.bells.get(String(ordinal(values.number)));
    if(values.subject)accept(values,day);
  }
}
function parseCard(card,today,env,accept){
  const {visible,read,dateAbove,lines}=env;
  if(!visible(card)||card.closest("table,[role=table],[role=grid]"))return;
  const take=(s,n)=>read(Array.from(card.querySelectorAll(s)).find(visible),n);
  const values={
    subject:take(".subject,.subject-name,.lesson-subject,.lesson-title,.lesson-name,.discipline-name,h3,h4,[role=heading]",72),
    number:take(".lesson-number,.lesson-no,.period-number",18),
    time:take(".lesson-time,.time-range,.time,.period",90),
    room:take(".room,.lesson-room,.cabinet,.classroom",48),
    day:take(".date,.lesson-date,.day-title,time",70),
    task:take(".homework,.homework-text,.assignment-text,.home-task",4000),
    grade:take(".grade-value,.mark-value,.lesson-grade,.mark,.grade",60)
  };
  // Stacked mobile views often replace the grid with visible term/value pairs.
  for(const label of card.querySelectorAll("dt,.field-label,.lesson-label")){
    const key=column(read(label,40)),value=label.nextElementSibling;
    if(!key||!value||!value.matches("dd,.field-value,.lesson-value"))continue;
    const text=read(value,key==="task"?4000:key==="note"?500:100);
    if(text)values[key]=text;
  }
  for(const line of lines(card,5500)){
    const pair=line.match(/^([^:]{1,28}):\s*(.+)$/u);
    if(pair&&column(pair[1]))values[column(pair[1])]=pair[2];
    if(!values.time&&timeRange.test(line)&&line.match(timeRange)[0].trim()===line)values.time=line;
    if(!values.day&&dateKey(line,today))values.day=line;
  }
  if(!values.subject||!values.time&&!values.grade&&!values.task&&!ordinal(values.number))return;
  accept(values,values.day?dateKey(values.day,today):dateAbove(card,today));
}
async function hash(fields){
  const bytes=new TextEncoder().encode(JSON.stringify(fields));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}
async function scan(doc,url,today=localToday()){
  if(!canRead(doc,url))return null;
  const env=environment(doc),rows=[],occurrences=new Map();
  const address=new URL(url);
  const diaryRoute=/(?:diary|studentdiary|schedule|homework|grades|marks|timetable|studentjournal)/i.test(address.pathname+address.hash.split("?")[0]);
  const diaryTitle=/^(?:(?:электронный|школьный) )?(?:дневник|расписание|домашние задания|успеваемость|(?:текущие )?(?:оценки|отметки))(?:$|[ .,:·—–-])/iu;
  const hasHeading=()=>Array.from(doc.querySelectorAll("main h1,h1,h2,[role=heading],.page-title,.page-header,caption")).slice(0,24).some(h=>diaryTitle.test(env.read(h,120)));
  if(!diaryRoute&&!hasHeading())return null;
  let missed=0,recognised=false,missingDay=false;
  const miss=()=>{missed++;};
  function add(kind,row){
    if(rows.length>=420){miss();return;}
    const base=[row.day,kind==="lessons"?(row.from||"period-"+row.period):fold(row.subject),kind];
    // A replacement in the same time slot supersedes that lesson. Separate
    // marks for the same subject retain their multiplicity within the day.
    const key=JSON.stringify(base);
    const index=occurrences.get(key)||0;
    occurrences.set(key,index+1);
    rows.push({kind,row,source:[...base,index]});
  }
  function accept(v,day){
    recognised=true;
    if(!day)missingDay=true;
    const subject=tidy(v.subject).replace(/^\d{1,2}[.)]\s+/u,"").replace(/^предмет\s*:\s*/iu,"");
    if(!day||!safe(subject,72)||!/\p{L}/u.test(subject)||/^(?:итого|средний балл|всего|предмет|перемена|замена|уроки|обед|отмена|задание|отмен[её]н)/iu.test(subject)){
      miss();return;
    }
    const period=v.time||(v.from&&v.to?(v.from+"–"+v.to):"")||v.extraTime||v.number||"";
    const times=period.match(timeRange),number=ordinal(v.number);
    const room=tidy(v.room).replace(/^(?:каб(?:инет)?\.?|ауд(?:итория)?\.?)\s*[:№#]?\s*/iu,"");
    const lesson={subject,day,room:safe(room,48)&&!empty.test(room)?room:""};
    if(number)lesson.period=number;
    if(times){
      const from=pad(times[1])+":"+times[2],to=pad(times[3])+":"+times[4];
      if(from<to)add("lessons",{...lesson,from,to});
      else miss();
    }else if(number&&!v.from&&!v.to&&(!v.time||empty.test(v.time)))add("lessons",lesson);
    else if(v.time||v.from||v.number)miss();
    const text=tidy(v.task).replace(/^(?:д[/. ]?з\.?|домашнее задание|задание на дом)\s*:\s*/iu,"");
    if(!empty.test(text)){
      const due=v.due?dateKey(v.due,today):day;
      if(safe(text,4000)&&due&&!/[.…]{3}$|…$/u.test(text))add("tasks",{subject,day:due,text});
      else miss();
    }
    const grade=tidy(v.grade);
    if(!empty.test(grade)){
      const items=marks(grade,tidy(v.weight)),note=tidy(v.note);
      if(items&&day<=today)for(const m of items)add("grades",{day,subject,...m,note:safe(note,500)?note:""});
      else miss();
    }
  }
  // Restrict extraction to tables with a diary header and explicitly grouped cards.
  const tables=doc.querySelectorAll("table,[role=table],[role=grid]");
  if(tables.length>80)return null;
  const labelsOnPage=Array.from(doc.querySelectorAll("h1,h2,.page-title,caption")).slice(0,20).map(h=>env.read(h,85));
  const context={
    bells:readBells(tables,env),
    schedule:/(?:schedule|timetable)/i.test(address.pathname)||labelsOnPage.some(t=>/^расписание(?:$|[ ,:])/iu.test(t)),
    marks:/(?:marks|grades)/i.test(address.pathname)||labelsOnPage.some(t=>/^(?:оценки|успеваемость|текущие (?:отметки|оценки))(?:$|[ ,:])/iu.test(t))
  };
  for(const table of tables)parseTable(table,today,env,accept,miss,context);
  const cardPattern="article,dl,.lesson,.lesson-card,.diary-lesson,.diary-entry,.schedule-item,.homework-card,.grade-card,li.lesson-item,[role=listitem]";
  const cards=doc.querySelectorAll(cardPattern);
  if(cards.length<=500)for(const card of cards)if(!card.querySelector(cardPattern))parseCard(card,today,env,accept);
  if(!recognised)return {status:"layout",changes:[],missed:Math.min(missed,999),learner:""};
  // A rendered, explicitly labelled learner is only used to prevent mixing
  // two diaries. No name or page address is sent to the extension handler.
  const labels=new Set();
  for(const el of doc.querySelectorAll(".student-name,.current-student,.learner-name,.selected-student,[aria-label='Ученик'],[aria-label='Учащийся'],[aria-label='Обучающийся']")){
    const label=fold(env.read(el,120)).replace(/^(?:ученик|учащийся|обучающийся)\s*:\s*/u,"");
    if(safe(label,120)&&/\p{L}/u.test(label))labels.add(label);
  }
  if(labels.size>1)return {status:"multiple",changes:[],missed:0,learner:""};
  const learner=labels.size?await hash(["learner",...labels]):"";
  const changes=[];
  for(let i=0;i<rows.length;i+=24){
    const part=await Promise.all(rows.slice(i,i+24).map(async({kind,row,source})=>({kind,row,key:await hash(source)})));
    changes.push(...part);
  }
  return {learner,changes,missed:Math.min(missed,999),status:changes.length?"ready":missingDay?"undated":"unreadable"};
}
const api=Object.freeze({scan,isSite,canRead,dateKey,marks,localToday});
if(typeof module!=="undefined")module.exports=api;
else root.TaktReader=api;
})(globalThis);
