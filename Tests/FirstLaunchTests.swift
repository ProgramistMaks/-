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
            let item = includes
                ? app.buttons.matching(NSPredicate(format: "label CONTAINS %@",title)).firstMatch
                : app.buttons[title].firstMatch
            if !item.waitForExistence(timeout: 30) {
                shot("missing-button")
                print("TAKT_SCREEN", app.debugDescription.prefix(5800))
                XCTFail("Missing button " + title)
            }
            return item
        }

        func press(_ title: String, includes: Bool = false) {
            let button = find(title, includes: includes)
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.45))
            print("TAKT_TAP",title,button.frame)
            button.tap()
        }

        _ = find("Настроить дневник")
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
        press("Закрыть")
        press("Уроки")
        _ = find("Перенести расписание")
        press("Оценки")
        _ = find("По предметам")
        press("По датам")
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
