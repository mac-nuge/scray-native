// =========================================
// MORE FILTERS (native 15.251)
//
// The funnel button's modal: basket only, recently added, fake MP4, smearing
// MP4. Basket only is the existing basket mode (basket.js). Fake and smearing are
// filter terms like a tag or a studio: they show as pills, and Additive /
// Intersect spans them (getFilteredVideos, randomiser.js).
//
// The dates - Recently added and the date ranges - always narrow, as a score does
// (native 15.272): a file has to pass every one of them, whatever else is picked
// and whichever way Additive / Intersect is set.
//
// Fake and smearing can be hidden too (native 15.266): a hide is an exclude, so
// it takes those files out whatever else is picked.
//
// Recently added is by the created date the phone already holds - the same one
// the Created sort uses - so it needs no server (native 15.252).
//
// Date ranges (native 15.268; several at once since 15.272): each from, to or
// both, by any date the Date sort offers. The days are the phone's own, both ends
// included; a file without that date never matches.
//
// Multi-state (picker 15.186 / native 15.279): several saved states played from
// together, by the shares you give. Its button opens its own page of the modal
// (scray-multi-state.js).
//
// Every choice but the dates is a toggle button like the main page's (native
// 15.272): grey is off, and tapping goes round what it can be.
//
// Fake and smearing come from api.php's filter_flags (browse 15.670): the
// Check MP4s verdicts notmp4 and keyframes. The last answer is kept and used at
// once; a newer one is read in the background when the modal opens.
// =========================================
(function scrayMiscFilters() {
  const CACHE_KEY = 'scray.filters.flags';
  const DAY_CHOICES = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365];   // ⚙️ the buttons
  const newRange = (by) => ({ by: by || 'created', from: '', to: '' });   // from, to: YYYY-MM-DD
  const st = { fake: false, smear: false, days: 0, ranges: [newRange()] };   // fake, smear: false, true (only those) or 'hide'; days 0 = recently added off; ranges: the modal's rows, always one or more
  const FLAG_NAMES = { fake: 'Fake MP4', smear: 'Smearing MP4' };
  let flags = { fake: new Set(), smear: new Set() };
  let loading = null;   // the read under way
  let repaint = () => {};   // the open modal, after a change made outside it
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
  /** What a row asks for: { by, from, to }, the earlier day first whichever box it was put in - or null with no days in it. */
  function rangeOf(r) {
    if (!r.from && !r.to) return null;
    const [from, to] = r.from && r.to && r.from > r.to ? [r.to, r.from] : [r.from, r.to];
    return { by: r.by, from, to };
  }
  /** Every range that's on. */
  const ranges = () => st.ranges.map(rangeOf).filter(Boolean);
  function dropRange(r) {
    st.ranges = st.ranges.filter(x => x !== r);
    if (!st.ranges.length) st.ranges = [newRange()];
  }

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
  const count = () => (st.fake === true ? 1 : 0) + (st.smear === true ? 1 : 0);   // the terms Additive / Intersect spans
  const dates = () => (st.days ? 1 : 0) + ranges().length + (window.scrayMulti?.on() ? 1 : 0);   // the ones that always narrow, and multi-state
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

  /** One test per term that is on. */
  function tests() {
    const out = [];
    if (st.fake === true) out.push(v => flags.fake.has(keyOf(v)));
    if (st.smear === true) out.push(v => flags.smear.has(keyOf(v)));
    return out;
  }

  /** Does this file pass every date that's on? null when none is. */
  function dateTest() {
    const out = [];
    if (st.days) {
      const cut = Date.now() - st.days * 86400000;
      out.push(v => !!v.createdDateTime && new Date(v.createdDateTime).getTime() >= cut);
    }
    ranges().forEach(r => out.push(v => { const d = dayOf(dateOf(v, r.by)); return !!d && (!r.from || d >= r.from) && (!r.to || d <= r.to); }));
    return out.length ? (v) => out.every(t => t(v)) : null;
  }

  function syncButton() {
    const b = document.getElementById('miscFilterBtn');
    if (!b) return;
    b.style.background = (count() || dates() || hiding().length || window.scrayBasketOnly) ? '#007bff' : '#555';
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
    window.scrayMulti?.addPill(container);
    if (st.days) add(`\u{1F552} ${dayText(st.days)}`, () => { st.days = 0; });
    st.ranges.forEach(row => { const r = rangeOf(row); if (r) add(`\u{1F4C5} ${window.scrayDateRangeText(r)}`, () => dropRange(row)); });
    ['fake', 'smear'].forEach(f => { if (st[f]) add((st[f] === 'hide' ? '\u2212 ' : '') + FLAG_NAMES[f], () => { st[f] = false; }, st[f] === 'hide'); });
  }

  function clear() {
    st.fake = st.smear = false;
    st.days = 0;
    window.scrayMulti?.clear();
    st.ranges = [newRange()];
    syncButton();
    repaint();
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
        <div class="misc-filter-toggles">
          <button type="button" class="misc-filter-toggle" data-f="basket"></button>
          <button type="button" class="misc-filter-toggle" data-f="multi"></button>
          ${Object.keys(FLAG_NAMES).map(f => `<button type="button" class="misc-filter-toggle" data-flag="${f}"></button>`).join('')}
        </div>
        <p class="misc-filter-note">Fake and smearing only know files that Check MP4s has checked: one it hasn't is never hidden.</p>
        <div class="misc-filter-head">\u{1F552} Added in the last \u2026 days</div>
        <div class="misc-filter-days">${DAY_CHOICES.map(n => `<button type="button" class="misc-filter-toggle" data-days="${n}" aria-label="${dayText(n)}">${n}</button>`).join('')}</div>
        <div class="misc-filter-head">\u{1F4C5} Dates</div>
        <div class="misc-filter-ranges"></div>
        <button type="button" class="misc-filter-toggle misc-filter-add">+ Add a date filter</button>
        <p class="misc-filter-status"></p>
      </div>`;
    const status = overlay.querySelector('.misc-filter-status');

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

    // The toggle buttons: grey off, blue on, red for a hide.
    const show = (b, text, look) => {
      if (text) b.textContent = text;
      b.classList.toggle('is-on', look === 'on');
      b.classList.toggle('is-hide', look === 'hide');
      b.setAttribute('aria-pressed', String(!!look));
    };
    const basketBtn = overlay.querySelector('[data-f="basket"]');
    const multiBtn = overlay.querySelector('[data-f="multi"]');
    const flagBtns = [...overlay.querySelectorAll('[data-flag]')];
    const dayBtns = [...overlay.querySelectorAll('[data-days]')];
    function paintToggles() {
      basketBtn.disabled = !basketCount;
      show(basketBtn, `\u{1F9FA} Basket only${basketCount ? ` (${basketCount})` : ' (basket is empty)'}`, window.scrayBasketOnly ? 'on' : '');
      multiBtn.hidden = !window.scrayMulti;
      if (window.scrayMulti) show(multiBtn, window.scrayMulti.label(), window.scrayMulti.on() ? 'on' : '');
      flagBtns.forEach(b => {
        const v = st[b.dataset.flag], name = FLAG_NAMES[b.dataset.flag];
        show(b, v === 'hide' ? `No ${name.charAt(0).toLowerCase()}${name.slice(1)}` : v ? `${name} only` : name, v === 'hide' ? 'hide' : v ? 'on' : '');
      });
      dayBtns.forEach(b => show(b, '', st.days === +b.dataset.days ? 'on' : ''));
    }
    paintToggles();
    basketBtn.addEventListener('click', () => { window.scraySetBasketOnly?.(!window.scrayBasketOnly); syncButton(); paintToggles(); });
    const main = overlay.querySelector('.misc-filter-content');
    multiBtn.addEventListener('click', () => { main.hidden = true; window.scrayMulti.open(overlay, () => { main.hidden = false; paintToggles(); }); });
    dayBtns.forEach(b => b.addEventListener('click', () => {
      st.days = st.days === +b.dataset.days ? 0 : +b.dataset.days;   // tapping the one that's on switches it off
      paintToggles();
      refresh();
    }));
    flagBtns.forEach(b => b.addEventListener('click', () => {
      const f = b.dataset.flag;
      st[f] = !st[f] ? true : st[f] === true ? 'hide' : false;
      paintToggles();
      refresh();
      if (st[f] && !read(CACHE_KEY)) readLists();
    }));

    // The date rows. A file has to pass all of them.
    const rows = overlay.querySelector('.misc-filter-ranges');
    function paintRanges() {
      rows.innerHTML = '';
      st.ranges.forEach(r => {
        const row = document.createElement('div');
        row.className = 'misc-filter-range';
        row.innerHTML = `
          <select data-range="by" aria-label="Which date">${dateTypes().map(t => `<option value="${t.key}">${t.label}</option>`).join('')}</select>
          <button type="button" data-range-clear aria-label="Remove this date filter">\u2715</button>
          <label>From<input type="date" data-range="from"></label>
          <label>To<input type="date" data-range="to"></label>`;
        const cross = row.querySelector('[data-range-clear]');
        const paintCross = () => { cross.style.visibility = rangeOf(r) || st.ranges.length > 1 ? '' : 'hidden'; };
        row.querySelectorAll('[data-range]').forEach(el => {
          const k = el.dataset.range;
          el.value = r[k];
          el.addEventListener('change', () => {
            const was = JSON.stringify(rangeOf(r));
            r[k] = k === 'by' || isDay(el.value) ? el.value : '';
            paintCross();
            if (JSON.stringify(rangeOf(r)) !== was) refresh();   // the kind of date alone, with no days yet, changes nothing
          });
        });
        cross.addEventListener('click', () => {
          const was = !!rangeOf(r);
          dropRange(r);
          paintRanges();
          if (was) refresh();
        });
        paintCross();
        rows.appendChild(row);
      });
    }
    paintRanges();
    overlay.querySelector('.misc-filter-add').addEventListener('click', (e) => {
      // The next kind of date that isn't in use yet.
      const next = dateTypes().find(t => !st.ranges.some(r => r.by === t.key));
      st.ranges.push(newRange(next && next.key));
      paintRanges();
      e.currentTarget.scrollIntoView({ block: 'nearest' });
    });

    repaint = () => { if (overlay.isConnected) { paintToggles(); paintRanges(); } };
    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.misc-filter-close').addEventListener('click', close);
    window.scrayEscapeWhileOpen?.(overlay, (e) => { if (e.key === 'Escape') close(); });
    document.body.appendChild(overlay);
  }

  // For a history state (native 15.265, history.js): what's on, and putting it back. The caller redraws the list.
  // The ranges come in one order and once each, so the same ones make the same state however they were put in.
  function get() {
    const seen = new Set();
    const on = ranges().sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
      .filter(r => { const k = JSON.stringify(r); return !seen.has(k) && !!seen.add(k); });
    return { days: st.days, ranges: on, fake: st.fake, smear: st.smear };
  }
  function set(o) {
    st.days = Math.max(0, Math.round(+(o && o.days) || 0));
    st.ranges = ((o && o.ranges) || []).map(r => ({
      by: dateTypes().some(t => t.key === r.by) ? r.by : 'created',
      from: isDay(r.from) ? r.from : '',
      to: isDay(r.to) ? r.to : '',
    })).filter(rangeOf);
    if (!st.ranges.length) st.ranges = [newRange()];
    ['fake', 'smear'].forEach(f => { const v = o && o[f]; st[f] = v === 'hide' ? 'hide' : !!v; });
    syncButton();
    repaint();
    if ((st.fake || st.smear) && !read(CACHE_KEY)) load().catch(() => {});
  }

  /** Runs fn with these in place of what's set, and nothing on screen touched: one of multi-state's states. */
  function during(o, fn) {
    const was = { ...st };
    st.days = Math.max(0, Math.round(+o.days || 0));
    st.ranges = (o.ranges || []).map(r => ({ by: dateTypes().some(t => t.key === r.by) ? r.by : 'created', from: r.from || '', to: r.to || '' }));
    ['fake', 'smear'].forEach(f => { st[f] = o[f] === 'hide' ? 'hide' : !!o[f]; });
    try { return fn(); } finally { Object.assign(st, was); }
  }

  window.scrayMisc = { during, tests, count, dateTest, dates, hideTest, hiding: () => hiding().length, addPills, clear, get, set };
  // Loaded in the head, before the button is in the page.
  const bind = () => {
    document.getElementById('miscFilterBtn')?.addEventListener('click', open);
    syncButton();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
