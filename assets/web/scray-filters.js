// =========================================
// MORE FILTERS (native 15.251)
//
// The funnel button's modal: basket only, recently added, fake MP4, smearing
// MP4. Basket only is the existing basket mode (basket.js). The other three are
// filter terms like a tag or a studio: they show as pills, and Additive /
// Intersect spans them (getFilteredVideos, randomiser.js).
//
// Recently added is by the created date the phone already holds - the same one
// the Created sort uses - so it needs no server (native 15.252).
//
// Fake and smearing come from api.php's filter_flags (browse 15.670): the
// Check MP4s verdicts notmp4 and keyframes. The last answer is kept and used at
// once; a newer one is read in the background when the modal opens.
// =========================================
(function scrayMiscFilters() {
  const CACHE_KEY = 'scray.filters.flags';
  const DAY_CHOICES = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365];   // ⚙️ the dropdown
  const st = { fake: false, smear: false, days: 0 };   // days 0 = recently added off
  let flags = { fake: new Set(), smear: new Set() };
  let loading = null;   // the read under way
  const dayText = (n) => `Last ${n} day${n === 1 ? '' : 's'}`;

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
  const count = () => (st.fake ? 1 : 0) + (st.smear ? 1 : 0) + (st.days ? 1 : 0);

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

  /** One test per criterion that is on. */
  function tests() {
    const out = [];
    if (st.fake) out.push(v => flags.fake.has(keyOf(v)));
    if (st.smear) out.push(v => flags.smear.has(keyOf(v)));
    if (st.days) {
      const cut = Date.now() - st.days * 86400000;
      out.push(v => !!v.createdDateTime && new Date(v.createdDateTime).getTime() >= cut);
    }
    return out;
  }

  function syncButton() {
    const b = document.getElementById('miscFilterBtn');
    if (!b) return;
    b.style.background = (count() || window.scrayBasketOnly) ? '#007bff' : '#555';
    b.style.color = '#fff';
  }

  /** The pills, into the floating bar (randomiser.js). The basket's own 🧺 pill is already there. */
  function addPills(container) {
    syncButton();
    const add = (text, off) => {
      const p = document.createElement('span');
      p.className = 'floating-tag-pill floating-tag-misc';
      p.textContent = text;
      p.title = 'Click to remove this filter';
      p.addEventListener('click', () => { off(); refresh(); });
      container.appendChild(p);
    };
    if (st.days) add(`\u{1F552} ${dayText(st.days)}`, () => { st.days = 0; });
    if (st.fake) add('Fake MP4', () => { st.fake = false; });
    if (st.smear) add('Smearing MP4', () => { st.smear = false; });
  }

  function clear() {
    st.fake = st.smear = false;
    st.days = 0;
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
        <label class="misc-filter-row"><input type="checkbox" data-f="fake"> <span>Fake MP4</span></label>
        <label class="misc-filter-row"><input type="checkbox" data-f="smear"> <span>Smearing MP4</span></label>
        <p class="misc-filter-note">Fake and smearing only find files that Check MP4s has checked.</p>
        <p class="misc-filter-status"></p>
      </div>`;
    const box = (f) => overlay.querySelector(`input[data-f="${f}"]`);
    const days = overlay.querySelector('.misc-filter-days');
    const status = overlay.querySelector('.misc-filter-status');
    box('basket').checked = !!window.scrayBasketOnly;
    box('basket').disabled = !basketCount;
    box('fake').checked = st.fake;
    box('smear').checked = st.smear;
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
    const flag = (f) => box(f).addEventListener('change', (e) => {
      st[f] = e.target.checked;
      refresh();
      if (st[f] && !read(CACHE_KEY)) readLists();
    });
    flag('fake');
    flag('smear');

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.misc-filter-close').addEventListener('click', close);
    window.scrayEscapeWhileOpen?.(overlay, (e) => { if (e.key === 'Escape') close(); });
    document.body.appendChild(overlay);
  }

  // For a history state (native 15.265, history.js): what's on, and putting it back. The caller redraws the list.
  const get = () => ({ days: st.days, fake: st.fake, smear: st.smear });
  function set(o) {
    st.days = Math.max(0, Math.round(+(o && o.days) || 0));
    st.fake = !!(o && o.fake);
    st.smear = !!(o && o.smear);
    syncButton();
    if ((st.fake || st.smear) && !read(CACHE_KEY)) load().catch(() => {});
  }

  window.scrayMisc = { tests, count, addPills, clear, get, set };
  // Loaded in the head, before the button is in the page.
  const bind = () => {
    document.getElementById('miscFilterBtn')?.addEventListener('click', open);
    syncButton();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
