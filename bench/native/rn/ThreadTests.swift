import UIKit
import XCTest

final class ThreadTests: XCTestCase {
    @MainActor
    private func collect(_ view: UIView, _ text: inout [String]) {
        guard !view.isHidden, view.alpha > 0 else { return }
        if let label = view as? UITextView, let window = view.window,
           label.convert(label.bounds, to: window).intersects(window.bounds) {
            text.append(label.text ?? "")
        }
        for child in view.subviews { collect(child, &text) }
    }

    @MainActor
    func testStreamingReply() async throws {
        var started = false
        var text = [String]()
        for _ in 0..<600 {
            text.removeAll()
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                for window in scene.windows { collect(window, &text) }
            }
            let visible = text.joined(separator: " ")
            if visible.contains("Calculating") { started = true }
            if visible.contains("Sixty seconds") && visible.contains("seconds = 60") {
                XCTAssertTrue(started, "Missing partial reply")
                XCTAssertFalse(visible.contains("Calculating"))
                return
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("Partial reply seen: \(started). Last text: \(text)")
    }
}
