(()=>{
"use strict";
const el=id=>document.getElementById(id);
let timer=0,attempt=0,live=true;
window.addEventListener("pagehide",()=>{live=false;clearTimeout(timer);});
async function update(){
  // Apple lets the extension UI request the public status directly. Keep
  // content scripts isolated from this command and from any queued rows.
  let data,timeout;
  try{
    data=await Promise.race([
      browser.runtime.sendNativeMessage("app.takt.schooldiary",{action:"summary"}),
      new Promise(resolve=>{timeout=setTimeout(resolve,4200);})
    ]);
  }catch{}finally{clearTimeout(timeout);}
  if(!live)return;
  present(data);
  // Safari can open the popup as it grants permission, before the first
  // message from the web page. Refresh only while that first read settles.
  if(++attempt<5&&(!data||["waiting","connected","unreadable","layout","undated","unavailable"].includes(data.status)||
      data.status==="ready"&&!data.pending))timer=setTimeout(update,attempt<3?800:1700);
}
function present(data){
const messages={
  off:["Перенос выключен","В «Такте» открой «Моя школа» и включи перенос из СГО."],
  waiting:["Жду дневник","Разреши доступ к sgo.volganet.ru и открой страницу с датой и уроками в обычной вкладке Safari."],
  connected:["Safari на связи","Открой раздел «Дневник» или «Расписание». Нужна страница с датами и предметами."],
  layout:["Не вижу строк дневника","Открой неделю с предметами. Если они уже на экране, попробуй в меню Safari запросить настольную версию сайта."],
  undated:["Не вижу дату уроков","Открой день или неделю с датами. Без даты записи не сохраняются."],
  unreadable:["Записи не найдены","Проверь, видны ли на странице дата, предметы и записи. Для расписания нужны номера уроков или время звонков."],
  multiple:["Выбери ученика","На странице несколько учеников. Открой дневник одного ученика."],
  mismatch:["Другой профиль","Чтобы не смешивать записи, открой тот же профиль Safari и дневник того же ученика."],
  full:["Открой «Такт»","Сначала дождись сохранения уже найденных записей, затем обнови страницу."],
  ready:[data?.pending?"Записи готовы":"Страница обработана",data?.pending?"Вернись в «Такт». Дневник обновится сам.":"Здесь показано число записей на последней распознанной странице."],
  unavailable:["Нет связи с «Тактом»","Проверь установку приложения и общую группу при подписи. Затем открой «Такт»."]
};
const [title,info]=messages[data?.status]||messages.unavailable;
el("title").textContent=title;
el("info").textContent=info+(data?.missed?" Часть записей не удалось распознать.":"");
el("counts").hidden=!(data?.status==="ready"&&data.counts);
if(!el("counts").hidden){
  for(const name of ["lessons","tasks","grades"])el(name).textContent=String(data.counts[name]||0);
}
}
update();
})();
