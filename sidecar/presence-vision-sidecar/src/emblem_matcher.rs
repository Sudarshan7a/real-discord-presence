use image::{imageops::FilterType, DynamicImage, RgbaImage};

use crate::hsv_mask::rgb_to_hsv;
use crate::pipeline::{compute_dhash_64, hamming_distance, parse_hex_dhash};
use crate::protocol::{EmblemHit, EmblemTemplateSpec};
use crate::roi::PixelRect;

pub const HSV_HIST_BINS: usize = 24;

#[derive(Debug, Clone)]
pub struct EmblemSignature {
    pub dhash: u64,
    pub hsv_hist: [f32; HSV_HIST_BINS],
}

/// Downsamples `rect` from `frame` to `16x16` and extracts a 64-bit dHash + 24-bin L2-normalized HSV histogram.
pub fn extract_emblem_signature(frame: &RgbaImage, rect: PixelRect) -> EmblemSignature {
    let w = rect.w.min(frame.width().saturating_sub(rect.x)).max(1);
    let h = rect.h.min(frame.height().saturating_sub(rect.y)).max(1);
    let crop = image::imageops::crop_imm(frame, rect.x, rect.y, w, h).to_image();
    let resized = image::imageops::resize(&crop, 16, 16, FilterType::Triangle);

    let gray = DynamicImage::ImageRgba8(resized.clone()).into_luma8();
    let dhash = compute_dhash_64(&gray);

    let mut hist = [0.0_f32; HSV_HIST_BINS];
    for p in resized.pixels() {
        let [hue, sat, val] = rgb_to_hsv(p[0], p[1], p[2]);
        // Weight by saturation/value so dull background pixels don't dominate rank badge color signature
        let weight = 0.25 + 0.75 * ((sat as f32 / 255.0) * (val as f32 / 255.0));
        let h_bin = ((hue as usize) * 16 / 181).min(15);
        let sv_bin = 16 + ((sat as usize) * 8 / 256).min(7);
        hist[h_bin] += weight;
        hist[sv_bin] += 0.5;
    }

    let norm = hist.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm > 1e-6 {
        for v in &mut hist {
            *v /= norm;
        }
    }

    EmblemSignature { dhash, hsv_hist: hist }
}

pub fn cosine_similarity(a: &[f32; HSV_HIST_BINS], b: &[f32]) -> f32 {
    if b.len() != HSV_HIST_BINS {
        return 0.0;
    }
    let mut dot = 0.0_f32;
    let mut na = 0.0_f32;
    let mut nb = 0.0_f32;
    for i in 0..HSV_HIST_BINS {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    let denom = na.sqrt() * nb.sqrt();
    if denom <= 1e-6 {
        0.0
    } else {
        (dot / denom).clamp(0.0, 1.0)
    }
}

pub fn score_signature(sig: &EmblemSignature, template: &EmblemTemplateSpec) -> Option<EmblemHit> {
    let target_dhash = parse_hex_dhash(&template.dhash_hex)?;
    let dhash_dist = hamming_distance(sig.dhash, target_dhash);
    let dhash_sim = 1.0 - (dhash_dist as f32 / 64.0);
    let hsv_sim = cosine_similarity(&sig.hsv_hist, &template.hsv_hist);
    let score = (0.50 * dhash_sim + 0.50 * hsv_sim).clamp(0.0, 1.0);

    Some(EmblemHit {
        label: template.label.clone(),
        dhash_dist,
        hsv_sim,
        score,
    })
}

pub fn match_emblem_crop(
    frame: &RgbaImage,
    rect: PixelRect,
    templates: &[EmblemTemplateSpec],
    min_score: f32,
) -> Option<EmblemHit> {
    if templates.is_empty() {
        return None;
    }
    let sig = extract_emblem_signature(frame, rect);
    let mut best: Option<EmblemHit> = None;
    for tpl in templates {
        if let Some(hit) = score_signature(&sig, tpl) {
            if best.as_ref().is_none_or(|b| hit.score > b.score) {
                best = Some(hit);
            }
        }
    }
    best.filter(|b| b.score >= min_score)
}
