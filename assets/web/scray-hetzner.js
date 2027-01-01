// =========================================
// HETZNER SOURCE (native 15.10 - brought back from 14.51, undone in 14.52)
//
// Videos on the Hetzner Storage Box, added to this device's library as a
// source of their own - the way a phone folder is one, except nothing is on
// the phone: they stream through the gateway's signed URLs. The box has no
// sign-in to go through, which is what keeps OneDrive out of Native.
//
// Native's library holds only what its own scans find; a catalogue pull never
// adds a row (scrayApplyPulledRow ignores keys this device doesn't hold). So
// the box is fetched explicitly, like an account: the Hetzner button fetches,
// the pill re-fetches, the pill's cross removes. api.php's hetzner_list
// (browse 15.55) lists every catalogued video with a copy on the box.
//
// Rows are ordinary videoSource rows with routing fields of their own:
//   oneDriveId "hz:<video_key>", driveId "hetzner", accountKey "Hetzner::hetzner"
// - the same driveId/accountKey the catalogue gives a Hetzner file, so
// scrayIsHetznerVideo reads them the way Picker's does. isLocalVideo() is false
// for them, so local-file paths leave them alone; scrayApplyPulledRow keeps
// their routing fields and applies catalogue metadata (scores, bookmarks,
// tags, variant group, migrated_at) through the usual videoKey lookup.
// refreshVideoBeforeUse (player.js) asks hetzner_url for a signed URL.
//
// A file migrated from OneDrive is its own catalogue row on the box
// (<name>#hetzner), linked to the original as a variant - so a phone copy and
// its box copy are one list row with two size chips, the phone's lit
// (render.js). Only a box copy filed under the very same key as a phone file
// would list twice; that one is never added, and scrayHetznerDedupe drops it
// if a phone copy turns up later.
// =========================================

(function () {
  const ACCOUNT_KEY = "Hetzner::hetzner";
  const DRIVE_ID    = "hetzner";
  const NAME        = "Hetzner";
  const ID_PREFIX   = "hz:";
  const FLAG        = "scray.hetzner.enabled";

  /** A file on the box - the same test as Picker's scray-hetzner.js. */
  function isHetznerVideo(v) {
    if (!v) return false;
    const id = String(v.oneDriveId || v.one_drive_id || "");
    return id.startsWith(ID_PREFIX)
      || v.driveId === DRIVE_ID || v.drive_id === DRIVE_ID
      || String(v.accountKey || v.account_key || "").toLowerCase().endsWith("::" + DRIVE_ID);
  }
  window.scrayIsHetznerVideo = isHetznerVideo;
  window.isHetznerVideo = isHetznerVideo;
  const isHetznerRow = isHetznerVideo;

  function enabled() { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } }
  function setEnabled(on) { try { on ? localStorage.setItem(FLAG, "1") : localStorage.removeItem(FLAG); } catch {} }
  // native 15.51: how many videos the box held at the last fetch, for the pill's
  // "5,348 (423 on phone)". Whatever isn't a Hetzner row now is on the phone.
  const BOX_TOTAL = "scray.hetzner.boxTotal";
  function boxTotal() { try { return +localStorage.getItem(BOX_TOTAL) || 0; } catch { return 0; } }
  function setBoxTotal(n) { try { n ? localStorage.setItem(BOX_TOTAL, String(n)) : localStorage.removeItem(BOX_TOTAL); } catch {} }

  // native 15.180: what the last new-videos check found - { added, names, gone,
  // goneNames, changed } - or null when there's nothing to show. The pill goes
  // yellow while it's set; any fetch clears it. See checkNewVideos below.
  let NEWVID = null;
  let newVidAt = 0;

  function splitList(s) { return typeof s === "string" && s ? s.split(";").filter(Boolean) : []; }

  /** One hetzner_list row as a videoSource row. */
  function toRow(r) {
    const key      = r.video_key;
    const filename = r.filename || key;
    const hzPath   = String(r.hetzner_path || filename);
    const slash    = hzPath.lastIndexOf("/");
    // The folder on the box, no leading slash - the same shape as a phone
    // row's path, so the Move list lines them up (native 15.11).
    const dir      = slash > 0 ? hzPath.slice(0, slash) : "";
    const size = r.file_size_bytes != null ? Number(r.file_size_bytes) : null;
    const dur  = r.duration_ms != null ? Number(r.duration_ms) : null;
    const w    = r.width != null ? Number(r.width) : null;
    const h    = r.height != null ? Number(r.height) : null;
    const row = {
      oneDriveId: ID_PREFIX + key,
      driveId: DRIVE_ID,
      accountKey: ACCOUNT_KEY,
      accountName: NAME,
      path: dir,
      hetznerPath: hzPath,
      hetznerInstanceId: r.hetzner_instance_id || null,
      filename,
      downloadUrl: null,                 // signed on demand - they expire
      sizeBytes: size,
      durationMs: dur,
      createdDateTime: r.created_date || null,
      lastModifiedDateTime: r.last_modified_date || null,
      mimeType: r.mime_type || "video/mp4",
      width: w,
      height: h,
      orientation: typeof window.deriveOrientation === "function" ? window.deriveOrientation(w, h) : null,
      bitrate: null,
      tags: splitList(r.tags),
      bracketTags: splitList(r.bracket_tags),
      fingerprint: typeof window.buildVideoFingerprint === "function"
        ? window.buildVideoFingerprint({ filename, width: w, height: h, durationMs: dur, bitrate: null }) : null,
      fileFingerprint: typeof window.scrayFingerprint === "function"
        ? window.scrayFingerprint({ sizeBytes: size, durationMs: dur, width: w, height: h }) : null,
      videoKey: key,
      // native 15.95: the server's fingerprint of this row (browse 15.149) -
      // a re-fetch only asks again for rows whose fingerprint has changed.
      hzSig: r.sig || null,
      inCatalogue: true,                 // it came from the catalogue
      inOneDrive: !!r.in_onedrive,
      lastScanned: new Date().toISOString(),
    };
    for (let i = 1; i <= 5; i++) row[`level_${i}`] = r[`level_${i}`] || null;
    return row;
  }

  // ⚙️ Videos per page of the listing (native 15.50: 1000 rather than 2000, so
  // the count on the pill moves in more, smaller steps).
  const LIST_PAGE = 1000;
  async function listAll(onProgress) {
    const out = [];
    let after = "", total = 0;
    for (;;) {
      const res = await window.scrayApiCall("hetzner_list", { params: { after, limit: LIST_PAGE } });
      out.push(...(res.videos || []));
      // native 15.74: the first page carries the whole count (browse 15.112);
      // before that server, the count from the last fetch stands in.
      if (res.total != null) total = +res.total || 0;
      const of = total || boxTotal();
      onProgress?.(`Listing the box… ${out.length.toLocaleString()}${res.more ? "" : " videos"}`,
                   { stage: 1, done: out.length, total: res.more ? Math.max(of, out.length) : out.length });
      if (!res.more || !res.next) break;
      after = res.next;
    }
    return out;
  }

  // =========================================
  // INCREMENTAL RE-FETCH (native 15.95, browse 15.149)
  // A re-fetch used to list every video on the box (~6,000, a page of 1,000
  // at a time), rewrite every Hetzner row, and clear every row's
  // cataloguePath - so the sync after it re-pulled the full history of every
  // one of them. Now, once the rows here carry the server's fingerprint
  // (hzSig), a re-fetch asks for the manifest - every key and fingerprint,
  // nothing else - and then full rows only for keys that are new or whose
  // fingerprint changed. Unchanged rows aren't touched, keep their
  // cataloguePath, and get the ordinary delta sync. Keys no longer in the
  // manifest are removed, as before.
  // The fingerprint is worked out on the server from the listed row itself,
  // so a move, rename, new tag, duration read later or OneDrive copy gone all
  // change it - no change feed to keep in step.
  // Falls back to the full listing on the very first fetch (no rows), when no
  // row has a fingerprint yet (the first re-fetch after this update), or
  // against a server without the manifest.
  // =========================================
  // ⚙️ Keys per request when asking for the changed rows (the server takes
  // up to 5,000; smaller steps move the pill's count more often).
  const KEYS_PAGE = 500;

  /** What the library holds now: Hetzner rows by id, and the keys on the phone. */
  async function snapshot() {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const rows = await readAll(tx.objectStore(STORE_NAME));
    return {
      existing: new Map(rows.filter(isHetznerRow).map(v => [v.oneDriveId, v])),
      phoneKeys: phoneKeysOf(rows),
    };
  }

  /** null when the server has no manifest - the caller lists everything instead. */
  async function listChanges(snap, onProgress) {
    onProgress?.("Checking the box for changes…", { stage: 1, done: 0, total: 0 });
    const res = await api("hetzner_list", { manifest: 1 });
    if (!res || !Array.isArray(res.manifest)) return null;
    const all = new Set();
    const want = [];
    let skipped = 0;
    for (const [key, sig] of res.manifest) {
      if (!key) continue;
      all.add(key);
      if (snap.phoneKeys.has(key)) { skipped++; continue; }   // the phone copy wins
      const prior = snap.existing.get(ID_PREFIX + key);
      if (!prior || !sig || prior.hzSig !== sig) want.push(key);
    }
    const rows = [];
    const say = () => onProgress?.(`Fetching ${want.length.toLocaleString()} new or changed…`,
                                   { stage: 1, done: rows.length, total: want.length });
    say();
    for (let i = 0; i < want.length; i += KEYS_PAGE) {
      const r = await api("hetzner_list", { keys: want.slice(i, i + KEYS_PAGE) });
      rows.push(...((r && r.videos) || []));
      say();
    }
    return { rows, all, total: all.size, skipped };
  }

  function readAll(store) {
    return new Promise((res, rej) => {
      const r = store.getAll();
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    });
  }
  function done(tx) {
    return new Promise((res, rej) => {
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error("transaction aborted"));
    });
  }
  const phoneKeysOf = rows => new Set(rows
    .filter(v => typeof window.isLocalVideo === "function" ? window.isLocalVideo(v) : v.driveId === "local")
    .map(v => v.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(v.filename) : ""))
    .filter(Boolean));

  /**
   * Fetch the box's catalogued videos into the library. Adds new ones, updates
   * ones already here, and drops Hetzner rows whose video has left the box or
   * now has a phone copy under the same key. Then a catalogue sync brings their
   * scores, bookmarks and variant links down, as it does after a folder scan.
   */
  // native 15.50: each step says what it's doing on the pill, and a failure
  // says which step failed and what that means for the library.
  function stepError(step, err, extra) {
    const why = (err && err.message) || String(err);
    const text = {
      listing: `Couldn't list the Hetzner box - ${why}. Nothing on the phone changed.`,
      saving:  `Listed the box, but couldn't save it to the phone's library - ${why}.`,
      syncing: `${extra || "The videos are in the library"}, but syncing their scores, bookmarks and tags failed - ${why}. Tap the pill twice to try again.`
    }[step] || why;
    return Object.assign(new Error(text), { step, cause: err });
  }

  async function fetchHetzner({ onProgress, rescan = true, full = false } = {}) {
    if (typeof window.scrayApiCall !== "function") throw new Error("the sync layer isn't loaded");
    // native 15.22: the server re-reads the box too, in the background - see
    // kickBoxRescan. This listing doesn't wait for it.
    if (rescan) kickBoxRescan();
    // native 15.95: only what changed, once the rows here have fingerprints.
    if (!full) {
      let snap = null;
      try { snap = await snapshot(); } catch (err) { console.warn("[hetzner] couldn't read the library, listing everything:", err); }
      if (snap && [...snap.existing.values()].some(v => v.hzSig)) {
        let ch;
        try { ch = await listChanges(snap, onProgress); } catch (err) { throw stepError("listing", err); }
        if (ch) {
          onProgress?.(`Saving ${ch.rows.length.toLocaleString()} to the library…`, { stage: 2, done: 0, total: ch.rows.length });
          try {
            return await saveAndSync(ch.rows, onProgress, ch);
          } catch (err) {
            throw err && err.step ? err : stepError("saving", err);
          }
        }
        console.log("[hetzner] no manifest on this server - listing everything");
      }
    }
    onProgress?.("Listing the box…", { stage: 1, done: 0, total: boxTotal() });
    let listed;
    try { listed = await listAll(onProgress); } catch (err) { throw stepError("listing", err); }
    onProgress?.(`Saving ${listed.length.toLocaleString()} to the library…`, { stage: 2, done: 0, total: listed.length });
    try {
      return await saveAndSync(listed, onProgress);
    } catch (err) {
      throw err && err.step ? err : stepError("saving", err);
    }
  }

  // inc (native 15.95): { all, total, skipped } from listChanges - `listed` is
  // then only the new and changed rows, and `all` every key still on the box.
  async function saveAndSync(listed, onProgress, inc = null) {
    const db = await openDB();
    const tx = db.transaction([STORE_NAME, META_STORE_NAME], "readwrite");
    const src = tx.objectStore(STORE_NAME);
    const meta = tx.objectStore(META_STORE_NAME);
    // Every read before the first write: an await on anything but this
    // transaction's own requests lets it auto-commit.
    const [rows, metas] = await Promise.all([readAll(src), readAll(meta)]);
    const phoneKeys = phoneKeysOf(rows);
    const haveMeta  = new Set(metas.map(m => m.oneDriveId));
    const existing  = new Map(rows.filter(isHetznerRow).map(v => [v.oneDriveId, v]));

    const keep = new Set();
    let added = 0, updated = 0, skipped = inc ? inc.skipped : 0, removed = 0;
    const now = new Date().toISOString();
    for (const r of listed) {
      if (!r || !r.video_key) continue;
      if (phoneKeys.has(r.video_key)) { skipped++; continue; }
      const row = toRow(r);
      keep.add(row.oneDriveId);
      const prior = existing.get(row.oneDriveId);
      // A re-fetch re-asks the catalogue for full history, like a folder
      // rescan does: cataloguePath stays unset until the sync after it.
      src.put(prior ? { ...prior, ...row, cataloguePath: undefined } : row);
      prior ? updated++ : added++;
      if (!haveMeta.has(row.oneDriveId)) {
        meta.put({
          oneDriveId: row.oneDriveId, user_score: null, notes: null, bookmarks: [],
          view_count: 0, time_viewed: 0, last_played: null, first_seen: now,
          f_tally: 0, updatedAt: now, updatedBy: "scan",
        });
      }
    }
    // Includes rows a 14.51 fetch left behind (accountKey "hetzner::box").
    // Incremental: unchanged rows weren't listed, so it goes by the manifest -
    // a row stays while its key is still on the box and not on the phone.
    for (const id of existing.keys()) {
      if (inc) {
        const key = id.startsWith(ID_PREFIX) ? id.slice(ID_PREFIX.length) : "";
        if (key && inc.all.has(key) && !phoneKeys.has(key)) continue;
      } else if (keep.has(id)) {
        continue;
      }
      src.delete(id); meta.delete(id); removed++;
    }
    await done(tx);
    setEnabled(true);
    NEWVID = null; newVidAt = Date.now();   // native 15.180: the library is up to date with the box now
    const total = inc ? inc.total : listed.length;
    const inLibrary = total - skipped;
    setBoxTotal(total);
    console.log(`[hetzner] ${inc ? `incremental: ${total} on the box, ${listed.length} new or changed` : `${total} listed`}: ` +
                `${added} added, ${updated} updated, ${removed} removed, ${skipped} already on the phone`);
    const tally = [added ? `+${added.toLocaleString()} new` : "", inc && updated ? `${updated.toLocaleString()} changed` : "",
                   removed ? `−${removed.toLocaleString()} gone` : ""].filter(Boolean).join(" · ");
    onProgress?.(`${inLibrary.toLocaleString()} in the library${tally ? " · " + tally : ""}`,
                 { stage: 2, done: total, total, added, removed, skipped });

    let checkError = null;
    if (typeof window.scraySyncLibrary === "function") {
      let res;
      try {
        res = await window.scraySyncLibrary({ quiet: true, onProgress });
      } catch (err) {
        throw stepError("syncing", err, `${inLibrary.toLocaleString()} Hetzner videos are in the library`);
      }
      checkError = (res && res.checkError) || null;
      await stampSynced();
    }
    if (typeof refreshAllLists === "function") refreshAllLists();
    if (typeof window.renderFolderPills === "function") await window.renderFolderPills();
    return { listed: total, added, updated, removed, skipped, checkError, incremental: !!inc };
  }

  /** What the user sees once a fetch is done (native 15.50). */
  function reportFetch(r) {
    const toast = (msg, colour) => {
      if (typeof window.showScoreConfirmation === "function") { try { window.showScoreConfirmation(msg, colour); return; } catch { /* below */ } }
      console.log("[hetzner]", msg);
    };
    const bits = [`☁ ${(r.listed - r.skipped).toLocaleString()} Hetzner videos`];
    if (r.added) bits.push(`+${r.added.toLocaleString()} new`);
    if (r.incremental && r.updated) bits.push(`${r.updated.toLocaleString()} changed`);
    if (r.incremental && !r.added && !r.updated && !r.removed) bits.push("no changes");
    if (r.removed) bits.push(`−${r.removed.toLocaleString()} gone`);
    if (r.checkError) {
      // The pull landed; only the check of this phone's own files didn't.
      console.warn("[hetzner] catalogue check:", r.checkError.message);
      toast(`⚠️ ${bits.join(" · ")} - synced, but the check of this phone's own files didn't finish: ${r.checkError.message}`, "#b8860b");
    } else {
      toast(`✅ ${bits.join(" · ")}`);
    }
  }
  /** A failed fetch, said plainly - and in the console with the underlying error. */
  function reportFetchError(err) {
    console.error("[hetzner] fetch failed:", err, err && err.cause);
    alert(`Hetzner: ${(err && err.message) || err}`);
  }

  /**
   * Box rescan (native 15.22). This list is the catalogue's idea of the box,
   * so a file moved, added or deleted over WinSCP only showed up once Picker
   * had fetched that folder. A re-fetch now also asks api.php to rescan the
   * box (hetzner_rescan, browse 15.73) - unless one finished in the last ten
   * minutes - and carries on listing without waiting: the rescan runs on the
   * server, reading every folder on the box. When it finishes with anything
   * changed, the list is fetched again, quietly, so moved files take their
   * new folders and new ones appear. Nothing waits on it, and closing the app
   * doesn't stop it (only this follow-up re-list).
   */
  let rescanWatching = false;
  const RESCAN_MIN_AGE_S = 600;
  // native 15.180: followUp "check" (the new-videos check) re-checks when the
  // rescan finds changes, so the pill goes yellow; "fetch" re-lists as before.
  function kickBoxRescan({ followUp = "fetch" } = {}) {
    if (rescanWatching) return;
    rescanWatching = true;
    const t0 = Date.now();
    const stop = () => { rescanWatching = false; };
    api("hetzner_rescan", { do: "start", device: device(), min_age: RESCAN_MIN_AGE_S }).then(r => {
      const st = r && r.scan && r.scan.state;
      const busy = s => s === "walking" || s === "reconciling" || s === "probing";   // probing: browse 15.74
      if (!busy(st)) { stop(); return; }    // recent enough, or couldn't start
      console.log(`[hetzner] box rescan ${r.already ? "already running" : "started"} on the server`);
      const tick = async () => {
        let z = {};
        try { z = (await api("hetzner_rescan", { do: "status" })).scan || {}; } catch {}
        if (busy(z.state) && Date.now() - t0 < 15 * 60 * 1000) {
          setTimeout(tick, 5000);
          return;
        }
        stop();
        const x = z.result || {};
        if (z.state !== "done") { if (z.error) console.warn("[hetzner] box rescan:", z.error); return; }
        console.log(`[hetzner] box rescanned: ${x.moved || 0} moved, ${x.added || 0} new, ${x.gone || 0} gone, details read for ${x.probed || 0}`);
        // Details read (duration, size) are worth a re-list too: they're what the rows show.
        if ((x.moved || 0) + (x.added || 0) + (x.gone || 0) + (x.probed || 0) > 0) {
          if (followUp === "check") {
            try { await checkNewVideos({ force: true, rescan: false }); } catch {}
            return;
          }
          // native 15.74: not on top of a fetch the pill is showing - after it.
          for (let w = 0; PROG && w < 600; w++) await new Promise(r => setTimeout(r, 1000));
          try { await fetchHetzner({ rescan: false }); }
          catch (err) { console.warn("[hetzner] re-list after the rescan failed:", err); }
        }
      };
      setTimeout(tick, 5000);
    }).catch(err => { stop(); console.warn("[hetzner] box rescan not started:", friendly(err)); });
  }

  /**
   * After a sync has pulled their full history, mark Hetzner rows as answered
   * so later syncs ask for deltas only (the same cataloguePath test
   * scraySyncLibrary applies to phone files).
   */
  async function stampSynced() {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const src = tx.objectStore(STORE_NAME);
    const rows = await readAll(src);
    rows.filter(v => isHetznerRow(v) && typeof v.cataloguePath !== "string")
        .forEach(v => src.put({ ...v, cataloguePath: v.path || "" }));
    await done(tx);
  }

  /** Remove every Hetzner row from this device's library. Nothing on the box changes. */
  async function removeHetzner() {
    const db = await openDB();
    const tx = db.transaction([STORE_NAME, META_STORE_NAME], "readwrite");
    const src = tx.objectStore(STORE_NAME);
    const meta = tx.objectStore(META_STORE_NAME);
    const rows = await readAll(src);
    let n = 0;
    rows.filter(isHetznerRow).forEach(v => { src.delete(v.oneDriveId); meta.delete(v.oneDriveId); n++; });
    await done(tx);
    setEnabled(false);
    setBoxTotal(0);
    NEWVID = null;
    console.log(`[hetzner] removed ${n} video(s) from this device's library`);
    if (typeof refreshAllLists === "function") refreshAllLists();
    if (typeof window.renderFolderPills === "function") await window.renderFolderPills();
    return n;
  }

  /** Drop Hetzner rows whose key now has a phone copy. Cheap; safe to call often. */
  async function dedupe() {
    const db = await openDB();
    const tx = db.transaction([STORE_NAME, META_STORE_NAME], "readwrite");
    const src = tx.objectStore(STORE_NAME);
    const meta = tx.objectStore(META_STORE_NAME);
    const rows = await readAll(src);
    const phoneKeys = phoneKeysOf(rows);
    let n = 0;
    rows.filter(v => isHetznerRow(v) && phoneKeys.has(v.videoKey)).forEach(v => {
      src.delete(v.oneDriveId); meta.delete(v.oneDriveId); n++;
    });
    await done(tx);
    if (n) console.log(`[hetzner] ${n} video(s) now on the phone - Hetzner rows dropped`);
    return n;
  }

  // ---- offline: what is on this phone (native 15.11) -------------------------
  // Every phone file is offline - it plays with no connection - and a Hetzner
  // row streams. render.js and ui.js set such a file's name bold and
  // underlined (scray-offline-title, as in Picker), and the Offline toggle
  // (randomiser.js) shows only these.
  window.scrayIsOffline = v => !!v && (typeof window.isLocalVideo === "function"
    ? window.isLocalVideo(v)
    : v.driveId === "local");

  // ---- D: save a Hetzner file to the phone (native 15.11) --------------------
  // The D paths call refreshVideoBeforeUse first, so downloadUrl is a fresh
  // signed link. ScrayOffline.swift downloads it into <video folder>/Offline/,
  // and a finished file is added to the library at once - after which the
  // sync drops the Hetzner row if it has the same key (the phone copy wins),
  // or the two sit as one row with P and H chips, the phone's lit.
  //
  // Progress (native 15.13) is the Upload panel's template (scray-upload.js):
  // #scrayOfflinePanel wears the same up-* classes and style.css styles both
  // panels with one set of rules - the file going down with its bar, %, size,
  // speed and time left, an "All" bar when there are several, ▾ to fold it to
  // a pill, the list with Retry, Clear. It sits where the Upload panel sits,
  // lifted clear of the corner buttons, and stacks above the Upload panel
  // when both are showing (placePanel).
  const OFFLINE_FOLDER = "Offline";
  const POLL_MS = 1000;
  // One entry per file: { id, filename, rowId, state, received, total, bps, error }
  // state: starting → downloading → adding → done | failed | cancelled
  // Starts folded to its pill (native 15.15) - tap it to open.
  const dl = { items: [], minimized: true, showList: false };
  let dlTimer = null;
  // native 15.237: how many files come down at once. The rest wait as "queued"
  // and start as others finish. Set from the panel's - / + and kept on this phone.
  // ⚙️ the default, and the range the stepper allows.
  const DL_MAX_KEY = "scrayDlMax";
  const DL_MAX_DEFAULT = 3, DL_MAX_MIN = 1, DL_MAX_MAX = 8;
  function dlMax() {
    let n = 0;
    try { n = +localStorage.getItem(DL_MAX_KEY) || 0; } catch { /* no storage */ }
    return n >= DL_MAX_MIN && n <= DL_MAX_MAX ? n : DL_MAX_DEFAULT;
  }
  function setDlMax(n) {
    n = Math.min(DL_MAX_MAX, Math.max(DL_MAX_MIN, n));
    try { localStorage.setItem(DL_MAX_KEY, String(n)); } catch { /* no storage */ }
  }
  const DL_ACTIVE = new Set(["starting", "downloading", "adding", "queued"]);
  // The ones holding a connection: they count against the limit.
  const DL_RUNNING = new Set(["starting", "downloading"]);

  const esc = s => String(s ?? "").replace(/[&<>"']/g, m =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  function fmtBytes(b) {
    let n = Number(b);
    if (!Number.isFinite(n) || n < 0) return "—";
    const u = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? String(n) : n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0)) + " " + u[i];
  }
  const fmtSpeed = bps => bps > 0 ? fmtBytes(bps) + "/s" : "";
  function fmtEta(sec) {
    if (!Number.isFinite(sec) || sec < 0 || sec > 86400 * 2) return "";
    sec = Math.round(sec);
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return `${m}m ${String(s).padStart(2, "0")}s`;
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  }
  const pct = (a, b) => b > 0 ? Math.min(100, Math.floor((a / b) * 100)) : 0;
  const dlFind = id => dl.items.find(i => i.id === id);
  const newDlId = () => "off-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const forgetJob = id => { try { window.ScrayBridge?.offlineForget?.(id)?.catch?.(() => {}); } catch {} };

  // ------------------------------------------------------------------ panel
  let panel = null;
  let upWatch = null;

  function showPanel(on) {
    if (!on) { if (panel) panel.hidden = true; return; }
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "scrayOfflinePanel";
      panel.addEventListener("click", onPanelClick);
      document.body.appendChild(panel);
      window.addEventListener("resize", placePanel);
    }
    panel.hidden = false;
    renderPanel();
  }

  /**
   * Both panels anchor to the same corner. When the Upload panel is showing,
   * this one sits on top of it rather than over it; otherwise style.css's
   * place (clear of the corner buttons) stands.
   */
  function placePanel() {
    if (!panel || panel.hidden) return;
    panel.style.bottom = "";
    panel.style.maxHeight = "";
    const up = document.getElementById("scrayUploadPanel");
    if (up && !upWatch && typeof ResizeObserver === "function") {
      upWatch = new ResizeObserver(() => placePanel());
      upWatch.observe(up);
    }
    if (!up || up.hidden) return;
    const r = up.getBoundingClientRect();
    if (!r.height) return;
    const mine = parseFloat(getComputedStyle(panel).bottom) || 0;
    const need = Math.round(window.innerHeight - r.top + 8);
    if (need <= mine) return;
    panel.style.bottom = `${need}px`;
    panel.style.maxHeight = `${Math.max(90, Math.round(r.top - 8 - 20))}px`;
  }

  function renderPanel() {
    if (!panel || panel.hidden) return;
    const items = dl.items;
    const actives = items.filter(i => DL_ACTIVE.has(i.state));
    const current = actives[0];
    const done = items.filter(i => i.state === "done");
    const failed = items.filter(i => i.state === "failed");

    // Batch figures: what's going and what's landed, so the bar doesn't jump
    // back when a file finishes.
    const batch = items.filter(i => i.state !== "cancelled" && i.state !== "failed");
    const bTotal = batch.reduce((a, i) => a + (i.total || 0), 0);
    const bGot   = batch.reduce((a, i) => a + (i.state === "done" || i.state === "adding" ? (i.total || 0) : (i.received || 0)), 0);
    const bps  = actives.reduce((a, i) => a + (i.bps || 0), 0);
    const left = actives.reduce((a, i) => a + Math.max(0, (i.total || 0) - (i.received || 0)), 0);
    const overallEta = bps > 0 ? fmtEta(left / bps) : "";

    panel.classList.toggle("is-min", dl.minimized);
    if (dl.minimized) {
      const label = current ? `${pct(bGot, bTotal)}%` : failed.length ? `${failed.length} failed` : done.length ? "✓" : "";
      panel.innerHTML = `<button class="up-pill" data-act="expand" title="Saving offline">⬇ ${esc(label)}</button>`;
      placePanel();
      return;
    }

    let head;
    if (current) {
      const one = (c) => {
        const p = pct(c.received, c.total);
        const eta = c.bps > 0 && c.total ? fmtEta((c.total - c.received) / c.bps) : "";
        const status = c.state === "queued" ? "waiting for a free slot…"
          : c.state === "starting" ? "asking for the file…"
          : c.state === "adding" ? "adding to the library…"
          : [c.total ? `${p}%` : "", c.total ? `${fmtBytes(c.received)} of ${fmtBytes(c.total)}` : fmtBytes(c.received),
             fmtSpeed(c.bps), eta && `${eta} left`].filter(Boolean).join(" · ");
        return `
        <div class="up-now">
          <div class="up-name" title="${esc(c.filename)}">${esc(c.filename)}</div>
          <div class="up-dest">Phone › ${esc(OFFLINE_FOLDER)}</div>
          <div class="up-bar"><i style="width:${c.state === "adding" ? 100 : p}%"></i></div>
          <div class="up-stat">${esc(status)}</div>
          ${c.state !== "adding" ? `<button class="up-link" data-act="cancel" data-id="${esc(c.id)}">Cancel this file</button>` : ""}
        </div>`;
      };
      head = actives.map(one).join("") + `
        ${batch.length > 1 ? `
        <div class="up-batch">
          <div class="up-bar thin"><i style="width:${pct(bGot, bTotal)}%"></i></div>
          <div class="up-stat">All: ${done.length} of ${batch.length} saved${actives.length > 1 ? `, ${actives.length} coming down` : ""} · ${fmtBytes(bGot)} of ${fmtBytes(bTotal)}${bps > 0 ? ` · ${fmtSpeed(bps)}` : ""}${overallEta ? ` · ${overallEta} left` : ""}</div>
        </div>` : ""}`;
    } else {
      head = `<div class="up-now"><div class="up-stat">${
        failed.length ? `${done.length} saved, ${failed.length} failed`
          : done.length ? `All ${done.length} saved to ${esc(OFFLINE_FOLDER)}` : "Nothing saved"}</div></div>`;
    }

    const rows = items.map(i => {
      const icon = { queued: "⏳", starting: "⬇", downloading: "⬇", adding: "⬇", done: "✓", failed: "✕", cancelled: "–" }[i.state];
      const cls = i.state === "downloading" || i.state === "starting" || i.state === "adding" ? "uploading" : i.state;
      const act = (i.state === "failed" || i.state === "cancelled")
        ? `<button class="up-link" data-act="retry" data-id="${esc(i.id)}">Retry</button>` : "";
      const sub = i.state === "failed" ? `<div class="up-err">${esc(i.error)}</div>`
        : i.state === "done" ? `<div class="up-sub">Phone › ${esc(OFFLINE_FOLDER)}</div>` : "";
      return `<li class="st-${cls}"><span class="up-ico">${icon}</span>
        <div class="up-li"><div class="up-li-name">${esc(i.filename)} ${i.total ? `<span class="up-size">${fmtBytes(i.total)}</span>` : ""}</div>${sub}</div>${act}</li>`;
    }).join("");

    panel.innerHTML = `
      <div class="up-head">
        <b>SAVING OFFLINE</b>
        <span class="up-grow"></span>
        <span class="up-max" title="How many files come down at once">
          <button class="up-link" data-act="max-" ${dlMax() <= DL_MAX_MIN ? "disabled" : ""}>−</button>
          <span>${dlMax()} at once</span>
          <button class="up-link" data-act="max+" ${dlMax() >= DL_MAX_MAX ? "disabled" : ""}>+</button>
        </span>
        ${!current && items.length ? `<button class="up-link" data-act="clear">Clear</button>` : ""}
        <button class="up-x" data-act="minimize" title="Minimise">▾</button>
      </div>
      ${head}
      ${current && items.length > 1 ? `<button class="up-link up-toggle" data-act="list">${dl.showList ? "Hide" : "Show"} the list (${items.length})</button>` : ""}
      ${!current || dl.showList ? `<ul class="up-list">${rows}</ul>` : ""}`;
    placePanel();
  }

  function onPanelClick(e) {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    e.stopPropagation();
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case "minimize": dl.minimized = true; renderPanel(); break;
      case "expand":   dl.minimized = false; renderPanel(); break;
      case "cancel":   cancelDownload(id); break;
      case "retry":    retryDownload(id).catch(err => failItem(dlFind(id), err)); break;
      case "clear":    clearFinished(); break;
      case "list":     dl.showList = !dl.showList; renderPanel(); break;
      case "max-":     setDlMax(dlMax() - 1); pump(); renderPanel(); break;
      case "max+":     setDlMax(dlMax() + 1); pump(); renderPanel(); break;
    }
  }

  // ------------------------------------------------------------------ jobs
  function failItem(it, err) {
    if (!it) return;
    it.state = "failed";
    it.bps = 0;
    it.error = String((err && err.message) || err || "download failed").replace(/^Error: /, "");
    renderPanel();
  }

  async function cancelDownload(id) {
    const it = dlFind(id);
    if (!it || !(it.state === "starting" || it.state === "downloading" || it.state === "queued")) return;
    it.state = "cancelled";
    it.bps = 0;
    renderPanel();
    try { await window.ScrayBridge.offlineCancel(id); } catch { /* not running on the native side, or still queued */ }
    forgetJob(id);
    pump();
  }

  function clearFinished() {
    dl.items = dl.items.filter(i => DL_ACTIVE.has(i.state));
    renderPanel();
    if (!dl.items.length) showPanel(false);
  }

  function ensureTimer() {
    if (!dlTimer) dlTimer = setInterval(() => { pollDownloads().catch(() => {}); }, POLL_MS);
  }

  /** A saved file into the library, as scrayPlayDownloaded does (native 13.195). */
  async function addToLibrary(relPath) {
    const got = await window.scrayLocalVideoRow(relPath);
    if (!got || !got.meta) throw new Error(`saved, but Scray can't read ${relPath}`);
    await saveVideos([got.row], getActiveFolderName(), "local", "local");
    // Brings its score and bookmarks down, and drops a same-key Hetzner row.
    if (typeof window.scraySyncLibrary === "function") {
      try { await window.scraySyncLibrary({ quiet: true }); } catch (err) { console.warn("[offline] sync:", err); }
    }
    if (typeof refreshAllLists === "function") refreshAllLists();
    if (typeof window.renderFolderPills === "function") await window.renderFolderPills();
    if (typeof window.syncOfflineOnlyToggleLabel === "function") window.syncOfflineOnlyToggleLabel();
  }

  async function pollDownloads() {
    const going = dl.items.filter(i => i.state === "downloading");
    if (!going.length) {
      pump();
      if (!dl.items.some(i => DL_ACTIVE.has(i.state))) { clearInterval(dlTimer); dlTimer = null; }
      return;
    }
    let jobs = [];
    try { jobs = ((await window.ScrayBridge.offlineStatus(going.map(i => i.id))) || {}).jobs || []; } catch { return; }
    for (const st of jobs) {
      const it = dlFind(st.id);
      if (!it || it.state !== "downloading") continue;
      it.received = Number(st.received) || 0;
      if (Number(st.total) > 0) it.total = Number(st.total);
      it.bps = Number(st.bytesPerSecond) || 0;
      if (st.state === "downloading") continue;
      it.bps = 0;
      if (st.state === "finished") {
        it.state = "adding";
        pump();                  // the connection is free now: start the next queued file
        renderPanel();
        try {
          await addToLibrary(st.path);
          it.state = "done";
          if (it.total) it.received = it.total;
        } catch (err) { failItem(it, err); }
        forgetJob(st.id);
      } else if (st.state === "failed") {
        failItem(it, st.error || "download failed");
        forgetJob(st.id);
      } else {                               // cancelled
        it.state = "cancelled";
        forgetJob(st.id);
      }
    }
    renderPanel();
  }

  /**
   * Start one file. `it` is an existing entry when this is a Retry, so the
   * list keeps its place; otherwise a new one joins the list.
   */
  async function startOffline(vid, it) {
    const id = newDlId();
    const total = Number(vid.sizeBytes) || 0;
    // native 15.237: at the limit, the file waits as "queued" until pump() starts it.
    const waiting = dl.items.filter(i => DL_RUNNING.has(i.state)).length >= dlMax();
    const state = waiting ? "queued" : "starting";
    if (it) {
      forgetJob(it.id);
      Object.assign(it, { id, state, vid, received: 0, total: total || it.total || 0, bps: 0, error: null });
    } else {
      it = { id, filename: vid.filename, rowId: vid.oneDriveId || null, state, vid, received: 0, total, bps: 0, error: null };
      dl.items.push(it);
    }
    // native 15.15: a new download starts with the panel folded to its pill.
    // If the panel is already on screen (open, or a Retry pressed in it), it
    // stays as it is.
    if (!panel || panel.hidden) dl.minimized = true;
    showPanel(true);
    if (waiting) { renderPanel(); ensureTimer(); return; }
    await launch(it, vid);
  }

  /** Hand one file to the native downloader and keep the progress timer going. */
  async function launch(it, vid) {
    try {
      await window.ScrayBridge.offlineStart({ id: it.id, url: vid.downloadUrl, filename: vid.filename, folder: OFFLINE_FOLDER });
    } catch (err) {
      const m = String((err && err.message) || err);
      // An app built before 15.11: the in-app browser's download instead.
      if (/Unknown action/i.test(m)) {
        dl.items = dl.items.filter(x => x !== it);
        if (!dl.items.length) showPanel(false); else renderPanel();
        browserDownload(vid);
        pump();
        return;
      }
      failItem(it, m);
      pump();
      return;
    }
    if (it.state === "starting") it.state = "downloading";
    renderPanel();
    ensureTimer();
  }

  /** Start queued files while there is room under the limit. */
  function pump() {
    let running = dl.items.filter(i => DL_RUNNING.has(i.state)).length;
    for (const it of dl.items) {
      if (running >= dlMax()) break;
      if (it.state !== "queued") continue;
      it.state = "starting";          // holds its place while it gets a fresh link
      running++;
      launchQueued(it);
    }
    renderPanel();
  }

  /** A queued file: a fresh link first, since the one it was queued with may have run out. */
  async function launchQueued(it) {
    let vid = null;
    try { vid = await window.refreshVideoBeforeUse({ ...it.vid }); } catch (err) { /* reported below */ }
    if (it.state !== "starting") return;          // cancelled while it waited
    if (!vid || !vid.downloadUrl) { failItem(it, "couldn't get a fresh link for this file"); pump(); return; }
    it.vid = vid;
    await launch(it, vid);
  }

  /** Retry: a fresh signed link for the same row, then start it again. */
  async function retryDownload(id) {
    const it = dlFind(id);
    if (!it || !(it.state === "failed" || it.state === "cancelled")) return;
    it.state = "starting"; it.error = null;
    renderPanel();
    const all = typeof getAllVideos === "function" ? await getAllVideos() : [];
    const want = nfcLower(it.filename);
    const row = (it.rowId && all.find(v => v.oneDriveId === it.rowId))
      || all.find(v => isHetznerRow(v) && nfcLower(v.filename) === want);
    if (!row) throw new Error("this file isn't in the Hetzner list any more - fetch Hetzner and press D again");
    const fresh = await window.refreshVideoBeforeUse({ ...row });
    if (!fresh || !fresh.downloadUrl) throw new Error("couldn't get a fresh link for this file");
    it.rowId = row.oneDriveId;
    await startOffline(fresh, it);
  }

  /**
   * After a reload the list is gone but Swift's downloads aren't: pick up
   * anything still coming down (or finished and not yet in the library).
   */
  async function recoverDownloads() {
    const b = window.ScrayBridge;
    if (!b || typeof b.offlineStatus !== "function") return;
    let jobs = [];
    try { jobs = ((await b.offlineStatus(null)) || {}).jobs || []; } catch { return; }
    for (const st of jobs) {
      if (dlFind(st.id)) continue;
      if (st.state === "downloading" || st.state === "finished") {
        dl.items.push({ id: st.id, filename: st.filename, rowId: null, state: "downloading",
          received: Number(st.received) || 0, total: Number(st.total) || 0, bps: 0, error: null });
      } else {
        forgetJob(st.id);
      }
    }
    if (dl.items.length) { showPanel(true); ensureTimer(); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(recoverDownloads, 500));
  else setTimeout(recoverDownloads, 500);

  /** Before 15.11's build: the signed link with dl=1 in the in-app browser. */
  function browserDownload(vid) {
    const url = vid.downloadUrl + (vid.downloadUrl.includes("?") ? "&" : "?") + "dl=1";
    if (window.ScrayBridge && typeof window.ScrayBridge.openBrowser === "function") {
      window.ScrayBridge.openBrowser(url).catch(err => console.error("[hetzner] download:", err));
    } else {
      window.open(url, "_blank");
    }
  }

  /**
   * D on a Hetzner row. Returns true when it took the row, false to leave the
   * caller's own path (which sets window.location.href - for a Hetzner file
   * that would navigate Scray's own page away).
   */
  function hetznerDownload(vid) {
    if (!isHetznerRow(vid) || !vid.downloadUrl) return false;
    if (window.ScrayBridge && typeof window.ScrayBridge.offlineStart === "function") {
      startOffline(vid).catch(err => alert(`Couldn't save ${vid.filename}: ${err.message || err}`));
    } else {
      browserDownload(vid);
    }
    return true;
  }
  window.scrayHetznerDownload = hetznerDownload;
  // native 15.240: the limit, readable and settable before a batch starts (the download confirm).
  window.scrayDlLimit = { get: dlMax, set: setDlMax, min: DL_MAX_MIN, max: DL_MAX_MAX };

  // ---- delete / rename / move on a streamed row (native 15.11) ---------------
  const api = (action, body) => window.scrayApiCall(action, { method: "POST", body: body || {} });
  const device = () => window.SCRAY_SYNC?.DEVICE_ID || "native";
  const nfcLower = s => String(s ?? "").normalize("NFC").trim().toLowerCase();
  const friendly = err => String((err && err.message) || err || "failed").replace(/^HTTP \d+: /, "");

  /** Forget a Hetzner row here only - the server has already dealt with the file. */
  async function forgetRow(v) {
    const id = v.oneDriveId;
    if (window.currentPlayingVideo?.oneDriveId === id && window.inlineVideoPlayer) {
      // native 15.285: in MPFS / FLS with a next video to go to, it stays in that mode (player.js).
      try { if (window.scrayReleaseForDelete) window.scrayReleaseForDelete(true); else window.inlineVideoPlayer.stop(); } catch {}
    }
    await deleteVideoFromDB(id, { localOnly: true });
    try {
      const db = await openDB();
      const tx = db.transaction(META_STORE_NAME, "readwrite");
      tx.objectStore(META_STORE_NAME).delete(id);
      await done(tx);
    } catch {}
    if (typeof removeVideoFromMemory === "function") removeVideoFromMemory(id);
    if (typeof window.removeRowFromLists === "function") window.removeRowFromLists(id);
    if (typeof refreshAllLists === "function") refreshAllLists();
    if (typeof window.renderFolderPills === "function") await window.renderFolderPills();
  }

  /**
   * Delete a streamed Hetzner file: delete_file deletes its copies (the box
   * has no recycle bin; a OneDrive copy under the same key goes to the
   * Recycle bin) and tombstones the catalogue row - the same action Native's
   * "delete everywhere" uses. Then the row leaves this library.
   */
  async function deleteRow(v) {
    const key = v.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(v.filename) : "");
    if (!key) throw new Error("no video key for this file");
    let res;
    try { res = await api("delete_file", { video_key: key, device: device() }); }
    catch (err) { throw new Error(friendly(err)); }
    await forgetRow(v);
    return res;
  }
  window.scrayHetznerDeleteRow = deleteRow;

  /**
   * Move a streamed Hetzner file to another folder on the box: hetzner_move
   * (browse 15.56 lets the device key do this). The row takes the new folder
   * and its tags at once; the next sync confirms them.
   */
  async function moveRow(v, destDir) {
    const iid = v.hetznerInstanceId;
    if (!iid) throw new Error("This Hetzner row is from before 15.11 - tap the Hetzner pill twice to re-fetch, then try again");
    const dest = String(destDir || "").replace(/\\/g, "/").replace(/^[\/*]+|\/+$/g, "");
    let r;
    try { r = await api("hetzner_move", { instance_id: iid, dest_dir: dest, device: device() }); }
    catch (err) { throw new Error(friendly(err)); }
    if (r && r.noop) return r;
    const facts = r.facts || {};
    const split = x => typeof x === "string" && x ? x.split(";").filter(Boolean) : [];
    const fields = {
      path: dest,
      hetznerPath: (dest ? dest + "/" : "") + (r.filename || v.filename),
      cataloguePath: undefined,          // re-ask the catalogue next sync
    };
    if (facts.tags !== undefined) fields.tags = split(facts.tags);
    if (facts.bracket_tags !== undefined) fields.bracketTags = split(facts.bracket_tags);
    for (let i = 1; i <= 5; i++) if (facts[`level_${i}`] !== undefined) fields[`level_${i}`] = facts[`level_${i}`] || null;
    if (typeof window.updateVideoInDB === "function") await window.updateVideoInDB(v.oneDriveId, fields, { fromSync: true });
    if (typeof window.updateVideoInMemory === "function") window.updateVideoInMemory(v.oneDriveId, fields);
    Object.assign(v, fields);
    if (typeof refreshAllLists === "function") refreshAllLists();
    return r;
  }
  window.scrayHetznerMoveRow = moveRow;

  /**
   * The Hetzner copies of the same file that a phone file is linked to: rows
   * in this library that stream from the box, in the phone file's variant
   * group, under the same file name (a migrated copy keeps its name, and is
   * filed as <name>#hetzner when OneDrive holds the name). "Everywhere" on the
   * phone file reaches these too. A linked copy with another name is another
   * file - a 4K version, say - and is left alone.
   */
  async function linkedCopies(video, name) {
    const g = video && video.variant_group;
    if (!g || typeof getAllVideos !== "function") return [];
    const key = video.videoKey;
    const want = nfcLower(name || video.filename);
    return (await getAllVideos()).filter(x => isHetznerRow(x) && String(x.variant_group || "") === String(g)
      && x.videoKey !== key && nfcLower(x.filename) === want);
  }
  window.scrayHetznerLinkedCopies = linkedCopies;

  /**
   * A phone file deleted from the phone only (native 15.167). While it existed,
   * the box copy filed under the very same key was never added (see the note at
   * the top), so with the phone copy gone the file vanished from its variants
   * until a Hetzner re-fetch. This asks the box for just that key, adds its row
   * and pulls that key's catalogue data - one small request pair, no re-fetch -
   * so the P chip turns into an H chip at once. Does nothing when Hetzner isn't
   * on here, the key isn't on the box, or a copy is already in the library.
   */
  async function restoreAfterPhoneDelete(video) {
    if (!enabled() || !video || typeof window.scrayApiCall !== "function") return false;
    const key = video.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(video.filename) : "");
    if (!key) return false;
    const res = await api("hetzner_list", { keys: [key] });
    const listed = ((res && res.videos) || []).find(x => x && x.video_key === key);
    if (!listed) return false;
    const db = await openDB();
    const tx = db.transaction([STORE_NAME, META_STORE_NAME], "readwrite");
    const src = tx.objectStore(STORE_NAME);
    const meta = tx.objectStore(META_STORE_NAME);
    const rows = await readAll(src);
    if (phoneKeysOf(rows).has(key) || rows.some(v => v.oneDriveId === ID_PREFIX + key)) {
      await done(tx);
      return false;
    }
    const row = toRow(listed);
    if (video.variant_group) row.variant_group = video.variant_group;
    src.put(row);
    meta.put({
      oneDriveId: row.oneDriveId, user_score: null, notes: null, bookmarks: [],
      view_count: 0, time_viewed: 0, last_played: null, first_seen: new Date().toISOString(),
      f_tally: 0, updatedAt: new Date().toISOString(), updatedBy: "scan",
    });
    await done(tx);
    // Its scores, bookmarks, tags and variant group, for this one key.
    try { if (typeof window.scrayPullScoped === "function") await window.scrayPullScoped([key], 0); }
    catch (e) { console.warn("[hetzner] catalogue data for the restored copy:", e); }
    if (typeof refreshAllLists === "function") refreshAllLists();
    return true;
  }
  window.scrayHetznerRestoreAfterPhoneDelete = restoreAfterPhoneDelete;


  window.scrayHetznerFetch  = fetchHetzner;
  window.scrayHetznerRemove = removeHetzner;
  window.scrayHetznerDedupe = dedupe;

  // ---- the pill ------------------------------------------------------------
  // Drawn after the folder pills, in the same row and the same style. Tap to
  // arm, tap again to re-fetch; the cross arms, a tap on the pill removes -
  // the two-tap pattern the folder pills use, since confirm() is unreliable
  // in WKWebView.
  // ---- fetch progress in the pill (native 15.74) -----------------------------
  // A first add or a re-fetch draws the pill at once and shows the fetch in it:
  // which of the three steps (list the box, save to the library, sync scores),
  // how far through it, the whole thing as a bar behind the text, and the time
  // so far. The top-row Hetzner button just disappears.
  const STEP_NAMES = ["", "Listing the box", "Saving to the library", "Syncing scores & bookmarks"];
  // ⚙️ How much of the bar each step fills: listing is the long one.
  const STEP_SPAN = [null, [0, 0.45], [0.45, 0.55], [0.55, 1]];
  let PROG = null;          // { t0, stage, done, total, extra, doneText, tick }
  const fmtClock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function progStart() {
    clearInterval(PROG && PROG.tick);
    PROG = { t0: Date.now(), stage: 1, done: 0, total: boxTotal(), extra: "", doneText: null, tick: null };
    PROG.tick = setInterval(progPaint, 1000);
  }
  /** onProgress(text, info) - info from this file; the sync step's text is read for its "x of y". */
  function progSet(text, info) {
    if (!PROG) return;
    if (info && info.stage) {
      PROG.stage = info.stage;
      PROG.done = info.done || 0;
      PROG.total = info.total || 0;
      if (info.stage === 2 && info.done && info.done === info.total) {
        const bits = [];
        if (info.added) bits.push(`+${info.added.toLocaleString()} new`);
        if (info.removed) bits.push(`−${info.removed.toLocaleString()} gone`);
        if (info.skipped) bits.push(`${info.skipped.toLocaleString()} on phone`);
        PROG.extra = bits.join(" · ");
      }
    } else {
      const t = String(text || "");
      PROG.stage = 3;
      const m = /([\d,]+) of ([\d,]+)/.exec(t), only = /Syncing scores… ([\d,]+) videos/.exec(t);
      if (m) { PROG.done = +m[1].replace(/,/g, ""); PROG.total = +m[2].replace(/,/g, ""); }
      else if (only) { PROG.done = 0; PROG.total = +only[1].replace(/,/g, ""); }
      else if (/Finishing/.test(t)) { PROG.done = PROG.total = PROG.total || 1; PROG.note = "finishing…"; }
      else PROG.note = t.replace(/…$/, "");
      if (/Checking the catalogue/.test(t)) PROG.note = "checking this phone's own files";
    }
    progPaint();
  }
  function progLabel() {
    const P = PROG, n = x => (x || 0).toLocaleString();
    if (P.doneText) return { top: P.doneText, sub: `done in ${fmtClock(Date.now() - P.t0)}`, frac: 1 };
    const span = STEP_SPAN[P.stage] || [0, 1];
    const f = P.total ? Math.min(1, P.done / P.total) : 0;
    const frac = span[0] + (span[1] - span[0]) * f;
    const count = P.stage === 2 && !P.done ? `${n(P.total)} videos`
      : P.total ? `${n(P.done)} of ${n(P.total)} · ${Math.round(f * 100)}%` : `${n(P.done)}`;
    const top = `☁ ${NAME} · ${Math.round(frac * 100)}% · ${fmtClock(Date.now() - P.t0)}`;
    const sub = `${P.stage}/3 ${STEP_NAMES[P.stage]}: ${count}` + (P.extra ? ` · ${P.extra}` : "") +
                (P.stage === 3 && P.note ? ` · ${P.note}` : "");
    return { top, sub, frac };
  }
  function paintProgBtn(btn) {
    const { top, sub, frac } = progLabel();
    btn.innerHTML = "";
    const a = document.createElement("span"), b = document.createElement("small");
    a.textContent = top; b.textContent = sub;
    b.style.cssText = "display:block;font-size:0.68rem;opacity:.8;white-space:normal;text-align:left";
    btn.append(a, b);
    const pct = Math.round(frac * 1000) / 10;
    btn.style.background = `linear-gradient(to right, rgba(0,123,255,.38) ${pct}%, rgb(255,216,222) ${pct}%)`;
    btn.style.textAlign = "left";
  }
  function progPaint() {
    if (!PROG) return;
    const btn = document.querySelector('#accountLoadButtons .account-pill[data-source="hetzner"] .account-load-btn');
    if (btn && btn.dataset.prog === "1") paintProgBtn(btn); else renderPill().catch(() => {});
  }
  /** The fetch is over: a short "done" in the pill, then the usual label. */
  function progEnd(r) {
    if (!PROG) return;
    clearInterval(PROG.tick);
    if (r) {
      const bits = [`✅ ${(r.listed - r.skipped).toLocaleString()} videos`];
      if (r.added) bits.push(`+${r.added.toLocaleString()} new`);
      if (r.removed) bits.push(`−${r.removed.toLocaleString()} gone`);
      PROG.doneText = bits.join(" · ");
      progPaint();
      setTimeout(() => { PROG = null; renderPill().catch(() => {}); }, 2500);
    } else {
      PROG = null;
      renderPill().catch(() => {});
    }
  }
  /** One fetch at a time, drawn in the pill. */
  async function fetchWithPill() {
    if (PROG && !PROG.doneText) return null;
    progStart();
    await renderPill();
    let r = null;
    try {
      r = await fetchHetzner({ onProgress: progSet });
      reportFetch(r);
    } catch (err) {
      reportFetchError(err);
    } finally {
      progEnd(r);
    }
    return r;
  }

  async function renderPill() {
    const container = document.getElementById("accountLoadButtons");
    if (!container) return;
    container.querySelector('.account-pill[data-source="hetzner"]')?.remove();
    let count = 0;
    try { count = (await getAllVideos()).filter(isHetznerRow).length; } catch {}
    // The top-row button is only the way in; once the box is part of the
    // library the pill does re-fetch and remove.
    const topBtn = document.getElementById("hetznerFetchBtn");
    if (topBtn) topBtn.style.display = (count || enabled() || PROG) ? "none" : "";
    // Removed twice over: the await above let another redraw in first.
    container.querySelector('.account-pill[data-source="hetzner"]')?.remove();
    if (PROG) {
      // A fetch is running (native 15.74): the pill is its progress, and does nothing when tapped.
      const pill = document.createElement("div");
      pill.className = "account-pill";
      pill.dataset.source = "hetzner";
      const btn = document.createElement("button");
      btn.className = "account-load-btn";
      btn.dataset.prog = "1";
      btn.title = "Fetching the Hetzner Storage Box";
      btn.addEventListener("click", e => e.stopPropagation());
      paintProgBtn(btn);
      pill.appendChild(btn);
      container.appendChild(pill);
      return;
    }
    if (!count && !enabled()) return;

    const pill = document.createElement("div");
    pill.className = "account-pill";
    pill.dataset.source = "hetzner";
    // The box's whole count, with the part on this phone in brackets (native
    // 15.51) - those play from the phone, so they have no Hetzner row. Until a
    // fetch has recorded the total, just the rows.
    const total = boxTotal();
    const onPhone = total > count ? total - count : 0;
    const base = total && onPhone
      ? `☁ ${NAME} ${total.toLocaleString()} (${onPhone.toLocaleString()} on phone)`
      : `☁ ${NAME} (${count.toLocaleString()})`;
    // native 15.180: new videos on the box (or rows gone from it) - yellow,
    // with "(+15)" / "−2", as Picker's account pills do.
    const nv = NEWVID;
    const suffix = nv ? [nv.added ? `(+${nv.added.toLocaleString()})` : "", nv.gone ? `\u2212${nv.gone.toLocaleString()}` : ""]
      .filter(Boolean).join(" ") : "";
    const label = suffix ? `${base} ${suffix}` : base;
    const baseBg = nv ? "#ffd84a" : "";
    const btn = document.createElement("button");
    btn.className = "account-load-btn";
    btn.textContent = label;
    btn.style.background = baseBg;
    btn.title = nv ? newVidTitle(nv) : "Tap to re-fetch from the Hetzner Storage Box";
    const cross = document.createElement("span");
    cross.className = "account-remove-cross";
    cross.innerHTML = "&times;";
    cross.title = "Remove these videos from this device's library (nothing on the box is deleted)";

    let armed = null, timer = null;
    const disarm = () => {
      armed = null; clearTimeout(timer);
      btn.textContent = label; btn.style.background = baseBg; cross.style.display = "";
    };
    const arm = (mode, text, colour) => {
      armed = mode; btn.textContent = text; btn.style.background = colour;
      if (mode === "remove") cross.style.display = "none";
      clearTimeout(timer); timer = setTimeout(disarm, 5000);
    };

    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (armed === "remove") {
        disarm(); btn.textContent = "Removing…"; btn.disabled = true;
        try { await removeHetzner(); } catch (err) { alert(`Remove failed: ${err.message}`); await renderPill(); }
        return;
      }
      // Yellow (native 15.180): one tap fetches just the changes, as in Picker.
      if (armed !== "fetch" && !NEWVID) { arm("fetch", "Re-fetch?", "#007bff"); return; }
      disarm();
      const r = await fetchWithPill();
      if (r && (r.added || r.removed)) console.log(`[hetzner] +${r.added} −${r.removed}`);
    });
    cross.addEventListener("click", (e) => {
      e.stopPropagation(); e.preventDefault();
      arm("remove", "Confirm remove?", "#999");
    });

    pill.appendChild(btn);
    pill.appendChild(cross);
    container.appendChild(pill);
  }
  window.scrayRenderHetznerPill = renderPill;

  // renderFolderPills rebuilds the row from scratch, so the pill is added
  // after every redraw. A top-level function declaration is a global binding,
  // so the calls to it inside local-library.js pick up this wrapper too.
  function wrapPills() {
    const orig = window.renderFolderPills;
    if (typeof orig !== "function" || orig._scrayHetzner) return;
    const wrapped = async function (...args) {
      const r = await orig.apply(this, args);
      try { await renderPill(); } catch (err) { console.warn("[hetzner] pill:", err); }
      return r;
    };
    wrapped._scrayHetzner = true;
    window.renderFolderPills = wrapped;
  }
  wrapPills();

  // ---------------------------------------------------------------
  // native 15.171: Refresh's box rescans - data explorer's ↻ Rescan box (browse 15.74 / 15.81), from the phone.
  // The same server job (hetzner_rescan, which the device key may start and watch): the box walked and the
  // catalogue put right - moved, new and gone files - then, by mode, video details read. Its progress is on
  // the Refresh button; when it finishes with changes, the box is re-listed here so the phone's library shows them.
  //   listing: just the file list · quick: details only for videos with none · full: every mp4 / m4v / mov re-read
  // ---------------------------------------------------------------
  const RESCAN_BUSY = ["walking", "reconciling", "probing"];
  let boxRescanOn = false;
  async function boxRescan(mode, btn) {
    if (boxRescanOn) return;
    boxRescanOn = true;
    const label = btn ? btn.textContent : "";
    const n = v => Number(v || 0).toLocaleString();
    const paint = z => {
      if (!btn) return;
      const st = z.state || "";
      btn.textContent = st === "walking" ? `Box ${n(z.dirs_done)}/${n((z.dirs_done || 0) + (z.dirs_left || 0))}`
        : st === "reconciling" ? "Box: updating…"
        : st === "probing" ? `Details ${n(z.probe_done)}/${n(z.probe_total)}`
        : "Box…";
    };
    if (btn) { btn.disabled = true; btn.textContent = "Box…"; }
    let z = {};
    try {
      z = (await api("hetzner_rescan", { do: "start", device: device(), full: mode === "full", listing: mode === "listing" })).scan || {};
      if (!RESCAN_BUSY.includes(z.state || "")) {
        // Not started and not running: say why (a rescan only just finished, or the server refused).
        throw new Error(z.error || (z.state ? `the rescan is ${z.state}` : "the server didn't start it"));
      }
      const t0 = Date.now();
      while (RESCAN_BUSY.includes(z.state || "") && Date.now() - t0 < 60 * 60 * 1000) {
        paint(z);
        await new Promise(r => setTimeout(r, 3000));
        try { z = (await api("hetzner_rescan", { do: "status" })).scan || z; } catch { /* a dropped poll: try again */ }
      }
      const x = z.result || {};
      if (z.state !== "done") throw new Error(z.error || `the rescan ended ${z.state || "without an answer"}`);
      const msg = `✓ box rescanned: ${n(x.moved)} moved · ${n(x.added)} new · ${n(x.gone)} gone` +
                  (x.probed ? ` · details read for ${n(x.probed)}` : "") + (x.fixed ? ` · ${n(x.fixed)} corrected` : "");
      console.log("[hetzner] " + msg);
      if (btn) btn.textContent = `✓ +${n(x.added)} −${n(x.gone)}`;
      // Changes the phone should see: re-list the box (the pill shows it), as the background rescan does.
      if ((x.moved || 0) + (x.added || 0) + (x.gone || 0) + (x.probed || 0) + (x.fixed || 0) > 0 && (enabled() || boxTotal())) {
        await fetchWithPill();
      }
      return { ok: true, result: x, message: msg };
    } catch (err) {
      console.warn("[hetzner] box rescan:", err);
      if (btn) btn.textContent = "Rescan failed";
      alert(`Box rescan: ${err.message}`);
      return { ok: false, error: err.message };
    } finally {
      boxRescanOn = false;
      if (btn) setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 4000);
    }
  }
  window.scrayBoxRescan = boxRescan;

  // ---------------------------------------------------------------
  // NEW-VIDEOS CHECK (native 15.180) - Picker's start-up check for the box.
  // Picker has looked for new files on load since 13.194 (auth.js
  // scrayCheckAllNewVideos, which reaches the box through scray-hetzner.js);
  // Native never had one, so a file put on the box only showed up after a
  // tap on the pill. Now, 4 s after start-up (once the start-up run has
  // settled), whenever the app comes back to the front, and every 15 minutes
  // while it's open, it:
  //  - asks the server to rescan the box (unless one finished in the last ten
  //    minutes - the same kick a re-fetch makes), and re-checks when that
  //    finds anything;
  //  - asks for the manifest (keys and fingerprints only, one small request)
  //    and compares it with this library: keys not here and not on the phone
  //    are new, Hetzner rows whose key has left the box are gone.
  // Nothing is added or removed by the check. New or gone turns the pill
  // yellow with "(+15)" / "−2"; one tap then fetches just the changes.
  // Only runs once the box is part of this library (fetched at least once).
  // ---------------------------------------------------------------
  // ⚙️ Checks no closer together than this (bar the rescan's follow-up), and the background interval.
  const NEWVID_TTL_MS  = 5 * 60 * 1000;
  const NEWVID_POLL_MS = 15 * 60 * 1000;
  let newVidInFlight = null;
  const showKey = k => String(k).replace(/#hetzner$/i, "");

  function newVidTitle(nv) {
    const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
    const lines = [];
    if (nv.added) {
      lines.push(`${plural(nv.added, "video")} on the box not fetched yet`);
      nv.names.slice(0, 10).forEach(n => lines.push(`• ${n}`));
      if (nv.added > 10) lines.push(`…and ${(nv.added - 10).toLocaleString()} more`);
    }
    if (nv.gone) {
      lines.push(`${plural(nv.gone, "video")} in this library no longer on the box`);
      nv.goneNames.slice(0, 10).forEach(n => lines.push(`• ${n}`));
      if (nv.gone > 10) lines.push(`…and ${(nv.gone - 10).toLocaleString()} more`);
    }
    if (nv.changed) lines.push(`${plural(nv.changed, "video")} changed (moved, renamed or new details)`);
    lines.push("Tap to fetch just these changes");
    return lines.join("\n");
  }

  async function checkNewVideos({ force = false, rescan = true } = {}) {
    if (!enabled() && !boxTotal()) return null;           // the box isn't part of this library
    if (typeof window.scrayApiCall !== "function") return null;
    if (navigator.onLine === false) return null;
    if (newVidInFlight) return newVidInFlight;
    if (!force && newVidAt && Date.now() - newVidAt < NEWVID_TTL_MS) return null;
    newVidInFlight = (async () => {
      try {
        // Not inside a watched run (start-up, a folder refresh): a request
        // landing in one would push its READY back.
        for (let i = 0; i < 120 && window.scrayBoot?.stats?.().running; i++) {
          await new Promise(r => setTimeout(r, 1000));
        }
        if (PROG) return null;                            // a fetch is running - it brings the changes itself
        if (rescan) kickBoxRescan({ followUp: "check" });
        const snap = await snapshot();
        const res = await api("hetzner_list", { manifest: 1 });
        if (!res || !Array.isArray(res.manifest)) return null;   // an api.php without the manifest
        const live = new Set(), added = [];
        let changed = 0;
        for (const [key, sig] of res.manifest) {
          if (!key) continue;
          live.add(key);
          if (snap.phoneKeys.has(key)) continue;          // the phone copy wins
          const prior = snap.existing.get(ID_PREFIX + key);
          if (!prior) added.push(key);
          else if (sig && prior.hzSig && prior.hzSig !== sig) changed++;
        }
        const goneRows = [...snap.existing.values()].filter(v => {
          const id = String(v.oneDriveId || "");
          const key = id.startsWith(ID_PREFIX) ? id.slice(ID_PREFIX.length) : "";
          return !key || !live.has(key);
        });
        if (PROG) return null;                            // a fetch started meanwhile: its answer wins
        const state = {
          added: added.length,
          names: added.map(showKey).sort((a, b) => a.localeCompare(b)),
          gone: goneRows.length,
          goneNames: goneRows.map(v => v.filename || showKey(v.videoKey || v.oneDriveId)).sort((a, b) => String(a).localeCompare(String(b))),
          changed,
        };
        if (state.added || state.gone) console.log(`[new-videos] ${NAME}:`, state);
        else console.log(`[new-videos] ${NAME}: ${live.size.toLocaleString()} on the box, nothing new` +
                         (changed ? ` (${changed.toLocaleString()} changed)` : ""));
        NEWVID = (state.added || state.gone) ? state : null;
        await renderPill();
        return state;
      } catch (err) {
        // Leave the pill as it is - a failed check isn't news.
        console.warn(`[new-videos] ${NAME} check failed:`, friendly(err));
        return null;
      } finally {
        newVidAt = Date.now();
        newVidInFlight = null;
      }
    })();
    return newVidInFlight;
  }
  window.scrayHetznerCheckNew = checkNewVideos;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkNewVideos();
  });
  setInterval(() => {
    if (document.visibilityState === "visible") checkNewVideos();
  }, NEWVID_POLL_MS);

  document.addEventListener("DOMContentLoaded", () => {
    wrapPills();
    const btn = document.getElementById("hetznerFetchBtn");
    // native 15.74: the button goes as soon as it's tapped; the pill takes
    // its place at once and shows the fetch.
    btn?.addEventListener("click", () => {
      btn.style.display = "none";
      fetchWithPill();
    });
    renderPill().catch(() => {});
    // native 15.180: the first new-videos check, once start-up has settled (it waits on scrayBoot).
    setTimeout(() => { checkNewVideos(); }, 4000);
  });
})();
