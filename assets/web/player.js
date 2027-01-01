(function () {

// Track where playback was triggered from
let currentListContext = null; // 'random', 'main', 'basket', 'history'
// For basket.js, which can't see the line above: basket mode is off, so > goes on through the main list.
window.scrayLeaveBasketList = () => { if (currentListContext === 'basket') currentListContext = 'main'; };
let currentVideoIndex = null;

// Session memory for volume/mute state
let sessionVolume = null; // null means not yet set by user
let sessionMuted = true; // Start muted by default

// Manual "rotate to landscape" toggle state (portrait mobile fullscreen)
let manualRotationActive = false;

// Manual position offset (px, vertical shift on screen) applied directly
// to the rotated player's transform. This replaces earlier attempts to
// track/restore the mobile browser's address-bar state, which JS can't
// reliably read or set. This offset is our OWN value - we set it and we
// read it back - so saving/restoring it is guaranteed to work every time.
const ROTATE_OFFSET_KEY = 'scray_rotate_offset_y';
const ROTATE_LOCK_KEY = 'scray_rotate_locked';
let manualRotationOffsetY = 0; // px; positive = shifted down on screen
let scrollLockActive = false; // true = position locked, dragging disabled

// =========================================
// PLAYER MODES - CANONICAL NAMES
//
// Three distinct player surfaces. Use these abbreviations everywhere -
// in comments, identifiers, log messages and CSS class names.
//
//   MPB   Mobile Portrait Browser
//         The docked, in-page player. Phone held portrait, NOT fullscreen.
//         body: portrait-inline    container: #inlineVideoContainer.bottom-docked
//         Sized by fitDockedVideoToStack(); position by computeBottomDock().
//
//   MPFS  Mobile Portrait Full Screen
//         Plain (unrotated) fullscreen, phone still held portrait.
//         body: portrait-fullscreen:not(.manual-rotate-landscape)
//         NOTE: Plyr runs CSS-only FALLBACK fullscreen here and applies
//         .plyr--fullscreen-fallback, NOT .plyr--fullscreen - so CSS must
//         key off the body class, never .plyr--fullscreen.
//
//   FLS   Forced Landscape
//         Video rotated 90deg inside fullscreen on a portrait-locked phone.
//         body: manual-rotate-landscape (portrait-fullscreen is ALSO set -
//         that's why every MPFS rule needs :not(.manual-rotate-landscape)).
//         Positions itself inline via applyManualRotationStyles().
//
// Not player modes, listed to avoid confusion:
//   real device landscape  - phone physically rotated, no forced rotation
//   mini-player            - .mini-player, either orientation
//   desktop                - >=769px
// =========================================



function loadManualRotationPrefs() {
    try {
        scrollLockActive = localStorage.getItem(ROTATE_LOCK_KEY) === '1';
        const storedOffset = localStorage.getItem(ROTATE_OFFSET_KEY);
        manualRotationOffsetY = storedOffset ? (parseInt(storedOffset, 10) || 0) : 0;
    } catch (e) {
        scrollLockActive = false;
        manualRotationOffsetY = 0;
    }
}
loadManualRotationPrefs();

function saveManualRotationOffset() {
    try {
        localStorage.setItem(ROTATE_OFFSET_KEY, String(manualRotationOffsetY));
    } catch (e) {}
}

// True when the player should behave as "landscape" for gesture/tap-zone
// purposes - either the device really is landscape, or manual rotation is
// forcing a landscape view while the device is still physically portrait
function isForcedOrRealLandscapeMobile() {
    return manualRotationActive || window.matchMedia('(orientation: landscape)').matches;
}

// A CSS rotate() doesn't change where the browser reports a tap/touch on
// screen - it only changes what's rendered there. So when manual rotation
// is forcing a landscape look on a physically-portrait screen, raw tap
// coordinates need to be converted into "what this position would be in
// genuine landscape mode" before feeding them into the existing landscape
// gesture-zone logic. This assumes a 90deg clockwise rotation (matching
// applyManualRotationStyles above) - if zones end up mirrored, swap the
// two lines below to: x: rect.width - (clientY - rect.top), y: clientX - rect.left
function remapForManualRotation(clientX, clientY, rect) {
    return {
        x: clientY - rect.top,
        y: rect.width - (clientX - rect.left),
        width: rect.height,
        height: rect.width
    };
}

// Tweak this number to adjust how far the video is inset from the
// screen edges while in forced (manual) landscape rotation. Same value
// applies to all four sides.
const MANUAL_ROTATE_VIDEO_INSET_PX = 3;

const MANUAL_ROTATE_PROPS = [
    'position', 'top', 'left', 'right', 'bottom', 'width', 'height',
    'max-width', 'max-height', 'min-width', 'min-height', 'margin', 'padding',
    'transform', 'transform-origin', 'display', 'align-items', 'justify-content',
    'overflow', 'object-fit'
];

function getManualRotationFullscreenElement() {
    // Called from inline, MPB, MPFS and FLS alike (the title bar is shared),
    // on every resize and body class change, and per move of the FLS drag.
    // It used to log which element it picked each time; 13.180 dropped those
    // logs as hot-path noise - the fallbacks were always correct.

    // Prefer the real Fullscreen API element when available
    const nativeEl = document.fullscreenElement || document.webkitFullscreenElement || null;
    if (nativeEl) {
        // (13.180: per-call [rotate] logs removed - this runs on every FLS drag
        // move and every body class change in fullscreen.)
        return nativeEl;
    }

    // Plyr's CSS-only fallback fullscreen mode uses the class
    // "plyr--fullscreen-fallback" (NOT "plyr--fullscreen" - that name is
    // used elsewhere in this codebase's CSS but doesn't match what Plyr
    // itself actually applies to the DOM)
    const fallbackEl = document.querySelector('.plyr--fullscreen-fallback')
        || document.querySelector('.plyr--fullscreen');
    if (fallbackEl) {
        return fallbackEl;
    }

    // Last resort: the plain .plyr container. In fullscreen this is still the
    // right element (Plyr's stylesheet has already sized it, even when the
    // modifier class doesn't match). Outside fullscreen it's precisely what
    // the shared title bar wants. So this is the NORMAL path most of the
    // time, not a failure - worth a line only when we expected better.
    const plyrContainer = document.querySelector('#inlineVideoContainer .plyr') || document.querySelector('.plyr');
    if (plyrContainer) {
        return plyrContainer;
    }

    // No player in the DOM at all - genuinely worth knowing about whatever
    // mode we're in.
    console.warn('[rotate] no fullscreen element found at all');
    return null;
}

// The title bar, shared by FLS, MPFS and MPB. Created lazily inside whatever is
// currently acting as the player root, with the basket click handler always
// attached - CSS decides whether it's interactive (FLS) or inert (MPFS/MPB), so it
// doesn't matter which mode happens to create it first.
// ⚙️ Gap between the rotated title block's outer edge and the physical top of
// the screen. Lines the block's near edge up with where the progress bar
// starts - keep in step with PROGRESS_BAR_FLS_INSET_PX in
// applyManualRotationStyles.
const FLS_TITLE_EDGE_INSET_PX = 70;

/**
 * The rotated title block is centred on `left`, so half its own thickness has
 * to be added to the inset to keep that edge gap honest. offsetHeight is a
 * pre-transform layout value, so it is the thickness across the physical
 * screen's vertical axis. Fallback covers the not-yet-laid-out case.
 *
 * Called on every title sync rather than only on entering FLS: now that long
 * names wrap, stepping from a one-line to a two-line title changes the
 * thickness mid-session and the block would otherwise drift off its inset.
 */
// ⚙️ How much further down from the top of the screen (holding the phone
// upright) the title/now-playing bar sits, on top of the inset above. Keep in
// step with the MPFS `top` in style.css (NOW-PLAYING STRIP AS THE FLS / MPFS
// TITLE), which does the same for MPFS.
const NOW_PLAYING_DROP_PX = 20;

function applyFlsTitleInset(title) {
    if (!title) return;
    const titleThickness = title.offsetHeight || 34;
    title.style.setProperty(
        'left',
        (FLS_TITLE_EDGE_INSET_PX + NOW_PLAYING_DROP_PX + (titleThickness / 2)) + 'px',
        'important'
    );
}

function ensureVideoTitleBar() {
    const host = getManualRotationFullscreenElement()
        || document.querySelector('#inlineVideoContainer .plyr')
        || document.querySelector('.plyr');
    if (!host) return null;

    let title = host.querySelector('.fls-video-title');
    if (!title) {
        // It may already exist but be parented elsewhere after a player
        // rebuild - move that one rather than ending up with two.
        const orphan = document.querySelector('.fls-video-title');
        if (orphan) {
            title = orphan;
        } else {
            title = document.createElement('div');
            title.className = 'fls-video-title';
            // 13.62: no longer a rename button - the pause menu's RN is. A tap
            // on the bar still stops here (FLS gives it pointer-events), so it
            // can't fall through to the double-tap zones underneath; the
            // strip's chips and the tag pills in it handle their own taps.
            title.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        }
        host.appendChild(title);
    }
    return title;
}

function syncVideoTitleBar(video) {
    const v = video || window.currentPlayingVideo;
    const bar = ensureVideoTitleBar();
    if (!bar) return;

    // The bar is a flex row now: filename text + the filter pill. Rebuild
    // only the text span, so the pill (and its listeners) survive a re-sync.
    let textEl = bar.querySelector('.fls-video-title-text');
    if (!textEl) {
        textEl = document.createElement('span');
        textEl.className = 'fls-video-title-text';
        // Strip the bare text node the old single-node version left behind.
        Array.from(bar.childNodes).forEach(n => { if (n.nodeType === 3) n.remove(); });
        bar.insertBefore(textEl, bar.firstChild);
    }
    if (v) {
        const scoreText = (v.user_score !== undefined && v.user_score !== null) ? ` [${v.user_score}]` : '';
        // Same rule as every list: a matched video is named by its scene,
        // with its filename bracketed after it. scrayStashDisplayName returns
        // "" when there is no match, so the filename stays the fallback.
        //
        // NOT scrayStashNames.text(), which joins the parts with spaces for
        // the search haystack - this bar wants the printed name, separators
        // and all.
        const stashName = window.scrayStashDisplayName ? window.scrayStashDisplayName(v) : '';
        textEl.textContent = (stashName || v.filename || '') + scoreText;
        // ♦ in front when the file has bookmarks (13.65). After the text is
        // set - setting textContent would wipe the marker straight back out.
        if (window.scrayMountBookmarkDiamond) window.scrayMountBookmarkDiamond(textEl, v);
    }
    syncFullscreenFilterPill();
    syncNowPlayingStripPlacement();

    // Re-measure after the text changed - a wrapped two-line title is thicker
    // than a one-line one, and the rotated block is positioned off that.
    if (document.body.classList.contains('manual-rotate-landscape')) {
        applyFlsTitleInset(bar);
    }
}

// ---------------------------------------------------------------
// FLS / MPFS search-filter pill.
//
// Lives INSIDE .fls-video-title rather than being positioned against it, so
// it inherits that bar's placement in both modes and its fade-out with
// .plyr--hide-controls for free - no measuring, no rAF loop.
// ---------------------------------------------------------------
function getMainSearchTerm() {
    return (document.getElementById('filenameSearchBox')?.value || '').trim();
}

function applyFullscreenFilterTerm(term) {
    const mainBox = document.getElementById('filenameSearchBox');
    if (mainBox) mainBox.value = term;
    const clearX = document.getElementById('clearSearchX');
    if (clearX) clearX.style.display = term ? 'block' : 'none';

    const panelBox = document.getElementById('panelSearchBox');
    if (panelBox) panelBox.value = term;
    const panelClearX = document.getElementById('panelSearchClearX');
    if (panelClearX) panelClearX.style.display = term ? 'block' : 'none';

    // We're sitting in fullscreen - never scroll the page to the search box
    // or pop the landscape playlist panel open behind the player.
    window.skipSearchScroll = true;
    window.skipPanelAutoOpen = true;
    if (typeof filterDisplayedByFilename === 'function') filterDisplayedByFilename();

    syncFullscreenFilterPill();
}

// ⚙️ RETIRED (13.132). The filter pill under the title is gone: the pink search
// pill rides into .fls-video-title with #floatingTagPillsBar and shows the term
// at rest, so this was a second box saying the same thing one line below it.
// 🔍 focuses that pill now (ui.js), and style.css opts it back in from the bar's
// pointer-events:none so it can be tapped where it sits.
//
// The builder is kept and short-circuited rather than deleted, because
// syncFullscreenFilterPill, startFullscreenFilterEdit and the strip placement
// all query for the pill and are already written to cope with it being absent -
// returning null exercises exactly those paths. Flip SHOW_FLS_FILTER_PILL to
// bring it back.
const SHOW_FLS_FILTER_PILL = false;

function ensureFullscreenFilterPill() {
    if (!SHOW_FLS_FILTER_PILL) {
        document.querySelector('.fls-filter-pill')?.remove();
        return null;
    }
    const bar = ensureVideoTitleBar();
    if (!bar) return null;

    let pill = bar.querySelector('.fls-filter-pill');
    if (pill) return pill;

    pill = document.createElement('span');
    pill.className = 'fls-filter-pill';

    const label = document.createElement('span');
    label.className = 'fls-filter-pill-label';
    pill.appendChild(label);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'fls-filter-pill-input';
    input.placeholder = 'Filter';
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    pill.appendChild(input);

    const bin = document.createElement('button');
    bin.type = 'button';
    bin.className = 'fls-filter-pill-bin';
    bin.textContent = '🗑️';
    bin.title = 'Clear filter';
    pill.appendChild(bin);

    // In FLS the title bar itself opens the basket on tap - none of the
    // pill's own gestures should ever reach it.
    ['click', 'mousedown', 'touchstart', 'touchend'].forEach(type => {
        pill.addEventListener(type, ev => ev.stopPropagation());
    });

    label.addEventListener('click', (ev) => {
        ev.stopPropagation();
        startFullscreenFilterEdit();
    });

    input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); }
        else if (ev.key === 'Escape') { ev.preventDefault(); input.value = getMainSearchTerm(); input.blur(); }
    });
    input.addEventListener('blur', () => endFullscreenFilterEdit(true));

    // preventDefault on the press stops the bin stealing focus mid-edit -
    // otherwise the input blurs, the keyboard closes, and the tap lands on
    // nothing. iOS then swallows the synthesized click, so act on touchend.
    bin.addEventListener('mousedown', ev => ev.preventDefault());
    bin.addEventListener('touchstart', ev => ev.preventDefault(), { passive: false });
    const clearFromBin = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (bin.dataset.firing === '1') return;   // desktop click vs iOS touchend
        bin.dataset.firing = '1';
        setTimeout(() => { delete bin.dataset.firing; }, 400);
        input.value = '';
        if (pill.classList.contains('editing')) {
            input.blur();               // blur handler commits the empty term
        } else {
            applyFullscreenFilterTerm('');
        }
    };
    bin.addEventListener('touchend', clearFromBin, { passive: false });
    bin.addEventListener('click', clearFromBin);

    bar.appendChild(pill);
    return pill;
}

function syncFullscreenFilterPill() {
    const pill = ensureFullscreenFilterPill();
    if (!pill) return;
    const term = getMainSearchTerm();
    const label = pill.querySelector('.fls-filter-pill-label');
    const bin = pill.querySelector('.fls-filter-pill-bin');
    if (label) label.textContent = term ? ('🔍 ' + term) : '🔍';
    if (bin) bin.style.display = term ? 'inline-block' : 'none';
    pill.title = term ? 'Tap to edit the filter' : 'Tap to set a filter';
}

function startFullscreenFilterEdit() {
    const pill = ensureFullscreenFilterPill();
    if (!pill) return;
    const input = pill.querySelector('.fls-filter-pill-input');
    if (!input) return;
    input.value = getMainSearchTerm();
    // Flags the app as "editing from fullscreen" so the MPB keyboard rules
    // don't hide #inlineVideoContainer - in MPFS that IS the fullscreen
    // surface, and hiding it would drop us out of fullscreen mid-keystroke.
    document.body.classList.add('fls-filter-editing');
    pill.classList.add('editing');
    input.focus({ preventScroll: true });
    setTimeout(() => {
        const len = input.value.length;
        try { input.setSelectionRange(len, len); } catch (_) {}
    }, 50);
}

function endFullscreenFilterEdit(commit) {
    const pill = document.querySelector('.fls-filter-pill');
    document.body.classList.remove('fls-filter-editing');
    if (!pill) return;
    pill.classList.remove('editing');
    const input = pill.querySelector('.fls-filter-pill-input');
    if (commit && input) {
        applyFullscreenFilterTerm(input.value.trim());
    } else {
        syncFullscreenFilterPill();
    }
}

window.syncFullscreenFilterPill = syncFullscreenFilterPill;
// The F circle in the pause menu lives in attachFrameStepButtons, which has
// no reach into this scope.
window.startFullscreenFilterEdit = startFullscreenFilterEdit;

window.ensureVideoTitleBar = ensureVideoTitleBar;
window.syncVideoTitleBar = syncVideoTitleBar;

// ---------------------------------------------------------------
// FLS / MPFS: the now-playing strip stands in for the title.
//
// The strip MPB shows under the player (#currentVideoInfo - folders, name,
// score, size and its P D ★ B BM … buttons) is MOVED into the title bar while
// FLS or MPFS is on, above the filter pill, and moved back under the player
// when they end. Moving rather than copying keeps every listener, and
// everything that rebuilds or highlights the strip finds it by id wherever it
// sits, so it can never go stale. The bar's own filename text stays as the
// fallback for when nothing is loaded - CSS hides it while the strip has
// content. See NOW-PLAYING STRIP AS THE FLS / MPFS TITLE in style.css.
// ---------------------------------------------------------------
function scrayStripBelongsInTitle() {
    const b = document.body.classList;
    // ⚙️ Not while peeking (13.135). An up-swipe in FLS slides the player aside
    // and hands the page back, but both fullscreen classes stay set - so the
    // now-playing strip and #floatingTagPillsBar were still being held in
    // .fls-video-title, where the 13.62 rules draw the pills compact, centred
    // and pointer-events:none. That is why the filter did not look or behave
    // like the page's full-width pink bar during peek: it was not on the page.
    // Returning false here sends both back, which scrayReturnNowPlayingStrip and
    // scrayReturnTagPills below already know how to do.
    if (b.contains('fls-peek')) return false;
    return b.contains('manual-rotate-landscape') || b.contains('portrait-fullscreen');
}

/** Put the strip back directly under the player, where MPB expects it. */
function scrayReturnNowPlayingStrip() {
    const strip = document.getElementById('currentVideoInfo');
    if (!strip || !strip.closest('.fls-video-title')) return;
    const container = document.getElementById('inlineVideoContainer');
    if (container) container.insertAdjacentElement('afterend', strip);
}

// FLS positions the rotated title off its own thickness (applyFlsTitleInset),
// and the strip changes that thickness whenever it's rebuilt - a new video, a
// longer name, a score. Re-measure whenever the bar changes size.
let scrayFlsTitleResizeObserver = null;
function scrayWatchFlsTitleThickness(bar) {
    if (typeof ResizeObserver !== 'function') return;
    if (!scrayFlsTitleResizeObserver) {
        scrayFlsTitleResizeObserver = new ResizeObserver(entries => {
            if (!document.body.classList.contains('manual-rotate-landscape')) return;
            entries.forEach(entry => applyFlsTitleInset(entry.target));
        });
    }
    scrayFlsTitleResizeObserver.observe(bar);
}

// FLS / MPFS: the strip's buttons (P D ★ B S BM …) are hidden in the bar, and
// all of them - with the rest of its overflow - sit behind one "..." next to
// the filter pill. rebuildVideoInfoDisplay leaves the full spec list on the
// strip as _scrayButtons; the menu is built from it each time it opens, so it
// is never out of step with the strip.
// ⚙️ Menu names for the actions that are single letters in the row.
const SCRAY_NP_MENU_NAMES = { P: 'Play', D: 'Download', '★': 'Score', S: 'Stash', BM: 'Bookmarks' };
// ⚙️ The row's yellow ★ and pale BM can't be read as text on the white menu.
const SCRAY_NP_MENU_COLOURS = { '★': '#c79100', BM: '#6f42c1' };

function scrayNowPlayingMenuActions(strip) {
    const video = window.currentPlayingVideo;
    return (strip._scrayButtons || []).filter(Boolean).map(spec => {
        const action = { ...spec };
        if (spec.label === 'B') {
            const id = video && (video.oneDriveId ?? video.idFromAPI);
            const inBasket = !!id && (window.basketVideos || []).some(v => v.oneDriveId === id);
            action.label = inBasket ? 'Remove from Basket' : 'Add to Basket';
        } else if (SCRAY_NP_MENU_NAMES[spec.label]) {
            action.label = SCRAY_NP_MENU_NAMES[spec.label];
        }
        if (SCRAY_NP_MENU_COLOURS[spec.label]) action.color = SCRAY_NP_MENU_COLOURS[spec.label];
        return action;
    });
}

function ensureNowPlayingMoreButton(bar) {
    let btn = bar.querySelector(':scope > .fls-np-more');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fls-np-more';
    btn.textContent = '...';
    btn.title = 'Actions for this video';
    // Same as the pill: in FLS the bar renames on tap, and none of this
    // button's gestures should reach it (or the player's own handlers).
    ['mousedown', 'touchstart', 'touchend'].forEach(type => {
        btn.addEventListener(type, ev => ev.stopPropagation());
    });
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const strip = document.getElementById('currentVideoInfo');
        if (!strip || typeof showContextMenu !== 'function') return;
        showContextMenu(scrayNowPlayingMenuActions(strip), e);
    });
    return btn;
}

// 13.62: the tag pills (#floatingTagPillsBar) ride in the title bar with the
// strip while FLS or MPFS is on - as its last line, under the filter pill and
// "..." - so they show and fade with the controls and never cover one. The
// page's copy is on the fullscreen hide list, so the element itself is moved
// (randomiser.js rebuilds it by id wherever it is); a comment node marks its
// place on the page for the way back.
let scrayTagPillsHome = null;
function scrayPlaceTagPillsInTitle(bar) {
    const pills = document.getElementById('floatingTagPillsBar');
    if (!pills || !bar) return;
    if (!pills.closest('.fls-video-title') && pills.parentNode) {
        if (!scrayTagPillsHome || !scrayTagPillsHome.parentNode) {
            scrayTagPillsHome = document.createComment(' floatingTagPillsBar ');
        }
        pills.parentNode.insertBefore(scrayTagPillsHome, pills);
    }
    if (pills.parentElement !== bar || bar.lastElementChild !== pills) bar.appendChild(pills);
}
function scrayReturnTagPills() {
    const pills = document.getElementById('floatingTagPillsBar');
    if (!pills || !pills.closest('.fls-video-title')) return;
    if (scrayTagPillsHome && scrayTagPillsHome.parentNode) {
        scrayTagPillsHome.parentNode.insertBefore(pills, scrayTagPillsHome);
    } else {
        document.body.appendChild(pills);
    }
}
window.scrayReturnTagPills = scrayReturnTagPills;

/**
 * The first circle is X^n in MPFS and X^T in FLS (13.133).
 *
 * Driven from syncNowPlayingStripPlacement, which already runs on every body
 * class change - so the swap happens on the same signal the rest of the
 * fullscreen furniture moves on, rather than needing an observer of its own.
 */
function scrayRandomCircleMode() {
    const btn = document.querySelector('.plyr-frame-filter');
    if (!btn) return;
    const fls = document.body.classList.contains('manual-rotate-landscape');
    btn.textContent = fls ? 'Xt' : 'Xn';
    btn.title = fls ? 'Play random from a random point' : 'Weighted random';
}
window.scrayRandomCircleMode = scrayRandomCircleMode;

function syncNowPlayingStripPlacement() {
    scrayRandomCircleMode();
    const strip = document.getElementById('currentVideoInfo');
    if (!strip) return;
    if (!scrayStripBelongsInTitle()) {
        scrayReturnNowPlayingStrip();
        scrayReturnTagPills();
        return;
    }
    const bar = ensureVideoTitleBar();
    if (!bar) return;
    const pill = bar.querySelector(':scope > .fls-filter-pill');
    const placed = strip.parentElement === bar && (!pill || strip.nextElementSibling === pill);
    if (!placed) bar.insertBefore(strip, pill);
    // "..." straight after the pill (or the strip, until the pill exists -
    // the next sync moves it along).
    const more = ensureNowPlayingMoreButton(bar);
    const anchor = pill || strip;
    if (anchor.nextElementSibling !== more) anchor.insertAdjacentElement('afterend', more);
    scrayPlaceTagPillsInTitle(bar);
    scrayWatchFlsTitleThickness(bar);
}
window.syncNowPlayingStripPlacement = syncNowPlayingStripPlacement;

// updatePlayerStateClass already syncs the title synchronously on every mode
// change (so computeBottomDock measures the strip in the right place on the
// way out). This catches the class changes that don't pass through there.
document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(syncNowPlayingStripPlacement)
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
});

function getManualRotationTargets() {
    const container = getManualRotationFullscreenElement();
    if (!container) return null;
    const wrapper = container.querySelector('.plyr__video-wrapper') || (container.classList.contains('plyr__video-wrapper') ? container : null);
    const video = container.querySelector('video, .plyr__video-embed') || (container.tagName === 'VIDEO' ? container : null);
    const controls = container.querySelector('.plyr__controls') || document.querySelector('.plyr__controls');
    const progressBar = document.getElementById('permanentProgressBar');
    // ✅ Small title bar at the very top of the player, showing the current
    // filename. Shared with MPFS/MPB now - see ensureVideoTitleBar above.
    const title = ensureVideoTitleBar();
    return { container, wrapper, video, controls, progressBar, title };
}

function setImportantStyles(el, styles) {
    if (!el) return;
    Object.entries(styles).forEach(([prop, val]) => {
        el.style.setProperty(prop, val, 'important');
    });
}

// =========================================
// ⚙️ FLS PINCH-ZOOM  (two fingers: pinch to zoom, drag to pan)
// =========================================
// Gated to FLS for now via scrayZoomModeActive() - that one function is the
// whole switch, so opening it up to MPFS/MPB later is a one-line change.
//
// The transform goes on the VIDEO element, not the wrapper: the wrapper is
// what carries overflow:hidden, and that is what crops the magnified frame
// instead of letting it spill out over the controls. applyManualRotationStyles
// writes that same transform property (it used to hard-code 'none'), so the
// zoom has to own it - hence scrayZoomTransformValue() being called from there.
//
// FLS rotates the whole container 90deg, so the video's local coordinate space
// is turned 90deg relative to the screen. Every finger measurement therefore
// goes through scrayZoomScreenToLocal* before it reaches the pan/anchor maths.
// The pinch SPREAD is a distance, which rotation doesn't change, so that one
// needs no conversion.
const ZOOM_MIN = 1;          // ⚙️ 1 = fit-to-frame, i.e. not zoomed
const ZOOM_MAX = 8;          // ⚙️ hard ceiling
const ZOOM_SNAP_OUT = 1.04;  // ⚙️ pinch back below this and it snaps to 1
const ZOOM_BADGE_GAP_PX = 6; // ⚙️ gap between the clock and the % badge

let zoomScale = 1;
let zoomTx = 0;  // local px, applied BEFORE the scale (see transform order)
let zoomTy = 0;
let zoomPinchActive = false;
let zoomPinchStartDist = 0;
let zoomPinchStartScale = 1;
let zoomPanLastLocal = null;
let zoomRafPending = false;

function scrayZoomModeActive() {
    // Every player surface except the mini-player: FLS, MPFS, MPB and real
    // device landscape all zoom the same way, the only difference being the
    // 90deg coordinate flip that scrayZoomScreenToLocalDelta handles.
    // The mini-player is out because it is a thumbnail, and its flick-to-
    // corner gesture would be fighting the pan the whole time.
    return !document.getElementById('inlineVideoContainer')?.classList.contains('mini-player');
}

// Which surface is live. FLS is checked first because body.portrait-fullscreen
// is set during FLS too - the same trap every MPFS CSS rule has to dodge.
function scrayZoomModeKey() {
    if (document.body && document.body.classList.contains('manual-rotate-landscape')) return 'FLS';
    return window.currentPlayerState || 'unknown';
}
// Deliberately left null rather than seeded here: player.js is document.write'd
// from <head>, so document.body does not exist yet at eval time and calling
// scrayZoomModeKey() now throws - which takes this whole file's IIFE down with
// it and leaves no player at all. null just means "no mode recorded yet", and
// the first updatePlayerStateClass() fills it in.
let zoomModeKey = null;

// A zoom can't survive a change of surface: the box it was clamped against is
// gone, and the badge is pinned to the old mode's clock position. Dropping
// back to 100% is both simpler and more predictable than trying to carry it.
window.scrayZoomOnModeChange = function () {
    const key = scrayZoomModeKey();
    if (key === zoomModeKey) return;
    zoomModeKey = key;
    scrayZoomReset();
};

// Deliberately NOT getManualRotationFullscreenElement(): that one console.logs
// its result whenever a fullscreen mode is expected, and this runs on every
// touchmove. Same resolution order, no logging, and the result is cached for
// the duration of a gesture (isConnected catches Plyr rebuilding the wrapper).
let zoomTargetCache = null;
function scrayZoomTargets(refresh) {
    if (!refresh && zoomTargetCache
        && zoomTargetCache.wrapper.isConnected && zoomTargetCache.video.isConnected) {
        return zoomTargetCache;
    }
    const container = document.fullscreenElement
        || document.webkitFullscreenElement
        || document.querySelector('.plyr--fullscreen-fallback')
        || document.querySelector('.plyr--fullscreen')
        || document.querySelector('#inlineVideoContainer .plyr')
        || document.querySelector('.plyr');
    if (!container) return null;
    const wrapper = container.querySelector('.plyr__video-wrapper');
    const video = container.querySelector('video');
    if (!wrapper || !video) return null;
    zoomTargetCache = { container, wrapper, video };
    return zoomTargetCache;
}

// 'none' rather than 'scale(1)' at rest so the un-zoomed FLS layout is
// byte-for-byte what it was before this existed.
function scrayZoomTransformValue() {
    if (zoomScale <= 1 && !zoomTx && !zoomTy) return 'none';
    return 'translate(' + zoomTx.toFixed(2) + 'px, ' + zoomTy.toFixed(2) + 'px) scale(' + zoomScale.toFixed(4) + ')';
}

function scrayZoomApply() {
    const t = scrayZoomTargets();
    if (t) {
        t.video.style.setProperty('transform', scrayZoomTransformValue(), 'important');
        t.video.style.setProperty('transform-origin', 'center center', 'important');
    }
    // Drives the crop and touch-action rules in style.css. Set on the body
    // rather than the wrapper because the wrapper is rebuilt on every source
    // change and the body is not.
    document.body.classList.toggle('scray-zoomed', zoomScale > 1);
    // Outside the `if` on purpose: a reset fired when no player is in
    // the DOM still has to clear a badge left over from the last one.
    scrayZoomUpdateBadge();
}

function scrayZoomScheduleApply() {
    if (zoomRafPending) return;
    zoomRafPending = true;
    requestAnimationFrame(() => {
        zoomRafPending = false;
        scrayZoomApply();
    });
}

// Keep the picture covering the viewport: pan is only allowed as far as the
// magnified frame's own edge, and is pinned to centre on any axis where the
// frame is still smaller than the box. object-fit:contain means the thing
// being clamped is the letterboxed PICTURE, not the element box - which is
// why the intrinsic dimensions are needed here.
function scrayZoomClampPan() {
    const t = scrayZoomTargets();
    if (!t) { zoomTx = 0; zoomTy = 0; return; }
    // Two different boxes, and in MPB they are NOT the same one: the wrapper
    // is what crops, but the picture is letterboxed inside the VIDEO element,
    // which the docked layout centres inside a taller wrapper. FLS and MPFS
    // happen to have them coincide, which is why one box was enough before.
    const W = t.wrapper.clientWidth || 1;
    const H = t.wrapper.clientHeight || 1;
    const boxW = t.video.clientWidth || W;
    const boxH = t.video.clientHeight || H;
    const ar = (t.video.videoWidth && t.video.videoHeight)
        ? (t.video.videoWidth / t.video.videoHeight)
        : (boxW / boxH);
    let baseW = boxW, baseH = boxW / ar;
    if (baseH > boxH) { baseH = boxH; baseW = boxH * ar; }
    const maxTx = Math.max(0, (baseW * zoomScale - W) / 2);
    const maxTy = Math.max(0, (baseH * zoomScale - H) / 2);
    zoomTx = Math.max(-maxTx, Math.min(maxTx, zoomTx));
    zoomTy = Math.max(-maxTy, Math.min(maxTy, zoomTy));
}

function scrayZoomReset(opts) {
    const wasZoomed = zoomScale > 1;
    zoomScale = 1;
    zoomTx = 0;
    zoomTy = 0;
    scrayZoomApply();
    if (wasZoomed && opts && opts.feedback) showPlayerFeedback('Zoom 100%', 'top-left');
}
window.scrayZoomReset = scrayZoomReset;

// The badge lives beside the clock, in the same absolutely-positioned layer,
// so it inherits the container's FLS rotation for free - no counter-rotation
// maths, exactly like the clock itself.
function scrayZoomBadge() {
    const clock = document.getElementById('plyr-uk-clock');
    if (!clock || !clock.parentElement) return null;
    let badge = document.getElementById('plyr-zoom-badge');
    if (!badge) {
        badge = document.createElement('div');
        badge.id = 'plyr-zoom-badge';
        badge.title = 'Tap to reset zoom';
        badge.addEventListener('click', (ev) => {
            ev.stopPropagation();
            scrayZoomReset({ feedback: true });
        });
    }
    // Plyr rebuilds its container on source changes and the clock gets
    // re-homed with it, so re-parent every time rather than only on create.
    if (badge.parentElement !== clock.parentElement) clock.parentElement.appendChild(badge);
    return badge;
}

function scrayZoomUpdateBadge() {
    const badge = scrayZoomBadge();
    if (!badge) return;
    if (zoomScale <= 1) {
        badge.classList.remove('visible');
        return;
    }
    badge.textContent = Math.round(zoomScale * 100) + '%';
    // Shadow the clock rather than restating its rules per mode. The three
    // surfaces disagree on all of it: MPB has the clock absolute at right 60px
    // inside .plyr, FLS absolute at 110px, and MPFS fixed against the viewport
    // at 12px with a higher z-index, because .plyr's own box collapses there.
    // Reading the computed values back means one code path covers all three.
    const clock = document.getElementById('plyr-uk-clock');
    const cs = window.getComputedStyle(clock);
    const clockRight = parseFloat(cs.right) || 0;
    badge.style.position = cs.position;
    badge.style.zIndex = cs.zIndex;
    badge.style.top = cs.top;
    badge.style.left = 'auto';
    badge.style.bottom = 'auto';
    badge.style.right = (clockRight + clock.offsetWidth + ZOOM_BADGE_GAP_PX) + 'px';
    badge.classList.add('visible');
}

function scrayZoomTouchDist(a, b) {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

// FLS's rotate(90deg) maps a local (x, y) onto screen (-y, x); inverting that
// gives local = (screenY, -screenX). ⚙️ If panning comes out mirrored, this is
// the one place to flip it.
function scrayZoomScreenToLocalDelta(dx, dy) {
    return manualRotationActive ? { x: dy, y: -dx } : { x: dx, y: dy };
}

// Absolute screen point -> local px measured from the wrapper's centre. The
// centre survives the rotation untouched, because rotate(90deg) spins the box
// about exactly that point - so the bounding box's centre is still the
// element's centre, and no un-rotating of the rect is needed.
function scrayZoomScreenToLocalPoint(sx, sy) {
    const t = scrayZoomTargets();
    if (!t) return { x: 0, y: 0 };
    const r = t.wrapper.getBoundingClientRect();
    return scrayZoomScreenToLocalDelta(sx - (r.left + r.width / 2), sy - (r.top + r.height / 2));
}

function scrayZoomTouchStart(e) {
    if (!scrayZoomModeActive()) return;
    if (!e.touches || e.touches.length < 2) return;
    const t = scrayZoomTargets(true);
    if (!t || !t.container.contains(e.target)) return;
    // Anything that runs its own gesture keeps it: the controls bar (which
    // carries the pause-menu circles), the permanent progress bar, the
    // scrubbar markers.
    if (e.target.closest && (e.target.closest('.plyr__controls') || e.target.closest('#permanentProgressBar'))) return;

    zoomPinchActive = true;
    window.scrayZoomGestureActive = true;
    zoomPinchStartDist = scrayZoomTouchDist(e.touches[0], e.touches[1]);
    zoomPinchStartScale = zoomScale;
    const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    zoomPanLastLocal = scrayZoomScreenToLocalPoint(midX, midY);
    e.stopPropagation();
    e.preventDefault();
}

function scrayZoomTouchMove(e) {
    if (!zoomPinchActive) return;
    if (!e.touches || e.touches.length < 2) return;
    e.stopPropagation();
    e.preventDefault();

    const dist = scrayZoomTouchDist(e.touches[0], e.touches[1]);
    const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    const mid = scrayZoomScreenToLocalPoint(midX, midY);

    // 1 - pan, from how far the midpoint itself travelled.
    if (zoomPanLastLocal) {
        zoomTx += mid.x - zoomPanLastLocal.x;
        zoomTy += mid.y - zoomPanLastLocal.y;
    }
    zoomPanLastLocal = mid;

    // 2 - scale, anchored so whatever frame detail sits under the midpoint
    // stays under it. With transform: translate(t) scale(s), a content point p
    // lands at t + s*p, so holding p fixed across a scale change means
    // t' = mid - ((mid - t) / s) * s'.
    if (zoomPinchStartDist > 10 && dist > 10) {
        const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomPinchStartScale * (dist / zoomPinchStartDist)));
        if (zoomScale > 0) {
            zoomTx = mid.x - ((mid.x - zoomTx) / zoomScale) * next;
            zoomTy = mid.y - ((mid.y - zoomTy) / zoomScale) * next;
        }
        zoomScale = next;
    }

    scrayZoomClampPan();
    scrayZoomScheduleApply();
}

function scrayZoomTouchEnd(e) {
    const remaining = (e.touches && e.touches.length) || 0;
    if (!zoomPinchActive && !window.scrayZoomGestureActive) return;
    if (remaining >= 2) return; // still a pinch, just a third finger leaving

    if (zoomPinchActive) {
        zoomPinchActive = false;
        zoomPanLastLocal = null;
        if (zoomScale <= ZOOM_SNAP_OUT) {
            scrayZoomReset();
        } else {
            scrayZoomClampPan();
            scrayZoomApply();
        }
    }

    if (remaining > 0) {
        // A finger is still down. Stay latched, or the leftover contact gets
        // picked up as a fresh one-finger scrub the moment it moves - using
        // the startX/startY of a touch that began the pinch.
        window.scrayZoomSuppressUntil = Date.now() + 2000;
        return;
    }

    window.scrayZoomGestureActive = false;
    // Both fingers fire a touchend the tap handlers would otherwise count
    // as taps. 400ms clears the 300ms double-tap window.
    window.scrayZoomSuppressUntil = Date.now() + 400;
}

// One shared test for "a pinch is happening, or just did" - the scrub and
// tap handlers all consult this rather than counting touches themselves.
window.scrayZoomBlocksGestures = function () {
    return !!window.scrayZoomGestureActive || Date.now() < (window.scrayZoomSuppressUntil || 0);
};

// Capture phase on document, so these run BEFORE the wrapper's bubble-phase
// scrub listeners and can stopPropagation them away. On document rather than
// the wrapper because Plyr throws the wrapper away on every source change,
// and the install guard means this only ever attaches once.
if (!window.__scrayZoomInstalled) {
    window.__scrayZoomInstalled = true;
    document.addEventListener('touchstart', scrayZoomTouchStart, { passive: false, capture: true });
    document.addEventListener('touchmove', scrayZoomTouchMove, { passive: false, capture: true });
    document.addEventListener('touchend', scrayZoomTouchEnd, { passive: false, capture: true });
    document.addEventListener('touchcancel', scrayZoomTouchEnd, { passive: false, capture: true });
    // The address bar showing/hiding resizes the box under a live zoom, which
    // can leave the pan outside its limits. No-op at 100%.
    window.addEventListener('resize', () => {
        if (zoomScale <= 1) return;
        scrayZoomClampPan();
        scrayZoomApply();
    });
}

// =========================================
// ⚙️ ONE-FINGER ZOOM  (13.55: tap, then touch again and drag, in the left zone;
//    13.186: the play/pause zone as well - see SCRAY_OFZ_INCLUDES_PLAY_PAUSE)
// =========================================
// The left zone is the slice of the picture left of the grid's leftmost line.
// It is measured exactly the way handleDoubleTap measures its zones, so it
// always matches the grid you see:
//   FLS and device landscape: the left third.
//   MPFS: the left quarter, inside the double-tap band.
//   MPB:  the left quarter, full height.
// In that zone:
//   tap, then touch again and drag UP   -> zoom in
//   tap, then touch again and drag DOWN -> zoom out
// Zoom only (13.58). Panning lives on the controls bar - see below. Any other
// drag from the zone, zoomed or not, is left to the scrub and the swipes.
// "Up" is the picture's own up, so in FLS it is along the screen's long edge -
// every delta goes through scrayZoomScreenToLocalDelta, like the pinch.
//
// Nothing is taken until the finger has moved ONE_FINGER_ZOOM_COMMIT_PX. A
// plain tap, the MPB/MPFS double tap (fullscreen) and the FLS triple tap never
// move, so they reach handleDoubleTap untouched. Once it commits it owns the
// touch the same way the pinch does: capture phase on document,
// stopPropagation, and scrayZoomGestureActive raised - so the scrub, both
// swipe-to-exits and the double/triple-tap counters all stand down.
const ONE_FINGER_ZOOM_TAP_MS = 250;           // ⚙️ the first touch must lift within this to count as the tap
const ONE_FINGER_ZOOM_TAP_SLOP_PX = 10;       // ⚙️ ...having moved less than this
const ONE_FINGER_ZOOM_GAP_MS = 300;           // ⚙️ the second touch must land within this of the tap lifting
const ONE_FINGER_ZOOM_COMMIT_PX = 8;          // ⚙️ drag this far before it takes over - keep under the scrub's 10px
const ONE_FINGER_ZOOM_PX_PER_DOUBLING = 120;   // ⚙️ finger travel that doubles (up) or halves (down) the zoom
// ⚙️ true: zoom about the middle of what's on screen. false: about the point
// the finger went down - which is always near the left edge, by design.
const ONE_FINGER_ZOOM_ABOUT_VIEW_CENTRE = true;

let ofzLastTapAt = 0;   // when the last left-zone tap lifted
let ofzTouch = null;    // the touch being watched, until it lifts

// Which part of the picture a screen point is in, by handleDoubleTap's rules.
// ⚙️ 13.186: the left zone AND the play/pause zone next to it - so FLS and
// device landscape take the left two thirds, MPB and MPFS the left half.
// Set SCRAY_OFZ_INCLUDES_PLAY_PAUSE false to go back to the left zone only.
const SCRAY_OFZ_INCLUDES_PLAY_PAUSE = true;
function scrayOneFingerZoomInZone(x, y) {
    const t = scrayZoomTargets(true);
    if (!t) return false;
    const rect = t.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
    const remap = manualRotationActive ? remapForManualRotation(x, y, rect) : null;
    const lx = remap ? remap.x : x - rect.left;
    const ly = remap ? remap.y : y - rect.top;
    const w = remap ? remap.width : rect.width;
    const h = remap ? remap.height : rect.height;
    // FLS and device landscape: thirds - the left third is left of the first
    // line, the play/pause third left of the second.
    if (isForcedOrRealLandscapeMobile() && window.innerWidth <= 1024) {
        return lx < (SCRAY_OFZ_INCLUDES_PLAY_PAUSE ? (w / 3) * 2 : w / 3);
    }
    // MPFS keeps its zones inside the band (see MPFS_BAND_* in handleDoubleTap).
    if (document.body.classList.contains('portrait-fullscreen')) {
        const top = h / 3;
        const bottom = Math.max(top + 1, h - 152);
        if (ly < top || ly > bottom) return false;
    }
    // MPB and MPFS: quarters - the left quarter is left of the first line,
    // the play/pause quarter left of the middle one.
    return lx < (SCRAY_OFZ_INCLUDES_PLAY_PAUSE ? w / 2 : w / 4);
}

// Things on the picture that run their own touch.
function scrayOneFingerZoomExcluded(target, x, y) {
    if (target && target.closest && target.closest(
        '.plyr__controls, .plyr__progress, #permanentProgressBar, .plyr-frame-step-group, ' +
        '#plyr-zoom-badge, #historyPanel, #basketPanel, #scrayFsPanelBackdrop')) return true;
    return typeof scrayPointInControlArea === 'function' && scrayPointInControlArea(x, y);
}

// A committed drag has lifted (or been cancelled): settle the zoom and stand
// the other gestures back up after the same grace the pinch gives them.
function scrayOneFingerZoomSettle() {
    if (zoomScale <= ZOOM_SNAP_OUT) {
        scrayZoomReset();
    } else {
        scrayZoomClampPan();
        scrayZoomApply();
    }
    window.scrayZoomGestureActive = false;
    window.scrayZoomSuppressUntil = Date.now() + 400;
}

function scrayOneFingerZoomStart(e) {
    const prev = ofzTouch;
    ofzTouch = null;
    if (!e.touches || e.touches.length !== 1) {
        // A second finger landed: the pinch has already taken the gesture in
        // its own touchstart, so only a drag of ours with no pinch behind it
        // needs settling here.
        if (prev && prev.mode && !zoomPinchActive) scrayOneFingerZoomSettle();
        return;
    }
    if (!scrayZoomModeActive() || zoomPinchActive) return;
    if (window.scrayZoomBlocksGestures()) return;
    const t = e.touches[0];
    const targets = scrayZoomTargets(true);
    if (!targets || !targets.container.contains(e.target)) return;
    if (scrayOneFingerZoomExcluded(e.target, t.clientX, t.clientY)) return;
    if (!scrayOneFingerZoomInZone(t.clientX, t.clientY)) return;

    const now = Date.now();
    ofzTouch = {
        id: t.identifier,
        startX: t.clientX,
        startY: t.clientY,
        at: now,
        armed: now - ofzLastTapAt <= ONE_FINGER_ZOOM_GAP_MS,
        moved: false,
        mode: null,        // 'zoom' once committed
        commitY: 0,
        startScale: zoomScale,
        anchor: { x: 0, y: 0 }
    };
    ofzLastTapAt = 0;
}

function scrayOneFingerZoomMove(e) {
    const g = ofzTouch;
    if (!g) return;
    if (!e.touches || e.touches.length !== 1 || zoomPinchActive) {
        ofzTouch = null;
        if (g.mode && !zoomPinchActive) scrayOneFingerZoomSettle();
        return;
    }
    const t = e.touches[0];
    if (t.identifier !== g.id) return;
    const d = scrayZoomScreenToLocalDelta(t.clientX - g.startX, t.clientY - g.startY);

    if (!g.mode) {
        const far = Math.max(Math.abs(d.x), Math.abs(d.y));
        if (far > ONE_FINGER_ZOOM_TAP_SLOP_PX) g.moved = true;
        if (far < ONE_FINGER_ZOOM_COMMIT_PX) {
            // A tap-then-touch is heading for a zoom: don't let MPB's list
            // start scrolling under it. Not stopped - the scrub still sees it.
            if (g.armed && e.cancelable) e.preventDefault();
            return;
        }
        g.moved = true;
        // Only a tap-then-drag that heads up or down is a zoom. Anything else
        // is an ordinary drag - the scrub's.
        if (!g.armed || Math.abs(d.y) <= Math.abs(d.x)) { ofzTouch = null; return; }
        g.mode = 'zoom';
        g.commitY = d.y;
        g.startScale = zoomScale;
        if (!ONE_FINGER_ZOOM_ABOUT_VIEW_CENTRE) g.anchor = scrayZoomScreenToLocalPoint(g.startX, g.startY);
        window.scrayZoomGestureActive = true;
        // Grid away, and a bar this touch raised goes back down - as a scrub does.
        if (typeof window.scrayOnScrubBegin === 'function') window.scrayOnScrubBegin();
    }

    e.stopPropagation();
    if (e.cancelable) e.preventDefault();

    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX,
        g.startScale * Math.pow(2, -(d.y - g.commitY) / ONE_FINGER_ZOOM_PX_PER_DOUBLING)));
    // Same anchoring as the pinch: t' = a - ((a - t) / s) * s'.
    if (zoomScale > 0) {
        zoomTx = g.anchor.x - ((g.anchor.x - zoomTx) / zoomScale) * next;
        zoomTy = g.anchor.y - ((g.anchor.y - zoomTy) / zoomScale) * next;
    }
    zoomScale = next;
    scrayZoomClampPan();
    scrayZoomScheduleApply();
}

function scrayOneFingerZoomEnd(e) {
    const g = ofzTouch;
    if (!g) return;
    if (![...(e.changedTouches || [])].some(t => t.identifier === g.id)) return;
    ofzTouch = null;
    if (g.mode) {
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        scrayOneFingerZoomSettle();
        return;
    }
    // A quick, still touch is the tap that arms the next one. Recorded AFTER
    // everything else has seen it - this listener never swallows a tap.
    if (e.type === 'touchend' && !g.moved && Date.now() - g.at <= ONE_FINGER_ZOOM_TAP_MS) {
        ofzLastTapAt = Date.now();
    }
}

// Registered after the pinch's listeners on purpose: on a second finger the
// pinch's touchstart has already claimed the gesture by the time ours runs.
if (!window.__scrayOneFingerZoomInstalled) {
    window.__scrayOneFingerZoomInstalled = true;
    document.addEventListener('touchstart', scrayOneFingerZoomStart, { passive: false, capture: true });
    document.addEventListener('touchmove', scrayOneFingerZoomMove, { passive: false, capture: true });
    document.addEventListener('touchend', scrayOneFingerZoomEnd, { passive: false, capture: true });
    document.addEventListener('touchcancel', scrayOneFingerZoomEnd, { passive: false, capture: true });
}

// =========================================
// ⚙️ Controls bar: a drag that starts on it pans the zoomed video
// =========================================
// A zoomed frame has more range than two pinch fingers have room to pan
// across, and the controls bar is dead space the rest of the time - so a
// single-finger drag that STARTS on the bar grabs the picture. From there the
// finger can go anywhere on screen, in any direction, and the picture follows
// it (13.58; sideways only before that).
//
// MPFS first; MPB and FLS as well since 13.57. Device landscape and the
// mini-player are left out. Directions are the picture's own, so every delta
// goes through scrayZoomScreenToLocalDelta, like the pinch.
//
// FLS: at 100% a drag on the bar still moves the rotated player up and down
// (the repositioning drag in enableAnywhereScrubbing). While zoomed it pans
// instead, so from touchdown every bar touchmove is kept away from that drag.
//
// 13.59: the strip ABOVE THE GRID's top edge starts a pan the same way. That
// edge is read off the drawn grid itself (scrayTopGridLineLocalY), so it is
// wherever the grid is: a third of the way down in MPFS, the thin line under
// the clock in MPB and FLS. A tap there is still a tap (the clock, the badge),
// and a tap-then-drag up or down in the part that overlaps the one-finger
// zoom's left zone is still a zoom.
//
// The mpfs* names are from when this was MPFS-only.

const MPFS_CONTROLS_PAN_GAIN = 1;             // ⚙️ px of pan per px of finger
const MPFS_CONTROLS_PAN_COMMIT_PX = 8;        // ⚙️ drag this far before it commits
const MPFS_CONTROLS_PAN_CLICK_BLOCK_MS = 400; // ⚙️ swallow the trailing click

let mpfsPanArmed = false;
let mpfsPanActive = false;
let mpfsPanStartX = 0;
let mpfsPanStartY = 0;
let mpfsPanLastLocal = { x: 0, y: 0 };
let mpfsPanClickBlockUntil = 0;
let mpfsPanFromBar = false;  // started on the bar, not above the grid
// ⚙️ PAN ZONES WHILE ZOOMED (13.185). A touch that lands in any pan zone -
// the bar, the strip above the grid, or (new) the play/pause zone - belongs
// to the pan from touchdown: the scrub doesn't arm and the swipe gestures
// (FLS exit / peek, device-landscape and MPFS swipe-down exit) don't track
// it, whether or not it goes on to move. Taps are untouched: a pan only
// commits after MPFS_CONTROLS_PAN_COMMIT_PX, so the double tap still plays
// and pauses. Cleared a tick after the finger lifts, once every touchend
// listener has had its look.
let scrayPanZoneTouch = false;
window.scrayPanZoneTouch = () => scrayPanZoneTouch;
window.scrayPanActive = () => mpfsPanActive;
// A control-area touch whose raise is waiting to see if it is a tap (13.88).
let scrayGesturePendingRaise = false;

// Which player the bar pan runs in, or null.
function mpfsControlsPanMode() {
    if (manualRotationActive) return 'FLS';
    if (window.plyrPlayer?.fullscreen?.active) {
        return window.matchMedia('(orientation: portrait)').matches ? 'MPFS' : null;
    }
    return scrayIsMpb() ? 'MPB' : null;
}

function mpfsControlsPanEligible() {
    if (zoomScale <= 1) return false;        // nothing to pan at 100%
    if (zoomPinchActive) return false;       // the pinch owns the gesture
    if (!scrayZoomModeActive()) return false; // not the mini-player
    return !!mpfsControlsPanMode();
}

// The grid's top edge, in px down from the top of the picture as the picture
// is seen (so along the screen's X in FLS), or null when no grid is laid out.
// Measured from whichever set of segments CSS is showing - the guides only
// fade with opacity, so they keep their boxes even while hidden.
function scrayTopGridLineLocalY(wrapper) {
    const guides = wrapper && wrapper.querySelector('.fls-tap-guides');
    if (!guides) return null;
    const w = wrapper.getBoundingClientRect();
    for (const seg of guides.querySelectorAll('.fls-tap-guide, .mpfs-tap-guide')) {
        if (getComputedStyle(seg).display === 'none') continue;
        const r = seg.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        // rotate(90deg) turns the picture's top edge to face the screen's right.
        return manualRotationActive ? (w.right - r.right) : (r.top - w.top);
    }
    return null;
}

// Whether a screen point is in the play/pause double-tap zone, by
// handleDoubleTap's own rules (13.185):
//   FLS / device landscape: the middle third
//   MPFS: the second quarter, inside the double-tap band
//   MPB:  the second quarter, full height
// Measured like scrayOneFingerZoomInZone, against the same container.
// Keep in step with handleDoubleTap if its zones move.
function scrayPointInPlayPauseZone(x, y) {
    const t = scrayZoomTargets(true);
    if (!t) return false;
    const rect = t.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
    const remap = manualRotationActive ? remapForManualRotation(x, y, rect) : null;
    const lx = remap ? remap.x : x - rect.left;
    const ly = remap ? remap.y : y - rect.top;
    const w = remap ? remap.width : rect.width;
    const h = remap ? remap.height : rect.height;
    if (isForcedOrRealLandscapeMobile() && window.innerWidth <= 1024) {
        return lx >= w / 3 && lx < (w / 3) * 2;
    }
    if (document.body.classList.contains('portrait-fullscreen')) {
        const top = h / 3;                       // MPFS_BAND_TOP_FRAC
        const bottom = Math.max(top + 1, h - 152); // MPFS_BAND_BOTTOM_PX
        if (ly < top || ly > bottom) return false;
    }
    return lx >= w / 4 && lx < w / 2;
}

// Whether a screen point is on the picture, above the grid's top edge.
function scrayPointAboveTopGridLine(x, y) {
    const t = scrayZoomTargets(true);
    if (!t) return false;
    const line = scrayTopGridLineLocalY(t.wrapper);
    if (line === null || line <= 0) return false;
    const w = t.wrapper.getBoundingClientRect();
    if (x < w.left || x > w.right || y < w.top || y > w.bottom) return false;
    const ly = manualRotationActive ? remapForManualRotation(x, y, w).y : y - w.top;
    return ly < line;
}

function mpfsControlsPanStart(e) {
    mpfsPanArmed = false;
    mpfsPanActive = false;
    scrayPanZoneTouch = false;
    if (!e.touches || e.touches.length !== 1) return;
    if (!mpfsControlsPanEligible()) return;

    const target = e.target;
    if (!target || !target.closest) return;
    // Never the things that already own a drag, or the tap-to-reset badge.
    if (target.closest('.plyr__progress, #permanentProgressBar, #plyr-zoom-badge, .plyr-frame-step-group')) return;
    // The controls bar, or the picture above the grid's top edge.
    //
    // 13.88: by POSITION as well as by target. A hidden bar carries
    // pointer-events:none, so the touch lands on the video underneath and
    // closest('.plyr__controls') finds nothing - which is why this only ever
    // panned while the controls happened to be showing. scrayPointInControlArea
    // already accounts for the hidden bar being parked below its own height,
    // so it answers the question the target cannot.
    const onBar = !!target.closest('.plyr__controls') ||
        (typeof scrayPointInControlArea === 'function' &&
         scrayPointInControlArea(e.touches[0].clientX, e.touches[0].clientY));
    if (!onBar) {
        // Not the leftover finger of a pinch, nor straight after one.
        if (window.scrayZoomBlocksGestures()) return;
        const t = scrayZoomTargets(true);
        if (!t || !t.container.contains(target)) return;
        const px = e.touches[0].clientX, py = e.touches[0].clientY;
        // The strip above the grid, or the play/pause zone (13.185).
        if (!scrayPointAboveTopGridLine(px, py) && !scrayPointInPlayPauseZone(px, py)) return;
    }
    mpfsPanFromBar = onBar;
    scrayPanZoneTouch = true;

    mpfsPanStartX = e.touches[0].clientX;
    mpfsPanStartY = e.touches[0].clientY;
    mpfsPanLastLocal = { x: 0, y: 0 };
    mpfsPanArmed = true;
}

function mpfsControlsPanMove(e) {
    if (!mpfsPanArmed) return;
    if (!e.touches || e.touches.length !== 1 || !mpfsControlsPanEligible()) {
        if (mpfsPanActive && !zoomPinchActive) window.scrayZoomGestureActive = false;
        mpfsPanArmed = false;
        mpfsPanActive = false;
        return;
    }
    // The one-finger zoom (registered before this) has taken this touch: a
    // tap-then-drag up or down that began where the top strip and its left
    // zone overlap.
    if (!mpfsPanActive && ofzTouch && ofzTouch.mode) {
        mpfsPanArmed = false;
        return;
    }

    const d = scrayZoomScreenToLocalDelta(
        e.touches[0].clientX - mpfsPanStartX,
        e.touches[0].clientY - mpfsPanStartY
    );

    if (!mpfsPanActive) {
        // FLS: the bar's repositioning drag would move the player under the
        // pan, so it doesn't get even the first few px of a zoomed bar touch.
        // A tap has no moves to lose, so the buttons are unaffected.
        if (manualRotationActive && mpfsPanFromBar) {
            e.stopPropagation();
            if (e.cancelable) e.preventDefault();
        }
        // From the picture: don't let MPB's page start scrolling under a
        // touch that is heading for a pan (13.185).
        if (!mpfsPanFromBar && e.cancelable) e.preventDefault();
        // Commit on a drag in any direction. A tap has to stay a tap so the
        // buttons keep working.
        if (Math.max(Math.abs(d.x), Math.abs(d.y)) < MPFS_CONTROLS_PAN_COMMIT_PX) return;
        mpfsPanActive = true;
        // Measure from the commit point, not the touchdown, or the picture
        // jumps by the whole threshold the instant it engages.
        mpfsPanLastLocal = d;
        if (!mpfsPanFromBar) {
            // From the picture: the scrub, swipes and tap counters stand down,
            // and a bar this touch raised goes away, as for a scrub.
            window.scrayZoomGestureActive = true;
            if (typeof window.scrayOnScrubBegin === 'function') window.scrayOnScrubBegin();
        }
        // The grid stays up for the whole pan, from any zone (13.185) - it is
        // what you steer by. The touchmove that would otherwise put it away
        // checks scrayPanActive, and it lingers as usual once the finger lifts.
        if (typeof scrayWakeTapGuides === 'function') scrayWakeTapGuides();
    }

    // Owned from here - keep Plyr's own bar handlers out of it.
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();

    // The touch stays this bar's wherever the finger goes, so moves off the
    // bar and over the picture keep coming here.
    zoomTx += (d.x - mpfsPanLastLocal.x) * MPFS_CONTROLS_PAN_GAIN;
    zoomTy += (d.y - mpfsPanLastLocal.y) * MPFS_CONTROLS_PAN_GAIN;
    mpfsPanLastLocal = d;
    scrayZoomClampPan();
    scrayZoomScheduleApply();
}

function mpfsControlsPanEnd(e) {
    if (mpfsPanActive) {
        // A touchend on a button still synthesises a click, and preventDefault
        // on touchmove is not reliable about suppressing it inside Plyr's bar -
        // so a pan that finished over Play would toggle playback.
        mpfsPanClickBlockUntil = Date.now() + MPFS_CONTROLS_PAN_CLICK_BLOCK_MS;
        // Nor is the end of a pan a tap: keep it out of handleDoubleTap's
        // count, and out of FLS's repositioning drag.
        if (e) {
            e.stopPropagation();
            if (e.cancelable) e.preventDefault();
        }
        if (!mpfsPanFromBar && !zoomPinchActive) {
            window.scrayZoomGestureActive = false;
            window.scrayZoomSuppressUntil = Date.now() + 400;
        }
    }
    mpfsPanArmed = false;
    mpfsPanActive = false;
    // After the other touchend listeners (stopScrub's swipes run on window).
    if (scrayPanZoneTouch) setTimeout(() => { scrayPanZoneTouch = false; }, 0);
}

if (!window.__scrayMpfsControlsPanInstalled) {
    window.__scrayMpfsControlsPanInstalled = true;

    // touch-action is injected here rather than added to style.css because the
    // gesture and the rule that makes it possible are one thing, and this way a
    // single patch covers both bundles. The global `manipulation` still lets the
    // browser claim a one-finger horizontal drag on the bar and cancel the touch
    // sequence mid-drag. Keyed on .scray-zoomed so the bar is untouched at 100%.
    // none in MPFS, FLS and MPB alike - the pan goes in every direction now, so
    // MPB's page no longer scrolls through a zoomed player's bar. The progress
    // bar keeps today's behaviour everywhere.
    const panStyle = document.createElement('style');
    panStyle.id = 'scray-mpfs-controls-pan-style';
    panStyle.textContent =
        'body.scray-zoomed.portrait-fullscreen .plyr__controls,' +
        'body.scray-zoomed.manual-rotate-landscape .plyr__controls,' +
        'body.scray-zoomed.portrait-inline .plyr__controls{touch-action:none !important;}' +
        'body.scray-zoomed .plyr__controls .plyr__progress{touch-action:manipulation !important;}';
    (document.head || document.documentElement).appendChild(panStyle);

    // Capture phase on document, for the same reasons the zoom module is: it
    // has to beat Plyr's own bubble-phase bar listeners, and the bar is thrown
    // away and rebuilt on every source change. Registered AFTER the zoom
    // module, so scrayZoomTouchStart still gets first refusal on two fingers.
    document.addEventListener('touchstart', mpfsControlsPanStart, { passive: false, capture: true });
    document.addEventListener('touchmove', mpfsControlsPanMove, { passive: false, capture: true });
    document.addEventListener('touchend', mpfsControlsPanEnd, { passive: false, capture: true });
    document.addEventListener('touchcancel', mpfsControlsPanEnd, { passive: false, capture: true });
    document.addEventListener('click', (ev) => {
        if (Date.now() >= mpfsPanClickBlockUntil) return;
        mpfsPanClickBlockUntil = 0; // one-shot
        ev.stopPropagation();
        ev.preventDefault();
    }, true);
}

function applyManualRotationStyles() {
    // native 15.81: re-seat the FLS bookmark cluster once this layout has landed.
    setTimeout(scrayPlaceBmCluster, 0);
    setTimeout(scrayPlaceBmCluster, 400);
    const targets = getManualRotationTargets();
    if (!targets || !targets.container) {
        console.warn('[rotate] applyManualRotationStyles: no container, aborting');
        return;
    }
    const { container, wrapper, video, controls, progressBar, title } = targets;

    // Use actual pixel dimensions rather than vw/vh - more reliable across
    // mobile browser chrome show/hide during fullscreen transitions
    const screenW = window.innerWidth;
    const screenH = window.innerHeight;

    // Incorporate the manual position offset (px) directly into the
    // container's vertical anchor. Since 'top' sets the untransformed
    // layout position and rotate(90deg) spins the box around its own
    // center afterward (no further displacement), adding pixels here
    // reliably shifts the whole rotated box up/down on the physical
    // screen - unambiguous regardless of the rotation math.
    const centerTopPx = (screenH / 2) + manualRotationOffsetY;

    // Rotate the whole fullscreen box (video + controls together) as one unit
    setImportantStyles(container, {
        position: 'fixed',
        top: centerTopPx + 'px',
        left: '50%',
        right: 'auto',
        bottom: 'auto',
        width: screenH + 'px',
        height: screenW + 'px',
        'max-width': screenH + 'px',
        'max-height': screenW + 'px',
        margin: '0',
        padding: '0',
        // ⚙️ THE SURFACE RIDING UP WHILE YOU TYPE (13.138).
        //
        // This box is `position: fixed`, so it is laid out against the LAYOUT
        // viewport. When iOS opens the keyboard it does not resize that viewport -
        // it SCROLLS the page to lift the focused input clear of the keyboard, and
        // the visual viewport slides down the document while the layout one stays
        // put. Everything fixed therefore appears to travel UP by the gap, all
        // together: video, title, pill, controls, circles. Nothing has moved
        // relative to anything else, which is why it reads as "the whole thing
        // jumped" rather than as one element misplacing itself.
        //
        // --pills-top-offset is exactly that gap, published by adjustForKeyboard()
        // in randomiser.js on every viewport resize and scroll, and absent (so 0)
        // whenever the keyboard is down. 13.82 already used it to rescue the pills
        // bar from the same fate; the fullscreen surface was simply never given
        // it. Adding it back as a translate cancels the scroll.
        //
        // It goes FIRST because transform functions compose outermost-first: ahead
        // of the rotate it is a plain screen-space nudge, in the same space the gap
        // was measured in. Behind the rotate it would be 120px sideways. (13.119's
        // rule in its safe form: what is written here is the DIFFERENCE between the
        // two viewports, not a coordinate taken from one and applied in the other.)
        //
        // Keeping it as a var() rather than a scraped number means the value can
        // change on every visualViewport event without re-running this function -
        // custom properties resolve at computed-value time, so the inline transform
        // re-evaluates on its own. No re-measure, no layout pass, nothing to get
        // out of step.
        //
        // Peek slides the rotated box off to the right (see setFlsPeek).
        transform: 'translateY(var(--pills-top-offset, 0px)) ' +
            (flsPeekActive ? `translateX(${flsPeekShiftPx()}px) ` : '') +
            'translate(-50%, -50%) rotate(90deg)',
        'transform-origin': 'center center',
        // Just under a history/basket panel opened over FLS.
        'z-index': scrayFsPanelOpen() ? SCRAY_FS_PANEL_PLAYER_Z : '2147483647'
    });

    setImportantStyles(wrapper, {
        position: 'absolute',
        top: MANUAL_ROTATE_VIDEO_INSET_PX + 'px',
        left: MANUAL_ROTATE_VIDEO_INSET_PX + 'px',
        width: `calc(100% - ${MANUAL_ROTATE_VIDEO_INSET_PX * 2}px)`,
        height: `calc(100% - ${MANUAL_ROTATE_VIDEO_INSET_PX * 2}px)`,
        'max-width': `calc(100% - ${MANUAL_ROTATE_VIDEO_INSET_PX * 2}px)`,
        'max-height': `calc(100% - ${MANUAL_ROTATE_VIDEO_INSET_PX * 2}px)`,
        margin: '0',
        padding: '0',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        overflow: 'hidden'
    });

    // Zoom pan limits depend on the box size, which is what has just
    // changed - re-clamp before the transform is written back out.
    scrayZoomClampPan();
    setImportantStyles(video, {
        position: 'static',
        width: '100%',
        height: '100%',
        'max-width': '100%',
        'max-height': '100%',
        'min-width': '0',
        'min-height': '0',
        transform: scrayZoomTransformValue(),
        'object-fit': 'contain',
        margin: '0',
        padding: '0'
    });

    // Measure the progress bar's own height BEFORE repositioning it, while
    // it's still sitting in its prior (unrotated) layout state
    const progressBarHeightPx = progressBar ? progressBar.offsetHeight : 20;

    setImportantStyles(controls, {
        position: 'absolute',
        bottom: 'calc(5% + 2px)',
        left: '50%',
        right: 'auto',
        transform: 'translateX(-50%)',
        width: 'auto',
        'max-width': '90%',
        display: 'flex',
        'justify-content': 'center',
        'align-items': 'center',
        'z-index': '2147483647'
    });

    // Video title + filter pill, laid out like a chart's y-axis label: pinned
    // to the rotated container's LEFT edge, centred along it, and counter-
    // rotated -90deg.
    //
    // The container is already rotate(90deg), so a child at rotate(-90deg)
    // composes to a net rotation of zero - the block renders upright in
    // PHYSICAL screen terms. And the container's local left edge maps to the
    // physical TOP edge under that same +90deg. Net effect: the block lands
    // in exactly the same absolute screen position as MPFS puts it, while
    // reading bottom-to-top on the far left of the FLS view.
    if (title) {
        // Through the shared sync so a plain re-apply shows the score suffix
        // too - previously only the video-change path added it.
        syncVideoTitleBar();
        setImportantStyles(title, {
            position: 'absolute',
            top: '50%',
            left: '0px',
            right: 'auto',
            bottom: 'auto',
            // After the counter-rotation the block's WIDTH runs along the
            // container's vertical axis, which is the physical screen's
            // width - so cap against screenW, not the container's own width.
            'max-width': Math.round(screenW * 0.8) + 'px',
            transform: 'translate(-50%, -50%) rotate(-90deg)',
            'transform-origin': 'center center',
            'z-index': '2147483647'
        });

        applyFlsTitleInset(title);
    }
    // The progress bar goes BELOW the controls, i.e. closer to the
    // container's own local edge - so its "bottom" offset must be SMALLER
    // than the controls' bottom offset, not larger. Sit it in the gap
    // between the edge (bottom: 0) and where the controls bar starts.
    const controlsBottomPx = 0.05 * screenW; // matches the 5% used above
    const stackGapPx = 4;
    const progressBarBottomPx = Math.max(
        stackGapPx,
        controlsBottomPx - progressBarHeightPx - stackGapPx
    );

    // ⚙️ Inset slightly less than the controls bar (which uses 40px each
    // side) so the progress bar reads as a touch wider than the controls,
    // while no longer running edge-to-edge and getting clipped.
    const PROGRESS_BAR_FLS_INSET_PX = 70;
    // ⚙️ Brought in further (native 15.215), the same as MPFS since 15.213 /
    // 15.214 (--scray-progress-side-extra / --scray-progress-trim in
    // style.css): 14px more each side, then 10% of the length that leaves
    // trimmed off each end. The timestamp is in the bar's container, so it
    // comes in with it. The FLS title still lines up with the 70px inset.
    const PROGRESS_BAR_FLS_EXTRA_PX = 14;
    const PROGRESS_BAR_FLS_TRIM = 0.1;
    const flsBarPad = PROGRESS_BAR_FLS_INSET_PX + PROGRESS_BAR_FLS_EXTRA_PX;
    setImportantStyles(progressBar, {
        position: 'absolute',
        top: 'auto',
        left: `calc(${flsBarPad}px + (100% - ${flsBarPad * 2}px) * ${PROGRESS_BAR_FLS_TRIM})`,
        right: 'auto',
        bottom: progressBarBottomPx + 'px',
        width: `calc((100% - ${flsBarPad * 2}px) * ${1 - 2 * PROGRESS_BAR_FLS_TRIM})`,
        margin: '0',
        'z-index': '2147483647'
    });

    // (13.180: the post-apply getBoundingClientRect + log is gone - a forced
    // layout per call, and this runs per move of the FLS reposition drag.)
}

function removeManualRotationStyles() {
    const targets = getManualRotationTargets();
    if (!targets) return;
    [targets.container, targets.wrapper, targets.video, targets.controls, targets.progressBar, targets.title].forEach(el => {
        if (!el) return;
        MANUAL_ROTATE_PROPS.forEach(prop => el.style.removeProperty(prop));
        el.style.removeProperty('z-index');
    });
}

function manualRotationResizeHandler() {
    if (manualRotationActive) {
        applyManualRotationStyles();
    }
}

function activateManualRotation() {
manualRotationActive = true;
console.log('[rotate] manualRotationActive now =', manualRotationActive);

// Small delay lets any in-progress fullscreen transition settle first
setTimeout(() => {
    // Re-applies using manualRotationOffsetY, which is our own saved
    // value - this restores the exact same position every time.
    applyManualRotationStyles();
    updateScrollLockButtonDisplay();
}, 50);
window.addEventListener('resize', manualRotationResizeHandler);

document.body.classList.add('manual-rotate-landscape');
showPlayerFeedback('↻ Landscape view', 'top-left');

const rotateBtn = document.querySelector('.plyr-manual-rotate');
if (rotateBtn) rotateBtn.classList.add('active');
}

function toggleManualRotation() {
console.log('[rotate] toggle clicked, fullscreen active =', window.plyrPlayer?.fullscreen?.active);

if (!window.plyrPlayer?.fullscreen?.active) {
    //  Hide the player while it transitions through native fullscreen
    // entry so the brief "normal portrait fullscreen" frame is never
    // visible - goes straight to the rotated landscape view instead.
    const preEl = getManualRotationFullscreenElement();
    if (preEl) preEl.style.setProperty('opacity', '0', 'important');

    if (window.plyrPlayer?.fullscreen) {
        window.plyrPlayer.once('enterfullscreen', () => {
            setTimeout(() => {
                activateManualRotation();
                const el = getManualRotationFullscreenElement();
                if (el) {
                    el.style.setProperty('transition', 'opacity 0.15s ease', 'important');
                    el.style.setProperty('opacity', '1', 'important');
                }
            }, 100);
        });
        window.plyrPlayer.fullscreen.enter();
    }
    return;
}

//  Delegate to the same activate/reset helpers used by the auto-enter
// path above, so behavior stays consistent regardless of which route got here.
if (manualRotationActive) {
    resetManualRotation();
    showPlayerFeedback('↻ Normal view', 'top-left');
} else {
    activateManualRotation();
}
}  

function resetManualRotation() {
    // Leaving FLS ends a peek. The body lock goes back first, so a switch to
    // MPFS keeps its fullscreen layout; a full exit clears it afterwards anyway.
    // A new FLS session starts from wherever the page is when it begins.
    flsPeekScrollY = null;
    if (flsPeekActive) {
        flsPeekActive = false;
        document.body.classList.remove('fls-peek');
        if (flsPeekSavedBodyStyle) {
            document.body.style.overflow = flsPeekSavedBodyStyle.overflow;
            document.body.style.position = flsPeekSavedBodyStyle.position;
            document.body.style.width = flsPeekSavedBodyStyle.width;
            flsPeekSavedBodyStyle = null;
        }
    }
    // Leaving FLS drops the zoom. removeManualRotationStyles() strips the
    // transform property either way, so keeping the state would only desync
    // the badge from what is actually on screen.
    window.scrayZoomReset?.();
    if (manualRotationActive) {
        window.removeEventListener('resize', manualRotationResizeHandler);
        removeManualRotationStyles();
    }
    manualRotationActive = false;
    document.body.classList.remove('manual-rotate-landscape');
    const rotateBtn = document.querySelector('.plyr-manual-rotate');
    if (rotateBtn) rotateBtn.classList.remove('active');
}

// =========================================================
// FLS PEEK + PANELS OVER FULLSCREEN
// =========================================================
// Peek: swiping "up" in FLS (a physical swipe to the right - the rotated
// video's top is the right-hand side of the portrait screen) slides the
// whole rotated player off to the right, leaving a sliver of it showing so
// it's clear FLS is still on. The page underneath - the main list, the
// corner buttons - is usable as normal. Tapping the sliver brings the player
// back, and so does playing anything: playVideoInline ends the peek first,
// so the next video loads into FLS as it always has.
//
// Nothing about FLS itself changes while peeking. manualRotationActive stays
// true, the fullscreen stays on, and the rotation styles are the same ones
// with a translateX in front - so returning is just taking it off again.

// ⚙️ How much of the player stays on screen while peeking, in px.
const FLS_PEEK_SLIVER_PX = 28;
// ⚙️ Slide duration, in ms.
const FLS_PEEK_ANIM_MS = 280;

let flsPeekActive = false;
// The body's inline lock (position:fixed / overflow:hidden, set on entering
// portrait fullscreen) is lifted while peeking so the page scrolls, and put
// back exactly as it was on return.
let flsPeekSavedBodyStyle = null;
// Where the page was scrolled to when the last peek ended - by playing a video
// from it or tapping the sliver. Putting the body lock back collapses the
// page, so the browser's own scroll position is gone by the next peek; this
// is what brings the list back to the same place. Null until the first peek
// of an FLS session, which falls back to where the page was when fullscreen
// began (Plyr keeps that for its own exit).
let flsPeekScrollY = null;

function restoreFlsPeekScroll() {
    const y = flsPeekScrollY !== null
        ? flsPeekScrollY
        : (window.plyrPlayer?.fullscreen?.scrollPosition?.y || 0);
    if (!y) return;
    window.scrollTo(0, y);
    // Once more on the next frame, in case the unlocked page hadn't finished
    // growing back to full height and the first one was clamped.
    requestAnimationFrame(() => {
        if (flsPeekActive && Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    });
}

function flsPeekShiftPx() {
    return Math.max(0, window.innerWidth - FLS_PEEK_SLIVER_PX);
}

/** The invisible layer over the sliver that turns any tap on it into "come back". */
function ensureFlsPeekCatcher() {
    const el = getManualRotationFullscreenElement();
    if (!el) return;
    let catcher = el.querySelector(':scope > .fls-peek-catcher');
    if (!catcher) {
        catcher = document.createElement('div');
        catcher.className = 'fls-peek-catcher';
        const back = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            setFlsPeek(false);
        };
        catcher.addEventListener('touchend', back, { passive: false });
        catcher.addEventListener('click', back);
        // Keep the sliver's touches away from the player's own tap zones and
        // scrub handlers underneath.
        ['touchstart', 'touchmove', 'mousedown', 'pointerdown'].forEach(type => {
            catcher.addEventListener(type, ev => ev.stopPropagation(), { passive: true });
        });
    }
    // Always the last child, so it sits over everything else in the player.
    el.appendChild(catcher);
}

function setFlsPeek(on) {
    on = !!on;
    if (on && !manualRotationActive) return;
    if (on === flsPeekActive) return;
    flsPeekActive = on;

    const body = document.body;
    if (on) {
        // A panel opened over FLS belongs to the full-screen view, not the page.
        // Only if one is actually open: toggleBasket pins the scroll position
        // it saw on the next frame, and here that's the locked page's 0 - it
        // would undo restoreFlsPeekScroll below.
        if (document.getElementById('historyPanel')?.classList.contains('history-open')
            && typeof window.toggleHistory === 'function') window.toggleHistory(false);
        if (document.getElementById('basketPanel')?.classList.contains('basket-open')
            && typeof window.toggleBasket === 'function') window.toggleBasket(false);
        flsPeekSavedBodyStyle = {
            overflow: body.style.overflow,
            position: body.style.position,
            width: body.style.width
        };
        body.style.overflow = '';
        body.style.position = '';
        body.style.width = '';
        body.classList.add('fls-peek');
        ensureFlsPeekCatcher();
    } else {
        // Before the lock goes back - it collapses the page to the top.
        flsPeekScrollY = window.scrollY;
        body.classList.remove('fls-peek');
        if (flsPeekSavedBodyStyle) {
            body.style.overflow = flsPeekSavedBodyStyle.overflow;
            body.style.position = flsPeekSavedBodyStyle.position;
            body.style.width = flsPeekSavedBodyStyle.width;
            flsPeekSavedBodyStyle = null;
        }
    }

    // Slide rather than jump. Only for this move: the transition is put back
    // to the opacity fade toggleManualRotation uses, so resizes and the next
    // FLS entry don't animate the rotation.
    const el = getManualRotationFullscreenElement();
    if (el) {
        el.style.setProperty('transition', `transform ${FLS_PEEK_ANIM_MS}ms ease, opacity 0.15s ease`, 'important');
        setTimeout(() => el.style.setProperty('transition', 'opacity 0.15s ease', 'important'), FLS_PEEK_ANIM_MS + 50);
    }
    applyManualRotationStyles();
    // Last, so the page is unlocked and at full height before it's scrolled.
    if (on) restoreFlsPeekScroll();
}
window.scraySetFlsPeek = setFlsPeek;
window.scrayFlsPeekActive = () => flsPeekActive;

// Panels over fullscreen: the pause menu's H and B circles open the ordinary
// history and basket panels ON TOP of FLS (or MPFS) - the same panels, in
// their normal portrait layout. While one is open the player drops just
// below it, a dimmed backdrop covers what's left of the player (tap it to
// close), and popups that open from a panel's rows are lifted above it.

// ⚙️ Stacking while a panel is open. The panel and backdrop must sit above
// the player, and the player above FLS's black ::before backdrop.
const SCRAY_FS_PANEL_PLAYER_Z = '2147483100';

function scrayFsPanelOpen() {
    return document.body.classList.contains('scray-fs-panel-open');
}

function scraySyncFullscreenPanels() {
    const anyOpen = !!document.querySelector('#historyPanel.history-open, #basketPanel.basket-open');
    const fullscreen = document.body.classList.contains('fullscreen-active');
    const on = anyOpen && fullscreen && !flsPeekActive;
    if (on === scrayFsPanelOpen()) return;

    document.body.classList.toggle('scray-fs-panel-open', on);

    let backdrop = document.getElementById('scrayFsPanelBackdrop');
    if (on && !backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'scrayFsPanelBackdrop';
        const close = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (typeof window.toggleHistory === 'function') window.toggleHistory(false);
            if (typeof window.toggleBasket === 'function') window.toggleBasket(false);
        };
        backdrop.addEventListener('touchend', close, { passive: false });
        backdrop.addEventListener('click', close);
        ['touchstart', 'touchmove'].forEach(type => {
            backdrop.addEventListener(type, ev => ev.stopPropagation(), { passive: true });
        });
        document.body.appendChild(backdrop);
    }

    // FLS writes the player's z-index inline; everything else is CSS.
    if (manualRotationActive) {
        const el = getManualRotationFullscreenElement();
        if (el) el.style.setProperty('z-index', on ? SCRAY_FS_PANEL_PLAYER_Z : '2147483647', 'important');
    }
}

function scrayOpenPanelOverFullscreen(which) {
    const wantHistory = which === 'history';
    if (typeof window.toggleHistory === 'function') window.toggleHistory(wantHistory);
    if (typeof window.toggleBasket === 'function') window.toggleBasket(!wantHistory);
    scraySyncFullscreenPanels();
}
window.scrayOpenPanelOverFullscreen = scrayOpenPanelOverFullscreen;

// Panels open and close from many places - their own swipe-to-close, a P tap
// that plays and closes, the corner buttons - so the state is followed rather
// than set at each one.
document.addEventListener('DOMContentLoaded', () => {
    const observer = new MutationObserver(scraySyncFullscreenPanels);
    ['historyPanel', 'basketPanel'].forEach(id => {
        const panel = document.getElementById(id);
        if (panel) observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
});

// FLS -> MPFS: leave forced landscape but STAY in fullscreen, landing in
// ordinary mobile-portrait fullscreen.
//
// resetManualRotation() on its own only strips the rotation inline styles.
// removeManualRotationStyles() also clears the MPFS control-stack offsets
// (controls `bottom`, progress bar `top`/`bottom`) as collateral, and
// nothing re-applies them - so the bar ends up wherever the stylesheet
// leaves it until the next resize fires. Re-running the MPFS positioning
// here closes that gap.
//
// applyFullscreenControlOffsets / releaseDockedVideoFit are Native-only;
// the typeof guards let the identical function ship in Picker unchanged.
function switchFlsToMpfs() {
    if (!manualRotationActive) {
        showPlayerFeedback('Not in landscape view', 'top-left');
        return;
    }

    resetManualRotation();

    // Order matters: the state class goes on first, because the MPFS rules are
    // keyed off body.portrait-fullscreen:not(.manual-rotate-landscape) - then
    // the inline offsets that need to beat them.
    if (typeof updatePlayerStateClass === 'function') updatePlayerStateClass();
    if (typeof releaseDockedVideoFit === 'function') releaseDockedVideoFit();
    if (typeof applyFullscreenControlOffsets === 'function') applyFullscreenControlOffsets();

    // Second pass once the layout settles - same 100ms the enterfullscreen
    // path already uses for this call.
    setTimeout(() => {
        if (manualRotationActive) return; // re-rotated in the meantime
        if (typeof applyFullscreenControlOffsets === 'function') applyFullscreenControlOffsets();
        if (typeof window.syncVideoTitleBar === 'function') window.syncVideoTitleBar();
    }, 100);

    updateScrollLockButtonDisplay();
    showPlayerFeedback('↺ Portrait fullscreen', 'top-left');
}

window.toggleManualRotation = toggleManualRotation;
window.switchFlsToMpfs = switchFlsToMpfs;
window.toggleScrollLock = toggleScrollLock;

// =========================================
// ⚙️ FULLSCREEN CONTROL STACK POSITION (ordinary fullscreen, incl. MPFS)
// Values are vh measured from the BOTTOM of the screen:
//   LOWER number  = sits FURTHER DOWN the screen
//   HIGHER number = sits FURTHER UP the screen
// Keep PROGRESS larger than CONTROLS (progress bar sits above the buttons).
// =========================================
// ⚙️ MPFS BOTTOM STACK (13.124). Three rows, measured up from the screen edge,
// rotated on Mac's instruction so the anchor row is under the thumb:
//
//   row 3   circle pause row   calc(6vh + 107px)   style.css
//   row 2   player controls    calc(6vh + 39px)    player.js, written inline
//   row 1   anchor dock        6vh                 disguise.js
//   ----    progress rail      4vh                 player.js (unmoved)
//
// 6vh is where the player controls used to sit, so row 1 lands exactly where the
// thumb already expects a control row. The offsets above it are row 1 plus the
// measured heights (dock 30, controls 59) plus a 9px gap each, rather than the old
// hand-picked numbers - which had the circles at 118 and the dock at 149 and
// therefore OVERLAPPING BY 13px, live, before any of this. Change row 1 and the
// two above it follow.
//
// This one is MPFS-only by construction: applyFullscreenOffsets() returns early
// while manualRotationActive, so FLS never reaches it and keeps its own layout.
// The fallback is only for a stylesheet that failed to load; :root in style.css
// is the real value, so the orange row guides drawn at --mpfs-row-2 and the
// controls they mark can never drift apart.
const FULLSCREEN_CONTROLS_BOTTOM = 'var(--mpfs-row-2, calc(6vh + 39px))';
const FULLSCREEN_PROGRESS_BOTTOM_VH = 4;  // was 13 (keeps the same ~6vh gap)

/**
 * Position the controls bar + permanent progress bar in ordinary (non-FLS)
 * fullscreen. Written inline with !important because inline !important is the
 * only thing that reliably beats the several stylesheet `bottom: Xvh !important`
 * rules for these elements, AND because Plyr's CSS-only fallback fullscreen
 * never applies `.plyr--fullscreen` (it uses `plyr--fullscreen-fallback`).
 */
function applyFullscreenControlOffsets() {
    // FLS positions its own controls/progress bar inline via
    // applyManualRotationStyles() - never fight it here.
    if (manualRotationActive) return;
    if (!window.plyrPlayer?.fullscreen?.active) return;

    const controls = document.querySelector('.plyr__controls');
    if (controls) {
        controls.style.setProperty('bottom', FULLSCREEN_CONTROLS_BOTTOM, 'important');
    }

    const progressBar = document.getElementById('permanentProgressBar');
    if (progressBar) {
        progressBar.style.setProperty('top', 'auto', 'important');
        progressBar.style.setProperty('bottom', FULLSCREEN_PROGRESS_BOTTOM_VH + 'vh', 'important');
    }

    console.log(`Fullscreen offsets applied - controls ${FULLSCREEN_CONTROLS_BOTTOM}, progress ${FULLSCREEN_PROGRESS_BOTTOM_VH}vh`);
}

/** Strip the fullscreen-only inline offsets so the docked/inline CSS takes over again */
function clearFullscreenControlOffsets() {
    const controls = document.querySelector('.plyr__controls');
    if (controls) controls.style.removeProperty('bottom');

    const progressBar = document.getElementById('permanentProgressBar');
    if (progressBar) {
        progressBar.style.removeProperty('bottom');
        progressBar.style.removeProperty('top');
    }
}

// Mobile portrait: always-on bottom dock (no scroll-triggering needed)
// Stack order bottom -> up: corner buttons, info bar, video player, filter bar
// (Defined at top-level IIFE scope so it's accessible from playVideoInline,
// rebuildVideoInfoDisplay, resetVideoInline, etc. - not just inside createPlayerElement)
// ⚙️ MPB PLAYER - MAIN TUNING KNOB. Gap left above the video so its top
// edge never sits under the browser address bar. Raise for more clearance.
// Last known-good corner-button-derived dock base (px). See the guard inside
// computeBottomDock for why this has to be remembered across calls.
let lastGoodDockBasePx = 0;

const MPB_VIDEO_TOP_BUFFER = 24;
// ⚙️ Never shrink the video below this height, however tall the stack gets.
const MPB_VIDEO_MIN_HEIGHT = 140;
// ⚙️ MPB PORTRAIT-VIDEO CAP. A portrait clip would otherwise eat the whole
// space the stack leaves, pushing the page off the top of the screen. Cap it
// at this fraction of the viewport height so there's always page visible
// above the player. Lower = more page showing, higher = bigger video.
// Only applied to clips that are actually taller than they are wide.
const MPB_PORTRAIT_MAX_VH = 0.52;

/**
* Fit the docked video inside the space the dock stack actually leaves.
*
* The MPB stylesheet forces `width: 100% !important; height: auto
* !important` on the video, so a portrait clip renders ~100vw x (h/w) tall -
* far more than the space between the dock's bottom offset and the top of the
* screen. The container overflows UPWARD, off the top of the viewport, which
* is what crops the video (and pushes the clock/feedback overlays off-screen
* with it, since they're positioned against .plyr).
*
* Rather than capping max-height (which loses to `max-height: 100vh
* !important` unless applied with important priority, and needs object-fit to
* avoid squashing), set explicit px width AND height from the video's real
* aspect ratio. Deterministic, and the flex-centered wrapper letterboxes the
* sides for us.
*/
function fitDockedVideoToStack(infoHeight, baseBottomOffset, gapBetweenStackItems) {
    // Plyr rebuilds its <video> on every source change and the rebuilt element
    // loses id="inlineVideoPlayer", so prefer Plyr's own live reference.
    const videoEl = window.plyrPlayer?.media || document.querySelector('#inlineVideoContainer video');
    const container = document.getElementById('inlineVideoContainer');
    if (!videoEl || !container) return;

    // The progress bar is in-flow inside .plyr, so it adds to the container's
    // height on top of the video. (Controls are absolutely positioned inline,
    // so they contribute nothing here.)
    const progressBar = document.getElementById('permanentProgressBar');
    const progressBarHeight = progressBar ? progressBar.offsetHeight : 0;

    const available = window.innerHeight
        - baseBottomOffset
        - infoHeight
        - gapBetweenStackItems
        - progressBarHeight
        - MPB_VIDEO_TOP_BUFFER;

    // Intrinsic dimensions. videoWidth/Height are 0 until metadata loads, so
    // fall back to the values stored on the video record - reliable now that
    // native scanning + the orientation backfill populate width/height.
    const intrinsicW = videoEl.videoWidth || window.currentPlayingVideo?.width || 0;
    const intrinsicH = videoEl.videoHeight || window.currentPlayingVideo?.height || 0;

    // Portrait clips get an extra ceiling so the page stays visible above the
    // player. Landscape clips are naturally short and keep the full space.
    const isPortraitClip = !!(intrinsicW && intrinsicH) && intrinsicH > intrinsicW;
    const cappedAvailable = isPortraitClip
        ? Math.min(available, window.innerHeight * MPB_PORTRAIT_MAX_VH)
        : available;

    const targetHeight = Math.max(MPB_VIDEO_MIN_HEIGHT, Math.round(cappedAvailable));

    videoEl.style.setProperty('object-fit', 'contain', 'important');
    videoEl.dataset.dockFitted = '1';

    if (!intrinsicW || !intrinsicH) {
        // Aspect unknown - cap height only and let contain letterbox
        videoEl.style.setProperty('max-height', targetHeight + 'px', 'important');
        return;
    }

    const aspect = intrinsicW / intrinsicH;
    const containerWidth = container.clientWidth || window.innerWidth;
    const finalWidth = Math.min(containerWidth, Math.round(targetHeight * aspect));
    const finalHeight = Math.round(finalWidth / aspect);

    videoEl.style.setProperty('width', finalWidth + 'px', 'important');
    videoEl.style.setProperty('height', finalHeight + 'px', 'important');
    videoEl.style.setProperty('max-width', '100%', 'important');
    videoEl.style.setProperty('max-height', targetHeight + 'px', 'important');
}

function releaseDockedVideoFit() {
    const videoEl = window.plyrPlayer?.media || document.querySelector('#inlineVideoContainer video');
    if (!videoEl) return;
    if (videoEl.dataset.dockFitted !== '1') return;
    // FLS sets its OWN inline sizing on this same element via
    // applyManualRotationStyles() - never strip that out from under it.
    // ✅ Plain (non-FLS) fullscreen is deliberately NOT excluded any more:
    // the docked px width/height were surviving into MPFS, which is
    // exactly what kept a narrow/tall clip squeezed to the dock's width
    // instead of stretching to the full screen width.
    if (manualRotationActive) return;
    ['width', 'height', 'max-width', 'max-height', 'object-fit'].forEach(p => {
        videoEl.style.removeProperty(p);
    });
    delete videoEl.dataset.dockFitted;
}

function computeBottomDock() {
    const container = document.getElementById('inlineVideoContainer');
    if (!container) return;

    // Skip recalculation entirely while the keyboard is open and the
    // player/filter bar are intentionally hidden for filtering - the
    // player's offsetHeight collapses to 0 in this state, which would
    // otherwise shrink the page and clamp scroll back to the top.
    if (document.body.classList.contains('keyboard-active') &&
        document.body.classList.contains('search-pill-active')) {
        return;
    }

    const videoInfo = document.getElementById('currentVideoInfo');
    const cornerButtons = document.getElementById('cornerButtons');

    const isMobilePortrait = window.innerWidth <= 768 && window.matchMedia('(orientation: portrait)').matches;  

    const shouldDock = isMobilePortrait &&
        !window.plyrPlayer?.fullscreen?.active &&
        !container.classList.contains('mini-player') &&
        // Floating over the page (wholesale mode's preview popup). Excluded
        // here rather than handled in CSS so the whole dock goes with it: the
        // backdrop, the body padding and the top spacer are all released by
        // the !shouldDock branch below, which is exactly what a popup wants.
        !container.classList.contains('float-player') &&
        // ✅ Nothing loaded - the player is display:none, so its
        // offsetHeight is 0 and docking it would just reserve empty space.
        !document.body.classList.contains('player-idle');

    const backdrop = document.getElementById('bottomDockBackdrop');

    if (!shouldDock) {
        container.classList.remove('bottom-docked');
        container.style.bottom = '';
        if (videoInfo) {
            videoInfo.classList.remove('info-bottom-docked');
            videoInfo.style.bottom = '';
        }
        document.body.style.paddingBottom = '';
        if (backdrop) backdrop.classList.remove('active');
        const topSpacer = document.getElementById('topSpacer');
        if (topSpacer) topSpacer.style.height = '';
        releaseDockedVideoFit(); // landscape / mini / fullscreen size themselves
        return;
    }

    container.classList.add('bottom-docked');
    if (videoInfo) videoInfo.classList.add('info-bottom-docked');
    if (backdrop) backdrop.classList.add('active');

    // ⚙️ TWEAK THIS NUMBER to raise/lower the video player + now-playing
    // info bar as a unit. Ported from Picker: read the corner buttons' ACTUAL
    // on-screen position rather than hardcoding an offset, so the info bar
    // keeps a consistent gap above them however their CSS changes.
    //
    // The measurement is only trustworthy when the corner buttons are
    // genuinely laid out. Straight after exiting fullscreen they may still be
    // display:none (body.fullscreen-active has only just come off and the
    // reflow hasn't landed), so implausible reads are rejected and the last
    // good one reused. gapAboveCornerButtons is the tuning knob now.
    const gapAboveCornerButtons = 14; // clearance between corner buttons and info bar
    const cornerRect = cornerButtons ? cornerButtons.getBoundingClientRect() : null;

    // Any base beyond this fraction of the viewport is a bad read, not a
    // genuinely tall button row.
    const MAX_DOCK_BASE_FRACTION = 0.4;

    let measuredDockBase = (cornerRect && cornerRect.height > 0)
        ? (window.innerHeight - cornerRect.top) + gapAboveCornerButtons
        : NaN;

    if (!isFinite(measuredDockBase) ||
        measuredDockBase <= 0 ||
        measuredDockBase > window.innerHeight * MAX_DOCK_BASE_FRACTION) {
        // Bad measurement - fall back to the last good one, or a sane
        // default on the very first call.
        measuredDockBase = lastGoodDockBasePx || 100;
    } else {
        lastGoodDockBasePx = measuredDockBase;
    }

    let runningBottom = measuredDockBase;

    const gapBetweenStackItems = 6; // small breathing room between info bar / player / filter bar

    const infoHeight = videoInfo ? videoInfo.offsetHeight : 0;

    // MUST run BEFORE reading container.offsetHeight - fitting the video
    // shrinks the container, and the dock offsets below are derived from
    // that height. Measuring first would use the pre-fit (overflowing) value.
    fitDockedVideoToStack(infoHeight, measuredDockBase, gapBetweenStackItems);

    const playerHeight = container.offsetHeight;

    if (videoInfo) {
        videoInfo.style.bottom = runningBottom + 'px';
    }
    runningBottom += infoHeight + gapBetweenStackItems;

    container.style.bottom = runningBottom + 'px';
    runningBottom += playerHeight;

    // Size the backdrop to cover everything from the top of the video
    // player down to the bottom of the screen (i.e. the whole dock stack
    // below the player, including all the small gaps between elements).
    if (backdrop) {
        const playerTop = container.getBoundingClientRect().top;
        backdrop.style.top = Math.max(0, playerTop) + 'px';
    }

    // Push the rest of the page up so it never sits behind the fixed dock
    document.body.style.paddingBottom = runningBottom + 'px';

    // Mirror that same amount as a spacer above the title - absorbs any
    // auto-scroll (e.g. scrollIntoView on the docked player/search box)
    // so the console/buttons/account pills near the top don't get pushed
    // off-screen, requiring a manual scroll back up to reach them.
    const topSpacer = document.getElementById('topSpacer');
    if (topSpacer) topSpacer.style.height = runningBottom + 'px';
}

function getVideoListByContext() {
const basketOnly = window.scrayBasketModeList?.();   // basket mode overrides the context
if (basketOnly) return basketOnly;
if (currentListContext === 'random') return filteredVideosGlobal || [];
if (currentListContext === 'main') return paginationState?.allVideos || [];
if (currentListContext === 'basket') return basketVideos || [];
if (currentListContext === 'history') return historyVideos || [];
if (currentListContext === 'bookmarks') return window.scrayBookmarkVideos || [];
return [];
}

/**
* Where < and > should walk from, for a video played out of history.
*
* History records the ORDER YOU WATCHED IN, and that is not a list you can
* step through: the same file sits in it several times over, and the entries
* either side of one are whatever you happened to play before and after it,
* from anywhere. So "next" landed somewhere arbitrary.
*
* What you actually mean by next, after picking something out of history, is
* the next file in the list you originally found it in. So a play from the
* history panel, from H< or from H^ is placed back at that file's own
* position in the MAIN list, and < and > walk from there - as if you had
* played it from the list in the first place. Its place in the history panel
* is ignored entirely.
*
* The fallback is history's own position, for a file the main list does not
* currently hold - filtered out, on another page of a filter, or gone. A walk
* through history beats no walk at all, and it is what used to happen.
*/
function scrayPlaceHistoryPlay(video, index) {
   const mainList = (window.paginationState && window.paginationState.allVideos) || [];
   const id = video ? (video.oneDriveId ?? video.idFromAPI ?? null) : null;
   const at = id == null ? -1 : mainList.findIndex(v => (v.oneDriveId ?? v.idFromAPI) === id);
   if (at < 0) {
       console.log(`[history] ${video?.filename} is not in the main list - < and > walk history instead`);
       return { context: 'history', index };
   }
   console.log(`[history] ${video?.filename} placed at ${at + 1}/${mainList.length} in the main list`);
   return { context: 'main', index: at };
}
window.scrayPlaceHistoryPlay = scrayPlaceHistoryPlay;

/**
 * Where the playing file is in `list` (native 15.17). currentVideoIndex is where it
 * was when it started, and that goes stale: the list is re-filtered or
 * re-sorted under it, or the play came from X, which used to pass its place
 * in its own pool. Looked up by the file (and the bookmark time in Bookmarks
 * view), then by its linked-copy group; if it isn't in the list any more,
 * the stored index stands, so > still steps through what the filters leave.
 */
function scrayPlayingIndexIn(list) {
   const cur = window.currentPlayingVideo;
   if (!cur || !Array.isArray(list) || !list.length) return currentVideoIndex;
   const idOf = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? null) : null);
   const id = idOf(cur);
   let at = -1;
   if (id != null && cur.__bmStartAt != null) {
       at = list.findIndex(v => idOf(v) === id && v.__bmStartAt === cur.__bmStartAt);
   }
   if (at < 0 && id != null) at = list.findIndex(v => idOf(v) === id);
   if (at < 0 && cur.variant_group) at = list.findIndex(v => v && v.variant_group && String(v.variant_group) === String(cur.variant_group));
   return at >= 0 ? at : currentVideoIndex;
}

/**
 * The index one on from (step 1) or back from (step -1) `from`, wrapping, past
 * any file just turned down at the VLC prompt (native 15.283). Turning one
 * down leaves the video that was playing playing, so without this > would
 * offer the same file for ever.
 */
function scrayStepPastDeclined(list, from, step) {
   const one = i => (i + step >= list.length ? 0 : i + step < 0 ? list.length - 1 : i + step);
   let i = one(from);
   for (let n = 1; n < list.length && scrayVlcDeclined.has(scrayMpfsNavId(list[i])); n++) i = one(i);
   return i;
}

/**
 * > and < in basket mode (scrayBasketModeList). False when the mode is off.
 * From a file outside the list (filtered out, or not in the basket at all) it
 * takes the next one after that file's place in the basket, else an end.
 */
function scrayStepBasketMode(step) {
   const list = window.scrayBasketModeList?.();
   if (!list) return false;
   if (!list.length) { alert('Nothing in the basket matches the filters'); return true; }
   const idOf = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? null) : null);
   const id = idOf(window.currentPlayingVideo);
   const place = (of) => basketVideos.findIndex(v => idOf(v) === of);
   let next;
   const at = id == null ? -1 : list.findIndex(v => idOf(v) === id);
   if (at >= 0) {
       next = list[scrayStepPastDeclined(list, at, step)];
   } else {
       const here = id == null ? -1 : place(id);
       const ahead = step > 0 ? list : list.slice().reverse();
       next = (here < 0 ? null : ahead.find(v => (place(idOf(v)) - here) * step > 0)) || ahead[0];
   }
   window.inlineVideoPlayer?.play(next, 'basket', place(idOf(next)));
   if (window.innerWidth <= 1024) {
       setTimeout(() => {
           document.getElementById("inlineVideoContainer")?.scrollIntoView({ behavior: "smooth", block: "center" });
       }, 300);
   }
   return true;
}

/**
* Play next video in current list context
* If nothing is playing, play first item from main list
*/
function playNextInCurrentList() {
   if (scrayStepBasketMode(1)) return;
   // If nothing is playing, play first item from main list
   if (currentListContext === null || currentVideoIndex === null) {
       console.log('No video currently playing - playing first item from main list');
       
       // Get main list (tagged videos container)
       const mainList = paginationState?.allVideos || [];
       
       if (mainList.length === 0) {
           alert('No videos in main list');
           return;
       }
       
       // Play first video from main list
       window.inlineVideoPlayer.play(mainList[0], 'main', 0);
       
       // Mobile: auto-scroll to player
       if (window.innerWidth <= 1024) {
           setTimeout(() => {
               const player = document.getElementById("inlineVideoContainer");
               if (player) {
                   player.scrollIntoView({ behavior: "smooth", block: "center" });
               }
           }, 300);
       }
       
       return;
   }
   
   // Get current list
   const currentList = getVideoListByContext();
   
   if (!currentList || currentList.length === 0) {
       alert(`No videos in ${currentListContext} list`);
       return;
   }
   
   // Calculate next index - from where the playing file is now (native 15.17).
   const walkFrom = (currentListContext === 'main' || currentListContext === 'bookmarks')
       ? scrayPlayingIndexIn(currentList) : currentVideoIndex;
   // Wraps to the start at the end.
   const nextIndex = scrayStepPastDeclined(currentList, walkFrom, 1);
   
   // Play next video
   const nextVideo = currentList[nextIndex];
   
   console.log(`Playing next in ${currentListContext} list: ${nextIndex + 1}/${currentList.length} - ${nextVideo.filename}`);
   
   if (window.inlineVideoPlayer) {
       window.inlineVideoPlayer.play(nextVideo, currentListContext, nextIndex);
       
       // Mobile: auto-scroll to player
       if (window.innerWidth <= 1024) {
           setTimeout(() => {
               const player = document.getElementById("inlineVideoContainer");
               if (player) {
                   player.scrollIntoView({ behavior: "smooth", block: "center" });
               }
           }, 300);
       }
   }
}

/**
* Play previous video in current list context
* If nothing is playing, play first item from main list
*/
function playPreviousInCurrentList() {
   if (scrayStepBasketMode(-1)) return;
   // If nothing is playing, play first item from main list
   if (currentListContext === null || currentVideoIndex === null) {
       console.log('No video currently playing - playing first item from main list');
       
       // Get main list (tagged videos container)
       const mainList = paginationState?.allVideos || [];
       
       if (mainList.length === 0) {
           alert('No videos in main list');
           return;
       }
       
       // Play first video from main list
       window.inlineVideoPlayer.play(mainList[0], 'main', 0);
       
       // Mobile: auto-scroll to player
       if (window.innerWidth <= 1024) {
           setTimeout(() => {
               const player = document.getElementById("inlineVideoContainer");
               if (player) {
                   player.scrollIntoView({ behavior: "smooth", block: "center" });
               }
           }, 300);
       }
       
       return;
   }
   
   // Get current list
   const currentList = getVideoListByContext();
   
   if (!currentList || currentList.length === 0) {
       alert(`No videos in ${currentListContext} list`);
       return;
   }
   
   // Calculate previous index - from where the playing file is now (native 15.17).
   const walkFrom = (currentListContext === 'main' || currentListContext === 'bookmarks')
       ? scrayPlayingIndexIn(currentList) : currentVideoIndex;
   // Wraps to the end at the start.
   const prevIndex = scrayStepPastDeclined(currentList, walkFrom, -1);
   
   // Play previous video
   const prevVideo = currentList[prevIndex];
   
   console.log(`Playing previous in ${currentListContext} list: ${prevIndex + 1}/${currentList.length} - ${prevVideo.filename}`);
   
   if (window.inlineVideoPlayer) {
       window.inlineVideoPlayer.play(prevVideo, currentListContext, prevIndex);
       
       // Mobile: auto-scroll to player
       if (window.innerWidth <= 1024) {
           setTimeout(() => {
               const player = document.getElementById("inlineVideoContainer");
               if (player) {
                   player.scrollIntoView({ behavior: "smooth", block: "center" });
               }
           }, 300);
       }
   }
}

// ========================
// Swipe-up = play random video (shared trigger)
// ========================
// Single entry point for every swipe-up gesture (FLS, landscape, MPFS).
// Reuses the corner "X"/"Xn" quick-action button so the FLS-vs-portrait
// weighting logic stays in one place. The cooldown guards against the
// same physical swipe firing more than once - stale duplicate touchend
// listeners used to cause a rapid-fire "dice" run through several videos.
const SWIPE_RANDOM_COOLDOWN_MS = 1200; // ⚙️ adjust if it feels sticky
let lastSwipeRandomFireTime = 0;

// Swipe up now stops playback rather than loading a random video.
// The random path was replaced because .click() tore down and rebuilt the
// Plyr instance from inside a touch handler, which kept wedging WKWebView
// even after the trigger was deferred off the touch stack.
//
// "Stop" means the same thing the ■ button means: reset and hide the player.
function triggerSwipeStopVideo() {
    // Exactly what the ■ control does - inlineVideoPlayer.reset() tears the
    // player down and hides it. Anything less (pause) leaves the video on
    // screen, which isn't what "stop" means here.
    if (typeof window.inlineVideoPlayer?.reset !== 'function') return;

    // Deferred for the same reason the random trigger was: every caller is
    // inside a touchend handler, and reset() destroys the Plyr instance and
    // the wrapper those listeners are bound to. Letting the handler unwind
    // first gives it the clean stack a button click gets.
    showPlayerFeedback('⏹ Stopped', 'top-left');
    setTimeout(() => {
        try {
            window.inlineVideoPlayer.reset();
        } catch (err) {
            console.warn('stop-on-swipe failed:', err);
        }
    }, 0);
}

// ⚠️ No longer called from anywhere - all four swipe-up sites now call
// triggerSwipeStopVideo. Kept only so the random feature is easy to restore.
function triggerSwipeRandomVideo() {
    const now = Date.now();
    if (now - lastSwipeRandomFireTime < SWIPE_RANDOM_COOLDOWN_MS) {
        console.log('Swipe-random ignored (within cooldown)');
        return;
    }
    lastSwipeRandomFireTime = now;

    const randomBtn = document.querySelector('.plyr-random-video');
    if (!randomBtn) return;

    showPlayerFeedback('🎲 Random Video', 'top-left');

    // Deferred on purpose - this is the whole fix for the swipe-up freeze.
    //
    // Every caller is inside a touchend listener, and .click() is synchronous:
    // it tears down the Plyr instance, discards .plyr__video-wrapper, and
    // re-runs enableAnywhereScrubbing() - which removes and re-adds the
    // window 'touchend' listener WHILE that same touchend is still being
    // dispatched. The handler then resumes against a stale closure holding a
    // detached wrapper and a player that has been swapped out from under it.
    //
    // Tapping the "X" button never hits any of this because nothing is on the
    // stack behind it. setTimeout(0) gives the swipe the same clean stack.
    setTimeout(() => {
        // Re-query rather than reusing randomBtn: the controls may already
        // have been rebuilt between the swipe and this callback.
        const btn = document.querySelector('.plyr-random-video');
        if (btn) btn.click();
    }, 0);
}

// ========================
// Anywhere Scrubbing helper (MOBILE ONLY, excludes progress bar)
// ========================
function enableAnywhereScrubbing() {
// ✅ ONLY enable on mobile
if (window.innerWidth > 768) {
//  console.log('Anywhere scrubbing disabled on desktop');
return;
}

const wrapper = document.querySelector('.plyr__video-wrapper');
if (!wrapper) return;

let scrubbing = false;
let startX = 0;
let startY = 0;
let startTime = 0;
let isHorizontalDrag = false;
let isDetermined = false;
let pendingScrubTime = null; // ✅ latest scrub target, applied once per rAF
let scrubRafScheduled = false;
// True once a drag has been confirmed and window.scrayScrubSeek.begin() has
// run, so stopScrub knows whether it owns a seek session to close.
let scrubSessionActive = false;


// ⚙️ FLS jog-scrub: a drag STARTING on the left-half frame-step zones seeks
// at frame-step granularity instead of doing a normal proportional scrub.
// Pixels per step - lower = more time travelled per finger movement.
const JOG_PX_PER_STEP = 8;
// ⚙️ Speed tiers, picked by which third of the video the drag starts in.
// ONE ladder for every mode - FLS, MPB and MPFS - so the gesture feels the
// same wherever you are. It used to be two ladders running opposite ways;
// they now match, and the per-mode work is purely about which physical axis
// counts as "bottom" (see the frac calculation in startScrub).
//
// ⚙️ Ladder, bottom to top: 128x / 64x / 32x. Coarsest at the bottom,
// finest at the top.
const JOG_MULT_BOTTOM = 128;
const JOG_MULT_MIDDLE = 64;
const JOG_MULT_TOP    = 32; 

// ⚙️ Proportional scrub (playing): the speed zone is decided ONCE, where the
// finger is when the drag is confirmed, and held for the whole drag (13.183).
// It used to be re-read on every touchmove, so a finger drifting across the
// zone line mid-drag switched x3 <-> x1 and re-scaled the WHOLE offset:
// drifting up out of the bottom zone while dragging forwards threw the video
// backwards, and drifting down into it tripled a small scrub into a huge
// jump. Jog already locked its tier for exactly this reason.
let scrubZoneMultiplier = 1;
let scrubZoneLocked = false;
// ⚙️ Dead zone (px). Direction is only decided after 10px, and the first seek
// used to include those 10px - on a long video an instant jump of a minute
// or more before the finger had really moved. Offset now counts from the
// edge of this dead zone, so a scrub starts from where the video was.
const SCRUB_DEAD_ZONE_PX = 10;
// For the [scrub] line in the console on release.
let scrubLogPx = 0;
// ⚙️ ACCEPTED TOUCH (13.184). scrubMove used to act on ANY touchmove reaching
// the wrapper, whether or not startScrub had accepted that touch. When
// startScrub bailed early (pinch grace window, frame-step hold, a control
// under the finger) or never saw the touchdown at all, startX/startY were
// left from an earlier gesture - or still 0 on a freshly loaded video, with
// startTime 0 too. The "offset" was then the finger's distance from the
// screen edge, so the video jumped to roughly where the finger was along the
// seek axis. Only the touch startScrub armed can scrub now.
let scrubTouchArmed = false;
let scrubTouchId = null;

let jogEligible = false;   // paused on mobile - jog rather than seek
let jogActive = false;     // jog has actually engaged
let jogStartTime = 0;
let jogMultiplier = JOG_MULT_BOTTOM;

const showScrubFeedback = (newTime) => {
showPlayerFeedback(scrayScrubStamp(newTime), 'scrub');
};

// Shared bail-out for the pinch-zoom handover. Everything a live scrub owns is
// closure-local to this function, so the zoom module can't reach in - it raises
// window.scrayZoomBlocksGestures() instead and this does the teardown.
const cancelScrubForZoom = () => {
    scrubTouchArmed = false;
    if (scrubSessionActive) {
        scrubSessionActive = false;
        window.scrayScrubSeek.end();
    }
    pendingScrubTime = null;
    scrubbing = false;
    isHorizontalDrag = false;
    isDetermined = false;
    jogEligible = false;
    jogActive = false;
};

const startScrub = (e) => {
scrubTouchArmed = false; // armed below, only once this touch is accepted
// A second finger down means a pinch-zoom, not a scrub. Bail before any jog or
// seek state is armed, and tear down whatever the FIRST finger already started
// - the zoom module owns the gesture from here.
if ((e.touches && e.touches.length > 1) || window.scrayZoomBlocksGestures?.()) {
    cancelScrubForZoom();
    return;
}
// Zoomed, and the touch is in a pan zone: it pans, never scrubs (13.185).
if (window.scrayPanZoneTouch?.()) {
    isDetermined = false;
    isHorizontalDrag = false;
    return;
}
// ✅ Only block in mini-player
const isMiniPlayer = document.getElementById('inlineVideoContainer')?.classList.contains('mini-player');

if (isMiniPlayer) {
return;
}

// ✅ Don't start scrubbing while a frame-step circle is being held for
// slow-motion playback - the two gestures conflict on the same wrapper.
if (window.frameStepHolding) {
return;
}

// Ignore if touch started on progress bar or controls
const target = e.target || (e.touches && e.touches[0].target);
if (target && (
target.closest('.plyr__controls') || 
target.closest('.plyr__progress')
)) {
return; // Let Plyr handle it
}

// ✅ Store starting position for direction detection and scrubbing
startX = e.touches ? e.touches[0].clientX : e.clientX;
startY = e.touches ? e.touches[0].clientY : e.clientY;
startTime = window.plyrPlayer.currentTime;
isHorizontalDrag = false;
isDetermined = false;
scrubbing = false; // Don't activate yet - wait to determine direction
scrubZoneLocked = false;
scrubZoneMultiplier = 1;
scrubLogPx = 0;
scrubTouchArmed = true;
scrubTouchId = e.touches && e.touches[0] ? e.touches[0].identifier : null;

// A drag beginning on the left-half frame-step zones jogs rather than
// scrubs. Only flagged here, not engaged: engaging now would swallow the
// swipe-up-for-random and swipe-to-exit gestures, which also start here.
// scrubMove commits to it once the drag is confirmed as on-axis.
// ⚙️ Drop the manualRotationActive check to enable this outside FLS too.
// One way in, in every mode: the video is PAUSED. A paused video is already
// a "find the exact frame" situation, so proportional scrubbing isn't what
// you want there. Playing behaves exactly as before.
// Covers portrait fullscreen and inline alike - neither is landscape.


// The rule is now purely about play state, not screen position:
//   paused  -> jog, from anywhere on the video
//   playing -> ordinary proportional seek, from anywhere
// The old check required a .frame-step-tap-zone, and those zones were
// removed with frame-by-frame - which killed FLS jog entirely.
const isMobilePlayer = window.innerWidth <= 1024;
jogEligible = !!(isMobilePlayer && window.plyrPlayer.paused);
jogActive = false;
jogStartTime = startTime;

// Speed is locked to where the drag STARTS, not where the finger is now.
// The mapping is position-based, so changing the multiplier mid-drag would
// re-scale the entire accumulated offset and lurch the video every time you
// crossed a strip boundary.
if (jogEligible) {
    const r = wrapper.getBoundingClientRect();
    // FLS rotates the video 90°, so its vertical axis is the screen's X.
    // Either way the distance is measured from the video's BOTTOM edge, so
    // frac 0 = bottom and frac 1 = top in both modes.
    // frac must mean the same thing in both modes: 0 = bottom of the video
    // as the USER sees it, 1 = top. rotate(90deg) maps the video's local -y
    // (up) onto screen +x, so the user's top is the screen's RIGHT edge -
    // measuring from r.width inverted it, which put the BOTTOM tier at the
    // top. Unrotated, screen-top is small Y, so that one does need the
    // subtraction.
    // The controls bar overlays the user's-bottom edge of the video, and the
    // guard at the top of startScrub hands any touch landing on it to Plyr -
    // so that strip can never begin a jog. Dividing the FULL rect into thirds
    // therefore spent most of the bottom band on dead space: in MPB only ~22px
    // of the 128x band was reachable against ~67px for each of the others.
    // Measure the bar and divide only the part you can actually start on.
    const plyrRoot = wrapper.closest('.plyr');
    let controlsThickness = 0;
    // Hidden controls have pointer-events:none, so the touch lands on the
    // video and the guard never fires - nothing to exclude in that case.
    if (plyrRoot && !plyrRoot.classList.contains('plyr--hide-controls')) {
        const controlsEl = plyrRoot.querySelector('.plyr__controls');
        if (controlsEl) {
            const cr = controlsEl.getBoundingClientRect();
            // Rotated, the bar's own height becomes its extent along screen X.
            controlsThickness = manualRotationActive ? cr.width : cr.height;
        }
    }

    const rawAxisSize = manualRotationActive ? r.width : r.height;
    const edgeAxisSize = Math.max(1, rawAxisSize - controlsThickness);
    const distanceFromEdge = manualRotationActive
        ? (startX - r.left) - controlsThickness
        : (r.height - controlsThickness) - (startY - r.top);
    // Clamped: a stray touch on the bar itself would otherwise go negative and
    // land in no band at all.
    const frac = Math.max(0, Math.min(1, distanceFromEdge / edgeAxisSize));

    // ⚙️ One ladder for all modes. frac is already normalised above so 0 is
    // the bottom of the video as the USER sees it in whichever mode is
    // active, which is what keeps this mode-agnostic - swap BOTTOM and TOP
    // here if the whole thing ever feels inverted.
    const ladder = [JOG_MULT_BOTTOM, JOG_MULT_MIDDLE, JOG_MULT_TOP];

    jogMultiplier = frac < (1 / 3) ? ladder[0]
                  : frac < (2 / 3) ? ladder[1]
                  : ladder[2];
}

// ✅ MOBILE (ALL orientations): Don't prevent default yet - let scrubMove determine direction
const isMobile = window.innerWidth <= 1024;

if (isMobile) {
// Don't block yet - scrubMove will decide based on direction
return;
}

// ✅ Desktop only: prevent default to block scrolling
e.preventDefault();
};

const stopScrub = (e) => {
// Swipe-to-exit fullscreen (down) / swipe-to-play-random (up): works in
// both FLS and genuine device landscape, but the "down"/"up" direction
// differs between the two since FLS rotates the video 90° relative to
// the physical screen. MPFS has its own swipe-up
// handler in setupMpfsSwipeExit().
// A pinch-zoom or two-finger pan must never be read as a swipe. The zoom
// module runs on document capture and stopPropagation()s its own touchstart
// and touchmove, so scrubMove's cancelScrubForZoom() never gets a chance to
// clear isDetermined - the stale startX/startY from the FIRST finger then
// survives all the way to here, and the spread reads as one big swipe.
// Two independent tests, because either can be true without the other:
//   - scrayZoomBlocksGestures(): a pinch is live, or ended within the
//     suppression window (covers the second finger lifting).
//   - e.touches.length: another finger is still down, so this touchend is
//     not the end of the gesture at all.
const zoomBlocksSwipe = !!window.scrayZoomBlocksGestures?.() ||
    !!window.scrayPanZoneTouch?.() || // a zoomed pan-zone touch is never a swipe (13.185)
    !!(e && e.touches && e.touches.length > 0);

if (!zoomBlocksSwipe && isDetermined && !isHorizontalDrag && e && e.changedTouches && e.changedTouches[0]) {
    const SWIPE_EXIT_THRESHOLD_PX = 60; // ⚙️ adjust sensitivity here

    if (manualRotationActive) {
        // FLS: a physical leftward swipe is "down" from the rotated
        // video's own point of view; a physical rightward swipe is "up".
        const endX = e.changedTouches[0].clientX;
        const deltaXPhysical = endX - startX; // negative = swiped left (physical)
        if (deltaXPhysical < -SWIPE_EXIT_THRESHOLD_PX) {
            resetManualRotation();
            if (window.plyrPlayer.fullscreen.active) {
                window.plyrPlayer.fullscreen.exit();
            }
            showPlayerFeedback('⛶ Exit Fullscreen', 'top-left');
        } else if (deltaXPhysical > SWIPE_EXIT_THRESHOLD_PX) {
            // "Up" in FLS: slide the player out of the way to the page below.
            setFlsPeek(true);
        }
    } else if (isForcedOrRealLandscapeMobile() && window.plyrPlayer.fullscreen.active) {
        // Genuine device landscape: no rotation involved, so a real
        // physical downward swipe exits fullscreen directly.
        const endY = e.changedTouches[0].clientY;
        const deltaYPhysical = endY - startY; // positive = swiped down (physical)
        if (deltaYPhysical > SWIPE_EXIT_THRESHOLD_PX) {
            window.plyrPlayer.fullscreen.exit();
            showPlayerFeedback('⛶ Exit Fullscreen', 'top-left');
        }
    }
}

// One line per scrub in the on-page console (13.183) - if a scrub lands
// somewhere it shouldn't, "send report" straight after captures what it did.
if (scrubSessionActive) {
    try {
        const dur = window.plyrPlayer.duration;
        const to = pendingScrubTime !== null ? pendingScrubTime : window.plyrPlayer.currentTime;
        const from = jogActive ? jogStartTime : startTime;
        const how = jogActive ? `jog ${jogMultiplier}x` : `drag x${scrubZoneMultiplier}`;
        const wr = wrapper.getBoundingClientRect();
        console.log(`[scrub] ${how} ${formatDuration(from * 1000)} -> ${formatDuration(to * 1000)}`
            + ` (${Math.round(scrubLogPx)}px${manualRotationActive ? ' FLS' : ''}, from ${Math.round(startX)},${Math.round(startY)}`
            + `, player ${Math.round(wr.width)}x${Math.round(wr.height)}, video ${formatDuration((dur || 0) * 1000)})`);
    } catch (_) {}
}

scrubbing = false;
isHorizontalDrag = false;
isDetermined = false;
scrubTouchArmed = false;

// Jog reset belongs HERE, on release - it was only ever being cleared at
// touch-down, so nothing knew a jog had just finished.
jogEligible = false;
jogActive = false;

// ✅ Land on the exact frame on release - fastSeek during the drag is
// intentionally imprecise for speed, so do one accurate seek now.
if (scrubSessionActive) {
    scrubSessionActive = false;
    window.scrayScrubSeek.end(pendingScrubTime);
    pendingScrubTime = null;
}
if (pendingScrubTime !== null) {
    // Null it FIRST so an early return or throw can't leave it armed for
    // the next gesture.
    const t = pendingScrubTime;
    pendingScrubTime = null;
    try {
        // readyState 0 means the element is mid-load with no media - writing
        // currentTime there is what stalls the iOS media pipeline.
        if (window.plyrPlayer?.media?.readyState > 0) {
            window.plyrPlayer.currentTime = t;
        }
    } catch (err) {
        console.warn('final seek skipped (player not ready):', err);
    }
}
};

const scrubMove = (e) => {
// Same guard as startScrub: a pinch can begin mid-drag, and the leftover
// finger keeps firing touchmove after the second one lifts.
if ((e.touches && e.touches.length > 1) || window.scrayZoomBlocksGestures?.()) {
    cancelScrubForZoom();
    return;
}
if (window.frameStepHolding) {
return;
}
// Not a touch startScrub accepted - see scrubTouchArmed.
if (!scrubTouchArmed) return;
if (e.touches && e.touches[0] && scrubTouchId !== null && e.touches[0].identifier !== scrubTouchId) return;

const currentX = e.touches ? e.touches[0].clientX : e.clientX;
const currentY = e.touches ? e.touches[0].clientY : e.clientY;

const deltaX = Math.abs(currentX - startX);
     const deltaY = Math.abs(currentY - startY);
     
     // Determine direction on first significant movement
     if (!isDetermined && (deltaX > 10 || deltaY > 10)) {
     isDetermined = true;
     
     // When manually rotated, the seek-axis is vertical screen movement
     // instead of horizontal (the video's own "horizontal" is now aligned
     // with the screen's vertical axis)
     const rotated = manualRotationActive;
     const seekAxisDelta = rotated ? deltaY : deltaX;
     const offAxisDelta = rotated ? deltaX : deltaY;
     
     if (seekAxisDelta > offAxisDelta) {
     // Seek-axis drag - enable scrubbing
     isHorizontalDrag = true;
     scrubbing = true;
     console.log(rotated ? 'Rotated seek-axis drag detected - scrubbing enabled' : 'Horizontal drag detected - scrubbing enabled');
     } else {
     // Off-axis drag detected
     isHorizontalDrag = false;
     scrubbing = false;
     console.log(rotated ? 'Off-axis drag detected (rotated)' : 'Vertical drag detected');
     }
     }

// ✅ If direction not determined yet, don't prevent default (allow natural scrolling)
if (!isDetermined) {
return;
}

// ✅ LANDSCAPE MOBILE (real, or forced via manual rotation): Block ALL vertical scrolling, allow horizontal scrubbing
const isLandscape = isForcedOrRealLandscapeMobile();
const isMobile = window.innerWidth <= 1024;

if (isLandscape && isMobile) {
// Always block vertical scrolling on player in landscape
e.preventDefault();

if (isHorizontalDrag) {
// Horizontal drag - scrub
scrubbing = true;
} else {
// Vertical drag - block it
return;
}
} else {
// ✅ PORTRAIT/DESKTOP: Only prevent default for HORIZONTAL drags (scrubbing)
// Let vertical drags pass through naturally for scrolling
if (isHorizontalDrag) {
e.preventDefault();
scrubbing = true;
} else {
// Vertical drag in portrait - allow natural scrolling, don't block
return;
}
}

// ✅ Execute scrubbing if active
// Open a seek session the moment the drag is confirmed - not at touchstart,
// or a plain tap would pause the video.
if (scrubbing && !scrubSessionActive) {
    scrubSessionActive = true;
    // Re-read the position now the drag is confirmed: a playing video has
    // moved on since touchstart.
    if (window.plyrPlayer && isFinite(window.plyrPlayer.currentTime)) {
        startTime = window.plyrPlayer.currentTime;
    }
    window.scrayScrubSeek.begin();
}
if (!scrubbing) {
return;
}

// ---- Jog-scrub (any mode, while paused) ----------
// Same feel as holding a frame-step button down, but the finger drives
// direction and distance instead of a timer, at whichever tier the drag
// started in. Position-based rather than
// incremental: the offset is computed from the TOTAL drag each time, so
// dragging back lands exactly where you started with no accumulated
// drift, which per-move stepping would give you.
if (jogEligible) {
    if (!jogActive) {
        jogActive = true;
        jogStartTime = window.plyrPlayer.currentTime;
        // Frame-accurate work needs a still frame - matches stepFrame().
        if (!window.plyrPlayer.paused) window.plyrPlayer.pause();
    }

    // Same axis convention scrubMove uses below: FLS rotates the video 90°,
    // so the video's own horizontal axis is the screen's Y.
    // ⚙️ If back/forward come out reversed, negate this.
    const jogDelta = manualRotationActive ? (currentY - startY) : (currentX - startX);
    scrubLogPx = jogDelta;

    const steps = jogDelta / JOG_PX_PER_STEP;
    let newTime = jogStartTime + (steps * FRAME_STEP_DURATION * jogMultiplier);
    newTime = Math.max(0, Math.min(newTime, window.plyrPlayer.duration));

    // Hand off to the existing rAF throttle rather than seeking here -
    // touchmove fires far faster than a seek completes, and stopScrub
    // already does one precise seek on release.
    pendingScrubTime = newTime;
    if (!scrubRafScheduled) {
        scrubRafScheduled = true;
        requestAnimationFrame(() => {
            scrubRafScheduled = false;
            if (pendingScrubTime === null) return;
            const videoEl = window.plyrPlayer.media;
            if (videoEl && typeof videoEl.fastSeek === 'function') {
                window.scrayScrubSeek.request(pendingScrubTime);
            } else {
                window.scrayScrubSeek.request(pendingScrubTime);
            }
        });
    }

    const offset = newTime - jogStartTime;
    showPlayerFeedback(
        `${offset >= 0 ? '+' : '−'}${Math.abs(offset).toFixed(2)}s (${jogMultiplier}x)  ${scrayScrubStamp(newTime)}`,
        'scrub'
    );
    return;
}

const rect = wrapper.getBoundingClientRect();
     const rotated = manualRotationActive;
     const duration = window.plyrPlayer.duration;
     const seekAxisSize = rotated ? rect.height : rect.width;
     // A player not laid out yet (a new video still sizing itself, or a
     // wrapper Plyr has already replaced) measures near zero, and dividing by
     // it turned a few pixels into the whole video. Nothing sensible to do
     // with that frame - skip it (13.183).
     if (!(seekAxisSize >= 60) || !(duration > 0) || !isFinite(duration)) return;
     
     // Seeking distance: normally driven by horizontal screen movement /
     // element width; when rotated, driven by vertical screen movement /
     // element height instead (the video's own horizontal axis)
     const deltaSigned = rotated ? (currentY - startY) : (currentX - startX);
     const beyondDeadZone = Math.sign(deltaSigned) * Math.max(0, Math.abs(deltaSigned) - SCRUB_DEAD_ZONE_PX);
     const fractionMoved = beyondDeadZone / seekAxisSize;
     scrubLogPx = deltaSigned;
     
     // Zone speed multiplier: normally keyed off vertical position (near the
     // bottom of the video = faster seeking); when rotated, keyed off
     // horizontal position instead (the video's own vertical axis).
     // Decided once, on the first move of the drag, and held - see
     // scrubZoneMultiplier above.
     if (!scrubZoneLocked) {
         let distanceFromEdge, edgeAxisSize;
         if (rotated) {
             edgeAxisSize = rect.width;
             distanceFromEdge = edgeAxisSize - (currentX - rect.left);
         } else {
             edgeAxisSize = rect.height;
             distanceFromEdge = edgeAxisSize - (currentY - rect.top);
         }
         // ⚙️ Bottom 20% of the video = x3, everywhere else x1.
         scrubZoneMultiplier = distanceFromEdge < edgeAxisSize * 0.2 ? 3 : 1;
         scrubZoneLocked = true;
     }
     const zoneMultiplier = scrubZoneMultiplier;
     
     let newTime = startTime + (fractionMoved * duration * zoneMultiplier);
     newTime = Math.max(0, Math.min(newTime, window.plyrPlayer.duration));
     
     // ✅ PERFORMANCE: touchmove can fire 60-120x/sec, far faster than a
     // precise seek can complete. Setting currentTime on every event queues
     // up a backlog of seeks - that's what causes the "catch up" lag.
     // Instead: store only the latest target time, and apply it once per
     // rendered frame via requestAnimationFrame, using fastSeek (keyframe-
     // snapped, near-instant) while actively dragging for a real-time feel.
     pendingScrubTime = newTime;
     if (!scrubRafScheduled) {
         scrubRafScheduled = true;
         requestAnimationFrame(() => {
             scrubRafScheduled = false;
             if (pendingScrubTime === null) return;
             const t = pendingScrubTime;
             const videoEl = window.plyrPlayer.media;
             if (videoEl && typeof videoEl.fastSeek === 'function') {
                 window.scrayScrubSeek.request(t);
             } else {
                 window.scrayScrubSeek.request(t);
             }
             showScrubFeedback(t);
         });
     }
     };

// Touch events - passive: false to allow conditional preventDefault
wrapper.addEventListener('touchstart', startScrub, { passive: false });
// ✅ The touchstart/touchmove listeners live on `wrapper`, which Plyr
// throws away and rebuilds on every source change - so they clean
// themselves up. This one is on `window`, which persists, and this
// function runs again for every new video: without removing the previous
// closure first, handlers accumulate and ONE swipe fires N times.
if (window.__anywhereScrubTouchEnd) {
    window.removeEventListener('touchend', window.__anywhereScrubTouchEnd);
}
window.__anywhereScrubTouchEnd = stopScrub;
window.addEventListener('touchend', stopScrub);
wrapper.addEventListener('touchmove', scrubMove, { passive: false });
// A cancelled touch never reaches stopScrub, which would leave the video
// paused mid-drag with the seek session still open. Close it here, without
// running any of stopScrub's swipe-gesture handling.
wrapper.addEventListener('touchcancel', () => {
    scrubTouchArmed = false;
    if (scrubSessionActive) {
        scrubSessionActive = false;
        window.scrayScrubSeek.end(pendingScrubTime);
    }
    pendingScrubTime = null;
    scrubbing = false;
    isHorizontalDrag = false;
    isDetermined = false;
    jogEligible = false;
    jogActive = false;
}, { passive: true });

// LANDSCAPE MOBILE: Block ALL scrolling on controls area normally, BUT
// while manual rotation is active, this area instead becomes a drag handle
// that adjusts manualRotationOffsetY directly (our own value - see
// applyManualRotationStyles), rather than trying to move the page/browser
// chrome. When locked, dragging is ignored.
const isLandscapeMobile = window.innerWidth <= 1024; // gate on mobile width only; orientation is now checked live inside the handlers below
if (isLandscapeMobile) {
   // Wait for controls to exist in DOM
   setTimeout(() => {
       // This run's wrapper may already have been replaced by a newer video
       // (two switches inside 500ms). Binding its handlers to the NEW bar
       // measured a detached wrapper - zero size - and flung the scrub to the
       // start or end. The newer run binds its own (13.183).
       if (!wrapper.isConnected) return;
       const controls = document.querySelector('.plyr__controls');
       if (controls && !controls.__scrayLandscapeScrubBound) {
           controls.__scrayLandscapeScrubBound = true;
           let rotateDragStartY = null;
           let rotateDragStartOffset = 0;

           controls.addEventListener('touchstart', (e) => {
               if (manualRotationActive) {
                   if (scrollLockActive) return; // locked - ignore drags
                   rotateDragStartY = e.touches[0].clientY;
                   rotateDragStartOffset = manualRotationOffsetY;
                   return;
               }
               if (isForcedOrRealLandscapeMobile()) startScrub(e);
           }, { passive: false });

           controls.addEventListener('touchmove', (e) => {
               if (manualRotationActive) {
                   if (scrollLockActive) {
                       // Locked: block the browser's native scroll/pan
                       // here (this is what was missing - previously we
                       // just returned without preventDefault, which let
                       // the page/viewport still move even while "locked").
                       // No repositioning happens - we just swallow the gesture.
                       e.preventDefault();
                       return;
                   }
                   if (rotateDragStartY === null) return;
                   e.preventDefault();
                   const deltaY = e.touches[0].clientY - rotateDragStartY;
                   manualRotationOffsetY = rotateDragStartOffset + deltaY;
                   applyManualRotationStyles();
                   updateScrollLockButtonDisplay();
                   return;
               }
               // Only block scrolling when actually in real landscape
               if (!isForcedOrRealLandscapeMobile()) return;
               e.preventDefault();
               e.stopPropagation();
               // Call scrubMove to handle horizontal scrubbing
               scrubMove(e);
           }, { passive: false });

           controls.addEventListener('touchend', () => {
               if (manualRotationActive && rotateDragStartY !== null) {
                   rotateDragStartY = null;
                   saveManualRotationOffset(); // persist wherever the drag ended
               }
           });

           console.log('Controls touch handlers added for landscape mobile (no scrolling)');
       }
   }, 500); // Wait for Plyr to finish initializing
}

// console.log('Anywhere scrubbing enabled (horizontal drag only)');
}


// ========================
// Portrait fullscreen (MPFS): swipe up for the next video, down for the last one; down the left strip exits (native 15.287)
// ========================
// Standalone, document-level detector. Deliberately NOT folded into
// enableAnywhereScrubbing's stopScrub: this needs no shared closure state,
// and being on `document` means it can't be orphaned when Plyr rebuilds its
// internal video/wrapper elements on a source change.

// ⚙️ Minimum downward distance (px) to count as an exit swipe.
const PORTRAIT_FS_SWIPE_EXIT_THRESHOLD_PX = 70;
// ⚙️ Max sideways drift (px) allowed - stops it stealing a scrub gesture.
const PORTRAIT_FS_SWIPE_MAX_HORIZONTAL_PX = 80;
// ⚙️ native 15.287: a swipe down that starts in this much of the screen's width, from the left, leaves MPFS.
const MPFS_EXIT_STRIP = 0.25;

let portraitSwipeExitInitialized = false;

function setupMpfsSwipeExit() {
    if (portraitSwipeExitInitialized) return;
    portraitSwipeExitInitialized = true;

    // native 15.214: the picture follows the finger up or down, as TikTok
    // mode's did. Past the line (or a flick) it carries on off the screen with
    // the next video right behind it, and at the end of the slide that very
    // <video> becomes the player's (native 15.282, see A SWIPE'S SWAP). Short
    // of the line it springs back. The picture is .plyr__video-wrapper, moved
    // with a transform. Controls, the title, the bar and the clock stay put.
    let startX = 0, startY = 0, lastY = 0, lastT = 0, vY = 0;
    let tracking = false, decided = false, dragging = false;
    let exitStrip = false;                           // the swipe began in the left strip: down leaves MPFS
    let targets = null;                              // where up / down would go, fixed when the drag starts (15.215)

    const isMpfs = scrayIsMpfsNow;

    // While a video is being waited for there is no picture to move: the last one is parked off the screen.
    const picMove = (y, animate) => { if (!mpfsWaiting) scrayMpfsSlideTo(scrayMpfsWrap(), y, animate); };
    const springBack = () => {
        picMove('0px', true);
        scrayMpfsPreRetreat();
        setTimeout(() => { if (!dragging && !mpfsSwap && !mpfsWaiting) scrayMpfsSlideClear(); }, MPFS_SLIDE_MS + 30);
    };

    const endDrag = (dy, commit) => {
        dragging = false;
        // Down the left strip closes the video (leaves MPFS), as anywhere did in 15.220 - 15.286.
        if (dy > 0 && exitStrip) {
            if (commit && (window.plyrPlayer?.fullscreen?.active || window.fullscreenReloadActive)) {
                scrayMpfsWaitEnd();
                scrayMpfsSlideClear();
                scrayMpfsPreDrop();
                // 15.223: leaving is final - a reload still under way doesn't take it back into MPFS.
                window.scrayMpfsExitAskedAt = Date.now();
                window.scrayFsReloadPlain = false;
                if (window.plyrPlayer.fullscreen.active) window.plyrPlayer.fullscreen.exit();
                else window.fullscreenExitCleanupDeferred = true;
                if (window.fullscreenReloadActive) window.endFullscreenReload?.();
                showPlayerFeedback('⛶ Exit Fullscreen', 'top-left');
                return;
            }
            springBack();
            return;
        }
        const dir = dy > 0 ? -1 : 1;                 // native 15.287: down is the last video, exactly as up is the next
        if (!commit || !scrayMpfsSwipeOn(targets ? targets[dir] : null, dir)) springBack();
    };
    const cancelDrag = () => { tracking = false; if (dragging) endDrag(0, false); };

    document.addEventListener('touchstart', (e) => {
        if (dragging) { cancelDrag(); return; }      // a second finger mid-drag: the picture goes back
        tracking = false; decided = false;
        if (!isMpfs()) return;
        if (e.touches.length !== 1) return;
        // (15.219: no wait for the last swipe's video - a new swipe is taken at any time.)

        // Don't even arm tracking in the tail of a pinch: the last finger of
        // a two-finger gesture can land a fresh single-touch touchstart.
        if (window.scrayZoomBlocksGestures?.()) return;
        // Zoomed, in a pan zone: that touch pans, it doesn't swipe (13.185).
        if (window.scrayPanZoneTouch?.()) return;
        // Zoomed in: a drag looks around the picture, it doesn't change video.
        if (zoomScale > 1) return;
        // Tap-then-drag in the zoom zone is the one-finger zoom's.
        if (ofzTouch && ofzTouch.armed) return;

        const touch = e.touches[0];
        const target = touch.target;

        // Don't hijack the seek bar, controls, or frame-step circles
        if (target?.closest?.('.plyr__controls')) return;
        if (target?.closest?.('.plyr__progress')) return;
        if (target?.closest?.('#permanentProgressBar')) return;
        if (target?.closest?.('.plyr-frame-step-group')) return;
        // ...or a panel opened over MPFS - scrolling its list is a downward drag.
        if (target?.closest?.('#historyPanel, #basketPanel, #scrayFsPanelBackdrop, .scray-vlc-ask')) return;

        startX = touch.clientX;
        startY = lastY = touch.clientY;
        lastT = Date.now(); vY = 0;
        exitStrip = startX < window.innerWidth * MPFS_EXIT_STRIP;
        tracking = true;
        followTouch(target);
    }, { passive: true });

    const onMove = (e) => {
        if (!tracking) return;
        if (!e.touches || e.touches.length !== 1 || !isMpfs() ||
            window.scrayZoomBlocksGestures?.() || (ofzTouch && ofzTouch.mode) ||
            document.body.classList.contains('scray-scrubbing')) { cancelDrag(); return; }
        const t = e.touches[0];
        const dx = t.clientX - startX, dy = t.clientY - startY;
        if (!decided) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < MPFS_SWIPE_DECIDE_PX) return;
            decided = true;
            // Sideways is the scrub's (and a paused video's jog): leave it alone.
            if (Math.abs(dy) < Math.abs(dx) * 1.2) { tracking = false; return; }
            // 15.282: the last swipe is still sliding - finish it now, so this drag starts from the video it went to.
            scrayMpfsSwapNow();
            dragging = true;
            document.body.classList.add('scray-mpfs-swiping');
            targets = { '1': scrayMpfsTargetFor(1), '-1': exitStrip ? null : scrayMpfsTargetFor(-1) };   // closing, nothing rides in from above
        }
        const now = Date.now();
        if (now - lastT >= 8) { vY = (t.clientY - lastY) / (now - lastT); lastY = t.clientY; lastT = now; }   // over 8ms at least, or one quick event reads as a flick
        picMove(dy + 'px', false);
        scrayMpfsPreFollow(dy, targets);
    };

    const onEnd = (e) => {
        if (!tracking) return;
        if (e.touches && e.touches.length > 0) return;
        tracking = false;
        if (!dragging) return;
        const touch = e.changedTouches?.[0];
        const dy = touch ? touch.clientY - startY : lastY - startY;
        const v = (Date.now() - lastT) < 80 ? vY : 0;     // a finger that stopped before lifting isn't a flick
        const commit = isMpfs() && !window.scrayZoomBlocksGestures?.() &&
            (Math.abs(dy) >= PORTRAIT_FS_SWIPE_EXIT_THRESHOLD_PX ||
             (Math.abs(dy) >= MPFS_SWIPE_FLICK_MIN_PX && Math.abs(v) >= MPFS_SWIPE_FLICK_V && Math.sign(v) === Math.sign(dy)));
        endDrag(dy, commit);
    };

    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', cancelDrag, { passive: true });

    // native 15.282: a touch belongs to the element it started on for as long as it lasts. A finger that comes
    // down on the outgoing picture just before the swap takes that away stops reaching the document: the swipe
    // was lost, or the picture stuck part-way. So the element itself is listened to as well, for once it's gone.
    function followTouch(el) {
        const gone = fn => e => { if (!el.isConnected) fn(e); };
        const move = gone(onMove), end = gone(onEnd), cancel = gone(cancelDrag);
        const off = () => {
            el.removeEventListener('touchmove', move);
            ['touchend', 'touchcancel'].forEach(t => [end, cancel, off].forEach(f => el.removeEventListener(t, f)));
        };
        el.addEventListener('touchmove', move, { passive: true });
        el.addEventListener('touchend', end, { passive: true });
        el.addEventListener('touchcancel', cancel, { passive: true });
        el.addEventListener('touchend', off, { passive: true });
        el.addEventListener('touchcancel', off, { passive: true });
    }

    console.log('Portrait fullscreen swipe navigation initialized');
}

// ========================
// MPFS: swipe navigation, order and orientation (native 15.213)
// ========================
// TikTok mode folded into MPFS. TikTok mode was its own overlay player with
// its own <video> slots; this keeps MPFS (Plyr, the circles, bookmarks, the
// grid) and brings over what TikTok mode had on top of it:
//   - swipe up: the next video. Swipe down: the last one (native 15.287),
//     except from the left strip (MPFS_EXIT_STRIP), where it leaves MPFS.
//   - 🔀 / ➡️ circle: random or in order, remembered under TikTok mode's own
//     key (scray_reels_order), so the setting carries over. Default random.
//       In order: up is > - the list the video was played from, wrapping.
//       Random: up is X (random from the filtered list, the plain X the
//       bar's X button presses in portrait).
//       Either way, down goes back through the videos played before this one,
//       newest first, however each was started (the trail, below). Up after
//       going back returns along the same videos first. With nothing played
//       before it, in order goes to the one above it in the list.
//   - ▯▭ / ▭ / ▯ circle: the page's orientation filter itself (All >
//     Landscape > Portrait), the same as the orientation button in the list
//     row, so X and > follow it at once. It stays when MPFS ends.
// The plays are deferred off the touch stack, as every swipe-triggered play
// is (see triggerSwipeRandomVideo); MPFS survives the source change through
// the wasPlainFullscreenBeforeLoad restore in playVideoInline.
const MPFS_NAV_ORDER_KEY = 'scray_reels_order';   // 'random' (default) or 'ordered'
const MPFS_NAV_COOLDOWN_MS = 120;                 // ⚙️ one swipe, one move (15.282: was 300 - it ate quick swipes)
const MPFS_NAV_BACK_MAX = 50;                     // ⚙️ how far back down-swipes can go
let mpfsNavLastAt = 0;

const scrayMpfsNavId = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? v.filename ?? null) : null);

// ---- the trail (native 15.287): what was played before, for swiping down
// Kept by playVideoInline, so a video counts however it was started: a swipe, a row, X, >, H<, a bookmark.
// Entries are { video, ctx, idx }. Until the app is closed or reloaded; previews (opts.preview) and pictures
// don't count.
const mpfsNavBack = [];          // played before the one on now, newest last
const mpfsNavFwd = [];           // gone back from, for swiping up again
let mpfsTrailCur = null;         // the last one played
let mpfsNavMove = null;          // { key, kind } - a swipe's play on its way: 'back' and 'fwd' walk the trail, the rest add to it

// Two bookmarks in one video are two places on the trail.
const scrayTrailKey = v => { const id = scrayMpfsNavId(v); return id === null ? null : `${id}@${v.__bmStartAt > 0 ? v.__bmStartAt : 0}`; };
const scrayTrailCut = (arr, key) => { const i = arr.map(e => scrayTrailKey(e.video)).lastIndexOf(key); if (i >= 0) arr.length = i; };

/** A video is now the one playing (from playVideoInline, its list and place already set). */
function scrayTrailNote(video) {
    const key = scrayTrailKey(video);
    const move = mpfsNavMove && mpfsNavMove.key === key ? mpfsNavMove.kind : null;
    mpfsNavMove = null;
    const prev = mpfsTrailCur;
    mpfsTrailCur = { video, ctx: currentListContext, idx: currentVideoIndex };
    if (prev && scrayTrailKey(prev.video) === key) return;        // the same one again
    if (move === 'back') {
        scrayTrailCut(mpfsNavBack, key);
        if (prev) mpfsNavFwd.push(prev);
        return;
    }
    if (move === 'fwd') scrayTrailCut(mpfsNavFwd, key);
    else mpfsNavFwd.length = 0;
    if (prev) mpfsNavBack.push(prev);
    if (mpfsNavBack.length > MPFS_NAV_BACK_MAX) mpfsNavBack.shift();
}

/** A file is gone (deleted): it isn't offered again. Called by deleteVideoFromDB. */
window.scrayTrailForget = function (id) {
    [mpfsNavBack, mpfsNavFwd].forEach(arr => {
        for (let i = arr.length - 1; i >= 0; i--) if (scrayMpfsNavId(arr[i].video) === id) arr.splice(i, 1);
    });
    if (mpfsTrailCur && scrayMpfsNavId(mpfsTrailCur.video) === id) mpfsTrailCur = null;
};

/** The entries of arr a swipe could go to, nearest first: not the one on now, nor one just turned down for VLC. */
function scrayTrailOffers(arr, kind) {
    const cur = scrayTrailKey(window.currentPlayingVideo);
    return arr.filter(e => e && scrayTrailKey(e.video) !== cur && !scrayVlcDeclined.has(scrayMpfsNavId(e.video)))
        .reverse().map(e => ({ ...e, kind }));
}

// ---- the slide (native 15.214)
const MPFS_SWIPE_DECIDE_PX = 12;      // ⚙️ the finger moves this far before up/down vs sideways is decided
const MPFS_SWIPE_FLICK_V = 0.45;      // ⚙️ a flick this fast (px per ms) moves on...
const MPFS_SWIPE_FLICK_MIN_PX = 25;   // ⚙️ ...if it went at least this far
const MPFS_SLIDE_MS = 260;            // ⚙️ the slide off and the slide in

function scrayIsMpfsNow() {
    // mpfsSourceSwap: Plyr has dropped the fullscreen class for the moment a swipe's source swap takes (15.282).
    return (mpfsSourceSwap || !!window.plyrPlayer?.fullscreen?.active) &&
        !manualRotationActive &&
        window.matchMedia('(orientation: portrait)').matches;
}
function scrayMpfsWrap() {
    const t = scrayZoomTargets(true);
    return t ? t.wrapper : null;
}
function scrayMpfsSlideTo(el, y, animate) {
    if (!el) return;
    el.style.setProperty('transition', animate ? `transform ${MPFS_SLIDE_MS}ms cubic-bezier(.22,.8,.25,1)` : 'none', 'important');
    el.style.setProperty('transform', `translate3d(0, ${y}, 0)`, 'important');
}
function scrayMpfsSlideClear() {
    document.querySelectorAll('.plyr__video-wrapper').forEach(w => {
        w.style.removeProperty('transform');
        w.style.removeProperty('transition');
    });
    document.body.classList.remove('scray-mpfs-swiping');
}
function scrayMpfsRandomOrder() {
    try { return localStorage.getItem(MPFS_NAV_ORDER_KEY) !== 'ordered'; } catch (e) { return true; }
}

/** Play what a swipe went to. slot: the preload slot holding it, if one is (15.282) - its <video> becomes the player's. */
function scrayMpfsNavPlay(entry, slot = null, startAt = null) {
    const move = mpfsNavMove = { key: scrayTrailKey(entry.video), kind: entry.kind };
    const opts = scrayIsMpfsNow() ? { mpfs: { slot } } : {};
    const tok = mpfsWaitTok;
    Promise.resolve(window.inlineVideoPlayer?.play(entry.video, entry.ctx, entry.idx, startAt, opts))
        .catch(err => console.warn('[mpfs-nav] play failed:', err))
        // Playing, opened elsewhere (a picture, VLC) or failed: either way nothing is being waited for now.
        .then(() => {
            if (mpfsNavMove === move) mpfsNavMove = null;      // it never played (turned down for VLC)
            scrayMpfsWaitEnd(tok);
            // Turned down at the VLC prompt (15.283): the video swiped away from is back, so carry on with it.
            if (tok === mpfsWaitTok && scrayVlcDeclined.has(scrayMpfsNavId(entry.video)) && scrayIsMpfsNow()) {
                try { window.plyrPlayer.play()?.catch?.(() => {}); } catch (e) { /* stays paused */ }
            }
        });
}

// ---- where a swipe goes (native 15.215) --------------------------------
// Worked out before the swipe, so the video can be preloaded and shown
// sliding in. In order: the list's next / previous, wrapping, exactly as >
// and < walk it. Random: up is the way forward after going back, else X's
// pick made ahead of time (scrayRandomFilteredPick); down is the last video
// swiped away from. Null where it can't be known yet - the swipe then does
// what 15.214 did (X / > / <, and a slide-in once loaded).
// native 15.287: down is the trail's last video, in either order; up is the way forward after going back.
// native 15.221: random keeps a queue of X's picks for the next few up-swipes (MPFS_PRE_AHEAD), so
// several videos ahead can be preloaded, not just the next one.
const MPFS_PRE_AHEAD = 3;      // ⚙️ how many videos ahead are kept preloaded (each is a hidden muted <video>)
let mpfsRandomQueue = [];      // [{ video, ctx, idx }] - X's picks for the next up-swipes, in order
window.scrayMpfsDropQueue = () => { mpfsRandomQueue = []; };

/** The queue, less the video on screen and anything no longer in the filtered list (a filter may have changed). */
function scrayMpfsQueueClean() {
    const curId = scrayMpfsNavId(window.currentPlayingVideo);
    const pool = paginationState?.allVideos;
    const inPool = Array.isArray(pool) && pool.length ? new Set(pool.map(scrayMpfsNavId)) : null;
    mpfsRandomQueue = mpfsRandomQueue.filter(e => {
        const id = scrayMpfsNavId(e.video);
        return id !== null && id !== curId && (!inPool || inPool.has(id));
    });
    return mpfsRandomQueue;
}

/** In order: the list entry `step` places on from the video playing, wrapping, as > walks it. */
function scrayMpfsListTarget(step) {
    const ctx = currentListContext;
    const list = window.scrayBasketModeList?.()
        || (ctx === null ? (paginationState?.allVideos || []) : getVideoListByContext());
    if (!Array.isArray(list) || !list.length) return null;
    if (ctx === null || currentVideoIndex === null) {
        const i0 = Math.max(0, step - 1) % list.length;
        return list[i0] ? { video: list[i0], ctx: 'main', idx: i0, kind: 'list' } : null;
    }
    const walkFrom = (window.scrayBasketOnly || ctx === 'main' || ctx === 'bookmarks') ? scrayPlayingIndexIn(list) : currentVideoIndex;
    let i = walkFrom;
    for (let n = 0; n < Math.abs(step); n++) i = scrayStepPastDeclined(list, i, Math.sign(step));
    // Basket mode: played out of the basket, so it carries that context and index.
    if (window.scrayBasketOnly && list[i]) return { video: list[i], ctx: 'basket', idx: basketVideos.indexOf(list[i]), kind: 'list' };
    return list[i] ? { video: list[i], ctx, idx: i, kind: 'list' } : null;
}

/** The next few videos up-swipes would go to, nearest first (up to MPFS_PRE_AHEAD, no repeats). */
function scrayMpfsAheadTargets() {
    const out = [];
    const seen = new Set([scrayMpfsNavId(window.currentPlayingVideo)]);
    const add = t => {
        const id = t && scrayMpfsNavId(t.video);
        if (id === null || id === undefined || seen.has(id) || out.length >= MPFS_PRE_AHEAD) return;
        seen.add(id);
        out.push(t);
    };
    scrayTrailOffers(mpfsNavFwd, 'fwd').forEach(add);
    if (!scrayMpfsRandomOrder()) {
        for (let k = 1; k <= MPFS_PRE_AHEAD + 1 && out.length < MPFS_PRE_AHEAD; k++) add(scrayMpfsListTarget(k));
    } else {
        scrayMpfsQueueClean().forEach(e => add({ ...e, kind: 'random' }));
    }
    return out;
}

function scrayMpfsTargetFor(dir) {
    if (dir < 0) {
        // mpfsTrailCur: only when something off the trail is on (a picture was opened since).
        const last = scrayTrailOffers([...mpfsNavBack, mpfsTrailCur], 'back')[0];
        if (last) return last;
        const above = scrayMpfsRandomOrder() ? null : scrayMpfsListTarget(-1);
        return above && scrayTrailKey(above.video) !== scrayTrailKey(window.currentPlayingVideo) ? { ...above, kind: 'back' } : null;
    }
    const fwd = scrayTrailOffers(mpfsNavFwd, 'fwd')[0];
    if (fwd) return fwd;
    if (!scrayMpfsRandomOrder()) return scrayMpfsListTarget(1);
    const q = scrayMpfsQueueClean();
    return q.length ? { ...q[0], kind: 'random' } : null;
}

/**
 * dir +1 = the next video (swipe up), -1 = the last one (swipe down). Returns
 * the function that plays it - called with the preload slot once the slide is
 * done (scrayMpfsSwipeOn) - or false when there is nowhere to go, so the
 * picture springs back. target is the video the swipe showed sliding in.
 */
function scrayMpfsNav(dir, target) {
    const now = Date.now();
    if (now - mpfsNavLastAt < MPFS_NAV_COOLDOWN_MS) return false;
    if (dir < 0 && !target) {
        showPlayerFeedback('Nothing before this one', 'top-left');
        return false;
    }
    mpfsNavLastAt = now;
    if (dir < 0) {
        window.lastPlayLabel = 'Last Played';        // as H<
        showPlayerFeedback('⬇ Last video', 'top-left');
        return slot => scrayMpfsNavPlay(target, slot);
    }
    if (target && target.kind === 'fwd') {
        showPlayerFeedback('⬆ Next', 'top-left');
        return slot => scrayMpfsNavPlay(target, slot);
    }
    if (!scrayMpfsRandomOrder()) {
        window.lastPlayLabel = 'Next in List';
        showPlayerFeedback('⬆ Next', 'top-left');
        if (target && target.kind === 'list') return slot => scrayMpfsNavPlay(target, slot);
        return () => { scrayMpfsWaitEnd(); playNextInCurrentList(); };
    }
    showPlayerFeedback('🔀 Random', 'top-left');
    window.lastPlayLabel = 'Random';
    if (target && target.kind === 'random') {
        mpfsRandomQueue = mpfsRandomQueue.filter(e => scrayMpfsNavId(e.video) !== scrayMpfsNavId(target.video));
        window.scrayNoteRandomPlay?.(target.video);      // as X records its own picks
        return slot => scrayMpfsNavPlay(target, slot);
    }
    // Swiped past everything lined up: draw X's pick now.
    return async () => {
        const tok = mpfsWaitTok;
        let p = null;
        try { p = await window.scrayRandomFilteredPick?.(); } catch (e) { /* X itself, below */ }
        if (tok !== mpfsWaitTok) return;                 // swiped again, or left, while it was drawn
        if (p && p.video) { window.scrayNoteRandomPlay?.(p.video); scrayMpfsNavPlay({ video: p.video, ctx: 'main', idx: p.index }); return; }
        scrayMpfsWaitEnd();
        document.getElementById('playRandomFilteredBtn')?.click();
    };
}

// ---- preloading the next few videos (native 15.215, several ahead 15.221) --
// Hidden <video>s hold the videos the next up-swipes would go to, each with
// its start buffered. They are loaded once the video on screen is playing, one
// after another, nearest first, so they don't compete with it or each other.
// During a drag the next one rides in from below with the finger.
// native 15.287: one more holds the last video, for a swipe down, and rides in from above.
//
// ---- A SWIPE'S SWAP (native 15.282) ----
// On a committed swipe the preloaded <video> slides into place, playing, and
// then BECOMES the player's own <video>: playVideoInline hands it to Plyr
// instead of letting it make a new one (scrayPlyrSourceWith). It isn't loaded
// again, so nothing restarts or stutters, and it carries on from where it is.
// 15.215 - 15.281 instead kept it as a stand-in while the player loaded the
// same video a second time behind it, and then tried to line the two up: that
// was the restart, and why the title and controls came seconds late.
//
// The previews live in a shadow root inside .plyr, between the picture and the
// controls: so the title, bar and clock stay on top while a video slides in,
// and nothing that looks for the player's <video> (selectors, or the document's
// media listeners) finds a preview.
//
// A video that isn't ready when it is swiped to shows the usual loading card
// on black (scrayMpfsWaitBegin) and plays when it can. If its preload had
// started, that same load carries on. Pictures and the formats only VLC plays
// aren't preloaded.
const MPFS_PRE_NO_PLAY = new Set(['mkv', 'wmv', 'avi', 'flv', 'mpg', 'mpeg', 'rm', 'rmvb', 'asf',
                                  'f4v', 'vob', 'divx', 'ogv', 'mts', 'm2v']);   // as SCRAY_UNPLAYABLE_EXT
const MPFS_PRE_DELAY_MS = 150;         // ⚙️ after the video on screen starts playing (15.217: was 600 - a quick swipe beat it)
const MPFS_PRE_WARM_MS = 900;          // ⚙️ each preview plays this long at most, muted and off screen, then rewinds (15.221: was 400)
const MPFS_PRE_WARM_S = 3;             // ⚙️ 15.282: ...or until this many seconds are buffered, if sooner
const MPFS_PRE_NEXT_WAIT_MS = 5000;    // ⚙️ 15.221: the longest one preview's warm-up holds up the next one's
const MPFS_WAIT_CARD_MS = 300;         // ⚙️ 15.282: a video swiped to that still isn't showing after this gets the loading card
let mpfsPre = null;                    // { root, box, pool: [slot, ...] } - MPFS_PRE_AHEAD slots and one for the last video, each { el, key, tok, live, failed, at, from }
let mpfsSwap = null;                   // { run, t } - a swipe's slide under way; run makes the video it went to the player's
let mpfsWaiting = false;               // the video swiped to isn't up yet: black, with the loading card
let mpfsSourceSwap = false;            // Plyr is swapping a swipe's source in this very turn, fullscreen class off
let mpfsWaitTok = 0;                   // the latest swipe's number, so an overtaken one doesn't end its wait
let mpfsPrepareT = 0;

function scrayMpfsPreviewable(v) {
    if (!v) return false;
    if (typeof window.scrayIsImageFile === 'function' && window.scrayIsImageFile(v)) return false;
    return !MPFS_PRE_NO_PLAY.has(String(v.filename || '').split('.').pop().toLowerCase());
}

function scrayMpfsPreMake(box) {
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.setAttribute('disablepictureinpicture', '');
    el.preload = 'none';
    // The size the player's own video has in MPFS (style.css), so nothing shifts when it takes over.
    el.style.cssText = 'position:absolute;top:var(--scray-pre-top,0px);left:0;width:100vw;height:100vh;object-fit:contain;object-position:center;' +
        'background:#000;transform:translate3d(0,100vh,0);will-change:transform;pointer-events:none;';
    box.appendChild(el);
    return el;
}

/** Line the layer up with where the player's own video sits, in case 100vh isn't quite the player's height. */
function scrayMpfsPreFit() {
    const media = window.plyrPlayer?.media, host = window.plyrPlayer?.elements?.container;
    if (!mpfsPre || !media || !host || zoomScale > 1 || document.body.classList.contains('scray-mpfs-swiping')) return;
    const m = media.getBoundingClientRect(), h = host.getBoundingClientRect();
    if (m.height > 0 && Math.abs(m.top - h.top) < 60) mpfsPre.box.host.style.setProperty('--scray-pre-top', `${Math.round(m.top - h.top)}px`);
}

function scrayMpfsPreBuild() {
    const host = window.plyrPlayer?.elements?.container;
    if (mpfsPre && mpfsPre.root.isConnected && mpfsPre.root.parentNode === host) return mpfsPre;
    if (mpfsPre) { scrayMpfsPreDrop(); mpfsPre.root.remove(); }
    const root = document.createElement('div');
    root.id = 'scrayMpfsPre';
    // Over the picture (z auto), under the controls (z 3).
    // 15.217: laid out from the start (display:block), the previews parked a screen away. In a display:none
    // layer WebKit didn't buffer them, so the "preloaded" video was still loading when the swipe showed it.
    root.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none !important;display:block;overflow:hidden;background:transparent;';
    const box = root.attachShadow({ mode: 'open' });
    const pool = [];
    for (let i = 0; i <= MPFS_PRE_AHEAD; i++) pool.push({ el: scrayMpfsPreMake(box), key: null, tok: 0 });
    mpfsPre = { root, box, pool };
    host.appendChild(root);
    return mpfsPre;
}

/** One slot let go: nothing loaded, parked below. */
function scrayMpfsPreEmpty(sl) {
    sl.tok++; sl.key = null; sl.live = false; sl.failed = false; sl.from = 0;
    clearTimeout(sl.warmT);
    try { sl.el.pause(); } catch (e) { /* fine */ }
    sl.el.removeAttribute('src');
    try { sl.el.load(); } catch (e) { /* nothing loaded */ }
    sl.el.style.transition = 'none';
    sl.el.style.transform = 'translate3d(0, 100vh, 0)';
}

function scrayMpfsPreDrop() {
    if (!mpfsPre) return;
    mpfsPre.pool.forEach(scrayMpfsPreEmpty);
    mpfsPre.root.style.display = 'none';
}

/** The slot holding target's video, loaded or loading, or null. */
function scrayMpfsPreSlotFor(target) {
    if (!mpfsPre || !target) return null;
    const key = scrayMpfsNavId(target.video);
    return mpfsPre.pool.find(sl => !sl.live && !sl.failed && sl.key === key && sl.el.getAttribute('src') && !sl.el.error) || null;
}
/** Enough of it is there to slide in playing. */
const scrayMpfsPreReady = sl => !!sl && sl.el.readyState >= 3;

/** 15.282: the slot's <video>, let go of by the preloader to become the player's. A new one takes its place. */
function scrayMpfsPreTake(sl, video) {
    if (!sl || !mpfsPre || !mpfsPre.pool.includes(sl)) return null;
    if (sl.key !== scrayMpfsNavId(video) || sl.failed || !sl.el.getAttribute('src') || sl.el.error) return null;
    const el = sl.el;
    sl.tok++;                                  // any warm-up still running leaves it alone from here
    clearTimeout(sl.warmT);
    sl.key = null; sl.live = false;
    sl.el = scrayMpfsPreMake(mpfsPre.box);
    el.removeAttribute('style');
    el.removeAttribute('disablepictureinpicture');
    return el;
}

/**
 * Load one video into a slot and buffer its start: preload="auto" alone isn't enough on iOS - it fetches
 * metadata and stops (15.217) - so it plays briefly, muted and off screen, then rewinds and waits.
 * Resolves once that is done (or after MPFS_PRE_NEXT_WAIT_MS), so the next one starts after it.
 */
async function scrayMpfsPreLoad(sl, t, key) {
    const my = ++sl.tok;
    const el = sl.el;
    sl.key = key;                              // claimed straight away, so an overlapping prepare leaves it be
    sl.failed = false;
    sl.at = t.video.__bmStartAt > 0 ? t.video.__bmStartAt : 0;   // a bookmark row starts at its bookmark
    clearTimeout(sl.warmT);
    let url = null;
    try {
        const fresh = await refreshVideoBeforeUse(t.video);
        url = (fresh && fresh.downloadUrl) || t.video.downloadUrl;
    } catch (e) { console.warn('[mpfs-pre] no link:', e && e.message); }
    if (sl.tok !== my) return;
    if (!url) { sl.key = null; return; }
    el.preload = 'auto';
    el.src = url;
    try { el.load(); } catch (e) { /* loads anyway */ }
    await new Promise(resolve => {
        let playingAt = 0, asked = !sl.at;
        const cap = setTimeout(resolve, MPFS_PRE_NEXT_WAIT_MS);      // the next one's turn; this one goes on
        const fin = () => { clearTimeout(cap); resolve(); };
        Promise.resolve(el.play()).catch(() => { /* it still buffers from preload */ });
        const look = () => {
            if (sl.tok !== my || sl.live) { fin(); return; }          // let go, or swiped to
            if (el.error) { sl.failed = true; fin(); return; }        // swiped to, it loads the usual way
            if (!asked && el.readyState >= 1) { asked = true; try { el.currentTime = sl.at; } catch (e) { /* from the start */ } }
            if (el.readyState >= 3 && !el.seeking) {
                if (!playingAt) playingAt = Date.now();
                let ahead = 0;
                for (let i = 0; i < el.buffered.length; i++) {
                    if (el.buffered.start(i) <= el.currentTime + 0.1) ahead = Math.max(ahead, el.buffered.end(i) - sl.at);
                }
                const enough = ahead >= Math.min(MPFS_PRE_WARM_S, (el.duration || Infinity) - sl.at - 0.3);
                if ((enough && el.currentTime > sl.at) || Date.now() - playingAt >= MPFS_PRE_WARM_MS) {
                    try { el.pause(); el.currentTime = sl.at; } catch (e) { /* fine */ }
                    fin();
                    return;
                }
            }
            sl.warmT = setTimeout(look, 60);
        };
        look();
    });
}

async function scrayMpfsPrepare() {
    // Mid-swipe, or the video on screen is still loading: it asks again once that one plays.
    if (!scrayIsMpfsNow() || mpfsSwap || mpfsWaiting) return;
    const cur = window.currentPlayingVideo;
    if (!cur) return;
    const curId = scrayMpfsNavId(cur);
    // Random: top the queue of X's picks up to MPFS_PRE_AHEAD, no repeats.
    if (scrayMpfsRandomOrder() && typeof window.scrayRandomFilteredPick === 'function') {
        scrayMpfsQueueClean();
        let tries = 0;
        while (mpfsRandomQueue.length < MPFS_PRE_AHEAD && tries++ < MPFS_PRE_AHEAD * 3) {
            let p = null;
            try { p = await window.scrayRandomFilteredPick(); } catch (e) { break; }   // X picks at the swipe instead
            if (window.currentPlayingVideo !== cur) return;
            if (!p || !p.video) break;
            const id = scrayMpfsNavId(p.video);
            if (id === null || id === curId || mpfsRandomQueue.some(e => scrayMpfsNavId(e.video) === id)) continue;
            mpfsRandomQueue.push({ video: p.video, ctx: 'main', idx: p.index });
        }
    }
    if (window.currentPlayingVideo !== cur || !scrayIsMpfsNow()) return;
    const P = scrayMpfsPreBuild();
    scrayMpfsPreFit();
    P.root.style.display = 'block';            // 15.217: laid out again after a drop, so the previews buffer
    const want = scrayMpfsAheadTargets().filter(t => scrayMpfsPreviewable(t.video));
    // The last video, for a swipe down: straight after the next one.
    const last = scrayMpfsTargetFor(-1);
    if (last && scrayMpfsPreviewable(last.video) && scrayMpfsNavId(last.video) !== curId) want.splice(1, 0, last);
    const wantKeys = want.map(t => scrayMpfsNavId(t.video));
    // Slots holding a video no longer coming up are let go.
    P.pool.forEach(sl => { if (!sl.live && sl.key !== null && !wantKeys.includes(sl.key)) scrayMpfsPreEmpty(sl); });
    // Nearest first, one at a time.
    for (const t of want) {
        const key = scrayMpfsNavId(t.video);
        if (P.pool.some(sl => sl.key === key)) continue;                    // already holding (or loading) it
        const sl = P.pool.find(s => !s.live && s.key === null);
        if (!sl) break;
        await scrayMpfsPreLoad(sl, t, key);
        if (window.currentPlayingVideo !== cur || !scrayIsMpfsNow() || mpfsSwap || mpfsWaiting) return;
    }
}

function scrayMpfsPrepareSoon(ms = MPFS_PRE_DELAY_MS) {
    clearTimeout(mpfsPrepareT);
    mpfsPrepareT = setTimeout(() => { scrayMpfsPrepare().catch(err => console.warn('[mpfs-pre]', err)); }, ms);
}

// The player's video started: line up the next ones (MPFS), or let them go (anywhere else).
// 'playing' doesn't bubble - a capture listener on document still sees it.
document.addEventListener('playing', e => {
    const t = e.target;
    if (!t || t.tagName !== 'VIDEO') return;
    if (window.plyrPlayer && t === window.plyrPlayer.media && !t.paused) scrayMpfsWaitEnd();   // what was waited for is up
    if (scrayIsMpfsNow()) scrayMpfsPrepareSoon();
    else if (mpfsPre) scrayMpfsPreDrop();
}, true);

// Where a preview comes in from: the next video from below, the last one from above.
const scrayMpfsPreEdge = dir => (dir < 0 ? '-100vh' : '100vh');

/** During a drag: the video it leads to rides in with the finger, if it is ready. */
function scrayMpfsPreFollow(dy, targets) {
    if (!mpfsPre) return;
    const dir = dy > 0 ? -1 : 1;
    const sl = dy ? scrayMpfsPreSlotFor(targets && targets[dir]) : null;
    const ride = scrayMpfsPreReady(sl) ? sl : null;
    mpfsPre.pool.forEach(o => {
        if (o.live) return;
        o.from = o === ride ? dir : 0;
        o.el.style.transition = 'none';
        o.el.style.transform = o === ride ? `translate3d(0, calc(${scrayMpfsPreEdge(dir)} + ${dy}px), 0)` : 'translate3d(0, 100vh, 0)';
    });
}

/** The drag fell short: the preview goes back where it came from. */
function scrayMpfsPreRetreat() {
    if (!mpfsPre) return;
    mpfsPre.pool.forEach(sl => {
        if (sl.live) return;
        sl.el.style.transition = `transform ${MPFS_SLIDE_MS}ms cubic-bezier(.22,.8,.25,1)`;
        sl.el.style.transform = `translate3d(0, ${scrayMpfsPreEdge(sl.from)}, 0)`;
    });
}

/**
 * A swipe that counts (native 15.282): dir 1 up, to the next video, -1 down, to
 * the last one (15.287). The old picture slides off with the other one behind
 * it, if that is ready, and its details go up at once. When
 * the slide ends it becomes the player's. Not ready: the loading card instead.
 * False when there is nowhere to go.
 */
function scrayMpfsSwipeOn(target, dir = 1) {
    const play = scrayMpfsNav(dir, target);
    if (!play) return false;
    const sl = scrayMpfsPreSlotFor(target);
    const video = target && target.video;
    mpfsWaitTok++;
    if (!mpfsWaiting) scrayMpfsSlideTo(scrayMpfsWrap(), scrayMpfsPreEdge(-dir), true);
    if (scrayMpfsPreReady(sl)) {
        clearTimeout(sl.warmT);
        sl.live = true;                          // the warm-up's rewind leaves it alone now
        if (sl.el.currentTime > (sl.at || 0) + 1) { try { sl.el.currentTime = sl.at || 0; } catch (e) { /* plays on */ } }
        if (sl.from !== dir) {                   // ready only now, so it didn't ride in with the finger
            sl.el.style.transition = 'none';
            sl.el.style.transform = `translate3d(0, ${scrayMpfsPreEdge(dir)}, 0)`;
            void sl.el.offsetHeight;
        }
        sl.el.style.transition = `transform ${MPFS_SLIDE_MS}ms cubic-bezier(.22,.8,.25,1)`;
        sl.el.style.transform = 'translate3d(0, 0, 0)';
        Promise.resolve(sl.el.play()).catch(() => { /* the player plays it in a moment */ });
        // A wait for the video before this one is over: this one is here.
        document.body.classList.remove('scray-mpfs-wait');
        // Its name and details now, not at the end of the slide. A frame later, so the slide is off first.
        requestAnimationFrame(() => {
            if (mpfsSwap && sl.live) { try { window.rebuildVideoInfoDisplay?.(video); } catch (e) { /* playVideoInline does it again */ } }
        });
    } else {
        scrayMpfsWaitBegin(video);
    }
    const swap = mpfsSwap = {
        run: () => {
            if (mpfsWaiting && !scrayMpfsPreReady(sl)) { try { window.plyrPlayer?.pause(); } catch (e) { /* fine */ } }   // the last one, off screen
            Promise.resolve(play(sl)).catch(err => { console.warn('[mpfs-nav] failed:', err); scrayMpfsWaitEnd(); });
        }
    };
    swap.t = setTimeout(() => { if (mpfsSwap === swap) scrayMpfsSwapNow(); }, MPFS_SLIDE_MS);
    return true;
}

/** End the slide under way now, if there is one: the video it went to becomes the player's. */
function scrayMpfsSwapNow() {
    const s = mpfsSwap;
    if (!s) return;
    mpfsSwap = null;
    clearTimeout(s.t);
    s.run();
}

/** The video swiped to isn't ready: black, with the usual loading card, until it plays. */
function scrayMpfsWaitBegin(video) {
    mpfsWaiting = true;
    document.body.classList.add('scray-mpfs-wait');
    if (video) scrayShowPreviewTitle(video);
    else {
        const ov = document.getElementById('plyr-loading-overlay');
        if (ov) { ov.innerHTML = '<div style="font-size: 0.9rem; font-weight: bold;">Loading...</div>'; ov.style.display = 'block'; }
    }
    window.beginVideoLoadHold?.();
    // The bar is still the last video's.
    const fill = document.querySelector('.permanent-progress-filled');
    const stamp = document.querySelector('.permanent-progress-timestamp');
    if (fill) fill.style.width = '0%';
    if (stamp) stamp.textContent = '0:00 / 0:00';
}

/** It is up, or never will be (an error, VLC, left MPFS). tok: only if no newer swipe has started since. */
function scrayMpfsWaitEnd(tok) {
    if (tok !== undefined && tok !== mpfsWaitTok) return;
    if (!mpfsWaiting && !document.body.classList.contains('scray-mpfs-wait')) return;
    if (mpfsSwap) return;                        // sliding to the next one already
    mpfsWaiting = false;
    document.body.classList.remove('scray-mpfs-wait');
    scrayMpfsSlideClear();
}

/** The preloads end with MPFS, however it was left. (Called from the exitfullscreen handler.) */
function scrayMpfsLeft() {
    if (mpfsSwap) { clearTimeout(mpfsSwap.t); const s = mpfsSwap; mpfsSwap = null; s.run(); }   // left mid-slide: it still plays, in the page
    scrayMpfsWaitEnd();
    scrayMpfsSlideClear();
    scrayMpfsPreDrop();
}

/**
 * Set Plyr's source, with el as the <video> it uses (native 15.282).
 * Plyr always makes a new <video> for a source and loads it. Here it is handed
 * el, already loaded and playing, as that new one, and its load() is skipped.
 * All in one turn: a <video> moved within the page in one turn keeps playing.
 */
function scrayPlyrSourceWith(el, source) {
    const own = Object.getOwnPropertyDescriptor(document, 'createElement');
    const make = document.createElement;
    let give = el;
    document.createElement = function (tag) {
        if (give && String(tag).toLowerCase() === 'video') { const v = give; give = null; return v; }
        return make.apply(document, arguments);
    };
    el.load = () => {};
    try { window.plyrPlayer.source = source; }
    finally {
        if (own) Object.defineProperty(document, 'createElement', own); else delete document.createElement;
        delete el.load;
    }
    return window.plyrPlayer.media === el;
}

/** A still of what el is showing, to sit behind it while the page moves it, in case that blanks it for a frame. */
function scrayMpfsStill(el) {
    try {
        const w = el.videoWidth, h = el.videoHeight;
        if (!w || !h || el.readyState < 2) return null;
        const k = Math.min(1, 720 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
        c.style.cssText = 'position:absolute;top:0;left:0;width:100vw;height:100vh;object-fit:contain;object-position:center;z-index:-1;pointer-events:none;';
        return c;
    } catch (e) { return null; }
}
function scrayMpfsStillBehind(c) {
    const wrap = c && window.plyrPlayer?.elements?.wrapper;
    if (!wrap) return;
    wrap.style.isolation = 'isolate';
    wrap.insertBefore(c, wrap.firstChild);
    setTimeout(() => { c.remove(); wrap.style.removeProperty('isolation'); }, 400);
}

/**
 * The events a freshly loaded <video> would have sent. This one sent them
 * while it was a preview, before anything was listening: the bar's length, the
 * buttons, the zoom reset and the end of the loading hold all wait for them.
 * Those it hasn't reached yet come by themselves.
 */
function scrayMpfsReplayEvents(el) {
    const rs = el.readyState;
    const due = [];
    if (rs >= 1) due.push('durationchange', 'loadedmetadata');
    if (rs >= 2) due.push('loadeddata');
    if (rs >= 3) { due.push('canplay'); if (!el.paused) due.push('playing'); }
    if (rs >= 1) due.push('progress');
    due.forEach(type => el.dispatchEvent(new Event(type)));
}

// ---- the two circles' faces
const MPFS_ORIENT_CYCLE = { any: 'L', L: 'P', P: 'any' };            // the list row's orientation button's order
const MPFS_ORIENT_GLYPH = { any: '▯▭', L: '▭', P: '▯' };
const MPFS_ORIENT_TXT = { any: 'Portrait and landscape', L: 'Landscape only', P: 'Portrait only' };
const scrayMpfsOrientNow = () => {
    const sel = document.getElementById('orientationFilter');
    const m = sel && sel.value;
    return m === 'P' || m === 'L' ? m : 'any';
};
function scrayPaintMpfsToggles() {
    const rnd = scrayMpfsRandomOrder();
    document.querySelectorAll('.plyr-frame-order').forEach(b => {
        b.textContent = rnd ? '🔀' : '➡️';
        b.setAttribute('aria-label', rnd ? 'Random order - tap for in order' : 'In order - tap for random');
    });
    const m = scrayMpfsOrientNow();
    document.querySelectorAll('.plyr-frame-orient').forEach(b => {
        b.textContent = MPFS_ORIENT_GLYPH[m];
        b.classList.toggle('is-on', m !== 'any');
        b.setAttribute('aria-label', `${MPFS_ORIENT_TXT[m]} - tap for ${MPFS_ORIENT_TXT[MPFS_ORIENT_CYCLE[m]].toLowerCase()}`);
    });
}
window.scrayPaintMpfsToggles = scrayPaintMpfsToggles;

function scrayToggleMpfsOrder() {
    const goRandom = !scrayMpfsRandomOrder();
    try { localStorage.setItem(MPFS_NAV_ORDER_KEY, goRandom ? 'random' : 'ordered'); } catch (e) { /* private mode */ }
    mpfsNavFwd.length = 0;
    scrayPaintMpfsToggles();
    showPlayerFeedback(goRandom ? '🔀 Random order' : '➡️ In order', 'top-left');
    scrayMpfsPrepareSoon(50);
}

function scrayToggleMpfsOrient() {
    const sel = document.getElementById('orientationFilter');
    if (!sel) return;
    const m = MPFS_ORIENT_CYCLE[scrayMpfsOrientNow()];
    sel.value = m;
    window.skipSearchScroll = true;            // the list redraws behind MPFS; nothing to scroll to
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof window.syncOrientationToggleLabel === 'function') window.syncOrientationToggleLabel();
    scrayPaintMpfsToggles();
    showPlayerFeedback(MPFS_ORIENT_TXT[m], 'top-left');
    mpfsRandomQueue = [];                     // picked from the list before the filter changed
    scrayMpfsPrepareSoon(400);                // once the list has redrawn
}
// The filter changed some other way (the list row's button, the filter panel): the circle follows.
document.addEventListener('change', e => {
    if (e.target && e.target.id === 'orientationFilter') scrayPaintMpfsToggles();
}, true);

// ========================
// TT corner button (native 15.221)
// ========================
// Back in the corner row after H, as before 15.213, but now a shortcut into
// MPFS rather than the old TikTok overlay: one tap adds the tiktok tag to the
// filter (added, like tapping the tag - other filters stay), sets the
// orientation filter to Portrait (15.222), plays X from that, and goes into MPFS as
// soon as the video starts. Swipe up from there for the next.
const SCRAY_TT_TAG = 'tiktok';             // ⚙️ the catalogue tag TT adds (matched ignoring case, spaces and hyphens)
const SCRAY_TT_ORIENT = 'P';               // ⚙️ the orientation filter TT sets (P = Portrait; 15.222, was L)
const SCRAY_TT_MPFS_WAIT_MS = 20000;       // ⚙️ how long after the tap a video starting still takes it into MPFS
let scrayTtWantsMpfsUntil = 0;

/** The tag as the list spells it ('tiktok', 'tik-tok', 'TikTok'...), or SCRAY_TT_TAG if the list hasn't got it. */
function scrayTtTagName() {
    const norm = v => String(v || '').toLowerCase().replace(/[\s_-]+/g, '');
    const want = norm(SCRAY_TT_TAG);
    const opts = document.querySelectorAll('#tagFilterAllSelect option, #tagFilterLevel1Select option, ' +
                                           '#tagFilterLevel2Select option, #tagFilterLevel3Select option');
    for (const o of opts) if (norm(o.value) === want) return o.value;
    return SCRAY_TT_TAG;
}

function scrayTtGo() {
    const tag = scrayTtTagName();
    if (typeof window.scrayAddTagFilter === 'function') window.scrayAddTagFilter('tag', tag);
    else { window.commonSelectedTags?.add(tag); window.scrayRefreshFilters?.(); }
    const sel = document.getElementById('orientationFilter');
    if (sel && sel.value !== SCRAY_TT_ORIENT) {
        sel.value = SCRAY_TT_ORIENT;
        window.skipSearchScroll = true;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (typeof window.syncOrientationToggleLabel === 'function') window.syncOrientationToggleLabel();
    mpfsRandomQueue = [];                      // any picks were from the list before the filters changed
    scrayTtWantsMpfsUntil = Date.now() + SCRAY_TT_MPFS_WAIT_MS;
    // A moment for the list to redraw with the new filters before X picks from it.
    setTimeout(() => document.getElementById('playRandomFilteredBtn')?.click(), 250);
}

document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('#reelsCornerBtn');
    if (!b) return;
    e.preventDefault();
    try { scrayTtGo(); } catch (err) { console.warn('[TT] failed:', err); }
});

// TT's video started: into MPFS (Plyr's own fullscreen, the fallback kind, so no tap is needed).
document.addEventListener('playing', e => {
    if (!scrayTtWantsMpfsUntil) return;
    const t = e.target;
    if (!t || t.tagName !== 'VIDEO') return;
    const late = Date.now() > scrayTtWantsMpfsUntil;
    scrayTtWantsMpfsUntil = 0;
    if (late || !window.plyrPlayer?.fullscreen || window.plyrPlayer.fullscreen.active) return;
    setTimeout(() => {
        try { if (!window.plyrPlayer.fullscreen.active) window.plyrPlayer.fullscreen.enter(); }
        catch (err) { console.warn('[TT] could not enter MPFS:', err); }
    }, 60);
}, true);

// ========================
// Scrub time with % elapsed (native 15.213)
// ========================
// What every scrub shows in the feedback box - the anywhere-scrub, the jog
// and the progress bar's own drag: the time, then how far through the video
// that is. Whole percent; the time beside it is the fine reading.
function scrayScrubStamp(t) {
    const d = window.plyrPlayer && window.plyrPlayer.duration;
    const time = formatDuration(t * 1000);
    if (!(d > 0) || !isFinite(d)) return time;
    const pct = Math.max(0, Math.min(100, Math.floor((100 * t) / d)));
    // native 15.246: in FLS the % sits on the progress bar's right end instead,
    // mirroring the elapsed / remaining time on the left.
    if (document.body.classList.contains('manual-rotate-landscape') && scrayShowBarPct(pct)) return time;
    return `${time} \u00b7 ${pct}%`;
}

// native 15.255: it stays up, like the timestamp. Scrubs paint it here,
// updatePermanentProgressBar keeps it current the rest of the time.
// False if there is no bar to put it on, and the % stays with the time.
function scrayShowBarPct(pct) {
    const el = document.querySelector('.permanent-progress-pct');
    if (!el) return false;
    el.textContent = `${pct}%`;
    return true;
}

// ========================
// Player feedback overlay
// ========================
function showPlayerFeedback(message, position = 'top-right') {
    // ⚙️ Everything now lands top-right, next to the clock. Callers still
    // pass 'top-left' in places; the override keeps them consistent rather
    // than requiring every call site to change.
    // native 15.214: except the scrub readout (time and % elapsed), which
    // updates on every move of the finger and sat over the clock - it goes
    // top-left, where top-left used to be.
    position = position === 'scrub' ? 'top-left' : 'top-right';
try {
let overlay = document.getElementById('plyr-feedback');
if (!overlay) {
    const plyrContainer = document.querySelector('.plyr');
    if (!plyrContainer) {
        console.error('showPlayerFeedback: .plyr container not found in DOM');
        return;
    }
    overlay = document.createElement('div');
    overlay.id = 'plyr-feedback';
    overlay.style.position = 'absolute';
    overlay.style.zIndex = '99999';
    overlay.style.padding = '4px 8px';
    overlay.style.borderRadius = '4px';
    overlay.style.background = 'rgba(0,0,0,0.6)';
    overlay.style.color = '#fff';
    overlay.style.fontSize = '0.8rem';
    overlay.style.pointerEvents = 'none';
    overlay.style.transition = 'opacity 0.3s ease';
    plyrContainer.appendChild(overlay);
}

// Forced landscape mode only: nudge notifications further right (away
// from the left edge) to accommodate browsers with a narrower viewable
// area. ⚙️ Adjust FORCED_LANDSCAPE_FEEDBACK_EXTRA below (currently 25px)
// if it needs more/less.
const FORCED_LANDSCAPE_FEEDBACK_EXTRA = 25; // ⚙️ px
const forcedExtra = manualRotationActive ? FORCED_LANDSCAPE_FEEDBACK_EXTRA : 0;

overlay.style.left = position === 'top-left' ? `${60 + forcedExtra}px` : 'auto'; // Moved inward from 8px
overlay.style.right = position === 'top-right' ? `${120 - forcedExtra}px` : 'auto'; // Moved inward from 70px
overlay.style.top = '8px';
overlay.style.bottom = 'auto';

overlay.textContent = message;
overlay.style.opacity = '1';

clearTimeout(overlay._hideTimer);
overlay._hideTimer = setTimeout(() => {
    overlay.style.opacity = '0';
}, 500);
} catch (err) {
    console.error('showPlayerFeedback failed:', err.message);
}
}

// ========================
// Stop control & reorder all controls (WITHOUT destroying elements)
// ========================
function attachStopButton() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;
if (controls.querySelector('.plyr-stop')) return; // prevent duplicates

const stopBtn = document.createElement("button");
stopBtn.className = "plyr__control plyr-stop";
// An SVG square, not the ■ glyph: the glyph sat small and high in the
// button. Drawn like Plyr's own play/pause icons (18px box, currentColor),
// so it takes their size and centring in every mode.
stopBtn.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true" focusable="false"><rect x="3" y="3" width="12" height="12" rx="1.5" fill="currentColor"></rect></svg>';
stopBtn.setAttribute('aria-label', 'Stop');
stopBtn.title = 'Stop playback';
stopBtn.onclick = (e) => {
window.inlineVideoPlayer.reset();
e.currentTarget.blur();
};

// Get references to existing controls
const playBtn = controls.querySelector('[data-plyr="play"]');
const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
const progressContainer = controls.querySelector('.plyr__progress');
const timeDisplay = controls.querySelector('.plyr__time');
const settingsBtn = controls.querySelector('[data-plyr="settings"]');
const volumeBtn = controls.querySelector('[data-plyr="volume"]');
const muteBtn = controls.querySelector('[data-plyr="mute"]');

// Insert stop button right after play button
if (playBtn && playBtn.nextSibling) {
controls.insertBefore(stopBtn, playBtn.nextSibling);
} else if (playBtn) {
controls.appendChild(stopBtn);
} else {
controls.insertBefore(stopBtn, controls.firstChild);
}

//  Don't reorder other buttons - Plyr init handles the order now

//  FORCE FLEX STYLES WITH SETTABLE PRIORITY
const applyFlexStyles = () => {
// Force controls to be flex container
controls.style.setProperty('display', 'flex', 'important');
controls.style.setProperty('align-items', 'center', 'important');
controls.style.setProperty('gap', '4px', 'important');
controls.style.setProperty('flex-wrap', 'nowrap', 'important');

// Make progress bar stretch to fill space
if (progressContainer) {
progressContainer.style.setProperty('flex', '1 1 auto', 'important');
progressContainer.style.setProperty('min-width', '0', 'important');
progressContainer.style.setProperty('max-width', 'none', 'important');
}

// Make all controls fixed width
[playBtn, stopBtn, fullscreenBtn, timeDisplay, settingsBtn, volumeBtn, muteBtn].forEach(btn => {
if (btn) {
    btn.style.setProperty('flex', '0 0 auto', 'important');
    btn.style.setProperty('flex-shrink', '0', 'important');
}
});

// Stop button sizing
if (stopBtn) {
stopBtn.style.setProperty('min-width', '50px', 'important');
stopBtn.style.setProperty('min-height', '50px', 'important');
}
};

// Apply immediately
applyFlexStyles();

// Apply again after a short delay to override any Plyr initialization
setTimeout(applyFlexStyles, 100);
setTimeout(applyFlexStyles, 500);

// console.log('Stop button attached with forced flex styles');
}

// ========================
// iOS Native Fullscreen control (MOBILE ONLY)
// ========================
function attachIOSFullscreenButton() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;
if (controls.querySelector('.plyr-ios-fullscreen')) return; // prevent duplicates

// Only add on touch devices (catches tablets and landscape mobile)
const isTouchDevice = ('ontouchstart' in window) || 
                      (navigator.maxTouchPoints > 0) || 
                      (navigator.msMaxTouchPoints > 0);

// Also check if truly desktop by screen size AND touch capability
const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;

if (isDesktop) {
    console.log('Desktop detected - skipping iOS fullscreen button');
    return;
}

 const iosFullscreenBtn = document.createElement("button");
 iosFullscreenBtn.className = "plyr__control plyr-ios-fullscreen";
 iosFullscreenBtn.innerHTML = '⛶'; // Fullscreen symbol
 iosFullscreenBtn.title = 'Native fullscreen (iOS)';
 iosFullscreenBtn.onclick = (e) => {
     triggerIOSNativeFullscreen();
     e.currentTarget.blur();
 };

 // Insert iOS fullscreen button BEFORE the regular fullscreen button
 const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
 if (fullscreenBtn) {
     controls.insertBefore(iosFullscreenBtn, fullscreenBtn);
 } else {
     // Fallback: add at end if regular fullscreen not found
     controls.appendChild(iosFullscreenBtn);
 }

 console.log('iOS native fullscreen button attached');
}

// =========================================
// PLAYER OVERFLOW (13.183 picker / 13.176 native; 13.184 / 13.177)
// =========================================
// One button, ..., straight after the volume control in every player. It opens
// the PLAYER OVERFLOW - a menu of controls that don't need a slot on the bar:
//
//   ⛶  Native fullscreen   was the ⛶ button (triggerIOSNativeFullscreen -
//                          unchanged, and still touch devices only, as the
//                          button was)
//   🔍 TinEye              reverse image search of the current frame
//                          (13.186) - see TINEYE below
//   ⓘ  buffer i            shows / hides the buffering box - what's loaded
//                          behind and ahead, seek times (native 15.26,
//                          scray-twoway.js). A ✓ when it's on.
//
// Add an entry to scrayPlayerOverflowActions.
//
// Replaces attachIOSFullscreenButton at all three rebuild points, so the ⛶
// button is no longer put on the bar. That function is kept, unused, in case
// the button is ever wanted back.
function scrayIsTouchPlayerDevice() {
    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    return !(window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice);
}

function scrayPlayerOverflowActions() {
    const actions = [];
    if (scrayIsTouchPlayerDevice()) {
        actions.push({
            key: 'nativeFs',
            label: '⛶  Native fullscreen',
            onClick: () => triggerIOSNativeFullscreen()
        });
    }
    actions.push({
        key: 'tineye',
        label: '🔍  TinEye',
        onClick: () => { scrayTinEyeSearch(); }
    });
    if (window.scrayTwoWay && typeof window.scrayTwoWay.toggleInfo === 'function') {
        actions.push({
            key: 'bufferInfo',
            label: 'ⓘ  buffer i' + (window.scrayTwoWay.infoOn ? '  ✓' : ''),
            onClick: () => window.scrayTwoWay.toggleInfo()
        });
    }
    // Settings > Player controls (scray-player-controls.js) decides what the
    // menu holds in a customised mode: these two plus any bar controls moved
    // in, in the chosen order. A mode left on its built-in layout gets these
    // back unchanged.
    if (typeof window.scrayPlayerControlsOverflow === 'function') {
        try { return window.scrayPlayerControlsOverflow(actions); }
        catch (e) { console.warn('[player-controls] overflow hook failed:', e); }
    }
    return actions;
}

// =========================================
// TINEYE (picker 13.186 / native 13.179 / browse 13.71)
// =========================================
// Reverse image search of what is on screen:
//   1. grab the current frame as a JPEG        scrayGrabVideoFrame
//   2. post it to api.php, which keeps it for an hour under a random id and
//      hands back a public link to it          tineye_frame_put
//   3. open https://tineye.com/search?url=<that link>
//
// Grabbing: drawing a <video> onto a canvas only yields pixels when the video
// is same-origin or was loaded with CORS. So the playing video is tried first;
// if the browser refuses (SecurityError - a "tainted" canvas), a hidden copy
// is loaded with crossorigin="anonymous" from the same source, seeked to the
// same moment, and grabbed instead. Playback is never touched. That copy needs
// the source to allow CORS: OneDrive's download links should; Native's own
// scray-video:// loader sends Access-Control-Allow-Origin from native 13.179's
// Swift, so phone copies need a new IPA build before they work.
// picker 14.9 / native 14.15: 1280 / 0.82, down from 1920 / 0.9 - roughly a
// third of the bytes to upload, and for TinEye to fetch back from api.php,
// with no loss that matters to a reverse image search.
const SCRAY_TINEYE_MAX_W = 1280;        // ⚙️ frames wider than this are scaled down
const SCRAY_TINEYE_JPEG_QUALITY = 0.82; // ⚙️
const SCRAY_TINEYE_COPY_TIMEOUT_MS = 20000;

function scrayFrameToDataUrl(source, w, h) {
    const scale = Math.min(1, SCRAY_TINEYE_MAX_W / w);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    // Throws SecurityError on a tainted canvas - the caller's cue to use a copy.
    return canvas.toDataURL('image/jpeg', SCRAY_TINEYE_JPEG_QUALITY);
}

async function scrayGrabFrameFromCopy(video) {
    let src = video.currentSrc || video.src;
    // Two-way buffer: a MediaSource blob can't be copied - use the signed URL.
    // (Nothing at all when it's on as srcObject - native 15.33's file:// page.)
    if ((!src || /^blob:/.test(src)) && window.scrayTwoWay?.originalUrl) src = window.scrayTwoWay.originalUrl;
    if (!src) throw new Error('no video source');
    const at = video.currentTime || 0;

    const copy = document.createElement('video');
    copy.crossOrigin = 'anonymous';
    copy.muted = true;
    copy.playsInline = true;
    copy.setAttribute('playsinline', '');
    copy.setAttribute('webkit-playsinline', '');
    copy.preload = 'auto';
    copy.style.cssText = 'position:fixed;left:-10000px;top:0;width:4px;height:4px;opacity:0;pointer-events:none;';
    document.body.appendChild(copy);
    try {
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timed out loading the frame')), SCRAY_TINEYE_COPY_TIMEOUT_MS);
            const done = (fn) => (arg) => { clearTimeout(timer); fn(arg); };
            copy.addEventListener('error', done(() => reject(new Error(
                "the video's source doesn't allow a frame to be copied"))), { once: true });
            copy.addEventListener('loadedmetadata', () => {
                try { copy.pause(); } catch (e) {}
                const target = Math.min(at, Math.max(0, (copy.duration || at) - 0.05));
                if (target < 0.05) {
                    if (copy.readyState >= 2) done(resolve)();
                    else copy.addEventListener('loadeddata', done(resolve), { once: true });
                } else {
                    copy.addEventListener('seeked', done(resolve), { once: true });
                    copy.currentTime = target;
                }
            }, { once: true });
            copy.src = src;
            copy.load();
            // iOS won't fetch a hidden, never-played video; a muted inline play
            // is allowed and gets it going. Paused again as soon as it has size.
            const p = copy.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
        });
        // A frame that has only just seeked can still be undecoded for a tick.
        if (copy.readyState < 2) await new Promise(r => setTimeout(r, 250));
        if (!copy.videoWidth) throw new Error('the copy has no picture');
        try {
            return scrayFrameToDataUrl(copy, copy.videoWidth, copy.videoHeight);
        } catch (err) {
            if (err && err.name === 'SecurityError') {
                throw new Error("the video's source doesn't allow a frame to be copied");
            }
            throw err;
        }
    } finally {
        try { copy.pause(); copy.removeAttribute('src'); copy.load(); } catch (e) {}
        copy.remove();
    }
}

/** The frame on screen, as a JPEG data URL. */
async function scrayGrabVideoFrame() {
    const video = window.plyrPlayer?.media || document.querySelector('#inlineVideoContainer video');
    if (!video || !video.videoWidth || video.readyState < 2) throw new Error('nothing on screen to grab yet');
    try {
        return scrayFrameToDataUrl(video, video.videoWidth, video.videoHeight);
    } catch (err) {
        if (!err || err.name !== 'SecurityError') throw err;
        console.log('[tineye] playing video is cross-origin - grabbing from a CORS copy');
    }
    return scrayGrabFrameFromCopy(video);
}
window.scrayGrabVideoFrame = scrayGrabVideoFrame;

/** Same routing as the stash navigator's external links (file-operations.js). */
function scrayOpenExternalUrl(url) {
    if (window.SCRAY_IN_APP_BROWSER) {
        window.location.href = 'scraynative://newtab?url=' + encodeURIComponent(url);
        return;
    }
    if (window.ScrayBridge && window.ScrayBridge.openBrowser) {
        window.ScrayBridge.openBrowser(url).catch(err => console.error('[tineye] openBrowser failed:', err));
        return;
    }
    window.open(url, '_blank');
}

async function scrayTinEyeSearch() {
    if (window.scrayTinEyeBusy) return;
    window.scrayTinEyeBusy = true;
    const say = (msg) => { if (typeof showPlayerFeedback === 'function') showPlayerFeedback(msg, 'top-left'); };

    // A plain browser blocks a tab opened after the upload's await, so the tab
    // is opened NOW, inside the tap, and pointed at TinEye once the link exists.
    // Native and the in-app browser open through the bridge, which has no such
    // rule.
    let tab = null;
    const viaBridge = !!(window.SCRAY_IN_APP_BROWSER || (window.ScrayBridge && window.ScrayBridge.openBrowser));
    if (!viaBridge) {
        try {
            tab = window.open('', '_blank');
            if (tab && tab.document) {
                tab.document.title = 'TinEye';
                tab.document.body.style.cssText = 'font:16px -apple-system,Segoe UI,sans-serif;padding:24px;color:#444;';
                tab.document.body.textContent = 'Grabbing the frame and sending it to TinEye…';
            }
        } catch (e) { tab = null; }
    }

    // How long each of our steps takes (picker 14.9 / native 14.15), so a
    // slow search can be put down to the right step. In the console, and in
    // the "opened" message.
    const t0 = performance.now();
    let tGrab = 0, tUp = 0;
    try {
        say('🔍 TinEye: grabbing the frame…');
        const image = await scrayGrabVideoFrame();
        tGrab = performance.now() - t0;
        say('🔍 TinEye: uploading…');

        const api = new URL(window.SCRAY_SYNC.API_BASE);
        api.searchParams.set('action', 'tineye_frame_put');
        const res = await fetch(api.toString(), {
            method: 'POST',
            headers: { 'X-Scray-Key': window.SCRAY_SYNC.API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ image }),
            credentials: 'same-origin'
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || !json.ok) {
            throw new Error((json && json.error) || `upload failed (HTTP ${res.status})`);
        }
        tUp = performance.now() - t0 - tGrab;
        let search = json.search || ('https://tineye.com/search?url=' + encodeURIComponent(json.url));
        // For Native's TinEye results view (native 14.15): the frame, to show
        // at the top, and - from Picker in the in-app browser - a way back.
        // In the #fragment, which TinEye's redirect keeps and never sees.
        if (json.url) {
            search += '#scray-frame=' + encodeURIComponent(json.url) +
                      (window.SCRAY_IN_APP_BROWSER ? '&scray-from=picker' : '');
        }
        console.log('[tineye] frame', json.url, '->', search,
                    `grab ${(tGrab / 1000).toFixed(1)}s, upload ${(tUp / 1000).toFixed(1)}s`);
        if (tab && !tab.closed) tab.location.href = search;
        else scrayOpenExternalUrl(search);
        say(`🔍 TinEye: opened (frame ${(tGrab / 1000).toFixed(1)}s · upload ${(tUp / 1000).toFixed(1)}s)`);
    } catch (err) {
        console.error('[tineye] failed:', err);
        if (tab && !tab.closed) { try { tab.close(); } catch (e) {} }
        say('🔍 TinEye failed: ' + (err && err.message ? err.message : err));
    } finally {
        window.scrayTinEyeBusy = false;
    }
}
window.scrayTinEyeSearch = scrayTinEyeSearch;

function attachOverflowControls() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;

    // Straight after the volume control: Plyr's slider wrapper where there is
    // one (hidden on iOS, but still the last of the pair in the DOM), else mute.
    const afterVolume = () => {
        const vol = controls.querySelector(':scope > .plyr__volume');
        const mute = controls.querySelector(':scope > [data-plyr="mute"]');
        return vol || mute || null;
    };

    let more = controls.querySelector(':scope > .plyr-more');
    if (!more) {
        more = document.createElement('button');
        more.type = 'button';
        more.className = 'plyr__control plyr-more';
        more.textContent = '...';
        more.title = 'Player overflow';
        more.setAttribute('aria-label', 'Player overflow');
        more.onclick = (e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            if (typeof showContextMenu !== 'function') return;
            showContextMenu(scrayPlayerOverflowActions(), e);
            // Above the player in every mode - the plain menu sits at 10001,
            // under the docked MPB player and the fullscreen control bar.
            const menus = document.querySelectorAll('.context-menu');
            const menu = menus[menus.length - 1];
            if (menu) {
                menu.classList.add('plyr-more-menu');
                menu.style.zIndex = '2147483600';
            }
        };
    }

    const anchor = afterVolume();
    if (anchor) anchor.insertAdjacentElement('afterend', more);
    else controls.appendChild(more);
}

function attachManualRotateButton() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;
if (controls.querySelector('.plyr-manual-rotate')) return; // prevent duplicates

// Only add on touch devices (same detection as iOS fullscreen button)
const isTouchDevice = ('ontouchstart' in window) ||
                      (navigator.maxTouchPoints > 0) ||
                      (navigator.msMaxTouchPoints > 0);
const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
if (isDesktop) return;

const rotateBtn = document.createElement("button");
rotateBtn.className = "plyr__control plyr-manual-rotate";
rotateBtn.innerHTML = '↻';
rotateBtn.title = 'Rotate to landscape view';
rotateBtn.onclick = (e) => {
    toggleManualRotation();
    e.currentTarget.blur();
};

const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
if (fullscreenBtn) {
    controls.insertBefore(rotateBtn, fullscreenBtn);
} else {
    controls.appendChild(rotateBtn);
}

console.log('Manual rotate button attached');
}

// FLS-only companion to the ↻ button: rotates back out to MPFS.
// Hidden by CSS outside body.manual-rotate-landscape, and the ↻ button is
// hidden while it's showing - so the FLS controls row keeps the same button
// count either way.
function attachFlsToMpfsButton() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;
if (controls.querySelector('.plyr-fls-to-mpfs')) return; // prevent duplicates

// Same touch/desktop detection as the other custom control buttons.
const isTouchDevice = ('ontouchstart' in window) ||
                      (navigator.maxTouchPoints > 0) ||
                      (navigator.msMaxTouchPoints > 0);
const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
if (isDesktop) return;

const mpBtn = document.createElement("button");
mpBtn.className = "plyr__control plyr-fls-to-mpfs";
mpBtn.innerHTML = '↺';
mpBtn.title = 'Rotate back to portrait fullscreen';
mpBtn.onclick = (e) => {
    switchFlsToMpfs();
    e.currentTarget.blur();
};

// Sits immediately after the ↻ it replaces, so the row order is stable
// when the two swap visibility.
const rotateBtn = controls.querySelector('.plyr-manual-rotate');
const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
if (rotateBtn) {
    rotateBtn.insertAdjacentElement('afterend', mpBtn);
} else if (fullscreenBtn) {
    controls.insertBefore(mpBtn, fullscreenBtn);
} else {
    controls.appendChild(mpBtn);
}

console.log('FLS-to-MPFS button attached');
}

// SVG shackle paths for the padlock icon - swapped via the 'd' attribute.
const LOCK_SHACKLE_CLOSED = 'M7 11V7a5 5 0 0 1 10 0v4';
const LOCK_SHACKLE_OPEN = 'M17 11V7a5 5 0 0 0-9.9-1';

function updateScrollLockButtonDisplay() {
    const btn = document.querySelector('.plyr-scroll-lock');
    if (!btn) return;
    const shackle = btn.querySelector('.scroll-lock-shackle');
    const num = btn.querySelector('.scroll-lock-num');
    if (shackle) shackle.setAttribute('d', scrollLockActive ? LOCK_SHACKLE_CLOSED : LOCK_SHACKLE_OPEN);
    if (num) num.textContent = Math.round(manualRotationOffsetY);
    btn.classList.toggle('active', scrollLockActive);
    btn.title = scrollLockActive
        ? 'Locked - tap to unlock and allow repositioning'
        : 'Unlocked - drag the controls area to reposition, tap to lock';
}

function toggleScrollLock() {
    if (!manualRotationActive) {
        showPlayerFeedback('Enter rotated view first', 'top-left');
        return;
    }

    scrollLockActive = !scrollLockActive;
    showPlayerFeedback(scrollLockActive ? '🔒 Locked' : '🔓 Unlocked', 'top-left');

    try {
        localStorage.setItem(ROTATE_LOCK_KEY, scrollLockActive ? '1' : '0');
    } catch (e) {}

    updateScrollLockButtonDisplay();
}

function attachScrollLockButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-scroll-lock')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const lockBtn = document.createElement("button");
    lockBtn.className = "plyr__control plyr-scroll-lock";
    lockBtn.innerHTML = `
        <svg class="scroll-lock-svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path class="scroll-lock-shackle" d="${LOCK_SHACKLE_OPEN}"></path>
            <rect x="3" y="11" width="18" height="10" rx="2" ry="2" fill="currentColor" stroke="none"></rect>
        </svg>
        <span class="scroll-lock-num">0</span>
    `;

    // Single click listener - fires once per genuine tap on both touch
    // and mouse (the browser handles the synthesis correctly for plain
    // 'click'), avoiding the earlier double-fire bug from separately
    // tracking touchstart/touchend AND mousedown/mouseup.
    lockBtn.addEventListener('click', () => {
        toggleScrollLock();
        lockBtn.blur();
    });

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(lockBtn, fullscreenBtn);
    } else {
        controls.appendChild(lockBtn);
    }

    updateScrollLockButtonDisplay();
    console.log('Scroll lock button attached');
}

// =========================================
// QUICK-ACTION BUTTONS: Random video (X) and Play-through-history (H<)
// These simply trigger the same corner buttons' click handlers, so the
// underlying logic lives in one place (randomiser.js / history.js).
// =========================================
/** The player's X. Also what X in the VLC player does once that has closed (native 15.283). */
function scrayPlayerRandom() {
    // In forced (FLS) or genuine device landscape fullscreen, behave
    // like the weighted-random (Xn) button instead of the plain one.
    const isForcedLandscape = document.body.classList.contains('manual-rotate-landscape') ||
        document.body.classList.contains('landscape-fullscreen');
    const targetBtnId = isForcedLandscape ? 'playRandomWeightedBtn' : 'playRandomFilteredBtn';
    // Weighted-random sets its own label inside randomiser.js; the
    // plain random button doesn't, so set it here.
    if (!isForcedLandscape) {
        window.lastPlayLabel = 'Random';
    }
    document.getElementById(targetBtnId)?.click();
}

function attachRandomVideoButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-random-video')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-random-video";
    btn.textContent = 'X';
    btn.title = 'Play random filtered video';
    btn.onclick = (e) => {
        scrayPlayerRandom();
        e.currentTarget.blur();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log('Random video button attached');
}

// =========================================
// Xb - PLAY A RANDOM BOOKMARK
// =========================================
// Picks a random BOOKMARK, not a random video: one entry per marker, so a file
// with ten markers is ten times as likely to come up as a file with one. That's
// the same weighting bookmarks-page.js uses for its own X.
//
// The pool is the whole local mirror, EXCEPT on the bookmarks page: that page
// exposes window.scrayFilteredBookmarkEntries(), which hands back its currently
// filtered set when a note pill or the search box is armed, and null when
// neither is. So Xb there picks from what you are actually looking at.
//
// The main page's tag filters are deliberately NOT consulted - they choose a
// FILE, not a moment, and there is no bookmark filter there to respect.
const RANDOM_BOOKMARK_RECENT_MEMORY = 15; // how many picks back Xb won't repeat
let scrayRecentRandomBookmarks = [];

async function scrayPlayRandomBookmark() {
    if (!window.inlineVideoPlayer) return;

    // Bookmarks page with a filter armed: use exactly the set it is showing.
    // null means either that we are not on that page, or that nothing is
    // armed there - both fall through to the whole-mirror path below.
    let entries = null;
    if (typeof window.scrayFilteredBookmarkEntries === 'function') {
        try {
            entries = window.scrayFilteredBookmarkEntries();
        } catch (err) {
            console.warn('[Xb] bookmark filter hook failed, using the whole mirror:', err);
            entries = null;
        }
        if (entries && !entries.length) {
            showPlayerFeedback('No bookmarks match filter', 'top-left');
            return;
        }
    }

    // Everywhere else (native 15.17): the bookmarks in the list as it stands -
    // the files every filter and the search box leave, and of their
    // bookmarks only the ones that pass the note filter (picked notes,
    // excluded notes, keywords). With nothing armed that is every bookmark,
    // as before. A Bookmarks-view entry is already one bookmark.
    if (!entries && typeof window.scrayPlayPool === 'function') {
        let pool = [];
        try {
            pool = await window.scrayPlayPool();
        } catch (err) {
            console.warn('[Xb] could not read the list:', err);
            pool = null;
        }
        if (pool) {
            const noteOk = typeof window.scrayBookmarkPassesNoteFilter === 'function'
                ? window.scrayBookmarkPassesNoteFilter : () => true;
            entries = [];
            pool.forEach(video => {
                if (!video) return;
                if (video.__bmStartAt != null) {
                    entries.push({ video, time: video.__bmStartAt, note: (video.__bmNote || '').trim() });
                    return;
                }
                const bms = window.scrayVisibleBookmarks
                    ? window.scrayVisibleBookmarks(video)
                    : (Array.isArray(video.bookmarks) ? video.bookmarks : []);
                bms.forEach(bm => {
                    if (!bm || typeof bm.time !== 'number' || bm.time <= 0) return;
                    const note = (bm.note || '').trim();
                    if (!noteOk(note)) return;
                    entries.push({ video, time: bm.time, note });
                });
            });
            if (!entries.length) {
                showPlayerFeedback('No bookmarks in this list', 'top-left');
                return;
            }
        }
    }

    if (!entries) {
        if (typeof window.getAllVideos !== 'function') {
            showPlayerFeedback('Bookmarks unavailable', 'top-left');
            return;
        }

        let videos;
        try {
            videos = await window.getAllVideos();
        } catch (err) {
            console.warn('[Xb] could not read the local mirror:', err);
            showPlayerFeedback('Bookmarks unavailable', 'top-left');
            return;
        }

        entries = [];
        (videos || []).forEach(video => {
            // Blacklisted notes are not random-bookmark material either.
            const bms = window.scrayVisibleBookmarks
                ? window.scrayVisibleBookmarks(video)
                : (Array.isArray(video.bookmarks) ? video.bookmarks : []);
            if (!bms.length) return;
            bms.forEach(bm => {
                if (!bm || typeof bm.time !== 'number' || bm.time <= 0) return;
                entries.push({ video, time: bm.time, note: (bm.note || '').trim() });
            });
        });
    }

    if (!entries.length) {
        showPlayerFeedback('No bookmarks', 'top-left');
        return;
    }

    // Multi-state: one state's bookmarks, by the shares - and only those with its notes, if it has any.
    if (window.scrayMulti?.on()) {
        const noteOk = window.scrayBookmarkPassesNoteFilter || (() => true);
        entries = window.scrayMulti.deal(entries, l => l.filter(e => noteOk(e.note)), e => e.video);
        if (!entries.length) {
            showPlayerFeedback('No bookmarks in these states', 'top-left');
            return;
        }
    }

    // Keyed on video AND time, so two markers in one file stay distinct. Falls
    // back to the whole pool once everything has been seen, rather than
    // refusing to play anything.
    const keyOf = (e) => `${e.video.oneDriveId ?? e.video.idFromAPI ?? e.video.filename}@${e.time}`;
    const eligible = entries.filter(e => !scrayRecentRandomBookmarks.includes(keyOf(e)));
    const pool = eligible.length ? eligible : entries;

    const entry = pool[Math.floor(Math.random() * pool.length)];
    scrayRecentRandomBookmarks.unshift(keyOf(entry));
    if (scrayRecentRandomBookmarks.length > RANDOM_BOOKMARK_RECENT_MEMORY) {
        scrayRecentRandomBookmarks = scrayRecentRandomBookmarks.slice(0, RANDOM_BOOKMARK_RECENT_MEMORY);
    }

    // A shallow clone carrying __bmStartAt, exactly as bookmarks-page.js builds
    // its rows. playVideoInline reads __bmStartAt off the video itself, so the
    // file opens at the marker with no second seek path to keep in step.
    const clone = Object.assign({}, entry.video, {
        __bmStartAt: entry.time,
        __bmNote: entry.note
    });

    // Line the index up with the main list so > and < carry on from the right
    // place. Not found (the file may be off the current page) still plays - it
    // just means > starts from the top of the list.
    const mainList = (window.paginationState && window.paginationState.allVideos) || [];
    const idx = mainList.findIndex(v => v.oneDriveId === entry.video.oneDriveId);

    window.lastPlayLabel = 'Random bookmark';
    console.log(`[Xb] "${entry.note || 'no note'}" at ${entry.time.toFixed(1)}s in ${entry.video.filename}`);
    showPlayerFeedback('🔖 Random bookmark', 'top-left');
    window.inlineVideoPlayer.play(clone, 'main', idx >= 0 ? idx : 0);
}
window.scrayPlayRandomBookmark = scrayPlayRandomBookmark;

function attachRandomBookmarkButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-random-bookmark')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-random-bookmark";
    btn.textContent = 'Xb';
    btn.title = 'Play a random bookmark';
    btn.onclick = (e) => {
        // Not awaited - the await inside unwinds this handler before the Plyr
        // instance (and this very button) is torn down and rebuilt, which is
        // the clean stack a normal .click() gets.
        scrayPlayRandomBookmark().catch(err => console.warn('[Xb] failed:', err));
        e.currentTarget.blur();
    };

    // Inserted before the fullscreen control like every other quick action.
    // attachRandomVideoButton() runs first at all three call sites, so X
    // already holds the slot ahead of this one and Xb lands directly after it.
    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log('Random bookmark button attached');
}

function attachHistorySequenceButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-history-sequence')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-history-sequence";
    btn.textContent = 'H<';
    btn.title = 'Play through history';
    btn.onclick = (e) => {
        window.lastPlayLabel = 'Last Played';
        document.getElementById('playHistorySequenceBtn')?.click();
        e.currentTarget.blur();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log('History sequence button attached');
}

function attachPlayNextButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-play-next')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-play-next";
    btn.textContent = '>';
    btn.title = 'Play next in current list';
    btn.onclick = (e) => {
        window.lastPlayLabel = 'Next in List';
        if (typeof window.playNextInCurrentList === 'function') {
            window.playNextInCurrentList();
        }
        e.currentTarget.blur();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log('Play-next button attached');
}

// ⚙️ Approximate frame duration for frame-stepping (assumes ~30fps since
// actual per-video frame rate isn't tracked). Adjust if your source
// material commonly runs at a different frame rate.
const FRAME_STEP_DURATION = 1 / 30;

// ==========================================================
// Unified scrub seek engine  (window.scrayScrubSeek)
// ==========================================================
// Every drag-to-seek path used to call fastSeek() from inside a
// requestAnimationFrame throttle. Two problems with that:
//   1. fastSeek() snaps to the nearest KEYFRAME. On a long-GOP encode those
//      sit 5-10s apart, so the picture only changes when the finger crosses
//      one - which is why some videos scrub smoothly and others barely move.
//   2. rAF fires every ~16ms whether or not the previous seek finished. A
//      seek on a large or remote file takes far longer than that, so each
//      new seek ABORTS the one in flight before it ever paints. Dragging
//      fast therefore shows FEWER frames, not more.
// This engine issues ACCURATE seeks (exact frame, no keyframe snap) and only
// issues the next one once the previous has completed, so the element runs
// flat out at whatever rate it can actually sustain.
//
// ⚙️ Pause playback for the duration of a drag, resume on release. Seeking
// a PLAYING element is far slower on iOS - the pipeline has to re-prime and
// resume every time - so this is the single biggest responsiveness win, and
// is why jog-scrub (paused by definition) already feels frame-by-frame.
const SCRUB_PAUSE_WHILE_DRAGGING = true;
// ⚙️ If 'seeked' never arrives (stalled segment) unblock after this many ms
// so a drag can never freeze. Lower = re-issues sooner on a slow source.
const SCRUB_SEEK_TIMEOUT_MS = 250;
// ⚙️ Ignore requests closer than this to the last issued position - stops a
// stationary finger burning seeks on sub-frame jitter.
const SCRUB_MIN_DELTA_S = 0.015;

window.scrayScrubSeek = (function () {
    let target = null;        // latest requested position, not yet issued
    let lastRequested = null; // latest requested position, ever
    let lastIssued = null;
    let inFlight = false;
    let watchdog = null;
    let resumeOnEnd = false;
    let boundEl = null;
    // native 15.87: true between begin() and end(). While it is, the progress
    // bar is drawn from the finger, not from the media element.
    let sessionActive = false;

    // native 15.87: the bar's playhead only redrew on 'timeupdate', and a
    // paused element fires that when a seek FINISHES. On a phone file that
    // is a few ms; streamed from Hetzner every seek waits on the network
    // (slower still while the server is uploading), so the timestamp
    // followed the finger but the playhead trailed behind it. Paint the bar
    // straight from the requested position instead - the picture still
    // lands as fast as the source allows.
    const paintBar = (seconds) => {
        window.scrayScrubDisplayTime = seconds;
        try {
            if (typeof window.updatePermanentProgressBar === 'function') window.updatePermanentProgressBar();
            if (typeof window.updateBufferedProgress === 'function') window.updateBufferedProgress();
        } catch (e) {}
    };

    const media = () => (window.plyrPlayer && window.plyrPlayer.media) || null;

    const clearWatchdog = () => {
        if (watchdog) { clearTimeout(watchdog); watchdog = null; }
    };

    const onSettled = () => {
        clearWatchdog();
        inFlight = false;
        pump();
    };

    // Plyr rebuilds the media element on every source change, so rebind
    // rather than assuming the element we listened to is still the live one.
    const bind = (el) => {
        if (boundEl === el) return;
        if (boundEl) {
            boundEl.removeEventListener('seeked', onSettled);
            boundEl.removeEventListener('error', onSettled);
        }
        boundEl = el;
        if (boundEl) {
            boundEl.addEventListener('seeked', onSettled);
            boundEl.addEventListener('error', onSettled);
        }
    };

    function pump() {
        if (inFlight || target === null) return;
        const el = media();
        // readyState 0 = HAVE_NOTHING: writing currentTime there is what
        // stalls the iOS media pipeline.
        if (!el || el.readyState < 1) return;
        const next = target;
        target = null;
        if (lastIssued !== null && Math.abs(next - lastIssued) < SCRUB_MIN_DELTA_S) return;
        bind(el);
        inFlight = true;
        lastIssued = next;
        watchdog = setTimeout(onSettled, SCRUB_SEEK_TIMEOUT_MS);
        try {
            // Accurate seek, deliberately NOT fastSeek.
            el.currentTime = next;
        } catch (err) {
            onSettled();
        }
    }

    return {
        // Optional - request() works standalone. Call this when a drag is
        // CONFIRMED, not on touchstart, or a plain tap would pause the video.
        begin() {
            // Every scrub path in the app opens a session here - anywhere-drag,
            // FLS jog-scrub and the permanent progress bar alike - so this is
            // the one place that knows a scrub is in progress. The circle
            // buttons hide on it because SCRUB_PAUSE_WHILE_DRAGGING pauses the
            // video mid-drag, which would otherwise pop them up over the frame
            // you are trying to look at.
            document.body.classList.add('scray-scrubbing');
            // A start point still being applied (bookmark row, X^T random
            // time) gives way to the scrub (13.183). scrayApplyPendingStartAt
            // waits up to 20s for a seekable source and re-writes the seek up
            // to 10 times - a scrub in that window was either dragged back to
            // the start point or, if the source only became seekable after
            // it, thrown there on the next canplay. Clearing it makes the
            // running chain see itself superseded and stop.
            if (window.scrayPendingStartAt != null) {
                console.log('[scrub] cancelled the pending start point - the scrub wins');
                window.scrayPendingStartAt = null;
            }
            // Controls policy: no bar and no grid for a scrub.
            if (typeof window.scrayOnScrubBegin === 'function') window.scrayOnScrubBegin();
            target = null;
            lastRequested = null;
            lastIssued = null;
            inFlight = false;
            clearWatchdog();
            // Preserve a resume that is already owed. A second begin()
            // inside the same gesture would otherwise find the player paused
            // - by the FIRST begin() - and conclude nothing needs resuming.
            // Only carried over while the player is actually paused, so a
            // leaked flag can't resume something the user stopped by hand.
            resumeOnEnd = resumeOnEnd && !!(window.plyrPlayer && window.plyrPlayer.paused);
            sessionActive = true;
            if (!SCRUB_PAUSE_WHILE_DRAGGING) return;
            try {
                if (window.plyrPlayer && !window.plyrPlayer.paused) {
                    resumeOnEnd = true;
                    window.plyrPlayer.pause();
                }
            } catch (e) {}
        },
        request(seconds) {
            if (typeof seconds !== 'number' || !isFinite(seconds)) return;
            target = seconds;
            lastRequested = seconds;
            // Only inside a begin()/end() session - a bare request() (desktop
            // bar drag) has no end() to hand the bar back to the media.
            if (sessionActive) paintBar(seconds);
            pump();
        },
        // Safe to call twice, and safe to call without a matching begin().
        end(finalTime) {
            // Safe on an unmatched end() - removing a class that isn't there
            // is a no-op, and touchcancel routes here too.
            document.body.classList.remove('scray-scrubbing');
            clearWatchdog();
            inFlight = false;
            const landOn = (typeof finalTime === 'number' && isFinite(finalTime))
                ? finalTime
                : (target !== null ? target : lastRequested);
            target = null;
            lastIssued = null;
            lastRequested = null;
            // One last accurate seek so release always lands on the frame the
            // finger was on, even if the pump skipped the final request.
            try {
                const el = media();
                if (el && el.readyState > 0 && typeof landOn === 'number' && isFinite(landOn)) {
                    window.plyrPlayer.currentTime = landOn;
                }
            } catch (e) {}
            // Hand the bar back to the media element, drawn once at the
            // landing point so it doesn't wait on the final seek either.
            if (sessionActive) {
                sessionActive = false;
                if (typeof landOn === 'number' && isFinite(landOn)) paintBar(landOn);
            }
            window.scrayScrubDisplayTime = null;
            if (resumeOnEnd) {
                resumeOnEnd = false;
                try {
                    const resumed = window.plyrPlayer && window.plyrPlayer.play();
                    if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
                } catch (e) {}
            }
        }
    };
})();
// ⚙️ Hold longer than this (ms) and it switches from a single tap-step
// into continuous frame-by-frame "slow motion" stepping.
const FRAME_HOLD_DELAY_MS = 250;
// ⚙️ Time (ms) between steps while holding - lower = faster slow-mo.
const FRAME_HOLD_INTERVAL_MS = 90;
// ⚙️ Release then re-hold within this window to double the speed.
const FRAME_HOLD_SPEEDUP_WINDOW_MS = 500;
// ⚙️ Speed multiplier caps out here (1x -> 2x -> 4x -> 8x -> 16x -> 32x -> 64x -> 128x).
const FRAME_HOLD_MAX_MULTIPLIER = 128;
// ⚙️ Max gap (ms) between taps for them to count as a double-tap on the
// left-half frame-step zones (toggles play/pause instead of stepping).
const FRAME_STEP_ZONE_DOUBLE_TAP_MS = 300;

// Shared across every frame-step control (the two circle buttons AND the
// new column tap zones below): releasing a hold and starting a new one
// within FRAME_HOLD_SPEEDUP_WINDOW_MS doubles the stepping speed (capped
// at FRAME_HOLD_MAX_MULTIPLIER). Waiting longer resets it back to 1x.
const frameStepHoldSpeedState = { multiplier: 1, lastReleaseTime: 0 };

function stepFrame(direction, multiplier = 1) {
    if (!window.plyrPlayer) return;
    let duration = window.plyrPlayer.duration;
    if ((!duration || isNaN(duration) || duration <= 0) && window.currentPlayingVideo?.durationMs) {
        duration = window.currentPlayingVideo.durationMs / 1000;
    }
    if (!duration) return;

    if (!window.plyrPlayer.paused) {
        window.plyrPlayer.pause();
    }

    const newTime = Math.max(
        0,
        Math.min(duration, window.plyrPlayer.currentTime + (direction * FRAME_STEP_DURATION * multiplier))
    );
    window.plyrPlayer.currentTime = newTime;

    if (typeof showPlayerFeedback === 'function') {
        const speedSuffix = multiplier > 1 ? ` (${multiplier}x)` : '';
        const label = direction > 0 ? `+1 frame${speedSuffix}` : `-1 frame${speedSuffix}`;
        showPlayerFeedback(`${label} (${formatDuration(newTime * 1000)})`, direction > 0 ? 'top-right' : 'top-left');
    }
}

// Tap = single frame step. Hold past FRAME_HOLD_DELAY_MS = continuous
// frame-by-frame stepping (slow motion) until released. Uses touch
// events (not pointer events) and stopPropagation so this never bubbles
// up to the anywhere-scrubbing / double-tap-to-seek handlers attached
// higher up on the video wrapper. Shared by the frame-step circle
// buttons AND the column tap zones (single tap on the -3/+3 etc seek
// columns, only active while player controls are visible).
// The behavioural half of the pause-menu gate. CSS alone can't do this:
// .plyr-frame-step sets pointer-events:auto, and a child can always re-enable
// itself over a parent's pointer-events:none, so a hidden circle still takes
// taps. Rather than duplicating the visibility rules in JS - and having to
// keep two lists in step - this just asks the browser what the group's
// computed style actually is. Whatever CSS says is invisible is untappable.
function pauseMenuTappable(el) {
    const group = el && el.closest ? el.closest('.plyr-frame-step-group') : null;
    if (!group) return true;
    const cs = getComputedStyle(group);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return parseFloat(cs.opacity || '1') > 0.05;
}

function attachFrameStepHoldHandlers(el, direction) {
    let holdTimeout = null;
    let holdInterval = null;
    let isHolding = false;

    const clearTimers = () => {
        clearTimeout(holdTimeout);
        holdTimeout = null;
        if (holdInterval) {
            clearInterval(holdInterval);
            holdInterval = null;
        }
    };

    el.addEventListener('touchstart', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!pauseMenuTappable(el)) return;
        isHolding = false;
        holdTimeout = setTimeout(() => {
            isHolding = true;
            window.frameStepHolding = true;

            // Escalate speed if this hold started shortly after the last one ended
            const now = Date.now();
            if (now - frameStepHoldSpeedState.lastReleaseTime <= FRAME_HOLD_SPEEDUP_WINDOW_MS) {
                frameStepHoldSpeedState.multiplier = Math.min(FRAME_HOLD_MAX_MULTIPLIER, frameStepHoldSpeedState.multiplier * 2);
            } else {
                frameStepHoldSpeedState.multiplier = 1;
            }

            stepFrame(direction, frameStepHoldSpeedState.multiplier);
            holdInterval = setInterval(() => stepFrame(direction, frameStepHoldSpeedState.multiplier), FRAME_HOLD_INTERVAL_MS);
        }, FRAME_HOLD_DELAY_MS);
    }, { passive: false });

    el.addEventListener('touchend', (e) => {
        e.stopPropagation();
        e.preventDefault();
        // Checked again on release, not just on press: touchstart bails
        // before setting isHolding, so without this a tap on a hidden circle
        // would still fall through to the single-step branch below.
        if (!pauseMenuTappable(el)) { clearTimers(); return; }
        if (!isHolding) {
            stepFrame(direction);
        } else {
            frameStepHoldSpeedState.lastReleaseTime = Date.now();
        }
        window.frameStepHolding = false;
        clearTimers();
        isHolding = false;
    }, { passive: false });

    el.addEventListener('touchcancel', (e) => {
        e.stopPropagation();
        window.frameStepHolding = false;
        clearTimers();
        isHolding = false;
    }, { passive: false });

    // Belt-and-braces: swallow any synthetic click too
    el.addEventListener('click', (e) => e.stopPropagation());
}

// ⚙️ Variant of attachFrameStepHoldHandlers used only by the left-half tap
// zones below. Adds double-tap detection on top of the same tap/hold
// behaviour: a single tap still steps one frame (after a short delay, in
// case a second tap follows), but a second tap within
// FRAME_STEP_ZONE_DOUBLE_TAP_MS cancels that pending step and toggles
// play/pause instead - since this zone now occupies the screen area that
// used to be a plain double-tap-to-play/pause region.
function attachFrameStepZoneHandlers(el, direction, tapState) {
    let holdTimeout = null;
    let holdInterval = null;
    let isHolding = false;
    let hasMoved = false;
    let startX = 0, startY = 0;

    el.addEventListener('touchstart', (e) => {
        // ✅ Don't stopPropagation/preventDefault here - we don't yet know
        // if this is a tap, a hold, or a drag. Blocking here unconditionally
        // was what prevented anywhere-scrubbing from ever seeing a drag
        // that started on this zone. Let the event bubble to the wrapper's
        // scrub handlers too; we'll only intercept once we're sure this is
        // a genuine tap or a genuine long-press hold.
        isHolding = false;
        hasMoved = false;
        const touch = e.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;

        holdTimeout = setTimeout(() => {
            if (hasMoved) return; // turned into a drag - don't steal it for frame-stepping
            isHolding = true;
            window.frameStepHolding = true;

            // A hold cancels any pending single/double-tap decision
            clearTimeout(tapState.pendingTimeout);
            tapState.pendingTimeout = null;

            const now = Date.now();
            if (now - frameStepHoldSpeedState.lastReleaseTime <= FRAME_HOLD_SPEEDUP_WINDOW_MS) {
                frameStepHoldSpeedState.multiplier = Math.min(FRAME_HOLD_MAX_MULTIPLIER, frameStepHoldSpeedState.multiplier * 2);
            } else {
                frameStepHoldSpeedState.multiplier = 1;
            }
            stepFrame(direction, frameStepHoldSpeedState.multiplier);
            holdInterval = setInterval(() => stepFrame(direction, frameStepHoldSpeedState.multiplier), FRAME_HOLD_INTERVAL_MS);
        }, FRAME_HOLD_DELAY_MS);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
        if (isHolding) {
            // Genuine long-press frame-stepping in progress - block scroll/scrub
            e.preventDefault();
            e.stopPropagation();
            return;
        }

        const touch = e.touches[0];
        const deltaX = Math.abs(touch.clientX - startX);
        const deltaY = Math.abs(touch.clientY - startY);

        if (!hasMoved && (deltaX > 10 || deltaY > 10)) {
            // ✅ This is a drag, not a tap/hold - cancel our pending timers
            // and let anywhere-scrubbing handle it as a normal scrub.
            hasMoved = true;
            clearTimeout(holdTimeout);
            holdTimeout = null;
            clearTimeout(tapState.pendingTimeout);
            tapState.pendingTimeout = null;
        }
        // Don't preventDefault/stopPropagation - let scrub take over
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
        clearTimeout(holdTimeout);
        holdTimeout = null;

        if (isHolding) {
            e.stopPropagation();
            e.preventDefault();
            window.frameStepHolding = false;
            if (holdInterval) { clearInterval(holdInterval); holdInterval = null; }
            frameStepHoldSpeedState.lastReleaseTime = Date.now();
            isHolding = false;
            return;
        }

        if (hasMoved) {
            // ✅ Was a drag/scrub - don't intercept, let the wrapper's own
            // touchend (stopScrub) handle its cleanup normally
            hasMoved = false;
            return;
        }

        // Genuine stationary tap - handle frame-step / double-tap here
        e.stopPropagation();
        e.preventDefault();

        const now = Date.now();
        if (now - tapState.lastTapTime < FRAME_STEP_ZONE_DOUBLE_TAP_MS) {
            // ✅ Second tap within the window - cancel the pending
            // single-step from the first tap and toggle play/pause instead
            clearTimeout(tapState.pendingTimeout);
            tapState.pendingTimeout = null;
            tapState.lastTapTime = 0;
            if (window.plyrPlayer) {
                window.plyrPlayer.togglePlay();
                if (typeof showPlayerFeedback === 'function') {
                    showPlayerFeedback(window.plyrPlayer.paused ? '⏸ Paused' : '▶ Playing', 'top-left');
                }
            }
            return;
        }

        // Possible first tap of a double-tap - wait briefly before
        // committing to the single-step action
        tapState.lastTapTime = now;
        tapState.pendingTimeout = setTimeout(() => {
            stepFrame(direction);
            tapState.pendingTimeout = null;
        }, FRAME_STEP_ZONE_DOUBLE_TAP_MS);
    }, { passive: false });

    el.addEventListener('touchcancel', (e) => {
        clearTimeout(holdTimeout);
        holdTimeout = null;
        if (holdInterval) { clearInterval(holdInterval); holdInterval = null; }
        window.frameStepHolding = false;
        isHolding = false;
        hasMoved = false;
    }, { passive: false });

    el.addEventListener('click', (e) => e.stopPropagation());
}

// Jump to the next bookmark after the playhead. Top-level and exported on
// window on purpose: the FLS triple tap, the M> control button and anything
// added later all need it, and none of them share a scope. The epsilon stops
// a tap that lands exactly on a marker from re-selecting that same marker.
// No wrap-around: at the last bookmark it says so and stays put.
const NEXT_BOOKMARK_EPSILON_S = 0.35;

function scrayNextBookmark() {
    if (!window.plyrPlayer) return;
    const v = window.currentPlayingVideo;
    // Sort the bookmark OBJECTS, not a parallel array of times. The old
    // version threw the object away and handed flashBookmarkTooltip a bare
    // timestamp to look up again - a round trip that could fail, and did.
    // filter() returns a new array, so sorting here can't reorder
    // currentPlayingVideo.bookmarks underneath anyone else.
    const sorted = (window.scrayVisibleBookmarks
            ? window.scrayVisibleBookmarks(v)
            : (v && Array.isArray(v.bookmarks) ? v.bookmarks : []))
        .filter(b => b && typeof b.time === 'number')
        .sort((a, b) => a.time - b.time);

    if (!sorted.length) {
        showPlayerFeedback('No bookmarks', 'top-left');
        return;
    }

    const from = window.plyrPlayer.currentTime + NEXT_BOOKMARK_EPSILON_S;
    const nextBm = sorted.find(b => b.time > from);
    if (!nextBm) {
        showPlayerFeedback('Last bookmark', 'top-left');
        return;
    }

    window.plyrPlayer.currentTime = nextBm.time;
    flashBookmarkTooltip(nextBm);
}
window.scrayNextBookmark = scrayNextBookmark;

// ⚙️ How long the chip takes to fade once its time is up. Set as an inline
// transition on the rail, so this value and that transition are the same
// number by construction.
const NEXT_BOOKMARK_FADE_MS = 400;
// ⚙️ How long the bookmark's own tooltip stays up after a jump. 1000 proved
// hard to catch by eye - the marker-tap rail sits for RAIL_FADE_MS (5000) by
// comparison, which is why one felt present and the other did not.
const NEXT_BOOKMARK_TOOLTIP_MS = 2500;

// Reuses the marker rail so the chip looks and sits exactly like the one a
// marker tap produces - same styling, same FLS rotation handling, no second
// implementation to keep in step. The rail is identity-checked before being
// torn down, so a rail the user opened in the meantime survives.
// Takes the bookmark OBJECT, not a timestamp. It used to re-find the bookmark
// by `b.time === time` against currentPlayingVideo.bookmarks, and that lookup
// failed every time - the rail was never reached. The caller already holds the
// object, so there is nothing to look up.
function flashBookmarkTooltip(bm) {
    if (!bm || typeof bm.time !== 'number') {
        console.log('[bm-flash] called without a bookmark');
        return;
    }
    // Everything below goes through window on purpose. The rail and its
    // helpers are declared inside createPlayerElement; this function is not.
    // A bare identifier here resolves to nothing.
    if (typeof window.showBookmarkRail !== 'function') {
        console.log('[bm-flash] window.showBookmarkRail is ' + typeof window.showBookmarkRail);
        return;
    }
    const time = bm.time;
    const RAIL_ID = window.SCRAY_RAIL_ID;
    const showBookmarkRail = window.showBookmarkRail;
    const hideBookmarkRail = window.hideBookmarkRail;
    const scrayShowControlsNow = window.scrayShowControlsNow;

    // The rail is a child of .plyr__controls - that's what gives it FLS
    // rotation for free, but it also means the chip inherits the bar's idle
    // fade, and neither a triple tap nor M> wakes it. scrayShowControlsNow()
    // is the helper the video-load hold already uses for exactly this: it
    // strips .plyr--hide-controls from .plyr AND tells Plyr, where
    // toggleControls() alone leaves the class in place. Called BEFORE the
    // rail is built, so the bar is already up when the chip lands.
    if (typeof scrayShowControlsNow === 'function') scrayShowControlsNow();
    document.body.classList.add('scray-bookmark-flash');

    // Identical to a marker tap otherwise: same rail, same place above the
    // play button, differing only in showing the note without its timestamp.
    const rail = showBookmarkRail([{ bm }], () => hideBookmarkRail(), { noteOnly: true });
    if (!rail) {
        console.log('[bm-flash] showBookmarkRail returned null - no .plyr__controls found');
        document.body.classList.remove('scray-bookmark-flash');
        return;
    }
    console.log('[bm-flash] rail raised for', bm.note || formatDuration(time * 1000));

    // (13.180: the temporary [bm-flash] layout diagnostic that measured the
    // rail with getComputedStyle x4 on every M> press is gone.)

    // Something else can tear the rail down mid-flash: renderBookmarkMarkers()
    // opens with hideBookmarkRail(), and a background sync pull triggers it.
    // Reinstate rather than lose the flash, and log it - if that log fires,
    // the teardown is the real bug and belongs fixed at its source.
    let checks = 0;
    const guard = setInterval(() => {
        if (++checks > 4) { clearInterval(guard); return; }
        if (!document.getElementById(RAIL_ID)) {
            console.log('[bm-flash] rail removed by something else - reinstating');
            showBookmarkRail([{ bm }], () => hideBookmarkRail(), { noteOnly: true });
        }
    }, NEXT_BOOKMARK_TOOLTIP_MS / 5);

    setTimeout(() => {
        clearInterval(guard);

        // Same dismissal the marker-tap rail uses - fade, remove, then hand
        // the control bar back. Shared so the two paths can't drift apart.
        window.scrayDismissBookmarkRail?.();
    }, NEXT_BOOKMARK_TOOLTIP_MS);
}

// Score picker for the pause-menu circle. .score-context-menu has no FLS
// awareness of its own - it positions itself at raw event coordinates and
// never rotates - so it gets centred and counter-rotated here.
function scrayOpenScoreModal() {
    const v = window.currentPlayingVideo;
    if (!v || typeof window.showVideoScoringModal !== 'function') return;

    window.showVideoScoringModal(v, {
        clientX: window.innerWidth / 2,
        clientY: window.innerHeight / 2
    });

    const menu = document.querySelector('.score-context-menu');
    if (!menu) return;

    const place = () => {
        menu.style.top = '50%';
        menu.style.left = '50%';
        menu.style.transform = document.body.classList.contains('manual-rotate-landscape')
            ? 'translate(-50%, -50%) rotate(90deg)'
            : 'translate(-50%, -50%)';
    };
    place();
    // showVideoScoringModal nudges left/top in its own setTimeout(0) when the
    // menu overflows. Ours is queued after it, so ours wins.
    setTimeout(place, 0);
}
window.scrayOpenScoreModal = scrayOpenScoreModal;

function attachFrameStepButtons() {
    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const wrapper = document.querySelector('.plyr__video-wrapper');
    if (!wrapper) return;
    if (wrapper.querySelector('.plyr-frame-step-group')) return; // prevent duplicates

    // Generic tap handler for the four modal circles. Same stopPropagation
    // treatment the frame-step buttons get, so a tap on a circle never leaks
    // through to the double/triple-tap gesture layer underneath.
    function setupTapButton(btn, action) {
        btn.addEventListener('touchstart', (e) => {
            e.stopPropagation();
            e.preventDefault();
        }, { passive: false });

        btn.addEventListener('touchend', (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (!pauseMenuTappable(btn)) return;
            try { action(); } catch (err) { console.error('[pause-menu] action failed:', err); }
        }, { passive: false });

        btn.addEventListener('touchcancel', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => e.stopPropagation());
    }

    // ---- Bookmark circles: one tap acts, two taps seek (picker 15.95 / native 15.112) ----
    // BM and the FLS quick-note circles live where the double-tap seek zones
    // are. A circle used to take its touch outright, so with the circles up a
    // double tap landing on one opened the bookmarks or saved a quick note,
    // and the seek never happened. Now a bookmark circle waits out the
    // double-tap window before acting, and lets its touchend bubble to the
    // wrapper's handleDoubleTap - so a second tap within the window (on the
    // circle, or on the picture once the circle has gone see-through) is a
    // double tap: it seeks, and the circle does nothing. One tap on its own
    // still opens the bookmarks / saves the quick note, a moment later.
    // The touchstart is still stopped, so a drag that starts on a circle
    // doesn't scrub.
    // ⚙️ BM_TAP_WAIT_MS - a little past handleDoubleTap's 300 ms window.
    const BM_TAP_WAIT_MS = 340;
    function setupBmTapButton(btn, action) {
        let pend = null;
        btn.addEventListener('touchstart', (e) => {
            e.stopPropagation();
            e.preventDefault();
        }, { passive: false });
        btn.addEventListener('touchend', (e) => {
            e.preventDefault();          // no synthetic click; the touchend itself bubbles on purpose
            if (!pauseMenuTappable(btn)) { e.stopPropagation(); return; }
            if (pend) {
                // The second tap of a double: the wrapper seeks, the circle stands down.
                clearTimeout(pend);
                pend = null;
                return;
            }
            const at = Date.now();
            pend = setTimeout(() => {
                pend = null;
                // A double tap the wrapper handled since this tap (its second
                // tap may have gone to the picture, not to this circle).
                if ((window.scrayLastDoubleTapAt || 0) >= at) return;
                try { action(); } catch (err) { console.error('[pause-menu] action failed:', err); }
            }, BM_TAP_WAIT_MS);
        }, { passive: false });
        btn.addEventListener('touchcancel', (e) => { e.stopPropagation(); clearTimeout(pend); pend = null; });
        btn.addEventListener('click', (e) => e.stopPropagation());
    }

    const group = document.createElement('div');
    group.className = 'plyr-frame-step-group';

    // native 15.82: every circle lights up the instant it is touched, so a
    // tap that registered is visible before whatever it opens has drawn.
    // Capture phase on the group, because each button stops its own
    // touchstart from travelling. Held for a moment at least, so even a quick
    // tap shows; a hold (the -/+ jog) stays lit for as long as it is held.
    // ⚙️ PRESS_MIN_MS - how long a tap stays lit at the least.
    const PRESS_MIN_MS = 220;
    group.addEventListener('touchstart', (e) => {
        const b = e.target.closest ? e.target.closest('.plyr-frame-step') : null;
        if (!b || !pauseMenuTappable(b)) return;
        clearTimeout(b.__pressT);
        b.__pressAt = Date.now();
        b.classList.add('is-pressed');
    }, { capture: true, passive: true });
    const pressEnd = (e) => {
        const b = e.target.closest ? e.target.closest('.plyr-frame-step') : null;
        if (!b || !b.classList.contains('is-pressed')) return;
        clearTimeout(b.__pressT);
        const left = Math.max(0, PRESS_MIN_MS - (Date.now() - (b.__pressAt || 0)));
        b.__pressT = setTimeout(() => b.classList.remove('is-pressed'), left);
    };
    group.addEventListener('touchend', pressEnd, { capture: true, passive: true });
    group.addEventListener('touchcancel', pressEnd, { capture: true, passive: true });

    const makeCircle = (cls, label, glyph) => {
        const b = document.createElement('button');
        b.className = 'plyr-frame-step ' + cls;
        b.setAttribute('aria-label', label);
        b.textContent = glyph;
        return b;
    };

    // 1 - X^n, weighted random (13.132). This slot was F, the fullscreen
    // filter - which the pink search pill in the title bar now does at rest, so
    // the circle was a second way into a thing you can already see. It clicks
    // the real X^n rather than reaching for the play function, so whatever that
    // button does stays the one implementation.
    // ⚙️ Mode-dependent (13.133): X^n in MPFS, X^T in FLS. One slot, because
    // there is one circle group and both modes share it - scrayRandomCircleMode()
    // below relabels it on every body-class change. It clicks the real corner
    // button rather than reaching for the play function, so whatever that button
    // does stays the one implementation; a display:none button still fires its
    // handler on .click(), which is what makes that work while the row is hidden
    // in fullscreen.
    const filterBtn = makeCircle('plyr-frame-filter', 'Weighted random', 'Xn');
    setupTapButton(filterBtn, () => {
        const fls = document.body.classList.contains('manual-rotate-landscape');
        document.getElementById(fls ? 'playRandomTimeBtn' : 'playRandomWeightedBtn')?.click();
    });
    scrayRandomCircleMode();

    // 0 - S, the stash modal for the video on screen (picker 13.160 / native
    // 13.158), left of X^n / X^T. The same modal as the S button in the
    // now-playing strip, which is tucked behind "..." in both modes.
    // 🔀 / ▯▭ - MPFS only (style.css), where TT was: random or in order for the
    // swipes, and the orientation filter (native 15.213, TikTok mode folded into
    // MPFS - see scrayMpfsNav). Together in one box above the row's right-hand end.
    const mpfsToggles = document.createElement('div');
    mpfsToggles.className = 'plyr-frame-mpfs-toggles';
    const orderBtn = makeCircle('plyr-frame-order', 'Order', '🔀');
    setupTapButton(orderBtn, scrayToggleMpfsOrder);
    const orientBtn = makeCircle('plyr-frame-orient', 'Orientation', '▯▭');
    setupTapButton(orientBtn, scrayToggleMpfsOrient);
    mpfsToggles.appendChild(orientBtn);
    mpfsToggles.appendChild(orderBtn);

    const stashBtn = makeCircle('plyr-frame-stash', 'Stash', 'S');
    setupTapButton(stashBtn, () => {
        const v = window.currentPlayingVideo;
        if (!v || typeof window.showStashModal !== 'function') return;
        Promise.resolve(window.showStashModal(v))
            .catch(err => console.error('[pause-menu] stash modal failed:', err));
    });

    // 2 - history panel, opened over the fullscreen player
    const historyBtn = makeCircle('plyr-frame-history', 'History', 'H');
    setupTapButton(historyBtn, () => scrayOpenPanelOverFullscreen('history'));

    // 3 - basket panel, opened over the fullscreen player. Replaced the old
    // basket modal, which had its own copies of the history and basket views.
    const basketBtn = makeCircle('plyr-frame-basket', 'Basket', 'B');
    setupTapButton(basketBtn, () => scrayOpenPanelOverFullscreen('basket'));

    // 3 - bookmark modal (took over the old orange play/pause circle)
    const bookmarkBtn = makeCircle('plyr-frame-bookmark', 'Bookmarks', 'BM');
    setupBmTapButton(bookmarkBtn, () => {
        if (typeof window.showPlayerBookmarkModal === 'function') window.showPlayerBookmarkModal();
    });

    // 4 - score picker (was the FLS bottom-left triple tap)
    const scoreBtn = makeCircle('plyr-frame-score', 'Score', '★');
    setupTapButton(scoreBtn, () => {
        if (typeof window.scrayOpenScoreModal === 'function') window.scrayOpenScoreModal();
    });

    // 5 - rename modal (the FLS title bar used to open it too, until 13.62)
    const renameBtn = makeCircle('plyr-frame-rename', 'Rename', 'RN');
    setupTapButton(renameBtn, () => {
        const v = window.currentPlayingVideo;
        if (!v || typeof window.showRenameModal !== 'function') return;
        Promise.resolve(window.showRenameModal(v))
            .catch(err => console.error('[pause-menu] rename modal failed:', err));
    });

    // 6 / 7 - DEL and MP4 (picker 15.156 / native 15.224), where the - / + jog circles were.
    // Frame stepping is still there through the drag on the picture and the
    // left / right tap zones; attachFrameStepHoldHandlers is left in place,
    // unused, should the circles ever come back.
    // DEL opens the same Delete modal as the X in the "..." menu, for the video
    // on screen; its done message is a small toast now, not an alert.
    const deleteBtn = makeCircle('plyr-frame-delete', 'Delete', 'DEL');
    setupTapButton(deleteBtn, () => {
        const v = window.currentPlayingVideo;
        if (!v || typeof window.showDeleteModal !== 'function') return;
        Promise.resolve(window.showDeleteModal(v))
            .catch(err => console.error('[pause-menu] delete modal failed:', err));
    });

    // MP4 opens Convert to MP4 (scray-convert.js) for the video on screen, set to
    // 100% quality and delete the original. A file that isn't on the Hetzner box
    // gets the modal's own explanation of why it can't be converted.
    const mp4Btn = makeCircle('plyr-frame-mp4', 'Convert to MP4', 'MP4');
    setupTapButton(mp4Btn, () => {
        const v = window.currentPlayingVideo;
        if (!v || !window.scrayConvert) return;
        Promise.resolve(window.scrayConvert.forApp(v))
            .catch(err => console.error('[pause-menu] convert modal failed:', err));
    });

    // ⚙️ All eight again (13.132). 13.129 dropped F, H and B because the fused
    // anchor row carried them in fullscreen - and 13.132 takes that row OUT of
    // fullscreen entirely, so the circles are the only way to reach them again.
    // The first slot is X^n now rather than F; see makeCircle above.
    // (Leaving them built-but-detached in 13.129 is what made this an
    // appendChild rather than an archaeology exercise.)
    group.appendChild(mpfsToggles);
    group.appendChild(stashBtn);
    group.appendChild(filterBtn);
    group.appendChild(historyBtn);
    group.appendChild(basketBtn);
    group.appendChild(bookmarkBtn);
    group.appendChild(scoreBtn);
    group.appendChild(renameBtn);
    group.appendChild(deleteBtn);
    group.appendChild(mp4Btn);
    // ---- FLS bookmark cluster (native 15.81) ----------------------------------
    // In FLS the BM circle leaves the row and sits on its own, level with the
    // COL button (where native's orange anchor-row guide used to run), with
    // three quick-note circles stacked above it. style.css shows the cluster
    // in FLS only and hides the row's own BM there; outside FLS nothing
    // changes. It is a child of the group, so it keeps every rule the circles
    // have - the controls fade, the scrub gate, pauseMenuTappable().
    const bmCluster = document.createElement('div');
    bmCluster.className = 'plyr-frame-bm-cluster';
    const flsBmBtn = makeCircle('plyr-frame-bookmark plyr-frame-bm-fls', 'Bookmarks', 'BM');
    setupBmTapButton(flsBmBtn, () => {
        if (typeof window.showPlayerBookmarkModal === 'function') window.showPlayerBookmarkModal();
    });
    bmCluster.appendChild(flsBmBtn);
    // Slot 0 sits directly above BM, slot 2 furthest from it. Labels and notes
    // come from Settings (scrayQuickBmNotes) - read at tap time, so a change
    // there applies without rebuilding anything.
    [0, 1, 2].forEach(slot => {
        const q = makeCircle('plyr-frame-quick-bm', 'Quick bookmark', '');
        q.dataset.slot = String(slot);
        setupBmTapButton(q, () => scrayQuickBookmark(scrayQuickBmNotes()[slot]));
        bmCluster.appendChild(q);
    });
    group.appendChild(bmCluster);

    wrapper.appendChild(group);
    scrayPaintMpfsToggles();
    scrayRelabelQuickBm();
    scrayPlaceBmCluster();

    // Dimension lines marking out which slice of the picture does what on a
    // double tap. Purely decorative - pointer-events:none in CSS.
    //
    // BOTH zone maps are built into the DOM and CSS shows whichever matches
    // the current mode. The alternative - rebuilding on every mode change -
    // means finding a hook for each transition and getting the teardown
    // right; two static sets and a class selector cost nothing by comparison.
    //
    // These percentages MUST stay in step with handleDoubleTap:
    //   FLS  (landscape branch): middle third play/pause, right third splits
    //        into a minus sixth and a plus sixth.
    //   MPFS (portrait branch):  quarters - fullscreen, play/pause, minus,
    //        plus.
    //   MPB  (portrait branch too): the MPFS set, full height, plus one
    //        extra rule halving Q1 - MPFS above it, FLS below. Its tier
    //        lines are moved by scrayPlaceMpbTapTiers - see there.
    // Change one, change the other.
    if (!wrapper.querySelector('.fls-tap-guides')) {
        const guides = document.createElement('div');
        guides.className = 'fls-tap-guides';

        const addSegments = (cls, spec) => spec.forEach(([left, width]) => {
            const seg = document.createElement('div');
            seg.className = cls;
            seg.style.left = left;
            seg.style.width = width;
            guides.appendChild(seg);
        });

        // FLS: the left third's halves - MPFS above, next bookmark below
        // (picker 13.161 / native 13.159; swapped in picker 13.191 / native 13.192).
        const flsSplit = document.createElement('div');
        flsSplit.className = 'fls-tap-split';
        guides.appendChild(flsSplit);

        // FLS: play/pause third, then the minus and plus sixths.
        addSegments('fls-tap-guide', [
            ['33.333%', '33.333%'],
            ['66.667%', '16.667%'],
            ['83.333%', '16.667%']
        ]);

        // MPFS: four quarters. Q1 is included even though it is an action
        // rather than a seek - the boundary is worth seeing, since Q1 toggles
        // fullscreen and is the one zone that changes mode on a mis-tap.
        addSegments('mpfs-tap-guide', [
            ['0%', '25%'],
            ['25%', '25%'],
            ['50%', '25%'],
            ['75%', '25%']
        ]);

        // Horizontal rules marking the 30s / 10s / 3s tiers. They sit at
        // exactly 1/3 and 2/3 of the FULL picture height because that is what
        // handleDoubleTap's vFrac divides in both branches - which is why
        // .fls-tap-guides spans the whole wrapper rather than just the strip
        // under the clock. The two classes differ only in where they start:
        // the seek zone is the right third in FLS, the right half in MPFS.
        ['33.333%', '66.667%'].forEach((top, i) => {
            ['fls-tap-tier', 'mpfs-tap-tier'].forEach(cls => {
                const tier = document.createElement('div');
                // upper/lower: MPB's CSS moves each one on its own.
                tier.className = cls + (i === 0 ? ' scray-tap-tier-upper' : ' scray-tap-tier-lower');
                tier.style.top = top;
                guides.appendChild(tier);
            });
        });

        // MPB only: the rule splitting Q1 into MPFS (above) and FLS (below).
        // Placed in px by scrayPlaceMpbTapTiers for the same reason the tier
        // lines are - MPB's zones divide .plyr, the guides live in the
        // picture's wrapper, and the two differ by the progress bar.
        const q1Split = document.createElement('div');
        q1Split.className = 'mpb-q1-split';
        guides.appendChild(q1Split);

        wrapper.appendChild(guides);
    }

    // The group is a pause menu now, so it needs the paused state to be
    // correct the moment it is built - not only on the next play/pause event.
    if (typeof window.scraySyncPausedClass === 'function') window.scraySyncPausedClass();

    console.log('Frame-step buttons attached');
}

// ⚙️ Single-tap zones over the LEFT half of the player (moved off the
// right half, which conflicted with the -3/+3/-10/+10/-30/+30 seek
// quadrants there). While player controls are visible: a single tap in
// the first quarter (0-25%) behaves like the previous-frame button (tap
// = single step, hold = continuous slow motion); the next quarter
// (25-50%) behaves like the next-frame button. A double-tap anywhere in
// either quarter toggles play/pause instead of stepping - this replaces
// the plain double-tap-to-play/pause gesture that used to live across
// the whole left half. While controls are hidden, taps here do nothing
// themselves - CSS gives the zones pointer-events:none in that state, so
// the tap falls through and just reveals the controls as normal, giving
// "one tap shows controls, another tap frame-steps".
function attachColumnFrameStepZones() {
    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const wrapper = document.querySelector('.plyr__video-wrapper');
    if (!wrapper) return;
    if (wrapper.querySelector('.frame-step-tap-zone-left')) return; // prevent duplicates

    // Shared across both quarters so a double-tap spanning either one
    // (or both) still counts as one double-tap for the play/pause toggle
    const tapState = { lastTapTime: 0, pendingTimeout: null };

    const leftZone = document.createElement('div');
    leftZone.className = 'frame-step-tap-zone frame-step-tap-zone-left';
    attachFrameStepZoneHandlers(leftZone, -1, tapState);

    const rightZone = document.createElement('div');
    rightZone.className = 'frame-step-tap-zone frame-step-tap-zone-right';
    attachFrameStepZoneHandlers(rightZone, 1, tapState);

    wrapper.appendChild(leftZone);
    wrapper.appendChild(rightZone);

    console.log('Column frame-step tap zones attached (left half)');
}

// The FLS basket modal (showPlayerBasketModal) and its download helper are
// gone: the pause menu's H and B circles open the real history and basket
// panels over the player instead - see scrayOpenPanelOverFullscreen.

/**
 * Keeps playback paused for as long as the bookmark modal is on screen.
 *
 * Pausing once on open wasn't enough - Plyr, the jog-scrub resume, and a tap
 * leaking through the overlay can all restart playback behind the modal.
 * This pauses every <video>/<audio> on the page (which covers PIP, the
 * mini-player and iOS native fullscreen, since they all share the same media
 * element) and re-pauses on any play event until the overlay is gone.
 */
function holdPausedWhileBookmarkModalOpen(overlay) {
    const pauseEverything = () => {
        try {
            if (window.plyrPlayer && !window.plyrPlayer.paused) window.plyrPlayer.pause();
        } catch (e) {}
        document.querySelectorAll('video, audio').forEach(m => {
            try { if (!m.paused) m.pause(); } catch (e) {}
        });
    };

    pauseEverything();

    // 'play' does not bubble, but non-bubbling events still travel through
    // the capture phase - hence the `true`. Listening on the media element
    // directly would miss Plyr rebuilding it mid-modal.
    // Was keyed off the old modal's id. The overlay is passed in anyway, so
    // ask it directly and the helper works for any modal.
    const onPlay = () => {
        if (overlay.isConnected) pauseEverything();
    };
    document.addEventListener('play', onPlay, true);

    const stop = () => {
        document.removeEventListener('play', onPlay, true);
        observer.disconnect();
    };
    // The modal is removed from three separate places (Save, Close, backdrop
    // click), so watch for its removal rather than patching all three.
    const observer = new MutationObserver(() => {
        if (!overlay.isConnected) stop();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // Belt and braces - a missed callback would otherwise leave the listener
    // attached, silently re-pausing for the rest of the session.
    setTimeout(() => { if (!overlay.isConnected) stop(); }, 60000);
}

window.holdPausedWhileBookmarkModalOpen = holdPausedWhileBookmarkModalOpen;

/**
 * There is one bookmark modal now, in file-operations.js. This is kept only
 * so the existing entry points - the BM player control and the FLS
 * triple-tap middle zone - don't each have to change. `true` focuses the
 * note field, the same thing the now-playing BM button asks for.
 */
function showPlayerBookmarkModal() {
    const video = window.currentPlayingVideo;
    if (!video || !window.plyrPlayer) return;
    if (typeof window.showBookmarksModal === 'function') {
        window.showBookmarksModal(video, true);
    }
}
window.showPlayerBookmarkModal = showPlayerBookmarkModal;

// =========================================
// QUICK BOOKMARKS + ADJUST (native 15.81)
// =========================================
// The three circles above BM in FLS save a bookmark with a fixed note at the
// playhead in one tap. Notes are set in Settings; blank falls back to these.
var SCRAY_QUICK_BM_DEFAULTS = ['kiss', 'ts', 'mish'];
var SCRAY_QUICK_BM_KEY = 'scray.quickBmNotes';

function scrayQuickBmNotes() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SCRAY_QUICK_BM_KEY) || 'null'); } catch (e) {}
    return SCRAY_QUICK_BM_DEFAULTS.map((d, i) => {
        const v = Array.isArray(saved) ? String(saved[i] ?? '').trim() : '';
        return v || d;
    });
}
window.scrayQuickBmNotes = scrayQuickBmNotes;
window.scrayQuickBmDefaults = () => SCRAY_QUICK_BM_DEFAULTS.slice();

function scraySetQuickBmNotes(list) {
    const clean = [0, 1, 2].map(i => String((list || [])[i] ?? '').trim());
    try { localStorage.setItem(SCRAY_QUICK_BM_KEY, JSON.stringify(clean)); } catch (e) {}
    scrayRelabelQuickBm();
}
window.scraySetQuickBmNotes = scraySetQuickBmNotes;

function scrayRelabelQuickBm() {
    const notes = scrayQuickBmNotes();
    document.querySelectorAll('.plyr-frame-quick-bm').forEach(b => {
        const note = notes[Number(b.dataset.slot) || 0];
        b.textContent = note;
        b.setAttribute('aria-label', `Bookmark: ${note}`);
    });
}
window.scrayRelabelQuickBm = scrayRelabelQuickBm;

// var / function, not const: attachFrameStepButtons can run before this part
// of the file has, and a const read that early throws.
function scrayEscHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Saves { time: playhead, note } straight away; the confirmation has Adjust and Undo. */
async function scrayQuickBookmark(note) {
    const v = window.currentPlayingVideo;
    const p = window.plyrPlayer;
    note = String(note || '').trim();
    if (!v || !p || !note || typeof window.saveBookmarks !== 'function') return;
    const t = p.currentTime;
    if (typeof t !== 'number' || isNaN(t)) return;
    const ms = Math.round(t * 1000);
    const list = Array.isArray(v.bookmarks) ? v.bookmarks : [];
    // The server keys bookmarks by time, so two at the same millisecond would
    // become one - refuse, as the rail's Adjust does.
    if (list.some(b => Math.round(b.time * 1000) === ms)) {
        showPlayerFeedback(`A bookmark is already at ${formatDuration(ms)}`, 'top-left');
        return;
    }
    const before = list.map(b => ({ ...b }));
    const bm = { time: ms / 1000, note };
    // native 15.82: "Bookmarking..." straight away, where the confirmation will be.
    const pend = window.scrayUndoToast?.pending?.(`\ud83d\udd16 Bookmarking ${scrayEscHtml(note)}...`);
    v.bookmarks = before.map(b => ({ ...b })).concat([bm]).sort((a, b) => a.time - b.time);
    try {
        // A detached tooltip soaks up saveBookmarks' own messages - the undo
        // toast below reports instead (same as the modal and the rail).
        await window.saveBookmarks(v, document.createElement('div'));
    } catch (err) {
        console.error('[quick-bm] save failed:', err);
        if (pend && pend.isConnected) {
            delete pend.dataset.pending;
            pend.textContent = '\u274c Save failed';
            pend.style.background = '#dc3545';
            setTimeout(() => pend.remove(), 2500);
        } else {
            window.showBookmarkConfirmation?.('\u274c Save failed', '#dc3545');
        }
        return;
    }
    const html = `\u2705 ${scrayEscHtml(note)} saved at ${formatDuration(ms)}`;
    if (typeof window.scrayUndoToast === 'function') {
        window.scrayUndoToast({
            html,
            className: 'bookmark-confirmation-tooltip',
            ms: 3900,
            // picker 15.96 / native 15.113: Adjust opens by itself below.
            extraActions: [],
            onUndo: async () => {
                v.bookmarks = before.map(b => ({ ...b }));
                await window.saveBookmarks(v, document.createElement('div'));
            },
        });
    } else {
        window.showBookmarkConfirmation?.(html);
    }
    // Straight into Adjust (picker 15.96 / native 15.113), as the BM modal's save does.
    scrayAdjustBookmark(bm, { auto: true });
}
window.scrayQuickBookmark = scrayQuickBookmark;

/**
 * Adjust on a save confirmation: pause, then open that bookmark on the rail
 * in its edit view - the same one the note's pencil opens - so you scrub to
 * the right spot and tap "Adjust -> time" to confirm the move.
 */
// opts.auto (picker 15.95 / native 15.112): straight after a save - the BM
// modal's, or a quick circle's (15.96 / 15.113) - without a tap on Adjust. The
// bookmark is already saved where it was; the rail is up to move it. Play
// (the button, or the double tap) confirms it at the playhead: moved there if
// you scrubbed, kept if you didn't. "Adjust -> time" does the same by hand.
// The rail's X cancels the bookmark - deletes it, with Undo.
function scrayAdjustBookmark(bm, opts) {
    const p = window.plyrPlayer;
    if (!p || !bm) return;
    const auto = !!(opts && opts.auto);
    try { p.pause(); } catch (e) {}
    const open = () => typeof window.scrayEditBookmarkOnRail === 'function'
        && window.scrayEditBookmarkOnRail(bm.time, bm.note, { auto });
    let ok = open();
    if (!ok) {
        // Markers not drawn for it yet - draw them and try once more.
        if (typeof window.renderBookmarkMarkers === 'function') window.renderBookmarkMarkers();
        ok = open();
    }
    if (!ok) { if (!auto) showPlayerFeedback('Bookmark not found', 'top-left'); return; }
    if (!auto) return;
    showPlayerFeedback(`Saved at ${formatDuration(bm.time * 1000)} \u00b7 scrub, then play to move it \u00b7 \u2715 cancels it`, 'top-left');
    // Play resumes: confirmed where the playhead is - moved if it was scrubbed,
    // kept if not - and the rail goes.
    const media = p.media || p.elements?.container?.querySelector('video');
    const onPlay = () => {
        const rail = document.getElementById(window.SCRAY_RAIL_ID || 'bookmarkTooltipRail');
        if (rail && rail.dataset.editing === '1' && rail.dataset.autoAdjust === '1'
            && typeof window.scrayRailConfirmAtPlayhead === 'function') {
            window.scrayRailConfirmAtPlayhead();
        }
    };
    if (media) media.addEventListener('play', onPlay, { once: true });
    else p.once?.('play', onPlay);
}
window.scrayAdjustBookmark = scrayAdjustBookmark;

/**
 * Seat the FLS bookmark cluster level with the COL button, measured rather
 * than guessed. FLS is rotate(90deg), so the cluster's FLS left/right runs
 * down/up the physical screen one px for one px: moving it by the screen-y
 * gap between BM's centre and the dock's centre lands it on the dock's line.
 * Runs on layout moments only (FLS layout, resize, controls shown) - never in
 * a loop. No dock box (not FLS, peeking) leaves it where it last was.
 */
// ⚙️ How far BELOW COL's line the cluster sits, in screen px (picker 15.107 /
// native 15.128): level with COL it crowded the 🔍 beside it. Positive is down.
const SCRAY_BM_CLUSTER_DROP_PX = 14;
function scrayPlaceBmCluster() {
    if (!document.body.classList.contains('manual-rotate-landscape')) return;
    const cluster = document.querySelector('.plyr-frame-bm-cluster');
    const bm = cluster && cluster.querySelector('.plyr-frame-bm-fls');
    const dock = document.getElementById('scrayDisguiseDock');
    if (!bm || !dock) return;
    const a = dock.getBoundingClientRect();
    const b = bm.getBoundingClientRect();
    if (!a.height || !b.height) return;
    const gap = (a.top + a.height / 2 + SCRAY_BM_CLUSTER_DROP_PX) - (b.top + b.height / 2);
    if (Math.abs(gap) < 1) return;
    const cur = parseFloat(cluster.dataset.shiftPx || '16');
    const next = Math.round(cur + gap);
    cluster.dataset.shiftPx = String(next);
    cluster.style.left = `calc(100% + ${next}px)`;
}
window.scrayPlaceBmCluster = scrayPlaceBmCluster;

// =========================================
// FLS PRESS FEEDBACK (native 15.85)
// =========================================
// Every button in FLS lights up the instant it is touched - the rail's chips,
// Adjust / Delete / Yes / No / X, the confirmation's Adjust / Undo, the control
// row - so a tap that registered shows before whatever it does has finished.
// Capture phase on document, so it hears the touch before any button's own
// stopPropagation. The circles have their own (attachFrameStepButtons).
// ⚙️ SCRAY_PRESS_MIN_MS - how long a tap stays lit at the least.
(function () {
    var SCRAY_PRESS_MIN_MS = 220;
    var SEL = 'button, .plyr__control, [role="button"]';
    var target = function (e) {
        if (!document.body.classList.contains('manual-rotate-landscape')) return null;
        var b = e.target && e.target.closest ? e.target.closest(SEL) : null;
        if (!b || b.closest('.plyr-frame-step-group')) return null;
        var host = typeof getManualRotationFullscreenElement === 'function' ? getManualRotationFullscreenElement() : null;
        return host && host.contains(b) ? b : null;
    };
    document.addEventListener('touchstart', function (e) {
        var b = target(e);
        if (!b) return;
        clearTimeout(b.__scrayPressT);
        b.__scrayPressAt = Date.now();
        b.classList.add('scray-pressed');
    }, { capture: true, passive: true });
    var end = function (e) {
        var b = e.target && e.target.closest ? e.target.closest(SEL) : null;
        if (!b || !b.classList.contains('scray-pressed')) return;
        clearTimeout(b.__scrayPressT);
        var left = Math.max(0, SCRAY_PRESS_MIN_MS - (Date.now() - (b.__scrayPressAt || 0)));
        b.__scrayPressT = setTimeout(function () { b.classList.remove('scray-pressed'); }, left);
    };
    document.addEventListener('touchend', end, { capture: true, passive: true });
    document.addEventListener('touchcancel', end, { capture: true, passive: true });
})();
window.addEventListener('resize', () => setTimeout(scrayPlaceBmCluster, 400));

/**
* Rotated confirmation tooltip shown on top of the video, matching the
* forced-landscape orientation. Mirrors showBookmarkConfirmation's API
* (message, bgColor, persist) so it can be updated/closed the same way.
*/
function showRotatedPlayerConfirmation(message, bgColor = '#28a745', persist = false) {
    //  Append into the same rotated fullscreen container the UK clock
    // lives in, so it rotates identically and naturally lines up at the
    // clock's height - no manual rotation math needed here.
    const container = typeof getManualRotationFullscreenElement === 'function'
        ? getManualRotationFullscreenElement()
        : null;
    const parent = container || document.body;

    const tooltip = document.createElement('div');
    tooltip.className = 'rotated-player-confirmation-tooltip';
    tooltip.innerHTML = message;
    tooltip.style.background = bgColor;
    tooltip.style.position = 'absolute';
    tooltip.style.top = '12px'; // ⚙️ matches clock's top offset
    tooltip.style.left = '50%';
    tooltip.style.transform = 'translateX(-50%)';
    tooltip.style.zIndex = '99999';
    tooltip.style.color = '#fff';
    tooltip.style.padding = '3px 8px';
    tooltip.style.borderRadius = '4px';
    tooltip.style.fontSize = '0.55rem';
    tooltip.style.fontWeight = 'bold';
    tooltip.style.pointerEvents = 'none';
    tooltip.style.whiteSpace = 'nowrap';
    tooltip.style.opacity = '0';
    tooltip.style.transition = 'opacity 0.3s ease';

    parent.appendChild(tooltip);
    setTimeout(() => { tooltip.style.opacity = '0.85'; }, 10);

    if (!persist) {
        setTimeout(() => {
            tooltip.style.opacity = '0';
            setTimeout(() => tooltip.remove(), 300);
        }, 2600);   // doubled (picker 14.14 / native 14.22)
    }

    return tooltip;
}

function updateRotatedPlayerConfirmation(tooltip, message, bgColor) {
    if (!tooltip) return;
    tooltip.innerHTML = message;
    tooltip.style.background = bgColor;
}

function closeRotatedPlayerConfirmation(tooltip, delay = 2600) {
    if (!tooltip) return;
    setTimeout(() => {
        tooltip.style.opacity = '0';
        setTimeout(() => tooltip.remove(), 300);
    }, delay);
}

function updateRotatedPlayerConfirmationOpacity(tooltip) {
    if (!tooltip) return;
    tooltip.style.opacity = '0.85';
}

function attachBookmarkQuickButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-bookmark-quick')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-bookmark-quick";
    btn.textContent = 'BM';
    btn.title = 'Add bookmark at current time';
    btn.onclick = (e) => {
        showPlayerBookmarkModal();
        e.currentTarget.blur();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log(' Bookmark quick-add button attached');
}

// VLC (native 15.245): the current video in the VLC player. In every mode by
// default; Settings > Player controls can move or hide it.
function attachVlcButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-vlc-quick')) return; // prevent duplicates
    if (!window.ScrayBridge || typeof window.ScrayBridge.vlcPlay !== 'function') return;

    const btn = document.createElement("button");
    btn.type = 'button';
    btn.className = "plyr__control plyr-vlc-quick";
    btn.textContent = 'VLC';
    btn.title = 'Play in the VLC player';
    btn.onclick = (e) => {
        e.currentTarget.blur();
        window.scrayOpenCurrentInVlc();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }
}

function attachBasketQuickButton() {
    const controls = document.querySelector('.plyr__controls');
    if (!controls) return;
    if (controls.querySelector('.plyr-basket-quick')) return; // prevent duplicates

    const isTouchDevice = ('ontouchstart' in window) ||
                          (navigator.maxTouchPoints > 0) ||
                          (navigator.msMaxTouchPoints > 0);
    const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600 && !isTouchDevice;
    if (isDesktop) return;

    const btn = document.createElement("button");
    btn.className = "plyr__control plyr-basket-quick";
    // The basket moved to its own pause-menu circle, so this slot is free.
    // Class name left alone deliberately: it is load-bearing across about
    // eight selectors in style.css (sizing, FLS visibility, row ordering),
    // and renaming it buys nothing behavioural.
    btn.textContent = 'M>';
    btn.title = 'Jump to next bookmark';
    btn.onclick = (e) => {
        window.scrayNextBookmark?.();
        e.currentTarget.blur();
    };

    const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
    if (fullscreenBtn) {
        controls.insertBefore(btn, fullscreenBtn);
    } else {
        controls.appendChild(btn);
    }

    console.log('Basket quick-view button attached');
}

function activateManualRotation() {
manualRotationActive = true;
console.log('[rotate] manualRotationActive now =', manualRotationActive);

// Small delay lets any in-progress fullscreen transition settle first
setTimeout(() => {
    // Re-applies using manualRotationOffsetY, which is our own saved
    // value - this restores the exact same position every time.
    applyManualRotationStyles();
    updateScrollLockButtonDisplay();
}, 50);
window.addEventListener('resize', manualRotationResizeHandler);

document.body.classList.add('manual-rotate-landscape');
showPlayerFeedback('↻ Landscape view', 'top-left');

const rotateBtn = document.querySelector('.plyr-manual-rotate');
if (rotateBtn) rotateBtn.classList.add('active');
}

function triggerIOSNativeFullscreen() {
// Get the actual video element from Plyr instance
const videoElement = window.plyrPlayer?.media;

if (!videoElement) {
   console.warn('Video element not found - ignoring tap');
   return; // Silent ignore - no alert
}

// Check if video is loaded and ready - SILENT ignore if not
if (!videoElement.duration || videoElement.readyState < 2) {
   console.log('Video not ready - ignoring iOS fullscreen tap (silent)');
   return; // Silent ignore - no alerts, no event listeners
}

console.log('Attempting iOS native fullscreen...');
console.log('Video ready state:', videoElement.readyState);
console.log('Has webkitEnterFullscreen:', !!videoElement.webkitEnterFullscreen);

// iOS Safari supports webkitEnterFullscreen
if (typeof videoElement.webkitEnterFullscreen === 'function') {
    try {
        videoElement.webkitEnterFullscreen();
        console.log('✅ Entered iOS native fullscreen');
    } catch (err) {
        console.error('Failed to enter iOS native fullscreen:', err);
        alert(`Native fullscreen failed: ${err.message || 'Unknown error'}\n\nTry playing the video first.`);
    }
} 
// Android and modern browsers support requestFullscreen
else if (typeof videoElement.requestFullscreen === 'function') {
    videoElement.requestFullscreen().catch(err => {
        console.error('Failed to enter fullscreen:', err);
        alert(`Fullscreen failed: ${err.message || 'Unknown error'}`);
    });
}
// Fallback for older WebKit browsers
else if (typeof videoElement.webkitRequestFullscreen === 'function') {
    videoElement.webkitRequestFullscreen();
}
// Fallback for older Mozilla browsers
else if (typeof videoElement.mozRequestFullScreen === 'function') {
    videoElement.mozRequestFullScreen();
}
// Fallback for older IE/Edge
else if (typeof videoElement.msRequestFullscreen === 'function') {
    videoElement.msRequestFullscreen();
}
else {
    console.warn('No fullscreen API available');
    alert('Fullscreen not supported on this device');
}
}

// ========================
// PIP (Picture-in-Picture) control
// ========================
function attachPIPButton() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;
if (controls.querySelector('.plyr-pip')) return; // prevent duplicates

// Only add on desktop
if (window.innerWidth < 769) return;

const pipBtn = document.createElement("button");
pipBtn.className = "plyr__control plyr-pip";
pipBtn.innerHTML = '&#9974;'; // ⚎ symbol (box in box)
pipBtn.title = 'Picture-in-Picture mode';
pipBtn.onclick = (e) => {
   togglePIPMode();
   e.currentTarget.blur();
};

// Insert PIP button after fullscreen button
const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]');
if (fullscreenBtn && fullscreenBtn.nextSibling) {
   controls.insertBefore(pipBtn, fullscreenBtn.nextSibling);
} else if (fullscreenBtn) {
   controls.appendChild(pipBtn);
} else {
   controls.appendChild(pipBtn);
}

console.log('✅ PIP button attached');
}

// Global PIP state
let pipMode = false;
let pipPlayer = null;
let mainContainer = null;

function togglePIPMode() {
if (window.innerWidth < 769) {
   console.warn('PIP not available on mobile');
   return;
}

// ✅ Don't allow PIP from mini-player or fullscreen
const container = document.getElementById('inlineVideoContainer');
if (container?.classList.contains('mini-player')) {
   alert('Exit mini-player mode first');
   return;
}

if (window.plyrPlayer?.fullscreen?.active) {
   alert('Exit fullscreen first');
   return;
}

if (!pipMode) {
   enterPIPMode();
} else {
   exitPIPMode();
}
}

function enterPIPMode() {
console.log('Entering PIP mode');

// Get main container reference
mainContainer = document.getElementById('inlineVideoContainer');
if (!mainContainer) {
 console.error('Main video container not found');
 return;
}

// Store current playback state BEFORE any changes
const currentTime = window.plyrPlayer.currentTime;
const isPaused = window.plyrPlayer.paused;
const currentVolume = window.plyrPlayer.volume;
const currentMuted = window.plyrPlayer.muted;
const currentSource = window.plyrPlayer.source;

console.log('Stored state:', { currentTime, isPaused, currentVolume, currentMuted, hasSource: !!currentSource });

// Create PIP container if it doesn't exist
let pipContainer = document.getElementById('pipPlayerContainer');
if (!pipContainer) {
 pipContainer = document.createElement('div');
 pipContainer.id = 'pipPlayerContainer';
 
 // Create header with title and close button
 const header = document.createElement('div');
 header.className = 'pip-header';
 
 const title = document.createElement('div');
 title.className = 'pip-title';
 title.textContent = window.currentLoadingFilename || 'Video Player';
 // ♦ in front when the file has bookmarks (13.65).
 if (window.scrayMountBookmarkDiamond && window.currentPlayingVideo) {
     window.scrayMountBookmarkDiamond(title, window.currentPlayingVideo);
 }

 const closeBtn = document.createElement('button');
 closeBtn.className = 'pip-close';
 closeBtn.innerHTML = '×';
 closeBtn.title = 'Exit PIP mode';
 closeBtn.onclick = (e) => {
     e.stopPropagation();
     exitPIPMode();
 };
 
 header.appendChild(title);
 header.appendChild(closeBtn);
 pipContainer.appendChild(header);

 // Create resize handle
  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'pip-resize-handle';
  resizeHandle.title = 'Drag to resize';
  pipContainer.appendChild(resizeHandle);
 
 document.body.appendChild(pipContainer);
 
 // Make draggable
  makePIPDraggable(pipContainer, header);
  
  // ✅ Make resizable
  makePIPResizable(pipContainer);
  
  // ✅ Position at bottom-LEFT by default
  pipContainer.style.left = '20px';
  pipContainer.style.bottom = '20px';
  pipContainer.style.right = 'auto';
  pipContainer.style.top = 'auto';
}

// ✅ Move the entire Plyr container (not just video element)
const plyrContainer = mainContainer.querySelector('.plyr');
if (plyrContainer) {
 pipContainer.appendChild(plyrContainer);
 console.log('Moved Plyr container to PIP');
}

// ✅ We don't need to destroy/recreate - Plyr instance still works
// Just need to restore playback state
setTimeout(() => {
 if (!isPaused) {
     window.plyrPlayer.play().catch(err => console.warn('PIP autoplay prevented:', err));
 }
 console.log('Restored playback in PIP');
}, 100);

// Show PIP container
pipContainer.classList.add('active');
pipMode = true;

// Update PIP button state
updatePIPButtonState();

// Update title
const pipTitle = pipContainer.querySelector('.pip-title');
if (pipTitle) {
 pipTitle.textContent = window.currentLoadingFilename || 'Video Player';
 // ♦ in front when the file has bookmarks (13.65).
 if (window.scrayMountBookmarkDiamond && window.currentPlayingVideo) {
     window.scrayMountBookmarkDiamond(pipTitle, window.currentPlayingVideo);
 }
}

console.log('✅ Entered PIP mode');
}

function exitPIPMode() {
console.log('Exiting PIP mode');

const pipContainer = document.getElementById('pipPlayerContainer');
if (!pipContainer || !mainContainer) {
 console.error('PIP containers not found');
 return;
}

// ✅ Move the entire Plyr container back to main container
const plyrContainer = pipContainer.querySelector('.plyr');
if (plyrContainer) {
 mainContainer.appendChild(plyrContainer);
 console.log('Moved Plyr container back to main');
}

// ✅ No need to destroy/recreate player - it's the same instance
// Player continues working, just in a different DOM location

// Hide PIP container
pipContainer.classList.remove('active');
pipMode = false;

// Update PIP button state
updatePIPButtonState();

// ✅ Recreate video info and permanent progress bar if needed
setTimeout(() => {
 // Ensure video info exists
 let videoInfo = document.getElementById("currentVideoInfo");
 if (!videoInfo) {
     videoInfo = document.createElement("div");
     videoInfo.id = "currentVideoInfo";
     videoInfo.className = "current-video-info";
     mainContainer.insertAdjacentElement("afterend", videoInfo);
 }
 
 // Recreate permanent progress bar if missing
 if (!document.getElementById('permanentProgressBar')) {
     setupPermanentProgressBar();
 }
 
 console.log('✅ Restored UI elements after exiting PIP');
}, 100);

console.log('✅ Exited PIP mode');
}

function updatePIPButtonState() {
const pipBtn = document.querySelector('.plyr-pip');
if (pipBtn) {
 if (pipMode) {
     pipBtn.classList.add('active');
 } else {
     pipBtn.classList.remove('active');
 }
}
}

function makePIPDraggable(container, handle) {
let isDragging = false;
let currentX;
let currentY;
let initialX;
let initialY;
let xOffset = 0;
let yOffset = 0;

handle.addEventListener('mousedown', dragStart);
// Replaced per PIP entry rather than stacked (13.180) - each entry used to add
// another pair that kept the old PIP box alive.
if (window.__scrayPipDragDoc) {
    document.removeEventListener('mousemove', window.__scrayPipDragDoc.drag);
    document.removeEventListener('mouseup', window.__scrayPipDragDoc.dragEnd);
}
window.__scrayPipDragDoc = { drag, dragEnd };
document.addEventListener('mousemove', drag);
document.addEventListener('mouseup', dragEnd);

function dragStart(e) {
 if (e.target.closest('.pip-close')) return; // Don't drag when clicking close
 if (e.target.closest('.pip-resize-handle')) return; // Don't drag when resizing
 
 // ✅ Get current position from computed styles
 const rect = container.getBoundingClientRect();
 xOffset = rect.left;
 yOffset = rect.top;
 
 // ✅ Ensure container uses left/top positioning (not right/bottom)
 container.style.left = rect.left + 'px';
 container.style.top = rect.top + 'px';
 container.style.right = 'auto';
 container.style.bottom = 'auto';
 
 initialX = e.clientX - xOffset;
 initialY = e.clientY - yOffset;
 isDragging = true;
 
 container.style.transition = 'none';
 
 console.log('Drag start from position:', { x: xOffset, y: yOffset });

 
// ✅ Optional: Add visual feedback
 container.style.opacity = '0.9';
}

function drag(e) {
if (!isDragging) return;

e.preventDefault();

currentX = e.clientX - initialX;
currentY = e.clientY - initialY;

// Constrain to viewport BEFORE setting position
const rect = container.getBoundingClientRect();
const maxX = window.innerWidth - rect.width;
const maxY = window.innerHeight - rect.height;

currentX = Math.max(0, Math.min(currentX, maxX));
currentY = Math.max(0, Math.min(currentY, maxY));

xOffset = currentX;
yOffset = currentY;

setTranslate(currentX, currentY, container);
}

function dragEnd(e) {
 if (!isDragging) return;
 
 initialX = currentX;
 initialY = currentY;
 isDragging = false;
 
 container.style.transition = '';

 // ✅ Optional: Remove visual feedback
container.style.opacity = '1';
}

function setTranslate(xPos, yPos, el) {
// Use left/top positioning only
el.style.left = xPos + 'px';
el.style.top = yPos + 'px';
// Ensure right/bottom are cleared
el.style.right = 'auto';
el.style.bottom = 'auto';
}
}

function makePIPResizable(container) {
const resizeHandle = container.querySelector('.pip-resize-handle');
if (!resizeHandle) return;

let isResizing = false;
let startX, startY, startWidth, startHeight;

resizeHandle.addEventListener('mousedown', startResize);
if (window.__scrayPipResizeDoc) {
    document.removeEventListener('mousemove', window.__scrayPipResizeDoc.resize);
    document.removeEventListener('mouseup', window.__scrayPipResizeDoc.stopResize);
}
window.__scrayPipResizeDoc = { resize, stopResize };
document.addEventListener('mousemove', resize);
document.addEventListener('mouseup', stopResize);

function startResize(e) {
  e.stopPropagation(); // Prevent triggering drag
  isResizing = true;
  
  startX = e.clientX;
  startY = e.clientY;
  
  const rect = container.getBoundingClientRect();
  startWidth = rect.width;
  startHeight = rect.height;
  
  container.style.transition = 'none';
  document.body.style.cursor = 'nwse-resize';
  
  console.log('Started resize:', { startWidth, startHeight });
}

function resize(e) {
  if (!isResizing) return;
  
  e.preventDefault();
  
  const deltaX = e.clientX - startX;
  const deltaY = e.clientY - startY;
  
  // Calculate new dimensions (maintain aspect ratio of video)
  let newWidth = startWidth + deltaX;
  let newHeight = startHeight + deltaY;
  
  // Apply minimum size constraints
  const minWidth = 200;
  const minHeight = 180; // ✅ Increased to ensure controls fit
  newWidth = Math.max(minWidth, newWidth);
  newHeight = Math.max(minHeight, newHeight);
  
  // Apply maximum size constraints (don't exceed 80% of viewport)
  const maxWidth = window.innerWidth * 0.8;
  const maxHeight = window.innerHeight * 0.8;
  newWidth = Math.min(maxWidth, newWidth);
  newHeight = Math.min(maxHeight, newHeight);
  
  // Ensure PIP stays on screen during resize
  const rect = container.getBoundingClientRect();
  const currentLeft = rect.left;
  const currentTop = rect.top;
  
  // Check if resize would push PIP off-screen
  if (currentLeft + newWidth > window.innerWidth) {
      newWidth = window.innerWidth - currentLeft - 10;
  }
  
  if (currentTop + newHeight > window.innerHeight) {
      newHeight = window.innerHeight - currentTop - 10;
  }
  
  container.style.width = newWidth + 'px';
  container.style.height = newHeight + 'px';
}

function stopResize(e) {
  if (!isResizing) return;
  
  isResizing = false;
  container.style.transition = '';
  document.body.style.cursor = '';
  
  const rect = container.getBoundingClientRect();
  console.log('Resize complete:', { width: rect.width, height: rect.height });
  
}
}

// Update PIP title when video changes
function updatePIPTitle(filename, video = null) {
const pipTitle = document.querySelector('.pip-title');
if (pipTitle && pipMode) {
 pipTitle.textContent = filename || 'Video Player';
 // ♦ in front when the file has bookmarks (13.65). The caller passes the
 // video where it has one; window.currentPlayingVideo covers the rest.
 const bmVideo = video || window.currentPlayingVideo;
 if (window.scrayMountBookmarkDiamond && bmVideo) {
     window.scrayMountBookmarkDiamond(pipTitle, bmVideo);
 }
}
}

// Export PIP functions globally
window.togglePIPMode = togglePIPMode;
window.enterPIPMode = enterPIPMode;
window.exitPIPMode = exitPIPMode;

// ========================
// Create persistent player
// ========================
// =========================================================
// CONTROLS POLICY (touch devices)
// =========================================================
// Plyr raises the control bar on every touchstart/touchmove anywhere on the
// player, so a scrub, a double-tap seek or a tap on the picture all flashed
// the controls up - while a tap on a bookmark marker (which stops its touch
// from reaching Plyr) didn't, leaving its tooltip hidden inside a hidden bar.
//
// On a touch device the bar now comes up only:
//   - on a real pause, and while paused - not the pause a scrub makes while
//     the finger drags,
//   - while a new video is loading (the transition hold),
//   - when a touch STARTS in a control area - the control bar or the progress
//     bar, markers included - whether or not the bar is showing yet,
//   - while a bookmark tooltip rail is up, since the rail lives inside it,
//   - and whenever our own code asks (scrayShowControlsNow).
// MPB is the exception (13.45): there a touch ANYWHERE on the player counts
// as a control-area touch, so a tap on the picture brings the bar up again.
// A drag that turns into a scrub puts back a bar its own touch raised.
// The double-tap grid (FLS/MPFS, and MPB since 13.46) shows only while you're
// tapping the picture:
// up on the touch, gone as soon as the taps stop or the touch becomes a drag.
// It still hides on Plyr's usual timer. Mouse-only desktops keep Plyr's own
// behaviour, apart from the bar staying up under a tooltip rail.
//
// Done by wrapping the player's toggleControls rather than fighting Plyr's
// listeners: every show and hide Plyr makes, from touches, media events or its
// idle timer, funnels through that one method.

// ⚙️ How long the grid stays up after a finger lifts from the picture. Just
// long enough to still be there for the second tap of a double tap (the
// double-tap window is 300ms) - any longer and a single tap leaves it hanging.
const SCRAY_GUIDES_LINGER_MS = 300;
// ⚙️ Movement (px) after which a touch on the picture is a drag, not a tap,
// and the grid goes.
const SCRAY_GUIDES_DRAG_PX = 10;
// ⚙️ Slop around a control area, in px, when deciding where a touch started.
const SCRAY_CONTROL_AREA_SLOP_PX = 6;
// ⚙️ How long after a touch the mouse events a phone synthesises are still
// treated as that touch.
const SCRAY_TOUCH_MOUSE_WINDOW_MS = 1000;
// ⚙️ How long the control bar stays up before it hides itself. 3000 -> 1500 in
// 13.90, then +50% to 2250 in 13.123: 1500 turned out a tad quick to live with.
// This is the one number for it: scrayRaiseControlsForTouch arms it for a bar
// raised from a control area, and scrayArmControlsHide arms it for every other
// way the bar comes up. Note this is now ABOVE Plyr's own hardcoded 2000ms,
// which is fine - scrayTakeOverPlyrControlsTimer replaces Plyr's timer rather
// than racing it, so ours is still the number that decides.
const SCRAY_CONTROLS_HIDE_MS = 2250;

let scrayGestureInControls = false;
// The current touch started on the picture rather than the control bar or the
// progress bar - it drives the grid. Not simply !scrayGestureInControls, since
// in MPB a picture touch is both.
let scrayGestureOnPicture = false;
let scrayLastTouchAt = 0;
let scrayGuidesTimer = null;
// Where the current touch started, and whether its touchstart raised a bar
// that was hidden - a scrub from there puts it back.
let scrayGestureStartX = 0;
let scrayGestureStartY = 0;
let scrayGestureRaisedBar = false;
// Until when a control-area touch keeps the bar up. A tap on the progress bar
// seeks, and the seek's 'playing' makes Plyr re-evaluate and hide the bar
// straight away - this holds it for the normal delay instead.
let scrayControlsHeldUntil = 0;

/**
 * MPB - the docked in-page player (see PLAYER MODES). Not while a load holds
 * FLS's body classes, nor mid fullscreen.
 */
function scrayIsMpb() {
    const b = document.body.classList;
    return b.contains('portrait-inline') && !b.contains('manual-rotate-landscape') &&
        !window.plyrPlayer?.fullscreen?.active;
}

// ---- Bookmark circles' area wakes nothing (native 15.93) ----
// A tap where the bookmark circles live - FLS's BM and quick-note cluster,
// and the row's BM - used to bring the controls up, circles included, right
// under the finger, so a double-tap seek there turned into a bookmark. While
// the controls are hidden, a touch that starts there now counts as a touch on
// the picture: it can double-tap, but it never raises the controls. Only the
// control area does (the bar and the progress bar). Measured from the live
// circles, which keep their layout while faded out (opacity 0).
// ⚙️ SCRAY_BM_AREA_SLOP_PX - margin round the circles that counts as their area.
const SCRAY_BM_AREA_SLOP_PX = 12;
let scrayGestureInBmArea = false;

function scrayPointInBmCircleArea(x, y) {
    const pad = SCRAY_BM_AREA_SLOP_PX;
    const els = document.querySelectorAll(
        '.plyr-frame-step-group .plyr-frame-bm-cluster, .plyr-frame-step-group > .plyr-frame-bookmark'
    );
    for (const el of els) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;   // display:none in this mode
        if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return true;
    }
    return false;
}

/** Whether a screen point is on the control bar or the progress bar. */
function scrayPointInControlArea(x, y) {
    const pad = SCRAY_CONTROL_AREA_SLOP_PX;
    const plyr = document.querySelector('.plyr');
    const hidden = !!plyr && plyr.classList.contains('plyr--hide-controls');
    const areas = [document.querySelector('.plyr__controls'), document.getElementById('permanentProgressBar')];
    return areas.some(el => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) return false;
        let top = r.top;
        let bottom = r.bottom;
        // A hidden bar is slid down by its own height (Plyr's translateY(100%))
        // in MPB and MPFS. The area is where it shows, not where it's parked.
        if (hidden && el.classList.contains('plyr__controls')) {
            const t = getComputedStyle(el).transform;
            if (t && t !== 'none') {
                try {
                    const m = new DOMMatrixReadOnly(t);
                    if (m.b === 0 && m.c === 0 && m.f > 0) { top -= m.f; bottom -= m.f; }
                } catch (_) {}
            }
        }
        return x >= r.left - pad && x <= r.right + pad && y >= top - pad && y <= bottom + pad;
    });
}

/**
 * MPB's tier lines. handleDoubleTap there divides the height of .plyr, which
 * in MPB is the picture PLUS the progress bar in-flow under it, while the grid
 * lives in the picture's wrapper. So 33.333%/66.667% of the wrapper would sit
 * a little high; measure .plyr and hand CSS the px instead.
 */
function scrayPlaceMpbTapTiers() {
    if (!scrayIsMpb()) return;
    const plyr = document.querySelector('.plyr');
    const guides = plyr && plyr.querySelector('.fls-tap-guides');
    const wrapper = guides && guides.parentElement;
    if (!wrapper) return;
    const p = plyr.getBoundingClientRect();
    const w = wrapper.getBoundingClientRect();
    if (!p.height || !w.height) return;
    guides.style.setProperty('--scray-mpb-tier-upper', (p.top + p.height / 3 - w.top) + 'px');
    guides.style.setProperty('--scray-mpb-tier-lower', (p.top + p.height * 2 / 3 - w.top) + 'px');
    // Q1's own divider. handleDoubleTap halves the same height, so this is
    // the line it is actually testing against.
    guides.style.setProperty('--scray-mpb-q1-split', (p.top + p.height / 2 - w.top) + 'px');
}

// ✅ PERFORMANCE (13.180): classList.add/remove writes the class attribute
// even when nothing changes, and every such write wakes each body-class
// MutationObserver in the app (four of them). scraySleepTapGuides(0) runs on
// every touchmove of a drag, so a scrub was re-running all four - and their
// layout work - per finger movement. Only write when the class really flips.
function scraySetGuidesAwake(on) {
    if (document.body.classList.contains('scray-guides-awake') !== on) {
        document.body.classList.toggle('scray-guides-awake', on);
    }
}

function scrayWakeTapGuides() {
    clearTimeout(scrayGuidesTimer);
    scrayPlaceMpbTapTiers();
    scraySetGuidesAwake(true);
}

function scraySleepTapGuides(afterMs) {
    clearTimeout(scrayGuidesTimer);
    if (afterMs > 0) {
        scrayGuidesTimer = setTimeout(() => scraySetGuidesAwake(false), afterMs);
    } else {
        scraySetGuidesAwake(false);
    }
}

// ---- MPFS: the controls stay up (native 15.218) ----------------------------
// In MPFS (TikTok mode folded in) the controls - bar, progress bar, circles -
// stay showing instead of hiding on the timer. One tap on the picture puts
// them away (a double tap still seeks and leaves them alone), and they come
// back by the usual rule: a touch that starts where they are (the bar or the
// progress bar). Back up, they stay up again. Pause still raises them. Each
// new MPFS session starts with them up.
// ⚙️ MPFS_TAP_HIDE_WAIT_MS - how long a single tap waits to be sure it isn't
// the first of a double tap (handleDoubleTap's window is 300ms).
const MPFS_TAP_HIDE_WAIT_MS = 320;
const MPFS_TAP_MAX_PX = 10;
const MPFS_TAP_MAX_MS = 350;
let mpfsControlsPinned = true;       // MPFS: the controls stay up until a single tap on the picture
let mpfsControlsHiding = false;      // our own hide is going through toggleControls
let mpfsTapStart = null, mpfsTapT = 0;

function scrayMpfsControlsMode() {
    const p = window.plyrPlayer;
    const on = !!(p && p.touch) && scrayIsMpfsNow();
    if (!on) mpfsControlsPinned = true;   // the next MPFS starts with them up
    scrayMpfsCtlClass(on && !mpfsControlsPinned);
    return on;
}
// body.scray-mpfs-ctl-off: MPFS with the controls put away. style.css then doesn't hold them up while a video
// loads (the loading hold's rules), so a swipe doesn't flash them back. Written only when it flips.
function scrayMpfsCtlClass(off) {
    if (document.body.classList.contains('scray-mpfs-ctl-off') !== off) document.body.classList.toggle('scray-mpfs-ctl-off', off);
}

/** One tap on the picture in MPFS: the controls go, and stay gone until the control area is touched. */
function scrayMpfsHideControls() {
    const player = window.plyrPlayer;
    if (!player || !scrayMpfsControlsMode()) return;
    mpfsControlsPinned = false;
    scrayMpfsCtlClass(true);
    scrayControlsHeldUntil = 0;
    if (player.timers) clearTimeout(player.timers.controls);
    mpfsControlsHiding = true;
    try { player.toggleControls(false); } catch (err) { /* hidden by the class below */ }
    mpfsControlsHiding = false;
    document.querySelector('.plyr')?.classList.add('plyr--hide-controls');
}

document.addEventListener('touchstart', (e) => {
    clearTimeout(mpfsTapT);                  // a second touch: a double tap or a gesture, not a single tap
    mpfsTapStart = null;
    if (!e.touches || e.touches.length !== 1 || !scrayMpfsControlsMode()) return;
    const t = e.touches[0], target = e.target;
    const plyr = document.querySelector('.plyr');
    if (!plyr || !plyr.contains(target)) return;
    if (target.closest && target.closest('button, a, input, select, textarea, .plyr__controls, #permanentProgressBar, ' +
        '.plyr-frame-step-group, .fls-video-title, #floatingTagPillsBar, #plyr-zoom-badge')) return;
    if (scrayPointInControlArea(t.clientX, t.clientY)) return;
    mpfsTapStart = { x: t.clientX, y: t.clientY, at: Date.now() };
}, { capture: true, passive: true });
document.addEventListener('touchmove', (e) => {
    if (!mpfsTapStart || !e.touches || !e.touches[0]) return;
    const t = e.touches[0];
    if (Math.abs(t.clientX - mpfsTapStart.x) > MPFS_TAP_MAX_PX || Math.abs(t.clientY - mpfsTapStart.y) > MPFS_TAP_MAX_PX) mpfsTapStart = null;
}, { capture: true, passive: true });
document.addEventListener('touchend', (e) => {
    const st = mpfsTapStart;
    mpfsTapStart = null;
    if (!st || (e.touches && e.touches.length) || Date.now() - st.at > MPFS_TAP_MAX_MS) return;
    if (window.scrayZoomBlocksGestures && window.scrayZoomBlocksGestures()) return;
    if (document.body.classList.contains('scray-scrubbing') || document.body.classList.contains('scray-mpfs-swiping')) return;
    clearTimeout(mpfsTapT);
    mpfsTapT = setTimeout(scrayMpfsHideControls, MPFS_TAP_HIDE_WAIT_MS);
}, { capture: true, passive: true });
document.addEventListener('touchcancel', () => { mpfsTapStart = null; }, { capture: true, passive: true });

/** Raise the bar for a control-area touch, and hide it again on Plyr's timing. */
function scrayRaiseControlsForTouch() {
    const player = window.plyrPlayer;
    if (!player) return;
    if (scrayMpfsControlsMode()) { mpfsControlsPinned = true; scrayMpfsCtlClass(false); }   // 15.218: back up, and staying up
    // A little under the timers below, so Plyr's own 3s hide and ours both get
    // past it.
    scrayControlsHeldUntil = Date.now() + SCRAY_CONTROLS_HIDE_MS - 150;
    if (typeof window.scrayShowControlsNow === 'function') window.scrayShowControlsNow();
    if (!player.timers) return;
    clearTimeout(player.timers.controls);
    player.timers.controls = setTimeout(() => {
        if (player.paused || window.scrayVideoLoading) return;
        player.toggleControls(false);
    }, SCRAY_CONTROLS_HIDE_MS);
}

// Exposed for the anchor dock (13.123): while the fused row is faded out with
// the controls, a tap on it raises them through here rather than pressing a
// button nobody can see. Wanted over scrayShowControlsNow because this also
// re-arms the hide timer, so the row stays up for the usual dwell.
window.scrayRaiseControlsForTouch = scrayRaiseControlsForTouch;

// Capture phase on the document, so this sees every touch before anything on
// the player can stop it - a marker stops its own touchstart dead.
document.addEventListener('touchstart', (e) => {
    scrayLastTouchAt = Date.now();
    const plyr = document.querySelector('.plyr');
    if (!e.touches || e.touches.length !== 1 || !plyr || !plyr.contains(e.target)) {
        scrayGestureInControls = false;
        scrayGestureOnPicture = false;
        return;
    }
    const t = e.touches[0];
    scrayGestureStartX = t.clientX;
    scrayGestureStartY = t.clientY;
    scrayGestureOnPicture = !scrayPointInControlArea(t.clientX, t.clientY);
    // MPB: the whole player is the control area - a tap anywhere shows the bar.
    scrayGestureInControls = !scrayGestureOnPicture || scrayIsMpb();
    // The bookmark circles' area, while they're hidden, is picture only
    // (native 15.93) - see scrayPointInBmCircleArea.
    scrayGestureInBmArea = plyr.classList.contains('plyr--hide-controls')
        && scrayPointInBmCircleArea(t.clientX, t.clientY);
    if (scrayGestureInBmArea) {
        scrayGestureOnPicture = true;
        scrayGestureInControls = false;
    }
    scrayGestureRaisedBar = false;
    scrayGesturePendingRaise = false;
    if (scrayGestureInControls) {
        // 13.88: while a pan is possible, a touch on the bar is as likely to
        // be a pan as a tap - and raising the controls on touchDOWN made every
        // pan flash them up before the drag had said anything. So hold the
        // raise until the finger lifts: a tap still gets the controls, a drag
        // never does. Unzoomed, nothing can pan, and the bar comes up on
        // touchdown as it always has.
        if (typeof mpfsControlsPanEligible === 'function' && mpfsControlsPanEligible()) {
            scrayGesturePendingRaise = true;
        } else {
            scrayGestureRaisedBar = plyr.classList.contains('plyr--hide-controls');
            scrayRaiseControlsForTouch();
        }
    }
    // MPB does both: the bar comes up AND the grid shows.
    if (scrayGestureOnPicture) scrayWakeTapGuides();
}, { capture: true, passive: true });

document.addEventListener('touchmove', (e) => {
    scrayLastTouchAt = Date.now();
    if (!e.touches || !e.touches[0]) return;
    const t = e.touches[0];
    const dragged = Math.abs(t.clientX - scrayGestureStartX) > SCRAY_GUIDES_DRAG_PX ||
                    Math.abs(t.clientY - scrayGestureStartY) > SCRAY_GUIDES_DRAG_PX;
    // A held-back raise, now that the finger has moved: this is a pan, so the
    // controls it was waiting on never appear at all.
    if (scrayGesturePendingRaise && dragged) scrayGesturePendingRaise = false;
    if (!scrayGestureOnPicture) return;
    // A zoomed pan steers by the grid - leave it up (13.185).
    if (window.scrayPanActive && window.scrayPanActive()) return;
    // A drag, not a tap: the grid is for tapping. In MPB that includes a
    // swipe scrolling the list through the player.
    if (dragged) scraySleepTapGuides(0);
}, { capture: true, passive: true });

// A scrub - on the picture or dragged along the progress bar - keeps the bar
// down. One raised by this same touch (a progress-bar touch that turned into a
// drag) goes back; a bar that was already up stays. scrayScrubSeek.begin calls
// this the moment a drag is confirmed.
window.scrayOnScrubBegin = function () {
    if (!(window.scrayPanActive && window.scrayPanActive())) scraySleepTapGuides(0);
    // From here the drag is a scrub, wherever it started - its touchmoves are
    // not control-area touches any more.
    scrayGestureInControls = false;
    if (!scrayGestureRaisedBar) return;
    scrayGestureRaisedBar = false;
    scrayControlsHeldUntil = 0;
    const player = window.plyrPlayer;
    if (!player) return;
    if (player.timers) clearTimeout(player.timers.controls);
    document.querySelector('.plyr')?.classList.add('plyr--hide-controls');
    try { player.toggleControls(false); } catch (err) {}
};

document.addEventListener('touchend', (e) => {
    scrayLastTouchAt = Date.now();
    // A bar touch that never became a drag was a tap after all, so the
    // controls it was holding back come up now. See the touchstart above.
    if (scrayGesturePendingRaise) {
        scrayGesturePendingRaise = false;
        const plyrNow = document.querySelector('.plyr');
        scrayGestureRaisedBar = !!plyrNow && plyrNow.classList.contains('plyr--hide-controls');
        scrayRaiseControlsForTouch();
    }
    // Last finger up: the grid lingers just long enough for a second tap.
    if (!e.touches || e.touches.length === 0) {
        if (document.body.classList.contains('scray-guides-awake')) scraySleepTapGuides(SCRAY_GUIDES_LINGER_MS);
    }
    // Plyr marks the bar "pressed" on touchstart and clears it on the bar's
    // touchend - but our buttons stop their touchend, so it stuck on, which
    // both pinned the bar up and let the next picture tap raise it. A finger
    // lifted anywhere is a finger off the bar.
    const bar = window.plyrPlayer && window.plyrPlayer.elements && window.plyrPlayer.elements.controls;
    if (bar) bar.pressed = false;
}, { capture: true, passive: true });

function scrayControlsMayShow(player, railUp) {
    // A scrub pauses the video while the finger drags (SCRUB_PAUSE_WHILE_DRAGGING);
    // that pause isn't one to answer with the controls.
    if (player.paused && !document.body.classList.contains('scray-scrubbing')) return true;
    if (window.scrayVideoLoading || railUp) return true;
    // Not `pressed`: on touch, where the touch started (below) is the truth.
    const bar = player.elements && player.elements.controls;
    if (bar && bar.hover) return true;
    const type = window.event && window.event.type;
    if (type === 'touchstart' || type === 'touchmove') return scrayGestureInControls;
    if (type === 'mousemove' || type === 'mousedown') {
        // A real mouse is Plyr's business; a phone's after-tap mouse events
        // belong to the touch they came from.
        return Date.now() - scrayLastTouchAt > SCRAY_TOUCH_MOUSE_WINDOW_MS || scrayGestureInControls;
    }
    if (type === 'focusin' || type === 'keydown' || type === 'keyup') return true;
    // Everything else is state Plyr re-evaluates on media events - a seek's
    // 'waiting', its recent-touch-seek grace. Not a reason on its own.
    return false;
}

// ============================================================================
// PLYR LISTENER PRUNE (native 13.180)
// Plyr records every listener it binds in player.eventListeners and only ever
// empties that list on a FULL destroy. A source change is a soft destroy: it
// throws the <video>, wrapper and control bar away, builds new ones and binds
// ~100 fresh listeners - but the records for the old ones stay. Those records
// kept every previous <video> (still loading Plyr's blank.mp4 and forwarding
// its events into the container), every old control bar and every closure
// hanging off them alive for the whole session. Plus one more 'click'
// handler on the persistent container per video.
//
// Called straight after each source swap with the elements that swap
// replaced (and about once a minute by scray-perf.js with none). Only
// listeners on detached Plyr-built elements are removed, and only the newest
// container click is kept. Checked against Plyr 3.7.8 in jsdom: 20 source
// swaps grew the list 352 -> 3,563 records before, and hold flat at 183 with
// this, with the new <video> and the play button still wired.
// ============================================================================
function scrayPrunePlyrListeners(player, prev) {
    try {
        if (!player || !Array.isArray(player.eventListeners)) return;
        prev = prev || {};
        const stale = [prev.media, prev.wrapper, prev.controls]
            .filter(el => el && el.nodeType === 1 && !el.isConnected);
        const container = player.elements && player.elements.container;
        const records = player.eventListeners;
        let lastContainerClick = -1;
        records.forEach((r, i) => {
            if (r && r.element === container && r.type === 'click') lastContainerClick = i;
        });
        const keep = [];
        records.forEach((r, i) => {
            const el = r && r.element;
            const isOldClick = el === container && r.type === 'click' && i !== lastContainerClick;
            const detached = !!el && el.nodeType === 1 && !el.isConnected;
            // Anything Plyr built for a previous source: inside the elements
            // the swap replaced, an old <video>, or an old control (Plyr keeps
            // its play buttons in an array, so they are detached on their own).
            const onStale = detached && (
                stale.some(s => s === el || s.contains(el))
                || (el.tagName === 'VIDEO' && el !== player.media)
                || !!(el.closest && el.closest('.plyr__controls, .plyr__video-wrapper, .plyr__control'))
            );
            if (isOldClick || onStale) {
                try { el.removeEventListener(r.type, r.callback, r.options); } catch (_) {}
            } else {
                keep.push(r);
            }
        });
        player.eventListeners = keep;
        // Stop the old element's blank.mp4 load and let WebKit free its media
        // player now rather than whenever GC gets round to it.
        const oldMedia = prev.media;
        if (oldMedia && oldMedia !== player.media && !oldMedia.isConnected) {
            try { oldMedia.removeAttribute('src'); oldMedia.load(); } catch (_) {}
        }
    } catch (e) { /* housekeeping must never break playback */ }
}
window.scrayPrunePlyrListeners = scrayPrunePlyrListeners;

function scrayInstallControlsPolicy(player) {
    if (!player || player.__scrayControlsPolicy) return;
    const plyrToggle = player.toggleControls;
    if (typeof plyrToggle !== 'function') return;
    player.__scrayControlsPolicy = true;
    player.toggleControls = (toggle) => {
        const container = player.elements && player.elements.container;
        if (!container) return plyrToggle(toggle);
        const hidden = container.classList.contains('plyr--hide-controls');
        const show = toggle === undefined ? hidden : Boolean(toggle);
        const railUp = !!document.getElementById(window.SCRAY_RAIL_ID || 'bookmarkTooltipRail');
        // 15.218 MPFS: up until a single tap puts them away (only that hide gets through), and once away,
        // only a control-area touch or a pause brings them back - not a loading video or Plyr's own raises.
        if (scrayMpfsControlsMode()) {
            if (!show && mpfsControlsPinned && !mpfsControlsHiding) {
                if (player.timers) clearTimeout(player.timers.controls);
                return true;
            }
            if (show && hidden && !mpfsControlsPinned && (!player.paused || mpfsWaiting) && !railUp && !scrayGestureInControls) return false;
        }
        if (!show) {
            if (hidden) return plyrToggle(toggle);
            // The tooltip rail is inside the bar - hiding the bar takes it too.
            // dismissBookmarkRail removes the rail before it hides the bar.
            if (railUp) return true;
            // Held up by a control-area touch (see scrayRaiseControlsForTouch).
            if (Date.now() < scrayControlsHeldUntil && !player.paused) return true;
            return plyrToggle(toggle);
        }
        // Already up, or a mouse-only device: nothing to decide.
        if (!hidden || !player.touch) {
            const r = plyrToggle(toggle);
            if (show) scrayArmControlsHide(player);
            return r;
        }
        // Plyr's own touch raise, for a touch in the hidden bookmark circles'
        // area (native 15.93). Our code's raises remove the class first, so
        // they never get here.
        if (scrayGestureInBmArea && !player.paused && !window.scrayVideoLoading && !railUp
            && Date.now() - scrayLastTouchAt < SCRAY_TOUCH_MOUSE_WINDOW_MS) return false;
        if (!scrayControlsMayShow(player, railUp)) return false;
        const shown = plyrToggle(toggle);
        scrayArmControlsHide(player);
        return shown;
    };
}

/**
 * Re-arm the auto-hide at OUR delay whenever the bar comes up.
 *
 * Plyr's own hide timer is hardcoded at 2000ms in its source - there is no
 * option for it - so halving SCRAY_CONTROLS_HIDE_MS alone would only have
 * shortened the one path that sets the timer itself, and everything else
 * would have gone on waiting for Plyr. This replaces that timer at the moment
 * the bar is shown, so one constant governs the lot.
 *
 * It goes through toggleControls rather than touching the class directly, so
 * the policy above still gets its say - a bar held up by a control-area touch,
 * or one with the bookmark rail open, is not yanked away.
 */
function scrayArmControlsHide(player) {
    if (!player || !player.timers) return;
    clearTimeout(player.timers.controls);
    if (mpfsControlsPinned && scrayMpfsControlsMode()) return;   // 15.218: MPFS keeps them up
    player.timers.controls = setTimeout(() => {
        if (player.paused) return;   // paused means the bar is wanted
        try { player.toggleControls(false); } catch (err) {}
    }, SCRAY_CONTROLS_HIDE_MS);
}

/**
 * Take Plyr's own hide timer over. This is what actually halves the wait.
 *
 * 13.90 halved SCRAY_CONTROLS_HIDE_MS and armed it from the toggleControls
 * wrapper, and it made no difference - because that is not the path Plyr
 * uses. In plyr 3.7.8's listeners, a handler bound to elements.container for
 * 'mousemove mouseleave touchstart touchmove enterfullscreen exitfullscreen'
 * does its own clearTimeout/setTimeout on player.timers.controls, at
 * `player.touch ? 3000 : 2000`, and hides by calling ui.toggleControls
 * DIRECTLY rather than through the public player.toggleControls. So the
 * wrapper never saw the show or the hide, and Plyr's 3000 was the number that
 * decided - which is exactly the 2-3 seconds that was still being felt.
 *
 * A listener added here on the same element and phase runs after Plyr's, so
 * by the time this fires Plyr has already set its timer and ours replaces it.
 *
 * Only the three events Plyr treats as "show" are re-timed. For mouseleave
 * and the fullscreen pair it sets a delay of 0 - a near-immediate hide that
 * should stay immediate.
 */
function scrayInstallControlsHideOverride(player) {
    const els = player && player.elements;
    const container = els && els.container;
    if (!container || container.__scrayHideOverride) return;
    container.__scrayHideOverride = true;

    ['touchstart', 'touchmove', 'mousemove'].forEach((type) => {
        container.addEventListener(type, () => scrayArmControlsHide(player), { passive: true });
    });
    // The bar's own focusin gets 3000/4000 from Plyr; same treatment.
    if (els.controls) {
        els.controls.addEventListener('focusin', () => scrayArmControlsHide(player), { passive: true });
    }
}

function createPlayerElement() {
let container = document.getElementById("inlineVideoContainer");

if (!container) {
    container = document.createElement("div");
    container.id = "inlineVideoContainer";

    const video = document.createElement("video");
    video.id = "inlineVideoPlayer";
    video.setAttribute("playsinline", "");
    video.setAttribute("controls", true);
    video.classList.add("plyr__video-embed");
    container.appendChild(video);

    // Desktop: PREPEND to video column (so it appears BEFORE controls)
    if (window.innerWidth >= 769) {
        const videoColumn = document.getElementById('desktopVideoColumn');
        if (videoColumn) {
            console.log("Creating player at TOP of desktop video column");
            videoColumn.insertBefore(container, videoColumn.firstChild);
        } else {
            console.warn("desktopVideoColumn not found, placing after h1");
            const h1 = document.querySelector("h1");
            if (h1) h1.insertAdjacentElement("afterend", container);
            else document.body.insertBefore(container, document.body.firstChild);
        }

        // ✅ ADD THIS: Create video info display below player
        const videoInfo = document.createElement("div");
        videoInfo.id = "currentVideoInfo";
        videoInfo.className = "current-video-info";
        container.insertAdjacentElement("afterend", videoInfo);
         
    } else {
        // Mobile: place after h1
        const h1 = document.querySelector("h1");
        if (h1) h1.insertAdjacentElement("afterend", container);
        else document.body.insertBefore(container, document.body.firstChild);
    }

// Initialise Plyr with custom control order: play, stop will be inserted, fullscreen, mute, volume, then progress
window.plyrPlayer = new Plyr('#inlineVideoPlayer', {
// ⚙️ No 'settings' (13.183 picker / 13.176 native): the cog only held speed,
// which Mac doesn't use. Overflow controls live in the ... menu instead - see
// PLAYER OVERFLOW MENU.
controls: ['play', 'fullscreen', 'mute', 'volume', 'progress', 'current-time'],
fullscreen: { enabled: true, fallback: true, iosNative: false, container: null },
keyboard: { focused: false, global: false }, // Disable Plyr's keyboard shortcuts
loop: { active: true } // Enable video looping
});
// Touches on the picture no longer raise the bar - see CONTROLS POLICY.
scrayInstallControlsPolicy(window.plyrPlayer);
// ...and the bar hides on OUR clock rather than Plyr's 3000ms one.
scrayInstallControlsHideOverride(window.plyrPlayer);

// Listen for user volume/mute changes
window.plyrPlayer.on('volumechange', () => {
   sessionVolume = window.plyrPlayer.volume;
   sessionMuted = window.plyrPlayer.muted;
   console.log(`Volume changed - stored: ${sessionVolume.toFixed(2)}, muted: ${sessionMuted}`);
});

// ========================
// Create tappable time clock in top-right corner (timezone selectable)
// ========================
const plyrContainer = document.querySelector('.plyr');
if (plyrContainer) {
const ukClock = document.createElement('div');
ukClock.id = 'plyr-uk-clock';
ukClock.title = 'Tap to change timezone';
plyrContainer.appendChild(ukClock);

// Common timezone list for the picker modal
const COMMON_TIMEZONES = [
    { label: 'London (UK)', value: 'Europe/London' },
    { label: 'New York (US Eastern)', value: 'America/New_York' },
    { label: 'Chicago (US Central)', value: 'America/Chicago' },
    { label: 'Denver (US Mountain)', value: 'America/Denver' },
    { label: 'Los Angeles (US Pacific)', value: 'America/Los_Angeles' },
    { label: 'Paris / Berlin (CET)', value: 'Europe/Paris' },
    { label: 'Moscow', value: 'Europe/Moscow' },
    { label: 'Dubai', value: 'Asia/Dubai' },
    { label: 'Mumbai / Delhi', value: 'Asia/Kolkata' },
    { label: 'Bangkok', value: 'Asia/Bangkok' },
    { label: 'Singapore / Hong Kong', value: 'Asia/Singapore' },
    { label: 'Tokyo', value: 'Asia/Tokyo' },
    { label: 'Sydney', value: 'Australia/Sydney' },
    { label: 'Auckland', value: 'Pacific/Auckland' },
    { label: 'UTC', value: 'UTC' }
];

// Restore saved timezone preference, default to London
let currentClockTimezone = localStorage.getItem('scray_clock_timezone') || 'Europe/London';

// Update clock every second
// ✅ PERFORMANCE (13.180): building an Intl.DateTimeFormat is slow in
// JavaScriptCore and this ran every second for the whole session. One
// formatter per timezone, and no DOM write unless the text changed.
let ukClockFormatter = null;
let ukClockFormatterZone = null;
function updateUKClock() {
    if (document.hidden) return;
    if (!ukClockFormatter || ukClockFormatterZone !== currentClockTimezone) {
        ukClockFormatter = new Intl.DateTimeFormat('en-GB', {
            timeZone: currentClockTimezone,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });
        ukClockFormatterZone = currentClockTimezone;
    }
    const clockTime = ukClockFormatter.format(new Date());
    if (ukClock.textContent !== clockTime) ukClock.textContent = clockTime;
}

updateUKClock(); // Initial update
const clockIntervalId = setInterval(updateUKClock, 1000); // Update every second

// Tap clock to open timezone picker modal
ukClock.addEventListener('click', (e) => {
    e.stopPropagation();
    showTimezonePickerModal();
});

function showTimezonePickerModal() {
    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.style.zIndex = '2147483647'; // Above fullscreen player

    const listHTML = COMMON_TIMEZONES.map(tz => `
        <div class="move-path-item timezone-option" data-tz="${tz.value}" style="${tz.value === currentClockTimezone ? 'background:#e3f2fd; border-left:4px solid #2196F3; font-weight:bold;' : ''}">
            ${tz.label}
        </div>
    `).join('');

    modal.innerHTML = `
        <div class="basket-json-modal-content" style="max-width: 350px;">
            <h3>Select Clock Timezone</h3>
            <div style="max-height: 50vh; overflow-y: auto; border: 1px solid #ddd; border-radius: 4px; margin-bottom: 16px;">
                ${listHTML}
            </div>
            <button id="timezoneCancelBtn" class="modal-btn modal-btn-cancel">Cancel</button>
        </div>
    `;
    document.body.appendChild(modal);

    modal.querySelectorAll('.timezone-option').forEach(item => {
        item.addEventListener('click', () => {
            currentClockTimezone = item.dataset.tz;
            localStorage.setItem('scray_clock_timezone', currentClockTimezone);
            updateUKClock(); // Immediate refresh
            modal.remove();
            console.log(`Clock timezone changed to: ${currentClockTimezone}`);
        });
    });

    document.getElementById('timezoneCancelBtn').addEventListener('click', () => {
        modal.remove();
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });

    const tzEscHandler = (e) => {
        if (e.key === 'Escape') {
            modal.remove();
            document.removeEventListener('keydown', tzEscHandler);
        }
    };
    document.addEventListener('keydown', tzEscHandler);
}

console.log('Clock added to player (tap to change timezone)');
}
// ========================
// Create and update permanent minimal progress bar below video
// ========================
// ⚙️ PROGRESS TIMESTAMP (picker 13.49 / native 13.46). The elapsed / remaining
// time sits on the progress bar's left end, just above where the bar starts,
// and shows whenever the bar does. It used to fade out with Plyr's controls,
// and since the controls policy (13.35) keeps those hidden unless you touch the
// control area or pause, it had in effect disappeared. Set this true to tie it
// back to the controls (body.scray-ts-with-controls, in style.css).
const PROGRESS_TIMESTAMP_WITH_CONTROLS = false;

function setupPermanentProgressBar() {
const plyrContainer = document.querySelector('.plyr');
if (!plyrContainer) {
console.warn('Plyr container not found for permanent progress bar');
return;
}

// Remove existing if present
const existing = document.getElementById('permanentProgressBar');
if (existing) existing.remove();

const permanentProgress = document.createElement('div');
permanentProgress.id = 'permanentProgressBar';
// The timestamp sits in a zero-height anchor laid out directly above the bar
// (13.49 / 13.46), so it lines up with the bar's start wherever MPB, MPFS, FLS or
// PIP put the bar. Not inside the bar itself: the bar runs at
// --scray-progress-bar-opacity (30%), and a child would be dimmed with it.
document.body.classList.toggle('scray-ts-with-controls', PROGRESS_TIMESTAMP_WITH_CONTROLS);
permanentProgress.innerHTML = `
<div class="permanent-progress-ts-anchor"><div class="permanent-progress-timestamp">0:00 / 0:00</div><div class="permanent-progress-pct"></div></div>
<div class="permanent-progress-buffered-label"></div>
<div class="permanent-progress-bar">
<div class="permanent-progress-filled"></div>
</div>
<div class="permanent-progress-label-anchor"></div>
`;
// The bookmark note labels get the same treatment, BELOW the bar (13.143 /
// 13.142): as children of their markers they were dimmed to the bar's 30%.

// Insert after video wrapper, before controls
const videoWrapper = plyrContainer.querySelector('.plyr__video-wrapper');
if (videoWrapper && videoWrapper.nextSibling) {
plyrContainer.insertBefore(permanentProgress, videoWrapper.nextSibling);
} else {
plyrContainer.appendChild(permanentProgress);
}

// Make progress bar interactive (seekable)
const progressBar = permanentProgress.querySelector('.permanent-progress-bar');
if (progressBar) {
// Desktop: click and drag to seek
let isDesktopSeeking = false;

let pendingDesktopSeekTime = null;
let desktopSeekRafScheduled = false;

const applyDesktopVideoSeek = (seekTime, precise) => {
const videoEl = window.plyrPlayer.media;
if (!precise && videoEl && typeof videoEl.fastSeek === 'function') {
window.scrayScrubSeek.request(seekTime);
} else {
window.plyrPlayer.currentTime = seekTime;
}
};

const desktopSeek = (e, precise = false) => {
if (!window.plyrPlayer.duration) return;

const rect = progressBar.getBoundingClientRect();
const clickX = e.clientX - rect.left;
const percent = Math.max(0, Math.min(1, clickX / rect.width));
const seekTime = percent * window.plyrPlayer.duration;

// Update visual progress bar IMMEDIATELY
const filled = progressBar.querySelector('.permanent-progress-filled');
if (filled) {
filled.style.width = `${percent * 100}%`;
}

// Update timestamp display IMMEDIATELY
const timestamp = document.querySelector('.permanent-progress-timestamp');
if (timestamp) {
const remaining = window.plyrPlayer.duration - seekTime; // Calculate remaining
timestamp.textContent = `${formatDuration(seekTime * 1000)} / ${formatDuration(remaining * 1000)}`;
}

if (precise) {
// ✅ Used on mousedown/mouseup - a single click or a released drag should
// always land frame-accurate, not just keyframe-snapped.
pendingDesktopSeekTime = null;
applyDesktopVideoSeek(seekTime, true);
} else {
// ✅ PERFORMANCE: mousemove can fire faster than a precise seek
// completes, queueing up seeks and causing the "catch up" lag. Throttle
// the actual video seek to once per rendered frame, using fastSeek
// (keyframe-snapped, near-instant) while dragging.
pendingDesktopSeekTime = seekTime;
if (!desktopSeekRafScheduled) {
desktopSeekRafScheduled = true;
requestAnimationFrame(() => {
desktopSeekRafScheduled = false;
if (pendingDesktopSeekTime === null) return;
applyDesktopVideoSeek(pendingDesktopSeekTime, false);
pendingDesktopSeekTime = null;
});
}
}
showPlayerFeedback(scrayScrubStamp(seekTime), 'scrub');
};

progressBar.addEventListener('mousedown', (e) => {
if (!window.plyrPlayer.duration) return;
armBookmarkMarkers(progressBar);
isDesktopSeeking = true;
desktopSeek(e, true);
e.preventDefault();
console.log('Started desktop seeking');
});

progressBar.addEventListener('mousemove', (e) => {
if (!isDesktopSeeking) return;
desktopSeek(e);
});

progressBar.addEventListener('mouseup', (e) => {
if (isDesktopSeeking) {
desktopSeek(e, true);
console.log(`Seeked to ${formatDuration(window.plyrPlayer.currentTime * 1000)} via progress bar drag`);
}
isDesktopSeeking = false;
});

progressBar.addEventListener('mouseleave', () => {
isDesktopSeeking = false;
});

// ✅ PERFORMANCE (native 13.180): this function runs for every new video and
// used to add one more window mouseup per run - each holding the previous,
// already removed bar alive, and all of them firing on every tap (iOS sends a
// mouseup after each). Replace the previous one instead of stacking.
if (window.__scrayPermanentBarMouseUp) {
    window.removeEventListener('mouseup', window.__scrayPermanentBarMouseUp);
}
window.__scrayPermanentBarMouseUp = () => {
if (isDesktopSeeking) {
isDesktopSeeking = false;
}
};
window.addEventListener('mouseup', window.__scrayPermanentBarMouseUp);

// Mobile: touch to seek
let isSeeking = false;

// In FLS the player - this bar included - is rotate(90deg), so the bar's
// long axis runs vertically on screen while getBoundingClientRect still
// reports an axis-aligned box. Measuring along clientX there reads across
// the bar's THICKNESS rather than its length, which is why a touch in FLS
// jumps to a position unrelated to where you touched.
// rotate(90deg) maps the bar's local +x onto screen +y, so progress runs
// top-to-bottom. ⚙️ If it comes out mirrored, use (rect.bottom - clientY).
const progressFractionFromPoint = (clientX, clientY) => {
    const rect = progressBar.getBoundingClientRect();
    const raw = manualRotationActive
        ? (clientY - rect.top) / rect.height
        : (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(1, raw));
};

// ⚙️ A tap always carries a few pixels of jitter, and without a threshold
// each of those fired another seek on top of the tap-to-jump one. Throttled
// or not, that's still a fresh range request per frame on a streamed source,
// which is what made the bar feel oversensitive. Ignore movement below this.
const PROGRESS_DRAG_THRESHOLD_PX = 8;
let progressDragStarted = false;
let progressTouchStartX = 0, progressTouchStartY = 0;

progressBar.addEventListener('touchstart', (e) => {
if (!window.plyrPlayer.duration) return;
armBookmarkMarkers(progressBar);
isSeeking = true;
e.stopPropagation();

// Bookmark markers keep their own tap-to-show / tap-to-jump behaviour -
// seeking out from under them would make them impossible to use.
if (e.target?.closest?.('.progress-bookmark-marker')) return;

// Tap-to-jump. Previously touchstart only armed markers, so a tap that
// produced no touchmove left pendingMobileSeekTime null and touchend did
// nothing at all. Seek precisely here: a tap is a deliberate destination,
// not a drag, so it should land on the frame rather than a keyframe.
const t = e.touches[0];
if (!t) return;
progressTouchStartX = t.clientX;
progressTouchStartY = t.clientY;
progressDragStarted = false;
const percent = progressFractionFromPoint(t.clientX, t.clientY);
const seekTime = percent * window.plyrPlayer.duration;
// A tap on the bar is a destination too - a start point still being applied
// must not drag it back (13.183, as scrayScrubSeek.begin does for drags).
window.scrayPendingStartAt = null;
try {
    const br = progressBar.getBoundingClientRect();
    console.log(`[bar] touch at ${Math.round(t.clientX)},${Math.round(t.clientY)} -> ${formatDuration(seekTime * 1000)}`
        + ` (bar ${Math.round(br.left)},${Math.round(br.top)} ${Math.round(br.width)}x${Math.round(br.height)})`);
} catch (_) {}

const filled = progressBar.querySelector('.permanent-progress-filled');
if (filled) filled.style.width = `${percent * 100}%`;

const timestamp = document.querySelector('.permanent-progress-timestamp');
if (timestamp) {
    const remaining = window.plyrPlayer.duration - seekTime;
    timestamp.textContent = `${formatDuration(seekTime * 1000)} / ${formatDuration(remaining * 1000)}`;
}

window.plyrPlayer.currentTime = seekTime;
showPlayerFeedback(scrayScrubStamp(seekTime), 'scrub');
}, { passive: false });

let pendingMobileSeekTime = null;
let mobileSeekRafScheduled = false;

progressBar.addEventListener('touchmove', (e) => {
if (!isSeeking || !window.plyrPlayer.duration) return;

e.preventDefault();
e.stopPropagation();

const touch = e.touches[0];

// Below the threshold this is still a tap, not a drag. The touchstart
// handler already seeked to the tap point precisely - re-seeking on jitter
// only undoes that with a less accurate keyframe-snapped value.
if (!progressDragStarted) {
    const moved = manualRotationActive
        ? Math.abs(touch.clientY - progressTouchStartY)
        : Math.abs(touch.clientX - progressTouchStartX);
    if (moved < PROGRESS_DRAG_THRESHOLD_PX) return;
    progressDragStarted = true;
    window.scrayScrubSeek.begin();
}

// Axis-aware - see progressFractionFromPoint above. The old
// touchX / rect.width was measuring across the bar in FLS.
const percent = progressFractionFromPoint(touch.clientX, touch.clientY);
const seekTime = percent * window.plyrPlayer.duration;

// ✅ PERFORMANCE: touchmove can fire faster than a precise seek completes,
// queueing up seeks and causing the "catch up" lag. Throttle the actual
// video seek to once per rendered frame, using fastSeek (keyframe-snapped,
// near-instant) while dragging. touchend below does one final precise seek.
pendingMobileSeekTime = seekTime;
if (!mobileSeekRafScheduled) {
mobileSeekRafScheduled = true;
requestAnimationFrame(() => {
mobileSeekRafScheduled = false;
if (pendingMobileSeekTime === null) return;
const videoEl = window.plyrPlayer.media;
if (videoEl && typeof videoEl.fastSeek === 'function') {
window.scrayScrubSeek.request(pendingMobileSeekTime);
} else {
window.scrayScrubSeek.request(pendingMobileSeekTime);
}
pendingMobileSeekTime = null;
});
}
showPlayerFeedback(scrayScrubStamp(seekTime), 'scrub');
}, { passive: false });

progressBar.addEventListener('touchend', (e) => {
if (isSeeking) {
    // ✅ Land on the exact frame on release
    if (progressDragStarted) {
        window.scrayScrubSeek.end(pendingMobileSeekTime);
        pendingMobileSeekTime = null;
    }
    console.log(`Seeked to ${formatDuration(window.plyrPlayer.currentTime * 1000)} via progress bar touch`);
}
isSeeking = false;
progressDragStarted = false;
});

progressBar.addEventListener('touchcancel', () => {
if (progressDragStarted) {
    window.scrayScrubSeek.end();
}
pendingMobileSeekTime = null;
progressDragStarted = false;
isSeeking = false;
});

console.log('✅ Progress bar is now interactive (click/tap to seek)');
}

console.log('✅ Permanent progress bar created below video');

// Render bookmark markers now that the bar exists
renderBookmarkMarkers();
updateBufferedProgress();
}

/**
* What has loaded of a streaming video, in green on the progress bar (native
* 15.12 - Picker's updateBufferedProgress, brought over for Hetzner rows).
* Those parts play at once if you seek there; the rest has to load first.
* video.buffered can hold several separate ranges after seeking around, so
* one segment is drawn per range on every call, and "n% buffered" sits to the
* right above the bar.
*
* native 15.22: every file, phone files included, as Picker does. It was
* streaming only, on the grounds that a phone file is all there - but the bar
* shows what the player has actually read in, which is how Mac wants to see
* an offline file too.
*/
function updateBufferedProgress() {
const bar = document.querySelector('.permanent-progress-bar');
const label = document.querySelector('.permanent-progress-buffered-label');
if (!bar) return;

// Clear previous segments - buffered ranges can grow/merge as more loads
bar.querySelectorAll('.permanent-progress-buffered').forEach(el => el.remove());

const media = window.plyrPlayer?.media;
const duration = window.plyrPlayer?.duration;

if (!media || !media.buffered || !duration || isNaN(duration) || duration <= 0) {
    if (label) label.textContent = '';
    return;
}

const buffered = media.buffered;
let totalBufferedSeconds = 0;
// native 15.87: mid-scrub the split follows the finger too.
const splitAt = (window.scrayScrubDisplayTime != null) ? window.scrayScrubDisplayTime : (media.currentTime || 0);
const playedPercent = Math.max(0, Math.min(100, (splitAt / duration) * 100));

for (let i = 0; i < buffered.length; i++) {
    const start = buffered.start(i);
    const end = buffered.end(i);
    totalBufferedSeconds += (end - start);

    const startPercent = Math.max(0, Math.min(100, (start / duration) * 100));
    const endPercent = Math.max(0, Math.min(100, (end / duration) * 100));
    const widthPercent = endPercent - startPercent;
    if (widthPercent <= 0) continue;

    // native 15.80: split at the playhead - loaded and already played is a faint
    // light green (.is-played), loaded and still ahead keeps the darker green.
    // timeupdate redraws this, so the split follows playback.
    const addSeg = (fromPct, toPct, played) => {
        if (toPct - fromPct <= 0) return;
        const seg = document.createElement('div');
        seg.className = 'permanent-progress-buffered' + (played ? ' is-played' : '');
        seg.style.left = `${fromPct}%`;
        seg.style.width = `${toPct - fromPct}%`;
        bar.appendChild(seg);
    };
    addSeg(startPercent, Math.min(endPercent, playedPercent), true);
    addSeg(Math.max(startPercent, playedPercent), endPercent, false);
}

if (label) {
    const percent = Math.min(100, Math.round((totalBufferedSeconds / duration) * 100));
    label.textContent = `${percent}% buffered`;
}
}

window.updateBufferedProgress = updateBufferedProgress;

// ⚙️ How long (ms) bookmark markers stay tappable after the progress
// bar itself is tapped, in forced-landscape mode.
const BOOKMARK_ARM_WINDOW_MS = 3000;
let bookmarkArmTimer = null;

/**
*  Forced landscape only: arm bookmark markers for a short window so a
* tap directly on the bar can be followed by a tap on a marker. Outside
* this window (and outside forced-landscape mode) markers ignore taps
* entirely via CSS pointer-events, so control buttons always win.
*/
function armBookmarkMarkers(progressBar) {
if (!document.body.classList.contains('manual-rotate-landscape') &&
    !document.body.classList.contains('landscape-fullscreen')) return;
if (!progressBar) return;

progressBar.classList.add('bookmarks-armed');
if (bookmarkArmTimer) clearTimeout(bookmarkArmTimer);
bookmarkArmTimer = setTimeout(() => {
    progressBar.classList.remove('bookmarks-armed');
    bookmarkArmTimer = null;
}, BOOKMARK_ARM_WINDOW_MS);
}

/**
* Render clickable bookmark markers on the permanent progress bar
* Reads bookmarks from the currently playing video
*/
// ⚙️ Markers whose centres sit closer than this (px along the bar) are a
// cluster: one tap on any of them raises the whole group, because at this
// spacing a fingertip can't pick out a single dot.
// Expressed as a multiple of the marker's own width rather than a fixed
// pixel count: markers only fan together when they overlap or sit within
// about one marker-width of each other. Anything further apart is a
// comfortable tap target on its own and keeps its own single tooltip.
const BOOKMARK_CLUSTER_MARKER_WIDTHS = 2;
const BOOKMARK_CLUSTER_FALLBACK_PX = 16;  // only if a marker can't be measured
// ⚙️ Most chips the tooltip rail will ever show at once. Past this the chips
// are too narrow to read, so a dense cluster shows only the tapped bookmark
// and its nearest neighbours rather than the whole chain.
const BOOKMARK_RAIL_MAX_CHIPS = 3;
// ⚙️ Tooltip rail. Chips are equal width and share one row; the rail is
// centred on the play button and floats just above the control bar.
const CHIP_GAP_PX = 6;
// ⚙️ Per chip, before the rail hits its cap. This also governs how far LEFT
// the rail can sit: anchorX is clamped to half the rail width plus the side
// margin, so a wide rail is pinned away from the edge no matter what nudge
// is applied below.
const CHIP_PREFERRED_PX = 128;   // native 15.84: was 112, chips a size up
const RAIL_GAP_ABOVE_CONTROLS_PX = 10;
const RAIL_SIDE_MARGIN_PX = 4;
// ⚙️ Shift from the play button's centre. Negative moves left. Only takes
// effect while the clamp allows it - see CHIP_PREFERRED_PX.
const RAIL_ANCHOR_NUDGE_PX = -28;
const RAIL_FADE_MS = 5000;
const RAIL_ID = 'bookmarkTooltipRail';
// ⚙️ Edit mode (picker 13.157 / native 13.155). The ✎ button's width on the
// marker rail, and the width the edit rail asks for (clamped to the bar like
// any rail).
const RAIL_EDIT_BTN_PX = 36;   // native 15.84: was 30
const RAIL_EDIT_WIDTH_PX = 340;   // native 15.84: was 300

/**
 * A button for the rail other than a bookmark chip: ✎, Adjust, Delete, Yes,
 * No, ✕. Same touchend-first firing and dataset.firing guard as the chips
 * (see pick() in showBookmarkRail for why). Its own class, not
 * .bookmark-tooltip-chip, so MPB's chip background override doesn't grey out
 * a red Delete.
 */
// native 15.84: the rail's chips and buttons are a size up - 0.7rem text (was
// 0.58rem) and 6px padding (was 4px) - so Adjust and friends are easier to hit.
function makeRailButton(label, onTap, extraCss = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bookmark-rail-btn';
    b.textContent = label;
    b.style.cssText = `
        flex-grow: 0;
        flex-shrink: 0;
        flex-basis: auto;
        width: auto;
        min-width: 0;
        margin: 0;
        padding: 6px 10px;
        border: none;
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.85);
        color: #fff;
        font-size: 0.7rem;
        font-weight: bold;
        line-height: 1.25;
        text-align: center;
        white-space: nowrap;
        cursor: pointer;
        ${extraCss}
    `;
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    const fire = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (b.dataset.firing === '1') return;
        b.dataset.firing = '1';
        setTimeout(() => { delete b.dataset.firing; }, 400);
        onTap(e);
    };
    b.addEventListener('touchend', fire, { passive: false });
    b.addEventListener('click', fire);
    return b;
}

/**
 * Remove the tooltip rail, wherever it currently lives.
 *
 * On window because the rail outlives any single render: the bar's disarm
 * listener is bound once and must be able to close whatever is up.
 */
function hideBookmarkRail() {
    document.getElementById(RAIL_ID)?.remove();
}
window.hideBookmarkRail = hideBookmarkRail;
// flashBookmarkTooltip and scrayNextBookmark live one scope UP, outside
// createPlayerElement, so window is the only way they can reach any of this.
// hideBookmarkRail was already exported for that reason; these three were not,
// which is why the jump-to-bookmark flash silently did nothing - the bare
// `showBookmarkRail` reference up there resolved to undefined, every time.
window.showBookmarkRail = showBookmarkRail;
window.scrayShowControlsNow = scrayShowControlsNow;
window.SCRAY_RAIL_ID = RAIL_ID;

// ⚙️ How long the rail takes to fade before it is removed.
const RAIL_DISMISS_FADE_MS = 400;

/**
 * Fade the rail out, remove it, then hand the control bar back to Plyr.
 *
 * The handing-back is the part that was missing. style.css pins
 * .plyr__controls at full opacity while a rail is inside it
 * (:has(#bookmarkTooltipRail)), and whatever raised the bar in the first
 * place - scrayShowControlsNow(), or a tap on the progress bar - leaves
 * Plyr's idle timer waiting on pointer activity that never comes. Removing
 * the rail is not enough on its own; the bar has to be told.
 *
 * Both entry points funnel through here - the marker-tap rail's fade timer
 * and the jump-to-bookmark flash - so they can't drift apart again.
 */
function dismissBookmarkRail() {
    const rail = document.getElementById(RAIL_ID);
    const finish = () => {
        // Identity-checked: a rail raised in the meantime is a different
        // element and should survive.
        if (!rail || document.getElementById(RAIL_ID) === rail) hideBookmarkRail();
        document.body.classList.remove('scray-bookmark-flash');
        // Only while playing - a paused player is meant to keep its controls.
        if (window.plyrPlayer && !window.plyrPlayer.paused) {
            document.querySelector('.plyr')?.classList.add('plyr--hide-controls');
            try { window.plyrPlayer.toggleControls?.(false); } catch (e) {}
        }
    };
    if (!rail) { finish(); return; }
    rail.style.transition = `opacity ${RAIL_DISMISS_FADE_MS}ms ease`;
    rail.style.opacity = '0';
    setTimeout(finish, RAIL_DISMISS_FADE_MS);
}
window.scrayDismissBookmarkRail = dismissBookmarkRail;

/**
 * Offset of `el` inside `ancestor`, in the ancestor's own layout coordinates.
 *
 * offsetLeft/offsetTop are pre-transform, which is exactly what's wanted: in
 * FLS the control bar is rotated as a unit, so anything measured in its local
 * frame comes out right with no rotation maths at all.
 */
function localOffsetWithin(el, ancestor) {
    let x = 0, y = 0, n = el;
    while (n && n !== ancestor) {
        x += n.offsetLeft;
        y += n.offsetTop;
        n = n.offsetParent;
    }
    return n === ancestor ? { x, y } : null;
}

/**
 * Raise the tooltip rail for a group of bookmarks.
 *
 * The rail is a child of .plyr__controls on purpose. The controls are the one
 * element the forced-landscape code already rotates and positions correctly,
 * so parenting to them means the rail needs no orientation handling of its
 * own, and both anchors below are expressible in their coordinate space.
 *
 * The rail is ALWAYS parked above the play button. It used to follow a lone
 * bookmark's own marker, but out at the right-hand end of the bar that put it
 * straight over the pause-menu circles. A fixed home on the left is worth more
 * than the pointing.
 *
 * opts.noteOnly: chip shows just the note, no timestamp. Used by the
 * jump-to-next flash, where the time is not the interesting part.
 *
 * opts.onEdit: adds a ✎ button at the right-hand end, called with the rail.
 * Only the marker-tap rail passes it. rail.__place(px) re-lays the rail out
 * at a new width, for the edit mode that rebuilds its contents.
 */
function showBookmarkRail(group, onPick, opts = {}) {
    hideBookmarkRail();

    const controls = document.querySelector('.plyr__controls');
    if (!controls) return null;

    // Must be a containing block for the absolutely positioned rail. Plyr
    // already positions the controls in most modes; only promote it when it
    // genuinely isn't, so we never fight Plyr's own layout.
    if (getComputedStyle(controls).position === 'static') {
        controls.style.position = 'relative';
    }

    const rail = document.createElement('div');
    rail.id = RAIL_ID;
    rail.style.cssText = `
        position: absolute;
        bottom: 100%;
        margin-bottom: ${RAIL_GAP_ABOVE_CONTROLS_PX}px;
        display: flex;
        gap: ${CHIP_GAP_PX}px;
        z-index: 95;   /* above .plyr-frame-step-group (90) - in MPFS the circles overlap the rail's row */
        pointer-events: auto;
    `;

    group.forEach(entry => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'bookmark-tooltip-chip';
        // Falls back to the timestamp when there is no note, so a chip is
        // never blank - including in noteOnly mode.
        // Display only - the stored note is untouched. scrayMapName falls back
        // to the raw text when there is no mapping, or none loaded yet.
        const chipNote = window.scrayMapName ? window.scrayMapName('note', entry.bm.note) : entry.bm.note;
        chip.textContent = chipNote
            ? (opts.noteOnly ? chipNote : `${formatDuration(entry.bm.time * 1000)} ${chipNote}`)
            : formatDuration(entry.bm.time * 1000);
        chip.title = chip.textContent;
        // Equal widths come from flex-grow/shrink/basis against the rail's
        // fixed width - longhands rather than the `flex` shorthand, which
        // some engines reserialise as `flex-basis: 0%` and others drop.
        // width:auto and the margin reset are for the global mobile
        // `button { width: 100% }` rule.
        chip.style.cssText = `
            flex-grow: 1;
            flex-shrink: 1;
            flex-basis: 0;
            width: auto;
            min-width: 0;
            margin: 0;
            padding: 6px 8px;
            border: none;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.85);
            color: #fff;
            font-size: 0.7rem;
            line-height: 1.25;
            text-align: center;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            cursor: pointer;
        `;
        chip.addEventListener('mousedown', (e) => e.stopPropagation());
        chip.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

        // Act on touchend rather than waiting for the synthesised click.
        // handleDoubleTap is bound to .plyr, and it calls preventDefault() as
        // soon as two taps land inside 300ms - then, since the MPFS band was
        // added, returns without doing anything because the chip sits below
        // the band's floor. iOS drops the click and the chip reads as dead.
        // dataset.firing is the desktop-click vs iOS-touchend guard the bin
        // button in file-operations.js already uses.
        const pick = (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (chip.dataset.firing === '1') return;
            chip.dataset.firing = '1';
            setTimeout(() => { delete chip.dataset.firing; }, 400);
            hideBookmarkRail();
            onPick(entry);
        };
        chip.addEventListener('touchend', pick, { passive: false });
        chip.addEventListener('click', pick);
        rail.appendChild(chip);
    });

    if (typeof opts.onEdit === 'function') {
        const editBtn = makeRailButton('\u270e', () => opts.onEdit(rail),
            `flex-basis: ${RAIL_EDIT_BTN_PX}px; padding: 6px 0; font-size: 0.85rem;`);
        editBtn.title = 'Edit bookmark';
        rail.appendChild(editBtn);
    }

    controls.appendChild(rail);

    // ---- place it: centred on the play button, clamped inside the bar ----
    const place = (wanted) => {
    const maxWidth = Math.max(120, controls.clientWidth - RAIL_SIDE_MARGIN_PX * 2);
    const railWidth = Math.min(wanted, maxWidth);
    rail.style.width = railWidth + 'px';

    // Always over the play button - the marker-anchored branch is gone. Out at
    // the right-hand end of the bar it collided with the pause-menu circles,
    // and a rail that is always in the same place is easier to read anyway.
    const playBtn = controls.querySelector('.plyr__control[data-plyr="play"]');
    const off = playBtn ? localOffsetWithin(playBtn, controls) : null;
    const anchorX = (off
        ? off.x + playBtn.offsetWidth / 2
        : controls.clientWidth / 2)   // no play button found - centre the bar
        + RAIL_ANCHOR_NUDGE_PX;

    const half = railWidth / 2;
    const clamped = Math.max(
        half + RAIL_SIDE_MARGIN_PX,
        Math.min(anchorX, controls.clientWidth - half - RAIL_SIDE_MARGIN_PX)
    );
    rail.style.left = clamped + 'px';
    rail.style.transform = 'translateX(-50%)';
    };
    rail.__place = place;
    place(group.length * CHIP_PREFERRED_PX + (group.length - 1) * CHIP_GAP_PX
        + (typeof opts.onEdit === 'function' ? CHIP_GAP_PX + RAIL_EDIT_BTN_PX : 0));

    // (13.180: temporary [rail] hit-test diagnostic removed.)

    return rail;
}

function renderBookmarkMarkers() {
const progressBar = document.querySelector('.permanent-progress-bar');
if (!progressBar) return;

// A rail left over from the previous video would point at bookmarks that
// are no longer on this bar.
hideBookmarkRail();
// And the Adjust hook below belongs to the bar being replaced (native 15.81).
window.scrayEditBookmarkOnRail = null;
progressBar.querySelectorAll('.progress-bookmark-marker').forEach(m => m.remove());
// Their note labels live in the anchor under the bar now, not in the markers,
// so they have to be cleared separately or they would outlive the video.
document.querySelectorAll('.permanent-progress-label-anchor .bookmark-marker-label').forEach(l => l.remove());

const video = window.currentPlayingVideo;
if (!video || !Array.isArray(video.bookmarks) || video.bookmarks.length === 0) {
    return;
}

const duration = window.plyrPlayer?.duration;
if (!duration || isNaN(duration) || duration <= 0) {
    return;
}

const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const isTouchDevice = !canHover;

const entries = [];

// Blacklisted notes leave no marker on the progress bar either - a mark you
// cannot open is worse than no mark.
(window.scrayVisibleBookmarks ? window.scrayVisibleBookmarks(video) : video.bookmarks).forEach(bm => {
    if (typeof bm.time !== 'number') return;

    const percent = Math.max(0, Math.min(100, (bm.time / duration) * 100));

    const marker = document.createElement('div');
    marker.className = 'progress-bookmark-marker';
    if (bm.source === 'stash') {
        marker.classList.add('bookmark-from-stash');
        // Inline, because the class rule owns background and specificity here
        // is not worth a CSS file edit for one colour.
        marker.style.background = '#6c5ce7';
    }
    marker.style.left = `${percent}%`;

    progressBar.appendChild(marker);
    entries.push({ bm, marker, percent, cluster: null });
});

if (!entries.length) return;

// ---- cluster detection -------------------------------------------------
// Turning a % gap into a px gap needs the bar's length. In FLS the bar is
// rotate(90deg), so getBoundingClientRect().width reports its THICKNESS -
// the length runs down .height there, same as the seek maths.
const rect = progressBar.getBoundingClientRect();
const rotated = (typeof manualRotationActive !== 'undefined' && manualRotationActive);
const barLengthPx = (rotated ? rect.height : rect.width) || progressBar.offsetWidth || 0;

// offsetWidth is pre-transform, so this reads the true 8px/10px marker
// regardless of the FLS rotation, and picks up the mobile media query
// without duplicating the breakpoint here.
const markerWidthPx = entries[0].marker.offsetWidth || 0;
const clusterPx = markerWidthPx
    ? markerWidthPx * BOOKMARK_CLUSTER_MARKER_WIDTHS
    : BOOKMARK_CLUSTER_FALLBACK_PX;

const sorted = entries.slice().sort((a, b) => a.percent - b.percent);
let group = [sorted[0]];
const groups = [group];
for (let i = 1; i < sorted.length; i++) {
    const gapPx = ((sorted[i].percent - sorted[i - 1].percent) / 100) * barLengthPx;
    if (gapPx < clusterPx) {
        group.push(sorted[i]);
    } else {
        group = [sorted[i]];
        groups.push(group);
    }
}
// Every entry gets a cluster, including singletons - a lone bookmark is just
// a group of one, so the rail is built by exactly the same code path.
groups.forEach(g => g.forEach(e => { e.cluster = g; }));

// ⚙️ Note name printed under each marker, in the gap below the bar.
// Every marker gets one, clustered included: overlapping labels are still
// more use than missing ones, and the rail is there to read a dense cluster
// properly. Placed in .permanent-progress-label-anchor, the zero-height strip
// laid out directly under the bar, at the marker's own left% - the strip is
// exactly as wide as the bar, so the same percentage lands under the dot, and
// it still turns with the bar in FLS. It used to be a child of the marker,
// which put it inside the bar and so drew it at the bar's 30% opacity.
const labelAnchor = document.querySelector('.permanent-progress-label-anchor');
entries.forEach(entry => {
    const note = (entry.bm.note || '').trim();
    if (!note) return;
    const label = document.createElement('span');
    label.className = 'bookmark-marker-label';
    // Display only: the marker prints the mapped name, the bookmark row keeps
    // the raw one.
    label.textContent = window.scrayMapName ? window.scrayMapName('note', note) : note;
    if (labelAnchor) {
        label.style.left = entry.marker.style.left;
        labelAnchor.appendChild(label);
    } else {
        entry.marker.appendChild(label);   // a bar built before this markup
    }
});

const jumpTo = (entry) => {
    hideBookmarkRail();
    if (window.plyrPlayer && !isNaN(entry.bm.time)) {
        window.plyrPlayer.currentTime = entry.bm.time;
        // Paused stays paused (picker 13.158 / native 13.156) - the jump is
        // for looking at the spot, not for starting it.
        if (!window.plyrPlayer.paused) window.plyrPlayer.play();
        showPlayerFeedback(`→ ${formatDuration(entry.bm.time * 1000)}`, 'top-left');
    }
};

let fadeTimer = null;
// Which marker the rail is currently up for, and that rail element - a second
// tap on the same marker while it's still showing jumps. Identity-checked
// against the live rail, so anything else that replaced or dismissed it (a
// jump-to-next flash, the fade, a tap on the bar) makes the next tap a raise
// again.
let raisedEntry = null;
let raisedRail = null;
const railUpFor = (entry) => raisedEntry === entry
    && !!raisedRail
    && document.getElementById(RAIL_ID) === raisedRail
    && raisedRail.style.opacity !== '0';   // mid-fade counts as gone
const raise = (entry) => {
    if (fadeTimer) clearTimeout(fadeTimer);
    // A lone bookmark points at its own marker. A fanned cluster stays put
    // above the play button - it covers several markers, so there's no one
    // marker for it to sit over.
    // Keep the tapped bookmark plus its nearest neighbours by position along
    // the bar, then restore time order so the chips read left-to-right.
    const shown = entry.cluster
        .slice()
        .sort((a, b) => Math.abs(a.percent - entry.percent) - Math.abs(b.percent - entry.percent))
        .slice(0, BOOKMARK_RAIL_MAX_CHIPS)
        .sort((a, b) => a.percent - b.percent);
    raisedRail = showBookmarkRail(shown, jumpTo, { onEdit: (rail) => startEdit(rail, entry, shown) });
    raisedEntry = entry;
    fadeTimer = setTimeout(dismissBookmarkRail, RAIL_FADE_MS);
};

// ---- edit mode (picker 13.157 / native 13.155) --------------------------
// ✎ on the rail turns it into an editor for one bookmark: Adjust moves it to
// wherever the playhead is now (scrub first, then tap), Delete removes it
// after a Yes. The rail stays up while editing - no fade, and a touch on the
// bar scrubs instead of dismissing it (see the disarm listener below). ✕, or
// raising a rail for another marker, leaves. Saves go through saveBookmarks,
// like the modal's, and get the same Undo toast.
const isEditing = () => document.getElementById(RAIL_ID)?.dataset.editing === '1';

const railLabel = (text) => {
    const label = document.createElement('div');
    label.className = 'bookmark-tooltip-chip';
    label.textContent = text;
    label.title = text;
    label.style.cssText = `
        flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-width: 0;
        padding: 6px 8px; border-radius: 4px; background: rgba(0, 0, 0, 0.85);
        color: #fff; font-size: 0.7rem; line-height: 1.25; text-align: center;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    `;
    return label;
};
const bmText = (bm) => {
    const note = window.scrayMapName ? window.scrayMapName('note', bm.note) : bm.note;
    return note ? `${formatDuration(bm.time * 1000)} ${note}` : formatDuration(bm.time * 1000);
};
const leaveEdit = () => { raisedEntry = null; dismissBookmarkRail(); };
// X: stop editing - or, on the edit view a save opened by itself (auto
// Adjust, picker 15.96 / native 15.113), cancel the bookmark just saved.
const cancelBtn = () => {
    const autoNow = () => document.getElementById(RAIL_ID)?.dataset.autoAdjust === '1';
    const b = makeRailButton('\u2715', () => {
        if (autoNow() && raisedEntry) deleteBm(raisedEntry); else leaveEdit();
    }, 'padding: 6px 9px;');
    b.title = autoNow() ? 'Cancel this bookmark (deletes it)' : 'Stop editing';
    return b;
};

const startEdit = (rail, entry, shown) => {
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    rail.dataset.editing = '1';
    // Controls stay up while a rail is inside them (style.css), but the
    // idle timer that was already running still needs a nudge.
    try { window.scrayShowControlsNow?.(); } catch (e) {}
    if (shown.length === 1) { editTarget(rail, entry); return; }
    // A cluster: which one? Tapping a chip picks it instead of jumping.
    rail.replaceChildren();
    shown.forEach(e => {
        const chip = makeRailButton(bmText(e.bm), () => editTarget(rail, e),
            'flex-grow: 1; flex-shrink: 1; flex-basis: 0; overflow: hidden; text-overflow: ellipsis; font-weight: normal; outline: 1px dashed rgba(255,255,255,0.7); outline-offset: -2px;');
        chip.title = 'Edit this one';
        rail.appendChild(chip);
    });
    rail.appendChild(cancelBtn());
    rail.__place?.(shown.length * CHIP_PREFERRED_PX + shown.length * CHIP_GAP_PX + 30);
};

const editTarget = (rail, entry) => {
    if (!rail.isConnected) return;
    clearInterval(rail.__adjustTick);
    rail.replaceChildren();
    // Tapping the bookmark itself renames it (picker 14.14 / native 14.22):
    // the BM modal opens on the bookmarks page with its name open to edit.
    const nameBtn = makeRailButton(bmText(entry.bm), () => renameInModal(entry),
        'flex-grow: 1; flex-shrink: 1; flex-basis: 0; overflow: hidden; text-overflow: ellipsis; font-weight: normal; text-decoration: underline dotted; text-underline-offset: 2px;');
    nameBtn.title = 'Edit the name in the bookmarks window';
    rail.appendChild(nameBtn);
    // Funnel: the note's terms as a filter (picker 15.13 / native 15.9).
    const filterBtn = makeRailButton('', () => filterFrom(rail, entry),
        `flex-basis: ${RAIL_EDIT_BTN_PX}px; padding: 6px 0;`);
    filterBtn.innerHTML = FUNNEL_SVG;
    filterBtn.title = 'Filter by this bookmark';
    rail.appendChild(filterBtn);
    const adjust = makeRailButton('Adjust', () => adjustTo(entry), 'background: #007bff;');
    adjust.title = 'Move this bookmark to the playhead';
    // The label follows the playhead, so what Adjust will do is on the button.
    const tick = () => {
        if (!rail.isConnected) { clearInterval(rail.__adjustTick); return; }
        const t = window.plyrPlayer?.currentTime;
        if (typeof t === 'number' && !isNaN(t)) adjust.textContent = `Adjust \u2192 ${formatDuration(t * 1000)}`;
    };
    tick();
    rail.__adjustTick = setInterval(tick, 250);
    rail.appendChild(adjust);
    rail.appendChild(makeRailButton('Delete', () => confirmDelete(rail, entry), 'background: #dc3545;'));
    rail.appendChild(cancelBtn());
    rail.__place?.(RAIL_EDIT_WIDTH_PX + RAIL_EDIT_BTN_PX + CHIP_GAP_PX);
};

// ---- filter from a bookmark (picker 15.13 / native 15.9) ------------------------
// The funnel on the edit rail turns the bookmark's note into a filter. Its
// terms are scrayNoteKeywords - the note's own words, or its hand-filed
// keyword list - and they go into the keyword filter, the same set the NOTE
// cloud's keyword chips and the purple keyword pills use. One term applies
// straight away. Several become chips to tick; a tap anywhere off the rail
// confirms, and that tap does nothing else. ✕ goes back to the edit rail.
// A note with no keywords at all (stopwords only) filters by the mapped note
// itself instead, as a Notes pick.
const FUNNEL_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" '
    + 'style="display:block;margin:0 auto;pointer-events:none">'
    + '<path d="M3 4h18l-7 8.5V19l-4 2v-8.5z" fill="currentColor"/></svg>';
const FILTER_PICK_ON_BG = '#6f42c1';   // the NOTE cloud's picked colour

const applyNoteFilter = (kwOn, kwOff, noteName) => {
    const kw = window.scrayNoteKeywordFilter;
    if (kw) {
        kwOn.forEach(k => kw.add(k));
        kwOff.forEach(k => kw.delete(k));
    }
    if (noteName) window.scrayFacetFilters?.note?.add(noteName);
    // Clear all's guards: the list behind the player doesn't scroll, and the
    // random panel doesn't auto-open in landscape.
    window.scraySuppressScrollUntil = Date.now() + 1500;
    window.skipPanelAutoOpen = true;
    window.skipSearchScroll = true;
    if (typeof window.scrayRefreshFilters === 'function') window.scrayRefreshFilters();
};

const filterFrom = (rail, entry) => {
    if (!rail.isConnected) return;
    const raw = String(entry.bm.note || '').trim();
    const terms = (raw && typeof window.scrayNoteKeywords === 'function') ? window.scrayNoteKeywords(raw) : [];
    if (!terms.length) {
        const name = raw ? (window.scrayMapName ? window.scrayMapName('note', raw) : raw) : '';
        if (!name) { showPlayerFeedback('No note to filter by', 'top-left'); return; }
        leaveEdit();
        applyNoteFilter([], [], name);
        showPlayerFeedback(`Filter: ${name}`, 'top-left');
        return;
    }
    if (terms.length === 1) {
        leaveEdit();
        applyNoteFilter(terms, [], '');
        showPlayerFeedback(`Filter: ${terms[0]}`, 'top-left');
        return;
    }
    pickFilterTerms(rail, entry, terms);
};

const pickFilterTerms = (rail, entry, terms) => {
    clearInterval(rail.__adjustTick);
    rail.replaceChildren();
    // Terms already in the filter start ticked, so unticking one takes it off.
    const live = window.scrayNoteKeywordFilter || new Set();
    const wasOn = new Set(terms.filter(t => live.has(t)));
    const picked = new Set(wasOn);
    const paint = (b, t) => {
        const on = picked.has(t);
        b.style.background = on ? FILTER_PICK_ON_BG : 'rgba(0, 0, 0, 0.85)';
        b.style.outline = on ? 'none' : '1px dashed rgba(255,255,255,0.7)';
    };
    terms.forEach(t => {
        const b = makeRailButton(t, () => {
            if (picked.has(t)) picked.delete(t); else picked.add(t);
            paint(b, t);
        }, 'flex-grow: 1; flex-shrink: 1; flex-basis: 0; overflow: hidden; text-overflow: ellipsis; outline-offset: -2px;');
        b.title = `Filter by ${t}`;
        paint(b, t);
        rail.appendChild(b);
    });

    let done = false;
    const unbind = () => {
        document.removeEventListener('touchstart', outside, true);
        document.removeEventListener('mousedown', outside, true);
    };
    const finish = (commit) => {
        if (done) return;
        done = true;
        unbind();
        if (!commit) { editTarget(rail, entry); return; }
        const on = terms.filter(t => picked.has(t) && !wasOn.has(t));
        const off = terms.filter(t => !picked.has(t) && wasOn.has(t));
        leaveEdit();
        if (!on.length && !off.length) return;
        applyNoteFilter(on, off, '');
        const now = terms.filter(t => picked.has(t));
        showPlayerFeedback(now.length ? `Filter: ${now.join(', ')}` : `Filter off: ${off.join(', ')}`, 'top-left');
    };
    // Capture phase on document, so it hears the tap before Plyr, the markers
    // or the bar do - and swallows it, plus the touchend/click that follows,
    // so confirming never also plays, pauses or seeks.
    const outside = (e) => {
        if (!rail.isConnected) { unbind(); return; }   // the rail went some other way
        if (rail.contains(e.target)) return;
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        const follow = e.type === 'touchstart' ? 'touchend' : 'click';
        const eat = (ev) => { ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); };
        document.addEventListener(follow, eat, { capture: true, once: true });
        setTimeout(() => document.removeEventListener(follow, eat, true), 700);
        finish(true);
    };
    document.addEventListener('touchstart', outside, { capture: true, passive: false });
    document.addEventListener('mousedown', outside, true);

    const back = makeRailButton('\u2715', () => finish(false), 'padding: 6px 9px;');
    back.title = 'Back without filtering';
    rail.appendChild(back);
    rail.__place?.(Math.max(RAIL_EDIT_WIDTH_PX,
        terms.length * (80 + CHIP_GAP_PX) + RAIL_EDIT_BTN_PX));
};

const renameInModal = (entry) => {
    const v = window.currentPlayingVideo;
    if (!v || typeof window.showBookmarksModal !== 'function') return;
    // iOS only raises the keyboard for a focus made inside the tap itself,
    // and the modal's name box is drawn after the bookmarks have loaded -
    // long after the tap. So a hidden stand-in box takes focus NOW (keyboard
    // up), and the modal moves focus to the real box when it's drawn; iOS
    // keeps the keyboard up across that hand-over (picker 14.15 / native 14.23).
    document.getElementById('scrayKbProxy')?.remove();
    const proxy = document.createElement('input');
    proxy.type = 'text';
    proxy.id = 'scrayKbProxy';
    proxy.setAttribute('autocomplete', 'off');
    proxy.setAttribute('aria-hidden', 'true');
    // 16px or iOS zooms the page; fixed at the top so focusing it scrolls nothing.
    proxy.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; '
        + 'font-size: 16px; border: 0; padding: 0; margin: 0; pointer-events: none; z-index: -1;';
    document.body.appendChild(proxy);
    try { proxy.focus({ preventScroll: true }); } catch (e) { proxy.focus(); }
    // Never left behind: the modal removes it once its own box has focus.
    setTimeout(() => proxy.remove(), 5000);
    leaveEdit();
    window.showBookmarksModal(v, false, { editTime: entry.bm.time });
};

const confirmDelete = (rail, entry) => {
    if (!rail.isConnected) return;
    clearInterval(rail.__adjustTick);
    rail.replaceChildren();
    rail.appendChild(railLabel(`Delete ${bmText(entry.bm)}?`));
    rail.appendChild(makeRailButton('Yes', () => deleteBm(entry), 'background: #dc3545;'));
    rail.appendChild(makeRailButton('No', () => editTarget(rail, entry)));
    rail.__place?.(RAIL_EDIT_WIDTH_PX);
};

/** The bookmark in the live list: same object if it's still there, else same time and note. */
const findIndex = (list, bm) => {
    const i = list.indexOf(bm);
    if (i !== -1) return i;
    const ms = Math.round(bm.time * 1000);
    return list.findIndex(b => Math.round(b.time * 1000) === ms && (b.note || '') === (bm.note || ''));
};

const saveEdit = async (build, doneText, pendingText = 'Saving bookmark...') => {
    const v = window.currentPlayingVideo;
    if (!v || !Array.isArray(v.bookmarks) || typeof window.saveBookmarks !== 'function') return;
    const before = v.bookmarks.map(b => ({ ...b }));
    const next = build(v.bookmarks.map(b => ({ ...b })));
    if (!next) return;
    next.sort((a, b) => a.time - b.time);
    // native 15.85: something on screen the instant the rail goes - the save
    // takes a moment and the confirmation only comes once it lands. Replaced
    // in place by the confirmation below.
    const pend = window.scrayUndoToast?.pending?.(`\u23f3 ${pendingText}`);
    leaveEdit();
    v.bookmarks = next;
    // A detached tooltip soaks up saveBookmarks' own "saved" messages - the
    // undo toast below reports instead (same as the modal, 13.156).
    try {
        await window.saveBookmarks(v, document.createElement('div'));
    } catch (err) {
        console.error('Bookmark edit failed:', err);
        if (pend && pend.isConnected) {
            delete pend.dataset.pending;
            pend.textContent = '\u274c Save failed';
            pend.style.background = '#dc3545';
            setTimeout(() => pend.remove(), 2500);
        } else {
            window.showBookmarkConfirmation?.('\u274c Save failed', '#dc3545');
        }
        return;
    }
    if (typeof window.scrayUndoToast === 'function') {
        window.scrayUndoToast({
            html: doneText,
            className: 'bookmark-confirmation-tooltip',
            ms: 3900,   // doubled (picker 14.14 / native 14.22)
            onUndo: async () => {
                v.bookmarks = before.map(b => ({ ...b }));
                await window.saveBookmarks(v, document.createElement('div'));
            },
        });
    } else {
        window.showBookmarkConfirmation?.(doneText);
    }
};

const adjustTo = (entry) => {
    const t = window.plyrPlayer?.currentTime;
    if (typeof t !== 'number' || isNaN(t)) return;
    const ms = Math.round(t * 1000);
    const from = formatDuration(entry.bm.time * 1000);
    const to = formatDuration(t * 1000);
    saveEdit((list) => {
        const i = findIndex(list, entry.bm);
        if (i === -1) { showPlayerFeedback('Bookmark not found', 'top-left'); return null; }
        if (Math.round(list[i].time * 1000) === ms) { showPlayerFeedback('Already there - scrub first', 'top-left'); return null; }
        // The server keys bookmarks by time, so two at the same millisecond
        // would become one. Refuse rather than silently merge.
        if (list.some((b, j) => j !== i && Math.round(b.time * 1000) === ms)) {
            showPlayerFeedback(`A bookmark is already at ${to}`, 'top-left');
            return null;
        }
        list[i].time = ms / 1000;
        return list;
    }, `Bookmark moved ${from} \u2192 ${to}`, `Moving bookmark to ${to}...`);
};

const deleteBm = (entry) => {
    saveEdit((list) => {
        const i = findIndex(list, entry.bm);
        if (i === -1) { showPlayerFeedback('Bookmark not found', 'top-left'); return null; }
        list.splice(i, 1);
        return list;
    }, `Bookmark ${formatDuration(entry.bm.time * 1000)} deleted`, 'Deleting bookmark...');
};

// native 15.81: the Adjust on a save confirmation lands here - raise the rail
// for that bookmark and go straight to its edit view (what the pencil opens),
// so you scrub, then tap "Adjust -> time" to move it.
// Leave the edit view, keeping the bookmark as it is (picker 15.95 / native 15.112).
window.scrayLeaveBookmarkEdit = leaveEdit;
// Confirm the bookmark being edited at the playhead (picker 15.96 / native
// 15.113): moved there if the playhead has left it, kept where it is if not.
window.scrayRailConfirmAtPlayhead = () => {
    if (!raisedEntry || !isEditing()) return false;
    const t = window.plyrPlayer?.currentTime;
    if (typeof t !== 'number' || isNaN(t)) { leaveEdit(); return true; }
    if (Math.round(t * 1000) === Math.round(raisedEntry.bm.time * 1000)) { leaveEdit(); return true; }
    adjustTo(raisedEntry);
    return true;
};
// opts.auto: the edit view a save opened by itself - X cancels the bookmark
// and play confirms it (scrayAdjustBookmark).
window.scrayEditBookmarkOnRail = (time, note, opts) => {
    const ms = Math.round(time * 1000);
    const same = (e) => Math.round(e.bm.time * 1000) === ms;
    const entry = entries.find(e => same(e) && (e.bm.note || '') === (note || '')) || entries.find(same);
    if (!entry) return false;
    raise(entry);
    if (!raisedRail) return false;
    if (opts && opts.auto) raisedRail.dataset.autoAdjust = '1'; else delete raisedRail.dataset.autoAdjust;
    startEdit(raisedRail, entry, [entry]);
    return true;
};

entries.forEach(entry => {
    const { marker } = entry;

    // CRITICAL: Block the underlying progress bar's seek handlers from ever
    // firing when interacting with a marker - stop propagation on EVERY
    // pointer event, not just click, since the bar listens on mousedown
    // (desktop seek) and touchstart (mobile seek).
    marker.addEventListener('mousedown', (e) => e.stopPropagation());
    marker.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

    // First tap raises the rail so the note can be read; a second tap on the
    // SAME marker while that rail is still up jumps to it, the same as
    // tapping its chip. A tap on a different marker only switches the rail,
    // so reading around a cluster never seeks by accident.
    //
    // Acts on touchend, like the chips: handleDoubleTap on .plyr calls
    // preventDefault on a second touch inside 300ms, and iOS then drops the
    // synthesised click - which is exactly what a quick tap-tap would be.
    // A click that follows a handled touchend is the same tap, so it's
    // ignored - but only the click: a quick second TOUCH still counts, which
    // a plain time lock on both would have swallowed.
    let touchHandledAt = 0;
    const tapMarker = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (e.type === 'touchend') touchHandledAt = Date.now();
        else if (Date.now() - touchHandledAt < 600) return;
        if (railUpFor(entry)) {
            if (fadeTimer) clearTimeout(fadeTimer);
            raisedEntry = null;
            jumpTo(entry);
        } else {
            raise(entry);
        }
    };
    marker.addEventListener('touchend', tapMarker, { passive: false });
    marker.addEventListener('click', tapMarker);

    if (!isTouchDevice) {
        // Hovering past other markers on the way to the bar mustn't throw an
        // edit away.
        marker.addEventListener('mouseenter', () => { if (!isEditing()) raise(entry); });
    }
});

// Tapping the bar itself dismisses whatever is up.
if (isTouchDevice && !progressBar.dataset.bookmarkDisarmBound) {
    progressBar.dataset.bookmarkDisarmBound = 'true';
    progressBar.addEventListener('touchstart', (e) => {
        if (e.target.closest('.progress-bookmark-marker')) return;
        // Editing: the touch is the scrub Adjust is waiting for.
        if (document.getElementById(RAIL_ID)?.dataset.editing === '1') return;
        hideBookmarkRail();
    }, { passive: true });
}
}

// Export globally so bookmark modal can refresh markers after add/delete/save
window.renderBookmarkMarkers = renderBookmarkMarkers;

// Update permanent progress bar
let _lastLoggedDuration = null;
function updatePermanentProgressBar() {
// native 15.87: mid-scrub the finger's position, not the media's - see
// paintBar in scrayScrubSeek.
const current = (window.scrayScrubDisplayTime != null) ? window.scrayScrubDisplayTime : window.plyrPlayer.currentTime;
let duration = window.plyrPlayer.duration;
const rawDuration = duration;
if ((!duration || isNaN(duration) || duration <= 0) && window.currentPlayingVideo?.durationMs) {
    duration = window.currentPlayingVideo.durationMs / 1000;
}
if (duration !== _lastLoggedDuration) {
    _lastLoggedDuration = duration;
    console.log(`updatePermanentProgressBar: plyr.duration=${rawDuration}, currentPlayingVideo.durationMs=${window.currentPlayingVideo?.durationMs}, resolved duration=${duration}, current=${current}`);
}

if (duration && !isNaN(duration) && duration > 0) {
const percent = (current / duration) * 100;
const remaining = duration - current; // Calculate remaining time

const filled = document.querySelector('.permanent-progress-filled');
const timestamp = document.querySelector('.permanent-progress-timestamp');

if (filled) filled.style.width = `${percent}%`;
scrayShowBarPct(Math.max(0, Math.min(100, Math.floor(percent))));
if (timestamp) {
    // Show elapsed / remaining instead of elapsed / total
    timestamp.textContent = `${formatDuration(current * 1000)} / ${formatDuration(remaining * 1000)}`;
}
}
}

// ========================
// Clean up Plyr controls - remove progress bar and lower position
// ========================
function cleanupPlyrControls() {
const controls = document.querySelector('.plyr__controls');
if (!controls) return;

// Remove progress bar from controls
const progressBar = controls.querySelector('.plyr__progress');
if (progressBar) {
    progressBar.remove();
    console.log('✅ Removed progress bar from controls');
}

// Remove time displays from controls
const timeDisplays = controls.querySelectorAll('.plyr__time');
timeDisplays.forEach(time => time.remove());
console.log('✅ Removed time displays from controls');

// Position the control stack in fullscreen
// ⚙️ tweak FULLSCREEN_CONTROLS_BOTTOM_VH / FULLSCREEN_PROGRESS_BOTTOM_VH
applyFullscreenControlOffsets();
}

// Initialize permanent progress bar on ready — guarded so redundant
// 'ready'/'loadedmetadata' firings for the SAME video don't wipe an
// already-correct progress bar back to 0:00/0:00.
let _progressBarSetupForVideoId = null;
let _readyFireCount = 0;
window.plyrPlayer.on('ready', () => {
_readyFireCount++;
console.log(`'ready' event fired (count: ${_readyFireCount})`);
if (window.currentPlayingVideo?.oneDriveId !== _progressBarSetupForVideoId) {
    _progressBarSetupForVideoId = window.currentPlayingVideo?.oneDriveId;
    setupPermanentProgressBar();
} else {
    console.log('Skipping redundant progress bar rebuild (same video)');
}
cleanupPlyrControls();
console.log('Permanent progress bar ready');
});

// Hide timestamp when controls are hidden
window.plyrPlayer.on('controlshidden', () => {
if (!PROGRESS_TIMESTAMP_WITH_CONTROLS) return;   // ⚙️ see PROGRESS TIMESTAMP
const timestamp = document.querySelector('.permanent-progress-timestamp');
if (timestamp) timestamp.style.opacity = '0';
});

window.plyrPlayer.on('controlsshown', () => {
if (!PROGRESS_TIMESTAMP_WITH_CONTROLS) return;
const timestamp = document.querySelector('.permanent-progress-timestamp');
if (timestamp) timestamp.style.opacity = '1';
});

// Update on time change
window.updatePermanentProgressBar = updatePermanentProgressBar;   // native 15.87 - scrayScrubSeek paints mid-scrub
window.plyrPlayer.on('timeupdate', updatePermanentProgressBar);

// =========================================================
// TRANSITION HOLD - keep the loading overlay AND the control bar up for
// the whole of a video change, not just the first couple of seconds.
//
// Three separate things were taking them away mid-load:
//   1. Plyr auto-hides the controls ~2s after play() is called. `paused`
//      goes false the instant play() is invoked, long before a large file
//      has buffered, so the idle-hide timer runs during the load.
//   2. Setting .source makes Plyr soft-destroy and rebuild .plyr__controls.
//      Every button we add ourselves - X, H<, >, stop, rotate, bookmark and
//      the rest - was only re-attached on 'loadedmetadata', which doesn't
//      fire until the browser has enough of the file to know its duration.
//      So for the whole first stretch of the load the bar is there but has
//      none of the buttons you'd actually want to press.
//   3. The FLS title bar and frame-step group fade with
//      .plyr--hide-controls, so they went with the controls.
//
// While the hold is on, body carries .scray-video-loading and the CSS rules
// added to style.css pin all of it open. Plyr's own timer still runs
// underneath - we override the RESULT rather than fighting the timer, which
// would flicker the bar every couple of seconds.
// =========================================================

// ⚙️ Hard ceiling (ms). If 'playing' never arrives - stalled source, a
// format the decoder silently rejects - the hold releases anyway rather
// than pinning the controls open for the rest of the session.
const VIDEO_LOAD_HOLD_MAX_MS = 90000;
let videoLoadHoldTimer = null;

function scrayShowControlsNow() {
    // 15.218: MPFS with the controls put away by a tap - a new video loading doesn't bring them back.
    if (!mpfsControlsPinned && scrayMpfsControlsMode() && (!window.plyrPlayer?.paused || mpfsWaiting)) return;
    document.querySelector('.plyr')?.classList.remove('plyr--hide-controls');
    try { window.plyrPlayer?.toggleControls?.(true); } catch (e) {}
}

function beginVideoLoadHold() {
    window.scrayVideoLoading = true;
    document.body.classList.add('scray-video-loading');
    clearTimeout(videoLoadHoldTimer);
    videoLoadHoldTimer = setTimeout(endVideoLoadHold, VIDEO_LOAD_HOLD_MAX_MS);
    scrayShowControlsNow();
}

function endVideoLoadHold() {
    clearTimeout(videoLoadHoldTimer);
    videoLoadHoldTimer = null;
    window.scrayVideoLoading = false;
    // Deferred while the hold was on - settle on the real state now.
    if (typeof updatePlayerStateClass === 'function') updatePlayerStateClass();
    document.body.classList.remove('scray-video-loading');
}

// Called from playVideoInline / resetVideoInline / showVideoError, which are
// outside createPlayerElement's scope - hence the window handles.
window.beginVideoLoadHold = beginVideoLoadHold;
window.endVideoLoadHold = endVideoLoadHold;

// Plyr has finished rebuilding the control bar by the time 'loadstart'
// fires, so put the custom buttons back NOW instead of waiting for
// 'loadedmetadata'. Every attach* function bails early if its button is
// already present, so the existing 'loadedmetadata' pass stays harmless.
window.plyrPlayer.on('loadstart', window.scrayRebuildPlayerControls = () => {
    // Order matters. cleanupPlyrControls strips Plyr's built-in progress bar
    // and time readouts, so doing it BEFORE the buttons go on means the bar
    // is laid out once instead of rendering wide and then reflowing as each
    // change lands - which is what the rapid rebuild flicker was.
    cleanupPlyrControls();
    attachStopButton();
    attachPIPButton();
    attachOverflowControls(); // ... = the player overflow (native fullscreen, zoom capture)
    attachManualRotateButton();
    attachFlsToMpfsButton();
    attachScrollLockButton();
    attachRandomVideoButton();
    attachRandomBookmarkButton();
    attachHistorySequenceButton();
    attachPlayNextButton();
    attachBasketQuickButton();
    attachBookmarkQuickButton();
    attachVlcButton();
    window.scrayApplyPlayerControls?.(); // Settings > Player controls (scray-player-controls.js)
    attachFrameStepButtons();
    // The rebuilt bar comes back with none of FLS's inline rotation styles -
    // including the z-index that lifts it above the reload mask - so it can
    // look like it vanished. Re-style it the moment it exists.
    if (manualRotationActive) applyManualRotationStyles();
    scrayShowControlsNow();
});

// The new video is on screen - let everything behave normally again.
// 'error' covers the load that never gets there.
// ⚙️ How long the bar stays up AFTER playback actually starts. Releasing on
// 'playing' made it vanish at the exact moment the picture appeared, which
// read as a glitch; this lets it sit there and then fade on Plyr's own
// 0.4s transition instead.
const CONTROLS_LINGER_AFTER_PLAY_MS = 1000;

window.plyrPlayer.on('playing', () => {
    // Reusing the hold timer on purpose - beginVideoLoadHold clears it, so a
    // new request during the linger cancels this cleanly.
    clearTimeout(videoLoadHoldTimer);
    videoLoadHoldTimer = setTimeout(endVideoLoadHold, CONTROLS_LINGER_AFTER_PLAY_MS);
});
window.plyrPlayer.on('error', endVideoLoadHold);
// Green "loaded" segments on the bar for a streaming video (native 15.12).
window.plyrPlayer.on('timeupdate', updateBufferedProgress);
window.plyrPlayer.on('canplay', () => window.scrayApplyPendingStartAt?.('canplay'));

// Pause-menu gate. The six circles in .plyr-frame-step-group are only
// available while the video is actually paused, so the paused state is
// mirrored onto the body for CSS to key off. Nothing else's visibility
// rules are touched - every other element keeps the rules it already had.
// native 15.79: style.css no longer hides the circles on this class - they follow
// the controls/title (.plyr--hide-controls) now. The class is kept for anything
// else that keys off it.
function scraySyncPausedClass() {
    const paused = !window.plyrPlayer || !!window.plyrPlayer.paused;
    document.body.classList.toggle('scray-paused', paused);
}
window.scraySyncPausedClass = scraySyncPausedClass;
// native 15.81: the controls coming up is a cheap moment to re-check the cluster's seat.
window.plyrPlayer.on('controlsshown', () => scrayPlaceBmCluster());
// 'play' fires the instant togglePlay() is called, which is what makes the
// circles vanish immediately rather than waiting for the first decoded frame.
['play', 'playing', 'pause', 'ended', 'emptied', 'loadedmetadata'].forEach(evt => {
    window.plyrPlayer.on(evt, scraySyncPausedClass);
});
scraySyncPausedClass();

// Recreate on source change (new video loaded)
let _loadedMetadataFireCount = 0;
window.plyrPlayer.on('loadedmetadata', () => {
_loadedMetadataFireCount++;
console.log(`'loadedmetadata' event fired (count: ${_loadedMetadataFireCount})`);
if (window.currentPlayingVideo?.oneDriveId !== _progressBarSetupForVideoId) {
    _progressBarSetupForVideoId = window.currentPlayingVideo?.oneDriveId;
    setupPermanentProgressBar(); //  Also calls renderBookmarkMarkers() internally
} else {
    // Full rebuild skipped (same video), but still re-render markers - this
    // is the fix for markers silently never appearing: 'ready' can fire
    // before duration is known for scray-video:// sources, so the earlier
    // setupPermanentProgressBar() call may have run renderBookmarkMarkers()
    // before duration was available and silently drawn nothing. Redrawing
    // here (cheap - just clears and rebuilds marker elements) catches the
    // case where duration is now finally ready.
    console.log('Skipping redundant progress bar rebuild (same video) - re-rendering bookmark markers only');
    renderBookmarkMarkers();
}
setTimeout(cleanupPlyrControls, 100); // Delay to ensure Plyr is ready

//  Reapply forced-landscape rotation styles here too - covers the
// window between source-set and playback where video-wrapper/video/
// progress bar can lose their inline styles.
if (manualRotationActive) {
    applyManualRotationStyles();
}
});

// Update controls + progress bar position when entering/exiting fullscreen
window.plyrPlayer.on('enterfullscreen', () => {
setTimeout(applyFullscreenControlOffsets, 100);
// native 15.221: line up the next videos straight away on entering MPFS (TT, ⛶), not only at the next play.
if (typeof scrayMpfsPrepareSoon === 'function') scrayMpfsPrepareSoon(400);
});

window.plyrPlayer.on('exitfullscreen', () => {
clearFullscreenControlOffsets();
console.log('✅ Reset controls + progress bar position on fullscreen exit');
});

// ========================
// Dynamic Keyboard Shortcuts for Player
// ========================
let keyboardShortcutsInitialized = false; // ✅ Prevent duplicate listeners

function setupPlayerKeyboardShortcuts() {
// Check if config is loaded
if (!window.playerKeyboardShortcuts || !Array.isArray(window.playerKeyboardShortcuts)) {
    console.warn('Player keyboard shortcuts config not loaded');
    return;
}

// ✅ Only initialize once
if (keyboardShortcutsInitialized) {
    // console.log('Keyboard shortcuts already initialized');
    return;
}

// Build a key map for quick lookup
const keyMap = new Map();
window.playerKeyboardShortcuts.forEach(shortcut => {
    if (shortcut.key) {
        const normalizedKey = shortcut.key.toLowerCase();
        if (!keyMap.has(normalizedKey)) {
            keyMap.set(normalizedKey, []);
        }
        keyMap.get(normalizedKey).push(shortcut);
    }
});

document.addEventListener('keydown', (e) => {
    // Only trigger when player exists
    if (!window.plyrPlayer) return;
    
    const activeTag = document.activeElement.tagName.toLowerCase();
    const isEditable = document.activeElement.isContentEditable;
    
    // Don't interfere with text inputs
    if (activeTag === 'input' || activeTag === 'textarea' || isEditable) return;
    
    // Don't interfere if Select2 dropdown is open
    if ($('.select2-container--open').length) return;
    
    const player = window.plyrPlayer;
    
    // Only work if video is loaded (except for stop action)
    if (!player.duration && e.key.toLowerCase() !== 's') return;
    
    // Normalize the key
    let keyPressed = e.key;
    if (keyPressed === ' ') keyPressed = 'space';
    const normalizedKey = keyPressed.toLowerCase();
    
    // Check if this key has any shortcuts
    const shortcuts = keyMap.get(normalizedKey);
    if (!shortcuts || shortcuts.length === 0) return;
    
    // Execute all shortcuts for this key
    shortcuts.forEach(shortcut => {
        executeShortcut(shortcut, player, e);
    });
});

keyboardShortcutsInitialized = true; // ✅ Mark as initialized
console.log('Keyboard shortcuts initialized');
}

// ⚙️ Frame-step keyboard shortcuts: N = previous frame, O = next frame.
// Tap = single frame step. Hold = continuous frame-by-frame stepping,
// mirroring the mobile frame-step buttons' tap/hold behavior exactly
// (reuses the same FRAME_STEP_DURATION / FRAME_HOLD_DELAY_MS /
// FRAME_HOLD_INTERVAL_MS constants). Implemented as its own keydown/keyup
// pair rather than going through the generic shortcut table above, since
// that table has no concept of "held" - and browser key-repeat timing
// isn't reliable/tunable enough to use directly.
let frameStepKeyboardInitialized = false;

function setupFrameStepKeyboardShortcuts() {
    if (frameStepKeyboardInitialized) return;

    const keyState = {
        n: { active: false, timeout: null, interval: null },
        o: { active: false, timeout: null, interval: null }
    };

    function stepFrame(direction, multiplier = 1) {
        if (!window.plyrPlayer || !window.plyrPlayer.duration) return;

        if (!window.plyrPlayer.paused) {
            window.plyrPlayer.pause();
        }

        const newTime = Math.max(
            0,
            Math.min(window.plyrPlayer.duration, window.plyrPlayer.currentTime + (direction * FRAME_STEP_DURATION * multiplier))
        );
        window.plyrPlayer.currentTime = newTime;

        if (typeof showPlayerFeedback === 'function') {
            const speedSuffix = multiplier > 1 ? ` (${multiplier}x)` : '';
            const label = direction > 0 ? `+1 frame${speedSuffix}` : `-1 frame${speedSuffix}`;
            showPlayerFeedback(`${label} (${formatDuration(newTime * 1000)})`, direction > 0 ? 'top-right' : 'top-left');
        }
    }

    // Shared across both frame-step buttons: releasing a hold and starting
    // a new one within FRAME_HOLD_SPEEDUP_WINDOW_MS doubles the stepping
    // speed (capped at FRAME_HOLD_MAX_MULTIPLIER). Waiting longer resets
    // it back to 1x on the next hold.
    const holdSpeedState = { multiplier: 1, lastReleaseTime: 0 };

    function clearKeyTimers(state) {
        clearTimeout(state.timeout);
        state.timeout = null;
        if (state.interval) {
            clearInterval(state.interval);
            state.interval = null;
        }
    }

    document.addEventListener('keydown', (e) => {
        if (!window.plyrPlayer) return;

        const activeTag = document.activeElement.tagName.toLowerCase();
        const isEditable = document.activeElement.isContentEditable;
        if (activeTag === 'input' || activeTag === 'textarea' || isEditable) return;
        if ($('.select2-container--open').length) return;
        if (!window.plyrPlayer.duration) return;

        const key = e.key.toLowerCase();
        if (key !== 'n' && key !== 'o') return;

        e.preventDefault();

        const state = keyState[key];
        if (state.active) return; // ignore browser's own key-repeat

        state.active = true;
        const direction = key === 'n' ? -1 : 1;

        stepFrame(direction); // tap step
        state.timeout = setTimeout(() => {
            state.interval = setInterval(() => stepFrame(direction), FRAME_HOLD_INTERVAL_MS);
        }, FRAME_HOLD_DELAY_MS);
    });

    document.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (key !== 'n' && key !== 'o') return;

        const state = keyState[key];
        clearKeyTimers(state);
        state.active = false;
    });

    frameStepKeyboardInitialized = true;
    console.log('Frame-step keyboard shortcuts initialized (N = prev frame, O = next frame)');
}

function executeShortcut(shortcut, player, event) {
let feedbackMsg = '';
let feedbackPosition = 'top-left';

switch(shortcut.action) {
    case 'playPause':
        event.preventDefault();
        // ✅ Read state BEFORE toggling
        const willBePaused = !player.paused;
        player.togglePlay();
        feedbackMsg = shortcut.feedback(willBePaused);
        break;
        
    case 'rewind':
        event.preventDefault();
        player.currentTime = Math.max(0, player.currentTime - shortcut.seconds);
        feedbackMsg = shortcut.feedback(player.currentTime);
        feedbackPosition = 'top-left';
        break;
        
    case 'forward':
        event.preventDefault();
        player.currentTime = Math.min(player.duration, player.currentTime + shortcut.seconds);
        feedbackMsg = shortcut.feedback(player.currentTime);
        feedbackPosition = 'top-right';
        break;
        
    case 'speedDecrease':
        event.preventDefault();
        player.speed = Math.max(0.25, player.speed - shortcut.step);
        feedbackMsg = shortcut.feedback(player.speed);
        break;
        
    case 'speedIncrease':
        event.preventDefault();
        player.speed = Math.min(2, player.speed + shortcut.step);
        feedbackMsg = shortcut.feedback(player.speed);
        feedbackPosition = 'top-right';
        break;
        
    case 'speedReset':
        event.preventDefault();
        player.speed = 1;
        feedbackMsg = shortcut.feedback();
        break;
        
    case 'volumeUp':
        event.preventDefault();
        player.volume = Math.min(1, player.volume + (shortcut.step / 100));
        feedbackMsg = shortcut.feedback(player.volume);
        feedbackPosition = 'top-right';
        break;
        
    case 'volumeDown':
        event.preventDefault();
        player.volume = Math.max(0, player.volume - (shortcut.step / 100));
        feedbackMsg = shortcut.feedback(player.volume);
        break;
        
    case 'mute':
        event.preventDefault();
        // ✅ Read state BEFORE toggling
        const willBeMuted = !player.muted;
        player.muted = willBeMuted;
        feedbackMsg = shortcut.feedback(willBeMuted);
        break;
        
    case 'jumpToPercent':
        event.preventDefault();
        player.currentTime = (player.duration * shortcut.percent) / 100;
        feedbackMsg = shortcut.feedback();
        break;
        
    case 'jumpToStart':
        event.preventDefault();
        player.currentTime = 0;
        feedbackMsg = shortcut.feedback();
        break;
        
    case 'jumpToEnd':
        event.preventDefault();
        player.currentTime = player.duration;
        feedbackMsg = shortcut.feedback();
        feedbackPosition = 'top-right';
        break;
        
    case 'fullscreen':
        event.preventDefault();
        player.fullscreen.toggle();
        // ✅ Use timeout to read state after toggle
        setTimeout(() => {
            const msg = shortcut.feedback(player.fullscreen.active);
            if (msg) showPlayerFeedback(msg, feedbackPosition);
        }, 100);
        return; // ✅ Don't show feedback immediately
        
    case 'exitFullscreen':
        if (player.fullscreen.active) {
            event.preventDefault();
            player.fullscreen.exit();
            feedbackMsg = shortcut.feedback();
        }
        break;
        
    case 'stop':
        event.preventDefault();
        if (window.inlineVideoPlayer) {
            window.inlineVideoPlayer.stop();
        }
        feedbackMsg = shortcut.feedback();
        break;
        
    default:
        console.warn(`Unknown shortcut action: ${shortcut.action}`);
        return;
}

// Show feedback if message exists
if (feedbackMsg) {
    showPlayerFeedback(feedbackMsg, feedbackPosition);
}
}

// Initialize shortcuts after Plyr is ready
window.plyrPlayer.on('ready', () => {
setupPlayerKeyboardShortcuts();
setupFrameStepKeyboardShortcuts(); // N/O frame-step keys (desktop)
setupMpfsSwipeExit(); // MPFS: swipe up for the next video, down for the last, down the left strip to exit (native 15.287)
enableAnywhereScrubbing();
attachStopButton();
attachPIPButton(); // Add PIP button
attachOverflowControls(); // ... = the player overflow (native fullscreen, zoom capture)
attachManualRotateButton(); // Add manual rotate-to-landscape button
attachFlsToMpfsButton(); // Add FLS -> MPB-fullscreen button (FLS only)
attachScrollLockButton(); // Add scroll-lock button (manual rotation only)
attachRandomVideoButton(); //  Add random-video quick-action button
attachRandomBookmarkButton(); //  Add random-bookmark quick-action button
attachHistorySequenceButton(); //  Add play-through-history quick-action button
attachPlayNextButton(); //  Add play-next quick-action button
attachBasketQuickButton(); //  Add basket quick-view button
attachBookmarkQuickButton(); //  Add bookmark quick-add button
attachVlcButton();
window.scrayApplyPlayerControls?.(); // Settings > Player controls (scray-player-controls.js)
attachFrameStepButtons(); // Add frame-by-frame step buttons
// Frame-step columns removed - the left half is now jog-scrub and triple-tap
// territory. attachColumnFrameStepZones is left defined but uncalled.
updatePlayerStateClass();
});

// === Disable Plyr's double-click fullscreen toggle ===
const plyrElement = document.querySelector('.plyr');
try {
    plyrElement.removeEventListener('dblclick', window.plyrPlayer.toggleFullscreen);
} catch (err) {
    console.warn('Could not remove Plyr dblclick listener', err);
}
plyrElement.addEventListener('dblclick', e => e.stopPropagation(), true);

// === State detection helper ===
function detectPlayerState() {
    const isLandscape = window.matchMedia('(orientation: landscape)').matches;
    const isFullscreen = window.plyrPlayer?.fullscreen?.active || false;
    const isMini = container.classList.contains('mini-player');

    let stateClass = '';
    if (isLandscape) {
        if (isFullscreen) stateClass = 'landscape-fullscreen';
        else if (isMini) stateClass = 'landscape-mini';
        else stateClass = 'landscape-inline';
    } else {
        if (isFullscreen) stateClass = 'portrait-fullscreen';
        else if (isMini) stateClass = 'portrait-mini';
        else stateClass = 'portrait-inline';
    }
    return stateClass;
}

/**
 * In Native's in-app browser the address bar and toolbar collapse as you
 * scroll. A fullscreen surface does not scroll - it fills the web view - so
 * there is no gesture left to collapse them with, and entering one handed the
 * chrome straight back because the page sits at offset 0. FLS and MPFS
 * therefore say so, and the browser holds them out of the way until we leave.
 *
 * A no-op anywhere else: desktop has no bridge, and Native's own web view has
 * the real ScrayBridge, which has no chromeLock and no chrome to lock.
 */
let scrayChromeLockState = null;
let scrayChromeLockWarned = false;

/**
 * 13.74: this used to read the single state label passed in by
 * updatePlayerStateClass, which turned out to be the wrong source. That
 * function returns early while an FLS video is still loading, MPFS does not
 * always arrive through it, and detectPlayerState() only reports
 * '*-fullscreen' when Plyr itself says it is fullscreen. The body classes are
 * what every one of those paths actually sets, so ask them instead.
 */
function scrayWantsChromeLock() {
    const c = document.body.classList;
    return c.contains('fullscreen-active')
        || c.contains('manual-rotate-landscape')
        || c.contains('portrait-fullscreen')
        || c.contains('landscape-fullscreen');
}

function scraySyncBrowserChrome(force) {
    const want = scrayWantsChromeLock();
    if (!force && want === scrayChromeLockState) return;
    scrayChromeLockState = want;

    const lock = window.ScrayBridge && window.ScrayBridge.chromeLock;
    if (typeof lock !== 'function') {
        // Said once, and only when it would have mattered: an older build of
        // the in-app browser has the collapse-on-scroll but not the lock.
        if (want && !scrayChromeLockWarned && window.SCRAY_IN_APP_BROWSER) {
            scrayChromeLockWarned = true;
            console.warn('[chrome] fullscreen, but this browser has no chromeLock - the app needs rebuilding');
        }
        return;
    }
    try {
        console.log('[chrome] lock', want);
        Promise.resolve(lock.call(window.ScrayBridge, want)).catch((err) => {
            console.warn('[chrome] the browser refused the lock:', err);
        });
    } catch (err) {
        console.warn('[chrome] could not ask the browser to collapse:', err);
    }
}

// Every route into and out of a fullscreen surface ends in a body class
// change, so watching that catches all of them - including the ones that
// never reach updatePlayerStateClass.
(function watchChromeLock() {
    const start = () => {
        try {
            new MutationObserver(() => scraySyncBrowserChrome(false))
                .observe(document.body, { attributes: true, attributeFilter: ['class'] });
        } catch (err) {
            console.warn('[chrome] no class observer; the explicit calls still cover most of it:', err);
        }
        scraySyncBrowserChrome(true);
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
})();

function updatePlayerStateClass() {
    // While an FLS video is loading, the browser drops real fullscreen for a
    // stretch of the load - so detectPlayerState() reports 'portrait-inline'
    // and the body gets re-labelled mid-transition. That re-docks the player
    // to its small inline box while .fullscreen-active is still hiding
    // everything around it, which is the black screen. The exitfullscreen
    // teardown is already deferred for exactly this reason (see
    // handleExitFullscreenCleanup); this defers the body label that goes with
    // it. endVideoLoadHold recomputes the state as soon as the load is done.
    if (window.scrayVideoLoading && manualRotationActive) return;
    const stateClass = detectPlayerState();
    document.body.classList.remove(
        'portrait-fullscreen', 'portrait-inline', 'portrait-mini',
        'landscape-fullscreen', 'landscape-inline', 'landscape-mini'
    );
    if (stateClass) document.body.classList.add(stateClass);
    window.currentPlayerState = stateClass;
    // Fullscreen means the in-app browser's chrome stays out of the way.
    scraySyncBrowserChrome(false);
    // Every surface change funnels through here - fullscreen enter and exit,
    // orientation, FLS on and off - so this is the one place that catches all
    // of them for the zoom. No-op unless the mode actually changed.
    window.scrayZoomOnModeChange?.();
    // console.log('Player state:', stateClass);

    // Entering fullscreen mid-video doesn't re-run rebuildVideoInfoDisplay,
    // so the bar would sit empty until the next track. This covers every
    // fullscreen enter/exit and orientation change in one place.
    if (typeof window.syncVideoTitleBar === 'function') window.syncVideoTitleBar();
}

window.addEventListener('resize', updatePlayerStateClass);

// Backstop for the double-tap-to-seek selection. The CSS above covers the
// subtree, but WebKit ignores user-select on the <video> element itself in a
// few paths, so clear anything that still lands inside the player before the
// callout bar can attach to it. selectionchange only fires when a selection
// actually changes and this bails immediately on collapsed ones, so it costs
// nothing during normal playback.
document.addEventListener('selectionchange', () => {
    const sel = document.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const node = sel.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!el) return;
    // Anchored on a page-level ancestor, not the player - checking for the
    // player subtree here was the reason the long-press case got through.
    // This list must stay in step with the selectable-surface block in
    // style.css. The CSS decides whether a selection can START; this decides
    // whether it is allowed to SURVIVE. A container named in one and not the
    // other gives you a selection that appears and is wiped a frame later,
    // which is exactly how the modals behaved before this line was widened.
    if (el.closest(
        'input, textarea, [contenteditable="true"], #inlineConsole, .allow-select, ' +
        '.basket-json-modal, .file-operation-modal, .score-modal-overlay, ' +
        '.tag-selection-overlay, .search-pill-popup, [role="dialog"], ' +
        '#scrayBugOverlay, #scraySettingsOverlay, #playerBasketModal, ' +
        '#changelogOverlay, #folderPopup, #searchPillPopup, ' +
        '#video-error-overlay, #download-error-overlay'
    )) return;
    sel.removeAllRanges();
});

window.addEventListener('orientationchange', () => {
  setTimeout(() => {
      if (container.classList.contains('mini-player')) {
          const isPortrait = window.matchMedia("(orientation: portrait)").matches;
          
          if (isPortrait) {
              container.style.top = "auto";
              container.style.left = "10px";
              container.style.right = "auto";
              container.style.bottom = "115px";
          } else {
              container.style.top = "auto";
              container.style.left = "10px";
              container.style.right = "auto";
              container.style.bottom = "80px";
          }
      }
      updatePlayerStateClass();
      computeBottomDock();
  }, 200);
});

window.plyrPlayer.on('enterfullscreen', () => {
document.body.classList.add('fullscreen-active');

// Check device and orientation
const isLandscape = window.matchMedia("(orientation: landscape)").matches;
const isMobile = window.innerWidth <= 1024;

console.log(`Entering fullscreen - Landscape: ${isLandscape}, Mobile: ${isMobile}, Video orientation: ${window.currentVideoOrientation}`);

// ✅ UNIFIED: Remove ALL squeeze constraints when entering fullscreen
document.body.style.width = '';
document.body.style.maxWidth = '';
document.body.style.overflow = '';
document.body.style.overflowX = '';
document.body.style.position = '';
document.body.style.minHeight = '';

// ✅ CRITICAL: Force touch-action on player container
const playerContainer = document.getElementById('inlineVideoContainer');
if (playerContainer) {
playerContainer.style.touchAction = 'manipulation';
playerContainer.style.pointerEvents = 'auto';
}

// ✅ Mobile landscape: specific fullscreen behavior
if (isMobile && isLandscape) {
 // Apply rotation for portrait videos
 if (window.currentVideoOrientation === 'P') {
     document.body.classList.add('rotate-portrait-video');
     
     const videoElement = document.querySelector('#inlineVideoPlayer');
     const videoWrapper = document.querySelector('.plyr__video-wrapper');
     
     if (videoElement) {
         videoElement.style.transform = 'rotate(-90deg)';
         videoElement.style.transformOrigin = 'center center';
         videoElement.style.width = '100vh';
         videoElement.style.height = '100vw';
         videoElement.style.maxWidth = '100vh';
         videoElement.style.maxHeight = '100vw';
         console.log('✅ Applied rotation to video element via JS');
     }
     
     if (videoWrapper) {
         videoWrapper.style.display = 'flex';
         videoWrapper.style.alignItems = 'center';
         videoWrapper.style.justifyContent = 'center';
         videoWrapper.style.overflow = 'hidden';
     }
 }
 
 // Allow scrolling (for seeking gestures)
 document.body.style.overflow = 'auto';
 document.body.style.overflowX = 'hidden';
 document.body.style.minHeight = '150vh';
 
} else if (isMobile && !isLandscape) {
 // Portrait: lock scrolling
 document.body.style.overflow = 'hidden';
 document.body.style.position = 'fixed';
 document.body.style.width = '100%';
}

updatePlayerStateClass();
computeBottomDock(); // Undock while fullscreen is active
// ✅ Guarantee the docked px width/height are gone even if
// computeBottomDock() early-returned (keyboard + search-pill state),
// otherwise a narrow video stays squeezed to the dock's width.
releaseDockedVideoFit();

// ⚙️ Position controls + progress bar (FULLSCREEN_*_BOTTOM_VH constants)
setTimeout(applyFullscreenControlOffsets, 100);
});

// The real exitfullscreen work, split out so it can be skipped during a
// reload and replayed later if the re-entry never happened.
//
// ⚠️ The mask helpers that pair with this (beginFullscreenReload /
// endFullscreenReload) deliberately live at TOP LEVEL, just above
// playVideoInline - NOT here. Everything in this block is scoped inside
// createPlayerElement(), so anything declared here is invisible to
// playVideoInline, which is exactly where those helpers get called from.
function handleExitFullscreenCleanup() {
 document.body.classList.remove('fullscreen-active');
    // ADD THIS: Remove rotation class
document.body.classList.remove('rotate-portrait-video');
resetManualRotation(); // Reset manual landscape rotation on exit

 document.body.style.overflow = '';
 document.body.style.position = '';
 document.body.style.width = '';

 updatePlayerStateClass();
 computeBottomDock(); // Re-dock now that fullscreen has ended
 
 // Desktop: scroll video player to top with 5px buffer
 if (window.innerWidth >= 769) {
     const container = document.getElementById('inlineVideoContainer');
     if (container) {
         const yOffset = -5; // 5px buffer from top
         const y = container.getBoundingClientRect().top + window.pageYOffset + yOffset;
         window.scrollTo({ top: y, behavior: 'smooth' });
         console.log('Scrolled to video player after exiting fullscreen');
     }
 }
}

// ✅ Exposed so the top-level mask helpers can replay this teardown if
// fullscreen never comes back after a reload.
window.handleExitFullscreenCleanup = handleExitFullscreenCleanup;

window.plyrPlayer.on('exitfullscreen', () => {
    if (window.fullscreenReloadActive) {
        // Transient exit caused by the source swap - we're going straight
        // back in, so leave the layout exactly as it is.
        window.fullscreenExitCleanupDeferred = true;
        console.log('Suppressed fullscreen teardown (source reload in progress)');
        return;
    }
    handleExitFullscreenCleanup();
    scrayMpfsLeft();          // native 15.282: the preloads and any wait go with it
});

// Add flag to prevent rapid toggling
let miniPlayerTransitioning = false;
let miniPlayerManuallyDismissed = false;

function enterMiniPlayer() {
if (miniPlayerTransitioning) return;
miniPlayerTransitioning = true;

container.classList.add('mini-player');
document.body.classList.remove('no-scroll');
updatePlayerStateClass();
computeBottomDock(); // Undock while mini-player is active

if (!container.querySelector('.mini-close-btn')) {
    const closeBtn = document.createElement('button');
    closeBtn.className = 'mini-close-btn';
    closeBtn.textContent = '×';
    closeBtn.title = 'Close mini player';
    closeBtn.onclick = exitMiniPlayer;
    container.appendChild(closeBtn);
}

// Desktop: position at bottom of column 1
if (window.innerWidth >= 769) {
    // CSS handles positioning
    setTimeout(() => { miniPlayerTransitioning = false; }, 300);
    return;
}

// Mobile: existing positioning logic
const isPortrait = window.matchMedia("(orientation: portrait)").matches;
if (isPortrait) {
  container.style.top = "auto";
  container.style.left = "10px";
  container.style.right = "auto";
  container.style.bottom = "115px";
} else {
  container.style.top = "auto";
  container.style.left = "10px";
  container.style.right = "auto";
  container.style.bottom = "80px";
}

setTimeout(() => { miniPlayerTransitioning = false; }, 300);
}

function exitMiniPlayer() {
   if (miniPlayerTransitioning) return;
   miniPlayerTransitioning = true;

   container.classList.remove('mini-player');

   const closeBtn = container.querySelector('.mini-close-btn');
   if (closeBtn) closeBtn.remove();
   updatePlayerStateClass();
   computeBottomDock(); // Re-dock now that mini-player has closed
 
   // Mark as manually dismissed to prevent reactivation
   miniPlayerManuallyDismissed = true;

   setTimeout(() => { miniPlayerTransitioning = false; }, 300);
}

let checkMiniPlayerTimeout = null;

function isElementFullyOutOfView(el, tolerancePx = 0) {
   const rect = el.getBoundingClientRect();
   return rect.bottom <= tolerancePx;
}

function isElementFullyInView(el, tolerancePx = 100) {
   const rect = el.getBoundingClientRect();
   return rect.top >= 0 && rect.top <= tolerancePx;
}

function checkMiniPlayerToggle() {
   if (!window.plyrPlayer) return;
   if (miniPlayerTransitioning) return;
   if (window.plyrPlayer.paused) return;
   
   // Don't reactivate if user manually dismissed it
   if (miniPlayerManuallyDismissed) return;

   // Disable mini-player on desktop for index.html
   const isDesktop = window.innerWidth >= 769;
   const isIndexPage = window.location.pathname.includes('index.html') || 
                       window.location.pathname === '/' || 
                       window.location.pathname.endsWith('/');

   if (isDesktop && isIndexPage) {
       return; // Don't activate mini-player on desktop index.html
   }

   // Disable mini-player on mobile portrait - video is anchored to top instead (via checkStickyAnchorToggle)
   const isMobilePortrait = window.innerWidth <= 768 && window.matchMedia('(orientation: portrait)').matches;
   if (isMobilePortrait) {
       return; // JS-driven anchor positioning handles this instead of mini-player
   }

    if (checkMiniPlayerTimeout) {
        clearTimeout(checkMiniPlayerTimeout);
    }

    checkMiniPlayerTimeout = setTimeout(() => {
        const fullyOut = isElementFullyOutOfView(container, 100);
        
        if (!window.plyrPlayer.fullscreen.active && 
            !window.plyrPlayer.paused &&
            !container.classList.contains('mini-player')) {
            
            if (fullyOut) {
                enterMiniPlayer();
            }
        }
    }, 250);
}

document.addEventListener('scroll', () => {
   // Reset dismiss flag if user scrolls back to inline player
   if (miniPlayerManuallyDismissed && isElementFullyInView(container)) {
       miniPlayerManuallyDismissed = false;
       console.log('Player back in view - mini-player can activate again');
   }
   
   checkMiniPlayerToggle();
}, { passive: true });
document.addEventListener('scroll', checkMiniPlayerToggle, { passive: true });
window.addEventListener('resize', checkMiniPlayerToggle, { passive: true });
window.addEventListener('resize', computeBottomDock, { passive: true });

// Recompute bottom dock heights when in-app browser chrome / on-screen keyboard changes viewport
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', computeBottomDock, { passive: true });
}

// Loading overlay
const loadingOverlay = document.createElement('div');
loadingOverlay.id = 'plyr-loading-overlay';
loadingOverlay.textContent = 'Loading...';
container.querySelector('.plyr').appendChild(loadingOverlay);

window.plyrPlayer.on('progress', (event) => {
updateBufferedProgress();   // native 15.12
const buffered = event.detail.plyr.media.buffered;
if (buffered && buffered.length) {
    const loadedSeconds = buffered.end(buffered.length - 1);
    const totalSeconds = window.plyrPlayer.duration || 0;
    const percent = totalSeconds ? Math.round((loadedSeconds / totalSeconds) * 100) : 0;
    const progressLabel = (window.currentLoadingLabel
        ? `<div style="font-size: 0.65rem; opacity: 0.9; margin-bottom: 4px; color: #ff9800; font-weight: bold;">${window.currentLoadingLabel}</div>`
        : '') + scrayLoadingBookmarkLine();
    if (window.currentLoadingPath) {
        loadingOverlay.innerHTML = `
            ${progressLabel}
            <div style="font-size: 0.65rem; opacity: 0.8; margin-bottom: 4px;">Loading from: ${window.currentLoadingPath} &mdash; ${percent}%</div>
            <div style="font-size: 0.9rem; font-weight: bold;">${window.currentLoadingDiamond || ''}${window.currentLoadingFilename || ''}</div>
        `;
    } else {
        loadingOverlay.innerHTML = `
            ${progressLabel}
            <div style="font-size: 0.9rem; font-weight: bold;">Loading: ${window.currentLoadingDiamond || ''}${window.currentLoadingFilename || ''} &mdash; ${percent}% buffered</div>
        `;
    }
}
});

window.plyrPlayer.on('playing', () => { loadingOverlay.style.display = 'none'; });
window.plyrPlayer.on('error', () => {
    loadingOverlay.style.display = 'none';
    // Local files skip refreshVideoBeforeUse entirely, so a row whose file is
    // gone from disk failed SILENTLY — the scray-video:// request simply never
    // resolved. Route it to the same overlay OneDrive 404s use, which now
    // carries a "Remove from list" button for exactly this case.
    // MEDIA_ERR_DECODE (3) is excluded: that's a real file the decoder can't
    // handle (MKV, VC-1), and calling it "not found" would be a lie.
    try {
        const v = window.currentPlayingVideo;
        const isLocal = v && (v.driveId === "local" || (v.accountKey || "").startsWith("local::"));
        const code = window.plyrPlayer?.media?.error?.code;
        // native 15.247: a video that won't play goes to VLC (scrayVlcFallback,
        // which also covers the refusals that only show on the <source>). The
        // not-found box is for what VLC can't take either.
        if (/\.(mp4|m4v|mov|webm)$/i.test(v?.filename || '') && window.ScrayBridge?.vlcPlay) return;
        if (isLocal && code !== 3 && typeof window.showFileNotFoundError === 'function') {
            window.showFileNotFoundError(v);
        }
    } catch {}
});

// --- Mini-player + Gesture Logic ---
let touchStartY = null;
let touchEndY = null;
let lastTapTimeMini = 0;
let enteredFullscreenFromMini = false; // ✅ Track if we entered from mini-player

function onTouchStart(e) {
touchStartY = e.touches ? e.touches[0].clientY : e.clientY;
}

function onTouchEnd(e) {
touchEndY = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
const deltaY = touchEndY - touchStartY;

if (!window.plyrPlayer.fullscreen.active && container.classList.contains('mini-player')) {
    const now = Date.now();
    if (now - lastTapTimeMini < 300) {
        // Check if we're on mobile and in landscape
        const isLandscape = window.matchMedia('(orientation: landscape)').matches;
        const isMobile = window.innerWidth <= 768;
        
        if (isLandscape && isMobile) {
            // ✅ Mobile landscape: EXIT mini-player FIRST, then enter fullscreen
            exitMiniPlayer();
            
            setTimeout(() => {
                if (window.plyrPlayer?.fullscreen) {
                    try { 
                        window.plyrPlayer.fullscreen.enter();
                    } catch (err) {
                        console.warn('Could not enter fullscreen', err);
                    }
                }
            }, 100);
        } else {
            // Other modes: exit mini-player and scroll to inline
            exitMiniPlayer();
            setTimeout(() => {
                container.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 100);
        }
        touchStartY = null;
        touchEndY = null;
        return;
    }
    lastTapTimeMini = now;
}

touchStartY = null;
touchEndY = null;
}

// === Portrait flick to move mini-player corners ===
let flickStartX = null, flickStartY = null;

container.addEventListener('touchstart', e => {
    if (!container.classList.contains('mini-player')) return;
    const t = e.touches[0];
    flickStartX = t.clientX;
    flickStartY = t.clientY;
}, { passive: true });

container.addEventListener('touchend', e => {
    if (!container.classList.contains('mini-player')) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - flickStartX;
    const dy = t.clientY - flickStartY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const threshold = 50;
    const isPortrait = window.matchMedia("(orientation: portrait)").matches;

    if (!isPortrait) return;

    if (absDx > threshold || absDy > threshold) {
        if (absDx > absDy) {
            if (dx > 0) {
                container.style.left = "auto";
                container.style.right = "10px";
            } else {
                container.style.left = "10px";
                container.style.right = "auto";
            }
        } else {
            if (dy > 0) {
                container.style.top = "auto";
                container.style.bottom = "10px";
            } else {
                container.style.top = "10px";
                container.style.bottom = "auto";
            }
        }
    }
});

container.addEventListener('touchstart', onTouchStart, { passive: true });
container.addEventListener('touchend', onTouchEnd);


// Anywhere scrubbing & stop button
// enableAnywhereScrubbing() deliberately NOT called here - the 'ready'
// handler further up already calls it. Running it twice attached a second
// set of touchstart/touchmove scrub listeners to the same wrapper, and the
// second one's scrayScrubSeek.begin() cleared the resume the first had just
// armed - so the video stayed paused after a scrub.
window.plyrPlayer.on('ready', () => {
attachStopButton();
updatePlayerStateClass();
});
window.plyrPlayer.on('loadedmetadata', () => {
attachStopButton();
attachPIPButton(); // Re-attach PIP button on new video
attachOverflowControls(); // ... = the player overflow (native fullscreen, zoom capture)
attachManualRotateButton(); // Re-attach manual rotate button on new video
attachFlsToMpfsButton(); // Re-attach FLS -> MPFS button on new video
attachScrollLockButton(); // Re-attach scroll-lock button on new video
attachRandomVideoButton(); //  Re-attach random-video button on new video
attachRandomBookmarkButton(); //  Re-attach random-bookmark button on new video
attachHistorySequenceButton(); //  Re-attach play-through-history button on new video
attachPlayNextButton(); //  Re-attach play-next button on new video
attachBasketQuickButton(); //  Re-attach basket quick-view button on new video
attachBookmarkQuickButton(); //  Re-attach bookmark quick-add button on new video
attachVlcButton();
window.scrayApplyPlayerControls?.(); // Settings > Player controls (scray-player-controls.js)
// Deferred start point (bookmark rows, and anything else that wants to open
// part-way in). loadedmetadata is the earliest the duration is known, so it is
// the first attempt - the helper handles the case where the media accepts the
// seek and then snaps back because it is not seekable yet.
// A new source starts at 100%. Carrying a zoom across into a differently
// shaped video would land the viewport somewhere arbitrary.
window.scrayZoomReset?.();
window.scrayApplyPendingStartAt?.('loadedmetadata');
attachFrameStepButtons(); // Re-attach frame-step buttons on new video
// (frame-step columns removed)
computeBottomDock(); // ✅ Player height may have changed for the new video
});

// ---- Bookmark circles stand aside for a double-tap seek (native 15.92) ----
// A double tap to seek (-/+ 3 / 10 / 30) often lands its second tap - or the
// next pair's first - on a BM or quick-note circle, because the first tap
// brought the controls up under the finger. The circle ate the tap: a
// bookmark saved or the modal opened, and no seek. While a double tap may be
// under way, body.scray-seek-tapping makes the bookmark circles see-through
// (style.css), so the tap reaches the picture and finishes the seek.
// ⚙️ SCRAY_BM_GUARD_TAP_MS  - after any tap on the picture: the double-tap
//                             window (300ms) plus a little slack.
// ⚙️ SCRAY_BM_GUARD_SEEK_MS - after a seek double tap: long enough for the
//                             next pair to start, so repeated seeking runs on.
const SCRAY_BM_GUARD_TAP_MS = 350;
const SCRAY_BM_GUARD_SEEK_MS = 800;
let scrayBmGuardUntil = 0;
let scrayBmGuardTimer = null;
function scrayGuardBmCircles(ms) {
    const until = Date.now() + ms;
    if (until <= scrayBmGuardUntil) return;   // never cut a longer guard short
    scrayBmGuardUntil = until;
    document.body.classList.add('scray-seek-tapping');
    clearTimeout(scrayBmGuardTimer);
    scrayBmGuardTimer = setTimeout(() => {
        document.body.classList.remove('scray-seek-tapping');
    }, ms);
}

// Double-tap gesture handler - works in ALL modes (inline and fullscreen)
function setupDoubleTapHandler() {
 let lastTap = 0;

 // ⚙️ Triple tap in the FLS left third opens the bookmark modal.
 // Zone-scoped on purpose: the count resets whenever a tap lands outside
 // that third, so a stray tap elsewhere can't accumulate into a phantom
 // triple. 400ms between taps rather than 300 - three taps is a slower,
 // more deliberate gesture than two.
 const TRIPLE_TAP_MS = 400;
 let tripleCount = 0;
 let tripleLast = 0;
 window.scraySuppressControlsToggle = false;

 // ⚙️ The left third is now split into three vertical zones, so the tracker
 // carries WHICH zone the taps landed in rather than a bare boolean. All
 // three taps must land in the SAME zone - drifting between zones resets
 // the count, so a sloppy gesture can never fire the wrong modal.
 // Returns the zone name on the third tap, otherwise null.
 let tripleZone = null;

 const trackTripleTap = (zone) => {
     const now = Date.now();
     if (!zone || zone !== tripleZone || now - tripleLast > TRIPLE_TAP_MS) {
         tripleCount = zone ? 1 : 0;
         tripleLast = zone ? now : 0;
         tripleZone = zone || null;
         window.scraySuppressControlsToggle = !!zone;
         return null;
     }
     tripleCount += 1;
     tripleLast = now;
     // Suppress Plyr's show/hide toggle mid-sequence, otherwise the controls
     // flash on and off between taps. If single taps ever stop revealing the
     // controls on the left, this flag is where to look.
     window.scraySuppressControlsToggle = true;
     if (tripleCount >= 3) {
         tripleCount = 0;
         tripleLast = 0;
         tripleZone = null;
         window.scraySuppressControlsToggle = false;
         return zone;
     }
     return null;
 };
 window.scrayTrackTripleTap = trackTripleTap;

 // The score picker (.score-context-menu) has no FLS awareness of its own -
 // it positions itself at raw event coordinates and never rotates, unlike
 // the basket and bookmark modals which both branch on
 // body.manual-rotate-landscape. A touchend also carries no clientX/clientY
 // (only changedTouches), so left alone the menu would land at 0,0 and read
 // sideways in forced landscape. Centre it and rotate it to match.
 const openScoreModalForCurrentVideo = () => {
     const v = window.currentPlayingVideo;
     if (!v || typeof window.showVideoScoringModal !== 'function') return;

     window.showVideoScoringModal(v, {
         clientX: window.innerWidth / 2,
         clientY: window.innerHeight / 2
     });

     const menu = document.querySelector('.score-context-menu');
     if (!menu) return;

     const place = () => {
         menu.style.top = '50%';
         menu.style.left = '50%';
         menu.style.transform = document.body.classList.contains('manual-rotate-landscape')
             ? 'translate(-50%, -50%) rotate(90deg)'
             : 'translate(-50%, -50%)';
     };
     place();
     // showVideoScoringModal nudges left/top in its own setTimeout(0) when
     // the menu overflows. Ours is queued after it, so ours wins.
     setTimeout(place, 0);
 };
 
 // Handler function that can be attached to any element
 const handleDoubleTap = function(e) {
     // Lifting two pinch fingers fires two touchends in quick succession.
     // Neither is a tap, and neither should feed the double/triple counters.
     if (window.scrayZoomBlocksGestures?.()) {
         lastTap = 0;
         tripleCount = 0;
         return;
     }
     // native 15.282: nor is the end of an MPFS swipe. Two quick ones land well inside the double-tap window,
     // and the second was taken for a double tap: it paused, jumped or left fullscreen, and the swipe was lost.
     if (document.body.classList.contains('scray-mpfs-swiping')) {
         lastTap = 0;
         tripleCount = 0;
         return;
     }
     const isMiniPlayer = document.getElementById('inlineVideoContainer')?.classList.contains('mini-player');
     
     // Skip if mini-player
     if (isMiniPlayer) return;
     
     const now = Date.now();

     // This tap may be the first of a double tap - keep the bookmark circles
     // out of the way of the second (native 15.92).
     scrayGuardBmCircles(SCRAY_BM_GUARD_TAP_MS);

     // Every tap feeds the triple counter, before the double-tap gate.
     {
         const tEl = e.currentTarget;
         const tRect = tEl.getBoundingClientRect();
         const remap = manualRotationActive
             ? remapForManualRotation(e.changedTouches[0].clientX, e.changedTouches[0].clientY, tRect)
             : null;
         const tX = remap ? remap.x : (e.changedTouches[0].clientX - tRect.left);
         const tW = remap ? remap.width : tRect.width;
         const tY = remap ? remap.y : (e.changedTouches[0].clientY - tRect.top);
         const tH = remap ? remap.height : tRect.height;
         const inFlsLeftThird = isForcedOrRealLandscapeMobile()
             && window.innerWidth <= 1024
             && tX < tW / 3;

         // ⚙️ The old top/middle/bottom split is gone - basket, bookmark
         // and score all live on the pause-menu circles now. The whole left
         // third is one zone, and a triple tap anywhere in it jumps to the
         // next bookmark. tY/tH are left computed above deliberately: they
         // cost nothing and re-splitting this zone later needs them back.
         // ⚙️ Retired (picker 13.161 / native 13.159): next bookmark is a
         // DOUBLE tap in the top half of the left third now, and the bottom
         // half switches to MPFS - see the landscape branch of handleDoubleTap.
         // A triple here would have to wait out the double, so there is no
         // zone left to track. inFlsLeftThird stays computed for re-use.
         void inFlsLeftThird;
         const flsZone = null;

         const firedZone = window.scrayTrackTripleTap?.(flsZone);
         if (firedZone) {
             e.stopPropagation();
             e.preventDefault();
             lastTap = 0;
             window.scrayNextBookmark?.();
             return;
         }
     }

     const tapLength = now - lastTap;
     if (tapLength < 300 && tapLength > 0) {
         e.stopPropagation();
         e.preventDefault();
         // A bookmark circle waiting to act stands down (picker 15.95 / native 15.112).
         window.scrayLastDoubleTapAt = now;
         
         // Get rect from the actual element being tapped (works in both inline and fullscreen)
         const targetElement = e.currentTarget;
         const rect = targetElement.getBoundingClientRect();
         const tapX = e.changedTouches[0].clientX - rect.left; // Relative to element
         const tapY = e.changedTouches[0].clientY - rect.top;  // Relative to element

         // If manually rotated, convert the raw screen tap into what it
         // would be in genuine landscape mode before doing any zone math
         const rotationRemap = manualRotationActive
             ? remapForManualRotation(e.changedTouches[0].clientX, e.changedTouches[0].clientY, rect)
             : null;
         const effTapX = rotationRemap ? rotationRemap.x : tapX;
         const effTapY = rotationRemap ? rotationRemap.y : tapY;
         const effRect = rotationRemap ? { width: rotationRemap.width, height: rotationRemap.height } : rect;
   
         // Check if we're in landscape mobile mode (real, or forced via manual rotation)
         const isLandscape = isForcedOrRealLandscapeMobile();
         const isMobile = window.innerWidth <= 1024;
         const isPortrait = !isLandscape;
   
         // LANDSCAPE MOBILE: vertical thirds.
         //   Left   (0-33%)   triple tap -> bookmark modal (no double-tap action)
         //   Middle (33-66%)  double tap -> play/pause
         //   Right  (66-100%) split into two sixths:
         //        left sixth  = minus seeks, right sixth = plus seeks
         //        vertical thirds, top to bottom: 30s / 10s / 3s
if (isLandscape && isMobile) {
    const thirdW = effRect.width / 3;
    const inLeftThird   = effTapX < thirdW;
    const inMiddleThird = effTapX >= thirdW && effTapX < thirdW * 2;

    if (inLeftThird) {
        // ⚙️ Two halves, as seen in landscape (picker 13.161 / native 13.159).
        // Was the triple-tap zone for next bookmark.
        //   TOP    -> MPFS: leaves FLS for plain portrait fullscreen, the
        //             same as the rotate button while fullscreen is on
        //   BOTTOM -> next bookmark (what the triple tap did)
        // Swapped round in native 13.192 / picker 13.191 - next bookmark was
        // on top. The split is drawn by .fls-tap-split in the guides.
        if (effTapY >= effRect.height / 2) {
            window.scrayNextBookmark?.();
        } else if (typeof window.toggleManualRotation === 'function' && manualRotationActive) {
            window.toggleManualRotation();
        }
        return;
    }

    if (inMiddleThird) {
        const willBePaused = !window.plyrPlayer.paused;
        window.plyrPlayer.togglePlay();
        showPlayerFeedback(willBePaused ? '⏸ Paused' : '▶ Playing');
        return;
    }

    // RIGHT THIRD: two sixths side by side, three tiers tall.
    const intoRight = (effTapX - thirdW * 2) / thirdW;   // 0..1 across the third
    const isMinus = intoRight < 0.5;
    const vFrac = effTapY / effRect.height;
    const amount = vFrac < (1 / 3) ? 30 : vFrac < (2 / 3) ? 10 : 3;
    const delta = isMinus ? -amount : amount;

    window.plyrPlayer.currentTime = Math.max(
        0, Math.min(window.plyrPlayer.duration, window.plyrPlayer.currentTime + delta)
    );
    scrayGuardBmCircles(SCRAY_BM_GUARD_SEEK_MS);
    showPlayerFeedback(
        `${delta > 0 ? '+' : '−'}${amount}s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`
    );
    return;
}

// eslint-disable-next-line no-constant-condition
if (false) {
} else {
    // ✅ MPB: four vertical quarters.
    //   Q1 (0-25%)   mode: MPFS in its top half, FLS in its bottom half
    //   Q2 (25-50%)  play/pause  <- deliberate dead space in the middle,
    //                               so there's somewhere safe to double-tap
    //   Q3 (50-75%)  minus seeks (-3 / -10 / -30, bottom to top)
    //   Q4 (75-100%) plus seeks  (+3 / +10 / +30, bottom to top)
    // The seek pair used to occupy the middle and right THIRDS; squeezing
    // them into the right half is what frees Q2 up.
    // ⚙️ MPFS confines every double-tap gesture to a horizontal BAND: ceiling
    // a third of the way down, floor just above the pause-menu circles.
    // Outside the band a double tap does nothing at all. MPB keeps the full
    // height - it has no circles and far less room to give away.
    //
    // MPFS_BAND_BOTTOM_PX MUST stay in step with style.css: it is the circles'
    // bottom offset (118px) plus their height (34px), and the MPFS guide
    // overlay is bounded by the same two numbers. Change one, change all three.
    const MPFS_BAND_TOP_FRAC = 1 / 3;
    const MPFS_BAND_BOTTOM_PX = 152;

    // manualRotationActive is already false on this branch - FLS takes the
    // landscape path above - so portrait-fullscreen alone identifies MPFS.
    const inMpfs = document.body.classList.contains('portrait-fullscreen');

    const bandTop = inMpfs ? effRect.height * MPFS_BAND_TOP_FRAC : 0;
    const bandBottom = inMpfs
        ? Math.max(bandTop + 1, effRect.height - MPFS_BAND_BOTTOM_PX)
        : effRect.height;

    if (effTapY < bandTop || effTapY > bandBottom) return;

    const q1 = effRect.width / 4;
    const q2 = effRect.width / 2;
    const q3 = (effRect.width / 4) * 3;
    // Tiers divide THE BAND, not the picture - move the band without this and
    // the 30/10/3 boundaries stay behind. In MPB the band is the full height,
    // so intoBand === effTapY and this reduces to what it was.
    const bandH = bandBottom - bandTop;
    const intoBand = effTapY - bandTop;
    const topThird = bandH / 3;
    const bottomThird = (bandH / 3) * 2;
    
    if (effTapX < q1) {
        // Q1 is the MODE zone - the one zone here that changes what surface
        // you are on rather than what the video is doing.
        if (!inMpfs) {
            // MPB (13.76): two horizontal halves, and you choose.
            //   TOP    -> MPFS, plain portrait fullscreen
            //   BOTTOM -> FLS, forced landscape
            // Until now this was a single zone whose destination was picked
            // FOR you from the video's own shape - portrait clips to MPFS,
            // landscape clips to FLS - on the reasoning that rotating a
            // portrait frame into a landscape box only letterboxes it. True,
            // but it also meant a portrait clip could not reach FLS from the
            // picture at all. Naming the half says which you want, so the
            // shape rule is gone with it.
            //
            // intoBand and bandH are the full picture in MPB (the band is
            // MPFS-only), so this halves what you can actually see.
            if (intoBand < bandH / 2) {
                window.plyrPlayer.fullscreen.enter();
                showPlayerFeedback('⛶ Fullscreen', 'top-left');
            } else if (typeof window.toggleManualRotation === 'function') {
                window.toggleManualRotation();
                showPlayerFeedback('↻ Landscape fullscreen', 'top-left');
            } else {
                // No rotate path on this build: ordinary fullscreen beats
                // a tap that does nothing.
                window.plyrPlayer.fullscreen.enter();
                showPlayerFeedback('⛶ Fullscreen', 'top-left');
            }
        } else {
            // MPFS: still one zone, still shape-aware. There is only one
            // surface left to move to from here, and the band has already
            // taken most of this zone's height - halving what remains would
            // make both targets too small to hit.
            //  - Landscape video: across to FLS, which is the whole reason
            //    the rotate path exists on a portrait-locked phone.
            //  - Portrait video: back out. Rotating a portrait frame into a
            //    landscape box only letterboxes it; ↻ can go back on the MPFS bar
            //    (Settings > Player controls) if that is what you want.
            const isPortraitVideo = window.currentVideoOrientation === 'P';

            if (!isPortraitVideo && typeof window.toggleManualRotation === 'function') {
                window.toggleManualRotation();
            } else if (window.plyrPlayer.fullscreen.active) {
                window.plyrPlayer.fullscreen.exit();
                showPlayerFeedback('⛶ Exit Fullscreen', 'top-left');
            } else {
                window.plyrPlayer.fullscreen.enter();
                showPlayerFeedback('⛶ Enter Fullscreen', 'top-left');
            }
        }
    } else if (effTapX < q2) {
        // Q2: play/pause. No vertical sub-split - the whole point of this
        // strip is that it's a large, forgiving target you can hit without
        // aiming, so slicing it into thirds would defeat it.
        if (window.plyrPlayer.paused) {
            window.plyrPlayer.play();
            showPlayerFeedback('▶ Play', 'top-left');
        } else {
            window.plyrPlayer.pause();
            showPlayerFeedback('⏸ Pause', 'top-left');
        }
    } else if (effTapX > q3) {
        scrayGuardBmCircles(SCRAY_BM_GUARD_SEEK_MS);
        // Q4: plus seeks, 3 vertical sections (bottom to top: +3s, +10s, +30s)
        if (intoBand > bottomThird) {
            // Bottom section: +3s
            window.plyrPlayer.currentTime = Math.min(window.plyrPlayer.duration, window.plyrPlayer.currentTime + 3);
            showPlayerFeedback(`+3s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-right');
        } else if (intoBand > topThird) {
            // Middle section: +10s
            window.plyrPlayer.currentTime = Math.min(window.plyrPlayer.duration, window.plyrPlayer.currentTime + 10);
            showPlayerFeedback(`+10s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-right');
        } else {
            // Top section: +30s
            window.plyrPlayer.currentTime = Math.min(window.plyrPlayer.duration, window.plyrPlayer.currentTime + 30);
            showPlayerFeedback(`+30s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-right');
        }
    } else {
        scrayGuardBmCircles(SCRAY_BM_GUARD_SEEK_MS);
        // Q3: minus seeks, 3 vertical sections (bottom to top: -3s, -10s, -30s)
        if (intoBand > bottomThird) {
            // Bottom section: -3s
            window.plyrPlayer.currentTime = Math.max(0, window.plyrPlayer.currentTime - 3);
            showPlayerFeedback(`-3s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-left');
        } else if (intoBand > topThird) {
            // Middle section: -10s
            window.plyrPlayer.currentTime = Math.max(0, window.plyrPlayer.currentTime - 10);
            showPlayerFeedback(`-10s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-left');
        } else {
            // Top section: -30s
            window.plyrPlayer.currentTime = Math.max(0, window.plyrPlayer.currentTime - 30);
            showPlayerFeedback(`-30s (${formatDuration(window.plyrPlayer.currentTime * 1000)})`, 'top-left');
        }
    }
}
     }
     
     lastTap = now;
 };
  
  // ✅ Attach to inline player initially
  const plyrWrapper = document.querySelector('.plyr');
  if (plyrWrapper) {
      plyrWrapper.addEventListener('touchend', handleDoubleTap);
      console.log('✅ Double-tap handler attached to inline player');
  }
  
  // ✅ Re-attach when entering fullscreen
window.plyrPlayer.on('enterfullscreen', () => {
setTimeout(() => {
    // Attach to fullscreen element AND video wrapper for redundancy
    const fullscreenPlyr = document.querySelector('.plyr--fullscreen');
    const fullscreenWrapper = document.querySelector('.plyr--fullscreen .plyr__video-wrapper');
    
    if (fullscreenPlyr) {
        fullscreenPlyr.addEventListener('touchend', handleDoubleTap);
        console.log('✅ Double-tap handler attached to fullscreen player');
    }
    
    if (fullscreenWrapper) {
        fullscreenWrapper.addEventListener('touchend', handleDoubleTap);
        console.log('✅ Double-tap handler also attached to video wrapper');
    }
    
    // ✅ Log touch-action to verify it's not blocked
    if (fullscreenPlyr) {
        const computedStyle = window.getComputedStyle(fullscreenPlyr);
        console.log('Fullscreen touch-action:', computedStyle.touchAction);
    }
}, 500); // ✅ Increased from 200ms to 500ms - give fullscreen more time to stabilize
});
  
  // ✅ Re-attach when exiting fullscreen
  window.plyrPlayer.on('exitfullscreen', () => {
      setTimeout(() => {
          const inlinePlyr = document.querySelector('.plyr:not(.plyr--fullscreen)');
          if (inlinePlyr) {
              inlinePlyr.addEventListener('touchend', handleDoubleTap);
              console.log('✅ Double-tap handler re-attached to inline player');
          }
      }, 200);
  });
}

// ✅ Initialize double-tap handling
setupDoubleTapHandler();

// Prevent pinch-zoom
container.addEventListener('gesturestart', (e) => { e.preventDefault(); });
container.addEventListener('gesturechange', (e) => { e.preventDefault(); });
container.addEventListener('gestureend', (e) => { e.preventDefault(); });
container.addEventListener('touchmove', (e) => {
if (e.scale && e.scale !== 1) e.preventDefault();
}, { passive: false });
}  // ← This closes the `if (!container)` block

// ✅ ADD THIS SECTION HERE (outside the if block, but inside the function)
let videoInfo = document.getElementById("currentVideoInfo");
if (!videoInfo) {
videoInfo = document.createElement("div");
videoInfo.id = "currentVideoInfo";
videoInfo.className = "current-video-info";
container.insertAdjacentElement("afterend", videoInfo);
console.log("✅ Video info display created");
}

}  // ← This closes the `createPlayerElement()` function



// ========================
// Show error overlay - red box on dark transparent background
// ========================
function showVideoError(message, video = null) {
// A load that ends in an error is over - release the hold, or the
// loading overlay stays pinned behind the error panel.
window.endVideoLoadHold?.();
// ✅ On mobile, use fullscreen overlay for better visibility
const isMobile = window.innerWidth <= 768;

let overlay;
if (isMobile) {
    // Create or reuse fullscreen overlay
    overlay = document.getElementById('video-error-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'video-error-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            padding: 20px;
            box-sizing: border-box;
        `;
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = '';
    overlay.style.display = 'flex';
    overlay.style.background = 'rgba(0, 0, 0, 0.8)';
} else {
    // Desktop: use the player's loading overlay
    overlay = document.getElementById('plyr-loading-overlay');
    if (!overlay) return;
    overlay.innerHTML = '';
    overlay.style.display = 'block';
    overlay.style.background = 'rgba(0,0,0,0.7)';
}

overlay.style.color = 'white';
overlay.style.padding = isMobile ? '0' : '20px';
overlay.style.textAlign = 'center';
overlay.style.cursor = 'default';
overlay.style.pointerEvents = 'auto';
if (!isMobile) {
    overlay.style.maxWidth = '90%';
}

// Create RED content box
const contentDiv = document.createElement('div');
contentDiv.style.cssText = `
    background: #c80000;
    color: white;
    padding: 30px;
    border-radius: 8px;
    max-width: 90%;
    text-align: center;
    box-shadow: 0 4px 20px rgba(0,0,0,0.5);
`;

// Create message text
const messageDiv = document.createElement('div');
messageDiv.textContent = `Error: ${message}`;
messageDiv.style.marginBottom = '15px';
messageDiv.style.fontSize = '1rem';
messageDiv.style.lineHeight = '1.4';
contentDiv.appendChild(messageDiv);

// ✅ Try to identify the account from the video object
let msalAccount = null;
if (video && video.accountKey) {
    const [accountIdStored] = video.accountKey.split("::");
    msalAccount = msalInstance.getAllAccounts().find(acc => 
        acc.homeAccountId === accountIdStored
    );
}

// If we have an account, offer re-authentication
if (msalAccount) {
    const buttonContainer = document.createElement('div');
    buttonContainer.style.display = 'flex';
    buttonContainer.style.gap = '10px';
    buttonContainer.style.justifyContent = 'center';
    buttonContainer.style.marginTop = '15px';
    
    const reAuthBtn = document.createElement('button');
    reAuthBtn.textContent = 'Sign In Again';
    reAuthBtn.style.cssText = `
        background: white;
        color: #c80000;
        border: none;
        padding: 10px 20px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
        font-weight: bold;
        pointer-events: auto;
    `;
    
    reAuthBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        e.preventDefault();
        
        console.log('Re-auth button clicked for playback');
        reAuthBtn.disabled = true;
        reAuthBtn.textContent = 'Signing in...';
        reAuthBtn.style.opacity = '0.6';
        
        try {
            const result = await msalInstance.acquireTokenPopup({
                account: msalAccount,
                scopes: ["Files.Read.All", "Sites.Read.All"]
            });
            
            console.log('Re-auth successful:', result);
            
            // Update the account token in storage
            const accountInfo = accountsData.find(acc => acc.accountId === msalAccount.homeAccountId);
            if (accountInfo) {
                accountInfo.token = result.accessToken;
                saveAccountsToStorage();
            }
            
            overlay.style.display = 'none';           
                        
            // ✅ AUTO-RETRY: Automatically replay the video instead of showing alert
            if (video) {
            console.log('Auto-retrying video playback after successful re-auth');
            // Small delay to ensure overlay is fully dismissed
            setTimeout(async () => {
                const context = currentListContext || null;
                const index = currentVideoIndex !== null ? currentVideoIndex : null;
                await playVideoInline(video, context, index);
            }, 100);
            } else {
            alert('Sign-in successful!');
            }
        } catch (popupErr) {
            console.error('Re-auth popup failed:', popupErr);
            messageDiv.textContent = `Error: Sign-in failed - ${popupErr.message || 'Please try again'}`;
            reAuthBtn.disabled = false;
            reAuthBtn.textContent = 'Try Again';
            reAuthBtn.style.opacity = '1';
        }
    });
    
    const dismissBtn = document.createElement('button');
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.style.cssText = `
        background: transparent;
        color: white;
        border: 2px solid white;
        padding: 10px 20px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
        pointer-events: auto;
    `;
    
    dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        
        console.log('Dismiss button clicked');
        overlay.style.display = 'none';
    });
    
    buttonContainer.appendChild(reAuthBtn);
    buttonContainer.appendChild(dismissBtn);
    contentDiv.appendChild(buttonContainer);
    
} else {
    // No account identified - just add dismiss button
    const dismissBtn = document.createElement('button');
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.style.cssText = `
        background: white;
        color: #c80000;
        border: none;
        padding: 10px 20px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
        font-weight: bold;
        margin-top: 15px;
        pointer-events: auto;
    `;
    
    dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        
        console.log('Dismiss button clicked');
        overlay.style.display = 'none';
    });
    
    contentDiv.appendChild(dismissBtn);
    
    // Auto-hide after 8 seconds
    setTimeout(() => {
        if (overlay.style.display !== 'none') {
            overlay.style.display = 'none';
        }
    }, 8000);
}

overlay.appendChild(contentDiv);

// Click outside to dismiss
overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
        overlay.style.display = 'none';
    }
});
}


// ========================
// Show file not found overlay
// ========================
function showFileNotFoundError(video = null) {
   // A local file has no OneDrive to check, so the wording and the buttons
   // both change: no recycle bin, and "remove from list" is the real fix.
   const isLocalGhost = !!(video && (video.driveId === "local" ||
                          (video.accountKey || "").startsWith("local::")));
   // ✅ On mobile, use fullscreen overlay for better visibility
   const isMobile = window.innerWidth <= 768;

   let overlay;
   if (isMobile) {
       // Create or reuse fullscreen overlay
       overlay = document.getElementById('video-error-overlay');
       if (!overlay) {
           overlay = document.createElement('div');
           overlay.id = 'video-error-overlay';
           overlay.style.cssText = `
               position: fixed;
               top: 0;
               left: 0;
               width: 100%;
               height: 100%;
               background: rgba(0, 0, 0, 0.8);
               display: flex;
               align-items: center;
               justify-content: center;
               z-index: 10000;
               padding: 20px;
               box-sizing: border-box;
           `;
           document.body.appendChild(overlay);
       }
       overlay.innerHTML = '';
       overlay.style.display = 'flex';
       overlay.style.background = 'rgba(0, 0, 0, 0.8)';
   } else {
       // Desktop: use the player's loading overlay
       overlay = document.getElementById('plyr-loading-overlay');
       if (!overlay) return;
       overlay.innerHTML = '';
       overlay.style.display = 'block';
       overlay.style.background = 'rgba(0,0,0,0.7)';
   }

   overlay.style.color = 'white';
   overlay.style.padding = isMobile ? '0' : '20px';
   overlay.style.textAlign = 'center';
   overlay.style.cursor = 'default';
   overlay.style.pointerEvents = 'auto';
   if (!isMobile) {
       overlay.style.maxWidth = '90%';
   }

   // Create ORANGE content box (less alarming than red)
   const contentDiv = document.createElement('div');
   contentDiv.style.cssText = `
       background: #ff9800;
       color: white;
       padding: 30px;
       border-radius: 8px;
       max-width: 90%;
       text-align: center;
       box-shadow: 0 4px 20px rgba(0,0,0,0.5);
   `;

   // Create message text
   const messageDiv = document.createElement('div');
   messageDiv.style.cssText = `
       margin-bottom: 20px;
       font-size: 1rem;
       line-height: 1.4;
   `;
   
   // Show filename if available
   if (video && video.filename) {
       const filenameDiv = document.createElement('div');
       // Name it the way the list that failed to play it named it.
       filenameDiv.textContent =
           (window.scrayStashDisplayName && window.scrayStashDisplayName(video))
           || video.filename;
       filenameDiv.style.cssText = `
           font-weight: bold;
           margin-bottom: 12px;
           font-size: 1.1rem;
       `;
       messageDiv.appendChild(filenameDiv);
   }
   
   // ✅ Show account name if available
   if (video && video.accountName) {
       const accountDiv = document.createElement('div');
       accountDiv.textContent = `Account: ${video.accountName}`;
       accountDiv.style.cssText = `
           font-size: 0.9rem;
           margin-bottom: 12px;
           opacity: 0.9;
       `;
       messageDiv.appendChild(accountDiv);
   }
   
   const errorText = document.createElement('div');
   errorText.textContent = isLocalGhost
       ? 'File not found on this device'
       : 'Video not found - possibly deleted';
   messageDiv.appendChild(errorText);
   
   const suggestionText = document.createElement('div');
   suggestionText.textContent = isLocalGhost
       ? 'It was moved or deleted outside the app. Refresh the folder, or remove this row.'
       : 'Check OneDrive recycle bin';
   suggestionText.style.marginTop = '8px';
   messageDiv.appendChild(suggestionText);
   
   contentDiv.appendChild(messageDiv);

   // Button container
   const buttonContainer = document.createElement('div');
   buttonContainer.style.cssText = `
       display: flex;
       gap: 10px;
       justify-content: center;
       margin-top: 20px;
   `;
   
   // ✅ Construct recycle bin URL with drive ID if available
   let recycleBinUrl = 'https://onedrive.live.com/?view=5';
   
   if (video && video.driveId) {
       // Try to target specific account using drive ID
       recycleBinUrl = `https://onedrive.live.com/?id=root&cid=${video.driveId}&view=5`;
   }
   
   // Link to OneDrive Recycle Bin
   const recycleBinBtn = document.createElement('a');
   recycleBinBtn.textContent = 'Open Recycle Bin';
   recycleBinBtn.href = recycleBinUrl;
   recycleBinBtn.target = '_blank';
   recycleBinBtn.style.cssText = `
       background: white;
       color: #ff9800;
       border: none;
       padding: 12px 24px;
       border-radius: 6px;
       cursor: pointer;
       font-size: 1rem;
       font-weight: bold;
       text-decoration: none;
       display: inline-block;
   `;
   
   recycleBinBtn.addEventListener('click', (e) => {
       e.stopPropagation();
       // ✅ Note: if multiple accounts, user may need to verify correct account
       if (video && video.accountName) {
           console.log(`Opening recycle bin for account: ${video.accountName}`);
       }
   });
   
   const dismissBtn = document.createElement('button');
   dismissBtn.textContent = 'Dismiss';
   dismissBtn.style.cssText = `
       background: transparent;
       color: white;
       border: 2px solid white;
       padding: 12px 24px;
       border-radius: 6px;
       cursor: pointer;
       font-size: 1rem;
       pointer-events: auto;
   `;
   
   dismissBtn.addEventListener('click', (e) => {
       e.stopPropagation();
       e.preventDefault();
       
       console.log('Dismiss button clicked');
       overlay.style.display = 'none';
   });
   
   // Ghost rows: the file is gone but the row survived — an interrupted
   // scan, a delete done in the Files app, a stale catalogue entry. Always
   // localOnly, so this can never queue a server tombstone (the exact bug
   // that put live OneDrive files behind deleted = 1 in the first place).
   const forgetBtn = document.createElement('button');
   forgetBtn.textContent = 'Remove from list';
   forgetBtn.style.cssText = `
       background: rgba(0,0,0,0.25);
       color: white;
       border: 2px solid white;
       padding: 12px 24px;
       border-radius: 6px;
       cursor: pointer;
       font-size: 1rem;
       pointer-events: auto;
   `;
   forgetBtn.addEventListener('click', async (e) => {
       e.stopPropagation();
       e.preventDefault();
       const id = video && video.oneDriveId;
       if (!id) { overlay.style.display = 'none'; return; }
       forgetBtn.disabled = true;
       forgetBtn.textContent = 'Removing...';
       try {
           await deleteVideoFromDB(id, { localOnly: true });
           if (typeof removeVideoFromMemory === 'function') removeVideoFromMemory(id);
           if (typeof window.removeRowFromLists === 'function') window.removeRowFromLists(id);
           if (typeof refreshAllLists === 'function') refreshAllLists();
           if (typeof renderFolderPills === 'function') renderFolderPills();
       } catch (err) {
           console.warn('Remove from list failed:', err);
       }
       overlay.style.display = 'none';
   });

   if (video && video.oneDriveId) buttonContainer.appendChild(forgetBtn);
   if (!isLocalGhost) buttonContainer.appendChild(recycleBinBtn);
   buttonContainer.appendChild(dismissBtn);
   contentDiv.appendChild(buttonContainer);

   overlay.appendChild(contentDiv);

   // Click outside to dismiss
   overlay.addEventListener('click', (e) => {
       if (e.target === overlay) {
           overlay.style.display = 'none';
       }
   });
}



// ========================
// Show download error overlay with smart auth detection
// ========================
function showDownloadError(message, video = null) {
// Create overlay if it doesn't exist
let overlay = document.getElementById('download-error-overlay');
if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'download-error-overlay';
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.8);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        padding: 20px;
        box-sizing: border-box;
    `;
    document.body.appendChild(overlay);
}

// Clear any existing content
overlay.innerHTML = '';
overlay.style.display = 'flex';

// Create content container - RED BOX
const contentDiv = document.createElement('div');
contentDiv.style.cssText = `
    background: #c80000;
    color: white;
    padding: 30px;
    border-radius: 8px;
    max-width: 90%;
    text-align: center;
    box-shadow: 0 4px 20px rgba(0,0,0,0.5);
`;

// Create message text
const messageDiv = document.createElement('div');
messageDiv.textContent = `Download Error: ${message}`;
messageDiv.style.cssText = `
    margin-bottom: 20px;
    font-size: 1.1rem;
    line-height: 1.4;
`;
contentDiv.appendChild(messageDiv);

// ✅ Try to identify the account from the video object
let msalAccount = null;
if (video && video.accountKey) {
    const [accountIdStored] = video.accountKey.split("::");
    msalAccount = msalInstance.getAllAccounts().find(acc => 
        acc.homeAccountId === accountIdStored
    );
}

// If we have an account, offer re-authentication
if (msalAccount) {
    const buttonContainer = document.createElement('div');
    buttonContainer.style.cssText = `
        display: flex;
        gap: 10px;
        justify-content: center;
        margin-top: 20px;
    `;
    
    const reAuthBtn = document.createElement('button');
    reAuthBtn.textContent = 'Sign In Again';
    reAuthBtn.style.cssText = `
        background: white;
        color: #c80000;
        border: none;
        padding: 12px 24px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
        font-weight: bold;
    `;
    
    reAuthBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        
        console.log('Re-auth button clicked for download');
        reAuthBtn.disabled = true;
        reAuthBtn.textContent = 'Signing in...';
        reAuthBtn.style.opacity = '0.6';
        
        try {
            const result = await msalInstance.acquireTokenPopup({
                account: msalAccount,
                scopes: ["Files.Read.All", "Sites.Read.All"]
            });
            
            console.log('Re-auth successful:', result);
            
            // Update the account token in storage
            const accountInfo = accountsData.find(acc => acc.accountId === msalAccount.homeAccountId);
            if (accountInfo) {
                accountInfo.token = result.accessToken;
                saveAccountsToStorage();
            }
            
            overlay.style.display = 'none';
            
            alert('Sign-in successful! Please try downloading again.');
        } catch (popupErr) {
            console.error('Re-auth popup failed:', popupErr);
            messageDiv.textContent = `Download Error: Sign-in failed - ${popupErr.message || 'Please try again'}`;
            reAuthBtn.disabled = false;
            reAuthBtn.textContent = 'Try Again';
            reAuthBtn.style.opacity = '1';
        }
    });
    
    const dismissBtn = document.createElement('button');
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.style.cssText = `
        background: transparent;
        color: white;
        border: 2px solid white;
        padding: 12px 24px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
    `;
    
    dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        console.log('Dismiss button clicked');
        overlay.style.display = 'none';
    });
    
    buttonContainer.appendChild(reAuthBtn);
    buttonContainer.appendChild(dismissBtn);
    contentDiv.appendChild(buttonContainer);
    
} else {
    // No account identified - just add dismiss button
    const dismissBtn = document.createElement('button');
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.style.cssText = `
        background: white;
        color: #c80000;
        border: none;
        padding: 12px 24px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 1rem;
        font-weight: bold;
        margin-top: 20px;
    `;
    
    dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        console.log('Dismiss button clicked');
        overlay.style.display = 'none';
    });
    
    contentDiv.appendChild(dismissBtn);
    
    // Auto-hide after 8 seconds
    setTimeout(() => {
        if (overlay.style.display === 'flex') {
            overlay.style.display = 'none';
        }
    }, 8000);
}

overlay.appendChild(contentDiv);

// Click outside to dismiss
overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
        overlay.style.display = 'none';
    }
});
}



// ========================
// Refresh before playback
// ========================
/**
 * A signed Hetzner URL for a row that streams from the box (native 15.10,
 * after 14.51; picker 14.31 has the same step).
 *
 * Hetzner rows (scray-hetzner.js: driveId "hetzner", id "hz:<video_key>") and
 * any row without a real OneDrive id can't take the Graph path below - there
 * is no account to find, and Native has no OneDrive sign-in. This asks
 * api.php's hetzner_url for the gateway's signed URL by video_key instead.
 * Same contract as Graph's downloadUrl (time-limited, no header, Range
 * honoured), so the player and scrubbing take it unchanged. The device key may
 * ask by video_key (hetzner_url is not in SCRAY_PRIVILEGED). Returns null when
 * there is no Hetzner copy, and the caller carries on exactly as before.
 */
async function scrayHetznerRefresh(video) {
    const id = String((video && video.oneDriveId) || "");
    const hz = typeof window.scrayIsHetznerVideo === "function"
        ? window.scrayIsHetznerVideo(video)
        : (video && (video.driveId === "hetzner" || id.startsWith("hz:")));
    if (!hz && id && !id.startsWith("key:")) return null;
    if (typeof window.scrayApiCall !== "function") return null;
    const key = video.videoKey
        || (typeof window.scrayVideoKey === "function" ? window.scrayVideoKey(video.filename || "") : "");
    if (!key) return null;
    try {
        const r = await window.scrayApiCall("hetzner_url", { params: { video_key: key } });
        if (!r || !r.url) return null;
        video.downloadUrl = r.url;
        video.source = "hetzner";
        if (video.durationMs == null && r.duration_ms != null) video.durationMs = r.duration_ms;
        console.log(`Video refreshed from Hetzner: ${video.filename}`);
        return video;
    } catch (err) {
        console.warn(`[hetzner] no Hetzner copy for ${video.filename}:`, err && err.message);
        // A Hetzner row has nowhere else to play from - say why, rather than
        // carry on into "Account not found".
        if (hz) {
            const e = new Error(`Couldn't get a Hetzner link for ${video.filename}: ${(err && err.message) || "no URL"}`);
            e.needsReauth = false;
            throw e;
        }
        return null;
    }
}
window.scrayHetznerRefresh = scrayHetznerRefresh;

async function refreshVideoBeforeUse(video) {
   // Local videos need no refreshing — this function exists purely for
   // OneDrive's expiring download URLs, which don't apply here.
   if (video.driveId === "local" || (video.accountKey || "").startsWith("local::")) {
       return video;
   }
   // Hetzner rows stream from the box (native 15.10).
   const hzVideo = await scrayHetznerRefresh(video);
   if (hzVideo) return hzVideo;
   try {
       const [accountIdStored] = (video.accountKey || "").split("::");
       let accountInfo = accountsData.find(acc => acc.accountId === accountIdStored);
       
       if (!accountInfo) {
           const errorMsg = `Account not found for video: ${video.filename}`;
           console.warn(errorMsg);
           throw new Error(errorMsg);
       }
       
        try {
        accountInfo.token = await refreshTokenForAccount(accountIdStored);
        saveAccountsToStorage();
        } catch (tokenErr) {
        // Pass through the auth error so the UI can offer re-auth button
        if (tokenErr.needsReauth) {
            throw tokenErr;
        }
        throw new Error(`Authentication failed: ${tokenErr.message || 'Token refresh failed'}`);
        }

       if (!video.oneDriveId || !video.driveId ||
           video.driveId === "unknownDrive" || video.driveId === "undefined") {
           console.log(`Healing IDs for ${video.filename}`);
           await healBasketItemIds(video, accountInfo);
       }
       
       if (!video.driveId || !video.oneDriveId) {
           throw new Error(`Missing OneDrive IDs — cannot refresh metadata for ${video.filename}`);
       }
       
       const url = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
       const updated = await fetchJSONWithRetry(url, accountInfo.token);

       video.downloadUrl = updated['@microsoft.graph.downloadUrl'];
       video.webUrl = updated.webUrl;
       video.sizeBytes = updated.size;
       video.filename = updated.name;
       video.durationMs = updated.video?.duration ?? video.durationMs;

       console.log(`Video refreshed successfully: ${video.filename}`);
       return video;
   } catch (err) {
       console.error("Error in refreshVideoBeforeUse:", err);
       throw err;
   }
}

window.refreshVideoBeforeUse = refreshVideoBeforeUse;

// ========================
// Fullscreen reload masking
// ========================
// Setting .source makes the browser drop out of real fullscreen, and we
// re-enter straight after - correct, but the round trip was VISIBLE: the
// exitfullscreen handler tore the whole fullscreen layout down (body
// classes, overflow, re-docking, scroll) and rebuilt it a moment later.
// During a known reload we (a) skip that teardown and (b) drop an opaque
// mask over the top, so the user just sees the old frame, then the new one.
//
// Declared at top level (and hung off window) on purpose: the exitfullscreen
// handler lives inside createPlayerElement(), but these are called from
// playVideoInline, which is out here. Scoping them next to the handler
// makes playVideoInline throw a ReferenceError the moment you swipe up.
window.fullscreenReloadActive = false;
window.fullscreenExitCleanupDeferred = false;
let fullscreenReloadSafetyTimer = null;

// ⚙️ Hard ceiling (ms). If a load stalls or errors, the mask lifts anyway
// rather than leaving a black screen forever.
const FULLSCREEN_RELOAD_MAX_MS = 5000;

// The loading overlay lives inside .plyr at z-index 99998, which only
// competes within .plyr's stacking context. That's fine for the FLS mask
// (also inside .plyr, at 99990, deliberately just underneath). The MPFS mask
// is at body level, so it covers the whole .plyr subtree no matter what the
// overlay's z-index is - the overlay has to come out with it.
let loadingOverlayHome = null;

function promoteLoadingOverlay() {
    const ov = document.getElementById('plyr-loading-overlay');
    if (!ov || loadingOverlayHome) return;          // already promoted
    loadingOverlayHome = ov.parentElement;
    // The stylesheet uses position:absolute, which resolves against .plyr.
    // On body that would resolve against the document, putting top:50%
    // halfway down the page instead of the viewport.
    ov.style.position = 'fixed';
    ov.style.zIndex = '2147483001';                  // one above the mask
    document.body.appendChild(ov);
}

function restoreLoadingOverlay() {
    const ov = document.getElementById('plyr-loading-overlay');
    if (!ov) { loadingOverlayHome = null; return; }
    if (!loadingOverlayHome) return;                 // wasn't promoted

    ov.style.removeProperty('position');
    ov.style.removeProperty('z-index');

    // Plyr rebuilds .plyr on a source change, so the saved parent may be
    // detached by now - appending to it would lose the overlay entirely.
    const home = loadingOverlayHome.isConnected
        ? loadingOverlayHome
        : (document.querySelector('#inlineVideoContainer .plyr') || document.querySelector('.plyr'));
    if (home) home.appendChild(ov);
    loadingOverlayHome = null;
}

function beginFullscreenReload() {
    // 15.223: a reload already under way (a quick second swipe) keeps what the first one saw - the
    // transient exit may already have been deferred, and forgetting it would skip the teardown later.
    if (!window.fullscreenReloadActive) window.fullscreenExitCleanupDeferred = false;
    window.fullscreenReloadActive = true;

    if (!document.getElementById('fullscreenReloadMask')) {
        const mask = document.createElement('div');
        mask.id = 'fullscreenReloadMask';
        // ⚙️ z-index sits just below the loading overlay (99998) so that
        // still shows through if the load takes a noticeable moment.
        mask.style.cssText = `
            position: fixed;
            inset: 0;
            background: #000;
            z-index: 99990;
            pointer-events: none;
        `;
        // Where this element lives decides whether it can cover anything.
        //
        // With a real Fullscreen API element, nothing outside that subtree
        // renders, so the mask has to go inside it. FLS keeps the old .plyr
        // host as well - there the rotated container IS the whole screen,
        // and that path already looks clean.
        //
        // MPFS is the one that was broken. iOS uses NATIVE video fullscreen,
        // which sets neither document.fullscreenElement nor the webkit one,
        // so the mask fell through to .plyr - trapped inside .plyr's
        // stacking context. Everything that flashes during the transient
        // exit (the list, corner buttons, currentVideoInfo) lives OUTSIDE
        // .plyr, so no z-index could paint over it. Body level fixes that.
        const realFsEl = document.fullscreenElement || document.webkitFullscreenElement;
        let host;
        if (realFsEl) {
            host = realFsEl;
        } else if (manualRotationActive) {
            host = document.querySelector('#inlineVideoContainer .plyr')
                || document.querySelector('.plyr')
                || document.body;
        } else {
            host = document.body;
            mask.style.zIndex = '2147483000';   // root stacking context, above the page
            // The overlay has to travel with it - see promoteLoadingOverlay.
            promoteLoadingOverlay();
            // native 15.218: no "Loading…" card in the middle for an MPFS reload (15.282: a swipe doesn't come here).
            document.body.classList.add('scray-no-loading-card');
        }
        host.appendChild(mask);
    }

    clearTimeout(fullscreenReloadSafetyTimer);
    fullscreenReloadSafetyTimer = setTimeout(endFullscreenReload, FULLSCREEN_RELOAD_MAX_MS);
}

function endFullscreenReload() {
    clearTimeout(fullscreenReloadSafetyTimer);
    fullscreenReloadSafetyTimer = null;
    window.fullscreenReloadActive = false;

    document.getElementById('fullscreenReloadMask')?.remove();
    restoreLoadingOverlay();
    document.body.classList.remove('scray-no-loading-card');

    // 15.223: an MPFS reload that ends with MPFS not back (the source swap dropped it and nothing
    // re-entered) goes back in, rather than leaving MPFS - unless a swipe down asked to leave.
    const wantMpfs = !!window.scrayFsReloadPlain && !manualRotationActive && !!window.currentPlayingVideo;
    window.scrayFsReloadPlain = false;
    if (wantMpfs && window.plyrPlayer?.fullscreen && !window.plyrPlayer.fullscreen.active) {
        console.log('MPFS not restored after reload - going back in');
        window.fullscreenExitCleanupDeferred = false;
        try { window.plyrPlayer.fullscreen.enter(); } catch (e) { console.warn('[mpfs] re-enter failed:', e); }
        if (window.plyrPlayer.fullscreen.active) return;
    }

    // If fullscreen genuinely didn't come back (load failed, user bailed),
    // run the teardown we skipped - otherwise the page is stuck in a
    // fullscreen layout with no fullscreen.
    if (window.fullscreenExitCleanupDeferred &&
        !window.plyrPlayer?.fullscreen?.active &&
        typeof window.handleExitFullscreenCleanup === 'function') {
        console.log('Fullscreen not restored after reload - running deferred cleanup');
        window.handleExitFullscreenCleanup();
    }
    window.fullscreenExitCleanupDeferred = false;
}

window.beginFullscreenReload = beginFullscreenReload;
window.endFullscreenReload = endFullscreenReload;

// =========================================================
// PLAY PREVIEW DELAY
// Hold on the next video's title for a moment before actually loading it.
// The point is the window it buys: nothing has been touched yet, so the
// CURRENT control bar is still on screen, still carries X / H< / > and is
// still tappable. Tap one again and this request is abandoned in favour of
// the new one - no wasted fetch, no second teardown.
//
// This is deliberately BEFORE the source change rather than a longer hold
// after it: once .source is set, Plyr tears the control bar down and
// rebuilds it, and in FLS the rebuilt bar has to be re-styled before it
// looks right again. Waiting first sidesteps that entirely.
// =========================================================

// ⚙️ Per-mode delay in ms. 0 disables it for that mode.
const PLAY_PREVIEW_DELAY_FLS_MS  = 1000;  // forced landscape
const PLAY_PREVIEW_DELAY_MPFS_MS = 1000;  // mobile portrait fullscreen
const PLAY_PREVIEW_DELAY_MPB_MS  = 0;     // docked in-page - controls persist anyway

function scrayPlayPreviewDelayMs() {
    // Nothing playing yet means there's no bar to keep alive and nothing to
    // decide against - the very first play should never be held up.
    if (!window.plyrPlayer || !window.currentPlayingVideo) return 0;
    if (manualRotationActive) return PLAY_PREVIEW_DELAY_FLS_MS;
    if (window.plyrPlayer.fullscreen?.active) return PLAY_PREVIEW_DELAY_MPFS_MS;
    return PLAY_PREVIEW_DELAY_MPB_MS;
}

/**
 * The scene name for the player's own chrome, read straight from the
 * dictionary rather than through window.scrayStashDisplayName.
 *
 * Two reasons it is not that helper. It leaves out the PATH, because this
 * card already prints the path on a "Loading from:" line of its own - a
 * studio-only video shows the studio here and its crumbs up there, rather
 * than the path twice. And reading parts() directly means a bundle whose
 * scray-config.js is a version behind falls back to filenames silently
 * instead of erroring: one less file that has to be in step for the card to
 * be right.
 */
function scrayPlayerStashName(video) {
    const p = window.scrayStashNames && window.scrayStashNames.parts(video);
    if (!p) return '';
    const file = video && video.filename ? `[${video.filename}]` : '';
    const groups = [];
    if (p.studio) groups.push(p.studio);
    if (p.performerList.length) groups.push(p.performerList.join(', '));
    if (p.title) groups.push(p.title);
    if (!groups.length) return '';
    // A plain SPACE before the bracket when the scene named the video; a
    // separator when the studio is standing in for a folder.
    const sceneNamed = p.performerList.length > 0 || !!p.title;
    return groups.join(' / ') + (file ? (sceneNamed ? ' ' : ' / ') + file : '');
}

// Just the label and the filename. The full path/percentage version lands a
// moment later when playVideoInline's own overlay block runs; this only has
// to answer "what am I about to watch".
function scrayShowPreviewTitle(video) {
    const ov = document.getElementById('plyr-loading-overlay');
    if (!ov) return;
    // Same path treatment the real loading overlay uses, so the text doesn't
    // change shape a moment later when playVideoInline's own block runs.
    const pathParts = (typeof window.scrayResolvePathParts === 'function')
        ? window.scrayResolvePathParts(video)
        : { catalogue: (video.path || '').split('/').filter(Boolean), device: [] };
    const pathText = [
        ...pathParts.catalogue,
        ...(pathParts.device.length ? [`(${pathParts.device.join('/')}/)`] : [])
    ].join(' / ');
    const pathLine = (pathParts.catalogue.length || pathParts.device.length)
        ? `<div style="font-size: 0.65rem; opacity: 0.8; margin-bottom: 4px;">Loading from: ${pathText}</div>`
        : '';
    // The OUTGOING video is still playing and still firing 'progress', and
    // that handler rebuilds this overlay from these globals - point them at
    // the new video now or the preview flickers back to the old filename.
    // lastPlayLabel is read, not consumed; playVideoInline still clears it.
    // Matched videos are named by their scene here too. Set on the GLOBALS
    // rather than in the markup below, because the 'progress' handler, the
    // PIP title and the mini-player title all rebuild themselves from these
    // two - patching only the markup would flip back to the filename on the
    // first buffered-range update.
    const stashPreviewName = scrayPlayerStashName(video);
    window.currentLoadingFilename = stashPreviewName || video.filename || '';
    // ♦ for a bookmarked file (13.65). Held as markup beside the name because
    // the cards below rebuild from these globals on every buffered update.
    window.currentLoadingDiamond = window.scrayBookmarkDiamondHtml
        ? window.scrayBookmarkDiamondHtml(video) : '';
    // The path IS the name for an unmatched video, and it still is for a
    // studio-only one - the studio says who made it, not which file this is.
    // Only a scene name (cast and/or title) earns dropping the folder crumbs,
    // so the test is on the PARTS, not on whether a name came back at all.
    const previewParts = window.scrayStashNames && window.scrayStashNames.parts(video);
    const previewSceneNamed = !!(previewParts && (previewParts.performerList.length || previewParts.title));
    window.currentLoadingPath = previewSceneNamed ? '' : pathText;
    window.currentLoadingLabel = window.lastPlayLabel || null;
    const label = (window.lastPlayLabel
        ? `<div style="font-size: 0.65rem; opacity: 0.9; margin-bottom: 4px; color: #ff9800; font-weight: bold;">${window.lastPlayLabel}</div>`
        : '') + scrayLoadingBookmarkLine();
    ov.innerHTML = `
        ${label}
        ${window.currentLoadingPath ? pathLine : ''}
        <div style="font-size: 0.9rem; font-weight: bold;">${window.currentLoadingDiamond || ''}${window.currentLoadingFilename}</div>
    `;
    ov.style.display = 'block';
    ov.style.background = 'rgba(0,0,0,0.7)';
    ov.style.padding = '8px 16px';
    ov.style.maxWidth = '90%';
    ov.style.cursor = 'default';
    ov.style.lineHeight = '1.3';
    ov.style.whiteSpace = 'normal';
    ov.style.wordBreak = 'break-word';
    ov.onclick = null;
}

// ========================
// Play video inline
// ========================
/**
* Apply window.scrayPendingStartAt to the player, then confirm it actually
* took.
*
* Two things make this harder than one currentTime write:
*   1. Plyr fires loadedmetadata on the rebuilt media element BEFORE the new
*      source has loaded, so the first event reports duration 0 / readyState 0.
*   2. A streamed source will accept a seek before it is seekable and then
*      quietly snap back to 0.
*
* So: wait for a real duration AND readyState >= 1, then write, then confirm,
* re-writing until it sticks. The pending value survives the wait, which is
* what lets the second (real) loadedmetadata or canplay finish the job.
*/
window.scrayApplyPendingStartAt = function (reason) {
    const target = window.scrayPendingStartAt;
    const player = window.plyrPlayer;
    if (target == null || !player) return;
    if (window.scrayStartAtRunning) return; // one chain is enough
    window.scrayStartAtRunning = true;

    // ⚙️ How long to keep waiting for a seekable source, and how many times to
    // re-write the seek once we have one. The write cap is what stops this
    // fighting you if you scrub away while it is still trying.
    const DEADLINE_MS = 20000;
    const MAX_WRITES = 10;
    const GAP_MS = 120;
    const TOLERANCE_S = 1.5;

    const startedAt = Date.now();
    let writes = 0;
    let logged = false;

    const finish = (msg, level) => {
        window.scrayPendingStartAt = null;
        window.scrayStartAtRunning = false;
        (level === 'warn' ? console.warn : console.log)('[player] start point: ' + msg);
    };
    const superseded = () => {
        if (window.scrayPendingStartAt === target) return false;
        window.scrayStartAtRunning = false;
        return true;
    };

    const attempt = () => {
        if (superseded()) return;
        if (Date.now() - startedAt > DEADLINE_MS) {
            return finish('gave up waiting for a seekable source', 'warn');
        }

        const duration = player.duration;
        const ready = player.media ? player.media.readyState : 0;
        if (!duration || !isFinite(duration) || ready < 1) {
            return setTimeout(attempt, GAP_MS);
        }

        if (!logged) {
            logged = true;
            console.log(`[player] start point: source ready after ${Date.now() - startedAt}ms `
                + `(duration ${duration.toFixed(1)}s, readyState ${ready}, armed by ${reason})`);
        }

        const safe = Math.min(target, Math.max(0, duration - 0.5));
        player.currentTime = safe;
        writes++;

        setTimeout(() => {
            if (superseded()) return;
            const at = player.currentTime;
            if (Math.abs(at - safe) <= TOLERANCE_S) {
                return finish(`held at ${at.toFixed(2)}s after ${writes} write(s)`);
            }
            if (writes >= MAX_WRITES) {
                return finish(`did not hold - wanted ${safe.toFixed(2)}s, sitting at ${at.toFixed(2)}s`, 'warn');
            }
            setTimeout(attempt, GAP_MS);
        }, GAP_MS);
    };

    attempt();
};


// =========================================
// WATCH TRACKING  (view_count + time_viewed)
// =========================================
// A view used to be recorded the instant a video was LOADED. Flicking through
// ten videos therefore recorded ten views of things nobody watched, and the
// "favour less-watched" random weighting was being fed by that noise.
//
// Counting now runs on evidence - real playback, measured off the timeupdate
// stream:
//
//   * VIEW_THRESHOLD_S seconds of actual playback -> view_count + 1 and
//     last_played, once per load. Load it again and it can count again;
//     that is a second sitting, not a double count.
//   * TIME_THRESHOLD_S seconds -> time_viewed starts accumulating. The gate
//     is there to throw away skim-throughs; once it opens, the WHOLE watched
//     duration counts, including those first ten seconds.
//
// Seeking is not watching. timeupdate reports where the head is, not how far
// it travelled, so a jump of more than MAX_STEP_S is treated as a seek and
// contributes nothing. Pausing needs no handling at all - timeupdate simply
// stops firing. Rewinding gives a negative step, also ignored.
//
// Seconds are measured on the video's own clock, so watching at 2x for a
// minute is two minutes of the video watched - which is what "seconds of this
// video watched" should mean.
// These two currently coincide at 10s: ten seconds of playback both counts
// the view and opens the time_viewed gate. They stay separate constants
// because they answer different questions - "was this watched?" and "is this
// worth measuring?" - and one may want to move without the other.
const SCRAY_VIEW_THRESHOLD_S    = 10;   // playback before a view counts
const SCRAY_TIME_THRESHOLD_S    = 10;   // playback before time_viewed counts
const SCRAY_WATCH_MAX_STEP_S    = 2;    // a bigger jump is a seek, not playback
const SCRAY_WATCH_FLUSH_EVERY_S = 60;   // don't hold more than a minute unsent

// The session for whatever is loaded right now. One at a time - there is one
// player - and replaced wholesale by scrayWatchBegin below.
let scrayWatchSession = null;
let scrayWatchBound   = false;   // plyr listeners attach once, not per video

/**
 * Send the seconds watched but not yet reported, as a delta.
 *
 * Called often and cheap to call: below the gate, or with nothing whole to
 * report, it does nothing. `flushed` is what has already gone to the server,
 * so the deltas across a session sum to the time actually watched however
 * many times this fires.
 */
function scrayWatchFlushTime(s) {
    if (!s) return;
    if (s.noCount) return;                             // a preview reports nothing
    if (s.watched < SCRAY_TIME_THRESHOLD_S) return;    // gate still shut
    const secs = Math.floor(s.watched - s.flushed);
    if (secs < 1) return;
    if (!scrayWatchTrackingOn()) return;
    s.flushed += secs;
    window.queueExcelUpdate(s.video, { add_time_viewed: secs })
        .catch(err => console.warn("Failed to track watch time:", err));
}

function scrayWatchTrackingOn() {
    if (typeof window.queueExcelUpdate !== 'function') return false;
    return typeof window.isAutoTrackEnabled === 'function' ? window.isAutoTrackEnabled() : true;
}

function scrayWatchCountView(s) {
    if (s.noCount) return;                             // a preview is not a view
    if (!scrayWatchTrackingOn()) return;
    console.log(`[watch] ${Math.round(s.watched)}s watched — counting a view of ${s.video?.filename}`);
    window.queueExcelUpdate(s.video, { increment_views: true, played_now: true })
        .catch(err => console.warn("Failed to track video view:", err));
}

/**
 * One timeupdate tick of the loaded video's session. Plyr's 'timeupdate' feeds
 * it. (TikTok mode's overlay fed it too, until native 15.213 folded that mode
 * into MPFS.)
 */
function scrayWatchStep(now) {
    const s = scrayWatchSession;
    if (!s) return;
    if (!Number.isFinite(now)) return;

    // First tick of a load only establishes where we are. Accumulating
    // from it would bank the whole start offset as watched time, which is
    // exactly what a bookmark jump or a resume would do.
    if (s.lastTime === null) { s.lastTime = now; return; }

    const step = now - s.lastTime;
    s.lastTime = now;
    if (step <= 0 || step > SCRAY_WATCH_MAX_STEP_S) return;   // seek, or a repeat tick

    s.watched += step;

    if (!s.viewCounted && s.watched >= SCRAY_VIEW_THRESHOLD_S) {
        s.viewCounted = true;
        scrayWatchCountView(s);
    }
    // Flush the moment the gate opens, then at intervals. Without that
    // first one, a watch that ends abruptly anywhere between 10s and 70s
    // - app killed, phone locked, tab closed - reports nothing at all,
    // and there is no way to see anything working until a full minute in.
    if (!s.flushed || s.watched - s.flushed >= SCRAY_WATCH_FLUSH_EVERY_S) scrayWatchFlushTime(s);
}
window.scrayWatchStep = scrayWatchStep;
window.scrayWatchFlush = () => scrayWatchFlushTime(scrayWatchSession);

/** Attach the listeners to the one Plyr instance. Idempotent. */
function scrayWatchAttach() {
    if (scrayWatchBound || !window.plyrPlayer) return;
    scrayWatchBound = true;

    window.plyrPlayer.on('timeupdate', () => scrayWatchStep(window.plyrPlayer.currentTime));

    // Natural stopping points. Flushing here means a normal watch reports its
    // seconds immediately rather than waiting out the next flush interval.
    window.plyrPlayer.on('ended', () => scrayWatchFlushTime(scrayWatchSession));
    window.plyrPlayer.on('pause', () => scrayWatchFlushTime(scrayWatchSession));

    // Backgrounding the app or closing the tab is the ordinary way a watch
    // ends on a phone, and neither of those fires 'pause'. pagehide is the
    // one that survives iOS's back-forward cache; visibilitychange catches
    // the app being swiped away.
    window.addEventListener('pagehide', () => scrayWatchFlushTime(scrayWatchSession));
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') scrayWatchFlushTime(scrayWatchSession);
    });
}

/**
 * Start a watch session for a newly loaded video.
 *
 * Whatever was playing before gets one last flush on the way out - loading
 * the next video is the commonest way a watch ends, and its unreported
 * seconds would otherwise die with the session object.
 */
window.scrayWatchBegin = function (video, { count = true } = {}) {
    scrayWatchFlushTime(scrayWatchSession);
    scrayWatchSession = {
        video,
        watched: 0,        // seconds of real playback this load
        flushed: 0,        // of those, how many have reached the server
        lastTime: null,    // last currentTime seen, for the step calculation
        viewCounted: false,
        // count: false is a PREVIEW (wholesale mode's play). The seconds are
        // still counted here, so scrayWatchState can show them, but nothing is
        // ever sent - see the guards in scrayWatchFlushTime and
        // scrayWatchCountView. A preview opens a session rather than skipping
        // one so that the PREVIOUS video's session is still flushed and
        // closed; without that its seconds keep accruing underneath.
        noCount: !count
    };
    scrayWatchAttach();
};

/**
 * Read-only peek at the live session, for the console. Returns null when
 * nothing is loaded. `watched` is seconds of real playback so far, `flushed`
 * is how many of those have reached the server - so watched >= 10 with
 * flushed still 0 means the send failed, not that tracking is asleep.
 */
window.scrayWatchState = () => scrayWatchSession && {
    filename: scrayWatchSession.video?.filename,
    watched: Math.round(scrayWatchSession.watched * 10) / 10,
    flushed: scrayWatchSession.flushed,
    viewCounted: scrayWatchSession.viewCounted,
    preview: !!scrayWatchSession.noCount,
    listening: scrayWatchBound
};

// 🔖 BOOKMARK NAME ON THE LOADING PAGE (13.38)
// A play that opens at a bookmark says which one on the loading card, under
// the orange source label (Random bookmark, X, >...) and above the path.
// Two ways a play is "from a bookmark":
//   - the video carries __bmStartAt: bookmark rows, Xb, and anything that
//     re-plays one of those clones (P, >, history). __bmNote rides along.
//   - an explicit startAt that IS one of the video's bookmark times: the BM
//     modal's jump on a video that isn't the current one. Matched to 0.01s -
//     tight enough that the R@% random start can't land on one by accident.
// Stored on window.currentLoadingBookmark, like the label, because the
// 'progress' handler rebuilds the overlay from globals on every buffer update.
function scrayLoadingBookmarkFor(video, startAt) {
    if (!video) return null;
    const mapNote = (raw) => {
        const n = (raw || '').trim();
        return (n && typeof window.scrayMapName === 'function') ? window.scrayMapName('note', n) : n;
    };
    const explicit = typeof startAt === 'number' && startAt > 0;
    if (!explicit && typeof video.__bmStartAt === 'number' && video.__bmStartAt > 0) {
        return { note: mapNote(video.__bmNote), time: video.__bmStartAt };
    }
    if (!explicit) return null;
    if (typeof video.__bmStartAt === 'number' && Math.abs(video.__bmStartAt - startAt) < 0.01) {
        return { note: mapNote(video.__bmNote), time: startAt };
    }
    const bm = (Array.isArray(video.bookmarks) ? video.bookmarks : [])
        .find(b => b && typeof b.time === 'number' && Math.abs(b.time - startAt) < 0.01);
    return bm ? { note: mapNote(bm.note), time: bm.time } : null;
}

function scrayLoadingBookmarkLine() {
    const bm = window.currentLoadingBookmark;
    if (!bm) return '';
    const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const time = typeof formatDuration === 'function' ? formatDuration(bm.time * 1000) : `${Math.round(bm.time)}s`;
    const name = bm.note
        ? `<span style="color: #d6bcff; font-weight: bold;">${esc(bm.note)}</span>`
        : `<span style="color: #bbb; font-style: italic;">no note</span>`;
    return `<div class="scray-loading-bookmark" style="font-size: 0.8rem; margin-bottom: 4px;">🔖 ${name} <span style="opacity: 0.75;">@ ${time}</span></div>`;
}

// =========================================
// MPB: KEEP THE ROW YOU PLAYED ABOVE THE PLAYER (13.177)
// =========================================
// The docked MPB player is position:fixed over the bottom of the page, so the
// row you tapped often ends up underneath it. When a play starts, if that
// video's row is on screen in the main list, the page is scrolled so the row
// (with its open details) sits directly above the player - up if it was
// underneath, and down if it was higher up the screen, so there's never a gap
// between the two (13.178).
//
// Only a row that is ON SCREEN when the play is requested counts: tapped from
// the list, or X / R / next landing on something you can already see. A row
// that isn't loaded, is scrolled off, or is folded inside a closed folder group
// is left alone - nothing is revealed and the page doesn't jump.
//
// Whether the row is on screen is decided BEFORE anything else runs, because
// the play path has its own scroll-the-player-into-view calls (here and in
// randomiser.js). Each settle pass re-measures and puts the row's bottom on the
// player's top edge, so those calls can't carry it away. Near the top of the
// page the browser can't scroll far enough to close the gap, and it simply
// stops there. Passes are repeated because the dock appears and resizes as the
// video loads; any touch or wheel from you stops them.
const SCRAY_ROW_SETTLE_MS = [0, 150, 400, 900, 1600, 2500];

function scrayIsMpbNow() {
    return window.innerWidth <= 768 &&
        window.matchMedia('(orientation: portrait)').matches &&
        !manualRotationActive &&
        !window.plyrPlayer?.fullscreen?.active &&
        !document.body.classList.contains('fullscreen-active');
}

function scrayMainRowFor(video) {
    const id = video ? String(video.oneDriveId ?? video.idFromAPI ?? '') : '';
    if (!id) return null;
    const rows = document.querySelectorAll(`#taggedVideosContainer li[data-video-id="${CSS.escape(id)}"]`);
    for (const li of rows) {
        // The whole row, open details included - that's what should clear the player.
        const r = li.getBoundingClientRect();
        if (r.height > 0) return { li, rect: r };
    }
    return null;
}

function scrayKeepPlayedRowAbovePlayer(video) {
    if (!scrayIsMpbNow()) return;
    const found = scrayMainRowFor(video);
    if (!found) return;
    const vh = window.innerHeight;
    // On screen when the play was asked for - otherwise leave the page alone.
    if (found.rect.bottom <= 0 || found.rect.top >= vh) return;

    const token = (window.scrayRowSettleToken || 0) + 1;
    window.scrayRowSettleToken = token;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    window.addEventListener('touchstart', cancel, { once: true, passive: true, capture: true });
    window.addEventListener('wheel', cancel, { once: true, passive: true, capture: true });

    const settle = () => {
        if (cancelled || token !== window.scrayRowSettleToken || !scrayIsMpbNow()) return;
        const container = document.getElementById('inlineVideoContainer');
        if (!container || !container.classList.contains('bottom-docked')) return;
        const now = scrayMainRowFor(video);
        if (!now) return;
        const playerTop = container.getBoundingClientRect().top;
        // Row bottom onto the player's top edge, from above or below. Measured
        // every pass: the row opens its details as you tap it.
        const delta = now.rect.bottom - playerTop;
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'auto' });
    };
    SCRAY_ROW_SETTLE_MS.forEach(ms => setTimeout(() => requestAnimationFrame(settle), ms));
    setTimeout(() => {
        window.removeEventListener('touchstart', cancel, { capture: true });
        window.removeEventListener('wheel', cancel, { capture: true });
    }, SCRAY_ROW_SETTLE_MS[SCRAY_ROW_SETTLE_MS.length - 1] + 100);
}

// ========================
// PICTURES (native 15.133)
// ========================
// A picture in the library opens in the image viewer (scray-image-viewer.js)
// instead of the video player: pinch / double-tap zoom, rotate, full screen,
// and swiping walks the PICTURES of the list it was played from - the videos
// in that list are stepped over. Each picture shown becomes the playing file
// (green row, history, and where < and > walk on from once the viewer
// closes), the way a video does. There is no watch time, so no view is
// counted. Any video playing is paused, not stopped.
function scrayPlayImage(video, listContext = null, index = null, opts = {}) {
    if (listContext === 'history') {
        const placed = scrayPlaceHistoryPlay(video, index);
        currentListContext = placed.context;
        currentVideoIndex = placed.index;
    } else {
        currentListContext = listContext;
        currentVideoIndex = index;
    }
    try { window.plyrPlayer?.pause?.(); } catch (err) { /* nothing playing */ }
    const previewOnly = !!(opts && opts.preview);
    const fullList = (currentListContext !== null && Array.isArray(getVideoListByContext())) ? getVideoListByContext() : [];
    const idOf = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? v.filename ?? null) : null);
    let pics = fullList.filter(v => v && window.scrayIsImageFile(v));
    let at = pics.indexOf(video);
    if (at < 0 && idOf(video) != null) at = pics.findIndex(v => idOf(v) === idOf(video));
    if (at < 0) { pics = [video]; at = 0; }
    const items = pics.map(v => ({
        video: v,
        name: v.filename || v.name || '',
        sub: v.path || '',
        load: async () => { await refreshVideoBeforeUse(v); return v.downloadUrl; }
    }));
    let first = true;
    const opened = window.scrayImageViewer.open({
        items,
        index: at,
        onShow: (it) => {
            const v = it.video;
            window.currentPlayingVideo = v;
            if (!first) {
                const li = fullList.indexOf(v);
                if (li >= 0) currentVideoIndex = li;
            }
            window.scrayMarkPlayingRows?.();
            if (!previewOnly && typeof window.addToHistory === 'function') {
                window.addToHistory(v, first ? listContext : currentListContext);
            }
            first = false;
        }
    });
    console.log(`[player] picture ${video.filename || video.name} opened in the image viewer (${at + 1}/${pics.length})`);
    return opened;
}
window.scrayPlayImage = scrayPlayImage;

// (native 15.213: TikTok mode's scrayPlayReels / scrayReelsFromPlayer / scrayPlayFromReels are gone -
// the mode is folded into MPFS, see scrayMpfsNav.)

async function playVideoInline(video, listContext = null, index = null, startAt = null, opts = {}) {
// 🖼 A picture opens in the image viewer instead (native 15.133) - see scrayPlayImage.
// The token bump makes a video still waiting out its preview delay give way.
if (video && window.scrayImageViewer && typeof window.scrayIsImageFile === 'function' && window.scrayIsImageFile(video)) {
    window.scrayPlayRequestToken = (window.scrayPlayRequestToken || 0) + 1;
    return scrayPlayImage(video, listContext, index, opts);
}
// 🟠 A file only VLC can play asks first (native 15.283), before anything here changes: turned down, whatever
// was playing plays on, and nothing goes in History. fromVlc: this play came from X or > in the VLC player.
const fromVlc = scrayTakeVlcHandOn();
if (scrayOnlyVlcPlays(video) && scrayVlcHere()) {
    // A video still waiting out its preview delay gives way, as for a picture.
    window.scrayPlayRequestToken = (window.scrayPlayRequestToken || 0) + 1;
    const answer = await scrayAskVlc(video);
    if (answer === 'gone') return;               // another play took over while it was up
    if (answer === 'no') {
        window.lastPlayLabel = null;
        window.endVideoLoadHold?.();
        const lo = document.getElementById('plyr-loading-overlay');
        if (lo) lo.style.display = 'none';
        if (fromVlc) fromVlc.close();            // as if VLC had simply been closed
        else scrayVlcDeclined.add(scrayMpfsNavId(video));
        return;
    }
} else {
    scrayCloseVlcAsk();
}
if (fromVlc) scrayRestoreVlcSurface(fromVlc.surface);
scrayVlcDeclined.clear();
// MPB: note where the played row is before any play-path scrolling (13.177).
scrayKeepPlayedRowAbovePlayer(video);
// ⚙️ Where to start this video, in seconds. Stashed here and applied once on
// 'loadedmetadata' below, then cleared - so it survives the load without
// leaking into whatever plays next. Replaces the old
// play().then(setTimeout(..., 800)) guess in the bookmark modal.
// An explicit startAt wins; otherwise a video may carry its own, which is how
// bookmark rows work - the clone in the list holds __bmStartAt, so P, > and 
// all open at the bookmark without each caller having to pass it.
const resolvedStartAt = (typeof startAt === 'number' && startAt > 0)
    ? startAt
    : (typeof video.__bmStartAt === 'number' && video.__bmStartAt > 0 ? video.__bmStartAt : null);
window.scrayPendingStartAt = resolvedStartAt;
// Every play sets it, so a plain play after a bookmark one clears it.
window.currentLoadingBookmark = scrayLoadingBookmarkFor(video, startAt);
// Picked from the page while FLS was peeking: slide the player back down
// before anything else, so the preview and the load happen in FLS as normal.
if (flsPeekActive) setFlsPeek(false);
// ⚙️ PLAY PREVIEW DELAY - see scrayPlayPreviewDelayMs above.
// The token is what makes tapping X / > again during the wait work: every
// request takes the next number, and any request that wakes up to find a
// higher number has been superseded and quietly drops out.
// native 15.282: an MPFS swipe (opts.mpfs) has no hold - the next video is on screen already, or the
// loading card is - and no reload mask: the source swap and MPFS going back on happen in one turn below.
const mpfsSwipe = (opts && opts.mpfs && scrayIsMpfsNow()) ? opts.mpfs : null;
const previewDelayMs = mpfsSwipe ? 0 : scrayPlayPreviewDelayMs();
window.scrayPlayRequestToken = (window.scrayPlayRequestToken || 0) + 1;
const playRequestToken = window.scrayPlayRequestToken;

if (previewDelayMs > 0) {
    scrayShowPreviewTitle(video);
    window.beginVideoLoadHold?.();
    await new Promise(resolve => setTimeout(resolve, previewDelayMs));
    if (playRequestToken !== window.scrayPlayRequestToken) {
        console.log('[player] preview superseded, abandoning:', video.filename);
        return;
    }
}
console.log("playVideoInline CALLED with", video && video.filename);
// A play out of history walks the MAIN list from here on - see
// scrayPlaceHistoryPlay. Note this rewrites what is REMEMBERED, not the
// listContext this function was called with: the H< reset guard further down
// still reads the original, so the play-through sequence is unaffected.
if (listContext === 'history') {
const placed = scrayPlaceHistoryPlay(video, index);
currentListContext = placed.context;
currentVideoIndex = placed.index;
} else {
currentListContext = listContext;
currentVideoIndex = index;
}
window.currentPlayingVideo = video; // Store for highlight updates
if (!(opts && opts.preview)) scrayTrailNote(video);   // what a swipe down in MPFS goes back to (native 15.287)
if (listContext === 'basket') window.scraySetBasketOnly?.(true);
window.scrayMarkPlayingRows?.(); // green row in the main list (render.js, 13.176)

// (13.180: the temporary [BM DEBUG] diagnostic that read the WHOLE database on
// every play just to log one video's bookmarks is gone.)

// Remember whether forced (manual-rotate) landscape mode was active
// before this video starts loading, so we can restore it below - some
// mobile browsers exit real fullscreen when the video source changes,
// and per-video DOM (like the progress bar) gets recreated on load.
const wasForcedLandscapeBeforeLoad = manualRotationActive;

// ✅ Same idea for plain (non-rotated) fullscreen - i.e. mobile portrait
// MPFS. The browser can drop out of real fullscreen when the
// source changes; previously only FLS was restored, so a swipe-up random
// in MPFS left the player half-out of fullscreen in an odd in-between state.
//
// native 15.223: or MPFS's reload is still under way from the last play. A
// quick second swipe lands while the source swap has dropped fullscreen for
// a moment, so fullscreen.active alone read false: that play then neither
// masked nor went back into MPFS, and the earlier play's mask lift ran the
// exit teardown - out of MPFS into a half-state after a few quick swipes.
window.scrayPlayGen = (window.scrayPlayGen || 0) + 1;
const scrayMyPlayGen = window.scrayPlayGen;   // a newer play owns the mask and the fullscreen restore
const scrayPlayStartedAt = Date.now();
const wasPlainFullscreenBeforeLoad = !manualRotationActive &&
    (!!window.plyrPlayer?.fullscreen?.active || (!!window.fullscreenReloadActive && !!window.scrayFsReloadPlain));

// ✅ Mask the exit/re-enter round trip so it isn't visible as a series of
// steps - the screen holds still until the new video is up.
// native 15.285: after a delete (opts.stay) FLS isn't left either - fullscreen goes back on in the swap's own turn.
const flsStay = !!(opts && opts.stay) && manualRotationActive && !!window.plyrPlayer?.fullscreen?.active;
if ((wasForcedLandscapeBeforeLoad || wasPlainFullscreenBeforeLoad) && !mpfsSwipe && !flsStay) {
    window.beginFullscreenReload?.();
    if (wasPlainFullscreenBeforeLoad) window.scrayFsReloadPlain = true;
}

// ✅ Un-hide the player - do this first, before the scroll-into-view and
// loading overlay below, since both measure an element that's currently
// display:none and would otherwise get zeroes.
setPlayerIdle(false);

// Reset mini-player dismiss flag when new video loads
miniPlayerManuallyDismissed = false;

// ✅ Reset history sequence if playing from non-history context
if (listContext !== 'history' && typeof window.resetHistoryPlayIndex === 'function') {
window.resetHistoryPlayIndex();
console.log('Reset H< button - playing from non-history context');
}

// ✅ Mobile: auto-scroll to player IMMEDIATELY upon play request
// Not in FLS: the player covers the page and the page is locked, so there's
// nothing to bring into view - and a smooth scroll still running when you
// swipe up to peek would carry the list away from where you played from.
if (window.innerWidth <= 1024 && !manualRotationActive && !mpfsSwipe) {
const container = document.getElementById("inlineVideoContainer");
if (container) {
    // A smooth scroll is a ~400ms animation that carries on after the
    // reload mask lifts, so in MPFS you watch the page slide into place
    // behind the returning fullscreen. During a reload we're going back
    // into fullscreen anyway - jump there instantly instead.
    container.scrollIntoView({
        behavior: window.fullscreenReloadActive ? "auto" : "smooth",
        block: "center"
    });
}
}

// Pin the overlay and the control bar open until the new video is
// actually playing - see the TRANSITION HOLD block in createPlayerElement.
window.beginVideoLoadHold?.();

// Show loading overlay immediately
const loadingOverlay = document.getElementById('plyr-loading-overlay');
if (loadingOverlay) {
window.currentLoadingFilename = video.filename || '';
// ♦ for a bookmarked file (13.65), as markup - see scrayShowPreviewTitle.
window.currentLoadingDiamond = window.scrayBookmarkDiamondHtml
    ? window.scrayBookmarkDiamondHtml(video) : '';
// `path` is the iOS folder; the OneDrive address the catalogue holds lives on
// `cataloguePath`. Catalogue first, iOS folder as a bracketed aside - and it
// goes on window so the 'progress' handler's overlay rebuild reuses it.
const pathParts = (typeof window.scrayResolvePathParts === 'function')
  ? window.scrayResolvePathParts(video)
  : { catalogue: (video.path || '').split('/').filter(Boolean), device: [] };
// A SCENE-named video drops the OneDrive crumbs and the iOS folder aside:
// they are not part of the name any more. A studio-only one keeps them - the
// studio says who made it, not which file this is - so the test is on the
// PARTS, not on whether a name came back at all. Same test as
// scrayShowPreviewTitle, so the preview card and the real one never disagree
// about whether a path line is showing.
//
// Written to the globals because the 'progress' handler and updatePIPTitle
// rebuild from them and would otherwise revert to the filename mid-buffer.
const stashLoadName = scrayPlayerStashName(video);
if (stashLoadName) window.currentLoadingFilename = stashLoadName;
const loadParts = window.scrayStashNames && window.scrayStashNames.parts(video);
const loadSceneNamed = !!(loadParts && (loadParts.performerList.length || loadParts.title));
window.currentLoadingPath = loadSceneNamed ? '' : [
  ...pathParts.catalogue,
  ...(pathParts.device.length ? [`(${pathParts.device.join('/')}/)`] : [])
].join(' / ');

// ✅ If this play was triggered by one of the quick-action buttons (X,
// H<, >, Xn), show a small label above the path/filename identifying
// which one picked it. Stored on window.currentLoadingLabel (not just a
// local var) so the 'progress' event handler below - which rebuilds this
// overlay's innerHTML on every buffered-range update - can keep
// re-including it instead of wiping it out a moment after it appears.
window.currentLoadingLabel = window.lastPlayLabel || null;
window.lastPlayLabel = null; // consume the flag - only applies to this triggered play

const playSourceLabel = (window.currentLoadingLabel
    ? `<div style="font-size: 0.65rem; opacity: 0.9; margin-bottom: 4px; color: #ff9800; font-weight: bold;">${window.currentLoadingLabel}</div>`
    : '') + scrayLoadingBookmarkLine();

if (window.currentLoadingPath) {
    loadingOverlay.innerHTML = `
        ${playSourceLabel}
        <div style="font-size: 0.65rem; opacity: 0.8; margin-bottom: 4px;">Loading from: ${window.currentLoadingPath}</div>
        <div style="font-size: 0.9rem; font-weight: bold;">${window.currentLoadingDiamond || ''}${window.currentLoadingFilename}</div>
    `;
} else {
    loadingOverlay.innerHTML = `
        ${playSourceLabel}
        <div style="font-size: 0.9rem; font-weight: bold;">Loading: ${window.currentLoadingDiamond || ''}${window.currentLoadingFilename}</div>
    `;
}

// Update PIP title if in PIP mode
if (typeof updatePIPTitle === 'function') {
   updatePIPTitle(window.currentLoadingFilename, video);
}
loadingOverlay.style.display = 'block';
loadingOverlay.style.background = 'rgba(0,0,0,0.7)';
loadingOverlay.style.padding = '8px 16px';
loadingOverlay.style.maxWidth = '90%';
loadingOverlay.style.cursor = 'default';
loadingOverlay.style.lineHeight = '1.3';
loadingOverlay.style.whiteSpace = 'normal';
loadingOverlay.style.wordBreak = 'break-word';
loadingOverlay.onclick = null;
}

// opts.preview is a LOOK, not a watch - wholesale mode's play button, where
// you are judging a file rather than watching it. It is the same player with
// everything working, and it leaves no trace: no history entry, no view, no
// last_played, no watched time.
const previewOnly = !!(opts && opts.preview);

// 📝 ADD TO HISTORY IMMEDIATELY (before attempting play)
if (!previewOnly && typeof window.addToHistory === 'function') {
window.addToHistory(video, listContext);   // listContext: filter states (15.109 / 15.130)
}

// Open a watch session. Nothing is recorded here - view_count and
// last_played wait for SCRAY_VIEW_THRESHOLD_S seconds of real playback, and
// time_viewed for SCRAY_TIME_THRESHOLD_S. See WATCH TRACKING above.
//
// A preview still opens one, with counting off. Skipping the call instead
// would leave the PREVIOUS video's session open, and every second spent
// previewing would be banked against whatever you were watching before.
window.scrayWatchBegin(video, { count: !previewOnly });

// Extract video info building into reusable global function
window.rebuildVideoInfoDisplay = function(video) {
// ✅ CRITICAL FIX: Always ensure element exists before rebuilding
let videoInfoEl = document.getElementById("currentVideoInfo");
if (!videoInfoEl) {
console.warn('Video info element missing - recreating it');
const container = document.getElementById("inlineVideoContainer");
if (container) {
    videoInfoEl = document.createElement("div");
    videoInfoEl.id = "currentVideoInfo";
    videoInfoEl.className = "current-video-info";
    container.insertAdjacentElement("afterend", videoInfoEl);
    console.log('✅ Recreated video info display');
} else {
    console.error('Cannot recreate video info - player container not found');
    return;
}
}

videoInfoEl.innerHTML = ''; // Clear existing content

// A matched video is named by its scene here exactly as it is in every list.
// Looked up once and used twice below - to skip the folder crumbs this
// function draws itself, and to build the name through createClickablePath,
// so this strip renders from the same code as the row you clicked to get here.
const namePlan = window.scrayStashNamePlan && window.scrayStashNamePlan(video);

// Parse path into folders. Same resolution as the loading overlay above: the
// OneDrive path leads, the iOS folder trails in grey brackets. Skipped for ANY
// matched video, scene or studio-only: createClickablePath draws the crumbs
// itself for a studio-only row, after the studio, and drawing them here as
// well would print the path twice.
const pathParts = (typeof window.scrayResolvePathParts === 'function')
  ? window.scrayResolvePathParts(video)
  : { catalogue: (video.path || '').split('/').filter(Boolean), device: [] };
// The top of the tree comes off here too - see scrayNameCrumbs - so this strip
// and the row you clicked to get here print the same crumbs.
const nameCrumbs = (typeof window.scrayNameCrumbs === 'function')
  ? window.scrayNameCrumbs(pathParts.catalogue) : pathParts.catalogue;
if (!namePlan && (nameCrumbs.length || pathParts.device.length)) {
const scrayPathSep = window.scrayPathSep || ((text) => {
  const s = document.createElement('span');
  s.textContent = text; s.style.color = '#666'; return s;
});
const folders = [
  ...nameCrumbs.map(name => ({ name, local: false })),
  ...pathParts.device.map(name => ({ name, local: true }))
];

folders.forEach((entry, index) => {
  const folder = entry.name;
  // Create clickable span for each folder
  const folderSpan = document.createElement('span');
  folderSpan.textContent = folder;
  folderSpan.style.cursor = 'pointer';
  folderSpan.style.color = '#007bff';
  folderSpan.style.textDecoration = 'underline';
  folderSpan.title = `Click to filter by "${folder}"`;

  // Grey italic for the iOS folder - context, not identity. Still clickable,
  // because those folder names are tags in their own right.
  if (entry.local) {
    folderSpan.style.color = '#999';
    folderSpan.style.fontStyle = 'italic';
    folderSpan.title = `On this device - click to filter by "${folder}"`;
  }
  
  folderSpan.addEventListener('click', async (e) => {
e.stopPropagation();

// Convert folder name to tag format (lowercase with hyphens)
const tagName = folder.trim().replace(/\s+/g, "-").toLowerCase();
const displayName = folder;

// ✅ Show modal on all devices
const action = await showTagActionModal(tagName, displayName);

if (action === 'filter') {
    // Original behavior - add to tag filters
    window.commonSelectedTags.add(tagName);
    
    // Find which dropdown contains this tag and select it
    ['Level1', 'Level2', 'Level3', 'All'].forEach(levelName => {
      const selectId = `tagFilter${levelName}Select`;
      const $select = $(`#${selectId}`);
      
      // Check if this dropdown has this tag as an option
      if ($select.find(`option[value="${tagName}"]`).length) {
        const currentVals = $select.val() || [];
        if (!currentVals.includes(tagName)) {
          currentVals.push(tagName);
          $select.val(currentVals).trigger('change');
        }
      }
    });
    
    // Refresh filters and pills
if (typeof updateFloatingTagPillsFromCommon === 'function') {
  updateFloatingTagPillsFromCommon();
}
window.skipSearchScroll = true;
window.skipPanelAutoOpen = true; // ✅ Prevent panel auto-open
if (typeof filterDisplayedByFilename === 'function') {
  filterDisplayedByFilename();
}

  } else if (action === 'search') {
// New behavior - add to search box
const searchBox = document.getElementById('filenameSearchBox');
if (searchBox) {
  // ✅ Check if in landscape mobile mode
  const isLandscape = window.matchMedia('(orientation: landscape)').matches;
  const isMobile = window.innerWidth <= 1024;
  
  // ✅ Only dismiss panels if NOT in landscape mobile
  if (!(isLandscape && isMobile)) {
      if (typeof toggleBasket === 'function') toggleBasket(false);
      if (typeof toggleHistory === 'function') toggleHistory(false);
      if (typeof toggleRandomPlaylistPanel === 'function') toggleRandomPlaylistPanel(false);
  }
  
  // Replace existing text
  searchBox.value = displayName;
  
  // Trigger search
  const clearX = document.getElementById('clearSearchX');
  if (clearX) clearX.style.display = 'block';
  
  // ✅ Also update panel search box if it exists
  const panelSearchBox = document.getElementById('panelSearchBox');
  const panelSearchClearX = document.getElementById('panelSearchClearX');
  if (panelSearchBox) {
      panelSearchBox.value = displayName;
      if (panelSearchClearX) {
          panelSearchClearX.style.display = 'block';
      }
  }
  
  // ✅ PREVENT panel from auto-opening
  window.skipPanelAutoOpen = true;
  
  if (typeof filterDisplayedByFilename === 'function') {
    filterDisplayedByFilename();
  }
   
   // ✅ Only scroll if NOT in landscape mobile
 if (!(isLandscape && isMobile)) {
     if (typeof scrollToSearchBox === 'function') {
         scrollToSearchBox(searchBox);
     }
 }
   
   // Mobile: don't focus (prevents keyboard)
   // Desktop: focus for convenience
   const isMobileDevice = window.innerWidth <= 768;
   if (!isMobileDevice) {
       searchBox.focus({ preventScroll: true });
       setTimeout(() => { searchBox.select(); }, 50);
   }
 }
} else if (action === 'exclude') {
 // Add to exclude dropdown
 const $excludeSelect = $('#excludeTagSelect');
 if ($excludeSelect.length) {
   // Check if this tag exists in the exclude dropdown options
   if ($excludeSelect.find(`option[value="${tagName}"]`).length) {
     const currentExcludes = $excludeSelect.val() || [];
     if (!currentExcludes.includes(tagName)) {
       currentExcludes.push(tagName);
       $excludeSelect.val(currentExcludes).trigger('change');
       console.log(`Added "${tagName}" to exclude tags`);
     }
   } else {
     console.warn(`Tag "${tagName}" not found in exclude dropdown options`);
   }
 }
} else if (action === 'default-exclude') {
 // Shared exclude_tags table — see scray-exclude.js.
 if (typeof window.handleDefaultExcludeAction === 'function') {
   await window.handleDefaultExcludeAction(tagName, displayName);
 }
}
});
  
  // Opening bracket for the case where the iOS folder is the whole path.
  if (entry.local && index === 0) videoInfoEl.appendChild(scrayPathSep('('));

  videoInfoEl.appendChild(folderSpan);
  
  // Add separator
  // Bare slashes inside the bracket, and it closes on a trailing one:
  // 3MAC / USA / ecg / (folder/) name.mp4
  const nextIsLocal = !!folders[index + 1] && folders[index + 1].local === true;
  if (entry.local && !nextIsLocal) {
    videoInfoEl.appendChild(scrayPathSep('/) '));
  } else if (entry.local) {
    videoInfoEl.appendChild(scrayPathSep('/'));
  } else if (nextIsLocal) {
    videoInfoEl.appendChild(scrayPathSep(' / ('));
  } else if (index < folders.length - 1) {
    const separator = document.createElement('span');
    separator.textContent = ' / ';
    separator.style.color = '#666';
    videoInfoEl.appendChild(separator);
  }
});

// Add separator before filename - not when the bracket just closed with one,
// and not when there is no path in front of the name at all.
if (folders.length && !folders[folders.length - 1].local) {
const separator = document.createElement('span');
separator.textContent = ' / ';
separator.style.color = '#666';
videoInfoEl.appendChild(separator);
}

}

// Add filename with clickable bracket tags
const filenameSpan = document.createElement('span');
filenameSpan.style.cursor = 'pointer';
filenameSpan.style.color = '#555';
filenameSpan.title = 'Click to rename file';

// ✅ Matched: the same fragment every list row uses, chips and all, so
// tapping a performer here filters exactly as it does in the grid.
// createClickablePath draws the WHOLE name for a matched video - the scene
// parts, or the studio and its folder crumbs - and the bracketed filename at
// the end, which is why the block above left the path alone.
//
// It goes INSIDE filenameSpan rather than straight into videoInfoEl because
// that span carries the rename click, the basket highlight, and the
// "Click to rename file" title that updateNowPlayingBasketHighlight searches
// for. The chips stopPropagation their own clicks, so filtering by a
// performer still never opens the rename modal.
if (namePlan && typeof window.createClickablePath === 'function') {
const stashFragment = window.createClickablePath(video);
while (stashFragment.firstChild) {
    filenameSpan.appendChild(stashFragment.firstChild);
}
} else if (typeof window.createClickableFilename === 'function') {
const filenameFragment = window.createClickableFilename(video.filename);
while (filenameFragment.firstChild) {
    filenameSpan.appendChild(filenameFragment.firstChild);
}
} else {
filenameSpan.textContent = video.filename || 'Unknown';
}

// Check if video is in basket and highlight
let oneDriveId = video.oneDriveId ?? video.idFromAPI ?? null;
let driveId = video.driveId ?? null;
if ((!oneDriveId || !driveId) && video.webUrl) {
try {
    const u = new URL(video.webUrl);
    const cidParam = u.searchParams.get("cid");
    const idParam = u.searchParams.get("id");
    if (cidParam) driveId = driveId || cidParam;
    if (idParam) oneDriveId = oneDriveId || idParam;
} catch {}
}

// Apply basket highlight if in basket
const updateNowPlayingHighlight = () => {
const isInBasket = window.basketVideos && window.basketVideos.some(v => v.oneDriveId === oneDriveId);
if (isInBasket) {
    filenameSpan.style.backgroundColor = 'rgb(249,215,221)';
    filenameSpan.style.padding = '2px 4px';
    filenameSpan.style.borderRadius = '2px';
} else {
    filenameSpan.style.backgroundColor = 'transparent';
    filenameSpan.style.padding = '0';
}
};

// Initial highlight check
updateNowPlayingHighlight();

// Open rename modal when clicking filename
filenameSpan.addEventListener('click', async (e) => {
e.stopPropagation();
// 13.62: not while the strip is the FLS / MPFS title - the pause menu's RN
// renames there. The chips inside still filter; they stop their own clicks.
if (filenameSpan.closest('.fls-video-title')) return;

// Only open rename modal (basket toggle now handled by B button)
if (typeof window.showRenameModal === 'function') {
await window.showRenameModal(video);
}
});

videoInfoEl.appendChild(filenameSpan);

// ✅ ADD SCORE DISPLAY (from videoMeta - populated by Excel/CSV import)
const scoreSpan = document.createElement('span');
if (video.user_score !== undefined && video.user_score !== null) {
scoreSpan.textContent = ` [${video.user_score}]`;
scoreSpan.style.marginLeft = '4px';
scoreSpan.style.fontSize = '0.65rem';
scoreSpan.style.color = '#ff9800';
scoreSpan.style.fontWeight = 'bold';
scoreSpan.style.display = 'inline';
videoInfoEl.appendChild(scoreSpan);
}

// ✅ ADD FILE SIZE (now inside the if block)
if (typeof video.sizeBytes === 'number') {
const sizeSpan = document.createElement('span');
sizeSpan.textContent = ` [${formatFileSize(video.sizeBytes)}]`;
sizeSpan.style.fontSize = '0.65rem';
sizeSpan.style.color = '#666';
sizeSpan.style.marginLeft = '4px';
videoInfoEl.appendChild(sizeSpan);
}

// ADD BUTTON GROUP (replacing download link)
const isYetToUpload = video.path === "yet-to-upload" || 
                  (Array.isArray(video.tags) && video.tags.includes("yet-to-upload"));

const buttons = [
{
label: "P",
title: "Play video",
color: "#28a745",
onClick: async (e) => {
    e.stopPropagation();
    // Replay current video
    await playVideoInline(video, currentListContext, currentVideoIndex);
}
},
{
label: "D",
title: "Download",
disabled: isYetToUpload,
onClick: async (e) => {
    e.stopPropagation();
    try {
        let vid = video;
        vid = await refreshVideoBeforeUse(vid);
        // native 15.14: a Hetzner file saves to Offline (scray-hetzner.js), as
        // D does on the list rows. Without this the now-playing D sent the
        // page itself to the signed link, so nothing downloaded.
        if (vid && typeof window.scrayHetznerDownload === "function" && window.scrayHetznerDownload(vid)) {
            // taken - progress is in the SAVING OFFLINE panel
        } else if (vid && vid.downloadUrl) {
            window.location.href = vid.downloadUrl;
        } else {
            showDownloadError("Missing or expired download URL", video);
        }
    } catch (err) {
        console.error("Download failed", err);
        showDownloadError(err.message || 'Download failed', video);
    }
}
},
{
   label: "★",
   title: "Score video",
   color: "#ffc107",
   onClick: (e) => {
       e.stopPropagation();
       if (typeof window.showVideoScoringModal === 'function') {
           window.showVideoScoringModal(video, e);
       }
   }
},
{
label: "B",
title: "Toggle basket",
color: "#e91e63",
onClick: (e) => {
  e.stopPropagation();
  let oneDriveId = video.oneDriveId ?? video.idFromAPI ?? null;
  let driveId = video.driveId ?? null;
  if ((!oneDriveId || !driveId) && video.webUrl) {
      try {
          const u = new URL(video.webUrl);
          const cidParam = u.searchParams.get("cid");
          const idParam = u.searchParams.get("id");
          if (cidParam) driveId = driveId || cidParam;
          if (idParam) oneDriveId = oneDriveId || idParam;
      } catch {}
  }
  
  // Update currently playing video reference
  const existingIndex = basketVideos.findIndex(v => v.oneDriveId === oneDriveId);
  if (existingIndex >= 0) {
      basketVideos.splice(existingIndex, 1);
      saveBasket();
      renderBasket();
  } else {
      addToBasket({ ...video, oneDriveId, driveId });
  }
  
  // Update the now playing highlight
  if (typeof window.updateNowPlayingBasketHighlight === 'function') {
      window.updateNowPlayingBasketHighlight();
  }
  if (window.updateBasketHighlights) window.updateBasketHighlights();
}
},
// S is listed here, straight after B, so createCompactButtonGroup finds one
// and skips its S/B swap - which would otherwise put S in B's slot and move B
// into the overflow menu as "Add to Basket". This is a copy of the spec in
// context-menu.js (the same in both apps); keep them in step.
{
   label: "S",
   title: "Look up scene data and timestamps",
   color: "#6c5ce7",
   onClick: (e) => {
       e.stopPropagation();
       if (typeof window.showStashModal === 'function') {
           window.showStashModal(video);
       }
   }
},
{
   label: "BM",
   title: "Bookmarks",
   color: window.scrayHasBookmarks(video) ? "#6f42c1" : "#ece6f6",
   textColor: window.scrayHasBookmarks(video) ? "white" : "#6f42c1",
   fontSize: "0.55rem",
   onClick: (e) => {
       e.stopPropagation();
       // Pause video when opening bookmarks
       if (window.plyrPlayer && !window.plyrPlayer.paused) {
           window.plyrPlayer.pause();
       }
       if (typeof window.showBookmarksModal === 'function') {
           window.showBookmarksModal(video, true);
       }
   }
 },
{
label: "Move",
title: "Move file to different folder",
color: "#9c27b0",
disabled: isYetToUpload,
onClick: async (e) => {
  e.stopPropagation();
  if (typeof window.showMoveFileModal === 'function') {
      await window.showMoveFileModal(video);
  }
}
},
{
label: "Refresh Data",
title: "Pull the latest score, bookmarks and counters from the database",
color: "#17a2b8",
onClick: async (e) => {
   e.stopPropagation();
   try {
       await window.refreshVideoFromDb(video);
       await window.refreshAfterDbPull(video);
   } catch (err) {
       console.error('DB refresh failed:', err);
       alert(`Refresh failed: ${err.message}`);
   }
}
},
{
label: "Open Link",
title: "Open in OneDrive",
disabled: !video.webUrl || isYetToUpload,
onClick: (e) => {
   e.stopPropagation();
   if (video.webUrl) window.open(video.webUrl, '_blank');
}
},
{
label: "Copy Name",
title: "Copy filename to clipboard",
onClick: (e) => {
    e.stopPropagation();
    const textToCopy = video.filename || '';
    copyToClipboardWithFeedback(textToCopy, e);
}
},
{
label: "F tally",
title: "Increment F tally",
color: "#17a2b8",
onClick: async (e) => {
   e.stopPropagation();
   if (typeof window.showFTallyConfirmModal === 'function') {
       await window.showFTallyConfirmModal(video, e);
   } else {
      alert('Excel Online not connected');
   }
}
},
 {
   label: "Stats",
   title: "View stats",
    color: "#17a2b8",
    onClick: (e) => {
        e.stopPropagation();
        if (typeof window.showVideoStatsModal === 'function') {
            window.showVideoStatsModal(video);
        }
    }
},
{
    label: "X",
    title: "Delete file",
    color: "#f44336",
    disabled: isYetToUpload,
    onClick: async (e) => {
        e.stopPropagation();
        if (typeof window.showDeleteModal === 'function') {
            await window.showDeleteModal(video);
        }
    }
}
];

// P D ★ B S BM in the row, the rest behind the overflow button.
const btnContainer = createCompactButtonGroup(buttons, 6, video);
// The whole list, for the "..." menu that replaces the row in FLS/MPFS.
videoInfoEl._scrayButtons = buttons;
btnContainer.style.marginLeft = '8px';
btnContainer.style.display = 'inline-flex';
videoInfoEl.appendChild(btnContainer);

// Add right-click context menu to video info (desktop only)
if (window.innerWidth >= 769) {
videoInfoEl.style.cursor = 'context-menu';

// Remove any existing context menu listener to prevent duplicates
const oldListener = videoInfoEl._contextMenuListener;
if (oldListener) {
    videoInfoEl.removeEventListener('contextmenu', oldListener);
}

// Create new listener
const contextMenuListener = (e) => {
    e.preventDefault();
    e.stopPropagation();
    showContextMenu(buttons.slice(6), e); // Show overflow menu (buttons after the first 6)
};

videoInfoEl.addEventListener('contextmenu', contextMenuListener);

// Store reference for cleanup
videoInfoEl._contextMenuListener = contextMenuListener;

console.log('Right-click context menu enabled for video info');
}

computeBottomDock(); // Info bar height may have changed - recompute dock

// Keep the title bar in sync when switching videos via next/random while
// still in fullscreen. Unconditional now rather than FLS-only: the element
// is display:none outside fullscreen anyway, and MPFS needs the same update.
if (typeof window.syncVideoTitleBar === 'function') {
    window.syncVideoTitleBar(video);
}

}; // This closes the rebuildVideoInfoDisplay function

// ✅ CRITICAL FIX: Ensure video info element exists before rebuilding
let videoInfoCheck = document.getElementById("currentVideoInfo");
if (!videoInfoCheck) {
console.warn('Video info element missing before rebuild - recreating it');
const container = document.getElementById("inlineVideoContainer");
if (container) {
    videoInfoCheck = document.createElement("div");
    videoInfoCheck.id = "currentVideoInfo";
    videoInfoCheck.className = "current-video-info";
    container.insertAdjacentElement("afterend", videoInfoCheck);
    console.log('✅ Recreated video info display before initial build');
}
}

// ✅ Call the function to build initial video info
window.rebuildVideoInfoDisplay(video);

// ✅ LANDSCAPE FIX: Temporarily disable absolute positioning during load
const isLandscape = window.matchMedia('(orientation: landscape)').matches;
const isMobile = window.innerWidth <= 1024;
const playerContainer = document.getElementById('inlineVideoContainer');

if (isLandscape && isMobile && playerContainer) {
 console.log('📱 Landscape detected - temporarily disabling absolute positioning for load');
 
 // Add a temporary class to override absolute positioning
 document.body.classList.add('video-loading-landscape');
 
 // Remove it once video starts playing
 const removeLoadingClass = () => {
     document.body.classList.remove('video-loading-landscape');
     console.log('✅ Absolute positioning restored after video loaded');
 };
 
 window.plyrPlayer.once('playing', removeLoadingClass);
 window.plyrPlayer.once('error', removeLoadingClass);
}

// native 15.282: the preloaded <video> a swipe slid in, to become the player's (null: load it the usual way).
const mpfsTaken = mpfsSwipe ? scrayMpfsPreTake(mpfsSwipe.slot, video) : null;
// A newer play has started while this one was waiting: it has the player now. Without this the older one
// carried on and put its own video over the newer one's - quick swipes ended on the wrong video, or stuck.
const overtaken = () => scrayMyPlayGen !== window.scrayPlayGen;

try {
if (!mpfsTaken) video = await refreshVideoBeforeUse(video);     // a preload's link was fetched with it
if (overtaken()) return;
} catch (err) {
 if (overtaken()) return;
 console.error("Failed to refresh video:", err);
 if (window.fullscreenReloadActive) window.endFullscreenReload?.();   // not 5s of black before the message

// ✅ Check if it's a 404 error (file not found)
if (err.message?.includes('HTTP 404') || err.message?.includes('404')) {
    showFileNotFoundError(video);
    return;
}

 // ONLY show error overlay for authentication errors
 // native 15.10: and a Hetzner row that couldn't get a link - it has nowhere else to play from.
 if (err.needsReauth || err.message?.includes('Authentication') || err.message?.includes('Account not found') || err.message?.includes('Hetzner link')) {
     showVideoError(err.message || 'Failed to load video', video);
 }
 return;
}

// AVFoundation is the only decoder available to a <video> element on iOS -
// Safari, WKWebView and native alike. It handles MP4/M4V/MOV (H.264, HEVC,
// AAC) and nothing else. MKV is refused at the CONTAINER level even when the
// video inside is plain H.264, and WMV's VC-1 isn't decodable at all.
//
// Declaring everything as video/mp4 meant an MKV got as far as the decoder
// and then died silently - a black screen with no error. An accurate type
// lets the element reject it up front so we can say something useful.
const SCRAY_MIME_BY_EXT = {
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime',
    mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo',
    wmv: 'video/x-ms-wmv', flv: 'video/x-flv', ts: 'video/mp2t',
    '3gp': 'video/3gpp', mpg: 'video/mpeg', mpeg: 'video/mpeg',
};

function scrayMimeForFile(filename) {
    const ext = String(filename || '').split('.').pop().toLowerCase();
    return SCRAY_MIME_BY_EXT[ext] || 'video/mp4';
}

// WebM is the genuinely uncertain one - Safari's support has been arriving
// piecemeal, so it's left out of the hard-fail list and allowed to try.
// native 15.77: these now go to the VLC player (ScrayVLCPlayer.swift) when the
// IPA has it; the message below is only for an older IPA.
// native 15.103: + f4v, vob, divx, ogv, mts, m2v - the types the box scan now
// catalogues (browse 15.156) that the web player can't be relied on for.
const SCRAY_UNPLAYABLE_EXT = new Set(['mkv', 'wmv', 'avi', 'flv', 'mpg', 'mpeg', 'rm', 'rmvb', 'asf',
                                      'f4v', 'vob', 'divx', 'ogv', 'mts', 'm2v']);

function scrayUnplayableReason(filename) {
    const ext = String(filename || '').split('.').pop().toLowerCase();
    if (!SCRAY_UNPLAYABLE_EXT.has(ext)) return null;
    return ext === 'mkv'
        ? '.mkv can\'t play on iOS — the video inside is usually fine, it just needs remuxing to .mp4'
        : `.${ext} can't play on iOS — needs converting to .mp4`;
}

const unplayable = scrayUnplayableReason(video.filename);
if (unplayable && window.scrayPlayInVlc) {
    // native 15.77: VLC plays it instead. Falls back to the message below if
    // this IPA doesn't have VLC yet.
    window.scrayPlayInVlc(video, resolvedStartAt, previewOnly, () => {
        window.endFullscreenReload?.();
        if (typeof showVideoError === 'function') showVideoError(unplayable, video);
    });
    return;
}
if (unplayable) {
    console.warn(`[player] ${unplayable}`);
    window.endFullscreenReload?.();
    if (typeof showVideoError === 'function') showVideoError(unplayable, video);
    return;
}

// Two-way buffer test (native 15.24, scray-twoway.js): a Hetzner video with a
// packaged copy on the box plays through a MediaSource that the loader fills
// behind the playhead as well as ahead. null = play the usual way.
window.scrayTwoWay?.stop();
let scrayTwoWaySrc = null;
if (video.source === 'hetzner' && window.scrayTwoWay && !mpfsTaken) {
    scrayTwoWaySrc = await window.scrayTwoWay.prepare(video);
    if (overtaken()) return;
}

// Captured for scrayPrunePlyrListeners - the swap below replaces all three.
const scrayPrevPlyrParts = {
    media: window.plyrPlayer.media,
    wrapper: window.plyrPlayer.elements && window.plyrPlayer.elements.wrapper,
    controls: window.plyrPlayer.elements && window.plyrPlayer.elements.controls
};
const mpfsStill = mpfsTaken ? scrayMpfsStill(mpfsTaken) : null;
const mpfsStay = !!mpfsSwipe && !!window.plyrPlayer.fullscreen?.active;
const mpfsCtlOff = mpfsStay && document.body.classList.contains('scray-mpfs-ctl-off');
mpfsSourceSwap = mpfsStay;
try {
const scrayPlyrSource = {
    type: 'video',
    // Two-way: the plain URL goes second, so if the MediaSource can't open the
    // element falls through to it and plays the usual way.
    sources: scrayTwoWaySrc
        ? [ scrayTwoWaySrc, { src: video.downloadUrl, type: scrayMimeForFile(video.filename) } ]
        : [ { src: video.downloadUrl, type: scrayMimeForFile(video.filename) } ],
    title: (window.scrayStashDisplayName && window.scrayStashDisplayName(video))
           || video.filename || ""
};
if (mpfsTaken) scrayPlyrSourceWith(mpfsTaken, scrayPlyrSource);
else window.plyrPlayer.source = scrayPlyrSource;

// Two-way buffer: hook the loader to the <video> Plyr just made, in this same
// turn - before resource selection runs, so disableRemotePlayback is already
// set when ManagedMediaSource attaches. The stats box watches either path.
if (scrayTwoWaySrc) window.scrayTwoWay.attach(window.plyrPlayer.media);
window.scrayTwoWay?.watch(window.plyrPlayer.media, video);
// Stops part-way: keep the place (picker 15.171 / native 15.249).
scrayWatchForMidPlayError(window.plyrPlayer.media, video);
// After the two-way hooks, so its chunked retry gets the first go.
scrayWatchForVlcFallback(window.plyrPlayer.media, video);

// AVFoundation doesn't always self-report duration for locally-streamed
// files via our custom scheme, so fetch it directly from the real file
// as a fallback for the UI to use.
if (video.driveId === "local" && typeof ScrayBridge !== 'undefined') {
    try {
        const url = new URL(video.downloadUrl);
        const relativePath = decodeURIComponent(url.pathname.replace(/^\//, ''));
        ScrayBridge.getVideoDuration(relativePath).then(result => {
            const seconds = result?.duration;
            if (seconds > 0) {
                video.durationMs = seconds * 1000;
                console.log(`Native duration for ${video.filename}: ${seconds}s`);
            }
        }).catch(err => console.error("getVideoDuration failed:", err.message));
    } catch (err) {
        console.error("Could not parse downloadUrl for duration lookup:", err.message);
    }
}

// Rebuild the control bar NOW, in the same turn Plyr tore it down and
// re-injected it. Doing it here rather than waiting for 'loadstart' (a tick
// later) or 'loadedmetadata' (much later) means the browser never paints an
// intermediate version - no bare bar, no progress widget appearing and then
// being stripped, no buttons popping in one reflow at a time.
window.scrayRebuildPlayerControls?.();

// Drop Plyr's records of the listeners on what the swap just threw away.
scrayPrunePlyrListeners(window.plyrPlayer, scrayPrevPlyrParts);

//  Setting .source rebuilds Plyr's internal video-wrapper/video
// elements, which wipes their inline rotation styles immediately -
// before playback even starts. Reapply right away so the loading
// screen (and the video once it starts buffering) stays the correct
// rotated size instead of briefly shrinking back to normal.
if (wasForcedLandscapeBeforeLoad && manualRotationActive) {
    // native 15.285: and after a delete, fullscreen with it - nothing is painted in between, so no mask either.
    if (flsStay && !window.plyrPlayer.fullscreen.active) window.plyrPlayer.fullscreen.enter();
    applyManualRotationStyles();
}

// native 15.282: a swipe in MPFS stays in MPFS. Plyr's source swap drops the fullscreen class, so it goes
// straight back on in this same turn - nothing is painted in between, so there is nothing to mask.
if (mpfsStay) {
    if (!window.plyrPlayer.fullscreen.active) window.plyrPlayer.fullscreen.enter();
    mpfsSourceSwap = false;
    applyFullscreenControlOffsets();
    // Controls tapped away stay away: the class went with the rest of Plyr's.
    if (mpfsCtlOff) window.plyrPlayer.elements.container.classList.add('plyr--hide-controls');
    scrayMpfsStillBehind(mpfsStill);
    document.body.classList.remove('scray-mpfs-swiping');
}

// Store orientation for fullscreen rotation
window.currentVideoOrientation = video.orientation || 'L';

// Add orientation class to player container for CSS targeting
const playerContainer = document.getElementById('inlineVideoContainer');
if (playerContainer) {
 playerContainer.classList.remove('video-landscape', 'video-portrait');
 playerContainer.classList.add(video.orientation === 'P' ? 'video-portrait' : 'video-landscape');
}

console.log(`Video orientation set to: ${window.currentVideoOrientation} for ${video.filename}`);

// Apply stored volume/mute state
if (sessionVolume !== null) {
    window.plyrPlayer.volume = sessionVolume;
}
window.plyrPlayer.muted = sessionMuted;

if (mpfsTaken) {
    window.scrayPendingStartAt = null;             // it was preloaded at its start point
    const playing = window.plyrPlayer.play();
    scrayMpfsReplayEvents(mpfsTaken);
    // Not showing yet (its preload had only just begun, say): the loading card, until it is.
    setTimeout(() => {
        if (!overtaken() && !mpfsSwap && !mpfsWaiting && scrayIsMpfsNow() && window.plyrPlayer.media === mpfsTaken
            && mpfsTaken.readyState < 3 && !mpfsTaken.error) scrayMpfsWaitBegin(video);
    }, MPFS_WAIT_CARD_MS);
    try { await playing; }
    catch (err) {
        // WebKit wouldn't start it with sound outside a tap: carry on muted rather than stop.
        if (err.name !== 'NotAllowedError' || overtaken()) throw err;
        const keepMuted = sessionMuted;
        mpfsTaken.muted = true;
        await mpfsTaken.play();
        setTimeout(() => { sessionMuted = keepMuted; }, 100);
    }
} else {
    await window.plyrPlayer.play();
}

// Set by any branch below that takes responsibility for lifting the reload
// mask itself, so the fallback timer at the end doesn't lift it early.
let maskLiftChained = false;

//  Restore forced (manual-rotate) landscape mode if it was active
// before this video started loading (see note above).
if (wasForcedLandscapeBeforeLoad) {
    if (window.plyrPlayer.fullscreen?.active) {
        // Still in real fullscreen - just reapply the rotation styles,
        // since some elements (e.g. the progress bar) are recreated on
        // every video load and lose their inline styling.
        setTimeout(() => {
            if (manualRotationActive) applyManualRotationStyles();
        }, 50);
    } else {
        // Real fullscreen was exited (some mobile browsers do this when
        // the video source changes) - re-enter and reactivate rotation.
        window.plyrPlayer.once('enterfullscreen', () => {
            setTimeout(activateManualRotation, 100);
        });
        window.plyrPlayer.fullscreen.enter();
    }
} else if (wasPlainFullscreenBeforeLoad && !mpfsSwipe && !window.plyrPlayer.fullscreen?.active &&
           !((window.scrayMpfsExitAskedAt || 0) > scrayPlayStartedAt)) {
    // ✅ MPFS was dropped by the browser on the source
    // change - go straight back in, no rotation involved. Small delay so
    // Plyr has finished swapping in the rebuilt <video> element first.
    // (15.223: not if a swipe down asked to leave MPFS since this play began.)
    setTimeout(() => {
        if (!window.plyrPlayer.fullscreen?.active && !((window.scrayMpfsExitAskedAt || 0) > scrayPlayStartedAt)) {
            window.plyrPlayer.fullscreen.enter();
        }
    }, 100);
}

// ✅ New video is playing and fullscreen has been restored - drop the mask.
// ⚙️ Bump this delay if a sliver of the transition still shows through.
// (15.223: only the latest play lifts it - an earlier one finishing late would lift it mid-way through the newer one.)
if (window.fullscreenReloadActive && scrayMyPlayGen === window.scrayPlayGen) {
    setTimeout(() => window.endFullscreenReload?.(), 350);
}   
} catch (playErr) {
 mpfsSourceSwap = false;
 console.error("Playback failed:", playErr);
 // ✅ Never leave the reload mask up after a failed load.
 // (15.223: unless a newer play has taken over - this one was just cut short by it, and that one lifts the mask.)
 if (window.fullscreenReloadActive && scrayMyPlayGen === window.scrayPlayGen) window.endFullscreenReload?.();
 
 // Check if this is a benign interruption error (user skipped video, etc)
 const errorMsg = playErr.message || '';
 const isBenignError = 
     errorMsg.includes('interrupted by a new load request') ||
     errorMsg.includes('interrupted by a call to pause') ||
     errorMsg.includes('operation was aborted') ||
     errorMsg.includes('The play() request was interrupted') ||
     errorMsg.includes('request was interrupted');
 
 // native 15.247: refused outright - the chunked retry or VLC has it from here.
 if (playErr.name === 'NotSupportedError' && /\.(mp4|m4v|mov|webm)$/i.test(video.filename || '')
     && (window.scrayTwoWay?.retrying(window.plyrPlayer.media) || window.scrayVlcFallback(video))) return;

 // ✅ ONLY show error overlay if NOT a benign error
 if (!isBenignError) {
     showVideoError(`Playback failed: ${errorMsg || 'Unknown error'}`, video);
 } else {
     console.log(`Benign playback interruption (suppressed UI error): ${errorMsg}`);
 }
 return;
}

}

// ========================
// Download video
// ========================
async function downloadVideoInline(video) {
 console.log("downloadVideoInline CALLED with", video && video.filename);
 
 try {
     video = await refreshVideoBeforeUse(video);
 } catch (err) {
     console.error("Failed to refresh video for download:", err);

         // Check if it's a 404 error (file not found)
    if (err.message?.includes('HTTP 404') || err.message?.includes('404')) {
        showFileNotFoundError(video);
        return;
    }
     
     // Check if it's an auth error
     if (err.needsReauth) {
         showDownloadError(err.message || 'Authentication expired', err, video);
     } else {
         showDownloadError(err.message || 'Token/metadata refresh failed');
     }
     return;
 }
 
 if (!video || !video.downloadUrl) {
     showDownloadError("Missing or expired download URL");
     return;
 }

 // native 15.14: a Hetzner file saves to Offline, as every other D does.
 if (typeof window.scrayHetznerDownload === "function" && window.scrayHetznerDownload(video)) return;
 
 window.open(video.downloadUrl, "_blank");
}

// ========================
// Basket play buttons
// ========================
function attachBasketPlayButtons() {
const basketList = document.getElementById("basketList");
if (!basketList) return;
const items = basketList.querySelectorAll("li");
items.forEach((li, idx) => {
    // Column rows (render.js) play from their open row - tapping the text or
    // the list's own P - so they don't get a bolted-on "Play Inline".
    if (li.classList.contains("lc-row")) return;
    if (li.querySelector(".basket-play-btn")) return;
    const playBtn = document.createElement("button");
    playBtn.textContent = "Play Inline";
    playBtn.className = "basket-play-btn";
    playBtn.style.background = "#28a745";
    playBtn.style.color = "#fff";
    playBtn.style.border = "none";
    playBtn.style.padding = "4px 8px";
    playBtn.style.cursor = "pointer";
    playBtn.style.borderRadius = "3px";
    playBtn.style.marginRight = "4px";
    playBtn.addEventListener("click", () => {
        const video = window.basketVideos[idx];
        playVideoInline(video, 'basket', idx);
    });
    const removeBtn = li.querySelector(".remove-btn");
    if (removeBtn) removeBtn.insertAdjacentElement("beforebegin", playBtn);
    else li.appendChild(playBtn);
});
}

// ========================
// Idle player visibility
// ========================
// The player only earns screen space when it actually has a video. This
// toggles body.player-idle (see the CSS rule) and, on the way in, tears
// down any docking state so nothing is left half-positioned behind the
// hidden element.
function setPlayerIdle(isIdle) {
    document.body.classList.toggle('player-idle', !!isIdle);

    if (isIdle) {
        const container = document.getElementById('inlineVideoContainer');
        if (container) {
            container.classList.remove('bottom-docked');
            container.style.bottom = '';
        }
        const videoInfo = document.getElementById('currentVideoInfo');
        if (videoInfo) {
            videoInfo.classList.remove('info-bottom-docked');
            videoInfo.style.bottom = '';
        }
        document.body.style.paddingBottom = '';
        document.getElementById('bottomDockBackdrop')?.classList.remove('active');
    }

    if (typeof computeBottomDock === 'function') computeBottomDock();
    if (typeof updatePlayerStateClass === 'function') updatePlayerStateClass();
    console.log(isIdle ? 'Player hidden (idle)' : 'Player shown (video loading)');
}
window.setPlayerIdle = setPlayerIdle;
// Anything that moves the player in or out of the dock has to be able to make
// it recalculate - wholesale mode's preview popup toggles .float-player and
// needs the dock handed back in the same tick.
window.computeBottomDock = computeBottomDock;

// ========================
// Reset player to initial blank state
// ========================
function resetVideoInline() {
try {
    if (!window.plyrPlayer) return;
    
    // Pause and clear source
    window.plyrPlayer.pause();
    window.scrayTwoWay?.stop();     // two-way buffer test (native 15.24)
    window.scrayTwoWay?.unwatch();
    // ✅ Exit PIP mode if active
   if (pipMode && typeof exitPIPMode === 'function') {
       exitPIPMode();
   }
    if (window.plyrPlayer.stop) window.plyrPlayer.stop();
    
    // ✅ Plyr rebuilds its internal <video> element from scratch every
    // time .source is set (see playVideoInline), and the rebuilt element
    // doesn't keep the id="inlineVideoPlayer" - so window.plyrPlayer.media
    // (Plyr's own live reference) is used instead of an id lookup, since
    // that stays correct across rebuilds.
    const videoEl = window.plyrPlayer.media || document.querySelector('#inlineVideoContainer video');
    if (videoEl) {
        while (videoEl.firstChild) {
            videoEl.removeChild(videoEl.firstChild);
        }
        videoEl.removeAttribute('src');
        videoEl.load();
    }
    
  // ✅ Fully clear currentPlayingVideo - Stop now returns the player all
  // the way back to its pre-play state, not just paused-at-start.
  window.currentPlayingVideo = null;
  window.scrayMarkPlayingRows?.(); // the green row goes with it (render.js, 13.176)
  
  // Clear tracking variables
  currentListContext = null;
  currentVideoIndex = null;
  window.currentLoadingFilename = '';
  window.currentLoadingDiamond = '';
  
  // Exit mini-player mode if active
    const container = document.getElementById('inlineVideoContainer');
    if (container && container.classList.contains('mini-player')) {
        const closeBtn = container.querySelector('.mini-close-btn');
        if (closeBtn) closeBtn.remove();
        container.classList.remove('mini-player');
    }
    
    // Recompute bottom dock (heights may shrink once loading overlay/info clear)
    if (typeof computeBottomDock === 'function') {
        computeBottomDock();
    }
    
    // ✅ Exit fullscreen unconditionally, including forced (manual-rotate)
    // landscape mode - Stop now returns the player to exactly the state
    // it was in before any video was played, and nothing is fullscreen or
    // rotated at that point. The existing 'exitfullscreen' handler already
    // calls resetManualRotation() for us, so FLS cleans itself up here too.
    if (window.plyrPlayer.fullscreen?.active) {
        window.plyrPlayer.fullscreen.exit();
    }
    
 // Hide loading overlay
  // Bump the token so a preview window that's still counting down is
  // abandoned rather than starting a video you've just stopped.
  window.scrayPlayRequestToken = (window.scrayPlayRequestToken || 0) + 1;
  window.endVideoLoadHold?.();
  const loadingOverlay = document.getElementById('plyr-loading-overlay');
  if (loadingOverlay) loadingOverlay.style.display = 'none';
  
  // ✅ Clear the video info bar too - at page load, before anything has
  // played, this is empty. Stop now matches that state instead of
  // leaving the last-played video's info visible.
  const videoInfoEl = document.getElementById('currentVideoInfo');
  if (videoInfoEl) videoInfoEl.innerHTML = '';

  // ✅ Reset the permanent progress bar back to its pre-play state too -
  // otherwise it keeps showing the elapsed/remaining time from whatever
  // was last playing instead of 0:00 / 0:00.
  const progressFilled = document.querySelector('.permanent-progress-filled');
  const progressTimestamp = document.querySelector('.permanent-progress-timestamp');
  if (progressFilled) progressFilled.style.width = '0%';
  if (progressTimestamp) progressTimestamp.textContent = '0:00 / 0:00';
  scrayShowBarPct(0);

  // ✅ Strip bookmark markers off the bar. currentPlayingVideo is already
  // null above, so renderBookmarkMarkers() clears and then draws nothing;
  // the direct removal first covers the case where it isn't defined yet.
  document.querySelectorAll('.progress-bookmark-marker').forEach(m => m.remove());
  if (typeof window.renderBookmarkMarkers === 'function') {
      window.renderBookmarkMarkers();
  }

  // ✅ Drop the per-video orientation sizing so the empty player goes back
  // to its default landscape shape. At page load (pre-play) the container
  // carries neither class, so removing both - rather than forcing
  // .video-landscape - is what genuinely matches the pre-play state.
  window.currentVideoOrientation = 'L';
  document.body.classList.remove('video-loading-landscape');
  if (container) {
      container.classList.remove('video-portrait', 'video-landscape');
  }

  // ✅ Nothing is loaded any more - hide the player outright rather than
  // leaving an empty frame sitting there. Both the player Stop button and
  // the corner C button route through here, so both hide it.
  setPlayerIdle(true);

  console.log('Player fully reset to pre-play state');
} catch (err) {
    console.warn("Error resetting player:", err);
}
}
// Public API
window.inlineVideoPlayer = {
play: playVideoInline,
stop: resetVideoInline,
reset: resetVideoInline,
attachBasketButtons: attachBasketPlayButtons
};
window.downloadVideo = downloadVideoInline;

// Export globally
window.showDownloadError = showDownloadError;
window.showVideoError = showVideoError;

// =========================================
// VLC PLAYER  (native 15.77)
// =========================================
// Files AVFoundation can't play (.wmv, .avi, .flv, .mkv, .mpg, .rm, .asf...)
// open in a full-screen VLCKit player instead - ScrayVLCPlayer.swift, bridge
// action vlcPlay. It's a separate, simpler player: tap, double-tap skip,
// drag to scrub, drag down to close, pinch zoom, turn sideways, next.
//
// History was already added by playVideoInline. The watch is counted when
// the player closes, on the same thresholds as WATCH TRACKING: 10s watched
// counts a view, and the seconds go to time_viewed.
//
// native 15.283: it asks before opening (scrayAskVlc), except from the VLC
// button, which is asking for it. X in the VLC player closes it and does what
// the player's own X does; >, the next in the list. Either may land on another
// file for VLC, which asks again. The web player underneath is left as it was
// (MPB, MPFS or FLS), so an mp4 plays on in that.
//
// Returns straight away; the VLC player runs on its own. onUnavailable runs
// if this IPA has no VLC (an older build with newer web files).
// native 15.245: opts is for the VLC button - { viewCounted: the web player
// already counted this sitting's view, onClose(res): what to do on close
// instead of stopping the web player }. onViewCounted(): VLC counted one.
const scrayVlcHere = () => !!window.ScrayBridge && typeof window.ScrayBridge.vlcPlay === 'function';
/** A type <video> never plays (the list playVideoInline refuses). */
const scrayOnlyVlcPlays = v => MPFS_PRE_NO_PLAY.has(String((v && v.filename) || '').split('.').pop().toLowerCase());
// Files turned down at the prompt since the last video that did play: > and swipes step past them.
const scrayVlcDeclined = new Set();

let scrayVlcAskOpen = null;                      // settles the prompt on screen
const scrayCloseVlcAsk = () => { if (scrayVlcAskOpen) scrayVlcAskOpen('gone'); };

/**
 * "Open in VLC?" with the file's name. Resolves 'open', 'no', or 'gone' when
 * another play took over. why: a line above the name, for a file that should have played.
 */
function scrayAskVlc(video, why = '') {
    scrayCloseVlcAsk();
    return new Promise(resolve => {
        const modal = document.createElement('div');
        modal.className = 'basket-json-modal scray-vlc-ask';
        const box = document.createElement('div');
        box.className = 'basket-json-modal-content';
        const add = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; n.textContent = text; box.appendChild(n); return n; };
        add('h3', 'scray-vlc-ask-title', 'Open in VLC?');
        if (why) add('p', 'scray-vlc-ask-why', why);
        const scene = (window.scrayStashNames && window.scrayStashNames.parts(video)) ? scrayPlayerStashName(video) : '';
        if (scene && scene !== video.filename) add('p', 'scray-vlc-ask-scene', scene);
        add('p', 'scray-vlc-ask-name', video.filename || video.name || 'this video');
        const row = document.createElement('div');
        row.className = 'scray-vlc-ask-row';
        const btn = (cls, text, answer) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = cls; b.textContent = text;
            b.addEventListener('click', e => { e.stopPropagation(); settle(answer); });
            row.appendChild(b);
            return b;
        };
        const settle = answer => {
            if (scrayVlcAskOpen !== settle) return;
            scrayVlcAskOpen = null;
            document.removeEventListener('keydown', onKey, true);
            modal.remove();
            resolve(answer);
        };
        const onKey = e => {
            if (e.key !== 'Escape' && e.key !== 'Enter') return;
            e.preventDefault(); e.stopPropagation();
            settle(e.key === 'Enter' ? 'open' : 'no');
        };
        btn('scray-vlc-ask-no', 'Not now', 'no');
        btn('scray-vlc-ask-open', 'Open in VLC', 'open');
        box.appendChild(row);
        modal.appendChild(box);
        modal.addEventListener('click', e => { if (e.target === modal) settle('no'); });
        document.addEventListener('keydown', onKey, true);
        scrayVlcAskOpen = settle;
        document.body.appendChild(modal);
    });
}

// ---- X and > in the VLC player: the play they start knows it came from there
let scrayVlcHandOn = null;                       // { close, surface, at }
function scrayTakeVlcHandOn() {
    const h = scrayVlcHandOn;
    scrayVlcHandOn = null;
    return h && Date.now() - h.at < 10000 ? h : null;
}
const scrayPlayerSurface = () => (!window.plyrPlayer?.fullscreen?.active ? 'MPB' : manualRotationActive ? 'FLS' : 'MPFS');

/** Back from VLC to a video for the web player: in the mode it was in when VLC opened. It normally still is. */
function scrayRestoreVlcSurface(surface) {
    if (surface === 'MPB' || scrayPlayerSurface() === surface) return;
    const until = Date.now() + 20000;
    const onPlaying = e => {
        const p = window.plyrPlayer;
        if (Date.now() < until && (!p || e.target !== p.media)) return;
        document.removeEventListener('playing', onPlaying, true);
        if (Date.now() >= until || scrayPlayerSurface() === surface) return;
        if (surface === 'FLS') toggleManualRotation(); else p.fullscreen.enter();
    };
    document.addEventListener('playing', onPlaying, true);
}

window.scrayPlayInVlc = function (video, startAt, previewOnly, onUnavailable, opts = {}) {
    const unavailable = (why) => {
        console.warn('[vlc] not available:', why);
        if (typeof onUnavailable === 'function') onUnavailable();
    };
    if (!window.ScrayBridge || typeof window.ScrayBridge.vlcPlay !== 'function') {
        unavailable('no bridge');
        return;
    }
    const isLocal = video.driveId === 'local' || (video.accountKey || '').startsWith('local::');
    const job = {
        url: isLocal ? null : (video.downloadUrl || null),
        localPath: isLocal ? (video.oneDriveId || null) : null,
        title: (window.scrayStashDisplayName && window.scrayStashDisplayName(video)) || video.filename || '',
        start: (typeof startAt === 'number' && startAt > 0) ? startAt : 0
    };
    if (!job.url && !job.localPath) { unavailable('no address'); return; }

    // Whatever the web player had going stops, and its loading state clears.
    try { window.plyrPlayer && window.plyrPlayer.pause(); } catch {}
    window.endVideoLoadHold?.();
    const lo = document.getElementById('plyr-loading-overlay');
    if (lo) lo.style.display = 'none';
    if (window.fullscreenReloadActive) window.endFullscreenReload?.();   // nothing is loading behind VLC (15.283)
    console.log(`[vlc] playing ${video.filename}`);
    const playGen = window.scrayPlayGen;
    const surface = scrayPlayerSurface();

    window.ScrayBridge.vlcPlay(job).then((res) => {
        res = res || {};
        const watched = Math.floor(Number(res.watched) || 0);
        console.log(`[vlc] closed ${video.filename} - ${watched}s watched${res.random ? ', X' : res.next ? ', next' : ''}`
            + (res.audioReleased === undefined ? '' : `, audio ${res.audioReleased ? 'released' : 'NOT released'} after ${res.releaseMs} ms`));
        const trackOn = typeof window.queueExcelUpdate === 'function'
            && (typeof window.isAutoTrackEnabled !== 'function' || window.isAutoTrackEnabled());
        if (!previewOnly && trackOn && watched >= SCRAY_VIEW_THRESHOLD_S) {
            if (!opts.viewCounted) {
                window.queueExcelUpdate(video, { increment_views: true, played_now: true })
                    .catch(err => console.warn('[vlc] view not recorded:', err));
                opts.onViewCounted?.();
            }
            window.queueExcelUpdate(video, { add_time_viewed: watched })
                .catch(err => console.warn('[vlc] time not recorded:', err));
        }
        // Another video was started while VLC was closing (native 15.274): leave it be.
        if (window.scrayPlayGen !== playGen) return;
        const close = () => {
            if (typeof opts.onClose === 'function') opts.onClose(res);
            else window.inlineVideoPlayer?.stop?.();
        };
        if (res.random || res.next) {
            scrayVlcHandOn = { close, surface, at: Date.now() };
            if (res.random) scrayPlayerRandom(); else window.playNextInCurrentList();
        } else {
            close();
        }
    }).catch((err) => unavailable(err && err.message || err));
};
// The VLC button (native 15.245): play the current video in VLC from where the
// web player is. Closing VLC comes back to the web player, paused at the point
// VLC got to.
window.scrayOpenCurrentInVlc = async function () {
    const video = window.currentPlayingVideo;
    const plyr = window.plyrPlayer;
    if (!video || !plyr) return;
    const startAt = Number(plyr.currentTime) || 0;
    const session = (scrayWatchSession && scrayWatchSession.video?.filename === video.filename)
        ? scrayWatchSession : null;
    try { plyr.pause(); } catch {}
    // A OneDrive / Hetzner link may have expired since this video was loaded.
    try { await refreshVideoBeforeUse(video); }
    catch (err) { console.warn('[vlc] link not refreshed:', err && err.message); }
    if (window.currentPlayingVideo !== video) return;   // moved on while waiting
    const unavailable = () => {
        if (typeof showVideoError === 'function') showVideoError('VLC could not be opened for this video', video);
    };
    window.scrayPlayInVlc(video, startAt, !!session?.noCount, unavailable, {
        viewCounted: !!session?.viewCounted,
        onViewCounted: () => { if (session) session.viewCounted = true; },
        onClose: (res) => {
            const at = Number(res.position) || 0;
            if (window.currentPlayingVideo === video && !res.ended && at > 0) {
                try { plyr.currentTime = at; } catch {}
            }
        }
    });
};

// VLC as the fallback (native 15.247): an MP4 / M4V / MOV / WebM the web player
// can't play goes to VLC - it asks first (15.283). Once per play. True if VLC,
// or its prompt, has it. Turned down, the player stays where it is, so X, >
// or a swipe carries on from there.
let scrayVlcFallbackGen = null;
window.scrayVlcFallback = function (video, at) {
    if (!video || window.currentPlayingVideo !== video) return false;
    if (!/\.(mp4|m4v|mov|webm)$/i.test(video.filename || '') || !window.ScrayBridge?.vlcPlay) return false;
    if (scrayVlcFallbackGen === window.scrayPlayGen) return true;
    scrayVlcFallbackGen = window.scrayPlayGen;
    const isLocal = video.driveId === 'local' || (video.accountKey || '').startsWith('local::');
    const code = window.plyrPlayer?.media?.error?.code;
    const startAt = at || Number(window.plyrPlayer?.currentTime) || window.scrayPendingStartAt || 0;
    const session = (scrayWatchSession && scrayWatchSession.video?.filename === video.filename)
        ? scrayWatchSession : null;
    console.warn(`[player] ${video.filename} won't play here - asking about VLC`);
    window.scrayTwoWay?.unwatch();          // no more retries behind VLC
    window.endFullscreenReload?.();
    const failed = () => {
        if (isLocal && code !== 3) showFileNotFoundError(video);
        else showVideoError('This video could not be played, here or in VLC', video);
    };
    window.endVideoLoadHold?.();
    const gen = window.scrayPlayGen;
    scrayAskVlc(video, at ? 'The player stopped part-way through this one.' : 'The player can\'t play this one.').then(answer => {
        if (window.scrayPlayGen !== gen || window.currentPlayingVideo !== video) return;
        const lo = document.getElementById('plyr-loading-overlay');
        if (lo) lo.style.display = 'none';
        if (answer !== 'open') { try { window.plyrPlayer?.pause(); } catch {} return; }
        window.scrayPlayInVlc(video, startAt, !!session?.noCount, failed, {
            viewCounted: !!session?.viewCounted,
            onClose: (res) => {
                window.inlineVideoPlayer?.stop?.();
                // VLC never got a length: a phone file that has most likely gone.
                if (isLocal && code !== 3 && !(Number(res.duration) > 0)) showFileNotFoundError(video);
            }
        });
    });
    return true;
};

// A refused load shows as 'error' on the <source> (it doesn't bubble, hence
// capture) or on the element itself.
function scrayWatchForVlcFallback(media, video) {
    if (!media || !video) return;
    const bare = (u) => String(u || '').split('?')[0];
    const address = video.downloadUrl;
    media.addEventListener('error', (e) => {
        const t = e.target;
        const isSource = t && t.tagName === 'SOURCE';
        if (isSource && t.nextElementSibling) return;                  // another <source> still to try
        const failed = isSource ? t.src : (media.currentSrc || media.getAttribute('src'));
        if (!media.isConnected || bare(failed) !== bare(address)) return;
        if (media.scrayLastAt > 1) return;                             // stopped part-way, handled above
        // Two-way or its chunked retry is still on it.
        if (window.scrayTwoWay?.active || window.scrayTwoWay?.retrying(media)) return;
        window.scrayVlcFallback(video);
    }, true);
}

// A video that stops part-way with an error (picker 15.171 / native 15.249):
// keep the place and carry on, instead of the player going black at 0:00.
// Where there's VLC it takes over from that spot. Otherwise, and for a dropped
// link (code 2), the same file is loaded again there - a little further on if
// it was the picture that broke - three times at most.
// media.scrayLastAt > 1 is what tells the start-up retries to leave it alone.
function scrayWatchForMidPlayError(media, video) {
    if (!media || !video) return;
    let tries = 0, busy = false;
    const note = () => { if (!media.error && media.currentTime > 0) media.scrayLastAt = media.currentTime; };
    media.addEventListener('timeupdate', note);
    media.addEventListener('seeking', note);
    media.addEventListener('error', async (e) => {
        const t = e.target;
        if (t && t.tagName === 'SOURCE' && t.nextElementSibling) return;   // another <source> still to try
        const at = media.scrayLastAt || 0;
        const code = media.error?.code || 0;
        if (busy || at <= 1 || code === 1 || !media.isConnected || window.currentPlayingVideo !== video) return;
        if (window.scrayTwoWay?.active) return;   // it falls back to the plain copy at the same spot itself
        console.warn(`[player] ${video.filename} stopped at ${at.toFixed(1)} s (media error ${code})`);
        if (code !== 2 && window.scrayVlcFallback?.(video, at)) return;
        if (++tries > 3) {
            showVideoError(`Playback stopped at ${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')} and could not carry on`, video);
            return;
        }
        busy = true;
        const to = code === 2 ? at : at + 2 * tries;
        let url = video.downloadUrl;
        const isLocal = video.driveId === 'local' || (video.accountKey || '').startsWith('local::');
        if (!isLocal) {
            try { url = (await refreshVideoBeforeUse(video))?.downloadUrl || url; }
            catch (err) { console.warn('[player] link not refreshed:', err && err.message); }
        }
        busy = false;
        if (!url || !media.isConnected || window.currentPlayingVideo !== video) return;
        media.addEventListener('loadedmetadata', () => {
            try { media.currentTime = to; } catch {}
            media.play().catch(() => {});
        }, { once: true });
        media.scrayLastAt = to;
        while (media.firstChild) media.removeChild(media.firstChild);
        if (media.srcObject) media.srcObject = null;
        media.src = url;
        media.load();
    }, true);
}

window.showFileNotFoundError = showFileNotFoundError;
window.playNextInCurrentList = playNextInCurrentList;

/**
 * Delete the playing video, then play the one after it (native 15.190).
 * scrayDeleteSnapshot is taken when Delete is confirmed - BEFORE the file goes, while the list still has it, so
 * "the one after" is known - and is null when the file being deleted is not the one playing. After the delete
 * has gone through, scrayPlayAfterDelete plays that next video from the list as it now stands (the list has
 * shrunk by one, so the next one sits where the deleted one was). A list of one has nothing to
 * move on to, and the player is left alone. (TikTok mode's own "next" went with the mode in native 15.213.)
 *
 * native 15.285: it stays in MPFS or FLS. The delete used to press Stop to let go of the file, and Stop leaves
 * fullscreen. It calls scrayReleaseForDelete now: with a next video known, that lets go of the file and nothing
 * else. In MPFS the next one then goes in as a swipe's does (a preloaded one is instant); in FLS as X's does, but
 * with fullscreen put back in the same turn. Neither mode comes off the screen, even for a moment. If the delete fails, the video comes back where it was.
 */
let scrayDeletePlan = null;      // the snapshot of the delete under way
let scrayDeleteHeld = null;      // { video, ctx, idx, at, surface } - what was let go of, still in its mode
window.scrayDeleteSnapshot = function (video) {
    scrayDeletePlan = null;
    const cur = window.currentPlayingVideo;
    const idOf = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? null) : null);
    if (!video || !cur) return null;
    const same = (idOf(video) != null && idOf(video) === idOf(cur)) || (idOf(video) == null && video.filename && video.filename === cur.filename);
    if (!same) return null;
    let next = null;
    const ctx = currentListContext;
    if (!next && ctx !== null) {
        const list = getVideoListByContext();
        if (Array.isArray(list) && list.length > 1) {
            let at = (ctx === 'main' || ctx === 'bookmarks') ? scrayPlayingIndexIn(list) : currentVideoIndex;
            if (!(list[at] && idOf(list[at]) === idOf(video))) {
                const f = list.findIndex(v => idOf(v) === idOf(video));
                if (f >= 0) at = f;
            }
            const cand = list[(at + 1) % list.length];
            if (cand && idOf(cand) !== idOf(video)) next = cand;
        }
    }
    if (!next || idOf(next) === idOf(video)) return null;
    scrayDeletePlan = { next, ctx, deletedId: idOf(video) };
    return scrayDeletePlan;
};

/**
 * The file being deleted is the one playing: let go of it. streaming: its copy has already gone from the box, so
 * there is nothing to unload - it is only paused, and its last picture stays up until the next one is there.
 * Out of fullscreen, or with no next video to go to, it is Stop, as it was.
 */
window.scrayReleaseForDelete = function (streaming) {
    const plan = scrayDeletePlan, p = window.plyrPlayer;
    const picture = plan && typeof window.scrayIsImageFile === 'function' && window.scrayIsImageFile(plan.next);
    if (!plan || picture || pipMode || !p?.fullscreen?.active) { window.inlineVideoPlayer?.stop?.(); return; }
    scrayDeleteHeld = { video: window.currentPlayingVideo, ctx: currentListContext, idx: currentVideoIndex,
        at: p.currentTime || 0, surface: scrayPlayerSurface() };
    window.scrayPlayRequestToken = (window.scrayPlayRequestToken || 0) + 1;     // one waiting out its preview gives way
    // The card, unless the next one is already loaded (MPFS). Before the pause, so it doesn't bring the controls back.
    if (!scrayIsMpfsNow()) { if (!streaming) { scrayShowPreviewTitle(plan.next); window.beginVideoLoadHold?.(); } }
    else if (!streaming && !scrayMpfsPreReady(scrayMpfsPreSlotFor({ video: plan.next }))) { mpfsWaitTok++; scrayMpfsWaitBegin(plan.next); }
    p.pause();
    window.scrayTwoWay?.stop();
    window.scrayTwoWay?.unwatch();
    if (!streaming && p.media) {
        while (p.media.firstChild) p.media.removeChild(p.media.firstChild);
        p.media.removeAttribute('src');
        p.media.load();
    }
    window.currentPlayingVideo = null;
    window.scrayMarkPlayingRows?.();
};

/** The delete didn't go through (or was given up after that): what was let go of plays on from where it was. */
window.scrayDeleteFailed = function () {
    const h = scrayDeleteHeld;
    scrayDeletePlan = scrayDeleteHeld = null;
    if (h && !window.currentPlayingVideo) scrayPlayInMode(h.video, h.ctx, h.idx, h.at);
};

/** Play a video without leaving MPFS (as a swipe's, from its preload if there is one) or FLS. Out of them: as ever. */
function scrayPlayInMode(video, ctx, idx, startAt = null) {
    if (!scrayIsMpfsNow()) { window.inlineVideoPlayer.play(video, ctx, idx, startAt, { stay: true }); return; }
    scrayMpfsSwapNow();
    const sl = startAt > 0 ? null : scrayMpfsPreSlotFor({ video });
    mpfsWaitTok++;
    if (!scrayMpfsPreReady(sl) && !scrayOnlyVlcPlays(video)) scrayMpfsWaitBegin(video);
    scrayMpfsNavPlay({ video, ctx, idx }, sl, startAt);
}
window.scrayPlayAfterDelete = function (snap) {
    if (!snap || !snap.next || !window.inlineVideoPlayer) return false;
    const idOf = v => (v ? (v.oneDriveId ?? v.idFromAPI ?? null) : null);
    const ctx = snap.ctx;
    const held = scrayDeleteHeld;
    scrayDeletePlan = scrayDeleteHeld = null;
    // Another video was started while the delete ran: leave it be.
    if (held && window.currentPlayingVideo) return false;
    currentListContext = ctx;      // Stop clears it, and then the next one's place in the list couldn't be found
    const list = ctx !== null && Array.isArray(getVideoListByContext()) ? getVideoListByContext() : [];
    let at = list.findIndex(v => idOf(v) === idOf(snap.next));
    if (at < 0) { at = 0; }
    console.log(`[delete] the playing video is gone - playing the next one: ${snap.next.filename}`);
    // A file for VLC asks first. Turned down, there is nothing to go back to: stop.
    if (held) scrayVlcHandOn = { close: () => window.inlineVideoPlayer.stop(), surface: held.surface, at: Date.now() };
    scrayPlayInMode(snap.next, ctx, at);
    return true;
};
window.playPreviousInCurrentList = playPreviousInCurrentList;

// Init
document.addEventListener("DOMContentLoaded", () => {
createPlayerElement();
attachBasketPlayButtons();

// ✅ Nothing has played yet - start hidden. playVideoInline un-hides.
setPlayerIdle(true);

// Create the bottom-dock backdrop once, appended to body so it's
// always above the page but its z-index keeps it below pills/corner buttons
if (!document.getElementById('bottomDockBackdrop')) {
    const backdrop = document.createElement('div');
    backdrop.id = 'bottomDockBackdrop';
    document.body.appendChild(backdrop);
}

computeBottomDock();

// On mobile portrait, #topSpacer reserves blank space above the title so
// that scrollIntoView calls elsewhere (e.g. focusing the docked search
// box) don't push the console/buttons/account pills off-screen. But that
// same spacer means a fresh page load starts showing blank spacer space
// at the very top instead of the title/console. "Bookmark" the top of
// the page (the h1) - but since account restoration and video player
// setup keep resizing the spacer/layout during load, fixed-delay retries
// end up chasing a moving target and can overshoot. Instead, poll h1's
// position every frame and only lock in the scroll once it has stopped
// moving for a short stretch.
(function stabilizeAndScrollToPageBookmark() {
    // TESTING: disabled. The per-frame re-anchor below fights any scroll the
    // user makes during the first 3s after load. Remove this line to restore.
    return;

})();
});

// ========================
// Update now playing highlight when basket changes
// ========================
function updateNowPlayingBasketHighlight() {
const videoInfoEl = document.getElementById("currentVideoInfo");
if (!videoInfoEl) return;

// Find the filename span - it has title "Click to rename file"
const spans = videoInfoEl.querySelectorAll('span');
if (spans.length === 0) return;

// Get the filename span (has cursor pointer and "rename" in title)
let filenameSpan = null;
for (let i = spans.length - 1; i >= 0; i--) {
    if (spans[i].style.cursor === 'pointer' && 
        spans[i].title && 
        spans[i].title.toLowerCase().includes('rename')) {
        filenameSpan = spans[i];
        break;
    }
}

if (!filenameSpan) {
    console.warn('Could not find filename span for basket highlight');
    return;
}

// Check if currently playing video is in basket
const currentVideo = window.currentPlayingVideo;
if (!currentVideo) return;

let oneDriveId = currentVideo.oneDriveId ?? currentVideo.idFromAPI ?? null;
const isInBasket = window.basketVideos && window.basketVideos.some(v => v.oneDriveId === oneDriveId);

if (isInBasket) {
    filenameSpan.style.backgroundColor = 'rgb(249,215,221)';
    filenameSpan.style.padding = '2px 4px';
    filenameSpan.style.borderRadius = '2px';
} else {
    filenameSpan.style.backgroundColor = 'transparent';
    filenameSpan.style.padding = '0';
}
}

// Export for use in basket.js
window.updateNowPlayingBasketHighlight = updateNowPlayingBasketHighlight;

// ✅ CRITICAL FIX: Add safeguard observer to prevent video info from disappearing
function ensureVideoInfoExists() {
// Only run if a video is currently loaded
if (!window.currentPlayingVideo) return;

const videoInfo = document.getElementById('currentVideoInfo');
const container = document.getElementById('inlineVideoContainer');

// If video info is missing but should exist, recreate it
if (!videoInfo && container && window.currentPlayingVideo) {
    console.warn('Video info element disappeared - recreating it');
    const newVideoInfo = document.createElement("div");
    newVideoInfo.id = "currentVideoInfo";
    newVideoInfo.className = "current-video-info";
    container.insertAdjacentElement("afterend", newVideoInfo);
    
    // Rebuild the content
    if (typeof window.rebuildVideoInfoDisplay === 'function') {
        window.rebuildVideoInfoDisplay(window.currentPlayingVideo);
    }
    
    console.log('✅ Restored video info display');
}
}

// Check periodically (every 2 seconds) if video info needs restoration
setInterval(ensureVideoInfoExists, 2000);

// ✅ PERFORMANCE (native 13.180): a second copy of this safeguard used to
// watch EVERY DOM change in the whole page (subtree MutationObserver on
// <body>) - the clock ticking, the timestamp on every timeupdate, list
// re-renders - to do the same check the 2-second poll above already does.
// That turned every DOM write in the app into extra work. Removed; the poll
// stays.

})();
// ============================================================================
// STALL RESCUE (native 15.100 / picker 15.83)
// A stream sometimes stops mid-play and never carries on: the picture sits,
// nothing more arrives, and a seek - any seek - gets it going again, while a
// replay doesn't stall at the same spot. That's a request that has gone quiet
// (the Hetzner path is phone -> gateway -> Storage Box, and the box can stall
// a read), and the player waits on it rather than asking again. A seek makes
// it ask again, so this does what you were doing by hand: while the video is
// meant to be playing, if neither the time nor what's buffered ahead has
// moved for SCRAY_STALL_MS, it nudges the position a hair forward. At most
// SCRAY_STALL_TRIES nudges at one spot, a little further each time; each one
// is logged as [stall] so a report shows when and where.
// Leaves alone: paused, ended, hidden page, a scrub in progress (the scrub
// has its own watchdog), nothing loaded.
// ============================================================================
(() => {
    const SCRAY_STALL_MS = 4000;       // ⚙️ no progress this long while playing = stalled
    const SCRAY_STALL_TRIES = 3;       // ⚙️ nudges at one spot before leaving it be
    const SCRAY_STALL_STEP_S = 0.1;    // ⚙️ first nudge; the 2nd is twice that, and so on
    const SCRAY_STALL_TICK_MS = 1000;

    let lastT = -1, lastBuf = -1, quietSince = 0;
    let tries = 0, triedAt = -10;

    const mediaEl = () => {
        const m = window.plyrPlayer && window.plyrPlayer.media;
        return m && m.tagName === 'VIDEO' ? m : null;
    };
    // End of the buffered stretch the playhead is in (or just short of).
    const bufferedEnd = (m, t) => {
        const b = m.buffered;
        for (let i = 0; i < b.length; i++) {
            if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i);
        }
        return t;
    };

    setInterval(() => {
        const m = mediaEl();
        if (!m || document.hidden || m.paused || m.ended || !m.currentSrc || m.readyState === 0
            || document.body.classList.contains('scray-scrubbing')) {
            lastT = -1; lastBuf = -1; quietSince = 0;
            return;
        }
        const t = m.currentTime, buf = bufferedEnd(m, t), now = Date.now();
        if (Math.abs(t - lastT) > 0.05 || buf > lastBuf + 0.05) {
            lastT = t; lastBuf = buf; quietSince = now;
            if (Math.abs(t - triedAt) > 2) tries = 0;   // moved on from the last stall
            return;
        }
        if (!quietSince) { quietSince = now; return; }
        if (now - quietSince < SCRAY_STALL_MS) return;

        const samePlace = Math.abs(t - triedAt) <= 2;
        if (samePlace && tries >= SCRAY_STALL_TRIES) return;   // given up here
        tries = samePlace ? tries + 1 : 1;
        triedAt = t;
        const dur = isFinite(m.duration) ? m.duration : Infinity;
        const to = Math.min(t + SCRAY_STALL_STEP_S * tries, dur - 0.5);
        console.warn(`[stall] stuck ${((now - quietSince) / 1000).toFixed(0)}s at ${t.toFixed(1)}s ` +
            `(buffered to ${buf.toFixed(1)}s, readyState ${m.readyState}, networkState ${m.networkState}) - ` +
            `nudging to ${to.toFixed(2)}s, try ${tries}/${SCRAY_STALL_TRIES}`);
        window.scrayStallRescues = (window.scrayStallRescues || 0) + 1;
        quietSince = now;   // the nudge gets its own window
        try { m.currentTime = to; } catch (e) { /* nothing loaded to seek in */ }
    }, SCRAY_STALL_TICK_MS);
})();
