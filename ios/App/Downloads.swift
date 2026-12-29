import Foundation

private let allowedHeaders = Set([
  "accept",
  "accept-language",
  "if-modified-since",
  "if-none-match",
  "user-agent"
])
private let allowedSchemes = Set(["http", "https"])
private let chunkSize = 96 * 1024

final class Downloads: NSObject, URLSessionDataDelegate {
  private struct Download {
    let id: Int
    var body = Data()
    var redirected = false
  }

  private let send: ([String: Any]) -> Void
  private var running: [URLSessionTask: Download] = [:]

  private lazy var session: URLSession = {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieAcceptPolicy = .never
    config.httpShouldSetCookies = false
    // Core has own cache
    config.urlCache = nil
    config.timeoutIntervalForRequest = 30
    config.httpAdditionalHeaders = [
      // Default one tells sites versions of the app and iOS
      "User-Agent": "SlowReader/1.0 (+https://slowreader.app)"
    ]
    return URLSession(
      configuration: config,
      delegate: self,
      delegateQueue: .main
    )
  }()

  init(send: @escaping ([String: Any]) -> Void) {
    self.send = send
  }

  func start(_ id: Int, _ options: FetchRequest) {
    guard
      ["GET", "HEAD"].contains(options.method),
      let url = URL(string: options.url),
      isAllowed(url)
    else {
      send(["type": "error", "id": id, "error": "Not allowed"])
      return
    }
    var request = URLRequest(url: url)
    request.httpMethod = options.method
    for header in options.headers where header.count == 2 {
      if allowedHeaders.contains(header[0].lowercased()) {
        request.setValue(header[1], forHTTPHeaderField: header[0])
      }
    }
    let task = session.dataTask(with: request)
    running[task] = Download(id: id)
    task.resume()
  }

  func abort(_ id: Int) {
    for (task, download) in running where download.id == id {
      running[task] = nil
      task.cancel()
    }
  }

  func abortAll() {
    for task in running.keys { task.cancel() }
    running = [:]
  }

  private func isAllowed(_ url: URL?) -> Bool {
    allowedSchemes.contains(url?.scheme?.lowercased() ?? "")
  }

  private func sendBody(_ task: URLSessionTask) {
    guard let download = running[task], !download.body.isEmpty else { return }
    running[task]?.body = Data()
    send([
      "type": "chunk",
      "id": download.id,
      "base64": download.body.base64EncodedString()
    ])
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    running[task]?.redirected = true
    completionHandler(isAllowed(request.url) ? request : nil)
  }

  func urlSession(
    _ session: URLSession,
    dataTask: URLSessionDataTask,
    didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard
      let download = running[dataTask],
      let response = response as? HTTPURLResponse
    else {
      completionHandler(.cancel)
      return
    }
    send([
      "type": "head",
      "id": download.id,
      "headers": response.allHeaderFields.map { ["\($0.key)", "\($0.value)"] },
      "redirected": download.redirected,
      "status": response.statusCode,
      "url": response.url?.absoluteString ?? ""
    ])
    completionHandler(.allow)
  }

  func urlSession(
    _ session: URLSession,
    dataTask: URLSessionDataTask,
    didReceive data: Data
  ) {
    running[dataTask]?.body.append(data)
    if let size = running[dataTask]?.body.count, size >= chunkSize {
      sendBody(dataTask)
    }
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    didCompleteWithError error: Error?
  ) {
    guard let download = running[task] else { return }
    if let error {
      let missing = (error as? URLError)?.code == .cannotFindHost
      let system = error as NSError
      send([
        "type": "error",
        "id": download.id,
        "error": missing ? "ENOTFOUND" : "\(system.domain) \(system.code)"
      ])
    } else {
      sendBody(task)
      send(["type": "end", "id": download.id])
    }
    running[task] = nil
  }
}
