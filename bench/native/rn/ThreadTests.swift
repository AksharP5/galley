import UIKit
import XCTest

final class ThreadTests: XCTestCase {
    @MainActor
    private func collect(_ view: UIView, _ text: inout [String]) {
        guard !view.isHidden, view.alpha > 0 else { return }
        if let window = view.window, view.convert(view.bounds, to: window).intersects(window.bounds) {
            if let paragraph = view as? UITextView {
                text.append(paragraph.text ?? "")
            }
            // T3 draws code in tiles. VoiceOver reads the code and its actions from the container.
            if view.isAccessibilityElement, let actions = view.accessibilityCustomActions,
               let code = view.accessibilityLabel, code.contains("seconds = 60") {
                text.append(code)
                text.append(contentsOf: actions.map(\.name))
            }
        }
        for child in view.subviews { collect(child, &text) }
    }

    @MainActor
    func testStreamingReply() async throws {
        var started = false
        var streamed = false
        var settled = 0
        var text = [String]()
        for _ in 0..<600 {
            text.removeAll()
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                for window in scene.windows { collect(window, &text) }
            }
            let visible = text.joined(separator: " ")
            if visible.contains("Calculating") { started = true }
            let paragraph = visible.contains("Sixty seconds")
            let code = visible.contains("seconds = 60")
            if paragraph && !code { streamed = true }
            settled = paragraph && code ? settled + 1 : 0
            if settled == 5 {
                XCTAssertTrue(started && streamed, "Missing partial reply")
                XCTAssertTrue(text.contains("Wrap lines"), "Missing code wrap action")
                XCTAssertTrue(text.contains("Copy"), "Missing code copy action")
                XCTAssertFalse(visible.contains("Calculating"))
                try await measureReplies {
                    text.removeAll()
                    for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                        for window in scene.windows { self.collect(window, &text) }
                    }
                    return text.joined(separator: " ")
                }
                return
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("Partial reply seen: \(started). Last text: \(text)")
    }
}
