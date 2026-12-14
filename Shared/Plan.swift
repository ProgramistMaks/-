import Foundation

/// A privacy-minimal schedule projection. No profile, avatar, notes, or grades.
struct SchoolPlan: Codable, Equatable, Sendable {
    struct Lesson: Codable, Equatable, Sendable {
        let subject: String
        let from: String
        let to: String
        let room: String
        var period: Int? = nil
        var timeLabel: String { period.map { "№ \($0)" } ?? from }
        var shortTitle: String {
            switch subject.lowercased() {
            case "английский язык": return "Английский"
            case "русский язык": return "Русский"
            case "физическая культура", "физкультура": return "Физ-ра"
            case "обществознание": return "Общество"
            case "окружающий мир": return "Окр. мир"
            default: return subject
            }
        }
        var detail: String {
            room.isEmpty ? "\(from) – \(to)" : "\(from) – \(to)  ·  \(roomName(room))"
        }
    }
    struct Day: Codable, Equatable, Sendable {
        let date: String
        let lessons: [Lesson]
    }
    struct Workload: Equatable, Sendable {
        let date: String
        let label: String
        let count: Int
    }
    struct Assignment: Codable, Equatable, Sendable {
        let day: String
        let subject: String
        let star: Bool
    }
    let accent: String
    let days: [Day]
    let tasks: [Assignment]?
    var totalTasks: Int? = nil
    static let empty = SchoolPlan(accent: "#c9b9ff", days: [], tasks: nil)
    static var schoolCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .autoupdatingCurrent
        return calendar
    }
    static func key(_ date: Date, calendar: Calendar = schoolCalendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
    static func clock(_ value: String, on date: Date, calendar: Calendar) -> Date? {
        let parts = value.split(separator: ":")
        guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]),
              (0...23).contains(h), (0...59).contains(m) else { return nil }
        return calendar.date(bySettingHour: h, minute: m, second: 0, of: date)
    }
    /// Recompute only at meaningful boundaries. The system drives the live countdown.
    func dates(from now: Date, calendar: Calendar = schoolCalendar) -> [Date] {
        let start = calendar.startOfDay(for: now)
        var entries: Set<Date> = [now]
        for offset in 0...2 {
            guard let date = calendar.date(byAdding: .day, value: offset, to: start) else { continue }
            if date > now { entries.insert(date) }
            let key = Self.key(date, calendar: calendar)
            for lesson in days.first(where: { $0.date == key })?.lessons ?? [] {
                for clock in [lesson.from, lesson.to] {
                    if let boundary = Self.clock(clock, on: date, calendar: calendar), boundary > now {
                        entries.insert(boundary)
                    }
                }
            }
        }
        return Array(entries.sorted().prefix(72))
    }
    struct Status: Equatable, Sendable {
        enum Phase: Sendable { case disabled, stale, free, before, lesson, pause, done, untimed }
        let phase: Phase
        let date: Date
        let day: Day?
        let agenda: Day?
        let index: Int?
        let active: Lesson?
        let next: Lesson?
        let nextDay: String?
        let start: Date?
        let end: Date?
        let assignments: [Assignment]?
        let assignmentCount: Int
        let week: [Workload]
        let today: String
        let tomorrow: String
        var label: String {
            switch phase {
            case .disabled: return "Такт"
            case .stale: return "Расписание"
            case .free: return "Свободный день"
            case .before: return "До уроков"
            case .lesson: return "Урок \((index ?? 0) + 1) из \(day?.lessons.count ?? 0)"
            case .pause: return "Перемена"
            case .done: return "Уроки окончены"
            case .untimed: return "Без времени"
            }
        }
        var title: String {
            switch phase {
            case .disabled: return "Открой Такт"
            case .stale: return "Обнови расписание"
            case .free, .untimed: return next?.shortTitle ?? "Нет уроков"
            case .done: return next?.shortTitle ?? "На сегодня всё"
            default: return active?.shortTitle ?? "Такт"
            }
        }
        var nextLabel: String {
            guard let key = nextDay else { return "" }
            if key == today { return "Дальше" }
            if key == tomorrow { return "Завтра" }
            return Self.numericDate(key)
        }
        static func numericDate(_ key: String) -> String {
            guard key.count == 10 else { return "" }
            return String(key.suffix(2)) + "." + String(key.dropLast(3).suffix(2))
        }
        var subtitle: String {
            if let active { return active.detail }
            if let next, let number=next.period {
                let tag = phase == .untimed ? "Урок № \(number)" : "\(nextLabel) · урок № \(number)"
                return tag + (next.room.isEmpty ? "" : " · \(roomName(next.room))")
            }
            if let next { return "\(nextLabel) в \(next.from)" + (next.room.isEmpty ? "" : " · \(roomName(next.room))") }
            switch phase {
            case .disabled: return "Включи виджет в настройках"
            case .stale: return "Открой приложение"
            default: return "Смотреть расписание"
            }
        }
        var following: String? {
            guard let next, phase == .lesson else { return nil }
            return "\(nextLabel) · \(next.shortTitle)" + (next.room.isEmpty ? "" : "  \(next.room)")
        }
        var shortNext: String? {
            guard phase == .lesson, nextDay == today, let next else { return nil }
            return next.shortTitle + (next.room.isEmpty ? "" : " · " + next.room)
        }
        var agendaLabel: String? {
            guard let agenda, agenda.date != today else { return nil }
            return "\(nextLabel) · \(agenda.lessons.count)"
        }
        var route: String { agendaLabel == nil ? "lessons" : "next" }
        var visibleIndices: [Int] {
            let count = agenda?.lessons.count ?? 0
            if agendaLabel != nil { return Array(0..<min(6, count)) }
            let first = phase == .untimed && agenda?.lessons.first?.period != nil ? 0 : min(max((index ?? count)-2, 0), max(0, count-7))
            return Array(first..<min(first+7, count))
        }
        func due(_ item: Assignment) -> String {
            if item.day < today { return "Просрочено" }
            if item.day == today { return "Сегодня" }
            if item.day == tomorrow { return "Завтра" }
            return Self.numericDate(item.day)
        }
    }
    func status(at now: Date, calendar: Calendar = schoolCalendar) -> Status {
        let today = Self.key(now, calendar: calendar)
        let tomorrow = Self.key(calendar.date(byAdding: .day, value: 1, to: now) ?? now, calendar: calendar)
        let day = days.first(where: { $0.date == today })
        let list = day?.lessons ?? []
        let laterDay = day == nil ? nil : days.first(where: { $0.date > today && !$0.lessons.isEmpty })
        var index: Int?, current: Lesson?, begin: Date?, stop: Date?
        var next = laterDay?.lessons.first
        var nextDay = laterDay?.date
        var phase: Status.Phase = days.isEmpty ? .disabled : (day == nil ? .stale : list.isEmpty ? .free : .done)
        for (i, lesson) in list.enumerated() {
            guard lesson.period == nil, let from = Self.clock(lesson.from, on: now, calendar: calendar),
                  let to = Self.clock(lesson.to, on: now, calendar: calendar),
                  from < to, to > now else { continue }
            index = i
            current = lesson
            if from <= now {
                phase = .lesson
                begin = from
                stop = to
                if list.indices.contains(i+1), list[i+1].period == nil {
                    next = list[i+1]
                    nextDay = today
                }
            } else {
                phase = i > 0 ? .pause : .before
                begin = i > 0 ? Self.clock(list[i-1].to, on: now, calendar: calendar) : calendar.startOfDay(for: now)
                stop = from
                next = lesson
                nextDay = today
            }
            break
        }
        if current == nil, let untimed = list.first(where: { $0.period != nil }) {
            phase = .untimed
            next = untimed
            nextDay = today
        }
        let weekday = calendar.component(.weekday, from: now)
        let labels = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]
        let loads = days.drop(while: { $0.date < today }).prefix(7).enumerated().map { index, item in
            Workload(date: item.date, label: labels[(weekday - 1 + index) % 7], count: item.lessons.count)
        }
        let agenda = current == nil && phase != .untimed ? (laterDay ?? day) : day
        let count = day == nil || tasks == nil ? 0 : (totalTasks ?? tasks?.count ?? 0)
        return Status(phase: phase, date: now, day: day, agenda: agenda, index: index, active: current, next: next,
                      nextDay: nextDay, start: begin, end: stop, assignments: day == nil ? nil : tasks,
                      assignmentCount: count, week: day == nil ? [] : loads, today: today, tomorrow: tomorrow)
    }
}
