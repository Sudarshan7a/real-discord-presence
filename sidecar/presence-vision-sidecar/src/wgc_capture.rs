use std::path::Path;

use crate::capture::{capture_single_hwnd_frame, CapturedFrame};
use crate::protocol::AnchorMode;
use crate::roi::PixelRect;

/// Projects normalized `[x, y, w, h]` (`0.0..=1.0`) coordinates using `AnchorMode`.
/// Handles 16:9, 16:10 (`2560x1600`), 21:9 (`3440x1440`), and 32:9 aspect ratios cleanly.
pub fn project_anchor_roi(
    roi: [f32; 4],
    mode: AnchorMode,
    frame_w: u32,
    frame_h: u32,
) -> PixelRect {
    if frame_w == 0 || frame_h == 0 {
        return PixelRect { x: 0, y: 0, w: 0, h: 0 };
    }

    let fw = frame_w as f32;
    let fh = frame_h as f32;
    let target_aspect = 16.0_f32 / 9.0_f32;
    let current_aspect = fw / fh;

    let (vx, vy, vw, vh) = match mode {
        AnchorMode::FullFrame => (0.0, 0.0, fw, fh),
        AnchorMode::Viewport16x9 => {
            if current_aspect > target_aspect + 0.01 {
                let virtual_w = fh * target_aspect;
                ((fw - virtual_w) * 0.5, 0.0, virtual_w, fh)
            } else if current_aspect < target_aspect - 0.01 {
                let virtual_h = fw / target_aspect;
                (0.0, (fh - virtual_h) * 0.5, fw, virtual_h)
            } else {
                (0.0, 0.0, fw, fh)
            }
        }
        AnchorMode::EdgeLeft => {
            let virtual_w = (fh * target_aspect).min(fw);
            (0.0, 0.0, virtual_w, fh)
        }
        AnchorMode::EdgeRight => {
            let virtual_w = (fh * target_aspect).min(fw);
            (fw - virtual_w, 0.0, virtual_w, fh)
        }
    };

    let raw_x = (vx + roi[0].clamp(0.0, 1.0) * vw).round().clamp(0.0, fw - 1.0) as u32;
    let raw_y = (vy + roi[1].clamp(0.0, 1.0) * vh).round().clamp(0.0, fh - 1.0) as u32;
    let max_w = frame_w.saturating_sub(raw_x).max(1);
    let max_h = frame_h.saturating_sub(raw_y).max(1);
    let raw_w = ((roi[2].clamp(0.005, 1.0) * vw).round() as u32).clamp(1, max_w);
    let raw_h = ((roi[3].clamp(0.005, 1.0) * vh).round() as u32).clamp(1, max_h);

    PixelRect {
        x: raw_x,
        y: raw_y,
        w: raw_w,
        h: raw_h,
    }
}

#[cfg(target_os = "windows")]
pub fn is_target_window_capturable(target_pid: Option<u32>, title_hint: Option<&str>) -> bool {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClientRect, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
    };

    unsafe {
        let hwnd: HWND = GetForegroundWindow();
        if hwnd.0.is_null() || IsIconic(hwnd).as_bool() {
            return false;
        }
        let mut rect = RECT::default();
        if GetClientRect(hwnd, &mut rect).is_err() || rect.right <= 0 || rect.bottom <= 0 {
            return false;
        }
        if let Some(expected_pid) = target_pid {
            let mut fg_pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut fg_pid));
            if fg_pid != 0 && fg_pid == expected_pid {
                return true;
            }
        }
        if let Some(hint) = title_hint {
            let mut buf = [0_u16; 256];
            let len = GetWindowTextW(hwnd, &mut buf);
            if len > 0 {
                let title = String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
                return title.contains(&hint.to_lowercase());
            }
            return false;
        }
        target_pid.is_none()
    }
}

#[cfg(not(target_os = "windows"))]
pub fn is_target_window_capturable(_target_pid: Option<u32>, _title_hint: Option<&str>) -> bool {
    false
}

pub fn capture_window_or_replay(
    title_hint: Option<&str>,
    replay_path: Option<&Path>,
) -> Result<CapturedFrame, String> {
    if let Some(path) = replay_path {
        return load_png_frame(path);
    }
    capture_single_hwnd_frame(title_hint)
}

pub fn load_png_frame(path: &Path) -> Result<CapturedFrame, String> {
    let img = image::open(path)
        .map_err(|e| format!("Failed to open replay PNG {}: {e}", path.display()))?
        .to_rgba8();
    Ok(CapturedFrame {
        image: img,
        backend: crate::capture::CaptureBackend::WindowsGraphicsCapture,
    })
}
