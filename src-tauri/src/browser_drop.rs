//! Pictures dragged from a browser (D-264), on Windows. The webview's drop target (wry's) takes
//! only files, as File Explorer drags them; a picture dragged from a web page carries no file, only
//! its picture, its web address and a bit of HTML, so it was refused. This wraps wry's target:
//! a drag with files still goes to it unchanged (D-228); a picture from a page is read here and
//! handed to the page, which adds it as Paste pictures does, fetching the original from its address.
//! The drop is taken only while a pictures category is open (`pictures_drop_ready`).

use std::cell::Cell;
use std::sync::atomic::Ordering;

use crate::paste::DROP_READY as READY;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::core::{implement, w, Interface, Ref, BOOL};
use windows::Win32::Foundation::{HWND, LPARAM, POINTL, S_OK};
use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, TYMED_HGLOBAL, TYMED_ISTREAM};
use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, CF_HDROP, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, GetPropW};

/// The largest picture read from a drag.
const MAX_BYTES: usize = 100 * 1024 * 1024;

/// A picture dropped from a browser, for the page.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DroppedPicture {
    /// Its web address: the original is fetched from it.
    pub url: Option<String>,
    /// Its file's name, as the browser gives it.
    pub name: Option<String>,
    /// The picture itself, as the browser gives it (for when the address can't be reached).
    pub data: Option<Vec<u8>>,
}

fn format(name: windows::core::PCWSTR) -> u16 {
    unsafe { RegisterClipboardFormatW(name) as u16 }
}

fn etc(cf: u16, index: i32, tymed: i32) -> FORMATETC {
    FORMATETC { cfFormat: cf, ptd: std::ptr::null_mut(), dwAspect: DVASPECT_CONTENT.0, lindex: index, tymed: tymed as u32 }
}

fn has(data: &IDataObject, cf: u16) -> bool {
    unsafe { data.QueryGetData(&etc(cf, -1, TYMED_HGLOBAL.0 | TYMED_ISTREAM.0)) == S_OK }
}

/// The bytes of one format, from memory or a stream.
fn read(data: &IDataObject, cf: u16, index: i32) -> Option<Vec<u8>> {
    let mut medium: STGMEDIUM = unsafe { data.GetData(&etc(cf, index, TYMED_HGLOBAL.0 | TYMED_ISTREAM.0)) }.ok()?;
    let mut out = Vec::new();
    unsafe {
        if medium.tymed == TYMED_HGLOBAL.0 as u32 {
            let global = medium.u.hGlobal;
            let size = GlobalSize(global).min(MAX_BYTES + 1);
            let ptr = GlobalLock(global) as *const u8;
            if !ptr.is_null() {
                out.extend_from_slice(std::slice::from_raw_parts(ptr, size));
                let _ = GlobalUnlock(global);
            }
        } else if medium.tymed == TYMED_ISTREAM.0 as u32 {
            if let Some(stream) = medium.u.pstm.as_ref() {
                let mut chunk = vec![0u8; 256 * 1024];
                loop {
                    let mut got = 0u32;
                    let result = stream.Read(chunk.as_mut_ptr().cast(), chunk.len() as u32, Some(&mut got));
                    if result.is_err() || got == 0 || out.len() > MAX_BYTES {
                        break;
                    }
                    out.extend_from_slice(&chunk[..got as usize]);
                }
            }
        }
        ReleaseStgMedium(&mut medium);
    }
    (out.len() <= MAX_BYTES).then_some(out)
}

fn utf16(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|u| *u != 0).collect();
    String::from_utf16_lossy(&units)
}

/// The first picture's address in a browser's HTML Format: the `src` of its first `<img>`.
pub(crate) fn image_source(html: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let img = lower.find("<img")?;
    let src = img + lower[img..].find("src=")? + 4;
    let rest = &html[src..];
    let (quote, start) = match rest.chars().next()? {
        q @ ('"' | '\'') => (Some(q), 1),
        _ => (None, 0),
    };
    let rest = &rest[start..];
    let end = match quote {
        Some(q) => rest.find(q)?,
        None => rest.find(|c: char| c.is_whitespace() || c == '>').unwrap_or(rest.len()),
    };
    let src = rest[..end].replace("&amp;", "&");
    (src.starts_with("https://") || src.starts_with("http://")).then_some(src)
}

/// The first file's name in a FILEGROUPDESCRIPTORW, and its size when given.
pub(crate) fn descriptor(bytes: &[u8]) -> Option<(String, Option<usize>)> {
    // cItems, then FILEDESCRIPTORW: flags (4), clsid (16), sizel (8), pointl (8), attributes (4),
    // three FILETIMEs (24), size high and low (8), then the name (260 WCHARs).
    const NAME: usize = 4 + 72;
    if bytes.len() < NAME + 2 || u32::from_le_bytes(bytes[0..4].try_into().ok()?) == 0 {
        return None;
    }
    let flags = u32::from_le_bytes(bytes[4..8].try_into().ok()?);
    let low = u32::from_le_bytes(bytes[4 + 68..4 + 72].try_into().ok()?) as usize;
    let name = utf16(&bytes[NAME..(NAME + 520).min(bytes.len())]);
    const FD_FILESIZE: u32 = 0x40;
    Some((name, (flags & FD_FILESIZE != 0).then_some(low)))
}

/// What a drag from a page holds, as a picture; none when it holds none.
fn picture(data: &IDataObject) -> Option<DroppedPicture> {
    let mut found = DroppedPicture::default();
    if let Some(html) = read(data, format(w!("HTML Format")), -1) {
        found.url = image_source(&String::from_utf8_lossy(&html));
    }
    if let Some((name, size)) = read(data, format(w!("FileGroupDescriptorW")), -1).as_deref().and_then(descriptor) {
        if crate::files::IMAGE_EXTENSIONS.iter().any(|ext| name.to_ascii_lowercase().ends_with(&format!(".{ext}"))) {
            found.data = read(data, format(w!("FileContents")), 0).map(|mut bytes| {
                if let Some(size) = size {
                    bytes.truncate(size);
                }
                bytes
            });
            found.name = Some(name);
        }
    }
    if found.url.is_none() {
        // A link to a picture, dragged on its own.
        let url = read(data, format(w!("UniformResourceLocatorW")), -1).map(|b| utf16(&b)).filter(|u| {
            let path = u.split(['?', '#']).next().unwrap_or("").to_ascii_lowercase();
            (u.starts_with("https://") || u.starts_with("http://")) && crate::files::IMAGE_EXTENSIONS.iter().any(|ext| path.ends_with(&format!(".{ext}")))
        });
        found.url = url;
    }
    (found.url.is_some() || found.data.is_some()).then_some(found)
}

#[implement(IDropTarget)]
struct Wrapper {
    inner: IDropTarget,
    app: AppHandle,
    /// This drag is a page's picture, handled here; otherwise wry handles it.
    mine: Cell<bool>,
}

#[allow(non_snake_case)]
impl IDropTarget_Impl for Wrapper_Impl {
    fn DragEnter(&self, data: Ref<'_, IDataObject>, keys: MODIFIERKEYS_FLAGS, pt: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        let page = data.as_ref().is_some_and(|d| !has(d, CF_HDROP.0) && (has(d, format(w!("HTML Format"))) || has(d, format(w!("FileGroupDescriptorW"))) || has(d, format(w!("UniformResourceLocatorW")))));
        self.mine.set(page);
        if !page {
            return unsafe { self.inner.DragEnter(data.as_ref(), keys, *pt, effect) };
        }
        unsafe { *effect = if READY.load(Ordering::Relaxed) { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
        Ok(())
    }

    fn DragOver(&self, keys: MODIFIERKEYS_FLAGS, pt: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        if !self.mine.get() {
            return unsafe { self.inner.DragOver(keys, *pt, effect) };
        }
        unsafe { *effect = if READY.load(Ordering::Relaxed) { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
        Ok(())
    }

    fn DragLeave(&self) -> windows::core::Result<()> {
        if !self.mine.replace(false) {
            return unsafe { self.inner.DragLeave() };
        }
        Ok(())
    }

    fn Drop(&self, data: Ref<'_, IDataObject>, keys: MODIFIERKEYS_FLAGS, pt: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        if !self.mine.replace(false) {
            return unsafe { self.inner.Drop(data.as_ref(), keys, *pt, effect) };
        }
        let taken = READY.load(Ordering::Relaxed).then(|| data.as_ref().and_then(picture)).flatten();
        unsafe { *effect = if taken.is_some() { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
        if let Some(found) = taken {
            let _ = self.app.emit("pictures-dropped", found);
        }
        Ok(())
    }
}

/// Wraps the drop target wry put on the webview's windows (D-228) inside `window`.
pub fn install(app: &AppHandle, window: HWND) {
    let mut windows: Vec<HWND> = Vec::new();
    unsafe extern "system" fn each(hwnd: HWND, found: LPARAM) -> BOOL {
        unsafe { (*(found.0 as *mut Vec<HWND>)).push(hwnd) };
        true.into()
    }
    unsafe {
        let _ = EnumChildWindows(Some(window), Some(each), LPARAM(&mut windows as *mut Vec<HWND> as isize));
    }
    let mut wrapped = 0;
    let found = windows.len();
    for hwnd in windows {
        let raw = unsafe { GetPropW(hwnd, w!("OleDropTargetInterface")) };
        if raw.0.is_null() {
            continue;
        }
        // OLE keeps the target's pointer there; take a reference of our own before revoking it.
        let Some(inner) = (unsafe { IDropTarget::from_raw_borrowed(&raw.0) }).cloned() else { continue };
        let wrapper: IDropTarget = Wrapper { inner: inner.clone(), app: app.clone(), mine: Cell::new(false) }.into();
        unsafe {
            if RevokeDragDrop(hwnd).is_ok() {
                if RegisterDragDrop(hwnd, &wrapper).is_ok() {
                    wrapped += 1;
                } else {
                    // Put wry's back rather than leave the window with none.
                    let _ = RegisterDragDrop(hwnd, &inner);
                }
            }
        }
    }
    log::info!("Pictures from a browser: {wrapped} of {found} windows take drops");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pages_picture_is_found_in_its_html() {
        let html = "Version:0.9\r\nStartHTML:1\r\n<html><body><!--StartFragment--><a href=\"https://site.com/p\"><IMG alt='x' SRC=\"https://cdn.site.com/cat.gif?a=1&amp;b=2\"></a>";
        assert_eq!(image_source(html).as_deref(), Some("https://cdn.site.com/cat.gif?a=1&b=2"));
        assert_eq!(image_source("<img src=https://e.com/a.png>").as_deref(), Some("https://e.com/a.png"));
        assert_eq!(image_source("<img src=\"data:image/png;base64,AAAA\">"), None, "only a web address is fetched");
        assert_eq!(image_source("<p>no picture</p>"), None);
    }

    #[test]
    fn a_dragged_files_name_and_size_are_read() {
        let mut bytes = vec![0u8; 4 + 592];
        bytes[0..4].copy_from_slice(&1u32.to_le_bytes());
        bytes[4..8].copy_from_slice(&0x40u32.to_le_bytes());
        bytes[4 + 68..4 + 72].copy_from_slice(&1234u32.to_le_bytes());
        for (i, unit) in "cat.gif".encode_utf16().enumerate() {
            bytes[76 + i * 2..78 + i * 2].copy_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(descriptor(&bytes), Some(("cat.gif".to_string(), Some(1234))));
        assert_eq!(descriptor(&[0u8; 8]), None);
    }
}
