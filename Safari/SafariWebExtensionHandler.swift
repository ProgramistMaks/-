import Foundation
import SafariServices

@objc(SafariWebExtensionHandler)
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let response = NSExtensionItem()
        var receipt: [String:Any] = ["status":"unavailable"]
        if let item = context.inputItems.first as? NSExtensionItem,
           let request = item.userInfo?[SFExtensionMessageKey] as? [String:Any] {
            var profile: UUID?
            if #available(iOS 17.0, *) {
                profile = item.userInfo?[SFExtensionProfileKey] as? UUID
            }
            do {
                receipt = try SafariInbox.shared().handle(request,profile:profile)
            } catch {
                // An invalid or locked mailbox must never result in a partial page.
            }
        }
        response.userInfo = [SFExtensionMessageKey:receipt]
        context.completeRequest(returningItems:[response],completionHandler:nil)
    }
}
