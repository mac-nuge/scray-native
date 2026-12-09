import UIKit
import AVKit

// ============================================================================
// The download list behind the tray button and the ⋯ menu.
//
// ScrayDownloadJob (in ScrayDownloads.swift) is the *transfer* — file handles,
// KVO on WKDownload, the things that only exist while bytes are moving. This
// is the *history*: it outlives the transfer so a finished download is still
// there to look at, share or clear away, which is the half Safari's list is
// actually for. The browser drives it; the panel reads it.
// ============================================================================

final class ScrayDownloadRecord {

    enum State: Equatable { case active, paused, finished, failed, cancelled }

    let id: String
    let filename: String
    let started = Date()
    var total: Int64
    var received: Int64 = 0
    var state: State = .active
    var savedURL: URL?

    /// native 15.226: a finished download with nowhere to go yet - Ask Every
    /// Time's Save sheet was cancelled or swiped away. The file waits in temp
    /// and the row offers Save again.
    var unsavedURL: URL?

    /// Finished, not saved anywhere, and the file is still there to save.
    var needsSaving: Bool {
        state == .finished && savedURL == nil
            && unsavedURL.map { FileManager.default.fileExists(atPath: $0.path) } == true
    }

    // ---- Transfer rate -----------------------------------------------
    // Sampled, not averaged over the whole transfer: the question is "how
    // fast is it going now", and an all-time average still reads healthy
    // on a connection that died ten seconds ago. Smoothed because the raw
    // delta between two KVO ticks is far too jumpy to put on screen.

    /// Bytes per second, smoothed. Zero until the first window closes.
    private(set) var bytesPerSecond: Double = 0

    private var sampleBytes: Int64 = 0
    private var sampleAt: CFAbsoluteTime = 0

    /// Long enough for the number to settle, short enough to notice a stall.
    private static let sampleWindow: CFAbsoluteTime = 0.5

    /// Called on every progress update; only samples once the window elapses.
    func sample(received: Int64) {
        let now = CFAbsoluteTimeGetCurrent()
        if sampleAt == 0 { sampleAt = now; sampleBytes = received; return }

        let elapsed = now - sampleAt
        guard elapsed >= Self.sampleWindow else { return }

        // A resumed transfer reads its count off the file on disk, which can
        // go backwards if the destination was rebuilt. Never a negative rate.
        let instant = Double(max(0, received - sampleBytes)) / elapsed
        bytesPerSecond = bytesPerSecond == 0 ? instant
                                             : bytesPerSecond * 0.6 + instant * 0.4
        sampleBytes = received
        sampleAt = now
    }

    /// A pause must not come back as one very slow half-minute.
    func resetSampling() {
        bytesPerSecond = 0
        sampleBytes = received
        sampleAt = 0
    }

    /// "4.2 MB/s", or nil before the first window closes.
    var speedText: String? {
        guard state == .active, bytesPerSecond > 0 else { return nil }
        return Self.rateFormatter.string(fromByteCount: Int64(bytesPerSecond)) + "/s"
    }

    /// "2m 13s left". Needs both a known total and a rate to divide by.
    var etaText: String? {
        guard state == .active, bytesPerSecond > 0, total > 0, received < total else { return nil }
        let seconds = Double(total - received) / bytesPerSecond
        guard seconds.isFinite, seconds < 60 * 60 * 24 else { return nil }
        return Self.etaFormatter.string(from: seconds).map { "\($0) left" }
    }

    private static let rateFormatter: ByteCountFormatter = {
        let f = ByteCountFormatter()
        f.countStyle = .file
        f.allowsNonnumericFormatting = false
        return f
    }()

    private static let etaFormatter: DateComponentsFormatter = {
        let f = DateComponentsFormatter()
        f.allowedUnits = [.hour, .minute, .second]
        f.unitsStyle = .abbreviated
        f.maximumUnitCount = 2
        return f
    }()

    /// Where the bytes came from, kept so a failed transfer can be re-issued.
    /// nil for the blob:/data: route: those URLs are page-scoped and usually
    /// revoked the moment the page moves on, so there is nothing to retry.
    var sourceURL: URL?
    var message: String?

    /// Transferring or stopped-but-resumable, as opposed to done with.
    var isLive: Bool { state == .active || state == .paused }

    /// Only a failure with a re-requestable source can be started again.
    var canRetry: Bool { state == .failed && sourceURL != nil }

    init(id: String, filename: String, total: Int64) {
        self.id = id
        self.filename = filename
        self.total = total
    }
}

final class ScrayDownloadCenter {

    static let shared = ScrayDownloadCenter()

    /// Newest first, the way Safari's list reads.
    private(set) var records: [ScrayDownloadRecord] = []

    /// Claimed by whoever is currently showing the list, released on the way
    /// out. One slot is enough — only one panel can be up at a time.
    var onChange: (() -> Void)?

    /// The browser's own hook, held for the life of the browser. Separate from
    /// onChange so the panel appearing and disappearing can't unhook the badge.
    var onCountChange: (() -> Void)?

    var activeCount: Int { records.filter { $0.state == .active }.count }

    /// The bar above the toolbar is driven by ScrayDownloadJob, not by these
    /// records, so it comes here for the rate rather than keeping a second
    /// set of samples that would drift from the list's.
    func speedText(id: String) -> String? {
        records.first(where: { $0.id == id })?.speedText
    }

    /// What the tray badge counts: finished and not yet cleared away.
    var completedCount: Int { records.filter { $0.state == .finished }.count }

    /// Paused still counts as live — "Clear" must not sweep away something
    /// you're part-way through and meant to come back to.
    var hasFinished: Bool { records.contains { !$0.isLive } }

    @discardableResult
    func begin(id: String, filename: String, total: Int64, source: URL? = nil) -> ScrayDownloadRecord {
        let record = ScrayDownloadRecord(id: id, filename: filename, total: total)
        record.sourceURL = source
        records.insert(record, at: 0)
        changed()
        return record
    }

    func progress(id: String, received: Int64, total: Int64) {
        guard let r = records.first(where: { $0.id == id }), r.state == .active else { return }
        r.sample(received: received)
        r.received = received
        if total > 0 { r.total = total }
        changed()
    }

    func pause(id: String) {
        guard let r = records.first(where: { $0.id == id }), r.state == .active else { return }
        r.state = .paused
        r.resetSampling()
        changed()
    }

    func resume(id: String) {
        guard let r = records.first(where: { $0.id == id }), r.state == .paused else { return }
        r.resetSampling()
        r.state = .active
        changed()
    }

    func finish(id: String, savedURL: URL?) {
        guard let r = records.first(where: { $0.id == id }) else { return }
        r.state = .finished
        r.savedURL = savedURL
        if savedURL != nil { r.unsavedURL = nil; r.message = nil }
        if r.total <= 0 { r.total = r.received }
        changed()
    }

    /// native 15.226: downloaded, and waiting for Ask Every Time's Save sheet.
    /// Until it's saved the row shows ⤓ Save, so a sheet dismissed by mistake
    /// can be brought back.
    func hold(id: String, file: URL) {
        guard let r = records.first(where: { $0.id == id }) else { return }
        r.state = .finished
        r.savedURL = nil
        r.unsavedURL = file
        if r.total <= 0 { r.total = r.received }
        changed()
    }

    /// The temp copy of a download that was never saved - binned with its row.
    private func discardUnsaved(_ r: ScrayDownloadRecord) {
        guard r.savedURL == nil, let f = r.unsavedURL else { return }
        try? FileManager.default.removeItem(at: f.deletingLastPathComponent())
        r.unsavedURL = nil
    }

    func fail(id: String, message: String) {
        guard let r = records.first(where: { $0.id == id }), r.isLive else { return }
        r.state = .failed
        r.message = message
        changed()
    }

    /// Put a failed row back into flight. The record is reused rather than a
    /// second one added, so a flaky connection needing three goes leaves one
    /// row behind rather than three.
    func retry(id: String) {
        guard let r = records.first(where: { $0.id == id }), r.state == .failed else { return }
        r.state = .active
        r.received = 0
        r.resetSampling()
        r.message = nil
        changed()
    }

    func cancel(id: String) {
        guard let r = records.first(where: { $0.id == id }), r.isLive else { return }
        r.state = .cancelled
        changed()
    }

    func remove(id: String) {
        records.filter { $0.id == id }.forEach(discardUnsaved)
        records.removeAll { $0.id == id }
        changed()
    }

    /// Leaves rows still waiting to be saved (native 15.226): clearing the
    /// list shouldn't throw away a download nobody has put anywhere yet.
    func clearFinished() {
        records.removeAll { !$0.isLive && !$0.needsSaving }
        changed()
    }

    private func changed() {
        DispatchQueue.main.async {
            self.onChange?()
            self.onCountChange?()
        }
    }
}

// ============================================================================

final class ScrayDownloadCell: UITableViewCell {

    /// Tapped straight on the row. Swiping to reach a control you need
    /// mid-transfer was fiddly enough to be a bug in its own right.
    var onPauseResume: (() -> Void)?
    var onCancel: (() -> Void)?

    /// Failed rows only. Retry re-requests from the original URL; remove drops
    /// the row without going through the swipe, which is hard to find when the
    /// row is the one thing on screen you want rid of.
    var onRetry: (() -> Void)?
    var onRemove: (() -> Void)?
    /// native 15.226: a finished download waiting for somewhere to go.
    var onSave: (() -> Void)?

    private let icon = UIImageView()
    private let nameLabel = UILabel()
    private let detailLabel = UILabel()
    private let bar = UIProgressView(progressViewStyle: .default)
    private let pauseButton = UIButton(type: .system)
    private let cancelButton = UIButton(type: .system)
    private let retryButton = UIButton(type: .system)
    private let removeButton = UIButton(type: .system)
    private let saveButton = UIButton(type: .system)

    private static let formatter: ByteCountFormatter = {
        let f = ByteCountFormatter()
        f.countStyle = .file
        return f
    }()

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        build()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    private func build() {
        icon.contentMode = .scaleAspectFit
        icon.setContentHuggingPriority(.required, for: .horizontal)
        icon.widthAnchor.constraint(equalToConstant: 26).isActive = true

        nameLabel.font = .systemFont(ofSize: 15, weight: .medium)
        nameLabel.lineBreakMode = .byTruncatingMiddle

        detailLabel.font = .systemFont(ofSize: 11)
        detailLabel.textColor = .secondaryLabel
        detailLabel.lineBreakMode = .byTruncatingTail

        bar.progressTintColor = UIColor(red: 1.0, green: 0.596, blue: 0.0, alpha: 1.0) // #ff9800

        let text = UIStackView(arrangedSubviews: [nameLabel, detailLabel, bar])
        text.axis = .vertical
        text.spacing = 3

        for (button, symbol, action) in [
            (pauseButton, "pause.circle", #selector(pauseTapped)),
            (cancelButton, "xmark.circle", #selector(cancelTapped)),
            (retryButton, "arrow.clockwise.circle", #selector(retryTapped)),
            (removeButton, "trash.circle", #selector(removeTapped)),
            (saveButton, "square.and.arrow.down", #selector(saveTapped))
        ] {
            button.setImage(UIImage(systemName: symbol), for: .normal)
            button.addTarget(self, action: action, for: .touchUpInside)
            button.setContentHuggingPriority(.required, for: .horizontal)
            button.setContentCompressionResistancePriority(.required, for: .horizontal)
            button.widthAnchor.constraint(equalToConstant: 40).isActive = true
            button.heightAnchor.constraint(equalToConstant: 40).isActive = true
        }
        pauseButton.tintColor = .systemBlue
        retryButton.tintColor = .systemBlue
        saveButton.tintColor = .systemBlue
        removeButton.tintColor = .tertiaryLabel
        cancelButton.tintColor = .systemRed

        // Hidden arranged subviews collapse, so the two failure controls cost
        // nothing on the rows that never show them.
        let row = UIStackView(arrangedSubviews: [icon, text, pauseButton, cancelButton,
                                                 retryButton, saveButton, removeButton])
        row.axis = .horizontal
        row.alignment = .center
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(row)

        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 16),
            row.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -16),
            row.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 10),
            row.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -10)
        ])
    }

    @objc private func pauseTapped() { onPauseResume?() }
    @objc private func cancelTapped() { onCancel?() }
    @objc private func retryTapped() { onRetry?() }
    @objc private func removeTapped() { onRemove?() }
    @objc private func saveTapped() { onSave?() }

    /// `number` is the row's position in the list, printed in front of the
    /// name (native 13.200) so a list of near-identical names can be talked
    /// about. Newest is 1, the same order the list itself reads in.
    func configure(with r: ScrayDownloadRecord, number: Int? = nil) {
        nameLabel.text = number.map { "\($0). \(r.filename)" } ?? r.filename
        let f = Self.formatter

        // Controls only make sense while there's something to control.
        pauseButton.isHidden = !r.isLive
        cancelButton.isHidden = !r.isLive
        // Retry needs a source to go back to; a blob built in the page has none.
        retryButton.isHidden = !r.canRetry
        saveButton.isHidden = !r.needsSaving
        removeButton.isHidden = r.state != .failed && !r.needsSaving
        pauseButton.setImage(UIImage(systemName: r.state == .paused ? "play.circle" : "pause.circle"),
                             for: .normal)

        switch r.state {
        case .active:
            icon.image = UIImage(systemName: "arrow.down.circle")
            icon.tintColor = .systemBlue
            bar.isHidden = false
            if r.total > 0 {
                bar.setProgress(Float(min(1.0, Double(r.received) / Double(r.total))), animated: false)
                detailLabel.text = [
                    "\(f.string(fromByteCount: r.received)) of \(f.string(fromByteCount: r.total))",
                    r.speedText,
                    r.etaText
                ].compactMap { $0 }.joined(separator: " · ")
            } else {
                bar.setProgress(0, animated: false)
                detailLabel.text = [f.string(fromByteCount: r.received), r.speedText]
                    .compactMap { $0 }.joined(separator: " · ")
            }

        case .paused:
            icon.image = UIImage(systemName: "pause.circle.fill")
            icon.tintColor = .systemOrange
            bar.isHidden = false
            if r.total > 0 {
                bar.setProgress(Float(min(1.0, Double(r.received) / Double(r.total))), animated: false)
                detailLabel.text = "Paused · \(f.string(fromByteCount: r.received)) of \(f.string(fromByteCount: r.total))"
            } else {
                bar.setProgress(0, animated: false)
                detailLabel.text = "Paused · \(f.string(fromByteCount: r.received))"
            }

        case .finished where r.needsSaving:
            icon.image = UIImage(systemName: "arrow.down.doc.fill")
            icon.tintColor = .systemOrange
            bar.isHidden = true
            detailLabel.text = "\(f.string(fromByteCount: r.total)) · Not saved yet - tap ⤓ to choose where"

        case .finished:
            icon.image = UIImage(systemName: "checkmark.circle.fill")
            icon.tintColor = .systemGreen
            bar.isHidden = true
            if let saved = r.savedURL {
                let folder = saved.deletingLastPathComponent().lastPathComponent
                detailLabel.text = "\(f.string(fromByteCount: r.total)) · \(folder)"
            } else {
                detailLabel.text = f.string(fromByteCount: r.total)
            }

        case .failed:
            icon.image = UIImage(systemName: "exclamationmark.circle.fill")
            icon.tintColor = .systemRed
            bar.isHidden = true
            detailLabel.text = r.message ?? "Failed"

        case .cancelled:
            icon.image = UIImage(systemName: "xmark.circle")
            icon.tintColor = .tertiaryLabel
            bar.isHidden = true
            detailLabel.text = "Cancelled"
        }

        // Only a finished file still sitting on disk can be opened.
        let openable = r.state == .finished
            && r.savedURL.map { FileManager.default.fileExists(atPath: $0.path) } == true
        accessoryType = openable ? .disclosureIndicator : .none
        selectionStyle = openable || r.needsSaving ? .default : .none
    }
}

// ============================================================================

final class ScrayDownloadsViewController: UITableViewController {

    /// Handed back to the browser, which owns the actual transfer.
    var onCancel: ((String) -> Void)?
    var onPause: ((String) -> Void)?
    var onResume: ((String) -> Void)?
    var onRetry: ((String) -> Void)?
    /// native 15.226: Save a finished download whose Save sheet was dismissed.
    var onSave: ((String) -> Void)?
    /// A finished video inside the linked video folder was tapped (native
    /// 13.195). Gets the path relative to that folder; the browser closes and
    /// Scray's player takes it from there.
    var onPlayInScray: ((String) -> Void)?

    private var reloadScheduled = false
    /// Scope held open while iOS's player reads a file from a picked folder.
    private var scopedPlaybackURL: URL?
    private let emptyLabel = UILabel()
    private let summaryLabel: UILabel = {
        let l = UILabel()
        l.font = .systemFont(ofSize: 13, weight: .semibold)
        l.textColor = .secondaryLabel
        l.textAlignment = .center
        return l
    }()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Downloads"
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done,
                                                           target: self, action: #selector(doneTapped))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "Clear", style: .plain,
                                                            target: self, action: #selector(clearTapped))
        tableView.register(ScrayDownloadCell.self, forCellReuseIdentifier: "dl")
        tableView.rowHeight = UITableView.automaticDimension
        tableView.estimatedRowHeight = 64

        emptyLabel.text = "No downloads"
        emptyLabel.textColor = .secondaryLabel
        emptyLabel.textAlignment = .center
        emptyLabel.font = .systemFont(ofSize: 15)
        tableView.backgroundView = emptyLabel
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        ScrayDownloadCenter.shared.onChange = { [weak self] in self?.scheduleReload() }
        // Back from iOS's player (presented full screen, so this fires).
        releasePlaybackScope()
        refresh()
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        ScrayDownloadCenter.shared.onChange = nil
        // The whole list going away, not just the player going up over it.
        if navigationController?.isBeingDismissed == true || isBeingDismissed { releasePlaybackScope() }
    }

    /// Progress fires per chunk; reloading the table that often would fight
    /// the scroll. Coalesce into a quarter-second tick.
    private func scheduleReload() {
        guard !reloadScheduled else { return }
        reloadScheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.reloadScheduled = false
            self?.refresh()
        }
    }

    private func refresh() {
        let center = ScrayDownloadCenter.shared
        emptyLabel.isHidden = !center.records.isEmpty
        navigationItem.rightBarButtonItem?.isEnabled = center.hasFinished
        // How many are in the list, and how many of those are still moving
        // (native 13.200): "Downloads (12)" or "Downloads (12 · 3 active)".
        let total = center.records.count
        let active = center.activeCount
        title = total == 0
            ? "Downloads"
            : (active > 0 ? "Downloads (\(total) · \(active) active)" : "Downloads (\(total))")
        // A summary line over the list (native 14.9), so the totals are there
        // to read rather than squeezed into the title.
        if total == 0 {
            tableView.tableHeaderView = nil
        } else {
            let done = center.completedCount
            let failed = center.records.filter { $0.state == .failed }.count
            var bits = ["\(total) download\(total == 1 ? "" : "s")"]
            if done > 0 { bits.append("\(done) done") }
            if active > 0 { bits.append("\(active) active") }
            if failed > 0 { bits.append("\(failed) failed") }
            summaryLabel.text = bits.joined(separator: "  ·  ")
            summaryLabel.frame = CGRect(x: 0, y: 0, width: tableView.bounds.width, height: 34)
            tableView.tableHeaderView = summaryLabel
        }
        tableView.reloadData()
    }

    @objc private func doneTapped() { dismiss(animated: true) }

    @objc private func clearTapped() {
        ScrayDownloadCenter.shared.clearFinished()
        refresh()
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        ScrayDownloadCenter.shared.records.count
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "dl", for: indexPath)
        if let cell = cell as? ScrayDownloadCell,
           let record = record(at: indexPath) {
            cell.configure(with: record, number: indexPath.row + 1)
            cell.onPauseResume = { [weak self] in
                guard let self = self else { return }
                if record.state == .paused { self.onResume?(record.id) }
                else { self.onPause?(record.id) }
                self.refresh()
            }
            cell.onCancel = { [weak self] in
                self?.onCancel?(record.id)
                self?.refresh()
            }
            cell.onRetry = { [weak self] in
                self?.onRetry?(record.id)
                self?.refresh()
            }
            cell.onRemove = { [weak self] in
                ScrayDownloadCenter.shared.remove(id: record.id)
                self?.refresh()
            }
            cell.onSave = { [weak self] in self?.onSave?(record.id) }
        }
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        if let held = record(at: indexPath), held.needsSaving { onSave?(held.id); return }   // native 15.226
        guard let record = record(at: indexPath),
              record.state == .finished,
              let url = record.savedURL,
              FileManager.default.fileExists(atPath: url.path) else { return }

        // A video plays instead of opening the share sheet (native 13.195):
        // in Scray's player when it's in the linked video folder, so scores
        // and history work; otherwise in iOS's player if AVPlayer can read it.
        // Anything else - and mkv/avi outside the library - still shares.
        let ext = url.pathExtension.lowercased()
        if Self.libraryExtensions.contains(ext),
           let play = onPlayInScray,
           let relative = Self.libraryRelativePath(of: url) {
            play(relative)
            return
        }
        if Self.systemPlayerExtensions.contains(ext) {
            playInSystemPlayer(url)
            return
        }

        // A file inside a user-picked folder is only readable while its
        // security scope is held, and the share sheet reads it asynchronously
        // — so the scope stays open until the sheet goes away.
        let scoped = url.startAccessingSecurityScopedResource()
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in
            if scoped { url.stopAccessingSecurityScopedResource() }
        }
        share.popoverPresentationController?.sourceView = tableView.cellForRow(at: indexPath)
        present(share, animated: true)
    }

    override func tableView(_ tableView: UITableView,
                            trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath)
                            -> UISwipeActionsConfiguration? {
        guard let record = record(at: indexPath) else { return nil }

        // Live rows carry their own pause and cancel buttons — no swipe, so
        // a stray horizontal drag while scrolling can't do anything.
        guard !record.isLive else { return nil }

        let remove = UIContextualAction(style: .destructive, title: "Remove") { [weak self] _, _, done in
            ScrayDownloadCenter.shared.remove(id: record.id)
            self?.refresh()
            done(true)
        }
        return UISwipeActionsConfiguration(actions: [remove])
    }

    // ---- Playing a download (native 13.195) --------------------------------

    /// What BookmarkStore.listVideoFiles counts as a video.
    private static let libraryExtensions: Set<String> = BookmarkStore.videoExtensions
    /// What AVPlayer can open on its own.
    private static let systemPlayerExtensions: Set<String> = ["mp4", "mov", "m4v"]

    /// The file's path inside the linked video folder, as the library scan
    /// would list it, or nil if it isn't in there.
    private static func libraryRelativePath(of url: URL) -> String? {
        guard let root = BookmarkStore.shared.rootURL else { return nil }
        let norm = { (u: URL) in u.standardizedFileURL.resolvingSymlinksInPath().path }
        let rootPath = norm(root)
        let filePath = norm(url)
        if filePath.hasPrefix(rootPath + "/") {
            return String(filePath.dropFirst(rootPath.count + 1))
        }
        // Two bookmarks to the same folder don't always resolve to the same
        // path spelling. Downloads land at the top of the download folder, so
        // a parent with the video folder's name is taken as that folder - the
        // same test Wholesale's pre-flight makes. If that's wrong, the page
        // finds no such file and says so.
        if url.deletingLastPathComponent().lastPathComponent == root.lastPathComponent {
            return url.lastPathComponent
        }
        return nil
    }

    private func playInSystemPlayer(_ url: URL) {
        releasePlaybackScope()
        if url.startAccessingSecurityScopedResource() { scopedPlaybackURL = url }
        let player = AVPlayerViewController()
        player.player = AVPlayer(url: url)
        player.modalPresentationStyle = .fullScreen
        present(player, animated: true) { player.player?.play() }
    }

    private func releasePlaybackScope() {
        scopedPlaybackURL?.stopAccessingSecurityScopedResource()
        scopedPlaybackURL = nil
    }

    private func record(at indexPath: IndexPath) -> ScrayDownloadRecord? {
        let records = ScrayDownloadCenter.shared.records
        return records.indices.contains(indexPath.row) ? records[indexPath.row] : nil
    }
}
