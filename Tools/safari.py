"""Bundle the Safari build from an explicit list of production resources."""
from pathlib import Path
import json, shutil
ROOT=Path(__file__).resolve().parents[1]
RESOURCES=("manifest.json","reader.js","content.js","background.js","popup.html","popup.css","popup.js")
CLIENT={"DiarySync.js":"Integration/DiarySync.js","SafariClient.js":"Safari/Client.js","SafariClient.css":"Safari/Client.css"}

def copy(src,dst):
    if not src.is_file() or src.is_symlink():raise ValueError("Invalid resource: "+str(src))
    shutil.copyfile(src,dst)

def client(web):
    page=web/"index.html"
    html=page.read_text()
    anchor='<script defer src="app.js"></script>'
    if html.count(anchor)!=1 or "SafariClient" in html:raise ValueError("Portal bootstrap missing")
    for name,file in CLIENT.items():copy(ROOT/file,web/name)
    page.write_text(html.replace(anchor,'<link rel="stylesheet" href="SafariClient.css">\n'
         '  <script defer src="DiarySync.js"></script>\n'
         '  <script defer src="SafariClient.js"></script>\n  '+anchor))

def extension(target):
    folder=ROOT/"Safari/Resources"
    manifest=json.loads((folder/"manifest.json").read_bytes())
    if manifest["permissions"]!=["nativeMessaging"] or manifest["content_scripts"][0]["matches"]!=["https://sgo.volganet.ru/*"]:
        raise ValueError("Unexpected site access")
    for name in RESOURCES:copy(folder/name,target/name)
    for name,size in [("icon.png",120),("icon-large.png",180)]:copy(ROOT/f"App/Icons/icon-{size}.png",target/name)
