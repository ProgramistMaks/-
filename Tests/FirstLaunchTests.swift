// A clean simulator app with no injected JS, test bridge or starting data.
import XCTest
import XCUIAutomation

final class FirstLaunchTests: XCTestCase {
    @MainActor
    func testFreshStandaloneDiary() throws {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "__BUNDLE__")
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 55))

        func shot(_ name: String) {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.65))
            let item = XCTAttachment(screenshot: app.screenshot())
            item.name = "Takt-" + name
            item.lifetime = .keepAlways
            add(item)
        }

        func find(_ title: String, includes: Bool = false) -> XCUIElement {
            // WKWebView exposes aria-pressed controls as switches on iOS.
            let isSwitch = ["Активные","По предметам","По датам"].contains(title)
            let item: XCUIElement
            if isSwitch {
                item = app.switches[title].firstMatch
            } else if includes {
                item = app.buttons.matching(NSPredicate(format: "label CONTAINS %@",title)).firstMatch
            } else {
                item = app.buttons[title].firstMatch
            }
            if !item.waitForExistence(timeout: 30) {
                shot("missing-button")
                print("TAKT_SCREEN", app.debugDescription.prefix(5800))
                XCTFail("Missing control " + title)
            }
            return item
        }

        func press(_ title: String, includes: Bool = false) {
            let button = find(title, includes: includes)
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.45))
            print("TAKT_TAP",title,button.frame)
            button.tap()
        }

        let onboard = find("Настроить дневник")
        let until = Date(timeIntervalSinceNow: 30)
        while !onboard.isHittable && Date() < until {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.3))
        }
        XCTAssertTrue(onboard.isHittable)
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 1.1))
        shot("1-onboarding")
        press("Моя школа", includes: true)
        _ = find("Войти через Госуслуги")
        shot("2-region")
        // Stop at the public-service button. Never open or sign into a real account.
        press("Перенести день", includes: true)
        _ = find("Снимки дневника", includes: true)
        _ = find("Из буфера", includes: true)
        _ = find("Открыть таблицу", includes: true)
        shot("3-import")
        press("Закрыть")
        press("Настроить дневник")
        press("Готово")
        _ = find("Изменить стену")
        shot("4-wall")
        press("ДЗ")
        _ = find("Активные")
        press("Добавить задание")
        _ = find("К следующему уроку")
        shot("5-editor")
        let device = XCUIDevice.shared
        let portrait = app.windows.firstMatch.frame
        device.orientation = .landscapeLeft
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 3.2))
        let changed = app.windows.firstMatch.frame
        print("TAKT_PRO_WINDOW",portrait,"after orientation command",changed)
        _ = find("Закрыть")
        shot("5-editor-after-orientation")
        device.orientation = .portrait
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 2.4))
        _ = find("К следующему уроку")
        press("Закрыть")
        press("Уроки")
        _ = find("Перенести расписание")
        press("Оценки")
        _ = find("По предметам")
        press("По датам")
        let selected = find("По датам")
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.6))
        XCTAssertEqual(String(describing: selected.value ?? ""),"1")
        shot("6-grades")
        app.terminate()
        app.launch()
        _ = find("Изменить стену")
        XCTAssertFalse(app.buttons["Настроить дневник"].firstMatch.exists)
        XCTAssertEqual(app.state, .runningForeground)
        shot("7-restart")
        print("TAKT_CLEAN_LAUNCH_OK")
    }
}
