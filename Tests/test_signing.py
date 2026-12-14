"""Synthetic metadata only. No signing identity or device is used here."""
from datetime import datetime, timezone, timedelta
from copy import deepcopy
import unittest
from Tools.sign import APPID, GROUP, TEAM, compatible, profile_entitlements, profile_ids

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

    def test_selects_ids_from_profiles(self):
        main=deepcopy(self.profile)
        self.assertEqual(profile_ids(main),("org.example.school", None))
        widget=deepcopy(main)
        widget["Entitlements"][APPID]+=".now"
        widget["Entitlements"][GROUP]=["group.org.example.school","group.another"]
        self.assertEqual(profile_ids(main, widget),("org.example.school", "group.org.example.school"))
        self.assertEqual(main,self.profile)

    def test_does_not_guess_a_group(self):
        widget=deepcopy(self.profile)
        widget["Entitlements"][APPID]+=".now"
        with self.assertRaisesRegex(ValueError, "Several"):
            profile_ids(self.profile, widget)
        self.assertEqual(profile_ids(self.profile, widget, "group.org.example.school"),
                         ("org.example.school", "group.org.example.school"))
        with self.assertRaises(ValueError):
            profile_ids(self.profile, widget, "group.not-authorized")
        with self.assertRaises(ValueError):
            profile_ids(self.profile, None, "group.org.example.school")
        for bad in ([],["group.*"],["group.other"], "group.org.example.school"):
            widget["Entitlements"][GROUP]=bad
            with self.assertRaises(ValueError):
                profile_ids(self.profile, widget)

    def test_rejects_wildcard_or_wrong_extension(self):
        for bad in ("PREFIX.*", "PREFIX.org.example.*", "OTHER.org.example.school", "no-prefix"):
            main=deepcopy(self.profile)
            main["Entitlements"][APPID]=bad
            with self.assertRaises(ValueError):
                profile_ids(main)
        with self.assertRaisesRegex(ValueError, "widget profile"):
            profile_ids(self.profile, self.profile)

    def test_safari_group_must_be_common_to_all_targets(self):
        main=deepcopy(self.profile)
        widget=deepcopy(main)
        widget["Entitlements"][APPID]+=".now"
        safari=deepcopy(main)
        safari["Entitlements"][APPID]+=".safari"
        safari["Entitlements"][GROUP]=["group.org.example.school"]
        self.assertEqual(profile_ids(main,widget,safari=safari),("org.example.school","group.org.example.school"))
        for bad in (None,widget,main):
            with self.assertRaises(ValueError): profile_ids(main,bad if bad is None else widget,safari=bad or safari)
        safari["Entitlements"][GROUP]=["group.different"]
        with self.assertRaises(ValueError):profile_ids(main,widget,safari=safari)
