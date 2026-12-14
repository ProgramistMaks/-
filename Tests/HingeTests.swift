// A UI test for the disposable Duo simulator. Never linked into the installed app.
import XCTest
import XCUIAutomation

final class HingeTests: XCTestCase {
    @MainActor
    private func settle(_ label: String, _ app: XCUIApplication) {
        let start=Date()
        var last=CGRect.zero
        var stable=0
        repeat {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.35))
            let rect=app.windows.firstMatch.frame
            stable = rect == last && !rect.isEmpty ? stable + 1 : 0
            last=rect
        } while (stable<4 || Date().timeIntervalSince(start)<2.8) && Date().timeIntervalSince(start)<20
        print("TAKT_WINDOW", label, last, "state", app.state.rawValue)
        let attachment=XCTAttachment(screenshot: app.screenshot())
        attachment.name="Takt-"+label
        attachment.lifetime = .keepAlways
        add(attachment)
        XCTAssertEqual(app.state, .runningForeground)
        XCTAssertGreaterThan(last.width, 240)
        XCTAssertGreaterThan(last.height, 240)
    }

    @MainActor
    func testEditorWhileSwitchingDisplays() throws {
        continueAfterFailure = false
        let device=XCUIDevice.shared
        // The published Objective-C properties are not exposed by every Swift overlay.
        // Look up only the two documented XCUIAutomation properties in this test host.
        guard device.responds(to: NSSelectorFromString("hinge")) else {
            return XCTFail("This XCTest runtime lacks the documented XCUIDevice.hinge")
        }
        let hinge=try XCTUnwrap(device.value(forKey: "hinge") as? NSObject)
        guard hinge.responds(to: NSSelectorFromString("setAngle:")) else {
            return XCTFail("XCUIHinge.angle setter unavailable")
        }
        func position(_ angle: CGFloat) {
            hinge.setValue(NSNumber(value: Double(angle)), forKey: "angle")
            print("TAKT_HINGE", angle, hinge.value(forKey:"angle") as Any)
        }
        let app=XCUIApplication(bundleIdentifier: "__BUNDLE__")
        app.launchArguments += ["-TaktPositions"]
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 45))
        let close=app.buttons["Закрыть"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 60), "Editor is not accessible")
        settle("outside",app)
        let initial=app.windows.firstMatch.frame
        defer { position(0) }
        position(.pi)
        settle("inside",app)
        let inner=app.windows.firstMatch.frame
        XCTAssertGreaterThan(inner.width*inner.height,initial.width*initial.height*1.25)
        XCTAssertTrue(close.waitForExistence(timeout: 20))
        position(.pi*130/180)
        settle("book",app)
        XCTAssertTrue(close.waitForExistence(timeout: 20))
        position(.pi)
        settle("flat",app)
        position(0)
        settle("returned",app)
        XCTAssertTrue(close.waitForExistence(timeout: 20))
        let final=app.windows.firstMatch.frame
        XCTAssertEqual(initial.width*initial.height,final.width*final.height,accuracy: 5)
    }
}
