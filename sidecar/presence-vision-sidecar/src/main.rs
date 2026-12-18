use presence_vision_sidecar::capture::{capture_single_hwnd_frame, encode_png_bytes, is_foreground_window_matching};
use presence_vision_sidecar::emblem_matcher::match_emblem_crop;
use presence_vision_sidecar::hsv_mask::evaluate_pixel_anchor;
use presence_vision_sidecar::ocr_burst::BurstOcrState;
use presence_vision_sidecar::official_shm::read_allowlisted_shm;
use presence_vision_sidecar::pipeline::{evaluate_frame_rules, VisualRoiRule};
use presence_vision_sidecar::protocol::{
    EmblemHit, EmblemProbeSpec, IncomingCommand, OcrRegionSpec, OutgoingEvent, PixelAnchorSpec,
};
use presence_vision_sidecar::wgc_capture::{
    is_target_window_capturable, load_png_frame, project_anchor_roi,
};
use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn emit(ev: &OutgoingEvent<'_>) {
    if let Ok(line) = serde_json::to_string(ev) {
        let stdout = io::stdout();
        let mut handle = stdout.lock();
        let _ = writeln!(handle, "{line}");
        let _ = handle.flush();
    }
}

#[derive(Default)]
struct V2Profile {
    pack_id: String,
    target_pid: Option<u32>,
    title_hint: Option<String>,
    anchors: Vec<PixelAnchorSpec>,
    ocr_regions: Vec<OcrRegionSpec>,
    emblem_probes: Vec<EmblemProbeSpec>,
    shm_targets: Vec<String>,
    burst_ocr: BurstOcrState,
}

fn eval_v2_frame(frame: &image::RgbaImage, profile: &mut V2Profile) {
    let fw = frame.width();
    let fh = frame.height();
    let mut anchors_out = HashMap::new();
    for a in &profile.anchors {
        let rect = project_anchor_roi(a.roi, a.anchor_mode, fw, fh);
        let (hit, _) = evaluate_pixel_anchor(frame, rect, a.hsv_range[0], a.hsv_range[1], a.min_coverage);
        anchors_out.insert(a.id.clone(), hit);
    }

    let ts = now_ms();
    let ocr_out = profile.burst_ocr.evaluate_burst_winrt(frame, &profile.ocr_regions, &anchors_out, ts);

    let mut emblems_out: HashMap<String, EmblemHit> = HashMap::new();
    for probe in &profile.emblem_probes {
        if let Some(templates) = probe.templates.as_deref() {
            let rect = project_anchor_roi(probe.roi, probe.anchor_mode, fw, fh);
            if let Some(hit) = match_emblem_crop(frame, rect, templates, probe.min_score) {
                emblems_out.insert(probe.id.clone(), hit);
            }
        }
    }

    emit(&OutgoingEvent::VisionTick {
        v: 2,
        pack_id: &profile.pack_id,
        ts_ms: ts,
        frame_width: fw,
        frame_height: fh,
        anchors: &anchors_out,
        ocr: &ocr_out,
        emblems: &emblems_out,
    });
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(idx) = args.iter().position(|a| a == "--replay-frame") {
        let Some(png_arg) = args.get(idx + 1) else {
            emit(&OutgoingEvent::Error { code: "MISSING_ARG", message: "--replay-frame requires PNG path" });
            std::process::exit(2);
        };
        let mut profile = V2Profile { pack_id: "replay".to_string(), ..Default::default() };
        if let Some(p_idx) = args.iter().position(|a| a == "--profile") {
            if let Some(prof_path) = args.get(p_idx + 1) {
                if let Ok(raw) = std::fs::read_to_string(prof_path) {
                    if let Ok(IncomingCommand::ConfigureProfile { pack_id, anchors, ocr_regions, emblem_probes, .. }) = serde_json::from_str(&raw) {
                        profile.pack_id = pack_id;
                        profile.anchors = anchors;
                        profile.ocr_regions = ocr_regions;
                        profile.emblem_probes = emblem_probes;
                    }
                }
            }
        }
        match load_png_frame(&PathBuf::from(png_arg)) {
            Ok(cap) => {
                eval_v2_frame(&cap.image, &mut profile);
                return;
            }
            Err(err) => {
                emit(&OutgoingEvent::Error { code: "REPLAY_FAILED", message: &err });
                std::process::exit(1);
            }
        }
    }

    emit(&OutgoingEvent::Ready { v: 2, engine: "wgc-passive-v4", ocr_backend: "Windows.Media.Ocr" });

    let (tx, rx) = mpsc::channel::<IncomingCommand>();
    thread::spawn(move || {
        let stdin = io::stdin();
        for line in stdin.lock().lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() { continue; }
            match serde_json::from_str::<IncomingCommand>(trimmed) {
                Ok(cmd) => {
                    let is_stop = matches!(cmd, IncomingCommand::Stop);
                    if tx.send(cmd).is_err() || is_stop { break; }
                }
                Err(err) => emit(&OutgoingEvent::Error { code: "INVALID_COMMAND", message: &err.to_string() }),
            }
        }
    });

    let mut v2_profile: Option<V2Profile> = None;
    let mut active_game: Option<String> = None;
    let mut title_hint: Option<String> = None;
    let mut roi_rules: Vec<VisualRoiRule> = Vec::new();
    let mut previous_hashes: HashMap<String, u64> = HashMap::new();
    let mut poll_ms: u64 = 1000;
    let mut paused = true;
    let mut ticks: u64 = 0;

    loop {
        match rx.recv_timeout(Duration::from_millis(poll_ms)) {
            Ok(IncomingCommand::ConfigureProfile { pack_id, target_pid, hwnd_title_hint, poll_hz, anchors, ocr_regions, emblem_probes, shm_targets, .. }) => {
                let hz = poll_hz.unwrap_or(1.0).clamp(0.25, 2.0);
                poll_ms = (1000.0 / hz).round() as u64;
                v2_profile = Some(V2Profile {
                    pack_id,
                    target_pid,
                    title_hint: hwnd_title_hint,
                    anchors,
                    ocr_regions,
                    emblem_probes,
                    shm_targets,
                    burst_ocr: BurstOcrState::default(),
                });
                active_game = None;
                paused = false;
            }
            Ok(IncomingCommand::Start { game_id, hwnd_title_hint, poll_interval_ms, roi_rules: rules }) => {
                v2_profile = None;
                active_game = Some(game_id);
                title_hint = hwnd_title_hint;
                roi_rules = rules;
                previous_hashes.clear();
                poll_ms = poll_interval_ms.unwrap_or(3500).clamp(3000, 5000);
                paused = false;
            }
            Ok(IncomingCommand::Pause) => paused = true,
            Ok(IncomingCommand::Resume) => paused = false,
            Ok(IncomingCommand::ReadShm { shm_name }) => match read_allowlisted_shm(&shm_name) {
                Ok(fields) => emit(&OutgoingEvent::ShmSample { v: 2, shm_name: &shm_name, fields: &fields }),
                Err(msg) => emit(&OutgoingEvent::Error { code: "SHM_READ_FAILED", message: &msg }),
            },
            Ok(IncomingCommand::GrabFrame { hwnd_title_hint, output_path }) => {
                let hint = hwnd_title_hint.as_deref().or(title_hint.as_deref());
                match capture_single_hwnd_frame(hint) {
                    Ok(cap) => {
                        let png = encode_png_bytes(&cap.image).unwrap_or_default();
                        let saved = output_path.as_deref().filter(|p| !p.is_empty());
                        if let Some(dest) = saved { let _ = std::fs::write(dest, &png); }
                        emit(&OutgoingEvent::Frame { width: cap.image.width(), height: cap.image.height(), path: saved, bytes: png.len() });
                    }
                    Err(msg) => emit(&OutgoingEvent::Error { code: "GRAB_FRAME_FAILED", message: &msg }),
                }
            }
            Ok(IncomingCommand::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {
                ticks += 1;
                if paused { emit(&OutgoingEvent::Heartbeat { paused: true, ticks }); continue; }
                if let Some(prof) = v2_profile.as_mut() {
                    for shm in &prof.shm_targets {
                        if let Ok(fields) = read_allowlisted_shm(shm) {
                            emit(&OutgoingEvent::ShmSample { v: 2, shm_name: shm, fields: &fields });
                        }
                    }
                    if is_target_window_capturable(prof.target_pid, prof.title_hint.as_deref()) {
                        if let Ok(cap) = capture_single_hwnd_frame(prof.title_hint.as_deref()) {
                            eval_v2_frame(&cap.image, prof);
                        }
                    }
                    emit(&OutgoingEvent::Heartbeat { paused: false, ticks });
                } else if let Some(game_id) = active_game.as_deref() {
                    if is_foreground_window_matching(title_hint.as_deref()) {
                        if let Ok(cap) = capture_single_hwnd_frame(title_hint.as_deref()) {
                            for m in evaluate_frame_rules(&cap.image, &roi_rules, &mut previous_hashes) {
                                emit(&OutgoingEvent::Detection { game_id, activity_id: &m.activity_id, slots: &m.slots, confidence: m.confidence, roi_id: &m.roi_id });
                            }
                        }
                    }
                    emit(&OutgoingEvent::Heartbeat { paused: false, ticks });
                }
            }
        }
    }
}
