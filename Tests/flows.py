"""Black-box diary tests in WebKit. All test records are synthetic and stay outside the app."""
from look import *
import tempfile, json
from datetime import datetime
import threading,functools,http.server
def suite(pw,engine):
 errors=[]
 options={}
 if engine=="chromium" and os.environ.get("CHROMIUM_BIN"):
    options={"executable_path":os.environ["CHROMIUM_BIN"]}
 httpd=None
 pageURL=URL
 if engine=="chromium":
    handler=functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1]/"App/Web"))
    httpd=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler)
    threading.Thread(target=httpd.serve_forever,daemon=True).start()
    pageURL="http://127.0.0.1:"+str(httpd.server_port)+"/index.html"
 browser=getattr(pw,engine).launch(**options)
 p=browser.new_page(viewport={"width":390,"height":844},locale="ru-RU",is_mobile=True,has_touch=True,reduced_motion="reduce",timezone_id="Europe/Moscow")
 p.on("pageerror",lambda e: errors.append(str(e)))
 p.on("request",lambda req:errors.append("unexpected network "+req.url) if req.url.startswith("http") and not req.url.startswith("http://127.0.0.1:") else None)
 p.set_default_timeout(9000)
 p.clock.set_fixed_time("2026-12-10T07:33:34Z")
 p.goto(pageURL)
 def A(a):return p.locator('[data-action="'+a+'"]:visible').first
 def click(a):A(a).tap()
 def named(n):return p.locator('[name="'+n+'"]:visible').first
 def fill(n,v):named(n).fill(v)
 def submit():p.locator("form button[type=submit]").last.tap()
 def data():return p.evaluate("JSON.parse(localStorage.getItem('takt.v1'))")
 def saved():
    p.wait_for_selector(".sheet",state="detached")
    assert not p.locator('.feedback').count() or not p.locator('.feedback').inner_text()
 def note(t):print(engine,t,flush=True)
 try:
    click('setup');fill('name','Марк');fill('group','9 Б');click('accent:lime');submit()
    p.wait_for_selector('.home-head')
    assert data()['settings']['accent']=='lime' and data()['profile']['name']=='Марк'
    p.reload();p.wait_for_selector('.home-head');assert "Марк" in p.locator(".home-head").inner_text()
    note("profile persists")
    click("tab:lessons");click("addSchedule");click("new:lessons");fill("subject","Алгебра")
    fill("room","101");fill("from","10:10");fill("to","10:55");submit();saved()
    assert data()["lessons"][0]["room"]=="101";assert "Идёт" in p.locator('.lesson').inner_text()
    click("new:lessons");fill("subject","Химия");fill("from","10:30");fill("to","11:15");submit()
    p.wait_for_function("document.querySelector('.feedback').textContent.length > 0")
    assert len(data()["lessons"])==1
    fill('from','11:05');fill('to','11:50');submit();saved()
    assert len(data()["lessons"])==2
    note("schedule and overlap check")
    click("add");click("new:tasks");fill("subject","Алгебра");fill("text","<b>Тест</b> и § 26");click("due:lesson")
    assert named("day").input_value()=="2026-12-17"
    named("star").check();submit();saved();click("tab:tasks")
    assert p.locator('.task-body p').inner_text()=="<b>Тест</b> и § 26"
    assert p.locator('.task-body p b').count()==0
    p.locator('.check-btn').first.tap();p.wait_for_selector(".task",state="detached");assert data()["tasks"][0]["done"]
    click("undo");p.wait_for_selector(".task");assert not data()["tasks"][0]["done"]
    click("search");fill("query","Химия");p.wait_for_selector(".task",state="detached")
    fill("query","алгебра");p.wait_for_selector(".task");click("search")
    note("homework, next lesson, escaping, toggle, undo and search")
    click("tab:grades");click("new:grades");fill("subject","Алгебра")
    p.locator('.marks label').nth(3).tap();named("weight").select_option("2");submit();saved()
    assert data()["grades"][0]["weight"]==2
    p.locator(".subject").first.tap();assert "пятёрки" in p.locator("#simulation").inner_text()
    named("target").select_option("5");assert "недостижимо" in p.locator("#simulation").inner_text()
    p.locator('.sheet-head [data-action=dismiss]').tap()
    click("gradeFilter:date");p.wait_for_selector(".grade-row")
    note("grade simulator and filters")
    click("tab:home");click("ask");click("sample:1")
    assert "Химия" in p.locator(".reply").inner_text()
    click("follow:0");p.wait_for_selector(".lesson");assert p.locator(".lesson").count()==2
    click("tab:home");click("ask");before_tasks=len(data()["tasks"])
    fill("q","Запиши важное ДЗ по алгебре на завтра: № 214, 215");submit()
    click("follow:1")
    assert named("subject").input_value()=="Алгебра"
    assert named("text").input_value()=="№ 214, 215" and named("star").is_checked()
    assert len(data()["tasks"])==before_tasks
    fill("text","Изменённый черновик");submit();saved()
    assert data()["tasks"][-1]["text"]=="Изменённый черновик"
    click("undo");saved();assert len(data()["tasks"])==before_tasks
    note("assistant draft, explicit review, editing, save and undo")
    click("settings");click("import:lessons");fill("text","Пн\n8:30-9:15 Физика каб. 103\n9:25-10:10 Биология каб. 204\nне урок");submit()
    p.wait_for_selector("#reviewForm")
    assert p.locator("#reviewForm [type=checkbox]").count()==2
    p.locator("#reviewForm [type=checkbox]").last.uncheck();submit();saved()
    assert len(data()["lessons"])==3
    note("assistant and reviewed import")
    click("tab:home");click("layout");click("block:week");click("move:bell:-1");p.locator('.sheet-head [data-action=dismiss]').tap()
    assert data()["settings"]["layout"][0]=="bell" and "week" in data()["settings"]["hidden"]
    click("settings");click("style");click("effect:snow");click("shape:star");click("toggle:seconds")
    p.locator('.sheet-head [data-action=dismiss]').tap();p.reload();p.wait_for_selector(".dots-clock")
    assert data()["settings"]["effect"]=="snow" and data()["settings"]["seconds"]
    note("wall and style persist")
    click("settings");click("backup")
    with p.expect_download() as grab:click("export:json")
    backup=grab.value.path();assert json.loads(backup.read_text())==data()
    with p.expect_download() as grab:click("export:calendar")
    assert "BEGIN:VEVENT" in grab.value.path().read_text()
    with p.expect_file_chooser() as picker:click("restoreFile")
    picker.value.set_files({"name":"test.json","mimeType":"application/json","buffer":backup.read_bytes()})
    click("doRestore");saved()
    assert len(data()["lessons"])==3
    note("backup, calendar and restore")
    click("tab:lessons");p.locator('.lesson').first.tap()
    p.locator('[data-action^="skip:"]:visible').first.tap();saved()
    assert p.locator(".lesson").count()==1
    click("week:1");assert p.locator(".lesson").count()==2
    click("today");click("dayMenu");p.locator('[data-action^="unskip:"]:visible').first.tap();saved()
    assert p.locator(".lesson").count()==2
    note("single-day cancellation")
    click("settings");click("confirmErase");click("erase");p.wait_for_selector('[data-action=setup]')
    assert not data()
    note("deliberate reset")
    assert not errors,errors
 except Exception:
    print("browser errors",errors,flush=True)
    p.screenshot(path=str(OUT/(engine+"-failure.png")))
    print(p.locator('body').inner_text()[-360:])
    raise
 finally:
    browser.close()
    if httpd: httpd.shutdown()
if __name__=="__main__":
 with sync_playwright() as pw:
    for engine in sys.argv[1:] or ["webkit"]:suite(pw,engine)
