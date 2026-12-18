use std::collections::HashMap;

/// Strictly allowlisted official read-only named shared-memory targets.
pub const ALLOWED_SHM_NAMES: &[&str] = &[
    "Local\\IRSDKMemMapFileName",
    "MumbleLink",
    "acpmf_physics",
    "acpmf_graphics",
    "acpmf_static",
];

pub fn is_allowlisted_shm(name: &str) -> bool {
    ALLOWED_SHM_NAMES.contains(&name)
}

#[cfg(target_os = "windows")]
pub fn read_allowlisted_shm(name: &str) -> Result<HashMap<String, String>, String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Memory::{
        MapViewOfFile, OpenFileMappingW, UnmapViewOfFile, FILE_MAP_READ,
    };

    if !is_allowlisted_shm(name) {
        return Err(format!("SHM target '{name}' is not in the V4 official SDK allowlist"));
    }

    let wide: Vec<u16> = OsStr::new(name).encode_wide().chain(std::iter::once(0)).collect();
    unsafe {
        let handle = OpenFileMappingW(FILE_MAP_READ.0, false, PCWSTR(wide.as_ptr()))
            .map_err(|e| format!("OpenFileMappingW({name}) unavailable: {e}"))?;
        let view = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 256);
        if view.Value.is_null() {
            let _ = CloseHandle(handle);
            return Err(format!("MapViewOfFile({name}) returned null"));
        }

        let bytes = std::slice::from_raw_parts(view.Value as *const u8, 256);
        let fields = parse_shm_header(name, bytes);
        let _ = UnmapViewOfFile(view);
        let _ = CloseHandle(handle);
        Ok(fields)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn read_allowlisted_shm(name: &str) -> Result<HashMap<String, String>, String> {
    if !is_allowlisted_shm(name) {
        return Err(format!("SHM target '{name}' is not in the V4 official SDK allowlist"));
    }
    Err("Official SHM reader is only active on Windows hosts".to_string())
}

pub fn parse_shm_header(name: &str, bytes: &[u8]) -> HashMap<String, String> {
    let mut out = HashMap::new();
    out.insert("shmName".to_string(), name.to_string());

    if name == "MumbleLink" && bytes.len() >= 12 {
        let ui_version = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
        let ui_tick = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]);
        out.insert("uiVersion".to_string(), ui_version.to_string());
        out.insert("uiTick".to_string(), ui_tick.to_string());
    } else if name == "Local\\IRSDKMemMapFileName" && bytes.len() >= 16 {
        let ver = i32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
        let status = i32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]);
        let tick_rate = i32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);
        out.insert("irsdkVer".to_string(), ver.to_string());
        out.insert("status".to_string(), status.to_string());
        out.insert("tickRate".to_string(), tick_rate.to_string());
    } else if (name == "acpmf_physics" || name == "acpmf_graphics" || name == "acpmf_static")
        && bytes.len() >= 12
    {
        let packet_id = i32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
        out.insert("packetId".to_string(), packet_id.to_string());
    }
    out
}
