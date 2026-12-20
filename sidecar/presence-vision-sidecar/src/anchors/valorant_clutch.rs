use image::RgbaImage;

use crate::hsv_mask::rgb_to_hsv;
use crate::protocol::AnchorMode;
use crate::roi::PixelRect;
use crate::wgc_capture::project_anchor_roi;

/// Normalized 10-slot top-bar portrait ROIs for 16:9 VALORANT HUD (5 allies left, 5 enemies right).
pub const VALORANT_ALLY_ROIS: [[f32; 4]; 5] = [
    [0.240, 0.015, 0.032, 0.055],
    [0.285, 0.015, 0.032, 0.055],
    [0.330, 0.015, 0.032, 0.055],
    [0.375, 0.015, 0.032, 0.055],
    [0.420, 0.015, 0.032, 0.055],
];

pub const VALORANT_ENEMY_ROIS: [[f32; 4]; 5] = [
    [0.548, 0.015, 0.032, 0.055],
    [0.593, 0.015, 0.032, 0.055],
    [0.638, 0.015, 0.032, 0.055],
    [0.683, 0.015, 0.032, 0.055],
    [0.728, 0.015, 0.032, 0.055],
];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PortraitStats {
    pub mean_saturation: f32,
    pub edge_variance: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClutchProbeResult {
    pub ally_alive: u8,
    pub enemy_alive: u8,
    pub is_clutch_candidate: bool,
}

/// Computes mean HSV saturation (`0..=255`) and gradient edge variance inside `rect`.
/// Combining saturation with edge variance handles both dark agents and highlighted portraits.
pub fn measure_portrait_stats(frame: &RgbaImage, rect: PixelRect) -> PortraitStats {
    let fw = frame.width();
    let fh = frame.height();
    let x1 = rect.x.saturating_add(rect.w).min(fw);
    let y1 = rect.y.saturating_add(rect.h).min(fh);
    if rect.x >= x1 || rect.y >= y1 {
        return PortraitStats {
            mean_saturation: 0.0,
            edge_variance: 0.0,
        };
    }

    let mut sat_sum = 0.0_f64;
    let mut grad_sum = 0.0_f64;
    let mut grad_sq_sum = 0.0_f64;
    let mut count = 0_u64;
    let mut grad_count = 0_u64;

    for y in rect.y..y1 {
        for x in rect.x..x1 {
            let p = frame.get_pixel(x, y);
            let hsv = rgb_to_hsv(p[0], p[1], p[2]);
            sat_sum += hsv[1] as f64;
            count += 1;

            if x + 1 < x1 && y + 1 < y1 {
                let lum = |px: &image::Rgba<u8>| {
                    0.299 * px[0] as f64 + 0.587 * px[1] as f64 + 0.114 * px[2] as f64
                };
                let c = lum(p);
                let gx = (lum(frame.get_pixel(x + 1, y)) - c).abs();
                let gy = (lum(frame.get_pixel(x, y + 1)) - c).abs();
                let g = gx + gy;
                grad_sum += g;
                grad_sq_sum += g * g;
                grad_count += 1;
            }
        }
    }

    let mean_sat = if count > 0 { (sat_sum / count as f64) as f32 } else { 0.0 };
    let edge_var = if grad_count > 1 {
        let mean_g = grad_sum / grad_count as f64;
        ((grad_sq_sum / grad_count as f64) - mean_g * mean_g).max(0.0) as f32
    } else {
        0.0
    };

    PortraitStats {
        mean_saturation: mean_sat,
        edge_variance: edge_var,
    }
}

/// Optional buy-phase baseline stores live portrait signatures to resist dark skins / grayscale tints.
pub fn is_portrait_alive(stats: PortraitStats, baseline: Option<PortraitStats>) -> bool {
    if let Some(base) = baseline {
        let sat_ratio = if base.mean_saturation > 1.0 {
            stats.mean_saturation / base.mean_saturation
        } else {
            1.0
        };
        let edge_ratio = if base.edge_variance > 1.0 {
            stats.edge_variance / base.edge_variance
        } else {
            1.0
        };
        return sat_ratio >= 0.45 && edge_ratio >= 0.35;
    }
    stats.mean_saturation >= 40.0 || stats.edge_variance >= 180.0
}

pub fn evaluate_valorant_clutch(
    frame: &RgbaImage,
    ally_rois: &[[f32; 4]; 5],
    enemy_rois: &[[f32; 4]; 5],
    baselines: Option<&[PortraitStats; 10]>,
    anchor_mode: AnchorMode,
) -> ClutchProbeResult {
    let fw = frame.width();
    let fh = frame.height();
    let mut ally_alive = 0_u8;
    let mut enemy_alive = 0_u8;

    for (i, roi) in ally_rois.iter().enumerate() {
        let rect = project_anchor_roi(*roi, anchor_mode, fw, fh);
        let stats = measure_portrait_stats(frame, rect);
        if is_portrait_alive(stats, baselines.map(|b| b[i])) {
            ally_alive += 1;
        }
    }

    for (i, roi) in enemy_rois.iter().enumerate() {
        let rect = project_anchor_roi(*roi, anchor_mode, fw, fh);
        let stats = measure_portrait_stats(frame, rect);
        if is_portrait_alive(stats, baselines.map(|b| b[5 + i])) {
            enemy_alive += 1;
        }
    }

    ClutchProbeResult {
        ally_alive,
        enemy_alive,
        is_clutch_candidate: ally_alive == 1 && enemy_alive >= 2,
    }
}
