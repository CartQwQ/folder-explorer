//! The UI language on the Rust side: the tray menu, the New ▸ entry, window titles and the errors
//! the UI shows. Follows `settings.language` ("en" = English, "tr" = Turkish, otherwise Simplified Chinese).

use std::sync::atomic::{AtomicU8, Ordering};

#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Eq)]
enum Lang {
    En = 0,
    Tr = 1,
    Zh = 2,
}

static LANG: AtomicU8 = AtomicU8::new(Lang::Zh as u8);

fn detect(settings: &serde_json::Value) -> Lang {
    match settings.get("language").and_then(|v| v.as_str()) {
        Some("en") => Lang::En,
        Some("tr") => Lang::Tr,
        _ => Lang::Zh,
    }
}

/// Takes the language from settings; true when it changed.
pub fn set_from(settings: &serde_json::Value) -> bool {
    let next = detect(settings) as u8;
    LANG.swap(next, Ordering::Relaxed) != next
}

/// `en`, `tr`, or `zh`, by the UI language.
pub fn t(en: &'static str, tr: &'static str, zh: &'static str) -> &'static str {
    match LANG.load(Ordering::Relaxed) {
        0 => en,
        1 => tr,
        _ => zh,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // the global is left alone: other tests run in parallel and read it
    #[test]
    fn detects_en_tr_and_defaults_to_zh() {
        assert!(detect(&serde_json::json!({ "language": "tr" })) == Lang::Tr);
        assert!(detect(&serde_json::json!({ "language": "en" })) == Lang::En);
        assert!(detect(&serde_json::json!({ "language": "zh" })) == Lang::Zh);
        assert!(detect(&serde_json::json!({})) == Lang::Zh);
        assert!(detect(&serde_json::json!({ "language": 1 })) == Lang::Zh);
    }
}
