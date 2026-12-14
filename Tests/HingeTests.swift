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
        let app=XCUIApplication(bundleIdentifier: "__BUNDLE__")
        app.launchArguments += ["-TaktPositions"]
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 45))
        let close=app.buttons["Закрыть"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 60), "Editor is not accessible")
        settle("outside",app)
        let initial=app.windows.firstMatch.frame
        // Some simulator frameworks don't ship XCUIDevice.hinge yet. Exercise a
        // real device rotation there and report it distinctly from a display switch.
        guard device.responds(to: NSSelectorFromString("hinge")) else {
            print("TAKT_NO_HINGE: XCUIDevice.hinge unavailable in this XCTest runtime")
            defer { device.orientation = .portrait }
            device.orientation = .landscapeLeft
            settle("left",app)
            var rotated = app.windows.firstMatch.frame.width > app.windows.firstMatch.frame.height
            XCTAssertTrue(close.waitForExistence(timeout: 20))
            if !rotated {
                device.orientation = .landscapeRight
                settle("right",app)
                rotated = app.windows.firstMatch.frame.width > app.windows.firstMatch.frame.height
                XCTAssertTrue(close.waitForExistence(timeout: 20))
            }
            if rotated {
                print("TAKT_ROTATION_ONLY: landscape window actually observed")
            } else {
                print("TAKT_UNCHANGED_ORIENTATION: Duo window stayed in portrait despite device orientation commands")
            }
            device.orientation = .portrait
            settle("portrait",app)
            // Separately require a real scene-deactivation cycle and the same draft,
            // even if this CoreSimulator runtime did not rescale its outer window.
            // On multi-display CoreSimulator a Home command can reach a different
            // display. Activate a real second app on this disposable device instead.
            // No settings are read or changed. The in-app scene callback and the
            // same WebKit session must both be present in the subsequent report.
            let settings = XCUIApplication(bundleIdentifier:"com.apple.Preferences")
            settings.launch()
            XCTAssertTrue(settings.wait(for: .runningForeground, timeout: 45))
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 2.5))
            print("TAKT_OTHER_APP",settings.state.rawValue,"diary state",app.state.rawValue)
            app.activate()
            XCTAssertTrue(close.waitForExistence(timeout: 30))
            settle("resume",app)
            let final=app.windows.firstMatch.frame
            XCTAssertEqual(initial.width,final.width,accuracy: 2)
            XCTAssertEqual(initial.height,final.height,accuracy: 2)
            print("TAKT_RESUME: returned to original display")
            return
        }
        let hinge=try XCTUnwrap(device.value(forKey: "hinge") as? NSObject)
        guard hinge.responds(to: NSSelectorFromString("setAngle:")) else {
            return XCTFail("XCUIHinge.angle setter unavailable")
        }
        func position(_ angle: CGFloat) {
            hinge.setValue(NSNumber(value: Double(angle)), forKey: "angle")
            print("TAKT_HINGE", angle, hinge.value(forKey:"angle") as Any)
        }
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
