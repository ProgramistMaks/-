"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../App/Web/core");
require("../App/Web/transfer");require("../App/Web/school");
const day="2026-12-14";
const parse=(text,s=T.blank(),base=day)=>T.reviewSchool(s,text,base,day);
const card="Расписание\nПн, 14 декабря\n1\n08:30–09:15\nАлгебра\nКаб. 304\nДЗ: § 12, № 74\nОценка 5×2\n09:25–10:10 Биология каб. 201\nДомашнее задание\nВыучить тему\nЗадано на 15.12";
test("review a school day before persisting, import, omit grades and re-import",()=>{
  const state=T.blank(),p=parse(card,state);
  assert.deepEqual(p.issues,[]);
  assert.equal(p.rows.length,5);
  assert.equal(state.tasks.length,0);
  const a=T.insertSchool(state,p.rows.filter(r=>r.schoolKind!=="grades"));
  assert.equal(a.grades.length,0);
  assert.deepEqual(a.lessons.map(r=>[r.subject,r.room,r.repeat]),[["Алгебра","304","once"],["Биология","201","once"]]);
  assert.deepEqual(a.tasks.map(r=>[r.subject,r.day,r.text]),[["Алгебра",day,"§ 12, № 74"],["Биология","2026-12-15","Выучить тему"]]);
  assert(!JSON.stringify(a).includes("schoolKind"));
  const b=parse(card,a);assert.equal(b.duplicates,4);assert.equal(b.rows.length,1);
  const c=T.insertSchool(a,b.rows);assert.equal(c.grades[0].weight,2);
  assert.equal(parse(card,c).rows.length,0);
});
test("quoted CSV, tab-separated data, optional columns and a repeated header",()=>{
  const text="Дата;Время;Предмет;Кабинет;Домашнее задание;Оценка;Вес\n14.12.2026;08:10–09:00;Чтение;7а;\"Прочитать; рассказ \"\"Снег\"\"\";4;3\n;09:05–09:50;История;6;нет;;\nПредмет\tНачало\tОкончание\tД/З\tОценки\nИнформатика\t10:00\t10:45\tЗадача 12\t5 5 4";
  const p=parse(text);assert.deepEqual(p.issues,[]);
  const a=T.insertSchool(T.blank(),p.rows);
  assert.equal(a.tasks[0].text,'Прочитать; рассказ "Снег"');
  assert.equal(a.lessons.length,3);assert.equal(a.tasks.length,2);
  assert.deepEqual(a.grades.map(r=>[r.value,r.weight]),[[4,3],[5,1],[5,1],[4,1]]);
  assert.equal(parse(text,a).rows.length,0);
});
test("camera fragments, overlapping screenshots, recurring lesson, collision on a specific day",()=>{
  const state=T.blank();
  state.lessons.push(T.cleanRow("lessons",{id:"same",day,subject:"Алгебра",from:"08:30",to:"09:15",repeat:"week"}));
  const p=parse(card+"\n\n"+card+"\n2. 09:35–10:20 Биофизика",state);
  assert.equal(p.issues.length,1);assert.match(p.issues[0].message,/Одновременно/);
  const a=T.insertSchool(state,p.rows);
  assert.equal(a.lessons.length,2);assert.equal(a.tasks.length,2);assert.equal(a.grades.length,1);
});
test("invalid calendar days and ambiguous records never inherit the preceding date",()=>{
  const p=parse("10.12\nИстория\nД/з: схема\n31.02.2026\nБиология\nОценка: 5\n15.12\nФизика\nОценка: 4\n14.12\nАлгебра\nОценка: 0");
  assert.deepEqual(p.rows.map(r=>r.subject),["История"]);
  assert(p.issues.length>=4);
  const q=parse("Дата;Предмет;Оценка\n11.12;Физика;5\n31.09;Химия;4\n;Математика;5\n12.12;Русский язык;4");
  assert.deepEqual(q.rows.map(r=>r.subject),["Физика","Русский язык"]);
  assert.equal(q.issues.length,2);
});
test("Windows-1251, UTF-8 BOM, UTF-16 and invalid binary documents",()=>{
  const arr=Uint8Array.of(0xd4,0xe8,0xe7,0xe8,0xea,0xe0);
  assert.equal(T.decodeSchool(arr),"Физика");
  assert.equal(T.decodeSchool(new TextEncoder().encode("\ufeffАлгебра")),"Алгебра");
  assert.equal(T.decodeSchool(Buffer.from("\ufeffИстория","utf16le")),"История");
  for(const s of ["%PDF-1.6","PK\u0003\u0004","<html>text</html>","\u0000binary"]){
    assert.throws(()=>T.decodeSchool(new TextEncoder().encode(s)));
  }
  assert.throws(()=>T.decodeSchool(new Uint8Array(2100000)));
  assert.throws(()=>parse("Строка\n".repeat(1501)));
});
test("unsupported rows, negative duration and invalid marks require explicit correction",()=>{
  const p=parse("Предмет;Время;Оценка;ДЗ\nХимия;10:30–10:00;6;стр. 24\nБиология;10:30–11:15;4;=FOO()\nФизика;09:00–09:15;5\nИнформатика;10:45–11:20;4;\"без конца");
  assert.equal(p.issues.length,5);
  assert.deepEqual(p.rows.map(r=>r.schoolKind),["lessons","tasks","grades"]);
  assert.equal(p.rows[1].text,"стр. 24");
});
test("school app split times with teacher-free homework and marks",()=>{
  const p=parse("Вчера\n08:30\nРусский язык\n09:15\nкаб. 103\nОтметка\n5\nФизика\n9:20\n10:05\nД/з\nНарисовать схему\n№ 8\nОценка: 4 (вес 3)");
  assert.deepEqual(p.issues,[]);assert.equal(p.rows.length,5);
  assert.equal(p.rows[2].text,"Нарисовать схему\n№ 8");
  assert.equal(p.rows[4].weight,3);
  assert(p.rows.every(r=>r.day==="2026-12-13"));
});
test("separate School app screens retain each selected day, classroom and due date",()=>{
  const text=[
    "13:14\nРасписание\n17\nср\n18\nчт\n19\nпт\nсегодня\nПеремена\nсейчас\nФизическая культура\n13:20–14:00 спортзал\nПосле школы\nТанцы\n16:00–17:00\nНовое событие",
    "13:14\nНа завтра, 18 апреля\nБиология\nЗадание\nЗаписать в тетрадь названия\nтрёх крупных рек\nМатериалы от учителя\nДополнительно\n0,1 МБ\nОбразовательный контент\nЧеловек",
    "Получена вчера, 16 апреля\nГеометрия\nКонтрольная работа\n5\n2\nСтатистика по классу\nзакрыть\n5\n9 учеников\n45%\n4\n6 учеников",
    "Расписание\nФизика\n09:20–10:05\nКАБ. 101\nЛитература\n10:20–11:05 каб. 201"
  ].join("\n\n— Следующий документ —\n\n");
  const p=T.reviewSchool(T.blank(),text,"2026-04-17","2026-04-17");
  assert.deepEqual(p.issues,[]);
  const a=T.insertSchool(T.blank(),p.rows);
  assert.deepEqual(a.lessons.map(r=>[r.subject,r.room,r.day]).sort(),[
    ["Литература","201","2026-04-17"],["Физика","101","2026-04-17"],["Физическая культура","спортзал","2026-04-17"]
  ]);
  assert.deepEqual(a.tasks.map(r=>[r.subject,r.day,r.text]),[["Биология","2026-04-18","Записать в тетрадь названия трёх крупных рек"]]);
  assert.deepEqual(a.grades.map(r=>[r.subject,r.value,r.weight,r.day]),[["Геометрия",5,2,"2026-04-16"]]);
});
test("grade details require a source heading and valid type, unrelated numbers are not marks",()=>{
  for(const s of ["Геометрия\nКонтрольная работа\n5\n2","Получена вчера\nИстория\nСтатистика по классу\n5\n3","Получена завтра\nЛитература\nСочинение\n5\n2","Получена вчера\nАлгебра\nПропущенные уроки\n5\n1"]){
    assert.equal(parse(s).rows.length,0);
  }
  const p=parse("Получена вчера\nФизика\nТест\n4\nСтатистика по классу\n5\n4\n3\n2\n1");
  assert.equal(p.rows.length,1);assert.equal(p.rows[0].weight,1);
});
test("numeric dates before split clocks stay dates, headings and captions do not become subjects",()=>{
  const p=parse("10.12\n08:30\n09:15\nФизика\nспортзал\nМатематика\n10:10–10:55\n209\nЗадание\nПримеры 1–3\nВыполнено");
  assert.deepEqual(p.issues,[]);
  assert.deepEqual(p.rows.map(r=>[r.schoolKind,r.subject,r.room||r.text]),[
    ["lessons","Физика","спортзал"],["lessons","Математика","209"],["tasks","Математика","Примеры 1–3"]
  ]);
  assert(p.rows.every(r=>r.day==="2026-12-10"));
});
test("a missing task and an invalid date do not take text from following screenshots",()=>{
  const p=parse("На завтра, 32 декабря\nИстория\nЗадание\nНайти дату\n— Снимок 2 —\nХимия\nЗадание\nМатериалы от учителя\nОтветы\n— Снимок 3 —\nГеография\nЗадание\nНарисовать план");
  assert.equal(p.rows.length,1);assert.equal(p.rows[0].subject,"География");assert.equal(p.rows[0].day,day);
});
test("overlap across images deduplicates individual tasks and augments a previously missing room",()=>{
  const p=parse("13:30–14:15 Алгебра\nДЗ: 25\nОценка: 5\n— Снимок 2 —\n13:30–14:15 Алгебра каб. 103\nДЗ: 25\n— Снимок 3 —\nАлгебра\nЗадание\n25");
  assert.deepEqual(p.rows.map(r=>r.schoolKind),["lessons","tasks","grades"]);
  assert.equal(p.rows[0].room,"103");
  assert.equal(p.duplicates,3);assert.deepEqual(p.issues,[]);
  const a=T.insertSchool(T.blank(),p.rows);
  const review=parse("13:30–14:15 Алгебра каб. 204",a);
  assert.equal(review.rows.length,0);
  assert.match(review.issues[0].message,/Кабинеты не совпадают/);
  assert.equal(a.lessons[0].room,"103");
});
test("mark counts are preserved per work type, not added repeatedly for overlapping screenshots",()=>{
  const p=parse("Получена вчера\nИстория\nДиктант\n5\n— Снимок 2 —\nПолучена вчера\nИстория\nПроект\n5\n— Снимок 3 —\nПолучена вчера\nИстория\nПроект\n5");
  assert.deepEqual(p.rows.map(r=>[r.value,r.note]),[[5,"Диктант"],[5,"Проект"]]);
  const q=parse("Математика\nОценки\n5 4\n— Снимок 2 —\nМатематика\nОценки: 5 5 4");
  assert.deepEqual(q.rows.map(r=>r.value),[5,4,5]);
  assert.equal(q.duplicates,2);assert.deepEqual(q.issues,[]);
  const r=parse("Предмет;Оценка;Вид работы;Вес\nАнглийский 2;5;Ответ у доски;2");
  assert.deepEqual(r.rows.map(x=>[x.subject,x.note,x.weight]),[["Английский 2","Ответ у доски",2]]);
});
test("relative schedule headings and separate events with equal marks are not combined",()=>{
  const p=parse("Расписание на сегодня\n08:30–09:15 Химия\nОценка: 4\n09:30–10:15 Химия\nОценка: 4\nРасписание на завтра\n08:30–09:15 Биология");
  assert.deepEqual(p.issues,[]);assert.equal(p.rows.length,5);
  assert.equal(p.rows.at(-1).day,T.shift(day,1));
});
test("sign-in prompts cannot be mistaken for school material, lesson text is allowed",()=>{
  for(const s of ["Вход в Госуслуги","ВВЕДИТЕ ПАРОЛЬ","Введите код из СМС","Код подтверждения","Пароль\nЗабыли пароль?",
      "Госуслуги\nПодтвердите вход","https://esia.gosuslugi.ru/"]){
    assert.equal(T.looksLikeSignIn(s),true,s);
  }
  for(const s of ["Госуслуги Моя школа\nФизика\n08:30–09:15","Информатика\nДЗ: Как устроен код программы?",
      "Информатика\nЗадание\nНапишите код для поиска элементов массива"]){
    assert.equal(T.looksLikeSignIn(s),false,s);
  }
});
