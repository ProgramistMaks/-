"""Offline test of the Safari code, real Swift inbox and bundled diary in WebKit.
No connection to SGO or any login. Browser messaging and app calls are local shims.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, zipfile
from datetime import date,timedelta
from pathlib import Path
from host import native_test
from look import wait_until
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from Tools.safari import client,extension
OUT=ROOT/"artifacts"/"Safari"
OUT.mkdir(exist_ok=True,parents=True)
exe=ROOT/"build"/"TestInbox"
exe.parent.mkdir(exist_ok=True)
subprocess.run((["xcrun","swiftc"] if sys.platform=="darwin" else ["swiftc"])+["-swift-version","5","-warnings-as-errors","Shared/SafariInbox.swift","Tests/InboxChecks.swift","-o",str(exe)],cwd=ROOT,check=True)
def use_archive(ipa,pages,plugin):
    # Load only the production assets we expected, and require byte-for-byte
    # agreement with this checkout before running any JS from the IPA.
    from Tools.verify import validate
    validate(ipa,widget=True,require_duo=True,safari=True)
    total=0
    with zipfile.ZipFile(ipa) as archive:
        for directory,prefix in ((pages,"Web"),(plugin,"PlugIns/Safari.appex")):
            for dest in directory.iterdir():
                leaf="Payload/Takt.app/"+prefix+"/"+dest.name
                if archive.getinfo(leaf).file_size!=dest.stat().st_size:
                    raise ValueError("Unexpected size for "+leaf)
                data=archive.read(leaf)
                if data!=dest.read_bytes():raise ValueError("Source mismatch for "+leaf)
                dest.write_bytes(data)
                total+=1
    print("PASS · "+str(total)+" web and extension resources from verified IPA",flush=True)
def main():
  parser=argparse.ArgumentParser()
  parser.add_argument("--ipa",type=Path,help="Verify and run the installed web assets from an iPhone archive")
  args=parser.parse_args()
  with tempfile.TemporaryDirectory(prefix="takt-safari-") as work,sync_playwright() as pw:
    path=Path(work)
    pages=path/"Web"
    plugin=path/"Plugin"
    plugin.mkdir()
    shutil.copytree(ROOT/"App"/"Web",pages)
    client(pages);extension(plugin)
    if args.ipa:use_archive(args.ipa,pages,plugin)
    def swift(msg):
        proc=subprocess.run([exe,path],input=json.dumps(msg).encode(),capture_output=True,timeout=10)
        assert not proc.returncode, "Swift rejected a test page: "+proc.stderr.decode()[:150]
        return json.loads(proc.stdout)
    def mailbox():return swift({"nativeApp":"read"})
    errors=[]
    browser=pw.webkit.launch()
    def options(width=402,height=874):
        return dict(viewport={"width":width,"height":height},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    def base(page):
        page.set_default_timeout(9000)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.clock.set_fixed_time("2026-12-14T06:02:34Z")
        page.expose_function("localMailbox",swift)
    def block(r):
        if r.request.url.startswith("file:"):r.continue_()
        else:errors.append("unexpected network request");r.abort()
    def diary(data="",w=402,h=874):
        app=browser.new_page(**options(w,h));base(app);app.route("**/*",block)
        shim=native_test.replace('case "load":','''case "safariBox":return JSON.stringify(await localMailbox({nativeApp:msg.command,argument:msg.argument}));
          case "sgoOpen":return true;
          case "load":''')
        app.add_init_script("window.beginData="+json.dumps(data)+";"+shim)
        app.goto((pages/"index.html").as_uri())
        wait_until(app,"requests.some(m=>m.action==='safariBox'&&m.command==='read')")
        app.wait_for_timeout(145)
        return app
    def snap(page,name):
        if not os.environ.get("NO_CAPTURE"):page.screenshot(path=OUT/(name+".png"))
    def click(page,key):
        page.locator('[data-action="'+key+'"]:visible').last.tap()
        page.wait_for_timeout(135)
    def saved(page):
        return page.evaluate("JSON.parse(requests.filter(m=>m.action==='save').at(-1).payload)")
    def resumed(page):
        page.evaluate("taktResume(false)")
        wait_until(page,"requests.some(m=>m.command==='ack')")
        page.wait_for_timeout(260)
    def layout(page):
        return page.evaluate("""()=>{
          const s=document.querySelector(".sheet-content"),p=s.getBoundingClientRect();
          return s.scrollWidth<=s.clientWidth+1&&p.left>=-1&&p.right<=innerWidth+1&&p.bottom<=innerHeight+1;
        }""")
    # These are inert local documents drawn by the test. No browser request
    # to the target site is made, even during navigation or the login guard test.
    fixture="""<!doctype html><html lang="ru"><head><meta charset="utf-8"></head>
      <body><h1>Дневник</h1><p class="student-name">Ученик: Вымышленный Профиль</p>
      <nav>Меню</nav><h2>Понедельник, 14 декабря 2026</h2>
      <table><thead><tr><th>№</th><th>Время</th><th>Предмет</th><th>Каб.</th><th>Домашнее задание</th><th>Оценки</th></tr></thead>
      <tbody><tr><td>1</td><td>8:30–9:15</td><td>Алгебра</td><td class="room">201</td>
      <td class="hw">Решить № 73 <span style="display:none">не читать</span><input value="скрытый текст"></td>
      <td><span class="mark">4</span><span class="mark">5×2</span></td></tr>
      <tr hidden><td>2</td><td>09:25–10:10</td><td>Скрыто</td><td></td><td>Скрытый текст</td><td>1</td></tr>
      <tr><td>2</td><td>09:25–10:10</td><td>Биология</td><td>Каб. 205</td><td>Не задано</td><td>—</td></tr>
      <tr><td colspan="6">Вторник, 15.12.26</td></tr>
      <tr><td>1</td><td>08:30–09:15</td><td>История</td><td>103</td><td>Прочитать параграф 5</td><td></td></tr>
      </tbody></table>
      <h2>14 декабря 2026</h2><article class="lesson"><h3>Литература</h3><div class="lesson-time">10:20–11:05</div>
      <div>Кабинет: 402</div><div>ДЗ: Выучить стихотворение</div><div>Оценка: 5</div></article>
      <div aria-hidden="true"><article><h3>Невидимое</h3><div>ДЗ: Скрытый текст</div></article></div>
      </body></html>"""
    school=browser.new_page(**options());base(school)
    school.route("**/*",block)
    (path/"sample.html").write_text(fixture)
    school.goto((path/"sample.html").as_uri())
    school.evaluate((plugin/"reader.js").read_text())
    url="https://sgo.volganet.ru/diary"
    def scan():return school.evaluate("url=>TaktReader.scan(document,url)",url)
    result=scan()
    assert result and len(result["changes"])==10,result
    assert len(result["learner"])==64 and result["missed"]==0,result
    raw=json.dumps(result,ensure_ascii=False)
    assert all(v not in raw for v in ("Вымышленный","Профиль","скрытый","Скрыт","Невидим","не читать","sgo.volganet.ru"))
    assert school.evaluate("()=>TaktReader.scan(document,'https://sgo.volganet.ru/authorize/login')") is None
    school.evaluate("()=>{const f=document.createElement('input');f.type='password';f.id='block';document.body.appendChild(f)}")
    assert scan() is None
    school.evaluate("()=>document.getElementById('block').remove()")
    school.evaluate("()=>document.querySelector('.student-name').after(document.querySelector('.student-name').cloneNode(true))")
    school.evaluate("()=>document.querySelector('.student-name').textContent='Другой учебный профиль'")
    assert scan()["status"]=="multiple"
    school.evaluate("()=>document.querySelector('.student-name').remove()")
    print("PASS · WebKit table and card reader, 10 visible items, no hidden or sign-in data",flush=True)
    def sample(body):
        school.evaluate("body=>{document.body.innerHTML=body}",body)
        return scan()
    weekly="""<h1>Расписание на неделю</h1>
      <table><tr><th>Время</th><th>Пн, 14 декабря</th><th>Вт, 15 декабря</th></tr>
      <tr><td>08:20 – 09:05</td><td>Английский язык<br>каб. 407</td><td>Русский язык</td></tr>
      <tr><td>09:15 – 10:00</td><td>Физика</td><td>—</td></tr></table>"""
    grid=sample(weekly)
    assert len(grid["changes"])==3 and grid["changes"][0]["row"]["room"]=="407",grid
    assert grid["changes"][1]["row"]["day"]=="2026-12-15"
    marks=sample("""<h1>Оценки</h1><table><tr><th>Предмет</th><th>12.12.26</th><th>14.12.26</th><th>Средний балл</th></tr>
      <tr><td>Физика</td><td>4 / 5</td><td>5×2</td><td>4,75</td></tr></table>""")
    assert [a["row"]["value"] for a in marks["changes"]]==[4,5,5],marks
    untimed="""<h1>Дневник</h1><table><tr><th>Дата</th><th>№</th><th>Предмет</th><th>Задания</th><th>Отметка</th></tr>
      <tr><td rowspan="2">14.12</td><td>1</td><td>Труд</td><td>Принести картон</td><td>5</td></tr>
      <tr><td>2</td><td>Чтение</td><td>Не задано</td><td>4</td></tr></table>"""
    rows=sample(untimed)
    assert [v["kind"] for v in rows["changes"]]==["lessons","tasks","grades","lessons","grades"] and not rows["missed"],rows
    assert [v["row"]["period"] for v in rows["changes"] if v["kind"]=="lessons"]==[1,2],rows
    assert all("from" not in v["row"] and "to" not in v["row"] for v in rows["changes"]),rows
    bells="""<table><caption>Расписание звонков</caption><tr><th>№ урока</th><th>Начало</th><th>Окончание</th></tr>
      <tr><td>1</td><td>8:00</td><td>08:45</td></tr><tr><td>2</td><td>08:55</td><td>09:40</td></tr></table>"""
    with_bells=sample(untimed+bells)
    assert [v["row"]["from"] for v in with_bells["changes"] if v["kind"]=="lessons"]==["08:00","08:55"],with_bells
    ambiguous=sample(untimed+bells+bells.replace("08:55","08:57"))
    assert len(ambiguous["changes"])==5 and all("from" not in v["row"] for v in ambiguous["changes"]),ambiguous
    assert sample(untimed.replace("14.12","31.11.26"))["changes"]==[]
    assert not any(v["kind"]=="tasks" for v in sample(untimed.replace("Принести картон","Принести…"))["changes"])
    no_date=sample("<h1>Дневник</h1><article><h3>Алгебра</h3><div>ДЗ: № 42</div></article>")
    assert no_date["status"]=="undated"
    # A placeholder beginning with a heading label is not a class.
    assert not sample("<h2>14 декабря 2026</h2><article><h3>Предмет 1</h3><div>ДЗ: № 42</div></article>")["changes"]
    assert sample("<h2>Дневник</h2>")["status"]=="layout"
    mobile=sample("""<h1>Дневник</h1><h2>14 декабря 2026</h2><dl>
        <dt>№ урока</dt><dd>3-й урок</dd><dt>Предмет</dt><dd>Русский язык</dd>
        <dt>Дом. задание</dt><dd>Упр. 149</dd><dt>Оценка</dt><dd>5</dd></dl>""")
    assert [v["kind"] for v in mobile["changes"]]==["lessons","tasks","grades"] and mobile["changes"][0]["row"]["period"]==3,mobile
    sample(fixture)
    print("PASS · weekly grids, weighted marks, row spans, missing or conflicting bell times, no invented dates",flush=True)
    # A local rendition of the browser runtime. Exercise the exact scripts with
    # only location.href replaced with the fixture label, without navigating.
    school.evaluate("""url=>{
       window.fixtureURL=url;window.outbound=[];window.answered=[];
       window.browser={runtime:{id:"example",getURL:leaf=>"safari-web-extension://example/"+leaf,
         sendNativeMessage:async(id,m)=>{
             if(m.action==="state"&&window.failOnce){window.failOnce=false;outbound.push("interrupted");throw Error("local interruption");}
             outbound.push(m.action);const response=await localMailbox(m);answered.push(m.action);return response},
         onMessage:{addListener:fn=>{window.onRequest=fn}},
         sendMessage:msg=>new Promise(resolve=>{if(!window.onRequest(msg,{id:"example",url,tab:{incognito:false},frameId:0},resolve))resolve(null)})}};
    }""",url)
    school.evaluate((plugin/"background.js").read_text())
    school.evaluate((plugin/"content.js").read_text().replace("location.href","window.fixtureURL"))
    wait_until(school,"outbound.includes('state')")
    school.wait_for_timeout(200)
    assert mailbox()["status"]=="off" and not school.evaluate("outbound.includes('push')")
    app=diary()
    click(app,"portal")
    assert layout(app)
    snap(app,"start")
    click(app,"sgoEnable")
    wait_until(app,"requests.some(m=>m.action==='sgoOpen')")
    assert mailbox()["status"]=="waiting"
    snap(app,"wait")
    school.evaluate("window.failOnce=true;window.dispatchEvent(new Event('pageshow'))")
    school.evaluate("document.querySelector('.room').textContent='202'")
    wait_until(school,"outbound.includes('push')");school.wait_for_timeout(140)
    assert school.evaluate("outbound.filter(x=>x==='interrupted').length===1")
    assert mailbox()["pending"] and len(mailbox()["changes"])==10
    popup=browser.new_page(viewport={"width":330,"height":330})
    base(popup);popup.route("**/*",block)
    popup.add_init_script("""window.reads=0;window.browser={runtime:{sendNativeMessage:async(id,m)=>{
        if(m.action!=="summary")throw new Error("Unexpected popup request");
        return ++reads===1?{status:"waiting"}:localMailbox(m);
    }}}""")
    popup.goto((plugin/"popup.html").as_uri())
    wait_until(popup,"document.getElementById('tasks').textContent==='3'")
    assert popup.locator("h1").inner_text()=="Записи готовы"
    assert "Алгебра" not in popup.locator("body").inner_text()
    assert popup.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert popup.evaluate("reads") == 2
    snap(popup,"popup")
    popup.emulate_media(color_scheme="dark");popup.set_viewport_size(dict(width=266,height=340))
    assert popup.evaluate("document.documentElement.scrollWidth <= innerWidth")
    snap(popup,"popup-dark");popup.close()
    school.evaluate("document.querySelector('nav').textContent='11:09:10'")
    hits=school.evaluate("outbound.length")
    school.wait_for_timeout(1600)
    assert school.evaluate("outbound.length")==hits,"An unrelated timer triggered a rescan"
    resumed(app);app.wait_for_selector(".sgo-totals")
    assert layout(app)
    snap(app,"received")
    assert not mailbox()["pending"]
    state=saved(app)
    assert len(state["grades"])==3 and len(state["lessons"])==4 and len(state["tasks"])==3
    assert state["lessons"][0]["room"]=="202" and state["grades"][1]["weight"]==2
    assert state["tasks"][0]["text"]=="Решить № 73" and len(state["sourceIndex"]["records"])==10
    assert not app.evaluate("requests.some(m=>['portal','scan','pasteSchool'].includes(m.action))")
    print("PASS · explicit opt-in, mutation, extension relay → Swift storage → automatic update on return",flush=True)
    click(app,"dismiss");app.wait_for_selector(".home-head")
    state["tasks"][0]["done"]=True;state["tasks"][0]["star"]=True;state["settings"]["widget"]=True
    app.close()
    school.evaluate("""()=>{
      document.querySelector('.room').textContent='304';document.querySelector('.hw').textContent='Решить № 74';
      document.querySelector('.mark').textContent='5';
    }""")
    wait_until(school,"outbound.filter(x=>x==='push').length>=2");school.wait_for_timeout(120)
    assert mailbox()["pending"]
    app=diary(json.dumps(state),466,678)
    wait_until(app,"requests.some(m=>m.command==='ack')")
    app.evaluate("taktGeometry({w:466,h:678,side:1,safe:[0,84,34,0],bar:[174,34],fold:[0,0,0,0]})")
    changed=saved(app)
    assert changed["tasks"][0]["done"] and changed["tasks"][0]["star"] and changed["tasks"][0]["text"]=="Решить № 74"
    assert changed["grades"][0]["value"]==5 and len(changed["grades"])==3
    assert len(changed["lessons"])==4 and changed["lessons"][0]["room"]=="304"
    wait_until(app,"requests.some(m=>m.action==='syncWidget'&&m.payload.includes('304'))")
    projection=app.evaluate("requests.filter(m=>m.action==='syncWidget').at(-1).payload")
    assert "sourceIndex" not in projection and "Решить" not in projection and "learner" not in projection
    click(app,"settings");click(app,"portal")
    assert layout(app);snap(app,"duo")
    print("PASS · cold start, changed assignments, completion, corrected marks, private widget projection",flush=True)
    # Test a repeated page, then fail a disk write and retry the same queue.
    school.evaluate("window.dispatchEvent(new Event('pageshow'))")
    wait_until(school,"outbound.filter(x=>x==='push').length>=3");school.wait_for_timeout(120)
    resumed(app)
    assert app.evaluate("requests.filter(m=>m.action==='save').length")==1 and not mailbox()["pending"]
    school.evaluate("document.querySelector('.room').textContent='305'")
    wait_until(school,"outbound.filter(x=>x==='push').length>=4");school.wait_for_timeout(160)
    app.evaluate("()=>{nextError='save';taktResume(false)}")
    app.wait_for_selector("[data-action=sgoRetry]")
    assert mailbox()["pending"]
    persisted=app.evaluate("""async()=>JSON.parse((await webkit.messageHandlers.takt.postMessage({action:'load'})).payload)""")
    assert persisted["lessons"][0]["room"]=="304"
    click(app,"sgoRetry")
    wait_until(app,"requests.filter(m=>m.action==='save').length===3")
    app.wait_for_timeout(140)
    assert not mailbox()["pending"] and saved(app)["lessons"][0]["room"]=="305"
    print("PASS · repeated page did not write, failed save kept queue, recovery completed",flush=True)
    click(app,"dismiss")
    click(app,"add");click(app,"new:tasks")
    app.wait_for_selector("#editForm")
    app.fill("#editForm [name=subject]","Геометрия")
    app.fill("#editForm [name=text]","Личный черновик")
    school.evaluate("document.querySelector('.room').textContent='309'")
    wait_until(school,"outbound.filter(x=>x==='push').length>=5");school.wait_for_timeout(145)
    app.evaluate("taktResume(false)");app.wait_for_timeout(245)
    assert mailbox()["pending"] and app.input_value("#editForm [name=text]")=="Личный черновик"
    app.locator("#editForm button[type=submit]").tap()
    wait_until(app,"requests.filter(m=>m.action==='save').length>=5");app.wait_for_timeout(230)
    stored=saved(app)
    assert not mailbox()["pending"] and stored["lessons"][0]["room"]=="309"
    assert len(stored["tasks"])==4 and stored["tasks"][-1]["text"]=="Личный черновик"
    click(app,"settings");click(app,"backup");click(app,"export:json")
    export=app.evaluate("JSON.parse(requests.filter(m=>m.action==='export').at(-1).text)")
    assert "sourceIndex" not in export and len(export["grades"])==3
    click(app,"back");click(app,"portal")
    print("PASS · draft stays open, pending update waits for the edit, private index omitted from export",flush=True)
    click(app,"sgoDisable")
    assert mailbox()["status"]=="off"
    previous=school.evaluate("outbound.filter(x=>x==='push').length")
    school.evaluate("document.querySelector('.room').textContent='306'")
    school.wait_for_timeout(1700)
    assert previous==school.evaluate("outbound.filter(x=>x==='push').length") and not mailbox()["pending"]
    click(app,"dismiss")
    app.close()
    app=diary(json.dumps(changed),951,669)
    app.evaluate("taktGeometry({w:951,h:669,side:0,safe:[18,0,20,0],bar:[174,34],fold:[456,0,39,669]})")
    click(app,"settings");click(app,"portal")
    assert layout(app);snap(app,"wide")
    click(app,"dismiss")
    app.close()
    # A diary can carry an ordinal even when no bell times are shown.
    app=diary()
    click(app,"portal");click(app,"sgoEnable")
    school.evaluate("window.dispatchEvent(new Event('pageshow'))")
    sample(untimed)
    wait_until(school,"outbound.filter(x=>x==='push').length>"+str(previous))
    school.wait_for_timeout(175);assert mailbox()["pending"]
    resumed(app);click(app,"dismiss")
    untimed_state=saved(app)
    assert not untimed_state["lessons"] and len(untimed_state["periods"])==2 and len(untimed_state["tasks"])==1
    assert "Без времени" in app.locator("#bell").inner_text()
    click(app,"tab:lessons");app.wait_for_selector("[data-action='slot:1']")
    assert app.locator(".lesson").count()==2
    assert "Труд" in app.locator(".lesson-list").inner_text()
    snap(app,"periods");click(app,"slot:1")
    assert layout(app) and "Принести картон" in app.locator(".sheet-content:visible").last.inner_text()
    snap(app,"period-detail");click(app,"dismiss")
    previous=school.evaluate("outbound.filter(x=>x==='push').length")
    sample(untimed+bells)
    wait_until(school,"outbound.filter(x=>x==='push').length>"+str(previous))
    school.wait_for_timeout(175);assert mailbox()["pending"]
    app.evaluate("taktResume(false)")
    wait_until(app,"requests.filter(m=>m.command==='ack').length===2")
    app.wait_for_timeout(250)
    timed_state=saved(app)
    assert not timed_state.get("periods") and len(timed_state["lessons"])==2
    assert [r["ordinal"] for r in timed_state["lessons"]]==[1,2]
    assert len(timed_state["tasks"])==1 and len(timed_state["grades"])==2
    assert app.locator(".lesson").count()==2 and "08:00" in app.locator(".lesson-list").inner_text()
    assert not app.locator("[data-action^='slot:']").count()
    snap(app,"with-bells")
    print("PASS · numbered periods without times, lesson detail, automatic upgrade when bell times appear",flush=True)
    # Read two independent weeks before reopening the diary, including an
    # asynchronous correction in the first week. Exercise the same scripts
    # and real queue used above, without sending even a local network request.
    def week(first):
        names=["Алгебра","Музыка","Химия","География","Литература","Биология","Английский язык"]
        days=[]
        for offset in range(5):
            day=(first+timedelta(days=offset)).strftime("%d.%m.%Y")
            cells=[]
            for index in range(7):
                start=8+index
                cells.append(f"<tr><td>{index+1}</td><td>{start}:05–{start}:50</td>"
                    f"<td>{names[index]}</td><td>Домашняя работа {index+1}</td><td>4</td></tr>")
            days.append(f"<h2>{day}</h2><table><tr><th>№ урока</th><th>Время</th>"
                "<th>Предмет</th><th>ДЗ</th><th>Оценка</th></tr>"+"".join(cells)+"</table>")
        return "<h1>Дневник</h1>"+"".join(days)
    def mutate(body):
        before=school.evaluate("outbound.filter(x=>x==='push').length")
        school.evaluate("body=>{document.body.innerHTML=body}",body)
        # Wait for the native response so the test cannot outrun a slow disk.
        wait_until(school,"answered.filter(x=>x==='push').length>"+str(before))
    a=week(date(2026,11,30));b=week(date(2026,12,7))
    mutate(a);mutate(b)
    mutate(a.replace("<td>4</td>","<td>5</td>",1))
    pending=mailbox()
    assert pending["pending"] and len(pending["changes"])==210,len(pending.get("changes",[]))
    app.evaluate("taktResume(false)")
    wait_until(app,"requests.filter(m=>m.command==='ack').length===3")
    app.wait_for_timeout(240)
    included=saved(app)
    assert [len(included[k]) for k in ("lessons","tasks","grades")]==[72,71,72]
    corrected=[g["value"] for g in included["grades"] if g["subject"]=="Алгебра" and g["day"]=="2026-11-30"]
    assert corrected==[5] and not mailbox()["pending"]
    mutate("<h2>Дневник</h2><p>Нет занятий</p>")
    assert mailbox()["status"]=="layout" and not mailbox()["pending"]
    app.evaluate("taktResume(false)");app.wait_for_timeout(220)
    click(app,"settings");click(app,"portal")
    assert app.locator(".sgo-head h3").inner_text()=="Не вижу строк дневника"
    assert saved(app)==included
    mutate("<p class='student-name'>Другой учебный профиль</p>"+b.replace("Алгебра","Математика"))
    assert mailbox()["status"]=="mismatch" and not mailbox()["pending"]
    app.evaluate("taktResume(false)")
    wait_until(app,"document.querySelector('.sgo-head h3').textContent==='Профиль изменился'")
    assert saved(app)==included and "Другой учебный профиль" not in app.locator("body").inner_text()
    print("PASS · changed visible learner did not overwrite the connected diary",flush=True)
    print("PASS · two weeks in one queue, 210 records without duplicates, early grade corrected, empty page kept the diary",flush=True)
    assert not errors,errors
    browser.close()
    print("PASS · disconnect, 402 / 466 / 951 layouts, all network requests blocked",flush=True)
if __name__=="__main__":main()
