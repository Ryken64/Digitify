# Decision log

Every product or architecture decision is recorded here with its reason. Anything not listed is either an internal implementation detail or still open (see **Open decisions** in [ROADMAP.md](ROADMAP.md)). New features and design changes are proposed first and only recorded here once the project owner approves them.

---

### D-001 · Platform and stack
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:** Tauri 2 desktop shell with a Rust core, a React + TypeScript UI (built with Vite) and a SQLite database.
- **Why:** Rust suits the native work: drive I/O, CD ripping, fingerprinting large files, archives, PDF rendering and background jobs. WebView2 (the Chromium/Edge engine) gives full design freedom and the best reader libraries. The footprint is small and capabilities are permission-based.
- **Alternatives considered:**
  - Electron: heavier, and native add-ons are still needed.
  - .NET WinUI 3 / WPF: custom visuals are much slower to build, and EPUB still needs a WebView.
  - Flutter + media_kit: weak reader ecosystem.

### D-002 · Media engines run as separate helper programs
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - **mpv** handles video, music and disc playback.
  - **FFmpeg** (LGPL build) handles probing, thumbnails, encoding and remuxing.
  - Both run as separate processes controlled over IPC/pipes, never linked into Digitify.
- **Why:**
  - Format coverage: MKV/AVI/HEVC/AV1, AC3/DTS, ASS/PGS subtitles, chapters, audio tracks, unprotected DVD/Blu-ray titles and CD audio.
  - A crash in a helper engine can't take Digitify down.
  - Licensing stays flexible.
- **Risk:** showing mpv's native video under the web UI. Proof-of-concept 1 in Phase 0 validates this.

### D-003 · Distribution model: undecided, all options kept open
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - No GPL code is linked into Digitify. GPL tools ship only as separate executables, with their license and a source offer.
  - Core features avoid services that are free only for non-commercial use.
- **Since D-172:** free and open source under the MIT license, with installers published as GitHub releases.

### D-004 · Organization model
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - Every item has exactly one home: a category, optionally inside a collection tree of any depth. Moving an item always has one clear meaning. *(Since D-185 an item can be in several collections of its category; its category is still its one home.)*
  - An item can also sit on any number of **shelves** (many-to-many, like playlists) and carry **tags**.

### D-005 · Core data model
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:** `Category → Collection tree → Item (the work) → Versions (physical or digital) → Files`.
  - Optional **Parts** (chapters, episodes, tracks) each carry their own progress.
  - A physical-only item is simply an item with no digital version.
  - Physical versions record format, edition, condition and storage location.

### D-006 · Roadmap adjustments
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - Added **Phase 0**: scaffold plus two proofs-of-concept (mpv video under the web UI, and a 50,000-item library staying smooth).
  - Moved the physical/digital data model and basic physical cataloging into Phase 1. Only disc-hardware work stays in Phase 4.
  - Moved backup/restore into Phase 1.
  - A first Shelf view ships in Phase 1. Deep shelf customization stays in Phase 5.

### D-007 · DRM policy
- **Date:** 2026-10-30 · **Source:** project brief (non-negotiable)
- **Decision:**
  - Digitify never circumvents DRM. No CSS/AACS/BD+ decryption library or key is bundled, downloaded or loaded.
  - Bundled engine builds are checked to contain no such library (enforced by `scripts/fetch-deps.ps1`).
  - Discs are checked for CSS/AACS before playback or import. Protected content is declined with a clear explanation and never handed to an engine.
  - **Supported:** unprotected DVDs/Blu-rays (home-made, camcorder), data discs and audio CDs. Protected discs can still be cataloged as physical items.
- **Pending:** proposal P8 ("open in a licensed player").

### D-008 · Privacy and network
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - Fully offline: no telemetry, no update checks and no network calls of any kind until the owner approves a specific online feature.
  - Approved online feature: Import from URL (D-028), only when a link is pasted, while an import runs, and while an online item plays.
  - Logs stay on the local machine.

### D-009 · File safety
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - Metadata embedded in files is read on import. Edits are stored in Digitify's database, and files are never modified unless the user explicitly chooses an action such as "write tags to file".
  - Removing an item never touches files.
  - Deleting a copied file requires explicit confirmation and goes to the Recycle Bin.

### D-010 · Library folder
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:**
  - At first launch the user chooses a library folder. It holds the database, artwork cache, managed (copied) media and backups, so it is easy to back up or move.
  - Digitify warns if the folder is inside OneDrive, Dropbox or another sync folder.

### D-011 · Platform target
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:** Windows 11 x64 first. Windows 10 22H2 is best effort, since it is past end of support. Linux x64 was added in D-031.

### D-012 · Language
- **Date:** 2026-10-30 · **Approved by:** project owner
- **Decision:** English UI, built translation-ready. Spanish can be added as a second language later.

### D-013 · PDF rendering
- **Date:** 2026-10-30 · **Approved by:** project owner (part of the approved stack)
- **Decision:** PDFium runs in the Rust core and renders pages for one shared page engine that also handles image sets and comic archives. PDF.js was considered and not chosen.

### D-014 · Reflowable ebooks
- **Date:** 2026-10-30 · **Approved by:** project owner (part of the approved stack)
- **Decision:** foliate-js (MIT, vendored at a pinned commit) handles EPUB, MOBI, AZW3 and FB2.
- **Built (2026-10-31):**
  - Vendored from commit `78914aef4466eb960965702401634c2cb348e9b1` into `src/vendor/foliate-js/`, with its `pdf.js` replaced by a stand-in so PDF.js (about 10 MB) isn't bundled. PDFs stay with PDFium (D-013).
  - Book scripts never run: chapters load in frames that inherit Digitify's Content Security Policy, which allows no inline or `blob:` scripts.
  - Copy-protected books (an `encryption.xml` that encrypts more than fonts, or a MOBI/AZW header that declares encryption) are refused with an explanation. Nothing is decrypted (D-007).

### D-240 · Configuration's tabs reordered; round arrows beside Open
- **Date:** 2026-12-07 · **Approved by:** project owner (asked for the launchers' and emulators' dropdown buttons to be as small as Open and to come before it, Open always against the box's right edge, and for Configuration's tabs in the order Launchers, Emulators, Consoles, Folders & covers, Emulators counting only those found, as Launchers and Consoles)
- **Decision:** Configuration's tabs are Launchers, Emulators, Consoles, Folders & covers (Launchers still first and open); each says how many were found, Emulators too (no longer "3 of 27"), as Launchers and Consoles do. On a row with something opening under it (Steam's options; a found emulator's program and folders), the button that opens it is a 32 px round arrow down, as small as Open, turning as it opens; Open comes after it, so it is always the last thing in the row, 12 px from the box's right edge. As the emulator's arrow no longer says how many folders it has, its line does, after its consoles ("PSP · 0 folders", "Many consoles · its playlists"). Each arrow's name ("Steam's options", "PPSSPP's program and folders") shows on hover and to screen readers.

### D-239 · Scroll to top
- **Date:** 2026-12-07 · **Approved by:** project owner (asked for a button in Home, Library and Arcade that appears, with an animation, once you scroll down, and takes you back to the top, as Steam does)
- **Decision:** Once Home, a Library view or Arcade's games are scrolled more than 480 px down, a round button with an up arrow (Scroll to top) rises and fades in at the bottom right of the page, over what scrolls; pressed, it scrolls smoothly back to the top (at once with Lighter effects or reduced motion), and sinks away as the page reaches it. It doesn't show anywhere else (Settings, an item's page), nor once its page is left.

### D-238 · Open a launcher or emulator from Configuration
- **Date:** 2026-12-07 · **Approved by:** project owner (asked for any launcher or emulator Digitify has found to open from Arcade › Configuration › Launchers and Emulators, with a button or a click, whichever is cleaner)
- **Decision:** Each launcher and emulator Digitify has found has an **Open** button on its row in Configuration › Launchers and Emulators: a small round button with an arrow out of a box and no words (its name, "Open Steam", shows on hover and to screen readers), so the row's own text keeps its room. One not found has none, so nothing to press that can't work. It starts the program by itself, with no game: a launcher through its own link where it has one (Steam's main window, Epic's, Xbox's app, Ubisoft Connect's, Heroic's, Lutris') or its program (GOG Galaxy, EA app, Battle.net, Amazon Games, Rockstar Games Launcher, Riot Client, itch), Minecraft through its own launcher; an emulator from its own folder, or as a Flatpak through `flatpak run`. A button rather than the whole row, since the row already opens Steam's options and an emulator's folders. While it starts, its icon turns; a launcher or emulator gone since it was found says so. Nothing is read from or changed in the program.

### D-237 · Every Arcade category in Settings, greyed until it has games
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for every category to show in Settings › Arcade › Categories, those not in use greyed out, and still movable and switchable like the rest, so all of them are known and can be arranged)
- **Decision:** Settings › Arcade › Categories lists every store and console this system can have (Epic and the other Windows-only launchers stay off Linux's list, Heroic and Lutris off Windows'), whether it has games or not. One without games is greyed (dashed outline, name and logo faded, "Not found on this computer yet" for a launcher, "No games yet" for a console); a maker's group says how many of its consoles have games. Each moves, by dragging or the arrows, and switches on and off as before; Arcade itself still shows a view once it has a game (or every one with "Every console and launcher" on, D-101).

### D-236 · Minecraft's games under Xbox, everywhere
- **Date:** 2026-12-06 · **Approved by:** project owner (asked to merge Minecraft into Xbox, without a Minecraft tag, and for a note in Configuration › Launchers)
- **Decision:** Minecraft's games (Java Edition, Bedrock, and Prism Launcher or MultiMC instances) show as Xbox's: in the Xbox view, under its heading in the list, with Xbox's badge and name, on Windows and Linux alike (on Linux, Xbox's view holds just them). There's no Minecraft view any more; a view or dynamic collection saved as Minecraft's becomes Xbox's. They still start as before, through Minecraft's own launcher, and a game's details say so. Configuration › Launchers notes that Minecraft's games are found too and show under Xbox. Replaces the Linux part of D-154.

### D-235 · The controller test holds still, in Settings and Big Picture
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for Settings › Controller's test to stop moving the buttons and everything else, and to look tidy and professional; then the same in Big Picture)
- **Decision:** each controller's test is a card with its name at the top and fixed columns below: the two sticks (a crosshair, the dot, and their position with its sign always shown: X +0.12 · Y −0.40), then the triggers (a bar and a percentage each) over the buttons in an even grid. Nothing changes size or place as values change; in a narrow window the triggers and buttons go under the sticks. In Big Picture it's the same at a TV's size. With several controllers, Listen to stays as wide as a short name (the controller's name without its long id), so its explanation isn't squeezed.

### D-234 · A game's Cover and Icon menus, reordered and renamed
- **Date:** 2026-12-06 · **Approved by:** project owner (gave the order and names)
- **Decision:** a game's Cover menu (in its details and its ⋯) reads **Choose an image…**, **Browse covers…**, **Use default cover** (**Use its launcher's cover** for a PC game) and **Adjust cover**, in that order; its Icon menu **Choose an icon…** and **Use default icon**. Arcade's selection bar's Covers says **Browse covers…** and **Use default covers** to match.

### D-233 · A new picture of another shape keeps the grid in line
- **Date:** 2026-12-06 · **Approved by:** project owner (reported that adding a file of a different size threw the grid out of line until the screen changed)
- **Decision:** when the Library changes (an import, a download, a deletion), each picture's own proportions are read again with everything else, and until they are read for the items as they are now, the grid lays itself out with none rather than with the old ones. Before, a picture added first under Recently added gave every picture after it the one before's shape, cards overlapped the next row, and only leaving the screen put it right.

### D-232 · No panel in the corner for what's coming in; this release is 0.14.0
- **Date:** 2026-12-06 · **Approved by:** project owner (asked to remove the panel at the bottom corner that said something was downloading or importing, as the bar at the bottom already says it; and to call this release 0.14.0, as it grew bigger than a 0.13.x)
- **Decision:** neither links coming in nor files being imported open a panel in the corner any more: the bar's Downloads & Imports shows what's coming in and how far along, and its page has each one, Cancel, and the history with what failed and Retry (D-217, D-218). The Library still updates as each link lands. The release that was to be 0.13.1 is 0.14.0.

### D-231 · The bar's Downloads & Imports, Recent, Settings' Back, round close buttons
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for each)
- **Decision:** the bar's button reads **Downloads & Imports**. Recent opens with nothing in it lit: focus goes to the list itself, not its first game, and a game lights up under the pointer or with Tab. Settings' Back stays where it is as the page scrolls, over what passes under it. A round button (a dialog's close, Add to…'s with its long description) stays a circle: nothing beside it can squeeze it into an oval.

### D-230 · Copies from Videos move to Movies & Series' folder
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for videos made movies or series from Videos to move from Videos' folder, or its Downloads, to Movies & Series', so the library folder is in order in the file explorer)
- **Decision:** when videos go from Videos to Movies & Series (From Videos, a series' Add episodes, or files added as a series), their copies in the library folder under Videos' folder (its Downloads too) move to Movies & Series' folder: a movie's beside the other movies, a series' episodes in a folder named after it, each with its subtitles and with a number added if the name is taken. A download's folder left empty goes; Videos' own folder and its Downloads stay. Files Digitify only points to stay where they are, as always (D-009); a copy that can't be moved now (in use) stays and still plays from there. With Copies named after their titles on (D-195), they take their titles there.

### D-229 · Movies & Series asks: movies, or a series' episodes
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for Add files and Add a folder in Movies & Series to ask whether the files are a movie or a series, as From Videos does; a series could only come from Videos before)
- **Decision:** adding files or a folder to Movies & Series (or dropping them on it, D-228) asks, under where the files live: **Each one a movie**, or **A series' episodes**, of a new series (by name) or one already there, as From Videos. Files all named as episodes (`Show S01E02`) start as that series' episodes (the one already there, or a new one by that name): each goes to its season, with its number and title from its name (or Episode 2). Otherwise they go to the season picked, numbered on from its last, in the files' order. Each one a movie makes even a file named as an episode a movie.

### D-228 · Dropping files only on a Library category, and only what it holds
- **Date:** 2026-12-06 · **Approved by:** project owner (asked to remove dropping files anywhere on the window, which took any kind of file into any category, and to redo it: only in the Library, by category, refusing with a message what the category doesn't hold, and working as Add files and Add a folder)
- **Decision:** files and folders dropped on a category open in the Library go into it, through the same review as Add files and Add a folder (keep or copy; Movies & Series' question, D-229). While they're dragged over the window a panel says where they'd go (Drop to add to Pictures) or why they can't: anywhere but a Library category (Home, Arcade, Everything, Favorites…) says to open a category; a file the category doesn't hold (a PDF in Pictures) is named, and the drop takes nothing, saying so for a moment. A folder goes in when it has something the category holds; the rest of it is left out, as Add a folder does. Books' Add files takes comics too, as Books holds them (D-183).

### D-227 · Library's header holds still between views
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for clean changes between a category's Media, Collections and Favorites, its kinds and the other views: the category's title jumped, Surprise me flickered, above all between Collections and Favorites; and Refresh's message showed behind Sort)
- **Decision:** the line under the title (its count) keeps its height while the new view's count comes, so the title doesn't drop for a moment. Surprise me, Select and Refresh keep their places in every view: one with nothing to do there (Surprise me in Collections, or in a view with nothing in it; all three in Playlists and Artists) fades out where it is, and fades back in, instead of vanishing and coming back; while a view's count is on its way, Surprise me stays as it was rather than going by the view before's count. Library's header is drawn over the row under it, so Refresh's message shows over Sort.

### D-226 · Arcade's list up to the window's top
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for it: with Breeze, Cinematic and Frutiger Aero, whose title bar floats as a rounded capsule, Arcade's list of games looked cut off under it)
- **Decision:** the list's background (and its edge's line) carries on up behind the title bar, as wide as the list, following it as it's made wider or narrower, and fades out toward the window's top, so nothing of it shows above the bar; the title bar stays in front, with Digitify's background on or off (the owner found it in front of the bar with a background, and asked for the fade). It comes in with the list, as one background: the same slide, at the same moment (the owner found it popping in after the list). With Minimal, whose title bar is flat, the list starts under it as before.

### D-225 · Library's Refresh where Arcade's Configuration is
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for Library's Refresh in the size, look and height of Arcade's, in the place of Arcade's Configuration, with Surprise me and Select under or beside it and smaller; and for Select to stay in a view with nothing in it)
- **Decision:** at the right of Library's own header (its name and description), where Arcade has Refresh, Collections and Configuration: Surprise me and Select, small, then Refresh, as big as Arcade's, at the end. They left the row of the categories, where Find in this view, Size and Sort stay; the category's title line keeps Add (and Play all) as before. Select is there in every view that has it, even one with nothing in it.

### D-224 · Downloads and imports on one screen
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for the page laid out so all of it shows without scrolling the page; each part may scroll on its own)
- **Decision:** the page keeps to the window: its title line with Back beside the title, then Download speed and Storage side by side, and under them Coming in at the left and, at the right, Watched folders above History. The disks, what's coming in, the watched folders and the history each scroll inside their own panel; the graph takes the room its panel has. A window too small for it all (narrower than 980 pixels or lower than 620) lays the parts one under another, and the page scrolls as before.

### D-223 · The bar at the bottom, flat and thin
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for the bottom bar neither rounded nor with room at its sides and below, not moving the window, thin, compact and comfortable)
- **Decision:** the bar at the bottom (D-217) is a flat strip 27 pixels tall from one side of the window to the other, at its very bottom, with a line above it; Recent, Downloads and the version are smaller. Dragging it no longer moves the window: the title bar does.

### D-222 · The image viewer takes the whole window
- **Date:** 2026-12-06 · **Approved by:** project owner (reported the image viewer's controls hidden behind the new bar at the bottom, in the app and from Big Picture, and then the app's title bar over the viewer's own: neither bar belongs in it)
- **Decision:** the image viewer takes the whole window, as the readers and the video player do: neither the app's title bar nor the bar at the bottom (D-217) shows over it; its own bar at the top (Back, the photo's name, the window's buttons) and its controls at the bottom are whole. The viewer opened from Big Picture is the same.

### D-221 · Copy
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for a Copy in the right-click menu of pictures, GIFs, videos and songs kept on the computer, and on an item's page, to paste the file in a Discord chat or anywhere a file can be pasted)
- **Decision:** a picture's, video's or song's ⋯ (and its right-click) has **Copy**, after View or Play, and its page has a Copy button beside Edit details. It puts the item's file on the clipboard as File Explorer copies one (a file list, marked as a copy, not a move), so pasting it in a chat, a mail or a folder sends or copies the file itself. On Linux it's put as the file managers do (the file's address for apps and for GNOME's and KDE's file managers, and a picture's own bytes for apps that paste only pictures). A note at the bottom says it's copied. Only what's on the computer: online media not downloaded, and items whose file is missing, have no Copy; an item of several copies gives its first.

### D-220 · "Its launcher's cover" whatever the covers' size
- **Date:** 2026-12-06 · **Approved by:** project owner (reported Fortnite and Rocket League taking LaunchBox's cover from "Its launcher's cover" with Steam-size covers on)
- **Decision:** "Its launcher's cover" gives a PC game the cover its launcher shows, whatever its shape, with Steam-size covers (D-198) on or off. Steam-size covers still prefer Steam's shape for the covers found by themselves (new games, Find missing covers) and for consoles' games.

### D-219 · A line before Select in a game's ⋯
- **Date:** 2026-12-06 · **Approved by:** project owner (asked for it: a line between Details and Select in a game's right-click menu, as the Library's has)
- **Decision:** in a game's ⋯ and right-click menu, Select (D-210) is past a line of its own, under Details, as in the Library's.

### D-218 · Downloads and imports as a page
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for Downloads and imports as a page of its own, as Epic Games' Downloads: Back, Add as Home's, the download speed and the computer's storage, dynamic; chose all four extras offered: Digitify's space on each disk, a warning when space runs low, the watched folders, and pause with a speed limit)
- **Decision:** Downloads and imports is a page, no longer a window, opened from the bar at the bottom (D-217). At its top: Back; Pause downloads or Resume downloads; Speed limit (none, or 512 KB/s to 50 MB/s, kept as a preference); Add, with Home's ways in. **Download speed:** now, the fastest second and what came in since Digitify started, drawn over the last 90 seconds and read every second while the page (or the bar, while links come in) needs it; the core counts the bytes, from yt-dlp's progress and from direct downloads as they read. **Storage:** each disk of the computer (the system's own mounts left out on Linux), how full it is, its kind, the one holding the library (where imports copied in and downloads go), and Digitify's part of each: media copied into the library, files left where they are, covers and thumbnails, the catalog, backups. Under 10 GB free on the library's disk (or under 5% and under 50 GB) the page warns and the bar's Downloads shows a dot. **Coming in:** file imports and links, each link with its service's picture, its progress, and cancel (one, or all). **Watched folders:** each, its category, connected or not, Look now, and Manage (Settings › Library). **History** as before (D-137), with Retry and Clear history. Paused, no download starts and those running stop and wait; resumed, they go on from where they were: yt-dlp's part is kept, and a direct link is asked from where it stopped (from the start again when the site doesn't allow it). The limit holds direct downloads as they read and gives each yt-dlp download its share as it starts. What downloads left when Digitify ended in the middle of them is cleared on the next start. The link queue's corner panel stays away while the page is open.

### D-217 · The bar at the bottom
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for a thin bar at the bottom of the app as Epic Games' and Steam's new launchers have: the version in a corner opening What's new, Downloads and imports moved to its middle, and Recent in the other corner; chose "games, as Epic (Recommended)" for Recent)
- **Decision:** a thin capsule at the bottom of the window, as the title bar's, on every screen but those that take the whole window (readers, players, Big Picture) and before a library is open. At its left, **Recent**: the games played lately (up to eight, not missing), each with its cover, the time played and when; a click opens it in Arcade, Play starts it (while a game plays, it's marked Playing and the others' Play waits). In its middle, **Downloads**, moved from the title bar: what's coming in, how far along it is, the speed, Paused, and a dot when the library's disk is running out of room; it opens Downloads and imports (D-218). At its right, **Digitify's version**, which opens What's new. What sits in the window's bottom corners (the video in the corner, the import panels, notices, "Working…") sits above the bar.

### D-216 · Refresh in the Library
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for a Refresh in the Library for files changed where they are, as pictures' thumbnails; chose "a full look (Recommended)")
- **Decision:** the Library's Refresh, beside Select (in a category, or in Everything for all), looks at the library as it is on disk now. The watched folders are looked at again, what they left out tried again; files gone are marked missing and those back marked found; a file changed where it is (its size or date) is read again: a photo takes its new picture, size and EXIF; a song its tags, cover and length; a book, comic, PDF or video its cover, details and length. What was changed by hand stays: a title, year or artist edited, a cover chosen. A new value is taken only where the item still has what its file gave last time: each item keeps what its file gave, from its import on (items imported before take only their picture, empty details and lengths). Items of several files (a series, a book in parts) are only marked found or missing. A note says what happened: new files coming in, items updated, files back, files missing. A photo's thumbnail now follows its file's size and date, so an edited photo never shows its old one.

### D-215 · Arcade's Refresh brings Steam's hours
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for Refresh to bring Steam's hours up to date too when they aren't; chose "only when it's on (Recommended)")
- **Decision:** with Keep Steam's hours up to date on (Arcade › Configuration), Arcade's Refresh (D-209) also brings Steam's play time to the games where Steam counts more than Digitify, as that switch does by itself, and its note says for how many games. With it off, Refresh leaves the hours alone.

### D-214 · Animated covers
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for covers that move, as SteamGridDB's animated ones that Steam shows; chose "always, as Steam": everywhere, still with Lighter effects, and SteamGridDB's animated ones among the covers found, marked)
- **Decision:** a cover that moves (an APNG, an animated WebP or a GIF of two frames or more, up to 32 MB) is kept as it came, beside its first frame as before, and its key ends in `anim`. The media protocol serves it moving at any size (one file, so a grid's small copy and a page's big one are the same) and its first frame when asked `still`, which every cover asks while Lighter effects is on, following the switch as it changes. So it moves everywhere a cover shows: Arcade, the Library, Home, Big Picture, the profile. Arcade's Find covers asks SteamGridDB for up to three animated box arts besides the still ones, keeps up to four after the still ones and marks them *Animated*; covers found by themselves (Find missing covers, a new game) stay still. Choosing a picture of your own takes GIFs too. A cover stored before this one moves once it's chosen again.

### D-213 · Share as image as the profile shows covers
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for it: the profile's Share as image respecting the covers' framing, consistently)
- **Decision:** the share card draws each Most played cover as the profile page does: framed as adjusted (D-184); the launcher's own art, or one of the box's shape, covering the box; any other shape whole over a blur of itself (D-198, D-206). Most listened's covers follow their framing too. A cover whose full-size copy is missing uses its small one, as the page does.

### D-212 · Adjust background
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for a way to set the size and place of Digitify's background; chose an editor like the covers')
- **Decision:** an *Adjust background* window, as Adjust cover's (D-184): the photo in a frame of the window's shape with the background's fade over it, dragged to choose its middle and zoomed with the slider or the wheel, with **Fill** (covering the window, as before) or **Fit** (the whole photo, the page's colour around it); Reset brings it back as it comes. It opens from Customize Home, beside Remove Digitify's background, and from the image viewer, next to *Use as Digitify's background* when that photo is the background. The background is now a picture placed so, and a photo whose file is gone shows nothing.

### D-211 · Collections' tags in List view
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for it: the Collection, Playlist and Artist tags cut off on List view's small covers)
- **Decision:** in a list's row the cover is too small for the tag's word, and the row's last column already says it: the tag shows just its icon, in a small round chip at the cover's corner. An empty collection shows only its symbol, smaller, in the middle.

### D-210 · Select from a right-click
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for it: right-click on an item in Library or a game in Arcade offering Select, which ticks it and starts selecting)
- **Decision:** every ⋯ menu of the Library (items, collections, playlists, artists) and of Arcade's games ends with **Select**, so a right-click (which opens the ⋯, D-197) offers it too: it starts selecting, if it wasn't, with that one ticked, keeping any already ticked. While selecting, a click ticks, as before.

### D-209 · Refresh in Arcade
- **Date:** 2026-12-05 · **Approved by:** project owner (asked for it: a button next to Collections and Configuration that looks again for games, and for covers or icons a launcher changed)
- **Decision:** Arcade's **Refresh**, before Collections and Configuration, looks again for games (as a scan does, with the covers it downloads when Download covers is on), refreshes their icons, and takes the launchers' covers as Steam and Epic Games show them now (D-198, for the games showing theirs). Its note says what it found, and how many launcher covers changed.

### D-208 · Each menu's music can be off
- **Date:** 2026-12-04 · **Approved by:** project owner (asked for it: in Settings › Sound, an option to turn off the main menu's, Settings' and Big Picture's music, each on its own)
- **Decision:** the three choices of Settings › Sound (Main menu music, Settings music, Big Picture music) each gain **Off**, after My music (D-174). A menu set to Off is silent, and so is Settings or Big Picture set to the main menu's music while the main menu's is off; the other menus keep theirs, crossfading as before. The music capsule then says "Off on this menu". Menu music (the switch above, and next to Customize Home) still turns all of it off or on.

### D-207 · The ⋯ in every Library view
- **Date:** 2026-12-04 · **Approved by:** project owner (asked for it: the ⋯ Grid has, in Shelf, List, Detailed and Carousel too)
- **Decision:** every Library view has the ⋯ Grid has (D-185), for items, collections and playlists alike, the same menu, shown when pointed at or focused and hidden while selecting. On a cover (Shelf's covers, Detailed's cover, the carousel's front cover) it sits at the top right as in Grid; on a shelf of spines, at the top of the spine; in List, in a new narrow column at the end of the row. The carousel's side covers have none: they come to the front first. A right-click opens it in every view, as on Grid's covers (D-197).

### D-206 · Epic's covers fill Steam's shape
- **Date:** 2026-12-04 · **Approved by:** project owner (asked for it: with Steam-size covers on, Epic's covers filling the frame instead of fitting it)
- **Decision:** with Steam-size covers on, a game from Epic Games (or Heroic) showing a cover of another shape fills its box, as it already did with the setting off (D-184), instead of showing whole over a blur of itself. Epic's art is drawn with room around what matters, so filling crops only its edges and the frame has no bands. Every other cover of another shape still shows whole, its edges blurred (D-198); one you framed keeps its framing.

### D-205 · Sort as a menu, Consoles' names sliding, a maker's consoles together, and the manual as a book
- **Date:** 2026-12-04 · **Approved by:** project owner (the fixes after D-204; for the manual, "Libro vertical A5" and "Dibujos esquemáticos", each chosen from three)
- **Decision:** the list's Sort is a menu, as wide as its field: a "Sort" label, then the orders, the one chosen ticked, each with room around its text (it was the system's own list, its text against its edge). The strip's Sort opens the list, then its menu once the list is in. In Configuration › Consoles a console's name, its emulator or "Needs …" too long for its card slides along while the card is pointed at (as the boxes' names do). Every maker menu in Arcade's views starts with **All** its consoles ("All Sega consoles", "All more consoles"), with their number, above a line: chosen, the view shows every one of them together under one heading ("All Sega games"), the button says "Sega · All", and it's kept like any view. It's offered while more than one of the maker's consoles has games.
- **The manual as a book:** A5 pages (148 × 210 mm, portrait), not wide slides of cards: a cover, a page about the manual, the contents (each entry a link, its page filled in by the build), a welcome and how to read it, then eleven chapters, each opening with a band of its colour, its number, what it covers and what's in it, then prose, numbered steps, tips and notes, and running heads and page numbers. Every screen is drawn (Digitify's dark look, simplified, made-up covers and numbers: no screenshots, nothing of anyone's library), with numbered markers and a list saying what each is; figures are numbered by chapter. 56 pages. Each page is a fixed sheet: the build checks every page and stops, naming it, if one holds too much to fit. The PDF has an outline of its headings. The cover picture for Books is unchanged.
- **Also:** the views' strip measures itself from the next frame when something resizes it (measuring in the middle of the browser's layout warned of a resize loop).

### D-204 · Playing up top, the list's top laid out, and the SG-1000, the Pico, the Copera and MAME
- **Date:** 2026-12-04 · **Approved by:** project owner (the list after 0.13.0's fixes; "Añadir MAME", chosen over leaving the Copera out)
- **Decision:** "Playing …" (and "Starting …") stays up with Arcade's title and views; the games scroll under it. The list's top is three rows of one width, every field and button 36 px tall: Find games beside Hide the list, then Sort (its symbol, the order chosen, a menu arrow), then Surprise me and Select in two equal halves, a line under them.
- **New consoles:** the **SG-1000 / SC-3000** (`.sg` and `.sc` cartridges; Kega Fusion, ares, Mesen or MAME), the **Sega Pico** (`.md` or `.bin` with the Pico's header, "SEGA … PICO" or Samsung's, or any Mega Drive cartridge in a folder named Pico; MAME) and Yamaha's **Copera** (`.md` or `.bin` in a folder whose name has "Copera" in it: its cartridges have no header of their own; MAME). In the views' Sega menu (SG-1000 and Pico) and with the other consoles (Copera). RetroArch's "Sega - SG-1000" and "Sega - PICO" playlists show in their views. Covers from libretro-thumbnails (SG-1000, Pico) and LaunchBox.
- **MAME:** a new emulator, under Many consoles: found as `mame` (or `mame64`) like the others, the Flatpak `org.mamedev.MAME` on Linux. Its folders are its mame.ini's `rompath` (beside its program; `~/.mame` on Linux), with the folders in them named pico, copera, sg1000 or sc3000 searched with their subfolders. A game starts as `mame <machine> -cart <file>`: `pico`, `copera`, `sg1000`, or `sc3000` for an `.sc`. MAME's Copera is preliminary (its own FM sound isn't emulated, as MAME says); MAME's own arcade games aren't looked for.

### D-203 · Arcade's list as the boxes, its tools in it, and 0.13.0
- **Date:** 2026-12-04 · **Approved by:** project owner (the list of fixes after Chromecast; the hidden list as a narrow strip, chosen from three)
- **Decision:** the version is 0.13.0 (the manual's 10th edition). Arcade's list shows the games in the boxes' order and under the boxes' headings: one heading (All games, the view's or the collection's name) unless the sort is Console. Find games, Sort, Surprise me and Select are in the list; the toolbar keeps only Size. Hidden, the list leaves a strip with Show the list where Hide the list was, then Find games and Sort (each opens the list there), Surprise me and Select. A right-click on a game in the list opens its ⋯; a click or right-click no longer leaves its Play and ⋯ showing. The boxes' and the list's Play look like the details' Play (the accent's primary button). The details have an Icon menu (Choose an icon…, Default icon). The Size slider's marks sit under the thumb's centre at every stop; the one under it is hidden.

### D-202 · Casting films, series and videos to a Chromecast
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 4 of the same list: "Chromecast for videos, movies and series"; "Yes, do Chromecast")
- **Decision:** the video player's Cast button (beside Full screen; not for discs) looks for the Chromecasts on the network (mDNS, `_googlecast._tcp`, about three seconds; speakers and speaker groups are listed but can't be picked) and plays the film, episode or video on the one picked, from where it is, with Google's Default Media Receiver. The player then closes and `/cast` takes its place: the cover, the title, "Playing on …", the position (seek), play and pause, back 10 s and forward 30 s, the TV's volume and mute, Next episode (and, at the end, the next one in 8 s, as in the player), Watch here (back to the player on this computer, from where it got to) and Stop casting (the Chromecast's player closes). It keeps playing while you browse: the title bar's Casting button, with a green light, comes back to it. Where it is is kept every 5 s and at the end, as the player keeps it (videos keep none, D-027).
- **How the video gets there:** the Chromecast fetches it from Digitify, which serves it on this computer's address toward it (on every network card, on a port the system picks; Windows asks once whether Digitify may use the network: Private networks is enough). It answers only that Chromecast, only at an address with a random part made for that video, and only that video; when the casting stops, nothing is served. A file the Chromecast plays as it is (H.264 up to 1080p in 8-bit 4:2:0 with AAC or MP3, in MP4, M4V or MOV; VP8 or VP9 with Opus or Vorbis in WebM) is sent as it is, in parts as it asks (seeking is the Chromecast's own). Anything else is converted by FFmpeg as it plays, into fragmented MP4: the picture copied when it's already H.264 the Chromecast plays (from Matroska, with AC-3 sound…), else encoded in H.264 at up to 1080 lines by the first encoder that works on this computer (on Windows the graphics card's: NVIDIA, AMD, Intel, then Media Foundation, then OpenH264; on Linux x264, then OpenH264), the sound in stereo AAC. Seeking a converted video converts it again from there (a moment of loading). One conversion at a time.
- **The connection:** the Cast protocol over TLS to the Chromecast's port 8009 (its certificate is Google's device certificate for an address, so no name is checked); a heartbeat every 5 s, and the video's state asked every second. Lost for 20 s, or the receiver closed on the TV (or another app took the screen), the casting ends and the screen says so. Digitify closing stops the casting (the video is served from here).
- **Not cast:** subtitles (they stay on this computer; the cast screen says so), the audio track chosen in the player (the first is sent), discs, online media (it plays in its service's player), Big Picture's controller on the cast screen. HDR video converted for the Chromecast loses its HDR.

### D-201 · A link's whole playlist, 25 at a time
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 4 of the same list: "the whole playlist, 25 selectable at once, without changing sections")
- **Decision:** adding from a link shows a playlist's (or channel's) every entry in one list, numbered, instead of D-146's sections of 25. Up to 25 are picked at a time: the first 25 not in the library yet are ticked as it opens, a 26th can't be ticked until one is unticked, *Select the next 25* ticks the first 25 not in the library yet (*Select all* for a list of 25 or fewer), and "n of 25 selected" says how many. The next ones come in with the same link later, as before, those already in the library shown as such. Lists still stop at 500 entries (D-146).

### D-200 · BlastEm
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 4 of the same list: "detect the games of BlastEm")
- **Decision:** Arcade finds BlastEm (Windows: installed or a portable copy in a folder named after it, or pointed at by hand; Linux: `blastem` on the PATH) and plays the consoles Arcade has that it plays: the Mega Drive / Genesis (its 32X games are in the Mega Drive's view, as before), the Sega CD, the Master System and the Game Gear, after Kega Fusion in their emulators' order. Its game folders: the ROM browser's starting folder (`blastem.cfg`, `ui` `initial_path`, its own `$HOME` and `$EXEDIR` left out) and the last folder it opened a game from (`sticky_path`), in `%LOCALAPPDATA%\blastem` or `~/.config/blastem` and `~/.local/share/blastem`, or beside a portable copy. A game starts with its file alone: BlastEm tells the console by the file.
- **Not yet:** the SG-1000 and SC-3000, the Sega Pico and the Yamaha Copera, which BlastEm also plays, aren't Arcade consoles; their games aren't found until they are (a decision of their own).

### D-199 · Arcade's list of games at its left, game icons, and a game's details in the middle
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 3 of the same list; chose "By platform" for the list's groups, after Steam's library, and a game's details in the middle, wider, after Epic Games' library)
- **The list:** Arcade has a list of its games at its left, beside its title, views and games, as Steam's library has. It holds the games shown (the view or collection, the search and the sort) under their consoles and launchers, in the views' order (Settings › Arcade), each group in the sort's order; a group folds by its heading (kept), and a search opens every group. Find games and Sort are at its top while it shows, and back among the tools when it's hidden (the list's own button hides it; the one at the start of the views shows it again). Its edge makes it wider or narrower (200 to 460 pixels, Left and Right on the edge too; a double-click gives its usual 270), kept.
- **Its rows:** a game's icon, its name and a green dot while it plays. A click opens its details, or picks it while selecting (the boxes and the bar follow); Play and its ⋯ come as the pointer or the keys reach it. Up and Down go from row to row. The game whose details are open is marked, and brought into sight in the list (only the list scrolls).
- **Icons:** a launcher's game shows its launcher's icon (Steam's from its library cache, GOG's from the game's folder, Xbox and Minecraft from the package), a game added by its program and a launcher's game without one show their program's icon (on Windows read from the .exe, the biggest program in its folder for a launcher's game, kept in Digitify's cache and read again when the program changes; on Linux the icon its .desktop file names), and an emulated game shows its console's symbol in that console's colour (GameCube's purple, the Game Boy's green, the Dreamcast's orange…), or its short name where it has no symbol. A game's ⋯ › Icon chooses a picture of one's own (on Windows a program's or an .ico's icon too), kept at 64 pixels in the library (schema 38), or goes back to the default icon.
- **A game's details** (D-034's panel at the right until now): a window in the middle of Arcade, wider (up to 980 pixels), as a game's page in Epic Games' library: its cover, name, console and Play, Favorite and Completed over its own cover blurred; under them Played, Last played, Completed, Plays in and its file in columns, then the review and keywords across; Cover, Collections, Show folder or file and Remove from Digitify along its foot. It scrolls inside itself when the window is short, puts the cover over the name when it's narrow, and closes with Escape (one of its menus first), its ×, or a click outside it.

### D-198 · Steam-size covers, launchers' covers kept up to date, a Size per category, Digitify's background
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 2 of the same list; chose "Whole, with blurred edges" for covers of another shape, and asked for the Size slider's levels to be retuned as they see fit)
- **Steam-size covers** (Configuration › Folders & covers › Covers, off unless turned on): every game's box takes the shape of Steam's covers, 600 × 900 (2 : 3), in Arcade, on Home, in Big Picture and on the profile. A cover of another shape shows whole, its edges filled with a blurred copy of itself (as D-184 did for a cover unlike its console's box); one the user framed keeps its framing. While it's on, the searches look for that shape first (within 4 %): Find covers lists those first, and Find missing covers, a new game's cover and Default cover take the first of that shape among every source they try (SteamGridDB asked for 600 × 900 first), a picture on this computer of another shape waiting for one; with none of that shape anywhere, the first found, as before.
- **Keep launchers' covers up to date** (the same place, off unless turned on): Steam and Epic Games games showing their launcher's cover take the one it shows now, when Digitify opens, when the switch is turned on, and after a store's games change. Steam's from its own library cache on this computer; Epic's from the address its launcher names, downloaded (with downloads on) only when that address changed. A cover the user chose, a picture of theirs, or one found elsewhere (SteamGridDB, another store) is left alone; a framing stays.
- **The Size slider:** seven sizes instead of six, each about 15 % bigger than the one before (110, 125, 142, 160, 185, 215, 250 pixels of card width), the usual 160 in the middle; a dot on the track for each, lit up to the one chosen. A size saved before moves to the nearest. The same seven in Library and Arcade.
- **A size per category:** each of Library's categories (and Everything, Favorites, Music's lists) keeps the size set with its own Size slider; one never set has the shared size. *Settings › Library › Same size in every category* (off) gives every category one size, set there or with any Size slider, as before. Search shows Everything's size.
- **Digitify's background** (Home's background until now, D-033): the photo picked in the image viewer shows behind the whole app, the top bar included (behind its capsule, not cut under it), in Home, Library, Arcade, Discs, Search, Settings and every other page; not in Big Picture, the readers or the players, which take the whole window. Faded into the page color as Home's was, over the look's own background (Aero's bubbles hidden under it). Named *Digitify's background* in the viewer's button and message and in Customize Home's *Remove Digitify's background*.

### D-197 · Configuration, the playing game on the Arcade button, right-click for ⋯, the profile's covers
- **Date:** 2026-12-04 · **Approved by:** project owner (phase 1 of a list of sixteen requests: renaming Emulators & folders, keeping its menu at the top, a green light for a game that's open, a right-click that opens the ⋯, and the profile's covers framed and not cut off)
- **Configuration:** Arcade's *Emulators & folders* is called *Configuration*, its button in Arcade and its heading in Settings › Arcade, and the messages that send you there.
- **It stays at the top:** opened, it sits above the games, with Arcade's views and tools, which stay where they are (D-184); the games scroll under it. Its box takes at most about half the window, its tabs at its top; a tab that doesn't fit scrolls inside the box, under the tabs.
- **The Arcade button shows the game that's open:** while a game plays, started from Digitify or found running outside it (D-083), the top bar's Arcade button wears a green light, pulsing as Arcade's own *Playing* line does (still with motion off). Pointing at it (or focusing it) shows a card with the game's cover and title, *Playing now*; the button reads "Arcade, playing …" to screen readers. The light goes when the game closes.
- **Right-click opens the ⋯:** on anything with a ⋯ (a cover in the library or on Home, a game, a collection, a song in a list) a right-click opens that ⋯ menu where it is; elsewhere a right-click still does nothing (D-185).
- **The profile:** its covers are framed as you set them (D-161), songs' too, in the app and in Big Picture; its shelves leave room around their covers, so none is cut off, raised or selected.

### D-196 · An item's Add to collection always reads so
- **Date:** 2026-12-02 · **Approved by:** project owner (asked for the item page's button to stay *Add to collection*, as *Add to playlist*, instead of turning into the collection's name)
- **The button:** always *Add to collection* with its folder-and-plus icon, in or out of collections; it no longer reads the collection's name or *N collections*, nor shows as pressed.
- **Where it's in** still shows: ticked in the button's list (picking a ticked one takes it out, D-185) and in the path above the title.

### D-195 · Copies named after their titles
- **Date:** 2026-12-02 · **Approved by:** project owner (asked for a copy in the library folder to follow the name and details changed in Digitify; chose renaming the file only, opt-in, over writing details into files)
- **Settings › Library › Name copies after their titles:** off unless turned on. On, every copy in the library folder takes its item's title as its name at once, and again whenever the title changes (an item's details, a song's own), after an import, and when Digitify opens. *Rename now* tries again at once.
- **What's renamed:**
  - one file and its companions beside it, named as it is (`Film.mkv` and `Film.en.srt`): the files, their extensions and endings kept;
  - several files in a folder of their own under their category's (a series, a book made from pictures): the folder, the files inside keeping their names;
  - anything else (a folder shared with other items, a copy missing): left as it is.
- **Names:** the title made safe for a file name (`: ? / \ * " < > |` become `_`, Windows' reserved names avoided, 120 characters at most); a name another file already has gets ` (2)`, ` (3)`… and keeps it.
- **Safe for the files (D-009):** only the name changes, never what's inside; only copies in the library folder, never a file Digitify only points to; the rename and the catalog change together, and if any file can't be renamed (in use, as while it plays on Windows) the item's files are put back as they were and tried again when Digitify opens. This is the explicit choice D-009 allows; with the switch off nothing is renamed.
- **Not done (asked to wait):** writing details (artist, album, year…) into the files themselves.

### D-194 · The image viewer fits big photos, with Zoom to fit and Actual size; no album cover
- **Date:** 2026-12-02 · **Approved by:** project owner (reported very large, tall or wide photos not showing whole; asked for Zoom to fit and Zoom to actual size as in Windows' viewer, actual size by default; and for *Use as the cover* of a collection to go)
- **Opening a photo:** whole in the window when it's bigger than the window, at its actual size (one of its pixels per screen pixel) when it's smaller, never stretched, as Windows' viewer. The zoom reads against the actual size (a 6000-pixel-wide photo opens at 32 %).
- **Zoom to fit** (its button, or 0): the whole photo as big as the window allows, small photos enlarged too. **Actual size** (the *1:1* button, or 1): one to one, dragged around when bigger than the window. A double-click (or the controller's A) goes between the two. The lit button shows which one is on.
- **Zoom in and out:** up to 8× the actual size (or the fit, if larger); never smaller than the photo as it opens. Turning a photo a quarter reframes it.
- **The fix:** the photo was capped at the window's size and then scaled, so a big photo could be cut; it's now drawn at its actual size and scaled, its middle on the window's middle however big it is.
- **No collection cover from a photo:** the viewer's *Use as the cover of …* is gone, with its command. Collections always show their items' covers as a mosaic (D-188); a photo picked before is no longer used.

- **Date:** 2026-12-02 · **Approved by:** project owner
- **Version 0.12.2:** D-191 (a game's ⋯ with Cover and Details) and D-192 (Library's selection bar laid out as Arcade's). The manual is edition 9 (the 9th public release).

### D-192 · Library's selection bar laid out as Arcade's
- **Date:** 2026-12-02 · **Approved by:** project owner (asked for Library's selections to match Arcade's: Favorite and Not favorite in every category, *Remove from Digitify*, and no Edit)
- **The bar:** *N selected* · Select all / **Clear** · a line · **Favorite** · **Not favorite** (every category; online media is never made a favorite, D-185) · then the place's own (D-189: Music's Play, Add to queue, Add to playlist; the others' Add to collection, **Take out of collection** in one, Watched or Read; Cover; Download) · **Remove from Digitify** · a line · Done.
- **Menus as Arcade's:** Add to playlist, Watched and Read show their ▾ and open upward, over the bar; *Not watched* and *Not read* with the ✕, as *Not completed*.
- **Edit… is gone:** its favorite is the two buttons; a selection's year and series are no longer set together (each item's page still sets its own).
- **Removing:** *Remove N items from Digitify?* and its button *Remove from Digitify* (collections alone: *Delete N collections?*, their items staying in their category and other collections).

### D-191 · A game's Cover and Details in its ⋯
- **Date:** 2026-12-02 · **Approved by:** project owner (asked for the cover's options in a game's ⋯, and Details past a line, as in Library)
- **The ⋯ on a game** (Arcade and Home's game rows): favorite, completed, Add to a collection, then **Cover** (its panel's Cover choices: *Find covers…*, *Choose a picture…*, *Adjust…*, and its default or launcher's cover) and, past a line, **Details**: its panel, over the list in Arcade; from Home, Arcade opens on it.
- **One set of cover choices** (`useGameCover`, `GameCoverMenu.tsx`) for the panel's Cover menu and the ⋯, with their windows (the cover picker, the framing), so the two can't drift apart.

### D-190 · Digitify 0.12.1
- **Date:** 2026-12-01 · **Approved by:** project owner
- **Version 0.12.1:** D-189 (selections that fit their category, every option shown and greyed until usable; Everything's Media, Collections & Playlists and Favorites, Library starting there, its online media last below a line; Home Shortcuts' icons alone when narrow). The manual is edition 8 (the 8th public release).

### D-189 · Selections that fit their category; Everything's tabs
- **Date:** 2026-12-01 · **Approved by:** project owner (asked that a selection offer only what makes sense where it is, and for Everything to have Media, Collections & Playlists and Favorites, without collections or playlists in its selections)
- **The selection bar follows where it is:**
  - **Music:** Play, Add to queue, Add to playlist (songs of one's own; online ones play in their service), Edit, Cover, Remove; never Add to collection (music has playlists).
  - **Pictures:** Add to collection, Edit, Remove; no Cover (a photo is its own).
  - **Videos:** Add to collection, Edit, Cover, Download (with online media among them), Remove.
  - **Movies & Series:** also **Watched** (mark watched, or not); **Books:** also **Read** (mark read, or unread), each item marked as its own page marks it.
  - **Inside a collection:** also **Take out** (out of that collection; they stay in the others).
  - **Everything and Favorites:** Edit, Cover, Download, Remove; no collections or playlists, as every kind is mixed there.
  - **Nothing hides:** every option of the place shows from the start, greyed out until it can be used (Add to playlist until songs of one's own are picked, Download until online media is; it used to appear only then).
- **Everything puts online media last, below a line,** as Music and Videos do (D-183): the view asks the core for it (`onlineLast`; lists without a category that don't, like Home's rows, keep their order), and the line says *Online* (Music's *Online music*, Videos' *Online videos*). Not while searching, finding, or in a hand-arranged order.
- **Library starts on Everything** when it's shown (it comes first): with no section remembered, and when *Show Everything* is turned on (it becomes the section Library returns to; visiting another still makes that one remembered, D-075).
- **Home Shortcuts too narrow for their name keep only their icon**, centered (a container query on each card: under 175 px, no name, count or arrow), instead of a name cut to a few letters.
- **Everything's tabs:** Media, **Collections & Playlists** and Favorites, as a category's. Collections & Playlists shows every category's collections with Music's playlists, each card tagged with its kind and naming its category (*Pictures · 2 items*, *Music · 4 tracks · 7:29*), sorted by name, the other way, most items, or by category; each opens where it lives. Nothing is selected there (that happens in each category).

### D-188 · Digitify 0.12.0; the manual's edition counts releases
- **Date:** 2026-11-30 · **Approved by:** project owner (asked for 0.12.0, and for the manual's edition to rise once per update: this is the 7th public release, so edition 7)
- **Version 0.12.0:** D-185 to D-187 (collections as pages and in several at once, Playlists and Artists in every view, covers as mosaics, Big Picture's Playlists, Artists and Favorites, the Discord activity, the cleanup).
- **The manual's edition** (`VERSION` in `manual.rs`, on its cover) is one more with each public release, no longer with each change to its text: 7 for 0.12.0 (after v0.9.3, v0.10.0, v0.10.1, v0.10.2, v0.11.0, v0.11.1). It counted changes until then (27 in 0.11.1), so a library replaces its copy whenever the edition differs (not only when it's higher). Checked: the test library's copy, edition 37, became edition 7 on opening.

### D-187 · A cleanup of what nothing uses (phase 1)
- **Date:** 2026-11-30 · **Approved by:** project owner (asked for a code-quality review, then for its safe first phase)
- **The review:** every file is reachable from `main.tsx`, no export or `pub` item goes unused, every dependency is used, the compiler gives no warnings. What was left: CSS of features since removed, one command, misleading names, and repeated SQL.
- **Gone:** the `player_open` command (the Phase 0 video lab's, removed long ago) and its `api.playerOpen`; 370 lines of CSS no component names any more (the old Music grid's playlist and artist cards, the Organize panel's rows, the chips the tags replaced, the round Arcade Play, Home's old tile menu, and others), whole rules and dead selectors in shared lists alike.
- **Renamed:** the Organize panel's file, left with only the item's path, is `features/item/HomePath.tsx`; `MoveDialog` is `AddToCollectionDialog` (it adds to one more collection since D-185), and the Add media picker is `AddMediaDialog`.
- **One place:** the "online only" SQL test, written out in five queries, is the `online_only!()` fragment in `library.rs`.
- **Phase 2, one of each (approved after phase 1):**
  - **One picker** (`components/PickerDialog.tsx`) for a playlist's Add music and a collection's Add media: the search (after a pause in typing), the list, ticking and unticking, *Pick all*, the footer and Save; each says only where its rows come from and how to save (AddMusic.tsx 151 → 55 lines, CollectionPage.tsx 265 → 155).
  - **One ⋯ shell** (`components/QuickMenu.tsx`): the button, the menu and keeping every click off the cover's link, for items, playlists and collections.
  - **A collection's Add media, Rename and Delete** in one hook for its bar and its ⋯ (they were written out twice).
  - **One mosaic grid** (`.mosaic`, `.mosaic-cell` in `base.css`) for Library's, Arcade's and Big Picture's collections, playlists and artists; each keeps only its size, corners and spacing.
- **Checked:** 15 screens (Library, Music, Arcade, an item, Settings, Big Picture) screenshotted before and after, pixel for pixel: identical, Big Picture's Arcade differing only as much as two runs before the change did (its own motion); the core's 147 tests pass.
- **Phase 2 checked:** the same 15 screens identical again (Big Picture's two only within their own motion); Add music (9 rows, 4 ticked, *1 to add · 1 to take out*, Save, a search for nothing saying *No tracks match.*) and Add media (4 rows, 2 ticked, one added) on the shared picker; the playlist's, the collection's and an item's ⋯ opening their windows without leaving the page; a collection renamed from its ⋯; no errors.
- **Phase 3, the big files split (approved after phase 2):** code moved, not changed (checked line for line: the same lines before and after, but imports and `export`):
  - `LibraryView.tsx` (1377 → 619 lines) keeps the toolbar, header and layout changes; each view has its own file in `features/library/views/` (Grid, List, Shelf, Detailed, Carousel), with what they share in `views/shared.tsx`.
  - `BigPicture.tsx` (1210 → 475) keeps the frame, menu and the small screens; `BpTiles` (tiles and rows), `BpHome`, `BpLibrary`, `BpItem` (an item's and a game's screens) and `BpSearch` (with the on-screen keyboard) hold the rest.
  - `viewer-and-arcade.css` is `viewer.css` and `arcade.css`, at the same place in the order (the same text, cut where its two halves met).
- **Not done, on purpose:**
  - **The CSS by feature:** it's a stack of patches in the order they were decided (D-030 … D-185), many deliberately overriding earlier rules of the same weight, and its sections mix features (D-096's *calm Library header* is mostly Arcade). Grouping by feature means moving rules across those overrides, which can change what wins in states screenshots don't cover (hover, menus, the other looks). It wants its own pass, with screenshots of those states too.
  - **Finer refreshes than `libraryChanged`:** it marks 16 kinds of query stale, but React Query only fetches again the ones on screen (the rest wait until they're opened), so a change costs a few fetches, not a storm; narrowing it would risk something not updating, for little.
  - **Folding migrations 1–33** into one baseline: apart, if ever (only a library from before the first public release needs them, and new libraries run them on empty tables in moments).
- **Phase 3 checked:** the type check clean; the 15 screens identical (within their own motion); each Library view (Grid 10 cards, Shelf, List, Detailed, Carousel *1 of 10*) and Big Picture's Home (11 rows), Library, an item, Search (44 keys) and Arcade (128 games) showing, with no errors; phase 2's pickers and menus again as before.

### D-186 · What plays in Digitify, shown on Discord
- **Date:** 2026-11-29 · **Approved by:** project owner (asked whether it could be done safely; approved the design: off by default, music or music and videos, titles or not, only through the Discord app on the same computer)
- **What:** an option (Settings › General › Discord) for the person's Discord profile to show what plays in Digitify, as other apps do: *Listening to Digitify* with the song's title, *by* its artist and Discord's time bar; with **Music and videos**, also *Watching Digitify* with a movie's, episode's or video's title (and which episode). **Hide titles** shows only *Listening to* or *Watching* Digitify. Nothing shows while paused or stopped, for online media (it plays in its service's player), or while Discord is closed; turned off, paused or Digitify quit, the activity goes.
- **How (an approved exception to D-001's offline stance, kept narrow):** Discord's Rich Presence over its local channel: a named pipe (`\\.\pipe\discord-ipc-N`) on Windows, a socket on Linux (where Flatpak and Snap Discord keep theirs too). Digitify talks only to the Discord app on this computer: it goes nowhere online itself, signs in to nothing, holds no token; Discord shows the activity with the person's own account. A worker thread keeps the channel, sends only the latest state at most every two seconds (Discord allows five in twenty), and opens it again when Discord restarts. Discord's answer is read: one it refuses (with its reason) counts as not sent. The app sends a change only when what's shown changes (a new song, a pause, a seek of more than three seconds), not every second.
- **What it needs:** Digitify's application in Discord's developer portal (made by the owner, named Digitify), whose public id (not a secret, 1576801721769000990) is built in (`CLIENT_ID` in `discord.rs`), with Digitify's logo uploaded as its `digitify` Rich Presence asset. Without an id the option isn't shown. Tests point the id and the channel elsewhere (`DIGITIFY_DISCORD_CLIENT_ID`, `DIGITIFY_DISCORD_PIPE`; `DIGITIFY_DISCORD_LOG` traces the worker), never at the person's Discord.
- **Covers:** not shown (the pictures are on this computer; showing them would mean putting them online): Digitify's logo stands instead.

### D-185 · A game's Play bar and quick menu; the add-to-collection menu without Favorites and Completed; no right-click menu; nothing fixed selectable; Arcade's icon in its section's color; Home's toggles and Add; Big Picture's banner fading; the menu music quiet on the whole lock screen; the corner video dragged from anywhere, never showing the desktop; videos' next from Everything; Home Shortcuts' long names; hold for 2×; the players' volume kept; Collections' Back never clipped
- **Date:** 2026-11-28 · **Approved by:** project owner (asked for each: a rectangular Play along the bottom of the cover and a small square ⋯ at its top left instead of the round Play, the collection menu without Favorites and Completed, and no right-click unless a feature gives it one)
- **A game's cover (Arcade and Home's game rows):** on hover, a **Play** bar across the bottom of the cover (*Playing*, greyed, while the game runs) and a small square **⋯** button at its top right (first tried at the top left, moving the console's badge aside; the owner asked for the right, so the badge stays put); the round blue Play is gone. The ⋯ opens a quick menu: *Add to favorites* / *Favorite*, *Mark as completed* / *Completed* (both toggles, the menu staying open), and *Add to a collection*, a submenu with your own collections ticked where the game is, and *New collection…*. The cover, its badge and its two buttons lift together on hover, and the buttons stay shown while the menu is open, or while one of them has keyboard focus; focus left by a click or a right-click doesn't keep them (it did, first). While selecting, neither button shows (a click selects).
- **Add to a collection (a game's panel, the selection bar):** lists your own collections and *New collection…* only. Favorites and Completed have their own buttons beside it, so listing them again was redundant.
- **No right-click menu:** the webview's own menu (Back, Reload, Inspect…) no longer opens anywhere. Text fields keep theirs, for copy and paste, and any part of the app can give its own menu by carrying `data-context-menu`; none does yet.
- **Nothing fixed is selectable:** no text, picture or cover can be selected by dragging, a double click or Ctrl+A, or dragged out of the window; only fields and editable text are. (Before, only buttons' words were kept from selection, D-183.) The reader's pages keep their own rules.
- **Home's interface sounds and menu music toggles** are no longer lit while on; their icons say on or off (the speaker, the note struck through), as the light/night switch's does. **Home's Add** (the round +) is in the accent, as Library's Add.
- **Big Picture's profile banner** fades toward its bottom into the screen, as the profile's banner fades into its panel outside Big Picture, so the name and motto over it read on a light picture; it lost its shadow, and its bottom corners are square under the fade.
- **The menu music is quiet on the whole lock screen** (Windows), not only once the PIN or password shows: the lock was told by the input desktop alone, which is still the usual one while the lock screen's picture and clock show (the sign-in desktop comes after). Now the session's own lock flag (`WTSQuerySessionInformationW`, `WTSSessionInfoEx`) is asked too, every two seconds as before; either one counts. What plays in the app (music, a video) is left as it was: only the menu music is held, as in D-183.
- **The corner video:**
  - **never shows the desktop, and never trails the box** (Windows): the page and the video's own window are drawn apart, so a picture moved along with a dragged box never quite kept up with it. Either the hole in the page was ahead of the picture (the desktop behind the see-through app window showed in the gap) or the picture trailed behind. Now, while the box is dragged, it shows a **still of the current picture** (mpv's `screenshot-to-file … window`, taken when the box is pressed, at the window's size). The page draws it, so it's always exactly in the box. The hole is closed and the window stays where it is, under the page; the sound plays on. Once the box has settled in its corner, the window goes there, and only when that move is on screen (`DwmFlush`, twice) does the hole open over it and the live picture take over. Moves no longer reorder the window either (it's put under the page once, when made).
    - **Going to the corner**, the window keeps its full size under the page until the card has arrived and the page around it has been drawn. Shrunk at once, the player's last frame, still on screen and see-through everywhere, showed the desktop across the whole window for a moment.
    - **Tried and dropped:** a black window of our own under the video's (the app window shows only what the graphics card draws, so it never appeared); mpv's window kept still at the app's size with the picture placed by mpv's margins (`video-margin-ratio-*`; mpv redraws for every change, so the picture trailed far behind the box); moving the window and waiting for each move to be on screen before opening the hole (the page itself is drawn a frame or two late, so it still leaked).
    - **Checked** by recording the real screen at about 50 frames a second with a sheet of one colour behind the app (the steps: open, to the corner, three fast drags, big again, to the corner, closed). Moving the window showed the sheet in 4 to 14 bursts per run, and the whole app vanished for a frame on going to the corner. The still showed it in none of about 1,700 frames over two runs, and the app never vanished.
  - **moves from anywhere on it** (the picture, the title), not just its bar; its buttons never start a drag. A **double click** anywhere but the buttons makes it big again (a single click on the picture no longer does anything).
- **The players' volume is kept** (video and music). It sometimes went back to 100 %, for three reasons:
  - **Coming back from the corner**, the player started from its stand-in state (volume 100) and mpv didn't report its volume again (it hadn't changed), so that 100 was saved 0.6 s later and the next video started at full volume. Now the volume is saved only once mpv has reported it, and the corner video hands over the volume it last heard.
  - **At the start of a video or a song**, the same stand-in could be saved if mpv took longer than the wait to report it.
  - **A change made just before leaving the player** (within the 0.6 s wait) was dropped; it's saved as the player closes.
  The slider starts at the saved volume instead of 100.
- **Hold for 2×** (the video player, as on YouTube): held down on the picture for a moment (0.35 s) while it plays, the video plays at 2× with a *2×* tag at the top, and goes back to the speed it had when let go. A long press is never a click, so it doesn't pause; held while paused it does nothing. On Linux, where the video window covers the page, the bars stay while it's at 2× so the tag shows. The corner video doesn't do it (pressing it starts a drag).
- **Videos' previous and next from Everything** stay in Videos: the list is the view's, kept to the video's own category when the view has none. Movies & Series share the video player but not its previous and next (D-174), so a video's next was sometimes a movie or a series.
- **Home Shortcuts' names** slide to show themselves whole when the card is too narrow (as songs' titles do), instead of ending in "…"; Big Picture's and Customize Home's cards too.
- **A song edited while it plays** (after 0.11.1): the players (the title bar's mini player, Now playing, Big Picture's) show its new name, artist and cover at once, and the cover's framing too. The queue kept the songs as they were when it started; now it looks them up again whenever the library changes (under the queries every edit refreshes), and a song carries its cover's framing.
- **Long lines slide, all the artists show** (after 0.11.1): a card's second line in the Library (and in Home's rows, which use the same cards) names everyone in the item's first role, all a song's artists or all a book's authors, not only the first; with the year, when it doesn't fit it slides on hover as the title does, instead of ending in "…". The same for Home's game cards (their console and hours, as Arcade's), the music lists' artist line, and the Detailed view's and the Carousel's lines.
- **Online media is never a favorite or in a playlist** (videos and music saved by link, not downloaded): it plays in its service's player, not from a copy of one's own. The core refuses making one a favorite (alone or in a selection, where online ones are left as they are) and leaves online songs out of a playlist (alone, refused); the item page, the ⋯ menus, the song lists (no heart, no *Add to playlist*), *Save as playlist* and *Add music* don't offer it. Nor in a collection: a move into one leaves online items where they are (alone, refused), and no *Add to collection* is offered for them; one already in a collection can still be taken out. On an online item's cover (item page, every view, Big Picture) its service's tag stands where the format's tag would, without the music note beside it.
- **A playlist's ⋯** is a song's in Tracks: the same small square button at the cover's top right (8 px in), on hover, its menu the same kind.
- **The Online music / Online videos line** shows as soon as an online item is added: the count it's placed by wasn't among what a change refreshes, so it waited for the view to be opened again.
- **Playlists', artists' and collections' badge** sits at the cover's top left, where every kind tag is (it was at the bottom left). **Playlists' and artists' cards** are exactly as big as a song's in Tracks (the Size slider's × 1.5, square), centred with the library's gap; they were sized differently and stretched.
- **Playlists and Artists are laid out as Tracks** (the library's own view, D-185): Grid, Shelf, List, Detailed and Carousel, the same header and tools, each playlist or artist one of the library's collection cards made square (up to four of its songs' covers, its *Playlist* or *Artist* badge, a playlist's ⋯ as a song's), sized as a song's cover, sorted by their own sorts. Opening one goes to its page by the address (`?playlist=` or `?artist=`). Their own grid (which overlapped the tabs once its room was made) is gone.
- **Music's tabs stay in one place:** on Recently played, Favorites and an open playlist or artist they sat 6 px lower than on Tracks (the music page is a flex column, so the margins over the tabs added up instead of overlapping); now at the same 295 px everywhere.
- **A collection opens as a page** (it was a window over the category): its items as the category's Media, under a bar with Back to *All collections*, its name, **Add media**, Rename, Delete and how many items it holds, as a playlist's. Add media is laid out as Add music (the same button, the same list: covers, found by words, *Pick all*), the collection's items ticked with *In collection*: ticking adds, unticking takes one out (*Taking out*; it stays in the category and its other collections), and Save does both. Online media is never listed.
- **An item can be in several collections** of its category (Pictures, Videos, Movies & Series, Books), as a game in several of Arcade's and a song in several playlists (Music keeps playlists). Migration 37 gives memberships their own table (`item_collections`), with each item's collection carried over; `items.collection_id` stays, unused. The ⋯'s and the item page's Add to collection tick every collection it's in, and picking one puts it in or takes it out; the item page's button names its collection or *N collections*, and its path lists them all. Select's button is *Add to collection…* (one more, keeping the others, or out of every one). Deleting a collection takes its items out of it only; search finds an item by any of its collections. The steps that reshape an older library on its way up index it the old way, before the table exists. Supersedes the single home of D-004.
- **Collections, playlists and artists show their covers as Arcade's collections do:** up to four of their items' covers filling the card as a mosaic (one fills it, two side by side, three as one tall and two stacked, four in a grid), each cut to its cell and framed as it was set for its item (its middle and zoom; collections' covers now carry it from the core, and the mosaic applies it, playlists' and artists' too), instead of three fanned out; a picked cover alone fills it.
- **Big Picture's Library ends with Favorites:** every category's favorites, after the categories and a line of its own (LB and RB reach it; it isn't remembered as Library's section).
- **Arcade's Collections, closer together:** its toolbar (just Back) is as tall as the games' (the Back's own margin had added 14 px), so *Playing …* and the notices stand where they do over all the games; less room under the heading. New collection's two kinds have room around them (4 px between, more padding, the description's lines spaced).
- **A collection's ⋯ in Arcade is a game's:** the same small square button (28 px, dark, the accent when pointed at or open) at the same place, instead of a round one; still shown only when its card is pointed at.
- **Collections are tagged with their kind on their covers,** at the top left as Library's: Arcade's *Favorites* (pink heart), *Completed* (green seal), *Dynamic* or *Collection* (the *Dynamic* and *Default* chips under the name go: the tag says it), and in Big Picture Library's *Collection*, Music's *Playlist* and *Artist*, and Arcade's the same four. Big Picture's cards show their covers framed as set (each in its own cell, so a zoom stays inside it), as the regular app's do.
- **Big Picture's Library has Playlists and Artists beside Collections,** and a line sets them apart from the categories (in Arcade, Collections from the console views). Playlists and artists show as the collections' big cards; one opened shows its name, Play and Shuffle and its songs as square tiles, a song playing the list from it (then Now playing). Online songs aren't listed there (they play in their service's player). Without a visible Music category the two tabs aren't there; LB and RB go through every tab.
- **Into and out of the carousel, the view changes as a whole:** the covers no longer fly from their places to the carousel's (its big middle cover and slanted sides stretched them across most of the window); the old view fades back a little in 170 ms and the new one rises 14 px into place in 340 ms, the header and tools still. The other layouts keep their covers gliding between places.
- **Collections are square, with a ⋯,** as playlists (they were as wide as a horizontal video, D-030), in every view: the ⋯ opens it, Add media, Rename and Delete.
- **Home's Add in the minimal look** keeps the accent, flat, as that look's primary buttons (the look's clear round buttons had left it blank).
- **Online media is never in a collection or a playlist:** migration 37 takes out any that was (from before these rules), the collections' Add media never lists it, and inside a collection there's no All / Digital / Online, as in Favorites.
- **A ticked playlist unticks:** in a song's Add to playlist (its ⋯ in a track list, its page, a cover's ⋯, Now playing), picking a playlist it's in takes it out, as an item's collection does; it was greyed out, or asked first. A playlist's **Add music** too: its songs ticked (*In playlist*), unticking one takes it out (*Taking out*) and Save does both, as Add media; the *Already in this playlist* window is gone.
- **Small ones:** the title bar's player opens Now playing with nothing of one's own playing (the menu music, or none); Now playing lists the queue even when nothing plays (it said the queue was empty); Favorites has no All / Digital / Online (online media is never a favorite); an online item's ⋯ has no stray lines, and an online song's no Play, Play next or Add to queue (it plays in its service's player).
- **Changes show at once, without a blink:**
  - A collection's window refreshes as items leave or join it: its items weren't among what a change to the library refreshes.
  - Every change to a playlist (adding, removing, reordering, renaming, deleting) refreshes playlists, their songs and each song's playlists together; a new name shows before it's saved.
  - After a change (a favorite, a move), a library view keeps its pages on screen until the new ones are in. Emptied at once, every cover blinked out and back.
- **Artists' and playlists' grid** leaves room around its cards, so a selected card's ring and glow aren't cut by the scrolling box. **Add music** shows each song's cover. **Favorites are hearts across the library**, as Arcade's (first made a star in music, then dropped for the heart on the owner's word): the cards' mark is Arcade's red heart at the cover's bottom right (it was a star at the top right), the finished check moved to the bottom left to make room, and the Favorites tabs, the item page's button, the ⋯ menus, the song lists and Now playing all show a heart. **An online item's tag** (YouTube, Spotify… or *Online*) carries the cloud inside it and sits at the cover's top left with the kind tags (it was a cloud of its own at the top right and the service at the bottom left); it stands in for the file's format tag, which an online item has none of.
- **An item's page has no Organize panel:** beside *Add to favorites*, *Add to collection* lists its category's collections (a tick on the one it's in, *Not in a collection*, *New collection…*), and its name once it's in one; a song's page has *Add to playlist* there instead (its playlists ticked, *New playlist…*), as Now playing has beside its heart. Where it lives still shows at the top of the page.
- **A ⋯ on every cover** in the library, on Home and in search (as a game's, D-185): at its top right on hover, the favorite mark making way. What it offers depends on the item: *Play* (a video or film), *Read* or *Continue reading* (a book, comic or manga), *View* (a picture), *Play*, *Play next* and *Add to queue* (a song); *Mark as watched* or *Mark as read* (and back); *Add to favorites*; *Add to collection*, or *Add to playlist* for a song; and *Details*. Its clicks never open the cover.
- **Artists and Playlists look like Music's other lists:** their cards are the library's collection cards (a few of their songs' covers fanned on a coloured screen, with an *Artist* or *Playlist* badge), square as music's covers and on a screen grooved like a record; an artist's or a playlist's page is laid out as Recently played, its Back and name leading the one bar of Play, Shuffle and Save as playlist (a playlist's Add music, Rename and Delete after them), its rows on no panel and sized by the Size slider.
- **No collection inside another** in the categories that have collections (Pictures, Videos, Movies & Series, Books): the core refused it already (D-090), but Move still offered *New collection inside the selected one* and putting collections into another; now a new one is made at the category's top, and collections can only be taken out of another, not put in one. Ones already inside another stay as they are.
- **Music's lists show each song's cover** between its number and its title (Tracks, Playlists, an artist's songs, Recently played, Favorites), as big as the row lets it (it grows with the Size slider), framed as it was set; a song without one shows the music symbol.
- **Home Shortcuts' covers are framed** as they were set for their items (D-184), as the cards are; Arcade's shortcut too.
- **FFmpeg 9.1** on Windows (it was 9.0.2): BtbN removed its 9.0 builds, the pinned one and the branch's newest both, so the release's Windows build couldn't get FFmpeg. Pinned to a 9.1 build with its hash; when that one goes too, the newest 9.x build BtbN's checksum list names is taken, checked against that list's hash (it was a fixed 9.0 name before). FFmpeg runs as a separate program (D-003), so nothing in Digitify changes with it.
- **Arcade's icon** takes the section's color when colors per section are on (in Breeze), as Library's follows the accent; off, it keeps its purple-to-pink.
- **Collections' Back** sits in Arcade's fixed frame, as a collection's bar does, instead of at the top of the scrolling page pulled up 10 px, where the page's edge cut its focus ring. Both Backs stay in the same place.

### D-184 · Home's Spotlight and Home Shortcuts; Movies & Series by kind; Discs on its own; Big Picture's selection, its whole profile and its controller settings
- **Date:** 2026-11-27 · **Approved by:** project owner (asked for each; chose one Spotlight section with a switch for each half, bigger shortcut cards with the covers fanned, and Discs as it is without the Library bar)
- **The Spotlight:** Featured today and Game of the day are one Home section, *Spotlight*, with one row in Customize Home and a switch for each (`featured` and `featuredGame` in the hidden list; the section is left out only when both are). Both on: two cards of one height side by side (one above the other in a narrow window), the description cut to two lines and the buttons along the bottom; either alone takes the whole width. Big Picture shows the same, each card with its own label. Each card is one link, as Big Picture's are (no Play, View or Details buttons): Featured today opens the item as its cover does anywhere, Game of the day opens the game's panel in Arcade; the whole card lifts and rings on hover. Their covers carry their tags and badges as cards do (the service, Movie or Comic, the format, missing, online, favorite, how far along; a game's console badge, completed and favorite), in Big Picture too. Game of the day no longer has a place of its own in Home's order; orders saved before read without it.
- **Home Shortcuts** (Library sections' new name): one row of cards (up to seven; more make two even rows), taller than the old strips (the covers' screen 1.6 to 1 instead of 2.6 to 1) but ending around the middle of the screen, so what's below shows too (a first try with four to a row and twice the size filled the screen and was turned down). Each card has its covers fanned over its colour, a light drifting slowly across it and a shine passing over on hover, and underneath its icon in a badge, its name and its count; a picture of one's own still works. Every card changes its covers at the same moment, on the clock (Home and Big Picture together), each a few hundredths of a second after the one on its left, so the row changes as one wave; before, the cards took turns a second apart. Big Picture's Home draws the same row (no arrow there, so the longest names fit). On hover, or when selected in Big Picture, a card's covers pop out of it: bigger, rising above its top and past its sides as they fan out; resting, the card clips them to its rounded box (a clip that opens as they rise, so it animates, wide enough for any cover: tall boxes and wide video frames are never cut), and its shine sweeps inside it.
- **The card stays as it is while its covers pop out:** no growing or lifting on hover or selection, and its gloss keeps the card's rounded corners (once the clip opened, the gloss's square corners showed).
- **Home's sideways rows have arrows** at their ends, as Big Picture's rows do (Recently added, Recently opened, Favorites, Because you liked, Up next, Arcade's rows): each shows only while there's more that way and moves the row most of its width.
- **Statistics' table is always shown** under the last fourteen days' chart, at home and in Big Picture, instead of *Show as a table*; it fills the space beside the lists that was left empty.
- **A missing file is marked over the middle of its cover,** the cover a little dimmed behind a *Missing file* pill, for any shape (round CDs too), instead of a chip in a corner; the list and detailed views keep it beside the title.
- **Round CDs keep their tags and badges where square covers have them:** the disc is drawn by its picture, no longer by cutting the box, so the format tag, the service, favorite, the check and the rest stay whole at the corners, over the disc's edge (they used to be moved inward and could still be cut).
- **Each shortcut on its section's color:** Pictures light blue, Music green, Videos orange, Movies & Series red, Books royal blue, Arcade violet (the colors per section's own, D-054), deepened for the covers to stand out, in light and dark and in Big Picture; with colors per section on, the colors chosen there (Videos and Movies & Series had two of the same pastel screens). *Colors per section* no longer lists Comics and Manga, part of Books since D-183.
- **A shortcut's own picture goes behind its covers,** which keep moving on in front of it, a little dimmed (it used to take the covers' place). It's chosen in **Customize Home**, no longer with a button floating over the card: Home Shortcuts' *Backgrounds* opens each shortcut as it looks, with *Background…* (or *Change*), *Adjust* and *Remove*. Adjusting it uses a frame of the card's own shape (1.6 to 1) with its covers drawn over the picture; it used the profile banner's frame (7.2 to 1), so what was framed came out quite different on the card.
- **Customize Home redesigned:** a header with what it does, Reset and Done; each section a card with its symbol, where it comes from (Library, Arcade), its arrows and *Shown* or *Hidden*, every one of these buttons one width so the arrows never move; the Spotlight's two halves in a menu on its button (*Shown*, *1 of 2* or *Hidden*); Home Shortcuts' backgrounds folding out under it.
- **Movies & Series by kind:** a row All · Movies · Series as Books has (whatever isn't a series is a movie). Changing Books' or Movies & Series' kind brings the covers in again as the ownership filter does, and the row slides into place between categories as that filter does. Both rows have their symbols as the ownership filter has (Books, Comics, Manga; Movies, Series). All three rows (ownership, Books' kinds, Movies & Series' kinds) share one place, so going from one to another always cross-fades in place, the same way whichever two they are (Videos to Movies & Series used to fade one out and another in after it). Going to a category without one of these rows, it fades out instead of vanishing (a copy of it where it was, fading); going to one with different choices (Books to Movies & Series), the old choices fade as the new slide in; leaving Library altogether, nothing lingers. The chosen button's highlight moves over softly.
- **Tags with their symbols:** a video's format tag in Videos has the one video symbol whatever the format (MP4, MKV, WEBM…), only the letters changing; a picture's has a picture's symbol (JPG, PNG…) and a GIF its own, a moving picture's; a song's has its note with its format beside it (MP3, FLAC, M4A…) in one pill; Movie and Series, Book, Comic and Manga have theirs, the same as in their filter rows.
- **Music's other tabs have the Tracks tab's tools:** Playlists, Artists, Recently played and Favorites keep *Find in this view* (names; a track's title, artist, album or genre), *Size* (the cards of Artists and Playlists; the track lists' rows, 40 to 62 px) and *Sort* (Artists: name, Z to A, most tracks; Playlists: also longest; the track lists: as they come, title, artist, album, duration), the sort kept per tab while Digitify is open.
- **Arcade is laid out as Library is:** its title, views and tools sit in a frame of their own that doesn't scroll, at Library's heights (the title, then the views 18 px under it), and only what's under them scrolls (the notices, Emulators & folders, the games). No bar is drawn behind them any more (earlier tries made them stick over the scrolling page with a solid background, which showed as a dark band over the page's own background and cut the sort's focus ring). The title and the views and tools come in together, once, when Arcade opens, as Library's do; the games come in on their own. While selecting, Surprise me stays and Select says *Selecting*, and each game's check is at its cover's top left, the console's badge making room, as in Library (where the check now stays over the item's tag, which moves aside).
- **Collections:** on the collections' screen and inside a collection, the title's *Collections* button becomes *All games*, back to the games (the button goes back and forth); the collections' screen and a collection's bar have a *Back* like every other screen's (they said *All games* and *Collections*), and both sit right under the title, the two Backs in exactly the same place (a first try left the collections' 18 px lower). *New collection* and *New dynamic collection* are one *New collection*, whose menu asks which kind, each with what it is.
- **Covers framed as you like:** music, videos, Movies & Series, books and Arcade's games can have their cover adjusted as a profile picture is — in Edit details › Appearance › *Adjust…*, and in a game's panel › Cover › *Adjust…*: a frame of the cover's own shape (a CD's round), the picture dragged to choose its middle and zoomed with the slider or the wheel, *Reset* as it comes. The framing (zoom 1 to 4, the middle in percent) is kept with the cover it was made for (an item's metadata, a new column for games, migration 0036): another cover starts as it comes. Everywhere the cover shows (cards, the item's page, Home, Big Picture, Arcade), the picture is drawn inside a box that clips it.
- **Epic's (and Heroic's) games have Steam's box,** the same shape and size as every PC game's, the launcher's taller art filling it instead of being shown whole with bands above and below.
- **Library's items scroll up to just under its tabs** (6 px, as Arcade's games under its tools; it was 20 px), in every category and in Music's other tabs.
- **Emulators & folders › Emulators:** an emulator's buttons go *Find it automatically*, *Change…*, *Don't use*.
- **Settings › Arcade** titles the views' list *Categories*, as Library's is.
- **Discs** opens without Library's header and categories above it: a screen of its own.
- **Big Picture's selection:** up and down go to the next row first, then to what's most in line, so no row is skipped (from the Spotlight, Up next was skipped for Favorites, and up from a row could land on the top bar); elements in one row never count as above or below one another whatever their heights (the selection bounced between a series' poster and a video's frame in the last row, in Home and in Library); after the right stick scrolls, the D-pad starts again from what's on screen, not from the top bar; it never jumps past a stretch with nothing to select, scrolling toward it instead, and with nothing more that way up and down scroll the page. Home's statistics in Big Picture can be selected block by block, so they're reached (they never were). A button held while what it does changes (swapping confirm and back with B) no longer does the new action too.
- **The cursor in Big Picture** (cursor mode): the right stick scrolls up and down whatever scrolls up and down under the cursor, and sideways what scrolls sideways; over a row of covers (which only scrolls sideways) or a card with something cut off inside, it used to take the first thing that overflowed and the page didn't move.
- **The Home button opens Big Picture only when asked:** a switch in Settings › Controller (and Big Picture's Controller settings), *Home button opens Big Picture*, off at first; until now the Xbox or PS button (or Start and Select) always opened it.
- **Big Picture's profile** shows all the regular one does: the level and its bar, the streak, games in Arcade, the year so far by activity, the library by category (each opening it) and the most played artists, most played and completed games with their hours and dates, consoles and launchers, most listened (each song opening), every rating (each opening its item or game), and the achievements with their dates and a way to all of them. Each block can be selected.
- **Controller settings in Big Picture:** in its menu, *Controller settings* opens Settings › Controller made for the controller: each choice a button, the dead zone and scrolling speed stepped with − and +, an action's button chosen by pressing it (six seconds without a press leaves it as it was), and the live test, the controller to listen to chosen with buttons.

### D-183 · One Books category; Arcade's programs list, grouped views and Launchers; the profile's level; controller settings; and a round of fixes across the app
- **Date:** 2026-11-27 · **Approved by:** project owner (asked for each; chose one "Books" category with tags and a filter row, XP from activity and milestones, and controller buttons, sticks and a test screen, without vibration)
- **Books, Comics and Manga are one category, Books,** as Movies & Series holds movies and series (D-174). Each item keeps what it is in its metadata (`kind`: book, comic or manga); the core reads a comic or manga with the comic reader's details (series, volume, reading direction), everything else as its category says. Migration 0035 marks every item, carries Comics' and Manga's reading direction onto their items (manga right to left unless set), moves their items, collections, watched folders and hand-arranged orders into Books, and removes the two categories. Each cover is tagged Book, Comic (orange) or Manga (red) at its top left; Books' view has a row All · Books · Comics · Manga; Edit details has *What it is*; Add has Book, Comic and Manga from images. Imports put comic archives into Books as comics (manga when ComicInfo says so). An old `/library/comics` or `/library/manga` opens Books on that kind.
- **Library and Home:** the sort menu keeps one width and the tools beside the categories no longer blink while the next category's count arrives; songs carry a music note at their cover's top left, and on round CDs the tags and badges sit inside the disc; covers drawn bigger than the 400 px copy load the full-size artwork (measured as drawn, the screen's scaling counted), so they're never blurry, in the library and in Arcade; a GIF moves on Home's tiles and Arcade's tile keeps each game's box shape; Music and Videos under All list what plays online last, below an *Online* line (grid, list, detailed view); Featured today and Game of the day sit side by side; a button's words can't be selected; Arcade has its own cover size apart from the Library's.
- **Music:** Now playing is centred in the page as Big Picture's is, and with nothing playing shows its controls resting and an empty queue instead of a notice; the core builds a queue paused, so playing a song from its page no longer sounds the queue's first song for a moment; songs removed from the library leave the queue; Artists and Playlists scroll; the menu music is held while the computer's lock screen shows (Windows: the lock screen's own desktop; Linux: logind's `LockedHint`, checked every two seconds).
- **Arcade:** its views and tools stay at the top while the games scroll; a heading is always over the games (*All games*, *All Xbox games*… or one per console when sorted by console); the hours slide like the name when they don't fit. Settings › Arcade groups each maker's consoles in one row with the consoles inside, both orderable, newest console first by default (once, for existing orders too); *All games* stands in for PC games and ROM games (one or the other two); *Every console and launcher* shows views without games (off by default). Emulators & folders: Launchers, Consoles (counting the consoles you have games for), Emulators, Folders & covers; its closing animation no longer blinks (worked out while drawing); Launchers are laid out as Emulators are, what was found under each name and sliding when long, and Steam has an Options arrow with *Keep Steam's hours up to date* (on by default: when Digitify opens and every ten minutes) and Steam's hours by hand.
- **Adding games by their program:** a list like Steam's "Add a non-Steam game": on Windows the Start menu's and the desktop's shortcuts followed to their programs (Windows' own tools, installers, uninstallers, updaters and readmes left out), on Linux the desktop entries started by a program file; each with its icon (taken from the program and kept), name and file; A to Z or Z to A (numbers first), a search, several ticked at once, Browse… for any program, and those already in Arcade marked.
- **The title bar in a narrow window:** the music capsule's words and the search box give way first, so the window's buttons stay inside the bar in every look, with the mini player too (it overflowed by about 90 px at the 1,000 px minimum).
- **Watched folders:** the category is chosen first, then the folder (adding one used to import at once into the first category, before one could be picked); changing a folder's category, or Look now, tries again what was left out.
- **Corner notices:** a finished import's or download's notice clears itself, after 6 seconds when all went well and 12 when something failed (what failed stays in the Downloads history, with Retry).
- **Home's tiles' own backgrounds:** each tile has a button on hover to choose a picture of one's own (kept in the artwork store), moved and zoomed as a profile picture is, or to go back to its covers.
- **The profile:** a level from XP (a point per minute with the library or Arcade, at most 300 a day; 50 per thing finished or game completed; 100 to 300 per achievement by its step; 10 per item or game rated or written about; each level takes 50 more than the last, from 100), shown with its bar and in the share card; the launchers, consoles and emulators in use; everything rated, best first; the five songs played most (from the recent plays kept), also on the share card, which is 1600 × 1080 now. Your week's and Your year's long names slide instead of being cut, and their figures stay inside their tiles. Home's statistics: the year's calendar across the panel with *Your year* beside its arrows, each block in a card of its own.
- **Settings › Controller,** for Big Picture: swap confirm and back; the button names shown (the controller in use, Xbox or PlayStation); any action on another button (press it to choose; the controller does nothing else meanwhile); the sticks' dead zone; the right stick's scrolling speed and direction; whether the left stick moves the selection; and a live test of each controller (buttons, sticks, triggers), choosing which one Big Picture listens to when several are connected. Big Picture's hints name the buttons as set up.

### D-182 · Updates come from the repository's number, not its owner's name
- **Date:** 2026-11-23 · **Approved by:** project owner (renaming their GitHub account; agreed to make the update check name-proof first)
- **Why:** 0.10.1 asks `api.github.com/repos/<account>/Digitify`. When the account is renamed, GitHub redirects that, but only until someone else takes the old name, who could then publish a "release" (with its own SHA256SUMS.txt) that those copies would offer.
- **Now:** the check asks `api.github.com/repositories/1440396331/releases/latest`, the repository's number, which GitHub never changes or reuses, whatever the account or repository is called. The download addresses and the release page come from GitHub's answer, so they follow the repository; *See its release page* opens only `https://github.com/<owner>/<repo>/releases/tag/<tag>` addresses.
- **Renaming the account:** do it after this version is out (copies on 0.10.1 reach it through GitHub's redirect meanwhile), then update the links that carry the name (README, package.json, Cargo.toml, Settings › About's GitHub link) and the local git remote.

### D-181 · Updates: a quiet check at startup, and an offer to install
- **Date:** 2026-11-23 · **Approved by:** project owner (asked for it; chose download-and-install from inside Digitify, a setting with Check now, and Later / Skip this version)
- **The check:** about 8 seconds after Digitify opens, once per start, it asks GitHub's public API for the newest release of its repository (`releases/latest`). Nothing about the person or their library is sent (the request is the same one anyone's browser can make; its only identification is `Digitify/<version>`). No connection is normal: the quiet check then says nothing. It's on by default and can be turned off in Settings › About (*Check for updates when Digitify starts*), where *Check now* asks at once and says when this is the newest, or why it couldn't check. This is a change to D-001's "fully offline" stance, made at the owner's request; the About text says so.
- **The offer:** a newer release (not a draft or pre-release) with this computer's file brings up a popup: the version, the one installed, the download's size, and what happens next. *Update*, *Later* (asks again next start) or *Skip this version* (quiet until a newer one; Check now offers it again). It never covers a book, a video, a picture, a disc or Big Picture: it waits until they're closed.
- **Installing:** this computer's file from the release is downloaded with its progress shown, then checked against the release's `SHA256SUMS.txt`; a file that doesn't match is thrown away, and a release without the list isn't installed from inside Digitify. Then:
  - Windows: the installer runs in its passive mode (`/P /UPDATE /R`: only its progress, no questions) and opens Digitify again; Digitify closes first.
  - Linux AppImage: the new AppImage takes the old one's place (written next to it, then renamed over it) and starts.
  - Linux .deb: `pkexec apt-get install` (the system asks for the password in its own window), then Digitify starts again; without pkexec it says the command to run.
  - Arch-based Linux: the release's install script and the .deb are downloaded, and the script runs in a terminal (Konsole, GNOME Terminal, Xfce Terminal, kitty, Alacritty or xterm), where it asks for sudo.
  Which applies is decided by the core: Windows; `APPIMAGE` set; `/etc/arch-release` or pacman; otherwise .deb. Downloads wait in the system's temporary folder (`digitify-update`), cleared before each download.
- **Testing:** `DIGITIFY_FAKE_VERSION` makes Digitify report an older version so the offer appears; in that mode it downloads and checks but never installs.

### D-180 · Big Picture: tabs change only what's under them, Collections first, the green dot while playing
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for each)
- **Tabs:** changing a tab in Big Picture's Library or Arcade (a category, a console, Collections, a collection) no longer brings the whole screen in again: the title and the tabs stay, and only what's under them comes in (fading and rising, 320 ms; at once in performance mode or with animations off). The selection still lands on the first item of the new tab when the old one went.
- **Collections first:** Library's tabs in Big Picture start with Collections, as Arcade's do (it was last).
- **The green dot:** a game running shows the regular Arcade's pulsing green dot before *Playing* in Big Picture: on Arcade's screen (*Playing …*), on the game's screen (*Playing now*), and on its Play button (*Playing…*).

### D-179 · Videos play a preview on hover; their file's kind on their covers
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for both; chose a short clip made once over playing the file itself, and no previews in performance mode)
- **A preview on hover:** in Videos, holding the mouse on a cover for a moment (0.4 s) plays a short silent clip over it, as video sites do, and leaving it stops it: in the grid, shelf, detailed view, carousel, Home's rows, search and a video's own page. In Big Picture the selected tile plays it, whatever moved the selection there (the controller, the keyboard, the mouse or its cursor), and so does the art on a video's screen when the mouse is on it. One preview plays at a time. Only Videos with their file here (not Movies & Series, not online items); none in performance mode.
- **The clip:** made by the core with FFmpeg the first time it's wanted, one at a time: three 2-second moments from across the video (15%, 45% and 75% in), or one stretch of up to 6 seconds from the start of a short video, at most 480 px, silent, as WebM (VP8, which the LGPL FFmpeg Digitify ships on Windows can write, and both WebView2 and WebKitGTK play). About half a megabyte, kept in the library folder's `cache/previews` as `<item>-<key>.webm`, the key following the file's path, size and date, so a changed file gets a new clip. It plays from `digitify://preview/<item>`. The first hover takes a moment while it's made (about a second for a few minutes of video); later ones play at once. Clips of videos no longer in Videos are cleared when Digitify starts.
- **The file's kind on the cover:** each video in Videos carries its file's format at its cover's top left (*MP4*, *MKV*, *WEBM*, *MOV*…), as pictures do (D-178), everywhere its cover shows, Big Picture included (its tiles and a video's screen). Online items have no file, so they keep their service's tag.

### D-178 · Arcade's screens come in, a check for what's finished, Mark as read, GIFs, pictures in their proportions, marks in Big Picture
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for each)
- **Arcade's screens come in:** Collections, a collection and the list of games come in as Home, Library and Arcade do (rising and fading in, 320 ms), going into Collections, into a collection and back to the games. Emulators & folders unfolds when it opens and folds away when it closes (about a third and a quarter of a second). Without animations (performance mode, animations off) they appear and go at once.
- **A check for what's finished:** a movie, series, book, comic or manga that's finished (watched or read to the end, or marked so) shows a small check at the bottom right of its cover, in the progress bar's color, instead of a full bar: in the grid, shelf, detailed view, a series' row on an item's page, and Big Picture's tiles and episodes. While it's under way the bar stays. The core's cards carry `completed` (the item's progress row, part 0).
- **Mark as read:** books, comics and manga have *Mark as read* on their page (beside Read) and in Big Picture, as films have *Mark as watched*. It records them read (100%, completed, keeping the reading position); unmarking clears their progress. A finished one's open button says *Read again*.
- **Videos show no progress:** Videos cards and the detailed view show no bar or check: Videos always play from the start and have no Mark as watched (D-027).
- **GIFs in Pictures:** GIF files were already taken as pictures; now their previews (the cover in every view, its page, a row of its album, Big Picture) show the file itself, so they move. Thumbnails stay still images (Home's tiles, the viewer's strip).
- **Each picture's kind on its cover:** at its top left, as Movie and Series are: *GIF* (pink), *JPG*, *PNG*, *WEBP*… from its file, everywhere its cover shows.
- **Pictures in their own proportions:** on a picture's page its cover keeps its own proportions (about as tall as a vertical cover, 170 to 520 px wide), as do the pictures in *In this series*, all one height (138 px); Big Picture's item screen too. The core's series rows carry each picture's proportions and file format.
- **Marks in Big Picture:** a game's screen has *Mark as completed* (as Arcade's panel does); a movie's *Mark as watched*, a series' *Mark all watched*, and a book's, comic's or manga's *Mark as read*. Each shows its state once marked (Completed, Watched, Read).

### D-177 · Home's tiles move on through their covers; Consoles by maker
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for both)
- **Home's tiles:** each category's tile (and Everything, Favorites and Arcade's) has a pool of up to 15 covers, its newest (Everything mixes its categories, the newest of each first; Arcade's are the last played). Three show at a time; every eight seconds they float up and fade, one after another, as the next three rise in, the tiles taking turns about a second apart rather than all changing at once. Each visit to Home starts somewhere else in the pool. Without animations (performance mode, reduced motion) the tiles don't move while you look: they show another set when you come back. A picture appears once per tile (an album's songs share theirs). Paused while the window is hidden.
- **Emulators & folders › Consoles:** cards in a grid by maker (Nintendo, PlayStation, Sega, Xbox consoles, More consoles), like Launchers and Emulators, each with the console's symbol and name, its games, and the emulator it plays in (a menu when there's a choice). It fits a screen where the table needed scrolling.

### D-176 · Big Picture opens without a flicker
- **Date:** 2026-11-22 · **Approved by:** project owner (reported it: after the startup animation the screen showed, vanished and showed again)
- **Why it happened:** Big Picture's screen was drawn under the startup logo from the start, so it showed through as the logo faded; when the fade ended, its arrival animation began from nothing, so it vanished and came back.
- **Now:** the screen stays hidden under the logo, and its arrival starts as the logo starts fading, so the two cross once. Measured every 40 ms: the screen goes from hidden to shown a single time.

### D-175 · Menu themes on one beat, a series' episodes in Big Picture, how an item looks in Edit details
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for each)
- **Smoother, quicker changes of music:** the Settings and Big Picture themes now share the main menu theme's groove and key: F major, 92 BPM with the same light swing (they were C major at 112 and D major at 84). A theme arriving starts in step with the one leaving (the same bar and beat), and the crossfade takes about a second (1.2 s in, 1.1 s out) instead of two. Each keeps its own instruments and tune. Big Picture's startup chord moved to F with them. Measured offline, the three are within 0.3 dB of each other.
- **A series' episodes in Big Picture:** its screen lists the episodes under its details, a row per season, each with its thumbnail, code (S1 · E2), title, and how far it was watched; choosing one plays it.
- **How an item looks, in Edit details:** artwork, cover shape (Square or CD, Horizontal or Vertical), cover color (while it has no artwork) and a video's background are an *Appearance* section at the top of Edit details, applied at once; the item's page keeps Play, favorites, Edit details and Remove. What's being typed in the dialog stays while the appearance changes.

### D-174 · Movies & Series wide and tagged, series to edit, fixed categories, Citra, music for Settings and Big Picture
- **Date:** 2026-11-22 · **Approved by:** project owner (asked for each; chose that old categories go with what they held, episodes added from files and from Videos, and taking an episode out sending it to Videos)
- **Movies & Series covers:** horizontal by default, vertical in Settings › Library (*Movies & Series covers*) or per movie or series on its page, as Videos have been (D-027 had them always vertical). The core lets either video shape go on them.
- **Movie or Series:** each cover in Movies & Series carries a tag at its top left, *Movie* or *Series* (a series is the item whose metadata says `kind: series`), in the grid, shelf, detailed view, carousel, Big Picture and on its own page.
- **A series to edit:** its Edit details lists the episodes, each with a thumbnail that is always horizontal: a frame of the episode (made by FFmpeg, 15% in, the first time the episodes are shown) or a picture chosen; dragged or moved with arrows into a new order (each season numbered 1, 2, 3… in it); *Add from files…* (added as Videos are, kept in place or copied in, then joined to the series, at the end of the season chosen); *Add from Videos…* (picked in order); and taking one out, which makes it a video of its own in Videos with its file and thumbnail. Changes are saved as they're made. The per-episode fields (series, season, episode) no longer show on a series' own details. The item page shows each episode's thumbnail.
- **The player stays in Movies & Series:** a movie has no previous or next; a series steps only through its own episodes (the buttons only when it has more than one). Videos keep stepping through the list they were opened from (D-091).
- **Fixed categories for everyone:** categories made in an early version, when new ones could be made, go on the way to schema 34 with what they held (their items leave the library; their files stay on disk). Nobody can make categories (D-039).
- **Citra in Arcade:** the 3DS emulator Citra is found where its installer keeps each build (`%LOCALAPPDATA%\Citra\nightly-mingw`, `canary-mingw`…), in an unpacked download, as `citra-qt` or `citra` on Linux, and as its Flatpak (`org.citra_emu.citra`), with its game folders read as Azahar's are (they share their settings' format). It shows as *Azahar / Lime3DS / Citra*.
- **Settings and Big Picture music:** two more original themes, made like *Digitify Main Menu Music* (Web Audio, nothing downloaded): *Digitify Settings Music*, light and bouncy in the spirit of a handheld console's settings screen (C major, 112 BPM: kalimba, electric piano, woodblock, glockenspiel), and *Digitify Big Picture Music*, spacious and warm for the TV (D major, where Big Picture's startup chord lands; 84 BPM: pad, arpeggios, a soft pulse, a bell with an echo). Their melodies are Digitify's own. Each menu (main, Settings, Big Picture) plays on a channel of its own, chosen from the router's location (moving between screens pushes history entries without any hashchange event, which a first try listened for and so never switched); moving between them crossfades (about two seconds, equal power), the music leaving keeps playing under its fade and the user's own songs pause where they were. Settings › Sound sets each one's music: its own theme, the main menu's, or songs of its own (the core keeps a playlist per menu). One volume for all. Measured offline, the three themes are within 1 dB of each other.
- **The manual's build waits for Edge:** on Windows Edge returns before it has written the PDF, and the build then deleted the page it was printing, so the manual sometimes stayed the old one (0.9.3 carried 0.9.2's). `npm run manual` now waits for the PDF and the cover to be written, and stops with an error if they aren't.

### D-173 · Cleanup, third phase: the video lab, the stores read once a minute, the largest files in parts
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for the review's third phase)
- **The Phase 0 video lab is gone:** Settings › Developer, its page and its core module (`dev`) tested mpv inside the window before the players existed (D-002's proof of concept); the players have done that since Phase 3. The `poc/` folder and its styles went with it.
- **The stores read once a minute at most:** Arcade's panel and the covers asked every store for its games each time; the result is now kept for 60 seconds and dropped as soon as the stores' installs change (the watcher that already noticed them), so a new game still shows at once.
- **Large files in parts, nothing changed in what they do:**
  - Arcade's page: the game's panel (`GamePanel.tsx`), the bar for several games (`BulkBar.tsx`) and Emulators & folders (`Setup.tsx`) are files of their own.
  - Arcade's core: covers (`arcade/covers.rs`) and playing (`arcade/play.rs`) left `arcade/mod.rs`, which keeps scanning, the games and the views.
  - The styles: `app.css` and `views.css` load their parts (`styles/app/`, `styles/views/`) in the order they had, so every rule wins as before.
- **Linux builds without warnings:** helpers only Windows uses (wide strings, Minecraft's Store packages, the Riot Client's games) are built only for Windows, or kept for the tests.

### D-172 · Ready to be public: MIT, nothing personal, installers a click away
- **Date:** 2026-11-22 · **Approved by:** project owner (chose the MIT license, removing the name from the app, and rewriting the history's email)
- **License:** MIT (`LICENSE`, and in `package.json`, `Cargo.toml` and the installers' copyright). The helper programs keep their own licenses (THIRD_PARTY_NOTICES.md).
- **Nothing personal:** no name in the app or the README (Settings ends with "Digitify is free and open source (MIT)" and a link to its page on GitHub, opened in the browser); the test notes say what was tested, not on whose computer; an example path in `build.rs` became a generic one. The commits' author email is replaced by GitHub's private address, once, with the owner's go-ahead.
- **Downloads:** pushing a tag `vX.Y.Z` (the version in `package.json`) builds both platforms on GitHub Actions and publishes a release with four files under names that never change (`Digitify-Setup-Windows-x64.exe`, `Digitify-Linux-amd64.deb`, `Digitify-Linux-x86_64.AppImage`, `Digitify-Arch-install.sh`) and their SHA-256 sums, so the README's links (`releases/latest/download/…`) always give the newest. The release starts as a draft, each build puts its files straight into it and it's published once all are there: the first tag's builds passed but couldn't keep their installers as artifacts (the 500 MB of Actions storage a private repository's free plan has, less than one version's installers), and release files never count against it. Artifacts stay only for runs started by hand (D-089). The README starts with them, which to pick for each system and what to do when Windows warns about an unsigned installer. The Arch script reads Digitify's version from the package itself (the release's `.deb` has none in its name) and calls itself by the name it was saved under.
- **The repository's look (2026-11-22, owner's request):** the README opens with a banner and badges, and a Screenshots section with a short tour (GIF) and ten screenshots, all in `docs/images/` (WebP, about 1 MB, plus the 4 MB tour). They show a demo library made only for them: books, comics, manga, albums, films, a series, photos and games that are fictional, with covers, box art and pages drawn for Digitify, so nothing in them is anyone's copyrighted work or the owner's own collection. `docs/images/social-preview.png` (1280×640) is for Settings › General › Social preview on GitHub.

### D-171 · Cleanup: what was left of removed features, dead code, duplicates
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for a maintainability review, then for its first two phases)
- **Removed, unused since their features left:** Tags and Later (D-092): their commands (`tags_list`, `tag_rename`, `tag_delete`, `item_tags_set`, `later_set`), the selection's tag operations, tags in the search index (its column stays, empty), in "Because you liked" and in the detailed view's lines, Home's Later row and the item's Later flag, and their empty tables (migration 0033, schema 33; the migrations of D-029's era still write to them on their way up). Cataloging a physical item (`item_create`, `version_save`, `version_delete`). The library query's smart-list filters (tag, years, added within, rating, Later; progress stays for Surprise me). Arcade's collections reordering (never offered). Favorites as an Arcade view (rules saved with it still mean Favorites).
- **Removed from the interface:** nine exports nothing used (an older collection mover, a controller shortcut hook, physical formats and conditions, creator roles, an aspect helper and others), eight API calls nothing made, about 475 lines of CSS for screens that are gone (the old Now playing panel, the tag editor and Tags page, smart lists, the old Arcade setup, Big Picture's old track list, an old achievements list).
- **One of each:** the games' Completed and Favorite badges (`GameMarks`, for Arcade, Home and Big Picture); one track-length format (the music lists' own is gone; an hour-long track now reads 1:15:00); the shared plural helper; one summary for Look for games. In the core: `tools::wide`, `tools::base64` and `tools::find_on_path` (each written up to six times before), Linux's `home` and Flatpak check, the activity and top-artists queries shared by the statistics, your year and your week.
- **Nothing a user does changes** beyond the hour-long tracks' format. Kept for a next step (done in D-173): the Phase 0 video lab (Settings › Developer), the large files' split, caching the stores' state for Arcade's panel.

### D-170 · Title is Arcade's default sort again
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for Title back as the default)
- Title is first in Arcade's Sort menu and the default again; Console stays in the menu (still centering each console's games). A copy that D-169 had moved from Title to Console goes back to Title once; a sort chosen after that is kept.

### D-169 · Arcade's defaults and touches: All games, Console first, Completed, badges below, Other PC, every console's name, default covers
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for each)
- **All games:** a view of its own, first, and the one Arcade opens on; Settings › Arcade › "All games" view switches it off (as does its row in the views' list). It replaces the "combine PC games and ROM games" switch: a copy that had it on keeps one All games view, PC games and ROM games hidden.
- **Console sort first:** first in the Sort menu and the default (Title again since D-170); its games centered under each heading, as the other sorts' are. A copy saved before still on the old default view (All PC games) moves to All games once.
- **Completed, a default collection:** after Favorites, always there, never renamed or deleted, holding the games marked as completed; in Add to collection (checking it marks the game as completed) and in Big Picture; Take out of collection marks them not completed.
- **Favorite and Completed badges at the bottom right** of the box, clear of the console's or launcher's badge at the top; they step aside while the play button shows there.
- **Other PC:** the view of games added by their program, before "Others".
- **Every console's name** in Emulators & folders: a little smaller, and sliding to show the rest when it still doesn't fit.
- **Default covers:** a song (or video) without a cover shows Digitify's own on the system's media card (sound waves, or a play sign, white on a blue tile, drawn once into the settings' cache), so the card never keeps the one before; in the Now playing queue, a song without a cover shows the same sound waves as the title bar's player.
- **Epic Games' hours: not possible.** Epic's launcher doesn't keep play time on the computer (it asks Epic's servers when its library opens); reading it would mean signing in to the player's Epic account, which Digitify doesn't do.

### D-168 · The cover on the system's "now playing" card, and one card only
- **Date:** 2026-11-21 · **Approved by:** project owner (chose "media keys and Windows' media controls" from a list; they were already there since D-058, so this adds what was missing)
- **The cover and length:** the song playing shows its cover (from the library's artwork) and its length on Windows' media card and Linux's MPRIS. Videos keep their title.
- **One card:** the bundled mpv (Windows) put up a "now playing" card of its own beside Digitify's, which could take the media keys and do nothing with them. Its own media controls are now off (`--media-controls=no`, music and videos), so Digitify's card, which works for both, is the only one.

### D-167 · Steam's hours in Arcade
- **Date:** 2026-11-21 · **Approved by:** project owner (chose this idea from a list)
- **Read, never changed:** Steam keeps each game's play time in the account's `userdata/<account>/config/localconfig.vdf` (`Playtime`, in minutes, under `Software/Valve/Steam/apps/<app id>`); Digitify reads the one Steam wrote last.
- **Shown first:** Emulators & folders › Launchers, on Steam's row, **Steam's hours…**: how much more time and over how many games, each game's time in Digitify → on Steam. Nothing changes until **Use Steam's hours**.
- **Brought in:** each Steam game whose time on Steam is more than Digitify counts gets the difference as time played elsewhere, so its total matches Steam's; a game where Digitify counts more keeps its time. Done again later, it adds only what Steam has counted since. The time has no days, so it counts in the games' totals, not in the statistics by day.

### D-166 · Favorite and Completed, the same badge
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for them to match and line up)
- A favorite's heart is now a round badge like Completed's seal: both 24 px (30 px in Big Picture), at the same height at the top right of the box, 6 px apart; pink with a white heart, green with a white check.

### D-165 · The window never moves up
- **Date:** 2026-11-21 · **Approved by:** project owner (reported Surprise me pushing the whole app up, its top cut off)
- **The cause:** bringing the chosen game's box into the middle asked every container around it to scroll, the window's own included; with Frutiger Aero's bubbles reaching past the window's edges, it had room to, and moved up.
- **Now:** only the page scrolls to bring the box into the middle, and only the views' row scrolls sideways to show the chosen view; and the window's outer containers can't be scrolled at all (`overflow: clip`), so nothing can push the app up again.

### D-164 · Your week on Home, saved as a picture
- **Date:** 2026-11-21 · **Approved by:** project owner (chose this idea from a list)
- **On Home:** one line above the statistics, **This week**: the last seven days' time (today included) and the activities with the most, plus things finished, and a **Your week** button. Nothing recorded yet says so on the line, with no button; in Big Picture the line shows alone.
- **Your week:** the time over how many days, and how it compares with the seven days before ("+40 % on the week before", "2.5× the week before", "about the same"; nothing when the week before had under 10 minutes), the seven days as bars, the time per activity, games played, things read, watched or listened to, tracks played, finished and added, and the most played games, most time with and most played artists. From this library's own records (`week_review`).
- **Save as image:** a 1600 × 900 picture (the total and how it compares, the time per activity, the seven days, the week's most played game, most time with and most played artist, your name, "Made with Digitify"), drawn on this computer and saved where you choose.
- **A fix found on the way:** saving a picture needs Windows' save dialog, which Digitify wasn't allowed to open (`dialog:allow-save` was missing), so the profile's **Share as image** (D-149) couldn't save either; both save now.

### D-163 · Surprise me
- **Date:** 2026-11-21 · **Approved by:** project owner (chose this idea from a list)
- **In Arcade:** **Surprise me**, beside Select, picks a game from what's shown (the view, collection or search), one not completed first and never the one it just picked; its panel opens and its box is brought into sight with a glow for a moment. Nothing starts by itself.
- **In the Library:** **Surprise me**, beside Select, picks something from the view: not started or under way first (finished only when nothing else is left), never the one just picked, and opens its page. Not on a view of collections.

### D-162 · Keywords for several games at once
- **Date:** 2026-11-21 · **Approved by:** project owner (chose this idea from a list)
- **In the selection bar:** **Keywords** opens a little menu: a field to add one (or several, with commas) to all the selected games, and the keywords they have, with how many have each ("all", "2 games") and **Take out** for each. Each game keeps its other keywords (`arcade_change_keywords`).

### D-161 · The views' arrows don't show even for a moment when everything fits
- **Date:** 2026-11-21 · **Approved by:** project owner (reported the arrow still showing for about a second after going from GameCube or Wii to another view)
- **Now:** besides being measured after every change (D-159), the views are measured again every frame for a moment after any change, so whatever settles late is caught at once; and an arrow appears 90 ms after it's wanted while it hides at once, so a frame measured wrong never shows. (A scroll timeline in CSS was tried and left out: the web view keeps its last state when the row stops overflowing.)

### D-160 · Keywords of your own on Arcade's games
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for keywords per game, found by the search and by dynamic collections)
- **In a game's panel:** **Keywords**, under Your review: little chips with × to take one out, and a field where Enter or a comma adds one (several at once with commas; Backspace in the empty field takes the last out). Trimmed, without repeats whatever their case, up to 40 of up to 40 characters. Kept in `arcade_games.keywords` (a JSON list; schema 32).
- **Found by them:** Arcade's Find a game, the title bar's search (Arcade's games) and the command palette match a game's keywords as they match its name. A dynamic collection's words ("The name or keywords have", "…don't have") match them too, so a game whose name lacks a word joins the collection by a keyword.

### D-159 · The views' arrows never stay on when everything fits
- **Date:** 2026-11-21 · **Approved by:** project owner (reported an arrow left on, and doing nothing, after going from GameCube or Wii to another view, until leaving Arcade and coming back)
- **Now:** whether the views overflow is measured again after every change to them, not only when their row is resized: a view's name changing ("Nintendo · GameCube" back to "Nintendo"), a view's button changing size, the tools moving to or from their line, the window changing. An arrow only shows while there's more that way.

### D-158 · Arcade's views use the room there is before showing arrows
- **Date:** 2026-11-21 · **Approved by:** project owner (reported the views' arrows showing with room left on the line)
- **The cause:** Find, Size, Select and Sort started from a set 800 px, more than they need, so the views stopped short (about 900 px at 1920) behind their arrows while space sat empty before Sort.
- **Now:** the views come first at their full width. When they and the tools don't fit on one line, the tools (Find, Size, Select, Sort) go to the line under them, Sort at its end, so the views show whole; arrows show only when the views don't fit even on a line of their own. When both fit, they share the line. A view's name changing (a maker's console chosen, "Nintendo · GameCube") is laid out again the same way.

### D-157 · Emulators & folders closes when another button is used
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for it to close instead of staying open)
- **Now:** with Emulators & folders open in Arcade, using anything outside it closes it: a button, a link, a field, a dropdown (the makers' consoles, Sort) and its options, by mouse or by keyboard (Enter, Space). Its own button still opens and closes it; what's inside it, and menus or dialogs it opens, keep it open; a click on empty space doesn't close it.
- **When:** what was pressed is seen as it's pressed (a dropdown opens then), and it closes as the pointer is let go: closing sooner moved the page up under the dropdown just opened, so letting go chose one of its options by itself.

### D-156 · A game's cover whole in its panel
- **Date:** 2026-11-21 · **Approved by:** project owner (reported the cover cut at the top of a game's panel)
- **The cause:** the panel is a column that scrolls; when its contents were taller than the window (a note, several facts), the cover's box was squeezed shorter and its picture cut. Its box was also capped at 340 px high, which cut 20 px off a 2 : 3 cover.
- **Now:** the cover's box is never squeezed (the panel scrolls instead), and a cover whose shape would make it taller than 340 px is shown narrower instead of cut.

### D-155 · Java Edition says how to start Minecraft straight away
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for Java Edition to start directly; agreed to this note when that isn't possible)
- **Why not directly:** Mojang's Minecraft Launcher has no way to be asked to start the game (its options open it; Quick Play's are the game's own). Starting Java without it needs the player's signed-in Microsoft account: Digitify would have to ask for it or read the launcher's encrypted sign-in, which it won't do (D-037: stores are only read), and an offline start isn't a legitimate way to play an account's game.
- **The note:** Minecraft: Java Edition's panel says, under Play, that Play opens the Minecraft Launcher, and that Prism Launcher (signed in there once) has each of its instances show in Arcade and start directly (D-153).

### D-154 · Minecraft's games in the Xbox view
- **Date:** 2026-11-21 · **Approved by:** project owner (asked: Minecraft counts as Xbox games; sorted by console, the Xbox view shows Xbox's games and Minecraft's)
- **On Windows:** Minecraft has no view of its own; its games (Java Edition, Bedrock, the Prism Launcher and MultiMC instances) are in the **Xbox** view, which shows once either has a game. Sorted by console, the Xbox view has an **Xbox** heading and a **Minecraft** heading under it; in the PC games and All views Minecraft comes right after Xbox. Its badge, its row in Launchers and collections by the Xbox view include them.
- **On Linux,** which has no Xbox view, Minecraft keeps a view of its own.

### D-153 · Minecraft in Arcade: Java Edition, Bedrock and each Prism Launcher or MultiMC instance
- **Date:** 2026-11-21 · **Approved by:** project owner (asked for Minecraft Java; chose the official launcher plus Prism Launcher and MultiMC, Bedrock too, and a Minecraft launcher of its own with a grass block)
- **A launcher of its own:** **Minecraft** in Emulators & folders › Launchers, a Minecraft view (on Windows, the Xbox view since D-154) and a green badge with a grass block drawn by Digitify (no maker's mark), on Windows and Linux. Only read, like the other stores (D-037); nothing of Minecraft's is changed.
- **Minecraft: Java Edition:** Mojang's Minecraft Launcher, from the Xbox app's game folders, the Microsoft Store (its installed package, `Microsoft.4297127D64EC6`, read from the registry) or the older installer (`MinecraftLauncher.exe`); on Linux `minecraft-launcher` or its Flatpak. Starting it opens the launcher, where Play starts the game as always (signing in stays the launcher's). Its time counts while its Java runs from the launcher's data (the package's folder, or `~/.minecraft`).
- **Minecraft for Windows (Bedrock):** from the Xbox app's game folders or the Microsoft Store (`Microsoft.MinecraftUWP`), started as the app it is. Neither is listed under Xbox any more.
- **Prism Launcher and MultiMC:** each instance is a game ("Minecraft: Fabulously Optimized", its own name when it says Minecraft), started directly (`--launch <instance>`), from the instances folder their settings name. Prism Launcher installed (its uninstall entry, its usual folder, Scoop, portable beside its program) or on Linux in the PATH or as a Flatpak; MultiMC in a `MultiMC` folder in the usual places on Windows, or `~/.local/share/multimc` on Linux. A new Prism instance shows by itself. The time counts while Java plays the instance (its command line names the instance's folder; on Windows only Java's command line is read for this).
- **Covers:** by the edition's name (an instance is Java Edition): the Microsoft Store, LaunchBox and SteamGridDB, as for other PC games; the package's own square logo only when none is found.
- **Manual:** Arcade's PC stores name Minecraft (edition 3).

### D-152 · Arcade stays quick: removing a folder and Look for games no longer wait
- **Date:** 2026-11-20 · **Approved by:** project owner (a tester's report: removing a game folder took over a minute, Look for games never seemed to finish; "the app should run quickly, without freezing")
- **The cause:** every time Arcade looked at its launchers (each refresh of Emulators & folders, so after removing or adding a folder, and every Look for games) it started Windows' `reg.exe` several times to read the programs installed (Ubisoft Connect, the EA app, Battle.net, GOG). Each start took seconds (5 s in all here, far more on a computer with many programs or an antivirus that checks each one).
- **Read directly:** the registry is now read through Windows itself (`src-tauri/src/arcade/registry.rs`, read-only), in the same text `reg query` gave, so what each launcher reads is unchanged. Here: Arcade's refresh 5–6 s → 0.12 s; Look for games 5.7 s → 0.13 s; removing a folder (with its refresh) 0.12 s.
- **Only this computer's drives:** the Xbox app's game folders were looked for on every letter from C: to Z:, every 20 seconds too; a network drive that's offline makes each look wait for it, a disc drive spins up. Now only the computer's disks and plugged-in USB drives (a card reader only with a card in it).
- **Emulators' icons once:** an emulator whose icon Windows couldn't read had Windows PowerShell started again on every refresh; it's now tried once (until the program is updated), its initials shown instead.
- **Windows' own folders skipped:** Look for games no longer goes through a drive's recycle bin (`$RECYCLE.BIN` and other `$` folders) or `System Volume Information`.

### D-151 · No line under the profile's banner, no faded ends on sliding names
- **Date:** 2026-11-20 · **Approved by:** project owner (asked for both)
- **The profile's banner:** while the page arrived, the banner's picture showed its last row as a line (or a gap) at its bottom: its layers moved a pixel apart during the entrance. The picture now stops 12 px short of the banner's bottom, which is plain panel, its shade turns solid panel colour before the bottom (on its own layer, under the name and picture), so nothing of the picture can show there.
- **Sliding names have sharp ends:** a name sliding to show the rest (cards, Arcade, Home, Big Picture, the profile, the players) no longer fades its first and last letters; the text is simply cut at the edges. Scrolling rows' fades (Arcade's views, the carousel) stay.

### D-150 · The manual's own cover, Performance mode, framed profile pictures, sliding names, Aero's moving bubbles
- **Date:** 2026-11-20 · **Approved by:** project owner (asked for each; the name Performance mode and frames with a shape and a ring chosen by the owner)
- **The manual's cover:** a book-shaped (2 : 3) cover of its own, made with the manual (`docs/manual/cover.html` → `Digitify-Manual-cover.png`, 1200 × 1800, the app's font inlined), put on the manual's item, so Books shows it whole instead of a cut wide page; the item keeps its shape. The manual's edition is now 2, so libraries take the new one.
- **Performance mode:** "Light mode for slower computers" is now **Performance mode for slower computers** (and "Turn performance mode on by itself", and its notice), so it isn't mistaken for the light theme.
- **Framed profile pictures:** the picture and the banner are kept whole (no bigger than 1200 and 2400 px) and each has a view: **Adjust…** drags it to choose what's in the middle and zooms it in (slider or wheel, 1 to 4 times), with Reset. The picture's **frame**: a circle, a rounded square or a hexagon, with a turning rainbow ring (flowing on the other shapes), the accent, gold, or no ring. The page, Big Picture, the title bar and the share card all show them so. A profile saved before reads with the defaults.
- **Use a cover** shows each cover whole, all at one height.
- **Sliding names:** a name too long for its card ends in "…" and slides to show the rest while the card is pointed at, has the keyboard, or is Big Picture's selection: Library's cards (everywhere they appear), Arcade's games, Home's games, collections' cards and Big Picture's tiles and collections. The profile's Most played and Completed: each item as wide as its cover, a long name sliding by itself, so items no longer spread apart.
- **Profile banner:** no line under it while the page arrives (its shade reaches past the bottom, its drift on a layer of its own).
- **Frutiger Aero:** the slider's and switches' knobs are solid glass (the track showed through them), and the bubbles float slowly in two layers at their own pace (still with motion off or in performance mode).

### D-149 · Collections on their own screen, Favorites as a collection, sort by console, Completed, no smart lists, Big Picture's collections, a personal profile, Frutiger Aero and Minimal, the built-in manual
- **Date:** 2026-11-20 · **Approved by:** project owner (asked for each; Favorites in Arcade only, the profile's avatar in the title bar, a designed PDF manual, and both new styles in light and dark chosen by the owner)
- **Arcade's Collections is a place, not a switch:** the Collections button opens the collections' own screen (in the address: `/arcade?board=collections`, one collection `?collection=<id>`), which has a Back to all games; a collection's bar has a Back to the collections. Pressing Collections again doesn't toggle back.
- **Favorites is a collection:** Arcade's first collection, always there and never deleted or renamed ("Default"); its games are the favorite ones. It's gone from Arcade's views (and from Settings › Arcade's view list; a saved Favorites view falls back to the first). A game's Collections menu ticks Favorites like any collection; inside Favorites, Take out of collection unfavorites. Library's Favorites tabs stay as they are.
- **Sort by Console:** Arcade's new sort groups the games by console and launcher, in the views' order (Settings › Arcade), each group under a heading with its symbol, name, count and a line across; under headings the games start at the left. In Big Picture too.
- **Mark as completed:** a game's panel has Mark as completed (and when it was, in its facts); selected games, Completed › Mark as completed / Not completed. A completed game's box wears a green seal (Arcade, Home, Big Picture). Dynamic collections filter by Completed / Not completed. Kept in the library (schema 31: `arcade_games.completed_at`).
- **Epic's covers fill their boxes:** a PC game's box takes its store's cover shape: Epic Games and Heroic 3 : 4 (Epic's covers are 1050 × 1400), GOG 0.71, Steam and the rest 2 : 3, so Epic's covers no longer show with bands.
- **Library's collection window** centers its items instead of lining them up against the left.
- **Smart lists are gone** from Library: their page, their Library pill, the command palette's entries and the core's commands; their saved rules and orders are removed with the library's upgrade (the library is backed up first). Library's collections and Arcade's dynamic collections do their job.
- **Big Picture's collections:** Library has a Collections tab (every category's collections as big cards; Music has playlists) and Arcade a Collections tab first (Favorites and yours, dynamic ones marked); one opens its items or games; Back returns.
- **A personal profile:** your picture in the title bar (beside Downloads) opens `/profile`: a banner and a picture of your choosing (a picture of yours, or a cover from your games or library, cut to shape), your name and a line about you, then your figures counting up (items in the library, games, hours played, games completed, achievements, best streak), this year's time per activity, your library by category, most played artists, most played and completed games, and your achievements, arriving with gentle motion (none with motion off or in light mode). Kept on this computer beside the settings (`<config>/profile`), no account. **Share as image** draws a 1600 × 900 card (banner, picture, name, line, four figures, most played covers, this year's bars, "Made with Digitify" and the date) on a canvas in the app; Save PNG (where you choose) or Copy. In Big Picture, your picture in the top bar opens your profile.
- **Two new styles,** each in light and dark: **Frutiger Aero** (a bright sky over aqua with glass bubbles, frosted glass panels, glossy aqua buttons with a lit top half, Segoe UI where there is one) and **Minimal** (calm and flat like a game launcher: neutral greys, one accent, no gloss or glow, small corners, a flat title bar, Inter). Every style was checked on Home, Library, Arcade, an item, Settings and the profile in both themes; Minimal's switches show their knob, Aero's glass turns solid in light mode.
- **The built-in manual:** "Digitify Manual", a designed 15-page PDF (landscape, for the screen) explaining every feature in plain words, comes with Digitify and is put in Library › Books the first time a library opens. It can be read, marked, moved or deleted; deleted, it stays gone until Books › Add › Digitify Manual brings it back. A newer Digitify with a newer manual replaces the library's copy in place (it keeps its marks). Its source is `docs/manual/manual.html`, built with `npm run manual` (the app's own icons and font, printed by Edge or Chrome); its edition is `manual.rs`'s `VERSION`. It is updated with every feature added, changed or removed.

### D-148 · Arcade's collections, covers by any of their words, badge styles, box shapes per console, an emulator for one game
- **Date:** 2026-11-20 · **Approved by:** project owner (asked for each; one Collections button, the dynamic filters and whole covers chosen by the owner)
- **Collections, as in Steam's library:** one Collections button beside Emulators & folders shows them as cards (up to four of their covers, their name, how many games, "Dynamic" on dynamic ones), with New collection and New dynamic collection; a card's menu renames, edits filters or deletes it (its games stay). A collection opens its games in Arcade's grid, with its bar (Back to Collections, name, count, Rename or Edit filters, Delete) where the console views are, and the same Find, Size, Select and Sort. Games go into collections of your own from a game's panel (Collections: each ticked when the game is in it) or several selected (Add to collection); inside one, Take out of collection. A game can be in several; a game leaving Arcade leaves them. Kept in the library (schema 30).
- **Dynamic collections** keep filters, not games: words the name has (all or any; apart by spaces or commas, "a phrase" in quotes; capitals and accents don't matter), words it doesn't have, consoles and launchers (any of those chosen), played or never played, favorites only, your rating at least. The editor counts the games that match as you change them; the collection fills and empties by itself as games come and go.
- **Covers by any of their words:** Find covers' search no longer needs the exact name. Besides the exact lookups, it finds the games with any of its words (whole words first, then most words, the very name, a US box): in LaunchBox's database (their names and other names), in libretro-thumbnails (every box of the console, from GitHub's list of its files, kept a month on this computer), and less strictly in Nintendo's store and the Microsoft Store; Steam's search gives a few more. Up to 30 covers show, each saying which game it's of.
- **Badges:** Settings › Arcade › Games' badges: the console's or store's logo and name (as before), the logo alone (the name where there's no logo), or no badge; on Arcade's tiles, Home's games and Big Picture.
- **Box shapes per console:** measured on libretro-thumbnails' boxes (US, Europe, Japan, about 14 each): Nintendo DS (0.90 → 1.12) and 3DS (0.88 → 1.13) were wrong, their boxes being wider than tall; NES 0.70, Super Nintendo 1.41, Sega CD 0.60 (US long boxes), Master System and Game Gear 0.71, Saturn 0.63, PlayStation 2, Xbox and Xbox 360 0.71, Atari 2600 0.73. The rest matched (GameCube, Wii, Wii U 0.71; Nintendo 64 1.38; PlayStation 1.0; PlayStation 3 0.86; PSP 0.58; Switch 0.62; Genesis 0.70; Game Boys, PC Engine, Dreamcast 1.0).
- **Whole covers:** a cover of another shape than its console's box (another region's: a Japanese Nintendo 64 box is tall; a store's square art) shows whole inside it, over a blur of itself, never cut; one within 6% of the box's shape fills it.
- **An emulator for one game:** an emulated game's panel has Plays in: its console's emulator (as chosen in Emulators & folders › Consoles) or any emulator found that plays that console, for this game alone. If the one chosen isn't found anymore, Play says so instead of using another.
- **Also fixed:** Escape in a game panel's menus or dialogs closed the whole panel; now it closes only them.

### D-147 · Dark by default; covers found by a game's other names
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for both)
- **Dark by default:** a first start is dark (it was light, D-016). A theme already chosen stays. The page is dark before the settings load too, so a dark start never flashes light; light and System are in Settings › Appearance as before.
- **A game's other names:** Animal Forest (Nintendo 64) got no cover by its name: libretro-thumbnails has it only as "Doubutsu no Mori (Japan)". LaunchBox's database knows most games' other names, so the names it finds a game by (up to three, "A: B" written "A - B" as libretro does) are now tried in libretro-thumbnails and RetroArch's thumbnails too: "Animal Forest" found libretro's box beside LaunchBox's five. Without LaunchBox's database, typing the original name ("Doubutsu no Mori") finds libretro's.
- **When nothing is found** and LaunchBox's database isn't downloaded, the cover picker says it knows games' other names and where to download it (Settings › Arcade).

### D-146 · Covers by another name, a corner video that never shows the desktop, playlists a section at a time, Look for games with the folders
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for each; section size and the collection switch chosen by the owner)
- **Find covers takes another name:** the cover picker has a search box holding the game's name; change it (the full or original title, with or without its region) and Search looks for covers under that name, in every place Arcade looks by name (libretro, LaunchBox, Nintendo's store, the Microsoft Store, Steam, SteamGridDB). A search's covers always show, even one alone. A name typed with its region, like "(USA, Europe)", is tried as it is.
- **The corner video never shows the desktop:** on Windows the page has a hole where the video plays, and the picture (mpv's window, under the page) moves only once Digitify asks. The hole used to move at once, ahead of the picture, so a quick drag showed the desktop through it for a moment. Now the hole opens only where the picture surely is: while it's moving, over where it was and where it's going both; at its new place once it's there. Where the picture hasn't arrived, the frame is black.
- **A playlist a section at a time:** a link's list (a playlist, a channel, an album) shows 25 at a time; a Section menu picks which 25 (saying how many of each are already in the library), the first one with something new chosen and only its new entries ticked. Nothing brings in more than a section at once; for the next, come back with the same link.
- **Into a collection or a playlist:** a playlist's videos go into a collection in Videos, its songs into a Digitify playlist, named after it (editable), with a switch to turn it off (on by default). If one with that name is already there (any case), they join it: a playlist's later sections add to it after what it holds, in their original order, and videos already in Videos without a collection go in too (none is taken from another collection).
- **Look for games moved:** from Arcade's page to Emulators & folders › Folders & covers, beside the folders it looks in (also in Settings › Arcade). Arcade still looks by itself on the first visit; while it does, the page says "Looking for games…".
- **Also fixed:** a link's list of videos was squeezed to one line when the download options were open; the dialog scrolls instead.

### D-145 · Twelve refinements: symbols, counts, the title bar, players, Big Picture's queue, the corner video
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for each)
- **PC games' badge** has a symbol too: a monitor for a PC game without a store (one added by its .exe), as store games show their store's.
- **Counts in a box:** Library's and Arcade's sections (and Search's filter) show how many each holds in a small box of its own, so the number isn't read as part of the name.
- **The title bar's Home / Library / Arcade** slide their highlight to the chosen one, as Library's sections do.
- **Downloads and imports** moved from Home to the title bar, left of Settings (beside Big Picture), reachable from every screen.
- **Book from images, one per category:** Books' Add has "Book from images…", Comics' "Comic from images…", Manga's "Manga from images…"; each makes its item in that category (the category field is gone).
- **Music:** every Music tab has Add where the Tracks tab has it; on Playlists, "New playlist" sits left of Add (it was above the playlists).
- **New collection** shows only on a category's Collections tab, in the same place.
- **Players' names scroll:** the video player's, the readers', the photo viewer's, the corner video's and the music players' names and details are one line that slides to show the rest when long, never "…".
- **Nothing moves:** an item's previous and next stay in place from item to item (pages keep their scrollbar's room, the count its width); the music player's buttons stay put from song to song (title and artist are one scrolling line each), in the app and in Big Picture. The music player's cover backdrop no longer makes its page scroll sideways.
- **Big Picture's queue:** a song played from Big Picture's Library (or Search) queues the songs after it in that list, as the regular app does (D-091).
- **A song without a cover** shows the audio symbol in the title bar's player (and Big Picture's), not its first letters.
- **The corner video moves:** dragged by its bar, it follows the mouse and settles in the nearest of the four corners when let go (the top ones below the title bar), and stays there next time.

### D-144 · Whole selections and tidy cards
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for the selection's glow uncut, and for other visual glitches to be fixed)
- **Big Picture's selection is whole:** a row that scrolls sideways (Home's categories and rows) cut a selected tile's ring, glow, lift and shadow at its edges; rows now keep room for them on every side (without moving the tiles), the screen scrolls a selection near its top or bottom in with room to spare, and the music queue's list has room for a selected song's ring.
- **The ring over a service's color:** an online item's colored border (YouTube's red…) covered Big Picture's selection ring; selected, that border steps inside the cover so the ring shows.
- **Achievements:** the cards of a row start at the same height (a gap meant for stacked panels pushed all but the first down), in the app and in Big Picture.
- **Nothing playing:** Big Picture's empty music screen keeps its icon and words together, and both music screens speak of songs and playlists (there are no albums since D-027).

### D-143 · Nothing seems stuck: Working…, a way out of a failed screen, and fixes
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for the fixes and for an indicator wherever something takes a moment)
- **Big Picture's crash fixed** ("l is not a function", with no way back): in newer WebView2 (Edge 157) `scrollTo` returns a promise, and the music screen's effect returned it, so leaving the screen (to Search, with songs queued) called the promise as its clean-up. That effect no longer returns anything; no other effect or ref returned such a value.
- **A failed screen has a way out:** instead of the router's bare "Something went wrong!", a screen that fails says so, with its reason, and offers **Back** and **Home** (Esc and the controller's B go back, Menu goes Home), in the app and in Big Picture.
- **Working…:** anything asked of the core that takes more than half a second shows a small pill at the bottom, in the app and Big Picture, saying what's being done ("Looking for games and emulators…" while setting, adding or setting aside an emulator or a folder, "Saving the picture…", "Removing…", "Backing up…", "Checking the library…", "Adding to the queue…"…), so nothing looks frozen. Reads that draw their own placeholders, saves that run by themselves and actions with their own progress (looking a link up, a cover picker, downloads) stay quiet. Every command that runs on the main thread was checked: each is quick.
- **The online player's Back** is every page's Back (D-138): it returns to where it was opened from, so the item's page no longer sends you forward to the player again.
- **Where it came from, after Play:** "Open on YouTube" (or the site) comes after Play on an item's page, for downloaded items as for online ones.

### D-142 · Previous and next go round; Play opens the music player
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for both)
- An item's previous and next (D-138) go round too, as the video player's do (D-140): past the last item to the first, and before the first to the last.
- Every Play that starts music opens the music player's screen, as Big Picture does: a song's page, a song's play button or double-click in a list, Music's Play and Shuffle, a playlist's Play. Its Back returns to where Play was pressed. Pausing or resuming the song already playing stays where you are.

### D-141 · Back keeps the video playing
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it, with a setting to keep them apart)
- The video player's Back (and Esc, once menus and full screen are closed) leaves the video playing in the corner (D-053) while you browse, instead of closing it; it's closed from the corner. **Settings › Library › Watching › Back keeps the video playing**, on by default: turned off, Back closes the video, and "Keep watching in a corner" sits right beside Back (it was at the other end of the bar). A disc, full screen, Big Picture or a video that has ended just close.

### D-140 · The player's previous and next pass online videos and go round
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it)
- Outside a series, the video player's previous and next (D-091) step through the videos with a file in the view it was opened from, so an online video (which plays in its service's player, not here) is passed by instead of showing "This can't be played". Past the last video they go round to the first, and before the first to the last.

### D-139 · One height in a collection's window
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it)
- A collection's window (D-090) gives every card one cover height, as the category's grid does, so a wide video beside a tall one is as tall, not smaller (they were one width before).

### D-138 · A page's own Back, and an item's previous and next
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it; chose the arrows beside Back, and turning off the mouse's side buttons and Alt+←/→ too)
- **No back or forward in the title bar** (D-026's arrows are gone), and the mouse's side buttons and Alt+←/→ don't go back or forward either. Every page past Home, Library and Arcade has its own **Back**, in the same place at its top, as the music player's screen had: an item's page, Search, Settings, Achievements, Discs, the library check, a smart list and the music player. It returns to the screen the page was opened from, or (when it was the first one shown) to its natural place (an item's category, Settings, the smart lists, Home). Players and readers keep their round one; a collection's window keeps its close button.
- **An item's previous and next:** on an item's page, opposite Back, "‹ 3 of 24 ›" steps through the view it was opened from (its category or collection, filter and sort), in its order; ← and → too, when not typing. Stepping doesn't pile up: Back still returns to the list. (Since D-142 they go round at the ends.) An item opened from Home or anywhere without a list shows no arrows.

### D-137 · Downloads and imports, with their history
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for a Home button with the downloads and imports, current and past, and clearing them; chose links and file imports, kept across restarts)
- **Home's button** (a download arrow, with how many are running; in the title bar since D-145) opens **Downloads and imports**: what's coming in now (link downloads with their progress and cancel, file imports with theirs), then the history, newest first: each entry imported from a link (its service, downloaded or saved online, already in the library, failed with why, cancelled) and each import of files and folders (where it went; how many were added, already there, left out, failed), with when it ended. A line opens the item it made; a failed or cancelled link entry can be tried again from there, even after a restart. **Clear history** empties it (and the import queue's finished lines); the library isn't touched.
- **Kept** in the library's database (schema 29, `import_history`), up to the last 2,000. A watched folder's look that brought nothing new isn't kept.

### D-136 · A downloaded copy is a file like any other
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it; chose keeping "Open on …")
- Something downloaded from a link wears no service tag, colored border or "From … · Available offline" note, in any view, on its page or in Big Picture: it looks like any file added by hand. Its page keeps "Open on YouTube" (or the site it came from), after Play (D-143). Online items keep their tag, border and "Online, needs a connection". Where it came from stays recorded, so the same thing isn't downloaded twice.

### D-135 · Videos into Movies & Series
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it; chose movie or series)
- **Movies & Series › Add › From Videos…** lists the videos in Videos that have a file (online ones have none to watch), with a search. Picked ones become **each a movie**, or together **a series' episodes**: a new series (named there) or one already in Movies & Series, in a season (a series' last one by default), numbered on from that season's last episode, in an order set with up and down arrows. A movie keeps its details, favorite mark and tags, and takes Movies & Series' vertical cover; episodes take their video's title and length, the video items go, and a new series takes the first one's picture as its cover. Files stay where they are. This is the one way across categories (D-126), and only from Videos to Movies & Series.

### D-134 · Music's link menu and Videos' apart
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for it)
- **From a link…** opens a menu of its own for music (in Music, or any music category) and for videos (in Videos), from the category's Add or Home's Add › the category, and the command palette has one of each. Each says what it takes before a link is pasted: music, songs, albums and playlists from YouTube Music, YouTube (the sound), SoundCloud, Bandcamp, Mixcloud, the Internet Archive and the other sites yt-dlp knows, Spotify saved online, and direct links to audio files; videos, videos, playlists and channels from YouTube, Twitch (past broadcasts), Dailymotion, the Internet Archive, Bilibili, Vimeo (videos that don't ask to sign in) and the others, live streams saved online, and direct links to video files. (These sites were each checked to work without signing in; TikTok, Reddit and X often refuse or ask to sign in, so they aren't named.)
- **The menu decides what comes in:** the music menu downloads sound (into the category it was opened from) and the videos menu video (into Videos), so the "Download as" choice is gone; music in the videos menu (Spotify, SoundCloud, an audio file) and a video file in the music menu are shown as not taken, with where to add them. Videos from links can't go to Movies & Series (the core refuses it); a video goes there from Videos (D-135).

### D-133 · Downloads from YouTube and other sites, with yt-dlp
- **Date:** 2026-11-19 · **Approved by:** project owner (decided that Digitify downloads from YouTube, changing D-028; chose yt-dlp and Deno inside the installers, Deno as yt-dlp's JavaScript engine, picking quality and format, downloading items saved online, listing playlists without a key, and other sites too)
- **What:** Import from URL downloads videos and songs from YouTube, YouTube Music, SoundCloud and the other sites yt-dlp knows (Vimeo, Twitch, Dailymotion, Bandcamp…) as files in the library folder (`<Category>\Downloads`) that play offline like any other. Spotify stays online only: its media is DRM-protected (D-007). Live streams are saved as online items until they're over. Digitify never signs in anywhere: what needs a sign-in (age-restricted, members-only, private) says so. yt-dlp is asked only about sites it knows by name, never to guess at any web page.
- **Choices** (in Import from URL, remembered): download as video, or the sound alone into Music (since D-134 the menu decides: music's downloads sound, Videos' video); the video's quality (Best, 4K, 1440p, 1080p, 720p or 480p: the tallest up to it, or a smaller one when that's all there is) and format (MKV keeps the best picture and sound; MP4 plays on more devices); the sound as MP3 (LAME V0, about 245 kbps), M4A (AAC, kept as the site sends it when it can) or the original (usually Opus). The site's picture becomes the cover; songs carry it inside, with their title and artist.
- **A video and its sound are two items:** the same YouTube video can be in Videos and, as sound, in Music. The same one again, as the same kind, is "Already in your library".
- **Items saved online can be downloaded:** "Download" on an online item's page and in the selection bar (not Spotify's songs, nor a playlist kept as one link), as video or as sound. The download takes the online item's place, keeping its favorite mark, tags and collection, and its page moves on to the new item.
- **Playlists and channels without a key:** yt-dlp lists a YouTube playlist's or channel's videos (up to 500) and a SoundCloud set's tracks without keys. With a YouTube key, YouTube's API lists playlists as before; with SoundCloud keys, a track its uploader allows is still downloaded as the original file.
- **The programs:** yt-dlp's official build (2026.10.26; Unlicense, carrying its own Python and libraries) and Deno 2.9.8 (MIT), which runs the JavaScript yt-dlp needs for YouTube, ship inside the Windows installer, the `.deb` and the AppImage, pinned and hash-checked by `fetch-deps`; FFmpeg joins picture and sound and makes the MP3s. "Update yt-dlp" in Settings › Online services downloads its newest release from GitHub, checked against the release's SHA-256 list, into the config folder; that copy is used while it's newer than the shipped one. Digitify never checks for updates by itself (D-008).
- **The queue:** progress, cancel (nothing left behind) and retry, as for other imports; a site's passing refusal is tried once more by itself; errors are explained (removed or private, age-restricted, sign-in needed, DRM, not out yet, no connection, the site changed: update yt-dlp).
- **Changed:** D-028's "never downloaded" for YouTube and its "no downloading from YouTube", and D-029's decline, give way to this. The network exception (D-008) also covers downloading and the update button. Spotify, DRM and signing in stay out.

### D-132 · A video added to Music keeps its sound
- **Date:** 2026-11-19 · **Approved by:** project owner
- Videos added to Music (a music video, a concert) become tracks: FFmpeg makes an MP3 of the video's sound (LAME at its best variable quality, about 245 kbps, with the video's title and artist tags) in the library folder, `<Music>\From videos`, and that MP3 is imported as any track is, with a frame of the video as its cover when it has none. The video itself isn't touched or moved, and isn't added to Videos. An MP3 already made for a video is used again. A video without sound says so. Music's file picker takes videos too.

### D-131 · Covers from LaunchBox, Nintendo's store and the Microsoft Store
- **Date:** 2026-11-19 · **Approved by:** project owner (chose all three; SteamGridDB and IGDB answer nothing without the user's own key or a registered app, so they stay as they are)
- **LaunchBox Games Database:** its whole database, published as one file (about 110 MB), is downloaded when the user asks in Settings › Arcade (and refreshed or removed there). Digitify keeps a small index of it (each game's names, platform and front-box pictures; about 45 MB, made in seconds) and searches it on this computer: front boxes by the game's name on its console (other names too; North America's first, then the world's, Europe's, Japan's). Only the picture chosen is downloaded.
- **Nintendo eShop:** Nintendo's store search, for Nintendo consoles' games, by name: its square store art, among the covers to choose from.
- **Microsoft Store:** its catalogue, for PC and Xbox games, by name: the game's vertical poster, else its square box art (games only, not their add-ons).
- In Find covers they join the others; for a game without a cover, LaunchBox comes after GameTDB, and the Microsoft Store after Steam's store, before SteamGridDB. A launcher's own cover still comes first.

### D-130 · Home's tiles, centred and lively
- **Date:** 2026-11-19 · **Approved by:** project owner
- A tile's covers sit in the middle of its screen (an old rule kept them at the top, cut off): the middle one in front and a little larger, the others tilted out and lower. On hover they fan apart and rise; they come in one after another. Reduced motion and light mode keep them still.

### D-129 · Light mode by itself
- **Date:** 2026-11-19 · **Approved by:** project owner
- Digitify watches how smoothly it draws while it's in front and in use (not while a game, a video or a disc plays, nor in its first seconds): when it stays under 24 frames a second, or a third of its frames come late, for three looks of four seconds in a row, it turns light mode on (D-031's fewer effects and animations) and a notice says so, with **Turn it off**. Settings › General has "Turn light mode on by itself"; turning light mode off by hand stops it, so the choice stays the user's.

### D-128 · Covers from SteamGridDB, and by name
- **Date:** 2026-11-19 · **Approved by:** project owner
- With the user's own SteamGridDB API key (free, from their account's preferences; entered in Settings › Arcade, checked with SteamGridDB, kept on this computer and sent only to SteamGridDB), its community's box art comes into Find covers (a Steam game's by its app id; any other game, emulated ones too, by its name, the two closest matches) and is the last place looked for a game without a cover. Emulated games are no longer found by their ID alone. A launcher's own cover still comes first; another one is chosen by hand.

### D-127 · Home's tiles in each category's shapes
- **Date:** 2026-11-19 · **Approved by:** project owner
- The covers fanned on Home's category tiles have the shape they have in their category: a video's wide frame, a photo's own proportions, a film's poster, an album's square (each kind of shape one height, centred), instead of all as book covers.

### D-126 · Items stay in their category
- **Date:** 2026-11-19 · **Approved by:** project owner
- Each category keeps its own kind of media: an item can't move to another category, not from its edit form (its category is shown, not chosen), nor with Move (which now only puts items in one of their category's collections, from the category's own view), and the core refuses it either way. The one way across: videos from Videos into Movies & Series (D-135).

### D-125 · Add, by category
- **Date:** 2026-11-19 · **Approved by:** project owner
- A category's **Add** offers only its own ways in (files and a folder of its kind; a link for Music and Videos; a book from images for Books, Comics and Manga; a disc for Music, Videos and Movies & Series), and what's added goes into it: nothing is guessed. Files it can't hold are left out (the import says how many) instead of landing in another category. On **Home** and in **Everything**, Add lists each category with its ways in, and Home adds "A game, for Arcade". Files dropped on the window go to the category open then, or the one chosen; "Detect automatically" is gone. Music's Add is blue like the others'.

### D-124 · Emulators & folders in Settings too
- **Date:** 2026-11-19 · **Approved by:** project owner
- Settings › Arcade has the same Emulators & folders panel as Arcade (its four tabs), under the views' settings.

### D-123 · The emulators' own icons
- **Date:** 2026-11-19 · **Approved by:** project owner
- Each emulator found shows its own icon beside its name, read from its program on this computer (on Windows from its .exe, once, then kept; on Linux the icon its Flatpak or desktop entry installs), as the launchers' art is: nothing is shipped or downloaded. One not found shows its initials in its colour; RetroArch has its symbol (Simple Icons).

### D-122 · Names and symbols
- **Date:** 2026-11-19 · **Approved by:** project owner
- Epic Games' badge says "Epic Games"; the views are "PC games" and "ROM games"; All, Digital and Online have their symbols.

### D-121 · Fewer buttons, grouped
- **Date:** 2026-11-19 · **Approved by:** project owner (asked for all six)
- **Arcade's header:** Look for games and Emulators & folders; Add a game… is in Emulators & folders › Launchers.
- **A game's panel:** one **Cover** menu (Find covers…, Choose a picture…, its default or launcher's cover) instead of three buttons; with several games selected, one **Covers** menu (Find covers…, Default covers).
- **Arcade's views:** a maker's consoles share one view, **Nintendo**, **PlayStation**, **Sega**, **Xbox consoles** or **More consoles**, with their total; it opens the list of its consoles (each with its symbol and count) and then shows the one chosen ("Nintendo · Wii U"). A maker with one console with games keeps it as a view of its own. Stores, the All views, Others and Favorites stay as they were; Big Picture's LB and RB still go through every view.
- **Settings in tabs:** General (appearance, window and startup), Library (the library, reading, online services, backups), Arcade, Sound, Keyboard and About; the address names the tab, so links open the right one (a missing backup drive opens Library).
- **Big Picture's game screen** shows your rating and note too.

### D-120 · Big Picture all the way
- **Date:** 2026-11-19 · **Approved by:** project owner
- A game in Big Picture (Arcade, Home's rows, Game of the day, search) opens its own screen first, as Arcade's panel does in the regular mode: its cover, console, time played and sessions, **Play** (selected first) and favorite. Achievements and "Your year" open as Big Picture screens (the statistics' buttons go there) instead of the regular pages; the monthly goals are typed in, so they're set outside Big Picture. Big Picture's music screen opens again from a song's screen (its address had been refused). The readers and players stay full screen as they are.

### D-119 · Symbols for every store and console
- **Date:** 2026-11-19 · **Approved by:** project owner
- The symbols are drawn at a whole-pixel size (14 px on badges) with room around them, so they're sharp and no edge is cut. New ones: Ubisoft, EA, Battle.net, Rockstar, Riot, Amazon, itch.io, Lutris, the Wii U, Switch and 3DS, the PSP (PlayStation's), Sega's consoles (Sega's S), the Xbox consoles (Xbox's), and Digitify's own Game Boy, Game Boy Advance, NES and Super Nintendo controllers and Wii U GamePad. They also show beside the launchers' and consoles' names in Emulators & folders.

### D-118 · Find covers to choose from
- **Date:** 2026-11-19 · **Approved by:** project owner (chose going game by game)
- **Find covers**, in a game's panel and for selected games, looks everywhere at once (the launcher's art, Dolphin's and RetroArch's, a PlayStation 3 game's icon; GameTDB, libretro-thumbnails, Steam and GOG, and Steam's store by name with a few close matches) and shows each cover found once, with where it's from and its size, to pick one. With several games it goes one by one ("Game 2 of 5"): one with a single cover gets it, one with none is passed, the rest wait for a pick or Skip; a summary follows. It goes online as asked by the click.

### D-117 · Don't use an emulator
- **Date:** 2026-11-19 · **Approved by:** project owner (an old nullDC folder in Documents was being found)
- A found emulator's row in Emulators & folders has **Don't use**: Arcade stops looking for it, its folders aren't searched and no game opens in it; its games stay, opening in another emulator for their console if there is one. Its row then says "Not used" with **Use again**; pointing to it by hand uses it again too. Migration 28 keeps the choice.

### D-116 · PSP, 3DS, Wii U, Xbox, Xbox 360 and Switch; Rockstar and Riot
- **Date:** 2026-11-19 · **Approved by:** project owner
- **Emulators:** PPSSPP (PSP), Flycast (Dreamcast, before nullDC), Cemu (Wii U), Azahar / Lime3DS / Citra (3DS), xemu (Xbox), Xenia (Xbox 360, Windows) and Ryujinx (Switch), found installed or portable (Flatpak and the PATH on Linux) or pointed at; their game folders from `ppsspp.ini`, `emu.cfg`, `settings.xml`, `qt-config.ini`, `xemu.toml` and `Config.json`. Cemu starts with `-g`, xemu with `-dvd_path`, the others on the game.
- **Games:** PSP discs by their "PSP GAME" system (named and numbered by their PARAM.SFO; CSO discs by their first sectors, so a PlayStation 2's stays a PlayStation 2's) and PSP EBOOTs; 3DS cartridges by NCSD/NCCH (their product code is GameTDB's ID); Wii U discs and installed folders (`code/*.rpx` with `meta/meta.xml` naming them, their GameTDB ID from the product code); Xbox and Xbox 360 discs by where their file system sits (a trimmed image by `default.xbe` or `default.xex`), and an Xbox 360 game as a folder with its `default.xex`; Switch packages and cartridges (their title ID from the name). Covers: GameTDB for 3DS and Wii U, libretro-thumbnails for the rest.
- **Launchers (Windows):** the Rockstar Games Launcher's games by their uninstall entries (GTA V, RDR2, GTA IV, the trilogy, L.A. Noire, Max Payne 3, Bully), started by their program with `-launchTitleInFolder`, which hands them to the launcher; the Riot Client's games by each product's settings (League of Legends, VALORANT, Legends of Runeterra…), started with `--launch-product` and `--launch-patchline`.

### D-115 · Others: the games added by hand
- **Date:** 2026-11-19 · **Approved by:** project owner
- The PC games added by their program (D-107) have their own view, **Others**, after the stores' views, so they don't have to be looked for in All PC games. Like a store's view it shows once it has a game (and goes when the last one is removed), and can be reordered or hidden in Settings › Arcade.

### D-114 · Search, a screen of its own
- **Date:** 2026-11-18 · **Approved by:** project owner (chose Library first, with a filter to reach Arcade)
- Replaces D-105's layout: the title bar's search opens its own screen, not a Library view: no categories, Size, Select, Sort, Add or layouts. It shows "N media in Library", then "N games in Arcade", each in a grid that goes on downward (more media load as you scroll), never sideways, and nothing behind See all. A filter above them shows All, only Library or only Arcade, each with its count, so the games are one click away however much media matched. Big Picture's search lists the media first too.

### D-113 · Emulators & folders in tabs
- **Date:** 2026-11-18 · **Approved by:** project owner (chose tabs by kind)
- With 18 emulators and 11 launchers, the panel has four tabs. **Launchers**: each store this system has, with its games or "not found", programs added by hand (and Add a game…), store games taken off the list. **Emulators**: grouped by maker (Nintendo, Sony, Sega, many consoles), one row each with its consoles; a found emulator's program and folders open beneath its row; the others have Locate… (or "Windows only"). **Consoles**: each console with its games and which emulator plays it, a choice wherever more than one is found (replacing the separate Nintendo 64, Nintendo DS, NES and Game Boy choices, which carry over). **Folders & covers**: more game folders, Download covers and Find missing covers.

### D-112 · Ubisoft Connect, the EA app, Battle.net, Amazon Games and Lutris
- **Date:** 2026-11-18 · **Approved by:** project owner (chose Battle.net, Amazon Games and Lutris beside Ubisoft and EA)
- Read only, from what each launcher keeps of its installed games; each its own view once it has a game. **Ubisoft Connect** (Windows): its `Installs` registry key, named by the games' uninstall entries, started with `uplay://launch/<id>/0`. **EA app** (Windows): the games whose folder has EA's `__Installer\installerdata.xml` (found through the uninstall entries and EA's usual game folders), named by it and started by the program it names, which brings up the EA app as it needs. **Battle.net** (Windows): the uninstall entries Battle.net writes (`--uid`), started with `Battle.net.exe --exec="launch <code>"` for the games Arcade knows the code of (World of Warcraft, Diablo, Overwatch, StarCraft, Hearthstone, Call of Duty…). **Amazon Games** (Windows): its `GameInstallInfo.sqlite`, started with `amazon-games://play/<id>`. **Lutris** (Linux): its `pga.db` (Steam's games left to Steam), started with `lutris:rungameid/<id>`, with Lutris's cover art. Covers otherwise from Steam's store by name (D-108).

### D-111 · Kega Fusion, ZSNES, Snes9x, Nestopia, nullDC and ares
- **Date:** 2026-11-18 · **Approved by:** project owner
- **Emulators:** Kega Fusion (Mega Drive, Sega CD, Master System, Game Gear), ZSNES and Snes9x (Super Nintendo), Nestopia (NES), nullDC (Dreamcast, Windows) and ares (NES, Super Nintendo, Nintendo 64, Game Boy, Game Boy Advance, Master System, Game Gear, Mega Drive, Sega CD, PC Engine). Found installed or as portable copies (Flatpak and the PATH on Linux) or pointed at; their game folders read from their settings (`Fusion.ini`, `zsnesw.cfg`, `snes9x.conf`, `nestopia.xml`, `nullDC.cfg`, ares's `settings.bml`): recent games' folders and their ROM folders. nullDC starts the disc at once (`-config ImageReader:DefaultImage=…`); Fusion and ares are told when a disc is a Sega CD's.
- **Games:** Mega Drive / Genesis and 32X cartridges by their header ("SEGA" at 0x100, also as `.bin` and zipped), Sega CD discs by their signature (ISO, BIN/CUE, CHD in Fusion's folders), Dreamcast GD-ROMs (`.gdi`, its tracks not games of their own; named by their folder when the file is "disc.gdi") and DiscJuggler images, SuperGrafx with PC Engine. Each console its own view; covers from libretro-thumbnails.
- **One list** says which emulators play each console, in Arcade's order: it decides what each emulator's folders are searched for, the consoles it shows, the choices in Consoles (D-113) and which emulator a game starts in (the chosen one if found, else the first found). Migration 27 lets the emulator tables take any emulator's name, so later emulators need no migration.

### D-110 · Two purposes: Library and Arcade
- **Date:** 2026-11-18 · **Approved by:** project owner
- Digitify is described as a home for all your media (Library) and a universal launcher for your games (Arcade): in the README, the installer's description, the welcome screen and Settings › About.

### D-109 · Arcade's views in one row that scrolls
- **Date:** 2026-11-18 · **Approved by:** project owner (asked that many consoles never run off the screen or push anything away)
- **Fixed (0.6.1):** the arrows are placed without a transform (a pressed round button's own nudge used to replace it, jumping the arrow from under the pointer, so the click was lost), stay in the page when there's nothing more that way (hidden, not removed mid-click), and each click moves on from where the row is heading, so quick clicks all count.
- Replaces D-102's second line: the views stay one row that shrinks to the room beside Find, Size, Select and Sort and scrolls sideways (the mouse wheel, the trackpad, or round arrows at its ends, which show only when there's more that way; its edges fade). The view chosen is scrolled into sight. In a narrow window the tools go under the row instead of off the page.

### D-108 · Covers for every game, from one button
- **Date:** 2026-11-18 · **Approved by:** project owner
- Emulators & folders › Covers has **Find missing covers**: every game without a cover is looked for again at once, this time online even when downloads are off (the click is the go-ahead): what's on this computer first (Dolphin's, RetroArch's, the launchers'), then GameTDB (GameCube, Wii), libretro-thumbnails (every other console, by the game's name), the stores (Steam and GOG by ID, itch.io's own picture). PC games from elsewhere (added by hand, itch.io, Epic, Xbox, Heroic) without art also try Steam's public store search by their name, taking only an exact name match. Looking for games still finds covers by itself for new games, as before.

### D-107 · itch.io and games added by their program
- **Date:** 2026-11-18 · **Approved by:** project owner
- **itch.io (Windows and Linux):** the games installed by the itch app, read from its own database (`butler.db`, opened read-only): each install's folder and the program itch's check picked for this system; web games, tools and assets left out. They start by their own program from their folder (as itch does), are watched like a store's game, and use itch's cover. Its own view shows once it has a game.
- **Add a game…** (Arcade's header): any PC game no store here installed, by its program (a `.exe` on Windows; any program on Linux). It's named after the program, or its folder when the program has a generic name ("Game.exe"); it can be renamed, given a cover, removed (the file stays). It starts by itself from its folder, its play time counted while a program from that folder runs. It shows in All PC games, and stays as long as its file is there.

### D-106 · Mesen, FCEUX and mGBA
- **Date:** 2026-11-18 · **Approved by:** project owner
- **Emulators:** Mesen (NES, Super Nintendo, Game Boy, Game Boy Color, Game Boy Advance, PC Engine, Master System, Game Gear), FCEUX (NES) and mGBA (Game Boy, Game Boy Color, Game Boy Advance), found where they're installed or kept as portable copies (or Flatpak / the PATH on Linux), or pointed at by hand. Their game folders come from their settings (Mesen's `settings.json`, FCEUX's `fceux.cfg`, mGBA's `config.ini`): the folders of the games opened recently and the folder last opened from. Each starts on the game with its own settings. NES games play in Mesen or FCEUX, Game Boy games in mGBA or Mesen, as chosen beside the covers (Mesen and mGBA first).
- **Recognizing games:** only headers are read: iNES/UNIF/FDS for NES, Nintendo's logo (and the colour flag) for Game Boy, the fixed byte, title and code for Game Boy Advance; Super Nintendo, PC Engine, Master System and Game Gear by their kind of file. A ZIP holding one of these is that game, named after the ZIP. Each console has its own view, shown once it has a game; covers from libretro-thumbnails by name. Migration 26 lets the emulator tables take the three.

### D-105 · One search for media and games
- **Date:** 2026-11-18 · **Approved by:** project owner
- The title bar's "Search your collection" (and Big Picture's search) also finds Arcade's games: by their title, console, store or game ID, in a row of game tiles above the matching media ("3 games in Arcade", with See all). A cover opens the game in Arcade; ▶ plays it. When only games match, the media part says so instead of "No matches".

### D-104 · A category opens on its media
- **Date:** 2026-11-18 · **Approved by:** project owner
- Going back to a category always shows its Media (Tracks for Music), not the tab used last; Library still opens the category used last (D-075). The tabs are still in the address while you move around, so Back returns to the tab you were on.

### D-103 · Every emulator and store in Emulators & folders
- **Date:** 2026-11-18 · **Approved by:** project owner
- The emulators found get their card (program, game folders, or RetroArch's playlists); every other emulator Arcade knows is listed below them in one line each, with the consoles it plays and Locate… (or "Windows only"), so it's clear what Arcade can use. The stores list every store for this system with its games or "not found". Two emulators for one console (Nintendo 64, Nintendo DS) get a "plays in" choice beside the covers setting.

### D-102 · A view only with games
- **Date:** 2026-11-18 · **Approved by:** project owner
- A store's or console's view shows in Arcade (and in Settings › Arcade) only once it has at least one game; All PC games, All ROM games, the combined All games and Favorites are always there. With many consoles the views wrap onto a second line instead of running off the page.

### D-101 · PlayStation, Nintendo DS, RetroArch and GOG in Arcade
- **Date:** 2026-11-18 · **Approved by:** project owner (chose one view per console, and one preferred emulator per console where two can play it)
- **Emulators:** DuckStation (PlayStation) and PCSX2 (PlayStation 2), their game folders from `[GameList]` in their settings; RPCS3 (PlayStation 3), its installed games, its `games` folder and the folders of the discs in `games.yml`; melonDS (its last ROM folder) and DeSmuME (its recent games' folders) for Nintendo DS, with a preference between them (melonDS first). Found where they're usually installed or kept as portable copies (Program Files, the user's folders, Scoop, Flatpak and the PATH on Linux), or pointed at by hand. Each starts with its own settings: DuckStation and PCSX2 in batch mode (closing with the game), RPCS3 without its game list on the disc's EBOOT.BIN, melonDS and DeSmuME on the ROM.
- **Recognizing games:** only headers are read. A disc image's `SYSTEM.CNF` says PlayStation or PlayStation 2 and gives its ID (ISO, BIN/CUE; a CUE's tracks and an M3U's discs aren't games of their own); compressed discs (CHD, CSO) go by CD or DVD and the emulator's folder; a PSP EBOOT holding a PlayStation game counts; a PlayStation 3 game is its folder, named by its PARAM.SFO (updates and game data left out), with its ICON0 as the cover when nothing better is downloaded; DS ROMs by their header.
- **RetroArch:** the games in its playlists (`playlists/*.lpl`; its history and favorites lists left out), each in its console's view (Super Nintendo, Game Boy Advance, Mega Drive…; consoles without a view of their own share "Other consoles"), started in RetroArch with the core its playlist names. Its downloaded box art is used first. A game that an emulator of its own also finds opens in that emulator.
- **GOG (Windows):** installed games from GOG's records in the registry (written by GOG Galaxy and by GOG's installers; extra content left out), started through GOG Galaxy when it's there, else by their own program; box art from GOG's public catalogue by the game's ID, when downloads are on. On Linux, GOG games keep coming through Heroic.
- Digitify still ships, downloads or changes no games, BIOS files or emulators, nor their settings.

### D-100 · Achievements on Home
- **Date:** 2026-11-18 · **Approved by:** project owner
- Home's buttons start with Achievements (the medal and its name), beside Customize Home, opening the achievements screen (D-093).

### D-099 · Game counts on Arcade's views
- **Date:** 2026-11-18 · **Approved by:** project owner
- Each of Arcade's views (All PC games, Steam, Wii…) shows how many games it holds, like Library's sections.

### D-098 · The filter only for online media; Music's tabs in order
- **Date:** 2026-11-18 · **Approved by:** project owner
- All / Digital / Online shows only in Music and Videos, where links are imported to; Pictures, Movies & Series, Books, Comics and Manga are all on this computer and show just their tabs. Music's tabs go Tracks, Playlists, Artists, Recently played, Favorites, and its Favorites tab has the same star as every category's.

### D-097 · Logos on Arcade's badges
- **Date:** 2026-11-18 · **Approved by:** project owner (chose small one-colour logos)
- A game's badge shows its store's or console's symbol before its name, in the badge's own colour and the size of its text, in Arcade, on Home and in Big Picture. Steam, Epic Games and GameCube come from Simple Icons 13.21 and Xbox from Simple Icons 9.21 (CC0 drawings of their owners' marks, used only to say where a game is from). Nintendo 64 shows its block "N" and Wii a Wii Remote (so the badge doesn't read "Wii Wii"), both drawn simply by Digitify, as no free versions exist; Heroic shows its name only (owner's request, same day).

### D-096 · A calm Library header (keeps the layout of D-094)
- **Date:** 2026-11-18 · **Approved by:** project owner (chose to keep the three bands, aligned, with nothing jumping)
- **Aligned:** the tabs, the filter and the layout buttons share one line and one height (the tabs had kept a margin from beside the title); the title band keeps its height while a title arrives.
- **Category changes:** the filter and the layout buttons slide from where they were in the category before (a FLIP slide, `lib/glide.ts`) instead of jumping when the tabs are wider or the filter isn't there; a filter that appears fades in once they've moved.
- **Layout changes:** the header, the strip and the toolbar are left out of the view transition (no two toolbars cross-fading), covers and collections fly to their new places, a cover with no place in the new layout leaves quickly and a new one comes in after, and covers no longer also replay their pop-in.

### D-095 · Music has no collections
- **Date:** 2026-11-18 · **Approved by:** project owner (chose to turn them into playlists)
- Music groups songs with playlists only. The upgrade (v24, `reshape::d095`) turns each music collection into a playlist of the same name with its songs in order, then removes the collection (the songs stay in Music); the core refuses new music collections.

### D-094 · A category's tabs: Media, Collections, Favorites (changes D-030, D-044)
- **Date:** 2026-11-18 · **Approved by:** project owner (chose Music's tabs in the same place, and to drop the Favorites tile but keep Home's Favorites row)
- Every category has tabs in its toolbar, first and always in the same place, beside All / Digital / Online: Media (its items, with no collections mixed in), Collections (its collections alone) and Favorites (its favorites). Music's tabs (Tracks, Artists, Playlists, Recently played, Favorites) moved there too. The tab is remembered per category. Pictures shows no ownership filter (every photo is on this computer), nor does the Collections tab. The global Favorites left Library's strip, Home's tiles, Big Picture's library and Ctrl+K; Home's Favorites row stays.

### D-093 · Achievements screen
- **Date:** 2026-11-18 · **Approved by:** project owner (chose a summary in Statistics plus a screen)
- `/achievements` shows every family with its levels as medals, what each counts, how far to the next, and the day each was reached. Statistics on Home keeps a small card ("3 of 40 reached · latest: Player I") with "See all"; Ctrl+K has Achievements too.

### D-092 · No more Tags or Later (removes D-062 and the tags of Phase 2)
- **Date:** 2026-11-18 · **Approved by:** project owner (chose to remove them and their records)
- To keep Library simple, Tags (the Tags page, tag editing on an item, tags in the detailed view, bulk tags, the smart-list tag rule) and Later (its section, Home and Big Picture rows, the item button, Ctrl+K) are gone. The upgrade (v23) deletes their records; the library is backed up before it, as before every schema change.

### D-091 · Next follows the list
- **Date:** 2026-11-18 · **Approved by:** project owner (chose next and previous by button only for videos)
- As photos already did (D-033), what's opened from a library view knows its list: in the video player, outside a series, previous and next go to the videos before and after it in that view's order (also from the media keys); a song played from its page queues the rest of the view's songs after it, in order.

### D-090 · Collections as folders, one level (changes D-030)
- **Date:** 2026-11-18 · **Approved by:** project owner (chose to move nested collections up)
- A collection opens in a window over its category (its items, its name and count, Rename and Delete; Back or Esc closes it) instead of becoming the page. Collections are one level: the core refuses one inside another, and the upgrade (v23) moves any that were nested up to the top of their category with their items. "New collection" is only on a category.

### D-089 · Builds on GitHub that keep passing
- **Date:** 2026-11-18 · **Approved by:** project owner (asked for the failing builds to be fixed for good)
- **What failed:** the Linux build couldn't keep its packages (the account's artifact storage was full: every push kept about 120 MB for 90 days), and the Windows build couldn't download FFmpeg (BtbN had removed the pinned autobuild).
- **Artifacts:** every push to main builds and runs the core's tests (Linux and Windows); the installers are kept as artifacts only when the workflow is run by hand (and, until D-172, for a version tag), and only for 7 days. `npm run installer:linux` downloads from such a run.
- **Helper engines:** `fetch-deps.ps1` tries the pinned FFmpeg build (exact SHA-256) first; when it's gone it takes the newest build of the same 9.0 branch from BtbN's permanent "latest" link, checked against the SHA-256 list BtbN publishes beside it. The Windows job also keeps the downloads in the Actions cache, so a download that disappears can't break a build that already has it.

### D-088 · Every place in Ctrl+K
- **Date:** 2026-11-18 · **Approved by:** project owner
- With nothing typed, the command palette lists every place to go (it showed only the first six): Home, each category, Arcade, Favorites, Later, Tags, Smart lists, Discs, Settings and Big Picture; each smart list shows when its name is typed.

### D-087 · Big Picture's cursor above its pop-ups
- **Date:** 2026-11-18 · **Approved by:** project owner
- The round cursor is drawn in the window's top layer (outside Big Picture's page), so menus, dialogs and panels that open in their own layer no longer cover it.

### D-086 · Home's tiles centered
- **Date:** 2026-11-18 · **Approved by:** project owner
- Home's section tiles keep equal widths in balanced rows, and a shorter last row sits centered under the others (with Everything off there's one tile fewer).

### D-085 · Hold the X to quit
- **Date:** 2026-11-18 · **Approved by:** project owner
- With Digitify kept in the tray, holding the window's X for about a second quits it outright; a red ring fills around the X while it's held, and letting go early is a plain click (to the tray). Settings › Window and startup › Hold the X to quit (on by default).

### D-084 · The tray on by default (changes D-059)
- **Date:** 2026-11-18 · **Approved by:** project owner
- "Keep running in the tray when closed" is now on by default, so closing the window keeps Digitify quietly by the clock (D-076). A setting already saved as off stays off.

### D-083 · Games started outside Digitify
- **Date:** 2026-11-18 · **Approved by:** project owner
- Every 8 seconds, when no game is being played, the core looks for a program running from one of Arcade's PC games' folders (its program path; on Linux also its command line, for Proton), leaving out crash reporters and anti-cheat helpers. A game started from its own launcher, a shortcut or before Digitify opened is then shown playing and its time counted until no program from its folder is left, as if started from Arcade (time before Digitify noticed it isn't counted). A launch from Arcade that's still waiting for its game keeps the watch out of the way. Emulator games started outside aren't seen.

### D-082 · Settings in order
- **Date:** 2026-11-18 · **Approved by:** project owner (chose one page, well grouped)
- One page, each panel with what belongs together: Appearance (style, palette, theme, accent, colors per section, animations, light mode); Library (the folder, its categories, then Views: Everything, same view everywhere, cover size and shapes, shelves; then Importing: when importing, watched folders); Window and startup (start with the computer, open maximized, keep in the tray, ask before closing, offer to continue, what's new after updates); Reading (night filter); Sound; Arcade; Online services; Keyboard; Backups and maintenance; About (version, What's new, notices). New icons replace the sparkle one everywhere (Smart lists: a filtered list; Big Picture's startup switch: a clapperboard; Your year: a calendar).

### D-081 · What's new after an update
- **Date:** 2026-11-18 · **Approved by:** project owner (version 0.2.0)
- Digitify's version is now 0.2.0 (0.x until a first public release; bigger updates raise the middle number, small fixes the last). After an update, a clean window says what's new and what was fixed, in plain words, with the version and its date, once; "Don't show these after updates" turns it off (Settings › Window and startup turns it back on) and Settings › About shows it any time. A new library doesn't get it. The notes live in `src/lib/releaseNotes.ts`, one entry per version.

### D-080 · Ask before closing
- **Date:** 2026-11-18 · **Approved by:** project owner
- With "Keep running in the tray" off, the window's X (and Alt+F4) asks "Close Digitify?" before quitting, with "Don't ask again"; on by default, and switched in Settings › Window and startup. With the tray on it never asks, since closing only hides the window.

### D-079 · Epic's new launcher
- **Date:** 2026-11-18 · **Approved by:** project owner
- The new Epic Games launcher keeps its installs in `%LOCALAPPDATA%\com.epicgames.eglv2\installations.jsonl` (and titles, kinds and art in its `cache\prod\catalog-cache.json`) instead of the classic launcher's manifests in ProgramData. Arcade reads both, each game once, leaving out parts of another install, unfinished installs and anything that isn't a game; games start through the same `com.epicgames.launcher://` link, which the new launcher answers.

### D-078 · Now playing page
- **Date:** 2026-11-18 · **Approved by:** project owner (chose a full page)
- The music player gets a page of its own (`/now-playing`), like Big Picture's Now playing in the app's own look: the cover big over its blurred colors, title, artist and album, the favorite heart, the timeline, big controls, the volume and the sleep timer, and the queue: jump to a track, move it up or down, remove it, or stop and clear. The mini player's cover and title open it (it replaces the small Now playing panel); Back returns to where you were.

### D-077 · One Digitify at a time
- **Date:** 2026-11-18 · **Approved by:** project owner
- Opening Digitify while it's already running brings back the window that's open (from the tray too) instead of starting a second copy, through `tauri-plugin-single-instance` (MIT or Apache-2.0; a named mutex on Windows, D-Bus on Linux). A copy started with its own config folder (`DIGITIFY_CONFIG_DIR`, for trying things out) still runs on its own unless `DIGITIFY_SINGLE_INSTANCE` is set.

### D-076 · Quiet in the tray (changes D-059)
- **Date:** 2026-11-18 · **Approved by:** project owner
- With "Keep running in the tray when closed" on, closing the window now pauses the music and any video and holds the menu music, so nothing plays while the window is away; opening Digitify again (the icon, its menu or opening it again) plays the music on from where it stopped. The icon's Play / Pause still works for whoever wants music with the window away. Started hidden with the computer, it stays quiet until opened.

### D-075 · Library remembers its section
- **Date:** 2026-11-18 · **Approved by:** project owner
- As Arcade does, Library opens on the section used last (a category, Favorites or Later), from the title bar's Library button and in Big Picture; the first category when that one is gone. Kept with the preferences, so it holds after a restart.

### D-074 · Everything off by default
- **Date:** 2026-11-18 · **Approved by:** project owner (chose everywhere)
- Library's Everything view no longer shows by default: every item is in its own category. Settings › Library › Show Everything brings it back in Library's sections, on Home's tiles, in Big Picture's Library and in the command palette. Links that showed the whole library (Home's "Recently added › More") still open it.

### D-073 · Photos at one height
- **Date:** 2026-11-18 · **Approved by:** project owner (chose justified rows)
- Every photo card carries its own proportions (width / height, upright, kept between 0.4 and 2.6), from the core (`aspect` on the card, `library_query_aspects` for a whole view). In Grid a view of photos is laid out in justified rows: each full row fills the width and its photos share one height, none cropped; the last row keeps the usual height. On shelves photos stand at the same height as the collections beside them and each shelf holds as many as fit; Detailed, Carousel, Home's rows and Big Picture's tiles draw each photo whole at their one height.

### D-072 · Now playing in Big Picture
- **Date:** 2026-11-18 · **Approved by:** project owner
- A full-screen Big Picture screen for the music: the cover big over its own blurred colors, title and artist, the timeline, big controls (shuffle, previous, play/pause, next, repeat) and Up next, whose tracks can be picked. It opens from the music in the top bar and when an album or song is played from Big Picture. LB/RB skip tracks, LT/RT move 10 seconds, X plays or pauses.

### D-071 · Players driven like a console in Big Picture
- **Date:** 2026-11-18 · **Approved by:** project owner (chose buttons with the D-pad over the cursor)
- The video player, the readers and the photo viewer opened from Big Picture wear its look: dark glass bars sized for the TV, big round buttons, the clock, the button hints, and its bright ring on what's selected. With the bars away the controller's quick buttons act at once (X plays or pauses, the bumpers skip or zoom, the D-pad turns pages or seeks). A (or Menu) brings the bars and selects the main button; the D-pad moves from button to button, A presses, left and right move a slider (the timeline too) or change a list, B closes an open menu or puts the bars away, and B with the bars away goes back. Moving and pressing tick softly with the interface sounds. In Big Picture's cursor mode they work as before, with the cursor.

### D-070 · Big Picture's startup
- **Date:** 2026-11-18 · **Approved by:** project owner (chose the logo with light and a chord)
- Entering Big Picture plays a short startup: the Digitify logo draws itself in the accent color with a glow, a sweep of light crosses it, "Digitify · Big Picture" comes in, and an original sound made by the app (a rising whoosh opening into a soft chord with a sparkle, Web Audio, nothing recorded or licensed) plays with it; about three seconds, then Home arrives with its own animation. Any button, key or click skips it; without animations it's a brief still. Big Picture's menu › Startup animation turns it off (on by default). Screens in Big Picture also arrive softly, and moving the selection ticks.

### D-069 · Night reading filter
- **Date:** 2026-11-18 · **Approved by:** project owner (chose a button plus an optional schedule)
- The readers (books, comics, manga, PDFs) have a moon-and-sun button that lays a warm tone over the pages, under the bars. Settings › Appearance › Night reading filter sets how warm (10–80%) and an optional schedule ("On by itself from 21:00 to 07:00", off by default; it can run past midnight). The button wins over the schedule until the app closes.

### D-068 · Continue where you left off
- **Date:** 2026-11-18 · **Approved by:** project owner
- When the app opens, a small notice offers the book, comic, film or series left halfway in the last week, or the game played last, whichever is newer: "Keep reading · 75%", "Keep watching", "Keep playing". It goes away after 15 seconds or when you open something else; once per launch. Settings › Appearance › Offer to continue when opening (on by default).

### D-067 · Activity calendar
- **Date:** 2026-11-18 · **Approved by:** project owner
- Statistics show the year as a calendar of days, darker the more time had reading, watching, listening or playing (levels from the year's own busiest days, one hue), with each day's time on hover and arrows to earlier years.

### D-066 · Achievements
- **Date:** 2026-11-18 · **Approved by:** project owner (chose a small notice plus a list in Statistics)
- Medals reached by themselves, in levels: Finisher, Bookworm, Cinephile, Audiophile, Player, Collector, Arcade regular, Critic and On a roll (days in a row). The library remembers when each was reached (`achievements` table, v22), so each is announced once, by a small notice at the bottom right (several at once say how many). Statistics list each family with its level, the next step and how far along it is. Nothing is sent anywhere.

### D-065 · Your year in Digitify
- **Date:** 2026-11-18 · **Approved by:** project owner
- "Your 2026" beside the calendar opens a big summary of the chosen year: time reading, watching, listening and playing, things finished and added, days active, the longest streak, the busiest month and day, and what took the most time (items, games, artists). From the library's own records only.

### D-064 · Because you liked
- **Date:** 2026-11-18 · **Approved by:** project owner
- A Home row (Library and Big Picture) from an item you rated 4 stars or more or marked favorite lately: others of yours in the same category that share its series, people, tags, genre or collection, unfinished, best match first. Nothing is looked up online. It can be moved or hidden in Customize Home.

### D-063 · Video bookmarks
- **Date:** 2026-11-18 · **Approved by:** project owner
- The video player's Bookmarks menu adds a bookmark at the current moment, jumps to one, renames or removes it; each episode has its own. Stored with the books' bookmarks (`{"time": seconds, "part": episode}`).

### D-062 · Later
- **Date:** 2026-11-18 · **Approved by:** project owner
- "Later" on an item's page keeps it in a list of things to watch, read or listen to soon (`later` table, v21): a Library section beside Favorites (newest added first), a Home row, and the command palette.

### D-061 · Sleep timer
- **Date:** 2026-11-18 · **Approved by:** project owner
- A moon button in the mini player and the video player stops music and video after 15–90 minutes, or at the end of the track or episode, fading out over the last 20 seconds and giving the volume back. The button shows the minutes left.

### D-060 · Watched folders
- **Date:** 2026-11-18 · **Approved by:** project owner (chose a category per folder)
- Settings › Library › Watched folders: folders Digitify looks in now and then (a little after start, then every 2 minutes, or "Look now"); new files are imported, kept where they are, into the category chosen for that folder. Files still being written (changed in the last minute) wait for the next look; files that can't be imported aren't tried again until the app restarts. Nothing is ever deleted or moved.

### D-059 · Tray icon
- **Date:** 2026-11-18 · **Approved by:** project owner (chose: closing works as before, keeping it in the tray is a setting, off)
- An icon by the clock (Windows' notification area; Linux's AppIndicator, where the desktop shows one) with Show Digitify, Play/Pause, Next and Quit; its tooltip says what's playing. Settings › Appearance › Keep running in the tray when closed (off by default): then closing hides the window and the music goes on; started with the computer, it starts there. Linux needs `libayatana-appindicator` (the .deb asks for it, the AppImage carries it, the Arch script installs it).

### D-058 · Media keys and system media controls
- **Date:** 2026-11-18 · **Approved by:** project owner
- The keyboard's play/pause, next, previous and stop keys, and the system's media controls (Windows' media overlay, Linux's MPRIS), control the video playing or else the music, and show its title and artist. Through `souvlaki` (MIT).

### D-057 · Library check
- **Date:** 2026-11-09 · **Approved by:** project owner (asked for this set of features)
- Settings › Backups and maintenance › Check the library opens one page with the files that aren't at their saved place (with Find moved files) and the same file content in more than one item (by quick hash and size), each linking to its item.

### D-056 · Automatic backups
- **Date:** 2026-11-09 · **Approved by:** project owner
- Off until switched on: every day, week or month, kept in the library's backups folder (the last 3–30) and, when a folder is chosen, copied to `Digitify backups` inside it (another drive is best). The folder is never created out of nothing: when it can't be reached (a drive not connected), the backup is still made in the library and Home and Settings say so. The core checks a little after start and then every half hour; "Back up now" runs one at once.

### D-055 · Big Picture: favorites from the controller
- **Date:** 2026-11-09 · **Approved by:** project owner
- View (Xbox) / Create (PlayStation) marks the selected item or game as a favorite, or stops it being one; tiles show a heart. LB/RB already switch categories and consoles, X already plays and pauses the music. Big Picture's Home also has Up next.

### D-054 · Colors per section
- **Date:** 2026-11-09 · **Approved by:** project owner (chose off by default)
- Settings › Appearance › Colors per section (Breeze): each section's own color stands in for the accent while you're in it (Pictures, Music, Videos, Movies & Series, Books, Comics, Manga, Arcade), each changeable, with "Default colors". Off, everything uses the accent as before.

### D-053 · Video in the corner
- **Date:** 2026-11-09 · **Approved by:** project owner (chose the video in a corner, music stays in the title bar)
- The player's "Keep watching in a corner" hands its running mpv session to a small frame at the bottom right that stays while you browse: play/pause, back to the full player (it takes the same session back, no restart) and close; progress keeps being saved; the menu music stays held. On Windows the picture is under the window, so the page gets a hole there (a CSS mask); on Linux it sits above the page in the frame. Not for disc titles.

### D-052 · Goals and streak
- **Date:** 2026-11-09 · **Approved by:** project owner (chose goals you set plus a streak)
- Statistics show the days in a row with any reading, watching, listening or playing (and the best run), and this month's goals you set (things finished, hours of each activity), with how far along each is. Goals live in the preferences; the streak comes from the activity days.

### D-051 · Smart lists
- **Date:** 2026-11-09 · **Approved by:** project owner (chose Library only)
- Library › Smart lists: saved rules that fill a list by themselves (a section, progress, your rating, years, how recently added, a tag, favorites, with files), with the count while you set them; each opens as a Library view, can be edited or deleted (its items stay put). Migration 19 adds `smart_lists`; the library query takes the new rules.

### D-050 · Up next
- **Date:** 2026-11-09 · **Approved by:** project owner
- A Home section (and in Big Picture) mixing what comes next: the film or series being watched, the book being read, the next volume of a series just finished, and the games played lately, taken in turns.

### D-049 · Your rating and notes
- **Date:** 2026-11-09 · **Approved by:** project owner
- 1–5 stars and a personal note on every item (its page) and game (its panel); choosing the same star again clears it, the note saves when you leave the box. "Your rating" sorts in the Library and Arcade. Migration 18 adds the note (items already had a rating column) and both to games.

### D-048 · Command palette
- **Date:** 2026-11-09 · **Approved by:** project owner
- Ctrl+K (changeable in Settings › Keyboard) opens a box to find anything: Library's sections, smart lists, Arcade, Discs, Settings, Big Picture, actions (import, link, theme, menu music), items in the library and games, with the keyboard (↑ ↓ Enter, Esc). The app's own shortcut handler opens it (a first version let that handler swallow the key).

### D-047 · Start with the computer; sliding highlight in button groups; Linux checked against Windows
- **Date:** 2026-11-08 · **Approved by:** project owner (asked for each of these)
- **Start with your computer** (Settings › Appearance, off by default): Windows adds a value under the user's own `HKCU\…\CurrentVersion\Run` key (no admin rights), Linux writes `~/.config/autostart/digitify.desktop` (the freedesktop autostart entry; the AppImage's own path when run from one). The entry itself is the setting, so Settings always shows what the system will do. `DIGITIFY_AUTOSTART_NAME` gives tests another entry name.
- **Sliding highlight:** every button group (Library's sections, Arcade's views, layouts, filters, Music's tabs, Settings' choices) has one highlight that slides to the chosen button, with a little spring, instead of jumping; a group drawn again in a new view (changing category) slides from where its highlight was. Off with reduced or no animations and in light mode.
- **Linux against Windows:** the core's tests pass on Linux too (75; two episode tests used Windows-only paths and were made portable); a sweep of Home, Library, Arcade, Settings and Big Picture on Arch matched Windows with a clean log. Settings' Animations said "follow Windows" on Linux: it now says "follow the system" there, and its box is wide enough for either.

### D-046 · Opens maximized; Music's tabs and Tags hold their place
- **Date:** 2026-11-08 · **Approved by:** project owner (asked for each of these)
- **Opens maximized** by default; Settings › Appearance › Open maximized (on by default) turned off opens it at its regular size. The core reads the saved preference when the window is made, so it's maximized before it shows.
- **Music's tabs** sit on the title's own line, so the count under it ("1,234 items · 3 collections") can't push them: they're in the same place in every tab.
- **Tags** uses the same frame as the other Library views: the header and section buttons no longer fade in again or shift a few pixels when going to Tags or between tags; only the list arrives.

### D-045 · Library animates what arrives, not what stays
- **Date:** 2026-11-08 · **Approved by:** project owner (asked for Library to arrive like Arcade, and for what stays in place not to animate)
- **Library's header and section buttons** fade up when Library is opened (from Home, Arcade or anywhere else), as Arcade's page does, and hold still when the category, Music tab or a setting changes.
- **A view's title** slides in when it changes (Pictures to Books) and holds still when it's the same (Music's tabs), with its tabs; changing the layout, filter or sort animates only the items.
- **How:** changing view rebuilds it, and the new view draws while the old one is still there; a part still on screen, or gone a moment ago, is a redraw, not an arrival (`lib/arrival.ts`).

### D-044 · Library's header and buttons hold still; one Size; Select after Size; Music's tabs beside its title
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for each of these)
- **No replay on a category change:** D-043's pop-in of Library's title, description and section buttons is gone: they stay as they are from one view to the next, as Arcade's do.
- **One Size:** Arcade uses the Library's cover size (Arcade's own Size from D-037 is dropped), so the same Size gives covers of the same height in both (1.5 × the size).
- **Tools:** Find, Size, Select, Sort in that order in Arcade and the Library, as one group with a fixed place: the rest of the line, or a line of its own when the buttons before it are wide. On Music's other tabs the group is there empty, so Library's header, buttons and the view's title stay at the same height in every view.
- **Music's tabs** (Tracks, Artists, Playlists, Recently played, Favorites) sit beside the Music title instead of under it.

### D-043 · Arcade at one height, play time added by hand; Library's tools beside its sections, centered rows, collections on "All"
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for each of these)
- **Arcade's covers at one height:** every console's covers are as tall as a GameCube box at the chosen size, each as wide as its shape (Nintendo 64 boxes are wider, not shorter); rows are centered. The line under a game is one line, so it never lifts the cover out of line.
- **Play time added by hand:** a game's panel can add time played outside Digitify (hours and minutes), kept apart from what Digitify counts (migration 17: `extra_seconds`) and shown as part of the total ("… added by you"). The statistics' days keep only what Digitify counted. The line under a game shows its console or store and then its play time, so play time no longer takes the console's place (Arcade, Home's rows, Big Picture).
- **Home:** "(Library)" and "(Arcade)" sit beside the golden Featured today and Game of the day banners, not inside them.
- **Library:** the view's Find, Select, Size and Sort sit in one toolbar with the section buttons, like Arcade's (they wrap to a second line when the window is narrow); layouts, filters, shelf options and Arrange stay above the items. Library's title, description and section buttons arrived with a pop-in (dropped in D-044).
- **Grid rows centered:** each row of the grid is centered on its own, so rows of different widths (mixed shapes, the last row) don't leave one edge further out than another.
- **Collections open on "All":** inside a collection the filter (All, Digital, Collections…) starts at All every time and isn't carried from the view before or remembered.

### D-042 · Home's order and labels, slim featured cards; Library's own header
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for this order, labels and layout)
- **Home's default order:** Discs, Library sections, Featured today, Game of the day, Favorites (Library), Favorites (Arcade), Continue watching, Continue playing, Pick up where you left off, Recently added, Recently opened (kept, after Recently added), Statistics. A Home still in an earlier default order moves to this one; one arranged by hand keeps its order, with new sections at their default places.
- **Labels:** each section says where it's from, "(Library)", "(Arcade)" or "(Library & Arcade)" for Statistics, on Home, in Customize Home and in Big Picture.
- **Featured today and Game of the day** are slim cards (a smaller cover, a two-line description, smaller buttons). Featured today can be a photo, with View opening it in the image viewer.
- **Library's header:** above the section buttons, like Arcade's: its logo (Arcade's shape, the accent's colors), "Library" and a line about it, on every page with the section buttons (the views, Music, Tags, Discs). The section buttons are Arcade's view buttons (the same segmented control and size), with each section's count. Each view's own title stays under them, a step smaller, with its plain badge (D-041's colored badge moved up to the Library logo).

### D-041 · Home with Arcade, games in the statistics, what Digitify does while a game runs, Library like Arcade
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for all of it; chose low tiles, all four Arcade sections, Library laid out like Arcade, and quitting without counting play time)
- **Home:** the Library sections are low cards, up to six to a row, with Arcade among them (its covers and game count). New sections, each movable and hideable in Customize Home: Continue playing (last played games), Favorite games, and Game of the day (one game a day, like Featured today). In a game row, the cover opens the game in Arcade (`/arcade?game=<id>`) and ▶ starts it.
- **Statistics:** time played counts like reading, watching and listening: a fourth series, Playing (a magenta checked against the other three for normal and colorblind vision in light and dark), in the month and year tiles and the 14-day chart; Most played games this year; Games among Your library. Migration 16 adds `arcade_activity` (day, game, seconds), recorded when a session ends; earlier play stays in each game's total only.
- **While a game runs** (Settings › Arcade): stay open and silence the music (the default; Home's music button, the title bar's mute button and Big Picture's menu switch it back on or off for the game, and it comes back when the game ends), hide and come back after (D-035's behavior), or close Digitify completely once the game starts (it stays closed; play time isn't counted, and Settings says so).
- **Library like Arcade:** the header's badge is a colored tile like Arcade's; the toolbar runs views, filters, a "Find in this view" box, Select, Size, then Sort on the right, with Arcade's look. Nothing was removed (layouts, shelf options, Arrange and the category buttons stay). A view narrowed by Find can't be dragged into a custom order (the hidden items would lose their places).
- **Pop-in:** Arcade's games pop in like the library's items when the view, sort or search changes; Big Picture's Arcade pops a new console's games in.
- **Big Picture:** its Home has the Arcade tile and the three game sections (A plays), its statistics include games, and its menu has a Music on/off switch (during a game, for the game).

### D-040 · Store games opened through the Windows shell
- **Date:** 2026-11-07 · **Approved by:** project owner (reported Epic games opening File Explorer)
- **Fix:** on Windows a store game's link was handed to `explorer.exe`, which opens Epic's link (it has a query string: `?action=launch&silent=true`) as a folder instead, so File Explorer came up instead of the game. Links and app targets now go to the Windows shell itself (`ShellExecuteW`), which hands each to the program registered for it (Epic Games Launcher, Steam, the Xbox app). Linux still uses `xdg-open`. Web links (Online services) use the same helper.

### D-039 · Fixed categories; Epic games found; Default cover
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for fixed categories; chose built-in names back, custom fields out of view and Default cover for every game)
- **Categories are fixed:** Settings › Categories only puts them in order and shows or hides them, like Arcade's views. They can't be renamed, re-iconed, created or deleted, and custom fields can't be added, so the library keeps its structure. Migration 15 gives the built-in categories their own names, icons and reading directions back; categories made earlier by the user stay, fixed. Custom fields are no longer shown, edited or searched; their values stay in each item's metadata. Supersedes the category editing of D-004 and D-005.
- **Epic games:** a main game's `MainGameAppName` is empty in Epic's manifests, which was taken for add-on content, so no Epic game was found. Fixed.
- **Launcher art:** a PC game's cover comes from its launcher: Steam's cache and the Xbox app's logos on this computer; with "Download covers", the art Epic's catalog cache (`catcache.bin`) or Heroic's library cache names, and Steam's by app id.
- **Default cover** (a game's panel and Select): puts the game's own cover back after a picture of the user's: its launcher's for PC games, Dolphin's, GameTDB's or libretro's for the others.

### D-038 · Arcade's views: their order, which show, one "All games" or two
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for this order and these settings)
- **Views, in their default order:** All PC games, All ROM games, Steam, Epic Games, Xbox, Wii, GameCube, Nintendo 64, Favorites. A store's view shows only where the store exists: Epic Games and Xbox on Windows, Heroic (after Xbox) on Linux. Big Picture's tabs (LB/RB) follow the same list.
- **Settings › Arcade:** the views are put in order by dragging or with the arrows, and each can be switched off. A switch combines All PC games and All ROM games into one "All games" view, at the first of the two places; separating them again puts both back there. Off by default.
- **Saved views:** the order is kept with every view, those of the other system included, so a settings file moved between Windows and Linux keeps its order. A view saved before D-038 as "PC" opens as All PC games; a hidden or missing view falls back to the first one shown.

### D-037 · Arcade: PC store games; reordering per console; sizes; a centered grid
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for these; chose Steam + Heroic on Linux, watching for the game's own program, and local art first then Steam's)
- **PC games:** installed games only, read from each store's own files: Steam (Windows and Linux: `libraryfolders.vdf`, `appmanifest_*.acf` with the fully-installed flag; its software and tools left out by the type in `appcache/appinfo.vdf`), Epic Games (Windows: the launcher's `.item` manifests, add-ons and unfinished installs left out), the Xbox app (Windows: `.GamingRoot` / `XboxGames` folders, `MicrosoftGame.config` and the package identity → `shell:AppsFolder\<family>!<app>`), Heroic Games Launcher (Linux: its Epic and GOG `installed.json`). Console `pc` (migration 14). The list follows installs and removals by itself: a light check of the stores' records every 20 seconds.
- **Starting them:** through their store (`steam://rungameid/…`, `com.epicgames.launcher://…`, `shell:AppsFolder\…`, `heroic://launch/…`). Digitify then watches for a program running from the game's install folder (its program, working folder or command line — Proton games show their Windows path there); once it's seen, Digitify hides and goes quiet and counts play time, and comes back when no program from that folder is left. A game not seen within 90 seconds leaves Digitify as it was, with a note.
- **Covers:** Steam's cached library art and the Xbox app's installed logos first; Steam's public art by app id with "Download covers"; Epic and Heroic games keep a drawn cover or a picture of the user's.
- **Taking a store game off the list** hides it (it's still installed, so a search would find it again); Emulators & folders can show the hidden ones again.
- **Custom order per console:** dragging works in any console's view (and with a search): the games shown trade places among themselves; the others keep theirs.
- **Size:** Arcade has its own cover size slider. Its grid, and the Library's grid, sit centered instead of hugging the left edge.
- **Select** shows whenever a view holds anything to select, collections included (also in the Collections filter); Ctrl+A selects the collections too.

### D-036 · Collections: selected, placed and deleted like items
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for it; chose deleting a collection to keep what's inside, and collections anywhere among the items in a custom order)
- **Selecting:** in every view, a collection among the items can be selected like an item (click, Shift+click ranges, Select all). Item-only actions (tags, edit, cover, playlist) apply to the selected items; Move moves collections too (inside another collection of their category, or to its top); Remove deletes the selected collections — their items and collections move up one level, nothing leaves the library — and removes the selected items as before, with one confirmation.
- **Custom order:** a collection takes a place among the items like any of them, dragged into place; collections never placed stay first. Places are stored per view in `custom_order_collections` (migration 13), sharing one count with the view's items; an order of items alone (the Arrange dialog) leaves the collections' places as they were.

### D-035 · Arcade, more: folders, N64 covers, selecting, custom order, quiet while playing; dragging in the Library
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for these; chose libretro-thumbnails for N64 covers, "hide and go silent" while playing, and dragging covers in place in the Library)
- **Game folders per emulator:** each emulator's folders can be changed, removed or added in Arcade, replacing the ones read from its settings (`arcade_emulator_folders`, migration 12), and set back to the emulator's own. A game that isn't in any game folder anymore is hidden as missing, with its play time kept.
- **Covers:** after Dolphin's cache and GameTDB, libretro-thumbnails (the box-art collection RetroArch uses, on GitHub) for every console, by the game's No-Intro/Redump name: the file's name first, then the title with the usual regions. Online only when covers are downloaded (the same switch).
- **Selecting:** "Select" in Arcade for favorites on or off, finding covers again, and removing games from Digitify (with a confirmation; files are never deleted). A game can be renamed in its panel.
- **Custom order:** "Custom order" sort; games are dragged into place while all show (`arcade_games.position`).
- **While playing:** Digitify hides (out of the taskbar) and goes silent — the menu music is held and the music player paused — and comes back where it was, focused, with the music carrying on, when the game closes (D-034's process watch).
- **The game panel** is drawn above the page, so it no longer moves when the page scrolls.
- **Library:** in a custom order, covers are dragged straight to a new place in the grid, list, shelf and detailed views (the Arrange dialog stays). Both use one pointer-based drag (`lib/gridDrag`): a press becomes a drag after a few pixels, a copy follows the pointer, a line shows where it lands, the view scrolls near its edges.

### D-034 · Arcade: a launcher for the emulators' games
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for "Arcade" beside Home and Library, a universal launcher for Dolphin and Project64; chose RMG for Nintendo 64 on both systems and GameTDB covers)
- **What:** a third section in the title bar (and in Big Picture's menu) listing the games of the emulators installed on the computer, and starting the chosen one in its emulator, which runs with its own settings. Digitify never ships, downloads or changes games, BIOS files, emulators or their settings.
- **Emulators:** Dolphin (GameCube, Wii) on Windows and Linux (installed, portable, on the PATH, or Flatpak); Project64 (Nintendo 64) on Windows only; RMG, Rosalie's Mupen GUI (Nintendo 64), on Windows and Linux, so both systems play the same games. Found where they're usually installed, or pointed at by hand. When both N64 emulators are there, the user picks which one plays.
- **Games:** from the folders set up in each emulator (Dolphin's `Dolphin.ini` `ISOPaths`/`ISOPath<n>`/`RecursiveISOPaths`; Project64's `Config\Project64.cfg` `[Game Directory]`; RMG's `mupen64plus.cfg` `[Rosalie's Mupen GUI RomBrowser]`) and folders added in Arcade. Recognized by their headers: ISO/GCM/CISO, RVZ/WIA, WBFS disc headers (ID and title), WAD and GCZ by file name; N64 ROMs in any byte order (.z64/.v64/.n64). Only headers are read. A game whose file is gone is kept as missing, with its play time.
- **Launching:** `Dolphin -b -e <game>` (closes with the game), `Project64 <rom>`, `RMG --quit-after-emulation <rom>`; one game at a time; play time and sessions are counted until the emulator closes (starts under 5 seconds don't count), and Digitify comes back to the front.
- **Covers:** Dolphin's own cover cache first, then GameTDB by the disc's ID (GameCube and Wii; on by default, switchable — an online exception like D-028), or a picture the user picks. Nintendo 64 games have a drawn box unless given a picture.
- **Data:** `arcade_emulators`, `arcade_folders`, `arcade_games` (migration 11); games aren't library items.

### D-033 · Pictures and the image viewer
- **Date:** 2026-11-07 · **Approved by:** project owner (asked for a Pictures category and an image viewer; chose albums from folders, and a slideshow, photo info, rotate and flip, and album cover / Home background)
- **Category:** Pictures, a new kind of category (`image`), right after Everything. Images are imported as photos, each an item of its own; a picked folder and its subfolders become nested albums (collections). A folder of images becomes a book only when a book or comic category is picked, or through "Book from images…".
- **Formats:** JPG, PNG, WebP, GIF (animated in the viewer), BMP and TIFF (converted for the viewer). AVIF and HEIC aren't imported: they can't be decoded for thumbnails without native libraries.
- **What's read:** EXIF date taken, camera, lens, exposure, GPS location and orientation; the file's date when there's no EXIF date. Thumbnails are upright (EXIF orientation). Cards are wide, tall or square by the photo's proportions. Pictures sort by date taken by default.
- **Image viewer:** full window; zoom (wheel, buttons, keys, double-click) and drag; previous/next through the album or view it was opened from (buttons, arrows, swipe); slideshow (3–20 s per photo); info panel; turn and mirror (stored in Digitify, applied to thumbnails, never to the file); use as album cover; use as Home background (removable in Customize Home). Controller: left/right, A zoom, X slideshow, Y info, LB/RB zoom, B back. In Big Picture, photos open in the same viewer.

### D-032 · Linux: a local page hosts YouTube's player
- **Date:** 2026-11-07 · **Approved by:** project owner (chose a local server over opening YouTube videos in the browser)
- **Why:** on Linux the interface is a `tauri://localhost` page, which sends no Referer; YouTube's embedded player refuses to play without one (error 153). Windows (`http://tauri.localhost`) is not affected.
- **What:** on Linux only, the player's frame loads a small page from `http://localhost:<port>` that embeds YouTube's player and passes its IFrame API messages to and from Digitify (so Digitify's and Big Picture's buttons still work). The rest of the app stays a `tauri://` page: serving the whole interface over http would have made it a remote page in Tauri's eyes, with every command needing to be declared.
- **Limits of the server:** that one page only, for YouTube's embed addresses only (`https://www.youtube-nocookie.com/embed/…`); loopback only; requests must name the server as `localhost:<port>` or `127.0.0.1:<port>` (no DNS rebinding); the port is picked by the system at first use and held from then on; strict Content-Security-Policy with a fresh nonce, framed only by Digitify. It starts the first time an online YouTube item is opened.
- **Decoding:** YouTube sends H.264 to WebKit, which needs GStreamer's libav plugin; the `.deb` depends on `gstreamer1.0-libav` and `gstreamer1.0-plugins-bad`, and the Arch script installs `gst-libav` and `gst-plugins-bad`.

### D-031 · Linux, built by GitHub Actions
- **Date:** 2026-11-06 · **Approved by:** project owner (asked for a Linux installer; chose GitHub Actions to build it, and the whole app, disc drives included). Widens D-011: Windows 11 stays the main target, Linux x64 is now built too.
- **Packages:** a `.deb` (it depends on the distribution's `mpv`, `ffmpeg` and `udisks2`) and an AppImage (which needs `mpv` and `ffmpeg` installed, and carries its own GStreamer for the web view's sound), built on Ubuntu 22.04 by `.github/workflows/build.yml`, which also builds the Windows installer. PDFium ships with the app (`scripts/fetch-deps.sh`, pinned and hash-checked, scanned for decryption code like on Windows). The system programs Digitify starts (mpv, ffmpeg, xdg-open, udisksctl) get the system's environment back, without the library paths the AppImage sets for itself; otherwise they load the AppImage's older libraries and fail on newer distributions such as Arch. WebKitGTK's DMA-BUF renderer is turned off only with NVIDIA's own driver; Intel, AMD and other Mesa drivers keep it, as it draws much faster. The video window takes no mouse input (an empty X input shape), so the pointer always reaches the player's controls, and the player page is black rather than see-through. The Web Audio context for interface sounds stays awake on Linux: WebKitGTK wakes a sleeping one by waiting on GStreamer in the page's thread, which froze the player at the first click sound.
- **What differs on Linux:**
  - **Video:** mpv draws into an X11 window inside Digitify's (`--wid`); Digitify runs on X11, through XWayland on Wayland desktops. That window sits above the page, so the player keeps the video clear of its bars while they show, out of the way while a menu is open, and behind the opening curtain until the first frame.
  - **mpv's control channel** is a Unix socket instead of a named pipe.
  - **Disc drives:** `/dev/sr0`… (shown as "sr0"), through Linux's CD-ROM calls: disc present, table of contents, CD-Text, raw audio sectors, the DVD copyright descriptor (to detect protection only, D-007), eject; a data disc is mounted through udisks when the desktop hasn't.
  - **API keys** go to the desktop's keyring (Secret Service) instead of DPAPI.
  - **The browser and the file manager** open through `xdg-open`; external drives are recognized by their file system's UUID; the private media scheme is `digitify://localhost`.
- **Not verified yet:** none of this has run on a real Linux machine; the first builds are the check. Disc drives can only be tried with real hardware.

### D-030 · Big Picture of its own, collections among the items, motion, light mode
- **Date:** 2026-11-06 · **Approved by:** project owner (asked for the changes)
- **Big Picture's mouse:** in selection mode the mouse also drives Big Picture's round cursor (the system pointer hides inside the window); it shows when the mouse moves and goes when the controller or keyboard moves the selection.
- **Big Picture's online player:** online items (D-028) play in a Big Picture screen of its own (`/bp?screen=online`), not the regular app's page: the service's official player with its colored frame, and big buttons a controller reaches (play/pause, 10 s back and ahead, "Open on …"; X plays or pauses, LB/RB go back or ahead). The buttons talk to the embed through each service's documented messages: YouTube's IFrame API (`enablejsapi=1`), SoundCloud's Widget API; Spotify's embed answers the same kind of messages (best effort). Videos from the library and the readers keep their own full-screen players, as before.
- **Big Picture's Home** has Home's sections, in the order and with the ones hidden set in "Customize Home": Library, Featured today, Favorites, Continue watching, Pick up where you left off, Recently opened, Recently added, Statistics (with its charts). Discs stays on the regular Home. Every row has arrows at its ends for the mouse and the cursor (the selection scrolls rows by itself).
- **Collections among the items:** a category's (or collection's) filter is All, Digital, (Online in Music and Videos) and Collections. "All" puts its collections first, among the items and as wide as a horizontal video, in every layout; "Collections" shows them alone. The row of collections above the items is gone.
- **Motion:** changing category, view, filter, sort or a music tab brings the content in with a fade and its covers popping into place row by row; Home's sections and Big Picture's screens and rows come in one after another; an item's cover pops in. "Animations" in Settings turns it all on or off ("Reduced" keeps gentle fades only).
- **Light mode for slower computers** (Settings): no blur, reflections, big blurred backdrops, heavy shadows, glows or animations (spinners still turn), and fewer covers drawn ahead while scrolling.

### D-029 · One item per file; no shelves, physical copies or catalog; where a link came from
- **Date:** 2026-11-06 · **Approved by:** project owner (asked for the changes; chose keeping physical-only items, shelves into collections, one item per file, and a disc format field)
- **Downloads from YouTube and Spotify:** asked for and declined (YouTube's terms forbid it and its files sit behind technical protection; Spotify's are DRM-protected, D-007). The owner then kept links as online items (D-028) and turned down the lawful alternatives offered (replacing an online item with an owned file, Internet Archive, Vimeo downloads the author allows, Google Takeout). The owner later decided YouTube downloads go in (D-133).
- **Removed:** "On the shelf" and "Not digitized" filters, Shelves (page, Home section, "Add to shelf", smart shelves), "Catalog a physical item" (Add menu, Home, and "Catalog this disc" on the Discs page) and "Your copies" (with "Add physical copy" and "Add files to this item"). The shelf view layout stays.
- **Each file is its own item** (a series keeps its episodes, and a book of images is one file set). An item's page shows its file in a "File" panel (where it is, Show in folder, Arrange pages for image books).
- **Migration (schema 9):** each hand-filled shelf became a collection of the same name in each of its items' categories; an item already in a collection kept it and got the shelf's name as a tag. Smart shelves were rules, not lists, so nothing moved (their rows stay in the database, unused). Every digital copy past an item's first became an item of its own with the same details, cover, people, tags and collection, told apart by its format. A film's DVD or Blu-ray physical copy became its disc format. Items recorded only as physical copies stay as items without files. Nothing is deleted; the library is backed up before upgrading.
- **Disc format:** "Disc format" in Edit details for Movies & Series (None, DVD, Blu-ray, 4K UHD Blu-ray, 3D Blu-ray), shown as the case band on the cover; a title imported from a DVD or Blu-ray goes to Movies & Series with it set.
- **Filters:** All and Digital everywhere; Online too in Music and Videos (items added from a link that play online).
- **Where a link came from:** items from YouTube, YouTube Music, Spotify or SoundCloud wear the service's color as their cover's border and its name as a tag, in every view, on the item page and in Big Picture (YouTube red, YouTube Music coral, Spotify green, SoundCloud orange).
- **Menu music toggle:** its slash runs the same way as the interface sounds' off icon.

### D-028 · Import from URL: online items, and downloads only where allowed
- **Date:** 2026-11-03 · **Approved by:** project owner (asked for Import from URL; chose links with the services' own players, downloads only where allowed, and playlists through their own API keys)
- **Network (an approved exception to D-008):** Digitify goes online only when a link is pasted into "Import from URL", while an import runs, and while an online item plays in its service's player. Nothing else changed: no telemetry, no update checks.
- **Services and what each allows** (checked against their current terms and APIs, November 2026):
  - **YouTube and YouTube Music:** saved as online items and played in YouTube's embedded player (youtube-nocookie, with the app's origin, since YouTube refuses embeds that don't say where they are; "Open on YouTube" is always there for videos whose owners block embedding). Never downloaded: YouTube's terms don't allow it (changed by D-133: downloaded with yt-dlp). Without a key a link is looked up through YouTube's public oEmbed (title, channel, thumbnail) and a playlist stays one link; with a YouTube Data API v3 key, playlists are listed video by video with lengths and availability (up to 500).
  - **Spotify:** saved as online items and played in Spotify's embedded player (previews unless signed in to Spotify there). Never downloaded. With the owner's client ID and secret, a track's artists and length and an album's songs are listed; since February 2026 Spotify lists a playlist's songs only to its owner or collaborators, so other playlists are saved as one link. Spotify also requires the developer app's owner to have Premium.
  - **SoundCloud:** with the owner's client ID and secret (client-credentials flow), tracks and sets are resolved and a set's tracks listed; a track whose uploader made it downloadable is downloaded; everything else is an online item played in SoundCloud's widget. Without keys a link is saved as one online item.
  - **Direct links to audio or video files:** downloaded.
- **Three kinds of items:** local files; downloaded media (a normal managed file in the library folder, under `<Category>\Downloads`, available offline, with where it came from recorded); online items (no files, marked with a cloud on their cover and "Online, needs a connection" on their page, played at `/online/<id>`). They're all ordinary items (favorites, tags, shelves, sorting, search, covers, selection, Big Picture). An online song isn't a playable track, so "Add to playlist" isn't offered for a selection that includes one, and the library's music player skips nothing it can't play.
- **Duplicates:** the same thing from the same service (YouTube and YouTube Music count as one), or the same downloaded file (by its fingerprint), is skipped and pointed at the existing item; nothing is replaced, except that downloading something kept as an online item replaces that online item, carrying over its favorite mark, tags and shelves.
- **The queue:** two workers in the background; per-item progress, cancel (no half-downloaded files left) and retry; one failure doesn't stop the rest; requests to a service are spaced and a "slow down" answer is waited out once; errors are explained (removed, private or region-locked, no connection, keys refused, rate-limited, not a media file).
- **Playlists:** importing a music playlist can make a Digitify playlist of its songs that are available offline, in the original order.
- **Keys:** entered in Settings › Online services, stored encrypted for the Windows account (DPAPI) in the config folder, never sent back to the interface or written to logs.
- **Not done, on purpose:** no downloading from YouTube (changed by D-133) or Spotify, no stream capture, no scraping of web pages, no signing in to the services.

### D-027 · Tracks instead of albums, Videos apart from Movies & Series, selections that fit
- **Date:** 2026-11-03 · **Approved by:** project owner (asked for the changes; chose "Tracks, Artists, Playlists…" tabs, moving loose videos automatically, two rounds, and links plus their own API keys for importing from URLs)
- **Music without albums:** each track is an item of its own, with its own cover (the album's art), artist, favorite mark, tags and shelves; the album's name stays as a detail. Playlists are the way to group music. Music's tabs: Tracks (the library view, with every layout, sort and selection; Play and Shuffle play the view in its order), Artists (a filter, not a container), Playlists, Recently played, Favorites. A track keeps one `track` part, so playlists, favorites and plays still point at the same rows.
- **Migration (schema 7):** every album's tracks became items, copying the album's cover, people, tags, shelves and favorite mark (an album that was a favorite makes its tracks favorites); each track's file moved to its own copy of the album's version. A track's own artist became its item's artist. Nothing is deleted, and the library is backed up before upgrading, as with every migration. Audio CDs cataloged from a drive become one item per track too, each noting the CD.
- **Videos and Movies & Series:** a built-in **Videos** category for clips, recordings and personal videos: Play only (always from the start, no Resume, no watched mark, not in "Continue watching"), horizontal covers by default and vertical on request. **Movies & Series** keeps progress, Resume and the watched mark, and its covers are always vertical. On upgrade, videos that weren't a series, had no year and sat in no collection moved to Videos. On import, a video with a year goes to Movies & Series and one without to Videos; a category picked in the import dialog applies to the files it can hold. Moving an item between them adapts its cover.
- **Category order:** Everything, Music, Videos, Movies & Series, Books, Comics, Manga, Favorites, Shelves, Tags (Home, the category strip and Big Picture). An order the owner arranged themself is kept, with Videos after Movies & Series.
- **Selections that fit:** the core decides what a selection allows beyond what every item takes (favorites, tags, shelves, moving, the year, a cover image, removing): "Add to playlist" only when every item is a track, a cover shape only when they all take the same shapes (music square/CD, Videos horizontal/vertical), a series name only for books and comics. The bulk bar asks the core on every change, and the core refuses anything else, so both follow one set of rules. Mass edit adds "Cover…": one image for every selected item, and the shape.
- **Also:** sort by duration (shortest or longest first; items without a length last), Play as the main action on a track's page with Favorites as a neutral button, Home's "Add to library" as a small + next to Customize Home, and interface sounds as a compact toggle.
- **Second pass (owner's requests):** one art height in every grid, so covers are the same size in every category; the carousel runs to the window's edges with faded ends; videos open and close behind a curtain with the item's artwork; the menu music is switched on or off (a toggle on Home and in Settings), never played or paused, and with it off the music capsule says nothing is playing.
- **Import from URL (next round):** links from YouTube, YouTube Music, Spotify and SoundCloud are kept as online items with their official players, clearly marked as needing a connection; files are downloaded only where the provider allows it (SoundCloud tracks their uploader made downloadable, direct links to media files). Playlists are listed with API keys the owner enters in Settings. Digitify goes online only when a link is pasted (an approved exception to D-008).

### D-026 · Title bar navigation, cover colors, credit
- **Date:** 2026-10-31 · **Approved by:** project owner (asked for each)
- The title bar has Home and Library, as Big Picture does (the labels give way to icons in narrow windows); the search box sits next to them. (Its back and forward arrows went in D-138: each page has its own Back.)
- Home has a "Discs" section so disc features are visible without a drive; "Featured today" has its own badge.
- In Big Picture's cursor mode only the cursor selects.
- A cover without artwork can be given a color on the item's page (stored as the item's cover color until it gets artwork); CDs stay round everywhere.
- Settings end with a link to Digitify's page on GitHub (D-172).

### D-025 · Big Picture: a TV interface for controllers
- **Date:** 2026-10-31 · **Approved by:** project owner (chose each option)
- **Interface:** its own full-screen interface for the TV, like Steam's Big Picture: Home (continue, categories, recently added, favorites), the library by category (LB/RB to switch), an item's page (Read, Play, Play album with its tracks, favorite), search, and a menu. Always dark, big type, a ring around the selection.
- **Controllers:** Xbox and PlayStation controllers, wired or Bluetooth, through the Gamepad API of WebView2 (no extra software). Button names and symbols follow the controller in use.
- **Moving around:** by selection (the D-pad or left stick moves to the nearest item in that direction) or with a cursor (left stick moves it, right stick scrolls, A clicks); chosen in the Big Picture menu, with the cursor's speed.
- **Where the controller works:** in Big Picture and in the readers, the video player and the music started from it. In the readers and the player each button presses a keyboard shortcut (Settings › Keyboard), so changed keys keep working. Not in the normal interface.
- **Typing:** an on-screen keyboard for search (X deletes, Y types a space).
- **Entering:** a controller button in the title bar, or the Xbox / PS button; because Windows may keep the Xbox button for its Game Bar, Start + Select together do the same. Leaving: the menu's "Exit Big Picture" or the ✕ at the top.
- **Also in this round (owner's requests):** a "Watch again" button at the end of a video; horizontal covers as tall as vertical ones (the grid lays out rows of one height; Home's rows, the shelf, the detailed view and the carousel follow); a track only once per playlist (repeats removed, schema v6), with checkmarks in "Add to playlist" and a dialog to remove it or keep it; covers gliding into place when the layout changes (view transitions); Midnight shows no theme choice and no light/night switch; Settings centered.

### D-024 · Views that stay put, custom order, dragging, cover shapes
- **Date:** 2026-10-31 · **Approved by:** project owner (asked for each of these)
- **Same view everywhere:** the layout (grid, shelf, list, detailed, carousel) and the copies filter (All, On the shelf, Digital, Not digitized) are shared by every view and remembered. Settings › Appearance › "Same view in every category" turns this off to keep one per category.
- **Sorts are remembered** per view. Every view (except search) also has **Custom order**: "Arrange…" lists its items to drag into place (or send to the top or bottom, or start again from another sort). The order is kept per view in a new `custom_order` table (schema v5); items added later come after the arranged ones. On a hand-made shelf, "Shelf order" is arranged the same way.
- **Dragging to reorder** wherever things can be put in order: Home's sections (Customize Home now shows them as a list), categories and their custom fields, playlist tracks and the custom order. The arrows stay for the keyboard.
- **Playlists:** each has a menu (Play, Add music…, Edit tracks, Rename, Delete); "Add music" searches the whole music library and adds the picked tracks. The music category reopens on the tab used last.
- **Cover shapes:** albums as square covers or round CDs, videos as vertical posters or horizontal frames, as a default in Settings › Appearance and per item on its page (stored in the item's `metadata.coverShape`).

### D-023 · Phase 5: what personalization includes
- **Date:** 2026-10-31 · **Approved by:** project owner (picked from bundled options; the keyboard-shortcut editor was already in the roadmap)
- **Looks and palettes:**
  - **Cinematic returns as an optional look** (D-015): charcoal glass surfaces, an amber accent, Inter with expanded Archivo headings, light and dark. It restyles the same layout; Breeze stays the default (D-016).
  - **Breeze palettes:** Sky (the original), Sunset (warm, with a coral accent), Midnight (pure black, always dark) and High contrast (black and white with strong edges, accent text at 7:1).
  - A look or palette brings its own accent unless the accent was changed by hand.
  - Not chosen: an interface font setting, a picture of your own behind Home.
- **Shelf materials** for the shelf view: Breeze (as before), Wood, Glass (with reflections) and Dark metal (a pegboard). They're drawn with CSS and an SVG noise filter for the grain; no image files. Not chosen: a material per shelf.
- **Home:** its sections can be reordered and hidden ("Customize Home"). Two new sections:
  - **Featured today:** one item with artwork, picked anew each day (unfinished items first), with its description and Read/Play.
  - **Statistics:** time spent reading, watching and listening this month and year, the last 14 days, what was finished, the most played artists and the library's make-up. Time is recorded while a reader is open and in use (it stops after 5 minutes without a page turn or input) or while a video or music plays, in a new `activity` table (schema v4). It never leaves the library.
  - Not chosen: a row of any shelf, tag or collection; a "recent music" section.
- **Layouts:** a **Detailed** view (the brief's "large artwork, description and metadata") and a **Carousel** view (covers in a 3D row).
- **Smart shelves:** shelves that fill themselves from rules (category, kind of media, tags, year, creator, title, format, progress, favorite, copies, added or last opened within some days), matching all or any, with an order and an optional "only the first N". The rules live in the shelf's `settings`; the shelves table didn't change. Not chosen: a personal status and star rating.
- **Keyboard shortcuts:** every shortcut is listed in Settings › Keyboard by where it works (everywhere, library views, readers, video player). Keys can be added, removed and reset; a key already in use asks before it moves. New everywhere-shortcuts: Home (Alt+Home), Settings (Ctrl+,), and the music's play/pause (Ctrl+P), next and previous (Ctrl+Shift+→/←).

### D-022 · Optical discs: Digitify's own disc layer
- **Date:** 2026-10-31 · **Approved by:** project owner (chose the own disc layer over an mpv build with libdvdnav/libbluray; offline-only ripping and titles)
- **Decision:**
  - **Reading:** Digitify reads disc structure itself in Rust through Windows: the drive list and inserted media, an audio CD's table of contents and CD-Text, a DVD's titles, chapters and languages (IFO files), and a Blu-ray's playlists, clips, chapters and languages (MPLS files).
  - **Playing:** the bundled mpv plays the unencrypted streams (DVD VOB, Blu-ray M2TS); audio CDs play straight from the disc through Digitify's media server. There are no interactive disc menus: titles and chapters are picked in Digitify.
  - **Importing:** FFmpeg (already bundled) remuxes a DVD or Blu-ray title into MKV with its chapters, and encodes ripped CD audio to FLAC (or keeps WAV).
  - **CD verification:** every block of audio is read twice and compared; mismatches are re-read until two reads agree, and tracks that never agree are reported. Fully offline; no AccurateRip.
  - **CD titles:** CD-Text when the disc has it, otherwise "Track 1, Track 2…" to edit. No online lookups (D-008).
  - **Protection (D-007):** DVDs are checked for CSS (the drive's copyright descriptor, or scrambled sectors), Blu-rays for AACS/BD+ (their `AACS` and `BDSVM` folders). Protected discs are never played or imported; they can still be cataloged in one click.
- **No new dependencies**, and no GPL disc libraries.
- **Testing:** the development PC has no optical drive, so drive I/O is tested with generated disc structures and simulated sector reads until the owner tries real discs.

### D-018 · TV series: one item per series
- **Date:** 2026-10-31 · **Approved by:** project owner (chose "one item per series" over "one item per episode")
- **Decision:** a series is one library item. Its episodes are parts (`parts.kind = 'episode'`, with season and episode numbers), each with its own progress and watched mark. The grid shows one poster per series; "Continue watching" offers the next episode.
- **Import:** video files are grouped into a series by their folders and by names such as `S01E02` or `1x02`. A single film stays an item of its own.
- **Tradeoff:** an episode can't carry its own tags or shelves; the series does.

### D-019 · Chapters inside comic and manga volumes
- **Date:** 2026-10-31 · **Approved by:** project owner (chose "detect and mark" over "one item per chapter")
- **Decision:** a volume's chapters are detected from the folders inside its archive or image folder. You can also mark the page where a chapter starts, rename chapters, or remove them. Chapters appear in the page reader's contents and on the item page.
- **Series:** volumes are items of a series (the `series` field and number, or their collection), with "Next volume" at the end of a book.

### D-020 · Music player: mini-player in the title-bar capsule, played by mpv
- **Date:** 2026-10-31 · **Approved by:** project owner (chose the title-bar capsule over a bottom bar or a separate window)
- **Decision:** while library music plays, the title-bar music capsule becomes the mini-player (cover, title, pause, next) and opens "Now playing" with the queue. Ambient music pauses while your music plays.
- **Engine (engineering choice within D-002):** library music plays through a second, audio-only mpv process. mpv gives true gapless playback and reads every format FFmpeg reads (including ALAC, APE and WMA, which the WebView can't play).

### D-021 · Page transitions: 3D turn and page curl
- **Date:** 2026-10-31 · **Approved by:** project owner (chose "3D turn and curl" over "3D turn only")
- **Decision:** the page reader gains two transitions beside slide and fade: a 3D turn around the spine, and a realistic page curl drawn with WebGL that can be dragged from a page corner. Both are off with reduced motion.
- **Limit:** ebooks keep their slide: their pages are live HTML laid out by foliate-js, which can't be curled.

### D-017 · Comic archives: RAR through the UnRAR library
- **Date:** 2026-10-31 · **Approved by:** project owner (chose "unrar" over 7-Zip as a separate program)
- **Decision:**
  - **CBR (RAR):** RARLAB's official UnRAR source, compiled into Digitify through the `unrar` crate. It reads every RAR version.
  - **CB7 (7z):** `sevenz-rust2`, pure Rust (Apache-2.0), built for reading only.
  - **CBT (TAR):** the `tar` crate.
  - Archives are recognized by their contents, so a RAR named `.cbz` (or the reverse) still opens.
- **License:** the UnRAR license is free, commercial use included. Its only restriction is that the code may not be used to create RAR archives. That fits D-003 (no GPL code linked, nothing limited to non-commercial use). The license text ships in the third-party notices.
- **Alternative considered:** 7-Zip as a separate helper program. It would cover RAR, 7z and TAR with one program, but it is heavier and slower page by page.

### D-016 · Visual identity: Breeze, with ambient music (replaces D-015)
- **Date:** 2026-10-30 · **Approved by:** project owner (requested a Wii-era console-menu style; chose concept "D · Breeze" on the visual concepts canvas to **replace** Cinematic)
- **Look:** an *original* style inspired by mid-2000s console menus:
  - bright, airy and rounded, with glossy gel buttons, big category tiles and soft blue glows
  - Nunito typeface, bundled with the app
  - light by default, with a night (dark) variant
  - no Nintendo designs, logos or assets are used
- **Ambient music:** plays while browsing.
  - **Default track:** "Morning Lounge", an original piece written for Digitify and generated live with Web Audio. A fixed theme alternates with improvised passes, so nothing is downloaded or licensed.
  - **Defaults:** on, at 40% volume.
  - **Controls:** a capsule in the title bar (play/pause, mute, volume). Settings › Ambient music offers on/off, volume, the source (Digitify original or your music: files, folders, or albums from the Digitify library), shuffle, and "pause when minimized" (on by default).
  - **Ducking:** pauses automatically while Digitify plays video (and, from Phase 3, any media).
- **Name (2026-10-31, owner's request):** the original theme is shown as "Digitify Main Menu Music" (it was "Morning Lounge").
- **Interface sounds:** soft hover and press tones. On by default, with a switch in Settings.
- Cinematic could come back later as an optional theme (Phase 5), only if requested. It did, as an optional look (D-023).

### D-015 · Visual identity: Cinematic (superseded by D-016)
- **Date:** 2026-10-30 · **Approved by:** project owner (chosen from the visual concepts canvas)
- **Decision:** Concept A, "Cinematic":
  - dark-first, with a full light mode
  - deep charcoal surfaces, glassy panels, amber accent by default (the user can change it)
  - expanded Archivo display type over Inter for the interface
  - artwork-forward cards, and covers standing on dark shelves
- **Fonts:** bundled with the app (no online font loading, D-008).
- **Not included:** other concepts' elements (e.g. warm wooden shelves) are not part of the identity. They could come back later as optional shelf appearances (Phase 5 customization), only if approved.
