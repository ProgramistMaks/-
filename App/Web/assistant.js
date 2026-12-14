/* An offline query engine. It answers only from the user's diary. */
(function(global){
"use strict";
const T=global.Takt;
const {dayKey,shift,weekday,norm,active,dayLessons,current,average,fixed,labelDate,remaining}=T;
const askExamples=["Что задано на завтра?","Какой следующий урок?","Сколько пятёрок нужно?","Когда закончатся уроки?"];
const stem=s=>norm(s).replace(/(ами|ого|ому|ему|ие|ию|ии|ия|ий|ый|ой|ая|ые|ом|ам|у|е|а|я|и|ы|ю)$/u,"");
const weekWords=["понедельник","вторник","сред","четверг","пятниц","суббот","воскресен"];
function subjectFor(state,text){
  const words=norm(text).split(/[^\p{L}\d]+/u).filter(Boolean);
  return T.subjects(state).map(s=>{
    const token=norm(s).split(" ").filter(t=>t!=="язык"&&t.length>=2);
    return {s,score:token.reduce((sum,t)=>sum+Number(words.some(w=>w===t||stem(w)===stem(t)||(w.length>=4&&t.startsWith(w))||(w==="физра"&&t.startsWith("физкульт")))),0)};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score)[0]?.s;
}
const subjectsByCase=new Map([
  ["алгебре","Алгебра"],["геометрии","Геометрия"],["математике","Математика"],["русскому","Русский язык"],
  ["русскому языку","Русский язык"],["истории","История"],["литературе","Литература"],["физике","Физика"],
  ["физкультуре","Физкультура"],["биологии","Биология"],["химии","Химия"],["географии","География"],
  ["английскому языку","Английский язык"],["английскому","Английский язык"],["информатике","Информатика"],
  ["обществознанию","Обществознание"],["музыке","Музыка"],["технологии","Технология"],["труду","Труд"]
]);
function draft(state,text,today){
  const command=text.trim().match(/^(?:добавь|запиши|запомни|создай)\s+(важное\s+|важную\s+)?(д\/?з|домашку|задание|оценку|урок)(?=\s|[:,]|$)\s*(.*)$/iu);
  if(!command)return null;
  const kind=norm(command[2])==="урок"?"lessons":norm(command[2])==="оценку"?"grades":"tasks";
  const sample={lessons:"Добавь урок на завтра: 10:20–11:05 Физика каб. 7",grades:"Запиши оценку по истории: 5×2",tasks:"Запиши ДЗ по алгебре на завтра: № 214"}[kind];
  const example=()=>({text:"Нужны предмет и "+(kind==="tasks"?"текст задания":kind==="grades"?"одна оценка":"время урока")+". Например, «"+sample+"»."});
  const body=command[3].trim(),split=body.indexOf(":");
  if(split<0)return example();
  let label=body.slice(0,split).trim(),content=body.slice(split+1).trim();
  if(!content)return example();
  let day=kind==="tasks"?shift(today,1):today;
  const date=label.match(/(?:^|\s+)(?:(?:на|за|в|к)\s+)?(сегодня|послезавтра|завтра|вчера|следующ(?:ему|ий)\s+урок(?:у)?|понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье|\d\d?[./]\d\d?(?:[./]\d{2,4})?|\d{4}-\d\d-\d\d|\d\d?\s+[а-яё]{3,8}(?:\s+\d{4})?)$/iu);
  if(date)label=label.slice(0,date.index).trim();
  const raw=label.replace(/^по\s+/iu,"").trim();
  const name=subjectFor(state,raw)||subjectsByCase.get(norm(raw))||T.upper(raw);
  if(date){
    const value=norm(date[1]),idx=weekWords.findIndex(prefix=>value.startsWith(prefix));
    if(value.startsWith("следующ")){
      if(!name)return example();
      day=T.nextLesson(state,today,name)?.day;
      if(!day)return {text:"Не нашёл следующий урок по этому предмету. Укажи дату или добавь урок в расписание."};
    }else if(idx>=0)day=shift(today,(idx-weekday(today)+7)%7);
    else day=value==="послезавтра"?shift(today,2):T.parseDay(value,today);
    if(!day)return {text:"Не разобрал дату. Напиши её в формате 12.09.2026."};
  }
  if(kind==="grades"&&day>today)return {text:"Оценку можно записать за сегодня или прошлый день."};
  const source=name?name+(kind==="lessons"?" ":": ")+content:content;
  const parsed=T.parseText(source,kind,day,"once",today);
  if(parsed.issues.length||parsed.rows.length!==1)return example();
  const row=parsed.rows[0];
  if(kind==="tasks")row.star=!!command[1];
  if(kind==="grades"&&row.day>today)return {text:"Проверь дату оценки."};
  const description=kind==="tasks"?row.text:kind==="grades"?"Оценка "+row.value+" · вес "+row.weight:row.from+"–"+row.to+(row.room?" · "+T.roomName(row.room):"");
  const conflict=kind==="lessons"&&T.conflict(state,row);
  return {text:"Черновик · "+labelDate(row.day,today)+"\n"+row.subject+" · "+description+
    (conflict?"\nВ это время уже есть «"+conflict.subject+"». Измени время перед сохранением.":""),
    action:"draft",title:"Проверить и добавить",day:row.day,draft:{kind,day:row.day,subject:row.subject,draft:row}};
}
function answer(state,query,now=new Date()) {
  const request=draft(state,query,dayKey(now));
  if(request)return request;
  const q=norm(query).replace(/[?!]+/g,"");
  const words=q.split(/[^\p{L}\d]+/u).filter(Boolean);
  const subject=subjectFor(state,q);
  const filter=x=>!subject||norm(x.subject)===norm(subject);
  const today=dayKey(now);
  let on=/послезавтра/.test(q)?shift(today,2):/завтра/.test(q)?shift(today,1):/вчера/.test(q)?shift(today,-1):/сегодня/.test(q)?today:"";
  for (const [index,prefix] of weekWords.entries()){
    if(words.some(w=>w.startsWith(prefix)&&!w.startsWith("средн"))){on=shift(today,(index-weekday(today)+7)%7);break;}
  }
  const date=q.match(/\b\d{1,2}\.\d{1,2}(?:\.\d{4})?\b/);
  if(date)on=T.parseDay(date[0],today)||on;
  const rows=dayLessons(state,on||today).filter(filter);
  const untimed=T.dayPeriods(state,on||today).filter(filter);
  const pretty=day=>labelDate(day,today);
  const room=l=>l.room?" · "+T.roomName(l.room):"";
  const item=l=>l.from+"–"+l.to+"  "+l.subject+room(l);
  const status=current(state,now);
  const result=(text,action,title)=>({text,action,title,day:on||today});
  if(/пят[её]р|поднять|исправить|оцен|средн|балл/.test(q)){
    const grades=state.grades.filter(filter);
    if(!grades.length)return result("Здесь ещё нет оценок. Добавь первую, и я посчитаю среднее.","new:grades","Добавить оценку");
    if(/сколько|поднять|исправить/.test(q)&&/пятер|поднять|исправить/.test(q)){
      const target=Number(q.match(/(?:до|на)\s*([1-5](?:[.,]\d{1,2})?)/)?.[1]?.replace(",",".")||4.5);
      if(target>5)return result("Выбери цель от 1 до 5.");
      const groups=T.group(grades,x=>norm(x.subject)).map(pair=>pair[1]);
      return result("До среднего "+fixed(target)+" с пятёрками весом 1\n"+groups.map(g=>{
        const count=T.requiredFives(g,target);
        return g[0].subject+" · "+(count===Infinity?"ровно 5 уже не получить":count===0?"цель достигнута":"нужно "+count);
      }).join("\n"),"tab:grades","Открыть оценки");
    }
    return result((subject||"Все предметы")+" · "+fixed(average(grades))+"\nУчитываю вес каждой оценки. Последние оценки\n"+grades.slice().sort((a,b)=>b.day.localeCompare(a.day)).slice(0,4).map(g=>pretty(g.day)+" · "+g.subject+" · "+g.value).join("\n"),"tab:grades","Все оценки");
  }
  if(/задан|домаш|домашк|д\/?з|сделать|дела|успеть|долг|остал.*зада|задач|приорит/.test(q)){
    const tasks=active(state).filter(filter).filter(t=>on?t.day===on:/долг/.test(q)?t.day<today:true);
    if(!tasks.length)return result("Невыполненных заданий"+(subject?" по предмету «"+subject+"»":"")+(on?" на "+pretty(on).toLowerCase():"")+" нет.","tab:tasks","Открыть ДЗ");
    return result(T.taskCount(tasks.length)+(on?" · "+pretty(on):"")+"\n"+tasks.slice(0,10).map(t=>(t.star?"★ ":"")+(on?"":pretty(t.day)+" · ")+t.subject+" — "+t.text.slice(0,180)).join("\n")+(tasks.length>10?"\nОстальные — в разделе ДЗ.":""),"tab:tasks","Открыть ДЗ");
  }
  if(/сейчас|звонк|остал|перемен|текущ/.test(q)&&!on){
    if(status.mode==="class")return result(status.lesson.subject+room(status.lesson)+". До звонка "+remaining(status.seconds)+".\nКонец в "+status.lesson.to+".","tab:lessons","Всё расписание");
    if(status.lesson)return result((status.mode==="break"?"Перемена. ":"")+"Через "+remaining(status.seconds)+" — "+item(status.lesson)+".","tab:lessons","Всё расписание");
  }
  if(/следующ|ближайш|когда |сейчас|звонк|перемен/.test(q)&&!/конч|конец|конца|законч|начнут|начало/.test(q)&&!on){
    const future=dayLessons(state,today).find(l=>filter(l)&&T.minutes(l.from)>now.getHours()*60+now.getMinutes());
    const next=future?{day:today,lesson:future}:T.nextLesson(state,today,subject);
    if(!future&&untimed.length)return result("Сегодня есть уроки без времени звонков. По их номерам нельзя определить, какой идёт сейчас.","tab:lessons","Всё расписание");
    const day=state.periods?.length?T.nextSchoolDay(state,today,subject):"";
    if(!future&&day&&(!next||day<next.day)){
      const slot=T.dayPeriods(state,day).find(filter);
      if(slot)return {...result(pretty(day)+" · урок № "+slot.period+" · "+slot.subject+room(slot)+". Время не указано.","tab:lessons","К расписанию"),day};
    }
    return next?{...result(pretty(next.day)+" · "+item(next.lesson),"tab:lessons","К расписанию"),day:next.day}:result("В расписании нет подходящего урока.","new:lessons","Добавить урок");
  }
  if(/урок|распис|кабинет|конч|занят|школ|начало|идти|первый/.test(q)||subject||on){
    if(untimed.length){
      const detail=untimed.map(l=>"№ "+l.period+"  "+l.subject+room(l)).join("\n");
      return result(pretty(on||today)+" · "+T.lessonCount(rows.length+untimed.length)+"\n"+
        (rows.length?rows.map(item).join("\n")+"\n":"")+"Без времени звонков\n"+detail,"tab:lessons","Все уроки");
    }
    if(!rows.length)return result(pretty(on||today)+(subject?" · "+subject:"")+" — уроков в дневнике нет.","tab:lessons","К расписанию");
    if(/конч|конец|конца|законч/.test(q))return result(pretty(on||today)+" · последний звонок в "+rows.at(-1).to+".\n"+item(rows.at(-1)),"tab:lessons","Все уроки");
    return result(pretty(on||today)+" · "+T.lessonCount(rows.length)+"\n"+rows.map(item).join("\n"),"tab:lessons","Все уроки");
  }
  return result("Я ищу по твоему дневнику на этом устройстве. Могу подсказать кабинет, время звонка, задания на дату или сколько пятёрок нужно до цели. Например, «Что задано по алгебре на завтра?»");
}
Object.assign(T,{answer,askExamples});
})(globalThis);
