import Foundation
import WidgetKit
import ActivityKit

@_cdecl("TaktReloadWidget")
public func reloadSchedule() {
    WidgetCenter.shared.reloadTimelines(ofKind: "TaktToday")
}

/// ActivityKit always handles the timer. No background polling or push tokens.
/// One countdown can be started by tapping the button for the current period.
@MainActor
@objc(TaktBellBridge) final class TaktBellBridge: NSObject {
    private static var pending: Task<Void, Never>?
    private static var watching: String?

    private static func finish(_ activity: Activity<BellTicket>) async {
        let content = ActivityContent(state: BellTicket.ContentState(finished: true), staleDate: nil)
        await activity.end(content, dismissalPolicy: .immediate)
    }

    private static func observe(_ activity: Activity<BellTicket>?) {
        guard watching != activity?.id else { return }
        pending?.cancel()
        watching = activity?.id
        guard let activity else { pending = nil; return }
        let interval = min(3 * 3600, max(0,activity.attributes.end.timeIntervalSinceNow))
        pending = Task { @MainActor in
            do { try await Task.sleep(nanoseconds: UInt64(interval * 1_000_000_000)) }
            catch { return }
            guard !Task.isCancelled, activity.id == watching else { return }
            await finish(activity)
            if activity.id == watching { watching = nil }
        }
    }

    @objc(run:with:response:)
    static func run(_ command: String, with text: String,
                    response: @escaping (String?, String?) -> Void) {
        Task { @MainActor in
            let enabled = ActivityAuthorizationInfo().areActivitiesEnabled
            let ticket = command == "stop" ? nil : BellTicket.decode(text, at: .now)
            var found: Activity<BellTicket>?
            for activity in Activity<BellTicket>.activities {
                if found == nil, enabled, activity.attributes == ticket, activity.activityState == .active {
                    found = activity
                } else {
                    await finish(activity)
                }
            }
            if command == "start", found == nil {
                guard enabled else {
                    response(nil, "Разреши Live Activities для «Такта» в настройках iPhone.")
                    return
                }
                guard let ticket, ticket.end > .now else {
                    response(nil, "Таймер доступен во время урока или перемены.")
                    return
                }
                do {
                    let content = ActivityContent(state: BellTicket.ContentState(finished: false), staleDate: ticket.end)
                    found = try Activity.request(attributes: ticket, content: content, pushType: nil)
                } catch {
                    response(nil, "iOS не запустила таймер. Проверь разрешение на Live Activities и число активных таймеров.")
                    return
                }
            }
            observe(found)
            response(found != nil ? "running" : enabled ? "ready" : "disabled", nil)
        }
    }
}
