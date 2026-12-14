"""Import review, day selection and staged changes with a real WebKit page."""
from look import *
import json
with sync_playwright() as pw:
    browser=pw.webkit.launch()
    p=browser.new_page(viewport={"width":355,"height":626},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True,reduced_motion="reduce")
    p.set_default_timeout(10000)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.goto(URL)
    p.evaluate(seed)
    p.reload()
    def click(a):p.locator('[data-action="'+a+'"]:visible').last.tap()
    def submit():p.locator(".sheet form button[type=submit]").last.tap()
    def shot(name):
        if not os.environ.get("NO_CAPTURE"):p.screenshot(path=str(OUT/("import-"+name+".png")))
    def saved():return p.evaluate("JSON.parse(localStorage.getItem('takt.v1'))")
    try:
        click("settings");click("import:lessons")
        assert p.input_value("#importForm [name=day]")=="2026-12-10"
        p.fill("#importForm textarea","Чт\n1\n08:30\n09:15\nХимия\nкаб. 12")
        click("importKind:tasks")
        assert p.input_value("#importForm [name=day]")=="2026-12-11"
        p.fill("#importForm textarea","Сегодня\nФизика\nДЗ: Выучить слова")
        click("importKind:lessons")
        assert "Химия" in p.input_value("#importForm textarea")
        click("importKind:tasks")
        assert "Выучить слова" in p.input_value("#importForm textarea")
        submit()
        row=p.locator("#reviewForm .checkbox")
        assert "10 дек" in row.inner_text()
        click("back")
        assert "Выучить слова" in p.input_value("#importForm textarea")
        click("importKind:grades")
        p.fill("#importForm textarea","\n".join(f"Предмет {i}Б: 5 4 5×2" for i in range(120)))
        submit()
        p.wait_for_selector("#reviewForm")
        assert row.count()==24
        assert "360 из 360" in p.locator(".review-save").inner_text()
        shot("review")
        click("selectNone")
        assert p.locator("#reviewForm button[type=submit]").is_disabled()
        row.first.tap()
        assert "1 из 360" in p.locator(".review-save").inner_text()
        click("reviewPage:1")
        assert "Предмет 8Б" in row.first.inner_text()
        assert not row.first.locator("input").is_checked()
        row.nth(1).tap()
        click("reviewPage:-1")
        assert row.first.locator("input").is_checked()
        click("reviewPage:1")
        assert row.nth(1).locator("input").is_checked()
        shot("selection")
        click("selectAll")
        row.first.tap()
        assert "359 из 360" in p.locator(".review-save").inner_text()
        before=len(saved()["grades"])
        submit()
        p.wait_for_selector(".grades .subject")
        grades=saved()["grades"]
        assert len(grades)==before+359
        assert len([r for r in grades if r["subject"]=="Предмет 8Б"])==2
        more=p.locator('[data-action="more:subjects"]')
        assert p.locator(".grades .subject").count()==32
        while more.count():more.tap()
        assert p.locator(".grades .subject").count()==126
        click("gradeFilter:date")
        for i in range(5):click("more:history")
        assert p.locator(".grade-row").count()==192
        assert p.locator(".grades [data-day='2026-12-10']").count()==1
        ids=p.locator(".grades .grade-row").evaluate_all("els=>els.map(e=>e.dataset.action)")
        assert len(set(ids))==len(ids)
        assert not errors,errors
        print("PASS · multi-page selection, undo, drafts, day contexts, batched lists, merged headers")
    except Exception:
        print(errors,p.locator("body").inner_text()[-500:])
        shot("failed")
        raise
    finally:
        browser.close()
