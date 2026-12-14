#!/usr/bin/env python3
"""Install on a NEW CoreSimulator device, verify cold launches, then discard our device."""
import argparse, json, os, plistlib, subprocess, sys, time, uuid, shutil, struct, tempfile
from pathlib import Path
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT/"build"/"Simulator"/"Takt.app"
OUT = ROOT/"artifacts"/"Simulator"

def sim(*args, check=True, timeout=160):
    stamp=time.monotonic()
    label=" ".join(map(str,args[:1 if args[0]!="io" else 3]))
    print("simctl",label,"…",flush=True)
    try:
        # Keep child processes that outlive simctl from holding a PIPE open.
        with tempfile.TemporaryFile() as output:
            subprocess.run(["xcrun","simctl",*map(str,args)], check=check, timeout=timeout,stdout=output)
            output.seek(0)
            text=output.read().decode(errors="replace").strip()
            if args[0]=="bootstatus":print(text[-460:],flush=True)
            return text
    except subprocess.TimeoutExpired:
        print("Timeout while waiting for",label,flush=True)
        if check:raise
        return ""
    finally:
        print("simctl",label,"finished after",round(time.monotonic()-stamp,1),"s",flush=True)

def runtime_version(raw):
    return tuple(map(int,raw["version"].split(".")[:2]))

def select(listing, duo, maximum):
    choices=[r for r in listing["runtimes"] if r.get("isAvailable") and ".iOS-" in r["identifier"]
        and r.get("version") and (27,1) <= runtime_version(r) <= maximum]
    preferences = ["iPhone Duo"] if duo else ["iPhone 18 Pro","iPhone 17","iPhone 17 Pro","iPhone Air","iPhone 16 Pro"]
    for runtime in sorted(choices, key=runtime_version, reverse=True):
        types=runtime.get("supportedDeviceTypes") or listing["devicetypes"]
        for model in preferences:
            match=next((d for d in types if d.get("name")==model),None)
            if match:return model, match["identifier"], runtime["identifier"]
    raise RuntimeError(f"No compatible iOS 27.1+ Simulator available for {preferences} with SDK {maximum}")

@contextmanager
def temporary_device(model, identifier, runtime):
    name="Takt-CI-"+uuid.uuid4().hex[:12]
    print("Creating",model,runtime,flush=True)
    udid=sim("create",name,identifier,runtime)
    if str(uuid.UUID(udid)).lower()!=udid.lower():
        raise RuntimeError("Unexpected device identifier")
    try:
        sim("boot",udid)
        try:
            sim("bootstatus",udid,"-b",timeout=600 if model=="iPhone Duo" else 420)
        except subprocess.TimeoutExpired:
            sim("io",udid,"screenshot",OUT/(model.replace(" ","-")+"-boot.png"),check=False,timeout=22)
            raise
        yield udid
    finally:
        sim("shutdown",udid,check=False,timeout=65)
        sim("delete",udid,check=False,timeout=45)

def wait_report(path):
    until=time.monotonic()+175
    while time.monotonic()<until:
        if path.is_file():
            return json.loads(path.read_text())
        time.sleep(0.35)
    raise RuntimeError("No report from the actual simulator. See the saved screenshot.")

def capture(device, path, duo):
    display=["--display=1"] if duo else []
    # A busy simulator can time out taking a screenshot after the UI test
    # already passed. Retry this read only. Keep the same device, screen and
    # process, and require a complete, newly created PNG on every successful run.
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        for i in range(2):
            destination=Path(temp)/f"capture-{i}.png"
            try:
                sim("io",device,"screenshot",*display,destination,check=True,timeout=180 if duo else 100)
            except subprocess.TimeoutExpired:
                if i:raise
                print("Retrying screenshot on the same display",flush=True)
                continue
            if not destination.is_file():raise RuntimeError("Missing simulator screenshot")
            data=destination.read_bytes()
            if (len(data)<45 or data[:16]!=bytes.fromhex("89504e470d0a1a0a0000000d49484452")
                    or not data.endswith(bytes.fromhex("0000000049454e44ae426082"))):
                raise RuntimeError("Invalid or incomplete iOS screenshot")
            width,height=struct.unpack_from(">II",data,16)
            if min(width,height)<640:raise RuntimeError("iOS screenshot is too small")
            destination.replace(path)
            print("Device screenshot",path.name,width,height,flush=True)
            return

def exercise(test, bundle, expected_widget, with_hinge=False):
    model, _, runtime = test
    key=model.replace(" ","-")+"-"+runtime.split(".")[-1]
    with temporary_device(*test) as device:
        sim("install",device,APP,timeout=390)
        container=Path(sim("get_app_container",device,bundle,"data",timeout=220))
        print("Installed",model,flush=True)
        report=container/"Library"/"Application Support"/"Takt-smoke.json"
        if report.exists():raise RuntimeError("Simulator was not empty")
        for attempt in (1,2):
            prefix=OUT/(key+"-run"+str(attempt))
            print("Cold start",model,attempt,flush=True)
            sim("launch",device,bundle,timeout=180)
            try:
                result=wait_report(report)
                print(model,result,flush=True)
                prefix.with_suffix(".json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
                if not (result.get("ok") and result["pass"]==attempt and result["widget"]==expected_widget):
                    raise RuntimeError("Smoke test failed: "+repr(result))
                if (APP/"PlugIns/Safari.appex").is_dir():
                    if result.get("safari")!={"count":1,"value":3+attempt,"queueEmpty":True}:
                        raise RuntimeError("Safari import and repeat did not pass")
                if expected_widget and attempt==1:
                    shots=list(report.parent.glob("Takt-Snapshot-*.png"))
                    if len(result.get("resizeChecks",[]))!=4:raise RuntimeError("Not all WKWebView size fixtures were verified")
                    ocr=result.get("ocr") or {}
                    if ocr.get("simulated"):raise RuntimeError("Only real Vision results are accepted on the simulator")
                    if not ocr.get("success"):raise RuntimeError("Apple Vision did not read the synthetic Russian screen: "+repr(ocr))
                    checks=result.get("widgetInspection") or {}
                    if len(shots)!=8 or checks.get("simulated") or not checks.get("projection"):
                        raise RuntimeError("Missing simulator widget renders or App Group data")
                    for shot in shots:
                        shutil.copyfile(shot,OUT/(key+"-"+shot.name))
            except (RuntimeError,ValueError):
                log=sim("spawn",device,"log","show","--last","2m","--style","compact",
                    "--predicate",'process == "Takt" OR process == "Now"',check=False,timeout=30)
                prefix.with_suffix(".log").write_text(log[-40000:])
                print("App diagnostics",log[-1400:],flush=True)
                raise
            finally:
                try:
                    capture(device,prefix.with_suffix(".png"),model=="iPhone Duo")
                finally:
                    sim("terminate",device,bundle,check=False,timeout=100 if model=="iPhone Duo" else 45)
            report.unlink()
        if with_hinge and model=="iPhone Duo":
            import hinge
            hinge.run(ROOT/"build",OUT,device,bundle,report.parent)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--device",choices=("both","duo","iphone"),default="both")
    parser.add_argument("--hinge",action="store_true",help="Drive an actual iPhone Duo simulator hinge with XCTest.")
    args=parser.parse_args()
    if sys.platform!="darwin":raise SystemExit("Requires Xcode 27.1+ on macOS.")
    if not (APP/"Web"/"simulator.js").is_file():raise SystemExit("Build first with --simulator --smoke")
    info=plistlib.loads((APP/"Info.plist").read_bytes())
    version=tuple(map(int,info["DTPlatformVersion"].split(".")[:2]))
    OUT.mkdir(exist_ok=True,parents=True)
    listing=json.loads(sim("list","--json"))
    modes=(True,False) if args.device=="both" else (args.device=="duo",)
    for duo in modes:
        exercise(select(listing,duo,version),info["CFBundleIdentifier"],"TaktAppGroup" in info,args.hinge)
