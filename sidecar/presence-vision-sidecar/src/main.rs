use presence_vision_sidecar::capture::{
    capture_single_hwnd_frame, encode_png_bytes, is_foreground_window_matching,
};
use presence_vision_sidecar::pipeline::{evaluate_frame_rules, VisualRoiRule};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::Duration;

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum SidecarCommand {
    Start {
        #[serde(rename = "gameId")]
        game_id: String,
        #[serde(rename = "hwndTitleHint")]
        hwnd_title_hint: Option<String>,
        #[serde(rename = "pollIntervalMs")]
        poll_interval_ms: Option<u64>,
        #[serde(rename = "roiRules")]
        roi_rules: Vec<VisualRoiRule>,
    },
    Pause,
    Resume,
    GrabFrame {
        #[serde(rename = "hwndTitleHint")]
        hwnd_title_hint: Option<String>,
        #[serde(rename = "outputPath")]
        output_path: Option<String>,
    },
    Stop,
}

#[derive(Debug, Serialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum SidecarEvent<'a> {
    Ready {
        engine: &'a str,
        #[serde(rename = "ocrBackend")]
        ocr_backend: &'a str,
    },
    Detection {
        #[serde(rename = "gameId")]
        game_id: &'a str,
        #[serde(rename = "activityId")]
        activity_id: &'a str,
        slots: &'a HashMap<String, String>,
        confidence: f64,
        #[serde(rename = "roiId")]
        roi_id: &'a str,
    },
    Frame {
        width: u32,
        height: u32,
        path: Option<&'a str>,
        bytes: usize,
    },
    Heartbeat {
        paused: bool,
        ticks: u64,
    },
    Error {
        code: &'a str,
        message: &'a str,
    },
}

fn emit(ev: &SidecarEvent<'_>) {
    if let Ok(line) = serde_json::to_string(ev) {
        let stdout = io::stdout();
        let mut handle = stdout.lock();
        let _ = writeln!(handle, "{line}");
        let _ = handle.flush();
    }
}

fn main() {
    emit(&SidecarEvent::Ready {
        engine: "wgc-passive-v3",
        ocr_backend: "Windows.Media.Ocr",
    });

    let (tx, rx) = mpsc::channel::<SidecarCommand>();
    thread::spawn(move || {
        let stdin = io::stdin();
        for line in stdin.lock().lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            match serde_json::from_str::<SidecarCommand>(trimmed) {
                Ok(cmd) => {
                    let is_stop = matches!(cmd, SidecarCommand::Stop);
                    if tx.send(cmd).is_err() || is_stop {
                        break;
                    }
                }
                Err(err) => emit(&SidecarEvent::Error {
                    code: "INVALID_COMMAND",
                    message: &err.to_string(),
                }),
            }
        }
    });

    let mut active_game: Option<String> = None;
    let mut title_hint: Option<String> = None;
    let mut roi_rules: Vec<VisualRoiRule> = Vec::new();
    let mut previous_hashes: HashMap<String, u64> = HashMap::new();
    let mut poll_ms: u64 = 3500;
    let mut paused = true;
    let mut ticks: u64 = 0;

    loop {
        match rx.recv_timeout(Duration::from_millis(poll_ms)) {
            Ok(SidecarCommand::Start {
                game_id,
                hwnd_title_hint,
                poll_interval_ms,
                roi_rules: rules,
            }) => {
                active_game = Some(game_id);
                title_hint = hwnd_title_hint;
                roi_rules = rules;
                previous_hashes.clear();
                // Enforce strict 0.2 - 0.33 Hz ceiling (>= 3000 ms)
                poll_ms = poll_interval_ms.unwrap_or(3500).clamp(3000, 5000);
                paused = false;
            }
            Ok(SidecarCommand::Pause) => paused = true,
            Ok(SidecarCommand::Resume) => paused = false,
            Ok(SidecarCommand::GrabFrame {
                hwnd_title_hint,
                output_path,
            }) => match capture_single_hwnd_frame(hwnd_title_hint.as_deref().or(title_hint.as_deref())) {
                Ok(captured) => {
                    let png = encode_png_bytes(&captured.image).unwrap_or_default();
                    let saved_path = output_path.as_deref().filter(|p| !p.is_empty());
                    if let Some(dest) = saved_path {
                        let _ = std::fs::write(dest, &png);
                    }
                    emit(&SidecarEvent::Frame {
                        width: captured.image.width(),
                        height: captured.image.height(),
                        path: saved_path,
                        bytes: png.len(),
                    });
                }
                Err(msg) => emit(&SidecarEvent::Error {
                    code: "GRAB_FRAME_FAILED",
                    message: &msg,
                }),
            },
            Ok(SidecarCommand::Stop) => break,
            Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {
                ticks += 1;
                if paused || active_game.is_none() || !is_foreground_window_matching(title_hint.as_deref()) {
                    emit(&SidecarEvent::Heartbeat { paused: true, ticks });
                    continue;
                }
                if let Some(game_id) = active_game.as_deref() {
                    if let Ok(captured) = capture_single_hwnd_frame(title_hint.as_deref()) {
                        for m in evaluate_frame_rules(&captured.image, &roi_rules, &mut previous_hashes) {
                            emit(&SidecarEvent::Detection {
                                game_id,
                                activity_id: &m.activity_id,
                                slots: &m.slots,
                                confidence: m.confidence,
                                roi_id: &m.roi_id,
                            });
                        }
                    }
                }
                emit(&SidecarEvent::Heartbeat { paused: false, ticks });
            }
        }
    }
}
