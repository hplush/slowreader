import AppIntents

extension Notification.Name {
  static let focusChanged = Notification.Name("focusChanged")
}

struct FocusFilter: SetFocusFilterIntent {
  static let title: LocalizedStringResource = "Lock Fun"
  static let description: IntentDescription? =
    "Slow Reader will ask to solve a math task before opening Fun."

  // iOS sends default values when Focus ends
  @Parameter(title: "Lock Fun", default: false)
  var lockFun: Bool

  var displayRepresentation: DisplayRepresentation {
    lockFun ? "Fun is locked" : "Fun is not locked"
  }

  static func isLocking() async -> Bool {
    (try? await current.lockFun) ?? false
  }

  func perform() async throws -> some IntentResult {
    NotificationCenter.default.post(name: .focusChanged, object: lockFun)
    return .result()
  }
}
