"""The return is only a request to choose data. A real user's account is never simulated."""
from look import *
from host import native_test
import json,base64,zipfile,tempfile,argparse

args=argparse.ArgumentParser()
args.add_argument("--archive",type=Path)
opts=args.parse_args()
csv=(Path(__file__).resolve().parents[1]/"Docs"/"day.csv").read_bytes()
cal="""BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
SUMMARY:Биология
DTSTART:20261214T092500
DTEND:20261214T101000
LOCATION:207
END:VEVENT
END:VCALENDAR"""
photo="Расписание\nФизика\n08:30–09:15\nКаб. 103\nДомашнее задание\nПовторить главу\nОценка 5×2"
def envelope(body,kind="table"):
    return {"type":kind,"value":base64.b64encode(body).decode()}
with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
    with_widget=True
    link=URL
    if opts.archive:
        with zipfile.ZipFile(opts.archive) as z:
            prefix="Payload/Takt.app/Web/"
            with_widget="Payload/Takt.app/PlugIns/Now.appex/Info.plist" in z.namelist()
            for item in z.namelist():
                if item.startswith(prefix):
                    leaf=item[len(prefix):]
                    assert Path(leaf).name==leaf
                    (Path(work)/leaf).write_bytes(z.read(item))
        link=(Path(work)/"index.html").as_uri()
    browser=pw.webkit.launch()
    faults=[]
    def fresh(start="",w=393,h=852,motion=False):
        global p
        p=browser.new_page(viewport={"width":w,"height":h},locale="ru-RU",is_mobile=True,has_touch=True,timezone_id="Europe/Moscow",reduced_motion="no-preference" if motion else "reduce")
        p.set_default_timeout(6500)
        p.on("pageerror",lambda e:faults.append(str(e)))
        p.on("request",lambda r:faults.append(r.url) if r.url.startswith("http") else None)
        host=native_test.replace('case "scan":return','case "scan":if(window.picture!==undefined)return window.picture;return')
        host=host.replace('case "load":return {','case "load":return {schoolReturn:!!window.openedCopy||!!window.pendingMode,')
        p.add_init_script("window.testStandalone="+json.dumps(not with_widget)+";"+start+";"+host)
        p.clock.set_fixed_time("2026-12-14T07:36:34Z")
        p.goto(link)
        p.wait_for_selector('[data-action=setup],.page',state='attached')
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def submit():p.locator("#reviewForm [type=submit]").tap()
    def count(action):return p.evaluate("a=>requests.filter(r=>r.action===a).length",action)
    def data():return json.loads(p.evaluate("requests.filter(r=>r.action==='save').at(-1).payload"))
    def close():p.locator(".sheet-head [data-action=dismiss]").first.tap()
    def review(n):
        wait_until(p,"n=>document.querySelectorAll('#review-records input').length===n",n)
    def shot(name):
        wait_until(p, "Array.from(document.querySelectorAll('.sheet,.sheet-content')).every(n=>!n.getAnimations().some(a=>a.playState==='running'))")
        p.wait_for_timeout(175)
        assert not p.evaluate("Array.from(document.querySelectorAll('.sheet,.sheet-content,.portal-flow,.portal-tabs')).some(n=>n.scrollWidth>n.clientWidth+1)")
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("return-"+name+".png")))
    def external(mode="scan"):
        if not p.locator('[data-action="portal"]:visible').count(): click("add")
        click("portal")
        if mode!="scan":click("portalMode:"+mode)
        click("openPortal:external");p.wait_for_selector("#schoolForm")
        assert p.evaluate("requests.filter(r=>r.action==='portal').at(-1).mode")==mode
    def returned():p.evaluate("taktResume(false); taktSchoolReturn()")
    try:
        # Simulate the real app returning after launch, then a later unrelated foreground event.
        fresh("window.picture="+json.dumps(photo),motion=True)
        click("portal");shot("start")
        click("openPortal:external")
        p.wait_for_selector("#schoolForm")
        assert count("portal")==1 and count("scan")==0 and count("save")==0
        p.evaluate("window.pauseAction='scan'")
        returned()
        wait_until(p,"typeof window.resumeAction==='function'")
        p.evaluate("taktSchoolReading(1,3);taktSchoolReading(3,8)")
        assert "1 из 3" in p.locator(".school-source").inner_text()
        p.evaluate("window.resumeAction()")
        review(3);shot("review")
        assert count("save")==0 and count("scan")==1
        p.evaluate("taktResume(false);taktResume(true)")
        assert count("scan")==1 and count("save")==0
        submit();p.wait_for_selector(".lesson")
        assert data()["lessons"][0]["room"]=="103" and data()["grades"][0]["weight"]==2
        assert data()["tasks"][0]["text"]=="Повторить главу"
        shot("accepted")
        external();returned()
        wait_until(p,"document.querySelector('#sheetTitle')?.textContent==='Уже в дневнике'")
        assert count("save")==1 and not p.locator("#reviewForm").count()
        shot("duplicate");close()
        # A late document intent must never replace a task the user is still editing.
        click("add");click("new:tasks")
        p.fill('#editForm [name=subject]',"История")
        p.fill('#editForm [name=text]',"Закончить конспект")
        old=count("takeSchoolReturn")
        p.evaluate("f=>{window.openedCopy=f;taktSchoolReturn()}",envelope(cal.encode(),"calendar"))
        p.wait_for_timeout(220)
        assert count("takeSchoolReturn")==old and p.input_value('#editForm [name=text]')=="Закончить конспект"
        close();review(1)
        assert "Биология" in p.locator("#review-records").inner_text() and count("save")==1
        p.close()
        print("PASS · actual bundled UI, photo return, confirmation, duplicate handling, late calendar attachment, unsaved editor",flush=True)
        # Reopening when the web process was gone. Test a new iOS copy of a CSV.
        fresh("window.openedCopy="+json.dumps(envelope(csv)),466,678)
        review(14);assert count("save")==0
        p.evaluate("window.taktGeometry({w:466,h:678,side:1,safe:[0,84,34,0],bar:[174,34]})")
        shot("file-cold")
        click("chooseSchool:grades");submit();p.wait_for_selector(".lesson")
        st=data()
        assert len(st["lessons"])==7 and len(st["tasks"])==4 and not st["grades"]
        click("undo")
        assert all(not data()[kind] for kind in ("grades","lessons","tasks"))
        p.close()
        fresh("window.openedCopy="+json.dumps(envelope(b"\xef\xbb\xbf"+cal.encode())))
        review(1)
        assert "Биология" in p.locator("#review-records").inner_text() and count("save")==0
        p.close()
        fresh("window.pendingMode='paste'")
        review(1);assert count("pasteSchool")==1 and count("save")==0
        click("back")
        assert p.input_value("#schoolForm textarea").startswith("География")
        close()
        external("file");p.evaluate("f=>window.testFile=f",envelope(csv))
        returned();review(14);assert count("save")==0
        close()
        print("PASS · cold return after restart, native file selection, 14 records, back, filters, undo",flush=True)
        # The user selected no photos, then picked an auth screen by mistake.
        p.evaluate("window.picture=''")
        external();returned()
        wait_until(p,"document.querySelector('.school-source').textContent.includes('Ничего не выбрано')")
        assert count("save")==0
        p.evaluate("window.picture='Вход в Госуслуги\\nКод подтверждения'")
        click("schoolScan")
        wait_until(p,"document.querySelector('.feedback').textContent.includes('экран входа')")
        assert not p.input_value("#schoolForm textarea") and count("save")==0
        shot("rejected")
        p.evaluate("txt=>window.picture=txt",photo);click("schoolScan");review(3)
        p.evaluate("window.nextError='save'");submit()
        wait_until(p,"document.querySelector('.feedback').textContent.includes('Сбой')")
        assert p.locator("#review-records input").count()==3
        submit();p.wait_for_selector(".lesson")
        assert len(data()["tasks"])==1
        p.close()
        print("PASS · cancellation, reject sign-in form, retry recognition and failed save without data loss",flush=True)
        fresh("window.pendingMode='expired'")
        p.wait_for_selector("#schoolForm")
        assert "15 минут" in p.locator(".school-source").inner_text()
        assert count("scan")==0 and count("pasteSchool")==0
        close()
        # A native promise can finish after the application has returned.
        p.evaluate("window.pauseAction='portal'")
        click("portal");click("portalMode:file");click("openPortal")
        wait_until(p,"typeof window.resumeAction==='function'")
        p.evaluate("f=>{window.testFile=f;taktSchoolReturn();window.resumeAction()}",envelope(csv))
        review(14)
        assert count("schoolFile")==1 and count("save")==0
        close()
        click("portal");p.evaluate("window.nextError='portal'");click("openPortal:external")
        wait_until(p,"document.querySelector('.feedback').textContent.includes('Сбой')")
        assert not p.locator("#schoolForm").count()
        for w,h in [(320,568),(375,667),(402,874),(874,402),(466,678),(951,669),(669,951)]:
            p.set_viewport_size({"width":w,"height":h})
            p.evaluate("([w,h])=>window.taktGeometry({w,h,type:w===320?155:100,safe:w===466?[0,84,34,0]:[18,0,20,0],side:w===466?1:0,bar:[174,34],fold:w===951?[456,0,39,669]:[0,0,0,0]})",[w,h])
            shot("size-"+str(w))
        assert not faults, faults
        print("PASS · expired trip, raced Safari completion, failed opening, seven layouts and zero network requests from the diary page",flush=True)
    except Exception:
        p.screenshot(path=str(OUT/"return-failure.png"))
        print("Observed native actions",p.evaluate("window.requests.map(r=>r.action).slice(-20)"),"errors",faults)
        raise
    finally:
        browser.close()
