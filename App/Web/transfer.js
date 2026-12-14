/* Deliberately local. Neither screenshots nor school records are sent to a service. */
(function(global){
"use strict";
const T=global.Takt;
const {check,localDate,dayKey,minutes,hhmm,isDay,isTime,shift,weekday,week,norm,uid,conflict,cleanRow}=T;
const trim=s=>s.trim().replace(/^\s*\d{1,2}[).]\s+/,"").trim();
const clockPattern=/\b([0-2]?\d)[:.](\d\d)\s*(?:[-‐−‑–—→]|до|\s)\s*([0-2]?\d)[:.](\d\d)\b/i;
const datePattern=/^(\d\d?)[.\/](\d\d?)(?:[.\/](\d{2}|\d{4}))?(?:\s+|$)/;
const names=["понедельник","вторник","среда","четверг","пятница","суббота","воскресенье"];
const dayWord=new RegExp("^(?:"+[...names,...T.weekdays].join("|")+")\\.?[, ·:–-]+(?=\\d)","iu");
function withoutWeekday(line){
  return norm(line).replace(dayWord,"").replace(/(?:,\s*)?(?:\s+г\.?)?[,.:]$/u,"").trim();
}
function schoolDate(base,year,month,d){
  const suffix="-"+T.pad(month)+"-"+T.pad(d);
  if(year){
    const value=(year.length===2?"20"+year:year)+suffix;
    return isDay(value)?value:null;
  }
  const y=Number(base.slice(0,4));
  const candidates=[y,y-1,y+1].map(n=>n+suffix).filter(isDay);
  // A January schedule is commonly copied in December, and vice versa.
  return candidates.sort((a,b)=>Math.abs(T.diff(a,base))-Math.abs(T.diff(b,base)))[0]||null;
}
function parseDay(line,base,today=base){
  const words=withoutWeekday(line);
  if(T.isDay(words))return words;
  const idx=names.findIndex((a,i)=>a===words||T.weekdays[i].toLowerCase()===words);
  if(idx>=0)return shift(T.monday(base),idx);
  if(words==="сегодня")return today;
  if(words==="завтра")return shift(today,1);
  if(words==="вчера")return shift(today,-1);
  const match=words.match(/^(\d{1,2})\s+([а-я]{3,8})\.?(?:\s+(\d{4}))?$/u);
  if(match){
    const month=T.months.findIndex(m=>m.startsWith(match[2])||m==="мая"&&match[2]==="май");
    if(month>=0)return schoolDate(base,match[3],month+1,+match[1]);
  }
  const m=words.match(datePattern);
  if(m&&m[0].trim()===words)return schoolDate(base,m[3],+m[2],+m[1]);
  return null;
}
function datesFromText(s,day) {
  const match=s.match(/^(\d\d\d\d-\d\d-\d\d|\d\d?[./]\d\d?(?:[./](?:\d{4}|\d{2}))?)[\s;|]+(.+)$/);
  if(!match)return {line:s,day};
  let date=parseDay(match[1],day);
  check(date,"Проверь дату.");
  return {line:match[2],day:date};
}
function parseLesson(line,day,repeat) {
  const match=line.match(clockPattern);
  check(match,"Нужны время начала, конца и предмет.");
  const from=T.pad(+match[1])+":"+match[2],to=T.pad(+match[3])+":"+match[4];
  let title=trim(line.replace(match[0]," ")).replace(/^[ |;:–—-]+|[ |;:–—-]+$/g,"").replace(/\s+/g," ");
  const room=title.match(/(?:\s+(?:каб(?:инет)?\.?|ауд\.?|зал|к\.)\s*[:№#]?\s*|\s*[;|,]\s*|\s+\(?)(\d{1,4}[а-яa-z]?|спортзал|акт\.?\s*зал)\)?$/iu);
  if(room)title=title.slice(0,room.index).trim().replace(/[ |;:–—,-]+$/g,"");
  check(title&&/[a-zа-яё]/iu.test(title),"Не вижу предмет.");
  return cleanRow("lessons",{id:uid(),subject:title,day,repeat,from,to,room:room?.[1]||"",teacher:""});
}
const singleTime=/^\d{1,2}[:.]\d\d$/;
const justTime=s=>clockPattern.test(s)&&!/[\p{L}]/u.test(s.replace(clockPattern,""));
const numberLine=/^(?:урок\s*)?\d{1,2}(?:\s*урок)?[.)]?$/iu;
const classRoom=/^(?:каб(?:инет)?\.?|ауд(?:итория)?\.?)\s*[:№#]?\s*\d/iu;
const markPattern=/^[1-5](?:\s*[xх×*]\s*(?:10|[1-9]))?(?:[ ,;]+[1-5](?:\s*[xх×*]\s*(?:10|[1-9]))?)*$/iu;
function parseMarks(subject,values,day,note=""){
  check(/[\p{L}]/u.test(subject)&&markPattern.test(values),"Укажи предмет и оценки от 1 до 5.");
  const list=Array.from(values.matchAll(/([1-5])(?:\s*[xх×*]\s*(10|[1-9]))?/giu));
  check(list.length<=50,"Раздели оценки на несколько строк.");
  return list.map(pair=>cleanRow("grades",{id:uid(),subject,day,value:+pair[1],weight:+pair[2]||1,note}));
}
const assignmentLabel=/^(?:д[/. ]?з\.?|домашнее задание)(?=\s|[:–—-]|$)\s*[:–—-]?\s*/iu;
function lessonLines(lines,index,value,base){
  let i=index,line=value;
  const at=n=>lines[i+n]||"";
  const plain=s=>!/^\d{1,2}\s*урок$/iu.test(s)&&/[\p{L}]/u.test(s)&&!clockPattern.test(s)&&!parseDay(s,base)&&!classRoom.test(s);
  // Vision may place number, two times, title and room in separate observations.
  if(numberLine.test(line)&&(singleTime.test(at(1))||clockPattern.test(at(1))))line=lines[++i];
  line=line.replace(/^(?:урок\s*)?\d{1,2}(?:\s*урок)?[.)]?\s+(?=\d\d?[:.]\d\d)/iu,"");
  if(singleTime.test(line)){
    if(singleTime.test(at(1)))line+=" – "+lines[++i];
    else if(plain(at(1))&&singleTime.test(at(2))){
      const title=at(1);i+=2;line+=" – "+lines[i]+" "+title;
    }
  }
  if(justTime(line)&&plain(at(1)))line+=" "+lines[++i];
  else if(plain(line)){
    if(justTime(at(1)))line+=" "+lines[++i];
    else if(singleTime.test(at(1))&&singleTime.test(at(2)))line+=" "+lines[++i]+" – "+lines[++i];
  }
  if(clockPattern.test(line)&&classRoom.test(at(1)))line+=" "+lines[++i].replace(/^аудитория/iu,"каб.");
  return {line,index:i};
}
function parseText(text,kind,base,repeat="week",today=base){
  check(isDay(base),"Выбери дату.");
  check(["lessons","tasks","grades"].includes(kind),"Выбери тип записей.");
  check(typeof text==="string"&&text.length<=200000,"За один раз можно перенести до 200 000 символов.");
  const rows=[],issues=[];
  let context=base,brokenDate=false;
  const lines=text.replace(/\r\n?/g,"\n").split("\n").map(line=>line.replace(/[\u00A0\u202F]/g," ").trim()).filter(Boolean);
  check(lines.length<=1500,"За один раз можно перенести до 1500 строк.");
  for(let i=0;i<lines.length;i++){
    const first=i,raw=lines[i],next=lines[i+1]||"",after=lines[i+2]||"";
    const prefixed=/^\d\d?[./]\d\d?\s+\d\d?[:.]\d\d\s*[-‐−‑–—→]/.test(raw);
    const clock=kind==="lessons"&&!prefixed&&(raw.search(clockPattern)===0||singleTime.test(raw)&&(singleTime.test(next)||(singleTime.test(after)&&/[\p{L}]/u.test(next))));
    const label=!clock&&parseDay(raw,base,today);
    if(label){context=label;brokenDate=false;continue;}
    if(!clock&&/^(?:\d\d?[./]\d\d?(?:[./]\d{2,4})?|\d{4}-\d\d-\d\d|\d\d?\s+(?:янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек)[а-я]*\.?(?:\s+\d{4})?)$/iu.test(withoutWeekday(raw))){
      brokenDate=true;issues.push({line:raw,message:"Такой даты нет. Проверь заголовок."});continue;
    }
    try{
      check(raw.length<4300,"Раздели длинную запись на строки.");
      let {line,day}=clock?{line:raw,day:context}:datesFromText(raw,context);
      check(!brokenDate||raw!==line,"Проверь дату над записью.");
      if(kind==="lessons"){
        const record=lessonLines(lines,i,line,base);i=record.index;
        rows.push(parseLesson(record.line,day,repeat));
      }else if(kind==="tasks"){
        let m=line.match(/^(.{1,72}?)(?:\s*[:;|]\s*|\s+[-—–]\s+|\t+)(.+)$/);
        if(!m&&/^[\p{L}][\p{L}\d.,() \-]{0,71}:?$/u.test(line)&&next&&!parseDay(next,base)){
          const marked=assignmentLabel.test(next);
          if(marked||/^(?:№|§|упр\.|стр\.|прочитать |выучить |решить |подготовить |повторить |написать )/iu.test(next)||line.endsWith(":")){
            let text=next.replace(assignmentLabel,"");
            i++;
            if(marked&&!text&&after&&!parseDay(after,base))text=lines[++i];
            m=[null,line.replace(/:$/,""),text];
          }
        }
        check(m,"Раздели предмет и задание двоеточием.");
        rows.push(cleanRow(kind,{id:uid(),subject:trim(m[1]),day,text:m[2],done:false,star:false}));
      }else{
        if(/^[\p{L}][\p{L}.,() \-]{0,71}:?$/u.test(line)&&markPattern.test(next))line=line.replace(/:$/,"")+": "+lines[++i];
        const m=line.match(/^(.{1,72}?)(?:\s*[:;|]\s*|\s+[-—–]\s+|\s+)([1-5][0-9 ,;xх×*\s]*)$/iu);
        check(m&&/[\p{L}]/u.test(m[1])&&!/(?:\s\d+|:)\s*$/.test(m[1])&&markPattern.test(m[2]),"Укажи предмет и оценки от 1 до 5.");
        rows.push(...parseMarks(trim(m[1]),m[2],day));
      }
    }catch(error){issues.push({line:lines.slice(first,i+1).join(" "),message:error.message});}
    check(rows.length<=10000,"Больше 10 000 записей. Сократи объём текста.");
  }
  return {kind,rows,issues};
}
function calendarTime(field) {
  check(field,"В событии нет времени начала или конца.");
  const match=field.value.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(?:\d\d)?(Z?)$/);
  check(match,"Нужны события со временем.");
  const [,y,m,d,h,mi,z]=match;
  const day=y+"-"+m+"-"+d, time=h+":"+mi;
  check(isDay(day)&&isTime(time),"Проверь время события.");
  const zone=field.params.find(v=>v.startsWith("TZID="))?.slice(5).replace(/"/g,"");
  const instant=Date.UTC(+y,+m-1,+d,+h,+mi);
  if(!z&&!zone)return {day,time};
  let ms=instant;
  if(!z&&zone){
    try{
      const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
      for(let j=0;j<2;j++){
        const pieces=Object.fromEntries(fmt.formatToParts(ms).map(p=>[p.type,+p.value]));
        ms+=instant-Date.UTC(pieces.year,pieces.month-1,pieces.day,pieces.hour%24,pieces.minute);
      }
    }catch{throw new Error("Неизвестный часовой пояс календаря.");}
  }
  const local=new Date(ms);
  return {day:dayKey(local),time:T.pad(local.getHours())+":"+T.pad(local.getMinutes())};
}
const unescapeICS=s=>s.replace(/\\[nN]/g," ").replace(/\\([\\,;])/g,"$1").trim();
function parseICS(text,base=dayKey()){
  const rows=[],issues=[];
  const raw=text.replace(/\r\n/g,"\n").replace(/\n[ \t]/g,"");
  check(/BEGIN:VCALENDAR/i.test(raw),"Выбери файл iCalendar (.ics).");
  const events=[...raw.matchAll(/BEGIN:VEVENT\n([\s\S]*?)\nEND:VEVENT/gi)];
  check(events.length<=2500,"Календарь слишком большой.");
  for(const [,body] of events) {
    check(rows.length<=3000,"Больше 3000 уроков. Выбери меньший период.");
    const fields={};
    for (const line of body.split("\n")){
      const idx=line.indexOf(":");if(idx===-1)continue;
      const [prop,...params]=line.slice(0,idx).split(";");
      const key=prop.toUpperCase();
      if(["DTSTART","DTEND","SUMMARY","LOCATION","STATUS","RRULE","EXDATE","RECURRENCE-ID"].includes(key)){
        (fields[key]??=[]).push({params,value:line.slice(idx+1)});
      }
    }
    const val=k=>fields[k]?.[0]?.value||"";
    const subject=unescapeICS(val("SUMMARY"));
    if(val("STATUS")==="CANCELLED")continue;
    try{
      const start=calendarTime(fields.DTSTART?.[0]),end=calendarTime(fields.DTEND?.[0]);
      check(start.day===end.day,"Разные даты начала и окончания.");
      check(!val("RECURRENCE-ID"),"Изменённое событие. Проверь вручную.");
      const row={subject,day:start.day,from:start.time,to:end.time,room:unescapeICS(val("LOCATION")),repeat:"once",teacher:""};
      const skip=[];
      for (const field of fields.EXDATE||[]){
        for (const value of field.value.split(","))skip.push(calendarTime({...field,value}).day);
      }
      const add=day=>{if(!skip.includes(day))rows.push(cleanRow("lessons",{...row,id:uid(),day}));};
      if(!val("RRULE")) {add(start.day);continue;}
      // Expand bounded weekly events so they never bleed into a later term.
      const rule=Object.fromEntries(val("RRULE").split(";").map(v=>v.split("=")));
      check(rule.FREQ==="WEEKLY"&&Object.keys(rule).every(k=>["FREQ","INTERVAL","UNTIL","COUNT","BYDAY","WKST"].includes(k)),"Поддерживается еженедельный повтор.");
      const interval=Number(rule.INTERVAL||1);
      const codes=["MO","TU","WE","TH","FR","SA","SU"];
      const days=rule.BYDAY?rule.BYDAY.split(",").map(k=>codes.indexOf(k)):[weekday(start.day)];
      check(days.every(i=>i>=0)&&Number.isInteger(interval)&&interval>0&&interval<=52&&(!rule.WKST||rule.WKST==="MO"),"Неизвестные правила повтора.");
      const count=Number(rule.COUNT||10000);
      check(Number.isInteger(count)&&count>0,"Неизвестное число повторений.");
      let until=rule.UNTIL?.slice(0,8).replace(/^(\d{4})(\d\d)(\d\d)$/,"$1-$2-$3")||shift(base,365);
      check(isDay(until),"Некорректная дата окончания повторов.");
      if(!rule.UNTIL&&!rule.COUNT)issues.push({line:subject,message:"Бессрочный повтор ограничен ближайшим годом."});
      if(!rule.UNTIL&&rule.COUNT)until=shift(start.day,Math.min(count*7*interval,3660));
      check(T.diff(until,start.day)<=3660,"Период повторов превышает 10 лет.");
      let seen=0;
      for(let weekStart=T.monday(start.day);weekStart<=until&&seen<count;weekStart=shift(weekStart,7*interval)){
        for(const n of [...days].sort((a,b)=>a-b)){
          const day=shift(weekStart,n);
          if(day<start.day||day>until||seen>=count)continue;
          seen++;if(day>=shift(base,-365))add(day);
        }
      }
    }catch(error){issues.push({line:subject||"Событие",message:error.message});}
  }
  check(rows.length<=3000,"Больше 3000 уроков. Выбери меньший период.");
  return {kind:"lessons",rows,issues};
}
function preview(state,parsed) {
  const {kind}=parsed;
  const key=r=>JSON.stringify([norm(r.subject),kind==="lessons"&&r.repeat!=="once"?weekday(r.day):r.day,r.from,r.to,r.repeat,r.text,r.value,r.weight]);
  const remaining=new Map(T.group(state[kind],key).map(([k,rs])=>[k,rs.length]));
  const rows=[],issues=parsed.issues.slice();
  // Reviewing a year-long timetable compares one-off events only with the relevant date.
  const singles=new Map(),weekly=Array.from({length:7},()=>[]),allByWeekday=Array.from({length:7},()=>[]);
  function remember(row){
    const d=weekday(row.day);allByWeekday[d].push(row);
    if(row.repeat==="once"){
      if(!singles.has(row.day))singles.set(row.day,[]);
      singles.get(row.day).push(row);
    }else weekly[d].push(row);
  }
  if(kind==="lessons")state.lessons.forEach(remember);
  let duplicates=0;
  for (const row of parsed.rows) {
    let k=key(row);
    if((remaining.get(k)||0)>0){duplicates++;remaining.set(k,remaining.get(k)-1);continue;}
    if(kind==="lessons"){
      const w=weekday(row.day),lessons=row.repeat==="once"?weekly[w].concat(singles.get(row.day)||[]):allByWeekday[w];
      const hit=conflict({lessons,holidays:state.holidays},row);
      if(hit){issues.push({line:row.subject+" "+row.from,message:"Одновременно с «"+hit.subject+"»."});continue;}
    }
    rows.push(row);if(kind==="lessons")remember(row);
  }
  return {kind,rows,issues,duplicates};
}
function exportICS(state,base=dayKey()){
  const esc=s=>s.replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/[,;]/g,v=>"\\"+v);
  const dt=(day,time)=>day.replace(/-/g,"")+"T"+time.replace(":","")+"00";
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Takt//Diary 1//RU","CALSCALE:GREGORIAN"];
  for(let i=0;i<35;i++){
    const day=shift(base,i);
    for(const l of T.dayLessons(state,day)){
      lines.push("BEGIN:VEVENT","UID:"+l.id+"."+day+"@takt.local","DTSTAMP:"+stamp,"DTSTART:"+dt(day,l.from),"DTEND:"+dt(day,l.to),"SUMMARY:"+esc(l.subject),"LOCATION:"+esc(l.room),"END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(line=>{
    let part="",len=0;
    for(const ch of line){
      const cp=ch.codePointAt(0),size=cp<128?1:cp<2048?2:cp<65536?3:4;
      if(len+size>75){part+="\r\n ";len=1;}part+=ch;len+=size;
    }
    return part;
  }).join("\r\n")+"\r\n";
}
Object.assign(T,{parseDay,parseMarks,parseText,parseICS,preview,exportICS});
})(globalThis);
