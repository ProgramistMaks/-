#!/usr/bin/env python3
"""Repeatable local QA. CI on a Mac runs the Apple builds on top of these checks."""
import argparse, os, shutil, sys, subprocess, time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"build"
PY=sys.executable
def run(*args):
    print("\n·", " ".join(map(str,args)), flush=True)
    subprocess.run(list(map(str,args)), cwd=ROOT, check=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--web",action="store_true",help="Run WebKit interaction and layout checks.")
    parser.add_argument("--chromium",action="store_true",help="Also run the full diary flow in Chromium.")
    parser.add_argument("--images",action="store_true",help="Keep synthetic WebKit captures under artifacts/.")
    parser.add_argument("--portable",action="store_true",help="Perform the Linux arm64 packaging check.")
    args=parser.parse_args()
    start=time.monotonic()
    os.environ["TZ"]="Europe/Moscow"
    if not args.images:os.environ["NO_CAPTURE"]="1"
    if not __debug__:raise SystemExit("Run Python without -O so test assertions remain active.")
    OUT.mkdir(exist_ok=True)
    mac=sys.platform=="darwin"
    if args.portable and mac:raise SystemExit("Run Tools/package.py --widget --require-duo on macOS instead.")
    swift=["xcrun","swiftc"] if mac else ["swiftc"]
    for f in sorted((ROOT/"App"/"Web").glob("*.js")):
        run("node","--check",f.relative_to(ROOT))
    run("node","--test",*(f.relative_to(ROOT) for f in sorted((ROOT/"Tests").glob("*.test.js"))))
    run(*swift,"-warnings-as-errors","Shared/Plan.swift","Shared/Bell.swift","Tests/PlanChecks.swift","-o","build/TestPlan")
    run("build/TestPlan","build/widget.json")
    run(*swift,"-swift-version","5","-warnings-as-errors","Shared/SafariInbox.swift","Tests/InboxChecks.swift","-o","build/TestInbox")
    run("build/TestInbox")
    for f in sorted((ROOT/"Safari").rglob("*.js")):run("node","--check",f.relative_to(ROOT))
    run(*swift,"-frontend","-parse","-D","TAKT_DUO_SDK","Shared/Plan.swift","Shared/Bell.swift",
        "Widget/SchoolWidget.swift","Widget/BellWidget.swift","App/WidgetLink.swift","Tests/NativeCapture.swift")
    sim_swift=["xcrun","--sdk","iphonesimulator","swiftc"] if mac else swift
    run(*sim_swift,"-frontend","-parse","-D","TAKT_SNAPSHOT","-target","arm64-apple-ios16.2-simulator",
        "Widget/SchoolWidget.swift","Tests/NativeCapture.swift","Tests/HingeTests.swift","Tests/FirstLaunchTests.swift",
        "Tests/SafariUITests.swift","Tests/SafariProbe.swift","App/SafariBridge.swift","Safari/SafariWebExtensionHandler.swift")
    run(PY,"-m","unittest","discover","-s","Tests","-p","test_*.py","-v")
    run("node","Tests/benchmark.js")
    if args.portable:
        run("clang","-target","arm64-apple-ios16.2","-fobjc-arc","-fblocks","-Werror",
            "-DTAKT_PORTABLE_BUILD=1","-DTAKT_WIDGET=1","-DTAKT_GEOMETRY_SYNTAX=1","-fsyntax-only","App/main.m")
        run(PY,"Tools/package.py")
        run(PY,"Tools/verify.py")
    if args.web or args.chromium:
        engines=[]
        if args.web:engines.append("webkit")
        if args.chromium:engines.append("chromium")
        run(PY,"-u","Tests/flows.py",*engines)
    if args.web:
        for name in ("opening","bridge","recovery","imports","school","sync_web","safari_web","widgets","live","duo","interactions","endurance","long_data","rehearsal"):
            flags = ["--packaged"] if name=="rehearsal" and args.portable else []
            run(PY,"-u",f"Tests/{name}.py",*flags)
        if args.images:run(PY,"-u","Tests/look.py")
    if shutil.which("actionlint"):
        run("actionlint","-config-file",".github/actionlint.yaml",".github/workflows/ios.yml")
    print(f"\nPASS · requested local checks in {time.monotonic()-start:.1f} s. No installation on iOS.",flush=True)

if __name__=="__main__":
    main()
