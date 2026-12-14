import XCTest
import UIKit

@MainActor
final class ReplyTests: XCTestCase {
  private var table: [UIAccessibilityElement] = []

  private func visibleText(_ view: UIView, in window: UIWindow) -> String {
    guard !view.isHidden, view.alpha > 0 else { return "" }
    var accessible = ""
    if window.bounds.intersects(view.convert(view.bounds, to: window)) {
      if let text = view as? UITextView { return text.text ?? "" }
      if let label = view as? UILabel { return label.text ?? "" }
      // Nitro exposes the table through a separate accessibility element for each row.
      if String(describing: type(of: view)).hasSuffix("TableContainerView"),
         let rows = view.accessibilityElements as? [UIAccessibilityElement] {
        table = rows
        return rows.compactMap { $0.accessibilityLabel }.joined(separator: "\n")
      }
      // T3's tiled code block exposes its source as a single VoiceOver element.
      if view.isAccessibilityElement { accessible = view.accessibilityLabel ?? "" }
    }
    return accessible + "\n" + view.subviews.map { visibleText($0, in: window) }.joined(separator: "\n")
  }

  func testStreamingReply() async throws {
    var initial = false
    var partial = false
    var settled = 0
    var seen = ""
    var windows = [UIWindow]()
    for _ in 0..<450 {
      windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
      table = []
      seen = windows.map { visibleText($0, in: $0) }.joined(separator: "\n")
        .split(whereSeparator: \.isWhitespace).joined(separator: " ")
      if seen.contains("Calculating") { initial = true }
      let answer = seen.contains("Sixty seconds in one minute.")
      if answer && !seen.contains("Verified.") { partial = true }
      settled = answer && seen.contains("Verified.") ? settled + 1 : 0
      if settled == 5 {
        XCTAssertTrue(initial && partial, "Missing draft or stream, initial=\(initial), partial=\(partial)")
        XCTAssertTrue(seen.contains("seconds = 60;"), "Missing accessible code in \(seen)")
        XCTAssertEqual(table.compactMap { $0.accessibilityLabel },
          ["Duration, Seconds", "Minute, 60", "Hour, 3600"], "Visible rows: \(table.count)")
        for (index, row) in table.enumerated() {
          XCTAssertEqual(row.accessibilityTraits.contains(.header), index == 0)
          let frame = row.accessibilityFrameInContainerSpace
          XCTAssertFalse(frame.isEmpty)
          if index > 0 {
            XCTAssertGreaterThanOrEqual(frame.minY, table[index-1].accessibilityFrameInContainerSpace.maxY)
          }
        }
        XCTAssertFalse(seen.contains("Calculating"))
        for _ in 0..<80 {
          table = []
          let edit = windows.map { visibleText($0, in: $0) }.joined(separator: " ")
          if edit.contains("Updated") && table.count == 2 { break }
          try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTAssertEqual(table.compactMap { $0.accessibilityLabel },
          ["Period, Seconds", "Ten minutes, 600"], "Quoted rows: \(table.count)")
        try await measureReplies {
          windows.map { self.visibleText($0, in: $0) }.joined(separator: " ")
        }
        return
      }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    var hierarchy = [String]()
    func describe(_ view: UIView, depth: Int) {
      guard hierarchy.count < 60 else { return }
      let state = view.isHidden || view.alpha == 0 ? "hidden" : "visible"
      hierarchy.append("\(depth) \(type(of: view)) \(state) \(view.frame)")
      for child in view.subviews { describe(child, depth: depth + 1) }
    }
    for window in windows { describe(window, depth: 0) }
    XCTFail("Unsettled reply, initial=\(initial), partial=\(partial), last text=\(seen.prefix(600))\n\(hierarchy.joined(separator: "\n"))")
  }
}
