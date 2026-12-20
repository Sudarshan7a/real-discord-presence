use image::RgbaImage;
use strsim::normalized_levenshtein;

use crate::hsv_mask::rgb_to_hsv;
use crate::protocol::AnchorMode;
use crate::roi::PixelRect;
use crate::wgc_capture::project_anchor_roi;

/// Normalized top-center boss HP strip & boss name ROIs (16:9 viewport anchored).
pub const GENSHIN_BOSS_BAR_ROI: [f32; 4] = [0.32, 0.055, 0.36, 0.025];
pub const GENSHIN_BOSS_NAME_ROI: [f32; 4] = [0.36, 0.025, 0.28, 0.030];
pub const DEFAULT_MIN_RED_COVERAGE: f32 = 0.30;

/// Computes coverage (`0.0..=1.0`) of crimson-red HSV pixels inside `rect`.
/// In OpenCV hue scale (`0..=179`), crimson wraps around `0..=12` and `165..=179`.
pub fn measure_crimson_bar_coverage(frame: &RgbaImage, rect: PixelRect) -> f32 {
    let fw = frame.width();
    let fh = frame.height();
    let x1 = rect.x.saturating_add(rect.w).min(fw);
    let y1 = rect.y.saturating_add(rect.h).min(fh);
    if rect.x >= x1 || rect.y >= y1 {
        return 0.0;
    }

    let mut total = 0_u64;
    let mut red = 0_u64;
    for y in rect.y..y1 {
        for x in rect.x..x1 {
            let p = frame.get_pixel(x, y);
            let [h, s, v] = rgb_to_hsv(p[0], p[1], p[2]);
            total += 1;
            let is_crimson_hue = h <= 12 || h >= 165;
            if is_crimson_hue && s >= 120 && v >= 90 {
                red += 1;
            }
        }
    }

    if total == 0 {
        0.0
    } else {
        red as f32 / total as f32
    }
}

pub fn is_boss_bar_present(frame: &RgbaImage, anchor_mode: AnchorMode, min_coverage: f32) -> bool {
    let rect = project_anchor_roi(GENSHIN_BOSS_BAR_ROI, anchor_mode, frame.width(), frame.height());
    measure_crimson_bar_coverage(frame, rect) >= min_coverage
}

/// Fuzzy-matches OCR text against dossier `hardBossMatchers[]` (handles minor WinRT OCR typos).
pub fn match_hard_boss_name<'a>(
    ocr_text: &str,
    matchers: &'a [String],
    min_similarity: f64,
) -> Option<&'a str> {
    let clean = ocr_text.trim().to_lowercase();
    if clean.is_empty() || matchers.is_empty() {
        return None;
    }

    let mut best: Option<(&'a str, f64)> = None;
    for matcher in matchers {
        let target = matcher.trim().to_lowercase();
        if target.is_empty() {
            continue;
        }
        let score = if clean.contains(&target) {
            1.0
        } else {
            normalized_levenshtein(&clean, &target)
        };
        if score >= min_similarity && best.is_none_or(|(_, s)| score > s) {
            best = Some((matcher.as_str(), score));
        }
    }

    best.map(|(name, _)| name)
}

#[derive(Debug, Default)]
pub struct GenshinBossTracker {
    red_since_ms: Option<u64>,
    last_seen_ms: Option<u64>,
    votes: Vec<String>,
    active_boss: Option<String>,
}

impl GenshinBossTracker {
    /// Sustain trigger: >=2000ms crimson bar -> match OCR vote; release after >=5000ms absence.
    pub fn update(
        &mut self,
        bar_present: bool,
        ocr_sample: Option<&str>,
        matchers: &[String],
        now_ms: u64,
    ) -> Option<&str> {
        if bar_present {
            self.last_seen_ms = Some(now_ms);
            let since = *self.red_since_ms.get_or_insert(now_ms);
            if now_ms.saturating_sub(since) >= 2_000 {
                if let Some(raw) = ocr_sample {
                    if let Some(matched) = match_hard_boss_name(raw, matchers, 0.78) {
                        self.votes.push(matched.to_string());
                        if self.votes.len() > 3 {
                            self.votes.remove(0);
                        }
                        if self.votes.len() >= 2 {
                            self.active_boss = Some(matched.to_string());
                        }
                    }
                }
            }
        } else {
            self.red_since_ms = None;
            if let Some(last) = self.last_seen_ms {
                if now_ms.saturating_sub(last) >= 5_000 {
                    self.active_boss = None;
                    self.votes.clear();
                    self.last_seen_ms = None;
                }
            }
        }
        self.active_boss.as_deref()
    }
}
