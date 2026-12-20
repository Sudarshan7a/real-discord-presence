use presence_vision_sidecar::capture::{
    capture_hwnd_roi_strips, capture_single_hwnd_frame, encode_png_bytes,
    is_foreground_window_matching,
};
use presence_vision_sidecar::d3d_roi_copy::StagingRoiReader;
use presence_vision_sidecar::eco_qos::enable_eco_qos;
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
use presence_vision_sidecar::win_watch::{run_window_watcher, ForegroundFocusSignal};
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

fn eval_v2_live_roi(profile: &mut V2Profile, staging: &mut StagingRoiReader) -> bool {
    let mut specs = Vec::with_capacity(
        profile.anchors.len() + profile.ocr_regions.len() + profile.emblem_probes.len(),
    );
    let mut anchor_idx = Vec::with_capacity(profile.anchors.len());
    let mut ocr_idx = Vec::with_capacity(profile.ocr_regions.len());
    let mut emblem_idx = Vec::with_capacity(profile.emblem_probes.len());
    for a in &profile.anchors {
        anchor_idx.push(specs.len());
        specs.push((a.roi, a.anchor_mode));
    }
    for o in &profile.ocr_regions {
        ocr_idx.push(specs.len());
        specs.push((o.roi, o.anchor_mode));
    }
    for e in &profile.emblem_probes {
        if e.templates.is_some() {
            emblem_idx.push(Some(specs.len()));
            specs.push((e.roi, e.anchor_mode));
        } else {
            emblem_idx.push(None);
        }
    }
    if specs.is_empty() {
        return false;
    }

    let Ok((fw, fh, crops)) = capture_hwnd_roi_strips(profile.title_hint.as_deref(), &specs, staging) else {
        return false;
    };
    let mut anchors_out = HashMap::new();
    for (i, a) in profile.anchors.iter().enumerate() {
        if let Some(crop) = anchor_idx.get(i).and_then(|&idx| crops.get(idx)) {
            let local = presence_vision_sidecar::roi::PixelRect {
                x: 0,
                y: 0,
                w: crop.image.width(),
                h: crop.image.height(),
            };
            let (hit, _) = evaluate_pixel_anchor(&crop.image, local, a.hsv_range[0], a.hsv_range[1], a.min_coverage);
            anchors_out.insert(a.id.clone(), hit);
        }
    }
    let ts = now_ms();
    let mut ocr_out = HashMap::new();
    for (i, o) in profile.ocr_regions.iter().enumerate() {
        if let Some(crop) = ocr_idx.get(i).and_then(|&idx| crops.get(idx)) {
            let mut local_spec = o.clone();
            local_spec.roi = [0.0, 0.0, 1.0, 1.0];
            local_spec.anchor_mode = presence_vision_sidecar::protocol::AnchorMode::FullFrame;
            for (k, v) in profile.burst_ocr.evaluate_burst_winrt(&crop.image, &[local_spec], &anchors_out, ts) {
                ocr_out.insert(k, v);
            }
        }
    }
    let mut emblems_out: HashMap<String, EmblemHit> = HashMap::new();
    for (i, probe) in profile.emblem_probes.iter().enumerate() {
        if let (Some(templates), Some(Some(idx))) = (probe.templates.as_deref(), emblem_idx.get(i)) {
            if let Some(crop) = crops.get(*idx) {
                let local = presence_vision_sidecar::roi::PixelRect {
                    x: 0,
                    y: 0,
                    w: crop.image.width(),
                    h: crop.image.height(),
                };
                if let Some(hit) = match_emblem_crop(&crop.image, local, templates, probe.min_score) {
                    emblems_out.insert(probe.id.clone(), hit);
                }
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
    true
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
    enable_eco_qos();
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--watch-windows") {
        run_window_watcher();
        return;
    }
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

    let fg_signal = ForegroundFocusSignal::start();
    let mut staging_reader = StagingRoiReader::default();
    let mut target_focused = false;
    let mut last_heartbeat_ms: u64 = 0;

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
                let now = now_ms();
                if paused {
                    if now.saturating_sub(last_heartbeat_ms) >= 30_000 {
                        last_heartbeat_ms = now;
                        emit(&OutgoingEvent::Heartbeat { paused: true, ticks });
                    }
                    continue;
                }
                if fg_signal.take_changed() {
                    target_focused = if let Some(prof) = v2_profile.as_ref() {
                        is_target_window_capturable(prof.target_pid, prof.title_hint.as_deref())
                    } else if active_game.is_some() {
                        is_foreground_window_matching(title_hint.as_deref())
                    } else {
                        false
                    };
                }
                if let Some(prof) = v2_profile.as_mut() {
                    for shm in &prof.shm_targets {
                        if let Ok(fields) = read_allowlisted_shm(shm) {
                            emit(&OutgoingEvent::ShmSample { v: 2, shm_name: shm, fields: &fields });
                        }
                    }
                    if target_focused {
                        if !eval_v2_live_roi(prof, &mut staging_reader) {
                            if let Ok(cap) = capture_single_hwnd_frame(prof.title_hint.as_deref()) {
                                eval_v2_frame(&cap.image, prof);
                            }
                        }
                        last_heartbeat_ms = now;
                        emit(&OutgoingEvent::Heartbeat { paused: false, ticks });
                    } else if now.saturating_sub(last_heartbeat_ms) >= 30_000 {
                        last_heartbeat_ms = now;
                        emit(&OutgoingEvent::Heartbeat { paused: true, ticks });
                    }
                } else if let Some(game_id) = active_game.as_deref() {
                    if target_focused {
                        if let Ok(cap) = capture_single_hwnd_frame(title_hint.as_deref()) {
                            for m in evaluate_frame_rules(&cap.image, &roi_rules, &mut previous_hashes) {
                                emit(&OutgoingEvent::Detection { game_id, activity_id: &m.activity_id, slots: &m.slots, confidence: m.confidence, roi_id: &m.roi_id });
                            }
                        }
                        last_heartbeat_ms = now;
                        emit(&OutgoingEvent::Heartbeat { paused: false, ticks });
                    } else if now.saturating_sub(last_heartbeat_ms) >= 30_000 {
                        last_heartbeat_ms = now;
                        emit(&OutgoingEvent::Heartbeat { paused: true, ticks });
                    }
                }
            }
        }
    }
}
