// ============================================================================
// ScrayMembers - the members helper (native 15.225), an add-on to ScrayBrowser.
//
// The download log extension's job (scray-browse extensions/scray-download-log)
// done in the in-app browser: on memberarea-x.com (1passforallsites) and
// members.teenmegaworld.net it reads the scene, shows a bar to add it to the
// download log, and downloads it on this phone under the log's name.
//
// OFF unless switched on (⋯ > Members Helper, per phone). Off, nothing is
// injected and the bridge answers nothing. All of it is this file plus the
// lines marked "// members helper" in ScrayBrowser.swift, so taking it out is:
// delete this file, assets/web/members-*.js, and those lines; build.
//
// What runs in the page is NOT built in here. On a members page, once loaded,
// the helper's scripts are fetched from the web layer (members-scrape.js, then
// members-helper.js - the staging folder in the Remote app, else the copy in
// the IPA) and run in a content world of their own, so the site's scripts
// can't see them and they can't trip over the site's. Changes to the bar and
// the logic therefore ship with Settings > Reload now; only this side needs
// an IPA build.
//
// The bridge ("scrayMembers", replies) - from the helper's world only:
//   hello                       -> { enabled, deleteAfter, folder }
//   api { action, body }        -> api.php through ScrayBrowserSync (the
//                                  phone's own signed-in key); dl_log only
//   download { url, name, scene } -> starts the file in THIS tab's session
//                                  (its cookies, and this phone's IP, which
//                                  TeenMegaWorld's links are tied to); saved
//                                  to the browser's download folder as
//                                  <name>.<ext> with no prompt
//   status                      -> this session's members downloads
//   resolve { url }             -> { finalUrl, redirected, status, length }:
//                                  where a members download link leads, asked
//                                  with this tab's cookies (1passforallsites
//                                  sends its files from a signed address the
//                                  Storage Box server can fetch itself)
//
// Finished and failed downloads are also passed to Native's own page as
// window.scrayMembersEvent({ type: 'done' | 'failed', ... }) - that's where
// uploading to the Storage Box happens (assets/web/members.js).
// ============================================================================

import Foundation
import UIKit
import WebKit

final class ScrayMembers: NSObject, WKScriptMessageHandlerWithReply {

    static let shared = ScrayMembers()

    /// The helper's own world: its globals are invisible to the site's scripts.
    static let world = WKContentWorld.world(name: "scrayMembers")

    /// The sites it runs on, and their subdomains.
    static let hosts: [String] = ["memberarea-x.com", "members.teenmegaworld.net"]

    /// What the page may ask api.php for. The download log, nothing else.
    private static let allowedActions: Set<String> = ["dl_log"]

    /// Run in this order, as one script.
    private static let files = ["members-scrape.js", "members-helper.js"]

    private let d = UserDefaults.standard
    private static let enabledKey = "scray.members.enabled"
    private static let deleteKey  = "scray.members.deleteAfter"

    /// The browser, which receives the downloads this starts (WKDownloadDelegate).
    private weak var browser: AnyObject?

    private var scriptCache: (at: Date, src: String)?

    // MARK: - Settings

    var enabled: Bool {
        get { d.bool(forKey: Self.enabledKey) }
        set { d.set(newValue, forKey: Self.enabledKey); scriptCache = nil }
    }

    /// Delete the phone's copy once it's in the library. On unless turned off.
    var deleteAfterUpload: Bool {
        get { d.object(forKey: Self.deleteKey) == nil ? true : d.bool(forKey: Self.deleteKey) }
        set { d.set(newValue, forKey: Self.deleteKey) }
    }

    func isMembersPage(_ url: URL?) -> Bool {
        guard let h = url?.host?.lowercased() else { return false }
        return Self.hosts.contains { h == $0 || h.hasSuffix("." + $0) }
    }

    // MARK: - ScrayBrowser's hooks

    /// buildConfiguration. The handler is registered whether or not it's on;
    /// it refuses everything while off.
    func install(into config: WKWebViewConfiguration, browser: AnyObject) {
        self.browser = browser
        config.userContentController.removeScriptMessageHandler(forName: "scrayMembers", contentWorld: Self.world)
        config.userContentController.addScriptMessageHandler(self, contentWorld: Self.world, name: "scrayMembers")
    }

    /// deinit.
    func remove(from config: WKWebViewConfiguration?) {
        config?.userContentController.removeScriptMessageHandler(forName: "scrayMembers", contentWorld: Self.world)
    }

    /// webView(_:didFinish:) - a members page has loaded: run the helper in it.
    func pageLoaded(_ webView: WKWebView) {
        guard enabled, isMembersPage(webView.url) else { return }
        loadScripts { [weak self, weak webView] src in
            guard let self = self, let webView = webView, let src = src,
                  self.enabled, self.isMembersPage(webView.url) else { return }
            webView.evaluateJavaScript(src, in: nil, in: Self.world) { result in
                if case .failure(let e) = result { NSLog("[members] helper didn't run: \(e.localizedDescription)") }
            }
        }
    }

    /// ⋯ > Members Helper. Returns the new state.
    func toggle(in webView: WKWebView?) -> Bool {
        enabled.toggle()
        if let wv = webView, isMembersPage(wv.url) {
            if enabled { pageLoaded(wv) }
            else { wv.evaluateJavaScript("window.__scrayMembers && window.__scrayMembers.off(); true;", in: nil, in: Self.world) { _ in } }
        }
        return enabled
    }

    // MARK: - The helper's scripts

    /// The Remote app's web-staging address (Info.plist ScrayRemoteWebURL), as
    /// ScrayNativeView reads it. nil in every other build: the IPA's copy.
    private static let remoteBase: String? = {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "ScrayRemoteWebURL") as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty, URL(string: raw) != nil else { return nil }
        return raw.hasSuffix("/") ? String(raw.dropLast()) : raw
    }()

    private func loadScripts(_ done: @escaping (String?) -> Void) {
        let finish: (String?) -> Void = { s in DispatchQueue.main.async { done(s) } }
        if let c = scriptCache, Date().timeIntervalSince(c.at) < 120 { finish(c.src); return }
        guard let base = Self.remoteBase else {
            let s = bundledScripts()
            if let s = s { scriptCache = (Date(), s) }
            finish(s)
            return
        }
        var parts: [String] = []
        func next(_ i: Int) {
            if i >= Self.files.count {
                let s = parts.joined(separator: "\n;\n") + "\n;true;"
                DispatchQueue.main.async { self.scriptCache = (Date(), s) }
                finish(s)
                return
            }
            guard let url = URL(string: base + "/" + Self.files[i]) else { finish(bundledScripts()); return }
            let req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
            URLSession.shared.dataTask(with: req) { data, resp, _ in
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                guard code == 200, let data = data, let s = String(data: data, encoding: .utf8) else {
                    NSLog("[members] \(Self.files[i]) didn't load from staging (HTTP \(code)) - using the app's copy")
                    finish(self.bundledScripts())
                    return
                }
                parts.append(s)
                next(i + 1)
            }.resume()
        }
        next(0)
    }

    private func bundledScripts() -> String? {
        var parts: [String] = []
        for f in Self.files {
            guard let url = Bundle.main.url(forResource: "web/" + f, withExtension: nil),
                  let s = try? String(contentsOf: url, encoding: .utf8) else { return nil }
            parts.append(s)
        }
        return parts.joined(separator: "\n;\n") + "\n;true;"
    }

    // MARK: - The bridge

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
            replyHandler(nil, "bad message"); return
        }
        guard enabled else { replyHandler(nil, "the members helper is off (⋯ > Members Helper)"); return }
        guard isMembersPage(message.frameInfo.request.url ?? message.webView?.url) else {
            replyHandler(nil, "not a members page"); return
        }
        switch op {
        case "hello":
            replyHandler(["enabled": true,
                          "deleteAfter": deleteAfterUpload,
                          "folder": ScrayDownloadFolder.shared.hasFolder ? (ScrayDownloadFolder.shared.displayName ?? "") : ""], nil)
        case "api":
            let action = body["action"] as? String ?? ""
            guard Self.allowedActions.contains(action) else { replyHandler(nil, "not allowed here: \(action)"); return }
            ScrayBrowserSync.shared.call(action, body["body"] as? [String: Any] ?? [:]) { r in
                switch r {
                case .success(let j): replyHandler(j, nil)
                case .failure(let e): replyHandler(nil, e.localizedDescription)
                }
            }
        case "download":
            startDownload(body, webView: message.webView, reply: replyHandler)
        case "status":
            replyHandler(statusList(), nil)
        case "resolve":
            resolve(body, webView: message.webView, reply: replyHandler)
        default:
            replyHandler(nil, "unknown op \(op)")
        }
    }

    // MARK: - Downloads

    private struct Job {
        let url: String
        let name: String
        let scene: String
        var jobID: String?
        var state: String      // starting, downloading, done, failed
        var saved: String?
        var error: String?
        var at: Date
    }

    /// This session's members downloads, by the file address they were started with.
    private var jobs: [String: Job] = [:]

    /// What download-log.php's dlName makes: a-z 0-9 _ -, no extension.
    static func cleanName(_ raw: String) -> String {
        let lowered = raw.lowercased()
        var out = ""
        var lastWasUnderscore = false
        for ch in lowered.unicodeScalars {
            let ok = (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "-" || ch == "_"
            if ok { out.unicodeScalars.append(ch); lastWasUnderscore = (ch == "_") }
            else if !lastWasUnderscore { out += "_"; lastWasUnderscore = true }
        }
        let trimmed = out.trimmingCharacters(in: CharacterSet(charactersIn: "_-"))
        return String(trimmed.prefix(180))
    }

    private func startDownload(_ body: [String: Any], webView: WKWebView?,
                               reply: @escaping (Any?, String?) -> Void) {
        guard let raw = body["url"] as? String, let url = URL(string: raw),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else {
            reply(nil, "no file address"); return
        }
        guard let webView = webView else { reply(nil, "no page to download from"); return }
        guard ScrayDownloadFolder.shared.hasFolder else {
            reply(nil, "choose where downloads go first: ⋯ > Save Downloads To"); return
        }
        guard let delegate = browser as? WKDownloadDelegate else { reply(nil, "the browser isn't ready"); return }
        let key = url.absoluteString
        if let j = jobs[key], j.state == "starting" || j.state == "downloading" {
            reply(["started": false, "already": true], nil); return
        }
        jobs[key] = Job(url: key, name: Self.cleanName(body["name"] as? String ?? ""),
                        scene: body["scene"] as? String ?? "", jobID: nil, state: "starting",
                        saved: nil, error: nil, at: Date())
        var req = URLRequest(url: url)
        if let page = webView.url?.absoluteString { req.setValue(page, forHTTPHeaderField: "Referer") }
        webView.startDownload(using: req) { download in
            download.delegate = delegate
        }
        reply(["started": true], nil)
    }

    /// decideDestinationUsing: the name for a members download (with the
    /// file's own extension), or nil for any other download.
    func name(for url: URL?, suggested: String) -> String? {
        guard let key = url?.absoluteString, let j = jobs[key] else { return nil }
        let ext = (suggested as NSString).pathExtension.lowercased()
        let base = j.name.isEmpty ? (suggested as NSString).deletingPathExtension : j.name
        return base + "." + (ext.isEmpty ? "mp4" : ext)
    }

    /// decideDestinationUsing, once the browser has its own job for it.
    func began(url: URL?, jobID: String) {
        guard let key = url?.absoluteString, jobs[key] != nil else { return }
        jobs[key]?.jobID = jobID
        jobs[key]?.state = "downloading"
    }

    private func key(forJob jobID: String?) -> String? {
        guard let id = jobID else { return nil }
        return jobs.first(where: { $0.value.jobID == id })?.key
    }

    /// deliverOnMain: saved into the download folder.
    func finished(jobID: String?, saved: URL) {
        guard let key = key(forJob: jobID), var j = jobs[key] else { return }
        j.state = "done"; j.saved = saved.lastPathComponent
        jobs[key] = j
        let size = (try? saved.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        tellApp(["type": "done", "url": j.url, "scene": j.scene, "file": saved.lastPathComponent,
                 "size": size, "deleteAfter": deleteAfterUpload])
    }

    /// The download failed or wasn't saved.
    func failed(jobID: String?, message: String) {
        guard let key = key(forJob: jobID), var j = jobs[key] else { return }
        j.state = "failed"; j.error = message
        jobs[key] = j
        tellApp(["type": "failed", "url": j.url, "scene": j.scene, "error": message])
    }

    private func statusList() -> [[String: Any]] {
        let recs = ScrayDownloadCenter.shared.records
        return jobs.values.sorted { $0.at > $1.at }.map { j in
            var o: [String: Any] = ["url": j.url, "scene": j.scene, "name": j.name, "state": j.state]
            if let s = j.saved { o["file"] = s }
            if let e = j.error { o["error"] = e }
            if let id = j.jobID, let r = recs.first(where: { $0.id == id }) {
                o["received"] = r.received
                o["total"] = r.total
            }
            return o
        }
    }

    /// Where a members download link leads: one byte asked for with this tab's
    /// cookies, redirects followed, then the final address and the full size.
    private func resolve(_ body: [String: Any], webView: WKWebView?,
                         reply: @escaping (Any?, String?) -> Void) {
        guard let raw = body["url"] as? String, let url = URL(string: raw), isMembersPage(url),
              let host = url.host?.lowercased() else { reply(nil, "not a members link"); return }
        guard let webView = webView else { reply(nil, "no page"); return }
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            let mine = cookies.filter { c in
                let dom = c.domain.hasPrefix(".") ? String(c.domain.dropFirst()) : c.domain
                return host == dom.lowercased() || host.hasSuffix("." + dom.lowercased())
            }
            var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
            for (k, v) in HTTPCookie.requestHeaderFields(with: mine) { req.setValue(v, forHTTPHeaderField: k) }
            req.setValue("bytes=0-0", forHTTPHeaderField: "Range")
            if let page = webView.url?.absoluteString { req.setValue(page, forHTTPHeaderField: "Referer") }
            let cfg = URLSessionConfiguration.ephemeral
            cfg.httpShouldSetCookies = false
            let session = URLSession(configuration: cfg)
            session.dataTask(with: req) { _, resp, err in
                DispatchQueue.main.async {
                    if let err = err { reply(nil, err.localizedDescription); return }
                    guard let http = resp as? HTTPURLResponse, let final = http.url else { reply(nil, "no answer"); return }
                    var length: Int64 = 0
                    if let cr = http.value(forHTTPHeaderField: "Content-Range"), let slash = cr.lastIndex(of: "/") {
                        length = Int64(cr[cr.index(after: slash)...].trimmingCharacters(in: .whitespaces)) ?? 0
                    } else if http.expectedContentLength > 1 {
                        length = http.expectedContentLength
                    }
                    reply(["finalUrl": final.absoluteString,
                           "redirected": final.host?.lowercased() != host,
                           "status": http.statusCode,
                           "length": length,
                           "type": http.value(forHTTPHeaderField: "Content-Type") ?? ""], nil)
                }
            }.resume()
            session.finishTasksAndInvalidate()
        }
    }

    /// To Native's own page, which uploads finished files (members.js).
    private func tellApp(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async {
            ScrayNativeView.current?.webView.evaluateJavaScript(
                "window.scrayMembersEvent && window.scrayMembersEvent(\(json)); true;", completionHandler: nil)
        }
    }
}
