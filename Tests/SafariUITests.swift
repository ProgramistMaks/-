// Used only with Tools/safari_ui.py on a newly-created disposable simulator.
// The signed extension in this copy can run only on a loopback sample.
import XCTest
import XCUIAutomation

final class SafariUITests: XCTestCase {
    @MainActor
    func testVolgogradSampleInSafari() throws {
        continueAfterFailure = false
        let diary=XCUIApplication(bundleIdentifier:"__BUNDLE__")
        let safari=XCUIApplication(bundleIdentifier:"com.apple.mobilesafari")
        let spring=XCUIApplication(bundleIdentifier:"com.apple.springboard")
        func pause(_ duration:Double=0.8) {
            RunLoop.current.run(until:Date(timeIntervalSinceNow:duration))
        }
        func shot(_ name:String,_ app:XCUIApplication) {
            let item=XCTAttachment(screenshot:app.screenshot())
            item.name="Takt-"+name
            item.lifetime = .keepAlways
            add(item)
            let lines=app.debugDescription.components(separatedBy:"\n").filter {
                $0.contains("Button,") || $0.contains("Switch,") || $0.contains("StaticText,") ||
                $0.contains("MenuItem,") || $0.contains("Cell,")
            }.prefix(50)
            for x in lines { print("TAKT_ELEMENT",name,x.trimmingCharacters(in:.whitespaces)) }
        }
        func label(_ app:XCUIApplication,_ choices:[String],partial:Bool=false) -> XCUIElement {
            var predicate=NSPredicate(format:"label IN %@",choices)
            if partial { predicate=NSCompoundPredicate(orPredicateWithSubpredicates:choices.map{ NSPredicate(format:"label CONTAINS[c] %@",$0) }) }
            return app.descendants(matching:.any).matching(predicate).firstMatch
        }
        @discardableResult
        func tap(_ app:XCUIApplication,_ choices:[String],partial:Bool=false,limit:Double=2.0) -> Bool {
            let button=label(app,choices,partial:partial)
            if button.waitForExistence(timeout:limit) && button.isHittable {
                print("TAKT_TAP",button.label)
                button.tap()
                pause()
                return true
            }
            return false
        }
        func menu() -> Bool {
            if tap(safari,["Page Menu","Page menu","Page Settings","Website Settings","Меню страницы","Page Options","Extensions"],limit:4) {return true}
            for identifier in ["PageFormatMenuButton","PageMenuButton","PageMenu","PageFormatMenu"] {
                let b=safari.buttons[identifier].firstMatch
                if b.exists && b.isHittable {b.tap();pause();return true}
            }
            return false
        }
        func allowSample() -> Bool {
            let once=["Allow for One Day","Allow for one day","Allow for This Website Only","Allow on This Website","Разрешить на один день","Разрешить на этом сайте"]
            if tap(safari,once,limit:2) {return true}
            if spring.alerts.firstMatch.exists && tap(spring,once,limit:1) {return true}
            return false
        }
        func failure(_ text:String,_ app:XCUIApplication) {
            shot("missing-"+text,app)
            XCTFail(text)
        }
        diary.launch()
        guard diary.webViews.firstMatch.waitForExistence(timeout:55) else {failure("diary",diary);return}
        let entry=diary.buttons["Подключить СГО через Safari"].firstMatch
        guard entry.waitForExistence(timeout:40) else {failure("onboarding",diary);return}
        pause(1.3)
        entry.tap()
        let connect=diary.buttons["Подключить СГО"].firstMatch
        guard connect.waitForExistence(timeout:12) else {failure("enable",diary);return}
        pause()
        if !connect.isHittable {diary.webViews.firstMatch.swipeUp();pause()}
        shot("1-onboarding",diary)
        connect.tap()
        guard safari.wait(for:.runningForeground,timeout:60) else {failure("foreground",diary);return}
        pause(3.0)
        shot("2-browser",safari)
        let sample=safari.staticTexts["Только вымышленные записи"].firstMatch
        if !sample.waitForExistence(timeout:6) {
            _=tap(safari,["Continue","Продолжить","Not Now"],limit:3)
            _=tap(safari,["Not Now","Done","Skip","Готово"],limit:2)
        }
        guard sample.waitForExistence(timeout:30) else {failure("sample",safari);return}
        guard menu() else {failure("page-menu",safari);return}
        shot("3-menu",safari)
        if !tap(safari,["Manage Extensions","Управление расширениями","Управлять расширениями"],partial:true) {
            _=tap(safari,["More","Ещё","More Options"])
            shot("4-more",safari)
            guard tap(safari,["Manage Extensions","Управление расширениями","Управлять расширениями"],partial:true) else {failure("manage",safari);return}
        }
        pause(1.1)
        shot("5-pick",safari)
        let switches=safari.switches
        let spec=switches.matching(NSPredicate(format:"label CONTAINS %@ OR label CONTAINS %@","Такт","СГО"))
        let item=(spec.count>0 ? spec : switches).firstMatch
        guard item.waitForExistence(timeout:8) && (spec.count>0 || switches.count==1) else {failure("extension-row",safari);return}
        if (item.value as? String) != "1" { item.tap();pause() }
        _=allowSample()
        _=tap(safari,["Done","Готово","Close","Закрыть"])
        pause()
        shot("6-enabled",safari)
        if !allowSample() {
            if !label(safari,["Такт · СГО"],partial:true).exists { _=menu() }
            shot("7-request",safari)
            _=tap(safari,["Такт · СГО","Такт"],partial:true)
            pause()
            shot("8-allow",safari)
            _=allowSample()
        }
        // An iOS sheet leaves the sample's underlying accessibility nodes
        // marked hittable. Dismiss it explicitly before testing a site tap.
        pause(1.0)
        let popup=label(safari,["Такт · СГО"])
        var checkedPopup=false
        if popup.exists {
            checkedPopup=label(safari,["Записи готовы"]).waitForExistence(timeout:18)
            shot("9-permission",safari)
            _=tap(safari,["Done","Close","Готово","Закрыть"],limit:3)
        }
        if popup.exists { sample.tap();pause() }
        guard !popup.exists else {failure("popup-dismiss",safari);return}
        pause(4.5)
        diary.activate()
        pause(2.4)
        shot("10-return",diary)
        guard label(diary,["Дневник обновлён","Новых записей нет"]).waitForExistence(timeout:15) else {failure("first-transfer",diary);return}
        safari.activate()
        pause(1)
        guard tap(safari,["Исправить оценку"],limit:8) else {failure("correction",safari);return}
        let changed=safari.staticTexts["5"].firstMatch
        if !changed.waitForExistence(timeout:3) {
            shot("tap-intercepted",safari)
            _=tap(safari,["Исправить оценку"],limit:3)
        }
        guard changed.waitForExistence(timeout:5) && safari.buttons["Готово"].firstMatch.exists else {failure("mark-in-table",safari);return}
        pause(5)
        shot("11-changed-page",safari)
        diary.activate()
        pause(3.0)
        shot("12-corrected",diary)
        XCTAssertTrue(label(diary,["Дневник обновлён"]).waitForExistence(timeout:12))
        print("TAKT_POPUP_READY",checkedPopup)
        print("TAKT_SAFARI_OK")
    }
}
