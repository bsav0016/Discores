// Discores Watch, stage 2 (issue #147): the main golfer's own hole/par/score, kept in sync with the phone
// over WatchConnectivity (see WatchSync.swift). Shows a waiting message until the phone has sent a round.
import SwiftUI

@main
struct DiscoresWatchApp: App {
  @StateObject private var sync = WatchSync()

  var body: some Scene {
    WindowGroup {
      HoleView().environmentObject(sync)
    }
  }
}

struct HoleView: View {
  @EnvironmentObject private var sync: WatchSync

  private let minStrokes = 1
  private let maxStrokes = 30

  var body: some View {
    Group {
      if sync.roundId == nil {
        VStack(spacing: 6) {
          Image(systemName: "iphone.and.arrow.forward")
            .font(.title2)
          Text("Open a round on your phone")
            .font(.caption2)
            .multilineTextAlignment(.center)
            .foregroundStyle(.secondary)
        }
        .padding()
      } else {
        VStack(spacing: 6) {
          Text("Hole \(sync.hole) of \(sync.holeCount)")
            .font(.caption)
            .foregroundStyle(.secondary)
          Text("Par \(sync.par(forHole: sync.hole))")
            .font(.caption2)
            .foregroundStyle(.secondary)

          HStack(spacing: 12) {
            strokeButton(systemName: "minus.circle.fill") { adjust(-1) }
            Text("\(sync.myScores[sync.hole] ?? sync.par(forHole: sync.hole))")
              .font(.system(size: 34, weight: .bold))
              .frame(minWidth: 50)
              .foregroundStyle(sync.myScores[sync.hole] == nil ? .secondary : .primary)
            strokeButton(systemName: "plus.circle.fill") { adjust(1) }
          }
        }
        .padding()
      }
    }
  }

  private func strokeButton(systemName: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: systemName).font(.title2)
    }
    .buttonStyle(.plain)
  }

  private func adjust(_ delta: Int) {
    let current = sync.myScores[sync.hole] ?? sync.par(forHole: sync.hole)
    let next = min(maxStrokes, max(minStrokes, current + delta))
    sync.send(hole: sync.hole, strokes: next)
  }
}
