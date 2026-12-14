"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/widget");
const {reconcile,coordinator}=require("../Integration/DiarySync");
const scope="learner_A";
const day="2026-12-14";
const lesson=(values={},key="l1")=>({kind:"lessons",key,row:{day,subject:"История",from:"09:00",to:"09:45",room:"210",...values}});
const task=(values={},key="t1")=>({kind:"tasks",key,row:{day,subject:"История",text:"Составить план",...values}});
const grade=(values={},key="g1")=>({kind:"grades",key,row:{day,subject:"История",note:"Тест",value:4,weight:2,...values}});
const removed=({kind,key})=>({kind,key,removed:true});
const packet=(...changes)=>({scope,changes});
const all=()=>packet(lesson(),task(),grade());
const blank=()=>({diary:T.blank()});
function memory(initial=blank()){
  let current=structuredClone(initial),revision=0;
  return {
    load:async()=>({revision,value:structuredClone(current)}),
    commit:async(rev,next,signal)=>{
      if(signal.aborted||rev!==revision)return false;
      current=structuredClone(next);revision++;return true;
    },
    edit(fn){fn(current.diary);revision++;},
    get version(){return revision;},
    get state(){return structuredClone(current);}
  };
}
test("a successful adapter callback pulls all categories once and publishes compatible widget data",async()=>{
  const local=blank();local.diary.settings.widget=true;
  const store=memory(local),sync=coordinator(store);
  await assert.rejects(sync.refresh(),/нет подключения/i);
  let reads=0;
  const report=await sync.authorized(scope,async()=>{reads++;return all();});
  assert.equal(report.added,3);assert.equal(reads,1);assert.equal(store.version,1);
  const a=store.state;
  assert.equal(a.diary.lessons[0].room,"210");
  assert.equal(a.diary.grades[0].weight,2);
  assert.equal(a.diary.tasks[0].text,"Составить план");
  assert.equal(T.projection(a.diary,day,true).days[0].lessons[0].subject,"История");
  assert.equal((await sync.refresh()).unchanged,3);assert.equal(store.version,1);
  assert.deepEqual(store.state,a);
  assert.equal(reads,2);
});
test("changes replace the original rows, keep local flags and never discard records outside a returned date range",async()=>{
  const original=(await reconcile(blank(),scope,all())).value;
  const first=original.diary;
  first.tasks[0].done=first.tasks[0].star=true;
  const res=await reconcile(original,scope,packet(
    lesson({room:"405",from:"09:05",to:"09:50"}),
    task({day:"2026-12-16",text:"Добавить схему"}),grade({value:5,weight:3})
  ));
  const updated=res.value.diary;
  assert.equal(res.count.updated,3);assert.equal(updated.lessons[0].room,"405");
  for(const key of ["lessons","tasks","grades"]){
    assert.equal(updated[key].length,1);assert.equal(updated[key][0].id,first[key][0].id);
  }
  assert.equal(updated.tasks[0].text,"Добавить схему");assert.equal(updated.tasks[0].day,"2026-12-16");
  assert(updated.tasks[0].done&&updated.tasks[0].star);
  assert.equal(updated.grades[0].value,5);assert.equal(first.grades[0].value,4);
  const partial=await reconcile(res.value,scope,packet(lesson({room:"408"})));
  assert.deepEqual(partial.value.diary.grades,updated.grades);assert.deepEqual(partial.value.diary.tasks,updated.tasks);
  assert.deepEqual((await reconcile(partial.value,scope,packet())).value,partial.value);
});
test("an existing local copy is matched once and equal marks from different tests remain distinct",async()=>{
  const local=blank();
  local.diary.grades.push({id:"manual",...grade().row});
  const read=await reconcile(local,scope,packet(grade(),grade({},"g2")));
  assert.equal(read.count.added,1);assert.equal(read.count.matched,1);
  assert.equal(read.value.diary.grades.length,2);
  const after=await reconcile(read.value,scope,packet(removed(grade()),removed(grade({},"g2"))));
  assert.equal(after.count.removed,1);assert.equal(after.count.detached,1);
  assert.equal(after.value.diary.grades[0].id,"manual");
  assert.deepEqual(after.value.diary,local.diary);
});
test("school withdrawals protect annotations, edits and locally removed tasks",async()=>{
  const {value}=await reconcile(blank(),scope,all());
  value.diary.tasks[0].star=true;
  value.diary.lessons[0].teacher="Моя заметка";
  const incoming=await reconcile(value,scope,packet(lesson({room:"404"})));
  assert.equal(incoming.count.conflicts,1);
  assert.equal(incoming.value.diary.lessons[0].teacher,"Моя заметка");
  const after=await reconcile(value,scope,packet(removed(lesson()),removed(task()),removed(grade())));
  assert.equal(after.count.removed,1);assert.equal(after.count.detached,2);
  assert.equal(after.value.diary.tasks.length,1);assert.equal(after.value.diary.lessons.length,1);
  value.diary.tasks=[];
  const again=await reconcile(value,scope,packet(task()));
  assert.equal(again.count.conflicts,1);assert.equal(again.value.diary.tasks.length,0);
});
test("wrong student, unrecognized fields, duplicated references or one invalid grade abort the entire transfer",async()=>{
  const start=(await reconcile(blank(),scope,all())).value;
  const saved=JSON.stringify(start);
  for(const batch of [
    {scope:"learner_B",changes:[lesson()]},packet(task(),removed(task())),packet({...grade(),kind:"profile"}),
    packet(lesson({room:"302"}),grade({value:9})),packet(task({star:true})),packet(task({done:true})),
    packet(lesson({day:"2026-02-31"})),packet(lesson({from:"10:05",to:"09:14"})),
    packet(lesson({repeat:"week"})),packet(task({text:""})),packet(grade({note:"a".repeat(501)})),
    packet(grade({},"")),packet({kind:"grades",key:"g1",removed:true,row:{}}),
    {...all(),extra:"do not persist unrecognized fields"}
  ]){
    await assert.rejects(reconcile(start,scope,batch));
    assert.equal(JSON.stringify(start),saved);
  }
  const store=memory(start),sync=coordinator(store);
  let calls=0;
  await assert.rejects(sync.authorized("learner_B",async()=>{calls++;return all();}),/другого ученика/);
  assert.equal(calls,0);assert.equal(store.version,0);
  const broken=structuredClone(start);
  broken.link.records.push(broken.link.records[0]);
  await assert.rejects(reconcile(broken,scope,all()));
});
test("repeated wake events share one read, logout invalidates delayed results",async()=>{
  const store=memory(),sync=coordinator(store);
  let finish,calls=0;
  const pending=new Promise(resolve=>{finish=resolve;});
  const a=sync.authorized(scope,async()=>{calls++;return pending;});
  const b=sync.refresh();
  assert.equal(a,b);await Promise.resolve();
  sync.end();finish(all());
  await assert.rejects(a,/завершено/);
  assert.equal(calls,1);assert.equal(store.version,0);
  assert.equal((await sync.authorized(scope,async()=>all())).added,3);
  assert.equal(store.version,1);
});
test("offline and save failures leave local records and index intact and permit retry",async()=>{
  const store=memory(),sync=coordinator(store);
  let err=true;
  await assert.rejects(sync.authorized(scope,async()=>{if(err)throw Error("offline");return all();}),/offline/);
  assert.equal(store.version,0);
  const commit=store.commit;store.commit=async()=>{throw Error("write");};err=false;
  await assert.rejects(sync.refresh(),/write/);assert.deepEqual(store.state,blank());
  store.commit=commit;
  const result=await sync.refresh();assert.equal(result.added,3);assert.equal(store.version,1);
});
test("a local edit racing the write is preserved without issuing another read",async()=>{
  const store=memory(),sync=coordinator(store);
  const save=store.commit;let n=0,reads=0;
  store.commit=async(...args)=>{
    if(!n++)store.edit(s=>{s.profile.name="Тест";s.tasks.push({...task({text:"Личный план"}).row,id:"own",done:false,star:true});});
    return save(...args);
  };
  await sync.authorized(scope,async()=>{reads++;return all();});
  assert.equal(n,2);assert.equal(reads,1);
  assert.equal(store.state.diary.profile.name,"Тест");
  assert.equal(store.state.diary.tasks.length,2);assert.equal(store.state.diary.tasks[0].text,"Личный план");
  store.commit=async()=>false;
  await assert.rejects(sync.authorized(scope,async()=>packet(grade({value:5}))),/изменился/);
  assert.equal(store.state.diary.grades[0].value,4);
});
test("a full synthetic term stays idempotent and a corrupt tail cannot produce a partial write",async()=>{
  const days=Array.from({length:92},(_,n)=>T.shift(day,-n));
  const subjects=["Химия","История","Биология","Информатика","География","Литература","Алгебра"];
  const changes=[];
  for(const d of days)for(const [i,subject] of subjects.entries()){
    const k=d+"_"+i;
    changes.push(lesson({day:d,subject,from:T.hhmm(480+55*i),to:T.hhmm(525+55*i)},k));
    changes.push(task({day:d,subject},k));
    changes.push(grade({day:d,subject},k));
  }
  const {value,count}=await reconcile(blank(),scope,packet(...changes));
  assert.equal(count.added,1932);
  const again=await reconcile(JSON.parse(JSON.stringify(value)),scope,packet(...changes.reverse()));
  assert.equal(again.changed,false);assert.equal(again.count.unchanged,1932);assert.deepEqual(again.value,value);
  const store=memory();
  await assert.rejects(coordinator(store).authorized(scope,async()=>packet(...changes,grade({weight:0},"bad"))));
  assert.deepEqual(store.state,blank());assert.equal(store.version,0);
});
test("an existing recurring timetable covers the right weekdays but never a skipped lesson",async()=>{
  const existing=blank();
  existing.diary.lessons.push({...lesson().row,repeat:"week",id:"weekly",teacher:"",skip:["2026-12-21"]});
  const result=await reconcile(existing,scope,packet(
    lesson(),lesson({day:"2026-12-21"},"replacement"),
    lesson({day:"2026-12-28",subject:"Химия"},"different")
  ));
  assert.equal(result.count.unchanged,1);assert.equal(result.count.added,1);
  assert.equal(result.count.conflicts,1);
  assert.deepEqual(result.value.diary.lessons[0],existing.diary.lessons[0]);
  assert.equal(T.dayLessons(result.value.diary,day).length,1);
  assert.equal(T.dayLessons(result.value.diary,"2026-12-21")[0].repeat,"once");
});
test("a new authorization invalidates the response belonging to the former user",async()=>{
  const store=memory(),sync=coordinator(store);
  let deliver;
  const late=new Promise(resolve=>{deliver=resolve;});
  const original=sync.authorized(scope,async()=>late);
  await Promise.resolve();
  await sync.authorized("learner_B",async()=>({scope:"learner_B",changes:[grade({value:3})]}));
  deliver(all());
  await assert.rejects(original,/завершено/);
  assert.equal(store.version,1);assert.equal(store.state.link.scope,"learner_B");
  assert.equal(store.state.diary.grades[0].value,3);
  assert.equal(store.state.diary.lessons.length,0);
});
test("cancelling a large initial transfer during normalization never publishes a partial diary",async()=>{
  const controller=new AbortController();
  const local=blank();
  const input=packet(...Array.from({length:450},(_,i)=>task({text:"Тема "+i},"key_"+i)));
  const result=reconcile(local,scope,input,controller.signal);
  controller.abort();
  await assert.rejects(result,/завершено/);
  assert.deepEqual(local,blank());
  await assert.rejects(reconcile(local,scope,input,controller.signal),/завершено/);
});

test("an explicit lesson number survives a second source without bells or slot labels",async()=>{
  const base=(await reconcile(blank(),scope,packet(lesson()))).value;
  const order=(await reconcile(base,scope,packet(lesson({ordinal:2}))));
  assert.equal(order.count.updated,1);
  assert.equal(order.value.diary.lessons[0].ordinal,2);
  const same=await reconcile(order.value,scope,packet(lesson()));
  assert.equal(same.changed,false);
  const revised=await reconcile(order.value,scope,packet(lesson({room:"150"})));
  assert.equal(revised.value.diary.lessons[0].ordinal,2);
  assert.equal(revised.value.diary.lessons.length,1);
  await assert.rejects(reconcile(base,scope,packet(lesson({ordinal:0}))));
});
