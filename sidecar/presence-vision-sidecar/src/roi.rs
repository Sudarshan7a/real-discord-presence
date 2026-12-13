use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LayoutAnchor {
    ScreenEdge,
    Virtual16x9,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
pub struct NormalizedRect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PixelRect {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

/// Projects normalized `[0..1]` ROI coordinates into framebuffer pixels.
///
/// - `ScreenEdge`: maps directly against `[frame_w, frame_h]` so edge HUD elements track corners across 16:9, 16:10, 21:9, and 32:9 screens.
/// - `Virtual16x9`: centers an embedded `16:9` safe viewport inside ultrawide frames (`21:9`, `32:9`) or pillarboxes/letterboxes non-16:9 aspect ratios cleanly.
pub fn project_roi(
    rect: NormalizedRect,
    anchor: LayoutAnchor,
    frame_w: u32,
    frame_h: u32,
) -> PixelRect {
    if frame_w == 0 || frame_h == 0 {
        return PixelRect { x: 0, y: 0, w: 0, h: 0 };
    }

    let fw = frame_w as f32;
    let fh = frame_h as f32;

    let (vx, vy, vw, vh) = match anchor {
        LayoutAnchor::ScreenEdge => (0.0, 0.0, fw, fh),
        LayoutAnchor::Virtual16x9 => {
            let target_aspect = 16.0_f32 / 9.0_f32;
            let current_aspect = fw / fh;
            if current_aspect > target_aspect + 0.01 {
                let virtual_w = fh * target_aspect;
                let offset_x = (fw - virtual_w) * 0.5;
                (offset_x, 0.0, virtual_w, fh)
            } else if current_aspect < target_aspect - 0.01 {
                let virtual_h = fw / target_aspect;
                let offset_y = (fh - virtual_h) * 0.5;
                (0.0, offset_y, fw, virtual_h)
            } else {
                (0.0, 0.0, fw, fh)
            }
        }
    };

    let raw_x = (vx + rect.x.clamp(0.0, 1.0) * vw).round().clamp(0.0, fw - 1.0) as u32;
    let raw_y = (vy + rect.y.clamp(0.0, 1.0) * vh).round().clamp(0.0, fh - 1.0) as u32;
    let max_w = frame_w.saturating_sub(raw_x).max(1);
    let max_h = frame_h.saturating_sub(raw_y).max(1);
    let raw_w = ((rect.w.clamp(0.01, 1.0) * vw).round() as u32).clamp(1, max_w);
    let raw_h = ((rect.h.clamp(0.01, 1.0) * vh).round() as u32).clamp(1, max_h);

    PixelRect {
        x: raw_x,
        y: raw_y,
        w: raw_w,
        h: raw_h,
    }
}

/// Applies adaptive vertical-drift tolerance around a base pixel ROI without exceeding screen bounds.
pub fn expand_vertical_drift(base: PixelRect, frame_h: u32, drift_ratio: f32) -> PixelRect {
    if frame_h == 0 {
        return base;
    }
    let pad = ((frame_h as f32) * drift_ratio.clamp(0.0, 0.05)).round() as u32;
    let new_y = base.y.saturating_sub(pad);
    let bottom = (base.y + base.h + pad).min(frame_h);
    PixelRect {
        x: base.x,
        y: new_y,
        w: base.w,
        h: bottom.saturating_sub(new_y).max(1),
    }
}
