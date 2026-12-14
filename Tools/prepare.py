#!/usr/bin/env python3
"""Set the owner's identifiers in an unsigned Takt IPA without Xcode or signing keys."""
import argparse, io, plistlib, re, sys, zipfile
from pathlib import Path
if __package__:
    from .verify import BASE, validate, require
else:
    from verify import BASE, validate, require

MAIN=BASE+"Info.plist"
EXT=BASE+"PlugIns/Now.appex/Info.plist"
SAFARI=BASE+"PlugIns/Safari.appex/Info.plist"
IDENTIFIER=re.compile(r"[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9][A-Za-z0-9-]*)+")

def identifiers(bundle, group, widget):
    require(isinstance(bundle,str) and len(bundle)<=240 and IDENTIFIER.fullmatch(bundle), "Use your registered, explicit app bundle ID.")
    if widget:
        require(isinstance(group,str) and len(group)<=255 and group.startswith("group.") and
                IDENTIFIER.fullmatch(group), "Enter the registered App Group shared by both profiles.")
    else:
        require(group is None,"Only the WidgetKit build takes an App Group.")

def rewrite(name, raw, bundle, group):
    if name not in {MAIN,EXT,SAFARI}:return raw
    info=plistlib.loads(raw)
    info["CFBundleIdentifier"]=bundle+(".now" if name==EXT else ".safari" if name==SAFARI else "")
    if name==MAIN:info["CFBundleURLTypes"][0]["CFBundleURLName"]=bundle+".navigation"
    if group:info["TaktAppGroup"]=group
    return plistlib.dumps(info,fmt=plistlib.FMT_BINARY)

def prepare(archive, output, bundle, group=None):
    """Keep the original and the executables untouched. Never re-sign a signed app."""
    require(output.suffix.lower()==".ipa" and not output.exists(), "Specify a new .ipa output file.")
    with zipfile.ZipFile(archive) as source:
        widget=EXT in source.namelist()
        safari=SAFARI in source.namelist()
        identifiers(bundle,group,widget)
        validate(archive,widget,True)
        stream=io.BytesIO()
        with zipfile.ZipFile(stream,"w") as target:
            for leaf in source.infolist():
                content=source.read(leaf.filename)
                target.writestr(leaf,rewrite(leaf.filename,content,bundle,group))
    with zipfile.ZipFile(stream) as result, zipfile.ZipFile(archive) as original:
        require(result.testzip() is None,"Invalid output archive.")
        for leaf in original.namelist():
            if leaf not in {MAIN,EXT,SAFARI}:
                require(original.read(leaf)==result.read(leaf),"Unexpected change to "+leaf)
    output.parent.mkdir(exist_ok=True,parents=True)
    with output.open("xb") as file:
        file.write(stream.getbuffer())
    try:validate(output,widget,True)
    except Exception:
        output.unlink(missing_ok=True)
        raise
    print("Ready for your local signature:", output)
    print("App ID:",bundle)
    if widget:print("Widget ID:",bundle+".now","· App Group:",group)
    if safari:print("Safari ID:",bundle+".safari")

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive",type=Path)
    cli.add_argument("--bundle-id",required=True)
    cli.add_argument("--app-group")
    cli.add_argument("--output",required=True,type=Path)
    args=cli.parse_args()
    try:prepare(args.archive,args.output,args.bundle_id,args.app_group)
    except (ValueError,OSError,zipfile.BadZipFile,KeyError) as error:sys.exit(str(error))
