
extension XCTestCase {
  @MainActor
  func measureReplies(read: @escaping @MainActor () -> String) async throws {
    let sample = try NSRegularExpression(pattern: #"(Sample [0-9]+ [a-z]+ at [0-9]+\. Checked versions:)((?: v[0-9]{2})+)(?: Done([0-9]+))?"#)
    var previous = ""
    var lines = [String]()
    var settled = 0
    let deadline = Date().addingTimeInterval(75)
    while Date() < deadline {
      let text = read().split(whereSeparator: \.isWhitespace).joined(separator: " ")
      let now = Int64(Date().timeIntervalSince1970 * 1000)
      let content = text as NSString
      if let match = sample.firstMatch(in: text, range: NSRange(location: 0, length: content.length)) {
        let prefix = content.substring(with: match.range(at: 1))
        let steps = match.range(at: 2).length / 4
        let end = match.range(at: 3)
        let finish = end.location == NSNotFound ? "0" : content.substring(with: end)
        let line = "\(prefix) \(steps) \(finish)"
        if line != previous {
          lines.append("Galley \(now) \(line)")
          previous = line
        }
        settled = prefix.hasPrefix("Sample 20 ") && finish != "0" ? settled + 1 : 0
        if settled == 5 { break }
      }
      try await Task.sleep(nanoseconds: 16_000_000)
    }
    let output = lines.joined(separator: "\n")
    let attachment = XCTAttachment(string: output)
    attachment.name = "GalleySamples"
    attachment.lifetime = .keepAlways
    add(attachment)
    print(output)
    XCTAssertEqual(settled, 5, "Last sample: \(previous)")
  }
}
