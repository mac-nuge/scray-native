console.log("history.js loaded, version X");

// ===== history.js =====
/* =========================================
   One history for every player (picker 15.104 / native 15.123 / browse 15.177)

   The list lives on the server (api.php play_history_*), newest 100 plays,
   shared by Picker and every Native install. This device keeps:
     historyEntries  [{ hid, key, at }] - the shared list as last seen, with
                     this device's unsent changes on top. A few KB in
                     localStorage, so it shows straight away on start.
     historyOutbox   changes not yet on the server - plays, REM, CLR ALL - in
                     order, kept across restarts and sent when there's a
                     connection.
     historyVideos   what the panel, H< and the player walk: the entries this
                     library can play, as copies of its video records. An
                     entry for a file this device doesn't have (played in
                     Picker from OneDrive, say) isn't shown here but stays in
                     the shared list for the players that do have it.

   It used to be up to 500 whole video records in localStorage, saved on every
   play. On a phone with full storage that write failed (QuotaExceededError)
   and history silently stopped saving. The old list is sent up once, on the
   first start with this version, then removed.
   ========================================= */
const HISTORY_MAX = 100;                          // ⚙️ the server keeps the same
const HISTORY_LS_KEY = "scray_history_v2";        // slim entries
const HISTORY_OUTBOX_KEY = "scray_history_outbox_v1";
const HISTORY_LEGACY_KEY = "scray_history";       // the old full-record list
const HISTORY_PULL_THROTTLE_MS = 5000;            // ⚙️

function historyReadLs(k, fallback) {
try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? fallback : v; }
catch (e) { return fallback; }
}

let historyEntries = (historyReadLs(HISTORY_LS_KEY, []) || []).filter(e => e && e.key);
let historyOutbox  = (historyReadLs(HISTORY_OUTBOX_KEY, []) || []).filter(o => o && o.op);
let   // (P) play link
historyVideos = [];
let selectedHistoryIds = new Set();

// The library's records by key, for turning entries into playable videos.
let historyLibrary = new Map();
let historyLibraryAt = 0;
let historyUnresolvedSig = "";

// ✅ Export globally IMMEDIATELY
window.historyVideos = historyVideos;
window.selectedHistoryIds = selectedHistoryIds;

/** Same key the basket and the server use: the stored key wins over the filename. */
function historyKeyFor(v) {
if (!v) return "";
if (v.videoKey) return v.videoKey;
if (typeof window.scrayKeyFor === "function") { const k = window.scrayKeyFor(v); if (k) return k; }
return typeof window.scrayVideoKey === "function"
    ? window.scrayVideoKey(v.filename || "")
    : String(v.filename || "").normalize("NFC").trim().toLowerCase();
}

// ✅ Generate unique ID for each history entry
function generateHistoryId() {
return `hist-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// Toggle selection for a history item (now using historyId instead of oneDriveId)
function toggleHistorySelection(historyId) {
if (selectedHistoryIds.has(historyId)) {
    selectedHistoryIds.delete(historyId);
} else {
    selectedHistoryIds.add(historyId);
}
renderHistory();
}

// Clear all selections
function clearHistorySelection() {
selectedHistoryIds.clear();
renderHistory();
}

// Local save: only the slim entries and the outbox - a few KB - batched a
// moment after the change, and written at once if the app is backgrounded or
// the page reloaded.
const HISTORY_SAVE_DELAY_MS = 1500; // ⚙️
let historySaveTimer = null;
let historySavePending = false;

function flushHistorySave() {
clearTimeout(historySaveTimer);
historySaveTimer = null;
if (!historySavePending) return;
historySavePending = false;
try {
    // scraySetItemSafe (basket.js) frees re-downloadable caches if the phone is full
    const put = (typeof window.scraySetItemSafe === "function")
        ? window.scraySetItemSafe
        : (k, v) => { localStorage.setItem(k, v); return true; };
    put(HISTORY_OUTBOX_KEY, JSON.stringify(historyOutbox));
    put(HISTORY_LS_KEY, JSON.stringify(historyEntries));
} catch (err) {
    console.error("Saving history failed:", err);
}
}

/**
 * Called after anything changes history - here, and by the other files after
 * they patch a history item in place (bookmarks, a rename). Those patches live
 * on the copies in memory; what's stored is only which files, in what order.
 */
function saveHistory() {
window.historyVideos = historyVideos;
historySavePending = true;
clearTimeout(historySaveTimer);
historySaveTimer = setTimeout(flushHistorySave, HISTORY_SAVE_DELAY_MS);
}

document.addEventListener("visibilitychange", () => {
if (document.hidden) flushHistorySave();
});
window.addEventListener("pagehide", flushHistorySave);

/**
 * historyEntries -> historyVideos. A copy already made for an entry is kept,
 * so whatever the other files patched onto it (bookmarks, score) stays.
 */
function rebuildHistoryVideos() {
const prev = new Map(historyVideos.map(v => [v.historyId, v]));
const out = [];
historyEntries.forEach(e => {
    const had = prev.get(e.hid);
    if (had && historyKeyFor(had) === e.key) { had.playedAt = e.at; out.push(had); return; }
    const lib = historyLibrary.get(e.key);
    if (!lib) return;
    out.push({ ...lib, historyId: e.hid, playedAt: e.at });
});
const changed = out.length !== historyVideos.length || out.some((v, i) => v !== historyVideos[i]);
historyVideos = out;
window.historyVideos = historyVideos;
if (changed && typeof resetHistoryPlayIndex === "function") resetHistoryPlayIndex();
return changed;
}

function historyUnresolvedKeys() {
const shown = new Set(historyVideos.map(v => v.historyId));
return historyEntries.filter(e => !shown.has(e.hid)).map(e => e.key);
}

/**
 * Read the library into historyLibrary. Only when an entry can't be shown and
 * the set of those has changed since the last read - so a file that's on
 * another device only doesn't cost a full library read on every pull.
 */
async function historyIndexLibrary(force = false) {
const missing = historyUnresolvedKeys();
const sig = missing.join("\n");
if (!force && (!missing.length || sig === historyUnresolvedSig)) return false;
const getAll = window.getAllVideosRaw || window.getAllVideos;   // 🔒 private rows are hidden at render
if (typeof getAll !== "function") return false;
let all = [];
try { all = (await getAll()) || []; } catch (e) { console.warn("[history] library read failed:", e); return false; }
const map = new Map();
all.forEach(v => { const k = historyKeyFor(v); if (k && !map.has(k)) map.set(k, v); });
historyLibrary = map;
historyLibraryAt = Date.now();
rebuildHistoryVideos();
historyUnresolvedSig = historyUnresolvedKeys().join("\n");
return true;
}

/* ---------- server sync ---------- */
let historyReady = false;
let historyPushTimer = null;
let historyPushInFlight = null;
let historyLastPullAt = 0;

function historyApp() { return "native"; }
function historyDevice() { return (window.SCRAY_SYNC && window.SCRAY_SYNC.DEVICE_ID) || ""; }

function queueHistoryOp(op) {
historyOutbox.push(op);
saveHistory();
scheduleHistoryPush();
}

function scheduleHistoryPush(delay = HISTORY_SAVE_DELAY_MS) {
clearTimeout(historyPushTimer);
historyPushTimer = setTimeout(() => { historyPushTimer = null; pushHistory(); }, delay);
}

/** The server's list replaces ours - unless more changes are waiting to go. */
async function applyServerHistory(list) {
if (historyOutbox.length || historyPushTimer) return;
const next = (Array.isArray(list) ? list : [])
    .filter(e => e && e.hid && e.key)
    .map(e => ({ hid: String(e.hid), key: String(e.key), at: Number(e.at) || 0 }))
    .slice(0, HISTORY_MAX);
const sigOf = (l) => l.map(e => `${e.hid}@${e.at}`).join("|");
if (sigOf(next) === sigOf(historyEntries)) return;
historyEntries = next;
rebuildHistoryVideos();
saveHistory();
await historyIndexLibrary();
renderHistory();
}

async function pushHistory() {
if (historyPushInFlight || !historyOutbox.length || typeof window.scrayApiCall !== "function") return;
const sending = historyOutbox.slice(0, 500);
historyPushInFlight = (async () => {
    try {
        const res = await window.scrayApiCall("play_history_apply", {
            method: "POST",
            body: { ops: sending, device: historyDevice(), app: historyApp() },
        });
        historyOutbox.splice(0, sending.length);
        saveHistory();
        if (!historyOutbox.length) await applyServerHistory(res.entries);
    } catch (err) {
        // Offline or the server said no: it stays in the outbox for next time.
        console.warn("[history] sync failed - kept for next time:", err.message || err);
        return "failed";
    }
})();
const r = await historyPushInFlight;
historyPushInFlight = null;
if (r !== "failed" && historyOutbox.length) scheduleHistoryPush(0);
}

async function pullHistory({ force = false } = {}) {
if (typeof window.scrayApiCall !== "function") return;
if (!force && Date.now() - historyLastPullAt < HISTORY_PULL_THROTTLE_MS) return;
historyLastPullAt = Date.now();
if (historyOutbox.length) { pushHistory(); return; }   // its answer is the list
try {
    const res = await window.scrayApiCall("play_history_get");
    await applyServerHistory(res.entries);
} catch (err) {
    console.warn("[history] pull failed:", err.message || err);
}
}

/** The first start with the shared list: send this device's old one up, then drop it. */
function migrateLegacyHistory() {
let legacy = null;
try { legacy = JSON.parse(localStorage.getItem(HISTORY_LEGACY_KEY) || "null"); } catch (e) { legacy = null; }
if (!Array.isArray(legacy)) {
    try { localStorage.removeItem(HISTORY_LEGACY_KEY); } catch (e) {}
    return;
}
const have = new Set(historyEntries.map(e => e.hid));
const adds = legacy.slice(0, HISTORY_MAX)
    .map(v => ({ op: "add", hid: v.historyId || generateHistoryId(), key: historyKeyFor(v), at: Number(v.playedAt) || 0 }))
    .filter(o => o.key && o.at && !have.has(o.hid))
    .reverse();                                   // oldest first, as they were played
// Its records will do until the library has been read.
legacy.forEach(v => { const k = historyKeyFor(v); if (k && !historyLibrary.has(k)) historyLibrary.set(k, v); });
historyEntries = historyEntries
    .concat(adds.map(o => ({ hid: o.hid, key: o.key, at: o.at })))
    .sort((a, b) => b.at - a.at)
    .slice(0, HISTORY_MAX);
historyOutbox = historyOutbox.concat(adds);
// Gone before anything is written, which is what frees the space.
try { localStorage.removeItem(HISTORY_LEGACY_KEY); } catch (e) {}
historySavePending = true;
flushHistorySave();
console.log(`[history] ${adds.length} entr${adds.length === 1 ? "y" : "ies"} from this device's old history queued for the shared list`);
}

async function initHistorySync() {
migrateLegacyHistory();
rebuildHistoryVideos();
await historyIndexLibrary(true);
renderHistory();
historyReady = true;
if (historyOutbox.length) await pushHistory();
else await pullHistory({ force: true });
console.log(`[history] ready - ${historyEntries.length} in the shared list, ${historyVideos.length} playable here`);
}

window.addEventListener("focus", () => { if (historyReady) pullHistory(); });
document.addEventListener("visibilitychange", () => {
if (historyReady && document.visibilityState === "visible") pullHistory();
});
window.addEventListener("online", () => { if (historyReady) pushHistory(); });

window.scrayHistorySync = {
pull: pullHistory,
push: pushHistory,
reindex: () => historyIndexLibrary(true).then(() => renderHistory()),
state: () => ({ entries: historyEntries.length, shown: historyVideos.length, outbox: historyOutbox.length, libraryAt: historyLibraryAt }),
};

/**
 * Drop every history entry for a file that no longer exists on the device.
 *
 * Has to live here: historyVideos is a module-level `let` and window.historyVideos
 * is only a mirror of it, so reassigning the mirror from file-operations.js
 * would leave renderHistory() still reading the old array.
 *
 * Returns how many entries went, so the caller can decide whether to repaint.
 */
function removeFromHistoryByVideoId(oneDriveId) {
if (!oneDriveId) return 0;
const before = historyVideos.length;
// Only from what this device shows (15.123): the plays stay in the shared
// list, for the players that still have the file. Its record leaves the
// library map too, so a rebuild doesn't bring the row back.
historyVideos.forEach(v => {
    if ((v.oneDriveId ?? v.idFromAPI) !== oneDriveId) return;
    const k = historyKeyFor(v);
    if (historyLibrary.get(k) && (historyLibrary.get(k).oneDriveId ?? historyLibrary.get(k).idFromAPI) === oneDriveId) historyLibrary.delete(k);
});
historyVideos = historyVideos.filter(v => (v.oneDriveId ?? v.idFromAPI) !== oneDriveId);
const removed = before - historyVideos.length;
if (!removed) return 0;

window.historyVideos = historyVideos;
// Positions shifted, so a queued play-through would jump to the wrong item.
if (typeof resetHistoryPlayIndex === "function") resetHistoryPlayIndex();
saveHistory();
if (typeof updateHistoryCount === "function") updateHistoryCount();
return removed;
}
window.removeFromHistoryByVideoId = removeFromHistoryByVideoId;

/* =========================================
   History states (picker 15.109 / native 15.130, woven in picker 15.110 / native 15.131,
   clear of the pills in picker 15.111 / native 15.132)

   A state is what you'd filtered the list down to: the include picks of every
   class (tags, studios, performers, Stash tags, notes), studio groups, note
   keywords, the intersect switches - and/or the search term. It is only
   REMEMBERED once a video is played from it: arming filters or typing a search
   commits nothing. A play counts when it comes from the filtered list (⚙️
   HISTORY_STATE_CONTEXTS: the main list and X / > / <, the randomiser) - not
   from history or the basket, which don't play from the filters.

   Each play made from a state notes which one (historyStateHids, entry id ->
   state id), so the panel can WEAVE them: a state's row sits above the run of
   plays made from it, in the order they happened. The toggle at the top of
   the panel (where ... was) picks what it shows: Both (woven), Videos (the
   plays alone) or States (each state once, newest first, with how many plays
   and how long ago).

   Tap a state to put those filters and that search back - replacing the picks
   and search armed now, and every other filter with them (picker 15.178 / native 15.265): excludes,
   file types, score, orientation, the toggles, the funnel's recently added /
   fake / smearing, basket only. See captureHistoryFilters. × forgets one (everywhere it shows).
   The one matching what's armed now has a green edge.

   The sort comes with it (native 15.170): a state also remembers the list's sort - every
   key in order, with its direction - and tapping the state puts that back too.
   It is part of what makes a state the same one: the same filters played
   under a different sort are two states. A state saved before this holds no
   sort, so tapping it leaves the sort as it is.

   Kept on this device only (localStorage) - the shared play list on the
   server has no room for them, so a play made on another player has no state.
   ========================================= */
const HISTORY_STATES_KEY = "scray_history_states_v1";
const HISTORY_STATE_HIDS_KEY = "scray_history_state_hids_v1";
const HISTORY_VIEW_KEY = "scray_history_view_v1";
const HISTORY_STATES_MAX = 20;                                // ⚙️ kept
const HISTORY_STATE_CONTEXTS = new Set(["main", "random"]);   // ⚙️ plays that commit one
const HISTORY_VIEWS = [                                       // ⚙️ the toggle, in order
    { id: "videos", label: "Videos" },
    { id: "states", label: "States" },
    { id: "saved",  label: "Saved"  },   // native 15.235: states saved to the server; Both is gone
];

let historyStates = (historyReadLs(HISTORY_STATES_KEY, []) || []).filter(s => s && s.sig && s.inc);
let historyStateHids = historyReadLs(HISTORY_STATE_HIDS_KEY, {}) || {};
if (typeof historyStateHids !== "object" || Array.isArray(historyStateHids)) historyStateHids = {};
let historyView = (() => {
    try { const v = localStorage.getItem(HISTORY_VIEW_KEY); return HISTORY_VIEWS.some(o => o.id === v) ? v : "videos"; }
    catch (e) { return "videos"; }
})();

// 15.109 / 15.130 saved states without noting their plays. Each state's time
// is its last play's, to the millisecond or two, so that play gets its state
// back - once per device (15.111 / 15.132).
(() => {
    const FLAG = "scray_history_state_backfill_v1";
    try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
    let n = 0;
    historyStates.forEach(st => {
        // The closest play, and only a close one - the two times are taken a few ms apart.
        let e = null, best = 250;   // ⚙️ ms
        historyEntries.forEach(x => {
            if (historyStateHids[x.hid]) return;
            const d = Math.abs((Number(x.at) || 0) - (Number(st.at) || 0));
            if (d <= best) { best = d; e = x; }
        });
        if (e) { historyStateHids[e.hid] = st.id; n++; }
    });
    try {
        localStorage.setItem(HISTORY_STATE_HIDS_KEY, JSON.stringify(historyStateHids));
        localStorage.setItem(FLAG, "1");
    } catch (e) {}
    if (n) console.log(`[history] ${n} earlier play${n === 1 ? "" : "s"} matched to their state`);
})();

function saveHistoryStates() {
try { localStorage.setItem(HISTORY_STATES_KEY, JSON.stringify(historyStates)); }
catch (err) { console.warn("[history] saving states failed:", err); }
}

function saveHistoryStateHids() {
// Only the entries still in history.
const live = new Set(historyEntries.map(e => e.hid));
Object.keys(historyStateHids).forEach(h => { if (!live.has(h)) delete historyStateHids[h]; });
try { localStorage.setItem(HISTORY_STATE_HIDS_KEY, JSON.stringify(historyStateHids)); }
catch (err) { console.warn("[history] saving state plays failed:", err); }
}

/** The latest play of an entry decides its state - none, if it had none. */
function noteHistoryStatePlay(hid, stateId) {
if (!hid) return;
if (stateId) historyStateHids[hid] = stateId;
else delete historyStateHids[hid];
saveHistoryStateHids();
}

/** File types are a standing setting (mp4 on open), not a filter you play from - they're kept with the other filters, below. */
const historyEsc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function historyStateClasses() {
return ["tag"].concat((window.SCRAY_FACET_CLASSES || []).filter(k => k !== "filetype"));
}

function historyStateSet(kind) {
return kind === "tag" ? window.commonSelectedTags : (window.scrayFacetFilters || {})[kind];
}

function historySortedValues(set) {
return Array.from(set || []).map(v => String(v)).filter(Boolean).sort((a, b) => a.localeCompare(b));
}

/* ---------- every other filter (picker 15.178 / native 15.265) ----------
   st.f holds each filter that isn't where the list starts, and nothing for the rest, so {} is "none of these":
     x      excludes, by class: { tag: [..], studio: [..] } - of the tags, only those past the default exclude list
     xoff   default excludes switched off
     types  file types picked, when they aren't what the app opens with;  umb  the Video / Images switches, the same
     score  [..];  orient, stash, bm, offline, hetz: the button's value;  uncat, var: 'only'
     days, range, ranges, fake, smear: the funnel's (Native) - range is { by, from, to }, by the kind of date, and ranges is all of them when there are several (range is then the first, for an app from before that); fake and smear are true for only those, 'hide' to hide them;  basket: true
     multi  multi-state (picker 15.187 / native 15.280): [{ w: its share, st: a state, without its sort }]
   A state from before this has no f: tapping it leaves these filters as they are, as it always did. */
const HISTORY_TOGGLES = [   // key, button, label sync, what each value is called
    ["stash", "stashFilterToggleBtn", "syncStashFilterToggleLabel", { matched: "Stash matched", unmatched: "Not matched" }],
    ["bm", "bookmarkFilterToggleBtn", "syncBookmarkFilterToggleLabel", { only: "Bookmarked", none: "No BM" }],
    ["offline", "offlineOnlyToggleBtn", "syncOfflineOnlyToggleLabel", { only: "Offline", none: "Not offline" }],
    ["hetz", "hetznerOnlyToggleBtn", "syncHetznerOnlyToggleLabel", { only: "Hetz", none: "No Hetz" }],
    ["uncat", "uncataloguedToggleBtn", "syncUncataloguedToggleLabel", { only: "Uncat" }],
    ["var", "variantOnlyToggleBtn", "syncVariantOnlyToggleLabel", { only: "Var" }],
];
/** File types, the Video / Images switches and basket only are how the list is set up: saved with the rest, but a play from them alone makes no state. */
const HISTORY_SETUP_FILTERS = ["types", "umb", "basket"];

const historyDefaultTypes = () => (document.getElementById("btnTYPE") && typeof window.scrayMp4OnOpen === "function" && window.scrayMp4OnOpen() ? ["mp4"] : []);
const historySame = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const historyExcludeSelect = () => (typeof $ === "function" ? $("#excludeTagSelect") : null);
/** The default excludes this library has, spelt as the dropdown spells them. null: the list isn't read yet. */
function historyDefaultExcludes() {
const $x = historyExcludeSelect();
if (!$x || !$x.length || !window.scrayDefaultExcludeTags) return null;
const offered = new Set($x.find("option").map(function () { return this.value; }).get());
return [...window.scrayDefaultExcludeTags].filter(t => offered.has(t));
}

function captureHistoryFilters() {
const f = {}, x = {};
const defaults = historyDefaultExcludes();
if (defaults) {
    const now = historyExcludeSelect().val() || [], low = new Set(now.map(t => t.toLowerCase()));
    const std = new Set([...window.scrayDefaultExcludeTags].map(t => String(t).toLowerCase()));
    const more = historySortedValues(now.filter(t => !std.has(t.toLowerCase())));
    const off = historySortedValues(defaults.filter(t => !low.has(t.toLowerCase())));
    if (more.length) x.tag = more;
    if (off.length) f.xoff = off;
}
(window.SCRAY_FACET_CLASSES || []).forEach(k => {
    const vals = historySortedValues((window.scrayFacetExcludes || {})[k]);
    if (vals.length) x[k] = vals;
});
if (Object.keys(x).length) f.x = x;
const picked = (window.scrayFacetFilters || {}).filetype;
if (picked) { const types = historySortedValues(picked); if (!historySame(types, historyDefaultTypes())) f.types = types; }
const u = window.scrayTypeUmbrella;
if (u && !(u.video && !u.image)) f.umb = { video: !!u.video, image: !!u.image };
const score = Array.from(window.selectedScoreFilters || []).map(Number).sort((a, b) => a - b);
if (score.length) f.score = score;
const orient = document.getElementById("orientationFilter");
if (orient && orient.value && orient.value !== "any") f.orient = orient.value;
HISTORY_TOGGLES.forEach(([key, id]) => {
    const b = document.getElementById(id);
    const v = !b ? "any" : "state" in b.dataset ? b.dataset.state : b.dataset.active === "1" ? "only" : "any";
    if (v && v !== "any") f[key] = v;
});
const m = window.scrayMisc && window.scrayMisc.get ? window.scrayMisc.get() : {};
if (m.days) f.days = m.days;
if (m.ranges && m.ranges.length) f.range = m.ranges[0];
if (m.ranges && m.ranges.length > 1) f.ranges = m.ranges;
if (m.fake) f.fake = m.fake;
if (m.smear) f.smear = m.smear;
if (window.scrayBasketOnly) f.basket = true;
const multi = window.scrayMulti && window.scrayMulti.save();
if (multi) f.multi = multi;
return f;
}

/** Put them back; whatever the state doesn't name goes to where the list starts. Returns the names of any this app or page doesn't have. */
function applyHistoryFilters(f) {
const missed = [];
const x = f.x || {};
(window.SCRAY_FACET_CLASSES || []).forEach(k => {
    const set = (window.scrayFacetExcludes || {})[k];
    if (!set) return;
    set.clear();
    (x[k] || []).forEach(v => set.add(v));
});
const defaults = historyDefaultExcludes();
if (defaults && typeof window.scrayResetSelect === "function") {
    const off = new Set(f.xoff || []);
    const want = historySortedValues(new Set(defaults.filter(t => !off.has(t)).concat(x.tag || [])));
    if (!historySame(want, historySortedValues(historyExcludeSelect().val()))) window.scrayResetSelect("#excludeTagSelect", want);
}
const picked = (window.scrayFacetFilters || {}).filetype;
if (picked) { picked.clear(); (f.types || historyDefaultTypes()).forEach(t => picked.add(t)); }
if (window.scrayTypeUmbrella) Object.assign(window.scrayTypeUmbrella, f.umb ? { video: !!f.umb.video, image: !!f.umb.image } : { video: true, image: false });
if (window.selectedScoreFilters) { window.selectedScoreFilters.clear(); (f.score || []).forEach(s => window.selectedScoreFilters.add(Number(s))); }
const orient = document.getElementById("orientationFilter");
if (orient) { orient.value = f.orient || "any"; window.syncOrientationToggleLabel?.(); }
else if (f.orient) missed.push(historyFilterPills({ orient: f.orient })[0][1]);
HISTORY_TOGGLES.forEach(([key, id, sync, names]) => {
    const b = document.getElementById(id), v = f[key] || "any";
    const cycles = !!b && "state" in b.dataset;
    if (v !== "any" && (!b || (!cycles && v !== "only"))) missed.push(names[v] || key);
    if (!b) return;
    if (cycles) b.dataset.state = v; else b.dataset.active = v === "only" ? "1" : "0";
    if (typeof window[sync] === "function") window[sync]();
});
// As the Stash button does when it's switched on: a newer list of what's matched, then the pass again.
if (f.stash && typeof window.scrayLoadStashState === "function") {
    window.scrayLoadStashState().then(() => { window.skipSearchScroll = true; if (typeof filterDisplayedByFilename === "function") filterDisplayedByFilename(); }).catch(() => {});
}
if (window.scrayMisc && window.scrayMisc.set) window.scrayMisc.set({ days: f.days, ranges: historyDateRanges(f), fake: f.fake, smear: f.smear });
else historyFilterPills({ days: f.days, range: f.range, ranges: f.ranges, fake: f.fake, smear: f.smear }).forEach(p => missed.push(p[1]));
const basket = !!f.basket && !!(window.basketVideos || []).length;
if (typeof window.scraySetBasketOnly === "function") window.scraySetBasketOnly(basket);
if (f.basket && !basket) missed.push("Basket only (the basket is empty)");
if (Array.isArray(f.multi)) { if (window.scrayMulti) window.scrayMulti.load(f.multi); else missed.push("Multi-state"); }
return missed;
}

/** A state's date ranges, one or several (native 15.272). */
const historyDateRanges = (f) => (Array.isArray(f.ranges) ? f.ranges : f.range ? [f.range] : []);

/** A date range in words (native 15.268's funnel): Created 1 Dec 2026 \u2013 24 Dec 2026, Released from \u2026, Played to \u2026 */
window.scrayDateRangeText = function (r) {
const by = String(r.by || "created"), name = by.charAt(0).toUpperCase() + by.slice(1);
const day = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
if (r.from && r.to) return r.from === r.to ? `${name} ${day(r.from)}` : `${name} ${day(r.from)} \u2013 ${day(r.to)}`;
return r.from ? `${name} from ${day(r.from)}` : `${name} to ${day(r.to)}`;
};

/** [pill class, text] for each, in the order the row shows them. */
function historyFilterPills(f) {
const out = [];
if (!f) return out;
if (f.days) out.push(["misc", `\u{1F552} Last ${f.days} day${Number(f.days) === 1 ? "" : "s"}`]);
historyDateRanges(f).forEach(r => out.push(["misc", `\u{1F4C5} ${window.scrayDateRangeText(r)}`]));
[["fake", "Fake MP4"], ["smear", "Smearing MP4"]].forEach(([k, name]) => { if (f[k]) out.push(f[k] === "hide" ? ["not", `\u2212 ${name}`] : ["misc", name]); });
if (f.basket) out.push(["misc", "\u{1F9FA} Basket only"]);
if (Array.isArray(f.score)) out.push(["score", `Score (${f.score.map(s => Number(s) === 0 ? "N/A" : s).join(",")})`]);
if (f.orient) out.push(["toggle", f.orient === "L" ? "Landscape" : "Portrait"]);
HISTORY_TOGGLES.forEach(([key, , , names]) => { if (f[key]) out.push(["toggle", names[f[key]] || key]); });
if (Array.isArray(f.types)) (f.types.length ? f.types : ["any file type"]).forEach(t => out.push(["filetype", t]));
if (f.umb) out.push(["filetype", f.umb.video ? "Video + images" : f.umb.image ? "Images only" : "No video or images"]);
Object.keys(f.x || {}).forEach(k => f.x[k].forEach(v => out.push(["not", `\u2212 ${v}`])));
(f.xoff || []).forEach(v => out.push(["toggle", `${v} not hidden`]));
return out;
}

function historyStateTerms(st) {
const f = st.f || {};
return Object.values(st.inc || {}).reduce((n, a) => n + a.length, 0) + (st.parents || []).length
    + (f.fake === true ? 1 : 0) + (f.smear === true ? 1 : 0);   // the funnel's are terms too: ANY / ALL spans them (not a hide, and not a date, which always narrows)
}

/** Same filters = same state. A switch only counts where it changes anything. */
function historyStateSig(st) {
const parts = [
    historyStateClasses().map(k => (st.inc[k] || []).join("\u0001")),
    (st.parents || []).join("\u0001"),
    (st.kw || []).join("\u0001"),
    (st.kw || []).length > 1 && !!st.kwAll,
    historyStateTerms(st) > 1 && !!st.intersect,
    String(st.q || "").toLowerCase(),
];
// The sort is part of the identity only for a state that has one, so a state
// saved before sorts were kept recomputes to the signature it was saved under.
if (Array.isArray(st.sort)) parts.push(st.sort.map(s => s.key + ":" + s.dir).join(","));
// The other filters only when there are any (picker 15.178 / native 15.265), so a state without them is still the same one.
const f = st.f || {}, on = Object.keys(f).sort();
if (on.length) parts.push(on.map(k => [k, f[k]]));
return JSON.stringify(parts);
}

/** The list's sort as a state keeps it: main-list keys in order. null where there is no sort (a page without the list). */
function historyCurrentSort() {
if (typeof window.scrayListSortState !== "function") return null;
return window.scrayListSortState()
    .filter(s => s && s.key && s.key !== "note" && s.key !== "bmtime")
    .map(s => ({ key: s.key, dir: s.dir === "asc" ? "asc" : "desc" }));
}

/** The names the state's sort pill prints. */
const HISTORY_SORT_LABELS = {
    studio: "Studio", performers: "Performers", filename: "File", score: "Score", size: "Size",
    views: "Views", watched: "Watched", played: "Played", created: "Created",
    migrated: "Migrated", released: "Released",
};

/** The sort the list opens with (randomiser.js). */
const historyIsStartSort = (sort) => sort.length === 1 && sort[0].key === "created" && sort[0].dir === "desc";

/** What's armed right now, or null when there's nothing to remember. sortCounts: a sort alone is something, for one you save by hand (not one a play makes). */
function captureHistoryState(sortCounts = false) {
const inc = {};
historyStateClasses().forEach(k => {
    const vals = historySortedValues(historyStateSet(k));
    if (vals.length) inc[k] = vals;
});
const box = document.getElementById("filenameSearchBox");
const st = {
    inc,
    parents: historySortedValues(window.scrayStudioParentFilter),
    kw: historySortedValues(window.scrayNoteKeywordFilter),
    kwAll: !!window.scrayNoteKeywordIntersect,
    intersect: !!window.scrayTagIntersect,
    q: box ? String(box.value || "").trim() : "",
    f: captureHistoryFilters(),
};
const sort = historyCurrentSort();
// Any filter or a search makes a state.
if (!historyStateTerms(st) && !st.kw.length && !st.q && !Object.keys(st.f).length && !(sortCounts && sort && !historyIsStartSort(sort))) return null;
if (sort) st.sort = sort;
st.sig = historyStateSig(st);
return st;
}

function historyCurrentSig() {
const cur = captureHistoryState(true);
return cur ? cur.sig : "";
}

/** Called by addToHistory with the play's list context. Returns the state's id, or null. */
function commitHistoryState(listContext) {
if (!HISTORY_STATE_CONTEXTS.has(listContext)) return null;
const st = captureHistoryState();
if (!st) return null;
if (!historyStateTerms(st) && !st.kw.length && !st.q && Object.keys(st.f).every(k => HISTORY_SETUP_FILTERS.includes(k))) return null;
const now = Date.now();
const had = historyStates.find(s => s.sig === st.sig);
const id = had ? had.id : `state-${now}-${Math.random().toString(36).slice(2, 8)}`;
historyStates = historyStates.filter(s => s.sig !== st.sig);
historyStates.unshift({ ...st, id, at: now, plays: ((had && had.plays) || 0) + 1 });
if (historyStates.length > HISTORY_STATES_MAX) historyStates = historyStates.slice(0, HISTORY_STATES_MAX);
saveHistoryStates();
return id;
}

/** Put a state's filters and search back, in place of what's armed now. Returns the names of any filters this app doesn't have. */
function applyHistoryState(st) {
if (!st || !st.inc) return [];
window.scrayMulti?.clear();   // one state in place of several
historyStateClasses().forEach(k => {
    const set = historyStateSet(k);
    if (!set) return;
    set.clear();
    (st.inc[k] || []).forEach(v => set.add(v));
});
if (window.scrayStudioParentFilter) {
    window.scrayStudioParentFilter.clear();
    (st.parents || []).forEach(v => window.scrayStudioParentFilter.add(v));
}
if (window.scrayNoteKeywordFilter) {
    window.scrayNoteKeywordFilter.clear();
    (st.kw || []).forEach(v => window.scrayNoteKeywordFilter.add(v));
}
window.scrayNoteKeywordIntersect = !!st.kwAll;
window.scrayTagIntersect = !!st.intersect;

// The sort comes back with it (native 15.170). Set before the filter pass below,
// which redraws the list in this order; a state with no sort leaves it alone.
if (Array.isArray(st.sort) && typeof window.scrayListSortSet === "function") window.scrayListSortSet(st.sort);

// The search, the way the row menus' 🔍 sets it: both boxes, both ✕.
const q = String(st.q || "");
const box = document.getElementById("filenameSearchBox");
const panelBox = document.getElementById("panelSearchBox");
if (box) box.value = q;
if (panelBox) panelBox.value = q;
const clearX = document.getElementById("clearSearchX");
const panelX = document.getElementById("panelSearchClearX");
if (clearX) clearX.style.display = q ? "block" : "none";
if (panelX) panelX.style.display = q ? "block" : "none";

// No scroll and no panel opening from any of the filter passes below.
window.scraySuppressScrollUntil = Date.now() + 1500;
window.skipPanelAutoOpen = true;
window.skipSearchScroll = true;

const missed = st.f ? applyHistoryFilters(st.f) : [];

// The tag dropdowns show what they hold, not commonSelectedTags - left as
// they were, the next pick in one would put the old state's tags back.
// Each is set to the state's tags it offers; its change handler then finds
// nothing to add or remove.
if (typeof $ === "function" && typeof window.scrayResetSelect === "function") {
    const want = window.commonSelectedTags || new Set();
    ["#tagFilterLevel1Select", "#tagFilterLevel2Select", "#tagFilterLevel3Select", "#tagFilterAllSelect"].forEach(sel => {
        const $s = $(sel);
        if (!$s.length) return;
        const offered = new Set($s.find("option").map(function () { return this.value; }).get());
        const next = [...want].filter(t => offered.has(t)).sort();
        const now = ($s.val() || []).slice().sort();
        if (next.join("\u0001") !== now.join("\u0001")) window.scrayResetSelect(sel, next);
    });
}

if (typeof window.scrayRefreshFilters === "function") window.scrayRefreshFilters();
else if (typeof filterDisplayedByFilename === "function") filterDisplayedByFilename();
if (typeof window.syncFullscreenFilterPill === "function") window.syncFullscreenFilterPill();
return missed;
}

/* ---------- Saved: states kept on the server, for every player (native 15.235, api saved_states_*) ----------
   ☆ on a state in States saves it (★ once saved - tap again to take it off); the Saved tab lists them, newest first,
   with ☁ Save what's set now at the top. Tap one to put it back, as a state; × (tap twice) takes it off the server.
   The list is kept here too, so the stars and the tab show at once and offline; it's fetched again when either tab shows. */
const HISTORY_SAVED_KEY = "scray_history_saved_v1";
const HISTORY_SAVED_PULL_MS = 15000;   // ⚙️ at most this often, on showing States / Saved
let historySaved = (historyReadLs(HISTORY_SAVED_KEY, []) || []).filter(x => x && x.id && x.state && x.state.sig && x.state.inc);
let historySavedAt = 0, historySavedBusy = false, historySavedErr = "";

function historyToast(msg) {
const ok = window.showScoreConfirmation || (typeof showScoreConfirmation === "function" ? showScoreConfirmation : null);
if (ok) ok(msg);
}
function setHistorySaved(list) {
historySaved = (Array.isArray(list) ? list : []).filter(x => x && x.id && x.state && x.state.sig && x.state.inc);
try { localStorage.setItem(HISTORY_SAVED_KEY, JSON.stringify(historySaved)); } catch (e) {}
}
function historySavedBySig(sig) { return historySaved.find(x => x.state.sig === sig) || null; }
async function pullHistorySaved(force) {
if (typeof window.scrayApiCall !== "function" || historySavedBusy) return;
if (!force && Date.now() - historySavedAt < HISTORY_SAVED_PULL_MS) return;
historySavedBusy = true; historySavedAt = Date.now();
try { const r = await window.scrayApiCall("saved_states_get"); setHistorySaved(r.states); historySavedErr = ""; }
catch (err) { historySavedErr = err.message || String(err); console.warn("[history] saved states:", historySavedErr); }
historySavedBusy = false;
if (historyPanelIsOpen() && (historyView === "saved" || historyView === "states")) renderHistory();
}
async function applyHistorySaved(ops, okMsg) {
if (typeof window.scrayApiCall !== "function") { historyToast("⚠ Can't reach the server"); return false; }
try {
    const r = await window.scrayApiCall("saved_states_apply", { method: "POST", body: { ops, device: historyDevice(), app: historyApp() } });
    setHistorySaved(r.states); historySavedAt = Date.now(); historySavedErr = "";
    if (okMsg) historyToast(okMsg);
    renderHistory();
    return true;
} catch (err) {
    historyToast("⚠ Not saved: " + (err.message || err));
    return false;
}
}
/** Save a state to the server - only what makes it a state, not its plays here. */
function saveHistoryStateToServer(st) {
if (!st || !st.sig) return Promise.resolve(false);
const keep = {};
["sig", "inc", "parents", "kw", "kwAll", "intersect", "q", "sort", "f"].forEach(k => { if (st[k] !== undefined) keep[k] = st[k]; });
return applyHistorySaved([{ op: "save", state: keep }], "☁ State saved").then(ok => {
    if (!ok || historySavedBySig(st.sig)) return ok;
    historyToast("⚠ Not saved: too many filters in it for the server");   // it leaves out one that's too long, without a word
    return false;
});
}
function unsaveHistoryState(sig) {
const had = historySavedBySig(sig);
return had ? applyHistorySaved([{ op: "remove", id: had.id }], "Removed from Saved") : Promise.resolve(false);
}

/** The button on top of Saved, for what's set now. Never switched off: the filters change with the panel shut, and a grey button then stayed grey (picker 15.187 / native 15.280). */
function syncHistorySaveNow(b, cur) {
const saved = !!cur && !!historySavedBySig(cur.sig);
b.textContent = saved ? "★ What's set now is saved" : "☁ Save what's set now";
b.classList.toggle("is-idle", !cur || saved);
b.title = cur ? "Save the filters, search and sort set now, for every player" : "Set a filter, search or sort first";
}

/** The Saved view: ☁ Save what's set now, then each saved state, newest first. */
function buildHistorySavedList() {
pullHistorySaved(false);
const wrap = document.createElement("div");
wrap.className = "history-states history-saved";
const top = document.createElement("button");
top.type = "button";
top.className = "history-saved-now";
const cur = captureHistoryState(true);
syncHistorySaveNow(top, cur);
top.addEventListener("click", (e) => {   // what's set at the tap, whatever the button last said
    e.stopPropagation();
    const st = captureHistoryState(true);
    if (!st) historyToast("Nothing to save: no filter, search or sort is set");
    else if (historySavedBySig(st.sig)) historyToast("★ That's saved already");
    else saveHistoryStateToServer(st);
});
wrap.appendChild(top);
if (!historySaved.length) {
    const none = document.createElement("div");
    none.className = "history-states-empty";
    none.textContent = historySavedBusy && !historySavedAt ? "Loading…" : historySavedErr ? "Couldn't load the saved states: " + historySavedErr
        : "Nothing saved yet - ☆ a state in States, or save what's set now.";
    wrap.appendChild(none);
    return wrap;
}
const curSig = cur ? cur.sig : "";
historySaved.forEach(x => wrap.appendChild(buildHistoryStateRow({ ...x.state, id: x.id, at: x.at }, { curSig, cloud: true })));
return wrap;
}

function forgetHistoryState(id) {
historyStates = historyStates.filter(s => s.id !== id);
saveHistoryStates();
renderHistory();
}

function clearHistoryStates() {
historyStates = [];
saveHistoryStates();
renderHistory();
}

function historyAgo(at) {
const s = Math.max(0, Math.round((Date.now() - (Number(at) || 0)) / 1000));
if (s < 60) return "now";
if (s < 3600) return `${Math.floor(s / 60)}m`;
if (s < 86400) return `${Math.floor(s / 3600)}h`;
return `${Math.floor(s / 86400)}d`;
}

/** [pill class, text] for everything in a state, in the order its row shows them. */
function historyStatePills(st) {
const out = [];
historyStateClasses().forEach(k => (st.inc[k] || []).forEach(v => out.push([k, v])));
(st.parents || []).forEach(v => out.push(["studio", `${v} ▸`]));
(st.kw || []).forEach(v => out.push(["notekeyword", v]));
out.push(...historyFilterPills(st.f));
// Multi-state: each one's share, then what it is.
((st.f && st.f.multi) || []).forEach(o => out.push(["misc", `🎲 ${o.w}`], ...historyStatePills({ ...o.st, inc: o.st.inc || {} })));
if (historyStateTerms(st) > 1) out.push([st.intersect ? "and" : "or", st.intersect ? "ALL" : "ANY"]);
if (st.q) out.push(["search", `🔍 ${st.q}`]);
if (Array.isArray(st.sort)) {
    out.push(["sort", "⇅ " + (st.sort.length
        ? st.sort.map(s => `${HISTORY_SORT_LABELS[s.key] || s.key} ${s.dir === "asc" ? "↑" : "↓"}`).join(" · ")
        : "none")]);
}
return out;
}

/**
 * One state's row. `woven`: it's heading a run of plays in Both, where the
 * plays below already say when - so no count or time on it.
 */
function buildHistoryStateRow(st, { woven = false, curSig = "", cloud = false } = {}) {
const row = document.createElement("div");
row.className = "history-state" + (woven ? " is-woven" : "") + (st.sig === curSig ? " is-active" : "");
row.dataset.sig = st.sig;

const go = document.createElement("button");
go.type = "button";
go.className = "history-state-go";
go.title = "Put these filters and sort back";
const pill = (kind, text) => {
    const p = document.createElement("span");
    p.className = `history-state-pill hsp-${kind}`;
    p.textContent = text;
    go.appendChild(p);
};
historyStatePills(st).forEach(p => pill(p[0], p[1]));
if (!woven) {
    const meta = document.createElement("span");
    meta.className = "history-state-meta";
    meta.textContent = cloud ? `☁ ${historyAgo(st.at)}` : `${st.plays || 1}▶ · ${historyAgo(st.at)}`;
    go.appendChild(meta);
}
go.addEventListener("click", (e) => {
    e.stopPropagation();
    const missed = applyHistoryState(st);
    toggleHistory(false);
    const ok = window.showScoreConfirmation || (typeof showScoreConfirmation === "function" ? showScoreConfirmation : null);
    if (ok) ok(missed.length ? `⚠ State applied, without ${historyEsc(missed.join(", "))}` : "✅ State applied", missed.length ? "#b26a00" : undefined);
});
row.appendChild(go);

// ☆ / ★ (native 15.235): save to the server, or take it off
if (!cloud && !woven) {
    const saved = !!historySavedBySig(st.sig);
    const star = document.createElement("button");
    star.type = "button";
    star.className = "history-state-star" + (saved ? " is-saved" : "");
    star.title = saved ? "Saved (on every player) - tap to take it off" : "Save this state - it shows in Saved, on every player";
    star.textContent = saved ? "★" : "☆";
    star.addEventListener("click", (e) => { e.stopPropagation(); star.disabled = true; (saved ? unsaveHistoryState(st.sig) : saveHistoryStateToServer(st)).finally(() => { star.disabled = false; }); });
    row.appendChild(star);
}

const x = document.createElement("button");
x.type = "button";
x.className = "history-state-x";
x.title = cloud ? "Take this off Saved (tap twice)" : "Forget this state";
x.textContent = "×";
x.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!cloud) { forgetHistoryState(st.id); return; }
    if (!x.classList.contains("is-armed")) {   // a second tap within 3 s takes it off - it's every player's
        x.classList.add("is-armed"); x.textContent = "Delete?";
        setTimeout(() => { x.classList.remove("is-armed"); x.textContent = "×"; }, 3000);
        return;
    }
    x.disabled = true;
    applyHistorySaved([{ op: "remove", id: st.id }], "Removed from Saved");
});
row.appendChild(x);
return row;
}

/** The States view: each state once, newest first. */
function buildHistoryStatesList() {
const wrap = document.createElement("div");
wrap.className = "history-states";
if (!historyStates.length) {
    const none = document.createElement("div");
    none.className = "history-states-empty";
    none.textContent = "No states yet - play a video with a filter or search armed and it shows here.";
    wrap.appendChild(none);
    return wrap;
}
const curSig = historyCurrentSig();
pullHistorySaved(false);   // the stars (native 15.235)
historyStates.forEach(st => wrap.appendChild(buildHistoryStateRow(st, { curSig })));
return wrap;
}

/** The green edge follows the filters, which change with the panel shut. */
function refreshHistoryStateMarks() {
const curSig = historyCurrentSig();
document.querySelectorAll("#historyList .history-state").forEach(r => {
    r.classList.toggle("is-active", !!curSig && r.dataset.sig === curSig);
});
const now = document.querySelector("#historyList .history-saved-now");
if (now) syncHistorySaveNow(now, captureHistoryState(true));
}
/** After each filter pass (randomiser.js): the panel can be open while the pills change what's set. */
window.scrayHistoryFiltersChanged = () => { if (historyPanelIsOpen()) refreshHistoryStateMarks(); };

/* ---------- the toggle (where S.ALL and ... were) ---------- */
function setHistoryView(v) {
if (!HISTORY_VIEWS.some(o => o.id === v) || v === historyView) return;
historyView = v;
try { localStorage.setItem(HISTORY_VIEW_KEY, v); } catch (e) {}
syncHistoryViewToggle();
renderHistory();
const list = document.getElementById("historyList");
if (list) list.scrollTop = 0;
}

function syncHistoryViewToggle() {
document.querySelectorAll("#historyPanel .history-view-toggle button").forEach(b => {
    const on = b.dataset.view === historyView;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
});
}

function buildHistoryViewToggle() {
const tools = document.querySelector("#historyPanel .history-tools");
if (!tools) return;
// The old buttons, if a page still carries them.
tools.querySelectorAll("#historySelectAllBtn, #historyMoreBtn").forEach(b => b.remove());
if (tools.querySelector(".history-view-toggle")) { syncHistoryViewToggle(); return; }
const seg = document.createElement("div");
seg.className = "history-view-toggle";
seg.setAttribute("role", "group");
seg.setAttribute("aria-label", "Show in history");
HISTORY_VIEWS.forEach(o => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.view = o.id;
    b.textContent = o.label;
    b.addEventListener("click", (e) => { e.stopPropagation(); setHistoryView(o.id); });
    seg.appendChild(b);
});
tools.appendChild(seg);
syncHistoryViewToggle();
}


/* ---------- clear of the floating pills (15.111 / 15.132) ----------
   #floatingTagPillsBar is fixed across the top of the screen, over the
   panel, and wraps to as many rows as there are pills. While the panel is
   open its top is padded down to just below the bar, so the toggle and the
   rows start where the pills end - and follow them as they change. */
const HISTORY_PILLS_GAP_PX = 6;   // ⚙️ between the pills and the toggle
let historyPillsObserver = null;

function syncHistoryPanelClearance() {
const panel = document.getElementById("historyPanel");
if (!panel) return;
let pad = 0;
const bar = document.getElementById("floatingTagPillsBar");
if (panel.classList.contains("history-open") && bar) {
    const b = bar.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    if (b.height > 0 && getComputedStyle(bar).display !== "none" && getComputedStyle(bar).visibility !== "hidden") {
        pad = Math.max(0, Math.ceil(b.bottom - p.top + HISTORY_PILLS_GAP_PX));
    }
}
panel.style.boxSizing = pad ? "border-box" : "";
panel.style.paddingTop = pad ? `${pad}px` : "";
}

function watchHistoryPillsBar() {
const bar = document.getElementById("floatingTagPillsBar");
if (!bar || historyPillsObserver || typeof ResizeObserver !== "function") return;
historyPillsObserver = new ResizeObserver(() => { if (historyPanelIsOpen()) syncHistoryPanelClearance(); });
historyPillsObserver.observe(bar);
}
window.addEventListener("resize", () => { if (historyPanelIsOpen()) syncHistoryPanelClearance(); });
window.addEventListener("orientationchange", () => setTimeout(syncHistoryPanelClearance, 300));

function injectHistoryStatesCss() {
if (document.getElementById("scray-history-states-css")) return;
const css = document.createElement("style");
css.id = "scray-history-states-css";
css.textContent = `
#historyPanel .history-tools { justify-content: flex-end; }
#historyPanel .history-view-toggle { display: flex; flex: 0 0 50%; max-width: 50%; margin-left: auto; border-radius: 4px; overflow: hidden; background: #6c757d; }
#historyPanel .history-view-toggle button { flex: 1 1 0; min-width: 0; margin: 0; padding: 8px 2px; border: 0; border-radius: 0; background: transparent; color: #e9ecef; font-size: 0.75rem; font-weight: normal; white-space: nowrap; cursor: pointer; }
#historyPanel .history-view-toggle button + button { border-left: 1px solid rgba(255,255,255,0.18); }
#historyPanel .history-view-toggle button.is-on { background: #222; color: #fff; font-weight: bold; }
#historyList .history-states { padding: 6px; }
#historyList .history-states-empty { padding: 12px 6px; font-size: 0.85rem; color: #777; }
#historyList .history-state { display: flex; align-items: stretch; background: #fff; border: 1px solid #ccc; border-radius: 6px; overflow: hidden; margin-bottom: 4px; }
#historyList .history-state.is-woven { margin: 8px 4px 2px; background: #eef1f5; border-color: #c9d0d9; }
#historyList .history-state.is-active { border-color: #28a745; box-shadow: inset 0 0 0 1px #28a745; }
#historyList .history-state-go { flex: 1; min-width: 0; min-height: 34px; margin: 0; padding: 4px 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 3px; background: none; border: 0; text-align: left; font: inherit; color: inherit; cursor: pointer; }
:is(#historyList, .multi-state-list) .history-state-pill { font-size: 0.75rem; line-height: 1.5; padding: 0 7px; border-radius: 10px; color: #fff; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
:is(#historyList, .multi-state-list) .hsp-tag { background: #007bff; }
:is(#historyList, .multi-state-list) .hsp-studio { background: #0f8b6c; }
:is(#historyList, .multi-state-list) .hsp-performer { background: #6c5ce7; }
:is(#historyList, .multi-state-list) .hsp-stashtag { background: #b8860b; }
:is(#historyList, .multi-state-list) .hsp-note { background: #6f42c1; }
:is(#historyList, .multi-state-list) .hsp-notekeyword { background: #3d1f7a; }
:is(#historyList, .multi-state-list) .hsp-and { background: #222; }
:is(#historyList, .multi-state-list) .hsp-or { background: #bbb; color: #222; }
:is(#historyList, .multi-state-list) .hsp-sort { background: #555; }
:is(#historyList, .multi-state-list) .hsp-misc { background: #0a7d8c; }
:is(#historyList, .multi-state-list) .hsp-score { background: #ff9800; }
:is(#historyList, .multi-state-list) .hsp-toggle { background: #3a6ea5; }
:is(#historyList, .multi-state-list) .hsp-filetype { background: #5d6d7e; }
:is(#historyList, .multi-state-list) .hsp-not { background: #c0392b; }
:is(#historyList, .multi-state-list) .hsp-search { background: #fff; color: #222; border: 1px solid #999; }
#historyList .history-state-meta { margin-left: auto; padding-left: 6px; font-size: 0.7rem; color: #888; white-space: nowrap; }
#historyList .history-state-x { margin: 0; width: 34px; flex: 0 0 34px; padding: 0; border: 0; border-left: 1px solid #eee; background: #fafafa; color: #999; font-size: 1.05rem; cursor: pointer; }
#historyList .history-state.is-woven .history-state-x { background: transparent; border-left-color: #d5dae1; }
#historyList .history-state-star { margin: 0; width: 34px; flex: 0 0 34px; padding: 0; border: 0; border-left: 1px solid #eee; background: #fafafa; color: #999; font-size: 1.05rem; cursor: pointer; }
#historyList .history-state-star.is-saved { color: #e0a800; }
#historyList .history-state-x.is-armed { width: auto; flex: 0 0 auto; padding: 0 8px; background: #dc3545; color: #fff; font-size: 0.75rem; }
#historyList .history-saved-now { display: block; width: 100%; margin: 0 0 6px; padding: 8px; border: 1px dashed #888; border-radius: 6px; background: #f4f6f8; color: #222; font-size: 0.8rem; cursor: pointer; }
#historyList .history-saved-now.is-idle { opacity: 0.55; }
`;
document.head.appendChild(css);
}

window.scrayHistoryStates = {
list: () => historyStates.slice(),
capture: captureHistoryState,
apply: applyHistoryState,
forget: forgetHistoryState,
clear: clearHistoryStates,
view: () => historyView,
setView: setHistoryView,
saved: () => historySaved.slice(),              // native 15.235
save: saveHistoryStateToServer,
unsave: unsaveHistoryState,
pullSaved: () => pullHistorySaved(true).then(() => historySavedErr),
pills: historyStatePills,                       // these two for multi-state (scray-multi-state.js)
toggles: HISTORY_TOGGLES,
sig: historyStateSig,
};

function updateHistoryCount() {
const countEl = document.getElementById("historyCount");
if (countEl) countEl.textContent = historyVideos.length;
}

// ✅ Update history highlights based on basket contents
function updateHistoryHighlights() {
const allHistoryItems = document.querySelectorAll('#historyList li');
if (!allHistoryItems.length) return;
// One lookup set, not a scan of the basket per row (13.182).
const inBasket = new Set((basketVideos || []).map(v => v.oneDriveId));
allHistoryItems.forEach(li => {
    const videoIdInLi = li.dataset.videoId;
    if (inBasket.has(videoIdInLi)) {
        li.classList.add('basket-added');
    } else {
        li.classList.remove('basket-added');
    }
});
}

// ✅ PERFORMANCE (native 13.182): renderHistory used to rebuild all (up to 500)
// rows, each with its button set, on every play - with the panel shut. While
// the panel is closed it now only notes that the rows are out of date and
// keeps the H (n) count right; the rows are built when the panel opens.
let historyRowsStale = true;

function historyPanelIsOpen() {
const panel = document.getElementById("historyPanel");
return !!(panel && panel.classList.contains("history-open"));
}

function renderHistory() {
if (!historyPanelIsOpen()) {
    historyRowsStale = true;
    updateHistoryCount();
    return;
}
historyRowsStale = false;
const historyList = document.getElementById("historyList");
if (!historyList) return;
historyList.innerHTML = '';

// States only (15.110 / 15.131): each state once, no plays.
if (historyView === "states") {
    historyList.appendChild(buildHistoryStatesList());
    updateHistoryCount();
    return;
}
// Saved (native 15.235): states kept on the server
if (historyView === "saved") {
    historyList.appendChild(buildHistorySavedList());
    updateHistoryCount();
    return;
}
// Both: a state's row above the run of plays made from it (15.110 / 15.131).
const weave = historyView === "both";
const curSig = weave ? historyCurrentSig() : "";
let lastStateId = null;

// 🔒 Private folders stay out while locked (picker 15.62 / native 15.73).
const totalSize = historyVideos.reduce((acc, v) => acc + ((window.scrayPrivate && window.scrayPrivate.hides(v)) ? 0 : (v.sizeBytes || 0)), 0);

const totalDiv = document.createElement("div");
totalDiv.className = "history-total-size";
totalDiv.style.fontSize = "0.85rem";
totalDiv.style.padding = "6px";
// Plays this library can't show (another player's files) are still in the shared list (15.123).
const elsewhere = historyEntries.length - historyVideos.length;
totalDiv.textContent = `Total size: ${formatFileSize(totalSize)}` + (elsewhere > 0 ? ` · ${elsewhere} more on other players` : "");
historyList.appendChild(totalDiv);

// Column header - no size column in the panel, and not sortable: history
// stays in the order things were played.
if (typeof window.scrayBuildListHeader === 'function') {
    historyList.appendChild(window.scrayBuildListHeader('history'));
}

historyVideos.forEach((video, idx) => {
if (window.scrayPrivate && window.scrayPrivate.hides(video)) return;   // 🔒 (picker 15.62 / native 15.73)
if (weave) {
    const sid = historyStateHids[video.historyId] || null;
    const st = sid && sid !== lastStateId ? historyStates.find(s => s.id === sid) : null;
    if (st) historyList.appendChild(buildHistoryStateRow(st, { woven: true, curSig }));
    lastStateId = sid;
}

// ✅ Compact buttons with overflow menu
const buttons = [
{
label: "P",
title: "Play video",
color: "#28a745",
onClick: () => {
  const vid = historyVideos[idx];
  // 'history' as the context, not nothing: that is the door into
  // scrayPlaceHistoryPlay (player.js), which puts < and > back on this file's
  // spot in the MAIN list. Its position in this panel is not walkable.
  window.inlineVideoPlayer?.play(vid, 'history', idx);
  // Still reset the play-through sequence, as passing no context used to do
  // for us: picking a row by hand is not carrying on through history.
  if (typeof window.resetHistoryPlayIndex === 'function') window.resetHistoryPlayIndex();
  // ✅ Close history panel after playing
  if (typeof toggleHistory === 'function') {
      toggleHistory(false);
  }
}
},
{
  label: "D",
  title: "Download",
  onClick: async () => {
      try {
          let vid = historyVideos[idx];
          vid = await refreshVideoBeforeUse(vid);
          if (vid && typeof window.scrayHetznerDownload === "function" && window.scrayHetznerDownload(vid)) {
                 // native 15.10: a Hetzner file downloads in the in-app browser
             } else if (vid && vid.downloadUrl) {
              window.location.href = vid.downloadUrl;
          } else {
              showDownloadError("Missing or expired download URL", historyVideos[idx]);
          }
      } catch (err) {
          console.error("Download failed", err);
          showDownloadError(err.message || 'Download failed', historyVideos[idx]);
      }
  }
},
{
 label: "★",
 title: "Score video",
 color: "#ffc107",
 onClick: (e) => {
     e.stopPropagation();
     if (typeof window.showVideoScoringModal === 'function') {
         window.showVideoScoringModal(video, e);
     }
 }
},
{
label: "B",
title: "Toggle basket",
color: "#e91e63",
onClick: (e) => {
    e.stopPropagation();
    let oneDriveId = video.oneDriveId ?? video.idFromAPI ?? null;
    let driveId = video.driveId ?? null;
    if ((!oneDriveId || !driveId) && video.webUrl) {
        try {
            const u = new URL(video.webUrl);
            const cidParam = u.searchParams.get("cid");
            const idParam = u.searchParams.get("id");
            if (cidParam) driveId = driveId || cidParam;
            if (idParam) oneDriveId = oneDriveId || idParam;
        } catch {}
    }
    const existingIndex = basketVideos.findIndex(v => v.oneDriveId === oneDriveId);
    if (existingIndex >= 0) {
        basketVideos.splice(existingIndex, 1);
        saveBasket();
        renderBasket();
    } else {
        addToBasket({ ...video, oneDriveId, driveId });
    }
    updateHistoryHighlights();
    if (window.updateBasketHighlights) window.updateBasketHighlights();
}
},
{
 label: "Move",
 title: "Move file to different folder",
 color: "#9c27b0",
 onClick: async (e) => {
     e.stopPropagation();
      if (typeof window.showMoveFileModal === 'function') {
          await window.showMoveFileModal(video);
      }
  }
},

{
label: "Refresh Data",
title: "Pull the latest score, bookmarks and counters from the database",
color: "#17a2b8",
onClick: async (e) => {
   e.stopPropagation();
   try {
       await window.refreshVideoFromDb(video);
       await window.refreshAfterDbPull(video);
   } catch (err) {
       console.error('DB refresh failed:', err);
       alert(`Refresh failed: ${err.message}`);
   }
}
},
{
 label: "Open Link",
  title: "Open in OneDrive",
  disabled: !video.webUrl,
  onClick: () => {
      if (video.webUrl) window.open(video.webUrl, '_blank');
  }
},
{
label: "Copy Name",
title: "Copy filename to clipboard",
onClick: (e) => {
    const textToCopy = video.filename || '';
    copyToClipboardWithFeedback(textToCopy, e);
}
},
{
label: "F tally",
title: "Increment F tally",
color: "#17a2b8",
onClick: async (e) => {
   e.stopPropagation();
   if (typeof window.showFTallyConfirmModal === 'function') {
       await window.showFTallyConfirmModal(video, e);
   } else {
              alert('Excel Online not connected');

   }
}
},
{
   label: "Bookmarks",
   title: "Bookmarks",
   color: window.scrayHasBookmarks(video) ? "#6f42c1" : "#ece6f6",
   textColor: window.scrayHasBookmarks(video) ? "white" : "#6f42c1",
   onClick: (e) => {
       e.stopPropagation();
       if (typeof window.showBookmarksModal === 'function') {
           window.showBookmarksModal(video);
       }
   }
 },
 {
   label: "Stats",
   title: "View stats",
  color: "#17a2b8",
  onClick: (e) => {
      e.stopPropagation();
      if (typeof window.showVideoStatsModal === 'function') {
          window.showVideoStatsModal(video);
      }
  }
},
{
  label: "X",
  title: "Delete file",
  color: "#f44336",
  onClick: async (e) => {
      e.stopPropagation();
      if (typeof window.showDeleteModal === 'function') {
          await window.showDeleteModal(video);
      }
  }
}
];

// The row itself is render.js's column row: tap the line to open it, tap the
// number to tick it (what the checkbox did), tap the open row's text to play.
// These buttons are laid out there as B D ★ S BM R …, so this P still decides
// what "play" means here - it closes the panel - and Bookmarks becomes BM.
const selected = selectedHistoryIds.has(video.historyId);
const li = window.scrayBuildListRow(video, idx, {
    list: 'history',
    buttons: () => buttons,
    // One file can be in history more than once; the entry id tells them apart.
    rowKey: video.historyId,
    select: { on: selected, toggle: () => toggleHistorySelection(video.historyId) },
    playedAt: video.playedAt || null
});
li.dataset.historyId = video.historyId;
if (selected) li.classList.add("history-selected");

historyList.appendChild(li);
});
updateHistoryCount();
updateHistoryHighlights();
}

// ✅ Allow duplicates BUT NOT consecutive - only add if different from last played.
// Goes into the shared list (15.123): shown here at once, sent a moment later.
function addToHistory(video, listContext = null) {
// The filters it was played from become a state (15.109 / 15.130).
const stateId = commitHistoryState(listContext);

let oneDriveId = video.oneDriveId ?? video.idFromAPI ?? null;
let driveId = video.driveId ?? null;

if ((!oneDriveId || !driveId) && video.webUrl) {
    try {
        const u = new URL(video.webUrl);
        const cidParam = u.searchParams.get("cid");
        const idParam = u.searchParams.get("id");
        if (cidParam) driveId = driveId || cidParam;
        if (idParam) oneDriveId = oneDriveId || idParam;
    } catch {}
}

const key = historyKeyFor(video);
if (!key) return;
const now = Date.now();
// The freshest record for this key - it's playing, so this library has it.
historyLibrary.set(key, { ...video, oneDriveId, driveId });

// ✅ Same video as the last one played (on any player): just move its time on.
const last = historyEntries[0];
if (last && last.key === key) {
    last.at = now;
    const shown = historyVideos.find(v => v.historyId === last.hid);
    if (shown) shown.playedAt = now;
    else rebuildHistoryVideos();
    noteHistoryStatePlay(last.hid, stateId);
    queueHistoryOp({ op: "add", hid: last.hid, key, at: now });
    renderHistory();
    console.log(`Updated timestamp for already-recent video: ${video.filename}`);
    return; // ✅ Don't add duplicate
}

// ✅ Different video - add to beginning with unique ID and timestamp
const hid = generateHistoryId();
historyEntries.unshift({ hid, key, at: now });
historyVideos.unshift({
    ...video,
    oneDriveId,
    driveId,
    historyId: hid, // ✅ Unique ID for this history entry
    playedAt: now
});

// Keep only the last HISTORY_MAX - the server keeps the same
if (historyEntries.length > HISTORY_MAX) historyEntries = historyEntries.slice(0, HISTORY_MAX);
const keep = new Set(historyEntries.map(e => e.hid));
historyVideos = historyVideos.filter(v => keep.has(v.historyId));

window.historyVideos = historyVideos;
noteHistoryStatePlay(hid, stateId);
queueHistoryOp({ op: "add", hid, key, at: now });
renderHistory();
console.log(`Added to history: ${video.filename}`);
}

function toggleHistory(open = null) {
const panel = document.getElementById("historyPanel");
if (!panel) return;
const isOpening = open ?? !panel.classList.contains("history-open");
panel.classList.toggle("history-open", isOpening);
syncHistoryPanelClearance();   // below the floating pills (15.111 / 15.132)
// Rows are only built while the panel is open (13.182) - catch up now.
if (isOpening && historyRowsStale) renderHistory();
// The states' active mark follows the filters, which change with the panel shut.
else if (isOpening) refreshHistoryStateMarks();
// ...and with what the other players have added since (15.123).
if (isOpening && historyReady) {
    pullHistory();
    historyIndexLibrary().then((did) => { if (did) renderHistory(); });
}
}

// Clears the shared list - every player's (15.123). A play elsewhere after
// this moment stays.
function clearHistory() {
historyEntries = [];
historyVideos = [];
window.historyVideos = historyVideos;
resetHistoryPlayIndex(); // ✅ Reset play index when history clears
historyStateHids = {};
saveHistoryStateHids();
queueHistoryOp({ op: "clear", at: Date.now() });
renderHistory();
console.log("History cleared");
}

function exportHistorySubsetToCSV(subset) {
if (!subset || !subset.length) {
    alert("No history items to export");
    return;
}

const headers = [
    "history_id", "id", "path", "filename", "web_url", "download_url",
    "size_bytes", "duration_ms", "account_name", "account_key", "tags", "played_at"
];

const rows = subset.map(v => [
    `"${(v.historyId || "").replace(/"/g,'""')}"`, // ✅ Include historyId
    `"${(v.oneDriveId || "").replace(/"/g,'""')}"`,
    `"${(v.path || "").replace(/"/g,'""')}"`,
    `"${(v.filename || "").replace(/"/g,'""')}"`,
    `"${v.webUrl || ""}"`,
    `"${v.downloadUrl || ""}"`,
    v.sizeBytes ?? "",
    v.durationMs ?? "",
    `"${(v.accountName || "").replace(/"/g,'""')}"`,
    `"${(v.accountKey || "").replace(/"/g,'""')}"`,
    `"${(Array.isArray(v.tags) ? v.tags.join(";") : "").replace(/"/g,'""')}"`,
    v.playedAt ? new Date(v.playedAt).toISOString() : ""
]);

const csvContent = [headers, ...rows].map(r => r.join(",")).join("\n");
const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
const url = URL.createObjectURL(blob);

const a = document.createElement("a"); 
a.href = url;
a.download = `history_export_${new Date().toISOString().slice(0,10)}.csv`;
document.body.appendChild(a); 
a.click(); 
document.body.removeChild(a);
}

// =========================================
// PLAY LAST PLAYED VIDEO
// =========================================
function playLastPlayedVideo() {
if (!historyVideos || historyVideos.length === 0) {
alert("History is empty");
return;
}

// Skip the most recent (currently playing) and play the one before it
if (historyVideos.length < 2) {
alert("No previous video in history");
return;
}

const video = historyVideos[1];

console.log(`Replaying previous video: ${video.filename}`);

if (window.inlineVideoPlayer) {
window.inlineVideoPlayer.play(video, 'history', 1);

// Mobile: auto-scroll to player
if (window.innerWidth <= 1024) {
  setTimeout(() => {
    const player = document.getElementById("inlineVideoContainer");
    if (player) {
      player.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 300);
}
}
}

// =========================================
// PLAY THROUGH HISTORY SEQUENTIALLY
// =========================================
let currentHistoryPlayIndex = 0; // Track position in history

function playHistorySequence() {
if (!historyVideos || historyVideos.length === 0) {
  alert("History is empty");
  return;
}

// Play current video
const video = historyVideos[currentHistoryPlayIndex];

console.log(`Playing history item ${currentHistoryPlayIndex + 1}/${historyVideos.length}: ${video.filename}`);

if (window.inlineVideoPlayer) {
  window.inlineVideoPlayer.play(video, 'history', currentHistoryPlayIndex);
  
  // Mobile: auto-scroll to player
  if (window.innerWidth <= 1024) {
    setTimeout(() => {
      const player = document.getElementById("inlineVideoContainer");
      if (player) {
        player.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 300);
  }
}

// Increment for next play
currentHistoryPlayIndex++;

// Wrap around to start
if (currentHistoryPlayIndex >= historyVideos.length) {
  currentHistoryPlayIndex = 0;
  console.log("Reached end of history - will restart from beginning next time");
}
}

// Reset history play index when history changes
function resetHistoryPlayIndex() {
currentHistoryPlayIndex = 0;
console.log("History play index reset to 0");
}

// ✅ Export all functions
window.addToHistory = addToHistory;
window.toggleHistory = toggleHistory;
window.clearHistory = clearHistory;
window.saveHistory = saveHistory;
window.flushHistorySave = flushHistorySave;
window.renderHistory = renderHistory;
window.clearHistorySelection = clearHistorySelection;
window.exportHistorySubsetToCSV = exportHistorySubsetToCSV;
window.toggleHistorySelection = toggleHistorySelection;
window.updateHistoryHighlights = updateHistoryHighlights;
window.playLastPlayedVideo = playLastPlayedVideo;
window.playHistorySequence = playHistorySequence;
window.resetHistoryPlayIndex = resetHistoryPlayIndex;

// =========================================
// TAG BUTTON - Show tags from selected history items
// =========================================
function showHistoryTagSelector() {
const selectedVideos = historyVideos.filter(v => selectedHistoryIds.has(v.historyId));

if (selectedVideos.length === 0) {
  alert("No history items selected");
  return;
}

// Gather all unique tags from selected videos
const tagSet = new Set();
selectedVideos.forEach(video => {
  if (Array.isArray(video.tags)) {
    video.tags.forEach(tag => tagSet.add(tag));
  }
});

const tags = Array.from(tagSet).sort();

if (tags.length === 0) {
  alert("Selected items have no tags");
  return;
}

// Create overlay
const overlay = document.createElement('div');
overlay.className = 'tag-selection-overlay';

const content = document.createElement('div');
content.className = 'tag-selection-content';

const title = document.createElement('h3');
title.textContent = `Tags from ${selectedVideos.length} selected item${selectedVideos.length > 1 ? 's' : ''}`;
content.appendChild(title);

const grid = document.createElement('div');
grid.className = 'tag-selection-grid';

tags.forEach(tag => {
  const pill = document.createElement('div');
  pill.className = 'tag-selection-item';
  pill.textContent = tag;
  pill.title = `Click to filter by "${tag}"`;
  
  pill.addEventListener('click', () => {
    // Add to global selected tags
    window.commonSelectedTags.add(tag);
    
    // Find which dropdown contains this tag and select it
    ['Level1', 'Level2', 'Level3', 'All'].forEach(levelName => {
      const selectId = `tagFilter${levelName}Select`;
      const $select = $(`#${selectId}`);
      
      // Check if this dropdown has this tag as an option
      if ($select.find(`option[value="${tag}"]`).length) {
        const currentVals = $select.val() || [];
        if (!currentVals.includes(tag)) {
          currentVals.push(tag);
          $select.val(currentVals).trigger('change');
        }
      }
    });
    
    // Refresh filters and pills
if (typeof updateFloatingTagPillsFromCommon === 'function') {
  updateFloatingTagPillsFromCommon();
}
window.skipSearchScroll = true;
window.skipPanelAutoOpen = true; // ✅ Prevent panel auto-open
if (typeof filterDisplayedByFilename === 'function') {
  filterDisplayedByFilename();
}
    
    // Visual feedback
    pill.style.background = '#28a745';
    setTimeout(() => {
      pill.style.background = '#007bff';
    }, 200);
  });
  
  grid.appendChild(pill);
});

content.appendChild(grid);

const closeBtn = document.createElement('button');
closeBtn.className = 'tag-selection-close';
closeBtn.textContent = 'Close';
closeBtn.addEventListener('click', () => {
  document.body.removeChild(overlay);
});

content.appendChild(closeBtn);
overlay.appendChild(content);

// Close on background click
overlay.addEventListener('click', (e) => {
if (e.target === overlay) {
  document.body.removeChild(overlay);
}
});

// ESC key to close
const historyTagEscHandler = (e) => {
  if (e.key === 'Escape') {
      overlay.remove();
      document.removeEventListener('keydown', historyTagEscHandler);
  }
};
window.scrayEscapeWhileOpen(overlay, historyTagEscHandler); // not left behind on close (13.182)

document.body.appendChild(overlay);
}

window.showHistoryTagSelector = showHistoryTagSelector;


window.addEventListener("DOMContentLoaded", () => {
injectHistoryStatesCss();

// Behind scrayWatch so the READY toast waits for it, like basket sync.
if (typeof window.scrayWatch === "function") window.scrayWatch("history sync", () => initHistorySync());
else initHistorySync();

// The library changed (a scan, a Hetzner fetch): plays from other players may
// be playable here now.
const syncLib = window.scraySyncLibrary;
if (typeof syncLib === "function" && !syncLib.__historyWrapped) {
    const wrapped = async function (...args) {
        const r = await syncLib.apply(this, args);
        if (historyReady) historyIndexLibrary(true).then(() => renderHistory()).catch(() => {});
        return r;
    };
    wrapped.__historyWrapped = true;
    wrapped.__basketWrapped = syncLib.__basketWrapped;
    window.scraySyncLibrary = wrapped;
}

document.getElementById("historyToggleBtn")?.addEventListener("click", () => toggleHistory());

document.getElementById("playHistorySequenceBtn")?.addEventListener("click", () => {
window.lastPlayLabel = 'Last Played';
if (typeof window.playHistorySequence === 'function') {
  window.playHistorySequence();
}
});

// S.ALL and ... are gone (15.110 / 15.131); the Both / Videos / States toggle
// sits where ... was, clear of the floating pills.
buildHistoryViewToggle();
watchHistoryPillsBar();

renderHistory();

bindHistorySwipe();
});

/* ---------- swiping between the tabs (picker 15.186 / native 15.279) ----------
   Left goes on a tab (Videos, States, Saved) and right goes back one. Past Saved, a left
   swipe shuts the panel, as it did from anywhere before; one that starts on the tabs
   themselves still shuts it from any of them. A swipe can start on a row's buttons: it only
   becomes one once it's clearly sideways, and then the button isn't pressed. */
const HISTORY_SWIPE_PX = 50;       // ⚙️ how far across counts
const HISTORY_SWIPE_LOCK_PX = 10;  // ⚙️ travel before it's a swipe or a scroll
function bindHistorySwipe() {
const panel = document.getElementById("historyPanel");
if (!panel) return;
let g = null;   // { x, y, dir: null | "x" | "y", own, tabs, list }
panel.addEventListener("touchstart", e => {
    g = null;
    if (e.touches.length !== 1 || e.target.closest("input, select, textarea")) return;
    const t = e.touches[0];
    g = { x: t.clientX, y: t.clientY, dir: null, tabs: !!e.target.closest(".history-tools"), list: !!e.target.closest("#historyList") };
    // The player's own gestures listen further up. A button's touch is left to it.
    g.own = !e.target.closest("button, a");
    if (g.own) e.stopPropagation();
}, { passive: true, capture: true });
panel.addEventListener("touchmove", e => {
    if (!g) return;
    if (e.touches.length !== 1) { g = null; return; }
    const dx = Math.abs(e.touches[0].clientX - g.x), dy = Math.abs(e.touches[0].clientY - g.y);
    if (!g.dir && (dx > HISTORY_SWIPE_LOCK_PX || dy > HISTORY_SWIPE_LOCK_PX)) g.dir = dx > dy * 1.2 ? "x" : "y";
    if (g.own || g.dir) e.stopPropagation();
    if (e.cancelable && (g.dir === "x" || !g.list)) e.preventDefault();   // the page behind doesn't scroll
}, { passive: false, capture: true });
panel.addEventListener("touchend", e => {
    const s = g;
    g = null;
    if (!s) return;
    if (s.own || s.dir) e.stopPropagation();
    if (s.dir !== "x") return;
    if (e.cancelable) e.preventDefault();   // no tap on what's under it
    const dx = e.changedTouches[0].clientX - s.x;
    if (Math.abs(dx) < HISTORY_SWIPE_PX) return;
    const step = dx < 0 ? 1 : -1, at = HISTORY_VIEWS.findIndex(o => o.id === historyView), next = HISTORY_VIEWS[at + step];
    if (step === 1 && (s.tabs || !next)) { toggleHistory(false); return; }
    if (!next) return;
    setHistoryView(next.id);
    slideHistoryList(step);
}, { passive: false, capture: true });
panel.addEventListener("touchcancel", () => { g = null; }, { passive: true, capture: true });
}
/** The tab that came in arrives from the side it was swiped from. */
function slideHistoryList(step) {
const list = document.getElementById("historyList");
if (!list || !list.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
list.animate([{ transform: `translateX(${step * 40}px)`, opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 160, easing: "ease-out" });
}

// ✅ Re-render history on orientation change (to update path visibility)
window.addEventListener('orientationchange', () => {
setTimeout(() => {
  if (typeof renderHistory === 'function') {
    renderHistory();
  }
}, 300);
});

