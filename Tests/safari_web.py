"""Offline test of the Safari code, real Swift inbox and bundled diary in WebKit.
No connection to SGO or any login. Browser messaging and app calls are local shims.
"""
import json, os, shutil, subprocess, sys, tempfile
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
def main():
  with tempfile.TemporaryDirectory(prefix="takt-safari-") as work,sync_playwright() as pw:
    path=Path(work)
    pages=path/"Web"
    plugin=path/"Plugin"
    plugin.mkdir()
    shutil.copytree(ROOT/"App"/"Web",pages)
    client(pages);extension(plugin)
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
    # A local rendition of the browser runtime. Exercise the exact scripts with
    # only location.href replaced with the fixture label, without navigating.
    school.evaluate("""url=>{
       window.fixtureURL=url;window.outbound=[];
       window.browser={runtime:{id:"example",getURL:leaf=>"safari-web-extension://example/"+leaf,
         sendNativeMessage:async(id,m)=>{outbound.push(m.action);return localMailbox(m)},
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
    school.evaluate("document.querySelector('.room').textContent='202'")
    wait_until(school,"outbound.includes('push')");school.wait_for_timeout(140)
    assert mailbox()["pending"] and len(mailbox()["changes"])==10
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
    assert not errors,errors
    browser.close()
    print("PASS · disconnect, 402 / 466 / 951 layouts, all network requests blocked",flush=True)
if __name__=="__main__":main()
