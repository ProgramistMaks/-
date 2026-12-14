"""Rehearse the simulator-only script against a bridge double to catch invalid selectors."""
from look import *
from host import native_test
import json, tempfile, zipfile

def bundled_page(scratch):
    if "--packaged" not in sys.argv:return URL
    prefix="Payload/Takt.app/Web/"
    source=Path(__file__).resolve().parents[1]/"App"/"Web"
    with zipfile.ZipFile("build/Takt-unsigned.ipa") as z:
        names={n for n in z.namelist() if n.startswith(prefix)}
        assert names=={prefix+f.name for f in source.iterdir() if f.is_file() and not f.name.startswith(".")}
        for name in names:
            data=z.read(name)
            leaf=name[len(prefix):]
            assert Path(leaf).name==leaf and (source/leaf).read_bytes()==data
            (Path(scratch)/leaf).write_bytes(data)
        print(f"PASS · {len(names)} bundled web assets match the tested files",flush=True)
    return (Path(scratch)/"index.html").as_uri()

with tempfile.TemporaryDirectory() as scratch,sync_playwright() as pw:
    page=bundled_page(scratch)
    browser=pw.webkit.launch()
    previous=""
    for attempt in (1,2):
        p=browser.new_page(viewport={"width":890,"height":626},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True)
        p.add_init_script("window.beginData="+json.dumps(previous)+";"+native_test)
        problems=[]
        p.on("pageerror",lambda e: problems.append(str(e)))
        p.on("request",lambda r: problems.append(r.url) if r.url.startswith("http") else None)
        p.goto(page)
        p.evaluate("window.taktGeometry({w:890,h:626,safe:[8,5,14,4],side:1})")
        p.evaluate((Path(__file__).parent/"simulator.js").read_text())
        result=p.evaluate("window.result")
        print(result,flush=True)
        assert result["ok"] and result["pass"]==attempt and result["widget"],result
        assert not problems, problems
        previous=p.evaluate("window.webkit.messageHandlers.takt.postMessage({action:'load'}).then(v=>v.payload)")
        p.close()
    browser.close()
    print("PASS · Two WebKit rehearsals with simulated app storage")
