import XCTest
final class T: XCTestCase {
  let app = XCUIApplication()
  func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  func note(_ s: String) { let e = expectation(description: s); URLSession.shared.dataTask(with: URL(string: "http://localhost:8099/log?test=" + s)!) { _, _, _ in e.fulfill() }.resume(); wait(for: [e], timeout: 5) }
  func shot(_ n: String) { note("shot-" + n); let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = n; a.lifetime = .keepAlways; add(a); try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(n).png")) }
  func press(_ label: String) {
    let q = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    XCTAssertTrue(q.waitForExistence(timeout: 10), label); q.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(1)
  }
  func testAll() {
    continueAfterFailure = true
    app.launch(); sleep(8); shot("00-start")
    press("GRY"); shot("01-panel")
    press("Cover: Shot"); sleep(1); shot("02-address")
    let f = app.alerts.textFields.firstMatch; XCTAssertTrue(f.waitForExistence(timeout: 5))
    f.typeText(XCUIKeyboardKey.delete.rawValue + "http://localhost:8099/.covercheck/site/t.html"); app.alerts.buttons["Go"].tap(); sleep(4); shot("03-web50")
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
    note("links-on"); press("GRY"); press("Links off"); press("Media off"); sleep(3); shot("08-enabled")
    at(200, 330).tap(); sleep(1)
    note("tap-video-on"); at(60, 290).tap(); sleep(2); shot("09-video")
    note("tap-link-on"); at(60, 160).tap(); sleep(3); shot("10-linked")
    note("web100"); press("GRY"); app.webViews.sliders.firstMatch.adjust(toNormalizedSliderPosition: 1); sleep(1); shot("11-web100")
    note("off"); press("Cover: Web"); sleep(2); shot("12-off")
  }
}
