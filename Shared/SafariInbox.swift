// File-backed mailbox shared by the signed Safari extension and the foreground
// app. The extension cannot read the diary, enable collection or remove records.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

struct SafariInbox {
    enum Failure: Error { case unavailable, invalid }
    let directory: URL
    private var file: URL { directory.appendingPathComponent("TaktSafari-Pending-v1.json") }
    private let maxBytes = 1_500_000
    private let manager = FileManager.default
    init(root: URL) {
        directory = root.appendingPathComponent("TaktSafari", isDirectory: true)
    }
    #if os(iOS)
    static func shared() throws -> SafariInbox {
        guard let group = Bundle.main.object(forInfoDictionaryKey:"TaktAppGroup") as? String,
              let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
        else { throw Failure.unavailable }
        return SafariInbox(root: root)
    }
    #endif

    struct Fields: Codable {
        let subject, day: String
        let from, to, room, text, note: String?
        let value, weight, period: Int?
    }
    struct Change: Codable {
        let key, kind: String
        let row: Fields
        private func valid(_ text: String, _ length: Int, required: Bool = false) -> Bool {
            text.utf16.count <= length && (!required || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                && text.rangeOfCharacter(from:.controlCharacters) == nil
        }
        private func clock(_ value: String) -> Bool {
            value.range(of: #"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"#,options:.regularExpression) != nil
        }
        var allowed: Bool {
            guard SafariInbox.validDigest(key), valid(row.subject,72,required:true),
                  row.day.range(of:#"^20[0-9]{2}-[0-9]{2}-[0-9]{2}$"#,options:.regularExpression) != nil
            else { return false }
            let parts = row.day.split(separator:"-").compactMap { Int($0) }
            guard parts.count == 3, DateComponents(year:parts[0],month:parts[1],day:parts[2]).isValidDate(in: Calendar(identifier:.gregorian)) else { return false }
            let noTime = row.from == nil && row.to == nil && row.room == nil && row.period == nil
            let noGrade = row.value == nil && row.weight == nil && row.note == nil
            switch kind {
            case "lessons":
                guard noGrade, row.text == nil, valid(row.room ?? "",48) else { return false }
                if let period = row.period, !(1...15).contains(period) { return false }
                if row.from == nil && row.to == nil { return row.period != nil }
                guard let start = row.from, let end = row.to else { return false }
                return clock(start) && clock(end) && start < end
            case "tasks":
                return noTime && noGrade && valid(row.text ?? "",4000,required:true)
            case "grades":
                return noTime && row.text == nil && (1...5).contains(row.value ?? 0)
                    && (1...10).contains(row.weight ?? 0) && valid(row.note ?? "",500)
            default: return false
            }
        }
    }
    private static func validDigest(_ text: String) -> Bool {
        text.utf8.count == 64 && text.utf8.allSatisfy{ (48...57).contains($0) || (97...102).contains($0) }
    }
    private struct Page: Decodable {
        let learner, status: String
        let missed: Int
        let changes: [Change]
        var allowed: Bool {
            guard learner.isEmpty || SafariInbox.validDigest(learner), (0...999).contains(missed),
                  changes.count <= 420, Set(changes.map{ $0.kind + $0.key }).count == changes.count else { return false }
            switch status {
            case "ready": return !changes.isEmpty && changes.allSatisfy(\.allowed)
            case "unreadable", "multiple", "layout", "undated": return changes.isEmpty
            default: return false
            }
        }
    }
    private struct State: Codable {
        var ticket = UUID().uuidString
        var revision = UUID().uuidString
        var scope = ""
        var profile: String?
        var status = "waiting"
        var time: Int64 = 0
        var counts: [String:Int] = [:]
        var missed = 0
        var changes: [Change] = []
        var summary: [String:Any] {
            ["status":status, "pending":!changes.isEmpty, "received":time, "counts":counts, "missed":missed]
        }
    }
    // A single, short, cross-process critical section. No awaits, UI or
    // external operations under this lock. Atomic rename protects against kills.
    private func locked<T>(_ work: () throws -> T) throws -> T {
        try manager.createDirectory(at:directory,withIntermediateDirectories:true)
        #if os(iOS)
        var folder = directory
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        #endif
        let descriptor = open(directory.appendingPathComponent(".lock").path,O_CREAT | O_RDWR,0o600)
        guard descriptor >= 0 else { throw Failure.unavailable }
        defer { _ = close(descriptor) }
        guard flock(descriptor,LOCK_EX) == 0 else { throw Failure.unavailable }
        defer { _ = flock(descriptor,LOCK_UN) }
        return try work()
    }
    private func load() throws -> State? {
        guard manager.fileExists(atPath:file.path) else { return nil }
        let bytes = try Data(contentsOf:file)
        guard bytes.count <= maxBytes else { throw Failure.invalid }
        return try JSONDecoder().decode(State.self,from:bytes)
    }
    private func encode(_ state: State) throws -> Data {
        let data = try JSONEncoder().encode(state)
        guard data.count <= maxBytes else { throw Failure.invalid }
        return data
    }
    private func store(_ state: State) throws {
        let bytes = try encode(state)
        #if os(iOS)
        try bytes.write(to:file,options:[.atomic,.completeFileProtection])
        #else
        try bytes.write(to:file,options:.atomic)
        #endif
    }
    private static let off: [String:Any] = ["status":"off","pending":false]
    // Commands accepted exclusively from the unlocked containing app.
    func app(_ action: String, _ argument: String = "") throws -> [String:Any] {
        try locked {
            if action == "disable" {
                if manager.fileExists(atPath:file.path){ try manager.removeItem(at:file) }
                return Self.off
            }
            var maybe = try load()
            if action == "enable", maybe == nil {
                guard argument.isEmpty || argument == "single" || Self.validDigest(argument) else { throw Failure.invalid }
                var new = State()
                new.scope = argument
                try store(new)
                maybe = new
            }
            guard var state = maybe else { return Self.off }
            switch action {
            case "ack":
                // If a second page arrived during the private diary save,
                // preserve everything. Reconciliation on retry is idempotent.
                if argument == state.revision {
                    state.changes = []
                    state.revision = UUID().uuidString
                    try store(state)
                }
                return state.summary
            case "enable": return state.summary
            case "read":
                var output = state.summary
                if !state.changes.isEmpty {
                    output["revision"] = state.revision
                    output["scope"] = state.scope
                    output["changes"] = try JSONSerialization.jsonObject(with:JSONEncoder().encode(state.changes))
                }
                return output
            default: throw Failure.invalid
            }
        }
    }

    // Only the extension target calls this. Return public counts or a receipt,
    // never queued records, pupil fingerprints or Safari profile identifiers.
    func handle(_ input: [String:Any], profile: UUID?) throws -> [String:Any] {
        guard let action = input["action"] as? String else { throw Failure.invalid }
        if action == "summary" || action == "state" {
            return try locked {
                guard var state = try load() else { return Self.off }
                if action == "summary" { return state.summary }
                // A permitted top-level SGO tab has reached the extension.
                // This is a site permission check, never proof of a login.
                if state.status == "waiting" {
                    state.status = "connected"
                    try store(state)
                }
                return ["ticket":state.ticket]
            }
        }
        guard action == "push", let ticket = input["ticket"] as? String,
              let page = input["page"] as? [String:Any], JSONSerialization.isValidJSONObject(page) else { throw Failure.invalid }
        let data = try JSONSerialization.data(withJSONObject:page)
        guard data.count <= 360000 else { throw Failure.invalid }
        let incoming = try JSONDecoder().decode(Page.self,from:data)
        guard incoming.allowed else { throw Failure.invalid }
        return try locked {
            guard var state = try load(), state.ticket == ticket else { return Self.off }
            let source = profile?.uuidString ?? "default"
            let scope = incoming.learner.isEmpty ? "single" : incoming.learner
            if state.profile.map({$0 != source}) == true || (incoming.status == "ready" && !state.scope.isEmpty && state.scope != scope) {
                state.status = "mismatch"
            } else if incoming.status != "ready" {
                state.status = incoming.status
            } else {
                var copy = state
                copy.profile = source
                copy.scope = scope
                copy.status = "ready"
                copy.revision = UUID().uuidString
                let keys = Set(incoming.changes.map{ $0.kind + $0.key })
                copy.changes.removeAll{ keys.contains($0.kind + $0.key) }
                copy.changes += incoming.changes
                copy.counts = Dictionary(grouping:incoming.changes,by:{ $0.kind }).mapValues(\.count)
                copy.time = Int64(Date().timeIntervalSince1970 * 1000)
                copy.missed = incoming.missed
                if copy.changes.count <= 2000, (try? encode(copy)) != nil { state = copy }
                else { state.status = "full" }
            }
            try store(state)
            return ["accepted":state.status=="ready", "status":state.status]
        }
    }
}
