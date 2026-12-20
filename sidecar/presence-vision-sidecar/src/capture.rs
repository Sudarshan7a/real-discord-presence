use image::RgbaImage;
use std::io::Cursor;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaptureBackend {
    WindowsGraphicsCapture,
    DxgiDesktopDuplicationFallback,
}

#[derive(Debug, Clone)]
pub struct CapturedFrame {
    pub image: RgbaImage,
    pub backend: CaptureBackend,
}

#[cfg(target_os = "windows")]
pub fn is_foreground_window_matching(title_hint: Option<&str>) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW, IsIconic};

    unsafe {
        let hwnd: HWND = GetForegroundWindow();
        if hwnd.0.is_null() || IsIconic(hwnd).as_bool() {
            return false;
        }
        let Some(hint) = title_hint else {
            return true;
        };
        let mut buf = [0_u16; 256];
        let len = GetWindowTextW(hwnd, &mut buf);
        if len <= 0 {
            return false;
        }
        let title = String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
        title.contains(&hint.to_lowercase())
    }
}

#[cfg(not(target_os = "windows"))]
pub fn is_foreground_window_matching(_title_hint: Option<&str>) -> bool {
    false
}

#[cfg(target_os = "windows")]
pub fn capture_single_hwnd_frame(title_hint: Option<&str>) -> Result<CapturedFrame, String> {
    use std::sync::{Arc, Mutex};
    use windows_capture::{
        capture::{Context, GraphicsCaptureApiHandler},
        frame::Frame,
        graphics_capture_api::InternalCaptureControl,
        settings::{
            ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
            MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
        },
        window::Window,
    };

    struct SingleShot {
        out: Arc<Mutex<Option<RgbaImage>>>,
    }

    impl GraphicsCaptureApiHandler for SingleShot {
        type Flags = Arc<Mutex<Option<RgbaImage>>>;
        type Error = String;

        fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
            Ok(Self { out: ctx.flags })
        }

        fn on_frame_arrived(
            &mut self,
            frame: &mut Frame,
            capture_control: InternalCaptureControl,
        ) -> Result<(), Self::Error> {
            let mut buffer = frame.buffer().map_err(|e| format!("WGC buffer error: {e}"))?;
            let w = buffer.width();
            let h = buffer.height();
            let raw = buffer
                .as_nopadding_buffer()
                .map_err(|e| format!("WGC copy error: {e}"))?
                .to_vec();
            if let Some(img) = RgbaImage::from_raw(w, h, raw) {
                if let Ok(mut guard) = self.out.lock() {
                    *guard = Some(img);
                }
            }
            capture_control.stop();
            Ok(())
        }
    }

    let window = if let Some(hint) = title_hint {
        Window::from_contains_name(hint).map_err(|e| format!("Window lookup failed: {e}"))?
    } else {
        Window::foreground().map_err(|e| format!("Foreground window unavailable: {e}"))?
    };

    let shared = Arc::new(Mutex::new(None));
    let settings = Settings::new(
        window,
        CursorCaptureSettings::WithoutCursor,
        DrawBorderSettings::WithoutBorder,
        SecondaryWindowSettings::Default,
        MinimumUpdateIntervalSettings::Default,
        DirtyRegionSettings::Default,
        ColorFormat::Rgba8,
        shared.clone(),
    );

    SingleShot::start(settings).map_err(|e| format!("WGC capture failed: {e}"))?;
    let guard = shared.lock().map_err(|_| "Capture mutex poisoned".to_string())?;
    match guard.as_ref() {
        Some(img) => Ok(CapturedFrame {
            image: img.clone(),
            backend: CaptureBackend::WindowsGraphicsCapture,
        }),
        None => Err("DXGI/WGC returned empty frame (check Borderless Windowed mode)".to_string()),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn capture_single_hwnd_frame(_title_hint: Option<&str>) -> Result<CapturedFrame, String> {
    Err("Passive WGC capture is only supported on Windows hosts".to_string())
}

pub fn encode_png_bytes(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| format!("PNG encode error: {e}"))?;
    Ok(buf.into_inner())
}

/// Captures only normalized ROI strips via `CopySubresourceRegion` into a reused
/// `D3D11_USAGE_STAGING` texture, projecting each normalized rect against the actual
/// captured frame dimensions (handles 1080p/1440p/4K/16:10/21:9 with zero full-frame readback).
#[cfg(target_os = "windows")]
pub fn capture_hwnd_roi_strips(
    title_hint: Option<&str>,
    specs: &[([f32; 4], crate::protocol::AnchorMode)],
    staging: &mut crate::d3d_roi_copy::StagingRoiReader,
) -> Result<(u32, u32, Vec<crate::d3d_roi_copy::RoiCrop>), String> {
    use std::sync::{Arc, Mutex};
    use windows_capture::{
        capture::{Context, GraphicsCaptureApiHandler},
        frame::Frame,
        graphics_capture_api::InternalCaptureControl,
        settings::{
            ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
            MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
        },
        window::Window,
    };

    type OutState = (u32, u32, Vec<crate::d3d_roi_copy::RoiCrop>);

    struct RoiShot {
        specs: Vec<([f32; 4], crate::protocol::AnchorMode)>,
        staging: Arc<Mutex<Option<crate::d3d_roi_copy::StagingRoiReader>>>,
        out: Arc<Mutex<Option<OutState>>>,
        err: Arc<Mutex<Option<String>>>,
    }

    impl GraphicsCaptureApiHandler for RoiShot {
        type Flags = (
            Vec<([f32; 4], crate::protocol::AnchorMode)>,
            Arc<Mutex<Option<crate::d3d_roi_copy::StagingRoiReader>>>,
            Arc<Mutex<Option<OutState>>>,
            Arc<Mutex<Option<String>>>,
        );
        type Error = String;

        fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
            Ok(Self {
                specs: ctx.flags.0,
                staging: ctx.flags.1,
                out: ctx.flags.2,
                err: ctx.flags.3,
            })
        }

        fn on_frame_arrived(
            &mut self,
            frame: &mut Frame,
            capture_control: InternalCaptureControl,
        ) -> Result<(), Self::Error> {
            let fw = frame.width();
            let fh = frame.height();
            let rects: Vec<crate::roi::PixelRect> = self
                .specs
                .iter()
                .map(|&(roi, mode)| crate::wgc_capture::project_anchor_roi(roi, mode, fw, fh))
                .collect();
            let res = if let Ok(mut guard) = self.staging.lock() {
                if let Some(reader) = guard.as_mut() {
                    let raw_tex = unsafe { frame.as_raw_texture() };
                    reader.copy_rois(raw_tex, fw, fh, &rects)
                } else {
                    Err("Staging reader missing".to_string())
                }
            } else {
                Err("Staging mutex poisoned".to_string())
            };
            match res {
                Ok(crops) => {
                    if let Ok(mut out_guard) = self.out.lock() {
                        *out_guard = Some((fw, fh, crops));
                    }
                }
                Err(msg) => {
                    if let Ok(mut err_guard) = self.err.lock() {
                        *err_guard = Some(msg);
                    }
                }
            }
            capture_control.stop();
            Ok(())
        }
    }

    let window = if let Some(hint) = title_hint {
        Window::from_contains_name(hint).map_err(|e| format!("Window lookup failed: {e}"))?
    } else {
        Window::foreground().map_err(|e| format!("Foreground window unavailable: {e}"))?
    };

    let taken = std::mem::take(staging);
    let staging_slot = Arc::new(Mutex::new(Some(taken)));
    let out_slot = Arc::new(Mutex::new(None));
    let err_slot = Arc::new(Mutex::new(None));

    let settings = Settings::new(
        window,
        CursorCaptureSettings::WithoutCursor,
        DrawBorderSettings::WithoutBorder,
        SecondaryWindowSettings::Default,
        MinimumUpdateIntervalSettings::Default,
        DirtyRegionSettings::Default,
        ColorFormat::Rgba8,
        (specs.to_vec(), staging_slot.clone(), out_slot.clone(), err_slot.clone()),
    );

    let start_res = RoiShot::start(settings);
    if let Ok(mut guard) = staging_slot.lock() {
        if let Some(reused) = guard.take() {
            *staging = reused;
        }
    }
    start_res.map_err(|e| format!("WGC ROI capture failed: {e}"))?;
    if let Ok(mut eg) = err_slot.lock() {
        if let Some(msg) = eg.take() {
            return Err(msg);
        }
    }
    let mut og = out_slot.lock().map_err(|_| "ROI output mutex poisoned".to_string())?;
    og.take().ok_or_else(|| "WGC ROI capture returned empty frame".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn capture_hwnd_roi_strips(
    _title_hint: Option<&str>,
    _specs: &[([f32; 4], crate::protocol::AnchorMode)],
    _staging: &mut crate::d3d_roi_copy::StagingRoiReader,
) -> Result<(u32, u32, Vec<crate::d3d_roi_copy::RoiCrop>), String> {
    Err("Passive WGC ROI capture is only supported on Windows hosts".to_string())
}
