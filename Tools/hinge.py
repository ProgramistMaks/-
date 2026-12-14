"""Build a test-only XCTest target on the Mac that already owns the temporary simulator."""
import json, plistlib, subprocess, re, shutil
from pathlib import Path
from xml.etree import ElementTree as XML

SOURCE=Path(__file__).resolve().parents[1]/"Tests"/"HingeTests.swift"
NAME="TaktDuoUITests"

def project(base,bundle,source=SOURCE):
    if not re.fullmatch(r"[A-Za-z0-9.-]+",bundle):raise ValueError("Invalid bundle")
    proj=base/(NAME+".xcodeproj")
    schemes=proj/"xcshareddata"/"xcschemes"
    schemes.mkdir(parents=True,exist_ok=True)
    (base/"HingeTests.swift").write_text(source.read_text().replace("__BUNDLE__",bundle))
    objects={}
    def add(isa,**values):
        identifier=f"ABCD{len(objects)+1:020X}"
        objects[identifier]=dict(isa=isa,**values)
        return identifier
    def configs(settings):
        debug=add("XCBuildConfiguration",name="Debug",buildSettings=settings)
        return add("XCConfigurationList",buildConfigurations=[debug],
            defaultConfigurationIsVisible="0",defaultConfigurationName="Debug")
    project_config=configs(dict(IPHONEOS_DEPLOYMENT_TARGET="27.1",SDKROOT="iphoneos",SWIFT_VERSION="5.0",
                  SWIFT_OPTIMIZATION_LEVEL="-Onone",CLANG_ENABLE_MODULES="YES",ONLY_ACTIVE_ARCH="YES",
                  ENABLE_TESTABILITY="YES",DEBUG_INFORMATION_FORMAT="dwarf",GCC_OPTIMIZATION_LEVEL="0"))
    tests_config=configs(dict(PRODUCT_BUNDLE_IDENTIFIER=bundle+".duotests",PRODUCT_NAME="$(TARGET_NAME)",
                   GENERATE_INFOPLIST_FILE="YES",SUPPORTED_PLATFORMS="iphonesimulator",TARGETED_DEVICE_FAMILY="1",
                   SKIP_INSTALL="YES",SWIFT_STRICT_CONCURRENCY="minimal",SWIFT_EMIT_LOC_STRINGS="NO",
                   LD_RUNPATH_SEARCH_PATHS=["$(inherited)","@executable_path/Frameworks","@loader_path/Frameworks"]))
    target_file=add("PBXFileReference",explicitFileType="wrapper.cfbundle",includeInIndex="0",
                    path=NAME+".xctest",sourceTree="BUILT_PRODUCTS_DIR")
    test_file=add("PBXFileReference",lastKnownFileType="sourcecode.swift",path="HingeTests.swift",sourceTree="<group>")
    source=add("PBXBuildFile",fileRef=test_file)
    products=add("PBXGroup",children=[target_file],name="Products",sourceTree="<group>")
    main=add("PBXGroup",children=[test_file,products],sourceTree="<group>")
    def phase(name,files):
        return add("PBX"+name+"BuildPhase",buildActionMask="2147483647",files=files,runOnlyForDeploymentPostprocessing="0")
    phases=[phase("Sources",[source]),phase("Frameworks",[]),phase("Resources",[])]
    target=add("PBXNativeTarget",buildConfigurationList=tests_config,buildPhases=phases,buildRules=[],dependencies=[],
               name=NAME,productName=NAME,productReference=target_file,productType="com.apple.product-type.bundle.ui-testing")
    root=add("PBXProject",attributes=dict(BuildIndependentTargetsInParallel="YES",LastUpgradeCheck="2710"),
             buildConfigurationList=project_config,compatibilityVersion="Xcode 14.0",developmentRegion="en",
             hasScannedForEncodings="0",knownRegions=["en","Base"],mainGroup=main,productRefGroup=products,
             projectDirPath="",projectRoot="",targets=[target])
    with (proj/"project.pbxproj").open("wb") as file:
        plistlib.dump(dict(archiveVersion="1",classes={},objectVersion="56",objects=objects,rootObject=root),file)
    scheme=XML.Element("Scheme",LastUpgradeVersion="2710",version="1.7")
    def reference(node):
        XML.SubElement(node,"BuildableReference",BuildableIdentifier="primary",BlueprintIdentifier=target,
                       BuildableName=NAME+".xctest",BlueprintName=NAME,ReferencedContainer="container:"+proj.name)
    build=XML.SubElement(scheme,"BuildAction",parallelizeBuildables="NO",buildImplicitDependencies="YES")
    entry=XML.SubElement(XML.SubElement(build,"BuildActionEntries"),"BuildActionEntry",buildForTesting="YES",
                       buildForRunning="NO",buildForProfiling="NO",buildForArchiving="NO",buildForAnalyzing="NO")
    reference(entry)
    action=XML.SubElement(scheme,"TestAction",buildConfiguration="Debug",shouldUseLaunchSchemeArgsEnv="YES",
                           selectedDebuggerIdentifier="",selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.PosixSpawn")
    item=XML.SubElement(XML.SubElement(action,"Testables"),"TestableReference",skipped="NO",parallelizable="NO")
    reference(item)
    XML.ElementTree(scheme).write(schemes/(NAME+".xcscheme"),encoding="utf-8",xml_declaration=True)
    return proj

def check_events(events, rotation=False, resume=False):
    if not events:raise RuntimeError("No hinge reports from the app")
    first=events[0]
    area=first["w"]*first["h"]
    if not all(e["draft"] and e["button"] and e["ready"] and e["session"]==first["session"] for e in events):
        raise RuntimeError("Editor, visible close button or browser instance lost")
    if resume:
        if events[-1].get("resumed",0)<=first.get("resumed",0):
            raise RuntimeError("The scene did not resume with the original editor")
        if abs(events[-1]["w"]-first["w"])>2 or abs(events[-1]["h"]-first["h"])>2:
            raise RuntimeError("Original window dimensions not restored after resume")
        if not rotation:
            if any(abs(e["w"]-first["w"])>2 or abs(e["h"]-first["h"])>2 for e in events):
                raise RuntimeError("Unexpected intermediate window size on a fixed-orientation run")
            return
    if rotation:
        if not any(e["w"]>e["h"] and abs(e["w"]-first["h"])<=2 and abs(e["h"]-first["w"])<=2 for e in events):
            raise RuntimeError("The installed app never received a landscape viewport")
        if abs(events[-1]["w"]-first["w"])>2 or abs(events[-1]["h"]-first["h"])>2:
            raise RuntimeError("The installed app never returned to portrait")
        return
    if not any(e["w"]*e["h"]>area*1.25 for e in events):
        raise RuntimeError("App did not receive an inner viewport")
    if not any(e["folded"] for e in events):raise RuntimeError("No active fold geometry reported")
    if abs(events[-1]["w"]*events[-1]["h"]-area)>5:raise RuntimeError("No return to the outside display")

def build_launcher(base,bundle,source=SOURCE):
    directory=base/"HingeTest"
    proj=project(directory,bundle,source)
    derived=directory/"Derived"
    command=["xcodebuild","build-for-testing","-quiet","-project",str(proj),"-scheme",NAME,
             "-destination","generic/platform=iOS Simulator","-derivedDataPath",str(derived),
             "COMPILER_INDEX_STORE_ENABLE=NO","CODE_SIGN_IDENTITY=-","ARCHS=arm64"]
    subprocess.run(command,cwd=directory,check=True,timeout=240)
    runners=list((derived/"Build"/"Products").glob("TaktDuoUITests*.xctestrun"))
    if not runners:raise RuntimeError("The UI test bundle did not produce an xctestrun file")
    runner=max(runners,key=lambda f:f.stat().st_mtime)
    (directory/"launcher.txt").write_text(bundle+"\n"+str(runner))
    print("XCTest launcher",runner.name,flush=True)
    return runner

def run(base,out,device,bundle,folder):
    directory=base/"HingeTest"
    index=directory/"launcher.txt"
    lines=index.read_text().splitlines() if index.exists() else []
    if len(lines)==2 and lines[0]==bundle and Path(lines[1]).exists():runner=Path(lines[1])
    else:runner=build_launcher(base,bundle)
    result=directory/(device+".xcresult")
    print("Starting XCTest on the same temporary iPhone Duo",flush=True)
    command=["xcodebuild","test-without-building","-xctestrun",str(runner),"-destination","id="+device,
             "-resultBundlePath",str(result),"-parallel-testing-enabled","NO",
             "-maximum-concurrent-test-simulator-destinations","1"]
    trace=out/"Takt-XCTest.txt"
    with trace.open("wb") as stream:
        status=subprocess.run(command,cwd=directory,timeout=670,stdout=stream,stderr=subprocess.STDOUT)
    log=trace.read_text(errors="replace")
    for line in log.splitlines():
        if "TAKT_" in line or "error:" in line or "TEST EXECUTE" in line:print(line[:350],flush=True)
    if result.exists():
        try:
            subprocess.run(["xcrun","xcresulttool","export","attachments","--path",str(result),
                            "--output-path",str(out/"Hinge")],timeout=195,check=False)
        except subprocess.TimeoutExpired:
            print("Optional export timed out. Validating actual XCTest status and geometry reports.",flush=True)
    report=folder/"Takt-positions.json"
    events=[]
    if report.is_file():
        events=json.loads(report.read_text())
        shutil.copyfile(report,out/"Takt-positions.json")
        print("WebKit geometry reports",events,flush=True)
    status.check_returncode()
    rotation="TAKT_ROTATION_ONLY:" in log
    fixed="TAKT_UNCHANGED_ORIENTATION:" in log
    resume="TAKT_NO_HINGE:" in log
    if resume and ((rotation == fixed) or "TAKT_OTHER_APP" not in log or "TAKT_RESUME:" not in log):
        raise RuntimeError("Incomplete report for the non-hinge simulator scenario")
    check_events(events,rotation=rotation,resume=resume)
    if resume:
        print("UNAVAILABLE · No simulator hinge on this XCTest runtime",flush=True)
        if fixed:print("UNAVAILABLE · Orientation commands did not rotate this Duo window",flush=True)
        else:print("PASS · Native landscape and portrait retained the editor",flush=True)
        print("PASS · Returning from another iOS app retained the editor session and draft",flush=True)
    else:
        print("PASS · XCTest and the diary retained the editor across displays and the active fold.",flush=True)



if __name__=="__main__":
    root=SOURCE.parents[1]
    build=root/"build"
    info=plistlib.loads((build/"Simulator"/"Takt.app"/"Info.plist").read_bytes())
    build_launcher(build,info["CFBundleIdentifier"])
