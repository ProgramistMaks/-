import ActivityKit
import SwiftUI
import WidgetKit

private struct BellDisplay {
    let item: BellTicket
    let ended: Bool
    init(_ context: ActivityViewContext<BellTicket>) {
        item = context.attributes
        ended = context.isStale || context.state.finished || item.end <= .now
    }
    var symbol: String { ended ? "checkmark.circle.fill" : item.pause ? "cup.and.saucer.fill" : "book.closed.fill" }
    var heading: String { ended ? item.finishedLabel : item.label }
    var color: Color {
        let rgb = UInt32(item.accent.dropFirst(), radix: 16) ?? 0xc9b9ff
        return Color(red: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255,
                     blue: Double(rgb & 255) / 255)
    }
    var info: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                TaktDots(accent: color).frame(width: 14, height: 14)
                Text(heading.uppercased()).font(.system(size: 10, weight: .bold)).tracking(0.55)
            }.foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.75)
            Text(item.title).font(.system(size: 20, weight: .bold, design: .rounded)).foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.72)
        }.privacySensitive()
    }
    @ViewBuilder func timer(size: CGFloat) -> some View {
        if ended {
            Image(systemName: symbol).font(.system(size: size)).foregroundStyle(color)
                .accessibilityLabel(Text(item.finishedLabel))
        } else {
            Text(timerInterval: item.interval, countsDown: true, showsHours: true)
                .font(.system(size: size, weight: .bold, design: .rounded)).monospacedDigit()
                .multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.65)
                .foregroundStyle(color)
        }
    }
    var details: some View {
        VStack(alignment: .leading, spacing: 7) {
            if !ended {
                ProgressView(timerInterval: item.interval, countsDown: false) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }.progressViewStyle(.linear).tint(color)
            }
            HStack(spacing: 12) {
                if !item.room.isEmpty {
                    Label(roomName(item.room, capital: true), systemImage: "mappin")
                }
                if !item.following.isEmpty {
                    Label(item.following, systemImage: "arrow.turn.down.right")
                }
                Spacer(minLength: 0)
            }
            .font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.73)
            .foregroundStyle(Color.white.opacity(0.8)).privacySensitive()
        }
    }
    var lock: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 8) {
                info
                Spacer(minLength: 0)
                timer(size: 26).frame(maxWidth: 105, alignment: .trailing)
            }
            details
        }.padding(.horizontal, 17).padding(.vertical, 14)
    }
}

#if TAKT_DUO_SDK
@available(iOSApplicationExtension 27.0, *)
private struct ResponsiveIslandClock: View {
    @Environment(\.isDynamicIslandLimitedInWidth) private var limited
    let display: BellDisplay
    var body: some View {
        display.timer(size: limited ? 13 : 15).frame(width: limited ? 39 : 54, alignment: .trailing)
    }
}
#endif

struct BellWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BellTicket.self) { context in
            let display = BellDisplay(context)
            display.lock
                .activityBackgroundTint(Color(red: 0.06, green: 0.055, blue: 0.085))
                .activitySystemActionForegroundColor(display.color)
                .widgetURL(URL(string: "takt-school://lessons"))
        } dynamicIsland: { context in
            let display = BellDisplay(context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { display.info }
                DynamicIslandExpandedRegion(.trailing) {
                    display.timer(size: 22).frame(width: 89, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) { display.details.padding(.top, 5) }
            } compactLeading: {
                Image(systemName: display.symbol).foregroundStyle(display.color)
                    .accessibilityLabel(Text(display.heading))
            } compactTrailing: {
                #if TAKT_DUO_SDK
                if #available(iOSApplicationExtension 27.0, *) {
                    ResponsiveIslandClock(display: display)
                } else {
                    display.timer(size: 15).frame(width: 54, alignment: .trailing)
                }
                #else
                display.timer(size: 15).frame(width: 54, alignment: .trailing)
                #endif
            } minimal: {
                Image(systemName: display.symbol).foregroundStyle(display.color)
                    .accessibilityLabel(Text(display.heading))
            }
            .keylineTint(display.color)
            .widgetURL(URL(string: "takt-school://lessons"))
        }
    }
}

@main
struct TaktWidgets: WidgetBundle {
    var body: some Widget {
        TaktWidget()
        BellWidget()
    }
}
