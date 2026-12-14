"""Rehearse the simulator-only script against a bridge double to catch invalid selectors."""
from look import *
from host import native_test
import argparse, json, tempfile, zipfile, time

parser=argparse.ArgumentParser(description=__doc__)
packages=parser.add_mutually_exclusive_group()
packages.add_argument("--packaged",action="store_true",help="Rehearse Linux resources with the WidgetKit bridge double")
packages.add_argument("--archive",type=Path,help="Check the resources and match the bridge to a specific IPA")
args=parser.parse_args()

def bundled_page(scratch):
    if not args.packaged and not args.archive:return URL, True
    prefix="Payload/Takt.app/Web/"
    source=Path(__file__).resolve().parents[1]/"App"/"Web"
    with zipfile.ZipFile(args.archive or "build/Takt-unsigned.ipa") as z:
        with_widget=args.packaged or "Payload/Takt.app/PlugIns/Now.appex/Info.plist" in z.namelist()
        names={n for n in z.namelist() if n.startswith(prefix)}
        assert names=={prefix+f.name for f in source.iterdir() if f.is_file() and not f.name.startswith(".")}
        for name in names:
            data=z.read(name)
            leaf=name[len(prefix):]
            assert Path(leaf).name==leaf and (source/leaf).read_bytes()==data
            (Path(scratch)/leaf).write_bytes(data)
        print(f"PASS · {len(names)} bundled web assets match the tested files",flush=True)
    return (Path(scratch)/"index.html").as_uri(), with_widget

with tempfile.TemporaryDirectory() as scratch,sync_playwright() as pw:
    page,with_widget=bundled_page(scratch)
    browser=pw.webkit.launch()
    previous=""
    for attempt in (1,2):
        p=browser.new_page(viewport={"width":890,"height":626},locale="ru-RU",timezone_id="Europe/Moscow",is_mobile=True,has_touch=True)
        p.add_init_script("window.testStandalone="+json.dumps(not with_widget)+";window.beginData="+json.dumps(previous)+";"+native_test)
        problems=[]
        p.on("pageerror",lambda e: problems.append(str(e)))
        p.on("request",lambda r: problems.append(r.url) if r.url.startswith("http") else None)
        p.goto(page)
        p.evaluate("window.taktGeometry({w:890,h:626,safe:[8,5,14,4],side:1})")
        script=(Path(__file__).parent/"simulator.js").read_text()
        p.evaluate("()=>{window.rehearsal="+script+"}")
        deadline=time.monotonic()+70
        while not p.evaluate("!!window.result"):
            assert time.monotonic()<deadline, "Simulator rehearsal did not report back"
            size=p.evaluate("window.requestedSize")
            if size:
                w,h={"wide":(951,669),"tall":(669,951),"restore":(890,626)}[size]
                p.set_viewport_size({"width":w,"height":h})
                if size=="restore":p.evaluate("window.taktGeometry({w:890,h:626,safe:[8,5,14,4],side:1})")
                p.evaluate("window.resizeDone()")
            else:p.wait_for_timeout(55)
        result=p.evaluate("window.result")
        print(result,flush=True)
        assert result["ok"] and result["pass"]==attempt and result["widget"]==with_widget,result
        assert len(result["resizeChecks"])==(4 if attempt==1 and with_widget else 0)
        assert not problems, problems
        previous=p.evaluate("window.webkit.messageHandlers.takt.postMessage({action:'load'}).then(v=>v.payload)")
        p.close()
    browser.close()
    print("PASS · Two WebKit rehearsals with simulated app storage · widget =",with_widget)
