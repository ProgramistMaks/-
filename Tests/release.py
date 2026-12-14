#!/usr/bin/env python3
"""Compare both Apple SDK archives with the checkout and exercise ID changes on disposable copies."""
import argparse, hashlib, plistlib, sys, tempfile, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from Tools.prepare import MAIN, EXT, SAFARI, prepare
from Tools.sign import APPID, GROUP, profile_ids
from Tools.verify import BASE, validate, require

def resource_map():
    web=ROOT/"App"/"Web"
    entries={BASE+"Web/"+p.name:p for p in web.iterdir() if p.is_file() and not p.name.startswith(".")}
    for scale in (2,3):
        entries[BASE+f"AppIcon60x60@{scale}x.png"]=ROOT/"App"/"Icons"/f"icon-{60*scale}.png"
    return entries

def verify_install_files(archive, widget):
    files=resource_map()
    allowed={*files,MAIN,BASE+"Takt",BASE+"PrivacyInfo.xcprivacy"}
    if widget:
        allowed.update({EXT,BASE+"PlugIns/Now.appex/Now",BASE+"PlugIns/Now.appex/PrivacyInfo.xcprivacy"})
    with zipfile.ZipFile(archive) as z:
        require(set(z.namelist())==allowed,"Unknown/missing files in "+archive.name)
        for path,src in files.items():
            require(z.read(path)==src.read_bytes(),"Source resource differs: "+src.name)
        for path in (MAIN,EXT) if widget else (MAIN,):
            meta=plistlib.loads(z.read(path))
            require(meta["DTPlatformName"]=="iphoneos" and meta["DTSDKName"].startswith("iphoneos"),
                    "Not an Apple device SDK build")
            require(meta["CFBundleDisplayName"]=="Такт","Unexpected display name")
    return len(files)

def exercise_rewrite(archive, widget, scratch, safari=False):
    # Synthetic identifiers only. No signing credentials, profiles, or device registration needed.
    sample="org.example.school"
    group="group.org.example.calendar"
    def entry(identifier, groups):
        return {"ApplicationIdentifierPrefix":["EXAMPLE"],
                "Entitlements":{APPID:"EXAMPLE."+identifier,GROUP:groups}}
    main=entry(sample,[group,"group.org.example.unrelated"])
    other=entry(sample+".now",[group]) if widget else None
    browser=entry(sample+".safari",[group]) if safari else None
    ids=profile_ids(main,other,safari=browser)
    require(ids==(sample,group if widget else None),"Wrong identifier selection")
    target=scratch/archive.name
    before=hashlib.sha256(archive.read_bytes()).digest()
    prepare(archive,target,*ids)
    require(before==hashlib.sha256(archive.read_bytes()).digest(),"The original IPA was modified")
    with zipfile.ZipFile(archive) as a, zipfile.ZipFile(target) as b:
        require(a.namelist()==b.namelist(),"The entry list changed")
        for path in a.namelist():
            require(a.getinfo(path).external_attr==b.getinfo(path).external_attr,"Changed file flags")
            if path not in (MAIN,EXT,SAFARI):
                require(a.read(path)==b.read(path),"Unexpected change to "+path)
        top=plistlib.loads(b.read(MAIN))
        require(top["CFBundleIdentifier"]==sample,"App ID not applied")
        require(top["CFBundleURLTypes"][0]["CFBundleURLName"]==sample+".navigation","Invalid URL name")
        if widget:
            ext=plistlib.loads(b.read(EXT))
            require(ext["CFBundleIdentifier"]==sample+".now","Extension ID not applied")
            require(top["TaktAppGroup"]==ext["TaktAppGroup"]==group,"Shared group not applied")
        else:require("TaktAppGroup" not in top,"Standalone build has a group")
        if safari:
            link=plistlib.loads(b.read(SAFARI))
            require(link["CFBundleIdentifier"]==sample+".safari" and link["TaktAppGroup"]==group,"Safari profile mismatch")

def check_safari(directory):
    from Tools.safari import extension,client
    import shutil
    path=directory/"Takt-Safari-unsigned.ipa"
    result=validate(path,True,True,True)
    with tempfile.TemporaryDirectory(prefix="takt-extension-") as tmp, zipfile.ZipFile(path) as z:
        tmp=Path(tmp)
        exercise_rewrite(path,True,tmp,True)
        web=tmp/"Web"
        shutil.copytree(ROOT/"App"/"Web",web)
        client(web)
        plugin=tmp/"PlugIns"/"Safari.appex"
        plugin.mkdir(parents=True)
        extension(plugin)
        files=[f for folder in (web,plugin) for f in folder.rglob("*") if f.is_file()]
        for f in files:
            require(z.read(BASE+str(f.relative_to(tmp)))==f.read_bytes(),"Source resource differs: "+f.name)
        print("PASS · Safari JS and app resources match the tested checkout · 3 distinct IDs with one App Group")
    return {path.name:result}

def check_pair(directory):
    results={}
    with tempfile.TemporaryDirectory(prefix="takt-check-") as tmp:
        for widget in (False,True):
            path=directory/("Takt-Widget-unsigned.ipa" if widget else "Takt-unsigned.ipa")
            results[path.name]=validate(path,widget,True)
            count=verify_install_files(path,widget)
            exercise_rewrite(path,widget,Path(tmp))
            print("PASS ·",path.name,"·",count,"matching interface files and icons · identifiers updated in a copy")
    return results

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory",type=Path,nargs="?",default=ROOT/"build")
    cli.add_argument("--safari",action="store_true")
    args=cli.parse_args()
    digests=check_safari(args.directory) if args.safari else check_pair(args.directory)
    print("\n".join(f"{sha}  {name}" for name,sha in digests.items()))
