<p align="center">
  <img src="docs/images/banner.webp" alt="Digitify: your whole media collection and all your games, in one place" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Ryken64/Digitify/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Ryken64/Digitify?label=download&color=1592d0"></a>
  <img alt="Windows and Linux" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux-2d3748">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-29a383"></a>
</p>

# Digitify

Digitify is an offline-first desktop app for **Windows and Linux** with two purposes (D-110):

- **Library**, a home for all your media: your books, comics and manga, music, videos, movies and series in one library that lives on your own computer, with built-in readers and players.
- **Arcade**, a universal launcher for your games: the games of your PC stores (Steam, Epic Games, Xbox, GOG, Ubisoft Connect, the EA app, Battle.net, Amazon Games, itch.io, Heroic, Lutris, and Minecraft), of your emulators, and any program you add, each started the way it always starts.

No accounts, no cloud, no telemetry: it goes online only when you ask it to, such as importing from a link or looking for covers (D-008, D-028). See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) for the original brief.

## Download

**[⬇ Get the latest version](https://github.com/Ryken64/Digitify/releases/latest)** · free, no account, no ads.

| Your computer | Download | Then |
|---|---|---|
| **Windows 10 / 11** (64-bit) | [**Digitify-Setup-Windows-x64.exe**](https://github.com/Ryken64/Digitify/releases/latest/download/Digitify-Setup-Windows-x64.exe) | Open it and follow the steps. |
| **Ubuntu, Debian, Linux Mint, Pop!_OS** | [**Digitify-Linux-amd64.deb**](https://github.com/Ryken64/Digitify/releases/latest/download/Digitify-Linux-amd64.deb) | `sudo apt install ./Digitify-Linux-amd64.deb` |
| **Arch, Manjaro, EndeavourOS, CachyOS** | [the .deb](https://github.com/Ryken64/Digitify/releases/latest/download/Digitify-Linux-amd64.deb) and [**Digitify-Arch-install.sh**](https://github.com/Ryken64/Digitify/releases/latest/download/Digitify-Arch-install.sh) | `bash Digitify-Arch-install.sh` (in the folder with both) |
| **Any other Linux** | [**Digitify-Linux-x86_64.AppImage**](https://github.com/Ryken64/Digitify/releases/latest/download/Digitify-Linux-x86_64.AppImage) | Install `mpv` and `ffmpeg`, then `chmod +x` it and run it. |

Each release also has `SHA256SUMS.txt` to check the files. Older versions: [all releases](https://github.com/Ryken64/Digitify/releases).

> **Windows says "Windows protected your PC"?** The installer isn't signed with a paid certificate yet. Click **More info**, then **Run anyway**.

## Screenshots

<p align="center"><img src="docs/images/tour.gif" alt="A short tour: Home, Movies & Series, Videos, Books, Arcade and Big Picture" width="100%"></p>

<table>
  <tr><td width="50%"><img src="docs/images/screenshots/home.webp" alt="Home: your shortcuts, the Spotlight and what comes next"><br><sub>Home: your shortcuts, the Spotlight and what comes next</sub></td><td width="50%"><img src="docs/images/screenshots/arcade.webp" alt="Arcade: your games from every store and emulator (here Steam, Epic Games, Xbox, GameCube and Nintendo 64), with their covers"><br><sub>Arcade: your games from every store and emulator (here Steam, Epic Games, Xbox, GameCube and Nintendo 64), with their covers</sub></td></tr>
  <tr><td width="50%"><img src="docs/images/screenshots/arcade-panel.webp" alt="A game's details: play time, your review, keywords and collections"><br><sub>A game's details: play time, your review, keywords and collections</sub></td><td width="50%"><img src="docs/images/screenshots/bigpicture.webp" alt="Big Picture: the TV interface for controllers"><br><sub>Big Picture: the TV interface for controllers</sub></td></tr>
  <tr><td width="50%"><img src="docs/images/screenshots/movies-grid.webp" alt="Movies & Series: wide covers, each tagged Movie or Series"><br><sub>Movies & Series: wide covers, each tagged Movie or Series</sub></td><td width="50%"><img src="docs/images/screenshots/books-shelf.webp" alt="Books on wooden shelves"><br><sub>Books on wooden shelves</sub></td></tr>
  <tr><td width="50%"><img src="docs/images/screenshots/comic.webp" alt="Comics and manga, page by page or as spreads"><br><sub>Comics and manga, page by page or as spreads</sub></td><td width="50%"><img src="docs/images/screenshots/nowplaying.webp" alt="Now playing, with its queue"><br><sub>Now playing, with its queue</sub></td></tr>
  <tr><td width="50%"><img src="docs/images/screenshots/pictures.webp" alt="Pictures, in albums from your folders"><br><sub>Pictures, in albums from your folders</sub></td><td width="50%"><img src="docs/images/screenshots/profile.webp" alt="Your profile, shared as a picture"><br><sub>Your profile, shared as a picture</sub></td></tr>
</table>

<sub>The screenshots show a demo library of well-known titles: their cover art belongs to its owners and is shown only to illustrate the app; the songs, films and pages behind them are stand-ins made for the screenshots, and the dachshund and raccoon photos and clips come from Wikimedia Commons. Credits: [docs/images/CREDITS.md](docs/images/CREDITS.md).</sub>

## What it does
- **One library** for Pictures, Videos, Music, Movies & Series and Books (books, comics and manga together, each tagged, with a filter), in fixed categories you can reorder or hide. Each file is its own item (a series keeps its episodes together).
- **Music from videos:** a video added to Music becomes an MP3 track (its sound; the video stays as it is).
- **Import** files and folders (kept where they are, or copied into the library folder), with their metadata and artwork, from Add or by dropping them on a Library category (only what it holds goes in; anything else is named and left out), or into one of its collections, which they join (with what was there already, never added twice; pictures pasted or dragged from a browser inside a Pictures collection join it too); duplicates are recognized by content. Library's Refresh looks again at your files: new ones in the watched folders, files gone or back, and files changed where they are, read again.
- **From a link:** Music and Videos each have their own menu, saying which sites they take. Videos, songs, playlists and channels from YouTube, YouTube Music, SoundCloud, Bandcamp, Twitch, Dailymotion and the other sites yt-dlp knows are downloaded into the library (as sound in Music, as video in Videos, in the quality and format you pick) and look like any other file, or are saved as online items that play in the services' own players. Spotify links are online items (its music is DRM-protected). Items saved online can be downloaded later. A whole playlist or channel comes in at once, two downloads at a time, into a new or existing collection (videos) or playlist (songs); several links can be pasted together or added one after another, and Music marks songs you already have. yt-dlp comes with Digitify and can be updated from Settings › Online services.
- **Downloads and imports:** a thin bar along the bottom of the window shows what's coming in from links and files, and opens its own page: progress, cancel, the download speed, Pause and a speed limit, your disks (with a warning when the library's runs low), the watched folders, and the history of everything added to the Library and Arcade or taken out of them (links, files, movies and series from a link, games found or added, what was there before; by day, with covers, filtered by Library, Arcade, Downloads or Failed; kept until you clear it, or remove one entry with its ×), with retry for what failed, LaunchBox's database while it downloads, and buttons to Settings' backups and Check for updates. The bar also has Recent, the games you played lately, and Digitify's version, which shows what's new.
- **Moving around:** each page has its own Back (no back or forward in the title bar), an item's page steps to the previous and next item of the list it was opened from (going round at the ends), Play on music opens the music player, and the video player's Back keeps the video playing in a corner while you browse (or closes it, in Settings), with its volume on it, closed when you open a book or a picture; over the image viewer, the players and the readers the window's X closes them, not Digitify (hold it to quit); drag the corner video from anywhere on it to any corner (its picture holds still while it moves) and double-click it to make it big again.
- **Videos:** a video opens straight in the player, with **Details** at the top for its page, as a photo opens in the viewer (with the setting Back keeps the video playing on, it keeps playing in a corner while its page is open; Movies & Series open their page first, and a video online only or missing too); a song plays at once on Now playing, with Details there; Settings › Library › Opening can open Pictures, Videos or Music on their page first instead, each on its own. A short silent preview plays on a cover while the mouse is on it (in Big Picture, on the selected tile), made once with FFmpeg and kept; each cover says its file's kind (MP4, MKV…).
- **Movies & Series from a link:** a movie's or a series' link from a streaming service (Netflix, Disney+, Max, Prime Video and more) becomes a card with its title and picture; Play opens it in your browser, where you're signed in (their video is DRM-protected, so Digitify doesn't play it, and never touches your accounts or cookies). A movie or a whole series on a server on your own network that needs no account (a NAS, a home media server) becomes a network copy: it plays in Digitify's player, resuming where you stopped, while the server is on; pasting a series' link again adds its new episodes. Online videos, streaming cards and network copies can be favorites and go in collections; online music can't.
- **Videos into Movies & Series:** Movies & Series › Add › From Videos turns videos you have into movies, or into a series' episodes, and their copies move to Movies & Series' folder. Files added to Movies & Series are asked whether they're each a movie or a series' episodes (files named as episodes, S01E02, start as their series', each in its season). Covers there are horizontal (or vertical), tagged Movie or Series; a series' Edit sets its episodes' order and thumbnails, and adds or takes out episodes; a movie plays on its own, a series through its episodes.
- **Views:** Grid, Shelf (with wood, glass or metal shelves), List, Detailed and a 3D Carousel, and for Music's songs Tracks, one a row; rows that fill the width from edge to edge, each a little bigger or smaller than your Size (as Google Photos' and Flickr's), left to right and centered; sort by title, date, year, creator, duration or your own order (drag covers into place); a Size for each category (collections, playlists and artists keep one size); filter by All, Digital, Online (Music and Videos; Videos' Favorites and collections too), by kind (Books: books, comics, manga; Movies & Series: movies, series, and Digital, Online and Server, its streaming cards and network copies coming last under All, each below its own line, as the files are below a Digital line wherever a view mixes them) and Collections; any cover can be framed as you like (zoomed and moved, as a profile picture, or fitted whole with its own picture blurred around it), or given another item's cover as it's framed there, to one item or a selection; and each view is where you left it when you come back from an item.
- **Organize:** each category's Media, Collections (folders that open as a page, with Add media, Rename and Delete, an item in as many as you like; Music uses playlists, and Playlists and Artists have every view Tracks has) and Favorites, as tabs, and multi-select edits of items (started from Select or a right-click, in the Library and Arcade; collections and playlists aren't selected) that offer only what fits every selected item (cover image and shape, add to playlist, add to collection…). Each item's ⋯ (or right-click) plays it (an online video or song on its own page), favorites it, files it, and at its end, in red, removes it after asking. A view's parts (Digital, Game Clips, Online…) each have their line, even for one item, and a click on it folds the part away and back, in the Library and in Arcade.
- **Pictures:** photos and GIFs (moving in their previews, each tagged with its kind, and in tabs of their own: All, Images, GIFs, Digital, Game Screenshots) with their albums (from folders), pasted in (Ctrl+V) or dragged straight from a web page, as many at once as you like, the original fetched so a GIF keeps moving, shown whole at one height (justified rows in the grid, and on a picture's page), EXIF details and an image viewer with zoom (and a zoom slider), slideshow, photo info at the side, the format, size and file size, turn and mirror; a photo can be Digitify's background, behind the whole app, placed as you like (dragged, zoomed, to fill the window or fit whole), with Fade, Dim, Blur, Vignette or nothing over it.
- **Adding games:** pick them from a list of the programs on your computer, as Steam does for non-Steam games (icon, name and place; search, sort, several at once), or browse for any program.
- **Your profile:** a picture and a banner of yours, a cover, or one from Pictures (a GIF keeps moving); a level from your time and milestones, your consoles and launchers, everything you rated and your most played songs, shared as one picture.
- **Controllers:** Settings › Controller (also inside Big Picture) sets Big Picture's buttons (swap confirm and back, button names, any action on another button) and sticks (dead zone, scrolling), with a live test.
- **Arcade:** a launcher for your installed PC games (Steam, Epic Games (the classic and the new launcher), Xbox and GOG on Windows; Ubisoft Connect, the EA app, Battle.net, the Rockstar Games Launcher, the Riot Client and Amazon Games on Windows; Steam and itch.io on both; Heroic and Lutris on Linux; Minecraft: Java Edition through its launcher, Bedrock on Windows, and each Prism Launcher or MultiMC instance, on both), for any game you add by its program (in its own Other PC view), with their launchers' covers, which it keeps up to date as you install and remove them, and for the games of Dolphin (GameCube, Wii), Project64 (Windows) and RMG (Nintendo 64), DuckStation (PlayStation), PCSX2 (PlayStation 2), RPCS3 (PlayStation 3), melonDS and DeSmuME (Nintendo DS), Mesen (NES, Super Nintendo, Game Boy, Game Boy Advance, PC Engine, Master System, Game Gear, SG-1000), FCEUX and Nestopia (NES), Snes9x and ZSNES (Super Nintendo), mGBA (Game Boy, Game Boy Advance), Kega Fusion and BlastEm (Mega Drive, Sega CD, Master System, Game Gear; Kega Fusion also the SG-1000 and SC-3000), Flycast and nullDC (Dreamcast), PPSSPP (PSP), Azahar / Lime3DS / Citra (3DS), Cemu (Wii U), Ryujinx (Switch), xemu (Xbox), Xenia (Xbox 360, Windows), ares (many consoles), MAME (Sega Pico, Yamaha Copera, SG-1000 and SC-3000), and RetroArch's playlists (each console in its own view, started with its core): it finds the games in their folders, shows their covers, and starts each in its emulator with the emulator's own settings, counting play time. A store or console shows only once it has a game, and the views scroll in one row however many there are. Configuration sorts it all in tabs (launchers, which emulator plays each console, emulators by maker, folders and covers), with each store's and console's symbol; an emulator found but not wanted can be set aside. Find covers shows every cover found to choose from: also LaunchBox's database (downloaded once when you ask), Nintendo's store and the Microsoft Store, and SteamGridDB with your own key, by the game's name, the other names LaunchBox knows it by, or any words you type (it needn't be exact). A list at the left, as in Steam, holds the games shown under their consoles and launchers, each with its icon (its launcher's or program's, or its console's symbol in that console's colour, or one of your own), in the boxes' order and under their headings, with Find games, Sort, Surprise me and Select at its top; it folds by group, widens and hides to a strip. A game's details open in a wider window in the middle, as in Epic Games. With the mouse on a game, a Play bar runs along its cover and a ⋯ button (or a right-click) plays it, marks it a favorite or completed or puts it in a collection. Collections, as in Steam, on their own screen: Favorites, Completed, your own, and dynamic ones that fill themselves by words in the name, consoles and launchers, play state and completed; games can be marked as completed and sorted by console under headings, and given keywords of your own (one game or many at once) that the search and dynamic collections find them by. Surprise me, in Arcade and the Library, picks something you haven't finished; Steam's own play time can be brought into Arcade; Home sums up your week and saves it as a picture. Each game can play in its own emulator; nothing sits under the boxes, close together, and pointing at one shows its name over it, with where it's from and the time played under a line; and a tab in the box's corner shows its store's or console's logo, with its name when pointed at, the logo and name, the logo alone or nothing (Settings › Arcade). The search in the title bar opens its own screen with your media and Arcade's games, one or both. Up to three games can run at once (or as many as Settings › Arcade › Games at once allows); Steam's apps that aren't games (Wallpaper Engine and the like) are left out. While a game runs Digitify stays open with its menu music silenced (you can turn it back on; a song you're playing goes on), or hides until the game ends, or closes, as set in Settings › Arcade. Its views (All games, first and shown when it opens unless switched off, All PC games, All ROM games, each store, each maker's consoles in one menu) can be reordered or hidden in Settings › Arcade, which lists every store and console, greyed until it has games. Minecraft's games show under Xbox. Game folders can be set per emulator; games can be selected, removed or put in your own order by dragging. Covers come from Dolphin, RetroArch, GameTDB, libretro-thumbnails or the stores; Find missing covers looks for all the missing ones at once; covers that move (animated PNG, WebP or GIF, SteamGridDB's animated ones too) move, as on Steam. Arcade's Refresh looks again for games and takes the covers and icons the launchers show now (and Steam's play time, if you like). No games, BIOS or emulators are included.
- **Updates:** when it opens, Digitify checks GitHub quietly for a newer version and offers to install it (downloaded, checked against the release's checksums, installed for you); the check can be turned off in Settings › About.
- **Readers:** ebooks (EPUB and more), PDFs, comics and manga (CBZ, CBR, CB7, CBT, image folders) with right-to-left reading, page-turn effects and bookmarks; Mark as read, and a small check on what you've finished (read or watched).
- **Viewers alike:** pictures, videos, movies and series, books, comics and PDFs share one look, in the style of Windows 11's Photos: a thin bar at the top and one at the bottom, beside the picture, video or page in a window, over it in full screen, where they hide after a few idle seconds.
- **Game clips and screenshots:** Medal's clips, screenshots and edits, Steam's screenshots (their folders watched by themselves) and those in a game's Game media watched folders come in seconds after they're saved, kept where they are, in a collection per game in Videos and Pictures with the game's name and cover, which Digitify keeps (it goes when empty). A Medal clip is called by the title you gave it in Medal, read from Medal's own database without changing it, and takes a new title when you change it there, never its file's name again; one you rename in Digitify keeps your name until Edit details' Refresh Medal Name brings Medal's back, and one with no title (or deleted in Medal, whose titles then stay only on medal.tv) keeps its game and date. They have their own tabs, Game Screenshots in Pictures and Game Clips in Videos, after Digital. A game's details show them in a row with arrows, each opening in a viewer that shows it whole, with previous and next, a clip's timeline and its own volume; videos and pictures already in the library can be given to a game too, and a game's Folders & files lists the watched folders it reads (Medal's, Steam's and its own, each Watching or Not connected, as Library watched folders show); a game's details show its clips and screenshots newest first and every one of its files. Medal's, Steam's and a watched folder's go with their source: switched off, or their name or folder unlinked, they leave the Library and come back as they were when it's on or linked again (off and on, a source links everything again as the first time, and a Medal name's folders show together); files added one by one (from your files or the Library) are each moved to another game or unlinked, back into the Library. The files themselves are never moved or deleted. In the Library they can be favorites and in collections, many at once in their own tabs and in the game's collection, and are removed only once unlinked. Arcade › Configuration › Game media switches each source (all off in a new library), shows each one's clips, screenshots and files detected, changes their folders, lists what's linked to each game and links a name to its game; Look now says what it found.
- **Players:** video through mpv (subtitles for movies and series, audio tracks, chapters, resume for films and series, hold the picture for 2×, the volume kept from one video to the next, Videos' and Movies & Series' each their own, and Cast to a Chromecast on your network, converted as it plays when the Chromecast can't play the file), music with a queue (repeating unless you change it), crossfade between songs (2 to 12 seconds, with no gap, the players dissolving one song into the next and a crossfader in Now playing), lyrics in Now playing (from a .lrc given in Edit details, one beside the song or its tags, timed ones following it, or found on LRCLIB when you ask: Find lyrics for a song, or for an album's songs without them, sending only the song's title, artist, album and length; changed from Now playing too, which opens on Queue or Lyrics as you left it, or always one, in Settings, and folds them away to a strip), playlists, a player always in the title bar (the song's cover, shuffle, previous, play, next, repeat, mute and the volume; with only the menu music, greyed but for Play, which plays yours) and a Now playing page on one screen whose Play, with nothing queued, shuffles your library, and the menu music (Digitify's own themes for the main menu, Settings and Big Picture, crossfading as you move between them, or your music, named as your Library names it). The queue is kept for the next time Digitify opens, paused where you left it (Settings › Sound › Remember the queue). Settings › Sound › Volume holds a volume and a mute for each sound, 70% to begin with and kept for next time, with Reset All to Default.
- **Discs:** play and rip audio CDs (verified), play and import home-made DVDs and Blu-rays, from a page of their own (a button beside Achievements on Home) with a disc that turns in the colours of a CD, a DVD or a Blu-ray, and what a drive can do even before there is one. Copy-protected discs are recognized and never worked around (D-007).
- **Big Picture:** a full-screen TV interface for Xbox and PlayStation controllers (or the mouse), with a startup animation and sound, its own Home, library, search with an on-screen keyboard, a Now playing screen for music, a series' episodes to pick from, marks for what you've completed, watched or read, and players and readers in its own look, driven button by button like a console.
- **Find and keep track:** a command palette (Ctrl+K) to find anything, your own star ratings and notes, an Up next row, monthly goals and a streak in the statistics, a video that keeps playing in a corner while you browse, video bookmarks, "Because you liked" from your own library, your year in Digitify, achievements and an activity calendar.
- **Safe:** automatic backups (daily, weekly or monthly) to another drive, and a library check for missing files and duplicates (the same file, the same picture at another size or format, the same song in two files), to choose the one to keep.
- **Around the desktop:** a clock in the title bar (its date when you point at it), media keys and the system's media controls, a small floating music player over every window (games in a window or borderless too, never taking their keyboard; its controls an arrow away; bigger if you like; Undock and Dock, and back in the bar while Now playing is open), keys for the music that work outside Digitify (off until switched on, with Ctrl, Alt or Win), an icon by the system's clock (and keeping it running there, quietly, when closed, if you like), only one Digitify open at a time, watched folders that import new files by themselves (chosen as you add a folder, managed in Downloads & Imports), a sleep timer, "continue where you left off" when it opens, a night filter for reading, and Copy on a picture, GIF, video or song to paste the file in a chat, a mail or a folder.
- **Your profile:** your picture (framed and adjusted as you like, its frame in the title bar too), banner, name and a line about you, with what your library says about you (items, games and hours played, games completed, this year's time, achievements), shared as a picture made on your computer; in Big Picture too. Customize page gives it your colour (the app's, the banner's or any) and your order of parts, laid out side by side to use the window's width; a showcase of five favourites with your words, three achievements by your name, a status (yours, or what's going on: the game you play and the song you listen to, together), a video banner; a calendar of your days (click one for what you did), streaks, goals for the year, what you left half done (Continue, Play), where your time goes (by console, kind, genre, weekday and hour) and a timeline.
- **Digitify Rewind:** every December (and in January for the year before), your year as an animated full-screen story with music of its own: your hours and days, your games, reads, watches and songs of the year with their covers (in their own shapes and framing, as in your library), your busiest month, day and hour, your longest streak, what you finished, added and reached, the change from last year and who you were; it ends on a card with your covers to save as a picture. Each year is kept on your profile to watch again. It tells only what Digitify recorded, so the first is shorter.
- **The manual:** Digitify Manual, a book in Books (A5, a chapter for each part of Digitify, with drawings of every screen) explaining every feature; it updates itself, and Books › Add brings it back if deleted.
- **Make it yours:** five styles (Breeze, Cinematic, Frutiger Aero, Minimal and Y2K Chrome) in light and dark, palettes, accent colors, colors per section, a customizable Home (big shortcut cards, a Spotlight with today's pick and a game of the day) with Arcade's games and statistics of what you read, watch, listen to and play, keyboard shortcuts, animations you can turn off, opening maximized or at a regular size, starting with your computer, an Everything view you can turn on, and a performance mode for slower computers.

Progress, test results and known limits are in [docs/STATUS.md](docs/STATUS.md); every decision is in [docs/DECISIONS.md](docs/DECISIONS.md). Versions 0.1 to 0.11's are kept apart, in [docs/status/](docs/status) and [docs/decisions/](docs/decisions).

## Documentation
| Document | Contents |
|---|---|
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | The original project brief, verbatim |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Every approved product and architecture decision (D-001…); D-015 to D-184 in [docs/decisions/](docs/decisions) |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases, milestones and open decisions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is put together |
| [docs/STATUS.md](docs/STATUS.md) | Feature status, test results and known limitations; 0.1 to 0.11's in [docs/status/](docs/status) |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Licenses of the helper programs and libraries |
| [docs/images/](docs/images) | The README's banner, tour and screenshots, the repository's social preview (`social-preview.png`), and their credits ([CREDITS.md](docs/images/CREDITS.md)) |

## Installing

### Windows 10 / 11 (64-bit)
Run `Digitify-Setup-Windows-x64.exe`. It installs for you alone in `%LOCALAPPDATA%\Digitify` without admin rights, and adds Start menu and desktop shortcuts. A newer version's installer goes in over it (Do not uninstall comes chosen), keeping your shortcuts and Start with your computer. Uninstall it from Settings › Apps; that removes the program, never your library folder, settings or logs.

### Linux (64-bit)
- **`.deb`** (Ubuntu, Debian, Linux Mint, Pop!_OS…): `sudo apt install ./Digitify-Linux-amd64.deb`. It brings in `mpv`, `ffmpeg`, `udisks2` and GStreamer (the web view's sound, and the decoders YouTube's player needs) from the distribution. Digitify then appears in the applications menu. Uninstall with `sudo apt remove digitify`.
- **Arch Linux and Arch-based** (Manjaro, EndeavourOS, CachyOS…): put `Digitify-Arch-install.sh` next to the `.deb` and run `bash Digitify-Arch-install.sh` as your normal user. It installs only the missing packages Digitify needs, YouTube's video decoders included (never `pacman -Syu`), turns the `.deb` into a pacman package and installs it. Uninstall with `sudo pacman -R digitify`. If pacman reports missing files (404), your package lists are out of date: update your system as you normally do, then run it again.
- **AppImage** (any distribution; it carries its own GStreamer for the app's sounds, without an H.264 decoder, so YouTube videos don't play in it: on Ubuntu-like and Arch-based systems use the `.deb` or the Arch script for that): install `mpv` and `ffmpeg` with your package manager first, then `chmod +x Digitify-Linux-x86_64.AppImage` and run it. Nothing is installed; delete the file to remove it.

On Wayland desktops Digitify runs through XWayland (needed to show video inside its window). Disc drives appear as `sr0`, `sr1`…; your user needs read access to them (usually the `cdrom` or `optical` group).

## Publishing a new version
Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add its entry to `src/lib/releaseNotes.ts`, commit, then tag it and push the tag:

```
git tag v0.9.3
git push origin v0.9.3
```

GitHub Actions builds the Windows installer and the Linux packages, runs the tests, and puts the four files into a draft release under the names above, published once all of them are there with their checksums (the README's links always give the newest). It refuses a tag that isn't the version in `package.json`. To build the installers on your own computer instead: `npm run installer` (Windows, into `installer\`); for Linux, Actions › **Build installers** › **Run workflow** keeps them for a week, and `npm run installer:linux` downloads them (needs the [GitHub CLI](https://cli.github.com)).

## Building from source

### Windows 11 x64
- [Node.js](https://nodejs.org) LTS, [Rust](https://rustup.rs) stable (MSVC toolchain)
- Visual Studio 2022 or newer with the **Desktop development with C++** workload
- Microsoft Edge WebView2 Runtime (preinstalled on Windows 11)

```powershell
npm install
powershell -ExecutionPolicy Bypass -File scripts\fetch-deps.ps1    # pinned mpv, FFmpeg and PDFium, hash- and DRM-checked
powershell -ExecutionPolicy Bypass -File scripts\make-samples.ps1  # synthetic test media in samples\
npm run tauri dev                                                  # development build with hot reload
npm run installer                                                  # optimized build + installer, copied to installer\
npm run installer-art                                              # redraw the installer's art from src-tauri\installer\art.html
```

### Linux x64 (Ubuntu 22.04 or newer)
```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev \
  libxdo-dev libssl-dev libdbus-1-dev libx11-dev pkg-config patchelf file mpv ffmpeg \
  gstreamer1.0-plugins-base gstreamer1.0-plugins-good
npm install
bash scripts/fetch-deps.sh     # pinned PDFium, hash- and DRM-checked
npm run tauri dev              # development build
npm run tauri build            # .deb and AppImage in src-tauri/target/release/bundle/
```

The workflow in [.github/workflows/build.yml](.github/workflows/build.yml) does the same on GitHub for both platforms. Every change is made for Windows and Linux together (D-031).

## Trying it
1. On first launch, choose a library folder. The suggestion is `Digitify Library` in your user folder.
2. Use **Add** › **Import a folder…** and pick `samples\import-test` (or drag it onto the window): an EPUB, a PDF, page photos, a manga and a comic, music and videos, all synthetic.
3. Browse with the Grid, Shelf, List, Detailed and Carousel views, open an item, play or read it.
4. Try **Add** › **From a link…** in Music or Videos with a YouTube or SoundCloud link, and **Big Picture** from the controller button in the title bar.

| | Windows | Linux |
|---|---|---|
| Settings and library location | `%LOCALAPPDATA%\com.digitify.desktop\config.json` | `~/.local/share/com.digitify.desktop/config.json` |
| Logs | `%LOCALAPPDATA%\com.digitify.desktop\logs\` | `~/.local/share/com.digitify.desktop/logs/` |
| Online-service keys | encrypted with DPAPI in the config folder | the desktop keyring |

Set `DIGITIFY_CONFIG_DIR` to use another config folder, for example for a throwaway test library.

## Tests
```powershell
cd src-tauri; cargo test --release
```
GitHub Actions runs them on Windows and Linux with every build.

## Project layout
```
src/                  React + TypeScript UI
src/styles/           Its styles, in parts loaded in order by app.css and views.css
src-tauri/src/        Rust core (database, import, readers, players, discs, online import…)
src-tauri/migrations/ SQLite schema migrations
scripts/              Dependency fetching, sample generation, installer helpers
.github/workflows/    Installer builds for Windows and Linux
docs/                 Requirements, decisions, roadmap, architecture, status
LICENSE               MIT
```

## Acknowledgements
Digitify was developed with the assistance of [Claude](https://claude.com/claude-code), Anthropic's AI coding assistant.

## License
Digitify is free and open source under the [MIT License](LICENSE). The helper engines it comes with run as separate programs or libraries under their own licenses: mpv (GPLv2+), FFmpeg (LGPL build), PDFium (BSD), yt-dlp (Unlicense) and UnRAR (its own license); their notices ship with the app ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). No media is included: the covers in the README's screenshots belong to their owners and are shown to illustrate the app ([docs/images/CREDITS.md](docs/images/CREDITS.md)); test media is generated by `scripts\make-samples.ps1`.
