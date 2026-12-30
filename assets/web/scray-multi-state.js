// =========================================
// MULTI-STATE (picker 15.186 / native 15.279) - the same file in both apps
//
// Two to five saved states played from together. It's in the filter modal
// (scray-filters.js): tick the states and give each its share. X and the other
// random plays choose a state by those shares first, then a video from what it
// matches, so 60 : 40 holds however many videos each has. The list on screen is
// all of them together, each video once.
//
// Each state's own filters and search are worked out by the one filter pass
// (scrayFilterPass, randomiser.js), with the state's picks standing in for the
// page's while it runs. That pass never waits for anything, so nothing else on the
// page can see the stand-ins.
//
// Switching it on clears the filters that were on: the states are the filter.
// Anything set after that narrows all of them. How the list is set up (file
// types, Video / Images, the default excludes) is the page's, unless a state says
// otherwise.
//
// It can be saved as a state itself (picker 15.187 / native 15.280): save and load, below.
//
// Off when the app opens, as every filter is. The ticks and shares are kept on
// the device.
// =========================================
(function scrayMultiState() {
  const KEY = 'scray_multi_state_v1';
  const MIN = 2, MAX = 5;                       // ⚙️ how many states
  const BLANK = { inc: {}, parents: [], kw: [], kwAll: false, intersect: false, q: '', f: {} };
  const states = () => window.scrayHistoryStates;

  let chosen = [];          // [{ sig, w, state }], in the order ticked
  let live = false;
  let starting = false;     // the filters are being cleared for it: that must not switch it off
  let restored = false;
  let masks = new Map();    // file -> which of the chosen states it's in, a bit each
  let counts = [];          // how many files each matched, null until the list has been read
  let repaint = () => {};   // the open panel

  const on = () => live && chosen.length >= MIN;
  const idOf = v => v.oneDriveId ?? v.idFromAPI ?? v.videoKey ?? v.filename;
  const groupKey = v => 'group ' + v.variant_group;
  // A row stands for all its linked copies, so it's in every state one of them is in.
  const maskOf = v => !v ? 0 : v.__multi != null ? v.__multi
    : (masks.get(idOf(v)) || 0) | (v.variant_group ? masks.get(groupKey(v)) || 0 : 0);
  const share = i => { const t = chosen.reduce((a, c) => a + c.w, 0); return t ? chosen[i].w / t : 1 / chosen.length; };
  const ratioText = () => chosen.map(c => c.w).join(' : ');

  function keep() { try { localStorage.setItem(KEY, JSON.stringify(chosen.map(c => ({ sig: c.sig, w: c.w })))); } catch (e) {} }
  /** The ticks from last time, for the states that are still saved. */
  function restore() {
    if (restored) return;
    restored = true;
    let was = [];
    try { was = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) {}
    const saved = states() ? states().saved() : [];
    (Array.isArray(was) ? was : []).forEach(o => {
      const x = saved.find(s => s.state.sig === o.sig);
      if (x && chosen.length < MAX) chosen.push({ sig: o.sig, w: weight(o.w), state: x.state });
    });
  }
  const isMulti = st => !!(st.f && st.f.multi);      // one of these isn't played from inside another
  const weight = n => Math.min(999, Math.max(1, Math.round(Number(n)) || 1));

  // ---------------------------------------------------------------- a state's filters, for one pass

  /** Runs fn with this state's filters in place of the page's, and puts the page's back. fn must not wait for anything. */
  function during(st, fn, { notes = true } = {}) {
    const f = st.f || {}, x = f.x || {}, inc = st.inc || {}, undo = [];
    const swap = (obj, key, val) => { const was = obj[key]; obj[key] = val; undo.push(() => { obj[key] = was; }); };
    const data = (el, key, val) => {
      if (!el || (el.dataset[key] || '') === val) return;
      const had = key in el.dataset, was = el.dataset[key];
      el.dataset[key] = val;
      undo.push(() => { if (had) el.dataset[key] = was; else delete el.dataset[key]; });
    };
    try {
      swap(window, 'commonSelectedTags', new Set(inc.tag || []));
      (window.SCRAY_FACET_CLASSES || []).forEach(k => {
        if (k !== 'filetype') swap(window.scrayFacetFilters, k, new Set(inc[k] || []));
        else if (f.types) swap(window.scrayFacetFilters, k, new Set(f.types));
        swap(window.scrayFacetExcludes, k, new Set(k === 'note' && !notes ? [] : x[k] || []));
      });
      swap(window, 'scrayStudioParentFilter', new Set(st.parents || []));
      swap(window, 'scrayNoteKeywordFilter', new Set(st.kw || []));
      swap(window, 'scrayNoteKeywordIntersect', !!st.kwAll);
      swap(window, 'scrayTagIntersect', !!st.intersect);
      if (f.umb) swap(window, 'scrayTypeUmbrella', { video: !!f.umb.video, image: !!f.umb.image });
      const scores = window.selectedScoreFilters;      // the pass reads this very set, so its contents change, not the set
      if (scores) {
        const was = [...scores];
        const put = l => { scores.clear(); l.forEach(s => scores.add(s)); };
        put((f.score || []).map(Number));
        undo.push(() => put(was));
      }
      const orient = document.getElementById('orientationFilter');
      if (orient) swap(orient, 'value', f.orient || 'any');
      states().toggles.forEach(([key, id]) => {
        const b = document.getElementById(id);
        if (!b) return;
        if ('state' in b.dataset) data(b, 'state', f[key] || 'any'); else data(b, 'active', f[key] === 'only' ? '1' : '0');
      });
      const dates = Array.isArray(f.ranges) ? f.ranges : f.range ? [f.range] : [];
      return window.scrayMisc && window.scrayMisc.during
        ? window.scrayMisc.during({ days: f.days, ranges: dates, fake: f.fake, smear: f.smear }, fn) : fn();
    } finally {
      while (undo.length) undo.pop()();
    }
  }

  /** The page's own filters, without how the list is set up: that's for each state to say, or not. */
  function setupAside(fn) {
    const types = window.scrayFacetFilters.filetype, umb = window.scrayTypeUmbrella;
    window.scrayFacetFilters.filetype = new Set();
    window.scrayTypeUmbrella = { video: true, image: true };
    try { return fn(); } finally { window.scrayFacetFilters.filetype = types; window.scrayTypeUmbrella = umb; }
  }

  /**
   * The list, for getFilteredVideos: what any of the states matches, narrowed by whatever else is set.
   * run(videos, include tags, exclude tags) is the filter pass. Also notes which states each file is in.
   */
  function filter(all, includeTags, excludeTags, run) {
    const notes = !(typeof window.scrayViewMode === 'function' && window.scrayViewMode() === 'bookmarks');   // there, note excludes are for each bookmark (entries, below)
    const base = setupAside(() => run(all, includeTags, []));
    const next = new Map();
    const add = (k, bit) => next.set(k, (next.get(k) || 0) | bit);
    counts = chosen.map((c, i) => {
      const f = c.state.f || {}, off = new Set(f.xoff || []);
      const hide = [...new Set([...(excludeTags || []), ...((f.x || {}).tag || [])])].filter(t => !off.has(t));
      let list = during(c.state, () => run(base, c.state.inc.tag || [], hide), { notes });
      if (c.state.q) { const q = window.parseSearchQuery(c.state.q); list = list.filter(v => window.matchesSearchQuery(v, q)); }
      if (f.basket) { const have = new Set((window.basketVideos || []).map(idOf)); list = list.filter(v => have.has(idOf(v))); }
      list.forEach(v => { add(idOf(v), 1 << i); if (v.variant_group) add(groupKey(v), 1 << i); });
      return list.length;
    });
    masks = next;
    repaint();
    return base.filter(v => masks.has(idOf(v)));
  }

  /** Bookmarks view: only the bookmarks that pass the notes of a state their video is in. */
  function entries(list, passes) {
    if (!on()) return list;
    const bits = list.map(maskOf), got = list.map(() => 0);
    chosen.forEach((c, i) => during(c.state, () => list.forEach((e, n) => { if ((bits[n] & (1 << i)) && passes(e)) got[n] |= 1 << i; })));
    return list.filter((e, n) => { e.__multi = got[n]; return got[n]; });
  }

  // ---------------------------------------------------------------- choosing

  function draw(l) {
    let r = Math.random() * l.reduce((a, o) => a + o.w, 0);
    return l.find(o => (r -= o.w) < 0) || l[l.length - 1];
  }
  const split = (list, videoOf) => chosen.map((c, i) => ({ c, w: c.w, list: list.filter(x => maskOf(videoOf(x)) & (1 << i)) })).filter(o => o.list.length);

  /**
   * What a random play picks from: one state's part of the list, the state chosen by the shares. Off, or for a
   * list that isn't from the filters (the basket), it's the list as it is. build narrows that part with the state's
   * filters in place; a state it leaves nothing of is passed over.
   */
  function deal(list, build = l => l, videoOf = v => v) {
    if (!on() || !list || !list.length) return build(list);
    const left = split(list, videoOf);
    if (!left.length) return build(list);
    while (left.length) {
      const o = draw(left), got = during(o.c.state, () => build(o.list));
      if (got.length) return got;
      left.splice(left.indexOf(o), 1);
    }
    return [];
  }

  /** The whole list in a random order, one after another by the shares. For anything that shuffles a list. */
  function mix(list) {
    const shuffled = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const left = on() ? split(list, v => v) : [];
    if (!left.length) return shuffled(list);
    left.forEach(o => { o.list = shuffled(o.list); });
    const seen = new Set(), out = [];
    while (left.length) {
      const o = draw(left);
      let v = o.list.pop();
      while (v && seen.has(v)) v = o.list.pop();
      if (v) { seen.add(v); out.push(v); }
      if (!o.list.length) left.splice(left.indexOf(o), 1);
    }
    return out;
  }

  // ---------------------------------------------------------------- on and off

  function refresh() { window.skipPanelAutoOpen = true; window.scrayRefreshFilters?.(); repaint(); }
  function start() {
    if (live || chosen.length < MIN) return;
    live = true;
    counts = [];
    starting = true;
    try { states().apply(BLANK); } finally { starting = false; }      // reads the list again itself
    repaint();
  }
  /** Off, without reading the list again: whoever calls this does. */
  function clear() { if (starting || !live) return; live = false; counts = []; masks = new Map(); repaint(); }
  function stop() { if (!live) return; clear(); refresh(); }

  function toggleState(st) {
    const i = chosen.findIndex(c => c.sig === st.sig);
    if (i >= 0) chosen.splice(i, 1);
    else if (chosen.length < MAX) {      // an even share of what's there, so 60 : 40 becomes 60 : 40 : 50
      const w = chosen.length ? weight(chosen.reduce((a, c) => a + c.w, 0) / chosen.length) : 1;
      chosen.push({ sig: st.sig, w, state: st });
    } else return;
    keep();
    counts = [];
    if (chosen.length < MIN) stop(); else if (live) refresh(); else start();
    repaint();
  }
  function setWeight(sig, w) {
    const c = chosen.find(o => o.sig === sig);
    if (!c || c.w === w) return;
    c.w = w;
    keep();
    window.updateFloatingTagPillsFromCommon?.();   // the pill says the shares; the list itself is the same
    repaint();
  }

  // ---------------------------------------------------------------- saved as a state

  /** What makes a state, but its sort, and nothing that's empty: the same one however it has been stored. */
  function bare(st) {
    const o = {};
    if (Object.keys(st.inc || {}).length) o.inc = st.inc;
    ['parents', 'kw'].forEach(k => { if ((st[k] || []).length) o[k] = st[k]; });
    ['kwAll', 'intersect'].forEach(k => { if (st[k]) o[k] = true; });
    if (st.q) o.q = st.q;
    if (Object.keys(st.f || {}).length) o.f = st.f;
    return o;
  }
  /** Multi-state as part of a state (history.js, f.multi), or null when it's off. In one order, so the same ones make the same state. */
  const save = () => (on() ? chosen.map(c => ({ w: c.w, st: bare(c.state) })).sort((a, b) => (JSON.stringify(a.st) < JSON.stringify(b.st) ? -1 : 1)) : null);
  /** Puts that back and switches it on. Whoever calls this reads the list again. */
  function load(l) {
    restored = true;
    const saved = states() ? states().saved().filter(x => !isMulti(x.state)) : [];
    chosen = l.slice(0, MAX).map(o => {
      const st = { inc: {}, parents: [], kw: [], kwAll: false, intersect: false, q: '', f: {}, ...o.st }, is = JSON.stringify(bare(st));
      const x = saved.find(s => JSON.stringify(bare(s.state)) === is);
      return { sig: x ? x.state.sig : states().sig(st), w: weight(o.w), state: x ? x.state : st };
    });
    live = true;
    counts = [];
    keep();
    repaint();
  }

  // ---------------------------------------------------------------- the panel, inside the filter modal

  function open(overlay, back) {
    restore();
    const el = document.createElement('div');
    el.className = 'tag-selection-content misc-filter-content multi-state';
    el.innerHTML = `
      <button type="button" class="multi-state-back">\u2039 Filters</button>
      <button type="button" class="misc-filter-close" aria-label="Close">\u2715</button>
      <h3>\u{1F3B2} Multi-state</h3>
      <p class="misc-filter-note">Tick ${MIN} to ${MAX} saved states. X and the other random plays pick between them by the shares you give.</p>
      <div class="multi-state-foot">
        <button type="button" class="misc-filter-toggle" data-m="on"></button>
        <button type="button" class="misc-filter-toggle" data-m="even">Even shares</button>
        <button type="button" class="misc-filter-toggle" data-m="play">\u25B6 Play one</button>
      </div>
      <p class="misc-filter-status"></p>
      <div class="multi-state-list"></div>`;
    const list = el.querySelector('.multi-state-list'), status = el.querySelector('.misc-filter-status');
    const btn = k => el.querySelector(`[data-m="${k}"]`);
    let rows = [], loading = true, failed = '';

    /** Every saved state, and any that's ticked but no longer saved. */
    const all = () => { const l = states().saved().map(x => x.state).filter(s => !isMulti(s)); return chosen.filter(c => !l.some(s => s.sig === c.sig)).map(c => c.state).concat(l); };

    function build() {
      list.innerHTML = '';
      rows = all().map(st => {
        const row = document.createElement('div');
        row.className = 'multi-state-row';
        row.innerHTML = `<button type="button" class="multi-state-pick"><span class="multi-state-tick" aria-hidden="true"></span><span class="multi-state-pills"></span></button>
          <div class="multi-state-share"><button type="button" data-by="-1" aria-label="Less of this one">\u2212</button><input type="number" inputmode="numeric" min="1" max="999" aria-label="Its share"><button type="button" data-by="1" aria-label="More of this one">+</button><b></b><span></span></div>`;
        const pills = row.querySelector('.multi-state-pills');
        states().pills(st).forEach(([kind, text]) => { const p = document.createElement('span'); p.className = `history-state-pill hsp-${kind}`; p.textContent = text; pills.appendChild(p); });
        const num = row.querySelector('input'), at = () => chosen.find(c => c.sig === st.sig);
        row.querySelector('.multi-state-pick').addEventListener('click', () => toggleState(st));
        row.querySelectorAll('[data-by]').forEach(b => b.addEventListener('click', () => {
          const c = at(); if (!c) return;
          const step = chosen.reduce((a, o) => a + o.w, 0) >= 20 ? 5 : 1;      // ⚙️ 60 : 40 goes in fives, 2 : 1 in ones
          setWeight(st.sig, weight(c.w + step * b.dataset.by));
        }));
        num.addEventListener('input', () => { if (num.value !== '') setWeight(st.sig, weight(num.value)); });
        num.addEventListener('blur', () => { const c = at(); if (c) num.value = c.w; });
        list.appendChild(row);
        return { st, row, num };
      });
      if (!rows.length) {
        const p = document.createElement('p');
        p.className = 'misc-filter-note';
        p.textContent = loading ? 'Loading\u2026' : failed ? `Couldn't read the saved states: ${failed}` : 'No saved states yet. In History > States, tap \u2606 on one, or save what\'s set now in Saved.';
        list.appendChild(p);
      }
      paint();
    }
    function paint() {
      rows.forEach(({ st, row, num }) => {
        const i = chosen.findIndex(c => c.sig === st.sig), pick = row.querySelector('.multi-state-pick');
        row.classList.toggle('is-on', i >= 0);
        pick.setAttribute('aria-pressed', String(i >= 0));
        pick.disabled = i < 0 && chosen.length >= MAX;
        if (i < 0) return;
        if (num !== document.activeElement) num.value = chosen[i].w;
        row.querySelector('b').textContent = `${Math.round(share(i) * 100)}%`;
        row.querySelector('.multi-state-share > span').textContent = !on() || counts[i] == null ? '' : counts[i] ? `${counts[i].toLocaleString()} file${counts[i] === 1 ? '' : 's'}` : 'nothing matches';
      });
      const b = btn('on');
      b.textContent = on() ? 'On: tap to stop' : 'Switch on';
      b.classList.toggle('is-on', on());
      b.disabled = chosen.length < MIN;
      btn('even').disabled = chosen.length < MIN || chosen.every(c => c.w === chosen[0].w);
      btn('play').disabled = !on() || (counts.length > 0 && !counts.some(n => n));
      status.textContent = chosen.length === 1 ? 'Tick one more.' : chosen.length >= MAX ? `${MAX} is the most.` : '';
    }
    repaint = () => { if (el.isConnected) paint(); };

    btn('on').addEventListener('click', () => { if (on()) stop(); else start(); });
    btn('even').addEventListener('click', () => { chosen.forEach(c => { c.w = 1; }); keep(); window.updateFloatingTagPillsFromCommon?.(); paint(); });
    btn('play').addEventListener('click', () => { overlay.remove(); document.getElementById('playRandomFilteredBtn')?.click(); });
    el.querySelector('.multi-state-back').addEventListener('click', () => { el.remove(); back(); });
    el.querySelector('.misc-filter-close').addEventListener('click', () => overlay.remove());
    overlay.appendChild(el);
    build();
    states().pullSaved().then(e => { loading = false; failed = e || ''; if (el.isConnected && !el.contains(document.activeElement?.closest?.('input'))) build(); });
  }

  /** Its pill in the floating bar. Tap it to switch multi-state off. */
  function addPill(container) {
    if (!on()) return;
    const p = document.createElement('span');
    p.className = 'floating-tag-pill floating-tag-misc';
    p.textContent = `\u{1F3B2} ${ratioText()}`;
    p.title = `Multi-state: ${chosen.length} saved states - click to stop`;
    p.addEventListener('click', stop);
    container.appendChild(p);
  }

  window.scrayMulti = {
    on, save, load, filter, entries, deal, mix, open, addPill, clear, stop,
    label: () => (on() ? `\u{1F3B2} Multi-state (${ratioText()})` : '\u{1F3B2} Multi-state'),
    state: () => ({ on: on(), chosen: chosen.map(c => ({ sig: c.sig, w: c.w })), counts: counts.slice() }),
  };
})();
