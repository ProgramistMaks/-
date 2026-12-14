#!/usr/bin/env python3
"""Sign a verified build on the owner's Mac. Uses an existing local signing identity only."""
from pathlib import Path
from datetime import datetime, timezone
from tempfile import TemporaryDirectory
import argparse, os, plistlib, shutil, subprocess, sys, zipfile

if __package__:
    from .verify import validate, require
else:
    from verify import validate, require

ROOT = Path(__file__).resolve().parents[1]
GROUP = "com.apple.security.application-groups"
TEAM = "com.apple.developer.team-identifier"
APPID = "application-identifier"


def profile_entitlements(profile, info, now):
    """Minimum entitlements for an explicit development or Ad Hoc iOS profile."""
    expires = profile.get("ExpirationDate")
    require(isinstance(expires, datetime) and expires.replace(tzinfo=timezone.utc) > now, "Profile is expired or has no expiration.")
    require("iOS" in profile.get("Platform", []), "An iOS profile is required.")
    require(bool(profile.get("ProvisionedDevices")), "Use a development or Ad Hoc profile with your iPhone registered.")
    grants = profile.get("Entitlements", {})
    team = grants.get(TEAM, "")
    require(team and team in profile.get("TeamIdentifier", []), "Team mismatch in profile.")
    name = info["CFBundleIdentifier"]
    allowed = grants.get(APPID, "")
    prefix, _, suffix = allowed.partition(".")
    require(prefix and prefix in profile.get("ApplicationIdentifierPrefix", []), "Profile prefix mismatch.")
    require(suffix == name, f"Use an explicit App ID for {name}.")
    selected = {TEAM: team, APPID: allowed}
    if "TaktAppGroup" in info:
        group = info["TaktAppGroup"]
        require(group in grants.get(GROUP, []), f"The profile for {name} has no access to {group}.")
        selected[GROUP] = [group]
    return selected


def compatible(main, extension):
    require(main["Entitlements"][TEAM] == extension["Entitlements"][TEAM], "Profiles must belong to one team.")
    require(set(main["ProvisionedDevices"]) & set(extension["ProvisionedDevices"]), "The profiles have no common devices.")
    require(set(main.get("DeveloperCertificates", [])) & set(extension.get("DeveloperCertificates", [])),
            "No common signing identity for container and extension.")


def read_profile(path):
    # Decode locally. No credentials, device lists or names are printed.
    data = subprocess.check_output(["/usr/bin/security", "cms", "-D", "-i", str(path.resolve())])
    return plistlib.loads(data)


def sign_bundle(path, identity, profile_path, profile, entitlements, scratch):
    exe = path / ("Now" if path.suffix == ".appex" else "Takt")
    exe.chmod(0o755)
    shutil.copyfile(profile_path, path / "embedded.mobileprovision")
    flags = scratch / (path.stem + ".plist")
    flags.write_bytes(plistlib.dumps(entitlements))
    subprocess.run(["/usr/bin/codesign","--force","--sign",identity,"--timestamp=none",
                    "--entitlements",str(flags),"--generate-entitlement-der",str(path)],check=True)
    subprocess.run(["/usr/bin/codesign","--verify","--strict",str(path)],check=True)
    prefix = scratch / (path.stem + "-cert-")
    subprocess.run(["/usr/bin/codesign","-d","--extract-certificates="+str(prefix),str(path)],check=True)
    require(Path(str(prefix)+"0").read_bytes() in profile.get("DeveloperCertificates", []),
            f"Selected identity is not in the profile for {path.name}.")
    actual = plistlib.loads(subprocess.check_output(
        ["/usr/bin/codesign", "-d", "--entitlements", "-", str(path)], stderr=subprocess.DEVNULL))
    require(all(actual.get(key)==value for key,value in entitlements.items()), "Signing changed required entitlements.")


def run(args):
    if sys.platform != "darwin":
        raise SystemExit("Local signing requires macOS and an installed Apple signing identity.")
    widget = args.widget_profile is not None
    ipa = args.archive.resolve()
    target = args.output.resolve()
    require(target.suffix.lower()==".ipa" and not target.exists(), "Use a new .ipa output path.")
    require(args.identity.strip() not in ("", "-"), "Choose a real signing identity in your Mac keychain.")
    validate(ipa, widget=widget, require_duo=True)
    now = datetime.now(timezone.utc)
    with TemporaryDirectory(prefix="takt-sign-") as temp:
        scratch = Path(temp)
        app = scratch/"Payload"/"Takt.app"
        with zipfile.ZipFile(ipa) as z:
            z.extractall(scratch)
        main = read_profile(args.app_profile)
        top = profile_entitlements(main, plistlib.loads((app/"Info.plist").read_bytes()), now)
        if widget:
            ext = app/"PlugIns"/"Now.appex"
            extra = read_profile(args.widget_profile)
            other = profile_entitlements(extra, plistlib.loads((ext/"Info.plist").read_bytes()), now)
            compatible(main, extra)
            sign_bundle(ext,args.identity,args.widget_profile,extra,other,scratch)
        sign_bundle(app,args.identity,args.app_profile,main,top,scratch)
        subprocess.run(["/usr/bin/codesign","--verify","--strict","--deep",str(app)],check=True)
        result = scratch/"signed.ipa"
        with zipfile.ZipFile(result,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for file in sorted(app.rglob("*")):
                if file.is_file():
                    z.write(file,file.relative_to(scratch))
        with zipfile.ZipFile(result) as z:
            require(z.testzip() is None, "Invalid archive after signing.")
        target.parent.mkdir(parents=True,exist_ok=True)
        with result.open("rb") as src, target.open("xb") as dst:
            os.fchmod(dst.fileno(),0o600)
            shutil.copyfileobj(src,dst)
    print("Signed locally:",target)


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive",type=Path)
    cli.add_argument("--identity",required=True,help="Existing Apple Development or Apple Distribution identity in Keychain")
    cli.add_argument("--app-profile",required=True,type=Path)
    cli.add_argument("--widget-profile",type=Path)
    cli.add_argument("--output",required=True,type=Path)
    try:
        run(cli.parse_args())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
