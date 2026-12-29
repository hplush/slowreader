import UIKit

@objc(ShareController)
final class ShareController: UIViewController {
  private let icon = UIImageView()
  private let label = UILabel()

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    icon.preferredSymbolConfiguration = .init(textStyle: .largeTitle)
    label.font = .preferredFont(forTextStyle: .headline)
    label.adjustsFontForContentSizeCategory = true
    label.numberOfLines = 0
    label.textAlignment = .center
    let stack = UIStackView(arrangedSubviews: [icon, label])
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      stack.leadingAnchor.constraint(
        equalTo: view.layoutMarginsGuide.leadingAnchor
      ),
      stack.trailingAnchor.constraint(
        equalTo: view.layoutMarginsGuide.trailingAnchor
      )
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    Task {
      if let url = await findLink() {
        SharedLinks.add(url.absoluteString)
        await show(
          String(localized: "Will be in Read later"),
          icon: "bookmark"
        )
      } else {
        await show(
          String(localized: "No link to save"),
          icon: "exclamationmark.triangle"
        )
      }
      extensionContext?.completeRequest(returningItems: nil)
    }
  }

  private func show(_ text: String, icon name: String) async {
    icon.image = UIImage(systemName: name)
    label.text = text
    UIAccessibility.post(notification: .screenChanged, argument: label)
    // VoiceOver needs time to read the text
    let delay = UIAccessibility.isVoiceOverRunning ? 3.0 : 1.2
    try? await Task.sleep(for: .seconds(delay))
  }

  private func findLink() async -> URL? {
    let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
    let providers = items.flatMap { $0.attachments ?? [] }
    for provider in providers {
      if let url = await load(URL.self, from: provider), isLink(url) {
        return url
      }
    }
    for provider in providers {
      if let text = await load(String.self, from: provider) {
        if let url = findLink(in: text) { return url }
      }
    }
    return nil
  }

  private func load<Value>(
    _ type: Value.Type,
    from provider: NSItemProvider
  ) async -> Value?
  where
    Value: _ObjectiveCBridgeable,
    Value._ObjectiveCType: NSItemProviderReading
  {
    guard provider.canLoadObject(ofClass: type) else { return nil }
    return await withCheckedContinuation { next in
      _ = provider.loadObject(ofClass: type) { value, _ in
        next.resume(returning: value)
      }
    }
  }

  private func findLink(in text: String) -> URL? {
    let detector = try? NSDataDetector(
      types: NSTextCheckingResult.CheckingType.link.rawValue
    )
    return detector?
      .matches(in: text, range: NSRange(text.startIndex..., in: text))
      .compactMap(\.url)
      .first(where: isLink)
  }

  private func isLink(_ url: URL) -> Bool {
    ["http", "https"].contains(url.scheme?.lowercased())
  }
}
