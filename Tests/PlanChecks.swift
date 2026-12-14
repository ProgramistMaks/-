import Foundation
private struct Matrix: Decodable {
    let schedule: SchoolPlan
    let cases: [Probe]
    struct Probe: Decodable {
        let offset: Int
        let status, title, room, agenda, shortNext: String
        let number, seconds, total: Int
        let rows: [String]
        let week: [Int]
    }
    func verify(from start: Date, using calendar: Calendar) {
        precondition(cases.count >= 1000)
        for probe in cases {
            let at = start.addingTimeInterval(Double(probe.offset))
            let status = schedule.status(at: at, calendar: calendar)
            let titles = status.visibleIndices.compactMap { status.agenda?.lessons[$0].shortTitle }
            let seconds = Int((status.end ?? at).timeIntervalSince(at))
            precondition(status.label == probe.status && status.title == probe.title, "Status at \(at)")
            precondition((status.active?.room ?? "") == probe.room && (status.index ?? -1) + 1 == probe.number, "Focus at \(at)")
            precondition(seconds == probe.seconds && (status.shortNext ?? "") == probe.shortNext, "Timer at \(at)")
            precondition((status.agendaLabel ?? "") == probe.agenda && titles == probe.rows, "Agenda at \(at)")
            precondition(status.week.map(\.count) == probe.week && status.assignmentCount == probe.total, "Totals at \(at)")
        }
        print("PASS · JS and Swift agree at \(cases.count) schedule boundaries and sample times")
    }
}
@main struct PlanChecks {
    static func main() throws {
        precondition(roomName("Б-12") == "каб. Б-12")
        precondition(roomName("314", capital: true) == "Каб. 314")
        precondition(roomName("спортзал", capital: true) == "Спортзал")
        precondition(roomName("актовый зал") == "актовый зал")
        precondition(roomName("") == "")
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Moscow")!
        let f = ISO8601DateFormatter()
        func at(_ h: String) -> Date { f.date(from: "2026-12-10T\(h):00+03:00")! }
        let intro = SchoolPlan.Lesson(subject: "Алгебра", from: "08:30", to: "09:15", room: "101")
        let lab = SchoolPlan.Lesson(subject: "Физика", from: "09:25", to: "10:10", room: "202")
        let numbered = SchoolPlan.Lesson(subject: "История", from: "", to: "", room: "12", period: 2)
        let noBells = SchoolPlan(accent: "#c9b9ff", days: [.init(date: "2026-12-10", lessons: [numbered])], tasks: nil)
        let view = noBells.status(at: at("10:45"), calendar: calendar)
        precondition(view.label == "Без времени" && view.title == "История" && view.subtitle.contains("Урок № 2"))
        precondition(view.agenda?.lessons.first?.timeLabel == "№ 2" && view.active == nil && view.end == nil && view.index == nil)
        let t = SchoolPlan.Assignment(day: "2026-12-11", subject: "История", star: true)
        let plan = SchoolPlan(accent: "#c9b9ff", days: [.init(date: "2026-12-10", lessons: [intro, lab]),
            .init(date: "2026-12-11", lessons: [intro]), .init(date: "2026-12-12", lessons: [])], tasks: [t])
        func get(_ h: String) -> SchoolPlan.Status { plan.status(at: at(h), calendar: calendar) }
        precondition(get("08:31").shortNext == "Физика · 202")
        precondition(get("09:16").shortNext == nil && get("09:26").shortNext == nil)
        precondition(get("08:31").week.map(\.label) == ["Чт", "Пт", "Сб"])
        precondition(get("08:31").week.map(\.count) == [2,1,0])
        precondition(get("00:01").phase == .before)
        precondition(get("08:30").phase == .lesson && get("08:30").active == intro)
        precondition(get("09:14").next == lab && get("09:14").end == at("09:15"))
        precondition(get("09:15").phase == .pause && get("09:15").active == lab)
        precondition(get("09:25").phase == .lesson && get("09:25").nextLabel == "Завтра")
        precondition(get("10:10").phase == .done && get("10:10").next == intro)
        precondition(get("23:55").due(t) == "Завтра")
        precondition(get("10:10").visibleIndices == [0])
        precondition(get("10:10").agendaLabel == "Завтра · 1" && get("10:10").route == "next")
        precondition(get("08:50").route == "lessons" && get("08:50").visibleIndices == [0,1])
        precondition(get("10:10").assignmentCount == 1)
        let beforeStart = plan.status(at: at("10:00").addingTimeInterval(-86400), calendar: calendar)
        precondition(beforeStart.phase == .stale && beforeStart.next == nil && beforeStart.agenda == nil)
        var more = plan
        more.totalTasks = 1453
        precondition(more.status(at: at("08:35"), calendar: calendar).assignmentCount == 1453)
        precondition(SchoolPlan.empty.status(at: at("05:10")).phase == .disabled)
        precondition(plan.status(at: at("09:00").addingTimeInterval(2*86400),calendar:calendar).phase == .free)
        precondition(plan.status(at: at("09:00").addingTimeInterval(3*86400),calendar:calendar).phase == .stale)
        let timeline = plan.dates(from: at("08:35"), calendar: calendar)
        precondition(timeline.first == at("08:35") && timeline[1] == at("09:15"))
        precondition(timeline.contains(at("10:10")) && timeline == Array(Set(timeline)).sorted())
        let restored = try JSONDecoder().decode(SchoolPlan.self, from: JSONEncoder().encode(plan))
        precondition(plan == restored)
        if CommandLine.arguments.count > 1 {
            let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
            let projection = try JSONDecoder().decode(SchoolPlan.self, from: data)
            precondition(projection.days.count == 35 && projection.tasks?.first?.subject == "История")
            precondition(projection.status(at: at("08:35"), calendar:calendar).active?.subject == "Алгебра")
        }
        let ticket = BellTicket(title: "Физика", label: "Урок 2 из 2", room: "202", following: "", accent: "#c9b9ff", start: at("09:25"), end: at("10:10"), pause: false)
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        let serialized = String(decoding: try encoder.encode(ticket), as: UTF8.self)
        precondition(BellTicket.decode(serialized, at: at("09:25")) == ticket)
        precondition(BellTicket.decode(serialized, at: at("09:24")) == nil)
        precondition(BellTicket.decode(serialized, at: at("10:10")) == nil)
        precondition(BellTicket.decode("null", at: at("09:33")) == nil)
        precondition(BellTicket.decode(serialized.replacingOccurrences(of: "#c9b9ff", with: "#0123zz"), at: at("09:40")) == nil)
        if CommandLine.arguments.count > 1 {
            let url = URL(fileURLWithPath: CommandLine.arguments[1]).deletingLastPathComponent().appendingPathComponent("bell.json")
            let text = try String(contentsOf: url, encoding: .utf8)
            let matrixURL = url.deletingLastPathComponent().appendingPathComponent("transition-fixture.json")
            let matrix = try JSONDecoder().decode(Matrix.self, from: Data(contentsOf: matrixURL))
            matrix.verify(from: at("00:00"), using: calendar)
            let live = BellTicket.decode(text, at: at("08:35"))
            precondition(live?.title == "Химия" && live?.room == "206")
            precondition(live?.end == at("09:15") && live?.following == "История · 207")
        }
        print("PASS · Widget schedule, phases, privacy, date changes, projection, bell interval")
    }
}
