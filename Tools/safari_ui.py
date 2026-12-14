"""Run a real Safari Web Extension on a new, empty iOS Simulator.
Only this disposable simulator copy targets a loopback-only sample. The Apple
handler, WebKit UI, storage and parser are built from the production sources.
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json, plistlib, subprocess, sys, shutil, tempfile, threading
import hinge
from simulator import ROOT, select, sim, temporary_device

SITE="https://sgo.volganet.ru"
PAGE="""<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Такт · Тест</title><style>body{margin:18px;font:16px -apple-system,sans-serif}
th,td{font-size:14px;text-align:left;padding:7px 3px;border-bottom:1px solid #ccc}
table{width:100%;border-collapse:collapse}button{padding:10px}</style>
</head><body>
<h1>Дневник</h1>
<p>Только вымышленные записи</p>
<h2>14 декабря 2025</h2>
<table><tr><th>Время</th><th>Предмет</th><th>ДЗ</th><th>Оценка</th></tr>
<tr><td>08:30–09:15</td><td>Музыка</td><td>Выучить ноты</td><td id="mark">4</td></tr></table>
<p><button onclick="document.getElementById('mark').textContent='5';this.textContent='Готово'">Исправить оценку</button></p>
</body></html>""".encode()

class Sample(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/","/diary/"):
            self.send_error(404)
            return
        self.server.loads+=1
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)
    def log_message(self,*args):pass

def make_copy(base, port):
    # No device archive is produced by this helper. Never change the working
    # tree or sign an installable device build with an additional host.
    for folder in ("App","Tools","Widget","Shared","Integration","Safari"):
        shutil.copytree(ROOT/folder,base/folder,ignore=shutil.ignore_patterns("__pycache__"))
    origin=f"http://localhost:{port}"
    for path in ["App/main.m","Safari/Resources/reader.js","Safari/Resources/background.js",
                 "Safari/Resources/manifest.json","Tools/safari.py"]:
        p=base/path
        text=p.read_text()
        if SITE not in text:raise RuntimeError("Unexpected site in "+path)
        local="http://localhost" if path.endswith(("manifest.json","safari.py")) else origin
        p.write_text(text.replace(SITE,local))
    old=json.loads((base/"Safari/Resources/manifest.json").read_text())
    if old["content_scripts"][0]["matches"]!=["http://localhost/*"]:raise RuntimeError("Not a local-only fixture")
    return origin

def run(base,server):
    origin=make_copy(base,server.server_port)
    subprocess.run([sys.executable,"Tools/package.py","--simulator","--widget","--safari","--require-duo"],
                   check=True,cwd=base,timeout=420)
    app=base/"build/Simulator/Takt.app"
    info=plistlib.loads((app/"Info.plist").read_bytes())
    version=tuple(map(int,info["DTPlatformVersion"].split(".")[:2]))
    if info["CFBundleSupportedPlatforms"]!=["iPhoneSimulator"] or (app/"Web/simulator.js").exists():
        raise RuntimeError("Use a clean iOS Simulator app.")
    if origin.encode() not in (app/"Takt").read_bytes() or SITE.encode() in (app/"Takt").read_bytes():
        raise RuntimeError("Test must open only a local page.")
    test=select(json.loads(sim("list","--json")),False,version)
    out=ROOT/"artifacts"/"Browser"
    out.mkdir(exist_ok=True,parents=True)
    target=info["CFBundleIdentifier"]
    runner=hinge.build_launcher(base,target,ROOT/"Tests/SafariUITests.swift")
    with temporary_device(*test) as device:
        sim("install",device,app,timeout=360)
        results=base/(device+".xcresult")
        command=["xcodebuild","test-without-building","-xctestrun",str(runner),"-destination","id="+device,
                 "-resultBundlePath",str(results),"-parallel-testing-enabled","NO",
                 "-maximum-concurrent-test-simulator-destinations","1"]
        # Only the empty simulator installed above is observed. Require the
        # first write AND the correction in the real local diary, in order.
        container=Path(sim("get_app_container",device,target,"data"))
        saved=container/"Library/Application Support/Takt-v1.json"
        if saved.exists():raise RuntimeError("The test simulator is not fresh.")
        marks=[]
        done=threading.Event()
        def observe():
            while not done.wait(0.35):
                try:
                    store=json.loads(saved.read_bytes())
                    scores=store.get("grades",[])
                    if len(scores)!=1 or scores[0].get("subject")!="Музыка":continue
                    value=scores[0].get("value")
                    if value in (4,5) and (not marks or marks[-1]!=value):marks.append(value)
                except (OSError,ValueError):
                    continue
        monitor=threading.Thread(target=observe,daemon=True)
        monitor.start()
        trace=out/"Test.txt"
        try:
            with trace.open("wb") as stream:
                result=subprocess.run(command,cwd=base,timeout=670,stdout=stream,stderr=subprocess.STDOUT)
        finally:
            done.set()
            monitor.join(timeout=3)
            print("TAKT_GRADE_UPDATE",marks==[4,5],flush=True)
        output=trace.read_text(errors="replace")
        for line in output.splitlines():
            if "TAKT_" in line or "error:" in line or "TEST EXECUTE" in line:
                print(line[:2000],flush=True)
        if results.exists():
            subprocess.run(["xcrun","xcresulttool","export","attachments","--path",str(results),
                            "--output-path",str(out/"Screens")],timeout=150,check=False)
        print("Loopback page loads",server.loads,"Diary file exists",saved.exists(),flush=True)
        if saved.exists():
            db=json.loads(saved.read_text())
            print("TAKT_ITEMS",len(db["lessons"]),len(db["tasks"]),len(db["grades"]),flush=True)
            print("TAKT_FIXTURE", "time matches", [x.get("from") for x in db["lessons"]]==["08:30"],
                  "task matches", [x.get("text") for x in db["tasks"]]==["Выучить ноты"],
                  "mark matches", [x.get("value") for x in db["grades"]]==[5],flush=True)
        result.check_returncode()
        if not server.loads or not saved.exists() or "TAKT_SAFARI_OK" not in output:
            raise RuntimeError("Could not verify handoff from Safari.")
        if (marks!=[4,5] or len(db["lessons"])!=1 or db["lessons"][0]["from"]!="08:30" or
            len(db["tasks"])!=1 or db["tasks"][0]["text"]!="Выучить ноты" or
            len(db["grades"])!=1 or db["grades"][0]["value"]!=5):
            raise RuntimeError("Unexpected final records")
        print("PASS · Safari on iOS, loopback fixture, automatic transfer and mark correction",flush=True)

if __name__=="__main__":
    if sys.platform!="darwin":raise SystemExit("Use a Mac with the iOS Simulator.")
    with ThreadingHTTPServer(("127.0.0.1",0),Sample) as server,tempfile.TemporaryDirectory(prefix="takt-webext-") as work:
        server.loads=0
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:run(Path(work),server)
        finally:server.shutdown()
