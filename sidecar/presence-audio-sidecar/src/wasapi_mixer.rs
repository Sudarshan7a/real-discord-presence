use std::collections::HashMap;

/// Parses the lowercase executable basename from a Windows WASAPI session identifier.
/// Example: `{0.0...}.\\Device\\HarddiskVolume3\\...\\Discord.exe%b{guid}` -> `Some("discord.exe")`.
pub fn extract_exe_basename_from_session_id(session_id: &str) -> Option<String> {
    let trimmed = session_id.trim();
    if trimmed.is_empty() {
        return None;
    }
    let after_pipe = trimmed.split_once('|').map(|(_, rhs)| rhs).unwrap_or(trimmed);
    let before_sep = after_pipe.split('%').next().unwrap_or(after_pipe);
    let base = before_sep.rsplit(['\\', '/']).next()?.trim();
    let lower = base.to_ascii_lowercase();
    if lower.ends_with(".exe") && lower.len() > 4 {
        Some(lower)
    } else {
        None
    }
}

/// Computes linear volume interpolation for a smooth duck/restore ramp.
pub fn interpolate_volume(from: f32, to: f32, progress: f32) -> f32 {
    let t = progress.clamp(0.0, 1.0);
    (from + (to - from) * t).clamp(0.0, 1.0)
}

#[derive(Debug, Default)]
pub struct VolumeSnapshots {
    saved_by_session_id: HashMap<String, f32>,
}

impl VolumeSnapshots {
    pub fn record_once(&mut self, session_id: &str, original_volume: f32) -> f32 {
        *self
            .saved_by_session_id
            .entry(session_id.to_string())
            .or_insert_with(|| original_volume.clamp(0.0, 1.0))
    }

    pub fn get(&self, session_id: &str) -> Option<f32> {
        self.saved_by_session_id.get(session_id).copied()
    }

    pub fn drain_all(&mut self) -> HashMap<String, f32> {
        std::mem::take(&mut self.saved_by_session_id)
    }
}

#[cfg(target_os = "windows")]
mod win {
    use super::{extract_exe_basename_from_session_id, interpolate_volume, VolumeSnapshots};
    use std::collections::HashMap;
    use std::thread;
    use std::time::{Duration, Instant};
    use windows::core::Interface;
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    struct SessionHandle {
        session_id: String,
        exe_name: String,
        volume: ISimpleAudioVolume,
    }

    /// Zero-`OpenProcess` WASAPI mixer. Matches processes strictly via
    /// `IAudioSessionControl2::GetSessionIdentifier()` basename parsing and restores
    /// every snapshotted session volume on explicit restore or RAII `Drop`.
    pub struct WasapiMixer {
        com_ready: bool,
        snapshots: VolumeSnapshots,
    }

    impl Default for WasapiMixer {
        fn default() -> Self {
            Self::new()
        }
    }

    impl WasapiMixer {
        pub fn new() -> Self {
            let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            Self {
                com_ready: hr.is_ok(),
                snapshots: VolumeSnapshots::default(),
            }
        }

        fn enumerate_sessions(&self) -> Result<Vec<SessionHandle>, String> {
            unsafe {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                        .map_err(|e| format!("MMDeviceEnumerator failed: {e}"))?;
                let device = enumerator
                    .GetDefaultAudioEndpoint(eRender, eMultimedia)
                    .map_err(|e| format!("GetDefaultAudioEndpoint failed: {e}"))?;
                let manager: IAudioSessionManager2 = device
                    .Activate(CLSCTX_ALL, None)
                    .map_err(|e| format!("Activate IAudioSessionManager2 failed: {e}"))?;
                let list = manager
                    .GetSessionEnumerator()
                    .map_err(|e| format!("GetSessionEnumerator failed: {e}"))?;
                let count = list.GetCount().map_err(|e| format!("GetCount failed: {e}"))?;

                let mut out = Vec::new();
                for i in 0..count {
                    let Ok(ctrl) = list.GetSession(i) else { continue };
                    let Ok(ctrl2): Result<IAudioSessionControl2, _> = ctrl.cast() else {
                        continue;
                    };
                    let Ok(pwstr) = ctrl2.GetSessionIdentifier() else {
                        continue;
                    };
                    let raw_id = pwstr.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(pwstr.0 as *const _));

                    let Some(exe_name) = extract_exe_basename_from_session_id(&raw_id) else {
                        continue;
                    };
                    let Ok(volume): Result<ISimpleAudioVolume, _> = ctrl.cast() else {
                        continue;
                    };
                    out.push(SessionHandle {
                        session_id: raw_id,
                        exe_name,
                        volume,
                    });
                }
                Ok(out)
            }
        }

        /// Ducks matching executable sessions relatively (`snapshot * scale`) with a smooth ramp.
        pub fn duck_targets(&mut self, targets: &HashMap<String, f32>, ramp_ms: u64) -> Result<usize, String> {
            let sessions = self.enumerate_sessions()?;
            let mut plan: Vec<(ISimpleAudioVolume, f32, f32)> = Vec::new();

            for s in sessions {
                let Some(&scale) = targets.get(&s.exe_name) else {
                    continue;
                };
                let current = unsafe {
                    s.volume.GetMasterVolume().unwrap_or(1.0).clamp(0.0, 1.0)
                };
                let baseline = self.snapshots.record_once(&s.session_id, current);
                let target_vol = (baseline * scale.clamp(0.0, 1.0)).clamp(0.0, 1.0);
                plan.push((s.volume, current, target_vol));
            }

            let touched = plan.len();
            Self::run_ramp(&plan, ramp_ms);
            Ok(touched)
        }

        /// Restores specific executable targets to their pre-duck snapshot with a smooth ramp.
        pub fn restore_targets(&mut self, exes: &[String], ramp_ms: u64) -> Result<usize, String> {
            let lowered: Vec<String> = exes.iter().map(|e| e.to_ascii_lowercase()).collect();
            let sessions = self.enumerate_sessions()?;
            let mut plan: Vec<(ISimpleAudioVolume, f32, f32)> = Vec::new();
            let mut restored_ids = Vec::new();

            for s in sessions {
                if !lowered.contains(&s.exe_name) {
                    continue;
                }
                let Some(orig) = self.snapshots.get(&s.session_id) else {
                    continue;
                };
                let current = unsafe { s.volume.GetMasterVolume().unwrap_or(orig).clamp(0.0, 1.0) };
                plan.push((s.volume, current, orig));
                restored_ids.push(s.session_id);
            }

            let touched = plan.len();
            Self::run_ramp(&plan, ramp_ms);
            for id in restored_ids {
                self.snapshots.saved_by_session_id.remove(&id);
            }
            Ok(touched)
        }

        /// Immediately restores every snapshotted session volume (safe for EOF / shutdown).
        pub fn restore_all(&mut self, ramp_ms: u64) -> usize {
            let saved = self.snapshots.drain_all();
            if saved.is_empty() {
                return 0;
            }
            let Ok(sessions) = self.enumerate_sessions() else {
                return 0;
            };
            let mut plan = Vec::new();
            for s in sessions {
                if let Some(&orig) = saved.get(&s.session_id) {
                    let current = unsafe { s.volume.GetMasterVolume().unwrap_or(orig).clamp(0.0, 1.0) };
                    plan.push((s.volume, current, orig));
                }
            }
            let count = plan.len();
            Self::run_ramp(&plan, ramp_ms);
            count
        }

        fn run_ramp(plan: &[(ISimpleAudioVolume, f32, f32)], ramp_ms: u64) {
            if plan.is_empty() {
                return;
            }
            if ramp_ms == 0 {
                for (vol, _, to) in plan {
                    unsafe {
                        let _ = vol.SetMasterVolume(*to, std::ptr::null());
                    }
                }
                return;
            }

            let start = Instant::now();
            let total = Duration::from_millis(ramp_ms);
            loop {
                let elapsed = start.elapsed();
                let progress = (elapsed.as_secs_f32() / total.as_secs_f32()).clamp(0.0, 1.0);
                for (vol, from, to) in plan {
                    let next = interpolate_volume(*from, *to, progress);
                    unsafe {
                        let _ = vol.SetMasterVolume(next, std::ptr::null());
                    }
                }
                if elapsed >= total {
                    break;
                }
                thread::sleep(Duration::from_millis(16));
            }
        }
    }

    impl Drop for WasapiMixer {
        fn drop(&mut self) {
            let _ = self.restore_all(0);
            if self.com_ready {
                unsafe {
                    CoUninitialize();
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub use win::WasapiMixer;

#[cfg(not(target_os = "windows"))]
#[derive(Default)]
pub struct WasapiMixer {
    snapshots: VolumeSnapshots,
}

#[cfg(not(target_os = "windows"))]
impl WasapiMixer {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn duck_targets(&mut self, _targets: &HashMap<String, f32>, _ramp_ms: u64) -> Result<usize, String> {
        Ok(0)
    }
    pub fn restore_targets(&mut self, _exes: &[String], _ramp_ms: u64) -> Result<usize, String> {
        Ok(0)
    }
    pub fn restore_all(&mut self, _ramp_ms: u64) -> usize {
        self.snapshots.drain_all().len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_wasapi_session_identifier_basenames() {
        let discord = r"{0.0.0.00000000}.{12345678-1234-1234-1234-1234567890ab}|\Device\HarddiskVolume3\Users\Player\AppData\Local\Discord\app-1.0.9163\Discord.exe%b{00000000-0000-0000-0000-000000000000}";
        assert_eq!(extract_exe_basename_from_session_id(discord).as_deref(), Some("discord.exe"));

        let spotify = r"{0.0.0.00000000}.{abcd}|\Device\HarddiskVolume4\Program Files\Spotify\Spotify.exe%b{123}";
        assert_eq!(extract_exe_basename_from_session_id(spotify).as_deref(), Some("spotify.exe"));

        assert_eq!(extract_exe_basename_from_session_id("{0.0.0.0}|#%b{0000}"), None);
        assert_eq!(extract_exe_basename_from_session_id(""), None);
    }

    #[test]
    fn preserves_initial_snapshot_and_interpolates_ramp() {
        let mut snaps = VolumeSnapshots::default();
        assert!((snaps.record_once("discord-1", 0.8) - 0.8).abs() < 1e-5);
        // Second duck must not overwrite original baseline.
        assert!((snaps.record_once("discord-1", 0.16) - 0.8).abs() < 1e-5);
        assert!((interpolate_volume(0.8, 0.16, 0.5) - 0.48).abs() < 1e-5);
        assert!((interpolate_volume(0.8, 0.16, 1.5) - 0.16).abs() < 1e-5);
        assert_eq!(snaps.drain_all().len(), 1);
        assert!(snaps.drain_all().is_empty());
    }
}
