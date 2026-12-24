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
  func drag(_ n: String) { note(n); at(60, 600).press(forDuration: 0.05, thenDragTo: at(60, 300), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(2) }
  func testAll() {
    continueAfterFailure = true
    app.launch(); sleep(15); press("GRY"); press("Cover: Shot")
    let f = app.alerts.textFields.firstMatch; XCTAssertTrue(f.waitForExistence(timeout: 60))
    f.typeText(XCUIKeyboardKey.delete.rawValue + "http://localhost:8099/.covercheck/site/t.html"); app.alerts.buttons["Go"].tap(); sleep(45)
    note("col-taps-shared"); press("Links off"); press("Links on"); press("Links off"); press("Links on"); press("App touch on")
    note("DIRECT"); at(60, 330).tap(); sleep(2)   // off the panel: closes it. y 330 = page 268, the video
    note("d-button"); at(60, 100).tap(); sleep(1)
    note("d-link-off"); at(60, 160).tap(); sleep(2)
    note("d-jsnav-off"); at(60, 220).tap(); sleep(2)
    note("d-video-off"); at(60, 290).tap(); sleep(2)
    note("d-iframe"); at(60, 400).tap(); sleep(2)
    note("d-spa-off"); at(60, 565).tap(); sleep(2)
    note("d-type"); at(60, 505).tap(); sleep(3); app.typeText("hello"); sleep(2)
    note("d-keyboard-" + (app.keyboards.count > 0 ? "up-\(Int(app.keyboards.firstMatch.frame.minY))" : "none"))
    note("d-drag-closes"); at(300, 300).press(forDuration: 0.05, thenDragTo: at(300, 180), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(3)
    note("d-keyboard-" + (app.keyboards.count > 0 ? "up-\(Int(app.keyboards.firstMatch.frame.minY))" : "none"))
    drag("d-drag"); for _ in 0..<3 { at(300, 250).press(forDuration: 0.05, thenDragTo: at(300, 700), withVelocity: .fast, thenHoldForDuration: 0) }; sleep(3)
    note("d-longpress"); at(300, 500).press(forDuration: 1.2); sleep(2); at(300, 700).tap(); sleep(2); note("d-keyboard-" + (app.keyboards.count > 0 ? "up" : "none"))
    note("d-col"); press("WEB"); press("Links off"); press("Media off"); sleep(20); note("d-allowed"); at(60, 330).tap(); sleep(2)
    note("d-video-on"); at(60, 290).tap(); sleep(3)
    note("d-pinch"); app.webViews.firstMatch.pinch(withScale: 2, velocity: 2); sleep(3)
    app.webViews.firstMatch.pinch(withScale: 0.3, velocity: -2); sleep(3)
    note("shared-again"); press("WEB"); press("App touch off"); at(200, 330).tap(); sleep(1); drag("s-drag")
    note("s-link-on"); at(60, 160).tap(); sleep(3); note("done")
  }
}
