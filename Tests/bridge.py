"""Verify the bundled UI's side of the iOS message boundary, without any real account."""
from look import *
import json,re
from host import native_test
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":393,"height":852},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    p.set_default_timeout(8000)
    p.add_init_script(native_test)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("request",lambda r: errors.append("Unexpected request to "+r.url) if r.url.startswith("http") else None)
    p.clock.set_fixed_time("2026-12-10T05:33:34Z")
    p.goto(URL)
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def submit():p.locator('form button[type=submit]').last.tap()
    def last(a):
        return p.evaluate("a=>window.requests.filter(r=>r.action===a).at(-1)",a)
    def close():p.locator('.sheet-head [data-action=dismiss]').tap()
    def appdata():return json.loads(last("save")['payload'])
    def schedule():return json.loads(last('syncWidget')['payload'])
    try:
        click("portal")
        assert "gosuslugi.ru" in p.locator(".portal-card").inner_text()
        assert p.locator(".sheet-portal input").count()==0
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/"portal.png"))
        click("openPortal");assert last("portal")==dict(action="portal",external=False,mode="scan")
        assert not last("save") and not last("scan")
        click("back");click("portalMode:paste")
        click("openPortal:external");assert last("portal")==dict(action="portal",external=True,mode="paste")
        assert not last("save")
        p.evaluate("taktSchoolReturn()")
        p.wait_for_selector("#review-records input")
        assert not last("save")
        click("back");click("back")
        click("setup");p.fill("[name=name]","Тест")
        p.evaluate("window.nextError='save'")
        submit()
        wait_until(p,"document.querySelector('.feedback').textContent.includes('Сбой')")
        assert p.input_value("[name=name]")=="Тест"
        submit();p.wait_for_selector(".home-head")
        assert appdata()["profile"]["name"]=="Тест"
        assert p.evaluate("localStorage.length")==0
        assert p.evaluate("document.body.classList.contains('low-power')")
        click("settings");click("lock")
        assert last("lock")["enable"]
        click("import:lessons");click("ocr")
        assert "Биология" in p.input_value("#importForm textarea")
        submit();submit()
        p.wait_for_selector(".lesson")
        assert "Биология" in p.locator(".lesson").first.inner_text()
        assert appdata()["lessons"][0]["room"]=="115"
        assert not schedule()["days"]
        click("settings");click("widget");click("toggle:widget")
        assert schedule()["days"][0]["lessons"][0]["subject"]=="Биология"
        assert len(schedule()["days"])==35
        assert "Тест" not in last("syncWidget")["payload"]
        click("export:scriptable")
        assert last("export")["filename"]=="Такт.js"
        assert "Биология" in last("export")["text"] and "Тест" not in last("export")["text"]
        click("toggle:widget");assert not schedule()["days"]
        click("back");click("alerts");submit()
        assert last("schedule")["allow"]
        assert last("schedule")["items"][0]["title"]=="Биология"
        close()
        p.evaluate("window.taktRoute('tasks')");p.wait_for_selector(".page.tasks")
        p.evaluate("window.taktRoute('lessons')");p.wait_for_selector(".page.lessons")
        p.evaluate("window.taktResume(false)")
        assert not p.evaluate("document.body.classList.contains('low-power')")
        click("settings");click("confirmErase");click("erase")
        p.wait_for_selector('[data-action=setup]')
        assert last("erase") and not errors,errors
        print("PASS · portal boundary, save error, lock, OCR review, App Group opt-in, export, alerts, routes, erase")
    except Exception:
        print(errors, p.locator("body").inner_text()[-380:])
        p.screenshot(path=str(OUT/"bridge-failure.png"))
        raise
    finally:
        browser.close()
