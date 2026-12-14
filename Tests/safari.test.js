"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const base=path.join(__dirname,"..","Safari","Resources");
const source=f=>fs.readFileSync(path.join(base,f),"utf8");
const {dateKey,marks,isSite}=require("../Safari/Resources/reader");
test("Safari is confined to the SGO site, never login, third party frames or wildcard sites",()=>{
  const m=JSON.parse(source("manifest.json"));
  assert.deepEqual(m.permissions,["nativeMessaging"]);
  assert.deepEqual(m.content_scripts.flatMap(s=>s.matches),["https://sgo.volganet.ru/*"]);
  assert.equal(m.content_scripts[0].all_frames,false);
  for(const field of ["host_permissions","externally_connectable","web_accessible_resources","optional_permissions"])assert.equal(m[field],undefined);
  for(const item of m.content_scripts[0].js.concat([...m.background.scripts,"popup.js"])){
    const js=source(item);
    assert.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|document\.cookie|innerHTML|outerHTML|WebSocket|eval)\b/);
  }
  assert.ok(isSite("https://sgo.volganet.ru/diary/"));
  for(const url of ["https://sgo.volganet.ru/authorize/login","https://sgo.volganet.ru/esia","https://sgo.volganet.ru/diary#sign-in","https://sgo.volganet.ru:9001/diary","http://sgo.volganet.ru/diary","https://sgo.volganet.ru.example.com/diary","https://esia.gosuslugi.ru/","https://www.gosuslugi.ru/school","bad"]){
    assert.equal(isSite(url),false,url);
  }
});
test("day headings use Volgograd dates and reject ambiguous or impossible days",()=>{
  const parse=text=>dateKey(text,"2026-12-14");
  for(const text of ["понедельник, 14 декабря","ПН. 14.12.2026","14.12.26 (Пн)","14 дек.","14 декабря 2026 г.","2026-12-14","Сегодня","Дата: 14/12","14.12.2026, понедельник"])assert.equal(parse(text),"2026-12-14",text);
  for(const wrong of ["вторник, 14 декабря","31.11.26","29.02.2026","14","Ср","01.06","2110-12-14","15:45","декабрь","14–20 декабря","14.13.26","13.00.26",""]){
    assert.equal(parse(wrong),"",wrong);
  }
  assert.equal(parse("завтра"),"2026-12-15");
  assert.equal(parse("1 января"),"2027-01-01");
  assert.equal(dateKey("31 декабря","2027-01-01"),"2026-12-31");
  assert.equal(dateKey("четверг, 29 февраля","2024-02-28"),"2024-02-29");
});
test("marks preserve multiplicity and weight, never average or attendance",()=>{
  assert.deepEqual(marks("5 / 4×2, 5"),[{value:5,weight:1},{value:4,weight:2},{value:5,weight:1}]);
  assert.deepEqual(marks("Оценка: 4 (вес 3)"),[{value:4,weight:3}]);
  for(const value of ["4.98","Н","4,80","Б","2-5","5+","5*11","54"])assert.equal(marks(value),null);
  assert.equal(marks("5","3.4"),null);
  assert.deepEqual(marks("4","2"),[{value:4,weight:2}]);
});
test("only an ordinary top-level SGO tab may send a page. Only the extension popup reads totals",async()=>{
  let handle;
  const calls=[];
  const runtime={id:"test",getURL:leaf=>"safari-web-extension://test/"+leaf,onMessage:{addListener:fn=>handle=fn},
    sendNativeMessage:async(id,message)=>{calls.push(JSON.parse(JSON.stringify(message)));return {accepted:true};}};
  vm.runInNewContext(source("background.js"),{browser:{runtime},URL});
  const tab={id:"test",frameId:0,tab:{incognito:false},url:"https://sgo.volganet.ru/diary"};
  const push={action:"push",ticket:"a".repeat(36),page:{changes:[]}};
  for(const item of [{tab:null},{frameId:1},{id:"foreign"},{tab:{incognito:true}},{url:"https://sgo.volganet.ru/authorize"},{url:"https://www.gosuslugi.ru/school"},{url:runtime.getURL("popup.html")}]){
    assert.equal(handle(push,{...tab,...item},()=>{}),false);
  }
  for(const req of [{action:"enable"},{action:"summary"},{action:"push",ticket:"none"},{...push,page:{changes:Array(421)}},{...push,page:{changes:["a".repeat(360000)]}}])assert.equal(handle(req,tab,()=>{}),false);
  assert.equal(calls.length,0);
  assert.ok(await new Promise(r=>handle({action:"state",extra:"ignored"},tab,r)));
  assert.ok(await new Promise(r=>handle(push,tab,r)));
  assert.ok(await new Promise(r=>handle({action:"summary"},{url:runtime.getURL("popup.html"),id:"test"},r)));
  assert.deepEqual(calls,[{action:"state"},push,{action:"summary"}]);
});
