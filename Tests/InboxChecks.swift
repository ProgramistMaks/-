// Standalone executable for the shared native storage and WebKit fixtures.
// Compiled as a test tool only. Never included in either device binary.
import Foundation

@main
struct InboxChecks {
    typealias Object = [String:Any]
    static func main() throws {
        if CommandLine.arguments.count == 2 {
            let storage = SafariInbox(root:URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true))
            let input = try JSONSerialization.jsonObject(with:FileHandle.standardInput.readDataToEndOfFile()) as! Object
            let result: Object
            if let action=input["nativeApp"] as? String {
                result=try storage.app(action, input["argument"] as? String ?? "")
            } else {
                result=try storage.handle(input,profile:nil)
            }
            FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result))
            return
        }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at:root) }
        let box = SafariInbox(root:root)
        let profile = UUID()
        let scope = String(repeating:"d",count:64)
        let original: Object = ["subject":"Литература","day":"2026-12-14","value":4,"weight":2,"note":"За чтение"]
        let item: Object = ["key":String(repeating:"a",count:64),"kind":"grades","row":original]
        func ask(_ action:String) throws -> Object {
            try box.handle(["action":action],profile:profile)
        }
        func verify(_ value:Bool,_ why:String) { precondition(value,why) }
        func invalid(_ body:() throws -> Void){
            do { try body(); preconditionFailure("Accepted an invalid operation") } catch { }
        }
        try verify(ask("state")["ticket"] == nil,"Default opt out")
        invalid { _ = try ask("enable") }
        try verify(box.app("enable")["status"] as? String == "waiting","First run")
        let ticket = try ask("state")["ticket"] as! String
        try verify(ask("summary")["status"] as? String == "connected","Site permission indicator")
        @Sendable func push(_ rows:[Object], _ learner:String, _ source:UUID, _ grant:String) throws -> Object {
            let page:Object=["learner":learner,"changes":rows,"missed":0,"status":"ready"]
            return try box.handle(["action":"push","ticket":grant,"page":page], profile:source)
        }
        for bad in [ ["value":6], ["period":1], ["weight":11], ["day":"2026-02-29"], ["text":"unexpected"], ["subject":""] ] as [Object] {
            var damaged=item
            damaged["row"]=original.merging(bad){_,v in v}
            invalid {_ = try push([damaged],scope,profile,ticket)}
        }
        invalid {_ = try push([item,item],scope,profile,ticket)}
        try verify(box.app("read")["pending"] as? Bool == false,"Malformed page left data")
        let receipt = try push([item],scope,profile,ticket)
        verify(receipt["accepted"] as? Bool == true,"Valid diary page")
        try verify(ask("summary")["changes"] == nil && ask("summary")["scope"] == nil,"Popup privacy")
        let first = try box.app("read")
        let stale=first["revision"] as! String
        let now=try push([item],"",profile,ticket)
        verify(now["status"] as? String == "mismatch","Missing learner after identified one")
        try verify(push([item],scope,UUID(),ticket)["status"] as? String == "mismatch","Browser profile change")
        try verify(push([item],String(repeating:"a",count:64),profile,ticket)["status"] as? String == "mismatch","Student switch")
        let task:Object = ["kind":"tasks","key":String(repeating:"c",count:64),"row":["subject":"Физика","day":"2026-12-15","text":"Читать главу"]]
        let lesson:Object = ["kind":"lessons","key":String(repeating:"b",count:64),"row":["subject":"География","day":"2026-12-14","from":"08:15","to":"09:00","room":"320"]]
        var edited=item
        edited["row"]=original.merging(["value":5]){_,v in v}
        _ = try push([edited,task,lesson],scope,profile,ticket)
        try verify(box.app("ack",stale)["pending"] as? Bool == true,"Stale acknowledgment")
        let stored=try SafariInbox(root:root).app("read")
        let changes=stored["changes"] as! [Object]
        verify(changes.count == 3 && (changes[0]["row"] as! Object)["value"] as? Int == 5,"Latest grade")
        let revision=stored["revision"] as! String
        _ = try box.app("ack",revision)
        try verify(box.app("read")["changes"] == nil,"Cleared queue")
        let numbered: Object = ["kind":"lessons","key":String(repeating:"9",count:64),"row":["subject":"Физика","day":"2026-12-14","period":2]]
        try verify(push([numbered],scope,profile,ticket)["accepted"] as? Bool == true,"Numbered lesson")
        for invalidNumber in [-1,0,16] {
            var bad=numbered
            bad["row"]=["subject":"Физика","day":"2026-12-14","period":invalidNumber]
            invalid {_ = try push([bad],scope,profile,ticket)}
        }
        let clear = try box.app("read")["revision"] as! String
        _ = try box.app("ack",clear)
        // Concurrent submissions to the same group must not lose distinct items.
        DispatchQueue.concurrentPerform(iterations:24) { i in
            var unique=task
            unique["key"]=String(format:"%064x",i)
            let result = try? push([unique],scope,profile,ticket)
            precondition(result?["accepted"] as? Bool == true)
        }
        try verify((box.app("read")["changes"] as? [Object])?.count == 24,"Concurrent overwrite")
        _ = try box.app("disable")
        _ = try box.app("enable",scope)
        try verify(push([item],scope,profile,ticket)["accepted"] == nil,"Replay after disconnect")
        _ = try box.app("disable")
        try verify(box.app("read")["pending"] as? Bool == false,"Full local reset")
        try verify(FileManager.default.contentsOfDirectory(atPath:box.directory.path).allSatisfy{$0==".lock"},"No page retained")
        print("PASS · native Safari mailbox, account boundaries, 24 concurrent pages, cancellation and reset")
    }
}
