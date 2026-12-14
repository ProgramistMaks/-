import Foundation

func roomName(_ value: String, capital: Bool = false) -> String {
    guard !value.isEmpty else { return "" }
    if value.range(of: #"^(?:[а-яa-z]{0,3}[- ]?)?\d{1,5}(?:[-/.]?\d{1,4})?[а-яa-z]?$"#,
                   options: [.regularExpression,.caseInsensitive]) != nil {
        return (capital ? "Каб. " : "каб. ") + value
    }
    return capital ? value.prefix(1).uppercased() + value.dropFirst() : value
}

/// A one-shot countdown. The application never sends a profile, teacher, grades
/// or assignment text to the Live Activity.
struct BellTicket: Codable, Hashable, Sendable {
    let title: String
    let label: String
    let room: String
    let following: String
    let accent: String
    let start: Date
    let end: Date
    let pause: Bool

    var interval: ClosedRange<Date> { start...max(start, end) }
    static func decode(_ text: String, at now: Date) -> BellTicket? {
        guard text.utf8.count <= 3500 else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        guard let item = try? decoder.decode(BellTicket.self, from: Data(text.utf8)),
              item.start <= now, now < item.end,
              item.end.timeIntervalSince(item.start) <= 3 * 3600,
              !item.title.isEmpty, item.title.count <= 72,
              !item.label.isEmpty, item.label.count <= 32,
              item.room.count <= 48, item.following.count <= 140,
              item.accent.count == 7, item.accent.first == "#",
              UInt32(item.accent.dropFirst(), radix: 16) != nil
        else { return nil }
        return item
    }
    var finishedLabel: String { pause ? "Перемена закончилась" : "Урок закончился" }
    struct ContentState: Codable, Hashable, Sendable {
        let finished: Bool
    }
}

#if os(iOS) && canImport(ActivityKit)
import ActivityKit
extension BellTicket: ActivityAttributes {}
#endif
