/* members-scrape.js (native 15.225) - a copy of scray-browse extensions/scray-download-log/scrape.js (extension 1.23),
 * the download log extension's page reading, run by the members helper (members-helper.js, ScrayMembers.swift).
 * Keep it in step with that file: copy it over when it changes. */
// Scray download log: reads a scene page's title, site and performers. Shared by site.js (the live page) and
// bridge.js (a page fetched for download-log.php). The fields you point out on the page (saved per members site)
// win; until then it guesses from the usual places.
var SCRAY_DL_GUESS = {   // ⚙️ the guesses, tried in order, for a field not pointed out yet
  title: ['h1', 'meta[property="og:title"]', '.title', 'title'],
  site: ['a[href*="/site/"]', 'a[href*="/sites/"]', 'a[href*="/channel/"]', 'a[href*="/studio/"]', 'a[href*="/paysite/"]'],
  performers: ['a[href*="/model/"]', 'a[href*="/models/"]', 'a[href*="/pornstar"]', 'a[href*="/performer"]', 'a[href*="/actor"]']
};
var SCRAY_DL_MAX_GUESSED_PERFORMERS = 8;   // ⚙️ more links than this is a sidebar list, not the scene's cast

function scrayDlText(el) {
  if (!el) return '';
  if (el.tagName === 'META') return String(el.getAttribute('content') || '').replace(/\s+/g, ' ').trim();
  if (el.tagName === 'IMG') return String(el.getAttribute('alt') || el.getAttribute('title') || '').trim();
  var t = String(el.textContent || '').replace(/\s+/g, ' ').trim();
  if (!t && el.getAttribute) t = String(el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();
  return t;
}

/** { title, site, performers[], download, picked:{title,site,performers,download}, signedOut } from a document.
 *  base: the page's address, for a fetched copy (its own links are relative to it). download (browse 15.398) is
 *  { href, text, kind: 'link' | 'click' } when the Download link has been pointed out and is on the page, else null. */
function scrayDlScrapeGeneric(doc, sel, base) {
  sel = sel || {};
  function one(list) {
    for (var i = 0; i < list.length; i++) {
      try {
        var t = scrayDlText(doc.querySelector(list[i]));
        if (t && !/^members area$/i.test(t)) return t;
      } catch (e) { /* a bad selector */ }
    }
    return '';
  }
  function many(list, guessed) {
    for (var i = 0; i < list.length; i++) {
      try {
        var seen = {}, out = [];
        Array.prototype.forEach.call(doc.querySelectorAll(list[i]), function (el) {
          var t = scrayDlText(el).replace(/\s*,\s*$/, '');
          if (t && t.length <= 80 && !seen[t.toLowerCase()]) { seen[t.toLowerCase()] = 1; out.push(t); }
        });
        if (guessed && out.length > SCRAY_DL_MAX_GUESSED_PERFORMERS) continue;
        if (out.length) return out;
      } catch (e) { /* a bad selector */ }
    }
    return [];
  }
  var r = {
    title: one(sel.title ? [sel.title] : SCRAY_DL_GUESS.title),
    site: one(sel.site ? [sel.site] : SCRAY_DL_GUESS.site),
    performers: many(sel.performers ? [sel.performers] : SCRAY_DL_GUESS.performers, !sel.performers),
    download: null,
    picked: { title: !!sel.title, site: !!sel.site, performers: !!sel.performers, download: !!sel.download },
    signedOut: !!(doc.querySelector('input[type="password"]') && !doc.querySelector('a[href*="logout"]'))
  };
  // A performer list written as one line ("Anna, Bea & Cleo") is split into names.
  if (r.performers.length === 1 && /,|&| and /.test(r.performers[0])) {
    r.performers = r.performers[0].split(/\s*(?:,|&|\band\b)\s*/i).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  r.performers = r.performers.map(function (x) { return x.replace(/^(?:with|starring|models?|pornstars?)\s*:?\s*/i, '').trim(); }).filter(Boolean);
  r.site = r.site.replace(/^(?:site|studio|channel)\s*:\s*/i, '').trim();
  if (sel.download) {
    var el = scrayDlDownloadEl(doc, sel);
    if (el) {
      var a = (el.closest && el.closest('a[href]')) || (el.querySelector && el.querySelector('a[href]'));
      var href = a ? String(a.getAttribute('href') || '').trim() : '', abs = '';
      try { if (href && !/^(#|javascript:)/i.test(href)) abs = new URL(href, base || doc.baseURI).href; } catch (e) { abs = ''; }
      r.download = { href: abs, text: scrayDlText(el).slice(0, 80), kind: abs ? 'link' : 'click' };
    }
  }
  return r;
}

/** A CSS selector for an element picked on the page. one: it must be the first match (title, site);
 *  else it must match the element and its siblings of the same kind (performers). Shortest that works. */
function scrayDlSelector(el, one) {
  var doc = el.ownerDocument, steps = [], cur = el;
  function okClass(c) { return /^[A-Za-z_-][\w-]*$/.test(c) && !/active|hover|focus|selected|open|show|visible|hidden|scray|^js-|\d{4,}/i.test(c); }
  while (cur && cur.nodeType === 1 && cur !== doc.body && cur !== doc.documentElement && steps.length < 6) {
    if (cur.id && /^[A-Za-z][\w-]*$/.test(cur.id) && !/\d{3,}/.test(cur.id)) { steps.unshift({ s: '#' + cur.id, el: cur, id: true }); break; }
    var cls = Array.prototype.filter.call(cur.classList, okClass).slice(0, 3);
    steps.unshift({ s: cur.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : ''), el: cur });
    cur = cur.parentElement;
  }
  function join(list) { return list.map(function (x) { return x.s; }).join(' > '); }
  function works(s) {
    try {
      if (one) return doc.querySelector(s) === el;
      var all = Array.prototype.slice.call(doc.querySelectorAll(s));
      return all.indexOf(el) >= 0 && all.length <= 20;
    } catch (e) { return false; }
  }
  for (var n = 1; n <= steps.length; n++) {
    var s = join(steps.slice(steps.length - n));
    if (works(s)) return s;
  }
  if (one) {   // still not the first match: pin each step to its place among its siblings, deepest first
    for (var i = steps.length - 1; i >= 0; i--) {
      var st = steps[i];
      if (st.id || !st.el.parentElement) continue;
      var same = Array.prototype.filter.call(st.el.parentElement.children, function (c) { return c.tagName === st.el.tagName; });
      st.s += ':nth-of-type(' + (same.indexOf(st.el) + 1) + ')';
      if (works(join(steps))) return join(steps);
    }
  }
  return join(steps);
}

/** A members-site scene link without its extras: https://memberarea-x.com/scene/2390. Other links: as they are, less the #. */
function scrayDlSceneUrl(u) {
  var x;
  try { x = new URL(String(u || '').trim()); } catch (e) { return ''; }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return '';
  var m = x.pathname.match(/^\/scene\/(\d+)/);
  if (/(^|\.)memberarea-x\.com$/i.test(x.hostname)) return m ? 'https://memberarea-x.com/scene/' + m[1] : '';
  // 1.18 (browse 15.429): TeenMegaWorld's members area - https://members.teenmegaworld.net/scenes/<Slug>_vids.html
  if (/(^|\.)teenmegaworld\.net$/i.test(x.hostname)) {
    var t = x.pathname.match(/^\/scenes\/([^/?#]+?_vids\.html)$/i);
    return t ? 'https://members.teenmegaworld.net/scenes/' + t[1] : '';
  }
  x.hash = '';
  return x.href;
}

/** 1.18 (browse 15.429): the members sites the extension knows - which one a link is on ('1pass' / 'tmw' / ''), and
 *  whether it's a scene of one of them. */
function scrayDlNet(u) {
  var h = ''; try { h = new URL(String(u || '')).hostname.toLowerCase(); } catch (e) { return ''; }
  return /(^|\.)memberarea-x\.com$/.test(h) ? '1pass' : /(^|\.)teenmegaworld\.net$/.test(h) ? 'tmw' : '';
}
function scrayDlIsScene(u) { return !!scrayDlNet(u) && !!scrayDlSceneUrl(u); }

/** The Download link pointed out (browse 15.398): among the links like it, the one with the same text (the same quality,
 *  "1080p"), wherever it sits on this scene; else the one in the same place. */
function scrayDlDownloadEl(doc, sel) {
  var norm = function (t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
  if (sel.download_any && sel.download_text) {
    try {
      var want = norm(sel.download_text);
      var hit = Array.prototype.find.call(doc.querySelectorAll(sel.download_any), function (x) { return norm(scrayDlText(x)) === want; });
      if (hit) return hit;
    } catch (e) { /* a bad selector */ }
  }
  try { return sel.download ? doc.querySelector(sel.download) : null; } catch (e) { return null; }
}

// ---- browse 15.399: 1passforallsites' members area, read from its own page layout (looked at on the real site) ----
// Title: the first <h1> that isn't the "Not allowed to watch online" box (else the player's data-cast-title).
// Site: the breadcrumb's second item, "Scenes from <site>". Performers: one tab panel per performer, id
// scene_actor_<id>_tab, the name in its <header>. Sizes: /download/scene/<n>/format/<uhd|fhd|hd|sd|low>, each link
// "<w>x<h> <MB> MB MP4". Cover: the gallery thumbnail, on the same image host as the scene's photo thumbnails.
var SCRAY_DL_FORMATS = ['uhd', 'fhd', 'hd', 'sd', 'low'];   // biggest first

/** 1.23 (browse 15.455): a scene's tags from its tag links - their text, once each (case aside), in page order, at most 60. */
function scrayDlTagList(links, t) {
  var seen = {}, out = [];
  Array.prototype.forEach.call(links, function (a) {
    var x = t(a).replace(/,\s*$/, '');
    if (!x || x.length > 60 || seen[x.toLowerCase()] || out.length >= 60) return;
    seen[x.toLowerCase()] = 1; out.push(x);
  });
  return out;
}

function scrayDl1Pass(doc, base) {
  var t = function (e) { return e ? String(e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  var id = ((String(base || '').match(/\/scene\/(\d+)/) || [])[1]) || '';
  var title = '';
  Array.prototype.some.call(doc.querySelectorAll('h1'), function (h) {
    var x = t(h);
    if (x && !/^not allowed to watch/i.test(x) && !/^login\b/i.test(x)) { title = x; return true; }
    return false;
  });
  if (!title) { var v = doc.querySelector('video[data-cast-title]'); title = v ? String(v.getAttribute('data-cast-title') || '').trim() : ''; }
  var site = '';
  Array.prototype.some.call(doc.querySelectorAll('.breadcrumb-item a[href*="/site/"]'), function (a) {
    site = t(a).replace(/^scenes from\s+/i, ''); return !!site;
  });
  var performers = [], perfLinks = {};
  Array.prototype.forEach.call(doc.querySelectorAll('[id^="scene_actor_"][id$="_tab"]'), function (p) {
    var n = t(p.querySelector('header')) || String((p.querySelector('img[alt]') || { getAttribute: function () { return ''; } }).getAttribute('alt') || '').trim();
    if (n && performers.indexOf(n) < 0) performers.push(n);
    // 1.12 (browse 15.414): her profile - the panel's "<name> home page" link (/girls/<id>), else the <id> in the panel's id
    var g = p.querySelector('a[href*="/girls/"]'), gid = (p.id.match(/^scene_actor_(\d+)_tab$/) || [])[1];
    var href = g ? g.getAttribute('href') : gid ? '/girls/' + gid : '';
    if (n && href && !perfLinks[n]) { try { perfLinks[n] = new URL(href, base || doc.baseURI).href; } catch (e) { /* skip */ } }
  });
  var formats = [];
  Array.prototype.forEach.call(doc.querySelectorAll('a[href*="/format/"]'), function (a) {
    var f = ((a.getAttribute('href') || '').match(/\/format\/([a-z0-9]+)/i) || [])[1];
    if (!f) return;
    f = f.toLowerCase();
    var x = t(a), res = (x.match(/(\d{3,4})\s*x\s*(\d{3,4})/) || []), mb = (x.match(/([\d,.]+)\s*MB/i) || [])[1];
    if (formats.some(function (y) { return y.fmt === f; })) return;
    formats.push({ fmt: f, label: (String(a.getAttribute('title') || '').replace(/^download\s+/i, '') || f.toUpperCase()).slice(0, 12),
                   res: res[0] ? res[1] + 'x' + res[2] : '', h: res[2] ? +res[2] : 0, mb: mb ? Math.round(parseFloat(mb.replace(/,/g, ''))) : 0 });
  });
  var thumb = doc.querySelector('img[src*="/img/thumbs/images/"]'), cover = '';
  if (thumb && id) { try { var u = new URL(thumb.getAttribute('src'), base || doc.baseURI); cover = u.origin + '/img/thumbs/gallery/' + id + '-thumb.jpg'; } catch (e) { cover = ''; } }
  var photos = 0;
  Array.prototype.some.call(doc.querySelectorAll('a,li,button,[role="tab"]'), function (e) { var m = t(e).match(/^photos\s*\((\d+)\)$/i); if (m) { photos = +m[1]; return true; } return false; });
  // 1.23 (browse 15.455): the scene's tags - the "Tags" box, links to /scenes/tag/<slug>
  var tags = scrayDlTagList(doc.querySelectorAll('.tags a[href*="/tag/"]'), t);
  return { title: title, site: site, performers: performers, perfLinks: perfLinks, formats: formats, cover: cover, photos: photos, tags: tags };
}

// ---- 1.18 (browse 15.429): TeenMegaWorld's members area (members.teenmegaworld.net), read from its own page layout ----
// Title: h1.video-title. Site: the a.video-site-link button ("Anal-Angels", its - read as a space). Performers:
// a.video-actor-link, each her page (/models/<Name>.html). Sizes: a.download-element[data-format="2160p"…], each a
// signed link straight to the file on royalcontentstore.net (good for ~3 hours, and naming this computer's IP), with
// "<label> <2160p> <2.17 GB>". Cover: #video-cover-image. Date: the video:release_date meta. Photos: its _highres.html pages (1.20), else a zip.
var SCRAY_DL_TMW_FMT = { 2160: 'uhd', 1080: 'fhd', 720: 'hd', 480: 'sd', 360: 'low' };
function scrayDlTmw(doc, base) {
  var t = function (e) { return e ? String(e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  // links resolve against the page's own <base href> (the site root) - the scene's address when there's none
  var b0 = doc.querySelector('base[href]'), root = base || doc.baseURI;
  try { if (b0) root = new URL(b0.getAttribute('href'), root).href; } catch (e) { /* keep the scene's */ }
  var abs = function (h) { try { return new URL(h, root).href; } catch (e) { return ''; } };
  var title = t(doc.querySelector('h1.video-title'));
  var site = t(doc.querySelector('a.video-site-link')).replace(/-/g, ' ');
  var performers = [], perfLinks = {};
  Array.prototype.forEach.call(doc.querySelectorAll('a.video-actor-link'), function (a) {
    var n = t(a); if (!n || performers.indexOf(n) >= 0) return;
    performers.push(n); var l = abs(a.getAttribute('href')); if (l) perfLinks[n] = l;
  });
  var formats = [];
  Array.prototype.forEach.call(doc.querySelectorAll('a.download-element[data-format]'), function (a) {
    var h = +((String(a.getAttribute('data-format')).match(/(\d{3,4})p/) || [])[1] || 0), url = abs(a.getAttribute('href'));
    if (!h || !/\.mp4/i.test(url)) return;   // the photos zip, or something else
    var f = SCRAY_DL_TMW_FMT[h] || ('p' + h);
    if (formats.some(function (y) { return y.fmt === f; })) return;
    var res = (url.match(/_(\d{3,4})x(\d{3,4})\.mp4/i) || []), sz = t(a.querySelector('.download-size')).match(/([\d.,]+)\s*(GB|MB)/i);
    var mb = sz ? parseFloat(sz[1].replace(/,/g, '')) * (/gb/i.test(sz[2]) ? 1024 : 1) : 0;
    formats.push({ fmt: f, label: (t(a.querySelector('.download-label')) || String(a.getAttribute('data-format') || '') || f.toUpperCase()).slice(0, 12), res: res[0] ? res[1] + 'x' + res[2] : '',
                   h: res[2] ? +res[2] : h, mb: Math.round(mb), url: url });
  });
  formats.sort(function (a, b) { return b.h - a.h; });
  // 1.19 (browse 15.432): the scene's photos come only as a zip - its link, for download-log.php's gallery (read from inside it)
  var zip = '';
  Array.prototype.some.call(doc.querySelectorAll('a.download-element[href]'), function (a) { var u = abs(a.getAttribute('href')); if (/\.zip(?:$|[?#])/i.test(u)) { zip = u; return true; } return false; });
  var cv = doc.querySelector('#video-cover-image'), cover = cv ? abs(cv.getAttribute('src') || '') : '';
  var dm = doc.querySelector('meta[property="video:release_date"]');
  // 1.23 (browse 15.455): the scene's tags - the a.video-tag-link pills (/categories/<slug>.html), all on the page even while
  // folded behind View more
  var tags = scrayDlTagList(doc.querySelectorAll('a.video-tag-link'), t);
  return { title: title, site: site, performers: performers, perfLinks: perfLinks, formats: formats, cover: cover, photos: 0, zip: zip, tags: tags,
           date: dm ? String(dm.getAttribute('content') || '').slice(0, 10) : '' };
}

/** The size to download from a scene's sizes. pref: a size by name (uhd 2160, fhd 1080, hd 720, sd 480, low 360) -
 *  the biggest picture no taller than that, else the smallest there is; or 'biggest' / 'smallest' (by MB). Goes by the
 *  picture's real height, since the names don't always say it (an old scene's "UHD" can be 832x464). null when the
 *  scene lists no sizes. */
var SCRAY_DL_HEIGHTS = { uhd: 2160, fhd: 1080, hd: 720, sd: 480, low: 360 };
// 1.15 (browse 15.417): pref2 - a second choice, when the scene has nothing of pref's size. "Has" goes by the nearest of
// 2160 / 1080 / 720 / 480 / 360 to the picture's real height. With neither there, pref's rule as before.
function scrayDlPickFormat(formats, pref, pref2) {
  formats = (formats || []).filter(function (f) { return f && f.fmt; });
  if (!formats.length) return null;
  var mb = function (f) { return f.mb || 0; };
  var hOf = function (f) { return f.h || SCRAY_DL_HEIGHTS[f.fmt] || 0; };
  if (pref2 && pref2 !== pref && SCRAY_DL_HEIGHTS[pref]) {
    var tier = function (f) {
      var h = hOf(f), best = '', d = Infinity;
      Object.keys(SCRAY_DL_HEIGHTS).forEach(function (k) { var x = Math.abs(SCRAY_DL_HEIGHTS[k] - h); if (x < d) { d = x; best = k; } });
      return best;
    };
    var exact = function (p) { return formats.filter(function (f) { return tier(f) === p; }).sort(function (a, b) { return mb(b) - mb(a); })[0] || null; };
    var e1 = exact(pref);
    if (e1) return e1;
    var e2 = SCRAY_DL_HEIGHTS[pref2] ? exact(pref2) : scrayDlPickFormat(formats, pref2);   // biggest / smallest: always there
    if (e2) return e2;
  }
  var byMb = formats.slice().sort(function (a, b) { return mb(b) - mb(a); });
  if (pref === 'smallest') return byMb[byMb.length - 1];
  if (pref === 'under15') {   // 1.21 (browse 15.443): the best picture no bigger than 1.5 GB (1500 MB as the site gives it), else the smallest file
    var ok = formats.filter(function (f) { return mb(f) > 0 && mb(f) <= 1500; }).sort(function (a, b) { return hOf(b) - hOf(a) || mb(b) - mb(a); });
    return ok[0] || byMb[byMb.length - 1];
  }
  var want = SCRAY_DL_HEIGHTS[pref];
  if (pref === 'biggest' || !want) return byMb[0];
  var fit = formats.filter(function (f) { return hOf(f) <= want; }).sort(function (a, b) { return hOf(b) - hOf(a) || mb(b) - mb(a); });
  if (fit.length) return fit[0];
  return formats.slice().sort(function (a, b) { return hOf(a) - hOf(b) || mb(a) - mb(b); })[0];
}

/** What a scene page reads as: the built-in reading for the members area, filled out by what was pointed out and
 *  the guesses where it finds nothing (and for any other site). */
function scrayDlScrape(doc, sel, base) {
  var r = scrayDlScrapeGeneric(doc, sel, base);
  var host = '';
  try { host = new URL(base || doc.baseURI).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
  if (host === 'memberarea-x.com') {
    var b = scrayDl1Pass(doc, base);
    if (b.title) r.title = b.title;
    if (b.site) r.site = b.site;
    if (b.performers.length) r.performers = b.performers;
    r.perfLinks = b.perfLinks;   // 1.12: {} when no performer panels - so download-log.php reads the page only once for them
    r.formats = b.formats; r.cover = b.cover; r.photos = b.photos; r.builtin = true;
    r.tags = b.tags;   // 1.23: [] when the scene has none - so download-log.php reads the page only once for them
  } else if (/(^|\.)teenmegaworld\.net$/.test(host)) {   // 1.18 (browse 15.429)
    var w = scrayDlTmw(doc, base);
    // 1.18.2: TeenMegaWorld's own reading or nothing - the guesses read its menus ("Teen Mega World", "SITES") as a scene
    r.title = w.title; r.site = w.site; r.performers = w.performers;
    r.perfLinks = w.perfLinks; r.formats = w.formats; r.cover = w.cover; r.photos = 0; r.builtin = true; r.zip = w.zip;
    r.tags = w.tags;   // 1.23
    if (w.date) r.date = w.date;
  } else { r.formats = []; r.cover = ''; r.photos = 0; }
  return r;
}

/** browse 15.415: the element holding one scene's tile. The usual tile holders first; a model's page puts all her scenes
 *  in one ._video_preview, so then up from the link to the first element with its picture and its <header> (the title),
 *  never taking in another scene's link (at most 6 up). */
function scrayDlSceneIdOf(x) {
  var h = String(x.getAttribute('href') || '');
  return (h.match(/\/scene\/(\d+)\/?(?:[?#].*)?$/) || [])[1] || (h.match(/\/scenes\/([^/?#]+_vids\.html)(?:[?#].*)?$/i) || [])[1] || '';   // 1.18: and TeenMegaWorld's
}
function scrayDlTileEl(a) {
  if (a.matches && a.matches('a.thumb')) return a;   // 1.18: a TeenMegaWorld tile is all one link
  var id = scrayDlSceneIdOf(a);
  var other = function (el) { return Array.prototype.some.call(el.querySelectorAll('a[href*="/scene/"],a[href*="/scenes/"]'), function (x) { var m = scrayDlSceneIdOf(x); return m && m !== id; }); };
  var c = a.closest('figure > div, ._video_preview, li, article');
  if (c && !other(c)) return c;
  var el = a, whole = function (x) { return !!(x.querySelector('img') && x.querySelector('header')); };   // its picture and its title
  for (var i = 0; i < 6 && !whole(el) && el.parentElement && el.parentElement !== el.ownerDocument.body && !other(el.parentElement); i++) el = el.parentElement;
  return el;
}
/** browse 15.415: on a model's page (/girls/<id>) - her name (the breadcrumb's last item) and that page; else null */
function scrayDlModelOf(doc, url) {
  // 1.18: TeenMegaWorld - /models/<Name>.html (not the models list, models.html / models_<n>.html), her name in its <h1>
  var w = String(url || '').match(/^(https?:\/\/[^/]+)\/models\/([^/?#]+)\.html(?:[?#].*)?$/i);
  if (w && /teenmegaworld\.net/i.test(w[1]) && !/^models(_\d+)?$/i.test(w[2])) {
    var h = doc.querySelector('h1.model-profile-information-title'), nm = h ? String(h.textContent || '').replace(/\s+/g, ' ').trim() : '';
    return nm ? { name: nm, link: 'https://members.teenmegaworld.net/models/' + w[2] + '.html' } : null;
  }
  var m = String(url || '').match(/^(https?:\/\/[^/]+)\/girls\/(\d+)\/?(?:[?#].*)?$/);
  if (!m) return null;
  var bc = doc.querySelectorAll('.breadcrumb-item'), name = bc.length ? String(bc[bc.length - 1].textContent || '').replace(/\s+/g, ' ').trim() : '';
  return name ? { name: name, link: m[1] + '/girls/' + m[2] } : null;
}
/** browse 15.399: a scene tile on a members index page (Updates, a site's or a girl's page, search): what it shows.
 *  model (browse 15.415): the model whose page it is, as scrayDlModelOf gives it - her tiles don't name her. */
function scrayDlTile(a, model) {
  var t = function (e) { return e ? String(e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  if (a.matches && a.matches('a.thumb')) {   // 1.18 (browse 15.429): a TeenMegaWorld tile - the whole tile is the scene's link
    var ti = a.querySelector('img'), src = ti ? (ti.currentSrc || ti.getAttribute('src') || String(ti.getAttribute('srcset') || '').split(/[\s,]+/)[0] || '') : '';
    var o = { title: '', site: '', performers: [], perfLinks: {}, cover: '', date: '' };
    try { o.cover = src ? new URL(src, a.ownerDocument.baseURI).href : ''; } catch (e) { o.cover = ''; }
    var tl = a.querySelector('.thumb__title-link');
    o.title = tl ? (String(tl.getAttribute('title') || '').trim() || t(tl)) : '';
    o.performers = Array.prototype.map.call(a.querySelectorAll('.actor__name'), t).filter(Boolean);
    o.site = t(a.querySelector('.thumb__detail__site-link')).replace(/-/g, ' ');
    var tm = a.querySelector('time[datetime]'); if (tm) o.date = String(tm.getAttribute('datetime')).slice(0, 10);
    if (model && model.name && o.performers.indexOf(model.name) >= 0) o.perfLinks[model.name] = model.link;
    if (!o.performers.length && model && model.name) { o.performers = [model.name]; o.perfLinks[model.name] = model.link; }
    return o;
  }
  var tile = scrayDlTileEl(a);
  if (tile === a) tile = a.parentElement;
  var img = (tile && tile.querySelector('img[src*="/gallery/"]')) || a.querySelector('img');
  var out = { title: '', site: '', performers: [], perfLinks: {}, cover: img ? img.src : '', date: '' };
  if (tile) {
    var head = tile.querySelector('header a[href^="/scene/"]');
    out.title = t(head) || (img && String(img.getAttribute('alt') || '').trim()) || '';
    Array.prototype.forEach.call(tile.querySelectorAll('p'), function (p) {
      var lab = t(p.querySelector('span'));
      if (/^site:?$/i.test(lab)) out.site = t(p.querySelector('a'));
      if (/^models?:?$/i.test(lab)) {
        out.performers = Array.prototype.map.call(p.querySelectorAll('a'), t).filter(Boolean);
        Array.prototype.forEach.call(p.querySelectorAll('a[href*="/girls/"]'), function (x) { if (t(x)) out.perfLinks[t(x)] = x.href; });   // 1.12
      }
      if (/^added:?$/i.test(lab)) {   // browse 15.400: "Added: 12/04/26" (month/day/year)
        var m = t(p).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
        if (m) out.date = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
      }
    });
  }
  if (!out.performers.length && model && model.name) { out.performers = [model.name]; out.perfLinks[model.name] = model.link; }
  return out;
}

// ---- browse 15.400: is a scene in the library already? ----
// lib: [{ s: studio, t: title, p: [performers], d: release date, f: path/file }] - the library's scenes of the
// 1passforallsites sites, sent by download-log.php (dl_log lib_index). A scene is in the library when its title is
// the same (or all but: 80% of the words) on the same site; a tile without a title (Updates) when a performer and the
// site agree and the date is within 3 days. A performer and the site alone is a "maybe" - she may have more scenes there.
function scrayDlNorm(s) { return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function scrayDlFlat(s) { return scrayDlNorm(s).replace(/ /g, '').replace(/com$/, ''); }
function scrayDlTitleScore(a, b) {
  var na = scrayDlNorm(a), nb = scrayDlNorm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  var w = function (x) { return scrayDlNorm(x).split(' ').filter(function (v) { return v.length > 1 || /\d/.test(v); }); };
  var wa = w(a), wb = w(b), left = {}, hit = 0;
  wb.forEach(function (v) { left[v] = (left[v] || 0) + 1; });
  wa.forEach(function (v) { if (left[v]) { left[v]--; hit++; } });
  return wa.length + wb.length ? 2 * hit / (wa.length + wb.length) : 0;
}
function scrayDlLibHit(lib, f) {
  if (!lib || !lib.length || !f) return null;
  var site = scrayDlFlat(f.site), sameSite = function (e) { var x = scrayDlFlat(e.s); return !site || x === site || (x.length > 3 && site.length > 3 && (x.indexOf(site) === 0 || site.indexOf(x) === 0)); };
  var pool = lib.filter(sameSite);
  if (f.title) {
    var best = null;
    (site ? pool : lib).forEach(function (e) { var sc = scrayDlTitleScore(f.title, e.t); if (sc >= (site ? 0.8 : 0.9) && (!best || sc > best.sc)) best = { e: e, sc: sc }; });
    return best ? { sure: true, e: best.e } : null;
  }
  if (!site || !(f.performers || []).length) return null;
  var mine = f.performers.map(scrayDlNorm), maybe = null;
  for (var i = 0; i < pool.length; i++) {
    var e = pool[i];
    if (!(e.p || []).some(function (n) { return mine.indexOf(scrayDlNorm(n)) >= 0; })) continue;
    if (f.date && e.d && Math.abs(Date.parse(f.date) - Date.parse(e.d)) <= 3 * 86400000) return { sure: true, e: e };
    if (!maybe) maybe = { sure: false, e: e };
  }
  return maybe;
}
