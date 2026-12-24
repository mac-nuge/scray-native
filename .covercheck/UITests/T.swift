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
    press("App touch on"); note("app-off")
    at(60, 100).tap(); sleep(1)
    drag("drag-off"); note("flick-off"); at(60, 600).press(forDuration: 0.02, thenDragTo: at(60, 300), withVelocity: .fast, thenHoldForDuration: 0); sleep(3)
    drag("drag-row-off"); note("drag-from-bottom-row"); at(60, 790).press(forDuration: 0.05, thenDragTo: at(60, 590), withVelocity: .slow, thenHoldForDuration: 0.3); sleep(2)
    press("WEB"); press("App touch off"); note("app-on-again"); at(200, 330).tap(); sleep(1)
    drag("drag-on"); note("done")
  }
}
