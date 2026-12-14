import XCTest
import UIKit

@MainActor
final class ReplyTests: XCTestCase {
  private func visibleText(_ view: UIView) -> String {
    guard !view.isHidden, view.alpha > 0, let window = view.window else { return "" }
    if let text = view as? UITextView, window.bounds.intersects(view.convert(view.bounds, to: window)) {
      return text.text ?? ""
    }
    if let label = view as? UILabel, window.bounds.intersects(view.convert(view.bounds, to: window)) {
      return label.text ?? ""
    }
    return view.subviews.map(visibleText).joined(separator: "\n")
  }

  func testStreamingReply() async throws {
    var partial = false
    var seen = ""
    for _ in 0..<450 {
      seen = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        .flatMap(\.windows).map(visibleText).joined(separator: "\n")
      if seen.contains("GalleyStart The build") && !seen.contains("GalleyComplete") { partial = true }
      if partial && seen.contains("GalleyStart The build passed. Run pnpm test to check the remaining changes. GalleyComplete") { return }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    XCTFail("Saw partial reply: \(partial). Last text: \(seen)")
  }
}
