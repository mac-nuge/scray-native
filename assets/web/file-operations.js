// ===== file-operations.js =====
// OneDrive file rename and delete operations

/**
* Show rename modal for a video
*/
/**
* Show rename modal for a video
*/
/**
 * Split a filename into selectable chunks: runs of letters, runs of digits,
 * runs of punctuation, and camelCase boundaries. Lifted out of showRenameModal
 * so the stash modal's search-term builder breaks names exactly the way the
 * rename word-selector does - two different splitters would be two different
 * sets of chunks for the same file, which is worse than no builder at all.
 *
 * Returns [{ word, start, end, isSeparator }] in source order.
 */
window.scrayParseTextIntoWords = function (text) {
    text = String(text ?? '');
    const words = [];
    let currentWord = '';
    let startIndex = 0;
    let currentType = null;                       // 'letter' | 'number' | 'special'

    const typeOf = (c) => /[a-zA-Z]/.test(c) ? 'letter' : (/[0-9]/.test(c) ? 'number' : 'special');
    const push = (end) => {
        if (currentWord === '') return;
        words.push({ word: currentWord, start: startIndex, end,
                     isSeparator: currentType === 'special' });
    };

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const charType = typeOf(char);
        const prev = i > 0 ? text[i - 1] : null;

        // lowercase -> uppercase inside a run of letters is a word boundary too,
        // otherwise "LucyBelle" comes back as one unselectable lump.
        const camel = prev && /[a-z]/.test(prev) && /[A-Z]/.test(char)
                      && charType === 'letter' && currentType === 'letter';

        if (currentType === null) {
            currentType = charType; currentWord = char; startIndex = i;
        } else if (charType === 'special' || currentType === 'special'
                   || charType !== currentType || camel) {
            push(i);
            currentType = charType; currentWord = char; startIndex = i;
        } else {
            currentWord += char;
        }
    }
    push(text.length);
    return words;
};

async function showRenameModal(video, opts) {
const currentName = video.filename || '';
const extension = currentName.includes('.') ? '.' + currentName.split('.').pop() : '';
const nameWithoutExt = currentName.replace(new RegExp(extension + '$'), '');

// The clean-name suggestion (13.66), built from the file's stash data by
// scray-clean-name.js. Null when the file has no stash data, or when it is
// already named what the rule would name it - the row only appears when
// there is something to change.
const cleanSuggestion = window.scrayCleanNameSuggestion
    ? window.scrayCleanNameSuggestion(video) : null;
// The input holds the name WITHOUT its extension and the span beside it holds
// the extension, so the suggestion is split the same way before it goes in.
// endsWith/slice rather than a regular expression: an extension is free text
// off a filename and '.mp4(1)' would be a broken pattern, not a match.
const cleanSuggestionBase = (cleanSuggestion && extension && cleanSuggestion.endsWith(extension))
    ? cleanSuggestion.slice(0, -extension.length)
    : (cleanSuggestion || '');
// The same without the parent (picker 13.160 / native 13.158): a second
// button, only when the suggestion has a parent to leave out and the result
// isn't already this file's name or the full suggestion.
const noParentSuggestion = (() => {
    if (!window.scrayCleanNameNoParent || !window.scrayCleanNameDiffers) return null;
    const n = window.scrayCleanNameDiffers(window.scrayCleanNameNoParent(video), currentName);
    return n && n !== cleanSuggestion ? n : null;
})();
const noParentSuggestionBase = (noParentSuggestion && extension && noParentSuggestion.endsWith(extension))
    ? noParentSuggestion.slice(0, -extension.length)
    : (noParentSuggestion || '');

// ✎ Everywhere or this phone only, as a checkbox IN this modal (native 13.163).
// It used to be a second modal (scray-rename.js askScope) opened on Rename,
// which the Stash modal's rename-after-match kept burying. Same condition as
// renameFile's: a phone file that is also in the catalogue. Ticked by default;
// unticked renames the phone file only. Everywhere needs a connection, so
// offline it starts unticked and can't be ticked.
const scopeAsk = typeof isLocalVideo === 'function' && isLocalVideo(video) &&
    video.inCatalogue === true && typeof window.scrayRenameLocal === 'function';
const scopeOnline = navigator.onLine !== false;

const modal = document.createElement('div');
modal.className = 'basket-json-modal';
// opts.zIndex (13.162 / 13.161): opened from the Stash modal after a match,
// which sits at the top layer - without this the rename lands underneath it.
if (opts && opts.zIndex) modal.style.zIndex = String(opts.zIndex);
modal.innerHTML = `
<div class="basket-json-modal-content">
<h3>Rename File</h3>
<p style="font-size: 0.85rem; color: #666; margin-bottom: 12px; word-break: break-word;">${video.path || ''}</p>

<!-- Tags on top -->
<div style="margin-bottom: 12px;">
    <div id="renameTagsContainer" style="display: flex; flex-wrap: wrap; gap: 6px; min-height: 32px; padding: 8px; background: #f9f9f9; border-radius: 4px;"></div>
</div>

<!-- Editable rename input with extension -->
<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
    <input type="text" id="renameInput" value="${nameWithoutExt}" placeholder="New filename" 
           style="flex: 1; padding: 10px; font-size: 1rem; border: 2px solid #ddd; border-radius: 4px; box-sizing: border-box;">
    <span style="font-size: 1rem; color: #666; font-weight: bold; white-space: nowrap;">${extension}</span>
</div>

<!-- Suggested name from the stash data (13.66). Fills the box, nothing more. -->
${(cleanSuggestion || noParentSuggestion) ? `
<div class="rename-suggest" id="renameSuggestRow">
    <span class="rename-suggest-name" id="renameSuggestName"></span>
    <div class="rename-suggest-btns">
        ${cleanSuggestion ? `<button type="button" id="useCleanNameBtn" class="rename-suggest-btn" title="Put this in the box - you can still edit it before renaming">Use suggested</button>` : ''}
        ${noParentSuggestion ? `<button type="button" id="useCleanNameNoParentBtn" class="rename-suggest-btn rename-suggest-btn-alt" title="The suggestion without the parent, into the box">Use without parent</button>` : ''}
    </div>
</div>` : ''}

<!-- Non-editable word selector by itself -->
<div style="margin-bottom: 12px;">
    <div id="wordSelectorContainer" class="word-selector-container"></div>
</div>

<!-- All action buttons in one row (Add to Search first on mobile) -->
<div class="rename-action-buttons" style="display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap;">
 <button id="addToSearchBtn" class="bracket-btn bracket-btn-search" title="Add selected words to search filter">🔍</button>
 ${(typeof window.scrayCrossAppTarget === 'function' && window.scrayCrossAppTarget()) ? `<button id="addToSearchXappBtn" class="bracket-btn bracket-btn-search" title="Search for the selected words in ${window.scrayCrossAppTarget()}">${window.scrayCrossAppTarget().charAt(0)}🔍</button>` : ''}
 <button id="addBracketsBtn" class="bracket-btn" title="Add brackets around selected words">[  ]</button>
 <button id="prevWordEdgeBtn" class="bracket-btn" title="Jump to previous word edge">&lt;</button>
 <button id="nextWordEdgeBtn" class="bracket-btn" title="Jump to next word edge">&gt;</button>
 <button id="removeWordsBtn" class="bracket-btn bracket-btn-red" title="Remove selected words and following separator">X</button>
 <button id="renameFrBtn" class="bracket-btn rename-fr-btn" type="button" title="Find and replace in the name">&#8644;</button>
</div>

${scopeAsk ? `
<!-- Everywhere / this phone only (13.163) -->
<div class="scray-delete-everywhere scray-rename-scope" style="background:#eef6ff;border-color:#b9d4f5;">
    <label><input type="checkbox" id="renameEverywhereChk" ${scopeOnline ? 'checked' : 'disabled'}> Rename everywhere</label>
    <span class="scray-delete-everywhere-note" id="renameScopeNote"></span>
</div>` : ''}

<!-- Find and replace (picker 15.146 / native 15.205), opened by the &#8644; button above. -->
<div id="renameFrRow" class="rename-fr" style="display: none;">
    <div class="rename-fr-fields">
        <input type="text" id="renameFrFind" placeholder="Find" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        <span class="rename-fr-arrow">&rarr;</span>
        <input type="text" id="renameFrRepl" placeholder="Replace with" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
    </div>
    <div class="rename-fr-actions">
        <label class="rename-fr-case"><input type="checkbox" id="renameFrCase"> Match case</label>
        <span class="rename-fr-note" id="renameFrNote"></span>
        <button type="button" id="renameFrUndo" class="rename-fr-undo" style="display: none;">Undo</button>
        <button type="button" id="renameFrGo" class="rename-fr-go">Replace all</button>
    </div>
</div>

<!-- Rename and Cancel buttons. Stuck to the panel's bottom edge (picker 15.95 /
     native 15.112), so with the keyboard up they stay in view above it rather
     than scrolling off under the keys. -->
<div id="renameBtnRow" style="display: flex; gap: 8px; position: sticky; bottom: 0; background: #fff; padding-top: 8px; margin-top: -4px;">
    <button id="confirmRenameBtn" class="modal-btn modal-btn-primary" style="flex: 1;">Rename</button>
    ${(cleanSuggestion || noParentSuggestion) ? `<button id="renameSuggestedBtn" type="button" class="modal-btn rename-suggested-go" style="flex: 1; background: #28a745; border-color: #28a745; color: #fff; font-weight: 600;" title="Rename to the suggested name in one tap">Rename suggested</button>` : ''}
    <button id="cancelRenameBtn" class="modal-btn modal-btn-cancel" style="flex: 1;">Cancel</button>
</div>
</div>
`;
// Upright in FLS (picker 15.96 / native 15.113) - see style.css .scray-upright.
modal.classList.add('scray-upright');
document.body.appendChild(modal);

// Above the keyboard (picker 15.95 / native 15.112). WKWebView doesn't shrink
// the layout viewport for the on-screen keyboard, so this centred modal stayed
// centred and Rename / Cancel ended up behind the keys - a scroll, or putting
// the keyboard away, before every rename. visualViewport reports the covered
// strip: the panel is pinned to the top and shortened to the space above the
// keys (its own scroll takes over), and the button row is sticky at its foot,
// so Rename is always on screen. The same idea as the bookmarks modal's.
{
    const vv = window.visualViewport;
    const TOP_PAD_PX = 12;     // ⚙️ the panel's distance from the top with the keyboard up
    const KEYBOARD_GAP_PX = 6; // ⚙️ clear space between the panel and the keys
    const KEYBOARD_MIN_PX = 80;
    const panel = modal.querySelector('.basket-json-modal-content');
    const fit = () => {
        if (!modal.isConnected || !panel) return;
        const ov = modal.getBoundingClientRect();
        const visBottomAbs = vv ? vv.offsetTop + vv.height : window.innerHeight;
        const visBottom = Math.max(0, Math.min(ov.height, visBottomAbs - ov.top));
        const hiddenBelow = Math.max(0, ov.height - visBottom);
        const keyboardUp = hiddenBelow > KEYBOARD_MIN_PX;
        if (keyboardUp) {
            // Anchored to the keyboard (picker 15.100 / native 15.117): the
            // panel's foot sits GAP above the keys, so Rename is right there
            // and a short panel leaves no gap - it rises off the top instead.
            modal.style.alignItems = 'flex-end';
            modal.style.paddingTop = TOP_PAD_PX + 'px';
            modal.style.paddingBottom = (hiddenBelow + KEYBOARD_GAP_PX) + 'px';
            panel.style.maxHeight = Math.max(140, visBottom - TOP_PAD_PX - KEYBOARD_GAP_PX) + 'px';
        } else {
            modal.style.alignItems = '';
            modal.style.paddingTop = '';
            modal.style.paddingBottom = '';
            panel.style.maxHeight = '';
        }
    };
    if (vv) {
        vv.addEventListener('resize', fit);
        vv.addEventListener('scroll', fit);
        const watch = new MutationObserver(() => {
            if (modal.isConnected) return;
            vv.removeEventListener('resize', fit);
            vv.removeEventListener('scroll', fit);
            watch.disconnect();
        });
        watch.observe(document.body, { childList: true });
        fit();
    }
}

const input = document.getElementById('renameInput');
// opts.auto (picker 15.38 / native 15.47): built but never shown - see the end.
if (opts && opts.auto) modal.style.display = 'none';
const wordSelectorContainer = document.getElementById('wordSelectorContainer');
const addBracketsBtn = document.getElementById('addBracketsBtn');
const removeWordsBtn = document.getElementById('removeWordsBtn');
const renameTagsContainer = document.getElementById('renameTagsContainer');

// Track selected word indices
let selectedWords = new Set();

// Render tags as clickable pills
function renderRenameTags() {
renameTagsContainer.innerHTML = '';

const folderTags = video.tags || [];
// Plus the studio each folder name maps to in manage-data (picker 14.29 /
// native 14.42) - "aa" also offers "Amateur Allure". Violet, not blue.
const studioTags = (window.scrayStashNav && window.scrayStashNav.studioSuggestions)
    ? window.scrayStashNav.studioSuggestions(folderTags) : [];
const tags = folderTags.concat(studioTags);

if (tags.length === 0) {
    renameTagsContainer.innerHTML = '<span style="color: #999; font-size: 0.8rem; font-style: italic;">No tags available</span>';
    return;
}

tags.forEach((tag, ti) => {
    const isStudio = ti >= folderTags.length;
    const pillBg = isStudio ? '#6c4fd8' : '#007bff';
    const tagPill = document.createElement('span');
    tagPill.className = 'rename-tag-pill';
    tagPill.textContent = tag;
    tagPill.title = isStudio
        ? `Studio name mapped in manage-data - click to insert "${tag}" at cursor`
        : `Click to insert "${tag}" at cursor`;
    if (isStudio) tagPill.style.background = pillBg;
    
    tagPill.addEventListener('click', () => {
        // Get cursor position in input
        const cursorPos = input.selectionStart;
        const textBefore = input.value.substring(0, cursorPos);
        const textAfter = input.value.substring(cursorPos);
        
        // Insert tag at cursor position
        input.value = textBefore + tag + textAfter;
        
        // Move cursor to after inserted tag
        const newCursorPos = cursorPos + tag.length;
        input.setSelectionRange(newCursorPos, newCursorPos);
        
        // Re-render word selector with updated text
        renderWordSelector(input.value);
        
        // Refocus input
        input.focus();
        
        // Visual feedback on tag
        tagPill.style.background = '#28a745';
        setTimeout(() => {
            tagPill.style.background = pillBg;
        }, 200);
    });
    
    renameTagsContainer.appendChild(tagPill);
});
}

// Parse text into selectable words
function parseTextIntoWords(text) {
// Delegates to the shared top-level implementation, so the stash modal's
// search-term builder and this word-selector can never drift apart. The
// original body is left below it, unreachable and renamed, rather than
// deleting sixty lines nothing else depends on - delete at leisure.
return window.scrayParseTextIntoWords(text);
}
function parseTextIntoWordsOriginal(text) {
const words = [];
let currentWord = '';
let startIndex = 0;
let currentType = null; // 'letter', 'number', or 'special'

const getCharType = (char) => {
if (/[a-zA-Z]/.test(char)) return 'letter';
if (/[0-9]/.test(char)) return 'number';
return 'special';
};

const isUpperCase = (char) => /[A-Z]/.test(char);
const isLowerCase = (char) => /[a-z]/.test(char);

for (let i = 0; i < text.length; i++) {
const char = text[i];
const charType = getCharType(char);
const prevChar = i > 0 ? text[i - 1] : null;

// ✅ Detect camelCase boundary: lowercase -> uppercase
const isCamelCaseBoundary = prevChar && 
                            isLowerCase(prevChar) && 
                            isUpperCase(char) && 
                            charType === 'letter' && 
                            currentType === 'letter';

// Start new word if type changes OR if special character OR camelCase boundary
if (currentType === null) {
    // Starting first word
    currentType = charType;
    currentWord = char;
    startIndex = i;
} else if (charType === 'special' || currentType === 'special' || charType !== currentType || isCamelCaseBoundary) {
    // Save current word if exists
    if (currentWord !== '') {
        words.push({ 
            word: currentWord, 
            start: startIndex, 
            end: i,
            isSeparator: currentType === 'special'
        });
    }
    
    // Start new word
    currentType = charType;
    currentWord = char;
    startIndex = i;
} else {
    // Same type, continue building word
    currentWord += char;
}
}

// Add last word if exists
if (currentWord !== '') {
words.push({ 
    word: currentWord, 
    start: startIndex, 
    end: text.length,
    isSeparator: currentType === 'special'
});
}

return words;
}

// Render word selector
function renderWordSelector(text) {
wordSelectorContainer.innerHTML = '';
selectedWords.clear();

const words = parseTextIntoWords(text);

words.forEach((wordObj, index) => {
const span = document.createElement('span');
span.textContent = wordObj.word;
span.dataset.index = index;

// ✅ Make ALL words selectable (including special characters)
if (wordObj.isSeparator) {
    span.className = 'word-selectable word-separator';
} else {
    span.className = 'word-selectable';
}

// ✅ Add click handler to ALL spans
span.addEventListener('click', () => {
    if (selectedWords.has(index)) {
        selectedWords.delete(index);
        span.classList.remove('word-selected');
    } else {
        selectedWords.add(index);
        span.classList.add('word-selected');
    }
});

wordSelectorContainer.appendChild(span);
});
}

// Add brackets button handler
addBracketsBtn.addEventListener('click', () => {
if (selectedWords.size === 0) {
    alert('Please select at least one word');
    return;
}

const selectedIndices = Array.from(selectedWords).sort((a, b) => a - b);
const firstIndex = selectedIndices[0];
const lastIndex = selectedIndices[selectedIndices.length - 1];

const words = parseTextIntoWords(input.value);

// Extract the range from first to last selected word
let selectionStart = -1;
let selectionEnd = -1;
let selectedText = '';

words.forEach((wordObj, index) => {
    if (index >= firstIndex && index <= lastIndex) {
        if (selectionStart === -1) selectionStart = wordObj.start;
        selectionEnd = wordObj.end;
        
        if (wordObj.isSeparator) {
            // Replace special characters with space
            selectedText += ' ';
        } else {
            selectedText += wordObj.word;
        }
    }
});

// Clean up multiple spaces
selectedText = selectedText.replace(/\s+/g, ' ').trim();

// Build new filename: before + [selection] + after
const before = input.value.substring(0, words[firstIndex].start);
const after = input.value.substring(words[lastIndex].end);

const newText = before + '[' + selectedText + ']' + after;

input.value = newText;
renderWordSelector(newText);
});

// Remove words button handler
removeWordsBtn.addEventListener('click', () => {
if (selectedWords.size === 0) {
alert('Please select at least one word to remove');
return;
}

const selectedIndices = Array.from(selectedWords).sort((a, b) => a - b);
const words = parseTextIntoWords(input.value);

// Build new text by excluding selected words and their following separators
let newText = '';
let skipNext = false;

words.forEach((wordObj, index) => {
if (skipNext) {
   skipNext = false;
   return;
}

if (selectedIndices.includes(index)) {
   // Skip this word
   // If next item is a separator, mark it to be skipped too
   if (index + 1 < words.length && words[index + 1].isSeparator) {
       skipNext = true;
   }
} else {
   newText += wordObj.word;
}
});

input.value = newText;
renderWordSelector(newText);
});

// Add to Search button handler
// Search in the other app (native 13.192 / picker 13.191): the same words the
// 🔍 takes, sent to Picker from Native or to Native from Picker's tab in the
// in-app browser. The rename modal stays open for when you come back.
document.getElementById('addToSearchXappBtn')?.addEventListener('click', () => {
if (selectedWords.size === 0) {
  alert('Please select at least one word to search for');
  return;
}
const picked = Array.from(selectedWords).sort((a, b) => a - b);
const lo = picked[0], hi = picked[picked.length - 1];
let text = '';
parseTextIntoWords(input.value).forEach((w, i) => {
  if (i >= lo && i <= hi) text += w.isSeparator ? ' ' : w.word;
});
text = text.replace(/\s+/g, ' ').trim();
if (text) window.scrayCrossAppOpen({ search: text, quote: false });
});

const addToSearchBtn = document.getElementById('addToSearchBtn');
addToSearchBtn.addEventListener('click', () => {
if (selectedWords.size === 0) {
  alert('Please select at least one word to add to search');
  return;
}

const selectedIndices = Array.from(selectedWords).sort((a, b) => a - b);
const firstIndex = selectedIndices[0];
const lastIndex = selectedIndices[selectedIndices.length - 1];

const words = parseTextIntoWords(input.value);

// Extract the range from first to last selected word
let selectedText = '';

words.forEach((wordObj, index) => {
  if (index >= firstIndex && index <= lastIndex) {
      if (wordObj.isSeparator) {
          // Replace special characters with space
          selectedText += ' ';
      } else {
          selectedText += wordObj.word;
      }
  }
});

// Clean up multiple spaces
selectedText = selectedText.replace(/\s+/g, ' ').trim();

// Add to search box
const searchBox = document.getElementById('filenameSearchBox');
if (searchBox) {
 // Close the rename modal
 modal.remove();
 
 // ✅ Check if in landscape mobile mode
 const isLandscape = window.matchMedia('(orientation: landscape)').matches;
 const isMobile = window.innerWidth <= 1024;
 
 // ✅ Only dismiss panels if NOT in landscape mobile (where main list is in panel)
 if (!(isLandscape && isMobile)) {
     if (typeof toggleBasket === 'function') toggleBasket(false);
     if (typeof toggleHistory === 'function') toggleHistory(false);
     if (typeof toggleRandomPlaylistPanel === 'function') toggleRandomPlaylistPanel(false);
 }
 
 // Set search box value
 searchBox.value = selectedText;
 
 // Show clear X button
 const clearX = document.getElementById('clearSearchX');
 if (clearX) clearX.style.display = 'block';
 
 // ✅ Also update panel search box if it exists
 const panelSearchBox = document.getElementById('panelSearchBox');
 const panelSearchClearX = document.getElementById('panelSearchClearX');
 if (panelSearchBox) {
     panelSearchBox.value = selectedText;
     if (panelSearchClearX) {
         panelSearchClearX.style.display = 'block';
     }
 }
 
 // ✅ PREVENT panel from auto-opening
 window.skipPanelAutoOpen = true;
 
 // Trigger search
 if (typeof filterDisplayedByFilename === 'function') {
     filterDisplayedByFilename();
 }
  
  // ✅ Only scroll if NOT in landscape mobile (search is in panel)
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
  
  console.log(`Added selected words to search: "${selectedText}"`);
} else {
  alert('Search box not found');
}
});

// ✅ Track if navigation has been initiated (declared once at top)
let prevButtonInitiated = false;
let nextButtonInitiated = false;

// < button - jump to previous word edge
const prevWordEdgeBtn = document.getElementById('prevWordEdgeBtn');
prevWordEdgeBtn.addEventListener('click', () => {
const cursorPos = input.selectionStart;
const text = input.value;

// ✅ First tap: jump to END of filename
if (!prevButtonInitiated) {
prevButtonInitiated = true;
nextButtonInitiated = false; // Reset the other button
input.setSelectionRange(text.length, text.length);
input.focus();
return;
}

const words = parseTextIntoWords(text);

// Find all word boundaries (start positions)
const boundaries = words.map(w => w.start).filter(pos => pos < cursorPos);

if (boundaries.length === 0) {
// Jump to start if no boundaries before cursor
input.setSelectionRange(0, 0);
} else {
// Jump to nearest boundary before cursor
const newPos = boundaries[boundaries.length - 1];
input.setSelectionRange(newPos, newPos);
}

input.focus();
});

// > button - jump to next word edge
const nextWordEdgeBtn = document.getElementById('nextWordEdgeBtn');
nextWordEdgeBtn.addEventListener('click', () => {
const cursorPos = input.selectionStart;
const text = input.value;

// ✅ First tap: jump to START of filename
if (!nextButtonInitiated) {
nextButtonInitiated = true;
prevButtonInitiated = false; // Reset the other button
input.setSelectionRange(0, 0);
input.focus();
return;
}

const words = parseTextIntoWords(text);

// Find all word boundaries (end positions)
const boundaries = words.map(w => w.end).filter(pos => pos > cursorPos);

if (boundaries.length === 0) {
// Jump to end if no boundaries after cursor
input.setSelectionRange(text.length, text.length);
} else {
// Jump to nearest boundary after cursor
const newPos = boundaries[0];
input.setSelectionRange(newPos, newPos);
}

input.focus();
});

// Sync word selector when input changes
input.addEventListener('input', () => {
renderWordSelector(input.value);
});
// ✅ Initial render of tags
renderRenameTags();

// ✅ Initial render of word selector
renderWordSelector(nameWithoutExt);

// Find and replace (picker 15.146 / native 15.205): every occurrence of a piece of text in the
// box swapped for another - "." for " ", "_" for " ", a studio's short name
// for its full one. Literal text, not a pattern; case-blind unless Match case
// is ticked; a blank replacement removes it. It only changes the box, like the
// other buttons here - Rename still does the renaming. Words picked in the
// word selector (or text selected in the box) go into Find when it opens.
// Find, Replace with, Match case and open / shut are remembered for the next
// file, so the same clean-up can be repeated file after file.
{
    if (!document.getElementById('scray-rename-fr-style')) {
        const st = document.createElement('style');
        st.id = 'scray-rename-fr-style';
        st.textContent =
            '.rename-fr{margin-bottom:12px;padding:8px;background:#eef8fa;border:1px solid #bfe3ea;border-radius:4px}' +
            '.rename-fr-fields{display:flex;align-items:center;gap:6px}' +
            '.rename-fr-fields input{flex:1 1 0;min-width:0;padding:8px;font-size:16px;border:2px solid #ddd;border-radius:4px;box-sizing:border-box}' +
            '.rename-fr-fields input:focus{border-color:#17a2b8;outline:none}' +
            '.rename-fr-arrow{color:#666;font-weight:bold;flex:0 0 auto}' +
            '.rename-fr-actions{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap}' +
            '.rename-fr-case{display:flex;align-items:center;gap:4px;font-size:0.8rem;color:#444;margin:0;cursor:pointer}' +
            '.rename-fr-case input{margin:0;width:auto}' +
            '.rename-fr-note{flex:1 1 auto;font-size:0.8rem;color:#666;min-width:0}' +
            '.rename-fr-go,.rename-fr-undo{flex:0 0 auto;width:auto;margin:0;border:none;border-radius:4px;padding:7px 12px;font-size:0.8rem;font-weight:700;cursor:pointer;white-space:nowrap}' +
            '.rename-fr-go{background:#17a2b8;color:#fff}' +
            '.rename-fr-go:disabled{background:#9fd3dc;cursor:default}' +
            '.rename-fr-undo{background:#fff;color:#17a2b8;border:1px solid #17a2b8}' +
            '.bracket-btn.rename-fr-on{background:#0e6674}';
        document.head.appendChild(st);
    }
    const FR_KEY = 'scray_rename_fr_v1';
    const frBtn = document.getElementById('renameFrBtn');
    const frRow = document.getElementById('renameFrRow');
    const frFind = document.getElementById('renameFrFind');
    const frRepl = document.getElementById('renameFrRepl');
    const frCase = document.getElementById('renameFrCase');
    const frNote = document.getElementById('renameFrNote');
    const frGo = document.getElementById('renameFrGo');
    const frUndo = document.getElementById('renameFrUndo');
    let frSaved = {};
    try { frSaved = JSON.parse(localStorage.getItem(FR_KEY) || '{}') || {}; } catch (e) { frSaved = {}; }
    frFind.value = typeof frSaved.find === 'string' ? frSaved.find : '';
    frRepl.value = typeof frSaved.repl === 'string' ? frSaved.repl : '';
    frCase.checked = !!frSaved.cs;
    const frIsOpen = () => frRow.style.display !== 'none';
    const frSave = () => {
        try {
            localStorage.setItem(FR_KEY, JSON.stringify({
                find: frFind.value, repl: frRepl.value, cs: frCase.checked, open: frIsOpen() }));
        } catch (e) { /* private mode - it just isn't remembered */ }
    };
    const frPattern = () => frFind.value
        ? new RegExp(frFind.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), frCase.checked ? 'g' : 'gi')
        : null;
    const frCount = () => { const re = frPattern(); return re ? (input.value.match(re) || []).length : 0; };
    const frShowCount = () => {
        if (!frFind.value) { frNote.textContent = ''; frGo.disabled = true; return; }
        const n = frCount();
        frNote.textContent = n ? n + (n === 1 ? ' match' : ' matches') : 'No matches';
        frGo.disabled = n === 0;
    };
    // What to put in Find when it opens: the words picked in the word
    // selector (first to last, separators included - exactly as they read in
    // the box), else a selection inside the box that isn't the whole name.
    const frPicked = () => {
        if (selectedWords.size) {
            const idx = Array.from(selectedWords).sort((a, b) => a - b);
            const words = parseTextIntoWords(input.value);
            const a = words[idx[0]], b = words[idx[idx.length - 1]];
            if (a && b) return input.value.slice(a.start, b.end);
        }
        const s0 = input.selectionStart, s1 = input.selectionEnd;
        if (s0 != null && s1 != null && s1 > s0 && !(s0 === 0 && s1 === input.value.length)) {
            return input.value.slice(s0, s1);
        }
        return '';
    };
    let frUndoValue = null, frAfterValue = null;
    const frHideUndo = () => { frUndo.style.display = 'none'; frUndoValue = frAfterValue = null; };
    const frSetOpen = (open, focus) => {
        frRow.style.display = open ? '' : 'none';
        frBtn.classList.toggle('rename-fr-on', open);
        if (open) {
            const picked = frPicked();
            if (picked) frFind.value = picked;
            frShowCount();
            if (focus) {
                // Picked text is already in Find, so straight to Replace with.
                const f = picked ? frRepl : frFind;
                f.focus();
                f.select();
            }
        }
        frSave();
    };
    const frReplace = () => {
        const re = frPattern();
        const n = frCount();
        if (!re || !n) { frShowCount(); return; }
        const repl = frRepl.value;
        frUndoValue = input.value;
        input.value = input.value.replace(re, () => repl);   // a function: no $& surprises
        frAfterValue = input.value;
        renderWordSelector(input.value);
        frNote.textContent = 'Replaced ' + n;
        frGo.disabled = frCount() === 0;
        frUndo.style.display = '';
        frSave();
    };
    // Desktop: keep the box's selection while the button is pressed.
    frBtn.addEventListener('mousedown', (e) => e.preventDefault());
    frBtn.addEventListener('click', () => frSetOpen(!frIsOpen(), true));
    frGo.addEventListener('click', frReplace);
    frUndo.addEventListener('click', () => {
        if (frUndoValue != null && input.value === frAfterValue) {
            input.value = frUndoValue;
            renderWordSelector(input.value);
        }
        frHideUndo();
        frShowCount();
    });
    frFind.addEventListener('input', () => { frShowCount(); frSave(); });
    frRepl.addEventListener('input', frSave);
    frCase.addEventListener('change', () => { frShowCount(); frSave(); });
    [frFind, frRepl].forEach((f) => f.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); frReplace(); }
        else if (e.key === 'Escape') { e.preventDefault(); frSetOpen(false); input.focus(); }
    }));
    // The count follows the box however it changes - typing, a tag pill, Use
    // suggested, the bracket buttons - since each of those redraws the word
    // selector.
    // The box as a replace just left it keeps its "Replaced n" note.
    new MutationObserver(() => {
        if (input.value === frAfterValue) return;
        frHideUndo();
        if (frIsOpen()) frShowCount();
    }).observe(wordSelectorContainer, { childList: true });
    if (frSaved.open) frSetOpen(true, false);
}

// Suggested name (13.66). textContent, never innerHTML - a filename is user
// data. Filling the box is ALL it does: the word selector, the bracket
// buttons and Rename itself work on it exactly as if it had been typed, so
// Everywhere / This phone only is asked at the same point as always.
// Rename suggested (picker 15.152 / native 15.212): the suggestion the green row shows -
// the full one to start with, or whichever Use button was last tapped.
let renameSugPick = cleanSuggestion ? [cleanSuggestion, cleanSuggestionBase] : [noParentSuggestion, noParentSuggestionBase];
let renameSugFill = null;
if (cleanSuggestion || noParentSuggestion) {
    const suggestNameEl = document.getElementById('renameSuggestName');
    // The name shown is the one the last-tapped button used - the full
    // suggestion to start with, when there is one.
    const showName = (name) => {
        if (!suggestNameEl) return;
        suggestNameEl.textContent = name;
        suggestNameEl.title = name;
    };
    showName(cleanSuggestion || noParentSuggestion);
    const fill = (name, base) => {
        renameSugPick = [name, base];
        showName(name);
        input.value = base;
        renderWordSelector(input.value);
        // No focus (13.164 / 13.163): the name goes in, but the box - and on a
        // phone the keyboard - only wakes when you tap into it yourself.
    };
    renameSugFill = fill;
    document.getElementById('useCleanNameBtn')
        ?.addEventListener('click', () => fill(cleanSuggestion, cleanSuggestionBase));
    document.getElementById('useCleanNameNoParentBtn')
        ?.addEventListener('click', () => fill(noParentSuggestion, noParentSuggestionBase));
}

// Only auto-focus on desktop
if (window.innerWidth > 768) {
input.focus();
input.select();
}

// Close on background click
modal.addEventListener('click', (e) => {
if (e.target === modal) modal.remove();
});

// The scope note says exactly what each state of the box will do - the same
// wording the old Everywhere / This phone only question used.
const scopeChk = scopeAsk ? document.getElementById('renameEverywhereChk') : null;
const paintScope = () => {
    const note = document.getElementById('renameScopeNote');
    if (!scopeChk || !note) return;
    note.textContent = !scopeOnline
        ? 'Offline - everywhere needs a connection, so only this phone\u2019s file is renamed. OneDrive, Hetzner and the catalogue keep the old name.'
        : scopeChk.checked
            ? 'This file is also in the catalogue. Renames it on this phone, every OneDrive and Hetzner copy (including a linked Hetzner copy of the same file) and the catalogue (its score, bookmarks, stash match and variants go with it). If the server refuses, nothing is renamed.'
            : 'This phone only. OneDrive, Hetzner and the catalogue keep the old name, and the difference shows up in the \u270E names list.';
};
scopeChk?.addEventListener('change', paintScope);
paintScope();

// Cancel button
document.getElementById('cancelRenameBtn').addEventListener('click', () => {
modal.remove();
});

// Confirm rename
// A named function (picker 15.38 / native 15.47) so opts.auto can run it too.
const scrayDoRename = async () => {
const newName = input.value.trim();
if (!newName) {
    alert('Filename cannot be empty');
    return;
}

const fullNewName = newName + extension;
if (fullNewName === currentName) {
    modal.remove();
    return;
}

const confirmBtn = document.getElementById('confirmRenameBtn');
confirmBtn.disabled = true;
confirmBtn.textContent = 'Renaming...';

// The key this file's stash name is filed under, before the rename moves it.
const keyBefore = video.videoKey || window.scrayVideoKey(currentName);

try {
    // 13.61: what renameFile resolves with says where it was renamed.
    // The checkbox answers the scope, so renameLocal never asks its own modal.
    const renameResult = await renameFile(video, fullNewName,
        scopeChk ? { scope: scopeChk.checked ? 'everywhere' : 'phone' } : {});
    // Stash names follow the rename (13.165 / 13.164). The name table is keyed
    // by video key, so without this a matched file fell back to its path the
    // moment it was renamed - and stayed that way, because the server's name
    // signature didn't move either (browse 13.69 fixes that side). A
    // phone-only rename leaves the catalogue key where it was.
    try {
        const phoneOnly = !!(renameResult && renameResult.scope === 'phone');
        const keyAfter = phoneOnly ? keyBefore
            : ((video.videoKey && video.videoKey !== keyBefore) ? video.videoKey : window.scrayVideoKey(fullNewName));
        if (window.scrayStashNames && typeof window.scrayStashNames.rekey === 'function') {
            window.scrayStashNames.rekey(keyBefore, keyAfter);
        }
        Promise.resolve(window.scrayStashNames?.refresh(true)).catch(() => {});
        if (typeof window.scrayLoadStashState === 'function') {
            Promise.resolve(window.scrayLoadStashState(true)).catch(() => {});
        }
    } catch (e) { console.warn('[rename] stash name carry-over failed:', e); }
    
    // ✅ Auto-refresh after rename
    confirmBtn.textContent = 'Refreshing...';
    
    try {
        // Update video object with new filename before refresh
        video.filename = fullNewName;
        
        // Call the same comprehensive refresh used by basket
        const refreshedVideo = await refreshSingleVideoComprehensive(video);
        
        // Update in basket if present
        const basketIndex = window.basketVideos?.findIndex(v => v.oneDriveId === video.oneDriveId);
        if (basketIndex >= 0) {
            window.basketVideos[basketIndex] = refreshedVideo;
            window.saveBasket();
            window.renderBasket();
        }
        
        // Update in history if present
        const historyItems = window.historyVideos?.filter(v => v.oneDriveId === video.oneDriveId);
        if (historyItems) {
            historyItems.forEach(item => {
                item.filename = refreshedVideo.filename;
                Object.assign(item, refreshedVideo);
            });
            window.saveHistory();
            window.renderHistory();
        }
        
        // ✅ Update currently playing video info if this is the active video
        if (window.currentPlayingVideo && window.currentPlayingVideo.oneDriveId === video.oneDriveId) {
            window.currentPlayingVideo.filename = refreshedVideo.filename;
            Object.assign(window.currentPlayingVideo, refreshedVideo);
            
            if (typeof window.rebuildVideoInfoDisplay === 'function') {
                window.rebuildVideoInfoDisplay(window.currentPlayingVideo);
            }
        }
        
        // Refresh tag dropdowns
        if (typeof populateTagDropdowns === 'function') {
            await populateTagDropdowns();
        }
        
        // Refresh all lists (main, random, history, basket)
        refreshAllLists();
        
        console.log(`Refreshed after rename: ${refreshedVideo.filename}`);
    
} catch (refreshErr) {
    console.warn('Refresh after rename failed:', refreshErr);
    // Don't block success - rename already worked
}

// ✅ Close modal immediately
modal.remove();

// ✅ Show score-confirmation-style tooltip
showScoreConfirmation(typeof window.scrayRenameConfirmHtml === 'function'
    ? window.scrayRenameConfirmHtml(renameResult, fullNewName)
    : `✅ Renamed to:<br><span style="font-size: 0.5em; opacity: 0.9;">${fullNewName}</span>`);

} catch (err) {
confirmBtn.disabled = false;
confirmBtn.textContent = 'Rename';
// "Cancel" on the Everywhere / This phone only question: back to editing.
if (err && err.cancelled) return;
console.error('Rename failed:', err);
alert(`Rename failed: ${err.message}`);
}
};
document.getElementById('confirmRenameBtn').addEventListener('click', () => { scrayDoRename(); });

// Rename suggested (picker 15.152 / native 15.212): Use suggested and Rename in one tap. The
// suggestion goes into the box (so every rule Rename applies still does) and
// the same rename runs. Use without parent first makes it that name instead.
{
    const sugGoBtn = document.getElementById('renameSuggestedBtn');
    if (sugGoBtn) sugGoBtn.addEventListener('click', async () => {
        const [sugName, sugBase] = renameSugPick;
        if (sugGoBtn.disabled || !sugBase) return;
        if (renameSugFill) renameSugFill(sugName, sugBase); else input.value = sugBase;
        sugGoBtn.disabled = true;
        try { await scrayDoRename(); }
        finally { if (modal.isConnected) sugGoBtn.disabled = false; }
    });
}

// Enter key to confirm, ESC to cancel
input.addEventListener('keydown', (e) => {
if (e.key === 'Enter') {
  document.getElementById('confirmRenameBtn').click();
} else if (e.key === 'Escape') {
  modal.remove();
}
});

// Straight to the suggested name, no modal (picker 15.38 / native 15.47): the
// Stash hunt's Rename too and its bulk check. Exactly the rename the button
// does, run with the suggestion in the box - the modal is built so every
// rule it applies still does, but it is never shown. Resolves with whether
// the rename happened.
if (opts && opts.auto === 'suggested') {
    // opts.noParent (native 15.161): the name without the parent. A file that
    // has a parent gets the parent-less name, or nothing when it already has
    // it - never the full name put back; one with no parent is unaffected.
    let autoBase = cleanSuggestionBase;
    if (opts.noParent && typeof window.scrayCleanNameNoParent === 'function') {
        const np = window.scrayCleanNameNoParent(video);
        if (np) autoBase = (extension && np.endsWith(extension)) ? np.slice(0, -extension.length) : np;
    }
    if (!autoBase || autoBase + extension === currentName) {
        modal.remove();
        return { ok: false, why: 'no suggested name' };
    }
    input.value = autoBase;
    await scrayDoRename();
    const ok = !document.body.contains(modal);
    modal.remove();
    return { ok, name: autoBase + extension };
}
}

/**
* The done message after a delete (picker 15.156 / native 15.224): a small toast in the
* bookmark confirmation's spot (inside the picture in FLS), gone by itself,
* instead of an alert to dismiss. A delete that only half worked still gets
* the alert, so it can't be missed.
*/
function scrayDeletedToast(msg) {
   const text = String(msg || '');
   if (/\bbut not\b/i.test(text) || typeof window.scrayUndoToast !== 'function') { alert(text); return; }
   const head = text.split(/[:\n]/)[0].trim();
   const label = /^deleted (everywhere|from hetzner)$/i.test(head) ? head : 'Deleted';
   window.scrayUndoToast({ html: '\ud83d\uddd1 ' + label, className: 'bookmark-confirmation-tooltip', bg: '#28a745' });
}

/**
* Show delete confirmation modal
*/
async function showDeleteModal(video, opts) {
   // ⚙️ Delete everywhere (native 13.158, needs browse 13.67's api.php): a
   // phone file that is in the catalogue can take its OneDrive copies and its
   // catalogue row with it. The phone holds no Graph token, so that half goes
   // through the server's delete_file, and the phone copy is deleted only once
   // the server has answered ok.
   const everywhereOk = isLocalVideo(video) && video.inCatalogue === true;
   // native 15.11: a row that streams from Hetzner deletes from the box itself.
   const hzRow = typeof window.scrayIsHetznerVideo === 'function' && window.scrayIsHetznerVideo(video) && !isLocalVideo(video);
   // opts.onDone(ok, message) (picker 15.91 / native 15.108): the Stash hunt
   // hears how it went - the done message instead of the alert, false when
   // cancelled. At the top z-index, as the rename modal is, so it opens over
   // the Stash modal (and the FLS player) rather than underneath it.
   const onDone = opts && typeof opts.onDone === 'function' ? opts.onDone : null;
   // native 15.190: set when Delete is confirmed if this is the video playing - what plays after it goes.
   let playedSnap = null;
   const finish = (ok, msg) => {
       if (ok && playedSnap && typeof window.scrayPlayAfterDelete === 'function') {
           try { window.scrayPlayAfterDelete(playedSnap); } catch (e) { console.error('[delete] play next:', e); }
           playedSnap = null;
       }
       if (onDone) { try { onDone(ok, msg); } catch (e) { console.error('[delete] onDone:', e); } }
       else if (ok) scrayDeletedToast(msg);
   };
   const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.style.zIndex = '2147483647';
    modal.innerHTML = `
   <div class="basket-json-modal-content">
           <h3>Delete File</h3>
           ${(video.driveId === "local" || (video.accountKey || "").startsWith("local::"))
               ? '<p class="file-operation-warning">This permanently deletes the file from your device. There is no recycle bin.</p>'
               : hzRow
               ? '<p class="file-operation-warning">This takes the file out of the library. Its Hetzner copy goes to the box trash, and can be put back for 30 days from the Deleted page.'
                 + (video.inOneDrive ? ' Its OneDrive copy goes to the OneDrive Recycle bin.' : '') + '</p>'
               : '<p class="file-operation-warning">This will move the file to the OneDrive Recycle bin</p>'}
           <p class="file-operation-path">${video.path || ''}</p>
           <p class="file-operation-filename"><strong>${video.filename || ''}</strong></p>
           ${everywhereOk ? `
           <div class="scray-delete-everywhere">
               <label for="deleteEverywhereWord">Also delete from OneDrive and Hetzner? Type <b>delete</b> to allow it.</label>
               <input type="text" id="deleteEverywhereWord" class="scray-delete-everywhere-word"
                      placeholder="delete" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
               <span class="scray-delete-everywhere-note">Every OneDrive copy goes to the Recycle bin, every Hetzner copy (including a linked Hetzner copy of the same file) goes to the box trash for 30 days, and the file leaves the catalogue. Needs a connection. Leave this empty to delete the phone copy only.</span>
           </div>` : ''}
           <div class="file-operation-buttons">
               <button id="confirmDeleteBtn" class="modal-btn modal-btn-danger">Delete</button>
               <button id="cancelDeleteBtn" class="modal-btn modal-btn-cancel">Cancel</button>
           </div>
       </div>
   `;
   document.body.appendChild(modal);

   // Typed, not ticked (native 14.44): one stray tap on a checkbox used to be
   // the whole difference between deleting the phone's copy and deleting every
   // copy there is. The word has to be written out.
   const everywhereWord = () => document.getElementById('deleteEverywhereWord');
   const everywhereOn = () => (everywhereWord()?.value || '').trim().toLowerCase() === 'delete';
   everywhereWord()?.addEventListener('input', () => {
       const on = everywhereOn();
       const box = everywhereWord();
       box.classList.toggle('is-armed', on);
       const btn = document.getElementById('confirmDeleteBtn');
       if (btn && !btn.disabled) btn.textContent = on ? 'Delete everywhere' : 'Delete';
   });

   // Close on background click
   modal.addEventListener('click', (e) => {
       if (e.target === modal) { modal.remove(); finish(false); }
   });

   // Cancel button
   document.getElementById('cancelDeleteBtn').addEventListener('click', () => {
       modal.remove();
       finish(false);
   });

   // Confirm delete
   document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
       const confirmBtn = document.getElementById('confirmDeleteBtn');
       confirmBtn.disabled = true;
       confirmBtn.textContent = 'Deleting...';
       // Before the file goes: while the list still holds it, work out what comes after it.
       try { playedSnap = typeof window.scrayDeleteSnapshot === 'function' ? window.scrayDeleteSnapshot(video) : null; }
       catch (e) { playedSnap = null; }

       try {
           if (everywhereOn()) {
               const res = await scrayDeleteEverywhere(video);
               modal.remove();
               const n = Number(res && res.onedrive_deleted) || 0;
               const h = Number(res && res.hetzner_deleted) || 0;
               const parts = ['Phone',
                   n ? `OneDrive (${n} cop${n === 1 ? 'y' : 'ies'}, in the Recycle bin)` : null,
                   h ? `Hetzner (${h} cop${h === 1 ? 'y' : 'ies'})` : null].filter(Boolean);
               finish(true, `Deleted everywhere: ${video.filename}\n` + parts.join(', ') + ' and the catalogue'
                   + (!n && !h ? ' - no OneDrive or Hetzner copy was on record' : ''));
               return;
           }
           const delRes = await deleteFile(video);
           modal.remove();
           finish(true, hzRow
               ? `Deleted from Hetzner: ${video.filename}` + (Number(delRes && delRes.onedrive_deleted)
                   ? '\nIts OneDrive copy is in the Recycle bin' : '')
               : `Successfully deleted: ${video.filename}`);
       } catch (err) {
           console.error('Delete failed:', err);
           playedSnap = null;
           try { window.scrayDeleteFailed?.(); } catch (e) { console.error('[delete] play on:', e); }
           alert(`Delete failed: ${err.message}`);
           confirmBtn.disabled = false;
           confirmBtn.textContent = everywhereOn() ? 'Delete everywhere' : 'Delete';
       }
   });
}

/**
 * The phone file, its OneDrive copies and its catalogue row (13.158).
 * Server first - delete_file sends every OneDrive copy to the recycle bin and
 * tombstones the row - then the phone copy. A server refusal throws before
 * the phone file is touched.
 */
async function scrayDeleteEverywhere(video) {
   const key = video.videoKey || window.scrayVideoKey(video.filename);
   let res;
   try {
       res = await window.scrayApiCall('delete_file', {
           method: 'POST',
           body: { video_key: key, device: window.SCRAY_SYNC?.DEVICE_ID || 'native' }
       });
   } catch (err) {
       const m = String((err && err.message) || err || 'failed');
       if (/Unknown action: delete_file/i.test(m)) {
           throw new Error("The server needs updating first (browse 13.67's api.php)");
       }
       throw new Error(m.replace(/^HTTP \d+: /, ''));
   }
   // localOnly as ever: the server has already written the tombstone.
   await deleteLocalFile(video);
   // The Hetzner copy of the same file this phone file is linked to (native
   // 15.11) - filed under its own key when OneDrive holds the name, so
   // delete_file above didn't reach it.
   res = res || {};
   res.hetzner_deleted = Number(res.hetzner_deleted) || 0;
   if (typeof window.scrayHetznerLinkedCopies === 'function') {
       for (const hz of await window.scrayHetznerLinkedCopies(video)) {
           try {
               const r2 = await window.scrayHetznerDeleteRow(hz);
               res.hetzner_deleted += Number(r2 && r2.hetzner_deleted) || 0;
           } catch (err) {
               throw new Error(`Deleted on the phone, OneDrive and the catalogue, but not its Hetzner copy ${hz.filename}: ${err.message}`);
           }
       }
   }
   return res;
}
window.scrayDeleteEverywhere = scrayDeleteEverywhere;

/**
* Rename a file in OneDrive via Graph API
*/
/**
* Rename a file in OneDrive via Graph API
*/
// =========================================
// LOCAL FILE OPERATIONS
// For local rows, oneDriveId IS the relative path - so a rename changes the
// primary key and the row has to be migrated rather than patched in place.
// =========================================
function isLocalVideo(video) {
   return video?.driveId === "local" || (video?.accountKey || "").startsWith("local::");
}
window.isLocalVideo = isLocalVideo;

/**
* Move a videoSource + videoMeta row from one key to another.
*/
async function migrateLocalVideoKey(oldId, newId, newFilename, newDownloadUrl) {
   const db = await openDB();
   const tx = db.transaction([STORE_NAME, META_STORE_NAME], "readwrite");
   const sourceStore = tx.objectStore(STORE_NAME);
   const metaStore = tx.objectStore(META_STORE_NAME);

   const getOne = (store, key) => new Promise((resolve, reject) => {
       const req = store.get(key);
       req.onsuccess = () => resolve(req.result);
       req.onerror = () => reject(req.error);
   });

   const row = await getOne(sourceStore, oldId);
   if (row) {
       const parts = newId.split('/');
       const newPath = parts.slice(0, -1).join('/');

       const bracketTags = typeof generateTagsFromFilename === "function"
           ? generateTagsFromFilename(newFilename)
           : (row.bracketTags || []);
       const pathTags = typeof generateTagsFromPath === "function"
           ? generateTagsFromPath(newPath)
           : [];

       // videoKey is the join to the catalogue, NOT a mirror of the filename.
       // Once a row has been matched (inCatalogue true) the key belongs to the
       // server and a local rename must never move it — see the comment in
       // render.js's fingerprint adopt. But an unmatched row's key was only
       // ever seeded from the filename at scan time, so leaving it behind
       // points the row at a name this device no longer has.
       const keyPatch = row.inCatalogue === true
           ? {}
           : { videoKey: window.scrayVideoKey(newFilename) };

       sourceStore.delete(oldId);
       sourceStore.put({
           ...row,
           oneDriveId: newId,
           filename: newFilename,
           path: newPath,
           downloadUrl: newDownloadUrl,
           bracketTags,
           tags: [...new Set([...pathTags, ...bracketTags])],
           ...keyPatch
       });
   }

   const metaRow = await getOne(metaStore, oldId);
   if (metaRow) {
       metaStore.delete(oldId);
       metaStore.put({ ...metaRow, oneDriveId: newId });
   }

   return tx.complete;
}

/**
* Re-key an item across basket / history / filtered arrays.
*/
function rekeyVideoInMemory(oldId, newId, updates) {
   const apply = (arr) => {
       if (!arr) return false;
       let changed = false;
       arr.forEach(v => {
           if (v.oneDriveId === oldId) {
               Object.assign(v, updates, { oneDriveId: newId });
               changed = true;
           }
       });
       return changed;
   };

   if (apply(window.basketVideos) && typeof window.saveBasket === "function") window.saveBasket();
   if (apply(window.historyVideos) && typeof window.saveHistory === "function") window.saveHistory();
   apply(window.filteredVideosGlobal);

   if (window.selectedBasketIds?.has(oldId)) {
       window.selectedBasketIds.delete(oldId);
       window.selectedBasketIds.add(newId);
   }
}

async function renameLocalFile(video, newName) {
   const oldRelPath = video.oneDriveId;
   if (!oldRelPath) throw new Error("Missing file path - cannot rename");

   const result = await ScrayBridge.renameFile(oldRelPath, newName);

   // Trust the native layer's returned path if it gives one
   const parts = oldRelPath.split('/');
   parts[parts.length - 1] = newName;
   const newRelPath = (typeof result === "string" ? result : result?.path) || parts.join('/');

   const newDownloadUrl = `scray-video://local/${newRelPath.split('/').map(encodeURIComponent).join('/')}`;

   // Same rule as migrateLocalVideoKey: a matched row's key belongs to the
   // server, an unmatched row's key is just the filename and has to follow it.
   // Kept in step so IndexedDB and the in-memory arrays can't disagree.
   const keyPatch = video.inCatalogue === true
       ? {}
       : { videoKey: window.scrayVideoKey(newName) };

   await migrateLocalVideoKey(oldRelPath, newRelPath, newName, newDownloadUrl);
   rekeyVideoInMemory(oldRelPath, newRelPath, {
       filename: newName,
       downloadUrl: newDownloadUrl,
       ...keyPatch
   });

   // Mutate the caller's object so downstream code uses the new key
   video.oneDriveId = newRelPath;
   video.filename = newName;
   video.downloadUrl = newDownloadUrl;
   Object.assign(video, keyPatch);

   console.log(`Local rename: ${oldRelPath} -> ${newRelPath}`);
   refreshAllLists();
}

/**
* A phone copy deleted, noted for the server's Deleted page (native 15.289, browse 15.821's deleted_note): the phone
* has no bin, so this is the only record of what it was. Kept here until it's sent, so a delete made offline is sent
* later, and sent a few seconds after the last one, so a bulk delete is one request.
*/
const SCRAY_PHONE_DEL_KEY = 'scray_phone_deletes_v1';
const SCRAY_PHONE_DEL_WAIT_MS = 5000;
let scrayPhoneDelTimer = 0, scrayPhoneDelBusy = false;
function scrayPhoneDelRead() {
   try { const a = JSON.parse(localStorage.getItem(SCRAY_PHONE_DEL_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function scrayPhoneDelWrite(a) {
   try { a.length ? localStorage.setItem(SCRAY_PHONE_DEL_KEY, JSON.stringify(a.slice(-500))) : localStorage.removeItem(SCRAY_PHONE_DEL_KEY); } catch {}
}
function scrayNotePhoneDelete(video) {
   try {
       const rel = String(video.oneDriveId || '');
       const name = video.filename || rel.split('/').pop();
       const at = new Date().toISOString();
       scrayPhoneDelWrite(scrayPhoneDelRead().concat({
           uid: `${window.SCRAY_SYNC?.DEVICE_ID || 'native'}|${at}|${rel}`.slice(0, 80), filename: name, at,
           path: rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '', size: Number(video.sizeBytes) || null,
           video_key: video.videoKey || (window.scrayVideoKey ? window.scrayVideoKey(name) : name)
       }));
       scrayPhoneDelSoon();
   } catch (e) { console.warn('[delete log]', e); }
}
function scrayPhoneDelSoon(ms) {
   clearTimeout(scrayPhoneDelTimer);
   scrayPhoneDelTimer = setTimeout(scrayPhoneDelSend, ms || SCRAY_PHONE_DEL_WAIT_MS);
}
async function scrayPhoneDelSend() {
   const files = scrayPhoneDelRead();
   if (!files.length || scrayPhoneDelBusy || navigator.onLine === false || typeof window.scrayApiCall !== 'function') return;
   scrayPhoneDelBusy = true;
   try {
       await window.scrayApiCall('deleted_note', { method: 'POST', body: { device: window.SCRAY_SYNC?.DEVICE_ID || 'native', files } });
       const sent = new Set(files.map(f => f.uid));
       scrayPhoneDelWrite(scrayPhoneDelRead().filter(f => !sent.has(f.uid)));
   } catch (e) { console.warn('[delete log] not sent, kept for later:', e?.message || e); }   // the next delete, launch or reconnection sends it
   finally { scrayPhoneDelBusy = false; }
}
window.addEventListener('online', () => scrayPhoneDelSoon());
setTimeout(() => { if (scrayPhoneDelRead().length) scrayPhoneDelSend(); }, 20000);

async function deleteLocalFile(video) {
   const relPath = video.oneDriveId;
   if (!relPath) throw new Error("Missing file path - cannot delete");

   // Stop playback first - deleting a file the WebView is streaming stalls it
   if (window.currentPlayingVideo?.oneDriveId === relPath && window.inlineVideoPlayer) {
       // native 15.285: in MPFS / FLS with a next video to go to, it stays in that mode (player.js).
       try { if (window.scrayReleaseForDelete) window.scrayReleaseForDelete(false); else window.inlineVideoPlayer.stop(); } catch {}
   }

   await ScrayBridge.deleteFile(relPath);

   // localOnly: this file left THIS DEVICE, not the catalogue. The row's
   // video_key belongs to the matched OneDrive copy, which is still there —
   // without the flag deleteVideoFromDB queues a server tombstone and the
   // file comes back from the next scan already marked deleted = 1.
   await deleteVideoFromDB(relPath, { localOnly: true });
   removeVideoFromMemory(relPath);

   console.log(`Local delete: ${relPath}`);
   scrayNotePhoneDelete(video);
   if (typeof window.scrayInvalidateFreeSpace === "function") {
       window.scrayInvalidateFreeSpace();
   }
   refreshAllLists();
   if (typeof renderFolderPills === "function") renderFolderPills();
}

async function renameFile(video, newName, opts = {}) {
   // ✅ Local files bypass Graph entirely
   if (isLocalVideo(video)) {
       // 13.60: a phone file that's in the catalogue can be renamed everywhere -
       // scray-rename.js asks, and does OneDrive and the catalogue through the
       // server. opts.scope ('everywhere' | 'phone') skips the question.
       if (video.inCatalogue === true && typeof window.scrayRenameLocal === 'function') {
           return window.scrayRenameLocal(video, newName, opts);
       }
       return renameLocalFile(video, newName);
   }

   // 13.60: a catalogue row - the server renames every OneDrive copy AND moves
   // the catalogue row (this used to rename OneDrive only, and the catalogue
   // waited for Picker's next scan). No Graph token needed on the phone.
   if (typeof window.scrayRenameCatalogueRow === 'function') {
       return window.scrayRenameCatalogueRow(video, newName);
   }

   // Get account info and refresh token
   const [accountIdStored] = (video.accountKey || "").split("::");
   // Legacy rows key on the old MSAL homeAccountId, so a strict match
   // misses them. See scrayFindAccountForVideo in auth.js.
   let accountInfo = (typeof scrayFindAccountForVideo === "function")
       ? scrayFindAccountForVideo(video)
       : accountsData.find(acc => acc.accountId === accountIdStored);
   
   if (!accountInfo) {
       throw new Error(`Account not found for file: ${video.filename}`);
   }

   try {
       accountInfo.token = await refreshTokenForAccount(accountIdStored);
   } catch (err) {
       throw new Error(`Authentication failed: ${err.message}`);
   }

   // Ensure we have the necessary IDs
   if (!video.driveId || !video.oneDriveId) {
       throw new Error('Missing OneDrive IDs - cannot rename file');
   }

   // Call Graph API to rename
   const url = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
   const response = await fetch(url, {
       method: 'PATCH',
       headers: {
           'Authorization': `Bearer ${accountInfo.token}`,
           'Content-Type': 'application/json'
       },
       body: JSON.stringify({ name: newName })
   });

   if (!response.ok) {
       const error = await response.json().catch(() => ({}));
       throw new Error(error.error?.message || `HTTP ${response.status}`);
   }

   const updated = await response.json();
   console.log('File renamed successfully:', updated);

   // Update IndexedDB
   try {
       await updateVideoInDB(video.oneDriveId, { filename: newName });
       console.log('IndexedDB updated successfully');
   } catch (dbErr) {
       console.warn('IndexedDB update failed, but OneDrive rename succeeded:', dbErr);
       // Don't throw - the rename worked in OneDrive which is what matters
   }

   // Update in-memory arrays
   updateVideoInMemory(video.oneDriveId, { filename: newName });

   // Re-render all lists
   refreshAllLists();
}

/**
* Delete a file from OneDrive via Graph API
*/
async function deleteFile(video) {
   // ✅ Local files bypass Graph entirely
   if (isLocalVideo(video)) {
       const gone = await deleteLocalFile(video);
       // native 15.167: the file's box copy under the same key was hidden while
       // the phone copy existed - bring it back as an H chip right now.
       if (typeof window.scrayHetznerRestoreAfterPhoneDelete === "function") {
           try { await window.scrayHetznerRestoreAfterPhoneDelete(video); } catch (e) { console.warn("[hetzner] restore after phone delete:", e); }
       }
       return gone;
   }
   // A row that streams from Hetzner (native 15.11): the server deletes it
   // from the box - no Graph account on the phone to find.
   if (typeof window.scrayIsHetznerVideo === "function" && window.scrayIsHetznerVideo(video) &&
       typeof window.scrayHetznerDeleteRow === "function") {
       return window.scrayHetznerDeleteRow(video);
   }

   // Get account info and refresh token
   const [accountIdStored] = (video.accountKey || "").split("::");
   // Legacy rows key on the old MSAL homeAccountId, so a strict match
   // misses them. See scrayFindAccountForVideo in auth.js.
   let accountInfo = (typeof scrayFindAccountForVideo === "function")
       ? scrayFindAccountForVideo(video)
       : accountsData.find(acc => acc.accountId === accountIdStored);
   
   if (!accountInfo) {
       throw new Error(`Account not found for file: ${video.filename}`);
   }

   try {
       accountInfo.token = await refreshTokenForAccount(accountIdStored);
   } catch (err) {
       throw new Error(`Authentication failed: ${err.message}`);
   }

   // Ensure we have the necessary IDs
   if (!video.driveId || !video.oneDriveId) {
       throw new Error('Missing OneDrive IDs - cannot delete file');
   }

   // Call Graph API to delete
   const url = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
   const response = await fetch(url, {
       method: 'DELETE',
       headers: {
           'Authorization': `Bearer ${accountInfo.token}`
       }
   });

   if (!response.ok && response.status !== 204) {
       const error = await response.json().catch(() => ({}));
       throw new Error(error.error?.message || `HTTP ${response.status}`);
   }

   console.log('File deleted successfully');

   // Remove from IndexedDB
   await deleteVideoFromDB(video.oneDriveId);

   // Remove from in-memory arrays
   removeVideoFromMemory(video.oneDriveId);

   // Pull just this row out of the grid rather than rebuilding it. Basket
   // and history are short panels, so they still redraw in full.
   if (typeof window.removeRowFromLists === 'function') {
       window.removeRowFromLists(video.oneDriveId);
   }
   if (typeof window.renderBasket === 'function') window.renderBasket();
   if (typeof window.renderHistory === 'function') window.renderHistory();

      // Log what was kept
   console.log('File removed from all lists except history');
}

/**
* Update video metadata in IndexedDB
*/
async function updateVideoInDB(oneDriveId, updates, opts = {}) {
// Split updates between videoMeta (your data) and videoSource (file-derived
// data) so callers don't need to know or care which store a field lives in.
const metaUpdates = {};
const sourceUpdates = {};
for (const [key, value] of Object.entries(updates)) {
    if (window.VIDEO_META_FIELDS && window.VIDEO_META_FIELDS.has(key)) {
        metaUpdates[key] = value;
    } else {
        sourceUpdates[key] = value;
    }
}

if (Object.keys(metaUpdates).length > 0 && typeof saveVideoMeta === 'function') {
    console.log('Updating videoMeta:', metaUpdates);
    await saveVideoMeta(oneDriveId, metaUpdates, "app");
}

if (Object.keys(sourceUpdates).length > 0) {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const existing = await new Promise((resolve, reject) => {
        const request = store.get(oneDriveId);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

    if (existing) {
        const updated = { ...existing, ...sourceUpdates, oneDriveId };
        console.log('Updating videoSource with merged data:', updated);
        store.put(updated);
    } else {
        console.warn(`No existing videoSource record found for ${oneDriveId}`);
    }

    await new Promise((resolve, reject) => {
        tx.oncomplete = () => {
            console.log('IndexedDB update transaction completed');
            resolve();
        };
        tx.onerror = () => {
            console.error('IndexedDB update transaction error:', tx.error);
            reject(tx.error);
        };
    });
}

// saveVideoMeta (db.js) already enqueued the videoMeta half of `updates`.
// Enqueue only the videoSource-side fields this function is responsible for.
if (!opts.fromSync && typeof window.scrayEnqueueOp === "function") {
    const remaining = {};
    for (const [k, v] of Object.entries(updates)) {
        const isMeta = window.VIDEO_META_FIELDS && window.VIDEO_META_FIELDS.has(k);
        if (!isMeta) remaining[k] = v;
    }
    if (Object.keys(remaining).length) {
        // Native 13.52: file facts of a copy on this phone - its size, its
        // dimensions, the tags and path of the folder it sits in here - are
        // not the catalogue's to take. The catalogue's file facts come from
        // OneDrive. These used to be pushed anyway, addressed by the relative
        // path; for a file at the top of the folder that IS its filename, so
        // the server minted a catalogue row for a file that was never
        // uploaded, and the phone then saw it as catalogued and stopped
        // offering the upload. Your own data (score, notes, views) still goes
        // through saveVideoMeta above, which checks the catalogue first.
        const srcRow = await new Promise((res) => {
            openDB().then(db2 => {
                const r = db2.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(oneDriveId);
                r.onsuccess = () => res(r.result || null);
                r.onerror = () => res(null);
            }).catch(() => res(null));
        });
        if (!srcRow || isLocalVideo(srcRow)) {
            console.log(`[sync] ${Object.keys(remaining).join(", ")} for ${oneDriveId} kept on this phone, not pushed`);
        } else {
            const key = srcRow.videoKey || (srcRow.filename ? window.scrayVideoKey(srcRow.filename) : null);
            if (key) await window.scrayEnqueueOp(key, remaining);
        }
    }
}
}

/**
* Delete video from IndexedDB
*/
async function deleteVideoFromDB(oneDriveId, opts = {}) {
   const db = await openDB();

   // Read the row BEFORE deleting it — the outbox op needs the video_key and
   // there is nothing left to derive it from afterwards.
   const row = await new Promise((res) => {
     const r = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(oneDriveId);
     r.onsuccess = () => res(r.result || null);
     r.onerror   = () => res(null);
   });

   const tx = db.transaction(STORE_NAME, "readwrite");
   const store = tx.objectStore(STORE_NAME);
   store.delete(oneDriveId);
   await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
   try { window.scrayTrailForget?.(oneDriveId); } catch (e) { /* only MPFS's swipe down */ }   // native 15.287

   // localOnly = "forget this file here", not "this video is gone".
   if (opts.localOnly || opts.fromSync) return;

   // oneDriveId is a RELATIVE PATH for local files. Sending it as the op id
   // made api.php insert a new row keyed "subfolder/file.mp4" and tombstone
   // that instead — 199 junk rows, one per nested video.
   const key = row?.videoKey || (row?.filename ? window.scrayVideoKey(row.filename) : null);
   if (!key) {
       console.warn(`[sync] no video_key for ${oneDriveId} — delete not queued`);
       return;
   }

   // Soft-delete on the server. A hard delete would make the row look "new"
   // to any device that hasn't pulled yet, and it would come straight back.
   if (typeof window.scrayEnqueueOp === "function") {
       try {
           const outboxDb = await openDB();
           const otx = outboxDb.transaction("outbox", "readwrite");
           otx.objectStore("outbox").add({
               oneDriveId,
               op: { id: key, device: window.SCRAY_SYNC.DEVICE_ID, delete: true },
               at: new Date().toISOString()
           });
           await new Promise((res, rej) => { otx.oncomplete = res; otx.onerror = () => rej(otx.error); });
       } catch (err) {
           console.warn("[sync] could not queue delete:", err);
       }
   }
}

/**
* Update video in all in-memory arrays
*/
function updateVideoInMemory(oneDriveId, updates) {
   // Update in basket
   const basketIndex = window.basketVideos?.findIndex(v => v.oneDriveId === oneDriveId);
   if (basketIndex >= 0) {
       window.basketVideos[basketIndex] = { ...window.basketVideos[basketIndex], ...updates };
       window.saveBasket();
   }

   // Update in history
   const historyItems = window.historyVideos?.filter(v => v.oneDriveId === oneDriveId);
   if (historyItems) {
       historyItems.forEach(item => {
           Object.assign(item, updates);
       });
       window.saveHistory();
   }

   // Update in filtered videos global
   if (window.filteredVideosGlobal) {
       const filteredIndex = window.filteredVideosGlobal.findIndex(v => v.oneDriveId === oneDriveId);
       if (filteredIndex >= 0) {
           window.filteredVideosGlobal[filteredIndex] = { ...window.filteredVideosGlobal[filteredIndex], ...updates };
       }
   }
}

/**
* Remove video from all in-memory arrays EXCEPT history
*/
function removeVideoFromMemory(oneDriveId) {
   // Remove from basket
   if (window.basketVideos) {
       const beforeCount = window.basketVideos.length;
       window.basketVideos = window.basketVideos.filter(v => v.oneDriveId !== oneDriveId);
       const afterCount = window.basketVideos.length;
       if (beforeCount !== afterCount) {
           console.log(`Removed from basket (${beforeCount} → ${afterCount})`);
           window.saveBasket();
       }
   }

   // Remove from history too. A history entry for a file that is gone is
   // still tappable, and playing it hangs the WebView on a request for a
   // path that no longer resolves - which is the freeze this fixes.
   if (typeof window.removeFromHistoryByVideoId === "function") {
       const gone = window.removeFromHistoryByVideoId(oneDriveId);
       if (gone) console.log(`Removed ${gone} history entr${gone === 1 ? 'y' : 'ies'}`);
   }
   
   // Remove from filtered videos global (main list)
   if (window.filteredVideosGlobal) {
       const beforeCount = window.filteredVideosGlobal.length;
       window.filteredVideosGlobal = window.filteredVideosGlobal.filter(v => v.oneDriveId !== oneDriveId);
       const afterCount = window.filteredVideosGlobal.length;
       if (beforeCount !== afterCount) {
           console.log(`Removed from main list (${beforeCount} → ${afterCount})`);
       }
   }
   
   // Remove from pagination state if active
   if (window.paginationState && window.paginationState.allVideos) {
       const beforeCount = window.paginationState.allVideos.length;
       window.paginationState.allVideos = window.paginationState.allVideos.filter(v => v.oneDriveId !== oneDriveId);
       const afterCount = window.paginationState.allVideos.length;
       if (beforeCount !== afterCount) {
           console.log(`Removed from pagination state (${beforeCount} → ${afterCount})`);
       }
   }
}

/**
* Refresh all visible lists
*/
// Targeted alternatives to refreshAllLists() for the two cases that only
// change one row. The grid is the expensive list to redraw and the only one
// that loses the user's place - basket, history and the random panel are
// short and cheap, so those still go through their own renderers.
function patchScoreInLists(oneDriveId, score) {
    if (!oneDriveId) return;
    const rows = document.querySelectorAll(`li[data-video-id="${CSS.escape(oneDriveId)}"]`);
    rows.forEach(li => {
        // Main list column rows carry the score as a column plus a badge on
        // the open line - render.js knows that shape, so it paints them.
        if (li.classList.contains('lc-row')) {
            if (typeof window.scrayListRowSetScore === 'function') window.scrayListRowSetScore(li, score);
            return;
        }
        let badge = li.querySelector('.list-score-badge');
        if (score === undefined || score === null) {
            if (badge) badge.remove();
            return;
        }
        if (!badge) {
            // Unscored rows have no badge at all, so one has to be built and
            // dropped into the same slot the renderers use: straight after
            // the name/path span, ahead of the ⚠ and size/duration spans.
            badge = document.createElement('span');
            badge.className = 'list-score-badge';
            badge.style.marginLeft = '4px';
            badge.style.fontSize = '0.65rem';
            badge.style.color = '#ff9800';
            badge.style.fontWeight = 'bold';
            badge.style.display = 'inline';
            const nameSpan = li.querySelector('span');
            if (nameSpan && nameSpan.nextSibling) li.insertBefore(badge, nameSpan.nextSibling);
            else li.appendChild(badge);
        }
        // 0 is the project's "unscored" value and the renderers show it as
        // [0] rather than hiding the badge, so this matches that.
        badge.textContent = ` [${score}]`;
    });
}
window.patchScoreInLists = patchScoreInLists;

function removeRowFromLists(oneDriveId) {
    if (!oneDriveId) return;
    document.querySelectorAll(`li[data-video-id="${CSS.escape(oneDriveId)}"]`)
        .forEach(li => li.remove());
    // Leading "N. " is a bare text node at the front of the name span, so the
    // numbering goes stale as soon as a row is pulled out from under it.
    // The main grid renders into taggedVideosContainer, or panelTaggedList in
    // landscape-mobile - #playlist is a different list, so the renumber never
    // fired on the rows that needed it.
    ['taggedVideosContainer', 'panelTaggedList', 'playlist'].forEach(id => {
        const container = document.getElementById(id);
        if (!container) return;
        // Lines, not files: a folder group (render.js) is one line, and the
        // files inside it are numbered within the group.
        const renumber = (parent) => {
            let n = 0;
            parent.querySelectorAll(':scope > li[data-video-id], :scope > li.lc-group').forEach(li => {
                n++;
                const first = li.querySelector('span')?.firstChild;
                if (first && first.nodeType === 3) first.nodeValue = `${n}. `;
                const inner = li.classList.contains('lc-group') && li.querySelector('.lc-group-list');
                if (inner) renumber(inner);
            });
        };
        renumber(container);
    });
}
window.removeRowFromLists = removeRowFromLists;

function refreshAllLists() {
// Re-render basket
if (typeof window.renderBasket === 'function') {
   window.renderBasket();
}

// Re-render history
if (typeof window.renderHistory === 'function') {
   window.renderHistory();
}

// Re-render main lists
if (typeof window.filterDisplayedByFilename === 'function') {
   window.skipSearchScroll = true;
   window.skipPanelAutoOpen = true; // ✅ Prevent panel from auto-opening during refresh
   // Marks this as a refresh rather than a new filter/search, so
   // renderPaginatedListSetup redraws what's already on screen instead of
   // collapsing back to the first 25.
   window.scrayKeepListDepth = true;
   window.filterDisplayedByFilename();
}

// Re-render random panel if open
if (window.randomPanelOpen && typeof window.renderRandomPlaylistInPanel === 'function') {
    const randomList = document.getElementById('randomPlaylistPanelList');
    if (randomList && randomList.children.length > 0) {
        // Get current videos from panel (exclude total size header)
        const currentVideos = window.filteredVideosGlobal || [];
        window.renderRandomPlaylistInPanel(currentVideos);
    }
}

// ✅ Update "now playing" display if video is currently playing
if (window.currentPlayingVideo && typeof window.rebuildVideoInfoDisplay === 'function') {
    window.rebuildVideoInfoDisplay(window.currentPlayingVideo);
}
}

/**
* Show move file modal with path selection
*/
async function showMoveFileModal(videoOrList, opts = {}) {
// native 15.172: several files at once (the bulk bar's Move) - one destination for all, moved one
// after another. A single file works exactly as before.
const moveList = (Array.isArray(videoOrList) ? videoOrList : [videoOrList]).filter(Boolean);
if (!moveList.length) return;
const video = moveList[0];
const many = moveList.length > 1;
// Where they all are now, when that's one place (else nothing is marked current).
const sameHere = moveList.every(v => v.path === video.path && v.accountKey === video.accountKey);
const isCurrent = p => sameHere && p.path === video.path && p.accountKey === video.accountKey;
const fromText = sameHere
    ? (video.path ? (video.path.startsWith('*') ? video.path.substring(1) : video.path) : 'root')
    : `${new Set(moveList.map(v => (v.accountKey || '') + '|' + (v.path || ''))).size} different folders`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Get all unique paths from database - NOW INCLUDES ALL ACCOUNTS
const allVideos = await getAllVideos();
const pathMap = new Map(); // Map: path -> { path, accountName, accountKey }

allVideos.forEach(v => {
// ✅ Include paths from ALL accounts (removed account filter)
if (v.path && v.path !== 'yet-to-upload') {
// Split path into segments and add all parent paths
const segments = v.path.split('/').filter(Boolean);
let currentPath = '';
segments.forEach(segment => {
currentPath = currentPath ? `${currentPath}/${segment}` : segment;
// Store path with account info
if (!pathMap.has(currentPath)) {
    pathMap.set(currentPath, {
        path: currentPath,
        accountName: v.accountName,
        accountKey: v.accountKey
    });
}
});
}
});

// Convert to array and sort - current location at top
const allPaths = Array.from(pathMap.values()).sort((a, b) => {
// ✅ Current location always at top
const aIsCurrent = isCurrent(a);
const bIsCurrent = isCurrent(b);

if (aIsCurrent) return -1; // a is current, move to top
if (bIsCurrent) return 1;  // b is current, move to top

// Sort others by account first, then path
if (a.accountName !== b.accountName) {
    return a.accountName.localeCompare(b.accountName);
}
return a.path.localeCompare(b.path);
});

if (allPaths.length === 0) {
alert('No destination folders found in database');
return;
}

const modal = document.createElement('div');
modal.className = 'basket-json-modal';
modal.innerHTML = `
<div class="basket-json-modal-content basket-json-modal-wide">
<h3>${many ? `Move ${moveList.length} files` : 'Move File'}</h3>
<p style="font-size: 0.85rem; color: #666; margin-bottom: 12px; word-break: break-word;">
    <strong>${many ? `${esc(video.filename)} and ${moveList.length - 1} more` : video.filename}</strong><br>
    ${many ? 'Now in' : 'Current location'}: ${esc(fromText)}
</p>

<!-- ✅ Progress bar (hidden by default) -->
<div id="moveProgressContainer" style="display: none; margin-bottom: 12px; padding: 12px; background: #e3f2fd; border-radius: 4px;">
    <div style="font-size: 0.85rem; margin-bottom: 8px; font-weight: bold;" id="moveProgressText">Processing...</div>
    <div style="width: 100%; background: #ddd; height: 20px; border-radius: 10px; overflow: hidden;">
        <div id="moveProgressBar" style="width: 0%; height: 100%; background: #007bff; transition: width 0.3s ease;"></div>
    </div>
    <div style="font-size: 0.75rem; color: #666; margin-top: 4px;" id="moveProgressDetails"></div>
</div>

<input type="text" id="movePathSearch" placeholder="Search folders..."
           style="width: 100%; padding: 8px; border: 2px solid #ddd; border-radius: 4px; margin-bottom: 8px; box-sizing: border-box;">
    
    <input type="text" id="newFolderName" placeholder="(Optional) Create new folder at selected path..." 
           style="width: 100%; padding: 8px; border: 2px solid #ddd; border-radius: 4px; margin-bottom: 12px; box-sizing: border-box;">
    
    <div id="movePathList" style="max-height: 400px; overflow-y: auto; border: 1px solid #ddd; border-radius: 4px; margin-bottom: 16px;">
        <!-- Populated by renderPaths() -->
    </div>
    
    <div class="basket-json-modal-buttons" style="display: flex; gap: 10px; flex-wrap: wrap;">
        <button id="confirmMoveBtn" class="modal-btn modal-btn-primary" style="flex: 1; min-width: 120px;" disabled>Move</button>
        <button id="goToFolderBtn" class="modal-btn modal-btn-secondary" style="flex: 1; min-width: 120px; display:none;" disabled>Go to Folder</button>
        <button id="deleteSelectedFolderBtn" class="modal-btn modal-btn-danger" style="flex: 1; min-width: 120px; display:none;" disabled>Delete Folder</button>
    </div>
    <button id="cancelMoveBtn" class="modal-btn modal-btn-cancel" style="width: 100%; margin-top: 10px;">Cancel</button>
</div>
`;
document.body.appendChild(modal);

const pathListContainer = document.getElementById('movePathList');
const searchInput = document.getElementById('movePathSearch');
const newFolderInput = document.getElementById('newFolderName');
const confirmBtn = document.getElementById('confirmMoveBtn');
const goToFolderBtn = document.getElementById('goToFolderBtn');
const deleteFolderBtn = document.getElementById('deleteSelectedFolderBtn');
let selectedPath = null;

// Render paths function
function renderPaths(paths) {
pathListContainer.innerHTML = '';

if (paths.length === 0) {
pathListContainer.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">No matching folders found</div>';
return;
}

paths.forEach(pathInfo => {
const pathItem = document.createElement('div');
pathItem.className = 'move-path-item';
const displayPath = pathInfo.path.startsWith('*') ? pathInfo.path.substring(1) : pathInfo.path;

// ✅ Show account name before path
const accountSpan = document.createElement('span');
accountSpan.textContent = `[${pathInfo.accountName}] `;
accountSpan.style.color = '#666';
accountSpan.style.fontSize = '0.7rem';
accountSpan.style.fontWeight = 'bold';
pathItem.appendChild(accountSpan);

const pathSpan = document.createElement('span');
pathSpan.textContent = displayPath;
pathItem.appendChild(pathSpan);

pathItem.dataset.path = pathInfo.path;
pathItem.dataset.accountKey = pathInfo.accountKey;
pathItem.dataset.accountName = pathInfo.accountName;

// Highlight if this is the current path AND account
if (isCurrent(pathInfo)) {
    pathItem.style.background = '#e8f5e9';
    pathItem.style.color = '#2e7d32';
    const currentLabel = document.createElement('span');
    currentLabel.textContent = ' (current)';
    currentLabel.style.fontSize = '0.75rem';
    currentLabel.style.fontStyle = 'italic';
    pathItem.appendChild(currentLabel);
}
    
    pathItem.addEventListener('click', () => {
    // Deselect all
    pathListContainer.querySelectorAll('.move-path-item').forEach(item => {
        item.classList.remove('move-path-selected');
    });
    
    // Select clicked item
    pathItem.classList.add('move-path-selected');
    selectedPath = pathInfo; // ✅ Store full path info (includes accountKey)
    confirmBtn.disabled = false;
        
        // ✅ Show all folder action buttons - not for a folder on the Storage
        // Box (native 15.21): the box has no web page for a folder, and the
        // device key can't delete folders there (api.php's folder_delete is
        // console-only). Picker's Move dialog can delete an empty one.
        const hzFolder = typeof window.scrayIsHetznerVideo === 'function'
            && window.scrayIsHetznerVideo({ accountKey: pathInfo && pathInfo.accountKey });
        // Not for a bulk move (native 15.172): the dialog is about the files, one choice for all.
        goToFolderBtn.style.display = (hzFolder || many) ? 'none' : 'block';
        goToFolderBtn.disabled = false;
        deleteFolderBtn.style.display = (hzFolder || many) ? 'none' : 'block';
        deleteFolderBtn.disabled = false;
    });
    
    pathListContainer.appendChild(pathItem);
});
}

// Initial render
renderPaths(allPaths);

// Search functionality
searchInput.addEventListener('input', () => {
const searchTerm = searchInput.value.toLowerCase().trim();
if (searchTerm === '') {
renderPaths(allPaths);
} else {
const filtered = allPaths.filter(pathInfo => 
    pathInfo.path.toLowerCase().includes(searchTerm) ||
    pathInfo.accountName.toLowerCase().includes(searchTerm)
);
renderPaths(filtered);
}
});

// Focus search input
setTimeout(() => searchInput.focus(), 100);

// Cancel button
document.getElementById('cancelMoveBtn').addEventListener('click', () => {
modal.remove();
});

// ESC key to cancel
const moveEscHandler = (e) => {
if (e.key === 'Escape') {
    modal.remove();
    document.removeEventListener('keydown', moveEscHandler);
}
};
window.scrayEscapeWhileOpen(modal, moveEscHandler); // not left behind on close (13.182)

// Go to Folder button
goToFolderBtn.addEventListener('click', async () => {
if (!selectedPath) {
    alert('Please select a folder');
    return;
}

goToFolderBtn.disabled = true;
goToFolderBtn.textContent = 'Opening...';

try {
    const folderUrl = await getFolderWebUrl(video, selectedPath);
    
    if (folderUrl) {
        // ✅ Use anchor element click - works reliably on mobile
        const link = document.createElement('a');
        link.href = folderUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        // Show success briefly
        goToFolderBtn.textContent = '✅ Opened';
        goToFolderBtn.style.background = '#28a745';
        
        setTimeout(() => {
            goToFolderBtn.textContent = 'Go to Folder';
            goToFolderBtn.style.background = '';
            goToFolderBtn.disabled = false;
        }, 2000);
    } else {
        throw new Error('Could not get folder URL');
    }
    
} catch (err) {
    console.error('Go to folder failed:', err);
    alert(`Failed to open folder: ${err.message}`);
    goToFolderBtn.textContent = 'Go to Folder';
    goToFolderBtn.style.background = '';
    goToFolderBtn.disabled = false;
}
});

// ✅ Delete folder button
deleteFolderBtn.addEventListener('click', async () => {
if (!selectedPath) {
    alert('Please select a folder to delete');
    return;
}

// Confirmation with folder name
const displayPath = selectedPath.startsWith('*') ? selectedPath.substring(1) : selectedPath;
if (!confirm(`Delete folder "${displayPath}" and ALL its contents?\n\nThis will move the folder to OneDrive Recycle Bin.`)) {
    return;
}

deleteFolderBtn.disabled = true;
deleteFolderBtn.textContent = 'Deleting...';

try {
    await deleteFolder(video, selectedPath);
    
    // Show success
    deleteFolderBtn.textContent = '✅ Deleted';
    deleteFolderBtn.style.background = '#28a745';
    
    setTimeout(() => {
        modal.remove();
    }, 1500);
    
} catch (err) {
    console.error('Delete folder failed:', err);
    alert(`Delete failed: ${err.message}`);
    deleteFolderBtn.disabled = false;
    deleteFolderBtn.textContent = 'Delete Folder';
}
});

// Confirm move button
confirmBtn.addEventListener('click', async () => {
if (!selectedPath) {
alert('Please select a destination folder');
return;
}

// ✅ Check if new folder name provided
const newFolderName = newFolderInput.value.trim();

// native 15.172: several files - each moved in turn, the rest carry on past one that fails.
if (many) {
    await runBulkMove(newFolderName);
    return;
}

// ✅ Check if same location AND account
if (selectedPath.path === video.path && 
selectedPath.accountKey === video.accountKey && 
!newFolderName) {
alert('File is already in this location');
return;
}

// ✅ Disable all interactive elements during operation
confirmBtn.disabled = true;
goToFolderBtn.disabled = true;
deleteFolderBtn.disabled = true;
searchInput.disabled = true;
newFolderInput.disabled = true;
pathListContainer.style.pointerEvents = 'none';
confirmBtn.textContent = 'Processing...';

try {
// ✅ Detect cross-account move
const hzSrc = typeof window.scrayIsHetznerVideo === 'function' && window.scrayIsHetznerVideo(video);
const hzDest = typeof window.scrayIsHetznerVideo === 'function' && window.scrayIsHetznerVideo({ accountKey: selectedPath.accountKey });
if ((hzSrc || hzDest) && hzSrc !== hzDest) {
    // native 15.11: a Hetzner file moves within the box only; D saves a copy to the phone.
    throw new Error(hzSrc ? 'A Hetzner file can only move to another Hetzner folder - use D to save a copy to this phone'
                          : 'A phone file can\'t be moved onto Hetzner from here');
}
if (selectedPath.accountKey !== video.accountKey) {
    confirmBtn.textContent = 'Moving between accounts...';
    await moveFileBetweenAccounts(video, selectedPath, newFolderName);
} else {
    await moveFile(video, selectedPath.path, newFolderName);
}

// Show success
confirmBtn.textContent = '✅ Success';
confirmBtn.style.background = '#28a745';

setTimeout(() => {
    modal.remove();
}, 1500);

} catch (err) {
console.error('Move failed:', err);

// ✅ Hide progress UI on error
const progressContainer = document.getElementById('moveProgressContainer');
if (progressContainer) progressContainer.style.display = 'none';

alert(`Move failed: ${err.message}`);

// Re-enable controls
confirmBtn.disabled = false;
goToFolderBtn.disabled = false;
deleteFolderBtn.disabled = false;
searchInput.disabled = false;
newFolderInput.disabled = false;
pathListContainer.style.pointerEvents = 'auto';
confirmBtn.textContent = 'Move';
}
});
// Close on background click
modal.addEventListener('click', (e) => {
if (e.target === modal) modal.remove();
});

/**
 * native 15.172: the bulk move. One file after another to the chosen folder, with the same rules as a single
 * move (a box file only to another box folder, a phone file not onto the box, between OneDrive accounts by
 * copy). A new folder is made by the first file that goes; the rest go straight into it. Files already
 * there are skipped; one that fails is reported and the rest carry on.
 */
async function runBulkMove(newFolderName) {
    const isHz = v => typeof window.scrayIsHetznerVideo === 'function' && window.scrayIsHetznerVideo(v);
    const progressContainer = document.getElementById('moveProgressContainer');
    const progressBar = document.getElementById('moveProgressBar');
    const progressText = document.getElementById('moveProgressText');
    const progressDetails = document.getElementById('moveProgressDetails');
    confirmBtn.disabled = true;
    searchInput.disabled = true;
    newFolderInput.disabled = true;
    pathListContainer.style.pointerEvents = 'none';
    // Cancel becomes Stop: a fresh copy of the button, so its old close-the-dialog listener is gone.
    const oldCancel = document.getElementById('cancelMoveBtn');
    const cancelBtn = oldCancel ? oldCancel.cloneNode(true) : null;
    if (oldCancel && cancelBtn) oldCancel.replaceWith(cancelBtn);
    let stop = false;
    if (cancelBtn) { cancelBtn.textContent = 'Stop after this file'; cancelBtn.onclick = () => { stop = true; cancelBtn.textContent = 'Stopping…'; cancelBtn.disabled = true; }; }
    if (progressContainer) progressContainer.style.display = 'block';
    let dest = { ...selectedPath }, folder = newFolderName || null;
    let moved = 0, skipped = 0;
    const fails = [];
    for (let i = 0; i < moveList.length && !stop; i++) {
        const v = moveList[i];
        confirmBtn.textContent = `Moving ${i + 1} of ${moveList.length}…`;
        if (progressBar) progressBar.style.width = `${Math.round(i / moveList.length * 100)}%`;
        if (progressText) progressText.textContent = `Moving ${i + 1} of ${moveList.length}`;
        if (progressDetails) progressDetails.textContent = v.filename || '';
        if (dest.path === v.path && dest.accountKey === v.accountKey && !folder) { skipped++; continue; }
        if (v.path === 'yet-to-upload' || (Array.isArray(v.tags) && v.tags.includes('yet-to-upload'))) {
            fails.push(`${v.filename}: not uploaded yet`); continue;
        }
        const hzSrc = isHz(v), hzDest = isHz({ accountKey: dest.accountKey });
        if ((hzSrc || hzDest) && hzSrc !== hzDest) {
            fails.push(`${v.filename}: ${hzSrc ? 'a Hetzner file can only move to another Hetzner folder' : 'a phone / OneDrive file can\'t be moved onto Hetzner from here'}`);
            continue;
        }
        try {
            if (dest.accountKey !== v.accountKey) await moveFileBetweenAccounts(v, { ...dest }, folder);
            else await moveFile(v, dest.path, folder);
            moved++;
            // The new folder exists now: the rest go straight into it.
            if (folder) { dest = { ...dest, path: dest.path ? `${dest.path}/${folder}` : folder }; folder = null; }
        } catch (err) {
            console.error('[bulk move]', v.filename, err);
            fails.push(`${v.filename}: ${err.message}`);
        }
    }
    if (progressBar) progressBar.style.width = '100%';
    const left = moveList.length - moved - skipped - fails.length;
    const summary = `Moved ${moved}` + (skipped ? ` · ${skipped} already there` : '') + (fails.length ? ` · ${fails.length} failed` : '') + (left > 0 ? ` · ${left} not tried (stopped)` : '');
    if (progressText) progressText.textContent = summary;
    if (progressDetails) progressDetails.textContent = '';
    confirmBtn.textContent = fails.length ? `⚠️ ${summary}` : `✅ ${summary}`;
    confirmBtn.style.background = fails.length ? '#c0392b' : '#28a745';
    if (typeof refreshAllLists === 'function') refreshAllLists();
    if (typeof opts.onDone === 'function') { try { opts.onDone({ moved, skipped, failed: fails.length }); } catch (e) {} }
    if (fails.length) {
        alert(`${summary}\n\n` + fails.slice(0, 12).join('\n') + (fails.length > 12 ? `\n…and ${fails.length - 12} more` : ''));
        if (cancelBtn) { cancelBtn.textContent = 'Close'; cancelBtn.disabled = false; cancelBtn.onclick = () => modal.remove(); }
    } else {
        setTimeout(() => modal.remove(), 1500);
    }
}
}

/**
* Move a file to a different folder in OneDrive via Graph API
* ✅ Optionally create a new folder at the destination
*/
async function moveFile(video, destinationPath, newFolderName = null) {
// A row that streams from Hetzner (native 15.11): moved on the box by the
// server. A new folder is made inside the chosen one, as for OneDrive.
if (typeof window.scrayIsHetznerVideo === "function" && window.scrayIsHetznerVideo(video) &&
    !isLocalVideo(video) && typeof window.scrayHetznerMoveRow === "function") {
  const base = String(destinationPath || "").replace(/^\*/, "").replace(/^\/+|\/+$/g, "");
  const extra = String(newFolderName || "").trim().replace(/^\/+|\/+$/g, "");
  return window.scrayHetznerMoveRow(video, [base, extra].filter(Boolean).join("/"));
}
// Get account info and refresh token
const [accountIdStored] = (video.accountKey || "").split("::");
let accountInfo = accountsData.find(acc => acc.accountId === accountIdStored);

if (!accountInfo) {
  throw new Error(`Account not found for file: ${video.filename}`);
}

try {
  accountInfo.token = await refreshTokenForAccount(accountIdStored);
} catch (err) {
  throw new Error(`Authentication failed: ${err.message}`);
}

// Ensure we have the necessary IDs
if (!video.driveId || !video.oneDriveId) {
  throw new Error('Missing OneDrive IDs - cannot move file');
}

// Get the destination folder ID
let destinationFolderId;
try {
  const cleanPath = destinationPath.replace(/^\*/, '');
  const segments = cleanPath.split('/').filter(Boolean);
  
  console.log(`Traversing path segments to find folder:`, segments);
  
  // Start from root
  let currentFolderId = 'root';
  
  // Traverse each segment to find the folder
  for (const segment of segments) {
      const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${currentFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'`;
      const childrenData = await fetchJSONWithRetry(childrenUrl, accountInfo.token);
      
      if (!childrenData.value || childrenData.value.length === 0) {
          throw new Error(`Folder not found: ${segment}`);
      }
      
      const folder = childrenData.value.find(item => item.folder);
      if (!folder) {
          throw new Error(`'${segment}' is not a folder`);
      }
      
      currentFolderId = folder.id;
      console.log(`Found folder '${segment}' with ID: ${currentFolderId}`);
  }
  
  destinationFolderId = currentFolderId;
  
} catch (err) {
  console.error('Destination folder resolution error:', err);
  throw new Error(`Could not find destination folder: ${err.message}`);
}

// Create new folder if name provided (or use existing if it already exists)
if (newFolderName) {
console.log(`Creating new folder "${newFolderName}" at destination`);

const createFolderUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${destinationFolderId}/children`;
const createResponse = await fetch(createFolderUrl, {
    method: 'POST',
    headers: {
        'Authorization': `Bearer ${accountInfo.token}`,
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        name: newFolderName,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'fail' // Fail if folder already exists
    })
});

if (!createResponse.ok) {
    const error = await createResponse.json().catch(() => ({}));
    
    // Check if folder already exists
    if (error.error?.code === 'nameAlreadyExists') {
        console.log(`Folder "${newFolderName}" already exists - using existing folder`);
        
        // Search for the existing folder
        const searchUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${destinationFolderId}/children?$filter=name eq '${newFolderName.replace(/'/g, "''")}'&$select=id,name,folder`;
        const searchData = await fetchJSONWithRetry(searchUrl, accountInfo.token);
        
        if (!searchData.value || searchData.value.length === 0) {
            throw new Error(`Folder "${newFolderName}" exists but could not be found`);
        }
        
        const existingFolder = searchData.value.find(item => item.folder);
        if (!existingFolder) {
            throw new Error(`"${newFolderName}" exists but is not a folder`);
        }
        
        destinationFolderId = existingFolder.id;
        console.log(`Using existing folder with ID: ${destinationFolderId}`);
        
    } else {
        // Other error - re-throw
        throw new Error(error.error?.message || `Failed to create folder: HTTP ${createResponse.status}`);
    }
} else {
    // Successfully created new folder
    const newFolder = await createResponse.json();
    destinationFolderId = newFolder.id;
    console.log(`Created new folder with ID: ${destinationFolderId}`);
}

// Update destination path to include new folder
destinationPath = destinationPath ? `${destinationPath}/${newFolderName}` : newFolderName;
}

// ✅ Check for duplicate filename in destination folder
try {
  const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${destinationFolderId}/children?$filter=name eq '${video.filename.replace(/'/g, "''")}'&$select=id,name`;
  const existingFiles = await fetchJSONWithRetry(childrenUrl, accountInfo.token);
  
  if (existingFiles.value && existingFiles.value.length > 0) {
      // File with same name already exists
      const confirmed = confirm(
          `A file named "${video.filename}" already exists in the destination folder.\n\n` +
          `Choose OK to rename the moved file (OneDrive will add a number), or Cancel to abort.`
      );
      
      if (!confirmed) {
          throw new Error('Move cancelled - duplicate filename exists');
      }
      
      console.log('User confirmed move with duplicate - OneDrive will auto-rename');
  }
} catch (checkErr) {
  // If check fails, continue anyway (better to attempt move than block)
  console.warn('Could not check for duplicates:', checkErr);
}

// Call Graph API to move file
const url = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
const response = await fetch(url, {
method: 'PATCH',
headers: {
    'Authorization': `Bearer ${accountInfo.token}`,
    'Content-Type': 'application/json'
},
body: JSON.stringify({ 
    parentReference: { id: destinationFolderId },
    '@microsoft.graph.conflictBehavior': 'rename' // ✅ Auto-rename if duplicate exists
})
});

if (!response.ok) {
const error = await response.json().catch(() => ({}));

// ✅ Provide user-friendly error for common issues
if (error.error?.code === 'nameAlreadyExists') {
    throw new Error('A file with this name already exists in the destination folder');
}

throw new Error(error.error?.message || `HTTP ${response.status}`);
}

const updated = await response.json();
console.log('File moved successfully:', updated);

// Update path in IndexedDB
try {
  await updateVideoInDB(video.oneDriveId, { path: destinationPath });
  console.log('IndexedDB updated successfully with new path');
} catch (dbErr) {
  console.warn('IndexedDB update failed, but OneDrive move succeeded:', dbErr);
}

console.log(`Moved ${video.filename} to ${destinationPath}`);

// ✅ Auto-refresh file metadata after move
try {
// Update video object's path first so refresh can use it
video.path = destinationPath;

const refreshedVideo = await refreshSingleVideoComprehensive(video);

// ✅ Update the original video object reference with ALL refreshed data
Object.assign(video, refreshedVideo);

// Update in basket if present
const basketIndex = window.basketVideos?.findIndex(v => v.oneDriveId === video.oneDriveId);
if (basketIndex >= 0) {
    window.basketVideos[basketIndex] = refreshedVideo;
    window.saveBasket();
    window.renderBasket();
}

// Update in history if present
const historyItems = window.historyVideos?.filter(v => v.oneDriveId === video.oneDriveId);
if (historyItems) {
  historyItems.forEach(item => {
      Object.assign(item, refreshedVideo);
  });
  window.saveHistory();
  window.renderHistory();
}

// CRITICAL: Update window.currentPlayingVideo FIRST, before any rendering
if (window.currentPlayingVideo && window.currentPlayingVideo.oneDriveId === video.oneDriveId) {
// Direct assignment (not spread) to maintain reference
Object.assign(window.currentPlayingVideo, refreshedVideo);
console.log('Updated currentPlayingVideo with new path:', refreshedVideo.path);
}

// Update in-memory arrays with refreshed data
updateVideoInMemory(video.oneDriveId, refreshedVideo);

// Refresh tag dropdowns (new path may have new tags)
if (typeof populateTagDropdowns === 'function') {
await populateTagDropdowns();
}

// Re-render all lists - this will call rebuildVideoInfoDisplay internally
refreshAllLists();

console.log(`Refreshed metadata after move: ${refreshedVideo.path}`);

} catch (refreshErr) {
console.warn('Refresh after move failed:', refreshErr);
// Fallback: at least update the path manually
updateVideoInMemory(video.oneDriveId, { path: destinationPath });
refreshAllLists();
}

// Show success confirmation tooltip
if (typeof showScoreConfirmation === 'function') {
const displayPath = destinationPath.startsWith('*') ? destinationPath.substring(1) : destinationPath;
showScoreConfirmation(`✅ Moved to:<br><span style="font-size: 0.5em; opacity: 0.9;">${displayPath}</span>`);
}
}

/**
* Move file between different OneDrive accounts via download + upload
* @param {object} video - Source video object
* @param {object} destinationPathInfo - { path, accountName, accountKey }
* @param {string} newFolderName - Optional new folder to create at destination
*/
async function moveFileBetweenAccounts(video, destinationPathInfo, newFolderName = null) {
console.log(`Moving file between accounts: ${video.accountName} → ${destinationPathInfo.accountName}`);

// Get progress UI elements
const progressContainer = document.getElementById('moveProgressContainer');
const progressBar = document.getElementById('moveProgressBar');
const progressText = document.getElementById('moveProgressText');
const progressDetails = document.getElementById('moveProgressDetails');

// Show progress UI
if (progressContainer) progressContainer.style.display = 'block';

// Helper to update progress
const updateProgress = (percent, text, details = '') => {
if (progressBar) progressBar.style.width = `${percent}%`;
if (progressText) progressText.textContent = text;
if (progressDetails) progressDetails.textContent = details;
};

// ✅ Declare destAccountId at function scope so it's accessible for auto-refresh
let destAccountId;

try {
updateProgress(5, 'Authenticating accounts...', 'Refreshing tokens');

// Get source account info
const [sourceAccountId] = (video.accountKey || "").split("::");
let sourceAccountInfo = accountsData.find(acc => acc.accountId === sourceAccountId);

if (!sourceAccountInfo) {
    throw new Error(`Source account not found for file: ${video.filename}`);
}

// Get destination account info (assign to outer scope variable)
[destAccountId] = (destinationPathInfo.accountKey || "").split("::");
let destAccountInfo = accountsData.find(acc => acc.accountId === destAccountId);

if (!destAccountInfo) {
    throw new Error(`Destination account not found: ${destinationPathInfo.accountName}`);
}

// Refresh tokens for both accounts
try {
    sourceAccountInfo.token = await refreshTokenForAccount(sourceAccountId);
    destAccountInfo.token = await refreshTokenForAccount(destAccountId);
} catch (err) {
    throw new Error(`Authentication failed: ${err.message}`);
}

updateProgress(10, 'Authentication complete', 'Verifying file access');

// Ensure we have necessary IDs
if (!video.driveId || !video.oneDriveId) {
    throw new Error('Missing OneDrive IDs - cannot move file');
}

updateProgress(15, 'Resolving destination folder...', destinationPathInfo.path);

// Resolve destination folder ID in destination account
let destinationFolderId;
try {
    const cleanPath = destinationPathInfo.path.replace(/^\*/, '');
    const segments = cleanPath.split('/').filter(Boolean);
    
    console.log(`Traversing destination path in ${destinationPathInfo.accountName}:`, segments);
    
    // Start from root of DESTINATION drive
    let currentFolderId = 'root';
    
    // Traverse each segment to find the folder
    for (const segment of segments) {
        const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${destAccountInfo.driveId}/items/${currentFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'`;
        const childrenData = await fetchJSONWithRetry(childrenUrl, destAccountInfo.token);
        
        if (!childrenData.value || childrenData.value.length === 0) {
            throw new Error(`Folder not found: ${segment}`);
        }
        
        const folder = childrenData.value.find(item => item.folder);
        if (!folder) {
            throw new Error(`'${segment}' is not a folder`);
        }
        
        currentFolderId = folder.id;
    }
    
    destinationFolderId = currentFolderId;
    
} catch (err) {
    console.error('Destination folder resolution error:', err);
    throw new Error(`Could not find destination folder: ${err.message}`);
}

updateProgress(20, 'Destination folder resolved', `ID: ${destinationFolderId}`);

// ✅ Create new folder if name provided
if (newFolderName) {
    updateProgress(25, 'Creating new folder...', newFolderName);
    
    const createFolderUrl = `https://graph.microsoft.com/v1.0/drives/${destAccountInfo.driveId}/items/${destinationFolderId}/children`;
    const createResponse = await fetch(createFolderUrl, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${destAccountInfo.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            name: newFolderName,
            folder: {},
            '@microsoft.graph.conflictBehavior': 'fail'
        })
    });
    
    if (!createResponse.ok) {
        const error = await createResponse.json().catch(() => ({}));
        throw new Error(error.error?.message || `Failed to create folder: HTTP ${createResponse.status}`);
    }
    
    const newFolder = await createResponse.json();
    destinationFolderId = newFolder.id;
    destinationPathInfo.path = destinationPathInfo.path ? `${destinationPathInfo.path}/${newFolderName}` : newFolderName;
    
    console.log(`Created new folder with ID: ${destinationFolderId}`);
    updateProgress(30, 'New folder created', newFolderName);
} else {
    updateProgress(30, 'Using existing folder', '');
}

// ✅ STEP 1: Download file from source account
updateProgress(35, 'Downloading from source account...', formatFileSize(video.sizeBytes || 0));

// Get download URL (refresh if needed)
let downloadUrl = video.downloadUrl;
if (!downloadUrl) {
    const sourceUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
    const sourceData = await fetchJSONWithRetry(sourceUrl, sourceAccountInfo.token);
    downloadUrl = sourceData['@microsoft.graph.downloadUrl'];
}

if (!downloadUrl) {
    throw new Error('Could not get download URL for source file');
}

// Download file content with progress
const downloadResponse = await fetch(downloadUrl);

if (!downloadResponse.ok) {
    throw new Error(`Download failed: HTTP ${downloadResponse.status}`);
}

const totalBytes = parseInt(downloadResponse.headers.get('content-length') || video.sizeBytes || 0);
const reader = downloadResponse.body.getReader();
const chunks = [];
let downloadedBytes = 0;

while (true) {
    const { done, value } = await reader.read();
    
    if (done) break;
    
    chunks.push(value);
    downloadedBytes += value.length;
    
    // Update progress (35% to 65% for download)
    const downloadPercent = totalBytes > 0 ? (downloadedBytes / totalBytes) * 100 : 0;
    const overallPercent = 35 + (downloadPercent * 0.3); // Maps 0-100% to 35-65%
    updateProgress(
        overallPercent, 
        'Downloading from source account...',
        `${formatFileSize(downloadedBytes)} / ${formatFileSize(totalBytes)} (${downloadPercent.toFixed(0)}%)`
    );
}

// Combine chunks into blob
const fileBlob = new Blob(chunks);
console.log(`✅ Downloaded ${formatFileSize(fileBlob.size)}`);

updateProgress(70, 'Preparing upload to destination...', '');

// ✅ STEP 2: Upload to destination account
updateProgress(75, 'Uploading to destination account...', destinationPathInfo.accountName);

// Create upload session for large files (>4MB) or direct upload for small files
const fileSize = fileBlob.size;
const useLargeFileUpload = fileSize > 4 * 1024 * 1024; // 4MB threshold

let newItemId;

if (useLargeFileUpload) {
    // Large file upload - use upload session
    console.log('Using large file upload session');
    
    // Create upload session
    const sessionUrl = `https://graph.microsoft.com/v1.0/drives/${destAccountInfo.driveId}/items/${destinationFolderId}:/${video.filename}:/createUploadSession`;
    const sessionResponse = await fetch(sessionUrl, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${destAccountInfo.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            item: {
                '@microsoft.graph.conflictBehavior': 'rename'
            }
        })
    });

    if (!sessionResponse.ok) {
        const error = await sessionResponse.json().catch(() => ({}));
        throw new Error(error.error?.message || `Failed to create upload session: HTTP ${sessionResponse.status}`);
    }

    const session = await sessionResponse.json();
    const uploadUrl = session.uploadUrl;

    // Upload in chunks (adaptive size based on file size)
// Small files: 10MB chunks (more granular progress)
// Large files: 40-60MB chunks (less overhead, faster)
let chunkSize;
if (fileSize < 100 * 1024 * 1024) { // <100MB
    chunkSize = 10 * 1024 * 1024; // 10MB chunks
} else if (fileSize < 500 * 1024 * 1024) { // <500MB
    chunkSize = 40 * 1024 * 1024; // 20MB chunks
} else if (fileSize < 2 * 1024 * 1024 * 1024) { // <2GB
    chunkSize = 60 * 1024 * 1024; // 40MB chunks
} else {
    chunkSize = 60 * 1024 * 1024; // 60MB chunks for huge files
}
console.log(`Using ${chunkSize / (1024 * 1024)}MB chunks for ${formatFileSize(fileSize)} file`);
    let uploadedBytes = 0;

    for (let start = 0; start < fileSize; start += chunkSize) {
        const end = Math.min(start + chunkSize, fileSize);
        const chunk = fileBlob.slice(start, end);

        const uploadResponse = await fetch(uploadUrl, {
            method: 'PUT',
            headers: {
                'Content-Length': chunk.size,
                'Content-Range': `bytes ${start}-${end - 1}/${fileSize}`
            },
            body: chunk
        });

        if (!uploadResponse.ok && uploadResponse.status !== 201 && uploadResponse.status !== 202) {
            throw new Error(`Upload chunk failed: HTTP ${uploadResponse.status}`);
        }

        uploadedBytes = end;

        // Update progress (75% to 95% for upload)
        const uploadPercent = (uploadedBytes / fileSize) * 100;
        const overallPercent = 75 + (uploadPercent * 0.2); // Maps 0-100% to 75-95%
        updateProgress(
            overallPercent,
            'Uploading to destination account...',
            `${formatFileSize(uploadedBytes)} / ${formatFileSize(fileSize)} (${uploadPercent.toFixed(0)}%)`
        );

        // Final chunk returns the item
        if (uploadedBytes === fileSize) {
            const result = await uploadResponse.json();
            newItemId = result.id;
        }
    }

} else {
 // Small file - use upload session for conflict handling
 console.log('Using upload session for small file (enables conflict handling)');
 
 // Create upload session with conflict behavior
 const sessionUrl = `https://graph.microsoft.com/v1.0/drives/${destAccountInfo.driveId}/items/${destinationFolderId}:/${video.filename}:/createUploadSession`;
 
 const sessionBody = {
     item: {}
 };
 sessionBody.item['@microsoft.graph.conflictBehavior'] = 'rename';
 
 const sessionResponse = await fetch(sessionUrl, {
     method: 'POST',
     headers: {
         'Authorization': `Bearer ${destAccountInfo.token}`,
         'Content-Type': 'application/json'
     },
     body: JSON.stringify(sessionBody)
 });

 if (!sessionResponse.ok) {
     const error = await sessionResponse.json().catch(() => ({}));
     throw new Error(error.error?.message || `Failed to create upload session: HTTP ${sessionResponse.status}`);
 }

 const session = await sessionResponse.json();
 const uploadUrl = session.uploadUrl;

 // Upload in single chunk
 const uploadResponse = await fetch(uploadUrl, {
     method: 'PUT',
     headers: {
         'Content-Length': String(fileBlob.size),
         'Content-Range': `bytes 0-${fileBlob.size - 1}/${fileBlob.size}`
     },
     body: fileBlob
 });

 if (!uploadResponse.ok) {
     const error = await uploadResponse.json().catch(() => ({}));
     throw new Error(error.error?.message || `Upload failed: HTTP ${uploadResponse.status}`);
 }

 const result = await uploadResponse.json();
 newItemId = result.id;
 
 updateProgress(95, 'Upload complete', formatFileSize(fileSize));
}

console.log(`✅ File uploaded successfully with ID: ${newItemId}`);

updateProgress(96, 'Deleting original file...', video.accountName);

// ✅ STEP 3: Delete original file from source account
const deleteUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${video.oneDriveId}`;
const deleteResponse = await fetch(deleteUrl, {
    method: 'DELETE',
    headers: {
        'Authorization': `Bearer ${sourceAccountInfo.token}`
    }
});

if (!deleteResponse.ok && deleteResponse.status !== 204) {
    const error = await deleteResponse.json().catch(() => ({}));
    console.error('Failed to delete original file:', error.error?.message || `HTTP ${deleteResponse.status}`);
    
    // Show warning but don't throw - copy succeeded
    updateProgress(100, '⚠️ Copied but original not deleted', 'Please delete manually if needed');
    
    await new Promise(resolve => setTimeout(resolve, 3000)); // Show warning for 3 seconds
    
    alert(`File was copied successfully to ${destinationPathInfo.accountName}, but the original could not be deleted.\n\nYou may need to delete it manually from ${video.accountName}.`);
} else {
    console.log('✅ Original file deleted');
    updateProgress(100, '✅ Move complete!', `${video.filename} → ${destinationPathInfo.accountName}`);
    
    await new Promise(resolve => setTimeout(resolve, 1500)); // Show success for 1.5 seconds
}

// ✅ Remove from IndexedDB
await deleteVideoFromDB(video.oneDriveId);

// Remove from in-memory arrays
removeVideoFromMemory(video.oneDriveId);

// Re-render all lists
refreshAllLists();

// Refresh tag dropdowns
if (typeof populateTagDropdowns === 'function') {
    await populateTagDropdowns();
}

console.log(`Moved ${video.filename} from ${video.accountName} to ${destinationPathInfo.accountName}/${destinationPathInfo.path}`);

// ✅ Show success confirmation tooltip immediately (before refresh folders)
if (typeof showScoreConfirmation === 'function') {
 const displayPath = destinationPathInfo.path.startsWith('*') ? destinationPathInfo.path.substring(1) : destinationPathInfo.path;
 showScoreConfirmation(`✅ Moved to ${destinationPathInfo.accountName}<br><span style="font-size: 0.5em; opacity: 0.9;">${displayPath}</span>`);
}

// ✅ AUTO-REFRESH DESTINATION FOLDER: Reload only the specific destination folder
try {
updateProgress(100, 'Refreshing destination folder...', destinationPathInfo.path);

// Parse destination path to find folder ID
const destPathSegments = destinationPathInfo.path.replace(/^\*/, '').split('/').filter(Boolean);

if (destPathSegments.length > 0) {
    // Traverse to find the destination folder ID
    let destFolderId = 'root';
    
    for (const segment of destPathSegments) {
        const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${destAccountInfo.driveId}/items/${destFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'&$select=name,id,folder`;
        const childrenData = await fetchJSONWithRetry(childrenUrl, destAccountInfo.token);
        
        if (childrenData.value && childrenData.value.length > 0) {
            const folder = childrenData.value.find(item => item.folder);
            if (folder) {
                destFolderId = folder.id;
            }
        }
    }
    
    // Refresh only this destination folder
    const destPill = document.querySelector(`.account-pill[data-username="${destAccountInfo.username}"]`);
    const destBtn = destPill?.querySelector('.account-load-btn');
    
    if (destBtn && destFolderId !== 'root') {
        console.log(`Auto-refreshing destination folder: ${destinationPathInfo.path} (ID: ${destFolderId})`);
        await loadVideosFromSelectedFolders(destAccountInfo, [destFolderId], destBtn);
        console.log('Destination folder refreshed');
    }
}
} catch (refreshErr) {
console.warn('Failed to auto-refresh destination folder:', refreshErr);
// Don't throw - move was successful, refresh is just a bonus
}

// AUTO-REFRESH SOURCE FOLDER: Reload only the specific source folder
try {
updateProgress(100, 'Refreshing source folder...', video.path);

// Parse source path to find folder ID
const sourcePathSegments = video.path.replace(/^\*/, '').split('/').filter(Boolean);

if (sourcePathSegments.length > 0) {
    // Traverse to find the source folder ID
    let sourceFolderId = 'root';
    
    for (const segment of sourcePathSegments) {
        const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${sourceAccountInfo.driveId}/items/${sourceFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'&$select=name,id,folder`;
        const childrenData = await fetchJSONWithRetry(childrenUrl, sourceAccountInfo.token);
        
        if (childrenData.value && childrenData.value.length > 0) {
            const folder = childrenData.value.find(item => item.folder);
            if (folder) {
                sourceFolderId = folder.id;
            }
        }
    }
    
    // Refresh only this source folder
    const sourcePill = document.querySelector(`.account-pill[data-username="${sourceAccountInfo.username}"]`);
    const sourceBtn = sourcePill?.querySelector('.account-load-btn');
    
    if (sourceBtn && sourceFolderId !== 'root') {
        console.log(`Auto-refreshing source folder: ${video.path} (ID: ${sourceFolderId})`);
        await loadVideosFromSelectedFolders(sourceAccountInfo, [sourceFolderId], sourceBtn);
        console.log('Source folder refreshed');
    }
}
} catch (refreshErr) {
console.warn('Failed to auto-refresh source folder:', refreshErr);
// Don't throw - move was successful, refresh is just a bonus
}

} catch (err) {
// Show error in progress UI
if (progressText) {
    progressText.textContent = '❌ Operation failed';
    progressText.style.color = '#f44336';
}
if (progressBar) {
    progressBar.style.background = '#f44336';
}
if (progressDetails) {
    progressDetails.textContent = err.message || 'Unknown error';
}

throw err; // Re-throw so outer handler can show alert
}
}

/**
* Delete a folder from OneDrive via Graph API
*/
async function deleteFolder(video, folderPath) {
// Get account info and refresh token
const [accountIdStored] = (video.accountKey || "").split("::");
let accountInfo = accountsData.find(acc => acc.accountId === accountIdStored);

if (!accountInfo) {
  throw new Error(`Account not found`);
}

try {
  accountInfo.token = await refreshTokenForAccount(accountIdStored);
} catch (err) {
  throw new Error(`Authentication failed: ${err.message}`);
}

if (!video.driveId) {
  throw new Error('Missing drive ID - cannot delete folder');
}

// Resolve folder ID by traversing path
try {
  const cleanPath = folderPath.replace(/^\*/, '');
  const segments = cleanPath.split('/').filter(Boolean);
  
  console.log(`Resolving folder ID for path:`, segments);
  
  let currentFolderId = 'root';
  
  for (const segment of segments) {
      const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${currentFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'`;
      const childrenData = await fetchJSONWithRetry(childrenUrl, accountInfo.token);
      
      if (!childrenData.value || childrenData.value.length === 0) {
          throw new Error(`Folder not found: ${segment}`);
      }
      
      const folder = childrenData.value.find(item => item.folder);
      if (!folder) {
          throw new Error(`'${segment}' is not a folder`);
      }
      
      currentFolderId = folder.id;
  }
  
  // Delete the folder
  const deleteUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${currentFolderId}`;
  const response = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: {
          'Authorization': `Bearer ${accountInfo.token}`
      }
  });
  
  if (!response.ok && response.status !== 204) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error?.message || `HTTP ${response.status}`);
  }
  
  console.log(`Folder deleted successfully: ${folderPath}`);
  
  // Remove all videos in this folder from IndexedDB
  const allVideos = await getAllVideos();
  const videosInFolder = allVideos.filter(v => 
      v.path === folderPath || v.path?.startsWith(folderPath + '/')
  );
  
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  
  for (const vid of videosInFolder) {
      await store.delete(vid.oneDriveId);
      // Remove from memory
      removeVideoFromMemory(vid.oneDriveId);
  }
  
  await tx.complete;
  
  console.log(`Removed ${videosInFolder.length} videos from deleted folder`);
  
  // Refresh all lists
  refreshAllLists();
  
  // Refresh tag dropdowns
  if (typeof populateTagDropdowns === 'function') {
      await populateTagDropdowns();
  }
  
} catch (err) {
  console.error('Folder deletion error:', err);
  throw new Error(`Could not delete folder: ${err.message}`);
}
}

/**
* Get the web URL for a folder path
*/
async function getFolderWebUrl(video, folderPath) {
// Get account info and refresh token
const [accountIdStored] = (video.accountKey || "").split("::");
let accountInfo = accountsData.find(acc => acc.accountId === accountIdStored);

if (!accountInfo) {
throw new Error(`Account not found`);
}

try {
accountInfo.token = await refreshTokenForAccount(accountIdStored);
} catch (err) {
throw new Error(`Authentication failed: ${err.message}`);
}

if (!video.driveId) {
throw new Error('Missing drive ID');
}

try {
const cleanPath = folderPath.replace(/^\*/, '');
const segments = cleanPath.split('/').filter(Boolean);

console.log(`Resolving folder URL for path:`, segments);

let currentFolderId = 'root';

// Traverse to find the folder
for (const segment of segments) {
    const childrenUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${currentFolderId}/children?$filter=name eq '${segment.replace(/'/g, "''")}'`;
    const childrenData = await fetchJSONWithRetry(childrenUrl, accountInfo.token);
    
    if (!childrenData.value || childrenData.value.length === 0) {
        throw new Error(`Folder not found: ${segment}`);
    }
    
    const folder = childrenData.value.find(item => item.folder);
    if (!folder) {
        throw new Error(`'${segment}' is not a folder`);
    }
    
    currentFolderId = folder.id;
}

// Get the folder's webUrl
const folderUrl = `https://graph.microsoft.com/v1.0/drives/${video.driveId}/items/${currentFolderId}`;
const folderData = await fetchJSONWithRetry(folderUrl, accountInfo.token);

if (folderData.webUrl) {
    console.log(`Resolved folder URL: ${folderData.webUrl}`);
    return folderData.webUrl;
} else {
    throw new Error('Folder webUrl not found');
}

} catch (err) {
console.error('Error getting folder URL:', err);
throw err;
}
}



/**
* Show confirmation modal for folder refresh operation
* @param {object} video - Video object with path information
* @returns {Promise<boolean>} - True if confirmed, false if cancelled
*/
async function showRefreshFolderConfirmModal(video) {
return new Promise((resolve) => {
    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.innerHTML = `
        <div class="basket-json-modal-content">
            <h3>Refresh Folder</h3>
            <p style="font-size: 0.85rem; color: #666; margin-bottom: 16px;">This will reload all videos from this folder:</p>
            <p class="file-operation-path">${video.path || 'root'}</p>
            <p style="margin-bottom: 20px;"><strong>Continue?</strong></p>
            <div class="basket-json-modal-buttons">
                <button id="refreshFolderConfirmBtn" class="modal-btn modal-btn-primary">Refresh</button>
                <button id="refreshFolderCancelBtn" class="modal-btn modal-btn-cancel">Cancel</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Confirm button
    document.getElementById('refreshFolderConfirmBtn').addEventListener('click', () => {
        modal.remove();
        resolve(true);
    });
    
    // Cancel button
    document.getElementById('refreshFolderCancelBtn').addEventListener('click', () => {
        modal.remove();
        resolve(false);
    });
    
    // Close on background click
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
            resolve(false);
        }
    });
    
    // ESC key to cancel
    const escHandler = (e) => {
        if (e.key === 'Escape') {
            modal.remove();
            resolve(false);
            document.removeEventListener('keydown', escHandler);
        }
    };
    window.scrayEscapeWhileOpen(modal, escHandler); // not left behind on close (13.182)
});
}

/**
 * The single bookmark modal. MPB, MPFS and FLS all open this one - there is
 * no separate rotated variant any more, and it renders in the same place and
 * the same way up in all three.
 *
 * Layout:
 *   Bookmarks / filename
 *   NEW BOOKMARK row   [hh:mm:ss] [note field] [swap]
 *   Existing bookmarks  one button each, "hh:mm:ss | note", split into a
 *                       timestamp half (jump + close) and a note half (edit)
 *   Quick-note pills
 *   [Save] [Delete] [Close]
 *
 * Three modes. Normal is the default; the swap icon arms SWAP, the Delete
 * button arms DELETE. Each recolours the list so it's obvious which is live,
 * each disarms the other, and each disarms on a second tap.
 *
 * Nothing touches video.bookmarks until Save. Every edit is staged on a
 * working copy, which is what makes "Close discards everything" actually
 * true - the old modal spliced the live array as you went and couldn't
 * honour that.
 */
/**
* Attach a type-ahead list of existing bookmark notes to a text input.
*
* Used by the bookmark modal (both the new-bookmark field and the per-row note
* editor) and by the bookmarks page's search box.
*
* The list is position:fixed and parented to <body> rather than to the input's
* own container. #bmScroll clips overflow and the modal builds its own stacking
* contexts, so an absolutely-positioned child would be cut off or buried.
*
* @param {HTMLInputElement} input
* @param {Function} getNotes - () => string[] of candidate notes
* @param {Object}   [opts]
*        onPick(value)  - called after a suggestion is accepted
*        maxItems       - how many suggestions to show (default 8)
*        openOnFocus    - show the list on focus, before anything is typed
*/
function scrayAttachNoteAutocomplete(input, getNotes, opts = {}) {
    if (!input || input.dataset.scrayAc === '1') return;
    input.dataset.scrayAc = '1';
    input.setAttribute('autocomplete', 'off');

    // ⚙️ How many suggestions to offer, and how many rows of them show at once
    // (13.51) - the rest are a scroll, or a ▼, away.
    const MAX_ITEMS = opts.maxItems || 8;
    const VISIBLE_ROWS = opts.visibleRows || 4;

    // The bookmarks modal sits at z-index 2147483647 - the 32-bit ceiling - so
    // a sibling in <body> can never paint above it. Inside the modal instead,
    // where it only has to beat the modal's own children. .basket-json-modal is
    // position:fixed, so it is a positioned ancestor and absolute coordinates
    // resolve against it; that also keeps the list attached when FLS counter-
    // rotates the modal.
    const modalHost = input.closest('.basket-json-modal');
    // Outside a modal, anchor the list to the field's own container instead of
    // the viewport. An absolutely-positioned child moves with the field as the
    // page scrolls, with no scroll listener that can miss an event - which is
    // what left the list stranded over the cloud search box.
    const host = modalHost || input.parentElement || document.body;
    const inModal = !!modalHost;
    const anchored = !inModal && host !== document.body;
    if (anchored && getComputedStyle(host).position === 'static') {
        host.style.position = 'relative';
    }

    let list = null;
    let items = [];
    let active = -1;
    // Where in the field the showing suggestions apply from (13.50). A pick
    // replaces only the words it was matched against, so after a quick note,
    // "kiss bj dou" completes to "kiss double bj" - the words before stay.
    let from = 0;

    // ⚙️ When the whole field matches nothing, how many of its last words are
    // tried on their own, and how short the last word may be before that
    // stops being worth a suggestion.
    const MAX_TAIL_WORDS = 3;
    const MIN_TAIL_CHARS = 2;

    const close = () => {
        if (list) { list.remove(); list = null; }
        items = [];
        active = -1;
    };

    const place = () => {
        if (!list) return;
        const r = input.getBoundingClientRect();
        // Always directly below the field being edited. When anchored, left,
        // top and width come from CSS (top:100%) and track the field for free.
        if (inModal) {
            const h = host.getBoundingClientRect();
            list.style.left = `${r.left - h.left}px`;
            list.style.top = `${r.bottom - h.top + 2}px`;
            list.style.width = `${r.width}px`;
        } else if (!anchored) {
            list.style.left = `${r.left}px`;
            list.style.top = `${r.bottom + 2}px`;
            list.style.width = `${r.width}px`;
        }
        // Shrink rather than flip above the field if the keyboard has eaten the
        // space below - the list stays where you expect it either way.
        const room = window.innerHeight - r.bottom - 12;
        const rowH = list.firstElementChild ? list.firstElementChild.offsetHeight : 28;
        const cap = rowH * VISIBLE_ROWS + 2;             // + the list's border
        list.style.maxHeight = `${Math.max(Math.min(cap, rowH * 2 + 2), Math.min(cap, room))}px`;
    };

    const paint = () => {
        if (!list) return;
        Array.from(list.children).forEach((li, i) => {
            li.style.background = (i === active) ? '#6f42c1' : '#fff';
            li.style.color = (i === active) ? '#fff' : '#333';
        });
    };

    const accept = (value) => {
        input.value = input.value.slice(0, from) + value;
        close();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof opts.onPick === 'function') opts.onPick(input.value);
    };

    // Case- and accent-blind, so "cafe" finds "Café".
    const fold = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

    /**
     * Fuzzy by word (13.50): every word typed has to appear somewhere in the
     * note, in any order, so "bj double" finds "double bj". Ranked so the old
     * behaviour still leads - notes that START with what's typed, then notes
     * that contain it as typed, then the any-order ones - and within each, the
     * more typed words that land on the start of a word in the note, the
     * higher. Ties keep the vocabulary's own order (most used first). An exact
     * match is dropped - suggesting what is already typed is just noise.
     */
    const rank = (term) => {
        const all = (getNotes() || []).filter(Boolean);
        const seen = new Set();
        const unique = all.filter(n => {
            const k = n.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
        });
        const t = fold(term || '').replace(/\s+/g, ' ').trim();
        if (!t) return unique.slice(0, MAX_ITEMS);
        const tokens = t.split(' ');
        return unique.map((note, i) => {
            const n = fold(note);
            if (n === t || !tokens.every(tok => n.includes(tok))) return null;
            const words = n.split(/[\s,;/|]+/).filter(Boolean);
            const tier = n.startsWith(t) ? 3 : n.includes(t) ? 2 : 1;
            const atWordStart = tokens.filter(tok => words.some(w => w.startsWith(tok))).length;
            return { note, i, score: tier * 100 + Math.min(99, atWordStart * 10) };
        })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score || a.i - b.i)
            .slice(0, MAX_ITEMS)
            .map(x => x.note);
    };

    /** The whole field if anything matches it, otherwise its last few words. */
    const suggest = () => {
        const raw = input.value;
        const words = [...raw.matchAll(/\S+/g)];
        if (!words.length) return { matches: rank(''), start: 0 };
        const whole = rank(raw);
        if (whole.length) return { matches: whole, start: words[0].index };
        if (words[words.length - 1][0].length < MIN_TAIL_CHARS) return { matches: [], start: 0 };
        for (let k = Math.min(MAX_TAIL_WORDS, words.length - 1); k >= 1; k--) {
            const start = words[words.length - k].index;
            const matches = rank(raw.slice(start));
            if (matches.length) return { matches, start };
        }
        return { matches: [], start: 0 };
    };

    const open = () => {
        const { matches, start } = suggest();
        if (!matches.length) { close(); return; }
        from = start;

        if (!list) {
            list = document.createElement('ul');
            list.className = 'scray-note-ac';
            const posCss = anchored
                ? 'position: absolute; top: 100%; left: 0; right: 0; margin: 2px 0 0;'
                : `position: ${inModal ? 'absolute' : 'fixed'}; margin: 0;`;
            list.setAttribute('style',
                posCss
                + ' z-index: 2147483647; padding: 0; list-style: none;'
                + ' overflow-y: auto; background: #fff; border: 1px solid #bbb;'
                + ' border-radius: 4px; box-shadow: 0 4px 12px rgba(0,0,0,0.18);'
                + ' font-size: 0.8rem;');
            host.appendChild(list);
        }

        list.innerHTML = '';
        items = matches;
        active = -1;

        matches.forEach((note, i) => {
            const li = document.createElement('li');
            li.textContent = note;
            li.setAttribute('style',
                'padding: 6px 8px; cursor: pointer; white-space: nowrap;'
                + ' overflow: hidden; text-overflow: ellipsis;');
            // mousedown, not click: click fires after blur, which has already
            // torn the list down.
            li.addEventListener('mousedown', (e) => { e.preventDefault(); accept(note); });
            li.addEventListener('mouseenter', () => { active = i; paint(); });
            list.appendChild(li);
        });

        place();
        paint();
    };

    /** Step the highlight, opening the list first if it isn't up. Wraps at both ends. */
    const move = (delta) => {
        if (!list || !items.length) open();
        if (!list || !items.length) return false;
        active = active < 0
            ? (delta > 0 ? 0 : items.length - 1)
            : (active + delta + items.length) % items.length;
        paint();
        // Scrolled by hand, inside the list only. scrollIntoView would also
        // scroll whatever it can find above - in WKWebView, the page itself.
        const li = list.children[active];
        if (li) {
            if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
            else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
            }
        }
        return true;
    };

    // For on-screen controls that drive the list without a keyboard - the
    // bookmark modal's ▲ ▼ buttons (13.50).
    input.__scrayAc = {
        move,
        close,
        isOpen: () => !!list && items.length > 0,
        hasActive: () => !!list && active >= 0 && !!items[active],
        pickActive: () => {
            if (!list || active < 0 || !items[active]) return false;
            accept(items[active]);
            return true;
        }
    };

    input.addEventListener('input', open);
    input.addEventListener('focus', () => { if (opts.openOnFocus || input.value.trim()) open(); });
    input.addEventListener('blur', () => setTimeout(close, 150));

    input.addEventListener('keydown', (e) => {
        if (!list || !items.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopImmediatePropagation();
            move(e.key === 'ArrowDown' ? 1 : -1);
        } else if (e.key === 'Enter' && active >= 0) {
            // stopImmediatePropagation so the modal's own Enter-to-save handler
            // doesn't fire on the keystroke that picks a suggestion. The
            // on-screen keyboard's Return is this same key.
            e.preventDefault();
            e.stopImmediatePropagation();
            accept(items[active]);
        } else if (e.key === 'Escape') {
            e.stopImmediatePropagation();
            close();
        }
    });

    // ✅ PERFORMANCE (native 13.180): the bookmark modal rebuilds its rows with
    // innerHTML, so every edit render attached a fresh pair of these to window
    // and none was ever removed - each keeping a dead modal and the full note
    // list alive, and the capture-phase scroll one firing on every scroll in
    // the app. They now take themselves off once the field has left the page.
    const onViewportChange = () => {
        if (!input.isConnected) {
            close();
            window.removeEventListener('scroll', onViewportChange, true);
            window.removeEventListener('resize', onViewportChange);
            return;
        }
        place();
    };
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);
}
window.scrayAttachNoteAutocomplete = scrayAttachNoteAutocomplete;

async function showBookmarksModal(video, autoAddTimestamp = false, openOpts = {}) {
    // openOpts.editTime (picker 14.14 / native 14.22): open on the bookmarks
    // page with that bookmark's name already open for editing - tapping the
    // bookmark on the rail's ✎ editor asks for this.
    // Only ever one. The BM control, the now-playing BM button and the FLS
    // triple-tap zone can all fire in quick succession; without this they
    // stack overlays that each hold their own working copy.
    document.getElementById('bookmarksModal')?.remove();

    video.bookmarks = video.bookmarks || [];

    // The modal pauses the player, so by the time a bookmark is jumped to it
    // is always paused. What decides whether the jump plays is whether it was
    // playing before the modal opened (picker 13.158 / native 13.156).
    const wasPlaying = !!(window.plyrPlayer && !window.plyrPlayer.paused);
    if (window.plyrPlayer && !window.plyrPlayer.paused) {
        window.plyrPlayer.pause();
    }

    // FLS rotates .basket-json-modal-content 90deg and zeroes the overlay
    // padding. This modal is deliberately identical in all three modes, so it
    // opts out inline (inline beats the class rule, no CSS change needed).
    // z-index has to be the ceiling too: the base 2147483000 loses to the
    // fullscreen player at 2147483647 in both MPFS and FLS.
    // ⚙️ Base lift. Kept at 0: the panel is top-aligned at rest now, so
    // bottom padding no longer moves it and a lift would only confuse the
    // height maths in applyKeyboardInset.
    const MODAL_LIFT_PX = 0;
    // ⚙️ Top padding above the panel. Also the amount subtracted from the
    // height budget below, since the panel starts below it.
    const PANEL_TOP_PAD_PX = 20;
    // ⚙️ Clear space left BELOW the panel, as a percentage of the visible
    // viewport. The panel is top-aligned and runs from PANEL_TOP_PAD_PX down
    // to this line, so the top of the screen is used in full and the bottom
    // quarter stays visible. Referenced in CONTENT_STYLE and again in
    // applyKeyboardInset, which writes an inline max-height that would
    // otherwise override the CSS one.
    const PANEL_BOTTOM_GAP_VH = 25;
    const OVERLAY_STYLE = `padding: 20px 20px ${20 + MODAL_LIFT_PX}px; z-index: 2147483647;`;
    // display:flex + overflow:hidden is the fix for the buttons vanishing
    // behind the keyboard. The panel used to be one scrolling box, so once it
    // was capped short the button row simply scrolled off the bottom of it.
    // Now the panel is a column, only the middle scrolls, and the buttons are
    // a fixed footer that cannot move.
    const CONTENT_STYLE = `position: relative; max-width: 500px; width: 100%; transform: none; `
        + `max-height: calc(${100 - PANEL_BOTTOM_GAP_VH}vh - ${PANEL_TOP_PAD_PX}px); `
        + 'display: flex; flex-direction: column; overflow: hidden; padding-bottom: 10px;';
    // margin: 0 - a form picks up a bottom margin from the UA sheet, dead space
    // under the button row.
    const FORM_STYLE = 'display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; overflow: hidden; margin: 0;';
    // overscroll-behavior: contain stops a flick that reaches the end of one
    // scroller from chaining out to the overlay and the page behind it, which
    // is what was dragging the whole panel around.
    const SCROLL_STYLE = 'flex: 1 1 auto; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y;';
    // iOS/WKWebView ignores ::-webkit-scrollbar and scrollbar-width entirely,
    // so there's no way to make the native overlay bar more visible. #bmScroll
    // gets its own wrapper + a hand-drawn thumb (#bmScrollThumb) instead.
    const SCROLL_WRAP_STYLE = 'position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;';
    const THUMB_STYLE = 'position: absolute; right: 2px; top: 0; width: 4px; border-radius: 2px; background: rgba(0,0,0,0.25); pointer-events: none; display: none;';
    // ⚙️ Largest share of the scroller area the quick-note rail may take.
    // 0.6 leaves the bookmark list 40%. Measured and applied in pixels after
    // layout (see sizeQuickNotes below) rather than written as CSS: a
    // percentage resolves against the form's height, which comes from flex
    // layout rather than a specified value, and collapses to `none` in
    // WKWebView - and a vh figure can't know how much of the panel the fixed
    // header and button row have already taken.
    const QUICK_NOTES_SHARE = 0.6;

    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.id = 'bookmarksModal';
    modal.setAttribute('style', OVERLAY_STYLE);

    modal.innerHTML = `
        <div class="basket-json-modal-content" style="${CONTENT_STYLE}">
            <h3>Bookmarks</h3>
            <p style="font-size: 0.85rem; color: #666; margin-bottom: 16px;">${video.filename}</p>
            <p style="color: #999; font-style: italic; text-align: center;">Syncing bookmarks...</p>
        </div>
    `;
    document.body.appendChild(modal);

    // Backdrop tap: closes, discards. Same contract as the Close button.
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });

    // Keeps playback down for as long as the modal is up. Shared with the old
    // player modal; harmless if player.js hasn't loaded.
    if (typeof window.holdPausedWhileBookmarkModalOpen === 'function') {
        window.holdPausedWhileBookmarkModalOpen(modal);
    }

    if (video.inCatalogue !== false) {
        try {
            await window.scrayBmSync(video);
        } catch (err) {
            console.warn('Could not load bookmarks from the database:', err.message);
        }
    }

    // Notes as tags (picker 13.151 / stg-native 13.149). The quick-add rail is
    // now a search over KEYWORDS: you pick the keywords a bookmark belongs
    // under, and its note is built from them. allNotes is still the full note
    // vocabulary, for the existing-bookmark row editor's autocomplete.
    let allNotes = [];
    if (typeof window.getTopBookmarkNotes === 'function') {
        try {
            allNotes = await window.getTopBookmarkNotes(500);
        } catch (err) {
            console.warn('Could not load top bookmark notes:', err);
        }
    }
    // keyword -> how many bookmarks carry it. Counted over the local catalogue
    // (randomiser.js), then topped up with the keywords of every note the server
    // knows, so a keyword that only lives in notes not held locally is still
    // offered - at the bottom, with a count of 0.
    const kwPop = new Map();
    try {
        if (typeof window.scrayNoteKeywordCounts === 'function') {
            (await window.scrayNoteKeywordCounts(true)).forEach((n, pn) => kwPop.set(pn, n));
        }
    } catch (err) {
        console.warn('Could not count keywords:', err);
    }
    if (typeof window.scrayNoteKeywords === 'function') {
        allNotes.forEach(n => window.scrayNoteKeywords(n).forEach(pn => {
            if (!kwPop.has(pn)) kwPop.set(pn, 0);
        }));
    }
    const popOf = (pn) => kwPop.get(pn) || 0;
    // Pinned keywords first, in the order they were pinned, whatever their
    // popularity (native 15.169); everything else by popularity as before. A pin on a
    // keyword that no longer exists is kept on the server but not offered.
    const quickPins = window.scrayQuickPins || null;
    const orderKeywords = () => {
        const pinned = quickPins ? quickPins.list().filter(pn => kwPop.has(pn)) : [];
        const pinnedSet = new Set(pinned);
        return pinned.concat([...kwPop.keys()].filter(pn => !pinnedSet.has(pn))
            .sort((a, b) => (popOf(b) - popOf(a)) || a.localeCompare(b)));
    };
    let keywordsByPop = orderKeywords();
    // ⚙️ How many keywords the rail offers before anything is typed.
    const TOP_KEYWORDS = 100;

    if (!modal.isConnected) return;

    // The new-bookmark row only makes sense when there's a playhead on THIS
    // video. Opened from a list context menu on some other file there isn't
    // one, so the row is omitted rather than offering a bogus 00:00:00.
    const hasPlayhead = !!(window.plyrPlayer
        && window.currentPlayingVideo
        && window.currentPlayingVideo.oneDriveId === video.oneDriveId);
    const newTime = hasPlayhead ? window.plyrPlayer.currentTime : null;

    // Working copy. `deleted` is a pending mark, not a removal - Save applies
    // it, Close throws it away.
    let working = video.bookmarks
        .map(b => ({ time: b.time, note: b.note || '', deleted: false }))
        .sort((a, b) => a.time - b.time);

    let mode = 'normal';        // 'normal' | 'swap' | 'delete'
    let editingIndex = null;    // which row is currently an open note input
    // Two pages when there is a playhead (picker 13.152 / stg-native 13.150):
    // 0 = Add bookmark, 1 = the existing bookmarks. Survives re-renders.
    let page = 0;
    let renderSeq = 0;          // which renderContent a deferred callback belongs to
    let pageSeq = 0;            // which page change a deferred callback belongs to
    // Straight into editing one bookmark's name (openOpts.editTime).
    if (openOpts && typeof openOpts.editTime === 'number') {
        const ms = Math.round(openOpts.editTime * 1000);
        const i = working.findIndex(b => Math.round(b.time * 1000) === ms);
        if (i !== -1) {
            editingIndex = i;
            if (hasPlayhead) page = 1;
            autoAddTimestamp = false;
        }
    }
    let picked = [];            // keywords chosen for the new bookmark, in tap order
    let newNote = '';           // survives re-renders
    let committed = false;      // guards against a double-fire closing twice

    const esc = (s) => String(s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    /**
     * The one write path. Applies pending deletions, optionally appends the
     * new bookmark, pushes, and closes. `saveBookmarks` owns the tooltip text
     * from "Saving..." onwards, so the confirmation is the same wording every
     * caller gets.
     */
    const commitAndClose = async (extra) => {
        if (committed) return;
        committed = true;

        const next = working
            .filter(b => !b.deleted)
            .map(b => ({ time: b.time, note: b.note }));
        if (extra) next.push(extra);
        next.sort((a, b) => a.time - b.time);

        // What Undo puts back: the list exactly as it was before this save.
        const before = (video.bookmarks || []).map(b => ({ ...b }));
        video.bookmarks = next;
        modal.remove();

        let tip = null;
        // native 15.82: shown at once, in the confirmation's own spot (top of the
        // picture in FLS), and replaced in place by the confirmation.
        if (typeof window.scrayUndoToast?.pending === 'function') {
            tip = window.scrayUndoToast.pending(extra ? '\ud83d\udd16 Bookmarking...' : 'Saving bookmarks...');
        } else if (typeof window.showBookmarkConfirmation === 'function') {
            tip = window.showBookmarkConfirmation('Saving bookmarks...', '#6c757d', true);
        }
        try {
            await saveBookmarks(video, tip);
            // Saved: swap the tooltip for the same message with Undo, shown 50%
            // longer (3.9s against 2.6s). Undo saves the old list back through
            // saveBookmarks, which diffs against the server, so a bookmark this
            // save added is tombstoned and one it deleted comes back.
            if (typeof window.scrayUndoToast === 'function') {
                const html = tip ? tip.innerHTML
                    : `${next.length} bookmark${next.length === 1 ? '' : 's'} saved`;
                // A "Bookmarking..." toast is left for scrayUndoToast to swap in place.
                if (!tip?.dataset?.pending) tip?.remove();
                window.scrayUndoToast({
                    html,
                    className: 'bookmark-confirmation-tooltip',
                    ms: 3900,   // doubled (picker 14.14 / native 14.22)
                    // native 15.81: Adjust, when this save added a bookmark to the
                    // video on screen - pauses and opens it on the rail to move.
                    // picker 15.95 / native 15.112: Adjust opens by itself below, so
                    // the toast keeps Undo only.
                    extraActions: [],
                    onUndo: async () => {
                        video.bookmarks = before.map(b => ({ ...b }));
                        // A detached tooltip soaks up saveBookmarks' own
                        // "saved" messages - the undo toast reports instead.
                        await saveBookmarks(video, document.createElement('div'));
                    },
                });
            }
            // Adjust straight away (picker 15.95 / native 15.112): a bookmark
            // added to the video on screen opens on the rail to move - play on
            // to keep it where it is, or scrub and Adjust.
            if (extra && window.currentPlayingVideo?.oneDriveId === video.oneDriveId
                && typeof window.scrayAdjustBookmark === 'function') {
                try { window.scrayAdjustBookmark(extra, { auto: true }); } catch (e) { console.warn('[bookmarks] auto adjust:', e); }
            }
        } catch (err) {
            console.error('Bookmark save failed:', err);
            if (tip && typeof window.updateBookmarkConfirmation === 'function') {
                window.updateBookmarkConfirmation(tip, '\u274c Save failed', '#dc3545');
                window.closeBookmarkConfirmation(tip);
            }
        }
    };

    const jumpTo = (time) => {
        modal.remove();
        if (window.innerWidth <= 1024) {
            if (typeof toggleBasket === 'function') toggleBasket(false);
            if (typeof toggleHistory === 'function') toggleHistory(false);
            if (typeof window.toggleRandomPlaylistPanel === 'function') window.toggleRandomPlaylistPanel(false);
        }
        if (!window.currentPlayingVideo || window.currentPlayingVideo.oneDriveId !== video.oneDriveId) {
            window.inlineVideoPlayer.play(video, null, null, time);
        } else if (window.plyrPlayer) {
            window.plyrPlayer.currentTime = time;
            if (wasPlaying) window.plyrPlayer.play();
        }
    };

    // style.css has a global `button, select, input { width: 100%; padding:
    // 12px; margin-bottom: 10px }` under @media (max-width: 1024px). On a
    // flex child that width becomes the flex-basis, so ANY button in here
    // that doesn't say width:auto claims the whole line - which is exactly
    // what was hiding the note behind the timestamp. Every pill button starts
    // from this preamble; don't drop the width/margin resets from it.
    const PILL_BTN = 'flex: 0 0 auto; width: auto; margin: 0; padding: 5px 8px; '
        + 'border: none; line-height: 1.25; cursor: pointer; ';
    // ⚙️ Longest a note may render before it ellipsises, so one wordy note
    // can't take a whole line to itself. The full text is in the title.
    const NOTE_MAX_PX = 190;

    // WKWebView doesn't shrink the layout viewport for the on-screen
    // keyboard, so a centred modal stays centred and Save/Delete/Close end up
    // behind the keys. visualViewport does report the covered strip - feed it
    // back as bottom padding and cap the panel so its own scroll takes over
    // instead of overflowing.
    const vv = window.visualViewport;
    // ⚙️ Clear space kept between the panel's bottom edge and the keyboard.
    const KEYBOARD_GAP_PX = 6;
    // ⚙️ How much of the screen has to go before it counts as the keyboard,
    // rather than a rounding difference or a toolbar.
    const KEYBOARD_MIN_PX = 80;
    // The page height with no field in here focused (13.53). In MPB the page
    // can be shortened along with the visual viewport when the keyboard comes
    // up, so innerHeight minus visualViewport.height reads zero there - and the
    // panel was sized as if there were no keyboard: 75% of the strip above it,
    // not all of it. Only ever raised, so a keyboard can't lower it.
    let restInnerH = window.innerHeight;
    const typingHere = () => {
        const a = document.activeElement;
        return !!a && a.tagName === 'INPUT' && modal.contains(a);
    };
    const applyKeyboardInset = () => {
        if (!modal.isConnected) return;
        if (!typingHere()) restInnerH = Math.max(restInnerH, window.innerHeight);
        // Measured against the overlay itself rather than innerHeight, so it
        // holds whether the keyboard covers the page or shortens it: how far
        // down the overlay the visible strip reaches, and how much is below.
        const ov = modal.getBoundingClientRect();
        const visBottomAbs = vv ? vv.offsetTop + vv.height : window.innerHeight;
        const visBottom = Math.max(0, Math.min(ov.height, visBottomAbs - ov.top));
        const hiddenBelow = Math.max(0, ov.height - visBottom);
        const keyboardUp = hiddenBelow > KEYBOARD_MIN_PX
            || restInnerH - window.innerHeight > KEYBOARD_MIN_PX;
        // Never translated. Moving the overlay to follow visualViewport.offsetTop
        // fed itself - the move scrolled the page, which grew offsetTop, which
        // moved it again - and in MPB, where the page scrolls, that pushed the
        // panel down behind the keyboard instead of up above it (13.53; Picker
        // measured the same climb earlier). The panel's top edge stays put and
        // the keyboard is absorbed by shortening it from the bottom.
        modal.style.transform = 'none';
        modal.style.alignItems = 'flex-start';
        modal.style.paddingTop = PANEL_TOP_PAD_PX + 'px';
        modal.style.paddingBottom = keyboardUp
            ? (hiddenBelow + KEYBOARD_GAP_PX) + 'px'
            : (20 + MODAL_LIFT_PX) + 'px';
        const panel = modal.querySelector('.basket-json-modal-content');
        if (panel) {
            // With the keyboard up the panel runs from its fixed top edge to
            // GAP above the keys; at rest, to the PANEL_BOTTOM_GAP_VH line,
            // leaving the bottom quarter clear.
            const usable = keyboardUp
                ? visBottom - PANEL_TOP_PAD_PX - KEYBOARD_GAP_PX
                : (visBottom * (100 - PANEL_BOTTOM_GAP_VH)) / 100 - PANEL_TOP_PAD_PX;
            // ⚙️ Floor is lower with the keyboard up: forcing 180px there
            // would push the button row back under the keys.
            panel.style.maxHeight = Math.max(keyboardUp ? 120 : 180, usable) + 'px';
            // Paged, the panel is a fixed height rather than a cap: the pages
            // are laid out against it, and a panel that changed height as you
            // swiped between a long list and a short one would jump about.
            panel.style.height = modal.querySelector('#bmPager') ? panel.style.maxHeight : '';
            modal.__repaintPage?.();
            // The rail's thumb was measured before the panel had its height, when
            // everything overflowed; measure it again now.
            modal.querySelector('#qnScroll')?.dispatchEvent(new Event('scroll'));
            // The panel just changed height, so the 60/40 split and the
            // arrows under Add note need remeasuring.
            modal.__sizeQuickNotes?.();
        }
        // Keep a row note being edited in view - by hand, inside #bmScroll
        // only. scrollIntoView walks up to the page when #bmScroll has nothing
        // to scroll, and a page scroll is what used to start the climb above.
        const scroller = modal.querySelector('#bmScroll');
        const thumb = modal.querySelector('#bmScrollThumb');
        const active = modal.querySelector('.bm-note-edit');
        if (active && document.activeElement === active && scroller) {
            const sRect = scroller.getBoundingClientRect();
            const aRect = active.getBoundingClientRect();
            if (aRect.top < sRect.top) {
                scroller.scrollTop -= (sRect.top - aRect.top);
            } else if (aRect.bottom > sRect.bottom) {
                scroller.scrollTop += (aRect.bottom - sRect.bottom);
            }
        }
        // Keep the scroll-position thumb in sync too - the panel's usable
        // height (and so #bmScroll's overflow) just changed.
        if (scroller && thumb) {
            const overflowing = scroller.scrollHeight > scroller.clientHeight + 1;
            thumb.style.display = overflowing ? 'block' : 'none';
            if (overflowing) {
                thumb.style.height = Math.max(24, scroller.clientHeight * scroller.clientHeight / scroller.scrollHeight) + 'px';
                thumb.style.top = (scroller.scrollTop * scroller.clientHeight / scroller.scrollHeight) + 'px';
            }
        }
    };
    if (vv) {
        vv.addEventListener('resize', applyKeyboardInset);
        vv.addEventListener('scroll', applyKeyboardInset);
        const vvWatch = new MutationObserver(() => {
            if (modal.isConnected) return;
            vv.removeEventListener('resize', applyKeyboardInset);
            vv.removeEventListener('scroll', applyKeyboardInset);
            vvWatch.disconnect();
        });
        vvWatch.observe(document.body, { childList: true });
    }

    const renderContent = () => {
        const myRender = ++renderSeq;
        // Row colours are the mode indicator: blue = swap is armed, red =
        // delete is armed. Pending deletions stay struck through in every
        // mode so you can disarm and still see what Save will remove.
        const armedBg = mode === 'swap' ? '#007bff' : mode === 'delete' ? '#dc3545' : null;
        const timeBg = armedBg || '#eaeaea';
        const noteBg = armedBg || '#f9f9f9';
        const fg = armedBg ? '#fff' : '#333';

        let html = `
            <div class="basket-json-modal-content" style="${CONTENT_STYLE}">
                <form id="bookmarksForm" style="${FORM_STYLE}">
                <h3 style="flex: 0 0 auto;">Bookmarks</h3>
                <p style="flex: 0 0 auto; font-size: 0.85rem; color: #666; margin-bottom: 12px;">${esc(video.filename)}</p>
        `;

        // The existing bookmarks, as pills. Built first because they go on
        // page 1 when paged, or straight into the panel when there is no
        // playhead and so nothing to add.
        let listHtml = `<div id="bmWrap" style="${SCROLL_WRAP_STYLE}"><div id="bmScroll" style="${SCROLL_STYLE}">`;
        listHtml += `<div id="bookmarksList" style="display: flex; flex-wrap: wrap; align-content: flex-start; gap: 6px; margin-bottom: 12px;">`;
        if (!working.length) {
            listHtml += `<p style="color: #999; font-style: italic; text-align: center; width: 100%;">No bookmarks yet.</p>`;
        } else {
            working.forEach((bm, idx) => {
                const struck = bm.deleted ? 'opacity: 0.5; text-decoration: line-through;' : '';
                // Imported marks are somebody else's reading of this video.
                const pillBorder = bm.source === 'stash' ? '#6c5ce7' : '#ccc';
                listHtml += `
                <div class="bm-pill" style="display: inline-flex; flex: 0 0 auto; width: auto; max-width: 100%; align-items: stretch; border: 2px solid ${pillBorder}; border-radius: 4px; overflow: hidden; box-sizing: border-box; ${struck}">
                    <button type="button" class="bm-jump" data-index="${idx}" style="${PILL_BTN}border-right: 1px solid #ccc; background: ${timeBg}; color: ${fg}; font-family: monospace; font-size: 0.66rem; white-space: nowrap;">${formatDuration(bm.time * 1000)}</button>
                `;
                if (editingIndex === idx && mode === 'normal') {
                    listHtml += `<input type="text" class="bm-note-edit" data-index="${idx}" value="${esc(bm.note)}" placeholder="Add a note..." style="flex: 0 1 auto; width: auto; min-width: 110px; margin: 0; padding: 5px 8px; border: none; font-size: 0.72rem; line-height: 1.25; background: #fff; color: #333;">`;
                } else {
                    listHtml += `<button type="button" class="bm-note-btn" data-index="${idx}" title="${esc(bm.note || '')}" style="${PILL_BTN}flex-shrink: 1; min-width: 0; max-width: ${NOTE_MAX_PX}px; text-align: left; background: ${noteBg}; color: ${bm.note ? fg : '#999'}; font-size: 0.72rem; font-style: ${bm.note ? 'normal' : 'italic'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${bm.note ? esc(bm.note) : 'no note'}</button>`;
                }
                listHtml += `</div>`;
            });
        }
        listHtml += `</div></div><div id="bmScrollThumb" style="${THUMB_STYLE}"></div></div>`;   // list + #bmScroll + wrap

        // Delete mode's hint, with Delete all. Shared by the paged modal and the
        // no-playhead one, which has no pages but can still delete.
        const deleteHint = `<div style="flex: 0 0 auto; display: flex; align-items: center; gap: 8px; font-size: 0.72rem; color: #fff; background: #dc3545; border-radius: 4px; padding: 5px 5px 5px 8px; margin: 0 0 8px;"><span style="flex: 1 1 auto; min-width: 0;">Tap bookmarks to mark them for deleting, then Save</span>${working.length ? `<button type="button" id="bmDeleteAll" style="flex: 0 0 auto; width: auto; min-width: 0; margin: 0; padding: 5px 9px; border: 1px solid #fff; border-radius: 4px; background: ${working.every(b => b.deleted) ? '#fff' : 'transparent'}; color: ${working.every(b => b.deleted) ? '#dc3545' : '#fff'}; font-size: 0.72rem; font-weight: 700; white-space: nowrap; cursor: pointer;">${working.every(b => b.deleted) ? 'Unselect all' : 'Delete all'}</button>` : ''}</div>`;
        if (hasPlayhead) {
            // Two pages side by side, swiped between like an iPhone home screen
            // (13.152 / 13.150): Add bookmark, then the existing bookmarks. The
            // header, the tabs and the button row stay put; only the pages move.
            const liveCount = working.filter(b => !b.deleted).length;
            const tabStyle = (n) => 'flex: 1 1 0 !important; width: auto !important; margin: 0 !important; '
                + 'padding: 6px 4px 8px !important; border: none; background: transparent; font-size: 0.8rem; '
                + `font-weight: 600; cursor: pointer; color: ${page === n ? '#007bff' : '#888'};`;
            const hint = mode === 'swap'
                ? `<div style="flex: 0 0 auto; font-size: 0.72rem; color: #fff; background: #007bff; border-radius: 4px; padding: 5px 8px; margin: 0 0 8px;">Tap a bookmark to move its note to ${formatDuration(newTime * 1000)}</div>`
                : mode === 'delete'
                ? deleteHint
                : `<div style="flex: 0 0 auto; font-size: 0.7rem; color: #999; margin: 0 0 8px;">Tap a time to jump to it, a note to edit it</div>`;
            html += `
                <div id="bmTabs" role="tablist" style="flex: 0 0 auto; position: relative; display: flex; margin: 0 0 8px; border-bottom: 1px solid #e5e5e5;">
                    <button type="button" class="bm-tab" data-page="0" role="tab" style="${tabStyle(0)}">Add bookmark</button>
                    <button type="button" class="bm-tab" data-page="1" role="tab" style="${tabStyle(1)}">Bookmarks (${liveCount})</button>
                    <div id="bmTabBar" style="position: absolute; left: 0; bottom: -1px; width: 50%; height: 2px; background: #007bff; transform: translateX(${page * 100}%);"></div>
                </div>
                <div id="bmPager" style="position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; touch-action: pan-y;">
                    <div id="bmTrack" style="position: absolute; top: 0; bottom: 0; left: 0; width: 200%; display: flex; transform: translate3d(${-page * 50}%, 0, 0); will-change: transform;">
                        <div class="bm-page" data-page="0" style="flex: 0 0 50%; width: 50%; min-width: 0; display: flex; flex-direction: column; min-height: 0; box-sizing: border-box; padding-right: 8px;">
                            <div class="bookmark-item" style="flex: 0 0 auto; display: flex; gap: 6px; align-items: center; margin-bottom: 4px; background: #f9f9f9; padding: 8px; border-radius: 4px; width: 100%; box-sizing: border-box;">
                                <button type="button" id="newBmTimeBtn" class="modal-btn modal-btn-secondary" title="Save this bookmark now, with the notes picked so far (or none)" style="flex: 0 0 auto !important; width: auto !important; padding: 6px 8px !important; font-family: monospace; font-size: 0.75rem; white-space: nowrap; margin-bottom: 0 !important;">${formatDuration(newTime * 1000)}</button>
                                <input type="text" id="newBmNote" value="${esc(newNote)}" placeholder="Search or add notes..." autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" style="flex: 1 1 auto !important; width: auto !important; min-width: 0; padding: 6px !important; border: 1px solid #ccc; border-radius: 4px; font-size: 0.85rem; margin-bottom: 0 !important;">
                                <button type="button" id="newBmClear" title="Clear the search" aria-label="Clear the search" style="flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; margin: 0 !important; padding: 2px 4px !important; border: none; background: transparent; color: #999; font-size: 1.1rem; line-height: 1; display: ${newNote ? 'block' : 'none'};">&times;</button>
                                <button type="button" id="swapBmBtn" class="modal-btn" title="Swap: move an existing bookmark's note to this timestamp" style="flex: 0 0 auto !important; width: auto !important; padding: 6px 10px !important; min-width: 0; margin-bottom: 0 !important; background: ${mode === 'swap' ? '#0056b3' : '#007bff'}; color: #fff; font-size: 1rem; line-height: 1;">&#8644;</button>
                            </div>
                            <div id="bmNotePreview" style="flex: 0 0 auto; font-size: 0.72rem; color: #666; margin: 0 0 8px; padding: 0 2px; min-height: 1.25em; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            <div id="qnWrap" style="${SCROLL_WRAP_STYLE} margin: 0 0 2px;">
                                <div id="qnScroll" style="${SCROLL_STYLE}">
                                    <div id="quickNotesRow" style="display: flex; flex-wrap: wrap; gap: 6px;"></div>
                                </div>
                                <div id="qnScrollThumb" style="${THUMB_STYLE}"></div>
                            </div>
                        </div>
                        <div class="bm-page" data-page="1" style="flex: 0 0 50%; width: 50%; min-width: 0; display: flex; flex-direction: column; min-height: 0; box-sizing: border-box; padding-left: 8px;">
                            ${hint}
                            ${listHtml}
                        </div>
                    </div>
                </div>
            `;
        } else {
            html += (mode === 'delete' ? deleteHint : '') + listHtml;
        }

        const pending = working.filter(b => b.deleted).length;
        // Five buttons share the row, so side padding is trimmed and the
        // global 10px button margin (style.css) is dropped - it was dead space
        // under the row.
        // Smaller type (picker 15.98 / native 15.115): "Add note" was clipped at
        // the row's width in FLS. ⚙️ The size for the whole row. The pending
        // count after Save went in 15.99 / 15.116 - it never fit.
        const ROW_BTN = 'margin: 0 !important; min-width: 0; white-space: nowrap; padding-left: 2px !important; padding-right: 2px !important; font-size: 0.8rem !important; overflow: hidden; text-overflow: ellipsis; ';
        html += `
                <div class="file-operation-buttons" style="flex: 0 0 auto; display: flex; flex-direction: row; gap: 6px; margin: 0 !important; padding-top: 8px; background: #fff;">
                    <button type="button" id="saveBookmarksBtn" class="modal-btn modal-btn-primary" style="${ROW_BTN}flex: 1; background: #28a745;" title="${pending ? `${pending} to delete` : 'Save'}">Save</button>
                    ${hasPlayhead ? `<button type="button" id="addNoteBtn" class="modal-btn" style="${ROW_BTN}flex: 1.3; background: #007bff; color: #fff;">Add note</button>` : ''}
                    ${hasPlayhead ? `<button type="button" id="clearPicksBtn" class="modal-btn" title="Clear the picked notes" style="${ROW_BTN}flex: 1; background: #fd7e14; color: #fff;">Clear</button>` : ''}
                    <button type="button" id="deleteBookmarksBtn" class="modal-btn" style="${ROW_BTN}flex: 1; background: ${mode === 'delete' ? '#a71d2a' : '#dc3545'}; color: #fff;">Delete</button>
                    <button type="button" id="closeBookmarksBtn" class="modal-btn modal-btn-cancel" style="${ROW_BTN}flex: 1;">Close</button>
                </div>
                </form>
            </div>
        `;

        modal.innerHTML = html;

        const newNoteEl = modal.querySelector('#newBmNote');
        const railEl = modal.querySelector('#quickNotesRow');
        const previewEl = modal.querySelector('#bmNotePreview');
        const clearEl = modal.querySelector('#newBmClear');

        /** The note the picked keywords make: most popular first, ties in tap order. */
        const builtNote = () => picked
            .map((pn, i) => [pn, i])
            .sort((a, b) => (popOf(b[0]) - popOf(a[0])) || (a[1] - b[1]))
            .map(x => x[0])
            .join(' ');
        // What Save / the timestamp button save (picker 14.14 / native 14.22):
        // the picked notes, or - with nothing picked - whatever is typed in the
        // box, as a raw note. It is then mapped and split into keywords like
        // any other note (manage-data's rules).
        const typedNote = () => String(newNoteEl ? newNoteEl.value : newNote).trim().replace(/\s+/g, ' ');
        const noteToSave = () => builtNote() || typedNote();

        // What the rail is showing, by position - the pills carry an index.
        let resultItems = [];

        /**
         * The rail. Nothing typed: the picked keywords, then the top keywords by
         * popularity. Typing: a "+ word" pill for each typed word that is not a
         * keyword yet, the picked keywords, then EVERY keyword containing any typed
         * word - loose, like the NOTES filter - exact and prefix matches first,
         * popularity within that.
         */
        /** Child keywords of any parent notes in a list, in order, without repeats. */
        const childrenOf = (list) => {
            if (typeof window.scrayKeywordChildren !== 'function') return [];
            const out = [];
            list.forEach(k => window.scrayKeywordChildren(k).forEach(c => { if (!out.includes(c)) out.push(c); }));
            return out;
        };
        const isParentNote = (k) => typeof window.scrayKeywordIsParent === 'function' && window.scrayKeywordIsParent(k);

        const renderResults = () => {
            if (!railEl) return;
            const q = (newNoteEl ? newNoteEl.value : newNote).trim().toLowerCase();
            const terms = q ? q.split(/\s+/).filter(Boolean) : [];
            const pickedSet = new Set(picked);
            const items = [];
            if (terms.length) {
                const fresh = [];
                terms.forEach(t => {
                    // Tokenised the way a note's words become keywords, so what is
                    // offered is exactly what the saved note will file under.
                    const words = typeof window.scrayNoteAutoKeywords === 'function'
                        ? window.scrayNoteAutoKeywords(t) : [t];
                    words.forEach(w => {
                        if (!kwPop.has(w) && !pickedSet.has(w) && !fresh.includes(w)) fresh.push(w);
                    });
                });
                fresh.forEach(w => items.push({ word: w, fresh: true }));
                picked.forEach(pn => items.push({ word: pn, on: true }));
                const rank = (pn) => terms.includes(pn) ? 0 : terms.some(t => pn.startsWith(t)) ? 1 : 2;
                // A picked parent note's children come next (browse 13.64)...
                childrenOf(picked).forEach(pn => { if (!pickedSet.has(pn)) items.push({ word: pn }); });
                const shown = new Set(items.map(it => it.word));
                keywordsByPop
                    .filter(pn => !pickedSet.has(pn) && !shown.has(pn) && terms.some(t => pn.includes(t)))
                    .sort((a, b) => rank(a) - rank(b))
                    .forEach(pn => {
                        if (shown.has(pn)) return;
                        items.push({ word: pn }); shown.add(pn);
                        // ...and so do the children of a parent note the search found.
                        childrenOf([pn]).forEach(c => {
                            if (!pickedSet.has(c) && !shown.has(c)) { items.push({ word: c }); shown.add(c); }
                        });
                    });
            } else {
                picked.forEach(pn => items.push({ word: pn, on: true }));
                const shown = new Set(items.map(it => it.word));
                childrenOf(picked).forEach(pn => { if (!shown.has(pn)) { items.push({ word: pn }); shown.add(pn); } });
                keywordsByPop.filter(pn => !shown.has(pn)).slice(0, TOP_KEYWORDS)
                    .forEach(pn => items.push({ word: pn }));
            }
            resultItems = items;

            // No text selection or iOS callout: a hold on a pill pins it (native 15.169).
            const PILL = 'flex: 0 0 auto; width: auto; padding: 6px 10px; font-size: 0.69rem; margin: 0; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; ';
            railEl.innerHTML = items.length
                ? items.map((it, i) => {
                    const look = it.on ? 'background: #007bff; color: #fff; border: 1px solid #007bff;'
                        : it.fresh ? 'background: #fff; color: #1e7e34; border: 1px dashed #28a745;'
                        : '';
                    const parentNote = !it.fresh && isParentNote(it.word);
                    const pinnedNow = !it.fresh && !!quickPins && quickPins.has(it.word);
                    const title = (it.on ? 'Picked - tap to remove' : it.fresh ? 'New keyword - tap to add it'
                        : parentNote ? 'Parent note - tap to add' : 'Tap to add')
                        + (it.fresh || !quickPins ? '' : pinnedNow ? ' - hold to unpin' : ' - hold to pin to the top');
                    // Parent notes in bold (browse 13.64).
                    return `<button type="button" class="quick-note-btn modal-btn${it.on || it.fresh ? '' : ' modal-btn-secondary'}" data-ri="${i}" title="${title}" style="${PILL}${look}${parentNote ? ' font-weight: 700;' : ''}">${it.fresh ? '+ ' : ''}${pinnedNow ? '\u{1F4CC} ' : ''}${esc(it.word)}</button>`;
                }).join('')
                : '<span style="font-size: 0.72rem; color: #999;">No notes yet - type one to add it.</span>';

            if (previewEl) {
                const note = builtNote();
                previewEl.style.color = '#666';
                const typed = typedNote();
                previewEl.innerHTML = note
                    ? `Note: <b style="color: #333;">${esc(note)}</b>`
                    : typed
                    ? `Save saves: <b style="color: #333;">${esc(typed)}</b> - or tap notes to pick them`
                    : (terms.length ? 'Tap the notes this bookmark belongs under' : 'Tap a note to save it, or Add note to pick several');
            }
            if (clearEl) clearEl.style.display = q ? 'block' : 'none';
            modal.__sizeQuickNotes?.();
            modal.querySelector('#qnScroll')?.dispatchEvent(new Event('scroll'));
        };
        renderResults();
        // The first draw uses the pins held on this device; ask the server in the
        // background and redraw only if another device has changed them.
        if (quickPins) {
            quickPins.refresh().then(changed => {
                if (!changed || !modal.isConnected) return;
                keywordsByPop = orderKeywords();
                renderResults();
            });
        }

        // ---- the pager (13.152 / 13.150) -------------------------------
        // Follows the finger, rubber-bands past either end, and settles on
        // release: past a third of the width or a flick, it turns the page,
        // otherwise it springs back - the iPhone home screen's rules. Pointer
        // events with touch-action: pan-y, so a vertical drag is still the
        // scroller's and only a horizontal one ever reaches here.
        const pager = modal.querySelector('#bmPager');
        const track = modal.querySelector('#bmTrack');
        const tabBar = modal.querySelector('#bmTabBar');
        const PAGES = 2;
        // ⚙️ Settle time, its curve, how far a slow drag must go to turn the
        // page (share of the width), and how fast a flick must be (px/ms).
        const SNAP_MS = 320;
        const SNAP_EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
        const TURN_SHARE = 0.33;
        const FLICK_PX_MS = 0.35;

        const paintPage = (px, animate, ms) => {
            if (!track) return;
            const W = (pager && pager.clientWidth) || 1;
            const tr = animate ? `transform ${ms || SNAP_MS}ms ${SNAP_EASE}` : 'none';
            if (animate) void track.offsetWidth;      // start from where it is now
            track.style.transition = tr;
            track.style.transform = `translate3d(${px}px, 0, 0)`;
            if (tabBar) {
                tabBar.style.transition = tr;
                tabBar.style.transform = `translateX(${Math.max(0, Math.min(1, -px / W)) * 100}%)`;
            }
        };
        modal.__repaintPage = pager ? () => paintPage(-page * pager.clientWidth, false) : null;

        const goToPage = (n, opts = {}) => {
            if (!pager || !track) return;
            n = Math.max(0, Math.min(PAGES - 1, n));
            // Back on Add bookmark, swap and delete stand down - they are only
            // meaningful over the list. When the caller needs the new page's
            // controls straight away (Add note focuses the field, and iOS only
            // raises the keyboard inside the tap), redraw first and slide after.
            if (n === 0 && mode !== 'normal' && opts.now) {
                flushOpenEdit(false);
                mode = 'normal';
                renderContent();
                modal.__goToPage?.(0, { ms: opts.ms });
                return;
            }
            if (n === 1 && newNoteEl && document.activeElement === newNoteEl) newNoteEl.blur();
            page = n;
            paintPage(-n * pager.clientWidth, opts.animate !== false, opts.ms);
            modal.querySelectorAll('.bm-tab').forEach(b => {
                b.style.color = parseInt(b.dataset.page, 10) === n ? '#007bff' : '#888';
            });
            if (n === 0 && mode !== 'normal') {
                // Otherwise redraw once the list is off screen, so nothing jumps.
                const stamp = ++pageSeq;
                setTimeout(() => {
                    if (!modal.isConnected || myRender !== renderSeq || stamp !== pageSeq
                        || page !== 0 || mode === 'normal') return;
                    flushOpenEdit(false);
                    mode = 'normal';
                    renderContent();
                }, (opts.ms || SNAP_MS) + 40);
            }
        };
        modal.__goToPage = pager ? goToPage : null;

        if (pager && track) {
            let drag = null;
            let suppressClickUntil = 0;
            // iOS's own rubber band: resistance grows the further past the end.
            const rubber = (d, W) => (1 - 1 / ((d * 0.55 / W) + 1)) * W;

            pager.addEventListener('pointerdown', (e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX,
                         lastT: e.timeStamp, vx: 0, axis: null, W: pager.clientWidth || 1, off: -page * (pager.clientWidth || 1) };
            });
            const move = (e) => {
                if (!drag || e.pointerId !== drag.id) return;
                const dx = e.clientX - drag.x0;
                const dy = e.clientY - drag.y0;
                if (!drag.axis) {
                    // ⚙️ 8px of travel decides the axis, and it holds for the gesture.
                    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                    drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
                    if (drag.axis === 'x') {
                        try { pager.setPointerCapture(e.pointerId); } catch (_) {}
                        // A mouse drag over text starts a selection, and dragging a
                        // selection is a native drag-and-drop - which cancels the
                        // pointer. So no selecting while the pages are moving.
                        pager.style.userSelect = pager.style.webkitUserSelect = 'none';
                        try { window.getSelection()?.removeAllRanges(); } catch (_) {}
                        // A field being typed in would otherwise keep the keyboard up mid-swipe.
                        if (document.activeElement && pager.contains(document.activeElement)) document.activeElement.blur();
                    }
                }
                if (drag.axis !== 'x') return;
                e.preventDefault();
                const dt = e.timeStamp - drag.lastT;
                if (dt > 0) drag.vx = 0.7 * ((e.clientX - drag.lastX) / dt) + 0.3 * drag.vx;
                drag.lastX = e.clientX;
                drag.lastT = e.timeStamp;
                const min = -(PAGES - 1) * drag.W;
                let off = -page * drag.W + dx;
                if (off > 0) off = rubber(off, drag.W);
                else if (off < min) off = min - rubber(min - off, drag.W);
                drag.off = off;
                paintPage(off, false);
            };
            const end = (e, cancelled) => {
                if (!drag || e.pointerId !== drag.id) return;
                const d = drag;
                drag = null;
                if (d.axis !== 'x') return;
                pager.style.userSelect = pager.style.webkitUserSelect = '';
                suppressClickUntil = Date.now() + 400;
                const dx = d.lastX - d.x0;
                // A pause at the end of a drag is not a flick.
                const vx = (e.timeStamp - d.lastT) > 80 ? 0 : d.vx;
                let target = page;
                if (!cancelled) {
                    if (dx < -d.W * TURN_SHARE || vx < -FLICK_PX_MS) target = page + 1;
                    else if (dx > d.W * TURN_SHARE || vx > FLICK_PX_MS) target = page - 1;
                }
                target = Math.max(0, Math.min(PAGES - 1, target));
                // A fast flick settles faster, the way a thrown page does.
                const remaining = Math.abs(-target * d.W - d.off);
                const ms = Math.abs(vx) > 0.3
                    ? Math.max(160, Math.min(SNAP_MS, (remaining / Math.abs(vx)) * 1.2))
                    : SNAP_MS;
                goToPage(target, { ms });
            };
            pager.addEventListener('pointermove', move, { passive: false });
            pager.addEventListener('dragstart', (e) => e.preventDefault());
            pager.addEventListener('pointerup', (e) => end(e, false));
            pager.addEventListener('pointercancel', (e) => end(e, true));
            // WKWebView belt and braces: once a drag is horizontal, the page
            // must not scroll under it.
            pager.addEventListener('touchmove', (e) => {
                if (drag && drag.axis === 'x' && e.cancelable) e.preventDefault();
            }, { passive: false });
            // The tap that ends a swipe is not a tap on whatever is under it.
            pager.addEventListener('click', (e) => {
                if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
            }, true);

            modal.querySelectorAll('.bm-tab').forEach(b => b.addEventListener('click', (e) => {
                e.stopPropagation();
                goToPage(parseInt(b.dataset.page, 10), { now: true });
            }));
        }

        // Hand-drawn scroll thumbs - see SCROLL_WRAP_STYLE. There are two
        // independent scrollers now, so this is a factory rather than a
        // one-off. The quick-note rail is absent when the video has no tags,
        // hence the null-tolerance.
        const wireScrollThumb = (scrollId, thumbId) => {
            const scroller = modal.querySelector('#' + scrollId);
            const thumb = modal.querySelector('#' + thumbId);
            const update = () => {
                if (!scroller || !thumb) return;
                const { scrollTop, scrollHeight, clientHeight } = scroller;
                const overflowing = scrollHeight > clientHeight + 1;
                thumb.style.display = overflowing ? 'block' : 'none';
                if (overflowing) {
                    thumb.style.height = Math.max(24, clientHeight * clientHeight / scrollHeight) + 'px';
                    thumb.style.top = (scrollTop * clientHeight / scrollHeight) + 'px';
                }
            };
            scroller?.addEventListener('scroll', update, { passive: true });
            update();
        };
        // The 60/40 split, resolved against real geometry. The two wraps are
        // the only flexible children of the form, so whatever they measure
        // between them IS the space available to divide - no need to guess at
        // the height of the header, the new-bookmark row or the button strip.
        // Runs before the thumbs are wired so they measure the settled sizes.
        // One scroller per page now, so there is no longer a split to size.
        modal.__sizeQuickNotes = null;

        wireScrollThumb('bmScroll', 'bmScrollThumb');
        wireScrollThumb('qnScroll', 'qnScrollThumb');

        // Blur fires before click, so a re-render here would swap the Save
        // button out from under the tap that caused the blur and swallow it.
        // Staging the value without redrawing keeps the button alive; every
        // other handler flushes first, so nothing reads a stale note.
        const flushOpenEdit = (rerender) => {
            const el = modal.querySelector('.bm-note-edit');
            if (el) {
                const idx = parseInt(el.dataset.index, 10);
                if (working[idx]) working[idx].note = el.value.trim();
                editingIndex = null;
            }
            if (newNoteEl) newNote = newNoteEl.value;
            if (rerender) renderContent();
        };

        const setMode = (next) => {
            flushOpenEdit(false);
            mode = (mode === next) ? 'normal' : next;
            renderContent();
        };

        // Enter in a text field must not submit-and-reload; route it to Save.
        modal.querySelector('#bookmarksForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            modal.querySelector('#saveBookmarksBtn')?.click();
        });

        newNoteEl?.addEventListener('input', () => {
            newNote = newNoteEl.value;
            renderResults();
        });

        // Whether the note field is being typed in: tapped, typed in, or opened
        // with Add note. Read at the PRESS of a pill, because on a phone the tap
        // takes focus off the field before the click lands - and a pill tapped
        // while typing gives focus straight back, so the keyboard stays up.
        // The auto-focus on opening deliberately doesn't count.
        let noteFieldActive = false;
        const focusNoteField = () => {
            if (!newNoteEl) return;
            noteFieldActive = true;
            // preventScroll: WebKit scrolls the page, not the panel, and
            // inflates visualViewport.offsetTop.
            newNoteEl.focus({ preventScroll: true });
            const end = newNoteEl.value.length;
            try { newNoteEl.setSelectionRange(end, end); } catch (_) {}
        };
        if (newNoteEl) {
            ['touchstart', 'mousedown', 'input'].forEach(type => {
                newNoteEl.addEventListener(type, () => { noteFieldActive = true; }, { passive: true });
            });
            // A tap on the field opens it exactly as Add note does. Left to
            // itself, iOS focuses with its own scroll-into-view, which shifts
            // the page and so the panel's keyboard maths - the field tapped
            // showed a different amount of the rail from Add note. Only a
            // tap that arrives unfocused is taken over: once the field has
            // focus, taps are left alone so the caret can still be placed.
            let fieldTap = null;
            newNoteEl.addEventListener('touchstart', (e) => {
                const t = e.touches[0];
                fieldTap = document.activeElement !== newNoteEl && t ? { x: t.clientX, y: t.clientY } : null;
            }, { passive: true });
            newNoteEl.addEventListener('touchend', (e) => {
                const start = fieldTap;
                fieldTap = null;
                const t = e.changedTouches[0];
                if (!start || !t || Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10) return;
                e.preventDefault();
                focusNoteField();
            });
            newNoteEl.addEventListener('blur', () => { noteFieldActive = false; });
            // Return picks the first pill that is not picked yet - usually the
            // "+ word" or the exact match - rather than saving. With nothing
            // left to pick it falls through to Save, as before.
            newNoteEl.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                const next = newNoteEl.value.trim() && resultItems.find(it => !it.on);
                if (!next) return;
                e.preventDefault();
                picked.push(next.word);
                renderResults();
            });
        }

        modal.__focusNoteField = focusNoteField;

        clearEl?.addEventListener('mousedown', (e) => e.preventDefault());
        clearEl?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (newNoteEl) newNoteEl.value = '';
            newNote = '';
            renderResults();
            focusNoteField();
        });

        // Picking and unpicking. Delegated: renderResults replaces the pills.
        if (railEl) {
            // HOLD a note to pin it to the top of the rail, hold it again to
            // unpin (native 15.169). The list is kept on the server, so every
            // device and both apps agree. A hold that fires is not also a tap:
            // the click that follows its release is swallowed, so it never saves
            // or picks. Moving more than HOLD_SLOP px first is a scroll or a swipe
            // of the pages, not a hold. Fresh "+ word" pills are not keywords yet,
            // so they can't be pinned.
            const HOLD_MS = 550;       // ⚙️ how long a press counts as a hold
            const HOLD_SLOP = 10;      // ⚙️ px of travel that cancels it
            let hold = null;
            let holdSuppressClick = false;
            const holdEnd = () => {
                if (hold) { clearTimeout(hold.timer); hold = null; }
                document.removeEventListener('pointermove', holdMove, true);
                document.removeEventListener('pointerup', holdEnd, true);
                document.removeEventListener('pointercancel', holdEnd, true);
            };
            // On the document, in the capture phase: the pager takes pointer
            // capture once a swipe turns horizontal, and after that the rail
            // stops hearing the moves.
            function holdMove(e) {
                if (!hold || e.pointerId !== hold.id) return;
                if (Math.abs(e.clientX - hold.x) > HOLD_SLOP || Math.abs(e.clientY - hold.y) > HOLD_SLOP) holdEnd();
            }
            railEl.addEventListener('pointerdown', (e) => {
                holdSuppressClick = false;
                holdEnd();
                if (!quickPins) return;
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                const btn = e.target.closest('.quick-note-btn');
                if (!btn) return;
                const it = resultItems[parseInt(btn.dataset.ri, 10)];
                if (!it || it.fresh) return;
                const word = it.word;
                hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
                    holdEnd();
                    holdSuppressClick = true;
                    try { if (navigator.vibrate) navigator.vibrate(15); } catch (_) {}
                    const pin = !quickPins.has(word);
                    // set() changes the list before it first waits, so the rail
                    // can be redrawn in the new order straight away.
                    const saved = quickPins.set(word, pin);
                    keywordsByPop = orderKeywords();
                    renderResults();
                    saved.then(ok => {
                        if (ok) return;
                        // The server didn't take it: set() has put the list back.
                        if (typeof window.showScoreConfirmation === 'function') {
                            window.showScoreConfirmation('\u274C Could not save the pin', '#f44336');
                        }
                        keywordsByPop = orderKeywords();
                        if (modal.isConnected) renderResults();
                    });
                }, HOLD_MS) };
                document.addEventListener('pointermove', holdMove, true);
                document.addEventListener('pointerup', holdEnd, true);
                document.addEventListener('pointercancel', holdEnd, true);
            });
            // No text-selection callout or context menu on a held pill.
            railEl.addEventListener('contextmenu', (e) => {
                if (e.target.closest('.quick-note-btn')) e.preventDefault();
            });
            let pressedWhileTyping = false;
            const railPress = (e) => {
                if (!e.target.closest('.quick-note-btn')) return;
                pressedWhileTyping = noteFieldActive && document.activeElement === newNoteEl;
                if (pressedWhileTyping && e.type === 'mousedown') e.preventDefault();
            };
            railEl.addEventListener('touchstart', railPress, { passive: true });
            railEl.addEventListener('mousedown', railPress);
            railEl.addEventListener('click', (e) => {
                const btn = e.target.closest('.quick-note-btn');
                if (!btn) return;
                e.stopPropagation();
                // The release of a hold that pinned or unpinned is not a tap.
                if (holdSuppressClick) { holdSuppressClick = false; e.preventDefault(); return; }
                const it = resultItems[parseInt(btn.dataset.ri, 10)];
                if (!it) return;
                const typing = pressedWhileTyping || (noteFieldActive && document.activeElement === newNoteEl);
                pressedWhileTyping = false;
                const at = picked.indexOf(it.word);
                // One tap saves: outside Add note, an unpicked note is
                // the whole bookmark - it saves and the modal closes. Picking
                // several needs Add note (or the field tapped) first; once
                // something is picked the rail stays in picking mode even if
                // the keyboard goes away, so a stray tap never saves half a
                // note. Swap and delete only ever pick, as they wait on a row.
                if (mode === 'normal' && !typing && !picked.length && at === -1) {
                    flushOpenEdit(false);
                    commitAndClose({ time: newTime, note: it.word });
                    return;
                }
                if (at === -1) picked.push(it.word); else picked.splice(at, 1);
                renderResults();
                if (typing) focusNoteField();
            });
        }

        // The timestamp on the new-bookmark row is the "commit this one now"
        // button: the notes picked so far, or none at all.
        modal.querySelector('#newBmTimeBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            flushOpenEdit(false);
            commitAndClose({ time: newTime, note: noteToSave() });
        });

        modal.querySelector('#swapBmBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            setMode('swap');
            // The bookmarks to swap with are on the other page.
            if (mode === 'swap') modal.__goToPage?.(1);
        });

        // Add note: the field sits at the top of the panel, out of thumb reach,
        // and focusing inside the tap is what lets iOS raise the keyboard.
        modal.querySelector('#addNoteBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            flushOpenEdit(false);
            // From the bookmarks page, slide back to Add bookmark first. That may
            // redraw the modal, so the field is found again afterwards.
            if (page !== 0) modal.__goToPage?.(0, { now: true });
            (modal.__focusNoteField || focusNoteField)();
        });

        // Clear: drops the picked notes, and nothing else - typed text has its
        // own x. Read "typing" at the press, like the pills, so a clear while
        // picking keeps the keyboard up.
        const clearBtn = modal.querySelector('#clearPicksBtn');
        if (clearBtn) {
            let clearWhileTyping = false;
            const clearPress = (e) => {
                clearWhileTyping = noteFieldActive && document.activeElement === newNoteEl;
                if (clearWhileTyping && e.type === 'mousedown') e.preventDefault();
            };
            clearBtn.addEventListener('touchstart', clearPress, { passive: true });
            clearBtn.addEventListener('mousedown', clearPress);
            clearBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const typing = clearWhileTyping || (noteFieldActive && document.activeElement === newNoteEl);
                clearWhileTyping = false;
                picked = [];
                renderResults();
                if (typing) focusNoteField();
            });
        }

        // Delete all (picker 13.157 / native 13.155): marks every bookmark, as if each had been tapped;
        // Save still does the deleting. Pressed again with all marked, it
        // unmarks them.
        modal.querySelector('#bmDeleteAll')?.addEventListener('click', (e) => {
            e.stopPropagation();
            flushOpenEdit(false);
            const mark = !working.every(b => b.deleted);
            working.forEach(b => { b.deleted = mark; });
            renderContent();
        });

        modal.querySelector('#deleteBookmarksBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            setMode('delete');
            if (mode === 'delete') modal.__goToPage?.(1);
        });

        // One handler for both halves of a row: which half was tapped only
        // matters in normal mode. In swap and delete the whole row is the
        // target, which is what the recolouring is telling you.
        const rowAction = (idx, half) => {
            flushOpenEdit(false);
            if (mode === 'swap') {
                if (!hasPlayhead) return;
                const target = working[idx];
                working.splice(idx, 1);
                commitAndClose({ time: newTime, note: target.note });
                return;
            }
            if (mode === 'delete') {
                working[idx].deleted = !working[idx].deleted;
                renderContent();
                return;
            }
            if (half === 'time') {
                jumpTo(working[idx].time);
            } else {
                editingIndex = idx;
                renderContent();
            }
        };

        // While a new note is being typed, tapping an existing bookmark - either
        // half - adds that bookmark's note to it instead of jumping or opening
        // the row (13.50), the same as a quick note. "Typing" is read at the
        // press, for the reason given at the quick notes below.
        const typingNewNote = () => mode === 'normal' && noteFieldActive
            && !!newNoteEl && document.activeElement === newNoteEl;
        modal.querySelectorAll('.bm-jump, .bm-note-btn').forEach(btn => {
            let pressedWhileTyping = false;
            const press = (e) => {
                pressedWhileTyping = typingNewNote();
                if (pressedWhileTyping && e.type === 'mousedown') e.preventDefault();
            };
            btn.addEventListener('touchstart', press, { passive: true });
            btn.addEventListener('mousedown', press);
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.index, 10);
                const typing = pressedWhileTyping || typingNewNote();
                pressedWhileTyping = false;
                if (typing && newNoteEl) {
                    // Its keywords join the picks, the way its note used to
                    // join the typed text.
                    const text = working[idx] && !working[idx].deleted ? (working[idx].note || '').trim() : '';
                    if (text && typeof window.scrayNoteKeywords === 'function') {
                        window.scrayNoteKeywords(text).forEach(pn => { if (!picked.includes(pn)) picked.push(pn); });
                        renderResults();
                    }
                    focusNoteField();
                    return;
                }
                rowAction(idx, btn.classList.contains('bm-jump') ? 'time' : 'note');
            });
        });

        const editEl = modal.querySelector('.bm-note-edit');
        if (editEl) {
            // preventScroll stops WebKit's own "scroll the focused input into
            // view" - it acts on the page, not on #bmScroll, and was the
            // thing inflating visualViewport.offsetTop and over-pushing the
            // modal. applyKeyboardInset() does our own version below, scoped
            // to #bmScroll, once the keyboard has finished opening.
            editEl.focus({ preventScroll: true });
            // The rail's rename left a stand-in box holding the keyboard up
            // (player.js renameInModal); focus has now moved here, so it goes.
            // Put the caret at the end of the name.
            const kbProxy = document.getElementById('scrayKbProxy');
            if (kbProxy) {
                kbProxy.remove();
                const end = editEl.value.length;
                try { editEl.setSelectionRange(end, end); } catch (_) {}
            }
            // Attached before the Enter handler below so it is registered
            // first and can stopImmediatePropagation on the keystroke that
            // picks a suggestion, instead of that keystroke saving the row.
            window.scrayAttachNoteAutocomplete?.(editEl, () => allNotes);
            editEl.addEventListener('blur', () => flushOpenEdit(false));
            editEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); flushOpenEdit(true); }
            });
        }

        // Save commits the picked notes. A single quick note saves itself
        // from the rail (see the rail's click handler above).
        modal.querySelector('#saveBookmarksBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            flushOpenEdit(false);
            // Typed but nothing picked: the typed text is saved as the note
            // (picker 14.14 / native 14.22) - it used to be refused.
            const note = hasPlayhead ? noteToSave() : '';
            commitAndClose(note ? { time: newTime, note } : null);
        });

        modal.querySelector('#closeBookmarksBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            modal.remove();
        });

        if (autoAddTimestamp && hasPlayhead && newNoteEl && mode === 'normal' && editingIndex === null) {
            // preventScroll: in MPB the page scrolls, and a focus that scrolls
            // it is where the keyboard maths above goes wrong.
            newNoteEl.focus({ preventScroll: true });
            autoAddTimestamp = false;
        }

        // innerHTML was just replaced, so the panel is a new node - re-apply.
        applyKeyboardInset();
    };

    renderContent();
}

async function saveBookmarks(video, existingTooltip = null) {
    if (typeof updateVideoInMemory === 'function') {
        updateVideoInMemory(video.oneDriveId, { bookmarks: video.bookmarks });
    }

    // The single choke point for bookmark changes - both the modal commit and
    // the stash import land here - so this is the one place that needs to
    // repaint the BM buttons. Runs before the awaits below so the button
    // flips immediately rather than after the DB round trip.
    if (typeof window.scrayRefreshBookmarkButtons === 'function') {
        window.scrayRefreshBookmarkButtons(video);
    }
    if (typeof updateVideoInDB === 'function') {
        await updateVideoInDB(video.oneDriveId, { bookmarks: video.bookmarks });
    }
    
    // Refresh progress bar markers if this is the currently playing video
    if (window.currentPlayingVideo && window.currentPlayingVideo.oneDriveId === video.oneDriveId) {
        window.currentPlayingVideo.bookmarks = video.bookmarks;
        if (typeof window.renderBookmarkMarkers === 'function') {
            window.renderBookmarkMarkers();
        }
    }
    // saveVideoMeta() pushed to the bookmarks table on the way through, so by
    // here the write has already reached the server.
    // Two different tooltip implementations reach this point. The FLS one
    // (showRotatedPlayerConfirmation, in player.js) fades via inline
    // style.opacity and lives inside the rotated container; the portrait one
    // fades via a .show class on body. Closing one with the other's helper
    // leaves it on screen, which is what stranded the FLS "Saving..." message.
    if (existingTooltip) {
        const msg = `${video.bookmarks.length} bookmark${video.bookmarks.length === 1 ? '' : 's'} saved`;
        const isRotated = existingTooltip.classList?.contains('rotated-player-confirmation-tooltip');

        if (isRotated && typeof window.updateRotatedPlayerConfirmation === 'function') {
            window.updateRotatedPlayerConfirmation(existingTooltip, msg, '#28a745');
            window.closeRotatedPlayerConfirmation?.(existingTooltip);
        } else if (typeof window.updateBookmarkConfirmation === 'function') {
            window.updateBookmarkConfirmation(existingTooltip, msg, '#28a745');
            window.closeBookmarkConfirmation?.(existingTooltip);
        }

        // Last-resort reaper. A persist tooltip has nothing else that will
        // ever remove it, so never let a missing helper strand one on screen.
        setTimeout(() => existingTooltip.remove(), 4000);
    }
}
// Export functions globally
window.showBookmarksModal = showBookmarksModal;
window.saveBookmarks = saveBookmarks;

/**
 * Stash lookup for one video: fingerprint, identify, fetch markers, offer them.
 *
 * Metadata is read-only. Only timestamps get an Add button, and nothing is
 * written until you press it - the whole point of the on-demand design is that
 * triage happens here rather than leaving suggested rows in the database.
 */
async function showStashModal(video, openOpts) {
    // openOpts.performer (13.163 / 13.162): open straight onto that performer's
    // profile in the navigator - the list rows' purple names ask for this.
    document.getElementById('stashModal')?.remove();
    if (window.plyrPlayer && !window.plyrPlayer.paused) window.plyrPlayer.pause();

    const esc = (s) => String(s ?? '').replace(/[&<>"]/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const clock = (ms) => {
        const t = Math.max(0, Math.round(ms / 1000));
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        return (h ? h + ':' + String(m).padStart(2, '0') : String(m))
             + ':' + String(s).padStart(2, '0');
    };

    // Seed for the search-term builder in the not-found panel. Separators are
    // deliberately KEPT here - the word-selector needs them to break on, and it
    // renders them greyed out for context. Only the extension and the usual
    // encode noise come out, because neither is ever a useful search term.
    const searchSeed = String(video.filename || '')
        .replace(/\.[^.]+$/, '')
        .replace(/\b(?:\d{3,4}p|4k|x26[45]|h26[45]|hevc|aac|web-?dl|webrip|hdrip|bluray|xxx)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    // What the "Filename" button searches for (13.162/13.161): just the words.
    // CamelCase is split, every separator that isn't a space (_ - . and the
    // rest) becomes one, and resolution / fps noise goes - the same cleaning
    // bulk-stash's de-Camel does, from scray-stash-nav.js.
    const searchFullName = window.scrayStashNav
        ? window.scrayStashNav.words(video.filename || '')
        : String(video.filename || '').replace(/\.[^.]+$/, '').replace(/[_.\-]+/g, ' ').trim();

    const stashSearchUrl = (term) =>
        'https://stashdb.org/search?q=' + encodeURIComponent(String(term || '').trim());

    // In Native this hands the URL to ScrayBrowser so it joins the same tab
    // list and cookie jar as the Picker/DB buttons. Everywhere else it is a
    // plain new tab.
    const openNative = (url) => {
        if (window.ScrayBridge && window.ScrayBridge.openBrowser) {
            window.ScrayBridge.openBrowser(url)
                .catch(err => console.error('[stash] openBrowser failed:', err));
        } else {
            window.open(url, '_blank');
        }
    };

    const modal = document.createElement('div');
    modal.className = 'basket-json-modal';
    modal.id = 'stashModal';
    // Same opt-outs as the bookmarks modal: FLS rotates this class and the
    // fullscreen player outranks the default overlay z-index.
    modal.style.cssText = 'transform:none;padding:0;z-index:2147483647;';
    modal.innerHTML =
        // Flex column with overflow:hidden, which is what moves the scroll off
        // the card and onto #stashBody. The base class sets max-height:90vh
        // AND overflow-y:auto, so without this the button row is just more
        // content and scrolls away with everything else. 82vh rather than 90
        // so the card reads as a panel with a floor rather than a full-height
        // sheet. ⚙️ Nudge that if the footer sits too high or too low.
        '<div class="basket-json-modal-content" style="transform:none;max-width:640px;' +
             'max-height:82vh;display:flex;flex-direction:column;overflow:hidden;">' +
          // Generic until the first load lands (13.189): the modal may be on its
          // way to a performer profile, where a lookup heading and the
          // timestamp buttons mean nothing.
          '<h3 style="margin-top:0;flex:0 0 auto;">Stash</h3>' +
          // min-height:0 is load-bearing: a flex item's default min-height is
          // auto, which refuses to shrink below its content and would push the
          // footer back out of view no matter what overflow says.
          '<div id="stashBody" style="flex:1 1 auto;min-height:0;overflow-y:auto;' +
               '-webkit-overflow-scrolling:touch;">Loading&hellip;</div>' +
          '<div id="stashFooter" style="display:flex;gap:8px;margin-top:14px;flex:0 0 auto;">' +
            '<button id="stashAddBtn" class="modal-btn modal-btn-primary" ' +
                    'style="flex:1;background:#28a745;display:none;" disabled>Add timestamps</button>' +
            '<button id="stashRecheckBtn" class="modal-btn modal-btn-secondary" style="display:none;">Re-check</button>' +
            '<button id="stashCloseBtn" class="modal-btn modal-btn-cancel">Close</button>' +
          '</div>' +
        '</div>';
    document.body.appendChild(modal);

    // 🎯 Stash hunt (picker 15.23 / native 15.32): its bar under the heading,
    // told when a load finds a match and when the modal closes. Also when the
    // modal is reopened for the hunt's file some other way (TinEye's Search).
    const hunt = (openOpts && openOpts.hunt)
        || (window.scrayStashHunt && window.scrayStashHunt.optsFor(video)) || null;
    if (hunt) {
        try { hunt.mount(modal); } catch (e) { console.error('[stash] hunt bar failed:', e); }
    }

    const body      = modal.querySelector('#stashBody');
    const addBtn    = modal.querySelector('#stashAddBtn');
    const recheckBtn = modal.querySelector('#stashRecheckBtn');
    // The lookup's own buttons only while its panel is on screen (13.189).
    // Hidden during every load; the editor and the navigator hide and restore
    // them themselves, so this stays out of the way while either is open.
    const lookupButtons = (show) => {
        if (navCtl || editCtl) return;
        addBtn.style.display = show ? '' : 'none';
        recheckBtn.style.display = show ? '' : 'none';
    };
    const close     = () => {
        window.scrayStashUrlFromBrowser = null;
        modal.remove();
        if (hunt) { try { hunt.closed(modal); } catch (e) { /* hunt already over */ } }
    };
    modal.querySelector('#stashCloseBtn').addEventListener('click', close);
    // While the details form is open a stray tap on the backdrop would throw
    // away everything typed, so only Cancel (or Save) leaves it.
    let editCtl = null;
    let navCtl = null;
    // Not in a hunt either: a stray tap beside the card would end it.
    modal.addEventListener('click', (e) => { if (e.target === modal && !editCtl && !navCtl && !hunt) close(); });

    // Whether the last load() found a match. The rename offer below only
    // fires on the change from unmatched to matched.
    let matchedNow = false;
    // The scene the last load() found - the hunt keeps its studio (picker 15.26 / native 15.35).
    let huntScene = null;
    let matchedStashId = '';
    // A note from the step that caused the next load(), shown once at the
    // top of what it draws - a submit's "stored locally" otherwise vanished
    // with the panel it was written into.
    let flashNote = '';

    let markers = [];

    const refreshAddBtn = () => {
        const n = modal.querySelectorAll('.stash-mk:checked').length;
        addBtn.disabled = n === 0;
        addBtn.textContent = n ? `Add ${n} timestamp${n === 1 ? '' : 's'}` : 'Add timestamps';
    };

    // Hand-entered details and StashDB corrections (13.63), from
    // scray-stash-edit.js. The form borrows the body and the footer: Cancel
    // puts back exactly what was there, listeners and ticked boxes included;
    // Save reloads, so what is shown is what the server now holds.
    const openEditor = () => {
        if (editCtl) return;
        if (!window.scrayStashEdit) {
            console.error('[stash] scray-stash-edit.js is not loaded');
            return;
        }
        const footer   = modal.querySelector('#stashFooter');
        const heading  = modal.querySelector('h3');
        const defaults = [...footer.children];
        const kept     = [...body.childNodes];
        const scrollWas = body.scrollTop;
        defaults.forEach(b => { b.dataset.sseDisplay = b.style.display; b.style.display = 'none'; });
        body.replaceChildren();
        body.scrollTop = 0;
        heading.textContent = 'Stash details';
        const wasUnmatched = !matchedNow;
        editCtl = window.scrayStashEdit.open({
            host: body,
            actions: footer,
            overlay: modal,
            video,
            videoKey: video.videoKey || window.scrayVideoKey(video.filename),
            onDone: (saved) => {
                editCtl = null;
                defaults.forEach(b => { b.style.display = b.dataset.sseDisplay || ''; });
                heading.textContent = 'Stash lookup';
                if (saved) {
                    if (saved.summary) flashNote = saved.summary;
                    load(false).then(() => { if (wasUnmatched && matchedNow) offerRename(); });
                    return;
                }
                body.replaceChildren(...kept);
                body.scrollTop = scrollWas;
            }
        });
    };

    // ---- in-modal StashDB navigator (13.162 / 13.161) --------------------
    // scray-stash-nav.js. Like the editor it borrows the body, the footer and
    // the heading, and Back puts the lookup panel back exactly as it was.
    const openNav = (start, canAccept) => {
        if (navCtl || editCtl) return;
        if (!window.scrayStashNav) {
            console.error('[stash] scray-stash-nav.js is not loaded');
            return;
        }
        const footer  = modal.querySelector('#stashFooter');
        const heading = modal.querySelector('h3');
        const kept    = [...body.childNodes];
        const scrollWas = body.scrollTop;
        const wasUnmatched = !matchedNow;
        body.replaceChildren();
        navCtl = window.scrayStashNav.open({
            host: body,
            actions: footer,
            heading,
            video,
            videoKey: video.videoKey || window.scrayVideoKey(video.filename),
            canAccept: !!canAccept,
            start,
            openExternal: openNative,
            onAccept: (stashId) => attachScene(stashId),
            // Take studio/performers (picker 15.33 / native 15.42): into this
            // file's own details, no scene attached.
            onTake: window.scrayStashEdit && typeof window.scrayStashEdit.take === 'function'
                ? (want) => window.scrayStashEdit.take(video.videoKey || window.scrayVideoKey(video.filename), want, video)
                : null,
            onClose: close,
            onDone: (result) => {
                navCtl = null;
                if (!document.body.contains(modal)) return;
                if (result && result.accepted) {
                    afterAttach(result.response, wasUnmatched);
                    return;
                }
                if (result && result.taken) {
                    // Same finish as a match: reload, names, S button, rename offer.
                    afterAttach({ note: result.taken.summary || '' }, wasUnmatched);
                    return;
                }
                body.replaceChildren(...kept);
                body.scrollTop = scrollWas;
            }
        });
    };

    // The details form from wherever the modal is (picker 15.29 / native 15.38):
    // the Stash hunt's ✏️ opens it straight over the navigator's search, which
    // closes first so the lookup panel is what Cancel comes back to.
    modal.scrayOpenDetails = () => {
        if (editCtl) return;
        if (navCtl) {
            if (navCtl.busy) return;
            navCtl.close();
        }
        openEditor();
    };

    // stash_submit for this file. Throws on failure, so each caller shows the
    // error where it was asked from.
    const attachScene = (val) => window.scrayApiCall('stash_submit', {
        method: 'POST',
        body: { video_key: video.videoKey || window.scrayVideoKey(video.filename), stash_id: val }
    });

    // After a scene is attached: reload the panel, bring the names and the S
    // button up to date, then offer the rename.
    const afterAttach = async (sRes, wasUnmatched) => {
        flashNote = sRes && sRes.note ? sRes.note : '';
        lastAttachNote = flashNote;
        // Deliberately load(false): the id is stored locally now, so this
        // works whether or not StashDB has reindexed yet.
        await load(false);

        // The server has just written stash_matches and stash_scenes, so this
        // file now HAS a studio/performer name - but every list on screen was
        // drawn from the cached name table and is still printing the filename.
        // Force the dictionary to re-fetch; its own refresh() repaints the
        // lists when the signature moves. The state fetch is the same idea for
        // the S button, whose signature has moved for the same reason.
        try {
            if (window.scrayStashNames) await window.scrayStashNames.refresh(true);
        } catch (e) { /* names stay stale; the lists still work */ }
        try {
            if (typeof window.scrayLoadStashState === 'function') {
                await window.scrayLoadStashState(true);
            }
        } catch (e) { /* button colour catches up on the next poll */ }

        if (wasUnmatched && matchedNow) offerRename();
    };

    // ⚙️ Rename after a match (13.162 / 13.161): an unmatched file that has
    // just been matched - by Accept, a pasted URL or details entered by hand -
    // opens the rename modal on top, so "Use suggested" can take the new
    // stash name straight away. Runs after the names refresh, which is what
    // the suggestion is built from. The Stash modal stays open underneath.
    // 13.189: the Stash modal no longer stays open underneath. The match is
    // done by now (stash_submit has already copied any timestamps into the
    // bookmarks), so it closes with a done pop-up and the rename is left on
    // its own. The pop-up goes up after the rename modal so it lands on top.
    const offerRename = () => {
        if (!document.body.contains(modal)) return;
        // Offered, not done (picker 14.30 / native 14.44). 13.189 closed this
        // modal and opened the rename one on top of it; now the modal stays
        // where it is - the scene that has just been attached is what you
        // want to read while deciding on a name - and a chip at the top of
        // the panel opens the rename when you ask for it.
        body.querySelector('#stashRenameOffer')?.remove();
        const offer = document.createElement('div');
        offer.id = 'stashRenameOffer';
        offer.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;' +
            'padding:7px 9px;border-radius:6px;background:#eaf7ee;border-left:3px solid #28a745;font-size:.82rem;';
        offer.innerHTML = '<span>Matched. Rename the file to suit?</span>' +
            '<button id="stashRenameNow" class="modal-btn modal-btn-secondary" ' +
            'style="flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;">&#9998; Rename too?</button>' +
            // Match more (picker 15.84 / native 15.102): after a match made here
            // rather than in a Stash hunt, straight on to the hunt's unmatched
            // files. scray-stash-hunt.js starts it from any .ssn-hunt-go tap,
            // and closes this modal first.
            (!hunt && window.scrayStashHunt
                ? '<button type="button" class="ssn-hunt-go modal-btn" title="Stash hunt: unmatched files, one at a time" ' +
                  'style="flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;font-weight:700;' +
                  'background:#6f42c1;border-color:#6f42c1;color:#fff;">&#127919; Match more</button>'
                : '');
        body.prepend(offer);
        body.scrollTop = 0;
        // In a Stash hunt (picker 15.38 / native 15.47): two taps, and the file
        // takes its suggested name there and then - no rename modal. Without a
        // suggestion it opens the modal as before.
        const huntSug = hunt && window.scrayCleanNameSuggestion ? window.scrayCleanNameSuggestion(video) : null;
        // ✎ Edit name beside it (picker 15.92 / native 15.109): the rename
        // modal on top, to change the name by hand - Use suggested is in there
        // too. The hunt's list follows if the name changes.
        if (huntSug) {
            const eb = document.createElement('button');
            eb.type = 'button';
            eb.id = 'stashRenameEdit';
            eb.className = 'modal-btn modal-btn-secondary';
            eb.style.cssText = 'flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;';
            eb.innerHTML = '&#9998; Edit name';
            offer.querySelector('#stashRenameNow').after(eb);
            eb.addEventListener('click', async () => {
                if (typeof window.showRenameModal !== 'function') return;
                const before = video.filename;
                const keyBefore = video.videoKey || window.scrayVideoKey(video.filename);
                try {
                    await window.showRenameModal(video, { zIndex: 2147483647 });
                } catch (e) {
                    console.error('[stash] rename modal failed:', e);
                    return;
                }
                const rm = document.getElementById('renameInput')?.closest('.basket-json-modal');
                const watch = setInterval(() => {
                    if (rm && rm.isConnected) return;
                    clearInterval(watch);
                    if (video.filename === before) return;
                    offer.remove();
                    if (typeof hunt.renamed === 'function') {
                        try { hunt.renamed(video, keyBefore); } catch (e) { /* the list keeps the old name */ }
                    }
                }, 400);
            });
        }
        // Without the parent (native 15.161): its own button and its own two taps,
        // the name it would give shown before the second.
        const huntNp = (() => {
            if (!hunt || !window.scrayCleanNameNoParent || !window.scrayCleanNameDiffers) return null;
            return window.scrayCleanNameDiffers(window.scrayCleanNameNoParent(video), video.filename);
        })();
        if (huntNp) {
            const nb = document.createElement('button');
            nb.type = 'button';
            nb.id = 'stashRenameNowNp';
            nb.className = 'modal-btn modal-btn-secondary';
            nb.style.cssText = 'flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;';
            const npIdle = () => { nb.innerHTML = '&#9998; \u2212 parent'; nb.style.background = ''; nb.style.color = ''; };
            npIdle();
            (offer.querySelector('#stashRenameEdit') || offer.querySelector('#stashRenameNow')).after(nb);
            let npArm = null;
            nb.addEventListener('click', async () => {
                if (typeof window.showRenameModal !== 'function' || nb.disabled) return;
                if (!npArm) {
                    nb.textContent = 'Tap again to rename: ' + huntNp;
                    nb.style.whiteSpace = 'normal';
                    nb.style.background = '#6f42c1';
                    nb.style.color = '#fff';
                    npArm = setTimeout(() => { npArm = null; npIdle(); }, 3000);
                    return;
                }
                clearTimeout(npArm);
                npArm = null;
                nb.disabled = true;
                nb.textContent = 'Renaming\u2026';
                const keyBefore = video.videoKey || window.scrayVideoKey(video.filename);
                try {
                    const res = await window.showRenameModal(video, { auto: 'suggested', noParent: true });
                    if (res && res.ok) {
                        offer.remove();
                        if (typeof hunt.renamed === 'function') {
                            try { hunt.renamed(video, keyBefore); } catch (e) { /* the list keeps the old name */ }
                        }
                        return;
                    }
                } catch (e) {
                    console.error('[stash] rename without the parent failed:', e);
                }
                nb.disabled = false;
                npIdle();
            });
        }
        let renArm = null;
        const renIdle = (b) => { b.innerHTML = '&#9998; Rename too?'; b.style.background = ''; b.style.color = ''; };
        offer.querySelector('#stashRenameNow').addEventListener('click', async () => {
            if (typeof window.showRenameModal !== 'function') return;
            const rb = offer.querySelector('#stashRenameNow');
            if (huntSug && rb) {
                if (rb.disabled) return;
                if (!renArm) {
                    rb.textContent = 'Tap again to rename: ' + huntSug;
                    rb.style.whiteSpace = 'normal';
                    rb.style.background = '#6f42c1';
                    rb.style.color = '#fff';
                    renArm = setTimeout(() => { renArm = null; renIdle(rb); }, 3000);
                    return;
                }
                clearTimeout(renArm);
                renArm = null;
                rb.disabled = true;
                rb.textContent = 'Renaming…';
                const keyBefore = video.videoKey || window.scrayVideoKey(video.filename);
                try {
                    const res = await window.showRenameModal(video, { auto: 'suggested' });
                    if (res && res.ok) {
                        offer.remove();
                        if (typeof hunt.renamed === 'function') {
                            try { hunt.renamed(video, keyBefore); } catch (e) { /* the list keeps the old name */ }
                        }
                        return;
                    }
                } catch (e) {
                    console.error('[stash] rename to the suggestion failed:', e);
                }
                rb.disabled = false;
                renIdle(rb);
                return;
            }
            try {
                // On top of this modal, which stays open underneath.
                window.showRenameModal(video, { zIndex: 2147483647 });
                offer.remove();
            } catch (e) {
                console.error('[stash] rename after match failed:', e);
            }
        });
        const partial = /refused|could not/i.test(lastAttachNote);
        if (typeof window.showScoreConfirmation === 'function') {
            window.showScoreConfirmation(partial ? '⚠️ Stash matched - stored locally' : '✅ Stash matched',
                                         partial ? '#b8860b' : undefined);
        } else if (typeof showScoreConfirmation === 'function') {
            showScoreConfirmation(partial ? '⚠️ Stash matched - stored locally' : '✅ Stash matched',
                                  partial ? '#b8860b' : undefined);
        }
        lastAttachNote = '';
    };
    let lastAttachNote = '';

    let loadedOnce = false;
    async function load(force) {
        lookupButtons(false);
        try {
            await loadPanel(force);
        } finally {
            if (!loadedOnce) {
                loadedOnce = true;
                const h = modal.querySelector('h3');
                if (h && !navCtl && !editCtl) h.textContent = 'Stash lookup';
            }
            lookupButtons(true);
            if (hunt) { try { hunt.loaded(matchedNow, modal, huntScene); } catch (e) { console.error('[stash] hunt:', e); } }
        }
    }

    async function loadPanel(force) {
        body.innerHTML = loadedOnce
            ? 'Looking up&hellip; <small style="opacity:.7">(fingerprint, then StashDB, then timestamp.trade)</small>'
            : 'Loading&hellip;';
        addBtn.disabled = true;
        let r;
        try {
            r = await window.scrayApiCall('stash_scene', {
                method: 'POST',
                body: { video_key: video.videoKey || window.scrayVideoKey(video.filename), force: !!force }
            });
        } catch (err) {
            body.innerHTML = '<p style="color:#dc3545;">Lookup failed: ' + esc(err.message) + '</p>';
            return;
        }

        markers = r.markers || [];
        const sc = r.scene;
        huntScene = sc || null;
        matchedNow = !!r.stash_id;
        matchedStashId = String(r.stash_id || '');
        const flash = flashNote;
        flashNote = '';
        const notes = (flash ? '<p style="margin:4px 0;color:#b8860b;">' + esc(flash) + '</p>' : '') +
            (r.notes || []).map(n => '<p style="opacity:.75;margin:4px 0;">' + esc(n) + '</p>').join('');

        // Offered wherever there is no match yet. A file that is only on this
        // phone has no catalogue row for the details to belong to.
        const manualOffer = video.inCatalogue === false ? '' :
            '<div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(128,128,128,.3);">' +
              '<p style="margin:0 0 6px;">Not on StashDB? Enter the details yourself &mdash; studio, ' +
              'performers, tags and the rest, the same fields as the Manual Stash page.</p>' +
              '<button id="stashManualBtn" class="modal-btn modal-btn-secondary" ' +
                      'style="flex:0 0 auto;width:auto;margin:0;padding:6px 14px;">&#9998; Enter details by hand</button>' +
            '</div>';

        if (!r.stash_id) {
            // No fingerprint means stash_scene found no OneDrive instance for
            // this key, and stash_submit looks up the same row before it does
            // anything - so it would 404 whatever URL you gave it. Local-only
            // files land here. Say so rather than offering a dead button.
            if (!r.oshash) {
                body.innerHTML = (notes || '<p>No match.</p>') +
                    '<p style="opacity:.8;margin-top:10px;">There is no OneDrive or Hetzner copy of this file on ' +
                    'record, so it has no fingerprint on the server and there is nothing for a StashDB ' +
                    'scene id to attach to. Submitting only works for catalogued files.</p>' +
                    manualOffer;
                modal.querySelector('#stashManualBtn')?.addEventListener('click', openEditor);
                return;
            }
            body.innerHTML = (notes || '<p>No match.</p>') +
                '<div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(128,128,128,.3);">' +
                  '<p style="margin:0 0 6px;">Found it on StashDB yourself? Paste the scene URL and this ' +
                  'file&rsquo;s fingerprint gets attached to it &mdash; which also fixes it for anyone else ' +
                  'with the same encode.</p>' +
                  // The same tag pills and word-selector as the rename modal, so
                  // picking search terms works the way picking filename parts
                  // already does. Nothing is selected to start with.
                  '<div style="margin:0 0 8px;">' +
                    '<div id="stashSearchTags" style="display:flex;flex-wrap:wrap;gap:6px;' +
                         'margin-bottom:6px;"></div>' +
                    '<div id="stashSearchWords" class="word-selector-container" ' +
                         'style="margin-bottom:6px;"></div>' +
                    '<div style="display:flex;gap:6px;align-items:stretch;">' +
                      '<input id="stashSearchTerm" type="text" placeholder="Tap words or tags above" ' +
                             'style="flex:1 1 auto;min-width:0;width:auto;margin:0;padding:6px;' +
                             'font-size:.85rem;border:1px solid #ccc;border-radius:4px;">' +
                      '<button id="stashSearchBtn" class="modal-btn modal-btn-secondary" ' +
                              'title="Search StashDB for whatever is in the box" ' +
                              'style="flex:0 0 auto;width:auto;margin:0;padding:6px 10px;">Search</button>' +
                      '<button id="stashSearchRawBtn" class="modal-btn modal-btn-secondary" ' +
                              'title="Search for the whole filename: ' + esc(searchFullName) + '" ' +
                              'style="flex:0 0 auto;width:auto;margin:0;padding:6px 10px;">Filename</button>' +
                    '</div>' +
                  '</div>' +
                  // width:auto beats the mobile `input { width:100% }` rule, which
                  // otherwise pushes the copy button clean off the row.
                  '<div style="display:flex;gap:6px;align-items:stretch;">' +
                    '<input id="stashSubmitId" type="text" placeholder="https://stashdb.org/scenes/..." ' +
                           'style="flex:1 1 auto;min-width:0;width:auto;margin:0;padding:6px;' +
                           'font-size:.85rem;border:1px solid #ccc;border-radius:4px;">' +
                    '<button id="stashSubmitBtn" class="modal-btn modal-btn-secondary" ' +
                            'style="flex:0 0 auto;width:auto;margin:0;padding:6px 14px;">Submit</button>' +
                  '</div>' +
                  '<div id="stashSubmitMsg" style="margin-top:6px;font-size:.9em;"></div>' +
                  '<div style="margin-top:6px;font-size:.8em;opacity:.6;">Fingerprint: ' +
                    esc(r.oshash || '(none)') + '</div>' +
                '</div>' +
                manualOffer;

            const sBtn = modal.querySelector('#stashSubmitBtn');
            const sMsg = modal.querySelector('#stashSubmitMsg');
            const sUrl = modal.querySelector('#stashSubmitId');
            modal.querySelector('#stashManualBtn')?.addEventListener('click', openEditor);

            // --- search-term builder ---------------------------------------
            const termBox = modal.querySelector('#stashSearchTerm');
            const wordBox = modal.querySelector('#stashSearchWords');
            const tagBox  = modal.querySelector('#stashSearchTags');
            const seedWords   = window.scrayParseTextIntoWords(searchSeed);
            const pickedWords = new Set();   // indices into seedWords
            const pickedTags  = new Set();   // tag strings

            // Filename parts first, in the order they appear in the name, then
            // tags in the order shown - so the term reads the way the file is
            // named rather than the order you happened to tap in.
            const rebuildTerm = () => {
                termBox.value = seedWords
                    .map((w, i) => (pickedWords.has(i) && !w.isSeparator ? w.word : ''))
                    .filter(Boolean)
                    .concat([...pickedTags])
                    .join(' ')
                    .replace(/\s+/g, ' ')
                    .trim();
            };

            seedWords.forEach((w, i) => {
                const span = document.createElement('span');
                span.textContent = w.word;
                span.className = w.isSeparator ? 'word-selectable word-separator' : 'word-selectable';
                // Separators are shown for context but carry nothing, so unlike
                // the rename modal they are not selectable - there the
                // punctuation IS part of what you are editing.
                if (w.isSeparator) {
                    span.style.cursor = 'default';
                } else {
                    span.addEventListener('click', () => {
                        if (pickedWords.has(i)) { pickedWords.delete(i); span.classList.remove('word-selected'); }
                        else { pickedWords.add(i); span.classList.add('word-selected'); }
                        rebuildTerm();
                    });
                }
                wordBox.appendChild(span);
            });

            // Folder tags, then the studio each maps to in manage-data
            // (picker 14.29 / native 14.42), violet.
            const folderTagList = video.tags || [];
            const studioTagList = (window.scrayStashNav && window.scrayStashNav.studioSuggestions)
                ? window.scrayStashNav.studioSuggestions(folderTagList) : [];
            const vidTags = folderTagList.concat(studioTagList);
            if (!vidTags.length) {
                tagBox.innerHTML = '<span style="color:#999;font-size:.75rem;font-style:italic;">' +
                                   'No tags on this file</span>';
            }
            vidTags.forEach((tag, ti) => {
                const idleBg = ti >= folderTagList.length ? '#6c4fd8' : '';
                const pill = document.createElement('span');
                pill.className = 'rename-tag-pill';
                pill.textContent = tag;
                if (idleBg) { pill.style.background = idleBg; pill.title = 'Studio name mapped in manage-data'; }
                pill.addEventListener('click', () => {
                    if (pickedTags.has(tag)) { pickedTags.delete(tag); pill.style.background = idleBg; }
                    else { pickedTags.add(tag); pill.style.background = '#28a745'; }
                    rebuildTerm();
                });
                tagBox.appendChild(pill);
            });

            // Typed edits stand until the next tap - the box is a real input,
            // not a read-only preview of the selection.
            // Both open the in-modal navigator (13.162 / 13.161) rather than
            // stashdb.org; the navigator has its own link out if it's wanted.
            modal.querySelector('#stashSearchBtn')?.addEventListener('click', () => {
                const term = termBox.value.trim();
                if (!term) { termBox.focus(); return; }
                openNav({ type: 'search', term }, true);
            });

            // Escape hatch for when picking words is more faff than it is worth:
            // throw the whole filename at StashDB and let its search sort it
            // out. The box is filled in too, so the term is there to trim by
            // hand and re-run rather than vanishing into the browser.
            // (Swap video.filename for searchSeed here to send the tidied form
            // instead - extension and encode noise already stripped.)
            modal.querySelector('#stashSearchRawBtn')?.addEventListener('click', () => {
                if (!searchFullName) return;
                termBox.value = searchFullName;
                openNav({ type: 'search', term: searchFullName }, true);
            });
            termBox.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                e.stopPropagation();
                modal.querySelector('#stashSearchBtn')?.click();
            });

            // Filled by ScrayBrowser's ⤴ button, which only appears on
            // stashdb.org: it dismisses the browser and hands the scene URL
            // straight back here, so there is no clipboard hop at all. The
            // detached-input check matters because load() rebuilds this panel on
            // every Re-check, and the stale closure would otherwise survive and
            // write into an input that is no longer on screen.
            window.scrayStashUrlFromBrowser = (url) => {
                if (!document.body.contains(sUrl)) return false;
                sUrl.value = String(url || '').trim();
                sMsg.textContent = 'URL received from the browser \u2014 press Submit.';
                sUrl.scrollIntoView({ block: 'nearest' });
                return true;
            };
            sBtn.addEventListener('click', async () => {
                const val = modal.querySelector('#stashSubmitId').value.trim();
                if (!val) return;
                sBtn.disabled = true;
                sMsg.textContent = 'Submitting…';
                let sRes;
                try {
                    sRes = await attachScene(val);
                } catch (err) {
                    sBtn.disabled = false;
                    sMsg.innerHTML = '<span style="color:#dc3545;">' + esc(err.message) + '</span>';
                    return;
                }
                // A local store with a failed upstream submit is a partial
                // success, not a success - afterAttach shows the note on the
                // panel it reloads, rather than here where it would vanish.
                sMsg.textContent = 'Submitted. Reloading…';
                await afterAttach(sRes, true);
            });
            return;
        }

        const row = (k, v) => v ? '<div style="margin:2px 0;"><strong>' + k + ':</strong> ' + esc(v) + '</div>' : '';

        // `kind`, when given, turns each chip into a filter button. The click
        // is bound after body.innerHTML below rather than inline, so the whole
        // set goes away with the panel - load() rebuilds this on every
        // Re-check, and inline handlers would be a fresh leak each time.
        const chips = (arr, bg, kind) => (arr || []).length
            ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;">' +
              arr.map(t => '<span' +
                           (kind ? ' class="stash-facet-chip" data-facet="' + kind +
                                   '" data-val="' + esc(String(t)) + '"' +
                                   ' data-bg="' + bg + '"' : '') +
                           ' style="background:' + bg + ';padding:2px 7px;border-radius:10px;' +
                           'font-size:.78rem;white-space:nowrap;' +
                           (kind ? 'cursor:pointer;' : '') + '">' + esc(t) + '</span>').join('') +
              '</div>'
            : '';

        const mins = (secs) => {
            if (!secs) return '';
            const m = Math.floor(secs / 60), s = secs % 60;
            return m + 'm ' + String(s).padStart(2, '0') + 's';
        };

        // Their duration against yours. A big gap means the fingerprint matched
        // a different cut - or the wrong scene entirely - and every marker
        // below would land in the wrong place. Cheap check, saves confusion.
        let durLine = '';
        if (sc && sc.duration) {
            const mineMs = video.durationMs || (video.duration ? video.duration * 1000 : 0);
            const gap = mineMs ? Math.abs(sc.duration - Math.round(mineMs / 1000)) : 0;
            durLine = '<div style="margin:2px 0;"><strong>Duration:</strong> ' + mins(sc.duration) +
                (mineMs && gap > 60
                    ? ' <span style="color:#dc3545;">(yours is ' + mins(Math.round(mineMs / 1000)) +
                      ' &mdash; different cut?)</span>'
                    : '') + '</div>';
        }

        const links = []
            .concat(sc && sc.stash_url ? ['<a href="' + esc(sc.stash_url) + '" target="_blank" rel="noopener">StashDB</a>'] : [])
            .concat(r.tt_url ? ['<a href="' + esc(r.tt_url) + '" target="_blank" rel="noopener">timestamp.trade</a>'] : [])
            .concat((sc && sc.urls || []).slice(0, 2).map((u, i) =>
                '<a href="' + esc(u) + '" target="_blank" rel="noopener">Official ' + (i + 1) + '</a>'));

        // The scene arrives with your corrections already folded in, so
        // nothing below needs to know about them - but you do. Without this
        // the modal presents your studio as though StashDB had said it, and
        // there is no way to tell the two apart from the phone.
        const OV_LABEL = {
            title: 'title', studio: 'studio', performers: 'performers', tags: 'tags',
            release_date: 'released', code: 'code', director: 'director',
            duration_sec: 'duration', duration: 'duration', details: 'synopsis'
        };
        const ovFields = (sc && sc.override && sc.override_fields) || [];
        const ovSaid   = (sc && sc.stash_said) || {};
        const ovSay    = (v) => Array.isArray(v)
            ? (v.length ? v.join(', ') : '(none)')
            : (v === '' || v === null || v === undefined ? '(empty)' : String(v));

        const ovLine = ovFields.length
            ? '<div style="margin:0 0 8px;padding:6px 8px;border-radius:5px;' +
              'background:#efe9fb;border-left:3px solid #8b7cf0;font-size:.8rem;">' +
                '<strong>Your labelling</strong> &mdash; ' +
                esc(ovFields.map(f => OV_LABEL[f] || f).join(', ')) +
                ' corrected by you.' +
                (Object.keys(ovSaid).length
                    ? '<details style="margin-top:4px;">' +
                      '<summary style="cursor:pointer;">What StashDB says</summary>' +
                      Object.keys(ovSaid).map(f =>
                          '<div style="margin:2px 0;opacity:.8;"><strong>' +
                          esc(OV_LABEL[f] || f) + ':</strong> ' + esc(ovSay(ovSaid[f])) +
                          '</div>').join('') +
                      '</details>'
                    : '') +
              '</div>'
            : '';

        // Hand-entered scenes are edited outright; a real match is corrected,
        // which keeps StashDB's copy underneath for Revert.
        const isManual = String(r.stash_id || '').startsWith('manual:');
        const editRow =
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 8px;">' +
              '<button id="stashManualBtn" class="modal-btn modal-btn-secondary" ' +
                      'style="flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;">' +
                (isManual ? '&#9998; Edit details' : '&#9998; Correct details') + '</button>' +
              // Wrong scene? (14.40) Undoes the match outright - scene,
              // imported timestamps, corrections and, where it was ours, the
              // fingerprint at StashDB - and lands back on the not-found
              // panel so the right one can be matched. Details entered by
              // hand have it too (picker 15.93 / native 15.110): they're
              // removed and the file starts again unmatched.
              (isManual ? '<span style="font-size:.78rem;opacity:.65;">Entered by hand</span>' : '') +
                '<button id="stashUnmatchBtn" class="modal-btn modal-btn-secondary" ' +
                        (isManual ? 'data-manual="1" title="Remove the details entered by hand and start again, unmatched" '
                                  : 'title="Not this scene: detach it and withdraw your fingerprint from StashDB" ') +
                        'style="flex:0 0 auto;width:auto;margin:0;padding:4px 12px;font-size:.8rem;' +
                        'background:transparent;color:#dc3545;border:1px solid #dc3545;">' +
                  '&#10005; Unmatch</button>' +
              '<span id="stashUnmatchMsg" style="font-size:.78rem;color:#dc3545;"></span>' +
            '</div>';

        const meta = sc ? (
            (sc.cover ? '<div id="stashCoverWrap" ' +
                        'style="position:relative;overflow:hidden;border-radius:6px;margin-bottom:8px;' +
                        'cursor:pointer;user-select:none;-webkit-user-select:none;' +
                        '-webkit-tap-highlight-color:transparent;">' +
                          '<img id="stashCoverImg" src="' + esc(sc.cover) + '" alt="" loading="lazy" ' +
                              'style="display:block;max-width:100%;filter:blur(32px);transform:scale(1.1);">' +
                          '<div id="stashCoverVeil" style="position:absolute;inset:0;display:flex;' +
                              'flex-direction:column;align-items:center;justify-content:center;gap:4px;' +
                              'background:rgba(0,0,0,.72);color:#fff;text-align:center;padding:8px;">' +
                            '<div style="font-weight:700;letter-spacing:.1em;font-size:.95rem;">(none)</div>' +
                            '<div id="stashCoverHint" style="font-size:.78rem;opacity:.85;">' +
                              'Tap 3 times to reveal</div>' +
                          '</div>' +
                        '</div>' : '') +
            '<div style="font-size:1.1em;font-weight:600;margin-bottom:4px;">' +
                esc(sc.title || '(untitled scene)') + '</div>' +
            editRow +
            ovLine +
            // The full name here (picker 14.17 / native 14.30): mapped studio
            // names are for the lists and the tag filters only.
            row('Studio', sc.studio) +
            row('Released', (sc.release_date || '').slice(0, 10)) +
            durLine +
            row('Code', sc.code) +
            row('Director', sc.director) +
            ((sc.performers || []).length
                ? '<div style="margin-top:6px;"><strong>Performers</strong> ' +
                  '<span style="opacity:.6;font-size:.8rem;">(tap to filter)</span></div>' +
                  chips(sc.performers, '#efe9fb', 'performer')
                : '') +
            ((sc.tags || []).length
                ? '<div style="margin-top:6px;"><strong>Tags</strong> ' +
                  '<span style="opacity:.6;font-size:.8rem;">(' + sc.tags.length + ', tap to filter)</span></div>' +
                  chips(sc.tags, '#eef1f4', 'stashtag')
                : '') +
            (sc.details
                ? '<details style="margin-top:6px;"><summary style="cursor:pointer;">Synopsis</summary>' +
                  '<div style="opacity:.85;margin-top:4px;">' + esc(sc.details) + '</div></details>'
                : '') +
            (links.length ? '<div style="margin-top:8px;display:flex;gap:12px;">' + links.join('') + '</div>' : '')
        ) : '<div>Matched, but no scene detail returned.</div>' + editRow;

        // Distinguishes "StashDB has little on this scene" from "our query was
        // refused and fell back", which otherwise look identical.
        const degradedWarn = r.degraded
            ? '<p style="color:#b8860b;margin:6px 0;">Detailed fields were refused by StashDB, so only the ' +
              'title is shown. Check the PHP error log for the field name.</p>'
            : '';

        // A marker within 2s of an existing bookmark is treated as already
        // present. Exact-millisecond agreement between two humans watching the
        // same scene never happens, and UNIQUE(video_key, time_ms) would
        // reject the near-miss anyway.
        const existing = r.existing || [];
        const dupe = (t) => existing.some(e => Math.abs(e - t) <= 2000);

        // The mobile media query sets `button, select, input { width:100%;
        // padding:12px }`, which inflates the checkbox to the full row width and
        // shoves the time and note off the right-hand edge. The inline width and
        // padding below beat it (that rule carries no !important), and the note
        // now wraps instead of overflowing.
        const list = markers.length ? markers.map((m, i) => {
            const d = dupe(m.time_ms);
            return '<label style="display:flex;gap:6px;align-items:flex-start;padding:4px 0;' +
                   'font-size:.85rem;line-height:1.35;' + (d ? 'opacity:.45;' : '') + '">' +
                   '<input type="checkbox" class="stash-mk" data-i="' + i + '"' +
                   (d ? ' disabled' : ' checked') +
                   ' style="width:auto;min-width:0;flex:0 0 auto;padding:0;margin:2px 0 0;">' +
                   '<span style="font-variant-numeric:tabular-nums;flex:0 0 auto;' +
                   'white-space:nowrap;opacity:.8;">' + clock(m.time_ms) + '</span>' +
                   '<span style="flex:1 1 auto;min-width:0;overflow-wrap:anywhere;' +
                   'word-break:break-word;">' + esc((m.note || m.tag || '(untitled)').toLowerCase()) + '</span>' +
                   (d ? '<span style="flex:0 0 auto;font-size:.8em;white-space:nowrap;' +
                        'opacity:.8;">saved</span>' : '') +
                   '</label>';
        }).join('') : '<p style="opacity:.75;">No markers submitted for this scene yet.</p>';

        body.innerHTML =
            '<div style="border-bottom:1px solid rgba(128,128,128,.3);padding-bottom:10px;margin-bottom:10px;">' +
              meta + '</div>' + degradedWarn + notes +
            (markers.length ? '<div style="display:flex;gap:10px;margin-bottom:6px;">' +
                '<a href="#" id="stashAll">Select all</a><a href="#" id="stashNone">None</a></div>' : '') +
            // No cap and no scroller of its own now - #stashBody is the one
            // scroll region, and a nested one here meant a drag over the
            // markers moved a different thing to a drag two pixels above them.
            '<div>' + list + '</div>';

        modal.querySelector('#stashManualBtn')?.addEventListener('click', openEditor);

        // Two taps rather than confirm(): a native dialog in FLS lands
        // unrotated behind the player, and on iOS it can wedge the web view.
        const unBtn = modal.querySelector('#stashUnmatchBtn');
        if (unBtn) {
            let armT = null;
            const idle = unBtn.innerHTML;
            const disarm = () => {
                unBtn.innerHTML = idle;
                unBtn.style.background = 'transparent';
                unBtn.style.color = '#dc3545';
            };
            unBtn.addEventListener('click', async () => {
                if (unBtn.disabled) return;
                if (!armT) {
                    unBtn.textContent = 'Tap again to unmatch';
                    unBtn.style.background = '#dc3545';
                    unBtn.style.color = '#fff';
                    armT = setTimeout(() => { armT = null; disarm(); }, 3000);
                    return;
                }
                clearTimeout(armT); armT = null;
                const msg = modal.querySelector('#stashUnmatchMsg');
                const manual = unBtn.dataset.manual === '1';
                if (!window.scrayStashEdit || !(manual ? window.scrayStashEdit.unmatchManual : window.scrayStashEdit.unmatch)) {
                    disarm();
                    if (msg) msg.textContent = 'scray-stash-edit.js is not loaded';
                    return;
                }
                unBtn.disabled = true;
                unBtn.textContent = 'Unmatching…';
                try {
                    const vk = video.videoKey || window.scrayVideoKey(video.filename);
                    const res = manual
                        ? await window.scrayStashEdit.unmatchManual(vk)
                        : await window.scrayStashEdit.unmatch(vk, video);
                    flashNote = res.summary || 'Unmatched.';
                    await load(false);
                } catch (err) {
                    unBtn.disabled = false;
                    disarm();
                    if (msg) msg.textContent = 'Could not unmatch: ' + err.message;
                }
            });
        }

        modal.querySelector('#stashAll')?.addEventListener('click', (e) => {
            e.preventDefault();
            modal.querySelectorAll('.stash-mk:not([disabled])').forEach(c => c.checked = true);
            refreshAddBtn();
        });
        modal.querySelector('#stashNone')?.addEventListener('click', (e) => {
            e.preventDefault();
            modal.querySelectorAll('.stash-mk').forEach(c => c.checked = false);
            refreshAddBtn();
        });

        // Performer and tag chips are filter buttons. Deliberately does NOT
        // close the modal - the point is to add several in a row.
        //
        // Each chip paints itself from the LIVE filter rather than from
        // whether it happens to have been tapped, so the modal shows what is
        // actually selected whichever way it got there: from a list row, from
        // the cloud, or from a previous visit to this modal. That is also what
        // makes deselecting honest - the colour follows the Set, not a local
        // flag that could drift out of step with it.
        const facetPaint = (el) => {
            const kind = el.dataset.facet;
            const val  = String(el.dataset.val || el.textContent || '').trim().toLowerCase();
            const set  = (typeof window.scrayFacetSet === 'function') ? window.scrayFacetSet(kind) : null;
            const on   = !!(set && set.has(val));
            // A selected chip takes the same colour its floating pill will, so
            // the modal and the pills bar agree about which class a term came
            // from without either having to look the other up.
            el.style.background = on
                ? (kind === 'performer' ? '#6c5ce7'
                 : kind === 'studio'    ? '#0f8b6c'
                 : '#b8860b')
                : (el.dataset.bg || 'transparent');
            el.style.color      = on ? '#fff' : '';
            el.style.fontWeight = on ? '600'  : '';
        };

        // A performer name is two things at once - a filter term and a person
        // you might want to read about - so it gets a choice instead of a
        // straight toggle. Tags keep the single tap: there is nothing to look
        // up for those, and putting a menu in front of them would add a step
        // to the one action that is meant to be quick.
        const facetMenu = (el, kind, val) => {
            // Only ever one open. Re-tapping a chip while its own menu is up
            // therefore closes it, which is what a second tap should do.
            document.querySelectorAll('.stash-chip-menu').forEach(m => m.remove());

            const set = (typeof window.scrayFacetSet === 'function') ? window.scrayFacetSet(kind) : null;
            const on  = !!(set && set.has(String(val).trim().toLowerCase()));

            const menu = document.createElement('div');
            menu.className = 'stash-chip-menu';
            // Same z-index as the modal and parented to <body>, not to the
            // modal: #stashBody is a scroll container now, and a child of it
            // would be clipped by the chip's own row near the edges.
            menu.style.cssText =
                'position:fixed;z-index:2147483647;background:#222;color:#fff;' +
                'border-radius:8px;padding:4px;display:flex;flex-direction:column;gap:2px;' +
                'box-shadow:0 4px 16px rgba(0,0,0,.45);min-width:200px;';

            const mkItem = (label, fn) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = label;
                b.style.cssText = 'width:100%;margin:0;padding:10px 12px;border:none;border-radius:6px;' +
                                  'background:transparent;color:#fff;text-align:left;font-size:.82rem;' +
                                  'line-height:1.2;cursor:pointer;white-space:nowrap;';
                b.addEventListener('click', (ev) => { ev.stopPropagation(); menu.remove(); fn(); });
                menu.appendChild(b);
            };

            mkItem(on ? '\u2715  Remove from filter' : '\u2295  Filter by this performer', () => {
                if (on) window.scrayRemoveTagFilter?.(kind, val);
                else    window.scrayAddTagFilter?.(kind, val);
                facetPaint(el);
            });
            // Site search rather than /performers/<uuid>: the scene rows carry
            // performer NAMES only, no ids, so there is no profile URL we can
            // build. For a name specific enough to have produced this scene the
            // search lands on the performer anyway.
            //
            // openNative is the same helper the not-found panel uses, so this
            // routes correctly on all three surfaces - a scraynative:// hop
            // inside Native's own browser, the bridge in its main web view, and
            // a plain new tab in Picker.
            // Their StashDB profile, in the navigator (13.162 / 13.161) rather
            // than a site search in the browser. The chip carries a name only,
            // so the server finds the id through this scene's own credits.
            mkItem('\u{1F464}  View performer profile', () =>
                openNav({ type: 'performer', name: val, sceneId: matchedStashId }, true));
            // native 15.267: one score for all of theirs that have none
            if (window.scrayBulkSelection?.performerScoreButton) {
                const b = document.createElement('button');
                b.type = 'button';
                b.style.cssText = menu.firstChild.style.cssText;
                window.scrayBulkSelection.performerScoreButton(b, val, () => menu.remove());
                menu.appendChild(b);
            }

            document.body.appendChild(menu);

            // Measured AFTER insertion, so the real height is known: a chip low
            // on screen flips its menu above itself rather than off the edge.
            const r  = el.getBoundingClientRect();
            const mw = menu.offsetWidth, mh = menu.offsetHeight;
            let top  = r.bottom + 6;
            if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
            menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8)) + 'px';
            menu.style.top  = top + 'px';

            const dismiss = (ev) => {
                if (ev && ev.target && menu.contains(ev.target)) return;
                menu.remove();
                document.removeEventListener('click', dismiss, true);
                document.removeEventListener('keydown', esc, true);
            };
            const esc = (ev) => { if (ev.key === 'Escape') dismiss(null); };
            // Deferred by a tick: the click that opened this menu is still
            // propagating, and binding synchronously would dismiss it with the
            // very tap that asked for it.
            setTimeout(() => {
                document.addEventListener('click', dismiss, true);
                document.addEventListener('keydown', esc, true);
            }, 0);
        };

        body.querySelectorAll('.stash-facet-chip').forEach(el => {
            // Painted before any click, so a chip already in the filter opens
            // in its selected colour rather than looking untouched.
            facetPaint(el);
            el.addEventListener('click', (ev) => {
                const kind = el.dataset.facet;
                const val  = el.dataset.val || el.textContent;
                if (kind === 'performer') { ev.stopPropagation(); facetMenu(el, kind, val); return; }
                const set = (typeof window.scrayFacetSet === 'function') ? window.scrayFacetSet(kind) : null;
                if (set && set.has(String(val).trim().toLowerCase())) {
                    if (typeof window.scrayRemoveTagFilter === 'function') window.scrayRemoveTagFilter(kind, val);
                } else {
                    if (typeof window.scrayAddTagFilter === 'function') window.scrayAddTagFilter(kind, val);
                }
                facetPaint(el);
            });
        });
        // Cover art comes straight from StashDB unblurred. Three deliberate
        // taps means a stray tap on the Stash button can't put it on screen,
        // and the taps have to be consecutive - one now and one in a minute
        // must not add up to a reveal.
        const coverWrap = modal.querySelector('#stashCoverWrap');
        if (coverWrap) {
            const NEEDED = 3;
            const img   = coverWrap.querySelector('#stashCoverImg');
            const veil  = coverWrap.querySelector('#stashCoverVeil');
            const hint  = coverWrap.querySelector('#stashCoverHint');
            const hide  = () => {
                img.style.filter    = 'blur(32px)';
                img.style.transform = 'scale(1.1)';
                veil.style.display  = 'flex';
                hint.textContent    = 'Tap 3 times to reveal';
            };
            let taps = 0, timer = null;
            coverWrap.addEventListener('click', () => {
                if (taps >= NEEDED) { taps = 0; hide(); return; }   // tap again to re-hide
                taps++;
                clearTimeout(timer);
                timer = setTimeout(() => { taps = 0; hide(); }, 3000);
                if (taps >= NEEDED) {
                    clearTimeout(timer);
                    img.style.filter    = 'none';
                    img.style.transform = 'none';
                    veil.style.display  = 'none';
                } else {
                    const left = NEEDED - taps;
                    hint.textContent = left + ' more tap' + (left === 1 ? '' : 's');
                }
            });
        }

        modal.querySelectorAll('.stash-mk').forEach(c => c.addEventListener('change', refreshAddBtn));
        refreshAddBtn();
    }

    recheckBtn.addEventListener('click', () => load(true));
    const startPerformer = openOpts && openOpts.performer ? String(openOpts.performer) : '';
    // openOpts.search (native 14.9 / picker 14.5): open straight onto a
    // navigator search - Search on a TinEye result asks for this.
    const startSearch = openOpts && openOpts.search ? String(openOpts.search).trim() : '';
    // openOpts.studio (picker 14.6 / native 14.10): open onto that studio's
    // view - a studio chip's "Search in Stash nav" asks for this.
    const startStudio = openOpts && openOpts.studio ? String(openOpts.studio).trim() : '';
    // openOpts.fromKey (picker 14.17 / native 14.30): the tag cloud's Open in
    // Stash - a file that has this studio / performer, whose scene gives its id.
    const startFromKey = openOpts && openOpts.fromKey ? String(openOpts.fromKey) : '';

    addBtn.addEventListener('click', async () => {
        const picked = [...modal.querySelectorAll('.stash-mk:checked')]
            .map(c => markers[+c.dataset.i]).filter(Boolean);
        if (!picked.length) return;

        addBtn.disabled = true;
        addBtn.textContent = 'Saving…';
        try {
            video.bookmarks = video.bookmarks || [];
            // saveBookmarks works in SECONDS client-side and converts to
            // time_ms itself. Pushing milliseconds here would put every
            // imported mark 1000x too far in.
            picked.forEach(m => video.bookmarks.push({
                time: m.time_ms / 1000,
                note: m.note || m.tag || '',
                source: 'stash'
            }));
            video.bookmarks.sort((a, b) => a.time - b.time);
            await window.saveBookmarks(video);

            // Stamp the source at the row level, AFTER the generic save, so
            // this wins whatever that pushed. This is the only code in the
            // app that knows these marks came from Stash, so it's the only
            // code with any business asserting it — inferring it downstream
            // from an in-memory array has proven unreliable.
            //
            // The server's ON CONFLICT branch also clears `deleted`, so a
            // re-import repairs a row that was tombstoned while mislabelled
            // rather than leaving a dead row behind a live one.
            try {
                const bmKey = video.videoKey ||
                    (video.filename ? window.scrayVideoKey(video.filename) : null);
                if (bmKey && video.inCatalogue !== false) {
                    await window.scrayApiCall("bookmarks_push", {
                        method: "POST",
                        body: {
                            video_key: bmKey,
                            device: window.SCRAY_SYNC.DEVICE_ID,
                            upsert: picked.map(m => ({
                                time_ms: Math.round(m.time_ms),
                                note: m.note || m.tag || '',
                                source: 'stash'
                            })),
                            delete: []
                        }
                    });
                }
            } catch (err) {
                console.error('[stash] source stamp failed:', err.message);
            }
            close();
        } catch (err) {
            addBtn.disabled = false;
            addBtn.textContent = 'Add timestamps';
            alert('Could not save: ' + err.message);
        }
    });

    load(false).then(() => {
        if (startPerformer && document.body.contains(modal)) {
            // Accept on every scene (picker 15.153 / native 15.216): the profile is compared with this file
            // already, so any scene on it can be matched to it - as from the search.
            openNav({ type: 'performer', name: startPerformer, sceneId: matchedStashId, fromKey: startFromKey }, true);
        } else if (startStudio && document.body.contains(modal)) {
            openNav({ type: 'studio', name: startStudio, sceneId: matchedStashId, fromKey: startFromKey }, true);
        } else if (startSearch && document.body.contains(modal) && !(hunt && matchedNow)) {
            // (A hunt file the lookup has just matched by fingerprint stays on
            // the lookup panel - there's nothing left to search for.)
            openNav({ type: 'search', term: startSearch }, true);
        }
    });
}
window.showStashModal = showStashModal;

/**
 * Search on a TinEye result (native 14.9 / picker 14.5). ScrayBrowser hands
 * the picked words here - to Picker's tab when Picker opened TinEye, else to
 * Native's main view - and the Stash modal opens for the video that was
 * playing when the frame was grabbed, straight onto a navigator search for
 * them. From there a scene can be accepted onto the file as usual.
 */
window.scrayStashSearchFromBrowser = function (terms) {
    const q = String(terms || '').trim();
    if (!q) return false;
    const video = window.currentPlayingVideo;
    if (!video) {
        alert('Nothing is playing, so there is no file to search Stash for.\n\nSearch: ' + q);
        return false;
    }
    showStashModal(video, { search: q });
    return true;
};
window.showRenameModal = showRenameModal;
window.showDeleteModal = showDeleteModal;
window.showBulkDeleteModal = showBulkDeleteModal;

/**
* Background bulk delete (picker 15.157 / native 15.230): Delete All closes the modal straight
* away and the files are deleted one at a time behind a small pill at the top
* of the screen, so the app can be used meanwhile. A second Delete All while
* one is still going joins the same queue (a file already queued isn't added
* twice). When the queue is empty the pill goes and the usual done toast
* shows; anything that failed still gets the alert, so it can't be missed.
* Leaving or reloading the page mid-run stops it - the files not reached yet
* are left as they were.
*/
const scrayBgDelete = { queue: [], keys: new Set(), total: 0, done: 0, failures: [], running: false, pill: null };

function scrayBgDeleteKey(v) {
   return String(v.oneDriveId || v.localId || v.filename || '');
}

function scrayBgDeletePill(text) {
   const s = scrayBgDelete;
   if (!s.pill || !s.pill.isConnected) {
       const p = document.createElement('div');
       p.id = 'scrayBgDeletePill';
       // Top centre, clear of the corner-button dock. Taps go through it.
       p.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 6px);left:50%;' +
           'transform:translateX(-50%);z-index:2147483647;max-width:calc(100vw - 24px);box-sizing:border-box;' +
           'padding:5px 12px;border-radius:14px;background:rgba(108,117,125,0.92);color:#fff;font-size:0.72rem;' +
           'line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;' +
           'box-shadow:0 2px 8px rgba(0,0,0,0.35);';
       document.body.appendChild(p);
       s.pill = p;
       // The rotated fullscreen player turns the screen sideways, so a pill
       // pinned to the page's top would sit along its edge - it waits out FLS
       // hidden, and comes back when FLS closes.
       if (!document.getElementById('scrayBgDeletePillCss')) {
           const css = document.createElement('style');
           css.id = 'scrayBgDeletePillCss';
           css.textContent = 'body.manual-rotate-landscape #scrayBgDeletePill { display: none !important; }';
           document.head.appendChild(css);
       }
   }
   s.pill.textContent = text;
}

function scrayBgDeleteEnqueue(videos) {
   const s = scrayBgDelete;
   let added = 0;
   videos.forEach(v => {
       const k = scrayBgDeleteKey(v);
       if (k && s.keys.has(k)) return;
       if (k) s.keys.add(k);
       s.queue.push(v);
       added++;
   });
   s.total += added;
   if (!s.running) scrayBgDeleteRun();
   else scrayBgDeletePill(`\ud83d\uddd1 Deleting ${s.done + 1}/${s.total}`);
   return added;
}

async function scrayBgDeleteRun() {
   const s = scrayBgDelete;
   s.running = true;
   // Sequential on purpose. Each delete refreshes a token / goes through the
   // file layer and rewrites the in-memory lists after itself, so running them
   // in parallel races those rewrites and trips Graph throttling.
   while (s.queue.length) {
       const video = s.queue.shift();
       scrayBgDeletePill(`\ud83d\uddd1 Deleting ${s.done + 1}/${s.total} \u00b7 ${video.filename || ''}`);
       try {
           await deleteFile(video);
       } catch (err) {
           console.error(`Bulk delete failed for ${video.filename}:`, err);
           s.failures.push(`${video.filename || video.oneDriveId}: ${err.message}`);
       }
       s.done++;
   }

   // The ticks were cleared when Delete All was tapped (below) - not here, as
   // anything ticked since then is a new selection the user is working on.
   if (typeof window.renderBasket === 'function') window.renderBasket();
   if (typeof window.updateBasketHighlights === 'function') window.updateBasketHighlights();

   const total = s.total, failures = s.failures.slice();
   const okCount = total - failures.length;
   if (s.pill) s.pill.remove();
   s.pill = null;
   s.queue = []; s.keys = new Set(); s.total = 0; s.done = 0; s.failures = [];
   s.running = false;

   if (failures.length) {
       alert(`Deleted ${okCount} of ${total}.\n\nFailed:\n` +
             failures.slice(0, 10).join('\n') +
             (failures.length > 10 ? `\n...and ${failures.length - 10} more` : ''));
   } else {
       const doneMsg = `Deleted ${okCount} file${okCount === 1 ? '' : 's'}`;
       if (typeof window.scrayUndoToast === 'function') {
           window.scrayUndoToast({ html: '\ud83d\uddd1 ' + doneMsg, className: 'bookmark-confirmation-tooltip', bg: '#28a745', ms: 2600 });
       } else {
           alert(doneMsg);
       }
   }
}
window.scrayBgDeleteBusy = () => scrayBgDelete.running;

/**
* Show a bulk delete confirmation modal for a set of videos.
* Loops the same deleteFile() the single X button uses, so local rows go to
* ScrayBridge.deleteFile and OneDrive rows go to Graph, one at a time.
*/
/* opts.outside (picker 15.190 / native 15.288): the ones among them that aren't in the list on screen - ticked in
* the basket, or before a filter changed. Mixed in with ones that are, they're counted in a warning and listed first. */
async function showBulkDeleteModal(videos, opts = {}) {
   const targets = (videos || []).filter(Boolean);
   if (!targets.length) {
       alert("No files selected to delete");
       return;
   }

   // A basket can hold both kinds at once, so the warning has to name which
   // half is unrecoverable rather than pick one message and hope.
   const localCount = targets.filter(v => isLocalVideo(v)).length;
   const cloudCount = targets.length - localCount;
   // native 15.289: where each kind really goes, and how many phone files the library has no copy of.
   const boxCount = targets.filter(v => !isLocalVideo(v) && typeof window.scrayIsHetznerVideo === 'function' && window.scrayIsHetznerVideo(v)).length;
   const loneCount = targets.filter(v => isLocalVideo(v) && v.inCatalogue !== true).length;
   const phoneText = `${localCount} phone file${localCount === 1 ? '' : 's'} will be deleted from this device for good (no recycle bin)` +
       (loneCount ? `. ${loneCount === localCount ? (localCount === 1 ? "It isn't" : "None of them are") : loneCount + (loneCount === 1 ? " of them isn't" : " of them aren't")} in the library.` : cloudCount ? '.' : `. The library cop${localCount === 1 ? 'y stays' : 'ies stay'}.`);
   const cloudText = (who) => `${who} will go to ${boxCount === cloudCount ? 'the box trash, for 30 days' : boxCount ? 'the box trash (Hetzner, for 30 days) or the OneDrive Recycle bin' : 'the OneDrive Recycle bin'}.`;
   let warningText;
   if (localCount && cloudCount) {
       warningText = phoneText + ' ' + cloudText(`${cloudCount} library file${cloudCount === 1 ? '' : 's'}`);
   } else if (localCount) {
       warningText = phoneText;
   } else {
       warningText = cloudText(cloudCount === 1 ? 'This library file' : 'These library files');
   }

   const modal = document.createElement('div');
   modal.className = 'basket-json-modal';
   modal.innerHTML = `
   <div class="basket-json-modal-content">
           <h3>Delete ${targets.length} File${targets.length === 1 ? '' : 's'}</h3>
           <p class="file-operation-warning">${warningText}</p>
           <p id="bulkDeleteOutside" hidden style="margin:8px 0;padding:8px;border:1px solid #f0ad4e;border-radius:6px;font-size:0.85rem;line-height:1.4;"></p>
           <div id="bulkDeleteList" style="max-height:180px;overflow-y:auto;text-align:left;margin:10px 0;padding:8px;background:rgba(0,0,0,0.25);border-radius:6px;font-size:0.75rem;line-height:1.5;"></div>
           <p id="bulkDeleteStatus" style="min-height:1.2em;margin:6px 0;font-size:0.8rem;opacity:0.85;"></p>
           <div class="file-operation-buttons">
               <button id="confirmBulkDeleteBtn" class="modal-btn modal-btn-danger">Delete All</button>
               <button id="cancelBulkDeleteBtn" class="modal-btn modal-btn-cancel">Cancel</button>
           </div>
       </div>
   `;
   document.body.appendChild(modal);

   // textContent, not innerHTML - filenames are user data and routinely
   // contain characters that would break out of the markup.
   const listEl = modal.querySelector('#bulkDeleteList');
   const outside = new Set((opts.outside || []).filter(v => targets.includes(v)));
   const mixed = outside.size > 0 && outside.size < targets.length;
   if (mixed) {
       const warnEl = modal.querySelector('#bulkDeleteOutside');
       warnEl.textContent = `\u26a0\ufe0f ${outside.size} of these ${outside.size === 1 ? "isn't" : "aren't"} in the list on screen - ticked in the basket, or before the filter changed. Shown first below.`;
       warnEl.hidden = false;
   }
   const shown = mixed ? [...targets.filter(v => outside.has(v)), ...targets.filter(v => !outside.has(v))] : targets;
   shown.forEach(v => {
       const row = document.createElement('div');
       if (mixed && outside.has(v)) row.style.fontWeight = '700';
       row.textContent = (mixed && outside.has(v) ? '\u26a0\ufe0f ' : '') + (isLocalVideo(v) ? '📱 ' : '☁ ') + (v.filename || v.oneDriveId || '(unnamed)');
       listEl.appendChild(row);
   });

   const statusEl = modal.querySelector('#bulkDeleteStatus');
   const confirmBtn = modal.querySelector('#confirmBulkDeleteBtn');
   const cancelBtn = modal.querySelector('#cancelBulkDeleteBtn');

   // A run already going: say so, as these join the end of it.
   if (scrayBgDelete.running) {
       statusEl.textContent = `${scrayBgDelete.total - scrayBgDelete.done} still deleting - these join the end of that.`;
   }

   const closeModal = () => modal.remove();
   modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
   cancelBtn.addEventListener('click', closeModal);

   // picker 15.157 / native 15.230: the modal only confirms. The deleting runs in the background
   // (scrayBgDeleteRun above) so the app stays usable meanwhile.
   confirmBtn.addEventListener('click', () => {
       confirmBtn.disabled = true;
       modal.remove();
       // deleteFile pulls each row out of basketVideos as it goes, but the ids
       // would linger in selectedBasketIds as phantom ticks. Drop the lot now,
       // so the basket is free for the next thing while these delete.
       if (typeof window.clearBasketSelection === 'function') window.clearBasketSelection();
       if (typeof window.updateBasketHighlights === 'function') window.updateBasketHighlights();
       scrayBgDeleteEnqueue(targets);
   });
}
window.showMoveFileModal = showMoveFileModal;
window.showRefreshFolderConfirmModal = showRefreshFolderConfirmModal;
window.renameFile = renameFile;
window.deleteFile = deleteFile;
window.moveFile = moveFile;
window.moveFileBetweenAccounts = moveFileBetweenAccounts;
window.deleteFolder = deleteFolder;
window.getFolderWebUrl = getFolderWebUrl;