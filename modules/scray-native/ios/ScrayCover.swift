import UIKit
import UIKit.UIGestureRecognizerSubclass
import WebKit

// ScrayCover (native 15.256) - the web cover: a very basic browser sharing the
// screen with the app, in place of the COL panel's screenshot.
//
// WHERE IT SITS: BEHIND the app's own web view, which goes see-through while
// the cover is on. disguise.js fades the page by the Web slider, and
// page-at-(1 - a) over browser is the same picture as browser-at-a over page.
// This way round the COL panel, which must never fade, stays solid and
// tappable, and every touch reaches the app exactly as it always did.
//
// HOW ONE TOUCH DRIVES BOTH: the app gets the real touch. ScrayTouchMirror
// watches it without ever recognising anything, so it cannot delay or cancel
// what the app does with it. Drags and flicks move the browser's scroll view;
// a short tap is replayed into the page as a click at the same spot.
//
// APP TOUCH OFF (native 15.258): touches go straight to the browser instead -
// typing, pinch and long press included - everywhere but the COL panel, whose
// place on screen disguise.js keeps us told of.
//
// Links and media are off unless the COL panel turns them on.

// MARK: - Watching touches

/// Never leaves .possible while a finger is down, so it neither prevents nor is
/// prevented by the web view's own recognisers.
final class ScrayTouchMirror: UIGestureRecognizer {
    var onDown: (() -> Void)?
    var onDownAt: ((_ at: CGPoint) -> Void)?
    /// Finger movement since the last call, where it is, and whether this is
    /// the first of the drag.
    var onDrag: ((_ delta: CGPoint, _ at: CGPoint, _ first: Bool) -> Void)?
    /// Finger speed as it lifted, in points a second.
    var onLift: ((_ velocity: CGPoint) -> Void)?
    var onTap: ((_ at: CGPoint) -> Void)?

    private let slop: CGFloat = 8            // ⚙️ further than this is a drag, not a tap
    private let tapMax: TimeInterval = 0.4   // ⚙️ longer than this is a long press

    private var finger: UITouch?
    private var startPoint = CGPoint.zero
    private var startTime: TimeInterval = 0
    private var last = CGPoint.zero
    private var dragging = false
    private var samples: [(t: TimeInterval, p: CGPoint)] = []

    init() {
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    override func shouldRequireFailure(of other: UIGestureRecognizer) -> Bool { false }
    override func shouldBeRequiredToFail(by other: UIGestureRecognizer) -> Bool { false }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        // A second finger makes it a pinch, which belongs to the app alone.
        guard finger == nil, touches.count == 1, let t = touches.first,
              (event.touches(for: self)?.count ?? 1) == 1 else {
            finger = nil
            return
        }
        finger = t
        startPoint = t.location(in: view)
        startTime = t.timestamp
        last = startPoint
        dragging = false
        samples = [(t.timestamp, startPoint)]
        onDown?()
        onDownAt?(startPoint)
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let t = finger, touches.contains(t) else { return }
        let p = t.location(in: view)
        var first = false
        if !dragging {
            guard hypot(p.x - startPoint.x, p.y - startPoint.y) > slop else { return }
            dragging = true
            first = true
        }
        onDrag?(CGPoint(x: p.x - last.x, y: p.y - last.y), p, first)
        last = p
        samples.append((t.timestamp, p))
        samples.removeAll { t.timestamp - $0.t > 0.1 }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        if let t = finger, touches.contains(t) {
            finger = nil
            if dragging {
                samples.removeAll { t.timestamp - $0.t > 0.1 }
                var v = CGPoint.zero
                if let a = samples.first, let b = samples.last, b.t - a.t > 0.01 {
                    let dt = CGFloat(b.t - a.t)
                    v = CGPoint(x: (b.p.x - a.p.x) / dt, y: (b.p.y - a.p.y) / dt)
                }
                onLift?(v)
            } else if t.timestamp - startTime < tapMax {
                onTap?(startPoint)
            }
        }
        finishIfLifted(event)
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        if let t = finger, touches.contains(t) { finger = nil }
        finishIfLifted(event)
    }

    private func finishIfLifted(_ event: UIEvent) {
        let down = (event.touches(for: self) ?? []).contains { $0.phase != .ended && $0.phase != .cancelled }
        if !down { state = .failed }
    }

    override func reset() {
        super.reset()
        finger = nil
        dragging = false
        samples = []
    }
}

// MARK: - The cover

final class ScrayCover: NSObject, WKNavigationDelegate, WKUIDelegate {
    private weak var host: UIView?
    private weak var app: WKWebView?
    /// Told whenever the address changes or a load fails.
    var onState: (([String: Any]) -> Void)?

    private let backing = UIView()
    private let mirror = ScrayTouchMirror()
    private var web: WKWebView?
    private var watches: [NSKeyValueObservation] = []

    private var links = false
    private var media = false
    private var visible = false

    private var keyboardWatch: NSObjectProtocol?

    /// App touch off: where the COL panel is, in the host's own points. Touches
    /// anywhere else are the browser's. nil = shared touches, as normal.
    private var directExcept: CGRect?

    /// The app's own web view's look, put back when the cover goes.
    private var appColours: (view: UIColor?, scroll: UIColor?)?

    /// This touch is on the COL panel's row (disguise.js says so on
    /// touchstart): the browser ignores it.
    private var held = false
    private var touchNumber = 0

    private var lastTapAt = Date.distantPast
    /// Between asking for a page and its first byte being shown, so a site's
    /// own redirects are never mistaken for something a tap did.
    private var arriving = false
    private var lastCrashAt = Date.distantPast
    private var lastError = ""

    private var glide: CADisplayLink?
    private var glideVelocity = CGPoint.zero
    private var glideAt = CGPoint.zero
    private var glideLast: CFTimeInterval = 0

    /// Our own script world: the page can't see or call what is in it.
    private static let world = WKContentWorld.world(name: "scrayCover")

    init(host: UIView, app: WKWebView) {
        self.host = host
        self.app = app
        super.init()
        backing.backgroundColor = .white
        backing.isUserInteractionEnabled = false
        backing.clipsToBounds = true

        // Keyboard gone, box left: still focused, it would bring the keyboard
        // back - over the COL panel - at the next touch anywhere on the page.
        keyboardWatch = NotificationCenter.default.addObserver(
            forName: UIResponder.keyboardDidHideNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self, self.directExcept != nil else { return }
            self.js("leave()")
        }

        mirror.onDown = { [weak self] in
            guard let self else { return }
            self.held = false
            self.touchNumber += 1
            self.stopGlide()
        }
        mirror.onDownAt = { [weak self] at in
            guard let self, let col = self.directExcept, !col.contains(at) else { return }
            // The page can't see this one, and a touch off an open panel closes it.
            self.app?.evaluateJavaScript("window.scrayCoverTouched && window.scrayCoverTouched(); null")
        }
        mirror.onDrag = { [weak self] delta, at, first in
            guard let self, self.live, !self.held else { return }
            self.scroll(by: delta, at: at, first: first)
        }
        mirror.onLift = { [weak self] v in
            guard let self, self.live, !self.held else { return }
            self.startGlide(v)
        }
        mirror.onTap = { [weak self] at in
            guard let self else { return }
            if let col = self.directExcept {
                // The browser has had the real tap. Only noted, for links off.
                if !col.contains(at) { self.lastTapAt = Date() }
                return
            }
            guard self.live else { return }
            let n = self.touchNumber
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) {
                // Ask the page whether that touch was on its COL row, rather than
                // trust a hold to have arrived: a busy page sends it late, and the
                // tap landed on the web page as well (native 15.258). The answer
                // waits its turn behind the touch itself, so it can't be early.
                self.app?.evaluateJavaScript("!!(window.scrayCoverOwnsTouch && window.scrayCoverOwnsTouch())") { answer, _ in
                    if (answer as? Bool) == true { return }
                    guard self.live, !(self.held && self.touchNumber == n) else { return }
                    self.tap(at)
                }
            }
        }
    }

    /// The browser is following the app's touches.
    private var live: Bool { web != nil && visible && directExcept == nil }

    deinit {
        if let keyboardWatch { NotificationCenter.default.removeObserver(keyboardWatch) }
    }

    // MARK: App touch off

    /// `col` is the COL panel's box as the page measures it; nil ends it. The
    /// page's own box starts below the clock, hence the inset.
    func setDirect(_ col: CGRect?) {
        let was = directExcept != nil
        if let col, let app, web != nil, col.width > 0, col.height > 0 {
            let inset = app.scrollView.adjustedContentInset
            directExcept = col.offsetBy(dx: inset.left, dy: inset.top).insetBy(dx: -6, dy: -6)
        } else {
            directExcept = nil
        }
        stopGlide()
        applyDirect()
        if was && directExcept == nil { web?.endEditing(true) }
    }

    private func applyDirect() {
        let on = directExcept != nil && visible
        backing.isUserInteractionEnabled = on
        web?.isUserInteractionEnabled = on
    }

    /// The host asks this first for every touch. nil = the app's, as usual.
    func hit(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        guard let col = directExcept, visible, let web, let host, !col.contains(p) else { return nil }
        // Above the browser's top edge (behind the clock) there is nothing to
        // touch, and the app isn't to have it either.
        return web.hitTest(web.convert(p, from: host), with: event) ?? backing
    }

    // MARK: On / off

    /// `url` is only used when there is no browser yet; after that the browser
    /// knows better than the page where it is.
    func turnOn(url: String, visible: Bool, links: Bool, media: Bool) {
        guard let host else { return }
        let linksChanged = links != self.links
        self.links = links
        if backing.superview == nil {
            host.insertSubview(backing, at: 0)
            host.addGestureRecognizer(mirror)
        }
        // What media may do is fixed when a web view is made, so changing it
        // means a new one on the same page.
        if web == nil || media != self.media {
            let target = web?.url ?? Self.address(from: url)
            dropWeb()
            self.media = media
            makeWeb()
            if let target { go(target) }
        } else if linksChanged, let web {
            // For the pages to come, and the one that is up.
            addScripts(to: web.configuration.userContentController)
            js("allow(\(links),\(media))")
        }
        self.visible = visible
        applyDirect()
        backing.isHidden = !visible
        web?.setAllMediaPlaybackSuspended(!visible, completionHandler: nil)
        setAppClear(visible)
        layout()
    }

    func turnOff() {
        setDirect(nil)
        dropWeb()
        visible = false
        backing.removeFromSuperview()
        host?.removeGestureRecognizer(mirror)
        setAppClear(false)
    }

    private func setAppClear(_ clear: Bool) {
        guard let app else { return }
        if clear {
            guard appColours == nil else { return }
            appColours = (app.backgroundColor, app.scrollView.backgroundColor)
            app.isOpaque = false
            app.backgroundColor = .clear
            app.scrollView.backgroundColor = .clear
        } else if let was = appColours {
            appColours = nil
            app.isOpaque = true
            app.backgroundColor = was.view
            app.scrollView.backgroundColor = was.scroll
        }
    }

    func layout() {
        guard let host, backing.superview != nil else { return }
        backing.frame = host.bounds
        // Clear of the clock and the notch, as in Safari. The strip behind
        // them takes the page's own colour (tintBacking).
        let s = host.safeAreaInsets
        web?.frame = host.bounds.inset(by: UIEdgeInsets(top: s.top, left: s.left, bottom: 0, right: s.right))
    }

    private func dropWeb() {
        watches = []
        web?.navigationDelegate = nil
        web?.uiDelegate = nil
        web?.stopLoading()
        web?.removeFromSuperview()
        web = nil
    }

    private func makeWeb() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = false
        config.mediaTypesRequiringUserActionForPlayback = media ? [] : .all
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        // As the in-app browser: reads as ordinary Mobile Safari.
        config.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"
        addScripts(to: config.userContentController)

        let w = WKWebView(frame: backing.bounds, configuration: config)
        w.navigationDelegate = self
        w.uiDelegate = self
        w.isUserInteractionEnabled = directExcept != nil
        // A long press on a link would otherwise peek at it, links off or not.
        w.allowsLinkPreview = false
        w.scrollView.contentInsetAdjustmentBehavior = .never
        w.scrollView.scrollsToTop = false
        // The keyboard sits over the COL panel, the way out of app touch off, so
        // moving the page puts it away.
        w.scrollView.keyboardDismissMode = .onDrag
        backing.addSubview(w)
        web = w
        // The colours arrive with the first paint, after the page has loaded.
        watches = [
            w.observe(\.url) { [weak self] _, _ in DispatchQueue.main.async { self?.tellState() } },
            w.observe(\.canGoBack) { [weak self] _, _ in DispatchQueue.main.async { self?.tellState() } },
            w.observe(\.canGoForward) { [weak self] _, _ in DispatchQueue.main.async { self?.tellState() } },
            w.observe(\.themeColor) { [weak self] _, _ in DispatchQueue.main.async { self?.tintBacking() } },
            w.observe(\.underPageBackgroundColor) { [weak self] _, _ in DispatchQueue.main.async { self?.tintBacking() } }
        ]
    }

    private func addScripts(to c: WKUserContentController) {
        c.removeAllUserScripts()
        c.addUserScript(WKUserScript(source: Self.touchJS + "\nwindow.__scrayCover.allow(\(links),\(media));",
                                     injectionTime: .atDocumentStart, forMainFrameOnly: false, in: Self.world))
        c.addUserScript(WKUserScript(source: media ? Self.mediaOnJS : Self.mediaOffJS,
                                     injectionTime: .atDocumentStart, forMainFrameOnly: false, in: .page))
    }

    // MARK: Going places

    /// The in-app browser's rule: an address as typed, a bare host gets
    /// https://, anything else is a search.
    static func address(from text: String) -> URL? {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { return nil }
        if let u = URL(string: t), let s = u.scheme?.lowercased(), s == "http" || s == "https", u.host != nil {
            return u
        }
        if !t.contains(" "), t.contains("."), let u = URL(string: "https://" + t), u.host != nil {
            return u
        }
        var c = URLComponents(string: "https://www.google.com/search")
        c?.queryItems = [URLQueryItem(name: "q", value: t)]
        return c?.url
    }

    private func go(_ url: URL) {
        lastTapAt = .distantPast
        lastError = ""
        arriving = true
        web?.load(URLRequest(url: url))
    }

    /// The address box - a native one, so the app's keyboard handling and the
    /// panel's place at the bottom of the screen don't come into it.
    func askAddress(over top: UIViewController, done: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: "Web cover", message: "Address or search", preferredStyle: .alert)
        alert.addTextField { [weak self] f in
            f.text = self?.web?.url?.absoluteString
            f.placeholder = "example.com"
            f.keyboardType = .webSearch
            f.autocapitalizationType = .none
            f.autocorrectionType = .no
            f.clearButtonMode = .always
            f.returnKeyType = .go
        }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(false) })
        let goAction = UIAlertAction(title: "Go", style: .default) { [weak self, weak alert] _ in
            guard let self, self.web != nil,
                  let url = Self.address(from: alert?.textFields?.first?.text ?? "") else { done(false); return }
            self.go(url)
            done(true)
        }
        alert.addAction(goAction)
        alert.preferredAction = goAction
        top.present(alert, animated: true) { [weak alert] in
            alert?.textFields?.first?.selectAll(nil)
        }
    }

    func command(_ cmd: String) {
        switch cmd {
        case "hold":
            held = true
            stopGlide()
        case "back":
            lastTapAt = .distantPast
            web?.goBack()
        case "forward":
            lastTapAt = .distantPast
            web?.goForward()
        case "reload":
            lastTapAt = .distantPast
            lastError = ""
            if web?.url != nil { web?.reload() }
        default:
            break
        }
    }

    var stateInfo: [String: Any] {
        ["url": web?.url?.absoluteString ?? "",
         "canGoBack": web?.canGoBack ?? false,
         "canGoForward": web?.canGoForward ?? false,
         "error": lastError]
    }

    private func tellState() { onState?(stateInfo) }

    // MARK: Scrolling

    private func limits(_ s: UIScrollView) -> CGPoint {
        CGPoint(x: max(0, s.contentSize.width - s.bounds.width),
                y: max(0, s.contentSize.height - s.bounds.height))
    }

    /// Moves the page by a finger's movement. False once it is hard against
    /// its ends, so a glide knows to stop.
    @discardableResult
    private func scroll(by d: CGPoint, at p: CGPoint, first: Bool) -> Bool {
        guard let web else { return false }
        glideAt = p
        let s = web.scrollView
        let most = limits(s)
        if most.x < 2 && most.y < 2 {
            // The page itself doesn't scroll - something inside it may.
            let at = pagePoint(p)
            let z = max(s.zoomScale, 0.01)
            js("scroll(\(at.x),\(at.y),\(-d.x / z),\(-d.y / z),\(first))")
            return true
        }
        let to = CGPoint(x: min(max(s.contentOffset.x - d.x, 0), most.x),
                         y: min(max(s.contentOffset.y - d.y, 0), most.y))
        guard to != s.contentOffset else { return false }
        s.contentOffset = to
        return true
    }

    private func startGlide(_ v: CGPoint) {
        stopGlide()
        guard hypot(v.x, v.y) > 80 else { return }
        glideVelocity = v
        glideLast = 0
        let link = CADisplayLink(target: self, selector: #selector(glideStep))
        link.add(to: .main, forMode: .common)
        glide = link
    }

    private func stopGlide() {
        glide?.invalidate()
        glide = nil
    }

    @objc private func glideStep(_ link: CADisplayLink) {
        defer { glideLast = link.timestamp }
        guard live else { stopGlide(); return }
        guard glideLast > 0 else { return }
        let dt = min(link.timestamp - glideLast, 0.05)
        // The same rate a UIScrollView slows at.
        let keep = CGFloat(pow(Double(UIScrollView.DecelerationRate.normal.rawValue), dt * 1000))
        glideVelocity = CGPoint(x: glideVelocity.x * keep, y: glideVelocity.y * keep)
        let moved = scroll(by: CGPoint(x: glideVelocity.x * CGFloat(dt), y: glideVelocity.y * CGFloat(dt)),
                           at: glideAt, first: false)
        if !moved || hypot(glideVelocity.x, glideVelocity.y) < 12 { stopGlide() }
    }

    // MARK: Taps

    /// Where a point on the screen is on the page, in the page's own pixels.
    private func pagePoint(_ p: CGPoint) -> CGPoint {
        guard let web else { return p }
        let z = max(web.scrollView.zoomScale, 0.01)
        return CGPoint(x: (p.x - web.frame.minX) / z, y: (p.y - web.frame.minY) / z)
    }

    private func tap(_ p: CGPoint) {
        guard let web, web.frame.contains(p) else { return }
        lastTapAt = Date()
        let at = pagePoint(p)
        js("tap(\(at.x),\(at.y),\(links),\(media))")
    }

    private func js(_ call: String) {
        web?.evaluateJavaScript("window.__scrayCover && window.__scrayCover.\(call); null",
                                in: nil, in: Self.world, completionHandler: nil)
    }

    /// Runs in every frame, in our own world. A tap over an iframe is passed
    /// down to the copy inside it, which makes the same checks there.
    private static let touchJS = """
    (function () {
      if (window.__scrayCover) return;
      var scroller = null;
      function under(x, y) {
        var el = document.elementFromPoint(x, y);
        while (el && el.shadowRoot) {
          var inner = el.shadowRoot.elementFromPoint(x, y);
          if (!inner || inner === el) break;
          el = inner;
        }
        return el;
      }
      function up(el) {
        if (el.parentElement) return el.parentElement;
        var r = el.getRootNode && el.getRootNode();
        return (r && r.host) || null;
      }
      function find(el, sel) {
        for (; el; el = up(el)) if (el.matches && el.matches(sel)) return el;
        return null;
      }
      function isLink(el) {
        var a = find(el, 'a[href], area[href], [role="link"]');
        if (!a) return false;
        var h = a.getAttribute('href');
        // A bare # or javascript: is a button dressed as a link.
        return h === null || !(h.trim() === '#' || /^\\s*javascript:/i.test(h));
      }
      // What the COL panel allows, for touches the browser gets for itself (app
      // touch off). Passed on to the frames inside.
      var links = false, media = false;
      function allow(l, m) {
        links = l; media = m;
        for (var i = 0; i < window.frames.length; i++) {
          try { window.frames[i].postMessage({ __scrayCoverAllow: 1, links: l, media: m }, '*'); } catch (e) {}
        }
      }
      function leave() {
        var a = document.activeElement;
        if (a && a !== document.body && a.blur) a.blur();
        for (var i = 0; i < window.frames.length; i++) {
          try { window.frames[i].postMessage({ __scrayCoverLeave: 1 }, '*'); } catch (e) {}
        }
      }
      function refuse(e) {
        if (links && media) return;
        var el = (e.composedPath && e.composedPath()[0]) || e.target;
        if (el && el.nodeType === 3) el = el.parentElement;
        if (!el || el.nodeType !== 1) return;
        var stop = (!media && find(el, 'video, audio, object, embed')) || (!links && e.type === 'click' && isLink(el));
        if (!stop) return;
        e.stopImmediatePropagation();
        // Not touchstart or touchmove: a scroll may begin on a video.
        if (e.cancelable && (e.type === 'click' || e.type === 'touchend')) e.preventDefault();
      }
      ['click', 'touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].forEach(function (t) {
        window.addEventListener(t, refuse, { capture: true, passive: t === 'touchstart' });
      });
      // Pinched in, what is on screen starts part-way across the page.
      function pinned(x, y) {
        var v = window === window.top && window.visualViewport;
        return v ? [x + v.offsetLeft, y + v.offsetTop] : [x, y];
      }
      function tap(x, y, links, media) {
        var at = pinned(x, y); x = at[0]; y = at[1];
        var el = under(x, y);
        if (!el) return;
        if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
          var r = el.getBoundingClientRect();
          if (el.contentWindow) el.contentWindow.postMessage({ __scrayCoverTap: 1,
            x: x - r.left - el.clientLeft, y: y - r.top - el.clientTop, links: links, media: media }, '*');
          return;
        }
        if (!links && isLink(el)) return;
        if (!media && find(el, 'video, audio, object, embed')) return;
        [['pointerdown', 1], ['mousedown', 1], ['pointerup', 0], ['mouseup', 0], ['click', 0]].forEach(function (t) {
          var P = t[0].indexOf('pointer') === 0;
          var o = { bubbles: true, cancelable: true, composed: true, view: window,
                    clientX: x, clientY: y, button: 0, buttons: t[1], detail: 1 };
          if (P) { o.pointerId = 1; o.pointerType = 'touch'; o.isPrimary = true; }
          el.dispatchEvent(P ? new PointerEvent(t[0], o) : new MouseEvent(t[0], o));
        });
      }
      function scroll(x, y, dx, dy, first) {
        if (first) {
          var at = pinned(x, y);
          scroller = null;
          for (var el = under(at[0], at[1]); el; el = up(el)) {
            if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { scroller = el; break; }
          }
        }
        if (scroller) scroller.scrollBy({ left: dx, top: dy, behavior: 'instant' });
      }
      window.addEventListener('message', function (e) {
        var d = e.data;
        if (!d || !(d.__scrayCoverTap === 1 || d.__scrayCoverAllow === 1 || d.__scrayCoverLeave === 1)
            || window === window.top || e.source !== window.parent) return;
        e.stopImmediatePropagation();
        if (d.__scrayCoverLeave === 1) { leave(); return; }
        if (d.__scrayCoverAllow === 1) { allow(!!d.links, !!d.media); return; }
        tap(d.x, d.y, !!d.links, !!d.media);
      }, true);
      window.__scrayCover = { tap: tap, scroll: scroll, allow: allow, leave: leave };
    })();
    """

    /// Media off: nothing plays, whatever starts it.
    private static let mediaOffJS = """
    (function () {
      try {
        HTMLMediaElement.prototype.play = function () {
          return Promise.reject(new DOMException('Media is off', 'NotAllowedError'));
        };
      } catch (e) {}
      document.addEventListener('play', function (e) { try { e.target.pause(); } catch (x) {} }, true);
    })();
    """

    /// Media on: keep it in the page. An iPhone sends a video without
    /// playsinline full screen, over the app.
    private static let mediaOnJS = """
    (function () {
      try {
        var play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          try { this.setAttribute('playsinline', ''); } catch (e) {}
          return play.apply(this, arguments);
        };
      } catch (e) {}
      document.addEventListener('loadstart', function (e) {
        try { e.target.setAttribute('playsinline', ''); } catch (x) {}
      }, true);
    })();
    """

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let scheme = action.request.url?.scheme?.lowercased() ?? ""
        // Nothing here may open another app.
        guard ["http", "https", "about", "blob", "data"].contains(scheme) else {
            decisionHandler(.cancel)
            return
        }
        guard action.targetFrame?.isMainFrame ?? true else {
            decisionHandler(.allow)
            return
        }
        switch action.navigationType {
        case .linkActivated:
            // Loaded by us rather than allowed, or iOS may hand the address to
            // that site's own app.
            decisionHandler(.cancel)
            if links {
                arriving = true
                webView.load(action.request)
            }
        case .formSubmitted:
            decisionHandler(links ? .allow : .cancel)
        case .other:
            // A button whose script moves the page on is a link by another name.
            let fromTap = !arriving && Date().timeIntervalSince(lastTapAt) < 1
            decisionHandler(links || !fromTap ? .allow : .cancel)
        default:
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // A page to look at, not a way to download things.
        decisionHandler(response.canShowMIMEType ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        arriving = true
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        arriving = false
        lastError = ""
        tintBacking()
        tellState()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        tintBacking()
        tellState()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        arriving = false
        let e = error as NSError
        // Not failures: a load replaced by another, or one we refused.
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        lastError = e.localizedDescription
        tellState()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS took its memory back. Once is worth a reload; straight away
        // again means the page is too heavy to share the phone with the app.
        let again = Date().timeIntervalSince(lastCrashAt) < 60
        lastCrashAt = Date()
        arriving = false
        if again {
            lastError = "That page needs too much memory"
            tellState()
        } else {
            webView.reload()
        }
    }

    private func tintBacking() {
        backing.backgroundColor = web?.themeColor ?? web?.underPageBackgroundColor ?? .white
    }

    // MARK: WKUIDelegate

    /// No tabs: what would open in a new one opens here instead. Its alerts and
    /// questions go unanswered, so a page can't put a box over the app.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if links, let s = action.request.url?.scheme?.lowercased(), s == "http" || s == "https" {
            arriving = true
            webView.load(action.request)
        }
        return nil
    }
}
