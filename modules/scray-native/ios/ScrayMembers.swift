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
// native 15.227 - the download log page too. On download-log.php (on the
// api.php host only) it runs members-scrape.js + members-logbridge.js, which
// stand in for the Chrome extension's bridge.js: the page then reads scenes,
// downloads (to this phone, under the log's names), fingerprints, deletes and
// shows photos as it does in Chrome with the extension. For that page the
// bridge also answers:
//   fetch { url }               -> { status, finalUrl, html }: a members page,
//                                  with the browser's members sign-in
//   cancel { url }              -> stops a download this started
//   delete { file }             -> removes a file this helper downloaded (or
//                                  one named the log's way) from the download
//                                  folder
// and a finished download's status carries its oshash.
// native 15.229 - and 📱 This phone, then ⬆ to Hetzner:
//   upload { id, file, uploadUrl, size } -> the downloaded file goes up through
//                                  ScrayUploads (Native's own phone uploader,
//                                  the gateway's /up/ receiver) to the upload
//                                  URL the page got from upload_session. The
//                                  download folder has to be Scray's video
//                                  folder or a folder inside it, where
//                                  ScrayUploads reads files from.
//   uploadStatus { id } / uploadForget { id }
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

    /// Run in this order, as one script: on a members page, and on the log page (native 15.227).
    private static let memberFiles = ["members-scrape.js", "members-helper.js"]
    private static let logFiles = ["members-scrape.js", "members-logbridge.js"]

    private let d = UserDefaults.standard
    private static let enabledKey = "scray.members.enabled"
    private static let deleteKey  = "scray.members.deleteAfter"

    /// The browser, which receives the downloads this starts (WKDownloadDelegate).
    private weak var browser: AnyObject?

    /// The browser's own Cancel (native 15.227), set by ScrayBrowser - its job list is private to it.
    var cancelJob: ((String) -> Void)?

    private var scriptCache: [String: (at: Date, src: String)] = [:]

    // MARK: - Settings

    var enabled: Bool {
        get { d.bool(forKey: Self.enabledKey) }
        set { d.set(newValue, forKey: Self.enabledKey); scriptCache = [:] }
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

    /// download-log.php on the api.php host (native 15.227).
    func isLogPage(_ url: URL?) -> Bool {
        guard let u = url, u.scheme?.lowercased() == "https",
              u.path.lowercased().hasSuffix("/download-log.php"),
              let h = u.host?.lowercased(), let api = ScrayBrowserSync.shared.apiHost else { return false }
        return h == api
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
        guard enabled else { return }
        let log = isLogPage(webView.url)
        guard log || isMembersPage(webView.url) else { return }
        loadScripts(log ? Self.logFiles : Self.memberFiles) { [weak self, weak webView] src in
            guard let self = self, let webView = webView, let src = src, self.enabled,
                  log ? self.isLogPage(webView.url) : self.isMembersPage(webView.url) else { return }
            webView.evaluateJavaScript(src, in: nil, in: Self.world) { result in
                if case .failure(let e) = result { NSLog("[members] helper didn't run: \(e.localizedDescription)") }
            }
        }
    }

    /// ⋯ > Members Helper. Returns the new state.
    func toggle(in webView: WKWebView?) -> Bool {
        enabled.toggle()
        if let wv = webView, isMembersPage(wv.url) || isLogPage(wv.url) {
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

    private func loadScripts(_ files: [String], _ done: @escaping (String?) -> Void) {
        let finish: (String?) -> Void = { s in DispatchQueue.main.async { done(s) } }
        let key = files.joined(separator: "+")
        if let c = scriptCache[key], Date().timeIntervalSince(c.at) < 120 { finish(c.src); return }
        guard let base = Self.remoteBase else {
            let s = bundledScripts(files)
            if let s = s { scriptCache[key] = (Date(), s) }
            finish(s)
            return
        }
        var parts: [String] = []
        func next(_ i: Int) {
            if i >= files.count {
                let s = parts.joined(separator: "\n;\n") + "\n;true;"
                DispatchQueue.main.async { self.scriptCache[key] = (Date(), s) }
                finish(s)
                return
            }
            guard let url = URL(string: base + "/" + files[i]) else { finish(bundledScripts(files)); return }
            let req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
            URLSession.shared.dataTask(with: req) { data, resp, _ in
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                guard code == 200, let data = data, let s = String(data: data, encoding: .utf8) else {
                    NSLog("[members] \(files[i]) didn't load from staging (HTTP \(code)) - using the app's copy")
                    finish(self.bundledScripts(files))
                    return
                }
                parts.append(s)
                next(i + 1)
            }.resume()
        }
        next(0)
    }

    private func bundledScripts(_ files: [String]) -> String? {
        var parts: [String] = []
        for f in files {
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
        let from = message.frameInfo.request.url ?? message.webView?.url
        let onMembers = isMembersPage(from), onLog = isLogPage(from)
        guard onMembers || onLog else { replyHandler(nil, "not a members page"); return }
        // native 15.227: what each page may ask for
        let membersOnly: Set<String> = ["api"], logOnly: Set<String> = ["fetch", "cancel", "delete", "upload", "uploadStatus", "uploadForget"]
        if (membersOnly.contains(op) && !onMembers) || (logOnly.contains(op) && !onLog) {
            replyHandler(nil, "not from this page: \(op)"); return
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
        case "fetch":
            fetchPage(body, webView: message.webView, reply: replyHandler)
        case "cancel":
            cancel(body, reply: replyHandler)
        case "delete":
            deleteFile(body, reply: replyHandler)
        case "upload":
            upload(body, reply: replyHandler)
        case "uploadStatus":
            let id = body["id"] as? String ?? ""
            replyHandler(["jobs": id.hasPrefix("dl-log-") ? ScrayUploads.shared.status(ids: [id]) : []], nil)
        case "uploadForget":
            let id = body["id"] as? String ?? ""
            if id.hasPrefix("dl-log-") { ScrayUploads.shared.forget(id: id) }
            replyHandler(true, nil)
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
        var oshash: String? = nil
        var size: Int64 = 0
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
        if isMembersPage(webView.url), let page = webView.url?.absoluteString { req.setValue(page, forHTTPHeaderField: "Referer") }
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
        j.saved = saved.lastPathComponent
        jobs[key] = j
        // native 15.227: its oshash (the library's fingerprint), read in the folder's scope, before it counts as done
        let name = saved.lastPathComponent
        DispatchQueue.global(qos: .utility).async {
            let fp = ScrayDownloadFolder.shared.access { (folder: URL) -> (hash: String, size: Int64)? in
                Self.oshash(of: folder.appendingPathComponent(name))
            }
            DispatchQueue.main.async {
                guard var j2 = self.jobs[key] else { return }
                j2.state = "done"; j2.oshash = fp?.hash; j2.size = fp?.size ?? 0
                self.jobs[key] = j2
                var ev: [String: Any] = ["type": "done", "url": j2.url, "scene": j2.scene, "file": name,
                                         "size": j2.size, "deleteAfter": self.deleteAfterUpload]
                if let h = j2.oshash { ev["oshash"] = h }
                self.tellApp(ev)
            }
        }
    }

    /// OpenSubtitles' hash, as Stash and the library use: size + the 64-bit
    /// little-endian words of the first and last 64 KB.
    static func oshash(of url: URL) -> (hash: String, size: Int64)? {
        guard let fh = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? fh.close() }
        let size = (try? fh.seekToEnd()).map { Int64($0) } ?? 0
        let chunk: Int64 = 65536
        guard size >= chunk * 2 else { return nil }
        func sum(at offset: Int64) -> UInt64? {
            guard (try? fh.seek(toOffset: UInt64(offset))) != nil,
                  let data = try? fh.read(upToCount: Int(chunk)), data.count == Int(chunk) else { return nil }
            var s: UInt64 = 0
            data.withUnsafeBytes { raw in
                for i in stride(from: 0, to: Int(chunk), by: 8) {
                    s = s &+ UInt64(littleEndian: raw.loadUnaligned(fromByteOffset: i, as: UInt64.self))
                }
            }
            return s
        }
        guard let a = sum(at: 0), let b = sum(at: size - chunk) else { return nil }
        let h = UInt64(size) &+ a &+ b
        return (String(format: "%016llx", h), size)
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
            if let h = j.oshash { o["oshash"] = h }
            if j.size > 0 { o["size"] = j.size }
            if let id = j.jobID, let r = recs.first(where: { $0.id == id }) {
                o["received"] = r.received
                o["total"] = r.total
            }
            return o
        }
    }

    /// A request to a members site carrying the browser's sign-in for it.
    private func membersRequest(_ url: URL, webView: WKWebView, _ done: @escaping (URLRequest) -> Void) {
        let host = url.host?.lowercased() ?? ""
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            let mine = cookies.filter { c in
                let dom = (c.domain.hasPrefix(".") ? String(c.domain.dropFirst()) : c.domain).lowercased()
                return host == dom || host.hasSuffix("." + dom)
            }
            var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
            for (k, v) in HTTPCookie.requestHeaderFields(with: mine) { req.setValue(v, forHTTPHeaderField: k) }
            if self.isMembersPage(webView.url), let page = webView.url?.absoluteString {
                req.setValue(page, forHTTPHeaderField: "Referer")
            }
            done(req)
        }
    }

    /// Where a members download link leads: one byte asked for with this tab's
    /// cookies, redirects followed, then the final address and the full size.
    private func resolve(_ body: [String: Any], webView: WKWebView?,
                         reply: @escaping (Any?, String?) -> Void) {
        guard let raw = body["url"] as? String, let url = URL(string: raw), isMembersPage(url),
              let host = url.host?.lowercased() else { reply(nil, "not a members link"); return }
        guard let webView = webView else { reply(nil, "no page"); return }
        membersRequest(url, webView: webView) { base in
            var req = base
            req.setValue("bytes=0-0", forHTTPHeaderField: "Range")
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

    /// A members page's HTML, fetched with the browser's sign-in (native 15.227:
    /// the log page reads scenes and photo pages with it).
    private func fetchPage(_ body: [String: Any], webView: WKWebView?,
                           reply: @escaping (Any?, String?) -> Void) {
        guard let raw = body["url"] as? String, let url = URL(string: raw), isMembersPage(url) else {
            reply(nil, "not a members page"); return
        }
        guard let webView = webView else { reply(nil, "no page"); return }
        membersRequest(url, webView: webView) { req in
            let cfg = URLSessionConfiguration.ephemeral
            cfg.httpShouldSetCookies = false
            let session = URLSession(configuration: cfg)
            session.dataTask(with: req) { data, resp, err in
                DispatchQueue.main.async {
                    if let err = err { reply(nil, err.localizedDescription); return }
                    guard let http = resp as? HTTPURLResponse, let final = http.url else { reply(nil, "no answer"); return }
                    let d = data ?? Data()
                    guard d.count <= 8_000_000 else { reply(nil, "the page is too big to read"); return }
                    let html = String(data: d, encoding: .utf8) ?? String(decoding: d, as: UTF8.self)
                    reply(["status": http.statusCode, "finalUrl": final.absoluteString, "html": html], nil)
                }
            }.resume()
            session.finishTasksAndInvalidate()
        }
    }

    /// Stops a download this started (native 15.227).
    private func cancel(_ body: [String: Any], reply: @escaping (Any?, String?) -> Void) {
        guard let raw = body["url"] as? String, let key = URL(string: raw)?.absoluteString, var j = jobs[key] else {
            reply(["cancelled": false], nil); return
        }
        if let id = j.jobID, j.state == "downloading" || j.state == "starting" { cancelJob?(id) }
        j.state = "cancelled"
        jobs[key] = j
        reply(["cancelled": true], nil)
    }

    /// Deletes a downloaded file from the download folder (native 15.227). Only
    /// a file this helper saved, or one named the log's way
    /// (site-performers-title-720p.mp4), and only at the folder's top level.
    private func deleteFile(_ body: [String: Any], reply: @escaping (Any?, String?) -> Void) {
        let name = (body["file"] as? String ?? "").trimmingCharacters(in: .whitespaces)
        let ours = jobs.values.contains { $0.saved == name }
        let logStyle = name.range(of: "^[a-z0-9][a-z0-9_-]*\\.(mp4|m4v|mov|mkv|webm)$", options: .regularExpression) != nil
        guard !name.isEmpty, !name.contains("/"), !name.hasPrefix("."), ours || logStyle else {
            reply(nil, "only a file the members helper downloaded can be deleted from here"); return
        }
        let result: String = ScrayDownloadFolder.shared.access { (folder: URL) -> String? in
            let f = folder.appendingPathComponent(name)
            guard FileManager.default.fileExists(atPath: f.path) else { return "gone" }
            return (try? FileManager.default.removeItem(at: f)) != nil ? "deleted" : "failed"
        } ?? "nofolder"
        switch result {
        case "deleted": reply(["deleted": [name]], nil)
        case "gone": reply(nil, "the file is no longer in the download folder (\(name)) - moved or deleted already")
        case "nofolder": reply(nil, "no download folder (⋯ › Save Downloads To)")
        default: reply(nil, "couldn't delete \(name)")
        }
    }

    /// A downloaded file, relative to Scray's video folder - where ScrayUploads
    /// reads from (native 15.229). nil when the download folder isn't that
    /// folder or inside it.
    private func videoRelative(_ name: String) -> String? {
        guard let root = BookmarkStore.shared.rootURL else { return nil }
        let norm = { (u: URL) in u.standardizedFileURL.resolvingSymlinksInPath().path }
        let rootPath = norm(root)
        return ScrayDownloadFolder.shared.access { (folder: URL) -> String? in
            let f = norm(folder)
            if f == rootPath { return name }
            if f.hasPrefix(rootPath + "/") { return String(f.dropFirst(rootPath.count + 1)) + "/" + name }
            // Two bookmarks to one folder don't always resolve to the same spelling
            // (as ScrayDownloadsViewController.libraryRelativePath allows for).
            if folder.lastPathComponent == root.lastPathComponent { return name }
            return nil
        }
    }

    /// 📱 This phone, then ⬆ to Hetzner (native 15.229): a file this helper
    /// downloaded, up to the upload URL the page got from upload_session.
    private func upload(_ body: [String: Any], reply: @escaping (Any?, String?) -> Void) {
        let id = body["id"] as? String ?? "", name = body["file"] as? String ?? ""
        let url = body["uploadUrl"] as? String ?? ""
        let size = (body["size"] as? NSNumber)?.int64Value ?? 0
        let ours = jobs.values.contains { $0.saved == name }
        let logStyle = name.range(of: "^[a-z0-9][a-z0-9_-]*\\.(mp4|m4v|mov|mkv|webm)$", options: .regularExpression) != nil
        guard id.hasPrefix("dl-log-"), !name.isEmpty, !name.contains("/"), ours || logStyle else {
            reply(nil, "only a file the members helper downloaded can be uploaded from here"); return
        }
        guard let rel = videoRelative(name) else {
            reply(nil, "the app uploads from Scray's video folder: set ⋯ › Save Downloads To (in the in-app browser) to that folder, or a folder inside it")
            return
        }
        do {
            try ScrayUploads.shared.start(id: id, relativePath: rel, uploadURL: url, size: size)
            reply(["started": true, "path": rel], nil)
        } catch {
            reply(nil, error.localizedDescription)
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
