// What the watch keeps in its own storage (issue #161). The round is saved after every change, because a
// watch app can be left at any time (screen timeout, a run of button presses, the battery) and must come
// back to the same hole with the same scores. Mirrors garmin/source/RoundStore.mc's current-round subset —
// Garmin additionally keeps up to 20 finished-but-unsent rounds for later send; Apple Watch does not (a
// deliberate, smaller scope for this first pass, not an oversight).
import Foundation

enum RoundStore {
  private static let key = "com.discores.watch.round"

  static func load() -> Round? {
    guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
    return try? JSONDecoder().decode(Round.self, from: data)
  }

  static func save(_ round: Round) {
    guard let data = try? JSONEncoder().encode(round) else { return }
    UserDefaults.standard.set(data, forKey: key)
  }

  static func clear() {
    UserDefaults.standard.removeObject(forKey: key)
  }
}
