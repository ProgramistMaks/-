"""Verify in WebKit that normalized school data becomes a diary and a widget.
The adapter and storage are test doubles. No external site, login or account is used.
"""
from pathlib import Path
import json
from look import URL,sync_playwright,wait_until
from host import native_test

engine=(Path(__file__).resolve().parents[1]/"Integration"/"DiarySync.js").read_text()
faults=[]
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    def open_diary(data="",size=(402,874)):
        w,h=size
        page=browser.new_page(viewport={"width":w,"height":h},locale="ru-RU",is_mobile=True,
            has_touch=True,reduced_motion="reduce",timezone_id="Europe/Moscow")
        page.set_default_timeout(9000)
        page.add_init_script("window.beginData="+json.dumps(data)+";"+native_test)
        page.on("pageerror",lambda e:faults.append(str(e)))
        page.on("request",lambda r:faults.append(r.url) if r.url.startswith("http") else None)
        page.clock.set_fixed_time("2026-12-14T06:02:34Z")
        page.goto(URL)
        page.wait_for_selector(".home-head" if data else "[data-action=setup]")
        assert not page.evaluate("!!window.DiarySync"),"Check provider readiness before enabling the adapter in a release"
        return page
    page=open_diary()
    assert page.evaluate("isSecureContext&&typeof crypto.subtle?.digest==='function'")
    page.evaluate(engine)
    r=page.evaluate("""async()=>{
      const scope="scope_1",diary=Takt.blank();
      diary.profile.name="Тест";
      diary.settings.widget=true;
      diary.settings.widgetTasks=true;
      let version=0,state={diary},reads=0;
      const sync=DiarySync.coordinator({
        load:async()=>({revision:version,value:structuredClone(state)}),
        commit:async(v,update,signal)=>{
          if(v!==version||signal.aborted)return false;
          state=structuredClone(update);version++;return true;
        }
      });
      const day="2026-12-14",subject="История";
      const packet=()=>({scope,changes:[
        {key:"a",kind:"lessons",row:{day,subject,from:"09:00",to:"09:45",room:reads===1?"210":"402"}},
        {key:"b",kind:"tasks",row:{day,subject,text:"Заполнить таблицу"}},
        {key:"c",kind:"grades",row:{day,subject,note:"За тест",value:reads===1?4:5,weight:2}}
      ]});
      const a=await sync.authorized(scope,async()=>{reads++;return packet();});
      state.diary.tasks[0].star=true;
      const b=await sync.refresh(),c=await sync.refresh();
      sync.end();
      return {data:JSON.stringify(state.diary),version,reads,a,b,c};
    }""")
    assert r["version"]==2 and r["reads"]==3 and r["a"]["added"]==3 and r["b"]["updated"]==2 and r["c"]["unchanged"]==3
    assert "scope_1" not in r["data"] and json.loads(r["data"])["tasks"][0]["star"]
    page.close()
    for w,h in [(402,874),(466,678),(951,669)]:
        page=open_diary(r["data"],(w,h))
        page.evaluate("""([w,h])=>taktGeometry({w,h,side:w===466?1:0,safe:w===466?[0,84,34,0]:[18,0,20,0],
          bar:[174,34],fold:w===951?[456,0,39,669]:[0,0,0,0]})""",[w,h])
        wait_until(page,"window.requests.some(r=>r.action==='syncWidget')")
        widget=page.evaluate("JSON.parse(requests.filter(r=>r.action==='syncWidget').at(-1).payload)")
        assert widget["days"][0]["lessons"][0]["room"]=="402"
        assert "Заполнить таблицу" not in json.dumps(widget,ensure_ascii=False)
        def click(action):page.locator('[data-action="'+action+'"]:visible').last.tap()
        click("tab:lessons");page.wait_for_selector(".lesson")
        assert "402" in page.locator(".lesson").first.inner_text()
        click("tab:tasks");page.wait_for_selector(".task-body")
        assert "Заполнить таблицу" in page.locator(".task-body").first.inner_text()
        click("tab:grades");page.wait_for_selector(".page.grades")
        grades=page.locator(".page.grades").inner_text()
        assert "История" in grades and "5" in grades
        assert page.evaluate("requests.every(r=>!['portal','scan','pasteSchool','save'].includes(r.action))")
        page.close()
        print("PASS · local adapter fixtures, update, reload, lesson, homework, grade and widget at",w,h)
    assert not faults, faults
    browser.close()
