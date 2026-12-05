// Discores Watch, stage 1: a self-contained preview of the main golfer's hole/par/score screen, with local
// state only (no phone sync yet — that's stage 2, issue #147). This proves the real UI shape builds and runs
// in the simulator; WatchConnectivity wiring replaces the local @State with data from the phone next.
import SwiftUI

@main
struct DiscoresWatchApp: App {
  var body: some Scene {
    WindowGroup {
      HoleView()
    }
  }
}

/// One hole's par and the main golfer's own strokes for it. Mirrors the phone's stepper (ParInput.tsx):
/// par is the default shown when nothing has been entered yet, clamped the same way (1...30).
struct HoleView: View {
  @State private var hole = 1
  @State private var holeCount = 18
  @State private var par = 3
  @State private var strokes: Int?

  private let minStrokes = 1
  private let maxStrokes = 30

  var body: some View {
    VStack(spacing: 6) {
      Text("Hole \(hole) of \(holeCount)")
        .font(.caption)
        .foregroundStyle(.secondary)
      Text("Par \(par)")
        .font(.caption2)
        .foregroundStyle(.secondary)

      HStack(spacing: 12) {
        strokeButton(systemName: "minus.circle.fill") { adjust(-1) }
        Text("\(strokes ?? par)")
          .font(.system(size: 34, weight: .bold))
          .frame(minWidth: 50)
          .foregroundStyle(strokes == nil ? .secondary : .primary)
        strokeButton(systemName: "plus.circle.fill") { adjust(1) }
      }

      HStack(spacing: 16) {
        Button("Prev") { if hole > 1 { hole -= 1 } }
          .disabled(hole == 1)
        Button("Next") { if hole < holeCount { hole += 1 } }
          .disabled(hole == holeCount)
      }
      .font(.caption2)
      .buttonStyle(.plain)
      .foregroundStyle(.tint)
    }
    .padding()
  }

  private func strokeButton(systemName: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: systemName).font(.title2)
    }
    .buttonStyle(.plain)
  }

  private func adjust(_ delta: Int) {
    let current = strokes ?? par
    strokes = min(maxStrokes, max(minStrokes, current + delta))
  }
}

#Preview {
  HoleView()
}
