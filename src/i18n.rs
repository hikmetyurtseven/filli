//! Tiny runtime localisation helper for backend messages (Turkish / English).
//!
//! The UI sends `X-Filli-Lang: tr|en` on every request; the security middleware stores it here so
//! handlers can produce messages in the language the user currently uses.

use std::sync::atomic::{AtomicU8, Ordering};

static LANG: AtomicU8 = AtomicU8::new(0); // 0 = Turkish, 1 = English

pub fn set_lang(code: &str) {
    let v = if code.trim().to_ascii_lowercase().starts_with("en") {
        1
    } else {
        0
    };
    LANG.store(v, Ordering::Relaxed);
}

pub fn is_en() -> bool {
    LANG.load(Ordering::Relaxed) == 1
}

/// Pick a plain (non-formatted) message.
#[allow(dead_code)]
pub fn t(tr: &str, en: &str) -> String {
    if is_en() {
        en.to_string()
    } else {
        tr.to_string()
    }
}

/// `tr!("Türkçe {}", "English {}", arg)` -> localised `String` (both templates are `format!` literals).
#[allow(unused_macros)]
macro_rules! tr {
    ($tr:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if $crate::i18n::is_en() {
            format!($en $(, $arg)*)
        } else {
            format!($tr $(, $arg)*)
        }
    };
}
