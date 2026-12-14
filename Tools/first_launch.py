#!/usr/bin/env python3
"""Exercise the standalone app with UI taps, with no simulator-only hooks installed."""
from pathlib import Path
import json, plistlib, subprocess, sys
import hinge
from simulator import ROOT, APP, select, sim, temporary_device


def main():
    if sys.platform != "darwin":
        raise SystemExit("Requires Xcode and an iOS Simulator on an Apple silicon Mac.")
    info = plistlib.loads((APP/"Info.plist").read_bytes())
    if ("TaktAppGroup" in info or (APP/"Web"/"simulator.js").exists()
            or b"Takt-smoke.json" in (APP/"Takt").read_bytes()
            or info["CFBundleSupportedPlatforms"] != ["iPhoneSimulator"]):
        raise SystemExit("Build the standalone app with --simulator and without --widget or --smoke.")
    version = tuple(map(int, info["DTPlatformVersion"].split(".")[:2]))
    selection = select(json.loads(sim("list", "--json")), False, version)
    base = ROOT/"build"/"CleanUITest"
    out = ROOT/"artifacts"/"FirstLaunch"
    out.mkdir(exist_ok=True, parents=True)
    runner = hinge.build_launcher(base, info["CFBundleIdentifier"], ROOT/"Tests"/"FirstLaunchTests.swift")
    with temporary_device(*selection) as device:
        sim("install", device, APP, timeout=390)
        # Import only our synthetic lesson, into this new simulator's library.
        sim("addmedia", device, ROOT/"Docs"/"Physics.png",timeout=170)
        bundle = base/(device+".xcresult")
        command = ["xcodebuild","test-without-building","-xctestrun",str(runner),"-destination","id="+device,
                   "-resultBundlePath",str(bundle),"-parallel-testing-enabled","NO",
                   "-maximum-concurrent-test-simulator-destinations","1"]
        trace = out/"FirstLaunch.txt"
        with trace.open("wb") as stream:
            result = subprocess.run(command, cwd=base, timeout=690, stdout=stream, stderr=subprocess.STDOUT)
        output = trace.read_text(errors="replace")
        for line in output.splitlines():
            if "TAKT_" in line or "error:" in line or "TEST EXECUTE" in line:
                print(line[:400],flush=True)
        if bundle.exists():
            subprocess.run(["xcrun","xcresulttool","export","attachments","--path",str(bundle),
                            "--output-path",str(out/"Screens")], timeout=195, check=False)
        result.check_returncode()
        if "TAKT_CLEAN_LAUNCH_OK" not in output:
            raise RuntimeError("The standalone UI test did not reach the second launch.")
        if "TAKT_PHOTO_RELAUNCH_OK" not in output:
            raise RuntimeError("The system photo picker test did not reach the final launch.")
        sandbox=Path(sim("get_app_container",device,info["CFBundleIdentifier"],"data"))
        diary=json.loads((sandbox/"Library"/"Application Support"/"Takt-v1.json").read_text())
        lessons, tasks=diary["lessons"],diary["tasks"]
        if not (len(lessons)==len(tasks)==1 and not diary["grades"] and
                lessons[0]["subject"]==tasks[0]["subject"]=="Физика" and
                lessons[0]["room"]=="103" and tasks[0]["text"]=="Повторить главу" and
                lessons[0]["from"]=="08:30" and lessons[0]["to"]=="09:15"):
            raise RuntimeError("Unexpected saved lesson or homework")
        print("PASS · Uninstrumented iPhone app, external transition, paste, photo picker, Vision, save, cold launch and persisted records.")


if __name__ == "__main__":
    main()
