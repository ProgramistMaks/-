// Included only in the build that embeds the Safari Web Extension.
(function(global){
"use strict";
const messages={
  off:["Дневник из СГО","После входа через Госуслуги открой дневник. Вернёшься в «Такт» — уроки, ДЗ и оценки появятся здесь."],
  waiting:["Жду расширение Safari","Проверь, разрешён ли доступ к sgo.volganet.ru. После входа открой дневник в обычной вкладке Safari."],
  connected:["Safari на связи","Сайт открыт, но записей пока нет. Открой раздел «Дневник» или «Расписание» с датами и предметами."],
  unreadable:["Записи не найдены","Проверь, есть ли на открытой странице дата и названия предметов. Для уроков нужно время звонков."],
  multiple:["На странице несколько учеников","Открой дневник только одного ученика. Записи с общей страницы пропущены."],
  mismatch:["Профиль изменился","Используй прежний профиль Safari и того же ученика. Записи из другого профиля пропущены."],
  full:["Есть ещё записи","Вернись на последнюю страницу СГО и обнови её. Первая часть записей уже обработана."],
  ready:["Дневник обновлён","Показаны записи с последней распознанной страницы."],
  unavailable:["Нет доступа к хранилищу","Проверь, что у приложения и двух расширений при подписи указана одна и та же группа App Groups."]
};
function create({call,icon,btn,rail,lead,small,escape}){
  let summary={status:"off"},last=null,problem="";
  async function box(command,argument=""){
    const raw=await call("safariBox",{command,argument});
    const result=JSON.parse(raw);
    if(!Object.hasOwn(messages,result.status))throw Error("Проверь расширение «Такт» в Safari.");
    const {status,received,counts,missed,pending}=result;
    summary={status,received,counts,missed,pending};
    return result;
  }
  async function change(on,link){
    await box(on?"enable":"disable",on?link?.scope||"":"");
    last=null;problem="";
  }
  async function drain(load,commit){
    let delta=null;
    try{
      for(let attempt=0;attempt<3;attempt++){
        const info=await box("read");
        if(!info.pending){problem="";break;}
        const response=await global.DiarySync.reconcile(load(),info.scope,{scope:info.scope,changes:info.changes});
        if(response.changed)await commit(response.value);
        const receipt=await box("ack",info.revision);
        last=response.count;delta=last;problem="";
        if(!receipt.pending)break;
      }
    }catch(error){
      problem=summary.pending?"Не удалось закончить сохранение. Записи останутся в очереди до повтора.":"Нет связи с расширением. Проверь общую группу при подписи.";
      throw new Error(problem);
    }
    return delta;
  }
  const subtitle=()=>summary.status==="off"?"СГО · Подключить Safari":summary.status==="ready"?"СГО · "+dateLabel():"СГО · "+messages[summary.status][0];
  const dateLabel=()=>summary.received?new Date(summary.received).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"Safari";
  function view(){
    const {status,counts}=summary;
    const active=status!=="off",ok=status==="ready"&&!summary.pending;
    const [heading,text]=messages[status];
    const totals=ok&&counts?`<div class="sgo-totals">${[["lessons","Уроки"],["tasks","Задания"],["grades","Оценки"]].map(([key,title])=>`<div><strong>${Number(counts[key]||0)}</strong>${title}</div>`).join("")}</div>`:"";
    const note=last?.conflicts?"Есть расхождения с личными правками. Свои записи ты найдёшь в дневнике.":ok&&summary.missed?"Часть записей пропущена. Уроки без времени звонков в расписание не попадают.":"";
    const title=problem?"Нужно повторить":summary.pending?"Сохраняю записи…":ok&&last?.conflicts?"Проверь изменения":ok&&last&&!last.added&&!last.updated?"Новых записей нет":heading;
    const steps=[
      ["Включи «Такт · СГО»","В меню страницы Safari выбери «Управлять расширениями». Включи расширение. Теперь нажми «Такт» в меню и разреши доступ к sgo.volganet.ru."],
      ["Войди через Госуслуги","Открой свой дневник в обычной вкладке Safari. Если iPhone выбрал другой браузер, введи sgo.volganet.ru в Safari."],
      ["Вернись в «Такт»","Записи с открытых страниц сохранятся сами. Для обновления снова открой нужную неделю в Safari."]
    ];
    const guide=`<ol class="sgo-guide">${steps.map(([name,desc],i)=>`<li><span>${i+1}</span><div><b>${name}</b>${lead(desc)}</div></li>`).join("")}</ol>`;
    const bring=`<div class="sgo-label">${icon("privacy",16)} Только на этом iPhone</div>`;
    const info=`<div class="sgo-notes">${bring}${lead("Для одного ученика. Если СГО не показывает имя, «Такт» не отличит смену ученика. Перед сменой отключи перенос.","tiny")}</div>`;
    const controls=problem?btn("sgoRetry","Повторить","refresh"):btn(active?"sgoOpen":"sgoEnable",active?"Открыть СГО":"Подключить СГО","exit");
    const stepsView=`<details class="instructions box" ${status==="waiting"||!active?"open":""}><summary>Как настроить Safari</summary>${guide}</details>`;
    return ["Моя школа",`<div class="stack sgo">
      <section class="box sgo-head ${ok?"arrived":""}" role="status" aria-live="polite">
        <div class="sgo-label">${icon(ok?"checkCircle":"portal",18)} ${ok?escape(dateLabel()):"sgo.volganet.ru"}</div>
        <h3>${escape(title)}</h3>${lead(escape(problem||text))}
        ${totals}${note?lead(note,"tiny"):""}
      </section>
      ${active?controls+stepsView+info:info+controls+stepsView}
      <div class="box group">
        ${rail("openPortal:external","portal","«Моя школа»","Официальное приложение без переноса")}
        ${active?rail("sgoDisable","privacy","Отключить перенос","Сохранённые записи останутся"):""}
      </div>
      ${small("Волгоградская область")}
    </div>`];
  }
  function reset(){summary={status:"off"};last=null;problem="";}
  return {change,drain,view,subtitle,reset};
}
global.TaktSafari={create};
})(globalThis);
