import UIKit
import WebKit
@main class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?
  func application(_ a: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    window = UIWindow(frame: UIScreen.main.bounds); let vc = UIViewController(); vc.view = HostView(frame: UIScreen.main.bounds)
    window!.rootViewController = vc; window!.makeKeyAndVisible(); return true
  }
}
// Same wiring as ScrayNativeView's.
class HostView: UIView, WKScriptMessageHandler {
  let webView: WKWebView; var cover: ScrayCover?
  override init(frame: CGRect) {
    let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent(); webView = WKWebView(frame: frame, configuration: c)
    super.init(frame: frame)
    webView.configuration.userContentController.add(self, name: "scrayBridge")
    addSubview(webView)
    webView.load(URLRequest(url: URL(string: "http://localhost:8099/.covercheck/site/main.html")!))
  }
  required init?(coder: NSCoder) { fatalError() }
  override func layoutSubviews() { webView.frame = bounds; cover?.layout() }
  override func hitTest(_ p: CGPoint, with e: UIEvent?) -> UIView? {
    let h = cover?.hit(p, with: e); if h == nil && p.y > 300 { send("fetch('/log?apphit=\(Int(p.x)).\(Int(p.y))')") }
    return h ?? super.hitTest(p, with: e) }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    guard let b = m.body as? [String: Any], let id = b["id"] as? String, let action = b["action"] as? String else { return }
    let d = b["payload"] as? [String: Any] ?? [:]
    switch action {
    case "coverSet":
      if d["on"] as? Bool ?? false {
        if cover == nil { let c = ScrayCover(host: self, app: webView); c.onState = { [weak self] i in self?.send("window.scrayCoverState && window.scrayCoverState(\(Self.json(i)));") }; cover = c }
        cover!.turnOn(url: d["url"] as? String ?? "", visible: d["visible"] as? Bool ?? true, links: d["links"] as? Bool ?? false, media: d["media"] as? Bool ?? false)
      } else { cover?.turnOff() }
      resolve(id, cover?.stateInfo ?? [:])
    case "coverAddress":
      cover?.askAddress(over: window!.rootViewController!) { [weak self] w in self?.resolve(id, ["went": w]) }
    case "coverDirect":
      func n(_ k: String) -> CGFloat { CGFloat((d[k] as? NSNumber)?.doubleValue ?? 0) }
      cover?.setDirect(d["on"] as? Bool ?? false ? CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")) : nil); resolve(id, [:])
      let i = webView.scrollView.adjustedContentInset
      send("fetch('/log?direct=\(d["on"] ?? 0).\(Int(n("x"))).\(Int(n("y"))).\(Int(n("w"))).\(Int(n("h")))_inset.\(Int(i.top)).\(Int(i.bottom))_off.\(Int(webView.scrollView.contentOffset.y))')")
    case "coverCmd": cover?.command(d["cmd"] as? String ?? ""); resolve(id, ["success": true])
    default: send("window._scrayReject('\(id)', 'Unknown action: \(action)');")
    }
  }
  static func json(_ o: Any) -> String { String(data: try! JSONSerialization.data(withJSONObject: o), encoding: .utf8)! }
  func resolve(_ id: String, _ r: [String: Any]) { send("window._scrayResolve('\(id)', \(Self.json(r)));") }
  func send(_ s: String) { DispatchQueue.main.async { self.webView.evaluateJavaScript(s) } }
}
