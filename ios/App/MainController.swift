import UIKit
import WebKit

final class HostController: UIViewController {
  func show(_ web: WKWebView) {
    guard web.superview !== view else { return }
    web.frame = view.bounds
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(web)
    setContentScrollView(web.scrollView)
  }
}

// System moves only its own bars to the side of iPhone Duo. So every tab has
// own navigation controller, and the only web view moves between them.
final class MainController: UITabBarController, UITabBarControllerDelegate {
  private static let names = ["slow", "fast", "menu"]

  let page = Page()

  private let hosts: [String: UINavigationController] = Dictionary(
    uniqueKeysWithValues: MainController.names.map { name in
      let host = UINavigationController(rootViewController: HostController())
      host.isNavigationBarHidden = true
      return (name, host)
    }
  )
  private lazy var buttons = PopupButtons { [weak self] in self?.page.send($0) }
  private var menu = Menu()
  private var toolbar = Toolbar()
  private var isDark: Bool?

  private var host: UINavigationController {
    hosts[selectedTab?.identifier ?? "slow"]!
  }

  private var hostRoot: HostController {
    host.viewControllers[0] as! HostController
  }

  override var childForStatusBarStyle: UIViewController? { nil }

  override var preferredStatusBarStyle: UIStatusBarStyle {
    switch isDark {
    case true?: .lightContent
    case false?: .darkContent
    case nil: .default
    }
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    delegate = self
    tabBarMinimizeBehavior = .never
    tabs = Self.names.map { name in
      UITab(title: "", image: UIImage(named: name), identifier: name) { _ in
        self.hosts[name]!
      }
    }
    if #available(iOS 27, *) {
      prominentTabIdentifier = "menu"
    }
    setTabBarHidden(true, animated: false)
    page.main = self
    hostRoot.show(page.web)
    page.open()
  }

  override func viewWillTransition(
    to size: CGSize,
    with coordinator: UIViewControllerTransitionCoordinator
  ) {
    super.viewWillTransition(to: size, with: coordinator)
    coordinator.animate(alongsideTransition: nil) { _ in self.updateBars() }
  }

  func reset() {
    menu = Menu()
    toolbar = Toolbar()
    updateBars()
  }

  func update(menu next: Menu) {
    menu = next
    for item in next.tabs ?? [] {
      guard let tab = tabs.first(where: { $0.identifier == item.tab }) else {
        continue
      }
      tab.title = item.name
      tab.badgeValue = item.dot ? "" : nil
    }
    if let current = next.current, current != selectedTab?.identifier {
      selectedTab = tabs.first { $0.identifier == current }
      hostRoot.show(page.web)
    }
    updateBars()
  }

  func update(toolbar next: Toolbar) {
    toolbar = next
    updateBars()
  }

  func update(theme color: UIColor?) {
    var white: CGFloat = 0
    guard let color, color.getWhite(&white, alpha: nil) else { return }
    isDark = white < 0.5
    let style: UIUserInterfaceStyle = white < 0.5 ? .dark : .light
    tabBar.overrideUserInterfaceStyle = style
    for host in hosts.values {
      host.toolbar.overrideUserInterfaceStyle = style
    }
    setNeedsStatusBarAppearanceUpdate()
  }

  func showFail(_ error: Error?) {
    page.web.isHidden = error != nil
    guard let error else {
      hostRoot.contentUnavailableConfiguration = nil
      return
    }
    let offline = (error as? URLError)?.code == .notConnectedToInternet
    var screen = UIContentUnavailableConfiguration.empty()
    screen.image = UIImage(systemName: "wifi.slash")
    screen.text = offline
      ? String(localized: "No internet")
      : String(localized: "Can’t open Slow Reader")
    screen.secondaryText = offline
      ? String(
        localized: "Only the first start needs it. Then Slow Reader works offline."
      )
      : error.localizedDescription
    screen.button = .borderedProminent()
    screen.button.title = String(localized: "Try again")
    screen.buttonProperties.primaryAction = UIAction { [weak self] _ in
      self?.page.open()
    }
    hostRoot.contentUnavailableConfiguration = screen
  }

  private func updateBars() {
    let animated = !UIAccessibility.isReduceMotionEnabled
    let hidden = !menu.visible
      || (toolbar.visible && toolbar.wholeScreen == true)
    if isTabBarHidden != hidden {
      setTabBarHidden(hidden, animated: animated)
    }
    if toolbar.visible {
      buttons.show(toolbar, in: hostRoot)
    }
    if host.isToolbarHidden == toolbar.visible {
      host.setToolbarHidden(!toolbar.visible, animated: animated)
    }
  }

  func tabBarController(
    _ tabBarController: UITabBarController,
    shouldSelectTab tab: UITab
  ) -> Bool {
    page.send(["type": "tab", "tab": tab.identifier])
    return true
  }

  func tabBarController(
    _ tabBarController: UITabBarController,
    didSelectTab selectedTab: UITab,
    previousTab: UITab?
  ) {
    if let previousTab, previousTab !== selectedTab {
      hosts[previousTab.identifier]?.setToolbarHidden(true, animated: false)
    }
    hostRoot.show(page.web)
    updateBars()
  }
}
