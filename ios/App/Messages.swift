import Foundation

// Copy of ios/api.ts

let bridgeVersion = 1

struct Menu: Decodable {
  struct Tab: Decodable {
    let dot: Bool
    let name: String
    let tab: String
  }

  var current: String?
  var tabs: [Tab]?
  var visible = false
}

struct Toolbar: Decodable {
  struct Button: Decodable {
    let color: String?
    let disabled: Bool
    let group: Int
    let hideFirst: Bool
    let holdName: String?
    let id: String
    let loading: Bool
    let name: String
    let pngBase64: String
    let pressed: Bool
  }

  var backName: String?
  var buttons: [Button]?
  var moreName: String?
  var visible = false
  var wholeScreen: Bool?
}

struct FetchRequest: Decodable {
  let headers: [[String]]
  let method: String
  let url: String
}

struct HapticStep: Decodable {
  let delay: Double
  let primitive: String
  let scale: Double
}

enum Message: Decodable {
  case abort(id: Int)
  case fetch(id: Int, request: FetchRequest)
  case haptic(steps: [HapticStep])
  case hello
  case link(url: String, inApp: Bool)
  case linksSaved(urls: [String])
  case menu(Menu)
  case signIn(url: URL, returnUrl: URL)
  case toolbar(Toolbar)
  case unknown

  private enum Key: String, CodingKey {
    case id, inApp, menu, request, returnUrl, steps, toolbar, type, url, urls
  }

  init(from decoder: Decoder) throws {
    let body = try decoder.container(keyedBy: Key.self)
    switch try body.decode(String.self, forKey: .type) {
    case "abort":
      self = .abort(id: try body.decode(Int.self, forKey: .id))
    case "fetch":
      self = .fetch(
        id: try body.decode(Int.self, forKey: .id),
        request: try body.decode(FetchRequest.self, forKey: .request)
      )
    case "haptic":
      self = .haptic(steps: try body.decode([HapticStep].self, forKey: .steps))
    case "hello":
      self = .hello
    case "link":
      self = .link(
        url: try body.decode(String.self, forKey: .url),
        inApp: try body.decode(Bool.self, forKey: .inApp)
      )
    case "linksSaved":
      self = .linksSaved(urls: try body.decode([String].self, forKey: .urls))
    case "menu":
      self = .menu(try body.decode(Menu.self, forKey: .menu))
    case "signIn":
      self = .signIn(
        url: try body.decode(URL.self, forKey: .url),
        returnUrl: try body.decode(URL.self, forKey: .returnUrl)
      )
    case "toolbar":
      self = .toolbar(try body.decode(Toolbar.self, forKey: .toolbar))
    default:
      // The web client could be newer than the app
      self = .unknown
    }
  }
}
