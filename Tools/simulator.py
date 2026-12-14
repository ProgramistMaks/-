#!/usr/bin/env python3
"""Install on a NEW CoreSimulator device, verify cold launches, then discard our device."""
import argparse, json, os, plistlib, subprocess, sys, time, uuid, shutil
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
        import tempfile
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
            sim("bootstatus",udid,"-b",timeout=420)
        except subprocess.TimeoutExpired:
            sim("io",udid,"screenshot",OUT/(model.replace(" ","-")+"-boot.png"),check=False,timeout=22)
            raise
        yield udid
    finally:
        sim("shutdown",udid,check=False,timeout=65)
        sim("delete",udid,check=False,timeout=45)

def wait_report(path):
    until=time.monotonic()+100
    while time.monotonic()<until:
        if path.is_file():
            return json.loads(path.read_text())
        time.sleep(0.35)
    raise RuntimeError("No report from the actual simulator. See the saved screenshot.")

def exercise(test, bundle, expected_widget):
    model, _, runtime = test
    key=model.replace(" ","-")+"-"+runtime.split(".")[-1]
    with temporary_device(*test) as device:
        sim("install",device,APP)
        container=Path(sim("get_app_container",device,bundle,"data"))
        print("Installed",model,flush=True)
        report=container/"Library"/"Application Support"/"Takt-smoke.json"
        if report.exists():raise RuntimeError("Simulator was not empty")
        for attempt in (1,2):
            prefix=OUT/(key+"-run"+str(attempt))
            print("Cold start",model,attempt,flush=True)
            sim("launch",device,bundle,timeout=100)
            try:
                result=wait_report(report)
                print(model,result,flush=True)
                prefix.with_suffix(".json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
                if not (result.get("ok") and result["pass"]==attempt and result["widget"]==expected_widget):
                    raise RuntimeError("Smoke test failed: "+repr(result))
                if expected_widget and attempt==1:
                    shots=list(report.parent.glob("Takt-Snapshot-*.png"))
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
                sim("io",device,"screenshot",prefix.with_suffix(".png"),check=False,timeout=40)
                sim("terminate",device,bundle,check=False,timeout=30)
            report.unlink()

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--device",choices=("both","duo","iphone"),default="both")
    args=parser.parse_args()
    if sys.platform!="darwin":raise SystemExit("Requires Xcode 27.1+ on macOS.")
    if not (APP/"Web"/"simulator.js").is_file():raise SystemExit("Build first with --simulator --smoke")
    info=plistlib.loads((APP/"Info.plist").read_bytes())
    version=tuple(map(int,info["DTPlatformVersion"].split(".")[:2]))
    OUT.mkdir(exist_ok=True,parents=True)
    listing=json.loads(sim("list","--json"))
    modes=(True,False) if args.device=="both" else (args.device=="duo",)
    for duo in modes:
        exercise(select(listing,duo,version),info["CFBundleIdentifier"],"TaktAppGroup" in info)
