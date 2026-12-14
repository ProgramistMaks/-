// Compiled only into the isolated, synthetic, iOS Simulator test host.
#if TAKT_SNAPSHOT && targetEnvironment(simulator)
import Foundation
import UIKit
import SwiftUI
import WidgetKit

@objc(TaktInspection) @MainActor
final class TaktInspection: NSObject {
    private static let calendar = SchoolPlan.schoolCalendar

    private static func sample(_ today: Date, tasks: Bool) -> SchoolPlan {
        let start = calendar.startOfDay(for: today)
        let names = ["Химия", "История", "Английский язык", "Физическая культура", "Русский язык", "Литература", "Алгебра"]
        var days: [SchoolPlan.Day] = []
        let lengths = [7, 6, 0, 0, 7, 5, 6]
        func clock(_ n: Int) -> String { String(format: "%02d:%02d",n/60,n%60) }
        for i in lengths.indices {
            let day = calendar.date(byAdding: .day, value: i, to: start) ?? start
            let lessons: [SchoolPlan.Lesson] = (0..<lengths[i]).map { k in
                let t = 510 + 55 * k
                return SchoolPlan.Lesson(subject: names[k], from: clock(t), to: clock(t+45), room: String(206+k))
            }
            days.append(.init(date: SchoolPlan.key(day), lessons: lessons))
        }
        let work: [SchoolPlan.Assignment] = [
            .init(day: days[0].date, subject: "Алгебра", star: true),
            .init(day: days[1].date, subject: "Литература", star: false),
            .init(day: days[4].date, subject: "История", star: false)
        ]
        return SchoolPlan(accent: "#c9b9ff", days: days, tasks: tasks ? work : nil)
    }

    // A legible synthetic Russian fixture, generated on this disposable simulator.
    // It goes through the same NSData -> Apple Vision path as a selected screenshot.
    @objc static func sampleScreen() -> Data? {
        let format=UIGraphicsImageRendererFormat()
        format.scale=3
        format.opaque=true
        let box=CGRect(x:0,y:0,width:390,height:478)
        let renderer=UIGraphicsImageRenderer(bounds:box,format:format)
        return renderer.pngData { context in
            UIColor.white.setFill()
            context.fill(box)
            let lines: [(String, CGFloat, CGFloat, UIFont.Weight)] = [
                ("Расписание", 35, 22, .semibold),
                ("Физика", 128, 24, .bold),
                ("08:30–09:15", 173, 21, .regular),
                ("Каб. 103", 219, 21, .regular),
                ("Домашнее задание", 319, 19, .semibold),
                ("Повторить главу", 360, 20, .regular)
            ]
            for (line,y,size,weight) in lines {
                (line as NSString).draw(at:CGPoint(x:26,y:y),
                    withAttributes:[.font:UIFont.systemFont(ofSize:size,weight:weight),.foregroundColor:UIColor.black])
            }
        }
    }

    @objc static func collect() -> [String:Any] {
        let now = Date()
        let stored = Provider().read()
        let correct = stored?.days.first?.lessons.first?.subject == "Геометрия"
            && stored?.days.count == 35 && stored?.tasks == nil
        var pictures = 0
        do {
            let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                     appropriateFor: nil, create: true)
            let cases: [(WidgetFamily, String, CGFloat, CGFloat, String, Bool)] = [
                (.systemSmall, "small", 158, 158, "10:33", false),
                (.systemMedium, "medium", 338, 158, "10:33", false),
                (.systemLarge, "large", 338, 354, "10:33", false),
                (.systemLarge, "homework", 338, 354, "11:07", true),
                (.systemMedium, "finished", 338, 158, "16:55", false),
                (.accessoryRectangular, "lock", 160, 68, "10:33", false),
                (.accessoryInline, "inline", 215, 30, "10:33", false),
                (.accessoryCircular, "circular", 72, 72, "10:33", false)
            ]
            for (family, key, width, height, time, tasks) in cases {
                let date = SchoolPlan.clock(time, on: now, calendar: calendar) ?? now
                let view = DiaryView(family: family, entry: Entry(date, plan: sample(date, tasks: tasks)))
                let lock = height < 90
                let surface = view.content
                    .padding(lock ? 2 : 14)
                    .frame(width: width, height: height)
                    .background { view.backdrop }
                    .clipShape(RoundedRectangle(cornerRadius: lock ? 0 : 24, style: .continuous))
                    .environment(\.colorScheme, .dark).environment(\.locale, Locale(identifier: "ru_RU"))
                // Capture an attached hosting controller. ImageRenderer draws placeholders
                // for UIKit-backed controls such as a timer-bound linear ProgressView.
                guard let host = UIApplication.shared.connectedScenes.compactMap({$0 as? UIWindowScene})
                        .flatMap({$0.windows}).first(where: {$0.isKeyWindow})?.rootViewController else {
                    return ["projection":correct,"renders":pictures,"error":"No live scene"]
                }
                let controller=UIHostingController(rootView: surface)
                let bounds=CGRect(x:0,y:0,width:width,height:height)
                let placement=CGRect(x:8,y:92,width:width,height:height)
                let format=UIGraphicsImageRendererFormat()
                format.opaque=false
                format.scale=2
                let renderer=UIGraphicsImageRenderer(bounds:bounds,format:format)
                var complete=false
                var data=Data()
                UIView.performWithoutAnimation {
                    host.addChild(controller)
                    controller.view.backgroundColor = .clear
                    controller.view.frame=placement
                    host.view.addSubview(controller.view)
                    controller.didMove(toParent:host)
                    controller.view.setNeedsLayout()
                    controller.view.layoutIfNeeded()
                    data=renderer.pngData { _ in
                        complete=controller.view.drawHierarchy(in:bounds,afterScreenUpdates:true)
                    }
                    controller.willMove(toParent:nil)
                    controller.view.removeFromSuperview()
                    controller.removeFromParent()
                }
                guard complete, data.count > 150 else {
                    return ["projection":correct,"renders":pictures,"error":"Missing image "+key]
                }
                try data.write(to:folder.appendingPathComponent("Takt-Snapshot-"+key+".png"), options:.atomic)
                pictures += 1
            }
        } catch {
            return ["projection":correct,"renders":pictures,"error":error.localizedDescription]
        }
        return ["projection":correct,"renders":pictures]
    }
}
#endif
