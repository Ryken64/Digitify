//! The Cast protocol's messages (D-202): each is a `CastMessage` (protocol buffers), sent with its
//! length in four big-endian bytes before it. Only text payloads (JSON) are used, so only those
//! fields are written and read; the rest are skipped.

/// One message: who sends it, to whom, on which channel, and its JSON.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    pub source: String,
    pub destination: String,
    pub namespace: String,
    pub payload: String,
}

fn varint(out: &mut Vec<u8>, mut value: u64) {
    loop {
        let byte = (value & 0x7f) as u8;
        value >>= 7;
        if value == 0 {
            out.push(byte);
            return;
        }
        out.push(byte | 0x80);
    }
}

fn text(out: &mut Vec<u8>, tag: u8, value: &str) {
    out.push(tag);
    varint(out, value.len() as u64);
    out.extend_from_slice(value.as_bytes());
}

/// The message as it goes on the wire, its length first.
pub fn encode(message: &Message) -> Vec<u8> {
    let mut body = Vec::with_capacity(64 + message.payload.len());
    body.extend_from_slice(&[0x08, 0x00]); // protocol_version = CASTV2_1_0
    text(&mut body, 0x12, &message.source);
    text(&mut body, 0x1a, &message.destination);
    text(&mut body, 0x22, &message.namespace);
    body.extend_from_slice(&[0x28, 0x00]); // payload_type = STRING
    text(&mut body, 0x32, &message.payload);
    let mut frame = (body.len() as u32).to_be_bytes().to_vec();
    frame.extend_from_slice(&body);
    frame
}

fn read_varint(bytes: &[u8], at: &mut usize) -> Option<u64> {
    let mut value = 0u64;
    for shift in (0..64).step_by(7) {
        let byte = *bytes.get(*at)?;
        *at += 1;
        value |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(value);
        }
    }
    None
}

/// A message's body (without its length); None if it isn't one, or carries no text.
pub fn decode(bytes: &[u8]) -> Option<Message> {
    let mut message = Message { source: String::new(), destination: String::new(), namespace: String::new(), payload: String::new() };
    let mut has_payload = false;
    let mut at = 0;
    while at < bytes.len() {
        let key = read_varint(bytes, &mut at)?;
        match key & 7 {
            0 => {
                read_varint(bytes, &mut at)?;
            }
            2 => {
                let len = usize::try_from(read_varint(bytes, &mut at)?).ok()?;
                let field = bytes.get(at..at.checked_add(len)?)?;
                at += len;
                let value = || String::from_utf8(field.to_vec()).ok();
                match key >> 3 {
                    2 => message.source = value()?,
                    3 => message.destination = value()?,
                    4 => message.namespace = value()?,
                    6 => {
                        message.payload = value()?;
                        has_payload = true;
                    }
                    _ => {}
                }
            }
            5 => at += 4,
            1 => at += 8,
            _ => return None,
        }
    }
    has_payload.then_some(message)
}

/// Takes the complete messages off the front of what has been read; a partial one stays. Err when
/// what's there can't be the protocol (a length past 1 MB).
pub fn take_frames(buffer: &mut Vec<u8>) -> Result<Vec<Message>, ()> {
    let mut messages = Vec::new();
    loop {
        if buffer.len() < 4 {
            return Ok(messages);
        }
        let len = u32::from_be_bytes([buffer[0], buffer[1], buffer[2], buffer[3]]) as usize;
        if len > 1 << 20 {
            return Err(());
        }
        if buffer.len() < 4 + len {
            return Ok(messages);
        }
        if let Some(message) = decode(&buffer[4..4 + len]) {
            messages.push(message);
        }
        buffer.drain(..4 + len);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(payload: &str) -> Message {
        Message {
            source: "sender-0".into(),
            destination: "receiver-0".into(),
            namespace: "urn:x-cast:com.google.cast.tp.heartbeat".into(),
            payload: payload.into(),
        }
    }

    #[test]
    fn a_message_reads_back_as_it_was_written() {
        let long = format!("{{\"type\":\"LOAD\",\"pad\":\"{}\"}}", "x".repeat(300));
        for message in [sample(r#"{"type":"PING"}"#), sample(&long)] {
            let frame = encode(&message);
            assert_eq!(u32::from_be_bytes(frame[..4].try_into().unwrap()) as usize, frame.len() - 4);
            assert_eq!(decode(&frame[4..]), Some(message));
        }
    }

    #[test]
    fn frames_are_taken_whole_and_a_partial_one_waits() {
        let one = encode(&sample(r#"{"type":"PING"}"#));
        let two = encode(&sample(r#"{"type":"PONG"}"#));
        let mut buffer = [one.clone(), two[..7].to_vec()].concat();
        let got = take_frames(&mut buffer).unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].payload, r#"{"type":"PING"}"#);
        buffer.extend_from_slice(&two[7..]);
        let got = take_frames(&mut buffer).unwrap();
        assert_eq!(got[0].payload, r#"{"type":"PONG"}"#);
        assert!(buffer.is_empty());
        let mut junk = vec![0xff, 0xff, 0xff, 0xff];
        assert!(take_frames(&mut junk).is_err());
    }
}
