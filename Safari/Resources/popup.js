(async()=>{
"use strict";
const el=id=>document.getElementById(id);
let data;
try{data=await browser.runtime.sendMessage({action:"summary"});}catch{}
const messages={
  off:["Перенос выключен","В «Такте» открой «Моя школа» и включи перенос из СГО."],
  waiting:["Жду дневник","Разреши доступ к sgo.volganet.ru и открой страницу с датой и уроками в обычной вкладке Safari."],
  unreadable:["Записи не найдены","Проверь, видны ли на странице дата, предметы и записи. Для расписания нужно время начала и конца уроков."],
  multiple:["Выбери ученика","На странице несколько учеников. Открой дневник одного ученика."],
  mismatch:["Другой профиль","Чтобы не смешивать записи, открой тот же профиль Safari и дневник того же ученика."],
  full:["Открой «Такт»","Сначала дождись сохранения уже найденных записей, затем обнови страницу."],
  ready:[data?.pending?"Записи готовы":"Сохранено в «Такте»",data?.pending?"Вернись в «Такт». Дневник обновится сам.":"Здесь показано число записей на последней распознанной странице."],
  unavailable:["Нет связи с «Тактом»","Проверь установку приложения и общую группу при подписи. Затем открой «Такт»."]
};
const [title,info]=messages[data?.status]||messages.unavailable;
el("title").textContent=title;
el("info").textContent=info+(data?.missed?" Часть записей не удалось распознать.":"");
if(data?.status==="ready"&&data.counts){
  for(const name of ["lessons","tasks","grades"])el(name).textContent=String(data.counts[name]||0);
  el("counts").hidden=false;
}
})();
