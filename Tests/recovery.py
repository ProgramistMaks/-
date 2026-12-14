"""Corrupt file recovery and overlapping system requests, using synthetic data only."""
from look import *
from host import native_test
import json
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":390,"height":844},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    p.set_default_timeout(10000)
    p.add_init_script('window.beginData="not-json";'+native_test)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.goto(URL)
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def close():p.locator('.sheet-head [data-action=dismiss]').tap()
    def latest(action):return p.evaluate("a=>requests.filter(r=>r.action===a).at(-1)",action)
    def restore(contents):
        with p.expect_file_chooser() as picker:click("restoreFile")
        picker.value.set_files({"name":"backup.json","mimeType":"application/json","buffer":contents})
    try:
        p.wait_for_selector("#retry")
        assert not latest("save")
        restore(b"{BAD FILE")
        p.wait_for_selector("#notice.shown")
        assert not latest("save") and not latest("erase")
        p.evaluate(seed)
        raw=json.loads(p.evaluate("localStorage.getItem('takt.v1')"))
        raw["settings"].update(widget=True,notify=True,widgetTasks=True)
        restore(json.dumps(raw).encode())
        p.wait_for_selector('[data-action="doRestore"]')
        assert not latest("save")
        click("doRestore");p.wait_for_selector(".home-head")
        config=json.loads(latest("save")["payload"])["settings"]
        assert not any(config[k] for k in ("widget","notify","widgetTasks"))
        p.evaluate("taktRoute('lessons')");p.wait_for_selector(".page.lessons")
        assert "Английский" in p.locator(".live-now").first.text_content()
        p.clock.set_fixed_time("2026-12-10T08:18:00Z")
        p.evaluate("taktResume(false)")
        assert "Физкультура" in p.locator(".live-now").first.text_content()
        click("settings");click("style");click("toggle:haptics")
        haptics=p.evaluate("requests.filter(r=>r.action==='haptic').length")
        click("back");click("widget")
        assert p.evaluate("requests.filter(r=>r.action==='haptic').length")==haptics
        p.evaluate("window.nextError='schedule'")
        click("toggle:widget")
        assert len(json.loads(latest("syncWidget")["payload"])["days"])==35
        p.evaluate("window.pauseAction='syncWidget'")
        click("toggle:widgetTasks")
        p.wait_for_function("typeof window.resumeAction==='function'")
        assert json.loads(latest("syncWidget")["payload"])["totalTasks"]==5
        click("toggle:widget")
        p.evaluate("taktResume(false);taktResume(true)")
        close()
        click("settings");click("confirmErase");click("erase")
        assert not latest("erase")
        p.evaluate("window.resumeAction()")
        p.wait_for_selector('[data-action=setup]')
        assert latest("erase")
        p.evaluate("taktResume(false)")
        assert p.evaluate("requests.findLastIndex(r=>r.action==='syncWidget')<requests.findIndex(r=>r.action==='erase')")
        assert p.evaluate("webkit.messageHandlers.takt.postMessage({action:'inspectProjection'})")==""
        assert not errors,errors
        print("PASS · corrupt restore, clock resume, haptic preference, failed alert, pending widget write drained before erase")
    except Exception:
        print(errors,p.locator("body").inner_text()[-360:])
        p.screenshot(path=str(OUT/"recovery-failed.png"))
        raise
    finally:
        browser.close()
