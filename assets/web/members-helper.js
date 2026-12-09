/* members-helper.js (native 15.225) - the members helper's bar, on memberarea-x.com and members.teenmegaworld.net in the
 * in-app browser. Run by ScrayMembers.swift in its own content world (the site's scripts can't see it) after
 * members-scrape.js, once a members page has loaded, and only while ⋯ > Members Helper is on.
 *
 *   Scene page:   what the download log knows of it, and Add / 📌 Mark / Forget / the size / ⬇.
 *                 ⬇ on TeenMegaWorld downloads it on this phone (its links carry this phone's IP) under the log's name;
 *                 on 1passforallsites it's queued for the Storage Box server (☁), as download-log.php's server download.
 *   Other pages:  Add all / Forget all for the scene links on the page.
 *   Any page:     Read missing - fills in this site's log rows that have no details yet (native 15.226), by fetching each
 *                 scene page in the background (signed in, as this page is) and reading it as the scene bar does.
 *                 Add all reads the scenes it adds the same way.
 *
 * StashDB (native 15.232): a scene is checked on StashDB the moment it's added or read here (dl_log stash_check, the
 *                 same check download-log.php runs), one at a time; the scene bar shows how it went.
 * Talks to api.php's dl_log through the app (the phone's own signed-in key) - never directly.
 * Changes here ship with Settings > Reload now; ScrayMembers.swift is the only part in the IPA. */
(function () {
  'use strict';
  if (window.__scrayMembers && window.__scrayMembers.alive) return;

  var H = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.scrayMembers;
  if (!H) return;
  var br = function (op, args) { var m = { op: op }; for (var k in (args || {})) m[k] = args[k]; return H.postMessage(m); };
  var api = function (op, args) { var b = { op: op }; for (var k in (args || {})) b[k] = args[k]; return br('api', { action: 'dl_log', body: b }); };
  var err = function (e) { return String((e && e.message) || e || 'failed'); };

  var BIG_MB = 1500;
  var NETS = { '1pass': '1pass', tmw: 'TeenMegaWorld' };
  var here = location.href;
  var net = scrayDlNet(here), sceneUrl = scrayDlIsScene(here) ? scrayDlSceneUrl(here) : '';

  // ---- the bar ----
  var host = document.createElement('div');
  host.id = 'scray-members';
  host.style.cssText = 'all:initial;position:fixed;left:0;right:0;bottom:0;z-index:2147483646';
  var root = host.attachShadow({ mode: 'closed' });
  root.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '.b{font:13px/1.35 -apple-system,system-ui,sans-serif;color:#eee;background:rgba(20,20,24,.96);border-top:1px solid #444;' +
    'padding:8px 10px calc(8px + env(safe-area-inset-bottom));box-shadow:0 -4px 18px rgba(0,0,0,.35)}' +
    '.t{display:flex;gap:8px;align-items:center}.t b{color:#e0457b;font-weight:700}' +
    '.n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.p{font-size:11.5px;padding:1px 7px;border-radius:9px;border:1px solid #666;white-space:nowrap}' +
    '.p.ok{border-color:#3a9;color:#6dc}.p.w{border-color:#c90;color:#fc6}.p.x{border-color:#a44;color:#f88}' +
    '.r{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px;align-items:center}' +
    'button,select{font:inherit;color:#eee;background:#2a2a30;border:1px solid #555;border-radius:8px;padding:6px 10px}' +
    'button.go{background:#e0457b;border-color:#e0457b;color:#fff;font-weight:600}' +
    'button:disabled{opacity:.45}select.big{border-color:#e55;color:#f99}' +
    '.m{margin-top:6px;font-size:12px;color:#bbb}.m.bad{color:#f88}.m.good{color:#6dc}' +
    '.min .r,.min .m{display:none}' +
    '</style><div class="b"><div class="t"><b>Scray</b><span class="n"></span><span class="p sd" hidden></span><span class="p"></span>' +
    '<button data-a="min" title="Smaller">–</button></div><div class="r"></div><div class="m"></div></div>';
  var B = root.querySelector('.b'), N = root.querySelector('.n'), P = root.querySelector('.p:not(.sd)'), SD = root.querySelector('.p.sd'),
      R = root.querySelector('.r'), M = root.querySelector('.m');
  document.documentElement.appendChild(host);

  var say = function (t, k) { M.textContent = t || ''; M.className = 'm' + (k ? ' ' + k : ''); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ---- the log ----
  var ITEMS = [], busy = false;
  var byUrl = function (u) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].url === u) return ITEMS[i]; return null; };
  var put = function (it) { if (!it) return; for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === it.id) { ITEMS[i] = it; return; } ITEMS.push(it); };
  var load = function () { return api('list').then(function (j) { ITEMS = j.items || []; }); };
  var upd = function (url, set, create) { return api('update', { url: url, set: set, create: create ? 1 : 0 }).then(function (j) { put(j.item); return j.item; }); };

  var stateOf = function (it) {
    if (!it) return ['Not in the log', ''];
    if (it.forgotten_at) return ['Forgotten', 'x'];
    if (it.uploaded_at) return ['⬆ Uploaded', 'ok'];
    if (it.lib) return ['In library', 'ok'];
    if (it.srv_state && it.srv_state !== 'cancelled') return ['☁ ' + it.srv_state, it.srv_state === 'failed' || it.srv_state === 'expired' ? 'x' : 'w'];
    if (it.dl_state === 'done') return ['⬇ Downloaded', 'ok'];
    if (it.dl_state === 'downloading' || it.dl_state === 'queued') return ['⬇ ' + it.dl_state, 'w'];
    if (it.dl_state === 'failed') return ['⬇ failed', 'x'];
    if (it.marked_at) return ['📌 Marked', 'w'];
    return ['In the log', ''];
  };

  // ---- a scene ----
  var S = null, FMT = '';
  var slug = function (x) { return String(x || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); };
  var fmtOf = function (f) { for (var i = 0; i < (S.formats || []).length; i++) if (S.formats[i].fmt === f) return S.formats[i]; return null; };
  /* as download-log.php's dlName (browse 15.445): site-performers-title-resolution */
  var dlName = function (f) {
    if (!S.title) return '';
    var h = f && (f.h || SCRAY_DL_HEIGHTS[f.fmt]) || 0, res = h ? h + 'p' : slug(f && f.fmt);
    var head = [slug(S.site), (S.performers || []).map(slug).filter(Boolean).join('_and_')].filter(Boolean).join('-');
    var t = slug(S.title), room = 150 - head.length - res.length - 2;
    if (t.length > room) t = t.slice(0, Math.max(20, room)).replace(/_+$/, '');
    return [head, t, res].filter(Boolean).join('-');
  };
  var gb = function (mb) { return mb >= 1000 ? (mb / 1000).toFixed(mb >= 10000 ? 0 : 1) + ' GB' : mb + ' MB'; };
  var boxDir = function () { return NETS[net] + (S.site ? '/' + S.site : ''); };

  var details = function () {
    return { title: S.title || '', site: S.site || '', performers: S.performers || [], perf_links: S.perfLinks || {},
             formats: (S.formats || []).map(function (f) { return { fmt: f.fmt, label: f.label, res: f.res, h: f.h, mb: f.mb }; }),
             cover: S.cover || '', photos: S.photos || 0, scraped_at: true,
             tags: Array.isArray(S.tags) ? S.tags : [] };   // native 15.232: the scene bar's Add sends the tags too
  };
  var ensure = function () {   // on the log, with what this page says
    var it = byUrl(sceneUrl);
    return (it ? Promise.resolve(it) : api('add', { urls: [sceneUrl] }).then(function (j) { ITEMS = j.items || ITEMS; }))
      .then(function () { return upd(sceneUrl, details()); })
      .then(function (it2) { stashLater(it2); return it2; });   // native 15.232
  };

  // ---- native 15.232: StashDB, checked on the server as soon as a scene is added or read (dl_log stash_check) ----
  var SQ = [], SRUN = false, SCHK = {};   // SCHK: scene url -> being checked
  var byId = function (id) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i]; return null; };
  var stashDue = function (it) { return !!(it && it.title && !it.stash_id && !it.stash_checked_at && it.stash_method !== 'manual' && !it.forgotten_at); };
  var stashLater = function (it) {
    if (!stashDue(it) || SCHK[it.url] || SQ.some(function (x) { return x.id === it.id; })) return;
    SQ.push(it);
    if (it.url === sceneUrl) paint();
    if (!SRUN) stashNext();
  };
  var stashNext = function () {
    var it = SQ.shift();
    if (!it) { SRUN = false; return; }
    SRUN = true;
    it = byId(it.id) || it;
    if (!stashDue(it)) { stashNext(); return; }   // forgotten, or checked, meanwhile
    SCHK[it.url] = 1;
    if (it.url === sceneUrl) paint();
    api('stash_check', { id: it.id }).then(function (j) { put(j.item); }, function (e) {
      // the app gives up after a minute; the server carries on and saves it (a studio's first listing can take that long)
      if (it.url === sceneUrl) say(/timed out|time out/i.test(err(e)) ? 'StashDB is taking a while - the download log will show it when it\'s done' : 'StashDB check: ' + err(e), 'bad');
    }).then(function () { delete SCHK[it.url]; if (it.url === sceneUrl) paint(); stashNext(); });
  };
  var paintStash = function (it) {
    var t = '', k = '', tip = '';
    if (SCHK[sceneUrl] || SQ.some(function (x) { return x.url === sceneUrl; })) { t = 'StashDB…'; k = 'w'; }
    else if (it && it.stash_id) { t = '✓ StashDB'; k = 'ok'; tip = (it.stash_title || '') + (it.stash_studio ? ' · ' + it.stash_studio : ''); }
    else if (it && it.stash_method === 'manual') { t = 'StashDB: by hand'; }
    else if (it && it.stash_method === 'none') { t = 'Not on StashDB'; k = 'x'; tip = it.stash_note || ''; }
    SD.hidden = !t; SD.textContent = t; SD.className = 'p sd' + (k ? ' ' + k : ''); SD.title = tip;
  };

  var paintScene = function () {
    var it = byUrl(sceneUrl), st = stateOf(it);
    N.textContent = (S.title || 'This scene') + (S.site ? ' · ' + S.site : '') + ((S.performers || []).length ? ' · ' + S.performers.join(', ') : '');
    P.textContent = st[0]; P.className = 'p' + (st[1] ? ' ' + st[1] : '');
    paintStash(it);   // native 15.232
    var fs = S.formats || [];
    if (!FMT) { var pk = scrayDlPickFormat(fs, (it && it.dl_fmt) || 'under15'); FMT = pk ? pk.fmt : ''; }
    var f = fmtOf(FMT), big = f && f.mb > BIG_MB;
    R.innerHTML =
      (it ? '' : '<button data-a="add">+ Add</button>') +
      (it && !it.forgotten_at && !it.marked_at && !it.dl_state ? '<button data-a="mark">📌 Mark</button>' : '') +
      (it && it.forgotten_at ? '<button data-a="unforget">Remember</button>' : '<button data-a="forget">🚫 Forget</button>') +
      (fs.length ? '<select data-a="fmt" class="' + (big ? 'big' : '') + '">' + fs.map(function (x) {
        return '<option value="' + esc(x.fmt) + '"' + (x.fmt === FMT ? ' selected' : '') + '>' + (x.mb > BIG_MB ? '⚠ ' : '') + esc(x.label || x.fmt) + (x.mb ? ' · ' + gb(x.mb) : '') + '</option>';
      }).join('') + '</select>' : '') +
      (fs.length ? '<button class="go" data-a="dl">' + (net === 'tmw' ? '⬇ To this phone' : '☁ To the Storage Box') + '</button>' : '') +
      extras();
  };

  var download = function () {
    var f = fmtOf(FMT);
    if (!f) { say('No size to download', 'bad'); return Promise.resolve(); }
    if (f.mb > BIG_MB && !confirm(S.title + ' is ' + gb(f.mb) + ' at ' + (f.label || f.fmt) + ' - over 1.5 GB. Download it anyway?')) return Promise.resolve();
    var name = dlName(f);
    return ensure().then(function (it) {
      if (net === 'tmw') {
        if (!f.url) throw new Error('no file link for that size on the page');
        return br('download', { url: f.url, name: name, scene: sceneUrl }).then(function (r) {
          if (r && r.already) { say('Already downloading'); return; }
          return upd(sceneUrl, { dl_state: 'downloading', dl_fmt: f.fmt, dl_error: '' }).then(function () {
            say('⬇ Downloading to this phone as ' + name + ' - it carries on while the browser is open', 'good'); watch();
          });
        });
      }
      // 1passforallsites: the signed file address, for the server to fetch
      var id = (sceneUrl.match(/\/scene\/(\d+)/) || [])[1];
      if (!id) throw new Error('not a 1passforallsites scene');
      say('☁ Finding the file link…');
      return br('resolve', { url: 'https://memberarea-x.com/download/scene/' + id + '/format/' + f.fmt }).then(function (r) {
        if (!r || !r.redirected) throw new Error('its link is served by the members site itself, so the server can\'t use it');
        var ext = ((String(r.finalUrl).split('?')[0].match(/\.[a-z0-9]{2,4}$/i) || ['.mp4'])[0]).toLowerCase();
        return api('srv_queue', { id: it.id, url: r.finalUrl, size: r.length || 0, name: (name || 'scene') + ext, fmt: f.fmt, dest: boxDir() });
      }).then(function (j) { if (j && j.item) put(j.item); say('☁ Queued for the Storage Box → /' + boxDir() + ' - the Converter page shows its progress', 'good'); });
    });
  };

  // ---- this phone's downloads: noted on the log as they finish ----
  var watching = 0;
  var watch = function () {
    if (watching) return;
    watching = setInterval(function () {
      br('status').then(function (list) {
        var active = false;
        (list || []).forEach(function (j) {
          if (j.state === 'starting' || j.state === 'downloading') { active = true; if (j.scene === sceneUrl && j.total) say('⬇ ' + Math.round(100 * (j.received || 0) / j.total) + '% of ' + gb(Math.round(j.total / 1e6))); return; }
          var it = byUrl(j.scene);
          if (!it) return;
          if (j.state === 'done' && it.dl_state !== 'done') {
            upd(j.scene, { dl_state: 'done', downloaded_at: true, file_name: j.file || '', dl_error: '' }).then(function () {
              if (j.scene === sceneUrl) { say('✓ Saved ' + (j.file || '') + ' on this phone. Upload it from Scray (⋯ › Upload) to /' + boxDir() + '.', 'good'); paint(); }
            });
          } else if (j.state === 'failed' && it.dl_state !== 'failed') {
            upd(j.scene, { dl_state: 'failed', dl_error: j.error || 'failed' }).then(function () { if (j.scene === sceneUrl) { say('⬇ Failed: ' + (j.error || ''), 'bad'); paint(); } });
          }
        });
        if (!active) { clearInterval(watching); watching = 0; }
      }, function () { clearInterval(watching); watching = 0; });
    }, 2500);
  };

  // ---- reading scene pages in the background (native 15.226) - as the extension's 'scrape', and download-log.php's ----
  var READING = null;   // { stop: bool }
  var readOne = function (url) {
    return fetch(url, { credentials: 'include', cache: 'no-store' }).then(function (r) {
      if (/\/login/i.test(new URL(r.url).pathname)) throw new Error('signed out of ' + location.hostname + ' - sign in again');
      if (!r.ok) throw new Error('the scene page answered HTTP ' + r.status);
      return r.text().then(function (html) { return { html: html, url: r.url }; });
    }).then(function (pg) {
      var R = scrayDlScrape(new DOMParser().parseFromString(pg.html, 'text/html'), {}, pg.url);
      if (R.signedOut) throw new Error('signed out of ' + location.hostname + ' - sign in again');
      var set = { scraped_at: true, scrape_error: '' }, miss = [];
      if (R.title) set.title = R.title; else miss.push('title');
      if (R.site) set.site = R.site; else miss.push('site');
      if (R.performers && R.performers.length) set.performers = R.performers; else miss.push('performers');
      if (R.perfLinks) set.perf_links = R.perfLinks;
      if (Array.isArray(R.tags)) set.tags = R.tags;   // native 15.231: the scene's tags (members-scrape.js 1.23)
      if (R.formats && R.formats.length) set.formats = R.formats.map(function (f) { return { fmt: f.fmt, label: f.label, res: f.res, h: f.h, mb: f.mb }; });
      if (R.cover) set.cover = R.cover;
      if (R.photos) set.photos = R.photos;
      if (miss.length) set.scrape_error = 'not found on the page (read on the phone): ' + miss.join(', ');
      return upd(url, set);
    }, function (e) {
      if (/signed out/.test(err(e))) throw e;
      return upd(url, { scrape_error: err(e) });
    });
  };
  /** Reads each, 2 at a time; the bar shows how far it's got and offers Stop. */
  var readMany = function (urls, what) {
    if (!urls.length) return Promise.resolve({ ok: 0, bad: 0 });
    var st = READING = { stop: false }, i = 0, done = 0, ok = 0, bad = 0, signedOut = null;
    paint();
    var show = function () { say('Reading ' + (what || 'scenes') + ': ' + done + ' of ' + urls.length + (bad ? ' (' + bad + ' couldn\'t be read)' : '') + '…'); };
    show();
    var worker = function () {
      if (st.stop || signedOut || i >= urls.length) return Promise.resolve();
      var u = urls[i++];
      return readOne(u).then(function (it) { done++; if (it && it.title && !it.scrape_error) { ok++; stashLater(it); } else bad++; show(); },
                             function (e) { done++; bad++; if (/signed out/.test(err(e))) signedOut = e; show(); })
        .then(worker);
    };
    return Promise.all([worker(), worker()]).then(function () {
      READING = null;
      if (signedOut) throw signedOut;
      say((st.stop ? 'Stopped - read ' : 'Read ') + ok + ' of ' + urls.length + (bad ? ' · ' + bad + ' couldn\'t be read (their rows say why)' : ''), bad ? 'bad' : 'good');
      return { ok: ok, bad: bad };
    }, function (e) { READING = null; throw e; });
  };
  /** This site's log rows with no details yet (not forgotten). */
  var missing = function () {
    return ITEMS.filter(function (x) { return !x.title && !x.forgotten_at && scrayDlNet(x.url) === net; }).map(function (x) { return x.url; });
  };
  var extras = function () {   // on every page: Read missing, or Stop while reading
    if (READING) return '<button data-a="stop">■ Stop reading</button>';
    var n = missing().filter(function (u) { return u !== sceneUrl; }).length;
    return n ? '<button data-a="readmissing" title="Fill in this site\'s scenes on the log that have no details yet">Read missing (' + n + ')</button>' : '';
  };

  // ---- other pages: the scene links on them ----
  var links = function () {
    var seen = {}, out = [];
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) {
      var u = scrayDlIsScene(a.href) ? scrayDlSceneUrl(a.href) : '';
      if (u && !seen[u]) { seen[u] = 1; out.push(u); }
    });
    return out;
  };
  var paintList = function () {
    var ls = links(), inLog = ls.filter(function (u) { return !!byUrl(u); }).length;
    N.textContent = ls.length ? ls.length + ' scene' + (ls.length === 1 ? '' : 's') + ' on this page' : 'No scenes on this page';
    P.textContent = inLog + ' in the log'; P.className = 'p'; SD.hidden = true;
    R.innerHTML = (ls.length ? '<button data-a="addall"' + (inLog === ls.length || READING ? ' disabled' : '') + '>+ Add all</button><button data-a="forgetall">🚫 Forget all</button>' : '') + extras();
  };

  var paint = function () { if (S) paintScene(); else paintList(); };

  var act = function (a, el) {
    if (a === 'stop') { if (READING) { READING.stop = true; say('Stopping after the ones being read…'); } return; }
    if (busy && a !== 'min') return;
    if (a === 'min') { B.classList.toggle('min'); el.textContent = B.classList.contains('min') ? '+' : '–'; return; }
    if (a === 'fmt') { FMT = el.value; paint(); return; }
    busy = true; say('…');
    var p;
    if (a === 'add') p = ensure().then(function () { say('✓ Added to the download log', 'good'); });
    else if (a === 'mark') p = ensure().then(function () { return upd(sceneUrl, { marked_at: true }); }).then(function () { say('📌 Marked to download', 'good'); });
    else if (a === 'forget') p = ensure().then(function () { return upd(sceneUrl, { forgotten_at: true, marked_at: null }); }).then(function () { say('Forgotten - hidden in the log from now on'); });
    else if (a === 'unforget') p = upd(sceneUrl, { forgotten_at: null }).then(function () { say('Back in the log', 'good'); });
    else if (a === 'dl') p = download();
    else if (a === 'addall') p = api('add', { urls: links().slice(0, 500) }).then(function (j) {
      ITEMS = j.items || ITEMS;
      var added = j.added || [], msg = '✓ Added ' + added.length + (j.skipped ? ' (' + j.skipped + ' already in the log)' : '');
      say(msg, 'good');
      var toRead = added.filter(function (u) { var it = byUrl(u); return it && !it.title; });   // native 15.226: and read them
      busy = false;
      return readMany(toRead, 'the ' + toRead.length + ' added').then(function (r) { if (toRead.length) say(msg + ' · read ' + r.ok + (r.bad ? ', ' + r.bad + ' couldn\'t be read' : ''), r.bad ? 'bad' : 'good'); });
    });
    else if (a === 'readmissing') { busy = false; p = readMany(missing().filter(function (u) { return u !== sceneUrl; }), 'scenes with no details'); }
    else if (a === 'forgetall') {
      var ls = links();
      if (!confirm('Forget all ' + ls.length + ' scenes on this page?')) { busy = false; say(''); return; }
      p = api('add', { urls: ls.slice(0, 500) }).then(function (j) { ITEMS = j.items || ITEMS; })
        .then(function () { return ls.reduce(function (q, u) { return q.then(function () { var it = byUrl(u); return it && it.forgotten_at ? null : upd(u, { forgotten_at: true, marked_at: null }); }); }, Promise.resolve()); })
        .then(function () { say('Forgot ' + ls.length, 'good'); });
    }
    (p || Promise.resolve()).then(function () { busy = false; paint(); }, function (e) { busy = false; say(err(e), 'bad'); paint(); });
  };
  root.addEventListener('click', function (e) { var b = e.target.closest('button[data-a]'); if (b && !b.disabled) act(b.dataset.a, b); });
  root.addEventListener('change', function (e) { var s = e.target.closest('select[data-a]'); if (s) act(s.dataset.a, s); });

  window.__scrayMembers = { alive: true, off: function () { host.remove(); clearInterval(watching); window.__scrayMembers = null; } };

  // ---- start ----
  N.textContent = 'Members helper…';
  br('hello').then(function (h) {
    if (sceneUrl) {
      S = scrayDlScrape(document, {}, here);
      if (!S.title) say('Couldn\'t read this scene\'s title yet - the page may still be drawing', 'bad');
      if (net === 'tmw' && h && !h.folder) say('Choose where downloads go first: ⋯ › Save Downloads To', 'bad');
    }
    return load();
  }).then(function () { paint(); watch(); }, function (e) { say(err(e), 'bad'); N.textContent = 'Members helper'; });
})();
