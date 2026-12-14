#!/usr/bin/env python3
"""Sign a verified build on the owner's Mac. Uses an existing local signing identity only."""
from pathlib import Path
from datetime import datetime, timezone
from tempfile import TemporaryDirectory
import argparse, os, plistlib, shutil, subprocess, sys, zipfile

if __package__:
    from .verify import validate, require
    from .prepare import identifiers, prepare
else:
    from verify import validate, require
    from prepare import identifiers, prepare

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


def profile_ids(main, extension=None, selected=None, safari=None):
    """Use only the explicit application ID and a single common App Group."""
    def explicit(profile):
        appid = profile.get("Entitlements", {}).get(APPID, "")
        prefix, _, suffix = appid.partition(".")
        require(prefix and prefix in profile.get("ApplicationIdentifierPrefix", []),
                "Profile prefix mismatch.")
        identifiers(suffix, None, False)
        return suffix

    def groups(profile):
        values = profile.get("Entitlements", {}).get(GROUP, [])
        require(isinstance(values, list) and all(isinstance(s, str) for s in values),
                "Invalid App Group list in a provisioning profile.")
        return {s for s in values if s.startswith("group.") and "*" not in s}

    bundle = explicit(main)
    if extension is None:
        require(safari is None,"The Safari build also requires a widget profile.")
        require(selected is None, "A standalone build does not use App Groups.")
        return bundle, None
    require(explicit(extension) == bundle + ".now",
            "The widget profile must belong to the app identifier followed by .now.")
    common = groups(main) & groups(extension)
    if safari is not None:
        require(explicit(safari) == bundle + ".safari", "The Safari profile must match the app ID followed by .safari.")
        common &= groups(safari)
    require(common, "No shared App Group. Register one for both profiles.")
    if selected is None:
        require(len(common) == 1, "Several shared groups. Choose one with --app-group.")
        selected = next(iter(common))
    require(selected in common, "The selected App Group must be enabled in both profiles.")
    identifiers(bundle, selected, True)
    return bundle, selected


def read_profile(path):
    # Decode locally. No credentials, device lists or names are printed.
    data = subprocess.check_output(["/usr/bin/security", "cms", "-D", "-i", str(path.resolve())])
    return plistlib.loads(data)


def sign_bundle(path, identity, profile_path, profile, entitlements, scratch):
    exe = path / path.stem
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
    safari = args.safari_profile is not None
    ipa = args.archive.resolve()
    target = args.output.resolve()
    require(target.suffix.lower()==".ipa" and not target.exists(), "Use a new .ipa output path.")
    require(args.identity.strip() not in ("", "-"), "Choose a real signing identity in your Mac keychain.")
    validate(ipa, widget=widget, require_duo=True, safari=safari)
    require(not args.app_group or args.from_profiles, "--app-group requires --from-profiles.")
    main = read_profile(args.app_profile)
    extra = read_profile(args.widget_profile) if widget else None
    browser = read_profile(args.safari_profile) if safari else None
    if browser:
        compatible(main, browser)
        compatible(extra, browser)
        require(set(main["ProvisionedDevices"]) & set(extra["ProvisionedDevices"]) & set(browser["ProvisionedDevices"]),
                "All three profiles must include the same iPhone.")
    now = datetime.now(timezone.utc)
    with TemporaryDirectory(prefix="takt-sign-") as temp:
        scratch = Path(temp)
        if args.from_profiles:
            bundle, group = profile_ids(main, extra, args.app_group, browser)
            copy = scratch/"prepared.ipa"
            prepare(ipa, copy, bundle, group)
            ipa = copy
        app = scratch/"Payload"/"Takt.app"
        with zipfile.ZipFile(ipa) as z:
            z.extractall(scratch)
        top = profile_entitlements(main, plistlib.loads((app/"Info.plist").read_bytes()), now)
        if widget:
            ext = app/"PlugIns"/"Now.appex"
            other = profile_entitlements(extra, plistlib.loads((ext/"Info.plist").read_bytes()), now)
            compatible(main, extra)
            sign_bundle(ext,args.identity,args.widget_profile,extra,other,scratch)
        if safari:
            connect = app/"PlugIns"/"Safari.appex"
            entitlement = profile_entitlements(browser, plistlib.loads((connect/"Info.plist").read_bytes()), now)
            sign_bundle(connect,args.identity,args.safari_profile,browser,entitlement,scratch)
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
    cli.add_argument("--safari-profile",type=Path)
    cli.add_argument("--from-profiles",action="store_true",
                     help="Set the app identifiers and common App Group in a temporary copy before signing")
    cli.add_argument("--app-group",help="Choose one registered group if the two profiles share several")
    cli.add_argument("--output",required=True,type=Path)
    try:
        run(cli.parse_args())
    except (ValueError, OSError, zipfile.BadZipFile, KeyError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
