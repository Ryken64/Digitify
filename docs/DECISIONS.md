# Decision log

Every product or architecture decision is recorded here with its reason. Anything not listed is either an internal implementation detail or still open (see **Open decisions** in [ROADMAP.md](ROADMAP.md)). New features and design changes are proposed first and only recorded here once the project owner approves them.

The decisions of versions 0.1 to 0.11, D-015 to D-184, are in [decisions/0.1-0.11.md](decisions/0.1-0.11.md). This file keeps the foundations (D-001 to D-014) and every decision from D-185 on, newest first.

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
  - Movies & Series from a link (D-241): a streaming service's page is read once when its link is pasted; a network copy's server (on the local network) is read when its link is pasted, when it plays, and asked whether it answers while its page shows.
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

### D-413 · Big Picture's hints follow what you use, with Kenney's drawings
- **Date:** 2026-12-26 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **The hints are those of what was used last** (`lib/input.ts`): the controller, the keyboard or the mouse, in Big Picture and its players and readers. The first press, stick push, key or real mouse movement changes them; media and modifier keys don't. With two controllers, the one pressed last says whether they're Xbox's or PlayStation's; Settings' Button names can still fix one.
  - **The drawings** are Kenney's Input Prompts 1.5 (CC0), only the ones used, as paths in `lib/inputArt.ts`. A button or key with no drawing (the Xbox and PS buttons, the touchpad) shows its name on a key.
  - **The keyboard gets a key for each button** in Big Picture, or its hints would have nothing to show: Q and E (LB, RB), Z and C (LT, RT), P (play or pause), S (search), F (favorite), M (quick menu), R (turn it). Not while typing, nor on the Search page, where letters write. The players and readers show the shortcuts they already had, as changed in Settings › Keyboard.
  - **Settings › Controller's test** draws the controller as The RYKEN Collection (the owner's own project) does: Xbox, DualSense or DualShock 4, as connected, its buttons lit, sticks and triggers moving; faded with none. The figures, every button and Listen to stay beside it, fixed in place (D-235).
- **Why:** the owner's request. Buttons of a controller nobody is holding say nothing.

### D-412 · Big Picture's Arcade: eight games in a row, only their covers
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Eight in a row**, each in its own shape and the row as wide as the page (`across` in `wall.ts`), 30 apart and 32 between rows: what the frame around the chosen one needs, no more.
  - **No names under them.** The panel at the bottom says the chosen one's, as before. Collections keep theirs, and so do games on Home and in Search.
  - Where eight wide boxes (Nintendo 64, Super Nintendo) would come out much smaller than they were, fewer go in the row: five, larger than before.
- **Why:** the owner's request: a clean wall that uses the page.

### D-411 · Casting in Big Picture
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **A screen of its own** (`/bp?screen=cast`) in place of the regular app's `/cast`: the film in its case over its ring, where it plays, how far along, play and pause, back 10 s and forward 30 s, the TV's volume and mute, Next episode (and the next one in 8 s at the end), Watch here and Stop casting.
  - **The controller:** X plays or pauses, LB and RB skip, LT and RT are the TV's volume.
  - **The way back** from any screen: a pill at the top with what's playing and where, and an entry in the quick menu, both only while something is cast.
  - **The player's Cast menu** is in Big Picture's size, and what's found is chosen as it comes, so A casts to it.
  - Big Picture's own music is silent on this screen.
  - Both screens share one remote (`features/player/castRemote.ts`). In both, pressing a skip several times adds up, though the TV hasn't said where it is yet.
- **Why:** the owner's request: it was the regular app's page, and the controller did nothing on it (D-202).

### D-410 · Big Picture's tabs divided by lines
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:** a thin line stands between tabs of different kinds: in Library, Collections | everything and its categories | Favorites | Discs; in Music, Now playing | songs, playlists and artists | Collections; in Arcade, Collections | all games and the consoles.
- **Why:** the owner's request: a small gap was all there was, and they read as one list.

### D-409 · Big Picture's music: lyrics, the player over games, and Stop and clear
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - Now playing has three more buttons, apart at the end of its controls, each with its name under it while it's chosen: **Lyrics** (only for a song that has them), **Undock over games** and **Stop and clear**.
  - **The lyrics** take the queue's place. Timed ones follow the song, and a click on a line goes there; plain ones are read. The right stick, down or the wheel moves them; five seconds later they follow the song again. Whether they're shown is remembered with the regular Now playing's panel.
  - **The floating player** is the same one as in the regular app. In Big Picture it shows while a game, or any other program, is in front, and is set aside while Digitify is: every page there has a player already. Its cover opens Big Picture's Now playing. The quick menu turns it on and off too (**Music player over games**).
  - After **Stop and clear** the selection waits on Now playing's tab.
  - A button that's switched on or off keeps the selection's light, here and everywhere in Big Picture: its class was written again as it changed, and the light went with it.
- **Why:** the owner's request; they were only in the regular app.

### D-408 · Big Picture opens with the cube held at Home
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:** the startup sets the cube itself facing Home, not only what it calls its front.
- **Why:** left on another side, it came back named Home but still turned (D-404), so the names on its sides faced away and couldn't be seen.

### D-407 · A video closed while it was still opening ends
- **Date:** 2026-12-25 · **Approved by:** project owner (a fix, found while testing D-406)
- **Decision:** leaving the video player, or opening another video, before mpv had finished opening ends that mpv too. Each opening has its turn (`PlayerState.turn`); one that finds its turn gone closes what it started.
- **Why:** it was left running, unseen, holding its file or its disc.

### D-406 · Discs in Big Picture
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Discs** is Library's last tab, and is in the quick menu: the drives and what's in them, playing a CD or a disc's titles, ripping tracks into Music, importing titles and files, a data disc's folders, and the protected and no-drive messages, all with the controller.
  - A disc put in while in Big Picture says so at the top, and opens there. A title played comes back to Discs, with the selection where it was.
  - It's the regular Discs page's own work underneath: what both need is in `features/discs/play.ts`.
- **Why:** the owner's request.

### D-405 · Sides made as a case's are, and nothing blurred around a cover
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **A case's side** is a solid colour taken from its cover, with a printed spine: a game's has its console's symbol and name and its title; a movie's its title and its disc's band; a book's its title and author between gold lines (`gl/backs.ts`, `drawSpine`). The rest of the sides and the backs without a drawing of their own are that same solid colour.
  - **A cover that doesn't fill its place** (Fit, or a picture of another shape) sits on a plain card in its colour, with a soft shadow, instead of a blurred copy of itself.
- **Why:** the owner's request, for games above all: the sides were the cover, smeared.

### D-404 · Big Picture: Show more stays where you are, whole glows, covers that come at once, and the cube at Home
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Show more** adds the next ones below, and the selection goes to the first of them; the screen doesn't go back to the top. Up to 2,000 in one list.
  - **The selection's glow** isn't cut at the edge of a row: where nothing fades, its window is as wide as the glow needs.
  - **Many covers at once:** the places on the page are measured again in the frame after a jump, not in turns (whole columns were missing for up to half a second); each cover is asked for once, what's on screen first, a failed one is asked for again soon, and small ones are kept smaller, so a long list takes well under half the memory it did.
  - **The cube** faces Home every time Big Picture opens, whichever side it was left on.
- **Why:** the owner's requests.

### D-403 · A video's cover is upright or wide as the video is
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Automatic**, the default: a video filmed upright has an upright cover, any other a wide one, in every view, on Home, in the players and in Big Picture. For videos added from now on and for those already there, from the size Digitify already keeps for each; a video turned by its phone counts as it's seen.
  - **Settings › Library › Video covers** has Automatic, Horizontal and Vertical, for all of them.
  - Any one video can still be given its own shape in Edit details, and that one stays, whatever the setting.
  - Movies and series keep their own setting.
- **Why:** the owner's request.

### D-402 · Controls that go away sooner, and videos from TikTok
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **The video player's, the readers' and the image viewer's controls** hide 1.4 s after the mouse stops, or 2.6 s after the controller's last press (it was longer). In Big Picture, B with the controls showing puts them away at once.
  - **TikTok** joins the sites Videos' From a link… takes: saved online, played in TikTok's own player for web pages, or downloaded, to play offline. Public videos only, as with every site: Digitify never signs in.
  - TikTok can refuse to play a video in its player for a while (too many asking from one connection). Digitify says so and has **Try again**; a downloaded copy doesn't depend on it.
  - **The online player's page fits the window**, whatever the video's shape: nothing to scroll. In Big Picture an upright video has an upright frame.
- **Why:** the owner's requests.

### D-401 · Big Picture: every button along the bottom for the mouse, and backs of their own for games, movies and series
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Every button named along the bottom** can be clicked, not only Back (D-400), in Big Picture's screens and in the players and readers. Where two buttons share a name (LB RB, LT RT, the arrows), each is its own. The controller's selection never goes to them, so Open and Favorite are for what was pointed at last. Cursor mode's A presses them too; in the players, Controls isn't named there, since A presses what's under the cursor.
  - **Turn it**, on a game's or an item's page, turns the thing over to its back with a click, and round again with another. With the stick, it now rests on the side it's let go nearest to. What has no back of its own goes all the way round.
  - **A game's back** is its console's or its store's: its symbol large on a raised key, the name, "A GameCube game", and the title between a pad's cross and its buttons, over Digitify's tiles in that console's colour. A console without a symbol in Arcade has a controller in little cubes.
  - **A movie's back** is a cinema: a red curtain, a clapperboard under two lights, and MOVIE on a marquee with its bulbs lit; its title, year and disc below, as on a poster.
  - **A series' back** is a television at night, SERIES, a row of episodes and a strip of colour bars; the title, year and disc below.
  - They're drawn by Digitify as they're needed (`gl/backs.ts`), upright, wide or square as the thing is. Books, records, photos and videos stay as they were.
- **Why:** the owner's request: the back was the front's picture, blurred, and said nothing. Games and what's watched were to look nothing alike.

### D-400 · Big Picture: Home in the quick menu, a steady choice, Back for the mouse, and its sound made over
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Home** is in the quick menu, under Back to the cube, except on Home itself.
  - What's chosen in a setting stays lit, steady: the only thing that moves is the frame around what's selected. It blinked because a light going out settles around nothing, now above and now below, and the stage draws its panes by how lit they are, so a button went behind its panel and back.
  - **Back**, along the bottom, can be clicked, in every screen and in the players and readers (there it does what B does, so with their controls out it puts them away). With a pointer on screen it looks like a button; the controller's selection never goes to it, having a button for that. The Cursor mode's A presses it too.
  - **The effects** (D-391) are made over in the spirit of the GameCube's menu, none of them a copy: round, hollow drops that swim up or down into their note, wet with the room, over soft air and a deep weight. The hint of Digitify is its buttons' two notes a fifth apart: up when something is chosen, down when it's left. When each one plays is as before.
  - **Digitify Cube Music** is made over too: the theme Big Picture had before (Classic), drifting. Its chords and tune at half their pace on wide pads, its keys as a tide that comes near and goes away, its bell as drops of glass in a large hall, and no beat. It's about 8 dB louder than it was and than the other themes (−22 LUFS against −30, at the same volume), and even. Classic stays as it was.
- **Why:** the owner's request: the blinking made it hard to tell the choice from the selection, and the music was too quiet and not ambient enough.

### D-399 · Digitify's logo in Big Picture, its startup, and the mouse's cursor
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - The logo stands beside the name on the cube's screen.
  - At the startup, the little cubes come together into the logo, the glass closes around it, and those same cubes become the icon of the side you're on. One set of cubes from the first moment to the last, solid all along (they grow and shrink, never see-through), and as they fly none grows into the one beside it. The sound is the same, its chord as the glass closes.
  - The mouse's cursor stays while a button is held and whatever it clicks: only the controller, or a key that does the same, puts it away. A page, the player or a reader opened with a click has it where it was. Pressed on one thing and let go over another, it uses neither.
- **Why:** the startup flickered because two sets of cubes stood on the same spots, one see-through as it went and the other coming. The cursor went away at any change of what's selected, and a click is one.

### D-398 · In Big Picture, covers as the regular app shows them
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - A cover keeps its own shape, and the framing chosen for it, on every object: the case, the frame or the book is made around it, instead of the cover being cut to fit. A game's cover of another shape than its box shows whole over a blur of itself, as in Arcade; one framed by hand, as it was framed.
  - The sides of a collection's cube, square, show each cover whole over a blur of itself. The collections of a game's clips and screenshots have its cover in the shape of its box, as in Library.
- **Why:** covers were cut at the edges, and what Adjust had framed was framed again for another shape.

### D-397 · On Linux, the video always in Digitify's window
- **Date:** 2026-12-25 · **Approved by:** project owner (a fix, found while checking Big Picture's player there)
- **Decision:** mpv is started with a Wayland display that doesn't exist, and with only the outputs that draw in another program's window (`gpu`, `x11`).
- **Why:** taking `WAYLAND_DISPLAY` away wasn't enough: Wayland's library then tries `wayland-0`, the name most desktops use, and Ubuntu 22.04's mpv opened its own window, leaving Digitify's player black. Without 3D it could also end in SDL's output, which ignores the window it's given.

### D-396 · In Big Picture, every thing with its name, and its marks on it
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - Every thing has its name under it, on Home and in every category of Library, in Arcade, Music, Search, a collection and the profile; before, only songs, videos and a few rows did. A name that doesn't fit ends in "…" and slides by while its thing is chosen, one at a time, so a wall of them stays still. The names of a row stand on one line, clear of the frame around what's chosen.
  - A favorite's heart and the check of what's finished are on the thing's top right corner, each on a small dark tile, so they show on any cover. The stage keeps them there as the thing moves, a book's on its cover as it opens, and they come in with it.
  - A disc going back into its case ends behind the booklet, clear of the hinge, and never springs past there: it's out of sight before it stops being drawn. A book's cover shuts on its pages, not into them.
- **Why:** the names were asked for; the marks under each thing looked like part of the next row; and the disc's edge showed through the case, then vanished.

### D-395 · The controller and the mouse are for the program in front
- **Date:** 2026-12-25 · **Approved by:** project owner (reported it: a game in Dolphin also moved Big Picture)
- **Decision:**
  - Digitify listens to a controller only while one of its windows is the one in front, in Big Picture and in the regular app. The core asks Windows itself ten times a second (`front.rs`), because the page isn't always told when another program takes its place; on Linux its windows say it. What's held down on coming back does nothing until it's let go. When a game Digitify started ends, Big Picture takes the front again, so the controller works without touching the mouse.
  - Left and right stay in their row, and stop at its end; several steps up or down go in a straight line, whatever the widths passed on the way.
  - The mouse takes the selection only when it really moves, not when the page moves under it; over Big Picture the system's own pointer is hidden, except with another program in front.
  - In Big Picture, one press of back closes a player or a reader, and the window stays full screen: its full screen is Big Picture's, not the player's. That holds for one still opening, and for what can't be opened, where A goes back too. A damaged video says it can't be played instead of staying black, its bar still there for the next one (also in the regular player).
  - Opening something to watch, read or see has a short sound of its own; the large one, much like the startup's, is only for games. Whatever's open in Big Picture, its music is still Big Picture's.
- **Why:** a controller reaches every program at once, so a game's buttons were also pressing Big Picture's; and in a player, back left full screen instead of closing it, which looked like the regular app.

### D-394 · What a player says stays clear of its menus
- **Date:** 2026-12-25 · **Approved by:** project owner (nothing over anything else, and text that reads well, D-390)
- **Decision:**
  - The video player's notices (Next episode, what it resumed from) go to the top while one of its menus is open, in the regular player and in Big Picture's, so neither covers the other.
  - The sleep timer's choices and a video's bookmarks look as every other menu's rows: being buttons, they had the browser's grey behind their words.
- **Why:** both were found while checking Big Picture's players (D-392), and were so in 0.16.12.

### D-393 · A test run opens nothing outside Digitify
- **Date:** 2026-12-25 · **Approved by:** internal (a safeguard for the owner's computer)
- **Decision:** With `DIGITIFY_NO_LAUNCH` set, the core refuses to start games, launchers and emulators, and to open web pages (`tools::outside_allowed`). Automated runs set it, and block the page's controllers (`navigator.getGamepads`) as well.
- **Why:** a controller in the owner's hands also reaches a test window in the background: while Big Picture was being tried, it moved through it and Play started a real game.

### D-392 · Players and readers in Big Picture's look
- **Date:** 2026-12-25 · **Approved by:** project owner (part of D-390)
- **Decision:**
  - Opened from Big Picture, the video player, the book and comic readers and the image viewer wear its look: glass bars in the colour of the section they came from (or of the item's cover), large round buttons, where one is in little cubes, menus and hints as in the rest of it. They're the same players and readers as the regular app's (D-071), dressed by `styles/bigpicture/players.css`, so what they can do stays the same in both.
  - The controller works them as before: A brings the controls, B puts them away and then goes back, with the quick buttons while they're away. In the image viewer, B closes the photo's details first.
  - On Linux the video is a window over the page: it's placed by where the bars and notices rest, not where they are on their way in, and never over them. In full screen, the regular player's bars and Next episode show there now, too.
- **Why:** the owner's request: every part of Big Picture apart from the regular mode's look.

### D-391 · Big Picture's own theme and sounds
- **Date:** 2026-12-25 · **Approved by:** project owner (chose composing a new one, on by default, keeping the old one)
- **Decision:**
  - **Digitify Cube Music**, Big Picture's theme, is an original of Digitify's, made live like the others (D-016, D-174): slow wide chords over a deep bass, a figure of struck glass whose echo crosses from side to side, clicks of little cubes and a whistled tune, in four passes of sixteen bars (made over in D-400). It has the other themes' key and beat, so it still comes in step with the one that leaves.
  - **Digitify Big Picture Music** stays, as **Classic**: Settings › Sound › Big Picture music offers Cube, Classic, the main menu's music, music of yours, or Off. A choice already made is kept; who had Digitify's original gets the new one.
  - **Sounds of its own:** seventeen effects (moving, turning the cube, going in and back, a tab, a press, a key, favorites, the quick menu, a game starting, the startup…) made by the same synth: struck glass, moving air and deep drums, in the themes' scale, placed left or right by where they happen; each side of the cube has a note of its own. Interface sounds (Settings › Sound, or Options here) turns them off; its volume is the interface sounds'.
  - Nothing sounds for what's chosen by itself, as when a page opens: only for what one does.
- **Why:** the owner's request: a gaming system's sound, of 2002, with nothing taken from any other.

### D-390 · Big Picture, a console of its own
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it, in the spirit of the Nintendo GameCube's menu but its own; chose six sides, each thing its own object, and a colour per section)
- **Decision:**
  - **Two entities:** Big Picture (D-025) no longer shares screens with the regular app. Its screens, their parts (`kit.tsx`) and styles (`styles/bigpicture/`) are all its own; the old ones are gone. What they share is what's underneath: the library, the player, the queue, the settings.
  - **The cube:** its main menu is a cube of glass, turned with the stick, with a section on each side: Home, Library, Music and Arcade around it, Profile on top, Options below. Its edges say what's that way. Inside, the section's icon is made of little cubes wearing the library's own covers; going in, they fly out and become its games, books and records, while the cube waits in the corner; going back, they return to it.
  - **Each thing is the thing it is:** a game in its case or box, in its console's plastic; a film in its DVD or Blu-ray case; a book that opens as it's chosen; an album whose disc slides out, turning; a photo's print with its white border; a video on a small screen that plays its preview (D-179); a collection, a cube with its covers on the sides. An item's page stands it large over a ring of little cubes, turned with the right stick. Figures, the days of the year and a game's time are built of little cubes too.
  - **A colour per section**, not the accent: indigo, blue, pink, orange, yellow, green, and turquoise for Search, over a black room with a living grid. An item's page takes its cover's colour, and the profile its own (D-365).
  - **Digitify's own drawing:** WebGL2, with no library added and nothing copied (no models, letters, sounds or marks of any console's): one stage behind the page. The page stays real buttons and text, so the controller, the cursor, the keyboard and the mouse use the same thing one sees.
  - **Nothing goes through or over anything else, and all text reads well** (the owner's rule). A chosen thing takes only its place's room, wide ones growing and turning less; walls are cut so each row fills the width; dust and light keep off the words; rows end at their last thing. Checked by a program over every screen at four window sizes: things crossing, text covered or cut, and contrast under 4.5 to 1.
  - **Where one was:** going back finds each page as it was left, the same thing chosen at the same place; leaving a section, the cube shows its side.
  - **Its parts:** Now playing's visualizer (D-384) in cubes, its lyrics and queue; Search with its keyboard; a series' episodes and pages; Music's songs, playlists, artists and collections; the profile in the order of its page (D-365), its calendar and days; achievements; the year; Options for how one moves (selection or cursor), its sounds, its start and the whole of the controller's settings, with a live test drawn in cubes. The startup is the cubes coming together (it replaces D-070's).
  - **On any computer:** performance mode draws without glow or dust and at a lower resolution, reduced or no animations draws only what changes, a computer that can't keep up gets a smaller picture by itself, and without WebGL2 the same pages are flat. It draws nothing while a game is in front, or hidden.
  - A screen that fails says so in Big Picture's own look, with Try again and the way back.
- **Why:** the owner's request: Big Picture reimagined as a detailed, professional console system of 2002, dynamic, in 3D and with its own sounds, without losing any of what it did.
- **References:** how the consoles' menus of those years worked and felt ([Vale's essay on console interfaces](https://vale.rocks/posts/game-console-interfaces), [Copetti's GameCube architecture](https://www.copetti.org/writings/consoles/gamecube/)).

### D-389 · Videos from X and Instagram
- **Date:** 2026-12-25 · **Approved by:** project owner (asked for it)
- **Decision:**
  - Videos' **From a link…** takes posts of X (Twitter) and posts and reels of Instagram, downloaded like any other site's, through the yt-dlp that Digitify already brings.
  - Any address of a post works (twitter.com, mobile, the ones people share so it shows in a chat), and what tracks it in the link is dropped. twitter.com and x.com count as the same site, so a video isn't added twice.
  - A video takes its name from what the post says, without its links; with several in one post, each is listed with its number and can be picked on its own. Photos aren't listed. A video without sound is kept so.
  - Digitify doesn't sign in: a story, a private post, or one Instagram won't show without an account, is explained and not downloaded. It uses no cookies from your browsers.
- **Why:** the owner's request: to keep them offline.

### D-388 · 3D items open simply, and the music effects leave on pause
- **Date:** 2026-12-21 · **Approved by:** project owner (asked for it)
- **Decision:**
  - Opened on a 3D shelf (D-385), an item no longer comes toward you, which cut it at the view's edge: it has a small press (0.17 s) and its page opens. A book or a comic opens its cover on its spine, showing its first page (drawn, not the book's own), and then its page (0.43 s). Pointed at, every item comes closer by the same share of its size.
  - Paused, the music effects (D-383, D-384) don't stay on their last frame: the visualizer goes on moving, slower and slower, and dissolves until nothing is left (1.5 s); the cover's beat settles. Played, it comes back in half a second. With motion off, no visualizer is drawn.
- **Why:** the owner's review: the effect looked frozen when paused, and an opened item grew until it was cut.

### D-387 · No cinema room
- **Date:** 2026-12-21 · **Approved by:** project owner (asked for it)
- **Decision:** The cinema room (a video on a screen in a drawn theatre, lit by its own colours, with curtains, seats and credits) was built for 0.16.13, tried by the owner and taken out whole before any release: its button, its setting and FFmpeg's reading of the film. The video player is as it was in 0.16.12.
- **Why:** the owner didn't like it and found it unnecessary.

### D-386 · Shelf without Spines
- **Date:** 2026-12-21 · **Approved by:** project owner (asked for it)
- **Decision:** Library's Shelf has two styles, **Covers** and **3D** (D-385); Spines is gone. A library that was on Spines opens on Covers.
- **Why:** the owner's request, with 3D there.

### D-385 · Shelf 3D
- **Date:** 2026-12-21 · **Approved by:** project owner (chosen from proposals)
- **Decision:**
  - Shelf (D-073) has another style beside Covers, **3D**: the shelves seen in perspective, each item a thing with depth standing on them, in the shelf's material (Breeze, Wood, Glass, Metal, D-187).
  - What each is: a book or a comic is a book (its spine in its colour with its title, its pages cream), a song a record sleeve with its record inside (the cover on its label), a film in its Blu-ray or DVD case with the case's colour (blue or black), another video a plain case, a picture in a frame.
  - They stand in order: in line, evenly apart, their feet level on the shelf's board, each kind with one depth, and all turned the same way (24°, the spine or left side showing). Each has a perspective of its own, as deep as it is wide, so all look alike wherever they are on the shelf. The board and each one's shadow are flat, behind them, so nothing crosses a cover. (First built with each one turned its own way, a floor crossing them and the point of view following the pointer; the owner found it scattered and clipped.)
  - Pointed at, an item comes forward and faces you, a record sliding out of its sleeve, turning. Opened, its small animation (D-388), then its page; with motion reduced or off, or a modifier held, at once.
  - Items keep what they have in Covers: the selection's check, ⋯, the source and format tags, video previews, dragging into order.
  - Library only for now; Arcade's Shelf stays as it is.
- **Why:** the owner chose it from the proposals: a shelf that looks like one.

### D-384 · A visualizer in Now playing
- **Date:** 2026-12-21 · **Approved by:** project owner (chosen from proposals)
- **Decision:**
  - Now playing (and Big Picture's) draws the music around and behind the cover, in the cover's colours, from the song's analysis (D-382): **Ring** (bars round the cover, bass at the bottom, treble at the top, a glow on each beat), **Waves** (bass, middle, treble and level as lines), **Particles** (bursts on the beats), **Aurora** (veils of light), or **Off**.
  - The style is chosen from Now playing's **Music effects** button (beside the sleep timer), whose menu also holds Cover beats with the music (D-383), or in Settings › Sound › Now playing › Visualizer. Off until chosen (the owner's request).
  - It dissolves while paused, and isn't drawn with motion off (D-388); a song with no analysis (online only, or no FFmpeg) has none.
- **Why:** the owner chose it from the proposals.

### D-383 · Covers beat with the music
- **Date:** 2026-12-21 · **Approved by:** project owner (chosen from proposals)
- **Decision:** The playing song's cover swells a little on each beat, in Now playing, the title bar's player, the floating player and Big Picture's Now playing, by the song's analysis (D-382). Off until turned on (the owner's request: the music effects start off), in Now playing's Music effects menu, as **Cover beats with the music**, or in Settings › Sound › Now playing; motion off or reduced, it holds still. Music only: videos and other covers don't.
- **Why:** the owner chose it from the proposals, for the music only.

### D-382 · Songs heard for the visuals
- **Date:** 2026-12-21 · **Approved by:** project owner (with D-383 and D-384)
- **Decision:**
  - The music plays in mpv (D-020), so the page never hears it. Each song is read once by FFmpeg, the first time a music effect wants it (none with them all off; when it plays, and the next one in the queue while it does), and gone through by the core: 24 bands from 40 Hz to 9 kHz and the whole level, 40 times a second, its beats (where the low bands jump) and its tempo.
  - Kept in the library's cache as `analysis/<part>-<key>.viz` (about 200 KB for 3 minutes), the key following the file as video previews' do (D-179), so a changed file is heard again; cleaned up with the rest of the cache when its song goes.
  - The page follows the song's time from mpv's (eased between its reports) and draws from that. A song only online has no file here, so none.
- **Why:** the beating covers and the visualizer need the music's shape; reading it once is cheap (about 0.2 s for a 3-minute song) and keeps playback untouched.

### D-381 · Library's Refresh looks at the whole library
- **Date:** 2026-12-21 · **Approved by:** project owner (asked for it)
- **Decision:** Refresh (D-216) looks at every category at once, whichever one is open: new files in all the watched folders, files gone or back, and files changed where they are. The core already did the whole library when given no category; the button now always asks for that.
- **Why:** the owner's request: refreshing one category at a time meant doing it again in each.

### D-380 · An item's artwork in one menu
- **Date:** 2026-12-21 · **Approved by:** project owner (asked for it)
- **Decision:** In Edit details, Appearance's Artwork row has one button, **Edit artwork ▾**, whose menu holds Change artwork…, From another item… (D-375) and Adjust… (D-184, only when it has artwork), as a game's Cover menu does in Arcade (D-121).
- **Why:** the owner's request: one dropdown, as for games' covers, instead of three buttons side by side.

### D-379 · Back from an item, the library is already there
- **Date:** 2026-12-20 · **Approved by:** project owner (asked for it)
- **Decision:**
  - Coming back to a library page from an item, its covers don't pop in again, and its title, header and buttons don't slide in: they're there at once, as you left them. That covers the image viewer, the video player, the readers, an item's page, an online video's or a song's page, a disc, and Now playing, even several of them one after another.
  - Only the library page you left for the item is quiet, and only straight back to it (by Back or by the same address). Going to another category, or by Home or Arcade, everything comes in as ever. Inside the page, a new view, filter or sort comes in as ever.
  - `lib/returning.ts` notes each navigation before the new page is drawn (`router.subscribe("onBeforeNavigate")`); LibraryView skips the entrance for the view it opens with, and `useArrival` (D-045) reports nothing arriving.
- **Why:** the owner's request: covers popping in again after closing an item was jarring.

### D-378 · A game's time played is edited as its total, with Reset
- **Date:** 2026-12-19 · **Approved by:** project owner (asked for it)
- **Decision:**
  - The game panel's **Edit time played** (was Add time played elsewhere / Change time added) takes the whole total the game should show, filled in with the one it shows now. What's kept is still the part added by hand (`extra_seconds`, D-043): the total typed less what Digitify counted, so the total keeps rising as Digitify counts more. Nothing new is stored.
  - The total can't go below what Digitify counted: Save is off and the hint says how much that is.
  - **Reset** takes out what was set by hand: back to Digitify's count, or for a Steam game to Steam's when it's more (what Steam's hours brings in, D-167). It shows only when there's something to take out. Steam's count is read from Steam's own records (`arcade_counted_time`, read only) while the editor is open.
  - Saving the total unchanged changes nothing, so the seconds under a minute aren't lost.
- **Why:** the owner's request: typing what to add was confusing when they knew the total.

### D-377 · Home Shortcuts' backgrounds stay in their card, and have Fit
- **Date:** 2026-12-19 · **Approved by:** project owner (asked for both)
- **Decision:**
  - Pointed at, a shortcut lets its covers rise out of the card (D-184) by opening the card's clip; a background zoomed in came out with them. The background now has a frame of its own that always clips it to the card, so only the covers pop out, in Big Picture too.
  - Adjusting a shortcut's background has **Fill** and **Fit**: Fit shows the whole picture on the shortcut's own colour (no blurred copy of it around, which read as the picture twice). It's kept with the background (`fit: "fit"`; nothing for Fill, so backgrounds set before read as Fill).
  - The adjusting frame was drawn with the class `tile`, every card's: it took a card's padding and hover lift, so the picture sat inset with square corners and a gap all round, and Fill seemed not to cover the card (backgrounds were zoomed in to hide it). It has a class of its own (`shortcut-frame`), and the shortcut's colour behind.
- **Why:** the owner's request.

### D-376 · Now playing's title in Y2K Chrome, Music's view changes, and the Tracks view's parts
- **Date:** 2026-12-19 · **Approved by:** project owner (reported the title and the view change, asked for the parts and Scroll to top)
- **Decision:**
  - **The title in Y2K Chrome:** a long title on Now playing went blank. Y2K paints headings' words with a metal gradient clipped to the text (`background-clip: text`, transparent colour); a title that slides (its marquee is moved with a transform) or crossfades is drawn on a layer of its own that the heading's clip doesn't reach, so its transparent words showed nothing. Such a heading drops its own metal and the words that move carry it themselves. A short title, which doesn't slide, always showed: hence "sometimes".
  - **Into and out of Tracks:** a layout change flew each cover from its old place to its new one; the song rows have no covers to fly, and the grid coming in was named while still being laid out, so its covers rose from the top of the window. To or from Tracks, the view changes as a whole, as into and out of the Carousel (D-185).
  - **Tracks' Digital and Online:** under All, the Tracks view has the Digital and Online lines of the other views, each folding its part (D-284). The songs on this computer are song rows; the online ones are List's rows, as they aren't files to play from here. Digital or Online alone shows that part without a line.
  - **Scroll to top** (D-239) also comes on Music's song lists: the Tracks view, Recently played, Favorites, a playlist's and an artist's.
- **Why:** the owner's report (a title missing on Now playing) and requests.

### D-375 · Another item's cover, Play from, Music's Tracks view, Copy in the viewers, and smaller fixes
- **Date:** 2026-12-19 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **Another item's cover:** Edit details' Appearance (Music, Videos, Movies & Series, Books) has **From another item…** beside Change artwork…, and the selection's **Cover…** has it beside Choose an image…. It opens a picker of the library's covers, each shown as it's framed, by category (the item's own first) and by name; the one picked is given on exactly: its artwork, its framing (Adjust, D-184), its colour, and its shape where both are of one category. Several selected items take it at once.
  - **Play from:** on Now playing with nothing playing and nothing queued, a **Play from** menu beside Open Music: your whole library (the default) or one of your playlists. Play there, in the title bar's player and in the floating player then plays that playlist shuffled; the choice is kept. A playlist since deleted or emptied goes back to the whole library.
  - **Music's Tracks view:** Music › Tracks has a sixth layout, **Tracks**: one song a row, as Recently played, Favorites, a playlist's and an artist's songs are, with Play, Shuffle and Save as playlist; it follows Find in this view, the filters and the sort. The order is Grid, Tracks, Shelf, List, Detailed, Carousel. Another view chosen so while every view shares one layout shows a grid.
  - **Music's lists:** Recently played, Favorites, a playlist's and an artist's songs reach down to the bar at the bottom of the window and are cut by it, as the library's views are (D-371), instead of fading out above it.
  - **Copy in the viewers:** the image viewer, the video player (Videos and Movies & Series) and the book readers have Copy (D-221) beside Details: a film's or an episode's own file, the one playing; a book's file. Books' covers and pages offer Copy now too.
  - **The title bar's player:** only its cover and song open Now playing; the rest of the capsule no longer does, so a click that misses a control opens nothing.
  - **Y2K's Arcade views:** the chosen view is chrome with blue words, as Library's sections are, so its count reads.
  - **Style's text** in Settings › General is one short line.
- **Why:** asked for; a cover set and framed once can be reused without finding and framing the picture again; the capsule opened Now playing on near misses.

### D-374 · Y2K Chrome, a fifth style
- **Date:** 2026-12-19 · **Approved by:** project owner (asked for a Y2K chrome / semi-crystal style; chose, of the options proposed, ice blue, chrome on the bar and buttons with glass panels, Digitify's own fonts, and a glint on hover)
- **Decision:** a fifth look beside Breeze, Cinematic, Frutiger Aero and Minimal (D-149), in light and dark:
  - **Chrome:** the title bar and the buttons in polished silver (a lit top half, a darker band in the middle, a bright rim); in dark, gunmetal. The chosen button, Home's Add, a selected segment and the sliders' fill in ice-blue gloss (its own default accent, #2a9fd8; a colour of your own still applies).
  - **Glass:** panels, menus and cards are frosted and semi-clear with a bright rim, over brushed silver with a soft glare (light) or deep gunmetal with an ice-blue glow (dark). Home's cards get a brighter rim and a lit top half.
  - **Type:** Digitify's own fonts; headings a little wider, and pages' big titles shaded like polished metal.
  - **Motion:** a glint of light crosses a button or a Home card when it's pointed at; none with motion reduced or off, nor in performance mode, where the glass also turns solid.
- **Why:** asked for; it sits between Frutiger Aero's sky and water and Minimal's flat calm.

### D-373 · Home's covers counted by picture; links added one after another
- **Date:** 2026-12-19 · **Approved by:** project owner (reported Music's Home card stuck on two covers, and that Add from a link took one link at a time)
- **Decision:**
  - **Home's covers:** a shortcut's pool (D-177) is its fifteen newest *pictures*, each standing for its newest item, instead of its fifteen newest items. An album's songs share one cover, so after an album or playlist came in the Music card had only two or three pictures to move through and stood still. Favourites likewise.
  - **Links one after another:** in Add from a link, a link pasted or typed is added to the ones already asked for instead of replacing them. Each shows under the field as a chip, its name and how many items once it's looked up (a spinner while it is, a warning if it couldn't be), with a cross to take it away and its items with it. The list grows as each one comes in; what you ticked or unticked stays so, and a new link's items come in ticked as a first look would tick them. The same link twice is added once. With links there, Look up becomes Add and the field says "Paste another link to add it"; Import waits until every link has been looked up. Several pasted together still come at once (D-372).
- **Why:** the newest fifteen songs of one album left the card two pictures; and pasting a second link replaced the first, so a list of links could only be made by pasting them all at once.

### D-372 · A link's whole playlist at once; songs you have found; a playlist or collection of yours; several links; an import's summary
- **Date:** 2026-12-19 · **Approved by:** project owner (asked for no 25 limit, for songs to go into a playlist of theirs, and for Music to say what's in the library; chose, of the ideas proposed, songs found by name, Find and Only new with Shift+click, the length and size selected, several links at once, a collection of yours in Videos, and a summary when an import ends)
- **Decision:**
  - **The whole list:** a link's playlist, album or channel comes in ticked whole, what's new of it (D-201's 25 at a time is gone). Select all and Select none; the list is read up to 5,000 entries (was 500), and an import takes up to 10,000. They download two at a time, as before (D-028).
  - **In the list:** Find in this list (by name or artist), Only new (hides what's in the library and what isn't available), and Shift+click to tick or untick every one between. By Import: how many are selected, their length and about how much there is to download (from the quality chosen).
  - **Several links:** paste or type several, separated by spaces or one per line; they're looked up together and shown as one list, each thing once. A link that can't be looked up is said and the others come.
  - **Music, what's in the library:** Music's menu looks a link up as the song it brings in (its sound), so a song downloaded before says In your library (it was missed when the same link's video wasn't in Videos). A song of yours with the same name and artist (from your own files or another link) says Maybe in your library, naming it, and isn't ticked; it can be ticked.
  - **A playlist or collection of yours:** songs go into a new playlist or one of yours (after its songs), for one song too; videos into a new collection or one of yours. Off by default for one link, on for a list, named after it.
  - **All in view (asked for after):** with a link looked up, the dialog is wider (up to 1,180 px) and, for a list, as tall as the window allows; the list sits on the left and the options (Downloads, quality, Playlist or Collection) in a column on the right, so only the list scrolls, never the dialog and never sideways. The quality choices go onto a second line if the column is too narrow for them. In a low window the dialog takes more of its height; below 960 px wide the two go one under the other.
  - **When an import ends:** a notice in the corner says how many came in, were already there, failed or were cancelled, for an import of several or one that failed; Retry failed puts the failed ones back in line, in their places. It goes by itself unless something failed.
- **Why:** 25 at a time made a long playlist take many trips back to the same link. Music only recognised its own links' videos, not the songs it had downloaded nor ones you already had.

### D-371 · No fade where a list meets the bottom bar
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for no fade at the bottom of a view whose edge is on the thin bar at the bottom of the window)
- **Decision:** a list or view that scrolls up and down and ends on the window's bottom bar (Library's view, Arcade's games and their list beside them) is cut sharp there, as if it went on behind the bar; its top edge still fades (D-364). Lists that end anywhere else (in a dialog, a panel, Big Picture) fade at their bottom as before.
- **Why:** a fade against the bar looked like a gap; the bar itself already marks where the view ends.

### D-370 · Minimal's panels see-through as Breeze's
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for Minimal's areas that are see-through in the other looks to be so in Minimal too; chose Breeze's amount, and the title bar left solid)
- **Decision:** Minimal's surface (panels, and the cards, notices and rows that use it) lets what's behind through as Breeze's does: 86% solid in dark, 82% in light, with no blur. What's behind shows only where there's something: a wallpaper, your profile's colour, a page's backdrop. Minimal's title bar, menus, fields and buttons stay as they were. At a glance's strip (D-369) uses that surface too, like the panels around it, in every look.
- **Why:** with everything solid, Minimal hid the wallpaper and backdrops that the other looks show through their panels.

### D-369 · Installing over the old version; At a glance in a strip; a cursor that uses what it lights up; Rewind only in the regular app
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for installing a new version not to uninstall the old one and lose "Start with your computer" and the desktop shortcut, for At a glance to take less room and look organised, for Big Picture's cursor to be reliable, above all on the profile, and for the Rewind to be only in the regular app's profile)
- **Decision:**
  - Windows installer: on its "Already Installed" page, another version comes with **Do not uninstall** chosen (the same version keeps its usual choice), so it goes in over the old one as an update from the app does, keeping the desktop shortcut, pins and the "Start with your computer" entry; the page's text says so. **Uninstall before installing** is still there; if it's picked, the "Start with your computer" entry and the desktop shortcut that were there are put back after the install (noted as the installer opens). Tauri's English texts are kept in `installer/English.nsh`, which Tauri reads after its variables are declared (the only place a hook of ours can set its page's choice), with that one text changed.
  - At a glance: one low panel, each figure its icon beside its number and what it counts; six side by side, or even rows of three (or two) in a narrower window.
  - Big Picture's cursor (the mouse's, or the stick's): what it lights up is what A or a click uses. Just off something (a rounded corner, a lifted cover, the gap between a calendar's days) it reaches the nearest within 16 px; over nothing to use (the empty part of a panel of figures, which the controller still selects to go down the page) nothing is lit; a button that can't be used (next year's arrow) isn't selected. A controller's button lights its selection up again.
  - Big Picture's profile leaves out the Rewind: its years, stories and card stay in the regular app's profile.
- **Why:** the owner's requests: updates lost settings and the shortcut; the selection stayed on what the pointer had left, so a click in the gaps did nothing, and the reach covers the few pixels around small or rounded targets.

### D-368 · Big Picture's profile used, not only seen; a banner fading to its edge; At a glance first
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for the parts of Big Picture's profile to be usable as in the regular app, for Adjust your banner's fade to reach its bottom with no band, for the title bar's picture to stop lighting up as a square, and for At a glance to come before Showcase)
- **Decision:**
  - Big Picture's profile: the regular parts it shows (D-365) are used as there. The controller selects each favourite of the showcase, each entry of Pick up where you left off and its Continue or Play, each entry of the timeline (one after another, whole on the page instead of in a box of its own that scrolls), the calendar's days that had time and its year arrows, and Rewind's years; A uses them. An item or a game opens Big Picture's page of it. A day's dialog is used with the controller too (B, or Esc, closes only it), and Rewind's story too (left and right, A pauses, B closes). Their buttons for changing them (Edit and the like) stay in the regular app.
  - Adjust your banner: the banner itself fades, all the way to its bottom edge, into what's behind it, with no frame colour or ring under it.
  - The title bar's picture never has a button's box behind it, in any look (the minimal look gave buttons a square background when pointed at, which the glow followed).
  - The profile's parts start with At a glance, then Showcase (a page arranged in Customize page keeps its order).
- **Why:** the owner's requests; Big Picture's profile looked complete but couldn't be used.

### D-367 · Export and import the profile
- **Date:** 2026-12-18 · **Approved by:** project owner (chose this from the ideas offered: the profile in a file, to take to another computer)
- **Decision:** Edit profile gains Export & import. Export saves the profile as one `.digitify-profile` file where you choose: the name, line and status, the picture and the banner (its video too, only the one in use), their framing, the frame's shape and ring, the page's colour and parts, the showcase (with its favourites' titles), the achievements by the name and the year's goals. Import reads one, checks it is one (any other file is refused) and keeps everything within the bounds the profile's own choices keep; the pictures are read and kept as a chosen one is, made ready beside the profile first, so one that can't be read changes nothing. It asks first, then takes the place of the profile here; the profile there was is kept before, as `before-import.digitify-profile` beside it, named in Edit profile, to import again to go back. The showcase's favourites are found in this library by their titles when their ids here are other ones, and left out when not found. Rewind's pictures stay (they're made again from the library).
- **Why:** the owner's choice; a profile is made with care and shouldn't be lost with a computer.

### D-366 · A sharp triangle, a banner preview as the page shows it, and buttons in the frame's shape
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for the triangle and its ring with sharp corners, almost a triforce; for Edit profile's banner to look as it does on the profile, fade and all; for the title bar's picture to light up in its frame's shape, not a square; and for Big Picture's profile button to show the frame and ring)
- **Decision:**
  - The triangle is equilateral with sharp corners, as wide as the frame allows; its ring is the same triangle grown by the same width on every side, so its corners stay sharp (the page, the top bar, Big Picture, Share as image).
  - Edit profile's banner is the top of the profile made small: the banner as wide (measured on the page behind) and as tall as there, fading into the panel, the picture and the name over its bottom, in the page's colour. Adjust your banner has the banner's real proportions and its fade.
  - The title bar's picture, reached with the keyboard, glows in its frame's shape instead of the square outline every button has.
  - Big Picture's top bar shows the picture in its frame's shape and ring, and chosen with the controller it glows and grows in that shape, not in a circle.
- **Why:** the owner's requests; the softened triangle didn't read as one, and the preview showed the banner in another shape than the page.

### D-365 · Big Picture's profile shows the whole profile
- **Date:** 2026-12-18 · **Approved by:** project owner (asked that Big Picture's profile show all the regular profile shows, and that changes made in the regular profile reach it)
- **Decision:** Big Picture's profile takes the regular profile's parts in the order, and only those, its Customize page shows, in its colour (the app's, the banner's or one of yours), in rows as wide as theirs. Its own parts keep Big Picture's look (the big figures, the year so far, your library, most played, completed, consoles and launchers, most listened, ratings, achievements); the others (showcase, activity calendar, streaks, goals, pick up where you left off, where your time goes, timeline, Rewind) show as they are in the regular app, larger, each selected as a whole by the controller and only to look at until D-368, which makes them usable (their buttons for changing them stay in the regular app). Its head gains the status, achievements by your name and the achievements chip; its banner is as tall as the regular one.
- **Why:** it had fallen behind the regular profile (D-354); sharing its parts and arrangement keeps the two in step.

### D-364 · Edges that fade instead of cutting
- **Date:** 2026-12-18 · **Approved by:** project owner (showed rows and lists cut sharply at their edges: Home's rows, Library's and Arcade's views under their bars)
- **Decision:** one watcher for the whole app (edgeFade.ts) marks each row or list that scrolls with the sides that have more beyond them, and its content fades out there (56 px across, 40 px up and down; less on small lists, menus and tabs), sharp again once you reach that end. Home's rows and the other sideways rows (collections, categories, series, profile shelves, Big Picture's rows, Settings' tabs, the calendar); Library's views, Arcade's games and list, Big Picture's screens, Now playing's list, dialogs, menus, pickers and the other lists that scroll. The pages themselves don't fade at their top: they scroll on behind the top bar (D-356).
- **Why:** content cut off in a straight line looked abrupt; a fade says there's more, cleanly.

### D-363 · A triangle frame, and a taller banner
- **Date:** 2026-12-18 · **Approved by:** project owner (asked for a triangle among the profile picture's shapes, and a banner taller, not wider, so more of it shows)
- **Decision:** the picture's frames are a circle, a rounded square, a hexagon or a triangle (its initials low in its wide part; sharp-cornered since D-366), wherever the picture shows (the page, the top bar, Big Picture, Share as image). The banner is 340 px tall (250 before), fading into the panel a little lower, and its Adjust frame has its new shape.
- **Why:** the owner's choices; the thin banner showed little of the picture.

### D-362 · Badges with short names
- **Date:** 2026-12-18 · **Approved by:** project owner (gave each store's and console's short name for the badges on the boxes)
- **Decision:** a box's badge names its store or console shortly, as the owner listed: Steam, Epic, Xbox, GOG, Ubisoft, EA, Battle.net, Rockstar, Riot, Amazon, itch.io, PC (other PC games), Switch, Wii U, 3DS, Wii, DS, GCN, GBA, GBC, N64, SNES, GB, NES, PS3, PSP, PS2, PS, DC, SAT, SCD, PICO, GG, MD / GEN, SMS, SG / SC, Xbox 360, Xbox (OG), PC Engine, Copera, Arcade, Atari 2600, Other. Everywhere else their whole names stay. Epic's badge, by its whole name since D-122, now says Epic. Arcade's list keeps its few letters for a console without a logo.
- **Why:** long names made the badges long over the covers.

### D-361 · Badges that fill their corner, and Game of the day's name on its whole card
- **Date:** 2026-12-17 · **Approved by:** project owner (showed a small gap at the corner of Arcade's badges, and asked that Home's Game of the day show the launcher's or console's name with the pointer anywhere on its card, not only on the cover)
- **Decision:** a game's cover, badge and marks sit in one layer (GameArt, masked so it's drawn as one) that the box's rounded corners trim at once. Trimmed one by one, as before, each was half drawn along the curve's edge pixels, so the cover showed through the badge there as a thin line (measured with a red cover under an opaque badge: up to 53 levels of red along the curve, at every scaling; none with the one layer). The badge also reaches one pixel past the box's top and left edges, its padding one pixel larger so the logo stays where it was. In Arcade, Home and Big Picture alike; a game reached with the keyboard still unfolds its badge's name. Game of the day's badge unfolds its name (D-336) while the pointer is anywhere on its card, or the card is reached with the keyboard.
- **Why:** the corner showed a sliver of the cover on some screens; the card is one link, so pointing at any of it is pointing at the game.

### D-360 · Steam's new app info, and several games at once
- **Date:** 2026-12-17 · **Approved by:** project owner (reported Steam's apps that aren't games, Wallpaper Engine, Steam Avatars, PNGTuber Maker, Borderless Gaming, showing in Arcade all of a sudden, Wallpaper Engine counted as a game playing and blocking Play; asked that several games could run at once, up to 3 by default, with a setting to lift the limit)
- **Decision:** Steam stopped keeping its app info in `appcache/appinfo.vdf` and now keeps it in 256 files, `appcache/appinfo/appinfo_XX.vdf` (version 30: a 44-byte header, 80 bytes per app with where its data is, the key names, then each app's 20-byte hash and KeyValues). Without the old file Arcade let every Steam app through (D-037's rule: without the file, everything stays); it now reads the new files too (read only), so software and tools are left out again and, no longer Arcade's games, aren't seen running. Arcade now plays several games at once: the core keeps a list; a game already running can't be started again; **Settings › Arcade › Games at once** (one, up to 2–5, **3 by default**, or no limit) caps those started from Digitify, counting every game running; games started elsewhere are still noticed beside the others, each watched on its own. The menu music stays as set for the games until the last one closes, and Digitify comes back from hiding only then. Arcade's note names every game playing; the profile's status names them too. A game's folder is now compared with its closing slash, so a game in "Game" isn't seen running when a program from "Game 2" runs.
- **Why:** Steam's change brought tools back into Arcade and blocked playing; one game at a time was a limit of Digitify's, not of the computer's.

### D-359 · Discs, redone, and a button on Home
- **Date:** 2026-12-17 · **Approved by:** project owner (asked for a more lively, animated and good-looking Discs page, Home's Discs menu turned into a button like Achievements beside it, and the page readable without a drive, saying so when none is recognized; approved the design with: the Home section removed, the disc coloured by its kind, and Check again looking for drives)
- **Decision:** Home's Discs section (its banner) leaves Home and Customize Home; a **Discs** button sits beside Achievements, its disc turning and a green dot lit while a disc is in (saved Home orders read without the section). The Discs page opens on a disc drawn as one: silver for a CD or a data disc, gold for a DVD, blue for a Blu-ray, turning with its rainbow sweeping past a fixed glint; an outline that floats for an empty drive, dashed and faint when there's no drive. Beside it the drives and the disc in; with no drive, a warning that Digitify doesn't recognize one and **Check again**, which asks the computer for its drives again (as the core does by itself). Each drive keeps its card and everything in it, with its own small disc; a playing track's number becomes moving bars, a rip's bar shimmers. Below, always, what a drive lets you do (audio CDs, DVDs and Blu-rays, data discs, protected discs), the kind of the disc in lit up; the protected-discs card says what the page's closing note said. Things rise in one after another; motion stops with reduced motion and light performance.
- **Why:** the page was a bare list that said little without a drive; the banner took a whole row of Home.

### D-358 · Playing and listening, both in the status
- **Date:** 2026-12-17 · **Approved by:** project owner (asked that the profile's status show the song playing in Digitify while a game runs, both things and not one at a time)
- **Decision:** the status, when it shows what's going on (D-354), shows the game running (or else the video playing) and the song of the library playing, side by side in the same pill, each with its icon and shortened on its own, a thin line between them. Which game runs is now refreshed wherever Digitify is when a game starts or ends (it was only while Arcade was open), so the profile sees it.
- **Why:** listening to music while playing (D-357) is two things at once; the status said only one.

### D-357 · A game silences only the menu music
- **Date:** 2026-12-17 · **Approved by:** project owner (asked that opening a game silence only Digitify's menu music, not the song playing in the music player)
- **Decision:** while an Arcade game runs, only the menu music falls silent (as before, it can be brought back for the game). A song of the library playing goes on, whether Digitify stays open or hides; it's no longer paused when the game starts nor started again when it ends. Settings › Arcade › While a game runs, Arcade's note when a game starts, the manual and the README say so.
- **Why:** music chosen to play is the user's own; the menu's is Digitify's background.

### D-356 · Pages that scroll on behind the top bar
- **Date:** 2026-12-16 · **Approved by:** project owner (showed Home cut off a little below the top bar and asked for things to reach the bar)
- **Decision:**
  - A page that scrolls whole (Home, an item, the profile, Settings, Achievements, Search, Downloads, Now playing and the like) now reaches the window's top, behind the top bar, which is see-through around its capsule (and through it in the looks that blur it). The room for the bar is added above what the page shows first, so at the top it looks as before, and its scrollbar starts below the bar.
  - The bar's height is measured, so the room follows it. A page's own top padding (the profile's, Downloads') keeps adding to it; Settings' Back still sticks where it did.
  - Library's and Arcade's views keep their header and toolbar in place, the covers scrolling under them, as before; the readers and players are unchanged.
- **Why:** content stopped in a straight line a little below the bar, which looked cut (D-348 did the same for Now playing's backdrop and Arcade's hidden list).

### D-355 · Digitify Rewind
- **Date:** 2026-12-16 · **Approved by:** project owner (asked for a yearly recap like Spotify Wrapped or Steam Replay, with animations, offered by itself at the end of each year with no update, and kept to watch again; approved the proposal as given; then asked for music of its own, in the style of the menus', chosen in Settings; then for more animation, covers in their own shape and framing, and an end card with covers where nothing spills over; then for every name whole, sliding when it doesn't fit)
- **Decision:**
  - **When:** from December 1, Home shows a card for this year's Rewind; through January, for the year before. The profile's Rewind part lists every year with enough in it (3 days or an hour), and the current one only in December. Nothing in the code names a year.
  - **What:** a full-screen story of slides that move on by themselves (7 s each; click right or left, the arrow keys, Space to pause, hold to pause, Esc to close): the year's hours and days; time per reading, watching, listening and playing; the top five games, reads and watches with their covers; songs played, the artist and the top five songs; the busiest month, day of the week and hour; the longest streak and the biggest day; things finished and games completed as a wall of covers; what was added, by category; achievements reached; the change from the year before; and a "personality" from where most of the time went. Slides with nothing to tell are left out. It ends on a card, which Copy or Save as picture… gives as a 1080 × 1350 PNG drawn on this computer.
  - **Covers as in the library:** each cover keeps its box (a game's by its console or store, an item's by its category and the shape chosen for it, a photo's by its own proportions) and its framing (zoom, position, Fit or Fill); a game's art of another shape shows whole over a blur of itself, as in Arcade. They share one height wherever they're shown together.
  - **Names whole:** the first of a top five shows its whole name, smaller the longer it is; the others, the songs and the card's highlights slide sideways to show the rest when they don't fit (without motion, they go on more lines). The picture puts each highlight's name on up to four lines, smaller the longer it is.
  - **Motion:** each slide comes in from the depth (from the left going back); the year's digits drop in one by one, the logo turns back like a tape with rings around it; the first of a top five flips in with a glow and the rest slide in; the finished wall pops in, slightly turned; big numbers count up and glow; bars fill with a shine; the year's covers drift faintly at the edges; confetti on the last two slides.
  - **The card:** the name and year, five of the year's covers fanned in their own shapes, the total, four figures (days active, finished, best streak, added), the year's best with their covers, and the personality. The user's name ends in "…" if long, and the card shrinks to fit a small window. The picture is drawn the same way, its parts spread over the page by how many there are.
  - **Kept:** each Rewind is saved in the profile's folder (`profile/rewind/<year>.json`) with copies of its covers, so it stays the same even if items are removed later. A past year is kept as made once it has ended; the current one is made again each time it's opened.
  - **Honest:** it tells only what Digitify recorded, so the first Rewind starts on the first day recorded ("It began on …"), and the hour of the day only from 0.16.5 on (D-354).
  - **Music:** "Digitify Rewind Music", a fourth original theme generated live like the menus' (D-174): bright and a little nostalgic, like a game's end credits (a soft four-on-the-floor kick and claps, plucked arpeggios, a pumping bass, a lead with a hint of an old console's square wave, a music box on the improvised passes and a rising run every eighth bar), in the menus' key and beat, so opening and closing the Rewind crossfades in step. Settings › Sound › Rewind gives it the menus' four choices: Digitify original, Main menu's, My music (songs of its own) or Off. It follows the menu music's volume and on/off switch; a button in the Rewind's corner mutes it. A library song playing is paused while the Rewind plays its music and goes on when it closes.
  - Without motion (Settings or the system's reduced motion, or Light mode) the slides show at once and nothing drifts. All offline.
- **Why:** the year's records were already there (activity, plays, progress, Arcade's sessions, achievements); a story told from them each year needs nothing but the date.

### D-354 · A profile of your own
- **Date:** 2026-12-16 · **Approved by:** project owner (asked for a more customizable and more useful profile; approved every idea proposed; then asked for a less crowded Showcase whose pointer effect doesn't slide sideways, and Your ratings' covers as in the library)
- **Decision:**
  - **Customize page** (next to Edit profile): the page's colour (the app's, from the banner, a preset or any colour), and its parts dragged or moved, shown or hidden, as Home's are.
  - **Layout:** each part takes a share of the width (a third, half, two thirds or all of it); parts next to each other share a row while they fit, all as tall as the tallest, so the page is short and uses its width. The usual order: Showcase; At a glance; Activity calendar with Streaks; This year so far, Goals and Your library; Pick up where you left off; Most played with Completed; Where your time goes; Timeline with Achievements; Most listened with Your ratings; Consoles & launchers with Rewind. The Timeline scrolls in its own box. Below 1080 px rows share the width evenly.
  - **Showcase:** up to five favourites, games or anything in the library, each with up to 80 characters of your words. All of them one height, each as wide as its cover's shape, centred in one row (the height goes down, to 130 px at least, before they wrap). Under each cover only its name (on up to two lines) and your words (two lines at most). Pointed at, the cover rises and grows a little with a glow in the page's colour, and its whole name comes up from its foot (not over a cover with no picture, which shows its name already).
  - **Achievements by your name:** up to three, chosen from the Achievements part, shown under the name and on the share card.
  - **Status:** a line of your own (60 characters) in Edit profile, or, if chosen, what's going on while it does: the game running, the video or the song playing.
  - **Banner video:** Change banner › A video… plays an MP4 or WebM (up to 150 MB) silently across the top, with Adjust as for pictures; its first frame (FFmpeg) shows while it loads and without motion.
  - **Activity:** the year's calendar of days (Home's), each day opening what was read, watched, listened to and played that day, songs played, things finished and added.
  - **Streaks:** the current run, whether today counts yet, the last seven days, and the best run with its dates.
  - **Goals for the year:** things finished (all, or per category), games completed, hours of reading, watching, listening or playing, with bars; a new year starts fresh, with last year's goals offered.
  - **Pick up where you left off:** things started and not finished (Continue) and games played and not completed (Play).
  - **Where your time goes:** time per console or store, per category and genre, per day of the week and hour of the day. The hour is recorded from 0.16.5 on (a new `activity_hours` table, filled as time is counted), and the part says so.
  - **Your ratings:** each cover in its own shape and framing, as in the library and Arcade.
  - **Timeline:** finished, completed, started playing, added (grouped by day) and achievements, by month, older ones on request.
  - The share card takes the page's colour and the achievements by the name.
- **Why:** the profile only showed figures; these make it the user's own and something to come back to, all from what Digitify already records, with no account.

### D-353 · Covers that stay lifted at their bottom edge
- **Date:** 2026-12-16 · **Approved by:** project owner (reported an Arcade game flickering, as if chosen and let go over and over, with the pointer held near its bottom corner)
- **Decision:** a cover that lifts when pointed at keeps the pointer under it: Arcade's games get an invisible strip as tall as the lift under them while lifted, and the profile's game shelf lifts each cover when its row is pointed at, the row staying put.
- **Why:** lifted 4 px by its own hover, a cover left a pointer near its bottom edge no longer over it, dropped, was pointed at again and lifted, without end.

### D-352 · Installers with Digitify's look
- **Date:** 2026-12-16 · **Approved by:** project owner (asked for branded, more professional installer pages; chose branded images over a dark custom template, and a styled Arch script)
- **Decision:** Windows' installer keeps Windows' own window, with Digitify's art on it: a tall panel (logo, name, "Your media library and universal game launcher") on the Welcome and Finish pages, a logo banner at the top of the other pages and of the uninstaller, Digitify's icon on both, and its own Welcome and Finish texts (no account, your library stays on this computer; "Open Digitify now"). The art is drawn from `src-tauri/installer/art.html` by `npm run installer-art` into the BMPs the installer needs, at twice their size for sharp high-DPI screens. Linux's Arch script shows a Digitify banner, five numbered steps with ✔ marks and a box at the end; colours only on a real terminal, none with `NO_COLOR`. What either installs is unchanged.
- **Why:** the default installer looked generic; Windows' own controls stay, so it works everywhere and nothing looks half dark, half light.

### D-351 · Arcade's covers laid out again after a fold
- **Date:** 2026-12-16 · **Approved by:** project owner (reported the games coming back bigger, fewer to a row, with a gap at the right, after folding and unfolding their heading)
- **Decision:** a grid of covers laid out in rows (Arcade's, Search's games) is laid out again whenever its covers come or go, not only when its width changes: unfolded, they're back in their rows as before.
- **Why:** covers given back at the same width kept their own sizes until the window changed.

### D-350 · Arcade's boxes, clean and close together
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for nothing under the games and less room between them, as a launcher's library, where it's from and the hours shown with the name, under a line)
- **Decision:** Arcade's boxes (and the games Search finds) have **nothing under them**, and are **16 px apart** each way (were 26 down, 20 across). Pointed at, or reached with the keyboard, the label over the box shows the game's **name**, a fine line, then **where it's from and the time played**, smaller and quieter. Home's game rows are as they were.
- **Why:** a grid of covers reads cleaner and holds more, as launchers show them; the rest is a point away.

### D-349 · Lyrics' finder with room for the names
- **Date:** 2026-12-14 · **Approved by:** project owner (asked that Change lyrics' buttons leave the names room, and that names too long scroll sideways)
- **Decision:** where it's narrow (Now playing's panel), each song in Change lyrics, and each of LRCLIB's finds, has its name on a line of its own with its buttons (and tags) under it, at the right; a name still too long slides sideways and back, as names do elsewhere. In Edit details, wide enough, rows stay on one line.
- **Why:** three buttons beside the name left it a few letters.

### D-348 · A thinner ring, and the song's cover and Arcade's strip behind the bar
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for a finer ring on the bar's Play while music plays; for Now playing's cover behind it to reach behind the top bar, as Arcade's hidden list should)
- **Decision:**
  - The bar's Play, while music plays, has a 1.5 px ring that breathes (was a thick glow).
  - **Now playing's backdrop** ("Song's cover behind it") is drawn from the window's top, behind the title bar, as the wallpaper is; it goes with the page.
  - **Arcade's hidden list:** its strip of buttons continues up behind the bar, as the open list does.
  - **The bar's Undock tab** has the capsule's own colour, and is as wide as the capsule's end is round, so its curve is the capsule's and its edges meet the border all the way round (it looked cut off).
- **Why:** the bar is see-through: anything that stopped at its edge looked cut.

### D-347 · Fit or Fill for a cover
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for Fit and Fill when adjusting any Library item's cover, as for the background; chose the cover itself blurred around it)
- **Decision:** **Adjust** on an item's cover (Edit details › Appearance) has **Fill** (as before: drag and zoom within the box) and **Fit**: the whole picture in the box, the rest filled by the same picture blurred and darkened. Saved with the framing (D-184) only when Fit is chosen; Reset goes back to Fill. Shown wherever the cover is: grids, carousels, collections' covers, the item's page, games' boxes.
- **Why:** a square album cover in a tall box, or a wide picture in a square one, lost its edges.

### D-346 · The floating player opens smoothly
- **Date:** 2026-12-14 · **Approved by:** project owner (reported a flicker when opening its controls near the screen's foot)
- **Decision:** the floating player's window always has room for its controls above and below its capsule; only the part under the capsule (and, open, its controls) takes the pointer: the rest lets clicks through to what's under it, as before. Opening or closing the controls changes that part, never the window's place or size, so nothing is drawn twice. Its saved place is the capsule's.
- **Why:** moving the window up while the page redrew showed the old picture for a frame.

### D-345 · Remember the queue
- **Date:** 2026-12-14 · **Approved by:** project owner (asked that closing and opening Digitify keep the queue and the song where it was, on by default; chose paused there)
- **Decision:** **Settings › Sound › Playback › Remember the queue** (on): the songs queued, the one playing, its second, shuffle and repeat are kept, in the settings folder, for this library. When Digitify opens they're back, paused at that second; Play goes on. Stop forgets them, as does switching the setting off.
- **Why:** quitting shouldn't lose what you were listening to.

### D-344 · The profile's frame in the bar, and Edit profile in parts
- **Date:** 2026-12-14 · **Approved by:** project owner (asked that the bar's profile picture keep its frame, and for one menu for a picture's choices; chose the parts proposed)
- **Decision:**
  - The bar's profile button is the picture in its frame and ring (D-150), not a round button; pointed at or open, its glow takes the frame's shape too.
  - **Edit profile** is in three parts: **About you** (name, line), **Profile picture** (the picture, Change picture ▾, then Shape and Ring) and **Banner** (the banner, Change banner ▾). Each Change menu holds Adjust…, Choose a file…, Use a cover…, From Pictures… and Remove.
- **Why:** the buttons of the picture and the banner were together, and which went with which wasn't clear.

### D-343 · The bar's player always there
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for the controls even with only the menu's music, greyed as Now playing's "Pick something to play", but Play and Undock)
- **Decision:** the title bar always has the music player. With no music of yours playing, it shows the menu's music (or "No music playing"), its own controls greyed; **Play** plays your music library shuffled (or opens Now playing when it's empty), **Next** skips the menu's song, the volume is the menu's, and Undock / Dock are there. It replaces the small menu-music button.
- **Why:** the controls were where you looked for them only once something played.

### D-342 · Now playing's Queue and Lyrics fold away
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for it as Arcade's list of games hides; then for the player centered while it's hidden, as wide as before, a short strip with Stop and clear under Show, Show where Hide was, and a smooth fold)
- **Decision:**
  - A button at the end of Queue / Lyrics' tabs hides the panel. The tracks' count and Stop and clear (or Change lyrics) sit in a row under the tabs, so nothing runs past the panel's edge.
  - Hidden, the cover and the song are **centered** in the page, as wide as with the panel there. A **short strip** in the panel's top right corner has **Show exactly where Hide was** (the pointer needn't move), Stop and clear under it, then Queue and Lyrics, each opening the panel on it. Remembered.
  - **Folding glides:** what goes fades out, then the cover and the song glide to their new place as what comes fades in (none of it with animations off).
- **Why:** the cover and the song have the room when the list isn't wanted.

### D-341 · Epic Games and GOG logos whole
- **Date:** 2026-12-14 · **Approved by:** project owner (asked for "GAMES" in Epic's, and GOG's whole)
- **Decision:** Epic Games' badge logo is the whole mark again, "GAMES" too; GOG's is "GOG.COM" in its frame. At a badge's size their small letters are widened a little so they stay legible (replaces D-339's logos).
- **Why:** "EPIC" alone isn't the store's name.

### D-340 · The floating player's size
- **Date:** 2026-12-13 · **Approved by:** project owner (asked for a setting to make the floating player bigger, its usual size as it is)
- **Decision:** **Settings › Sound › Floating player's size:** Normal (as it was, the default), Large (120 %) and Larger (140 %). All of it grows: its window (284 × 72, open 284 × 134, at Normal) and what's in it (the page zoomed alike, so it stays sharp). An open player takes a new size at once, its controls as they were, its bottom right corner where it was.
- **Why:** over a game on a big screen it can be too small to read.

### D-339 · A game's name over its box
- **Date:** 2026-12-13 · **Approved by:** project owner (asked for the name only on hover, over the box as launchers show it; the badge with its name on hover as the default and first option; the badge gone while selecting; sharp logos)
- **Decision:**
  - Arcade's boxes (and the games Search finds) show under them only where the game is from and the time played. Its **name shows over the box** while it's pointed at or reached with the keyboard: a dark label centered above it, drawn over everything so the row above or the page's edge never cuts it, under the box where there's no room above. A press, a drag or a scroll puts it away. The box's button still says its name to screen readers.
  - **Games' badges:** "Name when pointed at" (D-336) is the default and comes first; existing choices are kept.
  - **Selecting**, the badge goes and the check takes its corner, so nothing moves aside (D-336 had put it beside the tab).
  - **Logos:** Epic Games' without the small "GAMES" under its name, GOG's as "gog" in a thicker frame; their finest details blurred at a badge's size.
- **Why:** the box's art says what the game is; its name when wanted, as a launcher does.

### D-338 · The Library where you left it
- **Date:** 2026-12-13 · **Approved by:** project owner (asked that coming back to the Library keeps where you were, not the top)
- **Decision:** each Library view remembers its scroll (the carousel its cover) by its layout and what it shows, while Digitify runs: back from an item, or from another page, it's drawn where it was left once its rows are tall enough (for up to 1.5 s, stopped by your own wheel, drag or key). A new sort, filter or find is another view, starting at the top or where it was left.
- **Why:** opening a video and coming back to the top of a long list loses your place.

### D-336 · Games' badges as tabs in the box's corner
- **Date:** 2026-12-13 · **Approved by:** project owner (asked for badges like a launcher's, a tab in the cover's corner, with a name-and-logo and a logo-only version; chose each store's colour, the check beside the tab while selecting, and the proposed third style)
- **Decision:**
  - A game's badge (D-148) is a **tab in its box's top left corner**, flush with it: the box's curve rounds its outer corner, its inner corner is rounded (10 px; 14 px in Big Picture), in its store's or console's colour as before. Everywhere it shows: Arcade, Home's games, Big Picture.
  - **Settings › Arcade › Games' badges:** Logo and name, Logo only, **Name when pointed at** (new: the logo, its name unfolding beside it when the game is pointed at, reached with the keyboard or chosen in Big Picture; with motion reduced it only fades) and No badge.
  - **Selecting** games, the check sits just beside the tab (in the corner with no badge).
- **Why:** a tab in the corner reads as part of the box, not something floating over the art.

### D-335 · The floating player's controls glide open, and stay open through Mute; its song bar holds
- **Date:** 2026-12-13 · **Approved by:** project owner (reported that Mute closed the controls and that the song's bar sometimes went back to where it was until clicked several times; asked for a small transition when the controls open and close)
- **Decision:**
  - **A transition:** shown, the window grows first, then the capsule grows into it (60 to 122 px, 0.2 s, from its foot when it grew upward) and the controls fade in; hidden, the reverse, and then the window shrinks. With motion reduced or off (Settings, or the system's), they only fade.
  - **Mute and the volume** no longer close the controls. They're kept in Digitify's preferences, and each change of the preferences started the floating player again, closing them (and the window kept its open size). Now the controls' state, the pin and the song's bar are kept above what starts again, and the floating player is sent Digitify's look only when the look changes, not for a volume or a mute.
  - **The song's bar:** let go, it stays where it was let go until the music has got there (or 2 seconds), instead of showing the old time until then; and letting go is caught by the pointer, the input's own change and the keyboard, so a seek is never missed.
- **Why:** the controls should do what they say, at once, and look settled while they do.

### D-334 · The floating player's tabs when pointed at, its controls in two even rows, and a pin
- **Date:** 2026-12-13 · **Approved by:** project owner (asked that Dock and the arrow show only with the pointer over it, the controls be centred, and a small pin keep them shown; chose two even rows over three)
- **Decision:**
  - **Dock and the arrow** (D-332, D-333) show only while it's pointed at (or reached with the keyboard); at rest it's the cover, the song and the progress line.
  - **The controls, in two even rows:** the pin at the left, Shuffle, Previous, Play / Pause, Next and Repeat in the middle (centred on the capsule) and Mute at the right; then the time, the song's bar, its length and a short volume slider.
  - **The pin** keeps the controls shown: they don't close by themselves while it's on, and it opens with them shown. It's kept for next time. The arrow still hides them.
- **Why:** cleaner over a game; the controls read as one group; and someone who wants them always there has it.

### D-333 · A smaller floating player, its controls a tab away
- **Date:** 2026-12-13 · **Approved by:** project owner (asked that it show only the cover, the title and the artists, with an arrow at its foot that opens the controls, so it takes less room over a game; approved, of the ideas proposed, the progress line, Play / Pause on the cover and closing by itself)
- **Decision:**
  - **Closed** (as it opens): 272 × 60 (the window 284 × 72; it was 324 × 88), with the cover, the song and its artists, a thin line along its foot that fills as the song plays, Dock in its corner (D-332) and, at the middle of its foot, a small tab with an arrow down.
  - **The arrow** shows the controls below the song, in two rows: Shuffle, Previous, Play / Pause, Next and Repeat, then Mute and the volume at the right; and the time with the bar to move in the song. The window grows to 272 × 122 to hold them, downward, or upward when the screen ends below it; the arrow, pointing up, hides them, and the window is back where it was.
  - **They close by themselves** 4 seconds after the pointer leaves it (coming back over it keeps them). So it always opens closed.
  - **The cover** plays or pauses (its icon shows over it when pointed at); **the song's name** opens Now playing in Digitify (before, the cover did). It's still dragged from anywhere but a control, the song's name too: a drag starts once the pointer moves a little, so a click stays a click. The grip at its left shows only when it's pointed at.
- **Why:** over a game it should take as little room as it can; the controls are there when wanted.

### D-332 · Undock and Dock as tabs, and the floating player set aside on Now playing
- **Date:** 2026-12-13 · **Approved by:** project owner (asked for a thinner Undock / Dock in the player's corner, a half circle in its end, with other icons, and that the player go back to the bar while Now playing is open and float again after, so the two are never shown at once)
- **Decision:**
  - **Undock** (D-328) is a thin tab in the title bar player's right end, the shape of that end (16 px wide), with an arrow out (↗); no longer a round button like the player's own. On the floating player, **Dock** is a small tab in its top right corner, its curve the capsule's, with an arrow back (↙); the title bar's Dock button (shown while it floats) has that arrow too.
  - **Set aside on Now playing:** undocked, opening Now playing (from the bar, the floating player's cover or anywhere) hides the floating player and puts the player back in the title bar, its tab lit; leaving the page, or minimizing Digitify or closing it to the tray there, floats it again where it was. The lit tab docks it for good. Hidden, the floating window isn't closed, so it comes back at once.
- **Why:** the round Undock read as one more of the player's buttons; and Now playing with a floating player over it showed the same player twice.

### D-331 · Accents, symbols and emojis kept everywhere
- **Date:** 2026-12-12 · **Approved by:** project owner (reported text shown as "?" instead of its accents, symbols or emojis, above all from files named or written with them)
- **Decision:** files and names with any letters, symbols or emojis (tested with "Canción ñandú — ™ ★ 🎮 日本語", ID3 tags in UTF-16 and UTF-8, a comic's pages and ComicInfo) keep them on their pages, in the players, the floating player, Now playing and the readers. Where they were lost, fixed:
  - **Text files in other encodings:** a song's `.lrc` (and a game's `.cue`, `.m3u` and `.gdi`) is read as UTF-8, UTF-16 with its mark, or else Windows-1252, as older programs saved them; before, a Windows-1252 file showed "Coraz�n", and a UTF-16 `.lrc` beside a song wasn't read as such. One shared reader does it.
  - **Windows PowerShell's answers** (Arcade's list of programs to add, their icons) are asked for in UTF-8: "Pokémon TCG Live" came as "Pok�mon".
  - **Search:** emojis and symbols are looked for in titles (the search index keeps only letters and digits), with or without the emoji style mark; before, searching "🎮" listed everything.
  - **Cut text:** the tray's tooltip and the profile's initials are cut between whole characters, never through an emoji.
  - **Fonts:** the emoji fonts of Windows, macOS and Linux (Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji) come before the generic font, so emojis show in colour wherever the system has them.
- **Why:** a name is the owner's; Digitify should show it as it is.

### D-330 · Pictures pasted inside a collection go into it
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that dropping into a collection, D-326, work for Paste pictures too)
- **Decision:** with one of Pictures' collections open, Ctrl + V, a picture dragged from a browser and Add › Paste pictures open Paste pictures as in the category (D-264), titled "Paste pictures into <collection>, in Pictures"; what's added goes into that collection too, as a drop does (D-326). Outside a collection, or in a game's own, they go into Pictures only, as before.
- **Why:** pasting was the one way of adding pictures that wasn't offered inside a collection, where Ctrl + V did nothing.

### D-329 · Global shortcuts for the music
- **Date:** 2026-12-12 · **Approved by:** project owner (approved the proposal: a set of global keys of their own, off by default, with modifiers only, and the tauri-plugin-global-shortcut dependency)
- **Decision:**
  - Settings › Keyboard has **Outside Digitify**: Play or pause (Ctrl + Alt + P), Next and Previous track (Ctrl + Alt + → / ←), Music volume up and down by 5 (Ctrl + Alt + ↑ / ↓), Mute (Ctrl + Alt + M) and Undock or dock the music player (Ctrl + Alt + U), each changeable as every shortcut is.
  - **Work outside Digitify**, off until switched on, has them work with a game or another program in front. Each key needs Ctrl, Alt or Win (one without is refused, and said why), so a game keeps its own keys; while on, the system gives that key to Digitify alone, so it meets every other shortcut in Digitify. A key another program has is named in a note. The in-app shortcuts (Everywhere) stay as they were.
  - The core takes the keys with **tauri-plugin-global-shortcut** (MIT/Apache-2.0), started only when they're switched on, so a system without global keys never stops Digitify from opening. Media keys still work as before.
  - Limits, said in Settings: a game run as administrator keeps its keys from a program that isn't (Windows' rule); on Linux they need X11 (not Wayland alone).
- **Why:** controlling the music during a game was asked for; keys with a modifier and off by default don't take a game's own keys unasked.

### D-328 · A floating music player (Undock / Dock)
- **Date:** 2026-12-12 · **Approved by:** project owner (approved the proposal after its research)
- **Decision:**
  - **Undock**, at the end of the title bar's player, opens the player in a small window of its own, compact to sit over a game (336 × 100, the capsule 324 × 88): the cover, the song and its artists, Shuffle, Previous, Play / Pause, Next, Repeat, Mute, the volume, the time and a bar to move in the song. Over every other window, games in a window or borderless included, on every desktop, with no button in the taskbar.
  - It never becomes the window in front: a click on it leaves the keyboard to the game. It's dragged from anywhere but its buttons and sliders (the song's name, the time, the spaces between), with a grip at its left edge to show it, and the hand cursor over it; it opens again where it was left (if that's still on a screen; else at the bottom right of Digitify's screen).
  - The cover opens Now playing in Digitify; **Dock** (on it, or in the title bar, where the player gives way to a Dock button while it floats) puts the player back in the bar. Closing Digitify closes it.
  - It holds no player of its own: the main window's music tells it what plays and does what its buttons ask, so the queue, crossfade, the volume kept for next time and the media keys are the same ones.
  - Settings › Sound › Now playing › **Floating player**: how solid it is at rest (Solid to 40 %); pointed at, it's whole.
  - **Not over exclusive full screen**: that would need hooking into the game's drawing, as Discord's and Steam's overlays do, which anti-cheat can take for cheating; it isn't done, so the owner's game accounts are never put at risk. On Linux with Wayland, staying on top and its place are up to the desktop.
- **Why:** a player to hand during a game, without leaving it.

### D-327 · Medal's names over file names, and Refresh Medal Name
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that Medal's name always prevail over the file's, never replaced by it on a later look, with a Refresh Medal Name in Edit details for Medal's own, and a name given by hand kept until refreshed)
- **Decision:**
  - Each look at Medal (D-311) also gives its title to a clip or screenshot still named as its file is ("MedalTVFortnite20261105174444213", as the Library names what it adds), besides those with Game media's name. A name given in Digitify stays, as before: Digitify keeps the title Medal gave last (titled) and only follows Medal while the item still has it, its file's name or Game media's. A look never puts a file's name back.
  - **Edit details** of a Medal clip or screenshot linked to its game (not Steam's, a watched folder's or one added by hand) has **Refresh Medal Name**: its title in Medal now becomes its name, over one given here, and Medal's changes follow it again. Its other details stay. Medal's databases are read from a copy, as before, never changed.
  - With no title to take, it says why and changes nothing: Medal has no title for it on this computer (none given, or Untitled), or Medal has it in its deleted list, whose titles aren't kept on this computer (an uploaded one's is only on medal.tv). Digitify doesn't go online for it (D-008).
- **Why:** the file's name is Medal's own record of the clip, not a name the owner chose; and a name chosen by hand should stay until the owner asks for Medal's back.

### D-326 · Dropped inside a collection, files go into it
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that dropping files work in every view of a category, a collection included, reusing the import, without duplicates)
- **Decision:** files or folders dropped while one of a category's collections is open (or pictures pasted there) are imported as any drop is (D-232: the same review, formats and Downloads & Imports), then put in that collection. The review and the drop's overlay name it. What was in the Library already goes into the collection too, never added twice (found by its fingerprint and size, as Library check finds duplicates). A game's collections aren't offered, and Add files keeps adding to the category alone.
- **Why:** dropping into an open collection and finding the files outside it was unexpected; one import, with the collection as a destination, keeps a single path for all of them.

### D-325 · A top bar that adapts to the window
- **Date:** 2026-12-12 · **Approved by:** project owner (reported the music cover over Shuffle and a cramped search in a narrow window; asked for one bar that adapts step by step, with Search as a button and a pop-up when there's no room)
- **Decision:** one bar at every size, giving way in order as the window narrows:
  1. Home, Library and Arcade's words (icons stay), and Digitify's name;
  2. some of the music's room, then its volume slider and percentage, then the song's title and artist (its cover still opens Now playing, controls centred), then Shuffle and Repeat;
  3. the search box becomes a round **Search** button when it would be under 190 px wide; it opens the same box in a pop-up under it (focused; Enter, Escape or a click outside closes it; Ctrl + F opens it). The button shows a dot while a search is typed.
  The clock, the profile, Settings, Big Picture and the window's buttons always stay. The music cover keeps its width, so nothing in the music player is covered.
- **Why:** a bar that overlaps itself hides the controls it holds; giving way in a fixed order keeps it the same bar at every size.

### D-324 · Pictures, Videos and Music can open on Details first
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for a setting to make Details the default when opening a picture, a video or a song, on or off for each of Pictures, Videos and Music)
- **Decision:** Settings › Library › **Opening** has three switches, off by default: **Pictures open on Details**, **Videos open on Details**, **Music opens on Details**. On, an item of that kind opens its page from every list (the Library's views, Home, the command palette), with View or Play there; off, it opens as before (the image viewer, D-033; the player, D-312; playing, D-323). Movies & Series always open their page.
- **Why:** some prefer to see an item before it starts.

### D-323 · A song plays when it's opened
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that a song play on a click, as videos and pictures open straight in, with its page reached from the music player)
- **Decision:** a song with its file here, opened from a list, plays at once with the rest of the list after it (D-091), and Now playing opens in its place (Back returns to the list); its **Details** opens the song's page. The song already playing isn't started again. A song online only or missing opens its page, as a video does. Its ⋯ menu's Details and Play are as they were.
- **Why:** pictures and videos open straight in; a song should too.

### D-322 · Medal titles on clips that were in the Library before
- **Date:** 2026-12-12 · **Approved by:** project owner (reported Medal clips that kept "Fortnite · date" though Medal has their titles)
- **Decision:** a Medal clip that was in the Library before Game media found it (adopted) takes its Medal title too, while it still has the name Game media gave it ("Fortnite · 2026-11-05 17:44"); with a name of its own (its file's, or one given), it keeps it, as before (D-311). Of the four clips reported, two were adopted and now take their titles; the other two are deleted in Medal (in its deleted list, with no title), so there is no title to take; their files are still in Medal's folder.
- **Why:** "adopted" said the item was in the Library first, not that its name was the owner's.

### D-321 · Lyrics changed from Now playing, and Queue or Lyrics as you left it
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for a button over the lyrics to find or swap them without Edit details, and for Now playing to stay on the tab last left, with a setting for always Queue or always Lyrics)
- **Decision:**
  - **Change lyrics.** When a song has lyrics, Now playing's Lyrics tab has **Change lyrics** in its head (as the queue has Stop and clear). It opens the song's row from Edit details over the lyrics (Find lyrics, Replace… or Add .lrc…, remove), with LRCLIB's finds already open (D-316); **Done** closes it, and so does the next song. A song with none already has those buttons (D-316).
  - **The tab as you left it.** Now playing opens on the tab last left, Queue or Lyrics, after closing it, going elsewhere, or restarting Digitify.
  - **Settings › Sound › Now playing › Opens on:** **Where you left it** (the default), **Queue** or **Lyrics**.
- **Why:** lyrics are fixed where they're read; a tab chosen is kept.

### D-320 · A profile picture or banner from Pictures, and GIFs that move
- **Date:** 2026-12-12 · **Approved by:** project owner (asked to choose the profile's picture and banner from the library too, GIFs included, and for GIFs as picture or banner)
- **Decision:**
  - Edit profile has **From Pictures…** beside Choose a picture… and Use a cover…, for the picture and the banner. It lists Pictures' pictures (up to 300, newest first) with **All · Images · GIFs** (D-315) and **Find by name**; a GIF moves in the list.
  - A picture chosen there is read from its file where it is; the library and the file aren't changed.
  - **A GIF is kept as it is** (up to 20 MB), as `avatar.gif` or `banner.gif` in the profile's folder, so it moves on the profile, in the title bar and wherever the picture shows. Any other picture is kept as before (a JPEG no bigger than 1200 or 2400 px). A new one takes the old one's place, whichever kind it was; Remove takes either. A GIF from Choose a picture… moves too.
  - The share card draws a GIF's first frame.
- **Why:** pictures already in Digitify shouldn't need to be found again in File Explorer, and a GIF should move.

### D-319 · A book or a picture opened closes the video in the corner
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that the corner video close when a book is opened to read or a picture to look at)
- **Decision:** opening a reader or the image viewer closes the video in the corner, as its X does (where it was is kept for next time). Browsing, item pages and the other players keep it.
- **Why:** reading or looking at a picture isn't watching too.

### D-318 · Volume on the video in the corner
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for the volume on the corner video, so the video needn't be made big for it)
- **Decision:** the corner video's bar has **Mute** and a **volume** slider, before Play/Pause. They follow mpv (a change in Settings › Sound too, D-291), and what's set is kept for the next video of its kind (Videos', or Movies & Series', D-289), as the player keeps it. The slider doesn't start a drag, and a double click on it doesn't make the video big.
- **Why:** turning a video down while browsing shouldn't need the full player.

### D-317 · The window's X closes the viewer, the players and the readers
- **Date:** 2026-12-12 · **Approved by:** project owner (reported that people press the window's X to close the player and close Digitify instead)
- **Decision:**
  - Over the **image viewer**, the **video player** and the **readers** (books, comics, manga, any category), the window's X does what their own Back does: the viewer and the readers close; the player goes back as Back does (to the corner when Back keeps the video playing).
  - Its tooltip says so: "Close the player (Digitify stays open)".
  - **Holding it still quits Digitify** when Hold the X to quit is on (D-085). Everywhere else the X is as it was.
- **Why:** an X over a player reads as the player's.

### D-316 · Lyrics found on LRCLIB
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for lyrics to be found from Digitify with LRCLIB, as covers are; approved the design as proposed)
- **Decision:**
  - **Where.** Each song in Edit details › Lyrics has **Find lyrics**, beside Add .lrc…. A song with no lyrics shows the same buttons in Now playing.
  - **Find lyrics:**
    - Looks for the song's own record on LRCLIB first (title, artist, album and length, within two seconds), then for those of its title and artist, then of its title alone. Up to 20 are listed: the song's own first ("This song"), then those of its title, the timed, the nearest in length.
    - Each shows its title, artist, album and length; Timed, Words only or Instrumental; and its first lines.
    - A box takes another title or artist to look for.
    - One that may be another song's (another title, a length more than two seconds off) is asked about first: Use becomes **Use it anyway**. An instrumental can't be used.
  - **Find for all.** An album's Edit details looks for its songs without lyrics at once: only each song's own record (an exact match), one song at a time, 300 ms apart, as LRCLIB asks. It says how many it found and points to Find lyrics for the rest. A song with no artist isn't looked for there.
  - **What's kept.** The lyrics picked are kept in the library alone, as a .lrc added in Digitify (D-292): timed ones when LRCLIB has them, with LRCLIB's id, shown as "Artist – Title, from LRCLIB". Replace… and remove work as for a .lrc. Nothing is written to the music files or beside them.
  - **What's sent.** Only the song's title, artist, album and length, and only when Find lyrics or Find for all is pressed. Digitify names itself to LRCLIB (name, version and project page), as LRCLIB asks; a "too many requests" answer is waited out once. Offline, the button says it couldn't reach LRCLIB.
  - LRCLIB alone: it's free, needs no key and has timed lyrics. Musixmatch needs a paid key and forbids keeping lyrics; Genius has no timed lyrics and no API for them; NetEase and QQ Music have no official API.
- **Why:** lyrics found as covers are, kept on this computer only, with nothing sent unasked.

### D-315 · Pictures' tabs: All, Images, GIFs, Digital, Game Screenshots
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for a tab of GIFs and one of every other image, as Movies & Series have Movies and Series, with no section of their own: GIFs stay under Digital)
- **Decision:**
  - Pictures' row is **All · Images · GIFs · Digital · Game Screenshots**, one row as Movies & Series' (D-242).
  - **GIFs** are the pictures whose file is a GIF, by its type (`image/gif`) or its name (`.gif`). **Images** are all the others, whatever their format.
  - Both show every one of their kind, wherever it came from: a game's GIF screenshot is in GIFs, a game's PNG in Images. Inside them the sections are as in All (Digital, then Game Screenshots); there is no GIF section.
  - The image viewer steps through the tab it was opened from (D-033), so a GIF opened in GIFs goes to the next GIF.
  - An animated WebP or PNG is in Images: telling one from a still would mean reading every file.
- **Why:** GIFs are found apart from photos, without a new division in the library.

### D-314 · Medal's titles back on clips linked again
- **Date:** 2026-12-12 · **Approved by:** project owner (reported that Fortnite's clips, unlinked and linked again, showed their file names instead of their Medal titles)
- **Decision:**
  - A clip unlinked from its game leaves the Library (D-298) and comes back, when linked again, named as Game media names it at first. Digitify still had the Medal title it had put on it noted, and took the name for one given by hand, so it left it.
  - Now a clip whose name is still the first one Game media gives (game · date and time) always takes its Medal title. A clip put away forgets the title noted for it.
  - Clips already showing their file names take their Medal titles again at the next look, with nothing to do. A name given in Digitify is still kept (D-311).
- **Why:** linking again should give back what was there.

### D-313 · Details keeps the video playing; the image viewer's buttons as the player's; one History entry removed
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that Details in the player follow Back's setting and keep the video playing, that the image viewer's top-left and bottom-middle buttons swap places to match the video player, and that History's entries be removed one at a time)
- **Decision:**
  - **Details keeps the video playing.** With **Back keeps the video playing** on (Settings › Library › Watching), Details in the player (D-312) hands the video to the corner, as Back does, and opens its page. Back from the page brings the player full again, where it was. With the setting off, Details stops the video, as before. Its tooltip says which.
  - **The image viewer's buttons where the player's are:**
    - **Info** and **Details** are now beside Back, at the top left, as the player's Details.
    - Turn left and right, the two mirrors and **Digitify's background** (with Adjust background) are now at the bottom, in the middle, where the player's controls are.
    - Their keys are unchanged.
  - **One History entry removed.** Each entry in Downloads & Imports' History has a × at its end that takes only that entry off the history. The library isn't touched, as with Clear history. What was there before History began is listed once (D-246), so a removed entry doesn't come back.
- **Why:** the player and the viewer read the same way; a history that's mostly right is kept without one entry.

### D-312 · A video opens in the player first, with Details for its page
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that videos of Videos, not Movies & Series, open the player first, with a button for the video's page, as Pictures' photos do)
- **Decision:**
  - **Videos opens the player.** A video of Videos opens straight in the player from the Library, Home and the search: every view (Grid, Shelf, List, Detailed, Carousel) and Featured.
  - **Details in the player.** The player's top bar has **Details** (the same icon as the image viewer's) beside Back, for a video of Videos only: it opens the video's page, and Back from there comes back to the player. It isn't in Big Picture, where a video is opened from its page.
  - **What still opens its page:**
    - a movie or a series (Movies & Series);
    - a video online only (it plays in its service's player);
    - a video whose file is missing;
    - a video on a disc only.
  - **Unchanged:** previous and next in the player follow the view it was opened from, as before. The page keeps its Play, and the menu on a cover its own.
- **Why:** a clip is for watching; its page is for its details, as a photo's.

### D-311 · A Medal clip is called by its title in Medal
- **Date:** 2026-12-12 · **Approved by:** project owner (asked whether a clip's title in Medal could come into Digitify, then approved the proposal)
- **Decision:**
  - **Where the title comes from.** Medal keeps the title given to a clip in its own database (`%APPDATA%\Medal\medal-<account>.db`, table `contents`), in a binary field: `title` first, else `contentTitle`. Medal doesn't rename the file, so its name ("MedalTVFortnite2026…") doesn't carry it. "Untitled" is Medal's word for none.
  - **Read without touching Medal.** Each database is read from a copy, with its journal (`-wal`, where a title just given sits until Medal writes it into the database), in Digitify's temporary folder, deleted after. Medal's own files are only read. It's read again only when a database or its journal changed size or time.
  - **Which clips take it.** At each look, a Medal clip still called as Digitify named it ("Fortnite · 2026-12-04 14:40", or the title Medal gave it last) takes its title in Medal. Changed in Medal later, it's changed here too. One renamed in Digitify keeps its name: the title last put is kept (`game_media.titled`, migration 0051), and a title that differs from it is yours. One with no title in Medal keeps its game and date. One that was already in the Library before (given to a game, D-294) keeps its own. The search finds a clip by its new title.
  - **When the format can't be read.** The format is Medal's own, not documented. If a Medal update changes it, no title is found and names stay as they are; nothing else changes.
- **Why:** the title given in Medal is how the owner knows a clip; the file's name says only its game and date.
- **Alternatives considered:**
  - Opening Medal's database read-only in place, as for its clip folder. Rejected: it skips the journal, so a title given lately would show only later.
  - Renaming the files. Rejected: Medal's files are never changed.

### D-310 · A cleanup after a code review: Medal looked up once, dead code gone, one copy of each helper
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for a code quality review, then approved its first two cleanup batches)
- **Decision:**
  - **Medal and Steam looked up once.** Whether Medal's and Steam's folders are there (D-304) is found once per request and shared by the sources, Linked and a game's folders. Before, Medal's settings were read again for each of them, at least twice every 10 seconds while Configuration › Game media was open.
  - **Dead code removed:**
    - `watched_set_category` and its `watchedSetCategory` call: unused since D-307.
    - A test helper nothing used: `game_media_sql`.
    - The old Screenshots source's name: the source went in migration 0049.
    - 14 style classes from Configuration's and Settings' layouts before their redesigns, about 140 lines.
    - `export` on 15 names used only in their own file.
  - **One copy of each helper.** The helpers below lived in two or three files; each now lives in one place, with its small differences kept where they mattered:
    - in the UI, `plural` and `folderOf`;
    - in the core, the name comparison `norm`, `clean_name`, `is_image`, `base64`, `percent_decode`, the disc tables' `be16`/`be32` and `xml_text` (Steam's titles and paths still trimmed).
    - Pasted pictures now decode their name like the rest, so a name with "&" keeps it.
  - **Smaller tidying:**
    - The heading count pill is one style rule, not four.
    - Arcade's collections hook is `useArcadeCollections`, apart from the Library's `useCollections`.
  - **Kept on purpose:**
    - `dev_write_sample_discs` (the drive tests' hook, D-208);
    - `windows-core` (needed by `#[implement]`);
    - every migration;
    - each platform's own code;
    - the two `utf16` readers and the two `title_from_name`, which differ on purpose.
- **Why:** less to read and keep in step, and no needless work while Game media is open. Nothing visible changes: no option, screen or setting was removed.

### D-309 · Linked and Not matched larger no longer closes Configuration
- **Date:** 2026-12-12 · **Approved by:** project owner (reported that using Linked and Not matched larger sometimes closed it and Configuration, as if something else had been clicked)
- **Decision:** Configuration closes when a control outside it is used, and remembers whether the last press was inside it so that a dialog it opened counts as its own. A press on a dialog's dimmed backdrop (closing the game list of Link over the larger window) counted as outside: the next button pressed in the larger window then closed Configuration. A dialog's backdrop now counts as part of the dialog. Reproduced before the fix (Configuration closed) and gone after it (still open, the game list opened again).
- **Why:** a window opened from Configuration is Configuration's, wherever in it you click.

### D-308 · Library watched folders and History larger
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for a button like Linked and Not matched's to see Library watched folders, and another for Downloads' History, in a larger window)
- **Decision:** an expand button at the right of Library watched folders' and of History's heading in Downloads & Imports opens that list in a window near the window's size (as D-302), filling it and scrolling: every folder with its category, files, last look, Watching, its switch and Stop watching; History with its filters, days, Retry and the rest. The lists are the very ones of the panels, not a copy.
- **Why:** both lists are cramped beside the rest of the page.

### D-307 · A Library watched folder keeps its category; the same folder can be watched for another
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that a watched folder's category no longer be changeable, and that watching the same folder for something else be a separate entry, added on its own)
- **Decision:**
  - In Library watched folders a folder's category is shown, no longer a choice to change. Its tooltip and the panel's text say how to watch it for another category: add it again with Watch a folder (or a category's Add a folder).
  - The same folder can be watched once per category, each its own entry with its own switch, files, last look and Stop watching (migration 0050 rebuilds the table with one entry per folder and category; every folder already watched stays as it was, its id, category, paused or not and last look). Adding it again for a category it's already watched for only turns it back on.
  - Each entry counts its own files (those of its category), is looked at on its own, and tries again on its own what it skipped; a file already in the Library from one entry isn't brought in again by the other.
  - The command that changed a folder's category stays in the core, no longer used by the app.
- **Why:** a folder's files came in for one category; changing it later left them there and sent only new ones elsewhere. A separate entry says plainly what goes where.

### D-306 · A game's clips and screenshots newest first, and its details one size
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that a game's clips and screenshots in its details go from newest to oldest, left to right, by when they were made, and that switching between Screenshots and Clips not change the details' size, full or empty)
- **Decision:**
  - Newest first by when each file was made: its creation date or, when earlier, its last change (a copied file gets a new creation date but keeps its last change). A file not there now goes last. The same order in the viewer's previous and next.
  - The row keeps one height whichever tab, empty, a few or many with its scroll bar: an empty tab says so in a dashed box of the row's height. The details keep their size (766 px at 1920 × 1032 for a game with 3 screenshots and 76 clips, and for one with none and 2).
- **Why:** the latest clip is the one looked for; the details jumping in size as you switch tabs was distracting.

### D-305 · Linked's description, short
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that what Linked says be shorter and summarized, so it doesn't show so much)
- **Decision:** Configuration › Game media › Linked now says: "What each game has, from every source. Unlink takes it off the game; your files stay where they are." (it was four lines on names, folders, files linked one by one and where each goes back). The details stay where they're needed: in each Unlink's tooltip and in a game's Folders & files.
- **Why:** the card has more room for its list, and the rest is said where it's used.

### D-304 · Watching on Medal and Steam too
- **Date:** 2026-12-12 · **Approved by:** project owner (asked, when offered, that Medal and Steam show the Watching indicator too)
- **Decision:** Medal and Steam, as automatic watched folders, show the same Watching or Not connected as Game media watched folders (D-302) and Library watched folders: beside their name in Configuration › Game media while on (nothing while off: not watching at all), on each of their names in Linked, and on their entries in a game's Folders & files. Not connected when none of the source's folders is there (a drive unplugged, moved or renamed); an entry in Folders & files also when none of its own folders is. Their files stay linked meanwhile.
- **Why:** they're watched folders like the others, so they say whether they're watching the same way.

### D-303 · 0.16.0's release notes, organized and plainer
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that this version's notes be better organized, up to date with its changes and less technical)
- **Decision:** What's new for 0.16.0 is rewritten: grouped by where it happens (Arcade, Library, the viewers, music and sound, around Digitify), the two overlapping Game media notes made into three short ones (your clips and screenshots, setting Game media up, a game's folders & files), each note a few plain sentences on what you'll notice, and Fixed in plain words. Every change of the version is still there, and today's (Library watched folders, Watching, the larger Linked and Not matched) are in.
- **Why:** the notes had grown long and technical as the version grew.

### D-302 · Watching on Game media watched folders, and Linked and Not matched larger
- **Date:** 2026-12-12 · **Approved by:** project owner (asked for the Watching indicator of Library watched folders on Game media watched folders, and a button in Configuration › Game media opening Linked and Not matched in a larger window)
- **Decision:**
  - **Watching:** each Game media watched folder shows the same indicator as a Library watched folder: a green dot and Watching, or Not connected (in amber, with a grey dot) when its folder isn't there (a drive unplugged, moved or renamed). It shows in Linked (in its card and in the larger window) and in a game's Folders & files. Game media watched folders can't be paused, so there's no Paused.
  - **Larger:** an expand button at the right of Linked's heading opens Linked and Not matched side by side in a window near the window's size (up to 1400 px wide), each scrolling on its own, with every action they have in their cards (Unlink, Manage…, Link). The lists are the very ones in the cards, not a copy.
  - Medal's and Steam's names have no indicator (asked for Game media watched folders only).
- **Why:** a watched folder says whether it's watching, wherever it is; a long Linked list reads better in a bigger window.

### D-301 · Watched folders by name: Library watched folders, Game media watched folders, and Medal's and Steam's automatic ones
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that a game's Folders & files show its folders and its files each in a box of its own, that Game media's folders be called watched folders like the Library's, Medal and Steam as automatic watched folders built in, Other folders renamed Game media watched folders, and the Library's renamed Library watched folders)
- **Decision:**
  - **Library watched folders:** Downloads & Imports' Watched folders (D-060, D-285) is now Library watched folders, there, in Add a folder's Watch folder, and in the manual.
  - **Game media watched folders:** Game media's Other folders (D-282) are now Game media watched folders: in Configuration › Game media (with Add…), in Linked, and on each file ("Game media watched folder").
  - **Medal's and Steam's** folders are automatic watched folders: Where they come from says they're watched by themselves, and a game's Folders & files marks each "Medal · automatic watched folder".
  - **A game's Folders & files:** Watched folders (its Game media watched folders and its Medal and Steam names, each with every folder of its own) and Files, each in a box of its own; Add another folder… is Add a watched folder….
  - Only the words change: nothing about how they work, and Where they come from still fits with no scroll (D-299).
- **Why:** both kinds of folder do the same thing, watching for new files, so they share a name; each says whose it is.

### D-300 · Medal or Steam off and on starts afresh; a Medal name's folders in one place; no files left stuck
- **Date:** 2026-12-12 · **Approved by:** project owner (asked that a Medal name's folders show together, that turning Medal or Steam off and on link again every file it can, as the first time it was set up, with no "Linked by you" left from them, and that the old screenshots stuck under a source that can't be unlinked be fixed)
- **Decision:**
  - **A name's folders together:** a game's Folders & files shows one entry for each Medal or Steam name, with every folder its files are in (Medal's Clips, Screenshots and Edits of it), each with its own button to open it, one count and one Unlink. Other folders stay one each.
  - **Off and on, afresh:** switching Medal or Steam off forgets the names of its files unlinked by hand, and (Medal) the names linked by hand from Not matched. On again, its files are matched as the first time: what matches a game by itself is linked again; what doesn't waits in Not matched. Favorites, collections and the rest still come back with each file (D-298).
  - **No residues:** Linked no longer lists a name with none of its files in (such as one linked by hand while its source is off). Linking a name from Not matched to the game it matches by itself only takes away its Unlink: it shows as matched, not "Linked by you".
  - **No files stuck:** the screenshots D-269 brought in before Game media (source "Screenshots", for example from the Xbox Game Bar's Captures folder) weren't Medal's, Steam's or a folder's, nor linked one by one, so they had neither Unlink nor Move. Migration 0049 makes them files linked one by one, like the Xbox Game Bar's and the emulators' (D-293): each can be unlinked (back into the Library as any picture) or moved. Their files stay where they are.
- **Why:** each file shows where it comes from and can always be managed, and a source switched off and on behaves the same every time.

### D-299 · Game media's Where they come from fits without a scroll of its own
- **Date:** 2026-12-11 · **Approved by:** project owner (asked that the card with Medal's and Steam's switches show everything without its small scroll)
- **Decision:** Where they come from (Arcade › Configuration › Game media) sets its rows a little closer: 10 px between its parts (was 12), and 10 px above and below each source and above Other folders (was 14). On a full-height 1920 × 1080 window, Medal, Steam and Other folders all fit with no scroll; it still scrolls on a smaller window or with more folders. Only this card changes.
- **Why:** a scroll for the last few pixels was unnecessary.

### D-298 · A game's clips and screenshots go with where they came from; Medal or Steam off takes theirs out of the Library
- **Date:** 2026-12-11 · **Approved by:** project owner (asked that Steam, Medal and Other folders files go with their integration or folder, with no single unlink or move; that only files added from the Library or from files be linked, unlinked and moved one by one; that Steam or Medal off take their files off, and on bring them back with no duplicates; and that the originals are never touched. Chose that Steam's, Medal's and Other folders' files are in the Library only while they have their game, and that files moved or unlinked by hand from them go back to their origin)
- **Decision:**
  - **By where it came from, not by what shows:**

    | Source | Goes with | One by one |
    |---|---|---|
    | Steam, Medal | Their integration (and the name it was saved under) | No |
    | Other folders | Their folder | No |
    | Added from files, or from the Library | Itself | Link, Unlink, Move |

    The core refuses to move or unlink a Steam, Medal or Other folders file by itself, saying what to do instead; a game's Folders & files and its clips' ⋯ show Move and Unlink only on those added one by one, and the rest say what they go with. Add › From files… leaves out a file Medal, Steam or a folder already brings.
  - **In the Library only with their game:** a Steam, Medal or Other folders file is a game clip or screenshot while it has its game. Medal or Steam switched off, its name or Other folder unlinked, or its game gone from Arcade, it leaves the Library and its game at once (Pictures, Videos, Arcade, Linked, the game's details), never becoming a plain picture or video. Its file is never moved, renamed, changed or deleted.
  - **Back as it was:** each one leaving is remembered by its path (`away`, migration 0048), with its favorite, rating, notes, details and your collections. Switched on again, its name linked again or its folder added again, the next look brings it back with all of that, as one item, never a second. A file renamed or moved while away is found by its fingerprint and comes back so too; one deleted while away is forgotten; one in a folder or drive that's not there just waits.
  - **Yours before Game media:** a file that was already in your Library before Game media found it stays there, as it was, when its game goes; given to a game from the Library then, it's linked one by one from there on.
  - **Already moved or unlinked by hand:** migration 0048 gives those from Steam, Medal or Other folders back to where they came from: the next look links them to their game again (or, Medal or Steam being off, takes them out).
  - **Kept:** Linked's Unlink for a name or folder, Not matched, linking a name to a game, and Files linked one by one (added from files or from the Library), with Unlink and Move.
- **Why:** each file follows where it really comes from, so nothing is linked twice, nothing is lost, and switching a source off and on leaves everything as it was.

### D-297 · A game's clips and screenshots are selected in its own collection too
- **Date:** 2026-12-11 · **Approved by:** project owner (asked that a game's clips and screenshots be selectable inside that game's collection, with only Favorite, Not favorite and Add to collection and the note, and not in the general views; and that right-click's Select follow the same rule)
- **Decision:** in a game's own collection (Pictures or Videos › Collections › the game), as in Game Screenshots and Game Clips (D-295), its clips and screenshots can be selected, one by one, with Shift, Select all or Ctrl+A; the bar offers only Favorite, Not favorite and Add to collection…, with the note. In the general views and any other collection they still can't. A clip's or screenshot's ⋯ (and right-click, which opens it, D-197) offers Select only where it can be selected; other pictures and videos keep it everywhere.
- **Why:** the game's collection is where its files are looked at together.

### D-296 · A cover pointed at or selected while its view comes in stops coming in, and the view's fade with it
- **Date:** 2026-12-11 · **Approved by:** project owner (asked for the cause of the cut hover or selection frame right after changing category or screen to be found and fixed, not hidden by changing the frame's thickness, color or size)
- **Decision:**
  - **The cause:** the frame (the ring of a cover pointed at or selected, and its lift) was drawn while the cover and the whole view were still coming in: each cover rising and fading into place (up to about a second, row after row, D-030) inside a view that itself fades up (300 ms). Drawn inside something still moving and fading, the part of the window redrawn when the ring changed, or when the entrance ended, was worked out from where the cover rests, not from where its lifted, slightly larger ring was. So the ring could show cut while pointed at, and thin strips of it stayed above and beside the cover once it was gone (the owner's screenshots: lines a few pixels above and beside a cover, at its lifted size). D-277's layer of its own for each frame (kept) and D-278's lift at once couldn't change that, since that layer stayed inside the moving cover and view. D-276's resting mouse stays.
  - **The fix:** a cover pointed at, pressed or focused while its view comes in is shown at once in its place and in full, and the view's fade-up ends with it; the other covers keep coming in. It stays so for the rest of that view (marked `data-arrived`), so pointing away doesn't start its entrance again. A view's fade-up plays only while it comes in (it played whenever the view was drawn anew). The same for Grid, Shelf, List, Detailed and Carousel, and for Arcade's games.
  - **Selecting:** a view doesn't come in while selecting; Select ends its entrance at once, and it doesn't start again when selecting ends, so a selected cover's ring is never drawn inside one either.
  - **From the first frame:** a new view is marked as coming in from its very first frame (it was set just after it was drawn).
  - **Unchanged:** the ring's thickness, color and size, and the entrance itself wherever nothing is pointed at.
- **Why:** the owner had asked for this before and still saw it; the frame has to be whole with no delay, in every view and with fast changes.

### D-295 · Games' clips and screenshots in the Library: Favorite and collections only, and never removed while linked
- **Date:** 2026-12-11 · **Approved by:** project owner (asked that game media can't be mass-edited in the general views, that Game Screenshots and Game Clips allow only Favorite, Not favorite and Add to collection, and that a linked one can't be deleted from the Library)
- **Decision:**
  - **General views** (All, Favorites, a collection, Everything): while selecting, a game's linked clip or screenshot rests faded and can't be ticked; a Shift-click range, Select all (and its count) and Ctrl+A leave it out.
  - **Game Screenshots and Game Clips** (Pictures' and Videos' tabs): they can be selected; the bar offers only Favorite, Not favorite and Add to collection…, with the note "To unlink screenshots or clips, move them to another game, or return them to your Library, manage them through Arcade > Configuration > Game Media." Add to collection only adds (no "Out of every collection"), here and from one's ⋯ or its page, and they keep their game's collection. The core refuses anything else for them (the year, a cover, removing, …), whatever asks.
  - **Removing:** linked to its game, a clip or screenshot can't be removed from Digitify. Its page's Remove says whose it is and where to unlink it, with only Close; the core refuses it too, and among others it removes none ("2 of these are games' clips or screenshots, linked to their games, so nothing was removed."). Unlinked, it's back in the Library and removed like any other.
  - **Three things kept apart:** unlinking (off its game, back in the Library, D-294), removing from Digitify (out of the library, the file left), and deleting the file, which Digitify never does to a game's clips and screenshots (D-009).
- **Why:** a game's media is managed in Arcade; a mass edit in the Library mustn't break its links or touch the originals.

### D-294 · Each game file linked on its own: Unlink and Move for any of them, a game's Folders & files, no Bring back
- **Date:** 2026-12-11 · **Approved by:** project owner (asked to manage folders and single files per game, to unlink or move any file, keep the associations in step, drop Bring back, and never delete the originals)
- **Decision:**
  - **A file's game set by hand stays:** added one by one, given from the Library, moved to another game, or unlinked, a clip or screenshot keeps that (`pinned`, migration 0047); a look leaves it as it is, and unlinking its name or its folder doesn't take it.
  - **A game's Folders & files** (on its details, and Manage… in Configuration › Game media's Linked): the folders it reads, each with Unlink, and every clip and screenshot with where it came from, Move to another game… and Unlink; the files linked one by one together. A clip's or screenshot's ⋯ on the game's details offers the same two.
  - **Unlink** takes a file off its game, back into Pictures or Videos as any other, with its favorites and collections; the file stays where it is. Unlinking a folder stops reading it, and what came from it leaves the game, except the files set by hand.
  - **Bring back goes:** an unlinked file is simply in the Library again; Move or a game's Add › From Pictures… / From Videos… gives it to a game.
  - **Linked** in Configuration lists the files linked one by one per game ("Added by hand, from the Library or moved").
- **Why:** each file can be put right on its own, and nothing done here ever deletes or moves an original.

### D-293 · Game media reads Medal, Steam and Other folders; the Xbox Game Bar and the emulators go
- **Date:** 2026-12-11 · **Approved by:** project owner (asked to remove the Xbox Game Bar and Emulators as game media sources, keeping only Steam, Medal and Other folders, without losing what they had brought in)
- **Decision:**
  - **Sources:** Medal, Steam, and each game's Other folders. The Xbox Game Bar and the emulators' screenshot folders are no longer read, nor shown in Configuration › Game media.
  - **Nothing lost:** migration 0047 keeps what those two brought in with its game, as files linked one by one, with their favorites, collections and the rest; their settings, and folders added to the emulators by hand, go. Their files are never touched.
  - Emulators themselves (their programs, game folders, playlists and RetroArch's thumbnails) stay as they were in Arcade's Configuration.
- **Why:** the owner wants game media from Steam, Medal and folders of their own only.

### D-292 · A song's .lrc added, replaced or removed in Edit details; one beside a song copied into the library comes along
- **Date:** 2026-12-11 · **Approved by:** project owner (asked for a way to add, replace and remove a song's .lrc after it's in the library, from Edit details, showing whether it has one and avoiding wrong matches)
- **Decision:**
  - **Where:** an album's or a single's **Edit details** has **Lyrics**, one row per song: its title, where its lyrics come from now (a .lrc added in Digitify, a .lrc beside the song, its tags, or none; timed or words only, and how many lines), and **Add .lrc…**, or **Replace…** and **Remove** for one added here. A song's own **Edit track** (its ⋯ in Music) has the same row. Changes apply at once, as Appearance's.
  - **Kept in the library:** the .lrc picked is read and its words kept in the library (table `track_lyrics`, with the file's name to show), so they stay if the file moves or goes; the .lrc file itself is never written to or deleted (D-009). Lyrics added in Digitify come first, then a .lrc beside the song, then its tags (D-267). Remove takes off only Digitify's; the song's own show again.
  - **No wrong matches:** lyrics go with songs only (a track, never a chapter or an episode), each to its own song. Only a .lrc with words in it is taken (UTF-8 or UTF-16, at most 1 MB). One whose `[ti:]` names another song, or whose timed words run more than 15 s past the song's end, is asked about first: "It's written for "X" by Y, not "Z". Use it anyway?"
  - **When a song comes in:** copied into the library (Copy), the .lrc beside it comes along as its added lyrics, since the copy has none beside it. Referenced songs keep reading the one beside them.
- **Why:** the owner wants to give a song its lyrics without removing it and adding it again, and to see, change and take them off.

### D-291 · Every volume at 70% the first time; Reset All to Default
- **Date:** 2026-12-11 · **Approved by:** project owner (asked for 70% for every player and sound the first time, and a Reset All to Default button in Settings › Sound › Volume)
- **Decision:**
  - **70% the first time:** each sound with no volume kept yet starts at 70%: menu music, library music, Videos, Movies & Series, game clips, interface sounds, the online player and an audio CD. A volume already kept stays as it is (Movies & Series still starts at Videos' when it has none of its own, D-289); nothing is put back by itself at a start.
  - **Reset All to Default**, at the right of Volume's title: every sound back at 70% and none muted (the interface sounds switched back on), kept for next time. What's playing follows at once: the library music, the menu music, the interface sounds, a video in the corner, a clip, the online player, a CD. Greyed out while everything is already at 70%.
  - **A video in the corner** follows Settings' Videos or Movies & Series volume and mute when they change, as the library music already did.
- **Why:** the owner wants one even level to start from, and a way back to it.

### D-290 · A game media folder moved or renamed keeps its items; a file found in a new place takes its item along
- **Date:** 2026-12-11 · **Approved by:** project owner (asked whether a moved or renamed folder's items should be kept: "Yes, keep them")
- **Decision:**
  - **Deleted means deleted from its folder:** a clip or screenshot is taken off at a look only when its file is gone but its folder is still there (D-281 took it off whenever its drive was there). A folder moved or renamed, or a drive unplugged, keeps its items, which show as missing in the Library until found.
  - **The same file found in a new place** (its folder moved or renamed, or the file renamed) is the item it was: its file's path moves to the new place, with its title, favorites, collections, ratings and watched state, rather than a second item coming in beside a missing one.
  - **Look now** says so: "N files found in a new place".
- **Why:** with D-281, renaming a folder of clips deleted their items and brought them in again as new ones, losing what the owner had done with them.

### D-289 · Settings › Sound: a volume and a mute for each sound, kept
- **Date:** 2026-12-11 · **Approved by:** project owner (the proposal, as it was: Videos and Movies & Series apart, the clips' volume kept, the online player and an audio CD each with their own, no master volume)
- **Decision:**
  - **Volume**, a new first section of Settings › Sound, has a row for each sound: its icon, its name and what it covers, a mute button, a slider and its percent ("Muted" when silenced). Moving a slider unmutes it. Each is kept between sessions, and each player's own volume and mute change its row too:
    - **Menu music:** the menus' music (`music.volume`, `music.muted`), moved here from the Menu music section's "Everywhere"; the music capsule keeps its own slider.
    - **Library music:** the bar player's and Now playing's volume (`volumes.music`), now with its mute kept too. While a song plays, the row sets the player itself; a player left with nothing to play starts again at the row's volume.
    - **Videos:** Videos' player, game clips opened from the Library included.
    - **Movies & Series:** its own now (it shared Videos' until now, and starts at that volume): Movies & Series' player and a disc's film. The core picks which one by the item's category, so a video never starts at the other's volume for a moment.
    - **Game clips:** Arcade's clip viewer (D-286), 50% to begin with.
    - **Interface sounds:** their volume; 100% is how loud they always were. Muting them is the Interface sounds switch.
    - **Online player:** a link Digitify plays itself; a site's own player (YouTube, Spotify and the like) keeps its own volume. 100% to begin with, as before.
    - **Audio CD:** a CD's tracks played in Discs before they're ripped. 100% to begin with, as before.
  - **mpv starts silenced** when its sound is muted (`--mute=yes`), for videos, discs and library music alike, so nothing is heard for a moment first.
  - **Menu music** keeps its section: the on/off switch, Main menu, Settings, Big Picture, Pause while reading and Pause when minimized. **Interface sounds** keeps its switch in a section of its own. **Playback** (Crossfade) and **Now playing** are as they were. No master volume.
  - A cast's volume stays the TV's own; animated covers stay silent.
- **Why:** the owner wants every volume in one place while each player keeps its own slider; Videos and Movies & Series are listened to differently; the clips' level should stay as set.

### D-288 · The viewers in the style of Windows 11's Photos: bars beside the picture in a window, over it in full screen
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request, with Windows 11 Photos as the reference)
- **Decision:**
  - **One look for every viewer** (pictures and GIFs, Videos' and Movies & Series' players, ebooks, comics and PDFs): a thin bar at the top and one at the bottom, the whole width, flat buttons.
    - **Top:** what acts on it at the left, its name centered (a picture's album and place under it), the clock and the window's buttons at the right.
    - **Bottom:** facts or playback at the left, the main controls in the middle, the view, zoom and Full screen at the right.
  - **In a window** the bars are solid and the picture, video or page sits between them, never under them; they stay while idle. The video's own window is placed between the bars too.
  - **In full screen** the bars are translucent over the picture and hide after a few idle seconds, coming back with the mouse, a key or a touch.
  - **Every function stays**, only placed anew; Full screen is at the bottom right in each, and the ebook's and pages' layout controls moved to the bottom bar. Videos' player has play in the middle, its volume at the left.
  - **New in the picture viewer:** its format, size in pixels and file size at the bottom left; a zoom slider between Zoom out and Zoom in; Info as a panel at the side in a window, the picture narrowing to leave it room.
  - **Big Picture** keeps its own bars.
  - **Not added:** what Photos has and Digitify doesn't (Edit, Delete, Print, Share, Open with, a strip of thumbnails, Favorite).
- **Why:** the owner found the controls covering the picture in a window and taking too much room; the viewers looked different from one another.

### D-287 · A clock in the top bar
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:** the time, in this computer's own format, at the left of the profile button in the top bar (the music player a little further left). It changes on the minute, and pointing at it shows the date. Big Picture's clocks change on the minute too (they looked every 15 seconds, so could be up to 15 seconds late).
- **Why:** the owner wants the time at hand, as in Big Picture.

### D-286 · Arcade's clip viewer shows clips and screenshots whole, with a timeline and a volume; no subtitles in Videos' player
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **A game's clips and screenshots are shown whole** at their own shape, wide or tall, fitted to the room (they were cut).
  - **Under a clip:** play and pause, the time, a timeline to go to any point, its length, mute and a volume slider with its percent. The volume starts at 50%, changes at once and stays as set from clip to clip (and between sessions, D-289). A click on the clip or Space plays and pauses it.
  - **Videos' player has no Subtitles** (button, menu and shortcut); Movies & Series' and a disc's film keep theirs.
- **Why:** the owner's clips and screenshots were cropped; a clip needed its own controls; subtitles belong to films and series.

### D-285 · Watched folders: chosen when adding a folder, managed in Downloads & Imports
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **Add a folder** in any category asks first: a **Regular folder** (its files come in now) or a **Watch folder** (its files come in now and whenever new ones arrive).
  - **Downloads & Imports › Watched folders** lists each with its category (changeable), how many files, when it was last looked at, a switch to pause and resume it, and Remove; Add there too. They're no longer in Settings or the Library's tools.
  - **Every folder already watched stays watched** (migration 0045 only adds a paused flag, off, and the last look).
- **Why:** the owner wants a watched folder to be a kind of folder added like any other, and one place to manage them.

### D-284 · Library's and Arcade's headings fold their part away
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:** each part's line in the Library (Grid, List and Detailed alike) and each heading over games in Arcade has a chevron that folds its part away and shows it again, as Arcade's list groups did. A folded part takes no room. Filters, search and sorting work as before. What's folded lasts while Digitify is open, by view and tab (chosen here, not asked).
- **Why:** the owner wants to hide a part for a while and bring it back.

### D-283 · Pictures' and Videos' tabs for the games' screenshots and clips; every part's line shown
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **Pictures:** All, Digital, Game Screenshots. **Videos:** All, Digital, Game Clips, Online. A game's media comes after Digital and before what plays online or from a server; Digital no longer counts it.
  - **A part's line shows** whenever the view has parts, even with one part or one item (all of Books under Digital).
- **Why:** the owner wants the games' media found in its own tab, in the same order everywhere, and lines that don't vanish for a small part.

### D-282 · A game's Other folders, and every folder its media is in
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **"Folders of a game's own" is Other folders**, with clearer words: a folder picked for one game, from any app or none, whose clips and screenshots are all that game's.
  - **A game's Folders** list every folder its clips and screenshots are in: its Other folders first, then each folder Game media found them in (Medal's, the Game Bar's, Steam's, an emulator's), with where it comes from and how many clips and screenshots, each to open.
- **Why:** the owner found the old name confusing and only saw the folders added by hand.

### D-281 · Game media: each source alike, files detected, Look now as it was, sources off to begin with, deleted originals taken off
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **Emulators** are laid out as Steam and the Game Bar are: centered, no dividing line, the same switch, words, counts and folders, and folders of their own can be added (migration 0044).
  - **Each source shows** its clips, screenshots and **files detected** (every file in its folders, linked to a game or not); the overview shows the totals.
  - **Counts and lists follow at once** when a source is turned on or off, a folder is added, changed or removed, Look now runs, new files arrive, or files are linked or unlinked.
  - **Look now says what happened:** what came in, what went back to its game, what was deleted, new names, files still waiting in Not matched, files still being saved, and the files detected. "Nothing new" only when nothing was found.
  - **Every source starts off in a new library**, to set up from scratch; a library that had them keeps them as they were (reshape, version 44).
  - **A file deleted where it was** is taken off the library and its game at the next look (only when its folder is still there, since D-290).
  - Turning a source off or removing its folder keeps what already came in, with its game (chosen here: nothing is taken away by a switch).
- **Why:** the owner saw Emulators off-center and unlike the others, counts out of step, and "Nothing new" after a look that found files.

### D-280 · Folders open where they're set; Windows paths written as Windows writes them
- **Date:** 2026-12-11 · **Approved by:** project owner (v0.16.0's request)
- **Decision:**
  - **A folder's icon opens that folder:** File Explorer is given the path exactly as written, quoted only when it has a space; a folder that isn't there says so. It opened Documents for a path ending in `\` or written with `/` (Medal's).
  - **Paths are shown and kept as the system writes them:** on Windows `/` becomes `\`, and no separator is left at the end but a drive's own (`C:\`). Dolphin's game folders, kept by Dolphin with `/`, show and are matched as `D:\…`; folders already saved heal by themselves. Spaces and other characters are kept.
- **Why:** the owner's Medal folder opened Documents and Dolphin's folders showed mixed slashes.

### D-279 · Game media's Linked lists every name and folder; unlinking takes only its own files; an unlinked name can be linked again; no Select on collections and playlists
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **Each clip and screenshot keeps the name it was matched by** (a Medal folder's, a capture's; migration 0043, filled in as they're seen again). Unlinking a name takes off its game only the files matched by that name; before, unlinking a name took every Medal, Game Bar and emulator file off its game.
  - **A file in the library whose game went** (its name unlinked, its game removed) is matched again on each look, rather than being left out for good: the files the old unlink took off come back to their game by themselves. One taken off Digitify stays off.
  - **An unlinked name** matches nothing, not even a game's own name, and waits in Not matched until it's linked again (linking it lifts that).
  - **Linked** lists every name and folder whose files are a game's, matched by itself or linked by hand, from Medal, the Game Bar, Steam, the emulators or a game's own folder, with its sources, how many files and its game; each has Unlink. A game's own folder shows there with its folder icon; unlinking it stops reading it and takes what came from it off the game (its files stay in the library), in the game's Folders too.
  - **Linked first, then Not matched**, both always shown, sharing the column evenly and at least 190 px tall, each scrolling on its own; Not matched lists every name (no Show all).
  - **Collections' and playlists' ⋯** no longer offer Select (D-278: only items are selected).
- **Why:** linking a name by mistake and unlinking it took the owner's Medal clips off their game, and they couldn't be brought back; the owner wants to see and undo every link, from any source.

### D-278 · A cover lifts at once as a view comes in; Mark as watched for movies and series only; no selecting collections or playlists; a game's Screenshots and Clips in the categories' order; Scroll to top on the profile; Settings in Configuration; 0.15.2's notes regrouped
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **D-277's hold on a cover's lift goes:** a cover pointed at while its row comes in lifts at once, as anywhere. Each cover's frame stays on its own layer (D-277), which alone keeps the lift's ring and shadow whole while the row moves.
  - **Mark as watched** (a cover's ⋯) is offered for movies and series only, never a video of Videos (as its page and the selection bar already did).
  - **Selecting in the Library picks items only:** collections and playlists among them rest faded and can't be ticked, a Shift-click range leaves them out, Select all and Ctrl+A take the items only, and Select isn't offered where only collections or playlists show.
  - **A game's details:** its Screenshots and Clips tabs, and Add's From Pictures… and From Videos…, follow Pictures' and Videos' order among the Library's categories (Screenshots first now). With none, it says only "No screenshots of it yet." or "No clips of it yet."
  - **Scroll to top** on your profile too.
  - **Configuration** in Arcade has a **Settings** button at the right of its tabs, opening Settings › Arcade (not shown in Settings itself).
  - **0.15.2's What's new** regrouped: one entry per feature (game clips and screenshots, crossfade, lyrics, the bar's player, paste pictures, duplicates, Downloads & imports), the fixes short.
- **Why:** the owner didn't like the hover waiting for the view; marking a clip watched means nothing; acting on collections in bulk by mistake is risky; the game's order should match the Library's; the profile is long; Configuration lacked a way to Arcade's other settings; the notes had grown piece by piece.

### D-277 · No cut frame on a cover pointed at while it arrives; Configuration one size with its cards scrolling; Open in to the game's collection; Videos before Music; History of Digitify's own downloads; Scroll to top in Settings; Big Picture last in the bar
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **A cover pointed at while its row comes in** keeps its resting look (no lift, no ring) until the row has arrived (about a second), then lifts. Each cover's frame is also drawn apart from its row (its own layer). Lifting inside a row still moving painted the ring and shadow past the row's picture: they showed cut, and thin lines stayed beside the cover once it settled.
  - **Configuration is one size** in every tab (in Arcade at most 640 px, about half the window; in Settings 660 px); D-276's height animation goes, only the tab's fade stays. What doesn't fit of a tab scrolls inside the box. In **Folders & covers** and **Game media** each card scrolls on its own under its head, its foot (Add a folder…, Find missing covers) staying. Game media's **Folders of a game's own** is part of Where they come from, under a line. The tabs wrap rather than scroll sideways, so the chosen one's shadow isn't cut.
  - **Open in Videos / Open in Pictures**, in a game's viewer, opens the game's collection in that category (its own page if it's in none).
  - **The categories' order:** Pictures, Videos, Music, Movies & Series, Books. Migration 0042 moves Videos before Music only in a library still in the old default order; an order the owner arranged stays.
  - **History keeps Digitify's own downloads** (a new kind, *tool*): LaunchBox's Games Database (with how many games it indexed, or why it failed) and each newer yt-dlp downloaded (from which version to which, or why it failed; already the newest adds nothing). They show under All, Library or Arcade, and Downloads.
  - **Scroll to top** in Settings, as on Home, the Library and Arcade.
  - **The bar's buttons** on the right: your profile, Settings, then Big Picture.
- **Why:** the owner saw covers' frames cut and lines left when pointing quickly at a view that had just opened; tabs of different heights moved everything under the mouse; Open in went to a single file instead of the game's; Videos is used more than Music; LaunchBox's database and yt-dlp's updates came in without a trace; Settings is long; Big Picture belongs at the end.

### D-276 · Game collections in their game's box; no lit cover under a resting mouse; Configuration's tabs in cards with folders that open, changing smoothly; Library check on one screen; a game's media from the Library
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **A game's collection** in Videos and Pictures shows the game's box as Arcade does: its shape (its console's, or Steam's), its cover framed as adjusted there, whole inside the square over a blur of itself.
  - **A view that comes in under a resting mouse** (opening a collection, a category or a filter with a click) doesn't light up the cover under it until the mouse moves. That cover used to lift and ring while still coming in, leaving its frame half drawn.
  - **Configuration's tabs as Game media's cards:**
    - **Folders & covers:** a card of Game folders, with Look for games at its top, each folder in its field, and Add a folder… with what Look for games does; and a card of Covers, its three options as rows apart, with Find missing covers at its foot.
    - **A launcher's options** (Steam's) and **an emulator's program and folders** open in a panel of their own under the row: small headings (Play time; Program, chosen by you or found by itself; Game folders, from its settings or set here, or Playlists); the program and each folder in a field with its buttons; options as rows.
  - **A folder's icon opens it** in File Explorer (the file manager on Linux), in Game media, Emulators (a program's folder, a playlist's), Folders & covers and a game's Folders. The core opens only a folder that's there.
  - **Changing tab:** Configuration's box grows or shrinks smoothly to the new tab's height (320 ms) and the tab fades and rises in, as Configuration itself opens. With animations off, at once.
  - **Library check on one screen**, as Downloads & imports: Missing files and Duplicates side by side, their heads staying, each list scrolling on its own; a window too small scrolls as a page.
  - **A game's media from the Library:** a game's Add has From files…, From Videos… and From Pictures…. These list the library's videos or pictures that no game has, newest first, found by name; several are ticked at once. Each becomes one of the game's clips or screenshots, kept where it is and in its category. Those added from the Library or by hand have **Take off this game** in their ⋯ (they stay in Videos or Pictures).
- **Why:** the box art was cut to a square; a cover lit up on its own on arrival and left marks; the drop-downs and Folders & covers didn't match Game media; a folder shown couldn't be opened; Configuration jumped between tabs; Library check scrolled away from its heads; and media already in the library couldn't be given to a game.

### D-275 · Game media laid out in cards; game collections' covers whole; arrows and a viewer for a game's clips and screenshots; Game Clips and Game Screenshots at the end of Videos and Pictures
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each of these)
- **Decision:**
  - **Configuration › Game media** scrolls inside Configuration's box as the other tabs do; Show all used to run out of the box. It's laid out in cards:
    - on the left, **Where they come from**: Look now at its top, the clips and screenshots counted, then each source on a row of its own, its folder in a field under its words with Change…;
    - on the right, **Not matched to a game** (with its count, each name over its source and how many files, Link at its end, Show all and Show fewer), **Linked** (when there are some) and **Folders of a game's own** (Add… at its top);
    - one column in a narrow window.
  - **A game's collection** in Videos and Pictures shows its game's cover whole, over a blur of itself, never cut to the square.
  - **On a game's details:**
    - The row of clips or screenshots has round arrows at its ends, each only while there's more that way, moving a screenful at a time; the wheel and its bar still work.
    - A clip or screenshot opens in a viewer over the details, not in the library's player. It shows its title, the game, which one of how many and where it came from, with previous and next (and the arrow keys).
    - **Open in Videos** (or **Open in Pictures**) opens it in the library's player or viewer.
    - Clips play straight from their file. The core serves only the clips Game media brought in. One the web view can't play says so and offers Play it in Videos.
  - **Videos and Pictures:** the games' clips and screenshots come last, below their own line, **Game Clips** and **Game Screenshots**, after Digital and Online, under All or Digital. A search, a hand-arranged order and Online keep theirs. A game's own collection holds only them, so it has no lines.
- **Why:** the tab was cut off with many names and looked crowded; collections cut their game's box art; reaching a clip meant leaving the game; and in Videos and Pictures a pile of game clips buried one's own videos and photos.

### D-274 · Game media: clips and screenshots from Medal, the Game Bar, Steam, emulators and a game's own folders, in a locked collection per game
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for Medal's clips by game in collections named after the games, with their covers, that can't be edited or deleted and go when empty; the game's details showing them; Medal's folder changeable and folders of a game's own, working without Medal. Chose, of the options offered: every source kept, each with a switch, in a Configuration tab of its own, Game media; coming in live, as they're saved; a name matching no game left out until linked)
- **Decision:**
  - **Replaces D-269.** Its albums (Screenshots › game) go; their pictures stay and join their games' collections (migration 41, which also keeps what D-269 remembered).
  - **Sources, each switched on or off in Arcade › Configuration › Game media:**
    - **Medal.** Its clip folder, as Medal sets it in its own settings (read only), or chosen there. `Clips/<game>` and `Screenshots/<game>` are matched by their folder; `Edits` by the game in their names ("MedalTVFortnite2026…-trim-…"). Its reels, thumbnails and databases aren't clips. Shown as not on this computer when Medal isn't installed; a folder can still be chosen.
    - **The Xbox Game Bar.** Videos › Captures (Windows), or a folder chosen there: its clips and screenshots.
    - **Steam's screenshots**, by app id, for its games in Arcade.
    - **The emulators' screenshot folders**, as D-269 found them, after Arcade looks for games.
    - **Folders of a game's own**, added from the game's details or there: whatever is in them is that game's, whatever it's called, with no app needed.
  - **Live:** the folders are looked at every 8 seconds; a file still being written (changed in the last 6 seconds) waits. Look now looks at once.
  - **Its game:** in this order:
    1. a game's own folder;
    2. a link made in Configuration;
    3. as D-269 matched, now also without "and" and "the" (Medal's "Bread  Fred" is "Bread and Fred").
    A name matching no game is left out and listed under **Not matched to a game** (most files first, 8 then Show all), to link to a game; Unlink takes its files out of the game's collection.
  - **Kept where they are:** clips into Videos, screenshots into Pictures, as Keep in place does. Each is titled by its game and when it was saved ("Fortnite · 2026-09-25 10:26", "(edit)" for Medal's edits) when its name says so. Each one is remembered, so one taken off Digitify stays off until brought back.
  - **A collection per game,** in Videos and in Pictures: named after the game and shown with its cover, with a Game badge, after the category's own collections. Digitify keeps them:
    - they can't be renamed, moved, deleted or filled or emptied by hand; the core refuses, and they're left out of the pickers;
    - their bar and ⋯ offer Open in Arcade instead;
    - one with nothing left in it goes;
    - they follow the game's name and cover.
  - **On the game's details:** Clips and Screenshots tabs with their counts, in one row that scrolls sideways. Each one opens (a clip in the player, a screenshot in the viewer); its ⋯ shows where it came from and offers Move to another game… and Remove from Digitify (the file stays). Alongside are Folders (the game's own, to add or stop reading), Add… (files picked by hand, for this game) and Bring back N (those taken off).
  - The `arcade.screenshots` preference and D-269's switch are gone.
- **Why:** clips and screenshots are kept by game in every app that makes them, but scattered across their folders; in Digitify they're by game in Videos and Pictures and on the game's details. Collections Digitify keeps can't drift from what's on disk, and a game's own folder needs no app at all.

### D-273 · Crossfade with no gap, and the players dissolving from one song into the next
- **Date:** 2026-12-09 · **Approved by:** project owner (asked that the crossfade's cut not be heard and that the players show the change between two songs; chose, of the ideas offered, a blend with a crossfader)
- **Decision:**
  - **No gap.** The ending song's second player (D-266) now loads paused and says when it's ready. It then starts where the song is by then, and only after that does the queue's player move on. The song was silent while the second player started; the two now overlap from the first moment. If the second player doesn't start within 1.5 s, the song just plays to its end.
  - **What the players show, over exactly the crossfade's seconds:**
    - **Now playing:** the ending song's cover, blurred cover behind and name lie over the next one's and dissolve into them, softening and growing slightly as they go. The kicker reads Crossfading. Beside it, a DJ's crossfader slides from the ending song's name to "Mixing into <next song>", in the line the kicker already has, so nothing moves.
    - **The bar's player:** the cover and the song and artist dissolve the same way, and a thin line along its bottom fills.
  - **When it's over or cancelled** (Next, a seek, Stop), the core says so and it's gone at once. With animations off, the next song shows at once and the crossfader stays still; reduced, fades only.
- **Why:** with a crossfade on, the change between songs was a moment of silence and a jump in the players; it now sounds and looks like one song flowing into the next.

### D-272 · Downloads & imports: Backups and Check for updates, and LaunchBox's database coming in
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for these two buttons and for LaunchBox's download to show there)
- **Decision:**
  - **Two buttons** beside Speed limit in Downloads & imports' header. **Backups** opens Settings › Library scrolled to Backups and maintenance; Settings takes a `section` to scroll to. **Check for updates** opens Settings › About.
  - **LaunchBox's database** downloading (Settings › Arcade › Covers from LaunchBox Games Database) shows in Coming in, and counts in the bar at the bottom. It shows how much has come in (MB of MB, with its bar), then Indexing its games, and goes when done. Its bytes count in the download speed and keep to the speed limit, as other direct downloads do.
  - Work other than links and imports can show there the same way (`transfers-tasks`).
- **Why:** backups and updates are what one looks for on that page; a 110 MB download that showed nowhere but its own button looked stuck.

### D-271 · A game's details on one screen; only its inside scrolls, under an X that stays
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for it)
- **Decision:**
  - **Wider and shorter:** up to 1180 px wide, its cover at most 250 px tall, tighter spacing.
  - **Its facts in a row of four:** Played and Last played, then the review and the keywords side by side across two columns each (two columns in a narrow window).
  - **Clips and screenshots** (D-274) in one row that scrolls sideways.
  - On an ordinary screen it all shows at once. In a window too short, only its inside scrolls, and the X stays in the corner, as Settings' Back does.
- **Why:** reaching Remove or a game's screenshots took a scroll, and the X scrolled away with the rest.

### D-270 · Now playing's Queue and Lyrics always the full height
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for it)
- **Decision:** The box beside the player is the page's full height in every state: an empty queue, a few songs, a full one, Lyrics, no lyrics. Only its list scrolls. In a window too short for it all, it's 420 px.
- **Why:** it grew and shrank as songs came and went and between its tabs, moving the eye each time.

### D-269 · Game screenshots into Pictures by themselves, an album per game, and on the game's page
- **Date:** 2026-12-09 · **Approved by:** project owner (chose this from the ideas offered; chose, of the options offered, automatic and kept in place, with a switch in Arcade › Configuration › Folders & covers to turn it off)
- **Decision:**
  - **What comes in:** the screenshots Steam keeps (`userdata/<account>/760/remote/<app id>/screenshots`, for its games in Arcade), the Xbox Game Bar's (Videos › Captures, Windows), and those of the emulators whose screenshot folder is known: Dolphin (`ScreenShots`, a folder per game's ID), RetroArch (`screenshot_directory`), DuckStation (`screenshots`), PCSX2 (`snaps`) and PPSSPP (`PSP/SCREENSHOT`). Pictures only (PNG, JPEG, BMP, WebP); the Game Bar's clips stay out.
  - **When:** each time Arcade looks for games (Look for games, Refresh, a store's games changing), after the scan and away from it, so the scan doesn't wait; Pictures and the games' pages update when they're in. On by default; **Game screenshots in Pictures** in Arcade › Configuration › Folders & covers turns it off.
  - **Kept where they are:** each is added as Add files with Keep in place does (D-009), into Pictures, in the album Screenshots › the game's name (made when missing, D-033). One already in the library (the same file) isn't added twice. Each one seen is remembered (migration 40), so one taken off Digitify isn't added again.
  - **Its game:** Steam's by the app id; the others by what they were saved under: the folder (Dolphin's game ID), else the name without its date, time or number ("Halo Infinite 2024-01-05 14-22-10", "Fortnite 12_19_2025 11_00_37 PM (1)", RetroArch's "Zelda-240105-142210", PPSSPP's "ULUS10041_00000"), matched to a game's ID, its name or its file's name, else to the start of the screenshot's name. A screenshot of no game in Arcade goes to an album with the name it was saved under.
  - **On the game's page:** a game's page in Arcade (D-199) shows its screenshots in a row under its details, newest first; one opens in the image viewer.
- **Why:** screenshots of games pile up in folders nobody opens; in Pictures they're with the rest of the photos, by game, and a game's page shows what was played.
- **Replaced by D-274** before release: game media, with Medal and clips, in a collection per game.

### D-268 · Duplicates: the same file, the same picture, the same song, to keep one
- **Date:** 2026-12-09 · **Approved by:** project owner (chose this from the ideas offered; chose, of the options offered, identical and similar, and that the ones let go leave Digitify with their files kept)
- **Decision:**
  - **Where:** Library check (Settings › Library › Check the library, D-057). Its Duplicates, which listed items with the same file content, now groups three kinds: **Same file** (the same content, any category), **Same picture** (the same picture at another size or in another format, by how it looks) and **Same song** (two files of one song: the same title and artist, their lengths within two seconds).
  - **How pictures are compared:** each picture's thumbnail as a 64-bit difference hash (a 9×8 grey copy, each spot brighter or not than the next), its shape (width ÷ height, within 6 %) and its average color (each of red, green and blue within 20): pictures within 6 bits look the same. The color keeps two flat pictures of different colors apart, which have the same hash. Remembered for the session. Over 40,000 pictures, only identical ones are looked for.
  - **Only items of one file** are compared, so letting one go never takes others with it (a comic's pages, a series' episodes).
  - **Keeping one:** each group lists its items with their cover, category, size (pixels, length, artist), file size, path, and whether it's a copy in the library's folder or missing; the one suggested to keep is a file that's there, with the most pixels, then the largest. **Keep the one chosen, remove N others** takes the others off Digitify as Remove does (D-246's History records them): their files stay where they are; a copy Digitify made in its own folder goes to the Recycle Bin.
- **Why:** the same photo saved twice, a smaller copy of it, or a song in two formats took room and showed twice; Library check only found byte-for-byte copies, and choosing which to keep meant opening each one.

### D-267 · Lyrics in Now playing, from a .lrc beside the song or its tags, following the song
- **Date:** 2026-12-09 · **Approved by:** project owner (chose this from the ideas offered)
- **Decision:**
  - **Queue or Lyrics:** Now playing's panel beside the player (D-260) has two tabs, Queue and Lyrics.
  - **Where they come from:** a `.lrc` file beside the song with its name (any case: Breeze.mp3 and Breeze.lrc), else the song's own tags (lyrics, or unsynced lyrics). Read only (D-009), nothing looked up online.
  - **Timed lyrics** (LRC's `[mm:ss.xx]`, several on a line repeating it, `[offset:]` applied, word times dropped): the line being sung lit and kept in the middle, the ones sung dimmed; a click on a line plays from there. **Plain lyrics** show as text. With none, the tab says how to add them.
- **Why:** songs' words, where the song plays, from files people already have.

### D-266 · Crossfade between songs (Settings › Sound)
- **Date:** 2026-12-09 · **Approved by:** project owner (chose this from the ideas offered; chose, of the options offered, a real crossfade, the two songs sounding together)
- **Decision:**
  - **The setting:** Settings › Sound › Playback › **Crossfade**: Off (as before), or 2, 3, 4, 5, 6, 8, 10 or 12 seconds. Songs already follow each other without a gap (D-020).
  - **How:** with that many seconds of a song left, the queue's player (D-020) goes on to the next song at once, rising from silence, while a second, short-lived mpv plays the rest of the ending song from where it was, falling silent, at the same volume and mute. Both by equal-power curves (the ending song by cos, the next by sin), so the two together keep the level. The queue, the controls and the media keys stay with the queue's player throughout.
  - **The fades** use mpv's `volume-gain`, apart from the volume Digitify shows and remembers (D-185), so the volume slider doesn't move and a change to it mid-fade still applies. An mpv without it (older than 0.38) starts the next song at full volume while the ending one still falls.
  - **Not faded:** a song on repeat, the queue's last song without Repeat, a song shorter than twice the crossfade plus two seconds, a paused one; a skip, a pause, a seek or Stop during a crossfade ends it at once (the ending song stops, the next at full volume). A crossfade isn't started twice for one switch.
- **Why:** the end of one song and the start of the next blended, as music players do, rather than one stopping and the next starting.

### D-265 · A Sound settings button on Now playing
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for it)
- **Decision:** Now playing's controls, after the sleep timer (D-061), have a gear button, **Sound settings**, that opens Settings › Sound, where the crossfade (D-266) and Now playing's own setting (D-258) are.
- **Why:** the player's settings one click from the player.

### D-264 · Pictures pasted, or dragged from a web page, into Pictures; the original fetched from its address
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for Paste with several at once; chose, of the options offered, to fetch the original so a GIF stays animated, Ctrl+V in Pictures, and dragging from the browser)
- **Decision:**
  - **Paste pictures:** a pictures category's Add (D-125) has **Paste pictures…**: a window where each Ctrl+V adds what was copied to a list (tiles with GIF tags, where it came from, and a button to take one out), as many times as you like; **Add** copies them into the category, as Add files does with Copy into the library (D-125), and they show in Downloads & Imports. A browser's Copy image (a still copy and the picture's address in its HTML) is one picture; files copied in File Explorer are each one, by their own names; a copied address of a picture is that picture; text is told apart ("That wasn't a picture").
  - **The original, fetched:** a browser puts only a still copy on the clipboard (a GIF's first frame). So when the copy came with a web address, Digitify fetches the original from it, once, when Add is pressed (D-028's agent: timeouts, a size cap of 100 MB), and keeps it if it really is a picture (by its first bytes: GIF, PNG, JPEG, WebP, BMP, TIFF): a GIF stays animated, a photo keeps its full size. Offline, or when the address gives no picture, the copy from the clipboard is kept. Only `http(s)` addresses are fetched. Named after the address's file, else the copied file's, else "Pasted picture" and the time; each is written to a folder of its own in the cache (cleared after a day) and imported from there.
  - **Ctrl+V in Pictures:** with a pictures category open, Ctrl+V opens Paste pictures with what was copied, without going through Add. A paste into a field (the search) or while a window is open is left alone; in other categories it does nothing.
  - **Dragged from a web page:** a picture dragged from a browser onto a pictures category opens Paste pictures with it (or joins the list when it's open), fetched from its address as a pasted one. On Windows the webview's drop target (wry's) takes only files, so it's wrapped: a drag carrying files still goes to it unchanged (D-228); a page's picture (HTML with its `<img>`, a dragged file's contents, or a link to a picture) is read by the wrapper, taken only while a pictures category is open (`pictures_drop_ready`), and handed to the page. On Linux a browser gives a dragged picture as its address, which the drop event already carries; dropped on Pictures it's taken the same way, elsewhere it's refused with a note.
- **Why:** pictures found on the web came in only by saving them to a file first; a pasted GIF that stopped moving would not be the GIF that was copied.

### D-263 · The title bar's player as cover, shuffle, previous, play, next, repeat, mute and volume, with no Stop; Play on an empty Now playing shuffles the library; an empty category's Add is the header's
- **Date:** 2026-12-09 · **Approved by:** project owner (asked for each)
- **Decision:**
  - **The bar's player:** in order, the cover with the song and its artists (a click opens Now playing, D-078), Shuffle (new; lit while on, as Now playing's), Previous, Play or Pause, Next, Repeat, Mute and the volume with its %. The held Stop and clear (D-257) leaves the bar; Now playing's queue keeps its Stop and clear. One button in and one out, so the player stays one size (D-262): 660 px in a wide window.
  - **Play on an empty Now playing:** with nothing in the queue ("Pick something to play"), Play is no longer greyed out while the library has songs: it plays every song of the library from a random one, the queue shuffled (Shuffle on, so turning it off puts the library's order back). With no songs in the library it stays greyed out.
  - **An empty category's Add:** "No … in your library yet." offers the header's own Add button and menu (D-232: files, a folder, from images, a link and the rest, as the category allows) rather than Add a folder and Add files of its own, so there is one button to learn. The empty "Nothing here yet." of a view without a category gets the same Add, with every category's choices.
- **Why:** the owner's order for the player, with shuffle at hand and nothing to clear the queue by mistake beside Next; Play that does something from an empty page; one Add everywhere, so nobody wonders which to press.

### D-262 · Menu music from the library named as the library names it; the title bar's player one size whatever plays
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for both)
- **Decision:**
  - **Named as in the library:** the main menu's, Settings' and Big Picture's own music (D-174), when it's a song or album of the library (or a file the library has), shows in the title bar's player with the title and artists the library gives it, as Music and the player show them: an item's title (an album's track by its own), its artists, renamed or not. It showed the file's tags before, so a song renamed in Digitify kept its old name there. A rename shows at once. Files that aren't in the library still show their tags, or their file name.
  - **One size:** the title bar's player is as wide with the menu music playing, with music off, or muted, as with library music playing (its cover and song, previous, play, next, stop, repeat, mute, the volume and its %): 660 px in a wide window. The menu music's name and what it's doing have the room the buttons it doesn't have would take. In a narrower window it gives up the same room either way, as the volume and its % go (1240 and 1180 px) and the names narrow (1120 px), so nothing in the bar moves when the music changes.

### D-261 · Collections' covers as their items' (sharp, framed, no zoom inside); the queue's buttons gone once the pointer leaves
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for both)
- **Decision:**
  - **Collections' covers as their items':** the covers on the Library's collections, playlists and artists, and on Big Picture's collections, playlists and artists, are drawn as their items' cards draw them: framed as set for the item (D-185, as before) and sharp (D-257), the full-size picture as soon as the small copy would be stretched; they always took the small copy. Pointed at, a card lifts as an item's does, but its covers no longer grow inside their cells (they grew 5 %): they stay as they are, as on Arcade's collections.
  - **The queue's buttons gone once the pointer leaves:** clicking a song in Now playing's queue kept its Move up, Move down and Remove out (D-260) until something else was clicked, as the click left the keyboard's focus on it. Now only the pointer, or the keyboard's own focus (Tab), brings them out.

### D-260 · Collections, playlists and artists at one size; Arcade's rows right after Collections; the bars over a view's change; a choice of what's over the background; the Now playing setting in Sound; Now playing on one screen with its queue's buttons on hover
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for each; the background's effects were this change's recommendation, asked for)
- **Decision:**
  - **One size for collections, playlists and artists:** a category's Collections tab, Music's Playlists and Artists tabs, and the collections of a search show their cards at the default size (160) and have no Size slider, as Arcade's Collections (D-149). Replaces D-245. Inside a collection, a playlist or an artist the items have the regular view's Size, which can be changed as always.
  - **Arcade after Collections:** going back to All games from Collections (or from a collection) laid the boxes out in a grid of the old width for a moment and sometimes left it so, with room at the end of the rows. The rows (D-259) are now worked out again for the new grid before it's painted, every time it comes back.
  - **The bars over a view's change:** changing the Library's view (Grid, Shelf, List…) moves the covers to their new places; while moving, they went over the title bar and the bottom bar. Both bars, and the Library's header and tools, now stay over them, as they do the rest of the time.
  - **What's over the background:** Adjust background (D-212) chooses one of five instead of Fade on or off (D-258): **Fade** (darkens into the page's color toward the bottom, as before, the default), **Dim** (darkens it evenly, for a busy picture), **Blur** (softens it, a little darker, so text reads over any picture; Dim in Performance mode, D-150), **Vignette** (darkens the edges, the middle clear, for a picture with its subject in the middle) and **None** (the photo as it is). Each has a tip saying so, shows in the preview as in the window, and is saved with the background's view; a background saved with Fade off has None.
  - **Why these (the recommendation):** each answers a different picture: Fade suits a landscape, Dim a crowded one, Blur one with fine detail behind the text, Vignette a portrait or a centered subject, None a picture chosen to be seen. Gradients of colors and textures were left out: they would fight the app's own colors.
  - **The Now playing setting in Sound:** *Song's cover behind it* moved from Settings › Appearance (D-258) to a Now playing section of Settings › Sound, where the music player's other settings are.
  - **Now playing on one screen:** the page keeps to the window, as Downloads and imports (D-224): the cover, the song and its controls, and the queue all show; only the queue's list scrolls. In a narrower window (1250 px or less) the queue goes under them and takes the rest of the height; a window under 620 px tall scrolls, as others do.
  - **The queue's buttons on hover:** a song's Move up, Move down and Remove come out when it's pointed at or has the keyboard's focus; otherwise they take no room and its name and artist have the row's whole width.

### D-259 · Rows that fill the width, each a little bigger or smaller than the chosen size
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for rows that adjust to the covers' sizes and use the room, left to right as Steam's and centered; the way, justified rows, was this change's recommendation)
- **Decision:**
  - **Justified rows:** in the Library's Grid view and Arcade's grid (and the search's games), each full row is made a little bigger or smaller than the chosen Size so it reaches both edges, as Google Photos' and Flickr's do: it takes one cover more (all a little smaller) or not (all a little bigger), whichever is nearer the chosen size, never under 80 % or over 125 % of it. Covers keep their order; nothing moves to fill a gap. The last row of the view, or of a part of it (a console's under the Console sort, Digital and Online), keeps the size of the row above when it fits and starts at the left. All the covers of a row are one height, within a pixel or two (rounding's leftover is shared a pixel at a time).
  - **Replaces D-258's block:** rows no longer stop short of the right edge when the next cover doesn't fit (a wide video after posters, a GameCube box after Steam's), which left up to a cover's width empty. D-258's block still centers a view with no full row (two books start where a full row would).
  - **Photos:** their justified rows (D-073) are now these, so a row of photos can also take one more photo a little smaller, and the last row is as tall as the one above.
  - **Arcade's rows** are worked out by the page before it's painted, from each box's shape and the Size, and again when the window's width changes (`lib/gridBlock.ts`); each box gets its width in its row.

### D-258 · Covers in one block whose rows start at its left edge, covers drawn in their shapes from the first frame, the queue repeating, Fade off for the background, the cover behind Now playing optional, long names sliding in the queue
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for each, the layout from Steam's library as the example, asking for a recommendation)
- **Decision:**
  - **Rows as one block:** the Library's Grid view (Collections tabs included) and Arcade's (and the search's games) are one block centered in the view, every row starting at its left edge, as Steam's library does; a row with room to spare, the last one say, fills from the left. Each row was centered on its own before (D-043, D-169). The block is as wide as the widest row, or as a full row of the view's most common cover would be, so two books start where a full row of them would. A Console sort's headings and the Library's Digital and Online lines still cross the whole view. Photos' justified rows (D-073) are unchanged; the Shelf view stays centered, as books on a shelf.
  - **Why this layout (the recommendation):** one left edge for every row reads as a tidy grid whatever the count, the covers keep their places when a filter or a search leaves fewer, and the block stays centered so a wide window doesn't leave everything on one side. With covers of different shapes side by side (a GameCube box beside a Nintendo 64 one, a poster beside a wide video) the right edge isn't straight; making it so would mean stretching covers, which the Library only does for photos.
  - **Arcade's block** is measured by the page before it's painted (`lib/gridBlock.ts`), from its boxes' own widths, and again when the window changes size, so it never shows centered first.
  - **Covers in their shapes from the first frame:** opening a category the first time drew its covers in the category's usual shape for a frame and moved them as soon as their real shapes came (Videos' posters beside wide videos, Pictures' own proportions). The Grid and Shelf views now wait for the shapes (a few milliseconds). The Library's views keep the scrollbar's room at all times, as pages do (D-145): one that showed a scrollbar for its first frame moved every cover 7 px sideways when it went.
  - **The queue repeats:** the music player starts with Repeat on the queue; Repeat still goes queue → song → off, and stays as set until the player stops.
  - **Fade:** Adjust background (D-212) has Fade, on as before; off, the photo shows behind Digitify as it is, without darkening into the page's color, in the window and in the preview. Saved with the background's view. *(Since D-260 a choice of five: Fade, Dim, Blur, Vignette or None.)*
  - **The cover behind Now playing:** Settings › Appearance › Cover behind Now playing (on) turns off the song's blurred cover behind Now playing, in the app and in Big Picture; off, it has the page's own background. *(Since D-260 in Settings › Sound › Now playing.)*
  - **Long names in the queue:** in Now playing's queue a song's name too long for its row slides to show the rest (D-150's way): the one playing always, the others while pointed at, ending in "…" until then.
  - **Not changed:** the background preview's fade missing a strip at its bottom didn't happen in the throwaway library (a bright picture, 100 %, 125 % and 150 % scaling, zoomed or not: the fade covers the whole frame); it waits for a picture of when it happens.

### D-257 · Stop and clear on a button of its own, held (the bar's Stop removed in D-263); covers sharp at every size and under the pointer; Arcade's covers in place from the start
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for each: the hold on a button of its own, so a stray click never clears the queue)
- **Decision:**
  - **Stop, held:** the title bar's player (D-256) has a Stop button (a square) after Next: order is the cover and song, previous, play or pause, next, stop, repeat, mute and the volume. Only holding it for 1.1 s, with the mouse or with Enter or Space, stops the music and clears the queue; a red ring fills around the button itself as it's held, as around the X (D-085), and letting go sooner does nothing. The capsule no longer has a hold: a click anywhere on it that isn't a control opens Now playing.
  - **Covers sharp:** a cover takes its full-size picture (D-183) as soon as its small copy (400 px wide) would be stretched at all, counting the card's lift under the pointer (3 %) and a framed cover's zoom (D-184). It waited for 12 % before, measured without either, so at some sizes (Videos' cards, 415 px wide) and under the pointer a cover was a little soft. It still never goes back to the small copy.
  - **Arcade's covers in place:** a cover of another shape than its box shows whole (D-184, D-198), which was known only once its picture loaded, so it showed cut to its box for a moment, then shifted. Each cover's shape is now remembered once seen, so going back to Arcade draws it right from the first frame; one not seen yet stays hidden until its shape is known (a fraction of a second) and then shows whole, never cut first. The launcher's own art, which always fills its box, shows at once as before. The tiles' staggered appearance (D-041) is unchanged.

### D-256 · A fuller player in the title bar, Details on Now playing, In this series in each item's shape, and the page turn held still
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for each; In this series at its old small height, each cover in its item's own shape)
- **Decision:**
  - **The title bar's player:** while your music plays, the capsule holds, in this order, the cover (framed as set, D-184, and round when the song's shape is a disc), the song and its artists, previous, play or pause, next, repeat (off, the queue, the song), mute and the volume with its percentage. A click anywhere on it that isn't a control opens Now playing (D-078); the cover and song do so from the keyboard too. Holding it for 1.1 s, as long as the X's hold to quit (D-085), fills a red ring around it and stops the music and clears the queue, as Now playing's Stop and clear does; letting go sooner is a click. *(Since D-257 the hold is on a Stop button of its own, not the whole capsule.)* Songs carry their cover's shape for it. The menu music's capsule is unchanged.
  - **Details on Now playing:** an (i) button by the heart and Add to playlist opens the song's page.
  - **In this series:** each cover has its item's shape as the Library draws it (a disc, a square, a poster, a wide video, a photo's own proportions, its own shape when one is set) and its framing, at one fixed height of 138 px whatever the Library's cover size: the row stays small, each cover only as wide as its shape. The core sends each entry's category, kind of media, shape and framing.
  - **The page turn held still:** in two-page view with 3D turn or Page curl, the leaf turning reached past the top and bottom of the window; a scrollbar showed for the turn and the pages under it moved aside by half its width (7 px) until it ended. The turn's layer now keeps what it draws inside the window. Unzoomed, the stage no longer scrolls sideways either, so pages sliding in can't bring a scrollbar at narrower windows.
  - **Not changed:** the Library's highlights coming apart after Back from an item's page didn't happen in the throwaway library (the chosen buttons' sliding highlights measured every 40 ms for 3 s after Back, in five categories, quick and slow, scrolled and in Detailed view: never off by more than 1 px); it waits for a description or a picture of when it happens.

### D-255 · Leftovers out: the covers' service mark, 115 exports and an old filter; the docs of 0.1 to 0.11 kept apart
- **Date:** 2026-12-08 · **Approved by:** project owner (step 5 of the second code review, D-251)
- **Decision:**
  - **The covers' service mark:** `sourceProps`, which put an online item's service on its cover for the colored border D-249 took away, is gone from the 9 views that still set it, with the one rule that used it. The service's tag carries its own `data-source` for its color, so covers look the same; the built stylesheet differs only in that rule.
  - **Exports:** 115 declarations in 46 files that nothing outside their own file used are no longer exported (29 in `api.ts`, 8 in `preferences.tsx`…), so what a file exports is what others use.
  - **An old filter:** a Library view remembered as "collections" (a filter until collections had a tab of their own, D-094) is dropped when the preferences load, so the remembered filter is only ever Digital or Online and the views no longer allow for anything else. Arcade's old collection rules (the Minecraft view, Xbox's since D-236; Favorites as a view, before D-149) are still read as they were: they're saved in the library's database, and changing them there would take a migration for nothing anyone sees.
  - **The docs of 0.1 to 0.11:** decisions D-015 to D-184 are in `docs/decisions/0.1-0.11.md`, and the five phases, how each was tested and the changes up to D-184 in `docs/status/0.1-0.11.md`, as they were, each with a line saying so. `DECISIONS.md` (301 KB, now 114 KB) keeps the foundations (D-001 to D-014) and D-185 on; `STATUS.md` (190 KB, now 70 KB) keeps the changes from 0.12 on, the pictures and Linux rows, the features by phase and the known limitations, with its date and version brought up to now. A D-number is still found by searching the docs.
  - **The test hooks stay:** `DIGITIFY_FAKE_VERSION`, `DIGITIFY_FAKE_DRIVES` (and `dev_write_sample_discs`, which refuses without it), `DIGITIFY_CONFIG_DIR`, `DIGITIFY_SINGLE_INSTANCE`, `DIGITIFY_AUTOSTART_NAME`, `DIGITIFY_DISCORD_PIPE` and `DIGITIFY_DISCORD_LOG`, and `DIGITIFY_LAUNCHBOX_ZIP` are environment variables the tests set on the release build itself, which is what they must try; nothing sets them in normal use. The owner chose to keep them in it (2026-12-08) rather than leave them out with a Cargo feature, which would have meant a build of its own for the tests.

### D-254 · One line ending, the two grab-bag stylesheets in parts, the game menu in a file of its own, the section lines by their name
- **Date:** 2026-12-08 · **Approved by:** project owner (step 4 of the second code review, D-251)
- **Decision:**
  - **One line ending:** every text file has LF line endings, in the repository and on every checkout, on Windows as on Linux (`.gitattributes`: `* text=auto eol=lf`; Git tells text from binary files by itself, and the 35 it keeps as they are are pictures, icons and PDFs). The repository already held LF only; 61 files on this computer had CRLF (one both) and now have LF, so nothing in them changed for Git. It replaces the rule for shell scripts alone.
  - **The stylesheets in parts:** `online-and-extras.css` (2,983 lines) and `now-playing-to-profile.css` (2,676), whose sections came in the order they were decided, are 19 parts named for what they hold (`online.css`, `downloads.css`, `bottom-bar.css`, `profile.css`, `home-shortcuts.css`…), each a run of the old file cut at its own section lines and loaded by `views.css` in the same order (D-173). The built stylesheet is the same to the byte (the same file name), so no rule moved in the cascade. A new rule goes in the part it's about.
  - **The game menu:** a game's ⋯ (`GameMenu`, `GameQuick`, `chooseGameIcon`, `ArcadeSelect`) is in `features/arcade/GameMenu.tsx`, out of `Collections.tsx` (742 lines, now 575), which keeps the collections; New collection… still opens their editor.
  - **The section lines:** `OnlineDivider`, `ONLINE_HEAD` and `.online-divider` are `SectionDivider`, `SECTION_HEAD` and `.section-divider`, as they draw the Digital, Server and Online lines (D-242, D-247); the built stylesheet differs only in that name.

### D-253 · One way to keep a small shared state, one SQL "now", and the core without Clippy warnings
- **Date:** 2026-12-08 · **Approved by:** project owner (step 3 of the second code review, D-251)
- **Decision:**
  - **Small shared states:** `createStore` and `useStore` (`lib/store.ts`) keep the ten values the app shares outside React: what's being done, the corner video, the copy note, the night filter's choice, the sleep timer, the video Discord is told about, casting, Big Picture's flag, the download speed and the library's version. Each had its own listeners and subscribe; about 50 lines fewer, and what each does is unchanged. The controller's actions (the newest listener first), Lighter effects' watch and the media keys stay as they are: they aren't values to follow.
  - **One SQL "now":** `now!()` in `db.rs` is the moment as the library keeps every time (UTC to the millisecond, as the schema's defaults), in place of the same `strftime` written 34 times and two `NOW` constants. The statements stay fixed text (`concat!`): none is built at run time any more. A series' season count, written twice in `films.rs`, is one.
  - **One percent decoding:** `tools::percent_decode` replaces three copies: a direct link's file name, a film link's file name, and the profile card's save path. The film link's copy cut a name at a `&` (*Tom&Jerry.mkv* read *Tom*, never released), and the other two could fail on a `%` just before an accented letter; neither happens now. The local server's own, which reads `+` as a space and refuses a broken escape, stays apart.
  - **Smaller copies:** a long date (*December 8, 2026*) is `date(…, "long")` from `lib/format.ts` for What's new, Achievements' levels and Settings › Arcade's LaunchBox line, instead of three of their own; the nearest scrolling box is Big Picture's `scrollParent`, which dragging to reorder now uses too; the next episode's countdown (8 s) is the player's, which casting reads.
  - **Clippy:** its 29 warnings on the core are gone, with what it suggests (`as_chunks`, `is_none_or`, `sort_by_key`, `?`, no needless `&` or `clone`), names for long types (`Score`, `FoundCover`, `FoundEmulator`, `PageKey`, `Clip`, `Track`), the item to continue (D-068) boxed so its two kinds are of a size, and the length label saying outright that an unknown length has none.

### D-252 · One time format, one list of pictures, and the Library's lines counted at once
- **Date:** 2026-12-08 · **Approved by:** project owner (step 2 of the second code review, D-251)
- **Decision:**
  - **One time format:** `clock` (seconds) and `duration` (milliseconds) in `lib/format.ts` write every length and position: hours from an hour on (*1:15:00*), minutes and seconds below (*4:05*), blank when unknown. Seven copies of their own are gone (Now playing's, Big Picture's Now playing and Online, the video player's, casting's, discs', a link's list); the seek bars no longer take one. Now playing and Big Picture's Now playing, which counted minutes past 60 (*75:00*), now show hours as the rest do.
  - **One list of pictures:** `PICTURE_FILES` (JPG, JPEG, PNG, WebP, GIF, BMP, TIF, TIFF) for every dialog that picks a picture (a cover, a game's cover, the selection bar's cover, Home's and a shortcut's background, the profile's picture and banner, an episode's picture, the Book builder's pages); the core's `files::IMAGE_EXTENSIONS` is the same list once for comic archives, image sets and the Book builder. The dialogs that left TIF out take it now: every one of them reads it through the core, which stores it as JPEG.
  - **The lines counted at once:** a view's Digital, Online, Server and streaming lines (D-242, D-247) come from one count of the view (`library_section_counts`: total, online, network, streaming) instead of three, and the counts refresh when the library changes, as the view does (before, the Server and streaming counts didn't, so a new streaming card or network copy could leave those lines out of place until the view was opened again).
  - **No warning on Linux:** a game icon's `AppError` was brought in for Windows' branch alone, and Linux's build warned it went unused; it's brought in on Windows only.

### D-251 · A second code review, and its safe removals
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for a code-quality and maintainability review of the whole codebase, then for its safe removals first)
- **The review:** every file is reachable from `main.tsx`; every npm package and crate is used; the compiler and Clippy report no dead code; of the UI's 223 calls to the core, two were never made. Most of what's left is repetition (a time formatter written seven times, the small stores' pattern ten times, the SQL timestamp 36 times) and organization (two grab-bag CSS files, mixed line endings, very long docs), proposed as later steps.
- **Gone:**
  - The `online_retry` and `online_clear` commands, their `api.onlineRetry` and `api.onlineClear`, and the queue's `retry`: History's Retry and Clear (D-137) took their place. The queue's `clear` stays, for History's Clear.
  - 91 lines of CSS nothing names: the collection window replaced by collection pages (D-185), `.optional-field`, `.progress.indeterminate` and its animation, `.cover-shape-row`.
  - `library::is_online`: Music's favorite check uses `online_music` as the rest do since D-247, one rule for what can be a favorite.

### D-250 · Play in an online video's and song's ⋯; Remove… at the end of every item's ⋯
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for Play in the ⋯ and right-click menu of Music's and Videos' online copies, as Movies & Series' online and server copies have; and for Remove in every Library item's ⋯ and right-click menu, where it makes most sense and can't be pressed by mistake)
- **Decision:**
  - **Play:** a video or song saved online (D-029) has **Play** first in its ⋯ and right-click menu, with a line under it; it opens the item's Online page, which plays it in its service's player, as its page's Play does. An online song still has no Play next or Add to queue (D-185).
  - **Remove…:** every item's ⋯ and right-click menu, in the Library, on Home and in search, ends with **Remove…**, below a line of its own after Select, in red, the farthest from where the menu opens. It asks first, in the same window as the item's page (*Remove "…"?*, Cancel or *Remove from library*, and the choice to move the copies Digitify made to the Recycle Bin, D-009); files on the computer aren't deleted. Removed, the view stays where it was, and History holds it (D-246).

### D-249 · Online videos and music without a colored border; All / Digital / Online in Videos' Favorites and collections
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for the colored outline around Videos' and Music's online copies to go, leaving only their tag as Movies & Series' online copies have; and for Videos' collections and Favorites to have All / Digital / Online, Music's left without it for now)
- **Decision:**
  - **No border:** an online video's or song's cover no longer wears its service's color as a border (D-029) in any view, on its page or in Big Picture; its service's tag (*YouTube*, *Spotify*…) at the cover's top left says where it plays, as a streaming card's or network copy's tag does (D-241).
  - **The filter:** inside one of Videos' collections and on Videos' Favorites tab, the row of All / Digital / Online shows as on its Media tab; Digital or Online shows just those, without lines, and All both below their lines (D-247). Inside a collection it starts at All each time and isn't remembered (D-043); Favorites' is remembered as Media's is. Music's Favorites has none (online music is never a favorite, D-247), nor its playlists. Replaces D-185's "no filter in Favorites or inside a collection" for Videos.

### D-248 · The Online line reads just Online, in Music and Videos too
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for the Online dividers in Videos and Music to say only Online, not Online videos or Online music)
- **Decision:** The line above the online media in Music's and Videos' views says **Online**, with the cloud, as it does in Everything, Favorites and Movies & Series. Replaces the category names on the line of D-183 and D-189.

### D-247 · Online videos, streaming cards and network copies as favorites; a Digital line above the files
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for the server and online copies, online music aside, to be favorites too, and for the Library to have a line over the Digital items as over the Online and Server ones, in the views that show more than one of them)
- **Decision:**
  - **Favorites:** an online video, a streaming card and a network copy can be a favorite as any item can: *Add to favorites* in their ⋯, on their page and in Big Picture, and the selection bar's *Favorite*. Online music still can't (the core refuses it; in a selection it's left as it is), nor go in a playlist. Replaces the favorite part of D-185 and D-244 for videos and films.
  - **Favorites' order:** with online media among the favorites, Favorites (Everything's tab and the sidebar's) puts what plays online last, below its line, as Everything does (D-189); a category's Favorites tab follows its category (Videos' online videos last; Movies & Series' server, then streaming copies, D-242). Favorites still has no All / Digital / Online filter.
  - **A Digital line:** where a view shows what's on this computer together with online or server items (Music's and Videos' All, Movies & Series' All, Movies or Series, Everything and Favorites), the files have a line of their own at the top, *Digital* with the drive symbol, as the Online (cloud) and Server lines below them. A view with only one of them (a filter, a search, a hand-arranged order) shows none, as before. In Grid, List and Detailed.

### D-246 · History holds everything added to the Library and Arcade, and what left them
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for Downloads & Imports to show the imports by link, the games added, every item added to the Library and Arcade besides the downloads; from the ideas offered chose filters, covers on each row, day headings, removals too, History filled with what was there before, and a scan's many games as one row that opens)
- **Decision:** Downloads & Imports' History (D-137) keeps, besides links and files:
  - **Movies and series from a link** (D-241): a streaming card or a network copy added, or a series' new episodes, with its service or server.
  - **Games that came to Arcade:** what a scan (Refresh, or Arcade's own look) finds that wasn't showing, one entry for each view (*Steam · 3 new games*), and a game added by hand (*Other PC · Added by hand*).
  - **What left:** items removed from the Library (*Removed from Digitify*, one entry for each category), games no longer installed or found by a scan, and games taken off Arcade by hand, each with its name as it was.
  - **What was there before:** once, as History begins (schema 39), each day's items in a category and games in a view as one entry, at the time the day's last came; an item a link's entry already holds isn't said twice.
- **On the page:** a row of filters (All, Library, Arcade, Downloads, Failed); the entries under Today, Yesterday, This week and Earlier, newest first; each with its cover (its item's or game's, or its group's first; grey when removed) or its symbol where it has none; a group's cover says how many, and its arrow opens the list of its items or games, each with its own small cover. An entry, or one of a group's, opens the item's page or the game's panel in Arcade while it's still there. Clear history empties all of it; the library isn't touched. Up to 2,000 entries are kept (the newest by when they happened) and 1,000 listed.

### D-245 · The Collections and Playlists tabs sized apart from their media
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for the Size of a category's Collections tab and Music's Playlists tab to be their own, apart from Media's and Tracks', while what's inside a collection or a playlist keeps the regular view's size)
- **Decision:** Each category's Collections tab has its own Size, apart from its Media tab's (D-198), as Music's Playlists tab has, apart from Tracks'; each starts where its media's was. A collection or a playlist opened shows its items at its media's size (the same slider as Media's or Tracks'). Music's Artists tab keeps Tracks' size. With *Same size in every category* on, the media of every category share one size and the Collections and Playlists tabs share another, so they stay apart either way; Settings says so. *(Replaced by D-260: collections, playlists and artists have the default size, with no Size slider.)*

### D-244 · Online videos, streaming cards and network copies in collections
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for online videos and Movies & Series' online and server items to go in their categories' collections, while online music stays out of playlists and collections)
- **Decision:** An online video (Videos, D-029), a streaming card and a network copy (Movies & Series, D-241) go in their category's collections as any item does: *Add to collection* in their ⋯ and on their page, the selection bar's, a collection's *Add media*, and a playlist imported to Videos with *Put them in a collection* now files its online videos too (D-146). Inside a collection they come last below their lines, as in the category. Online music still goes in no playlist (Music has playlists rather than collections), and no online item is a favorite (since D-247 an online video, streaming card or network copy can be). Replaces the collection part of D-185 for videos and films.

### D-243 · Play first in a game's ⋯ and right-click menu; none on the list's rows
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for the round Play button that showed on a game in Arcade's list as the pointer reached it to go, and for Play at the top of the game's right-click and ⋯ menu instead; then for the boxes' menu to have Play too)
- **Decision:** A game in Arcade's list shows only its ⋯ as the pointer or the keys reach it; the round Play beside it is gone, and the title has that room back. Its ⋯ menu, which is also what a right-click opens (D-197), starts with **Play** and a line under it, then Favorite, Completed and the rest as before; while that game is playing it reads *Playing*, faded and not pressable. A box's ⋯ (in Arcade's grid and on Home) starts with Play too, as the list's does; its Play bar stays on the box (D-185). Clicking a game in the list still opens its details (D-203), with its own Play. Replaces the list's Play button of D-203.

### D-242 · Movies & Series in one row: All, Movies, Series, Digital, Online, Server
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for Movies & Series' streaming cards and network copies to be kept apart from the rest as Music's and Videos' online items are, and for one row of buttons in the order All, Movies, Series, Digital, Online, Server)
- **Decision:** Movies & Series has one filter row: **All** (everything), **Movies**, **Series**, **Digital** (with files in the library), **Online** (a streaming service's card, D-241) and **Server** (a copy on your network, D-241), each with its symbol (layers, clapperboard, TV, drive, cloud, server). It's remembered as the kinds were (D-184). Under All, Movies and Series, in any sort but a hand-arranged one and outside a search, what's on this computer comes first, then the network copies below a line with a server symbol, *Server*, then the streaming cards below a line with a cloud, *Online*, each part in the chosen sort, as Music's and Videos' online items come last below their line (D-183). A line shows only when the view holds more than one part (all network copies, for instance, draw none), in the Grid, List and Detailed layouts, as in Music and Videos. Replaces Movies & Series' kinds row of D-184.

### D-241 · Movies & Series from a link: streaming services and network copies
- **Date:** 2026-12-08 · **Approved by:** project owner (asked for a movie's or a series' link to go in Movies & Series: a streaming service's, such as Netflix or Disney+, and a server's on the local network that needs no account, such as a friend's dxFlix; after hearing that Digitify can't play the services' DRM-protected video nor use a browser's cookies, approved a card that opens the service in the browser, and network copies that play in Digitify's player)
- **Decision:** Movies & Series › Add › **From a link…** (also in the command palette) takes a link and says what it is before anything is added:
  - **A streaming service's movie or series** (Netflix, Disney+, Max, Prime Video, Apple TV+, Crunchyroll, Paramount+, Hulu, Peacock, ViX, MUBI, Star+, Pluto TV, Tubi), recognized by its address. Its page's public title, description and picture (what it shares for link previews) are read once; what it doesn't share is written in by hand, and the picture can be set later in Edit details. Movie or series comes from the address when it says (`/series/`, `/movies/`), else the person picks. The card plays nothing itself: **Play on Netflix** opens the link in the default browser, where the person is signed in. Digitify can't know what was watched there, so it's marked by hand (Mark as watched, on its page and its ⋯).
  - **A movie or a series on a server on the local network**: a host with a private, loopback, link-local or Tailscale (100.64/10) address, a name without a domain (`dx-server`), `.local`, `.lan`, `.home.arpa`, `.internal`, `.ts.net`, or a name that resolves only to such addresses. A movie's page is read for its `<video>` (or its `<source>`, or `og:video`), its heading, description, genre and poster; a series' page for its episodes by season (links whose class says *episode*, in a box with `data-season`, each with its number, title and picture, as dxFlix shows them); a link to a video file (or HLS/DASH) is taken as it is. It becomes a **network copy**: an online item (D-028) that plays in Digitify's own player (mpv), with resume, its audio tracks and subtitles, Big Picture and Continue watching. Digitify keeps the page's link and asks the page for the video each time it plays, so a renamed file is still found (the series page's video link is the second try). Pasting a series' link again adds only its new episodes.
  - Anything else is refused with what Movies & Series takes; internet videos still go to Videos (D-134).
- **Where it is:** the cover's tag says it: *Movie · Netflix*, *Series · dx-server*. The page says *Netflix · Opens in your browser*, or *dx-server · On your network*; while the server doesn't answer (asked every half minute while the page shows), *Server offline*, with Play off. A network copy's page also has *Open on dx-server* (its page in the browser).
- **Limits:** network copies and streaming cards are online items: not favorites (D-185; they go in collections since D-244), not downloaded (Download isn't offered), not cast (Cast is hidden: they play from their server on this computer). A server that asks to sign in, or what it hides behind a password (dxFlix's hidden titles), isn't taken: Digitify never signs in. Nothing is written to the server. A local server's own certificate is accepted (it's on the local network).
- **Why not more:** the services' video is DRM-protected; Digitify has no licensed decryption module and never works around one (D-007), and their pages refuse embedded browsers. Reading a browser's cookies would mean taking its sign-in from outside it, which browsers block on purpose and the services forbid.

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
