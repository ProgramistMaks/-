from playwright.sync_api import sync_playwright
from pathlib import Path
import os,sys
OUT=Path(os.environ.get("TEST_OUTPUT_DIR","artifacts"));OUT.mkdir(exist_ok=True)
URL=(Path(__file__).resolve().parents[1]/"App/Web/index.html").as_uri()
def wait_until(page,expression,arg=None,timeout=8000):
    """Poll from Python. WebKit enforces script-src 'self' on eval-based wait helpers."""
    from time import monotonic
    deadline=monotonic()+timeout/1000
    while monotonic()<deadline:
        if page.evaluate(expression,arg):return
        page.wait_for_timeout(32)
    raise AssertionError("Page did not reach expected state: "+expression[:125])

seed="""()=>{
const T=Takt,s=T.blank(),today=T.dayKey(),d=T.shift(today,1);
s.profile.name="Марк";s.profile.group="9 Б";
const entries=["Русский язык","Литература","Алгебра","Химия","История","Английский язык","Физкультура"];
for(let j=0;j<5;j++)for(let i=0;i<7-(j%3);i++)s.lessons.push(T.cleanRow("lessons",{id:T.uid(),subject:entries[(i+j)%7],room:String(206+i),day:T.shift(T.monday(today),j),from:T.hhmm(510+55*i),to:T.hhmm(555+55*i),repeat:"week"}));
const txt=["Составить схему и выучить правило","Прочитать рассказ «После бала»","№ 214, 216 и 218","Лабораторная № 4 — оформить вывод и таблицу","Подготовиться к тесту","Workbook, p. 42, ex. 3–5"];
for(let i of [2,3,5,0,4,1])s.tasks.push({id:T.uid(),day:T.shift(today,i===2?0:i%3+1),subject:entries[i],text:txt[i],star:i===2,done:i===4});
for(let i=0;i<34;i++)s.grades.push({id:T.uid(),subject:entries[i%6],day:T.shift(today,-Math.floor(i/2)),value:[4,5,3,4,4,5,5,4,5,5,5][i%11],weight:i===3?2:1,note:""});
localStorage.setItem("takt.v1",JSON.stringify(s));}"""
if __name__=="__main__":
 with sync_playwright() as pp:
    b=pp.webkit.launch()
    p=b.new_page(viewport={"width":393,"height":852},device_scale_factor=1,has_touch=True,is_mobile=True,locale="ru-RU",timezone_id="Europe/Moscow")
    p.on("pageerror",lambda e: print("ERROR",e))
    p.on("console",lambda e: print(e.type,e.text) if e.type=="error" else None)
    p.set_default_timeout(15000)
    p.clock.set_fixed_time("2026-12-10T07:33:34Z")
    p.goto(URL)
    def shot(name):
        p.wait_for_timeout(340)
        p.screenshot(path=str(OUT/(name+".png")))
    def click(act):p.locator('[data-action="'+act+'"]').first.tap()
    shot("intro");click("setup");shot("profile");p.evaluate(seed);p.reload();p.wait_for_timeout(950);shot("home")
    for t in ["tasks","lessons","grades"]:
        click("tab:"+t);shot(t)
    click("settings");shot("settings");click("style");shot("style")
    b.close()
