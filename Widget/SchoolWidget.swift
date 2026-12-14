import Foundation
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: SchoolPlan.Status
    let accent: String
    init(_ date: Date, plan: SchoolPlan) {
        self.date = date
        snapshot = plan.status(at: date)
        accent = plan.accent
    }
}

struct Provider: TimelineProvider {
    func read() -> SchoolPlan? {
        guard let id = Bundle.main.object(forInfoDictionaryKey: "TaktAppGroup") as? String,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id),
              let data = try? Data(contentsOf: container.appendingPathComponent("Schedule.json")),
              let plan = try? JSONDecoder().decode(SchoolPlan.self, from: data) else { return nil }
        return plan
    }
    func placeholder(in context: Context) -> Entry { Entry(.now, plan: .empty) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(.now, plan: read() ?? .empty))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let today = Date()
        guard let plan = read() else {
            // The shared file can be unavailable until the first unlock.
            completion(Timeline(entries: [Entry(today, plan: .empty)], policy: .after(today.addingTimeInterval(1800))))
            return
        }
        let entries = plan.dates(from: today).map { Entry($0, plan: plan) }
        let policy: TimelineReloadPolicy = plan.days.isEmpty ? .never : .atEnd
        completion(Timeline(entries: entries, policy: policy))
    }
}

struct TaktDots: View {
    let accent: Color
    var body: some View {
        Canvas { context, box in
            let cell = min(box.width, box.height) / 5
            for y in 0..<5 {
                for x in 0..<5 {
                    let lit = (y == 0 || x == 2)
                    let r = cell * (lit ? 0.41 : 0.16)
                    let area = CGRect(x: (CGFloat(x)+0.5)*cell-r, y: (CGFloat(y)+0.5)*cell-r, width: 2*r, height: 2*r)
                    context.fill(Path(ellipseIn: area), with: .color(accent.opacity(lit ? 1 : 0.4)))
                }
            }
        }
        .frame(width: 16, height: 16)
        .accessibilityHidden(true)
        .widgetAccentable()
    }
}

struct DiaryView: View {
    #if TAKT_SNAPSHOT && targetEnvironment(simulator)
    let family: WidgetFamily
    init(family: WidgetFamily = .systemSmall, entry: Entry) { self.family = family; self.entry = entry }
    #else
    @Environment(\.widgetFamily) private var family
    #endif
    @Environment(\.widgetRenderingMode) private var rendering
    let entry: Entry
    private var data: SchoolPlan.Status { entry.snapshot }
    private var accent: Color {
        guard rendering == .fullColor else { return .primary }
        let rgb = UInt32(entry.accent.dropFirst(), radix: 16) ?? 0xc9b9ff
        return Color(red: Double(rgb >> 16 & 255) / 255,
                     green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
    private var ink: Color { rendering == .fullColor ? .white : .primary }
    private var soft: Color { ink.opacity(0.69) }
    private var span: ClosedRange<Date>? {
        guard let first = data.start, let end = data.end, first < end else { return nil }
        #if TAKT_SNAPSHOT && targetEnvironment(simulator)
        // The schedule fixture represents a chosen local time. Rebase both ends by
        // the same amount so the native, wall-clock-driven views keep that interval.
        let shift = Date().timeIntervalSince(entry.date)
        return first.addingTimeInterval(shift)...end.addingTimeInterval(shift)
        #else
        return first...end
        #endif
    }
    @ViewBuilder private func timer(size: CGFloat) -> some View {
        if let span {
            Text(timerInterval: span, countsDown: true, showsHours: true)
                .font(.system(size: size, weight: .semibold, design: .rounded)).monospacedDigit()
                .multilineTextAlignment(.leading).minimumScaleFactor(0.67)
                .foregroundStyle(accent).lineLimit(1).widgetAccentable()
        }
    }
    private var header: some View {
        HStack(spacing: 5) {
            TaktDots(accent: accent)
            Text(data.label.uppercased()).font(.system(size: 10, weight: .bold)).tracking(0.6)
                .foregroundStyle(accent).widgetAccentable().lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 0)
        }
    }
    private func mainInfo(small: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            header
            Spacer(minLength: 2)
            Text(data.title).font(.system(size: small ? 20 : 21, weight: .bold, design: .rounded))
                .lineLimit(family == .systemMedium && data.shortNext != nil ? 1 : 2).minimumScaleFactor(0.67).foregroundStyle(ink)
            Text(data.subtitle).font(.system(size: 11, weight: .medium))
                .foregroundStyle(soft).lineLimit(2).minimumScaleFactor(0.78)
            Spacer(minLength: 3)
            if let span {
                timer(size: small ? 23 : 21)
                ProgressView(timerInterval: span, countsDown: false) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .progressViewStyle(.linear).tint(accent).widgetAccentable()
                if family == .systemMedium, let next = data.shortNext {
                    Label(next, systemImage: "arrow.turn.down.right")
                        .font(.system(size: 11, weight: .semibold)).foregroundStyle(accent)
                        .lineLimit(1).minimumScaleFactor(0.75)
                }
            } else if let tasks = data.assignments, !tasks.isEmpty {
                Label("ДЗ · \(data.assignmentCount)", systemImage: "checklist")
                    .font(.caption.bold()).lineLimit(1).foregroundStyle(accent).widgetAccentable()
            } else {
                Image(systemName: data.phase == .done ? "checkmark.circle.fill" : "calendar")
                    .foregroundStyle(accent).widgetAccentable().accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
    @ViewBuilder private var agenda: some View {
        if let day = data.agenda, !day.lessons.isEmpty {
            VStack(spacing: 2) {
                if let hint = data.agendaLabel {
                    Text(hint.uppercased())
                        .font(.system(size: 10, weight: .bold)).tracking(0.5).foregroundStyle(accent)
                        .frame(maxWidth: .infinity, alignment: .leading).widgetAccentable()
                }
                ForEach(data.visibleIndices, id: \.self) { i in
                    let row = day.lessons[i]
                    let lit = i == data.index
                    HStack(spacing: 5) {
                        Circle().fill(lit ? accent : soft.opacity(0.4)).frame(width: 5, height: 5)
                        Text(row.shortTitle).font(.system(size: 11.5, weight: lit ? .bold : .medium))
                            .lineLimit(1).minimumScaleFactor(0.75)
                        Spacer(minLength: 3)
                        Text(row.timeLabel).font(.system(size: 10, weight: .medium)).monospacedDigit()
                            .lineLimit(1).fixedSize()
                    }
                    .foregroundStyle(lit ? accent : ink.opacity(row.period == nil && day.date == data.today && i < (data.index ?? day.lessons.count) ? 0.53 : 0.87))
                    .widgetAccentable(lit)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: data.phase == .free ? "moon.stars.fill" : "calendar")
                    .font(.title2).foregroundStyle(accent).widgetAccentable()
                Text(data.phase == .free ? "Сегодня без уроков" : "Твоё расписание")
                    .font(.subheadline.bold()).foregroundStyle(ink)
                if let room = data.next?.room, !room.isEmpty {
                    Text(roomName(room, capital: true)).font(.caption).foregroundStyle(soft)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
    private var medium: some View {
        HStack(spacing: 12) {
            mainInfo(small: false)
            Rectangle().fill(ink.opacity(0.13)).frame(width: 1).padding(.vertical, 3)
            agenda.frame(maxWidth: .infinity)
        }
    }
    private var workload: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(data.week.count == 7 ? "Уроки · ближайшие 7 дней" : "Уроки · ближайшие дни")
                    .font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
                    .foregroundStyle(ink)
                Spacer(minLength: 3)
                Text(String(data.week.reduce(0) { $0 + $1.count }))
                    .font(.callout.bold()).foregroundStyle(accent).widgetAccentable()
            }
            HStack(alignment: .bottom, spacing: 5) {
                ForEach(data.week, id: \.date) { item in
                    let selected = item.date == data.today
                    let color = selected ? accent : ink
                    VStack(spacing: 2) {
                        Text(String(item.count))
                            .font(.system(size: 12,weight: .bold, design: .rounded)).monospacedDigit()
                            .foregroundStyle(selected ? accent : item.count == 0 ? ink.opacity(0.38) : ink)
                            .padding(.bottom, 3)
                        ForEach(0..<8, id: \.self) { i in
                            Circle().fill(i < 8 - item.count ? ink.opacity(0.12) : color)
                                .frame(width: 5, height: 5)
                        }
                        Text(item.label).font(.system(size: 11, weight: .medium))
                            .foregroundStyle(selected ? accent : soft)
                            .padding(.top, 2)
                    }
                    .frame(maxWidth: .infinity).widgetAccentable(selected)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text("\(item.label), уроков \(item.count)"))
                }
            }
        }
    }
    private var large: some View {
        VStack(alignment: .leading, spacing: 11) {
            medium.frame(maxHeight: data.following == nil ? 152 : 138)
            if let following = data.following {
                Label(following, systemImage: "arrow.turn.down.right").lineLimit(1).minimumScaleFactor(0.74)
                    .font(.system(size: 12, weight: .semibold)).foregroundStyle(accent)
            }
            Rectangle().fill(ink.opacity(0.12)).frame(height: 1)
            if let homework = data.assignments {
                Link(destination: URL(string: "takt-school://tasks")!) {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Домашние задания").font(.system(size: 15, weight: .bold))
                            Spacer()
                            Text("\(data.assignmentCount)").font(.caption.bold()).foregroundStyle(accent)
                            Image(systemName: "chevron.right").font(.caption2).foregroundStyle(soft)
                        }
                        if homework.isEmpty {
                            Label("Всё сделано", systemImage: "checkmark.circle").font(.callout).foregroundStyle(soft)
                        } else {
                            ForEach(Array(homework.prefix(3).indices), id: \.self) { i in
                                let assignment = homework[i]
                                HStack(spacing: 7) {
                                    Image(systemName: assignment.star ? "star.fill" : "circle")
                                        .font(.caption2).foregroundStyle(accent).widgetAccentable()
                                    Text(assignment.subject).font(.subheadline.weight(.medium))
                                    Spacer(minLength: 5)
                                    Text(data.due(assignment))
                                        .font(.system(size: 11, weight: .semibold)).foregroundStyle(assignment.day <= data.today ? accent : soft)
                                        .padding(.horizontal, 8).padding(.vertical, 4)
                                        .background(Capsule().fill((assignment.day <= data.today ? accent : ink).opacity(0.09)))
                                }
                                .lineLimit(1).minimumScaleFactor(0.75)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .foregroundStyle(ink)
                }
            } else if !data.week.isEmpty {
                workload
            } else {
                Text("Открой Такт и включи показ расписания в разделе «Виджет».")
                    .font(.footnote).foregroundStyle(soft)
            }
            Spacer(minLength: 0)
        }
    }
    @ViewBuilder var content: some View {
        switch family {
        case .accessoryInline:
            if data.phase == .untimed, let next = data.next {
                Text("\(next.timeLabel) · \(next.shortTitle)")
            } else {
                Text(data.active.map { "\($0.shortTitle) · \($0.from)–\($0.to)" } ?? data.label)
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text(data.title).font(.headline).lineLimit(1)
                HStack(spacing: 5) {
                    if let lesson = data.active, !lesson.room.isEmpty {
                        Text(roomName(lesson.room, capital: true)).font(.caption).lineLimit(1)
                    }
                    if span != nil { timer(size: 15) }
                    else { Text(data.subtitle).font(.caption).lineLimit(1) }
                }
            }
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                if let span {
                    VStack(spacing: 1) {
                        Text("\((data.index ?? 0) + 1)").font(.headline).monospacedDigit()
                        Text(timerInterval: span, countsDown: true).monospacedDigit()
                            .font(.caption2).multilineTextAlignment(.center).lineLimit(1)
                            .minimumScaleFactor(0.65)
                    }.padding(3)
                } else {
                    Image(systemName: "calendar").font(.title2)
                }
            }
        case .systemLarge: large
        case .systemMedium: medium
        default: mainInfo(small: true)
        }
    }
    var backdrop: some View {
        ZStack {
            Color(red: 0.035, green: 0.034, blue: 0.05)
            RadialGradient(colors: [accent.opacity(0.11), .clear], center: .topLeading, startRadius: 2, endRadius: 215)
        }
    }
    @ViewBuilder var body: some View {
        let page = content
            .privacySensitive()
            .widgetURL(URL(string: "takt-school://\(data.route)"))
        if #available(iOS 17.0, *) {
            page.containerBackground(for: .widget) { backdrop }
        } else if family == .systemSmall || family == .systemMedium || family == .systemLarge {
            page.padding(14).background(backdrop)
        } else {
            page
        }
    }
}

struct TaktWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TaktToday", provider: Provider()) { entry in
            DiaryView(entry: entry)
        }
        .configurationDisplayName("Такт · Сейчас")
        .description("До звонка, следующий кабинет, расписание и задания.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryInline, .accessoryCircular, .accessoryRectangular])
    }
}
