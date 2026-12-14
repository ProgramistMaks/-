import Foundation

@objc(TaktSafariBridge)
final class TaktSafariBridge: NSObject {
    @objc(process:with:)
    static func process(_ command: String, with argument: String) -> String? {
        do {
            let value = try SafariInbox.shared().app(command,argument)
            return String(data:try JSONSerialization.data(withJSONObject:value),encoding:.utf8)
        } catch { return nil }
    }
}
