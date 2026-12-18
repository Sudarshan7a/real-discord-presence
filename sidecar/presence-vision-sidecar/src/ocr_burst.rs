use image::RgbaImage;
use std::collections::HashMap;

use crate::hsv_mask::apply_hsv_mask_binarized;
use crate::pipeline::{prepare_ocr_crop, recognize_winrt_ocr};
use crate::protocol::{OcrHit, OcrRegionSpec};
use crate::wgc_capture::project_anchor_roi;

/// Tracks anchor transitions and burst OCR majority-vote histories per OCR region.
#[derive(Debug, Default)]
pub struct BurstOcrState {
    prev_anchors: HashMap<String, bool>,
    last_burst_ms: HashMap<String, u64>,
    vote_window: HashMap<String, Vec<String>>,
}

impl BurstOcrState {
    pub fn reset(&mut self) {
        self.prev_anchors.clear();
        self.last_burst_ms.clear();
        self.vote_window.clear();
    }

    /// Evaluates OCR regions only when their `trigger_anchor` transitions `false -> true`
    /// or when cooldown expires while active.
    pub fn evaluate_burst_regions<F>(
        &mut self,
        frame: &RgbaImage,
        regions: &[OcrRegionSpec],
        anchors: &HashMap<String, bool>,
        now_ms: u64,
        mut recognize_fn: F,
    ) -> HashMap<String, OcrHit>
    where
        F: FnMut(&image::GrayImage) -> Result<String, String>,
    {
        let mut hits = HashMap::new();
        let fw = frame.width();
        let fh = frame.height();

        for region in regions {
            let should_trigger = match region.trigger_anchor.as_deref() {
                None => true,
                Some(anchor_id) => {
                    let active = anchors.get(anchor_id).copied().unwrap_or(false);
                    let prev = self.prev_anchors.get(anchor_id).copied().unwrap_or(false);
                    if !active {
                        false
                    } else if !prev {
                        true
                    } else {
                        let cooldown = region.cooldown_ms.unwrap_or(4000);
                        let last = self.last_burst_ms.get(&region.id).copied().unwrap_or(0);
                        now_ms.saturating_sub(last) >= cooldown
                    }
                }
            };

            if !should_trigger {
                continue;
            }

            let rect = project_anchor_roi(region.roi, region.anchor_mode, fw, fh);
            let crop = match region.hsv_mask {
                Some([min, max]) => apply_hsv_mask_binarized(frame, rect, min, max),
                None => prepare_ocr_crop(frame, rect),
            };

            self.last_burst_ms.insert(region.id.clone(), now_ms);
            if let Ok(raw_text) = recognize_fn(&crop) {
                let clean = raw_text.trim().to_string();
                if !clean.is_empty() {
                    let window = self.vote_window.entry(region.id.clone()).or_default();
                    window.push(clean);
                    if window.len() > 3 {
                        window.remove(0);
                    }
                    let (winner, votes) = majority_vote(window);
                    let confidence = (votes as f32 / window.len() as f32).clamp(0.5, 1.0);
                    hits.insert(
                        region.id.clone(),
                        OcrHit {
                            text: winner,
                            confidence,
                        },
                    );
                }
            }
        }

        for (k, v) in anchors {
            self.prev_anchors.insert(k.clone(), *v);
        }

        hits
    }

    pub fn evaluate_burst_winrt(
        &mut self,
        frame: &RgbaImage,
        regions: &[OcrRegionSpec],
        anchors: &HashMap<String, bool>,
        now_ms: u64,
    ) -> HashMap<String, OcrHit> {
        self.evaluate_burst_regions(frame, regions, anchors, now_ms, recognize_winrt_ocr)
    }
}

pub fn majority_vote(samples: &[String]) -> (String, usize) {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for s in samples {
        *counts.entry(s.as_str()).or_insert(0) += 1;
    }
    let mut best_text = samples.last().map(|s| s.as_str()).unwrap_or("");
    let mut best_count = 0_usize;
    for (text, count) in counts {
        if count > best_count {
            best_count = count;
            best_text = text;
        }
    }
    (best_text.to_string(), best_count)
}
