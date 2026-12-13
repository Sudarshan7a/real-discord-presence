use image::{imageops::FilterType, GrayImage, Luma, RgbaImage};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use strsim::normalized_levenshtein;

use crate::roi::{project_roi, LayoutAnchor, NormalizedRect, PixelRect};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisualRoiRule {
    pub id: String,
    pub target_activity_id: String,
    pub layout_anchor: LayoutAnchor,
    pub rect_normalized: NormalizedRect,
    pub anchor_dhash_hex: Option<String>,
    pub max_hamming_distance: Option<u32>,
    pub ocr_locale_patterns: HashMap<String, Vec<String>>,
    pub slot_extractors: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineMatch {
    pub roi_id: String,
    pub activity_id: String,
    pub slots: HashMap<String, String>,
    pub confidence: f64,
    pub stage: &'static str,
}

/// Computes a 64-bit horizontal gradient perceptual difference hash (dHash) over a grayscale crop.
pub fn compute_dhash_64(img: &GrayImage) -> u64 {
    let resized = image::imageops::resize(img, 9, 8, FilterType::Triangle);
    let mut hash: u64 = 0;
    let mut bit = 0;
    for y in 0..8 {
        for x in 0..8 {
            let left = resized.get_pixel(x, y)[0];
            let right = resized.get_pixel(x + 1, y)[0];
            if left > right {
                hash |= 1_u64 << bit;
            }
            bit += 1;
        }
    }
    hash
}

pub fn parse_hex_dhash(hex: &str) -> Option<u64> {
    let trimmed = hex.trim().trim_start_matches("0x");
    u64::from_str_radix(trimmed, 16).ok()
}

pub fn hamming_distance(a: u64, b: u64) -> u32 {
    (a ^ b).count_ones()
}

/// Determines whether Stage 2 OCR can be safely skipped because anchor dHash stayed within threshold.
pub fn should_skip_stage2(
    current_hash: u64,
    previous_hash: Option<u64>,
    rule: &VisualRoiRule,
) -> bool {
    let max_dist = rule.max_hamming_distance.unwrap_or(2);
    if let Some(prev) = previous_hash {
        if hamming_distance(current_hash, prev) <= max_dist {
            return true;
        }
    }
    if let Some(anchor_hex) = rule.anchor_dhash_hex.as_deref() {
        if let Some(anchor) = parse_hex_dhash(anchor_hex) {
            if hamming_distance(current_hash, anchor) > max_dist.max(12) {
                return true;
            }
        }
    }
    false
}

/// Crops `rect` from an RGBA frame, converts to contrast-normalized grayscale, and 2x upscales for OCR.
pub fn prepare_ocr_crop(frame: &RgbaImage, rect: PixelRect) -> GrayImage {
    let cropped = image::imageops::crop_imm(frame, rect.x, rect.y, rect.w, rect.h).to_image();
    let mut gray = image::DynamicImage::ImageRgba8(cropped).into_luma8();

    let mut min_v = 255_u8;
    let mut max_v = 0_u8;
    for p in gray.pixels() {
        min_v = min_v.min(p[0]);
        max_v = max_v.max(p[0]);
    }
    let span = (max_v.saturating_sub(min_v)).max(1) as f32;
    if max_v > min_v {
        for p in gray.pixels_mut() {
            let norm = (((p[0].saturating_sub(min_v)) as f32 / span) * 255.0).round() as u8;
            *p = Luma([norm]);
        }
    }

    image::imageops::resize(
        &gray,
        gray.width().saturating_mul(2).max(16),
        gray.height().saturating_mul(2).max(16),
        FilterType::CatmullRom,
    )
}

/// Runs normalized Levenshtein fuzzy matching across all localized patterns (>= 0.80 similarity threshold).
pub fn match_locale_patterns(
    ocr_text: &str,
    patterns: &HashMap<String, Vec<String>>,
    threshold: f64,
) -> Option<f64> {
    let clean = ocr_text.trim().to_lowercase();
    if clean.is_empty() {
        return None;
    }

    let mut best = 0.0_f64;
    for candidates in patterns.values() {
        for pat in candidates {
            let target = pat.trim().to_lowercase();
            if target.is_empty() {
                continue;
            }
            if clean.contains(&target) {
                best = best.max(1.0);
                continue;
            }
            let sim = normalized_levenshtein(&clean, &target);
            best = best.max(sim);
        }
    }

    if best >= threshold {
        Some(best)
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
pub fn recognize_winrt_ocr(crop: &GrayImage) -> Result<String, String> {
    use windows::{
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
    };

    let lang = Language::CreateLanguage(&windows::core::HSTRING::from("en-US"))
        .map_err(|e| format!("Language init failed: {e}"))?;
    let engine = OcrEngine::TryCreateFromLanguage(&lang)
        .or_else(|_| OcrEngine::TryCreateFromUserProfileLanguages())
        .map_err(|e| format!("WinRT OcrEngine unavailable: {e}"))?;

    let w = crop.width() as i32;
    let h = crop.height() as i32;
    let writer = DataWriter::new().map_err(|e| e.to_string())?;
    writer.WriteBytes(crop.as_raw()).map_err(|e| e.to_string())?;
    let ibuf = writer.DetachBuffer().map_err(|e| e.to_string())?;

    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&ibuf, BitmapPixelFormat::Gray8, w, h)
        .map_err(|e| format!("SoftwareBitmap failed: {e}"))?;
    let res = engine
        .RecognizeAsync(&bitmap)
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    let text = res.Text().map_err(|e| e.to_string())?.to_string_lossy();
    Ok(text)
}

#[cfg(not(target_os = "windows"))]
pub fn recognize_winrt_ocr(_crop: &GrayImage) -> Result<String, String> {
    Ok(String::new())
}

pub fn evaluate_frame_rules(
    frame: &RgbaImage,
    rules: &[VisualRoiRule],
    previous_hashes: &mut HashMap<String, u64>,
) -> Vec<PipelineMatch> {
    let mut out = Vec::new();
    let fw = frame.width();
    let fh = frame.height();

    for rule in rules {
        let rect = project_roi(rule.rect_normalized, rule.layout_anchor, fw, fh);
        let crop = prepare_ocr_crop(frame, rect);
        let hash = compute_dhash_64(&crop);
        let prev = previous_hashes.insert(rule.id.clone(), hash);

        if should_skip_stage2(hash, prev, rule) {
            continue;
        }

        if let Ok(text) = recognize_winrt_ocr(&crop) {
            if let Some(conf) = match_locale_patterns(&text, &rule.ocr_locale_patterns, 0.80) {
                let mut slots = HashMap::new();
                if let Some(extractors) = &rule.slot_extractors {
                    for (slot_key, fallback_val) in extractors {
                        let clean = text.trim();
                        slots.insert(
                            slot_key.clone(),
                            if clean.is_empty() {
                                fallback_val.clone()
                            } else {
                                clean.chars().take(48).collect()
                            },
                        );
                    }
                }
                out.push(PipelineMatch {
                    roi_id: rule.id.clone(),
                    activity_id: rule.target_activity_id.clone(),
                    slots,
                    confidence: conf,
                    stage: "winrt-ocr",
                });
            }
        }
    }
    out
}
