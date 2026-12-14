"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const T = require("../App/Web/core");
require("../App/Web/widget");
const date = "2026-12-10";
const plan = withTasks => {
  const state=T.blank();
  state.profile.name="Не для экспорта";
  const names=["Химия","История","Английский язык","Физическая культура","Алгебра","Литература","Биология"];
  for(let i=0;i<names.length;i++){
    const from=510+55*i;
    state.lessons.push({id:T.uid(),subject:names[i],from:T.hhmm(from),to:T.hhmm(from+45),room:String(206+i),day:date,repeat:"week",teacher:"Классный руководитель"});
  }
  state.lessons.push({...state.lessons[0],id:T.uid(),day:T.shift(date,1),subject:"Информатика"});
  state.tasks=Array.from({length:851},(_,i)=>({id:T.uid(),day:T.shift(date,i-1),subject:"Дело "+i,done:false,star:i===0,text:"Содержание задания"}));
  state.settings.widgetTasks=withTasks;
  return T.projection(state,date);
};
const when=(h="10:33",n=0)=>T.localDate(T.shift(date,n),h);
const families=["small","medium","large","extraLarge","accessoryCircular","accessoryRectangular","accessoryInline"];
// Exercise the exact self-contained export. The stand-in records layout calls,
// not their rasterisation or WidgetKit's refresh policy.
async function execute(snapshot,instant,widgetFamily){
  const messages=[],items=[],images=[],dates=[],links=[];
  class Frozen extends Date{
    constructor(...args){super(...(args.length?args:[+instant]));}
    static now(){return +instant;}
  }
  class Tile {
    setPadding(...x){assert.equal(x.length,4);}
    addText(s){assert.equal(typeof s,"string");messages.push(s);return {centerAlignText(){}};}
    addDate(d){assert(+d>+instant);const r={date:+d,style:false,applyTimerStyle(){this.style=true;}};dates.push(r);return r;}
    addSpacer(){}layoutHorizontally(){}layoutVertically(){}centerAlignContent(){}
    addStack(){return new Tile();}
    addImage(image){images.push(image);return {};}
    set url(value){links.push(value);}
  }
  class Canvas{
    dots=[];
    setFillColor(ink){this.ink=ink.hex;}
    fillEllipse(rect){this.dots.push({ink:this.ink,rect});}
    getImage(){return this.dots;}
  }
  class Color{constructor(hex){assert.match(hex,/^#[0-9a-f]{6}$/i);this.hex=hex;}}
  const bounds=class {constructor(...p){assert(p.every(Number.isFinite));this.data=p;}};
  const font=size=>({size});
  let complete=0;
  const context={Date:Frozen,ListWidget:Tile,Color,DrawContext:Canvas,Size:bounds,Rect:bounds,
    Font:{boldSystemFont:font,mediumSystemFont:font,boldMonospacedSystemFont:font},
    LinearGradient:class {},config:{widgetFamily,runsInWidget:true},
    Script:{setWidget(w){items.push(w);},complete(){complete++;}}};
  const source=T.scriptable(JSON.stringify(snapshot));
  assert.doesNotMatch(source,/fetch\(|new Request|https?:|Классный руководитель|Содержание задания|Не для экспорта|Дело 3"/);
  await vm.runInNewContext("(async()=>{\n"+source+"\n})()",context);
  assert.equal(complete,1);assert.equal(items.length,1);
  assert(items[0].refreshAfterDate>instant);
  assert(dates.every(d=>d.style));
  assert(links[0].startsWith("takt-school://"));
  return {text:messages.join("\n"),images,dates,links};
}
test("a widget gets only three subjects, even with 851 open assignments",()=>{
  const rich=plan(true),minimal=plan(false);
  assert.equal(rich.tasks.length,3);assert.equal(rich.totalTasks,851);
  assert.equal(minimal.tasks,null);assert.equal(minimal.totalTasks,null);
  assert(!JSON.stringify(minimal).includes("Дело "));
  const view=T.widgetStatus(rich,when());
  assert.equal(view.totalTasks,851);
  assert.deepEqual(view.tasks.map(t=>t.due),["Просрочено","Сегодня","Завтра"]);
  assert.equal(T.widgetStatus(rich,when("13:00",40)).totalTasks,0);
});
test("date and deep link advance after the last lesson and skip the weekend",()=>{
  const snapshot=plan(true);
  const done=T.widgetStatus(snapshot,when("16:30"));
  assert.equal(done.agendaLabel,"Завтра · 1");assert.equal(done.rows[0].title,"Информатика");
  assert(!done.rows[0].hot&&!done.rows[0].past);
  const weekend=T.widgetStatus(snapshot,when("13:30",2));
  assert.match(weekend.agendaLabel,/17\.12/);
  assert.equal(weekend.status,"Свободный день");
  assert.equal(weekend.timer,"00:00");assert.equal(weekend.end,null);
  for(const d of [-1,35]){
    const stale=T.widgetStatus(snapshot,when("09:00",d));
    assert.equal(stale.title,"Обнови расписание");
    assert.equal(stale.rows.length,0);assert.equal(stale.tasks,null);assert.equal(stale.agendaLabel,"");
  }
});
test("all seven Scriptable families at school, during a break and after the bell",async()=>{
  for(const size of families){
    const live=await execute(plan(false),when(),size);
    assert.equal(live.links[0],"takt-school://lessons");
    if(size!=="accessoryCircular")assert.match(live.text,/Английский/);
    if(size!=="accessoryInline")assert.equal(live.dates[0].date,+when("11:05"));
    const pause=await execute(plan(false),when("11:05"),size);
    if(size!=="accessoryCircular")assert.match(pause.text,/Физ-ра/);
    if(size!=="accessoryInline")assert.equal(pause.dates[0].date,+when("11:15"));
    const done=await execute(plan(true),when("18:00"),size);
    assert.equal(done.dates.length,0);assert.equal(done.links[0],"takt-school://next");
    if(["medium","large","extraLarge"].includes(size)){
      assert.match(done.text,/ЗАВТРА · 1/);
      assert.match(live.text,/Алгебра/);assert.match(live.text,/14:00/);
    }
    if(size==="medium")assert.match(live.text,/Физ-ра · 209/);
    if(["large","extraLarge"].includes(size)){
      assert.equal(live.images.length,9);assert.equal(live.images[1].length,20);
      assert.equal(live.images[2].length,8);
      assert.match(live.text,/ближайшие 7 дней/);
      assert.match(done.text,/Домашние задания · 851/);
      assert.match(done.text,/★  Дело 0/);
      assert(done.links.includes("takt-school://tasks"));
    }
  }
});
test("a free day only advertises upcoming tasks when enabled",async()=>{
  const state=T.blank();state.settings.widgetTasks=true;
  state.tasks=[{id:T.uid(),day:T.shift(date,4),subject:"Алгебра",text:"Содержание задания",star:false,done:false}];
  const snapshot=T.projection(state,date);
  const large=await execute(snapshot,when(),"large");
  assert.match(large.text,/Алгебра/);assert.match(large.text,/ДЗ · 1/);
  assert.equal(large.dates.length,0);
});


test("live countdown starts on demand for one active lesson or break only",()=>{
  const state=T.blank();
  state.profile.name="Не для экспорта";
  const sample=plan(false).days[0].lessons;
  state.lessons=sample.map(row=>({...row,teacher:"Преподаватель",day:date,id:T.uid(),repeat:"week"}));
  assert.equal(T.bellTicket(state,when("08:29")),null);
  const c=T.bellTicket(state,when("08:30"));
  assert.deepEqual(Object.keys(c).sort(),["accent","end","following","label","pause","room","start","title"]);
  assert.equal(c.end,+when("09:15"));assert.equal(c.start,+when("08:30"));
  assert(!c.pause);assert.equal(c.following,"История · 207");
  const b=T.bellTicket(state,when("09:15"));
  assert(b.pause);assert.equal(b.start,c.end);assert.equal(b.end,+when("09:25"));
  assert.equal(b.title,"История");assert.equal(b.following,"");
  assert.equal(T.bellTicket(state,when("14:45")),null);
  const fs=require("node:fs");fs.mkdirSync("build",{recursive:true});
  // The Swift fixture is in Moscow time even if a workstation has another zone.
  fs.writeFileSync("build/bell.json",JSON.stringify({...c,start:Date.parse("2026-12-10T08:30:00+03:00"),end:Date.parse("2026-12-10T09:15:00+03:00")}));
  state.holidays.push(date);assert.equal(T.bellTicket(state,when("08:35")),null);
});

test("numbered lessons appear once, without an invented countdown, reminder or Live Activity",()=>{
  const state=T.blank();
  state.settings.notify=true;
  const entry={subject:"География",day:date,period:1,room:"12"};
  state.periods=[entry,{...entry,period:2},{...entry,period:1,day:T.shift(date,1)}];
  assert.deepEqual(T.restore(state).periods,state.periods);
  for(const period of [0,16,"1",2.5])assert.throws(()=>T.restore({...state,periods:[{...entry,period}]}));
  assert.throws(()=>T.restore({...state,periods:[entry,entry]}));
  assert.equal(T.schoolCount(state,date),2);
  assert.equal(T.nextSchoolDay(state,date),T.shift(date,1));
  assert.equal(T.nextLesson(state,date),null);
  assert.equal(T.bellTicket(state,when()),null);
  assert.deepEqual(T.reminders(state,when()),[]);
  const schedule=T.projection(state,date);
  const view=T.widgetStatus(schedule,when());
  assert.equal(view.status,"Без времени");
  assert.equal(view.title,entry.subject);
  assert.match(view.subtitle,/Урок № 1/);
  assert.equal(view.end,null);
  assert.equal(view.week[0].lessons,2);
  assert.deepEqual(view.rows.map(r=>r.from),["№ 1","№ 2"]);
  assert.ok(view.rows.every(r=>!r.past&&!r.hot));
  state.lessons.push({...entry,period:undefined,repeat:"once",id:T.uid(),from:"09:00",to:"09:45",teacher:""});
  const revised=T.projection(state,date);
  assert.equal(T.schoolCount(state,date),2);
  assert.deepEqual(T.widgetStatus(revised,when("09:10")).rows.map(r=>r.from),["09:00","№ 2"]);
  assert.equal(T.widgetStatus(revised,when("10:10")).status,"Без времени");
  state.lessons[0].ordinal=1;
  state.periods=state.periods.filter(r=>r.day!==date||r.period===2);
  assert.equal(T.schoolCount(T.restore(state),date),2);
  assert.equal(T.dayPeriods(state,date)[0].period,2);
});
test("write a five-week transition oracle for the Swift widget",()=>{
  const state=T.blank();
  const names=["Литература","Биология","Английский язык","Русский язык","Физическая культура","Обществознание","Химия","Алгебра","Информатика"];
  for(let n=0;n<5;n++)for(let i=0;i<names.length-n;i++){
    const d=T.shift(T.monday(date),n),start=490+i*55;
    state.lessons.push({id:T.uid(),subject:names[i],day:d,from:T.hhmm(start),to:T.hhmm(start+45),
      room:i%4?String(300+i):"",repeat:i===8?"even":"week",skip:i===4?[T.shift(d,7)]:[]});
  }
  state.holidays.push(T.shift(date,14),T.shift(date,22));
  state.periods=[{subject:"Музыка",day:T.shift(date,2),period:2,room:"А"},
    {subject:"География",day:T.shift(date,7),period:10,room:"212"}];
  state.settings.widgetTasks=true;
  state.tasks=Array.from({length:6},(_,i)=>({id:T.uid(),day:T.shift(date,i+1),subject:"Предмет "+i,done:false,star:i===1,text:"Упражнение"}));
  const schedule=T.projection(state,date),cases=[];
  for(let i=-1;i<=35;i++){
    const key=T.shift(date,i),items=schedule.days.find(d=>d.date===key)?.lessons||[];
    const checks=new Set([0,5,7*3600+22,15*3600,86399]);
    for(const lesson of items){
      if(lesson.period)continue;
      for(const field of ["from","to"])for(const delta of [-1,0,1])checks.add(60*T.minutes(lesson[field])+delta);
    }
    for(const second of checks){
      const at=T.localDate(key,"00:00");at.setSeconds(second);
      const v=T.widgetStatus(schedule,at);
      cases.push({offset:86400*i+second,status:v.status,title:v.title,room:v.room,number:v.number,
        seconds:v.end?Math.round((v.end-at)/1000):0,agenda:v.agendaLabel,shortNext:v.shortNext,rows:v.rows.map(r=>r.title),
        week:v.week.map(d=>d.lessons),total:v.totalTasks});
    }
  }
  assert(cases.length>=1000);
  const fs=require("node:fs");fs.mkdirSync("build",{recursive:true});
  fs.writeFileSync("build/transition-fixture.json",JSON.stringify({schedule,cases}));
});
test("locations in widget and reminders distinguish classrooms and named places",()=>{
  assert.equal(T.roomName("Б-12"),"каб. Б-12");
  assert.equal(T.roomName("314",true),"Каб. 314");
  assert.equal(T.roomName("спортзал",true),"Спортзал");
  assert.equal(T.roomName("актовый зал"),"актовый зал");
  const p=plan(false);p.days[0].lessons[0].room="спортзал";
  assert.equal(T.widgetStatus(p,T.localDate(date,"08:33")).subtitle,"08:30 – 09:15 · спортзал");
});
