"""Tests for the Apple-only builder switches and simulator selection."""
import unittest
from pathlib import Path
import tempfile, subprocess, sys, json, zipfile, re
from Tools.simulator import select
from Tools.verify import validate, check_assets
ROOT=Path(__file__).resolve().parents[1]
class ToolTests(unittest.TestCase):
    def test_selects_two_real_compatible_runtimes(self):
        def device(name): return {"name":name,"identifier":"type."+name}
        def runtime(version, devices, available=True):
            return {"identifier":"com.apple.CoreSimulator.SimRuntime.iOS-"+version.replace(".","-"),
                "version":version,"isAvailable":available,"supportedDeviceTypes":list(map(device,devices))}
        listing={"runtimes":[runtime("27.0",["iPhone 17"]),runtime("27.1",["iPhone Duo"]),
                   runtime("27.2",["iPhone Duo","iPhone 17","iPhone 18 Pro"]),runtime("27.3",["iPhone Duo"],False)]}
        self.assertEqual(select(listing,True,(27,2))[0],"iPhone Duo")
        self.assertEqual(select(listing,False,(27,2))[0],"iPhone 18 Pro")
        self.assertTrue(select(listing,True,(27,1))[-1].endswith("27-1"))
        with self.assertRaises(RuntimeError): select(listing,True,(26,6))
        with self.assertRaises(RuntimeError): select(listing,False,(27,1))
        with self.assertRaises(RuntimeError): select({"runtimes":[]},True,(27,2))
    def test_rejects_simulator_channel_in_device_build(self):
        job=subprocess.run([sys.executable,"Tools/package.py","--smoke"],cwd=ROOT,capture_output=True,text=True)
        self.assertNotEqual(job.returncode,0)
        self.assertIn("restricted to the iOS Simulator", job.stderr)
    def test_portal_consistency(self):
        portal="https://www.gosuslugi.ru/school/schedule"
        app=(ROOT/"App/Web/app.js").read_text()
        native=(ROOT/"App/main.m").read_text()
        self.assertIn('const PORTAL="'+portal+'";',app)
        self.assertIn('NSString *const Portal=@"'+portal+'";',native)
        self.assertIn("SFSafariViewController",native)
        portal_branch=native.split('Equal(action,@"portal")',1)[1].split('Equal(action,@"lock")',1)[0]
        self.assertIn("UIApplicationOpenURLOptionUniversalLinksOnly:@YES",portal_branch)
        self.assertIn("openURL:url options:[NSDictionary dictionary]",portal_branch)
        self.assertIn("[NSURL URLWithString:Portal]",portal_branch)
        self.assertNotIn('d[@"url"]',portal_branch)
        self.assertNotIn('self.web load',portal_branch)
        self.assertNotIn("input type=\"password\"",app)
    def test_expiring_school_handoff(self):
        ticket=(ROOT/"App/SchoolReturn.h").read_text()
        native=(ROOT/"App/main.m").read_text()
        self.assertIn('setObject:@{@"mode":mode,@"created":NSDate.date}',ticket)
        self.assertIn('age>=0&&age<900',ticket)
        consumed=ticket.split("NSString *TakeSchoolTrip",1)[1].split("// do not read URLs",1)[0]
        self.assertLess(consumed.index("ForgetSchoolTrip()"),consumed.index("return"))
        self.assertIn("SchoolInboxFile(copy)",native)
        self.assertIn("asCopy:YES",native)
        self.assertIn("PHPickerViewController",native)
        self.assertNotIn("PHPhotoLibrary requestAuthorization",native)
        self.assertNotIn("generalPasteboard",native)
        self.assertNotIn("HTTPCookieStorage",native)
        for script in (ROOT/"App/Web").glob("*.js"):
            self.assertNotRegex(script.read_text(),r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
    def test_no_simulator_resources_in_web_app(self):
        js=(ROOT/"App/Web/index.html").read_text()
        self.assertNotIn("simulator.js",js)
        self.assertIn("connect-src 'none'",js)
        scripts=re.findall(r'<script defer src="([^"]+)"',js)
        self.assertEqual(set(scripts),{f.name for f in (ROOT/"App/Web").glob("*.js")})
    def test_abi_mode_must_refuse_widget_or_duo(self):
        if sys.platform=="darwin": self.skipTest("Portable check only")
        for option in ("--widget","--require-duo","--simulator"):
            r=subprocess.run([sys.executable,"Tools/package.py",option],cwd=ROOT,capture_output=True)
            self.assertNotEqual(r.returncode,0)
    def test_lock_screen_projection_is_isolated(self):
        src=(ROOT/"App/main.m").read_text()
        self.assertIn("Save(d[@\"payload\"],DiaryURL())",src)
        self.assertIn("WriteProtectedFile(text,to,NSDataWritingFileProtectionComplete)",src)
        self.assertEqual(src.count("NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication"),1)
        self.assertLess(src.index('Equal(action,@"syncWidget")'),src.index("NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication"))
        widget=(ROOT/"Widget/SchoolWidget.swift").read_text()
        self.assertIn(".privacySensitive()",widget)
        self.assertIn("plan.days.isEmpty ? .never : .atEnd",widget)
    def test_layout_uses_current_scene_not_device_name(self):
        src=(ROOT/"App/main.m").read_text()
        for key in ["initWithWindowScene:","self.view.bounds","viewDidLayoutSubviews","safeAreaInsets","verticalBarEdge","traitCollection.displayScale","divisionRegionKind","occlusionRegionKind"]:
            self.assertIn(key,src)
        hook=src[src.index("- (void)updateConstraints"):src.index("[super updateConstraints]")]
        for key in ["divisionRegionKind","occlusionRegionKind","setNeedsLayout"]:
            self.assertIn(key,hook)
        for key in ["UIScreen","statusBarOrientation","interfaceOrientation","userInterfaceIdiom","UIDevice.current"]:
            self.assertNotIn(key,src)
        layout=(ROOT/"App/Web/layout.js").read_text()
        for key in ["navigator.userAgent","screen.width","screen.height","window.orientation"]:
            self.assertNotIn(key,layout)
        self.assertIn("isDynamicIslandLimitedInWidth",(ROOT/"Widget/BellWidget.swift").read_text())
    def test_only_declared_interfaces_are_packaged(self):
        folder=ROOT/"App"/"Web"
        html=(folder/"index.html").read_text()
        names={"Payload/Takt.app/Web/"+f.name for f in folder.iterdir() if f.is_file() and not f.name.startswith(".")}
        self.assertEqual(check_assets(names,html),names)
        extra="Payload/Takt.app/Web/diary-backup.json"
        with self.assertRaises(ValueError):check_assets(names|{extra},html)
        with self.assertRaises(ValueError):check_assets(names|{extra},html+'<link href="diary-backup.json">')
        with self.assertRaises(ValueError):check_assets(names-{"Payload/Takt.app/Web/Onest.ttf"},html)
    def test_invalid_archive_fails(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/"empty.ipa"
            with zipfile.ZipFile(f,"w") as archive:
                archive.writestr("Payload/Takt.app/../extra","no")
            with self.assertRaises(ValueError):validate(f)

if __name__=="__main__":unittest.main()
