// =========================================
// MORE FILTERS (native 15.251)
//
// The funnel button's modal: basket only, recently added, fake MP4, smearing
// MP4. Basket only is the existing basket mode (basket.js). The other three are
// filter terms like a tag or a studio: they show as pills, and Additive /
// Intersect spans them (getFilteredVideos, randomiser.js).
//
// What they match comes from api.php's filter_flags (browse 15.670): the
// Check MP4s verdicts (notmp4 = fake, keyframes = smearing) and the videos
// first seen in the catalogue within n days. A phone file that isn't in the
// catalogue is dated by when this phone first saw it. The answer is kept, so
// the filters still work offline with what was last read.
// =========================================
(function scrayMiscFilters() {
  const CACHE_KEY = 'scray.filters.flags';
  const DAYS_KEY = 'scray.filters.days';
  const st = { fake: false, smear: false, days: 0 };   // days 0 = recently added off
  let flags = { fake: new Set(), smear: new Set(), recent: new Set(), days: 0 };

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  function adopt(j) {
    flags = { fake: new Set(j.notmp4 || []), smear: new Set(j.keyframes || []),
              recent: new Set(j.recent || []), days: +j.days || 0 };
  }
  try { adopt(JSON.parse(read(CACHE_KEY) || '{}')); } catch {}

  async function load(days) {
    const j = await window.scrayApiCall('filter_flags', { params: { days } });
    adopt(j);
    write(CACHE_KEY, JSON.stringify({ notmp4: j.notmp4, keyframes: j.keyframes, recent: j.recent, days: j.days }));
  }

  const keyOf = (v) => v.videoKey || (v.filename ? window.scrayVideoKey(v.filename) : '');
  const count = () => (st.fake ? 1 : 0) + (st.smear ? 1 : 0) + (st.days ? 1 : 0);

  /** One test per criterion that is on. */
  function tests() {
    const out = [];
    if (st.fake) out.push(v => flags.fake.has(keyOf(v)));
    if (st.smear) out.push(v => flags.smear.has(keyOf(v)));
    if (st.days) {
      const cut = Date.now() - st.days * 86400000;
      out.push(v => v.inCatalogue === false ? Date.parse(v.first_seen) >= cut : flags.recent.has(keyOf(v)));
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
      p.addEventListener('click', () => { off(); syncButton(); window.scrayRefreshFilters(); });
      container.appendChild(p);
    };
    if (st.days) add(`\u{1F552} Last ${st.days} day${st.days === 1 ? '' : 's'}`, () => { st.days = 0; });
    if (st.fake) add('Fake MP4', () => { st.fake = false; });
    if (st.smear) add('Smearing MP4', () => { st.smear = false; });
  }

  function clear() {
    st.fake = st.smear = false;
    st.days = 0;
    syncButton();
  }

  function open() {
    document.getElementById('miscFilterOverlay')?.remove();
    const basketCount = typeof basketVideos !== 'undefined' ? basketVideos.length : 0;
    const days = st.days || +read(DAYS_KEY) || 7;
    const overlay = document.createElement('div');
    overlay.className = 'tag-selection-overlay';
    overlay.id = 'miscFilterOverlay';
    overlay.innerHTML = `
      <div class="tag-selection-content misc-filter-content">
        <h3>Filters</h3>
        <label class="misc-filter-row"><input type="checkbox" data-f="basket"> <span>\u{1F9FA} Basket only${basketCount ? ` (${basketCount})` : ' (basket is empty)'}</span></label>
        <label class="misc-filter-row"><input type="checkbox" data-f="recent"> <span>\u{1F552} Recently added: last</span>
          <input type="number" class="misc-filter-days" min="1" max="3650" inputmode="numeric" value="${days}"> <span>days</span></label>
        <label class="misc-filter-row"><input type="checkbox" data-f="fake"> <span>Fake MP4</span></label>
        <label class="misc-filter-row"><input type="checkbox" data-f="smear"> <span>Smearing MP4</span></label>
        <p class="misc-filter-note">Fake and smearing only find files that Check MP4s has checked.</p>
        <p class="misc-filter-error"></p>
        <div class="misc-filter-buttons">
          <button type="button" class="misc-filter-cancel">Cancel</button>
          <button type="button" class="misc-filter-apply">Apply</button>
        </div>
      </div>`;
    const box = (f) => overlay.querySelector(`input[data-f="${f}"]`);
    const daysInput = overlay.querySelector('.misc-filter-days');
    box('basket').checked = !!window.scrayBasketOnly;
    box('basket').disabled = !basketCount;
    box('recent').checked = !!st.days;
    box('fake').checked = st.fake;
    box('smear').checked = st.smear;
    daysInput.addEventListener('input', () => { box('recent').checked = !!daysInput.value; });

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.misc-filter-cancel').addEventListener('click', close);
    window.scrayEscapeWhileOpen?.(overlay, (e) => { if (e.key === 'Escape') close(); });

    const applyBtn = overlay.querySelector('.misc-filter-apply');
    applyBtn.addEventListener('click', async () => {
      const error = overlay.querySelector('.misc-filter-error');
      const n = box('recent').checked ? Math.min(3650, Math.max(0, Math.floor(+daysInput.value || 0))) : 0;
      const fake = box('fake').checked, smear = box('smear').checked;
      if (box('recent').checked && !n) { error.textContent = 'Enter a number of days.'; return; }
      if (n) write(DAYS_KEY, String(n));
      if (fake || smear || n) {
        applyBtn.disabled = true;
        applyBtn.textContent = 'Reading…';
        try {
          await load(n);
        } catch (err) {
          // Offline: what was last read will do, if it covers what's asked.
          if (!read(CACHE_KEY) || (n && flags.days !== n)) {
            error.textContent = `Couldn't read the filter lists: ${err.message}`;
            applyBtn.disabled = false;
            applyBtn.textContent = 'Apply';
            return;
          }
        }
        if (!overlay.isConnected) return;   // cancelled while reading
      }
      st.fake = fake; st.smear = smear; st.days = n;
      window.scraySetBasketOnly?.(box('basket').checked);
      close();
      syncButton();
      window.skipSearchScroll = true;
      window.scrayRefreshFilters();
    });
    document.body.appendChild(overlay);
  }

  window.scrayMisc = { tests, count, addPills, clear };
  // Loaded in the head, before the button is in the page.
  const bind = () => {
    document.getElementById('miscFilterBtn')?.addEventListener('click', open);
    syncButton();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
