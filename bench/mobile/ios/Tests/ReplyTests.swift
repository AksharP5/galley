import UIKit
import WebKit
import XCTest

final class ReplyTests: XCTestCase {
    @MainActor
    func testStreamingReply() async throws {
        let delegate = try XCTUnwrap(UIApplication.shared.delegate)
        let window = try XCTUnwrap(delegate.window ?? nil)
        let view = WKWebView(frame: window.bounds)
        window.rootViewController?.view.addSubview(view)
        defer { view.removeFromSuperview() }
        let page = try XCTUnwrap(Bundle(for: ReplyTests.self).url(forResource: "reply", withExtension: "html"))
        view.loadFileURL(page, allowingReadAccessTo: page)
        let deadline = Date().addingTimeInterval(75)
        while Date() < deadline {
            try await Task.sleep(for: .milliseconds(100))
            if let title = view.title, title == "passed" || title.hasPrefix("failed") {
                XCTAssertEqual(title, "passed")
                return
            }
        }
        XCTFail("Streaming did not finish, page title \(view.title ?? "missing")")
    }
}
