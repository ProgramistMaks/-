/* A local, explicit import of text or tables selected by the student.
   A page is untrusted data. No document scripts, URLs or formulas are run. */
(function(global){
"use strict";
const T=global.Takt;
const {check,cleanRow,uid,isDay,dayKey,parseDay,norm,weekday}=T;
const kinds=["lessons","tasks","grades"];
const empty=/^(?:[—–-]+|нет|не задано|без (?:д\/?з|домашнего задания)|отсутствует|не выставлена)$/iu;
const gradeLabel=/^(?:отметк[аи]|оценк[аи]|балл)\s*(?:[:·–—-]\s*|\s+|$)/iu;
const taskLabel=/^(?:задание(?=\s*[:·–—-]|$)|домашн(?:ее|ие)\s+задани[ея]|задано|на дом|д[/. ]?з\.?)(?:\s*[:·–—-]\s*|\s+|$)/iu;
const roomLabel=/^(?:каб(?:инет)?\.?|ауд(?:итория)?\.?)\s*[:№#]?\s*([\p{L}\d.-][\p{L}\d .-]{0,46})$/iu;
const range=/\b([0-2]?\d)[:.](\d\d)\s*(?:[-‐−‑–—→]|до|\s)\s*([0-2]?\d)[:.](\d\d)\b/iu;
const isTimeLine=s=>/^\d\d?[:.]\d\d$/.test(s);
const weekdayStart=/^(?:пн|вт|ср|чт|пт|сб|вс|понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)[,. ]+\s*/iu;
const looksDate=s=>/^(?:\d\d?[./]\d\d?(?:[./]\d{2,4})?|\d{4}-\d\d-\d\d|\d\d?\s+(?:янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек)[а-я]*\.?(?:\s+\d{4})?)$/iu.test(s.replace(weekdayStart,""));
const noise=/^(?:расписание|дневник|оценки за день|госуслуги(?: моя школа)?|моя школа|сетевой город(?:\. образование)?\.?|расписание (?:на день|уроков)|успеваемость|учёба|учеба|главная|профиль|меню|ещё|еще|назад|подробнее|готово|показать все|свернуть|перемена(?:\s*·?\s*\d+\s*мин\.?)?)$/iu;
// Account chrome, date strips and class statistics are never school records.
const newPage=/^—\s*(?:снимок(?:\s+\d+)?|следующий документ)\s*—$/iu;
const attachment=/^(?:материалы от учителя|образовательный контент|статистика по классу|после школы|новое событие|вложения)(?:\s+закрыть)?$/iu;
const detailDate=/^(?:оценка\s+)?получена\s+|^на\s+(?=(?:завтра|сегодня|вчера)(?:[, ]|$)|\d)/iu;
const workType=/^(?:(?:контрольная|практическая|лабораторная|самостоятельная|диагностическая|домашняя|классная|проверочная|письменная|итоговая|тестовая) работа|работа на уроке|тест|ответ на уроке|устный ответ|диктант|сочинение|проект|диктант с заданием|зач[ёе]т|изложение|опрос|реферат|домашнее задание|ответ у доски|доклад)$/iu;
const placeOnly=/^(?:спортзал|спортивный зал|актовый зал|стадион|бассейн|библиотека|мастерская)$/iu;
const stripCell=/^(?:[0-3]?\d(?:\s+|$))?(?:пн|вт|ср|чт|пт|сб|вс)$/iu;
const stripDigit=/^(?:[1-9]|[12]\d|3[01])$/;
const controls=/^(?:сейчас|закрыть|перемена[ ,·]+сейчас|все уроки|новое событие|расписание на сегодня|расписание на завтра|домашние задания|оценки|уже сделано|на неделю|на день|выполнено|не выполнено|отметить выполненным|(?:[1-9]|[12]\d|3[01])(?:\s+(?:[1-9]|[12]\d|3[01])){2,6}|(?:пн|вт|ср|чт|пт|сб|вс)(?:\s+(?:пн|вт|ср|чт|пт|сб|вс)){2,6})$/iu;
const noSubject=s=>controls.test(s)||newPage.test(s)||attachment.test(s)||placeOnly.test(s)||detailDate.test(s)||!s||s.length>72||!/[\p{L}]/u.test(s)||isTimeLine(s)||range.test(s)||taskLabel.test(s)||gradeLabel.test(s)||noise.test(s)||roomLabel.test(s)||/^(?:https?:|[-+=@#]|телефон|пароль|код подтверждения|отправитель|учитель[: ])/iu.test(s);
const clean=s=>s.replace(/[\u00A0\u202F]/g," ").replace(/[\u200B\u200E\u200F]/g,"").trim();
const columns=[
 ["day",/^(?:дата(?: урока)?|день)$/],["subject",/^(?:предмет|учебный предмет|дисциплина|название предмета|предмет и учитель)$/],
 ["time",/^(?:время(?: урока)?|звонки|время проведения)$/],["from",/^(?:с|начало(?: урока)?)$/],["to",/^(?:по|конец(?: урока)?|окончание(?: урока)?)$/],
 ["room",/^(?:каб(?:инет)?|ауд(?:итория)?|№ кабинета|каб №)$/],
 ["task",/^(?:д\/?з|задано|на дом|домашн(?:ее|ие) задани[ея]|текст задания)$/],
 ["note",/^(?:вид работы|тип работы|за что|тема работы)$/],["grade",/^(?:отметк[аи]|оценк[аи]|балл)$/],["weight",/^(?:вес(?: оценки)?)$/],["due",/^(?:срок(?: сдачи)?|к дате|задано на|выполнить до)$/]
];
function fields(line,separator){
  const cells=[];
  let word="",quoted=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'&&(quoted||!word.trim())){
      if(quoted&&line[i+1]==='"'){word+='"';i++;}else quoted=!quoted;
    }else if(!quoted&&c===separator){cells.push(clean(word));word="";}
    else word+=c;
  }
  check(!quoted,"Не закрыты кавычки в строке. Проверь текст из таблицы.");
  cells.push(clean(word));
  return cells;
}
function header(line){
  if(!/предмет|дисциплина/iu.test(line))return null;
  for(const sep of ["\t",";","|",","]){
    if(!line.includes(sep))continue;
    const cols=fields(line,sep).map(c=>{
      const v=norm(c).replace(/[.:]/g,"").replace(/\s+/g," ");
      return columns.find(([k,re])=>re.test(v))?.[0]||"";
    });
    if(cols.includes("subject")&&cols.some(c=>["grade","task","time","from"].includes(c)))return {sep,cols};
  }
  return null;
}
function splitCells(line,table){
  const values=fields(line,table.sep);
  check(values.length===table.cols.length,"Столбцы не совпадают с заголовком таблицы.");
  const row={};
  table.cols.forEach((key,i)=>{if(key)row[key]=values[i];});
  return row;
}
const normalizeDate=(s,base,today)=>{
  const d=clean(s).replace(detailDate,"").replace(/^(?:дата\s*:\s*|(?:сегодня|вчера|завтра)[ ,·]+(?=\d))/iu,"");
  return parseDay(d,base,today)||parseDay(d.replace(/[, ]+(?:пн|вт|ср|чт|пт|сб|вс|понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)$/iu,""),base,today);
};
// Never turn authentication screens into editable study notes.
function looksLikeSignIn(value){
  const text=String(value||"").replace(/[\u00a0\u202f]/g," ").replace(/[\t ]+/g," ");
  return /(?:^|\n)\s*(?:(?:введите|укажите|подтвердите)\s+(?:одноразовый\s+)?(?:код(?:\s+(?:из|для|подтверждения|доступа|входа)|\s*$)|пароль|логин)|пароль(?:\s*[:•*]|\s*$)|(?:код (?:подтверждения|для входа|из (?:смс|sms))|одноразовый (?:пароль|код)|восстановить пароль|забыли пароль|подтвердите вход|придумайте пароль|вход в госуслуги|паспортные данные|снилс(?:\s|:|$)))/imu.test(text)||
    /https?:\/\/esia\.gosuslugi\.ru\//i.test(text);
}
function build(state,text,base,today=dayKey()){
  check(isDay(base)&&isDay(today),"Укажи день в расписании.");
  check(typeof text==="string"&&text.trim()&&text.length<=200000,"Вставь текст дневника до 200 000 символов.");
  const lines=text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").split("\n").map(v=>v.replace(/^[ \u00a0]+|[ \u00a0]+$/gu,"")).filter(v=>v.trim().length);
  check(lines.length<=1500,"Выбери не больше 1500 строк.");
  const buckets={lessons:[],tasks:[],grades:[]},issues=[];
  const days=new Map(),slots=new Map(),tasks=new Set(),marks=new Map();
  const issue=(line,message)=>issues.push({line:line.slice(0,240),message});
  let duplicates=0,day=base,table=null,card=null,skip=false,markDetail=false;
  function accept(r,label){
    const subject=clean(r.subject||"");
    const date=r.day||day;
    if(!isDay(date)){issue(label,"Уточни дату перед записью.");return;}
    if(noSubject(subject)||looksDate(subject)){
      issue(label,"Не удалось определить предмет.");return;
    }
    const time=clean(r.time||(r.from||r.to?[r.from,r.to].join("–"):""));
    const room=clean(r.room||"").replace(/^(?:каб(?:инет)?\.?|ауд(?:итория)?\.?)\s*[:№#]?\s*/iu,"");
    const task=clean(r.task||"").replace(taskLabel,"");
    const grade=clean(r.grade||"").replace(gradeLabel,"");
    const name=norm(subject);
    if(time&&!empty.test(time)){
      try{
        const m=time.match(range);
        check(m&&m[0]===time,"Проверь время урока.");
        const from=T.pad(+m[1])+":"+m[2],to=T.pad(+m[3])+":"+m[4];
        if(!days.has(date))days.set(date,T.dayLessons(state,date));
        const key=JSON.stringify([date,name,from,to]);
        const pending=slots.get(key);
        const same=pending||days.get(date).find(x=>x.from===from&&x.to===to&&norm(x.subject)===name);
        if(same){
          duplicates++;
          if(pending&&!pending.room&&room)pending.room=cleanRow("lessons",{...pending,room}).room;
          else if(room&&same.room&&norm(same.room)!==norm(room))
            issue(label,"Кабинеты не совпадают. Оставлен «"+same.room+"», проверь «"+room+"».");
        }else{
          const row=cleanRow("lessons",{id:uid(),day:date,subject,from,to,room,repeat:"once",teacher:""});
          slots.set(key,row);buckets.lessons.push(row);
        }
      }catch(e){issue(label,e.message);}
    }
    if(task&&!empty.test(task)){
      try{
        const due=r.due?normalizeDate(r.due,date,today):date;
        check(isDay(due),"Проверь срок сдачи задания.");
        check(!/^(?:[=+@]|https?:\/\/\S+\/(?:login|auth))/i.test(task),"Проверь текст задания.");
        const key=JSON.stringify([due,name,norm(task).replace(/\s+/g," ")]);
        if(tasks.has(key))duplicates++;
        else{
          buckets.tasks.push(cleanRow("tasks",{id:uid(),day:due,subject,text:task,star:false,done:false}));
          tasks.add(key);
        }
      }catch(e){issue(label,e.message);}
    }
    if(grade&&!empty.test(grade)){
      try{
        check(date<=today,"У оценки будущая дата. Проверь день.");
        const weight=clean(r.weight||"");
        check(!weight||/^(?:10|[1-9])$/.test(weight)&&/^[1-5]$/.test(grade),"Укажи вес одной оценки от 1 до 10.");
        const normalized=grade.replace(/^([1-5])\s*\((?:вес\s*[:=]?\s*)?(10|[1-9])\)$/iu,"$1×$2");
        const note=clean(r.note||"");
        const values=T.parseMarks(subject,normalized+(weight?"×"+weight:""),date,note);
        const counts=new Map();
        for(const row of values){
          // An overlapping screenshot can repeat part of a list. Preserve multiplicity
          // within the list and independent marks from different lessons or work types.
          const key=JSON.stringify([date,name,time,norm(note),row.value,row.weight]);
          const count=1+(counts.get(key)||0);
          counts.set(key,count);
          if(count<=(marks.get(key)||0))duplicates++;
          else {marks.set(key,count);buckets.grades.push(row);}
        }
      }catch(e){issue(subject+" · "+grade,e.message);}
    }
    if(!time&&!task&&!grade)issue(label,"У этого предмета нет времени, задания или оценки.");
  }
  const flush=()=>{if(card)accept(card,card.subject);card=null;};
  for(let i=0;i<lines.length;i++){
    const raw=lines[i],line=clean(raw);
    try{
      check(line.length<=6000,"Раздели слишком длинную строку.");
      const next=clean(lines[i+1]||""),after=clean(lines[i+2]||"");
      if(newPage.test(line)){
        flush();day=base;table=null;skip=markDetail=false;continue;
      }
      if(attachment.test(line)){
        flush();skip=true;markDetail=false;continue;
      }
      if(skip){
        if(!detailDate.test(line)&&!looksDate(line)&&!/^расписание$/iu.test(line)&&!header(line))continue;
        skip=false;
      }
      const cols=header(line);
      if(cols){flush();table=cols;continue;}
      if(table&&raw.includes(table.sep)){
        const row=splitCells(raw,table);
        if(row.day){
          day=normalizeDate(row.day,base,today);
          check(isDay(day),"Проверь дату в таблице.");
          row.day=day;
        }
        accept(row,line);continue;
      }
      if(noise.test(line))continue;
      if(/^расписание на (?:сегодня|завтра)$/iu.test(line)){
        flush();day=parseDay(line.split(/\s+/).pop(),base,today);continue;
      }
      if(controls.test(line)&&!(card&&(gradeLabel.test(line)||taskLabel.test(line))))continue;
      if(stripDigit.test(line)&&stripCell.test(next)){
        while(stripDigit.test(clean(lines[i]||""))&&stripCell.test(clean(lines[i+1]||"")))i+=2;
        if(!/^сегодня$/iu.test(clean(lines[i]||"")))i--;
        continue;
      }
      if(stripCell.test(line)&&(/\d/u.test(line)||stripCell.test(next))){
        while(stripCell.test(clean(lines[i]||"")))i++;
        if(!/^сегодня$/iu.test(clean(lines[i]||"")))i--;
        continue;
      }
      // A time in the status bar commonly precedes a heading or date on a screenshot.
      if(/^\d\d?:\d\d$/.test(line)&&(noise.test(next)||detailDate.test(next)||looksDate(next)))continue;
      const dateThenTime=looksDate(line)&&next.includes(":")&&isTimeLine(next)&&normalizeDate(line,base,today);
      const isClock=!dateThenTime&&isTimeLine(line)&&(isTimeLine(next)||isTimeLine(after)&&!noSubject(next));
      const d=!isClock&&normalizeDate(line,base,today);
      if(d||!isClock&&(looksDate(line)||detailDate.test(line))){
        flush();day=d||null;
        markDetail=/^(?:оценка\s+)?получена\s+/iu.test(line);
        check(day,"Такой даты нет. Проверь заголовок.");continue;
      }
      if(markDetail&&!noSubject(line)&&workType.test(next)&&/^[1-5]$/u.test(after)){
        // Only a detailed mark, with its own heading and type of work, may use
        // an unlabelled number as the weight. A class histogram never qualifies.
        flush();markDetail=false;
        const w=clean(lines[i+3]||"").replace(/^вес\s*[:=]?\s*/iu,"");
        const weight=/^(?:10|[1-9])$/u.test(w)?w:"";
        accept({subject:line,day,grade:after,weight,note:next},line);
        i+=weight?3:2;
        continue;
      }
      if(/^(?:урок\s*)?\d{1,2}(?:[- ]?й)?(?:\s*урок)?[.)]?$/iu.test(line)&&(range.test(next)||isTimeLine(next)))continue;
      if(gradeLabel.test(line)||taskLabel.test(line)||roomLabel.test(line)||/^задано на/iu.test(line)){
        check(card,"Добавь предмет над этой строкой.");
        if(gradeLabel.test(line)){
          let v=line.replace(gradeLabel,"");
          if(!v&&/^[1-5][0-9 ,;*×хx]*$/iu.test(next))v=clean(lines[++i]);
          check(v,"Не вижу оценку.");
          card.grade=card.grade?card.grade+" "+v:v;
        }else if(/^задано на/iu.test(line)){
          card.due=line.replace(/^задано на\s*:?\s*/iu,"");
          check(card.due,"Проверь дату задания.");
        }else if(taskLabel.test(line)){
          let v=line.replace(taskLabel,"");
          if(!v&&next&&!range.test(next)&&!normalizeDate(next,base,today)&&!gradeLabel.test(next)&&!roomLabel.test(next)&&!noise.test(next)&&!attachment.test(next)&&!newPage.test(next)&&!controls.test(next))v=clean(lines[++i]);
          check(v,"Не вижу текст задания.");
          if(/^задание\s*:?$/iu.test(line)){
            // Keep wrapped lines on a single assignment. Leave a following card intact.
            const parts=[v];
            while(i+1<lines.length&&parts.length<32){
              const value=clean(lines[i+1]),following=clean(lines[i+2]||"");
              if(noise.test(value)||controls.test(value)||newPage.test(value)||attachment.test(value)||detailDate.test(value)||
                 looksDate(value)||normalizeDate(value,base,today)||range.test(value)||isTimeLine(value)||gradeLabel.test(value)||
                 taskLabel.test(value)||roomLabel.test(value)||taskLabel.test(following)||gradeLabel.test(following)||
                 range.test(following)||/^(?:https?:|[-+=@#]|телефон|пароль|код подтверждения|отправитель|учитель[: ])/iu.test(value))break;
              parts.push(value);i++;
            }
            v=parts.join(" ");
          }
          card.task=card.task?card.task+"\n"+v:v;
        }else card.room=line.match(roomLabel)[1];
        continue;
      }
      let v=line.replace(/^(?:урок\s*)?\d{1,2}(?:\s*урок)?[.)]?\s+(?=\d\d?[:.]\d\d)/iu,"");
      if(isClock){
        if(isTimeLine(next)){v=line+"–"+next;i++;}
        else{v=line+"–"+after+" "+next;i+=2;}
      }
      const suffix=next.replace(range,"").replace(/^[ |;:·–—-]+|[ |;:·–—-]+$/g,"").trim();
      const nextHasTime=range.test(next)&&(!suffix||roomLabel.test(suffix)||placeOnly.test(suffix)||/^\d{2,4}[а-яa-z]?$/iu.test(suffix));
      if(!range.test(v)&&!noSubject(v)&&(nextHasTime||isTimeLine(next)&&isTimeLine(after))){
        v+=" "+next;i++;
        if(isTimeLine(next)){v+="–"+after;i++;}
      }
      if(range.test(v)){
        let title=v.replace(range," ").replace(/^[ |;:–—-]+|[ |;:–—-]+$/g,"").trim();
        if(!title){
          const candidate=clean(lines[i+1]||"");
          check(!noSubject(candidate)&&!normalizeDate(candidate,base,today),"Не вижу предмет рядом со временем.");
          title=candidate;i++;
        }
        const room=title.match(/(?:\s+|\s*[,|;·]\s*)(?:(?:каб(?:инет)?\.?|ауд\.?)\s*[:№#]?\s*)?(\d{1,4}[а-яa-z]?|спортзал|спортивный зал|актовый зал|стадион|бассейн|библиотека|мастерская)$/iu);
        if(room)title=title.slice(0,room.index).trim().replace(/^[ |;:–—-]+|[ |;:–—-]+$/g,"");
        title=title.replace(/^\d{1,2}[).]\s+/u,"").replace(/\s+/g," ");
        check(!noSubject(title),"Уточни предмет.");
        flush();table=null;card={subject:title,day,time:v.match(range)[0],room:room?.[1]||""};continue;
      }
      if(card?.time&&!card.room&&(placeOnly.test(line)||/^\d{3,4}[а-яa-z]?$/iu.test(line))){
        card.room=line;continue;
      }
      const labeled=v.replace(/^предмет\s*:\s*/iu,"").replace(/:$/,"");
      if(!noSubject(labeled)&&(taskLabel.test(next)||gradeLabel.test(next))){
        flush();card={subject:labeled,day};continue;
      }
      if(card?.task&&/^(?:§|№|упр\.|стр\.|с\.|задач[аи]|параграф)\s*\d/iu.test(v)){
        card.task+="\n"+v;continue;
      }
      issue(line,"Не определён тип записи. Проверь исходный текст.");
    }catch(error){flush();issue(line,error.message);}
  }
  flush();
  const rows=[];
  for(const kind of kinds){
    const p=T.preview(state,{kind,rows:buckets[kind],issues:[]});
    duplicates+=p.duplicates;issues.push(...p.issues);
    rows.push(...p.rows.map(r=>({...r,schoolKind:kind})));
  }
  rows.sort((a,b)=>a.day.localeCompare(b.day)||kinds.indexOf(a.schoolKind)-kinds.indexOf(b.schoolKind));
  return {kind:"day",rows,issues,duplicates};
}
function insert(state,selected){
  check(selected.length,"Выбери хотя бы одну запись.");
  const next={...state};
  for(const kind of kinds){
    const group=selected.filter(r=>r.schoolKind===kind).map(r=>cleanRow(kind,r));
    next[kind]=[...state[kind],...group];
  }
  return T.restore(next);
}
function decode(bytes){
  check(bytes.byteLength<=2*1024*1024,"Выбери текстовый файл до 2 МБ.");
  let text;
  if(bytes[0]===255&&bytes[1]===254)text=new TextDecoder("utf-16le").decode(bytes);
  else if(bytes[0]===254&&bytes[1]===255)text=new TextDecoder("utf-16be").decode(bytes);
  else try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{text=new TextDecoder("windows-1251").decode(bytes);}
  check(!text.includes("\0")&&!/^(?:PK\u0003|%PDF|<!doctype|<html|[\x00-\x08])/iu.test(text.trim()),"Сохрани таблицу как CSV или текст, затем выбери файл ещё раз.");
  return text.replace(/^\uFEFF/,"");
}
Object.assign(T,{looksLikeSignIn,reviewSchool:build,insertSchool:insert,decodeSchool:decode});
})(globalThis);
