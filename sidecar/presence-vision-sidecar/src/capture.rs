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
