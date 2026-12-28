/**
 * Scray sync configuration. Same file in Native and Picker.
 * The API key is not a secret from you — it's a secret from the internet.
 * Anyone with the app bundle can read it, which is fine: the threat model
 * is "random person finds the endpoint", not "attacker has your phone".
 */
/* =========================================
   BOOT WATCHER — the "READY" confirmation
   =========================================

   Start-up fans out across a dozen independent async chains (MSAL re-auth,
   score/bookmark/view-count loads, bookmark-note preload, tag dropdowns,
   catalogue sync), most of them fire-and-forget and several kicked off from
   inside other files by their LOCAL bindings - so a list of window.* names
   to await can never see them all. That's what made the first attempt fire
   early.

   So this doesn't try to enumerate anything. It counts in-flight HTTP
   requests and declares READY once the network has been quiet for a while.
   Anything genuinely slow at start-up is network-bound, so quiet means done.
   Nothing needs to register itself; new start-up work is covered
   automatically.

   Lives in scray-config.js because it loads 2nd, before db.js / auth.js /
   excel-sheets.js - the hooks must be in place before the first request.
   ========================================= */
window.scrayBoot = (function () {
  // ⚙️ ADJUSTABLE: the start-up run. minMs is the earliest READY can appear -
  //    it also covers work that starts on a timer, and Native's catalogue
  //    sync fires at 2s, so it must stay above that or READY can land before
  //    the sync even begins. quietMs is how long the network must stay silent
  //    before we call it done, and doubles as the grace period for the
  //    IndexedDB writes that follow each load ("Saved 332 scores..."). maxMs
  //    is a hard ceiling - something is wedged, say so and stop.
  const BOOT = { minMs: 3000, quietMs: 2000, maxMs: 90000 };

  // ⚙️ ADJUSTABLE: a folder refresh / folder add run. The work itself is
  //    handed to watch() as a promise, so there is no timer-delayed work to
  //    guard against and minMs can be short. The ceiling is generous because
  //    a first scan of a large folder is thousands of metadata reads.
  const TASK = { minMs: 800, quietMs: 1500, maxMs: 900000 };

  const bootT0 = Date.now();
  let inFlight = 0;         // open HTTP requests
  let extra = 0;            // non-HTTP work registered via track()
  let lastActivity = Date.now();

  // The run currently being watched, or null between runs. Keeping this in
  // one object rather than loose t0/done/timer is what lets a second run
  // happen at all - the old flat state could only ever settle once.
  let run = null;

  const bump = () => { lastActivity = Date.now(); };

  // ---- fetch -------------------------------------------------------------
  const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function (...args) {
      inFlight++; bump();
      let p;
      try {
        p = origFetch(...args);
      } catch (err) {
        inFlight--; bump();
        throw err;
      }
      return p.then(
        (res) => { inFlight--; bump(); return res; },
        (err) => { inFlight--; bump(); throw err; }
      );
    };
  }

  // ---- XMLHttpRequest ----------------------------------------------------
  // MSAL and jQuery both fall back to XHR in places, and a missed request
  // source would mean READY fires while that work is still running.
  const origSend = window.XMLHttpRequest && window.XMLHttpRequest.prototype.send;
  if (origSend) {
    window.XMLHttpRequest.prototype.send = function (...args) {
      let settled = false;
      const release = () => {
        if (settled) return;
        settled = true;
        inFlight--; bump();
      };
      inFlight++; bump();
      this.addEventListener('loadend', release);
      try {
        return origSend.apply(this, args);
      } catch (err) {
        release();
        throw err;
      }
    };
  }

  /**
   * Escape hatch for start-up work that never touches the network - a long
   * IndexedDB migration, say. Pass a promise; READY waits for it.
   */
  function track(promise) {
    if (!promise || typeof promise.then !== 'function') return promise;
    extra++; bump();
    const release = () => { extra--; bump(); };
    promise.then(release, release);
    return promise;
  }

  // ⚙️ ADJUSTABLE: the READY confirmation's look and dwell time.
  const READY_COLOUR   = '#ff9800';  // matches the score badges / progress end caps
  const READY_FONT     = '0.85rem';  // the word READY itself (was 1.7rem, mid-screen)
  const READY_DWELL_MS = 2200;       // how long it sits before fading

  function toast(secs, label) {
    const el = document.createElement('div');
    el.innerHTML =
      `✅ READY <span style="font-size:0.8em;opacity:0.9;font-weight:normal;letter-spacing:0;">· ${label || 'start-up'} finished in ${secs}s</span>`;
    // Fully inline rather than borrowing .score-confirmation-tooltip: that
    // class positions itself near the bottom of the screen, and a class rule
    // fighting inline centring is exactly the kind of thing that silently
    // breaks later. Nothing here depends on style.css.
    el.style.cssText = `
      position: fixed;
      top: calc(env(safe-area-inset-top, 0px) + 8px);
      left: 50%;
      transform: translate(-50%, -6px);
      background: ${READY_COLOUR};
      color: #fff;
      padding: 5px 12px;
      border-radius: 999px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
      font-family: Arial, sans-serif;
      font-size: ${READY_FONT};
      font-weight: bold;
      letter-spacing: 0.06em;
      line-height: 1.35;
      text-align: center;
      white-space: nowrap;
      max-width: 90vw;
      pointer-events: none;
      z-index: 2147483646;
      opacity: 0;
      transition: opacity 0.25s ease, transform 0.25s ease;
    `;
    document.body.appendChild(el);
    // Next frame, so the browser has a starting state to animate FROM -
    // setting both states in one go would skip the transition entirely.
    requestAnimationFrame(() => {
      el.style.opacity = '0.96';
      el.style.transform = 'translate(-50%, 0)';
    });
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translate(-50%, -6px)';
      setTimeout(() => el.remove(), 350);
    }, READY_DWELL_MS);
  }

  // Note the fetch/XHR wrappers above now stay installed for the whole
  // session - settle() no longer puts the originals back. That was fine when
  // READY fired exactly once, but a second run needs the counters live again,
  // and re-wrapping a wrapper (or unwrapping over somebody else's later
  // wrapper) is how you end up with a permanently negative inFlight and a
  // READY that never fires. A counter increment per request costs nothing.

  function begin(label, cfg) {
    // Already watching something - fold this in rather than stacking two
    // toasts. Refresh-all-accounts fans out into one call per account and
    // would otherwise fire a separate READY for each one.
    if (run) {
      if (label) run.label = label;
      bump();
      return run;
    }
    run = { label: label || null, cfg, t0: Date.now(), timer: null, done: false };
    bump();
    run.timer = setInterval(tick, 250);
    return run;
  }

  function tick() {
    if (!run) return;
    const now = Date.now();
    const { minMs, quietMs, maxMs } = run.cfg;
    if (now - run.t0 > maxMs)           return settle('ceiling');
    if (now - run.t0 < minMs)           return;
    if (inFlight > 0 || extra > 0)      return;
    if (now - lastActivity < quietMs)   return;
    settle('quiet');
  }

  // Ends a run WITHOUT a toast - used when the watched work throws. A refresh
  // that failed must not be announced as READY.
  function abandon() {
    if (!run) return;
    run.done = true;
    clearInterval(run.timer);
    run = null;
  }

  function settle(reason) {
    if (!run || run.done) return;
    const finished = run;
    finished.done = true;
    clearInterval(finished.timer);
    run = null;

    const label = finished.label || 'start-up';
    const secs = ((Date.now() - finished.t0) / 1000).toFixed(1);
    if (reason === 'ceiling') {
      console.warn(`[boot] ${label}: hit the ${finished.cfg.maxMs / 1000}s ceiling with ${inFlight} request(s) still open - calling it ready anyway`);
    } else {
      console.log(`[boot] READY - ${label} finished in ${secs}s`);
    }
    try { toast(secs, label); } catch (e) { /* a failed toast must never break anything */ }
  }

  /**
   * Watch a discrete piece of work and show the READY confirmation once it
   * has genuinely finished - which is later than the promise resolving.
   *
   * A folder refresh returns as soon as its own awaits are done, but the
   * catalogue push, the score re-apply, the tag dropdowns and the grid
   * repaint are all still settling behind it. So the promise only holds the
   * run OPEN; the same network-quiet test that ends start-up is what actually
   * ends this. READY therefore means "loaded, pushed, joined and painted".
   *
   *   await window.scrayWatch("folder refresh", () => scanLocalLibrary());
   */
  function watch(label, work, cfg) {
    const mine = begin(label, cfg || TASK);
    let p;
    try {
      p = Promise.resolve(typeof work === 'function' ? work() : work);
    } catch (err) {
      if (run === mine) abandon();
      return Promise.reject(err);
    }
    extra++; bump();
    return p.then(
      (val) => { extra--; bump(); return val; },
      (err) => { extra--; bump(); if (run === mine) abandon(); throw err; }
    );
  }

  // bootT0 is script-parse time, not DOMContentLoaded, so the reported
  // start-up duration stays what it always was.
  function start() { begin(null, BOOT).t0 = bootT0; }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  return {
    track,
    watch,
    settle: () => settle('manual'),
    stats: () => ({ inFlight, extra, running: !!run, elapsed: run ? Date.now() - run.t0 : 0 })
  };
})();

/**
 * One-liner so call sites don't each need a guard. Behaves exactly like
 * scrayBoot.watch, but still runs the work if the watcher somehow isn't there
 * - a missing confirmation must never cost you the refresh itself.
 */
window.scrayWatch = function (label, work) {
  if (window.scrayBoot && typeof window.scrayBoot.watch === 'function') {
    return window.scrayBoot.watch(label, work);
  }
  return Promise.resolve(typeof work === 'function' ? work() : work);
};

const PICKER_URL_KEY = "scray_picker_url";
/* The server's shared default, cached here (native 13.198). Cached rather
   than fetched on demand because the Picker button has to work on a phone
   with no signal, and because it is read on every press. */
const PICKER_URL_SHARED_KEY = "scray_picker_url_shared";

/**
 * Where the Picker buttons and the in-app browser's home button point.
 *
 * Three layers, most specific first:
 *   1. this device's own override, set in Settings
 *   2. the shared default from browse.html, cached from api.php's picker_url
 *   3. the SCRAY_SYNC constant built into this copy of the app
 *
 * Layer 2 is why a URL change no longer means a rebuild: browse.html writes
 * it once and every app picks it up at start-up. A device with its own
 * override in Settings ignores it, which is the point of the order.
 */
window.scrayPickerUrl = function () {
  try {
    const override = localStorage.getItem(PICKER_URL_KEY);
    if (override) return override;
  } catch {}
  return window.scrayPickerUrlDefault();
};

/** The default in force here: the shared one if there is one, else built-in. */
window.scrayPickerUrlDefault = function () {
  try {
    const shared = localStorage.getItem(PICKER_URL_SHARED_KEY);
    if (shared) return shared;
  } catch {}
  return window.SCRAY_SYNC.PICKER_URL;
};

/**
 * Ask the server what the shared default is now and cache the answer.
 *
 * Failure is deliberately quiet: offline, or an older api.php with no
 * picker_url action, leaves whatever was cached last time in place rather
 * than dropping back to the built-in URL.
 */
window.scrayRefreshPickerUrlDefault = async function () {
  if (typeof window.scrayApiCall !== "function") return null;
  try {
    const res = await window.scrayApiCall("picker_url");
    const url = (res && typeof res.url === "string") ? res.url.trim() : "";
    try {
      if (url) localStorage.setItem(PICKER_URL_SHARED_KEY, url);
      else localStorage.removeItem(PICKER_URL_SHARED_KEY);
    } catch {}
    return url || null;
  } catch (err) {
    console.warn("[picker-url] shared default not read:", err.message || err);
    return null;
  }
};

// After start-up rather than during it: nothing on screen is waiting on this,
// and the value only matters the next time a Picker button is pressed.
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => window.scrayRefreshPickerUrlDefault(), 5000);
});

/**
 * Pass a falsy value to clear the override and fall back to the default.
 * Returns the URL now in effect; throws if the input isn't a usable http(s)
 * URL, so a typo can't leave the button pointing at nowhere.
 */
window.scraySetPickerUrl = function (url) {
  try {
    const trimmed = String(url || "").trim();
    if (!trimmed) {
      localStorage.removeItem(PICKER_URL_KEY);
    } else {
      // new URL() throws on nonsense; the protocol check then keeps out
      // javascript: and file:, which parse fine but have no business here.
      const parsed = new URL(trimmed);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error("must be http or https");
      localStorage.setItem(PICKER_URL_KEY, parsed.href);
    }
  } catch (err) {
    console.warn("[picker-url] rejected:", err.message);
    throw err;
  }
  return window.scrayPickerUrl();
};

window.SCRAY_SYNC = {
  API_BASE: "https://macnguyen.com/scray/api.php",

  // Where the in-app browser's home button goes. Harmless in Picker itself,
  // which keeps this file byte-identical to Native's copy.
  // This is the LAST-RESORT default - scrayPickerUrl() above prefers this
  // device's override, then the shared default set in browse.html.
  PICKER_URL: "https://macnguyen.com/sp-staging-sql/",
  BROWSE_URL: "https://macnguyen.com/scray/browse.html",
  // Supplied by scray-key.js, generated at build time by the workflow from
  // the SCRAY_API_KEY repo secret. Empty here means the build step did not
  // run — every call will 401, which is the correct loud failure.
  API_KEY:  (typeof window.SCRAY_API_KEY === "string" ? window.SCRAY_API_KEY : ""),

  // Distinguishes rows in sync_log and drives conflict messages.
  DEVICE_ID: (() => {
    let d = localStorage.getItem("scray_device_id");
    if (!d) {
      const guess = /iPhone|iPad/.test(navigator.userAgent)
        ? (window.ScrayBridge ? "native-ios" : "safari-ios")
        : "desktop";
      d = `${guess}-${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem("scray_device_id", d);
    }
    return d;
  })(),

  PING_TIMEOUT_MS: 4000,
  PUSH_BATCH_SIZE: 200,
  AUTO_SYNC_ON_RECONNECT: true,   // still prompts — this only controls the prompt firing
};

/**
 * The single definition of a video_key. Must match schema_v2 / the server byte
 * for byte.
 *
 * NFC first: iOS stores filenames decomposed (café = c a f e U+0301) while
 * Graph returns them composed (café = c a f é). Without this the same file
 * produces two different keys and Native never joins to the catalogue.
 */
window.scrayVideoKey = function (filename) {
  return String(filename || "").normalize("NFC").trim().toLowerCase();
};

/**
 * Filename-free fingerprint, so it survives a rename.
 *
 * Bitrate is deliberately excluded: Graph frequently returns null and
 * fetchVideoFacet backfills it afterwards, so it is not reliably present at
 * fingerprint time. Duration is rounded to whole seconds because container
 * remuxes drift by a few milliseconds.
 */
window.scrayFingerprint = function (v) {
  const size = v?.sizeBytes ?? v?.file_size_bytes ?? null;
  if (size == null) return null;              // worthless without the size anchor
  const dur = v?.durationMs ?? v?.duration_ms ?? null;
  const d = dur != null ? Math.round(dur / 1000) : "?";
  return `${size}:${d}:${v?.width ?? "?"}x${v?.height ?? "?"}`;
};

/* =========================================
   DISPLAY NAME MAPPING
   =========================================

   One dictionary, two kinds: 'studio' and 'note'. manage-data.html writes it;
   everything that PRINTS one of those strings reads it through
   scrayMapName(). EDITING surfaces deliberately do not - the bookmark modal
   has to show, and save, the raw text, or a tidy-up would silently rewrite
   the row it was only meant to relabel.

   The same rows also carry ATTRIBUTES - a studio's region and class today -
   which are not display names at all: nothing prints them, the studio cloud
   groups by them. attrsFor() answers by either spelling, so a caller holding a
   mapped name and a caller holding a raw one both find the same row.

   Synchronous by design: it returns the raw string until the dictionary
   lands, so a slow or failed fetch degrades to today's behaviour instead of
   blanking a label. The localStorage copy means that only ever happens on a
   genuinely first run.

   Lives here rather than in a new file so Native needs no change to
   index.html's script list and no bundle rebuild to pick it up.
   ========================================= */
// note -> did a blacklist pattern hit it. Declared ahead of scrayNameMap
// because that adopts its cached copy the moment it is built, and adopt()
// is what empties this.
window.scrayNoteBlacklistCache = window.scrayNoteBlacklistCache || new Map();

window.scrayNameMap = (function () {
  // v2: the cached payload gained attributes, and a v1 blob would leave the
  // studio cloud with no rows until the TTL expired.
  const CACHE_KEY = "scray_name_maps_v2";
  const TTL_MS    = 10 * 60 * 1000;

  // 'censor' joined studio and note in 13.68: the words a suggested filename
  // shortens to a first letter. It is a dictionary like the other two, so it
  // rides along here rather than needing a fetch of its own - scray-clean-name.js
  // reads it through dump().
  let dict     = { studio: {}, note: {}, censor: {} };
  let attrs    = { studio: {}, note: {}, censor: {} };
  let defs     = { studio: [], note: [], censor: [] };
  // raw_key AND the fold key of the mapped spelling both point at the same
  // attribute object. A caller asks by whichever name it happens to be
  // holding - the lists print the mapped one, the database carries the raw
  // one - and neither has to know whether a studio was ever renamed.
  let index    = { studio: {}, note: {}, censor: {} };
  // Note blacklist patterns (browse 13.60): the source strings as saved in
  // manage-data, and the same list compiled once per adopt(). A pattern that
  // will not compile is dropped here rather than thrown on every bookmark.
  let notePatterns = [];
  let noteRegexes  = [];
  // Automatic keywords (browse 13.62). The stopword list comes from
  // api.php with the dictionary; this default only covers a cached copy from
  // before 13.62, and must match scrayNoteKeywordStopwords() there.
  const DEFAULT_KEYWORD_STOPWORDS = ["a", "an", "and", "the", "of", "on", "in", "into", "onto", "with",
    "to", "for", "at", "by", "from", "or", "as", "is", "it", "up", "then", "while", "her", "his", "their"];
  let keywordStopwords = new Set(DEFAULT_KEYWORD_STOPWORDS);
  let keywordsNone = "(none)";
  let loadedAt = 0;
  let inFlight = null;

  // Must stay identical to scrayNameKey() in api.php and nameKey() in
  // manage-data.html, or a saved mapping is never found.
  const key = (s) => String(s == null ? "" : s).normalize("NFC").trim().toLowerCase();

  function reindex() {
    index = { studio: {}, note: {} };
    Object.keys(index).forEach(kind => {
      const table = attrs[kind] || {};
      const names = dict[kind]  || {};
      Object.keys(table).forEach(rk => {
        const a = table[rk];
        if (!a) return;
        index[kind][rk] = a;
        const m = names[rk];
        if (m) index[kind][key(m)] = a;
      });
    });
  }

  // One path for the cached copy and the fetched one, so a shape change can
  // only ever be got wrong in a single place.
  function adopt(payload) {
    const p = payload || {};
    dict  = { studio: (p.maps      && p.maps.studio)      || {}, note: (p.maps      && p.maps.note)      || {},
              censor: (p.maps      && p.maps.censor)      || {},
              // Parent studios' own names (browse 14.5).
              network: (p.maps     && p.maps.network)     || {} };
    attrs = { studio: (p.attrs     && p.attrs.studio)     || {}, note: (p.attrs     && p.attrs.note)     || {},
              censor: (p.attrs     && p.attrs.censor)     || {},
              // Parent notes (browse 13.64): one row per keyword, see scrayKeywordTree.
              keyword: (p.attrs    && p.attrs.keyword)    || {},
              network: (p.attrs    && p.attrs.network)    || {} };
    defs  = { studio: (p.attr_defs && p.attr_defs.studio) || [], note: (p.attr_defs && p.attr_defs.note) || [],
              censor: (p.attr_defs && p.attr_defs.censor) || [] };
    notePatterns = Array.isArray(p.note_patterns) ? p.note_patterns.filter(s => typeof s === "string") : [];
    noteRegexes  = [];
    notePatterns.forEach(src => {
      try { noteRegexes.push(new RegExp(src, "i")); }
      catch (err) { console.warn("[name-map] skipping bad note pattern:", src, err.message); }
    });
    // Answers are cached per note (see matchesNotePattern) and belong to the
    // pattern list they were worked out against.
    if (window.scrayNoteBlacklistCache) window.scrayNoteBlacklistCache.clear();
    // Before browse 13.64 these were note_parent_stopwords / note_parent_none.
    const stopSrc = p.note_keyword_stopwords || p.note_parent_stopwords;
    keywordStopwords = new Set(Array.isArray(stopSrc)
      ? stopSrc.map(w => String(w).toLowerCase()) : DEFAULT_KEYWORD_STOPWORDS);
    const noneSrc = p.note_keywords_none || p.note_parent_none;
    if (typeof noneSrc === "string" && noneSrc) keywordsNone = noneSrc;
    // Parent notes are read from the 'keyword' rows, which may just have changed.
    window.scrayKeywordTreeCache = null;
    if (window.scrayNoteKeywordsExpandedCache) window.scrayNoteKeywordsExpandedCache.clear();
    // Keywords are worked out from the mappings and the overrides, both of
    // which may just have changed.
    if (window.scrayNoteKeywordsCache) window.scrayNoteKeywordsCache.clear();
    reindex();
  }

  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached && cached.maps) { adopt(cached); loadedAt = cached.at || 0; }
  } catch { /* corrupt cache is the same as no cache */ }
  // The v1 blob has no attributes in it and will never be read again.
  try { localStorage.removeItem("scray_name_maps_v1"); } catch {}

  function lookup(kind, raw) {
    const original = String(raw == null ? "" : raw);
    const table = dict[kind];
    // Notes always print in lowercase (picker 13.142 / stg-native 13.141),
    // mapped or not. Here rather than at each call site because every surface
    // that PRINTS a note already comes through here - the tooltip chips, the
    // markers, the NOTE cloud and pills, the Note column, the loading line,
    // the quick notes and their autocomplete. The stored note is untouched;
    // a quick note tapped from the rail does save its lowercase text, which
    // was asked for. Studios keep their case.
    const out = (!table || !original) ? original
      : ((h) => (typeof h === "string" && h !== "") ? h : original)(table[key(original)]);
    return kind === "note" ? out.toLowerCase() : out;
  }

  /**
   * The attributes filed against one name, by either spelling. Always an
   * object, so a caller can read a key straight off it - an unknown name and a
   * name with nothing filled in are the same answer.
   */
  function attrsFor(kind, name) {
    const table = index[kind];
    if (!table) return {};
    return table[key(name)] || {};
  }

  /** [{ key, label }] for one kind, straight from api.php's declaration. */
  function attrDefs(kind) {
    return defs[kind] || [];
  }

  async function refresh(force) {
    if (!force && Date.now() - loadedAt < TTL_MS) return dict;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const url = new URL(window.SCRAY_SYNC.API_BASE);
        url.searchParams.set("action", "name_map_get");
        const res  = await fetch(url.toString(), { headers: { "X-Scray-Key": window.SCRAY_SYNC.API_KEY } });
        const json = await res.json();
        if (!json || !json.ok) throw new Error((json && json.error) || `HTTP ${res.status}`);
        adopt(json);
        loadedAt = Date.now();
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(
            { at: loadedAt, rev: json.rev, maps: dict, attrs: attrs, attr_defs: defs,
              note_patterns: notePatterns,
              note_keyword_stopwords: [...keywordStopwords], note_keywords_none: keywordsNone }));
        } catch {}
      } catch (err) {
        // Keep whatever is cached. A missing dictionary means raw names, which
        // is a worse label, not a broken player.
        console.warn("[name-map] refresh failed, keeping cached copy:", err.message);
      } finally {
        inFlight = null;
      }
      return dict;
    })();
    return inFlight;
  }

  /** True when any blacklist pattern matches this text. Case-insensitive. */
  function matchesNotePattern(text) {
    const s = String(text == null ? "" : text);
    if (!s || !noteRegexes.length) return false;
    return noteRegexes.some(re => re.test(s));
  }

  return { lookup, refresh, key, attrsFor, attrDefs, matchesNotePattern,
           notePatterns: () => notePatterns.slice(),
           keywordStopwords: () => keywordStopwords,
           keywordsNone: () => keywordsNone,
           dump: () => dict, dumpAttrs: () => attrs };
})();

/** kind is 'studio' or 'note'. Unmapped names come back unchanged. */
window.scrayMapName = function (kind, raw) {
  return window.scrayNameMap.lookup(kind, raw);
};

/* ---- blacklisted notes (13.109 / stg-native 13.103) -----------------------
   A note ticked Blacklist in manage-data is dead everywhere: the bookmarks
   carrying it are not drawn, not marked on the progress bar, not counted, and
   the note itself stops being offered as something to filter by.

   It is an ATTRIBUTE rather than a deletion, so nothing is lost - unticking
   the box in manage-data brings every one of those bookmarks back, on every
   device, at the next dictionary refresh.

   Asked by either spelling, like every other attribute lookup: a caller
   holding the raw note from the database and one holding the mapped display
   name both land on the same row. Blacklisting the mapped name therefore
   covers every raw spelling that maps onto it, which is the point of having
   tidied them together in the first place.
--------------------------------------------------------------------------- */
window.scrayNoteBlacklisted = function (raw) {
  const note = String(raw == null ? "" : raw).trim();
  if (!note || !window.scrayNameMap) return false;
  const attrs = window.scrayNameMap.attrsFor("note", note);
  if (attrs && attrs.blacklist) return true;
  // The raw spelling may not itself be a row, while the name it maps TO is.
  const mapped = window.scrayMapName ? window.scrayMapName("note", note) : note;
  if (mapped && mapped !== note) {
    const a2 = window.scrayNameMap.attrsFor("note", mapped);
    if (a2 && a2.blacklist) return true;
  }
  // Patterns (browse 13.60) - "anything containing x" rather than one row at
  // a time. Tested against both spellings, like the tick above, so a pattern
  // written for the tidied name still catches the raw ones mapped onto it.
  // Cached per note: this runs for every bookmark on every draw, and a list of
  // regexes is the one part of it that is not a hash lookup. adopt() clears
  // the cache whenever the pattern list can have changed.
  const cache = window.scrayNoteBlacklistCache;
  if (cache.has(note)) return cache.get(note);
  const hit = !!(window.scrayNameMap.matchesNotePattern &&
    (window.scrayNameMap.matchesNotePattern(note) ||
     (mapped && mapped !== note && window.scrayNameMap.matchesNotePattern(mapped))));
  cache.set(note, hit);
  return hit;
};

/* ---- keywords (browse 13.62 / picker 13.147 / stg-native 13.145) -----
   Notes work like tags now: "neck kiss" files under both "neck" and "kiss".

   By default a note's keywords are the words of its display name (mapped, or
   raw where unmapped): lowercase, a hyphenated or apostrophised word kept as
   one, one-letter words and api.php's stopwords dropped. A keyword list filed
   by hand in manage-data REPLACES that, and "(none)" there means no keywords.

   The tokeniser must match scrayNoteAutoKeywords() in api.php and
   autoKeywords() in manage-data.html.
--------------------------------------------------------------------------- */
window.scrayNoteKeywordsCache = window.scrayNoteKeywordsCache || new Map();

/** "Neck-kiss and POV" -> ["neck-kiss", "pov"]. */
window.scrayNoteAutoKeywords = function (name) {
  const nm = window.scrayNameMap;
  const stop = nm && nm.keywordStopwords ? nm.keywordStopwords() : new Set();
  const words = String(name == null ? "" : name).normalize("NFC").toLowerCase()
    .match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu) || [];
  const out = [];
  words.forEach(w => { if (w.length > 1 && !stop.has(w) && !out.includes(w)) out.push(w); });
  return out;
};

/**
 * A note's keywords, by either spelling: the hand-filed list where there
 * is one, otherwise the automatic words. Always an array (possibly empty).
 * Cached per note; adopt() clears it with every dictionary change.
 */
window.scrayNoteKeywords = function (raw) {
  const note = String(raw == null ? "" : raw).trim();
  if (!note) return [];
  const cache = window.scrayNoteKeywordsCache;
  if (cache.has(note)) return cache.get(note);
  const nm = window.scrayNameMap;
  const mapped = window.scrayMapName ? window.scrayMapName("note", note) : note.toLowerCase();
  // .parent is where a dictionary cached before browse 13.64 still has them.
  const listOf = (a) => (a && (a.keywords || a.parent)) || "";
  let set = nm ? listOf(nm.attrsFor("note", note)) : "";
  if (!set && nm && mapped && mapped !== note) set = listOf(nm.attrsFor("note", mapped));
  let out;
  if (String(set).trim()) {
    const none = (nm && nm.keywordsNone ? nm.keywordsNone() : "(none)").toLowerCase();
    out = [];
    String(set).split("|").forEach(p => {
      const t = p.trim().toLowerCase();
      if (t && t !== none && !out.includes(t)) out.push(t);
    });
  } else {
    out = window.scrayNoteAutoKeywords(mapped);
  }
  cache.set(note, out);
  return out;
};

/* ---- parent notes (browse 13.64 / picker 13.153 / stg-native 13.151) ----
   A keyword ticked Parent in manage-data's PARENT NOTES sheet is a parent
   note. Any other keyword there may name ONE parent note, and then counts as
   that parent wherever the apps filter or count: "cowgirl" under "sex" is found
   by picking "sex", without "sex" ever being typed into a note. The link is
   never written into a note, so changing it moves every old bookmark with it.

   One level only. api.php and manage-data enforce that; this reads it
   defensively anyway (a parent's own parent, or a link to a keyword that is
   not a parent, is ignored).
--------------------------------------------------------------------------- */
window.scrayKeywordTreeCache = null;
function scrayKeywordTree() {
  if (window.scrayKeywordTreeCache) return window.scrayKeywordTreeCache;
  const nm = window.scrayNameMap;
  const table = (nm && typeof nm.dumpAttrs === "function" && nm.dumpAttrs().keyword) || {};
  const parents = new Set();
  const parentOf = new Map();
  const children = new Map();
  Object.keys(table).forEach(k => { if (table[k] && table[k].is_parent) parents.add(k.toLowerCase()); });
  Object.keys(table).forEach(k => {
    const kw = k.toLowerCase();
    const par = String((table[k] && table[k].parent) || "").trim().toLowerCase();
    if (!par || par === kw || parents.has(kw) || !parents.has(par)) return;
    parentOf.set(kw, par);
    if (!children.has(par)) children.set(par, []);
    children.get(par).push(kw);
  });
  children.forEach(list => list.sort());
  return (window.scrayKeywordTreeCache = { parents, parentOf, children });
}
window.scrayKeywordTree = scrayKeywordTree;
const scrayKwKey = (k) => String(k == null ? "" : k).trim().toLowerCase();
/** Is this keyword a parent note? */
window.scrayKeywordIsParent = (k) => scrayKeywordTree().parents.has(scrayKwKey(k));
/** The parent note a keyword counts as, or null. */
window.scrayKeywordParentOf = (k) => scrayKeywordTree().parentOf.get(scrayKwKey(k)) || null;
/** A parent note's child keywords, A-Z (empty for anything else). */
window.scrayKeywordChildren = (k) => (scrayKeywordTree().children.get(scrayKwKey(k)) || []).slice();

window.scrayNoteKeywordsExpandedCache = window.scrayNoteKeywordsExpandedCache || new Map();
/**
 * A note's keywords PLUS the parent notes they count as - what filtering and
 * counting use. scrayNoteKeywords stays the note's own words, which is what
 * the rail offers and what a saved note is built from.
 */
window.scrayNoteKeywordsExpanded = function (raw) {
  const note = String(raw == null ? "" : raw).trim();
  if (!note) return [];
  const cache = window.scrayNoteKeywordsExpandedCache;
  if (cache.has(note)) return cache.get(note);
  const own = window.scrayNoteKeywords(note);
  const out = own.slice();
  own.forEach(k => {
    const par = window.scrayKeywordParentOf(k);
    if (par && !out.includes(par)) out.push(par);
  });
  cache.set(note, out);
  return out;
};

/**
 * A video's bookmarks, minus anything blacklisted.
 *
 * Every surface that DRAWS bookmarks reads them through this. The stored array
 * is never touched: hiding is a display decision taken fresh on each read, so
 * it follows the dictionary rather than needing a rewrite of the data.
 */
window.scrayVisibleBookmarks = function (video) {
  const all = (video && Array.isArray(video.bookmarks)) ? video.bookmarks : [];
  if (!all.length) return all;
  return all.filter(b => !window.scrayNoteBlacklisted(b && b.note));
};

/**
 * Fold a counted list of bookmark notes down to the mapped vocabulary.
 *
 * api.php already does this, so against a current server it is one cheap pass
 * that changes nothing. It stays here for the two cases the server cannot
 * cover: a mapping edited AFTER the list was cached - callers fold on the way
 * OUT, so the next modal open is already correct - and an older api.php still
 * answering with raw names.
 *
 * Takes either the server's [{ note, n }] or a plain string[]. Entries landing
 * on the same display name merge and their counts add, so "most used first"
 * survives the merge instead of inheriting whichever spelling ranked higher.
 *
 * @param {Array} rows
 * @returns {string[]} display names, most used first
 */
window.scrayFoldNotes = function (rows) {
  const totals = new Map();
  (rows || []).forEach(r => {
    const obj = r && typeof r === 'object';
    const raw = String((obj ? r.note : r) || '').trim();
    if (!raw) return;
    // Blacklisted notes leave the vocabulary entirely - not offered as a pill,
    // not a filter you could pick even by accident.
    if (window.scrayNoteBlacklisted && window.scrayNoteBlacklisted(raw)) return;
    const name = window.scrayMapName ? window.scrayMapName('note', raw) : raw;
    if (!name) return;
    // The same fold key the dictionary is stored under, so two spellings that
    // differ only in case or accent form cannot survive as two pills.
    const k   = window.scrayNameMap ? window.scrayNameMap.key(name) : name.toLowerCase();
    const n   = (obj && Number(r.n)) || 1;
    const hit = totals.get(k);
    if (hit) hit.n += n; else totals.set(k, { name, n });
  });
  return Array.from(totals.values())
    .sort((a, b) => (b.n - a.n) || a.name.localeCompare(b.name))
    .map(e => e.name);
};

/* ---- when the dictionary gets re-fetched ----------------------------------
   Three triggers, in descending order of how often they fire:

     boot            - forced, so a cold start is always current.
     scray-sync-done - TTL-guarded, so the frequent quiet drains cost nothing
                       but a comparison. drainQuietly() already dispatches it.
     foreground      - forced, but only after a real gap. This is the one that
                       covers "edited the map on the laptop, picked up the
                       phone", which neither of the other two would catch.

   All of them swallow their own failures: a stale dictionary means raw names,
   which is a worse label, not a broken player.
--------------------------------------------------------------------------- */
(function () {
  // ⚙️ ADJUSTABLE: how old the copy must be before returning to the app is
  //    worth a round trip. Below this, a tab-switch is not evidence of
  //    anything having changed.
  const FOREGROUND_MIN_MS = 60 * 1000;
  let lastLoad = 0;

  const load = (force) => {
    lastLoad = Date.now();
    try { window.scrayNameMap.refresh(force); } catch (err) {
      console.warn("[name-map] refresh threw:", err.message);
    }
  };

  // Deferred a tick rather than called inline: this file is document.write'd
  // from <head>, and start-up is already dense enough without one more
  // synchronous branch in the parse path. scrayBoot's fetch hook is installed
  // at the top of this file, so READY still waits for the request.
  setTimeout(() => load(true), 0);

  window.addEventListener("scray-sync-done", () => load(false));

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastLoad < FOREGROUND_MIN_MS) return;
    load(true);
  });
})();

/* =========================================
   STASH DISPLAY NAMES
   =========================================

   For a video StashDB has matched, the useful name is not the filename - it
   is who made it, who is in it and what it is called. This module holds that
   mapping for the whole catalogue so any list can render it synchronously,
   with no join and no per-row request.

   Same shape as scrayNameMap above, and for the same reasons: localStorage
   first so the very FIRST render after a cold start is already right, and a
   signature sent with the refresh so an unchanged catalogue costs one tiny
   response instead of a few thousand entries.

   Rows arrive as fixed-position arrays, which is what makes holding several
   thousand of them in localStorage reasonable:

     [ studio, "female performers, comma separated", title,
       stash duration in seconds, marker count ]

   Unmatched videos are simply absent. Every reader below returns null for
   them, which is how the old filename rendering stays the fallback.

   Lives here rather than in a new file so neither app's script list changes
   and Native needs no bundle rebuild to pick it up.
   ========================================= */
window.scrayStashNames = (function () {
  // v2 (picker 15.57 / native 15.68): the table carries `as` too - each
  // performer's credited-as names - so a v1 copy is fetched afresh once.
  const CACHE_KEY = "scray_stash_names_v2";
  const TTL_MS    = 10 * 60 * 1000;

  // The v1 copy was never removed, and it is one of the larger things in
  // localStorage - on a full phone it helped push history saves over the
  // quota (native 15.123). Nothing reads it.
  try { localStorage.removeItem("scray_stash_names_v1"); } catch { /* storage unavailable */ }

  let rows     = {};
  let asMap    = {};   // performer name (lower-case) -> names they were credited as
  let sig      = null;
  let loadedAt = 0;
  let inFlight = null;

  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached && cached.rows) {
      rows     = cached.rows;
      asMap    = cached.as || {};
      sig      = cached.sig || null;
      loadedAt = cached.at || 0;
    }
  } catch { /* corrupt cache is the same as no cache */ }

  /**
   * The stored key wins over the filename. Native adopts a fingerprint-matched
   * key that deliberately differs from the local filename, so deriving the key
   * from the name would miss exactly the rows that were hardest to match.
   */
  function keyFor(video) {
    if (!video) return "";
    if (video.videoKey) return video.videoKey;
    if (typeof window.scrayKeyFor === "function") {
      const k = window.scrayKeyFor(video);
      if (k) return k;
    }
    return window.scrayVideoKey(video.filename);
  }

  /**
   * The parts a list needs, already mapped and lower-cased. Returns null when
   * this video has no match, or when the match carries nothing worth showing -
   * a scene row with no studio, no cast and no title is not a better name than
   * the filename, so callers fall back rather than render three separators.
   */
  function parts(video) {
    const k = keyFor(video);
    if (!k) return null;
    return partsOfRow(rows[k]);
  }

  /**
   * The same, for a scene that isn't matched yet (picker 15.76 / native 15.96):
   * a stash_nav search card, laid out the way the server's stash_names row
   * will be once the match lands (scrayStashNameRows) - studio, the women of
   * the cast, title, length, the rest of the cast with their codes, tags. The
   * bulk check names its files from this before handing the match and the
   * rename to the server together. A correction you'd filed against the file
   * (stash_overrides) isn't in a card, so it isn't in this.
   */
  function partsFromScene(c) {
    if (!c) return null;
    const cast = Array.isArray(c.cast) ? c.cast : [];
    const nm = p => String((p && p.name) || "").trim();
    const fem  = cast.filter(p => p && p.gender_short === "F").map(nm).filter(Boolean);
    const rest = cast.filter(p => p && p.gender_short !== "F" && nm(p)).map(p => (p.gender_short || "?") + ":" + nm(p));
    const tags = Array.isArray(c.tags) ? c.tags.map(t => typeof t === "string" ? t : (t && t.name) || "") : [];
    return partsOfRow([c.studio || "", fem.join(", "), c.title || "",
                       Number(c.stash_duration_sec) || null, 0, rest.join(", "), tags.filter(Boolean).join(", "),
                       String(c.release_date || "").trim()]);
  }

  function partsOfRow(r) {
    if (!r) return null;

    // Studio goes through the same display-name dictionary as everywhere else
    // that PRINTS a studio, so a rename in manage-data.html reaches the lists.
    const studio = String(
      window.scrayMapName ? window.scrayMapName("studio", r[0] || "") : (r[0] || "")
    ).trim().toLowerCase();
    const performers = String(r[1] || "").trim().toLowerCase();
    const title      = String(r[2] || "").trim().toLowerCase();

    if (!studio && !performers && !title) return null;

    // [5] arrives as "M:john roe, NB:alex ray" - the cast MINUS the women,
    // each name carrying its StashDB gender code. [6] is the scene's tag list.
    // Both are absent from a row cached before the server started sending
    // them, which is why every reader here survives an empty string rather
    // than assuming a seven-entry array.
    const femaleList = performers
        ? performers.split(",").map(s => s.trim()).filter(Boolean)
        : [];

    const maleList  = [];
    const nbList    = [];   // picker 15.120 / native 15.142: shown with the women
    const otherList = [];
    String(r[5] || "").trim().toLowerCase().split(",").forEach(entry => {
      const bit = entry.trim();
      if (!bit) return;
      // indexOf rather than split(":"): a gender code is never longer than two
      // characters, but a performer name is free text and may carry a colon of
      // its own.
      const at   = bit.indexOf(":");
      const code = at === -1 ? "?" : bit.slice(0, at).trim();
      const name = (at === -1 ? bit : bit.slice(at + 1)).trim();
      if (!name) return;
      if (code === "m" || code === "tm") maleList.push(name);
      else if (code === "nb") nbList.push(name);
      else otherList.push(name);
    });

    const stashTagList = String(r[6] || "").trim().toLowerCase()
        .split(",").map(s => s.trim()).filter(Boolean);

    return {
      studio,
      // Split as well as joined: the list renders one clickable span per
      // performer, and re-splitting a joined string at the call site would
      // put the comma handling in six places instead of one.
      //
      // performerList is what names every row in every list: the women, then
      // the non-binary performers (picker 15.120 / native 15.142; it was
      // female-only before). performerListF stays women only - the filter
      // cloud's Female switch - and the filter cloud's All asks for
      // performerListAll. The rename suggestion (scray-clean-name.js) still
      // reads the women only, so file names are unchanged.
      performerList: femaleList.concat(nbList),
      performerListF: femaleList,
      performerListM: maleList,
      performerListAll: femaleList.concat(nbList, maleList, otherList),
      stashTagList,
      performers: femaleList.concat(nbList).join(", "),
      title,
      durationSec: (typeof r[3] === "number" && r[3] > 0) ? r[3] : null,
      markers: r[4] || 0
    };
  }

  /** Flat text for the search haystack. Empty string when unmatched. */
  function text(video) {
    const p = parts(video);
    if (!p) return "";
    return [p.studio, p.performers, p.title].filter(Boolean).join(" ");
  }

  function has(video) { return parts(video) !== null; }

  async function refresh(force) {
    if (!force && Date.now() - loadedAt < TTL_MS) return rows;
    // A forced refresh that finds one already running waits for it and then
    // asks again (13.165 / 13.164). The running one may have left before the
    // change that prompted this one - a match or a rename just saved - and
    // handing back its answer would keep the old names until the next trigger.
    if (inFlight) return force ? inFlight.then(() => refresh(true)) : inFlight;
    if (typeof window.scrayApiCall !== "function") return rows;

    inFlight = (async () => {
      try {
        // The signature is ALWAYS sent when we have one, force or not. It is
        // derived from the data, so if anything changed the server sends the
        // new table anyway - discarding it on a forced refresh would just
        // re-download several thousand unchanged rows on every cold boot.
        // `force` only bypasses the TTL check above.
        const r = await window.scrayApiCall("stash_names", { params: sig ? { sig } : {} });
        if (!r.unchanged) {
          rows     = r.rows || {};
          asMap    = r.as || {};
          sig      = r.sig || null;
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), sig, rows, as: asMap }));
          } catch { /* over quota - the in-memory copy still works this session */ }
          // Lists already on screen were drawn from the old copy. Repaint them
          // rather than leaving half the catalogue showing filenames until the
          // next filter change.
          if (typeof window.refreshAllLists === "function") {
            try { window.refreshAllLists(); } catch { /* not every page has lists */ }
          }
          console.log(`✅ stash names — ${Object.keys(rows).length} matched video(s)`);
        }
        loadedAt = Date.now();
      } catch (err) {
        // Keep whatever is cached. A missing dictionary means filenames, which
        // is a worse label, not a broken list.
        console.warn("[stash-names] refresh failed, keeping cached copy:", err.message);
      } finally {
        inFlight = null;
      }
      return rows;
    })();
    return inFlight;
  }

  /**
   * A rename moves a video's key, and this table is keyed by it (13.165 /
   * 13.164). Copy the row to the new key straight away so the renamed file
   * keeps its scene name without waiting for the server; the next refresh
   * replaces the whole table with the server's, which has moved the row too.
   * Copied rather than moved: a phone-only rename can leave both names live.
   */
  function rekey(from, to) {
    if (!from || !to || from === to || !rows[from] || rows[to]) return false;
    rows[to] = rows[from];
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ at: loadedAt, sig, rows, as: asMap }));
    } catch { /* in memory is enough for this session */ }
    return true;
  }

  /**
   * The scene's release date as StashDB writes it - YYYY-MM-DD, sometimes only
   * a year or year-month - or "" (native 15.168, for the Date sort). Read from
   * the row directly rather than through parts(): a row with a date but no
   * studio, cast or title is not worth a name, but its date still sorts.
   * The server applies your own correction (stash_overrides) before sending.
   */
  function releaseDate(video) {
    const k = keyFor(video);
    const r = k ? rows[k] : null;
    return (r && typeof r[7] === "string") ? r[7].trim() : "";
  }

  /** The names a performer was credited as (picker 15.57 / native 15.68). */
  function asFor(name) {
    const a = asMap[String(name || "").trim().toLowerCase()];
    return Array.isArray(a) ? a : [];
  }

  return { parts, partsFromScene, text, has, keyFor, refresh, rekey, asFor, releaseDate, dump: () => rows };
})();

/* =========================================
   PINNED QUICK NOTES (native 15.169)
   =========================================
   The keywords you have pinned to the top of the bookmark modal's quick-note
   rail, which overrides their popularity. Kept on the server (browse
   quick_note_pins_get / quick_note_pin_set, app_state 'quick_note_pins') so
   every device and both apps share one list, in the order they were pinned.
   A copy is kept in localStorage so the rail is right the moment the modal
   opens, even offline; the server's list replaces it whenever it answers.
   ========================================= */
window.scrayQuickPins = (function () {
  const CACHE_KEY = "scray_quick_pins_v1";
  let pins = [];
  let inFlight = null;

  const norm = (n) => String(n || "").trim().replace(/\s+/g, " ").toLowerCase();
  const clean = (arr) => {
    const out = [];
    (Array.isArray(arr) ? arr : []).forEach(x => {
      const n = norm(x);
      if (n && !out.includes(n)) out.push(n);
    });
    return out;
  };
  const store = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(pins)); } catch { /* over quota - memory still works */ } };

  try { pins = clean(JSON.parse(localStorage.getItem(CACHE_KEY) || "[]")); } catch { /* corrupt cache is the same as none */ }

  /** The pinned keywords, in the order they were pinned. */
  function list() { return pins.slice(); }
  function has(note) { return pins.includes(norm(note)); }

  /** Ask the server for the list. Resolves true when it differs from what was held. */
  function refresh() {
    if (typeof window.scrayApiCall !== "function") return Promise.resolve(false);
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const r = await window.scrayApiCall("quick_note_pins_get");
        if (!r || !Array.isArray(r.pins)) return false;
        const next = clean(r.pins);
        const changed = JSON.stringify(next) !== JSON.stringify(pins);
        pins = next;
        store();
        return changed;
      } catch (err) {
        // Keep the cached list: a stale order is better than none.
        console.warn("[quick-pins] refresh failed, keeping cached list:", err && err.message);
        return false;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  }

  /**
   * Pin or unpin one keyword. The local list changes at once (before the first
   * await, so a caller can redraw straight after calling) and the server is
   * told one keyword at a time - it does the add or remove under a lock, so two
   * devices pinning together can't drop each other's pin. Resolves true when the
   * server took it; on failure the local list goes back as it was.
   */
  async function set(note, pinned) {
    const n = norm(note);
    if (!n) return false;
    const before = pins.slice();
    if (pinned) { if (!pins.includes(n)) pins.push(n); }
    else pins = pins.filter(x => x !== n);
    store();
    try {
      if (typeof window.scrayApiCall !== "function") throw new Error("no connection to the server");
      const r = await window.scrayApiCall("quick_note_pin_set", { method: "POST", body: { note: n, pinned: !!pinned } });
      if (r && r.ok === false) throw new Error(r.error || "the server refused it");
      if (r && Array.isArray(r.pins)) { pins = clean(r.pins); store(); }
      return true;
    } catch (err) {
      console.warn("[quick-pins] could not save the pin:", err && err.message);
      pins = before;
      store();
      return false;
    }
  }

  return { list, has, refresh, set };
})();

/**
 * WHICH NAME a video gets, decided once for every renderer.
 *
 * Three outcomes, and the whole app agrees on them because they are chosen
 * here rather than in each of the six places that draw a row:
 *
 *   null          unmatched, or matched to a row carrying nothing worth
 *                 printing. The old path / filename rendering, untouched.
 *
 *   "scene"       the row says more than just who made it - there is a cast,
 *                 or a title, or both. The scene names the video and the path
 *                 is dropped:  studio / performers / title [filename]
 *
 *   "studioPath"  a studio and nothing else. That is not a name - it says who
 *                 made it and nothing about WHICH file this is - so the folder
 *                 crumbs stay, with the studio in front:
 *                 studio / path / [filename]
 *
 * The filename is back in both, in square brackets, because a scene name on
 * its own gave no way to tell two files of the same scene apart.
 */
window.scrayStashNamePlan = function (video) {
  const parts = window.scrayStashNames && window.scrayStashNames.parts(video);
  if (!parts) return null;
  const scene = parts.performerList.length > 0 || !!parts.title;
  return { mode: scene ? "scene" : "studioPath", parts };
};

/**
 * ⚙️ ADJUSTABLE: how many leading folders a NAME hides.
 *
 * The top of the tree - "2NGM", "4NGT" - sorts the library, it does not
 * identify a file: every row underneath carries the same crumb, so it spends
 * width on something no two rows disagree about. Dropped from the rendered
 * NAME only. The folder itself is untouched: it is still scanned into tags,
 * still filterable, and the lines that exist to answer "where does this live"
 * - the player's "Loading from", the move and delete confirmations - still
 * print the address in full.
 *
 * Set to 0 to print whole paths again, or 2 to hide two levels.
 */
window.SCRAY_NAME_PATH_SKIP = 1;

/**
 * The crumbs a name should print, with the top levels dropped.
 *
 * Every place a name is drawn goes through here - the list rows, the strip
 * under the player, and the plain-text name used by the overlays and titles -
 * so the three can never disagree about how much of the path is showing.
 */
window.scrayNameCrumbs = function (crumbs) {
  const skip = window.SCRAY_NAME_PATH_SKIP || 0;
  if (!Array.isArray(crumbs)) return [];
  return skip ? crumbs.slice(skip) : crumbs;
};

/**
 * The folder crumbs of a path, as an array.
 *
 * Through scrayResolvePathParts where it exists, so Native's on-device folder
 * arrives in the same grey-bracket shape the lists print - "(camera/)" after
 * the OneDrive crumbs. Picker has no such split and falls back to video.path,
 * where a leading "*" is the legacy device marker and not part of a folder's
 * name.
 */
window.scrayPathCrumbs = function (video) {
  // The top of the tree comes off here rather than in each caller, so the
  // plain-text name and the DOM one are trimmed by the same rule.
  const trim = (crumbs) => (typeof window.scrayNameCrumbs === "function")
      ? window.scrayNameCrumbs(crumbs) : crumbs;
  if (typeof window.scrayResolvePathParts === "function") {
    const parts = window.scrayResolvePathParts(video);
    return [
      ...trim(parts.catalogue),
      ...(parts.device.length ? [`(${parts.device.join("/")}/)`] : [])
    ];
  }
  const raw = (video && video.path) || "";
  const clean = raw.startsWith("*") ? raw.slice(1) : raw;
  return trim(clean.split("/").filter(Boolean));
};

/** The filename as it is printed inside a name: bracketed, or "" if absent. */
window.scrayBracketedFilename = function (video) {
  const f = (video && video.filename) || "";
  return f ? "[" + f + "]" : "";
};

/**
 * The display name as plain text, for the places that cannot take a DOM
 * fragment: the loading overlay's innerHTML, the PIP and mini-player titles,
 * Plyr's own media title, toasts and the in-player list modal.
 *
 * Same parts, same rule and the same " / " separators createClickablePath
 * prints, from the same dictionary - so the strip under the player and the
 * row you clicked to get there can never disagree.
 *
 * "" for an unmatched video, which is every caller's signal to fall straight
 * through to the old path/filename text.
 */
window.scrayStashDisplayName = function (video) {
  const plan = window.scrayStashNamePlan(video);
  if (!plan) return "";
  const p    = plan.parts;
  const file = window.scrayBracketedFilename(video);

  if (plan.mode === "studioPath") {
    // Every section is its own " / " group here, filename included - the
    // studio is standing in for a folder, so the whole line reads as one path.
    return [p.studio, ...window.scrayPathCrumbs(video), file]
        .filter(Boolean).join(" / ");
  }

  const groups = [];
  if (p.studio) groups.push(p.studio);
  if (p.performerList.length) groups.push(p.performerList.join(", "));
  if (p.title) groups.push(p.title);
  // A SPACE before the filename, not a separator: the scene parts are the
  // name, and the bracket is an aside after it.
  return groups.join(" / ") + (file ? (groups.length ? " " : "") + file : "");
};

/**
 * The duration a list should PRINT for this video.
 *
 * StashDB's number describes the scene; ours describes the file, and the file
 * usually carries an intro, a trailer or an encoder's rounding. For a matched
 * video the scene's own runtime is the more honest answer, so it wins.
 * Unmatched videos are unaffected.
 */
window.scrayDisplayDurationMs = function (video) {
  const p = window.scrayStashNames.parts(video);
  if (p && p.durationSec) return p.durationSec * 1000;
  return video ? video.durationMs : null;
};

/**
 * Add one term to the filter and re-run it.
 *
 * Appends rather than replaces, so tapping a studio and then a performer
 * narrows instead of starting over. Terms containing spaces are quoted:
 * parseSearchQuery splits on whitespace, so an unquoted "jane doe" would
 * become two independent AND terms and quietly match the wrong rows.
 *
 * A term already in the box is a no-op - re-tapping the same performer across
 * three rows should not stack three copies of the same word.
 */
window.scrayAddSearchTerm = function (term) {
  const clean = String(term || "").trim();
  if (!clean) return;

  const box = document.getElementById("filenameSearchBox");
  if (!box) return;

  const token   = /\s/.test(clean) ? `"${clean}"` : clean;
  const current = box.value.trim();
  if (current && (current === token || current.includes(token))) return;

  const next = current ? `${current} ${token}` : token;
  box.value = next;

  const clearX = document.getElementById("clearSearchX");
  if (clearX) clearX.style.display = "block";

  const panelBox = document.getElementById("panelSearchBox");
  if (panelBox) {
    panelBox.value = next;
    const panelClearX = document.getElementById("panelSearchClearX");
    if (panelClearX) panelClearX.style.display = "block";
  }

  // Never scroll the page or pop the landscape panel: this is reachable from
  // inside the fullscreen player as well as from a list row.
  window.skipSearchScroll   = true;
  window.skipPanelAutoOpen  = true;
  if (typeof filterDisplayedByFilename === "function") filterDisplayedByFilename();
};

/* ---- when the name table gets re-fetched ---------------------------------
   Deliberately the same three triggers as the display-name dictionary above,
   and deliberately a separate timer: a bulk stash run finishing is exactly
   the case where names change without anything else on the page moving.
--------------------------------------------------------------------------- */
(function () {
  // ⚙️ ADJUSTABLE: how stale the copy must be before returning to the app is
  //    worth a round trip.
  const FOREGROUND_MIN_MS = 60 * 1000;
  let lastLoad = 0;

  const load = (force) => {
    lastLoad = Date.now();
    try { window.scrayStashNames.refresh(force); } catch (err) {
      console.warn("[stash-names] refresh threw:", err.message);
    }
  };

  // Deferred well past boot: this is the largest of the three dictionaries and
  // the lists paint correctly from the localStorage copy without it. Same
  // reasoning as the 2.5s delay on Picker's stash-state fetch.
  setTimeout(() => load(true), 2500);

  window.addEventListener("scray-sync-done", () => load(false));

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastLoad < FOREGROUND_MIN_MS) return;
    load(true);
  });
})();

// =========================================
// UNDO TOAST (picker 13.156 / native 13.154)
// =========================================
// A save confirmation with an Undo button, for bookmark and score saves. The
// same look as the tooltip it replaces - it takes that tooltip's class - but
// it can be tapped. Undo undoes straight away (native 15.94) - it used to ask
// "Undo?" with Yes / No first.
//
// window.scrayUndoToast({ html, onUndo, className, bg, ms })
//   html      - the confirmation, as the plain tooltip would have shown it
//   onUndo    - async; puts things back. Its rejection shows "Undo failed".
//   className - the tooltip class to borrow (bookmark- or score-confirmation-tooltip)
//   ms        - how long it stays up untouched
// A score one also has a ✕ after Undo, to close it early (picker 15.177 / native 15.264).
(function () {
  // ⚙️ How long the undone / failed result stays.
  const RESULT_MS = 1500;

  // ⚙️ native 15.82: bookmark confirmations are drawn a size smaller (Mac asked).
  const COMPACT_BTN = 'padding: 4px 9px; font-size: 0.7rem;';
  const button = (label, filled, compact) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    // margin: 0 overrides the global button margin in style.css.
    b.style.cssText = 'margin: 0; padding: 6px 12px; min-width: 0; width: auto; border-radius: 4px; '
      + 'font: inherit; font-size: 0.8rem; font-weight: bold; line-height: 1.2; cursor: pointer; '
      + (compact ? COMPACT_BTN : '')
      + 'touch-action: manipulation; color: #fff; border: 1px solid rgba(255,255,255,0.8); '
      + `background: ${filled ? 'rgba(255,255,255,0.3)' : 'transparent'};`;
    // Taps on the toast stay on the toast: nothing behind it (a menu's
    // outside-click close, the player's tap-to-toggle) should see them.
    ['touchstart', 'mousedown', 'pointerdown'].forEach(t =>
      b.addEventListener(t, e => e.stopPropagation(), { passive: true }));
    return b;
  };

  // extraActions (native 15.81): [{ label, onClick }] - buttons before Undo (e.g.
  //   Adjust). A tap closes the toast and runs onClick; the save stands.
  // native 15.82: where a toast goes. A bookmark one in FLS goes INTO the
  // rotated FLS box, at the top centre of the picture as you hold the phone
  // sideways (style.css .scray-toast-fls) - so it reads the right way up and
  // sits where the eye already is. Everything else stays on body as before.
  const isBookmarkToast = (cls) => /\bbookmark-confirmation-tooltip\b/.test(cls);
  // native 15.83: score confirmations join them in FLS, and the spot moved to
  // the bottom-right corner of the picture, above the progress bar, with the
  // buttons on a second line so it fits there.
  const isFlsToast = (cls) => /\b(bookmark|score)-confirmation-tooltip\b/.test(cls);
  const flsHost = (cls) => isFlsToast(cls)
      && document.body.classList.contains('manual-rotate-landscape')
      && typeof window.getManualRotationFullscreenElement === 'function'
      && window.getManualRotationFullscreenElement();
  function placeToast(toast, cls) {
    const fls = flsHost(cls);
    if (fls) {
      toast.classList.add('scray-toast-fls');
      // ⚙️ How wide it may get before the message ellipsises.
      toast.style.maxWidth = '220px';
      toast.style.flexDirection = 'column';
      toast.style.alignItems = 'stretch';
      toast.style.gap = '4px';
      // Inside the player now, so a tap on it must not reach the player's own
      // tap/double-tap handlers either.
      ['touchend', 'touchmove'].forEach(t =>
        toast.addEventListener(t, e => e.stopPropagation(), { passive: true }));
      fls.appendChild(toast);
    } else {
      document.body.appendChild(toast);
    }
  }
  function compactToast(toast, cls) {
    // Bookmark ones everywhere; score ones only in FLS, where they share the corner.
    if (!isBookmarkToast(cls) && !flsHost(cls)) return false;
    toast.style.fontSize = '0.62rem';
    toast.style.padding = '4px 9px';
    toast.style.gap = '7px';
    return true;
  }

  // native 15.82: the "Bookmarking..." stage. Shown the moment the save starts,
  // in the same spot; the confirmation (scrayUndoToast) replaces it in place.
  // Returns the element; saveBookmarks may write progress text into it.
  function pendingToast(html, { className = 'bookmark-confirmation-tooltip', bg = '#6c757d' } = {}) {
    document.querySelectorAll('.scray-undo-toast:not([data-undoing])').forEach(t => t.remove());
    const toast = document.createElement('div');
    toast.className = className + ' scray-undo-toast';
    toast.dataset.pending = '1';
    toast.innerHTML = html;
    toast.style.background = bg;
    compactToast(toast, className);
    placeToast(toast, className);
    toast.classList.add('show');   // no fade in: it is the answer to a tap
    // Never stranded: a save that neither confirms nor fails is gone in 15s.
    setTimeout(() => { if (toast.isConnected && toast.dataset.pending) toast.remove(); }, 15000);
    return toast;
  }

  window.scrayUndoToast = function ({ html, onUndo, className = 'bookmark-confirmation-tooltip', bg = '#28a745', ms = 1950, extraActions = [] }) {
    // One at a time: they share a spot on screen, so a second save would sit
    // exactly on top of the first. The newer save's toast wins - unless the
    // older one is mid-undo, which is left to finish.
    // Replacing a "Bookmarking..." in place skips the fade-in, so the
    // confirmation doesn't blink.
    const replacing = !!document.querySelector('.scray-undo-toast[data-pending]');
    document.querySelectorAll('.scray-undo-toast:not([data-undoing])').forEach(t => t.remove());
    const toast = document.createElement('div');
    toast.className = className + ' scray-undo-toast';
    const compact = compactToast.bind(null, toast, className);
    toast.style.background = bg;
    // The confirmation tooltips are pointer-events: none so they never block
    // the player; this one has to take a tap.
    // picker 15.156 / native 15.224: with no onUndo and no extra actions (the delete toast)
    // there is nothing to tap, so it stays see-through like the plain tooltips.
    const tappable = typeof onUndo === 'function' || (extraActions || []).length > 0;
    toast.style.pointerEvents = tappable ? 'auto' : 'none';
    toast.style.display = 'flex';
    toast.style.alignItems = 'center';
    toast.style.gap = '10px';

    // Long filenames: the tooltip is nowrap, so cap it at the screen and
    // let the message ellipsise rather than push Undo off the edge.
    toast.style.maxWidth = 'calc(100vw - 24px)';
    toast.style.boxSizing = 'border-box';
    const small = compact();
    const msg = document.createElement('div');
    msg.style.cssText = 'min-width: 0; overflow: hidden; text-overflow: ellipsis;';
    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; gap: 6px; flex: 0 0 auto;';
    // native 15.83: FLS stacks the buttons under the message, right-aligned.
    if (flsHost(className)) actions.style.justifyContent = 'flex-end';
    toast.append(msg, actions);

    ['touchstart', 'mousedown', 'pointerdown', 'click'].forEach(t =>
      toast.addEventListener(t, e => e.stopPropagation(), { passive: true }));

    let timer = null;
    const hideAfter = (delay) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
      }, delay);
    };

    const showSaved = () => {
      msg.innerHTML = html;
      actions.replaceChildren();
      (extraActions || []).forEach(a => {
        const b = button(a.label, false, small);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          clearTimeout(timer);
          toast.remove();
          try { a.onClick(); } catch (err) { console.error('Toast action failed:', err); }
        });
        actions.append(b);
      });
      if (typeof onUndo !== 'function') return;   // a done message only, no Undo
      const undo = button('Undo', true, small);
      undo.addEventListener('click', (e) => { e.stopPropagation(); doUndo(); });
      actions.append(undo);
      // The score stands; only the message goes.
      if (/\bscore-confirmation-tooltip\b/.test(className)) {
        const x = button('\u2715', false, small);
        x.setAttribute('aria-label', 'Dismiss');
        x.title = 'Dismiss';
        x.addEventListener('click', (e) => { e.stopPropagation(); clearTimeout(timer); toast.remove(); });
        actions.append(x);
      }
    };

    // native 15.94: no "Undo?" / Yes / No step any more - Undo undoes.
    const doUndo = async () => {
      if (toast.dataset.undoing) return;   // a second tap mid-undo
      clearTimeout(timer);
      toast.dataset.undoing = '1';
      msg.textContent = 'Undoing...';
      actions.replaceChildren();
      toast.style.background = '#6c757d';
      try {
        await onUndo();
        msg.textContent = '↩ Undone';
        toast.style.background = '#28a745';
      } catch (err) {
        console.error('Undo failed:', err);
        msg.textContent = '❌ Undo failed';
        toast.style.background = '#dc3545';
      }
      toast.style.pointerEvents = 'none';
      hideAfter(RESULT_MS);
    };

    showSaved();
    placeToast(toast, className);
    if (replacing) toast.classList.add('show');
    else setTimeout(() => toast.classList.add('show'), 10);
    hideAfter(ms);
    return toast;
  };
  window.scrayUndoToast.pending = pendingToast;
})();

// ============================================================================
// ESCAPE WHILE OPEN (native 13.182)
// Pop-ups used to add a document keydown listener for Escape and only take it
// off when Escape was pressed - which a phone never does. So every pop-up
// opened left one behind for the rest of the session, holding the closed
// pop-up and everything it referenced. They register here instead: one
// shared Escape listener, calling a handler only while its element is still
// on the page, and forgetting entries once their element has gone - however
// the pop-up was closed.
// ============================================================================
(function () {
  const entries = [];

  function prune() {
    const now = Date.now();
    for (let i = entries.length - 1; i >= 0; i--) {
      // A pop-up is often registered a moment before it is appended, so only
      // entries that have had time to show and have since gone are dropped.
      if (!entries[i].el.isConnected && now - entries[i].at > 1000) entries.splice(i, 1);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !entries.length) return;
    prune();
    entries.slice().reverse().forEach((entry) => {
      if (!entry.el.isConnected) return;
      try { entry.fn(e); } catch (err) { console.error('[escape] handler failed:', err); }
    });
  });

  window.scrayEscapeWhileOpen = function (el, fn) {
    if (!el || typeof fn !== 'function') return;
    prune();
    entries.push({ el, fn, at: Date.now() });
  };
})();
