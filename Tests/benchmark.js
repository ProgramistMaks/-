"use strict";
const T=require("../App/Web/core");
require("../App/Web/transfer");
require("../App/Web/school");
require("../App/Web/widget");
const s=T.blank(),base="2026-09-01";
const names=["Алгебра","Химия","История","Английский язык","Литература","Биология","Физика","Геометрия"];
for(let n=0;n<365;n++){
  const day=T.shift(base,n);
  if(T.weekday(day)>4)continue;
  for(let j=0;j<7;j++){
    const subject=names[(j+n)%8],from=T.hhmm(480+j*55),to=T.hhmm(525+j*55);
    s.lessons.push(T.cleanRow("lessons",{id:T.uid(),subject,from,to,day,room:"102",repeat:"once"}));
    s.tasks.push(T.cleanRow("tasks",{id:T.uid(),subject,day,star:j%4===0,done:n<180,text:"Прочитать параграф, записать ответы"}));
    s.grades.push(T.cleanRow("grades",{id:T.uid(),value:2+j%4,weight:1,subject,day}));
  }
}
s.settings.widgetTasks=true;
s.settings.notify=true;
const today=T.shift(base,182);
function bench(label,fn,count=5){
  const times=[];
  fn();
  for(let i=0;i<count;i++){
    const start=performance.now();fn();times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log(label,Number(times[Math.floor(times.length/2)].toFixed(2)),"ms");
}
console.log("Synthetic records",s.lessons.length,s.tasks.length,s.grades.length);
bench("wall",()=>T.current(s,T.localDate(today,"20:11")));
bench("week",()=>{for(let i=0;i<7;i++)T.dayLessons(s,T.shift(today,i))});
bench("projection",()=>T.projection(s,today));
bench("reminders",()=>T.reminders(s,T.localDate(today,"08:50")));
bench("validation",()=>T.restore(s));
bench("calendar",()=>T.exportICS(s,today));
bench("review",()=>T.preview(T.blank(),{rows:s.lessons,kind:"lessons",issues:[]}),3);
const diary=["Дата;Предмет;Время;Кабинет;Д/З;Оценка",
    ...s.lessons.slice(0,1400).map((l,i)=>[l.day,l.subject,l.from+"–"+l.to,l.room,"стр. "+i,1].join(";"))].join("\n");
bench("school day table",()=>{
  const result=T.reviewSchool(s,diary,base,"2027-09-01");
  if(result.issues.length||result.rows.length!==2800||result.duplicates!==1400)throw Error("Unexpected school import result");
},3);
