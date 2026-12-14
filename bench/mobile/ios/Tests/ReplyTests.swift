import UIKit
import WebKit
import XCTest

final class ReplyTests: XCTestCase {
    @MainActor
    func testStreamingReply() async throws {
        let page = try XCTUnwrap(Bundle(for: ReplyTests.self).url(forResource: "reply", withExtension: "html"))
        try await run(page)
    }

    @MainActor
    func testStockTimeline() async throws {
        try await run(XCTUnwrap(URL(string: "http://127.0.0.1:9154/mobile.html?rows=500")))
    }

    @MainActor
    func testGalleyTimeline() async throws {
        try await run(XCTUnwrap(URL(string: "http://127.0.0.1:9153/mobile.html?rows=500")))
    }

    @MainActor
    private func run(_ url: URL) async throws {
        let delegate = try XCTUnwrap(UIApplication.shared.delegate)
        let window = try XCTUnwrap(delegate.window ?? nil)
        let view = WKWebView(frame: window.bounds)
        window.rootViewController?.view.addSubview(view)
        defer { view.removeFromSuperview() }
        if url.isFileURL {
            view.loadFileURL(url, allowingReadAccessTo: url)
        } else {
            view.load(URLRequest(url: url))
        }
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
