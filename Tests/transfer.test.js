"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/transfer");
const day="2026-12-10";
const parse=(text,kind="lessons",base=day)=>T.parseText(text,kind,base,"once",day);
test("split time ranges, separate numbers and rooms, multiple classes",()=>{
  const text="Чт, 10 декабря\n1\n08:30\n09:15\nАлгебра\nКаб. № 12\nБиология\n09.25\n10.10\nАудитория 115\n3 урок 10.20 – 11.05 Литература, 306\n11:15\nАнглийский язык\n12:00";
  const parsed=parse(text);assert.deepEqual(parsed.issues,[]);
  assert.deepEqual(parsed.rows.map(r=>[r.subject,r.from,r.to,r.room]),[
    ["Алгебра","08:30","09:15","12"],["Биология","09:25","10:10","115"],
    ["Литература","10:20","11:05","306"],["Английский язык","11:15","12:00",""]]);
  assert(parsed.rows.every(r=>r.day===day));
});
test("distinguish a dotted OCR time from a day and month",()=>{
  const parsed=parse("10.10 – 10.55 Физика\n10.12 11:10—11:55 Алгебра\n11.12\n12:15–13:00 История");
  assert.deepEqual(parsed.issues,[]);
  assert.deepEqual(parsed.rows.map(x=>[x.day,x.from,x.to]),[[day,"10:10","10:55"],[day,"11:10","11:55"],["2026-12-11","12:15","13:00"]]);
});
test("absolute and relative school dates across a year change",()=>{
  assert.equal(T.parseDay("Чт, 10 декабря 2026 г.",day),day);
  assert.equal(T.parseDay("Понедельник, 4 января",day),"2027-01-04");
  assert.equal(T.parseDay("31.12","2027-01-03"),"2026-12-31");
  assert.equal(T.parseDay("31.09.2026",day),null);
  const x=parse("Завтра\nГеография: карта\nСегодня\nИстория: даты","tasks","2026-12-11");
  assert.deepEqual(x.rows.map(r=>r.day),["2026-12-11",day]);
});
test("a broken date cannot silently send homework to a preceding day",()=>{
  const p=parse("10.12\nАлгебра: 15\n31.02.2026\nБиология: таблица\n12.12\nХимия: глава","tasks");
  assert.equal(p.issues.length,2);
  assert.deepEqual(p.rows.map(r=>r.subject),["Алгебра","Химия"]);
});
test("homework screenshot conventions, tabs and exercise lines",()=>{
  const x=parse("Физика\nД/з: Составить таблицу\nБиология\nДомашнее задание\nВыучить свойства\nРусский язык\nУпр. 88\nИстория\tПараграф 8","tasks");
  assert.deepEqual(x.issues,[]);
  assert.deepEqual(x.rows.map(r=>r.text),["Составить таблицу","Выучить свойства","Упр. 88","Параграф 8"]);
  const ambiguous=parse("История\nАлгебра: прочитать","tasks");
  assert.equal(ambiguous.issues.length,1);assert.equal(ambiguous.rows[0].subject,"Алгебра");
});
test("separate grade rows, comma lists, weights, and invalid numbers",()=>{
  const x=parse("Русский язык:\n5 4 5×2\nФизика\n5 х 3, 5\nАлгебра: 4×11\nХимия 0 4\nБиология: 5 6","grades");
  assert.equal(x.issues.length,3);
  assert.deepEqual(x.rows.map(r=>[r.value,r.weight]),[[5,1],[4,1],[5,2],[5,3],[5,1]]);
  assert.equal(x.rows[4].subject,"Физика");
});
