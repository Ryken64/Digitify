//! Songs heard for the visuals (D-382): what a song does moment by moment, so covers can beat with
//! it (D-383) and Now playing's visualizer can follow it (D-384). The music plays in mpv, a program
//! of its own (D-020), so the page never hears it; instead each song is read once, the first time
//! it's wanted, by FFmpeg (as mono at 24 kHz) and gone through here:
//!
//! - 24 bands from 40 Hz to 9 kHz (band-pass filters a third of an octave apart), their level 40
//!   times a second, on one scale set by the song's loud moments (the treble lifted a little);
//! - the whole song's level, at the same pace;
//! - its beats: where the low bands jump (a kick, a bass note), each with its strength;
//! - its tempo, from how those jumps repeat.
//!
//! Kept in the library's cache as `<part>-<key>.viz`, the key following the file (its path, size and
//! date) as video previews' do (D-179), so a changed file is heard again. Songs only online have no
//! file here, so none (they'd have to be downloaded again for it).

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;

use tauri::State;

use crate::error::{AppError, AppResult};
use crate::library::with_library;
use crate::{tools, AppState, Library};

/// Samples a second FFmpeg gives, and how many make a frame (40 frames a second).
pub const RATE: u32 = 24_000;
pub const HOP: usize = 600;
pub const FPS: u16 = (RATE as usize / HOP) as u16;
pub const BANDS: usize = 24;
const LOWEST: f64 = 40.0;
const HIGHEST: f64 = 9_000.0;
/// A frame's bytes: the bands, the whole level, the beat.
pub const FRAME: usize = BANDS + 2;
const MAGIC: &[u8; 4] = b"DGVZ";
const VERSION: u8 = 1;
/// The levels kept below a band's loud moments, and the room above them, in dB.
const RANGE: f64 = 36.0;
const HEADROOM: f64 = 4.0;

/// One song is heard at a time.
static HEARING: Mutex<()> = Mutex::new(());

/// A band-pass filter (RBJ's, 0 dB at its centre), run in transposed direct form II.
struct BandPass {
    b0: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1: f64,
    z2: f64,
}

impl BandPass {
    fn new(centre: f64, q: f64, rate: f64) -> Self {
        let w0 = std::f64::consts::TAU * centre / rate;
        let alpha = w0.sin() / (2.0 * q);
        let a0 = 1.0 + alpha;
        BandPass { b0: alpha / a0, b2: -alpha / a0, a1: -2.0 * w0.cos() / a0, a2: (1.0 - alpha) / a0, z1: 0.0, z2: 0.0 }
    }

    #[inline]
    fn run(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.z1;
        self.z1 = -self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }
}

/// The bands' centres, evenly apart on a log scale.
pub fn centres() -> Vec<f64> {
    (0..BANDS).map(|i| LOWEST * (HIGHEST / LOWEST).powf(i as f64 / (BANDS - 1) as f64)).collect()
}

/// Hears a song as it comes, a frame at a time.
pub struct Analyzer {
    filters: Vec<BandPass>,
    sums: Vec<f64>,
    total: f64,
    filled: usize,
    /// Each frame's levels in dB: the bands, then the whole.
    frames: Vec<[f32; BANDS + 1]>,
}

impl Default for Analyzer {
    fn default() -> Self {
        Self::new()
    }
}

impl Analyzer {
    pub fn new() -> Self {
        let spacing = (HIGHEST / LOWEST).powf(1.0 / (BANDS - 1) as f64);
        // A band as wide as the space to its neighbours.
        let q = spacing.sqrt() / (spacing - 1.0);
        let filters = centres().into_iter().map(|c| BandPass::new(c, q, RATE as f64)).collect();
        Analyzer { filters, sums: vec![0.0; BANDS], total: 0.0, filled: 0, frames: Vec::new() }
    }

    pub fn feed(&mut self, samples: &[f32]) {
        for &sample in samples {
            let x = sample as f64;
            self.total += x * x;
            for (filter, sum) in self.filters.iter_mut().zip(self.sums.iter_mut()) {
                let y = filter.run(x);
                *sum += y * y;
            }
            self.filled += 1;
            if self.filled == HOP {
                let db = |power: f64| (10.0 * (power / HOP as f64 + 1e-12).log10()) as f32;
                let mut frame = [0f32; BANDS + 1];
                for (level, sum) in frame.iter_mut().zip(self.sums.iter_mut()) {
                    *level = db(*sum);
                    *sum = 0.0;
                }
                frame[BANDS] = db(self.total);
                self.total = 0.0;
                self.filled = 0;
                self.frames.push(frame);
            }
        }
    }

    /// What the song does, as stored (see `encode`).
    pub fn finish(self) -> Analysis {
        let count = self.frames.len();
        // The bands on one scale, the song's own loud moments, so a band shows how loud it is
        // beside the others; the treble lifted a little, as music has less of it (bands a third of an
        // octave wide give pink noise the same level in each). The whole level on a scale of its own.
        let tilt = |band: usize| if band < BANDS { 0.5 * band.saturating_sub(10) as f64 } else { 0.0 };
        let loudest = |values: &mut Vec<f64>| {
            values.sort_by(|a, b| a.total_cmp(b));
            values.get(((values.len().max(1) - 1) as f64 * 0.95) as usize).copied()
        };
        let mut bands: Vec<f64> = self.frames.iter().flat_map(|f| (0..BANDS).map(move |b| (b, f[b]))).filter(|(_, v)| *v > -90.0).map(|(b, v)| v as f64 + tilt(b)).collect();
        let mut whole: Vec<f64> = self.frames.iter().map(|f| f[BANDS] as f64).filter(|v| *v > -90.0).collect();
        let (band_loud, whole_loud) = (loudest(&mut bands), loudest(&mut whole));
        let mut levels = vec![[0u8; BANDS + 1]; count];
        for (level, frame) in levels.iter_mut().zip(&self.frames) {
            for band in 0..=BANDS {
                let Some(loud) = (if band < BANDS { band_loud } else { whole_loud }) else { continue };
                let v = ((frame[band] as f64 + tilt(band) - (loud - RANGE)) / (RANGE + HEADROOM)).clamp(0.0, 1.0);
                level[band] = (v * 255.0).round() as u8;
            }
        }
        // Silence stays silent, however its own scale would lift it.
        for (level, frame) in levels.iter_mut().zip(&self.frames) {
            if frame[BANDS] < -60.0 {
                *level = [0; BANDS + 1];
            }
        }
        let flux = onset_strength(&levels);
        let beats = pick_beats(&flux);
        let bpm = tempo(&flux);
        Analysis { levels, beats, bpm }
    }
}

/// How much the low bands rise into each frame: kicks and bass notes.
fn onset_strength(levels: &[[u8; BANDS + 1]]) -> Vec<f32> {
    const LOW_BANDS: usize = 9; // up to ~250 Hz
    let mut flux = vec![0f32; levels.len()];
    for t in 1..levels.len() {
        flux[t] = (0..LOW_BANDS).map(|b| (levels[t][b] as f32 - levels[t - 1][b] as f32).max(0.0)).sum::<f32>() / (LOW_BANDS as f32 * 255.0);
    }
    flux
}

/// The beats among the rises: a rise well above those around it (half a second each side), the
/// biggest within 75 ms, at least 220 ms after the last. Each with its strength (0 to 255).
fn pick_beats(flux: &[f32]) -> Vec<u8> {
    let n = flux.len();
    let mut beats = vec![0u8; n];
    if n == 0 {
        return beats;
    }
    let mut sorted: Vec<f32> = flux.iter().copied().filter(|v| *v > 0.0).collect();
    sorted.sort_by(|a, b| a.total_cmp(b));
    let strong = sorted.get(((sorted.len().max(1) - 1) as f64 * 0.98) as usize).copied().unwrap_or(0.0).max(1e-4);
    let around = FPS as usize / 2;
    let near = 3;
    let gap = (FPS as f32 * 0.22) as usize;
    let mut last: Option<usize> = None;
    for t in 0..n {
        let lo = t.saturating_sub(around);
        let hi = (t + around + 1).min(n);
        let mean = flux[lo..hi].iter().sum::<f32>() / (hi - lo) as f32;
        let threshold = mean * 1.5 + 0.02;
        if flux[t] <= threshold {
            continue;
        }
        let biggest = flux[t.saturating_sub(near)..(t + near + 1).min(n)].iter().all(|v| *v <= flux[t]);
        if !biggest || last.is_some_and(|l| t - l < gap) {
            continue;
        }
        beats[t] = ((flux[t] / strong).min(1.0) * 255.0).round().max(1.0) as u8;
        last = Some(t);
    }
    beats
}

/// The tempo in beats a minute, from how the rises repeat (70 to 190), or 0 when they don't.
fn tempo(flux: &[f32]) -> f32 {
    let fps = FPS as f32;
    let shortest = (fps * 60.0 / 190.0).floor() as usize;
    let longest = (fps * 60.0 / 70.0).ceil() as usize;
    if flux.len() < longest * 8 {
        return 0.0;
    }
    let mean = flux.iter().sum::<f32>() / flux.len() as f32;
    let centred: Vec<f32> = flux.iter().map(|v| v - mean).collect();
    let energy: f32 = centred.iter().map(|v| v * v).sum();
    if energy <= 1e-9 {
        return 0.0;
    }
    let corr = |lag: usize| centred.iter().zip(&centred[lag..]).map(|(a, b)| a * b).sum::<f32>() / energy;
    let scores: Vec<(usize, f32)> = (shortest..=longest)
        .map(|lag| {
            // A gentle lean toward the tempos most music has, so half and double don't win.
            let bpm = fps * 60.0 / lag as f32;
            let lean = (-((bpm / 120.0).log2().powi(2)) / (2.0 * 0.6f32.powi(2))).exp();
            (lag, corr(lag) * (0.6 + 0.4 * lean))
        })
        .collect();
    let Some(&(lag, score)) = scores.iter().max_by(|a, b| a.1.total_cmp(&b.1)) else { return 0.0 };
    if score < 0.05 {
        return 0.0;
    }
    // Between frames, from its neighbours.
    let (before, after) = (corr(lag - 1), corr(lag + 1));
    let here = corr(lag);
    let bend = before - 2.0 * here + after;
    let offset = if bend.abs() > 1e-9 { (0.5 * (before - after) / bend).clamp(-0.5, 0.5) } else { 0.0 };
    let bpm = fps * 60.0 / (lag as f32 + offset);
    (bpm * 10.0).round() / 10.0
}

pub struct Analysis {
    /// Each frame's bands, then its whole level (0 to 255).
    pub levels: Vec<[u8; BANDS + 1]>,
    /// Each frame's beat strength, 0 for none.
    pub beats: Vec<u8>,
    pub bpm: f32,
}

impl Analysis {
    /// "DGVZ", version, bands, frames a second (u16), frames (u32), tempo (f32), then each frame's
    /// bands, whole level and beat; little-endian.
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(16 + self.levels.len() * FRAME);
        out.extend_from_slice(MAGIC);
        out.push(VERSION);
        out.push(BANDS as u8);
        out.extend_from_slice(&FPS.to_le_bytes());
        out.extend_from_slice(&(self.levels.len() as u32).to_le_bytes());
        out.extend_from_slice(&self.bpm.to_le_bytes());
        for (level, beat) in self.levels.iter().zip(&self.beats) {
            out.extend_from_slice(level);
            out.push(*beat);
        }
        out
    }
}

/// Reads a song through FFmpeg and hears it.
fn hear(ffmpeg: &Path, source: &Path) -> AppResult<Analysis> {
    let mut child = tools::command(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-i"])
        .arg(source)
        .args(["-map", "0:a:0", "-vn", "-ac", "1", "-ar", &RATE.to_string(), "-f", "f32le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut stdout = child.stdout.take().ok_or_else(|| AppError::msg("FFmpeg gave no sound"))?;
    let mut analyzer = Analyzer::new();
    let mut buffer = vec![0u8; 64 * 1024];
    let mut carry: Vec<u8> = Vec::new();
    let mut samples: Vec<f32> = Vec::with_capacity(buffer.len() / 4);
    loop {
        let read = stdout.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        carry.extend_from_slice(&buffer[..read]);
        let whole = carry.len() / 4 * 4;
        samples.clear();
        samples.extend(carry[..whole].chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])));
        carry.drain(..whole);
        analyzer.feed(&samples);
    }
    let status = child.wait()?;
    if !status.success() || analyzer.frames.is_empty() {
        return Err(AppError::msg("FFmpeg couldn't read the song"));
    }
    Ok(analyzer.finish())
}

/// The song's file and where its analysis is (or will be).
fn place_of(library: &Library, part: i64) -> AppResult<Option<(PathBuf, PathBuf)>> {
    let found: Option<(String, String)> = library.db.with(|conn| {
        Ok(conn
            .query_row(
                "SELECT f.path, f.storage FROM files f JOIN versions v ON v.id = f.version_id \
                 WHERE f.part_id = ?1 AND v.kind = 'digital' AND f.status = 'ok' ORDER BY v.is_primary DESC, v.id LIMIT 1",
                [part],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .ok())
    })?;
    let Some((path, storage)) = found else { return Ok(None) };
    let source = library.folder.resolve(&path, &storage);
    let Ok(meta) = std::fs::metadata(&source) else { return Ok(None) };
    let modified = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    let mut hasher = blake3::Hasher::new();
    hasher.update(source.to_string_lossy().as_bytes());
    hasher.update(&meta.len().to_le_bytes());
    hasher.update(&modified.to_le_bytes());
    hasher.update(&[VERSION]);
    let key = hasher.finalize().to_hex()[..16].to_string();
    Ok(Some((source, library.folder.analysis_dir().join(format!("{part}-{key}.viz")))))
}

/// A song's analysis (see `Analysis::encode`), heard the first time it's asked for; empty when it
/// has none: no file here (online only, or missing), or FFmpeg couldn't read it.
#[tauri::command]
pub async fn music_analysis(state: State<'_, AppState>, id: i64) -> AppResult<tauri::ipc::Response> {
    let bytes = with_library(&state, move |library| {
        let Some((source, kept)) = place_of(library, id)? else { return Ok(Vec::new()) };
        if let Ok(bytes) = std::fs::read(&kept) {
            return Ok(bytes);
        }
        let _one_at_a_time = HEARING.lock().unwrap_or_else(|e| e.into_inner());
        if let Ok(bytes) = std::fs::read(&kept) {
            return Ok(bytes);
        }
        let Some(ffmpeg) = tools::find("ffmpeg") else { return Ok(Vec::new()) };
        let started = std::time::Instant::now();
        let analysis = match hear(&ffmpeg, &source) {
            Ok(analysis) => analysis,
            Err(e) => {
                log::warn!("song {id} couldn't be heard for its visuals: {e}");
                return Ok(Vec::new());
            }
        };
        let bytes = analysis.encode();
        let dir = library.folder.analysis_dir();
        std::fs::create_dir_all(&dir)?;
        let part = kept.with_extension("part");
        std::fs::write(&part, &bytes)?;
        std::fs::rename(&part, &kept)?;
        // An earlier file's analysis goes.
        let mine = format!("{id}-");
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                if entry.file_name().to_string_lossy().starts_with(&mine) && entry.path() != kept {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
        log::info!("song {id} heard in {} ms ({} frames, {} bpm)", started.elapsed().as_millis(), analysis.levels.len(), analysis.bpm);
        Ok(bytes)
    })
    .await?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Analyses of songs no longer in the library go (run with the startup's maintenance). Returns how many.
pub fn prune(library: &Library) -> AppResult<usize> {
    let dir = library.folder.analysis_dir();
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(0) };
    let kept: std::collections::HashSet<i64> = library.db.with(|conn| {
        let ids = conn.prepare("SELECT id FROM parts")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        Ok(ids)
    })?;
    let mut removed = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let part = name.split('-').next().and_then(|id| id.parse::<i64>().ok());
        if part.is_none_or(|id| !kept.contains(&id)) && std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(freq: f64, seconds: f64) -> Vec<f32> {
        (0..(RATE as f64 * seconds) as usize).map(|i| (0.5 * (std::f64::consts::TAU * freq * i as f64 / RATE as f64).sin()) as f32).collect()
    }

    /// A kick drum (a falling low thump) every beat, over a quiet hum.
    fn kicks(bpm: f64, seconds: f64) -> Vec<f32> {
        let period = 60.0 / bpm;
        (0..(RATE as f64 * seconds) as usize)
            .map(|i| {
                let t = i as f64 / RATE as f64;
                let since = t % period;
                let kick = (-since * 18.0).exp() * (std::f64::consts::TAU * 70.0 * since).sin();
                let hum = 0.02 * (std::f64::consts::TAU * 440.0 * t).sin();
                (0.8 * kick + hum) as f32
            })
            .collect()
    }

    fn analyse(samples: &[f32]) -> Analysis {
        let mut analyzer = Analyzer::new();
        for chunk in samples.chunks(4096) {
            analyzer.feed(chunk);
        }
        analyzer.finish()
    }

    #[test]
    fn a_tone_lights_its_own_band() {
        for (freq, expected) in [(60.0, 2), (1000.0, 14), (6000.0, 21)] {
            let a = analyse(&sine(freq, 3.0));
            let middle = &a.levels[a.levels.len() / 2];
            let loudest = (0..BANDS).max_by_key(|b| middle[*b]).unwrap();
            let nearest = centres().iter().enumerate().min_by(|x, y| (x.1 / freq).ln().abs().total_cmp(&(y.1 / freq).ln().abs())).unwrap().0;
            assert_eq!(nearest, expected, "{freq} Hz is nearest band {nearest}");
            assert!(loudest.abs_diff(nearest) <= 1, "{freq} Hz lit band {loudest}, not {nearest}");
            // Far bands stay low.
            let far = if nearest > 12 { 0 } else { BANDS - 1 };
            assert!(middle[far] < middle[loudest] / 2, "{freq} Hz: band {far} at {} vs {}", middle[far], middle[loudest]);
        }
    }

    #[test]
    fn kicks_are_beats_at_their_tempo() {
        for bpm in [96.0, 120.0, 140.0] {
            let a = analyse(&kicks(bpm, 20.0));
            assert!((a.bpm as f64 - bpm).abs() < 3.0, "{bpm} bpm heard as {}", a.bpm);
            let beats: Vec<usize> = a.beats.iter().enumerate().filter(|(_, b)| **b > 0).map(|(t, _)| t).collect();
            let expected = (20.0 * bpm / 60.0) as usize;
            assert!(beats.len().abs_diff(expected) <= 2, "{bpm} bpm: {} beats, {expected} expected", beats.len());
            // Each where a kick is, within a frame or two.
            let period = FPS as f64 * 60.0 / bpm;
            for t in &beats {
                let off = (*t as f64 % period).min(period - *t as f64 % period);
                assert!(off <= 2.0, "{bpm} bpm: a beat at frame {t}, {off} frames from a kick");
            }
        }
    }

    #[test]
    fn silence_is_still() {
        let a = analyse(&vec![0.0; RATE as usize * 3]);
        assert!(a.levels.iter().all(|l| l.iter().all(|v| *v == 0)));
        assert!(a.beats.iter().all(|b| *b == 0));
        assert_eq!(a.bpm, 0.0);
    }

    /// A real song, read through FFmpeg: `DIGITIFY_SONG=<file> cargo test -- --ignored hears_a_song`.
    #[test]
    #[ignore]
    fn hears_a_song() {
        let song = std::env::var("DIGITIFY_SONG").expect("DIGITIFY_SONG");
        let ffmpeg = tools::find("ffmpeg").expect("ffmpeg");
        let started = std::time::Instant::now();
        let a = hear(&ffmpeg, Path::new(&song)).unwrap();
        let beats = a.beats.iter().filter(|b| **b > 0).count();
        println!("{} frames, {} bpm, {beats} beats, {} bytes, {} ms", a.levels.len(), a.bpm, a.encode().len(), started.elapsed().as_millis());
        for t in (0..a.levels.len()).step_by(a.levels.len() / 8) {
            println!("{t:6} {:?} whole {} beat {}", &a.levels[t][..BANDS], a.levels[t][BANDS], a.beats[t]);
        }
    }

    #[test]
    fn it_encodes_its_header_and_frames() {
        let a = analyse(&kicks(120.0, 4.0));
        let bytes = a.encode();
        assert_eq!(&bytes[..4], b"DGVZ");
        assert_eq!(bytes[4], VERSION);
        assert_eq!(bytes[5] as usize, BANDS);
        assert_eq!(u16::from_le_bytes([bytes[6], bytes[7]]), 40);
        let frames = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]) as usize;
        assert_eq!(frames, 4 * 40);
        assert_eq!(bytes.len(), 16 + frames * FRAME);
    }
}
