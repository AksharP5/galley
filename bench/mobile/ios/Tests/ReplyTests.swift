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
    func testTimelines() async throws {
        for round in 0..<10 {
            for port in round.isMultiple(of: 2) ? [9154, 9153] : [9153, 9154] {
                let url = try XCTUnwrap(URL(string: "http://127.0.0.1:\(port)/mobile.html?rows=500"))
                try await run(url)
            }
        }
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
            guard let title = view.title else { continue }
            if title.hasPrefix("failed") { return XCTFail(title) }
            if url.isFileURL && title == "passed" { return }
            if !url.isFileURL && title.hasPrefix("sample ") {
                print(title)
                return
            }
        }
        XCTFail("Streaming did not finish, page title \(view.title ?? "missing")")
    }
}
