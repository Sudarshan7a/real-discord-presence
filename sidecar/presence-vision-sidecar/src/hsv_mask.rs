use image::{imageops::FilterType, GrayImage, Luma, RgbaImage};

use crate::roi::PixelRect;

/// Converts an RGB pixel to OpenCV-compatible HSV (`H: 0..=180, S: 0..=255, V: 0..=255`).
#[inline]
pub fn rgb_to_hsv(r: u8, g: u8, b: u8) -> [u8; 3] {
    let rf = r as f32 / 255.0;
    let gf = g as f32 / 255.0;
    let bf = b as f32 / 255.0;

    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let delta = max - min;

    let h_deg = if delta <= 1e-6 {
        0.0
    } else if (max - rf).abs() <= 1e-6 {
        60.0 * (((gf - bf) / delta).rem_euclid(6.0))
    } else if (max - gf).abs() <= 1e-6 {
        60.0 * (((bf - rf) / delta) + 2.0)
    } else {
        60.0 * (((rf - gf) / delta) + 4.0)
    };

    let s = if max <= 1e-6 { 0.0 } else { delta / max };
    let h_cv = ((h_deg / 2.0).round()).clamp(0.0, 180.0) as u8;
    let s_cv = (s * 255.0).round().clamp(0.0, 255.0) as u8;
    let v_cv = (max * 255.0).round().clamp(0.0, 255.0) as u8;
    [h_cv, s_cv, v_cv]
}

#[inline]
pub fn hsv_in_range(hsv: [u8; 3], min: [u8; 3], max: [u8; 3]) -> bool {
    let h_ok = if min[0] <= max[0] {
        hsv[0] >= min[0] && hsv[0] <= max[0]
    } else {
        hsv[0] >= min[0] || hsv[0] <= max[0]
    };
    h_ok && hsv[1] >= min[1] && hsv[1] <= max[1] && hsv[2] >= min[2] && hsv[2] <= max[2]
}

/// Evaluates whether the fraction of pixels inside `rect` matching `[hsv_min, hsv_max]` meets `min_coverage`.
pub fn evaluate_pixel_anchor(
    frame: &RgbaImage,
    rect: PixelRect,
    hsv_min: [u8; 3],
    hsv_max: [u8; 3],
    min_coverage: f32,
) -> (bool, f32) {
    if rect.w == 0 || rect.h == 0 || frame.width() == 0 || frame.height() == 0 {
        return (false, 0.0);
    }

    let x_end = (rect.x + rect.w).min(frame.width());
    let y_end = (rect.y + rect.h).min(frame.height());
    let mut total: u64 = 0;
    let mut matched: u64 = 0;

    for y in rect.y..y_end {
        for x in rect.x..x_end {
            let p = frame.get_pixel(x, y);
            let hsv = rgb_to_hsv(p[0], p[1], p[2]);
            if hsv_in_range(hsv, hsv_min, hsv_max) {
                matched += 1;
            }
            total += 1;
        }
    }

    if total == 0 {
        return (false, 0.0);
    }
    let coverage = matched as f32 / total as f32;
    (coverage >= min_coverage, coverage)
}

/// Applies an HSV mask over `rect`, producing a binarized, 2x upscaled high-contrast grayscale image for OCR.
/// Matching HUD text pixels become black (`0`) on a white (`255`) background for optimal WinRT OCR contrast.
pub fn apply_hsv_mask_binarized(
    frame: &RgbaImage,
    rect: PixelRect,
    hsv_min: [u8; 3],
    hsv_max: [u8; 3],
) -> GrayImage {
    let w = rect.w.max(1);
    let h = rect.h.max(1);
    let mut mask = GrayImage::from_pixel(w, h, Luma([255]));

    let x_end = (rect.x + rect.w).min(frame.width());
    let y_end = (rect.y + rect.h).min(frame.height());

    for y in rect.y..y_end {
        for x in rect.x..x_end {
            let p = frame.get_pixel(x, y);
            let hsv = rgb_to_hsv(p[0], p[1], p[2]);
            if hsv_in_range(hsv, hsv_min, hsv_max) {
                mask.put_pixel(x - rect.x, y - rect.y, Luma([0]));
            }
        }
    }

    image::imageops::resize(
        &mask,
        w.saturating_mul(2).max(16),
        h.saturating_mul(2).max(16),
        FilterType::CatmullRom,
    )
}
