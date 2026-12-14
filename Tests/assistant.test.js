"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/transfer");
require("../App/Web/assistant");
const day="2026-12-10",now=T.localDate(day,"09:40");
const school=()=>({...T.blank(),lessons:T.parseText("Чт\n09:30–10:15 Алгебра\n11:15–12:00 История\nПт\n10:20–11:05 Английский язык каб. 7","lessons",day).rows});
test("local commands stage a draft without editing the diary",()=>{
  const s=school(),before=JSON.stringify(s),a=q=>T.answer(s,q,now);
  const t=a("Запиши важное ДЗ по алгебре на завтра: № 214, 215");
  assert(t.action==="draft"&&t.draft.kind==="tasks"&&t.draft.draft.star);
  assert.equal(t.draft.draft.subject,"Алгебра");assert.equal(t.day,T.shift(day,1));
  assert.equal(t.draft.draft.text,"№ 214, 215");
  assert.equal(a("Запиши задание по истории к следующему уроку: Глава 7").day,"2026-12-17");
  assert.equal(a("Запиши домашку по английскому на понедельник: Read the book").day,"2026-12-14");
  const g=a("Запиши оценку по истории за вчера: 4×2").draft;
  assert.equal(g.day,"2026-12-09");assert.equal(g.draft.weight,2);assert.equal(g.draft.value,4);
  const l=a("Добавь урок на завтра: 10:20–11:05 Физика каб. 12");
  assert.equal(l.draft.draft.room,"12");assert.equal(l.draft.draft.repeat,"once");
  assert.match(l.text,/Английский язык/);assert.match(l.text,/Измени время/);
  assert.equal(JSON.stringify(s),before);
});
test("bad input and unsupported commands cannot generate a saved record",()=>{
  const s=school();
  for(const q of ["Запиши оценку по алгебре на завтра: 5","Запиши оценку по истории: 5 5",
    "Добавь урок на 31.02.2027: 09:00–09:45 История","Создай задание","Добавь урок: 10:30 Физика",
    "Запиши ДЗ по биологии к следующему уроку: тест","Удали все оценки"]){
    assert.equal(T.answer(s,q,now).draft,undefined,q);
  }
  assert.equal(T.answer(T.blank(),"Запиши ДЗ по алгебре на завтра: № 214",now).draft.subject,"Алгебра");
});
