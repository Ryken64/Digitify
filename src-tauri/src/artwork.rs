//! Cover artwork cache. Each image is stored once, keyed by its content hash, as a full-size cover
//! and a grid thumbnail, together with its average color for shelf spines and tinted backgrounds.
//! An animated one (APNG, animated WebP or GIF, D-214) is kept as it came too, beside its first
//! frame: its key ends in `anim`, and the media protocol serves it moving.

use std::fs;
use std::io::Cursor;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::codecs::gif::GifDecoder;
use image::{AnimationDecoder, DynamicImage, GenericImageView};

use crate::error::{AppError, AppResult};
use crate::library_folder::LibraryFolder;

const COVER_MAX: u32 = 1400;
const THUMB_WIDTH: u32 = 400;
/// The largest animated cover kept moving; a bigger one is kept as its first frame.
const ANIMATED_MAX: usize = 32 * 1024 * 1024;
/// What an animated cover's key ends with (D-214), after the 32 characters of its hash.
pub const ANIMATED: &str = "anim";

#[derive(Clone)]
pub struct Artwork {
    pub key: String,
    pub color: String,
}

/// The key an image is stored by: its hash, with `anim` after it when it moves (D-214).
pub fn key_of(bytes: &[u8]) -> String {
    let key = blake3::hash(bytes).to_hex()[..32].to_string();
    if moves(bytes) {
        format!("{key}{ANIMATED}")
    } else {
        key
    }
}

pub fn store(folder: &LibraryFolder, bytes: &[u8]) -> AppResult<Artwork> {
    let key = key_of(bytes);
    let decoded = image::load_from_memory(bytes).map_err(|e| AppError::msg(format!("unreadable image: {e}")))?;
    if key.ends_with(ANIMATED) {
        let moving = folder.covers_dir().join(format!("{key}.anim"));
        if !moving.exists() {
            write_atomically(bytes, &moving)?;
        }
    }
    store_decoded(folder, decoded, key)
}

/// Whether an image is kept moving (D-214): animated, and not too big.
pub fn moves(bytes: &[u8]) -> bool {
    bytes.len() <= ANIMATED_MAX && is_animated(bytes)
}

/// Whether an image has more than one frame: an APNG (its `acTL` before the picture), an animated
/// WebP (VP8X's animation flag) or a GIF of two frames or more.
pub fn is_animated(bytes: &[u8]) -> bool {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        let mut at = 8usize;
        while at + 8 <= bytes.len() {
            let length = u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]) as usize;
            match &bytes[at + 4..at + 8] {
                b"acTL" => return bytes.get(at + 8..at + 12).is_some_and(|n| u32::from_be_bytes([n[0], n[1], n[2], n[3]]) > 1),
                b"IDAT" | b"IEND" => return false,
                _ => at = at.saturating_add(12).saturating_add(length),
            }
        }
        return false;
    }
    if bytes.len() >= 21 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" && &bytes[12..16] == b"VP8X" {
        return bytes[20] & 0x02 != 0;
    }
    if bytes.starts_with(b"GIF8") {
        return GifDecoder::new(Cursor::new(bytes)).is_ok_and(|gif| gif.into_frames().take(2).filter(Result::is_ok).count() == 2);
    }
    false
}

/// The type of an animated cover as kept, for serving it.
pub fn animated_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else if bytes.starts_with(b"RIFF") {
        "image/webp"
    } else {
        "image/png"
    }
}

/// Stores an image already decoded (a photo, upright), keyed by `source`: what it was made from.
pub fn store_image(folder: &LibraryFolder, decoded: DynamicImage, source: &str) -> AppResult<Artwork> {
    let key = blake3::hash(source.as_bytes()).to_hex()[..32].to_string();
    store_decoded(folder, decoded, key)
}

fn store_decoded(folder: &LibraryFolder, decoded: DynamicImage, key: String) -> AppResult<Artwork> {
    let image = DynamicImage::ImageRgb8(decoded.to_rgb8());
    let (width, height) = image.dimensions();

    let cover_path = folder.covers_dir().join(format!("{key}.jpg"));
    if !cover_path.exists() {
        let cover = if width.max(height) > COVER_MAX {
            image.resize(COVER_MAX, COVER_MAX, FilterType::CatmullRom)
        } else {
            image.clone()
        };
        write_jpeg(&cover, &cover_path, 88)?;
    }

    let thumb = if width > THUMB_WIDTH {
        image.resize(THUMB_WIDTH, THUMB_WIDTH * 2, FilterType::Triangle)
    } else {
        image
    };
    let thumb_path = folder.thumbs_dir().join(format!("{key}.jpg"));
    if !thumb_path.exists() {
        write_jpeg(&thumb, &thumb_path, 82)?;
    }
    Ok(Artwork { key, color: average_color(&thumb) })
}

/// Writes through a temporary file so a crash never leaves a half-written image behind.
fn write_jpeg(image: &DynamicImage, path: &Path, quality: u8) -> AppResult<()> {
    let mut buffer = Vec::new();
    JpegEncoder::new_with_quality(&mut buffer, quality)
        .encode_image(image)
        .map_err(|e| AppError::msg(format!("could not encode artwork: {e}")))?;
    write_atomically(&buffer, path)
}

fn write_atomically(bytes: &[u8], path: &Path) -> AppResult<()> {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let temporary = path.with_extension(format!("{}.tmp", COUNTER.fetch_add(1, Ordering::Relaxed)));
    fs::write(&temporary, bytes)?;
    if fs::rename(&temporary, path).is_err() {
        // Another import stored the same artwork at the same moment; theirs is identical.
        let _ = fs::remove_file(&temporary);
    }
    Ok(())
}

fn average_color(image: &DynamicImage) -> String {
    let rgb = image.to_rgb8();
    let (mut r, mut g, mut b, mut n) = (0u64, 0u64, 0u64, 0u64);
    for pixel in rgb.pixels().step_by(7) {
        r += u64::from(pixel[0]);
        g += u64::from(pixel[1]);
        b += u64::from(pixel[2]);
        n += 1;
    }
    let n = n.max(1);
    format!("#{:02x}{:02x}{:02x}", r / n, g / n, b / n)
}

#[cfg(test)]
mod tests {
    use image::codecs::gif::GifEncoder;
    use image::{Delay, Frame, RgbaImage};

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut out = (data.len() as u32).to_be_bytes().to_vec();
        out.extend_from_slice(kind);
        out.extend_from_slice(data);
        out.extend_from_slice(&[0, 0, 0, 0]);
        out
    }

    fn gif(frames: usize) -> Vec<u8> {
        let mut bytes = Vec::new();
        {
            let mut encoder = GifEncoder::new(&mut bytes);
            for i in 0..frames {
                let picture = RgbaImage::from_pixel(4, 4, image::Rgba([i as u8 * 90, 40, 200, 255]));
                encoder.encode_frame(Frame::from_parts(picture, 0, 0, Delay::from_numer_denom_ms(100, 1))).unwrap();
            }
        }
        bytes
    }

    #[test]
    fn animated_pictures_are_told_from_still_ones() {
        let signature = b"\x89PNG\r\n\x1a\n".to_vec();
        let still_png = [signature.clone(), chunk(b"IHDR", &[0; 13]), chunk(b"IDAT", &[0; 4])].concat();
        let apng = [signature.clone(), chunk(b"IHDR", &[0; 13]), chunk(b"acTL", &[0, 0, 0, 12, 0, 0, 0, 0]), chunk(b"IDAT", &[0; 4])].concat();
        let one_frame_apng = [signature, chunk(b"IHDR", &[0; 13]), chunk(b"acTL", &[0, 0, 0, 1, 0, 0, 0, 0]), chunk(b"IDAT", &[0; 4])].concat();
        assert!(!super::is_animated(&still_png));
        assert!(super::is_animated(&apng), "an APNG's acTL comes before its picture");
        assert!(!super::is_animated(&one_frame_apng), "one frame doesn't move");

        let webp = |flags: u8| [b"RIFF".as_slice(), &[0; 4], b"WEBPVP8X", &[10, 0, 0, 0], &[flags, 0, 0, 0]].concat();
        assert!(super::is_animated(&webp(0x02)), "VP8X's animation flag");
        assert!(!super::is_animated(&webp(0x10)), "an alpha flag alone is still");

        assert!(super::is_animated(&gif(2)));
        assert!(!super::is_animated(&gif(1)));
        assert_eq!(super::animated_mime(&gif(2)), "image/gif");
        assert!(super::key_of(&gif(2)).ends_with(super::ANIMATED) && super::key_of(&gif(2)).len() == 36);
        assert_eq!(super::key_of(&gif(1)).len(), 32);
    }
}
