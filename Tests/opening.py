"""Run the native first-frame predicate in WebKit against a delayed load and a recovery screen."""
from pathlib import Path
import json, re
from look import URL, wait_until, sync_playwright
from host import native_test

src=(Path(__file__).resolve().parents[1]/"App/main.m").read_text()
chunk=src.split("NSString *paint=",1)[1].split("__weak TaktController",1)[0]
paint="".join(map(json.loads,re.findall(r'"(?:\\.|[^"\\])*"',chunk)))
assert "MutationObserver" in paint and "requestAnimationFrame" in paint
def first_frame(page):
    page.evaluate("()=>{window.firstFrame=null;window.observed=(async()=>{"+paint+
                  "})().then(value=>{window.firstFrame=value;});}")

with sync_playwright() as pw:
    browser=pw.webkit.launch()
    for failure in (False,True):
        page=browser.new_page(viewport={"width":402,"height":874},locale="ru-RU",is_mobile=True,
                              has_touch=True,timezone_id="Europe/Moscow")
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        data="invalid-json" if failure else ""
        page.add_init_script("window.beginData="+json.dumps(data)+";"+native_test+";window.pauseAction='load';")
        page.goto(URL)
        wait_until(page,"!!window.resumeAction")
        first_frame(page)
        page.wait_for_timeout(850)
        assert page.evaluate("firstFrame===null && !document.querySelector('#main').childElementCount")
        page.evaluate("window.resumeAction()")
        wait_until(page,"window.firstFrame!==null")
        assert page.evaluate("firstFrame===true")
        assert page.locator('#retry' if failure else '[data-action="setup"]').is_visible()
        # The other order is possible if rendering finishes before didFinishNavigation.
        first_frame(page)
        wait_until(page,"firstFrame===true")
        assert not errors, errors
        page.close()
    print("PASS · native readiness predicate waits for a screen, accepts retry UI and an already-rendered page")
    browser.close()
