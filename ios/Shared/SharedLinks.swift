import Foundation

enum SharedLinks {
  private static let key = "links"
  private static let store = UserDefaults(suiteName: "group.app.slowreader.beta")!

  static var all: [String] {
    store.stringArray(forKey: key) ?? []
  }

  static func add(_ url: String) {
    remove([url])
    store.set(all + [url], forKey: key)
  }

  static func remove(_ urls: [String]) {
    store.set(all.filter { !urls.contains($0) }, forKey: key)
  }
}
