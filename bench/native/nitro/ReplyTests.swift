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
    // T3's tiled code block exposes its source as a single VoiceOver element.
    if view.isAccessibilityElement, window.bounds.intersects(view.convert(view.bounds, to: window)),
       let code = view.accessibilityLabel, code.contains("seconds = 60;") {
      return code
    }
    return view.subviews.map(visibleText).joined(separator: "\n")
  }

  func testStreamingReply() async throws {
    var initial = false
    var partial = false
    var settled = 0
    var seen = ""
    for _ in 0..<450 {
      seen = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        .flatMap(\.windows).map(visibleText).joined(separator: "\n")
        .split(whereSeparator: \.isWhitespace).joined(separator: " ")
      if seen.contains("Calculating") { initial = true }
      let answer = seen.contains("Sixty seconds in one minute.")
      if answer && !seen.contains("Verified.") { partial = true }
      settled = answer && seen.contains("Verified.") ? settled + 1 : 0
      if settled == 5 {
        XCTAssertTrue(initial && partial, "Missing draft or stream, initial=\(initial), partial=\(partial)")
        XCTAssertTrue(seen.contains("seconds = 60;"), "Missing accessible code in \(seen)")
        XCTAssertFalse(seen.contains("Calculating"))
        return
      }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    XCTFail("Unsettled reply, initial=\(initial), partial=\(partial), last text=\(seen)")
  }
}
