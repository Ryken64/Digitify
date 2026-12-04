//! Finding the Chromecasts on the network (D-202): they announce themselves over mDNS as
//! `_googlecast._tcp`, with their name ("fn") and model ("md") in their TXT record.

use std::collections::HashMap;
use std::net::IpAddr;
use std::time::{Duration, Instant};

use mdns_sd::{ServiceDaemon, ServiceEvent};
use serde::Serialize;

use crate::error::{AppError, AppResult};

const SERVICE: &str = "_googlecast._tcp.local.";

/// A Chromecast, or a TV or speaker with Chromecast built in.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub model: Option<String>,
    #[serde(skip)]
    pub address: IpAddr,
    #[serde(skip)]
    pub port: u16,
    /// Speakers and speaker groups can't show a video.
    pub audio_only: bool,
}

/// Cast Audio devices and groups: bit 0 of "ca" (video out) is off.
fn audio_only(model: Option<&str>, capabilities: Option<&str>) -> bool {
    if let Some(flags) = capabilities.and_then(|c| c.parse::<u32>().ok()) {
        return flags & 1 == 0;
    }
    model.is_some_and(|m| m.eq_ignore_ascii_case("Google Cast Group"))
}

/// The devices that answer within `wait`.
pub fn find(wait: Duration) -> AppResult<Vec<Device>> {
    let daemon = ServiceDaemon::new().map_err(|e| AppError::msg(format!("Couldn't look for Chromecasts: {e}")))?;
    let events = daemon.browse(SERVICE).map_err(|e| AppError::msg(format!("Couldn't look for Chromecasts: {e}")))?;
    let mut found: HashMap<String, Device> = HashMap::new();
    let until = Instant::now() + wait;
    while let Some(left) = until.checked_duration_since(Instant::now()) {
        let Ok(event) = events.recv_timeout(left) else { break };
        let ServiceEvent::ServiceResolved(service) = event else { continue };
        // IPv4 first: the media server answers on it.
        let mut addresses: Vec<IpAddr> = service.addresses.iter().map(|a| a.to_ip_addr()).collect();
        addresses.sort_by_key(|a| !a.is_ipv4());
        let Some(address) = addresses.first().copied() else { continue };
        let id = service.get_property_val_str("id").map(str::to_string).unwrap_or_else(|| service.fullname.clone());
        let model = service.get_property_val_str("md").map(str::to_string);
        let name = service
            .get_property_val_str("fn")
            .map(str::to_string)
            .unwrap_or_else(|| service.fullname.split("._googlecast").next().unwrap_or(&service.fullname).to_string());
        let audio_only = audio_only(model.as_deref(), service.get_property_val_str("ca"));
        found.insert(id.clone(), Device { id, name, model, address, port: service.port, audio_only });
    }
    let _ = daemon.stop_browse(SERVICE);
    let _ = daemon.shutdown();
    let mut devices: Vec<Device> = found.into_values().collect();
    devices.sort_by(|a, b| a.audio_only.cmp(&b.audio_only).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(devices)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speakers_and_groups_are_told_apart_from_screens() {
        assert!(!audio_only(Some("Chromecast"), Some("201221")));
        assert!(audio_only(Some("Google Home"), Some("199172")));
        assert!(audio_only(Some("Google Cast Group"), None));
        assert!(!audio_only(Some("Chromecast Ultra"), None));
    }
}
