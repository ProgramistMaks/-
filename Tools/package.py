#!/usr/bin/env python3
"""Build a self-signable arm64 device archive or an iOS Simulator bundle."""
import sys, subprocess, os, shutil, plistlib, zipfile, re
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]
os.chdir(root)
build=root/"build"
unknown = set(sys.argv[1:]) - {"--simulator","--widget","--safari","--require-duo","--smoke"}
if unknown:raise SystemExit("Unknown build options: "+", ".join(sorted(unknown)))
sim="--simulator" in sys.argv
smoke="--smoke" in sys.argv
if smoke and not sim:raise SystemExit("UI automation is restricted to the iOS Simulator.")
portable=sys.platform!="darwin"
widget="--widget" in sys.argv
safari="--safari" in sys.argv
if safari and not widget:raise SystemExit("Use --widget --safari for the shared App Group build.")
if portable and (widget or "--require-duo" in sys.argv):
    raise SystemExit("WidgetKit and full Duo checks require the Apple SDK on macOS.")
if sim and portable: raise SystemExit("iOS Simulator requires Xcode.")
bundle=os.environ.get("TAKT_BUNDLE_ID","app.takt.schooldiary")
if not re.fullmatch(r"[a-zA-Z0-9.-]+",bundle):raise SystemExit("Invalid bundle ID")
group=os.environ.get("TAKT_APP_GROUP","group."+bundle)
if not re.fullmatch(r"group\.[a-zA-Z0-9.-]+",group):raise SystemExit("Invalid group")
target=build/("Simulator" if sim else "Payload")
app=target/"Takt.app"
if app.exists():shutil.rmtree(app)
app.mkdir(parents=True,exist_ok=True)
def run(*argv): subprocess.run(list(map(str,argv)),check=True)
def output(*argv): return subprocess.check_output(list(map(str,argv)),text=True).strip()
def plist(p,items):p.write_bytes(plistlib.dumps(items,fmt=plistlib.FMT_BINARY))
version="16.2" if widget else "16.0"
plist(app/"Info.plist",dict(CFBundleName="Takt",CFBundleDisplayName="Такт",CFBundleDevelopmentRegion="ru",CFBundleExecutable="Takt",CFBundleIdentifier=bundle,CFBundleInfoDictionaryVersion="6.0",CFBundlePackageType="APPL",CFBundleShortVersionString="1.0",CFBundleVersion="1",CFBundleLocalizations=["ru"],CFBundleSupportedPlatforms=["iPhoneSimulator" if sim else "iPhoneOS"],MinimumOSVersion=version,LSRequiresIPhoneOS=True,UIDeviceFamily=[1],UIRequiredDeviceCapabilities=["arm64"] if not sim else [],UIApplicationSceneManifest={"UIApplicationSupportsMultipleScenes":False,"UISceneConfigurations":{"UIWindowSceneSessionRoleApplication":[{"UISceneConfigurationName":"Main","UISceneDelegateClassName":"TaktScene"}]}},UISupportedInterfaceOrientations=["UIInterfaceOrientationPortrait","UIInterfaceOrientationLandscapeLeft","UIInterfaceOrientationLandscapeRight","UIInterfaceOrientationPortraitUpsideDown"],UILaunchScreen={},UIUserInterfaceStyle="Dark",UIStatusBarStyle="UIStatusBarStyleLightContent",UIViewControllerBasedStatusBarAppearance=True,CFBundleIconFiles=["AppIcon60x60"],CFBundleIcons={"CFBundlePrimaryIcon":{"CFBundleIconFiles":["AppIcon60x60"],"UIPrerenderedIcon":True}},NSFaceIDUsageDescription="Разблокировать твой дневник на этом iPhone.",NSPhotoLibraryUsageDescription="Выбери фото профиля или снимок расписания.",NSCameraUsageDescription="Сделать фото для профиля дневника.",ITSAppUsesNonExemptEncryption=False))
config=plistlib.loads((app/"Info.plist").read_bytes())
config["UILaunchScreen"]={"UIImageName":"AppIcon60x60","UIImageRespectsSafeAreaInsets":True}
config["CADisableMinimumFrameDurationOnPhone"]=True
config["CFBundleURLTypes"]=[dict(CFBundleURLName=bundle+".navigation",CFBundleURLSchemes=["takt-school"])]
if safari:
    config.update(CFBundleShortVersionString="1.2",CFBundleVersion="12")
if widget:
    config["TaktAppGroup"]=group
    config["NSSupportsLiveActivities"]=True
plist(app/"Info.plist",config)
plist(app/"PrivacyInfo.xcprivacy",dict(NSPrivacyTracking=False,NSPrivacyTrackingDomains=[],NSPrivacyCollectedDataTypes=[],NSPrivacyAccessedAPITypes=[dict(NSPrivacyAccessedAPIType="NSPrivacyAccessedAPICategoryUserDefaults",NSPrivacyAccessedAPITypeReasons=["CA92.1"])]))
for k in (2,3):shutil.copyfile(f"App/Icons/icon-{60*k}.png",app/f"AppIcon60x60@{k}x.png")
# Only referenced interface assets and the local font belong in a release.
# Personal exports or diagnostics accidentally left beside the sources must stay out.
source=root/"App"/"Web"
assets={"index.html","Onest.ttf","OFL-Onest.txt"}
assets.update(re.findall(r'(?:src|href)="([a-zA-Z0-9_-]+\.(?:js|css))"',(source/"index.html").read_text()))
(app/"Web").mkdir()
for name in sorted(assets):
    f=source/name
    if not f.is_file() or f.is_symlink():raise SystemExit("Expected a bundled resource: "+name)
    shutil.copyfile(f,app/"Web"/name)
if safari:
    from safari import client,extension
    client(app/"Web")
if smoke:
    page=app/"Web"/"index.html"
    page.write_text(page.read_text().replace("</head>",'  <script defer src="simulator.js"></script>\n</head>'))
    shutil.copyfile("Tests/simulator.js",app/"Web"/"simulator.js")
entry=app/"Takt"
frameworks=["Foundation","UIKit","CoreFoundation","CoreGraphics","WebKit","PhotosUI","Vision","SafariServices","LocalAuthentication","UserNotifications"]
flags=["-fobjc-arc","-fblocks","-Os","-Wall","-Wextra","-Wno-unused-parameter","-Wno-deprecated-declarations"]
if smoke:flags.append("-DTAKT_SMOKE=1")
if safari:flags.append("-DTAKT_SAFARI=1")
if portable:
    # Build-only ABI descriptions. All linked code is supplied by the device at runtime.
    obj=build/"main.o"
    run("clang","-target","arm64-apple-ios"+version,*flags,"-Werror","-DTAKT_PORTABLE_BUILD=1","-c","App/main.m","-o",obj)
    symbols=defaultdict(list)
    for line in output("llvm-objdump","--macho","--syms",obj).splitlines():
        if "*UND*" not in line:continue
        name=line.split()[-1]
        if name.startswith("_OBJC_"):
            prefix=name.split("$")[-1].lstrip("_")[:2]
            lib=dict(UI="UIKit",NS="Foundation",LA="LocalAuthentication",WK="WebKit",PH="PhotosUI",SF="SafariServices",VN="Vision",UN="UserNotifications")[prefix]
        elif name in ["_UIApplicationMain","_UIApplicationOpenURLOptionUniversalLinksOnly","_UIAccessibilityIsReduceTransparencyEnabled","_UIContentSizeCategoryDidChangeNotification","_UIAccessibilityReduceTransparencyStatusDidChangeNotification"]:lib="UIKit"
        elif name in ["_NSTemporaryDirectory","_NSProcessInfoPowerStateDidChangeNotification"]:lib="Foundation"
        elif name=="___CFConstantStringClassReference":lib="CoreFoundation"
        elif name.startswith(("_objc_","__objc_")):lib="objc"
        elif name in ["__Block_object_assign","__Block_object_dispose","__NSConcreteGlobalBlock","__NSConcreteStackBlock","___stack_chk_fail","___stack_chk_guard","_memcpy","_memset"]:lib="System"
        else:raise SystemExit("Unmapped symbol: "+name)
        symbols[lib].append(name)
    symbols["System"].append("dyld_stub_binder")
    stubs=[]
    for lib,syms in sorted(symbols.items()):
        path=f"/System/Library/Frameworks/{lib}.framework/{lib}" if lib in frameworks else {"System":"/usr/lib/libSystem.B.dylib","objc":"/usr/lib/libobjc.A.dylib"}[lib]
        f=build/(lib+".tbd")
        f.write_text("--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '"+path+"'\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ "+", ".join("'"+s+"'" for s in syms)+" ]\n...\n")
        stubs.append(f)
    run(os.environ.get("TAKT_LD","ld64.lld"),"-arch","arm64","-platform_version","ios",version,version,"-no_adhoc_codesign","-fixup_chains","-pie","-o",entry,obj,*stubs)
else:
    sdk="iphonesimulator" if sim else "iphoneos"
    arch=os.uname().machine if sim else "arm64"
    triple=arch+"-apple-ios"+version+("-simulator" if sim else "")
    sdkpath=output("xcrun","--sdk",sdk,"--show-sdk-path")
    sdkver=output("xcrun","--sdk",sdk,"--show-sdk-version")
    config["DTPlatformName"]=sdk
    config["DTPlatformVersion"]=sdkver
    config["DTSDKName"]=sdk+sdkver
    plist(app/"Info.plist",config)
    print("Selected SDK", sdkver, sdkpath)
    supports_duo=tuple(map(int,sdkver.split(".")[:2]))>=(27,1)
    if "--require-duo" in sys.argv and not supports_duo:
        raise SystemExit("Full iPhone Duo mode requires the iOS 27.1 or later SDK.")
    clang=["xcrun","--sdk",sdk,"clang","-target",triple,"-isysroot",sdkpath,*flags]
    link=[x for fw in [*frameworks,"ImageIO","QuartzCore"] for x in ("-framework",fw)]
    if not widget:
        run(*clang,"App/main.m",*link,"-o",entry)
    else:
        ext=app/"PlugIns"/"Now.appex"
        ext.mkdir(parents=True,exist_ok=True)
        swift=["xcrun","--sdk",sdk,"swiftc","-parse-as-library","-swift-version","5","-O",
               "-target",triple,"-sdk",sdkpath,"-framework","WidgetKit","-framework","SwiftUI","-framework","ActivityKit"]
        if supports_duo:swift.extend(["-D","TAKT_DUO_SDK"])
        ext_info=dict(CFBundleName="Now",CFBundleDisplayName="Такт",CFBundleDevelopmentRegion="ru",
            CFBundleExecutable="Now",CFBundleIdentifier=bundle+".now",CFBundleInfoDictionaryVersion="6.0",
            CFBundlePackageType="XPC!",CFBundleShortVersionString="1.0",CFBundleVersion="1",
            CFBundleSupportedPlatforms=["iPhoneSimulator" if sim else "iPhoneOS"],MinimumOSVersion=version,
            UIDeviceFamily=[1],NSExtension={"NSExtensionPointIdentifier":"com.apple.widgetkit-extension"},
            TaktAppGroup=group,DTPlatformName=sdk,DTPlatformVersion=sdkver,DTSDKName=sdk+sdkver)
        ext_info.update(CFBundleShortVersionString=config["CFBundleShortVersionString"],CFBundleVersion=config["CFBundleVersion"])
        plist(ext/"Info.plist",ext_info)
        plist(ext/"PrivacyInfo.xcprivacy",dict(NSPrivacyTracking=False,NSPrivacyTrackingDomains=[],NSPrivacyCollectedDataTypes=[],NSPrivacyAccessedAPITypes=[]))
        (build/"Takt.entitlements").write_bytes(plistlib.dumps({"com.apple.security.application-groups":[group]}))
        run(*swift,"-application-extension","-module-name","TaktNow","Shared/Plan.swift",
            "Shared/Bell.swift","Widget/SchoolWidget.swift","Widget/BellWidget.swift","-o",ext/"Now")
        extra=[]
        if safari:
            connect=app/"PlugIns"/"Safari.appex"
            connect.mkdir(parents=True)
            extension(connect)
            safari_info=dict(ext_info,CFBundleName="Safari",CFBundleDisplayName="Такт · СГО",
                CFBundleExecutable="Safari",CFBundleIdentifier=bundle+".safari",
                NSExtension={"NSExtensionPointIdentifier":"com.apple.Safari.web-extension",
                             "NSExtensionPrincipalClass":"SafariWebExtensionHandler"})
            plist(connect/"Info.plist",safari_info)
            shutil.copyfile(ext/"PrivacyInfo.xcprivacy",connect/"PrivacyInfo.xcprivacy")
            run("xcrun","--sdk",sdk,"swiftc","-parse-as-library","-swift-version","5","-O",
                "-target",triple,"-sdk",sdkpath,"-framework","Foundation","-framework","SafariServices",
                "-application-extension","-module-name","TaktSafari","-Xlinker","-e","-Xlinker","_NSExtensionMain",
                "Shared/SafariInbox.swift","Safari/SafariWebExtensionHandler.swift","-o",connect/"Safari")
            extra.extend(["Shared/SafariInbox.swift","App/SafariBridge.swift"])
            if smoke:extra.append("Tests/SafariProbe.swift")
        obj=build/"Container.o"
        run(*clang,"-DTAKT_WIDGET=1","-c","App/main.m","-o",obj)
        inspection=["-D","TAKT_SNAPSHOT","Shared/Plan.swift","Widget/SchoolWidget.swift","Tests/NativeCapture.swift"] if smoke else []
        run(*swift,"-module-name","Takt","Shared/Bell.swift","App/WidgetLink.swift",*extra,*inspection,obj,*link,"-o",entry)


for f in app.rglob("*"):f.chmod(0o755 if f.is_dir() or f==entry or f.name in ("Now","Safari") else 0o644)
if sim:
    if safari:run("codesign","--force","--sign","-","--entitlements",build/"Takt.entitlements",connect)
    if widget:run("codesign","--force","--sign","-","--entitlements",build/"Takt.entitlements",ext)
    run("codesign","--force","--sign","-",*(["--entitlements",build/"Takt.entitlements"] if widget else []),app); print(app);sys.exit()
ipa=build/("Takt-Safari-unsigned.ipa" if safari else "Takt-Widget-unsigned.ipa" if widget else "Takt-unsigned.ipa")
with zipfile.ZipFile(ipa,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in sorted(app.rglob("*")):
        if f.is_file():z.write(f,f.relative_to(build))
with zipfile.ZipFile(ipa) as z:
    assert z.testzip() is None
    assert (z.getinfo("Payload/Takt.app/Takt").external_attr >> 16) & 0o111
    assert z.read("Payload/Takt.app/Takt")[:8]==b"\xcf\xfa\xed\xfe\x0c\x00\x00\x01"
print(ipa,ipa.stat().st_size,"bytes")
