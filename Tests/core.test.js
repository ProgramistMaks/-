"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/transfer");
require("../App/Web/assistant");
require("../App/Web/widget");
const day="2026-12-10";
const lesson=(day="2026-12-10",from="08:30",to="09:15",repeat="week",subject="Алгебра")=>T.cleanRow("lessons",{id:T.uid(),day,from,to,repeat,subject,room:"12"});
const task=(date,subject="Алгебра",text="Номер 12")=>T.cleanRow("tasks",{id:T.uid(),day:date,subject,text,star:false,done:false});
const grade=(value,weight=1)=>T.cleanRow("grades",{id:T.uid(),day,subject:"Алгебра",value,weight,note:""});
const school=()=>({...T.blank(),lessons:[lesson(),lesson(day,"09:30","10:15","week","История")],tasks:[task(day),task(T.shift(day,1))],grades:[grade(3),grade(5,2)]});
const when=t=>T.localDate(day,t);
test("calendar dates and leap days",()=>{
  assert.equal(T.isDay("2025-02-29"),false);assert.equal(T.isDay("2024-02-29"),true);
  assert.equal(T.shift("2024-02-28",2),"2024-03-01");
  assert.equal(T.dayKey(T.localDate("2026-03-30","00:05")),"2026-03-30");
  assert.equal(T.diff("2026-03-30","2026-03-28"),2);
});
test("ISO week boundary",()=>{
  assert.equal(T.monday("2026-01-01"),"2025-12-29");
  assert.equal(T.week("2027-01-01"),53);assert.equal(T.week("2027-01-04"),1);
  assert.equal(T.week(day),50);assert.equal(T.weekday(day),3);
});
test("Russian declension",()=>{
  assert.equal(T.taskCount(1),"1 задание");assert.equal(T.taskCount(22),"22 задания");
  assert.equal(T.lessonCount(111),"111 уроков");assert.equal(T.lessonCount(21),"21 урок");
});
test("time validity",()=>{
  assert.equal(T.isTime("24:00"),false);assert.equal(T.isTime("09:60"),false);
  assert.equal(T.hhmm(T.minutes("23:55")),"23:55");assert.throws(()=>lesson(day,"10:00","09:00"));
});
test("odd/even recurrences",()=>{
  const odd=lesson(day,"08:30","09:15","odd"),even=lesson(day,"08:30","09:15","even");
  assert(!T.occurs(odd,day));assert(T.occurs(even,day));
  assert(T.occurs(odd,T.shift(day,7)));assert(!T.occurs(even,T.shift(day,7)));
  assert(!T.overlap(odd,even));assert(T.overlap(lesson(),odd));
});
test("adjacent lessons are valid, overlaps prevented",()=>{
  assert(!T.overlap(lesson(),lesson(day,"09:15","10:00")));
  assert(T.overlap(lesson(),lesson(day,"09:14","10:00")));
  const s=school();assert(!T.conflict(s,s.lessons[0]));assert(T.conflict(s,lesson(day,"08:40","08:55")));
});
test("one-off replacement of a skipped lesson",()=>{
  const s=school();s.lessons[0].skip.push(day);
  const event=lesson(day,"08:30","09:15","once","Химия");assert(!T.conflict(s,event));
  s.lessons.push(event);assert.equal(T.dayLessons(s,day)[0].subject,"Химия");
  assert.equal(T.dayLessons(s,T.shift(day,7))[0].subject,"Алгебра");
});
test("holidays preserve single lessons",()=>{
  const s=school();s.holidays.push(day);assert.equal(T.dayLessons(s,day).length,0);
  s.lessons.push(lesson(day,"08:30","09:15","once"));assert.equal(T.dayLessons(s,day).length,1);
});
test("countdown boundaries",()=>{
  const s=school();
  for(const [t,mode,seconds] of [["07:30","before",3600],["08:30","class",2700],["09:14","class",60],["09:15","break",900],["09:30","class",2700],["10:15","done",0]]){
    const c=T.current(s,when(t));assert.equal(c.mode,mode);assert.equal(c.seconds,seconds);assert(c.progress>=0&&c.progress<=1);
  }
  assert.equal(T.current(s,T.localDate(T.shift(day,1))).mode,"free");assert.equal(T.current(T.blank()).mode,"empty");
});
test("next future subject and distant dates",()=>{
  const s=school();assert.equal(T.nextLesson(s,day,"алгебра").day,T.shift(day,7));
  s.holidays.push(T.shift(day,7));assert.equal(T.nextLesson(s,day).day,T.shift(day,14));
  s.lessons.push(lesson("2029-01-01","09:10","09:55","once","Химия"));
  assert.equal(T.nextLesson(s,day,"химия").day,"2029-01-01");
  assert.equal(T.nextLesson(s,day,"География"),null);
});
test("weighted average and forecast",()=>{
  assert.equal(T.average([]),null);assert.equal(T.fixed(T.average(school().grades)),"4,33");
  assert.equal(T.requiredFives(school().grades,4.5),1);assert.equal(T.requiredFives([grade(4)],5),Infinity);
  assert.equal(T.requiredFives([grade(5)],5),0);assert.equal(T.requiredFives([grade(2,2)],4),4);
  for(const i of [1,2,3,4,5])for(const w of [1,5,10])for(const goal of [3.5,4.5,4.75,4.9]){
    const rows=[grade(i,w)],n=T.requiredFives(rows,goal);
    assert(T.average(rows.concat(Array(n).fill(grade(5))))>=goal-1e-10);
    if(n>0)assert(T.average(rows.concat(Array(n-1).fill(grade(5))))<goal);
  }
});
test("restore round trip",()=>{const s=school();assert.deepEqual(T.restore(JSON.parse(JSON.stringify(s))),s);});
test("invalid backups are rejected without overwriting the diary",()=>{
  const s=school();assert.throws(()=>T.restore({...s,version:2}));assert.throws(()=>T.restore({...s,grades:[{...grade(2),weight:0}]}));
  assert.throws(()=>T.restore({...s,tasks:[s.tasks[0],s.tasks[0]]}));assert.throws(()=>T.restore({...s,lessons:[{...lesson(),repeat:"constructor"}]}));
  assert.throws(()=>T.restore({...s,profile:{name:"Я",group:"9",avatar:"javascript:false"}}));
  assert.throws(()=>T.restore({...s,tasks:[{...s.tasks[0],id:"one:a"}]}));
});
test("imports and calendar weekday labels",()=>{
  const p=T.parseText("Пн\n8:30 — 9:15 Физика каб. 201\nВт\n09:30–10:15\nГеография\nкаб. 202\nСтрока без времени","lessons",day);
  assert.equal(p.rows.length,2);assert.equal(p.rows[0].room,"201");assert.equal(p.rows[0].day,"2026-12-07");
  assert.equal(p.rows[1].subject,"География");assert.equal(p.rows[1].room,"202");assert.equal(p.issues.length,1);
  const g=T.parseText("Химия: 5 5×2 4","grades",day);assert.deepEqual(g.rows.map(x=>[x.value,x.weight]),[[5,1],[5,2],[4,1]]);
  const t=T.parseText("12.12.2026 Физика: стр. 34","tasks",day);assert.equal(t.rows[0].day,"2026-12-12");
});
test("duplicate imports preserve equal grades with correct multiplicity",()=>{
  const p=T.parseText("Алгебра: 5 5 5","grades",day);
  const check=T.preview({...T.blank(),grades:[grade(5)]},p);assert.equal(check.duplicates,1);assert.equal(check.rows.length,2);
});
test("overlaps get a warning before import",()=>{
  const p=T.parseText("08:31-09:16 Физика\n09:15–09:30 Музыка","lessons",day);
  const v=T.preview(school(),p);assert.equal(v.rows.length,1);assert.equal(v.issues.length,1);
});
test("ICS export round trips and unfolds UTF-8 titles",()=>{
  const s=school();s.lessons[0].subject="Основы безопасности, информатика и грамотность";
  const text=T.exportICS(s,day),p=T.parseICS(text,day);
  assert(text.split("\r\n").every(l=>Buffer.byteLength(l)<=75));assert.equal(p.rows.length,10);
  assert.equal(p.rows[0].subject,s.lessons[0].subject);assert.equal(p.rows[0].repeat,"once");
});
test("weekly calendar with exceptions, bounded count and time zone",()=>{
  const ics=["BEGIN:VCALENDAR","VERSION:2.0","BEGIN:VEVENT","DTSTART;TZID=Europe/Moscow:20261210T090000","DTEND;TZID=Europe/Moscow:20261210T094500","SUMMARY:История","RRULE:FREQ=WEEKLY;COUNT=3","EXDATE;TZID=Europe/Moscow:20261217T090000","END:VEVENT","END:VCALENDAR"].join("\r\n");
  const p=T.parseICS(ics,day);
  assert.equal(p.rows.length,2);assert.equal(p.rows[1].day,"2026-12-24");
  assert.equal(T.localDate(p.rows[0].day,p.rows[0].from).toISOString(),"2026-12-10T06:00:00.000Z");
});
test("local assistant understands next lesson, current lesson, homework and grade questions",()=>{
  const s=school();s.tasks[0].text="Сегодняшнее";
  const a=q=>T.answer(s,q,when("08:35")).text;
  assert.match(a("Что задано на завтра?"),/Номер 12/);assert.doesNotMatch(a("Что задано на завтра?"),/Сегодняшнее/);
  assert.match(a("Какой следующий урок?"),/История/);assert.match(a("Какой урок сейчас?"),/Алгебра/);
  assert.match(a("Сколько пятёрок нужно?"),/нужно 1/);assert.match(a("Какой средний балл?"),/4,33/);
  assert.match(a("Когда закончатся уроки?"),/10:15/);
});
test("notifications are opt-in, in the future, bounded, and respect completed homework",()=>{
  const s=school();assert.equal(T.reminders(s).length,0);s.settings.notify=true;
  const list=T.reminders(s,when("07:00"));assert(list.some(r=>r.route==="tasks"));
  s.tasks[1].done=true;assert(T.reminders(s,when("07:00")).every(r=>r.route!=="tasks"));
  assert.equal(list[0].when,+when("08:25"));
  assert(T.reminders(s,when("10:15")).every(r=>r.when>+when("10:15")));
});
test("Scriptable widget export contains only a timetable and runs without network",async()=>{
  const code=T.scriptable(JSON.stringify({accent:"#c9b9ff",days:[]}));
  assert(!/(fetch\(|Request\(|https?:)/.test(code));
  class Mock {
    addStack(){return this;}addSpacer(){}layoutHorizontally(){}layoutVertically(){}centerAlignContent(){}
    setPadding(){}addText(){return this;}centerAlignText(){}async presentMedium(){}
    addImage(){return this;}setFillColor(){}fillEllipse(){}getImage(){return this;}addDate(){return this;}applyTimerStyle(){}
  }
  const keys=["ListWidget","Color","Font","config","Script","DrawContext","LinearGradient","Rect","Size"];
  const fn=new (Object.getPrototypeOf(async()=>{}).constructor)(...keys,code);
  for(const size of ["small","medium","large","accessoryInline","accessoryCircular","accessoryRectangular"]){
    await fn(Mock,Mock,{boldSystemFont:()=>"",mediumSystemFont:()=>"",boldMonospacedSystemFont:()=>""},{widgetFamily:size},{complete(){}},Mock,Mock,Mock,Mock);
  }
});
test("projection respects privacy and always excludes personal details",()=>{
  const s=school();s.profile.name="Никита";s.lessons[0].teacher="Фамилия";s.tasks[0].text="Не для виджета";
  let p=T.projection(s,day);assert.equal(p.days.length,35);assert.equal(p.tasks,null);
  s.settings.widgetTasks=true;p=T.projection(s,day);
  assert.equal(p.tasks.length,2);
  assert(!/Никита|Фамилия|Не для виджета|profile|grades|teacher/.test(JSON.stringify(p)));
  const off=T.projection(s,day,false);assert.equal(off.days.length,0);assert.equal(off.tasks,null);
});
test("widget preview matches the wall at every minute of a school day",()=>{
  const s=school(),p=T.projection(s,day);
  for(let m=0;m<1440;m++){
    const date=when(T.hhmm(m)),v=T.widgetStatus(p,date),w=T.current(s,date);
    assert.equal(v.live,w.mode==="class");
    assert.equal(v.rows.filter(x=>x.hot).length,w.lesson?1:0);
    if(w.lesson){assert.equal(v.title,w.lesson.subject);assert.equal(+v.end-+date,w.seconds*1000);}
  }
  assert.equal(T.widgetStatus(p,when("08:50")).timer,"25:00");
  assert.match(T.widgetStatus(p,when("09:16")).status,/Перемена/);
});
test("JS to Swift projection fixture",()=>{
  const s=school();s.settings.widgetTasks=true;s.tasks=[task(day,"История")];
  const fs=require("node:fs");fs.mkdirSync("build",{recursive:true});
  fs.writeFileSync("build/widget.json",JSON.stringify(T.projection(s,day)));
});
