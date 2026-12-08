//! Movies & Series from a link (D-241): a streaming service's page (Netflix, Disney+…), kept as a
//! card that opens in the browser; or a server on the local network (a NAS, a home media server
//! such as dxFlix), whose films and series play in Digitify's own player as network copies.
//!
//! - Streaming: nothing of the service is played or touched here. Its page's public title and
//!   picture are read once, when the link is pasted; Play opens the link in the default browser,
//!   where the person is signed in. No cookies, no DRM.
//! - Network copies: only links to hosts on the local network (private addresses, names without a
//!   domain, `.local`, Tailscale's). A page is read for its `<video>` (a film), or for its list of
//!   episodes by season (a series page, as dxFlix shows them); a direct link to a video file is
//!   taken as it is. Digitify keeps the page's link and asks the page for the video each time it
//!   plays, so a server that renames its files still works. Nothing is ever written to the server.

use std::io::Read;
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::State;
use url::Url;

use crate::error::{AppError, AppResult};
use crate::library::{blocking, category_id, reindex, sort_key};
use crate::db::now;
use crate::tools::percent_decode;
use crate::{artwork, AppState, Library};

/// The most a page is read (a series page with hundreds of episodes stays well under it).
const PAGE_LIMIT: u64 = 8 * 1024 * 1024;
/// The most episodes one series page brings in.
const MAX_EPISODES: usize = 1000;

// ---------------------------------------------------------------------------------------------
// Recognizing the link

/// The streaming services recognized by their address: (host or its parent, name shown).
const SERVICES: &[(&str, &str)] = &[
    ("netflix.com", "Netflix"),
    ("disneyplus.com", "Disney+"),
    ("max.com", "Max"),
    ("hbomax.com", "Max"),
    ("primevideo.com", "Prime Video"),
    ("tv.apple.com", "Apple TV+"),
    ("crunchyroll.com", "Crunchyroll"),
    ("paramountplus.com", "Paramount+"),
    ("hulu.com", "Hulu"),
    ("peacocktv.com", "Peacock"),
    ("vix.com", "ViX"),
    ("mubi.com", "MUBI"),
    ("starplus.com", "Star+"),
    ("pluto.tv", "Pluto TV"),
    ("tubitv.com", "Tubi"),
];

#[derive(Debug, Clone, PartialEq, Eq)]
enum LinkPlace {
    /// A streaming service, by name.
    Streaming(&'static str),
    /// A server on the local network, by its host name.
    Network(String),
}

fn parse(raw: &str) -> AppResult<Url> {
    let text = raw.trim();
    let with_scheme = if text.contains("://") { text.to_string() } else { format!("http://{text}") };
    let mut url = Url::parse(&with_scheme).map_err(|_| not_taken())?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err(not_taken());
    }
    url.set_fragment(None);
    Ok(url)
}

fn not_taken() -> AppError {
    AppError::msg("That isn't a link Movies & Series takes. It takes a movie's or a series' page on a streaming service (Netflix, Disney+, Max, Prime Video…), and links to a server on your own network.")
}

fn service_of(host: &str) -> Option<&'static str> {
    let host = host.trim_start_matches("www.").to_ascii_lowercase();
    if host.starts_with("amazon.") || host.contains(".amazon.") {
        return Some("Prime Video");
    }
    SERVICES.iter().find(|(domain, _)| host == *domain || host.ends_with(&format!(".{domain}"))).map(|(_, name)| *name)
}

/// Whether an address belongs to the local network: private, loopback, link-local, or Tailscale's
/// (100.64.0.0/10).
fn local_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, ..] = v4.octets();
            v4.is_private() || v4.is_loopback() || v4.is_link_local() || (a == 100 && (64..128).contains(&b))
        }
        IpAddr::V6(v6) => {
            let first = v6.segments()[0];
            v6.is_loopback() || (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80 || v6.to_ipv4_mapped().is_some_and(|v4| local_ip(IpAddr::V4(v4)))
        }
    }
}

/// Whether a host is on the local network: by its name (no domain, `.local`, `.lan`…), else by
/// where it resolves (every address local, e.g. a Tailscale name).
fn local_host(url: &Url) -> bool {
    let Some(host) = url.host_str() else { return false };
    let host = host.trim_matches(['[', ']']).to_ascii_lowercase();
    if let Ok(ip) = host.parse::<IpAddr>() {
        return local_ip(ip);
    }
    if !host.contains('.') || [".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".localhost", ".ts.net"].iter().any(|end| host.ends_with(end)) {
        return true;
    }
    let port = url.port_or_known_default().unwrap_or(80);
    match (host.as_str(), port).to_socket_addrs() {
        Ok(addresses) => {
            let addresses: Vec<SocketAddr> = addresses.collect();
            !addresses.is_empty() && addresses.iter().all(|a| local_ip(a.ip()))
        }
        Err(_) => false,
    }
}

fn place(url: &Url) -> AppResult<LinkPlace> {
    let host = url.host_str().unwrap_or_default();
    if let Some(service) = service_of(host) {
        return Ok(LinkPlace::Streaming(service));
    }
    if local_host(url) {
        return Ok(LinkPlace::Network(host.trim_matches(['[', ']']).to_string()));
    }
    Err(AppError::msg(
        "That link isn't a streaming service Digitify knows, nor a server on your own network. Internet videos go to Videos (Add › From a link); Movies & Series takes streaming services' pages (Netflix, Disney+, Max, Prime Video…) and links to a server on your network.",
    ))
}

/// What a streaming link's address says it is: a series (`Some(true)`), a movie, or unknown.
fn series_by_path(url: &Url) -> Option<bool> {
    let path = url.path().to_ascii_lowercase();
    let has = |words: &[&str]| path.split('/').any(|segment| words.contains(&segment));
    if has(&["series", "show", "shows", "tv-show", "tv-shows", "tv"]) {
        Some(true)
    } else if has(&["movie", "movies", "film", "films"]) {
        Some(false)
    } else {
        None
    }
}

// ---------------------------------------------------------------------------------------------
// Reading pages

fn agent(local: bool) -> AppResult<&'static ureq::Agent> {
    static LOCAL: OnceLock<ureq::Agent> = OnceLock::new();
    if !local {
        return super::http::agent();
    }
    if let Some(agent) = LOCAL.get() {
        return Ok(agent);
    }
    let tls = native_tls::TlsConnector::builder()
        // A home server's certificate is usually its own; the address is on the local network.
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| AppError::msg(format!("secure connections are unavailable: {e}")))?;
    let agent = ureq::AgentBuilder::new()
        .tls_connector(Arc::new(tls))
        .timeout_connect(Duration::from_secs(4))
        .timeout_read(Duration::from_secs(20))
        .redirects(5)
        .user_agent(concat!("Digitify/", env!("CARGO_PKG_VERSION")))
        .build();
    Ok(LOCAL.get_or_init(|| agent))
}

/// A fetched address: a page's text, or a video (its content type), and where it ended up.
enum Fetched {
    Page { html: String, url: Url },
    Video { url: Url },
}

fn offline(host: &str) -> AppError {
    AppError::msg(format!("{host} isn't answering. It may be off, or this computer isn't on its network."))
}

fn is_video_type(content_type: &str) -> bool {
    let t = content_type.to_ascii_lowercase();
    t.starts_with("video/") || t.contains("mpegurl") || t.contains("dash+xml") || t == "application/octet-stream" || t.starts_with("audio/")
}

fn has_video_extension(url: &Url) -> bool {
    let name = url.path_segments().and_then(|mut s| s.next_back()).unwrap_or_default();
    let extension = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    super::link::media_of_extension(&extension) == Some(false) || matches!(extension.as_str(), "m3u8" | "mpd" | "ts" | "m2ts" | "flv")
}

fn fetch(url: &Url, host: &str) -> AppResult<Fetched> {
    if has_video_extension(url) {
        return Ok(Fetched::Video { url: url.clone() });
    }
    let response = match agent(true)?.get(url.as_str()).call() {
        Ok(response) => response,
        Err(ureq::Error::Status(401 | 403, _)) => {
            return Err(AppError::msg(format!("{host} asks to sign in for this. Digitify only takes what a server shares without an account.")));
        }
        Err(ureq::Error::Status(404 | 410, _)) => return Err(AppError::msg(format!("It isn't on {host} anymore: it was removed, or the link is wrong."))),
        Err(ureq::Error::Status(code, _)) => return Err(AppError::msg(format!("{host} answered with an error ({code})."))),
        Err(ureq::Error::Transport(_)) => return Err(offline(host)),
    };
    let landed = Url::parse(response.get_url()).unwrap_or_else(|_| url.clone());
    if is_video_type(response.content_type()) {
        return Ok(Fetched::Video { url: landed });
    }
    let mut bytes = Vec::new();
    response.into_reader().take(PAGE_LIMIT).read_to_end(&mut bytes).map_err(|_| offline(host))?;
    Ok(Fetched::Page { html: String::from_utf8_lossy(&bytes).into_owned(), url: landed })
}

/// A streaming page's public details (its title and picture, as it shares them for link previews).
/// Never fails: what can't be read is filled in by hand.
fn public_details(url: &Url) -> (Option<String>, Option<String>, Option<String>) {
    let Ok(request) = super::http::get(url.as_str()) else { return (None, None, None) };
    let Ok(response) = request.set("Accept-Language", "en").call() else { return (None, None, None) };
    let mut bytes = Vec::new();
    if response.into_reader().take(PAGE_LIMIT).read_to_end(&mut bytes).is_err() {
        return (None, None, None);
    }
    let page = Page::parse(&String::from_utf8_lossy(&bytes));
    let title = page.meta("og:title").or_else(|| page.text_of("title")).map(|t| clean_service_title(&t)).filter(|t| !t.is_empty());
    let image = page.meta("og:image").and_then(|src| url.join(&src).ok()).map(|u| u.to_string());
    let description = page.meta("og:description").or_else(|| page.meta("description"));
    (title, image, description)
}

/// "Watch Stranger Things | Netflix Official Site" → "Stranger Things".
fn clean_service_title(title: &str) -> String {
    let mut text = title.trim();
    for separator in [" | ", " - ", " – ", " — "] {
        if let Some((first, _)) = text.split_once(separator) {
            text = first.trim();
        }
    }
    for lead in ["Watch ", "Ver "] {
        if let Some(rest) = text.strip_prefix(lead) {
            text = rest.trim();
        }
    }
    text.trim_end_matches(" Online").to_string()
}

// A small reader for the pages these servers send: their tags and attributes, and the text between,
// skipping scripts and styles. Enough for `<video>`, `<meta>`, headings and episode lists.

#[derive(Debug, Clone)]
struct Tag {
    name: String,
    closing: bool,
    attrs: Vec<(String, String)>,
    /// Text that follows the tag, up to the next one.
    text: String,
}

impl Tag {
    fn attr(&self, name: &str) -> Option<&str> {
        self.attrs.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }

    fn has_class(&self, class: &str) -> bool {
        self.attr("class").is_some_and(|c| c.split_whitespace().any(|c| c == class))
    }

    fn class_contains(&self, part: &str) -> bool {
        self.attr("class").is_some_and(|c| c.split_whitespace().any(|c| c.contains(part)))
    }
}

struct Page {
    tags: Vec<Tag>,
}

fn decode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let tail = &rest[at..];
        let end = tail.find(';').filter(|&e| e <= 10);
        let decoded = end.and_then(|end| {
            let name = &tail[1..end];
            let ch = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ if name.starts_with("#x") || name.starts_with("#X") => u32::from_str_radix(&name[2..], 16).ok().and_then(char::from_u32),
                _ if name.starts_with('#') => name[1..].parse().ok().and_then(char::from_u32),
                _ => None,
            };
            ch.map(|c| (c, end))
        });
        match decoded {
            Some((c, end)) => {
                out.push(c);
                rest = &tail[end + 1..];
            }
            None => {
                out.push('&');
                rest = &tail[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn squeeze(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl Page {
    fn parse(html: &str) -> Page {
        let bytes = html.as_bytes();
        let mut tags: Vec<Tag> = Vec::new();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] != b'<' {
                let next = html[i..].find('<').map_or(bytes.len(), |n| i + n);
                if let Some(last) = tags.last_mut() {
                    last.text.push_str(&html[i..next]);
                }
                i = next;
                continue;
            }
            if html[i..].starts_with("<!--") {
                i = html[i..].find("-->").map_or(bytes.len(), |n| i + n + 3);
                continue;
            }
            let mut j = i + 1;
            let closing = bytes.get(j) == Some(&b'/');
            if closing {
                j += 1;
            }
            let name_start = j;
            while j < bytes.len() && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'-') {
                j += 1;
            }
            if j == name_start {
                // A lone "<" in text, or "<!DOCTYPE".
                let next = html[i + 1..].find('>').map_or(bytes.len(), |n| i + 1 + n + 1);
                if bytes.get(i + 1) != Some(&b'!') {
                    if let Some(last) = tags.last_mut() {
                        last.text.push('<');
                    }
                    i += 1;
                } else {
                    i = next;
                }
                continue;
            }
            let name = html[name_start..j].to_ascii_lowercase();
            let mut attrs = Vec::new();
            loop {
                while j < bytes.len() && (bytes[j].is_ascii_whitespace() || bytes[j] == b'/') {
                    j += 1;
                }
                if j >= bytes.len() || bytes[j] == b'>' {
                    break;
                }
                let key_start = j;
                while j < bytes.len() && !bytes[j].is_ascii_whitespace() && !matches!(bytes[j], b'=' | b'>' | b'/') {
                    j += 1;
                }
                let key = html[key_start..j].to_ascii_lowercase();
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                let mut value = String::new();
                if bytes.get(j) == Some(&b'=') {
                    j += 1;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    match bytes.get(j) {
                        Some(&quote @ (b'"' | b'\'')) => {
                            let end = html[j + 1..].find(quote as char).map_or(bytes.len(), |n| j + 1 + n);
                            value = decode(&html[j + 1..end]);
                            j = (end + 1).min(bytes.len());
                        }
                        _ => {
                            let start = j;
                            while j < bytes.len() && !bytes[j].is_ascii_whitespace() && bytes[j] != b'>' {
                                j += 1;
                            }
                            value = decode(&html[start..j]);
                        }
                    }
                }
                if key.is_empty() {
                    j += 1;
                } else {
                    attrs.push((key, value));
                }
            }
            i = (j + 1).min(bytes.len());
            let raw = !closing && (name == "script" || name == "style");
            tags.push(Tag { name: name.clone(), closing, attrs, text: String::new() });
            if raw {
                // A script's or style's contents aren't tags: skip to its end.
                let end = html[i..].to_ascii_lowercase().find(&format!("</{name}")).map_or(bytes.len(), |n| i + n);
                i = end;
            }
        }
        for tag in &mut tags {
            tag.text = decode(&tag.text);
        }
        Page { tags }
    }

    fn meta(&self, name: &str) -> Option<String> {
        self.tags
            .iter()
            .filter(|t| t.name == "meta" && !t.closing)
            .find(|t| t.attr("property").or_else(|| t.attr("name")).is_some_and(|n| n.eq_ignore_ascii_case(name)))
            .and_then(|t| t.attr("content"))
            .map(squeeze)
            .filter(|c| !c.is_empty())
    }

    /// The text inside the first element called `name` (its own text and its children's).
    fn text_of(&self, name: &str) -> Option<String> {
        let start = self.tags.iter().position(|t| t.name == name && !t.closing)?;
        Some(self.inner_text(start)).filter(|t| !t.is_empty())
    }

    /// The end of the element opened at `start`: its closing tag's index (or the end).
    fn end_of(&self, start: usize) -> usize {
        let name = &self.tags[start].name;
        let mut depth = 0;
        for (index, tag) in self.tags.iter().enumerate().skip(start) {
            if &tag.name == name {
                if tag.closing {
                    depth -= 1;
                    if depth == 0 {
                        return index;
                    }
                } else {
                    depth += 1;
                }
            }
        }
        self.tags.len()
    }

    fn inner_text(&self, start: usize) -> String {
        let end = self.end_of(start);
        let mut text = self.tags[start].text.clone();
        for tag in &self.tags[start + 1..end.min(self.tags.len())] {
            text.push(' ');
            text.push_str(&tag.text);
        }
        squeeze(&text)
    }

    /// The video a page plays: its `<video src>`, the first `<source>` in it, or what it shares as
    /// its video (`og:video`); and the picture shown before it plays.
    fn video(&self) -> Option<(String, Option<String>)> {
        for (index, tag) in self.tags.iter().enumerate() {
            if tag.name != "video" || tag.closing {
                continue;
            }
            let poster = tag.attr("poster").filter(|p| !p.is_empty()).map(str::to_string);
            if let Some(src) = tag.attr("src").filter(|s| !s.trim().is_empty()) {
                return Some((src.trim().to_string(), poster));
            }
            let end = self.end_of(index);
            if let Some(src) = self.tags[index..end.min(self.tags.len())].iter().filter(|t| t.name == "source").find_map(|t| t.attr("src").filter(|s| !s.trim().is_empty())) {
                return Some((src.trim().to_string(), poster));
            }
        }
        let shared = self.meta("og:video:secure_url").or_else(|| self.meta("og:video:url")).or_else(|| self.meta("og:video"))?;
        Some((shared, self.meta("og:image")))
    }

    /// The page's title: what it shares as its title, its first heading, or the window's title.
    fn title(&self) -> Option<String> {
        self.meta("og:title").or_else(|| self.text_of("h1")).or_else(|| self.text_of("title"))
    }

    /// Its description, and a line of what kind it is (a genre), when shown next to the heading:
    /// the paragraphs after the first heading, up to the end of its box.
    fn about(&self) -> (Option<String>, Option<String>) {
        let shared = self.meta("og:description").or_else(|| self.meta("description"));
        let Some(h1) = self.tags.iter().position(|t| t.name == "h1" && !t.closing) else { return (shared, None) };
        let mut description = None;
        let mut genre = None;
        let mut index = self.end_of(h1) + 1;
        while index < self.tags.len() {
            let tag = &self.tags[index];
            if tag.closing && matches!(tag.name.as_str(), "div" | "section" | "main" | "article") {
                break;
            }
            if tag.name == "p" && !tag.closing {
                let text = self.inner_text(index);
                if !text.is_empty() {
                    if tag.has_class("help") || tag.class_contains("meta") || tag.class_contains("genre") {
                        // "Drama · 2 temporadas · 3 episodios": the genre is what comes first.
                        let first = text.split(" · ").next().unwrap_or_default().trim().to_string();
                        if !first.is_empty() {
                            genre.get_or_insert(first);
                        }
                    } else if description.is_none() {
                        description = Some(text);
                    }
                }
            }
            if matches!(tag.name.as_str(), "div" | "section") && !tag.closing && description.is_some() {
                break;
            }
            index += 1;
        }
        (shared.or(description), genre)
    }

    /// A series page's episodes (as dxFlix lists them): links whose class says "episode", in the
    /// season of the box around them (`data-season`), each with its number, title and picture.
    fn episodes(&self, base: &Url) -> Vec<FoundEpisode> {
        let mut found = Vec::new();
        let mut season_stack: Vec<(String, i64)> = Vec::new();
        for (index, tag) in self.tags.iter().enumerate() {
            if tag.closing {
                if season_stack.last().is_some_and(|(name, _)| name == &tag.name) {
                    // Approximate: a season's box ends with the first closing tag of its kind at its depth.
                    let depth = self.tags[..index].iter().filter(|t| t.name == tag.name).fold(0i64, |d, t| if t.closing { d - 1 } else { d + 1 });
                    if depth <= season_stack.len() as i64 {
                        season_stack.pop();
                    }
                }
                continue;
            }
            if tag.name != "a" && !tag.name.is_empty() {
                if let Some(season) = tag.attr("data-season").and_then(|s| s.trim().parse::<i64>().ok()) {
                    if tag.name != "button" {
                        season_stack.push((tag.name.clone(), season));
                    }
                }
                continue;
            }
            if !tag.class_contains("episode") {
                continue;
            }
            let Some(href) = tag.attr("href").and_then(|h| base.join(h).ok()) else { continue };
            let end = self.end_of(index).min(self.tags.len());
            let inside = &self.tags[index + 1..end];
            let video = tag.attr("data-key").or_else(|| tag.attr("data-src")).or_else(|| tag.attr("data-video")).and_then(|v| base.join(v).ok()).map(|u| u.to_string());
            let thumb = inside.iter().find(|t| t.name == "img").and_then(|t| t.attr("src").or_else(|| t.attr("data-src"))).and_then(|s| base.join(s).ok()).map(|u| u.to_string());
            let spans: Vec<(usize, &Tag)> = inside.iter().enumerate().filter(|(_, t)| t.name == "span" && !t.closing).collect();
            let span_text = |at: usize| self.inner_text(index + 1 + at);
            let number = spans
                .iter()
                .map(|(at, _)| span_text(*at))
                .find_map(|text| text.split(|c: char| !c.is_ascii_digit() && c != '.').find(|w| !w.is_empty() && w.chars().any(|c| c.is_ascii_digit())).and_then(|w| w.parse::<f64>().ok()));
            let title = spans
                .iter()
                .find(|(_, t)| t.class_contains("subtitle") || t.class_contains("name"))
                .map(|(at, _)| span_text(*at))
                .filter(|t| !t.is_empty() && !["ver episodio", "watch episode", "play", "reproducir"].contains(&t.to_lowercase().as_str()));
            let season = season_stack.last().map(|(_, s)| *s);
            found.push(FoundEpisode { season, number, title, url: href.to_string(), video, thumb });
            if found.len() >= MAX_EPISODES {
                break;
            }
        }
        found
    }

    /// A series page's own picture: a poster image near its heading, or what it shares.
    fn poster(&self, base: &Url) -> Option<String> {
        self.tags
            .iter()
            .find(|t| t.name == "img" && (t.class_contains("poster") || t.class_contains("cover")))
            .and_then(|t| t.attr("src"))
            .map(str::to_string)
            .or_else(|| self.meta("og:image"))
            .and_then(|src| base.join(&src).ok())
            .map(|u| u.to_string())
    }
}

#[derive(Debug, Clone)]
struct FoundEpisode {
    season: Option<i64>,
    number: Option<f64>,
    title: Option<String>,
    url: String,
    video: Option<String>,
    thumb: Option<String>,
}

// ---------------------------------------------------------------------------------------------
// The preview and adding

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkEpisode {
    pub season: i64,
    pub number: f64,
    pub title: Option<String>,
    /// Its page (asked for the video each time it plays), or the video itself.
    pub url: String,
    /// The video's own link as the series page gave it: used when its page can't be read.
    pub video: Option<String>,
    pub thumb: Option<String>,
    /// Already in the series in the library.
    #[serde(default)]
    pub existing: bool,
}

/// What a pasted link is, before it's added.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilmLink {
    /// "streaming" or "network".
    pub kind: String,
    /// The service ("Netflix") or the server's name ("dx-server").
    pub service: String,
    pub url: String,
    pub title: String,
    pub description: Option<String>,
    pub genre: Option<String>,
    /// The picture's address on the service or server.
    pub poster: Option<String>,
    /// The picture itself, to show before adding (a `data:` address).
    #[serde(default, skip_deserializing)]
    pub poster_data: Option<String>,
    /// A series (its episodes are listed for a network series; a streaming series has none here).
    pub series: bool,
    /// Whether the link's address said movie or series; when not, the person picks.
    pub sure: bool,
    pub episodes: Vec<LinkEpisode>,
    /// The item it already is in the library.
    pub existing: Option<i64>,
}

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8) | u32::from(*chunk.get(2).unwrap_or(&0));
        for (i, shift) in [18, 12, 6, 0].into_iter().enumerate() {
            if i <= chunk.len() {
                out.push(ALPHABET[((n >> shift) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// A picture from the server or the service, up to 10 MB.
fn picture(url: &str, local: bool) -> Option<Vec<u8>> {
    let response = agent(local).ok()?.get(url).call().ok()?;
    let mut bytes = Vec::new();
    response.into_reader().take(10 * 1024 * 1024).read_to_end(&mut bytes).ok()?;
    (!bytes.is_empty() && image::guess_format(&bytes).is_ok()).then_some(bytes)
}

fn data_url(bytes: &[u8]) -> Option<String> {
    let mime = match image::guess_format(bytes).ok()? {
        image::ImageFormat::Png => "image/png",
        image::ImageFormat::Jpeg => "image/jpeg",
        image::ImageFormat::WebP => "image/webp",
        image::ImageFormat::Gif => "image/gif",
        _ => return None,
    };
    Some(format!("data:{mime};base64,{}", base64(bytes)))
}

/// A file's name as a title: "The.Movie.2019.mkv" → "The Movie 2019".
fn title_from_file(url: &Url) -> String {
    let name = url.path_segments().and_then(|mut s| s.next_back()).unwrap_or_default();
    let name = percent_decode(name);
    let stem = name.rsplit_once('.').map_or(name.as_str(), |(stem, _)| stem);
    let text = squeeze(&stem.replace(['.', '_'], " "));
    if text.is_empty() {
        url.host_str().unwrap_or("Video").to_string()
    } else {
        text
    }
}

fn inspect(raw: &str) -> AppResult<FilmLink> {
    let url = parse(raw)?;
    match place(&url)? {
        LinkPlace::Streaming(service) => {
            let (title, poster, description) = public_details(&url);
            let poster_data = poster.as_deref().and_then(|p| picture(p, false)).and_then(|b| data_url(&b));
            let by_path = series_by_path(&url);
            Ok(FilmLink {
                kind: "streaming".into(),
                service: service.into(),
                url: url.to_string(),
                title: title.unwrap_or_default(),
                description,
                genre: None,
                poster,
                poster_data,
                series: by_path.unwrap_or(false),
                sure: by_path.is_some(),
                episodes: Vec::new(),
                existing: None,
            })
        }
        LinkPlace::Network(host) => match fetch(&url, &host)? {
            Fetched::Video { url: video } => Ok(FilmLink {
                kind: "network".into(),
                service: host,
                title: title_from_file(&video),
                url: url.to_string(),
                description: None,
                genre: None,
                poster: None,
                poster_data: None,
                series: false,
                sure: false,
                episodes: Vec::new(),
                existing: None,
            }),
            Fetched::Page { html, url: landed } => {
                let page = Page::parse(&html);
                let found = page.episodes(&landed);
                let (description, genre) = page.about();
                if !found.is_empty() {
                    let poster = page.poster(&landed);
                    let poster_data = poster.as_deref().and_then(|p| picture(p, true)).and_then(|b| data_url(&b));
                    let mut seasons_seen = std::collections::HashMap::<i64, f64>::new();
                    let episodes = found
                        .into_iter()
                        .map(|e| {
                            let season = e.season.unwrap_or(1);
                            let counter = seasons_seen.entry(season).or_insert(0.0);
                            *counter += 1.0;
                            LinkEpisode { season, number: e.number.unwrap_or(*counter), title: e.title, url: e.url, video: e.video, thumb: e.thumb, existing: false }
                        })
                        .collect();
                    return Ok(FilmLink {
                        kind: "network".into(),
                        service: host,
                        url: landed.to_string(),
                        title: page.text_of("h1").or_else(|| page.title()).unwrap_or_else(|| "Series".into()),
                        description,
                        genre,
                        poster,
                        poster_data,
                        series: true,
                        sure: true,
                        episodes,
                        existing: None,
                    });
                }
                let Some((_, poster)) = page.video() else {
                    return Err(AppError::msg(format!(
                        "Digitify couldn't find a video on that page of {host}. Open the movie's own page (the one that plays it), or a series' page with its episodes, and copy its link."
                    )));
                };
                let poster = poster.and_then(|p| landed.join(&p).ok()).map(|u| u.to_string()).or_else(|| page.poster(&landed));
                let poster_data = poster.as_deref().and_then(|p| picture(p, true)).and_then(|b| data_url(&b));
                Ok(FilmLink {
                    kind: "network".into(),
                    service: host,
                    url: landed.to_string(),
                    title: page.text_of("h1").or_else(|| page.title()).unwrap_or_else(|| title_from_file(&landed)),
                    description,
                    genre,
                    poster,
                    poster_data,
                    series: false,
                    sure: true,
                    episodes: Vec::new(),
                    existing: None,
                })
            }
        },
    }
}

fn existing(conn: &Connection, link: &mut FilmLink) -> AppResult<()> {
    let provider = provider_of(&link.kind)?;
    link.existing = conn
        .query_row("SELECT item_id FROM online_sources WHERE provider = ?1 AND external_id = ?2", params![provider, link.url], |row| row.get(0))
        .optional()?;
    if let Some(item) = link.existing {
        let have: std::collections::HashSet<String> = conn
            .prepare("SELECT json_extract(metadata, '$.url') FROM parts WHERE item_id = ?1 AND kind = 'episode'")?
            .query_map([item], |row| row.get::<_, Option<String>>(0))?
            .filter_map(|r| r.ok().flatten())
            .collect();
        for episode in &mut link.episodes {
            episode.existing = have.contains(&episode.url);
        }
    }
    Ok(())
}

fn provider_of(kind: &str) -> AppResult<&'static str> {
    match kind {
        "streaming" => Ok("streaming"),
        "network" => Ok("network"),
        _ => Err(AppError::msg("unknown kind of link")),
    }
}

/// What a link pasted in Movies & Series is: a streaming service's movie or series, or a movie or a
/// series on a server on the local network.
#[tauri::command]
pub async fn film_link_inspect(state: State<'_, AppState>, url: String) -> AppResult<FilmLink> {
    let library = state.library()?;
    blocking(move || {
        let mut link = inspect(&url)?;
        library.db.with(|conn| existing(conn, &mut link))?;
        Ok(link)
    })
    .await
}

/// Adds what `film_link_inspect` found (with the title and movie-or-series chosen) to Movies &
/// Series. A series already there gets the episodes it doesn't have yet. Returns the item.
#[tauri::command]
pub async fn film_link_add(app: tauri::AppHandle, state: State<'_, AppState>, link: FilmLink) -> AppResult<i64> {
    let library = state.library()?;
    let item = blocking(move || add(&library, link)).await?;
    let _ = tauri::Emitter::emit(&app, "import-history", ());
    Ok(item)
}

fn store_picture(library: &Library, url: Option<&str>, local: bool) -> Option<artwork::Artwork> {
    let bytes = picture(url?, local)?;
    artwork::store(&library.folder, &bytes).ok()
}

pub(crate) fn add(library: &Library, mut link: FilmLink) -> AppResult<i64> {
    let provider = provider_of(&link.kind)?;
    let url = parse(&link.url)?;
    // What it is comes from its address again, never from what was sent back.
    match (place(&url)?, provider) {
        (LinkPlace::Streaming(service), "streaming") => link.service = service.into(),
        (LinkPlace::Network(host), "network") => link.service = host,
        _ => return Err(not_taken()),
    }
    link.url = url.to_string();
    let title: String = squeeze(&link.title).chars().take(300).collect();
    if title.is_empty() {
        return Err(AppError::msg("Give it a title."));
    }
    let local = provider == "network";
    if !local {
        link.episodes.clear();
    }
    link.episodes.truncate(MAX_EPISODES);
    for episode in &link.episodes {
        let page = parse(&episode.url)?;
        if !matches!(place(&page)?, LinkPlace::Network(_)) {
            return Err(not_taken());
        }
    }
    library.db.with(|conn| existing(conn, &mut link))?;

    // Pictures are fetched before the library is written to.
    let art = if link.existing.is_none() { store_picture(library, link.poster.as_deref(), local) } else { None };
    let thumbs: Vec<Option<artwork::Artwork>> = link
        .episodes
        .iter()
        .map(|e| if e.existing { None } else { store_picture(library, e.thumb.as_deref(), true) })
        .collect();

    library.db.with(|conn| {
        let tx = conn.transaction()?;
        let item = match link.existing {
            Some(item) => item,
            None => {
                let films = category_id(&tx, "video")?;
                let mut metadata = serde_json::Map::new();
                if link.series {
                    metadata.insert("kind".into(), json!("series"));
                    let seasons = link.episodes.iter().map(|e| e.season).collect::<std::collections::HashSet<_>>().len().max(1);
                    metadata.insert("seasons".into(), json!(seasons));
                }
                if let Some(genre) = link.genre.as_deref().map(squeeze).filter(|g| !g.is_empty()) {
                    metadata.insert("genre".into(), json!(genre));
                }
                let description = link.description.as_deref().map(str::trim).filter(|d| !d.is_empty());
                tx.execute(
                    "INSERT INTO items (category_id, title, sort_title, description, cover_key, cover_color, metadata) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![films, title, sort_key(&title), description, art.as_ref().map(|a| &a.key), art.as_ref().map(|a| &a.color), serde_json::Value::Object(metadata).to_string()],
                )?;
                let item = tx.last_insert_rowid();
                let kind = if link.series { "series" } else { "film" };
                tx.execute(
                    "INSERT INTO online_sources (item_id, provider, service, kind, external_id, url, downloaded) VALUES (?1, ?2, ?3, ?4, ?5, ?5, 0)",
                    params![item, provider, link.service, kind, link.url],
                )?;
                item
            }
        };
        let mut position: i64 = tx.query_row("SELECT coalesce(max(position), -1) + 1 FROM parts WHERE item_id = ?1", [item], |row| row.get(0))?;
        for (episode, thumb) in link.episodes.iter().zip(&thumbs) {
            if episode.existing {
                continue;
            }
            let mut metadata = json!({ "season": episode.season.clamp(0, 999), "url": episode.url });
            if let Some(video) = &episode.video {
                metadata["video"] = json!(video);
            }
            if let Some(thumb) = thumb {
                metadata["thumb"] = json!(thumb.key);
            }
            tx.execute(
                "INSERT INTO parts (item_id, kind, number, title, position, metadata) VALUES (?1, 'episode', ?2, ?3, ?4, ?5)",
                params![item, episode.number, episode.title, position, metadata.to_string()],
            )?;
            position += 1;
        }
        if link.series {
            tx.execute(
                concat!("UPDATE items SET metadata = json_set(metadata, '$.seasons', \
                   (SELECT max(1, count(DISTINCT coalesce(json_extract(p.metadata, '$.season'), 1))) FROM parts p WHERE p.item_id = items.id AND p.kind = 'episode')), \
                   updated_at = ", now!(), " WHERE id = ?1"),
                [item],
            )?;
        }
        reindex(&tx, item)?;
        // In History (D-246): a new card or copy, or a series' new episodes.
        let new_episodes = link.episodes.iter().filter(|e| !e.existing).count();
        if link.existing.is_none() || new_episodes > 0 {
            let entry = crate::history::Entry {
                kind: "film",
                area: "library",
                title: &title,
                detail: Some(&link.service),
                action: Some(if link.existing.is_some() { "episodes" } else { provider }),
                item: Some(item),
                game: None,
                counts: json!({ "episodes": new_episodes, "series": link.series }),
                members: &[],
                at: None,
            };
            crate::history::record(&tx, &entry)?;
        }
        tx.commit()?;
        Ok(item)
    })
}

// ---------------------------------------------------------------------------------------------
// Playing network copies

/// Where a network copy's film or episode is: the page (or video) link kept for it, and the video
/// link the series page gave, as a second try.
#[derive(Debug, Clone)]
pub(crate) struct NetworkMedia {
    pub host: String,
    pub page: String,
    pub video: Option<String>,
}

/// The network copy behind an item (and episode), if it is one.
pub(crate) fn network_media(conn: &Connection, item: i64, part: Option<i64>) -> AppResult<Option<NetworkMedia>> {
    let source: Option<(String, String, String)> = conn
        .query_row("SELECT service, url, kind FROM online_sources WHERE item_id = ?1 AND provider = 'network' AND downloaded = 0", [item], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .optional()?;
    let Some((host, url, kind)) = source else { return Ok(None) };
    match part {
        Some(part) => {
            let found: Option<(Option<String>, Option<String>)> = conn
                .query_row("SELECT json_extract(metadata, '$.url'), json_extract(metadata, '$.video') FROM parts WHERE id = ?1 AND item_id = ?2", params![part, item], |row| Ok((row.get(0)?, row.get(1)?)))
                .optional()?;
            Ok(found.and_then(|(page, video)| page.map(|page| NetworkMedia { host: host.clone(), page, video })))
        }
        None if kind == "film" => Ok(Some(NetworkMedia { host, page: url, video: None })),
        None => Ok(None),
    }
}

/// The video's link right now: asked of its page (so a renamed file is still found), else the
/// video link kept for it.
pub(crate) fn video_url(media: &NetworkMedia) -> AppResult<String> {
    let page = parse(&media.page)?;
    if !matches!(place(&page)?, LinkPlace::Network(_)) {
        return Err(not_taken());
    }
    let asked = match fetch(&page, &media.host) {
        Ok(Fetched::Video { url }) => Ok(url.to_string()),
        Ok(Fetched::Page { html, url }) => Page::parse(&html)
            .video()
            .and_then(|(src, _)| url.join(&src).ok())
            .map(|u| u.to_string())
            .ok_or_else(|| AppError::msg(format!("{} no longer shows a video on that page.", media.host))),
        Err(e) => Err(e),
    };
    match (asked, &media.video) {
        (Ok(url), _) => Ok(url),
        (Err(_), Some(video)) if parse(video).is_ok_and(|v| local_host(&v)) && reachable_url(video) => Ok(video.clone()),
        (Err(e), _) => Err(e),
    }
}

fn reachable_url(url: &str) -> bool {
    parse(url).is_ok_and(|u| reachable(&u))
}

/// Whether the server answers at all (a quick knock on its port).
fn reachable(url: &Url) -> bool {
    let Some(host) = url.host_str() else { return false };
    let port = url.port_or_known_default().unwrap_or(80);
    let Ok(addresses) = (host.trim_matches(['[', ']']), port).to_socket_addrs() else { return false };
    addresses.into_iter().any(|address| TcpStream::connect_timeout(&address, Duration::from_millis(1500)).is_ok())
}

/// Whether a network copy's server is answering right now (its page shows "Server offline" when not).
#[tauri::command]
pub async fn network_reachable(state: State<'_, AppState>, id: i64) -> AppResult<bool> {
    let library = state.library()?;
    let url: Option<String> = blocking(move || {
        library.db.with(|conn| Ok(conn.query_row("SELECT url FROM online_sources WHERE item_id = ?1 AND provider = 'network'", [id], |row| row.get(0)).optional()?))
    })
    .await?;
    let Some(url) = url else { return Ok(false) };
    blocking(move || Ok(parse(&url).is_ok_and(|u| reachable(&u)))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const DXFLIX_FILM: &str = r#"<!doctype html><html><head><title>Big Buck Bunny · dxFlix</title>
      <script>const x = '<a class="episode" href="/nope">';</script></head><body>
      <main class="container"><a class="button secondary" href="/">← Volver</a>
      <div class="player"><video controls autoplay preload="metadata" playsinline poster="/posters/bbb.jpg"
        src="/videos/Big%20Buck%20Bunny.mp4" data-key="/videos/Big%20Buck%20Bunny.mp4" data-title="Big Buck Bunny">
        Tu navegador no soporta este video.</video></div>
      <div class="panel"><h1>Big Buck Bunny</h1><p class="help">Animación</p><p>Un conejo &amp; tres roedores.</p></div>
      </main></body></html>"#;

    const DXFLIX_SERIES: &str = r#"<main class="container"><div class="detail"><img class="detail-poster" src="/posters/show.jpg" alt="">
      <div><h1>The Show</h1><p class="help">Drama · 2 temporadas · 3 episodios</p><p>About the show.</p>
      <div class="season-tabs"><button type="button" data-season="1">Temporada 1</button><button type="button" data-season="2">Temporada 2</button></div>
      <div class="season" data-season="1"><h3 class="season-title">Temporada 1</h3><div class="episodes">
        <a class="episode" data-key="/videos/s1e1.mkv" href="/series/abc/episode/e1"><img class="episode-thumb" src="/thumbnails/episodes/e1.jpg" alt="" loading="lazy">
          <div class="episode-info"><span class="episode-title">Episodio 1</span><span class="episode-subtitle">Pilot</span></div><span>Reproducir</span></a>
        <a class="episode" data-key="/videos/s1e2.mkv" href="/series/abc/episode/e2"><div class="episode-thumb placeholder"></div>
          <div class="episode-info"><span class="episode-title">Episodio 2</span><span class="episode-subtitle">Ver episodio</span></div><span>Reproducir</span></a>
      </div></div>
      <div class="season" data-season="2"><h3 class="season-title">Temporada 2</h3><div class="episodes">
        <a class="episode" data-key="/videos/s2e1.mkv" href="/series/abc/episode/e3"><div class="episode-info"><span class="episode-title">Episodio 1</span><span class="episode-subtitle">Return</span></div></a>
      </div></div></div></div></main>"#;

    #[test]
    fn a_film_page_gives_its_video_and_details() {
        let page = Page::parse(DXFLIX_FILM);
        let (src, poster) = page.video().unwrap();
        assert_eq!(src, "/videos/Big%20Buck%20Bunny.mp4");
        assert_eq!(poster.as_deref(), Some("/posters/bbb.jpg"));
        assert_eq!(page.text_of("h1").as_deref(), Some("Big Buck Bunny"));
        let (description, genre) = page.about();
        assert_eq!(description.as_deref(), Some("Un conejo & tres roedores."));
        assert_eq!(genre.as_deref(), Some("Animación"));
        assert!(page.episodes(&Url::parse("http://dx-server:8000/watch/x").unwrap()).is_empty(), "a script's text isn't a tag");
    }

    #[test]
    fn a_series_page_gives_its_episodes_by_season() {
        let base = Url::parse("http://dx-server:8000/series/abc").unwrap();
        let page = Page::parse(DXFLIX_SERIES);
        let episodes = page.episodes(&base);
        let summary: Vec<_> = episodes.iter().map(|e| (e.season, e.number, e.title.clone(), e.url.clone())).collect();
        assert_eq!(
            summary,
            vec![
                (Some(1), Some(1.0), Some("Pilot".to_string()), "http://dx-server:8000/series/abc/episode/e1".to_string()),
                (Some(1), Some(2.0), None, "http://dx-server:8000/series/abc/episode/e2".to_string()),
                (Some(2), Some(1.0), Some("Return".to_string()), "http://dx-server:8000/series/abc/episode/e3".to_string()),
            ]
        );
        assert_eq!(episodes[0].video.as_deref(), Some("http://dx-server:8000/videos/s1e1.mkv"));
        assert_eq!(episodes[0].thumb.as_deref(), Some("http://dx-server:8000/thumbnails/episodes/e1.jpg"));
        assert_eq!(episodes[1].thumb, None);
        assert_eq!(page.poster(&base).as_deref(), Some("http://dx-server:8000/posters/show.jpg"));
        assert_eq!(page.about(), (Some("About the show.".to_string()), Some("Drama".to_string())));
    }

    #[test]
    fn links_are_sorted_into_streaming_and_network() {
        let p = |s: &str| place(&parse(s).unwrap());
        assert_eq!(p("https://www.netflix.com/title/80057281").unwrap(), LinkPlace::Streaming("Netflix"));
        assert_eq!(p("https://www.disneyplus.com/series/the-mandalorian/3jLIGMDYINqD").unwrap(), LinkPlace::Streaming("Disney+"));
        assert_eq!(p("https://play.max.com/show/abc").unwrap(), LinkPlace::Streaming("Max"));
        assert_eq!(p("https://www.amazon.com/gp/video/detail/B0").unwrap(), LinkPlace::Streaming("Prime Video"));
        assert_eq!(p("http://dx-server:8000/watch/c47094934fdf4b769eddfde6a7132e1d").unwrap(), LinkPlace::Network("dx-server".into()));
        assert_eq!(p("http://192.168.1.20:8000/a.mkv").unwrap(), LinkPlace::Network("192.168.1.20".into()));
        assert_eq!(p("http://100.101.1.2/x").unwrap(), LinkPlace::Network("100.101.1.2".into()));
        assert_eq!(p("nas.local/films").unwrap(), LinkPlace::Network("nas.local".into()));
        assert!(p("http://8.8.8.8/a.mp4").is_err());
        assert!(parse("ftp://dx-server/a.mkv").is_err());
        assert_eq!(series_by_path(&parse("https://www.disneyplus.com/series/x/1").unwrap()), Some(true));
        assert_eq!(series_by_path(&parse("https://www.disneyplus.com/movies/x/1").unwrap()), Some(false));
        assert_eq!(series_by_path(&parse("https://www.netflix.com/title/1").unwrap()), None);
    }

    #[test]
    fn names_and_pictures_are_cleaned() {
        assert_eq!(clean_service_title("Watch Stranger Things | Netflix Official Site"), "Stranger Things");
        assert_eq!(title_from_file(&parse("http://nas/films/The.Movie_2019.mkv").unwrap()), "The Movie 2019");
        assert_eq!(title_from_file(&parse("http://nas/films/Big%20Buck%20Bunny.mp4").unwrap()), "Big Buck Bunny");
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"M"), "TQ==");
        assert_eq!(decode("&#39;a&#x41;&amp;&bogus;"), "'aA&&bogus;");
    }

    #[test]
    fn a_network_series_is_added_and_grows() {
        let dir = std::env::temp_dir().join(format!("digitify-filmlinks-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let folder = crate::library_folder::LibraryFolder::prepare(&dir).unwrap();
        let db = crate::db::Database::open(&folder.db_path(), &folder.backups_dir()).unwrap();
        let library = crate::Library { db, folder };
        let episode = |n: f64, url: &str| LinkEpisode { season: 1, number: n, title: None, url: url.into(), video: None, thumb: None, existing: false };
        let link = FilmLink {
            kind: "network".into(),
            service: "x".into(),
            url: "http://dx-server:8000/series/abc".into(),
            title: "The Show".into(),
            description: None,
            genre: Some("Drama".into()),
            poster: None,
            poster_data: None,
            series: true,
            sure: true,
            episodes: vec![episode(1.0, "http://dx-server:8000/series/abc/episode/e1")],
            existing: None,
        };
        let item = add(&library, link.clone()).unwrap();
        let mut more = link.clone();
        more.episodes.push(episode(2.0, "http://dx-server:8000/series/abc/episode/e2"));
        assert_eq!(add(&library, more).unwrap(), item, "the same series grows");
        library
            .db
            .with(|conn| {
                let list = crate::watch::episodes(conn, item)?;
                assert_eq!(list.iter().map(|e| e.number).collect::<Vec<_>>(), vec![Some(1.0), Some(2.0)]);
                let media = network_media(conn, item, Some(list[1].id))?.unwrap();
                assert_eq!((media.host.as_str(), media.page.as_str()), ("dx-server", "http://dx-server:8000/series/abc/episode/e2"));
                assert!(network_media(conn, item, None)?.is_none(), "a series plays by its episodes");
                let card = &crate::library::cards_by_ids(conn, &[item])?[0];
                assert!(card.online);
                Ok(())
            })
            .unwrap();
        let mut bad = link;
        bad.url = "https://example.com/x".into();
        assert!(add(&library, bad).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
