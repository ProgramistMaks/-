#!/usr/bin/env python3
"""Read the actual archive, including Mach-O platform tags. Never installs the package."""
import argparse, json, hashlib, plistlib, re, stat, struct, zipfile
from pathlib import Path, PurePosixPath

BASE = "Payload/Takt.app/"
MINIMUM = 16 << 16
DUO_SDK = (27 << 16) | (1 << 8)
def require(value, message):
    if not value:
        raise ValueError(message)

def version(packed):
    return f"{packed>>16}.{packed>>8&255}.{packed&255}"

def binary(data, widget, require_duo, with_widget=False,safari=False):
    deployment=MINIMUM | (2 << 8) if with_widget else MINIMUM
    magic, cpu, subtype, kind, ncmds, size, flags, _ = struct.unpack_from("<8I", data)
    require(magic == 0xFEEDFACF and cpu == 0x0100000C and kind == 2, "Need arm64 MH_EXECUTE")
    require(flags & 0x200000 and flags & 0x80, "Missing PIE / two-level namespace")
    require(0 < ncmds < 1024 and 32+size <= len(data), "Invalid command table")
    start = 32
    libs, main, sdk = set(), False, None
    for _ in range(ncmds):
        tag, length = struct.unpack_from("<II", data, start)
        require(length >= 8 and length % 8 == 0 and start+length <= size+32, "Corrupt Mach-O command")
        if tag == 0x32:  # LC_BUILD_VERSION
            platform, minimum, sdk = struct.unpack_from("<III", data, start+8)
            require(platform == 2 and minimum == deployment, "Wrong OS, deployment target or Simulator archive")
            require(sdk >= (DUO_SDK if require_duo else MINIMUM), "SDK is too old for requested mode")
        if tag == 0x80000028: # LC_MAIN
            main = 0 < struct.unpack_from("<Q", data, start+8)[0] < len(data)
        if tag in (0xC, 0x80000018, 0x8000001F):
            offset = struct.unpack_from("<I", data, start+8)[0]
            text = data[start+offset:start+length].split(b"\0",1)[0].decode()
            require(text.startswith(("/System/Library/", "/usr/lib/", "@rpath/libswift")), "Non-system dylib "+text)
            libs.add(text.rsplit("/",1)[-1])
        start += length
    require(start == size+32 and main and sdk, "Missing entry point or platform")
    needed = {"WidgetKit","SwiftUI"} if widget else {"UIKit","WebKit","SafariServices","UserNotifications","PhotosUI","Vision","LocalAuthentication"}
    if safari:
        needed={"SafariServices"}
        require(b"SafariWebExtensionHandler" in data,"Safari executable missing handler")
        require(b"TaktSafari-Pending-v1.json" in data,"Safari executable missing shared storage path")
    elif with_widget:needed.add("ActivityKit")
    require(needed.issubset(libs), "Missing frameworks "+str(needed-libs))
    if not widget and not safari:
        require(b"https://www.gosuslugi.ru/school/schedule" in data, "Unexpected school portal")
        require(all(key not in data for key in (b"Takt-smoke.json",b"TaktSafariProbe",b"sgoFixture",b"TaktInspection",b"ocrFixture",b"pasteFixture",b"sizeFixture",b"sampleScreen",b"nativeChecks",b"Takt-Snapshot",b"Takt-positions",b"poseMode",b"poseReport",b"inspectOpening")), "Simulator channel in device binary")
        if require_duo:
            require("CoreGraphics" in libs, "Missing geometry framework")
            require(b"TaktOpening" in data and b"acceptFirstFrame:" in data,"Missing native loading view")
            require("ImageIO" in libs and b"pasteItemProviders:" in data,"Missing screenshot or Paste support")
            require(b"reservedRegionsOfKind:" in data and b"divisionRegionKind" in data, "No reserved-region support")
    return version(sdk)

def check_assets(names, html):
    resources = {"index.html","Onest.ttf","OFL-Onest.txt"}
    for leaf in re.findall(r'(?:src|href)="([^"]+)"',html):
        require(re.fullmatch(r"[a-zA-Z0-9_-]+\.(?:css|js)",leaf), "Unexpected interface asset "+leaf)
        resources.add(leaf)
    folder=BASE+"Web/"
    expected={folder+name for name in resources}
    paths={name for name in names if name.startswith(folder)}
    require(paths==expected, "Unexpected or missing web resources "+str(sorted(paths ^ expected)))
    return expected

def validate(archive, widget=False, require_duo=False, safari=None):
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        require(z.testzip() is None and len(set(names)) == len(names), "Bad ZIP or duplicate entries")
        for record in z.infolist():
            n = record.filename
            require(n.startswith(BASE) and ".." not in PurePosixPath(n).parts and "\\" not in n, "Unexpected archive path")
            require(not stat.S_ISLNK(record.external_attr>>16), "Unexpected symlink")
            require(not re.search(r"(\.mobileprovision|\.mp4|\.env|\.p12|\.p8|/Tests/|_CodeSignature|simulator\.js|\.DS_Store)",n,re.I), "Unwanted file "+n)
        read = lambda rel: z.read(BASE+rel)
        info = plistlib.loads(read("Info.plist"))
        require(info["CFBundleExecutable"]=="Takt" and info["CFBundlePackageType"]=="APPL", "Broken application metadata")
        require(info["UIDeviceFamily"]==[1] and info["CFBundleSupportedPlatforms"]==["iPhoneOS"], "Wrong platform")
        require(info["MinimumOSVersion"]==("16.2" if widget else "16.0") and "UILaunchScreen" in info, "Unsupported deployment settings")
        require(info["CFBundleURLTypes"][0]["CFBundleURLSchemes"]==["takt-school"], "Bad widget URL scheme")
        require("NSAppTransportSecurity" not in info and info["CADisableMinimumFrameDurationOnPhone"], "Unexpected app settings")
        roles=info["UIApplicationSceneManifest"]["UISceneConfigurations"]["UIWindowSceneSessionRoleApplication"]
        require(roles[0]["UISceneDelegateClassName"]=="TaktScene" and len(info["UISupportedInterfaceOrientations"])==4, "Scene not configured")
        privacy=plistlib.loads(read("PrivacyInfo.xcprivacy"))
        require(not privacy["NSPrivacyTracking"] and not privacy["NSPrivacyCollectedDataTypes"], "Unexpected tracking declaration")
        for scale in [2,3]:
            icon=read(f"AppIcon60x60@{scale}x.png")
            require(icon[:8]==b"\x89PNG\r\n\x1a\n" and struct.unpack_from(">II",icon,16)==(60*scale,)*2 and icon[25]==2,"Bad app icon")
        html=read("Web/index.html").decode()
        require("connect-src 'none'" in html and "script-src 'self'" in html and "viewport-fit=cover" in html, "Web assets policy / viewport")
        for path in check_assets(names,html):
            require(z.getinfo(path).file_size>0, "Empty resource "+path)
        require(not re.search(r"https?://",html), "External HTML content")
        def executable(name, ext=False):
            require(z.getinfo(BASE+name).external_attr>>16 & 0o111,"Not executable "+name)
            return binary(read(name),ext,require_duo,widget)
        sdk=executable("Takt")
        extdir = "PlugIns/Now.appex/"
        safari_dir = "PlugIns/Safari.appex/"
        has_safari = BASE+safari_dir+"Info.plist" in names
        if safari is not None:require(safari==has_safari,"Safari packaging mismatch")
        allowed={extdir+"Info.plist",extdir+"PrivacyInfo.xcprivacy",extdir+"Now"} if widget else set()
        if has_safari:
            require(widget,"Missing shared app group build")
            allowed.update(safari_dir+n for n in ("Safari","Info.plist","PrivacyInfo.xcprivacy","manifest.json",
                "reader.js","content.js","background.js","popup.html","popup.css","popup.js","icon.png","icon-large.png"))
            ext_info=plistlib.loads(read(safari_dir+"Info.plist"))
            require(ext_info["NSExtension"]=={"NSExtensionPointIdentifier":"com.apple.Safari.web-extension",
                 "NSExtensionPrincipalClass":"SafariWebExtensionHandler"},"Wrong Safari extension point")
            require(ext_info["CFBundleIdentifier"]==info["CFBundleIdentifier"]+".safari" and
                 ext_info["CFBundleExecutable"]=="Safari" and ext_info["TaktAppGroup"]==info["TaktAppGroup"],"Safari identifier or App Group mismatch")
            for key in ("CFBundleShortVersionString","CFBundleVersion","MinimumOSVersion","CFBundleSupportedPlatforms"):
                require(ext_info[key]==info[key],"Safari "+key+" mismatch")
            require(z.getinfo(BASE+safari_dir+"Safari").external_attr>>16 & 0o111,"Not executable")
            require(binary(read(safari_dir+"Safari"),False,require_duo,True,True)==sdk,"Safari platform mismatch")
            require(b"https://sgo.volganet.ru/" in read("Takt") and b"TaktSafariBridge" in read("Takt"),"Missing native handoff")
            require(all(n in html for n in ("DiarySync.js","SafariClient.js","SafariClient.css")),"Safari web bridge missing")
            manifest=json.loads(read(safari_dir+"manifest.json"))
            scripts=manifest["content_scripts"]
            require(manifest["manifest_version"]==3 and manifest["permissions"]==["nativeMessaging"] and
                not set(manifest).intersection({"host_permissions","optional_host_permissions","externally_connectable","web_accessible_resources","optional_permissions"}) and
                len(scripts)==1 and scripts[0]["matches"]==["https://sgo.volganet.ru/*"] and scripts[0].get("all_frames")==False and
                scripts[0]["js"]==["reader.js","content.js"] and manifest["background"]["scripts"]==["background.js"],"Unexpected Safari permissions")
        else:require("SafariClient.js" not in html,"Missing Safari extension")
        require(set(n[len(BASE):] for n in names if n.startswith(BASE+"PlugIns/"))==allowed,"Unknown or missing extension resources")
        require(any(n.startswith(BASE+"PlugIns/") for n in names)==widget, "Widget packaging mismatch")
        if widget:
            ext=plistlib.loads(read(extdir+"Info.plist"))
            require(info.get("NSSupportsLiveActivities") and ext.get("MinimumOSVersion")==info["MinimumOSVersion"],"Live Activities settings")
            require(ext["CFBundleIdentifier"]==info["CFBundleIdentifier"]+".now","Extension identifier mismatch")
            require(ext["TaktAppGroup"]==info["TaktAppGroup"] and ext["TaktAppGroup"].startswith("group."),"App Group mismatch")
            require(ext["NSExtension"]["NSExtensionPointIdentifier"]=="com.apple.widgetkit-extension","Wrong extension point")
            require(ext["CFBundleExecutable"]=="Now" and executable(extdir+"Now",True)==sdk,"Extension build mismatch")
        else:
            require("TaktAppGroup" not in info and "NSSupportsLiveActivities" not in info, "Unexpected group in single-bundle app")
    digest=hashlib.sha256(archive.read_bytes()).hexdigest()
    print(f"PASS · {archive.name} · iOS arm64 · SDK tag {sdk} · WidgetKit={widget} · Safari={has_safari} · SHA-256 {digest}")
    return digest

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--safari",action="store_true")
    parser.add_argument("--widget",action="store_true")
    parser.add_argument("--require-duo",action="store_true")
    parser.add_argument("archive",nargs="?",type=Path)
    args=parser.parse_args()
    default=Path("build")/("Takt-Safari-unsigned.ipa" if args.safari else "Takt-Widget-unsigned.ipa" if args.widget else "Takt-unsigned.ipa")
    validate(args.archive or default,args.widget or args.safari,args.require_duo,args.safari)
