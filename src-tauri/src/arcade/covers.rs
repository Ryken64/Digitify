//! Arcade's covers (split from mod.rs, D-173): found for new games (the emulators' own art, the
//! stores', GameTDB, libretro-thumbnails, LaunchBox, the Microsoft Store, SteamGridDB), chosen by
//! hand among every one found, and kept in the library's artwork.

use super::*;

/// Covers for `ids`: Dolphin's cache at once; when `download`, GameTDB (GameCube and Wii, by disc ID)
/// and libretro-thumbnails (every console, by name; D-035) in the background. Returns how many
/// games wait for a download.
/// Each store game's art by its path (`store://…`): on this computer, and its launcher's online.
pub(super) type StoreArt = HashMap<String, (Option<PathBuf>, Option<String>)>;

fn store_art_now() -> StoreArt {
    stores::scan_all_cached()
        .into_iter()
        .flat_map(|found| found.games)
        .map(|g| (format!("store://{}/{}", g.store.key(), g.key), (g.cover, g.cover_url)))
        .collect()
}

/// Steam's covers' shape (D-198): 600 × 900, 2 : 3, give or take 4 %.
pub(super) fn steam_shaped(bytes: &[u8]) -> bool {
    imagesize::blob_size(bytes).is_ok_and(|size| size.height > 0 && (size.width as f64 / size.height as f64 * 1.5 - 1.0).abs() <= 0.04)
}

/// `steam_shape` (D-198): covers in Steam's shape first; a picture of another shape on this computer
/// waits, with downloads, for one of that shape online, and is used when none is found.
pub(super) fn find_covers(app: &AppHandle, library: &std::sync::Arc<Library>, ids: &[i64], local: &LocalArt, download: bool, store_art: Option<StoreArt>, steam_shape: bool) -> AppResult<usize> {
    // Waits for Steam's shape (D-198): only with downloads, which may find one.
    let wait = |bytes: &[u8]| steam_shape && download && !steam_shaped(bytes);
    let sgdb_key = steamgriddb_key(app);
    let launchbox = art_cache(app).map(|c| artsources::launchbox_db_path(&c)).filter(|db| db.is_file());
    type Row = (i64, Option<String>, String, String, String, Option<String>, Option<String>, Option<String>);
    let games: Vec<Row> = library.db.with(|conn| {
        let mut stmt = conn.prepare("SELECT id, game_id, platform, path, title, store, store_key, system FROM arcade_games WHERE id = ?1")?;
        let mut out = Vec::new();
        for id in ids {
            if let Some(row) = stmt.query_row([id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?))).optional()? {
                out.push(row);
            }
        }
        Ok(out)
    })?;
    let mut queue = Vec::new();
    let mut store_art = store_art;
    for (id, game_id, platform, path, title, store, store_key, system) in games {
        // PC games (D-037, D-039): their launcher's art on this computer (Steam's cache, the Xbox app's
        // logos); else, with downloads, the art their launcher shows (Epic's and Heroic's records name
        // it; Steam's by app id).
        if platform == "pc" {
            let art = store_art.get_or_insert_with(store_art_now).get(&path).cloned().unwrap_or_default();
            // Minecraft (D-153): its box art by the edition's name (an instance is Java Edition); its
            // package's square logo only when none is found.
            let minecraft = store.as_deref() == Some("minecraft");
            let title = if minecraft { minecraft::cover_title(store_key.as_deref().unwrap_or_default()).to_string() } else { title };
            let (local, logo) = if minecraft { (None, art.0) } else { (art.0, None) };
            let mut waiting = None;
            if let Some(path) = local {
                if let Ok(bytes) = std::fs::read(&path) {
                    if wait(&bytes) {
                        waiting = Some(format!("file:store|{}", path.display()));
                    } else if set_cover(library, id, &bytes, "store").is_ok() {
                        continue;
                    }
                }
            }
            if download {
                let mut urls: Vec<String> = waiting.into_iter().chain(art.1).collect();
                match (store.as_deref(), store_key.as_deref()) {
                    (Some("steam"), Some(app)) => urls.extend(stores::steam_cover_urls(app)),
                    // GOG's catalogue names its box art by the game's ID (D-101).
                    (Some("gog"), Some(game)) => urls.push(format!("gog:{game}")),
                    _ => {}
                }
                // Not from Steam: Steam's store may know the game by its name (D-108).
                if store.as_deref() != Some("steam") && !minecraft {
                    urls.push(format!("steam-search:{title}"));
                }
                // LaunchBox, when its database is here, and the Microsoft Store (D-131).
                if launchbox.is_some() {
                    urls.push(format!("lb:pc|{title}"));
                }
                if store.as_deref() != Some("steam") {
                    urls.push(format!("ms:{title}"));
                }
                // Then SteamGridDB, by name, with the user's key (D-128).
                if sgdb_key.is_some() {
                    urls.push(format!("sgdb:{title}"));
                }
                urls.extend(logo.as_ref().map(|p| format!("file:store|{}", p.display())));
                if !urls.is_empty() {
                    queue.push((id, urls));
                }
            } else if let Some(bytes) = logo.and_then(|p| std::fs::read(p).ok()) {
                let _ = set_cover(library, id, &bytes, "store");
            }
            continue;
        }
        let mut waiting: Vec<String> = Vec::new();
        let cached = game_id.as_ref().and_then(|g| local.dolphin.as_ref().map(|dir| dir.join(format!("{g}.png")))).filter(|p| p.is_file());
        if let Some(path) = cached {
            if let Ok(bytes) = std::fs::read(&path) {
                if wait(&bytes) {
                    waiting.push(format!("file:dolphin|{}", path.display()));
                } else if set_cover(library, id, &bytes, "dolphin").is_ok() {
                    continue;
                }
            }
        }
        let stem = games::title_from_name(Path::new(path.rsplit('#').next().unwrap_or(&path)));
        let names = games::libretro_names(&stem, &title);
        // RetroArch's own box art for the games in its playlists (D-101).
        if let (Some(system), Some(thumbnails)) = (system.as_deref(), local.retroarch.as_deref()) {
            let mut wanted = vec![title.clone()];
            wanted.extend(names.iter().cloned());
            if let Some(path) = retroarch::thumbnail(thumbnails, system, &wanted) {
                if let Ok(bytes) = std::fs::read(&path) {
                    if wait(&bytes) {
                        waiting.push(format!("file:retroarch|{}", path.display()));
                    } else if set_cover(library, id, &bytes, "retroarch").is_ok() {
                        continue;
                    }
                }
            }
        }
        // A PlayStation 3 game's own picture: wide, so a downloaded box comes first when allowed.
        let icon = (platform == Platform::Ps3.key()).then(|| games::ps3_icon(Path::new(&path))).flatten();
        if !download {
            if let Some(bytes) = icon.and_then(|p| std::fs::read(p).ok()) {
                let _ = set_cover(library, id, &bytes, "rpcs3");
            }
            continue;
        }
        let mut urls = waiting;
        urls.extend(gametdb_urls(&platform, game_id.as_deref()));
        // LaunchBox by name, on this console (D-131).
        if launchbox.is_some() && !artsources::launchbox_platforms(&platform).is_empty() {
            urls.push(format!("lb:{platform}|{title}"));
        }
        let libretro = system.as_deref().map(retroarch::libretro_system).or_else(|| games::libretro_system(&platform).map(str::to_string));
        if let Some(collection) = libretro {
            urls.extend(names.iter().map(|name| games::libretro_url(&collection, name)));
        }
        // The Microsoft Store for Xbox games (D-131).
        if platform == "ogxbox" || platform == "x360" {
            urls.push(format!("ms:{title}"));
        }
        // SteamGridDB by the game's name (D-128): not only the IDs GameTDB knows.
        if sgdb_key.is_some() {
            urls.push(format!("sgdb:{title}"));
        }
        urls.extend(icon.map(|p| format!("file:rpcs3|{}", p.display())));
        if !urls.is_empty() {
            queue.push((id, urls));
        }
    }
    let queued = queue.len();
    if !queue.is_empty() {
        let app = app.clone();
        let library = library.clone();
        std::thread::spawn(move || {
            for (id, urls) in queue {
                // In Steam's shape (D-198): the first cover of that shape, else the first found.
                let mut fallback: Option<(Vec<u8>, &'static str)> = None;
                let mut take = |bytes: Vec<u8>, source: &'static str| -> bool {
                    if steam_shape && !steam_shaped(&bytes) {
                        if fallback.is_none() && imagesize::blob_size(&bytes).is_ok() {
                            fallback = Some((bytes, source));
                        }
                        return false;
                    }
                    set_cover(&library, id, &bytes, source).is_ok()
                };
                let mut done = false;
                for url in urls {
                    // A picture on this computer, tried in its place among the downloads: a PlayStation 3
                    // game's ICON0.PNG, a package's logo (Minecraft, D-153), or one of another shape
                    // than Steam's waiting for one of its shape (D-198).
                    if let Some(rest) = url.strip_prefix("file:") {
                        let (source, file) = rest.split_once('|').unwrap_or(("store", rest));
                        let source = match source {
                            "rpcs3" => "rpcs3",
                            "dolphin" => "dolphin",
                            "retroarch" => "retroarch",
                            _ => "store",
                        };
                        if std::fs::read(file).ok().is_some_and(|bytes| take(bytes, source)) {
                            done = true;
                            break;
                        }
                        continue;
                    }
                    // GOG's catalogue says where the box art is; Steam's store finds a game by its name.
                    let url = if let Some(game) = url.strip_prefix("gog:") {
                        match stores::gog_cover_url(game) {
                            Some(found) => found,
                            None => continue,
                        }
                    } else if let Some(rest) = url.strip_prefix("lb:") {
                        let (platform, title) = rest.split_once('|').unwrap_or(("", rest));
                        match launchbox.as_deref().and_then(|db| artsources::launchbox_covers(db, title, artsources::launchbox_platforms(platform), 1).into_iter().next()) {
                            Some((_, found)) => found,
                            None => continue,
                        }
                    } else if let Some(title) = url.strip_prefix("ms:") {
                        match artsources::msstore_covers(title, 1, false).into_iter().next() {
                            Some((_, found)) => found,
                            None => continue,
                        }
                    } else if let Some(title) = url.strip_prefix("sgdb:") {
                        match sgdb_key.as_deref().and_then(|key| sgdb::first_for(key, title, steam_shape)) {
                            Some(found) => found,
                            None => continue,
                        }
                    } else if let Some(title) = url.strip_prefix("steam-search:") {
                        let urls = stores::steam_search(title).map(|game| stores::steam_cover_urls(&game)).unwrap_or_default();
                        if urls.iter().any(|u| crate::online::http::image(u).is_some_and(|bytes| take(bytes, "steam"))) {
                            done = true;
                            break;
                        }
                        continue;
                    } else {
                        url
                    };
                    let source = if url.contains("steamgriddb") {
                        "steamgriddb"
                    } else if url.contains("launchbox") {
                        "launchbox"
                    } else if url.contains("store-images.s-microsoft") {
                        "msstore"
                    } else if url.contains("gametdb") {
                        "gametdb"
                    } else if url.contains("libretro") {
                        "libretro"
                    } else if url.contains("steamstatic") {
                        "steam"
                    } else if url.contains("gog") {
                        "gog"
                    } else {
                        "store"
                    };
                    if crate::online::http::image(&url).is_some_and(|bytes| take(bytes, source)) {
                        done = true;
                        break;
                    }
                }
                if !done {
                    done = fallback.is_some_and(|(bytes, source)| set_cover(&library, id, &bytes, source).is_ok());
                }
                if done {
                    let _ = app.emit("arcade-changed", ());
                }
            }
        });
    }
    Ok(queued)
}

/// Where Arcade keeps what it downloads to search (LaunchBox's index, D-131).
pub(super) fn art_cache(app: &AppHandle) -> Option<PathBuf> {
    crate::config::config_dir(app).ok().map(|d| d.join("cache"))
}

/// LaunchBox's index: when it was downloaded and how many games it knows, if it's here (D-131).
#[tauri::command]
pub fn arcade_launchbox_status(app: AppHandle) -> Option<artsources::LaunchBoxStatus> {
    art_cache(&app).and_then(|c| artsources::status(&c))
}

/// Downloads LaunchBox's database (about 110 MB) and indexes it, replacing the one here (D-131).
#[tauri::command]
pub async fn arcade_launchbox_download(app: AppHandle) -> AppResult<artsources::LaunchBoxStatus> {
    let cache = art_cache(&app).ok_or_else(|| AppError::msg("Digitify's settings folder isn't available."))?;
    // Shown in Downloads & imports while it comes in (D-272).
    const TASK: &str = "launchbox";
    const TITLE: &str = "LaunchBox Games Database";
    crate::transfers::task(&app, TASK, TITLE, "Starting", None);
    let shown = app.clone();
    let result = crate::library::blocking(move || {
        let mut last = std::time::Instant::now() - std::time::Duration::from_secs(1);
        artsources::download(&cache, |progress| match progress {
            artsources::Progress::Downloading(read, total) => {
                if last.elapsed() >= std::time::Duration::from_millis(250) {
                    last = std::time::Instant::now();
                    let detail = match total {
                        Some(total) => format!("Downloading · {} of {} MB", read / 1_000_000, total / 1_000_000),
                        None => format!("Downloading · {} MB", read / 1_000_000),
                    };
                    crate::transfers::task(&shown, TASK, TITLE, &detail, total.map(|t| read as f64 / t.max(1) as f64));
                }
            }
            artsources::Progress::Indexing => crate::transfers::task(&shown, TASK, TITLE, "Indexing its games", None),
        })
    })
    .await;
    crate::transfers::task_done(&app, TASK);
    // In History too (D-277).
    match &result {
        Ok(status) => crate::history::record_tool(&app, "arcade", TITLE, Some(&format!("{} games indexed", status.games)), None),
        Err(error) => crate::history::record_tool(&app, "arcade", TITLE, None, Some(&error.to_string())),
    }
    result
}

/// Removes LaunchBox's index from this computer (D-131).
#[tauri::command]
pub fn arcade_launchbox_remove(app: AppHandle) -> AppResult<()> {
    if let Some(cache) = art_cache(&app) {
        let db = artsources::launchbox_db_path(&cache);
        if db.is_file() {
            std::fs::remove_file(db)?;
        }
    }
    Ok(())
}

/// The user's SteamGridDB key, if they gave one (D-128).
pub(super) fn steamgriddb_key(app: &AppHandle) -> Option<String> {
    app.try_state::<AppState>().and_then(|state| state.config.get().steamgriddb_key).filter(|k| !k.trim().is_empty())
}

/// Whether a SteamGridDB key is set (D-128).
#[tauri::command]
pub fn arcade_steamgriddb_status(app: AppHandle) -> bool {
    steamgriddb_key(&app).is_some()
}

/// Opens SteamGridDB's page where an account's API key is made (D-128), in the browser.
#[tauri::command]
pub fn arcade_steamgriddb_open() -> AppResult<()> {
    crate::tools::open_link("https://www.steamgriddb.com/profile/preferences/api").map_err(|e| AppError::msg(format!("Couldn't open the browser: {e}")))
}

/// Sets the user's SteamGridDB key after checking that SteamGridDB answers with it; `None` removes it.
#[tauri::command]
pub async fn arcade_steamgriddb_set(state: State<'_, AppState>, key: Option<String>) -> AppResult<()> {
    let key = key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty());
    if let Some(key) = key.clone() {
        let works = crate::library::blocking(move || Ok(sgdb::key_works(&key))).await?;
        if !works {
            return Err(AppError::msg("SteamGridDB didn't accept that key. Check it in your SteamGridDB preferences (API)."));
        }
    }
    state.config.update(|config| config.steamgriddb_key = key)?;
    Ok(())
}

/// GameTDB's box art for a game by its ID: GameCube and Wii, 3DS and Wii U (D-116).
fn gametdb_urls(platform: &str, game_id: Option<&str>) -> Vec<String> {
    let Some(id) = game_id else { return Vec::new() };
    let (folder, kinds): (&str, &[&str]) = match platform {
        "gamecube" | "wii" => ("wii", &["png"]),
        "3ds" => ("3ds", &["jpg", "png"]),
        "wiiu" => ("wiiu", &["jpg", "png"]),
        _ => return Vec::new(),
    };
    games::cover_regions(id).into_iter().flat_map(|region| kinds.iter().map(move |kind| format!("https://art.gametdb.com/{folder}/cover/{region}/{id}.{kind}"))).collect()
}

/// Where a cover to choose from comes from.
enum CoverSource {
    File(PathBuf),
    Url(String),
}

/// Every cover Arcade can find for a game (D-118), for the user to choose among: what's on this
/// computer (the launcher's, Dolphin's, RetroArch's, a PlayStation 3 game's icon), then online
/// (GameTDB, libretro-thumbnails, the stores; Steam's store by name, a few close matches).
/// `search` (D-146), when given, is the name looked up instead of the game's title.
/// A search also finds the names that only have some of its words (D-148), each labelled with its name.
fn cover_sources(library: &Library, id: i64, search: Option<&str>, sgdb_key: Option<&str>, launchbox: Option<&Path>, cache: Option<&Path>) -> AppResult<Vec<(String, CoverSource)>> {
    type Row = (Option<String>, String, String, String, Option<String>, Option<String>, Option<String>);
    let (game_id, platform, path, title, store, store_key, system): Row = library
        .db
        .with(|conn| {
            Ok(conn.query_row("SELECT game_id, platform, path, title, store, store_key, system FROM arcade_games WHERE id = ?1", [id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?))
            })?)
        })?;
    let title = search.map(str::trim).filter(|s| !s.is_empty()).map(str::to_string).unwrap_or(title);
    let fuzzy = search.is_some();
    let mut out: Vec<(String, CoverSource)> = Vec::new();
    if platform == "pc" {
        let art = store_art_now().get(&path).cloned().unwrap_or_default();
        out.extend(art.0.map(|p| ("Its launcher".to_string(), CoverSource::File(p))));
        out.extend(art.1.map(|u| ("Its launcher".to_string(), CoverSource::Url(u))));
        match (store.as_deref(), store_key.as_deref()) {
            (Some("steam"), Some(app)) => out.extend(stores::steam_cover_urls(app).into_iter().map(|u| ("Steam".to_string(), CoverSource::Url(u)))),
            (Some("gog"), Some(game)) => out.extend(stores::gog_cover_url(game).map(|u| ("GOG".to_string(), CoverSource::Url(u)))),
            _ => {}
        }
        if store.as_deref() != Some("steam") {
            for (name, app) in stores::steam_search_all(&title).into_iter().take(if fuzzy { 6 } else { 3 }) {
                out.extend(stores::steam_cover_urls(&app).into_iter().take(2).map(|u| (format!("Steam · {name}"), CoverSource::Url(u))));
            }
        }
        // LaunchBox and the Microsoft Store, by name (D-131).
        if let Some(db) = launchbox {
            let found = if fuzzy { artsources::launchbox_by_words(db, &title, artsources::launchbox_platforms("pc"), 6, 2) } else { artsources::launchbox_covers(db, &title, artsources::launchbox_platforms("pc"), 4) };
            out.extend(found.into_iter().map(|(label, u)| (label, CoverSource::Url(u))));
        }
        out.extend(artsources::msstore_covers(&title, 3, fuzzy).into_iter().map(|(label, u)| (label, CoverSource::Url(u))));
        if let Some(key) = sgdb_key {
            match (store.as_deref(), store_key.as_deref()) {
                (Some("steam"), Some(app)) => out.extend(sgdb::steam_grids(key, app, 6).into_iter().map(|u| ("SteamGridDB".to_string(), CoverSource::Url(u)))),
                _ => out.extend(sgdb_by_name(key, &title)),
            }
        }
        return Ok(out);
    }
    let emulators = found_emulators(library)?;
    let local = local_art(&emulators);
    if let (Some(game), Some(dir)) = (game_id.as_deref(), local.dolphin.as_ref()) {
        out.push(("Dolphin".to_string(), CoverSource::File(dir.join(format!("{game}.png")))));
    }
    let stem = games::title_from_name(Path::new(path.rsplit('#').next().unwrap_or(&path)));
    let mut names = games::libretro_names(&stem, &title);
    // The names LaunchBox knows the game by (D-147): "Animal Forest" is libretro's "Doubutsu no Mori
    // (Japan)". LaunchBox writes "A: B" where libretro writes "A - B".
    if let Some(db) = launchbox {
        for other in artsources::launchbox_names(db, &title, artsources::launchbox_platforms(&platform)).into_iter().take(3) {
            let other = other.replace(": ", " - ");
            for name in games::libretro_names(&other, &other) {
                if !names.iter().any(|n| n.eq_ignore_ascii_case(&name)) {
                    names.push(name);
                }
            }
        }
    }
    let collection = system.clone().map(|s| retroarch::libretro_system(&s)).or_else(|| games::libretro_system(&platform).map(str::to_string));
    if let Some(thumbnails) = local.retroarch.as_deref() {
        let folder = system.clone().or_else(|| collection.as_ref().map(|c| c.replace('_', " ")));
        if let Some(folder) = folder {
            let mut wanted = vec![title.clone()];
            wanted.extend(names.iter().cloned());
            out.extend(retroarch::thumbnail(thumbnails, &folder, &wanted).map(|p| ("RetroArch".to_string(), CoverSource::File(p))));
        }
    }
    if platform == Platform::Ps3.key() {
        out.extend(games::ps3_icon(Path::new(&path)).map(|p| ("The game's icon".to_string(), CoverSource::File(p))));
    }
    out.extend(gametdb_urls(&platform, game_id.as_deref()).into_iter().map(|u| ("GameTDB".to_string(), CoverSource::Url(u))));
    if let Some(collection) = collection {
        out.extend(names.iter().map(|name| ("libretro".to_string(), CoverSource::Url(games::libretro_url(&collection, name)))));
        // By its words, among every box libretro has for the console (D-148).
        if let (true, Some(cache)) = (fuzzy, cache) {
            let index = artsources::libretro_index(cache, &collection);
            for name in artsources::best_by_words(index.iter().map(String::as_str), &title, 8) {
                if !names.iter().any(|n| n.eq_ignore_ascii_case(&name)) {
                    out.push((format!("libretro · {name}"), CoverSource::Url(games::libretro_url(&collection, &name))));
                }
            }
        }
    }
    // By the game's name too, not only its ID (D-128, D-131): LaunchBox, Nintendo's store, the
    // Microsoft Store, SteamGridDB.
    if let Some(db) = launchbox {
        let found = if fuzzy { artsources::launchbox_by_words(db, &title, artsources::launchbox_platforms(&platform), 6, 2) } else { artsources::launchbox_covers(db, &title, artsources::launchbox_platforms(&platform), 6) };
        out.extend(found.into_iter().map(|(label, u)| (label, CoverSource::Url(u))));
    }
    out.extend(artsources::eshop_covers(&platform, &title, 3, fuzzy).into_iter().map(|(label, u)| (label, CoverSource::Url(u))));
    if platform == "ogxbox" || platform == "x360" {
        out.extend(artsources::msstore_covers(&title, 3, fuzzy).into_iter().map(|(label, u)| (label, CoverSource::Url(u))));
    }
    if let Some(key) = sgdb_key {
        out.extend(sgdb_by_name(key, &title));
    }
    Ok(out)
}

/// SteamGridDB's box art for the games it finds by a name: the two closest, a few each.
fn sgdb_by_name(key: &str, title: &str) -> Vec<(String, CoverSource)> {
    sgdb::search(key, title)
        .into_iter()
        .take(2)
        .flat_map(|(game, name)| sgdb::game_grids(key, game, 4).into_iter().map(move |u| (format!("SteamGridDB · {name}"), CoverSource::Url(u))))
        .collect()
}

/// A cover to choose from, as the panel shows it: a small picture and where it's from.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverChoice {
    pub index: usize,
    pub source: String,
    /// A small JPEG of it, as a data URL.
    pub preview: String,
    pub width: u32,
    pub height: u32,
    /// It moves (D-214): kept moving if chosen.
    pub animated: bool,
}

/// Looks for every cover of a game (D-118) and keeps them to choose from: each found once (the
/// same picture from two places counts once), at most a dozen. Online, as asked for by the click.
/// `search` looks them up by another name than the game's (D-146).
#[tauri::command]
/// `steam_covers` (D-198): those in Steam's shape first.
pub async fn arcade_cover_choices(app: AppHandle, state: State<'_, AppState>, arcade: State<'_, ArcadeState>, id: i64, search: Option<String>, steam_covers: Option<bool>) -> AppResult<Vec<CoverChoice>> {
    let library = state.library()?;
    let key = state.config.get().steamgriddb_key.filter(|k| !k.trim().is_empty());
    let cache = art_cache(&app);
    let launchbox = cache.as_ref().map(|c| artsources::launchbox_db_path(c)).filter(|db| db.is_file());
    let (most_sources, most_kept) = if search.is_some() { (80, 30) } else { (40, 12) };
    let found: Vec<(String, Vec<u8>)> = crate::library::blocking(move || {
        let sources = cover_sources(&library, id, search.as_deref(), key.as_deref(), launchbox.as_deref(), cache.as_deref())?;
        let fetched: Vec<Option<(String, Vec<u8>)>> = std::thread::scope(|scope| {
            let handles: Vec<_> = sources
                .into_iter()
                .take(most_sources)
                .map(|(source, from)| {
                    scope.spawn(move || {
                        let bytes = match from {
                            CoverSource::File(path) => std::fs::read(path).ok(),
                            CoverSource::Url(url) => crate::online::http::image(&url),
                        }?;
                        Some((source, bytes))
                    })
                })
                .collect();
            handles.into_iter().map(|h| h.join().ok().flatten()).collect()
        });
        let mut seen = HashSet::new();
        let mut found: Vec<(String, Vec<u8>)> = fetched.into_iter().flatten().filter(|(_, bytes)| seen.insert(blake3::hash(bytes))).collect();
        if steam_covers == Some(true) {
            found.sort_by_key(|(_, bytes)| !steam_shaped(bytes));
        }
        // The animated ones (D-214) after the still ones, a few of them kept besides those.
        let (moving, mut found): (Vec<_>, Vec<_>) = found.into_iter().partition(|(_, bytes)| crate::artwork::moves(bytes));
        found.truncate(most_kept);
        found.extend(moving.into_iter().take(4));
        Ok(found)
    })
    .await?;
    let mut choices = Vec::new();
    let mut kept = Vec::new();
    for (source, bytes) in found {
        let Ok(picture) = image::load_from_memory(&bytes) else { continue };
        let (width, height) = (picture.width(), picture.height());
        let small = picture.thumbnail(320, 320).to_rgb8();
        let mut jpeg = Vec::new();
        if image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 82).encode_image(&small).is_err() {
            continue;
        }
        let animated = crate::artwork::moves(&bytes);
        choices.push(CoverChoice { index: kept.len(), source: source.clone(), preview: format!("data:image/jpeg;base64,{}", crate::tools::base64(&jpeg)), width, height, animated });
        kept.push((source, bytes));
    }
    if let Ok(mut all) = arcade.choices.lock() {
        all.insert(id, kept);
    }
    Ok(choices)
}

/// Uses one of the covers found for a game (D-118) as its cover.
#[tauri::command]
pub async fn arcade_choose_cover(app: AppHandle, state: State<'_, AppState>, arcade: State<'_, ArcadeState>, id: i64, index: usize) -> AppResult<()> {
    let chosen = arcade.choices.lock().ok().and_then(|mut all| all.remove(&id)).and_then(|mut list| (index < list.len()).then(|| list.swap_remove(index)));
    let (source, bytes) = chosen.ok_or_else(|| AppError::msg("Those covers aren't there anymore; look for them again."))?;
    let source = match source.as_str() {
        "GameTDB" => "gametdb",
        s if s.starts_with("libretro") => "libretro",
        "RetroArch" => "retroarch",
        "Dolphin" => "dolphin",
        "GOG" => "gog",
        s if s.starts_with("SteamGridDB") => "steamgriddb",
        s if s.starts_with("LaunchBox") => "launchbox",
        s if s.starts_with("Nintendo eShop") => "eshop",
        s if s.starts_with("Microsoft Store") => "msstore",
        s if s.starts_with("Steam") => "steam",
        _ => "store",
    };
    with_library(&state, move |library| set_cover(library, id, &bytes, source)).await?;
    let _ = app.emit("arcade-changed", ());
    Ok(())
}

/// Where the launchers' covers were last read online (Epic Games' are named by their address), by
/// game, so one is downloaded again only when its launcher names another (D-198).
const LAUNCHER_COVERS_SEEN: &str = "arcadeLauncherCoversSeen";

/// Steam's and Epic Games' games showing their launcher's cover take the one it shows now (D-198):
/// Steam's from its own library cache on this computer, Epic's from the address its launcher names
/// (with downloads, and only when that address changed). Covers of the user's, or found elsewhere
/// (SteamGridDB, another store), are left alone. Returns how many changed.
pub(super) fn follow_launcher_covers(library: &Library, download: bool) -> AppResult<usize> {
    type Row = (i64, String, String, Option<String>);
    let games: Vec<Row> = library.db.with(|conn| {
        let rows = conn
            .prepare(
                "SELECT id, path, store, cover_key FROM arcade_games WHERE missing = 0 AND platform = 'pc' AND store IN ('steam', 'epic')                  AND (cover_source = 'store' OR (store = 'steam' AND cover_source = 'steam'))",
            )?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    })?;
    if games.is_empty() {
        return Ok(0);
    }
    let mut seen: HashMap<String, String> = library
        .db
        .with(|conn| Ok(conn.query_row("SELECT value FROM settings WHERE key = ?1", [LAUNCHER_COVERS_SEEN], |row| row.get::<_, String>(0)).optional()?))?
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default();
    let art = store_art_now();
    let mut changed = 0;
    for (id, path, store, key) in games {
        let Some((local, url)) = art.get(&path).cloned() else { continue };
        let bytes = match local.and_then(|p| std::fs::read(p).ok()) {
            Some(bytes) => Some(bytes),
            None => match url {
                Some(url) if download && store == "epic" && seen.get(&id.to_string()) != Some(&url) => {
                    let bytes = crate::online::http::image(&url);
                    if bytes.is_some() {
                        seen.insert(id.to_string(), url);
                    }
                    bytes
                }
                _ => None,
            },
        };
        let Some(bytes) = bytes else { continue };
        if key.as_deref() == Some(crate::artwork::key_of(&bytes).as_str()) {
            continue;
        }
        if set_cover(library, id, &bytes, "store").is_ok() {
            changed += 1;
        }
    }
    let json = serde_json::to_string(&seen).unwrap_or_default();
    library.db.with(|conn| {
        conn.execute("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value", params![LAUNCHER_COVERS_SEEN, json])?;
        Ok(())
    })?;
    Ok(changed)
}

/// Keeps Steam's and Epic Games' covers as their launchers show them, when the user asked (D-198).
#[tauri::command]
pub async fn arcade_follow_launcher_covers(app: AppHandle, state: State<'_, AppState>, download: bool) -> AppResult<usize> {
    let library = state.library()?;
    let changed = crate::library::blocking(move || follow_launcher_covers(&library, download)).await?;
    if changed > 0 {
        let _ = app.emit("arcade-changed", ());
    }
    Ok(changed)
}

pub(super) fn set_cover(library: &Library, id: i64, bytes: &[u8], source: &str) -> AppResult<()> {
    let art = artwork::store(&library.folder, bytes)?;
    library.db.with(|conn| {
        conn.execute(
            "UPDATE arcade_games SET cover_key = ?2, cover_color = ?3, cover_source = ?4 WHERE id = ?1",
            params![id, art.key, art.color, source],
        )?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut out = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(width, height)).write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).unwrap();
        out
    }

    #[test]
    fn steam_shape_is_two_by_three() {
        assert!(super::steam_shaped(&png(600, 900)));
        assert!(super::steam_shaped(&png(342, 500))); // 2.6 % off
        assert!(!super::steam_shaped(&png(460, 215))); // Steam's header
        assert!(!super::steam_shaped(&png(600, 800))); // Epic's 3 : 4
        assert!(!super::steam_shaped(&png(500, 700))); // a disc case
        assert!(!super::steam_shaped(b"not a picture"));
    }
}
