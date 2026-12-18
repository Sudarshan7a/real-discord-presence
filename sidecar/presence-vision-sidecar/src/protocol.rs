use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::pipeline::VisualRoiRule;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AnchorMode {
    Viewport16x9,
    EdgeLeft,
    EdgeRight,
    FullFrame,
}

impl Default for AnchorMode {
    fn default() -> Self {
        Self::Viewport16x9
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelAnchorSpec {
    pub id: String,
    pub roi: [f32; 4],
    #[serde(default)]
    pub anchor_mode: AnchorMode,
    pub hsv_range: [[u8; 3]; 2],
    #[serde(default = "default_min_coverage")]
    pub min_coverage: f32,
}

fn default_min_coverage() -> f32 {
    0.15
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrRegionSpec {
    pub id: String,
    pub roi: [f32; 4],
    #[serde(default)]
    pub anchor_mode: AnchorMode,
    pub hsv_mask: Option<[[u8; 3]; 2]>,
    pub trigger_anchor: Option<String>,
    pub cooldown_ms: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmblemTemplateSpec {
    pub label: String,
    pub dhash_hex: String,
    pub hsv_hist: Vec<f32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmblemProbeSpec {
    pub id: String,
    pub roi: [f32; 4],
    #[serde(default)]
    pub anchor_mode: AnchorMode,
    pub emblem_set: String,
    #[serde(default = "default_min_score")]
    pub min_score: f32,
    pub templates: Option<Vec<EmblemTemplateSpec>>,
}

fn default_min_score() -> f32 {
    0.80
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum IncomingCommand {
    ConfigureProfile {
        #[serde(default)]
        v: Option<u8>,
        id: Option<String>,
        #[serde(rename = "targetPid")]
        target_pid: Option<u32>,
        #[serde(rename = "packId")]
        pack_id: String,
        #[serde(rename = "hwndTitleHint")]
        hwnd_title_hint: Option<String>,
        #[serde(rename = "pollHz")]
        poll_hz: Option<f32>,
        #[serde(default)]
        anchors: Vec<PixelAnchorSpec>,
        #[serde(default, rename = "ocrRegions")]
        ocr_regions: Vec<OcrRegionSpec>,
        #[serde(default, rename = "emblemProbes")]
        emblem_probes: Vec<EmblemProbeSpec>,
        #[serde(default, rename = "shmTargets")]
        shm_targets: Vec<String>,
    },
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
    ReadShm {
        #[serde(rename = "shmName")]
        shm_name: String,
    },
    Stop,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrHit {
    pub text: String,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmblemHit {
    pub label: String,
    pub dhash_dist: u32,
    pub hsv_sim: f32,
    pub score: f32,
}

#[derive(Debug, Serialize)]
#[serde(tag = "event", rename_all = "snake_case")]
pub enum OutgoingEvent<'a> {
    Ready {
        v: u8,
        engine: &'a str,
        #[serde(rename = "ocrBackend")]
        ocr_backend: &'a str,
    },
    VisionTick {
        v: u8,
        #[serde(rename = "packId")]
        pack_id: &'a str,
        #[serde(rename = "tsMs")]
        ts_ms: u64,
        #[serde(rename = "frameWidth")]
        frame_width: u32,
        #[serde(rename = "frameHeight")]
        frame_height: u32,
        anchors: &'a HashMap<String, bool>,
        ocr: &'a HashMap<String, OcrHit>,
        emblems: &'a HashMap<String, EmblemHit>,
    },
    ShmSample {
        v: u8,
        #[serde(rename = "shmName")]
        shm_name: &'a str,
        fields: &'a HashMap<String, String>,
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
