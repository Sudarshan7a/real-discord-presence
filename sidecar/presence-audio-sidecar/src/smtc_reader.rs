use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtcMediaSnapshot {
    pub title: String,
    pub artist: String,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub playback_status: String,
}

/// Zero-OAuth Windows SMTC now-playing reader via `GlobalSystemMediaTransportControlsSessionManager`.
#[cfg(target_os = "windows")]
pub fn read_current_media() -> Result<Option<SmtcMediaSnapshot>, String> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| format!("SMTC RequestAsync failed: {e}"))?
        .get()
        .map_err(|e| format!("SMTC session manager unavailable: {e}"))?;

    let Ok(session) = mgr.GetCurrentSession() else {
        return Ok(None);
    };

    let props = session
        .TryGetMediaPropertiesAsync()
        .map_err(|e| format!("SMTC TryGetMediaPropertiesAsync failed: {e}"))?
        .get()
        .map_err(|e| format!("SMTC media props unavailable: {e}"))?;

    let title = props.Title().map(|s| s.to_string_lossy()).unwrap_or_default();
    let artist = props.Artist().map(|s| s.to_string_lossy()).unwrap_or_default();
    if title.trim().is_empty() && artist.trim().is_empty() {
        return Ok(None);
    }

    let (position_ms, duration_ms) = session
        .GetTimelineProperties()
        .map(|tl| {
            let pos = tl.Position().map(|t| t.Duration / 10_000).unwrap_or(0);
            let end = tl.EndTime().map(|t| t.Duration / 10_000).unwrap_or(0);
            (pos.max(0), end.max(0))
        })
        .unwrap_or((0, 0));

    let playback_status = session
        .GetPlaybackInfo()
        .and_then(|info| info.PlaybackStatus())
        .map(|st| match st {
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing => "playing",
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused => "paused",
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped => "stopped",
            _ => "other",
        })
        .unwrap_or("unknown")
        .to_string();

    Ok(Some(SmtcMediaSnapshot {
        title,
        artist,
        position_ms,
        duration_ms,
        playback_status,
    }))
}

#[cfg(not(target_os = "windows"))]
pub fn read_current_media() -> Result<Option<SmtcMediaSnapshot>, String> {
    Ok(None)
}
