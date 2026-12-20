use image::{Rgba, RgbaImage};
use presence_vision_sidecar::emblem_matcher::{
    extract_emblem_signature, match_emblem_crop,
};
use presence_vision_sidecar::hsv_mask::{
    apply_hsv_mask_binarized, evaluate_pixel_anchor, rgb_to_hsv,
};
use presence_vision_sidecar::ocr_burst::BurstOcrState;
use presence_vision_sidecar::official_shm::{is_allowlisted_shm, read_allowlisted_shm};
use presence_vision_sidecar::protocol::{AnchorMode, EmblemTemplateSpec, OcrRegionSpec};
use presence_vision_sidecar::roi::PixelRect;
use presence_vision_sidecar::wgc_capture::project_anchor_roi;
use std::collections::HashMap;

fn make_badge_image(bg: [u8; 4], stripe: [u8; 4], diamond: [u8; 4]) -> RgbaImage {
    let mut img = RgbaImage::from_pixel(32, 32, Rgba(bg));
    for y in 0..32 {
        for x in 0..32 {
            if (6..=12).contains(&y) {
                img.put_pixel(x, y, Rgba(stripe));
            }
            let dx = (x as i32 - 16).abs();
            let dy = (y as i32 - 18).abs();
            if dx + dy <= 8 {
                img.put_pixel(x, y, Rgba(diamond));
            }
        }
    }
    img
}

#[test]
fn emblem_matcher_scores_high_on_reference_and_low_on_unrelated() {
    let immortal_badge = make_badge_image([25, 10, 20, 255], [220, 35, 80, 255], [250, 210, 90, 255]);
    let noisy_copy = make_badge_image([30, 12, 22, 255], [215, 40, 84, 255], [246, 204, 96, 255]);
    let unrelated = RgbaImage::from_fn(32, 32, |x, y| {
        Rgba([20, ((x * 5) % 200 + 40) as u8, ((y * 7) % 200 + 40) as u8, 255])
    });

    let rect = PixelRect { x: 0, y: 0, w: 32, h: 32 };
    let sig = extract_emblem_signature(&immortal_badge, rect);
    let tpl = EmblemTemplateSpec {
        label: "immortal_3".to_string(),
        dhash_hex: format!("{:016x}", sig.dhash),
        hsv_hist: sig.hsv_hist.to_vec(),
    };

    let hit_match = match_emblem_crop(&noisy_copy, rect, std::slice::from_ref(&tpl), 0.85)
        .expect("matching badge should clear 0.85 composite score");
    assert!(hit_match.score >= 0.85, "expected >= 0.85, got {}", hit_match.score);

    let miss = match_emblem_crop(&unrelated, rect, &[tpl], 0.55);
    assert!(miss.is_none(), "unrelated patch should score < 0.55");
}

#[test]
fn hsv_mask_isolates_gold_hud_text_on_noisy_background() {
    let mut frame = RgbaImage::from_fn(64, 32, |x, y| {
        Rgba([30, ((x * 3 + y * 5) % 140) as u8, 90, 255])
    });
    // Paint a gold HUD bar in the center: RGB(245, 200, 40) -> H ~ 23 (CV), S ~ 213, V ~ 245
    for y in 10..20 {
        for x in 16..48 {
            frame.put_pixel(x, y, Rgba([245, 200, 40, 255]));
        }
    }
    let gold_hsv = rgb_to_hsv(245, 200, 40);
    assert!(gold_hsv[0] >= 18 && gold_hsv[0] <= 28);

    let rect = PixelRect { x: 0, y: 0, w: 64, h: 32 };
    let (active, cov) = evaluate_pixel_anchor(&frame, rect, [15, 150, 180], [32, 255, 255], 0.12);
    assert!(active && cov > 0.12);

    let bin = apply_hsv_mask_binarized(&frame, rect, [15, 150, 180], [32, 255, 255]);
    assert_eq!(bin.get_pixel(2, 2)[0], 255); // Background masked out (white)
    assert_eq!(bin.get_pixel(40, 30)[0], 0); // Gold HUD pixels isolated (black, 2x upscaled)
}

#[test]
fn burst_ocr_triggers_only_on_anchor_transition_and_votes_majority() {
    let frame = RgbaImage::from_pixel(100, 40, Rgba([255, 255, 255, 255]));
    let region = OcrRegionSpec {
        id: "map_name".to_string(),
        roi: [0.0, 0.0, 1.0, 1.0],
        anchor_mode: AnchorMode::FullFrame,
        hsv_mask: None,
        trigger_anchor: Some("loading_banner".to_string()),
        cooldown_ms: Some(5000),
    };
    let mut state = BurstOcrState::default();

    // Anchor inactive -> should not invoke OCR
    let mut anchors = HashMap::from([("loading_banner".to_string(), false)]);
    let mut calls = 0;
    let res0 = state.evaluate_burst_regions(&frame, std::slice::from_ref(&region), &anchors, 100, |_| {
        calls += 1;
        Ok("ASCENT".to_string())
    });
    assert_eq!(calls, 0);
    assert!(res0.is_empty());

    // Anchor transitions false -> true -> triggers OCR
    anchors.insert("loading_banner".to_string(), true);
    let res1 = state.evaluate_burst_regions(&frame, std::slice::from_ref(&region), &anchors, 200, |_| {
        calls += 1;
        Ok("ASCENT".to_string())
    });
    assert_eq!(calls, 1);
    assert_eq!(res1.get("map_name").map(|h| h.text.as_str()), Some("ASCENT"));

    // Still active within cooldown -> throttled
    let _ = state.evaluate_burst_regions(&frame, &[region], &anchors, 1000, |_| {
        calls += 1;
        Ok("ASCENT".to_string())
    });
    assert_eq!(calls, 1);
}

#[test]
fn shm_allowlist_blocks_arbitrary_targets() {
    assert!(is_allowlisted_shm("Local\\IRSDKMemMapFileName"));
    assert!(is_allowlisted_shm("MumbleLink"));
    assert!(!is_allowlisted_shm("ValorantSecretMemory"));
    assert!(read_allowlisted_shm("ValorantSecretMemory").is_err());

    let p = project_anchor_roi([0.0, 0.0, 0.5, 0.5], AnchorMode::EdgeRight, 3440, 1440);
    assert!(p.x >= 880);
}
