// =========================================
// MORE FILTERS (native 15.251)
//
// The funnel button's modal: basket only, recently added, fake MP4, smearing
// MP4. Basket only is the existing basket mode (basket.js). The other three are
// filter terms like a tag or a studio: they show as pills, and Additive /
// Intersect spans them (getFilteredVideos, randomiser.js).
//
// Fake and smearing can be hidden too (native 15.266): a hide is an exclude, so
// it takes those files out whatever else is picked.
//
// Recently added is by the created date the phone already holds - the same one
// the Created sort uses - so it needs no server (native 15.252).
//
// Date range (native 15.268): from, to or both, by any date the Date sort offers
// (created unless changed). The days are the phone's own, both ends included; a
// file without that date never matches. A filter term, like Recently added.
//
// Fake and smearing come from api.php's filter_flags (browse 15.670): the
// Check MP4s verdicts notmp4 and keyframes. The last answer is kept and used at
// once; a newer one is read in the background when the modal opens.
// =========================================
(function scrayMiscFilters() {
  const CACHE_KEY = 'scray.filters.flags';
  const DAY_CHOICES = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365];   // ⚙️ the dropdown
  const st = { fake: false, smear: false, days: 0, by: 'created', from: '', to: '' };   // fake, smear: false, true (only those) or 'hide'; days 0 = recently added off; from, to: YYYY-MM-DD
  const FLAG_NAMES = { fake: 'Fake MP4', smear: 'Smearing MP4' };
  let flags = { fake: new Set(), smear: new Set() };
  let loading = null;   // the read under way
  const dayText = (n) => `Last ${n} day${n === 1 ? '' : 's'}`;

  // The same dates as the Date sort (randomiser.js), read the same way.
  const dateTypes = () => (typeof SCRAY_DATE_SORT_TYPES !== 'undefined' ? SCRAY_DATE_SORT_TYPES : [{ key: 'created', label: 'Created' }]);
  const dateOf = (v, by) => (typeof SCRAY_LIST_SORT_KEYS !== 'undefined' && SCRAY_LIST_SORT_KEYS[by] ? SCRAY_LIST_SORT_KEYS[by].value(v) : v.createdDateTime);
  const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  /** A date's day here. One that is only a date (a release date) stays that day, not the evening before; a year or month is its first day. */
  function dayOf(raw) {
    const s = String(raw || '').trim();
    if (/^\d{4}(-\d{2}){0,2}$/.test(s)) return (s + '-01-01').slice(0, 10);
    const d = new Date(s);
    if (!s || isNaN(d)) return '';
    return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  /** The range that's on: { by, from, to }, the earlier day first whichever box it was put in - or null. */
  function range() {
    if (!st.from && !st.to) return null;
    const [from, to] = st.from && st.to && st.from > st.to ? [st.to, st.from] : [st.from, st.to];
    return { by: st.by, from, to };
  }
  const clearRange = () => { st.by = 'created'; st.from = st.to = ''; };

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  function adopt(j) { flags = { fake: new Set(j.notmp4 || []), smear: new Set(j.keyframes || []) }; }
  try { adopt(JSON.parse(read(CACHE_KEY) || '{}')); } catch {}

  /** Read the lists again; repaints only when a filter that is on would change. */
  function load() {
    if (loading) return loading;
    loading = (async () => {
      const j = await window.scrayApiCall('filter_flags');
      const next = JSON.stringify({ notmp4: j.notmp4 || [], keyframes: j.keyframes || [] });
      if (next === read(CACHE_KEY)) return;
      adopt(j);
      write(CACHE_KEY, next);
      document.querySelectorAll('[data-playkey]').forEach(paint);
      if (st.fake || st.smear) refresh();
    })().finally(() => { loading = null; });
    return loading;
  }

  function refresh() {
    syncButton();
    window.skipPanelAutoOpen = true;
    window.scrayRefreshFilters();
  }

  const keyOf = (v) => v.videoKey || (v.filename ? window.scrayVideoKey(v.filename) : '');
  const count = () => (st.fake === true ? 1 : 0) + (st.smear === true ? 1 : 0) + (st.days ? 1 : 0) + (range() ? 1 : 0);   // the terms Additive / Intersect spans
  const hiding = () => ['fake', 'smear'].filter(f => st[f] === 'hide');

  // native 15.253: a flagged file's name is coloured wherever it is listed - a
  // fake MP4 as a .wmv is, a smearing one dark purple. The key stays on the element so
  // a newer answer repaints what is already on screen (style.css).
  function paint(el) {
    el.classList.toggle('scray-fake-mp4', flags.fake.has(el.dataset.playkey));
    el.classList.toggle('scray-smear-mp4', flags.smear.has(el.dataset.playkey));
  }
  window.scrayMarkPlayFlag = (el, video) => {
    el.dataset.playkey = keyOf(video);
    paint(el);
  };

  // Read at start and on coming back to the app, so new verdicts show without
  // opening the modal. A failed read keeps the last answer.
  let readAt = 0;
  let tries = 0;
  function autoLoad() {
    if (typeof window.scrayApiCall !== 'function') {
      if (++tries < 40) setTimeout(autoLoad, 1500);
      return;
    }
    if (Date.now() - readAt < 60000) return;
    readAt = Date.now();
    load().catch(() => { readAt = 0; });
  }
  setTimeout(autoLoad, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoLoad(); });

  /** Is this file in a flag that's hidden? null when nothing is. */
  function hideTest() {
    const on = hiding();
    return on.length ? (v) => { const k = keyOf(v); return on.some(f => flags[f].has(k)); } : null;
  }

  /** One test per criterion that is on. */
  function tests() {
    const out = [];
    if (st.fake === true) out.push(v => flags.fake.has(keyOf(v)));
    if (st.smear === true) out.push(v => flags.smear.has(keyOf(v)));
    if (st.days) {
      const cut = Date.now() - st.days * 86400000;
      out.push(v => !!v.createdDateTime && new Date(v.createdDateTime).getTime() >= cut);
    }
    const r = range();
    if (r) out.push(v => { const d = dayOf(dateOf(v, r.by)); return !!d && (!r.from || d >= r.from) && (!r.to || d <= r.to); });
    return out;
  }

  function syncButton() {
    const b = document.getElementById('miscFilterBtn');
    if (!b) return;
    b.style.background = (count() || hiding().length || window.scrayBasketOnly) ? '#007bff' : '#555';
    b.style.color = '#fff';
  }

  /** The pills, into the floating bar (randomiser.js). The basket's own 🧺 pill is already there. */
  function addPills(container) {
    syncButton();
    const add = (text, off, hide) => {
      const p = document.createElement('span');
      p.className = 'floating-tag-pill ' + (hide ? 'floating-tag-fexclude' : 'floating-tag-misc');
      p.textContent = text;
      p.title = 'Click to remove this filter';
      p.addEventListener('click', () => { off(); refresh(); });
      container.appendChild(p);
    };
    if (st.days) add(`\u{1F552} ${dayText(st.days)}`, () => { st.days = 0; });
    const r = range();
    if (r) add(`\u{1F4C5} ${window.scrayDateRangeText(r)}`, clearRange);
    ['fake', 'smear'].forEach(f => { if (st[f]) add((st[f] === 'hide' ? '\u2212 ' : '') + FLAG_NAMES[f], () => { st[f] = false; }, st[f] === 'hide'); });
  }

  function clear() {
    st.fake = st.smear = false;
    st.days = 0;
    clearRange();
    syncButton();
  }

  // Every control applies as it is changed (native 15.252).
  function open() {
    document.getElementById('miscFilterOverlay')?.remove();
    const basketCount = typeof basketVideos !== 'undefined' ? basketVideos.length : 0;
    const overlay = document.createElement('div');
    overlay.className = 'tag-selection-overlay';
    overlay.id = 'miscFilterOverlay';
    overlay.innerHTML = `
      <div class="tag-selection-content misc-filter-content">
        <button type="button" class="misc-filter-close" aria-label="Close">\u2715</button>
        <h3>Filters</h3>
        <label class="misc-filter-row"><input type="checkbox" data-f="basket"> <span>\u{1F9FA} Basket only${basketCount ? ` (${basketCount})` : ' (basket is empty)'}</span></label>
        <div class="misc-filter-row"><span>\u{1F552} Recently added</span>
          <select class="misc-filter-days" aria-label="Recently added"><option value="0">Off</option>${DAY_CHOICES.map(n => `<option value="${n}">${dayText(n)}</option>`).join('')}</select></div>
        <div class="misc-filter-row"><span>\u{1F4C5} Date range</span>
          <select class="misc-filter-days" data-range="by" aria-label="Which date">${dateTypes().map(t => `<option value="${t.key}">${t.label}</option>`).join('')}</select></div>
        <div class="misc-filter-range">
          <label>From<input type="date" data-range="from"></label>
          <label>To<input type="date" data-range="to"></label>
          <button type="button" data-range-clear aria-label="Clear the dates">\u2715</button>
        </div>
        ${Object.keys(FLAG_NAMES).map(f => `<div class="misc-filter-row"><span>${FLAG_NAMES[f]}</span>
          <select class="misc-filter-days" data-flag="${f}" aria-label="${FLAG_NAMES[f]}"><option value="">Off</option><option value="only">Only these</option><option value="hide">Hide</option></select></div>`).join('')}
        <p class="misc-filter-note">Fake and smearing only know files that Check MP4s has checked: one it hasn't is never hidden.</p>
        <p class="misc-filter-status"></p>
      </div>`;
    const box = (f) => overlay.querySelector(`input[data-f="${f}"]`);
    const days = overlay.querySelector('.misc-filter-days');
    const status = overlay.querySelector('.misc-filter-status');
    box('basket').checked = !!window.scrayBasketOnly;
    box('basket').disabled = !basketCount;
    days.value = String(st.days);

    // Only the first ever read has nothing kept to go on.
    const readLists = async () => {
      if (!read(CACHE_KEY)) status.textContent = 'Reading the fake and smearing lists…';
      try { await load(); status.textContent = ''; }
      catch (err) {
        status.textContent = read(CACHE_KEY) ? ''
          : `Couldn't read the fake and smearing lists: ${err.message}`;
      }
    };
    readLists();

    box('basket').addEventListener('change', (e) => { window.scraySetBasketOnly?.(e.target.checked); syncButton(); });
    days.addEventListener('change', () => { st.days = +days.value || 0; refresh(); });
    const rangeEls = [...overlay.querySelectorAll('[data-range]')];
    const rangeClear = overlay.querySelector('[data-range-clear]');
    const paintRange = () => { rangeClear.style.visibility = range() ? '' : 'hidden'; };
    const fillRange = () => { rangeEls.forEach(el => { el.value = st[el.dataset.range]; }); paintRange(); };
    fillRange();
    rangeEls.forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.range, was = JSON.stringify(range());
      st[k] = k === 'by' || isDay(el.value) ? el.value : '';
      paintRange();
      if (JSON.stringify(range()) !== was) refresh();   // the kind of date alone, with no days yet, changes nothing
    }));
    rangeClear.addEventListener('click', () => { st.from = st.to = ''; fillRange(); refresh(); });
    overlay.querySelectorAll('[data-flag]').forEach(sel => {
      const f = sel.dataset.flag;
      sel.value = st[f] === 'hide' ? 'hide' : st[f] ? 'only' : '';
      sel.addEventListener('change', () => {
        st[f] = sel.value === 'hide' ? 'hide' : sel.value === 'only';
        refresh();
        if (st[f] && !read(CACHE_KEY)) readLists();
      });
    });

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.misc-filter-close').addEventListener('click', close);
    window.scrayEscapeWhileOpen?.(overlay, (e) => { if (e.key === 'Escape') close(); });
    document.body.appendChild(overlay);
  }

  // For a history state (native 15.265, history.js): what's on, and putting it back. The caller redraws the list.
  const get = () => ({ days: st.days, range: range(), fake: st.fake, smear: st.smear });
  function set(o) {
    st.days = Math.max(0, Math.round(+(o && o.days) || 0));
    const r = (o && o.range) || {};
    st.by = dateTypes().some(t => t.key === r.by) ? r.by : 'created';
    st.from = isDay(r.from) ? r.from : '';
    st.to = isDay(r.to) ? r.to : '';
    ['fake', 'smear'].forEach(f => { const v = o && o[f]; st[f] = v === 'hide' ? 'hide' : !!v; });
    syncButton();
    if ((st.fake || st.smear) && !read(CACHE_KEY)) load().catch(() => {});
  }

  window.scrayMisc = { tests, count, hideTest, hiding: () => hiding().length, addPills, clear, get, set };
  // Loaded in the head, before the button is in the page.
  const bind = () => {
    document.getElementById('miscFilterBtn')?.addEventListener('click', open);
    syncButton();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
