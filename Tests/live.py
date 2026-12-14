"""Check the diary half of the user-triggered ActivityKit flow in real WebKit."""
from look import *
from host import native_test
import json
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":393,"height":852},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    p.set_default_timeout(10000)
    p.add_init_script("window.beginData=localStorage.getItem('takt.v1');"+native_test)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    def instant(t):
        p.clock.set_fixed_time("2026-12-10T"+t+"Z")
    instant("07:33:34")
    p.goto(URL)
    p.evaluate(seed)
    p.reload()
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def actions(command="start"):
        return p.evaluate("c=>window.requests.filter(r=>r.action==='bell'&&r.command===c)",command)
    def shot(name):
        p.wait_for_timeout(170)
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("activity-"+name+".png")))
    def last(a):
        return p.evaluate("a=>window.requests.filter(r=>r.action===a).at(-1)",a)
    def close():p.locator('.sheet-head [data-action=dismiss]').tap()
    try:
        click("settings");click("widget");click("activity")
        assert p.locator(".activity-time").text_content()=="31:26"
        assert not actions()
        shot("ready")
        click("bellAction:start")
        p.wait_for_selector("[data-action='bellAction:stop']")
        assert len(actions())==1
        data=json.loads(actions()[0]["payload"])
        assert data["room"]=="208" and "209" in data["following"]
        assert not any(n in data for n in ["teacher","tasks","grades","profile"])
        shot("running")
        click("bellAction:stop")
        assert len(actions("stop"))==1
        click("bellAction:start")
        instant("08:05:00")
        p.evaluate("taktResume(false)")
        p.wait_for_selector("[data-action='bellAction:start']")
        assert p.locator(".activity-time").text_content()=="10:00"
        assert "Перемена" in p.locator(".activity-box").text_content()
        assert len(actions())==2
        click("bellAction:start")
        assert json.loads(actions()[-1]["payload"])["pause"]
        p.set_viewport_size({"width":320,"height":568})
        shot("break")
        assert p.evaluate("document.querySelector('.sheet-content').scrollWidth<=document.querySelector('.sheet-content').clientWidth")
        close()
        p.evaluate("taktRoute('lessons')")
        p.locator(".lesson").filter(has_text="Физкультура").first.tap()
        click("activity")
        assert p.locator("[data-action='bellAction:stop']").count()==1
        click("bellAction:stop")
        p.evaluate("window.liveDisabled=true;taktResume(false)")
        p.wait_for_selector("[data-action='bellAction:status']")
        assert p.locator("[data-action='bellAction:start']").count()==0
        p.evaluate("window.liveDisabled=false")
        click("bellAction:status")
        p.wait_for_selector("[data-action='bellAction:start']")
        instant("15:15:00")
        p.evaluate("taktResume(false)")
        assert p.locator(".sheet-activity .empty").count()==1
        assert p.locator("[data-action='bellAction:start']").count()==0
        close()
        p.evaluate("taktRoute('next')")
        assert "Завтра" in p.locator(".page.lessons").text_content()
        click("tab:tasks");click("add");click("new:tasks")
        p.fill('#editForm [name=subject]',"Сохранить текст")
        p.evaluate("taktRoute('lessons')")
        assert p.input_value('#editForm [name=subject]')=="Сохранить текст"
        assert p.locator("[data-action='goRoute:lessons']").count()==1
        assert not errors,errors
        print("PASS · Live Activity preview, explicit start, stop, no auto-restart, permission, next school day, edit protection")
    except Exception:
        print(errors,p.locator("body").inner_text()[-480:])
        shot("failed")
        raise
    finally:
        browser.close()
