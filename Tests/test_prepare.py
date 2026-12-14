"""Reconfigure only public identifiers. Fixtures never contain an identity or profile."""
import plistlib, unittest
from Tools.prepare import identifiers, rewrite, MAIN, EXT

class PrepareTests(unittest.TestCase):
    def test_explicit_identifiers(self):
        for bad in ("а.school", "test.",".app","my..diary","dev.*","123","/dev/diary", "a.b\n", "a.b"+"9"*245):
            with self.assertRaises(ValueError):identifiers(bad,None,False)
        for group in (None, "no.group", "group...test", "group.", "group.example/diary"):
            with self.assertRaises(ValueError):identifiers("org.school.diary",group,True)
        with self.assertRaises(ValueError):identifiers("org.school.diary","group.org.school.diary",False)
        identifiers("org.school.new-diary","group.org.school.diary",True)
        identifiers("org.school.new-diary",None,False)

    def test_metadata_keeps_apple_extension_keys_and_links(self):
        app="dev.example.takt"
        group="group.dev.takt"
        raw=plistlib.dumps(dict(CFBundleIdentifier="old.bundle",TaktAppGroup="group.old.bundle",
            CFBundleURLTypes=[dict(CFBundleURLName="old.navigation", CFBundleURLSchemes=["takt-school"])],
            NSExtension=dict(NSExtensionPointIdentifier="com.apple.widgetkit-extension")))
        root=plistlib.loads(rewrite(MAIN,raw,app,group))
        extension=plistlib.loads(rewrite(EXT,raw,app,group))
        self.assertEqual(root["CFBundleIdentifier"],app)
        self.assertEqual(root["CFBundleURLTypes"][0],dict(CFBundleURLName=app+".navigation",CFBundleURLSchemes=["takt-school"]))
        self.assertEqual(extension["CFBundleIdentifier"],app+".now")
        self.assertEqual(root["TaktAppGroup"],group)
        self.assertEqual(extension["TaktAppGroup"],group)
        self.assertEqual(extension["NSExtension"]["NSExtensionPointIdentifier"],"com.apple.widgetkit-extension")
        self.assertEqual(rewrite("Takt",b"exe",app,group),b"exe")
