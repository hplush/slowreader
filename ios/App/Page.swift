import AuthenticationServices
import SafariServices
import UIKit
import WebKit

@MainActor
final class Page: NSObject {
  static let server = URL(
    string: Bundle.main.object(forInfoDictionaryKey: "ServerURL") as! String
  )!

  weak var main: MainController?

  let web: WKWebView

  private lazy var downloads = Downloads { [weak self] in self?.send($0) }
  private var themeWatcher: NSKeyValueObservation?
  private var focusWatcher: NSObjectProtocol?
  private var signIn: ASWebAuthenticationSession?
  private var files: [WKDownload: URL] = [:]
  private var sentLinks = Set<String>()

  override init() {
    let config = WKWebViewConfiguration()
    // Service worker does not work without it
    config.limitsNavigationsToAppBoundDomains = true
    config.allowsInlineMediaPlayback = true
    // The web client has own setting for autoplay
    config.mediaTypesRequiringUserActionForPlayback = []
    config.preferences.isElementFullscreenEnabled = true
    // WebKit tells the page only the first language of the phone, even if
    // the app has no translation to it
    config.userContentController.addUserScript(WKUserScript(
      source: "slowreaderLocale = '\(Bundle.main.preferredLocalizations[0])'",
      injectionTime: .atDocumentStart,
      forMainFrameOnly: true
    ))
    web = WKWebView(frame: .zero, configuration: config)
    super.init()
    config.userContentController.add(self, name: "slowreader")
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true
    web.isOpaque = false
    web.backgroundColor = UIColor(named: "Background")
    #if DEBUG
      web.isInspectable = true
    #endif
    themeWatcher = web.observe(\.themeColor) { [weak self] _, _ in
      MainActor.assumeIsolated {
        self?.main?.update(theme: self?.web.themeColor)
      }
    }
    focusWatcher = NotificationCenter.default.addObserver(
      forName: .focusChanged,
      object: nil,
      queue: .main
    ) { [weak self] event in
      let lockFun = event.object as? Bool ?? false
      MainActor.assumeIsolated {
        self?.send(["type": "focus", "lockFun": lockFun])
      }
    }
  }

  func open() {
    main?.showFail(nil)
    web.load(URLRequest(url: Self.server.appending(path: "app")))
  }

  func send(_ message: [String: Any]) {
    web.callAsyncJavaScript(
      "dispatchEvent(new CustomEvent('slowreader-ios', { detail }))",
      arguments: ["detail": message],
      in: nil,
      in: .page
    )
  }

  func syncWithSystem() {
    let links = SharedLinks.all.filter { !sentLinks.contains($0) }
    if !links.isEmpty {
      sentLinks.formUnion(links)
      send(["type": "links", "urls": links])
    }
    Task {
      send(["type": "focus", "lockFun": await FocusFilter.isLocking()])
    }
  }

  private func receive(_ message: Message) {
    switch message {
    case .abort(let id):
      downloads.abort(id)
    case .fetch(let id, let request):
      downloads.start(id, request)
    case .haptic(let steps):
      Haptics.play(steps)
    case .hello:
      // Reloaded page uses the same IDs again
      downloads.abortAll()
      sentLinks = []
      send([
        "type": "hello",
        "bridge": bridgeVersion,
        "primitives": Array(Haptics.primitives.keys),
        "version": Bundle.main.object(
          forInfoDictionaryKey: "CFBundleShortVersionString"
        ) as! String
      ])
      syncWithSystem()
    case .link(let link, let inApp):
      if let url = URL(string: link) { openLink(url, inApp: inApp) }
    case .linksSaved(let urls):
      SharedLinks.remove(urls)
      // Others were not saved without the network and will be sent again
      sentLinks = []
    case .menu(let menu):
      main?.update(menu: menu)
    case .signIn(let url, let returnUrl):
      openSignIn(url, returnUrl: returnUrl)
    case .toolbar(let toolbar):
      main?.update(toolbar: toolbar)
    case .unknown:
      break
    }
  }

  private func openLink(_ url: URL, inApp: Bool) {
    if inApp, ["http", "https"].contains(url.scheme?.lowercased()) {
      main?.present(SFSafariViewController(url: url), animated: true)
    } else {
      UIApplication.shared.open(url)
    }
  }

  private func openSignIn(_ url: URL, returnUrl: URL) {
    signIn = ASWebAuthenticationSession(
      url: url,
      callback: .https(
        host: returnUrl.host() ?? "",
        path: returnUrl.path()
      )
    ) { [weak self] result, _ in
      DispatchQueue.main.async {
        guard let self else { return }
        self.signIn = nil
        if let result {
          self.web.load(URLRequest(url: result))
        } else {
          // Page waits for the sign in and does not know that user closed it
          self.web.reload()
        }
      }
    }
    signIn?.presentationContextProvider = self
    signIn?.start()
  }

  private func ask(_ text: String, actions: [UIAlertAction]) {
    let alert = UIAlertController(
      title: nil,
      message: text,
      preferredStyle: .alert
    )
    for action in actions { alert.addAction(action) }
    main?.present(alert, animated: true)
  }
}

extension Page: WKScriptMessageHandler {
  func userContentController(
    _ controller: WKUserContentController,
    didReceive message: WKScriptMessage
  ) {
    // Posts could have embedded pages of other sites
    guard
      message.frameInfo.isMainFrame,
      message.frameInfo.securityOrigin.host == Self.server.host(),
      let json = try? JSONSerialization.data(withJSONObject: message.body),
      let parsed = try? JSONDecoder().decode(Message.self, from: json)
    else { return }
    receive(parsed)
  }
}

extension Page: WKNavigationDelegate {
  func webView(
    _ webView: WKWebView,
    decidePolicyFor action: WKNavigationAction
  ) async -> WKNavigationActionPolicy {
    if action.shouldPerformDownload { return .download }
    guard action.targetFrame?.isMainFrame != false else { return .allow }
    guard let url = action.request.url else { return .cancel }
    if url.host() == Self.server.host() || url.absoluteString == "about:blank" {
      return .allow
    }
    openLink(url, inApp: false)
    return .cancel
  }

  func webView(
    _ webView: WKWebView,
    navigationAction: WKNavigationAction,
    didBecome download: WKDownload
  ) {
    download.delegate = self
  }

  func webView(
    _ webView: WKWebView,
    didStartProvisionalNavigation navigation: WKNavigation!
  ) {
    main?.reset()
  }

  func webView(
    _ webView: WKWebView,
    didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    let code = (error as NSError).code
    // Page started another navigation or it was a link to another site
    if code == NSURLErrorCancelled || code == 102 { return }
    main?.showFail(error)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    main?.reset()
    webView.reload()
  }
}

extension Page: WKUIDelegate {
  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { openLink(url, inApp: false) }
    return nil
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo
  ) async {
    await withCheckedContinuation { next in
      ask(message, actions: [
        UIAlertAction(title: String(localized: "OK"), style: .default) { _ in next.resume() }
      ])
    }
  }

  func webView(
    _ webView: WKWebView,
    runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo
  ) async -> Bool {
    await withCheckedContinuation { next in
      ask(message, actions: [
        UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in
          next.resume(returning: false)
        },
        UIAlertAction(title: String(localized: "OK"), style: .default) { _ in
          next.resume(returning: true)
        }
      ])
    }
  }
}

extension Page: WKDownloadDelegate {
  func download(
    _ download: WKDownload,
    decideDestinationUsing response: URLResponse,
    suggestedFilename: String
  ) async -> URL? {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    try? FileManager.default.createDirectory(
      at: folder,
      withIntermediateDirectories: true
    )
    let file = folder.appending(path: suggestedFilename)
    files[download] = file
    return file
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let file = files.removeValue(forKey: download) else { return }
    let dialog = UIActivityViewController(
      activityItems: [file],
      applicationActivities: nil
    )
    main?.present(dialog, animated: true)
  }

  func download(
    _ download: WKDownload,
    didFailWithError error: Error,
    resumeData: Data?
  ) {
    files.removeValue(forKey: download)
    ask(error.localizedDescription, actions: [
      UIAlertAction(title: String(localized: "OK"), style: .default)
    ])
  }
}

extension Page: ASWebAuthenticationPresentationContextProviding {
  func presentationAnchor(
    for session: ASWebAuthenticationSession
  ) -> ASPresentationAnchor {
    main!.view.window!
  }
}
