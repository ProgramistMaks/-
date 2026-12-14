"""Large, fabricated diaries and pathological yet valid user text in real WebKit."""
from look import *
import json
with sync_playwright() as pw:
    b=pw.webkit.launch()
    p=b.new_page(viewport={"width":320,"height":568},is_mobile=True,has_touch=True,reduced_motion="reduce",timezone_id="Europe/Moscow",locale="ru-RU")
    p.set_default_timeout(30000)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.goto(URL)
    p.evaluate(seed)
    p.evaluate("""()=>{
      const T=Takt,s=JSON.parse(localStorage.getItem('takt.v1'));
      const name="ИскусствоДревнейГрецииИСредневековойЕвропы"+"Я".repeat(26);
      s.profile.name="Владимир Константинопольский";s.profile.group="Подготовительная группа 12";
      Object.assign(T.current(s).lesson,{subject:name,room:"Спортивный зал во втором корпусе, аудитория 118",teacher:"Иванов-Петров Константин Константинович"});
      Object.assign(T.active(s)[0],{subject:name,text:"А".repeat(4000)});
      s.grades[0].subject=name;
      s.settings.seconds=true;
      for(let j=0;j<800;j++){
        const day=T.shift(T.dayKey(),j-400);
        s.tasks.push({id:T.uid(),subject:j===799?"Последнее задание":"Геометрия",text:"Сделать работу, задание №"+j,star:false,done:false,day});
        s.grades.push({id:T.uid(),subject:"Геометрия",day:T.shift(T.dayKey(),-j),note:"Классная работа",value:5-(j%3),weight:1});
      }
      localStorage.setItem('takt.v1',JSON.stringify(s));
    }""")
    p.reload();p.wait_for_selector(".home-head")
    def act(a):
        return p.evaluate("""async a=>{
            const b=document.querySelector('[data-action="'+a+'"]:not([inert] *)');
            if(!b)throw Error('Missing '+a);
            const t=performance.now();b.click();await Promise.resolve();await Promise.resolve();
            document.body.getBoundingClientRect();
            return Math.round(performance.now()-t);
        }""",a)
    def audit(s):
        p.wait_for_timeout(175)
        issues=p.evaluate("""()=>[...document.querySelectorAll('.page,.pane,.wg-main,.wg-holder,.sheet,.sheet-content,.week-graph,.sheet-content .stack,#main,#nav')].filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+3).map(n=>n.className+' '+n.clientWidth+' vs '+n.scrollWidth)""")
        if issues:errors.append((s,issues))
    def shot(n):
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("long-"+n+".png")))
    def close():
        p.locator('.sheet-head [data-action=dismiss]').first.evaluate("b=>b.click()")
    try:
        audit("wall");shot("wall")
        print("task DOM ms",act("tab:tasks"),flush=True);audit("tasks");shot("tasks")
        print("rendered tasks",p.locator(".task").count(),flush=True)
        before=p.locator(".task").count()
        assert 0<before<=80
        act("more:tasks");assert p.locator(".task").count()>before
        act("search");p.fill("[name=query]","Последнее задание")
        assert p.locator(".task .task-body b").inner_text()=="Последнее задание"
        act("search");act("tab:grades");audit("grades");shot("grades")
        print("grade history DOM ms",act("gradeFilter:date"),flush=True);audit("date")
        assert p.locator(".grade-row").count()<=80
        act("gradeFilter:subject")
        p.locator(".subject").filter(has_text="Геометрия").first.evaluate("b=>b.click()");audit("subject")
        assert p.locator(".sheet .grade-row").count()<=80
        act("more:subject");assert p.locator(".sheet .grade-row").count()>80
        close();act("tab:lessons");audit("lessons");shot("lessons")
        act("settings");act("style");audit("style")
        assert p.evaluate("[...document.querySelectorAll('.colors button')].every(b=>Math.abs(b.offsetWidth-b.offsetHeight)<=1)")
        act("back");act("widget");audit("widget");shot("widget")
        act("widgetFace:lock");audit("lock");shot("lock")
        close()
        p.set_viewport_size({"width":626,"height":890})
        p.evaluate("window.taktGeometry({w:626,h:890,safe:[28,5,20,5],fold:[0,425,626,40]})")
        act("tab:home");audit("fold");shot("fold")
        assert not errors,errors
    finally:
        b.close()
