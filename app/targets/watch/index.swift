// Discores Watch (issue #161): Start -> Hole (used all round) -> Summary, matching the flow
// garmin/DESIGN.md describes for the Garmin watch app. The round is kept in RoundStore so it survives the
// phone being out of range or the app being closed; WatchSync.swift is the only thing that talks to the phone.
import SwiftUI

@main
struct DiscoresWatchApp: App {
  @StateObject private var sync = WatchSync()

  var body: some Scene {
    WindowGroup {
      RoundFlow().environmentObject(sync)
    }
  }
}

/** Which of the three screens is showing. Starting a fresh round always shows Start first; one already
    under way (the watch was reopened mid-round) goes straight to its current hole. */
struct RoundFlow: View {
  @EnvironmentObject private var sync: WatchSync
  @State private var started = false
  @State private var finished = false

  var body: some View {
    Group {
      if sync.round == nil {
        WaitingView()
      } else if finished {
        SummaryView(onDone: {
          sync.finish()
          finished = false
          started = false
        })
      } else if started {
        HoleView(onFinish: { finished = true })
      } else {
        StartView(onStart: { started = true })
      }
    }
    // A new round pushed from the phone (a different id) starts the flow over at Start.
    .onChange(of: sync.round?.id) { _, _ in
      started = false
      finished = false
    }
  }
}

struct WaitingView: View {
  var body: some View {
    VStack(spacing: 6) {
      Image(systemName: "iphone.and.arrow.forward").font(.title2)
      Text("Open a round on your phone")
        .font(.caption2)
        .multilineTextAlignment(.center)
        .foregroundStyle(.secondary)
    }
    .padding()
  }
}

struct StartView: View {
  @EnvironmentObject private var sync: WatchSync
  let onStart: () -> Void

  var body: some View {
    VStack(spacing: 10) {
      Text(sync.round?.courseName ?? "Round")
        .font(.headline)
        .multilineTextAlignment(.center)
        .lineLimit(2)
      if let r = sync.round {
        Text("\(r.holeCount) holes")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      Button("Start", action: onStart)
        .buttonStyle(.borderedProminent)
    }
    .padding()
  }
}

struct HoleView: View {
  @EnvironmentObject private var sync: WatchSync
  let onFinish: () -> Void

  var body: some View {
    if let r = sync.round {
      VStack(spacing: 6) {
        Text("Hole \(r.hole + 1) of \(r.holeCount)")
          .font(.caption)
          .foregroundStyle(.secondary)
        Text("Par \(r.par(ofHole: r.hole))")
          .font(.caption2)
          .foregroundStyle(.secondary)

        HStack(spacing: 12) {
          strokeButton(systemName: "minus.circle.fill") { sync.adjust(by: -1) }
          Text("\(r.shown(r.hole))")
            .font(.system(size: 34, weight: .bold))
            .frame(minWidth: 50)
            .foregroundStyle(r.isScored(r.hole) ? .primary : .secondary)
          strokeButton(systemName: "plus.circle.fill") { sync.adjust(by: 1) }
        }

        Text(r.isScored(r.hole) ? "\(Round.vsParText(r.vsPar)) thru \(r.scoredCount)" : "START = par")
          .font(.caption2)
          .foregroundStyle(.secondary)

        HStack(spacing: 20) {
          Button("Back", action: sync.goBack).disabled(r.hole == 0)
          Button(r.isLastHole ? "Finish" : "Next") {
            sync.confirmAndAdvance()
            if r.isLastHole { onFinish() }
          }
          .buttonStyle(.borderedProminent)
        }
        .font(.caption)
      }
      .padding()
    }
  }

  private func strokeButton(systemName: String, action: @escaping () -> Void) -> some View {
    Button(action: action) { Image(systemName: systemName).font(.title2) }
      .buttonStyle(.plain)
  }
}

struct SummaryView: View {
  @EnvironmentObject private var sync: WatchSync
  let onDone: () -> Void

  var body: some View {
    if let r = sync.round {
      VStack(spacing: 8) {
        Text("\(r.totalStrokes)")
          .font(.system(size: 40, weight: .bold))
        Text(Round.vsParText(r.vsPar))
          .font(.headline)
          .foregroundStyle(.secondary)
        Text("\(r.scoredCount) of \(r.holeCount) holes scored")
          .font(.caption2)
          .foregroundStyle(.secondary)
        Button("Done", action: onDone)
          .buttonStyle(.borderedProminent)
      }
      .padding()
    }
  }
}
