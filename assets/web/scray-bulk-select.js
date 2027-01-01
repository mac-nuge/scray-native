// ===== scray-bulk-select.js =====
//
// Bulk actions on the main list (picker 13.201 / native 13.199).
//
// picker 13.203 / native 13.201: bulk select is now a MODE. The yellow Bulk
// button in the corner row (the sort row until picker 15.177 / native 15.264) turns it on and shows the action bar;
// while it is on, a tap anywhere on a line selects it (the line goes yellow)
// and a short hold then drag down takes a run of lines in one go. Turning it
// off deselects everything, and so does the sort row's Clear. Tapping the
// number or studio no longer selects anything outside the mode.
//
// On a phone the hold is what tells a drag-select from a scroll: move straight
// away and the list scrolls as usual; hold still for a moment first and the
// drag selects instead. A mouse drags straight away - it never scrolls.
//
// Deliberately NOT part of scrayBuildListRow: the rows are rebuilt constantly
// (pagination, variants, a re-filter), so this hangs off the containers
// instead. Selection is kept by video id, and a MutationObserver re-paints
// rows as they come back. Nothing in render.js had to change.
//
// The history and basket lists have their own tick on the number (cfg.select).
// History is not in SCRAY_BULK_LISTS, so those two never meet.
//
// native 15.277: the basket takes part too. While the mode is on its lines
// select exactly as the main list's do, into the same selection, and its folder
// lines get Select folder. A tap on a line never reaches the basket's own tick
// or drag-to-reorder (a folder group's line still drags). Over the fullscreen
// player the bar is hidden, so the basket there behaves as usual.
//
// picker 15.117 / native 15.139: a bulk ohash (fingerprint) check against Stash
// - the same quick lookup the Stash modal does on open - matching the ones
// Stash knows. The files it matched are unticked, the rest stay selected.
// picker 15.119 / native 15.141: no button of its own - S asks which: Quick
// check (that ohash check) or Manual edit (the Stash details form).
//
// picker 15.138 / native 15.182: a "misc <100mb" folder line has a Select
// folder button (render.js) while the mode is on - it ticks every file in the
// folder through scrayBulkSelection.setVideos, so the bar's actions then apply
// to the folder. Every change to the mode or the ticks fires 'scray-bulk-change'
// on document, which the folder lines listen to for their button's wording.

(function scrayBulkSelect() {
  if (window.__scrayBulkSelectBound) return;
  window.__scrayBulkSelectBound = true;

  // ⚙️ Which lists take part: the main list and the basket.
  const SCRAY_BULK_LISTS = ['taggedVideosContainer', 'basketList'];
  // ⚙️ Gap between the action bar and the corner buttons it sits above.
  const BAR_GAP_PX = 8;
  // ⚙️ How long a finger has to rest on a line before a drag selects rather
  //    than scrolls, and how far it may wander in that time.
  const HOLD_MS = 220;
  const SLOP_PX = 8;
  // ⚙️ Drag this close to the top or bottom of the screen and the list
  //    scrolls on by itself, so a run can go past what's on screen.
  const EDGE_PX = 70;
  const EDGE_SPEED = 14;           // px per frame at the very edge

  /** id -> video, so an action still has the file after a re-render. */
  const selected = new Map();
  let bulkOn = false;
  /** The drag in progress: { adding } - whether it selects or deselects. */
  let drag = null;
  /** A touch that has not yet shown whether it is a tap, a hold or a scroll. */
  let pending = null;
  let lastPoint = null;
  let edgeRaf = 0;
  let bar = null;
  let ohashBusy = false;           // a bulk ohash check is running
  let scoreBusy = false;           // scores are being saved

  const containers = () => SCRAY_BULK_LISTS
    .map(id => document.getElementById(id))
    .filter(Boolean);

  const idOf = (video) => String(video?.oneDriveId ?? video?.idFromAPI ?? '');

  /** The file line under el, while the mode is on - or null. */
  const rowOf = (el) => {
    if (!bulkOn) return null;
    const li = el?.closest?.('li.lc-row');
    if (!li || !li._scrayVideo) return null;            // group lines have no file
    const host = li.closest('#' + SCRAY_BULK_LISTS.join(', #'));
    if (!host) return null;
    // A basket opened over the fullscreen player has no bar to act with.
    const cl = document.body.classList;
    if (host.id === 'basketList' && cl.contains('fullscreen-active') && !cl.contains('fls-peek')) return null;
    return li;
  };

  // ---------------------------------------------------------------- painting

  function paintRow(li) {
    const on = selected.has(idOf(li._scrayVideo));
    li.classList.toggle('lc-bulk-selected', on);
  }

  function paintAll() {
    containers().forEach(c => {
      c.querySelectorAll('li.lc-row').forEach(li => { if (li._scrayVideo) paintRow(li); });
    });
    paintBar();
  }

  // ---------------------------------------------------------------- the mode

  function setBulkMode(on) {
    bulkOn = !!on;
    document.body.classList.toggle('scray-bulk-mode', bulkOn);
    const btn = document.getElementById('bulkModeBtn');
    if (btn) {
      btn.classList.toggle('active', bulkOn);
      btn.setAttribute('aria-pressed', bulkOn ? 'true' : 'false');
    }
    cancelGesture();
    if (!bulkOn) selected.clear();
    paintAll();
  }

  // ---------------------------------------------------------------- the bar

  const BIN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

  function ensureBar() {
    if (bar && bar.isConnected) return bar;
    bar = document.createElement('div');
    bar.id = 'bulkActionBar';
    bar.hidden = true;
    bar.innerHTML = `
      <span class="bulk-count" id="bulkCount">0</span>
      <button type="button" class="bulk-btn bulk-all" data-bulk="all" title="Select every file in the list">Select all</button>
      <button type="button" class="bulk-btn bulk-basket" data-bulk="basket" title="Add to the basket">B</button>
      <button type="button" class="bulk-btn bulk-refresh" data-bulk="refresh" title="Refresh data">Ref</button>
      <button type="button" class="bulk-btn bulk-score" data-bulk="score" title="Score: one score for all the selected files" aria-label="Score">\u2605</button>
      <button type="button" class="bulk-btn bulk-stash" data-bulk="stash" title="Stash: quick ohash check, or edit the details by hand">S</button>
      <button type="button" class="bulk-btn bulk-convert" data-bulk="convert" title="Convert to MP4 (files on the Hetzner box)">MP4</button>
      <button type="button" class="bulk-btn bulk-upload" data-bulk="upload" title="Upload the files that are only on this phone to the library">⬆︎</button>
      <button type="button" class="bulk-btn bulk-rename" data-bulk="rename" title="Rename: use the suggested names, with or without the parent, or type your own">\u270E</button>
      <button type="button" class="bulk-btn bulk-download" data-bulk="download" title="Download the selected files to this phone">⬇</button>
      <button type="button" class="bulk-btn bulk-move" data-bulk="move" title="Move the selected files to one folder">Move</button>
      <button type="button" class="bulk-btn bulk-delete" data-bulk="delete" title="Delete" aria-label="Delete">${BIN_SVG}</button>
      <button type="button" class="bulk-btn bulk-clear" data-bulk="close" title="Turn bulk select off">✕</button>`;
    bar.addEventListener('click', (e) => {
      const what = e.target?.closest?.('[data-bulk]')?.dataset?.bulk;
      if (!what) return;
      e.preventDefault();
      e.stopPropagation();
      runAction(what);
    });
    document.body.appendChild(bar);
    return bar;
  }

  /**
   * Sit just above the corner buttons, whatever height that stack is.
   *
   * Measured as a HEIGHT and added to the corner stack's own bottom offset,
   * not as a distance from the top of the window (picker 13.202 / native
   * 13.200). The first version read getBoundingClientRect().top, which is 0
   * while the stack is hidden or not laid out yet - and a bottom of nearly
   * the window's height put the bar up under the Dynamic Island.
   */
  function placeBar() {
    if (!bar) return;
    const corner = document.getElementById('cornerButtons');
    const h = corner ? corner.offsetHeight : 0;
    // A sane height when the stack is hidden, so the bar still clears it
    // when it comes back.
    const clearance = (h > 0 ? h : 90) + BAR_GAP_PX;
    bar.style.bottom = `calc(env(safe-area-inset-bottom, 0px) + 10px + ${Math.round(clearance)}px)`;
  }

  function paintBar() {
    const n = selected.size;
    ensureBar();
    bar.hidden = !bulkOn;
    // The folder lines' Select folder buttons follow the mode and the ticks.
    try { document.dispatchEvent(new CustomEvent('scray-bulk-change')); } catch (e) { /* cosmetic */ }
    if (!bulkOn) return;
    const count = bar.querySelector('#bulkCount');
    if (count) count.textContent = String(n);
    const all = bar.querySelector('.bulk-all');
    if (all) {
      const everything = wholeListSelected();
      all.textContent = everything ? 'Select none' : 'Select all';
    }
    bar.querySelectorAll('.bulk-basket, .bulk-refresh, .bulk-score, .bulk-stash, .bulk-upload, .bulk-rename, .bulk-move, .bulk-download, .bulk-delete')
      .forEach(b => { b.disabled = n === 0 || (b.classList.contains('bulk-stash') && ohashBusy) || (b.classList.contains('bulk-score') && scoreBusy); });
    placeBar();
  }

  // ---------------------------------------------------------------- select

  function setSelected(li, on) {
    const video = li._scrayVideo;
    const id = idOf(video);
    if (!id) return;
    if (on) selected.set(id, video); else selected.delete(id);
    // Every row for this file, not just the one under the finger: a linked
    // variant can be on screen twice.
    containers().forEach(c => {
      c.querySelectorAll('li.lc-row').forEach(row => {
        if (row._scrayVideo && idOf(row._scrayVideo) === id) paintRow(row);
      });
    });
    paintBar();
  }

  function clearSelection() {
    selected.clear();
    paintAll();
  }
  const clearSelectionAll = clearSelection;

  /** Every file in the current list - all pages, not just what's drawn. */
  function listVideos() {
    const ps = window.paginationState;
    const list = (ps && Array.isArray(ps.allVideos)) ? ps.allVideos : [];
    return list.filter(v => v && idOf(v));
  }

  /** Every file of the main list is ticked, whatever else (basket) is too. */
  function wholeListSelected() {
    const all = listVideos();
    return all.length > 0 && all.every(v => selected.has(idOf(v)));
  }

  function selectAll() {
    const all = listVideos();
    if (wholeListSelected()) { clearSelection(); return; }
    all.forEach(v => selected.set(idOf(v), v));
    // Anything on screen the list array doesn't know about (it shouldn't
    // happen, but a half-finished render would otherwise look unselected).
    // The main list ONLY (picker 15.190 / native 15.288): this went over every bulk
    // list, so once the basket was one of them it ticked the whole basket too,
    // and a Delete then took those files as well.
    document.getElementById('taggedVideosContainer')?.querySelectorAll('li.lc-row').forEach(li => {
      if (li._scrayVideo && idOf(li._scrayVideo)) selected.set(idOf(li._scrayVideo), li._scrayVideo);
    });
    paintAll();
  }

  // ---------------------------------------------------------------- gestures
  //
  // Touch and mouse are handled apart. A touch has to leave scrolling alone
  // unless it has been held still first; a mouse never scrolls by dragging,
  // so it selects from the first move.
  //
  // Everything is on the capture phase at document, so while the mode is on
  // the line's own handlers - open, long-press menu, swipe (render.js) -
  // never hear about the touch at all. elementFromPoint rather than
  // pointerenter, because a touch is held by the element it started on.

  function dragTo(x, y) {
    lastPoint = { x, y };
    const li = rowOf(document.elementFromPoint(x, y));
    if (!li) return;
    if (selected.has(idOf(li._scrayVideo)) !== drag.adding) setSelected(li, drag.adding);
  }

  function startDrag(li) {
    const adding = !selected.has(idOf(li._scrayVideo));
    drag = { adding, list: li.closest('#' + SCRAY_BULK_LISTS.join(', #')) };
    setSelected(li, adding);
  }

  function cancelGesture() {
    if (pending?.timer) clearTimeout(pending.timer);
    pending = null;
    drag = null;
    lastPoint = null;
    if (edgeRaf) cancelAnimationFrame(edgeRaf);
    edgeRaf = 0;
  }

  /** What scrolls the list - the nearest scrolling box, else the page. */
  function scrollerFor(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  function edgeLoop() {
    edgeRaf = 0;
    if (!drag || !lastPoint) return;
    // The edges are those of what scrolls: the basket panel stops short of the
    // screen's top and bottom. The page's own edges are the screen's.
    const sc = scrollerFor(drag.list);
    const page = sc === document.scrollingElement || sc === document.documentElement;
    const box = page ? null : sc.getBoundingClientRect();
    const top = box ? Math.max(0, box.top) : 0;
    const bottom = box ? Math.min(window.innerHeight, box.bottom) : window.innerHeight;
    const above = lastPoint.y - top, below = bottom - lastPoint.y;
    let dy = 0;
    if (above < EDGE_PX) dy = -EDGE_SPEED * Math.min(1, 1 - above / EDGE_PX);
    else if (below < EDGE_PX) dy = EDGE_SPEED * Math.min(1, 1 - below / EDGE_PX);
    if (dy) {
      sc.scrollTop += Math.round(dy) || Math.sign(dy);
      dragTo(lastPoint.x, lastPoint.y);
    }
    edgeRaf = requestAnimationFrame(edgeLoop);
  }

  function kickEdge() { if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeLoop); }

  // --- touch

  document.addEventListener('touchstart', (e) => {
    if (!bulkOn) return;
    const li = rowOf(e.target);
    if (!li) return;
    e.stopPropagation();             // no swipe tray, no long-press menu
    cancelGesture();
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    pending = { li, x0: t.clientX, y0: t.clientY, moved: false, timer: 0 };
    pending.timer = setTimeout(() => {
      if (!pending || pending.moved) return;
      const p = pending;
      pending = null;
      startDrag(p.li);
      lastPoint = { x: p.x0, y: p.y0 };
      try { navigator.vibrate?.(10); } catch (_) {}
    }, HOLD_MS);
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!bulkOn) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    if (drag) {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();   // selecting, not scrolling
      dragTo(t.clientX, t.clientY);
      kickEdge();
      return;
    }
    if (pending && !pending.moved) {
      if (Math.abs(t.clientX - pending.x0) > SLOP_PX || Math.abs(t.clientY - pending.y0) > SLOP_PX) {
        // Moved before the hold - it's a scroll. Leave it to the browser.
        clearTimeout(pending.timer);
        pending.moved = true;
      }
    }
  }, { capture: true, passive: false });

  document.addEventListener('touchend', (e) => {
    if (!bulkOn) return;
    if (pending && !pending.moved) {
      // A plain tap: flip that one line.
      const li = pending.li;
      cancelGesture();
      setSelected(li, !selected.has(idOf(li._scrayVideo)));
      if (e.cancelable) e.preventDefault();   // no synthetic click behind it
      e.stopPropagation();
      return;
    }
    if (drag) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }
    cancelGesture();
  }, { capture: true, passive: false });

  document.addEventListener('touchcancel', () => { cancelGesture(); }, { capture: true });

  // --- mouse

  document.addEventListener('mousedown', (e) => {
    if (!bulkOn || e.button !== 0) return;
    if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
    const li = rowOf(e.target);
    if (!li) return;
    e.preventDefault();              // no text selection while dragging
    e.stopPropagation();
    startDrag(li);
  }, true);

  document.addEventListener('mousemove', (e) => {
    if (!drag || pending) return;
    if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
    dragTo(e.clientX, e.clientY);
    kickEdge();
  }, true);

  document.addEventListener('mouseup', () => { if (drag && !pending) cancelGesture(); }, true);

  // While the mode is on, a line does nothing but select: no open, no play,
  // no link, no menu. Capture phase, so it never reaches the line's handlers.
  document.addEventListener('click', (e) => {
    if (rowOf(e.target)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('contextmenu', (e) => {
    if (rowOf(e.target)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------------------------------------------------------------- actions

  function say(message, colour) {
    if (typeof window.showSyncConfirmation === 'function') window.showSyncConfirmation(message, colour);
    else console.log('[bulk]', message);
  }

  // given (picker 15.151 / native 15.211): a folder line's swipe runs an action
  // on its own files. The ticks in bulk select are then left alone.
  async function runAction(what, given) {
    if (what === 'close') { setBulkMode(false); return; }
    if (what === 'all') { selectAll(); return; }

    const videos = given ? given.filter(v => v && idOf(v)) : [...selected.values()];
    if (!videos.length) return;
    const clearSelection = given ? () => {} : clearSelectionAll;

    if (what === 'basket') {
      if (typeof window.addToBasket !== 'function') { alert('The basket is not available here.'); return; }
      // addToBasket already ignores a file that's in there, so the count
      // comes from the basket itself rather than from a second check here.
      const before = Array.isArray(window.basketVideos) ? window.basketVideos.length : 0;
      videos.forEach(v => window.addToBasket({
        ...v,
        oneDriveId: v.oneDriveId ?? v.idFromAPI,
        driveId: v.driveId ?? null
      }));
      const added = (Array.isArray(window.basketVideos) ? window.basketVideos.length : 0) - before;
      if (typeof window.updateBasketHighlights === 'function') window.updateBasketHighlights();
      say(`✅ Added ${added} to the basket${added !== videos.length ? ` (${videos.length - added} already in it)` : ''}`);
      clearSelection();
      return;
    }

    if (what === 'refresh') {
      if (typeof window.refreshVideoFromDb !== 'function') { alert('Refresh is not available here.'); return; }
      // A folder swipe's run counts in its toast instead - the bar's count is the ticks'.
      const count = given ? null : bar?.querySelector('#bulkCount');
      let done = 0, failed = 0;
      for (const v of videos) {
        try {
          await window.refreshVideoFromDb(v, { silent: true });
          if (typeof window.refreshAfterDbPull === 'function') await window.refreshAfterDbPull(v);
          done++;
        } catch (err) {
          console.warn('[bulk] refresh failed for', v.filename, err);
          failed++;
        }
        if (count) count.textContent = `${done + failed}/${videos.length}`;
      }
      say(failed ? `⚠️ Refreshed ${done}, ${failed} failed` : `✅ Refreshed ${done}`, failed ? '#c0392b' : undefined);
      clearSelection();
      return;
    }

    // Score (native 15.263): one score for every selected file, or clear them all.
    if (what === 'score') {
      if (scoreBusy) return;
      if (typeof window.applyVideoScores !== 'function') { alert('Scoring is not available here.'); return; }
      const pick = await askScore(videos);
      if (pick === undefined) return;
      await scoreAll(videos, pick, given ? null : bar?.querySelector('#bulkCount'));
      return;
    }

    if (what === 'stash') {
      const pick = await askStashMode(videos.length);
      if (pick === 'quick') await bulkOhashCheck(videos);
      else if (pick === 'manual') await openBulkStash(videos, !!given);
      // Native 15.160: the hunt's bulk check over the ticked files - StashDB's
      // search on each name, the best scene for each, the sorts and filters,
      // Tick 90+, Match ticked, and 🔎 for one file's full search.
      else if (pick === 'search') {
        if (!window.scrayStashHunt || typeof window.scrayStashHunt.openBulkFor !== 'function') { alert('Search is not available here.'); return; }
        await window.scrayStashHunt.openBulkFor(videos);
      }
      return;
    }

    // Convert to MP4 (picker 15.88 / native 15.105, scray-convert-bulk.js):
    // the box files among the selection, one set of settings for all.
    if (what === 'convert') {
      const conv = window.scrayConvert, bulk = window.scrayConvertBulk;
      if (!conv || !bulk) { alert('Convert is not available here.'); return; }
      const box = videos.filter(v => conv.appAvailability(v).ok);
      const left = videos.length - box.length;
      if (!box.length) { say('⚠️ Only files on the Hetzner box can be converted', '#c0392b'); return; }
      if (left) say(`${left} not on the Hetzner box left out`);
      if (box.length === 1) conv.forApp(box[0]);
      else bulk.forApp(box, { onQueued: () => clearSelection() });
      return;
    }

    // Upload (native 15.155, scray-upload.js - Native only): the files among
    // the selection that exist only on this phone (or are catalogued with no
    // copy in OneDrive or on the box), ticked in the Upload sheet, which then
    // asks for the destination as usual. The rest are left out.
    if (what === 'upload') {
      if (typeof window.scrayShowUploadSheet !== 'function' || typeof window.scrayIsPhoneOnly !== 'function') {
        alert('Upload is not available here.'); return;
      }
      const phone = videos.filter(v => window.scrayIsPhoneOnly(v));
      if (!phone.length) { say('⚠️ None of the selected files are only on this phone', '#c0392b'); return; }
      const left = videos.length - phone.length;
      if (left) say(`${left} already in the library left out`);
      window.scrayShowUploadSheet(phone);
      return;
    }

    // Rename (native 15.159, scray-bulk-rename.js): a row per file with the
    // suggested name, with or without the parent, each still editable.
    if (what === 'rename') {
      if (typeof window.scrayShowBulkRename !== 'function') { alert('Rename is not available here.'); return; }
      window.scrayShowBulkRename(videos);
      return;
    }

    // Move (native 15.172): the single-file Move dialog (file-operations.js) with every selected file - one
    // folder for all, moved in turn; the selection clears once they're done.
    if (what === 'move') {
      if (typeof window.showMoveFileModal !== 'function') { alert('Move is not available here.'); return; }
      await window.showMoveFileModal(videos, { onDone: (r) => { if (r && r.moved) clearSelection(); } });
      return;
    }

    // Download (native 15.237): every selected file to this phone through the
    // same queue as D (scray-hetzner.js), with the folder's Download all confirm.
    // The ticks stay, so the selection is still there after it.
    if (what === 'download') {
      if (typeof window.scrayDownloadMany !== 'function') { alert('Download is not available here.'); return; }
      await window.scrayDownloadMany(videos);
      return;
    }

    if (what === 'delete') {
      if (typeof window.showBulkDeleteModal !== 'function') { alert('Delete is not available here.'); return; }
      // Its own confirmation, its own progress, and it removes the rows.
      // Ticks can also come from the basket, or from before a filter changed:
      // it points those out (picker 15.190 / native 15.288).
      const inList = new Set(listVideos().map(idOf));
      await window.showBulkDeleteModal(videos, given ? {} : { outside: videos.filter(v => !inList.has(idOf(v))) });
      clearSelection();
    }
  }

  /** Each file's score now. The list's own copy first: a ticked one is as old as its tick, and may have been scored since. */
  function scoresNow(videos) {
    // The basket's copy for a file ticked there that the main list doesn't have.
    const live = new Map([...(window.basketVideos || []), ...listVideos()].map(v => [idOf(v), v]));
    return videos.map(v => { const x = live.get(idOf(v)) || v, s = x.user_score ?? x.userScore; return s === undefined || s === '' ? null : s; });
  }

  /**
   * Which score for the selection (native 15.263): the single file's 1-10 and
   * clear, in a sheet clear of the corner-button dock. Says how many have a
   * score already, as theirs is replaced; the one they all share is lit.
   * Resolves the score, null to clear, or undefined when dismissed.
   * title: its own heading, for files that have no score yet - so no clear.
   */
  function askScore(videos, title) {
    return new Promise(resolve => {
      document.getElementById('bulkScoreChoice')?.remove();
      const n = videos.length, now = scoresNow(videos);
      const had = now.filter(s => s !== null && Number(s) > 0).length;
      const same = now.every(s => s !== null && Number(s) === Number(now[0])) ? Number(now[0]) : null;
      const modal = document.createElement('div');
      modal.className = 'basket-json-modal';
      modal.id = 'bulkScoreChoice';
      modal.style.cssText = 'transform:none;z-index:2147483647;padding:20px 20px 120px;';
      const btn = (label, val, title) => '<button type="button" class="score-grid-btn' + (val !== 'clear' && same === val ? ' score-selected' : '') +
        '" data-score="' + val + '" title="' + title + '">' + label + '</button>';
      let grid = '';
      for (let i = 1; i <= 10; i++) grid += btn(i, i, 'Score ' + i + '/10');
      if (!title) grid += btn('\u2013', 'clear', 'Clear score');
      modal.innerHTML =
        '<div class="basket-json-modal-content" style="transform:none;max-width:360px;">' +
          '<h3></h3>' +
          (had ? '<p style="margin:0 0 12px;font-size:0.85rem;">' + (had === n ? (n === 1 ? 'It has a score already' : 'All have a score already') : had + ' of them ' + (had === 1 ? 'has' : 'have') + ' a score already') +
            ', which this replaces.</p>' : '') +
          '<div class="score-grid">' + grid + '</div>' +
          '<button type="button" class="modal-btn modal-btn-secondary" data-score="" style="width:100%;margin:12px 0 0;">Cancel</button>' +
        '</div>';
      modal.querySelector('h3').textContent = title || `Score ${n} file${n === 1 ? '' : 's'}`;
      const done = (v) => { modal.remove(); document.removeEventListener('keydown', esc); resolve(v); };
      const esc = (e) => { if (e.key === 'Escape') done(undefined); };
      modal.addEventListener('click', (e) => {
        const b = e.target?.closest?.('[data-score]');
        if (b) { const s = b.dataset.score; done(s === '' ? undefined : s === 'clear' ? null : Number(s)); return; }
        if (e.target === modal) done(undefined);
      });
      document.addEventListener('keydown', esc);
      document.body.appendChild(modal);
    });
  }

  /** Saves it, unticks what was saved (a file that failed stays ticked), and offers Undo: each file's own score from before. */
  async function scoreAll(videos, score, count) {
    const now = scoresNow(videos), before = videos.map((video, i) => ({ video, score: now[i] }));
    const files = (n) => `${n} file${n === 1 ? '' : 's'}`;
    scoreBusy = true;
    paintBar();
    let r;
    try {
      r = await window.applyVideoScores(videos.map(video => ({ video, score })), (n) => { if (count) count.textContent = `${n}/${videos.length}`; });
    } finally { scoreBusy = false; }
    if (count) r.saved.forEach(it => selected.delete(idOf(it.video)));
    paintAll();
    const ok = r.saved.length, bad = r.failed.length;
    if (!ok) { say('❌ Failed to save the scores', '#c0392b'); return; }
    const text = (score === null ? `Score cleared on ${files(ok)}` : `✅ Score ${score} on ${files(ok)}`) + (bad ? `, ${bad} failed` : '');
    if (typeof window.scrayUndoToast !== 'function') { say(text, bad ? '#c0392b' : undefined); return; }
    const was = before.filter(b => r.saved.some(it => it.video === b.video));
    window.scrayUndoToast({
      html: text,
      className: 'score-confirmation-tooltip',
      bg: bad ? '#c0392b' : undefined,
      ms: 5000,   // ⚙️ longer than a single score's: it puts back many
      onUndo: async () => {
        const u = await window.applyVideoScores(was);
        if (u.failed.length) throw new Error(`${files(u.failed.length)} not put back`);
      },
    });
  }

  /**
   * A performer's videos and which have no score (native 15.267, their name's
   * menu). Every file type and whatever is filtered; not pictures, nor what the
   * default excludes keep out of the list, as those would be scored unseen.
   */
  async function performerScores(name) {
    const want = String(name || '').trim().toLowerCase();
    const std = new Set([...(window.scrayDefaultExcludeTags || [])].map(t => String(t).toLowerCase()));
    const sel = document.getElementById('excludeTagSelect');
    const hidden = new Set((sel ? [...sel.selectedOptions].map(o => o.value.toLowerCase()) : [...std]).filter(t => std.has(t)));
    const all = (await window.getAllVideos()).filter(v => {
      if (!idOf(v) || window.scrayIsImageFile?.(v)) return false;
      if (Array.isArray(v.tags) && v.tags.some(t => hidden.has(String(t).toLowerCase()))) return false;
      const p = window.scrayStashNames?.parts(v);
      return !!p && (p.performerListAll || p.performerList || []).some(x => String(x).trim().toLowerCase() === want);
    });
    return { total: all.length, unscored: all.filter(v => !(Number(v.user_score) > 0)) };
  }

  /**
   * The menu's button: counts when the menu opens, and one tap on it then asks
   * for the score and gives it to all of them, with the same Undo as the bar's.
   */
  function performerScoreButton(btn, name, close) {
    const label = (t) => { btn.textContent = '\u2605 ' + t; btn.style.opacity = btn.disabled ? '.6' : ''; };
    let videos = [];
    btn.disabled = true;
    label('Score unscored\u2026');
    performerScores(name).then(r => {
      videos = r.unscored;
      const n = videos.length;
      btn.disabled = !n;
      label(n ? `Score ${n} unscored video${n === 1 ? '' : 's'}` : r.total ? `No unscored videos (${r.total} scored)` : 'No videos to score');
    }).catch(err => { console.error('[performer score]', err); label("Couldn't count unscored videos"); });
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (btn.disabled || scoreBusy) return;
      close();
      const n = videos.length;
      const pick = await askScore(videos, `${name}: score ${n} unscored video${n === 1 ? '' : 's'}`);
      if (pick !== undefined) await scoreAll(videos, pick, null);
    });
  }

  /**
   * What S does with the selection (picker 15.119 / native 15.141): a small
   * sheet asking for a quick ohash check or a manual edit. Resolves 'quick',
   * 'manual', or '' when dismissed. Sits clear of the corner-button dock.
   */
  function askStashMode(count) {
    return new Promise(resolve => {
      document.getElementById('bulkStashChoice')?.remove();
      const modal = document.createElement('div');
      modal.className = 'basket-json-modal';
      modal.id = 'bulkStashChoice';
      modal.style.cssText = 'transform:none;z-index:2147483647;padding:20px 20px 120px;';
      modal.innerHTML =
        '<div class="basket-json-modal-content" style="transform:none;max-width:360px;">' +
          '<h3>Stash ' + count + ' file' + (count === 1 ? '' : 's') + '</h3>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            '<button type="button" class="modal-btn modal-btn-primary" data-pick="quick" ' +
              'style="flex:0 0 auto;margin:0;">&#128270; Quick check <small style="font-weight:normal;">(ohash in Stash)</small></button>' +
            '<button type="button" class="modal-btn modal-btn-primary" data-pick="search" ' +
              'style="flex:0 0 auto;margin:0;">&#9889; Search by name <small style="font-weight:normal;">(first result for each)</small></button>' +
            '<button type="button" class="modal-btn modal-btn-secondary" data-pick="manual" ' +
              'style="flex:0 0 auto;margin:0;">&#9998; Manual edit</button>' +
            '<button type="button" class="modal-btn modal-btn-secondary" data-pick="" ' +
              'style="flex:0 0 auto;margin:0;opacity:.75;">Cancel</button>' +
          '</div>' +
        '</div>';
      const done = (v) => { modal.remove(); resolve(v); };
      modal.addEventListener('click', (e) => {
        const b = e.target?.closest?.('[data-pick]');
        if (b) { done(b.dataset.pick); return; }
        if (e.target === modal) done('');
      });
      document.body.appendChild(modal);
    });
  }

  /**
   * Bulk ohash check (picker 15.117 / native 15.139).
   *
   * Asks the server's stash_scene - the lookup the Stash modal runs when it
   * opens: fingerprint the file, ask StashDB, and store the match if exactly
   * one scene claims it - for each selected file, two at a time. force is off,
   * so a file already matched is never re-asked (it is skipped here), and one
   * StashDB has already turned down is not asked again either: that is what
   * Re-check in the modal is for. A miss changes nothing, and nothing is
   * submitted - it only takes the matches the fingerprint gives outright.
   */
  async function bulkOhashCheck(videos) {
    if (ohashBusy) return;
    if (typeof window.scrayApiCall !== 'function') { alert('Stash lookup is not available here.'); return; }
    const keyOf = (v) => v.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(v.filename) : '');
    const matchedAlready = (v) => typeof window.scrayHasStashMatch === 'function' && window.scrayHasStashMatch(v);

    let phoneOnly = 0, had = 0;
    const seen = new Set();
    const todo = [];
    for (const v of videos) {
      const key = keyOf(v);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (v.inCatalogue === false) { phoneOnly++; continue; }   // no catalogue row to match onto
      if (matchedAlready(v)) { had++; continue; }
      todo.push({ v, key });
    }
    if (!todo.length) {
      const why = [had ? `${had} already matched` : '', phoneOnly ? `${phoneOnly} only on this phone` : '']
        .filter(Boolean).join(', ');
      say(`Nothing to check${why ? ` (${why})` : ''}`);
      return;
    }

    ohashBusy = true;
    paintBar();
    const count = bar?.querySelector('#bulkCount');
    let done = 0, hit = 0, miss = 0, noCopy = 0, failed = 0;
    const matched = [];
    const tick = () => { if (count) count.textContent = `${done}/${todo.length}`; };
    tick();

    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const { v, key } = todo[next++];
        try {
          const r = await window.scrayApiCall('stash_scene', { method: 'POST', body: { video_key: key, force: false } });
          if (r && r.stash_id) {
            hit++;
            matched.push(v);
            if (typeof window.scrayNoteStashMatch === 'function') {
              try { window.scrayNoteStashMatch(v, true, Array.isArray(r.markers) && r.markers.length > 0); } catch (e) { /* colour catches up */ }
            }
          } else if (r && !r.oshash) noCopy++;
          else miss++;
        } catch (err) {
          console.warn('[bulk] ohash check failed for', v.filename, err);
          failed++;
        }
        done++;
        tick();
      }
    };
    try {
      await Promise.all([worker(), worker()]);
    } finally {
      ohashBusy = false;
    }

    // Matched ones are done with; the rest stay selected for S.
    matched.forEach(v => selected.delete(idOf(v)));
    paintAll();

    const bits = [`${hit} matched`];
    if (miss) bits.push(`${miss} not found`);
    if (noCopy) bits.push(`${noCopy} with no OneDrive or Hetzner copy`);
    if (failed) bits.push(`${failed} failed`);
    if (had) bits.push(`${had} already matched`);
    if (phoneOnly) bits.push(`${phoneOnly} only on this phone`);
    say(`${failed ? '⚠️' : hit ? '✅' : '🔎'} ohash check: ${bits.join(', ')}`, failed ? '#c0392b' : undefined);
    // No re-filter here (picker 15.121 / native 15.143): that rebuilt the list
    // from the first 25 and closed whatever was open. The S buttons turn in
    // place (scrayNoteStashMatch), and the names table refresh it schedules
    // repaints with the list's depth, scroll and open groups kept.
  }

  /**
   * Stash details for the whole selection (picker 14.30 / native 14.44).
   *
   * The Correct details form from the player's Stash modal, in bulk mode: the
   * same fields, the same vocabulary and the same dropdowns, applied to every
   * selected file. Borrows that modal's id so it wears its stylesheet.
   */
  async function openBulkStash(videos, keepTicks) {
    if (!window.scrayStashEdit || typeof window.scrayStashEdit.open !== 'function') {
      alert('Stash editing is not available here.');
      return;
    }
    const keys = [...new Set(videos
      .map(v => v.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(v.filename) : ''))
      .filter(Boolean))];
    if (!keys.length) { alert('Those files have no catalogue key.'); return; }

    document.getElementById('stashModal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.id = 'stashModal';
    modal.style.cssText = 'transform:none;padding:0;z-index:2147483647;';
    modal.innerHTML =
      '<div class="basket-json-modal-content" style="transform:none;max-width:640px;max-height:82vh;' +
           'display:flex;flex-direction:column;overflow:hidden;">' +
        '<h3 style="margin-top:0;flex:0 0 auto;">Stash details</h3>' +
        '<div id="bulkStashBody" style="flex:1 1 auto;min-height:0;overflow-y:auto;' +
             '-webkit-overflow-scrolling:touch;">Loading&hellip;</div>' +
        '<div id="bulkStashFooter" style="display:flex;gap:8px;margin-top:14px;flex:0 0 auto;"></div>' +
      '</div>';
    document.body.appendChild(modal);

    await new Promise(resolve => {
      window.scrayStashEdit.open({
        host: modal.querySelector('#bulkStashBody'),
        actions: modal.querySelector('#bulkStashFooter'),
        overlay: modal,
        video: videos[0] || {},
        videoKey: keys[0],
        bulkKeys: keys,
        onDone: (res) => {
          modal.remove();
          if (res && res.saved !== undefined) {
            say(res.skipped
              ? `⚠️ ${res.saved} updated, ${res.skipped} skipped${res.why ? ` (${res.why})` : ''}`
              : `✅ Stash details set on ${res.saved} file${res.saved === 1 ? '' : 's'}`,
              res.skipped ? '#c0392b' : undefined);
            if (!keepTicks) clearSelection();
            if (typeof window.filterDisplayedByFilename === 'function') {
              window.skipSearchScroll = true;
              window.skipPanelAutoOpen = true;
              window.filterDisplayedByFilename();
            }
          }
          resolve();
        }
      });
    });
  }

  // ---------------------------------------------------------------- buttons

  // Bulk (index.html / index.php, in the corner row) and the sort row's Clear.
  // Delegated, so it doesn't matter which of the two is drawn first.
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t?.closest) return;
    if (t.closest('#bulkModeBtn')) { e.preventDefault(); setBulkMode(!bulkOn); return; }
    if (t.closest('.sort-btn[data-list-sort="clear"]') && selected.size) clearSelection();
  });

  // ---------------------------------------------------------------- upkeep

  // Rows come and go constantly - pagination, a re-filter, a variant swap.
  // Re-paint whatever arrives rather than asking render.js to tell us.
  const observer = new MutationObserver((records) => {
    let touched = false;
    records.forEach(r => r.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      if (node.matches?.('li.lc-row') && node._scrayVideo) { paintRow(node); touched = true; }
      node.querySelectorAll?.('li.lc-row').forEach(li => { if (li._scrayVideo) { paintRow(li); touched = true; } });
    }));
    if (touched) paintBar();
  });

  function watch() {
    containers().forEach(c => observer.observe(c, { childList: true, subtree: true }));
  }

  window.addEventListener('resize', placeBar);
  window.addEventListener('orientationchange', () => setTimeout(placeBar, 250));

  document.addEventListener('DOMContentLoaded', () => { ensureBar(); watch(); paintAll(); });
  if (document.readyState !== 'loading') { ensureBar(); watch(); paintAll(); }

  // For the console, and for anything that wants to clear up after itself.
  window.scrayBulkSelection = {
    ids: () => [...selected.keys()],
    videos: () => [...selected.values()],
    clear: clearSelection,
    setMode: setBulkMode,
    // A folder line's Select folder (render.js): tick or untick a set of files.
    setVideos: (videos, on) => {
      (videos || []).forEach(v => {
        const id = idOf(v);
        if (!id) return;
        if (on) selected.set(id, v); else selected.delete(id);
      });
      paintAll();
    },
    hasAll: (videos) => {
      const list = (videos || []).filter(v => idOf(v));
      return list.length > 0 && list.every(v => selected.has(idOf(v)));
    },
    // A column set to "Bulk select this line" (render.js, Tap a column):
    // turns the mode on and takes that line.
    selectRow: (li) => {
      if (!li || !li._scrayVideo) return;
      if (!bulkOn) setBulkMode(true);
      if (!selected.has(idOf(li._scrayVideo))) setSelected(li, true);
    },
    isOn: () => bulkOn,
    // A folder line's swipe (render.js, picker 15.151 / native 15.211): one of the
    // bar's actions on these files, whatever is ticked.
    run: (what, videos) => runAction(what, Array.isArray(videos) ? videos : null),
    // A performer's name menu (native 15.267): scray-stash-nav.js, and the Stash details' names in file-operations.js.
    performerScoreButton
  };
})();
// ===== END FILE: scray-bulk-select.js =====
