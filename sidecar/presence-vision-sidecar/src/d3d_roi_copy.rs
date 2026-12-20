use image::RgbaImage;

use crate::roi::PixelRect;

/// Reusable cropped strip read back from GPU VRAM into CPU RAM.
#[derive(Debug, Clone)]
pub struct RoiCrop {
    pub rect: PixelRect,
    pub image: RgbaImage,
}

#[cfg(target_os = "windows")]
pub struct StagingRoiReader {
    staging: Option<windows::Win32::Graphics::Direct3D11::ID3D11Texture2D>,
    staging_w: u32,
    staging_h: u32,
    staging_fmt: windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT,
}

#[cfg(target_os = "windows")]
impl Default for StagingRoiReader {
    fn default() -> Self {
        Self {
            staging: None,
            staging_w: 0,
            staging_h: 0,
            staging_fmt: windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_R8G8B8A8_UNORM,
        }
    }
}

#[cfg(target_os = "windows")]
impl StagingRoiReader {
    /// Copies only the requested `PixelRect` strips from `src_tex` using
    /// `ID3D11DeviceContext::CopySubresourceRegion` into a single reused
    /// `D3D11_USAGE_STAGING` texture (avoiding full-frame VRAM->RAM readbacks).
    pub fn copy_rois(
        &mut self,
        src_tex: &windows::Win32::Graphics::Direct3D11::ID3D11Texture2D,
        frame_w: u32,
        frame_h: u32,
        rects: &[PixelRect],
    ) -> Result<Vec<RoiCrop>, String> {
        use windows::Win32::Graphics::Direct3D11::{
            D3D11_BOX, D3D11_CPU_ACCESS_READ, D3D11_MAPPED_SUBRESOURCE, D3D11_MAP_READ,
            D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
        };
        use windows::Win32::Graphics::Dxgi::Common::DXGI_SAMPLE_DESC;

        if rects.is_empty() || frame_w == 0 || frame_h == 0 {
            return Ok(Vec::new());
        }

        let mut max_w = 1_u32;
        let mut max_h = 1_u32;
        for r in rects {
            let cw = r.w.min(frame_w.saturating_sub(r.x)).max(1);
            let ch = r.h.min(frame_h.saturating_sub(r.y)).max(1);
            max_w = max_w.max(cw);
            max_h = max_h.max(ch);
        }

        unsafe {
            let mut src_desc = D3D11_TEXTURE2D_DESC::default();
            src_tex.GetDesc(&mut src_desc);
            let device = src_tex
                .GetDevice()
                .map_err(|e| format!("ID3D11Texture2D::GetDevice failed: {e}"))?;
            let ctx = device
                .GetImmediateContext()
                .map_err(|e| format!("GetImmediateContext failed: {e}"))?;

            let need_realloc = self.staging.is_none()
                || self.staging_w < max_w
                || self.staging_h < max_h
                || self.staging_fmt != src_desc.Format;

            if need_realloc {
                let target_w = self.staging_w.max(max_w);
                let target_h = self.staging_h.max(max_h);
                let desc = D3D11_TEXTURE2D_DESC {
                    Width: target_w,
                    Height: target_h,
                    MipLevels: 1,
                    ArraySize: 1,
                    Format: src_desc.Format,
                    SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
                    Usage: D3D11_USAGE_STAGING,
                    BindFlags: 0,
                    CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                    MiscFlags: 0,
                };
                let mut tex = None;
                device
                    .CreateTexture2D(&desc, None, Some(&mut tex))
                    .map_err(|e| format!("CreateTexture2D staging failed: {e}"))?;
                self.staging = tex;
                self.staging_w = target_w;
                self.staging_h = target_h;
                self.staging_fmt = src_desc.Format;
            }

            let staging = self.staging.as_ref().ok_or("Staging texture unavailable")?;
            let mut out = Vec::with_capacity(rects.len());

            for r in rects {
                let rw = r.w.min(frame_w.saturating_sub(r.x));
                let rh = r.h.min(frame_h.saturating_sub(r.y));
                if rw == 0 || rh == 0 {
                    continue;
                }
                let src_box = D3D11_BOX {
                    left: r.x,
                    top: r.y,
                    front: 0,
                    right: r.x + rw,
                    bottom: r.y + rh,
                    back: 1,
                };
                ctx.CopySubresourceRegion(staging, 0, 0, 0, 0, src_tex, 0, Some(&src_box));

                let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
                ctx.Map(staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
                    .map_err(|e| format!("Staging Map failed: {e}"))?;

                let row_pitch = mapped.RowPitch as usize;
                let row_bytes = (rw as usize) * 4;
                let mut pixels = vec![0_u8; row_bytes * (rh as usize)];
                let src_ptr = mapped.pData as *const u8;
                for y in 0..(rh as usize) {
                    let src_slice = std::slice::from_raw_parts(src_ptr.add(y * row_pitch), row_bytes);
                    let dst_start = y * row_bytes;
                    pixels[dst_start..dst_start + row_bytes].copy_from_slice(src_slice);
                }
                ctx.Unmap(staging, 0);

                if let Some(img) = RgbaImage::from_raw(rw, rh, pixels) {
                    out.push(RoiCrop {
                        rect: PixelRect {
                            x: r.x,
                            y: r.y,
                            w: rw,
                            h: rh,
                        },
                        image: img,
                    });
                }
            }

            Ok(out)
        }
    }
}

/// Computes the byte savings ratio of copying ROI strips vs the entire frame.
pub fn roi_bandwidth_ratio(frame_w: u32, frame_h: u32, rects: &[PixelRect]) -> f64 {
    let total = (frame_w as f64) * (frame_h as f64);
    if total <= 0.0 {
        return 0.0;
    }
    let roi_area: f64 = rects.iter().map(|r| (r.w as f64) * (r.h as f64)).sum();
    (roi_area / total).clamp(0.0, 1.0)
}
