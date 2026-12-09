/* members-logbridge.js (native 15.227) - the members helper standing in for the Chrome extension on download-log.php, in the
 * in-app browser. Run by ScrayMembers.swift in its own content world (after members-scrape.js) once the log page has loaded,
 * and only while ⋯ > Members Helper is on and the page is on the api.php host.
 *
 * It answers the page's requests the way the extension's bridge.js does (window messages, scrayDl req / res) and sets
 * data-scray-dl, then tells the page with a scray-dl-ready event (browse 15.452 waits for it). What it does with them:
 *   scrape        the scene page, fetched by the app with the browser's members sign-in, read with scrayDlScrape
 *   download      queued here, so many at a time (dlLimit); each scene page read for its size's link, which the app downloads
 *                 to this phone's download folder under the log's name; queued / downloading / done / failed and the file's
 *                 oshash come back through pull, as the extension's events do
 *   dlCancel      drops a queued one, stops a running one
 *   directLink    where a 1pass size's link leads (for the Storage Box server download)
 *   photos        TeenMegaWorld's photo pages, 1pass's photo page list
 *   deleteFile    a file this helper downloaded, from the download folder
 *   upload / uploadStatus / uploadForget   (native 15.229) 📱 This phone, then ⬆ to Hetzner: the page gets the upload URL
 *                 from upload_session, the app sends the file up with its own phone uploader, the page catalogues it
 *   known / libIndex / fgtPerf / ack / selectors   what the extension keeps for its badges: nothing to keep here
 * Not here: a TeenMegaWorld photos zip (photo), and ⬇ Here, then ⬆ (the Storage Box upload is by hand on the phone). */
(function () {
  'use strict';
  if (window.__scrayMembers && window.__scrayMembers.alive) return;
  var H = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.scrayMembers;
  if (!H) return;
  var VERSION = '1.23';   // what the page's extAtLeast checks are measured against: this does what extension 1.23 does (native 15.232: tags)
  var br = function (op, args) { var m = { op: op }; for (var k in (args || {})) m[k] = args[k]; return H.postMessage(m); };
  var err = function (e) { return String((e && e.message) || e || 'failed'); };
  var LSK = 'scrayPhoneDl';   // the page's own origin: the limit and which finished downloads it was told about
  var ls = function () { try { return JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch (e) { return {}; } };
  var lsSet = function (o) { try { localStorage.setItem(LSK, JSON.stringify(o)); } catch (e) {} };

  // ---- events, pulled by the page ----
  var EV = [], EID = 0;
  var push = function (e) { e.eid = 'p' + Date.now().toString(36) + '-' + (++EID); EV.push(e); };

  // ---- members pages, through the app ----
  var fetchPage = function (url) {
    return br('fetch', { url: url }).then(function (r) {
      if (/\/login/i.test(new URL(r.finalUrl).pathname)) throw new Error('not signed in to ' + new URL(url).hostname + ' in the in-app browser - sign in there');
      if (r.status >= 400) throw new Error('the page answered HTTP ' + r.status);
      return { html: r.html || '', finalUrl: r.finalUrl };
    });
  };
  var read = function (url) {
    return fetchPage(url).then(function (pg) {
      var r = scrayDlScrape(new DOMParser().parseFromString(pg.html, 'text/html'), {}, pg.finalUrl);
      if (r.signedOut) throw new Error('not signed in to ' + new URL(url).hostname + ' in the in-app browser - sign in there');
      return r;
    });
  };

  // ---- downloads ----
  var st = ls(), LIMIT = Math.max(1, Math.min(6, +st.limit || 2));
  var Q = [], ACTIVE = {};   // scene url -> { item, file (the size's link) }
  var activeN = function () { return Object.keys(ACTIVE).length; };
  var pump = function () {
    while (activeN() < LIMIT && Q.length) start(Q.shift());
  };
  var start = function (it) {
    var a = ACTIVE[it.url] = { item: it, file: '' };
    read(it.url).then(function (r) {
      if (!r.title && !(r.formats || []).length) throw new Error('couldn\'t read the scene page');
      var fs = r.formats || [], f = null;
      for (var i = 0; i < fs.length; i++) if (it.fmt && fs[i].fmt === it.fmt) f = fs[i];
      f = f || scrayDlPickFormat(fs, it.pref || 'biggest', it.pref2 || '');
      if (!f) throw new Error('the scene page has no sizes to download');
      var link = f.url, sid = (it.url.match(/^https:\/\/memberarea-x\.com\/scene\/(\d+)$/) || [])[1];
      if (!link && sid) link = 'https://memberarea-x.com/download/scene/' + sid + '/format/' + f.fmt;   // 1pass: its Download link
      if (!link) throw new Error('no link for ' + (f.label || f.fmt) + ' on the scene page');
      if (!ACTIVE[it.url]) return;   // cancelled meanwhile
      a.file = link; a.fmt = f.fmt;
      return br('download', { url: link, name: it.name || '', scene: it.url }).then(function () {
        push({ type: 'dl', url: it.url, state: 'downloading', fmt: f.fmt });
        watch();
      });
    }).catch(function (e) {
      delete ACTIVE[it.url];
      push({ type: 'dl', url: it.url, state: 'failed', error: err(e) });
      pump();
    });
  };
  var watching = 0;
  var watch = function () {
    if (watching) return;
    watching = setInterval(function () {
      br('status').then(function (list) {
        var told = ls(); told.done = told.done || {};
        (list || []).forEach(function (j) {
          var a = ACTIVE[j.scene];
          var same = function (x, y) { try { return new URL(x).href === new URL(y).href; } catch (e) { return x === y; } };
          if (!a || !a.file || !same(a.file, j.url)) return;
          if (j.state === 'done') {
            delete ACTIVE[j.scene];
            push({ type: 'dl', url: j.scene, state: 'done', file: j.file || '', size: j.size || 0, fmt: a.fmt });
            if (j.oshash) push({ type: 'hash', url: j.scene, oshash: j.oshash, size: j.size || 0 });
            else push({ type: 'hash', url: j.scene, error: 'couldn\'t read the file on the phone to fingerprint it' });
            told.done[j.url] = Date.now();
          } else if (j.state === 'failed') {
            delete ACTIVE[j.scene];
            push({ type: 'dl', url: j.scene, state: 'failed', error: j.error || 'failed' });
            told.done[j.url] = Date.now();
          } else if (j.state === 'cancelled') {
            delete ACTIVE[j.scene];
          }
        });
        lsSet(told);
        pump();
        if (!activeN() && !Q.length) { clearInterval(watching); watching = 0; }
      }, function () {});
    }, 2000);
  };

  // ---- 1pass's photo page / TeenMegaWorld's photo pages (as extension 1.20.1) ----
  var photos = function (scene) {
    scene = scrayDlSceneUrl(scene);
    if (scrayDlNet(scene) === 'tmw') return tmwHighres(scene).then(function (hr) {
      if (hr && hr.photos.length) return hr;
      throw new Error('it has no photo pages (a TeenMegaWorld photos zip can only be read in Chrome with the extension)');
    });
    var id = (scene.match(/\/scene\/(\d+)$/) || [])[1];
    if (!id) return Promise.reject(new Error('not a members scene'));
    var page = 'https://memberarea-x.com/scene/' + id + '/photos';
    return fetchPage(page).then(function (pg) {
      var h = pg.html, i = h.indexOf('const small_thumbs = [');
      if (i < 0) throw new Error('the scene\'s photo page has no photos list');
      var blk = h.slice(i, h.indexOf('];', i)), out = [], re = /\{[^{}]*?url:\s*"([^"]+)"[^{}]*?thumbnail:\s*"([^"]+)"[^{}]*?\}/g, m;
      while ((m = re.exec(blk))) out.push({ full: m[1].replace(/\\\//g, '/'), thumb: m[2].replace(/\\\//g, '/') });
      return { photos: out, page: page };
    });
  };
  var tmwHighres = function (scene) {
    var url = scene.replace(/_vids\.html(?:[?#].*)?$/i, '_highres.html');
    if (url === scene) return Promise.resolve(null);
    return br('fetch', { url: url }).then(function (r) {
      if (/\/login/i.test(new URL(r.finalUrl).pathname)) throw new Error('not signed in to ' + new URL(url).hostname + ' in the in-app browser');
      if (r.status >= 400) return null;
      var h = r.html || '', base = r.finalUrl;
      var bt = (h.match(/<base\b[^>]*\bhref\s*=\s*"([^"]+)"/i) || [])[1];
      if (bt) { try { base = new URL(bt.replace(/&amp;/g, '&'), r.finalUrl).href; } catch (e) {} }
      var dec = function (x) { return String(x).replace(/&amp;/g, '&').replace(/&#0*38;/g, '&'); };
      var abs = function (x) { try { return new URL(dec(x), base).href; } catch (e) { return ''; } };
      var take = function (html) {
        var out = [], re = /<a\b[^>]*\bphoto-list__element\b[^>]*>([\s\S]*?)<\/a>/gi, m;
        while ((m = re.exec(html))) {
          var tag = m[0].slice(0, m[0].indexOf('>') + 1), href = (tag.match(/\bhref\s*=\s*"([^"]+)"/i) || [])[1],
              th = (m[1].match(/<img\b[^>]*?\b(?:data-src|src)\s*=\s*"([^"]+)"/i) || [])[1];
          if (href) out.push({ full: abs(href), thumb: th ? abs(th) : '' });
        }
        return out;
      };
      var list = take(h);
      if (!list.length) return null;
      var re2 = /\bhref\s*=\s*"([^"]*gallery\.php\?[^"]*)"/gi, m2, last = 1, tmpl = '';
      while ((m2 = re2.exec(h))) { var u = abs(m2[1]); if (!u) continue; var pn = +(new URL(u).searchParams.get('page') || 1); if (pn > last) last = pn; if (!tmpl) tmpl = u; }
      if (last <= 1 || !tmpl) return { photos: list, page: url };
      var pageUrl = function (n) { var x = new URL(tmpl); x.searchParams.set('page', String(n)); return x.href; };
      var num = function (p) { var q = p.full.match(/^(.*\/)(\d+)\.(jpe?g|png|webp)$/i); return q ? { dir: q[1], n: +q[2], ext: q[3] } : null; };
      var f = list.map(num), seq = f.every(function (x, i) { return x && x.dir === f[0].dir && x.ext === f[0].ext && x.n === i + 1; });
      var get = function (n) { return br('fetch', { url: pageUrl(n) }).then(function (pr) { if (pr.status >= 400) throw new Error('its photo page ' + n + ' answered HTTP ' + pr.status); return take(pr.html || ''); }); };
      return get(last).then(function (lp) {
        var lf = lp.length ? num(lp[lp.length - 1]) : null;
        if (seq && lf && lf.dir === f[0].dir && lf.n >= list.length) {
          var tdir = list[0].thumb ? list[0].thumb.replace(/\d+\.(jpe?g|png|webp)$/i, '') : '';
          for (var i = list.length + 1; i <= lf.n; i++) list.push({ full: f[0].dir + i + '.' + f[0].ext, thumb: tdir ? tdir + i + '.' + f[0].ext : '' });
          return { photos: list, page: url };
        }
        var p = Promise.resolve();
        for (var n = 2; n < last; n++) (function (n) { p = p.then(function () { return get(n).then(function (x) { list = list.concat(x); }); }); })(n);
        return p.then(function () { list = list.concat(lp); return { photos: list, page: url }; });
      });
    });
  };

  // ---- the page's requests ----
  var run = function (cmd, a) {
    switch (cmd) {
      case 'hello': return br('hello').then(function (h) { return { version: VERSION, phone: true, folder: (h && h.folder) || '' }; });   // folder: native 15.228
      case 'pull': return Promise.resolve(EV.slice());
      case 'ack': { var gone = {}; (a.ids || []).forEach(function (i) { gone[i] = 1; }); EV = EV.filter(function (e) { return !gone[e.eid]; }); return Promise.resolve(true); }
      case 'known': case 'libIndex': case 'fgtPerf': return Promise.resolve(true);
      case 'selectors': return Promise.resolve({});
      case 'scrape': return read(String(a.url || '')).then(function (r) {
        if (!r.title) throw new Error('the scene page as fetched had no title');
        r.how = 'phone'; return r;
      });
      case 'download': {
        var have = Q.map(function (x) { return x.url; }).concat(Object.keys(ACTIVE)), added = 0;
        (a.items || (a.urls || []).map(function (u) { return { url: u }; })).forEach(function (x) {
          var u = scrayDlSceneUrl(x && x.url);
          if (!u || have.indexOf(u) >= 0) return;
          Q.push({ url: u, fmt: String(x.fmt || ''), pref: String(x.pref || ''), pref2: String(x.pref2 || ''), name: String(x.name || '') });
          have.push(u); added++;
          push({ type: 'dl', url: u, state: 'queued', fmt: String(x.fmt || '') });
        });
        pump();
        return Promise.resolve({ queued: added });
      }
      case 'dlCancel': {
        var urls = a.urls || [], n = 0;
        Q = Q.filter(function (x) { if (urls.indexOf(x.url) >= 0) { n++; push({ type: 'dl', url: x.url, state: '' }); return false; } return true; });
        var stops = urls.filter(function (u) { return ACTIVE[u]; }).map(function (u) {
          var file = ACTIVE[u].file; delete ACTIVE[u]; n++;
          push({ type: 'dl', url: u, state: '' });
          return file ? br('cancel', { url: file }).catch(function () {}) : null;
        });
        return Promise.all(stops).then(function () { pump(); return { cancelled: n }; });
      }
      case 'dlLimit': {
        if (a.n) { LIMIT = Math.max(1, Math.min(6, a.n | 0)); var s = ls(); s.limit = LIMIT; lsSet(s); pump(); }
        return Promise.resolve({ limit: LIMIT, queue: Q.map(function (x) { return x.url; }) });
      }
      case 'directLink': {
        if (scrayDlNet(a.url) === 'tmw') return Promise.reject(new Error('TeenMegaWorld\'s file links only work from the device that opened them (they carry its IP), so the Hetzner server can\'t download them'));
        var id = (String(a.url || '').match(/^https:\/\/memberarea-x\.com\/scene\/(\d+)$/) || [])[1], fmt = String(a.fmt || '');
        if (!id || !/^[a-z0-9]{1,10}$/.test(fmt)) return Promise.reject(new Error('needs a members-area scene and a size'));
        var href = 'https://memberarea-x.com/download/scene/' + id + '/format/' + fmt;
        return br('resolve', { url: href }).then(function (r) {
          return { href: href, finalUrl: r.finalUrl, redirected: !!r.redirected, status: r.status, type: r.type || '', length: r.length || 0, disposition: '' };
        });
      }
      case 'photos': return photos(String(a.url || ''));
      case 'photo': return Promise.reject(new Error('a TeenMegaWorld photos zip can only be read in Chrome with the extension'));
      case 'deleteFile': return br('delete', { file: String(a.file || '') });
      case 'upload': return br('upload', { id: String(a.id || ''), file: String(a.file || ''), uploadUrl: String(a.uploadUrl || ''), size: +a.size || 0 });
      case 'uploadStatus': return br('uploadStatus', { id: String(a.id || '') });
      case 'uploadForget': return br('uploadForget', { id: String(a.id || '') });
      case 'tabScrape': case 'fetch': return Promise.reject(new Error('not on the phone'));
      default: return Promise.reject(new Error('the phone helper doesn\'t do ' + cmd));
    }
  };
  var onMsg = function (e) {
    var d = e.data;
    if (!d || d.scrayDl !== 'req' || e.origin !== location.origin) return;
    run(String(d.cmd || ''), d.args || {}).then(function (data) {
      window.postMessage({ scrayDl: 'res', id: d.id, ok: true, data: data }, location.origin);
    }, function (x) {
      window.postMessage({ scrayDl: 'res', id: d.id, ok: false, error: err(x) }, location.origin);
    });
  };
  if (document.documentElement.getAttribute('data-scray-dl')) return;   // the real extension is here (Chrome on an iPad?)
  window.addEventListener('message', onMsg);

  window.__scrayMembers = { alive: true, off: function () {
    window.removeEventListener('message', onMsg);
    clearInterval(watching);
    document.documentElement.removeAttribute('data-scray-dl');
    document.documentElement.removeAttribute('data-scray-dl-phone');
    window.__scrayMembers = null;
  } };

  // here: the page reads the attribute, and (browse 15.452) starts what needs it on scray-dl-ready
  document.documentElement.setAttribute('data-scray-dl', VERSION);
  document.documentElement.setAttribute('data-scray-dl-phone', '1');
  document.dispatchEvent(new CustomEvent('scray-dl-ready'));
})();
