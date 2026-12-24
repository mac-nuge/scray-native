import XCTest
final class T: XCTestCase {
  let app = XCUIApplication()
  func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  func note(_ s: String) { let e = expectation(description: s); URLSession.shared.dataTask(with: URL(string: "http://localhost:8099/log?test=" + s)!) { _, _, _ in e.fulfill() }.resume(); wait(for: [e], timeout: 5) }
  func shot(_ n: String) { if ["03-web50", "05-dragged", "11-web100", "12-off"].contains(n) { colours("shot-" + n) } else { note("at-" + n) } }
  // Colours down the screen at x=300 (clear of the buttons), as text in the log.
  func colours(_ n: String) {
    guard let im = XCUIScreen.main.screenshot().image.cgImage else { note("NOSHOT-" + n); return }; let sc = CGFloat(im.width) / 402
    var out = n
    for (x, y) in [(300, 20), (300, 90), (120, 90), (120, 290), (300, 500)] as [(CGFloat, CGFloat)] {
      var px = [UInt8](repeating: 0, count: 4)
      let c = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
      c.draw(im, in: CGRect(x: -x * sc, y: -(CGFloat(im.height) - y * sc - 1), width: CGFloat(im.width), height: CGFloat(im.height)))
      out += "_(\(Int(x)).\(Int(y)))\(px[0]).\(px[1]).\(px[2])"
    }
    note(out)
  }
  func press(_ label: String) {
    let q = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    if !q.waitForExistence(timeout: 120) { print("TREE", app.debugDescription); note("MISSING-" + label.replacingOccurrences(of: " ", with: "-").replacingOccurrences(of: ":", with: "")); XCTFail(label); return }; q.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(1)
  }
  func testAll() {
    continueAfterFailure = true
    app.launch(); sleep(5); shot("00-start")
    press("GRY"); shot("01-panel")
    press("Cover: Shot"); sleep(1); shot("02-address")
    let f = app.alerts.textFields.firstMatch; XCTAssertTrue(f.waitForExistence(timeout: 60))
    f.typeText(XCUIKeyboardKey.delete.rawValue + "http://localhost:8099/.covercheck/site/t.html"); app.alerts.buttons["Go"].tap(); sleep(45); shot("03-web50")
    at(200, 330).tap(); sleep(1)           // closes the panel, and taps the browser too
    note("tap-button"); at(60, 100).tap(); sleep(1)
    note("tap-link"); at(60, 160).tap(); sleep(2)
    note("tap-jsnav"); at(60, 220).tap(); sleep(2)
    note("tap-video"); at(60, 290).tap(); sleep(2)
    note("tap-iframe"); at(60, 400).tap(); sleep(2)
    shot("04-after-taps")
    note("drag"); at(60, 600).press(forDuration: 0.05, thenDragTo: at(60, 300), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(1); shot("05-dragged")
    note("flick"); at(60, 600).press(forDuration: 0.02, thenDragTo: at(60, 300), withVelocity: .fast, thenHoldForDuration: 0); sleep(3); shot("06-flicked")
    note("flick-back"); for _ in 0..<4 { at(60, 200).press(forDuration: 0.02, thenDragTo: at(60, 650), withVelocity: .fast, thenHoldForDuration: 0) }; sleep(3); shot("07-top")
    note("links-on"); press("GRY"); press("Links off"); press("Media off"); sleep(15); shot("08-enabled")
    at(200, 330).tap(); sleep(1)
    note("tap-video-on"); at(60, 290).tap(); sleep(2); shot("09-video")
    note("tap-link-on"); at(60, 160).tap(); sleep(10); shot("10-linked")
    note("web100"); press("GRY"); let sl = app.webViews.sliders.firstMatch; sl.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.2, thenDragTo: sl.coordinate(withNormalizedOffset: CGVector(dx: 1.3, dy: 0.5))); sleep(1); shot("11-web100")
    note("off"); press("Cover: Web"); sleep(2); shot("12-off")
  }
}
