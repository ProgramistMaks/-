from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as XML
import plistlib, struct, tempfile, unittest
from Tools.hinge import NAME, project, check_events
from Tools.simulator import capture

class HingeChecks(unittest.TestCase):
    def test_only_ui_tests_enter_xctest_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp)
            p=project(d,"app.test.diary")
            db=plistlib.loads((p/"project.pbxproj").read_bytes())
            objects=db["objects"]
            targets=objects[db["rootObject"]]["targets"]
            self.assertEqual(len(targets),1)
            t=objects[targets[0]]
            self.assertEqual(t["productType"],"com.apple.product-type.bundle.ui-testing")
            self.assertIn('"app.test.diary"',(d/"HingeTests.swift").read_text())
            scheme=XML.parse(p/"xcshareddata"/"xcschemes"/(NAME+".xcscheme"))
            self.assertEqual([x.get("BlueprintIdentifier") for x in scheme.findall(".//BuildableReference")],targets*2)
            with self.assertRaises(ValueError):project(d,"../wrong")
    def test_verdict_rejects_lost_draft_restarted_page_and_no_fold(self):
        def event(w,h,folded):return dict(w=w,h=h,folded=folded,session="s1",button=True,ready=True,draft=True)
        a,b,c=event(466,678,False),event(890,626,False),event(890,626,True)
        check_events([a,b,c,b,a])
        for bad in ([],[a,b,a],[a,b,c],[a,a],[a,b,{**c,"draft":False},a],[a,b,{**c,"session":"s2"},a]):
            with self.assertRaises(RuntimeError):check_events(bad)
    def test_device_rotation_is_distinct_from_an_actual_hinge(self):
        start=dict(w=466,h=678,folded=False,session="s1",button=True,ready=True,draft=True)
        landscape={**start,"w":678,"h":466}
        check_events([start,landscape,start],rotation=True)
        with self.assertRaises(RuntimeError):check_events([start,landscape,start])
        with self.assertRaises(RuntimeError):check_events([start,start],rotation=True)
        with self.assertRaises(RuntimeError):check_events([start,landscape],rotation=True)
    def test_external_screen_resume_is_distinct_from_rotation(self):
        p=dict(w=466,h=678,folded=False,session="s1",button=True,ready=True,draft=True,resumed=0)
        back={**p,"resumed":1}
        landscape={**p,"w":678,"h":466}
        check_events([p,back],resume=True)
        check_events([p,landscape,back],rotation=True,resume=True)
        with self.assertRaises(RuntimeError):check_events([p,p],resume=True)
        with self.assertRaises(RuntimeError):check_events([p,back],rotation=True,resume=True)
        with self.assertRaises(RuntimeError):check_events([p,landscape,back],resume=True)
        with self.assertRaises(RuntimeError):check_events([p,{**back,"draft":False}],resume=True)
        with self.assertRaises(RuntimeError):check_events([p,{**back,"session":"s2"}],resume=True)
    @patch("Tools.simulator.sim")
    def test_duo_needs_an_explicit_display_and_a_real_png(self,sim):
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/"test.png"
            out.write_bytes(b"bad")
            with self.assertRaises(RuntimeError):capture("temp",out,True)
            self.assertIn("--display=1",sim.call_args.args)
            out.write_bytes(bytes.fromhex("89504e470d0a1a0a0000000d49484452")+struct.pack(">II",1206,2622))
            capture("temp",out,False)
            self.assertNotIn("--display=1",sim.call_args.args)
