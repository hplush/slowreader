import UIKit

@MainActor
enum Haptics {
  static let primitives: [String: UIImpactFeedbackGenerator.FeedbackStyle] = [
    "click": .medium,
    "lowTick": .soft,
    "thud": .heavy,
    "tick": .light
  ]

  static func play(_ steps: [HapticStep]) {
    var delay = 0.0
    for step in steps {
      guard let style = primitives[step.primitive] else { continue }
      delay += step.delay / 1000
      let generator = UIImpactFeedbackGenerator(style: style)
      generator.prepare()
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
        generator.impactOccurred(intensity: step.scale)
      }
    }
  }
}
