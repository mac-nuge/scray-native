# scray-native changelog

Entries for scray-native. `changelog.html` in scray-browse merges this file with scray-picker's and scray-browse's `scray-changelog.md` into one log - see the convention at the top of scray-browse's copy.

## Entries

### picker 15.157 / native 15.230 — test: bulk delete runs in the background
<!-- 2026-12-09T13:19Z -->
- **Asked:** when deleting several files, carry on in the background instead of in the modal, so other things can be done meanwhile.
- **Change (`file-operations.js` `showBulkDeleteModal`, new `scrayBgDeleteRun` / `scrayBgDeleteEnqueue`):** the Delete N Files modal only confirms now. **Delete All** closes it straight away and the files are deleted one at a time, as before, behind a small grey pill at the top of the screen: *🗑 Deleting 3/7 · filename*. The pill lets taps through and sits clear of the corner dock; it hides while the rotated fullscreen player (FLS) is open and comes back after.
  - When the last file is done the pill goes and a green **🗑 Deleted 7 files** toast shows (the single delete's toast spot) instead of the alert to dismiss. If any failed, the *Deleted n of N … Failed:* alert still shows, so it can't be missed.
  - Another Delete All while one is running joins the end of the same run (the modal says how many are still going); a file already queued isn't added twice.
  - The basket's ticks are cleared when Delete All is tapped rather than at the end, so anything ticked during the run is left alone.
  - Leaving or reloading the page mid-run stops it; files not reached yet are left as they were.
  - Native keeps its 📱 / ☁ list and the local-vs-OneDrive warning; only the run moved out of the modal. iOS may pause the web view while the app is in the background, so the run carries on when you come back to it.
- **Tested:** `node --check`. jsdom with the real functions and a stubbed `deleteFile`: the modal closes on tap, the pill counts through, a second batch joins (overlap skipped), the pill hides under FLS, a failure gives the alert, a clean run gives the toast, Cancel deletes nothing. Not tried on the phone or in a browser.
- **Files:** picker `file-operations.js`, `VERSION`; native `assets/web/file-operations.js`, `assets/web/VERSION`.

### native 15.229 · browse 15.454 — test: download log phone then Hetzner and a foldable menu
<!-- 2026-12-09T12:29Z -->
- **Asked:**
  - (1) a download choice on the phone that goes from the phone straight on to Hetzner;
  - (2) a way to hide the menu at the top of download-log.php on the phone, which takes up too much room.
- **(1) 📱 This phone, then ⬆ to Hetzner** (`download-log.php` + `members-logbridge.js` + `ScrayMembers.swift`, **needs the IPA**). This is a third choice in the phone's download dialog, with *then delete it from the phone* (on unless unticked).
  - Each row is noted, as the computer's ⬇ Here, then ⬆ does (`dlg_relay`, `phone: 1`).
  - Once its download is done, the page gets an upload URL for the box folder (`upload_session`, the site's upload folder, else `<network>/<site>`).
  - The app sends the file with **its own phone uploader**, through new bridge ops `upload` / `uploadStatus` / `uploadForget` → `ScrayUploads` → the gateway's `/up/` receiver. The row shows *⬆ n% to the Storage Box*.
  - `upload_done` catalogues it (`on_phone: false`), and the row is marked uploaded exactly as Upload to library does. That part of `upDone` is now `upNoted`, shared by both. Then the phone copy is deleted with the usual Undo countdown.
  - A failure shows on the row (so in **Failed**) and in Activity.
  - **The catch:** the app's uploader reads from Scray's video folder, so the in-app browser's download folder (⋯ › Save Downloads To) has to be that folder or one inside it. If it isn't, the row says so.
  - The upload only accepts files the helper downloaded, or ones named the log's way.
- **(2) ▴ Menu / ▾ Menu** (`download-log.php`) is a button by the title on screens up to 900 px wide. Folded, only the title, the badge and the search stay; the views, filters, settings and the Add box go. It's remembered (`dlg_hdmin`).
- **Also:** the delete countdown says *from this phone* on the phone.
- **Tested:** `php -l`, `node --check`, and the real page in headless Chromium at phone width with a mock app bridge:
  - choosing the new option stored `{mode:'phoneup',del:true}`;
  - a download noted the row, then when done asked `upload_session` for `/TeenMegaWorld/Anal-Angels`, handed the file and URL to the app, polled it to finished, sent `upload_done`, marked the row uploaded with the box path and key, cleared the note and started the delete countdown;
  - the menu folded and stayed folded.
  
  The Swift was compiled by the Remote IPA build on the branch (see the PR). It hasn't been tried on a phone.

### native 15.228 · browse 15.453 — test: download log destinations for the phone
<!-- 2026-12-09T12:21Z -->
- **Asked:** the ⬇ destination dialog wasn't adapted for the phone. It still offered Chrome's Downloads folder, a folder inside it, Save as and ⬇ Here, then ⬆, none of which apply there.
- **Fix (`download-log.php`):** with the phone helper standing in for the extension, the dialog has two choices.
  - **📱 This phone:** into the in-app browser's download folder, named in the dialog, under the log's names. You upload it to the Storage Box yourself (⋯ › Upload). If no folder is chosen yet, it says to pick one with ⋯ › Save Downloads To.
  - **☁ Hetzner (server):** as on the computer, 1passforallsites only.
  - The phone's choice is kept apart from the computer's (`dlg_dest_phone`), so neither changes the other. The **⬇ to:** button reads *📱 this phone* or *☁ Hetzner (server)*.
- **Fix (native web layer, `members-logbridge.js`):** the stand-in's `hello` now passes on the download folder's name for the dialog. This needs Reload now only, no IPA.
- **Tested:** `php -l`, `node --check`, and the real page in headless Chromium at phone width with a mock app bridge:
  - the dialog showed the two choices, with the folder name;
  - choosing 📱 stored `{mode:'phone'}` and left the computer's saved *Save as* choice alone;
  - the downloads went to the download folder as before.

### native 15.227 · browse 15.452 — test: download log on the phone without the extension
<!-- 2026-12-09T11:20Z -->
- **Asked:** download-log.php on the phone said *Downloading from here needs the Scray download log extension, in Chrome on the computer*. Do everything the extension does on the phone too, apart from uploading to Hetzner, which is done by hand.
- **How:** with ⋯ › Members Helper on, the members helper stands in for the extension on download-log.php in Native's in-app browser, on the api.php host only. The page talks to it exactly as it talks to the extension (bridge.js's messages), so the log itself barely changes.
- **Native (needs the IPA):**
  - **`ScrayMembers.swift`:**
    - runs `members-scrape.js` + `members-logbridge.js` on the log page;
    - takes requests from that page;
    - three new bridge ops, for that page only:
      - `fetch`: a members page's HTML, with the browser's members sign-in;
      - `cancel`: stops a download it started, through the browser's own Cancel;
      - `delete`: a file it downloaded, or one named the log's way, from the download folder;
    - a finished download now carries its **oshash**, read from the saved file.
  - **`ScrayBrowser.swift`:** one more marked hook (`cancelJob`).
  - **Two small helpers:** `ScrayDownloadFolder.access` (the folder in its security scope) and `ScrayBrowserSync.apiHost`.
- **Native web layer (Reload now): `members-logbridge.js`** (new) answers the page's requests:
  - **scrape:** reads the scene page.
  - **download:** queued, so many at a time as the page's *at once* setting (default 2). It reads the scene's size link and downloads it to the browser's download folder under the log's name (`site-performers-title-720p.mp4`). Queued → downloading → done / failed and the file's oshash come back through `pull`, as the extension's events do, so the rows, Downloaded, Failed, Activity and the oshash StashDB check all work.
  - **dlCancel, directLink** (☁ server downloads of 1pass), **photos** (TeenMegaWorld's photo pages, 1pass's photo list) and **deleteFile**.
  - **Not on the phone:** a TeenMegaWorld photos zip, and ⬇ Here, then ⬆ (upload by hand: ⋯ › Upload). The download *folder* choices don't apply: everything goes to ⋯ › Save Downloads To.
- **Browse (`download-log.php`):**
  - The helper arrives after the page has started, so it sends **`scray-dl-ready`**. The page then checks again and starts what needs the extension: reading unread scenes, the event pull and the *at once* limit.
  - The badge reads **Phone helper** and says what it does.
- **Tested:** `php -l`, `node --check`, and the real download-log.php in headless Chromium with a mock app bridge:
  - the badge went from *No extension* to *Phone helper*;
  - scrape read a mock TeenMegaWorld scene;
  - a download was queued, the size link sent to the app under the log's name, and the row went to done with its file name, size, got_fmt and oshash;
  - deleteFile reached the app.

  The Swift was compiled by the Remote IPA build on the branch (see the PR). It hasn't been tried on a phone.

### native 15.226 — test: members helper reads scenes and save again for downloads
<!-- 2026-12-09T09:29Z -->
- **Asked:**
  - (1) The phone's members helper didn't fill in the scenes' details for the log.
  - (2) With *Ask Every Time*, dismissing the Save sheet by mistake left the finished download stuck in Downloads, and the only way out was to cancel it and download it again.
- **(1) `members-helper.js` (Reload now):** + Add all only put the links on the log, so those rows had no details. The phone had nothing doing what the desktop's *Read missing* does through the extension.
  - **+ Add all** now reads each scene it added. The helper runs inside the members site, signed in, so it fetches each scene page in the background, two at a time, reads it with the same `scrayDlScrape` as the scene bar, and saves the title, site, performers and their links, sizes, cover and photo count. The bar shows *Reading n of N…* with **■ Stop reading**.
  - **Read missing (N)** is on every page of the site. It reads this site's log rows with no title yet that aren't forgotten, including ones added on the desktop. A row that can't be read keeps why in `scrape_error`. Being signed out stops it and says so.
  - Each site's rows are read only on that site, since its sign-in works only on its own pages.
- **(2) `ScrayBrowser.swift` / `ScrayDownloadCenter.swift` (needs the IPA):**
  - **Cause:** the Save sheet's Cancel deleted the temp file and cancelled the row. A swipe-down never reached the delegate at all, and a sheet that never got shown was also lost. In both cases the row stayed at 100%.
  - **Now:** when a download finishes with *Ask Every Time*, its row is marked **Not saved yet - tap ⤓ to choose where** (orange) before the sheet opens.
    - Cancelling, swiping the sheet away, or the sheet never appearing keeps the file, and says *Not saved - Downloads › ⤓ to choose where*.
    - **⤓** on the row, or tapping the row, opens the Save sheet again. 🗑 drops it, along with its temp file.
    - **Clear** leaves rows still waiting to be saved.
  - Each open sheet is tracked separately, so a second download finishing doesn't take over the first one's row.
- **Tested:**
  - `node --check`.
  - In headless Chromium, the helper on a mock TeenMegaWorld model page with a mock bridge:
    - Add all put 4 on the log and read 3; the 4th answered HTTP 500 and its row says so;
    - Read missing then read an older row with no title, and left a 1pass row alone.
  - The Swift was compiled by the Remote IPA build on the branch (see the PR). It hasn't been tried on a phone.

### native 15.225 · browse 15.451 — test: members helper in the in-app browser
<!-- 2026-12-09T06:22Z -->
- **Asked:** the download log extension's job, in Scray Native, as an add-on that can be switched off or removed later. Choices made: 1passforallsites downloads go to the server, the phone copy is deleted after upload, and the switch lives in the browser's ⋯ menu. The plan is `claude/members-browser.md`.
- **Native — needs an IPA build (once):**
  - **`ScrayMembers.swift`** (new) is the whole add-on.
    - **The switch:** ⋯ › **Members Helper: On / Off**, per phone, off by default. While it's off nothing runs and the bridge refuses everything.
    - **The scripts:** on memberarea-x.com and members.teenmegaworld.net, once a page has loaded, it fetches `members-scrape.js` and `members-helper.js` from the web layer (the staging folder in the Remote app, else the IPA's copy). It runs them in a content world of its own, where the site's scripts can't see them.
    - **The `scrayMembers` bridge, from that world only:**
      - `hello`;
      - `api` → `dl_log` only, through `ScrayBrowserSync.call` with the phone's own key;
      - `download` → `WKWebView.startDownload` in that tab's session (its cookies and this phone's IP, which TeenMegaWorld's links are tied to);
      - `resolve` → where a 1pass download link leads, asked with the tab's cookies, for the server download;
      - `status`.
    - **Finished and failed downloads** are also passed to Native's own page as `window.scrayMembersEvent`, for the upload step still to come.
  - **`ScrayBrowser.swift`:** eight one-line hooks, each marked `// members helper`.
    - Registering and removing the handler; running it when a page loads; the ⋯ line.
    - In `decideDestinationUsing`, a members download takes the log's name with the file's own extension, with no Download? prompt (⬇ was the ask).
    - Noting the job it started; finished and failed.
  - **Removing it:** delete `ScrayMembers.swift` and `assets/web/members-*.js`, remove those lines, then build.
- **Native web layer — later changes come with Reload now:**
  - **`members-scrape.js`** is a copy of the extension's `scrape.js` (1.22), to keep in step.
  - **`members-helper.js`** is the bar at the foot of a members page. On a scene it shows the title, site, performers and what the log knows. It has **+ Add**, **📌 Mark**, **🚫 Forget / Remember**, the size (*Best under 1.5 GB* to start, over 1.5 GB marked ⚠ and red, and asked) and ⬇:
    - **TeenMegaWorld:** **⬇ To this phone**, under the log's name (`site-performers-title-720p`), with progress, then noted on the log as downloaded.
    - **1pass:** **☁ To the Storage Box**, the signed link queued with `srv_queue` to `1pass/<site>`.
    - **Other pages:** **+ Add all** / **🚫 Forget all** for the scene links on the page.
  - **Not yet:** uploading the phone's file to the Storage Box by itself, then deleting it. For now the bar says to upload it from Scray (⋯ › Upload). That comes next, with Reload now only.
- **Browse (`api.php`):** `dl_log` is allowed for a phone signed in with its own key (revocable from twofactor.php). Every other `dl_*` action, and the shared device key, are still refused.
- **Tested:**
  - `node --check` on both scripts, `php -l`.
  - In headless Chromium, the helper on a mock TeenMegaWorld scene with a mock bridge: it read the title, site, performer and two sizes; + Add put the details on the log; ⬇ asked for 720p as `anal_angels-holly_brougham-lets_get_rock-720p`; a finished status marked the row downloaded.
  - The Swift was compiled by running the Remote IPA build on the branch (see the PR). It hasn't been run on a phone.

### picker 15.156 / native 15.224 — test: DEL and MP4 replace jog circles
<!-- 2026-12-08T20:30Z -->
- **Asked:** make deleting quicker. In FLS and MPFS, swap the − jog circle for a delete button and the + jog circle for convert to MP4. Convert should start at 100% quality with the source deleted. After a delete, no alert to dismiss, just a small done toast like the bookmark one.
- **Circles (`player.js`, `style.css`):** the last two circles in the pause-menu row are now **DEL** and **MP4**.
  - **DEL** opens the same Delete modal as X in the "..." menu, for the video on screen. Nothing about the modal changed: Delete everywhere still needs the word typed.
  - **MP4** opens Convert to MP4 for the video on screen. A file that isn't on the Hetzner box gets the modal's usual explanation.
  - Frame stepping still works by dragging on the picture and with the left / right tap zones. `attachFrameStepHoldHandlers` is left in place but unused.
- **Convert defaults (`scray-convert.js`):** from the apps (the MP4 circle and the menu's *Convert to MP4…*), the form now starts at **100%** with **Delete the original** ticked. Both can still be changed before Convert. `open()` takes optional `quality` / `deleteSrc`; without them it starts at 70% and unticked as before. Browse's copy of the file wasn't changed, so its converter is the same as before (the copies now differ by this option).
- **Delete done message (`file-operations.js` `scrayDeletedToast`, `scray-config.js`):** a successful delete shows a small green toast instead of an alert: **🗑 Deleted**, **🗑 Deleted from Hetzner** or **🗑 Deleted everywhere**. It's in the bookmark confirmation's spot (inside the picture in FLS), has no Undo and lets taps through. It goes for every delete, not only the circle's. A delete that only half worked (*Deleted from OneDrive, but not from the phone…*) still shows the alert, and so does a failure. `scrayUndoToast` now treats `onUndo` as optional: without it there's no Undo button.
- **Tested:** `node --check` on the four scripts. In jsdom with the real `scray-config.js`: the delete toast has no buttons and lets taps through, a second one replaces the first, and the half-worked message goes to an alert. A bookmark toast still has Undo. Convert from `forApp`, with a stubbed api, opens at 100% with Delete the original ticked. Not tried on the phone or in a browser.
- **Files:** picker `player.js`, `style.css`, `scray-convert.js`, `scray-config.js`, `file-operations.js`, `VERSION`; native the same under `assets/web/`.

### native 15.223 — test: MPFS stays in on quick swipes
<!-- 2026-12-05T22:07Z -->
- **Reported:** after a few swipes MPFS drops out into a half-state. The player sits mid-screen, the page behind isn't visible or scrollable, and a double tap is needed to get back into MPFS.
- **Why (`player.js`, `playVideoInline` and the reload mask):** each swipe's play swaps the source, and the swap drops fullscreen for a moment. Since 15.219 a swipe is taken at any time, so a quick second swipe could land inside that moment.
  - That play read `fullscreen.active` as false, so it treated itself as not in MPFS. It neither masked nor went back in afterwards.
  - Meanwhile the first play, cut short by the second, lifted the mask in its error path. That ran the deferred "fullscreen didn't come back" teardown, which left MPFS.
- **Fix:**
  - **Overlapping plays:** a play that starts while an MPFS reload is still under way counts as an MPFS play (`window.scrayFsReloadPlain`), so it masks and goes back in like the first.
  - **Latest play owns the mask:** each play gets a number (`window.scrayPlayGen`). Only the latest lifts the reload mask, in both its success and error paths. A play cut short by a newer one leaves the mask to that one.
  - **Second reload keeps the first one's note:** a second `beginFullscreenReload` during one already running no longer forgets that the transient exit was deferred.
  - **Back in, not out:** an MPFS reload that ends without fullscreen back (`endFullscreenReload`, including the 5s safety lift) now goes back into MPFS instead of tearing down.
  - **Swipe down still leaves:** it sets `scrayMpfsExitAskedAt` and clears the MPFS intent, so a reload still under way doesn't put it back. If a reload is running, the teardown runs straight away.
- **Tested:** `node --check`. The reload helpers ran in jsdom: an overlapping second reload counts as MPFS and keeps the deferred flag; the end goes back into fullscreen; with a swipe down asked, the end tears down as before. Not tried on the phone.
- **Files:** `assets/web/player.js`, `VERSION`.

### native 15.222 — test: TT sets portrait not landscape
<!-- 2026-12-05T22:04Z -->
- **Asked:** TT (15.221) should set the orientation filter to portrait, not landscape. That was a slip in the request.
- **Change (`player.js`, `SCRAY_TT_ORIENT`):** `'L'` → `'P'`. TT now adds the tiktok tag, sets **Portrait**, plays X and enters MPFS. The button's tooltip in `index.html` says portrait.
- **Tested:** `node --check`. Not tried on the phone.
- **Files:** `assets/web/player.js`, `index.html`, `VERSION`.

### native 15.221 — test: TT button back, MPFS preloads next few
<!-- 2026-12-05T21:57Z -->
- **Asked:** bring back the TT corner button: it adds tiktok to the filter, sets landscape only and launches MPFS. Also, there's still a pause when swiping to the next video, so preload the start of the next few videos.
- **TT (`index.html`, `disguise.js`, `player.js`):** `#reelsCornerBtn` is back in the corner row after H, where it was before 15.213. It no longer opens the old TikTok overlay. One tap now:
  - adds the **tiktok** catalogue tag to the filter. It's added the way tapping the tag adds it, so other filters stay. The tag is matched against the list's own tag options ignoring case, spaces and hyphens (⚙️ `SCRAY_TT_TAG`).
  - sets the orientation filter to **Landscape** (⚙️ `SCRAY_TT_ORIENT`), the same as the list row's button.
  - presses X 250ms later, once the list has redrawn, and enters MPFS when that video starts playing (within 20s, ⚙️ `SCRAY_TT_MPFS_WAIT_MS`). This uses Plyr's own fallback fullscreen, so no second tap is needed. With the phone held landscape it is plain landscape fullscreen instead.
- **Preloading (`player.js`):**
  - **Several videos ahead:** MPFS now keeps the next **3** videos preloaded (⚙️ `MPFS_PRE_AHEAD`), not only the next one. They load one after another, nearest first, each in its own hidden muted `<video>`. Random keeps a queue of X's picks (`mpfsRandomQueue`, no repeats, cleaned when a filter changes). In order uses the next three in the list. A quick second or third swipe now finds its video already buffered. Before, a swipe made before the handover found nothing preloaded and waited.
  - **Longer warm-up:** each preview plays for 900ms (was 400ms, ⚙️ `MPFS_PRE_WARM_MS`) before rewinding, so more of its start is buffered.
  - **Ready on entering MPFS:** the videos ahead are lined up as soon as MPFS starts (TT or ⛶), not only after the next play.
- **Tested:** `node --check` on `player.js` and `disguise.js`. The MPFS section ran in jsdom with stubbed players:
  - random fills three slots with three different picks; a swipe takes the first and the queue refills to three, keeping the two already loaded
  - in order lines up the next three, wrapping at the end
  - swipe down still exits
  - TT adds the tag as the list spells it (tik-tok), sets Landscape, presses X and enters fullscreen on playing

  Not tried on the phone. Whether iOS holds three warmed previews smoothly, and whether the pause has gone, need the device. If it strains, set `MPFS_PRE_AHEAD` to 2.
- **Files:** `assets/web/player.js`, `disguise.js`, `index.html`, `VERSION`.

### native 15.220 — test: MPFS swipe down closes video
<!-- 2026-12-05T08:16Z -->
- **Asked:** in MPFS (the merged TikTok mode), keep swipe up for the next video, but make swipe down close the video again instead of going to the previous one.
- **Change (`player.js`, `setupMpfsSwipeExit`):**
  - Swipe up is unchanged: the picture follows the finger, the preloaded next video slides in.
  - Swipe down leaves MPFS (`plyrPlayer.fullscreen.exit()`, "⛶ Exit Fullscreen"), as it did before 15.213. Same distance / flick rule as the up-swipe. The picture still follows the finger down; short of the line it springs back.
  - A swipe down while a preview is still standing in calls off its handover and parks it before leaving, so nothing is left over the page.
  - Only the next video is preloaded now; the previous slot is no longer filled. The random / in-order "previous" code is kept but no swipe reaches it.
- **Tested:** `node --check`. Not tried on the phone.
- **Files:** `assets/web/player.js`, `VERSION`.

### native 15.219 — test: MPFS swipe again straight away
<!-- 2026-12-03T23:12Z -->
- **Asked:** after a swipe there was a short wait before the next swipe was taken and before the controls showed. Remove it, and rather wait for a video that hasn't loaded than have the swipe ignored.
- **Why it happened:** it wasn't on purpose. After a swipe the preloaded preview stands in until the player has loaded and caught up (15.217). Until that handover, new touches weren't tracked at all (`if (mpfsSlideIn || mpfsHandover) return`), and the 700ms between moves (`MPFS_NAV_COOLDOWN_MS`) ate a quick second swipe. The controls were there but under the preview.
- **Fix (`player.js`, `setupMpfsSwipeExit` and the handover):**
  - A swipe is taken at any time. The drag moves whatever is on screen as the picture: the preview still standing in (`mpfsLiveSlot`), or the player.
  - A swipe during a handover calls it off (`scrayMpfsAbortHandover`). The preview slides off the way the finger went and is parked, and the player behind it is parked off screen too. The new video then comes in as usual: its own preview if it's preloaded, otherwise it slides in once loaded. A swipe made that soon usually finds nothing preloaded yet, so that one waits for its video, as asked.
  - An earlier swipe's load finishing is no longer taken as the cue for the newer one. The slide-in and handover wait for their own swipe's load to start (`loadstart` after the swipe, `mpfsLastLoadStart`), with the existing timers as the fallback.
  - A touch on the control bar or progress bar while a preview is standing in switches to the player at once (`scrayMpfsHandoverNow`), so the controls come up without waiting for the catch-up.
  - Time between moves 700 → 300ms.
- **Tested:** `node --check`. In jsdom with stubbed players: the first swipe slides the preview in and starts its load; a second swipe straight after is taken, parks the preview, plays the next video and waits for its load; the slide-in waits for that load. Not tried on the phone.
- **Files:** `assets/web/player.js`, `VERSION`.

### native 15.218 — test: MPFS controls stay up, no loading card
<!-- 2026-12-03T23:05Z -->
- **Asked:** in MPFS (the merged TikTok mode), drop the loading card in the middle, which spoils the preloaded swipe. Keep all the controls showing, hide them with one tap on the screen, and bring them back by the usual rule (a touch where they are).
- **Loading card (`style.css`, `player.js`):** `#plyr-loading-overlay` ("Loading… n%") is hidden in MPFS and for the whole of an MPFS reload (`body.scray-no-loading-card`, set in `beginFullscreenReload`'s MPFS branch and cleared in `endFullscreenReload`). This outranks the loading hold's `display:block`. FLS and MPB keep it.
- **Controls (`player.js`, CONTROLS POLICY):** in MPFS on a touch device, the bar, progress bar and circles now stay up instead of hiding on the 2.25s timer. Both our timer and Plyr's own hides are refused while they're pinned.
  - **One tap on the picture** hides them. It waits 320ms (⚙️ `MPFS_TAP_HIDE_WAIT_MS`) to be sure it isn't the first of a double tap, so double-tap seeks leave them alone. Drags, swipes, scrubs, pinches and taps on buttons, the title, the pills or the controls themselves don't count.
  - **Back:** a touch that starts on the control bar or the progress bar, as before. They then stay up again. A pause still raises them too.
  - While put away, a new video loading (a swipe) doesn't bring them back. `scrayShowControlsNow` is skipped, and the loading hold's CSS doesn't apply under `body.scray-mpfs-ctl-off`.
  - Each new MPFS session starts with them up. FLS and MPB are unchanged.
- **Tested:** `node --check`. Not run on the phone: the tap / double-tap split and the controls' behaviour need the device.
- **Files:** `assets/web/player.js`, `style.css`, `VERSION`.

### native 15.217 — test: MPFS swipe without the pause
<!-- 2026-12-03T22:55Z -->
- **Reported:** 15.215's preloading didn't seem to work: there was still a pause between videos on an MPFS swipe.
- **Likely causes (`player.js`), all three fixed:**
  1. **The previews never buffered.** Their layer (`#scrayMpfsPre`) was `display:none` except during a drag, and iOS WebKit doesn't buffer media in a layer that isn't laid out. `preload="auto"` on iOS also stops at metadata anyway. So the swipe showed a video that only started loading then. The layer is now always laid out, with the previews parked a screen away and taking no taps. Each preview (next and previous) plays muted, off screen, for 400ms (⚙️ `MPFS_PRE_WARM_MS`) to buffer its start and decode its first frame, then rewinds and waits.
  2. **The handover was on a fixed timer.** The preview was removed 150ms after the mask lifted, while the player was often still seeking or buffering: that was the visible pause. Now the player is sent 0.4s ahead of the preview (⚙️ `MPFS_HANDOVER_LEAD_S`), the preview plays on, and the switch happens when the player is really playing at or past the preview's point (not paused, not seeking, enough buffered). It gives up after 3s at most (⚙️ `MPFS_HANDOVER_MAX_MS`).
  3. **The player started wherever it liked.** A preview under 0.3s in passed no start time, so the player could jump to the file's saved resume point first. A previewed swipe now always starts the player explicitly where the preview is.
- **Also:** the next videos are lined up 150ms after the one on screen starts playing (was 600ms), so a quick swipe isn't too early for them. The previous slot now preloads fully too. Nothing re-lines up the previews while one is still on screen waiting for the handover.
- **Tested:** `node --check`. In jsdom with stubbed players: the preview is shown and played on a swipe, the player is started at the preview's time, the handover waits and then clears, and the next / previous previews are refilled after it. Not tried on the phone. Whether iOS now buffers the hidden previews, and how the switch feels, need the device. If there's still a gap, the console's `[mpfs-pre]` lines are the place to look.
- **Files:** `assets/web/player.js`, `VERSION`.

### picker 15.153 / native 15.216 / browse 15.390 — test: Accept on every scene when browsing from a file
<!-- 2026-12-03T22:08Z -->
- **Asked:** when browsing StashDB from a video's Stash attempt, show the match button on every scene, including on a studio's or performer's page, since those scenes are already compared with the video (length etc.).
- **Apps (`file-operations.js`, picker and native alike):** the Stash modal opened the navigator without Accept when it started on a performer or studio: a name tapped in the player's title, or *View performer profile* from a cast chip. A navigator started from the search already kept Accept on every page, profiles included. These three entry points now open with Accept too, so every scene card on those pages has **Accept & submit**, the same `attachScene` as from the search. The navigator opened with no file (the Stash button's own find) still has none.
- **Browse (`scray-stash-profiles.js`):** a profile opened from a file (a Stash search card's studio or cast, or a grid row's name) already compared every scene with that file. Each scene now also gets **Accept & submit** under that comparison. It's the same `stash_submit` as the Stash search's cards (attach, submit the fingerprint to StashDB, import timestamps) and takes two clicks, as there (*Click again to submit*, 4s). Then it reads **✓ Matched** with the server's note, and the grid refreshes. **Stop comparing**, or a profile opened with no file, shows no Accept. Unlike the Stash search, a match made here doesn't open the Rename dialog afterwards.
- **Tested:** `node --check` on the changed scripts. The browse profile was run in jsdom with a stubbed api: Accept on each scene when opened from a file, the arm then submit, the done state and note, the grid refresh, and no Accept when opened without a file. The apps' change is the navigator's existing `canAccept` switch; not run on the phone.
- **Files:** picker `file-operations.js`, `VERSION`; native `assets/web/file-operations.js`, `assets/web/VERSION`; browse `scray-stash-profiles.js`, `VERSION.txt`.

### native 15.215 — test: FLS shorter bar, MPFS swipe preload
<!-- 2026-12-03T21:01Z -->
- **Asked:** the shorter progress bar was meant for FLS. Keep MPFS's bar as 15.213 / 15.214 left it, and make FLS's match. And in the merged TikTok mode (MPFS swipes), preload the start of the next video so the swipe is smooth.
- **FLS progress bar (`player.js`, `applyManualRotationStyles`):** the same as MPFS now. 14px more each side than the old 70px inset (⚙️ `PROGRESS_BAR_FLS_EXTRA_PX`), then 10% of the remaining length off each end (⚙️ `PROGRESS_BAR_FLS_TRIM`). The timestamp is in the bar's container, so it comes in too. MPFS's and MPB's bars are left as 15.214 made them. The FLS title still lines up with the old 70px inset (`FLS_TITLE_EDGE_INSET_PX`), not the bar's new start.
- **Swipe preload (`player.js`):** as TikTok mode did, two hidden `<video>`s (`#scrayMpfsPre`) hold what a swipe would go to. *Up* gets `preload="auto"`, so its start is buffered; *down* gets metadata only. They load 600ms after the video on screen starts playing, so they don't compete with it, and are dropped when a video plays outside MPFS.
  - **What a swipe goes to is now worked out beforehand** (`scrayMpfsTargetFor`). In order: the list's next / previous, wrapping, as > and < walk it. Random: up is the way forward after going back, otherwise X's pick made ahead of time. That pick comes from the new `scrayRandomFilteredPick` in `randomiser.js`, using X's own rule (the list as it stands, minus the last ten played). It is recorded as played (`scrayNoteRandomPlay`) only when it plays, and dropped if a filter change takes it out of the list. Down is the last video swiped away from.
  - **During a drag** the preview for that direction rides in from below / above with the finger. **On a swipe** it slides into place and plays, muted, while the real player loads the same video behind the reload mask, starting from the second the preview has reached. When the player is up (`endFullscreenReload`), it is moved to the preview's time if they're more than 0.35s apart, the preview is removed, and the sound comes from the player.
  - Pictures, the formats only VLC plays, and swipes made before anything has preloaded fall back to 15.214's behaviour: the new video slides in once loaded.
- **Watch for:** the preview is muted, so the first moment after a swipe (until the player takes over, typically under a second) has no sound. If iOS ignores `preload="auto"` for the hidden video, the swipe still slides but may show black or a still frame briefly.
- **Tested:** `node --check`. The swipe code was run in jsdom with stubbed players: random preloads X's pick, the swipe slides the preview in and plays the pick with the pick noted, the handover clears the overlay and the picture, the next preparation fills the down slot with the video swiped away from, and in order the slots hold the list's next / previous and a down-swipe plays the previous. Not tried on the phone. Smoothness and buffering need the device.
- **Files:** `assets/web/player.js`, `randomiser.js`, `VERSION`.

### native 15.214 — test: MPFS swipe slide, shorter bar, scrub readout left
<!-- 2026-12-03T20:27Z -->
- **Asked:** after 15.213, three more changes. Make MPFS swipes physically move the video, as TikTok mode did. Bring the progress bar in further, trimming 10% of its length off each end. Move the scrub time and % readout to the left so it doesn't cover the clock.
- **Swipe slide (`player.js`, `setupMpfsSwipeExit`):** the picture (`.plyr__video-wrapper`, moved with a transform) now follows the finger up or down. Past 70px, or a quick flick of at least 25px, it carries on off the screen and the move happens. The next video starts a screen below (or the one before, a screen above) and slides into place as the reload mask lifts (`scrayMpfsSlideInIfPending`, called from `endFullscreenReload`). A shorter drag springs back. Sideways drags are still the scrub's, decided after 12px. Up/down is ignored while zoomed in, during the one-finger zoom's tap-then-drag, and in the tail of a pinch. A second finger mid-drag sends the picture back. While it moves, the circles and tap grid (which ride in the wrapper) fade out and the player behind is black. Controls, the bar and the clock stay put.
  - `scrayMpfsNav` now decides straight away whether there is anywhere to go. In random order with nothing to go back to, the picture springs back with "Nothing before this one" instead of sliding off.
  - **Not like TikTok mode:** there the next video was already loaded underneath, so both slid together. MPFS has one player, so the next video slides in once it has loaded. On a slow load you see black first. The slide-in is skipped if loading takes over 9s. If no load starts at all, the old picture slides back after about 2s.
- **Progress bar (`style.css`):** in MPB and MPFS a further 10% of the bar's length now comes off each end (⚙️ `--scray-progress-trim: 0.1`), on top of 15.213's 14px a side, so it is 80% of 15.213's length. It's done on the container's padding, so the timestamp and bookmark labels move in with it.
- **Scrub readout (`player.js`, `showPlayerFeedback`):** the time and % shown while scrubbing (anywhere-scrub, jog, the bar's drag) now go top-left. Every other message stays top-right by the clock.
- **Tested:** `node --check`. In jsdom with stubbed players: a short drag springs back and clears; a long up-drag slides off, plays X, then slides the new one in from below and clears; a sideways drag is left alone; a down-drag goes back; a second down-drag with nothing before springs back. Not tried on the phone. How smooth it feels needs the device.
- **Files:** `assets/web/player.js`, `style.css`, `VERSION`.

### native 15.213 — test: MPFS swipe nav and toggles, scrub pct, bar inset
<!-- 2026-12-03T20:17Z -->
- **Asked:** three player changes in Native. Bring the progress bar in a bit at the ends, more like Picker's. Show % elapsed next to the time while scrubbing. Fold TikTok mode into MPFS: keep MPFS, and add TikTok mode's swipe up / down between videos and its order and orientation toggles.
- **Progress bar (`style.css`, new block at the end):** in MPB and MPFS the bar's container gets 14px more side padding (⚙️ `--scray-progress-side-extra`), so the bar stops further from the screen's edges. Done as padding so the timestamp above and the bookmark labels below come in with it. FLS keeps its own 70px inset. **Found:** Picker's and Native's bar CSS is the same, so this makes Native's shorter than the code says Picker's is. If it should go further in, or less, that one variable is the knob.
- **% elapsed (`player.js`, `scrayScrubStamp`):** every scrub's feedback box (anywhere-scrub, paused jog, dragging the progress bar) now reads e.g. `12:34 · 37%`. Whole percent. The always-on played / left timestamp is unchanged.
- **TikTok mode folded into MPFS (`player.js`, `scrayMpfsNav`):**
  - **Swipe up** in MPFS plays the next video, **swipe down** the one before. This takes over swipe down, which used to *exit* MPFS. The double tap's fullscreen quarter and the ⛶ button still exit.
  - **🔀 / ➡️ circle:** random or in order. It uses TikTok mode's saved setting (`scray_reels_order`), so it starts as TikTok mode was left. Random is the default. *In order:* up and down are > and < (the list the video was played from, wrapping at the ends). *Random:* up is X (random from the filtered list). Down goes back through the videos swiped away from, newest first (up to 50). Swiping up again after going back retraces them before drawing a new random one. Playing something any other way (a circle, the list) drops the way forward.
  - **▯▭ / ▭ / ▯ circle:** the page's orientation filter (All > Landscape > Portrait), the same as the list row's orientation button, so X and > follow it straight away. Blue while a filter is on. It stays set after MPFS ends, and changing the filter elsewhere updates the circle.
  - The two circles sit where TT was, side by side above the right-hand end of the circle row, MPFS only, and fade with the other circles.
  - The swipe plays are deferred off the touch stack and limited to one per 700ms. MPFS survives the change of video through the existing fullscreen restore in `playVideoInline`.
- **TikTok mode removed:** `scray-reels.js` is deleted and no longer loaded. The corner TT button, the MPFS TT circle, the orientation button's TikTok step, and the overlay's hooks in `player.js`, `ui.js` and `disguise.js` are gone. Its MPFS/FLS hand-back and its own "next after delete" went with it. Picker's copy of TikTok mode is untouched.
- **Watch for:** an old note in `player.js` says a swipe-triggered video change once froze WKWebView. The X and > circles already change video from a touch without trouble, and this goes through the same paths after a `setTimeout`, so it shouldn't recur. If a swipe ever leaves the player stuck, that is the first place to look.
- **Tested:** `node --check` on every changed script. The swipe-navigation and toggle code was run in jsdom with stubbed players: random up / down / back / forward, in order calling > and <, the order toggle saved, the orientation cycle, and the % stamp. Not tried on the phone. The swipe gesture itself and how the circles look need the device.
- **Files:** `assets/web/player.js`, `style.css`, `randomiser.js`, `ui.js`, `disguise.js`, `index.html`, `scray-reels.js` (deleted), `VERSION`.

### picker 15.152 / native 15.212 / browse 15.386 — test: Rename suggested button
<!-- 2026-12-03T19:52Z -->
- **Asked:** wherever a suggested name is offered, a **Rename suggested** button beside Rename that does the rename in one tap, instead of Use suggested then Rename.
- **Browse (`scray-rename-extras.js`):** the shared single-file Rename dialog now puts a green **Rename suggested** button just before the form's own Rename, shown only once a suggestion has loaded. One tap puts the suggestion in the box and submits the form, so the page's own rename runs with all its checks. That covers every page using the shared dialog: data-explorer (including the Rename that opens straight after a Stash match there), bulk-stash, migrate and mp4-match. It renames to whichever suggestion the green row shows: the full one to begin with, or the one without the parent after Use without parent or P. It is disabled whenever Rename is (while a rename runs). Hovering it shows the name it will use.
- **Browse data-explorer bulk rename:** **Rename suggested (n)** beside Rename does Use suggested for all, then Rename. Rows without a suggestion keep what is in their box (a hand-typed change still gets renamed, as Rename would). If a name then clashes or isn't allowed, it stops and marks the rows, as Rename does.
- **Picker / Native rename modal (`file-operations.js`):** a green **Rename suggested** between Rename and Cancel when there is a suggestion. It renames to the shown suggestion (full, or without the parent after Use without parent) through the same `scrayDoRename`, so the stash-name carry-over and refresh all still happen. The Stash modal's *Rename too?* / *Edit name* open this modal, so it's there after a match too.
- **Picker / Native bulk rename (`scray-bulk-rename.js`):** **Rename suggested (n)** beside Rename does the same as data-explorer's.
- **Left as they were:** the Stash hunt's rename buttons and the after-match chips already rename to the suggestion directly, with a deliberate second tap to confirm. Manage data's rename sheet already shows the suggestion as the new name, and convert's suggested-name option is a choice in the convert form, not a rename.
- **Tested:** `node --check` on every changed script. In jsdom: browse's shared dialog (button appears beside Rename, uses the without-parent suggestion after that is picked, follows Rename's disabled state, no duplicate on reopening, hidden with no suggestion); Picker and Native's rename modal and bulk rename with a stubbed `renameFile` (the right names are renamed). Not tried in a real browser or on the phone.
- **Files:** browse `scray-rename-extras.js`, `data-explorer.html`; picker and native `file-operations.js`, `scray-bulk-rename.js`; the version files.

### picker 15.151 / native 15.211 — test: swipe actions on misc folder lines
<!-- 2026-11-21T08:55Z -->
- **Asked:** let the swipe actions work on the *misc <100mb* folder lines in the list.
- **Found:** the swipe only took file rows. `rowFrom` turned away any `li.lc-group`, so a folder line didn't move. The files inside an opened group already swiped as normal rows.
- **Change (`render.js`, `scrayGroupSwipeSpec`):** a folder line swipes with the same buttons from Settings > Swipe actions, and each one acts on every file in the folder:
  - **B:** puts the folder in the basket, or takes it out if it is all in (same as the line's own button; it reads −B then).
  - **D:** Download all.
  - **P:** plays the folder's first file.
  - **S**, **R**, **Move**, **Del** and **Ref:** the bulk-select bar's action, run on the folder's files.
  - **Fold:** refreshes the folder.

  Buttons that only make sense for one file (score, bookmarks, stats, copy name, link, F tally, Hetz) are left off the folder line, so it shows only the ones that apply. Full swipe runs the outer one as usual. The swipe starts only from the line itself, not from the buttons in an open folder's body. Button colours come from a file's own buttons.
- **Bulk select (`scray-bulk-select.js`):** `scrayBulkSelection.run(action, files)` runs one of the bar's actions on given files. Whatever is ticked in bulk select is left alone, and the bar's count isn't used for the progress.
- **Settings:** the Swipe actions hint mentions the folder lines.
- **Tested:** `node --check` on all four files; in jsdom, a folder line with two files offers P, B, D, S, R, Move, Del, Ref and Fold, and leaves score, bookmarks and stats off. Each one hands both files on, and P plays the first. The swipe gesture itself wasn't run in a browser or on the phone.
- **Files:** picker `render.js`, `scray-bulk-select.js`, `VERSION`; native `assets/web/render.js`, `assets/web/scray-bulk-select.js`, `assets/web/VERSION`. Web only, no IPA build needed.

### picker 15.150 / native 15.210 — test: Perf column taps like performer tag
<!-- 2026-11-21T07:55Z -->
- **Asked:** tapping the performers column in the list should do the same as tapping the performer tag; with several performers, open a modal listing them all to choose from, male performers included.
- **Perf column (`render.js`, `scrayPerformerColumnTap`):** one StashDB performer opens that performer's tag modal (filter / add to search / Stash nav, `scrayPerformerChoice`). Several open a new **Performers** modal. The count takes in the whole cast (`performerListAll`): the column names only the women and non-binary performers, but a scene with one woman and a man still gets the modal. A row with no StashDB cast, where the column shows the last folder, opens that folder's filter / search / exclude modal, as the folder tag does.
- **Performers modal (`scray-stash-nav.js`, `scrayPerformerPick`):** one line per performer, men included and marked ♂ (`performerListM`). Tapping a name opens its tag modal; the performer filter already matches the whole cast, so filtering by a man works. Tick boxes beside the names, with **Filter by ticked**, **Add ticked to search** and **Tick all** / **Untick all**, act on several at once. A ✓ after a name means it is already in the filter.
- **Settings > Tap a column:** Perf has a new choice, **Performer tag (filter / search)**, and it is now Perf's default (was Play). A device that had saved its taps with Perf on Play moves to the new choice once; choosing Play again afterwards sticks. History and the basket have no tap settings, so there a tap on the performers text does the same.
- **Tested:** `node --check` on both files in both apps; the Performers modal in jsdom (lists the names with the man marked ♂, ticking two and Filter by ticked adds both, tapping a name opens its tag modal). Not run in a browser or on the phone.
- **Files:** picker `render.js`, `scray-stash-nav.js`, `VERSION`; native `assets/web/render.js`, `assets/web/scray-stash-nav.js`, `assets/web/VERSION`. Web only, no IPA build needed.

### picker 15.149 / native 15.209 / browse 15.383 — test: Stash get auto-got and hide got
<!-- 2026-11-17T22:35Z -->
- **Asked:** when a file matches a scene on the Stash get list, tick it off as got but leave it in the list, and add an option to filter the got ones out of the view.
- **Server (browse api.php, `stash_get`):** every call to the list (list, add, remove, got) first ticks off any scene a live library file is matched to (`stash_matches` joined to a non-deleted `videos` row - the same test as `in_library`), setting `got_at` and a new `got_auto = 1`. The row stays in the list. Items now carry `got_auto`. Two new columns, added on first use (`got_auto`, `keep_open`, both default 0), so nothing needs migrating by hand.
- **By hand wins:** ticking *Got it* by hand clears `got_auto`. Undoing a got puts the scene back to *to get* and sets `keep_open = 1`, so the auto-tick leaves it alone from then on, even if a matched file is still there. A matched file that is later deleted does not un-tick the scene.
- **Hide got:** a **Hide got** / **Show got (n)** button in the Stash get views of the apps (picker, native) and the data explorer leaves the Got section out; the scenes stay on the list. It shows once something is got, and the choice is remembered (`scray_get_hide_got`; each app and the data explorer keep their own copy).
- **Apps:** opening Stash get now re-reads the list every time (it used to read it once), so a scene whose file has just been matched shows as got without a reload. A card ticked off that way reads *Now in your library - ticked off as got*.
- **Tested:** `php -l`; the migration and the auto-tick query in SQLite on a small stand-in (matched, deleted-file, undone-by-hand and unmatched scenes; the migration run twice); the data explorer in headless Chrome with a stubbed list (Hide got hides the section, the count stays, it is remembered after a reload). Not run against the real api.php, and the apps' change isn't run in a browser or on the phone.
- **Needs:** browse deployed (its push does that) for the auto-tick; the apps without it just show the list as before.
- **Files:** browse `api.php`, `data-explorer.html`, `VERSION.txt`; picker `scray-stash-nav.js`, `VERSION`; native `assets/web/scray-stash-nav.js`, `assets/web/VERSION`. Web only.

### picker 15.148 / native 15.208 / browse 15.382 — test: Stash get list in data explorer, Unblur all in Stash get
<!-- 2026-11-17T22:20Z -->
- **Asked:** is the Stash get list in the data explorer, and if not, add it; and add an Unblur all option to the Stash get modal.
- **Found:** the list (`stash_get`, browse 15.372) was only in the apps' Stash modal. Browse had the table and the api but no page showing it.
- **Browse (data-explorer.html):** a **📥 Stash get** button beside Profiles… opens a dialog with the same list: scenes still to get, then a collapsed *Got* section. Each card has the cover, title, studio and date, cast, and *Now in your library* when a live file is matched. **Got it ✓** / **Got - tap to undo**, **Remove** (tap twice, as in the apps) and a **StashDB ↗** link. Covers are blurred; **Unblur all** (or **Blur all**) switches every one, and three taps within two seconds on one cover unblurs just that one. Reload re-reads the list; Esc closes it. It uses `stash_get`, which isn't privileged, so no api.php change. The list is still filled from **+ Stash get** in the apps - browse's own Profiles panel has no such button yet.
- **Apps (`scray-stash-nav.js`, picker and native alike):** the Stash get view gets the same **Unblur all** / **Blur all** button the performer and studio pages have, in a row above the list (shown when a saved scene has a cover). It's the existing `revealAll` switch, so it also covers the covers in the list's *Got* section and carries across views as before.
- **Tested:** `node --check`; data-explorer in headless Chrome against a stubbed `stash_get`: the list and counts, Unblur all / Blur all, three taps unblurring one cover, Got it, tap-twice Remove (sending `remove` with the id), Esc closing it. The apps' change is one row of markup using the existing button and handler; not run in a browser, and not tried on the phone.
- **Files:** browse `data-explorer.html`, `VERSION.txt`; picker `scray-stash-nav.js`, `VERSION`; native `assets/web/scray-stash-nav.js`, `assets/web/VERSION`. Web only, no IPA build needed for the Remote app; the offline release IPA carries it.

### native 15.207 — test: close button in browser menu
<!-- 2026-11-17T22:05Z -->
- **Asked:** a Close button at the bottom of the browser's ⋯ menu, to close the menu.
- **Change (ScrayBrowser.swift, `moreMenuElements`):** a new **Close** line (xmark) in its own group, returned first. The menu opens upward from the bottom bar with the first group nearest the button (`.priority`, 15.202), so first is the bottom line, under Home. It does nothing itself: tapping any line closes a pop-up menu, so this is just a target for when ⋯ was opened by accident. If the controls layout puts ⋯ at the top of the screen, the menu opens downward and Close is the first line instead.
- **Not changed:** the other lines and their order, Browser Controls, Last Closed Tab.
- **Tested:** not run - Swift, so it needs an IPA build (offline release and remote). Nothing else in the web layer moved.
- **Files:** native `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION`. **IPA build needed.**

### picker 15.147 / native 15.206 / browse 15.381 — test: find and replace in bulk rename
<!-- 2026-11-17T21:45Z -->
- **Asked:** after 15.146 / 15.205 / 15.380 put find and replace in the single rename modals, add it to the apps' bulk *Rename N files* modal and to any other bulk rename.
- **Bulk renames covered:**
  - The apps' bulk select ✎ modal (`scray-bulk-rename.js`, the same file in picker and native).
  - Browse's data-explorer bulk rename (*RENAME N FILES*).
  - Manage data's **Clean renames** sheet.

  The CSV bulk rename/delete in the apps isn't included: it takes its names from the CSV, so there's no name box to edit.
- **What it does:** the same row as the single rename. A **⇄ Find & replace** button opens *Find* → *Replace with*, **Match case**, a live count and **Replace all** (Enter in either field does the same). Here it runs on every name in the list at once, apart from rows already renamed. The count reads *n matches in m files*. It's plain text, it ignores case unless Match case is ticked, a blank replacement removes the text, and the extension is never touched. Only the boxes change: the Rename button still renames. **Undo** puts back each name the last replace changed, as long as none of them has been edited since. Text selected in one row's box goes into *Find* when the row opens.
- **Remembered:** each app's Find / Replace with / Match case are shared with its single rename modal (`scray_rename_fr_v1` in the apps, `scray_browse_rename_fr_v1` in browse), so a clean-up set up in one is ready in the other. Whether the row is open is kept separately for each modal.
- **Per place:**
  - **Apps:** the bulk modal repaints itself as you edit, so the row is redrawn from saved state and typing in *Find* only updates the count, which keeps the keyboard up. On a phone the button gets its own full-width line under Use suggested / Use without parent / Reset.
  - **data-explorer:** the button is in the bar beside Reset all, with the row under it; it reuses `scray-rename-extras.js`'s styles (exported as `frCss`). The single dialog's settings save now keeps the bulk dialog's open state.
  - **Manage data:** the button is in the Clean renames bar. It works on the ticked rows, or every row shown when none are ticked, and the note says which. A replaced name counts as an edit (or as no edit, if it ends up back at the suggestion). As everywhere on that page, Esc in *Find* just leaves the box; Esc in *Replace with* closes the row.
- **Tested:** `node --check` on the JS files and the pages' inline scripts. Headless Chrome:
  - **Apps** (each repo's bulk module with its `style.css`, at 390px): `%20` → space across two files (10 matches), then removing a prefix, Undo, case-blind vs Match case, a selection filling Find, Esc closing the row without closing the modal, and Rename sending the replaced names.
  - **data-explorer** (the real page with a stubbed api): the same steps, plus Undo being withdrawn once a replaced row is edited, and Esc closing the row but not the dialog.
  - **Manage data** (the real page): shown vs ticked rows, Undo, the extension left alone, a half-typed edit included, Esc in *Replace with*.
  - Not tried on the phone or against the real box.
- **Files:** picker `scray-bulk-rename.js`, `VERSION`; native `assets/web/scray-bulk-rename.js`, `assets/web/VERSION`; browse `data-explorer.html`, `manage-data.html`, `scray-rename-extras.js`, `VERSION.txt`. Web only, no IPA build.

### picker 15.146 / native 15.205 / browse 15.380 — test: find and replace in rename
<!-- 2026-11-17T21:21Z -->
- **Asked:** in the rename modals, a find and replace that swaps chosen bits of text inside the file name.
- **Apps (picker and native `file-operations.js`, `showRenameModal`):** a new **⇄** button at the end of the word-selector buttons opens a row under them: *Find* → *Replace with*, **Match case**, a live match count and **Replace all** (Enter in either field does the same). Every occurrence in the box is swapped. It's plain text, not a pattern, so `.` means a dot, and it ignores case unless Match case is ticked. Leave *Replace with* blank to remove the text. **Undo** puts the box back as it was before the last replace, as long as nothing else has changed it since. Only the box changes: Rename still does the renaming and the extension is never touched. Words picked in the word selector (or text selected in the box, but not the whole name) go into *Find* when the row opens, and the cursor goes to *Replace with*. Find, Replace with, Match case and whether the row was open are remembered (`localStorage scray_rename_fr_v1`), so the same clean-up can be run file after file. The count stays right however the box changes (typing, tag pills, Use suggested, the bracket buttons). Styles are added from the JS, so `style.css` isn't touched. Native's Everywhere / phone-only checkbox and the hidden `opts.auto` path aren't affected.
- **Browse (`scray-rename-extras.js`):** the same thing for the shared rename dialog in bulk-stash, data-explorer, migrate and mp4-match. A **⇄ Find & replace** button sits under the suggested-name line and opens the same row. Enter replaces instead of submitting the rename and Esc closes the row. Text selected in the box goes into Find. Settings are remembered separately (`scray_browse_rename_fr_v1`). The P parent / no-parent key only listens on the name box, so typing a p in Find isn't caught.
- **Tested:** `node --check` on all three files. The apps' modal (each repo's real `file-operations.js` and `style.css`) in headless Chrome at 390px: `.` → space (2 matches), case-blind vs Match case, removing `_` then Undo, `$` replaced literally, the row reopening with its settings, a word-selector pick filling Find, Enter not renaming, then Rename sending the replaced name. Browse's dialog with bulk-stash's markup and CSS: the same steps, plus Enter in the fields not submitting, Esc closing the row, and a second open not adding a second row. Not tried on the phone.
- **Files:** picker `file-operations.js`, `VERSION`; native `assets/web/file-operations.js`, `assets/web/VERSION`; browse `scray-rename-extras.js`, `VERSION.txt`. Web only, no IPA build.

### native 15.204 — test: TikTok mode order and orientation toggles back
<!-- 2026-11-17T21:20Z -->
- **Asked:** bring back TikTok mode's shuffle / in-order toggle and its orientation toggle (15.203 took them out) - they were useful.
- **Order (scray-reels.js):** 🔀 / ➡️ beside sound, as in 15.184-15.202: random is this video first, then the list shuffled and reshuffled when it runs out; in order walks the list as > and < do, now wrapping at both ends (15.203). Switching keeps the video on screen. Remembered in `scray_reels_order` as before (random unless set), so it opens the way you last left it.
- **Orientation:** ▯▭ / ▭ / ▯ beside it, cycling portrait and landscape > landscape only > portrait only. It now IS the page's orientation filter (All / Landscape / Portrait), not a setting of its own: it shows the filter as it is when the mode opens, a tap changes the filter, the list redraws and what comes next follows it. Unlike 15.191-15.202 the mode still doesn't set the filter on the way in or put it back on the way out (15.203), so a change made here stays - like any filter change. `scray_reels_orient` is no longer read.
- **Kept from 15.203:** the ways in carry the video on screen in from the same second, the MPFS and FLS buttons, no tag changes.
- **Buttons:** six in the row again (sound, order, orientation, Stop, MPFS, FLS), still 13px; padding 6 x 10 and 5px gaps so the row fits a 375px screen.
- **Tested:** `node --check`; the overlay in headless Chrome at 375 and 390px: opens random by default (🔀, counter 1, 2, ...), the toggle switches to in order (➡️, place in the list, remembered) and walks and wraps 4, 5, 1, 2, ...; the orientation button cycles the filter All ▯▭ > Landscape ▭ > Portrait ▯ with a change event each time; the filter isn't touched by arming or leaving; the row sits inside the screen below the title. Not tried on the phone.
- **Files:** native `assets/web/scray-reels.js`, `assets/web/VERSION`. Web only, no IPA build needed for it.

### native 15.203 — test: TikTok mode is just another player mode
<!-- 2026-11-17T21:05Z -->
- **Asked:** make TikTok mode simply a toggle to that player type, like FLS, MPFS and MPB, rather than a mode with its own video order and the rest; in it, offer FLS as well as MPFS, with bigger buttons; keep the existing ways in.
- **Gone (scray-reels.js):** the random / in-order button and its own random run (`scray_reels_order` no longer read), the orientation button and setting (`scray_reels_orient`), and everything the mode did to the page while it ran - it no longer sets the orientation filter or lifts "soft" out of the excluded tags, on the way in or out. It plays any video the web player can decode, whatever its orientation (a landscape one letterboxed, as before).
- **Order:** swiping walks the list the video was played from in its own order, the same as > and <, wrapping at both ends (past the last comes the first, before the first the last). The counter shows the place in that list (12 / 87). A filter or search change while it runs (a tag in the title, say) still re-targets what comes next, from where this video sits in the new list.
- **Ways in (unchanged buttons, new behaviour):** the orientation button's TikTok step, the corner TT and the MPFS TT circle now all do the same thing: switch the video on screen into TikTok mode from the same second (new `scrayReelsFromPlayer` in player.js). With nothing loaded, they turn the mode on and press X, as before. The orientation button's cycle is unchanged (Portrait > TikTok > All); TikTok leaves the filter where it was, so Portrait stays on until the cycle moves on.
- **Ways out:** **MPFS** and new **FLS** carry the video on screen, from the same second, into that player (FLS through the rotate button's own `toggleManualRotation`, which goes fullscreen first); **Stop** closes the overlay. All three end the mode.
- **Bigger buttons:** sound, Stop, MPFS, FLS at 13px with 6 x 12 padding and 6px gaps (were 10.5px, 3 x 7, 4px); the title sits a little higher to stay above them.
- **Tested:** `node --check` on the three files. The overlay in headless Chrome with a real clip: TT with nothing loaded turns the mode on and presses X, filter untouched on and off; five videos opened at the 4th, down four times read 5, 1, 2, 3 and up seven times 2, 1, 5, 4, 3, 2, 1 (wrapping both ways, in list order); the button row is sound / Stop / MPFS / FLS at 13px, clear of the title; FLS hands the video on screen to the player in FLS mode and ends the mode. Not tried on the phone; the switch into FLS itself wasn't run (no player in the test).
- **Not changed:** picker - its TikTok mode is still the older one from before native 15.184.
- **Files:** native `assets/web/scray-reels.js`, `assets/web/player.js`, `assets/web/randomiser.js`, `assets/web/VERSION`. Web only, no IPA build.

### native 15.202 — test: browser menu at bottom, last closed tab, no %20 in downloads
<!-- 2026-11-17T20:25Z -->
- **Asked:** in the in-app browser, move ⋯ to the bottom bar between + and Tabs; move Home into the ⋯ menu as one of its lines; make the menu's list a little smaller; add Last Closed Tab to the menu to reopen the tab closed last. And downloaded files shouldn't come out with `%20` where a space should be.
- **Layout (ScrayBrowserControls.swift):** the default is now downloads at the top; ‹N, back, forward, last tab, reload, +, ⋯, tabs, ✕ along the bottom; Home in the menu. A layout already saved on the phone (Browser Controls) gets just those two moves, once (`scray.browser.controls.moved15202`): ⋯ goes in front of Tabs (after + if Tabs isn't in the bar, else last), Home to the top of the menu list; everything else stays as arranged, and the editor can move them again afterwards. Reset's message says the new default.
- **Smaller list:** the ⋯ menu is now a pop-up menu from the button (`UIMenu`, built fresh each time it opens) instead of an action sheet. The sheet's tall rows and large text filled most of the screen; a menu's rows are smaller, and it opens from ⋯ itself. Four groups with dividers: the controls placed in the menu (Home) and Last Closed Tab; the page (streams, favourites, Open in Safari); the browser (history, logins, NordVPN, download folder); Jira and Browser Controls. The first lines sit nearest the button, so from the bottom bar Home and Last Closed Tab are under the thumb. The Cancel line is gone - tapping off the menu closes it.
- **Last Closed Tab:** closing a tab (✕, the tab list, a batch close, a page closing itself) remembers its address and its back / forward history (`WKWebView.interactionState`), up to 20. The line reopens the most recent at its old place in the list (never among the pinned tabs) with that history, then the one before, and so on; greyed out when there's none. Fresh tabs that never reached a page aren't remembered. Kept while the app runs, including across closing and reopening the browser, not across a restart.
- **%20 in downloads:** names taken from an address kept their escapes. `percentDecoded` turns each `%XX` back into its character (twice at most, for `%2520`), and leaves a name alone if its escapes don't make text (`100% off`). Applied in `sanitizedFilename` before slashes and colons are made dashes (so `%2F` can't make a folder), which every download now goes through - plain web downloads (WKDownload's suggested name, which used to skip it), page blob downloads and Picker's queued downloads - and to the stream names, on the phone and sent to the server.
- **Tested:** not compiled here (no Xcode); the remote IPA build was run on the branch before merging as the compile check. Not tried on the phone.
- **Files:** native `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayBrowserControls.swift`, `assets/web/VERSION`. **Needs a new IPA build.**

### picker 15.145 / native 15.201 — test: Modified in the Date sort
<!-- 2026-11-17T20:05Z -->
- **Asked:** add the modified date to the Date sort's choices, alongside Created, Played and the rest.
- **Change (randomiser.js):** a new `modified` key in `SCRAY_LIST_SORT_KEYS`, reading the file's own last-modified date (`lastModifiedDateTime` - OneDrive's, the box's mtime, or the catalogue's `last_modified_date`, which the sync already maps to it), and a **Modified** item in the Date menu, second after Created. It behaves like the other dates: picking it swaps it in for whichever date was in the sort, picking it again cycles newest first / oldest first / off, and files with no modified date go last either way. The Date button then reads `Modified ↓`.
- **Also:** the Date button's tooltip lists modified (picker `index.php`, `bookmarks.php`; native `index.html`, `bookmarks.html`).
- **Not changed:** an open row's details line still shows Created, not the date being sorted on.
- **Tested:** `node --check`, `php -l`; headless Chrome with each app's randomiser.js: the menu lists Created / Modified / Played / Migrated / Released, newest and oldest first order correctly (including a row with only `last_modified_date`), the undated row goes last both ways, and the button reads Modified with its arrow. Not tried on the phone.
- **Files:** picker `randomiser.js`, `index.php`, `bookmarks.php`, `VERSION`; native `assets/web/randomiser.js`, `assets/web/index.html`, `assets/web/bookmarks.html`, `assets/web/VERSION`. Web only, no IPA build.

### picker 15.144 / native 15.200 — test: hidden FLS title not tappable
<!-- 2026-11-17T19:55Z -->
- **Reported:** in FLS the title bar could still be tapped after it had faded out with the controls.
- **Cause:** the bar's fade rule (`.plyr--hide-controls .fls-video-title { pointer-events: none }`) was outranked twice. FLS's own `body.manual-rotate-landscape .fls-video-title { pointer-events: auto }` is more specific, so the bar kept taking taps, and its click handler swallowed them before the double-tap zones under it. The fullscreen `body.fullscreen-active #inlineVideoContainer *` rule (an id, `!important`) handed `pointer-events: auto` back to everything inside the now-playing strip, so its crumbs and filename stayed live even though the strip itself was switched off. Only the "..." and the tag pills had their own hide rules that beat it.
- **Change (style.css):** one rule after the tag-pill hide rules switches off the bar and everything in it while it's faded, in FLS and MPFS - with an `#inlineVideoContainer` variant to beat the `*` rule, and one without for a bar outside that container. Same exceptions as the existing rules: a video load holding the bar up, and the filter being edited. A tap where the hidden title sits now reaches the player underneath.
- **Tested:** headless Chrome with the real style.css: faded - bar, crumbs, filename all `none` (were `auto`); shown, loading and filter-editing unchanged (`auto`). Not tried on the phone.
- **Files:** picker `style.css`, `VERSION`; native `assets/web/style.css` (same rule), `assets/web/VERSION`. Web only, no IPA build.

### picker 15.143 / native 15.199 / browse 15.377 — test: Duration diff searches all of a profile's scenes
<!-- 2026-11-17T10:35Z -->
- **Asked:** comparing a file on a studio profile and sorting by Duration diff, the right scene didn't show though it exists (narrowing the search found it). Suspected the sort only covered the first batch; make it cover everything the studio has.
- **Cause:** confirmed. A profile's scenes come 25 a page, newest first, and Duration diff only reordered the pages already loaded. A scene from years back sat unloaded.
- **Server (browse api.php, `stash_nav` ops `studio` and `performer`):** with `by_dur: 1` and a compared file that has a length, the server asks StashDB for the profile's scenes - its filters kept (performers, sub-studios, studios / networks, co-performers) - sorted by DURATION. StashDB can sort by length but has no length filter, so it finds where the file's length falls in that order with rounds of 24 one-scene probes in a single request each (about 4 StashDB requests in all, even for a studio of 8,000), then returns the two 100-scene pages around that point. `by_dur: { pages: [lo, hi], total_pages }` says which pages are loaded; a more with `dur_pages` adds the page beyond each end. Every scene between the shortest and longest loaded is there, so the closest ones are always among them. Scenes with no length sit at one end of StashDB's order and only appear if a page reaches them. In-library mode already loads all its scenes and ignores `by_dur`.
- **Apps and browse's profiles:** picking Duration diff on a studio or performer profile reloads it that way; the heading / footer says `nearest in length, from all of them`, and Load more widens the range either side. Leaving Duration diff for another order goes back to StashDB's newest-first pages (a by-length slice isn't the newest). Search results (the filename search's own list) are unchanged - they aren't paged by profile. If browse isn't deployed yet the apps just get the old pages and sort those.
- **Tested:** the position search against a fake StashDB in PHP (3,000 and 8,000 scenes, nulls first and last, file shorter / longer than every scene, tiny studios): the closest scene was always loaded, 4 StashDB calls, 1 per Load more. `php -l` on api.php, `node --check` on the JS. The apps' navigator and browse's profiles in headless Chrome against a stub: Duration diff sends `by_dur`, the closest scene comes first, Load more sends the pages, and leaving it goes back to page 1. Not run against the real StashDB.
- **Files:** browse `api.php`, `scray-stash-profiles.js`; picker `scray-stash-nav.js`; native `assets/web/scray-stash-nav.js` (identical).

### native 15.198 — test: Download Stream always in the browser menu
<!-- 2026-11-15T10:40Z -->
- **Asked:** the in-app browser's stream download only shows up at certain times - can it always be there?
- **Cause:** ⋯ listed Download Stream and Save Stream to Library only once the page in that tab had asked for an .m3u8 (the list starts empty on each page and tab), so before the video played the lines were missing.
- **Change (ScrayBrowser.swift - Swift, needs an IPA build):** both lines are always in the ⋯ menu. With no stream found yet, tapping one says `No stream found on this page yet - start the video first` (the existing message); once streams are found it works as before, with the count shown when there is more than one.
- **Not changed:** how streams are detected, so a stream still has to have started playing (or loading) in the page before it can be downloaded.
- **Tested:** Swift not compiled or run.
- **Files:** native `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION`.

### native 15.197 — test: Local basket copy limited to latest 100, storage sizes in diagnostics
<!-- 2026-11-03T13:10Z -->
- **Asked:** keep the full basket and history on the server and only a limited latest-100 copy on the phone, so saving cannot fail for lack of room (follows 15.196, SO-521).
- **Basket:** the copy in localStorage (`scray_basket`) now holds only the newest 100 items (`SCRAY_BASKET_LOCAL_MAX`, basket.js). The basket adds to the top, so these are the latest. The server still has the whole basket and the pull at start rebuilds it in full from the library; the basket in memory is not trimmed, and what gets pushed is unchanged. The local copy only paints the panel before that first pull. Stored entries are still whole video records, not slimmed - a hundred is small, and slimming risks a missing field in the panel.
- **History:** no change needed - the local copy was already the latest 100 slim entries (`HISTORY_MAX`), the server keeps the same.
- **Diagnostics:** the state report gains `scray_local_sizes_kb` - the total and the 12 biggest localStorage keys in KB - so the next report shows what is using the phone's allowance.
- **Not done:** the caches (stash names, name maps, stash state, catalogue) are untouched and still dropped on demand by 15.196. Moving them to IndexedDB is the next step if the sizes say they are the cause.
- **Tested:** `node --check` on both files. Not run on a phone.
- **Files:** native `assets/web/basket.js`, `assets/web/scray-bugreport.js`.

### native 15.196 — test: Basket and history save when phone storage is full
<!-- 2026-11-03T12:55Z -->
- **Asked:** adding videos to the basket kept failing, and a history save error appeared (SO-521).
- **Cause:** both were `QuotaExceededError` from localStorage - the phone's storage for the app was full. `saveBasket` threw before it reached the server push, so the add was lost (and the swipe action reported failed); `flushHistorySave` threw too.
- **Fix:** new `scraySetItemSafe` (basket.js). When a write is refused it drops copies the server can send again - the stash names, name maps and stash state caches and the Excel catalogue cache - one at a time until the write fits, and logs which it dropped. `saveBasket` and the history save use it, and a write that still cannot be stored no longer stops the basket's server push. The caches refetch on their own and already keep an in-memory copy if they cannot store it.
- **Not done:** nothing yet shrinks what is stored, so on a very full phone the caches may be dropped again after a refetch. The basket's stored entries are still whole video records; slimming them is the next step if this recurs. Picker is not changed (a browser's quota is not the problem there).
- **Tested:** `node --check`; the helper against a fake storage with a limit (frees a cache and saves; returns false when nothing frees enough). Not run on a phone.
- **Files:** native `assets/web/basket.js`, `assets/web/history.js`.

### picker 15.142 / native 15.195 / browse 15.374 — test: Female/NB filter in performer lists, outside links search by names
<!-- 2026-10-30T07:03Z -->
- **Asked:** (1) in the apps' Stash performer lists, a way to show only female / non-binary performers; (2) Eporner and the other outside links search by studio and performer name, not by the scene's title.
- **F/NB filter:** an **F/NB** button beside **In library** in every performer list - a studio's Performer list, a performer's With list, and the search results' Performer filter. On, only performers StashDB lists as Female or Non-binary stay (the same two the Missing page reads; trans female is not included). Anyone already picked stays visible so it can be unticked, and a line says how many are hidden. One switch for all performer lists, kept in `scray_dd_fnb`. If no row in a list carries a gender (browse not yet deployed with this change) the list is left whole and says so, rather than going empty. Combines with In library, so the order is still by your library count.
- **Gender data (browse api.php):** the studio view's `performers` list and `studio_perf_find` now ask StashDB for each performer's `gender` and send `gender_short` (F / M / TF / TM / NB / I / ?). Each query has a fallback without `gender`, so an older StashDB schema just leaves it blank. The app also takes gender from the casts of loaded scenes.
- **Outside links:** Eporner and Porntrex on a scene now search `studio performer` - the first female / NB performer, else the first listed - and Google on a scene searches the studio and up to two performers (female / NB first), no longer the title as a phrase. Name and studio profile links were already by name. Applies in the apps' Stash modal and browse's Stash pages (`scray-stash-profiles.js`, `scray-stash-search.js`). The Missing page's members-site searches are the studios' own sites and still use the title; say if those should change too.
- **Not done:** the F/NB button is in the apps only; browse's own Stash profile dropdowns have no such switch.
- **Tested:** `node --check` on the JS and `php -l` on api.php. Not run against the real StashDB or on a phone.
- **Files:** picker `scray-stash-nav.js`; native `assets/web/scray-stash-nav.js` (identical); browse `api.php`, `scray-stash-profiles.js`, `scray-stash-search.js`.

### picker 15.141 / native 15.194 / browse 15.372 — test: Not in library, results sort by library, Stash get list
<!-- 2026-10-27T09:25Z -->
- **Asked:** (1) sort the actual results by library count too; (2) the In library toggle gets another setting, Not in library; (3) a new section stored on the server, "Stash get", to save Stash result scenes to a list as a reminder to get them, placed in the Stash button where the studio / performer search and Stash hunt are.
- **Sort results (apps' Stash modal and browse's profiles):** a new **In library** button in the results sort bar. A scene scores the library counts of its studio plus those of everyone in its cast (the counts from `lib_counts`, 15.371), highest first, ties in StashDB's order. This is my reading of "sort the results by lib_counts" - a scene has no library count of its own, so it is ranked by how much of its studio and cast you already have; say if you meant something else (studio only, or the single biggest performer). The sort bar now shows on every result list with two or more scenes (it used to need a scored file or a length to compare); in a hunt the choice is not carried to the next files. Browse's profiles get a plain `Sort scenes` line (StashDB order / In library) when no file is being compared.
- **Not in library:** the profile's In library button now goes off -> In library (only the scenes you have, as before) -> Not in library (red; only the scenes none of your files are) -> off. Not in library is drawn from StashDB's normal paged list with the scenes that already have a matched file hidden (the cards carry `library`), so a page can come back nearly empty: it keeps loading further pages on its own (up to 8) until ten show, and the heading says `n of m loaded`. Going from In library to Not in library takes the studio / performer back out of the app's tag filter, as switching off always did.
- **Stash get:** a **Stash get** button on the Stash home view, under the find box and Stash hunt, opens the list: cover, title, studio and cast (tappable, as on any card), a `Now in your library` note when a file has since been matched to the scene, **Got it** (moves it to a collapsed Got list; tap again to undo), **Remove** (tap twice), and the StashDB / Google links. Every scene card has **+ Stash get** beside the library button (hidden for scenes already in your library; it reads `In Stash get` and takes it off again once saved).
- **Server (browse api.php):** new table `stash_get` (one row per StashDB scene, the card's fields kept so nothing is re-asked of StashDB) and a new action `stash_get` with ops `list`, `add`, `remove` and `got`; every op answers with the whole list, newest first, with `in_library` worked out live from `stash_matches`. Not in SCRAY_PRIVILEGED (the apps hold only the device key), so a 5000-row cap stands in for the usual guard. The table is created on first use - no migration to run.
- **Not done:** Stash get is in the apps only; browse has no page for the list or a + Stash get button on its profiles yet.
- **Tested:** the ranking, the Stash get add / got / remove flow and the view markup against a stubbed API in jsdom, the list SQL in PDO + SQLite, `node --check` on the JS and `php -l` on api.php. Not run against the real API or on a phone.
- **Files:** picker `scray-stash-nav.js`; native `assets/web/scray-stash-nav.js` (identical); browse `api.php`, `scray-stash-profiles.js`.

### picker 15.140 / native 15.193 / browse 15.371 — test: studio and performer dropdowns sort by library
<!-- 2026-10-26T14:10Z -->
- **Asked:** in every Stash profile browser (the apps' Stash modal and browse's Stash pages), a sort option for the studio and performer dropdowns that ranks by how many videos each has in the library - on a performer's profile the studio you have most of first, on a studio's profile the performers you have most of first.
- **Change:** an **In library** button beside the search box in each studio / performer list. On, the list is ordered by your library count (highest first, picked ones still at the top of a flat list) and each row shows `n in library` next to StashDB's own scene count. The choice is kept per kind (studio lists / performer lists) in `scray_dd_libsort` and applies to every such list in that app: a performer's Studio and With lists, a studio's Performer list, a network's sub-studio list, the search view's studio / performer result filters, and browse's profile filters and bulk-check Only filters. Cast shape lists have no library count and are left alone.
- **Networks:** on a performer's Studio list a network (the ⌂ rows) ranks by the total of the studios under it, and its studios are ranked inside it, so the nesting stays as on stashdb.org. A parent studio's sub-studio list keeps the parent (itself) first.
- **Server (browse api.php):** new `stash_nav` op `lib_counts` - POST `{studios: [names]}` and/or `{performers: [names]}`, answered as counts in the same order. Counted like op `local`: live, matched files, overrides winning, by name key, each file once per studio / performer. Read-only, so it stays off `SCRAY_PRIVILEGED`. Counts are fetched only for the names in the open list, 300 a request, and cached for the session; if the op is not there yet (browse not deployed) the lists just stay in StashDB's order and the console says why.
- **Tested:** the ranking logic (grouped networks, flat lists, sub-studios, picked-first, cast shape untouched) and browse's in-place reorder of the profile lists in jsdom; `node --check` on the JS and `php -l` on api.php. Not run against the real API or on a phone.
- **Files:** picker `scray-stash-nav.js`; native `assets/web/scray-stash-nav.js` (identical); browse `api.php`, `scray-stash-profiles.js`, `scray-stash-search.js`.

### native 15.192 — test: TikTok title and buttons no longer clash
<!-- 2026-10-25T09:20Z -->
- **Reported (screenshot):** the title ran underneath the button row (sound, order, orientation, Stop, MPFS). The title was held 140 px clear of the right edge, which suited three buttons; the row is five wide now.
- **Fix (scray-reels.js):** the title moves up to sit directly above the button row, full width (up to three lines, as before), instead of sharing a line with it. The row keeps its place at the bottom right, with the gaps and side padding a touch tighter (4 px, 7 px), and the swipe hint is raised to clear the higher title. Nothing else moves, so the overlay stays as compact as it was: the title is a few lines higher.
- **Tested:** `node --check` and a render of the overlay at 390 px and at the screenshot's width in headless Chromium, checking the title and the button row do not overlap. **Not tested** on a phone.
- **Files:** assets/web/scray-reels.js, assets/web/VERSION, scray-changelog.md.

### native 15.191 — test: TikTok mode no longer portrait-only, landscape-only added
<!-- 2026-10-25T09:10Z -->
- **Asked (native):** take the portrait restriction off TikTok mode, set the orientation with the button in the player, and add landscape only.
- **Orientation button (scray-reels.js):** the overlay's orientation button (beside the order button) now cycles three settings: **▯▭** portrait and landscape (the new default), **▭** landscape only, **▯** portrait only, then round again. It is remembered (`scray_reels_orient`; the earlier `scray_reels_landscape` switch from 15.189 is no longer read, so the mode starts on both). It sets the page's orientation filter while the mode runs (All / Landscape / Portrait), so the list behind the mode and what comes next follow it at once, and the filter goes back to what it was when the mode ends.
- **No portrait gate any more:** starting TikTok mode (the orientation button's TikTok step, the corner TT, the MPFS TT circle) no longer forces the filter to portrait; it takes the button's setting. The MPFS TT circle widens the setting to both if it would refuse the video on screen (a landscape one while set to portrait only). The refusal message and the orientation button's tooltip no longer say portrait.
- **Tested:** `node --check`; the overlay in headless Chromium with a portrait and a landscape stand-in: starts on both with the filter on All, the button cycles both > landscape only > portrait only > both with the filter on All / L / P and the right videos allowed each time, `allow()` widens a refused video to both, and the filter returns to what it was on stop. **Not tested** on a phone.
- **Files:** assets/web/scray-reels.js, assets/web/player.js, assets/web/randomiser.js, assets/web/VERSION, scray-changelog.md.

### native 15.190 — test: play next after deleting the playing video, TikTok scrub engine
<!-- 2026-10-25T08:45Z -->
- **Asked (native):** (1) deleting a video while it is playing should play the next one once it is gone; (2) TikTok mode should get the scrubbing and jog improvements the other players have, such as precise real-time frame by frame when scrubbing.
- **Delete, then next (player.js, file-operations.js):** when Delete is confirmed on the video that is playing, the one after it is worked out first, while the list still holds it; once the delete has gone through that video plays, from the list as it now stands. In TikTok mode the next is the overlay's own next (random or in order, as set), otherwise the next in the list the video was played from, wrapping at the end. A list of one has nothing to move on to and is left alone. Deleting a video that is not the one playing changes nothing. Covers the Delete modal everywhere it is used (phone, OneDrive, Hetzner, delete everywhere, the Stash hunt's delete). **Not covered:** bulk delete of several selected files.
- **TikTok scrubbing (scray-reels.js):** the overlay used the old way the other players dropped (a seek on every animation frame, and fastSeek on the bar, which snaps to keyframes and aborts the seek before it). It now has the main player's scrub engine (`scrayScrubSeek`): accurate seeks to the exact frame, one at a time - the next only once the last has completed, with a 250 ms watchdog and a 15 ms minimum step - a playing video is paused for the drag and resumes on release, release lands on the exact frame with one last seek, and the bar and time are drawn from the finger, not from the video. It drives the sideways drag (the x1 / x3 scrub and the paused frame-by-frame jog at 32x / 64x / 128x by thirds) and dragging the progress bar. A tap on the bar still jumps straight to the spot.
- **Tested:** `node --check` on the three files; the TikTok overlay on a real 6 s clip in headless Chromium - a drag while playing paused the video, issued one accurate seek at a time (22 frames shown, 0.5 s to 3.4 s, evenly spaced), showed the time from the finger, landed and resumed. **Not tested:** the delete-then-next path (no phone or catalogue here), and nothing on a phone.
- **Not done:** the − / + frame-step circles and the hold-to-speed-up stepping from the main player have no place in TikTok mode yet; say if you want them there. Picker has the same scray-reels.js and is not changed.
- **Files:** assets/web/scray-reels.js, assets/web/player.js, assets/web/file-operations.js, assets/web/VERSION, scray-changelog.md.

### native 15.189 — test: MPFS TT circle, landscape toggle in TikTok mode
<!-- 2026-10-25T08:40Z -->
- **Asked (native):** in MPFS a circle button that switches the current video to TikTok mode; and a toggle in TikTok mode that allows landscape videos.
- **TT circle (player.js, style.css):** a pink-tinted **TT** circle in MPFS only (not FLS or MPB), sitting just above the right-hand end of the circle row. It is out of the row because nine circles already fill a phone's width, so a tenth in line would run off the left edge. Tapping it turns TikTok mode on and plays the video on screen in it, carrying on from the same second. Like the other circles it fades with the controls. If the video is refused (a landscape one while landscape is off) the mode is switched straight back off, with the toast.
- **Landscape toggle (scray-reels.js):** a new button in the TikTok overlay beside the order button: **▯** portrait only (as before), **▯▭** portrait and landscape. It is remembered (`scray_reels_landscape`, default off). Turning it on sets the orientation filter to All while the mode runs (Portrait when off), so the list behind the mode - and what comes next - follows it live; when the mode ends the filter goes back to what it was. Landscape videos sit letterboxed in the portrait frame.
- **Also:** what comes next now follows a filter or search change in in-order mode as well, as it already did in random.
- **Tested:** `node --check`; the overlay loaded on its own in headless Chromium with five stand-in videos: buttons present, filter All -> Portrait on arming, -> All with landscape on, back to what it was on stop; order toggle 🔀/➡️ and the counter (3 / 5); no page errors. **Not tested** on a phone, and the TT circle's placement above the row has not been seen on screen.
- **Files:** assets/web/scray-reels.js, assets/web/player.js, assets/web/style.css, assets/web/VERSION, scray-changelog.md.

### native 15.188 — test: TT presses X for you
<!-- 2026-10-25T08:12Z -->
- **Reported:** TT kept saying the player was not ready (15.187's message).
- **Cause:** `playVideoInline` is a plain function inside player.js and is not on `window`, so `window.playVideoInline` was never a function when TikTok mode tried to start. 15.187's check just made that visible; before it the start was skipped without a word. This is why TT only ever toggled the mode.
- **Fix (scray-reels.js):** after the portrait filter is on and the list holds a playable video, TT clicks the X button - the same as toggling TikTok mode and pressing X yourself. X picks a random video from the list as it stands (its usual recent-play rules) and, with the mode on, plays it in the TikTok overlay. The wait for the list (up to 4 s) and the toast when it is empty are kept.
- **Tested:** `node --check`. **Not tested** on a phone.
- **Files:** assets/web/scray-reels.js, assets/web/VERSION, scray-changelog.md.

### native 15.187 — test: TT starts the player, not just the mode
<!-- 2026-10-25T08:10Z -->
- **Reported:** TT only toggled TikTok mode on and off; nothing played.
- **Cause (from the code; not seen on a phone):** `start()` read the list once, 150 ms after the portrait filter was switched on. The filter redraws the list asynchronously, so on a slow redraw the list held nothing playable yet, and the only sign was a small toast at the bottom that could be missed.
- **Fix (scray-reels.js):** `start()` now waits for the list to hold a playable portrait video (checks every 0.2 s, up to 4 s), then plays a random one in TikTok mode. If there is still nothing it says how many videos the list held, and if the player is not ready or the video is refused or throws, it says so in a toast instead of staying silent.
- **Tested:** `node --check`. **Not tested** on a phone.
- **If it still only toggles:** the toast now says why - send me its wording.
- **Files:** assets/web/scray-reels.js, assets/web/VERSION, scray-changelog.md.

### native 15.186 — test: TT button after H in the corner row
<!-- 2026-10-25T08:05Z -->
- **Reported:** TT still did not show after 15.185. The row you see is not index.html's: disguise.js shows only the buttons named in its `ROW_IDLE` list, in that order (X R H X^n Xb X^T B() H()) and hides the rest, so TT was hidden wherever it sat in the markup.
- **Fix (disguise.js, index.html):** `reelsCornerBtn` is added to `ROW_IDLE` right after H, so the row reads X R H TT X^n Xb X^T B() H(). In index.html it moves to follow H too, to match.
- **Tested:** both anchors unique before editing; `node --check disguise.js`. **Not tested** on a phone.
- **Files:** assets/web/disguise.js, assets/web/index.html, assets/web/VERSION, scray-changelog.md.

### native 15.185 — test: TT button moved to the front of the corner row
<!-- 2026-10-25T07:58Z -->
- **Reported:** the TT button added in 15.184 could not be seen. The corner row scrolls sideways and TT was last, past the end of what shows.
- **Fix (index.html):** TT now sits second, right after the search button, so it is on screen without scrolling. Nothing else in the row moved except that everything after it is one place further along.
- **Tested:** the button id is unique and the only reelsCornerBtn in the file. **Not tested** on a phone.
- **Files:** assets/web/index.html, assets/web/VERSION, scray-changelog.md.

### native 15.184 — test: TikTok corner button and order toggle
<!-- 2026-10-25T08:10Z -->
- **Asked (native):** a corner button that starts TikTok mode, and in TikTok mode a button next to mute that switches between random and in order.
- **Corner button (index.html, scray-reels.js):** a pink **TT** at the end of the corner row. It starts TikTok mode (the same as the orientation button's TikTok step: portrait filter, a random portrait video first) and a second tap ends it. It sits in the row, so it goes behind the overlay and returns with the dock like the other buttons.
- **Order button (scray-reels.js):** beside mute, 🔀 for random and ➡️ for in order. Tapping it switches from the video on screen without restarting: random reshuffles everything after this one; in order carries on down the list from this one, and the counter shows the place in the list (e.g. 12 / 87). It stops at the end of the list in order, and a filter or search change still re-targets what comes next while in random. The choice is remembered (`scray_reels_order`, default random) and applies the next time the mode opens.
- **Tested:** `node --check`. **Not tested** in a browser or on a phone.
- **Not done:** Picker has the same `scray-reels.js`; not changed, since this was asked for Native.
- **Files:** assets/web/scray-reels.js, assets/web/index.html, assets/web/VERSION, scray-changelog.md.

### picker 15.139 / native 15.183 — stable: short videos no longer freeze at the start of the two-way player
<!-- 2026-10-23T23:25Z -->
- **Stable (2026-10-24):** Mac confirmed short videos play in the normal player and MPB after this change ('works!').
- **Asked (native, with a console log):** short videos (a few seconds) freeze in the normal player, and in MPB, but play in TikTok mode and in MPFS after switching to it. Buffering was ruled out.
- **What the log showed:** `Boutine Los Angeles - Shop link in bio.mp4`, 10 s, 1.5 MB, two pieces. The two-way player opened, `startstreaming` and `loadedmetadata` fired, and then nothing moved: 0:00 / 0:00 with 99% buffered. The `Playback failed: AbortError` came later, when something tore the player down, and the `buffered ranges removed` / `dropped 1 piece` lines straight after it are that teardown, not the cause.
- **Cause (from the file's own layout; not yet seen on a phone):** the chunker lays the picture down later than the sound starts, to keep the two as far apart as the file's edit lists say (`v.lead`, from the audio's priming trim). For this file's audio (HE-AAC, `mp4a.40.5`, a start offset of 5058 samples at 44.1 kHz) that puts the first picture at **115 ms**. Ordinary AAC gives about 23 ms, and the long videos in the same log have no offset at all. Safari starts from a playhead that has a picture under it; with data in from 115 ms and the playhead at 0 it sat there. TikTok mode and the plain player never go through the chunker. (Inference, not checked: MPFS probably moves the playhead as it opens, which would get it going.) It also fits the 15.182 report, where small files stayed at 0.0 s until the 8 s watchdog fell back to the plain path.
- **Checked on a stand-in clip** built to the same layout (portrait, B-frames, two keyframes, video start 1024, audio start set to 5058 at 44.1 kHz) and run through the real chunker: first picture at 0.1147 s. The same clip with ordinary AAC (1024): 0.0232 s.
- **Fix (scray-twoway.js, identical in both apps):** the piece plan now carries `firstPic`, where the first picture lands. While the playhead is before it at the very start (within 1 s, not seeking) and the picture is already in the player, the playhead is moved onto it. It is checked on loadedmetadata, loadeddata, canplay, waiting, stalled and progress, and after each piece goes in, at most every 0.4 s, and logs `[twoway] start gap: the first picture is at 115 ms - moving the playhead onto it`. A seek elsewhere, a file with no gap and a packaged copy are left alone; jumping back to 0:00 is covered. The time starts about 0.1 s in on these files, which is where the picture starts.
- **Relation to 15.182:** that change plays files under 100 MB the usual way, so once the phone has 15.182 (this log was 15.181) this clip doesn't use the two-way player at all. This fix is for files that still go two-way: 100 MB and up, or the size box set to 0.
- **To watch:** if a short clip still freezes in MPB on 15.182 or later and the log has no `[twoway]` lines for it, the plain player is involved and that is a different problem. If it freezes with `[twoway]` lines and no `start gap` line, the guess above is wrong and the log is what to send.
- **Tested:** `node --check`; the nudge function over 12 cases in both copies (the reported file, a range starting at the picture, picture not in yet, ordinary AAC, no gap, already past it, already on it, a seek to 3 s, seeking, an offset over 1 s, unknown); the real chunker on the stand-in clip. **Not tested** in Safari or on a phone.
- **Files:** scray-twoway.js (assets/web/ in native), VERSION, scray-changelog.md.

### picker 15.138 / native 15.182 — test: folder bulk actions, small files play the usual way
<!-- 2026-10-23T06:30Z -->
- **Asked:** on a "misc <100mb" folder line, put bulk actions where Add folder to basket is - a Download that applies to every file in the folder, and bulk select when bulk is on. Also: some small files won't stream or take a long time to start (a report was filed while trying to play them; TikTok mode plays them fine).
- **Folder line (render.js, scray-bulk-select.js, style.css):**
  - **Download all** (blue) is beside Add folder to basket. It asks first (*Download n files (size)?*), then goes through the files in turn, each with a fresh link as the D button does; files still to upload are skipped. Native: a Hetzner file goes into the app's download list exactly as D does (`scrayHetznerDownload`); anything else is a link click. The new `window.scrayDownloadMany` does the work.
  - **Select folder** (yellow) shows only while bulk select is on, in the main list. It ticks every file in the folder (*Deselect folder* when all are ticked), so the bulk bar's actions - B, Ref, S, MP4, rename, move, delete - then apply to the folder. `scrayBulkSelection` gained `setVideos` / `hasAll`, and fires `scray-bulk-change` on document so the button follows the mode and the ticks.
- **Small files (scray-twoway.js):** the report shows every one of these files being stuck at 0.0 s for 8 s on the two-way path, then playing normally after the watchdog fell back to the plain path - and TikTok mode, which never uses the loader, was fine. A 3 MB file doesn't need the loader (a fresh link, two index reads and a MediaSource before the first frame), so a Hetzner file under **100 MB** now plays the usual way. Settings > Two-way buffer has a new box for the size (0 = everything goes two-way). A file with no known size still goes two-way, and the rescue for a file the plain player refuses still chunks.
- **Skipping through videos (scray-twoway.js):** the index reads of a video you had already skipped past had no way to be cancelled, and queued the next video's requests behind them. A newer `prepare()` now cancels the older one's reads, quietly.
- **Log wording (scray-twoway.js):** `signed URL expired - asking for a new one` was also logged for a stall, where nothing had expired. It now says why: `asking for a new link (stalled / HTTP 403, link expired / second failure)`.
- **Not confirmed:** why the loader stalls at 0.0 s on these files isn't proven from the report alone - it never logged a failed piece. The two changes above remove it for small files and for fast skipping; a big file that stalls will still show in the log with the new wording.
- **Tested** (the real native files in headless Chromium at 390 px): folder line with three files - Select folder hidden with bulk off, shown with it on, ticked all three (bar count 3), unticked them, hidden again when bulk went off; Download all asked *Download 3 files (8.6 MB)?* and started 3 downloads (all three through scrayHetznerDownload, none as link clicks). Two-way: a 3 MB file returns the usual way with the new note; 500 MB, unknown size, `force`, and minMB 0 all still try to chunk; a prepare overtaken by a newer one cancels its index fetch and logs nothing. No page errors. Not tried against the real box or on a phone.
- **Files:** assets/web/render.js, assets/web/scray-bulk-select.js, assets/web/scray-twoway.js, assets/web/style.css, assets/web/VERSION, scray-changelog.md.

### native 15.181 — test: browser N back and X closes tab
<!-- 2026-10-21T06:45Z -->
- **Asked:** in the in-app browser, make the ‹N / ‹P button always go back to Native, the same as ✕ did, and change ✕ to close the tab instead of the browser.
- **‹N (ScrayBrowser.swift):** always reads ‹N in Native's green and always closes the browser, putting you back where you were in Native; the tabs stay open behind it. The ‹P trip back to a Picker page (the tab's back history or the Picker tab that opened it, native 14.20) is removed, along with `pickerReturn` / `isPickerURL`. In the ⋯ menu it reads Back to Native.
- **✕:** closes the tab on screen (`closeTabTapped`), with the tab list's rules: a pinned tab stays (a note says to unpin it first), and closing the last tab leaves a fresh home tab. In the ⋯ menu and Browser Controls it reads Close Tab.
- **Browser Controls (ScrayBrowserControls.swift):** the can't-be-hidden rule moves from ✕ to ‹N, since ‹N is now the way out. A saved layout with ‹N hidden puts it back on the bottom bar; ✕ can now be hidden.
- **Tested:** no Swift toolchain here, so not compiled; the diff was checked by hand (every symbol used exists in the same class). Needs an IPA build.
- **Files:** modules/scray-native/ios/ScrayBrowser.swift, modules/scray-native/ios/ScrayBrowserControls.swift.

### native 15.180 — test: Hetzner new-files check on load
<!-- 2026-10-20T13:45Z -->
- **Asked:** Picker checks the Hetzner box for new files on load (the yellow pill with "(+15)"), but Native doesn't - make it run there too.
- **Why it never ran:** Picker's check is `scrayCheckAllNewVideos` in auth.js, which reaches the box through Picker's Graph look-alike in scray-hetzner.js. Native has no auth.js and its own scray-hetzner.js, which only listed the box when the pill was tapped. Nothing in Native ever checked on its own.
- **The check (scray-hetzner.js, `checkNewVideos`, also `window.scrayHetznerCheckNew`):** 4 s after start-up (it waits for the start-up run to settle, as Picker's does), whenever the app comes back to the front, and every 15 minutes while it's open, no more than once every 5 minutes. Only once the box is part of this library. It kicks the server's box rescan (skipped if one finished in the last ten minutes, as a re-fetch does) and re-checks when that finds changes. It asks for the manifest (keys and fingerprints, one small request) and compares it with the library: keys not here and not on the phone are new, Hetzner rows whose key has left the box are gone. Nothing is added or removed by the check itself.
- **The pill:** new or gone turns it yellow (`#ffd84a`) with `(+15)` and `−2` after the count, as Picker's account pills do. The tooltip lists up to ten names each way and how many changed. While it's yellow, one tap fetches just the changes (the incremental re-fetch from 15.95), without the Re-fetch? step. Any fetch, and Remove, clear it. The console logs `[new-videos] Hetzner: {...}` in Picker's shape.
- **Tested** (jsdom with fake IndexedDB and a stubbed api): a library with one changed row, one row gone from the box and one key on the phone, against a manifest with one new key - the check reported +1 / −1 / 1 changed, the pill went yellow with `(+1) −1`, a second check inside 5 minutes was skipped, one tap fetched the two changed keys only and cleared the yellow, and a re-check found nothing new. `node --check`. Not tried on a phone.
- **Files:** assets/web/scray-hetzner.js.

### picker 15.135 / native 15.179 — test: redeploy after Hostinger outage
<!-- 2026-10-20T13:29Z -->
- **Asked:** a minor change to push, so the deploy can be re-run now Hostinger is back - the earlier pushes landed while its dashboard and API were down.
- **Change:** this version bump and entry only; no code changed. Picker carries 15.129-15.134 (TikTok mode); native carries 15.173-15.178.

### picker 15.134 / native 15.178 — test: TikTok mode filter pills on top
<!-- 2026-10-20T13:05Z -->
- **Asked (testing 15.133 / 15.177):** after a search term is added, keep the video the same size (it shrinks) and show the pill on top of the player, like FLS / MPFS.
- **Pills on top (scray-reels.js):** while TikTok mode is open the page's `#floatingTagPillsBar` is moved into a strip at the top of the overlay, beside the counter, and put back when it closes (a comment marker holds its place; `syncNowPlayingStripPlacement` runs after, so a fullscreen mode can take it again). Styled as in the FLS / MPFS title (13.62 rules restated): compact, centred, 85% opaque, and only the pink search pill takes taps. Tapping it opens it for typing; typing filters the list and the next videos follow it (15.133). Keys typed there are no longer eaten by TikTok mode's own shortcuts (space, m, j, k, Esc).
- **player.js (both):** `scrayStripBelongsInTitle` returns false while TikTok mode is open, so the fullscreen title doesn't pull the bar back.
- **The shrink - not reproduced.** In Chromium the overlay and video keep their size through a search from the title. What did happen underneath was the page scrolling, from the search's scroll to the search box and the list redrawing. iOS is the suspect. `scrollToSearchBox` (ui.js, both) now does nothing while TikTok mode is open, which removes one of those scrolls; the list's own scroll still happens.
- **Tested** (the real native web layer in Chromium at 390x844 with stand-in videos and stubbed CDN/API): title link → modal → Search: overlay 390x844 before and after, the bar in the overlay showing the term, typing into it reaches the main search box without pausing, Stop puts the bar back and visible. No page errors. Not on a phone.
- **Files:** scray-reels.js, player.js, ui.js.

### picker 15.133 / native 15.177 — test: TikTok mode clickable title, lighter controls, raised bar
<!-- 2026-10-20T12:35Z -->
- **Asked (testing 15.132 / 15.176):** raise the progress bar, since the iPhone's rounded corners cut off its ends; make the title and text a little smaller and semi-transparent; make the names and paths clickable to add to search or filter, like the other titles; make the three buttons semi-transparent; raise the video a little, as there is space at the top.
- **Raised (scray-reels.js):** one setting, `--sr-lift: 18px` on `.sr-root`, lifts the bar, its time, the title and the buttons above the safe area. The track also stops 10px short of each side, with rounded ends, and is 6px tall.
- **Smaller and see-through:** the title is 11.5px (was 13) and the time 10px (was 11), both at about 72-80% opacity. Mute, Stop and MPFS are 72% opaque on lighter backgrounds.
- **Video higher:** `object-position: 50% 30%`. A video shorter than the screen now has 30% of the spare height above it and 70% below, rather than half and half. A video that already fills the screen doesn't move.
- **Clickable title:** the title is now built by `createClickablePath`, the same as a list row, so folders, bracket tags and Stash studio and performer chips open the same filter / search / exclude modal. Colours are restated for the black background: links light blue, text white, device folder grey. Tapping a link doesn't pause or start a swipe. The tag modal is raised above the overlay while TikTok mode is open, and the overlay's notes are too.
- **The stream follows the filter:** in the main and random lists, when the list changes (a tag from the title, or any filter or search) the videos after the current one are reshuffled from the new list's portrait videos, with a note saying how many match. If nothing else matches, it carries on as it was. player.js passes `listKey` / `listItems` to `scrayReels.open` (both apps).
- **Tested** (Chromium at 390x844, stand-in page): a tap on a title link fires its click without pausing; the list narrowing to two makes the next swipes alternate between those two; layout screenshot checked; no page errors. Not tried on a phone.
- **Files:** scray-reels.js, player.js.

### picker 15.132 / native 15.176 — test: TikTok mode hides the dock
<!-- 2026-10-20T12:10Z -->
- **Asked (testing 15.131 / 15.175):** the corner buttons still covered TikTok mode - put them behind it, as the other fullscreen modes do.
- **Why 15.131 missed it:** it hid `#cornerButtons`, but since 13.121 that is only an empty shell - its row was moved into the fused dock (`#scrayDisguiseDock` / `#scrayDisguiseStrip`, disguise.js). The dock sits in `#scrayDisguise`, under `<html>` rather than `<body>`, at the maximum z-index, so a body class couldn't reach it and the overlay couldn't cover it.
- **Fix (scray-reels.js):** the open class moves to `<html>` (`html.scray-reels-open`) and also hides `#scrayDisguiseDock` and `#scrayDisguiseStrip`, as MPFS does with no dock. All of it comes back on Stop or MPFS. The disguise screen itself is untouched and still covers TikTok mode when it is up.
- **Tested** (Chromium stand-in with a dock under `<html>` at the top z-index): dock and corner shell hidden while open, back after Stop and after MPFS; no page errors. Not on a phone.
- **Files:** scray-reels.js.

### picker 15.131 / native 15.175 — test: TikTok mode bottom controls, progress bar, MPFS button
<!-- 2026-10-20T10:20Z -->
- **Asked (testing 15.130 on an iPhone):** add MPFS's progress bar, hide the corner buttons, move Stop and Mute to the bottom by the title, make the buttons smaller, and add a button next to them that switches from TikTok mode to the normal portrait player (MPFS).
- **Progress bar (scray-reels.js):** replaces the thin line. A full-width track along the bottom like MPFS's permanent bar - played in white, what is loaded a lighter white - with the time as played / left above it. **Tap** it to jump to that spot, **drag** along it to scrub (8px before a tap counts as a drag; the video follows, exact on release). The strip is taller than the track so a thumb can find it, and touching it never starts a swipe.
- **Corner buttons hidden:** while the overlay is open the body has `scray-reels-open`, which hides `#cornerButtons` and `#floatingTagPillsBar`; they come back when it closes. The overlay's z-index is raised above them.
- **Bottom row:** the title on the left (three lines at most, smaller), then Mute (icon only), Stop and **MPFS** at the right, all smaller. Only the counter stays at the top, small.
- **MPFS button:** ends TikTok mode (filters put back, as Stop does), then `scrayPlayFromReels(video, t)` (new, player.js, both apps) plays that video in the normal player from where it was and enters portrait fullscreen. If the browser wants a tap for fullscreen, the normal player is still playing.
- **Black video seen in the screenshot - cause not known.** Two precautions: the videos either side now only start loading once the one on screen is playing (or after 3s), so loads go one after another instead of three at once; and if the browser made it start muted, the first touch turns sound back on (this does not change the saved Mute setting).
- **Tested** (Chromium at phone size, stand-in page): corner buttons hidden and restored; bar tap to 50%, drag to 20%, time and loaded part update; the MPFS button closes the overlay, restores the filters and calls the hand-off with the right video and time; four runs of ten swipes still random. The real MPFS entry, iOS sound and the black video are untested on a phone.
- **Files:** scray-reels.js, player.js.

### picker 15.130 / native 15.174 — test: TikTok mode in the orientation cycle, random order, seek gestures
<!-- 2026-10-20T09:48Z -->
- **Asked (testing 15.129 / 15.173):** (1) make sure the videos play at random; (2) no new button - put TikTok mode in the orientation button's cycle, keeping the symbol and colour; (3) bring back MPFS's seek gestures.
- **Random:** 15.129 only started at a random video and then walked the list in order. The overlay now takes the list shuffled - the video played first, then the rest at random - and when the run is nearly out it adds another shuffle of the whole list (never the same video twice running), so it doesn't end. Swiping back goes to what was just played. The counter is the number played, since there is no end to count to. `scrayPlayReels` passes `shuffle: true`.
- **Orientation cycle (randomiser.js, both apps):** All → Landscape → Portrait → **TikTok** → All. The TikTok step shows a portrait frame with a play triangle, in the pink the new button had, and starts playing at once; tapping again returns to All and ends the mode (Stop in the overlay ends it too, leaving Portrait). The separate `#reelsToggleBtn` is gone from index.html / index.php. TikTok isn't a value of the filter's select - it is Portrait plus the mode - so the label is chosen by `scrayReels.armed()`.
- **Seek gestures (scray-reels.js), as in MPFS (player.js startScrub / scrubMove / handleDoubleTap):**
  - **Drag sideways, playing:** the video pauses and follows the finger, the whole width being the whole video; the bottom fifth of the screen is x3 (decided where the drag starts, as there). A 10px dead zone first, which also settles sideways from up/down. It resumes on release. The time shows top left.
  - **Drag sideways, paused:** jog - 8px a frame step, at 128x / 64x / 32x by the bottom, middle and top thirds where the drag started. It stays paused.
  - **Double tap** in the left or right quarter-to-half (not the middle) of the band from a third of the way down to 152px from the bottom: back / on 3s (lower third), 10s (middle), 30s (top), and further taps in the same half keep seeking. A single tap still pauses / plays, now after a 300ms beat so a double tap doesn't pause first. Left out: MPFS's left-quarter mode zone (there is no other surface here).
- **Tested** (Chromium at phone size, stand-in page): four runs of ten swipes - random order, a full shuffle each pass, no back-to-back repeat, past the end of the list; swipe back; sideways drag +10s / −10s over half the width and x3 in the bottom fifth; jog 32x and 128x; double taps right and left in the band seeking with their feedback; the pause delayed by the double-tap window. No page errors. The orientation cycle itself was read, not run (randomiser.js needs the whole app), and none of it is tried on a phone.
- **Files:** scray-reels.js, player.js, randomiser.js, index.html (native) / index.php (picker).

### picker 15.129 / native 15.173 — test: TikTok mode
<!-- 2026-10-20T09:32Z -->
- **Asked (native and picker):** a TikTok-style mode, switched on from the landscape/portrait button's row with a portrait-with-play button. Only portrait videos play, the soft filter is off while it runs, swiping up plays the next with the full swipe motion (next one preloaded, a little buffering is fine rather than a lot of preloading), and Stop closes the mode.
- **The button (index.html / index.php):** `#reelsToggleBtn`, right after the orientation button - a portrait rectangle with a play triangle. Grey off, pink on. Tapping it again also ends the mode.
- **New `scray-reels.js` (the same file in both apps, like the image viewer):** a full-screen overlay with its own `<video>` elements; the normal Plyr player is paused while it is open. Three slots - before, playing, after - follow the finger and then rotate, so the next video is already in place:
  - **Swipe up** for the next, **down** for the one before (a drag of 60px or a flick moves on, less snaps back; past either end it bounces and says so). **Tap** pauses, a bar along the bottom shows progress, a Mute button (remembered), and **Stop**. Desktop: wheel or ↓ / ↑, Space, M, Esc.
  - **Preloading is shallow on purpose:** only the next video gets `preload=auto`, the one before gets metadata only, and a recycled slot drops its source, so at most two are buffering. Swiping onto one that hasn't caught up shows a spinner and plays when it can.
  - A video that won't load says so and moves on by itself after 1.6s. Videos loop, as on TikTok. If the browser won't start sound without a tap, it carries on muted.
- **The mode:** turning it on sets the orientation filter to portrait (what it was is put back at the end), takes the **soft** tag out of the excluded tags (put back too), then starts at a random portrait video from the list on screen and walks the list in order. While it is on, every play (a row, X, >, history, basket, bookmarks) goes to the overlay; a landscape one is refused with a note, and a wholesale-mode preview is left alone. Portrait here is the filter's own P - portrait or square - and containers the web player can't decode (mkv, wmv, avi...) are left out.
- **player.js (identical patch in both):** `scrayPlayReels` beside `scrayPlayImage`, and a hook at the top of `playVideoInline`. Each video shown becomes the playing file (green row, history, where < and > carry on from) and is watched like any other: the watch tracker's timeupdate body is now `scrayWatchStep(now)`, which the overlay feeds too, so views and time viewed still count.
- **Assumption to check:** I took the soft filter to be a tag named `soft` in the default excluded tags - I found nothing called soft in the code, only a `soft` tag in an old changelog line. If it is something else, it is the `SOFT_TAGS` list at the top of scray-reels.js.
- **Tested** (Chromium at phone size, a stand-in page with portrait and landscape webm clips; not the real apps): button arms the mode, filter goes to P, soft leaves the excludes, plays from a random portrait one; swipe up and down move on with the slots rotating (next preload auto, before metadata); the last one bounces; short slow drag snaps back; tap pauses and resumes; Stop closes, the orientation filter and soft come back, button greys. No page errors. Not tried on a phone: the swipe feel and sound on iOS are the things to test.
- **Files:** scray-reels.js (new), player.js, index.html (native) / index.php (picker).

### native 15.172 — test: Move in the bulk bar
<!-- 2026-10-20T05:33Z -->
- **Asked:** add Move file to the bulk options.
- **The button:** **Move**, purple like the single Move, after ✎ in the bulk bar (scray-bulk-select.js). It's disabled with nothing selected. It opens the single-file Move dialog (`showMoveFileModal`, file-operations.js) with every selected file, and the selection clears once anything has moved.
- **The dialog, for several files:** *Move n files*, *first file and n more*, and where they are now (the folder, or *n different folders*). "(current)" is marked only when they all share one folder. Go to Folder / Delete Folder are hidden: the dialog is about the files. Search and the optional new folder work as for one file.
- **The move (`runBulkMove`):** one file after another, with a single move's rules for each:
  - A box file only goes to another box folder, and nothing goes onto the box from here.
  - Between OneDrive accounts it moves by copy, each with its own copy of the destination, because `moveFileBetweenAccounts` appends the new folder to the object it's given.
  - Files not uploaded yet are refused.
  - The new folder is made by the first file that moves, and the rest go straight into it, since a cross-account move fails on a folder that already exists.
  - A file already in the destination is skipped.
  - One that fails is noted and the rest carry on.
  - Progress shows in the dialog's bar, and Cancel becomes *Stop after this file*.
  - At the end the button says *Moved n · n already there · n failed · n not tried*. Failures are listed in an alert and the dialog stays open with Close; otherwise it closes itself.
- **One file:** unchanged.
- **Picker:** not changed. It has its own bulk bar; say if it should get Move too.
- **Tested** (the dialog's real code in Chromium, moves stubbed):
  - Five files from five folders into Dst with a new folder New: OneDrive moves went to Dst+New, then Dst/New, Dst/New, and one cross-account to Dst/New. The Hetzner file was refused with its reason. Result: 4 moved, 1 failed.
  - A file already in Dst was skipped.
  - Stop after the first left the dialog open, with 2 not tried.
  - A single file was as before ("(current)" marked, Go to Folder / Delete Folder shown).
  - No page errors.
- **Files:** assets/web/file-operations.js, assets/web/scray-bulk-select.js, assets/web/style.css. Web layer only: Settings > Reload now.

### native 15.171 — test: Refresh offers data explorer's box rescans
<!-- 2026-10-20T04:36Z -->
- **Asked:** on Native's Refresh button, add ↻ Rescan box and all its options from data explorer, so it can be run from the phone.
- **What Refresh does now:** it asks first, in a sheet in the top half of the screen (clear of the dock):
  - **This phone's folders**: what Refresh always did (scanLocalLibrary).
  - **Box: just the file list**, **Box: new files only**, **Box: everything**: data explorer's three modes, with its wording (browse 15.74 / 15.81).
  - **Cancel**: a tap outside or Esc also closes it.
  - Data explorer's fourth, *Ticked only*, is left out: there are no ticked rows on the phone.
- **The box rescan** (`scrayBoxRescan`, scray-hetzner.js): the same server job, `hetzner_rescan` (`do: start`, with `listing` / `full`), which the device key may start and watch. Progress is on the Refresh button (Box n/m while walking, updating, Details n/m), polled every 3 s. At the end the button shows ✓ +new −gone for a few seconds. If anything changed, the box is re-listed (the Hetzner pill shows it), as the quiet background rescan already does. A rescan that won't start or fails says why in an alert. It runs on the server, so the app can be closed meanwhile.
- **Picker:** not changed. It has no folder Refresh, and data explorer has the button already. Say if Picker should get it too.
- **Tested:** the real scray-hetzner.js and local-library.js in Chromium at phone size, against a stand-in server whose rescan walks, probes and finishes. The sheet showed the four choices and Cancel. Folders ran the old scan. Just the file list sent `do: start, listing: true` with the phone's device id, and the button went Box 1/10 → Box 6/10 → Details 3/8 → ✓ +2 −0 → Refresh. Esc closed the sheet without calling anything. No page errors.
- **Files:** assets/web/local-library.js, assets/web/scray-hetzner.js. Web layer only: Settings > Reload now, no IPA build.

### picker 15.128 / native 15.170 — test: sort kept with history states
<!-- 2026-10-19T07:28Z -->
- **Asked (native and picker):** add the sort selections to the states in history, the ones that hold the tag filters.
- **Change (history.js `captureHistoryState` / `applyHistoryState` / `historyStateSig`, randomiser.js `scrayListSortSet`):** a state now also remembers the list's sort - every key in order with its direction (`created ↓`, then `score ↑`...). Tapping a state puts the filters, the search **and** the sort back: the sort is set first (buttons and column headings re-sync), then the filter pass redraws the list in that order, so there is no second sort. The Bookmarks page's `note` / `bmtime` keys are left out of a state both ways, and any key the list doesn't know is dropped on restore.
- **Identity:** the sort is part of what makes a state the same one - the same filters played under a different sort are two states, and the green "armed now" edge needs the sort to match too (it refreshes when the panel opens, so it follows a sort changed with the panel shut). A sort alone still doesn't make a state; filters or a search are needed, as before. The 20-state cap is unchanged, so more sorts means older states fall off sooner.
- **States saved before this:** they hold no sort. Their signature is unchanged (the sort part is only added for a state that has one), they still show and apply, and applying one leaves the sort as it is. They won't turn green or merge with a new state, even with the same filters, since the new ones carry a sort.
- **Display:** each state row gets a grey `⇅ Created ↓ · Score ↑` pill after the filters (`⇅ none` when the list was unsorted); the tap hint reads "Put these filters and sort back".
- **Not changed:** browse (states are kept on this device only, as before) and the server's play history.
- Checked: `node --check`; Node run of the real signature and capture code (an old state's signature unchanged, a different sort gives a different state, same sort the same, bookmark keys dropped, no list on the page gives no sort) and of the real `scrayListSortSet` (invalid, duplicate, bookmark-only and bad-direction entries cleaned; flag, buttons and heading re-synced). Not run in the apps.
- **Deploy:** the native web layer (Reload now) and picker, as usual. No IPA build.

### picker 15.127 / native 15.169 / browse 15.269 — test: hold a quick note to pin it to the top
<!-- 2026-10-19T07:21Z -->
- **Asked (native, then picker too):** in the bookmarks modal, pin quick notes to the top of the list so they override their popularity; hold a note to pin it, hold it again to unpin; keep the preference on the server.
- **Server (browse api.php `quick_note_pins_get` / `quick_note_pin_set`):** the pinned keywords are one JSON list in `app_state` (`quick_note_pins`), in the order they were pinned. Setting is one keyword at a time - `{note, pinned}` - read and written under `BEGIN IMMEDIATE`, so two devices pinning together can't drop each other's pin the way sending the whole list from each would. Notes are trimmed and lower-cased like the rest of the keywords; pinning one already pinned leaves its place alone; at most 200. Neither action is in `SCRAY_PRIVILEGED` - the phone only holds the device key and pins from the modal, and the worst a device key can do here is reorder a list of keywords.
- **Both apps (scray-config.js `scrayQuickPins`):** a small module holding the list. It keeps a copy in localStorage (`scray_quick_pins_v1`) so the rail is right the moment the modal opens, even offline, and the server's list replaces it whenever it answers. Pinning changes the local list at once and tells the server; if the server refuses (or can't be reached) the list goes back and a red "Could not save the pin" notice shows.
- **Both apps (file-operations.js `showBookmarksModal`):** the rail orders pinned keywords first, in pin order, then everything else by popularity as before - so a pin beats popularity both before anything is typed and among search matches of the same rank (exact, then prefix, then the rest). A pinned pill carries a 📌. **Hold a pill for about half a second** to pin it, hold it again to unpin; a hold that fires doesn't also count as a tap, so it never saves the bookmark or picks the note. Moving more than 10 px first (a scroll of the rail or a swipe of the pages) cancels the hold. The "+ word" pills for brand-new keywords can't be pinned. The modal opens with this device's copy and asks the server in the background, redrawing only if another device changed the list.
- **Not changed:** the order of words inside a saved note (still most popular first, from the counts); the FLS quick-note circles and their Settings; a pin on a keyword that no longer exists stays on the server but isn't offered.
- **Deploy:** browse `api.php`, then the web layers (native Reload now; picker as usual). No IPA build.
- Checked: `php -l api.php`; the two server cases run against an in-memory SQLite from the real file (pin, re-pin keeps place, unpin, unpin of an unpinned note, empty note refused); `node --check`; Node run of the real client module against a fake server (optimistic update before the await, rollback when offline, refresh adopting the server's list, cache written). Not run in the apps - the hold gesture itself needs a test on the phone.

### native 15.168 / browse 15.268 — test: one Date sort button with release date
<!-- 2026-10-19T07:01Z -->
- **Asked (native):** a sort button for release date; fold all the date buttons into one button where you choose the date type (created, migrated, released and so on); files with no release date go alphabetically after the dated ones unless another sort is applied.
- **Why browse too:** the apps never had the release date - the `stash_names` rows they cache carried studio, cast, title, length, markers, other cast and tags, but not the date. A release sort needs it on the phone, so it travels with the names.
- **Browse (api.php `stash_names` / `scrayStashNameRows`):** each row gets a new last entry `[7]`, the scene's release date as StashDB writes it (YYYY-MM-DD, sometimes only a year or year-month), with your own correction from `stash_overrides` applied the way the other fields are. Appended, not inserted, so a client still holding a shorter cached row reads nothing for it instead of a shifted field. The signature carries a new `|rd1` marker, so every client re-downloads the table once and then caches it as before.
- **Native (scray-config.js `scrayStashNames.releaseDate`, randomiser.js, index.html, bookmarks.html, style.css):** the Created and Migrated buttons (and Played on the Bookmarks page) are now one **Date** button. Tap it for a small menu: Created, Played, Migrated, Released. Choosing a date type that is not in the sort swaps it in for whichever date was there, keeping its place in the stack; choosing the one already in the sort cycles it like a heading (newest first, oldest first, off). The button reads `Date` until one is on, then names it - `Released ↓`, `Created ↑2` - and goes blue. The menu sits one layer under the corner-button dock.
- **Release sort:** newest first on the first tap. Files with no release date (unmatched, or a scene StashDB gave no date) go last whichever way it runs, then alphabetically by filename. That filename tie-break is only added when nothing else in the sort already splits them, so stacking another sort after Released orders the undated files by that instead. A year-only or year-month date sorts as the start of that period.
- **Not changed:** the column headings, the landscape panel's own sort buttons, Picker (it has no Released sort or Date button yet - say if you want it ported).
- **Deploy:** browse `api.php`, then the native web layer (Reload now). No IPA build. The date shows up after the first names refresh following the browse deploy; until then Released leaves every file undated.
- Checked: `php -l api.php`, `node --check` on the changed JS; Node run of the real sort and Date-pick code - dated files in order, undated ones alphabetical after them both ways, a date swap from the boot default and from the middle of a stack. Not run in the app.

### native 15.167 — test: phone copy delete leaves its Hetzner copy as H
<!-- 2026-10-18T14:02Z -->
- **Reported:** deleting a variant's phone copy dropped it from the variants; only a Hetzner re-fetch brought it back, as H instead of P.
- **Cause:** a box copy filed under the very same key as a phone file is deliberately never added to the library while the phone copy exists (scray-hetzner.js header note). Deleting the phone copy removed the only row for that key, and nothing put the box row back until the next re-fetch.
- **Fix (scray-hetzner.js `scrayHetznerRestoreAfterPhoneDelete`, file-operations.js `deleteFile`):** after a phone-only delete, it asks the box for just that key (`hetzner_list` with `keys`), adds its row, and pulls that key's catalogue data (scores, bookmarks, tags, variant group) with the scoped pull (now exported as `scrayPullScoped` in scray-sync-ui.js). The lists repaint, so the chip turns from P to H straight away. No re-fetch.
- **Not changed:** Delete everywhere (the box copy goes too, so nothing is restored); nothing happens when Hetzner isn't on this phone or the file isn't on the box. Picker has no phone copies, so no change there.
- Checked: `node --check` on the changed files. Not run in the app.

### picker 15.126 / native 15.166 — test: Var filter and variants show after a match
<!-- 2026-10-18T13:26Z -->
- **Asked:** after a stash match detects a variant, show it in the list straight away instead of needing a catalogue re-fetch (without auto-triggering a full refresh); and a toggle called Var in the filter row that shows only files with variants, changing colour when on and keeping its text.
- **Cause of the delay:** the server links variants inside the match call (`stash_scene` runs the variant sweep) and stamps `variant_group` on the rows, but the app only learnt that on its next sync / background pull.
- **Change - post-match pull (picker excel-sheets.js, native local-scores-cache.js):** `scrayNoteStashMatch` on a NEW match schedules one delta pull 4 seconds after the matching goes quiet (once for a bulk run). It is the same incremental pull as the background pull / Sync - only rows the server changed since the last pull, no dialog, nothing pushed - and the lists repaint only if rows arrived. Not a catalogue re-fetch.
- **Change - Var toggle (randomiser.js, index.php / index.html):** new Var button after Hetz in the filter row. Grey off, teal on, the text stays Var. On, the list keeps only files with a `variant_group`. Clear all filters and the filter reset turn it off.
- **Not changed:** browse, and matches made outside the apps (they arrive on the next background pull / sync as before).
- Checked: `node --check` on the changed files. Not run in the apps.

### native 15.165 — test: modal guard stops clearing real modals
<!-- 2026-10-18T13:03Z -->
- **Reported:** the stuck-overlay guard (15.156) closed a legitimate modal - the Stash modal kept closing while matching a video from the bulk Stash (diagnostics report 20261018-130223).
- **Cause:** the report's console shows three `four taps` clears, no automatic ones: the lock screen (while its code was being entered) and the Stash modal twice. The four-tap escape counted any four quick taps anywhere, then climbed from the tapped control up to the first full-screen modal-style layer around it and cleared that - whether or not the layer had a box showing. Ticking, tapping through scenes or typing in a modal is exactly four quick taps.
- **Fix (scray-modal-guard.js - JS only, no IPA build):** four taps now have to land on about the same spot (within 45 px), and they only clear a layer that has **nothing visible in it** - no text, picture or control on screen, counting a box that is faded out, hidden or off-screen as nothing, which is the real stuck state. A modal with its box showing is never cleared by taps. The app lock screen and the disguise layer are never touched by either path.
- **Kept:** the automatic scan (a dim full-screen layer that is the only thing at nine points across the screen and holds nothing, three scans in a row) is unchanged; every clear is still logged with which layer it was.
- Checked in headless Chromium at phone width: four taps on a real modal's button, on its dim area, on spread-out spots, and on a lock-style screen all leave it alone; four taps on an empty full-screen scrim and on a scrim whose box is invisible still clear it. Not run in the app.

### picker 15.125 / native 15.164 — test: folder studio search adds the full name
<!-- 2026-10-18T10:10Z -->
- **Reported:** the search for a file in the `aa` folder came up as `ellie murphy 720 aa`, not with Amateur Allure (screenshot).
- **Cause:** 15.124 / 15.163 added the studio's *mapped* name. In this library's studio map the direction is the other way round - Amateur Allure is the raw name and `aa` is what it is mapped to - so the mapped name of the `aa` folder is `aa` itself.
- **Fix (scray-stash-nav.js `folderStudios`):** a studio has two spellings, the raw one and the mapped one, and either can be the short form. The search now adds the **longer** of the two - the mapped spelling as written when that is longer, else the raw one with capitals - so `aa` gives Amateur Allure whichever way the map runs, and a folder called `amateur-allure` gives Amateur Allure too. The short folder name is not added.
- Checked: `node --check`; Node run with the map both ways (`amateur allure -> aa` and `aa -> Amateur Allure`), a folder called amateur-allure, and a folder that isn't a studio (nothing added). Not run in the apps.

### picker 15.124 / native 15.163 — test: studio of the folder added to searches
<!-- 2026-10-18T09:08Z -->
- **Asked:** always put the full studio name into each file's own search when its folder matches a studio name or its mapped name (a folder `aa` for Amateur Allure), so the right scene comes up without refining the search by hand. A folder that isn't a studio: leave the search as it is.
- **Change (scray-stash-nav.js, scray-stash-hunt.js):** new `scrayStashNav.folderStudios(video)`: for each of the file's folder and [bracket] tags it looks for a studio in manage-data's studio mapping whose raw name or mapped name is that tag (hyphens read as spaces), and gives back the **mapped (full) name** - `aa` and `amateur-allure` both give Amateur Allure. At most two names; none when no folder is a studio. The hunt's words for a file (`huntWords`) now carry those names after the file's own words - so the bulk check's searches, the hunt's one-by-one search and its 🔎 look all start with the studio - and so does the navigator's default search when it opens with no words of its own. A name already in the words is not added twice. Names pinned for the hunt still follow.
- **Left alone:** the score is still measured against the file's own words only, so the studio doesn't skew confidence; the single Stash modal's tag-picking box and its Filename button are as they were (type or tap a pill to add the studio there); the studio pills stay and show the name as already in the box.
- **Browse:** not changed - its searches deliberately offer the studio as a pill instead; say if you want it added there too.
- Checked: `node --check`; the folder match run in Node with a stubbed name map (aa, amateur-allure, fake-taxi match; a plain folder gives nothing; a name already in the filename is not doubled). Not run in the apps.

### picker 15.123 / native 15.162 — test: matched files leave the bulk check list
<!-- 2026-10-18T09:02Z -->
- **Asked:** in the bulk check (screenshot: four files all showing Matched / Renamed), take each file out of the list as it is matched on the server - everywhere that does this.
- **Change (scray-stash-hunt.js, picker and native):** a file leaves the bulk check's list the moment it is matched - by the server job, by fingerprint, one at a time when the server can't take the job, or in the 🔎 Stash modal. The head keeps the tally (N matched - cleared from the list) and, when every file is done, the list says All matched - cleared from this list. A file stays while its rename is still queued or running, while the rename question is waiting for a choice, and when its rename failed, so a failure is seen. Rows are hidden rather than removed, so their numbers and the sorts are unaffected; a file unmatched again in the modal comes back.
- **Browse:** the data explorer's bulk check already clears matched files (browse 15.227), so no change there.
- Checked: `node --check`. Not run in the apps.

### picker 15.122 / native 15.161 / browse 15.258 — test: parent choice on renames
<!-- 2026-10-18T08:55Z -->
- **Asked:** on the Match N files - and rename them to their suggested names? question (and everywhere else a rename is offered as the suggested name), let me choose with or without the parent, and show previews.
- **Change - the bulk check's question (scray-stash-hunt.js, picker and native):** the question now has a With parent / Without parent toggle above All / Choose / Match only, and lists every file's current name struck through with the name it would get. Flipping the toggle changes the rows' ✎ → names, the list and the counts at once, and starts a Choose selection over. The same toggle is on the Choose list and on the Rename the files just matched? question that follows a match when the server isn't doing the job. The choice is remembered on this device (`scray_rename_parent_v1`). A file with no parent has only the one name; a file that already has the parent-less name is left alone in Without mode instead of getting the parent put back. The rename after a match uses the same choice (showRenameModal `auto: 'suggested'` takes `noParent`).
- **Single-file renames (scray-stash-hunt.js, file-operations.js):** the hunt's past-match bar and the Stash modal's Rename too? each get a second button, ✎ − parent, with its own two taps - the name it would give is shown before the second tap - for a file that has a parent.
- **Bulk MP4 convert (scray-convert-bulk.js):** a third Names choice, Suggested names, without the parent, beside Suggested names; each file's row already shows the new name. `scrayConvertBulk.open` takes an optional `suggestNoParent(item)`.
- **Helpers (scray-clean-name.js):** `scrayCleanNameNoParentFor(video, scene)`, `scrayRenameParentMode()` / `scraySetRenameParentMode()`, `scrayCleanNameForMode()`.
- Checked: `node --check` on every changed file; the picker and native copies are the same patch (picker's hunt file differs only by offsets). Not run in the apps or the pages.

### native 15.160 — test: bulk search and rename fit
<!-- 2026-10-18T08:48Z -->
- **Asked:** (1) in Native's bulk Stash, add a bulk search like the data explorer's - first result for each file, the same sort options, and a way to open one file's own search (adapted from the explorer and the hunt's bulk check); (2) the bulk Rename window's Rename / Cancel buttons sat under the corner-button dock (screenshot).
- **Search (scray-stash-hunt.js, scray-bulk-select.js - JS only, no IPA build):** the bulk bar's S now offers a third choice, Search by name. It opens the hunt's existing bulk check over the ticked files instead of a folder or tag: each file is fingerprint-checked, then StashDB is searched on its name and the best scene comes back with its confidence and file vs scene length. All the hunt's controls come with it - show Best match, StashDB first or Closest length; sort by files, confidence or duration difference; extra words for every search and Search all again; the studio / performer / cast filter; Tick 90+ with an adjustable threshold; Match ticked (with the rename offer afterwards); covers with the unblur eye; and 🔎 on a row for that file's full Stash search, with Back to bulk. Up to 60 files at once, + Next 60 for the rest.
- **Differences from the hunt's own bulk check:** it runs on a throwaway session, so closing it ends everything - no hunt starts afterwards and there is no 🎯 Hunt it on a row. Files only on this phone (no catalogue row), pictures and files already matched are left out, with a message saying how many. It will not open while a hunt is running (stop the hunt first).
- **Rename window (scray-bulk-rename.js):** it now keeps clear of the dock the way the other sheets do - bottom padding stops above the dock, measured again on resize - and its card fits the space left, so Rename and Cancel are always visible and tappable.
- Checked: `node --check` on the three scripts. Not run in the app - the search needs StashDB and the phone.

### native 15.159 — test: bulk rename
<!-- 2026-10-18T08:42Z -->
- **Asked:** add rename to the bulk bar in Native, with Use suggested for all, with or without the parent, and the option to override individual names, like the data explorer.
- **Change (new assets/web/scray-bulk-rename.js, bulk-select button, style.css, index.html - JS only, no IPA build):** a green pencil button in the bulk bar opens a Rename window listing the ticked files. Each row shows the current name, an editable new name (the extension stays outside the box) and two chips, Suggested and minus parent, filling the row from the same name rule as the single rename. Use suggested for all and Use without parent for all fill every row that has that suggestion; Reset and the per-row arrow put the current name back. A name you type over is kept.
- **Checks and run:** names are checked as you type (empty, banned characters, leading or trailing dot, 250 bytes); Rename is off while any changed name is invalid. Files run one after another through the normal rename, each row showing a tick or the error. If any are phone files that are also in the catalogue, the Everywhere or This phone only question is asked once for the whole batch; Cancel renames nothing. Stash names follow each rename and the lists refresh at the end.
- Rows with no suggestion (no Stash data) simply have no chips; only changed names are renamed.
- Checked: `node --check`. Not run in the app.

### native 15.158 — test: stash check after upload
<!-- 2026-10-18T08:50Z -->
- **Asked:** after a file is uploaded from Native, do an immediate Stash check before it is reloaded into the list.
- **Change (assets/web/scray-upload.js - JS only, no IPA build):** when a file finishes uploading and the server has catalogued it, the app now runs the same quick check the bulk S does (`stash_scene`: fingerprint the file, ask StashDB, store the match if exactly one scene claims it) **before** the phone's row is adopted and the list updated. On a match the S turns purple and the studio and performer names are brought in with the row, and a Matched on Stash message shows; the Upload panel says Checking Stash... while it runs and, for a finished file, shows matched on Stash or not on Stash beside its folder.
- **Never fails the upload:** a miss, an error, or no answer within sixty seconds leaves the file uploaded and catalogued as before; the S in the list can still be used later. The check takes one of the three upload slots only while it runs, so a slow answer can delay the next waiting file by at most that long.
- **Not changed:** the check is not forced, so a file StashDB has already turned down is not asked again; the bulk S is as it was.
- Checked: `node --check scray-upload.js`. Not run in the app - the upload path needs the phone and the server, which I can't drive from here.

### native 15.157 — test: resolution in stream name
<!-- 2026-10-18T08:40Z -->
- **Asked:** add the resolution to the suggested file name when downloading a stream.
- **Change (ScrayBrowser.swift - needs an IPA build):** in the Download Stream and Save Stream to Library prompts the suggested name now ends with the picture size, for example `Some title 1080p`. The size is read from the stream's own master playlist, from the variant the downloader will pick (the highest BANDWIDTH, the first if several tie), and given as its shorter side, so a tall 1080x1920 clip says 1080p like a wide one. The prompt appears straight away and the box fills in a moment later (one quick request, 8 seconds at most, with the same cookies and headers the download uses); it is only changed if you haven't typed in it by then.
- **Left alone:** a name that already says a size (1080p, 720p, 4k and so on); a stream that is a plain media playlist rather than a master, which doesn't say its size; a failed or slow request; an empty suggestion. In all of those the name is as before.
- **Watch for:** the suffix is a plain space and `1080p`, not in brackets, because a bracketed tag at the end of a name is read as a path tag in the catalogue. If you want a different form (an underscore, `[1080p]`, `4k` for 2160), say so; it is one line.
- Checked: the playlist reading and size test on sample playlists in Python (tie, average-only bandwidth, tall video, media playlist, names with and without a size); Swift parses clean (tree-sitter), same as before. Not compiled or run - the IPA build is the real test.

### native 15.156 — test: clear stuck dim overlay
<!-- 2026-10-18T08:25Z -->
- **Asked:** the app sometimes freezes with the screen dimmed as if a modal were open, no modal showing, nothing tappable (the page behind can still be scrolled); a way out, or better, stop it happening.
- **Cause (not pinned down):** a modal-style layer (the dimmed full-screen backdrop) is left behind without its box, and it catches every touch. Nothing in the logs says which modal, and the app has a dozen places that make one, so I could not find the one that leaves it. The fullscreen-panel backdrop (player.js) is one candidate; it is only the dimming behind a panel and it is removed from its own state, so it looks sound.
- **Change (new assets/web/scray-modal-guard.js, loaded last in index.html - JS only, no IPA build):**
  - **Automatic:** every second it looks for a full-screen, dimming, fixed layer (ids or classes with modal, overlay, backdrop, popup, sheet or dialog; never anything holding a video, canvas or iframe, or named for the player) that is the topmost thing at nine points across the screen and holds nothing, with no other modal layer above it. After three scans in a row (about three seconds) it clears it. A modal with a box showing is never touched.
  - **By hand:** tap the dimmed area four times quickly and the layer under your finger is cleared whether or not it looks empty. A tap on the dim outside a real modal's box closes that modal anyway, so nothing is lost.
  - **How it clears:** the fullscreen-panel backdrop by dropping its body class; a layer that was in the page's own markup is hidden (inline display none), not deleted; a layer made by script is removed.
  - **Finding the cause:** every clear is written to the console log (tag, id, classes and the start of the markup) and shows a short Cleared a stuck overlay message, so the next send report says which modal was left behind.
- **Watch for:** a layer from the page's own markup that is reopened by a class change alone, not by setting its display, would stay hidden after a clear (none known). If a legitimate overlay is ever cleared, the log line names it and it gets an exception.
- Checked: in headless Chromium at 390 px - a modal with content survives six seconds; an empty one, and one whose only child is hidden, are removed within about four seconds with the message; a static one is hidden, not removed; four taps clear a layer with a junk child; log lines name each one. Not run in the app.

### native 15.155 — test: bulk select upload option
<!-- 2026-10-18T08:05Z -->
- **Asked:** add Upload as an option in bulk select for Native.
- **Change (assets/web/scray-bulk-select.js, scray-upload.js, style.css - JS and CSS only, no IPA build):** the bulk bar has a blue **⬆** button after MP4. It takes the selected files that exist only on this phone, or are catalogued with no OneDrive or box copy (the same test as the menu's Upload and the blue ⬆ badge), and opens the Upload sheet with all of them ticked; from there it is the usual choose-an-account-and-folder, then the queue. Selected files that are already in the library are left out, with a note saying how many; if none qualify it says so and opens nothing. The selection is left as it was. The Upload sheet's opener now takes a list as well as one file.
- **Also:** the bulk bar wraps onto a second line if the extra button doesn't fit the screen width.
- **Native only:** Picker has no upload sheet, so scray-bulk-select.js differs between the two by this button.
- Checked: `node --check` on both scripts. Not run in the app.

### native 15.154 — test: trim address from saved stream name
<!-- 2026-10-18T07:58Z -->
- **Asked:** trim the start of a saved stream's file name, which came out as https---site-ma.fakehub.com-scene-4084621- followed by the rest.
- **Cause:** the name box starts as the page's title, and a page with no title of its own reports its address, which is then tidied (slashes and colons to dashes) into the file name.
- **Change (ScrayBrowser.swift - needs an IPA build):** a new `trimStreamURLPrefix` drops a leading address from the name: scheme, host and, when it is there, the scene/<number> part, keeping whatever follows. It runs on the default name in both stream prompts (Download Stream and Save Stream to Library, phone or server) and again on whatever is typed, in case an address is pasted back in. A name that does not start with an address is left alone; an address with nothing after it falls back to stream.
- **Watch for:** only the leading address goes. If the rest of the page title is also junk, say what it looks like and I will trim that too.
- Checked: the two patterns on sample names in Python (the prefix goes, a plain title is untouched). Swift not compiled or run.

### native 15.153 — test: upload sheet ticks saved stream, folder search
<!-- 2026-10-18T07:52Z -->
- **Asked:** after a stream is saved to the phone and the Upload sheet opens by itself, the file is not pre-selected. Also, at folder selection, offer the previously used folder as a quick option and add a folder search bar.
- **Cause (pre-selection):** the sheet waited ten seconds for the saved file and ticked it only if it was offered as a phone file by then. It is offered only after the browser's closing rescan has read the whole folder and the catalogue check has judged the new file (until then its in-catalogue flag is unset), which on a large library takes longer, so the wait ran out with nothing ticked. It also did not redraw while waiting, and the match was exact on the file name.
- **Change (assets/web/scray-upload.js - JS only, no IPA build):** with a file name from the browser the sheet now waits up to two minutes, says so (Looking for the file on this phone...), redraws as the list fills in, and ticks the file the moment it is offered. It asks for a folder rescan itself in case none was queued, and stops early if the file is already in the library (it says so) or if you have moved on to the next step. Name matching ignores case and accent-composition differences. The uploader check no longer sits behind the wait, so the sheet is usable straight away.
- **Change (folder step):** a **Last used** button (the account step already had one) now also shows at the top of the folder step, whenever the last destination differs from where you are. A **Search folders** box sits above the list: every word must match; folders at this level come first, then any other folder the account holds files in, and tapping one opens it like any other. Typing in it no longer touches the file filter.
- **Not changed:** the Swift side already sends the saved file name and flags the rescan; Picker has no upload sheet.
- Checked: `node --check scray-upload.js`. Not run in the app.

### native 15.152 — test: save stream to library via phone
<!-- 2026-10-16T06:45Z -->
- **Asked:** Download Stream works on the phone but Save Stream to Library fails on the server (ffprobe: Invalid data found when processing input, because the server cannot sign in to the site). Use the same on-phone download and just send the file to the server.
- **Change (ScrayBrowser.swift - needs an IPA build):** Save Stream to Library now runs the same on-phone download as Download Stream, then opens the library upload sheet for the saved file straight away, with no extra prompt. The server no longer fetches the stream itself. Download Stream is unchanged and still asks before uploading.
- Checked: Swift parses clean; not compiled or run.

### native 15.151 — test: stream download real mp4 length
<!-- 2026-10-15T19:22Z -->
- **Asked:** Download Stream still gave a black video 24 hours long. FetchV does a second step that builds the MP4 from all the pieces; the same is needed here.
- **Cause:** the joiner writes a fragmented MP4 whose header says every track lasts the maximum (about a day), and its fragment times follow the stream's own clock. Players that trust the header show 24 hours, and a jump in the stream's clock leaves a gap they sit in, showing black.
- **Change (ScrayStreamJS.swift, ScrayBrowser.swift - needs an IPA build):** the downloader now copies the media bytes into a plain MP4 as they arrive and, at the end, writes a proper header (real sample sizes, durations, key frames, offsets) after them, then goes back and fills in the size of the data block. Time is each sample after the last, whatever the stream's clock did. The 15.150 timestamp rewrite is gone as it is not needed. Streams that are already MP4 are unchanged.
- **Also:** the Upload to library prompt now shows the saved length and what it holds (for example 35 min 52 s, video + audio), so you can see at once if it is wrong.
- Checked: in Node, master playlist (20.00 s, 500 video + 861 audio frames, picture not black), AES-128 (12.00 s), spliced-clock stream (12.24 s, decodes), fragmented MP4 (12.02 s); header at the end, no errors on a full decode. Swift parses clean; not compiled.

### native 15.150 — test: stream download timeline fix
<!-- 2026-10-15T18:25Z -->
- **Asked:** a stream saved with Download Stream played as a black video 24 hours 15 minutes long (the player showed 35:52 / 24:15:28 near the start).
- **Cause (inferred):** the stream's own segment timestamps jump partway through - an ad or intro spliced in, a clock restart, or the 33-bit wrap that comes at about 26.5 hours, which is close to the length shown. mux.js writes each fragment's start time from those timestamps, so the finished file had fragments hours apart (or on top of each other) and the player sat in the empty gap, showing black. I couldn't see the stream; this fits the symptom and I reproduced the same fault with a test stream whose later segments are stamped a day later: before the fix the fragments all started at 0 and the file was read as 4 s; the fix gives 12 s.
- **Change (ScrayStreamJS.swift, the downloader - needs an IPA build):** after the joiner makes each fragment, its start time (`tfdt`) is rewritten to begin where that track's previous fragment ended, using the fragment's own sample durations (`trun`, or the track default in `tfhd`). The first fragment of each track keeps its own start, so audio and video stay in step. The file's timeline is now gapless whatever the stream's timestamps do. Fragmented-MP4 streams are written as they come and are not changed.
- **Cost:** a join between two segments where the stream's own clock restarted can be a frame or two out; a null decode of the test file warns about timestamps at the joins and plays through.
- Checked: the downloader in Node on the jump stream (12.18 s, continuous 0-12 s, decodes), and again on a master playlist, AES-128 and fragmented MP4 (20.04 s, 12.03 s, 12.02 s, no errors). Swift not touched beyond the embedded script. Not run in the app.

### native 15.149 — test: fit the browser toolbar
<!-- 2026-10-15T18:21Z -->
- **Asked:** after 15.148 the bottom buttons ran off both sides on an iPhone 17 Pro; shrink them to fit.
- **Cause:** 15.148 gave every button its own bar item. On the newer iOS each bar item is drawn in its own round glass bubble, bigger than the 34 pt button inside it, so the row of bubbles was wider than the screen.
- **Change (ScrayBrowser.swift - needs an IPA build):** back to one bar item holding one stack, now as wide as the bar less 56 pt for the margins and the glass (`TOOLBAR_SIDE_ROOM`), with the buttons spread by equal spacing, so the gaps are even and it ends inside the screen. The buttons' 34 pt width (home's 36) is now a strong preference, not a rule, so if more buttons are at the bottom than fit, they all shrink a little instead of overflowing. The stack is sized again whenever the screen width changes (`viewDidLayoutSubviews`), which also covers the first layout, when the width isn't known yet.
- **If it is still off:** the 56 pt allowance is one constant; send a screenshot and I'll tune it. Moving a button to the top row in Browser Controls also frees room.
- Checked: Swift parses clean (tree-sitter). Not compiled or run - UIKit sizes the bar item itself, so the IPA build is the real test.

### native 15.148 — test: spread the browser toolbar
<!-- 2026-10-15T16:19Z -->
- **Asked:** the buttons along the bottom of the in-app browser sit together against the right edge; spread them evenly across the bar, with more room between them, as they are hard to press.
- **Change (ScrayBrowser.swift, `applyControlsLayout` - needs an IPA build):** the bottom bar held one stack of buttons after a single flexible space, so they bunched at the right. Each button is now its own bar item with a flexible space on both sides, so the gaps between buttons and the margins at either end are all the same width, however many buttons Browser Controls puts at the bottom. The buttons themselves, their order and what Browser Controls lets you move are unchanged; the top row is untouched.
- **Watch for:** with many buttons on a narrow phone the gaps get small, as they must; fewer buttons at the bottom gives more room each. The bar is still 44 pt tall.
- Checked: Swift parses clean (tree-sitter). Not compiled or run - UIKit lays out bar items itself, so the first IPA build is the real test.

### native 15.147 — test: upload a saved stream to the library
<!-- 2026-10-15T16:04Z -->
- **Asked:** Download Stream now works on the phone, but Save Stream to Library (the server copy) still fails with `ffprobe couldn't read the file: <the stream>: Invalid data found when processing input`. Could the phone's download just be sent to the server?
- **Why the server copy fails:** the gateway fetches the playlist with no sign-in, so a stream that needs one answers with a page, not a playlist - the same thing ffprobe is reporting. The gateway can't be signed in as you, so this is not something to fix on the server; the phone is the one place the sign-in exists.
- **Change (ScrayBrowser.swift, ScrayNativeView.swift, assets/web/scray-upload.js - Swift, so needs an IPA build):** when a Download Stream finishes and lands in the download folder, an alert asks **Upload to library?**. **Upload…** closes the browser and opens the existing Upload sheet in Native with that file ticked. From there it is the usual Upload: pick Hetzner, a folder, go. `scrayShowUploadSheet(video, nameHint)` takes the file name; the browser's closing rescans the download folder, so the sheet re-reads the list for up to ten seconds before ticking it. **Not now** just leaves the file in the folder; the Upload sheet can still be opened by hand later.
- **Left as it was:** Save Stream to Library (server copy) stays, for streams that need no sign-in. No server change, nothing to upload to the host or gateway.
- **Limit:** needs a download folder set (without one the file goes to the Files export sheet and there is nothing to hand on). The file is matched by name; if the folder already had one of that name and "keep both" renamed it, the sheet opens with nothing ticked.
- Checked: `node --check scray-upload.js`; Swift parses clean (tree-sitter). Not run in the app.

### native 15.146 — test: stream download fetches through the app
<!-- 2026-10-15T15:37Z -->
- **Asked:** Download Stream (15.145) failed on the phone with `Could not read the stream: Load failed`, while FetchV saves the same signed-in stream. The user offered diagnostics.
- **Cause (inferred from the message):** `Load failed` is WebKit's wording for a page-side `fetch` that was blocked. The player in the page can use the stream because Safari plays HLS natively, which has no cross-origin rule; the downloader's own `fetch` is a cross-origin read of the CDN and is refused unless the CDN sends CORS headers. FetchV is a browser extension, which is exempt. Not confirmed on the phone - the new error text below will say if it was something else.
- **Change (ScrayBrowser.swift, ScrayStreamJS.swift - needs an IPA build):** the downloader no longer calls `fetch`. Every playlist, key and segment request goes to a new handler, `scrayFetch`, and the app makes it with URLSession: the signed-in cookies from the browser's own cookie store (domain, path, secure and expiry matched, so login cookies are included), the page's address as Referer and Origin, the page's browser name, byte ranges, and any token-style header the player was seen sending with the playlist request (`Authorization`, `X-...`, `token...`, `auth...`, `api-key` - captured by the stream shim from fetch and XHR). The page's own cross-origin and CSP rules no longer apply.
- **Kept safe:** the downloader and the handler now live in a separate script world (`WKContentWorld` named scray-stream). A web page's own scripts are in the page world, so they can't see the code, call `scrayFetch`, or use it to read other sites with your cookies. The handler also refuses anything unless a stream download is waiting or running, and only http(s).
- **Errors say where it broke:** `HTTP 403 from <host> - the site did not accept this request (sign-in or token)`, `Part 7 of 120 (<host>): ...`, and the network error text with the host.
- **Not covered:** a site that checks something other than cookies, referer, browser name and those headers (a per-request signature the player computes, say); a redirect to another host does not carry the cookies on.
- Checked: the real downloader through a stand-in for the handler against local HLS - master playlist, a server that insists on the right Referer and browser name, AES-128, fragmented MP4: MP4s that ffprobe reads and ffmpeg decodes with no errors; a 404 and a live playlist and H.265 give the messages above. The stream shim run in jsdom, 20 checks including the new header capture. The Swift parses clean (tree-sitter) and was **not compiled or run**.

### native 15.145 — test: download streams on the phone
<!-- 2026-10-15T05:39Z -->
- **Asked:** the server copy of a stream (15.144) failed - `ffprobe couldn't read the file: <the stream>: Invalid data found when processing input` - while the FetchV extension saves the same video. Also: show a progress bar in the browser like an ordinary download.
- **Why it failed (inferred, not seen):** FetchV runs inside the browser, so its requests carry this phone's address, cookies and referer. The gateway's carry none of those, and a stream behind a private CDN with a token tied to the viewer gets an error page or junk back, which is exactly what ffprobe reported. I could not read FetchV's source; this is from how browser extensions work.
- **Change (ScrayBrowser.swift, ScrayStreamJS.swift, ScrayDownloads.swift - needs an IPA build):** ⋯ now has **Download Stream…** beside Save Stream to Library. The page that played the stream (the same frame, found from the message that reported it) fetches the playlist and every segment itself: best quality from a master playlist, four segments in flight at once, three retries each, AES-128 keys, byte ranges and fragmented-MP4 maps. MPEG-TS is joined into an MP4 by mux.js 6.3.0 (MP4 build, Apache-2.0, embedded in ScrayStreamJS.swift and only evaluated into the frame when a download is asked for); fragmented MP4 is written out as is. Output goes over the existing `scrayDownload` bridge, so it is an ordinary download: Downloads list, the bar above the toolbar with pause / cancel, name-clash check and delivery to the download folder all come from the blob route. The size is a guess (playlist bandwidth x length, then what the segments so far average), so the bar moves from the start.
- **Refused with a plain message:** live streams (no end), copy-protected streams (SAMPLE-AES, FairPlay and the like), H.265 video and AC-3 / MP3 audio in TS (the joiner would drop them and hand back a silent or empty file - Save Stream to Library may manage those), and a playlist address that returns something that is not a playlist.
- **Left as it was:** Save Stream to Library (the server copy) stays for streams that need no phone-only access and for very long ones. A separate audio rendition (an `EXT-X-MEDIA` audio playlist) is not merged in, so a stream that keeps its sound apart comes out silent - not handled yet.
- **Limits to know:** the page must still be open while it downloads, and iOS may pause the page when the app is in the background. Memory is one segment at a time, so length is not the limit.
- Checked: the real downloader script against local HLS streams in Node with the real mux.js - a master playlist (picks 640x360, 20 s), AES-128, fragmented MP4: each came out as an MP4 that ffprobe reads and ffmpeg decodes with no errors; H.265 and a live playlist are refused with the messages above; mux.js still defines the global when the page has an AMD `define`. The Swift parses clean (tree-sitter) but was **not compiled or run** - the IPA build is its first compile.

### native 15.144 / browse 15.230 — test: save m3u8 streams from the browser
<!-- 2026-10-14T22:40Z -->
- **Asked:** save .m3u8 streams as MP4 from Native's in-app browser, the way a Chrome extension does, into the Hetzner library. Chosen with Mac: the browser spots the stream itself, rather than a pasted address - so this is Swift and **needs an IPA build** (the web layer is untouched; only this version file moved).
- **What it does (modules/scray-native/ios/ScrayBrowser.swift):** a script injected into every frame at document start (a player usually sits in an iframe) reports an .m3u8 address when the page asks for one - through `fetch` and `XMLHttpRequest` (by name, or by the response saying it is a playlist; hls.js asks this way) and through the `src` of `<video>`, `<audio>` and `<source>` elements, set in the page or by a script. It only reports: nothing the page receives is changed. The first stream in a page shows a toast, and **⋯ → Save Stream to Library…** appears in the browser's menu (with a count when there are several; a short list to pick from). It asks for a name (the page's title to start with), then sends the address, the frame's address as the referer and the browser's own name to `stream_start` with the device key. The phone downloads nothing; the gateway copies the stream into an MP4 in the library's `Streams` folder and converter.html shows how it is going.
- **Per tab:** each tab keeps up to 8 streams per page, cleared when the tab loads a new page (`didCommit`). The list holds its web view weakly, so a closed tab's address being reused by a new one can't hand it the old tab's streams.
- **Not covered:** a page that never names its playlist to a script or element (a player the system runs by itself from an address the page never touched) isn't seen; DRM streams can't be saved; a single-page site that swaps videos without loading a new page keeps the earlier videos' streams in the list (up to the 8); the browser's cookies aren't sent with the stream (see the browse entry).
- Checked: the Swift file parses with no syntax problems (tree-sitter, before and after - it flags a deliberately broken copy), and it was read through against the code it plugs into (`ScrayBrowserSync.call`, `flash`, `presentSafely`, the existing `scrayDownload` shim and handler). The injected JavaScript was pulled out of the Swift file and run in a simulated page (jsdom, 17 checks: `video.src` set from a script, elements added later, the attribute changing, fetch and XHR by name and by response type, a playlist name inside a query value not mistaken for one, blob/data ignored, reported once, and the page's own fetch results and failures coming through untouched). **Not compiled or run in the app**: there is no Swift toolchain where this was written, so type errors are possible until the IPA build, and nothing has been tried on a real site in a real web view.
- **Deploy:** IPA build. Needs browse 15.230 on the host and the gateway's `scray-convert.py` replaced and restarted (see the browse entry) before a saved stream will complete.

### picker 15.121 / native 15.143 — test: quick check leaves the list alone
<!-- 2026-10-10T08:19Z -->
- **Reported:** after the bulk ohash check the list reset, and an expanded part closed again. Wanted: leave it as it is.
- **Cause (scray-bulk-select.js, picker and native alike):** the check ended with a full `filterDisplayedByFilename()`, the call that serves a new search - it rebuilds the list from the first 25, so anything opened further down closed and the scroll jumped. It was there from 15.117 (the manual Stash form has the same line, unchanged here).
- **Fix:** that call is gone. A match already turns its S button in place, and the names table refresh it schedules (15.140 / 15.118) repaints through `refreshAllLists`, which keeps the list's depth, scroll and open groups - so the name appears and the list stays where it was. The result pop-up and the Quick check / Manual edit sheet are unchanged.
- Checked: `node --check`; jsdom run of the real file - Quick check on two files matches one, leaves the other selected and no longer calls the re-filter. Not run in the apps.

### picker 15.120 / native 15.142 — test: non-binary performers in the list
<!-- 2026-10-10T08:16Z -->
- **Asked:** only female performers show in the list - include non-binary now too.
- **Change (scray-config.js, `scrayStashNames`; picker and native alike):** `performerList` - what names every row, the player title and the wholesale / preview lines - is now the women followed by the non-binary performers. The server already sent them (the cast minus the women, each with its gender code, so `NB:name`); the client was filing them under "others", which only the filter cloud's All switch read. The search text (`performers`) includes them too, so searching a non-binary performer's name finds the file.
- **Left as it was:** the filter cloud's **Female** switch (`performerListF`) is still women only, and Male and All are unchanged. **Rename suggestions** (scray-clean-name.js) are pinned to the women only, so no suggested file name changes - the filename convention is "female performers". If non-binary performers should go in file names too, it is one word in each app's `cleanNameParts`.
- **Browse:** nothing to change; the server rows were already right.
- Checked: `node --check`; the real scray-config.js loaded in jsdom with a cast of F, NB, M and TF - list is the F then NB, the Female list is F only, All has all four, in picker and native. Not run in the apps.

### picker 15.119 / native 15.141 — test: S asks quick check or manual
<!-- 2026-10-10T08:10Z -->
- **Asked:** don't add a separate OH button - fold it into S, which just asks whether it's a quick stash check or a manual edit.
- **Bulk select (scray-bulk-select.js, style.css; picker and native alike):** the OH button from 15.117 / 15.139 is gone. **S** now opens a small sheet - **Quick check** (the bulk ohash check, unchanged) or **Manual edit** (the Stash details form, unchanged) - with Cancel, and a tap outside also dismisses it. The sheet sits clear of the corner dock. S is disabled while a quick check is running.
- Checked: `node --check`; a jsdom run of the real file - no OH button, S opens the sheet, Quick check runs `stash_scene` per file and leaves the unmatched one selected, Manual edit opens the form, Cancel changes nothing. Not run in the apps.

### native 15.140 — test: name updates after a match
<!-- 2026-10-10T08:06Z -->
- **Asked:** in native, after a stash match, update the rendered name in the list straight away - Refresh data still has to be pressed.
- **Why:** a match gives the file a studio / performer name on the server, but every list is drawn from the cached name table (`scrayStashNames`) and keeps printing the filename until that table is re-fetched. Only the Stash modal's manual attach did that re-fetch (`afterAttach`); a fingerprint match made when the modal opens, the hunt, and the new bulk OH check only turned the S button purple.
- **Fix (local-scores-cache.js):** `scrayNoteStashMatch` - which every one of those paths already calls when a match lands - now schedules `scrayStashNames.refresh(true)` when a file goes from unmatched to matched. It is signature-gated, repaints the lists itself when the names moved, and is debounced (400 ms), so a bulk run of matches costs one refresh, not one each. A file that was already matched, or an unmatch, does not trigger it.
- **Picker:** not changed - it has the same path (`scrayNoteStashMatch` in excel-sheets.js) and would want the same few lines if it shows the same stale names.
- Checked: `node --check`. Not run in the app.

### picker 15.117 / native 15.139 / browse 15.215 — test: ohash quick match on add
<!-- 2026-10-10T08:04Z -->
- **Asked:** as files are added to the catalogue, check their ohash in Stash straight away for a quick match, and if there is no immediate match leave it; and in bulk select, where S is only the manual stash, add another option that checks the ohash in Stash for all the selected files.
- **Bulk select (scray-bulk-select.js, style.css; picker and native alike):** a new **OH** button beside S. It runs the Stash modal's own lookup (`stash_scene`, force off) over the selection, two files at a time, with the count on the bar running `3/20`, then reports `✅ ohash check: 4 matched, 16 not found`. Files already matched, and phone-only files (no catalogue row to match onto), are skipped and counted. The files it matched are unticked and the rest stay selected, so S is one tap away for those. Force stays off on purpose: a forced re-check would re-ask StashDB and, on a miss, un-match the file; a file StashDB has already turned down is not asked again either (the modal's Re-check is for that).
- **On add (api.php `scrayCatalogueItems` and `upload_done`; browse):** new OneDrive / Hetzner copies are fingerprinted and asked of StashDB in one call straight after they are catalogued, by the new `scrayQuickStashMatch`. That covers a Picker / Native fetch (`catalogue`), ☁ Rescan OneDrive (the same function) and uploads. A single exact scene is stored as the modal stores it (`stash_scenes`, `stash_matches` oshash / matched, the instance's stash_id), so S goes purple and the file leaves the hunt pool. No match, several scenes, or a scene you had unmatched by hand: left alone - only the cached oshash is kept, with no "asked, nothing there" stamp, so the modal, the hunt and the bulk job still see the file as never asked.
- **Bounds:** more than 25 new files in one call is an import, not a handful of fresh files, and is left to the stash_bulk job (each file costs a Graph token and two range reads, which would slow the scan). The fingerprinting stops after 15 s, and any failure is swallowed (`error_log`) so a catalogue call never fails over a lookup. The reply carries `quick: { checked, matched, left }`.
- **Not touched:** markers are not fetched on add - timestamp.trade is still asked the first time the modal opens on the file, as before. Nothing is submitted to StashDB and no names are guessed; these are exact-fingerprint matches only, the same auto-match the modal makes.
- **Worth knowing:** only `catalogue`, ☁ Rescan OneDrive and `upload_done` are hooked. Hetzner rescan and the migrate / convert / stitch outputs are not. A file that is added while StashDB or Graph is down is simply left; OH in bulk select or the hunt picks it up later.
- Checked: `node --check` on scray-bulk-select.js (identical in picker and native); `php -l` on api.php; a stubbed run of `scrayQuickStashMatch` - an exact hit stored and linked, a miss, an ambiguous pair and a hand-unmatched scene left with only the oshash cached, a file with no download URL left, a phone copy and an already-matched file skipped, 26 new files left to the bulk job. Not run against real StashDB / Graph, or in the apps.

### picker 15.116 / native 15.138 / browse 15.202 — test: previews start at 5 seconds
<!-- 2026-10-08T20:05Z -->
- **Asked:** previews should start about 5 seconds in rather than part way (25%); Shift+Enter to copy the VLC link only for files that need VLC.
- **Previews (picker and native alike):** the stash-nav preview and, in picker, wholesale-mode's now open **5 seconds in** (never past the middle of a clip shorter than 10 s); the loading label reads `Preview @ 5s`. A file with no measured duration still opens at the start, as before. The random play (X^T) keeps its random point - it is not a preview.
- **Browse previews:** mp4-match, data-explorer, migrate, bulk-stash, stash-review and stash-manual previews seek to 5 s in instead of 33% (data-explorer and migrate's from-start option is unchanged).
- **mp4-match.html, Shift+Enter (browse 15.200):** copies the VLC stream link only for the formats a browser can't play (wmv, avi, flv…); on a file that previews in the browser it now previews, like Enter. The Keys list says so.

### picker 15.115 / native 15.137 / browse 15.191 — test: video and images type filters
<!-- 2026-10-08T12:43Z -->
- **Asked:** in Data explorer and the apps, anywhere there's a file type filter, two umbrella filters - Video and Images - with Images off by default.
- **Apps (randomiser.js, style.css; picker and native alike):** the TYPE cloud has a **Video** and an **Images** switch above the individual types, each with the number of files under it. Images start off, so pictures stay out of every list - and out of the pool the play buttons draw from - until Images is switched on. Video is every file that is not a picture, extension-less files included. They are plain on/off switches applied with AND alongside the rest, not filter terms: no pill, and Clear all leaves them as they are. Not kept between visits - a fresh load starts with Images off again.
- **Data explorer (data-explorer.html):** a SHOW row, VIDEO and IMAGES, ahead of the TYPE chips, folded into the same `wrapWithType` query as the chips (a `NOT IN` the picture list while Images is off; `IN` when only Images is on; nothing at all when both are off).
- **Picking a picture type by name** (JPG, PNG... chip) switches Images on, so a click on a type is never answered with an empty list. Excluding one does not.
- **Worth knowing:** both switches off shows nothing - that is the literal reading, not a bug. The picture list is the same one as everywhere else (jpg jpeg png gif webp heic heif bmp tif tiff avif); if it grows, it grows in randomiser.js, data-explorer.html, scray-image-viewer.js and api.php together. Migrate and Bulk stash have their own copy of the type chips and were not changed.

### native 15.136 / browse 15.188 — stable: phones sign in, box trash
<!-- 2026-10-07T15:45Z -->
- **Asked:** step 4 of the security plan. Native's one shared device key was built into every IPA and the web-staging folder, so it was public, and it could delete box copies for good. Mac chose: each phone keeps its own key in the app's own storage (no Swift, no IPA build for Remote and Dev); a sign-in sheet with Later rather than blocking the app; and a phone's Delete moves box copies to a trash folder, emptied from browse.
- **Signing in (api.php `device_pair`, new `scray-devices.php`):** the password and, with 2FA on, a code, swapped for a key of the phone's own (`sd_` + 64 hex). It runs before the key check, shares login.php's one-a-second-per-IP stamp, and its codes count towards 2FA's lockout, so it's no faster a way to guess. Only a SHA-256 of each key is kept, in `scray-data/scray_devices.json`. last_used is rewritten at most every 5 minutes. A per-device key gets exactly the shared key's `device` tier and SCRAY_PRIVILEGED rules, so nothing else needed to know about it. New `device_whoami` (any key) and `device_signout` (a device key, for itself).
- **The shared key:** still works until `scray_secrets.php` has `'shared_device_key' => false`; then it gets 401 "the shared device key is retired". Its last use is recorded so twofactor.php can show whether anything still relies on it.
- **Box trash:** `delete_file` with a device key (a phone, or anything still on the shared key) MOVEs each box copy to `.scray-trash/<id>-<name>` instead of DELETE, noting where it came from in `scray-data/scray_box_trash.json`. A dot folder, so every box listing and scan already skips it. The console's deletes are unchanged (permanent). `box_trash_list` / `_restore` / `_empty`, console only. Restore moves the file back; the next Hetzner fetch or rescan brings it back into the library, as it does for any file a scan finds again.
- **twofactor.php** is now the security page: 2FA as before, then **Devices** (name, app, when signed in, last used and from where, Sign out), **Make key** for a script or the Send to Scray Shortcut (shown once), the **shared key** status with the line that retires it, and the **box trash** (Restore, Delete all for good). Its forms refuse a post from another site; Referrer-Policy is same-origin (no-referrer made browsers send Origin: null on form posts).
- **Native (new `scray-device-key.js`, loaded between scray-key.js and scray-config.js):** a stored key becomes `window.SCRAY_API_KEY` and so `SCRAY_SYNC.API_KEY` - what every call already sends, and what scray-bridge.js hands the Swift browser sync, so no other file changed. 1.5 s after start-up it asks the server who it is: no key, the shared key, a revoked key, or a retired shared key each bring up the sign-in sheet (password, then the code, a name for the phone). Later puts it off until the app next opens; offline files keep playing, only server calls fail. Settings > **This phone** shows the state with Sign in / Sign out. The sheet sits in the top half, clear of the dock. No sheet while offline.
- **Workflows:** all four now write an empty `scray-key.js` (so index.html's list loads as before) and no longer need the `SCRAY_API_KEY` secret, which can be deleted.
- **Worth knowing:** each app variant keeps its own key (Remote, Dev and BBW iPlayer each sign in once). Reinstalling an app means signing in again. The Remote app's offline fallback (the copy built into the app) has its own storage, so it isn't signed in. BBW iPlayer needs a rebuild to get the sheet; until then it keeps the old shared key. The Dev app reads `scray-key.js` from the PC, so blank that file once it's signed in.
- Checked: `php -l`, `node --check`, the workflows parse as YAML; api.php against a stub `scray_auth.php`, a stand-in WebDAV box and a scratch catalogue - pairing with 2FA off and on, wrong password, too fast, wrong and right codes, whoami for shared, device and bogus keys, device keys refused the box listing and trash like the shared key, a phone delete landing in the trash and the console's staying permanent, restore and empty, a revoked key, the shared key retired. Headless Chromium on twofactor.php (devices, Make key shown once, Sign out, trash restore, a cross-site post refused, phone width) and on the Native sheet from another origin (offer, Later, wrong password and code, sign in, the key reaching SCRAY_SYNC, the Settings row, server revoke, sign out, shared and retired key messages).

### picker 15.114 / native 15.135 — test: picture viewer keeps rotation, no full screen
<!-- 2026-10-07T09:56Z -->
- **Asked (testing 15.113 / 15.134):** the full-screen button for pictures doesn't work and isn't needed - remove it; and once a picture is rotated, keep that rotation while swiping through the rest.
- **Full screen gone (scray-image-viewer.js):** the ⛶ button, its F key and the code behind it. In the apps it never could work - iOS only lets a video go full screen - and the viewer already fills the screen; a single tap still hides the bars. The bar is now ‹ ⟲ ⟳ − + ›.
- **Rotation kept:** moving to another picture (swipe, ‹ ›, arrow keys) keeps the quarter-turn and refits the new picture for it; zoom still resets per picture. Closing the viewer forgets it - the next open starts upright.
- **Browse:** its copy of the viewer is untouched; it catches up the next time browse moves.
- Checked: `node --check`; headless Chromium - six buttons in the bar, R then next keeps 90° with the new picture refitted, a fresh open is upright, and the rest of the viewer suite.

### picker 15.113 / native 15.134 — test: picture viewer clear of the dock
<!-- 2026-10-07T09:52Z -->
- **Reported (testing 15.112 / 15.133):** in the apps the corner dock - X, R, H, Xn, Xb, 🔍, BM, 🌐, COL - sat on top of the picture viewer's bottom bar, so the two rows of buttons clashed.
- **Why:** the dock lives in disguise.js's layer at the very top of the stacking order (2147483647), above the viewer (2147483000) - deliberately, so COL is never covered. The viewer didn't know it was there.
- **Fix (scray-image-viewer.js, identical in both apps):** while a picture is open, `html.siv-open` trims the dock to COL alone at the right, as FLS does - the others would only play things underneath the viewer - and hides `#cornerButtons`. The viewer then measures COL: in the lower half of the screen (phone) its bar lifts above COL if they'd meet; in the upper half (desktop) the title row stops short of it. Re-measured on resize / rotation; closing puts the dock back as it was.
- **Browse:** its copy of the viewer is left as it was (no dock there); it picks this up the next time browse moves.
- Checked: headless Chromium with the real disguise.js at phone landscape, phone portrait and desktop - the dock down to COL, no overlap with the bar or the counter, the bar lifted in portrait (46 px), the dock restored on close; the 15.112 viewer suite again.

### picker 15.112 / native 15.133 / browse 15.186 — test: pictures in the library
<!-- 2026-10-07T08:43Z -->
- **Asked:** manage and view pictures across the suite, in the apps and on the Scray pages - upload them with Upload/Folders, migrate them, a TYPE filter that shows which types are pictures (shaded differently), and play/preview showing the picture with pinch zoom, full screen, rotate and swipe to the next one.
- **The approach:** a picture is a library row like a video - same table, key rule, tags, scores, basket, rename/move, migrate, Upload/Folders. Only playing it differs. The picture types, kept in step everywhere: jpg, jpeg, png, gif, webp, heic, heif, bmp, tif, tiff, avif (api.php `SCRAY_IMAGE_EXT`, onedrive.js `IMAGE_EXTENSIONS`, randomiser.js `SCRAY_IMAGE_TYPES`, the viewer's `IMAGE_EXT`, Swift `BookmarkStore.imageExtensions`).
- **Image viewer (new `scray-image-viewer.js`, the same file in all three repos):** full-screen overlay. Pinch, wheel or double-tap to zoom (to 8x), drag to pan when zoomed; ⟲ / ⟳ rotate a quarter turn and refit; ⛶ full screen (the browser's own; on the iPhone, where only video can go full screen, it hides the bars); swipe left/right, ‹ ›, or the arrow keys for the next/previous picture; swipe down, ✕ or Esc to close; one tap hides/shows the bars. Keys: R / Shift+R, F, + / -, 0. The neighbours preload. It builds itself the first time it opens (nothing at load - the apps load scripts from `<head>`), and opens inside the player when that is in the browser's own full screen.
- **Apps (player.js):** `playVideoInline` hands a picture to `scrayPlayImage`, so every way of playing (row, X buttons, >, history, basket, wholesale preview) opens the viewer. Swiping walks the pictures of the list it was played from, stepping over the videos. Each picture shown becomes the playing file (green row, history, and where < and > carry on from); no view is counted, as there's no watch time. A playing video is paused.
- **TYPE filter (randomiser.js, style.css):** picture types are pink with a 🖼 (selected: solid pink), after the video types; their include/exclude pills are pink too.
- **Picker fetch (onedrive.js, auth.js, scray-hetzner.js):** the full, incremental and Hetzner fetches catalogue pictures; width/height from OneDrive's image facet; no extra video-facet call or header read for a picture.
- **Native Swift (needs an IPA build):** the phone's linked folder lists pictures (`BookmarkStore`), the `scray-video://` handler sends picture types and the whole file (it sent the first 2 MB only, which an `<img>` never follows up), and `getVideoMetadata` reads a picture's size with ImageIO. Without the build, catalogue pictures (OneDrive / box) already work in Native; phone-folder pictures need it.
- **Browse:** api.php - the box scan and server OneDrive scan catalogue pictures (sizes from the image facet), uploads (`upload_session`, `upload_check`) take pictures, `upload_done` reads the image facet, and the bulk Stash queue leaves pictures out. Upload/Folders' file picker offers pictures and the upload reads their size. The preview panels on data-explorer, migrate, bulk-stash and stash-manual show a picture (tap for the viewer), and the frame columns on data-explorer and migrate use the picture itself. migrate's TYPE chips shade pictures pink. mp4-match leaves pictures out. The apps' Stash hunt leaves them out too.
- **Worth knowing:** pictures arrive with the next fetch / box scan. HEIC and TIFF show in Safari and the app, not in Chrome on the desktop (the viewer says so). Disguise tints still apply to pictures.
- Checked: `node --check`, `php -l`, inline scripts on the changed pages; headless Chromium on the viewer at phone and desktop size (fit, pinch to 3x, pan, double tap in/out, tap hides bars, swipe next with an async link, short drag snaps back, rotate refits, wrap, HEIC note, + button, swipe down closes, peek showIn, thumbnail); the player hook against both copies (videos still play, pictures open on the right picture among the list's pictures, history and list position follow); the upload name rule and the Stash-queue SQL in PHP 8.3 + SQLite. Swift not compiled here.

### picker 15.111 / native 15.132 — test: history toggle clear of pills
<!-- 2026-10-06T20:05Z -->
- **Reported (testing 15.110 / 15.131):** the floating pills sit over the new Both / Videos / States toggle - with a few filters armed they wrap to a second row and cover it completely. And no states showed woven in.
- **Woven - working, nothing new played yet:** a play only notes its state from 15.110 on, and the first screenshot's plays were all from before it; the next one (gdp · soft) wove in as it should. Checked too that the server keeps each play's id (play_history_apply only moves a known hid's time on), so the weave lasts through syncs - except a play folded into another device's row for the same video, which takes that row's id and so has no state.
- **Earlier plays (history.js):** 15.109 / 15.130 saved states without noting their plays, but each state's time is its last play's to within a few ms - once per device, that play (the closest within ⚙️ 250 ms) gets its state back, so each of those states weaves in once. Flag: `scray_history_state_backfill_v1`.
- **Clear of the pills (history.js, identical in both apps):** `#floatingTagPillsBar` is fixed across the top of the screen, over the panel. While the panel is open, its top is now padded down to just below the bar (⚙️ `HISTORY_PILLS_GAP_PX` 6), so the toggle and the rows start where the pills end. A ResizeObserver on the bar (and resize / rotation) keeps it following as the pills wrap or change; no bar, no padding; closed, the padding goes.
- Checked: `node --check`; jsdom on both copies - the backfill (each state to its own play, not a later one 2 s off; flag set), the padding at open, following the bar to a second row, gone on close, none with the bar hidden; the 15.110 weave test again. jsdom has no layout, so the bar's size was stubbed - the phone is the test of where it lands.

### picker 15.110 / native 15.131 — test: states woven into history, view toggle
<!-- 2026-10-06T19:30Z -->
- **Asked (after testing 15.109 / 15.130):** weave the states in among the videos in the order they happened; a toggle at the top of the history panel for videos only, states only or both; and the floating pills were covering the panel's S.ALL and ... buttons - remove them and make ... the toggle.
- **Woven (history.js, identical in both apps):** each play made from a state now notes which one (`historyStateHids`, entry id -> state id, localStorage `scray_history_state_hids_v1`, pruned to the entries still in history and emptied by CLR ALL). In **Both**, a state's row sits above the run of plays made from it, newest first - so the same state shows again wherever you went back to it, and a play from the basket, history or another player breaks the run. Its row there has no count or time (the plays under it say when). The same video played twice in a row from a different state moves to that state.
- **Toggle:** **Both · Videos · States** where ... was - the right half of the bar, clear of the pills. Videos is the plays as before; States is each state once, newest first, with plays ▶ and how long ago (and a line saying how to make one when there are none). Remembered on the device (`scray_history_view_v1`), Both to start. Built by history.js into `.history-tools`, so the bookmarks page (and Picker's basket checkout) get it too.
- **Removed:** S.ALL and ... - and so the panel's CLR (selection), REM, CSV, TAG, CLR ALL and CLR STATES menu - from index, bookmarks and basket checkout. × on a state still forgets it (everywhere it shows); the functions behind the old menu are still there, just not on a button.
- Checked: `node --check`; jsdom on both copies - a run of plays from one state, a basket play, a search state, back to the first state and a play from history weave in that order with the right rows; Videos and States views (each once, with counts); the toggle's mark and its stored choice; applying from States (filters swapped, panel shut, toast) and the green edge moving when reopened; × removing a state's woven rows but not its plays; the same video replayed from another state moving under it; the empty States line; CLR ALL emptying the play map.

### picker 15.109 / native 15.130 — test: history filter states
<!-- 2026-10-06T19:06Z -->
- **Asked:** remember search / filter combinations as states in the history panel, to tap and put back - but only once a video has been played from them; picking filters alone shouldn't save anything.
- **How it works (history.js, identical in both apps):** a state is the include picks of every class (tags, studios, performers, Stash tags, notes), studio groups, note keywords, the ALL / ANY switches, and the search term. `addToHistory` now gets the play's list context (player.js passes it) and commits what's armed only for ⚙️ `HISTORY_STATE_CONTEXTS` - `main` (the list, X / > / <) and `random` - so plays from history, the basket or anywhere else save nothing. With nothing armed there's no state; file types alone don't count (mp4 on open is a setting, not a filter you play from).
- **In the panel:** a **States** block above the plays, newest first, each as its coloured pills (search as 🔍 term) with plays ▶ and how long ago. Playing from the same state again moves it to the top and counts the play (search compared without case). The one matching what's armed now has a green edge. Tap one to put its picks and search back in place of the current ones - the tag dropdowns are set to match so a later pick doesn't bring the old tags back; excludes, file types, score, orientation and the Stash / BM toggles are left as they are. The panel shuts and a ✅ State applied shows. × forgets one; ... > **CLR STATES** forgets them all.
- ⚙️ `HISTORY_STATES_MAX` 20 kept, ⚙️ `HISTORY_STATES_SHOWN` 4 shown before +n more.
- Kept on this device only (localStorage `scray_history_states_v1`) - the shared play list on the server has no room for them, so Picker and Native each have their own.
- Checked: `node --check`; jsdom on both copies - arming filters commits nothing, plays from history / basket / no context commit nothing, a play from main or random commits, the same state again doesn't duplicate (plays counted, search case ignored), file type alone isn't a state, the panel block and its active mark (moving after a state is applied with the panel shut), tapping one (picks replaced, search cleared, file types left, dropdowns synced, panel shut, toast), ×, the 20 cap and +n more.

### picker 15.108 / native 15.129 — test: Hetzner streams never wait forever
<!-- 2026-10-05T16:30Z -->
- **Reported:** a few Hetzner videos in Native this morning wouldn't load or got stuck, where they usually start almost at once; the same files downloaded and played fine. Couldn't be repeated later.
- **What could do it (scray-twoway.js, identical in both apps):** none of its requests had a time limit. (1) The file's index is read before the player starts, and playVideoInline awaits that - one request that never answered meant a video that never started. (2) A piece fetch that hung was never cut off, so it never failed, never retried, and held one of the two fetch slots. (3) A piece given up on after four tries was only tried again when the video next moved - which it can't if that's the piece under the playhead. The downloader retries until it's done, which fits the download working. A slow moment on the box (it caps simultaneous connections - a conversion, a migration or another device at the same time) is a likely trigger; not confirmed.
- **Now:**
  - ⚙️ `INDEX_TIMEOUT` 10 s per index read, tried once more - with a fresh signed link if the old one had run out (403 / 410).
  - ⚙️ `PREPARE_LIMIT` 12 s for the whole set-up; past it the video plays the plain way instead of waiting.
  - ⚙️ `FRAG_TIMEOUT` 15 s per piece, body included; a time-out is a failure like any other and is retried. From the second failure of a piece, a fresh link first. A piece given up on is tried again ⚙️ `PASS_AGAIN_MS` (2 s) later regardless.
  - **Stall watchdog** on every Hetzner play, either path: playing (not paused or ended) and not moved for ⚙️ `STALL_MS` (8 s) - from the start, so a first frame that never comes counts. Two-way: first a fresh link and the playhead's piece again (in-flight fetches dropped), then the plain path at the same spot. Plain: once, a fresh link at the same spot; after that a toast says to ⬇ Download it. Seeking and pausing reset the clock; moving again resets the stages.
  - Every step is logged with [twoway] (time-outs, fresh links, the watchdog's stages, "moving again"), so a bug report filed at the time shows which it was. The buffer i box counts time-outs beside retries.
- Checked: `node --check`; jsdom - the watchdog on a plain play stuck from the start (fresh link and reload at the spot, then the give-up toast), a paused video and a moving one never counted; `withTimeout` on a hung request (a retryable time-out, not an AbortError), on a seek's cancel (an AbortError, left alone) and on a quick answer. The two-way path's MediaSource can't run in jsdom - the phone is the test.

### picker 15.107 / native 15.128 / browse 15.179 — stable: FLS search tweaks, co-performer filter
<!-- 2026-10-05T15:55Z -->
- **Asked:** in FLS, the 🔍 closer to COL with a see-through background, the BM circles a little lower so they're clear of it, and after searching from 🔍, Enter takes you back to FLS. And on performer profiles, a filter for who they've worked with.
- **FLS 🔍 (disguise.js):** 2 px from COL (was 12) and transparent, with a dark glow on the glass so it reads on any picture.
- **BM circles (player.js):** `scrayPlaceBmCluster` seats the cluster ⚙️ `SCRAY_BM_CLUSTER_DROP_PX` (14) below COL's line instead of level with it.
- **Back to FLS (ui.js):** when 🔍 slid the player up, Enter in the search (the pill, the main box or the panel's) runs the search and, ⚙️ `SCRAY_FLS_SEARCH_BACK_MS` (300 ms) later - after the filter's typing pause - puts FLS back. Only for a search 🔍 started: leaving the box any other way ends it, so a later search on the page doesn't throw you back into FLS. Listens in the capture phase, as the pill stops its keydown from bubbling.
- **Co-performer filter:** a performer's view in the apps' navigator (scray-stash-nav.js) has a second dropdown under Studio - **With: All co-performers** - listing who they've worked with, most scenes together first, with each one's gender. Picking several shows the scenes with all of them in (and the performer); it combines with Studio, In library and Load more. data-explorer's profiles (scray-stash-profiles.js) have the same as a **With** list under Studios.
  - Server (api.php `stash_nav` op `performer`): `with_ids` - the scene query becomes INCLUDES_ALL of the performer and them (the in-library list checks the same by id); `costars: 1` on the first page returns `costars` [{id, name, gender_short, count}] from their newest 300 scenes (one request, three aliased pages of 100, cast only) and `costars_from`. The list says so when they have more scenes than that; the casts of the scenes loaded fill in either way.
- Checked: `node --check` on every file, `php -l`; jsdom - the navigator on a performer (the first request asks for costars, the With list in order with counts and genders, a pick re-asks with `with_ids` and the label and count follow); the FLS return (Enter after 🔍 → peek then back; leaving the box first, then a later Enter, stays on the page).

### picker 15.106 / native 15.127 / browse 15.178 — test: never folder, cast filter, FLS search
<!-- 2026-10-05T15:08Z -->
- **Asked:** (1) in Stash hunt, Never for a video's whole folder as well as the video; (2) a cast shape filter (1F 1M etc.) wherever there's a list of Stash results; (3) in FLS, a 🔍 next to COL that slides the video up (as swiping up does) and opens search, in one tap.
- **Never for a folder (scray-stash-hunt.js, both apps; api.php):** 🚫 Never (the bar's and the swipe option's) now asks: 🚫 Just this file, or 📁 The whole folder · n unmatched files - the file's folder and every folder inside it. A file at the top level has no folder, so it goes straight to Never as before. The folder's files leave the pool (and the bulk check's + Next) at once; the scope sheet's 🚫 Hidden tab lists hidden folders first, each with Put back. Server: its own app_state row, `stash_hunt_never_folders` ([{folder, at}], folder as the hunt shows it, no leading *); `stash_hunt_get` returns `folders`, `stash_hunt_never` takes `add_folders` / `remove_folders`. An empty folder is refused, so it can never hide the whole library. An older api.php is detected (no `folders` in its answer) and the app says it needs updating instead of pretending.
- **Cast filter:** a third result filter, **Cast**, beside Studio and Performer - from the scenes' `gender_mix` ("1F 1M", "2F"; a scene with no cast listed is "No cast"), any of the shapes picked. In: the apps' Stash search (scray-stash-nav.js), the hunt's bulk check (scray-stash-hunt.js, counted per file, like the others), and data-explorer's search and bulk check (scray-stash-search.js). Combines with Studio and Performer; the "Nothing in these results…" line names it.
  - Not added: bulk-stash.html, migrate.html and stash-review.html show cast shape on their cards but have no result filters at all.
- **FLS 🔍 (disguise.js, ui.js, both apps):** the dock's own search button stays beside COL in FLS (everything else in the dock is still hidden there). Its tap in FLS calls `scraySetFlsPeek(true)` - the up-swipe - then carries on as the button does while peeking: the search pill, or the main search box, focused in the same tap so the keyboard comes up. It fades and goes blind with COL. MPFS and the page are unchanged.
- Checked: `node --check` on every JS file, `php -l`; jsdom on the hunt - folder Never from the bar (the ask, the count, the API call, the next card from outside the folder), the Hidden tab and Put back, a stored rule keeping a parent folder's files out; the cast filter's counts and passes (any of, with No cast, combined with a studio) in the apps' search and the bulk check.
- Watch for: whether 🔍 sits clear of the BM circles in FLS (they're level with COL); the FLS tap and keyboard on the phone, which jsdom can't show.

### native 15.126 — stable: Remote app recognised after SideStore
<!-- 2026-10-05T14:58Z -->
- **Reported:** no Remote app row (Reload now) in Settings, in the Remote app.
- **Cause:** SideStore re-signs with a free Apple ID and adds the team ID to the end of the bundle identifier (`com.mac.scraynative.remote.<TEAMID>`). ScrayNativeView.swift decided the variant with `hasSuffix(".remote")` / `hasSuffix(".dev")`, so the Remote app reported `prd`: no Settings row, `pipa` in the version line, and 15.125's separate database not used - so it still shared `scray_picker` with Picker in its browser, and 15.125's Picker recovery would have had the two wiping each other's library.
- **Web (index.html, no build needed):** first thing in the head, before any script reads it, `SCRAY_NATIVE.variant` becomes `remote` whenever `remoteWebURL` is set - only the Remote build carries a staging address. The Settings row, the `ripa` version line and the `scray_native` database follow.
- **Swift (ScrayNativeView.swift, next build):** the variant is found by the identifier's parts (`dev` / `remote` anywhere) or a staging address, so it's right at the source too. The Dev app had the same miss and will read `dipa` again.
- Checked: the head snippet and db.js's name against prd-with-staging-address (→ remote, `scray_native`), plain prd and dev (unchanged).

### picker 15.105 / native 15.125 — stable: separate database for the Remote app
<!-- 2026-10-05T14:30Z -->
- **Reported:** history not syncing in Picker - Picker opened in the Remote app's in-app browser. Its bug report: `[history] ready - 2 in the shared list, 0 playable here`, 0 videos in view, and every library read (history, basket sync, local play, sync pull) failing with `VersionError: ... lower version than the existing version`. History itself was syncing; Picker had no library to show it against.
- **Cause:** the Remote app (native 15.122) loads Native's web layer from the web-staging folder on macnguyen.com - the same site as Picker - and its in-app browser shares that site's storage. Both apps call their IndexedDB `scray_picker`. Native's is v11, so it upgraded Picker's v9 database there to its own layout (v11's upgrade wipes it), and Picker's v9 open then fails every time. Only Picker inside the Remote app is affected; Safari, desktop and BBW iPlayer's browser are on other storage.
- **Native (db.js):** in the Remote app only (`SCRAY_NATIVE.variant === 'remote'`) the database is `scray_native`. BBW iPlayer and Dev keep `scray_picker`, so nothing changes for them. The Remote app starts with an empty database once - its library comes back from the server and a phone folder Refresh.
- **Picker (db.js):** a `VersionError` on open means the database is another app's newer one; it is deleted and opened afresh at v9, and the sync pulls the library back from the server (the database is a cache). Waits if another page still holds it.
- Still shared between the two in that browser: small localStorage settings (device ID, the basket's local copy, history's slim list) - each app's basket and history still come from its own server rows, so they stay right.
- Ruled out: serving web-staging from its own subdomain or `www.` - it would separate everything but needs hosting and secret changes and a Remote rebuild, for little gain over this.
- Checked: `node --check`; with fake-indexeddb in jsdom - Native (no variant) makes `scray_picker` v11, Picker then recovers to its own v9 with its stores, Native as Remote opens `scray_native`, and Picker's next open doesn't reset again.

### native 15.124 — test: no swipe-back on Picker pages
<!-- 2026-10-05T14:12Z -->
- **Asked:** in Picker inside Native's in-app browser, a swipe in from the left edge should open the history panel, as it does in Safari - instead the browser took it as swipe-back and went to the last page.
- **Change (ScrayBrowser.swift):** swipe-back (`allowsBackForwardNavigationGestures`) is switched off while the tab is on one of Picker's pages - the home address's host and folder (`isPickerPage`) - and back on for every other site. Set whenever the tab's address changes and when a tab is brought to the front. The toolbar's back button still goes back.
- Swift, so it needs an IPA build (Remote and BBW iPlayer); the web layer is unchanged apart from VERSION.
- Not compiled here - the next build is the compile check.

### picker 15.104 / native 15.123 / browse 15.177 — stable: universal history, last 100
<!-- 2026-10-05T13:48Z -->
- **Reported:** history isn't saving. Native's bug report (15.120, BBW iPlayer) shows `Saving history failed: QuotaExceededError` from `flushHistorySave`: localStorage was full, so the write of the whole list failed every time and history silently stopped moving.
- **Why it filled up:** history was up to 500 whole video records (tags, bookmarks, URLs and all), rewritten on every play, alongside the stash, name-map and hunt caches. The stash names cache's v1 copy (`scray_stash_names_v1`) was also still there, unread since picker 15.57 / native 15.68.
- **Asked:** history was per device anyway - make it one history shared by every player, the last 100 videos.
- **Server (browse, api.php):** new `play_history` table, one row per play (`hid` the device's entry id, `video_key`, `played_at` ms, device, app), newest 100 kept (⚙️ `SCRAY_PLAY_HISTORY_MAX`). `play_history_get` returns the list; `play_history_apply` takes a batch of ops in order - `add`, `remove` (REM), `clear` (CLR ALL, everything up to that moment, so a play elsewhere since survives) - and answers with the list. Rows, not one app_state list like the basket, so two players playing at once both land. A resent `add` is harmless (same hid only moves its time on); a play of the video just before it in time is folded into that row, so two devices don't make a pair. Neither action is privileged - Native has only the device key. Renames (`scrayRekeyRows`) and merges carry play history to the new key.
- **Apps (history.js, Picker and Native):** the list on the device is now slim - `[{ hid, key, at }]`, a few KB - plus an outbox of changes not yet sent, kept across restarts and sent on the next change, on coming back online or to the foreground. A play shows at once and is sent ~1.5 s later. The list is pulled on start, on coming back to the foreground (throttled 5 s) and when the panel opens. `historyVideos` - what the panel, H< and the player walk - is built from the entries this library can play, as copies of its own records; a play of a file this library doesn't have stays in the shared list and the panel's total line says `· n more on other players`. REM and CLR ALL now apply to every player (CLR ALL's confirm says so).
  - First start with this version: the device's old `scray_history` (its newest 100) is sent up and the old key removed - so every device's past history is merged into the shared one, and the space is freed.
  - Native: `removeFromHistoryByVideoId` (a phone file deleted) only drops the row on this device - the plays stay for the players that still have the file. A library change (`scraySyncLibrary`) re-reads the library so plays from elsewhere show once the file arrives.
  - scray-config.js (both): the unused `scray_stash_names_v1` cache is removed on start.
- Checked: `php -l`; the two actions run against SQLite in a harness (two devices interleaved, the fold, a resent batch, remove, clear, the 100 cap, a clock from the future); `node --check`; jsdom with both apps' history.js and a fake server - migration of an old list, a second device seeing what it can play (and the count of the rest), same-video-again, a play offline kept in the outbox and sent on `online`, REM reaching the other device, CLR ALL, 130 plays capped at 100 (local copy ~7 KB).
- Watch for: plays are timed by each device's clock. Picker plays from OneDrive files the phone doesn't have won't show on Native (and the other way round for phone-only files) - they're counted in the total line instead.

### native 15.122 — stable: Scray Picker Remote app
<!-- 2026-10-05T13:20Z -->
- **Asked:** a way to test Native's web layer on the phone without the computer. A toggle in BBW iPlayer was ruled out (Mac always needs it as is), and so was a staging mode in the Dev app (it can't start without Metro). Going with a separate app swapped with Dev in SideStore by deactivating one and activating the other, since a free Apple ID allows 3 apps (SideStore, BBW iPlayer, and Dev or Remote).
- **Scray Picker (Remote)** (`com.mac.scraynative.remote`, Dev's icon): built like BBW iPlayer (release config, no Metro), but loads `index.html` from the web-staging folder that deploy-web-staging.yml (15.121) fills on every push to staging. Web changes need only that deploy and a reload; Swift, shell and config changes still need a build.
- **app.config.js:** `APP_VARIANT=remote` - name, bundle ID, and Info.plist `ScrayRemoteWebURL` from `SCRAY_REMOTE_WEB_URL`. **build-ios-remote.yml (new):** the release workflow with that variant, `SCRAY_REMOTE_WEB_URL` from the `WEB_STAGING_URL` secret, and its own SideStore entry (`ripa`, `icon-rmt.png`).
- **ScrayNativeView.swift:** `loadSource` takes over from the module's `source` prop. A bare file name loads from `ScrayRemoteWebURL` when set (only the Remote app), else the bundled copy as before. A failed staging load (no connection, error page, empty folder) falls back to the bundled copy. `SCRAY_NATIVE.variant` is now `remote` for that app, and carries `remoteWebURL`.
- **Web (Native only):** version line reads `ripa bN web ...`, or `ripa bN bundled web ...` when it fell back. Settings has a Remote app row in that app only, with Reload now (which retries staging when on the fallback copy). Picker has no equivalent and doesn't need one.
- Checked: app.config.js for all three variants (name, bundle ID, Info.plist); jsdom on settings.js (row only in the Remote app, staging and fallback wording) and on the version label for dev/prd/remote. The Swift wasn't compiled here; the first Remote build is the compile check.
- Watch for: the Remote app's web data (basket, history, settings) is separate from the other apps', as it's a different app with a different page origin.

### native 15.121 — stable: staging web deploy workflow
<!-- 2026-10-05T12:30Z -->
- **Asked:** be able to test Native's web layer from the phone without the computer (Metro + `npx serve`) or a 15-minute IPA build. Plan in the "Scray Remote Workflow Playbook" doc, phase 2.
- **Change (.github/workflows/deploy-web-staging.yml, new):** on any push to `staging` touching `assets/web/**` (or run by hand), copies `assets/web` to the hidden web-staging folder on macnguyen.com (`WEB_STAGING_DIR` secret), over the same SSH login as the SideStore publish. Writes `scray-key.js` and `version.js` the way the IPA builds do, so the key stays out of the public repo, plus an `.htaccess` with no folder listing and no-cache on html/js/css/json so a reload always gets the latest. Unpacks next to the live folder and swaps it in, so a half-uploaded set is never served.
- Not yet used by any app: the Remote app variant (phase 3) is what will load it. Until then, open `<WEB_STAGING_URL>/index.html` in Safari to check a deploy landed (no native features there).
- Watch for: the folder name is the only thing protecting the device key served there; if it leaks, rename the folder, update the secrets and rotate `SCRAY_API_KEY`.

### picker 15.102 / native 15.120 / browse 15.176 — test: studio and performer filter in the bulk check
<!-- 2026-10-04T19:40Z -->
- **Asked:** in Stash hunt's bulk check (data-explorer, Native and Picker), a filter for studio and performer, to weed out the mismatches.
- **What it does:** a row of two buttons, Only All studios (n) ▾ / All performers (n) ▾, under Tick all at. Each opens a searchable list of the studios / performers in every file's results, with how many files have them (performers by aka too). Picking works as the single search's filter does (picker 15.26 / native 15.35): any of the studios, all of the performers together. It applies to every file at once: each row then shows its scene - by Best match, StashDB #1 or Closest length, as chosen - from the scenes that pass only. A near miss from another studio or cast drops out, and the row moves to its right scene if it has one. A row left with nothing reads Nothing from <studio> with <performer> in its N results and sorts with the empty ones. ✕ on a button, or Clear in its list, drops it.
  - A tick belongs to the scene shown, so a row whose scene changes is unticked; Tick 90+ counts what the filter leaves.
  - The line under a scene adds · k pass the filter while one is on.
  - Kept for the sheet: Search all again and + Next keep it. Not changeable while matching or while the rename question is up.
- **Changes:** scray-stash-hunt.js (identical in Picker and Native) - `bulkRf*`, `passOnly`, `recardBulk` (Best match / StashDB #1 / Closest length now go through it too), the `filt` row state, the filter row and its list. scray-stash-search.js (data-explorer) - the same on its bulk check, in the console's look (the single search's filter list).
- Checked: `node --check` on all three; jsdom - three files, filter by studio (one row moves to its right scene and its tick drops, one empties, one stays), then a performer as well (all together), the list's search box, ✕ / Clear / Done, Search all again keeping the filter; the apps' sheet run the same way through `openBulk`.

### picker 15.101 / native 15.119 — test: offer to save the basket before loading a list
<!-- 2026-10-04T11:58Z -->
- **Asked:** when loading a list, offer to save the basket first so it isn't lost - in both.
- **Change (scray-basket-sync.js, both):** Load in the Load list modal first calls `scrayOfferSaveBeforeLoad()`. If the basket has anything in it, a small modal asks: 💾 Save basket first (opens the usual Save list modal, then loads), Load without saving, or Cancel. Cancelling the save modal, Cancel, Escape or a tap outside stops the load and the basket is left as it was. An empty basket loads straight away. Native counts items only on other devices too, the same as its Save list does.
- Checked: `node --check`; a stubbed run of each path (empty, load without saving, cancel, save cancelled, saved).

### native 15.118 — test: Load list and Save list in the basket
<!-- 2026-10-04T12:55Z -->
- **Asked:** the basket's list buttons only worked in Picker - port them to Native.
- **Change (index.html, basket.js, basket-index.js):** 📂 Load list / 💾 Save list in the basket toolbar, as in Picker (picker 15.2), and in the desktop column's copy of it.
- **Change (scray-basket-sync.js):** `savePlaylist` / `listPlaylists` / `deletePlaylist` / `loadPlaylist` and the save / load modals, ported from Picker's copy. Same server `playlists` table, so a list saved in Native loads in Picker and data-explorer and the other way round.
  - Save stores the whole basket, items only on other devices included (the modal says how many).
  - Load replaces the basket: what this library has shows; the rest of the list is kept as items only on other devices, in the list's order, and goes out in the sync - the old basket's other-device items are dropped, not merged back in. The done pop-up says how many are only on other devices.
- If Load or Save fails with a 403, the device key isn't allowed the playlists_* actions on the server.
- Checked: `node --check`; a stubbed run of the sync file - load a list over a basket with another device's item, push sends exactly the list.

### picker 15.100 / native 15.117 — test: rename modal sits on the keyboard
<!-- 2026-10-04T12:05Z -->
- **Asked:** with the keyboard up the rename modal left a big gap above the keys - close it, the way the bookmarks modal was anchored.
- **Change (file-operations.js, both):** 15.112's keyboard fit pinned the panel to the top and only capped its height, so a panel shorter than the strip left the rest empty. It now anchors to the bottom of the visible strip (`align-items: flex-end`, the keyboard's height plus a 6px gap as bottom padding), so the Rename / Cancel row sits just above the keys and a short panel rises off the top instead. The height cap and the sticky button row stay.
- Checked: `node --check` only.

### picker 15.99 / native 15.116 — test: no count after Save in the bookmark modal
<!-- 2026-10-04T12:02Z -->
- **Asked:** still cut off at 0.8rem - drop the "(n)" after Save altogether.
- **Change (file-operations.js, both):** the Save button reads Save; the number of bookmarks marked for deletion is its tooltip instead. The row stays at 15.98's 0.8rem.
- Checked: `node --check` only.

### picker 15.98 / native 15.115 — test: smaller type on the bookmark modal's button row
<!-- 2026-10-04T11:58Z -->
- **Asked:** the bookmark modal's Save button clipped its count - "Save (2" - in FLS; reduce the font.
- **Change (file-operations.js, both):** the five-button row (Save, Add note, Clear, Delete, Close) is 0.8rem (was the modal buttons' 0.95rem on a phone), with overflow hidden and an ellipsis as the backstop. ⚙️ `ROW_BTN` in showPlayerBookmarkModal.
- Checked: `node --check` only.

### picker 15.97 / native 15.114 — test: stash hunt marks a studio's mapped name too
<!-- 2026-10-04T11:55Z -->
- **Asked:** in the bulk stash hunt, when a studio's mapped name is what the filename carries (Massage Girls 18 ↔ mg18), mark that as a match as well.
- **Change (scray-stash-nav.js, identical in both):** `studioSpellings(name)` reads manage-data's studio map (`scrayNameMap`) both ways - the mapped name for a raw one, the raw for a mapped one. The highlighter uses them: `hlKinds` / `hlSceneTerms` carry the other spellings as studio terms, and `hlHtml` marks a run of words that spells one of them (compact - letters and digits, folded - so "mg18", "MG-18" and "mg 18" are one) pink, even where the words are too short for the ordinary rules ("mg", "18"). On a card, the studio line is marked whole when the file carries one of its other spellings (`hlStudioAltHit`, in `scrayStashNav.hl` for the hunt). Both directions: an mg18 file against a Massage Girls 18 card, and a Massage_Girls_18 file against an mg18 card.
- **Change (scray-stash-hunt.js, identical in both):** the bulk check's studio line does the same.
- Checked: `node --check`; a stub name map - mg18_JaneRoe_oily against Massage Girls 18 marks mg·18 pink and Jane Roe green on the file line, MG-18 too, the card's studio marked whole; the reverse spelling likewise. Data-explorer's search doesn't have the name map on the page, so it's unchanged.

### picker 15.96 / native 15.113 — test: upright rename in FLS, auto adjust on quick circles, play confirms
<!-- 2026-10-04T11:45Z -->
- **Asked:** the rename modal in FLS should be upright (portrait, as in the other modes) - more ergonomic; the kiss / ts / mish quick circles should go straight into Adjust like the BM modal's save; and in that Adjust, double-tapping to unpause should save the bookmark (no Adjust tap needed) - only ✕ cancels it, which cancels the bookmark.
- **Upright rename (style.css native, file-operations.js both):** the rename modal carries `.scray-upright`; in FLS native's rule that rotates `.basket-json-modal-content` by 90° is undone for it (transform none, 400px wide, 90vh tall, the overlay's 20px padding back), so it sits the way the phone is held, with the portrait keyboard - and 15.112's keyboard fit works in the same frame. Picker never rotated this modal in FLS, so only the class is added there.
- **Quick circles (player.js, both):** `scrayQuickBookmark` calls `scrayAdjustBookmark(bm, { auto: true })` after the save, and its toast keeps Undo only.
- **Play confirms (player.js, both):** in the edit view a save opened by itself (`rail.dataset.autoAdjust`, set through `scrayEditBookmarkOnRail(time, note, { auto })`), pressing play - the button or the middle-third double tap - runs `scrayRailConfirmAtPlayhead()`: the bookmark is moved to the playhead if you scrubbed (the same save as Adjust → time, with Undo), kept where it was if you didn't, and the rail goes either way. ✕ on that rail deletes the bookmark (`deleteBm`, with Undo) instead of just leaving the edit; its title says so. The hand-opened edit view (the pencil) is unchanged: ✕ still only stops editing. The note on screen now reads "Saved at m:ss · scrub, then play to move it · ✕ cancels it".
- Checked: `node --check` on both copies of player.js and file-operations.js. Not run on the phone.

### picker 15.95 / native 15.112 — test: rename above keyboard, BM circles double tap, auto adjust
<!-- 2026-10-04T11:30Z -->
- **Asked:** (1) the rename modal's Rename button sits behind the on-screen keyboard - fix it; (2) the bookmark circles' area was meant to stop interfering with double-tap seek, but double tap to seek seems to have gone with it - the seek must work there, only the BM / quick-note taps should keep out of the way; (3) after a BM note is saved from the modal, go straight into Adjust - playing on keeps the saved time, scrubbing and confirming moves it.
- **Rename above the keyboard (file-operations.js, both):** the modal watches `visualViewport`; with the keyboard up it pins itself to the top, pads its bottom by the covered strip and caps the panel to the space above the keys (its own scroll takes over), and the Rename / Cancel row is `position: sticky` at the panel's foot - so Rename is on screen whatever is scrolled. The bookmarks modal's approach, cut down.
- **Bookmark circles and the double tap (player.js, both):** `setupBmTapButton` for BM (row and FLS), and the three quick-note circles. A tap on one now waits ⚙️ `BM_TAP_WAIT_MS` (340 ms) before acting, and its touchend bubbles to the wrapper's `handleDoubleTap` - so a second tap inside the window, on the circle or on the picture (native 15.92's guard makes the circles see-through after a picture tap), is a double tap: it seeks, and the circle stands down (`window.scrayLastDoubleTapAt`, set when handleDoubleTap handles a double). One tap still opens the bookmarks / saves the quick note, a third of a second later. The touchstart is still swallowed, so a drag from a circle doesn't scrub. Native 15.93's no-wake area stays as it was.
- **Auto Adjust (file-operations.js, player.js, both):** after the BM modal saves a bookmark to the video on screen, `scrayAdjustBookmark(bm, { auto: true })` runs: pause, the bookmark's edit view on the rail, and a note "Saved at m:ss · scrub and Adjust to move it, or play on to keep it". Pressing play while the rail is still up leaves the edit (`scrayLeaveBookmarkEdit`) - the bookmark stays where it was saved; scrub then "Adjust → time" moves it as before. The save toast keeps Undo but no longer carries Adjust (it opens by itself). Quick-circle saves (kiss / ts / mish) are unchanged - still Adjust on the toast.
- Checked: `node --check` on player.js and file-operations.js in both apps. Not run on the phone - the keyboard fit and the tap timing want trying.

### browse 15.168 / picker 15.94 / native 15.111 — test: text and pictures to reports
<!-- 2026-10-04T11:05Z -->
- **Asked:** beside Jira Report in the floating menu, a Text/pics to reports button - a modal like Jira's with a text field and paste / attach for pictures, any number of them - sent as a report to report.php under the name custom (not picker / native); and in report.php a way to save a report with text and pictures too, to open from the phone - so pictures and text can go both ways.
- **Change (api.php, browse):** `save_custom_report` - body `{ text, shots: [dataURL…], from }`. Stores `<id>.txt` (a short header then the text) with the app name `custom`, and the pictures beside it numbered `<id>-1.jpg`, `<id>-2.png` … (PNG / JPEG / WebP by their bytes, 6 MB each, 12 at most). Same folder outside the webroot, same keep-the-newest-40 as `save_report`, which now prunes numbered pictures too (`scrayReportUnlinkPics`). Answers with the report.php link.
- **Change (report.php, browse):** knows about several pictures per report - `scrayReportShots()` lists the one screenshot a diagnostics report has and a custom report's numbered ones, `?shot=<id>&n=<k>` serves each, the page shows them all as a gallery, Delete / Delete all take them all. A ✎ New note fold at the top: a text box (paste a picture into it to attach it), Attach pictures… (several), Save as a report - a plain multipart POST to report.php itself (gated like the rest, no API key), stored exactly as the apps' custom reports are and opened straight after. Ctrl+Enter saves.
- **Change (scray-bugreport.js, picker and native):** `scrayReportNote()` opens Text & pictures to reports: a text box, Paste (the Jira modal's paste wiring, adding rather than replacing), Attach photos (several at once), thumbnails with ✕, Send to reports → `save_custom_report`; the status shows the report.php link (copied to the clipboard too) and the modal closes after a moment. Pictures are shrunk as the Jira modal's screenshot is.
- **Change (disguise.js, picker and native):** the Text/pics to reports button under Jira Report in the floating menu (same shape; hidden when collapsed).
- Checked: `php -l` on api.php and report.php; report.php's helpers run against a scratch folder (numbered pictures in order, the old single screenshot still found, formats detected, custom listed); `node --check` on both copies of scray-bugreport.js and disguise.js; jsdom (both copies) - paste adds, ✕ removes, attach of two images and one text file adds two and says so, Send carries all three pictures and shows the link.

### picker 15.93 / native 15.110 — test: unmatch for details entered by hand
<!-- 2026-10-04T10:14Z -->
- **Asked:** no Unmatch option for manually edited videos in Stash hunt - add one, to start again.
- **Why it was missing:** the Stash panel only offered ✕ Unmatch for a StashDB match; details entered by hand just said Entered by hand, and the only way out was Remove these details at the foot of the ✏️ Edit details form.
- **Change (file-operations.js, picker and native):** the panel shows ✕ Unmatch beside Entered by hand too - two taps, as for a StashDB match. It removes the hand-entered details and the file is back to unmatched (the not-found panel, ready to match again). In a hunt the file goes back in the pool, and a past match in Recent files shows as Unmatched, as with a StashDB unmatch.
- **Change (scray-stash-edit.js, identical in both):** `scrayStashEdit.unmatchManual(videoKey)` - the form's Remove these details (`stash_edit_manual_delete`, already in api.php), with the names and S-button state refreshed; refuses a StashDB match.
- Checked: `node --check`; jsdom - unmatchManual sends one key to stash_edit_manual_delete, refreshes names and state, and throws on a refusal (both copies).

### picker 15.92 / native 15.109 — test: edit name option, double-tap cursor
<!-- 2026-10-04T10:08Z -->
- **Asked:** Rename in the hunt only went straight to the suggested name (tap again) - add a manual rename too, with the existing rename modal; and in the search box (tap selects a word, which works) a double tap should put the cursor in.
- **Change (file-operations.js, picker and native):** in a Stash hunt the Matched chip has ✎ Edit name beside ✎ Rename too? when there's a suggested name - the rename modal on top (Use suggested is in there to start from), and the hunt's list follows if the name changes.
- **Change (scray-stash-hunt.js, identical in both):** a past match's bar has ✍️ Edit name beside ✎ Rename when there's a suggestion (✎ Rename already opens the modal when there isn't); it disarms a pending Rename, and the bar and Recent files follow the new name.
- **Change (scray-stash-nav.js, identical in both):** `wordTap` - a second tap within 400 ms and 30 px of the first puts the cursor in the gap between letters nearest the finger, instead of the browser's own double-tap select (held again after iOS's). A single tap still selects the word; ⚙️ `WT_DOUBLE_MS` / `WT_DOUBLE_PX`.
- Checked: `node --check`; jsdom run (both copies, 54 checks) - Edit name opens the modal on top and a hand rename carries to the list and bar; tap selects Challenge, a quick second tap leaves the cursor at 14 and keeps it after a native select, a slow tap selects the word again.

### picker 15.91 / native 15.108 — test: stash hunt thumbs, delete, past match options, word tap
<!-- 2026-10-04T09:58Z -->
- **Asked:** a tiny thumbnail on the bulk check's result cards; a delete option in Stash hunt for a video that just wants deleting, not matching; looking back at previous matches should have all the usual options (rename, delete, etc.); in the search box a tap on a term should select the term, a tap between terms place the cursor.
- **Change (scray-stash-hunt.js, identical in both):**
  - Bulk rows show a tiny cover of the scene they show (`thumbHtml`), blurred as the navigator's covers are: tap one 3 times to see it, once more to blur it; 👁 in the status row unblurs every cover (🙈 blurs them again, `S.bulkReveal` for the rest of the hunt). Taps on a cover don't tick the row.
  - 🗑 beside the file in the hunt bar opens the app's own Delete File modal (OneDrive recycle bin, and the phone copy / everywhere where it offers them). Once deleted the file leaves the pool, the hunt moves on, Recent files lists it as 🗑 Deleted (a new chip; tapping it only says so) and the bar's tally counts 🗑. Cancel changes nothing.
  - A past match opened from Recent files: the bar has ▶ preview, ✏️ details, ✎ Rename (two taps to the suggested name, as Rename too does in the hunt; the rename modal on top when there's no suggestion - the list follows the new name) and 🗑 Delete (then back to the hunt), as well as 🎯 Back to the hunt.
  - The bulk check's add-words box selects words on a tap too.
- **Change (scray-stash-nav.js, identical in both):** `wordTap(root, selector)` - in the navigator's search box a tap on a word selects the whole word (type to replace it, ⌫ to drop it); a tap in a gap or past the last word puts the cursor there; a second tap on the selected word puts the cursor inside it. Works out the character under the finger from the box's font, so it's the word actually tapped.
- **Change (file-operations.js, picker and native):** `showDeleteModal(video, opts)` - opens at the top z-index (as the rename modal does) so it sits over the Stash modal and the FLS player; `opts.onDone(ok, message)` gets the done message instead of the alert, and false on Cancel. Callers without opts behave as before.
- Checked: `node --check` on all four files; jsdom run (both copies) - word taps select / leave the cursor as above; 🗑 then cancel changes nothing, 🗑 then deleted moves on, counts and lists it; past match bar has all five buttons, rename to the suggestion updates the list and bar, delete returns to the hunt; bulk covers blurred, 3 taps show, 👁 / 🙈 all, row ticking unaffected.

### picker 15.90 / native 15.107 — test: stash matches coloured by kind, file line in italics
<!-- 2026-10-04T09:50Z -->
- **Asked:** in Stash hunt the words the results share with the file were all yellow - performer matches green, studio matches pink, everything else yellow, the file details in italics; the same in the normal Stash modal.
- **Change (scray-stash-nav.js, identical in both):** `hlHtml(text, other, kinds)` colours each mark by what the word is: a performer's name (or credited-as name) `ssn-hl-p` green, the studio's `ssn-hl-s` pink, anything else stays yellow; performer wins a tie. `hlSceneTerms` now carries `.kinds` (the cards' performer and studio names apart, `hlKinds`), so the file's side picks the colours up on its own. On a result card the studio line only ever marks pink, performer names only green, and the title / date / code by what the word is (a performer's name in a title is green). Applies wherever the cards are drawn - the hunt and the normal Stash modal's navigator.
- **Change (scray-stash-hunt.js, identical in both):** the hunt bar's file line (`.sh-file`) and the bulk check's file lines (`.shb-file`) are italic; the bulk check's scene side uses the same colours.
- Checked: `node --check`; a card with studio Brazzers Exxtra and Freya Mayer against BrazzersExxtra_FreyaMayer_Challenge - studio words pink, Freya / Mayer green, Challenge yellow on both sides.

### browse 15.165 / picker 15.89 / native 15.106 — test: bulk convert queues in batches
<!-- 2026-10-03T20:55Z -->
- **Why:** the backlog Mac picked is 2,488 videos (872 GB) in one selection. api.php takes at most 500 per bulk call (`SCRAY_CONV_BULK_MAX`) and silently dropped the rest; thousands in one call would also be slow on Hostinger.
- **Change (scray-convert-bulk.js, identical in all three):** names are checked 250 at a time and conversions queued 100 at a time, with "Queueing… n of N" on the button, so any number can go in one go. If a batch fails outright, what was queued before it stays queued and the result lists the rest as "not queued - <why>". The done message no longer says the gateway does them one at a time (a booster may be helping).
- Checked in jsdom: 1,234 files - looked up in 13 calls, names in 5, queued in 100s, and a failing 9th batch leaves 800 queued and 434 listed as not queued.

### browse 15.161 / picker 15.88 / native 15.105 — test: bulk convert in Migrate and the apps
<!-- 2026-10-03T19:40Z -->
- **Asked:** after browse 15.160's bulk Convert in Data explorer - the same in Migrate and in Picker / Native.
- **One modal everywhere (scray-convert-bulk.js):** now identical in all three repos, as scray-convert.js is, with the same two looks: the console one for the browse pages, the apps' own modal classes (basket-json-modal, modal-btn) for Picker and Native. `scrayConvertBulk.forApp(videos)` does the apps' part: their API, the suggested names from `scrayCleanNameSuggestion`, by picker / native, Converter's address. The apps send the modal's calls base64-wrapped (api.php's `body()` already unwraps that): a list of filenames is what Hostinger's CDN refused in Picker's Hetzner fetch (picker 15.81).
- **Picker / Native:** **MP4** on the Bulk select bar (orange, after S). It takes the box files among the selection - the rest are left out, with a note saying how many - and opens the one-file modal for one, the bulk modal for more. The selection clears once they're queued. scray-bulk-select.js is identical in both apps; index.php / index.html load scray-convert-bulk.js after scray-convert.js.
- **Migrate:** **Convert N…** in the toolbar while box files are ticked (counted in videos), and Convert to MP4… on a ticked row says how many box files and does them all. OneDrive files among the ticked ones are left out; one box file opens the one-file modal.
- Checked: the modal in jsdom in both looks (the app one: its classes, suggested names, what it sends and that it's base64-wrapped, the result); the Bulk select bar's MP4 in jsdom (a OneDrive file left out with a note, the bulk modal for the rest, the selection cleared); `node --check`; Migrate's and Data explorer's inline scripts parse.

### browse 15.158 / picker 15.86 / native 15.104 — test: Convert box files to MP4 on the gateway
<!-- 2026-10-03T17:10Z -->
- **Asked:** a file type converter that runs on the server: **Convert** on a file's menu in Native, Picker, Data explorer and Migrate (each in its own look, the same behaviour) opens a modal - convert to MP4 with an adjustable quality % and an accurate size estimate, the same name by default or the suggested one, into the same folder by default or another one - and a new converter.html to watch them. Then: **Hetzner files only**, not OneDrive. Answers: phone-only files can't be converted; one pass or two, chosen in the modal; the original is kept and linked to the MP4 as a variant, with an option to delete it.
- **Where it runs:** the gateway (`gateway/scray-convert.py`, a new service beside scray-migrate, same settings file). Hostinger can't run a long encode. One conversion at a time, ffmpeg at low priority (Nice 10, CPUWeight 40) with 2 threads, so streaming comes first. Working files in the service's cache folder, always removed; it checks there's room for the source and the MP4 first.
- **How a job runs:** claim (the box path) → download from the box → ffprobe → ffmpeg to H.264 + AAC → upload to the box under a hidden part name, then MOVE with Overwrite: F (never over a file) → done. api.php checks the MP4's size on the box, catalogues it as its own video (path tags and levels from its folder, duration and size from the probe, `video/mp4`), links it to the original as variants (score, notes, bookmarks, Stash match shared from then on) and, if asked, deletes the original from the box (`scrayMigDeleteOne`). Progress every 4 s: phase (downloading, pass 1/2, uploading…), %, overall %, ETA, speed; Cancel stops ffmpeg.
- **Quality and the estimate:** quality is a % of the source's average bitrate, so the MP4 is about that % of the source's size: estimate = size × quality, never under ⚙️ 198 kb/s (150k picture + 48k sound - below that the modal says it's as small as that length goes). Sound is AAC at ⚙️ 128k, less when the source had less or its sample rate can't use it. Two passes land within ~1-2%, one pass (VBV-capped) within ~5-10%. Tested on a hard noisy clip: two-pass +1.0% / −0.3%, one-pass +1.6% to +3.3%; a RealMedia (rv20 / ra_144) file −0.04%. A file with no length falls back to a constant quality.
- **Found while testing:** two-pass hung for ever on an FLV - ffmpeg times pass 1's null output and pass 2's MP4 differently, pass 2 got a frame pass 1 never saw, and x264 waited on its stats. Both passes now use `-fps_mode vfr`. A watchdog also stops ffmpeg if it goes 5 minutes without progress, or doesn't exit 2 minutes after saying it finished.
- **Server (api.php, browse 15.158):** table `convert_jobs`. For the modal and page: `convert_prepare` (the video's box copies, the default name - an MP4 converted again gets "- converted" - whether it's taken, conversions already running), `convert_check` (is a name free / usable), `convert_folders` (box folders from the catalogue), `convert_start`, `convert_list`, `convert_control` (cancel, retry, forget, clear finished). For the gateway, behind the worker key's existing `migrate_worker_*` gate: `migrate_worker_conv_claim`, `_progress`, `_upload`, `_done`. A name already in the library is refused; a file already at the destination is a clash, never overwritten; a job whose gateway goes quiet for ⚙️ 5 minutes is requeued; ffmpeg refusing a file fails at once, other failures retry once.
- **The modal (scray-convert.js, new - identical in all three repos):** copy (if more than one on the box), quality slider with the estimate and bitrate, one / two passes, name (same / suggested / your own, checked as you type), save to (same folder / another box folder - search the box's folders or type a new one, made on arrival), delete the original (off). Picker / Native use their modal classes, the console pages theirs.
- **Menus:** Picker and Native - "Convert to MP4…" in every Hetzner file's overflow menu, above delete (context-menu.js; not shown for OneDrive or phone files). Data explorer - "Convert to MP4… box files" (V); for a file with no box copy the modal says so. Migrate - "Convert to MP4…" (V) on Hetzner rows.
- **converter.html (new):** each conversion with its state, phase, progress bar, ETA, speed, estimate vs actual size, quality and passes, destination, errors and what happened after (linked / original deleted). Tabs Active / Done / Failed / All, Cancel / Retry / Forget, Clear finished, "Open in Data explorer" (the MP4 and its original, via migrate's hand-off - the chip says "from converter"). Whether the gateway has checked in. Polls every 3 s while something's running. Linked from the DB console's home page.
- **Setup on the gateway (once):** `apt install -y ffmpeg`; copy `gateway/scray-convert.py` to /opt/scray/ and `gateway/scray-convert.service` to /etc/systemd/system/; `systemctl daemon-reload && systemctl enable --now scray-convert`. Then deploy api.php, scray-convert.js, converter.html, data-explorer.html, migrate.html, browse.html, and Picker / Native's scray-convert.js, context-menu.js and index page.
- Checked: `php -l`; every action against a scratch database with the box stood in (prepare, check, start and its refusals, claim, busy, progress, upload, done → catalogued + linked + original deleted, list, retry / cancel / forget / clear, a quiet job requeued, folders); the worker's probe and encode with real ffmpeg (sizes above); the modal in jsdom in both looks (estimate, suggested name, a taken name blocking Convert, folder search and a new folder, what Convert sends, Escape, the "OneDrive only" answer); `node --check` on every changed script; the pages' inline scripts parse. Not run on the gateway or against the real box.

### browse 15.156 / picker 15.85 / native 15.103 — test: catalogue f4v, rmvb and other video types
<!-- 2026-10-03T16:00Z -->
- **Reported:** Drive check keeps showing migrated files as Not in library - three on drives U and V, two .f4v and an .rmvb. Asked: is it their file types?
- **Cause:** yes. Drive check matches on fingerprint then exact size, whatever the type - so Not in library means no catalogue copy at all. The box scan (`scrayHetznerIsVideoName`, used by the rescan and `hetzner_ls`) only catalogues the types in `SCRAY_HZ_VIDEO_EXT`, which had no .f4v, .rmvb, .rm, .asf and others. Copies of those on the box were never catalogued, so nothing could match them. OneDrive's list (`SCRAY_OD_VIDEO_EXT`) had .rmvb but no .f4v.
- **api.php (browse 15.156):** the box list gains f4v, asf, rm, rmvb, vob, divx, ogv, mts, m2v; OneDrive's gains f4v, vob, divx, ogv, mts, m2v (so both lists are the same, plus m4a for OneDrive). The next box rescan finds these as new files and catalogues them.
- **Picker (onedrive.js, 15.85):** `VIDEO_EXTENSIONS` gets the same additions, so OneDrive fetches list them too.
- **Native (player.js, 15.103):** f4v, vob, divx, ogv, mts and m2v go to the VLC player, like rmvb already did - the web player can't be relied on for them.
- **Not changed:** the uploaders (phone / web upload to OneDrive or the box) still take only mp4, m4v, mov, mkv and avi.
- **After deploying:** start a box rescan (a Hetzner re-fetch in Native or Picker asks for one, at most every 10 minutes), let it finish, then Reload the catalogue in Drive check.
- Checked: `php -l`; `node --check` on onedrive.js and player.js.

### picker 15.84 / native 15.102 — test: Stash hunt highlights matching words, Match more
<!-- 2026-10-03T15:35Z -->
- **Asked:** in Stash hunt, highlight all the words the video and a suggestion have in common; and in the Stash modal, after a manual match, a Match more link that goes to Stash hunt.
- **Matching words (scray-stash-nav.js):** a shared helper (`scrayStashNav.hl`) finds the words a file and a scene share and marks them yellow (`mark.ssn-hl`). Compared folded (lower case, accents off), split like a filename (separators, CamelCase, letters meeting digits). A word counts when the other side has it, has it with or without a plural s / es ("Taylors" - "Taylor's"), has two words that run together into it ("TaylorSwift" - "Taylor Swift"), or when one starts the other, 5+ letters each ("caribbeancompr" - "Caribbeancom"); and the same the other way round. Never counted: under 3 letters, filler words (the, and, with…), extensions, codec and resolution words (720p, x264…).
- **Where:** every result card in the navigator (title, studio, performers and their credited-as names, code, date) - against the file's name and folder - so a plain Stash search gets it too. In a hunt, the hunt bar's file line marks the words any card on screen shares (`scrayStashHunt.shown`, called after each paint). In the bulk check, each row marks both sides against its own scene; the bulk check's preview bar gets the file line marks too.
- **Match more (file-operations.js):** the green "Matched. Rename the file to suit?" strip - shown after an Accept, a pasted URL or details entered by hand on an unmatched file - gets a purple **🎯 Match more** button beside Rename too?. It starts Stash hunt (the hunt closes this modal first). Not shown when the match was made inside a hunt - Next is already there.
- **Both apps:** scray-stash-nav.js and scray-stash-hunt.js stay identical in Picker and Native; the file-operations.js change is the same in both.
- Checked: `node --check`; the matching against four real-shaped names (a CamelCase file in a studio folder, possessive and plural titles, a scene code, an accented word), HTML escaping inside marks, nothing marked when one side is empty. Not run in a browser.

### native 15.101 — stable: SideStore source for IPA builds
<!-- 2026-10-03T14:45Z -->
- **Asked:** the SideStore route for builds - each IPA published where SideStore can see it, so a new build is an update to tap rather than a file to copy.
- **Workflows (build-ios.yml, build-ios-release.yml):** a step after packaging uploads over SSH to a folder on macnguyen.com behind an unguessable path - the IPA (sent as `.part`, renamed when complete), the app's icon, an `.htaccess` (no folder listing, `source.json` never cached, IPAs as downloads) - then reads the current `source.json`, adds this build and puts it back, and deletes IPAs the source no longer lists. Both apps share one source: the release build as **BBW iPlayer** (`com.mac.scraynative`), the dev build as **Scray Picker (Dev)** (`com.mac.scraynative.dev`), ⚙️ the last 3 builds each. Each version's notes are the web VERSION line and the build number. The IPA is still attached to the run as before. Until the secrets are set the step warns and skips, so builds don't break.
- **Secrets (repo → Settings → Secrets → Actions):** `SIDESTORE_SSH_KEY` (a key made for this, its public half added in hPanel → SSH Access), `SIDESTORE_HOST`, `SIDESTORE_PORT`, `SIDESTORE_USER`, `SIDESTORE_DIR` (the folder's full path on the server), `SIDESTORE_URL` (the same folder's https address). The path and URL hold the token, so neither is in the repo or the run's summary.
- **scripts/sidestore-publish.js (new):** builds the source in SideStore / AltStore's format - `versions` (version, buildVersion, date, notes, downloadURL, size) plus the older single-version fields - merging into what's there; a re-run of a build replaces its entry, and a missing or broken source starts a new one. Writes the list of IPAs to keep.
- **app.config.js:** `version` is now `1.0.<run number>` (was always 1.0.0). SideStore spots an update by version and checks the IPA it downloads against the listed one, so each build needs its own. The dev and release workflows count runs separately; their bundle IDs differ, so that's fine. Nothing in the app reads the version (only the build report).
- **Why not the gateway:** its firewall only lets SSH in from Mac's address, and GitHub's builders come from anywhere. Hostinger's SSH (port 65002) takes a key from anywhere.
- Checked: the workflows parse and the step passes `bash -n`; the step run four times against a local folder standing in for the server (stand-in ssh/scp) - each build added, the 4th dropping the 1st and its IPA, notes and sizes right, `.htaccess` written; with no secrets it warns and exits 0; `app.config.js` gives 1.0.42 for run 42. Not run on GitHub or against Hostinger.

### native 15.100 / picker 15.83 — test: VLC volume, muted start, fast scrub, stall rescue
<!-- 2026-10-03T14:25Z -->
- **Asked:** in the VLC player, a volume control, start videos muted, and accelerated scrubbing. And: Hetzner videos streamed in Native keep freezing until a seek; a replay usually doesn't freeze at the same point - any ideas?
- **VLC volume (ScrayVLCPlayer.swift, Native only):** a second row in the bottom bar - a speaker button (mute / unmute; the icon shows the level) and a slider for VLC's own level, 0-100, on top of the phone's volume. The level is remembered on this device (`scray.vlcVolume`, ⚙️ default 100). Moving the slider unmutes; unmuting at 0 goes to 50. A centre hint shows 🔇 / 🔊 n%.
- **Muted start:** every video opens muted. VLC drops audio settings given before its audio output exists, so `syncAudio()` puts the level and mute where they should be when playback starts and on every time tick (it only writes when they differ) - so it holds from the first sound.
- **Accelerated scrub:** a sideways drag now adds up each movement scaled by the finger's speed at that moment. Slower than ⚙️ 400 pt/s it's the old rate (full width = 3 min, or the whole video if shorter); faster, gain = 1 + ((speed − 400) / 550)^1.4, ⚙️ capped at 8x (about 3.6x at 1,500 pt/s). Slowing down mid-drag goes straight back to fine control. The corner hint shows ⏩×n while accelerated. Cancel still returns to where the drag began; the slider isn't accelerated.
- **Freezing - cause (not confirmed):** a Hetzner stream is phone → gateway (nginx, `proxy_buffering off`, `proxy_read_timeout 300s`) → Storage Box over WebDAV. A freeze that a seek clears and a replay doesn't repeat is a transient stall: one read from the box goes quiet, nginx keeps the connection open for up to 5 minutes, and the player waits on it rather than asking again. A seek makes it ask again on a fresh request. The web player had nothing watching for this.
- **Stall rescue (player.js, both apps):** while a video is meant to be playing (not paused or ended, page visible, no scrub in progress), if neither the time nor the buffered-ahead point moves for ⚙️ 4 s, it nudges the position 0.1 s forward - the seek you were doing by hand. Up to ⚙️ 3 nudges at one spot (0.1, 0.2, 0.3 s), then it leaves it. Each is logged as `[stall] stuck …s at …` with buffered / readyState / networkState, and counted in `window.scrayStallRescues`, so a report shows where and how often. Any source, not just Hetzner.
- **Deploy:** the stall rescue is web-only (both apps). The VLC changes are Swift and need a new IPA; not compiled here (no Xcode) - the audio calls are VLCKit 3.6's `VLCAudio.volume` / `isMuted`.
- Checked: `node --check` on both player.js; the stall rescue against a fake `<video>` (a 20 s stall gets 3 nudges, logged; none while paused).

### picker 15.82 / native 15.99 — stable: TYPE filter in Picker, MP4 on open setting
<!-- 2026-10-03T14:05Z -->
- **Asked:** give Picker Native's file type filter (the TYPE cloud) and remove the old one; in both apps, a setting to open showing only MP4.
- **Picker - TYPE filter (randomiser.js, ui.js, index.php, style.css):** native 15.88's change, ported as is (it applied cleanly to Picker's copies). The `filetype` facet class - the extension from the filename, lower-case - with its TYPE button after NOTE, the cloud, include / exclude chips, slate upper-case pills and Clear all. Always AND: kept out of the ANY/ALL tag pass, no Tag intersect switch in its cloud, not counted towards the ∪/∩ pill, no cross-app hand-off. Removed: the File Type select (`#mimeTypeFilter`, `populateMimeTypeFilter`, its filter pass and reset) and the Show only MP4 box with its filter pass and its phone default - so on a phone Picker no longer starts MP4-only unless the new setting says so.
- **Basket checkout (picker basket-checkout.php):** it runs the same filters, so it gets the TYPE button too (after STAG), and loses the old select and box.
- **Bookmarks pages (picker bookmarks.php, native bookmarks.html):** the old File Type select and Show only MP4 box are removed - nothing has read them since randomiser.js stopped (Native since 15.88, Picker now). No TYPE button there: the bookmarks page filters bookmarks, and file types aren't part of that.
- **Setting - Show only MP4 when opening (settings.js, randomiser.js, both apps):** a tick box in Settings, stored on this device (`scray.mp4OnOpen`), off by default. When on, MP4 is put in the TYPE filter once as the page opens - in Native before the first list is drawn - so it shows as an ordinary MP4 pill; tap it or Clear all to see every type. Only on pages with a TYPE button. `window.scrayMp4OnOpen()` reads it.
- Checked: `node --check` on every changed script in both apps. Not run in a browser.
- **Deploy:** web only, no IPA needed for Native.

### native 15.98 — test: VLC double tap thirds, rotate, play, seek
<!-- 2026-10-02T15:52Z -->
- **Asked:** in the VLCKit player, double tap on the left third turns the orientation, the middle third play/pause, the right third seeks - its left half −10, its right half +10 - in both orientations.
- **Change (ScrayVLCPlayer.swift, handleDoubleTap):** left third (0-⅓) calls `setLandscape(!landscape)` - the same turn as the ⟳ button - and flashes ⟳; middle third (⅓-⅔) play/pause as before; right third split at ⅚: −10 s left of it, +10 s right of it (⚙️ `skipSeconds`). The −10 used to be the whole left third and +10 the whole right third.
- **Both orientations:** the tap is measured in the stage's own coordinates, and the stage is what turns, so the thirds are the picture's thirds as you see it, portrait or turned.
- **Deploy:** Swift - needs a new IPA; not compiled here (no Xcode).

### native 15.97 — test: only COL wakes controls in FLS, not the whole row
<!-- 2026-10-02T15:45Z -->
- **Reported:** after 15.93, a tap where FLS's bookmark circles live still brings the controls (and the circles) up. 15.93 was committed (it went in with 15.96) - it just never saw these taps.
- **Cause (disguise.js):** while the controls are hidden, the dock becomes a tap catcher that raises them (13.123's "one tap wakes, a second presses"). The catcher was the whole dock - and the dock spans the screen's width (13.121). In FLS only COL shows in it (COL IS BACK), but the invisible full-width row still caught every tap across the bottom of the picture. FLS's bookmark cluster is seated level with COL (native 15.81), so a tap on the circles' spot hit the dock, which sits above the player, and woke the controls before player.js's 15.93 check could see the touch.
- **Fix:** in that blind state the dock itself takes no taps; only COL's own box does (its insides stay dead, so the tap wakes rather than presses, as before). The rest of the row lets the tap through to the player, where 15.93 treats a tap on the hidden circles' spot as a picture tap - a double tap there seeks. MPFS has no dock, so nothing else changes.
- **Picker:** the same full-width catcher was there too (eating taps along the bottom band of its FLS) - ported in picker 15.77.

### picker 15.76 / native 15.96 / browse 15.152 — test: stash hunt match and rename as server job
<!-- 2026-10-02T15:40Z -->
- **Asked:** in Stash hunt's bulk check, run the matching and renaming as a separate panel (like the upload one) that minimises to a small progress counter, so other things can be done meanwhile - and run them on the server, so closing the app doesn't stop them. Decided with Mac: Match + Rename move to the server (the check pass stays in the sheet, since its results are reviewed before ticking); a file on the phone has its phone copy renamed the next time the app is open; both apps at once.
- **Server (api.php, browse):** a job per Match ticked - `hunt_jobs` / `hunt_job_items`, actions `hunt_job_start` / `_status` / `_cancel` / `_ack`, and the runner `hunt_job_work`. Per file the runner does the match, then (if asked) the rename, by calling `stash_submit` and `rename_file` over HTTP on the same script - exactly the actions the apps call, fingerprint submission, markers, OneDrive and box renames and all. Self-kicking like the bulk-stash worker: ⚙️ 35 s a pass then a fresh request, one runner at a time through the `sync_meta` slot `huntjob_run`, a runner silent for 90 s is dead and any start or status call revives it; jobs run oldest first. A failed match skips that file's rename. A rename whose call died after the server had done it is recognised on the retry (old key gone, new one live) and counted as done. Cancel calls off what hasn't started; a file already matched keeps its match. Finished jobs are cleared after 14 days once their follow-ups are done. Not in SCRAY_PRIVILEGED (the device key already calls both actions); the runner is gated by the slot's token.
- **Names before matching (scray-clean-name.js, scray-config.js - all copies):** the rename now goes to the server with the match, so the name is worked out first, from the scene picked for the file: `scrayStashNames.partsFromScene(card)` lays a search card out as the server's stash_names row will be once matched, and `scrayCleanNameSuggestionFor(video, scene)` runs the same rule on it. Checked identical to the after-match name (studio map, parent, women-only cast, trimmed title, height). A correction filed against the file (stash_overrides) isn't in a card, so it isn't in the name.
- **The sheet (scray-stash-hunt.js, identical in both):** Match ticked now asks first - "Match N files - and rename them to their suggested names? All / Choose / Match only / Back" (Choose shows each name, tap to leave one out) - then hands the files over and says so. Rows read "Queued on the server" and follow the job (matched, renamed, failed) while the sheet is open; the sheet can be closed straight away. On an api.php without hunt jobs it falls back to the old one-at-a-time way.
- **The panel (scray-hunt-jobs.js, new, identical in both):** bottom-left, above the dock row and above the upload / offline panels; each job with a bar, "x of n done · matched · renamed", Show files, Cancel; ▾ minimises it to a "🎯 12/40" pill (green "✓ done" or amber "failed" when finished); Clear hides finished jobs. Polls every 3 s while a job is live. When one finishes: stash names and the S button refresh once, and a toast says how it went. On load it looks after 4 s, so a job that ran with the app closed comes back as the pill.
- **Follow-ups (the app's half):** the server leaves each renamed file as a follow-up for the device that queued it, done whenever the app is open and then acknowledged. Native (scray-rename.js `scrayHuntJobFollow`): renames the phone's copy (as Rename everywhere does after the server's part) and fixes the rows, linked box copy included; a phone copy that won't rename is left with the catalogue's name noted, so it shows in the ✎ names list. Picker (default in scray-hunt-jobs.js): moves every row under the old key - the server renamed every OneDrive copy, where Picker's own rename did one.
- **Deploy:** api.php first (the apps fall back without it). Web only in both apps - no IPA.
- Checked: `php -l`; the job against a scratch database with the HTTP calls stubbed (queue, match, a failed match skipping its rename, the linked copy renamed with its file, follow-ups and ack, a rename that died mid-call counted as done on retry, cancel, a dead runner revived, wrong token refused); the name preview against the after-match name; the panel in jsdom against a fake server (start, progress, pill, finish toast and refresh, Native and Picker follow-ups, Clear, resume on load, old-server fallback); scray-stash-hunt.js loads clean. The bulk sheet's new buttons and the real runner on the host weren't run here.

### browse 15.149 / native 15.95 — test: incremental Hetzner fetch
<!-- 2026-10-02T13:40Z -->
- **Asked:** add incremental fetch to Native for the Hetzner files - the re-fetch grabs everything; only fetch new, moved, modified or removed files.
- **Where the time went:** a re-fetch listed every video on the box (`hetzner_list`, ~6,000 in pages of 1,000), rewrote every Hetzner row on the phone, and cleared every row's `cataloguePath` - which made the sync after it (`scraySyncLibrary`) re-pull the full history of all of them instead of a delta. The last part was likely the biggest cost.
- **Server (browse, api.php):** `hetzner_list`'s query moved into `scrayHzListRows`, and every row now carries `sig` - an md5 (10 hex) of the row exactly as listed. Two new modes: `{ manifest: 1 }` returns only `[video_key, sig]` for every video on the box, and `{ keys: [...] }` returns full rows for just those keys (up to 5,000, chunked by 400 for SQLite). The paged listing is unchanged apart from `sig`. Worked out from the row rather than kept in a column or driven by `seq`: many writers touch `file_instances` (rescan moves and removals, `hetzner_move`, renames, folder moves, merges), not all of them bump `videos.seq`, and a hash of what's listed can't miss any of them.
- **Native (scray-hetzner.js):** rows keep the server's fingerprint as `hzSig`. A re-fetch reads the library, asks for the manifest, and then full rows only for keys that are new or whose fingerprint differs (⚙️ `KEYS_PAGE`, 500 per request). Only those are written, and only they lose `cataloguePath` (so only they get a full-history pull); unchanged rows aren't touched and get the ordinary delta sync. Rows whose key has left the manifest, or now has a phone copy, are removed as before. The pill and the toast say how many changed, or "no changes".
- **Falls back to the full listing:** on the very first fetch, on the first re-fetch after this update (no row has a fingerprint yet - that one stores them), against a server without the manifest, or with `fetchHetzner({ full: true })`. Removing the source with the pill's cross and fetching again is also a full fetch. The quiet re-list after a box rescan is now incremental too.
- **Either can deploy first:** a Native without this ignores `sig`; a server without it has no manifest and Native lists everything.
- Checked: `php -l`; the three server modes against a scratch database (unchanged rows keep their sig; a move, a tag edit and a removed box copy all show); Native's fetch in node with jsdom and fake-indexeddb against a fake server - first fetch, a re-fetch with nothing changed (one manifest call, no writes, no full-history pulls), a re-fetch with a move, a tag change, a removal, a new file and a file also on the phone (one keys call for the three that changed; removal and skip right), a forced full fetch, and rows from before the update. Not run against the real box.

### native 15.94 — test: undo on bookmark and score toasts without confirm
<!-- 2026-10-02T12:55Z -->
- **Asked:** the Undo button on the bookmark and score confirmations doesn't need the extra "are you sure" - undo as soon as it's tapped.
- **Change (scray-config.js, UNDO TOAST):** Undo now goes straight to Undoing... then ↩ Undone (or ❌ Undo failed), with no "Undo?" / Yes / No step in between. The old question's `CONFIRM_MS` wait is gone. A second tap while the undo is running is ignored. Adjust and the rest of the toast are unchanged. Covers every save that uses `scrayUndoToast` - bookmarks (modal, quick notes, rail edits) and scores.
- **Native only so far:** Picker has the same toast (picker 13.156) - pending Mac's call.

### native 15.93 — test: tapping bookmark circle area no longer shows controls
<!-- 2026-10-02T12:45Z -->
- **Asked:** back to the bookmark conflict - don't show the bookmark circles when I tap the area they live in; they should only come up from a tap on the player control area.
- **Fix (player.js, CONTROLS POLICY):** `scrayPointInBmCircleArea(x, y)` measures the bookmark circles - FLS's BM and quick-note cluster, and the row's BM - from their live boxes (they keep their layout while faded out), plus ⚙️ `SCRAY_BM_AREA_SLOP_PX` (12 px) round them. A touch that starts there while the controls are hidden now counts as a picture touch: `scrayGestureInControls` is cleared, so nothing of ours raises the bar, and the `toggleControls` wrapper turns down Plyr's own touch raise for it (`scrayGestureInBmArea`). It still feeds the double tap, so a seek there just seeks. Only the control area - the bar and the progress bar - raises the controls, as everywhere else on the picture.
- **Unchanged:** with the controls already up the circles tap as normal; paused, loading and an open bookmark rail still show the controls; code that shows them on purpose (`scrayShowControlsNow`) is not affected. 15.92's see-through guard stays, for a double tap that starts while the controls are up.
- **Native only so far:** pending Mac's call on Picker.

### native 15.92 — test: bookmark circles ignore taps during double tap seek
<!-- 2026-10-02T11:50Z -->
- **Asked:** in Native, double tap to seek (-/+ 3, 10, 30) conflicts with the bookmark circles - disable tapping the bookmarks while a double tap to seek is under way.
- **Cause:** the first tap of a double tap brings the controls up, so the second tap - or the next pair's first, when seeking repeatedly - often lands on the BM circle or one of FLS's quick-note circles. The circle stops its touch from reaching the picture, so it saved a bookmark or opened the modal and the seek never happened.
- **Fix (player.js, style.css):** `scrayGuardBmCircles(ms)` sets `body.scray-seek-tapping` for a while, and while it is on the bookmark circles (the row's BM, FLS's BM and its three quick-note circles) take no touches, so the tap goes through to the picture and completes the double tap. Set for ⚙️ `SCRAY_BM_GUARD_TAP_MS` (350 ms - the 300 ms double-tap window plus slack) after any tap on the picture, and ⚙️ `SCRAY_BM_GUARD_SEEK_MS` (800 ms) after a seek double tap (FLS right third, MPB / MPFS Q3 and Q4), so repeated seeking keeps running. A shorter guard never cuts a longer one short. The other circles (S, H, B, score, RN, frame jog) are unchanged.
- **Trade-off:** a BM or quick-note tap within 350 ms of tapping the picture is ignored - tap it again.
- **Native only so far:** player.js and style.css are shared, and Picker has the row BM circle (not the FLS cluster) - not ported yet, pending Mac's call.

### native 15.91 — test: VLC time hint top right, tap shows controls
<!-- 2026-10-02T11:05Z -->
- **Asked:** in the VLCKit player, move the timestamp confirmation from the middle of the screen to the top right corner; and the controls only appear on a scrub / seek - show the progress bar on a tap.
- **Time hint (ScrayVLCPlayer.swift):** the scrub and slider-drag timestamp (`12:34 / 45:00` and the `+0:30` delta) now sits in the top right corner, just under the top bar, right-aligned, instead of over the middle of the picture. `flashHint` takes `corner:` and swaps between two constraint sets (`hintCentre` / `hintCorner`). Double-tap feedback (−10s / +10s / ▶︎ / ❚❚) stays in the centre.
- **Tap shows controls (ScrayVLCPlayer.swift):** likely cause - VLCKit's iOS video output adds its own single-tap recogniser to the drawable's superview (the stage). It recognises a single tap straight away, while ours waits for the double tap to fail, so ours never fired; a drag is a pan, which is why scrubbing still brought the controls up. Fix: `gestureRecognizer(_:shouldRecognizeSimultaneouslyWith:)` lets ours run alongside any recogniser that isn't ours (ours still exclude each other as before). Tap toggles the whole overlay, top bar and progress bar, as designed.
- **Deploy:** Swift only - needs a new IPA; not compiled here (no Xcode). No Picker counterpart (Picker has no VLC player).

### picker 15.75 / native 15.90 — test: stash hunt pins apply to every next file
<!-- 2026-09-30T21:05Z -->
- **Reported:** after 15.74 / 15.89, pinning a name didn't put it in the next file's search.
- **Cause:** pins were kept per folder (as the old automatic carry was), but the hunt picks its next file at random from the whole scope - a folder scope includes its subfolders, and a tag scope spans folders - so the next file was usually in another folder and had no pins. Not an effect of the pin change itself; the old carry had the same blind spot, it just wasn't noticed.
- **Fix (scray-stash-hunt.js):** one pin list for the whole hunt run (`S.carry` under a single key, `PIN_KEY`), added to every next file's search whatever its folder. Unchanged otherwise: pin / unpin from the studio and performer pill menus, a pinned name taken out of the words (tap its 📌 pill) is unpinned, and pins last for this run only.
- **Wording (scray-stash-nav.js):** the menu reads "Pin - add it to the next files' searches" / "Unpin - stop adding it to the next files"; the 📌 pill's title says the hunt's searches, not the folder's.
- The comments now carry joint version tags, so the two apps' copies stay byte-identical (15.74 / 15.89's had drifted by their tags only).

### picker 15.74 / native 15.89 — test: stash hunt pin by hand, no top folder tag
<!-- 2026-09-30T20:55Z -->
- **Asked:** in Stash hunt, don't pin the studio and performer onto the next file's search by default - let me pin them; and stop offering the top-level folder as a tag suggestion.
- **Pinning (scray-stash-hunt.js, scray-stash-nav.js):** since picker 15.41 / native 15.52 any studio or performer name added to a search (one not in the filename) was carried into the search of the next files from the same folder by itself. Now nothing is carried unless pinned. The 🎯 studio / performer pills and the mapped-studio pills open their menu as before, which now has **📌 Pin - add it to this folder's next files** / **📌 Unpin**. Pinning a name that isn't in the words adds it and searches; unpinning leaves the words alone. A pinned studio / performer pill shows a 📌 in front. On the next file, pinned names are in the search and show as 📌 pills as before; taking one out of the words (tap it) unpins it. Still per folder, this run only. `hunt.searched()` now only prunes pins that were taken out of the words; `hunt.pin()` / `hunt.isPinned()` are new.
- **Top-level folder (scray-stash-nav.js, scray-stash-hunt.js):** the file's first folder - of its catalogue path and of its path, so Native's phone paths are covered - is left out of the navigator's tag pills and the bulk check's word suggestions. Every file in it shares it, so as a search word it only ever made results worse. It still goes to the manage-data studio mapping, so a top folder mapped to a studio still offers that studio. The hunt bar's scope tags (which choose files, not words) are unchanged. The navigator's pills are the same whether or not a hunt is running, so the single-file Stash search loses it too.
- **Both apps:** the two files are identical in Picker and Native and stay so.

### native 15.88 — test: VLC opens portrait, live VLC scrub, TYPE filter cloud
<!-- 2026-09-30T20:40Z -->
- **Asked:** in the VLCKit player, don't turn to landscape on launch, and give real-time scrubbing feedback (picture, playhead and time). In Native, replace the File Type select and the "Show only MP4" box with a button beside the tag clouds that lists file types like tags, with pills like the tags.
- **VLC opens portrait (ScrayVLCPlayer.swift):** the once-only auto-turn for a wide picture in `timeChanged` is gone, and `orientationDecided` with it. ⟳ is now the only thing that turns it.
- **VLC live scrub (ScrayVLCPlayer.swift):** a drag, or dragging the slider, used to move only the slider and time and seek once on release, so the picture sat still until you let go. Now the finger's position goes to VLC while you drag - at most one seek every ⚙️ `liveSeekInterval` (0.2 s), so a slow stream doesn't pile up seeks - and release still does one exact seek. The slider and time follow the finger every frame; VLC's own time ticks no longer overwrite them mid-drag (that was already true for the picture drag, and now for the slider too - its time label used to flick back to the playing time). The slider drag shows the same centre time hint as the picture drag. A cancelled picture drag goes back to where it started.
- **TYPE filter (randomiser.js, ui.js, index.html, style.css):** a new facet class `filetype` - the file's extension from its filename, lower-case (mp4, wmv, mkv...). Not mimeType: the extension is what decides web player vs VLC, and a Hetzner row's mimeType is a guess. Riding `SCRAY_FACET_CLASSES` gives it the cloud (TYPE button after NOTE), include / exclude cycling on its chips, pills and exclude pills (slate, upper-case), and Clear all, with no new plumbing.
- **Always AND:** file types are kept out of the ANY/ALL tag pass and applied after it, like keywords - a file has one type, so "Studio X or MP4" would be meaningless. Picking MP4 and WMV shows either. For the same reason the TYPE cloud has no Tag intersect switch, and file-type pills don't count towards the two terms that bring up the ∪/∩ pill. No Filter-in-Picker hand-off from the TYPE cloud: Picker has no such class.
- **Removed:** the `#mimeTypeFilter` select and `populateMimeTypeFilter`, the MIME filter pass and its reset, the "Show only MP4" box, its filter pass and its mobile default. Note that box was ticked by default on phones, so non-MP4 files now show in lists by default - VLC plays them now. Leftover `.mimeTypeRow` / `#mimeTypeFilter` rules in the CSS match nothing and are harmless.
- **Native only:** Picker keeps its File Type select and MP4 box for now - say if it should get TYPE too.
- **Deploy:** the TYPE filter is web-only. The two VLC changes are Swift and need a new IPA; not compiled here (no Xcode).

### native 15.87 — stable: playhead follows scrub while streaming
<!-- 2026-09-30T20:10Z -->
- **Asked:** in Native, scrubbing a streamed video updated the timestamp in real time but the playhead on the progress bar lagged behind; phone files were fine. Streaming can stay slow - the playhead should keep up with the finger.
- **Cause:** the bar's filled part (and the timestamp above it) is only redrawn on `timeupdate`. Mid-scrub the video is paused, and a paused element only fires that when a seek *finishes*. A phone file seeks in milliseconds; a Hetzner stream waits on the network for every seek (slower still while the server is busy uploading), and `scrayScrubSeek` only issues the next seek once the last lands (or its 250 ms watchdog gives up). The top-left timestamp was fed straight from the finger, which is why the two disagreed. Not a regression of the earlier scrub fix - that one was about the *picture* keeping up; the bar was always tied to completed seeks.
- **Fix (player.js):** `scrayScrubSeek` now paints the bar from the requested position on every `request()` inside a `begin()`/`end()` session, through `window.scrayScrubDisplayTime`, which `updatePermanentProgressBar` and `updateBufferedProgress` (the played/unplayed green split) use in place of `media.currentTime` while it's set. `end()` paints once at the landing point, then clears it so the media drives the bar again. Covers the anywhere-drag, FLS jog and the progress-bar drag. A bare `request()` without `begin()` (desktop bar drag) doesn't touch it, so nothing can be left stuck.
- **Picture unchanged:** frames still arrive as fast as the stream allows - only the bar no longer waits for them.
- **Native only so far:** Picker has the same bar/seek code (streams from OneDrive/Hetzner too, with a 700 ms watchdog) - not ported yet, pending Mac's call.

### picker 15.72 / native 15.86 — test: FLS circles 1.2x and no Xt
<!-- 2026-09-30T11:30Z -->
- **Asked:** remove the Xt circle and make all the circles (BM ones included) 1.2 times bigger, moving things so nothing overlaps.
- **Xt (style.css):** hidden in FLS. The same slot is X^n in MPFS and stays there - say if it should go from MPFS too.
- **1.2x (style.css):** in FLS every circle - the row (S, H, B, ★, RN, −, +) and the BM / kiss / ts / mish cluster - goes from 34px to 41px, labels 13px → 16px (BM / RN 10px → 12px, quick notes 11px → 13px). The row still grows from its right-hand anchor, and with Xt gone it's about the same length as before; the cluster is re-measured onto COL's line, so nothing overlaps. MPFS is unchanged - its row runs across the phone's short side, where nine circles at this size would not fit.

### picker 15.71 / native 15.85 — test: FLS button press feedback and saving message on adjust
<!-- 2026-09-30T11:25Z -->
- **Asked:** light up the Adjust button - and every FLS button - when tapped; there's a delay between tapping Adjust to confirm the move and the confirmation appearing.
- **Press feedback (player.js, style.css):** in FLS every button lights the instant it's touched - the rail's chips, ✎, funnel, Adjust, Delete, Yes / No, ✕, the confirmation's Adjust / Undo, and the control row. A white wash over the button's own colour plus a white ring (`.scray-pressed`), held for at least 220 ms (⚙️ `SCRAY_PRESS_MIN_MS`). The circles keep their own from 15.82 / 15.68.
- **The delay itself:** the rail's saves (Adjust → time, Delete) now show "⏳ Moving bookmark to m:ss..." / "⏳ Deleting bookmark..." in the confirmation corner the moment they're tapped; the confirmation with Undo replaces it in place when the save lands. A failed save turns it red.

### picker 15.70 / native 15.84 — test: bookmark rail clears circles and controls, bigger
<!-- 2026-09-30T11:20Z -->
- **Asked:** the rail's Adjust buttons clashed with the circles - while the bookmark tooltips are showing, and while the Adjust buttons are up, hide the circles and the player controls; make the rail a bit bigger.
- **Hiding (style.css):** while `#bookmarkTooltipRail` exists (the marker-tap tooltips, the jump flash, and the edit view with Adjust / Delete), the circles fade out and can't be tapped, and every other child of `.plyr__controls` (play, G, X, Xb, H<, >, M>, ...) is hidden along with the bar's background. The rail is a child of the controls, so they use visibility rather than display - the play button keeps its box and the rail stays where it anchors. The progress bar and title are separate and stay up, so you can still scrub for Adjust. Everything comes back as soon as the rail goes.
- **Bigger (player.js):** chips and rail buttons 0.7rem text (was 0.58rem) with 6px padding (was 4px); the ✎ 0.85rem; the funnel icon 14px (was 12px); chip width 128px (was 112px), edit rail 340px (was 300px), ✎ / funnel buttons 36px (was 30px).

### picker 15.69 / native 15.83 — test: FLS confirmations in bottom corner on two lines
<!-- 2026-09-30T11:05Z -->
- **Asked:** in FLS, move the bookmark and score confirmations to the bottom-right corner of the picture (as held sideways) - just above the progress bar - reading in landscape, with Adjust / Undo on a second line so it fits.
- **Where (style.css):** `.scray-toast-fls` now sits at ⚙️ `bottom: 40px; right: 48px` inside the rotated FLS box, so it reads landscape. The top-centre spot from 15.82 / 15.68 is gone.
- **Score too (scray-config.js):** score confirmations with Undo now go to the same corner in FLS, at the same smaller size as the bookmark ones. Outside FLS they're unchanged.
- **Two lines:** in FLS the message is on the first line and the buttons (Adjust, Undo, or Yes / No) on a second, right-aligned. ⚙️ Up to 220px wide before the message ellipsises. Outside FLS it stays one line.
- Also fixed two leftovers from 15.82 / 15.68 in scray-config.js: a version placeholder in three comments, and a max-width typo that the browser ignored.

### picker 15.68 / native 15.82 — test: circle press feedback and FLS bookmark confirmation
<!-- 2026-09-30T10:58Z -->
- **Asked:** light the circle buttons up the moment they're tapped (all of them, not just the new BM ones); in FLS put the bookmark confirmation at the top of the picture (as held sideways), show it as soon as a bookmark is tapped with "Bookmarking..." while it saves, then the confirmation; make the confirmation a little smaller.
- **Press feedback (player.js, style.css):** every circle gets `.is-pressed` on touchstart - near-white fill, dark glyph, white ring - for at least 220 ms (⚙️ `PRESS_MIN_MS`), or for as long as it's held (the −/+ jog). Only when the circle is actually tappable, so a hidden one doesn't flash.
- **Where (scray-config.js, style.css):** in FLS, bookmark confirmations go inside the rotated FLS box at its top centre (`.scray-toast-fls`, ⚙️ `top: 22px`), reading the right way up. Taps on it don't reach the player. Outside FLS, and for score confirmations, nothing moves.
- **Bookmarking... first:** new `scrayUndoToast.pending()`. The quick circles show "🔖 Bookmarking kiss..." the instant they're tapped; the BM modal's Save shows "🔖 Bookmarking..." (or "Saving bookmarks..." when the save only removed some). The confirmation with Adjust / Undo then replaces it in place, without a fade. A failed quick save turns it red.
- **Smaller:** bookmark confirmations are a size down - text 0.62rem, padding 4px 9px, and the Adjust / Undo / Yes / No buttons 0.7rem with 4px 9px padding.

### picker 15.67 / native 15.81 — test: FLS BM cluster with quick notes and adjust
<!-- 2026-09-30T10:25Z -->
- **Asked:** in FLS, move BM onto native's orange line (level with COL), still in line with the circles; stack three quick-note circles above it - kiss, ts, mish - settable in Settings; add Adjust to the bookmark save confirmation; quick circles save at once with Adjust + Undo; visible with the player controls; remove the orange line; picker too.
- **FLS cluster (player.js, style.css):** a new `.plyr-frame-bm-cluster` inside the circle group - BM, then the three quick circles stacked FLS-upwards (slot 1 directly above BM). FLS only; the row's own BM steps out there, so the row closes up. `scrayPlaceBmCluster()` measures COL's dock and moves the cluster so BM's centre is level with it - on FLS layout, resize and whenever the controls come up. Being inside the group it shows and hides with the controls and title, gets out of the way during a scrub, and can't be tapped while hidden. Outside FLS nothing changes.
- **Quick circles:** one tap saves `{ time: playhead, note }` straight away (refused if a bookmark already sits at that millisecond, as the rail's Adjust does). Confirmation: "✅ kiss saved at m:ss" with **Adjust** and **Undo**.
- **Adjust:** on the quick-circle confirmation and on the BM modal's save confirmation (when the save added a bookmark to the video on screen). Pauses, then opens that bookmark on the rail in its edit view - the same one the note's pencil opens - so you scrub and tap "Adjust → time" to confirm; that save has its own Undo. New `extraActions` option on `scrayUndoToast` (scray-config.js) draws the button; `scrayEditBookmarkOnRail` in `renderBookmarkMarkers` opens the rail.
- **Settings (settings.js):** "Quick bookmark buttons (FLS)" - three boxes, next-to-BM first. Stored on this device (`scray.quickBmNotes`); blank = default (kiss / ts / mish). Labels update on Save.
- **Orange line:** the anchor row guide (13.128) is removed from disguise.js - CSS, the element and `placeRowGuides()`.
- Picker gets the same cluster, Adjust and setting (picker has no orange line).

### picker 15.66 / native 15.80 — test: faint green for loaded part behind playhead
<!-- 2026-09-30T09:52Z -->
- **Asked:** the loaded (buffered) part of the progress bar was the same green before and after the playhead - make the part before the playhead a faint light green.
- **Change:** `updateBufferedProgress()` (player.js) now splits each loaded range at the playhead: the played side gets `.is-played` (faint light green, rgb(178, 222, 184), in style.css), the side still ahead keeps the darker green. It redraws on every timeupdate, so the split moves with playback and after a seek. The % buffered label is unchanged.
- Same change in both apps.

### picker 15.65 / native 15.79 — test: circle buttons follow controls and title
<!-- 2026-09-30T09:45Z -->
- **Asked:** the circle buttons (Xn/XT, S, H, B, BM, ★, RN, −/+) only showed while the video was paused - have them show and hide with the player controls and title instead.
- **Change (style.css):** dropped the paused gate (`body:not(.scray-paused)`) on `.plyr-frame-step-group` and its buttons. The circles now follow `.plyr--hide-controls` like the title: up while the controls are up (playing or paused), faded and untappable when Plyr hides the controls. They're also held up with the controls and title while a video loads. They still get out of the way during a scrub.
- **player.js:** comment only - `scray-paused` is still set, nothing hides the circles on it now.
- Same change in both apps.

### native 15.78 — test: no overwrite warning after scoring
<!-- 2026-09-30T09:15Z -->
- **Asked:** the ⚠️ conflict(s) / Overwritten pop-up after scoring online was excessive - it was really meant for offline changes landing on top of changes made elsewhere.
- **Change:** the quiet push that runs straight after each score or edit (`drainQuietly` in scray-sync.js) no longer opens the conflict report; any overwritten fields are just logged to the console. The server still applies your side and `sync_log` still keeps the old value.
- **Kept:** the manual / reconnect sync (Sync now, coming back online, returning to the app with queued changes) still shows the report.
- **Native only:** Picker's scray-sync.js has the same pop-up, left as is for now.

### native 15.77 — test: VLC player for other formats
<!-- 2026-09-29T20:48Z -->
- **Asked:** make Native play the formats in the library that iOS can't - .wmv, .avi, .flv, .mkv, .mpg/.mpeg, .rm, .asf - with simple gestures, kept light.
- **Why a second player:** the web view's `<video>` only has AVFoundation behind it (MP4/M4V/MOV, H.264/HEVC/AAC). Nothing in the web layer can change that, so those files open in a full-screen VLCKit player instead (`ScrayVLCPlayer.swift`, MobileVLCKit ~> 3.6 in the podspec). It is deliberately not the web player: no FLS pause menu, bookmarks, markers or dock. Layering VLC under the web view to keep those was considered and left for later - much bigger, and the canvas frame grabs couldn't work on a native picture anyway.
- **Gestures:** tap shows/hides the controls; double tap left third −10s, right third +10s, middle play/pause; drag sideways scrubs (full width = 3 min or the whole video if shorter, seeks on release); drag down closes; pinch zooms 1–5× and moves with the pinch. Buttons: ✕, ⏭ next in the list, ⟳ turn sideways (FLS-style 90° clockwise - the app is portrait-locked; a wide video turns by itself once), play/pause, slider.
- **player.js:** the "can't play on iOS" check now calls `window.scrayPlayInVlc` first; the old message only shows on an IPA without VLC. `.rm`, `.rmvb`, `.asf` added to that list (they used to reach Plyr and fail silently). A Plyr decode error (code 3 - e.g. an .mp4/.webm with a codec iOS doesn't do) retries once in VLC. On close: ≥10s watched counts a view plus the seconds to time_viewed (same thresholds as WATCH TRACKING; nothing for a wholesale preview); ⏭ plays next, otherwise the web player resets. History was already added before the hand-off.
- **Bridge:** new `vlcPlay` - `{ url }` for OneDrive/Hetzner (the fresh downloadUrl), `{ localPath }` for a phone file (VLC can't read scray-video://). Resolves on close with position, duration, watched, ended, next.
- **Library scan:** `BookmarkStore.videoExtensions` now also takes wmv, asf, flv, mpg, mpeg, rm, rmvb, webm, so those files on the phone show up; the in-app browser's Downloads list uses the same set.
- **Native only:** Picker runs in a browser with no VLC, so there's no Picker counterpart.
- **Deploy:** needs a new IPA (new pod + Swift). Web files alone on an old IPA keep the old message. Not compiled here (no Xcode) - first build is the real check; if Xcode complains about the delegate methods it's VLCKit header nullability, the explicit selectors are what VLC calls.

### picker 15.64 / native 15.76 — test: Sort stash results by duration diff
<!-- 2026-09-29T19:45Z -->
- StashDB results (search, and studio / performer views): a third sort, Duration diff, beside Best match and StashDB order - the scene closest in length to the file first (by % apart), scenes with no runtime last in StashDB's order. Shown whenever the file's length and at least one scene's are known. In a hunt it sticks from file to file like the other two.
- Stash hunt bulk check: Each file shows its… Closest length (as well as Best match / StashDB #1), and Sort… Duration diff ↑ (as well as Files / Confidence ↓) - rows closest in length first, rows with no lengths to compare after the rest to decide on.
- scray-stash-nav.js and scray-stash-hunt.js, identical in both apps.

### picker 15.63 / native 15.75 — test: Save project workflow rules
<!-- 2026-09-29T15:08Z -->
- Saved the user workflow in root AGENTS.md so future tasks follow the test/stable version lifecycle, per-repo changelog updates merged by the browse page, separate find-and-replace code blocks on web, and picker/native shared UI synchronization. No application code changed in this repo.

### browse 15.112 / native 15.74 — test: Hetzner pill shows the fetch progress
<!-- 2026-09-28T20:50Z -->
- Native: tapping Hetzner (next to Add) hides the button at once and draws the Hetzner pill straight away; the fetch runs in the pill, not on the button. The pill shows the overall % with a bar filling behind the text and the time so far, then the step and its count: 1/3 Listing the box (1,000 of 6,429 · 15%), 2/3 Saving to the library (then +new · −gone · on phone), 3/3 Syncing scores & bookmarks (x of y, then checking this phone's own files, finishing). At the end: ✅ N videos · +new · done in m:ss for a moment, then the usual label. A re-fetch from the pill shows the same. Taps on the pill do nothing while it runs, and only one fetch runs at a time; the quiet re-list after a box rescan now waits for a running fetch instead of overlapping it.
- api.php: hetzner_list's first page also returns total, the box's whole count, for the pill's "of".

### browse 15.101 / picker 15.62 / native 15.73 — test: Private folders hidden until the PIN
<!-- 2026-09-28T15:27Z -->
- 🔒 Private folders: chosen folders (and everything under them) are hidden until a PIN is entered. One PIN everywhere. A lock to stop someone who picks up the device, not encryption; nothing shows while locked (no placeholder).
- api.php: new `private_get` (folders, has_pin, optional keys = video_keys with any copy in a private folder), `private_unlock` (PIN check, 0.9 s delay on a wrong PIN) and `private_save` (first save sets a 4–12 digit PIN; later saves need the current PIN; can change it). Stored in app_state (`private_folders`, `private_pin` as a password hash). Helpers sit above the switch.
- api.php fix: `scrayPlaylistFind` moved above the switch; it was declared inside a case, so any case that jumped past it couldn't call it.
- Picker + Native: new `scray-private.js` (loaded right after db.js; native index.html list updated). Wraps getAllVideos so lists, tags, views, wholesale and the hunt pool leave private files out; History and Basket skip them (history total too); hunt open-match rows and nav library copies filtered. Locks again every time the app opens and after 5 min in the background; locking stops a private file that's playing and closes the hunt/preview.
- Settings ▸ 🔒 Private folders: status, Unlock/Lock, Manage… (pick folders from a searchable list with counts, remove with ✕, change PIN).
- Browse: new `scray-private-page.js`; 🔒/🔓 button in the header of migrate.html and data-explorer.html (locked on every page load). Migrate hides private files, their folder destinations, dest-tree / dest-search folders and OneDrive dest folders; Data explorer hides their rows; the 📁 Folder dialog hides the folders.
- Not covered yet: server-side counts/tiles may still include hidden files; the DB console's raw SQL; bulk-stash, stash-manual and manage-data pages.
- Native deploy: web only (index.html + new scray-private.js), no IPA.

### picker 15.61 / native 15.72 — test: Hunt bulk check can add the next 60
<!-- 2026-09-28T15:20Z -->

- **picker** — `staging - 15.61 test: Hunt bulk check can add the next 60`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.72 test: Hunt bulk check can add the next 60`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked:** ⚡ Bulk said *The first 60 of 155 - check again for more*, but there was no way to reach the rest. Opening it again started from the same 60, since the unmatched ones stay first in the scope.
- **Now:**
  - Once a check has finished, its header has **+ Next 60 (95 more)** (`moreBulk`).
  - The next files in the scope that still aren't matched or hidden join the list under the others and are checked the same way. The list scrolls to them, unless sorted by confidence.
  - Everything above stays as it was: results, ticks, the order and tick-mark settings. *Search all again* and *Match ticked* take in the whole list.
  - Repeat until the scope is done; the button goes when nothing's left. The note now says *+ Next 60 adds more*.
- **Tested:** `node --check`. In jsdom, a 155-file scope:
  - 60 rows, *+ Next 60 (95 more)*;
  - with row 4 ticked, + Next → 120 rows, row 4 still ticked, *+ Next 35 (35 more)*;
  - again → 155 rows, no button.

### picker 15.60 / native 15.71 — test: Hunt swipe options fill the lower part of the card
<!-- 2026-09-28T14:15Z -->

- **picker** — `staging - 15.60 test: Hunt swipe options fill the lower part of the card`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.71 test: Hunt swipe options fill the lower part of the card`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** the five swipe-left buttons should all fit between the card's foot and where the third one started, so they're all within thumb reach.
- **Change:** the options column now starts 40% of the way down the card and runs to its foot (`SW.trayFrom = 0.4`; before, it ran the full height). Five buttons at 40%–100% of the card, in the same order: 🚫 Never · 📁 · ⏭ Next · 🏷 · ✏️ Details. The swipe-right *Recent files* hint still spans the whole card.
- **Tested:** `node --check`. Rendered in Chromium with a real touch swipe on a 664 px card: the column runs from 40% (y 326) to the foot (y 724), all five buttons in it.

### browse 15.97 / picker 15.59 / native 15.70 — test: Studio performer list asks StashDB as you type
<!-- 2026-09-28T14:10Z -->

- **picker** — `staging - 15.59 test: Studio performer list asks StashDB as you type`: `scray-stash-nav.js`.
- **native** — `stg-native - 15.70 test: Studio performer list asks StashDB as you type`: `assets/web/scray-stash-nav.js` (web only, no IPA). Byte-identical to Picker's.
- **browse** — `staging-browse - 15.97 test: Studio performer list asks StashDB as you type`: `api.php`.

- **Asked for:**
  - The name should just show up, without tapping *Search this studio's performers*.
  - And *Sylvie* is one of Leila Cove's aliases on StashDB, so she should have been found by that alone, whatever the studio credited her as.
- **As you type (`runPerfFind`):**
  - No button. 450 ms after typing stops (2+ letters), the studio's Performer list asks StashDB (`studio_perf_find`), once per term.
  - Whoever comes back is added to the list in place. Only the list under the box is redrawn (`ddListInner`, split out of `studioHtml`), so the box keeps the keyboard.
  - A line under the list says *Looking on StashDB for more…* while it asks, or *Nobody else at this studio goes by "…" on StashDB*.
- **Aliases on the server (`studio_perf_find`, a third step):**
  - 15.94's `queryPerformers` with `studio_id` + `names` evidently didn't return her for "sylvie", although the alias is on her profile.
  - Now also StashDB's own `searchPerformer`, the one the Find box uses, which does match aliases (12 at most). Each one not already found is checked for a scene at this studio: one request, a scene count per candidate via `queryScenes` with the studio and performer. Those with any are kept.
  - Steps 1 (names/aliases query) and 2 (scene credits, 15.96) are unchanged. It fails only if all three do.
- **Tested:** `php -l`; `node --check`.
  - The op in a PHP harness where steps 1 and 2 find nothing: `searchPerformer` gives Leila Cove (aliases …Sylvie…) and *Sylvie Other*; the counts are 3 and 0 → only Leila Cove comes back.
  - In jsdom, typing *s … sylvie* quickly: one request (*sylvie*); after the pause the list shows *Leila Cove aka Behautti Bangz, Sylvie, Sylvie Sterling*; the same box still focused. *zzz* → the "nobody else" line.

### browse 15.96 / picker 15.58 / native 15.69 — test: Studio performer search finds scene credits
<!-- 2026-09-28T13:58Z -->

- **picker** — `staging - 15.58 test: Studio performer search finds scene credits`: `scray-stash-nav.js`.
- **native** — `stg-native - 15.69 test: Studio performer search finds scene credits`: `assets/web/scray-stash-nav.js` (web only, no IPA). Byte-identical to Picker's.
- **browse** — `staging-browse - 15.96 test: Studio performer search finds scene credits`: `api.php`.

- **Reported:** on Exploited College Girls' view, *Search this studio's performers for "sylvie"* said nobody. But one of the studio's scenes (*School Cheer Team Sweetheart*) credits **Leila Cove as Sylvie**.
- **Cause:** 15.94's search asked StashDB for this studio's performers by name or *alias* (`queryPerformers` `names`). "Sylvie" isn't one of Leila Cove's aliases on StashDB. It's how that one scene credited her (the per-scene `as`), which that query doesn't look at.
- **Fix (`studio_perf_find`):**
  - Still the name / alias query first.
  - Then StashDB's scene search (`searchScene`, which does index credited names), twice: *"<studio name> sylvie"* and *"sylvie"*, 40 scenes each.
  - Only this studio's scenes, or those of studios under it, are kept. Every performer in them whose name, alias or credit matches is taken, with the credit, e.g. *Leila Cove as Sylvie*.
  - The app sends the studio's name along; without it, the server looks it up.
  - Nobody → *not as a name, an alias or a scene credit*. An error only when both parts fail.
- **App:** credits from the search join the performer's *as …* in the list (`studioOptions`), so she shows as **Leila Cove as Sylvie**, ready to pick.
- **Tested:** `php -l`; `node --check`. The op in a PHP harness with a stand-in StashDB:
  - no alias hit, then the scene search → *Leila Cove*, `as: ["Sylvie"]`;
  - another studio's "Sylvie" left out;
  - the calls were queryPerformers, searchScene("Exploited College Girls sylvie"), searchScene("sylvie").
  - Not run against StashDB itself. It depends on its scene search matching the credit, as the search view did in the screenshot.

### browse 15.95 / picker 15.57 / native 15.68 — test: Aliases in every performer search list
<!-- 2026-09-28T13:40Z -->

- **picker** — `staging - 15.57 test: Aliases in every performer search list`: `scray-stash-nav.js`, `scray-stash-edit.js`, `scray-config.js`, `randomiser.js`.
- **native** — `stg-native - 15.68 test: Aliases in every performer search list`: `assets/web/scray-stash-nav.js`, `assets/web/scray-stash-edit.js`, `assets/web/scray-config.js`, `assets/web/randomiser.js` (web only, no IPA). The nav and edit files are byte-identical to Picker's; the config and randomiser patches are the same in each.
- **browse** — `staging-browse - 15.95 test: Aliases in every performer search list`: `api.php`, `data-explorer.html`, `migrate.html`, `stash-manual.html`, `scray-stash-profiles.js`.

- **Reported:** in a hunt, the search results' Performer filter found nobody for *syl*: the scene credits her by a different name.
  - Asked for: aliases in every performer search dropdown, the Scray pages included.
- **Two kinds of alias, shown the way the cards do:**
  - **as …**: what a scene credited them as (StashDB's per-scene `as`, kept in `stash_performers.as_name`).
  - **aka …**: StashDB's alias list for the performer.
  - Every list below matches on both as well as the name.

**Where:**
- **Stash navigator's search results, Performer filter** (`rfCounts`, `rfilterHtml`):
  - each performer shows *as …* from these results' credits and *aka …* from StashDB;
  - the list's search matches them. The server's scene cards now carry each cast member's `aliases`.
- **A studio's Performer list:** since 15.94, and it now also gets aliases from the cast of loaded scenes.
- **Find a studio or performer box:** library results found by a credited-as name say *as …* (op `local` matches `as_name`, ranked after name matches); StashDB results found by an alias say *aka …* (15.94).
- **Stash details form, Performers** (`scray-stash-edit.js`, Picker and Native):
  - your library's names show *as …* and are found by them (`stash_edit_vocab` now sends `as`);
  - *Search StashDB* results found by an alias say *aka …*.
- **data-explorer / migrate / stash-manual edit cells (`openCombo`):** the same. Library names show and match *as …*; data-explorer's and migrate's StashDB results show *aka …* (stash-manual has no StashDB search).
- **Profiles page (`scray-stash-profiles.js`):** library results *as …*, StashDB results *aka …*.
- **Picker / Native's Performers filter cloud** (`showTagCloudModal`, *Narrow this list*):
  - a performer is found by a credited-as name, and the pill says *as …*;
  - `stash_names` sends an `as` map (name → credited-as names, 6 at most);
  - `scrayStashNames.asFor(name)`. Its cache key is now v2, so it's fetched afresh once.

**api.php:**
- `stash_nav` cards: `performers { as performer { … aliases } }` (falls back without), cast `aliases`.
- `stash_edit_vocab` / `stash_vocab_list` performers: `as` (8 at most).
- `local`: matches credited-as names, returns `as`.
- `stash_names`: `as` map.

**Tested:**
- `php -l`; `node --check` on every JS file and every page's script. The vocab SQL on an in-memory table: *Riley Reid* → `Paige,Sylvia`, blanks ignored.
- In jsdom:
  - the navigator's Performer filter, "syl" → *Anna Blonde as Sylvia aka Anna B* and *Kara aka Sylvie K*;
  - the details form, "syl" → *Anna Blonde as Sylvia*, then Search StashDB adds *Zed aka Sylvana*;
  - data-explorer's and stash-manual's `openCombo`, "syl" → *Anna Blonde as Sylvia*, and data-explorer's StashDB *Zed aka Sylvana*.
- Not run against StashDB or the live database.

### browse 15.94 / picker 15.56 / native 15.67 — test: Studio performer list shows and searches aliases
<!-- 2026-09-28T13:15Z -->

- **picker** — `staging - 15.56 test: Studio performer list shows and searches aliases`: `scray-stash-nav.js`.
- **native** — `stg-native - 15.67 test: Studio performer list shows and searches aliases`: `assets/web/scray-stash-nav.js` (web only, no IPA). Byte-identical to Picker's.
- **browse** — `staging-browse - 15.94 test: Studio performer list shows and searches aliases`: `api.php`.

- **Asked:** can the Stash modals' performer searches only find a performer's listed name, not an alias they used for a studio? Yes. A studio's Performer list only had StashDB's names, and only the 100 with the most scenes there, so an alias read off a video couldn't find anyone.
  - Wanted: list performers the way scene cards credit them (*Performer A as Alias A*), and let the alias be searched.
- **The studio view's Performer list (`studioOptions`, `studioHtml`, `paintStudioList`):**
  - Each performer shows **as …**: the names they're credited as in this studio's scenes loaded so far (the cast's `as`, as on the cards).
  - Also **aka …**: their StashDB aliases, the first 4, then +N.
  - The list's search box matches the name, the as-credits and every alias. Typing *paige* finds *Riley Reid aka Paige Riley*.
  - Performers in the loaded scenes who aren't among the server's 100 are added too.
  - **🔍 Search this studio's performers for "…" (names and aliases)** sits under the list once 2+ letters are typed. It asks StashDB (`stash_nav` op `studio_perf_find`: `queryPerformers` with `studio_id` + `names`, which StashDB matches against names and aliases, 40 at most, most scenes first). Whoever comes back joins the list, ready to pick, with their aliases. If nobody comes back, it says so.
- **api.php:**
  - The studio profile's performer query also asks for `aliases` (falls back without).
  - The new `studio_perf_find` op.
  - `scrayStashNavAliases()` tidies alias lists: no repeat of the name, 12 at most.
  - The Find box's performers carry `aliases`. StashDB's `searchPerformer` already matched aliases, but the list never said so.
- **Find a studio or performer box:** a StashDB performer found by an alias now says which, e.g. *Candace Cage · aka Jade Cage*.
- **Tested:**
  - `php -l`; `node --check`.
  - In jsdom with a stand-in server:
    - the studio list shows *Riley Reid aka Paige Riley*, *Katie Jordin as Katie J* and a cast-only performer;
    - "paige" and "katie j" narrow to the right one;
    - "jade" finds none, then the StashDB button adds *Candace Cage aka Jade Cage, Candi*;
    - the Find box shows *aka Jade Cage*.
  - Not run against StashDB itself. If its schema lacked `names` on `PerformerQueryInput`, the button would say StashDB refused, and nothing else changes.

### picker 15.55 / native 15.66 — test: Hunt bulk details open over bulk, preview over all, compact cards
<!-- 2026-09-28T12:35Z -->

- **picker** — `staging - 15.55 test: Hunt bulk details open over bulk, preview over all, compact cards`: `scray-stash-hunt.js`, `scray-stash-nav.js`.
- **native** — `stg-native - 15.66 test: Hunt bulk details open over bulk, preview over all, compact cards`: `assets/web/scray-stash-hunt.js`, `assets/web/scray-stash-nav.js` (web only, no IPA). Both byte-identical to Picker's.

**Reported after 15.54 / 15.65:**
- Result cards should be more compact, with smaller titles.
- ▶ in bulk didn't put the video on screen as ▶ does elsewhere.
- 🔎's Back to bulk didn't come back to bulk. It should just open a module on top of the bulk one, with the full Stash results, and closing it goes back to bulk.

**🔎 (`peekBulk`, rebuilt):**
- **Cause:** 15.54 hid the sheet, and on close rebuilt the hunt's own card (`resume()`). The rebuilt card was appended after the sheet at the same z-index (2147483647), so it covered the sheet. Back to bulk looked like it went back to the hunt, not to bulk.
- **Now:**
  - The sheet stays as it is. The file's Stash modal opens on top of it (appended after it, same z-index): lookup, search with every card, Accept & submit, details.
  - The hunt's own card is left alone rather than rebuilt. It steps out of the `#stashModal` id (`stashModalHuntAside`, hidden) so `showStashModal` doesn't remove it. It takes the id back when the look closes.
  - Close, or ✕ Back to bulk, and the bulk sheet is simply there again: still checking, ticks, sort and scroll untouched.
  - 🎯 Hunt it still leaves bulk for that file. Closing the bulk sheet also puts the hunt's card back if a look never closed the usual way.

**▶ (`scrayStashNav.preview`):**
- It takes one overlay or several. Bulk's ▶ hides the sheet *and* the hunt's card under it, so the player is what's on screen, as with ▶ elsewhere. *Back to Stash* brings both back.
- While a bulk check is open, any preview (e.g. ▶ inside a 🔎 look) hides the sheet too, and brings it back after.

**Compact cards:**
- **The navigator's result cards (everywhere):** title .82rem (was .95), sub .72rem, less padding and gaps, cover 36% wide (was 40%), cast chips smaller, Accept & submit a touch smaller (.95rem).
- **Bulk rows:** filename .7rem, scene title .76rem (was .84), sub .7rem, tighter padding, smaller 🔎 / ▶.

**Tested:** `node --check`. In Chromium with a stand-in `showStashModal` that stacks like the real one:
- bulk on top;
- 🔎 → that file's modal on top, sheet still displayed;
- Back to bulk → the sheet on top, the hunt's card back as `#stashModal` and visible underneath;
- ▶ on a row → sheet and hunt card hidden; ended → sheet back on top;
- ▶ inside a look → sheet and look hidden; ended → the look back on top.

### picker 15.54 / native 15.65 — test: Hunt bulk magnifier opens full details and returns to bulk
<!-- 2026-09-28T12:20Z -->

- **picker** — `staging - 15.54 test: Hunt bulk magnifier opens full details and returns to bulk`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.65 test: Hunt bulk magnifier opens full details and returns to bulk`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** 🔎 in ⚡ Bulk left the bulk check (it ended it and hunted that file). It should show the file's full details and come back to bulk.
- **What it does (`peekBulk`):**
  - 🔎 hides the bulk sheet and opens that file in the ordinary Stash modal: fingerprint lookup, the search with every card, Accept & submit, details, preview.
  - A bar on top: *⚡ From the bulk check · 2 of 12*, with **⚡ Back to bulk**, or just Close.
  - The file gets the hunt's 🎯 pills, carried names and search order, as the hunt's own file does (`optsFor` knows it, `S.peek`).
  - Back to bulk puts the hunt's own file back underneath and the sheet on top as it was: still checking in the background, with ticks, sort, tick mark and scroll kept.
  - A match made in there shows on its row as *✅ Matched - in the Stash modal* and counts in the hunt. Unmatching it before going back puts the row back.
  - A rename there follows the row.
  - **🎯 Hunt it** in the bar does what 🔎 used to: ends the bulk check and makes that file the hunt's.
- **Tested:** `node --check`. In jsdom, with a stand-in `showStashModal`:
  - 🔎 on row 2 opens b.mp4 with the bulk bar, sheet hidden, hunt pills on;
  - matched there, then Back to bulk: the hunt's a.mp4 underneath, sheet back, row 2 *Matched - in the Stash modal*, matched count 1;
  - 🔎 then 🎯 Hunt it on row 3: bulk gone, c.mp4 is the hunt's file.

### picker 15.53 / native 15.64 — test: Hunt bulk preview button on every row
<!-- 2026-09-28T12:12Z -->

- **picker** — `staging - 15.53 test: Hunt bulk preview button on every row, adjustable tick mark` (15.52 and 15.53 in one): `scray-stash-hunt.js`.
- **native** — `stg-native - 15.64 test: Hunt bulk preview button on every row, adjustable tick mark` (15.63 and 15.64 in one): `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** in ⚡ Bulk, a play button just below the 🔎 for previewing.
- **What it does:**
  - Every row has **▶** under 🔎. On matched rows, which have no 🔎, it's there on its own.
  - It plays the file as the hunt bar's ▶ does (`scrayStashNav.preview`, from 30% in). The bulk sheet steps aside while it plays, and *Back to Stash* brings it back as it was: ticks, order and scroll.
  - Tapping ▶ doesn't tick the row.
- **Tested:** `node --check`. In jsdom:
  - the row shows 🔎 / ▶;
  - ▶ previews that row's file with the sheet as the overlay;
  - the row stays unticked.

### picker 15.52 / native 15.63 — test: Hunt bulk tick mark adjustable
<!-- 2026-09-28T12:10Z -->

(Shipped with 15.53 / 15.64 - the version files went straight on.)

- **Asked for:** the Tick 90+ button's 90 should be adjustable: start at 90, dial up or down.
- **What it does:**
  - A row of its own: *Tick all at* **− 90 +** **☑ Tick 90+ (n)**.
  - − and + go in steps of 5, onto the nearest 5 first (87 → 85 or 90). The number can also be typed (0–100). It's 16 px so iOS doesn't zoom.
  - The button follows: *☑ Tick 85+ (3)*, or *☐ Untick 85+* once those are all ticked. It's kept for the rest of the hunt (`S.bulkMin`) and starts at 90.
  - Changing the mark doesn't untick anything already ticked.
- **Tested:** `node --check`. In jsdom, rows scoring 50 / 95 / 87 / 91 / 84:
  - 90 → 2; − → 85 → 3, ticked;
  - − → 80 → 4;
  - typed 87 → 3; + → 90 → 2.

### picker 15.51 / native 15.62 — test: Hunt bulk Match ticked shows its progress
<!-- 2026-09-28T12:05Z -->

- **picker** — `staging - 15.51 test: Hunt bulk Match ticked shows its progress`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.62 test: Hunt bulk Match ticked shows its progress`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** a % status once Match ticked is tapped.
- **What it does:**
  - While the ticked files are submitted (one at a time, as before), the button reads *Matching… 40%*.
  - Above the buttons, a green bar and a line: *✓ Matching · 40% · 4 of 10*, with *· N failed* in red when any fail.
  - At 100% it reads *Finishing… · updating names…* while the studio / performer names and the S button refresh. Then the bar goes and the rename question comes up as before.
  - Renaming the matched files afterwards uses the same bar (*✎ Renaming · 50% · 2 of 4*), and the question line counts too.
- **Tested:** `node --check`. In jsdom, four 90+ files, the third refused by the stub:
  - 25%, 50%, then 75% · 1 failed;
  - then the bar hides, and *Match ticked (1)* is left for the one that failed.

### picker 15.50 / native 15.61 — test: Hunt bulk check sorts by confidence and ticks 90 plus
<!-- 2026-09-28T11:58Z -->

- **picker** — `staging - 15.50 test: Hunt bulk check sorts by confidence and ticks 90 plus`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.61 test: Hunt bulk check sorts by confidence and ticks 90 plus`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** in ⚡ Bulk, sort by confidence, and a "select all above 90" button.
- **Sort: Files | Confidence ↓** (a second row under *Each file shows its*):
  - Confidence puts the rows to decide on first, highest score first (of the scene each row shows, best match or StashDB #1). Then the ones still being checked, then nothing found, then those already matched. Ties keep the files' order.
  - Rows move into place as their results arrive. The pick is kept for the rest of the hunt (`S.bulkSort`).
  - Done with the CSS `order` of each row (`bulkRank`), so row indexes, ticks and taps are unchanged.
- **☑ Tick 90+ (n):**
  - Ticks every row still to decide whose shown scene scores 90 or more. With them all ticked, it reads *☐ Untick 90+* and takes them off again.
  - It only ticks: *✓ Match ticked* is still a separate tap after looking, and nothing is ticked when the check opens.
  - This relaxes the earlier "no tick-all" rule as asked, for 90+ only.
- **Tested:** `node --check`. In jsdom, five files scoring 50 / 95 / none / 91 / 89.9:
  - Files order as they came; Confidence → 95, 91, 89.9, 50, none;
  - Tick 90+ (2) ticks the 95 and 91 (Match ticked (2)); again unticks them;
  - back to Files order.

### picker 15.49 / native 15.60 — test: Hunt bulk check toggles best match or StashDB order
<!-- 2026-09-28T11:50Z -->

- **picker** — `staging - 15.49 test: Hunt bulk check toggles best match or StashDB order`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.60 test: Hunt bulk check toggles best match or StashDB order`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** in ⚡ Bulk, a toggle between best match and StashDB order.
- **What it does:**
  - Above the list: *Each file shows its* **Best match | StashDB #1**.
  - StashDB #1 shows StashDB's first result for each file. Its line says e.g. *StashDB's #1 of 3 · best match is #3 (93)*, or *also the best match*.
  - Best match shows the highest-scoring result, as before: *best of 3 · #3 on StashDB*.
  - Switching changes the scene shown on every row still to decide, without searching again (each row keeps all its results). A row whose scene changes loses its tick, so a tick is always on the scene you saw. Matched and matching rows aren't touched.
  - It's the same setting as the search's Best match / StashDB order (15.43, `S.sort`). It starts on StashDB order, and a pick in either place carries to the other until the hunt is closed.
- **Also fixed:** since 15.41 the bulk search was scored against the file's words plus the folder's carried names. It's scored against the file's own words again (`baseWords`), as the comment always said. The search itself still includes them.
- **Tested:** `node --check`. In jsdom, a file whose three results score 20 / 40 / 93:
  - opens on StashDB #1, *First*;
  - ticked, then Best match → *Third*, unticked, `S.sort` = match;
  - back to StashDB #1 → *First*;
  - the search carried the folder's name, the score term didn't.

### picker 15.48 / native 15.59 — test: Hunt scope button wraps instead of cutting off
<!-- 2026-09-28T11:45Z -->

- **picker** — `staging - 15.48 test: Hunt scope button wraps instead of cutting off`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.59 test: Hunt scope button wraps instead of cutting off`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Reported:** the hunt bar's 🎯 scope button read *📁 fh18 · 3 …*: the count left was cut off (ellipsis) beside ⚡ Bulk and the score.
- **Change:** the button's text is a size smaller (.72rem, was .8rem) and wraps onto a second line when it doesn't fit, instead of being cut off. The rest of the bar is unchanged.
- **Tested:** `node --check`. Rendered in Chromium at 390 px (one folder: one line) and at 340 px (*📁 2 folders · 🏷 fh18 · 0 left*: two lines, nothing cut).

### picker 15.47 / native 15.58 — test: Search pills re-run the search when tapped
<!-- 2026-09-28T11:40Z -->

- **picker** — `staging - 15.47 test: Search pills re-run the search when tapped`: `scray-stash-nav.js`.
- **native** — `stg-native - 15.58 test: Search pills re-run the search when tapped`: `assets/web/scray-stash-nav.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** tapping a pill under the search box, or anything else that changes the search words, should run the search again by itself. Search is only for words typed by hand.
- **What it does (the Stash navigator's search view, hunt or not):**
  - The folder-tag pills (7htz, classics, fh18…) and the mapped-studio pills that toggle words, and 15.41's 📌 carried names, put their words in or take them out as before. The search then runs 350 ms later (`searchSoon`), so a few quick taps make one search with all of them.
  - Typing in the box cancels a search still to come from a pill, so it waits for Search / Enter as before.
  - Already searching straight away, unchanged: de-Camel, Filename, and the 🎯 studio / performer pills' menu (*Add to the search & search* / *Take out & search again*). Those pills still open their menu, which also offers Filter these results and Open the page.
  - Not changed: the lookup panel's word and tag pills (before the navigator opens). Those build a search term to start from, and Search there opens the navigator.
- **Tested:** `node --check`; in jsdom:
  - two folder-tag pills tapped in quick succession → one search, *Riley ray classics fh18*;
  - a pill tapped and then the box typed in → no search until Search.

### picker 15.46 / native 15.57 — test: Hunt swipe options with Never at the top and Details at the bottom
<!-- 2026-09-28T11:32Z -->

- **picker** — `staging - 15.46 test: Hunt swipe options with Never at the top and Details at the bottom`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.57 test: Hunt swipe options with Never at the top and Details at the bottom`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** swap Details and Never in the swipe options.
- **Change:** the options now run, top to bottom: 🚫 Never · 📁 This folder / All files · ⏭ Next · 🏷 Tag · ✏️ Details. Each does what it did. The hunt bar's own buttons are unchanged.
- **Tested:** `node --check`.

### picker 15.45 / native 15.56 — test: Hunt swipe left for Next at 55 percent of the card
<!-- 2026-09-28T11:30Z -->

- **picker** — `staging - 15.45 test: Hunt swipe left for Next at 55 percent of the card`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.56 test: Hunt swipe left for Next at 55 percent of the card`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** after trying 15.44, 75% was too far. The point in the screenshot, where the card still said *Keep going for Next*, was about right. The card had moved about 58% of its width there.
- **Change:** `SW.nextShare` goes from 0.75 to 0.55, so that point now reads *Let go: Next*. Everything else is as in 15.44.
- **Tested:** `node --check`.

### picker 15.44 / native 15.55 — test: Hunt swipe left across 75 percent of the card goes Next
<!-- 2026-09-28T11:25Z -->

- **picker** — `staging - 15.44 test: Hunt swipe left across 75 percent of the card goes Next`: `scray-stash-hunt.js`.
- **native** — `stg-native - 15.55 test: Hunt swipe left across 75 percent of the card goes Next`: `assets/web/scray-stash-hunt.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** swipe left to go Next back, but only with a much wider swipe: the card dragged over 75% of the way left.
- **What it does:**
  - Past `SW.nextShare` (0.75) of the card's width at the moment of letting go, the card flies off and the next file slides in, as ⏭ does. Speed doesn't matter; no flick detection is back.
  - Anything shorter (45 px or more) opens the options as in 15.41, ⏭ Next still among them.
  - It also works from the options already open: keep dragging left.
  - While dragging, once there's room between the card and the options, a dashed box says *⏭ Keep going for Next*. Past 75% it turns solid purple and says *⏭ Let go: Next*, so it's clear before letting go. Drag back under the mark and it's back to Keep going.
- **Tested:** `node --check`. Touch events in jsdom on a 360 px card:
  - 60 px and 200 px open the options;
  - 280 px (78%) shows *Let go: Next* and goes Next.

### picker 15.43 / native 15.54 — test: Hunt keeps the search order picked until it is closed
<!-- 2026-09-28T11:15Z -->

- **picker** — `staging - 15.43 test: Hunt keeps the search order picked until it is closed`: `scray-stash-nav.js`, `scray-stash-hunt.js`.
- **native** — `stg-native - 15.54 test: Hunt keeps the search order picked until it is closed`: `assets/web/scray-stash-nav.js`, `assets/web/scray-stash-hunt.js` (web only, no IPA). Both byte-identical to Picker's.

- **Asked for:** a hunt's searches start in StashDB order. Once Best match is picked, stay on it (or whichever was picked last) until the hunt is closed.
- **What it does:**
  - Tapping Best match or StashDB order on a hunt search tells the hunt (`setSearchSort`). It keeps the pick in the run (`S.sort`).
  - Each later search opens in that order (`searchSort()` in the navigator): the next files' cards, and a new search on the same card.
  - A new hunt starts on StashDB order again. Searches outside a hunt are unchanged (StashDB order, per card).
- **Tested:** `node --check`; in jsdom with the hunt:
  - card 1 opens in StashDB order; Best match reorders it;
  - card 2 opens in Best match, and still does after searching again;
  - picking StashDB order carries to card 3;
  - a new hunt opens in StashDB order.

### picker 15.42 / native 15.53 — test: Hunt details form starts with the last studio
<!-- 2026-09-28T11:05Z -->

- **picker** — `staging - 15.42 test: Hunt details form starts with the last studio`: `scray-stash-edit.js`.
- **native** — `stg-native - 15.53 test: Hunt details form starts with the last studio`: `assets/web/scray-stash-edit.js` (web only, no IPA). Byte-identical to Picker's.

- **Asked for:** as the search is pre-filled, the hunt's ✏️ details form should start with the last studio.
- **What it does:**
  - Opening the details form (✏️ in the hunt bar or the swipe options, or Enter details by hand) on the hunt's current file, with no studio yet, puts the studio of the hunt's last match in Studio (`scrayStashHunt.suggestStudio`, the same studio as the 🎯 search pill).
  - Underneath it: *🎯 The hunt's last studio - clear it if it's not this one*. The note goes as soon as the box is typed in.
  - A file that already has a studio, a bulk edit, and anything outside a hunt are unchanged. Nothing is saved until Save.
- **Tested:** `node --check`; the form in jsdom:
  - hunt with an empty studio → pre-filled, with the note;
  - hunt with a studio already set → left alone, no note;
  - no hunt → empty.

### browse 15.89 / picker 15.41 / native 15.52 — test: Hunt Next in the swipe options, compact result cards, names carried per folder, stronger length score
<!-- 2026-09-28T10:55Z -->

- **picker** — `staging - 15.41 test: Hunt Next in the swipe options, compact result cards, names carried per folder, stronger length score`: `scray-stash-hunt.js`, `scray-stash-nav.js`.
- **native** — `stg-native - 15.52 test: Hunt Next in the swipe options, compact result cards, names carried per folder, stronger length score`: `assets/web/scray-stash-hunt.js`, `assets/web/scray-stash-nav.js` (web only, no IPA). Both files byte-identical to Picker's.
- **browse** — `staging-browse - 15.89 test: Hunt Next in the swipe options, compact result cards, names carried per folder, stronger length score`: `api.php` (`scrayStashScore`).

**Asked for:**
- The quick swipe left to Next was too easy to set off. Drop it, keep the swipe for the options, and add Next to them, between folder and tag.
- A more compact search result: confidence, file length, scene length, difference and cast shape in one row; Accept & submit bigger and in the top half; everything else below.
- Confidence: lengths that match, or are within 0.2%, should count for much more (0.0% most, 0.1% and 0.2% close behind). With that and a word of the studio or a performer in the filename, 90+.
- A studio or performer name added to a folder's search is put into the next card's search too, to take out by hand if not wanted.

**Hunt swipes (`scray-stash-hunt.js`):**
- No more flick: a swipe left of any speed past 45 px opens the options, as the slow swipe did. The velocity tracking and `SW.flickV` / `SW.flickMin` are gone.
- The options are now ✏️ Details · 📁 folder · **⏭ Next** (purple) · 🏷 Tag · 🚫 Never. ⏭ sends the card off to the left and slides the next one in, as the flick did. The bar's own Next is unchanged.
- The first-hunts tip reads *Swipe ← for options, ⏭ Next among them · → recent files*.

**Names carried per folder (`scray-stash-hunt.js`, `scray-stash-nav.js`):**
- After every search in a hunt, the navigator tells the hunt (`hunt.searched(video, term, names)`) which names could have been added. Those are the hunt's studio and performer pills, the mapped-studio pills, what's already carried, and every studio, performer and alias in the results.
- The hunt keeps, per folder (`folderOf`), the ones that are in the searched words but not in the file's own words. It's per run (`S.carry`).
- The next file from that folder starts its search with its own words plus those names (`huntWords`, now used by advance, resume and hunt-now). Other folders are unaffected.
- On the card they're 📌 pills (amber, `hunt.carried(video)`). A tap takes the name out of the words (or puts it back). Search without it and it stops being carried. A name that's already a 🎯 pill isn't doubled.

**Result cards (`scray-stash-nav.js`, everywhere the navigator shows scenes):**
- Cover and title as before. The confidence moves out of the title into a row of five: **Conf · File · Scene · Diff · Cast**. The difference is shown as e.g. `0.1%`, and the full wording is in the tooltip.
- Within 0.2% the three length cells turn pale green. A confidence of 70+ gets the same tint.
- Then **Accept & submit**, full width and bold. Then the cast, tags / synopsis / why this score, and the other buttons (Take studio/performers, StashDB, Google, the tubes, In library).
- Profile views' fact grids are unchanged.

**Confidence (`api.php` `scrayStashScore`, used by the navigator, bulk-stash and the hunt's bulk check):**
- Length, by how far apart to one decimal, as the apps show it: 0.0% **+45**, 0.1% **+40**, 0.2% **+35**, then 1% +20, 3% +14, 5% +8 as before (was 20 for anything within 1%).
- **Words of names:** a performer whose whole name (or credited alias) isn't in the filename, but a word of it is (`riley`), now scores +10. The same goes for a studio at +8 (`brazzers` for Brazzers Exxtra). Words every studio shares (studio, media, films, video, xxx, teen, girls…) don't count, and neither do words under 3 letters.
- **The 90+ rule:** lengths within 0.2% plus the studio or a performer (whole or a word) is at least 96 / 93 / 90 for 0.0 / 0.1 / 0.2%. It's 3 more when both the studio and a performer are there, capped at 100. It shows as a *length + name* line under *why this score*.
- Scores already stored by bulk-stash (`stash_candidates.confidence`) keep their old figure until that file is searched again.

**Tested:**
- `php -l`; `node --check` on both JS files; Picker and Native copies `cmp`-identical.
- The new scorer on its own:
  - exact length + a performer word + a studio word → 99;
  - 0.1% → 96; 0.2% → 93; 0.3% → 61;
  - exact length with no names → 45;
  - exact length + studio name → 96; 0.2% + studio → 90;
  - no scene length → no floor.
- Hunt carry in jsdom:
  - names added in one folder start the next card's search in that folder, but not in another folder;
  - taking one out and searching drops it; taking all out empties the carry.
- The navigator in jsdom with the hunt:
  - card order is facts row → Accept → cast → more → foot;
  - the carried pill shows *on*, a tap takes it out, and a search then clears the carry.
- A 375 px render of the new card checked by eye.
- Not tried on the phone.

### native 15.51 — test: Hetzner pill shows the box total and what is on the phone
<!-- 2026-09-28T06:45Z -->

**native** — `stg-native - 15.51 test: Hetzner pill shows the box total and what is on the phone`: `assets/web/scray-hetzner.js`. Web only.

- **Asked for:** Picker's Hetzner pill says 5349, Native's said 4925. That difference is the files already on the phone, which Native shows as phone files rather than twice (since 15.10). Mac wanted the pill to show the actual total, with what's on the phone in brackets.
- **The pill:** *☁ Hetzner 5,348 (423 on phone)*.
  - Each fetch stores the box's count (`scray.hetzner.boxTotal`).
  - The pill shows that total, and in brackets however many aren't Hetzner rows here now - the ones on the phone.
  - So a file saved to the phone later, and dropped as a Hetzner row by the next sync's dedupe, moves into the brackets without the total changing.
  - Until a fetch has recorded the total, or when nothing is on the phone, it reads *☁ Hetzner (4,925)* as before.
  - *Remove* clears the stored total.
- **Picker's one more (5,349 vs 5,348):** most likely a file added by the background box rescan between the two counts. If a re-fetch still gives 5,348, compare the two lists.
- **Tested:** `node --check`. Not run on the phone.

### native 15.50 — test: Hetzner fetch - lighter catalogue check, progress on the pill, clearer errors
<!-- 2026-09-28T06:45Z -->

**native** — `stg-native - 15.50 test: Hetzner fetch - lighter catalogue check, progress on the pill, clearer errors`: `assets/web/scray-sync.js`, `assets/web/scray-sync-ui.js`, `assets/web/scray-hetzner.js`. Web only - but the phone's prd app (IPA b123) runs its bundled web code (15.45), so it needs an IPA build to get this.

- **Reported (two diagnostics reports + screenshot, b123):** *Hetzner fetch failed: Load failed*. **Asked for:** fix it; more detail on the pill while loading (counts going up, as in Picker); more helpful errors if it happens again.
- **What the reports showed:**
  - The Hetzner part worked: *5348 listed: 3 added, 4922 updated, 3 removed*, and a Hetzner file streamed.
  - What failed was the catalogue sync that follows (`scraySyncLibrary`), at `keycheck`: *Load failed* after 58-72 ms, with nothing in the PHP error log. The boot sync failed at the same call (*catalogue sync failed - using local data*).
  - The `pull` just before it - one request carrying every key - succeeded. `keycheck` asks in batches of 400, and was asking about all ~5,900 rows, the ~4,925 Hetzner ones included, so it sent about 15 requests back to back.
  - An answer that fast, which never reached `api.php`, is the host refusing the request (its firewall or rate limit) or the connection dropping. The app can't tell which, because WebKit reports all of them as *Load failed*.
- **The fix:**
  1. **The catalogue check only asks about this phone's own files.** `flagUncatalogued` exists to find phone files that aren't catalogued, were renamed elsewhere, or aren't uploaded yet. A Hetzner row came *from* the catalogue, so asking about it told us nothing and turned one or two requests into ~15. In the test library, 900 phone files + 5,000 Hetzner rows now take 3 requests, not ~15.
  2. **A failed batch is retried, then narrowed down.** After a 0.8 s pause it's tried again, then halved, down to single names. One file name the host won't pass costs only itself: it's left as it was (not flagged missing) and logged by name (`[sync] N name(s) the server wouldn't check`, also `window._scrayKeycheckRefused`). If nothing gets through and `ping` fails too, it stops at once with *the server isn't answering at all right now*. Extra tries are capped at 30 (⚙️ `spare`).
  3. **A failed check no longer sinks the sync.** The pull has already landed by then, so `scraySyncLibrary` returns `checkError` instead of throwing. The Hetzner fetch still completes, and says the check didn't finish.
- **Errors that say what happened (`scrayApiCall`):**
  - No answer: *keycheck: no answer from the server (failed after 58 ms) - refused before Scray saw it: usually the host's firewall or rate limit, or the connection dropping*. Or *…the connection dropped* if it took longer, or *…in 30 s* on a timeout.
  - An HTTP error whose body isn't JSON gives the page's title: *HTTP 403: host page: 403 Forbidden (answered by the host, not by Scray)*. 429 adds *the host is rate-limiting*; a non-HTML body is shown as *not JSON: …*.
  - Every error names its action (`[keycheck]`) and carries `kind` / `status` / `action`. *HTTP 404* still appears where it did, for the player's checks.
- **Hetzner fetch errors say which step failed:**
  - *Couldn't list the Hetzner box - … Nothing on the phone changed.*
  - *Listed the box, but couldn't save it to the phone's library - …*
  - *5,348 Hetzner videos are in the library, but syncing their scores, bookmarks and tags failed - … Tap the pill twice to try again.*
  The underlying error goes to the console as well.
- **Progress on the pill** (and the top Hetzner button):
  - *☁ Listing the box… 1,000 → 2,000 → … 5,348 videos* - pages of 1,000 now, not 2,000, so it moves more often;
  - *Saving 5,348 to the library…*, then *5,348 in the library · +3 new · −3 gone*;
  - *Syncing scores… 1,200 of 5,900* (every 100 rows);
  - *Checking the catalogue… 400 of 900*;
  - *Finishing…*;
  - then a toast: *✅ ☁ 4,925 Hetzner videos · +3 new*, or the ⚠️ version if the check didn't finish.
- **Tested:**
  - In jsdom with the real `scray-sync-ui.js` and a mocked API (900 phone + 5,000 Hetzner rows):
    - normal: 3 keycheck requests, and the progress steps above;
    - one name the host refuses: it's isolated and named, and the other 899 are still checked;
    - server down: it stops after 2 tries with the plain message, and the sync still returns.
  - `scrayApiCall` against mocked responses: a fast network failure, a 403 host page, a 429, a JSON 404 (still contains *HTTP 404*) and a non-JSON 500.
  - Not run on the phone.
- **Not confirmed:** which of the firewall or rate limit it was. The Hostinger access log for `action=keycheck` around 06:15-06:20 UTC would say (403 = firewall rule, 429 = rate limit). If it's a firewall rule tripped by a particular file name, the phone's console will now name the file.

### picker 15.40 / native 15.49 — test: Hunt sheets clear the dock, bulk extra search words
<!-- 2026-09-28T06:10Z -->

**picker** — `staging - 15.40 test: Hunt sheets clear the dock, bulk extra search words`: `scray-stash-hunt.js`. **native** — `stg-native - 15.49 test: Hunt sheets clear the dock, bulk extra search words`: `assets/web/scray-stash-hunt.js`. The same file in both. Web only.

- **Reported (screenshot):** the bulk check's footer (Close / Match ticked) sat under the corner-button dock. Mac says this happens a lot, so every new modal needs to keep clear of the dock. **Also asked for:** the bulk check should be able to add a search term to every file's search, with the usual suggestions (the last match's studio and performer, studio names from the path, and so on).
- **Clear of the dock:** `clearOfDock(el, basePad, cap)` is one helper for this - the scope sheet's own inline version, generalised. The dock (disguise.js) always draws on top, so while it sits in the lower half of the screen a sheet's bottom padding stops 8 px above it. It's re-measured on resize while the sheet is up. `cap` also caps an inner card's max-height to the space that's left. It's now used on:
  - the scope sheet;
  - the bulk check;
  - the recent-files list;
  - **the Stash modal itself** during a hunt and when checking a past match (its 82vh card is capped to fit), as its footer was under the dock in an earlier screenshot too.
  Rule for new modals: call it (or the same measurement) on anything full-screen.
- **Words for every search:** a box at the top of the bulk check, *Add words to every search…*, with *Search all again* (or Enter). The pills under it toggle their words in and out of the box, as in the navigator:
  - 🎯 the studio of the hunt's last match (green-outlined purple) and 🎯 its women (pink);
  - studio names the files' folder tags stand for (manage-data's mapping - the navigator's `studioSuggestions`);
  - the files' own tags, the commonest ten.
- **Search all again:**
  - It re-searches every row that isn't matched (found, nothing found, error, failed submit, not yet checked) with *the file's words + the box*. Ticks on those rows are cleared.
  - The fingerprint isn't asked again for rows that already had it, and matched rows are left alone.
  - The score is still measured against the file's own words, so confidence stays comparable.
  - The header says *searched with + …*.
- **Tested** in Chromium (390×700, with a stand-in dock 60 px off the bottom):
  - the Stash modal, bulk check, recent-files list and scope sheet all end above the dock;
  - the pills (last studio, last woman, tag) toggle in and out of the box;
  - Search all again searched only the two unmatched rows as *d Studio B* / *e Studio B*, scored against *d* / *e*, with no second fingerprint lookup.

### picker 15.39 / native 15.48 — test: Hunt list shows every file and finds renamed ones
<!-- 2026-09-28T05:55Z -->

**picker** — `staging - 15.39 test: Hunt list shows every file and finds renamed ones`: `scray-stash-hunt.js`. **native** — `stg-native - 15.48 test: Hunt list shows every file and finds renamed ones`: `assets/web/scray-stash-hunt.js`. The same file in both. Web only.

- **Reported (native 15.46, screenshot):** opening a file from the swipe-right list after it had been matched and renamed gave *That file isn't in the library here any more*. The list remembered a file by its key, which is made from the filename, so a rename moved it. The in-memory link to the file was also gone after a reload. **Also asked for:** the list should include every file, not just matches - skipped, never and so on.
- **Finding a file again:** each entry now also keeps the file's id (`oneDriveId`), size and length. A lookup tries, in order:
  1. the key;
  2. the file id - a OneDrive rename keeps it;
  3. size and length together, when exactly one file has both;
  4. for a match, the scene's title (and the studio if the title isn't unique), from the Stash names - this is what finds a renamed Hetzner file, whose id changes with its name.
  A file found under a new key has its entry updated, so the next look is direct. Entries written before this carry no id/size, so for those it's the key or the title.
- **Every file on the list:** ⏭ *Skipped* (Next, or leaving an unmatched file for another one, e.g. from the list or a bulk check's 🔎), 🚫 *Never*, ✅ *Matched* (in the modal, by fingerprint, or in a bulk check), and ↩︎ *Unmatched* (a match later undone - it stays on the list, at the top, instead of dropping off). One entry per file, newest state at the top, up to 100.
- **Using it:** filter chips at the top (All / Matched / Skipped / Unmatched / Never, with counts, only the ones present; back to All each time the list opens). A match opens its Stash details with *Back to the hunt* as before. Anything else goes back into the hunt as the file on screen, with the one you were on noted as skipped. A never file says it's still on the never list, and the scope sheet's Hidden tab puts it back. Tapping the file already on screen just says so. The swipe hint reads *Recent files*.
- **Tested** in Chromium with the real `file-operations.js`, mocked server:
  - a hunt of fingerprint match → skip → fingerprint match → never gives 4 entries with the right chips;
  - the Skipped filter; reopening the skipped file makes it current and notes the one being left;
  - after a reload with a matched file renamed, it's found by file id, and with no id or size (Hetzner-style) by its scene title; either way its entry is updated to the new key.

### picker 15.38 / native 15.47 — test: Hunt renames straight to the suggested name
<!-- 2026-09-28T05:40Z -->

**picker** — `staging - 15.38 test: Hunt renames straight to the suggested name`: `file-operations.js`, `scray-stash-hunt.js`. **native** — `stg-native - 15.47 test: Hunt renames straight to the suggested name`: the same two under `assets/web/`. `scray-stash-hunt.js` is the same in both apps; the `file-operations.js` changes are the same edit in each app's own copy. Web only.

- **Asked for:** in the Stash hunt, *Rename too?* becomes a double tap that renames to the suggested name straight away, without the rename modal. And in the bulk check, after matching the ticked files, ask whether to rename all, none or a selection.
- **Rename too? in a hunt:**
  - The first tap arms it and shows the name: *Tap again to rename: …*. It disarms after 3 s.
  - The second tap renames the file to the suggested name, with the rename modal's usual ✅ *Renamed to* confirmation.
  - The recent-matches list and the hunt follow the file's new key.
  - With no suggestion (already named that, say), it opens the rename modal as before. Outside a hunt, Rename too? is unchanged.
- **How (file-operations.js):** `showRenameModal(video, { auto: 'suggested' })` builds the rename modal hidden, puts the suggestion (the *Use suggested* name) in the box, and runs the Rename button's own code - now a named function, `scrayDoRename`. So each app keeps its own rename rules: Native's everywhere / this-phone scope (everywhere when online, the modal's default), the stash-name rekey, the list refreshes. It resolves `{ ok, name }`. Picker's `showRenameModal` now takes `opts` too.
- **Bulk check, after Match ticked:** each newly matched row shows *✎ → suggested name*, and a strip asks *Rename the N files just matched to their suggested names?*
  - **All:** renames them one at a time.
  - **Choose:** turns the matched rows into tick boxes, then *✎ Rename n*.
  - **None:** dismisses it.
  - Each row then shows *Renamed to …* or *Rename failed*. Rows without a suggestion aren't offered. Close waits while a rename is running.
- **Tested** in Chromium with each app's real `file-operations.js` (only the server-side rename mocked):
  - Accept a scene in a hunt → *Rename too?* → the first tap shows the name → the second renames with no modal shown, and the hunt's current key and the match list move to the new name.
  - Bulk check with two matched: *Choose* one → only that one renamed; *All* → both renamed.
  - A rename that fails (tried in Picker before its rename path was mocked) leaves the button / row as it was and says so.

### picker 15.37 / native 15.46 — test: Hunt recent matches list and bulk check
<!-- 2026-09-28T05:25Z -->

**picker** — `staging - 15.37 test: Hunt recent matches list and bulk check`: `scray-stash-hunt.js`. **native** — `stg-native - 15.46 test: Hunt recent matches list and bulk check`: `assets/web/scray-stash-hunt.js`. The same file in both. Web only; no server change - it uses `stash_scene`, `stash_nav` op `search` and `stash_submit` exactly as the modal does.

- **Asked for:** a swipe right lists all the recent matches, not just the last. Pick any of them to re-inspect its Stash details (and unmatch if needed), or resume the hunt. And a *bulk check* when a folder or tag is picked: search the rest of that scope, show the first result for each with its confidence and file length comparison, bulk-select the right ones to match, and carry on hunting the rest one by one.
- **Recent matches (swipe right):** every match the hunt makes - in the modal, by fingerprint on opening, or from a bulk check - newest first, up to 60, kept on the device (15.35's single last match carries over). Each row shows the scene title, studio and performers, the file, and when and how it was matched. Tap one and its Stash modal opens with a yellow *Checking a past match* bar and *🎯 Back to the hunt*. Unmatch there (the lookup panel's usual button) takes it off the list, puts the file back in the hunt pool and takes it off this hunt's ✅ count. Matching it again, or to another scene, puts it back at the top. Back to the hunt (or Close) reopens the file you were on. *▶ Resume the hunt* closes the list.
- **⚡ Bulk:** in the hunt bar whenever the scope has a folder or tag, and in the scope sheet's footer once one is ticked (it sets that scope and starts the check). It takes the files in the scope not yet seen this hunt - up to 60 (⚙️ `BULK_MAX`), 2 at a time (⚙️ `BULK_PAR`):
  1. **Fingerprint first**, the same `stash_scene` lookup opening the file does. A match there is kept on the spot, as it would be in the modal (✅ *Matched by fingerprint*).
  2. **Otherwise a StashDB search on its name**, scored against the file. The row shows the best-scoring scene: title, studio, date, cast, the confidence (green 70+, amber 40+, red below) and *File m:ss · Scene m:ss · x% apart* (green within 3%, red past 5% - the navigator's bands), plus *best of N · #k on StashDB* when it wasn't StashDB's first. I took the best-scoring rather than StashDB's first, since that's what the confidence is for - noted in case you'd rather have the first.
- **Matching:** tap a row to tick it. *✓ Match ticked (n)* submits them one at a time, each exactly what Accept & submit sends. Nothing is ticked for you and there is no tick-all, so every submission is one you looked at (the no-bulk-accept rule). A failure stays tickable to try again. Names and the S button refresh once at the end. 🔎 on a row closes the check and hunts that file straight away. *Stop* halts the lookups; *Close* goes back to the hunt, which moves on if the file on screen is no longer in scope. Unticked files stay in the pool for one-by-one hunting.
- **Tested** in Chromium (phone size, touch) with the real `file-operations.js`, against a mocked server: a fingerprint match on opening; flick to the next; 📁 → ⚡ Bulk shows 3 rows (one fingerprint match, two scored at 90 and 45 with lengths); tick one → Match ticked → stash_submit → ✅ and the count goes to 3; the swipe right lists the three with how each was matched; open the oldest → Unmatch → it's off the list, back in the pool, count 2 → Back to the hunt reopens the file you were on. Also the scope sheet's ⚡ Bulk: hidden until a folder is ticked, then opens the check.

### browse 15.86 / picker 15.36 / native 15.45 — test: Search StashDB in the Stash details dropdowns
<!-- 2026-09-28T05:10Z -->

**browse** — `staging-browse - 15.86 test: Search StashDB in the Stash details dropdowns`: `data-explorer.html`, `migrate.html`. **picker** — `staging - 15.36 test: Search StashDB in the Stash details dropdowns`: `scray-stash-edit.js`. **native** — `stg-native - 15.45 test: Search StashDB in the Stash details dropdowns`: `assets/web/scray-stash-edit.js`. `scray-stash-edit.js` is the same in both apps. No server change - it uses `stash_nav` op `find`, which the navigator's find box already uses.

- **Asked for:** Mac asked if the Studio and Performer dropdowns in the manual Stash details form only search his own library (they did - `stash_edit_vocab` / `stash_vocab_list` are your names only). He wanted a *Search StashDB* option that opens the search up to StashDB, in the apps' form and in every manual-edit dropdown in data-explorer and migrate.
- **The option:** once two letters are typed in a Studio or Performers box, the list ends with *🔍 Search StashDB for "…"*. Tap or click it (or arrow down to it and press Enter) and StashDB's studios or performers for that term come in under a *From StashDB* heading. Names already in the list above are left out. Studios show their parent network, and performers show their disambiguation and gender. The answer is kept for that term, so the next performer from the same search doesn't ask again. Typing something else brings the option back. Tags are unchanged - the search only covers studios and performers.
- **Picking a StashDB name:**
  - **apps:** a studio is taken like a new one you'd typed. A performer becomes a *new* chip with StashDB's gender, added to your list with that gender on Save (the same `stash_edit_vocab_add` a hand-added one gets). If StashDB has no gender for them, the usual gender question comes up.
  - **data-explorer / migrate:** the name goes into your list straight away (`stash_vocab_add`, with StashDB's gender for a performer), just as *+ New* does, then into the cell. The status line says *added … from StashDB*.
  - Anywhere, a StashDB name that's already in your list under the same name is an ordinary pick.
- **Fixed on the way (browse):** the StashDB row redraws the list the moment it's clicked, which would have detached the row under the mouse and let the page's click-outside handler shut the list. The search now starts a tick later.
- **Tested:**
  - **apps, in Chromium with the real modal and form, mocked server:** studio search → pick *Brazzers Exxtra*; performer search → *Jana Cova* chip as F/new; the same term again uses the kept answer without her; a performer with no gender asks; Save sends the two vocab adds with genders, then the manual save with both.
  - **browse, the combo code from data-explorer (identical in migrate) on its own:** by mouse and by keyboard; the vocab add goes up with the gender, and the cell gets the name.

### picker 15.35 / native 15.44 — test: Hunt swipes, last match and performer pill
<!-- 2026-09-28T04:55Z -->

**picker** — `staging - 15.35 test: Hunt swipes, last match and performer pill`: `scray-stash-hunt.js`, `scray-stash-nav.js`. **native** — `stg-native - 15.44 test: Hunt swipes, last match and performer pill`: the same two under `assets/web/`. Both files are the same in both apps. Web only, no server change.

- **Asked for:** in the Stash hunt, swipe left on the whole card for Next (quick long swipe) or the options (slow swipe: edit, folder, tag, never); swipe right for the last match with the option to unmatch; search results defaulting to StashDB; and the last female performer offered alongside the last studio.
- **Swipe left, quick:** the card flies off and the next file's card slides in - the same as Next ⏭ (counts as a skip if it wasn't matched). A flick is at least 70 px at 0.5 px/ms or faster at the moment you let go.
- **Swipe left, slow:** the card moves aside and uncovers four options behind its right edge - ✏️ Details, 📁 This folder (All files when already on it), 🏷 Tag (opens the bar's tag pills) and 🚫 Never. Tap one, or tap the card or swipe it back to put them away. Holding still before letting go always counts as slow.
- **Swipe right:** opens *Last match* - the file, when, and the scene's title, studio and performers - with ✕ Unmatch (two taps, as in the lookup panel). A hand-entered match gets *Remove my details* instead. Afterwards the file is back in the hunt pool, the ✅ count drops if the match was made in this hunt, and *Hunt it again now* opens it straight away. If the last match is the file on screen, it just reopens unmatched. The last match is kept on the device, so it works in a later hunt too.
- **Up/down still scrolls:** a swipe only takes over once the finger has clearly gone sideways, and never from a text box or anything that scrolls sideways itself. The buttons in the hunt bar are all still there.
- **StashDB order by default:** a search's results now open in StashDB order; Best match is one tap away. ⚙️ `SEARCH_SORT` in `scray-stash-nav.js`.
- **Last female performer:** the female performer(s) of the hunt's last match are pink 🎯 pills next to the green studio one, with the same menu - filter these results by her, open her page, or add her to the search. A match with no women keeps the previous ones. `suggestPerformers(video)` in the hunt, the counterpart of `suggestStudio`.
- **Tip:** the first three hunts on a device show a one-line swipe tip.
- **Tested** in Chromium (touch emulation, phone size) with the real `file-operations.js`, `scray-stash-edit.js` and both files, against a mocked server: a fingerprint match on opening becomes the last match with its woman as a pill; a flick moves on; a slow swipe opens the options, a tap on the card puts them away, 🏷 opens the tag pills; a vertical drag does nothing; the performer pill filters the results (1 of 2); results open on StashDB order; swipe right → Unmatch → count back to 0 → Hunt it again opens that file.

### picker 15.34 / native 15.43 — test: Now playing bar under the Stash preview
<!-- 2026-09-28T04:20Z -->

**picker** — `staging - 15.34 test: Now playing bar under the Stash preview`: `scray-stash-nav.js`. **native** — `stg-native - 15.43 test: Now playing bar under the Stash preview`: `assets/web/scray-stash-nav.js`. The same file in both. Web only.

- **Asked for:** the now-playing bar underneath the video in the Stash preview (▶ in the Stash modal and the hunt bar).
- **What changed:** while the preview floats, the now-playing strip (`#currentVideoInfo` - folders, name, score, size and its P D ★ B S BM buttons) is moved into the floated player, straight under the video, with rounded bottom corners to match. It used to be hidden for the preview. Moved rather than copied, as FLS does, so its buttons keep working and rebuilds still find it by id. It goes back under the player when the preview ends (×, the backdrop, or Back to Stash).
- **Limits:** capped at 22% of the screen height and scrolls past that, so a long name can't push the video off screen. If FLS borrows the strip mid-preview, an observer puts it back in the float when FLS hands it back. Previews of the file already playing (not floated) are unchanged - the strip is already under the player there.
- **Tested** in jsdom: the strip lands under the video showing the preview's file, comes back into the float after an FLS round trip, and returns under the player (with the player stopped and the Stash modal back) when the preview ends.

### picker 15.33 / native 15.42 — test: Take studio/performers from a Stash result
<!-- 2026-09-27T21:10Z -->

**picker** — `staging - 15.33 test: Take studio/performers from a Stash result`: `scray-stash-nav.js`, `scray-stash-edit.js`, `file-operations.js`. **native** — `stg-native - 15.42 test: Take studio/performers from a Stash result`: the same three under `assets/web/`. `scray-stash-nav.js` and `scray-stash-edit.js` are the same in both apps. Web only.

- **Asked for:** next to *Accept & submit* on each result, a *Take studio/performers* that copies that scene's studio and/or performers (picked in a confirmation) into the file's manual Stash details. It's for when StashDB hasn't got the video but has others from the same studio or with the same performers, and saves opening the details form and typing them in.
- **The button** sits beside Accept on every card that has a studio or performers, wherever Accept is offered (the Stash modal's navigator, so hunts included).
- **The confirmation** (*Take from this scene*) lists the studio and each performer, with gender, all ticked; untick what you don't want. *Save to this file's details* is disabled when nothing is ticked.
- **The save** (`scrayStashEdit.take`, new) makes the same saves the details form does, without the form:
  - **Not matched, or hand-entered:** `stash_edit_manual_save` with the file's other details carried back up, and the title from the filename when there isn't one. This makes it a hand-entered match (`manual:`).
  - **A StashDB match:** `stash_edit_override_save`, as corrections, with any earlier corrections kept.
  - The studio replaces; performers are added to any already there.
  - Performers not yet in the list are added first with StashDB's gender (`stash_edit_vocab_add`).
  - Nothing new gives *Already in this file's details - nothing changed*.
- **Afterwards** the navigator closes onto the lookup the way Accept does: reload, names and S-button refresh, the note (*Saved as your details: studio …; performers …*), the rename offer for a newly matched file, and a green hunt bar in a hunt.
- **Tested** in Chromium with the real `scray-stash-edit.js` and `file-operations.js` against a mocked server:
  - an unmatched hunt file, with one performer unticked: a vocab add for the new performer, a manual save with studio + the ticked performer, then back on the lookup with the note and the hunt bar green;
  - a StashDB-matched file: an override save carrying the earlier title correction, the new studio and the merged performers, with the new performer added as MALE;
  - taking it again: *nothing changed*.

### picker 15.32 / native 15.41 — test: Studio pill Add to search runs the search
<!-- 2026-09-27T21:00Z -->

**picker** — `staging - 15.32 test: Studio pill Add to search runs the search`: `scray-stash-nav.js`. **native** — `stg-native - 15.41 test: Studio pill Add to search runs the search`: `assets/web/scray-stash-nav.js`. The same file in both. Web only.

- **Asked for:** on a studio pill's menu, *Add to the search words* should also run the search.
- The menu's third choice is now *+ Add to the search & search*. When the name is already in the box it's *− Take out of the search & search again*. Either way the words change and the search runs with them. Folder-tag pills still only toggle their words, so several can be picked before searching.
- **Tested** in Chromium: adding ran a new search for `clip one HotStudio`, and taking it out ran one for `clip one`.

### picker 15.31 / native 15.40 — test: Done button on the Stash nav dropdowns
<!-- 2026-09-27T20:55Z -->

**picker** — `staging - 15.31 test: Done button on the Stash nav dropdowns`: `scray-stash-nav.js`. **native** — `stg-native - 15.40 test: Done button on the Stash nav dropdowns`: `assets/web/scray-stash-nav.js`. The same file in both. Web only.

- **Reported:** in every searchable dropdown in the Stash navigator, once you had picked one or more names you couldn't close the list. The only way to close it was its own button (▴), which had scrolled away above, so you had to scroll past the whole list to get to the results.
- **Done** now sits in every open dropdown twice: beside its search box, and full width (*✓ Done*) under the list, where your thumb ends up after scrolling. This covers the search view's studio and performer result filters and the profile views' Studio / Performer / network dropdowns.
- Done closes the list. If the dropdown's own row had scrolled out of view above, it scrolls back up to that row, so the filtered results are straight underneath.
- **Tested** in Chromium: the search view's studio filter closes from the bottom Done after a pick and scrolls back to the top; the performer filter closes from the top Done; a studio view's Performer dropdown closes from the bottom Done.

### picker 15.30 / native 15.39 — test: Hunt bar folder and tag as icons
<!-- 2026-09-27T20:50Z -->

**picker** — `staging - 15.30 test: Hunt bar folder and tag as icons`: `scray-stash-hunt.js`. **native** — `stg-native - 15.39 test: Hunt bar folder and tag as icons`: `assets/web/scray-stash-hunt.js`. The same file in both. Web only.

- **Asked for:** *Folder* and *Tag* in the Stash hunt bar as just their icons.
- The bar now reads ▶ ✏️ 📁 🏷 🚫 Never, Next ⏭. The four icon buttons are the same 38 px width, which leaves Never and Next more room. Their titles still say what they do, and 📁 / 🏷 still light up when active.

### picker 15.29 / native 15.38 — test: Details button in the Stash hunt bar
<!-- 2026-09-27T20:45Z -->

**picker** — `staging - 15.29 test: Details button in the Stash hunt bar`: `scray-stash-hunt.js`, `file-operations.js`. **native** — `stg-native - 15.38 test: Details button in the Stash hunt bar`: `assets/web/scray-stash-hunt.js`, `assets/web/file-operations.js`. Web only.

- **Reported:** in a hunt the file opens straight onto the navigator's search, so the *enter details by hand* button (on the lookup panel, behind *Back to lookup*) couldn't be found. Mac asked for the button to be added.
- **✏️ in the hunt bar**, next to ▶, opens the details form (`scrayStashEdit`, the same form as the lookup panel's button) for matching or correcting by hand.
  - `showStashModal` exposes it as `modal.scrayOpenDetails()`. It closes the navigator first, if it's open and not in the middle of an Accept, so Cancel on the form returns to the lookup panel, as the form always has.
  - Saving reloads the lookup as usual, so a hand-entered match turns the hunt bar green.
- **Tested** in Chromium with both apps' `file-operations.js`: ✏️ from the search opens the form (heading *Stash details*, navigator gone, hunt bar still there); Cancel returns to *Stash lookup* with its own buttons; Save reloads the lookup.

### picker 15.28 / native 15.37 — test: Hunt scope sheet clear of the corner buttons, All files option
<!-- 2026-09-27T20:35Z -->

**picker** — `staging - 15.28 test: Hunt scope sheet clear of the corner buttons, All files option`: `scray-stash-hunt.js`. **native** — `stg-native - 15.37 test: Hunt scope sheet clear of the corner buttons, All files option`: `assets/web/scray-stash-hunt.js`. The same file in both. Web only.

- **Reported** (screenshot of the scope sheet, with *Nothing unmatched in the scope you used last time*):
  - the corner buttons (the disguise dock: X R H Xⁿ Xb 🔍 BM 🌐 COL) covered the sheet's bottom buttons, and the ⚙ covered the heading's end;
  - there was no obvious way back to all files - the saved scope was one folder with nothing unmatched left, so Go read *Nothing unmatched here*.
- **Clear of the dock:** the dock always draws above the page, so the sheet now keeps out of its way instead of trying to cover it.
  - It's a centred card, like the Stash modal, instead of a sheet from the bottom edge.
  - When the dock is in the lower half of the screen, the backdrop's bottom padding is measured from it (the dock's top plus 8 px, never less than the safe area plus 12 px), so the card's buttons stop above it.
  - The heading keeps 56 px free on the right for the ⚙.
- **🎲 All files, at random · N unmatched:** a full-width button under the note, lit when the scope is already all files. One tap unticks everything and hunts the whole library, keeping the file on screen if there is one.
- *Clear* is now *Clear picks* (it only unticks; the Hunt button then starts all files).
- **Tested** in Chromium with a stand-in dock 40 px from the bottom and a saved scope with nothing in it: the card ends above the dock, the sheet opens with the note, and 🎲 starts the hunt on all files and saves the scope as empty.

### picker 15.27 / native 15.36 — test: Searchable result filters, studio pill menu, play in the footer
<!-- 2026-09-27T20:20Z -->

**picker** — `staging - 15.27 test: Searchable result filters, studio pill menu, play in the footer`: `scray-stash-nav.js`. **native** — `stg-native - 15.36 test: Searchable result filters, studio pill menu, play in the footer`: `assets/web/scray-stash-nav.js`. The same file in both. Web only.

- **Asked for:**
  1. the result filters as searchable dropdowns like the profile views';
  2. a studio suggestion pill to offer three choices instead of adding itself to the search: filter the results, go to the profile, or add to the search terms;
  3. the ▶ preview between *Back to lookup* and *Close*.
- **Result filters:** the two native selects from 15.26 are now the navigator's own dropdown style. Each has a button with the current pick(s), a ✕ to clear, and a panel with a search box and the names from the results, with counts and picked ones first. Several can be picked in each: studios mean *any of them*, performers mean *all together* (the same convention as the profile views). Only one panel is open at a time. The search box takes the keyboard on open and narrows the list without a repaint (`paintStudioList`, now keyed through `DD.rfs` / `DD.rfp`).
  - Names are compared without spaces or punctuation, so a folder's "Teenfidelity" matches StashDB's "Teen Fidelity".
  - The empty state reads *Nothing in these results from A or B with X and Y*, with *Open …'s page* for up to three of them, and *Show all*.
- **Studio pills** (the manage-data studio names, and the hunt's 🎯 last-match studio) open a menu. The folder-tag pills still toggle their words. The menu shows how many of the results are from that studio, then:
  - *Filter these results* (or *Stop filtering by it*);
  - *Open the studio's page*;
  - *Add to the search words* (or *Take out of…*).
  
  A pill that is filtering gets a purple outline, and one whose words are in the box is green as before. The 🎯 pill used to filter straight away; it now goes through the same menu.
- **▶ Preview** is in the navigator's footer between Back and Close, on every view with a file (not the Stash button's own card). It's gone from the Search row everywhere, hunt or not.
- **Tested** in Chromium with the real Stash modal and a mocked server:
  - dropdown search narrows the list; picks toggle and stay open; opening one list closes the other;
  - two studios (any of) and two performers (together) filter correctly; three performers give the empty state, which has the page links; Show all clears everything;
  - pill menu: filter works across the spacing difference, words toggle, the page opens the studio view, and Back keeps the filter;
  - the footer ▶ floats the player with *Back to Stash*.

### picker 15.26 / native 15.35 — test: Hunt search filters, eye button, last-match studio pill
<!-- 2026-09-27T20:05Z -->

**picker** — `staging - 15.26 test: Hunt search filters, eye button, last-match studio pill`: `scray-stash-nav.js`, `scray-stash-hunt.js`, `file-operations.js`. **native** — `stg-native - 15.35 test: Hunt search filters, eye button, last-match studio pill`: the same three under `assets/web/`. `scray-stash-nav.js` and `scray-stash-hunt.js` are the same in both apps. Web only.

- **Asked for** (from a Stash hunt screenshot):
  1. a filter above "Find a studio…" for the studios and performers in the results;
  2. Unblur all as just an eye, in the Search / de-Camel row, and the ▶ removed there (the hunt bar has one);
  3. the studio of the hunt's last match as a pill with the tag suggestions. Tapping it filters these results to that studio, and when none of them are from it, gives a way to its studio page.
- **Result filter** (the navigator's search view, everywhere it appears): two dropdowns above the find box, *All studios (n)* and *All performers (n)*, listing what's in the loaded results with counts, most frequent first. Both apply together, and the count line reads `n of N results`. When nothing is left, it says so, with *Open <name>'s page ›* (opens the studio or performer view) and *Show all N*. The filter is kept on the search entry, so it survives a refined search and Back from a profile. It's shown only once there are results.
- **👁** in the Search row replaces the separate *Unblur all* button on the search view; it becomes 🙈 while covers are unblurred. The studio and performer views keep their labelled button.
- **▶ in the Search row** is left out only in a hunt, since the hunt bar has ▶ Preview. Outside a hunt the Stash modal has no other ▶, so it stays.
- **🎯 studio pill:** the hunt keeps the studio of its last match (from the scene the lookup returns after a match, any route, including fingerprint matches). It's stored on the device (`scray.huntLastStudio`), so a later run starts with it. The pill comes first among the tag pills, in green, and only on the hunt's own file.
  - Tapping it filters the results to that studio, and tapping again shows all.
  - When no result is from that studio, the empty state gives *Open <studio>'s page ›*.
  - `showStashModal` now hands the hunt the scene from the last lookup: `hunt.loaded(matched, modal, scene)`.
- **Tested** in Chromium with the real `file-operations.js` and navigator against a mocked server:
  - outside a hunt: ▶ kept, no pill;
  - in a hunt: ▶ gone, 👁 toggling;
  - studio filter to 1 of 3, then studio + performer to none, the empty state, Show all;
  - Accept → the match's studio becomes the next file's pill;
  - pill → filtered to none → *Open …'s page* opens the studio view → Back keeps the filter and the pill lit;
  - pill tapped again → all results.

### native 15.34 — stable: Rescue files the plain player refuses
<!-- 2026-09-27T19:50Z -->

Mac confirmed it works and marked it stable. This covers native 15.33 and 15.34, with no code change:
- **15.33:** two-way works on the IPA's `file://` page, using `srcObject`. Confirmed in IPA build 121.
- **15.34:** the rescue and the file description. In the dev app with two-way off, `TAP_Zazie_Skymm.mp4` logged `the plain player refused … - playing it chunked` and played. With two-way on it plays chunked as before.

Picker 15.25 stays test until it has been tried in Picker.

**What the file description showed:** `TAP_Zazie_Skymm.mp4` is 3.03 GB and laid out as `ftyp · free · mdat@40 B (3.03 GB) · moov@3.03 GB (2.5 MB)`, with 1 stray byte after the moov. So the index is at the end, behind a 3.03 GB media box. The tracks themselves are ordinary:
- H.264 High 4.1 1080p at 29.97 fps, a keyframe about every second;
- AAC 48 kHz stereo;
- normal edit lists, and well interleaved (about 132 KB apart on average).

To reach an index at the end, a player has to skip the whole media box using its 32-bit size. 3.03 GB is past 2 GiB, which is where a size read as a signed number turns negative. The leading suspect is that iOS's plain player trips on exactly that: an index after a media box bigger than 2 GiB (the stray byte may not help either). Files under 2 GB, or with the index first, never hit it. The chunked loader reads the size as unsigned and fetches the index by its own range, so it's unaffected. This isn't proven yet. Rewrapping the file with the index first (`-movflags +faststart`, no re-encode) would confirm it.

### picker 15.25 / native 15.34 — test: Rescue files the plain player refuses, file description in the log
<!-- 2026-09-27T19:45Z -->

**picker** — `staging - 15.25 test: Rescue files the plain player refuses`: `scray-twoway.js`, `scray-mp4-chunks.js`. **native** — `stg-native - 15.34 test: Rescue files the plain player refuses`: `assets/web/scray-twoway.js`, `assets/web/scray-mp4-chunks.js`. Both files are the same in both apps. Web only. The dev app shows it without a new IPA, because the failure happens there too with two-way off.

- **Before this:** native 15.33 was confirmed in IPA build 121. `TAP_Zazie_Skymm.mp4` plays with two-way on (`file:// page - MediaSource as srcObject works`, `chunked · srcObject`). With two-way off it still fails, in every app on the phone. Mac asked for it to work with two-way off too, and for the reason. Another file with several audio tracks plays either way, so extra audio tracks aren't it.
- **Rescue:** with two-way off (or when two-way couldn't start for this play), if the phone's own player refuses a Hetzner mp4/m4v/mov, the same file is played through the chunked loader instead, from the start. Files the plain player accepts play exactly as before. It doesn't rescue when two-way already ran for this play, because two-way has tried chunking and fell back for its own reason. At most one rescue per play.
  - The refusal arrives as an `error` on the `<source>`. That event doesn't bubble, so a capture listener on the `<video>` picks it up. It only counts when that source was the last one. A plain `src` refusal (as after `fail()`) is caught on the element itself.
  - `prepare(video, { force: true })` ignores the Settings switch for this one play. On a `file://` page it uses `srcObject`, as in 15.33.
  - The `play()` that `playVideoInline` was waiting on ends with the reload (logged as a benign AbortError), so the rescue calls `play()` itself.
  - The log shows `the plain player refused <file> - playing it chunked`, and buffer i shows `· rescue` on the mode line.
- **File description** (`scrayMp4Chunks.describe`): logged once per file per page load whenever a file is chunked. The `[twoway] file <name>: …` line gives:
  - size, the top-level boxes with offsets and sizes, and whether the index comes before or after the media;
  - the ftyp brands, and the mvhd timescale and length;
  - every track: handler, codec entry, size, avcC profile, level and SPS count, extra config boxes, timescale, length, DISABLED flag, sample and keyframe counts, ctts version and negative offsets, zero-length samples, stco or co64, and the edit list;
  - how far apart video and audio are stored, where the first bytes of each sit, their start times, and whether their lengths differ.
- **Tested** in Chromium against the stand-in gateway, adding a mode that refuses the player's open-ended `bytes=0-` requests while allowing the chunker's bounded ones (so the plain player fails the way the iPhone's does on this file):
  - two-way off + refused: rescued and plays, seeks, and the next video also rescues;
  - two-way on: unchanged, no rescue armed;
  - two-way off + plain OK: plays plain, no rescue;
  - `file://` page in Chromium: tries, then logs that it can't (Chromium has no MediaSource `srcObject`).
- `describe()` was run in node over the test clips: moov at the start and at the end, a QuickTime .mov with an empty edit, HEVC, video only, VP9/Opus.

### picker 15.24 / native 15.33 — test: Two-way on the IPA's file:// page
<!-- 2026-09-27T19:10Z -->

**picker** — `staging - 15.24 test: Two-way on the IPA file page`: `scray-twoway.js`, `player.js`. **native** — `stg-native - 15.33 test: Two-way on the IPA file page`: `assets/web/scray-twoway.js`, `player.js`. `scray-twoway.js` is the same in both. Web only, but only a new IPA build can test it (see below).

- **Reported:** `TAP_Zazie_Skymm.mp4` (Hetzner) won't play in the signed IPA, in both build 119 (web 15.22) and build 120 (web 15.31, two-way on or off). It plays in the unsigned dev app with two-way on, and in Picker. With two-way off it fails in the dev app too.
- **Cause:** the IPA loads its web page from `file://`, so the MediaSource's blob URL is `blob:null/…`, and WebKit won't load that into a `<video>`. The build 120 report shows it as `failed to load nullnull/<uuid>` straight after `[twoway] ready`, then `MediaSource refused - playing the plain copy` about 6 s later. So **two-way has never actually run in the IPA**: every Hetzner video there has been playing the plain way after a failed MediaSource attempt, and most do so fine. This file is one that iOS's plain player can't play (it also fails plain in the dev app), so it's the one that showed up. The dev app loads from `http://` and Picker from `https://`, so both make normal blob URLs.
- **Fix:** on a `file://` page the MediaSource goes straight onto the `<video>` as `srcObject`, which Safari/WebKit supports for MediaSource, instead of through a blob URL. It's set in `attach()`, in the same turn as the Plyr source swap, so resource selection takes it over the `<source>` elements. The Plyr source entry is the plain URL, which is the fallback anyway.
  - Checked once per page load on a spare `<video>`. If `srcObject` doesn't open there either, the `file://` page plays plain straight away (logged `MediaSource can't attach on a file:// page`) rather than after the 6 s wait.
  - `fail()` clears `srcObject` before switching to the plain URL. `close()` removes the `<source>` elements before letting go of the MediaSource, so a reset doesn't start the plain copy loading.
  - buffer i shows `· obj` on the mode line when it's on this path. The log line reads `ready in N ms · chunked · srcObject · <file>`.
  - `player.js` (both apps): TinEye's copy-frame grab also falls back to the signed URL when the element has no `src` at all, as it doesn't with `srcObject`.
- Picker and the dev app (`http(s)://` pages) are unchanged: same blob URL path. That was re-run in Chromium against the stand-in gateway: chunked, playing, then a second video. The `file://` branch was run in Chromium as far as it can go (Chromium's `srcObject` only takes a MediaStream, so the check says no and it plays plain at once, with no errors). The `srcObject` path itself needs WebKit, so it can only be tested on the phone.
- **To test:** build a new IPA (the web code is bundled), play `TAP_Zazie_Skymm.mp4`, and turn on buffer i. It should read `2-way · MMS · chunked · obj`. The report should have `file:// page - MediaSource as srcObject works` and no `nullnull` line.

### browse 15.80 / picker 15.23 / native 15.32 — test: Stash hunt
<!-- 2026-09-27T18:37Z -->

**browse** — `staging-browse - 15.80 test: Stash hunt never list`: `api.php`. **picker** — `staging - 15.23 test: Stash hunt`: `scray-stash-hunt.js` (new), `file-operations.js`, `scray-stash-nav.js`, `index.php`. **native** — `stg-native - 15.32 test: Stash hunt`: `assets/web/scray-stash-hunt.js` (new), `file-operations.js`, `scray-stash-nav.js`, `index.html`. `scray-stash-hunt.js` and `scray-stash-nav.js` are the same in both apps. Web only.

- **Asked for:** a page that finds more Stash matches, game style: a random unmatched video, the leading filename results to refine, all the Stash nav helpers (path tags, suggested studio names, performer and studio views, manual details), Skip, more from the same folder or tag, a chosen set of folders and tags, the app's preview player with TinEye, mobile first. Mac chose to build it inside Picker and Native, and to have both Next and Never.
- **Where:** 🎯 Stash hunt on the Stash button's home view (the one that says "Type a studio's or performer's name"). In Picker, `?hunt=1` also starts it.
- **How it works:** each file opens in the normal Stash modal, straight onto a navigator search for its filename. Everything already in that modal works as usual: the refine box, path-tag and studio-name pills, de-Camel, Filename, performer and studio views, Accept, Back to the lookup panel (paste a URL, enter details by hand), and ▶ preview in the app's own player, with TinEye in its ... menu.
- **The hunt bar** sits under the heading:
  - the scope and how many unmatched files are left in it;
  - this run's score (✅ matched, ⏭ skipped, 🚫 hidden, 🔥 streak);
  - the file's folder and name;
  - ▶ Preview, 📁 Folder (the next files come from this file's folder; tap again for all files), 🏷 Tag (pick one of this file's tags), 🚫 Never and Next ⏭.
  - A match by any route (Accept, pasted URL, manual details, or the lookup finding it by fingerprint) turns the bar green, and Next goes on.
- **Scope sheet** (tap the scope): Folders and Tags tabs with unmatched counts, search, and multi-select. The rule is any chosen folder (including its subfolders) AND any chosen tag. The scope is remembered on the device.
- **Never** hides a file for good. The list is kept on the server (`stash_hunt_get` / `stash_hunt_never`, app_state row `stash_hunt_never`), so Picker and Native agree. The sheet's Hidden tab lists hidden files, each with Put back.
- **Next** just moves on; the file can come up again in a later run. Within a run nothing comes up twice. When a scope runs out, the sheet offers to go round again.
- Pool: every file the app has with a catalogue row, not already matched (the same stash state as the S button), not hidden. Native's phone-only files are left out, because there's no catalogue row to match onto.
- A tap beside the card no longer closes the Stash modal during a hunt. Close (or End hunt in the sheet) ends it with a summary toast.
- Tested in Chromium with the real `file-operations.js` from both apps and `scray-stash-nav.js` against a mocked server: start from the home view, filename search, Next, Folder and Tag scope, Accept (two taps) turning the bar green, a fingerprint match on open staying on the lookup panel, Never and Put back, the scope sheet, the backdrop tap, and Close ending the run. The two server actions were tested in PHP against SQLite; `php -l` is clean.

### browse 15.79 / native 15.31 — test: Native basket shared across Native installs
<!-- 2026-09-27T18:05Z -->

**browse** — `staging-browse - 15.79 test: Native basket synced across installs`: `api.php`. **native** — `stg-native - 15.31 test: Basket synced across Native installs`: `assets/web/scray-basket-sync.js` (now loaded), `basket.js`, `index.html`, `style.css`. Web only.

- **Asked for:** keep Native's basket in sync the way Picker's is, in Native only, so every install of Native shows the same basket, limited to the items that install has in its own library.

**Server (`api.php`)**
- **`native_basket_get` / `native_basket_set`:** the same shape as `basket_get` / `basket_set`, but on their own `app_state` row, **`native_basket`**. So Native's and Picker's baskets stay separate.
- These are new action names rather than a parameter on `basket_*`. `SCRAY_PRIVILEGED` is a denylist, so the device key Native holds can use them with no change to `scray_auth.php`.
- The two cases share one body. Last write wins and `rev` counts changes, as with Picker's.

**Native (`scray-basket-sync.js`)**
- Native had a copy of Picker's file but never loaded it. It's now rewritten for Native and loaded before `basket.js`. Picker's copy is unchanged.
- **The same model as Picker:**
  - the first pull on start (behind `scrayWatch`);
  - a debounced push from every `saveBasket()`;
  - the READY guard, so the boot basket never overwrites the server;
  - the SUPPRESS guard, so applying a pull doesn't push it back;
  - a pull when the app comes back to the foreground (throttled 5 s);
  - the traffic light in the total-size row.
- **Keys:** the stored `videoKey` first, then the filename. Native never had `scrayKeyFor`, and adopted keys differ from the filename.
- **Items this install can't show aren't lost.** Each install shows only what its library has: its phone files and its Hetzner rows. The keys it can't show are kept with the key they came after, and go back into every push in the same place.
  - Removing, adding or reordering here never drops what only another install can play.
  - If their anchor was removed here, they go at the end.
  - At push time the server's copy is read first. If another device changed it since the last pull, the hidden list is taken from that, so a stale install doesn't bring back old places or lose new items.
- **Clear empties the basket everywhere,** hidden items included. `clearBasket` calls `markCleared()` first. A plain remove leaves them alone.
- **The first install to sync keeps its basket.** When the server has never had one (rev 0, empty) and this device's isn't empty, it's sent up instead of being wiped. After that the server wins on start.
- **After a library change** (`scraySyncLibrary`: a scan, a Hetzner fetch), the basket is resolved again when there are hidden items, since some may show here now.
- **The light's tooltip** says how many items are only on other devices.

**Tested**
- Two Native installs with different libraries against a stand-in server in node, running the real file, 17 checks all passing:
  - the first install seeds the empty server; the second takes the server basket over its stale local one and doesn't push it;
  - items only on the other install survive adds, removes and reorders, in their places;
  - an install that hasn't looked since the other changed things doesn't lose or move them;
  - removing the anchor of a hidden item keeps the item;
  - an item appears once a library scan brings it in;
  - Clear empties it everywhere;
  - a pull with nothing new doesn't push.
- The server cases against SQLite:
  - Native and Picker baskets stay separate;
  - duplicates are dropped;
  - `rev` counts up;
  - `updated_by` is the device.
- `php -l` and `node --check` clean.
- **Not yet run on devices.**

### picker 15.22 / native 15.30 — test: Two-way window sized to what the player can hold
<!-- 2026-09-27T16:18Z -->

**picker** — `staging - 15.22 test: Two-way window sized to what the player can hold`: `scray-twoway.js`. **native** — `stg-native - 15.30 test: Two-way window sized to what the player can hold`: `assets/web/scray-twoway.js`. The same file in both. Web only.

- **Reported:** on one video, in both apps, the progress bar's green was patchy and kept blinking, as if loading was inconsistent. The video was 4K, 15:43, 1.35 GB, about 12 Mbps. Mac wondered if the size mattered: it did.

**Cause**
- The window was sized in seconds only: 30 behind and 60 ahead.
- At 12 Mbps that's about 1.5 MB a second, so ~135 MB, which is more than the player keeps. Chrome's MSE holds about 150 MB of video by default, and iOS less.
- The player threw pieces away to make room, mostly the oldest ones behind the playhead. The loader saw them missing and fetched them again, the player threw others away, and so on. Paused, that was **~19 piece fetches a second, forever**, with the loaded ranges full of holes that moved every second: the blinking bar.
- **A second bug on the same path:** when an append was refused outright (QuotaExceededError), the retry and the trimming called each other synchronously. That ended in "Maximum call stack size exceeded".

**Fix: a byte budget for the window**
- **`windowFor` stops at whichever comes first:** the Settings seconds, or the budget in bytes. It walks outwards from the playhead in the fetch order (the piece under it, then two ahead for each one behind), adding piece sizes. A 4K file therefore gets a shorter window than a 720p one instead of overflowing.
- **The budget starts at 120 MB, or 60 MB on the iPhone (ManagedMediaSource), and learns downwards:**
  - `checkDrops()` keeps a set of pieces we appended and never removed. Any that are no longer buffered were dropped by the player (Chrome's cleanup, iOS memory pressure).
  - A refused append (QuotaExceededError), or a piece that vanishes as it goes in, counts the same way.
  - Each of these cuts the budget to 90% of what was actually held (at most 80% of the old budget, never below 12 MB), at most once per 1.5 s.
  - The lower budget holds for the rest of the page load, so the next video starts from what the player has shown it can hold.
- **Eviction** now trims to the exact piece boundaries of that window. The old ±10 s margin was up to 15 MB at 4K.
- **A refused append** puts the trims *in front of* the retry and pumps on the next tick, so there's no recursion. A piece that falls outside the smaller window is dropped rather than retried.
- **"Appended but never showed up"** only falls back to the plain player when nothing at all is staying in. Pieces vanishing while others stay means the player is out of room, so it shrinks the window instead.
- **buffer i:**
  - the window line shows what's actually held, e.g. `window ◂ 10s ▸ 18s of 30/60 · 33/34 MB`;
  - `iOS` is now `dropped`, since it counts drops from either browser.

**Tested** (headless Chromium, real Plyr 3.7.8) on a 90 s 720p clip at 10 Mbps (113 MB, about the rate of Mac's 4K file), with the player's MSE limit set to 40 MB to stand in for a phone:
- **15.29, paused at 45 s:** 19 fetches a second for 12 s straight (229 in all), with holes and the stack-overflow error.
- **This version:**
  - 14 fetches, then none: one steady range 36–64 s;
  - the budget learned 34 MB after one refusal;
  - playing 14 s took 4 fetches, the window sliding;
  - backward jogs came from the buffer;
  - `dropped 0`.
- The jog times (~350 ms) are decoding a noisy VP9 in software; they were the same without the limit.
- Without a limit, the same clip held 86 of 120 MB, 12 s behind and 60 s ahead.
- All the earlier loader tests still pass: small clip, real Plyr twice, the buffer i toggle, `.mkv`, fragmented, broken index, the index cache.

### native 15.29 — stable: Played fill up to the loaded green, playhead line inside the bar
<!-- 2026-09-27T15:50Z -->

Mac confirmed it works and marked it stable. This covers native 15.28–15.29: the loaded bar showing both sides of the playhead, the packaged path removed from the app, and the played fill running up to the loaded green, with no code change.

### native 15.29 — test: Played fill up to the loaded green, playhead line inside the bar
<!-- 2026-09-27T15:46Z -->

**native** — `stg-native - 15.29 test: Played fill up to the loaded green, playhead line inside the bar`: `assets/web/style.css`. Web only.

- **Asked for:** on the progress bar, show the elapsed part filled white again as before 15.28, but only up to where the green loaded part (behind and ahead) starts. Keep the playhead marker, at the bar's own height with no overflow.

**How**
- **Done with stacking order alone; no script change.** The white fill (`.permanent-progress-filled`) is back, from 0 to the playhead, but it now sits *under* the green loaded segments (z 20). So the white shows only up to where the green starts, and what's loaded behind the playhead stays green.
- The fill has `z-index: auto` on purpose. With no stacking context of its own, its `::after` playhead line (z 40) can rise above the green, while bookmark markers (z 60) stay on top.
- **The playhead line** is now `top: 0; bottom: 0`, the bar's own height. In 15.28 it stuck out 3 px above and below.
- **The green is solid** `rgb(20, 84, 35)`, which is exactly how 50% green over the black bar looked. Semi-transparent green over the white fill would have come out pale behind the playhead and dark ahead of it.
- Everything that sets the fill's width (timeupdate, tap, drag, reset) is unchanged. So is the 15.28 redraw of the green after every piece goes in or out.

**Tested:** rendered with Native's own `style.css` in Chromium, in four cases:
- playhead inside a loaded stretch, with a second stretch further on: white to the green, green through the line, black, green, black;
- loaded from 0: all green up to the loaded end, line inside it;
- nothing loaded: white to the playhead, which is the line;
- the same first case at the bar's real 30% opacity.
- The line stays inside the bar in all four.

### browse 15.77 / native 15.28 — test: Loaded bar both sides with a playhead line, packaging undone
<!-- 2026-09-27T15:12Z -->

**native** — `stg-native - 15.28 test: Loaded bar shows both sides, playhead line, packaged path removed`: `assets/web/style.css`, `scray-twoway.js`. **browse** — `staging-browse - 15.77 test: Undo packaging on the gateway, CORS kept`: `gateway/scray-pack.py`. Web only; the gateway part needs one command.

- **Asked for:**
  - keep chunking (15.27) and undo the other tests;
  - on the progress bar, show in green how far back it's loaded as well as ahead (as buffer i does), with just a line where the playhead is.

**Progress bar (native `style.css`)**
- The green loaded segments were already drawn for every range (`updateBufferedProgress`, 15.12). But the white "played" fill (`.permanent-progress-filled`, z 30) sat on top of everything from 0 to the playhead, so what was loaded behind was hidden.
- The fill is now transparent, and the playhead is a 2 px white line (`::after`, with a dark shadow so it shows on light frames) at its right edge.
- The element's width still follows the time, so every place that sets it is unchanged: timeupdate, tap, drag, reset.
- **The green now updates after every piece goes in or out** (`scray-twoway.js` calls `updateBufferedProgress` on each SourceBuffer `updateend`). Before, it only redrew on timeupdate, so loading behind while paused didn't show.
- Native only for now. Picker's bar still has the white fill.

**Undoing the other tests**
- **Packaged path out of the app (`scray-twoway.js`):**
  - Gone: the playlist parser, `pk` URLs, `openPackaged`, and the per-source URL switch.
  - It's chunked or the plain player, nothing between. A file that can't be chunked now gives its reason straight away (`can't chunk: …`, `not an mp4/mov`), with no playlist probe after it.
  - The setting is now **Two-way buffer**, not "(test)", and its tick reads "Use it for Hetzner videos".
- **`scray-pack.py --undo-packaging` (gateway):**
  - removes the two pk maps;
  - puts the rewrite back to `rewrite ^/v/(.*)$ /$1? break;`;
  - deletes `video/.scray-hls/` from the box (WebDAV `DELETE`, Depth infinity);
  - then checks plain play, the CORS preflight, and that `pk` no longer does anything.
- **CORS stays.** The app's chunked playback reads byte ranges itself and needs it.
- The same backup / `nginx -t` / put-back safety as before. Also now: **if the reload fails, the backup goes back too.** Before, a failed reload after a good `nginx -t` left the new file in place. That showed up when the local test nginx wasn't running.
- **Left to Mac:**
  - the gateway cache (`--cache-off` removes it; it speeds up re-reading anything played, chunked pieces included);
  - ffmpeg (`apt remove -y ffmpeg && apt autoremove -y`);
  - `/opt/scray/scray-pack.py` itself, still needed for the cache commands.

**Tested**
- **The bar:** rendered with Native's own `style.css` in Chromium. With the playhead at 45%, green shows on both sides of the white line, plus a separate loaded range further on. At 0% the line sits on the start cap.
- **The loader without the packaged path, in Chromium with the real Plyr:**
  - a plain mp4 plays chunked, windows both ways;
  - `.mkv` → "not an mp4/mov";
  - an already-fragmented file → "can't chunk: already fragmented", plain player;
  - a missing file → "can't chunk: HTTP 404…".
  - The earlier loader tests pass.
- **`--undo-packaging`** on a real nginx 1.24 set up as the gateway is now (the live shape + 15.75's pk and CORS + 15.76's cache):
  - the diff is exactly the pk maps out and the rewrite back;
  - `.scray-hls` deleted from the stand-in box;
  - plain 206, preflight 204, `pk=idx` now just the video; the cache still HITs.
  - A second run changes nothing. `--cache-off` afterwards leaves only the CORS lines added.

### native 15.27 — stable: Two-way buffer for every Hetzner mp4, no packaging
<!-- 2026-09-27T15:00Z -->

Mac confirmed it works on the iPhone and marked it stable. Chunked two-way playback works under ManagedMediaSource in Native's WKWebView. This covers native 15.26–15.27 (buffer i in the player menu, then chunking the original mp4/mov in the page), with no code change.

### native 15.27 — test: Two-way buffer for every Hetzner mp4, no packaging
<!-- 2026-09-27T15:10Z -->

**native** — `stg-native - 15.27 test: Two-way buffer for every Hetzner mp4, no packaging`: new `assets/web/scray-mp4-chunks.js`; `scray-twoway.js`, `index.html`. Web only, no gateway or box change.

- **Asked for:** two-way loading without packaging the library (ruled out: about twice the storage and days of transfers). Of the remaining options, try chunking on the phone first: it's the same experience as the packaged test, web only, and could come to Picker.

**How it works**
- **`scray-mp4-chunks.js` cuts the original file into ~2 s pieces as it plays.** It reads the file's index (`moov`) with a few range reads:
  - one when the index is at the start;
  - three when it's at the end, which is how most cameras and ffmpeg write it.
- It then plans pieces that each start on a keyframe. Each piece is the file's own frames, re-wrapped as fragmented MP4 (`moof` + `mdat`); nothing is re-encoded.
- **The header piece** copies the original track headers, codec setup (`stsd`) and rotation matrix (`tkhd`) byte for byte, with empty sample tables and `mvex/trex`.
- **Each piece's frames** usually sit in one byte range, since video and audio are interleaved; ranges closer than 64 KB are fetched as one. Over-fetch was 0–6% on the test files.
- **Timing:** the video's edit list (the usual B-frame delay) goes in through signed composition offsets (`trun` v1), so pictures start at 0 as in the plain player. AAC's priming trim (~21 ms) is kept by starting the video that much later rather than the audio earlier, so audio and video stay exactly as far apart as in the plain player.
- **Only the first video and first audio track** are used (like ffmpeg `-map 0:v:0 -map 0:a:0`).
- **It refuses these,** and the next option is tried: no video track, a compressed or already-fragmented index, `stz2` sample tables, encrypted tracks.

**In the loader (`scray-twoway.js`)**
- `prepare` tries **chunked** first for any `.mp4/.m4v/.mov`, then a **packaged** copy (15.24's path), then the plain player. For mp4/mov that means no more wasted 404 probe for a playlist.
- The `Session` now reads through a source: `load(i, read)` gives piece `i`, chunked or packaged. `read` re-signs expired links as before, and a server that ignores Range still falls back straight away.
- **The index is kept for the last 3 videos**, so replaying or coming back to one starts without reading it again (0 ms against 170 ms in the test). An hour's index is a few MB.
- **Codec string** read from the built header: avc1 / hvc1 as before. It now also reads:
  - the real AAC profile from `esds` (`mp4a.40.5` for HE-AAC, `mp4a.6B` for MP3), no longer assuming `.40.2`;
  - VP9 (`vpcC`) and Opus, which the tests needed.
- buffer i's first line names the source: `2-way · MMS · chunked` (or `· packaged`). When neither works it gives the reason, e.g. `can't chunk: already fragmented` or `not an mp4/mov`.

**Tested**
- **Chunker against ffmpeg:** each file rebuilt from its header + every piece, as the loader would. Decoded pictures (framemd5) and audio packets compared one for one with the original, all identical:
  - H.264 with B-frames, index at the end and at the start;
  - HEVC;
  - a MOV rotated 90° (the rotation survives);
  - no audio;
  - 10 minutes (18,000 frames, 200 pieces, index read in 32 ms and all pieces built in 124 ms in node);
  - a 250-frame keyframe gap (7–8 s pieces);
  - an edit-list offset MOV and a TS remux.
- Also identical when every piece was forced into several byte ranges (2.8 on average).
- Codec strings match ffmpeg's for H.264. For HEVC it's the usual `hvc1.1.6.L63.90` where ffmpeg writes `hvc1.1.4.L63.B01`.
- **In headless Chromium with the real Plyr 3.7.8**, on a plain unpackaged VP9/Opus mp4 through the stand-in gateway:
  - it plays chunked; the window fills 30–120 around 70 s;
  - backward jogs land in 10–25 ms; eviction, expired-link re-signing and 'ended' all work;
  - a missing file, a `.mkv`, and an already-fragmented file each take the right path (plain, plain, packaged). A broken index plus a corrupt packaged piece falls back to the plain URL.
  - buffer i's toggle and the earlier loader tests still pass.
- **Not yet run on the iPhone.** To watch: rotated phone videos (whether Safari's MSE honours the rotation) and HEVC under ManagedMediaSource. If `isTypeSupported` says no, it plays the plain way.

### native 15.26 — test: buffer i in the player menu
<!-- 2026-09-27T13:58Z -->

**native** — `stg-native - 15.26 test: buffer i in the player menu`: `assets/web/scray-twoway.js`, `player.js`, `scray-player-controls.js`. Web only.

- **Asked for:** the two-way buffer's stats box was only meant for the test, but it's useful. Make it a player control called **buffer i**, in the ... menu by default, and able to be moved or hidden in Settings.

**What changed**
- **ⓘ buffer i** is a new item in the player's ... menu, next to Native fullscreen and TinEye. A tap shows or hides the box on whatever is playing, and the menu shows a ✓ while it's on.
  - It stays on across videos and app restarts until tapped again. The on/off state is saved on the device under its own key, `scray.bufferInfo`, so an older saved `stats` value from 15.24/15.25 doesn't turn it back on.
  - It's **off by default** now.
- **It works for any video**, not only Hetzner ones (15.25 limited it to the box).
  - On a video that isn't playing two-way, the first line reads `progressive` plus the reason ("not packaged", "not a streamed file", …). Below that come seconds loaded behind and ahead, stalls and seek→ready times.
  - That first line is the quickest way to tell whether a video is really playing two-way.
- **Settings → Player controls** lists it as `ⓘ buffer i`, a menu-only control like TinEye and Native fullscreen: in the ... menu, or hidden. A layout saved before 15.26 gets it added in the menu.
- **Settings → Two-way buffer (test)** loses its "Show the stats box" tick. It keeps the on/off switch and the seconds behind and ahead.

**Tested:**
- In headless Chromium with the real Plyr swap: off by default, a toggle shows the box on a non-Hetzner video (`progressive`), and it stays on into the next video (`2-way · MSE`). Toggling again hides it and clears the key.
- The earlier loader tests all pass.
- `scray-player-controls.js` in node: the default layouts put buffer i in the menu, and an older saved layout gains it in the menu. A customised mode's menu lists it, and a mode with it hidden leaves it out.
- `node --check` clean.
- Picker is unchanged. It has no two-way loader yet, so the control isn't in its list.

### browse 15.75 / native 15.25 — stable: One-command gateway setup, two-way buffer on by default
<!-- 2026-09-27T13:45Z -->

Mac confirmed it works and marked it stable: `--setup` ran on the real gateway, and the packaged test file plays two-way in Native on the iPhone, so ManagedMediaSource is available in Native's WKWebView. This covers native 15.24–15.25 (the two-way loader, then on by default) and browse 15.75 (`gateway/scray-pack.py`), with no code change.

### browse 15.75 / native 15.25 — test: One-command gateway setup, two-way buffer on by default
<!-- 2026-09-27T13:33Z -->

**browse** — `staging-browse - 15.75 test: One-command gateway setup for the two-way buffer`: new `gateway/scray-pack.py`. **native** — `stg-native - 15.25 test: Two-way buffer on by default, one-command gateway setup`: `assets/web/scray-twoway.js`. Web only.

- **Asked for:** as little manual work as possible to get native 15.24's two-way buffer test running. ffmpeg was already on the gateway.

**`scray-pack.py --setup` (gateway)**
- **One command** after uploading the file (anywhere, e.g. `/root`) does everything:
  - installs ffmpeg if it's missing and copies itself to `/opt/scray/`;
  - patches nginx, reloads it and packages a test file;
  - checks the gateway end to end.
  Running it again changes nothing that's already in place.
- **nginx patch** (found by `location /v/` + `secure_link` under `conf.d/` or `sites-enabled/`):
  - the two pk maps go above the first `server {`;
  - the CORS and preflight lines go at the top of `location /v/`;
  - the rewrite becomes `$scray_pk_pre/$1$scray_pk_post` with `set $scray_pk $arg_pk;` before it.
- **Safety:** each piece is only added when missing. The old file is backed up to `/root/scray-nginx-…bak` first. If `nginx -t` rejects the result, the backup goes straight back and nothing is reloaded.
- **Config shapes handled:**
  - the live shape (`rewrite ^/v/(.*)$ /$1? break;` plus the dl lines);
  - Part 3's shape with no rewrite (a rewrite goes before `proxy_pass`);
  - a block that already has CORS headers (only the missing lines go in, with a note if the existing `Access-Control-Allow-Origin` has no `always`).
  - Any other `rewrite` in the block stops it with a pointer to the manual steps.
- **Test file:**
  - With no path it walks the box over WebDAV (dot folders skipped, stops at 60 candidates) for mp4/m4v/mov between 150 MB and 3 GB inside a folder, nearest 800 MB first.
  - It checks each candidate's codec with ffprobe straight over WebDAV (reads only the header) and takes the first H.264.
  - A path can be given instead. It's skipped if it's already packaged.
- **Checks:** it signs its own links with the secret read from `secure_link_md5`, then checks playlist 200, packaged Range 206, preflight 204 + CORS, plain play 206 and expired 410 + CORS. It ends by naming the video to play in Native.
- **Wait after reload:** a 2 s pause, because `nginx -s reload` / `systemctl reload` return before the new workers take over. The first run against the no-rewrite shape failed its playlist check for exactly that reason.
- Also `--verify <path>` to rerun the checks alone.

**Native**
- The two-way buffer is **on by default** (`enabled: true`), so there's nothing to tick. Only a Hetzner video with a packaged copy plays differently. Every other Hetzner play costs one extra small request (a 404 for the playlist) during the test.
- The stats box is on by default and only shows on Hetzner videos.

**Tested:**
- `--setup` against three nginx shapes, each a real nginx 1.24 with `secure_link` in front of a stand-in box, with WebDAV for the walk and upload.
  - Live shape, no path given: skipped a VP9 file, picked and packaged the H.264 `Café & Friends – #1.mp4`, all five checks passed. A second run changed nothing.
  - No-rewrite shape: all five passed.
  - Existing-CORS shape: four passed. The 410 check failed, as expected, because of the existing header without `always`, and the note said so.
  - A failing `nginx -t`: the file was restored byte for byte.
  - `dl=1` still gives `attachment` after the patch.
- Native's loader tests rerun with the new defaults: all pass, including the real Plyr swap.
- **Not yet run on the real gateway or the iPhone.**


### native 15.24 — test: Two-way buffer test for packaged Hetzner videos
<!-- 2026-09-27T13:18Z -->

**native** — `stg-native - 15.24 test: Two-way buffer test for packaged Hetzner videos`: new `assets/web/scray-twoway.js`; `player.js`, `index.html`. Web only. **Gateway** (not in a repo yet): `scray-pack.py` and three additions to `scray.conf`.

- **Asked for:** jogging backwards to be as smooth as forwards on Hetzner videos. Test it in Native first. The plan was the HLS option, starting with a Phase 0 spike on the phone.

**Why it needs its own loader**
- A plain `<video src>` only ever reads ahead from the playhead. hls.js loads forward too. So the loading behind the playhead has to come from our own code, through Media Source Extensions: **ManagedMediaSource** on the iPhone, MediaSource elsewhere.
- A plain MP4 can't be fed to MSE in pieces, so each file is repackaged once on the gateway into fragmented MP4. This is copy only (`ffmpeg -c copy`, single-file fMP4 HLS, ~2 s fragments), with no re-encode and no quality change.

**Packaging (gateway)**
- `scray-pack.py <path>` downloads from the box with the writable sub-account in `/etc/scray/migrate.env` and prints the keyframe spacing (from packet flags, no decoding). It remuxes, then uploads to `video/.scray-hls/<path>/` in the order `media.mp4`, `master.m3u8`, `index.m3u8`, with the index last so a player never sees a half-uploaded copy. `--check` stops after the keyframe report; `--remove` deletes the packaged copy. The original is never touched.
- The dot folder is skipped by every box walk in `api.php` (`$name[0] === '.'`), so packaged copies never turn up as videos.
- `index.m3u8` carries a `#EXT-X-SCRAY-CODECS` line copied from ffmpeg's master playlist, so the player needs one fetch. Players ignore tags they don't know.
- `-bsf:a aac_adtstoasc` is there because a .ts source's AAC otherwise fails to mux. It's a no-op for MP4 sources. HEVC gets `-tag:v hvc1`. Codecs other than H.264 and HEVC are refused.
- The hls muxer rebases timestamps to ~0 even for sources that start late (tested with a +10 s offset MOV and TS), so fragment times match the playlist.

**Gateway (nginx)**
- **No new signing.** `&pk=idx` / `&pk=media` on the original's signed URL are mapped in the `/v/` rewrite onto the packaged files. `secure_link` hashes only the path, so the existing signature covers them. A holder of a valid link gets the same video repackaged and nothing more.
- **CORS:** the loader fetches with a `Range` header, which triggers a preflight, so the gateway answers `OPTIONS` with 204. `Access-Control-*` headers are marked `always`, so a 410 (expired) is readable and the loader can re-sign.

**Loader (`scray-twoway.js`)**
- **`prepare(video)`** runs for `video.source === 'hetzner'` when the setting is on. It fetches the playlist and init segment, picks a MIME type (playlist codecs, then codecs read from `avcC`/`hvcC` in the init, then plain `video/mp4`, whichever `isTypeSupported` accepts first) and returns a Plyr source entry `{ src: blob, type }`. It returns null for off, not packaged (404), no MediaSource in this WebView, CORS blocked or codec unsupported, and the player carries on exactly as before. The reason shows in the stats box. A newer prepare makes an older one give up.
- **`attach(media)`** runs in the same turn as the Plyr swap, before resource selection, so `disableRemotePlayback` is set in time. ManagedMediaSource won't open without it or an AirPlay source.
- **The plain URL is the second `<source>`.** If the MediaSource can't open, the element falls through to it by itself. The open timeout sees that and leaves it playing.
- **Order after a seek:** the fragment under the playhead first, then outwards, two ahead for each one behind, up to the window (default 30 s behind, 60 s ahead). Two fetches at once. Fetches the seek has left outside the window are aborted. A tap or jog fetches its fragment at once; a scrub drag waits until it pauses for 150 ms. A 19-position drag loaded only the final window.
- **Eviction:** anything more than 10 s outside the window is removed. A QuotaExceededError trims hard and retries. iOS's own evictions (`bufferedchange` removedRanges not caused by us) are counted and logged; this is the Phase 0 question.
- **"Loaded"** is read from `sourceBuffer.buffered` (fragment midpoint), not a set we keep, so iOS dropping data is picked up and refetched without extra bookkeeping.
- **Expired links:** a 403/410 calls `scrayHetznerRefresh` once (single flight) and retries on the new URL.
- **Falling back:** a rejected fragment (SourceBuffer `error`, or appended three times without appearing), a media error or an append exception all switch the element to the plain URL at the same time, still playing. `sourceclose` (the player moved on) stops the loader. Not `emptied`: Plyr's own double load fires that at the start, which is what first broke it in testing.
- **endOfStream** is called only when the window reaches the last fragment and it's loaded, so 'ended' still fires for auto-next.
- **Stats box** (Settings → Two-way buffer (test) → Show the stats box): mode, fragment size, MB loaded, loading/queued/done, retries, cuts, evictions, iOS drops, the streaming flag, seconds loaded behind and ahead, stalls, and seek→ready times. It also works on the usual path, so the same file can be compared with the setting on and off. It sits at the top left of the player with `pointer-events: none`.
- **player.js:** `prepare` before the source swap; the second `<source>`; `attach` + `watch` straight after; `stop` + `unwatch` in `resetVideoInline`. The TinEye frame copy uses the signed URL instead of the blob.

**Tested** (headless Chromium, which has no H.264, so on a VP9/Opus clip packaged the same way, against a stand-in gateway with Range, CORS, pk and expiry):
- The packaged file plays two-way and the duration comes from the playlist.
- Paused at 70 s, the window fills 30–120.
- Four 5 s backward jogs landed in 4–15 ms with no fetch for the jogged-to spots; the only fetches were the window sliding back.
- Seeking back to 5 s evicts past 75.
- An expired link is re-signed once and loading continues.
- 'ended' fires.
- Unpackaged → usual path ("not packaged"); setting off → usual path.
- With the real **Plyr 3.7.8** source swap, twice in a row: blob source, playing, window 42–120 around 82 s. This first failed because prepare returned `{ url }` and Plyr copies keys straight onto `<source>`; it now returns `{ src }`.
- A fragment filled with garbage → falls back to the plain URL at 4.8 s, still playing.
- `codecsFromInit` on real H.264 and HEVC init segments: avc1 matches ffmpeg exactly. For HEVC it gives the usual `hvc1.1.6.L63.90` where ffmpeg writes `hvc1.1.4.L63.B01`, so both are tried.
- `scray-pack.py` against a local WebDAV with a `Café & Friends – #1.mp4` path: check, pack, bad path, remove.
- `node --check` clean.
- **Not yet run on the iPhone.** Whether ManagedMediaSource exists in Native's WKWebView, and whether iOS keeps the backward buffer, is what this test is for.


### browse 15.74 / native 15.23 — test: Box rescan reads video details, Rescan box in data-explorer
<!-- 2026-09-26T12:00Z -->

**browse** — `staging-browse - 15.74`: `api.php`, `migrate.html`, `data-explorer.html`. **native** — `stg-native - 15.23 test: Re-list after the box rescan reads video details`: `assets/web/scray-hetzner.js`. Web only.

- **Asked for:** 15.73's rescan to pick up dimensions and metadata the way Picker does, without Picker (option 1: the server reads the headers itself); and ↻ Rescan box in data-explorer too.

**A third stage: reading video details**
- After the catalogue is put right, the rescan goes on to **probing**. Every Hetzner copy on record that is an **mp4 / m4v / mov** with no duration or no width (new ones and any older ones still missing them) gets its header read on the server.
- **`scrayMp4Probe($get, $size)`:** walks the top-level boxes to `moov`, wherever it sits (at the start of a web-ready file, at the end of most camera and editor output). From `mvhd` it takes the duration; from the video track's `tkhd` the width and height, swapped when its matrix turns the picture a quarter turn, so it's what the player shows. That's two or three range reads of a few KB each (`$get` does WebDAV range GETs, as `scrayHetznerOshash` already does). It returns null for anything that isn't an MP4-family file.
- **`scrayHzScanProbeOne`** writes duration, width, height and bitrate (bits a second from size and duration, as Graph gives it) to the copy on record. It writes the same, plus orientation L/P, to the video row when the row has none or describes this copy, with a new `seq`, so the apps sync them.
- **mkv / wmv / avi and the rest aren't read**; they still get their details from Picker.
- Queue: `hz_scan_probe` (filled at the end of reconciling). One file per step inside the runner's 40 s slices, so a long queue just takes more slices. A copy gone meanwhile is marked done, not retried.
- **Cancel** during this stage keeps the moves, new and gone files already applied, and says so.
- The runner is now one loop over the three stages (`walking` → `reconciling` → `probing` → `done`). `SCRAY_HZSCAN_ACTIVE` includes `probing`, so `migrate_state`, the gateway and Native keep it alive and wait for it.

**Pages**
- **migrate.html strip:** "reading video details · N to go" with DETAILS n of m while probing; DETAILS READ (and NO DETAILS when some couldn't be read) when done; the "✓ box rescanned" line adds "details read for N".
- **data-explorer:** **↻ Rescan box** beside Refresh starts the same server job. Its progress is on the button (Reading the box… n/m → Updating the catalogue… → Video details… n/m). It checks once on load in case one is running. When it finishes with the page open, the grid re-reads and the row count line says what changed. Details stay in migrate.html's strip.
- **Native:** the re-fetch's watcher waits through `probing` too, and re-lists when details were read, not only when files moved or appeared.

**Tested:**
- `scrayMp4Probe` on files made with ffmpeg, matched against ffprobe:
  - moov at the end (7.5 s, 1280×720, 3 reads);
  - moov at the start (1 read);
  - a 2 MB 1080p file with moov at the end;
  - an m4v;
  - a mov with 90° display rotation → 720×1280;
  - an mkv → null.
- `scrayHzScanProbeQueue` + `scrayHzScanProbeOne` against SQLite over a small HTTP range server with the files under names with spaces: mp4 and mov filled in (the mov as P); the mkv and a file that already had details weren't queued; a vanished copy was marked done in one step; `seq` bumped.
- data-explorer's button and migrate's strip through walking → probing → done against a stub.
- `php -l` / `node --check` clean.
- **Not run against the real box yet.**

### browse 15.73 / picker 15.20 / native 15.22 — test: Rescan the Hetzner box, In library plays here, loaded bar, download extensions
<!-- 2026-09-26T11:46Z -->

**browse** — `staging-browse - 15.73 test: Rescan the Hetzner box from migrate`: `api.php`, `migrate.html`. **picker** — `staging - 15.20 test: In library plays this device copy first`: `scray-stash-nav.js`. **native** — `stg-native - 15.22 test: Box rescan on re-fetch, In library plays here, loaded bar, download extensions`: `assets/web/scray-hetzner.js`, `scray-stash-nav.js`, `player.js`, and **`modules/scray-native/ios/ScrayBrowser.swift` — the download change needs an IPA build**; the rest is web only.

**1. ↻ Rescan box (migrate.html, api.php)**
- **Asked for:** files moved around the box in WinSCP kept their old locations in data-explorer. Refreshing through Picker works but is slow (it reads each new file's metadata) and needs Picker open. Wanted: the server does it in the background, like migrate and delete, with a status bar.
- **The job (`hetzner_rescan` / `hetzner_rescan_work`):** walks the whole box on the server, one PROPFIND per folder, into `hz_scan_dirs` / `hz_scan_seen`. The runner works 40 s at a time and hands over to a fresh request, the delete queue's pattern (`scrayMigDelPost`). If it dies, `migrate_state` or the gateway's claims start it again, so the page can be closed. Then one transaction brings the catalogue in line:
  - **same path:** kept (size updated if it changed);
  - **moved:** a file gone from one place and a new one with the same name and size somewhere else, exactly one of each. The copy keeps its instance id, so its history, Picker row and links stay; the row takes the new path's tags and levels when it's the copy the row describes, as `hetzner_move` does;
  - **new:** catalogued as a Hetzner copy under `scrayHetznerCatalogueKey`'s key (`name#hetzner` when OneDrive holds the name). No duration or resolution, since WebDAV doesn't know them; Picker reads them when it next fetches that folder;
  - **gone:** the copy is forgotten, as `hetzner_prune` does; the video row and its history stay.
  - Then the cross-account sweep links any new file to its OneDrive twin.
- **Won't guess, won't half-apply:**
  - Two same-name, same-size files gone and one found (or the reverse) are left as gone + new.
  - A file renamed in WinSCP isn't followed: it's forgotten under the old name and catalogued under the new, and the old name's history shows in DUPLICATES → STRANDED.
  - A folder that fails three times, or a walk that finds no video files while copies are on record, stops the scan with nothing changed.
- **migrate.html:** **↻ Rescan box** beside Refresh, and a strip under the delete row in the same style: RESCANNING BOX (folders read of total, video files) → ✓ BOX RESCANNED with MOVED / NEW / GONE / UNCHANGED (plus RESIZED and LINKED when any). It lists up to 8 examples of each change, or the reason it stopped. Cancel while running (nothing is changed), Clear after. The rows re-read once when it finishes.
- **Who may run it:** the console. Native's device key may **start** one and read its **status** only (see 2), not cancel or clear. `start` takes `min_age`: a scan that finished that recently is left as it is.

**2. Native's Hetzner re-fetch rescans too (scray-hetzner.js)**
- Native doesn't read the box. Its Hetzner rows are the catalogue's list (`hetzner_list`), each file's folder taken from its box copy on record, so fixing the catalogue fixes Native.
- A re-fetch (the pill, or the Hetzner button) now also starts the server rescan, unless one finished in the last 10 minutes. It **lists at once without waiting**, as before, so it's no slower. It watches the rescan every 5 s for up to 15 minutes while the app is open, and re-lists quietly if anything moved, appeared or went.
- Cost on the server: roughly one PROPFIND per folder on the box, a few tenths of a second each. Nothing on the phone.

**3. ▶ In library plays this device's copy first (scray-stash-nav.js, Picker and Native, identical)**
- On Native it always opened Picker in the in-app browser. It now looks in this device's own library for any of the scene's files (not just the first), preferring a phone copy, then the Hetzner stream, and plays it right here. Picker is only the fallback when there's none.
- Picker previews from its own library as before, now across all the scene's files, preferring one that isn't a Hetzner copy.

**4. The green loaded bar for every file (Native player.js)**
- `updateBufferedProgress` drew what had loaded for streamed files only (native 15.12), on the grounds that a phone file is all there. It now draws for phone files too, as Picker does.

**5. Browser downloads without an extension get .mp4 (ScrayBrowser.swift)**
- `withExtension()`: a name with no extension is saved as `.mp4`. Trailing dots and spaces are trimmed first, so "clip." becomes "clip.mp4". A name that has an extension keeps it.
- Applied in both places a download is named: `sanitizedFilename` (page-driven downloads) and `WKDownload`'s `decideDestinationUsing`.

**Tested:**
- The reconcile, pulled out of api.php and run against SQLite:
  - a kept file;
  - a moved file (kept its id and score of 7, took C/D's tags and levels);
  - a resized file;
  - a gone file;
  - two same-name, same-size files gone and one found (left as gone + new);
  - a new file whose name OneDrive holds (filed `odname.mp4#hetzner`);
  - the no-files guard (refused).
- migrate.html against a stub: the strip through walking, done (with examples) and failed, plus Cancel / Clear.
- Native's rescan watcher with a fake server: start → status → done with changes → one quiet re-list; a recent scan → nothing more; no changes → no re-list.
- `php -l` and `node --check` clean.
- **Not tested:** the walk against the real box, and the Swift change (no toolchain here).

### browse 15.72 / picker 15.19 / native 15.21 — test: Hetzner in every move, rename and delete
<!-- 2026-09-26T11:22Z -->

**browse** — `staging-browse - 15.72`: `data-explorer.html`, `bulk-stash.html`. **picker** — `staging - 15.19`: `file-operations.js`. **native** — `stg-native - 15.21`: `assets/web/file-operations.js`. Web only, no IPA build.

- **Reported:** Rename on a Storage Box file in data-explorer failed with "no OneDrive copy of this file is on record" (after Delete, 15.71, did the same). Asked to check every move, rename and delete across the three repos for Hetzner.

**Audit — already fine:**
- data-explorer: Move (15.68), Delete (15.71), bulk Rename (`rename_file`), Copies… rename / delete / preview (15.8), 📁 Its folder… (`scray-folder-ops.js`, `side: 'hetzner'`).
- migrate.html: rename through `rename_file`; delete through `migrate_delete_*`, which deletes box copies server side; folders through `scray-folder-ops.js`.
- manage-data: renames through `rename_file`.
- Picker: `renameFile`, `deleteFile`, `moveFile` hand box files to `scray-hetzner.js` (`rename_file` / `hetzner_delete` / `hetzner_move`). Bulk rename and delete go through them. OneDrive ↔ Hetzner moves are refused on purpose (migrate.html's job).
- Native: rename through `rename_file` (catalogue rows); delete through `delete_file` / `scrayHetznerDeleteRow`; move through `hetzner_move` (15.11), within the box.
- Left alone: DUPLICATES → merge & delete removes same-size **OneDrive** extras only, as it always has. A copy on the box is kept, so a migrated file's box copy is never taken for a duplicate.

**Fixed:**
1. **data-explorer single Rename:** `renameFlow` renames through Graph only. A file with any copy on the box now goes through `rename_file`, like the bulk rename and Native: every copy, OneDrive's and the box's, and the row, all or nothing. The key comes from its answer, since a box-only video can be filed as `name#hetzner`.
2. **bulk-stash** had its own older copy of data-explorer's file tools with no Hetzner handling at all: the Copies panel called a box copy "on the phone" and refused it. Ported:
   - data-explorer 15.8's Copies code: box copies show "on Hetzner" with ▶ / Rename… / Delete for good; per-copy rename through `rename_file` or `hetzner_rename` + `instance_split`; per-copy delete through `hetzner_delete`.
   - The single-Rename routing above.
   - 15.71's Delete routing (`delete_file`, the "deleted for good" note, the wrapping error box).
3. **The Move dialog's Delete Folder and Go to Folder** (Picker and Native share it) had been dead for every folder, not only box ones. Since moves across accounts, the picked folder is `{ path, accountKey, accountName }`, and both buttons read it as a string: Delete threw before its confirm, Go to Folder failed inside `getFolderWebUrl`.
   - **Picker:** `folderPick()` reads either shape.
     - A box folder is deleted through `folder_delete` (`side: 'hetzner'`), only when empty, since the box has no recycle bin; the server refuses one with anything in it. Picker's Graph look-alike for the box still refuses folder writes, so this goes round it.
     - Go to Folder is hidden for box folders, which have no web page.
     - A OneDrive folder in a different account than the file is refused, not guessed at: the same path in the file's own drive could be another folder.
   - **Native:** the device key can't delete folders (`folder_delete` is console-only), and Native has no Graph token helper (`refreshTokenForAccount` isn't defined there), so both buttons are hidden for box folders. **Not changed:** for OneDrive folders the two buttons still show on Native but can't work there either.

**Tested** in Chromium against a SQLite catalogue with stubs:
- data-explorer and bulk-stash both showed a box file's Copies line as "on Hetzner" with ▶ / Rename… / Delete…. Rename of `1821278_720p.mp4` sent `rename_file` and the grid followed the new key. bulk-stash's Delete showed the "deleted for good" note, sent `delete_file`, and reported "1 deleted (1 from the Storage Box, for good)".
- Picker's `folderPick` / `deleteHetznerFolder` checked in node: `*7HTZ/lezkiss/old` on the box → `folder_delete` with `7HTZ/lezkiss/old`; a OneDrive folder → not hz; the plain-string shape still read; an empty path refused.
- `node --check` on both apps' files. No page errors.

### native 15.20 — test: Open NordVPN in the browser menu
<!-- 2026-09-26T10:55Z -->

`stg-native - 15.20`: `modules/scray-native/ios/ScrayBrowser.swift`. **Swift, so it needs an IPA build.**

- **Asked for:** a way to open the NordVPN app from the in-app browser's ⋯ menu. Also asked whether the VPN could be switched on and off from inside Scray.
- **Now:** **Open NordVPN** in the ⋯ menu, under Open in Safari. It opens `nordvpn://`, the app's own URL scheme. Opening another app's scheme needs no `LSApplicationQueriesSchemes` entry (that's only for `canOpenURL`), so there's no Info.plist change. If nothing answers (the app isn't installed, or the scheme ever changes), it opens NordVPN's App Store page instead (id 905953485), which has an Open button when the app is installed. Scray stays as it was underneath; iOS's ◀ Scray link in the corner goes back.
- **The scheme is unconfirmed:** NordVPN doesn't document it. The App Store fallback means the button still gets there if it's wrong.
- **On / off from inside Scray: not directly.** iOS only lets an app manage its own VPN configurations (`NEVPNManager` / `NETunnelProviderManager`), never another app's. The workable route would be Shortcuts: two shortcuts in the Shortcuts app (NordVPN's own connect/disconnect actions if it offers them, or iOS's Set VPN action), which Scray runs through `shortcuts://x-callback-url/run-shortcut?name=…&x-success=<scray scheme>`, so it bounces back afterwards. Not built. Offered.
- **Not tested:** no Swift toolchain here; check it after the build.

### browse 15.70 / picker 15.18 / native 15.19 — test: Porntrex links, and Eporner and Porntrex on every scene
<!-- 2026-09-26T10:45Z -->

**browse** — `staging-browse - 15.70`: `scray-stash-profiles.js`. **picker** — `staging - 15.18`: `scray-stash-nav.js`. **native** — `stg-native - 15.19`: `assets/web/scray-stash-nav.js`, the same patch, byte-identical to Picker's. Web only, no IPA build.

- **Asked for:** a porntrex.com link in the Stash panels everywhere, like the Eporner one, and Eporner on every listing: video, performer and studio.
- **Where Eporner was:** performer and studio profiles only (the apps' top bar, browse's profile buttons). A scene (a file's match, the candidate cards, the scenes listed in a profile) had StashDB and Google only.
- **Now:**
  - **Performer and studio profiles:** Indexxx (unless StashDB links there already), Eporner, **Porntrex**.
  - **Every scene:**
    - Apps: each scene card's foot, after Google.
    - Browse: each scene line in a profile, and the matched scene in a file's own Stash panel.
    - Both get **Eporner** and **Porntrex**, searching the scene's title, or the studio and first performer when it has no title.
- **The URL:** Porntrex searches the same way Eporner does, a dashed slug in the path: `https://www.porntrex.com/search/<slug>/` (checked against a published porntrex client library, since the site itself refuses fetches). The slug is the one Eporner already used: lower case, accents dropped, anything else dashed.
- **Apps:** one helper, `tubeLinks(text, cls)`, builds both buttons for the profile bar (`ssn-ext ssn-extsm`) and the scene cards (`ssn-google ssn-google-card`, as Google's), so the two can't drift apart.
- **Checked:** `node --check` on all three. The helper gave `…/search/abigaile-johnson/`, `…/search/minsi-comp-vol-2/` for "Minsi: Comp! Vol. 2", `…/search/fucked-hard-18-jake-wolf/` for an untitled scene, and nothing for an empty name.

### browse 15.68 / native 15.18 — test: Hetzner files move in data-explorer, new folder when uploading
<!-- 2026-09-26T10:13Z -->

**browse** — `staging-browse - 15.68`: `data-explorer.html`, `api.php` (new `upload_mkdir`). **native** — `stg-native - 15.18 test: new folder when uploading`: `assets/web/scray-upload.js`, `assets/web/style.css`. Web only, no IPA build. Native's part needs browse's api.php deployed first.

**1. Move… in data-explorer works on Hetzner files**
- **Reported:** Move on a file that's only on the Storage Box said "None of these can be moved · no OneDrive copy on record". The dialog only ever looked for a OneDrive copy and only listed OneDrive folders.
- **Now:** when a row has no OneDrive copy on record (or OneDrive answers 404), its Storage Box copy is used instead (`hetznerCopyOf`: the newest `file_instances` row with `source = 'hetzner'`, or the line itself from Copies…). The same dialog then works within the box:
  - folders come from `hetzner_ls`, starting in the file's own folder; the crumb reads 🗄 Hetzner;
  - the search box offers every folder the catalogue has seen on the box ("Find a folder on the Storage Box…");
  - **+ New folder** uses `hetzner_mkdir`;
  - **Move here** uses `hetzner_move`, which moves the file and updates the catalogue in one call (and moves it back if the catalogue write fails), so there's no separate catalogue write as for OneDrive.
- A video in OneDrive and on the box still moves its OneDrive copy, as before. Ticking a mix of Hetzner-only and OneDrive files is refused the way two OneDrive accounts already were: move works within one OneDrive, or within the box, at a time.
- Some box rows keep the filename on the end of `path` (see `scrayHetznerFilePath`); `hzDirOf` strips it, so "files are here" and the start folder are right.

**2. + New folder in Native's Upload sheet**
- **Asked for:** uploading to OneDrive or Hetzner from the phone could only go into folders that already existed.
- **Now:** in step 3 FOLDER, **+ New folder** opens a name box under the path (Create, or Enter; Cancel or Esc). The folder is made straight away and opened, with a green "Made …" note, and **Upload N here** puts the files in it. A folder that already exists is simply opened.
- **Where:** inside any folder. At the top level only for Hetzner. A OneDrive upload has to land inside a folder the account is catalogued from (`upload_session`'s stack rule for the device key), so a new top folder there could never be uploaded into.
- **Server, `upload_mkdir`** (body `{ account, path }`): Hetzner → `scrayHetznerMkdirs`; OneDrive → Graph `POST …/children` with `conflictBehavior: fail`, where a 409 means it already exists (answered `existed: true`). Same limits as `upload_session`, including the stack rule for the device key. It isn't in `SCRAY_PRIVILEGED`, so Native's device key can call it. Why a server call and not just uploading to the new path: `upload_folders` 404s on a OneDrive folder that doesn't exist yet, and three files uploading at once could race to create it.
- The name is checked on the phone and again on the server: none of `" * : < > ? / \ |`, no leading dot, no trailing space or dot.

**Tested** in Chromium:
- data-explorer, against a stub api.php: a Hetzner-only file opened in /A with 1 already here; the search found A/Sub; + New folder made A/Sub/Fresh and opened it; Move here sent `hetzner_move` with that path, the dialog closed with "1 moved to /A/Sub/Fresh", and the grid row followed.
- The Upload sheet, in a harness with a stubbed API: no + New folder at the OneDrive top level; in /Vids a bad name was refused; "New Stuff" made `/Vids/New Stuff` and opened it with Upload 1 here ready, and it listed under /Vids afterwards. On Hetzner, a new top folder /Fresh Box worked and the upload session went to it. Esc cancels.
- `php -l` clean. No page errors. `upload_mkdir` has not been run against real Graph or the real box.

### picker 15.16 / native 15.17 — test: X, Xn, XT, Xb and > follow the list filters
<!-- 2026-09-25T14:56Z -->

**picker** — `staging - 15.16`: `randomiser.js`, `player.js`, `scray-views.js`. **native** — `stg-native - 15.17`: `assets/web/randomiser.js`, `player.js`, `scray-views.js`. Web only, no IPA build. The patches are the same in both apps.

- **Asked for:** with a bookmark note filter on, Xb ignored it. The rule of thumb: every X button and > play from the list as the filters leave it; the filtered list is the pool. Basket and history keep their own.
- **Why Xb didn't follow:** in Videos view it picked from every bookmark in the library, on purpose (the old comment said "the main page's tag filters are deliberately NOT consulted"). Only the Bookmarks view, through `scrayFilteredBookmarkEntries`, used the filters.
- **One pool: `scrayPlayPool()`** (randomiser.js, window-exported). It's the main list exactly as it stands: `paginationState.allVideos`, the whole filtered and sorted list, not just the rows drawn, with linked copies collapsed to the copy each row shows. That covers every filter, the search box and the view. Before the list's first draw it works the list out the same way `scrayFilterDisplayedPass` does.
- **X, Xn, XT:** each did its own filter pass (`getFilteredVideos` plus the search box). That was nearly the list but not quite: linked copies weren't collapsed, so a file with two copies was twice as likely and could come up as the copy the row doesn't show. They now take `scrayPlayPool()`. The recent-plays rule, Xn's weighting and XT's random start point are unchanged.
- **Xb:**
  - **Videos view:** every bookmark of the files in the list that passes the note filter (picked notes, excluded notes, keywords), through the new `scrayBookmarkPassesNoteFilter` in scray-views.js, the same test Bookmarks view uses per bookmark.
  - **Bookmarks view:** the bookmark rows in the list.
  - With nothing armed that's every bookmark, as before. An empty result says "No bookmarks in this list".
  - Picker's old bookmarks.php page keeps its own behaviour.
- **> and <:** the list was already the filtered main list, but they stepped from `currentVideoIndex`, which went stale:
  - X passed its place in its own pool (the list minus recent plays), not in the list, so > after X jumped to an arbitrary row.
  - Xn and XT passed a place in the unsorted filtered list.
  - A re-filter or re-sort moved the list under it.
  - For the main and bookmarks lists they now step from where the playing file actually is (`scrayPlayingIndexIn`): by file, plus bookmark time in Bookmarks view, then by linked-copy group. If the file isn't in the list any more, the stored place stands, so > still stays inside what the filters leave. The X buttons now pass the file's real list position too. The random panel, basket and history contexts are unchanged.
- **Tested:** `node --check` on all three files in both apps. jsdom on Xb and `scrayPlayingIndexIn`, with a list of two files and a third filtered out, and a "kiss" note filter: 20 Xb picks gave only the kiss bookmarks of the two listed files (not the third file, not the "hug" bookmark). The lookup found a bookmark clone by file and time, and a different copy by its linked group. Not run on a device.
- Deploy: Picker's three files to sp-staging-sql; Native's assets/web is picked up by the dev app straight away.

### picker 15.15 / native 15.16 — test: studio names in the list open the filter modal
<!-- 2026-09-25T14:44Z -->

**picker** — `staging - 15.15`: `ui.js`, `render.js`, `style.css`. **native** — `stg-native - 15.16`: `assets/web/ui.js`, `render.js`, `style.css`. Web only, no IPA build. The patches are the same in both apps.

- **Asked for:** make the studio names in the list's studio column tappable, bringing up the same filter modal as tapping the name in the open row.
- **StashDB studio** (dark text): a tap goes to `scrayPerformerChoice(video, name, 'studio')`, the filter-or-search modal that the purple studio chip in the open row uses.
- **Studio from the folders** (grey text, e.g. "aa" or "aa / sub"): each folder is its own tappable name, and a tap gets the folder crumb's filter / search / exclude modal, the same as the blue crumbs on the open row's path line.
  - To share that, the crumb's click handler in `createClickablePath` is moved, unchanged, into `scrayFolderTagAction(folder)` in ui.js (window-exported), and the crumbs call it. The open row behaves exactly as before.
- **Only a tap ON a name** is taken (the span stops the click). A tap on the empty part of the cell still does whatever Settings > Tap a column says for Studio (default: nothing). Bulk mode still takes every tap first, at the document.
- The names get a faint dotted underline (`.lc-studio-link`) as the cue that they can be tapped. The text and colours are otherwise unchanged, so the column reads, searches, highlights and sorts as before. It applies to every list built by `scrayBuildListRow` (main, random, history, basket); folder-group header lines aren't touched.
- **Tested:** `node --check` on ui.js and render.js in both apps. jsdom on `scrayLinkStudioCell`: a StashDB studio called the performer/studio choice with 'studio'; "aa / sub" became two names and tapping "sub" called the folder action with "sub"; neither reached the row's click, and a tap on the cell outside the names did. Not run on a device.
- Deploy: Picker's three files to sp-staging-sql; Native's assets/web is picked up by the dev app straight away.

### native 15.15 — test: offline download panel starts minimised
<!-- 2026-09-25T12:34Z -->

**native** — `stg-native - 15.15`: `assets/web/scray-hetzner.js`. Web only, no IPA build.

- **Asked for:** when an offline download starts, show its status folded to the pill rather than open.
- The SAVING OFFLINE panel now starts minimised: D shows the "⬇ 46%" pill, and tapping it opens the full panel. That covers downloads picked up after a reload too.
- If the panel is already on screen, a new D leaves it as it is, open or folded. So does Retry, which is pressed inside the open panel.
- **Tested:** `node --check`; in jsdom, D showed the pill ("⬇ 46%") with the panel folded.
- Deploy: assets/web, picked up by the dev app straight away.

### native 15.14 — test: Offline toggle label, now-playing D saves Hetzner files, Played sort removed
<!-- 2026-09-25T12:30Z -->

**native** — `stg-native - 15.14`: `assets/web/randomiser.js`, `player.js`, `index.html`. Web only, no IPA build.

- **Asked for:** the Offline toggle to read just "Offline" when off, and only the count with a download symbol (a down arrow in a circle) when on. The D button in the now-playing row wasn't downloading. Remove the last-played sort button.
- **Offline toggle:** off reads "Offline" (was "Offline: All"); on reads a circled down arrow and the count, e.g. "⬇ 212", still orange. The arrow is a small inline SVG in the button's text colour rather than an emoji, so it looks the same on every iOS version and doesn't turn into a blue emoji tile. The count is the whole library's phone files, as in 15.13.
- **Now-playing D:** the button row under the playing video (player.js) had its own copy of D from before Hetzner, which set the page's location to the file's link. For a streamed Hetzner file that meant nothing was saved. It now goes through `scrayHetznerDownload` first, as the list rows' D has since 15.10, so a Hetzner file saves to Offline with the SAVING OFFLINE panel. Phone and OneDrive files behave as before. `downloadVideoInline` (window.downloadVideo, nothing calls it at the moment) got the same check.
- **Played sort:** the "Played" button is gone from the sort row. The `played` sort key stays in scrayListSort, so a sort saved with it still loads and Clear still removes it.
- **Picker:** not touched. Say if you want the same label and sort-row change there.
- **Tested:** `node --check` on player.js and randomiser.js. Not run on a device.
- Deploy: assets/web, picked up by the dev app straight away.

### native 15.13 — test: offline downloads in the upload-style panel, offline count fixed
<!-- 2026-09-25T12:12Z -->

**native** — `stg-native - 15.13`: `assets/web/scray-hetzner.js`, `randomiser.js`, `style.css`. Web only, no IPA build.

- **Asked for:** the dark "⬇ name 46% · 18.6 MB/s" strips that D on a Hetzner row showed bottom-left were ugly and sat under the corner buttons (X R H …). Use the OneDrive/Hetzner upload panel's template instead, collapsible and all, clear of the corner buttons. And the Offline button's count said 0: it should count every offline video, not just the ones in Offline/.
- **SAVING OFFLINE panel** (`#scrayOfflinePanel`, scray-hetzner.js) is built like the UPLOADS panel from `scray-upload.js`, with the same `up-*` classes:
  - for each file coming down: name, "Phone › Offline", a bar, then % · got of total · speed · time left, and Cancel this file. With several files there's an "All" bar with the combined figures. Each file then shows "adding to the library…" and lands in the list with ✓.
  - ▾ folds it to a pill ("⬇ 46%", "✓" or "n failed"), and tapping the pill opens it again. Show/Hide the list; failed or cancelled files get **Retry**, which gets a fresh signed link for the same row and starts over; **Clear** once nothing's going.
  - A start that Swift refuses (the name is already in Offline, say) now shows as a failed line in the panel rather than an alert.
  - It no longer vanishes 4s after finishing. It stays until Clear, as uploads do.
  - After a page reload it picks up downloads Swift is still running (`offlineStatus(null)`), which the old strips lost.
- **Placement:** style.css's upload-panel rules are now written for both ids (`:is(#scrayUploadPanel, #scrayOfflinePanel)`), so it gets the same place: bottom-right on phones, lifted by UPLOAD_PANEL_LIFT (88px) above the corner-button row. If the upload panel is up as well, `placePanel` stacks this one on top of it (a ResizeObserver on the upload panel keeps it there as that one grows, shrinks or folds) and caps its height to the room left.
- **Offline count:** `syncOfflineOnlyToggleLabel` counted `window.allVideos`, which only Picker sets, so it was always 0. It now counts every phone file in the library (`scrayIsOffline` = `isLocalVideo`), whatever folder it's in and whatever else is filtered. `getFilteredVideos` refreshes the count from the library list it already reads (`scrayCountOffline`), a label sync with no count yet reads the library itself, and a finished D download updates it. The filter itself was already right; only the number was wrong.
- **Picker:** nothing to port. Picker has no on-phone download, and its Offline count reads the keys Native publishes (`scrayOfflineKeys`), which is a different path that already works.
- **Tested:** `node --check`, plus jsdom with a stand-in bridge. Two D's gave two file blocks, the list toggle and the All bar. ▾ gave the "⬇ 46%" pill and it expanded again. A finished file was added to the library, marked ✓ and forgotten in Swift. A refused start showed as failed with the reason. Cancel went to Swift and showed Retry. Clear hid the panel. A download already running before a reload was picked up. **Not checked on the phone:** where it sits against the corner buttons in portrait, landscape and FLS. It uses the upload panel's lift, so it should land where uploads do.
- Deploy: assets/web, picked up by the dev app straight away.

### native 15.12 — test: green loaded segments on the progress bar for Hetzner streams
<!-- 2026-09-25T08:20Z -->

**native** — `stg-native - 15.12`: `assets/web/player.js`, `assets/web/style.css`. Web only, no IPA build.

- **Asked for:** Picker's green "loaded" highlight on the progress bar, for videos Native streams from Hetzner.
- **Ported from Picker** (`updateBufferedProgress`, same CSS): one green segment per range in `media.buffered`, redrawn on Plyr's `progress` and `timeupdate` and when the bar is built. "n% buffered" sits above the bar on the right, mirroring the timestamp, and hides with the controls. Native never had it: phone files are all there.
- **Streaming only:** the current video must not be a phone file (`isLocalVideo`). A phone file would just be a solid green bar, so it gets nothing, as before.
- `.permanent-progress-filled` is now `position: relative; z-index: 30`, so the white "played" fill paints over the green (z 20) and under the bookmark markers (z 60), as in Picker. In Native the fill is in the normal flow rather than absolute, so this changes no layout.
- The bar runs at its usual reduced opacity, so the green is dimmed with it, as in Picker.
- Tested: `node --check`. Otherwise a straight copy of Picker's function plus the streaming check; not run on a device.
- Deploy: assets/web, picked up by the dev app straight away.

### native 15.11 / browse 15.56 — test: offline mode (D saves Hetzner files to Offline, bold offline titles, Offline toggle) + delete/rename/move on Hetzner
<!-- 2026-09-24T15:05Z -->

**native** — `stg-native - 15.11`: `modules/scray-native/ios/ScrayOffline.swift` (new), `ScrayNativeView.swift`, `ScrayRunMonitor.swift`, `assets/web/scray-hetzner.js`, `scray-bridge.js`, `file-operations.js`, `scray-rename.js`, `randomiser.js`, `ui.js`, `index.html`, `style.css`. **Swift - needs an IPA build** for D's download; the rest works in the dev app straight away. **browse** — `staging-browse - 15.56`: `api.php` (`hetzner_move` for the device key).

- **Asked for:** an offline mode like Picker's. D saves a Hetzner file to an offline folder; every offline file (the existing phone files too) is bold and underlined; there's an Offline-only toggle; streamed and offline files look different. Delete, rename and move should work on streamed Hetzner rows as they do for OneDrive. For a phone file linked to a Hetzner catalogue row, rename and delete should ask "this phone only" or "everywhere".
- **D saves to `<video folder>/Offline/`** (Mac chose the direct route over the in-app browser's download).
  - `ScrayOffline.swift` downloads the signed link with a URLSession download task and moves the file into `Offline/` inside the linked folder. From then on it's an ordinary phone file. New bridge calls: `offlineStart` / `offlineStatus` / `offlineCancel` / `offlineForget`.
  - While saving, the screen is held on (`ScrayRunMonitor`, as for uploads), with a short background grace.
  - A name already in Offline is refused before starting. A clash that turns up during the download is kept as "name (2)", never written over.
  - The page (`scray-hetzner.js`) shows a small panel bottom-left, "⬇ name 42% · 3.1 MB/s", with ✕ to stop. When it finishes, the file is added to the library at once (as `scrayPlayDownloaded` does) and a quiet sync follows. That drops a Hetzner row with the same key (the phone copy wins); otherwise the two show as one row with P and H chips, the phone's lit.
  - A 403 or 410 (an expired link) says to try D again.
  - On an app built before 15.11, D falls back to 15.10's in-app-browser download.
- **Offline = on this phone.** `scrayIsOffline` is `isLocalVideo`. `scray-offline-title` (bold and underlined, Picker's CSS) now exists in Native's style.css. render.js already applied it, but the class was never defined, and `ui.js`'s filename wrapper now applies it too. A streamed Hetzner row stays plain, and italic.
- **Offline toggle** (after Orientation): "Offline: All", or orange "Offline (n)" showing only phone files. Clear all and the filter reset turn it off, as in Picker. No floating pill, since Native's bar has none of these.
- **Streamed Hetzner rows:**
  - **Delete** goes through `delete_file`, the same action as Native's "delete everywhere". It deletes the box copy for good (no recycle bin) and tombstones the catalogue row; a OneDrive copy under the same key goes to the Recycle bin, and the modal says so. The row then leaves the library.
  - **Rename** already went through `scrayRenameCatalogueRow` → `rename_file`, which renames the box copy and moves the catalogue row. Only the message changes: it now counts the Hetzner copies.
  - **Move** uses `hetzner_move` with the row's instance id (`hetznerInstanceId`, stored since 15.10). The new-folder box works as for OneDrive. The row takes the new folder and tags at once. A Hetzner file can't be moved to a phone folder (use D), or the other way round.
  - Hetzner rows now store their folder with no leading slash, the same shape as phone rows, so the Move list lines them up.
- **Phone files linked to Hetzner:** rename's "Rename everywhere" and delete's typed "delete" already reached every copy under the file's own key, Hetzner included (rename_file / delete_file). They now also reach **the Hetzner copy of the same file it's linked to** when that copy is filed under its own key (`<name>#hetzner`, because OneDrive holds the name). That means a library row in the same variant group, streaming from the box, with the same file name (`scrayHetznerLinkedCopies`). A linked copy with a different name (a 4K version, say) is another file and is left alone. The wording in both modals says OneDrive, Hetzner and the catalogue.
- **browse 15.56:** `hetzner_move` accepts the device key. It already reaches further through `delete_file`, which deletes box copies for good; a move keeps the file. `hetzner_rename`, `_delete` and `_mkdir` stay Picker's. **Check `hetzner_move` isn't in `SCRAY_PRIVILEGED` in `scray_auth.php`.**
- **Tested:**
  - `php -l`; `node --check` on every changed script.
  - `scray-hetzner.js` in jsdom with fake-indexeddb and a stand-in bridge. D sent `{ id, url, filename, folder: "Offline" }`. The panel showed "50% · 1.0 MB/s". On "finished" the file was added as `Offline/a.mp4`, counted as offline, and synced.
  - The linked `#hetzner` copy was found by variant group and name.
  - Move sent the instance id and the folder, and the row took the new path and tags. Delete called `delete_file` and left the phone copy.
  - **The Swift isn't compiled here** (no Xcode). The IPA build is its first compile.
- **Watch:** a big download needs the app in front; the screen stays on, but iOS suspends it once the app has been in the background a while, and D starts it over. Delete on a streamed row is permanent on the box.
- Deploy: browse `api.php`, then an IPA build for native.

### native 15.10 / browse 15.55 — test: Hetzner in Native - fetch button, streaming, Hetz filter, Migrated sort
<!-- 2026-09-24T14:10Z -->

**native** — `stg-native - 15.10`: `assets/web/scray-hetzner.js` (new), `index.html`, `player.js`, `scray-sync-ui.js`, `scray-upload.js`, `db.js`, `randomiser.js`, `render.js`, `basket.js`, `history.js`, `random-panel.js`, `style.css`. Web only, no IPA build. **browse** — `staging-browse - 15.55`: `api.php` (`hetzner_list`).

- **Asked for:** the Hetzner box has no sign-in, unlike OneDrive, so Native can stream it. A Hetzner button to add every file on the box to the library, a Hetz toggle, the Migrated sort, and whatever else streaming needs. This reverses 14.52, which undid 14.51's Hetzner source when Hetzner was to live in Picker only. 14.51 is the base, updated for everything since.
- **browse `hetzner_list`** is back (14.54's, retired in 14.55): every non-deleted catalogue video with a Hetzner copy, in video_key pages. It returns file facts, tags, levels, `created_date`, where the file is on the box (`scrayHetznerFilePath`), the copy's instance id, and whether there's a OneDrive copy. It's read-only and meant for the device key, so it must **not** go on `SCRAY_PRIVILEGED`.
- **The Hetzner button** (next to Folder, `scray-hetzner.js`) lists the box and writes one library row per video: `hz:<video_key>`, driveId `hetzner`, accountKey `Hetzner::hetzner` (the catalogue's own values, so `scrayIsHetznerVideo` reads them as Picker's does). It then runs a quiet catalogue sync, which brings down scores, bookmarks, variant links and `migrated_at`.
  - Once added, the button hides and a **☁ Hetzner (n)** pill joins the folder pills. Tap it twice to re-fetch, which adds new files and drops ones gone from the box. Tap the cross, then the pill, to remove them; that removes them from the phone's library only.
  - A row 14.51 left behind (`hetzner::box`) is updated or dropped by the first fetch.
- **Phone vs box.** A migrated file is its own catalogue row on the box (`<name>#hetzner`), linked to the original as a variant. So a phone file and its box copy are **one row with two size chips**: superscript **P** (phone) and **H** (Hetzner). **The phone copy is shown by default** (`scrayPickVariant`: remembered pick, else the largest phone copy, else the largest), and on a same-size tie the phone's chip comes first. Only a box copy under the very same key as a phone file would list twice; that one is skipped, and `scrayHetznerDedupe` drops it at the start of every sync if a phone copy turns up later.
  - Hetzner filenames are italic, and so is any row that has a Hetzner copy (as picker 14.36/14.38).
- **Streaming:** `refreshVideoBeforeUse` asks `hetzner_url` by video_key before any OneDrive account is looked up (`scrayHetznerRefresh`, as picker 14.31). If a Hetzner row can't get a link, the error overlay says so; before this it would have failed silently.
- **D on a Hetzner row** opens the signed link with `dl=1` in the in-app browser, which saves it to its Downloads. The other D paths set `window.location.href`, which would have navigated Scray's own page away. This applies to all six D handlers (list, basket, history, random panel).
- **Hetz toggle** (after Uncat): off, then Hetz (on the box), then No Hetz. Red when armed. Clear all and the filter reset turn it off. Same code as picker 15.9.
- **Migrated sort** (after Created): `migrated_at` is now a meta field (`db.js META_FIELDS`), so phone files get it too, since they take no source fields from a pull. browse 15.53 backfilled it on rows this phone's cursor has already passed, so the next sync does **one full pull** for every key (localStorage `scray.repull.migratedAt`), then goes back to deltas.
- **Guards, as in 14.51:** `pushOfflineFlags` sends phone files only; otherwise the whole box would be flagged as on this phone. `scrayIsPhoneOnly` requires a phone file, so Hetzner rows get no upload offer, no blue ⬆ badge and no Uncat entry. Folder scans only ever remove `driveId "local"` rows, so they leave Hetzner rows alone. Delete, move and rename on a Hetzner row stop at "Account not found", which is safe.
- **Tested:**
  - `php -l`; `hetzner_list` against an in-memory SQLite database: only videos with a box copy, paging by `after`, `hetzner_path` and instance id right.
  - `node --check` on every changed script.
  - `scray-hetzner.js` in jsdom with fake-indexeddb. A three-row listing over two pages gave 2 added, the phone's key skipped, and a 14.51 leftover removed. Paths, tags and created date were right, the rows were stamped synced, and the pill showed. D gave the `&dl=1` link. Dedupe dropped a row once its phone copy appeared. Remove left the phone files alone.
  - The variant pick: phone shown by default at the same size, and still shown when a bigger Hetzner copy is in the group.
  - Not run on a device.
- **Watch:** the first sync after this is a full pull, so slower once. Streaming needs the gateway's signed URLs to play in WKWebView, which they do in Safari (Part 3.4). D needs the `dl=1` nginx map from picker 14.35; without it the browser just plays the file in a tab.
- Deploy: browse `api.php` first. Native's assets/web files are picked up by the dev app straight away.

### picker 15.13 / native 15.9 — test: filter button on the bookmark edit rail
<!-- 2026-09-24T08:50Z -->

**picker** — `staging - 15.13`, **native** — `stg-native - 15.9`: `player.js` (both, same patch). No Swift - native picks it up in the dev app straight away.

- **Asked for:** on the marker rail's ✎ editor (Adjust / Delete), a filter option with a filter symbol that turns the bookmark's term into a filter; with several terms, pick one or more and a tap anywhere else confirms.
- **Where:** a funnel button (inline SVG - there's no funnel character that renders reliably) right after the bookmark's name on the edit rail. The rail asks for one button's width more.
- **What a "term" is:** the note's keywords, `scrayNoteKeywords` - its hand-filed keyword list from manage-data if it has one, else the note's own words minus stopwords. They go into `scrayNoteKeywordFilter`, the same set the NOTE cloud's keyword chips and the purple keyword pills use, so the pill appears in the bar and removes the usual way.
  - **One term:** applied straight away, rail closes, `Filter: kiss` feedback.
  - **Several:** the rail becomes a chip per term. Tap to tick (purple) / untick (dashed). Terms already in the filter start ticked, so unticking one takes it off. **A tap anywhere off the rail confirms** and is swallowed - it doesn't also play/pause, seek or raise another marker's rail. ✕ goes back to the edit rail without changing anything. Confirming with nothing changed just closes.
  - **No keywords at all** (a note made only of stopwords): falls back to the mapped note itself as a Notes pick. No note at all: "No note to filter by".
- Keyword picks combine with the existing any/all keyword switch as they do from the cloud (any by default).
- Uses Clear all's guards when refreshing (`scraySuppressScrollUntil`, `skipPanelAutoOpen`) so the list behind the player doesn't scroll and the landscape random panel doesn't pop open.
- Tested in jsdom against the real rail code: single term applied; three terms with one already on → ticks, untick, outside mousedown confirms and the following click is swallowed; a tap inside the rail doesn't confirm; ✕ returns to the edit rail and leaves outside taps alone afterwards; stopword-only note → Notes pick. `node --check` on both.
- **Watch:** on-device, that the outside tap in FLS confirms without also toggling the controls; and a note with many keywords squeezes the chips (ellipsis) on a narrow bar.
- Deploy: picker player.js.

### native 15.8 — test: in-app browser: last-tab button, controls moved and customisable, Jira report in the menu
<!-- 2026-09-23T20:30Z -->

**native** — `stg-native - 15.8`: `ScrayBrowser.swift`, `ScrayBrowserControls.swift` (new), `ScrayNativeView.swift`, `assets/web/VERSION`. **Swift - needs an IPA build.**

- **Last tab** (⇄ as `rectangle.2.swap`, two rectangles trading places), between › and reload. It goes to the tab you were on before this one; tapping again comes back, so it flicks between a pair.
  - Held by identity, not index (`lastTab` / `shownTab`, both weak), since closing and pinning shift indices. Whatever takes you to another tab counts: the tab list, a new tab, a link opening in one.
  - Closing the tab on screen doesn't reset it - the last tab stays what it was. Closing the last tab itself greys the button. A fresh launch starts with none.
- **Downloads and ⋯ moved to the top**, after home. The collapsed address strip hides every top control now, not just home.
- **⋯ menu:** Downloads and New Tab lines are gone (both are buttons). New: **Jira Report** and **Browser Controls…**.
  - **Jira Report:** the modal lives in Scray's own page behind the browser, so the browser steps aside (as ✕ does - tabs stay) and `ScrayNativeView.openBugReport` opens it. The page you were on goes into the report's console log and starts the "What happened?" box as `In-app browser: <url>`, which you can clear. No change to scray-bugreport.js.
- **Browser Controls…** - the browser's Player Controls. Every control is in one of four places, in an order you set: **Top** (beside the address), **Bottom bar**, **In the ⋯ menu** (a line at the top of the menu, doing what the button does - Back/Forward/Last Tab greyed when there's nowhere to go), or **Hidden**. Drag by the handles; each drop is saved and applied behind the sheet straight away. Reset puts the default back.
  - Default: top = home, downloads, ⋯; bottom = ‹P, ‹, ›, last tab, reload, +, tabs, ✕.
  - Two rules: ⋯ is always a button (it's the way back to this screen) and ✕ can go in the menu but can't be hidden. Enforced both when dragging and when reading what's saved.
  - Nothing on the bottom bar → the bar goes and the page gets the room.
  - Saved per phone in UserDefaults `scray.browser.controls.v1`; a control that's missing from what's saved (a new one in a later build) goes where the default has it.
  - The StashDB ↱ stays fixed beside the address - it only shows on stashdb.org.
- **Watch:** lots of buttons at the top squeeze the address field (it gives way to them); the bottom bar fits about ten.
- Tested: the three Swift files parse cleanly (tree-sitter). Not compiled - there's no Swift toolchain here - so the IPA build is the first compile.

### native 15.7 — test: the in-app browser's address bar completes from history, with an ✕ per suggestion
<!-- 2026-09-22T19:10Z -->
- **What:** typing in the browser's address bar drops a list under it - up to 6 pages from history, title over URL. Tap one to go there. Focusing the bar with the current page in it offers the places you go most, since completing against the page you are already on is no use.
- **Each row has an ✕** that forgets that URL, so a page you don't want offered again stops coming back. A 44pt target, so it isn't hit while aiming at the row.
  - It drops the URL from **this phone's** history (`scray.browser.history`) only. The History screen is the server's copy, and clearing a suggestion shouldn't quietly wipe a page off every device. Visiting the page again will of course put it back.
- **Where the list comes from:** `ScrayBrowserSync.suggestions(matching:limit:)` - this device's own history, not the server. The bar answers on every keystroke, and a round trip per keystroke would be slow and pointless: the pages you type at are the ones you visit on this phone. Offline it behaves the same.
- **Ranking:** one row per URL however many times it has been visited; a match at the start of the host first, then the visit count, then how recently. A site opened daily beats one opened once last month.
- **Layout:** the list floats over the page like the download pill rather than resizing it - the keyboard is already up, and a reflow underneath would be one movement too many. It closes when the bar loses focus, on Go, and on a tap through to a page.
- Swift, so this one needs a **full IPA build**; `assets/web` alone won't pick it up.
- Not compiled here - there's no Swift toolchain on this machine, so it has had a read-through and a brace/paren balance check only.
- Deploy: modules/scray-native/ios/ScrayBrowser.swift, modules/scray-native/ios/ScrayBrowserSync.swift, assets/web/VERSION.

### picker 15.8 / native 15.6 — test: COL on the right in FLS, where it sits outside FLS
<!-- 2026-09-22T16:00Z -->
- **Symptom:** after 15.7 / 15.5, COL showed in FLS but on the left of the screen (seen in portrait), not the right.
- **Cause:** the dock spans the whole width, and normally the scrolling strip (flex: 1) fills it and pushes the frozen group to the right. FLS hides the strip, so COL fell back to flex-start: the left edge.
- **Fix:** the FLS dock rule adds `justify-content: flex-end`. The dock keeps the same bottom and right offsets it has outside FLS, so COL lands exactly where it normally is.
- Deploy: disguise.js (both repos).

### picker 15.7 / native 15.5 — stable: filter row tidy (Uncat, orientation icon, Hetz) + COL back in FLS
<!-- 2026-09-22T15:31Z -->

Mac confirmed it works and marked it stable. This covers picker 15.5–15.7 and native 15.3–15.5 (Player controls in Settings, the stop icon, and the filter row plus COL in FLS), with no code change.

### picker 15.7 / native 15.5 — test: filter row tidy (Uncat, orientation icon, Hetz) + COL back in FLS
<!-- 2026-09-22T15:24Z -->
- **Orientation (both):** the toggle shows rectangles instead of words: ▭▯ (both, filter off), ▭ (landscape) and ▯ (portrait). They're inline SVG in currentColor, so they look the same on every font. It's still blue when a filter is on, and the title and aria-label name the state. randomiser.js `ORIENTATION_CYCLE` / `syncOrientationToggleLabel`.
- **Uncat (native):** the button reads "Uncat" in both states, and blue means it's on. It was "Uncat: All" / "Uncat only". Picker has no Uncat button, so nothing to change there.
- **Hetz (picker only):** a new button at the end of the filter row that shows only Hetzner Storage Box files. The label stays "Hetz", and it turns red when on.
  - It's the same shape as Offline: a flag on the button's dataset, judged by `scrayIsHetznerVideo`, the test the D, move and delete paths already use.
  - Clear-all and the filter reset turn it off. It has the filter-toggle styling in style-index.css.
  - No floating pill for it (Offline has one); add it if wanted.
- **COL in FLS (both):** 13.134 took the whole disguise dock out of fullscreen. The dock is drawn again in FLS only (MPFS still has none), with every child except COL hidden. So COL sits alone in its usual bottom-right spot, in the screen's own frame and not rotated with the player.
  - It follows the player controls: full opacity while they're up (not FS_ANCHOR_OPACITY's 0.45), and gone with the tap-to-wake catcher when they idle. That's the existing is-controls-hidden pair.
  - Peek is unchanged: the whole dock comes back as before.
- Deploy: picker randomiser.js, disguise.js, index.php, style-index.css. Native: assets/web/randomiser.js, disguise.js, index.html.

### picker 15.6 / native 15.4 — test: stop button icon matches play/pause (centred SVG square)
<!-- 2026-09-22T15:12Z -->
- **Symptom:** the ■ stop control looked small and sat off-centre next to Plyr's play/pause, most visibly in FLS.
- **Cause:** the stop was a text glyph (`■`), so its size and position depended on the font's metrics and baseline. Plyr's icons are 18px SVGs centred by flex.
- **Fix:** `attachStopButton` now draws an SVG square (18×18 viewBox, 12px square, currentColor) instead of the glyph. style.css centres it with inline-flex and sizes the svg at 18px, like Plyr's icons. The Stop button also has an `aria-label`.
- The Player controls menu entry still reads "■  Stop" (text there is fine).
- Deploy: player.js, style.css (both repos).

### picker 15.5 / native 15.3 — test: Settings > Player controls (order, show/hide, ... menu per MPB/MPFS/FLS)
<!-- 2026-09-22T15:06Z -->
- **What:** a new **Player controls** section in Settings. You pick MPB, MPFS or FLS, then:
  - set the order of the bar's controls with ▲ ▼;
  - put each control on the **Bar**, in the **...** menu, or **Hide** it.
  - A preview line shows the bar, the menu and the hidden controls. Each mode has **Reset to built-in** and **Copy to…** another mode.
- **Controls covered:** ▶ play, ■ stop, ↻ rotate, ↺ back to MPFS (FLS only), 🔒 position lock (FLS only), X, Xb, H<, >, M>, BM, fullscreen, mute (the volume slider goes with it), and the ... button itself. Native fullscreen and TinEye can be moved around the menu or hidden, but can't go on the bar.
- **How it works:** new `scray-player-controls.js`, loaded straight after player.js on every page that has the player (picker: index, bookmarks, basket-checkout; native: index, bookmarks).
  - A mode you haven't customised is left exactly as style.css lays it out. A customised mode gets inline `order` and `display` (!important, so they beat style.css's per-mode hide rules) on the buttons player.js already makes.
  - Nothing is created or removed. X stays in the DOM even when it's hidden, because swipe-up random clicks it.
  - A control in the ... menu is a tap-through to the hidden button. It runs deferred and re-queried, like swipe-up random, because several of these rebuild the player. The ... button hides itself when its menu is empty.
  - Re-applied after each control rebuild (the three attach sites in player.js) and on body-class, resize and orientation changes. Desktop, device landscape and the mini-player are never touched.
- player.js: the overflow's two items now carry keys (`nativeFs`, `tineye`), and the menu goes through `window.scrayPlayerControlsOverflow`.
- The layout is saved per device in localStorage (`scray_player_controls_v1`), so each browser and the app keep their own. Saving a mode that matches the built-in layout clears it.
- **Watch for:** the editor's starting layout is read from style.css (MPB/MPFS hide X, Xb, H<, BM; FLS hides ↻ and BM). If a mode looks different on the phone before you customise it, that table (`HIDDEN_BY_DEFAULT`) is what's off. The bar itself isn't affected.
- Deploy: picker scray-player-controls.js (new), player.js, index.php, bookmarks.php, basket-checkout.php. Native: assets/web/scray-player-controls.js (new), player.js, index.html, bookmarks.html.

### native 15.2 — stable: Hetzner copies count for Stash matching
<!-- 2026-09-21T16:28Z -->

Mac confirmed it works and marked it stable. This covers native 15.1–15.2, with no code change.

### native 15.2 — test: Hetzner copies count for Stash matching
<!-- 2026-09-21T15:37Z -->

**native** — `stg-native - 15.2`: `assets/web/file-operations.js`, `assets/web/VERSION`. The server side is browse 15.2.

The Stash lookup for a file uploaded to Hetzner said "No OneDrive copy of this video is on record" and offered no match. The server now fingerprints the box copy, so the lookup works. The modal's fallback line reads "There is no OneDrive or Hetzner copy of this file on record…", as in Picker.

### native 15.1 — test: Upload goes to Hetzner too
<!-- 2026-09-21T15:23Z -->

**native** — `stg-native - 15.1`: `assets/web/scray-upload.js`, `assets/web/context-menu.js`, `assets/web/style.css`, `assets/web/randomiser.js` (a comment), `assets/web/VERSION`. Goes with browse 15.1, which does the work.

- The ⋯ / long-press item "Upload OneDrive" is now **"Upload"**, and the sheet's title "Upload to OneDrive" is now **"Upload"**.
- **Hetzner** appears in the account step beside the OneDrive accounts, marked "Storage Box" and in italics, as Picker marks Hetzner files. It has:
  - its free space;
  - its top folders as stacks;
  - live subfolders;
  - its folders in the search (the placeholder now says "Find a folder in OneDrive or Hetzner…").

  "Last used" works for it like any other destination.
- The wording no longer assumes OneDrive: "asking for an upload link…", "Choose where they go.", and "Nothing to upload to is connected on the server".
- A Hetzner path from upload_done gains its leading slash for the panel.
- The queue, the parallel uploads, the panel, the in-browser pill, adopting the phone copy and pushing its bookmarks are all unchanged, as is Swift.
- **No IPA build**: the gateway's receiver speaks the OneDrive protocol that ScrayUploads.swift already uses. A few of Swift's own error strings still say "OneDrive" (for example "OneDrive refused the upload"). Those change with the next build that happens anyway.

### native 15.0 — stable: version 15
<!-- 2026-09-21T15:07Z -->

**native**: the version goes to 15.0 and is marked stable. Mac made this call for all three repos, closing the 14.x line. It also marks stable every 14.x test entry still open, in this repo's version file only, with no code change.

### picker 14.34 / native 14.54 — test: holding 🔍 (and Clear all) clears everything again
<!-- 2026-09-21T10:50Z -->

**picker** — `staging - 14.34`: `randomiser.js`, `VERSION`
**native** — `stg-native - 14.54`: `assets/web/randomiser.js`, `assets/web/VERSION`. Web only.

Mac: holding the corner 🔍 to clear the search and filters did nothing, in either app.

**Found by reproducing it.** I served Picker locally, opened it in headless Chromium as an iPhone and held the button with touch events. The hold itself worked: no cancel, the timer fired, and `scrayClearAllFilters` ran. That function threw part-way, though, so nothing after the tag dropdowns ran. The search term, excludes, scores and orientation were never cleared.

**Why it threw.** `fillSelect` re-initialises select2 on every refill, and the tag dropdowns' cascade handlers (`change.scray`) refill the other dropdowns. "All tags" also refills *itself*. By the time a dropdown has been refilled once, its own cascade handler sits ahead of select2's in the handler list. So a `change` on "All tags" runs the cascade first, which destroys the select2 instance, and then jQuery calls that destroyed instance's handler, which it had already queued for the same event. The handler finds its data adapter gone and throws "Cannot read properties of null (reading 'current')". The throw comes up through `.trigger('change')` into the caller.

**Fix.** A new `scrayResetSelect(sel, value)` does the val/trigger inside a try, and says so in the console when select2 throws. It is used by:
- `scrayClearAllFilters` (the pills bar Clear all, and the hold) for the four tag dropdowns and the default-excludes restore;
- `clearAllFilters` (the big Clear) for all five dropdowns.

It's safe to swallow: by the time the stale handler runs, the cascade has already applied the change, and the new instance painted itself when it was built.

**Not changed:** `fillSelect` still re-initialises select2 each time. Reusing the instance would fix the root cause, but it changes how an open dropdown behaves when its options change underneath it. Other places that `.trigger('change')` on "All tags" can hit the same throw, but they're the last thing in their handler, so nothing after them is lost.

**Tested:** in headless Chromium (iPhone 13 profile), with a search term set and the button held for one second. Before the fix: the term stayed and the throw was logged. After: the search box and pill are empty, and the console shows the one warning. `node --check` on both copies.

### native 14.53 — test: a site's new window opens in a new tab
<!-- 2026-09-21T10:40Z -->

**native** — `stg-native - 14.53`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION`. **Needs a new IPA build.**

Mac asked for any site that forces a link into a new window to open it in a new tab. A `target="_blank"` link already did (a link activation). A **scripted `window.open`** went to the modal sheet built for MSAL's sign-in popup, which Picker no longer uses since tokens moved to the server.

**Change:** `createWebViewWith` now opens a scripted window as a tab too, selected, with `opener` set so ‹P can go back to the page. It's still built from the configuration WebKit hands over, so it is a real child window and `window.opener` works. A tab opened this way is marked `openedByScript`. When that page calls `window.close()` on itself (a sign-in popup, typically), `webViewDidClose` closes the tab and selects the opener rather than the tab next to it. The modal sheet is left in place, unused.

**Watch:** a site that opens a popup and then polls it (OAuth) sees the same child window as before, just in a tab. If one misbehaves, the old sheet is still in the code to route that site back to.

**Tested:** Swift not compiled here.

### native 14.52 — test: undo the Hetzner source (Hetzner lives in Picker)
<!-- 2026-09-21T10:17Z -->

**native** — `stg-native - 14.52`: `assets/web/index.html`, `player.js`, `scray-sync-ui.js`, `scray-upload.js` (back to 14.50), `assets/web/scray-hetzner.js` (deleted), `assets/web/VERSION`. Web only.

Mac tested 14.51 (the fetch worked) and redirected. Hetzner is an account in Picker, the app that fetches from OneDrive, so there is no Hetzner button and no streaming in Native. All four files are byte-for-byte back to 14.50 and the new script is gone. browse 14.55 removes the `hetzner_list` action that 14.51 read.

A Hetzner video still reaches Native's catalogue pull like any other row, but Native lists only files on the phone, so it doesn't show. A Hetzner copy linked to a OneDrive one as variants shows on Native only as the phone copy.

### native 14.51 — test: Hetzner videos as a source - fetch, stream, remove
<!-- 2026-09-21T09:14Z -->

**native** — `stg-native - 14.51`: `assets/web/scray-hetzner.js` (new), `assets/web/index.html`, `assets/web/player.js`, `assets/web/scray-sync-ui.js`, `assets/web/scray-upload.js`, `assets/web/VERSION`. Web only, no IPA build. Needs browse 14.54 (`hetzner_list`) on the server.

Mac picked "Fetch button, like an account": the Storage Box joins the library as its own source, next to the phone folder, rather than being mixed in silently.

**How it's shaped.** Native's library held only phone files, so a catalogue pull could never add a Hetzner-only video. The pull only refreshes rows it already has. `scray-hetzner.js` pages `hetzner_list` and writes one videoSource row per video, with `oneDriveId: "hz:<video_key>"`, `driveId: "hetzner"` and `accountKey: "hetzner::box"`. It also creates a meta row if none exists, so history and ratings attach as they do for any other video. After writing, it runs a quiet `scraySyncLibrary` so the rows pick up the catalogue's tags and levels, then stamps `cataloguePath` so later syncs treat them as delta rows.

**Phone copy wins.** A video with a phone file is skipped on fetch. `scrayHetznerDedupe` runs at the start of every sync and drops any hz row whose key now has a phone copy (e.g. after a download), so nothing lists twice.

**The pill.** "☁ Hetzner (n)" is appended to the folder pills by wrapping `renderFolderPills`. Tap twice to re-fetch; tap the cross, then the pill, to remove. Removing takes out only the hz rows; meta (history, ratings) stays, as it does when a folder is removed. The **Hetzner** button next to **Folder** hides once the source is on.

**Playing.** `refreshVideoBeforeUse` asks `hetzner_url` by video_key for hz rows (and for rows with no id or a `key:` id) before the OneDrive path. An hz row that can't get a URL throws, rather than falling through to "Account not found".

**Guards found by walking every `getAllVideos()` consumer:**
- `pushOfflineFlags` sends only `isLocalVideo` rows. offline_sync has whole-list semantics, so otherwise the whole box would be flagged as on this phone.
- The upload sheet's `isPhoneOnly` also requires `isLocalVideo`, so streamed rows are never offered for upload.
- Delete/move on an hz row fails at "Account not found", which is safe. Rename goes through `scrayRenameCatalogueRow`, which the scan respects since browse 14.53.

**Tested:** `node --check` on all four scripts. Not run on a device.

### native 14.50 — test: browser toolbar in one strip with the close button last
<!-- 2026-09-20T16:28Z -->

**native** — `stg-native - 14.50`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac picked Option B from the mockup: ✕ joins the other buttons rather than sitting alone at the far left.

**Change:** ✕ was a `UIBarButtonItem` pinned to the left of the toolbar with a flexible space after it (14.25). It is now an ordinary `UIButton` at the end of the same stack as the rest, so the toolbar is one right-aligned pill of nine — ‹P ‹ › ↻ + tabs tray ⋯ ✕ — and iOS 26 draws it as one group. It takes the same 34×34 box as its neighbours.

**The one risk** is that ✕ now sits next to ⋯, so a mis-tap ends the session rather than opening a menu. It wears `.secondaryLabel` rather than the blue of the navigation buttons, which is the cheapest way to make it read as a different kind of control. If it turns out to be too easy to hit, the fix is a gap before it rather than moving it back.

**Tested:** Swift not compiled here.

### native 14.49 — test: hold a link for a new tab, and ‹N back to Native
<!-- 2026-09-20T16:26Z -->

**native** — `stg-native - 14.49`: `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayNativeView.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Two of the three things Mac asked for in the browser. The third - moving ✕ to the right of the toolbar - is waiting on a mockup he asked to see first (Option A: the button group to the left edge, ✕ on the right; Option B: ✕ as the last button in the same pill).

**Holding a link.** `contextMenuConfigurationForElement` now returns the browser's own menu: **Open**, **Open in New Tab**, **Open in Background**, **Copy Link**, **Share…**. WebKit's preview above it is kept. Its own menu could never offer these - the tabs belong to this browser, not to WebKit. Each new tab records the page it came from as its `opener`, so ‹P still works from it. A background tab refreshes the ⧉ count and says so in a toast rather than jumping you away from what you were reading.

**‹N (back to Native).** ‹P has had a Picker trail to follow since 14.20 - the Picker page in this tab's history, or the Picker tab that opened it - but a trip that started in Native's own view had no equivalent and fell back to Picker's home page.
- `present(url:home:fromNative:)` marks a session that began in Native's view. Both of `ScrayNativeView`'s ways in pass it: the `openBrowser` bridge call and a `target="_blank"` link in the app's own web view.
- With that set and no Picker trail on the current page, the button reads **‹N** in Native's green and closes the browser - which is what going back to Native is; the app's view is still on the page that sent you, and the tabs stay open behind it, as they do for ✕.
- A page with a Picker trail still shows ‹P, whichever way the session started, because that trail is the more specific answer. The flag clears when the browser is dismissed, so reopening it from the ring shows ‹P again.

**Tested:** Swift not compiled here.

### native 14.48 — test: screen stays on while the app is in front
<!-- 2026-09-20T16:15Z -->

**native** — `stg-native - 14.48`: `modules/scray-native/ios/ScrayRunMonitor.swift`, `modules/scray-native/ios/ScrayNativeModule.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac asked for the phone not to sleep while the app is open.

The idle timer was already being held, but only while something was transferring - a basket run, a download or an upload (13.47). Everything else - reading a list, watching the modal, picking files to upload - let the phone lock on its own.

**Change:** `ScrayRunMonitor` now holds the screen on for as long as the app is the frontmost app, and lets go when it isn't. It listens for `didBecomeActive` / `willResignActive` and keeps its own `appIsActive` rather than reading `applicationState`, which still reports `.active` inside `willResignActive`. Both reasons to hold - a transfer, or the app being in front - go through one `applyIdleTimer()`, so a transfer that is still running when the app goes away keeps its own hold exactly as before.

It is wired from the module's `OnCreate`, because the monitor used to be woken only by a run starting. ⚙️ `ScrayRunMonitor.keepScreenOnWhileActive` turns it off again.

**Watch for:** the phone won't lock by itself while Scray is open, so it will sit lit on a table until you lock it or switch away. Say if it should be only while the player is up instead.

**Tested:** Swift not compiled here.

### native 14.47 — test: menu item reads Upload OneDrive
<!-- 2026-09-20T16:12Z -->

**native** — `stg-native - 14.47`: `assets/web/context-menu.js`, `assets/web/randomiser.js`, `assets/web/scray-upload.js`, `assets/web/VERSION`

Mac asked for the per-video menu's "Upload to OneDrive…" to read **Upload OneDrive**.

Renamed in `context-menu.js`, along with the already-there check that reads the label back (it compares by label, so the old string would have let a second copy of the item in). The two comments naming the old label follow it. The sheet's own heading still reads "Upload to OneDrive" - it is a title, not a menu item; say if that should change too.

**Tested:** `node --check` passes.

### native 14.46 — test: typed-delete prompt reads as a sentence again
<!-- 2026-09-20T15:51Z -->

**native** — `stg-native - 14.46`: `assets/web/style.css`, `assets/web/VERSION`

14.44's typed confirmation worked, but its prompt came out spread across the line: "Also delete from OneDrive? Type … **delete** … to allow it."

**Cause:** `.scray-delete-everywhere label` was `display: flex` with a gap, written for the checkbox sitting beside its text. With the checkbox gone, each run of text and the `<b>` became separate flex items, spaced apart by the gap and stretched by the row.

**Fix:** that label is `display: block` now, so the prompt flows as one sentence, and the `<b>` carries a pale red highlight so the word to type still stands out. CSS only; the delete behaviour is untouched.

**Tested:** by eye against the screenshot of the broken layout. Not seen rendered.

### native 14.45 — test: upload piece size follows what OneDrive accepts, and is shown
<!-- 2026-09-20T15:43Z -->

**native** — `stg-native - 14.45`: `modules/scray-native/ios/ScrayUploads.swift`, `assets/web/scray-upload.js`, `assets/web/VERSION` (**needs a new IPA build** for the Swift half)

14.43 raised the piece size to 25 MiB. Mac, on a new IPA, still saw 10 MB going up at a time.

**The likely cause:** a 202 names the next byte OneDrive wants, and that is not always the end of what was just sent. OneDrive can take the first part of a large piece and ask for the rest. The code already trusted `nextExpectedRanges` over what it sent — correct, and why nothing broke — but it then re-sent the remainder as a fresh 25 MiB piece, so the visible step stayed 10 MB and every piece sent 15 MiB that was thrown away. Unverified: it fits what he's seeing, but the answers themselves have not been read yet.

**Change:**
- **Follow the answers.** When a 202 acknowledges less than was sent, that size (rounded down to a whole 320 KiB, floor 1.25 MiB) becomes the piece size for the rest of the run. It only ever goes down, and it resets when the app restarts. The panel says "OneDrive is taking 10 MiB a piece" the first time it shrinks, and it goes to the log.
- **Say the piece size.** The job status now carries `piece`, and the upload panel prints it next to the speed ("… · 25 MB pieces"). That is what settles the question next time: the panel says what is really going up, whatever the source says.

**If it still reads 10 MB after this build**, that is OneDrive's limit and the app is now matching it, not fighting it. The parallel files from 14.43 are then what carries the speed.

**Tested:** `node --check` passes. Swift not compiled here.

### browse 14.42 / picker 14.30 / native 14.44 — test: five fixes - typed delete, hold clears filters, rename offer, number-stripping, bulk stash edit
<!-- 2026-09-20T15:38Z -->

**browse** — `staging-browse - 14.42`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.30`: `ui.js`, `randomiser.js`, `file-operations.js`, `scray-stash-nav.js`, `scray-stash-edit.js`, `scray-bulk-select.js`, `style.css`, `VERSION` · **native** — `stg-native - 14.44`: the same files under `assets/web/`, plus `assets/web/VERSION`

Five things Mac asked for in one go.

**1. Delete from OneDrive has to be typed (native).** `showDeleteModal`'s "Also delete from OneDrive" checkbox was one stray tap away from sending every copy of a file to the Recycle bin. It is now a text box: the word **delete** has to be written out before the button becomes "Delete everywhere". The box turns red once it reads right. Phone-only delete is unchanged and still the default.

**2. Holding the magnifier clears the tag filters too.** It cleared the search term only. It now runs `scrayClearAllFilters` — what the Clear all pill does: tags, studios, scores, excludes (bar the defaults) and the search boxes. The hold also fires with no search term now, as long as something is filtered, via the new `window.scrayAnyFilterOn()` (the same count the Clear all pill appears on).

**3. "Rename too?" instead of an automatic rename.** 13.189 closed the Stash modal after a match and opened the rename modal on top. Now the Stash modal stays open — the scene you just attached is what you want to read while choosing a name — and a green chip at the top of the panel offers the rename. Tapping it opens the rename modal above the still-open Stash modal.

**4. A number stuck on a word is dropped from search terms.** `clean()` in `scray-stash-nav.js`, which the Filename button and de-Camel both use, now strips trailing digits: "radke2" → "radke", "remaster2" → "remaster". Three letters at least, so a code like "EP447" survives, and a word that is all digits is left alone (a year in a title is worth searching for).

**5. Bulk stash edit — the S button on the bulk bar.** Select files, tap the violet **S**, and the Correct details form opens in bulk mode.
- **The form** is the same one, with the same vocabulary and dropdowns, cut to studio, performers and tags. Anything left blank is left alone on every file, so nothing is blanked by omission. Performers and tags each have **Add to what's there** (the default) or **Replace**.
- **Saving** is two calls, not one per file: matched files take the fields as corrections (`stash_edit_override_save`), the rest as hand-entered details (`stash_edit_manual_save`). Because a hand-entered save replaces the whole entry, each of those rows carries its own existing fields back up untouched. New performers get their gender asked first, as in the single-file form.
- **api.php:** the apps' `stash_edit_*` aliases took one row per call. They now take up to 500, the console action's own limit, reaching exactly the same per-row checks. New alias `stash_edit_list` reads several files' editable rows for the device key — the by-keys form only, never a scope, which would hand that key the whole catalogue.

**Tested:** `php -l` passes; `node --check` passes on every changed file; the number-stripping was run over sample filenames ("FreyaMayer2_ANewStar_1280x720_60fps" → "Freya Mayer A New Star", "EP447 Isabella Jules" unchanged). The bulk save has not been run against real files yet — try it on two files first.

### native 14.43 — test: faster uploads - three files at once, 25 MiB pieces
<!-- 2026-09-20T15:09Z -->

**native** — `stg-native - 14.43`: `assets/web/scray-upload.js`, `modules/scray-native/ios/ScrayUploads.swift`, `assets/web/VERSION` (**the piece size needs a new IPA build**; the parallel files don't)

Mac found uploads from the app much slower than OneDrive's own web upload on desktop, with the app visibly going up in 10 MB steps. (The same day, OneDrive's UK/EU upload servers were slow for everyone. Switching the VPN from London to New York fixed that part.)

**Why it's slow:** one file goes up as a strict sequence of pieces, because Graph upload sessions require them in order. Each piece waits for OneDrive's 202 before the next is sent. So a single file spends part of its time idle between pieces and rarely fills a fast line, and the longer the route (a VPN), the bigger that idle share. The queue also sent only one file at a time.

**Change:**
- **Parallel files (`scray-upload.js`, ⚙️ `PARALLEL = 3`):** separate files are separate upload sessions, so up to three go at once.
  - `pump()` now claims items synchronously (sets them to `starting` before the async start) and keeps up to `PARALLEL` running. `Q.running` is gone, replaced by an `active` count.
  - `recover()` holds the pump with `Q.recovering` while it reattaches every in-flight job after a reload. There can be several of those now.
  - The panel shows a block per active file. The batch line shows the combined speed and "N of M done, K going up".
- **Bigger pieces (`ScrayUploads.swift`):** 10 MiB → 25 MiB (80 × 320 KiB), so there are fewer pauses per file. Graph allows up to 60 MiB. This stays lower because each piece is held in memory and three files can be in flight.

**Tested:** `node --check` passes. Swift not compiled here.

### browse 14.41 / picker 14.29 / native 14.42 — test: mapped studio suggested wherever folder tags are (rename, lookup, data-explorer)
<!-- 2026-09-20T14:46Z -->

**browse** — `staging-browse - 14.41`: `scray-rename-extras.js`, `VERSION.txt` · **picker** — `staging - 14.29`: `scray-stash-nav.js`, `file-operations.js`, `VERSION` · **native** — `stg-native - 14.42`: `assets/web/scray-stash-nav.js`, `assets/web/file-operations.js`, `assets/web/VERSION`

Follow-up to picker 14.28 / native 14.41. Mac found the Stash lookup's not-found panel still showed only "2ngm / classics / aa" and asked for the mapped studio anywhere folder tags are suggested, data-explorer's rename included.

**Change:**
- **Shared helper:** the lookup is now `scrayStashNav.studioSuggestions(tags)`, shared by every app surface. It also compares with hyphens read as spaces, because folder tags are hyphenated ("amateur-allure") and studio names aren't.
- **Apps:** the Stash lookup's not-found pills and the rename modal's tag pills (`file-operations.js`) add the mapped studio after the folder tags, in violet (`#6c4fd8`). They keep that colour after a tap.
- **Browse:** `scray-rename-extras.js` covers the Rename dialog on both data-explorer and bulk-stash. It already fetched `name_map_get` for the censor list, so the studio map now comes with it. The pills re-render when that lands. The same rule is copied there because browse doesn't load the apps' scripts. The violet `.rnTag.studio` style is injected once per page.

**Tested:** `node --check` passes on all changed JS. The helper was run with mappings amateur allure→aa and evil angel→EA: `aa` → Amateur Allure, `evil-angel` → EA.

### picker 14.28 / native 14.41 — test: Stash search suggests the studio a folder name maps to
<!-- 2026-09-20T14:40Z -->

**picker** — `staging - 14.28`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.41`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION`

The Stash search panel offers the file's folder tags as pills ("2ngm", "classics", "aa"). "aa" is Mac's short name for Amateur Allure in manage-data's studio mappings, and StashDB doesn't know it. He asked for the mapped studio to be suggested as well.

**Change:** after the folder and bracket tags, `pathTags` adds studio pills from `scrayNameMap`'s studio dictionary, in either direction. A tag that matches a *mapped* name suggests the raw studio it was mapped from ("aa" → "Amateur Allure"). A tag that matches a raw studio suggests its mapped name. The dictionary only carries raw names folded to lowercase (`raw_key`), so those are title-cased for the pill; StashDB's search ignores case. The new pills are violet rather than blue, with a "Studio name mapped in manage-data" tooltip, and tapping one adds it to or removes it from the box like any other pill.

**Tested:** `node --check` passes; the two copies are byte-identical.

### picker 14.27 / native 14.40 — test: incremental re-fetch (+new / −deleted) and free space in the upload folder search
<!-- 2026-09-20T14:21Z -->

**picker** — `staging - 14.27`: `auth.js`, `onedrive.js`, `style.css`, `VERSION` · **native** — `stg-native - 14.40`: `assets/web/scray-upload.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac asked for three things: free space next to the account on the upload sheet's folder-search rows (native), a way to fetch just the new files instead of a full OneDrive refresh, and a −# count for deleted files on the yellow pill (picker).

**Free space on folder-search hits (native):** each row now shows the account and, under it, "324 GB free", or "12 GB free · too small" in red when the ticked files won't fit. It uses the `upload_quota` results the account list already fetches (13.54). The in-place updater now updates every element for that account, not just the first, because the search shows one account on many rows.

**Deleted files on the pill (picker):** 13.194's delta check was already counting files deleted in OneDrive (`gone`), but it only showed them in the tooltip. Now:
- The button turns yellow for either direction.
- A "−2" shows in light red after the "(+3)". It's `::before` on `data-gone-videos`, so the `btn.textContent` rewrites can't wipe it. The button becomes inline-flex only while it's set, so flex `order` can place it last.
- The tooltip lists the deleted files' names.
- The delta reader is split out as `scrayDeltaCollect`. A file that shows up in two folders' deltas (moved between selected folders) now counts as live, not as one removed plus one added.

**Incremental re-fetch (picker):** `scrayIncrementalRefetch(acc)`, run by tapping the yellow pill (it used to do a full fetch) or by the new **⚡ Incremental Re-fetch** button in the Refresh modal.
- It follows the same cursors. For each new video it fetches the full item, because the delta leaves out `parentReference.path`. It turns that into the record a full scan writes, using `scrayGraphItemToVideo`, now shared with `fetchAllVideosRecursive` so the two can't drift apart. Then it saves locally and pushes to the catalogue.
- Deleted files come off IndexedDB in one transaction and are sent to `instance_forget` (per file, rather than 14.25's sweep).
- The cursors only move forward once all of that has landed, so a failure part way through leaves them where they were.
- Any selected folder without a usable cursor (never set up, 410, Business drive) makes it fall back to the full fetch, which sets the cursors up again.
- **Not handled:** renames and moves inside the selected folders. The apps' own renames already carry the history across, and re-keying rows behind them is how history gets stranded. A deleted *folder* may come back as the folder alone, without its files, so those files aren't counted. A full fetch still picks up both.

**Tested:** `node --check` passes on `auth.js`, `onedrive.js` and `scray-upload.js`. Not yet run against Graph.

### browse 14.40 / picker 14.26 / native 14.39 — test: Unmatch on the Stash modal, withdrawing the fingerprint from StashDB
<!-- 2026-09-20T09:52Z -->

**browse** — `staging-browse - 14.40`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.26`: `file-operations.js`, `scray-stash-edit.js`, `VERSION` · **native** — `stg-native - 14.39`: `assets/web/file-operations.js`, `assets/web/scray-stash-edit.js`, `assets/web/VERSION`

Mac had pasted the wrong StashDB scene for `lily_winters_720.mp4` in the player's Stash modal, which submitted the file's oshash to StashDB against that scene. He asked how to undo it and where the unmatch option was. "Remove these details" in Correct details did nothing.

**Why Remove did nothing:** a scene attached by pasting its URL (`stash_submit`) is stored with `match_method = 'manual'`, even though it's a real StashDB id. `scrayStashEditRows` flagged rows as hand-entered by the *method*, so the editor opened in manual mode and offered "Remove these details". That calls `stash_edit_manual_delete`, which only accepts `manual:` ids, so it was refused. Saving corrections on those rows was refused the same way, by `stash_edit_manual_save`. The only unmatch was `stash_unmatch`, and that was on the console pages (bulk-stash, stash-manual, data-explorer) only.

**Fix:**
- **Hand-entered now means a `manual:` id**, not the method. A pasted StashDB scene opens as a real match: Correct details saves as a correction, and it can be unmatched. The stash-manual list scopes (`manual`, `all`, include matched) use the same test.
- **New `stash_edit_unmatch`:** a one-file, device-key-allowed alias of `stash_unmatch` for the apps. By default it's a full undo:
  - It detaches the scene, drops any corrections and the unpromoted imported timestamps (as before), and records the pairing as rejected.
  - **`drop_timestamps`:** it also soft-deletes the timestamps that attaching copied into your real bookmarks. It only removes ones still exactly as imported (same time, source `stash`, note unchanged), then bumps seq so the clients pick up the change.
  - **`retract`:** if the pairing was ours (attached by hand or a review accept, or a candidate with `submitted_at`), it sends `submitFingerprint` with `vote: REMOVE` (retried as `unmatch: true` on older stash-box). This runs after the local commit, so a StashDB failure never blocks the local unmatch. A match that came only from other people's fingerprints has nothing of ours to withdraw, and the note says so.
  - `stash_unmatch` on the console accepts the same two flags but leaves both off by default.
- **`stash_submit` clears a rejection** of the exact scene you're attaching, so re-attaching a scene you unmatched earlier isn't undone by the next bulk run.
- **`stash_scene`** says "You unmatched this file…" instead of "StashDB did not recognise it" for a file in the `rejected` state.
- **Apps:** the lookup panel has a red **✕ Unmatch** next to Correct details on every real match. It takes two taps (no `confirm()`, because of FLS and iOS). The Correct details editor also has **Unmatch this scene**, whether or not there are corrections. Both use the shared `scrayStashEdit.unmatch()`, which refreshes names, the S button and (when bookmarks went) that video's bookmarks. The panel then reloads to the not-found view with a note of what happened at StashDB, ready for the right scene to be pasted.

**Kept:** the pairing is still recorded as rejected. If other people also submitted that hash to the wrong scene, Re-check says "still points at a scene you unmatched" instead of silently re-attaching it. Pasting any scene, including that one, overrules it.

**Tested:** `php -l` passes; `node --check` passes on all four JS files. The StashDB `vote: REMOVE` call hasn't been tried against the live server yet.

### native 14.38 — test: browser favourites upload on the first sync
<!-- 2026-09-19T17:45Z -->

**native** — `stg-native - 14.38`: `modules/scray-native/ios/ScrayBrowserSync.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac found his in-app browser favourites weren't in the dev app, and weren't on browser.html either, so the regular app had never uploaded them.

**Cause:** a bug in 14.29's `pullFavourites`. It returned early with `guard rev != seen`. On a device that had never synced (`seen` 0), against a server whose list had never been written (`rev` 0), the two were equal. So it returned before the first-sync branch that merges and uploads. Only adding or removing a favourite (`saveFavourites` → `pushFavourites`) would have uploaded the list. Opening the browser never did.

**Fix:** the guard is now `seen == 0 || rev != seen`: a device that has never synced always runs the first-sync merge. That merge skips the upload when there's nothing on either side, so an empty phone doesn't write an empty list.

**Until the new IPA is on the phone:** in the regular app, add or remove any favourite (or add one and remove it again). That uploads the whole list straight away. Then open the dev app's browser (from the Picker button), close it and open it again: the dev app has never synced and the server now has a list, so it merges it in.

**Not tested:** Swift not compiled here.

### native 14.37 — test: OneDrive upload pill shows over the in-app browser too
<!-- 2026-09-19T16:20Z -->

**native** — `stg-native - 14.37`: `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayNativeView.swift`, `assets/web/scray-upload.js`, `assets/web/scray-bridge.js`, `assets/web/VERSION` (**needs a new IPA build**)

Mac asked for the minimised OneDrive upload widget to show over Picker and the in-app browser as well, not only over Native.

**Why it didn't:** the upload queue and its panel are part of Native's own page (`scray-upload.js`). The in-app browser is a full-screen native view on top of that page, so the panel was underneath it, however it was drawn. The uploads themselves carry on (Swift sends the bytes, and Native's page keeps polling), there was just nothing to see.

- **Web → Swift:** `renderPanel` now starts with `reportBadge()`, which works out the minimised pill's label and whether anything is still going up. It sends that as `uploadBadge({ label, active })` whenever it changes. The label is the whole batch's %, plus "· N files" when more than one is left. `renderPanel` already runs on every upload poll, even with the panel hidden, so the badge keeps up. An older IPA rejects the action and it's ignored.
- **Swift:** `ScrayBrowser.setUploadBadge` stores it and redraws a blue capsule, "⬆ 45% · 3 files", top-left just under the address bar. That mirrors the orange download pill top-right, so the two never overlap. It shows while anything is uploading and goes when the queue is done. It's also checked every time the browser appears.
- **Tap:** the browser closes and Native's upload panel opens full (`scrayUploadQueue.show()`).

**Tested:** `node --check` passes on both JS files. **Swift not compiled** (no Xcode here), so the IPA build is the first compile.

### browse 14.38 / picker 14.24 / native 14.36 — test: In library filter on every Stash profile, plus Indexxx and Eporner links
<!-- 2026-09-19T16:00Z -->

**browse** — `staging-browse - 14.38`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.24`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.36`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only, no IPA build)

Mac asked for an "In library" filter at the top of each Stash profile, like the In library button on scene cards, showing only the scenes he has. Switching it on should also add that studio or performer to the app's tag filter. Separately, he asked for an Indexxx link and an Eporner search link at the top of every profile.

- **In library** is a green toggle at the start of a studio's or performer's top bar.
  - **Server:** `stash_nav` `studio` / `performer` take `in_library: 1`. Instead of StashDB's paged list (25 at a time, most of it not yours), it returns every scene of your files for that profile at once, newest first.
  - **Candidates:** found locally by name. For a performer, `stash_performers.name` or `as_name` matching the profile's name or any alias. For a studio, `stash_scenes.studio` matching its name, an alias or one of its sub-studios. Live files only.
  - **Confirmation:** each candidate is fetched from StashDB by id (40 scenes per request, richest selection with fallbacks) and kept only if the scene really has this performer's id / this studio's id (or one under it). A namesake's scene never gets in. The profile's own filters still apply: a performer's Studio pick, a studio's performer and sub-studio picks.
  - **Display:** the heading reads "In your library · N", with no Load more. The studio's "Scenes on StashDB" fact is hidden while it's on, since that count would be yours.
  - **Tag filter:** switching it on adds the studio / performer to the app's STU / PERF filter, unless it's already there. Switching it off removes it again, but only if the toggle was what added it.
- **Mapped studio names in the filter.** Both In library and the existing "Filter by this studio" button now use the studio's **mapped** name, which is what the STU cloud holds. Before, the full StashDB name was added, which the list never matched for a mapped studio.
- **Indexxx and Eporner** buttons sit in the same top bar on performers and studios.
  - Indexxx is its search (`indexxx.com/search/?query=<name>`). It's left out when the studio's own StashDB links already include an indexxx page.
  - Eporner is its search page for the name as a slug (`eporner.com/search/<name-with-dashes>/`, accents dropped).
  - Both open the way the other external links do.

**Tested:** `php -l` passes. The candidate and confirm step was run on a small SQLite database with a mocked StashDB: two files credited to "Jane", only the one whose scene has the right performer id kept, and likewise by studio id. `node --check` passes. A jsdom run: the top bar showed In library, Eporner and Unblur (no Indexxx, since the studio already links one). Switching on sent `in_library: 1`, showed "In your library · 1" and added "aa" (the mapped name) to the studio filter. Switching off removed it and went back to the full list.

### browse 14.37 / picker 14.23 / native 14.35 — test: Stash nav's find box searches your library first, StashDB on request, with server-side counts
<!-- 2026-09-19T15:30Z -->

**browse** — `staging-browse - 14.37`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.23`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.35`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only, no IPA build)

Mac's screenshots of 14.34 showed three problems:
- Amateur Allure read "Picker 21 · Native 21" in Native but "Picker 266 · Native 10" in Picker.
- Performers he has files of had no counts, while performers he has none of did.
- Searching was slow and flickery ("no results", then results).

His answer: search the library first, and add a "search globally" option at the bottom.

**Why the counts were wrong (14.34 counted in each app):**
- Each app counted over its own `getAllVideos()`. In Native that list doesn't hold the whole catalogue's Stash names, so both of its numbers were really "on this phone" (21), while Picker's Native number came from the offline flag (10). The two apps were counting different things.
- A count was matched to a StashDB result **by name only**. A namesake (a StashDB performer who happens to share a name with someone in the catalogue) picked up that person's files, and a performer credited under another spelling got nothing.

**Fix: the library search is the list.** The new `stash_nav` op `local` answers the box first. No StashDB call, one SQL pass on the server:
  - It goes over every live matched file, using the same effective data the lists use: an override's studio and cast win over StashDB's.
  - It collects each studio and performer name with **all** (live files carrying it = Picker) and **phone** (those with `videos.offline = 1`, which Native reports).
  - It keeps the names containing every typed word; a studio's mapped name matches too, and is shown in quotes beside it.
  - Order: exact name, then names starting with the words, then a word starting with them, then the rest; within that, most files first. Up to 40.
  - Every result names one of its files (a real StashDB scene preferred), so picking it opens the profile through `from_key`, as Open in Stash does.
  - Both apps now show the same numbers because the server counts. Since the counts belong to the names in the list, a namesake can't borrow them.
- **Search StashDB for "…"** sits at the bottom of the list, and Enter runs it when the library has nothing. It runs 14.36's `find` and adds a "From StashDB" section below, minus names already listed. Those open by id and carry no counts.
- **No flicker.** The last answer stays on screen until the next one lands. "Searching your library…" only shows before the first answer, and "Nothing in your library matches that" only once one has come back empty.

**Worth knowing:** Native's count is the phone's "offline" flag as the server holds it, not a live look at the phone. Native had counted 21 local Amateur Allure files where the flag says 10. If the new numbers look low on the phone, that flag is the thing to look at next.

**Tested:** `php -l` passes and `node --check` passes. The `local` op was run on a small SQLite database: deleted files left out, override cast and studio winning, mapped-name match, a manual match counted but a real scene preferred for the key, offline counted. A jsdom run with a mocked API: library results with counts, then "From StashDB" without the duplicate, and a library pick opening `op: studio, from_key`.

### picker 14.22 / native 14.34 — test: Stash nav's find list puts your library first, with Picker and Native counts
<!-- 2026-09-19T15:00Z -->

**picker** — `staging - 14.22`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.34`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only, no IPA build)

Mac asked (on top of 14.21's mixed list) for studios and performers that are already in Picker to be favoured, and for each result to show how many videos it has in Picker and in Native.

- **Counts.** Worked out once per navigator, the first time the box searches, by going over `getAllVideos()` with the same `scrayFacetValues` the STU / PERF clouds count with.
  - A StashDB studio name goes through `scrayMapName` and is lower-cased, so a mapped studio ("Brazzers" → "BZ") still finds its files. Performers are just lower-cased.
  - **Picker** = every catalogue file carrying it. **Native** = those on the phone (`isLocalVideo` in Native, the `offline` flag via `scrayIsOffline` in Picker).
  - Shown in green under the name, e.g. "Picker 12 · Native 3", only when there's at least one.
- **Order.** Results with any files in the library come first, then 14.21's name-match rank, then StashDB's order.
- The list repaints when the counts land, since the first search can come back before the library has been counted.

**Tested:** `node --check` passes. A jsdom run with a mocked library ("br" → Brandi Love Picker 2 · Native 1, Brazzers via its mapped name Picker 2 · Native 0, then Bree Olson and Brazzers Exxtra with no counts). Not tried on the phone here.

### picker 14.21 / native 14.33 — test: Stash nav's find list mixes studios and performers, coloured by kind
<!-- 2026-09-19T14:45Z -->

**picker** — `staging - 14.21`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.33`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only, no IPA build)

Mac asked for the find box's results to be one mixed list rather than a Performers section then a Studios section, with the two kinds in different colours.

- **One list, best name match first.** The rank is: exact name, then names starting with what was typed, then a word in the name starting with it, then anything else StashDB matched. Ties keep StashDB's own order within each kind and alternate the two kinds, so neither swamps the other. Enter still takes the top row.
- **Colours.** Performers have a pink left edge and a pink "Performer" pill. Studios have a blue edge and a blue "Studio" pill. The section headings are gone. Disambiguation and "in <network>" still show in grey beside the name.

**Tested:** `node --check` passes. Not tried on the phone here.

### picker 14.20 / native 14.32 — test: Stash nav's own card stays clear of the keyboard
<!-- 2026-09-19T14:30Z -->

**picker** — `staging - 14.20`: `scray-stash-nav.js`, `VERSION` · **native** — `stg-native - 14.32`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only, no IPA build)

Mac's screenshot of 14.31: the Stash button's card sat centred, and the keyboard (which the box calls up straight away) covered the bottom of it, including the results and Done.

**Cause:** WKWebView doesn't shrink the page for the on-screen keyboard, so a centred modal stays centred behind the keys. The file's own Stash modal already handles this (`applyKeyboardInset` in `file-operations.js`), but the solo card, opened by the Stash button or by Open in Stash with nothing playing, never did.

**Fix (`openSolo`):** the card is pinned near the top (safe area + 12px) instead of centred. Its max-height follows the visible strip, taken from `visualViewport` (bottom of the visible area − the card's top − 8px, never more than the old 82vh, never less than 160px). This is refit on visualViewport resize and scroll, and on focus in and out (again after 350ms once the keyboard has settled). The body scrolls inside the card and the footer stays just above the keys. The listeners go when the card closes.

**Tested:** `node --check` passes. Not tried on the phone here.

### browse 14.36 / picker 14.19 / native 14.31 — test: Stash button opens Stash nav on its own, with one box that finds studios and performers
<!-- 2026-09-19T14:10Z -->

**browse** — `staging-browse - 14.36`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.19`: `scray-stash-nav.js`, `index.php`, `style.css`, `VERSION` · **native** — `stg-native - 14.31`: `assets/web/scray-stash-nav.js`, `assets/web/index.html`, `assets/web/VERSION` (web only, no IPA build)

Mac asked for Stash nav as a module in its own right: a **Stash** button beside Picker in the row under the console, and one search box at the top that finds studios and performers together. Opened from the button, the navigator starts on just that box. Otherwise the navigator is unchanged. He chose to have the button in both apps.

- **One box, both kinds.** "Find a studio or performer…" sits at the top of every navigator view, whether opened from a file's Stash modal, from Open in Stash or from the button. After 300ms of typing (2+ letters) it calls the new `stash_nav` op `find`, which runs StashDB's `searchPerformer` and `searchStudio` (8 each, richest selection first with fallbacks) and returns both lists.
  - The list shows performers (with their disambiguation) then studios (with their parent network). Tapping one opens its profile **by id**, so there's no name lookup. Enter takes the first result and Esc clears the box.
  - The typed words and results are kept outside the repaint, so they survive a load landing.
  - The list sits in the page flow rather than floating, so the navigator's scrolling card can't clip it.
- **Stash button.** Native: Folder · Refresh · Picker · **Stash**. Picker: OneDrive · Refresh · **Stash** · Remove all (Stash gets the same equal share as OneDrive and Refresh on mobile).
  - The click is picked up inside `scray-stash-nav.js` itself, so the file stays identical in both apps.
  - It calls `scrayStashNav.openHome()`, which opens the solo card that Open in Stash uses when nothing is playing (now `openSolo(start)`), starting on a new `home` view. That view is just the box, focused so the keyboard is up, plus a one-line hint. `home` loads nothing.
  - Back on the home view (labelled ‹ Done) closes the card. Back from a profile returns to the home view.

**Tested:** `php -l` passes and `node --check` passes. A jsdom run with a mocked API: the button opened a "Stash" card on the home view with the box focused, typing listed a performer and a studio, Enter opened the performer by id (`op: performer, id: p1`) with the box cleared, Back returned to home, and Done closed it. Not run against StashDB here.

### browse 14.35 / picker 14.17 / native 14.30 — test: full studio names in Stash, tag cloud's Open in Stash goes straight to the profile
<!-- 2026-09-19T13:10Z -->

**browse** — `staging-browse - 14.35`: `api.php`, `VERSION.txt` · **picker** — `staging - 14.17`: `randomiser.js`, `scray-stash-nav.js`, `file-operations.js`, `VERSION` · **native** — `stg-native - 14.30`: `assets/web/randomiser.js`, `assets/web/scray-stash-nav.js`, `assets/web/file-operations.js`, `assets/web/VERSION` (web only, no IPA build)

Mac realised mapped studio names are only there to keep the video lists compact. They stay in the lists and the tag filters, but the Stash modal and Stash nav should always show the full name. He also asked for the STU and PERF clouds' "Search in Stash" to go straight to that studio's or performer's profile rather than running a search, and to be renamed "Open in Stash".

- **Full name in the Stash modal.** The Studio row no longer goes through `scrayMapName`. Stash nav already shows StashDB's own names once a profile loads. The lists (`scrayStashNames`) and the cloud values are unchanged, so both still use mapped names.
- **Why it searched:** a cloud value is the mapped, lower-cased studio name (for example "bz"), and the catalogue stores names, not StashDB ids. `stash_nav` could only check the name against the playing file's scene (usually a different studio), then `findStudio(name)`, then `searchStudio`. A mapped name never matches, so it landed on a search result, sometimes the wrong studio.
- **Open in Stash:** the button now finds a catalogue file carrying the selected value (the same `scrayFacetValues` the counts use) and sends its key as `from_key`, through `openProfile` → the Stash modal / navigator start → `stash_nav`. The server reads that file's matched scene (`scrayStashNavFromScene`) and:
  - **studio:** takes the scene's studio id as is, with no name check. It's exactly where that value came from, mapped or not.
  - **performer:** checks the playing file's scene first (as before), then the `from_key` scene, matching name, "as" credit or alias.
  - Falls back to the old name lookup only if no file with a matched scene is found.
- The single-selection alert now says "Open needs…". The Stash modal's own studio and performer chips were already exact (they pass the scene), so they're unchanged.

**Tested:** `php -l` passes, and `node --check` passes on all three JS files in both picker and native. Not run against StashDB here.

### browse 14.34 / native 14.29 — test: in-app browser syncs favourites, history and logins
<!-- 2026-09-19T12:30Z -->

**browse** — `staging-browse - 14.34`: `api.php`, `browser.html` (new), `browse.html`, `VERSION.txt` · **native** — `stg-native - 14.29`: `modules/scray-native/ios/ScrayBrowserSync.swift` (new), `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayNativeView.swift`, `assets/web/scray-bridge.js`, `assets/web/VERSION` (**needs a new IPA build**)

Mac asked for the Native browser to keep him logged in, and for its favourites and history to be kept on the server so they're shared. He gets logged out after a reinstall, wants to see the same data on the desktop, chose encrypted cookie sync with a passphrase, and asked for 90 days of history. No passwords, since he uses a password manager.

**Why logins were lost:** the browser already uses WebKit's on-disk store (`WKWebsiteDataStore.default()`), so cookies survive closing it. A reinstall wipes the app's storage, and dev and production builds each have their own. The fix is a backup on the server that a new install restores from.

- **Logins (cookies), encrypted on the phone.** ⋯ → **Logins Backup…** asks for a passphrase once (8+ characters, kept in the Keychain). All live cookies are sealed with AES-GCM using a key from PBKDF2-SHA256 (200k rounds, random salt) and sent as a blob (`browser_vault_set`). The device key is in the IPA and treated as public, so plain cookies on the server would have been anyone's logins. The server stores the blob as `app_state 'browser_vault'` and can't read it.
  - Backed up automatically when the browser closes or the app goes to the background, at most every 10 minutes. There's also **Back Up Now**, **Restore From Server** and **Forget Passphrase on This Phone**.
  - Setting the passphrase restores the server's copy if there is one, which also checks the passphrase. If it's wrong, you can try another or replace the server copy. If there's no copy yet, this phone's becomes the first backup.
  - After a reinstall, if the Keychain still has the passphrase, logins are restored automatically once when the browser first opens. If not, set the same passphrase again and they come back.
  - Restore adds cookies and replaces ones with the same name, domain and path; it doesn't wipe the rest. The backup is last-write-wins, so the newest backup from any device is the one that's kept.
  - **Not covered:** sites that keep their login in localStorage rather than a cookie (MSAL does). Google and Microsoft may also challenge or end a session that turns up on a second device.
- **Favourites** now sync. The whole list is last-write-wins (`browser_favs_get/_set`, `app_state 'browser_favourites'`). It's pulled every time the browser opens and pushed on every change. An offline change stays marked unsent and is pushed on the next open. The first sync on a device merges the server's list with the phone's, so existing favourites aren't lost.
- **History.** Every page that finishes loading is queued on the phone and sent in batches (`browser_history_add`, new `browser_history` table). The same page within a minute counts as one visit. The server prunes visits older than 90 days on every insert.
  - ⋯ → **History** opens a searchable list of every device's visits, newest first. Swipe to delete a visit; **Clear** deletes all history. Offline, it falls back to this phone's last 1,000 visits.
- **Desktop:** new `browser.html` in browse, linked as 🧭 Browser from the DB console. It shows favourites, searchable history grouped by day (delete one visit or clear all), and when logins were last backed up.
- **How Swift reaches the server:** `openBrowser` now passes `api` and `key` from `SCRAY_SYNC`, and the browser keeps them for later openings.
- None of the new actions are in `SCRAY_PRIVILEGED`, because the phone only holds the device key. This means favourites and history (not logins) can be read by anyone who has the device key.

**Tested:** `php -l` passes. The seven new actions were run against an in-memory SQLite database: invalid URLs dropped, multi-word search with `%` in it, 90-day pruning, delete, and vault shape checks. `node --check` passes on the JS. **Swift not compiled** (no Xcode here), so the IPA build is the first compile.

### native 14.28 — test: upload folder search moved to the account list, searches every account
<!-- 2026-09-19T10:10Z -->

**native** — `stg-native - 14.28`: `assets/web/scray-upload.js`, `assets/web/VERSION` (web only, no IPA build)

After 14.27, Mac pointed out the search only covered the account he'd already picked. He wanted the box on the account list, searching every account at once.

- **Moved to the ACCOUNT step.** One box, "Find a folder in any OneDrive…", above Last used and the account list. While there's text in it, those two are replaced by matches from every account's `folders` (from browse 14.33's `upload_targets`, so no server change). Each result shows the full path with the account's short name on the right. Same matching as before: every word must match, own-name matches first, capped at 200.
- **Tapping a result** picks that account and opens that folder in the FOLDER step, ready for Upload here. The search clears, so Back shows the plain account list.
- **Removed from the FOLDER step.** That step is back to plain browsing, as it was before 14.27.
- Checked with a jsdom run: a search across two mocked accounts listed matches from both, and tapping one opened the right account and path.

### browse 14.33 / native 14.27 — test: folder search in the upload sheet
<!-- 2026-09-19T08:29Z -->

**browse** — `staging-browse - 14.33`: `api.php`, `VERSION.txt` · **native** — `stg-native - 14.27`: `assets/web/scray-upload.js`, `assets/web/VERSION` (web only, no IPA build)

Mac asked for a search box in the Upload to OneDrive sheet's folder step, like the one in data-explorer's Move dialog, so a deep folder is one search away instead of a tap per level.

- **Same approach as Move:** search runs client-side over every folder the catalogue knows in that account (parents included), plus the folder open now; every typed word must match, and folders whose own name matches sort above ones matched further up the path. Capped at 200 results.
- **Where the list comes from:** `upload_targets` already reads every catalogued path per account to build the stacks, so `scrayUploadStacks` now optionally collects each path prefix on the way and `upload_targets` returns it as `folders` per account. No new action, no extra query, and every path it returns is inside a stack so `upload_folders` / `upload_session` accept it.
- **Behaviour:** tapping a result opens that folder (clearing the search), then Upload here as before. The box reuses the files step's `.up-find` style, so no CSS.
- **Needs browse deployed first** - with the old `api.php` there's no `folders` list and the search only finds folders in the one currently open.
- Picker has no upload sheet, so this is browse + native only.

**Not tested:** `php -l` isn't available on this machine - lint `api.php` before deploying.

### native 14.26 — test: browser strip gets + new tab and ⋯ menu, ‹P always active
<!-- 2026-09-18T17:55Z -->

**native** — `stg-native - 14.26`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac liked the 14.25 pill (marked stable) and, with room to spare, asked for three changes to the in-app browser's bottom strip:

- **+ new tab** (`newTabButton`, SF Symbol `plus`) between ↻ and the tab count. Calls the existing `newTabTapped` - opens a tab on home and focuses the address bar, same as "New Tab" in the ⋯ menu (which stays there too).
- **⋯ more menu moved down** from the header (beside ⌂) to the end of the strip after the tray, at the strip's 15pt glyph size and 34pt box. Its action sheet still anchors to it. The collapse animation no longer hides it separately - the whole toolbar fades out anyway, and hiding it would have shifted the pill.
- **‹P always enabled and purple.** Still returns to the Picker page in this tab's history, or the Picker tab that opened this one, as before. With neither, it now acts as Picker home (`openOrFocus(homeURL)`, same as ⌂). `refreshPickerItem()` is now an empty hook so its callers didn't need touching.

Strip is now ✕ + eight 34pt buttons with 2pt gaps (~286pt for the pill). Fits standard phones; on a 375pt-wide phone it's close to the edge - drop `TOOLBAR_BUTTON_WIDTH` to 32 if it clips.

**Not tested:** no Swift compiler here, so the IPA build is the first compile.

### native 14.25 — stable: browser toolbar buttons grouped into one compact pill
<!-- 2026-09-18T17:40Z -->

**native** — `stg-native - 14.25`: `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayDownloads.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac's screenshot after 14.24: each control still sat in its own big glass circle with wide gaps, and ✕ and the tray were clipped off the edges.

**Cause:** on iOS 26 a toolbar draws a separate glass capsule for every bar item that a space separates, and 14.24's fixed gaps did exactly that - smaller glyphs didn't shrink the circles.

**Changes** (`ScrayBrowser.buildChrome`):
- ‹P, ‹, ›, ↻, tabs and tray are now plain `UIButton`s (`pickerButton`, `backButton`, `forwardButton`, `reloadButton`, `tabsButton`, `trayButton`) in one horizontal stack, wrapped as a single bar item - so they render as one pill.
- Each button is a fixed 34×34pt box with a 2pt gap (`TOOLBAR_BUTTON_WIDTH`, `TOOLBAR_BUTTON_HEIGHT`, `TOOLBAR_ITEM_GAP`); tray button 36 → 34 wide to match. `TOOLBAR_RELOAD_WIDTH` removed.
- ✕ stays a separate item at the left with a flexible space before the group.
- Tab count label shrinks to fit rather than truncating at two digits.
- `backItem`/`forwardItem`/`tabsItem`/`pickerItem`/`downloadsItem` renamed to the button equivalents in the enable/title/tint updates.

**Not tested:** no Swift compiler here, so the IPA build is the first compile.

### native 14.24 — test: browser toolbar buttons smaller and closer together so none are cut off
<!-- 2026-09-18T16:31Z -->

**native** — `stg-native - 14.24`: `modules/scray-native/ios/ScrayBrowser.swift`, `modules/scray-native/ios/ScrayDownloads.swift`, `assets/web/VERSION` (**needs a new IPA build**)

Mac's screenshot: the in-app browser's bottom row (✕ ‹P ‹ › ↻ tabs tray) was spread wide with big gaps, and the controls at each end were clipped.

**Cause:** every item was separated by a flexible space, which divides whatever room is left rather than keeping a set gap, and the glyphs and titles were at full size. Seven full-size controls plus six flexible gaps is wider than a phone, so the ends fell off the edge.

**Changes** (`ScrayBrowser.buildChrome`, with the numbers as named constants at the top - `TOOLBAR_SYMBOL_POINTS`, `TOOLBAR_TITLE_POINTS`, `TOOLBAR_ITEM_GAP`, `TOOLBAR_RELOAD_WIDTH`):
- **Glyphs** (✕, ‹, ›, ↻, tray) carry a 15pt symbol configuration instead of the system default. The reload image is re-set with the same configuration when it swaps to ✕ mid-load, so it doesn't jump back to full size.
- **Titles** ‹P and the tab count drop from 17pt to 14pt.
- **Gaps:** one flexible space stays between ✕ and ‹P, so ✕ keeps the left edge under the thumb. Everything after it is separated by a fixed 8pt gap, so the group travels together and can't be pushed off either end.
- **Reload button** 36 → 30pt wide; the **tray button** (`ScrayDownloads.ScrayTrayButton`) 44×40 → 36×34, now named constants there too, with the same 15pt symbol.

**Not tested:** there's no Swift compiler in this environment, so the IPA build is the first compile. Nothing outside the browser chrome is touched.

### picker 14.15 / native 14.23 — test: keyboard comes up when renaming a bookmark from the rail
<!-- 2026-09-18T15:54Z -->

**picker** — `staging - 14.15`: `player.js`, `file-operations.js`, `VERSION`
**native** — `stg-native - 14.23`: `assets/web/player.js`, `assets/web/file-operations.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: tapping the bookmark on the ✎ rail opened the BM modal with the name box open, but no keyboard — make sure the box is active with the onscreen keyboard.

- iOS only raises the keyboard for a focus made inside the tap itself; the modal draws its name box after the bookmarks sync, long after the tap, so its `focus()` was ignored.
- `renameInModal` now focuses a hidden stand-in box (`#scrayKbProxy`, 16px so no zoom, fixed so nothing scrolls) inside the tap — keyboard up — then opens the modal. When the modal draws the name box it takes focus from the stand-in (iOS keeps the keyboard up across the hand-over), removes it and puts the caret at the end of the name.
- The stand-in removes itself after 5 s regardless, so it's never left behind.

**Checked:** `node --check` on both files in both apps. Not tried on a phone.

### picker 14.14 / native 14.22 — test: rename a bookmark from the rail, typed text saves as a note, longer confirmation
<!-- 2026-09-18T15:39Z -->

**picker** — `staging - 14.14`: `player.js`, `file-operations.js`, `excel-sheets.js`, `VERSION`
**native** — `stg-native - 14.22`: `assets/web/player.js`, `assets/web/file-operations.js`, `assets/web/excel-sheets.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: (1) in the marker ✎ editor (Adjust / Delete), tapping the bookmark itself should edit its name in the BM modal; (2) Add bookmark shouldn't force a pick from the note list — with nothing picked, save the typed text as a raw name (then mapped / split into keywords as usual); (3) keep the bookmark confirmation up twice as long.

- **Rename from the rail:** in ✎ edit mode the bookmark's label is now a button (dotted underline). Tapping it leaves edit mode and opens the BM modal on the bookmarks page with that bookmark's name open for editing (with the usual note autocomplete). Save / Close as normal.
- `showBookmarksModal(video, autoAdd, openOpts)` — new `openOpts.editTime` (seconds): finds the bookmark at that millisecond, opens its name editor, goes to page 2 when there's a playhead, and skips the auto-focus on the add box.
- **Typed note saves:** Save and the timestamp button save the picked notes, or — with nothing picked — the text in the search box as a raw note (whitespace collapsed). The old "Tap a note to pick it, then Save" refusal is gone; the preview line now reads "Save saves: <text> — or tap notes to pick them".
- **Twice as long:** bookmark confirmation 1.3 s → 2.6 s (`showBookmarkConfirmation`, `closeBookmarkConfirmation`, the rotated fullscreen one), and the Undo toast after a save / rail edit 1.95 s → 3.9 s.

**Checked:** `node --check` on all three files in both apps.

### native 14.21 — test: saved logins offered on email-only sign-in boxes
<!-- 2026-09-18T15:29Z -->

**native** — `stg-native - 14.21`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)

Mac: in Native's browser, passwords show above the keyboard on normal fields but not on an email box (the @ keyboard) — e.g. an email-first sign-in page.

- iOS only offers saved logins (Passwords / 1Password) when a field says it's a username. Safari guesses for bare `type=email` boxes; a WKWebView doesn't.
- New `loginHintJS` user script (all frames, document end): marks sign-in boxes `autocomplete="username"` when they give no hint of their own (none, `email`, `on`, `off`) and look like a login field — `type=email`, or a text box whose name / id / placeholder / aria-label says email, user, login, account or identifier.
- Left alone: anything already saying username, password, one-time code etc., and any form with a `new-password` box (sign-up).
- Runs on load, on DOM changes (debounced 150 ms — sign-in forms are often drawn late) and on focus as a last catch.

**Checked:** `node --check` on the script; Swift not compiled (no toolchain here).

### native 14.20 — test: ‹P button in the in-app browser, back to Picker
<!-- 2026-09-18T15:20Z -->

**native** — `stg-native - 14.20`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)

Mac: the "‹ Picker" button from TinEye, but on the browser's bottom bar whenever Picker sends me to an external link — a purple ‹P between ✕ and ‹, only lit when I've landed on an external page from Picker.

- New toolbar item **‹P** (bold, purple #6c5ce7 when lit, grey and disabled otherwise), between ✕ and ‹.
- Lit only on an http(s) page that isn't on Picker's host and that Picker sent you to:
  - **same tab** (a plain link): Picker is in the tab's back history → ‹P jumps back to the latest Picker page in it, however many external pages you've clicked through since;
  - **new tab** (target=_blank, or Picker's Stash / TinEye `scraynative://newtab`): the tab's opener is a Picker tab → ‹P switches to that tab and leaves this one open.
- `target=_blank` link tabs now remember the tab that opened them (`opener`), which is what makes the new-tab case work for ordinary links.
- Refreshed with the rest of the chrome (URL, title, back-history and tab changes).

**Checked:** nothing compiled — no Swift toolchain here. Reviewed by hand: `pickerReturn()` checks history first, then opener; the opener only counts while its tab is still on Picker's host.

### picker 14.13 / native 14.19 — test: tag cloud Search in Stash works with nothing playing
<!-- 2026-09-18T15:16Z -->

**picker** — `staging - 14.13`: `randomiser.js`, `scray-stash-nav.js`, `VERSION`
**native** — `stg-native - 14.19`: `assets/web/randomiser.js`, `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: Search in Stash from the tag cloud said "Nothing is playing…" — it shouldn't need a file, it's just bringing up the profile.

- New `scrayStashNav.openProfile(kind, name)`. With something playing it goes through that file's Stash modal as before (cards scored against the file). With nothing playing it opens the navigator on its own in the same Stash card, straight onto the studio / performer page — just browsing, nothing to accept or score.
- In that standalone card the root Back button reads "‹ Done" (not "Back to lookup"), and it and Close both close the card.
- The tag cloud's Search in Stash calls it; the "nothing is playing" alert is gone.

**Checked:** `node --check` on both copies; `scray-stash-nav.js` identical in picker and native; jsdom — openProfile('performer', …) with no video sends `stash_nav` op performer, renders the profile, Close removes the card.

### picker 14.12 / native 14.18 — test: tag cloud Search in Stash, buttons moved under Clear / Close
<!-- 2026-09-18T15:11Z -->

**picker** — `staging - 14.12`: `randomiser.js`, `VERSION`
**native** — `stg-native - 14.18`: `assets/web/randomiser.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: the Filter in / Search in buttons show in Native's tag filters but not Picker's; add a Search in Stash button to both; move the buttons below Clear / Close.

- The cross-app buttons were already ported — they only appear where there is another app to hand to: Native's main view (→ Picker) and Picker opened inside Native's in-app browser (→ Native). Picker in a desktop browser has no other app, so it shows none. Unchanged.
- **Search in Stash** (studios and performers): with exactly one selected (green), closes the cloud and opens the Stash modal for the playing file straight onto that studio's / performer's page. Dimmed until exactly one is selected; alerts if nothing is playing. Shows everywhere, including a desktop browser.
- The purple button row now sits under the Clear / Close footer instead of under the narrow box.

**Checked:** `node --check` on both copies; the tag cloud block is identical in picker and native.

### browse 14.6 / picker 14.11 / native 14.17 — test: studios nested under their networks in Stash nav
<!-- 2026-09-18T14:58Z -->

**browse** — `staging-browse - 14.6`: `api.php`, `VERSION.txt` (**deploy first**)
**picker** — `staging - 14.11`: `scray-stash-nav.js`, `VERSION`
**native** — `stg-native - 14.17`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: show the networks in the dropdowns the way stashdb.org does, with the studios nested inside their parents.

- `stash_nav` (performer) now sends each studio's `parent_id` with the studio list.
- **Performer profile → Studio dropdown:** each ⌂ network is followed by its own studios, indented; studios with no network come after, on their own. Picking the network still means all of its studios; picking a studio under it means just that one.
- The nested list keeps its order when things are ticked (a studio stays under its network) — only a flat list moves picked ones to the top.
- **Search** keeps a network's heading visible when one of its studios matches, so a hit is never shown out of context.
- **A network's own profile → Studio dropdown:** "⌂ Network (itself)" first, its studios indented beneath.

**Checked:** `php -l`; `node --check`; jsdom — Karups ⌂ with Karups Older and Karups Hometown indented under it, LetsDoeIt ⌂ with its studio, Bikini Pleasure unnested at the end; searching "older" leaves "⌂ Karups" and "Karups Older".

### browse 14.5 / picker 14.10 / native 14.16 — test: parent studios as rows with levels, parents in Stash nav, Stash toggle stops scrolling
<!-- 2026-09-18T13:30Z -->

**browse** — `staging-browse - 14.5`: `api.php`, `manage-data.html`, `VERSION.txt` (**deploy first**)
**picker** — `staging - 14.10`: `randomiser.js`, `scray-stash-nav.js`, `scray-config.js`, `VERSION`
**native** — `stg-native - 14.16`: `assets/web/randomiser.js`, `assets/web/scray-stash-nav.js`, `assets/web/scray-config.js`, `assets/web/VERSION` (web only — no IPA build)

**1. Picker scrolled when the Stash toggle was tapped** (`randomiser.js`, Picker). Arming the toggle kicks off a refresh of the matched set and then filters again; that second pass didn't set `skipSearchScroll`, so it scrolled to the list. Native fixed exactly this in 13.187; now ported.

**2. manage-data STUDIOS sheet: parents as their own rows, with a Level column.**
- Every name filed as a studio's **Parent** (by hand or via Fill parents from StashDB) now also appears as a row of its own, **Level = PARENT**, with its own mapped name and region. Studios are **Level = STUDIO**. A name that is both is two rows. A parent's VIDEOS is the total of its studios; hover the level for how many studios it's the parent of. A parent no studio names any more shows as an orphan.
- Parent rows save as a new name-map kind, **`network`** (region only; their Parent cell is disabled). Keyed `net:<name>` in the sheet so the two rows of a name never collide.
- **LEVEL** is sortable, and a **Level** chip row (Studio / Parent) replaces the **Parent** chip row, which was a chip per parent and filled the screen.
- The suggested filename (Clean renames) prints a parent's **mapped** name when it has one. The apps' network pill does too (`scray-config.js` now loads the `network` names).

**3. Parents in Stash nav** (`scray-stash-nav.js`, both apps; `api.php` `stash_nav`).
- **Performer profile → Studio dropdown** now lists the **parent networks** of her studios first (⌂, with scene counts). Picking one means every studio under it — sent as `network_ids`, expanded by `api.php` into the network plus its child studios, and added to any studios picked.
- **A parent studio's own profile** now lists the scenes of **every studio under it** (plus its own), not just those filed directly under it — the fact reads "Scenes in network". A second dropdown, **Studio: All studios in this network**, narrows to one or several of them (additive), alongside the Performer dropdown. Cards show each scene's own studio as a link.
- Studio profiles already show their parent (Network fact and "Part of" link, 14.2).

**Checked:** `php -l`; `node --check` on manage-data's script and all changed app JS; jsdom run of the navigator — a network's view shows both dropdowns, the sub-studio list is "(itself)" + its children, picking one sends `sub_studio_ids`; a performer's dropdown leads with ⌂ networks, picking a network and a studio sends `network_ids` + `studio_ids` and both stay ticked across the reload. manage-data's new rows and the StashDB calls haven't been run against live data.

### native 14.15 / picker 14.9 — test: TinEye view shows the frame and match thumbnails, ‹ Picker, faster
<!-- 2026-09-18T13:05Z -->

**native** — `stg-native - 14.15`: `modules/scray-native/ios/ScrayTinEye.swift`, `ScrayBrowser.swift`, `assets/web/player.js`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker** — `staging - 14.9`: `player.js`, `VERSION`

Mac: show the searched screenshot at the top and the matching images beside the results; a "back to Picker" button when Picker asked; and why is it slower than TinEye itself?

- **Your frame at the top** of the results view. player.js appends `#scray-frame=<frame url>` to the TinEye address — TinEye's redirect from `/search?url=` to `/search/<id>` drops the query but keeps the fragment — and the overlay keeps it in sessionStorage for the tab. If the frame has expired on api.php (an hour) or the page refuses it, the block simply isn't shown.
- **Thumbnails.** Each result shows TinEye's thumbnail of the matching image on the left (the nearest image in that result's block); tap it for the full image (the block's "View image" link), new tab.
- **‹ Picker** in the header when Picker in the in-app browser asked (`&scray-from=picker` in the fragment). It hops `scraynative://back`: ScrayBrowser switches to the tab that opened TinEye; if that's gone (browser restarted), the tab already on Picker, else Picker in a new tab. The TinEye tab stays open behind.
- **Speed.** The waiting is mostly ours, before TinEye starts: (1) grabbing the frame — when the video is cross-origin (OneDrive streams; the canvas refuses it) a hidden copy of the video is loaded and seeked, which can take seconds; (2) uploading it to api.php; (3) TinEye fetching it back from api.php. Changes: the frame is now 1280 wide at JPEG 0.82 (was 1920 / 0.9) — about a third of the bytes up and back; and the overlay no longer reads the whole page's text for every result on every scan (dates are read from the result's own block), and rescans at most every 0.5s. The "opened" message now shows **frame Xs · upload Ys**, so a slow one can be pinned on the right step.

**Checked:** `node --check` on both `player.js` and the overlay script; jsdom run of the overlay on a mocked results page with the fragment — ‹ Picker shown, frame src taken from the fragment, both results with the right thumbnail, full-image link and date. Swift not compiled.

### native 14.14 — test: pinned favourites stay links, with a blue pin
<!-- 2026-09-18T12:45Z -->

**native** — `stg-native - 14.14`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker / browse** — no change.

Mac: a favourite pinned to Tabs should stay a link to the favourite — not become a pinned tab that changes as I browse in it. A blue pin to tell them apart.

- **Pinning a favourite is just a flag now** (`pinned` in `scray.browser.favourites`). No tab is made, moved or pinned.
- **Tabs panel:** pinned favourites get their own section at the top, above the tabs, each with a **blue pin**. Tap → opens the favourite's own address (the tab already on exactly that page, else a new tab), however far that tab has since wandered. Swipe or long-press → **Unpin** (takes it off Tabs; the favourite stays). They can't be ticked in Select and don't count as tabs.
- **Favourites panel:** a pinned favourite shows a blue pin too; Pin to Tabs / Unpin from Tabs and Delete as before. Deleting one no longer touches any tab.
- **Orange pins are unchanged** — pinned tabs (14.4), live tabs that can change as you browse.
- Tabs are section 1 now, so a tab's row is still its index; Select / All / Close work on that section only.
- Also carries 14.13 (tick icon for Select, smaller Tabs | Favourites text).
- Favourites pinned under 14.8–14.13 were turned into orange pinned tabs at the time; they stay as they are — re-pin the favourite for the blue link, and unpin or close the old tab if it's no longer wanted.

**Checked:** read through — **not compiled here**.

### native 14.13 — test: tick icon for Select, smaller Tabs / Favourites switch
<!-- 2026-09-18T12:43Z -->

**native** — `stg-native - 14.13`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker / browse** — no change.

Mac: the tab sheet's header was cutting off "Favourites".
- **Select** is now a tick in a circle (SF Symbol `checkmark.circle`, tinted `.label` — white on the dark bar), with "Select" kept as its accessibility label.
- The **Tabs | Favourites** switch uses 12pt text (medium, semibold when selected) and sizes each side to its words (`apportionsSegmentWidthsByContent`), so "Favourites (n)" fits.

**Checked:** read through — **not compiled here**.

### browse 14.4 / picker 14.8 / native 14.12 — test: studio parents from StashDB, network filter
<!-- 2026-09-18T11:26Z -->

**browse** — `staging-browse - 14.4`: `api.php`, `manage-data.html`, `VERSION.txt`
**picker** — `staging - 14.8`: `randomiser.js`, `VERSION`
**native** — `stg-native - 14.12`: `assets/web/randomiser.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: some studios are "part of" a bigger one on StashDB — can the API pull that in? Chosen: fill the studio **Parent** attribute from it, and a **network filter** in the apps.

**1. Fill parents from StashDB** (`manage-data.html`, STUDIOS sheet; `api.php` `studio_parents_lookup`).
- New button **Fill parents from StashDB** (studios sheet only). It sends every studio whose Parent is blank, 25 at a time, to `studio_parents_lookup`, which asks StashDB `findStudio(name)` for each (one aliased GraphQL request per chunk) and returns its parent's name.
- Answers land in the sheet as **ordinary unsaved edits** — review, then **Save**. A Parent you've filed is never sent, so never overwritten; one typed while it runs is left alone too.
- A parent that is itself in the dictionary comes back under its **mapped** name, so it reads like the rest of the sheet.
- The status line reports filled / no parent on StashDB / not found. Console only (device tier refused), and nothing is written server-side.

**2. Network filter** (`randomiser.js`, both apps).
- The STU cloud already had a **Parent** chip row, which only narrowed the cloud. Picking a Parent chip is now a **real filter**: every file from any studio under that network (`scrayStudioParentFilter`, `scrayStudioParentOf`). It still narrows the cloud to those studios as before.
- Part of the studio class — additive with picked studios and everything else, and counted by intersect like any other term.
- Shows as a studio-coloured pill with a ⌂ in front ("⌂ big network"); tap to remove. Clear all clears it, and it counts towards the filter total.
- Works off the Parent attribute, so hand-filed parents count the same as StashDB-filled ones. The apps pick up saved dictionary changes within 10 minutes or on next launch.

**Checked:** `php -l` on `api.php`; `node --check` on manage-data's script and both `randomiser.js`. The StashDB call and the filter itself haven't been run against live data from here.

### browse 14.3 / picker 14.7 / native 14.11 — stable: multi-pick profile filters in Stash nav
<!-- 2026-09-18T11:11Z -->

**browse** — `staging-browse - 14.3`: `api.php`, `VERSION.txt` (**deploy first**)
**picker** — `staging - 14.7`: `scray-stash-nav.js`, `VERSION`
**native** — `stg-native - 14.11`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: let the profile dropdowns pick several — studios additive, performers intersect.

- **Performer profile → Studio dropdown:** tick several; scenes from **any** of them ("Pick several to see scenes from any of them"). Sent as `studio_ids[]`; `api.php` asks StashDB with `studios: INCLUDES [ids]`.
- **Studio profile → Performer dropdown:** tick several; only scenes with **all** of them together ("Pick several to see scenes they're all in together"). Sent as `performer_ids[]`; `INCLUDES_ALL` when there's more than one. The picked performers are highlighted on each card.
- The list **stays open** between ticks; picked entries sit at the top with a ✓, and a tap unticks. **All …** or the ✕ clears the lot and closes it. The button reads e.g. "Studios: X-Art, Other" / "Performers: Tracy + Candice" (first two, then +N).
- `api.php` still reads the single `studio_id` / `performer_id` for older app builds. Caps: 50 studios, 20 performers.

**Checked:** `node --check`; `php -l`; jsdom — ticking two performers on a studio sends `performer_ids: [p1, p2]` and keeps the list open with both ticked first; unticking one sends `[p2]`; ✕ clears; ticking two studios on a performer sends `studio_ids: [st1, st2]`.

### browse 14.2 / picker 14.6 / native 14.10 — test: studio view in Stash nav
<!-- 2026-09-18T11:03Z -->

**browse** — `staging-browse - 14.2`: `api.php`, `VERSION.txt` (**deploy first** — the apps' studio view needs it)
**picker** — `staging - 14.6`: `scray-stash-nav.js`, `file-operations.js`, `VERSION`
**native** — `stg-native - 14.10`: `assets/web/scray-stash-nav.js`, `assets/web/file-operations.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: the performer profile browser in Stash nav, but for studios — opened from a studio chip's menu and from the studio name on any scene card, with a performer filter in place of the studio one.

**1. `stash_nav` op `studio`** (`api.php`). Body `{ op: 'studio', id? | name (+ scene_id?), performer_id?, page? }`.
- Name → id: the scene it came from (its studio, if the name matches), then `findStudio(name)`, then `searchStudio`.
- Profile: name, aliases, website links, network (parent), sub-studios, logo, stashdb.org link — as a fallback list of selections, like the performer profile.
- Scenes: `queryScenes` with the studio, newest first, 25 a page, scored against the file and with In library links like every other list. `performer_id` narrows it to one performer.
- Performers for the filter: `queryPerformers({ studio_id })` (first page, up to 100) plus its count for the profile; `null` if StashDB won't answer, and the app falls back to the casts it has loaded.
- `php -l` clean.

**2. Studio view** (`scray-stash-nav.js`, identical in both apps).
- Profile: logo (not blurred — it's a wordmark), name + Google, aliases, website links, facts (Network, Sub-studios, Scenes on StashDB, Performers), **Part of** / **Sub-studios** as links to their own views, **Filter by this studio** (or Remove from filter), stashdb.org.
- Scenes newest first with the usual cards, Best match / Newest, Load more.
- **Performer filter**: the profile's studio dropdown, reused — on a studio view it reads "Performer: All performers", searches performers, and re-asks StashDB for that performer's scenes at the studio.
- **Studio names on cards are links** now (search results, performer profiles, studio views) — except on that studio's own view.

**3. Getting there.** A studio chip's menu (picker 14.3 / native 14.6) gains **Search in Stash nav**, which opens the Stash modal onto the studio (`showStashModal(video, { studio })`, using the matched scene to pin down the right studio).

**Checked:** `node --check` on all four JS files; `php -l` on `api.php`; jsdom run of the navigator with a mocked `stash_nav` — a studio start sends `op: studio` with the name and scene id; heading, Part of / Sub-studios links, facts and "Performer: All performers" render; the dropdown lists performers and picking one re-asks with `performer_id`; a website link opens externally; tapping a performer opens their profile, whose card's studio name then opens that studio.

**Worth watching:** a network (e.g. a parent studio) lists only scenes filed directly under it, not its sub-studios' — the sub-studio links are the way in. And `queryPerformers`' studio filter is the one part of StashDB's schema I couldn't confirm from here; if the dropdown only ever shows performers from loaded scenes, that's the fallback kicking in.

### native 14.9 / picker 14.5 — test: Scray's own TinEye results view, download counts
<!-- 2026-09-18T10:52Z -->

**native** — `stg-native - 14.9`: new `modules/scray-native/ios/ScrayTinEye.swift`, `ScrayBrowser.swift`, `ScrayNativeView.swift`, `ScrayDownloadCenter.swift`, `assets/web/file-operations.js`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker** — `staging - 14.5`: `file-operations.js`, `VERSION`

**1. TinEye results, Scray's way** (`ScrayTinEye.swift`, injected into tineye.com pages in the in-app browser only).
- TinEye's own page is hard to read on the phone, so a script reads the results it has drawn and lays a page of our own over it: per match, **site · date**, the **URL** (still a link — opens in a new tab), the URL's path **split into words** the same way as the rename modal's word selector (tap to pick, separators greyed), the picked words shown underneath, and **Search** / **Copy**.
- **Search** → `scraynative://stashsearch?q=…`: the browser hands the words to the Stash modal of whichever app opened the TinEye tab — Picker's tab if Picker asked (tabs opened by `scraynative://newtab` now remember their opener), otherwise Native's main view (browser dismissed first, like ⤴). The modal opens for the **video that's playing**, straight onto a **navigator search** for the words (`showStashModal(video, { search })`), where a scene can be accepted onto the file as usual.
- **Copy** puts the picked words on the clipboard (toast to confirm).
- **TinEye page** in the header hides the overlay; a **Scray view** pill brings it back. "Waiting for TinEye's results…" until they appear; after 15s with nothing matched it says so and points at the TinEye page.
- **How results are found:** any link off tineye.com whose visible text is a piece of its own address with a "/" in it (the "videos/541147/mmf-vienna-black/" line); image links skipped; deduped by address. It re-reads as TinEye loads more. Reading the page rather than TinEye's JSON, because that isn't a public API — if TinEye changes its layout enough, the overlay finds nothing and the TinEye page is one tap away.
- Picker in an ordinary desktop browser opens TinEye in a normal tab, where nothing can be injected, so it gets TinEye's page as before.

**2. Download counts** (`ScrayDownloadCenter.swift`, `ScrayBrowser.swift`). The list's title count and the numbered rows have been there since 13.200; added now:
- a **summary line** over the list — "12 downloads · 9 done · 2 active · 1 failed";
- the **tray icon's badge** in the corner counts **everything in the list**, not only finished downloads, so it matches the title.

**Checked:** `node --check` on the overlay script and both `file-operations.js`; jsdom run of the overlay against a mocked TinEye results page — two results picked up (image, tineye.com and social links ignored), site / date / URL right, "videos/541147/mmf-vienna-black" splits into videos / 541147 / mmf / vienna / black with the separators, picking vienna + black gives "vienna black" and enables the buttons, a truncated "…" link still matches. **Swift not compiled** — no toolchain here.

**Worth watching:** whether TinEye's real page matches the link rule above — the first real search will tell.

### native 14.8 — test: Favourites in the browser
<!-- 2026-09-18T10:36Z -->

**native** — `stg-native - 14.8`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker / browse** — no change.

Mac: bookmarks for the in-app browser, called Favourites with a bookmark icon. Added from the ⋯ menu; their own panel beside Tabs, reached by swiping; a favourite can be pinned, which puts it at the top of the Tabs panel.

- **⋯ → Add to Favourites** (bookmark icon) on any web page; **Remove from Favourites** when the page already is one. Saved with the page's title and address in `scray.browser.favourites` (UserDefaults), in the order added.
- **Favourites panel.** The tab sheet now has a **Tabs | Favourites** switch at the top (with counts). Swipe in from the **right edge** to get to Favourites, from the **left edge** to go back — edge swipes, because an ordinary swipe left on a row already opens its buttons. Rows show a bookmark icon; tap one to open it (switching to its tab if it already has one). Empty state explains how to add one.
- **Pinning a favourite pins a tab.** Swipe left (or long-press) → **Pin**: the tab already on that page is pinned, or a new one is opened in the background and pinned, so it sits at the top of Tabs under 14.4's rules (safe from Select > All, reopens at the favourite's page after a restart). **Unpin** leaves the tab open as an ordinary tab. A favourite shows the orange pin whenever a pinned tab is on its address — one source of truth, so the two panels can't disagree.
- **Delete** a favourite (swipe or long-press) also removes its pin; the tab stays open.
- The sheet's code was restructured around the two panels (`ScrayTabListViewController` gains a mode); the Tabs panel behaves as in 14.4.

**Checked:** read through by hand — **no Swift toolchain here, not compiled**.

**Worth watching:** the edge swipes. If they're awkward in the sheet, a full swipe anywhere is possible but would mean moving the row buttons to the other side.

### picker 14.4 / native 14.7 — test: 🔍 hand-off only while the search pill is active
<!-- 2026-09-18T10:13Z -->

**picker** — `staging - 14.4`: `randomiser.js`, `style.css`, `VERSION`
**native** — `stg-native - 14.7`: `assets/web/randomiser.js`, `assets/web/style.css`, `assets/web/VERSION` (web only — no IPA build)

Follow-up to picker 14.2 / native 14.5. Tapping 🔍 sent the term to the other app whenever the pill was "open" — focused **or holding a term** — so a pill resting in the corner with a search in it also jumped apps. Now it only does that while the pill is **active** (being typed in, `is-focused`). At rest, with or without a term, 🔍 just opens the pill as before. The N / P superscript follows the same rule: shown only while active.

**Checked:** `node --check` on both; jsdom — a resting pill with "kate dalia" in it: 🔍 focuses it and sends nothing; a second tap, now active, sends it once.

### picker 14.3 / native 14.6 — test: Add to search in the performer and studio modal
<!-- 2026-09-18T10:07Z -->

**picker** — `staging - 14.3`: `scray-stash-nav.js`, `ui.js`, `VERSION`
**native** — `stg-native - 14.6`: `assets/web/scray-stash-nav.js`, `assets/web/ui.js`, `assets/web/VERSION` (web only — no IPA build)

Mac: add "Add to search" to the performer modal, and the same for studios.

- **Performer modal** (`performerChoice` in `scray-stash-nav.js`, byte-identical in both apps): now **Filter as a tag** / **+ Add to search** / **Search in Stash nav** / Cancel. Add to search uses `scrayAddSearchTerm` — appended to what's in the box, quoted when the name has a space, and a no-op if it's already there — so it matches the name anywhere in a file's text rather than only in the performer field.
- **Studios get the modal too.** There wasn't one: a studio chip filtered straight away. It now opens the same modal (`ui.js` passes `kind`) with **Filter as a tag** (or Remove from filter) / **+ Add to search** / Cancel. No Stash nav — `showStashModal` can only open on a performer.

**Checked:** `node --check` on both files in both apps; `scray-stash-nav.js` still identical between the two.

**Worth watching:** a studio tap is now two taps to filter instead of one. If that's more friction than it's worth, the studio half is one line in `ui.js` to take back out.

### picker 14.2 / native 14.5 — test: > and M> in Picker's MPB, 🔍 sends the search to the other app
<!-- 2026-09-18T09:57Z -->

**picker** — `staging - 14.2`: `style.css`, `randomiser.js`, `VERSION`
**native** — `stg-native - 14.5`: `assets/web/randomiser.js`, `assets/web/style.css`, `assets/web/VERSION` (web only — no IPA build)

**1. > and M> were missing from Picker's MPB** (`style.css`, Picker only). Confirmed: native 13.187 removed the two MPB-only hides (`body:not(.manual-rotate-landscape):not(.portrait-fullscreen) .plyr-play-next` and `... .plyr-basket-quick`) on Mac's request, and that CSS was never ported. Picker's `player.js` already attaches both buttons identically, so removing the same two rules is the whole fix; > still sits just before M>.

**2. 🔍 on an open search pill searches the other app** (`randomiser.js`, `style.css`, both apps). While the pill is open (focused, or holding a term), tapping the magnifier sends the term to the other app with the existing cross-app hand-off (`scrayCrossAppOpen({ search })`, the same as the rename modal's N🔍/P🔍): Picker → Native, Native → Picker, where it replaces the search box. A small superscript on 🔍 says where it goes — **N** in Picker, **P** in Native.
- Decided on pointerdown, before the tap blurs the input and the pill goes back to rest.
- No term, or the pill at rest: 🔍 behaves as before (opens the pill). The superscript is hidden at rest — the stub has no room.
- Picker in an ordinary browser has no way into the app, so there's no superscript and 🔍 is unchanged — same rule as the list rows' N button.

**Checked:** `node --check` on both; jsdom run of the pill: superscript is P in Native / N in Picker / nothing with no target; a tap on 🔍 at rest sends nothing; with a term typed it sends `{ search: "ecg carlee" }` once; with no target nothing is sent.

### native 14.4 — test: pinned tabs in the browser
<!-- 2026-09-18T09:29Z -->

**native** — `stg-native - 14.4`: `modules/scray-native/ios/ScrayBrowser.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker / browse** — no change.

Mac: let me pin tabs in the in-app browser's tab list. Pinned tabs go to the top and act as bookmarks; Select > All leaves them alone, and the only way to get rid of one is to unpin it and then close it.

- **Pin / Unpin** from the tab list: swipe a row left (**Close** + **Pin** on a normal tab, **Unpin** only on a pinned one), or long-press it for the same as a menu. Pinned rows show an orange pin.
- **Order.** Pinning moves the tab to the end of the pinned block at the top; unpinning drops it to the top of the ordinary tabs just below. The tab you're on stays the tab you're on.
- **Can't be closed while pinned.** No Close on the swipe or menu; in **Select** mode pinned rows get no tick box and can't be ticked, **All** ticks only the unpinned tabs (and the button reads None once they're all ticked); `closeTab` / `closeTabs` refuse pinned tabs outright, which also covers a page calling `window.close()` on itself. Closing every unpinned tab leaves the pinned ones open rather than dropping to a fresh home tab.
- **Bookmark behaviour.** A pinned tab remembers the page it was pinned on (`pinnedURL`) and that's what's saved, so after the browser restarts it reopens there even if you'd browsed away from it. You can still browse in it meanwhile.
- **Saving.** Pins are stored as a parallel `scray.browser.tabPins` list beside the existing `scray.browser.tabs`, so a tab list saved by an older build restores as all unpinned.

**Checked:** read through by hand — **no Swift toolchain here, not compiled**.

### native 14.3 — test: ask about a name clash before downloading
<!-- 2026-09-18T09:18Z -->

**native** — `stg-native - 14.3`: `modules/scray-native/ios/ScrayBrowser.swift`, `ScrayFileClash.swift`, `ScrayDownloadFolder.swift`, `assets/web/VERSION` (**Swift — needs an IPA build**)
**picker / browse** — no change.

Mac: the Replace / Keep both prompt (native 13.199) only appeared once the whole file had downloaded — wasted if the file was already there. It now asks **before** anything is fetched.

- **Checked up front, on every route.** `checkClash(filename:incomingSize:)` looks the name up in the download folder (new `ScrayDownloadFolder.existingFileSize(named:)`, read inside the folder's security scope so the size is right) at the point the transfer would start:
  - a server download (the D button → `decideDestinationUsing`), before a destination is handed back;
  - a page blob (`offer` phase), before the first chunk is copied;
  - a basket checkout's `enqueueDownload`, before `startDownload`. The bridge call now answers after the prompt, so the checkout just waits on it.
- **One prompt, not two.** For downloads you start by hand, a clash shows the clash card **instead of** the "Download …?" confirm (`confirmOrClash`) — Replace / Keep both / Cancel already is the confirmation. No clash → the usual confirm.
- **The answer is carried to the end.** Replace/Keep both is stored against the temp file (`presetOverwrite`), and `deliver()` uses it without asking again. Only if the name wasn't there at the start but has appeared while downloading does `deliver()` still ask, as before.
- **Several at once.** A checkout runs three files together, so clash prompts queue and show one after another; ticking "Do this for the rest of this run" answers the queued ones without showing them.
- **Cancel** on a checkout file makes a cancelled download record, which the checkout reads as skipped (no retry) — nothing is fetched. The card shows "New: size unknown" when the server hasn't said how big the file is.

**Checked:** read through the diff by hand — **no Swift toolchain here, so it hasn't been compiled**. If the IPA build fails, the build log line is what's needed.

**Worth watching:** the D button's name comes from the server (`suggestedFilename`); if OneDrive ever names it differently from what's in the folder, no clash is found up front — `deliver()`'s old after-download check still catches it.

### native 14.2 — test: black launch screen in release app
<!-- 2026-09-18T08:56Z -->

**native** — `stg-native - 14.2`: `app.config.js`, `src/components/animated-icon.tsx`, new `assets/images/splash-blank.png`, `assets/web/VERSION` (**native config — needs a release IPA build**)

BBW iPlayer opened on the Expo template's blue splash (`#208AEF` with the Expo logo), in two stages: iOS's launch screen from `expo-splash-screen` in app.json, then the JS `AnimatedSplashOverlay` fading out with the same blue and logo.

- **Launch screen (release only).** `app.config.js` swaps the `expo-splash-screen` plugin entry for `RELEASE_SPLASH`: `#000000` in light and dark mode, with a transparent 16×16 `splash-blank.png` as the image (the plugin wants one). The root view `backgroundColor` is black too, so there's no flash before the web view paints. The dev app keeps the blue, which also tells the two apart at launch.
- **Fade overlay (both apps).** `animated-icon.tsx`'s overlay is now black with no logo. In the dev app that means blue launch screen, then a brief black fade.

**Checked:** resolved the config for both variants with node — production gets the black splash entry once, in the same plugin position, plus `backgroundColor: #000000`; development is unchanged.

**Worth watching:** iOS caches launch screens hard. If the first run after installing the new IPA still shows blue, delete the app and reinstall it (or restart the phone).

### browse 14.1 / picker 14.1 / native 14.1 — stable: new version
<!-- 2026-09-18T08:53Z -->

**browse** — `staging-browse - 14.1`: `VERSION.txt`
**picker** — `staging - 14.1`: `VERSION`
**native** — `stg-native - 14.1`: `assets/web/VERSION`

All three apps moved to 14.1 together — a version marker only, no code changes. Picker 14.1 is picker 13.205 and native 14.1 is native 13.203 (bulk mode, per-column tap settings, # and studio taps default to nothing), all stable; browse is unchanged from 14.0.

### picker 13.205 / native 13.203 — stable: # and studio taps default to nothing
<!-- 2026-09-18T08:48Z -->

**picker** — `staging - 13.205`: `render.js`, `VERSION`
**native** — `stg-native - 13.203`: `assets/web/render.js`, `assets/web/VERSION` (web only — no IPA build)

`SCRAY_TAP_DEFAULTS` now has **# → Nothing** and **Studio → Nothing** (were Open / close the row). Perf / File still play, Score / Size still open. Only the defaults moved: a device that has already saved Settings > Tap a column keeps what it saved — "Reset taps to defaults" picks up the new ones.

### picker 13.204 / native 13.202 — stable: per-column tap actions in Settings
<!-- 2026-09-18T08:40Z -->

**picker** — `staging - 13.204`: `render.js`, `scray-bulk-select.js`, `VERSION`
**native** — `stg-native - 13.202`: `assets/web/render.js`, `assets/web/scray-bulk-select.js`, `assets/web/VERSION` (web only — no IPA build)

**1. Settings > Tap a column.** One dropdown each for **#, Studio, Perf, File, Score, Size**, plus "Reset taps to defaults". Defaults are the existing behaviour (# / Studio / Score / Size open the row; Perf / File play, or stop if it's already playing), marked "(default)" in each list. Choices: Open / close the row, Play (stop if playing), Bulk select this line, Nothing, then every swipe button (Basket, Score, Stash, Rename, Bookmarks, Download, Move, Stats, Copy filename, Open in OneDrive, Refresh data, Refresh folder, F tally, Delete). Stored per device in `localStorage.scrayTapActions`, like the swipes. Applies to the lists with a size column (main, random); history and basket keep their own rule.

**2. The whole column is tappable, text or not.** The column is now worked out from the tap's x position against the cells' boxes (`scrayTapColumnAt`) — a grid cell is always its column's full width, even empty — instead of from which text was hit. The 6px gap between columns goes to the nearer one. So an empty studio or score behaves like a full one.

**3. Plumbing.** `scrayRunTapAction(li, key, e)` runs the chosen action: swipe-button choices go through the same button spec as the open row and swipes (`ensureListRowDetail`), so they do exactly what that button does; if the button isn't offered on that row it falls back to open/close. "Bulk select this line" uses a new `scrayBulkSelection.selectRow(li)`, which turns Bulk on and selects that line. While Bulk is on, taps still only select — the column settings don't apply.

**Checked:** `node --check` on both; jsdom run of the tap code with laid-out cells — each column and a gap tap resolve correctly, defaults give open/open/play/play/open/open, a saved Studio → Basket / Size → Nothing is honoured, and a bad saved value falls back to the default.

### picker 13.203 / native 13.201 — stable: bulk mode button, bar B/Ref/bin, bin in menus
<!-- 2026-09-18T08:32Z -->

**picker** — `staging - 13.203`: `scray-bulk-select.js`, `index.php`, `style.css`, `context-menu.js`, `VERSION`
**native** — `stg-native - 13.201`: `assets/web/scray-bulk-select.js`, `assets/web/index.html`, `assets/web/style.css`, `assets/web/context-menu.js`, `assets/web/VERSION` (web only — no IPA build)

**1. Bulk select is now a mode.** Tapping the number or studio no longer selects anything. A yellow **Bulk** button (`#bulkModeBtn`, a touch narrower than the others at `flex: 0.75`) sits left of Clear in the sort row. It has no `data-list-sort`, so the sort wiring ignores it.
- On: the floating bar shows (even with nothing picked yet), and a tap **anywhere** on a line selects/deselects it. While on, a line does nothing else — no open, no play, no swipe tray, no long-press menu (all swallowed on the capture phase).
- Drag: on a phone, **hold still for ~0.2s then drag** to select a run; moving straight away still scrolls the list. Dragging near the top/bottom edge auto-scrolls. A mouse drags straight away.
- Off (Bulk again, or ✕ on the bar) deselects everything. The sort row's **Clear** also deselects, but leaves bulk mode on.

**2. Bar:** count · **Select all** · **B** · **Ref** · 🗑 (bin icon) · ✕. Select all takes every file in the current list (`paginationState.allVideos`, all pages, not just what's drawn) and turns into **Select none** once everything is picked. B / Ref / bin are greyed out with nothing selected.

**3. Delete shows as a bin in the context menus.** `context-menu.js` gets `scrayButtonFace(label)`, used for both the visible compact buttons and the overflow menu items. The label itself stays `"X"`, because the S/B placement code and the swipe settings find the delete button by it.

**Checked:** `node --check`; jsdom run — row click opens with mode off; mode on shows the bar; a tap selects and the row doesn't open; Select all takes all 4 (including one not drawn) and flips to Select none; Clear empties but keeps the mode; Bulk off empties and hides the bar.

**Worth watching:** the hold-before-drag on iOS — if 0.2s feels sluggish or scroll still wins, `HOLD_MS` / `SLOP_PX` at the top of `scray-bulk-select.js` are the knobs.

### picker 13.202 / native 13.200 — test: bulk select fixes, numbered download list
<!-- 2026-09-17T22:20Z -->

**picker** — `staging - 13.202`: `scray-bulk-select.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.200`: `assets/web/scray-bulk-select.js`, `assets/web/style.css`, `assets/web/VERSION`, plus `modules/scray-native/ios/ScrayDownloadCenter.swift` (**Swift — the download list half needs an IPA build**)

Mac's first pass over 13.201 / 13.199, plus one addition.

**1. Random panel dropped.** `SCRAY_BULK_LISTS` is `['taggedVideosContainer']` — the main list only. The CSS selectors lost their `#playlist` half with it.

**2. The bar was appearing at the top of the screen, under the Dynamic Island.** The cause: `placeBar` set `bottom` from `getBoundingClientRect().top` of `#cornerButtons`, which is **0** whenever that stack is hidden or hasn't been laid out — and `innerHeight - 0` is a bottom offset of nearly the whole window, which puts the bar at the top.
- It now measures `offsetHeight` (a height, not a position) and adds it to the corner stack's own bottom offset: `calc(env(safe-area-inset-bottom, 0px) + 10px + <height + 8>px)`, which is the same formula `#cornerButtons` uses plus the gap. A hidden stack falls back to 90px rather than to zero.
- `#bulkActionBar` also has a sane `bottom` in CSS now, so it is never unplaced even before the first measurement.

**3. The number was a narrow target**, so the studio cell selects too: `SCRAY_BULK_HANDLES = '.lc-num, .lc-studio'`, with `touch-action: none` on both. Everything else — drag, the click swallow, the yellow line — is unchanged and now just has two handles.

**4. Download list: counts and numbers** (`ScrayDownloadCenter.swift`).
- The title reads **"Downloads (12)"**, or **"Downloads (12 · 3 active)"** while transfers are in flight, and plain "Downloads" when the list is empty. It's set in `refresh()`, which already runs on every change, so the count follows the list without a second code path.
- Each row's name is prefixed with its position — `1. name.mp4` — newest first, the order the list already reads in. `configure(with:number:)` takes it from `indexPath.row + 1`; the parameter is optional, so nothing else calling it had to change.

**Checked:** `node --check`, and the jsdom run again with a studio cell on each row: a tap on the number selects, a tap on the studio of the same row deselects, a drag takes three, a re-render keeps them, Basket and Delete get all of them.

**Worth watching:** the studio cell is wide, and it's also the cell a tap used to open the row with. If opening a row by its studio is muscle memory, that's the part to shout about.

### picker 13.201 / native 13.199 — test: bulk select, download clash prompt, red Clear
<!-- 2026-09-17T21:55Z -->

**picker** — `staging - 13.201`: `scray-bulk-select.js` (new), `style.css`, `index.php`, `VERSION`
**native** — `stg-native - 13.199`: `assets/web/scray-bulk-select.js` (new), `assets/web/style.css`, `assets/web/index.html`, `assets/web/VERSION`, plus `modules/scray-native/ios/ScrayFileClash.swift` (new), `ScrayDownloadFolder.swift`, `ScrayBrowser.swift`. **The download half is Swift — it needs an IPA build. Bulk select and the red Clear are JS/CSS only.**

Three requests from Mac.

**1. Bulk select on the list** (`scray-bulk-select.js`, identical in both apps).
- Tap a row's number to select it — the line goes yellow — or press on a number and drag down to take a run of them. Dragging repeats whatever the first tap did, so a drag over selected rows clears them.
- A bar appears just above the corner buttons: the count, **Basket**, **Refresh Data**, **Delete**, and ✕ to clear. Each applies to everything selected.
- **Main list and the random panel** (`#taggedVideosContainer`, `#playlist`), as asked. History and basket already use the number as their own tick (`cfg.select` in `scrayBuildListRow`), so they're left out and the two systems never meet.
- **Not in `render.js`.** Rows are rebuilt constantly — pagination, a variant swap, a re-filter — so selection is kept by video id in the module and a `MutationObserver` re-paints rows as they arrive. `render.js` didn't have to change at all.
- **Gestures:** pointer events, not click. `elementFromPoint` on move, because a touch pointer is captured by the element it started on and no other row would hear from it. `touch-action: none` on `.lc-num` in CSS is load-bearing — without it the list scrolls instead of selecting. The tap is swallowed in the capture phase so the row doesn't also open.
- **Actions** reuse what's already there: `addToBasket` (which ignores anything already in the basket, so the count comes from the basket's own length), `refreshVideoFromDb` + `refreshAfterDbPull` per file with the count showing `done/total`, and `showBulkDeleteModal`, which brings its own confirmation and removes the rows. Each ends with the usual done pop-up.
- A row without a `_scrayVideo` — a folder group line — can't be selected.

**2. Download clash.** **First, the check: it never replaced.** `ScrayDownloadFolder.save` runs every download through `uniquified()`, so a second copy landed as `name 2.mp4` — quietly, and the library scan then shows both.
- `existingFile(named:)` is new; `save(fileURL:overwrite:)` takes a flag and removes the existing file first when it's set (falling back to the uniquified name if the remove fails, rather than losing the download).
- `ScrayFileClash.swift` is the prompt: filename, both sizes, **Replace / Keep both / Cancel**, and a tick — *Do this for the rest of this run* — which is **off by default**, so by default every clash asks. Not a `UIAlertController`: an alert's actions can be pressed but not toggled, so it's a small card of its own.
- The remembered answer lives on the browser as `clashChoiceForRun` and is cleared once nothing is downloading, so the next batch asks again. **Cancel never remembers** — that would silently drop the rest of the queue. Cancel discards the temp file and marks the row failed with why.
- All downloads go through `ScrayBrowser`'s `deliver`, including a basket checkout's, so this covers them.

**3. Clear button.** `.sort-btn.sort-btn-clear` is red (`#f44336`, `#c62828` on hover) in both apps. It undoes the sorts rather than being one of them.

**Checked:** `node --check` on the new module. A jsdom run: tap selects and paints the bar, tapping again deselects and hides it, a drag takes three rows, a re-render re-paints a selected row, Basket adds all three and clears the selection, Delete hands the right files to `showBulkDeleteModal`. Swift not compiled here — no toolchain.

**Worth watching:**
- Whether a vertical drag down the numbers ever trips the row-swipe gesture in `render.js`. It locks on sideways travel, so it shouldn't, but that's the interaction to try first.
- The action bar sits above `#cornerButtons` by measuring it; if the corner stack grows a row mid-selection the bar re-measures on resize only.
- Whether "Keep both" plus a later scan leaves you with `name 2.mp4` rows you then have to tidy — the old behaviour, now at least chosen.

### browse 13.75 / native 13.198 — test: shared Picker URL, set from browse.html
<!-- 2026-09-17T20:50Z -->

**browse** — `staging-browse - 13.75`: `api.php`, `browse.html`, `VERSION.txt`
**native** — `stg-native - 13.198`: `assets/web/scray-config.js`, `assets/web/settings.js`, `assets/web/VERSION` (JS only)
**picker** — no change. Picker's `scray-config.js` has never carried the Picker URL block; it's Native-only, so the two copies stay as far apart as they already were.

Mac: the Picker URL's built-in default means a rebuild to change. Make it global the way live/test is — a box beside the DB dropdown in browse.html — with a URL typed into Native's Settings still winning on that device.

**Three layers, most specific first** (`scrayPickerUrl` in `scray-config.js`):
1. this device's override, from Settings (`scray_picker_url`)
2. the shared default from browse.html, cached in `scray_picker_url_shared`
3. `SCRAY_SYNC.PICKER_URL`, the constant in the app

**Server** (`api.php`). `picker_url.txt` sits beside `db_mode.txt` in `scray-data`, one line, outside the webroot — the same shape as the DB mode, for the same reason.
- `picker_url` reads it. Any key may: every client needs it at start-up, and it's a URL the apps already ship.
- `picker_url_set` writes it. **The device key is refused** (`$tier === 'device'`) — it ships inside the IPA and is treated as public, and this points every app at a host. **`picker_url_set` should also go in `SCRAY_PRIVILEGED` in `scray_auth.php`** (not in this repo), which is the real denylist; the check in `api.php` is the belt to its braces.
- A blank URL deletes the file, meaning "every app back to its built-in default". Anything else must parse as a full http(s) URL with a host, under 500 characters.

**browse.html.** A `PICKER URL` box next to the DB dropdown, styled as the same chip: cyan when a shared URL is set, dim when blank. It's a *view* of the server value, like the dropdown — nothing in localStorage. Enter or blur saves, Escape reverts, and saving asks first. Not writable means disabled with a note to do it over SSH.

**Native.** `scrayRefreshPickerUrlDefault()` asks the server and caches the answer 5s after `DOMContentLoaded` — nothing on screen waits for it, and the value only matters the next time a Picker button is pressed. **Failure is quiet on purpose:** offline, or an older `api.php` with no `picker_url` action, keeps the cached value rather than falling back to the built-in URL. The Settings field's placeholder is now the default actually in force, so a blank field shows what it will follow.

**Checked:** `php -l api.php`, `node --check` on the changed JS and on browse.html's inline script. jsdom run of the layering: nothing set → built-in; shared only → shared; override set → override with the default still reading shared; refresh caches the server's value; server cleared → built-in; server unreachable → cached value kept.

**Worth watching:** a device that has never been online since this landed shows the built-in URL until its first successful `picker_url` call. And changing the shared URL doesn't disturb an app whose Settings field has something in it — which is the intent, but is also the first thing to check when one phone won't follow.

### picker 13.200 / native 13.197 — test: Clear Database and Excel db out of the footer
<!-- 2026-09-17T20:25Z -->

**picker** — `staging - 13.200`: `index.php`, `VERSION`
**native** — `stg-native - 13.197`: `assets/web/index.html`, `assets/web/VERSION` (HTML only)

Mac: take Clear Database and Excel db off the footer line in both apps.

- Both links are deleted outright, not parked. `ui.js` binds Clear Database behind an `if (clearCacheBtn)`, so it simply doesn't bind now; the Excel db link was markup only, a plain `excel.cloud.microsoft` URL with no code behind it.
- Footers now read: picker — version, db mode, Checkout, Settings, Change Log. Native — version, db mode, sync status, Settings, Change Log, DB (13.196).
- **Clear Database was the only way to wipe this device's IndexedDB from the UI.** Nothing else offers it, so if it's wanted back it should go in the Settings modal rather than the footer. Noted here so the next person looking for it knows where it went.

### picker 13.198 / native 13.196 — test: button rows tidied
<!-- 2026-09-17T19:45Z -->

**picker** — `staging - 13.198`: `index.php`, `auth.js`, `VERSION`
**native** — `stg-native - 13.196`: `assets/web/index.html`, `assets/web/style.css`, `assets/web/VERSION` (JS/HTML only, no IPA needed)

Mac's tidy-up of the button rows in both apps. No styling was changed anywhere — everything keeps the look it had, including Export CSV, which is styled from `#secondaryButtonsRow`'s rules in its new home.

**Native.**
- **Top row is Folder / Refresh / Picker.** DB and Browser are parked with `display:none` rather than deleted, so the handlers in `index.html`'s inline script still have something to bind to.
  - **DB** moved to the footer line at the bottom of the page, beside Settings and Change Log, as `#dbConsoleLink`. Both it and the parked button share one `openDbConsole` handler. It was the only way into `browse.html` from the app, so it needed somewhere to go.
  - **Browser** was already covered by the browser's own always-on-top 🌐 button (13.108).
- **Second row is Orientation / Stash / BM / Uncat on one line.** The `.secondary-row-break` forced-wrap element from 13.62 is gone, along with its CSS rule. `flex-wrap` stays on, because `scray-rename.js` adds a "✎ N names" pill after Uncat when there are renames to review, and that one should wrap rather than squeeze the four.
- **Export CSV** moved to `#bottomCsvRow` at the foot of the page, where "Show only duplicates" was. It's added to every `#secondaryButtonsRow` rule in `style.css` — sizing, colour, portrait/desktop/landscape visibility — so it is the same button in a different place. It still proxies to the hidden `#exportCsvBtn`.
- **"Show only duplicates"** hidden, not deleted: `randomiser.js` reads `#filterDuplicatesOnly` on every filter pass, and unchecked is exactly "no duplicate filter".

**Picker.**
- **Top row is OneDrive / Refresh / Remove all**; Orientation moved down to the filter row, which is now Orientation / Offline / Stash / BM. Four cycling labels in one row is tight — that's what the old comment warned about — so this is the row to watch on a narrow phone.
- **Remove all** (`removeAllAccounts` in `auth.js`) replaces tapping ×, twice, on every pill:
  - One `confirm()` listing the accounts — a real "are you sure", not the done pop-up.
  - Then it empties `accountsData`, saves, deletes every video row whose `accountName` is one of them in a single IndexedDB transaction (deletes queued synchronously — an `await` inside lets the transaction auto-commit and the rest throw), removes the pills, repopulates the tag dropdowns and re-filters the list.
  - Ends on a `showSyncConfirmation` giving the counts.
  - **Remembered folders are kept** — they live in their own `scray_last_folders` key, not in `scray_accounts` — so Add OneDrive and Fetch all can put everything back.
  - The button disables itself and reads "Removing…" while it works, and failures alert rather than leave it stuck.

**Checked:** `node --check auth.js`. Markup and CSS read through; nothing else references `.secondary-row-break`, and `wholesale-mode.js` still finds `.top-buttons-row-filters` for its own insert.

**Note:** the `.secondary-row-break` CSS rule only came out of **native's** `style.css`. Picker's copy still has it, harmless — picker has no `#secondaryButtonsRow`.

**Worth watching:** whether the picker filter row's four labels stay readable as they cycle (Offline: All / Offline: Yes, Stash: …), and whether Remove all leaves any stale pill behind when an account was mid-fetch.

### native 13.195 — test: tapping a finished download plays it
<!-- 2026-09-17T17:45Z -->

**native** — `stg-native - 13.195`: `modules/scray-native/ios/ScrayDownloadCenter.swift`, `ScrayBrowser.swift`, `ScrayNativeView.swift`, `BookmarkStore.swift`, `assets/web/scray-bridge.js`, `assets/web/local-library.js`, `assets/web/VERSION`. **Swift, so it needs an IPA build.**

Mac: tapping a completed download in the browser's Downloads list opened the share sheet. He wanted it to play. When he was asked which player, he chose Scray's own, with iOS's player as the fallback.

**What a tap does now** (`ScrayDownloadsViewController.didSelectRowAt`):
1. **A video (mp4/mkv/mov/m4v/avi) inside the linked video folder → Scray's player.**
   - The list asks `libraryRelativePath(of:)` for the file's path inside `BookmarkStore.shared.rootURL` (new accessor). That's what `listVideoFiles` would list, so it's a local row's `oneDriveId`.
   - Paths are compared after `standardizedFileURL.resolvingSymlinksInPath()`.
   - Two bookmarks to the same folder don't always resolve to the same path, so there's a fallback: if the file's parent folder has the video folder's name, its path there is just the filename. Downloads always land at the top of the download folder, and it's the same name test Wholesale's pre-flight uses.
   - `onPlayInScray` → `ScrayBrowser.playDownloaded` → `presentingViewController.dismiss`. That closes the browser and Downloads on top of it together, and the browser's own `viewDidDisappear` still starts its library rescan. Then `ScrayNativeView.playDownloadedFile` → `window.scrayPlayDownloaded(relPath)`.
2. **Otherwise, mp4/mov/m4v → iOS's player** (`AVPlayerViewController`, full screen, over the list). The file's security scope is held while it plays. It's released when the list reappears or is dismissed.
3. **Anything else** (mkv/avi outside the library, non-video files) → the share sheet as before.

**`scrayPlayDownloaded`** (`scray-bridge.js`, beside `scrayPlayByKey`):
- Looks for the local row with `driveId === "local"` and `oneDriveId === relPath`.
- **Not there yet** (the browser's rescan is debounced 1.2s and reads metadata for every file, which is slow on a big folder): it builds that one file's row with `scrayLocalVideoRow` and saves it with `saveVideos(..., "local", "local")`. The rescan then finds it already there.
- If native can't read metadata for the path, which happens when the name fallback guessed wrong, nothing is saved and an alert explains why.
- Plays through `inlineVideoPlayer.play`, in the main list's context when the file is in there, as `scrayPlayByKey` does.

**`local-library.js`** (CRLF kept): the per-file row building inside `scanLocalLibrary` moved into `scrayLocalVideoRow(relPath)` → `{ meta, row }`. The scan's rows are unchanged.

**Checked:**
- `node --check` on both JS files.
- A vm test of `scrayPlayDownloaded` covering three cases:
  - A row already present → plays in main context, index 1, nothing saved.
  - A new file → one row saved with the right id/path/URL/dimensions, then played.
  - Metadata unreadable → alert, nothing saved or played.
- **Swift not compiled here** (no toolchain). Read through: no `deinit` added, because a main-actor call there would warn or error depending on Swift mode.

**Worth watching:**
- Whether the rescan on the way out and the single-row save collide. They write the same id with the same values, so they shouldn't.
- On a device where the download folder isn't the video folder, whether the path comparison catches a sub-folder layout.

### picker 13.193 / native 13.194 — test: Stats modal rewired
<!-- 2026-09-17T16:40Z -->

**picker** — `staging - 13.193`: `render.js`, `excel-sheets.js`, `VERSION`
**native** — `stg-native - 13.194`: `assets/web/render.js`, `assets/web/excel-sheets.js`, `assets/web/VERSION` (JS only)

Mac: Stats did nothing in Native, showed "No tracking data" for most lines in Picker, and was slow.

**Causes.**
- **Native:** the modal lived in `excel-sheets.js`, which Native's `index.html` doesn't load (Native loads `local-scores-cache.js` in its place). `window.showVideoStatsModal` was never defined, and every Stats button checks for it and quietly does nothing.
- **Picker:** the modal called `getVideoFromExcel(video.oneDriveId)`, which calls the server's `get`. `get` has addressed rows by `video_key` for a long time; the oneDriveId matched nothing, so every tracking field fell back to "No tracking data".
- **Slow:** Picker waited for that server call before showing anything.

**Rewire** (`render.js`, identical in both apps; the old function and its export are removed from both `excel-sheets.js`).
- The modal opens straight away with "Loading…". It paints from this device's row in IndexedDB, read by `oneDriveId`: Picker's `videos` store, or Native's `videoSource` + `videoMeta` merged. Whichever stores exist are read, so the same code serves both.
- It then asks `get` for the catalogue row by `video_key` ("Checking the catalogue…" underneath) and repaints with it. It skips this for a file with `inCatalogue === false` (a phone-only file). If the server fails or has no row, the note says the numbers are this device's only.
- **Merging:**
  - Views and Time watched take the larger of device and catalogue.
  - First seen takes the earlier, Last played the later.
  - Score: the device's own wins, since the outbox may not have pushed yet, then the list row's, then the catalogue's. It's read through `scrayListScore`, so Picker's `userScore` and Native's `user_score` both work.
- **Same stats as before.** Native gains Time watched, which only Picker had. Empty values now read "0", "None yet", "Not scored", "Never" or "Unknown" instead of "No tracking data". Filename, path and notes are HTML-escaped.
- **Checked:** a jsdom + fake-indexeddb smoke test of the module covering a Picker row merged with a catalogue row, a Native phone-only file, and a failed server call.

### picker 13.192 / native 13.193 — test: pills bar Clear all keeps only the default folder excludes, no scroll after hold-to-clear search
<!-- 2026-09-17T16:05Z -->

**picker** — `staging - 13.192`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.193`: `assets/web/randomiser.js`, `assets/web/VERSION` (JS only)

Two requests from Mac.

**1. Pills bar "✕ Clear all" outside wholesale should clear the non-default folder excludes the way wholesale's Clear all does.**
- **Before:** `scrayClearAllFilters` set `#excludeTagSelect` to the default list outright (`val([...scrayDefaultExcludeTags])`).
- **Now:** wholesale's rule (picker 13.173). Of what's excluded right now, a tag stays only if it's on the default list, compared case-insensitively. When `scrayDefaultExcludeTags` was never recorded, it's read with `fetchDefaultExcludeTags()` first and applied when that lands. If the list can't be read, the excludes are left alone rather than all cleared. The select is only changed when something is actually removed.
- **Behaviour differences from before:**
  - A default you removed this session stays removed (as in wholesale), rather than coming back on Clear all.
  - A default whose stored case differed from its tag option is no longer dropped. select2 silently discards a `val()` with no exact option.
  - With the list not loaded, the defaults are no longer wiped.
- **Not reproduced:** from the code, the old version should already have removed non-default excludes. If Mac still sees folder excludes survive Clear all, the next step is to find out exactly which ones stay, and whether they're on the default list.
- Includes, the other classes, search and toggles are cleared exactly as before; wholesale's own Clear all is unchanged.

**2. Auto-scroll after clearing the search by holding the corner 🔍** (`randomiser.js` `clearSearchPillFilter`, both apps).
- **Cause:** the hold calls `clearSearchPillFilter`, which re-ran the filter without `skipSearchScroll`. That pass ended in `scrayScrollToResults` and moved the page to the results.
- **Fix:** `clearSearchPillFilter` now sets `skipSearchScroll` plus a 1.5s `scraySuppressScrollUntil` before its filter pass, covering a second pass too. Every way of clearing the search through it (the hold, the pill's bin, Clear all with an event) no longer scrolls. The page still scrolls on phones when you *type* a search, as before.

### native 13.192 / picker 13.191 — test: FLS left-third halves swapped, filter and search in the other app from the tag clouds and rename
<!-- 2026-09-17T15:40Z -->

**native** — `stg-native - 13.192`: `assets/web/player.js`, `assets/web/randomiser.js`, `assets/web/file-operations.js`, `assets/web/scray-bridge.js`, `assets/web/VERSION` (JS only, no IPA build)
**picker** — `staging - 13.191`: `player.js`, `randomiser.js`, `file-operations.js`, `VERSION`

Three requests from Mac.

**1. FLS left third: halves swapped** (`player.js` `handleDoubleTap`, landscape branch).
- Double tap in the top half now switches to MPFS, and the bottom half jumps to the next marker. The guide line is unchanged; only its comment moved.

**2. Filter / search in the other app from the tag clouds** (`randomiser.js` `showTagCloudModal`).
- A row just under the "Narrow this list…" box:
  - **Filter in Picker / Native** on every cloud (AT, STU, PERF, STAG, NOTE).
  - **Search in Picker / Native** on STU and PERF only.
- **Filter** sends this class's selection: the includes (green), the excludes (red), and for NOTE the picked keywords with their any/all switch. The global Tag intersect switch goes too. The receiving app **replaces that one class** with it and leaves its other classes alone. With nothing selected it says so rather than sending an empty filter.
- **Search** needs exactly one green selection; the button dims otherwise and explains on tap. The receiving app puts the name in its search box (quoted, via `scrayAddSearchTerm`), replacing what was there.
- Either way the receiving app shows a "✅ … from Picker/Native" pop-up.

**3. Search in the other app from the rename modal** (`file-operations.js` `showRenameModal`).
- A "P🔍" (Native) / "N🔍" (Picker) button right after 🔍. It takes the same selected-word range 🔍 does and replaces the other app's search box with it. The rename modal stays open for when you come back.

**How the hand-off travels** (a new cross-app block in `randomiser.js`, shared).
- `scrayCrossAppTarget()`:
  - Native's main web view (the full bridge with `openBrowser`) → "Picker".
  - Picker inside Native's in-app browser (`SCRAY_IN_APP_BROWSER`) → "Native".
  - Anything else (Picker in a desktop browser) → null, and no buttons are drawn. There's no way into the app from there, the same rule as the list rows' "N" button.
- Payload: base64url of JSON, either `{ filter: {...} }` or `{ search, quote }`.
- **Native → Picker:** `openBrowser(scrayPickerUrl() + ?xapp=<payload>)`. Picker waits for the lock screen, `refreshFiltersFromCommonSet` and a non-empty `getAllVideos()`, applies it, and removes `xapp` from the address. It gives up quietly after 2 minutes.
- **Picker → Native:** `scraynative://play?key=scraycmd:<payload>`. `ScrayBrowser.swift` already treats every `scraynative://` link except `newtab` as "dismiss the browser, then pass `key` to `scrayPlayByKey`". `scray-bridge.js` checks for the `scraycmd:` prefix *before* lower-casing (the payload is case-sensitive base64) and hands it to `scrayCrossAppReceive`. That's why no Swift change or IPA build is needed.
- **Watch for:** Swift hands the command to whichever page the main web view is on. On the bookmarks page a filter still applies, but a search has no box to go into.

### native 13.191 / picker 13.190 — test: studio search clears the keyboard, In library on the modal's own file
<!-- 2026-09-17T15:10Z -->

**native** — `stg-native - 13.191`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (JS only)
**picker** — `staging - 13.190`: `scray-stash-nav.js`, `VERSION`

Two small requests from Mac. `scray-stash-nav.js` stays byte-identical in both.

**1. Studio search hidden under the keyboard.**
- Focusing the studio filter's search box now scrolls the modal body so the box sits at its top, with the studio list underneath in whatever space the keyboard leaves. It runs on focus and again 350ms later, because iOS can shift things while the keyboard animates.
- The view gets `padding-bottom: 60vh` first, so there's always room to scroll that far on a short profile. The padding isn't removed on blur, because a layout shift between focusout and click could move the studio option out from under the tap. The next repaint (picking a studio, closing the list) drops it.
- Skipped where `scrayNoAutoScroll()` says desktop (Picker in a desktop browser). There's no keyboard there.

**2. No In library link on the file the modal was opened for.**
- That was deliberate in 13.189: `libOthers` dropped the modal's own file as "already on screen". But a performer profile opened from a list row's name is for that row's file, so its own scene was the one card missing the link. The filter is gone; every matched file counts.
- Tapping it on the modal's own file works like any other: Native opens it in Picker, and Picker previews it (carrying on in place if it's already the file playing).

### native 13.190 / picker 13.189 — test: In library opens in Picker, stash nav ported to Picker, desktop auto-scroll check by browser type
<!-- 2026-09-17T14:45Z -->

**native** — `stg-native - 13.190`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (JS only)
**picker** — `staging - 13.189`: `scray-stash-nav.js`, `file-operations.js`, `scray-config.js`, `index.php`, `VERSION`

Mac's feedback on browse 13.74 / native 13.189 / picker 13.188. Everything else in those passed; browse 13.74 is marked stable.

**1. In library said "That file isn't in this device's library"** (`scray-stash-nav.js`).
- **Cause:** native 13.189 looked the file up in `getAllVideos()`, which in Native is the phone's own files. Mac wanted it to open in Picker.
- **Native:** in the main web view (the full bridge, `ScrayBridge.openBrowser`), In library opens `scrayPickerUrl()` with `?play=<video_key>` in the in-app browser. The Stash modal stays as it was underneath.
- **Picker:** the same button previews the file right there with the navigator's ▶ preview, so Back to Stash returns to the list. This covers Picker in a desktop browser and inside Native's in-app browser, whose smaller bridge has no `openBrowser`. A key missing from the local library gets a "may need a sync" alert.
- **`?play=` in Picker:** a block at the end of `scray-stash-nav.js`, which skips itself in Native's main web view. It polls once a second until the lock overlay is hidden, `inlineVideoPlayer` exists and `getAllVideos()` holds the key. Then it plays the file in the main list's context where it can, labelled "From Stash", and removes `play` from the address with `history.replaceState`. It gives up with an alert after 2 minutes.

**2. Stash nav and Stash modal ported to Picker.**
- `scray-stash-nav.js` is byte-identical to Native's again. Picker's copy had stopped at native 13.186, so this also brings the performer-profile studio filter (native 13.187/13.188, needs browse 13.72, already live) and 13.189's In library button and Back to Stash placement.
- `file-operations.js` `showStashModal` gets the 13.189 changes: generic "Stash / Loading…" with only Close until the first load, and the modal closing with "✅ Stash matched" once the rename is offered. Picker's existing differences (the `scraynative://newtab` hop, `scrayNoteStashMatch`) are untouched.

**3. Desktop still auto-scrolled while typing** (`scray-config.js`, `index.php`, Picker only).
- **Likely cause:** 13.188's `scrayNoAutoScroll()` asked `(hover: hover) and (pointer: fine)`. A Windows touchscreen machine can report itself as a touch pointer, which reads as "not desktop", so every guarded scroll still ran. Every path from typing into the filter goes through the guarded `scrayScrollToResults`, so a false answer from the check is the only way it could still scroll. Not confirmed on Mac's machine.
- **Fix:** desktop is now decided by the browser. Anything but iPhone/iPad/iPod/Android/Mobile, iPadOS (Macintosh agent with touch points) or Native's in-app browser counts as desktop. The `scray_desktop_autoscroll = "1"` override still turns the scrolls back on.
- Also guarded: the unlock screen's scroll to the console in `index.php`.
- If it still scrolls, `scrayNoAutoScroll()` in the desktop console should answer `true`. If it does, there is a scroll path not yet found.

### browse 13.74 / native 13.189 — test: stash nav In library link, generic Stash loading, Back to Stash above the video, Stash modal closes after a match
<!-- 2026-09-17T14:22Z -->

**browse** — `staging-browse - 13.74`: `api.php`, `VERSION.txt`
**native** — `stg-native - 13.189`: `assets/web/scray-stash-nav.js`, `assets/web/file-operations.js`, `assets/web/VERSION` (JS only)

**Stable:** browse 13.74 (the `library` field works). Native 13.189 passed except In library, which native 13.190 reworks.

Four requests from Mac. Native first; not yet ported to Picker, whose `scray-stash-nav.js` is also still behind native 13.187/13.188.

**1. In library link on scene cards** (`api.php` `stash_nav`, `scray-stash-nav.js`).
- `stash_nav` now adds `library: [{video_key, filename, path}]` to every scene card, in search and performer results. It comes from `stash_matches` joined to non-deleted `videos` on `stash_id`, so it's the stash connection, not a fresh fingerprint check. A failed lookup only logs and leaves `library` empty.
- The card shows a green "▶ In library" button (with a count when there's more than one copy) after Google. It is left off when the only match is the file the modal is for.
- Tapping it finds the file in `getAllVideos()` by key and plays it with the navigator's existing ▶ preview, so Back to Stash returns to the list. A file the server knows but this device doesn't have gets an alert instead.

**2. Generic loading before any Stash modal** (`file-operations.js` `showStashModal`).
- The modal opens as "Stash" / "Loading…" with only Close. Add timestamps and Re-check are hidden during every `load()` and shown when it finishes, success or failure. The heading becomes "Stash lookup" after the first load.
- Opening straight onto a performer profile goes load → navigator in the same tick, so the lookup buttons never paint.
- Re-check still shows the detailed "fingerprint, then StashDB, then timestamp.trade" text; the first load says just "Loading…".

**3. Back to Stash sits above the video** (`scray-stash-nav.js` preview).
- When the file was already playing, the preview doesn't float the player; it showed a pill fixed at the top of the screen. The pill now tracks the player's `.plyr` (or `video`) rect every frame while it's up: centred, 6px above the video, kept on screen, and over the top of the video when there's no room above. The top clamp includes `env(safe-area-inset-top)`.
- In fullscreen the inline position is cleared and the stylesheet's top placement stands. The loop stops in `endPreview()`.

**4. Stash modal closes after a match** (`file-operations.js` `offerRename`).
- On unmatched → matched (Accept, pasted URL, or details saved by hand), the Stash modal now closes, the rename modal opens on its own, and a "✅ Stash matched" pop-up goes up over it. When `stash_submit`'s note says StashDB refused the fingerprint, it reads "⚠️ Stash matched - stored locally" in amber instead.
- Nothing is lost by closing: `stash_submit` already copies the scene's timestamps into the bookmarks.

### native 13.188 — test: studio filter search in the performer profile actually hides non-matching studios
<!-- 2026-09-17T12:29Z -->

**native** — `stg-native - 13.188`: `assets/web/scray-stash-nav.js`, `assets/web/VERSION` (JS only)

Mac confirmed the rest of browse 13.72 / native 13.187 works, so browse 13.72 is now marked stable. The one failure: typing in the studio dropdown's search box didn't narrow the list.

**Cause:** `paintStudioList` hides non-matching options with the `hidden` attribute, but the options are styled `display: flex`. An author `display` rule outranks the browser's built-in `[hidden] { display: none }`, so every option stayed visible. The jsdom test missed it because jsdom doesn't apply the stylesheet.

**Fix:** added `#stashModal .ssn .ssn-studio-opt[hidden], #stashModal .ssn-studio-none[hidden] { display: none; }` to the navigator's CSS.

**Tested:** `node --check`. The cascade reasoning was checked by hand; not re-run on a device.

### browse 13.72 / native 13.187 — test: stash toggle doesn't scroll, studio filter on performer profiles, list names wrap in full, uploads panel clears the bottom buttons, > and M> in MPB
<!-- 2026-09-17T12:20Z -->

**browse** — `staging-browse - 13.72`: `api.php`, `VERSION.txt`
**native** — `stg-native - 13.187`: `assets/web/randomiser.js`, `assets/web/scray-stash-nav.js`, `assets/web/style.css`, `assets/web/VERSION` (JS/CSS only)

Five quick requests from Mac.

**1. Stash toggle scrolled to the list** (`randomiser.js`).
- **Cause:** arming Matched/Unmatched runs the filter twice. It runs once straight away with `skipSearchScroll` set, and again after `scrayLoadStashState()` refreshes the matched set. The second pass didn't set the flag. `skipSearchScroll` is one-shot, so that pass scrolled to the results.
- **Fix:** it now sets the flag too.

**2. Studio filter on a performer profile** (`scray-stash-nav.js`, `api.php` `stash_nav` op `performer`).
- **The control:** a "Studio: All studios ▾" button sits under the profile. It opens a list with a search box: the studios the performer has worked for, busiest first, each with its scene count. Typing narrows the list without a repaint, so the keyboard stays up. Picking one re-fetches page 1 for that studio only; the profile and current scenes stay on screen until the new ones land. ✕ or "All studios" clears it. Load more carries the filter.
- **Server side:**
  - `studio_id` (a UUID) adds `studios: {value: [id], modifier: INCLUDES}` to `queryScenes`.
  - On page 1 the server asks `findPerformer { studios { scene_count studio { id name } } }` and returns them as `studios: [{id, name, count}]`.
  - That query is wrapped on its own: if StashDB refuses it, `studios` is null, the profile is unaffected, and the app builds its list from the studios on the scenes it has loaded.
  - Scene cards now carry `studio_id` so that fallback can filter too. The first scene selection asks for `studio { id name }`; the older fallback selections are unchanged.
- **Not checked against StashDB:** the `findPerformer.studios` field was not tested against the live API, which is why the fallback exists.

**3. Main list names wrap in full** (`style.css`, LIST COLUMNS).
- **Change:** studio, performer and filename cells dropped `-webkit-line-clamp: 2` and the ellipsis for plain wrapping (`display: block`, `white-space: normal`, `overflow-wrap: anywhere`), keeping `line-height: 1.2` and the font sizes.
- **Row height:** rows are `min-height: var(--lc-row-h)`, so one- or two-line names look as before and longer ones make their row taller.
- **Also covers:** history and basket, which share the same row rules.
- **Unchanged:** the bookmarks view's note cell stays at two lines.

**4. Uploads panel hidden behind the bottom button row** (`style.css`).
- **Cause:** the covering row in Mac's screenshot is the disguise dock (X R H Xⁿ Xb 🔍 BM 🌐 COL). It lives on `<html>` at the 32-bit z-index ceiling, so no z-index on the panel can beat it.
- **Fix:** on phones (≤1024px) the panel now sits 88px up (`--upload-panel-lift`, clear of the Native dock at 36px + ~40px tall) and is capped so it can't run off the top. The queue still scrolls inside it. The minimised pill lifts with it.

**5. > and M> in MPB** (`style.css`): removed the two MPB-only hide rules. Both are now shown in MPB, MPFS and FLS. Their order needs no CSS: > is attached before M>, both before fullscreen. MPB's row was described as tight when they were hidden, so it may need a shrink if it crowds.

**Tested:**
- `node --check` on both JS files, `php -l` on `api.php`.
- jsdom run of the navigator against a stubbed `scrayApiCall`:
  - The profile shows the studio button; the list shows both studios with counts.
  - Typing "braz" leaves only Brazzers.
  - Picking it keeps the profile while loading, sends `studio_id`, and shows its 3 scenes.
  - Clearing sends no `studio_id` and shows all 6.
- Not run against StashDB or on a device.
- Picker not yet ported (native first). The `api.php` change is inert for Picker until its navigator sends `studio_id`.

### native 13.186 — test: one-finger tap-then-drag zoom works in the play/pause zone too, not just the left zone
<!-- 2026-09-17T11:50Z -->

**native** — `stg-native - 13.186`: `assets/web/player.js`, `assets/web/VERSION` (JS only)

Mac asked for the one-finger zoom (tap, then touch again and drag up to zoom in, down to zoom out) to work in the play/pause zone as well as the left zone. He asked whether that would conflict with anything, in particular the swipe up/down gestures.

**Change:** `scrayOneFingerZoomInZone` now covers the left zone plus the play/pause zone beside it. In FLS and device landscape that is the left two thirds; in MPB and MPFS the left half (MPFS still inside the double-tap band). `SCRAY_OFZ_INCLUDES_PLAY_PAUSE = false` reverts to the left zone only.

**Conflict review (no further code needed):**
- **Double tap to play/pause:** unaffected. A zoom only commits once the second touch moves 8px; a double tap doesn't move, so it still reaches `handleDoubleTap`.
- **Swipes:** a plain swipe has no preceding tap, so the zoom never arms (`armed` needs a tap lifted within 300ms) and hands the touch back at 8px. Swipes affected:
  - FLS exit / peek
  - device-landscape and MPFS swipe-down exit
  - MPB page scroll
  - An armed zoom that commits raises `scrayZoomGestureActive` and stops its own touchend, so no swipe fires on release. That is the same path the left zone has used since 13.55.
  - **Only overlap:** a tap followed within 300ms by an up/down drag in these zones is now a zoom rather than a swipe or scroll.
- **Scrub:** tap-then-drag needs the drag mostly up/down to commit. A sideways drag is left to the scrub at 100%, or to 13.185's pan when zoomed.
- **13.185 pan from the play/pause zone:** the zoom's listeners run first. An armed up/down drag becomes a zoom and the pan yields (`ofzTouch.mode` check). An unarmed drag, or a sideways one, pans. So while zoomed, a tap immediately before an up/down drag there zooms rather than pans.

**Tested:** `node --check`. Not run on a device.

### native 13.185 — test: zoomed - pan from the play/pause zone too; pan zones never scrub or swipe; grid stays up while panning
<!-- 2026-09-17T11:45Z -->

**native** — `stg-native - 13.185`: `assets/web/player.js`, `assets/web/VERSION` (JS only)

Mac asked for three changes to panning a zoomed video, in every player (MPB, MPFS, FLS):
1. A drag can also start a pan from inside the play/pause zone.
2. In every pan zone (the new one, and the existing bar and strip above the grid), scrubbing and the swipe up/down gestures are off.
3. The grid guide stays visible while the finger is panning.

**What changed (player.js, CONTROLS PAN):**
- **Play/pause zone** (`scrayPointInPlayPauseZone`): the zone follows `handleDoubleTap`'s own rules, measured against the same container as `scrayOneFingerZoomInZone`:
  - FLS and device landscape: the middle third.
  - MPFS: the second quarter, inside the double-tap band (a third down to 152px off the bottom).
  - MPB: the second quarter, full height.
  - If `handleDoubleTap`'s zones move, this has to move with them.
- **Where a pan can start:** `mpfsControlsPanStart` now arms from the bar, the strip above the grid, or the play/pause zone.
- **Pan-zone touches** (`scrayPanZoneTouch`, `window.scrayPanZoneTouch()`): a touch that lands in any pan zone while zoomed is flagged from touchdown. The flag is cleared a tick after the finger lifts.
  - `startScrub` doesn't arm for it, so neither the scrub nor jog can start there.
  - `stopScrub` treats it as never a swipe (FLS swipe to exit or peek, device-landscape swipe-down exit).
  - MPFS's swipe-down exit doesn't track it.
  - Before this, a committed pan already stopped these through `stopPropagation`. The flag also covers the touch before it commits, and the bar pans that never raised `scrayZoomGestureActive`.
- **Taps still work:** a pan only commits after 8px, so a double tap in the play/pause zone still plays and pauses.
- **MPB page scroll:** in MPB, a picture pan-zone touch now calls `preventDefault` before it commits, so the page doesn't start scrolling under a pan. While zoomed, the page can't be scrolled by dragging in those zones.
- **Grid:** a committed pan (from any zone) calls `scrayWakeTapGuides`. Two things that normally hide the grid on a drag now leave it up while `scrayPanActive()` is true: the controls-policy touchmove and `scrayOnScrubBegin`. It lingers and fades as usual once the finger lifts.
- **Play state:** this applies whether the zoomed video is playing or paused, so a paused, zoomed video no longer jogs from the play/pause zone.

**Tested:** `node --check`, plus a scope check that the new helpers resolve from the pan handlers. Not run on a device.

### native 13.184 — stable: only a touch the scrub accepted can scrub - no jump to the finger's position at the start of a video
<!-- 2026-09-17T11:35Z -->

**native** — `stg-native - 13.184`: `assets/web/player.js`, `assets/web/VERSION` (JS only)

The jump was still happening after 13.183. Mac pinned it down in FLS: a scrub near the video's bottom-right (bottom-left of the physical screen in portrait), at the start of a video, sends the progress bar almost straight to the point under the finger.

**Diagnosis.**
- **The clue:** "straight to the point under the finger" is an absolute mapping, but the anywhere-scrub is relative (start + distance).
- **How a relative scrub goes absolute:** in `enableAnywhereScrubbing`, `scrubMove` acted on any touchmove reaching the wrapper, whether or not `startScrub` had accepted that touch.
- **When `startScrub` doesn't accept it:** it can bail early and leave `startX`/`startY` from an earlier gesture. The early exits are:
  - the pinch grace window (`scrayZoomBlocksGestures`, 400ms–2s after any zoom gesture)
  - a frame-step hold
  - a control under the finger
  - the touchdown never reaching it at all
- **At the start of a video:** each video gets a fresh closure, where `startX`/`startY` are still 0 and `startTime` is 0. The "offset" is then the finger's distance from the screen edge along the seek axis, which in FLS is the screen's Y. So the video jumps to roughly the finger's position, and the zone Mac described (far down the screen) lands well into the video.
- **Not confirmed on device:** which early exit fires there.

**Fix.**
- **Armed touches only:** `scrubTouchArmed` / `scrubTouchId`. Only the touch `startScrub` accepted can scrub. It is armed at the end of `startScrub` and cleared on release, touchcancel and the pinch handover. `scrubMove` also ignores a touch with a different identifier.
- **Diagnostics:**
  - The `[scrub]` release line now includes the start point and the player's size.
  - A progress-bar touchdown logs `[bar] touch at x,y -> time (bar rect)`.
  - If a jump still happens, a report taken straight after shows which path moved the video: the anywhere-scrub or the progress bar.

**Tested.** `node --check`. `enableAnywhereScrubbing` was lifted out and run against stubbed touches:
- **Touchmoves with no accepted touchdown:** 0 seeks.
- **13.183's drags** (zone lock, monotonic forward, zero-size wrapper): unchanged results.

### native 13.183 — test: scrub speed zone locks where the drag starts, small scrubs no longer jump, scrubbing cancels a pending start point
<!-- 2026-09-17T11:20Z -->

**native** — `stg-native - 13.183`: `assets/web/player.js`, `assets/web/VERSION` (JS only)

Mac reported two things: a small scrub in the middle of the player at the start of a video jumps to around the middle of the video, and a forward scrub sometimes goes backwards. He also asked how scrubbing works (answered in chat, with no change requested to the design).

**Cause, both bugs:** the speed zone was re-read on every touchmove. In `enableAnywhereScrubbing`'s playing-video path, `zoneMultiplier` was worked out from the finger's *current* position each move: bottom 20% of the video ×3, otherwise ×1. The offset is position-based (start + distance/width × duration × zone), so a finger drifting across the 20% line mid-drag re-scaled the *whole* accumulated offset.
- **Drift down into the bottom zone:** a small scrub is tripled. Worked example, 46.6-min video on a 390px-wide player: starting at 1:00 and dragging 60px while drifting into the zone landed at ~22:30, about the middle.
- **Drift up out of it while dragging forwards:** the offset drops to a third and the video goes backwards. Same video starting at 10:00: the seek went ~24:20 → ~18:20 while the finger kept moving right.
- The paused jog path already locked its tier at the start of the drag for exactly this reason; the playing path never did.

**Fixes (player.js, ANYWHERE SCRUBBING):**
- **Zone locked** (`scrubZoneMultiplier`): the zone is decided once, on the first move of a confirmed drag, and held until release. The 20–40% branch that also set ×1 was dead and is gone. The tuning is unchanged: bottom 20% ×3, elsewhere ×1.
- **Dead zone** (`SCRUB_DEAD_ZONE_PX` = 10): direction is decided after 10px, and the first seek used to include those pixels, an instant jump of over a minute on a long video. The offset now counts from the edge of the dead zone, and returning to the start point still lands on the start time.
- **Start re-read:** `startTime` is taken again when the drag is confirmed, not only at touchstart, because a playing video has moved on in between.
- **Size guard:** if the player measures under 60px along the seek axis, or the duration isn't known yet, that frame is skipped. Before, a not-yet-laid-out or replaced wrapper was divided by ~0 and flung the video to either end.
- **Stale landscape bar handlers:** the real-landscape control-bar handlers (bound 500ms after `ready`) now bail if that run's wrapper has already been replaced by a newer video, and bind at most once per bar.
- **Start points yield:** `scrayScrubSeek.begin()` and a progress-bar tap clear `scrayPendingStartAt`. Bookmark-row and X^T starts run `scrayApplyPendingStartAt`, which waits up to 20s for a seekable source and re-writes the seek up to 10 times. A scrub in that window was dragged back to the start point, or thrown there on the next `canplay`. The running chain now sees itself superseded and stops.
- **Diagnostics:** one `[scrub]` line per scrub in the on-page console, showing mode/tier, from → to, pixels, FLS, and video length. If a scrub still misbehaves, "send report" right after captures it.

**Tested:** `node --check`. `enableAnywhereScrubbing` was lifted out of player.js and run against stubbed touches, 2795s video, 390×220 player:
- **Centre start drifting into the bottom zone, 60px forward:** 1:00 → 6:58 (×1 held). The old code gave ~22:30.
- **Bottom start drifting up, forward:** seeks strictly increasing (×3 held). The old code went backwards.
- **Zero-size wrapper:** no seeks issued.

### native 13.182 — test: history saves and draws lazily, search waits for a typing pause, pop-ups don't leave listeners, disguise +P stops measuring every frame
<!-- 2026-09-17T10:50Z -->

**native** — `stg-native - 13.182`: `assets/web/history.js`, `assets/web/randomiser.js`, `assets/web/scray-config.js`, `assets/web/ui.js`, `assets/web/basket.js`, `assets/web/file-operations.js`, `assets/web/scray-basket-sync.js`, `assets/web/disguise.js`, `assets/web/VERSION` (JS only, no IPA build needed)

The second performance round proposed after 13.180. Mac said to go ahead with all four before answering which disguise mode he uses, so the disguise part is limited to the change that doesn't alter how anything looks.

**1. History** (`history.js`).
- **Saving:** `saveHistory` wrote up to 500 full video records to localStorage in one synchronous `JSON.stringify`. That happened on every play, right as the new video loads, and again on every bookmark or score save. Saves are now gathered into one write 1.5s after the last change. Anything pending is written immediately on `visibilitychange` (hidden) and `pagehide`, which covers backgrounding, reloads and the monitor's Refresh page. `flushHistorySave` is exported.
- **Rows:** `renderHistory` rebuilt every row (each with its button set) on every play, even with the panel shut. While the panel is closed it now only updates the H (n) count and marks the rows stale. `toggleHistory` builds them when the panel opens. Every caller already goes through `toggleHistory` to open it, including the fullscreen panel path.
- **Highlights:** `updateHistoryHighlights` builds one basket-id Set instead of scanning the basket per row.
- **Not done:** storing slim entries instead of full video copies. Rows, play-through, basket, CSV export and several other modules read fields straight off the stored entries, so it would be a data-model change with a lot to re-test, for little extra gain now that the write is batched.

**2. Search** (`randomiser.js`).
- **Typing pause:** the main search box's input handler ran the whole filter pass on every keystroke. It now waits for a 150ms pause (`SEARCH_TYPING_PAUSE_MS`). The X and the landscape panel's box still update instantly. The panel box and the in-player pill both drive the main box, so they get the same behaviour.
- **Overtaken passes:** `filterDisplayedByFilename` now numbers each call (`scrayFilterDisplayedPass`). A pass that finds a newer one started while it was reading the catalogue stops before drawing. Its caller then waits for the newest pass to finish, so every `await filterDisplayedByFilename()` still returns with the final list on screen. This also fixes older results occasionally landing last, and Clear all's five change events drawing the list five times.

**3. Pop-up Escape listeners** (`scray-config.js` ESCAPE WHILE OPEN).
- **Registry:** `window.scrayEscapeWhileOpen(el, handler)` adds one shared keydown listener that calls a handler only while its element is on the page. It forgets entries once their element has gone (after a 1s grace, because several pop-ups register just before they're appended).
- **Converted sites** (each previously only removed its document listener on Escape, which a phone never sends):
  - exclude tags, search-pill bin and score filter (`randomiser.js`)
  - tag action (`ui.js`)
  - basket export / import / paste / import action / tag selector (`basket.js`)
  - move and refresh folder (`file-operations.js`)
  - history tag selector (`history.js`)
  - playlist picker (`scray-basket-sync.js`)
- **Bug fix:** the basket, history and exclude tag selectors' Escape used `document.body.removeChild` on an overlay that could already be gone. They now use `overlay.remove()`.
- **Left as they were:** context menus, the score and F-tally menus, and the stash navigator already clean up on tap-outside or close.
- **Legacy:** `scray-basket-sync.js` isn't loaded by `index.html` or `bookmarks.html` in Native, so that change is inert. It may be a candidate for removal.

**4. Disguise** (`disguise.js`).
- **"+P" modes (Inv +P, GrInv +P):** these ran `trackHole` every animation frame for the whole session: `querySelectorAll` over six selectors plus a rect read per match, playing or not. Tracking now runs in 900ms bursts woken by touches, scrolls, resizes, transitions and animations, play and `loadedmetadata`, and any body or player class change (via `syncStateClasses`). A 1-second idle check is the safety net. The hole follows the player exactly as before while anything is moving.
- **`applyRowState`:** it rewrote every corner button's `hidden` and `order` on every class change in the player subtree. It now returns early unless the fullscreen/idle state or the button count changed.
- **Open question for Mac:** Grey / Invert / Grey + Invert keep a full-screen `backdrop-filter` over the playing video, recomputed on the GPU every frame (likely heat). The only real fix is dropping the tint while the video is fullscreen, which changes how it looks, so it's waiting on which mode he uses and whether he wants that.

**Tested.**
- **Syntax:** `node --check` on every changed file.
- **jsdom, Escape registry:** 50 pop-ups closed by button then one open, and a single Escape calls only the open one's handler.
- **jsdom, history:** 20 plays with the panel shut built 0 rows and made 0 writes straight away, then 1 write after the pause. Opening the panel built all 20 rows, and a further play was flushed on visibilitychange (hidden).
- **Overtaken passes:** with three overlapping calls finishing out of order, only the newest drew, and all three callers returned after it.

### native 13.181 — test: performance monitor moved from under the player to above the console
<!-- 2026-09-17T10:25Z -->

**native** — `stg-native - 13.181`: `assets/web/scray-perf.js`, `assets/web/player.js`, `assets/web/index.html`, `assets/web/scray-bridge.js` (comment), `modules/scray-native/ios/ScrayMemoryStats.swift` and `ScrayNativeView.swift` (comments only - no new build needed for this change), `assets/web/VERSION`

Mac asked for 13.180's monitor to sit by the console rather than under the player. It was under the player only because "directly below the monitor" in the original request was read as "below the video".

- **Placement:** an ordinary in-flow line directly above `#inlineConsole`, restyled to match the console box (light background, same border).
- **Player layout:** the 13.180 additions to `computeBottomDock` (the `perf-bottom-docked` class, and adding the monitor's height into the dock stack and video fit) are removed, so the docked player is back exactly as it was before 13.180.
- **When it runs:** no longer hidden while the player is idle, since it isn't part of the player now. It still pauses in fullscreen (unless FLS peek is showing the page) and while the app is hidden.
- **Unchanged:** readings, tap-for-details and Refresh page.

**Tested:** `node --check`. jsdom: the monitor lands directly above the console and renders with nothing playing.

### native 13.180 — test: long sessions stay quick - leak fixes, off-main-thread video serving, memory monitor under the player
<!-- 2026-09-17T09:57Z -->

**native** — `stg-native - 13.180`: `assets/web/player.js`, `assets/web/randomiser.js`, `assets/web/db.js`, `assets/web/file-operations.js`, `assets/web/random-panel.js`, `assets/web/scray-bridge.js`, `assets/web/index.html`, new `assets/web/scray-perf.js`, `modules/scray-native/ios/VideoSchemeHandler.swift`, `modules/scray-native/ios/ScrayNativeView.swift`, new `modules/scray-native/ios/ScrayMemoryStats.swift` (**Swift parts need a new IPA build**), `assets/web/VERSION`

Mac reported that after 15–20+ minutes Native gets sluggish: gestures lag, the scrub gets inaccurate, it sometimes grinds to a halt, and the phone warms up. A restart fixes it. He asked for three things: a fix, something that clears whatever builds up during use, and a simple memory gauge under the player. He also asked for a sweep for redundant or legacy code.

**Diagnosis.** A restart helping means something builds up over the session. Four parallel audits covered player.js (both halves), the list/filter modules, and the rest of the web layer. Every accumulating item below was checked against its call sites. The Plyr finding was also reproduced against Plyr 3.7.8's source in jsdom. No single runaway loop turned up; it's several leaks that grow per video, per render or per log line, plus main-thread blocking on the native side.

**What built up (fixed):**
- **Plyr kept every old player** (`scrayPrunePlyrListeners`, player.js). A `plyrPlayer.source =` swap is a soft destroy: it rebuilds the `<video>`, wrapper and controls but never forgets the listener records for the old ones. That kept every previous `<video>` alive, still loading Plyr's blank.mp4 and forwarding its events into the container, along with old control bars and every closure on them, plus one more container `click` handler per video. In jsdom, 20 swaps grew `eventListeners` from 352 to 3,563. With the prune right after each swap it holds flat at 183, and the new video's events and the play button still work.
- **The on-page console grew forever** (index.html). One `<div>` per console line was never removed, full pretty-printed JSON was logged, and `scrollHeight` was read after every line (a forced layout). The Swift side added to it: a log per bridge message, and a log per video range request WebKit cancelled, which happens constantly while seeking. Now capped at 250 lines and 1,000 characters each, written at most once a frame. The Swift logs are gone.
- **Tag dropdown handlers stacked** (randomiser.js). `populateTagDropdowns` re-runs after rename, move, refresh, folder scan, and every download landing from the in-app browser (`scrayRefreshLocalFolder`). Its `.on('change')` handlers survive select2 re-init, so each run added five more, each holding a full catalogue copy. After N runs, one tag change ran the whole filter N times. Now namespaced (`change.scray`) and replaced.
- **Window listeners per video / per render.**
  - The permanent progress bar added a window `mouseup` for every new video, each keeping its removed bar alive, all firing on every tap.
  - The bookmark note autocomplete added window `scroll`/`resize` on every modal render.
  - PIP drag/resize added document listeners on every PIP entry.
  - All three are now replaced or self-removing.
- **IndexedDB connections** (db.js). Every `openDB()` opened a new connection and nothing closed them; a single watch-time flush opened six or seven. Now one shared connection. It is let go on page hide (iOS can drop idle connections in the background), checked before reuse, and closes itself for `deleteDatabase` (reset mirror). Tested in fake-indexeddb: 4 calls = 1 open, delete isn't blocked, reopens after.

**Hot-path work removed:**
- **Scrubbing:** `scraySleepTapGuides(0)` rewrote the body class on every touchmove, which woke all four body-class MutationObservers per finger movement. It now only writes when the class actually flips.
- **Per-call `[rotate]` logs:** removed from `getManualRotationFullscreenElement` / `getManualRotationTargets` / `applyManualRotationStyles`, along with a post-apply `getBoundingClientRect` done only for logging. These run on every FLS drag move.
- **Leftover temporary diagnostics:**
  - `[BM DEBUG]` read the **whole database on every play**.
  - `[bm-flash]` did four `getComputedStyle` calls per M>.
  - `[rail]` hit-tested per rail.
- **Whole-page MutationObserver:** a legacy "video info safeguard" observer on `<body>` with `subtree:true` duplicated the 2-second poll beside it. Removed; the poll stays.
- **Clock:** it built a new `Intl.DateTimeFormat` every second. Now one formatter per timezone.
- **Whole-object logging:** `playVideoInline` / `downloadVideoInline` logged the entire video object. Now they log the filename.
- **Bug fix (random-panel.js):** `appendToTaggedListInPanel` referenced `videosToRender`, which isn't defined there. It threw after appending, so "show more" in the landscape panel appended the same rows again each time.

**Native side (VideoSchemeHandler.swift, rewritten):**
- **Off the main thread:** the old handler read the requested range on the main thread, inside WebKit's `start` callback. Every buffering request blocked touches and the scrub for the length of a disk read. Reads now run on a serial background queue.
- **Chunked:** responses are streamed in 512 KB pieces instead of one allocation per range.
- **Bounded handles:** open file handles are capped at three most-recently-used. Before, one per video ever played stayed open.
- **No stalls from reused addresses:** stopped tasks were kept in a Set keyed by `ObjectIdentifier` and never removed. A new request that happened to reuse a freed task's address was silently skipped as "cancelled", a plausible "grinds to a halt". Live tasks are now held strongly until they finish or stop, and every delivery checks on main that the task is still live.
- **Crash recovery (ScrayNativeView):** `webViewWebContentProcessDidTerminate` reloads the page. Before, if iOS killed the web process for memory, the view just sat dead until a restart.

**Monitor** (scray-perf.js + ScrayMemoryStats.swift).
- **Where:** one line directly under the player, joining the docked stack between the player and the now-playing bar (`computeBottomDock`). Hidden when the player is idle or fullscreen.
- **What it shows:** `● mem % · fps · lag · DOM · PL · thermal`.
  - **mem:** the app's `phys_footprint` as a share of footprint + `os_proc_available_memory()`, i.e. how close the app is to iOS's kill limit.
  - **fps:** a half-second rAF sample.
  - **lag:** timer lateness.
  - **DOM:** element count.
  - **PL:** Plyr listener records, which should now stay flat.
  - **thermal:** from `ProcessInfo.thermalState`.
  - **Dot:** green, amber or red from the worst of these. It stays red for two minutes after an iOS memory warning.
- **Tap for details:** a breakdown, plus **↻ Refresh page**. That reloads the page, which gives the same clean slate as a restart. It then reopens the current video at the same point and skips the lock screen, via a one-shot sessionStorage mark valid for 30s.
- **Cost:** one 2-second timer, a short frame sample, the DOM count every 6s, and nothing while hidden. About once a minute it also runs the Plyr prune as housekeeping.
- **On an iOS memory warning:** Swift calls `scrayOnMemoryWarning`, which prunes and trims the on-page console to 50 lines.
- **Limitation:** the page itself runs in WebKit's separate WebContent process, and iOS gives apps no way to read another process's memory. So `mem` covers the app process only; DOM, PL, fps and lag are the page-side proxies.
- **Before the new IPA:** everything JS-side works straight away in the dev client. `mem` and thermal show `–` until the 13.180 IPA is installed; the bridge rejects `memoryStats` as an unknown action.

**Not done yet (candidates for the next round, once monitor readings are in):**
- History rewrites up to 500 full video objects to localStorage and rebuilds all rows on every play.
- The filter search runs the full pipeline per keystroke with no debounce.
- render.js has a document-level non-passive `touchmove`.
- The disguise "+P" modes run a per-frame `querySelectorAll` + rect loop for the whole session. The default grey mode keeps a full-screen `backdrop-filter` over the playing video, which is steady GPU work (warmth).
- Modal Escape-key listeners are only removed on Escape, which a phone never sends.
- Automatic refresh when idle and strained: held back until the monitor shows whether the fixes alone keep it flat.
- Picker port of the shared-code fixes after Native confirmation.

**Tested.**
- **Syntax:** `node --check` on every changed JS file.
- **jsdom + Plyr 3.7.8:** listener growth before and after the prune; new media still forwards events; play button still wired.
- **jsdom:** scray-perf.js places itself after the player, renders from a stubbed bridge, the tap expands the details, a memory warning while idle doesn't throw, and the refresh mark round-trips and is consumed once.
- **jsdom:** inline console holds 250 lines after 2,000 logs.
- **fake-indexeddb:** shared connection (see above).
- **Swift:** not compiled here, so the IPA build is the first compile.

### browse 13.71 / picker 13.186 / native 13.179 — stable: TinEye in the player overflow searches the current frame (frame hosted briefly by api.php)
<!-- 2026-09-16T20:56Z -->

**browse** — `staging-browse - 13.71`: `api.php`, `VERSION.txt`
**picker** — `staging - 13.186`: `player.js`, `VERSION`
**native** — `stg-native - 13.179`: `assets/web/player.js`, `modules/scray-native/ios/VideoSchemeHandler.swift` (**needs a new IPA build**), `assets/web/VERSION`

Mac chose the recommended route for the player overflow's TinEye entry: grab the frame on screen, host it briefly on his server, and open TinEye with a link to it.

**Server** (`api.php`, TINEYE FRAMES).
- **`tineye_frame_put`** (POST, keyed; body `{ image: dataURL }`):
  - **Accepts:** a JPEG, PNG or WebP through the bug report's `scrayDecodeShot`, capped at 6 MB, 16px minimum and 4096px maximum per side.
  - **Stores:** re-encodes through GD to a plain JPEG at quality 90, so only pixels are ever served back; without GD a JPEG is stored as sent. Saved to `scray-data/tineye/<32 hex>.jpg`, mode 0600.
  - **Returns:** `{ id, url, search, expires_at }`, where `search` is `https://tineye.com/search?url=…`.
- **`tineye_frame`** (GET, **no key**): TinEye's servers are what fetch it. Validates the id against `^[0-9a-f]{32}$`, serves `image/jpeg` with `nosniff` / `noindex`, and returns 404 once expired. It's handled right after `$action` is read, before auth, the database or the JSON content type.
- **Housekeeping:** every put and get deletes frames older than `SCRAY_TINEYE_TTL_S` (1 hour). A put is refused with 429 once `SCRAY_TINEYE_HOURLY_CAP` (60) frames are live.
- **Access:** not in `SCRAY_PRIVILEGED`, because Native only has the device key. **Trade-off:** anyone with the bundled key can host up to 60 re-encoded images an hour, each reachable only by its random link for an hour.

**Apps** (`player.js` TINEYE, identical in both).
- **Grab** (`scrayGrabVideoFrame`):
  - **First try:** draw the playing `<video>` onto a canvas, scaled to at most 1920px wide, as a JPEG data URL.
  - **Fallback:** if the canvas is tainted (`SecurityError`, a cross-origin source), a hidden muted copy loads the same `currentSrc` with `crossorigin="anonymous"`, seeks to the same time and is grabbed instead. It gets a muted inline `play()` so iOS will fetch it, has a 20s timeout, and is torn down afterwards. Playback is never touched.
  - **No CORS on the source:** the error reads "the video's source doesn't allow a frame to be copied".
- **Upload and open** (`scrayTinEyeSearch`):
  - **Posts** to `tineye_frame_put` with the usual key / same-origin cookie.
  - **Opens** the returned search. In a plain browser the tab is opened inside the tap first, showing "Grabbing the frame…", then pointed at TinEye, because a tab opened after the awaits would be popup-blocked.
  - **Native and the in-app browser** go through the same bridge / `scraynative://newtab` routing as the stash navigator's external links.
  - **Feedback:** progress and errors show as player feedback. A failure closes the pre-opened tab, and a busy flag stops double taps.
- **Native local files** (`VideoSchemeHandler.swift`): the `scray-video://` responses now send `Access-Control-Allow-Origin: *`. The page is `file://` and the scheme is a different origin, so without it the copy fails. Until an IPA with this is installed, TinEye on a phone copy will report that the source doesn't allow the copy. OneDrive streams don't depend on the IPA.

**Not yet verified:** whether OneDrive's download links send CORS headers. Picker (and Native streaming from OneDrive) plays from those, so the first real tap on staging is the test. If they don't, the fallback reports it cleanly and the next step would be a server-side grab.

**Tested.**
- **Server:** `php -l`, then `php -S` with stub auth.
  - A put of a 640×360 JPEG returned an id, link and TinEye URL.
  - The link served `image/jpeg` without a key.
  - A non-image returned 400, a bad key 401.
  - Traversal and malformed ids returned 404.
  - A frame aged two hours returned 404 and was deleted.
- **Apps:** headless Chromium, with the TINEYE block lifted from `player.js` and uploading to that server.
  - **Same-origin video:** grabbed directly, uploaded, and the pre-opened tab navigated to TinEye.
  - **Cross-origin video with CORS:** fell back to the copy and grabbed the same 640×360 frame (identical bytes).
  - **Cross-origin video without CORS:** reported "the video's source doesn't allow a frame to be copied" and closed the tab.

### picker 13.185 / native 13.178 — test: performers plays like the filename; Zoom capture renamed TinEye
<!-- 2026-09-16T20:47Z -->

**picker** — `staging - 13.185`: `render.js`, `player.js`, `VERSION`
**native** — `stg-native - 13.178`: `assets/web/render.js`, `assets/web/player.js`, `assets/web/VERSION`

Mac asked for two things. First, a tap-target change: studio, score and size open the row, and performers and filename play it. Second, the player overflow's Zoom capture is renamed TinEye. It's meant to grab the current frame and run a TinEye reverse image search; how to build that was a question for this round, answered in chat, and not built yet.

**Tap targets** (`render.js` `scrayBuildListRow`, main and random lists).
- **Performers and filename:** play through `_scrayPlaySpec`. On the video already loaded in the player they stop it (13.182's rule, now on both cells).
- **Number, studio, score, size:** toggle the row open or shut. The number wasn't mentioned, so it keeps opening.
- **Empty performers cell:** it has no height to tap, so a tap there falls through to the line and opens the row.

**Player overflow** (`player.js` `scrayPlayerOverflowActions`): the entry reads "🔍 TinEye". A tap still only shows "TinEye - coming soon".

**Tested** in headless Chromium with the 13.181 harness:
- **Opening:** number, studio, score and size each opened their row.
- **Playing:** performers (with text) and filename each played. With that row's video playing, a performers tap stopped it.
- **Errors:** none.

### picker 13.184 / native 13.177 — test: zoom capture moves into the player overflow
<!-- 2026-09-16T20:40Z -->

**picker** — `staging - 13.184`: `player.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.177`: `assets/web/player.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac meant the magnifying-glass-and-camera button to go inside the `...` menu, not on the bar. That menu is now called the **player overflow**.

**Change** (`player.js` PLAYER OVERFLOW, `style.css`).
- **Bar:** `attachOverflowControls()` now adds only the `...` button (titled "Player overflow"), after the volume control. The bar zoom-capture button, its SVG icon and its CSS are gone.
- **Overflow entries** (`scrayPlayerOverflowActions`):
  - "⛶ Native fullscreen": touch devices only, unchanged.
  - "🔍📷 Zoom capture": everywhere. Still no function; it shows "Zoom capture - coming soon".
  - The desktop menu's "Nothing here yet" placeholder is gone, since zoom capture is always there.
- **Bar count:** the MPB bar is one button shorter than 13.183 (▶ ■ ↻ ⤢ 🔇 ...).

**Tested** in headless Chromium with real Plyr 3.7.8, as for 13.183:
- **Bar order:** play, fullscreen, volume, `...`, progress, time, with no zoom button on the bar.
- **Phone:** the player overflow listed Native fullscreen and Zoom capture.
- **Desktop:** Zoom capture only.
- **Zoom capture:** tapping it showed the coming-soon feedback and closed the menu.
- **Errors:** none, apart from the sandbox's blocked Plyr sprite fetch.

### picker 13.183 / native 13.176 — test: Mac's swipe setup is the default; player cog gone, ... overflow menu (native fullscreen) and a zoom-capture button after volume
<!-- 2026-09-16T20:34Z -->

**picker** — `staging - 13.183`: `render.js`, `player.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.176`: `assets/web/render.js`, `assets/web/player.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac made two requests.
1. Make the swipe setup from his settings screenshot the default in both apps.
2. In every player:
   - remove the settings cog (it only held speed)
   - add a `...` overflow menu straight after volume
   - move native fullscreen into that menu
   - add a magnifying-glass-and-camera button with no function yet (to be briefed next)

**1. Swipe defaults** (`render.js` `SCRAY_SWIPE_DEFAULTS`).
- **Left:** `row [B] [D] [★]`, i.e. `['B', 'D', '★']`, full swipe on (★).
- **Right:** `[S] [R] [F] row`, i.e. `['F tally', 'R', 'S']` listed from the row outwards, full swipe on (S).
- **Scope:** a device that already saved its own swipe setting keeps it. This only changes what an unsaved device, or Reset, gets.

**2. Player controls** (`player.js`, `style.css`).
- **Cog:** `'settings'` is removed from the Plyr `controls` list. Nothing else read the menu; speed keys set `player.speed` directly, and `attachStopButton` already tolerated a missing settings button.
- **New buttons:** `attachOverflowControls()` replaces `attachIOSFullscreenButton()` at all three control-rebuild points (`loadstart` rebuild, `ready`, `loadedmetadata`), so the ⛶ button no longer goes on the bar. Its function is kept, unused.
  - The new function puts `...` (`.plyr-more`) and the zoom-capture button (`.plyr-zoom-capture`, an inline SVG of a camera with a magnifier, drawn in `currentColor`) immediately after Plyr's `.plyr__volume` wrapper, which holds mute.
  - Both are idempotent, like the other attach functions.
  - The random / history / basket buttons insert before fullscreen, so nothing lands between volume and `...`.
- **`...` menu:**
  - Opens the shared `showContextMenu` with `scrayPlayerOverflowActions()`, the one place to add entries.
  - For now it holds "⛶ Native fullscreen" (`triggerIOSNativeFullscreen`, unchanged; touch devices only, as the button was). On desktop it reads "Nothing here yet".
  - The menu gets `z-index 2147483600`, so it opens above the docked MPB player and the fullscreen bar; the plain context menu sits at 10001. Its items are a little larger than the list's compact menu.
- **Zoom capture:** a tap shows "🔍📷 Zoom capture - coming soon" as player feedback.
- **Sizing:** matches the ⛶ they replace. 50px by default, 38px in MPB portrait, 32px in FLS and landscape fullscreen (18px icon).
- **Button count:** the MPB bar keeps its count (▶ ■ ↻ ⤢ 🔇 ... 🔍📷 against the old ▶ ■ ⛶ ↻ ⤢ ⚙ 🔇). FLS gains one button, since it never showed ⛶ but did show the cog.

**Tested** in headless Chromium against real Plyr 3.7.8 (npm), with the app's `style.css` / `style-index.css` / `context-menu.js` and `attachOverflowControls` + `triggerIOSNativeFullscreen` lifted from `player.js`. At desktop 1200×800 and phone 390×844 (touch):
- **Bar order:** play, fullscreen, volume, `...`, zoom, progress, time. No settings control. One of each new button after attaching twice.
- **Phone:** `...` was 38px and its menu showed "⛶ Native fullscreen".
- **Desktop:** `...` was 50px and its menu showed "Nothing here yet".
- **Menu z-index:** 2147483600.
- **Zoom:** a tap showed the coming-soon feedback.
- **Errors:** the only page error was Plyr failing to fetch its icon sprite from the CDN in the sandbox.

### picker 13.182 / native 13.175 — stable: Settings modal sits clear of the corner buttons; tapping the playing video's filename stops it
<!-- 2026-09-16T20:17Z -->

**picker** — `staging - 13.182`: `settings.js`, `render.js`, `VERSION`
**native** — `stg-native - 13.175`: `assets/web/settings.js`, `assets/web/render.js`, `assets/web/VERSION`

Mac reported that Cancel and Save in the Settings modal were partly hidden behind the corner button row along the bottom of the phone.

**Why:** the modal was centred in a 20px-padded overlay at up to 85vh tall. The corner row lives in disguise.js's dock, which is attached to `<html>` after `<body>`, so it paints over the overlay whatever its z-index. So the fix is space, not stacking.

**Change** (`settings.js` `open()`, identical registry in both apps).
- **Bottom padding:** the overlay's bottom padding is now safe area + `SETTINGS_BOTTOM_CLEAR_PX` (90px, covering the row plus Native's 30px lift). The top padding is safe area + 20px.
- **Height:** the box's max-height is `100%` of what's left, not `85vh`. On a short screen the settings scroll inside the box and the buttons stay in view above the row.

**Tested** in headless Chromium with the settings modal open (Swipe actions row). Gap between the bottom of Save and the bottom of the screen:
- **390×844:** 135px.
- **375×667:** 108px, with the settings scrolling inside the box.
- **320×568:** 108px, also scrolling.
- **Errors:** none.

**Added mid-version: tapping the playing video's filename stops it** (`render.js` `scrayBuildListRow`, main and random lists).
- **What changed:** 13.180 made a filename tap play. If that row's video is the one loaded in the player (`window.currentPlayingVideo`, matched by id, the same test as the green row), the tap now calls `inlineVideoPlayer.stop()` instead, which is `resetVideoInline`, the player's full Stop. A tap on any other filename still plays it.
- **Tested** with the 13.181 harness and a stub `inlineVideoPlayer.stop`: a filename tap played row 1; with row 1 playing, the same tap stopped it; a tap on row 2's filename played row 2.

### picker 13.181 / native 13.174 — test: any column but the filename opens a row; Settings > Swipe actions (picker gets a Settings page)
<!-- 2026-09-16T20:13Z -->

**picker** — `staging - 13.181`: `render.js`, `style.css`, `settings.js` (new), `index.php`, `bookmarks.php`, `VERSION`
**native** — `stg-native - 13.174`: `assets/web/render.js`, `assets/web/style.css`, `assets/web/settings.js`, `assets/web/VERSION`

Mac asked for two changes:
1. Tapping any column except the filename opens a row, not just the size.
2. Build the swipe settings after all, so every swipe can be customised.

**1. Tap targets** (`render.js` `scrayBuildListRow`). In lists with a size column (main, random), the filename plays and every other cell (number, studio, performers, score, size) toggles the row open or shut. History and basket keep 13.35's rule.

**2. Swipe settings.**
- **Config** (`render.js`):
  - The fixed `SCRAY_SWIPE_ACTIONS` table is replaced by `scraySwipeConfig()`: `{ left, right, fullLeft, fullRight }`, read from `localStorage` `scraySwipeActions` on every swipe and cleaned against `SCRAY_SWIPE_CHOICES`. It falls back to `SCRAY_SWIPE_DEFAULTS` (left `B ★`, right `R S`, full swipe on both sides).
  - The choices are every row button spec by label: P, B, ★, S, R, BM, D, Move, Stats, Copy Name, Open Link, Refresh Data, Refresh Folder, F tally, X. Up to 3 per side.
  - Labels too long for a 68px button print a short form (Copy, Link, Ref, Fold, F, Del) in a smaller font.
  - A label a row doesn't have is skipped for that row. For example, Refresh Folder is picker-only.
- **Full swipe switch:** with full swipe off for a side, a long drag meets resistance past the buttons and arms nothing.
- **Saving:** `scraySetSwipeConfig` saves and closes any row left open. The setting is per device.
- **The settings row** (`render.js`): registered on DOMContentLoaded as a `custom` row.
  - Per side there are three dropdowns (Next to the row / Middle / Outer edge; blanks are skipped), a "Full swipe runs the outer button (name)" checkbox, and a live preview such as `row [B] [★]` or `[S] [R] row`.
  - A "Reset swipes to defaults" button restores the defaults.
- **Settings registry** (`settings.js`):
  - Native's registry learns `type: "custom"`: `def.build()` returns `{ el, value(), focus() }`, wrapped to look like a text input so validate / Save / focus handle both kinds of row alike.
  - Picker had no settings. It gets a copy of Native's registry and modal (the part above "Setting 1", kept identical), loaded after `render.js` in `index.php` and `bookmarks.php`, and a "Settings" link in the footer beside Change Log, the same place as Native. Native's Picker URL setting stays Native-only.

**Tested** in headless Chromium, touch emulation at 390×844, real `render.js` / `settings.js` / `style.css` with stub row handlers; `php -l` on both PHP files:
- **Tap targets:** number, studio, performers, score and size each opened the row, and the filename played without opening.
- **Defaults:** a left swipe showed `B,★`.
- **Modal:** Settings listed `swipeActions`. Setting left to D + X with full swipe off, and right to P, previewed `row [D] [Del]` / `[P] row` and saved that JSON.
- **After saving:** a 300px left swipe showed `D,Del` and ran nothing; a 300px right swipe armed and played.
- **Reset + Save:** returned to the defaults.
- **Errors:** no page errors.

### picker 13.180 / native 13.173 — test: size opens a row and the filename plays it; right swipe S R; full swipe runs the outer button
<!-- 2026-09-16T20:05Z -->

**picker** — `staging - 13.180`: `render.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.173`: `assets/web/render.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac liked 13.179's swipes and asked for four changes before settings (settings are skipped for now):
1. Tapping the size opens a row.
2. Tapping the filename plays straight away.
3. The right swipe's P becomes R.
4. Swiping all the way runs the outermost button: ★ on the left, S on the right.

**1–2. Tap targets** (`render.js` `scrayBuildListRow`, the line's click handler).
- **Which lists:** those with a size column, which are main and random.
- **Size cell:** toggles the row open or shut.
- **Filename cell:** plays through `_scrayPlaySpec`, the P button's own handler. That spec is built by `ensureListRowDetail`, so a row that has never been opened builds it first.
- **Other cells:** the number, studio, performers and score do nothing. The swipes are how B / ★ / S / R are reached now.
- **History and basket:** no size column, so they keep 13.35's rule (closed: the line opens; open: it plays).
- **Wholesale mode:** its capture-phase click handler still runs first and swallows these taps, as before.

**3. Right swipe** (`SCRAY_SWIPE_ACTIONS.right = ['R', 'S']`). R is the rename spec `scrayArrangeOpenRowButtons` adds, so it opens the same rename modal as the open row's R. On screen it reads `S R`, left to right.

**4. Full swipe.**
- **Following the finger:** with buttons on that side, the row now follows the finger 1:1 all the way across. It used to meet resistance past the buttons.
- **Arming:** past `max(buttons + 40px, 60% of the row)` (`SCRAY_SWIPE_FULL_FRACTION`), the panel is armed. The outermost button (the last in each `SCRAY_SWIPE_ACTIONS` list) grows to fill the gap and the others shrink to nothing, so it's clear what letting go will do.
- **Releasing armed:** runs that button with a stand-in event centred on it, since the score menu positions itself from `event.clientX/Y`. Then the row springs back.
- **Releasing short of armed:** the old behaviour is unchanged. Open at 40% of the buttons, otherwise it springs back.

**Tested** in headless Chromium, touch emulation at 390×844, with the real `render.js` / `style.css` and stub handlers:
- **Size:** tapping it opened the row, and tapping again closed it.
- **Filename:** played without opening.
- **Studio:** did nothing.
- **Right swipe:** 150px showed `S,R`, and tapping R opened rename.
- **Full swipes:** a 300px swipe left armed and ran ★, with the menu event at the button; 300px right ran S. A 150px swipe left opened `B,★` without arming.
- **Errors:** no page errors.

### picker 13.179 / native 13.172 / browse 13.70 — test: rename suggestion names a performer once when they're also the studio; swipe list rows for B ★ / S P
<!-- 2026-09-16T19:55Z -->

**picker** — `staging - 13.179`: `scray-clean-name.js`, `render.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.172`: `assets/web/scray-clean-name.js`, `assets/web/render.js`, `assets/web/style.css`, `assets/web/VERSION`
**browse** — `staging-browse - 13.70`: `scray-clean-name.js`, `VERSION.txt` (the naming rule only; browse has no list rows)

Mac asked for two things:
1. In the rename modal, when the studio and performer are the same, the suggested name should show the name once.
2. Mail-app-style swipes on list rows: swipe left uncovers B and score, swipe right uncovers S and play.

Stage 1 of the swipes has fixed actions. Stage 2, choosing what each swipe does in settings (creating a settings page in picker, which has none), waits until Mac confirms the swipe itself works.

**1. Performer who is also the studio** (`scray-clean-name.js`, identical in all three repos).
- **Where it applies:** `cleanNameFrom` already drops the parent when it equals the studio. It now also drops the performers field when, after hyphenating and censoring, it equals the studio. So `lily-carter_lily-carter_…` becomes `lily-carter_…`.
- **Why all three files:** the rename modal's suggestion, Native's and manage-data's bulk rename all build from this one file. Files that already carry the doubled name become eligible for a clean rename again, which is how the rule is meant to work.
- **Checked** with node:
  - studio "Lily Carter", performer "Lily Carter" → `lily-carter_wmvf-full-low_1080.mp4`
  - Evil Angel / Anna Lee, Bea Ray unchanged
  - with a parent → `gamma_lily-carter_x.mp4`

**2. Row swipes** (`render.js` ROW SWIPE ACTIONS, `style.css`, identical in both apps).
- **Which lists:** rows in the main list (`#taggedVideosContainer`) and the random list (`#playlist`), including files inside an open folder group.
- **Not included:** history and the basket, whose panels have their own swipe-to-close gestures; folder group lines; the landscape-phone panel list; and desktop (touch only).
- **Revealing:** the row's line slides with the finger and a panel of buttons grows into the space it leaves. Swipe left gives `B ★` on the right; swipe right gives `S P` on the left. Past 40% of the buttons' width it stays open; less, it springs back. Dragging past the buttons, or on a side with none, meets resistance.
- **The buttons:** each runs the row's own handler, the specs `ensureListRowDetail` builds for the open row's button group (P is `_scrayPlaySpec`). B, ★, S and P therefore behave exactly like the open row's buttons, including P playing through that list's handler. B reads `−B` when the file is already basketed.
- **Closing:** tapping a button runs it, then the row goes back. Any touch elsewhere closes an open row. A tap on that same row only closes it, and doesn't open or play it (a capture-phase click swallow).
- **Staying out of the way:**
  - It only engages once a drag is clearly sideways (12px, and more horizontal than vertical), then stops the page scrolling. Rows get `touch-action: pan-y`.
  - A drag that starts vertical is never taken.
  - A touch starting within 24px of either screen edge is left to disguise.js's edge swipes for the history and basket panels.
  - Nothing happens in fullscreen, except during an FLS peek.
- **Tuning:** `SCRAY_SWIPE_ACTIONS` is the one table stage 2 will turn into a setting. The other ⚙️ values are button width, lock distance, open fraction and edge.

**Tested** in headless Chromium, touch emulation at 390×844, driving the real `render.js` `scrayBuildListRow` with stub button specs and the real `style.css`, using CDP touch events:
- **Swipe left:** 150px opened `B,★` at 136px; tapping B ran B and closed the row.
- **Swipe right:** 160px opened `S,P`.
- **Tap on the open row:** closed it without opening it.
- **Short swipe (30px):** sprang back.
- **Mostly vertical drag:** did nothing.
- **Plain tap:** still opened the row.
- **Swipe from the right edge:** ignored.
- **P after swiping right:** ran P and closed the row. No page errors.

### picker 13.178 / native 13.171 — stable: MPB played row always sits just above the player, pulled down too when it was higher up
<!-- 2026-09-16T19:39Z -->

**picker** — `staging - 13.178`: `player.js`, `VERSION`
**native** — `stg-native - 13.171`: `assets/web/player.js`, `assets/web/VERSION`

Mac confirmed 13.177 works, with one tweak. A played row that was already above the MPB player was left where it was, leaving a gap between it and the player. He wants it to always end up just above the player, from above as well as from below.

**Change** (`player.js` `scrayKeepPlayedRowAbovePlayer`, both apps).
- **Before:** each settle pass scrolled by `max(top moved since the tap, bottom − player top)`. That only ever lifted a row that was under the player.
- **Now:** it scrolls by `row bottom − player top`, so a row higher up the screen scrolls down onto the player's edge too.
- **Unchanged:** the rule for when it acts. The row has to be on screen at the moment of play, and unloaded, off-screen and folded rows are left alone. Touch or wheel still cancels.
- **Simpler code:** the captured start position isn't needed any more. Every pass re-aligns to the player, which also undoes the play path's own scroll-to-player calls.
- **Near the top of the page:** the browser can't scroll back far enough, so a row there stops as close as it can get.

**Tested** in headless Chromium with the 13.177 harness (player top edge at 544, a competing `scrollIntoView` at 300 ms):
- **Row below the player:** 612–663 → 493–544.
- **Row above the player:** 214–265, with the page scrolled 500px → 493–544.
- **Row near the top of the page:** stayed at 102–153, as there was no scroll to give back.
- **Off-screen row:** no scroll.

### picker 13.177 / native 13.170 — stable: MPB scrolls the played row to sit just above the player when it's on screen
<!-- 2026-09-16T19:32Z -->

**picker** — `staging - 13.177`: `player.js`, `VERSION`
**native** — `stg-native - 13.170`: `assets/web/player.js`, `assets/web/VERSION`

Mac's simplified version of the idea from 13.176: in MPB the docked player covers the row you tapped. Scroll just enough to lift that row above the player, but only when it came from the list or is already on screen. Nothing is revealed, and there's no segment view.

**How it works** (`player.js` `scrayKeepPlayedRowAbovePlayer`, identical in both apps).
- **Trigger:** called first thing in `playVideoInline`.
- **When it acts:** only in MPB, and only if the video's row in `#taggedVideosContainer` is laid out and on screen when the play is asked for. That covers a tap in the list, and X / R / next landing on a row you can see.
- **When it doesn't:** unloaded rows, rows scrolled off and files inside a closed folder group are left alone.
- **The scroll:** each pass keeps the row's top where it was, unless that leaves its bottom under the player's top edge. Then the row is lifted just clear. It measures the whole `li`, open details included, so a row that expands on tap still clears the player.
- **Why it captures first:** the row's position is taken before the play path runs, because the play path already scrolls the player into view in `playVideoInline` and in randomiser.js's X / R handlers. Holding the row's original top undoes those scrolls instead of chasing them.
- **Settle passes:** at 0 / 150 / 400 / 900 / 1600 / 2500 ms, because the dock appears and resizes while the video loads. They only act once `#inlineVideoContainer` is `bottom-docked`. A newer play, or any touch or wheel from Mac, stops them.

**Tested** in headless Chromium at 390×844 with the functions lifted from `player.js`, a fixed 300px docked player (top edge at 544) and 50px rows:
- **Covered row:** a row at 612–663 expanded to 250px after the tap, and a competing `scrollIntoView` ran at 300 ms. It ended at 293–544, directly above the player.
- **Clear row:** a row already clear at 255–306 stayed put, despite a 200px scroll during the play.
- **Off-screen row:** no scroll.
- **Touch:** a touch cancelled it.

### picker 13.176 / native 13.169 — stable: playing video's row green in the main list, a basketed one keeps a pink number
<!-- 2026-09-16T19:22Z -->

**picker** — `staging - 13.176`: `render.js`, `player.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.169`: `assets/web/render.js`, `assets/web/player.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac asked for the playing video to be highlighted green in the main list, wherever it is. If it's in the basket, its number should stay pink. He also asked for two bigger changes, which are not in this version and are waiting on his go-ahead:
1. In MPB, scroll the playing row to sit directly above the player.
2. In picker, show only the segment of the list around it, with pagination at the top as well.

**How it works** (`render.js` `scrayMarkPlayingRows`, identical in both apps).
- **Marking:** it reads `window.currentPlayingVideo` and adds `lc-playing` to every `li[data-video-id]` with that id in `#taggedVideosContainer` (and `#panelTaggedList`, the landscape-phone copy of the main list). If the row is a file inside a folder group, the group gets `lc-playing-group`, so the green shows while it's collapsed.
- **Every render:** it runs at the end of `updateBasketHighlights`, which every main-list render and basket change already calls, so rows loaded later by the pagination buttons come in marked.
- **Play and Stop:** `playVideoInline` calls it right after setting `currentPlayingVideo`, and Stop's full reset calls it after clearing it. The green follows every way a play starts (P, row tap, X, R, next and previous) and goes away on Stop.

**CSS** (`style.css`).
- **Colour:** green `#c8ecc9`, placed after the `basket-added` pink so it wins over it, and before `lc-selected` so a ticked row still shows as ticked.
- **Basketed:** the number cell of a playing row that's also basketed gets the pink background.

**Tested** in headless Chromium with picker's `style.css` and `scrayMarkPlayingRows` lifted from `render.js`, on stub rows (plain, basketed, and a file inside a collapsed group):
- **Play:** the playing row turned green and the others stayed clear.
- **Switch:** moving to a basketed row cleared the old one and made the new row green with a pink number.
- **Groups:** the group line went green when its file played.
- **Stop:** clearing `currentPlayingVideo` removed every mark.

### picker 13.173 / native 13.168 — test: wholesale Clear all clears every filter and the session excludes, keeps defaults, dark red
<!-- 2026-09-16T16:44Z -->

**picker** — `staging - 13.173`: `wholesale-mode.js`, `wholesale-mode.css`, `randomiser.js`, `VERSION`
**native** — `stg-native - 13.168`: `assets/web/randomiser.js`, `assets/web/VERSION`

(Native's change is a guard that does nothing there, since it has no wholesale mode. It keeps `randomiser.js` in step between the apps.)

Mac reported that Clear all still wasn't clearing both the pills outside the Exclude panel and the non-default excludes. For wholesale mode only, he asked for it to do exactly that, in dark red.

**Why it may have failed.** Not reproduced: the shared `scrayClearAllFilters` reads correctly (13.170). Two weak points were closed rather than guessed at:
- **Chained refreshes:** it clears through a chain of select `change` handlers, each running its own filter pass.
- **Defaults:** it kept them from `window.scrayDefaultExcludeTags` with exact matching only, and an empty list if start-up never recorded them. An empty list would clear the defaults too.
- **Colour:** in the bar, Clear all was the same bright red (`#f94144`) as the Exclude (n) pill beside it, so it was easy to tap the wrong one.

**Wholesale's own Clear all** (`wholesale-mode.js` wraps `scrayClearAllFilters`; outside the mode it hands straight to the original).
- **One pass:** every pill outside the Exclude panel is cleared, and so are the folder-name excludes except the default list. That covers tag includes and the level dropdowns, the studio / performer / stash tag / note includes and excludes, note keywords, search, score, orientation, and the stash and BM toggles.
- **No handler chain:** the dropdowns change through `'change.select2'`, then a single no-scroll refresh runs and the random list re-filters.
- **Defaults kept:** matched case-insensitively. If `scrayDefaultExcludeTags` was never recorded, the list is fetched from the server first, so a missing list can't clear the defaults.
- **Dark red:** `#8b0000` in the mode (`wholesale-mode.css`).
- **The Exclude panel's Clear All** (`randomiser.js`, `showExcludeTagsModal`): in wholesale mode it calls the same clear, is labelled "Clear all filters (keep defaults)" and is dark red. Outside the mode it still clears the session excludes only, as in 13.172.

**Tested** in headless Chromium with a harness copy of `wholesale-mode.js` and stub select2 selects:
- **Starting state:** excludes `x` (session) and `misc` (default, recorded as `Misc`); tag include `other` in `#tagFilterAllSelect`; studio exclude `twistys`; performer include `jane doe`.
- **After Clear all:** only `misc` left excluded. Everything else cleared, with one filter refresh and only `change.select2` triggers.

### picker 13.172 / native 13.167 — test: default and session excludes told apart in the exclude panel, its Clear All keeps defaults
<!-- 2026-09-16T16:36Z -->

**picker** — `staging - 13.172`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.167`: `assets/web/randomiser.js`, `assets/web/VERSION`

Mac asked for three things about folder-name (catalogue tag) excludes:
1. Default excludes told apart from ones added this session.
2. Clear all clearing the session ones and keeping the defaults.
3. The two coloured differently in the Exclude panel.

**Clear all in the pills bar** already did (2) as of picker 13.170 / native 13.166. It resets `#excludeTagSelect` to `window.scrayDefaultExcludeTags`.

**The Exclude panel** (`showExcludeTagsModal`, opened from the Exclude (n) pill, both apps).
- **Colours:** session excludes keep the usual red (`#f94144`) and are listed first. Defaults are slate (`#5a6b7d`) with a small "default" mark, set inline with `!important` to beat `.tag-selection-item-exclude`'s own `!important` red.
- **Legend:** a line under the title reads "Added this session (n)" and "Default (n)", and updates as pills are tapped.
- **Tapping a default** still stops excluding it for the session only. The tooltip says it stays on the default list.
- **The panel's own Clear All** used to empty the whole exclude list, defaults included. It now keeps the defaults, labelled "Clear All (keep defaults)" when there are any, and uses 13.170's no-scroll window.

**Question answered:** where the default excludes live and how they're managed.
- **Where:** the `exclude_tags` table in the SQLite database (columns `tag`, `added_at`), read and written through `api.php`'s `exclude_get` / `exclude_add` / `exclude_remove`.
- **Loading:** both apps read the list at start-up (`scray-exclude.js` `loadDefaultExcludeTags`).
- **The only UI:** the tag action modal. Tap a folder or bracket tag and choose "📊 Default Exclude (SQL)". On a tag already listed, the same button asks whether to remove it.
- **No list view:** there's no page listing the whole table. Browse's SQL console can query `exclude_tags`.

**Tested** in headless Chromium, with `showExcludeTagsModal` lifted out of `randomiser.js`, Picker's `style.css`, and defaults `misc` and `junk` plus session excludes `x` and `justroommates`:
- **Pills and legend:** session pills red, defaults slate with "default"; legend 2 / 2.
- **Clear All (keep defaults):** left `misc` and `junk` selected.

### picker 13.170 / native 13.166 — test: Clear all ignores the default excludes and keeps them, no scroll on Clear all
<!-- 2026-09-16T16:00Z -->

**picker** — `staging - 13.170`: `randomiser.js`, `scray-exclude.js`, `VERSION`
**native** — `stg-native - 13.166`: `assets/web/randomiser.js`, `assets/web/scray-exclude.js`, `assets/web/VERSION`

(Native 13.165 was not committed before this, so native's working tree carries both.)

Mac reported two problems with 13.169's Clear all:
1. It was always on screen. It should only show when filters are in place.
2. Tapping it scrolled the page.

**1. Always on screen.** The default exclude list (`scray-exclude.js`, the `exclude_tags` table) is applied to `#excludeTagSelect` at start-up. 13.169 counted every selected exclude tag, so the defaults alone kept the pill up.
- **Recording the defaults:** `loadDefaultExcludeTags` now keeps the list as `window.scrayDefaultExcludeTags`. `addTagToDefaultExcludeList` takes a removed tag out of it.
- **The gate:** the pills bar skips those tags when it counts excludes, so Clear all shows only for filters beyond the defaults.
- **What Clear all does now** (`scrayClearAllFilters`): it puts the exclude dropdown back to the default list instead of emptying it. The defaults are always on, and clearing them away was never what that pill was for. The big Clear button (`clearAllFilters`) is unchanged.

**2. The scroll.** `scrayClearAllFilters` triggers `change` on each tag dropdown, and each handler runs its own filter pass. `skipSearchScroll` is one-shot and read at the end of `filterDisplayedByFilename`, so the first pass to finish used it up and a later one scrolled to the results. It's the same race 13.168 removed from the wholesale name taps.
- **No-scroll window:** the dropdown handlers still run, since they re-widen the cascaded option lists. Clear all now sets `window.scraySuppressScrollUntil` 1.5s ahead, and `filterDisplayedByFilename` treats that window like `skipSearchScroll`, so none of the passes it starts can scroll.
- **Also set:** `skipPanelAutoOpen`.

**Tested** in headless Chromium, with the pills function lifted out of `randomiser.js` and stub filter sets:
- **Two defaults excluded and nothing else:** `Score`, `Exclude (2)`, no Clear all.
- **Plus one tag excluded:** `✕ Clear all` appears, with `Exclude (3)`.
- **Defaults plus one studio excluded:** `− twistys`, then `✕ Clear all`.
- **Syntax:** `node --check` passes on all changed files.
- **Not tested:** the scroll window in a browser.

### picker 13.169 / native 13.165 — test: Clear all pill whenever any filter is on
<!-- 2026-09-16T15:50Z -->

**picker** — `staging - 13.169`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.165`: `assets/web/randomiser.js`, `assets/web/VERSION`

(Mac confirmed picker 13.168's wholesale name taps work.)

Mac asked for a clear button with the pills.

**Why it was missing.** `✕ Clear all` shared the Intersect / Additive switch's gate, `scrayTotalFilterTerms() > 1`. That counts includes only: catalogue tags, facet includes and note keywords. So it stayed hidden with a single include, and with any number of excludes. Excludes are what wholesale mode's name taps make first.

**The fix** (`updateFloatingTagPillsFromCommon`, both apps).
- **New gate:** Clear all has its own, and shows when includes plus excludes come to at least one. Excludes are the facet exclude sets plus `#excludeTagSelect`'s selection.
- **Unchanged:** the Intersect switch keeps the two-include gate, since it only means something with two. The pill's position and its action (`scrayClearAllFilters`, which clears everything) are the same.
- **Wholesale:** in Picker, the random list re-filters after Clear all through 13.166's `scrayRefreshFilters` wrapper.

**Question answered:** why some excludes sit inside the grey **Exclude (n)** pill while others show on their own.
- **Two different exclude lists:** a folder name (catalogue tag, e.g. from a file with no stash match) goes into `#excludeTagSelect`. The bar has always consolidated those into one Exclude (n) pill with its modal behind it.
- **Stash studios and performers** are facet excludes. Those have always had one red "− name" pill each (13.114).

**Tested** in headless Chromium, with the pills function lifted out of `randomiser.js` and stub filter sets:
- **Nothing on:** no Clear all.
- **One studio exclude:** `− twistys`, then `✕ Clear all`.
- **Plus a tag exclude:** the same, plus `Exclude (1)`.
- **One include:** `web`, then `✕ Clear all`, with no Intersect switch.
- **Two includes:** `∪ Additive`, then `✕ Clear all`.
- **Syntax:** `node --check` passes on both files.

### browse 13.69 / picker 13.165 / native 13.164 — test: Google on every Stash nav scene, stash names survive a rename, Refresh Data refreshes stash names
<!-- 2026-09-16T14:37Z -->

**browse** — `staging-browse - 13.69`: `api.php`, `VERSION.txt`
**picker** — `staging - 13.165`: `scray-stash-nav.js`, `scray-config.js`, `file-operations.js`, `excel-sheets.js`, `VERSION`
**native** — `stg-native - 13.164`: `assets/web/scray-stash-nav.js`, `assets/web/scray-config.js`, `assets/web/file-operations.js`, `assets/web/db.js`, `assets/web/VERSION`

Mac asked for two things:
1. A Google search on every scene listed in the Stash nav, in search results and on performer profiles.
2. Newly stash-matched files were still showing their path instead of studio / performers, in both apps, and Refresh Data didn't fix it. Names should update as soon as a file is matched.

**1. Google on every scene card** (`scray-stash-nav.js`). A **Google ↗** button sits after StashDB ↗ in each card's footer. It searches the title as an exact phrase, then the studio and up to two performers, e.g. `"Busted my stepsister taking a shower" just_roommates Sarah`. It opens through `openExternal`, the same as the other links, so in Native it opens in the app's browser.

**2. Names falling back to the path.** Not reproduced against the live server: the device shell can't reach macnguyen.com. The cause below was found by reading the code, and fits both symptoms, including Refresh Data not helping.
- **How names work:** the list names come from `stash_names`, a table keyed by **video_key**. It's signature-gated on the COUNT and MAX(updated_at) of `stash_matches`, `stash_scenes`, `stash_performers`, `stash_tags` and `stash_overrides`. The client keeps its copy in localStorage and only re-downloads when that signature moves.
- **What a rename does:** `scrayRekeyRows` is shared by `rename_file` (Native) and `rekey` (Picker's OneDrive rename). It moves the file's `stash_matches` and `stash_overrides` rows to the new key, but changed neither count nor updated_at.
- **So after a rename:** the signature stayed the same, and every client kept a name table with the row under the OLD key. The renamed file had no name row and was drawn from its path.
- **Why it stuck:** Refresh Data didn't call `stash_names` at all, and the periodic refreshes were told "unchanged". The file stayed on its path until some unrelated match moved the signature.
- **Why it started now:** 13.161's rename-after-match made "match, then rename" the normal flow, so almost every newly matched file hit this straight away.

Fixes:
- **Server** (`api.php`):
  - `scrayRekeyRows` now stamps `updated_at` on the `stash_matches` / `stash_overrides` rows it moves.
  - The `stash_names` and `stash_state` signatures gained `|r<MAX(sync_log.id) for field video_key>`, the latest rename, so any rename moves them.
  - The signature format change also re-sends the full table to every client once, which repairs files already renamed before this deploy.
- **Immediate, in the apps** (`scray-config.js`, `file-operations.js`, both apps):
  - `scrayStashNames.rekey(from, to)` copies a row to the new key. It's copied, not moved, since a phone-only rename leaves the catalogue key where it was.
  - `showRenameModal` records the key before renaming. Straight after `renameFile` it copies the name row across, then forces `scrayStashNames.refresh(true)` and `scrayLoadStashState(true)`.
  - In Native, a phone-only rename keeps the same key and copies nothing. The existing `refreshAllLists` that follows repaints with the name.
- **Refresh Data** (`refreshAfterDbPull`: `db.js` in Native, `excel-sheets.js` in Picker) now also forces the stash names and S-button state before repainting.
- **Refresh race** (`scray-config.js`): a forced refresh that found one already in flight used to return that one's answer. If the running request left before the match or rename being saved, the new name was missed until the next trigger. A forced refresh now waits for it and then asks again.

**Tested:**
- **Server:** `php -l` is clean. On an in-memory SQLite with `scrayRekeyRows` extracted from `api.php`, a rekey moved both signatures: `stash_names` from `…|r0` to a new updated_at and `|r1`, `stash_state` likewise. The moved row carried the new key and timestamp.
- **Headless Chromium, `scray-config.js`:** two forced refreshes started together made two `stash_names` calls, and the second result landed. `rekey` gave the renamed key the scene parts.
- **Headless Chromium, Native `file-operations.js`, mocked:** Rename everywhere called `rekey('old name.mp4', 'new name.mp4')` plus a forced refresh. A phone-only rename kept the same key.
- **Scene cards:** carry the Google URLs shown above.
- **Syntax:** `node --check` passes on all changed JS.

### picker 13.164 / native 13.163 — test: rename everywhere as a checkbox, suggested name without focus, Unblur all
<!-- 2026-09-16T14:18Z -->

**picker** — `staging - 13.164`: `file-operations.js`, `scray-stash-nav.js`, `VERSION`
**native** — `stg-native - 13.163`: `assets/web/file-operations.js`, `assets/web/scray-stash-nav.js`, `assets/web/VERSION`

(Native 13.162 was not committed before this, so native's working tree carries both.)

Mac asked for three things:
1. The rename question was still landing below the rename modal after a match. Put "everywhere or this phone only" in the rename modal itself, as a checkbox ticked by default, with the relevant details.
2. "Use suggested" / "Use without parent" should fill the name without activating the text box. The box should only wake when tapped.
3. An Unblur all option at the top of the Stash nav.

**1. Rename everywhere checkbox** (`showRenameModal`, native only; Picker never asked this question).
- **Where:** a blue box above Rename / Cancel, with the same look as the delete modal's "Also delete from OneDrive".
- **When it appears:** under the same condition `renameFile` uses before handing off to `scrayRenameLocal`: a phone file (`isLocalVideo`) that is also in the catalogue.
- **The note under it** changes with the box:
  - **Ticked:** the file is also in the catalogue. It renames the phone file, every OneDrive copy and the catalogue row (score, bookmarks, stash match and variants go with it). If the server refuses, nothing is renamed.
  - **Unticked:** this phone only. OneDrive and the catalogue keep the old name, and the difference turns up in the ✎ names list.
  - **Offline:** the box starts unticked and disabled, and the note says everywhere needs a connection.
- **On Rename:** `renameFile(video, name, { scope: 'everywhere' | 'phone' })`. `renameLocal` already skips `askScope` when a scope is passed, so no second modal is ever opened from here.
- **`askScope` stays:** the ✎ names list's batch renames still use it.
- **Why the modal was dropped:** 13.162's z-index on the question wasn't enough on device. With the question in the same sheet, the layering is gone.

**2. Suggested name** (`showRenameModal`'s `fill`, both apps). It no longer calls `input.focus()` / `setSelectionRange`. The name goes into the box and the word selector repaints, and the keyboard only comes up when you tap into the box.

**3. Unblur all** (`scray-stash-nav.js`).
- **Where:** in the search view, a 👁 Unblur all button at the end of the Search / ▶ / de-Camel / Filename row. In a performer view, it's in its own row above the profile.
- **What it does:** it reveals every cover and portrait at once and becomes 🙈 Blur all. The setting survives repaints, sorting, Load more and moving between views, so a newly drawn card arrives already unblurred.
- **Single covers:** tapping one still toggles just that one. Switching all resets any half-counted three-tap on a cover.

**Tested** in headless Chromium, native files, mocked:
- **Checkbox:** a local, catalogued file shows it ticked with the everywhere note. Unticking changes the note. Rename calls `scrayRenameLocal` with `{scope: 'phone'}`, and no `#scrayRenameScope` modal appears. A OneDrive-only file shows no checkbox.
- **Use suggested:** fills "Kari Sweets - Kari n Manna" and leaves focus on the button, not the input.
- **Unblur all:** reveals 3 of 3 covers, stays revealed after a sort repaint, and a performer view opens with 26 of 26 revealed. Blur all hides them again.
- **Syntax:** `node --check` passes on both apps' changed JS.

### picker 13.163 / native 13.162 — test: Stash nav path tags, preview and Google link, performer name choice, rename question on top
<!-- 2026-09-16T14:06Z -->

**picker** — `staging - 13.163`: `scray-stash-nav.js`, `file-operations.js`, `ui.js`, `VERSION`
**native** — `stg-native - 13.162`: `assets/web/scray-stash-nav.js`, `assets/web/file-operations.js`, `assets/web/ui.js`, `assets/web/scray-rename.js`, `assets/web/VERSION`

(Follows picker 13.162 / native 13.161 / browse 13.68, which are still test. No server change.)

Mac asked for six things:
1. After a match, the "Everywhere / This phone only" question was hidden behind the rename modal.
2. In the Stash nav, the file's path tags directly under the words box, tap to add to the search.
3. A slightly smaller font in that box.
4. A ▶ next to Search to preview the file, in the same player wholesale mode previews with.
5. Tapping a purple performer name should ask: filter as a tag, or search the performer in the Stash nav. It used to filter straight away.
6. A Google search link next to the name on a performer's profile, opening in the app's browser.

**1. Rename question** (`scray-rename.js`, native only). `askScope`'s modal is now z-index 2147483647.
- **Why it was hidden:** 13.161 raised the rename modal to the top layer so it would clear the Stash modal. The question stayed at the class default, 2147483000, underneath.
- **Why this works:** the question is appended after the rename modal, so at the same z-index it stacks on top.
- **Picker:** has no scope question, so no change there.

**2. Path tags** (`scray-stash-nav.js`). This is `video.tags` plus `video.bracketTags`, de-duplicated case-insensitively. `yet-to-upload` is left out.
- **Pills:** blue, between the box and the buttons.
- **A tap** adds the tag to the end of the box, or takes it out if it's already there as a whole word. Pills are green while their tag is in the box, and repaint as you type.
- **No automatic search,** so several can be picked first.

**3. Font.** The box is 14px, down from 16px, with slightly less padding. Both apps' viewports have `maximum-scale=1`, so iOS doesn't zoom on focus below 16px.

**4. ▶ preview** (`scrayStashNav.preview` / `endPreview`). Wholesale's popup lives in `wholesale-mode.js` / `.css`, which Native doesn't have. So the same approach is rebuilt in the shared nav file, with its own CSS injected once.
- **Same player:** it's still the app's own player. `inlineVideoPlayer.play(video, null, null, startAt, { preview: true })` starts it a quarter of the way in, like wholesale. It records no history, view or watched time.
- **Floated:** the player floats over a dim backdrop. It uses `.float-player`, which `computeBottomDock` already releases the dock for, under a new `body.ssn-pv-open`, so wholesale's own `ws-float-open` rules are never involved.
- **The Stash modal** is hidden (`display:none`) while the preview plays. ↩ Back to Stash, or a tap on the backdrop, stops the preview and brings the modal back as it was.
- **File already in the player:** this is the usual case from the S circle. It isn't restarted as a preview, which would lose your place. The modal steps aside, playback resumes if paused, and a ↩ Back to Stash pill at the top pauses it again and returns.
- **In fullscreen:** the popup CSS doesn't apply (same guard as wholesale), so the pill is used there too.

**5. Performer names in list rows** (`ui.js` `createClickablePath` chip, both apps). A performer chip now calls `scrayPerformerChoice(video, name)`, a small top-layer modal:
- **Filter as a tag:** reads **Remove from filter** when the name is already in the filter, and falls back to `scrayAddSearchTerm` as before.
- **Search in Stash nav:** opens that file's Stash modal. `showStashModal` gained `openOpts.performer`, and after the first lookup it goes straight to the performer's profile, with the matched scene id for the name lookup.
- **Studio chips** still filter on the first tap.

**6. Google link.** A small **Google ↗** after the name, and after any disambiguation, on the profile. It searches `"Name"` as an exact phrase and goes through `openExternal`: ScrayBrowser in Native, `scraynative://newtab` from Picker in the app's browser, a new tab elsewhere.

**Tested** in headless Chromium, native files, API and player mocked:
- **Path tags:** show karisweets / web / 2NGM / 21n. A tap toggles the tag in and out of the box and the green state follows. The box computes to 14px.
- **▶ preview:** calls `play` with `startAt` 47.75 (25% of 3:11) and `{preview:true}`. The modal is hidden and the player is fixed with `float-player`. Back to Stash stops it and restores the modal and body class.
- **File already playing:** no `play` call, the pill shows, and no stop on return.
- **Google link:** `https://www.google.com/search?q=%22Sarah%22`.
- **Performer choice:** Filter adds the facet. Search in Stash nav opens the modal onto the profile.
- **Syntax:** `node --check` passes on all changed JS.
- **Not tested:** the float over the real player and dock on a phone, and the rename question stacking on device.

### browse 13.68 / picker 13.162 / native 13.161 — test: in-modal Stash search and performer profiles, autocomplete fix, rename after match
<!-- 2026-09-16T13:37Z -->

**browse** — `staging-browse - 13.68`: `api.php`, `VERSION.txt`
**picker** — `staging - 13.162`: `scray-stash-nav.js` (new), `file-operations.js`, `scray-stash-edit.js`, `index.php`, `VERSION`
**native** — `stg-native - 13.161`: `assets/web/scray-stash-nav.js` (new), `assets/web/file-operations.js`, `assets/web/scray-stash-edit.js`, `assets/web/index.html`, `assets/web/VERSION`

(native 13.160 was still marked test when this started.)

Mac asked for six things in the Stash modal:
1. The **Filename** button searches just the words: CamelCase split, and separators that aren't spaces turned into spaces.
2. A Stash navigator inside the modal, because stashdb.org is hard to use on a phone.
3. Search results like bulk-stash's filename search, adapted for the apps. The list should be longer, and the words refinable in the same view.
4. In "Enter details by hand", the autocomplete list was covering the field being typed into.
5. A performer name should open that performer's StashDB profile, in the navigator.
6. Once an unmatched file is matched, the rename modal should open.

**Server: `stash_nav`** (`api.php`). A new read-only action. It writes nothing locally and sends StashDB queries only, so, like `stash_scene`, it isn't added to `SCRAY_PRIVILEGED`.
- **`op: search`:** `searchScene` with a limit of 40. `stash_fn_search` wasn't reused because it replaces a file's stored proposals, and browsing shouldn't touch those.
- **`op: performer`:** `findPerformer`, then `queryScenes` filtered to that performer, newest first, 25 to a page.
- **Name to id:** the catalogue stores performer names only, so a chip has no id. The server looks the name up in that scene's own credits first (name, "as" credit or alias), which gets exactly that person. Only then does it fall back to `searchPerformer`: an exact name or alias match, otherwise the first result.
- **Fallbacks:** every query has fallback selections, richest first, like the existing search. A field StashDB rejects gives a thinner card rather than an error. A profile whose scene list fails still shows, with a note.
- **Scoring:** every scene is scored with `scrayStashScore`, bulk-stash's scorer, when the file is catalogued. The apps send the file's own cleaned words as `score_term`. Confidence then describes the file, not whatever was last typed into the search box.

**Navigator** (`scray-stash-nav.js`, identical in both apps). It borrows the modal's body, footer and heading the way the details editor does.
- **Search view:** a sticky words box with Search, de-Camel and Filename. Under it, the result count, a stashdb.org link and a **Best match / StashDB order** toggle.
- **Cards:** a blurred thumbnail (three taps to reveal, like the modal's cover) and title, studio · date · code, and confidence. Also file length, scene length, difference (same 3% / 5% colour bands as bulk-stash) and cast shape. Performer chips, a fold-out with tags, synopsis and why-this-score, then **Accept & submit** and **StashDB ↗**.
- **Performer view:** a portrait (blurred, the widest image taller than it is wide), name, disambiguation, gender, age, birth date, country, aliases. Facts for ethnicity, height, measurements, career and scene count. **Filter by this performer**, which follows the live filter like the modal chips, plus a stashdb.org link. Then their scenes with the same cards, **Best match / Newest**, and **Load more**. Any performer chip on any card opens their view.
- **Back** walks the views. The last Back is labelled "Back to lookup" and puts the lookup panel back exactly as it was, with the typed words kept.
- **Accept** is a two-tap confirm, not `confirm()`, for the same FLS / iOS reasons as the editor. It calls `stash_submit`, the route the pasted URL already used, so the match is recorded as `manual`.
- **Offered only on an unmatched file with a fingerprint.** On a matched scene the performer profile has no Accept buttons.

**Modal wiring** (`file-operations.js`, both apps).
- **Filename:** uses `scrayStashNav.words()`. It drops the extension, turns every non-letter, non-digit, non-apostrophe run into a space, splits CamelCase, and drops WxH, 720p / 4k, fps and kbps. Example: "Busted my Stepsister taking a Shower_just_roommates_720p.mp4" becomes "Busted my Stepsister taking a Shower just roommates".
- **Search and Filename** both open the navigator now. Return in the words box does Search.
- **Performer chip menu:** "Open on StashDB" (a site search in the browser) is replaced by **View performer profile**. It passes the matched scene id for the name lookup.
- **Submit refactor:** the URL Submit button and the navigator's Accept share `attachScene` / `afterAttach`. That means reload, then `scrayStashNames.refresh(true)` and `scrayLoadStashState(true)`, then the rename offer.
- **Submit note:** a note like "stored locally, StashDB refused the fingerprint" used to be written into the panel that the reload then replaced. It now shows once on the reloaded panel.

**Rename after match.** `offerRename()` opens `showRenameModal` on top of the Stash modal, which stays open underneath with the timestamps.
- **When:** only when the file went from unmatched to matched. That covers Accept, a pasted URL, and details entered by hand for a file with no match (Save creates a `manual:` scene). Corrections to an existing match don't trigger it.
- **Order:** it runs after the names refresh, so **Use suggested** already has the new stash name.
- **Layering:** Native's `showRenameModal` gained an `opts.zIndex`, because the Stash modal sits at 2147483647 and the rename landed underneath. Picker's rename modal already sets that z-index itself, and it's appended later, so it stacks on top without a change.

**Autocomplete** (`scray-stash-edit.js`, identical in both apps).
- **Cause:** the list was `position: fixed`, placed from the input's `getBoundingClientRect`. With the iOS keyboard up, those measurements and fixed positioning disagree by however far the visual viewport has scrolled, so the list was drawn about one field too high, over the box being typed in.
- **Fix:** the list now sits in the form, straight after the input, so it can't cover the box and pushes the fields below down instead.
- **Height:** 40% of the visible height, clamped to 120–260px.
- **Scrolling:** when it first opens under a box, the form scrolls so the field's label sits at the top of the body. That offset comes from the difference between two bounding rects, so the keyboard's viewport shift cancels out.
- **Closing:** a tap outside now closes the list on `click` rather than `pointerdown`. Collapsing an in-flow list at pointerdown moved whatever was under the finger, and the tap landed on a different field.

**Tested:**
- **Headless Chromium** at 390×844, both apps' `file-operations.js`, API mocked:
  - Filename fills "Busted my Stepsister taking a Shower just roommates" and opens the search view. Cards sort by confidence, and the toggle restores StashDB order.
  - A performer chip opens the profile with 25 scenes, and Load more takes it to 50 of 60. A chip without an id sends name plus scene id. Back, then Back again, returns to the search view and then the lookup panel.
  - Accept asks twice, calls `stash_submit`, reloads the matched panel with the note, and opens the rename modal on top.
  - Hand-entered details on an unmatched file open the rename modal after Save.
  - The matched-scene chip menu opens the profile with the scene id and no Accept buttons.
  - With the viewport cut to 460px high, the studio list renders directly under its input (input bottom 152, list top 155).
- **`stash_nav` PHP:** run against an in-memory SQLite and a stubbed `scrayStashdbPost`. Tested: search with the fallback selection, name-to-id through the scene credits and through `searchPerformer`, the profile fallback selection, portrait choice, and `queryScenes` paging variables. `php -l` is clean on `api.php`.
- **Syntax:** `node --check` passes on all changed JS.
- **Not tested:** the real StashDB schema for the new queries (`findPerformer`, `searchPerformer`, `queryScenes`), and the iOS keyboard itself.

### picker 13.161 / native 13.159 — test: smaller READY at the top, FLS left-third double taps, OneDrive free space
<!-- 2026-09-16T13:30Z -->

**picker** — `staging - 13.161`: `scray-config.js`, `player.js`, `style.css`, `randomiser.js`, `VERSION`
**native** — `stg-native - 13.159`: `assets/web/scray-config.js`, `assets/web/player.js`, `assets/web/style.css`, `assets/web/VERSION`

(browse 13.67 / picker 13.160 / native 13.158 were confirmed and committed as stable before this.)

Mac asked for three things:
1. The READY signal moved to the top of the page and made smaller.
2. In FLS, a double tap in the bottom half of the zone left of the leftmost guideline switches to MPFS.
3. In Picker, the total OneDrive free space across the connected accounts, from the same API data browse.html's storage panel uses, shown where Native shows the phone's free space: after "Total size" on the stats line above the list.

For (2), Mac chose that next bookmark moves from a triple tap anywhere in the left third to a **double tap in its top half**.

**1. READY** (`scray-config.js`, both apps). The toast is now a small pill at the top centre (`safe-area-inset-top + 8px`) instead of a large card mid-screen.
- **Size:** 0.85rem, 5px × 12px padding, fully rounded, with a lighter shadow.
- **Text:** one line, "✅ READY · start-up finished in 3.0s".
- **Motion:** it drops in 6px and fades, instead of scaling.
- **Unchanged:** the colour, the dwell time and the timing logic.

**2. FLS left third** (`player.js`, both apps). This covers the landscape branch of `handleDoubleTap`, the zone left of the first guideline.
- **Top half** (as seen in landscape; the tap is already remapped for FLS): `scrayNextBookmark()`, the same call the triple tap made.
- **Bottom half:** `toggleManualRotation()`. While fullscreen is on, that resets the rotation and leaves plain portrait fullscreen, the same as the rotate button. It is guarded on `manualRotationActive`, so real device landscape does nothing there.
- **Triple tap retired:** the triple-tap tracker's FLS zone is now `null`. A triple would have had to wait out the double, and single taps in the left third toggle the controls again like everywhere else. One-finger zoom (tap, then drag) is unaffected, since a double tap never moves.
- **Guide:** a new `.fls-tap-split` draws a horizontal line across the left third at half height (FLS only), matching the other guides.

**3. OneDrive free space** (`randomiser.js`, picker). `updateVideoStats` now reads "Items: N | Total size: X | OneDrive 1.86 TB free".
- **The figure:** `graph_quota` (browse's call), with `remaining` summed over the accounts that answered, using browse's fallback of total minus used.
- **A failed account** isn't counted, and marks the figure with `*`. The line's tooltip lists each account's free space and says how many couldn't be read.
- **Doesn't slow the line:** it renders at once with the cached figure, and fills in when the call lands, but only if a newer render hasn't replaced the line.
- **Cached for 5 minutes, one request at a time:** `graph_quota` makes a Graph call per account.
- **Waits out READY:** the first fetch holds while `scrayBoot` is watching start-up or a folder refresh, polling every second for up to 2 minutes. READY is timed off network quiet, and a Graph round per account would otherwise push it back.

**Tested** in headless Chromium:
- **READY:** a pill at the top (y 8, 28px tall, 222px wide at 390px) reading "✅ READY · start-up finished in 3.0s".
- **Stats line:** renders first without the OneDrive part, then fills in "OneDrive 1.40 TB free*" with the per-account tooltip (two accounts read, one failed). A second render reuses the cache with no second request.
- **Not headless-tested:** the FLS double taps. The branch was checked by reading it, and both copies match.
- **Syntax:** `node --check` passes on all changed JS.

### browse 13.67 / picker 13.160 / native 13.158 — test: S circle, delete everywhere, rename without parent, Jira quick send
<!-- 2026-09-16T12:40Z -->

**browse** — `staging-browse - 13.67`: `api.php`, `scray-clean-name.js`, `VERSION.txt`
**picker** — `staging - 13.160`: `player.js`, `file-operations.js`, `style.css`, `scray-clean-name.js`, `scray-bugreport.js`, `VERSION`
**native** — `stg-native - 13.158`: `assets/web/player.js`, `assets/web/file-operations.js`, `assets/web/style.css`, `assets/web/scray-clean-name.js`, `assets/web/scray-bugreport.js`, `assets/web/VERSION`

Mac asked for five things:
1. An **S** (stash) circle to the left of Xt in FLS and MPFS.
2. In Native's delete modal, an option to also delete everywhere, including OneDrive, still asked first. In Picker, the same for a file that is also on the phone.
3. The rename modal's "Use suggested" split into **Use suggested** and **Use without parent**, when there's a parent.
4. The Jira modal ready to type into when it opens, with Return after the summary sending the ticket.
5. (Added mid-way.) A third Jira button, "Send and add another", and "Send to Jira" shortened to "Send".

Mac's choices on (2):
- **Picker offers the phone delete only inside Native's in-app browser.** Elsewhere the modal just notes the file is on the phone. There is no queue for Native to act on later.
- **The option is a tick box,** and Delete reads "Delete everywhere" while it's ticked.

**1. S circle** (`player.js`, both apps). `attachFrameStepButtons` puts a `plyr-frame-stash` circle first in the pause-menu group, before X^n / X^T. It opens `showStashModal(currentPlayingVideo)`, the same modal as the now-playing strip's S, which is behind "..." in fullscreen, and it has the modal circles' tap handling. The stash modal already sits at the top z-index, so it opens over the player.
- **Width:** nine circles. In MPFS (portrait query: 34px + 5px gaps) that's 346px, from 20px off the right edge, so it clears a 375pt phone. In FLS it's 346px from `right: 170px`. Checked in Chromium at 390px: the row runs 34→380.

**2. Delete everywhere.**
- **browse — new `api.php` action `delete_file { video_key, device }`.** The phone has no Graph token, the same reason `rename_file` exists.
  - **Which copies:** the same rule as `rename_file`: `file_instances` first, and `videos.one_drive_id` only when no instance row exists and no other row's copy holds that id.
  - **Deleting:** each copy gets a Graph `DELETE /me/drive/items/{id}` with its account's token, sending it to that account's recycle bin. A 404 counts as already gone.
  - **When all copies are done:** one transaction forgets their `onedrive` instance rows (phone instances stay), tombstones the row (`deleted = 1`, `offline = 0`, seq bump) and logs it to `sync_log`. It answers `{ onedrive_deleted, gone, head }`.
  - **A copy failing part way:** a DELETE can't be undone from here, so the copies already deleted are forgotten, the row is left live, and the 502 says how many went ("1 copy was already deleted (in the recycle bin); the catalogue row was kept"). If the first copy fails, it says "nothing was deleted".
  - **No copy on record:** the row is still tombstoned, and the answer is `onedrive_deleted: 0`.
  - **Access:** not in `SCRAY_PRIVILEGED`, like `rename_file`, because Native needs it with the device key. **Trade-off to be aware of:** anyone holding the bundled key can now send a catalogue file's OneDrive copies to the recycle bin (recoverable there), where before they could only rename them.
- **native — `showDeleteModal`.** A phone file that is in the catalogue (`isLocalVideo && inCatalogue === true`) gets the tick box **Also delete from OneDrive**, with the note: every OneDrive copy to the Recycle bin, out of the catalogue, needs a connection.
  - **Ticked,** it runs the new `scrayDeleteEverywhere(video)`: `delete_file` with `videoKey` (the server's key for a matched row) first, then `deleteLocalFile`, which still passes `localOnly`, since the server has already tombstoned.
  - **A server refusal** throws before the phone file is touched, and the modal stays open. An old server gets "The server needs updating first (browse 13.67's api.php)".
  - **The done message** is still the modal's alert: "Deleted everywhere … Phone, OneDrive (2 copies, in the Recycle bin) and the catalogue", or "Phone and the catalogue - no OneDrive copy was on record".
  - **Not changed:** phone files not in the catalogue, and catalogue rows that aren't on the phone.
- **picker — `showDeleteModal`.** For a file flagged offline (`scrayIsOffline`), the modal fills in a row once it is up:
  - **Inside Native's browser** (`scrayLocalPlay.available()`): it reads the phone folder if the cached read is stale, then either shows **Also delete from the phone** ("deleted for good - there is no recycle bin there"), or "marked as on the phone, but the file wasn't found there".
  - **Anywhere else:** "Also on the phone - open Picker inside Native to delete it from there too."
  - **Ticked:** OneDrive (the existing `deleteFile`, recycle bin and tombstone) goes first, then `ScrayBridge.deleteFile(path)`. The order is deliberate: the phone copy can't come back, so a OneDrive failure must leave it alone.
  - **After the phone delete:** a "not found" still counts as done, as checkout treats it. Then `scrayMarkOffline({ off: [key] })` runs and the local-play map is invalidated.
  - **If the phone delete fails,** the message says "Deleted from OneDrive, but not from the phone: …".
- **Both apps:** if Delete fails, the button goes back to "Delete everywhere" or "Delete" to match the tick box. Styles are in `.scray-delete-everywhere`.

**3. Use without parent.** `scray-clean-name.js`, still identical in all three repos:
- `cleanNameParts(video, { noParent })` builds the name with the parent field blank.
- `window.scrayCleanNameNoParent(video)` returns that name, or null when the full suggestion has no parent in it (none filed, or the studio is its own parent).

In `showRenameModal` (both apps):
- **The second button** (`rename-suggest-btn-alt`, outlined purple) shows only when the no-parent name differs from the file's current name and from the full suggestion.
- **The row** now shows when either name is on offer, so a file already carrying the full name still gets **Use without parent**.
- **Filling:** both buttons fill the box the same way, and the name line changes to whichever was last used.

**4 and 5. Jira modal** (`scray-bugreport.js`, both apps).
- **Keyboard on opening.** The old 50ms delayed focus never raised iOS's keyboard, because the snapshot is awaited first and the tap gesture has ended by the time Summary exists. Now `openModal` focuses a hidden 1px input synchronously, inside the tap. Once the panel is built, it moves focus to Summary and removes the stand-in; moving focus between fields keeps the keyboard up. `close()` removes the stand-in too.
- **Return:** Summary has `enterkeyhint="send"`, and Return in it calls `send(false)`. An empty summary still gets "A summary is required." What happened? keeps Return for new lines.
- **Buttons:** Cancel, **Send**, **Send and add another** (a little wider).
  - **Send and add another** focuses Summary inside the tap, then files the ticket. On success it empties Summary, What happened? and the screenshot, and keeps the type and the attach tick. The status reads "Filed as SO-123. Next one:".
  - **During filing** both send buttons are disabled.

**Tested**, all in headless Chromium unless stated; `node --check` passes on every changed JS file.
- **delete_file:** `php -l` passes, plus a harness that runs the real `delete_file` case against in-memory SQLite with Graph stubbed:
  - Two copies: 2 DELETEs, row tombstoned with `offline` 0, the onedrive instances forgotten and the phone one kept, 3 `sync_log` lines.
  - One 404: counted as gone and still tombstoned.
  - Second copy 403: a 502 saying 1 copy was already deleted; row live; the failed copy's instance kept.
  - First copy 500: "nothing was deleted".
  - The `videos.one_drive_id` fallback deletes that id, and a row with no copy is still tombstoned.
  - A missing, already-deleted or blank key is refused.
- **Jira** (both apps, touch emulation, opened by a tap on a Jira Report button):
  - Summary is focused on open, with no stand-in left behind. Buttons read Cancel / Send / Send and add another.
  - Send and add another files the ticket with its details, empties both fields, keeps the panel open and keeps Summary focused.
  - Typing and pressing Enter files the second ticket and closes the panel. Enter on an empty summary is refused.
- **Rename** (both apps):
  - With a parent: the full name plus both buttons, and each fills the box and the name line.
  - No parent, or the studio as its own parent: only Use suggested.
  - Already named in full: only Use without parent. Already named without the parent: only Use suggested.
- **Delete, picker:**
  - Not offline: no row.
  - Offline inside Native: the tick box appears, and ticking relabels Delete. The run goes OneDrive → phone → invalidate → mark off.
  - Unticked: OneDrive only.
  - Phone failure: the partial message. OneDrive failure: the phone is untouched and the modal stays open.
  - A file not found on the phone, and a file opened outside Native, each get their note.
- **Delete, native:**
  - A phone file in the catalogue gets the tick box. Ticked: `delete_file` with its videoKey, then the phone delete, then the "2 copies" message. Unticked: the plain delete.
  - A server 502 or an old server leaves the phone file untouched, with a clear message. A zero-copy answer gets the no-copy wording.
  - Not in the catalogue, or a cloud row: no box.
- **S circle** (both apps): nine circles with S first; a tap opens the stash modal for the current video.

### picker 13.159 / native 13.157 — test: holding search clears it without asking
<!-- 2026-09-16T12:00Z -->

**picker** — `staging - 13.159`: `ui.js`, `scray-config.js`, `VERSION`
**native** — `stg-native - 13.157`: `assets/web/ui.js`, `assets/web/scray-config.js`, `assets/web/VERSION`

**Correction to 13.158 / 13.156.** Mac's "show confirmation" for hold-to-clear meant a done message, like the score confirmation. It didn't mean an "are you sure?" prompt.

- **Holding the search button:** after 600ms with a term in place, it now clears straight away. It's the same clear as the pill's ×, including its "Filter cleared" tooltip by the button. The click that ends the hold is still swallowed, and a hold with no term is still just a tap.
- **Removed:** `window.scrayConfirmToast`, which nothing else used. The shared button builder stays hoisted in the toast IIFE, where `scrayUndoToast` uses it.

**Wording suggested for future requests:**
- **"ask first"**: an are-you-sure prompt that waits for Mac's answer.
- **"done message"**: a pop-up that just reports it happened, like the score confirmation.

**Tested** in headless Chromium, both apps:
- A tap runs the click and doesn't clear.
- A 700ms hold clears the box and the pill mid-hold, with no prompt, and no click follows.
- A hold with no term runs the click.
- `node --check` passes.

### picker 13.158 / native 13.156 — test: bookmark count by the diamond, jumps keep pause, hold search to clear
<!-- 2026-09-16T11:45Z -->

**picker** — `staging - 13.158`: `excel-sheets.js`, `style.css`, `player.js`, `file-operations.js`, `ui.js`, `scray-config.js`, `VERSION`
**native** — `stg-native - 13.156`: `assets/web/local-scores-cache.js`, `assets/web/style.css`, `assets/web/player.js`, `assets/web/file-operations.js`, `assets/web/ui.js`, `assets/web/scray-config.js`, `assets/web/VERSION`

Mac asked for three things:
1. The purple ♦ marking a video with bookmarks shows the bookmark count to its left, one font size smaller and the same purple.
2. Jumping to a bookmark while the video is paused keeps it paused.
3. Holding the search button clears the search term if there is one, after a confirmation.

**1. Count by the ♦.** A new `scrayBookmarkCount(video)`, beside `scrayHasBookmarks`, reads the same sources in the same order: the video's own array, then a JSON string, then `cachedVideoBookmarks`. It lives in picker's `excel-sheets.js` and native's `local-scores-cache.js`.
- **Both marker shapes** (the node and the HTML string) now fill the ♦ span from `scrayBookmarkDiamondInner`: `<span class="scray-bm-count">3</span>♦`.
- **Mounting and refresh:** it stays a single `.scray-bm-diamond` span, so the existing mount/refresh code needed no change. After a bookmark edit, the count repaints wherever the ♦ already does.
- **CSS:** `.scray-bm-diamond .scray-bm-count` is 0.8em with a 0.12em gap, and inherits the purple.
- **Blacklisted notes still count.** `scrayHasBookmarks` doesn't exclude them either, and the two should agree.

**2. Paused stays paused.** Two jumps used to call `play()` unconditionally:
- **The progress-bar marker and its rail chip** (`jumpTo` in `renderBookmarkMarkers`) now play only if the player wasn't paused.
- **The bookmark modal's time pill** (`jumpTo` in `showBookmarksModal`, same video). The modal pauses the player when it opens, so it is always paused by the time of the jump. The modal now records `wasPlaying` before pausing, and the jump plays only if that was true.
- **Unchanged:** jump-to-next (M>) never called `play()`. A modal jump into a *different* video still loads it through `inlineVideoPlayer.play`.

**3. Hold the search button to clear** (`ui.js`, after the `#jumpSearchBtn` click handler).
- **The hold:** `pointerdown` starts a 600ms timer, but only when `#filenameSearchBox` has a term. Up, leave or cancel stops it. When it fires, a confirm toast asks **Clear search "term"? Clear / No**.
- **Clear** empties the pill input and calls `clearSearchPillFilter` with the button as the event target, so "Filter cleared" appears by the button. It's the same clear as the pill's ×.
- **The follow-up click:** the click that ends a hold is stopped by a document capture listener, so the normal jump-to-search doesn't run as well. With no term, a hold is just a slow tap and the click runs as before.
- **`window.scrayConfirmToast`** (`scray-config.js`): a message with Yes and No in the undo toast's style. The button builder moved up to the shared scope. Left unanswered, it goes after 5s and nothing happens.

**Tested** in headless Chromium, both apps:
- **Count:** the ♦ HTML reads `3♦` for an array of three, `1♦` for a JSON string of one, and nothing for none. The node form matches. Rendered with native's `style.css`, the count is smaller and purple (1, 3, 12).
- **Marker taps:** tap-tap on a marker while paused seeks to 1:00 with no `play()`; while playing, it plays.
- **Modal jumps:** opened while paused, a jump doesn't play; opened while playing, it does.
- **Search button:**
  - A quick tap runs the click and shows no toast.
  - A 700ms hold shows the toast and the click doesn't run.
  - Clear empties both the box and the pill, with "Filter cleared" positioned off the button.
  - A hold with no term runs the click as normal.
- `node --check` passes on all changed JS.

### picker 13.157 / native 13.155 — test: edit bookmarks from the progress bar, Delete all
<!-- 2026-09-16T11:20Z -->

**picker** — `staging - 13.157`: `player.js`, `file-operations.js`, `scray-config.js`, `VERSION`
**native** — `stg-native - 13.155`: `assets/web/player.js`, `assets/web/file-operations.js`, `assets/web/scray-config.js`, `assets/web/VERSION`

Mac asked for two things:
1. The tooltip raised by tapping a progress-bar marker gets an edit button on its right. It opens an edit mode with two actions:
   - **Adjust:** scrub to a new point, tap Adjust, and the bookmark moves there.
   - **Delete:** removes the bookmark, after a confirm.
2. In the bookmark modal's delete mode, a **Delete all** option that marks every bookmark for deleting.

(Picker's 13.156 had been committed as test; it was set to stable and committed before this.)

**1. Edit mode on the marker rail** (`player.js`, byte-identical in both apps apart from one existing comment).
- **✎:** `showBookmarkRail` takes a new `opts.onEdit`, and only the marker-tap rail passes it, not the jump-to-next flash. It adds a 30px ✎ button after the chips. The rail's placement code became `rail.__place(width)`, so edit mode can re-lay the rail out at its own width.
- **Buttons:** the new buttons come from `makeRailButton`, with the chips' touchend-first firing and `dataset.firing` guard. They use their own class, `bookmark-rail-btn`, because MPB's `.bookmark-tooltip-chip` background override is `!important` and would grey out a red Delete.
- **Clusters:** with more than one chip on the rail, ✎ first asks which bookmark. The chips get a dashed outline, and tapping one picks it instead of jumping.
- **The editor:** `[1:00 note] [Adjust → 1:35] [Delete] [✕]`. The Adjust label follows the playhead every 250ms, so the button shows where it will move the bookmark. Delete swaps to `[Delete 1:00 note?] [Yes] [No]`, and No goes back.
- **Stays up while editing:**
  - The 5s fade timer is cancelled.
  - The bar's disarm listener skips a touch while `rail.dataset.editing` is set, because that touch is the scrub Adjust needs.
  - Hovering over other markers on desktop doesn't replace the edit rail.
  - Tapping a different marker still replaces it, and ✕ fades it out and hands the controls back through `dismissBookmarkRail`.
- **Saving:** it goes through `saveBookmarks` on `currentPlayingVideo` with a new list, like the modal, so the server diff tombstones the old time. It is followed by the 13.156 Undo toast: "Bookmark moved 1:00 → 1:35" or "Bookmark 1:00 deleted".
  - **Finding the bookmark:** the same object if it's still in the list, otherwise the same time (to the ms) and note.
  - **Adjust refuses** a time another bookmark already has ("A bookmark is already at 5:00"), because the server keys bookmarks by time and the two would merge. It also refuses the bookmark's own time ("Already there - scrub first").
  - **Afterwards:** `saveBookmarks` re-renders the markers, which clears the edit rail.
- **Watch for:** a background sync that re-renders markers mid-edit closes the edit rail, like any rail. Adjust works in FLS as elsewhere, since the rail rotates with the controls. The Undo toast is the unrotated body one, as all bookmark confirmations have been.

**2. Delete all** (`file-operations.js`). Delete mode's red hint bar now has a **Delete all** button, which marks every bookmark as if each had been tapped. Save still does the deleting, and shows the count.
- **Toggle:** with everything marked, the button reads **Unselect all** and clears the marks.
- **Where it shows:** the hint was only in the paged modal (with a playhead). It's now a shared `deleteHint` and also shows above the list in the no-playhead modal, which can delete but never had the hint.

**Undo toast (`scray-config.js`):** a new toast now replaces one still on screen, instead of drawing over it in the same spot. A toast mid-undo is left to finish.

**Tested** in headless Chromium, both apps. The rail and markers code was lifted out of `player.js` into a stub page.
- **Adjust:** ✎ opens the editor, and Adjust follows the playhead to 1:30. A touch on the bar and 5s of waiting both leave the rail up. Adjust saves 1:00 → 1:30, with the Undo toast.
- **Refusals:** adjusting onto an existing bookmark is refused, with no save.
- **Clusters:** ✎ on a two-bookmark cluster shows the pick step. Picking 5:03, then Delete → No → Delete → Yes, saves without it. Undo → Yes restores it.
- **✕:** clears the rail.
- **Delete all,** in both the paged and no-playhead modals: Delete all → "Unselect all" with "Save (3)". Pressing again unmarks all ("Save"). Delete all then Save saves an empty list.
- `node --check` passes on all changed files.

### picker 13.156 / native 13.154 — test: undo on bookmark and score confirmations
<!-- 2026-09-16T10:55Z -->

**picker** — `staging - 13.156`: `scray-config.js`, `file-operations.js`, `excel-sheets.js`, `VERSION`
**native** — `stg-native - 13.154`: `assets/web/scray-config.js`, `assets/web/file-operations.js`, `assets/web/local-scores-cache.js`, `assets/web/VERSION`

Mac asked for two changes to the bookmark and score save confirmations:
- They stay up 50% longer.
- They get an Undo button, in case the save was a mistake. Undo asks for confirmation first, in case it was tapped by accident.

(13.155 / 13.153 were confirmed and committed as stable before this.)

**One helper, `window.scrayUndoToast`, in `scray-config.js`.** It's in both apps and byte-identical. The confirmations themselves live in different files in each app: picker's in `excel-sheets.js`; native's score one in `local-scores-cache.js` and its bookmark one in `db.js`. A shared helper keeps the new behaviour in one place.
- **Appearance:** it borrows the class of the tooltip it replaces (`bookmark-confirmation-tooltip` or `score-confirmation-tooltip`), so it looks the same.
- **Taps:** it turns `pointer-events` back on, since those tooltips are `pointer-events: none`. Touches on it stop propagating, so a score menu's outside-tap close and the player underneath don't see them.
- **Flow:** the saved message plus **Undo**. Undo changes it to **Undo? Yes / No**, which stays up for 5s (`CONFIRM_MS`); left unanswered, the save stands. No puts the message back and restarts the timer. Yes shows "Undoing…", then "↩ Undone" or "❌ Undo failed" for 1.5s.
- **Long filenames:** the toast is capped at the screen width and the message ellipsises, so Undo can't be pushed off the edge.

**Bookmarks** (`commitAndClose`, the same in both apps). This covers every save from the modal: a quick note, Save, the timestamp button, swap, and delete.
- **Before saving:** it takes a copy of `video.bookmarks`.
- **After saving:** once `saveBookmarks` succeeds, the "Saving… → N bookmarks saved" tooltip is replaced by an undo toast with the same text for 1.95s (was 1.3s).
- **Undo:** puts the copy back and calls `saveBookmarks` again. It diffs against the server in both apps, so a bookmark the save added is tombstoned, and one it deleted or moved comes back.
- **Detached tooltip:** the undo save gets a tooltip that isn't on the page. Otherwise picker's `saveBookmarks` would pop its own "saved" message over the toast.
- **Not changed:** a failed save keeps the old ❌ tooltip, and stash imports keep the plain confirmation.

**Scores**, shown for 2.25s (was 1.5s):
- **Picker:** the write and in-memory patching in `showVideoScoringModal` became `applyScore(score)`, unchanged apart from the variable. Undo runs it with the previous score: `video.userScore`, then the cached score, then 0, which is "unscored".
- **Native:** Undo calls the existing `applyVideoScore(video, prev)`. The previous score is `video.user_score`, then the cached score, then `null`, which is native's "cleared".
- **Not changed:** rename, move and exclude confirmations use `showScoreConfirmation` too, and keep it.

**Tested** in headless Chromium with native's `style.css`, for both apps:
- **Bookmarks:** a quick note shows "2 bookmarks saved | Undo". Undo shows Yes/No, No restores it, and Yes saves the original single bookmark back and shows "↩ Undone". Untouched, the toast is still up at 1.8s and gone by 2.4s.
- **Scores:** scoring 7 on a video scored 3 writes 7; Undo → Yes writes 3 and the video reads 3 again.
- `node --check` passes on all changed files.

### picker 13.155 / native 13.153 — test: same rail height either way in, tighter button row, Clear
<!-- 2026-09-16T10:30Z -->

**picker** — `staging - 13.155`: `file-operations.js`, `VERSION`
**native** — `stg-native - 13.153`: `assets/web/file-operations.js`, `assets/web/VERSION`

Mac's three points, from testing 13.154 / 13.152 on the phone:
1. Add note showed part of one row of the quick-note rail, but tapping the field itself showed two rows and a bit. They should match.
2. There was a lot of white space around the button row. The row should sit closer to the keyboard, with the space above it going to the rail.
3. Add a Clear button between Add note and Delete that clears the selection.

**1. Tapping the field now goes through Add note's path.** In the screenshots the whole panel sat about 27pt higher after a tap on the field, and it was taller, with its bottom edge touching the keyboard's accessory bar. That is iOS's own scroll-into-view on a native focus. It moves the page, which changes what `applyKeyboardInset` measures against. Add note focuses with `preventScroll`, so it never had that shift.
- **The change:** a `touchend` on the field that arrives while the field is unfocused, and hasn't moved more than 10px, is cancelled and handed to `focusNoteField()`, the same call Add note makes.
- **Already focused:** taps are left alone, so the caret can still be placed and text selected.
- **Watch for:** WKWebView has to accept a focus from `touchend` as a user gesture and raise the keyboard. Add note already relies on the same thing from a `click`. If the keyboard doesn't come up on a field tap, this is the cause.
- **Which height wins:** the Add note one. The space reclaimed in 2 more than makes up the difference.

**2. Where the white space came from** (measured in Chromium with native's `style.css`):
- **Under the buttons (about 48px):** the global `button { margin-bottom: 10px }`, the form's UA bottom margin (17.6px), and the panel's 20px padding.
- **Above the buttons (about 40px):** the rail's 10px bottom margin, `.file-operation-buttons`' 20px `margin-top`, and 10px of padding.

**What changed:**
- The form's margin is 0, the row's buttons have margin 0, and the row has no top margin and 8px of padding.
- The rail's bottom margin is 2px and the panel's bottom padding is 10px.
- `KEYBOARD_GAP_PX` went from 12 to 6.

At the same panel height, the rail's visible area went from 57px to 131px: about four rows of pills instead of two.

**3. Clear.** An orange button between Add note and Delete. It empties the picked notes and leaves the typed search alone, since that has its own ×. It reads "typing" at the press, like the pills, so clearing while picking keeps the keyboard up.
- **After a Clear:** nothing is picked, so with the field inactive the next tap on a note saves it on its own (13.154's rule).
- **Button row:** it only appears with a playhead, like Add note. With five buttons, the side padding is 2px and the gap is 6px; all five labels fit at 430px.

**Tested** in headless Chromium, on both copies:
- With touch emulation, a tap on the field focuses it through the new path.
- Picking "kiss" and "sex", then Clear, empties the picks and keeps the field focused. After a blur, the next tap on a note saves it on its own.
- The 13.154 checks still pass: one-tap save, multi-pick after Add note, blur-then-tap picks, and delete mode.
- `node --check` passes on both.

### picker 13.154 / native 13.152 — test: tap a quick note to save the bookmark
<!-- 2026-09-16T10:08Z -->

**picker** — `staging - 13.154`: `file-operations.js`, `VERSION`
**native** — `stg-native - 13.152`: `assets/web/file-operations.js`, `assets/web/VERSION`

Mac asked for the Add bookmark page's old one-tap quick note back: tapping a note saves the bookmark and closes the modal. To add several notes, Add note has to be activated first.

**Why it had gone.** 13.151 / native 13.149 turned the rail into keyword picking, so every tap toggled a pick and saving needed Save or the timestamp. The one-tap save from before (a quick note commits straight away unless you're typing) was lost with it. Its old comment above the Save handler was still there, describing behaviour that no longer existed; it's now replaced.

**The rule, in the rail's click handler.** A tap saves `{ time: playhead, note: that keyword }` and closes the modal when all of these are true:
- the modal is in normal mode (swap and delete still only pick, since they're waiting on a row tap);
- the note field isn't active - "active" is the same as before: tapped, typed in, or opened with Add note, read at the press, and the auto-focus on opening doesn't count;
- nothing is picked yet, and the tapped pill isn't already picked.

Otherwise it picks or unpicks as in 13.153.
- **Why "nothing picked" counts:** once Add note has started a multi-pick, dismissing the iOS keyboard blurs the field. Without this, the next tap would save the note with only some of its keywords. The rail stays in picking mode until Save.
- **Fresh "+ word" pills** follow the same rule. They only show while there's typed text, which normally means the field is active, so they pick.

**Hint.** With nothing typed or picked, the preview line reads "Tap a note to save it, or Add note to pick several" (was "Search notes, or tap to pick them").

**Tested** in headless Chromium with stubbed globals, on both copies:
- A single tap on "sex" saves `{65s, "sex"}` next to the existing bookmark and closes the modal. The hint reads as above.
- Add note, then "kiss" and "cowgirl": the modal stays open, the field keeps focus, and the preview reads "kiss cowgirl".
- Blur the field, then tap "sex": it picks and doesn't save. Save then commits "kiss sex cowgirl".
- In delete mode, a rail tap only picks.
- `node --check` passes on both. The patch is byte-identical in picker and native.

### browse 13.64 / picker 13.153 / native 13.151 — test: keywords, and parent notes
<!-- 2026-09-15T21:58Z -->

**browse** — `staging-browse - 13.64`: `api.php`, `manage-data.html`, `VERSION.txt`
**picker** — `staging - 13.153`: `scray-config.js`, `randomiser.js`, `scray-views.js`, `file-operations.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.151`: `assets/web/scray-config.js`, `assets/web/randomiser.js`, `assets/web/scray-views.js`, `assets/web/file-operations.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac asked for three things:
1. What 13.62–13.152 called "parent notes" (a note's words) are now **keywords**, everywhere.
2. In the NOTES filter, mapped notes are styled like the keyword chips.
3. A new manage-data section, **Parent notes**. A keyword ticked Parent becomes a parent note, and any other keyword can have one parent note. Parent notes are bold in the apps and behave like any other keyword, except that picking one also brings in its child keywords.

His aim: keywords he always wants linked to another keyword shouldn't need that other keyword added by hand every time.

Mac's choices:
- **Children count as the parent.** Picking "sex" matches bookmarks with sex or any of its children, under one pill.
- **Links aren't written into notes.** Picking "cowgirl" saves "cowgirl", so changing the link later updates old bookmarks too.
- **Full rename.** The stored key moves as well, so "parent" only ever means the new parent notes.

**1. Keywords (the rename).**
- **Storage:** a note's list is now stored under `keywords` (label "Keywords"). `ensureNameMaps` moves any note's `parent` value there, notes only; a studio's Parent is untouched. It's the same LIKE-filtered move as 13.34's class→parent.
- **api.php:** functions and fields are renamed: `scrayNoteAutoKeywords`, `scrayNoteKeywordStopwords`, `scrayNoteKeywordsNone`, `scrayNoteKeywordsSame`, `scrayMigrateNoteKeywordsAuto` (still flagged `note_parents_auto_v1`, so it doesn't run again), and `note_keyword_stopwords` / `note_keywords_none` in the dictionary.
- **manage-data:** the notes sheet column, tiles, placeholder and hint are renamed. A CSV from before this bump with a `parent` column on notes still imports, as keywords.
- **Apps:** `scrayNoteKeywords`, `scrayNoteAutoKeywords`, `scrayNoteKeywordFilter` / `scrayNoteKeywordIntersect`, `scrayNoteKeywordsPass`, `scrayVideoPassesNoteKeywords`, `scrayNoteKeywordCounts`, CSS `floating-tag-notekeyword` / `scray-cloud-note-keywords`, and all the text ("Search keywords…", "Keywords: any ∪", "1 keyword, 0 selected", "∪ any keyword"). Comments too. They also read the old field names and an old cached `parent` value, so a cached dictionary still works until it refreshes.

**2. Mapped notes in the NOTES filter** use the keyword chips' size, border, radius and colours: violet when picked, red when excluded.

**3. Parent notes.**

*Storage (api.php).* A new name_maps kind, `keyword`, with one row per keyword and attributes `is_parent` (a check) and `parent` (one keyword).
- **`name_map_list?kind=keyword`** lists every keyword with how many bookmarks carry it (`scrayKeywordUses`). Notes come from both bookmark tables and are read the way the apps read them: by either spelling, with a hand-set keyword list replacing the words, `(none)` giving nothing, and blacklisted notes left out. A parent-note row whose keyword no longer appears on any note shows as orphaned.
- **Save rules** are applied to the whole set after each save, so the order rows arrive in doesn't matter: a parent note can't have a parent, and a keyword's parent must still be ticked Parent. Untick one and its children lose it; a row left with nothing is deleted. Keyword rows are lowercase and never mapped.
- **`name_map_get`** carries the `keyword` kind.

*manage-data: PARENT NOTES tab*, straight after BOOKMARK NOTES.
- **Columns:** Parent (tick), Keyword (bold when a parent, with "2 children"), Parent note (a dropdown of the current parent notes; disabled on a parent note), Bookmarks.
- **Keeping it consistent while you edit:** ticking a keyword clears its own parent; unticking one clears its children's links. The sheet redraws with focus back on the tick or dropdown.
- **Tiles:** KEYWORDS / PARENT NOTES / CHILDREN / ON THEIR OWN / ORPHANED / UNSAVED. The view buttons read CHILDREN / PARENTS on this sheet. No chip rows.

*Apps.*
- **The tree:** `scrayKeywordTree()` builds parent notes, child→parent and parent→children from the dictionary's keyword rows. It's read defensively: a parent's own parent, or a link to a keyword that isn't a parent, is ignored. It exposes `scrayKeywordIsParent`, `scrayKeywordParentOf` and `scrayKeywordChildren`.
- **Expanded keywords:** `scrayNoteKeywordsExpanded(note)` is a note's own keywords plus the parent notes they count as. Filtering and counting use it: the keyword test for videos and for Bookmarks view (so "sex" finds cowgirl bookmarks, and all-mode "sex + pov" finds "cowgirl pov"), the parent's count (which includes its children), and the NOTES search. The rail and the saved note still use the note's own keywords.
- **NOTES filter:**
  - Parent notes are bold, with their children straight after them.
  - Searching keeps a child visible when its parent is picked or matches the search.
  - A picked parent's pill is bold.
- **Bookmark modal:**
  - Parent notes are bold.
  - A picked parent note's children come straight after the picks.
  - A search that finds a parent note also lists its children after it.
  - Picking a child saves just the child.

**Tested.**
- **api.php:** `php -l` is clean. Under PHP's built-in server with a SQLite fixture:
  - The note `parent`→`keywords` move leaves studios untouched.
  - The keyword list and counts, with a blacklisted note excluded and a hand-set list used.
  - A save drops a parent note's own parent and a link to a non-parent. Unticking the parent clears and deletes its children's rows.
  - `name_map_get` carries the keyword kind.
- **manage-data** in headless Chromium, 21 checks:
  - **Notes sheet:** migrated lists show as automatic or set; there's a KEYWORDS column and tiles; the tab order is right; a save stores `keywords`.
  - **Parent notes sheet:** headers; the keyword list; ticking; the dropdown is disabled for parents and lists only parents; children and child counts; promoting a child clears its link; unticking removes it from options and clears children; PARENTS and CHILDREN views.
  - **Save and reload:** a save round-trips, the page reloads clean with no chip rows, and switching back to notes works.
- **Native's real index.html** in headless Chromium, with a cached dictionary holding parent notes, 17 checks:
  - The tree, including a link to a non-parent being ignored, and expanded keywords.
  - Parent bold, its count including its children, children following it, and the "Keywords" row label.
  - Mapped notes computed with the same radius, size and colour as the keyword chips.
  - Picking the parent: videos include its children, the notes under it show, the pill is bold, all-mode works, and Bookmarks view lists per bookmark.
  - A search for the parent brings its children.
  - Bookmark modal: parent first and bold, children after a pick and after a search hit, and a child saved on its own.
- **Regression:** the stage 2, 3 and 4 suites and the loose-search suite still pass with the renamed names (19 + 17 + 20 + 4). `node --check` passes on every JS file, and picker's changed functions match native's apart from comments.

**Worth knowing.**
- **Deploy browse first.** Until it's live, the apps find no keyword rows, so there are no parent notes, and hand-set note keywords only come through the old-name fallback.
- **One level only,** by design.
- **Keyword rows:** a keyword that's neither a parent nor a child has no row. It appears on the sheet only because a note uses it.

### picker 13.152 / native 13.150 — test: bookmark modal split into swipeable Add and Bookmarks pages
<!-- 2026-09-15T20:40Z -->

**picker** — `staging - 13.152`: `file-operations.js`, `VERSION`
**native** — `stg-native - 13.150`: `assets/web/file-operations.js`, `assets/web/VERSION`

Stage 4, the last of the notes-as-tags work, plus one tweak to stage 3 (13.151 / 13.149).

**Top 100.** With nothing typed, the parent-note rail now shows the 100 most-used parent notes instead of 30 (⚙️ `TOP_PARENTS`).

**Two pages** (Mac's spec):
- new and existing bookmarks go in separate panels of the same modal, switched by swiping left and right with the feel of iPhone home-screen pages;
- the Add bookmark panel is the modal as it was, minus the existing bookmarks;
- the existing-bookmarks panel is the modal as it was, minus the quick notes;
- Delete shows the existing bookmarks ready to delete, and the swap button next to the note field shows them ready to swap.

**Layout.** Only when there's a playhead, i.e. a new bookmark to add. Opened from a list menu there's nothing to add, so the modal is the single bookmark list as before.
- **Stays put:** the header, a two-tab strip ("Add bookmark" / "Bookmarks (n)", n = not marked for deleting) with a sliding underline, and the button row.
- **Page 0:** the time, search field, preview and parent-note rail.
- **Page 1:** a one-line hint, then the bookmark pills. The hint is grey by default ("Tap a time to jump to it, a note to edit it"), blue while swap is armed ("Tap a bookmark to move its note to 0:42") and red while delete is armed.
- **Height:** each page has one scroller, so the old 60/40 split (`sizeQuickNotes`) is gone. The panel is now a fixed height rather than a maximum, because the pages are laid out against it. Otherwise it would change height as you swipe between a long list and a short one. `applyKeyboardInset` still sets it, so the keyboard still shrinks it.

**The swipe.**
- **Mechanism:** pointer events on `#bmPager`. The pager and both scrollers are `touch-action: pan-y`, so a vertical drag still scrolls the page's list and only a horizontal one reaches the pager. The first 8px of travel decides the axis for the whole gesture.
- **Following the finger:** with no transition, it drags straight under your finger. Past either end it rubber-bands with iOS's resistance curve.
- **On release:** it turns the page past ⚙️ a third of the width or on ⚙️ a flick over 0.35 px/ms, otherwise it springs back. A pause at the end doesn't count as a flick.
- **Settle:** ⚙️ 320ms on an ease-out curve, shorter for a fast flick (down to 160ms), and the tab underline follows the drag. Tapping a tab turns the page too.
- **Taps and selection:** the click that ends a swipe is swallowed, so a swipe that starts on a pill neither jumps nor opens the editor.
- **Keyboard:** a swipe blurs the note field so the keyboard goes.
- **Desktop mouse fix, found in testing:** a mouse drag over the rail started a text selection, and dragging a selection is a native drag-and-drop, which fires `pointercancel` and snapped the page back after about 25px. The pager now turns off text selection while a horizontal drag is under way, and cancels `dragstart`.

**Buttons.**
- **Delete:** arms delete and slides to Bookmarks. Tapping pills marks them, and a second Delete disarms.
- **⇄:** arms swap and slides to Bookmarks. A tap on a bookmark moves its note to the playhead and saves, as before.
- **Add note:** slides back to Add bookmark and focuses the field.
- **Returning to Add bookmark:** swap and delete stand down, since they only mean something over the list. Pending deletions stay marked, and Save still applies them. After a swipe, the redraw that clears the mode waits until the list is off screen, so nothing jumps. From Add note it redraws first, because iOS only raises the keyboard for a focus made inside the tap.
- **Page survives redraws:** marking, editing a note, or picking a parent all redraw on the page you're on.

**Also fixed.** The rail's hand-drawn scroll thumb was measured before the panel had its height, so it could stay drawn with nothing to scroll. It showed as a grey sliver at the right edge of Add bookmark. It's re-measured once the panel is sized.

**Tested** in headless Chromium at 390×844 on native's real index.html, with a stubbed playhead and save.
- **Mouse, 20 checks:**
  - Both pages lay out with scrollers taller than 100px, and the tabs and counts are right. A tab slides the page.
  - A short slow drag springs back; a long drag turns the page; mid-drag past the end it resists and then springs back; a quick flick turns it.
  - Delete slides to the list with the red hint. Marking a pill keeps you on the list, updates Save (1) and Bookmarks (2), and swiping back disarms delete but keeps the mark.
  - Add note slides back and focuses the field, including while delete is armed.
  - Swap slides to the list with the blue hint and saves the moved note (with the pending delete applied). Picking and saving on Add bookmark still works.
  - A swipe that starts on a pill doesn't open its editor.
- **Real touch events (CDP):** a horizontal touch swipe turns the page, and a vertical touch drag scrolls an 80-bookmark list without moving the page.
- **No playhead:** the single list, with Delete working.
- **Regression:** stage 3's 17 checks still pass. No page errors. `node --check` on both files. Picker's modal code is the same as native's apart from comments.

**Worth checking on the phone.**
- **Feel:** the flick threshold, the snap time and the rubber band are all ⚙️ constants at the top of the pager block.
- **Existing note editor:** a tapped note still opens the old text field with the old dropdown of whole notes. Stage 4 didn't change it; say if it should become a parent-note picker too.

### picker 13.151 / native 13.149 — test: bookmark modal searches and picks parent notes
<!-- 2026-09-15T20:18Z -->

**picker** — `staging - 13.151`: `file-operations.js`, `randomiser.js`, `VERSION`
**native** — `stg-native - 13.149`: `assets/web/file-operations.js`, `assets/web/randomiser.js`, `assets/web/VERSION`

Stage 3 of the notes-as-tags work. The bookmark modal now works from parent notes. Mac's spec:
- the Add note field works as a search field;
- the quick-note rail becomes the results, replacing the autocomplete, and shows every parent note that matches at least one typed word, even partly;
- a typed word that isn't a parent yet is offered as a "+ word" pill at the start of the results;
- the note is built from the picked words, most popular first;
- saving means tapping the notes you want and then pressing Save, not saving on the first tap;
- with nothing typed, the rail still shows the top 30;
- the ▲▼ arrows go.

Stage 4 (Add bookmark / Existing bookmarks as two swipeable panels, with Delete and swap showing the existing ones) is still to come, so the existing bookmark list stays in this panel for now.

**Vocabulary** (`showBookmarksModal`).
- **`parentPop`** counts how many bookmarks carry each parent note, from the local catalogue via `scrayNoteParentCounts(true)`. That function gained an argument to count bookmarks regardless of which view is showing.
- **Top-up:** it's then topped up with the parents of every note `getTopBookmarkNotes(500)` returns, at a count of 0. A parent that only exists on notes this device doesn't hold is still offered, at the bottom.
- **`allNotes`** stays too, but only for the existing-bookmark row editor's autocomplete. That editor is untouched until stage 4.

**The new-bookmark row.** [time] [Search or add notes… ×] [⇄], then a preview line, then the results rail.
- **Nothing typed:** the rail shows the picked parents, then ⚙️ `TOP_PARENTS` = 30 most popular (ties A–Z).
- **Typing** (loose, like the NOTES filter): what's typed is split into words. Each word that isn't a parent yet gets a green dashed **+ word** pill first, tokenised with `scrayNoteAutoParents` so the offer matches what the saved note will file under. Then the picked parents, then **every** parent containing any typed word: exact matches, then prefix matches, then popularity.
- **Picking:** a tap toggles a pick (blue = picked), and picked pills stay in the rail whatever is typed. A tap made while typing hands focus back to the field, so the keyboard stays up. Return picks the first unpicked pill instead of saving; with nothing left to pick it still saves.
- **The note:** `builtNote()` joins the picks by popularity, most popular first, ties in tap order. A brand-new word has no count, so it goes last. The preview reads "Note: ts mish" as you go.
- **Saving:** Save stores the new bookmark with that note, and tapping the time saves straight away with whatever is picked (possibly nothing). If words are typed but nothing is picked, Save doesn't close; the preview turns red and says "Tap a note to pick it, then Save". With nothing typed and nothing picked, Save just applies deletions and edits, as before.
- **Clearing:** × clears the search and keeps the picks.
- **Existing bookmark tapped while typing:** its parent notes join the picks (previously its note text was appended to the field).
- **Removed:** the ▲▼ arrows (`AC_ARROW`, `#bmAcArrows`, `placeAcArrows`), the autocomplete on the new-note field, Add note's pick-the-highlighted-suggestion press, the append-to-typed-text path, and saving on a quick-note tap. Add note now just focuses the field. `scrayAttachNoteAutocomplete` is kept for the row editor and the bookmarks page.

**Tested** in headless Chromium at 390×844 on native's real index.html, with a stubbed catalogue, playhead and save. 17 checks:
- **At rest:** the rail shows parents by popularity; no arrows; the hint shows and × is hidden.
- **Search:** "mi ts" shows + mi, ts and mish.
- **Picking:** picks stay on and build "ts mish"; unpicking works; clearing leaves picks first, then the top parents.
- **Return:** picks the "+ cuddle" pill, which goes after ts, and doesn't save.
- **Save:** stores {42, "ts cuddle"}. Typed but unpicked shows the red hint and saves nothing.
- **Existing bookmark while typing:** "neck kiss" picks kiss and neck.
- **Time button:** saves the picks.
- **Plain Save:** adds nothing.
- No page errors. `node --check` passes on all four files. Picker's modal code is the same as native's apart from comments.

**Worth watching on the phone.**
- **Keyboard:** whether tapping a pill while typing flickers it (focus goes back inside the tap, so iOS should allow it).
- **"+ word" pills:** typing half a word always offers it as a new note, e.g. "+ ki" while typing "kiss". It only becomes a note if tapped.
- **Multi-word parents:** a parent set by hand with a space in it would split into separate words once saved into a note.

### picker 13.150 / native 13.148 — test: NOTE search matches any typed word
<!-- 2026-09-15T20:07Z -->

**picker** — `staging - 13.150`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.148`: `assets/web/randomiser.js`, `assets/web/VERSION`

Mac confirmed stage 2 (13.149 / 13.147) works well, and asked for a looser search box in the NOTES filter. "mish ts" matched nothing, because the whole string had to appear inside one parent note. It should bring up both "mish" and "ts".

**Change.** A new `termHit()` in `showTagCloudModal` splits what's typed on whitespace, and a value matches when it contains **any** of the words. Both places that search use it: the parent chips, and the mapped notes (a note shows when any of its parents matches). Picked parents still stay visible, and once a parent is picked the box still leaves the mapped notes alone. The other filter modals (tags, studios, performers) keep their whole-string search.

**Tested** in headless Chromium on native's real index.html with the stage 2 fixture:
- "lick  cow" (double space) shows the cowgirl and lick chips, plus the notes "cowgirl pov" and "neck lick".
- A single partial word ("nec") still works, and an unmatched word leaves only All.
- No page errors. `node --check` passes on both files.

### picker 13.149 / native 13.147 — test: parent notes filter videos and bookmarks
<!-- 2026-09-15T19:59Z -->

**picker** — `staging - 13.149`: `randomiser.js`, `scray-views.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.147`: `assets/web/randomiser.js`, `assets/web/scray-views.js`, `assets/web/style.css`, `assets/web/VERSION`

Stage 2 of the notes-as-tags work. Mac tested 13.148 / 13.146 on the phone: tapping a parent note in the NOTES filter didn't count as selected, added no pill and didn't filter any videos, and the mapped notes had disappeared. Most of that was by design so far: parent chips only narrowed the note chips inside the modal, and stage 2 was always going to make them a real filter. The missing notes were a real layout bug. Hundreds of automatic parent chips sat in the modal's non-scrolling controls area and squeezed the notes grid to zero height.

**The filter.**
- **State:** `window.scrayNoteParentFilter` (a Set of parent notes) and `window.scrayNoteParentIntersect`.
- **Per bookmark, not per video.** `scrayNoteParentsPass(note)` checks one note: additive means any picked parent, intersect means all of them. With intersect on, "neck" and "kiss" find a bookmark that is both, not a video with a neck bookmark here and a kiss bookmark there. That's the reason a bookmark has several parents in the first place.
- **Its own switch.** Any/all has its own toggle rather than reusing `scrayTagIntersect`, because it asks about one bookmark, not about how the filter classes combine.
- **Videos (`getFilteredVideos`):** a video stays when one of its bookmarks passes the parent test. If mapped notes are picked too, it has to be that same bookmark (`scrayVideoPassesNoteParents`). The parent test is always ANDed with everything else, since parent notes are the way in, not one more term to OR with a studio. While parents are picked, mapped-note picks leave the facet include pass and only narrow the parent test. With no parents picked, mapped notes work exactly as before.
- **Bookmarks view (`scray-views.js`):** `passesNoteFilter` applies the parent test to each bookmark as well, so only the bookmarks that match are listed. Xb picks from them, because `scrayTotalFilterTerms` now counts parents.
- **Pills:** picked parents go in front of the mapped-note pills, in a deeper purple (`floating-tag-noteparent`). From two parents on, an outlined `∪ any parent` / `∩ all parents` pill flips the mode. Tapping a parent pill removes it.
- **Clearing:** the Clear-all pill, the big Clear and the cloud's "Clear notes" all empty parents and set any/all back to any.

**NOTES filter modal.**
- **Parent notes box:** the chips now scroll in a box of their own (⚙️ `max-height: 26vh`), with a **Mapped notes** label and grid underneath (⚙️ at least 18vh). The notes modal is also allowed to be taller (⚙️ 80vh against the other filters' 62vh).
- **Picking a parent** updates the filter, the pills and the list straight away. The title reads "Notes — 1 parent, 0 selected, 2 shown".
- **Mapped notes** show the notes under the picked parents, using the same test as the filter, intersect included. You can then tap them to narrow further.
- **Counts:** a parent's count is how many videos carry it, or how many bookmarks do in Bookmarks view (`scrayNoteParentCounts`). Before, it added up the notes' counts, so a video was counted once for each note it had under that parent.
- **Sort: count** applies to the parent chips too.
- **Parents: any ∪ / Parents: all ∩** toggle next to Tag intersect.
- **Search:** the box still narrows the parent chips. Once a parent is picked it stops narrowing the mapped notes, so those stay the notes under your picks.

**Tested** in headless Chromium at 390×844 on native's real index.html, with all its scripts and style.css, a cached dictionary and a stubbed five-video catalogue. 19 checks:
- **Counts:** each parent counted once per video; the (none) note gives no parent.
- **Layout:** the mapped notes grid is visible and taller than 100px.
- **Picking neck:** the chip turns on, the title and the pill appear, the mapped notes show "neck kiss" and "neck lick", and the videos narrow to the two with neck bookmarks.
- **neck + kiss:** in any mode, both videos, and the mode pill appears. In all mode, only the video whose one bookmark is "neck kiss", and the notes grid follows.
- **Mapped note on top:** picking "neck lick" narrows to its video.
- **Bookmarks view:** returns exactly that bookmark, then all three matching bookmarks once the note pick is cleared.
- **Search:** keeps picked chips and leaves the mapped notes as they were.
- **Clearing:** the All chip clears the filter, and so does Clear all.
- No page errors. `node --check` on all four JS files. picker's changes are the same code.

**Worth knowing.**
- **Bookmarks with no note** never match a parent pick.
- **Parent counts** are over the whole catalogue, like every other filter chip, so they don't shrink as other filters are added.
- **Next:** stage 3, the bookmark modal as a parent-note search with multi-select and Save.

### picker 13.148 / native 13.146 — test: NOTE cloud search narrows parent notes
<!-- 2026-09-15T19:41Z -->

**picker** — `staging - 13.148`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.146`: `assets/web/randomiser.js`, `assets/web/VERSION`

Mac: parent notes are the way into the NOTE filter now, so its search box should narrow them. Typing "bj" narrowed only the notes grid and left every parent chip showing. This sits between stage 1 (13.147 / 13.145) and stage 2.

**The change** (`showTagCloudModal`, NOTE cloud only; the other clouds are unchanged):
- **Placeholder:** the box now reads "Search parent notes…".
- **Parent chips:** `renderAttrRows` keeps only the chips whose name contains the term, and drops the unset chip while you're searching. A chip you've already picked stays visible, so undoing a pick never means clearing the box first. The search input redraws this row as you type.
- **Notes grid:** a note shows when one of its parents contains the term, not its own name. The notes below therefore always match the parent chips above. Picked and excluded notes still stay visible, as before.
- **Picking a parent** still narrows the notes grid to the notes under it. Stage 2 makes it choose the videos.

**Tested** in headless Chromium with each app's real `randomiser.js` and `scray-config.js`, a cached dictionary and stubbed counts, 6 checks each:
- The placeholder.
- "po" leaves only the pov chip and shows "oral pov" and "bj", which is mapped to "oral pov".
- A picked "kiss" chip stays visible while "ora" is typed.
- Clearing the box with kiss picked leaves only "neck kiss".
- `node --check` on both files.

### browse 13.62 / picker 13.147 / native 13.145 — test: automatic parent notes from note words
<!-- 2026-09-15T19:32Z -->

**browse** — `staging-browse - 13.62`: `api.php`, `manage-data.html`, `VERSION.txt`
**picker** — `staging - 13.147`: `scray-config.js`, `randomiser.js`, `VERSION`
**native** — `stg-native - 13.145`: `assets/web/scray-config.js`, `assets/web/randomiser.js`, `assets/web/VERSION`

Stage 1 of 4 in making bookmark notes work like tags. Mac is finding that a lot of bookmarks belong under several labels, so parent notes become the main way to label and filter them. The later stages are the NOTES filter led by parents, the bookmark modal as a parent-note search with multi-select, and a two-panel swipeable modal. This stage only changes how parents are worked out. Sits on top of picker 13.146 / native 13.144 (compact Jira modal), still awaiting its test.

**The rule.** By default a note's parent notes are the words of its display name: the mapped name, or the raw note where it isn't mapped.
- **Words:** lowercase. A hyphen or apostrophe inside a word keeps it one word ("neck-kiss", "doggy's"). One-letter words and a ⚙️ stopword list (a, and, the, of, on, with, from and so on) are dropped, and repeats count once.
- **Nothing stored:** an automatic parent is worked out wherever it's needed, so notes with no name_maps row get parents too.
- **Overrides (Mac's choices):** a parent list set by hand in manage-data **replaces** the automatic words. `(none)` means no parents at all, since an empty value already means automatic.
- **One rule, three copies:** `scrayNoteAutoParents()` in api.php, `autoParents()` in manage-data.html and `scrayNoteAutoParents()` in both apps' scray-config.js. The tokeniser is one regex copied between them. The stopword list lives only in api.php (`scrayNoteParentStopwords()`) and reaches both clients in `name_map_list` / `name_map_get`, and the dictionary rev includes it.

**api.php.**
- **Existing parents (Mac: keep as overrides).** `scrayMigrateNoteParentsAuto()` runs once, flagged `note_parents_auto_v1` in app_state, on the first `name_map_list` or `name_map_get`. A hand-set list that says exactly what the automatic rule now says (same words, any order or case) isn't really an override, so it's cleared. Everything else is kept. A row left with no mapping and no attributes is deleted, as `name_map_save` would. The flag stores how many were cleared.
- **Save:** `name_map_save` does the same for incoming rows, so a CSV import that restates the words saves as automatic and keeps following the name if the mapping changes.
- **`(none)`** listed beside real parents is dropped by `scrayCleanNameAttrs`, and the real parents win.

**manage-data.html (Parent note column).**
- **Automatic:** dashed, faded chips, one per word, which follow the mapped name live as you type it.
- **Set by hand:** a ✎, solid chips and an **auto** button that goes back to automatic. Its tooltip lists the words you'd get.
- **Editing an automatic cell** turns it into an override: removing a chip keeps the other words, and adding one (Enter, a pick, leaving the cell) keeps the words plus the new one. If your edit ends up matching the automatic words, the cell goes back to automatic by itself.
- **Removing the last parent** gives a red **none** chip; its × goes back to automatic. Backspace and Ctrl+D work the same way, since the cell's stored value is still what's on `data-multi`.
- **Counts:** tiles, chip counts, sort, search and suggestions all use a note's actual parents (automatic or set). There's a new **SET BY HAND** tile, and a **✎ set by hand** chip at the front of the Parent note row that narrows to the overrides.
- **Import hint:** an empty parent cell means automatic, and `(none)` means no parents.

**Apps (scray-config.js, randomiser.js; same code in both).**
- **`window.scrayNoteParents(note)`** returns a note's parents by either spelling: the hand-set list (lowercased, `(none)` giving an empty list), otherwise the automatic words of its mapped name. It's cached per note, and every dictionary adopt clears the cache. A cached dictionary from before this bump falls back to a built-in copy of the stopword list.
- **NOTE cloud:** `scrayCloudAttrValues` uses it for a note's Parent row, so that row now fills in for every note. What parent picks *do* in the cloud is unchanged here (they narrow the chip grid); stage 2 makes them choose the videos.

**Tested.**
- **Parsing:** `php -l` clean. PHP functions extracted and run: hyphen, apostrophe, unicode, numbers, stopwords, one-letter words and repeats; `(none)` beside a real parent dropped, on its own kept.
- **Migration** against SQLite: a matching override on an unmapped note deletes the row; one on a mapped note clears the parent and keeps the mapping; a different one is kept; a blacklist tick survives; studio rows are untouched; it runs once.
- **Real api.php** under PHP's built-in server (test paths, stub auth, minimal tables): `name_map_list` returns the stopwords and the sentinel. A save restating the auto words stores automatic, `(none)` is kept, and `(none) | Cowgirl` on a note mapped to "cowgirl" saves as automatic. `name_map_get` carries both new fields.
- **manage-data** in headless Chromium against that server, 18 checks:
  - Dashed auto chips, and the none and set-by-hand cells.
  - SET BY HAND tile and chip; chip counts use actual parents.
  - × on an auto chip gives an override; adding a word gives an override; removing it again goes back to auto.
  - Typing a mapped name updates the auto chips live.
  - The auto button; Backspace down to none; none's × back to auto; the set-by-hand narrowing.
  - Save, then the server state and the reloaded sheet match.
  - No page errors.
- **Both apps' scray-config.js** loaded with a cached dictionary: automatic words, a mapped note's words, an override by raw and by mapped spelling, `(none)`, and stopwords from the payload. `node --check` on all four JS files.

**Worth knowing.**
- **Stopwords:** edit `scrayNoteParentStopwords()` in api.php. The apps pick a change up at their next dictionary refresh, because it moves the rev.
- **The Parent row in the NOTE cloud** will be much longer now. Stage 2 is where it becomes the main filter.
- **Deploy browse first.** An old api.php sends no stopwords, so the apps fall back to their built-in copy, which is identical.

### picker 13.146 / native 13.144 — test: compact Jira modal
<!-- 2026-09-15T18:18Z -->

**picker** — `staging - 13.146`: `scray-bugreport.js`, `VERSION`
**native** — `stg-native - 13.144`: `assets/web/scray-bugreport.js`, `assets/web/VERSION`

Mac's ask: the Report an issue modal was far taller than it needed to be (about 930px on a phone) and the on-screen keyboard covered the lower half. Make it compact without losing anything.

**What changed.**
- **Type toggle:** Task is now the default. Bug / Task are small pills on the title line; the separate "Type" row is gone (the group keeps its aria-label).
- **Summary and What happened** are the same 38px height. What happened grows as you type, up to 160px, then scrolls, so long write-ups still fit. Placeholder shortened to one line.
- **Cancel / Send to Jira** now sit straight under What happened, full width side by side, so they're visible while typing. The status line sits under them and takes no space when empty.
- **Screenshot** is one line: label, "none", then Paste and Attach a photo side by side. The attached image preview is capped at 120px. Paste-box fallback for Native is unchanged.
- **Attach app state** is unticked by default.
- **Keyboard:** the overlay is pinned to the top and sized to `visualViewport` (resize and scroll), so the panel shrinks to the space above the keyboard and scrolls inside. The listeners are removed on close.

**Why it was so tall.** style.css's mobile query sets `button, select, input { width:100%; padding:12px; margin-bottom:10px }` and `label { font-size:1.1rem }`. That's why Paste was a full-width bar on its own row and the checkbox sat mid-row. Every control in the panel now sets its own width, margin and padding.

**Tested.** `node --check` on both copies. Headless Chromium at 390px against picker's style.css: panel 305px tall (was about 930), fields 38px each, Task selected, box unticked, no page errors. With the viewport cut to 470px and four lines typed, everything, buttons included, still fits.

**Worth knowing.** The markup and CSS are byte-identical between picker and native. If a future tweak makes the panel taller again, check the style.css mobile query first.

### browse 13.61 / picker 13.145 / native 13.143 — test: one changelog per repo, merged on changelog.html
<!-- 2026-09-15T17:59Z -->

**browse** — `staging-browse - 13.61`: `scray-changelog.md` (new; replaces `changelog.md`), `changelog-legacy.md` (new), `changelog.html`, `changelog-commits.php`, `VERSION.txt`
**picker** — `staging - 13.145`: `scray-changelog.md` (new), `CHANGELOG.md` (deleted), `index.php`, `bookmarks.php`, `basket-checkout.php`, `VERSION`
**native** — `stg-native - 13.143`: `scray-changelog.md` (new, repo root), `assets/web/CHANGELOG.md` (deleted), `assets/web/index.html`, `assets/web/bookmarks.html`, `assets/web/VERSION`

Mac's problem: the log lived in scray-browse, so every picker or native bump, and every "mark stable", left browse showing a modified file with no browse version change. Gitignoring it wasn't an option, because Mac uses `changelog.html`, and Hostinger only gets what's pushed. He chose one file per repo feeding the same page, and retiring the old pre-13.x `CHANGELOG.md` files into a legacy section at the bottom of the page.

**The files.**
- **Name and place:** each repo has `scray-changelog.md` at its root. The name isn't `changelog.md` because picker's root already held `CHANGELOG.md`, and on Windows the two names are the same file. Native's copy is at the repo root, not `assets/web`, so it never ships in the app.
- **Who writes what:** an entry goes into the repo it describes, in the same commit as that repo's VERSION bump. A joint entry goes into each repo it touched with the identical heading.
- **Date line:** straight under each heading, `<!-- YYYY-MM-DDTHH:MMZ -->` records when the entry was written, and the merged page sorts on it. Markdown viewers hide it.
- **The split:** the 65 existing entries were split by the apps in their headings: browse 7, picker 43, native 57. The "correction (no bump)" entry went to both picker and native, since it was about both. Bodies are byte-identical to the old file (checked).
- **Backfilled dates:** each old entry got the date of the first commit carrying its version, or of the commit it shipped in. Where that would have reordered entries, the date was nudged a minute at a time so the merged page reproduces the old file's order exactly. So a date on an old entry is right to within the batch it shipped in, not to the minute.
- **Convention:** the convention now lives at the top of browse's copy, and the page shows it as "About this log".

**`changelog-commits.php`.**
- **`?files=1`** returns each repo's `scray-changelog.md` from GitHub (contents API, raw), with the same caching as the commits: 120s TTL, a refresh no more often than every 20s, 60s retry when errors are cached, and the last good copy kept per repo, marked `stale`.
- **Found and fixed on the way: both lists now read each repo's working branch** (`CC_BRANCHES`: picker `new-sql-db-picker`, native `staging`, browse `staging`). The commit list was asking GitHub without a branch, which means the default branch, and that's `main` for picker and browse. Neither `main` has had 13.x work on it (picker's `main` last moved in July), so the commit chips could only ever have shown what `main` happened to hold.
- ⚙️ **When you switch branch**, update `CC_BRANCHES`, or both the entries and the commits go quiet.

**`changelog.html`.**
- **Merging:** reads the feed, merges the three files, shows a joint entry once (matched on the heading's app/version part), and sorts newest first.
  - If copies of a joint entry disagree, the one that says `stable` wins.
  - Each entry shows its date.
- **Header:** the old `changelog.md` link is replaced by picker / native / browse links to each file on GitHub.
- **Refresh:** ↻ asks GitHub for new entries as well as commits.
- **Fallback:** if the feed fails outright, the page shows browse's local copy on its own, with a warning saying so.
- **Legacy:** `changelog-legacy.md` holds picker's and native's old `CHANGELOG.md` verbatim (they differed: picker's has a 5.2.7 native never got), marked by `<!-- legacy: app -->` lines.
  - It's rendered below the "commits without an entry" block, one collapsible per app.
  - The app filter and search reach it; a test/stable filter hides it.

**The footer "Change Log" link** in picker (index, bookmarks, checkout) and native (index, bookmarks) used to open that app's `CHANGELOG.md` in a popup. It now opens `changelog.html`:
- **URL:** worked out from `SCRAY_SYNC.BROWSE_URL`, falling back to `https://macnguyen.com/scray/`.
- **Native:** opens it in the in-app browser through the page's existing `openInAppBrowser`.
- **Picker:** opens it in a new tab, or in the same tab where a web view has no tabs to give.
- **Removed:** the popup markup, its handlers, and the `marked` library, which nothing else used.

**Tested.**
- **PHP:** `changelog-commits.php` was run under PHP's built-in server against a fake GitHub that only answers the right branch. `?files=1` returned all three files with their branch URLs; commits were requested with `&sha=<branch>`.
- **Page:** `changelog.html` in headless Chromium, 24 checks:
  - 65 entries with the three-repo joint entry shown once and all three tags; the merged order is exactly the old file's; dates shown and the comment never rendered.
  - Intro from browse's file; header links; commit chips still attach.
  - The two legacy blocks at the very bottom, rendering their versions, filtered by app, hidden by status, found by search.
  - ↻ rebuilds without duplicating anything and re-asks GitHub for both lists.
  - No overflow at 390px; with GitHub down and no cache, browse's copy alone with the warning; no page errors.
- **Scripts:** all five footer scripts pass `node --check`.

**Worth knowing.**
- **Until these commits are pushed,** the live page's feed finds no `scray-changelog.md` on GitHub and falls back to browse's copy, once browse is deployed. Push all three.
- **Marking stable** now edits the file in the repo whose VERSION changed. For a joint entry confirmed for only some of its apps, the body says which.

### picker 13.143 / native 13.142 — test: FLS marker notes lifted, opaque and a step smaller
<!-- 2026-09-15T12:56Z -->

**picker** — `staging - 13.143`: `player.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.142` (stable — confirmed by Mac): `assets/web/player.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac asked for three changes to the note labels under the progress-bar markers in FLS: lift them so they aren't cut off at the bottom (a small clash with the marker dot is fine), make the text non-transparent, and make it one size smaller.

**Why the text was transparent.** Each label was a child of its marker, and the marker is inside `.permanent-progress-bar`. That bar is drawn at `--scray-progress-bar-opacity` (0.3), and an ancestor's opacity can't be undone by a child, so the labels were always at 30%. The progress timestamp hit the same thing in 13.49 / 13.46 and got out of it with a zero-height anchor above the bar.

**Fix: the same pattern, below the bar.**
- **The anchor:** `#permanentProgressBar` gains `.permanent-progress-label-anchor`, a full-width, zero-height flex item directly after the bar.
  - A negative top margin cancels the container's flex gap (4px, or 3px under 768px), so its top edge *is* the bar's bottom edge and the layout doesn't move.
  - It's as wide as the bar, so a label set to its marker's own `left%` lands under the dot. It's inside the rotated container, so FLS turns it with the bar as before.
- **`renderBookmarkMarkers`:** it appends labels there with the marker's `left` copied across. Since the labels are no longer removed along with their markers, it clears the anchor's labels explicitly. If a bar was built before the new markup, labels fall back to the old in-marker placement.
- **Hover rule removed:** the `:hover` scale-cancel rule (`scale(0.714)`) is gone. It only existed because the label was inside the scaled marker.
- **Stacking:** the anchor sits at z-index 59, above the bar's 50, so where a label touches its dot the text reads on top.
- **Picker's template** also has `.permanent-progress-buffered-label` above the bar. That's unaffected, since the new anchor goes after the bar.

**Numbers.**
- **Text size:** `calc(0.7rem - 3px)` → `calc(0.7rem - 4px)`, i.e. 8.2px → 7.2px. This applies wherever labels show (MPFS and FLS); MPB and the mini players still hide them.
- **Position everywhere:** `top: 4px` from the anchor, the same spot as before (1px past the dot).
- **FLS only:** `body.manual-rotate-landscape .bookmark-marker-label { top: 0 }`, which lifts it 4px to sit right against the bar. ⚙️ Both values are commented in style.css.

**Measured** in headless Chromium at 390×844, with a fixture of the FLS rotation, the bar at `bottom: 4px` and 70px insets as `applyManualRotationStyles` sets them. The "before" figures come from the committed native style.css with the label inside the marker.

```
                 gap to player edge   vs dot          text    opacity
FLS  before          1.8px            2px clear       8.2px   0.30
FLS  after           6.8px            2px overlap     7.2px   1.00   (both apps)
MPFS before         82.2px            2px clear       8.2px   0.30
MPFS after          83.2px            2px clear       7.2px   1.00   (both apps)
```

That 1.8px in FLS, with the text shadow hanging past it, is the cut-off Mac was seeing. The label stays centred under its dot in every case.

**Worth knowing.** The 2px overlap with the dot in FLS is deliberate, per Mac. If it reads badly on the phone, `top: 1px` or `2px` on the FLS rule is the knob.

### picker 13.142 / native 13.141 — test: bookmark notes shown in lowercase
<!-- 2026-09-15T12:30Z -->

**picker** — `staging - 13.142`: `scray-config.js`, `file-operations.js`, `style.css`, `VERSION`
**native** — `stg-native - 13.141`: `assets/web/scray-config.js`, `assets/web/file-operations.js`, `assets/web/style.css`, `assets/web/VERSION`

Mac asked for every bookmark note to show in lowercase in both players, quick-note buttons included.

**Why not manage-data.** Mac asked whether it would be easier to do it there. It wouldn't, and it wouldn't cover everything:
- The players only show a mapped name for notes that have a row, so every capitalised note would need a mapping written purely for display.
- A note typed later with capitals would show as typed until the mapping was added.
- The bookmark modal shows the stored text regardless of mappings.

**The change.**
- **One lookup:** `scrayNameMap.lookup` lowercases its result when `kind` is `note`, mapped or not. Every surface that *prints* a note already comes through it via `scrayMapName` or `scrayFoldNotes`: the progress-bar tooltip chips and marker labels, the NOTE cloud and its pills, the Note column in Bookmarks view, the loading-page bookmark line, and the quick-note rail with its autocomplete. So it's one line rather than a change at every call site. Studios keep their case.
- **The bookmark modal's note pills** (`.bm-note-btn`) show the stored text on purpose, because the modal is an editing surface (see the DISPLAY NAME MAPPING comment in `scray-config.js`). They get `text-transform: lowercase` in CSS, so it's display only. The edit field (`.bm-note-edit`) still shows and saves exactly what's stored.
- **The stash marker import list** in `file-operations.js` lowercases its note text for display.

**What does change in the data, as agreed.** Quick notes and the note autocomplete now offer lowercase text, so a bookmark saved from them stores the lowercase version. A note typed by hand is saved as typed. Nothing already stored is rewritten.

**Harmless knock-ons checked.**
- **Blacklist:** `scrayNoteBlacklisted` compares the note with its mapped name. That comparison now differs by case for an unmapped capitalised note, which just means one extra lookup of the same row, since attributes are keyed case-folded. Patterns are case-insensitive anyway.
- **Filters:** NOTE facet picks aren't persisted, so no saved filter holds an old capitalised name.

**Tested.** Both apps' `scray-config.js` and `style.css` were loaded in a headless page with a cached dictionary:
- An unmapped "Cowgirl POV" shows as "cowgirl pov", and "BJ" mapped to "Oral" shows as "oral".
- Studios keep their case.
- The quick-note vocabulary folds "Cowgirl / cowgirl / COWGIRL" to one "cowgirl", with blacklisted notes still gone.
- The Blacklist tick and patterns still apply.
- The modal pill computes `lowercase` while the edit field doesn't.
- No page errors.

### browse 13.60 / picker 13.141 / native 13.140 — stable: regex patterns in the note blacklist
<!-- 2026-09-15T12:05Z -->

**browse** — `staging-browse - 13.60`
Files: `api.php`, `manage-data.html`, `VERSION.txt`
**picker** — `staging - 13.141`: `scray-config.js`, `VERSION`
**native** — `stg-native - 13.140`: `assets/web/scray-config.js`, `assets/web/VERSION`

Sits on top of 13.59 / 13.140 / 13.139 (multiple parent notes), which is still awaiting its test.

Mac asked to blacklist notes by keyword or regex ("if it contains x"), added to the Blacklist chip row in manage-data.

**Semantics.**
- **Flavour and case:** a pattern is a JavaScript regular expression, tested case-insensitively. Plain text therefore already means "contains".
- **What it's tested against:** a note's raw spelling *and* the name it's mapped to, the same two spellings the Blacklist tick checks. A pattern written for the tidied name still catches every raw spelling mapped onto it.
- **Effect:** a match hides that note's bookmarks exactly as ticking Blacklist does. They're hidden, not deleted: removing the pattern brings them back at the next dictionary refresh.
- **Why JavaScript:** it's the only language that ever runs these. PHP stores them and nothing more, so there's no PCRE/JS mismatch to worry about.

**Storage (`api.php`).**
- **Where:** one JSON list in `app_state` under `note_blacklist_patterns`, not rows in `name_maps`. A pattern isn't a name: it has no raw spelling or usage count, and it would otherwise show up as a row in the very sheet it acts on.
- **`scrayNotePatterns($db)`** reads it.
- **`note_patterns_save`** (new, POST `{patterns: [...]}`) replaces the whole list. It trims, drops blanks and exact repeats, and enforces ⚙️ 200 characters per pattern and ⚙️ 100 patterns. The limits are literals in the case, not top-level consts: consts only exist once execution reaches them, which is the trap browse 13.56's rebuild.php fell into.
- **Device key refused explicitly** (403), like `rename_candidates`: the device key is public, and this decides what every app hides.
- **Delivery:** `name_map_get` carries `note_patterns`, so the apps get them in the dictionary they already fetch. `name_map_list` carries them for the note sheet. `scrayNameMapRev` includes them, so a pattern change moves the rev.

**Console (`manage-data.html`).** In the Blacklist row on BOOKMARK NOTES, after the tick chips, there's a PATTERNS label, one dashed red chip per pattern and a `+ pattern` chip.
- **Pattern chip:** shows `/pattern/` and how many notes it matches. Tapping it narrows the sheet to those notes; × removes the pattern after a confirm.
- **`+ pattern`:**
  - Prompts for the pattern and compiles it with the same flags the apps use. An invalid one is refused before anything is saved.
  - Shows how many notes it matches and the first eight **before** saving, because a loose pattern ("a") takes out almost everything.
- **Saving:** patterns save immediately through their own call and aren't row edits, so they never sit in EDITS waiting for Save. An unsaved row edit survives a pattern save.
- **Narrowing as "either":** the tick chips and pattern chips share one row, so picks from both sides combine as either. ALL clears both.
- **The `re` badge:** a note a pattern is already hiding gets a small `re` badge beside its Blacklist tick, with a tooltip naming the patterns. That way it doesn't look un-blacklisted just because the box is empty.
- **Invalid saved patterns:** a stored pattern that won't compile (only possible through a direct API call) shows struck through and marked "invalid", and the apps skip it.

**Apps (`scray-config.js`, identical in both).**
- **Compiling:** `scrayNameMap.adopt()` compiles the list once, dropping any pattern that won't compile with a console warning instead of throwing on every bookmark. It also keeps the list in the localStorage cache.
- **Matching:** `scrayNoteBlacklisted` checks the tick first as before, then the patterns against both spellings. Every surface already reads through it (`scrayVisibleBookmarks`, `scrayFoldNotes`), so nothing else changed.
- **Caching:** the answer is cached per note in `window.scrayNoteBlacklistCache`, since this runs for every bookmark on every draw. `adopt()` clears the cache whenever the patterns or the mappings could have changed. The cache is declared ahead of `scrayNameMap`, because that adopts its cached copy the moment it's built.

**Tested.**
- **`api.php`** (`php -l` clean): the real `note_patterns_save` case was run against SQLite.
  - Blanks and repeats are dropped, and slashes and unicode are kept.
  - The rev moves.
  - A device key gets 403; a non-array, a 201-character pattern and 101 patterns are all refused.
  - An empty list clears it.
- **manage-data** in headless Chromium, 17 checks:
  - No pattern chips on studios.
  - The saved pattern is shown with its count and badges its note (case-insensitive); tapping narrows; pattern + tick chip gives either; ALL clears both.
  - An invalid regex is refused, and the confirm shows a hit via the *mapped* name; cancel saves nothing, confirm saves the whole list.
  - An unsaved row edit survives; a duplicate isn't re-saved; × removes and the badge goes.
  - A stored invalid pattern renders as invalid; no page errors.
- **Both apps' `scray-config.js`** loaded in a page with a cached dictionary:
  - `^intro\b` hides "Intro scene" but not "the intro".
  - `oral$` hides "bj" and "BJ" through their mapping.
  - The tick still works, and a bad pattern is skipped.
  - `scrayVisibleBookmarks` leaves only the clean bookmark.
  - A refresh with no patterns un-hides the note and re-caches.

**Worth knowing.**
- Apps pick a pattern up within the 10-minute dictionary TTL, on next launch, or on returning to the foreground.
- Word boundaries need `\b`: `intro` alone also hides "introduction".

### browse 13.59 / picker 13.140 / native 13.139 — test: a bookmark note can have several parent notes
<!-- 2026-09-15T11:53Z -->

**browse** — `staging-browse - 13.59`
Files: `api.php`, `manage-data.html`, `scray-page-kit.js`, `VERSION.txt`
**picker** — `staging - 13.140`: `randomiser.js`, `VERSION`
**native** — `stg-native - 13.139`: `assets/web/randomiser.js`, `assets/web/VERSION`

Mac asked for a note to be able to belong to more than one parent, with the Parent note cell in manage-data letting him add more than one.

**How the list is stored.** It's still one string in `attrs_json`, joined with `" | "`. So there's no schema change, the CSV round trip keeps working, and EDITS, the save payload and `sameState()` still compare plain strings. The note's `parent` def in `scrayNameAttrDefs` gains `'multi' => true`. That flag travels to the console and the apps in `attr_defs` like the rest of the declaration, so only code that treats a value as *one thing* has to split it. Studio Parent is unchanged and stays single.
- **`api.php`:** a new `scraySplitMultiAttr()` splits on `|`, trims, drops empty items and folds case (first spelling wins). `scrayCleanNameAttrs` then rejoins with `" | "`, so there's one stored spelling. The 120-character limit now applies to each parent, not the joined string. `scrayNameAttrValues` suggests each parent on its own rather than the whole list.
- **Why the label stays "Parent note":** the console's tiles add an S to the label, and a plural label came out as "PARENT NOTESS".

**The cell (`manage-data.html`).** One chip per parent, each with ×, followed by an input for the next one. The input suggests existing parents, like the other attribute cells.
- **Adding:** a parent is added when you pick a suggestion, press Enter with text typed, or leave the cell with text typed. A parent is *not* added on every keystroke, because the input only ever holds the next item, not the cell's value. The page's `input` handler skips multi cells for that reason, and a `change` handler commits them.
- **Enter:** Enter with text adds it and keeps the focus there for another. An empty Enter still moves down a row like every other cell.
- **Removing:** Backspace in an empty input removes the last parent.
- **Repainting:** `commitMulti()` redraws only that cell and keeps the input alive. A full `render()` would lose focus and the open suggestion list between picks.
- **Escape goes back one step at a time:** first it closes the suggestion list, then it clears half-typed text, and only then does it revert the cell. The first test run showed why: Escape reverted the whole cell at once, so dismissing the dropdown threw away every parent added so far.
- **Everything that counts a value now splits it:** the attribute chip row (a note is counted under each of its parents, and picking either parent shows it), the tiles' distinct count, and the suggestion list.
- The import hint says a multi column takes values separated by `|`.

**Ctrl+D fill-down (`scray-page-kit.js`).** The grid reads a multi cell's value from `data-multi`, not from the half-typed input. `put()` is also how a picked suggestion lands, where it should *add* one parent. Fill-down is a copy, so it goes through a new `putWhole()` that replaces the whole list.

**Apps (`randomiser.js`, identical in both).** `scrayCloudAttrValues(kind, name, def)` returns every parent a cloud value falls under: a list of one for ordinary attributes, the split list for multi ones. The NOTE cloud's Parent row counts a note under each of its parents, and narrowing to a parent keeps any note that has it.

**Tested.**
- **`php -l`:** clean. `scrayCleanNameAttrs` was also run directly:
  - `" Kiss |kiss| Oral ||  POV "` becomes `Kiss | Oral | POV`.
  - All-empty becomes unset.
  - A 121-character parent is refused on save.
  - Studio `A | B` is left untouched.
- **manage-data in headless Chromium, against a mocked API:** 28 checks.
  - Chips render; a picked suggestion, a typed parent + Enter and a parent typed then left all add; a case duplicate is folded.
  - A new parent joins the suggestions; Backspace and × remove.
  - Removing and re-adding the same parent isn't counted as an edit; Escape brings back the saved list.
  - Ctrl+D copies the whole list; arrow keys still move between cells.
  - The save payload is right, the chip filter works as "either parent", and CSV export gives `Kiss | Oral`.
  - No page errors.
- **The cloud functions** were pulled out of `randomiser.js` and run: "neck kiss" with `Kiss | Foreplay` counts under both, and picking Foreplay keeps it.

**Worth knowing.**
- Apps cache the dictionary for 10 minutes. A copy cached before this change has no `multi` flag, so a multi-parent note shows up as one "Kiss | Foreplay" chip until the next refresh.
- The cloud's Parent tallies now add up to more than the number of notes, since a note is counted under each parent.
- A parent name can't contain `|`.

### correction (no bump) — the test files listed in 13.137–13.139 were removed
<!-- 2026-09-14T21:36Z -->

Not a version bump — no app code changed. This is a correction to the record.

#### What happened

The 13.137, 13.138 and 13.139 entries each list a `*.test.js` file among their
changed files, as committed to `scray-native/assets/web/` (and one to
`scray-picker/`). Those files have been deleted. The entries' descriptions of
what each suite proved still stand as a record of how the change was verified;
the files themselves are gone.

#### Why

`assets/web/` is the folder Expo bundles into the iOS app. Ten Playwright suites
(~90KB) had accumulated there one commit at a time across the session, so test
code was shipping inside the app and being served beside the web app. Neither
repo lists Playwright as a dependency — native's devDependencies are
`@types/react` and `typescript` — so the suites could not be run from the repo at
all; they only ever ran in the cloud workspace where Playwright is installed.
Nothing in either `.gitignore` excluded them, so they were tracked.

Picker had received exactly one of the ten (`fls-typing.test.js`), as a passenger
in the 13.139 batch, so the two repos were not even consistently wrong.

Mac spotted it. It is worth naming the failure mode rather than just the fix:
each file was a reasonable addition on its own, and no single step looked wrong.
Nobody looked at the folder as a whole until eleven files were in it. A
per-commit check ("does this file belong in the bundle?") would have caught it at
the first one.

#### Files removed

`scray-native/assets/web/`: `col-panel.test.js`, `dock-fusion.test.js`,
`dock-placement.test.js`, `fls-filter.test.js`, `fls-guides.test.js`,
`fls-typing.test.js`, `mpfs-rows.test.js`, `peek.test.js`,
`player-controls.test.js`, `x-stack.test.js`

`scray-picker/`: `fls-typing.test.js`

#### What this costs

The regression cover described in 13.121–13.139 is no longer runnable from the
repos. Notably lost:

- `dock-fusion` (64 assertions) — the fused row's geometry, the flex freeze, the
  button box at every breakpoint. This is the suite that caught VID/BM and 🌐
  still being 38px tall during the picker port.
- `fls-typing` — that the FLS surface compensates for the keyboard viewport gap.
- `peek` / `col-panel` — that the dock is absent in fullscreen but whole during a
  peek, and that the pills bar goes home while peeking.

What the suites established is written down in the changelog entries, including
the measured numbers, so the reasoning survives. Re-running any of it means
rebuilding the fixture.

#### If they are ever wanted back

They belong in a `tests/` directory at each repo root — outside `assets/web/`, so
Expo does not bundle them — with `playwright` as a devDependency and an npm
script. They read `SCRAY_WEB` to choose which app to measure, so one copy serves
both repos.

### native 13.138 — test: FLS surface stays put while typing in the search pill
<!-- 2026-09-14T21:34Z -->

**native** — `stg-native - 13.138`
Files: `assets/web/player.js`, `assets/web/randomiser.js` (comment only),
`assets/web/VERSION`, `assets/web/fls-typing.test.js` (new)

#### Symptom

In FLS, tapping the search pill and typing made the whole view look like it
jumped upward.

#### What it was not

Two plausible suspects were measured and cleared before the real one was found.

**The title block growing.** As soon as the term starts matching, the bar renders
the matching tag pills, so the title gains a row. The title is anchored at
`top: 50%` with `translate(-50%, -50%)`, which grows a box about its *centre* —
so it looked like the obvious culprit. It isn't: the `ResizeObserver` on
`applyFlsTitleInset` re-pins it, and measurement shows the title's top edge holds
at 93px while the box grows +19px *downward*.

**The search pill moving.** It does move — down 19px — but that is by design and
in the wrong direction for this complaint. `ensureSearchPill()` gives the pill
`order: 99` so it renders last: matching pills land *above* it, which is the
point (you see what your term matched, and the box you're typing in stays nearest
the keyboard). The pill steps down by exactly the row that appeared over it.

Neither moves anything up, and neither moves the video, controls or circles at
all. Whatever the cause was, it had to move **everything at once**.

#### What it actually was

`#inlineVideoContainer` in FLS is `position: fixed`, so it is laid out against the
**layout** viewport.

When iOS opens the keyboard it does not resize that viewport. It **scrolls the
page** to lift the focused input clear of the keyboard, so the visual viewport
slides down the document while the layout viewport stays where it is. Everything
`fixed` therefore appears to travel up by the gap — video, title, pill, controls,
circles, together. Nothing moved relative to anything else, which is exactly why
it read as "the whole thing jumped" rather than as one element misplacing itself.

This is a known problem in this codebase, already solved once. 13.82 hit it with
`#floatingTagPillsBar` ("a bar pinned to `top:0` ends up above what you can
actually see") and introduced `--pills-top-offset`, the measured gap between the
two viewports, published by `adjustForKeyboard()` in `randomiser.js` on every
`visualViewport` resize and scroll. The fullscreen surface was simply never given
it.

#### The fix

One line — the gap added back as a translate, outermost in the container
transform:

```js
transform: 'translateY(var(--pills-top-offset, 0px)) ' +
    (flsPeekActive ? `translateX(${flsPeekShiftPx()}px) ` : '') +
    'translate(-50%, -50%) rotate(90deg)',
```

Three things about that shape are load-bearing:

- **It goes first.** Transform functions compose outermost-first, so ahead of the
  `rotate(90deg)` this is a plain screen-space nudge, in the same space the gap
  was measured in. Behind the rotate it would be 120px sideways.
- **It is a `var()`, not a number.** Custom properties resolve at computed-value
  time, so the inline transform re-evaluates on every `visualViewport` event
  without re-running `applyManualRotationStyles()`. No re-measure, no layout pass,
  nothing to get out of step — and it survives every re-apply for free.
- **It is a difference, not a coordinate.** 13.119's rule was: never write a
  coordinate measured in the visual viewport onto an element laid out against the
  layout viewport. This writes the *gap between* the two, which is the safe form
  of the same quantity.

`randomiser.js` gets a comment only, at the point `--pills-top-offset` is set,
warning that `player.js` now reads it too. The property name is historical — it is
the viewport gap, not a pills-bar offset — but renaming it would diverge
`randomiser.js` from picker's copy for no functional gain, so the name stays and
the comment carries the meaning.

#### Test

New suite `fls-typing.test.js`. It reproduces FLS as `applyManualRotationStyles()
` builds it — including `applyFlsTitleInset` and its `ResizeObserver` — and asserts
against `player.js` that the fixture still matches the source it claims to
reproduce.

```
=== typing: a matching term renders tag pills into the bar ===
  layer                 top before -> after   moved   height +/-
  container                 0 ->     0        0          0
  video wrapper             3 ->     3        0          0
  title block              93 ->    93        0        +19
  video name               95 ->    95        0          0
  search pill             114 ->   133      +19          0
  player controls          40 ->    40        0          0
  circle row              198 ->   198        0          0

=== the keyboard gap: iOS scrolls the page under the fixed surface ===
  container                 0 ->   120     +120     (…and every layer with it)
  PASS  the fixed surface compensates for the gap, so it stays put on screen
```

Headless can't open a keyboard, so the gap half drives `--pills-top-offset`
directly and checks that the surface answers it. That is the mechanism, not the
iOS behaviour itself — the device test is the real confirmation.

##### One thing worth recording about writing this test

The first version hardcoded the transform string in the fixture. Run against the
previous `player.js` it reported **one** failure — the source-drift check — while
the behavioural assertion still passed, because the fixture was compensating for
the gap all by itself. It was proving a fact about the fixture, not about the app.

The fixture now **scrapes the transform out of `player.js`** and applies that.
Re-run against the previous build, the behavioural assertion fails as it should:

```
--- against the previous player.js (should FAIL) ---
  container                 0 ->     0        0
  FAIL  the fixed surface compensates for the gap, so it stays put on screen
        container moved 0px for a 120px gap (want +120)
```

The general lesson, and it applies to several of the fixtures in this repo: if a
test restates a value the code owns, it can only ever test itself. Scrape it or
assert on it — never retype it.

Full set re-run green: `fls-typing`, `player-controls`, `peek`, `col-panel`,
`dock-placement`, `dock-fusion` (64/64), `x-stack`, `fls-guides`, `fls-filter`.

#### Not done, and why

**MPFS has the same exposure.** `body.fullscreen-active #inlineVideoContainer` is
`position: fixed; inset: 0` in both modes, so the same scroll lifts the same
surface. It is not fixed here for one reason: in MPFS the container carries no
transform at all, and giving it one — even `translateY(0px)` — makes it a
containing block for any `position: fixed` descendant, which changes behaviour
permanently for a problem that only exists while the keyboard is up. Doable by
scoping the rule to `.keyboard-active`, but it wants its own check of what is
fixed inside the player in MPFS. Awaiting a decision.

**Picker.** Not applied. Picker's `player.js` predates 13.121 and has neither the
peek branch nor this transform.

### native 13.137 — test: `>` added before `M>` in the MPFS player controls
<!-- 2026-09-14T21:33Z -->

**native** — `stg-native - 13.137`
Files: `assets/web/style.css`, `assets/web/VERSION`, `assets/web/player-controls.test.js` (new)

#### What changed

The play-next button (`>`, `.plyr-play-next`) now appears in the MPFS player
control bar, in the slot immediately before `M>` (`.plyr-basket-quick`).

MPFS control bar, before → after:

```
P            M>  R  F
P   >        M>  R  F
```

#### Why it was a one-line change

`>` already existed and was already built in the right place. `attachPlayNextButton()`
runs before `attachBasketQuickButton()` at all three call sites, and both insert
before `[data-plyr="fullscreen"]`, so `>` lands ahead of `M>` in the DOM with no
flex `order` to undo it. The button was simply being hidden.

It was hidden by a three-way portrait rule written back when "portrait" meant MPB:

```css
body:not(.manual-rotate-landscape) .plyr-random-video,
body:not(.manual-rotate-landscape) .plyr-history-sequence,
body:not(.manual-rotate-landscape) .plyr-play-next { display: none !important; }
```

MPFS is portrait too, so it inherited a hide meant for the mini-player.

#### The fix, and the precedent it followed

`M>` had already hit exactly this problem and been solved. Its hide reads:

```css
body:not(.manual-rotate-landscape):not(.portrait-fullscreen) .plyr-basket-quick {
    display: none !important;
}
```

So `.plyr-play-next` was lifted out of the three-way rule and given the same
shape — its hide narrowed with `:not(.portrait-fullscreen)`, rather than adding
an un-hide override somewhere else.

This matters more than it looks. Narrowing keeps **one rule per button saying
where that button is hidden**. An override would have meant two rules in
disagreement, and the next person to change MPFS visibility would have to find
both. That is the same failure mode logged in 13.136 — a state excluded from
only *some* of the rules describing it — approached from the other side: don't
create the second rule in the first place.

`.plyr-random-video` and `.plyr-history-sequence` stay in the original two-way
rule; they are still MPB-and-MPFS-hidden, FLS-only.

#### Test

New suite `player-controls.test.js`, measuring against the real `style.css` and
`player.js` in headless Chromium:

```
=== MPB ===   shown: P R F
=== MPFS ===  shown: P > M> R F
  PASS  > is shown in MPFS
  PASS  M> is shown in MPFS
  PASS  > comes immediately before M>              > at 1, M> at 2
  PASS  X and H< stay hidden in MPFS, as before
=== FLS ===   shown: P X Xb H< > M> F
  PASS  > is still shown in FLS
  PASS  and still immediately before M>            > at 4, M> at 5
  PASS  attachPlayNextButton runs before attachBasketQuickButton
  PASS  both insert before the fullscreen control, so call order is DOM order
```

Proven to catch the regression: run against the previous `style.css` it fails on
the two MPFS assertions and passes everything else.

```
--- against the previous style.css (should FAIL) ---
  shown: P M> R F
  FAIL  > is shown in MPFS
  FAIL  > comes immediately before M>              > at -1, M> at 1
2 FAILED
```

The suite also asserts the *order* mechanism rather than just the outcome, so if
someone later reorders the `attach*` call sites the test says which cause moved,
not merely that the row looks wrong.

Full set re-run green: `dock-fusion` (64/64), `x-stack`, `fls-guides`,
`fls-filter`, `dock-placement`, `peek`, `col-panel`, `player-controls`.

#### Note

`mpfs-rows.js` no longer runs — it measures the anchor dock in MPFS, and 13.134
removed the dock from MPFS entirely. It is dead along with the orange row guide
(now reachable only during FLS peek) and the dormant `--mpfs-row-1` token. All
three are deletion candidates awaiting a decision.

#### Picker

Not applied. Picker's `player.js`/`style.css` still predate 13.121, so the MPFS
control bar there does not have the structure this change targets.

### native 13.136 — test: the anchor buttons stop auto-hiding while peeking
<!-- 2026-09-14T21:32Z -->

Mac: they keep disappearing while peeking. They did, and 13.134 caused it.

**The video keeps playing behind a peek.** So Plyr still idles its controls away
after its usual dwell, `syncStateClasses` still relays `is-controls-hidden` onto
the overlay root, and the rule that fades the dock to nothing in fullscreen still
matched. A few seconds after the up-swipe, the row Mac had just asked to have
back went to `opacity: 0`.

13.134 put `:not(.is-peek)` on the `FS_ANCHOR_OPACITY` rule — the one that dims
the dock to 0.45 — and **missed the pair below it**, which is the one that
actually hides it. Both carry the exclusion now.

**The same miss in the tap handler.** `dockIsBlind()` tested
`is-fs && is-controls-hidden && collapsed`, all true during a peek with the
controls idle — so a tap on 🔍 or R would have raised the player's controls
instead of pressing the button, which is 13.123's blind-row behaviour firing in
a state that is not blind at all. It excludes peek too.

**The test was the real failure.** 13.134's peek case checked opacity with the
controls *up* — the one situation that already worked — and never entered the
state that breaks. That is not a corner case: it is what happens a few seconds
after you swipe up, every time.

`peek.test.js` now idles the controls during peek and asserts the dock stays at
full opacity, stays present, keeps every child tappable, and that a tap presses
the button rather than waking the player. It also asserts the fullscreen side is
unchanged — there is no dock there to fade.

**Verified against the previous build**, which is the part that makes it worth
having: run against 13.135's `disguise.js` the new assertions fail with
`opacity 0` and the tap raising controls; against 13.136 they pass. A test for a
regression that was never seen to fail is only a guess that it would have.

**Pattern worth naming.** This is the third time in this series that a state was
excluded from *some* of the rules that describe it — 13.123 (the strip's buttons
kept `pointer-events: auto` when the container was turned off), 13.130 (the X
stack left the dock and left 13.123's rule with it), and now 13.134. Each time
the fix was correct and incomplete, because the behaviour is spread across a
group of rules and only one was edited. When `is-peek` or anything like it is
added next, the check is `grep` for every rule carrying the class it modifies,
not just the one the symptom pointed at.

### native 13.135 — test: peek gets the real filter bar back, and COL opens full size above the row
<!-- 2026-09-14T21:31Z -->

Two from Mac on 13.134's peek.

**1. The filter bar was not the page's, because the pills were not on the page.**
`scrayStripBelongsInTitle()` tested `manual-rotate-landscape || portrait-fullscreen`
— both of which are still set while peeking — so `syncNowPlayingStripPlacement`
kept holding `#floatingTagPillsBar` in `.fls-video-title`, where the 13.62 rules
draw it compact, centred and `pointer-events: none`. It could not look like the
full-width pink bar because it was not where that bar lives.

One line: peeking returns false. `scrayReturnNowPlayingStrip` and
`scrayReturnTagPills` already know how to send both home, and the placement runs
off the body-class observer, so entering and leaving peek moves them on its own.
The 13.132/13.133 title-bar rules stop applying at the same moment, because every
one of them is scoped `.fls-video-title > #floatingTagPillsBar`.

**2. COL opened squished, and the number says how badly.** Measured at 402px: the
panel asked for its 62vw — 249px — and got **107**. The dock is a flex row, and
since 13.121 the scrolling strip has been in it at `flex: 1 1 auto`, so an open
COL was a flex item competing with the strip for width and losing most of it. It
was never squished before the fusion because the dock held two buttons and
nothing that wanted width.

Open, it now leaves the flow: `position: absolute`, anchored to the dock's own
bottom-right, so the handle stays where the COL button was and the panel simply
grows upward out of it. Desktop anchors by the top instead, the dock being up
there and a panel growing upward leaving the screen.

**And the row keeps the space it left behind.** Out of flow, COL stops being a
flex item — so the strip grew into the slot and 🔍, VID and 🌐 all slid right,
then slid back on close. A jiggle on every open. `renderOpen()` measures the
collapsed button *before* it leaves the flow and writes the reservation as the
dock's `padding-right`.

**Measured rather than expressed in tokens, and that mattered:** a
`calc(var(--scray-btn-min-w) + 6px)` reservation was 4px out on desktop.
`min-width` is a floor, not the width — the mode tag's text decides the rest, so
the collapsed box differs by breakpoint. The test caught it as a 4px strip shift.

**Tested** by a new `col-panel.test.js` at phone and desktop widths. The width
assertion is the interesting one: "it hits its max-width" would be wrong, since
`max-width` is a cap and the panel is content-sized. What matters is that the
strip no longer decides it — so the panel is opened a second time with the strip
removed from the DOM and the two widths must match. They do: 200px with the row
and 200px without it on a phone, 229/229 on desktop. Plus: out of flow, growing
upward on a phone and downward on desktop, its bottom edge where the COL button
was, and nothing in the row moving by more than a pixel. The peek half is checked
by driving `scrayStripBelongsInTitle` through all four states — idle, MPFS, FLS,
and FLS+peek — with the function extracted from player.js rather than
reimplemented. All six other suites unchanged.

### native 13.134 — test: no anchor buttons over the picture, and peek gives the page back whole
<!-- 2026-09-14T21:30Z -->

Mac, drastically simplifying after 13.132 and 13.133: the anchor buttons are not
wanted in fullscreen at all. Two rules and one relayed class do it.

**Nothing in FLS or MPFS.** 13.132 cut the row down to the frozen three and
13.133 moved those out of the way; the answer was that they should not be over
the picture in the first place. Everything they did is reachable from the circles
— which 13.132 put back — and the one thing that was not, the filter, is
reachable by peeking.

**Except while peeking.** An up-swipe in FLS slides the rotated player aside and
`body.fls-peek` hands the page back — that is what the `:not(.fls-peek)` on every
page-element hide in style.css has always been for. In that state the page is
ordinary, so the dock is ordinary too: the whole row, in its normal place, at full
opacity, with the same buttons it shows when nothing is playing, and the BM/VID
switch back with them. Peek is relayed onto the overlay root as `.is-peek`, and
every dock rule that means "over the picture" excludes it. `applyRowState` treats
peeking as not-playing for the same reason.

**The filter follows.** 🔍 checked for `manual-rotate-landscape` or
`portrait-fullscreen` and opened the fullscreen path; both are still set while
peeking, so it now excludes peek and falls through to the ordinary page paths —
the filter behaves exactly as it does when nothing is playing, which is what was
asked for.

**Two things retired themselves, which is the good kind of change.**

- **The orange row guide.** It marks the anchor row, and there is no anchor row in
  fullscreen any more. `placeRowGuides` drops a line whose target has no box, and
  a `display: none` dock has none — so it needed no code at all. It still appears,
  correctly, while peeking.
- **13.123's blind-row contract.** "Nothing inside the faded row is tappable, and
  a tap wakes it" was about a row that was there but invisible. There is no row,
  so there is nothing to press blind. The assertion is replaced by the simpler
  fact that none of it is rendered.

**⚠️ Worth a decision: the row guide is now nearly dead.** 13.125–13.128 built it
so Mac could see where to tap in fullscreen. With no anchor row in fullscreen it
can only ever appear during FLS peek, where the page is visible anyway. It is
left in because removing a feature is Mac's call, not mine — but it is a
candidate for deletion, along with `--mpfs-row-1` (now dormant: nothing reads the
MPFS dock offset, and it is kept only so the anchors land on the documented row
if they are ever wanted back).

**Tested** by a new `peek.test.js` across four states: nothing playing (dock, row,
eight buttons, BM switch, full opacity), MPFS and FLS (no dock, no row, no search
button, no guide), FLS peek (all of it back, eight buttons, full opacity rather
than the fullscreen fade), and back out of peek (gone again). Plus a source check
that 🔍 treats peek as not-fullscreen.

**Four suites were updated to the new contract, not repaired** — and that is now
worth watching as a habit. `dock-fusion` lost the blind-row section, `fls-guides`
asserts no line where it asserted a line and gained a peek case, `dock-placement`
lost its placement half entirely to `peek.test.js`, and `x-stack`'s guard check
was rewritten to strip comments and assert on the code: a character-window regex
had broken twice as the explanatory comments between its terms grew, which is the
comments being long rather than the guard being wrong.

**A repeat mistake caught in my own fixture:** `peek.test.js` first asked whether
🔍 was visible by reading its own `display`, which says nothing when an ancestor
is hidden. That is 13.130's lesson, made again in the same session. It walks
ancestors now, as `dock-fusion` already did.

### native 13.133 — test: the frozen three move out of the way, and the filter field stops drifting
<!-- 2026-09-14T21:29Z -->

**Where the three sit, measured rather than guessed.** At 402×812:

```
  MPFS   title 133..269 x 28..67       controls full width x 665..724
         circles 348..382 x 612..656   rail full width x 768..780
         -> the dock sat 725..755: one pixel under the controls, thirteen over
            the rail. Which is why 13.132's +8px never felt like enough - there
            was nowhere to go inside that gap.

  FLS    the picture is rotated, so the title is the RIGHT edge (353..392 x
         449..585) and the controls are the LEFT (78..141 x 489..811).
```

So they leave the gap entirely. MPFS puts them **above the circle row**, still
right-aligned — the right-hand column now reads dock, circles, controls, rail
from the top down. FLS puts them **top-right**, the one corner the rotated
picture is not using. Both **upright**, per Mac, not rotated with the content.
With the row gone the dock no longer needs the width, so it shrink-wraps.

The MPFS offset is expressed off `--mpfs-row-3` plus the circle row's height plus
the stack's own 9px of air, so moving the circles moves this with them — the one
thing it has to stay clear of.

**A round trip worth recording:** the first attempt put the MPFS position in a
rule of its own and the dock did not move at all. The phone media query already
carries `.is-mpfs` and `.is-mpfs.is-native` variants, and a block outside it
loses to both on order *and* specificity. It is set at the constant they both
read instead.

**The first circle is mode-dependent**: X^n in MPFS, X^T in FLS. One slot, because
there is one circle group and both modes share it — `scrayRandomCircleMode()`
relabels it from `syncNowPlayingStripPlacement`, which already runs on every body
class change, so the swap rides the signal the rest of the fullscreen furniture
moves on. It clicks the real corner button rather than reaching for the play
function; a `display: none` button still fires its handler on `.click()`, which is
what makes that work while the row is hidden in fullscreen.

**The filter field: three wrong fixes before the right one.** Mac: it appears
perfectly, then disappears the moment he types.

- **Cause 1, the disappearance.** `.floating-tag-search-wrap.is-focused` goes
  `position: absolute`, which its own comment justifies by `#floatingTagPillsBar`
  being `position: fixed`. In the title it is not — 13.62 sets it `static` — so
  the field resolved against whatever was positioned further up, inside the
  player, and in FLS inside the *rotated* container. Made `static`.
- **Cause 2, found by fixing cause 1.** The focused state also takes the input to
  2rem, the magnifier to 1.4rem and the x to 1.9rem, all sized for a full-width
  bar at the top of the screen. In a narrow title strip that reflowed the row and
  carried the field 122px down it. The focused pieces now keep the title's own
  compact metrics.
- **Cause 3, and the real one.** Even compact, focusing *always* changes the
  field's size — the clear x appears — and the title bar centres its children, so
  any width change slides it sideways. Trying to stop the growth failed (a flex
  basis of 0 does not stop an input contributing its intrinsic 20-character width
  to its container's max-content), and left-aligning the bar while focused made
  it worse: that is itself a position change, and moved it 112px.

  The answer is to **spend the movement once**. The field snaps to the full width
  of the bar on focus and is then already as wide as it can get, so nothing typed
  after that can move it. Sized to content instead, every keystroke re-centres the
  row — which is exactly the drift being reported.

**And the test was aimed at the wrong moment.** It measured the focus transition,
when the complaint was about typing. It now types four terms of different lengths
— rewriting the inline width the way `sizeSearchPill` does — and asserts the field
does not move: 0px across all four, in both modes.

**Sixth time for the backticks**, same JS template literal as 13.115, 13.120,
13.121, 13.126 and 13.129. The gate caught it again. At six, the comment style is
the fault rather than the attention — that CSS block should stop being a template
literal.

**A fixture lie caught on the way:** the circle-glyph check called
`window.scrayRandomCircleMode()`, which the fixture never loads — so it asserted
nothing, and the MPFS case "passed" because the fixture's own default glyph
happened to be `Xn`. The function is extracted from player.js and injected now,
and the FLS case fails without it.

**Tested** in both modes: the dock right-aligned and clear of controls, circles,
rail and title; above the circles in MPFS; at the top and untransformed in FLS;
the circle reading Xn/Xt with the swap wired to the body-class signal; and the
filter field static, pinned to the bar, and immobile across four terms of typing.
All five other suites unchanged.

### native 13.132 — test: the row goes back to plain buttons, fullscreen goes down to three
<!-- 2026-09-14T21:28Z -->

Mac, after living with 13.129–13.131: some of it back, some of it changed. Treated
as one bump rather than a series of reverts, because the pieces only make sense
together.

**Nothing playing.** The consolidated X is gone. X^n, Xb and X^T are ordinary
buttons in the row again, after H:

```
  X  R  H  X^n  Xb  X^T  B()  H()
```

One tap each, no stack to open, nothing floating above the row to keep track of —
and with it go the stack's CSS, its placement maths, its outside-tap and
strip-scroll closers, and the capture-phase interception that stopped X's own
first tap. X plays on the first tap again.

They are **moved**, not rebuilt, so their id-bound handlers keep working. X^n
comes out of the parked section it has been in since 13.114, which is a different
container from the row — 13.130's lesson, so each is asked of its own home. Xb is
the one genuine construction: it has never been a corner button, only a control
inside the player, so it is built against the same `window.scrayPlayRandomBookmark`
that one calls.

**New: edge swipes.** In from the left edge opens history, in from the right opens
the basket — the same two panels H() and B() open, without reaching for the row.

Deliberately narrow, because a list that scrolls vertically is underneath it: the
swipe must start within 24px of the edge, travel at least 55px inward, stay more
horizontal than vertical, and be a single finger. It is read-only — never calls
`preventDefault` — so a gesture it declines still does whatever the page was going
to do with it. **Nothing playing only:** in FLS and MPFS the horizontal edges are
the player's own seek and zoom territory, and this must not sit on top of that.

**FLS and MPFS: the row is gone.** Only the frozen three remain — 🔍, 🌐 and COL.
Everything the scrolling row carried is reachable from the circles, which this
bump puts back, so a row of buttons over the picture was duplicating them. Hidden
rather than emptied: the strip keeps its scroll position and its buttons keep
their handlers, so leaving fullscreen brings the row back exactly as it was.

**The anchors rise 8px in MPFS.** They sat 5px off the progress rail, which read
as crowded. 9px is the whole of the available headroom — the control row is at
`calc(6vh + 39px)` and the anchors are 30 tall, so `6vh + 9 + 30` lands *exactly*
on its underside — so this takes 8 and keeps a pixel rather than trusting
sub-pixel rounding not to overlap them on a real screen. Going further means
moving rows 2 and 3 as well, which Mac considered and declined. The orange guide
follows on its own, being measured rather than written down.

**The circles are all eight again**, with one substitution: the F slot is now
**X^n**. 13.129 dropped F, H and B because the anchor row carried them in
fullscreen — and this bump takes that row out of fullscreen, so the circles are
the only way to reach them. F itself is not needed: the pink search pill shows the
term at rest in the title bar. The new circle clicks the real `playRandomWeightedBtn`
rather than reaching for the play function, so there is one implementation.

*(Leaving them built-but-detached in 13.129 is what made this an `appendChild`
rather than an archaeology exercise.)*

**The old filter pill under the title is retired.** `#floatingTagPillsBar` rides
into `.fls-video-title` in fullscreen carrying the pink search pill, which already
shows the current term — so `.fls-filter-pill` was a second box saying the same
thing one line below it. 🔍 focuses the pink pill now, and style.css opts that
pill (and only that pill) back in from the bar's `pointer-events: none`, exactly
as the old one used to for itself — the bar carries the open-basket click handler,
and a stray tap beside a pill should not open the basket.

The builder is **short-circuited behind `SHOW_FLS_FILTER_PILL = false`**, not
deleted: `syncFullscreenFilterPill`, `startFullscreenFilterEdit` and the strip
placement all query for the pill and are already written to cope with it being
absent, so returning null exercises exactly those paths. 13.131's full-width
editing box goes with the pill it styled.

**13.131's blink fix stays** — it was never about the pill. The guard is keyed on
the fullscreen classes, which is what makes it immune to `fls-filter-editing`
being dropped before `keyboard-active` clears.

**Tested**: the idle row in the right order in both the DOM and on screen; no
stack anywhere; X playing on the first tap; Xb still reaching its function; all
four edge-swipe cases (left opens history, right opens basket, mid-screen does
nothing, too-short does nothing, mostly-vertical does nothing — that last one is
list scrolling); swipes standing down in fullscreen; the row hidden and only the
frozen three showing there; all eight circles with the X^n substitution asserted
at the source; the old pill absent and the pink one tappable in the title; and
13.131's blink sequence still clean. 74/74 on the dock suite, guides unchanged.

**Three suites were updated to the new contract**, not repaired: the fullscreen
row can no longer overflow because there is no fullscreen row (the idle row's
eight buttons are checked instead), the consolidated-X section became the
plain-buttons section, and `fls-filter.test.js` now asserts the pill's absence
where it used to assert its width.

### native 13.131 — test: the fullscreen filter becomes a full-width box, and the player stops blinking
<!-- 2026-09-14T21:27Z -->

**1. The filter box.** At rest `.fls-filter-pill` is a small chip under the title
showing the current term, which is right — it is a label. The moment you are
typing into it, it is a filter box, and a 9em input on its own row is a keyhole
to type a search term through.

While `body.fls-filter-editing` is set the pill now takes the whole width of the
title bar and grows to a real type size, staying transparent so the picture reads
behind it. The input loses its own black background and its 9em — the **box**
carries the tint now and the input just fills it. Two classes beat the one-class
rest rules, so nothing needed `!important`, and the resting chip is untouched.

**Two flex details that were not obvious.**

- `flex: 1 1 0` on the input, not `1 1 auto`. An `<input>` has an intrinsic
  20-character width, and with `flex-basis: auto` that is where growing *starts
  from* — so it keeps a chunk of the row to itself instead of filling what is
  left.
- `width: auto` on the bin. style.css sets `button, select, input` to
  `width: 100%` for everything under 1024px — the same trap `#scrayDisguiseGlobe`
  documents from 13.120 — so the bin claimed the entire pill and left the input
  nowhere to grow. The class already beat the bare selector for *padding*, which
  is why only the width went wrong and it presented as a flex problem rather than
  an inherited one.

**2. The blink is a class-ordering race, and the existing guard could not win
it.** Two classes come off at different times:

- `fls-filter-editing` — removed **synchronously** by `endFullscreenFilterEdit()`
  the moment the input blurs.
- `keyboard-active` — removed by the `visualViewport` resize handler, which does
  not fire until the keyboard has finished animating down, several frames later.

In between, `.keyboard-active.search-pill-active #inlineVideoContainer
{ display: none !important }` (which exists so MPB can show the results list
above the keyboard) applies with its guard already gone. The player disappears
for those frames. That is the blink.

The guard is now keyed on the **fullscreen** classes rather than on the editing
flag. `portrait-fullscreen` / `manual-rotate-landscape` are set for the whole
interaction and outlast both of the others, so there is no window left for the
hide rule to land in — it is fixed by construction rather than by getting the
ordering lucky. And the reasoning holds generally: in fullscreen the player *is*
the surface, there is no results list behind it to make room for, so hiding it
for a keyboard is never right there.

(`search-pill-active` is effectively always true since 13.84 put the page's
search pill permanently on screen, which is why this reproduced without any
search term being involved.)

**Tested** by a new `fls-filter.test.js`, in both MPFS and FLS: the chip stays
small at rest and becomes the full content width of the title bar while editing,
the box is transparent and the input carries no background of its own, the type
is at least 14px, the input actually fills the box rather than sitting at its
intrinsic width, and the label swaps for the input. The blink is reproduced by
replaying the real ordering — add `keyboard-active`, drop `fls-filter-editing`
synchronously, then drop `keyboard-active` several frames later — and asserting
the player never computes to `display: none` at any of the three points. Plus a
source check that the guard is keyed on the fullscreen classes, since that is the
property that makes it immune rather than lucky. The other four suites are
unchanged.

### native 13.130 — test: three 13.129 bugs, and the fixture that let two of them through
<!-- 2026-09-14T21:26Z -->

Mac, on testing 13.129: X^n never appeared in the stack, the filter stopped
working, and the X's were see-through with the play/pause button showing behind
them. All three were mine.

**1. X^n was looked for in the wrong container.** It is not in
`.corner-btn-row` — it was retired in 13.114 and parked as a direct child of
`#cornerButtons`, outside the row. 13.129 queried the strip for both X's and
found only X^T.

The first fix swapped the query to the shell and broke it the other way: by that
point the row has already been moved into the dock, which is not in the document
yet, so the shell no longer contains X^T. Neither container holds both. Each is
now asked for its own.

**⚙️ The fixture is the real story here.** 13.129's test hand-wrote the corner row
and put X^n inside `.corner-btn-row` — the exact thing that was broken, asserted
against markup that did not exist. That is the **fourth** fixture of this shape in
this series (13.122's row without `X^T`, 13.125's `addInitScript` never reaching
`setContent`, 13.126's FLS that never rotated). `x-stack.test.js` now **extracts
`#cornerButtons` from the real index.html**, walking div depth so the nested row
comes whole, and asserts up front that the fixture really does park X^n outside
the row. The class of bug is gone rather than this instance of it.

**2. The filter stopped working because 13.129 deleted the only way in.** FLS and
MPFS have had a filter since 13.62: `syncNowPlayingStripPlacement` moves
`#floatingTagPillsBar` into `.fls-video-title`, and `startFullscreenFilterEdit()`
opens an editable pill there. Its one caller was the **F circle** — which 13.129
removed as a duplicate of the anchor row's 🔍, without noticing 🔍 did something
else entirely (scroll the page to a search box that is behind the picture).

🔍 now calls `startFullscreenFilterEdit()` when `manual-rotate-landscape` or
`portrait-fullscreen` is set, before any of the page paths, and synchronously
inside the click so iOS still raises the keyboard.

**13.129's style.css block is deleted too.** It tried to un-hide the pills bar in
its *page* position for MPFS — but in fullscreen the bar is not in its page
position, and the 13.62 rules already un-hide, place and fade it where it
actually is. It also only overrode `display` while the hide rule sets
`visibility: hidden !important` as well, so it achieved nothing beyond fighting
the mechanism that works. **The test passed because it only checked `display`.**

**3. The X's were translucent because the dock is.** In fullscreen the dock is
held at `FS_ANCHOR_OPACITY` (0.45), and opacity on an ancestor cannot be undone by
a child — so a stack inside the dock was 0.45 whatever it asked for, and the
play/pause button showed through. The stack now hangs off the overlay **root**,
which is `position: fixed; inset: 0` and therefore a full-viewport frame for an
absolutely positioned child: same container-relative arithmetic the row guides
use, no viewport mixing for 13.119's drift to get into.

**That move caused a regression, which the 13.121 suite caught.** 13.123's
"nothing inside the faded row is tappable" rule hangs off the *dock*, so leaving
the dock took the stack out of it and `playRandomTimeBtn` came back as tappable
while invisible — the exact bug 13.123 existed to fix. The blind state is now
stated for the stack too. (The suite's own check was also sharpened: it treated
`pointer-events` as the whole answer, when an element inside a `display: none`
subtree is untappable regardless. It walks ancestors now.)

**Tested**: X^n and X^T both in the stack and both out of the strip; the stack
opaque in fullscreen and demonstrably not a dock descendant; first tap opening
without playing and second tap playing exactly once; 🔍 calling
`startFullscreenFilterEdit` ahead of the page paths, gated on the fullscreen
classes, with the function still exposed for it; and 13.129's rival CSS gone.
72/72 on the dock suite, both guide suites unchanged.

### native 13.129 — test: the anchor row follows the app's state, and one X replaces four
<!-- 2026-09-14T21:25Z -->

Four changes from Mac in one bump, on his call.

**1. The row depends on what the app is doing.**

```
  nothing playing   X  R  H  B()  H()          frozen: 🔍  BM  🌐  COL
  MPFS / FLS        X  >  H  B()  H()  <  B    frozen: 🔍      🌐  COL
```

R drops out in fullscreen deliberately — the X family covers random while you are
watching. `>`, `<` and B (random basket) only appear once something is playing,
which is the only time they mean anything.

Buttons are hidden, not removed: every one is wired by id elsewhere, and the
parked-button rule (a missing element is a silent dead listener) applies just as
much to a button that comes back. Order comes from flex `order` rather than
reshuffling the DOM, so the markup keeps describing the tap order it is the
record of.

**The BM/VID switch goes in fullscreen**, via a CSS rule rather than the `hidden`
property — scray-views.js owns that property and re-asserts it on every toggle,
so the two would have fought.

**2. One X instead of four.** X^n, X^T and Xb now live in a stack that opens
*above* X. First tap opens; a second tap on X plays the regular X, and the stack
stays up so another can be tapped. It closes on a tap anywhere that is not one of
the X's, on a strip scroll (the X moves out from under it), and — in fullscreen —
when the player controls go, since a stack left open over a faded row would be
tappable-but-invisible, which 13.123 was entirely about.

The first tap is swallowed by a **capture-phase** listener on X, so randomiser.js's
own click handler never sees it and opening the stack cannot also start a video.
Once open, X is let through untouched.

X^n and X^T are **moved** out of the strip, so their id-bound handlers keep
working; X^n was parked `display:none` in the markup (retired 13.114) and comes
back here. Xb has never been a corner button — it exists only inside the player
controls — so it is built here against `window.scrayPlayRandomBookmark`, the same
function that one calls.

The stack sits inside the **dock**, not the strip: the strip is `overflow-x: auto`
and would clip a popup dead. Its left offset is measured against the dock's own
rect — same containing block, one rect batch, no viewport arithmetic (13.119).

**3. The filter works in MPFS.** `body.fullscreen-active` hides
`#floatingTagPillsBar` with the rest of the page furniture — and on a phone that
bar is where the search pill lives, `#searchFilterRow` being `display: none`
under 1024px. It is let back through in MPFS, transparent over the picture (the
pills at 0.72; the bar itself was already `background: transparent`), and faded
out with the player controls via `:has(.plyr--hide-controls)` on body, since that
class lives on a descendant and the bar is a sibling of it.

**MPFS only.** FLS rotates the picture over the whole screen and has no page
underneath to filter against.

**4. Three circles removed.** F, H and B duplicated 🔍, H/H() and B()/B, which are
now a thumb's width away in the anchor row. Five circles remain: BM, ★, RN, −, +.
They are still *built* — the handlers and pause-menu tap plumbing cost nothing
detached — just not appended, so restoring one is a single `appendChild` rather
than an archaeology exercise.

**Fifth time for the backticks.** A comment for the X stack's CSS used them inside
the same JS template literal that caught 13.115, 13.120, 13.121 and 13.126. The
gate in the test run caught it again.

**Tested** by a new `x-stack.test.js`: both rows in the right order with the right
members, no R in fullscreen, the BM switch appearing and disappearing, X^n/X^T
actually relocated into the stack, first tap opening without playing (asserted
against a stand-in for randomiser.js's handler, so a leak would show), second tap
playing exactly once, Xb reaching `scrayPlayRandomBookmark`, the stack surviving
those taps, closing on an outside tap, and closing when the controls hide. Plus
the filter bar shown and transparent in MPFS, faded with the controls, absent in
FLS, and a static check that the circle group is five without F/H/B.

**Two assertions in the 13.121 suite were updated, not fixed** — they described
the old design. Dock child order now ignores out-of-flow children, since the X
stack is `position: absolute` and not part of the row's layout; and "the strip
overflows" now checks the fullscreen row, because the idle row's five buttons fit
at 402px, which is the new behaviour working rather than failing. 72/72 again,
and the three guide suites are unchanged.

### native 13.128 — test: one guide, through the centre of the anchor row
<!-- 2026-09-14T21:24Z -->

Mac dropped the player-controls guide and asked for a single line running through
the middle of the anchor row instead of a pair bracketing it.

**Most of this bump is deletion, and the deletion is the interesting part.** The
controls guide is what forced all the machinery 13.127 added: FLS rotates
`.plyr__controls` 90° into a column, so the lines had to work out which way a row
ran and switch axis accordingly — vertical pair in FLS, horizontal pair in MPFS,
decided by measuring the rect. The anchor row lives in **this overlay** rather
than in the player, so it is never rotated. With the controls guide gone, a
horizontal rule is correct in both modes and the orientation logic, the second
line of each pair, and the `.is-vertical` CSS all go with it. Nothing left here
asks which mode is running.

The line is centred rather than edged: `top = rect.top + rect.height / 2 - 1`,
the `- 1` being half the line's own 2px so it is centred on the row rather than
starting at the centre.

Unchanged and still the point: it belongs to the double-tap grid, not the
controls — up only while `body.scray-guides-awake` is set, with that grid's own
asymmetric timing. And the placement is still container-relative from a single
rect batch, on the rising edge of the awake flag plus resize, for the reasons
13.119 wrote down.

**Tested** in both modes and, for FLS, both viewports: exactly one line exists and
none for the controls; the anchor row is horizontal and so is its guide; the line
runs through the row's centre (mid 64 in MPFS, 761 and 377 in the two FLS
viewports); it goes when the grid sleeps and is re-measured on the next wake. The
FLS fixture still applies the real rotation and still asserts the controls came
out as a column first — nothing is drawn on them now, but if that stops being
true the fixture is no longer testing FLS. The 13.121 suite still passes 72/72.

### native 13.127 — test: the row guides bracket each row, and turn vertical for the rotated FLS controls
<!-- 2026-09-14T21:23Z -->

*(Superseded in part by 13.128, which removed the controls guide. Kept for the
fixture lesson, which is the durable half.)*

Mac sent a screenshot of FLS with the lines he wanted drawn on it, and said to
scrap both of the ones 13.126 produced.

**Why 13.126's FLS lines were wrong: the fixture never rotated.** FLS is not a
set of body classes, it is `applyManualRotationStyles()` — the player container
gets `width: screenH; height: screenW` and
`transform: translate(-50%, -50%) rotate(90deg)`. So `.plyr__controls` is a tall
narrow **column down the left** in FLS (measured: 63×322 on a portrait viewport,
63×812 on a landscape one) and an ordinary wide row in MPFS.

13.126's fixture set the classes and stopped there, so it measured an unrotated
control row, drew a horizontal line on its top edge, and passed. On the device
that line lay across the picture and marked nothing. **Third fixture failure of
this exact shape in this series** — 13.125's `addInitScript` not reaching
`setContent`, 13.122's four-button row without `X^T`, and now this. The pattern
is always the same: the fixture models the mode as *the flags the mode sets*
rather than *what the mode does*. `fls-guides.test.js` now applies the rotation
and asserts the controls actually came out as a column **before** asserting
anything else, so a fixture that stops rotating fails loudly.

13.127's answer was to measure which axis each row was thin in and bracket it on
that axis — right, and no longer needed once the controls guide was dropped in
13.128.

### native 13.126 — test: row guides bound to the tap grid, and drawn in FLS too
<!-- 2026-09-14T21:22Z -->

Two corrections to 13.125 from Mac. The guides belong to the **double-tap grid**,
not to the controls — the point of them is knowing where to tap, so they should
come up when the grid does. And they should be drawn in FLS as well as MPFS.

**1. The gate was wrong, and style.css already said so.** 13.125 hung the guides
off `is-controls-hidden`, so they were up whenever the controls were. The tap grid
has a different contract, written down right next to it:

> The double-tap grid shows only while you're tapping the picture … **not with
> the controls**, and not for a scrub. Up at once, and gone almost as fast.

`body.scray-guides-awake` is that flag — set from the touch, cleared ~300ms after
the taps stop. The overlay is a sibling of `body` and cannot see body classes, so
`syncStateClasses` mirrors it as `.is-guides-awake`, the same relay `is-mpfs` and
`is-controls-hidden` already use. No new observer: the body class observer added
in 13.119 already fires on it. The asymmetric timing is copied deliberately —
instant up, `0.1s` out — rather than approximated.

**2. FLS forced the lines to be measured rather than declared, and that is the
substantive finding.** MPFS's rows are declared (`--mpfs-row-1/2`, 13.125) and
could be drawn straight from CSS. FLS's are not. Measured:

```
  FLS, portrait viewport 402x812    dock 36–66    controls 57–120
  FLS, landscape viewport 812x402   dock 10–40    controls 184–247
```

No pair of numbers is right in both, and FLS is reachable either way. A
hard-coded line would have been a line that lies — worse than no line at all,
when the whole purpose is telling you where to tap. So `placeRowGuides()` reads
the dock and `.plyr__controls` and puts each line on that row's **top edge**: the
boundary between picture and furniture, which is the edge the question is
actually about. (13.125 drew them at the rows' bottom offsets, which read as
underlines; the top edge is the one that says "don't tap below here".)

**Measuring is what 13.119 and 13.121 warned about, so it is done in the one
shape that is safe.** Both rects come from the same batch and the offset is
expressed against the guide container's *own* rect — the element the line is
positioned inside. 13.119's bug was writing a coordinate measured in the VISUAL
viewport onto an element laid out against the LAYOUT viewport, two systems that
diverge the moment Safari's toolbar collapses; container-relative arithmetic has
no second system in it, so there is nothing to diverge. And it runs on the
discrete moment the guides wake — the rising edge of `is-guides-awake` — plus
resize and orientationchange. Never in a loop, never mid-animation, which was the
other half of what drifted: only opacity animates on these rows, their positions
are CSS-anchored.

Also, that 402×812 FLS reading is worth noting on its own: **dock 36–66 against
controls 57–120 is a 9px overlap**, live, in forced-rotation FLS. Not touched
here — FLS's rows were not asked for — but it is the same class of problem 13.124
fixed in MPFS, and now there is a harness that shows it.

**Tested** by two harnesses. `mpfs-rows.test.js` gained the new contract: each
line on the top edge of its row, orange at the right alpha, visible while the
grid is awake, **gone when the grid sleeps even with the controls fully up** —
which is the whole of correction 1 — and back on the next wake. A new
`fls-guides.test.js` runs FLS at both viewports and asserts the overlay reports
`is-fs` without `is-mpfs`, the guides are drawn, and each line lands on its row's
top edge in both — 66/120 in one and 40/247 in the other, from the same code,
which is the proof that measuring was the right call. The 13.121 suite still
passes 72/72.

### native 13.125 — test: orange row guides for the anchor and control rows
<!-- 2026-09-14T21:21Z -->

Mac wanted the gesture grid to say what is under the thumb, not just which zone
you are in: lines marking the anchor row and the control row, orange at 70%
transparent.

**The three row offsets became one source of truth first.** They were written in
three files — `disguise.js` for the dock, `player.js` for the controls,
`style.css` for the circles — which is fine for three rows nobody draws, and not
fine the moment something has to draw a line *on* one of them. A line copied from
a second place is a line that goes stale. So `:root` in style.css now holds
`--mpfs-row-1/2/3`, and all three consumers read them: the dock positions with
`var(--mpfs-row-1)`, `applyFullscreenOffsets()` writes `var(--mpfs-row-2)` inline,
the circles rule uses `var(--mpfs-row-3)`, and the guides draw at rows 1 and 2.
A guide and the row it marks now cannot disagree.

**The lines live in the disguise overlay, not in `.fls-tap-guides`** with the rest
of the grid, for two reasons that both had to be checked rather than assumed:

- The guide container is **bounded** in MPFS — `top: 33.333%; bottom: 152px`, it
  *is* the gesture band — so a child of it cannot reach down to rows that sit
  below 152px. Both new lines do.
- It lives inside `.plyr__video-wrapper`, which the zoom gesture transforms. A
  transformed ancestor becomes the containing block for `position: fixed`, so a
  fixed child there would drift with the zoom.

The overlay root is a sibling of body, untransformed, and already carries the
`is-mpfs` and `is-controls-hidden` classes `syncStateClasses` mirrors onto it — so
the lines fade with the player controls exactly as the tap guides do, with no new
wiring. Appended before the dock so they paint under it rather than across its
buttons.

**2px, not the tap grid's 1px.** At alpha 0.3 over moving picture a hairline is
not reliably visible.

**Tested** by extending the 13.124 harness: each line must report the same
distance from the screen edge as the row it claims to mark (49 and 88), the
computed colour must be `rgba(255, 140, 0, 0.3)`, the container must be shown in
MPFS, and its opacity must go to 0 when the controls idle away. The 13.121 suite
still passes 72/72.

**Not drawn:** the circle row. Row 3 has its own custom property and would be one
line, but it was not asked for.

### native 13.124 — test: the MPFS bottom rows rotated
<!-- 2026-09-14T21:20Z -->

Mac: anchor buttons to the bottom where the player controls are, controls up to
where the circles are, circles up to where the anchors were. Visibility and
tappability as in FLS.

**What was actually there.** Measured at 402×812 against the real stylesheet,
rather than read off the constants — which would have been wrong, because the
live offsets for the controls and the progress rail are written **inline from
player.js** and the CSS values are only pre-JS fallbacks:

```
  progress rail     32 – 44    (h 12)
  player controls   49 – 108   (h 59)
  circle pause row  118 – 162  (h 44)
  anchor dock       149 – 179  (h 30)   <- overlapping the circles by 13px
```

That 13px overlap was live before any of this, and was invisible because the six
circles only exist while paused. Rotating the rows by simply swapping the three
numbers would have made it much worse — the controls are 59 tall and the old gap
between row 2 and row 3 was 31px, so controls-at-118 would have run straight
through circles-at-149.

**So the rows were recomputed rather than swapped.** Row 1 is 6vh, exactly where
the controls used to sit, so the bottom row lands where the thumb already expects
a control row. Each row above is the one below it plus that row's measured height
plus a 9px gap:

```
  row 3   circle pause row   calc(6vh + 107px)
  row 2   player controls    calc(6vh + 39px)
  row 1   anchor dock        6vh
  ----    progress rail      4vh              (unmoved)
```

Result: `49–79`, `88–147`, `156–200`, **no overlaps anywhere**. (13.125 moved
these three values into `--mpfs-row-1/2/3` on `:root`; before that they were
written in the three files below.)

**Three files, because the three rows live in three places** — which is the real
reason this looked harder than it was:

- **disguise.js.** `MOBILE_BOTTOM_OFFSET_MPFS` goes from `calc(7vh + 62px)` to
  row 1, and the MPFS rules drop the `env(safe-area-inset-bottom)` term the other
  states carry. Row 1 has to land exactly where the controls were, and those are
  anchored at a plain 6vh with no inset of their own — adding one would float the
  dock above the row it is replacing. Native takes no extra lift for the same
  reason, so `.is-native` restates the same value purely to out-weigh the
  `.is-native` portrait rule, the same trick landscape already uses.
- **player.js.** `FULLSCREEN_CONTROLS_BOTTOM_VH = 6` becomes
  `FULLSCREEN_CONTROLS_BOTTOM` — a CSS length now, not a bare number. MPFS-only
  by construction: `applyFullscreenOffsets()` returns early while
  `manualRotationActive`, so FLS never reaches it.
- **style.css.** The circles' `bottom: 118px` becomes row 3, and row 2 gains a
  pre-JS fallback at
  `body.portrait-fullscreen:not(.manual-rotate-landscape) .plyr__controls`.
  Without that, the first paint of MPFS puts the controls at the shared 7vh rule
  — on top of the dock now sitting at row 1 — until `applyFullscreenOffsets()`
  runs. FLS never matches the selector.

**Visibility and tappability needed no work.** The dock's rules key off `is-fs`,
which 13.122 defined as FLS *or* MPFS, so 13.123's contract already applied here:
faded with the player controls, nothing inside tappable while faded, and a tap in
the region raising the controls rather than pressing blind.

**Worth watching on the phone.** The progress rail sits at 32–44 and the dock now
at 49–79, a 5px gap. It was not asked to move and has not, but the anchor row is
now directly above the scrub rail rather than well clear of it — if scrubbing
feels cramped, moving the rail down or row 1 up is the knob.

**Tested** with a new harness, `assets/web/mpfs-rows.test.js`, which renders the
real MPFS stack at 402×812 against the real style.css and disguise.js, applies
the inline offsets exactly as `applyFullscreenOffsets()` does, and prints every
row's bottom, top and height plus any pairwise overlap. It scrapes the offsets
out of player.js as written, so the fixture cannot drift from the app — when the
controls constant changed shape from a number to a string, the harness failed
loudly rather than measuring a stale value. The 13.121 suite still passes 72/72.

**Stale comment worth knowing about.** `.fls-tap-guides`' MPFS floor is
`bottom: 152px`, and its comment derives that from the circles sitting at
118 + 34. The circles have moved to row 3 (156), so the arithmetic in that
comment no longer holds — but the number still matches `MPFS_BAND_BOTTOM_PX` in
player.js, which is what actually keeps the drawn grid and the live gesture zones
in step, and the band still clears the circles by 4px. Worth tidying when the
band is next touched.

### native 13.123 — test: COL drawn as a corner button, and the faded row is untappable but wakes on tap
<!-- 2026-09-14T17:48Z -->

Two from Mac, both about the fused row behaving like one thing rather than two.

**1. COL is a button, so it is drawn as one.** Collapsed, it was still wearing the
menu's skin — a white 10px pill with a grey hairline and a shadow — which read as
a stray UI element parked in the row rather than the last button in it. It now
takes `.burger-btn`'s look as well as its box: `#333`, 4px corners, white type,
no border, no shadow, and the same `min-width` as everything else. The mode tag
is the button's label now, so it goes white too — restated against both the plain
and the `.has-mode-tag` handle rules, since the tag rule carries its own grey and
would otherwise keep winning.

Strictly `.is-collapsed`. **Expanded it is a menu again** and keeps the white
card, which is what makes it readable over a video.

**2. The blind row was fully tappable — a 13.121 regression, and mine.** In FLS
and MPFS the row fades out with the player controls. The rule turning it off
listed `#scrayDisguiseStrip` and each frozen button by name, which was right
until the fused row arrived: `#scrayDisguiseStrip .burger-btn` sets
`pointer-events: auto`, and that beats inheritance from the strip. So every
corner button inside the scroller stayed perfectly pressable while invisible.
Mac hit exactly that.

The fix is one descendant selector — `… :has(…is-collapsed) *` — which
out-specifies both `.burger-btn` rules with no `!important` needed. **Lesson
worth keeping:** turning `pointer-events` off on a container does nothing to a
descendant that sets it back on. Naming the container is not naming its contents.

**And a tap there now wakes the row rather than doing nothing.** The dock itself
becomes the catcher — `pointer-events: auto` on it while blind, the one place in
the file it is ever auto — and a capture-phase `pointerdown` raises the controls
and stops the event. One tap to wake, a second to press; never the blind press.
It goes through `scrayRaiseControlsForTouch`, newly exposed on window in
player.js, because that re-arms Plyr's hide timer too, so the row stays up for the
usual dwell instead of vanishing again immediately. `scrayShowControlsNow` is the
fallback — it reveals but does not re-arm.

Both halves apply to FLS *and* MPFS: the rule keys off `is-fs`, which 13.122
defined as either.

**Tested**: 72 assertions. The new ones drive the real thing rather than reading
CSS — with the controls hidden, a synthetic `pointerdown` aimed at where a corner
button sits asserts that nothing is pressed, that the hit lands on the dock
rather than a button under it, that the controls were raised, and that the row is
back afterwards. Plus: nothing inside the blind row has live pointer-events, and
COL's radius, background, border and handle colour match `.burger-btn`.

### native 13.122 — test: one button box across the fused row, and a left inset
<!-- 2026-09-14T17:47Z -->

Mac, on seeing 13.121: match the anchor buttons to the corner buttons, and inset
the row so the first button starts where the second one was.

**One box, and it is the corner button's**, because that is the one there are ten
of. The anchor buttons had been carrying their own sizes — 38px tall on a phone
against the corner row's 30 — which nobody could see while they were separate
rows and everybody could see the moment they shared one. `--scray-btn-h` and
`--scray-btn-min-w` on the dock now drive every button in the row, COL's
collapsed box included.

**30px, not the 27 a corner button measures on its own.** `X^T`'s superscript
makes that one button 30 tall, and a flex row stretches its siblings to match, so
30 is what the corner row has always actually been. The first pass set the token
to 27 from a measurement taken on a four-button fixture that happened not to
include `X^T` — the test caught it immediately (`corner 30 | search 28 | view 27
| globe 27 | COL 29`, five different heights in one row).

The height is now **pinned** on every button rather than left to whichever
happens to be tallest, and the strip is `align-items: center` rather than the
default stretch. Adding or removing `X^T` later therefore cannot silently resize
the whole row, which is the failure mode the 27-vs-30 mistake was a preview of.

COL needed `box-sizing: border-box` alongside its pinned height: its 1px border
was pushing it one pixel taller than the buttons beside it.

**The inset** is `padding-left: calc(var(--scray-btn-min-w) + 6px)` — one button
and one gap — on the strip. Padding rather than margin, deliberately: it belongs
to the scrolling content, so buttons pass through it as you scroll instead of
stopping at a hard edge, and the strip keeps its full width for measuring.

**Tested**: 56 assertions, the suite from 13.121 plus four — every button in the
row exactly `--scray-btn-h`, nothing narrower than `--scray-btn-min-w`, the inset
at 38px, and the first strip button landing where the second one used to.

### native 13.121 — test: the corner buttons move into the anchor dock, scrolling behind four frozen
<!-- 2026-09-14T17:46Z -->

Picker untouched at 13.126.

**Mac's idea.** The anchor buttons are the future of the corner buttons, so fuse
the two. All corner buttons to the left of the anchors, the whole row scrolling
because it is too long, and a frozen group on the right that never scrolls away —
four of them: the existing three plus 🔍.

**Why this is a deletion, not an addition.** The corner row and the anchor
buttons have been two separately positioned rows sharing one baseline, held apart
by a hand-written 92px reserve — `ANCHOR_RESERVE` — restated across six
`!important` blocks in style.css (13.122, 13.123). That number is the dock's own
offset plus its measured width plus air, so every button added to either side
made it wrong again, and 13.123 shipped only after finding that patching one of
the three landscape blocks left the row still overlapping by 74px.

Fused, there is no reserve, because there is no gap to maintain. The two rows are
one flex row:

```
[ ------- strip, scrolls ------- ][ 🔍 ][ VID/BM ][ 🌐 ][ COL ]
                                  \_________ frozen __________/
```

**The freeze needs no code.** The four on the right are ordinary flex items at
their natural width; the strip is the only one that flexes, so it takes what is
left and scrolls its overflow. `min-width: 0` on the strip is load-bearing — a
flex item will not shrink below its content width without it, so the strip would
push the frozen four off the screen instead of scrolling.

**How it is done.** `#cornerButtons`' inner `.corner-btn-row` is **moved** — not
copied — into the dock at build time and renamed `#scrayDisguiseStrip`; 🔍 comes
out of it to join the frozen group. Moving rather than rebuilding means every
handler bound by id is still bound to the same node, and no id changes. The shell
stays in the DOM, hidden, because it still holds the retired parked buttons whose
handlers are wired by id — the same reason they were parked rather than deleted.

Moving it out of `<body>` has two effects, both wanted:

- `body.fullscreen-active:not(.fls-peek) #cornerButtons` no longer reaches it, so
  the row survives fullscreen instead of being hidden outright — and as a dock
  child it now fades with the player controls, which is what Mac asked for. The
  whole row, scroller included, not just the frozen four.
- Every other `#cornerButtons` rule stops applying too: the centring, the
  history-panel left-shifts, the three right-anchor blocks, the reserve. They are
  dead rather than fighting, and are the cleanup once this is proven.

**The dock now spans the width.** It was shrink-to-fit because it held two
buttons; it is stretched to the opposite edge so the strip has somewhere to
scroll. Safe because the dock is `pointer-events: none` with only its children
opting back in, so the empty part of the row is not a dead zone over the page —
the property 13.119 added for the gap between 🌐 and COL now covers a whole row.

**Desktop too**, per Mac, but with the dock staying exactly where it is: still
top-right, COL still at the right edge, the strip extending leftward from the
frozen group. Nothing a desktop user already reaches for moves.

**One behaviour change worth knowing.** Tap-off-to-collapse tested
`dock.contains(e.target)` — correct when the dock was two buttons, wrong now that
it contains the whole corner row, since tapping R or X would have left an open COL
panel sitting over the app. It now tests the panel's own furniture (COL, 🌐,
VID/BM) instead. 🔍 deliberately closes the panel: it scrolls the page out from
under it anyway.

**Two bugs found by the test, both fixture-shaped.**

- **A detached subtree.** The search button silently stayed in the scroller and
  the frozen group was three wide. `document.getElementById('jumpSearchBtn')` ran
  *after* the strip had been appended to the dock — and the dock is not in the
  document until `root.appendChild()` at the end of `build()`, so the whole row
  was a detached subtree, which `getElementById` cannot see into. It now queries
  the strip, before the move.
- **The fixture was testing the wrong surface.** `addInitScript` did not reach
  `setContent`'s `about:blank`, so `IS_NATIVE` came out false and the "native" run
  was silently exercising Picker — 🌐 was never drawn. The stub is inline in the
  fixture HTML now, and the suite asserts `is-native` matches the surface it
  claims to be testing before asserting anything else. Same lesson as 13.125: the
  fixture was wrong, not the assertion.

**Fourth time for the backticks.** The explanatory comment for the strip's CSS
used backticks inside the same JS template literal that caught 13.115 and 13.120.
`node --check` caught it again, and the run now has a hard gate that counts
backticks inside the CSS block and exits non-zero.

**Tested** in headless Chromium against native's real style.css and real
disguise.js, at 402×812 portrait (both surfaces), 812×402 landscape and 1400×900
desktop. Covers: the row moved with its ids intact and the shell hidden with its
parked buttons kept; the dock spanning the width; child order; `min-width: 0`;
the strip overflowing and scrolling; the strip stopping at the freeze line and
never running under the frozen four; the four sitting in a row without
overlapping and reaching the right gutter; the shadow; a shared baseline in
portrait and landscape; and the full MPFS cycle — 0.45 with controls up, 0 and
untappable when they idle away, back when they return. The suite lives at
`assets/web/dock-fusion.test.js`.

**Not covered:** actual touch-scrolling on a device, and whether the visible
button count at 402px is enough before scrolling gets annoying. Both are phone
questions.

#### ⚠️ Tooling note: silent no-op writes to the device

Twice in this session `device_commit_files` returned `written` for
`assets/web/disguise.js` and the bytes on disk did not change — the file's mtime
updated, but the content was the previous version. Both times the app was
therefore showing the previous bump, which is how it was noticed.

**The pattern, and the workaround.** Both failures reused a staging path that had
been overwritten with new content since the last commit from that same path. The
write appears to go out with the *previously seen* content for that path. Writing
each bump from a **fresh, uniquely named staging directory** worked first time —
including 13.123, committed that way from the start with no retry.

So: one new staging directory per bump, and **read the file back and compare
before telling Mac it has landed.** A `written` response is not evidence on its
own.

### native 13.120 — stable: the index page holds both views, Videos and Bookmarks
<!-- 2026-09-14T16:03Z -->

**What Mac asked for.** Stop flipping between two pages. One page, a Videos view
and a Bookmarks view, toggled by a button, with the filters shared across the
switch so a tag or performer spotted in a bookmark row can be taken straight back
to the full library — and one page to maintain instead of two.

**Why this was much smaller than it looked.** The 13.37 rebuild had already done
most of it without meaning to:

- `bookmarks.html` was regenerated from `index.html`, so the two shells differ by
  76 lines and most of that is drift, not design — the bookmarks copy never got
  wholesale mode or `scray-stash-edit.js`, and its corner row still carries
  buttons retired in 13.114.
- Every bookmark-aware branch in the shared code tests `video.__bmStartAt != null`
  on the ENTRY — 13 sites in render.js, 12 in player.js, 2 in randomiser.js.
  Not one asks which page it is on. So a page that shows either kind of row needed
  no changes there at all.
- 13.114 gave the index page its own note facet (`'note'` in
  `SCRAY_FACET_CLASSES`, the NOTE button, both filter sets). That made
  bookmarks-page.js's private note Sets, its own pill painter, its NOTE binding
  and its term-count and Clear-all overrides redundant — about 80 lines deleted
  rather than ported.

**The shape.** `bookmarks-page.js` becomes `scray-views.js`. The four pipeline
overrides stay exactly what they were — `getFilteredVideos`, `matchesSearchQuery`,
`updateVideoStats`, `scrayFacetCounts` — but each now asks which view is showing
and hands straight back to the original in Videos view, so the main list is
bit-for-bit what it was. The shared filters need no code: `scrayFacetFilters` and
friends were always window globals and only ever died at navigation.

**Three things had to be decided rather than discovered.**

- **Note excludes change granularity between the views.** In Videos, "− kiss"
  means "no video that has a kiss bookmark" and `getFilteredVideos` drops the
  whole record — right, because the row is the file. In Bookmarks it means "not
  the kiss bookmarks", and dropping the record would take the same video's other
  bookmarks with it. So in Bookmarks view the note exclude set is lifted out for
  the base pass (restored in a `finally`) and re-applied per entry afterwards.
  Includes need no such care: the base pass keeps a video if ANY of its notes
  match, and the per-entry filter then narrows to the matching bookmarks, which
  is a narrowing of the same question rather than a different one.
- **One shared sort, dropping keys that don't apply.** `note` and `bmtime` read
  fields only an entry has, so they come out on the way back to Videos via a new
  `scrayListSortDrop`. Left in, they would sort the whole main list by `undefined`
  and read as a broken sort rather than an inapplicable one. The video keys need
  no care in the other direction — an entry is a clone of its video and still
  carries every one of them.
- **Always boots into Videos; the mode is not persisted.** A reload is a clean
  start, which also means nothing has to be restored before first paint to stop
  the list grid flashing the wrong column count — the `--lc-cols` class is
  toggled on `html` at switch time rather than added as the script parses.

**Also.** Open rows are cleared on every switch: a row key is the video's id in
Videos and `id@time` in Bookmarks, so one carried across could never match a row
again and would sit in the set for the rest of the session, re-opening a row the
moment you switched back. `scrayOpenListRows` is exposed for that.

**A latent bug fixed on the way.** `scrayTotalFilterTerms` counted
`['tag', 'studio', 'performer', 'stashtag']` — written before `'note'` was a
class. A note-only filter therefore counted as no terms at all: the intersect and
Clear all pills stayed away, and the bookmarks page had been quietly adding notes
back on top of it. It now runs off `SCRAY_FACET_CLASSES`, the same fix 13.114
applied to the exclude sets and for the same reason. **Watch for:** the intersect
and Clear all pills now appear on the index with only notes picked, where they
previously did not.

**The switch.** A green VID/BM button on the disguise dock, first in DOM order so
it sits left of 🌐 and the COL panel. Built there because the dock is the one
element already anchored correctly on every screen and in every fullscreen state —
anywhere else would have to restate all of it — and it inherits the 13.122 fade
with the player controls for free. disguise.js draws it hidden with no label and
calls whatever `window.scrayToggleView` is at click time; scray-views.js reveals,
names and colours it. So disguise.js knows nothing about views, and a page without
that script never shows a button. It turns BM purple (`#6f42c1`, the colour the
note cells and pills already use) in Bookmarks view, so which view you are in is
readable from the button alone.

**Tested** as a module against a stub window: Videos view hands `getFilteredVideos`
straight through unchanged and `scrayFilteredBookmarkEntries` answers null; the
switch expands two bookmarks from one video in time order; the note column goes
in and comes back out of `SCRAY_LIST_COLUMNS_FOR`; and a note exclude drops only
its own bookmark while keeping the video's other one, with the exclude set
restored afterwards. Then on the device by Mac, who confirmed it — hence
`stable`, and hence the Picker port above.

### picker 13.125 / native 13.119 — test: the in-app browser was being mistaken for the Native app
<!-- 2026-09-14T13:46Z -->

13.124 shipped and the button stayed blue. Mac also noticed the anchor buttons still sitting high. Two complaints, **one cause**, and the diagnostics named it in the very first line: `div#scrayDisguise.is-native`. That is Picker — and it was claiming to be Native.

`IS_NATIVE` tested for the `scrayBridge` message handler, on the reasoning that iOS Safari exposes `window.webkit` but not the app's own handler. True as far as it goes — but `ScrayBrowser.swift:264` registers a handler under that **same name** for the pages it hosts. So Picker running inside Native's browser passed the test and was treated as the app:

- it kept the blue "open the browser" button while already being in the browser — 13.124's `if (IS_NATIVE)` branch won before the in-app check was ever reached;
- and it took `NATIVE_EXTRA_LIFT`, putting the dock at `bottom: 36px` against the corner row's 6px. Exactly the 30px Mac was looking at, and it matches the diagnostics: `#cornerButtons @10,642` (h42, so 6px up) vs `#scrayDisguiseDock @318,616` (h38, so 36px up).

`IN_APP_BROWSER` is now computed first and `IS_NATIVE` excludes it. The in-app browser is ruled out explicitly rather than by reaching for some other signal, because the handler genuinely *is* there — it is the surface that differs, not the bridge. `window.SCRAY_NATIVE` is added as a third accepted signal since it is injected only into the main web view.

**Also worth recording:** that bottom bar with ✕, ‹, ›, ↻, a tab count and a download button is ScrayBrowser's own chrome, not Safari's. The user agent says `Version/17.0 … Safari/604.1` because ScrayBrowser presents a Safari UA, which is why the report read as Safari at a glance. `ipa: null` was the real tell — the main web view always has `window.SCRAY_NATIVE`.

**Tested** against all three surfaces with exactly what each really exposes: the main web view (ScrayBridge + SCRAY_NATIVE), Picker inside ScrayBrowser (`webkit.messageHandlers.scrayBridge` + SCRAY_IN_APP_BROWSER), and Picker in plain Safari (nothing). Asserts `is-native`, which glyph is drawn or whether the button exists at all, and that the dock and the corner row share a baseline in each. The middle case reproduces Mac's 36-vs-6 before the fix and 6-vs-6 after.

*The previous test missed this because it stubbed the two surfaces as I imagined them — a bridge for Native, the in-app flag for Picker — never the combination the real browser presents. The fixture, not the assertion, was wrong.*

### picker 13.124 / native 13.118 — test: picker's browser button becomes a red close button
<!-- 2026-09-14T13:36Z -->

Mac's realisation: Picker never needs a button that summons the browser, because Picker only ever runs *inside* that browser (or in a plain tab, where there is no browser to summon). Same slot, opposite job.

- **Native** — unchanged. Blue 🌐, resumes the in-app browser where it was left.
- **Picker inside the in-app browser** — red 📱, dismisses the browser and lands you back in Native. 📱 over a cross or a door because what matters is where you end up, not that something is closing; red because it dismisses, matching the Exclude pill and the modals' Clear buttons.
- **Picker anywhere else** — not drawn at all. COL sits alone and the dock is 44px instead of 78px. A dead control is worse than no control.

**No Swift change and no IPA rebuild.** `ScrayBrowser.swift`'s `decidePolicyFor` already cancels every `scraynative://` navigation, routes host `newtab` to a tab, and lets everything else fall through to `dismiss(animated: true)` — playing a video afterwards only if a `?key=` came with it. So `scraynative://close`, with no key, is *already* "dismiss the browser and do nothing else" on the installed build 73. The button is a new caller of an existing path, not a new path.

The surface test is `window.SCRAY_IN_APP_BROWSER`, injected at documentStart by ScrayBrowser and only there, so it is exact rather than a user-agent guess.

**Tested** across all three surfaces: glyph, background colour, tooltip, and whether the button is drawn at all, plus the dock's resulting width. The hop itself is asserted statically — `window.location` cannot be redefined in a page, and Chromium drops an unknown scheme with no request and no console message, so only the device can confirm the dismissal actually happens. The test checks the handler targets `scraynative://close` and carries no `?key=`, since a stray key would turn a close into a playback.

### picker 13.123 / native 13.117 — test: anchor buttons level in landscape, control fade 1500 -> 2250ms
<!-- 2026-09-14T13:26Z -->

**1. The levelling.** Mac's picker screenshot was a narrow LANDSCAPE window, not the phone — which is why native looked level and picker did not. Measured across viewports: level at 402x812 in both apps, but 48px out in picker and 78px out in native under `(max-width: 1024px) and (orientation: landscape)`.

That gap was deliberate once. The app pins `#cornerButtons` at `bottom: 10px` and right-anchors it in landscape, so `MOBILE_BOTTOM_OFFSET_LANDSCAPE = 58px` lifted the panel clear of a row that ran the full width. Since 13.122 the row reserves horizontal space for the anchor buttons, so lifting them is no longer buying anything. The offset is now 10px — the corner row's own landscape bottom — and the landscape `.is-native` rule keeps the same value rather than adding `NATIVE_EXTRA_LIFT`. That rule has to stay: it exists purely to out-specify the portrait `.is-native` rule, which carries two IDs and would otherwise keep winning inside the landscape media query and put Native at 36px while Picker sat at 10px.

**The reserve had to be applied three times, not once.** The obvious landscape rule was only the first of three that set `right: calc(safe + 10px) !important` on the corner row — there is also a "reinforce right anchoring" block and a random-panel-open block, both later and both `!important`. Patching one left the row still running to the screen edge and overlapping the dock by 74px. The overlap test caught it; a visual check at one viewport would not have. All three now carry the +92px reserve.

**2. Control fade timeout.** `SCRAY_CONTROLS_HIDE_MS` 1500 -> 2250 (+50%) in both apps — 13.90's halving turned out a shade too quick to live with. Note the new value is *above* Plyr's own hardcoded 2000ms, which is fine: `scrayTakeOverPlyrControlsTimer` replaces Plyr's timer on the same element and phase rather than racing it, so ours is still the number that decides. Had the takeover not existed, anything above 2000 would have been silently clamped.

**Tested** across four viewports per app (phone portrait, two landscape widths, desktop), asserting both that the baselines match and that the corner row stops before the dock: gaps of 23/8px in portrait and 18px in landscape, zero baseline difference everywhere on mobile. Desktop is unchanged and still anchors the dock top-right by design.

### picker 13.122 / native 13.116 — test: corner row anchored left, anchor buttons fade with the player controls
<!-- 2026-09-14T13:05Z -->

**1. Native's corner row (native only).** It was centred — the base rule is `left: 50%` + `translateX(-50%)` — so on Mac's 402px screen a 285px row ran 59→344 and its last button sat under the anchor buttons at 318. The diagnostics said it outright: `#cornerButtons [fixed] 285x42 @59,734`.

It is now left-anchored at an 8px gutter, matching `#floatingTagPillsBar`'s own side padding, with a 92px right-hand reserve: the dock's right offset (6) + its width (28 globe + 6 gap + 44 COL = 78) + 8px of air. Centring was the deeper problem — it moved the row's start every time a button was added or removed. Left-anchored, the start is fixed and the reserve decides where it stops. Picker was already left-anchored and clear by 23px, so it is untouched.

**2. Transparent in fullscreen, fading with the controls (both apps).** In FLS and MPFS the anchor buttons sit on the picture, so they drop to `FS_ANCHOR_OPACITY` (⚙️ 0.45) and go to zero when Plyr idles its controls away — the same `.plyr--hide-controls` signal `.fls-video-title` has always keyed off.

The overlay lives outside `<body>` and cannot see that class, so `syncStateClasses` relays it, alongside a new `is-fs` (FLS *or* MPFS — only the position offset is MPFS-only). Plyr's flag is on `.plyr`, which is rebuilt on every source change, so the observer binds to `#inlineVideoContainer` and rebinds if that wrapper is ever replaced. Scoped to that subtree rather than body's on purpose: a class-change observer over the whole list would fire on every row highlight.

Two details. A `:has(#scrayDisguiseControl.is-collapsed)` guard keeps an OPEN panel on screen — the controls idle out after three seconds, and a menu vanishing mid-tap is a bug, not a fade. And `pointer-events: none` goes on the children rather than the dock, because the dock is already `pointer-events: none` with its children opting back in, so clearing it at dock level would do nothing.

**Tested** at 402×812 against each app's real style.css with a stand-in player wrapper: opaque outside fullscreen, 0.45 in MPFS, 0 with controls hidden (and the globe untappable), back to 0.45 when they return, never 0 with the panel open, and 1 again on exit. Geometry asserted too — native's row now runs 8→310 against a dock at 318.

*Testing note: the first run "failed" at 0.63 / 0.20 / 0.32. That was the 0.3s transition still in flight against a 120ms settle, not a bug — worth remembering when asserting on animated properties.*

### picker 13.121 / native 13.115 — test: MPFS drift gone, and the MPFS offset finally applies at all
<!-- 2026-09-14T13:04Z -->

Mac's report narrowed it perfectly: drifting in native MPFS, "locked down and ok" in picker. Picker has no JS touching the anchor buttons' position; native had `positionAbovePlayerControls`. That was the only structural difference, so that function was the suspect — and 13.120's attempt to make its measurement honest (subtracting the row's animated translate) had not held.

**The function is deleted.** It re-ran on a MutationObserver watching body class changes — `scray-paused`, `scray-scrubbing`, `scray-guides-awake`, `keyboard-active`, all of which fire while you swipe — and each run wrote a fresh inline `bottom` measured against whatever the control row was doing at that instant. A constant cannot drift; matching picker is worth more than an auto-fitted offset. `MOBILE_BOTTOM_OFFSET_MPFS` is the knob if the panel sits too close to the control row.

**Which uncovered a much older bug.** Deleting it should have left native on the CSS MPFS offset. It didn't move at all — the CSS rule was never applying. It read `body.portrait-fullscreen:not(.manual-rotate-landscape) #scrayDisguiseDock`: a descendant-of-body selector, on an overlay that `injectStyles` appends to `documentElement`, a **sibling** of body. It has never matched, in either app, for as long as it has existed. Native masked it completely, because the inline `bottom` from the measuring function was writing over the top of it. Picker has been silently sitting at its MPB offset in MPFS the whole time.

`syncStateClasses()` now mirrors the one class the layout cares about onto the overlay root (`is-mpfs`), and the rules are keyed `#scrayDisguise.is-mpfs #scrayDisguiseDock` / `.is-mpfs.is-native`. A class toggle rather than a measurement, deliberately: the measurement is the thing that drifted. FLS also sets `portrait-fullscreen`, so the `:not(.manual-rotate-landscape)` test moved into the JS rather than the selector.

**Worth checking on the device:** picker's COL panel now lifts in MPFS where it previously did not. That is the intended position, but it is a visible change to a mode that has looked the same for a long time.

**Tested** in headless Chromium at 402×812 against each app's real style.css, with `ScrayBridge` stubbed so native runs its `is-native` path. Asserts the full state machine — MPB → MPFS → FLS → MPFS → exit — and that twelve rounds of body-class churn move the dock by zero pixels and leave no inline style on it. picker 768 → 655, native 738 → 625, FLS correctly excluded in both.

**Third time for the backticks.** Same JS template literal, same parse error, caught the same way. The check now runs as a hard gate that counts backticks inside the CSS block and exits non-zero, rather than something to remember.

### picker 13.120 / native 13.114 — test: anchor buttons level again, MPFS lift measures the control row at rest
<!-- 2026-09-14T12:47Z -->

Two causes behind one report, both found from the `ui_layers` line in Mac's diagnostics: `div#scrayDisguiseDock [absolute] 78x48`. The width was right (28 + 6 + 44); the height should have been 38.

**The misalignment.** style.css sets `button, select, input` to `width:100%; padding:12px; margin-bottom:10px` for everything under 1024px. The `#scrayDisguiseGlobe` ID beats a bare element selector, so width and padding were already safe — but the globe rule never mentioned margin. 10px of bottom margin under a 38px button makes its margin box 48px, and `align-items: flex-end` aligns MARGIN boxes, so the button rendered 10px above the panel it is meant to sit level with. That 48 is the dock height in the diagnostics. Fixed with an explicit `margin: 0`.

**The drift in MPFS (native only).** `positionAbovePlayerControls` measured `.plyr__controls` with `getBoundingClientRect()` and wrote the result as an inline `bottom`. Plyr hides that row by translating it down 100%, and the function re-runs on a MutationObserver watching **body class changes** — `scray-paused`, `scray-scrubbing`, `scray-guides-awake`, `keyboard-active`, all of which fire while you swipe. Measured mid-animation, `rect.top` is wherever the row has slid to, so every swipe wrote a different bottom and the pair walked up the screen.

It now subtracts the row's current `translateY` (read off the computed transform matrix) to get its resting box, and refuses any reading that falls outside a sane band rather than writing a number that would put the buttons off-screen. Picker has no equivalent function — its MPFS offset is pure CSS — which is why this half was native-only.

**Testing lesson worth keeping.** 13.119's headless test passed on a bare page with no app stylesheet loaded, which is precisely why it could not see a rule in style.css clobbering the button. The test now loads each app's real style.css before disguise.js, at the 402×812 viewport from the diagnostics, and asserts the dock's height as well as the alignment — it reproduces 78x48 against the old build and 78x38 against the new one.

Also: the explanatory comment for this fix used backticks again, inside the same JS template literal that 13.115 got caught by. Same parse error, caught the same way. There is now a check in the test run that counts backticks inside the CSS block.

### picker 13.119 / native 13.113 — test: anchor buttons drifting in MPFS
<!-- 2026-09-14T12:46Z -->

Mac's name for the 🌐 and COL pair, from here on: **the anchor buttons**.

In MPFS they crept up the screen on every swipe, and 🌐 sat well away from COL rather than beside it.

**Cause.** 13.115 placed 🌐 by measuring COL's `getBoundingClientRect()` and writing the result as `left`/`top` on an absolutely positioned child of a `position: fixed` root. Those are two different coordinate systems on iOS: `getBoundingClientRect()` reports against the **visual** viewport, while the absolutely positioned child is laid out against the **layout** viewport. They agree until Safari's toolbar collapses under a swipe — then each re-sync wrote a number from one system into the other, and the error compounded with every swipe. Exactly "crawling up the page".

**Fix: one positioned element, no coordinates.** A new `#scrayDisguiseDock` is the only thing that is positioned. It carries every rule that decides where the pair sits — desktop top-right, phone bottom-right, the Native lift, the landscape lift, and the MPFS lift that Native writes on it as an inline style (`positionAbovePlayerControls` retargeted from the control to the dock). COL and 🌐 are flex children of it, so 🌐 sits left of COL because it comes first in the DOM, and which edge they line up on is the dock's `align-items` — `flex-start` on desktop, `flex-end` on phones. Nothing is measured, so there is nothing left to drift, and the `visibility: hidden` placeholder 13.115 needed is gone with it.

This is what 13.115's comment argued against ("five rules that would otherwise have to be kept in step by hand") — the answer is not to mirror those five rules onto a second element but to have only one element carrying them, with the other laid out relative to it by the layout engine.

Two details worth keeping: the dock is `pointer-events: none` so the gap between the two buttons isn't a dead zone over the page (both children opt back in), and the tap-off-to-collapse handler now tests `dock.contains` rather than `control.contains`, or tapping 🌐 would collapse the panel.

**Tested** in headless Chromium at 390×844 and 1400×900, both apps: 🌐 sits 6px left of COL, bottom-aligned on the phone and top-aligned on desktop, both collapsed and expanded; neither moves when the page scrolls 900px.

### picker 13.118 / native 13.112 — test: full-width search field while typing, autoscroll to the stats line
<!-- 2026-09-14T12:08Z -->

Two refinements to 13.117, both from Mac watching it on the phone.

**The field takes the whole top row while focused.** `.floating-tag-search-wrap.is-focused` goes `position: absolute`, 8px in from each side of `#floatingTagPillsBar`, at 2rem. The rest state is untouched. It is taken OUT of the bar's flex flow rather than grown in place: grown in place it would push the bar to a second row mid-keystroke, and the bar's height is what the autoscroll measures to decide where the list starts — so the list would step down the screen as you typed. Out of flow it simply covers the tag, score and exclude pills, which come straight back on blur.

Two traps in that block. The containing block for an absolutely positioned child is the *padding* box, so `left: 0` sits flush to the screen edge rather than inside the bar's 8px gutters — hence the explicit insets. And `sizeSearchPill` writes a measured px width as an inline style on the input; at full width the term no longer decides the box, so the focused rule needs `width: auto !important` to beat it.

**Autoscroll lands on `#videoStats`** rather than the sort buttons. Mac's reasoning: the sort buttons only respond with the term at rest, so a row of controls that does nothing mid-type is a row of viewport spent on nothing. The count line is what you want first, with rows immediately under it.

`scrayScrollToResults` now also measures the focused field, not just the bar: focused, the field has left the bar's flow and is taller than it, so the bar's own rect no longer describes what is covering the top of the screen. Whichever reaches further down sets the clearance.

### picker 13.113–13.117 / native 13.107–13.111 — test: NOTE excludes, index naming, COL nav, 🌐 button, corner rows, filter autoscroll
<!-- 2026-09-14T09:48Z -->

A run of UI work. Grouped because each bump was a small increment on the one before, and two of them were fixing the bump before.

**NOTE exclude cycle (13.114 / 13.108).** Tapping a note chip in the cloud on the index page cycled off → include → off; on the bookmarks page it cycled all three. `scrayFacetExcludes` was declared with `studio`, `performer` and `stashtag` only, so `scraySetExcluded('note', …)` was a no-op — and the bookmarks page happens to create its own note set, which is why only it worked. The excludes object is now gap-filled from `SCRAY_FACET_CLASSES`, the same way the includes already were, so the next class added gets both halves without anyone having to remember that file.

The exclude pass in `getFilteredVideos` also had the bug the include pass had in 13.112: `note` fell through the ternary to `stashTagList`, and an early `if (!p) return true` waved every video with no StashDB row past its note excludes entirely. Notes are now tested before that guard, off the video's own bookmarks.

**"index".** Mac's name for the main list + player screen, as against bookmarks and whatever comes later. Nothing needed changing — `scray-bugreport` already reported `page: index.*` — so this is a naming block at the top of each index file and the nav labels below.

**COL nav.** Native's floating menu read "Native", which names the app rather than the page; it is now "Index", with a "Picker" entry between it and Bookmarks. That entry carries an `open` function instead of an `href`, because Picker lives on the web and pointing the WKWebView at it would replace the app with it — it goes to the in-app browser instead, which is what the corner "P" always did. Picker's own entry is "Picker index" rather than plain "Index", so the two menus stay distinguishable.

**🌐 browser button (13.114, fixed 13.115).** An always-on-top blue button pinned left of the COL panel. Native's corner "P" is retired into the hidden park; on the web it opens browse.html.

The first attempt made it a child of `#scrayDisguiseControl`, positioned outside that box with `right: 100%`. Invisible on phones: the control carries `overflow-y: auto` so a tall expanded panel can scroll in landscape, and an overflow ancestor clips absolutely positioned descendants that sit outside its box. It is now a child of `#scrayDisguise` (the full-viewport root, no overflow) with a `syncGlobe()` writing `left`/`top` from the control's `getBoundingClientRect()`.

That is a measurement, not a mirrored copy of the control's offsets, on purpose: desktop top-right, phone bottom-right, the Native lift, the landscape lift and the MPFS lift are five rules, and the MPFS one is an *inline* style Native writes at runtime, so it could not have been mirrored in CSS at all. It re-syncs on collapse/expand, rotation, keyboard, fullscreen and any resize of the panel, and starts `visibility: hidden` until the first placement lands so it cannot flash in the corner.

Worth knowing for next time: that CSS lives inside a JS template literal, and the first version of the explanatory comment used backticks. It would have thrown at parse time and taken all of `disguise.js` with it. `node --check` caught it before it shipped.

**Corner rows.** Native: 🔍 X R > H B(#) < H(#), then X^T and B^x — those two were not in the requested sequence but were not asked for either way, so they keep their place at the end rather than disappearing. C and P are gone. Picker: L, R^, C and T retired, F is now 🔍 and sits first to match native. Everything retired is `display: none` rather than deleted, because handlers bind by id and a missing element is a silent dead listener. The corner row's right-hand reserve grew by 33px so the 🌐 cannot cover the last button.

**Filter autoscroll (13.116, fixed 13.117).** Typing in the filter should park the results where you can watch them narrow. 13.116 changed the scroll at the end of `filterDisplayedByFilename` — the wrong function. The input handler deliberately sets `skipSearchScroll` before every keystroke to suppress that one; what actually runs while typing is `scrollListIntoViewForFilter`.

That function was broken, and had been since 13.84. It anchors on `#searchFilterRow`, which style.css hides with `display: none !important` under 1024px — the width at which this function is the only thing that runs. A `display:none` element measures as all zeros, so the target came out as `pageYOffset - 80` and every keystroke nudged the page *up* by 80px. Both call sites now go through one `scrayScrollToResults()`; the typing one is instant rather than smooth and repeats across four frames, because the list re-renders underneath as the filter narrows and pulls the scroll back down. Its gate widened from mobile-portrait-only to everything except landscape-on-a-phone, where the list is in the side panel and scrolling the page behind it achieves nothing.

**A latent bug found on the way.** `skipSearchScroll` is a one-way latch: forty-odd places set it `true` meaning "not on this refresh", and exactly one ever set it back — inside a `setTimeout` on the clear-filters path. So the first player open, history panel or sync of a session killed that scroll permanently. It is now consumed on read, which is what every caller assumes. **Watch for:** other filter actions (tag picks, clears) now scroll where they had silently stopped. If anything feels jumpy, this is the change to look at.

### picker 13.42 / native 13.42 — test: standard line-clamp beside -webkit-line-clamp
<!-- 2026-09-10T18:26Z -->

Mac's editor showed two yellow warnings in each app's style.css. Both came from the two-line clamps: the list's name columns (13.22) and the bookmarks page's note column (13.37). Each used `-webkit-line-clamp: 2` with no standard property next to it, which the CSS linter flags as "Also define the standard property 'line-clamp' for compatibility".

**Fix.** A `line-clamp: 2;` line goes straight after each of the four `-webkit-line-clamp: 2;` lines, two per file. It changes nothing on screen: Safari and Chrome still clamp through the prefixed property together with `display: -webkit-box` and `-webkit-box-orient`, and browsers that don't know the standard property skip it. The diff is exactly those four added lines.

Picker's 13.41 (size matching) is still awaiting its test. This bump sits on top of it.

### picker 13.40 / native 13.40 — stable: keep/delete taps with ▶ preview, saved delete list, checkout progress, screen-on and ring over Native
<!-- 2026-09-10T17:10Z -->

Mac's feedback on 13.39, plus three native requests once it was clear the IPA needed rebuilding anyway.

**Why checkout said "too old".** The installed IPA predates 13.19's Swift. The page found `ScrayBridge` (13.18's shim) but no `enqueueDownload`. The Swift in the repo has had it since 13.19, so a rebuild is all checkout needs. The new native pieces below ride along with that rebuild.

**Main list: taps are keep ↔ delete only.** The third tap opening the row was confusing, so rows never open in the mode now.
- **▶ column.** A new column before the score holds ▶, which previews the copy on the phone through `scray-video://`, as old step 1 did. It works for every device file, catalogued or not.
- **Folder groups.** A group line's tap marks the whole folder. That leaves nothing to open it with, so the group's cell holds ▸/▾ instead, which is let through to the line's own open handler.
- **Layout.** The column is a `--lc-cols` override under `body.scray-wholesale-mode`. The header gets a blank cell, re-added when a heading tap redraws the header (`scrayRefreshMainListHeader` wrapped).
- **Rows open from before.** On entering the mode `scrayOpenListRows.main` is cleared, since an open row would have no way to close.

**Saved delete list.**
- **What Save does.** Save now switches to `view = 'deletes'`, which shows only rows whose device paths the last Save marked (`savedPaths`). It stays on the full list when nothing is marked.
- **Un-marking.** An un-marked row stays on screen as keep, with Save reverting to "Save *", until the next Save drops it. A tap never makes a row vanish under your thumb.
- **Show all / To delete** switches the view. It's stored in localStorage (`scrayWholesaleView`).
- **Scope.** The filter only applies to main-list builds (the same `listCall` flag), so X still plays from everything on the phone.
- **Mark bar layout.** It wraps to two rows: the marking pair, then Save / view / ↻.

**Checkout: overall progress.** `#coOverall` reads "42% · 3 of 10 videos" above the bar. The percentage is by bytes, like the ETA, so a large file halfway through counts for more than a small one done.

**Native: ScrayRunMonitor.swift (new) and ScrayBrowser.swift.**
- **Heartbeat.** The page sends `runStatus({ active, phase, done, total, bytesDone, bytesTotal })` at most every 700 ms while running, and `active: false` last, after the library refresh. Leaving the page mid-run sends `active: false` on `pagehide`. An older build without `runStatus` gets a pre-flight note rather than a block.
- **Screen on.** `isIdleTimerDisabled` is held while the heartbeat is fresh (30 s timeout) or anything in the download centre is active. The monitor only releases its own hold.
- **Ring.** `ScrayRunRing` is added to the key window while busy and the browser isn't showing. It sits top-right, 56 pt under the safe area. It shows the run's byte percentage with done/total, or the active downloads' combined progress when there's no fresh heartbeat. Tapping it calls `ScrayBrowser.shared.resume()`.
- **Parking the page.** On dismiss, if a run is live, the page's WKWebView is moved into a view at index 0 of the key window, behind the app. Out of any window it's a hidden page to WebKit: timers throttled, process suspendable. The pacing loop would stall after the files in flight, because nothing would start the next one.
  - **Getting it back:** `viewWillAppear` unparks, then re-adds the current tab (`selectTab`) if its web view isn't in `webContainer`.
  - **Also unparked** on `active: false`.

**Tested** (JS only; the Swift has not been compiled here, since there's no iOS toolchain in this environment) in headless Chromium at 390×844:
- **Taps:** they toggle and never open, by click and touch.
- **▶ column:**
  - It sits before the score, and the header lines up cell for cell with no overflow.
  - ▶ previews catalogued and uncatalogued files without marking them.
- **Groups:**
  - The line marks the whole folder, and ▸ opens it without changing marks.
  - A member tap marks just that file (group partly marked), and the line then goes all, then none.
- **Saved list:**
  - Save shows only the marked file, and un-marking keeps the row and unsaves.
  - Show all brings everything back, and the mark bar is two rows with no clipped labels.
- **Earlier checks:** all the 13.39 random, basket, filter and persistence checks still pass.
- **Checkout:** the overall line reads "100% · 2 of 2 videos". Heartbeats go active (with downloading progress) and then a single `active: false` last. There's no rebuild note when `runStatus` exists.

**Worth watching on the device.**
- **Parking:** that a parked page keeps its timers running. If runs still stall with the browser closed, the parking is what to revisit.
- **Ring position:** that it doesn't sit on something Native draws top-right. ⚙️ `ringTopOffset` / `ringTrailingInset`.
- **App in the background:** switching apps or locking the phone still suspends everything. Screen-on only stops auto-lock.

### picker 13.38 / native 13.38 — stable: bookmark name on the loading page
<!-- 2026-09-10T15:24Z -->

Mac asked for the bookmark's name on the loading page when Xb plays a random bookmark, or when any video is played from a bookmark.

**What shows.** A line under the orange source label ("Random bookmark", "Random @ 45%" and so on) and above the path: 🔖, the note in a light BM purple, then "@ time". An empty note reads "no note" in grey italic. The note goes through `scrayMapName`, so it matches the NOTE cloud and the Note column. It's escaped, since notes are free text.

**What counts as "from a bookmark".** `scrayLoadingBookmarkFor(video, startAt)` in player.js, run once per `playVideoInline`:
- **The video carries `__bmStartAt`** (with no explicit start): bookmarks-page rows, Xb's clone, and anything that plays one of those clones again, such as P, the open-row title, > and <, and history/basket entries added from the bookmarks page.
- **An explicit `startAt` equal to one of the video's bookmark times, to 0.01s:** the BM modal's jump on a video that isn't the one playing, which passes the real video plus a time. The tolerance is tight on purpose: R@% also passes an explicit start (a random fraction of the duration), and a loose match could have named a bookmark it merely landed near.

**Why a global.** The result goes on `window.currentLoadingBookmark`, set right after `resolvedStartAt` and before the preview card, and `scrayLoadingBookmarkLine()` renders it. All three places that build the overlay add the line: `scrayShowPreviewTitle` (the preview delay card), `playVideoInline`'s own card, and the `'progress'` handler, which rebuilds the overlay on every buffered-range update and would otherwise drop the line a moment after it appears. It's the same reason the source label lives on `currentLoadingLabel`. Every play sets it, so a plain play after a bookmark play clears it.

**Tested** in headless Chromium at 390×844, both apps, on the real index page:
- A plain play shows no line.
- A bookmark clone shows "🔖 kiss @ 1:10" on the preview card and still on the loading card after the load starts. A plain play afterwards clears it.
- An explicit start on a bookmark time names it ("dance @ 5:00"). An empty note shows "no note". A note with HTML in it shows as text.
- An R@% start that isn't a bookmark shows no line and keeps its label.
- Xb shows "Random bookmark" plus the picked bookmark's line.
- A `'progress'` rebuild keeps the line.

**Worth watching.** A bookmark jump within the video already playing doesn't load anything, so there's no loading page for it to appear on.

### picker 13.37 / native 13.37 — stable: bookmarks pages rebuilt on the main list, Note column, NOTE cloud
<!-- 2026-09-10T15:11Z -->

Mac asked for three things:
- bring the bookmarks pages up to date with everything done on the main page,
- add a column holding the bookmark's note and time together, sorting by note name,
- give the page the main page's tag selectors (AT / STU / PERF / STAG), and turn the note cloud into a modal selector like those, with its selected notes shown as floating pills.

**Why a rebuild rather than a port.**
- bookmarks.php / bookmarks.html were copies of the index shell from before the 13.20+ series. bookmarks-page.js drew its own list (`#bmList`) with the old `buildVideoRow`, and ran its own sort buttons, note cloud, R and X.
- Porting every list change into that second copy would have left two lists to keep in step forever.

**Now the page is the main page's shell, and the main list's pipeline works on bookmarks.**
- **Shells.** bookmarks.php and bookmarks.html are regenerated from the current index.php and index.html. The only differences:
  - the title and h1,
  - bookmarks-page.js added to the script list,
  - a NOTE button after STAG,
  - a Time sort button after Created,
  - "No. random bookmarks",
  - Picker's footer link goes back to the Picker.
  So the page picks up the current basket toolbar, X<sup>T</sup>, the filter row, and so on. The old inline `<style>` block, `#bmList` and the hidden `#taggedVideosContainer` are gone.
- **Entries.** One per bookmark: a shallow clone of the video carrying `__bmStartAt` and `__bmNote` (the note after `scrayMapName`). This is the same idea as before. `playVideoInline` starts at `__bmStartAt`, so P, the open-row title, > and <, and X all open at the bookmark.
- **The main functions are pointed at the entries.** bookmarks-page.js replaces four top-level randomiser.js functions on window. Their global bindings are window properties, so randomiser's bare-name calls reach the replacements.
  - **`getFilteredVideos`:** the main filter runs on the videos as usual (tags, facets, excludes, toggles). The result is then expanded to bookmark entries and the note filter applied. So the list, R's random list and X all get bookmarks with no changes of their own. The old R and X overrides are gone.
  - **`matchesSearchQuery`:** the search box also matches the note.
  - **`updateVideoStats`:** the stats line reads "Bookmarks: N | Videos: M". It also keeps the last filtered set for the player's Xb (`scrayFilteredBookmarkEntries`). That returns null when no filter, search or exclude is armed, as before.
  - **`scrayFacetCounts`:** the clouds count bookmarks, and only over bookmarked videos, so a studio's number is how many bookmarks picking it gives.

**Note column (render.js).**
- **Column.** A new `lc-note` column def (key `note`), plus `scrayListNoteCell`: the note in BM purple (italic grey "no note" when empty), then the time, clamped to two lines like the name columns.
- **Where it shows.** `SCRAY_LIST_COLUMNS_FOR` is now exposed on window, and bookmarks-page.js inserts `lc-note` after `#` for the main and random lists on that page only. A group row gets a blank note cell to keep the grid aligned.
- **CSS.** `html.scray-bookmarks-page` sets a seven-column `--lc-cols`. html rather than body, so the grid is right on first paint.
- **Sorting.** Sort keys `note` (text, asc first) and `bmtime` (numeric, asc first) are added to `SCRAY_LIST_SORT_KEYS`. The Note heading sorts by `note`; the Time button uses `bmtime`, keeping the old page's timestamp sort. Nothing on the main list carries either field, so neither key ever moves a video there.
- **Per-bookmark behaviour.**
  - An entry's row key is `id@time`, so opening one bookmark doesn't open every bookmark in that file.
  - `scrayGroupKeyFor` returns null for entries, so bookmarks are never folder-grouped.
  - The open row gains a "Bookmark: note at time" line.

**NOTE cloud and pills.**
- **Notes as a facet.** 'note' is a fifth facet class: `scrayFacetFilters.note` / `scrayFacetExcludes.note`, with meta `{label: 'Notes', pill: 'floating-tag-note'}`. So `showTagCloudModal('note')` needs no changes: search, sort count/A–Z, the tap cycle (off → include → exclude → off), Clear notes, and a live refresh. "(no note)" is a pickable value.
- **How notes combine.** Picked notes match ANY of themselves, since a bookmark has one note and ALL could never match. They always narrow what the tag and facet filters leave, whatever intersect is set to. An excluded note drops its bookmarks.
- **Pills.** `updateFloatingTagPillsFromCommon` lives inside `populateTagDropdowns` and only knows its four classes. A MutationObserver on the bar adds note pills after each repaint, before the intersect, clear and search pills, and is idempotent. There's a purple include pill, and a "− note" exclude pill with a purple edge. Tapping either removes that filter.
- **Clear and counts.** `scrayTotalFilterTerms` counts notes, so intersect and Clear all appear at two terms. `scrayClearAllFilters` and `clearAllFilters` clear notes too.

**Tested** in headless Chromium at 390×844 on each app's regenerated bookmarks page, with a seeded catalogue (4 videos, 6 bookmarks, one video without any):
- **List:**
  - Six rows, none for the unbookmarked video.
  - The header reads # NOTE STUDIO PERF FILE ★ SIZE, and the seven-column grid doesn't overflow.
  - The stats line reads "Bookmarks: 6 | Videos: 3".
- **Sorting:** the Note heading sorts dance, dance, finale, kiss, kiss, no note. Time sorts by time.
- **NOTE cloud:**
  - It lists dance(2), kiss(2), (no note)(1) and finale(1).
  - Picking kiss filters the list live and adds a purple pill, and search narrows it further. Tapping the pill removes it.
  - A second tap excludes the note with a "− dance" pill; a third tap clears it.
  - Search matches notes.
- **AT cloud and Clear all:**
  - AT counts bookmarks: blonde(5), outdoor(2), brunette(1). Picking brunette narrows to that video.
  - Note + tag narrows within the tag.
  - The Clear all pill clears both.
- **Rows:** opening a row opens only that bookmark and shows its Bookmark line. Tapping the open title plays that bookmark: `main` context, its index, its start time.
- **R, X and Xb:**
  - R builds a random list of bookmarks with the note column, and X plays a random bookmark.
  - Xb returns null unfiltered and the two kiss bookmarks when searched.
- **Main list:** the row-tap suite passes in both apps. h/run4's two "tap the detail filename plays" checks now fail as expected, since 13.35 made that tap collapse the row.

**Worth watching.**
- Scope: the page reuses the whole main page, so anything that takes `getFilteredVideos` on it now gets bookmark entries: +B adds each bookmarked file once (the basket dedupes by id), and the landscape panel list. Basket and history entries added from this page carry the bookmark time, as they did before.
- Folder grouping doesn't apply on this page: a bookmark is a moment, not a file.
- The Note heading's ties keep filter order (created ↓ by default), not time order.

### picker 13.36 / native 13.36 — stable: no controls on scrubs, grid only while tapping
<!-- 2026-09-10T14:40Z -->

Follow-up to 13.35. Mac confirmed marker taps and the list-row swap. Scrubs were still raising the controls, and he refined the grid.

**Why scrubs still showed the controls.**
- `scrayScrubSeek.begin()` pauses the video while the finger drags (`SCRUB_PAUSE_WHILE_DRAGGING`), and 13.35's policy let any pause raise the bar.
- 13.35's harness drag didn't actually engage a scrub, so it missed this. The new harness asserts `scray-scrubbing` and a paused player mid-drag. Run against the 13.35 build, it fails on exactly these points.

**Fix.**
- **Paused only counts when it's a real pause.** `scrayControlsMayShow` now allows a show while paused only if `body.scray-scrubbing` isn't set. The class is added before `pause()`, and `end()` removes it just before `play()`, which clears `paused` synchronously.
- **Asked Mac:** should a real pause, e.g. a double tap in the middle zone, still raise the controls and pause menu? He chose yes.
- **Progress-bar drags too.** `begin()` now calls `window.scrayOnScrubBegin()`.
  - The touchstart capture records whether it raised a hidden bar (`scrayGestureRaisedBar`). If it did, e.g. a progress-bar touch that turned into a drag, `scrayOnScrubBegin` puts the bar back and drops the hold.
  - It also clears `scrayGestureInControls`, so the scrub's own touchmoves can't re-raise the bar through Plyr's container listener. Scrubs that start inside the hidden control-bar rect over the picture hit this.
  - A bar that was already up stays up.
- Net effect: controls come up only from a tap in the controls area (control bar or progress bar, markers included), a real pause, or a new video loading.

**Grid: only while tapping.**
- **Timing:** touchstart on the picture shows it. When the last finger lifts it lingers ⚙️ `SCRAY_GUIDES_LINGER_MS` = 300ms, the double-tap window, so it's still there for the second tap, then goes. Moving more than ⚙️ `SCRAY_GUIDES_DRAG_PX` = 10px (a drag) and scrub begin both hide it immediately.
- **CSS:** it no longer shows with the controls. `body:not(.scray-guides-awake) .fls-tap-guides` sets opacity 0 with a ⚙️ 0.1s fade, and the awake rule sets 1 with no transition. That replaces 13.35's rule, which only lifted it under hidden controls.

**Tested** in headless Chromium at 390×844 with touch, both apps, playing a muted blob video. MPB, MPFS and FLS:
- **Single tap on the picture:** the grid shows while the finger is down and is still up just after lifting. It's gone after 500ms, with the controls hidden throughout.
- **Double tap:** the grid is up between and after the taps and gone once they stop. The controls stay hidden and the video keeps playing.
- **Scrub on the picture:** the scrub engages (paused mid-drag). The controls are hidden and there's no grid mid-drag; after release they're still hidden and the video is playing.
- **Progress-bar drag:** the controls are hidden mid-drag and after release.
- **Taps that still raise the controls:**
  - A tap on the progress bar raises them with no grid, and they hide after 3s.
  - A tap in the controls area raises them.
  - A real pause raises them, with no grid.
  - A marker tap raises them with the tooltip visible.
- The 13.29–13.35 suites still pass: FLS peek/panels, strip, bookmark modal, marker taps.

### picker 13.35 / native 13.35 — stable (markers, row swap; scrubs revised in 13.36): controls policy on touch, marker taps raise the bar, list row tap swap
<!-- 2026-09-10T14:39Z -->

Three requests from Mac.

**1. In MPB, a marker tap showed nothing while the controls were hidden.**
- The tooltip rail lives inside `.plyr__controls`. A marker stops its own touchstart so the bar can't seek underneath it, and that also kept the touch from Plyr's container listener. So nothing raised the bar, and the rail was built inside a hidden one.
- Even when it did show, Plyr's 3s idle hide took the rail with it. In MPB, Plyr slides a hidden bar down 100%, so the `:has(#bookmarkTooltipRail)` opacity override wasn't enough.
- Mac's framing: treat the progress bar as part of the controls, so any tap on it raises the bar, which then hides as usual.

**2. Scrubs and double taps shouldn't raise the controls (all players).**
- The bar should only come up on pause or when a touch lands on the controls. The double-tap grid should still show.

**The controls policy, in player.js (top level, just above `createPlayerElement`).**

`scrayInstallControlsPolicy(plyrPlayer)` wraps the player's own `toggleControls`, right after `new Plyr`. Every show and hide Plyr makes goes through that method: from touches, media events, or its idle timer. So one wrapper covers all of them without fighting Plyr's listeners. On touch devices (`player.touch`), a hidden bar may only show:
- while paused,
- during the new-video load hold (`scrayVideoLoading`),
- while a tooltip rail is up,
- when the current event is a touch whose gesture started in a control area,
- when the phone's synthesised mouse events come within 1s of such a touch,
- on focus or keyboard events,
- or when our own code removes the class (`scrayShowControlsNow`).

Everything else is vetoed: Plyr's `loading` from a seek, its recent-touch-seek grace, taps on the picture. A veto only stops a show; it never hides. Mouse-only desktops keep Plyr's behaviour.

A **control area** is the rect of `.plyr__controls` plus `#permanentProgressBar` (markers included), with 6px slop.
- A hidden bar's `translateY(100%)` is taken back off, so the area is where the bar shows, not where it's parked.
- FLS writes the controls' transform inline, so Plyr's slide never applies there.
- The touch is classified once, at touchstart, by a document **capture** listener. That runs before anything on the player can stop the touch, which is why markers now work. A drag keeps its start classification.

What a touch does:
- **Control-area touch:** calls `scrayShowControlsNow`, sets `player.timers.controls` to hide after 3s, and holds the bar up for that long (`scrayControlsHeldUntil`). The hold exists because a progress-bar tap seeks, and the seek's `'playing'` made Plyr re-evaluate and hide the bar the instant it appeared.
- **Picture touch:** adds `body.scray-guides-awake` for 3s, extended by touchmove. A new CSS rule shows `.fls-tap-guides` under `.plyr--hide-controls` while it's set.

Hides are refused while a rail is up. `dismissBookmarkRail` removes the rail before it hides the bar, so the bar now goes when the tooltip goes, not before.

**Stuck `pressed`, found while testing.** Plyr sets `controls.pressed` on touchstart and clears it on the bar's touchend. Our buttons stop their touchend, so it stayed true. That pinned the bar up, and it let the next picture tap raise it through the pressed check. The capture touchend now clears `pressed` whenever a finger lifts, and the policy ignores `pressed` on touch (hover still counts for mice).

**Tested** in headless Chromium at 390×844 with touch, both apps, on each app's real page with a playing (muted) blob video. In MPB, MPFS and FLS:
- **Taps, scrubs and double taps:** the controls stay hidden for a tap on the picture, a scrub, and a double-tap seek. The grid wakes in MPFS and FLS.
- **Progress bar:** a tap raises the controls, and they hide again after 3s.
- **Marker:** a tap raises the controls with the tooltip visible. They stay up past 3s while the tooltip shows, and hide when it fades.
- **Pause and control area:** pause raises them, and so does touching the hidden control-bar area.
- 13.29–13.34's suites still pass: FLS peek/panels, strip, bookmark modal, and marker taps.

**3. Open list rows: taps swapped (render.js).**
- On an open row, the top line now plays, through the held-back P spec, stored as `li._scrayPlaySpec`. Tapping the expanded section's text lines collapses the row. A closed row's line still opens it.
- Buttons and tags are unchanged.
- The builder is shared, so this applies to the random list, history and basket rows as well as the main list.
- **Tested:** a closed tap opens without playing. An open tap plays (main context, index 2) and stays open. Tapping the detail filename or the stats line collapses without playing. B still works.

**Worth watching.**
- A single tap on the picture no longer shows the controls at all. To get them up: pause (double tap the middle zone), or touch the control bar or progress bar.
- FLS's single-tap frame-step zones only work while the controls are visible, so they now effectively need a pause.

### picker 13.34 / native 13.34 — test: tap a bookmark marker again to jump; lower, lighter MPB tooltip
<!-- 2026-09-10T14:38Z -->

Two changes to the bookmark markers on the progress bar.

**Tap the same marker again to jump (all players).**
- **Before:** a marker only ever raised the tooltip rail, and reaching a bookmark took a tap on its chip. Tapping a chip still jumps.
- **Now:** `renderBookmarkMarkers` remembers which marker the rail is up for (`raisedEntry`) and the rail element (`raisedRail`). A tap on the same marker jumps while that exact rail is still live: identity-checked against `#bookmarkTooltipRail`, and not mid-fade. Anything that replaced or removed it makes the next tap a raise again: a jump-to-next flash, the 5s fade, a tap on the bar.
- A tap on a different marker only switches the rail, so reading around a cluster never seeks. With a mouse, hover raises and a click jumps.
- **Touch:** the marker acts on `touchend`, like the chips. `handleDoubleTap` on `.plyr` preventDefaults a second touch inside 300ms, and iOS then drops the synthesised click. A quick tap-tap is exactly that case.
- **No double firing:** a click within 600ms of a handled touchend is ignored as the same tap. Only the click is skipped: a time lock on both events (the chips' `dataset.firing` pattern) would also have swallowed a quick second touch.

**Found while testing: in MPB the second tap couldn't reach the marker at all.**
- While a rail is up, `.plyr__controls:has(#bookmarkTooltipRail)` lifts the control bar to z 96, so its chips clear the pause-menu circles.
- In MPB the control bar's box reaches down over the progress bar (controls 652–737px, bar 717–737px at 390×844), so the lifted controls covered the markers.
- `body.portrait-inline:has(#bookmarkTooltipRail) #permanentProgressBar` now lifts the bar to 97 while a rail is up. It's MPB only:
  - MPFS already runs the bar at 999998, and an unscoped rule would have *lowered* it to 97.
  - FLS stacks both elements inline.

**MPB tooltip lower and lighter.** Both are CSS overrides of the rail's inline styles under `body.portrait-inline`, in a new block at the end of style.css:
- `margin-bottom` goes from 10px to −14px ⚙️, so the rail sits 24px lower, still clear of the control icons.
- Chip background goes from `rgba(0,0,0,0.85)` to 0.5 ⚙️.
- MPFS and FLS are unchanged.

**Tested** in the harness at 390×844, both apps, in MPB, MPFS and FLS:
- The first tap raises the rail with no seek, and a second tap on the same marker jumps. A tap on a different marker switches the rail without seeking.
- The chip still jumps. After the rail goes, a tap raises again.
- A quick double tap 120ms apart jumps. With the mouse, a click raises and a second click jumps.
- In MPB the rail moved from 622 to 646px, and the chip background is 0.5.

### picker 13.33 / native 13.33 — stable: keep the list where it was between FLS peeks
<!-- 2026-09-10T13:25Z -->

Mac found that after peeking, playing a video from the list and swiping up again, the page was back at the top rather than where he'd played from.

**Why.** Ending a peek puts the body lock back (`position: fixed; overflow: hidden`). That collapses the page, and the browser's scroll position goes to 0. When the next peek unlocks, nothing puts it back.

**Fix: `flsPeekScrollY`.**
- `setFlsPeek(false)` saves `window.scrollY` just before the lock goes back. That covers both ways a peek ends: playing a video and tapping the sliver.
- `setFlsPeek(true)` restores it last, once the page is unlocked and back at full height. It scrolls again on the next frame in case the first attempt was clamped.
- `resetManualRotation` clears the saved value when FLS ends. The first peek of a new FLS session falls back to Plyr's `fullscreen.scrollPosition`, which is where the page was when fullscreen began (Plyr keeps it for its own exit). So the first peek also opens at the list position you played from.

**Two things were undoing the restore.** Both were found by tracing every scroll in the harness.
- **`toggleBasket(false)` in basket-index.js.**
  - It pins the scroll position it saw on the next frame, so the page doesn't jump when the panel reflows. `setFlsPeek(true)` called it unconditionally to close any panel opened over FLS, while the page was still locked, so it pinned 0 a frame after the restore.
  - Peek now only closes history or basket if one is actually open.
- **`playVideoInline`'s mobile auto-scroll** (`#inlineVideoContainer.scrollIntoView`, smooth).
  - In FLS it runs on a locked page and scrolls nothing. But it's a ~400ms animation, and a peek inside that window let it carry the unlocked page to the top.
  - It's now skipped while `manualRotationActive`, because the player covers the page and there's nothing to bring into view.

**Tested** in the harness at 390×844, both apps, on top of the 13.29 peek/panel suite (all still passing) and the strip suite:
- **Play, then peek again:** peek, scroll to 700, then play from the list. The page is locked. Peeking again right away puts it at 700. This is deliberately inside the auto-scroll's window, which is where the scrollIntoView race showed up.
- **Tap the sliver, then peek again:** scroll to 350, tap the sliver, peek again. It's at 350.
- **New FLS session:** leave fullscreen, scroll to 450, enter FLS and peek. It opens at 450.

### picker 13.32 / native 13.32 — stable: now-playing "..." menu, lower bar, BM Add note
<!-- 2026-09-10T13:24Z -->

Four tweaks from Mac.

**1. The bar sits lower in FLS and MPFS.**
- There's a new ⚙️ `NOW_PLAYING_DROP_PX = 20` in player.js, next to `FLS_TITLE_EDGE_INSET_PX`. `applyFlsTitleInset` adds it, so the FLS edge moves from 20 → 40px on picker and 70 → 90px on native.
- In MPFS, `top` goes from `safe-area + 8px` to `+ 28px`, overridden at the end of style.css. The two are commented to stay in step.
- It moves the bar whether or not the strip is in it. With a video playing it always is.

**2. The bar's buttons now sit behind one "..." next to the filter pill.**
- **In the bar:** CSS hides the strip's `.compact-btn-group`, and the bar is now a wrapping row. The strip takes a full line, and the 🔍 pill and a new `.fls-np-more` "..." share the line under it. The "..." is styled like the pill.
- **The menu:**
  - `rebuildVideoInfoDisplay` leaves the full spec list on the strip as `_scrayButtons`.
  - `scrayNowPlayingMenuActions` builds the menu from that list each time it opens, so it can't drift from the strip. It gives the letters readable names: Play, Download, Score, Add/Remove from Basket (worked out from the basket at open time), Stash, Bookmarks. It also gives ★ and BM text colours you can read on the white menu.
  - It then opens with `showContextMenu`, already lifted above fullscreen since 13.30.
  - The button stops its own mousedown/touch events so the bar's rename-on-tap and the player's handlers don't see them.
  - `syncNowPlayingStripPlacement` keeps it straight after the pill.
- **MPB is unchanged:** the strip keeps its button row there and the "..." is hidden.
- **Not in the menu:** picker's in-app-browser "N" is added inside `createCompactButtonGroup` on a copy of the array, so it isn't on `_scrayButtons` and doesn't appear.

**3. BM modal: an Add note button between Save and Delete.**
- It only shows when there's a new-bookmark row, i.e. a playhead on this video. Tapping it focuses `#newBmNote` with the caret at the end.
- It fixes more than reach. The existing auto-focus on open runs after `await scrayBmSync`, outside any gesture, and iOS won't raise the keyboard for that. Focusing inside the tap does.
- It's `flex: 1.3`, nowrap, with 4px side padding, so "Add note" stays on one line and the four buttons stay the same height.

**4. BM modal: quick notes add to the note while you're typing it.**
- **When it applies:** only while the new-note field is active, tracked by `noteFieldActive`. That turns on when the field is tapped, typed in or opened with Add note, and off on blur.
- **What a tap does then:** the note is added to the end of what's typed (`"hello" + beta → "hello beta"`) and the field is re-focused, so the keyboard stays up. Outside that, a quick note saves straight away as before. Swap and delete modes still just fill the field.
- **Why it's read at the press:** on a phone the tap takes focus off the field before the click fires. So the state is read at touchstart/mousedown. On desktop, mousedown is prevented so the caret never leaves.
- **Auto-focus doesn't count:** it deliberately doesn't set the flag. On desktop that focus sticks, and every quick note would otherwise stop saving.
- The hint above the rail now mentions both behaviours.

**Tested** in the harness at 390×844, both apps:
- **Bar position and menu:**
  - MPFS bar top is 28px and the FLS edge is 40/90px, still right after a thicker rebuild.
  - No button row shows in the bar. The "..." sits right of the pill on the same line, under the strip, and receives taps.
  - The menu opens above the player with Play, Download, Score, Add to Basket, Stash, Bookmarks, then the usual items, still in fullscreen and with no rename.
  - Add to Basket adds, and the next open reads Remove from Basket. Score opens the score picker on top.
  - MPB keeps its row with no "...".
- **BM modal, with touch taps and with mouse clicks:**
  - The buttons read Save | Add note | Delete | Close on one line, all the same height.
  - Add note focuses the field. Typing "hello" then tapping beta and gamma gives "hello beta gamma", with the field still focused and nothing saved.
  - With the field blurred, a quick note saves and closes. Tapping into the field then a quick note fills it.
  - After the auto-focus on open, a quick note still saves. Swap-armed still fills.
- 13.29's FLS peek/panel suite and 13.30/31's strip suite still pass.

**Worth watching.** On iOS, whether tapping a quick note while typing dismisses the keyboard and brings it straight back, a visible flicker, rather than leaving it up. The re-focus happens inside the tap, so iOS should allow it either way.

### picker 13.31 / native 13.31 — stable: dark strip title, small text, B back in the strip
<!-- 2026-09-10T13:23Z -->

Follow-up to 13.30 from Mac's testing. He asked for three things.

**1. White text on black, like the old title.**
- 13.30 took the bar's dark background away and let the strip's light MPB look show at 50%. That is reverted: the bar keeps `rgba(0,0,0,0.5)`, its padding and its 0.5 opacity, exactly as the old title had them, and the filter pill sits on it again with no background of its own.
- Inside the bar the strip is transparent (its hover grey too), with no border.
- All text is white: crumbs, separators, filename, score and size all set their colours inline, so the rule is `*:not(button)` with `!important`. The buttons keep their own colours.
- The in-basket highlight on the filename was pale pink (`rgb(249,215,221)`), which can't take white text. In the bar it becomes the basket button's pink at 0.75. It's matched on the inline style string (`span[style*="249, 215, 221"]`), because that's all the highlight code writes.

**2. Oversized text on the first FLS entry.**
- **Not reproducible here.** Headless Chromium doesn't autosize text, so the fix below is untested on a device.
- **Cause, by elimination:**
  - Every size in the strip is in rem, and no CSS rule that reaches it in FLS makes it bigger.
  - That leaves iOS WebKit's text autosizing, which inflates small text in blocks it considers wide. The FLS player is laid out 844px wide before rotation.
  - The old title was exempt, because WebKit skips `nowrap` and `overflow: hidden` text. The strip wraps, so it isn't exempt.
- **Fix:**
  - `.fls-video-title` now has `-webkit-text-size-adjust: 100%`, which is inherited by the strip and the pill.
  - The strip in the bar gets an explicit `font-size: 0.65rem` (the old title's size, ⚙️) and `line-height: 1.3`. It was using MPB's 0.7rem.
- If it still happens, the next suspect is Plyr adding `viewport-fit=cover` to the viewport meta on its first fallback entry on iOS.

**3. B button instead of "Add to Basket".**
- `createCompactButtonGroup` swaps S into B's visible slot and moves B into the overflow as "Add to Basket", but only when the array has no S of its own. This is the same fix as 13.24 for list rows: the strip's button array (`rebuildVideoInfoDisplay`) now lists an S spec straight after B, so the swap is skipped.
- `visibleCount` goes from 5 to 6, and the desktop right-click slice changes from `slice(5)` to `slice(6)`, so the row reads **P D ★ B S BM …** and the overflow is unchanged.
- The S spec is a copy of context-menu.js's and needs to follow it if that ever changes.
- This is the same strip in MPB, so MPB gets B back too.

**Tested** in the same harness at 390×844, both apps. 13.30's checks plus these:
- **Look in the bar:** 0.5 opacity on the dark background, and the pill has no background. The strip is transparent with white text, no text is any other colour, font 10.4px, text-size-adjust 100%.
- **Buttons:** the row reads P D ★ B S BM …. B adds to the basket and the highlight turns the strong pink. The … menu has no Add to Basket.
- **FLS inset:** still holds for short and long names.

### picker 13.30 / native 13.30 — stable: now-playing strip as the FLS / MPFS title
<!-- 2026-09-10T13:22Z -->

Mac asked for the title in FLS and MPFS to be replaced by the now-playing bar, at 50% transparency, with the filter pill kept underneath it. The now-playing bar is `#currentVideoInfo`, the strip MPB shows under the player: folder crumbs, name, score, size, and P D ★ S BM ….

**Moved, not copied.** `syncNowPlayingStripPlacement` in player.js moves the strip itself into `.fls-video-title`, just above the pill, while `body.manual-rotate-landscape` or `body.portrait-fullscreen` is set. When both classes go, it moves the strip back directly after `#inlineVideoContainer`. A copy was ruled out:
- A copy would lose every listener.
- It would also go stale. `rebuildVideoInfoDisplay`, `updateNowPlayingBasketHighlight`, the rename/score refreshes and the "video info disappeared" watchdog all look the strip up by id. Moving it means they keep working wherever it sits.

**When it moves.**
- `syncVideoTitleBar` calls `syncNowPlayingStripPlacement` at its end. `updatePlayerStateClass` already calls `syncVideoTitleBar` synchronously on every mode change, so on exit the strip is back under the player before `computeBottomDock` measures it. A MutationObserver would have fired too late, after the dock had measured the strip inside the bar.
- A body-class MutationObserver catches any class change that doesn't pass through there.
- Picker's `ensureVideoTitleBar` removes an orphaned bar after a player rebuild. It now rescues the strip first. Native adopts the orphan instead, so the strip moves with it.

**FLS thickness.** The rotated FLS title is positioned from its own `offsetHeight`, and the strip is taller than the old one-line title and changes with every rebuild. So:
- Picker now has native's `applyFlsTitleInset` helper, with its 20px inset moved to a top-level `FLS_TITLE_EDGE_INSET_PX`.
- A ResizeObserver on the bar re-applies the inset in FLS whenever the bar changes size. It only writes `left`, which doesn't change the bar's size, so it can't loop.

**CSS.** Everything is keyed on `.fls-video-title:has(> #currentVideoInfo:not(:empty))`. With nothing loaded, the bar falls back to its plain filename.
- **Replacing the title:** the bar's filename text is hidden.
- **Transparency:** the bar keeps its base `opacity: 0.5`, which is what makes the strip 50% see-through. It also keeps its fade with the controls. Its dark background and padding are dropped, and the dark `rgba(0,0,0,0.5)` backing moves onto the filter pill so the pill looks as before.
- **Width:** the bar is `width: max-content`. Without it, MPFS's `left: 50%` anchor shrink-wrapped it to about 222px.
- **Undoing the page placement:** the strip is un-hidden from the fullscreen hide list. MPB's full-bleed width, the bottom dock's fixed position and the keyboard rule are undone. It gets `order: 0`, because MPB's `order: 2` had put it below the pill in the flex column.
- **Taps:** the strip is tappable in both modes, although the bar is display-only in MPFS. It stops taking taps while faded with the controls, unless a load holds the bar up, and during an FLS peek.
- **Rename:** the bar's rename-on-tap ignores taps that come from inside the strip. The strip's own filename still renames; its score, size and gaps don't.

**Popups.** The strip brings buttons into fullscreen whose popups used to sit under the player: …, folder crumbs and the tag-action modal, ★'s score menu. 13.29's lift list (`.basket-json-modal`, `.context-menu`, `.score-context-menu` and the rest, to 2147483647) now applies under `body.fullscreen-active` instead of only `body.scray-fs-panel-open`. The error overlays are still left out.

**Tested** in headless Chromium at 390×844, both apps, on each app's real index page with Plyr in its fallback fullscreen:
- **MPB:** the strip sits under the player.
- **MPFS layout:** the strip is in the bar above the pill, and the pill sits underneath it. The title text is hidden. The bar is 0.5 opacity with a transparent background, and the pill keeps its dark backing. The bar is 312px wide at the top.
- **MPFS buttons:** the strip's ★ is hit-testable and opens the score menu above the player, with no rename. The … menu opens above the player.
- **FLS:** the strip is in the bar, with its edge at the inset: 20px on picker, 70px on native.
- **FLS rebuild:** rebuilding with a long name made the bar thicker, and the edge stayed at the inset. Tapping the size span doesn't open rename.
- **Exits:** FLS → MPFS keeps the strip in the bar. Leaving fullscreen puts it back under the player and it re-docks.
- **Empty strip:** the plain title comes back.
- 13.29's FLS peek/panel checks still pass.

**Worth watching.**
- On native, the strip reaches the top-right clock in MPFS, and they overlap.
- The strip is 312px wide in fullscreen, against 390px in MPB, so a long name wraps to more lines.
- Native turns `.basket-json-modal-content` 90° in FLS. A tag-action modal opened from the strip there is turned like every other FLS modal, even though the strip itself reads upright.

### picker 13.29 / native 13.29 — stable: FLS peek, H and B panels over FLS
<!-- 2026-09-10T13:21Z -->

Mac asked to get rid of the pause menu's B modal (its own history / basket / … tabs) and use the ordinary panels instead:
- An "up" swipe in FLS slides the player up and out of the way, leaving a sliver of it showing, so the main page is usable while FLS stays on. Playing anything brings the player back down in FLS.
- A new **H** circle between F and B opens the normal history panel on top of FLS. **B** now does the same with the basket panel.

**The old modal is gone.** `showPlayerBasketModal` and `downloadCurrentVideoFromModal` are deleted from player.js in both apps. `#playerBasketModal` is still named in a few CSS selector lists and in the text-selection exemptions. Those selectors now match nothing and do no harm.

**Peek (`setFlsPeek`).** A physical rightward swipe is "up" for the rotated video. That branch of `stopScrub` used to do nothing.
- **FLS state stays on.** `manualRotationActive`, the fullscreen and the body classes all stay. `applyManualRotationStyles` puts `translateX(innerWidth − 28px)` in front of the rotation, so the box slides right and its bottom edge (which carries the progress bar) stays on screen. Coming back only removes the translate, so nothing has to be re-entered.
- **`body.fls-peek` gives the page back:**
  - The fullscreen hide list and FLS's black `body::before` now have `:not(.fls-peek)`, and so do the black body background and the hidden search bar. The page's own rules take over again. This was chosen over re-showing each element with a guessed `display` value.
  - The inline body lock (`overflow:hidden; position:fixed`, set on entering portrait fullscreen and again by Plyr's fallback) is saved and cleared, then restored exactly on return.
  - `#inlineVideoContainer` is still a full-screen fixed layer at max z. It and all its children get `pointer-events:none`, so taps reach the page.
- **Coming back.** `.fls-peek-catcher` is added as the player's last child and covers the sliver. A tap on it calls `setFlsPeek(false)`. It stops its own touchstart and touchmove, so the scrub and tap-zone handlers underneath never see those touches. `playVideoInline` ends a peek before loading, and `resetManualRotation` clears one if FLS is left.
- Picker's scroll-lock `touchmove` handler skips a peek.
- The swipe distance is the same 60px as swipe-down-to-exit. The sliver width and slide duration are the ⚙️ knobs `FLS_PEEK_SLIVER_PX` and `FLS_PEEK_ANIM_MS`.

**Panels over fullscreen (`scrayOpenPanelOverFullscreen`).** H and B call the panels' own `toggleHistory` / `toggleBasket`, so it's the same panel in its usual portrait layout. `body.scray-fs-panel-open` is followed by a MutationObserver on both panels and on the body's classes, not set at each call site. Panels close from several places (swipe, P, the backdrop), and this catches all of them. The class is only on while a panel is open, the page is fullscreen, and there is no peek. Stacking, bottom to top:
- FLS black backdrop, 2147483000 (unchanged)
- player, 2147483100 (FLS writes the inline z itself; CSS covers `#inlineVideoContainer` and MPFS)
- `#scrayFsPanelBackdrop`, 2147483500, dimmed; a tap closes the panel
- panel, 2147483600
- popups a row can open, 2147483647: rename/bookmarks, file-ops, score, tags, context menu, stash chips

The panels are left out of the fullscreen hide list only while the class is on. The FLS 0.75 fade on modals is turned off while a panel is open.
- **Native only:** it turns `.basket-json-modal-content` 90° in FLS, and that is undone under the class.
- **Error overlays are deliberately not lifted.** They aren't opened from a panel, and one left over from a failed load covered the panel in testing.

The circles work in MPFS too, so the MPFS swipe-down-to-exit now ignores touches in the panels. Scrolling a panel's list is a downward drag and was exiting fullscreen.

A peek closes any panel opened over FLS. While peeking, the corner buttons open the panels normally, at their usual z.

**Tested** in headless Chromium at 390×844 (touch), against each app's real index page with Plyr 3.7.8 in its CSS fallback (as on iPhone) and a generated webm. CDP touch events drove the gestures. All checks pass in both apps:
- **Circles:** F H B BM ★ RN − +.
- **Peek:** a rightward swipe on the video peeks and leaves translateX(362px). FLS classes stay. The page is hit left of the sliver and the catcher on it. Corner buttons show, the body is unlocked, the page scrolls, and a page drag keeps the peek.
- **Return:** tapping the sliver brings the player back and restores the lock and hides.
- **H:** history opens over FLS and the player drops to 2147483100. The panel and the backdrop beside it each get their taps. A modal opened from a row sits above the panel, upright and solid.
- **B:** swaps to the basket. A backdrop tap closes it, FLS stays, and the z is restored.
- **Peek with a panel:** peeking closes the panel over FLS. History then opens normally from the page.
- **Leaving a peek:** playing while peeking returns to FLS. FLS → MPFS from a peek clears it.
- **MPFS:** the panel sits over the player, and dragging down in it doesn't exit.

**Worth watching.**
- On the device: whether iOS's rubber-banding on the unlocked page during a peek fights the fixed player, and whether 28px is enough of a target.
- The basket panel opens under the sliver's 28px on the right. The sliver sits on top and a tap there brings the player back, not the basket row.
- While peeking the video keeps playing; nothing pauses it.

### picker 13.28 / native 13.28 — stable: group small files by folder
<!-- 2026-09-10T11:50Z -->

Small files from the same folder now show as one line for the folder. Mac's reason: small files tend to be watched together, and they were scattered through the list. Files under 100 MB that aren't matched on StashDB are grouped. The group line shows the folder in the studio and performer columns, "misc <100mb · N" where the filename would be, and the folder's total size. Tapping it shows an Add folder to basket button and the files, each an ordinary row. Mac chose:
- grouping in the main list and the basket only, in both apps; random and history stay ungrouped
- a group needs 2+ files, so a lone small file keeps its own line
- in the basket, small files from one folder are pulled together even if they were added at different times

**The rule** is `scrayGroupKeyFor` in render.js. A file qualifies when:
- its size is known and under `SCRAY_GROUP_MAX_BYTES` (100 × 1024²)
- it isn't yet-to-upload
- it isn't stash-matched, by either signal: `scrayHasStashMatch` (the server's matched set, the same one that colours S) or a scene name in `scrayStashNames`

The group key is the file's full folder path: the catalogue path on Native, so files at the top of the iOS folder don't all fall into one group. `SCRAY_GROUP_MIN_FILES` = 2 and `SCRAY_GROUP_LABEL` are ⚙️ knobs next to it.

**Order is real, not just drawn.** `scrayGroupVideos(list)` puts each group where its FIRST file sits in the given order, keeps the files' order within the group, and returns the reordered array. Next/previous in the main list play `paginationState.allVideos`, and the basket plays `basketVideos`. Both arrays are reordered so play order matches the screen.
- **Main list:** `scrayGroupMainList` runs after sorting, both in `renderPaginatedListSetup` and in `scrayApplyListSort`. A group therefore sits where its best-placed file would under any sort, and its files are sorted among themselves.
- **Basket:** it only syncs a list of keys, so nothing about grouping can be stored. `renderBasket` works it out every time. If that moves files, it writes the new order to `basketVideos` and calls `saveBasket()`. That call pushes the order out, except during a pull, which already suppresses pushes. Every device applies the same rule, so the result is stable.

**Main list rendering.**
- `appendVideoList` builds a group line when its first file comes past, with all its files inside, and skips the rest.
- `renderNextChunk` counts lines, not files (`scrayChunkEnd`). A group is one line and is never split across chunks. With 40 small files and 30 singles, the first 25 lines hold 64 files.
- Each file keeps its own `allVideos` position for play, looked up from `paginationState.indexOf`.
- Numbers count lines, and a group's files are numbered within the group. `cfg.number` on `scrayBuildListRow` carries the printed number. `removeRowFromLists` renumbers the same way.
- Open groups are remembered per list (`scrayOpenListGroups`), so a re-sort or re-render leaves them open.
- A group line is `li.lc-row.lc-group` with no `data-video-id`, so anything that looks rows up by video id skips it. `updateBasketHighlights` calls `scrayRefreshGroupBasketState`. A group line turns pink when every file is in the basket, and its button then reads "Remove folder from basket".

**Basket actions.** `scrayAddVideosToBasket` / `scrayRemoveVideosFromBasket` make one basket change, with one save, sync and redraw, instead of one per file. Added files go on top in the group's order, as `addToBasket` does. In the basket the group button only removes the folder. The group's # ticks or unticks every file in it.

**Dragging in the basket.**
- The group line is the draggable element, carrying `dataset.index` (its first file) and `dataset.count`. The files inside aren't draggable, and a long press on one drags the whole group.
- The drag code now uses basket positions from `dataset.index`/`count`, not the element's position among `li[draggable]` (a group is one element holding several files).
- It splices `draggedCount` files.
- A drop anywhere inside the block's own span does nothing.
- This applies to both drop paths: the desktop drop and the touchend.

**Tested** in the harness at 390px, both apps:
- **Main list:**
  - Groups sit at their first file; lone, stash-matched and large files keep their own lines.
  - `allVideos` has group files together.
  - The group line cells and the numbering are right.
  - Tapping opens the group; its files are numbered 1–3 and open and play at their `allVideos` position.
  - Add folder adds all three in order, the button flips and the line turns pink. Remove folder takes them out.
  - After sorting by size, the group sits at its biggest file and stays open.
  - Chunking gives 25 lines = 64 files, and the next chunk continues numbering at 31.
  - Delete renumbers.
- **Basket:**
  - Files added apart are pulled together, and the array and localStorage follow.
  - The group drags as a block and its files don't drag.
  - The # ticks both files.
  - Playing a group file uses its basket position.
  - A real mouse drag moved the group below another file as a block.
  - Remove folder works.
- All earlier list, panel and toolbar checks still pass.

**Worth watching.**
- Deleting one file from a group updates the list, but the group line's count and total size stay out of date until the list next redraws.
- StashDB match data loads after boot. A file can leave its group on the next redraw once its match arrives, which may reorder the basket slightly.

### picker 13.27 / native 13.27 — test: no B button on basket rows
<!-- 2026-09-10T10:58Z -->

Mac found the B on an open basket row redundant, since the row is already in the basket. In 13.25, `scrayArrangeOpenRowButtons` had turned the basket's "Remove" spec into that B. It now drops the spec instead. A single row is removed by ticking its # and pressing Remove selected (13.26). A basket row's buttons now read **D ★ S BM R …**, and the More menu is unchanged: Move … Stats, Move to top, X.

The number of visible buttons is now counted up to and including R, not fixed at 6. That way a list without a B shows one fewer button in the row, rather than pulling "Move" out of the More menu to fill the gap. The main, random and history lists still show B D ★ S BM R ….

Checked in the harness, both apps: the basket row's buttons are D ★ S BM R … on one line, and the More menu has no Remove and no Add to Basket. The main-list, random, history and toolbar checks all still pass.

### picker 13.26 / native 13.26 — test: basket toolbar full labels, clear selection
<!-- 2026-09-10T10:57Z -->

Mac asked for three things in the basket toolbar: a Clear selection button next to ALL and REM, full names instead of abbreviations, and no push/pull buttons.

- **Native:** the ↑ push and ↓ pull (to Excel) buttons are gone, along with their handlers in basket.js and in basket-index.js's desktop clone. The toolbar is now Select all / Remove selected / Clear selection / More…. Native's basket stays on the device and the Excel backend is retired. The "💾 SAVE / 📂 LOAD … Excel" entries in the More menu were not part of the request and are still there.
- **Picker:** Mac chose to keep the playlist buttons, renamed in full: 📂 Load playlist / 💾 Save playlist / Select all / Remove selected / Clear selection / More…. wholesale.php carries a copy of the same markup and was updated to match.
- **Clear selection** (`#basketClearSelBtn`) is bound in basket.js and again on the desktop clone in basket-index.js. The "CLR - Clear Selection" item has been removed from both More menus in both apps, so it isn't in two places.

**Layout (≤768px).** The toolbar used to be flex, with fixed 36px icon slots. It is now a grid of equal buttons, and labels can wrap to two lines:
- Native's four buttons sit on one row.
- Picker's six sit three per row, over two rows. This is chosen with `.basket-tools:has(> button:nth-of-type(5))`, so both apps share the same CSS.
- Labels are 0.66rem. The rule is scoped under `#basketPanel` because the "base rules" block later in style.css sets `.basket-tools button` back to 0.7rem.
- The landscape rule that hides every toolbar button not on its list now includes the new button.
- The toolbar is taller than the 50px that `#basketList`'s `max-height: calc(100% - 50px)` allowed for. The list now sizes by flex (`flex: 1 1 auto; min-height: 0; max-height: none`) so the toolbar can't be pushed out of the panel.

**Tested** in the harness at 390px, for both apps:
- The labels are correct and none are cut off.
- Picker's toolbar is two rows and Native's is one.
- The toolbar sits inside the panel and the list ends above it.
- Select all, Clear selection and Remove selected all work.
- Neither More menu has Clear Selection.
- The 13.25 list checks still pass.

### picker 13.25 / native 13.25 — test: column rows for random, history, basket
<!-- 2026-09-10T10:56Z -->

The random list, history and basket now use the main list's column rows. Mac's choices:

- **Random:** the same six columns, still on the blue background. The headings don't sort, because the random list keeps the order it was drawn in, and that is also the order next/previous plays.
- **History and basket:** five columns (#, studio, perf, file, ★), no size.
- **Selecting:** in history and the basket, tapping the # ticks the row (it shows ✓ and turns yellow). History's checkboxes are gone, and tapping a basket row no longer selects it.
- **History time:** history's played time is only shown in the open row, not as a column.
- **Panel width:** both panels are now 80% of the phone width (they were 49%).
- **Basket squeeze removed:** the basket no longer squeezes the page to 51vw.

**One builder.** `scrayBuildListRow(video, index, cfg)` in render.js replaces `buildMainListRow`, and draws all four lists. `cfg` sets:
- `list`: which columns to draw and which open-rows set to use.
- `buttons`: that list's own button specs.
- `rowKey`: history passes its entry id, because one file can be in history more than once.
- `select`: makes the # a tick.
- `playedAt`: history only.

The main and random lists are built in render.js (`appendVideoList`, and `renderVideoList` for `#playlist`). history.js and basket.js keep their own button arrays and call the builder. The bookmarks page and the landscape panel still use `buildVideoRow`. `scrayOpenListRows` is now one set per list.

**Each list keeps its own actions, in one layout.** `scrayArrangeOpenRowButtons` puts any list's specs into B D ★ S BM R …:
- P is held back, and tapping the text calls it. So history's play still closes the panel, and the basket's still plays in basket order (closing the panel on phones).
- The basket's "Remove" becomes its B, since removing is what B does to something already in the basket. It is no longer in the overflow menu; "Move to top" still is.
- History and the basket call bookmarks "Bookmarks". It is renamed BM so it sits in the row and gets the bookmarked colour.
- The basket keeps its own R spec, recoloured. The other lists get a new one.

**Basket drag still works.** The row keeps `draggable` and `dataset.index`. `setupDragAndDrop` runs on the new `li`, and the header is a `div`, so the `li[draggable]` lookups skip it. A long press still starts a drag; a plain tap now opens the row.

**player.js.** `attachBasketPlayButtons` (run on DOMContentLoaded) adds a "Play Inline" button to every `#basketList li`. It now skips `.lc-row`, which would otherwise have gained a stray button.

**CSS.** The list block's selector is now `:is(#taggedVideosContainer, #playlist, #historyList, #basketList)`. `:is()` takes the specificity of its strongest member, so it still beats the old per-list id rules. Old rules that had to be undone:
- History and the basket were white bordered cards.
- History marked basket membership with a pink background on each span (`#historyList li.basket-added span`). The pink now goes on the row. Search highlights keep their colour because they carry an inline background.
- The basket's buttons were `flex: 1`, which stretched "…" to full width.
- `#basketPanel #basketList .compact-btn-group { gap: 15px !important }` needed the double-id `:is(#historyPanel, #basketPanel) :is(#historyList, #basketList)` to beat it. The panels' buttons are also packed a little tighter so all seven fit on one line at 80% of 390px.

Row backgrounds are set once for all lists, weakest first: open, then in the basket, then ticked.

**Squeeze removed.** All four `body:has(#basketPanel.basket-open)` squeeze blocks are gone: the ≤768 one, the two landscape ones (player and video info) and the portrait player/info one. The landscape loading-overlay rule stays. Other changes:
- `#basketPanel` is 80% in the ≤1024 block, and `#historyPanel` is 80% in style-index.css's ≤768 block. The two notes point at each other so the widths stay in step.
- When history is open on a phone, the corner buttons used to move to `calc(49% + 10px)`. They now stay where they are. The panel stops short of the bottom, so they sit below it. **This rule differs between the apps:** Picker's corner buttons sit at the left edge, Native's are centred (`left: 50%`). The first patch used the Picker value for both and moved Native's buttons.

**Tested** in headless Chromium at 390px with both panels in the page and the real history.js / basket.js / basket-index.js:
- Random: total, then header; six columns; headings don't sort; still blue; tapping the text plays with the `random` context.
- History: five columns, no checkboxes, panel 312px wide. Tapping # ticks the row without opening it. Only the tapped duplicate entry opens. The open row survives a re-render after ticking. The played time shows to the minute. R renames. Tapping the text plays and closes the panel. B adds to the basket and the pink is on the row, not on each span.
- Basket: draggable, with indexes. The page is not squeezed. Tapping the line opens the row without selecting it; tapping # selects. The buttons read B D ★ S BM R … on one line. The overflow has Move to top and no Remove. Tapping the text plays with the `basket` context. B removes the item.
- Corner buttons don't move when either panel opens, in both apps.
- The main list's earlier checks all still pass.

**Worth watching.** The history and basket panels haven't been checked on the desktop layout (the basket column, history at 25%). Rows there use the same CSS, so they should just be narrower.

### picker 13.24 / native 13.24 — stable: B basket button replaces P in open rows
<!-- 2026-09-10T09:50Z -->

Mac asked for P to become B (add to basket) in an open row of the main list, with "Add to Basket" removed from the overflow menu. An open row's buttons now read **B D ★ S BM R …**.

- **P's spec is removed from the array but kept.** The text tap calls that spec's `onClick`, so tapping the name still plays exactly what P did. The basket spec moves to index 0.
- **S is added here rather than by the button group.** Left alone, `createCompactButtonGroup` finds a B, swaps S into B's slot (index 0 now, which would push basket off the front) and adds a renamed "Add to Basket" just before X in the overflow. It only does that when there is no S in the array. Adding an identical S spec after ★ skips the swap entirely; S still gets its matched/unmatched colour, because `scrayApplyStashButtonColour` looks S up by label. The S spec is a copy of the one in context-menu.js, which is identical in both apps. If that one ever changes, this copy needs to follow.
- The right-click menu slices the same array from index 3 (S BM R Move …), so it also has no basket entry.
- Only the open row changed. `buildVideoRowButtons` and the random list and bookmarks page still show P and put basket in the overflow.

Checked in the harness for both apps:
- The buttons read B D ★ S BM R ….
- B adds to the basket and highlights the row, and a second tap removes it.
- B neither plays nor renames.
- Tapping the name still plays in the `main` context.
- The overflow menu has no basket entry and no second S. Picker's reads Move, Refresh Data, Refresh Folder, Open Link, Copy Name, F tally, Stats, X; Native's is the same without Refresh Folder.

### picker 13.23 / native 13.23 — stable: R rename button, tap name to play
<!-- 2026-09-10T09:49Z -->

Mac asked for two changes to open rows in the main list: tapping the name should play the video, and rename should move to an **R** button next to BM. P stays as it is for now.

- R is spliced into the button specs straight after BM, only in `ensureMainListDetail`. `buildVideoRowButtons` is unchanged, so the random list and the bookmarks page don't get an R. The visible count went from 5 to 6, so R shows in the row (P D ★ S BM R …) rather than in the overflow menu. It sits after S has swapped into B's place, and Native's in-app N button bumps the count on its own. R also appears in the right-click menu, because that menu slices the same array.
- A tap on the text of an open row calls the P spec's own `onClick`, so tapping the name and pressing P can never start different things. Only taps on `.lc-d-line` text count. A tap that misses a button and lands in the padding below the row doesn't start a video. Folder, bracket and StashDB tags (underlined, and they stop propagation) still do their own thing.
- The closed line still opens and closes the row. Nothing is renamed by tapping any more.

Checked in the harness, for both apps: the buttons read P D ★ S BM R …; tapping the name plays in the `main` context at the row's index and doesn't rename; R renames and doesn't play; P still plays; a tap in the padding does nothing; a folder tag doesn't play.

### picker 13.22 / native 13.22 — stable: tighter list columns, two-line names
<!-- 2026-09-10T09:48Z -->

Mac asked for more room in the column list: numbers against the left edge, names wrapping to two lines, and a narrower score column so the filename gets more width. Size is unchanged.

- **The # column.** The row's left padding went from 6px to 2px, and the column from 1.75rem to 1.5rem. Numbers and the header are now left-aligned. Number text is a fixed 0.6rem and no longer grows on an open row, because the column is only just wide enough for "1000." at that size.
- **Two-line names.** Studio, performers and file clamp to two lines (`-webkit-line-clamp: 2`) at line-height 1.2, with `overflow-wrap: anywhere` so filenames without spaces still break. `--lc-font` went from 0.68rem to 0.65rem: two lines are then 25px, which fits inside the unchanged 30px row. At 0.68rem it would still have fitted, but with only a pixel or two to spare. An open row keeps 0.75rem, and two lines of that (28.8px) still sit inside 30px.
- **The score column.** The header is now ★, and the column went from 2.5rem to 1.4rem, which is enough for "10" and "7.5". Column headers now carry a long `name` for the tooltip.
- **Where the space went.** The file column share rose from 1.7fr to 2.15fr, so the width freed by # and score goes to the filename rather than being split three ways. At 390px the filename is about 121px wide (it was about 96px), and studio and performers stay about 56px.
- The open row's indent follows the new # width: `calc(1.5rem + 8px)`.

Checked in the headless harness at 390px: a long row is still 30px tall, the filename wraps to exactly two lines, the number starts 2px from the container edge, "10" fits the score column, and there is no horizontal overflow.

### picker 13.21 / native 13.21 — stable: smaller text on closed list rows
<!-- 2026-09-10T09:47Z -->

Mac asked for smaller text on the new column list so more of each name fits, without changing the row height, and for open rows to keep the larger text.

- The size of the closed-row text is now one setting, `--lc-font`, on `#taggedVideosContainer`. It is 0.68rem (it was 0.75rem). The `#` and Size columns are set a little smaller than that, using `calc()` from the same value.
- An open row, including its top line, uses `--lc-font-open`, which is 0.75rem. The detail lines were already 0.75rem and are unchanged. Each row picks between the two through a per-row `--lc-cell-font`, so only `.lc-open` needs to switch it.
- The row height stays at `--lc-row-h` (30px), because that sets the line's min-height and doesn't depend on font size.
- New rule: spans inside a cell (search highlights) now inherit the cell's size. Before this, the older `#taggedVideosContainer li span { font-size: 0.75rem !important }` rule would have made a highlighted word bigger than the rest of its cell. That didn't show while the two sizes were the same.

Checked in the same headless harness at 390px: closed text is 10.9px, open-row text is 12px, both lines are 30px tall, and highlighted words match their cell.

### picker 13.20 / native 13.20 — stable: main list as columns, tap a row to open it
<!-- 2026-09-10T09:46Z -->

The main list (`#taggedVideosContainer`) now uses Wholesale step 1's compact layout. Each file is one line with six columns: `#`, studio, performers, file, score, size. Tapping the line opens the full row underneath it: path; studio / performers / title; filename [score] (size, duration); views · watched · played · created; and the button group. The random list, the bookmarks page and the landscape panel are untouched. Landscape is being dropped, since the app doesn't rotate.

**Studio and performers columns.** StashDB is used where it has a value. Otherwise the folder path stands in: every folder above the last one for studio, the last folder for performers. Each column falls back on its own, so a studio-only match still takes its performers from the folder. The path used is the catalogue path (`scrayResolvePathParts` on Native), with the top folder trimmed by `scrayNameCrumbs` the same way names are. Values from the path are greyed so you can tell they didn't come from StashDB. The sort reads the same `scrayListColumns()` the row draws with, so a column sorts by exactly what it shows.

**One sort for headings and buttons.** Mac chose a combined sort. Headings (studio, perf, file, score, size) and buttons (views, watched, played, created) all add keys to one ordered `scrayListSort`, in the order they were tapped. The first tap adds a key, the second reverses it, the third removes it. Once there are two or more keys, each arrow shows its rank (↓1, ↑2). Clear empties the sort. Some decisions worth keeping:

- **The boot default (created ↓) gives way to the first tap.** Left in place, a heading tap would only break ties between identical created dates. That never happens, so the tap would look like it did nothing. Tapping Created itself carries on cycling the default instead. The flag is `scrayListSortIsDefault`.
- **Nulls sort last in both directions**, as in Wholesale. An unscored file is not a zero-scored one. Views and watch time are counters, so a missing value counts as 0.
- **Ties fall back to the unsorted filter order** (`paginationState.unsortedVideos`), not to the previous sort. Removing a key puts rows back where the filter left them.
- **Each key is read once per video before sorting.** Studio and performers go through the StashDB name lookup, which is too slow to call on every comparison.
- Re-sorting keeps the current list depth, so a 200-row list isn't cut back to 25.

The old `current*SortState` variables stay declared because random-panel.js's landscape buttons still write to them. Their toggle and label functions in randomiser.js are gone. The `sortVideosBy*` helpers stay, since the bookmarks page uses them.

**The open row.** It is built the first time a row is opened, so a long list costs short lines rather than a button group per row. The button specs moved out of `buildVideoRow` into `buildVideoRowButtons`, so old rows and open rows share one set. Open rows are remembered by video id, which keeps a row open when a score, rename or sync re-renders the list. Only one row is open at a time (`SCRAY_LIST_ONE_OPEN`). Closing a row above the one you tapped scrolls by the difference, so the tapped row stays under your finger. Rename, which used to be a tap on the row, is now a tap on the open row's text. Right-click on a closed row still shows the overflow menu.

Lines 1 and 2 of the open row both use `createClickablePath`, so folder crumbs and StashDB chips keep their click behaviour. Each is passed a copy of the video:

- **Line 1** gets a `videoKey` that no StashDB row can match. Otherwise a matched video would print its scene name instead of its path.
- **Line 2** gets an empty path. Otherwise a studio-only match would repeat line 1.

**Things other code relies on.**

- The header is drawn inside the container as its first child, so it moves with the container in `desktop-layout.js`. `appendVideoList` adds it again whenever the container has been cleared.
- The `#` cell's first text node is still `"N. "`, so `removeRowFromLists` renumbers after a delete without changes.
- `patchScoreInLists` hands `.lc-row` rows to `scrayListRowSetScore`, which updates the column and the open row's badge. Without this it would have added an old-style badge span into the grid.

**CSS traps.**

- Column widths are in rem. The header font is smaller than the rows', and em widths put the header columns out of line with the rows.
- Buttons in the open row have to undo two older rules: style.css's full-width button rule on phones, and style-index.css's fixed 20px `.compact-btn`.
- The older `#taggedVideosContainer li` rules are `!important` on phones. The new rules beat them with an extra class.
- Sorted SCORE and SIZE headings are allowed to overflow to the left, into the empty space next to FILE, instead of cutting off.

**Tested** in headless Chromium at 390px, using the real render / randomiser / ui / file-operations / context-menu / style scripts with sample data for each app. 45 checks passed in each: column fallbacks, every sort path (default hand-off, multi-key ranks, reverse, remove, clear, nulls-last, button + heading together), open/close/accordion, rename vs button taps, P button context and index, a row staying open through a re-sort, score patch, renumber after delete, context menu, search highlight, basket highlight, and no horizontal overflow.

**Worth watching.**

- Six columns on a phone leave the filename about 16 characters. Adjust `--lc-cols` in style.css if the balance is wrong.
- Studio/performers from the path are only as good as the folder layout. A folder deeper than `studio/performer` puts the extra folders into the studio column.
- wholesale.php still has a hidden copy of the old five sort buttons. They are unbound and harmless.

### picker 13.15 / native 13.17 — test: a view now needs 10s of playback, not 20s
<!-- 2026-09-09T19:27Z -->

`SCRAY_VIEW_THRESHOLD_S` 20 → 10, so both gates now sit at ten seconds: ten
seconds of playback counts the view, stamps `last_played`, AND opens the
`time_viewed` gate. Mac's call after living with 20s.

Kept as two constants rather than collapsed into one, because they answer
different questions — "was this watched?" versus "is this worth measuring?" —
and either may want to move without the other later.

Consequence worth knowing: both now fire on the same `timeupdate` tick, so a
qualifying watch sends two pushes in quick succession (the view, then the
first time flush) instead of one. They're deliberately not merged — the view
fires once per load and the flush repeats, and folding them together would
tangle two different lifecycles to save one request.

### picker 13.14 / native 13.16 — stable: flush watch time as soon as the 10s gate opens
<!-- 2026-09-09T19:26Z -->

Follow-up to the entry below, found while testing it. `time_viewed` was only
sent every 60s of playback (plus on pause/end/next-video), so a watch that
ended abruptly anywhere between 10s and 70s — app killed, phone locked, tab
closed — recorded nothing at all. It also made the feature look broken during
testing: play a video, watch the database, see nothing for a full minute.

Now the first flush fires the moment the 10s gate opens, then every 60s after.
The condition is `!s.flushed || s.watched - s.flushed >= FLUSH_EVERY_S`, and
`scrayWatchFlushTime` still no-ops below the gate, so it costs one extra push
per watch and nothing else.

Also added `window.scrayWatchState()` — a read-only console peek at the live
session (filename, watched, flushed, viewCounted, listening). It splits the
chain cleanly when something looks wrong: `watched` climbing with `flushed`
stuck above 10 means the send is failing, not the measuring, which is exactly
the signature of an old api.php silently skipping an `add` field it doesn't
have in `$COUNTERS`.

### picker 13.13 / native 13.15 / browse 13.15 — stable: watch-gated view_count, new time_viewed
<!-- 2026-09-09T19:11Z -->

One change spanning all three repos. Existing view_count values are left
exactly as they are; only counting from here on changes.

**The problem.** `view_count` was incremented inside `playVideoInline` at the
moment a video was *loaded*, before a frame had played. Flicking through ten
videos recorded ten views. That noise also fed the "favour less-watched"
random weighting, so the weighting was partly measuring how often a file had
been skipped past.

**What counts now.** A watch session opens on load (`window.scrayWatchBegin`,
in player.js in both apps) and measures real playback off Plyr's `timeupdate`
stream:

- `SCRAY_VIEW_THRESHOLD_S` of playback → `view_count + 1` and `last_played`,
  once per load.
- `SCRAY_TIME_THRESHOLD_S` of playback → `time_viewed` starts accumulating,
  and the *whole* watched duration counts, including the seconds before the
  gate opened. It is a gate against skim-throughs, not a deduction.

(Both thresholds shipped at 20s/10s and are now 10s/10s — see the top entry.)

`last_played` moved to the same gate as the view deliberately: a three-second
skip-through should now leave no trace at all.

Playback is measured as the *step between* `timeupdate` readings, not
wall-clock. A step over 2s is a seek and contributes nothing; a negative step
is a rewind, same. Pausing needs no handling — `timeupdate` stops firing.
Seconds are on the video's own clock, so watching at 2x banks two minutes of
video per minute of your time, which is what "seconds of this video watched"
should mean.

Unflushed seconds are sent on `ended`, `pause`, `pagehide`,
`visibilitychange`, on the next video loading, and at intervals —
backgrounding the app on a phone is the ordinary way a watch ends and it
fires none of the first two. (Interval behaviour amended in 13.14/13.16
above.)

**time_viewed.** New INTEGER column on `videos`, created on first use by
`ensureTimeViewedColumn()` in api.php — same self-migrating pattern as
`ensureOfflineColumn`, because browse.html's query action is SELECT-only and
there is no console path for an ALTER. It travels as an `add` delta
(`add_time_viewed` → `op.add.time_viewed`), never an absolute: watched
seconds are summed across devices and plays, so there is no absolute for a
client to resolve to. Added to `$COUNTERS`, which is a hardcoded list rather
than a read of `$COLUMNS`, so it is writable on the very request that creates
the column.

On `merge` (api.php and rebuild.php) time_viewed is **summed**, not maxed like
view_count/f_tally — both rows' seconds were really watched. rebuild.php
guards on the column existing, since it also runs against backups that predate
it.

Appended to the *end* of `VIDEO_SCHEMA` in both apps, not slotted in beside
view_count where it reads better. That list is a column *order*; inserting
would silently re-label every column after it in years of exported CSVs.

**Native offline views.** `saveVideoMeta` used to drop play counters entirely
when offline, on the grounds that a view recorded on a plane and replayed days
later would land with the wrong `last_played` and inflate a count nobody could
account for. Both objections are now answered, so they queue like any other
op:

- `last_played` is stamped by `buildOp` at *enqueue* time, not push time — so
  the timestamp is when you actually watched it, not when the network came
  back.
- the double-count risk on replay is handled by op ids (below).

**Op-id dedupe.** Counter deltas are not idempotent: +1 applied twice is +2.
That was harmless while play counters were never queued for replay. Now that
Native holds them through an offline stretch, a push that succeeds on the
server but loses its response on the way back would be retried out of the
outbox and counted twice. Every op now carries an `op_uid` minted in
`buildOp` — minted *there* so the stored outbox entry presents the same id on
a replay; minting it at push time would defeat the point. api.php records it
in the new `applied_ops` table *inside* the push transaction, so a rollback
takes the id with it and the retry is a first sighting again. A repeat is
reported as applied so the client's outbox entry still clears. Ids older than
60 days are pruned on each push.

**Deploy order matters.** browse before the apps. An old api.php ignores both
`op_uid` (an unknown key) and `add: {time_viewed}` (a field not in its
`$COUNTERS`) and still returns ok, so the client clears its outbox and those
seconds are gone. Silent by design, and the reason `scrayWatchState()` above
exists.

**Surfaced in:** Picker's video stats modal ("Time watched", formatted, not
raw seconds); browse.html presets — added to All videos and Most played, plus
new "Most watched (time)" and "Watched vs length" presets. Native has no
stats modal (it doesn't load excel-sheets.js), so nothing to add there.

**Worth watching.**

- A video watched, then re-opened and watched again in one sitting counts two
  views. That is intended — two sittings — but it is a change from one view
  per load.
- `applied_ops` growth on the live database. Should stay small; the prune is
  a plain indexed DELETE on every push.
