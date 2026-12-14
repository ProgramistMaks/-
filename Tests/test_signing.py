"""Synthetic metadata only. No signing identity or device is used here."""
from datetime import datetime, timezone, timedelta
from copy import deepcopy
import unittest
from Tools.sign import APPID, GROUP, TEAM, compatible, profile_entitlements

class SigningTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,10,tzinfo=timezone.utc)
        self.info={"CFBundleIdentifier":"org.example.school","TaktAppGroup":"group.org.example.school"}
        self.profile={"ExpirationDate":self.now+timedelta(days=7),"ApplicationIdentifierPrefix":["PREFIX"],
            "TeamIdentifier":["TEAM"],"Platform":["iOS"],"ProvisionedDevices":["PHONE-A"],
            "DeveloperCertificates":[b"placeholder"],"Entitlements":{TEAM:"TEAM",APPID:"PREFIX.org.example.school",
            GROUP:["group.org.example.school","group.unrelated"],"extra":True}}

    def test_selects_only_relevant_capabilities(self):
        selected=profile_entitlements(self.profile,self.info,self.now)
        self.assertEqual(selected,{TEAM:"TEAM",APPID:"PREFIX.org.example.school",GROUP:["group.org.example.school"]})
        self.info.pop("TaktAppGroup")
        self.assertNotIn(GROUP,profile_entitlements(self.profile,self.info,self.now))

    def test_requires_matching_profile(self):
        for key,bad in {"Platform":["macOS"],"ProvisionedDevices":[],"ExpirationDate":self.now,
                        "ApplicationIdentifierPrefix":["OTHER"],"TeamIdentifier":["OTHER"]}.items():
            with self.subTest(key=key),self.assertRaises(ValueError):
                profile_entitlements({**self.profile,key:bad},self.info,self.now)
        for key,bad in {GROUP:["group.org.example.other"],APPID:"PREFIX.org.example.school.now",TEAM:"OTHER"}.items():
            profile=deepcopy(self.profile)
            profile["Entitlements"][key]=bad
            with self.subTest(key=key),self.assertRaises(ValueError):
                profile_entitlements(profile,self.info,self.now)

    def test_extension_identity_and_device(self):
        other=deepcopy(self.profile)
        other["Entitlements"][APPID]+=".now"
        info={**self.info,"CFBundleIdentifier":"org.example.school.now"}
        profile_entitlements(other,info,self.now)
        compatible(self.profile,other)
        for key,bad in {"ProvisionedDevices":["PHONE-B"],"DeveloperCertificates":[b"something-else"]}.items():
            with self.subTest(key=key),self.assertRaises(ValueError):
                compatible(self.profile,{**other,key:bad})
        other["Entitlements"][TEAM]="ANOTHER"
        with self.assertRaises(ValueError):compatible(self.profile,other)
