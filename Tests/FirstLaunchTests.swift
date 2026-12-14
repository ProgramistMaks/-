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
            let isSwitch = ["Активные","По предметам","По датам","Буфер"].contains(title)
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
        _ = find("Открыть «Мою школу»")
        shot("2-region")
        // A public HTTPS handoff on a blank simulator. Never interact with
        // another app, submit an account, access its page or read the clipboard.
        press("Буфер")
        XCTAssertEqual(String(describing: find("Буфер").value ?? ""),"1")
        press("Открыть «Мою школу»")
        let leaveDeadline=Date(timeIntervalSinceNow: 35)
        while app.state == .runningForeground && Date() < leaveDeadline {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.25))
        }
        XCTAssertNotEqual(app.state,.runningForeground)
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 1.5))
        print("TAKT_LEFT_FOR_SCHOOL",app.state.rawValue)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground,timeout: 30))
        XCTAssertTrue(app.staticTexts["Из «Моей школы»"].firstMatch.waitForExistence(timeout: 35))
        shot("2b-return")
        press("Отмена")
        print("TAKT_RETURN_OPENED_PASTE")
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

        // The user can return after the OS has reclaimed the app. In this
        // disposable simulator the only new photo is Docs/Physics.png.
        press("Добавить")
        press("Открыть «Мою школу»",includes:true)
        _ = find("Открыть в окне Safari")
        press("Открыть «Мою школу»")
        let leaveAgain = Date(timeIntervalSinceNow: 35)
        while app.state == .runningForeground && Date() < leaveAgain {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.25))
        }
        XCTAssertNotEqual(app.state,.runningForeground)
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 1.5))
        app.terminate()
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 45))
        let photos = app.descendants(matching: .any).matching(NSPredicate(
            format: "label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@",
            "Photo,","Фото,","Фотография,"))
        let datePhotos = app.descendants(matching: .any).matching(NSPredicate(
            format: "(label CONTAINS[c] %@ OR label CONTAINS[c] %@) AND (label CONTAINS[c] %@ OR label CONTAINS[c] %@)",
            "Today","Сегодня","Photo","Фото"))
        let cells = app.collectionViews.cells
        let photoDeadline = Date(timeIntervalSinceNow: 38)
        while !cells.firstMatch.exists && !photos.firstMatch.exists && !datePhotos.firstMatch.exists && Date()<photoDeadline {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.5))
        }
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 2))
        shot("8-choose-photo")
        // The UI can be either a collection view or a SwiftUI photo grid.
        let visible = (datePhotos.allElementsBoundByIndex + photos.allElementsBoundByIndex +
            cells.allElementsBoundByIndex).filter {
            let frame = $0.frame
            return frame.width > 50 && frame.width <= 205 && frame.height > 55 &&
                frame.height <= 210 && $0.isHittable
        }
        guard let tile = visible.first else {
            print("TAKT_PICKER",app.debugDescription.prefix(10240))
            XCTFail("Could not locate the new fixture in the system photo picker")
            return
        }
        print("TAKT_RETURN_OPENED_PHOTOS",tile.label,tile.frame)
        tile.tap()
        let accept = app.buttons.matching(NSPredicate(format:
            "label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@ OR identifier == %@",
            "Add","Добавить","Готово","Done","Add")).firstMatch
        guard accept.waitForExistence(timeout: 10) else {
            shot("8b-selected")
            print("TAKT_PICKER",app.debugDescription.prefix(10240))
            XCTFail("Missing Add in the photo picker")
            return
        }
        accept.tap()
        let confirm = app.buttons.matching(NSPredicate(format:"label CONTAINS %@", "Сохранить · 2 из 2")).firstMatch
        guard confirm.waitForExistence(timeout: 55) else {
            shot("9-recognition-result")
            print("TAKT_REVIEW",app.debugDescription.prefix(8200))
            XCTFail("No two-row review from the native photo picker")
            return
        }
        shot("9-photo-review")
        confirm.tap()
        _ = find("Добавить урок")
        shot("10-saved-photo")
        app.terminate()
        app.launch()
        _ = find("Изменить стену")
        press("ДЗ")
        _ = find("Повторить главу",includes:true)
        shot("11-homework")
        print("TAKT_PHOTO_RELAUNCH_OK")

    }
}
