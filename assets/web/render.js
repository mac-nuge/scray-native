// render.js

/**
* Update the pink highlight state in both main list and random list
* based purely on whether the video exists in basketVideos.
*/
function updateBasketHighlights() {
  const allListItems = document.querySelectorAll('#playlist li, #taggedVideosContainer li');
  allListItems.forEach(li => {
      const videoIdInLi = li.dataset.videoId;
      if (basketVideos.some(v => v.oneDriveId === videoIdInLi)) {
          li.classList.add('basket-added');
      } else {
          li.classList.remove('basket-added');
      }
  });
  // Folder groups (they have no video id of their own, so the loop above just
  // cleared them) - pink when every file is in the basket.
  if (typeof scrayRefreshGroupBasketState === 'function') scrayRefreshGroupBasketState();
  scrayMarkPlayingRows();
}

/**
* The playing video's row goes green in the main list (13.176). Keyed off
* window.currentPlayingVideo, so it follows every way a play starts - P, a row
* tap, X, R, next/previous. Called from updateBasketHighlights, which every list
* render and basket change already runs, and from player.js when a play starts
* and when Stop clears it, so the row is right wherever the list is scrolled or
* however deep it has been loaded.
*
* A basketed playing row keeps its pink on the number (style.css). A folder
* group holding the playing file is marked too, so it shows while collapsed.
*/
function scrayMarkPlayingRows() {
  const v = window.currentPlayingVideo;
  const id = v ? String(v.oneDriveId ?? v.idFromAPI ?? '') : '';
  const lists = '#taggedVideosContainer, #panelTaggedList';
  document.querySelectorAll(`:is(${lists}) li.lc-playing, :is(${lists}) li.lc-playing-group`).forEach(li => {
    li.classList.remove('lc-playing', 'lc-playing-group');
  });
  if (!id) return;
  document.querySelectorAll(`:is(${lists}) li[data-video-id="${CSS.escape(id)}"]`).forEach(li => {
    li.classList.add('lc-playing');
    const group = li.parentElement && li.parentElement.closest('li.lc-group');
    if (group) group.classList.add('lc-playing-group');
  });
}
window.scrayMarkPlayingRows = scrayMarkPlayingRows;

/**
* Build one <li> for a video row: numbering, clickable path, score badge,
* size/duration, the button group and the row-level click handlers.
*
* This block used to be pasted twice - once in renderVideoList, once in
* appendVideoList - and the two copies had already drifted in whitespace and
* comments. Both now call this, and so does the bookmarks page.
*
* @param {Object} video       - the video to render
* @param {string} listContext - which list this row belongs to ('main',
*                               'random', 'bookmarks'). Handed to
*                               inlineVideoPlayer.play so next/previous walk
*                               the right list.
* @param {number} index       - 0-based position within that list
* @param {Object} [options]
*        onPlay - replaces the P button's action outright. The bookmarks page
*                 uses this to start at the bookmark's timestamp.
*        prefix - a Node inserted ahead of the row numbering. The bookmarks
*                 page uses this for the note + timestamp.
* @returns {HTMLLIElement}
*/
function buildVideoRow(video, listContext, index, options = {}) {
   const li = document.createElement('li');
   li.style.marginBottom = "4px";

   const vidId = video.oneDriveId ?? video.idFromAPI ?? null;
   li.dataset.videoId = vidId;

// Display name/path
const nameSpan = document.createElement("span");
nameSpan.textContent = `${index + 1}. `;
nameSpan.style.whiteSpace = "normal";
nameSpan.style.wordBreak = "break-word";
nameSpan.style.overflowWrap = "break-word";

// Add clickable path
const pathFragment = createClickablePath(video, true, true);
pathFragment.childNodes.forEach(node => {
if (node.nodeType === 1) {
  node.style.fontSize = "0.75rem";
  // Apply non-MP4 color to filename only
  if (node.textContent === video.filename && 
      (video.filename || '').split('.').pop().toLowerCase() !== 'mp4') {
    node.style.color = '#be7b7bff';
  }
}
});
nameSpan.appendChild(pathFragment);

// Apply highlighting AFTER appending to DOM
if (window.currentSearchTerms && window.currentSearchTerms.length > 0) {
   applyHighlightingToElement(nameSpan, window.currentSearchTerms);
}

 nameSpan.style.display = "inline";
 li.appendChild(nameSpan);

  // Score display (if available from Excel)
 const scoreSpan = document.createElement("span");
 scoreSpan.className = "list-score-badge";
 if (video.user_score !== undefined && video.user_score !== null) {
   scoreSpan.textContent = ` [${video.user_score}]`;
     scoreSpan.style.marginLeft = "4px";
     scoreSpan.style.fontSize = "0.65rem";
     scoreSpan.style.color = "#ff9800";
     scoreSpan.style.fontWeight = "bold";
     scoreSpan.style.display = "inline";
     li.appendChild(scoreSpan);
 }

// Flag videos on this device that have no row in the SQLite catalogue.
 // They still play and still score — the scores just stay local, because
 // Native never auto-creates catalogue rows. Tapping the badge looks for a
 // catalogue entry with the same file size and adopts its key on confirmation.
 if (video.inCatalogue === false) {
     const notInCatSpan = document.createElement("span");
     notInCatSpan.className = "not-in-catalogue-badge";
     notInCatSpan.textContent = "⚠";
     notInCatSpan.title = "Not in the SQLite catalogue — tap to check for a match";
     notInCatSpan.style.cursor = "pointer";
     notInCatSpan.style.padding = "4px 6px";
     notInCatSpan.onclick = (e) => { e.stopPropagation(); window.scrayTryFingerprintMatch(video, notInCatSpan); };
     li.appendChild(notInCatSpan);
 }
 // Catalogued, but nothing in OneDrive yet (native 13.53) - see scrayNeedsOneDriveCopy.
 if (scrayNeedsOneDriveCopy(video)) li.appendChild(scrayNoOneDriveBadge(video, "4px 6px"));

// Size + Duration
 const sizeDurSpan = document.createElement("span");
 if (video.path === "yet-to-upload" || (Array.isArray(video.tags) && video.tags.includes("yet-to-upload"))) {
     sizeDurSpan.textContent = "";
 } else {
     sizeDurSpan.textContent = ` [${formatFileSize(video.sizeBytes)}, ${formatDuration(window.scrayDisplayDurationMs ? window.scrayDisplayDurationMs(video) : video.durationMs)}]`;
 }
 sizeDurSpan.style.marginLeft = "6px";
 sizeDurSpan.style.display = "inline";
 li.appendChild(sizeDurSpan);

 const buttons = buildVideoRowButtons(video, listContext, index, options);

const btnContainer = createCompactButtonGroup(buttons, 5, video);

li.appendChild(btnContainer);

// ✅ Right-click context menu
li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showContextMenu(buttons.slice(3), e); // Show overflow menu (buttons after first 3)
});

// ✅ Click anywhere on list item (except buttons and clickable tags) to open rename modal
li.style.cursor = 'pointer';
li.addEventListener('click', async (e) => {
   // Don't trigger if clicking on buttons
   if (e.target.closest('.compact-btn-group')) return;
   if (e.target.closest('button')) return;
   
   // Don't trigger if clicking on clickable tags (folders or bracket tags)
   if (e.target.style.textDecoration === 'underline') return;
   
   // Open rename modal
   if (typeof window.showRenameModal === 'function') {
       await window.showRenameModal(video);
   }
});

 if (options.prefix) li.insertBefore(options.prefix, li.firstChild);

 return li;
}
window.scrayBuildVideoRow = buildVideoRow;

/**
* The per-video button specs: P, D, ★, B, BM and the overflow actions.
* Lifted out of buildVideoRow so the main list's open rows get the
* identical set - one list of actions, not two drifting copies.
*/
function buildVideoRowButtons(video, listContext, index, options = {}) {
  // Check if yet-to-upload
 const isYetToUpload = video.path === "yet-to-upload" || 
                       (Array.isArray(video.tags) && video.tags.includes("yet-to-upload"));
  
 // ✅ Create compact button group
 const buttons = [
  {
      label: "P",
      title: "Play video",
      color: "#28a745",
      onClick: () => (options.onPlay
          ? options.onPlay()
          : inlineVideoPlayer.play(video, listContext, index))
  },
  {
     label: "D",
     title: "Download",
     disabled: isYetToUpload,
     onClick: async () => {
         try {
             let vid = video;
             vid = await refreshVideoBeforeUse(vid);
             if (vid && typeof window.scrayHetznerDownload === "function" && window.scrayHetznerDownload(vid)) {
                 // native 15.10: a Hetzner file downloads in the in-app browser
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
  title: "Add to basket",
  color: "#e91e63",
  onClick: () => {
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
      const existingIndex = basketVideos.findIndex(v => v.oneDriveId === oneDriveId);
      if (existingIndex >= 0) {
          // remove from basket
          basketVideos.splice(existingIndex, 1);
          saveBasket();
          renderBasket();
      } else {
          addToBasket({ ...video, oneDriveId, driveId });
      }
      updateBasketHighlights();
  }
},
{
   label: "BM",
   title: "Bookmarks",
   color: window.scrayHasBookmarks(video) ? "#6f42c1" : "#ece6f6",
   textColor: window.scrayHasBookmarks(video) ? "white" : "#6f42c1",
   onClick: (e) => {
       e.stopPropagation();
       if (typeof window.showBookmarksModal === 'function') {
           window.showBookmarksModal(video);
       }
   }
 },
 {
   label: "Move",
   title: "Move file to different folder",
   color: "#9c27b0",
   disabled: isYetToUpload,
   onClick: async () => {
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
   onClick: () => {
       if (video.webUrl) window.open(video.webUrl, '_blank');
   }
},
{
   label: "Copy Name",
   title: "Copy filename to clipboard",
   onClick: (e) => {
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
    onClick: async () => {
        if (typeof window.showDeleteModal === 'function') {
            await window.showDeleteModal(video);
        }
    }
}
];

return buttons;
}
window.scrayBuildVideoRowButtons = buildVideoRowButtons;

/* =========================================
LISTS - column rows
=========================================

The main, random, history and basket lists borrow Wholesale step 1's
condensed layout: one line per file, in columns, with everything else one tap
away.

  collapsed   #  studio  performers  filename  score  size
              (history and basket: no size, and the # is a tick)
  open        path
              studio / performers / title          (where StashDB has one)
              filename [score] (size, duration)
              views · watched · last played · created
              the button group

The open half is built the FIRST time a row is opened, not for every row up
front, so a 200-row list costs 200 short lines rather than 200 button groups.

#taggedVideosContainer (main) and #playlist (random) are drawn from
render.js; history.js and basket.js call scrayBuildListRow with their own
buttons. The bookmarks page and the landscape panel keep buildVideoRow's
rendering above.
========================================= */

// ⚙️ ADJUSTABLE: true closes the open row when another one is opened.
// false lets several stay open at once.
const SCRAY_LIST_ONE_OPEN = true;

// Which rows are open, per list, by row key. Held outside the DOM because
// nearly every edit made from an open row - score, rename, bookmark, sync
// pull, ticking it - re-renders the list, and the row you were working in
// shouldn't snap shut under you.
const scrayOpenListRows = { main: new Set(), random: new Set(), history: new Set(), basket: new Set() };
// Exposed so the view switch can empty it (scray-views.js). A row key is the
// video's id in Videos view and `id@time` in Bookmarks view, so a key carried
// across the switch can never match a row again and would sit here for the rest
// of the session, re-opening a row the moment you happened to switch back.
window.scrayOpenListRows = scrayOpenListRows;

/** The score this app displays, or null when there isn't one. */
// Native 13.53: on this phone and in the catalogue, but with no OneDrive copy
// on record (inOneDrive false - flagUncatalogued, from keycheck's no_onedrive).
// Its own blue ⬆ rather than the ⚠: the ⚠ means "look for a catalogue match",
// and this file already has its row - what it needs is uploading. Tapping the
// ⬆ opens the upload sheet with it ticked. Never true in Picker, which has no
// phone rows.
function scrayNeedsOneDriveCopy(video) {
  return !!video && video.inCatalogue === true && video.inOneDrive === false &&
    (typeof window.scrayIsPhoneOnly !== 'function' || window.scrayIsPhoneOnly(video));
}
window.scrayNeedsOneDriveCopy = scrayNeedsOneDriveCopy;

function scrayNoOneDriveBadge(video, padding) {
  const badge = document.createElement('span');
  badge.className = 'not-in-onedrive-badge';
  badge.textContent = '\u2B06\uFE0E';
  badge.title = 'In the catalogue but not in OneDrive — tap to upload';
  badge.style.padding = padding;
  badge.onclick = (e) => {
    e.stopPropagation();
    if (typeof window.scrayShowUploadSheet === 'function') window.scrayShowUploadSheet(video);
  };
  return badge;
}

function scrayListScore(video) {
  const s = video ? (video.user_score ?? video.userScore) : null;
  return (s === undefined || s === null || s === '') ? null : s;
}
window.scrayListScore = scrayListScore;

function scrayListIsYetToUpload(video) {
  return video.path === "yet-to-upload" ||
         (Array.isArray(video.tags) && video.tags.includes("yet-to-upload"));
}

/**
 * The folder crumbs the studio and performer columns fall back to. The
 * catalogue path where the app has one (Native), video.path otherwise, and
 * the top of the tree trimmed by the same rule that trims every name.
 */
function scrayListCrumbs(video) {
  let raw;
  if (typeof window.scrayResolvePathParts === 'function') {
    raw = window.scrayResolvePathParts(video).catalogue;
  } else {
    const p = (video && video.path) || '';
    raw = (p.startsWith('*') ? p.slice(1) : p).split('/').filter(Boolean);
  }
  return (typeof window.scrayNameCrumbs === 'function') ? window.scrayNameCrumbs(raw) : raw;
}

/**
 * Studio and performers as the columns print them. StashDB wins wherever it
 * has an answer. Otherwise the path stands in, the way the library is laid
 * out: everything above the last folder is the studio, the last folder is
 * the performers. The two fall back independently - a studio-only match
 * still takes its performers from the folder.
 *
 * The sort reads this too, so a column sorts by exactly what it shows.
 */
function scrayListColumns(video) {
  const parts  = window.scrayStashNames ? window.scrayStashNames.parts(video) : null;
  const crumbs = scrayListCrumbs(video);
  const stashStudio = (parts && parts.studio) || '';
  const stashCast   = (parts && parts.performerList.length) ? parts.performerList.join(', ') : '';
  return {
    studio: stashStudio || crumbs.slice(0, -1).join(' / '),
    studioFromPath: !stashStudio,
    performers: stashCast || (crumbs.length ? crumbs[crumbs.length - 1] : ''),
    performersFromPath: !stashCast
  };
}
window.scrayListColumns = scrayListColumns;

/**
 * The performers column tapped (picker 15.150 / native 15.210) - the same as
 * tapping the performer's tag in the open row. One StashDB performer: its
 * filter / search / Stash nav modal (scrayPerformerChoice). Several, counting
 * the male performers the column leaves out: a modal listing them all, men
 * marked ♂ (scrayPerformerPick) to tap one, or tick several and
 * filter or search by them together. Performers standing in from the folder
 * (no StashDB cast): that folder's filter / search / exclude modal, as the
 * folder crumb does. Returns false when there is nothing to act on.
 */
function scrayPerformerColumnTap(video) {
  if (!video) return false;
  const cols = scrayListColumns(video);
  if (!cols.performers) return false;
  if (!cols.performersFromPath) {
    // The whole cast, men included - the column itself names only the women
    // (and non-binary performers), but the modal offers everyone.
    const parts = window.scrayStashNames ? window.scrayStashNames.parts(video) : null;
    const names = (parts && (parts.performerListAll || parts.performerList)) || [];
    if (!names.length) return false;
    if (names.length > 1 && typeof window.scrayPerformerPick === 'function') {
      window.scrayPerformerPick(video, names, { male: (parts && parts.performerListM) || [] });
    } else if (typeof window.scrayPerformerChoice === 'function') {
      window.scrayPerformerChoice(video, names[0], 'performer');
    } else if (typeof window.scrayAddTagFilter === 'function') {
      window.scrayAddTagFilter('performer', names[0]);
    }
    return true;
  }
  const crumbs = scrayListCrumbs(video);
  const folder = crumbs[crumbs.length - 1];
  if (!folder || typeof window.scrayFolderTagAction !== 'function') return false;
  window.scrayFolderTagAction(folder);
  return true;
}
window.scrayPerformerColumnTap = scrayPerformerColumnTap;

/**
 * The studio column's names, tappable (native 15.16) - the same as tapping them in
 * the open row. A StashDB studio asks filter or search (scrayPerformerChoice,
 * as the purple chip does); a studio standing in from the folders is one
 * span per folder, each with the folder crumb's filter / search / exclude
 * modal (scrayFolderTagAction). The text is unchanged, so the column still
 * reads and sorts the same; only a tap ON a name is taken - the rest of the
 * cell still does what Settings > Tap a column says. Bulk mode swallows
 * the click at the document before it gets here.
 */
function scrayLinkStudioCell(cellEl, video, cols) {
  if (!cols || !cols.studio) return;
  const link = (label, onTap) => {
    const s = document.createElement('span');
    s.className = 'lc-studio-link';
    s.textContent = label;
    s.addEventListener('click', (e) => {
      e.stopPropagation();
      onTap();
    });
    return s;
  };
  cellEl.textContent = '';
  if (!cols.studioFromPath) {
    const name = cols.studio;
    cellEl.appendChild(link(name, () => {
      if (typeof window.scrayPerformerChoice === 'function') window.scrayPerformerChoice(video, name, 'studio');
      else if (typeof window.scrayAddTagFilter === 'function') window.scrayAddTagFilter('studio', name);
    }));
    return;
  }
  const crumbs = scrayListCrumbs(video).slice(0, -1);
  // Should always agree with cols.studio; if it ever doesn't, print what the
  // column says, untappable, rather than something else.
  if (crumbs.join(' / ') !== cols.studio) { cellEl.textContent = cols.studio; return; }
  crumbs.forEach((folder, i) => {
    if (i) cellEl.appendChild(document.createTextNode(' / '));
    cellEl.appendChild(link(folder, () => {
      if (typeof window.scrayFolderTagAction === 'function') window.scrayFolderTagAction(folder);
    }));
  });
}

// Short forms for the columns. The open row prints the long forms through
// formatFileSize / formatDuration like everywhere else.
function scrayListSize(bytes) {
  if (bytes == null || !isFinite(bytes) || bytes <= 0) return '';
  const KB = 1024, MB = KB * 1024, GB = MB * 1024;
  if (bytes >= GB) return (bytes / GB).toFixed(bytes >= 10 * GB ? 0 : 1) + ' GB';
  if (bytes >= MB) return Math.round(bytes / MB) + ' MB';
  return Math.max(1, Math.round(bytes / KB)) + ' KB';
}

function scrayListScoreText(score) {
  if (score == null) return '—';
  const n = Number(score);
  return isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(1)) : String(score);
}

function scrayListDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return isNaN(d) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// time_viewed is seconds of playback accumulated, not a timestamp.
function scrayListWatched(seconds) {
  const s = Number(seconds) || 0;
  return s > 0 ? formatDuration(s * 1000) : '—';
}

/**
 * The note column: a bookmark's note, then its time. A bookmark entry is a
 * clone of its video carrying __bmNote and __bmStartAt (bookmarks-page.js).
 */
function scrayListNoteCell(video) {
  const s = document.createElement('span');
  s.className = 'lc-cell lc-note';
  if (video.__bmStartAt == null) return s;
  const note = document.createElement('span');
  note.className = 'lc-note-text' + (video.__bmNote ? '' : ' is-empty');
  note.textContent = video.__bmNote || 'no note';
  const time = document.createElement('span');
  time.className = 'lc-note-time';
  time.textContent = formatDuration(video.__bmStartAt * 1000);
  s.append(note, ' ', time);
  s.title = `${video.__bmNote || 'no note'} at ${time.textContent}`;
  return s;
}

// ---------------------------------------------------------------- header

// ⚙️ Column labels. Short because each header cell is only as wide as the
// column under it: "Perf" for performers, and ★ for score, whose column is
// narrowed to fit the number rather than the word. `name` is the long form,
// for the tooltip.
const SCRAY_LIST_COLUMN_DEFS = [
  { key: null,         label: '#',      name: 'Number',     cls: 'lc-num' },
  // Bookmarks page only (bookmarks-page.js adds it to the lists it draws):
  // the bookmark's note and its time in one cell. Sorts by the note.
  { key: 'note',       label: 'Note',   name: 'Bookmark note and time', cls: 'lc-note' },
  { key: 'studio',     label: 'Studio', name: 'Studio',     cls: 'lc-studio' },
  { key: 'performers', label: 'Perf',   name: 'Performers', cls: 'lc-perf' },
  { key: 'filename',   label: 'File',   name: 'Filename',   cls: 'lc-file' },
  { key: 'score',      label: '★',      name: 'Score',      cls: 'lc-score' },
  { key: 'size',       label: 'Size',   name: 'Size',       cls: 'lc-size' }
];

// ⚙️ Which columns each list draws. History and the basket live in side
// panels, so they drop size. style.css gives each list the matching
// --lc-cols - change one, change the other.
const SCRAY_LIST_COLUMNS_FOR = {
  main:    ['lc-num', 'lc-studio', 'lc-perf', 'lc-file', 'lc-score', 'lc-size'],
  random:  ['lc-num', 'lc-studio', 'lc-perf', 'lc-file', 'lc-score', 'lc-size'],
  history: ['lc-num', 'lc-studio', 'lc-perf', 'lc-file', 'lc-score'],
  basket:  ['lc-num', 'lc-studio', 'lc-perf', 'lc-file', 'lc-score']
};

// The bookmarks page adds its note column to these.
window.SCRAY_LIST_COLUMNS_FOR = SCRAY_LIST_COLUMNS_FOR;

function scrayListColumnDefs(list) {
  const want = SCRAY_LIST_COLUMNS_FOR[list] || SCRAY_LIST_COLUMNS_FOR.main;
  return SCRAY_LIST_COLUMN_DEFS.filter(c => want.includes(c.cls));
}

/**
 * The header row. Drawn INSIDE the list, so it goes wherever the list goes -
 * desktop-layout.js moves the main container into a column, and a static
 * header in the page would be left behind.
 *
 * Only the main list's headings sort. Tap one to add it to the sort; tap again
 * to reverse it; a third tap takes it back out. With more than one key the
 * arrow carries its place in the order. The random list keeps the order it
 * was drawn in (which is also the order next/previous plays), and history
 * and the basket keep their own order.
 */
function buildListHeader(list) {
  const head = document.createElement('div');
  head.className = 'lc-head';
  const sortable = list === 'main';
  const sort = (sortable && typeof window.scrayListSortState === 'function') ? window.scrayListSortState() : [];

  scrayListColumnDefs(list).forEach(col => {
    const cell = document.createElement('span');
    cell.className = 'lc-cell lc-hcell ' + col.cls;
    cell.title = col.name;

    const label = document.createElement('span');
    label.className = 'lc-hlabel';
    label.textContent = col.label;
    cell.appendChild(label);

    if (sortable && col.key) {
      cell.dataset.sortKey = col.key;
      cell.title = `${col.name}: tap to sort, again to reverse, a third time to remove`;
      const at = sort.findIndex(s => s.key === col.key);
      if (at >= 0) {
        cell.classList.add('lc-sorted');
        const mark = document.createElement('span');
        mark.className = 'lc-hmark';
        mark.textContent = (sort[at].dir === 'asc' ? '↑' : '↓') + (sort.length > 1 ? String(at + 1) : '');
        cell.appendChild(mark);
      }
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof window.scrayListSortTap === 'function') window.scrayListSortTap(col.key);
      });
    }
    head.appendChild(cell);
  });
  return head;
}
window.scrayBuildListHeader = buildListHeader;

function ensureListHeader(container, list) {
  if (container.querySelector(':scope > .lc-head')) return;
  container.insertBefore(buildListHeader(list), container.firstChild);
}

// ---------------------------------------------------------------- rows

/**
 * One collapsed line, for any of the four lists. Everything the open row
 * needs is hung off the <li> so it can be built later.
 *
 * @param {Object} video
 * @param {number} index  0-based position; the row prints index + 1
 * @param {Object} cfg
 *   list      'main' | 'random' | 'history' | 'basket' - columns, open state
 *   buttons   () => that list's own button specs, as a fresh array. The open
 *             row rearranges them (scrayArrangeOpenRowButtons), so each list
 *             keeps its own actions - history's P closes the panel, the
 *             basket's plays in basket order - in one shared layout.
 *   rowKey    what "this row is open" is remembered by. Defaults to the video
 *             id; history passes its entry id, since one file can be in
 *             history more than once.
 *   select    { on, toggle } - makes the # a tick (history and basket)
 *   playedAt  history only: when this entry was played, for the open row
 */
function scrayBuildListRow(video, index, cfg) {
  const list = cfg.list || 'main';
  const li = document.createElement('li');
  li.className = 'lc-row';

  const vidId = video.oneDriveId ?? video.idFromAPI ?? null;
  li.dataset.videoId = vidId;
  li._scrayVideo = video;
  li._scrayIndex = index;
  li._scrayCfg = cfg;
  // A bookmark entry (bookmarks page) is one of several rows for the same
  // file, so it's remembered as open by file AND bookmark time - otherwise
  // opening one bookmark would open every bookmark in that file.
  const bmKey = video.__bmStartAt != null ? `${vidId}@${video.__bmStartAt}` : vidId;
  // Linked copies (see LINKED VARIANTS): open state follows the video, not
  // the file, so switching size keeps the row open.
  const variants = Array.isArray(cfg.variants) && cfg.variants.length >= 2 ? cfg.variants : null;
  li._scrayRowKey = String(cfg.rowKey ?? (variants ? `vg:${scrayVariantGroupOf(video)}` : bmKey));
  if (variants) {
    li._scrayVariants = variants;
    li.classList.add('lc-variants');
  }

  const want = SCRAY_LIST_COLUMNS_FOR[list] || SCRAY_LIST_COLUMNS_FOR.main;
  const cols = scrayListColumns(video);
  const score = scrayListScore(video);

  const line = document.createElement('div');
  line.className = 'lc-line';

  const cell = (cls, text) => {
    const s = document.createElement('span');
    s.className = 'lc-cell ' + cls;
    s.textContent = text;
    return s;
  };

  // "N. " as a bare text node at the front of the row's FIRST span. That is
  // exactly what removeRowFromLists rewrites to renumber after a delete, so
  // it keeps working on these rows without knowing they changed.
  // cfg.number when the printed number isn't the position - a list with
  // folder groups counts lines, and a group's files count within the group.
  const num = cell('lc-num', `${cfg.number ?? index + 1}. `);
  if (cfg.select) {
    // The number doubles as the tick, so the rest of the line is free to open
    // the row. A ticked row shows ✓ in place of its number.
    num.classList.add('lc-tick');
    num.title = cfg.select.on ? 'Tap to deselect' : 'Tap to select';
    if (cfg.select.on) {
      li.classList.add('lc-selected');
      num.textContent = '✓';
    }
    num.addEventListener('click', (e) => {
      e.stopPropagation();
      cfg.select.toggle();
    });
  }

  const studio = cell('lc-studio', cols.studio);
  studio.title = cols.studio;
  if (cols.studioFromPath) studio.classList.add('lc-from-path');
  scrayLinkStudioCell(studio, video, cols);

  const perf = cell('lc-perf', cols.performers);
  perf.title = cols.performers;
  if (cols.performersFromPath) perf.classList.add('lc-from-path');

  const filename = video.filename || '';
  const file = cell('lc-file', filename);
  file.title = filename;
  // ♦ in front when the file has bookmarks (13.65). Not in the title - that
  // is the filename itself, and it is there to be read and copied.
  if (window.scrayMountBookmarkDiamond) window.scrayMountBookmarkDiamond(file, video);
  if (filename.split('.').pop().toLowerCase() !== 'mp4') file.classList.add('lc-non-mp4');
  window.scrayMarkPlayFlag?.(file, video);
  // Italic for a file that streams from Hetzner (native 15.10, as picker
  // 14.36/14.38): a linked group goes italic when ANY of its copies is there.
  if (scrayRowIsHetzner(video) || (variants && variants.some(scrayRowIsHetzner))) file.classList.add('lc-hetzner');
  // A class, never an inline underline - see scray-offline-title in style.css.
  if (window.scrayIsOffline && window.scrayIsOffline(video)) file.classList.add('scray-offline-title');
  // Native only: on this device but not in the catalogue. The tappable ⚠ that
  // looks for a match lives in the open row.
  if (video.inCatalogue === false) file.classList.add('lc-uncatalogued');
  // In the catalogue with no OneDrive copy (13.53): a blue ⬆, tappable in the open row.
  if (scrayNeedsOneDriveCopy(video)) file.classList.add('lc-no-onedrive');

  const scoreCell = cell('lc-score', scrayListScoreText(score));
  if (score == null) scoreCell.classList.add('lc-blank');

  line.append(num);
  if (want.includes('lc-note')) line.appendChild(scrayListNoteCell(video));
  line.append(studio, perf, file, scoreCell);
  if (want.includes('lc-size')) {
    const sizeText = variants ? `${variants.length} size`
      : (scrayListIsYetToUpload(video) ? '' : scrayListSize(video.sizeBytes));
    const sizeCell = cell('lc-size', sizeText);
    if (variants) sizeCell.title = variants.map(v => scrayListSize(v.sizeBytes)).join(' / ');
    line.appendChild(sizeCell);
  }
  li.appendChild(line);

  if (window.currentSearchTerms && window.currentSearchTerms.length > 0) {
    [studio, perf, file].forEach(el => applyHighlightingToElement(el, window.currentSearchTerms));
  }

  // ⚙️ TAP TARGETS (13.180, 13.181, 13.185). Lists with a size column (main, random):
  //   performers, filename
  //             plays it straight away, through the P button's own handler -
  //             no need to open the row first. If it's the video already
  //             loaded in the player, the tap stops it instead (13.182).
  //   number, studio, score, size
  //             opens the row, or closes it
  // History and the basket have no size column, so they keep the old
  // behaviour: closed, the line opens the row; open, it plays (13.35).
  //
  // picker 13.204 / native 13.202: what each column does is a setting now
  // (Settings > Tap a column - scrayTapConfig below); the list above is the
  // default. The column is found from WHERE the tap lands across the line,
  // not from which text it hit, so an empty studio or score cell is just as
  // tappable as a full one.
  const tapBySize = want.includes('lc-size');
  line.addEventListener('click', (e) => {
    if (tapBySize) {
      scrayRunTapAction(li, scrayTapColumnAt(line, e), e);
      return;
    }
    // History and the basket have no tap settings: a tap ON the performers
    // text there is the performer tag too (picker 15.150 / native 15.210).
    if (e.target && e.target.closest && e.target.closest('.lc-perf') &&
        perf.textContent.trim() && scrayPerformerColumnTap(video)) {
      e.stopPropagation();
      return;
    }
    if (li.classList.contains('lc-open') && li._scrayPlaySpec && li._scrayPlaySpec.onClick) {
      li._scrayPlaySpec.onClick(e);
      return;
    }
    toggleListRow(li);
  });

  // Right-click still gives the overflow menu on a closed row. The buttons
  // are built for it if the row has never been opened - the menu reads the
  // same array the button group was built from.
  li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const buttons = ensureListRowDetail(li);
    showContextMenu(buttons.slice(3), e);
  });

  if (scrayOpenRowsFor(list).has(li._scrayRowKey)) setListRowOpen(li, true);

  return li;
}
window.scrayBuildListRow = scrayBuildListRow;

function scrayOpenRowsFor(list) {
  if (!scrayOpenListRows[list]) scrayOpenListRows[list] = new Set();
  return scrayOpenListRows[list];
}

function setDetailScore(badge, score) {
  badge.textContent = score == null ? '' : ` [${score}]`;
  badge.hidden = score == null;
}

/**
 * Put any list's button specs into the open row's layout:
 *
 *   B  D  ★  S  BM  R  …
 *
 * - P is held back and returned: tapping the open row's text plays, through
 *   P's own handler, so it does exactly what that list's P did.
 * - B leads, where the list has one. The basket's rows don't: their "Remove"
 *   is dropped, since Remove selected in the toolbar does that job.
 * - S is placed explicitly. Left to createCompactButtonGroup, it would find a
 *   B, swap S into B's slot - index 0 - and push a second "Add to Basket" into
 *   the overflow. With an S already present it skips all of that, and still
 *   colours S the same way.
 * - BM: history and the basket call it "Bookmarks". Renamed, so it sits in
 *   the row and createCompactButtonGroup gives it the bookmarked colour.
 * - R is rename. The basket brings its own; the others get one.
 *
 * Mutates and returns the array it is given.
 */
function scrayArrangeOpenRowButtons(buttons, video) {
  const take = (...labels) => {
    const at = buttons.findIndex(b => b && labels.includes(b.label));
    return at >= 0 ? buttons.splice(at, 1)[0] : null;
  };

  const playSpec = take('P');

  // The basket's own rows have "Remove" instead of a B. It is dropped rather
  // than drawn: a row in the basket doesn't need a basket button, and taking
  // things out is what the toolbar's Remove selected is for.
  const basketSpec = take('B');
  take('Remove');

  const bmSpec = take('BM', 'Bookmarks');
  if (bmSpec) bmSpec.label = 'BM';

  const stashSpec = take('S') || {
    label: "S",
    title: "Look up scene data and timestamps",
    color: "#6c5ce7",
    onClick: (e) => {
      e.stopPropagation();
      if (typeof window.showStashModal === 'function') {
        window.showStashModal(video);
      }
    }
  };

  const renameSpec = take('R') || {
    onClick: async (e) => {
      e.stopPropagation();
      if (typeof window.showRenameModal === 'function') {
        await window.showRenameModal(video);
      }
    }
  };
  Object.assign(renameSpec, { label: 'R', title: 'Rename', color: '#795548' });

  if (basketSpec) buttons.unshift(basketSpec);
  const starAt = buttons.findIndex(b => b && b.label === '★');
  const row = [stashSpec].concat(bmSpec ? [bmSpec] : [], [renameSpec]);
  buttons.splice(starAt >= 0 ? starAt + 1 : buttons.length, 0, ...row);

  return { buttons, playSpec };
}

function scrayListPlayedAt(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  if (isNaN(d)) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

/**
 * Build the open half of a row, once. Returns the button spec array, which
 * the context menu needs whether or not the row is showing.
 */
function ensureListRowDetail(li) {
  if (li._scrayButtons) return li._scrayButtons;

  const video = li._scrayVideo;
  const cfg = li._scrayCfg || {};
  const terms = (window.currentSearchTerms && window.currentSearchTerms.length) ? window.currentSearchTerms : null;

  const detail = document.createElement('div');
  detail.className = 'lc-detail';
  detail.hidden = true;

  const lineOf = (cls) => {
    const d = document.createElement('div');
    d.className = 'lc-d-line ' + cls;
    return d;
  };

  // 1 · Where it lives. Through createClickablePath so the folder crumbs keep
  // their filter / search / exclude modal - handed a copy whose key no
  // StashDB row can have, or a matched video would print its scene name here
  // instead of its path. The key is only used for that lookup; nothing is
  // written back.
  const pathLine = lineOf('lc-d-path');
  pathLine.appendChild(createClickablePath({ ...video, videoKey: '~no stash match~' }, false, true));
  if (pathLine.childNodes.length) detail.appendChild(pathLine);

  // 2 · The scene name, where StashDB has one. A copy with no path this time,
  // so a studio-only match prints just its studio rather than repeating line 1.
  if (window.scrayStashNamePlan && window.scrayStashNamePlan(video)) {
    const sceneLine = lineOf('lc-d-scene');
    sceneLine.appendChild(createClickablePath({ ...video, path: '', cataloguePath: '' }, false, true));
    if (sceneLine.childNodes.length) detail.appendChild(sceneLine);
  }

  // 3 · filename [score] (size, duration)
  const fileLine = lineOf('lc-d-file');
  const fname = document.createElement('span');
  fname.className = 'lc-d-filename';
  if ((video.filename || '').split('.').pop().toLowerCase() !== 'mp4') fname.classList.add('lc-non-mp4');
  window.scrayMarkPlayFlag?.(fname, video);
  if (scrayRowIsHetzner(video)) fname.classList.add('lc-hetzner');
  if (window.scrayIsOffline && window.scrayIsOffline(video)) fname.classList.add('scray-offline-title');
  fname.appendChild(createClickableFilename(video.filename));
  // ♦ in front when the file has bookmarks (13.65).
  if (window.scrayMountBookmarkDiamond) window.scrayMountBookmarkDiamond(fname, video);
  fileLine.appendChild(fname);

  const scoreBadge = document.createElement('span');
  scoreBadge.className = 'lc-d-score';
  setDetailScore(scoreBadge, scrayListScore(video));
  fileLine.appendChild(scoreBadge);

  if (video.inCatalogue === false && typeof window.scrayTryFingerprintMatch === 'function') {
    const warn = document.createElement('span');
    warn.className = 'not-in-catalogue-badge';
    warn.textContent = '⚠';
    warn.title = 'Not in the SQLite catalogue — tap to check for a match';
    warn.style.cursor = 'pointer';
    warn.style.padding = '0 6px';
    warn.onclick = (e) => { e.stopPropagation(); window.scrayTryFingerprintMatch(video, warn); };
    fileLine.appendChild(warn);
  }
  if (scrayNeedsOneDriveCopy(video)) fileLine.appendChild(scrayNoOneDriveBadge(video, '0 6px'));

  if (!scrayListIsYetToUpload(video)) {
    const sizeDur = document.createElement('span');
    sizeDur.className = 'lc-d-sizedur';
    const dur = window.scrayDisplayDurationMs ? window.scrayDisplayDurationMs(video) : video.durationMs;
    if (li._scrayVariants) {
      // One chip per copy, largest first; the lit one is on screen. Tapping
      // another switches the whole row to that file.
      sizeDur.append(' (');
      // Where each copy is (native 15.10, as picker 14.32's O/H), when they
      // aren't all in one place: a superscript P for the phone, H for Hetzner.
      const mixed = li._scrayVariants.some(scrayRowIsHetzner) && li._scrayVariants.some(v => !scrayRowIsHetzner(v));
      li._scrayVariants.forEach((copy, i) => {
        const on = scrayVariantIdOf(copy) === scrayVariantIdOf(video);
        const hz = scrayRowIsHetzner(copy);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'lc-variant-chip' + (on ? ' is-on' : '') + (hz ? ' lc-hetzner' : '');
        chip.textContent = formatFileSize(copy.sizeBytes);
        if (mixed) {
          const sup = document.createElement('sup');
          sup.className = 'lc-variant-src';
          sup.textContent = hz ? 'H' : 'P';
          chip.appendChild(sup);
        }
        chip.title = (on ? `Showing ${copy.filename}` : `Switch to ${copy.filename}`)
          + (mixed ? (hz ? ' (Hetzner - streams)' : ' (on this phone)') : '');
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!on) scraySwitchVariant(li, copy);
        });
        if (i) sizeDur.append(' ');
        sizeDur.append(chip);
      });
      sizeDur.append(`, ${formatDuration(dur)})`);
    } else {
      sizeDur.textContent = ` (${formatFileSize(video.sizeBytes)}, ${formatDuration(dur)})`;
    }
    fileLine.appendChild(sizeDur);
  }
  detail.appendChild(fileLine);

  // Bookmark entries: which bookmark this row is, above the history line.
  if (video.__bmStartAt != null) {
    const bmLine = lineOf('lc-d-bm');
    const bmNote = document.createElement('span');
    bmNote.className = 'lc-note-text' + (video.__bmNote ? '' : ' is-empty');
    bmNote.textContent = video.__bmNote || 'no note';
    const bmTime = document.createElement('span');
    bmTime.className = 'lc-note-time';
    bmTime.textContent = formatDuration(video.__bmStartAt * 1000);
    bmLine.append('Bookmark: ', bmNote, ' at ', bmTime);
    detail.appendChild(bmLine);
  }

  // 4 · History. A history row's "Played" is when THAT entry was played, to
  // the minute - the time the old history row printed - rather than the
  // catalogue's last_played, which may be a later play somewhere else.
  const stats = lineOf('lc-d-stats');
  stats.textContent = [
    `Views ${video.view_count ?? 0}`,
    `Watched ${scrayListWatched(video.time_viewed)}`,
    cfg.playedAt !== undefined
      ? `Played ${scrayListPlayedAt(cfg.playedAt)}`
      : `Played ${scrayListDate(video.last_played)}`,
    `Created ${scrayListDate(video.createdDateTime)}`
  ].join('  ·  ');
  detail.appendChild(stats);

  if (terms) {
    detail.querySelectorAll('.lc-d-path, .lc-d-scene, .lc-d-filename')
      .forEach(el => applyHighlightingToElement(el, terms));
  }

  // 5 · Buttons: that list's own actions in the shared layout, visible up to
  // and including R. The basket has no B, so one fewer.
  // Handed the row's video: after a size switch that is the other copy, and
  // a list's buttons closure would otherwise still hold the one it was built with.
  const raw = typeof cfg.buttons === 'function' ? cfg.buttons(video) : [];
  const { buttons, playSpec } = scrayArrangeOpenRowButtons(raw, video);
  const visible = buttons.findIndex(b => b && b.label === 'R') + 1 || 6;
  detail.appendChild(createCompactButtonGroup(buttons, visible, video));

  // Tapping the open row's text closes the row; the line above it is what
  // plays now (see scrayBuildListRow). Only the text lines count - a thumb
  // landing in the padding under the buttons shouldn't fold the row away.
  // Buttons and tags (underlined, and they stop propagation anyway) don't.
  detail.addEventListener('click', (e) => {
    if (!e.target.closest('.lc-d-line')) return;
    if (e.target.closest('button')) return;
    if (e.target.style && e.target.style.textDecoration === 'underline') return;
    toggleListRow(li);
  });

  li.appendChild(detail);
  li._scrayButtons = buttons;
  // P's handler, held back from the row, for the line to play with.
  li._scrayPlaySpec = playSpec;
  return buttons;
}

function setListRowOpen(li, open) {
  if (open) ensureListRowDetail(li);
  const detail = li.querySelector(':scope > .lc-detail');
  if (detail) detail.hidden = !open;
  li.classList.toggle('lc-open', open);
  const rows = scrayOpenRowsFor((li._scrayCfg && li._scrayCfg.list) || 'main');
  if (open) rows.add(li._scrayRowKey); else rows.delete(li._scrayRowKey);
}

function toggleListRow(li) {
  const opening = !li.classList.contains('lc-open');
  // Closing a taller row ABOVE this one would pull the row you just tapped
  // up the screen, out from under your finger. Measure, change, then scroll
  // by whatever it moved - the page for the main and random lists, the
  // panel's own list for history and the basket.
  const before = li.getBoundingClientRect().top;

  if (opening && SCRAY_LIST_ONE_OPEN && li.parentElement) {
    li.parentElement.querySelectorAll(':scope > li.lc-open').forEach(other => {
      if (other !== li) setListRowOpen(other, false);
    });
    scrayOpenRowsFor((li._scrayCfg && li._scrayCfg.list) || 'main').clear();
  }
  setListRowOpen(li, opening);

  const moved = li.getBoundingClientRect().top - before;
  if (!moved) return;
  const scroller = li.parentElement;
  if (scroller && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY) &&
      scroller.scrollHeight > scroller.clientHeight) {
    scroller.scrollTop += moved;
  } else {
    window.scrollBy(0, moved);
  }
}

/**
 * patchScoreInLists hands these rows here: the score is a column and a
 * badge on the open line, not the single badge span the old rows had.
 */
window.scrayListRowSetScore = function (li, score) {
  const s = (score === undefined || score === '') ? null : score;
  const cellEl = li.querySelector('.lc-score');
  if (cellEl) {
    cellEl.textContent = scrayListScoreText(s);
    cellEl.classList.toggle('lc-blank', s == null);
  }
  const badge = li.querySelector('.lc-d-score');
  if (badge) setDetailScore(badge, s);
};

/** Redraw just the main header - the sort buttons call this when there is no list to re-render. */
window.scrayRefreshMainListHeader = function () {
  const container = document.getElementById('taggedVideosContainer');
  const old = container && container.querySelector(':scope > .lc-head');
  if (old) old.replaceWith(buildListHeader('main'));
};


/* =========================================
SMALL-FILE GROUPS
=========================================

Files under SCRAY_GROUP_MAX_BYTES from the same folder, and not matched on
StashDB, are shown as ONE line for the folder instead of scattered through
the list - small files tend to be watched together.

  collapsed   #  studio  performers  misc <100mb · 12   ★  (total size)
  open        [Add folder to basket]  12 files · 640 MB · folder/path
              1. file   (each an ordinary row, which opens as usual)
              2. file
              ...

A stash-matched file always keeps its own line. A folder with only one small
file showing keeps it as an ordinary line too - a group needs two.

Used by the main list and the basket. The basket only syncs a list of files,
not how they got there, so a group there is never stored: it is worked out
from the same rule every time the basket is drawn.
========================================= */

// ⚙️ Files strictly under this size can be grouped. 1 MB = 1024 KB, the same
// as the sizes the lists print.
const SCRAY_GROUP_MAX_BYTES = 100 * 1024 * 1024;
// ⚙️ Fewest small files from one folder that make a group.
const SCRAY_GROUP_MIN_FILES = 2;
// ⚙️ What a group line says where a filename would go.
const SCRAY_GROUP_LABEL = 'misc <100mb';

// Which groups are open, per list, by group key - kept across re-renders for
// the same reason as scrayOpenListRows.
const scrayOpenListGroups = { main: new Set(), basket: new Set() };
function scrayOpenGroupsFor(list) {
  if (!scrayOpenListGroups[list]) scrayOpenListGroups[list] = new Set();
  return scrayOpenListGroups[list];
}

/** The folder a video sits in, as a full path - the catalogue path on Native. */
function scrayGroupFolder(video) {
  let raw;
  if (typeof window.scrayResolvePathParts === 'function') {
    raw = window.scrayResolvePathParts(video).catalogue;
  } else {
    const p = (video && video.path) || '';
    raw = (p.startsWith('*') ? p.slice(1) : p).split('/').filter(Boolean);
  }
  return raw.join('/');
}

/**
 * The group a video belongs in, or null if it keeps its own line.
 *
 * "Stash matched" is either signal the app has: the server's matched set
 * (what colours the S button) or a scene name to print. A file with an unknown
 * size never groups - it might not be small.
 */
function scrayGroupKeyFor(video) {
  if (!video) return null;
  // A bookmark entry (bookmarks page) is a moment, not a file - never grouped.
  if (video.__bmStartAt != null) return null;
  const size = Number(video.sizeBytes);
  if (!(size > 0 && size < SCRAY_GROUP_MAX_BYTES)) return null;
  if (scrayListIsYetToUpload(video)) return null;
  if (typeof window.scrayHasStashMatch === 'function' && window.scrayHasStashMatch(video)) return null;
  if (window.scrayStashNames && window.scrayStashNames.has(video)) return null;
  return 'g:' + scrayGroupFolder(video);
}
window.scrayGroupKeyFor = scrayGroupKeyFor;

/**
 * Put a list into display order with each group's files together.
 *
 * A group takes the place of its FIRST file in the order given, and its files
 * keep their order among themselves - so whatever the list was sorted by, the
 * group sits where its best-placed file would, and plays in that order. Every
 * list that uses this plays straight down the returned array, which is why
 * the files have to be moved together rather than just drawn together.
 *
 * @returns {{ videos: Array, groups: Map, keyOf: Map }}
 *   videos  the same files, grouped files moved together
 *   groups  key -> { key, folder, members, totalBytes }
 *   keyOf   video -> key, for grouped files only
 */
function scrayGroupVideos(videos) {
  const list = Array.isArray(videos) ? videos : [];
  const byKey = new Map();
  list.forEach(v => {
    const k = scrayGroupKeyFor(v);
    if (!k) return;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(v);
  });

  const groups = new Map();
  const keyOf = new Map();
  byKey.forEach((members, key) => {
    if (members.length < SCRAY_GROUP_MIN_FILES) return;
    groups.set(key, {
      key,
      folder: scrayGroupFolder(members[0]),
      members,
      totalBytes: members.reduce((sum, v) => sum + (Number(v.sizeBytes) || 0), 0)
    });
    members.forEach(v => keyOf.set(v, key));
  });

  if (!groups.size) return { videos: list, groups, keyOf };

  const out = [];
  const placed = new Set();
  list.forEach(v => {
    const k = keyOf.get(v);
    if (!k) { out.push(v); return; }
    if (placed.has(k)) return;
    placed.add(k);
    out.push(...groups.get(k).members);
  });
  return { videos: out, groups, keyOf };
}
window.scrayGroupVideos = scrayGroupVideos;

/* =========================================
LINKED VARIANTS (picker 13.47, native 13.45)
=========================================

The same video in more than one file size, linked in bulk stash. The server
stamps every copy's catalogue row with variant_group, and the main and random
lists draw the copies as ONE line:

  collapsed   #  studio  performers  filename           score  2 size
  open        filename [score] ([1.4 GB] [520 MB], 44:12)

Tapping a size in the open row switches the row to that copy. The filename,
path, size, duration and anything else that differs follow, and P, next and
previous play that copy. The choice is remembered per video on this device;
until one is made, the largest copy is shown.

Only copies IN the list count. A filter that leaves one copy gives an
ordinary row, and so does a phone holding only one - which is what makes
Native show just what is downloaded: its list is the files on the device.

Wholesale mode lists files one at a time on purpose, and is left alone.
Basket, history and bookmarks keep one row per file: those are a specific
size by nature.
========================================= */

// localStorage: { variant_group: video key of the copy last picked }
const SCRAY_VARIANT_CHOICE_KEY = 'scrayVariantChoice';

// What linked copies share on the server (api.php, VARIANTS). A switch carries
// these over from the copy on screen, so a score set a moment ago doesn't
// vanish because the other copy's object was built before it.
const SCRAY_VARIANT_SHARED_FIELDS = [
  'user_score', 'userScore', 'notes', 'bookmarks',
  'view_count', 'time_viewed', 'last_played', 'f_tally'
];

function scrayVariantGroupOf(video) {
  const g = video && video.__bmStartAt == null ? video.variant_group : null;
  return g ? String(g) : null;
}
window.scrayVariantGroupOf = scrayVariantGroupOf;

function scrayVariantIdOf(video) {
  return String((video && (video.videoKey ?? video.video_key ?? video.oneDriveId ?? video.filename)) || '');
}

function scrayVariantChoices() {
  try { return JSON.parse(localStorage.getItem(SCRAY_VARIANT_CHOICE_KEY) || '{}') || {}; }
  catch { return {}; }
}

function scrayRememberVariant(video) {
  const g = scrayVariantGroupOf(video);
  if (!g) return;
  const choices = scrayVariantChoices();
  choices[g] = scrayVariantIdOf(video);
  try { localStorage.setItem(SCRAY_VARIANT_CHOICE_KEY, JSON.stringify(choices)); } catch {}
}

/** A row that streams from the Hetzner box (native 15.10, scray-hetzner.js). */
function scrayRowIsHetzner(video) {
  return typeof window.scrayIsHetznerVideo === 'function' && !!window.scrayIsHetznerVideo(video);
}
const scrayRowIsOnPhone = v => typeof window.isLocalVideo === 'function' && window.isLocalVideo(v);

/**
 * The copy a group shows: the one last picked here, else the largest copy on
 * the phone (native 15.10 - a phone file plays offline, so it beats its
 * Hetzner copy), else the largest.
 */
function scrayPickVariant(group, members) {
  const want = scrayVariantChoices()[group];
  return (want && members.find(m => scrayVariantIdOf(m) === want))
    || members.find(scrayRowIsOnPhone)
    || members[0];
}

/**
 * One entry per video for a list: each linked group's copies reduced to the
 * copy it shows, placed where the group's best-placed copy was.
 *
 * @param {Array} list  the list, in display order
 * @param {Array} pool  every file the list was drawn from (defaults to list).
 *                      A re-sort of what's on screen only holds the copies it
 *                      shows, so it passes the full filtered list here.
 * @returns {{ videos: Array, groups: Map }}
 *   groups  variant_group -> its copies in this pool, largest first. Only
 *           groups with two or more copies present.
 */
function scrayCollapseVariants(list, pool) {
  list = Array.isArray(list) ? list : [];
  pool = Array.isArray(pool) ? pool : list;
  const groups = new Map();
  const wholesale = window.scrayWholesaleMode && typeof window.scrayWholesaleMode.isOn === 'function'
    && window.scrayWholesaleMode.isOn();
  if (wholesale) return { videos: list, groups };

  const byGroup = new Map();
  pool.forEach(v => {
    const g = scrayVariantGroupOf(v);
    if (!g) return;
    if (!byGroup.has(g)) byGroup.set(g, new Map());
    const copies = byGroup.get(g);
    const id = scrayVariantIdOf(v);
    if (!copies.has(id)) copies.set(id, v);
  });
  byGroup.forEach((copies, g) => {
    if (copies.size < 2) return;
    // Same size (a phone file and its Hetzner copy): the phone's chip first.
    groups.set(g, [...copies.values()].sort((a, b) =>
      ((Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      || ((scrayRowIsOnPhone(b) ? 1 : 0) - (scrayRowIsOnPhone(a) ? 1 : 0))));
  });
  if (!groups.size) return { videos: list, groups };

  // The list's own object for a copy wins over the pool's: an edit made since
  // the pool was built (a score, a rename) lives on the list's.
  const inList = new Map();
  list.forEach(v => {
    const g = scrayVariantGroupOf(v);
    if (g && groups.has(g)) inList.set(g + ' ' + scrayVariantIdOf(v), v);
  });

  const out = [];
  const placed = new Set();
  list.forEach(v => {
    const g = scrayVariantGroupOf(v);
    if (!g || !groups.has(g)) { out.push(v); return; }
    if (placed.has(g)) return;
    placed.add(g);
    const pick = scrayPickVariant(g, groups.get(g));
    out.push(inList.get(g + ' ' + scrayVariantIdOf(pick)) || pick);
  });
  return { videos: out, groups };
}
window.scrayCollapseVariants = scrayCollapseVariants;

/**
 * Switch a row to another copy. The row is rebuilt from scratch with the new
 * copy - every cell and every button then reads the right file, with no chance
 * of one being missed - and it reopens itself, because a variant row is
 * remembered as open by its group, not by its file.
 */
function scraySwitchVariant(li, target) {
  const cur = li && li._scrayVideo;
  if (!cur || !target || scrayVariantIdOf(target) === scrayVariantIdOf(cur)) return;

  const next = { ...target };
  SCRAY_VARIANT_SHARED_FIELDS.forEach(f => { if (cur[f] !== undefined) next[f] = cur[f]; });
  scrayRememberVariant(next);

  const cfg = li._scrayCfg || {};
  const copies = (li._scrayVariants || []).map(m => scrayVariantIdOf(m) === scrayVariantIdOf(next) ? next : m);
  if (typeof cfg.onVariant === 'function') cfg.onVariant(next, cur);

  const fresh = scrayBuildListRow(next, li._scrayIndex, { ...cfg, variants: copies });
  li.replaceWith(fresh);
  if (typeof updateBasketHighlights === 'function') updateBasketHighlights();
}
window.scraySwitchVariant = scraySwitchVariant;

/** The main list's copies for a row, from renderPaginatedListSetup. */
function scrayMainVariantsFor(video) {
  const ps = window.paginationState;
  const g = scrayVariantGroupOf(video);
  return (ps && ps.variants && g) ? (ps.variants.get(g) || null) : null;
}

/**
 * The main list swapped a row to another copy: put that copy where the old
 * one was in allVideos - what P, next and previous read - and in the maps
 * that find a file's place and its folder group.
 */
function scraySetMainVariant(index, next, prev) {
  const ps = window.paginationState;
  if (!ps || !Array.isArray(ps.allVideos)) return;
  let at = ps.allVideos[index] === prev ? index : ps.allVideos.indexOf(prev);
  if (at < 0) at = ps.allVideos.findIndex(v => scrayVariantIdOf(v) === scrayVariantIdOf(prev));
  if (at < 0) return;
  ps.allVideos[at] = next;
  if (ps.indexOf) { ps.indexOf.delete(prev); ps.indexOf.set(next, at); }
  if (ps.groupOf && ps.groupOf.has(prev)) {
    const key = ps.groupOf.get(prev);
    ps.groupOf.delete(prev);
    ps.groupOf.set(next, key);
    const group = ps.groups && ps.groups.get(key);
    if (group) group.members = group.members.map(m => m === prev ? next : m);
  }
}

/** The random list swapped a row: same, for filteredVideosGlobal. */
function scraySetRandomVariant(index, next, prev) {
  const arr = window.filteredVideosGlobal;
  if (!Array.isArray(arr)) return;
  let at = arr[index] === prev ? index : arr.indexOf(prev);
  if (at < 0) at = arr.findIndex(v => scrayVariantIdOf(v) === scrayVariantIdOf(prev));
  if (at >= 0) arr[at] = next;
}

function scrayBasketIdOf(video) {
  let oneDriveId = video.oneDriveId ?? video.idFromAPI ?? null;
  let driveId = video.driveId ?? null;
  if ((!oneDriveId || !driveId) && video.webUrl) {
    try {
      const u = new URL(video.webUrl);
      driveId = driveId || u.searchParams.get("cid");
      oneDriveId = oneDriveId || u.searchParams.get("id");
    } catch {}
  }
  return { oneDriveId, driveId };
}

function scrayAfterBasketChange() {
  if (typeof window.resetBasketPlayIndex === 'function') window.resetBasketPlayIndex();
  if (typeof window.saveBasket === 'function') window.saveBasket();
  if (typeof window.renderBasket === 'function') window.renderBasket();
  if (typeof window.updateBasketHighlights === 'function') window.updateBasketHighlights();
  if (typeof window.updateHistoryHighlights === 'function') window.updateHistoryHighlights();
  if (typeof window.updateRandomPanelHighlights === 'function') window.updateRandomPanelHighlights();
}

/**
 * Add several files at once - a whole folder - in one basket change, so the
 * basket saves, syncs and redraws once rather than once per file. They go on
 * top, in the order given, like addToBasket.
 */
window.scrayAddVideosToBasket = function (videos) {
  const basket = window.basketVideos || [];
  const have = new Set(basket.map(v => v.oneDriveId));
  const adding = [];
  (videos || []).forEach(video => {
    const { oneDriveId, driveId } = scrayBasketIdOf(video);
    if (!oneDriveId || have.has(oneDriveId)) return;
    have.add(oneDriveId);
    adding.push({ ...video, oneDriveId, driveId });
  });
  if (!adding.length) return 0;
  window.basketVideos = adding.concat(basket);
  scrayAfterBasketChange();
  return adding.length;
};

window.scrayRemoveVideosFromBasket = function (videos) {
  const ids = new Set((videos || []).map(v => scrayBasketIdOf(v).oneDriveId).filter(Boolean));
  const basket = window.basketVideos || [];
  const kept = basket.filter(v => !ids.has(v.oneDriveId));
  if (kept.length === basket.length) return 0;
  window.basketVideos = kept;
  if (window.selectedBasketIds) ids.forEach(id => window.selectedBasketIds.delete(id));
  scrayAfterBasketChange();
  return basket.length - kept.length;
};

function scrayGroupAllInBasket(group) {
  const ids = new Set((window.basketVideos || []).map(v => v.oneDriveId));
  return group.members.length > 0 && group.members.every(v => ids.has(scrayBasketIdOf(v).oneDriveId));
}

/**
 * The line for a group, with its (hidden) body. Files are added with
 * li._scrayAddMember(rowLi) - the main list adds them all at once, the basket
 * one by one as it walks its array.
 *
 * @param {Object} group   from scrayGroupVideos
 * @param {number} number  what the # column prints
 * @param {Object} cfg
 *   list    'main' | 'basket'
 *   select  { on, toggle } - the # ticks every file in the group (basket)
 */
function scrayBuildGroupRow(group, number, cfg) {
  const list = cfg.list || 'main';
  const li = document.createElement('li');
  // lc-row as well, so the row styling (grid, fonts, backgrounds) applies.
  // It carries no data-video-id, so nothing that looks rows up by video
  // mistakes it for one.
  li.className = 'lc-row lc-group';
  li.dataset.groupKey = group.key;
  li._scrayGroup = group;
  li._scrayCfg = cfg;

  const want = SCRAY_LIST_COLUMNS_FOR[list] || SCRAY_LIST_COLUMNS_FOR.main;
  const cols = scrayListColumns(group.members[0]);

  const line = document.createElement('div');
  line.className = 'lc-line lc-group-line';
  const cell = (cls, text) => {
    const s = document.createElement('span');
    s.className = 'lc-cell ' + cls;
    s.textContent = text;
    return s;
  };

  const num = cell('lc-num', `${number}. `);
  if (cfg.select) {
    num.classList.add('lc-tick');
    num.title = cfg.select.on ? 'Tap to deselect the folder' : 'Tap to select the whole folder';
    if (cfg.select.on) {
      li.classList.add('lc-selected');
      num.textContent = '✓';
    }
    num.addEventListener('click', (e) => {
      e.stopPropagation();
      cfg.select.toggle();
    });
  }

  const studio = cell('lc-studio', cols.studio);
  studio.title = group.folder;
  const perf = cell('lc-perf', cols.performers);
  perf.title = group.folder;

  const file = cell('lc-file lc-group-name', '');
  file.appendChild(document.createTextNode(SCRAY_GROUP_LABEL));
  const count = document.createElement('span');
  count.className = 'lc-group-count';
  count.textContent = ` · ${group.members.length}`;
  file.appendChild(count);
  file.title = `${group.members.length} files under 100 MB in ${group.folder || 'the top folder'}`;

  const scoreCell = cell('lc-score lc-blank', '');

  line.append(num);
  if (want.includes('lc-note')) line.appendChild(cell('lc-note lc-blank', ''));
  line.append(studio, perf, file, scoreCell);
  if (want.includes('lc-size')) line.appendChild(cell('lc-size', scrayListSize(group.totalBytes)));
  li.appendChild(line);

  const body = document.createElement('div');
  body.className = 'lc-group-body';
  body.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'lc-group-actions';
  const basketBtn = document.createElement('button');
  basketBtn.type = 'button';
  basketBtn.className = 'lc-group-basket';
  const summary = document.createElement('span');
  summary.className = 'lc-group-summary';
  const summarise = () => {
    summary.textContent = `${group.members.length} files · ${formatFileSize(group.totalBytes)} · ${group.folder || '(top folder)'}`;
  };
  summarise();
  // In the main list the button toggles, like B does for one file. In the
  // basket every file is already in it, so it only ever takes the folder out.
  const syncBasketBtn = () => {
    const remove = list === 'basket' || scrayGroupAllInBasket(group);
    basketBtn.textContent = remove ? 'Remove folder from basket' : 'Add folder to basket';
    basketBtn.classList.toggle('lc-group-basket-remove', remove);
  };
  li._scraySyncGroupBasket = syncBasketBtn;
  syncBasketBtn();
  basketBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (list === 'basket' || scrayGroupAllInBasket(group)) {
      window.scrayRemoveVideosFromBasket(group.members);
    } else {
      window.scrayAddVideosToBasket(group.members);
    }
  });

  // Select folder (picker 15.138 / native 15.182): only while bulk select is on,
  // and only in the lists the mode works on (main and basket). It ticks
  // every file in the folder, so the bulk bar's actions then apply to them.
  const selectBtn = document.createElement('button');
  selectBtn.type = 'button';
  selectBtn.className = 'lc-group-select';
  const syncSelectBtn = () => {
    const bulk = window.scrayBulkSelection;
    const show = (list === 'main' || list === 'basket') && !!bulk && typeof bulk.isOn === 'function' && bulk.isOn();
    selectBtn.hidden = !show;
    if (!show) return;
    const all = bulk.hasAll(group.members);
    selectBtn.textContent = all ? 'Deselect folder' : 'Select folder';
    selectBtn.classList.toggle('lc-group-select-on', all);
  };
  li._scraySyncGroupBulk = syncSelectBtn;
  syncSelectBtn();
  selectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const bulk = window.scrayBulkSelection;
    if (!bulk || typeof bulk.setVideos !== 'function') return;
    bulk.setVideos(group.members, !bulk.hasAll(group.members));
  });

  // Download all: every file in the folder, in turn (window.scrayDownloadMany).
  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className = 'lc-group-download';
  downloadBtn.textContent = 'Download all';
  downloadBtn.title = `Download the ${group.members.length} files in this folder`;
  downloadBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    window.scrayDownloadMany(group.members);
  });

  actions.append(basketBtn, selectBtn, downloadBtn, summary);

  const members = document.createElement('ul');
  members.className = 'lc-group-list';
  body.append(actions, members);
  li.appendChild(body);

  li._scrayAddMember = (rowLi) => {
    rowLi.classList.add('lc-group-member');
    members.appendChild(rowLi);
  };

  const setOpen = (open) => {
    body.hidden = !open;
    li.classList.toggle('lc-group-open', open);
    const set = scrayOpenGroupsFor(list);
    if (open) set.add(group.key); else set.delete(group.key);
  };
  line.addEventListener('click', () => {
    const before = li.getBoundingClientRect().top;
    setOpen(body.hidden);
    const moved = li.getBoundingClientRect().top - before;
    if (moved) window.scrollBy(0, moved);
  });
  if (scrayOpenGroupsFor(list).has(group.key)) setOpen(true);

  // Swiping the folder line (picker 15.151 / native 15.211) - see scrayGroupSwipeSpec.
  li._scrayGroupSwipeSpec = (label) => scrayGroupSwipeSpec(li, group, list, label);

  return li;
}
window.scrayBuildGroupRow = scrayBuildGroupRow;

/**
 * A swipe button on a misc <100mb folder line (picker 15.151 / native 15.211):
 * what the same button does, for every file in the folder at once.
 *   B     the folder into the basket, or out if it is all in (the line's own button)
 *   D     Download all
 *   P     plays the folder's first file; next carries on through the rest
 *   S, R, Move, Del, Ref
 *         the bulk-select bar's action on the folder's files (scrayBulkSelection.run),
 *         without touching whatever is ticked in bulk select
 *   Fold  refreshes the folder, as on any of its files
 * Buttons that only make sense for one file (score, bookmarks, stats...) are
 * left out - the line just shows the ones that apply. Colours are borrowed
 * from a file's own buttons so the two look the same.
 */
function scrayGroupSwipeSpec(li, group, list, label) {
  const files = (group && group.members) || [];
  if (!files.length) return null;
  const firstRow = li.querySelector(':scope > .lc-group-body > ul.lc-group-list > li.lc-row');
  let own = null;
  const ownSpec = (lab) => {
    if (!firstRow || typeof ensureListRowDetail !== 'function') return null;
    if (!own) own = ensureListRowDetail(firstRow) || [];
    return own.find(b => b && b.label === lab) || null;
  };
  const colour = (lab, fallback) => { const b = ownSpec(lab); return (b && b.color) || fallback; };
  const n = files.length;
  const bulk = (what, lab, fallback, title) => ({
    label: lab, color: colour(lab, fallback), title,
    onClick: () => {
      const b = window.scrayBulkSelection;
      if (!b || typeof b.run !== 'function') { alert('That is not available here.'); return; }
      return b.run(what, files);
    }
  });
  switch (label) {
    case 'P': {
      if (!firstRow) return null;
      ownSpec('P');   // builds the first file's play spec
      const p = firstRow._scrayPlaySpec;
      if (!p || typeof p.onClick !== 'function') return null;
      return { label: 'P', color: p.color || '#28a745', title: 'Play the first file in the folder', onClick: (e) => p.onClick(e) };
    }
    case 'B':
      return {
        label: 'B', color: colour('B', '#e83e8c'), title: `Add the ${n} files to the basket, or take them out`,
        onClick: () => {
          if (list === 'basket' || scrayGroupAllInBasket(group)) window.scrayRemoveVideosFromBasket(files);
          else window.scrayAddVideosToBasket(files);
        }
      };
    case 'D':
      return {
        label: 'D', color: colour('D', '#007bff'), title: `Download the ${n} files`,
        onClick: () => window.scrayDownloadMany(files)
      };
    case 'S':            return bulk('stash',   'S',            '#6c5ce7', `Stash the ${n} files`);
    case 'R':            return bulk('rename',  'R',            '#6c757d', `Rename the ${n} files`);
    case 'Move':         return bulk('move',    'Move',         '#17a2b8', `Move the ${n} files`);
    case 'X':            return bulk('delete',  'X',            '#dc3545', `Delete the ${n} files`);
    case 'Refresh Data': return bulk('refresh', 'Refresh Data', '#17a2b8', `Refresh data for the ${n} files`);
    case 'Refresh Folder': {
      const b = ownSpec('Refresh Folder');
      return b && !b.disabled ? b : null;
    }
    default:
      return null;
  }
}

/**
 * Download a set of files one after another (picker 15.138 / native 15.182) -
 * the folder line's Download all. Each gets a fresh link first, as the single
 * D button does, and files still to upload are skipped. A Hetzner file goes to
 * the app's download list (scrayHetznerDownload) exactly as D does.
 */
const SCRAY_DOWNLOAD_GAP_MS = 200;   // ⚙️ between one file's download starting and the next
window.scrayDownloadMany = async function (videos) {
  const say = (msg, colour) => {
    if (typeof window.showSyncConfirmation === 'function') window.showSyncConfirmation(msg, colour);
    else console.log('[download-all]', msg);
  };
  const list = (videos || []).filter(v => v && !scrayListIsYetToUpload(v));
  if (!list.length) { say('⚠️ Nothing here to download', '#c0392b'); return; }
  const bytes = list.reduce((n, v) => n + (Number(v.sizeBytes) || 0), 0);
  // native 15.240: the confirm carries the at-once stepper, so the limit is chosen before anything starts.
  const lim = window.scrayDlLimit;
  const ok = await new Promise(resolve => {
    document.getElementById('dlConfirm')?.remove();
    const m = document.createElement('div');
    m.className = 'basket-json-modal';
    m.id = 'dlConfirm';
    m.style.cssText = 'transform:none;z-index:2147483647;padding:20px 20px 120px;';
    const stepper = lim ? '<div style="display:flex;align-items:center;justify-content:center;gap:14px;margin:14px 0;">' +
        '<button type="button" data-step="-1" style="flex:0 0 52px;width:52px;height:44px;margin:0;padding:0;border:0;border-radius:10px;background:#374151;color:#fff;font-size:28px;font-weight:700;line-height:1;text-align:center;">&minus;</button>' +
        '<span id="dlConfirmN" style="min-width:90px;text-align:center;font-size:18px;"></span>' +
        '<button type="button" data-step="1" style="flex:0 0 52px;width:52px;height:44px;margin:0;padding:0;border:0;border-radius:10px;background:#374151;color:#fff;font-size:28px;font-weight:700;line-height:1;text-align:center;">+</button>' + '</div>' : '';
    m.innerHTML = '<div class="basket-json-modal-content" style="transform:none;max-width:360px;">' +
        '<h3>Download ' + list.length + ' file' + (list.length === 1 ? '' : 's') + '</h3>' +
        (bytes ? '<div style="opacity:.8;">' + formatFileSize(bytes) + '</div>' : '') + stepper +
        '<div style="display:flex;gap:8px;">' +
        '<button type="button" class="modal-btn modal-btn-primary" data-go="1" style="flex:1;margin:0;">Download</button>' +
        '<button type="button" class="modal-btn modal-btn-secondary" data-go="" style="flex:1;margin:0;">Cancel</button></div></div>';
    const paint = () => { const n = m.querySelector('#dlConfirmN'); if (n && lim) n.textContent = lim.get() + ' at once'; };
    m.addEventListener('click', e => {
      const st = e.target?.closest?.('[data-step]');
      if (st) { lim.set(lim.get() + Number(st.dataset.step)); paint(); return; }
      const go = e.target?.closest?.('[data-go]');
      if (go) { m.remove(); resolve(!!go.dataset.go); return; }
      if (e.target === m) { m.remove(); resolve(false); }
    });
    document.body.appendChild(m);
    paint();
  });
  if (!ok) return;
  let started = 0, failed = 0;
  for (const video of list) {
    try {
      const vid = await refreshVideoBeforeUse(video);
      if (!vid || !vid.downloadUrl) { failed++; continue; }
      if (typeof window.scrayHetznerDownload === 'function' && window.scrayHetznerDownload(vid)) {
        started++;            // native 15.10: into the app's download list
      } else {
        // Anything else: a link click, so this page stays where it is
        // (window.location.href would navigate Native away).
        const a = document.createElement('a');
        a.href = vid.downloadUrl;
        a.download = vid.filename || '';
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        started++;
      }
    } catch (err) {
      console.warn('[download-all] failed for', video && video.filename, err);
      failed++;
    }
    await new Promise(r => setTimeout(r, SCRAY_DOWNLOAD_GAP_MS));
  }
  say(failed ? `⚠️ Started ${started} download${started === 1 ? '' : 's'}, ${failed} failed` : `✅ Started ${started} download${started === 1 ? '' : 's'}`,
      failed ? '#c0392b' : undefined);
};

/** Group lines follow the basket too: pink when the whole folder is in, and the button's wording. */
function scrayRefreshGroupBasketState() {
  document.querySelectorAll('#taggedVideosContainer li.lc-group').forEach(g => {
    if (!g._scrayGroup) return;
    g.classList.toggle('basket-added', scrayGroupAllInBasket(g._scrayGroup));
    if (typeof g._scraySyncGroupBasket === 'function') g._scraySyncGroupBasket();
  });
}

/** Select folder follows bulk select: shown while the mode is on, worded by whether every file is ticked. */
document.addEventListener('scray-bulk-change', () => {
  document.querySelectorAll('#taggedVideosContainer li.lc-group, #basketList li.lc-group').forEach(g => {
    if (typeof g._scraySyncGroupBulk === 'function') g._scraySyncGroupBulk();
  });
});

/**
* Render a list of videos into a given container.
*
* #playlist - the random list - draws column rows. Any other container keeps
* buildVideoRow's old row.
*/
function renderVideoList(videos, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const columns = containerId === 'playlist';
  if (columns) ensureListHeader(container, 'random');

  videos.forEach((video, index) => {
    container.appendChild(columns
      ? scrayBuildListRow(video, index, {
          list: 'random',
          variants: (window.scrayRandomVariants && scrayVariantGroupOf(video))
            ? (window.scrayRandomVariants.get(scrayVariantGroupOf(video)) || null) : null,
          onVariant: (next, prev) => scraySetRandomVariant(index, next, prev),
          buttons: (v) => buildVideoRowButtons(v || video, 'random', index)
        })
      : buildVideoRow(video, 'random', index));
  });

  updateBasketHighlights();
}
window.renderVideoList = renderVideoList;

/**
* Append a chunk of videos to an existing container (for pagination).
*
* The global index is snapshotted per row rather than read at click time:
* paginationState.currentEndIndex keeps moving as further chunks load, so a
* lazily-read index was stale for every row except the newest chunk.
*/
function appendVideoList(videos, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // The main list is the column layout; anything else handed here keeps the
  // old row. The header is re-added whenever the container has been cleared.
  const columns = containerId === 'taggedVideosContainer';
  const ps = paginationState;
  if (columns) {
    // No header means the container was just cleared: numbering starts again.
    if (!container.querySelector(':scope > .lc-head')) ps.entryCount = 0;
    ensureListHeader(container, 'main');
  }

  const mainRow = (video, index, number) => scrayBuildListRow(video, index, {
    list: 'main',
    number,
    variants: scrayMainVariantsFor(video),
    onVariant: (next, prev) => scraySetMainVariant(index, next, prev),
    buttons: (v) => buildVideoRowButtons(v || video, 'main', index)
  });

  videos.forEach((video, index) => {
    const globalIndex = ps.currentEndIndex + index;
    if (!columns) {
      container.appendChild(buildVideoRow(video, 'main', globalIndex));
      return;
    }

    // A small file in a folder group: the group line is built when its first
    // file comes past, with every file in it, and the rest are skipped here.
    // Each file keeps its own position in allVideos, which is what next and
    // previous walk - renderPaginatedListSetup has already moved a group's
    // files together, so that order matches the screen.
    const groupKey = ps.groupOf && ps.groupOf.get(video);
    if (groupKey) {
      if (container.querySelector(`:scope > li.lc-group[data-group-key="${CSS.escape(groupKey)}"]`)) return;
      const group = ps.groups.get(groupKey);
      ps.entryCount = (ps.entryCount || 0) + 1;
      const groupLi = scrayBuildGroupRow(group, ps.entryCount, { list: 'main' });
      group.members.forEach((member, i) => {
        const at = ps.indexOf && ps.indexOf.has(member) ? ps.indexOf.get(member) : globalIndex + i;
        groupLi._scrayAddMember(mainRow(member, at, i + 1));
      });
      container.appendChild(groupLi);
      return;
    }

    ps.entryCount = (ps.entryCount || 0) + 1;
    container.appendChild(mainRow(video, globalIndex, ps.entryCount));
  });

  updateBasketHighlights();
}
window.appendVideoList = appendVideoList;

// Export for global use
window.updateBasketHighlights = updateBasketHighlights;

/**
* Highlight search terms in text content
* @param {string} text - Original text
* @param {Array<string>} searchTerms - Terms to highlight
* @returns {DocumentFragment} - Fragment with highlighted spans
*/
function highlightSearchTerms(text, searchTerms) {
  const fragment = document.createDocumentFragment();
  
  if (!text || !searchTerms || searchTerms.length === 0) {
      fragment.appendChild(document.createTextNode(text || ''));
      return fragment;
  }
  
  // Create regex pattern to match any search term (case insensitive)
  const pattern = searchTerms
      .filter(term => term.length > 0)
      .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) // Escape special chars
      .join('|');
  
  if (!pattern) {
      fragment.appendChild(document.createTextNode(text));
      return fragment;
  }
  
  const regex = new RegExp(`(${pattern})`, 'gi');
  const parts = text.split(regex);
  
  parts.forEach(part => {
      if (regex.test(part)) {
          // This is a match - wrap in highlight span
          const highlight = document.createElement('span');
          highlight.textContent = part;
          highlight.style.background = '#ffeb3b';
          highlight.style.fontWeight = 'bold';
          highlight.style.padding = '0 2px';
          highlight.style.borderRadius = '2px';
          fragment.appendChild(highlight);
          regex.lastIndex = 0; // Reset regex
      } else if (part) {
          // Regular text
          fragment.appendChild(document.createTextNode(part));
      }
  });
  
  return fragment;
}

/**
* Apply highlighting to all text nodes within an element (recursive)
* @param {Element} element - Element to process
* @param {Array<string>} searchTerms - Terms to highlight
*/
function applyHighlightingToElement(element, searchTerms) {
   if (!element || !searchTerms || searchTerms.length === 0) return;
   
   // Create a TreeWalker to find all text nodes
   const walker = document.createTreeWalker(
       element,
       NodeFilter.SHOW_TEXT,
       null,
       false
   );
   
   const textNodes = [];
   let node;
   while (node = walker.nextNode()) {
       // Skip if parent is already a highlight span
       if (node.parentElement && node.parentElement.style.background === 'rgb(255, 235, 59)') {
           continue;
       }
       textNodes.push(node);
   }
   
   // Process each text node
   textNodes.forEach(textNode => {
       const text = textNode.textContent;
       if (!text || !text.trim()) return;
       
       // Check if any search term matches
       const pattern = searchTerms
           .filter(term => term.length > 0)
           .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
           .join('|');
       
       if (!pattern) return;
       
       const regex = new RegExp(`(${pattern})`, 'gi');
       
       if (!regex.test(text)) return;
       regex.lastIndex = 0; // Reset for split
       
       // Split and create highlighted spans
       const parts = text.split(regex);
       const fragment = document.createDocumentFragment();
       
       parts.forEach(part => {
           if (regex.test(part)) {
               const highlight = document.createElement('span');
               highlight.textContent = part;
               highlight.style.background = '#ffeb3b';
               highlight.style.fontWeight = 'bold';
               highlight.style.padding = '0 2px';
               highlight.style.borderRadius = '2px';
               fragment.appendChild(highlight);
               regex.lastIndex = 0;
           } else if (part) {
               fragment.appendChild(document.createTextNode(part));
           }
       });
       
       // Replace original text node with highlighted version
       textNode.parentNode.replaceChild(fragment, textNode);
   });
}

// Export globally
window.highlightSearchTerms = highlightSearchTerms;
window.applyHighlightingToElement = applyHighlightingToElement;
window.currentSearchTerms = []; // Track current search for highlighting

/**
 * Manual fallback for the ⚠ badge: look the file up by size and, on
 * confirmation, adopt the catalogue's key locally. Top-level on purpose —
 * both list renderers reference it, and defining it inside one of them left
 * it undefined depending on which list drew first.
 */
window.scrayTryFingerprintMatch = async function (video, badgeEl) {
  console.log("[fp] badge tapped", { file: video.filename, size: video.sizeBytes });
  if (!video.sizeBytes) { alert("No file size known for this video — can't look up a match."); return; }
  const original = badgeEl.textContent;
  badgeEl.textContent = "…";
  try {
    const res = await window.scrayApiCall("fingerprint_lookup", {
      method: "POST",
      body: { size: video.sizeBytes, duration_ms: video.durationMs, width: video.width, height: video.height }
    });
    const candidates = res.candidates || [];
    console.log(`[fp] ${candidates.length} candidate(s)`, candidates.map(c => c.video_key));
    if (!candidates.length) { alert(`No catalogue entry has this file's size (${video.sizeBytes} bytes).`); return; }
    const best = candidates.length === 1
      ? candidates[0]
      : (candidates.find(c => c.corroborated) || candidates[0]);
    const extra = candidates.length > 1
      ? `\n\n(${candidates.length - 1} other size match(es) found — check Picker's Duplicates panel if this isn't right.)`
      : "";
    if (!confirm(`Found a likely match in the catalogue:\n\n"${best.video_key}"\n\nAdopt its score, view count and bookmarks?${extra}`)) return;

    // Adopt the catalogue's key locally — never move the server row onto this
    // device's filename, or Picker's next push/scan mints a duplicate.
    const newKey = best.video_key;
    const localId = video.oneDriveId ?? video.idFromAPI ?? null;
    if (localId) {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const row = await new Promise((r2) => {
        const r = tx.objectStore(STORE_NAME).get(localId);
        r.onsuccess = () => r2(r.result); r.onerror = () => r2(null);
      });
      if (row) tx.objectStore(STORE_NAME).put({ ...row, videoKey: newKey, inCatalogue: true });
      await new Promise((r2, rej) => { tx.oncomplete = r2; tx.onerror = () => rej(tx.error); });
      video.videoKey = newKey;
    }
    alert("Matched — sync or reload to pull its score and bookmarks.");
  } catch (err) {
    console.error("[fp] lookup failed", err);
    alert(`Lookup failed: ${err.message}`);
  } finally {
    badgeEl.textContent = original;
  }
};

/* =========================================
ROW SWIPE ACTIONS (picker 13.179 / native 13.172)
=========================================
Swipe a row in the main list or the random list sideways, like a mail app, to
uncover action buttons beside it. Tap one to run it; tap anywhere else to put
the row back.

  swipe LEFT  (finger moves left)   buttons uncovered on the RIGHT: B  ★
  swipe RIGHT (finger moves right)  buttons uncovered on the LEFT:  S  R

FULL SWIPE (13.180): keep going past the buttons, most of the way across the
row, and the outermost button stretches to fill the gap - let go there and it
runs straight away, with no second tap. Left runs ★, right runs S.

SETTINGS (13.181): the above are the defaults. Settings > Swipe actions picks up
to three buttons per side and whether a full swipe runs the outer one; it is
saved per device (localStorage, scraySwipeActions) and read on every swipe.

Every button runs the row's OWN handler - the same spec the open row's button
group is drawn from (ensureListRowDetail) - so B, ★, S and P do exactly what
the buttons in the open row do. Nothing is duplicated here.

What the gesture stays out of:
  - vertical scrolling: it only takes over once a drag is clearly sideways
    (SWIPE_LOCK_PX, and more horizontal than vertical). Until then it does
    nothing, and a drag that starts vertical is never taken.
  - the screen edges: a touch that starts within SWIPE_EDGE_PX of either edge
    is left to disguise.js's edge swipes (history / basket panels).
  - folder group lines, the panels (history, basket), fullscreen, and mouse
    input - touch only, so desktop is unchanged.
========================================= */

// ⚙️ The defaults, used until Settings saves something. Buttons are named by
// the label the row's button specs use, listed from the row's edge outwards:
// for LEFT the first sits next to the row and the last against the screen
// edge; for RIGHT the same, mirrored. The LAST in each list is the outermost
// button - the one a full swipe runs.
// Mac's own setup, made the default in picker 13.183 / native 13.176:
//   left   row [B] [D] [★]      right   [S] [R] [F] row
const SCRAY_SWIPE_DEFAULTS = {
  left:  ['B', 'D', '★'],
  right: ['F tally', 'R', 'S'],
  fullLeft: true,
  fullRight: true
};
const SCRAY_SWIPE_STORE_KEY = 'scraySwipeActions';
const SCRAY_SWIPE_MAX_BUTTONS = 3;

// Everything a swipe can offer: the row's own button specs, by label, plus P.
// `text` is what the narrow swipe button prints where the label is too long.
const SCRAY_SWIPE_CHOICES = [
  { label: 'P',              name: 'Play' },
  { label: 'B',              name: 'Basket (add / remove)' },
  { label: '★',              name: 'Score' },
  { label: 'S',              name: 'Stash - scene data' },
  { label: 'R',              name: 'Rename' },
  { label: 'BM',             name: 'Bookmarks' },
  { label: 'D',              name: 'Download' },
  { label: 'Move',           name: 'Move to folder' },
  { label: 'Stats',          name: 'Stats' },
  { label: 'Copy Name',      name: 'Copy filename',   text: 'Copy' },
  { label: 'Open Link',      name: 'Open in OneDrive', text: 'Link' },
  { label: 'Refresh Data',   name: 'Refresh data',    text: 'Ref' },
  { label: 'Refresh Folder', name: 'Refresh folder',  text: 'Fold' },
  { label: 'F tally',        name: 'F tally',         text: 'F' },
  { label: 'X',              name: 'Delete',          text: 'Del' }
];
window.SCRAY_SWIPE_CHOICES = SCRAY_SWIPE_CHOICES;

/** The saved swipe setup, cleaned up, or the defaults. Never throws. */
function scraySwipeConfig() {
  const known = new Set(SCRAY_SWIPE_CHOICES.map(c => c.label));
  const clean = (list, fallback) => {
    if (!Array.isArray(list)) return fallback.slice();
    const out = [];
    list.forEach(l => { if (known.has(l) && !out.includes(l) && out.length < SCRAY_SWIPE_MAX_BUTTONS) out.push(l); });
    return out;
  };
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SCRAY_SWIPE_STORE_KEY) || 'null'); } catch (e) { saved = null; }
  if (!saved || typeof saved !== 'object') saved = {};
  return {
    left:  clean(saved.left,  SCRAY_SWIPE_DEFAULTS.left),
    right: clean(saved.right, SCRAY_SWIPE_DEFAULTS.right),
    fullLeft:  typeof saved.fullLeft  === 'boolean' ? saved.fullLeft  : SCRAY_SWIPE_DEFAULTS.fullLeft,
    fullRight: typeof saved.fullRight === 'boolean' ? saved.fullRight : SCRAY_SWIPE_DEFAULTS.fullRight
  };
}
window.scraySwipeConfig = scraySwipeConfig;

/** Save a swipe setup (null = back to the defaults). */
function scraySetSwipeConfig(cfg) {
  try {
    if (cfg == null) localStorage.removeItem(SCRAY_SWIPE_STORE_KEY);
    else localStorage.setItem(SCRAY_SWIPE_STORE_KEY, JSON.stringify(cfg));
  } catch (e) {
    throw new Error('Could not save the swipe settings on this device');
  }
  if (typeof window.scrayCloseRowSwipe === 'function') window.scrayCloseRowSwipe();
}
window.scraySetSwipeConfig = scraySetSwipeConfig;

/* =========================================
   TAP A COLUMN (picker 13.204 / native 13.202)
   What a tap on each column of a closed or open line does, in the lists with
   a size column (main, random). History and the basket keep their own rule.
   Stored per device like the swipes. Defaults: # and studio do nothing;
   score and size open the row; file plays it (or stops it, if it's the
   video already playing); performers does what its tag does (15.150).
========================================= */
const SCRAY_TAP_COLUMNS = [
  { key: 'num',    cls: 'lc-num',    name: '#' },
  { key: 'studio', cls: 'lc-studio', name: 'Studio' },
  { key: 'perf',   cls: 'lc-perf',   name: 'Perf' },
  { key: 'file',   cls: 'lc-file',   name: 'File' },
  { key: 'score',  cls: 'lc-score',  name: 'Score' },
  { key: 'size',   cls: 'lc-size',   name: 'Size' }
];
// picker 13.205 / native 13.203: # and studio default to nothing (were open).
// picker 15.150 / native 15.210: Perf defaults to its performer tag (was play).
const SCRAY_TAP_DEFAULTS = { num: 'none', studio: 'none', perf: 'tag', file: 'play', score: 'open', size: 'open' };
const SCRAY_TAP_STORE_KEY = 'scrayTapActions';

/** Everything a column tap can do: the row's own behaviours, then every
 *  button the swipes can offer (P is "play" here, so it's left out).
 *  Perf alone also offers its performer tag (picker 15.150 / native 15.210). */
function scrayTapChoices(colKey) {
  return (colKey === 'perf' ? [{ value: 'tag', name: 'Performer tag (filter / search)' }] : []).concat([
    { value: 'open', name: 'Open / close the row' },
    { value: 'play', name: 'Play (stop if playing)' },
    { value: 'bulk', name: 'Bulk select this line' },
    { value: 'none', name: 'Nothing' }
  ]).concat(SCRAY_SWIPE_CHOICES.filter(c => c.label !== 'P')
    .map(c => ({ value: c.label, name: c.name })));
}
window.scrayTapChoices = scrayTapChoices;

function scrayTapConfig() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SCRAY_TAP_STORE_KEY) || 'null'); } catch (e) { saved = null; }
  // picker 15.150 / native 15.210: a device that saved its taps while Perf's
  // default was play moves to the performer tag once. Picking play again
  // in Settings afterwards sticks.
  try {
    if (saved && saved.perf === 'play' && !localStorage.getItem('scrayTapPerfTagMoved')) {
      saved.perf = 'tag';
      localStorage.setItem(SCRAY_TAP_STORE_KEY, JSON.stringify(saved));
    }
    localStorage.setItem('scrayTapPerfTagMoved', '1');
  } catch (e) { /* storage unavailable - the saved value stands */ }
  const out = {};
  SCRAY_TAP_COLUMNS.forEach(c => {
    const known = new Set(scrayTapChoices(c.key).map(x => x.value));
    const v = saved && saved[c.key];
    out[c.key] = known.has(v) ? v : SCRAY_TAP_DEFAULTS[c.key];
  });
  return out;
}
window.scrayTapConfig = scrayTapConfig;

function scraySetTapConfig(cfg) {
  try {
    if (cfg == null) localStorage.removeItem(SCRAY_TAP_STORE_KEY);
    else localStorage.setItem(SCRAY_TAP_STORE_KEY, JSON.stringify(cfg));
  } catch (e) {
    throw new Error('Could not save the tap settings on this device');
  }
}
window.scraySetTapConfig = scraySetTapConfig;

/**
 * Which column a tap on a line landed in, by its x position against the
 * cells' boxes. A grid cell is always its column's full width, however little
 * text is in it, so this works on an empty studio; the 6px gap between two
 * columns goes to the nearer one. Returns a SCRAY_TAP_COLUMNS key, 'note'
 * for the note column, or null.
 */
function scrayTapColumnAt(line, e) {
  const t = e && e.target;
  const byClass = (el) => {
    if (!el || !el.classList) return null;
    if (el.classList.contains('lc-note')) return 'note';
    const col = SCRAY_TAP_COLUMNS.find(c => el.classList.contains(c.cls));
    return col ? col.key : null;
  };
  const cells = Array.from(line.children).filter(el => el.classList && el.classList.contains('lc-cell'));
  const x = e ? e.clientX : null;
  // A keyboard "click" has no position - fall back to what it was on.
  if (x == null || (x === 0 && e.detail === 0) || !cells.length) {
    const hit = t && t.closest ? t.closest('.lc-cell') : null;
    return byClass(hit);
  }
  let best = null, bestD = Infinity;
  cells.forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < bestD) { bestD = d; best = el; }
  });
  return byClass(best);
}
window.scrayTapColumnAt = scrayTapColumnAt;

/** Run what the settings say for a tap in column `key` of row `li`. */
function scrayRunTapAction(li, key, e) {
  const action = key && key !== 'note' ? scrayTapConfig()[key] : 'open';
  switch (action) {
    case 'none':
      return;
    case 'open':
      toggleListRow(li);
      return;
    case 'tag':
      // Nothing to act on (no performers, not even a folder): open the row.
      if (!scrayPerformerColumnTap(li._scrayVideo)) toggleListRow(li);
      return;
    case 'bulk':
      if (window.scrayBulkSelection && typeof window.scrayBulkSelection.selectRow === 'function') {
        window.scrayBulkSelection.selectRow(li);
      }
      return;
    case 'play': {
      // The playing video's own line: Stop, the same full reset as the
      // player's stop button (inlineVideoPlayer.stop = resetVideoInline).
      const cur = window.currentPlayingVideo;
      const curId = cur ? String(cur.oneDriveId ?? cur.idFromAPI ?? '') : '';
      if (curId && curId === String(li.dataset.videoId) &&
          window.inlineVideoPlayer && typeof window.inlineVideoPlayer.stop === 'function') {
        window.inlineVideoPlayer.stop();
        return;
      }
      if (!li._scrayPlaySpec) ensureListRowDetail(li);   // builds P's spec
      if (li._scrayPlaySpec && li._scrayPlaySpec.onClick) li._scrayPlaySpec.onClick(e);
      return;
    }
    default: {
      // One of the row's own buttons, by label - the same spec the open row
      // and the swipes use, so it does exactly what that button does.
      const buttons = (typeof ensureListRowDetail === 'function' && ensureListRowDetail(li)) || [];
      const spec = buttons.find(b => b && b.label === action);
      if (!spec || spec.disabled || typeof spec.onClick !== 'function') {
        toggleListRow(li);   // not offered on this row - do the harmless thing
        return;
      }
      try {
        const r = spec.onClick(e);
        if (r && typeof r.catch === 'function') r.catch(err => console.error('[tap] action failed:', err));
      } catch (err) {
        console.error('[tap] action failed:', err);
      }
    }
  }
}
window.scrayRunTapAction = scrayRunTapAction;
const SCRAY_SWIPE_LISTS = '#taggedVideosContainer, #playlist';
const SCRAY_SWIPE_BTN_W = 68;          // ⚙️ px per uncovered button
const SCRAY_SWIPE_LOCK_PX = 12;        // ⚙️ sideways travel before the row follows the finger
const SCRAY_SWIPE_OPEN_FRACTION = 0.4; // ⚙️ how much of the buttons must show to stay open
const SCRAY_SWIPE_EDGE_PX = 24;        // ⚙️ matches disguise.js's EDGE
const SCRAY_SWIPE_FULL_FRACTION = 0.6; // ⚙️ how far across the row a full swipe has to go

(function scrayRowSwipe() {
  if (window.__scrayRowSwipeBound) return;
  window.__scrayRowSwipeBound = true;

  let g = null;        // the gesture in progress
  let open = null;     // { li, line, panel, side } - the row left open
  let swallowClickIn = null, swallowUntil = 0;

  const spring = 'transform 0.2s ease';

  function specsFor(li, side) {
    const labels = scraySwipeConfig()[side] || [];
    if (!labels.length) return [];
    // A folder line: each button acts on the whole folder (picker 15.151 / native 15.211).
    if (typeof li._scrayGroupSwipeSpec === 'function') {
      return labels.map(label => li._scrayGroupSwipeSpec(label))
        .filter(s => s && !s.disabled && typeof s.onClick === 'function');
    }
    if (typeof ensureListRowDetail !== 'function') return [];
    const buttons = ensureListRowDetail(li) || [];
    return labels.map(label => {
      if (label === 'P') {
        const p = li._scrayPlaySpec;
        return p ? Object.assign({}, p, { label: 'P', color: p.color || '#28a745' }) : null;
      }
      return buttons.find(b => b && b.label === label) || null;
    }).filter(s => s && !s.disabled && typeof s.onClick === 'function');
  }

  function buttonText(spec, li) {
    if (spec.label === 'B') return li.classList.contains('basket-added') ? '−B' : 'B';
    const choice = SCRAY_SWIPE_CHOICES.find(c => c.label === spec.label);
    return (choice && choice.text) || spec.label;
  }

  function buildPanel(li, line, side) {
    const specs = specsFor(li, side);
    if (!specs.length) return null;
    const panel = document.createElement('div');
    panel.className = 'lc-swipe-actions lc-swipe-' + side;
    panel.style.top = line.offsetTop + 'px';
    panel.style.height = line.offsetHeight + 'px';
    // Right-hand buttons are listed from the row outwards, so the row edge is
    // the panel's LEFT end; left-hand ones mirror that.
    const ordered = side === 'left' ? specs : specs.slice().reverse();
    const outer = specs[specs.length - 1];
    ordered.forEach(spec => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lc-swipe-btn' + (spec === outer ? ' lc-swipe-outer' : '');
      b.textContent = buttonText(spec, li);
      if (b.textContent.length > 2) b.classList.add('lc-swipe-btn-word');
      if (spec.title) b.title = spec.title;
      b.style.background = spec.color || '#555';
      b.style.color = spec.textColor || '#fff';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        // The handler first, while the button is still on the page - the score
        // modal reads the event it was opened from - then the row goes back.
        try {
          const r = spec.onClick(e);
          if (r && typeof r.catch === 'function') r.catch(err => console.error('[swipe] action failed:', err));
        } catch (err) {
          console.error('[swipe] action failed:', err);
        }
        closeOpen(true);
      });
      panel.appendChild(b);
    });
    panel._fullW = specs.length * SCRAY_SWIPE_BTN_W;
    const cfg = scraySwipeConfig();
    panel._outerSpec = (side === 'left' ? cfg.fullLeft : cfg.fullRight) ? outer : null;
    li.appendChild(panel);
    return panel;
  }

  function place(line, panel, offset, animate) {
    line.style.transition = animate ? spring : 'none';
    line.style.transform = offset ? `translateX(${offset}px)` : '';
    if (panel) {
      panel.style.transition = animate ? 'width 0.2s ease' : 'none';
      panel.style.width = Math.abs(offset) + 'px';
    }
  }

  function settleShut(li, line, panel) {
    place(line, panel, 0, true);
    setTimeout(() => {
      // Something may have swiped it open again meanwhile.
      if (open && open.li === li) return;
      if (g && g.li === li) return;
      if (panel && panel.parentNode) panel.remove();
      line.style.transition = '';
      li.classList.remove('lc-swipe-active');
    }, 220);
  }

  function closeOpen(animate) {
    if (!open) return;
    const { li, line, panel } = open;
    open = null;
    if (!li.isConnected) return;   // the list was redrawn under it
    if (animate) settleShut(li, line, panel);
    else {
      place(line, panel, 0, false);
      if (panel) panel.remove();
      li.classList.remove('lc-swipe-active');
    }
  }

  function rowFrom(target) {
    if (!target || !target.closest) return null;
    if (target.closest('.lc-swipe-actions')) return null;
    const li = target.closest('li.lc-row');
    if (!li) return null;
    if (!li.closest(SCRAY_SWIPE_LISTS)) return null;
    const line = li.querySelector(':scope > .lc-line');
    if (!line) return null;
    // A folder line swipes too (picker 15.151 / native 15.211), but only from
    // the line itself - not from its buttons or the gaps in its open body.
    if (li.classList.contains('lc-group') &&
        (typeof li._scrayGroupSwipeSpec !== 'function' || !line.contains(target))) return null;
    return { li, line };
  }

  document.addEventListener('touchstart', (e) => {
    g = null;
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    const inPanel = e.target && e.target.closest && e.target.closest('.lc-swipe-actions');

    // A row left open goes back on any touch outside its buttons. A touch on
    // that same row only shuts it - its tap must not also open or play it.
    if (open && !inPanel) {
      const wasLi = open.li;
      closeOpen(true);
      if (wasLi.contains(e.target)) {
        swallowClickIn = wasLi;
        swallowUntil = Date.now() + 600;
        return;
      }
    }
    if (inPanel) return;
    if (document.body.classList.contains('fullscreen-active') &&
        !document.body.classList.contains('fls-peek')) return;
    if (t.clientX <= SCRAY_SWIPE_EDGE_PX || t.clientX >= window.innerWidth - SCRAY_SWIPE_EDGE_PX) return;

    const row = rowFrom(e.target);
    if (!row) return;
    g = { li: row.li, line: row.line, x0: t.clientX, y0: t.clientY, locked: null, side: null, panel: null, offset: 0 };
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    if (!e.touches || e.touches.length !== 1) { g = null; return; }
    const t = e.touches[0];
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;

    if (g.locked === null) {
      if (Math.abs(dx) < SCRAY_SWIPE_LOCK_PX && Math.abs(dy) < SCRAY_SWIPE_LOCK_PX) return;
      if (Math.abs(dx) < SCRAY_SWIPE_LOCK_PX || Math.abs(dx) <= Math.abs(dy) * 1.2) { g = null; return; }
      g.locked = 'h';
      g.li.classList.add('lc-swipe-active');
    }
    if (e.cancelable) e.preventDefault();   // the page doesn't scroll under a sideways swipe

    const side = dx < 0 ? 'left' : 'right';
    if (side !== g.side) {
      if (g.panel) g.panel.remove();
      g.side = side;
      g.panel = buildPanel(g.li, g.line, side);
    }
    const full = g.panel ? g.panel._fullW : 0;
    const dist = Math.abs(dx);
    const rowW = g.li.clientWidth || window.innerWidth;
    // With buttons, the row follows the finger all the way across - that is
    // how a full swipe is reached. With full swipe off for that side it meets
    // resistance past the buttons instead. On a side with none it barely moves.
    const fullOn = !!(g.panel && g.panel._outerSpec);
    const shown = !full ? Math.min(dist * 0.2, 24)
      : (fullOn || dist <= full) ? Math.min(dist, rowW)
      : full + (dist - full) * 0.3;
    g.offset = side === 'left' ? -shown : shown;
    g.armed = !!full && !!g.panel._outerSpec &&
      shown >= Math.max(full + 40, rowW * SCRAY_SWIPE_FULL_FRACTION);
    if (g.panel) g.panel.classList.toggle('lc-swipe-armed', g.armed);
    place(g.line, g.panel, g.offset, false);
  }, { passive: false });

  function endGesture() {
    const cur = g;
    g = null;
    if (!cur || cur.locked !== 'h') return;
    // No click should land on the row the swipe started on.
    swallowClickIn = cur.li;
    swallowUntil = Date.now() + 600;
    const full = cur.panel ? cur.panel._fullW : 0;
    if (cur.armed && cur.panel && cur.panel._outerSpec) {
      // Full swipe: run the outermost button, then put the row back. The
      // handler gets a stand-in event pointing at that button - the score
      // menu opens where the event says.
      const spec = cur.panel._outerSpec;
      const btn = cur.panel.querySelector('.lc-swipe-outer');
      const r = btn ? btn.getBoundingClientRect() : cur.line.getBoundingClientRect();
      const fake = {
        type: 'click', target: btn || cur.line, currentTarget: btn || cur.line,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
        stopPropagation() {}, preventDefault() {}
      };
      try {
        const res = spec.onClick(fake);
        if (res && typeof res.catch === 'function') res.catch(err => console.error('[swipe] full swipe failed:', err));
      } catch (err) {
        console.error('[swipe] full swipe failed:', err);
      }
      settleShut(cur.li, cur.line, cur.panel);
      return;
    }
    if (full && Math.abs(cur.offset) >= full * SCRAY_SWIPE_OPEN_FRACTION) {
      const offset = cur.side === 'left' ? -full : full;
      place(cur.line, cur.panel, offset, true);
      open = { li: cur.li, line: cur.line, panel: cur.panel, side: cur.side };
    } else {
      settleShut(cur.li, cur.line, cur.panel);
    }
  }
  document.addEventListener('touchend', endGesture, { passive: true });
  document.addEventListener('touchcancel', endGesture, { passive: true });

  // Capture phase, so it runs before the row line's own click (open / play).
  document.addEventListener('click', (e) => {
    if (!swallowClickIn || Date.now() > swallowUntil) return;
    if (e.target && e.target.closest && e.target.closest('.lc-swipe-actions')) return;
    if (swallowClickIn.contains(e.target)) {
      e.stopPropagation();
      e.preventDefault();
    }
    swallowClickIn = null;
  }, true);

  // Exposed for stage 2's settings and for anything that redraws a row.
  window.scrayCloseRowSwipe = () => closeOpen(false);
})();

/* =========================================
SETTINGS > SWIPE ACTIONS (13.181)
=========================================
Registered with settings.js's registry (native's settings, picker's new copy)
as a custom row: two sides, three slots each, and a full-swipe switch per side.
Slots are read in order and blanks are skipped, so "next to the row" is always
the first chosen and the last chosen is the outer edge. */
document.addEventListener('DOMContentLoaded', () => {
  if (!window.scraySettings || typeof window.scraySettings.register !== 'function') return;

  window.scraySettings.register({
    id: 'swipeActions',
    label: 'Swipe actions',
    type: 'custom',
    hint: 'Swipe a row in the list to show these buttons. A full swipe, most of the way across, runs the outer one. On a misc <100mb folder line they act on every file in it (P plays the first); buttons for one file only, like score, are left off.',
    get: () => scraySwipeConfig(),
    build: () => {
      const cfg = scraySwipeConfig();
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;margin-top:6px;';

      const selectCss = 'width:100%;box-sizing:border-box;margin:0;padding:8px;background:#2a2a2a;'
        + 'color:#fff;border:1px solid #555;border-radius:4px;font-size:0.85rem;';
      const sides = [
        { key: 'left',  fullKey: 'fullLeft',  title: 'Swipe left - buttons on the right' },
        { key: 'right', fullKey: 'fullRight', title: 'Swipe right - buttons on the left' }
      ];
      const slotNames = ['Next to the row', 'Middle', 'Outer edge'];
      const controls = {};

      const nameOf = (label) => (SCRAY_SWIPE_CHOICES.find(c => c.label === label) || {}).name || label;

      sides.forEach(side => {
        const box = document.createElement('div');
        box.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid #3a3a3a;border-radius:6px;';

        const head = document.createElement('div');
        head.textContent = side.title;
        head.style.cssText = 'font-size:0.85rem;font-weight:600;';
        box.appendChild(head);

        const preview = document.createElement('div');
        preview.style.cssText = 'font-size:0.75rem;color:#aaa;font-family:ui-monospace,Menlo,monospace;';

        const selects = [];
        for (let i = 0; i < SCRAY_SWIPE_MAX_BUTTONS; i++) {
          const row = document.createElement('label');
          row.style.cssText = 'display:grid;grid-template-columns:7.5rem 1fr;align-items:center;gap:8px;margin:0;font-size:0.8rem;font-weight:normal;';
          const txt = document.createElement('span');
          txt.textContent = slotNames[i] || `Button ${i + 1}`;
          const sel = document.createElement('select');
          sel.style.cssText = selectCss;
          const none = document.createElement('option');
          none.value = ''; none.textContent = '- none -';
          sel.appendChild(none);
          SCRAY_SWIPE_CHOICES.forEach(c => {
            const o = document.createElement('option');
            o.value = c.label;
            o.textContent = `${c.name} (${c.text || c.label})`;
            sel.appendChild(o);
          });
          sel.value = cfg[side.key][i] || '';
          sel.addEventListener('change', () => paint());
          row.append(txt, sel);
          box.appendChild(row);
          selects.push(sel);
        }

        const fullRow = document.createElement('label');
        fullRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin:4px 0 0;font-size:0.8rem;font-weight:normal;';
        const full = document.createElement('input');
        full.type = 'checkbox';
        full.checked = !!cfg[side.fullKey];
        full.style.cssText = 'width:auto;margin:0;';
        full.addEventListener('change', () => paint());
        const fullTxt = document.createElement('span');
        fullRow.append(full, fullTxt);
        box.appendChild(fullRow);
        box.appendChild(preview);

        const chosen = () => {
          const out = [];
          selects.forEach(sel => { if (sel.value && !out.includes(sel.value)) out.push(sel.value); });
          return out;
        };
        const paint = () => {
          const list = chosen();
          const outer = list[list.length - 1];
          fullTxt.textContent = outer ? `Full swipe runs the outer button (${nameOf(outer)})` : 'Full swipe runs the outer button';
          const btns = list.map(l => `[${(SCRAY_SWIPE_CHOICES.find(c => c.label === l) || {}).text || l}]`);
          preview.textContent = !list.length ? 'No buttons - this swipe does nothing'
            : side.key === 'left' ? `row ${btns.join(' ')}` : `${btns.slice().reverse().join(' ')} row`;
        };
        paint();
        controls[side.key] = { selects, full, chosen, paint };
        wrap.appendChild(box);
      });

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.textContent = 'Reset swipes to defaults';
      reset.style.cssText = 'width:auto;align-self:flex-start;margin:0;padding:6px 10px;background:#444;color:#fff;border:none;border-radius:4px;font-size:0.8rem;';
      reset.addEventListener('click', () => {
        sides.forEach(side => {
          const c = controls[side.key];
          c.selects.forEach((sel, i) => { sel.value = SCRAY_SWIPE_DEFAULTS[side.key][i] || ''; });
          c.full.checked = !!SCRAY_SWIPE_DEFAULTS[side.fullKey];
          c.paint();
        });
      });
      wrap.appendChild(reset);

      return {
        el: wrap,
        value: () => ({
          left: controls.left.chosen(),
          right: controls.right.chosen(),
          fullLeft: controls.left.full.checked,
          fullRight: controls.right.full.checked
        }),
        focus: () => {}
      };
    },
    set: (value) => scraySetSwipeConfig(value)
  });
});

/* Settings > Tap a column (picker 13.204 / native 13.202). */
document.addEventListener('DOMContentLoaded', () => {
  if (!window.scraySettings || typeof window.scraySettings.register !== 'function') return;

  window.scraySettings.register({
    id: 'tapActions',
    label: 'Tap a column',
    type: 'custom',
    hint: 'What tapping each column of a line in the list does. The whole width of the column counts, even where it is empty.',
    get: () => scrayTapConfig(),
    build: () => {
      const cfg = scrayTapConfig();
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:6px;padding:10px;border:1px solid #3a3a3a;border-radius:6px;';
      const selectCss = 'width:100%;box-sizing:border-box;margin:0;padding:8px;background:#2a2a2a;'
        + 'color:#fff;border:1px solid #555;border-radius:4px;font-size:0.85rem;';
      const selects = {};
      SCRAY_TAP_COLUMNS.forEach(col => {
        const row = document.createElement('label');
        row.style.cssText = 'display:grid;grid-template-columns:4.5rem 1fr;align-items:center;gap:8px;margin:0;font-size:0.8rem;font-weight:normal;';
        const txt = document.createElement('span');
        txt.textContent = col.name;
        const sel = document.createElement('select');
        sel.style.cssText = selectCss;
        scrayTapChoices(col.key).forEach(c => {
          const o = document.createElement('option');
          o.value = c.value;
          o.textContent = c.value === SCRAY_TAP_DEFAULTS[col.key] ? `${c.name} (default)` : c.name;
          sel.appendChild(o);
        });
        sel.value = cfg[col.key];
        row.append(txt, sel);
        wrap.appendChild(row);
        selects[col.key] = sel;
      });

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.textContent = 'Reset taps to defaults';
      reset.style.cssText = 'width:auto;align-self:flex-start;margin:6px 0 0;padding:6px 10px;background:#444;color:#fff;border:none;border-radius:4px;font-size:0.8rem;';
      reset.addEventListener('click', () => {
        SCRAY_TAP_COLUMNS.forEach(col => { selects[col.key].value = SCRAY_TAP_DEFAULTS[col.key]; });
      });
      wrap.appendChild(reset);

      return {
        el: wrap,
        value: () => {
          const out = {};
          SCRAY_TAP_COLUMNS.forEach(col => { out[col.key] = selects[col.key].value; });
          return out;
        },
        focus: () => {}
      };
    },
    set: (value) => scraySetTapConfig(value)
  });
});


/* =========================================
   📊 Stats modal (picker 13.193 / native 13.194)

   Was excel-sheets.js's showVideoStatsModal, which stopped working in two
   different ways:
     - Native doesn't load excel-sheets.js at all, so the Stats button
       found no function and did nothing.
     - Picker asked the server's `get` for the file's oneDriveId, but `get`
       addresses rows by video_key now - so it found nothing and every
       tracking line read "No tracking data". It was also one server round
       trip before anything showed, which is the slowness.

   Now it paints straight away from this device's own copy of the row
   (IndexedDB: Picker's `videos` store, Native's videoSource + videoMeta),
   then asks the server for the catalogue row by video_key and fills in
   anything newer. Counters take the larger of the two, first seen the
   earlier; a score set on this device wins over the server's, which may
   not have caught up with the outbox yet. A file that isn't in the
   catalogue (a phone-only file in Native) skips the server step.
   Same stats as before, plus Time watched in Native too.

   picker 15.181 / native 15.269: every date there is, the file's details, its
   Stash scene, copies and linked versions. The server sends the lot in one
   answer (video_stats, browse 15.768); what this device knows shows first.
   ========================================= */
async function scrayStatsLocalRow(video) {
    const id = video && video.oneDriveId;
    if (!id || typeof openDB !== 'function') return null;
    try {
        const db = await openDB();
        const names = Array.from(db.objectStoreNames || []);
        const read = (store) => new Promise(resolve => {
            try {
                const r = db.transaction(store, 'readonly').objectStore(store).get(id);
                r.onsuccess = () => resolve(r.result || null);
                r.onerror = () => resolve(null);
            } catch (e) { resolve(null); }
        });
        const parts = await Promise.all(['videos', 'videoSource', 'videoMeta'].filter(n => names.includes(n)).map(read));
        const found = parts.filter(Boolean);
        return found.length ? Object.assign({}, ...found) : null;
    } catch (e) {
        return null;
    }
}

async function showVideoStatsModal(video) {
    if (!video) return;
    document.getElementById('scrayStatsModal')?.remove();

    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const num = (v) => { const n = Number(v); return (v === null || v === undefined || v === '' || isNaN(n)) ? null : n; };
    const time = (v) => { if (!v) return null; const t = new Date(v).getTime(); return isNaN(t) ? null : t; };
    const maxNum = (a, b) => (a === null ? b : (b === null ? a : Math.max(a, b)));
    const scoreOf = (v) => {
        if (!v) return null;
        const s = typeof window.scrayListScore === 'function' ? window.scrayListScore(v) : (v.userScore ?? v.user_score);
        return (s === null || s === undefined || s === '') ? null : s;
    };

    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.id = 'scrayStatsModal';
    modal.innerHTML =
        '<div class="basket-json-modal-content" style="max-width:500px;display:flex;flex-direction:column;overflow:hidden;">' +
          '<h3 style="flex:none;">📊 Video Stats</h3>' +
          '<div class="scray-stats-body" style="flex:0 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;text-align:left;margin:12px 0;font-size:0.9rem;overflow-wrap:anywhere;">Loading&hellip;</div>' +
          '<div class="scray-stats-note" style="flex:none;font-size:.75rem;opacity:.6;margin:-4px 0 8px;"></div>' +
          '<button type="button" class="modal-btn modal-btn-cancel scray-stats-close" style="flex:none;">Close</button>' +
        '</div>';
    document.body.appendChild(modal);
    const bodyEl = modal.querySelector('.scray-stats-body');
    const noteEl = modal.querySelector('.scray-stats-note');

    const escHandler = (e) => { if (e.key === 'Escape') close(); };
    const close = () => { modal.remove(); document.removeEventListener('keydown', escHandler); };
    modal.querySelector('.scray-stats-close').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', escHandler);

    // more: the rest of video_stats' answer - copies, linked, stash and so on
    const paint = (local, server, more) => {
        more = more || {};
        const base = Object.assign({}, server || {}, video, local || {});
        const width = num(base.width), height = num(base.height);
        const sizeBytes = num(base.sizeBytes) || 0;
        const durationMs = num(base.durationMs);
        const storedBitrate = num(base.bitrate);

        let resolution = 'Unknown';
        if (width && height) {
            const px = width * height;
            resolution = px >= 7680 * 4320 ? '8K'
                : px >= 3840 * 2160 ? '4K (UHD)'
                : px >= 2560 * 1440 ? '2K (QHD)'
                : px >= 1920 * 1080 ? 'Full HD (1080p)'
                : px >= 1280 * 720 ? 'HD (720p)'
                : px >= 854 * 480 ? 'SD (480p)'
                : 'Low Resolution';
        }

        let bitrateText = 'N/A';
        if (storedBitrate) bitrateText = (storedBitrate / 1e6).toFixed(2) + ' Mbps (OneDrive)';
        else if (durationMs > 0 && sizeBytes > 0) bitrateText = ((sizeBytes * 8) / (durationMs / 1000) / 1e6).toFixed(2) + ' Mbps (calculated)';

        let qualityText = 'N/A';
        if (width && height && durationMs > 0 && sizeBytes > 0) {
            // Assumes 30fps, as it always has.
            const bpp = (sizeBytes * 8) / (width * height * 30 * (durationMs / 1000));
            qualityText = bpp.toFixed(3) + ' bpp (' +
                (bpp >= 0.5 ? 'Excellent' : bpp >= 0.3 ? 'High' : bpp >= 0.2 ? 'Good' : bpp >= 0.1 ? 'Medium' : 'Low') + ')';
        }

        const srcs = [local, video, server].filter(Boolean);
        let views = null, watched = null, firstSeen = null, lastPlayed = null;
        srcs.forEach(s => {
            views = maxNum(views, num(s.view_count));
            watched = maxNum(watched, num(s.time_viewed));
            const f = time(s.first_seen); if (f !== null && (firstSeen === null || f < firstSeen)) firstSeen = f;
            const l = time(s.last_played); if (l !== null && (lastPlayed === null || l > lastPlayed)) lastPlayed = l;
        });
        const score = scoreOf(local) ?? scoreOf(video) ?? scoreOf(server);
        const notes = (local && local.notes) || video.notes || (server && server.notes) || '';

        const copies = more.copies || [], linked = more.linked || [], stash = more.stash || null, own = more.own || null;
        // A copy can have been catalogued before the row had a first seen of its own.
        copies.forEach(c => { const t = time(c.first_seen_at); if (t !== null && (firstSeen === null || t < firstSeen)) firstSeen = t; });

        const size = (n) => num(n) > 0 ? formatFileSize(num(n)) : 'Unknown';
        /** A moment as this device's day and time; one that is only a date (a release) stays that day, or that month or year. */
        const when = (v, none) => {
            const raw = typeof v === 'string' ? v.trim() : v;
            const only = typeof raw === 'string' && /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(raw);
            if (only) return only[1] === '0000' ? none : new Date(+only[1], (only[2] || 1) - 1, +(only[3] || 1))
                .toLocaleDateString('en-GB', Object.assign({ year: 'numeric' }, only[2] && { month: 'short' }, only[3] && { day: 'numeric' }));
            const t = typeof raw === 'number' ? raw : time(raw);
            if (t === null) return none;
            const d = new Date(t);
            return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
                d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        };
        const list = (v) => (Array.isArray(v) ? v : String(v || '').split(';')).map(x => String(x && x.name !== undefined ? x.name : x).trim()).filter(Boolean);

        // File
        const ext = (/\.([a-z0-9]{1,6})$/i.exec(base.filename || '') || [])[1];
        const type = [ext && ext.toUpperCase(), base.mimeType].filter(Boolean).join(' · ');
        let shape = '';
        if (width && height) {
            const r = width / height;
            const named = [['16:9', 16 / 9], ['4:3', 4 / 3], ['21:9', 64 / 27], ['3:2', 1.5], ['5:4', 1.25], ['1:1', 1], ['9:16', 9 / 16], ['3:4', 0.75]]
                .find(a => Math.abs(r / a[1] - 1) < 0.015);
            shape = ' (' + (named ? named[0] : r.toFixed(2) + ':1') + (r > 1.02 ? ', landscape' : r < 0.98 ? ', portrait' : '') + ')';
        }
        const placeOf = (c) => c.source === 'hetzner' ? 'Hetzner' : c.source === 'onedrive' ? 'OneDrive' + (c.account_name ? ' (' + c.account_name + ')' : '') : (c.source || 'Unknown');
        const onPhone = typeof window.isLocalVideo === 'function' && !!window.isLocalVideo(base);
        const places = [...new Set((onPhone ? ['This phone'] : [])
            .concat(copies.length ? copies.map(placeOf) : onPhone ? [] : scrayRowIsHetzner(base) ? ['Hetzner'] : [base.accountName].filter(Boolean)))];
        const verdicts = { ok: 'No fault found', notmp4: 'Fake: another format under an .mp4 name', keyframes: 'At risk of smearing', noindex: 'No index', error: 'Couldn’t be read' };
        const check = more.check ? (verdicts[more.check.verdict] || 'Not checked yet') + (more.check.verdict && more.check.checked_at ? ' (' + when(more.check.checked_at, '') + ')' : '') : '';
        const oshash = (copies.find(c => c.oshash) || {}).oshash;

        // Scene: the server's in full, or the names this device already has
        const names = window.scrayStashNames && window.scrayStashNames.parts ? window.scrayStashNames.parts(base) : null;
        const released = (stash && stash.release_date) || (window.scrayStashNames && window.scrayStashNames.releaseDate ? window.scrayStashNames.releaseDate(base) : '');
        const scene = stash || (names ? { title: names.title, studio: names.studio, performers: names.performerListAll || names.performerList, tags: names.stashTagList, duration: names.durationSec } : null);
        const methods = { oshash: 'fingerprint', phash: 'picture', manual: 'by hand', variant: 'from a linked version' };
        let sceneLength = '';
        if (scene && num(scene.duration) > 0) {
            const off = durationMs > 0 ? Math.round(durationMs / 1000 - scene.duration) : 0;
            sceneLength = formatDuration(scene.duration * 1000) + (Math.abs(off) >= 2 ? ' (this file is ' + formatDuration(Math.abs(off) * 1000) + (off > 0 ? ' longer)' : ' shorter)') : '');
        }

        // Yours
        const viewsText = (views === null ? '0' : String(views)) + (own && num(own.view_count) !== views ? ' (' + own.view_count + ' on this version)' : '');
        const watchedText = watched > 0 ? formatDuration(watched * 1000) + (durationMs > 0 ? ' (' + (watched * 1000 / durationMs).toFixed(1) + '× its length)' : '') : 'None yet';
        const scoreText = score === null ? 'Not scored' : (Number(score) === 0 ? 'N/A' : score + '/10');
        const localMarks = local && Array.isArray(local.bookmarks) ? local.bookmarks.length : null;
        const marks = maxNum(localMarks, num(more.bookmarks));
        const tally = srcs.reduce((n, s) => maxNum(n, num(s.f_tally)), null);

        // Everything is escaped here, once. An empty value leaves its line out.
        const row = (k, v) => v === null || v === undefined || v === '' ? '' : '<p style="margin:6px 0;"><strong>' + k + ':</strong> ' + esc(v) + '</p>';
        const part = (title, rows) => { const h = rows.join(''); return h ? '<h4 style="margin:14px 0 6px;padding-top:12px;border-top:1px solid #ddd;font-size:.95rem;">' + title + '</h4>' + h : ''; };
        const line = (v) => '<p style="margin:6px 0;">' + esc(v) + '</p>';
        bodyEl.innerHTML =
            '<p style="margin:0 0 8px;"><strong>Filename:</strong><br>' + esc(base.filename || 'Unknown') + '</p>' +
            '<p style="margin:8px 0;"><strong>Path:</strong><br>' + esc(base.path || 'Unknown') + '</p>' +
            row('Where', places.join(', ')) +
            part('Dates', [
                row('Released', when(released, '—')),
                row('Created', when(base.createdDateTime, '—')),
                row('Modified', when(base.lastModifiedDateTime ?? base.last_modified_date, '—')),
                row('First seen', when(firstSeen, 'Unknown')),
                row('Migrated', when(base.migrated_at, 'Never')),
                row('Converted', more.made_from ? when(more.made_from.finished_at, '') : ''),
                row('Downloaded', more.page ? when(more.page.done_at, '') : ''),
                row('Stash matched', stash ? when(stash.matched_at, '') : ''),
                row('Last played', when(lastPlayed, 'Never')),
                row('Details last changed', when(server && server._updated_at, '')),
            ]) +
            part('File', [
                row('Size', size(sizeBytes)),
                row('Length', durationMs ? formatDuration(durationMs) : 'Unknown'),
                row('Type', type),
                row('Dimensions', width && height ? width + ' × ' + height + shape : 'Unknown'),
                row('Resolution', resolution),
                row('Average bitrate', bitrateText),
                row('Quality', qualityText),
                row('MP4 check', check),
                row('Fingerprint', oshash),
                row('Converted from', more.made_from ? more.made_from.src_name + ' (' + size(more.made_from.src_size) + ', at ' + more.made_from.quality + '% quality)' : ''),
                row('Converted to', more.converted_to ? more.converted_to.out_name + ' (' + size(more.converted_to.out_bytes) + ')' : ''),
                row('Downloaded from', more.page ? more.page.site : ''),
            ]) +
            part('Yours', [
                row('Score', scoreText),
                row('Views', viewsText),
                row('Time watched', watchedText),
                row('Bookmarks', marks === null ? '' : marks),
                row('F tally', tally > 0 ? tally : ''),
                row('Tags', list(base.tags).join(', ')),
                notes ? '<p style="margin:6px 0;"><strong>Notes:</strong><br>' + esc(notes) + '</p>' : '',
            ]) +
            part('Scene', !scene ? [server ? line('No Stash match') : ''] : [
                row('Title', scene.title),
                row('Studio', scene.studio),
                row('Performers', list(scene.performers).join(', ')),
                row('Code', scene.code),
                row('Director', scene.director),
                row('Length on Stash', sceneLength),
                row('Stash tags', list(scene.tags).join(', ')),
                row('Matched', stash ? (stash.by_hand ? 'entered by hand' : methods[stash.method] || String(stash.method || '').replace(/_/g, ' ')) + (stash.edited ? ', with your changes' : '') : ''),
            ]) +
            part('Copies', copies.length > 1 || (copies.length && onPhone) ? copies.map(c =>
                line(placeOf(c) + ' · ' + (c.path || c.filename) + ' · ' + size(c.file_size_bytes) + ' · first seen ' + when(c.first_seen_at, 'unknown'))) : []) +
            part('Linked versions', linked.map(v =>
                line(v.filename + ' · ' + size(v.file_size_bytes) + (num(v.width) && num(v.height) ? ' · ' + v.width + ' × ' + v.height : ''))));
    };

    const local = await scrayStatsLocalRow(video);
    if (!document.body.contains(modal)) return;
    paint(local, null);

    // The catalogue's copy. Not for a file the catalogue doesn't have.
    const merged = Object.assign({}, video, local || {});
    const key = merged.videoKey || (merged.filename && typeof window.scrayVideoKey === 'function' ? window.scrayVideoKey(merged.filename) : '');
    if (!key || merged.inCatalogue === false || typeof window.scrayApiCall !== 'function') return;
    noteEl.textContent = 'Checking the catalogue…';
    try {
        // An older server doesn't have video_stats: the row alone, then.
        const res = await window.scrayApiCall('video_stats', { params: { id: key } })
            .catch(() => window.scrayApiCall('get', { params: { id: key } }));
        if (!document.body.contains(modal)) return;
        const row = res && res.video;
        const server = row ? (typeof window.scrayDbRowToApp === 'function' ? window.scrayDbRowToApp(row) : row) : null;
        if (server) paint(local, server, res);
        noteEl.textContent = server ? '' : 'Not in the catalogue - this device’s numbers only.';
    } catch (err) {
        if (document.body.contains(modal)) noteEl.textContent = 'Couldn’t reach the catalogue - this device’s numbers only.';
    }
}
window.showVideoStatsModal = showVideoStatsModal;
