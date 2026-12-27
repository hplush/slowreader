import UIKit

private let buttonWidth: CGFloat = 50

@MainActor
final class PopupButtons {
  private let send: ([String: Any]) -> Void
  private var items: [String: UIBarButtonItem] = [:]
  private var icons: [String: UIImage] = [:]
  private var layout: [String] = []
  private weak var owner: UIViewController?

  private lazy var back = UIBarButtonItem(
    title: nil,
    image: UIImage(systemName: "chevron.backward"),
    primaryAction: UIAction { [weak self] _ in self?.send(["type": "back"]) }
  )
  private lazy var more = UIBarButtonItem(
    title: nil,
    image: UIImage(systemName: "ellipsis"),
    menu: UIMenu()
  )

  init(send: @escaping ([String: Any]) -> Void) {
    self.send = send
  }

  func show(_ toolbar: Toolbar, in controller: UIViewController) {
    let (shown, hidden) = split(
      toolbar.buttons ?? [],
      places: countPlaces(controller.view.window?.bounds.size)
    )
    back.accessibilityLabel = toolbar.backName
    more.accessibilityLabel = toolbar.moreName
    more.menu = UIMenu(children: hidden.map(createMenuItem))
    for button in shown { update(getItem(button), by: button) }

    // New list of items moves VoiceOver focus from the pressed button
    let next = shown.map { "\($0.group) \($0.id)" } + ["\(hidden.count)"]
    if next == layout, owner === controller { return }
    layout = next
    owner = controller
    let ids = Set(shown.map(\.id))
    items = items.filter { ids.contains($0.key) }

    var list: [UIBarButtonItem] = [back, .flexibleSpace()]
    for (index, button) in shown.enumerated() {
      if index > 0, shown[index - 1].group != button.group {
        list.append(.fixedSpace(0))
      }
      list.append(getItem(button))
    }
    if !hidden.isEmpty {
      list += [.fixedSpace(0), more]
    }
    controller.setToolbarItems(list, animated: false)
  }

  // iPhone Duo has the toolbar on the long side, but short one is enough too
  private func countPlaces(_ size: CGSize?) -> Int {
    guard let size else { return 7 }
    return Int((min(size.width, size.height) - 32) / buttonWidth)
  }

  private func split(
    _ buttons: [Toolbar.Button],
    places: Int
  ) -> (shown: [Toolbar.Button], hidden: [Toolbar.Button]) {
    if buttons.count + 1 <= places { return (buttons, []) }
    var hidden = Set<String>()
    let candidates = Array(buttons.filter(\.hideFirst).reversed())
      + Array(buttons.filter { !$0.hideFirst }.reversed())
    for button in candidates where buttons.count - hidden.count + 2 > places {
      hidden.insert(button.id)
    }
    return (
      buttons.filter { !hidden.contains($0.id) },
      buttons.filter { hidden.contains($0.id) }
    )
  }

  private func getItem(_ button: Toolbar.Button) -> UIBarButtonItem {
    if let item = items[button.id] { return item }
    let item = UIBarButtonItem(
      title: nil,
      image: getIcon(button),
      primaryAction: UIAction { [weak self] _ in self?.press(button.id) }
    )
    items[button.id] = item
    return item
  }

  private func update(_ item: UIBarButtonItem, by button: Toolbar.Button) {
    item.accessibilityLabel = button.name
    item.isEnabled = !button.disabled
    item.isSelected = button.pressed
    item.tintColor = getColor(button)
    item.menu = button.holdName.map { name in
      UIMenu(children: [
        UIAction(title: name, image: UIImage(systemName: "link")) {
          [weak self] _ in
          self?.send(["type": "hold", "id": button.id])
        }
      ])
    }
    item.removeAllSymbolEffects(animated: false)
    if button.loading {
      item.image = UIImage(systemName: "arrow.clockwise")
      if !UIAccessibility.isReduceMotionEnabled {
        item.addSymbolEffect(.rotate, options: .repeat(.continuous))
      }
    } else {
      item.image = getIcon(button)
    }
  }

  private func press(_ id: String) {
    send(["type": "press", "id": id])
  }

  private func createMenuItem(_ button: Toolbar.Button) -> UIAction {
    let action = UIAction(title: button.name, image: getIcon(button)) {
      [weak self] _ in
      self?.press(button.id)
    }
    action.state = button.pressed ? .on : .off
    if button.disabled { action.attributes = .disabled }
    return action
  }

  private func getIcon(_ button: Toolbar.Button) -> UIImage? {
    if let icon = icons[button.pngBase64] { return icon }
    let icon = Data(base64Encoded: button.pngBase64)
      .flatMap { UIImage(data: $0, scale: 3) }?
      .withRenderingMode(.alwaysTemplate)
    icons[button.pngBase64] = icon
    return icon
  }

  private func getColor(_ button: Toolbar.Button) -> UIColor? {
    switch button.color {
    case "accent": .systemBlue
    case "dangerous": .systemRed
    case "success": .systemGreen
    default: nil
    }
  }
}
