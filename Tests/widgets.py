"""Home and lock screen widget previews; all synthetic. Run against bundled WebKit UI."""
from look import *
from datetime import datetime
import json
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":393,"height":852},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True)
    p.set_default_timeout(9000)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    def instant(t):
        p.clock.set_fixed_time("2026-12-10T"+t+"Z")
    instant("07:33:34")
    p.goto(URL)
    p.evaluate(seed)
    p.reload()
    def click(a):
        p.locator('[data-action="'+a+'"]:visible').first.tap()
    def inspect(name):
        p.wait_for_timeout(580)
        if not os.environ.get("NO_CAPTURE"):
            p.screenshot(path=str(OUT/("widget-"+name+".png")))
        invalid=p.evaluate("""()=>[...document.querySelectorAll('.sheet-content,.wg-card,.wg-main,.wg-lock,.wg-column,.wg-task,.wg-chart,.wg-list,.wg-line,.wg-hero,.wg-accessories,.wg-task-head,.seg')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className+' '+n.clientWidth+' vs '+n.scrollWidth)""")
        if invalid:errors.append(name+' '+str(invalid))
    click("settings");click("widget");inspect("medium")
    assert p.locator(".wg-time").text_content()=="31:26"
    assert p.locator(".wg-line").count()==7
    assert "209" in p.locator(".wg-short").text_content()
    assert "Английский" in p.locator(".wg-hot").text_content()
    click("widgetSize:small");inspect("small")
    click("widgetSize:large");inspect("large")
    assert p.locator(".wg-column").count()==7
    assert p.locator(".wg-column b").all_text_contents()==["7","6","0","0","7","6","5"]
    click("toggle:widgetTasks");inspect("homework")
    assert p.locator(".wg-task").count()==3
    assert "№ 214" not in p.locator(".wg-lower").inner_text()
    click("widgetFace:lock");inspect("lock")
    assert p.locator(".wg-time").all_text_contents()==["31:26","31:26"]
    instant("08:05:00");p.evaluate("window.taktResume(false)")
    assert p.locator(".wg-time").all_text_contents()==["10:00","10:00"]
    assert "Физ-ра" in p.locator(".wg-rect").text_content()
    inspect("break")
    click("widgetFace:springboard");click("widgetSize:medium")
    instant("15:00:00");p.evaluate("window.taktResume(false)")
    inspect("done")
    assert "Уроки окончены" in p.locator(".wg-card").text_content()
    p.clock.set_fixed_time("2026-12-12T10:00:00Z");p.evaluate("window.taktResume(false)")
    inspect("weekend")
    assert "Свободный день" in p.locator(".wg-card").text_content()
    p.set_viewport_size({"width":320,"height":568})
    click("widgetSize:large");inspect("compact")
    with p.expect_download() as grab:click("export:scriptable")
    script=grab.value.path().read_text()
    assert "Алгебра" in script and "Такт" in script and "№ 214" not in script and "Марк" not in script
    assert not errors,errors
    print("PASS · Small, medium, large, Lock Screen, homework, breaks, last class, weekend, export")
    browser.close()
