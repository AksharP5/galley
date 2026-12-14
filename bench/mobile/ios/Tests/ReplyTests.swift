import UIKit
import WebKit
import XCTest

final class ReplyTests: XCTestCase {
    @MainActor
    func testStreamingReply() async throws {
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 680))
        window.rootViewController = UIViewController()
        let view = WKWebView(frame: window.bounds)
        window.rootViewController?.view.addSubview(view)
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        let page = try XCTUnwrap(Bundle.module.url(forResource: "reply", withExtension: "html"))
        view.loadFileURL(page, allowingReadAccessTo: page)
        let deadline = Date().addingTimeInterval(20)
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
