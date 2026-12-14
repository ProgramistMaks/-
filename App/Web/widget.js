/* Minimal data projection. The same schedule feeds the preview, WidgetKit and Scriptable. */
(function(global){
"use strict";
const T=global.Takt;
const {roomName}=T;
function projection(state,base=T.dayKey(),enabled=true){
  const days=[];
  if(enabled){
    for(let i=0;i<35;i++){
      const date=T.shift(base,i);
      const timed=T.dayLessons(state,date);
      const lessons=timed.map(({subject,from,to,room})=>({subject,from,to,room}));
      for(const {subject,period,room} of T.dayPeriods(state,date,timed))lessons.push({subject,period,room,from:"",to:""});
      days.push({date,lessons});
    }
  }
  // The widget only renders three subjects. Keep the total, never the rest.
  const open=enabled&&state.settings.widgetTasks?T.active(state):null;
  const tasks=open?open.slice(0,3).map(({subject,day,star})=>({subject,day,star})):null;
  return {accent:T.accents[state.settings.accent],days,tasks,totalTasks:open?.length??null};
}
function bellTicket(state,now=new Date()){
  const current=T.current(state,now),{lesson,list,index,mode,today}=current;
  if(!lesson||!["break","class"].includes(mode))return null;
  const pause=mode==="break",other=list[index+1];
  const start=+T.localDate(today,pause?list[index-1].to:lesson.from);
  const end=+T.localDate(today,pause?lesson.from:lesson.to);
  if(start>+now||end<=+now||end-start>10800000)return null;
  const following=!pause&&other?other.subject+(other.room?" · "+other.room:""):"";
  return {start,end,pause,accent:T.accents[state.settings.accent],
    title:lesson.subject,room:lesson.room,following,label:pause?"Перемена":"Урок "+(index+1)+" из "+list.length};
}
// Self-contained so the exported widget has no dependencies or network traffic.
function widgetStatus(plan,now=new Date()){
  const pad=x=>String(x).padStart(2,"0");
  const key=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
  const today=key(now),after=new Date(+now);after.setDate(now.getDate()+1);
  const tomorrow=key(after),day=plan.days.find(d=>d.date===today);
  const date=time=>{const [h,m]=time.split(":").map(Number);return new Date(now.getFullYear(),now.getMonth(),now.getDate(),h,m);};
  const items=day?.lessons||[];
  const index=items.findIndex(l=>!l.period&&date(l.to)>now),active=items[index];
  const pending=!active&&items.find(l=>l.period);
  const live=active&&date(active.from)<=now;
  const future=day&&plan.days.find(d=>d.date>today&&d.lessons.length);
  const later=live?(items[index+1]?.period?null:items[index+1]):active,next=pending||later||future?.lessons[0];
  const end=active?date(live?active.to:active.from):null;
  const begin=active?date(live?active.from:index>0?items[index-1].to:"00:00"):null;
  const fmt=d=>d.slice(8)+"."+d.slice(5,7);
  const due=d=>d===today?"Сегодня":d===tomorrow?"Завтра":d<today?"Просрочено":fmt(d);
  const intro=l=>l&&({"английский язык":"Английский","русский язык":"Русский","физическая культура":"Физ-ра","физкультура":"Физ-ра","обществознание":"Общество","окружающий мир":"Окр. мир"})[l.subject.toLowerCase()]||l?.subject;
  const where=l=>l?.room?" · "+roomName(l.room):"";
  const disabled=!day&&!plan.days.length;
  const status=active?(live?"Урок "+(index+1)+" из "+items.length:index?"Перемена":"До уроков"):pending?"Без времени":(day?(items.length?"Уроки окончены":"Свободный день"):disabled?"Такт":"Расписание");
  const title=disabled?"Открой Такт":!day?"Обнови расписание":intro(active)||intro(next)||(items.length?"На сегодня всё":"Нет уроков");
  const subtitle=disabled?"Включи виджет в настройках":active?active.from+" – "+active.to+where(active):
    pending?"Урок № "+pending.period+where(pending):day&&future?due(future.date)+(next.period?" · урок № "+next.period:" в "+next.from)+where(next):day?"Смотреть расписание":"Открой приложение";
  const following=live&&next?(later?"Дальше":due(future.date))+" · "+intro(next)+where(next):"";
  const forward=!!(!active&&!pending&&future),agenda=forward?future.lessons:items;
  const agendaLabel=forward?due(future.date)+" · "+agenda.length:"";
  const start=forward||pending&&!items[0]?.from?0:Math.min(Math.max(0,index<0?items.length:index-2),Math.max(0,items.length-7));
  const rows=agenda.slice(start,start+(forward?6:7)).map((l,i)=>({title:intro(l),from:l.period?"№ "+l.period:l.from,room:l.room,hot:start+i===index,past:!l.period&&!forward&&(index<0||start+i<index)}));
  const tasks=day&&plan.tasks?plan.tasks.map(t=>({...t,due:due(t.day)})):null;
  const totalTasks=tasks?(plan.totalTasks??tasks.length):0;
  const progress=active?Math.min(1,Math.max(0,(now-begin)/Math.max(1,end-begin))):0;
  const seconds=end?Math.ceil((end-now)/1000):0;
  const timer=(seconds>=3600?Math.floor(seconds/3600)+":":"")+pad(Math.floor(seconds/60)%60)+":"+pad(seconds%60);
  const week=day?plan.days.filter(d=>d.date>=today).slice(0,7).map((d,i)=>({
    date:d.date,lessons:d.lessons.length,label:["Вс","Пн","Вт","Ср","Чт","Пт","Сб"][(now.getDay()+i)%7]
  })):[];
  const shortNext=live&&later?intro(later)+(later.room?" · "+later.room:""):"";
  const inline=active?intro(active)+" · "+active.from+"–"+active.to:pending?"№ "+pending.period+" · "+intro(pending):status;
  return {status,title,subtitle,following,shortNext,inline,number:index+1,room:active?.room||"",
    begin,end,progress,timer,rows,agendaLabel,week,tasks,totalTasks,live:!!live,hasDay:!!day};
}
function widgetMain(plan,view){
  const widget=new ListWidget(),now=new Date(),ms=+now;
  const white=new Color("#faf9ff"),low=new Color("#a7a5b4"),accent=new Color(plan.accent);
  const size=config.widgetFamily||"medium",small=size==="small",large=size==="large"||size==="extraLarge";
  const gradient=new LinearGradient();
  const tint="#"+[1,3,5].map((k,i)=>Math.round([8,8,13][i]+parseInt(plan.accent.slice(k,k+2),16)*.096).toString(16).padStart(2,"0")).join("");
  gradient.colors=[new Color(tint),new Color("#09090e")];gradient.locations=[0,1];
  widget.backgroundGradient=gradient;
  if(size.startsWith("accessory"))widget.setPadding(1,1,1,1);
  else widget.setPadding(12,13,12,13);
  widget.url=view.agendaLabel?"takt-school://next":"takt-school://lessons";
  widget.refreshAfterDate=new Date(view.end?Math.min(+view.end+1000,ms+5*60000):ms+30*60000);
  function label(parent,text,size,ink,bold=false,max=1){
    const l=parent.addText(text);l.font=bold?Font.boldSystemFont(size):Font.mediumSystemFont(size);
    l.textColor=ink;l.lineLimit=max;l.minimumScaleFactor=.72;return l;
  }
  function stack(parent,vertical=false){
    const row=parent.addStack();if(vertical)row.layoutVertically();else {row.layoutHorizontally();row.centerAlignContent();}
    return row;
  }
  function image(parent,width,height,draw){
    const ctx=new DrawContext();ctx.opaque=false;ctx.respectScreenScale=true;
    ctx.size=new Size(width,height);draw(ctx);
    const picture=parent.addImage(ctx.getImage());picture.imageSize=new Size(width,height);
  }
  function clock(parent,size){
    if(!view.end)return;
    const timer=parent.addDate(view.end);timer.applyTimerStyle();timer.font=Font.boldMonospacedSystemFont(size);timer.textColor=accent;timer.minimumScaleFactor=.74;timer.lineLimit=1;
  }
  if(size.startsWith("accessory")){
    if(size==="accessoryInline"){label(widget,view.inline,12,white,true);return widget;}
    if(size==="accessoryCircular"){label(widget,view.number?String(view.number):"ТАКТ",view.number?16:10,white,true).centerAlignText();clock(widget,12);return widget;}
    label(widget,view.title,14,white,true);
    const line=stack(widget);
    if(view.room){label(line,roomName(view.room,true),11,low);line.addSpacer(5);}
    if(view.end)clock(line,12);else label(line,view.subtitle,11,low);return widget;
  }
  const body=stack(widget),hero=stack(body,true);
  const head=stack(hero);
  image(head,15,15,ctx=>{
    for(let row=0;row<5;row++)for(let col=0;col<5;col++){
      const lit=row===0||col===2,d=lit?2.45:.95;
      ctx.setFillColor(lit?accent:low);
      ctx.fillEllipse(new Rect(1.5+col*3-d/2,1.5+row*3-d/2,d,d));
    }
  });
  head.addSpacer(5);label(head,view.status.toUpperCase(),9,accent,true);
  hero.addSpacer(small?8:5);
  label(hero,view.title,small?19:20,white,true,2);
  hero.addSpacer(3);label(hero,view.subtitle,10.5,low,false,2);
  hero.addSpacer(small?8:5);
  if(view.end){
    clock(hero,small?20:19);hero.addSpacer(5);
    image(hero,108,5,ctx=>{
      for(let j=0;j<20;j++){
        ctx.setFillColor(j<Math.ceil(view.progress*20)?accent:new Color("#383642"));
        ctx.fillEllipse(new Rect(j*5.4,.4,4,4));
      }
    });
  }else if(view.tasks?.length)label(hero,"ДЗ · "+view.totalTasks,12,accent,true);
  else label(hero,"Такт  ↗",12,accent,true);
  if(!small){
    if(view.shortNext&&!large){hero.addSpacer(4);label(hero,"↳ "+view.shortNext,10.5,accent,true);}
    body.addSpacer();
    const right=stack(body,true);right.setPadding(0,9,0,0);
    if(view.rows.length){
      if(view.agendaLabel){label(right,view.agendaLabel.toUpperCase(),10,accent,true);right.addSpacer(4);}
      view.rows.forEach((row,i)=>{
        const item=stack(right),color=row.hot?accent:row.past?low:white;
        label(item,(row.hot?"● ":"· ")+row.title,11,color,row.hot);
        item.addSpacer(5);label(item,row.from,9.5,row.hot?accent:low);
        if(i!==view.rows.length-1)right.addSpacer(view.agendaLabel||view.rows.length>6?3:5);
      });
    }else{
      label(right,"ТАКТ",10,accent,true);right.addSpacer(6);
      label(right,view.hasDay?"Сегодня без уроков":"Открой дневник",14,white,true,2);
    }
  }
  if(large){
    widget.addSpacer(12);
    if(view.following){label(widget,"↳ "+view.following,12,accent,true);widget.addSpacer(10);}
    if(view.tasks){
      const tasks=stack(widget,true);tasks.url="takt-school://tasks";
      label(tasks,"Домашние задания · "+view.totalTasks,15,white,true);
      tasks.addSpacer(8);
      if(!view.tasks.length)label(tasks,"Всё сделано",13,low);
      else view.tasks.slice(0,3).forEach(t=>{
        const item=stack(tasks);label(item,(t.star?"★  ":"○  ")+t.subject,13,t.star?accent:white,true);
        item.addSpacer();label(item,t.due,11,low);tasks.addSpacer(7);
      });
    }else if(view.week.length){
      const total=view.week.reduce((n,d)=>n+d.lessons,0);
      const caption=stack(widget);
      label(caption,"Уроки · "+(view.week.length===7?"ближайшие 7 дней":"ближайшие дни"),14,white,true);
      caption.addSpacer();label(caption,String(total),15,accent,true);
      widget.addSpacer(9);
      const chart=stack(widget);
      view.week.forEach((d,i)=>{
        if(i)chart.addSpacer();
        const col=stack(chart,true),color=i===0?accent:white;
        label(col,"  "+d.lessons,11,color,true);col.addSpacer(3);
        image(col,23,56,ctx=>{
          for(let j=0;j<8;j++){
            ctx.setFillColor(j<d.lessons?color:new Color("#282731"));
            ctx.fillEllipse(new Rect(9,50-j*7,5,5));
          }
        });
        col.addSpacer(3);label(col," "+d.label,10,i?low:accent,true);
      });
    }
  }
  return widget;
}
function scriptable(payload){
  const plan=JSON.parse(payload);
  return "// Такт · личное расписание на 5 недель. Повтори экспорт после изменений.\n"+
    "const plan="+JSON.stringify(plan).replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029")+";\n"+
    "const roomName="+roomName.toString()+";\n"+
    "const view=("+widgetStatus.toString()+")(plan);\n"+
    "const widget=("+widgetMain.toString()+")(plan,view);\n"+
    "if (config.runsInWidget) Script.setWidget(widget); else await widget.presentMedium();\nScript.complete();\n";
}
Object.assign(T,{projection,bellTicket,widgetStatus,scriptable});
})(globalThis);
