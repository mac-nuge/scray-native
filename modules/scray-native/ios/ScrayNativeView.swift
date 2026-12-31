import ExpoModulesCore
import WebKit
import AVFoundation
import ImageIO

// Proxy exists because WKUserContentController needs a handler registered
// *before* the WKWebView is created (its configuration is copied at init time),
// but `self` isn't available until after super.init() runs.
class ScriptMessageProxy: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

class ScrayNativeView: ExpoView, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    let webView: WKWebView
    let messageProxy = ScriptMessageProxy()

    /// The live main web view, so ScrayBrowser can hand a scraynative:// link
    /// back to the app that is already running rather than round-tripping
    /// through iOS. Weak — Expo owns the view's lifetime, not this reference.
    static weak var current: ScrayNativeView?

    /// Re-scan the linked video folder. ScrayBrowser calls this once a
    /// download has landed, so a file saved in the browser turns up in the
    /// list without anyone having to hit Refresh.
    func refreshLocalFolder() {
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayRefreshLocalFolder && window.scrayRefreshLocalFolder();"
            )
        }
    }

    /// Open the Jira report modal (scray-bugreport.js). The in-app browser's
    /// ⋯ > Jira Report calls this once it has dismissed itself (native 15.8),
    /// with the page it was on: that goes into the console log the report
    /// carries, and starts the "What happened?" box, which you can clear.
    func openBugReport(browserURL: String, browserTitle: String) {
        let ctx: [String: String] = ["url": browserURL, "title": browserTitle]
        let json = (try? JSONSerialization.data(withJSONObject: ctx))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript("""
            (function (b) {
              console.log('[browser] Jira report from the in-app browser: ' + (b.title || '') + ' ' + (b.url || ''));
              if (typeof window.scrayReportBug !== 'function') { console.warn('[browser] no report modal on this page'); return; }
              Promise.resolve(window.scrayReportBug()).then(function () {
                var d = document.getElementById('scrayBugDetails');
                if (d && !d.value && b.url) {
                  d.value = 'In-app browser: ' + b.url + '\\n\\n';
                  d.dispatchEvent(new Event('input', { bubbles: true }));
                }
              });
            })(\(json));
            """)
        }
    }

    /// Open the upload panel. The in-app browser's upload pill calls this once
    /// it has dismissed itself (native 14.37).
    func showUploads() {
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayUploadQueue && window.scrayUploadQueue.show();"
            )
        }
    }

    /// Open the Upload sheet with a file the in-app browser just saved already
    /// ticked (native 15.147). Called after the browser has gone; the sheet waits
    /// a few seconds for the folder rescan to list the file.
    func showUploadSheet(named name: String) {
        let escaped = name
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            self.webView.evaluateJavaScript(
                "window.scrayShowUploadSheet && window.scrayShowUploadSheet(null, '\(escaped)');"
            )
        }
    }

    /// Play a catalogue key. Called by ScrayBrowser after it dismisses itself,
    /// so the player is already on screen by the time this lands.
    /// Hand a StashDB scene URL to an open stash modal. Called by ScrayBrowser
    /// after it has dismissed itself, so the modal is back on screen by the
    /// time this lands. A no-op if no stash modal is open.
    func deliverStashURL(_ url: String) {
        let escaped = url
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayStashUrlFromBrowser && window.scrayStashUrlFromBrowser('\(escaped)');"
            )
        }
    }

    /// Words picked on a TinEye result (native 14.9): open the Stash modal on
    /// a search for them. Called after the browser has gone.
    func deliverStashSearch(_ q: String) {
        let escaped = q
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
            .replacingOccurrences(of: "\n", with: " ")
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayStashSearchFromBrowser && window.scrayStashSearchFromBrowser('\(escaped)');"
            )
        }
    }

    /// iOS says memory is short. The page drops what it can (13.180).
    func notifyMemoryWarning() {
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayOnMemoryWarning && window.scrayOnMemoryWarning();"
            )
        }
    }

    /// Play a finished download from ScrayBrowser's Downloads list (native
    /// 13.195). `relativePath` is the file's path inside the linked video
    /// folder - a local row's oneDriveId. Called after the browser has gone.
    func playDownloadedFile(relativePath: String) {
        let escaped = relativePath
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayPlayDownloaded && window.scrayPlayDownloaded('\(escaped)');"
            )
        }
    }

    func playVideo(key: String) {
        let escaped = key
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript(
                "window.scrayPlayByKey && window.scrayPlayByKey('\(escaped)');"
            )
        }
    }

    required init(appContext: AppContext? = nil) {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let videoHandler = VideoSchemeHandler()
        config.setURLSchemeHandler(videoHandler, forURLScheme: "scray-video")
        config.userContentController.add(messageProxy, name: "scrayBridge")

        // Expose the IPA's own identity to the web layer at documentStart, so
        // it's available however the page was loaded (bundled file:// or the
        // dev server) and stays correct even when the web assets are being
        // served from another machine.
        let info = Bundle.main.infoDictionary ?? [:]
        let shortVersion = (info["CFBundleShortVersionString"] as? String) ?? "0.0.0"
        let bundleBuild = (info["CFBundleVersion"] as? String) ?? "0"
        let bundleId = Bundle.main.bundleIdentifier ?? ""
        // native 15.122: "remote" for Scray Picker (Remote), which loads its
        // web layer from the web-staging folder (see loadSource).
        // native 15.126: SideStore adds the team ID after the identifier
        // (com.mac.scraynative.remote.ABCDE12345), so match the part anywhere.
        let parts = bundleId.lowercased().split(separator: ".").map(String.init)
        let variant = parts.contains("dev") ? "dev"
            : (parts.contains("remote") || ScrayNativeView.remoteBase != nil) ? "remote"
            : "prd"
        let nativeInfoJS = """
        window.SCRAY_NATIVE = {
          variant: "\(variant)",
          version: "\(shortVersion)",
          build: "\(bundleBuild)",
          buildId: "\(BuildInfo.id)",
          remoteWebURL: "\(ScrayNativeView.remoteBase ?? "")"
        };
        """
        config.userContentController.addUserScript(
            WKUserScript(source: nativeInfoJS,
                         injectionTime: .atDocumentStart,
                         forMainFrameOnly: true)
        )

        webView = WKWebView(frame: .zero, configuration: config)
        super.init(appContext: appContext)
        messageProxy.target = self
        videoHandler.webView = webView
        // ✅ Without a UI delegate, WKWebView silently ignores alert()/confirm()
        // and confirm() returns false
        webView.uiDelegate = self
        // For webViewWebContentProcessDidTerminate (13.180) and the Remote
        // app falling back to the bundled copy (native 15.122), below.
        webView.navigationDelegate = self
        addSubview(webView)
        ScrayNativeView.current = self
        ScrayMemoryStats.shared.start()
    }

    /// The web cover behind the page (native 15.256) - see ScrayCover.swift.
    /// Made the first time the COL panel turns it on.
    private var cover: ScrayCover?

    override func layoutSubviews() {
        webView.frame = bounds
        cover?.layout()
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        cover?.layout()
    }

    /// App touch off (native 15.258): the browser's touches, bar the COL panel's.
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        cover?.hit(point, with: event) ?? super.hitTest(point, with: event)
    }

    /// A new page hasn't said where its COL panel is yet, so the app takes its
    /// touches back until it does - never a dead screen with no way out.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        cover?.setDirect(nil)
    }

    private func makeCover() -> ScrayCover {
        if let cover { return cover }
        let made = ScrayCover(host: self, app: webView)
        made.onState = { [weak self] info in
            guard let data = try? JSONSerialization.data(withJSONObject: info),
                  let json = String(data: data, encoding: .utf8) else { return }
            self?.webView.evaluateJavaScript("window.scrayCoverState && window.scrayCoverState(\(json));")
        }
        cover = made
        return made
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let action = body["action"] as? String else {
            DispatchQueue.main.async { [weak self] in
                self?.webView.evaluateJavaScript("console.error('[Bridge] failed to parse message body');")
            }
            return
        }

        let payload = body["payload"]
        // (13.180: no longer console.logs every bridge message - the
        // performance monitor calls memoryStats every couple of seconds, and
        // each log was a JS evaluation plus a line in the on-page console.)

        switch action {
        case "pickFolder":
            FolderPickerDelegate.shared.presentPicker { [weak self] result in
                self?.resolve(id: id, result: result)
            }
        case "listVideoFiles":
            resolve(id: id, result: BookmarkStore.shared.listVideoFiles())
        case "getVideoDuration":
            guard let relativePath = payload as? String,
                  let fileURL = BookmarkStore.shared.resolveFile(forId: relativePath) else {
                resolve(id: id, result: 0)
                return
            }
            Task {
                let asset = AVURLAsset(url: fileURL)
                let seconds: Double
                if let duration = try? await asset.load(.duration) {
                    let value = CMTimeGetSeconds(duration)
                    seconds = value.isFinite ? value : 0
                } else {
                    seconds = 0
                }
                self.resolve(id: id, result: ["duration": seconds])
            }
        case "getVideoMetadata":
            guard let relativePath = payload as? String,
                  let fileURL = BookmarkStore.shared.resolveFile(forId: relativePath) else {
                resolve(id: id, result: [String: Any]())
                return
            }
            Task {
                let asset = AVURLAsset(url: fileURL)

                var seconds: Double = 0
                if let duration = try? await asset.load(.duration) {
                    let value = CMTimeGetSeconds(duration)
                    seconds = value.isFinite ? value : 0
                }

                var width: Double?
                var height: Double?
                var bitrate: Double?
                if let track = try? await asset.loadTracks(withMediaType: .video).first {
                    if let naturalSize = try? await track.load(.naturalSize),
                       let transform = try? await track.load(.preferredTransform) {
                        let size = naturalSize.applying(transform)
                        width = abs(size.width)
                        height = abs(size.height)
                    }
                    if let rate = try? await track.load(.estimatedDataRate) {
                        bitrate = Double(rate)
                    }
                }

                // A picture (native 15.133) has no video track: its pixel size
                // comes from ImageIO, turned for an EXIF orientation of 5-8.
                if width == nil,
                   BookmarkStore.imageExtensions.contains(fileURL.pathExtension.lowercased()),
                   let source = CGImageSourceCreateWithURL(fileURL as CFURL, nil),
                   let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
                   let pixelWidth = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
                   let pixelHeight = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue {
                    let turned = ((props[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1) >= 5
                    width = turned ? pixelHeight : pixelWidth
                    height = turned ? pixelWidth : pixelHeight
                }

                var sizeBytes: Int64?
                var createdDate: String?
                var modifiedDate: String?
                if let attrs = try? FileManager.default.attributesOfItem(atPath: fileURL.path) {
                    sizeBytes = (attrs[.size] as? NSNumber)?.int64Value
                    let formatter = ISO8601DateFormatter()
                    if let created = attrs[.creationDate] as? Date {
                        createdDate = formatter.string(from: created)
                    }
                    if let modified = attrs[.modificationDate] as? Date {
                        modifiedDate = formatter.string(from: modified)
                    }
                }

                var result: [String: Any] = ["duration": seconds]
                if let width { result["width"] = width }
                if let height { result["height"] = height }
                if let bitrate { result["bitrate"] = bitrate }
                if let sizeBytes { result["sizeBytes"] = sizeBytes }
                if let createdDate { result["createdDate"] = createdDate }
                if let modifiedDate { result["modifiedDate"] = modifiedDate }

                self.resolve(id: id, result: result)
            }
        case "exportCsv":
            guard let payloadDict = payload as? [String: Any],
                  let csvText = payloadDict["csv"] as? String,
                  let filename = payloadDict["filename"] as? String else {
                resolve(id: id, result: ["success": false])
                return
            }
            CsvExportDelegate.shared.presentExporter(csvText: csvText, filename: filename) { [weak self] result in
                self?.resolve(id: id, result: result)
            }
        case "renameFile":
            guard let payloadDict = payload as? [String: Any],
                  let relativePath = payloadDict["path"] as? String,
                  let newName = payloadDict["newName"] as? String,
                  !newName.isEmpty,
                  !newName.contains("/") else {
                reject(id: id, error: "Invalid rename payload")
                return
            }
            do {
                let newPath = try BookmarkStore.shared.renameFile(relativePath: relativePath, newName: newName)
                resolve(id: id, result: ["success": true, "path": newPath])
            } catch {
                reject(id: id, error: error.localizedDescription)
            }
        case "deleteFile":
            guard let payloadDict = payload as? [String: Any],
                  let relativePath = payloadDict["path"] as? String else {
                reject(id: id, error: "Invalid delete payload")
                return
            }
            do {
                try BookmarkStore.shared.deleteFile(relativePath: relativePath)
                resolve(id: id, result: ["success": true, "deleted": true])
            } catch {
                reject(id: id, error: error.localizedDescription)
            }
        case "openBrowser":
            // Payload is either a bare URL string, or { url, home }. Both are
            // optional — no URL means "resume wherever the browser was left".
            var browserURL: String? = nil
            var browserHome = Self.defaultBrowserHome
            if let s = payload as? String, !s.isEmpty {
                browserURL = s
            } else if let d = payload as? [String: Any] {
                browserURL = (d["url"] as? String).flatMap { $0.isEmpty ? nil : $0 }
                if let h = d["home"] as? String, !h.isEmpty { browserHome = h }
                // Where the browser syncs favourites, history and logins (native 14.29).
                ScrayBrowserSync.shared.configure(api: d["api"] as? String, key: d["key"] as? String)
            }
            // fromNative (native 14.49): the trip started here, in the app's
            // own view, so the browser offers ‹N back to it.
            ScrayBrowser.shared.present(url: browserURL, home: browserHome, fromNative: true)
            resolve(id: id, result: ["success": true])
        case "deviceStorage":
            // ForImportantUsage counts purgeable space, which is what iOS
            // actually frees up when a write needs room. The raw free-bytes
            // attribute can read tens of gigabytes lower and would look wrong
            // next to what Settings says.
            var storage: [String: Any] = [:]
            if let values = try? URL(fileURLWithPath: NSHomeDirectory())
                .resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey,
                                          .volumeTotalCapacityKey]) {
                if let free = values.volumeAvailableCapacityForImportantUsage {
                    storage["freeBytes"] = free
                }
                if let total = values.volumeTotalCapacity {
                    storage["totalBytes"] = total
                }
            }
            resolve(id: id, result: storage)
        // ---- Uploads to OneDrive (13.47) - see ScrayUploads.swift ----
        case "uploadStart":
            guard let d = payload as? [String: Any],
                  let uploadId = d["id"] as? String,
                  let relativePath = d["path"] as? String,
                  let uploadUrl = d["uploadUrl"] as? String,
                  let size = (d["size"] as? NSNumber)?.int64Value else {
                reject(id: id, error: "Invalid upload payload")
                return
            }
            do {
                try ScrayUploads.shared.start(id: uploadId, relativePath: relativePath,
                                              uploadURL: uploadUrl, size: size)
                resolve(id: id, result: ["success": true])
            } catch {
                reject(id: id, error: error.localizedDescription)
            }
        case "uploadStatus":
            let ids = (payload as? [String: Any])?["ids"] as? [String]
            resolve(id: id, result: ["jobs": ScrayUploads.shared.status(ids: ids)])
        case "uploadCancel":
            guard let uploadId = (payload as? [String: Any])?["id"] as? String else {
                reject(id: id, error: "Invalid cancel payload")
                return
            }
            ScrayUploads.shared.cancel(id: uploadId)
            resolve(id: id, result: ["success": true])
        case "uploadBadge":
            // The upload queue's state for the in-app browser's pill (native 14.37).
            let d = payload as? [String: Any] ?? [:]
            ScrayBrowser.shared.setUploadBadge(label: d["label"] as? String ?? "",
                                               active: d["active"] as? Bool ?? false)
            resolve(id: id, result: ["success": true])
        case "uploadForget":
            if let uploadId = (payload as? [String: Any])?["id"] as? String {
                ScrayUploads.shared.forget(id: uploadId)
            }
            resolve(id: id, result: ["success": true])
        // ---- Saving a Hetzner file to the phone (native 15.11) - see ScrayOffline.swift ----
        case "offlineStart":
            guard let d = payload as? [String: Any],
                  let jobId = d["id"] as? String,
                  let url = d["url"] as? String,
                  let filename = d["filename"] as? String else {
                reject(id: id, error: "Invalid download payload")
                return
            }
            do {
                try ScrayOffline.shared.start(id: jobId, urlString: url, filename: filename,
                                              folder: d["folder"] as? String)
                resolve(id: id, result: ["success": true])
            } catch {
                reject(id: id, error: error.localizedDescription)
            }
        case "offlineStatus":
            let ids = (payload as? [String: Any])?["ids"] as? [String]
            resolve(id: id, result: ["jobs": ScrayOffline.shared.status(ids: ids)])
        case "offlineCancel":
            if let jobId = (payload as? [String: Any])?["id"] as? String {
                ScrayOffline.shared.cancel(id: jobId)
            }
            resolve(id: id, result: ["success": true])
        case "offlineForget":
            if let jobId = (payload as? [String: Any])?["id"] as? String {
                ScrayOffline.shared.forget(id: jobId)
            }
            resolve(id: id, result: ["success": true])
        // ---- VLC for the formats AVFoundation can't play (native 15.77) - see ScrayVLCPlayer.swift ----
        // { url } for OneDrive / Hetzner, or { localPath } for a file in the
        // linked video folder (VLC can't read scray-video://). Resolves when
        // the player closes: { position, duration, watched, ended, next, random }.
        case "vlcPlay":
            #if canImport(MobileVLCKit)
            guard let d = payload as? [String: Any] else {
                reject(id: id, error: "Invalid VLC payload")
                return
            }
            var target: URL? = nil
            if let rel = d["localPath"] as? String, !rel.isEmpty {
                target = BookmarkStore.shared.resolveFile(forId: rel)
            } else if let s = d["url"] as? String, !s.isEmpty {
                target = URL(string: s)
                    ?? s.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed).flatMap { URL(string: $0) }
            }
            guard let vlcURL = target else {
                reject(id: id, error: "No address to play")
                return
            }
            ScrayVLCPlayer.shared.present(url: vlcURL,
                                          title: d["title"] as? String ?? vlcURL.lastPathComponent,
                                          startSeconds: (d["start"] as? NSNumber)?.doubleValue ?? 0) { [weak self] result in
                self?.resolve(id: id, result: result)
            }
            #else
            reject(id: id, error: "Unknown action: vlcPlay")
            #endif
        // ---- The web cover (native 15.256) - see ScrayCover.swift ----
        // { on, visible, url, links, media }. url only matters the first time.
        case "coverSet":
            let d = payload as? [String: Any] ?? [:]
            if d["on"] as? Bool ?? false {
                makeCover().turnOn(url: d["url"] as? String ?? "",
                                   visible: d["visible"] as? Bool ?? true,
                                   links: d["links"] as? Bool ?? false,
                                   media: d["media"] as? Bool ?? false)
            } else {
                cover?.turnOff()
            }
            resolve(id: id, result: cover?.stateInfo ?? [String: Any]())
        case "coverAddress":
            guard let cover, let top = topViewController() else {
                resolve(id: id, result: ["went": false])
                return
            }
            cover.askAddress(over: top) { [weak self] went in
                self?.resolve(id: id, result: ["went": went])
            }
        // { on, x, y, w, h }: app touch off, and the COL panel's box (15.258).
        case "coverDirect":
            let d = payload as? [String: Any] ?? [:]
            func n(_ k: String) -> CGFloat { CGFloat((d[k] as? NSNumber)?.doubleValue ?? 0) }
            cover?.setDirect(d["on"] as? Bool ?? false
                ? CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")) : nil)
            resolve(id: id, result: ["success": true])
        case "coverCmd":
            cover?.command((payload as? [String: Any])?["cmd"] as? String ?? "")
            resolve(id: id, result: ["success": true])
        case "memoryStats":
            // Performance monitor by the console (13.180).
            resolve(id: id, result: ScrayMemoryStats.shared.snapshot())
        case "debugBundle":
            let resourcePath = Bundle.main.resourcePath ?? "nil"
            let rootContents = (try? FileManager.default.contentsOfDirectory(atPath: resourcePath)) ?? []
            let webContents = (try? FileManager.default.contentsOfDirectory(atPath: resourcePath + "/web")) ?? []
            resolve(id: id, result: [
                "resourcePath": resourcePath,
                "rootContents": rootContents,
                "webFolderContents": webContents
            ])
        default:
            reject(id: id, error: "Unknown action: \(action)")
        }
    }

    // MARK: - Loading the page (native 15.122)

    /// The page the app asked for - "index.html", or the dev server's URL.
    private var sourcePath: String?
    /// True while the Remote app's staging load is in flight, so a failure
    /// falls back to the bundled copy rather than leaving a blank screen.
    private var loadingRemote = false

    /// The Remote app's web-staging address (Info.plist ScrayRemoteWebURL,
    /// from the WEB_STAGING_URL secret at build time). nil in every other
    /// build, which then loads the bundled copy exactly as before.
    private static let remoteBase: String? = {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "ScrayRemoteWebURL") as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty, URL(string: raw) != nil else { return nil }
        return raw.hasSuffix("/") ? String(raw.dropLast()) : raw
    }()

    /// Called by the module's `source` prop. A full http(s) address (the dev
    /// server) loads as given; a bare file name loads from the web-staging
    /// folder in the Remote app, otherwise from the copy in the IPA.
    func loadSource(_ path: String) {
        sourcePath = path
        if path.hasPrefix("http") {
            loadingRemote = false
            if let url = URL(string: path) { webView.load(URLRequest(url: url)) }
            return
        }
        if let base = Self.remoteBase, let url = URL(string: base + "/" + path) {
            loadingRemote = true
            webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
            return
        }
        loadBundled(path)
    }

    private func loadBundled(_ path: String) {
        loadingRemote = false
        if let url = Bundle.main.url(forResource: "web/" + path, withExtension: nil) {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
    }

    /// No network, a missing folder, a server error: show the copy built into
    /// the IPA instead (its version line then shows the build's web version,
    /// which is how to tell).
    private func fallBackToBundled(_ why: String) {
        guard loadingRemote, let path = sourcePath else { return }
        NSLog("[ScrayNative] web-staging load failed (\(why)) - showing the bundled copy")
        loadBundled(path)
    }

    func webView(_ webView: WKWebView,
                 didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        fallBackToBundled(error.localizedDescription)
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if loadingRemote, navigationResponse.isForMainFrame,
           let http = navigationResponse.response as? HTTPURLResponse, http.statusCode >= 400 {
            decisionHandler(.cancel)
            fallBackToBundled("HTTP \(http.statusCode)")
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadingRemote = false
    }

    // MARK: - WKNavigationDelegate (web process killed)

    /// iOS can kill the page's WebContent process outright when memory runs
    /// out. The web view is then left blank and dead until the app restarts -
    /// indistinguishable from "it ground to a halt". Reload instead, which is
    /// what a restart was doing anyway (13.180).
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        cover?.setDirect(nil)
        webView.reload()
    }

    // MARK: - WKUIDelegate (new windows)

    /// Where the browser's house button goes when a link opened it rather than
    /// a deliberate trip. Same value the openBrowser bridge case falls back to.
    private static let defaultBrowserHome = "https://macnguyen.com/sp-staging-sql/"

    // Without this, WKWebView drops every target="_blank" link and every
    // window.open on the floor - silently, with no error anywhere. That is why
    // the Stash modal's StashDB links, "Open Link", "Excel db" and the report
    // link all did nothing at all in Native while working fine in Picker.
    //
    // Returning nil and handing the URL to ScrayBrowser gives them somewhere to
    // go, and deliberately the SAME somewhere: a link and a trip through the
    // Picker button end up in one tab list, sharing one cookie jar. Which is
    // what makes report.php ask for the password once rather than every time.
    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        // http(s) only. Anything else - mailto:, tel:, a custom scheme - is
        // dropped exactly as it is today rather than shoved into a web view
        // that cannot load it.
        if let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           scheme == "http" || scheme == "https" {
            ScrayBrowser.shared.present(url: url.absoluteString,
                                        home: Self.defaultBrowserHome,
                                        fromNative: true)
        }
        return nil
    }

    // MARK: - WKUIDelegate (JS dialogs)

    private func topViewController() -> UIViewController? {
        var top = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first?.windows.first(where: { $0.isKeyWindow })?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        guard let top = topViewController() else { completionHandler(); return }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        top.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        guard let top = topViewController() else { completionHandler(false); return }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        top.present(alert, animated: true)
    }

    private func resolve(id: String, result: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: result, options: []),
              let json = String(data: data, encoding: .utf8) else {
            reject(id: id, error: "Failed to serialize result")
            return
        }
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript("window._scrayResolve('\(id)', \(json));")
        }
    }

    private func reject(id: String, error: String) {
        let escaped = error.replacingOccurrences(of: "'", with: "\\'")
        DispatchQueue.main.async {
            self.webView.evaluateJavaScript("window._scrayReject('\(id)', '\(escaped)');")
        }
    }
}