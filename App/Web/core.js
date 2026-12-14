/* Shared calendar, planner and persistence rules. Calendar keys are local school dates. */
(function (global) {
"use strict";
const pad=n=>String(n).padStart(2,"0");
const weekdays=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
const fullDays=["понедельник","вторник","среда","четверг","пятница","суббота","воскресенье"];
const months="января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
const dayKey=(date=new Date())=>date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
function localDate(s, time="12:00") {
  const [y,m,d]=s.split("-").map(Number), [h,min]=time.split(":").map(Number);
  return new Date(y,m-1,d,h,min);
}
// Calendar keys and their ISO weekdays are independent of the current time zone.
function isDay(s){
  if(typeof s!=="string"||!/^(19|20|21)\d\d-\d\d-\d\d$/.test(s))return false;
  const month=+s.slice(5,7),day=+s.slice(8),year=+s.slice(0,4);
  if(month<1||month>12||day<1||day>31)return false;
  if(month===2)return day<=(year%4===0&&(year%100!==0||year%400===0)?29:28);
  return day<=30||![4,6,9,11].includes(month);
}
const shift=(day,by)=>{
  const d=new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7)-1,+day.slice(8,10)+by));
  return d.getUTCFullYear()+"-"+pad(d.getUTCMonth()+1)+"-"+pad(d.getUTCDate());
};
const diff=(a,b)=>Math.round((localDate(a)-localDate(b))/86400000);
const weekdayCache=new Map();
function weekday(s){
  const found=weekdayCache.get(s);if(found!==undefined)return found;
  const value=(new Date(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))).getUTCDay()+6)%7;
  if(weekdayCache.size>=1024)weekdayCache.clear();
  weekdayCache.set(s,value);return value;
}
const monday=s=>shift(s,-weekday(s));
function week(s) {
  const thursday=localDate(shift(s,3-weekday(s)));
  return 1+Math.floor((Date.UTC(thursday.getFullYear(),thursday.getMonth(),thursday.getDate())-Date.UTC(thursday.getFullYear(),0,1))/604800000);
}
const isTime=s=>typeof s==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
const hhmm=n=>pad(Math.floor(n/60))+":"+pad(n%60);
const upper=s=>s.charAt(0).toUpperCase()+s.slice(1);
const monthDay=(s,short=false)=>Number(s.slice(-2))+" "+months[Number(s.slice(5,7))-1].slice(0,short?3:12);
const labelDate=(s,base=dayKey())=>({[-2]:"Позавчера",[-1]:"Вчера",0:"Сегодня",1:"Завтра",2:"Послезавтра"})[diff(s,base)]||weekdays[weekday(s)]+", "+monthDay(s,true)+(s.slice(0,4)!==base.slice(0,4)?" "+s.slice(0,4):"");
function plural(n,a,b,c) {const t=Math.abs(n)%100;return t>10&&t<15?c:t%10===1?a:t%10>=2&&t%10<=4?b:c;}
const lessonCount=n=>n+" "+plural(n,"урок","урока","уроков");
const taskCount=n=>n+" "+plural(n,"задание","задания","заданий");
const uid=()=>global.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
const norm=s=>String(s||"").toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/\s+/g," ").trim();
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const fixed=n=>n==null?"—":n.toFixed(2).replace(".",",");
const blocks=["clock","bell","tasks","assistant","week","grades","portal"];
const repeats={week:"Каждую неделю",once:"Один раз",odd:"Нечётные недели",even:"Чётные недели"};
const accents={luna:"#c9b9ff",lime:"#d8ff72",white:"#ffffff",cherry:"#ff7697",sky:"#81daff",peach:"#ffad7a"};
const effects={season:"По сезону",snow:"Снег",leaf:"Листья",petal:"Сакура",star:"Звёзды",off:"Выкл."};
function blank() {
  return {version:1,profile:{name:"",group:"",avatar:""},settings:{
    accent:"luna",effect:"star",density:30,shape:"round",radius:82,transition:"wave",
    seconds:false,h24:true,motion:true,haptics:true,layout:blocks.slice(),hidden:["grades"],
    notify:false,remindAt:"18:00",alertLead:5,widget:false,widgetTasks:false
  },lessons:[],tasks:[],grades:[],holidays:[]};
}
function occurs(l,day) {
  if(l.skip?.includes(day))return false;
  if(l.repeat==="once")return l.day===day;
  return weekday(day)===weekday(l.day)&&(l.repeat==="week"||l.repeat===(week(day)%2===0?"even":"odd"));
}
function dayLessons(state,day) {
  const off=state.holidays.includes(day);
  return state.lessons.filter(l=>(!off||l.repeat==="once")&&occurs(l,day)).sort((a,b)=>a.from.localeCompare(b.from)||a.to.localeCompare(b.to));
}
// An explicit lesson number is useful even if the diary omits the bells.
// Keep it out of all clock arithmetic, alarms, calendars and Live Activities.
// One timed lesson can cover only one occurrence of the same subject.
function dayPeriods(state,day,timed) {
  if(!state.periods?.length)return [];
  const list=state.periods.filter(r=>r.day===day).sort((a,b)=>a.period-b.period);
  if(!list.length)return [];
  const known=new Map(),fixed=new Set();
  for(const row of timed||dayLessons(state,day)){
    if(row.ordinal){fixed.add(row.ordinal);continue;}
    const name=norm(row.subject);
    known.set(name,(known.get(name)||0)+1);
  }
  return list.filter(r=>{
    if(fixed.has(r.period))return false;
    const name=norm(r.subject),count=known.get(name)||0;
    if(!count)return true;
    known.set(name,count-1);return false;
  });
}
function schoolCount(state,day) {
  const timed=dayLessons(state,day);
  return timed.length+dayPeriods(state,day,timed).length;
}
function nextSchoolDay(state,day,subject="") {
  let first=nextLesson(state,day,subject)?.day;
  const name=norm(subject);
  for(const row of state.periods||[]){
    if(row.day>day&&(!first||row.day<first)&&(!name||name===norm(row.subject)))first=row.day;
  }
  return first||"";
}
function overlap(a,b) {
  if(a.id===b.id||a.from>=b.to||b.from>=a.to)return false;
  if(a.repeat==="once")return occurs(b,a.day);
  if(b.repeat==="once")return occurs(a,b.day);
  return weekday(a.day)===weekday(b.day)&&(a.repeat==="week"||b.repeat==="week"||a.repeat===b.repeat);
}
function conflict(state,l) {
  return state.lessons.find(other=>{
    const single=l.repeat==="once"?l:other.repeat==="once"?other:null;
    if(single&&state.holidays.includes(single.day)&&l.repeat!==other.repeat)return false;
    return overlap(l,other);
  });
}
function nextLesson(state,day,subject="",include=false) {
  const name=norm(subject),first=include?day:shift(day,1),startWeekday=weekday(first);let best=null;
  for (const l of state.lessons) {
    if(name&&norm(l.subject)!==name)continue;
    let d=first;
    if(l.repeat==="once"){
      if(l.day<d||l.skip?.includes(l.day))continue;d=l.day;
    }else{
      d=shift(d,(weekday(l.day)-startWeekday+7)%7);
      let i=0;
      const limit=2*(state.holidays.length+(l.skip?.length||0))+5;
      while(i++<limit&&(state.holidays.includes(d)||!occurs(l,d)))d=shift(d,7);
      if(!occurs(l,d)||state.holidays.includes(d))continue;
    }
    if(!best||d<best.day||(best.day===d&&l.from<best.lesson.from))best={day:d,lesson:l};
  }
  return best;
}
function current(state,now=new Date()){
  const today=dayKey(now), list=dayLessons(state,today);
  const at=now.getHours()*60+now.getMinutes()+now.getSeconds()/60;
  const index=list.findIndex(l=>minutes(l.to)>at);
  let lesson=list[index], next, mode, start, end;
  if(!lesson) {
    next=nextLesson(state,today);
    mode=list.length?"done":state.lessons.length?"free":"empty";
  }else if(at>=minutes(lesson.from)) {
    mode="class";start=minutes(lesson.from);end=minutes(lesson.to);
    next=list[index+1]?{lesson:list[index+1],day:today}:nextLesson(state,today);
  }else{
    mode=index>0?"break":"before";end=minutes(lesson.from);
    start=index>0?minutes(list[index-1].to):0;
    next={lesson,day:today};
  }
  return {today,list,index,lesson,next,mode,seconds:lesson?Math.max(1,Math.round((end-at)*60)):0,
    progress:lesson?clamp((at-start)/(end-start),0,1):0};
}
function remaining(seconds){
  if(seconds<=0)return "0 мин";
  if(seconds<60)return seconds+" с";
  const m=Math.ceil(seconds/60);
  return m>=60?Math.floor(m/60)+" ч"+(m%60?" "+m%60+" мин":""):m+" мин";
}
function active(state) {
  return state.tasks.filter(x=>!x.done).sort(sortTasks);
}
const collator=new Intl.Collator("ru");
const sortTasks=(a,b)=>a.day<b.day?-1:a.day>b.day?1:Number(b.star)-Number(a.star)||collator.compare(a.subject,b.subject);
function average(rows){
  const count=rows.reduce((n,r)=>n+r.weight,0);
  return count?rows.reduce((n,r)=>n+r.value*r.weight,0)/count:null;
}
function requiredFives(rows,goal) {
  const gap=rows.reduce((n,r)=>n+(goal-r.value)*r.weight,0);
  if(!rows.length)return 1;
  return gap<1e-8?0:goal>=5?Infinity:Math.ceil(gap/(5-goal)-1e-8);
}
function group(rows,key) {
  const map=new Map();
  for(const item of rows){let k=key(item);if(!map.has(k))map.set(k,[]);map.get(k).push(item);}
  return Array.from(map.entries());
}
const subjects=state=>group([...state.lessons,...(state.periods||[]),...state.tasks,...state.grades],r=>norm(r.subject)).map(pair=>pair[1][0].subject).sort((a,b)=>a.localeCompare(b,"ru"));
function check(condition,reason){if(!condition)throw new Error(reason);}
const validID=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,90}$/.test(s);
const choice=(s,options)=>options.includes(s);
const isNum=(v,min,max)=>typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;
function str(s,n,required=false) {
  check(typeof s==="string"&&s.length<=n&&(!required||s.trim().length>0),"Проверь длину и формат текста.");
  return s.trim();
}
function cleanPeriod(r) {
  check(r&&isDay(r.day)&&isNum(r.period,1,15)&&r.from==null&&r.to==null,"Проверь день и номер урока.");
  return {day:r.day,period:r.period,subject:str(r.subject,72,true),room:str(r.room||"",48)};
}
function cleanRow(kind,r) {
  check(r&&validID(r.id)&&isDay(r.day),"Некорректная запись или дата.");
  const item={id:r.id,subject:str(r.subject,72,true),day:r.day};
  if(kind==="lessons"){
    check(isTime(r.from)&&isTime(r.to)&&r.from<r.to,"Конец урока должен быть позже начала.");
    check(Object.hasOwn(repeats,r.repeat),"Проверь повтор урока.");
    if(r.ordinal!==undefined){
      check(isNum(r.ordinal,1,15)&&r.repeat==="once","Проверь номер разового урока.");
      item.ordinal=r.ordinal;
    }
    const skip=r.skip??[];
    check(Array.isArray(skip)&&skip.length<=1000&&skip.every(isDay),"Проверь даты исключений.");
    return {...item,from:r.from,to:r.to,room:str(r.room||"",48),teacher:str(r.teacher||"",100),repeat:r.repeat,skip:[...new Set(skip)]};
  }
  if(kind==="tasks"){
    check(typeof r.done==="boolean"&&typeof r.star==="boolean","Проверь статус задания.");
    return {...item,text:str(r.text,4000,true),done:r.done,star:r.star};
  }
  check(isNum(r.value,1,5)&&isNum(r.weight,1,10),"Оценка должна быть от 1 до 5, вес от 1 до 10.");
  return {...item,value:r.value,weight:r.weight,note:str(r.note||"",500)};
}
function restore(raw) {
  check(raw&&raw.version===1&&raw.settings&&raw.profile,"Выбери резервную копию «Такта».");
  const out=blank(),p=raw.profile;
  const avatar=p.avatar||"";
  check(!avatar||(typeof avatar==="string"&&avatar.length<=220000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(avatar)),"Некорректное фото.");
  out.profile={name:str(p.name,36),group:str(p.group,28),avatar};
  const s=raw.settings,d=out.settings;
  for (const [k,v] of Object.entries(d)) {
    if(typeof v==="boolean"&&typeof s[k]==="boolean")d[k]=s[k];
  }
  for(const [k,values] of Object.entries({accent:Object.keys(accents),effect:Object.keys(effects),shape:["round","square","star"],transition:["wave","rain","scatter","none"]})){
    if(choice(s[k],values))d[k]=s[k];
  }
  for(const [k,min,max] of [["density",0,100],["radius",30,100],["alertLead",0,30]])if(isNum(s[k],min,max))d[k]=s[k];
  if(isTime(s.remindAt))d.remindAt=s.remindAt;
  if(Array.isArray(s.layout))d.layout=[...new Set([...s.layout.filter(k=>blocks.includes(k)),...blocks])];
  if(Array.isArray(s.hidden))d.hidden=[...new Set(s.hidden.filter(k=>blocks.includes(k)))].slice(0,blocks.length-1);
  check(Array.isArray(raw.holidays)&&raw.holidays.length<=3000&&raw.holidays.every(isDay),"Проверь список выходных.");
  out.holidays=[...new Set(raw.holidays)];
  if(raw.periods!==undefined){
    check(Array.isArray(raw.periods)&&raw.periods.length<=3000,"Слишком много уроков без времени.");
    const slots=new Set();
    if(raw.periods.length)out.periods=raw.periods.map(r=>{
      const row=cleanPeriod(r),slot=row.day+"/"+row.period;
      check(!slots.has(slot),"У двух уроков совпадает день и номер.");
      slots.add(slot);return row;
    });
  }
  const seen=new Set();
  for (const key of ["lessons","tasks","grades"]) {
    check(Array.isArray(raw[key])&&raw[key].length<=(key==="lessons"?3000:10000),"Некорректный объём данных.");
    out[key]=raw[key].map(r=>{
      const row=cleanRow(key,r);
      check(!seen.has(row.id),"В копии есть записи с одинаковым номером.");seen.add(row.id);
      return row;
    });
  }
  return out;
}
function reminders(state,now=new Date()) {
  const result=[];
  if(!state.settings.notify)return result;
  const push=(id,when,title,body,route)=>{
    if(when>now.getTime()+2000)result.push({id,when,title,body,route});
  };
  if(state.settings.alertLead){
    for(let i=0;i<14;i++){
      const d=shift(dayKey(now),i);
      for(const l of dayLessons(state,d)){
        push("lesson-"+d+l.id,localDate(d,l.from).getTime()-state.settings.alertLead*60000,l.subject,
          "В "+l.from+(l.room?" · "+roomName(l.room):""),"lessons");
      }
    }
  }
  const baseDay=dayKey(now);
  for (const [day,items] of group(active(state).filter(t=>t.day>baseDay),v=>v.day)){
    const when=localDate(shift(day,-1),state.settings.remindAt).getTime();
    push("hw-"+day,when,"На завтра "+taskCount(items.length),items.map(t=>t.subject).join(", ").slice(0,160),"tasks");
  }
  return result.sort((a,b)=>a.when-b.when).slice(0,60);
}
// Keep named places distinct from numbered classrooms. This function is also exported to Scriptable.
function roomName(room,capital=false){
  if(!room)return "";
  const number=/^(?:[а-яa-z]{0,3}[- ]?)?\d{1,5}(?:[-/.]?\d{1,4})?[а-яa-z]?$/iu.test(room);
  if(number)return (capital?"Каб. ":"каб. ")+room;
  return capital?room[0].toUpperCase()+room.slice(1):room;
}
const api={roomName,pad,weekdays,fullDays,months,dayKey,localDate,isDay,shift,diff,weekday,monday,week,isTime,minutes,hhmm,upper,monthDay,labelDate,plural,lessonCount,taskCount,uid,norm,clamp,fixed,blocks,repeats,accents,effects,blank,occurs,dayLessons,dayPeriods,schoolCount,nextSchoolDay,cleanPeriod,overlap,conflict,nextLesson,current,remaining,active,sortTasks,average,requiredFives,group,subjects,check,cleanRow,restore,reminders};
global.Takt=api;if(typeof module!=="undefined")module.exports=api;
})(globalThis);
