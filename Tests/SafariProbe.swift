// Called from the empty iOS Simulator only. Supplies synthetic normalized data.
// Does not open Safari or attempt to log in. The rest of the path is real.
#if targetEnvironment(simulator) && TAKT_SNAPSHOT
import Foundation

@objc(TaktSafariProbe)
final class TaktSafariProbe: NSObject {
    @objc(push:)
    static func push(_ corrected: Bool) -> Bool {
        do {
            let client = try SafariInbox.shared()
            let profile = UUID(uuidString:"45026274-D147-442D-BE03-E7AD733C15A1")
            let state = try client.handle(["action":"state"],profile:profile)
            guard let ticket=state["ticket"] as? String else { return false }
            let row:[String:Any]=["subject":"История","day":"2026-03-20","value":corrected ? 5 : 4,"weight":2,"note":"Тестовый пример"]
            let change:[String:Any]=["kind":"grades","key":String(repeating:"0",count:64),"row":row]
            let tomorrow=Calendar.current.date(byAdding:.day,value:1,to:Date()) ?? Date()
            var lesson:[String:Any]=["subject":"История","day":SchoolPlan.key(tomorrow),"period":2,"room":"212"]
            if corrected { lesson["from"]="09:10"; lesson["to"]="09:55" }
            let slot:[String:Any]=["kind":"lessons","key":String(repeating:corrected ? "2" : "1",count:64),"row":lesson]
            let page:[String:Any]=["learner":"", "changes":[change,slot],"status":"ready","missed":0]
            let response=try client.handle(["action":"push","ticket":ticket,"page":page],profile:profile)
            return response["accepted"] as? Bool == true
        } catch { return false }
    }
}
#endif
