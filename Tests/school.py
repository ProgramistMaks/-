"""Synthetic school day, local review and undo. No sign-in or live data."""
from look import *
from host import native_test
import json
card="""Моя школа
Пн, 14 декабря
08:30–09:15
Алгебра
Каб. 304
ДЗ: § 12, № 74
Оценка 5×2
09:25–10:10 Биология каб. 201
Домашнее задание
Выучить тему
Задано на 15.12"""
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":393,"height":852},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    p.set_default_timeout(6500)
    p.add_init_script(native_test.replace('case "scan":return','case "scan":if(msg.batch)return '+json.dumps(card)+';return'))
    faults=[]
    p.on("pageerror",lambda e:faults.append(str(e)))
    p.on("request",lambda r:faults.append(r.url) if r.url.startswith("http") else None)
    p.clock.set_fixed_time("2026-12-14T05:33:34Z")
    p.goto(URL)
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def submit():p.locator("form button[type=submit]:visible").last.tap()
    def last(a):return p.evaluate("a=>window.requests.filter(r=>r.action===a).at(-1)",a)
    def data():return json.loads(last("save")["payload"])
    def shot(name):
        p.wait_for_timeout(145)
        assert p.evaluate("Array.from(document.querySelectorAll('.sheet,.sheet-content,.school-counts')).every(e=>e.scrollWidth<=e.clientWidth+2)")
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("school-"+name+".png")))
    def close():p.locator(".sheet-head [data-action=dismiss]").first.tap()
    try:
        # There is no profile step between returning from the official service and review.
        click("portal");click("portalMode:paste");click("openPortal:external")
        p.evaluate("window.taktResume(false);window.taktSchoolReturn()")
        p.wait_for_selector("#review-records input")
        assert last("save") is None and last("pasteSchool") is not None
        submit();p.wait_for_selector(".task-body")
        assert data()["tasks"][0]["subject"]=="География"
        click("undo");assert not data()["tasks"]
        click("settings");click("confirmErase");click("erase")
        p.wait_for_selector("[data-action=setup]")
        click("setup");p.fill("[name=name]","Тест");submit();p.wait_for_selector(".home-head")
        click("settings");click("widget");click("toggle:widget");close()
        click("portal");shot("portal")
        assert "gosuslugi.ru" in p.locator(".portal-card").inner_text()
        assert "Волгоградская область" in p.locator(".portal-card").inner_text()
        click("school");shot("start")
        p.evaluate("window.nextError='pasteSchool'")
        click("schoolPaste");wait_until(p,"document.querySelector('.feedback').textContent.includes('Сбой')")
        assert p.input_value("#schoolForm textarea")==""
        click("schoolPaste")
        assert p.input_value("#schoolForm textarea")=="География\nДЗ: Карта"
        assert set(last("pasteSchool"))=={"action","accent"}
        click("schoolPaste")
        assert "— Следующий документ —" in p.input_value("#schoolForm textarea")
        p.fill("#schoolForm textarea","")
        click("schoolScan");assert last("scan")["batch"]
        assert p.input_value("#schoolForm textarea")==card
        submit();shot("review")
        assert len(data()["lessons"])==0
        assert p.locator("#review-records input").count()==5
        assert p.locator("#school-counts button").count()==3
        click("chooseSchool:grades");assert "4 из 5" in p.locator(".review-save").inner_text()
        click("chooseSchool:tasks");assert "2 из 5" in p.locator(".review-save").inner_text()
        click("selectNone");assert p.locator(".review-save button").is_disabled()
        click("selectAll")
        click("back");assert p.input_value("#schoolForm textarea")==card
        submit();p.evaluate("window.nextError='save'");submit()
        wait_until(p,"document.querySelector('.feedback').textContent.includes('Сбой')")
        assert p.locator("#review-records input").count()==5
        submit();p.wait_for_selector(".lesson")
        assert len(data()["lessons"])==2 and len(data()["tasks"])==2 and data()["grades"][0]["weight"]==2
        assert data()["tasks"][1]["day"]=="2026-12-15"
        assert len(json.loads(last("syncWidget")["payload"])["days"][0]["lessons"])==2
        assert "§ 12" not in last("syncWidget")["payload"]
        click("undo");assert not data()["tasks"] and not data()["lessons"] and not data()["grades"]
        click("settings");click("import:lessons");click("school")
        with p.expect_file_chooser() as picker:click("schoolFile")
        csv="Дата;Предмет;ДЗ;Оценка\n14.12;Физика;§ 77;5\n14.12;Химия;стр. 4;4"
        picker.value.set_files({"name":"test.csv","mimeType":"text/csv","buffer":csv.encode("cp1251")})
        wait_until(p,"document.querySelector('#schoolForm textarea').value.includes('Физика')")
        submit()
        for w,h,fold in [(320,568,[0,0,0,0]),(890,626,[425,0,40,626]),(626,890,[0,420,626,50])]:
            p.set_viewport_size({"width":w,"height":h})
            p.evaluate("g=>window.taktGeometry(g)",dict(w=w,h=h,safe=[12,0,14,0],fold=fold,type=165))
            shot("reading-"+str(w))
            assert "4 из 4" in p.locator(".review-save").inner_text()
        p.set_viewport_size({"width":393,"height":852})
        p.evaluate("window.taktGeometry({w:393,h:852})")
        click("chooseSchool:grades");submit()
        assert len(data()["tasks"])==2 and not data()["grades"]
        click("settings");click("import:lessons");click("school")
        p.fill("#schoolForm textarea","Предмет;ДЗ\nХимия;<img src=x onerror=alert(1)>")
        submit()
        assert p.locator("#review-records img").count()==0
        assert not faults,faults
        print("PASS · combined review, scanning reply, CSV, weight, retry, widget, undo and fixed-size folds")
    except Exception:
        p.screenshot(path=str(OUT/"school-failure.png"));print(faults);raise
    finally:
        browser.close()
