use image::{Rgba, RgbaImage};
use presence_vision_sidecar::anchors::genshin_boss::{
    is_boss_bar_present, match_hard_boss_name, GenshinBossTracker, DEFAULT_MIN_RED_COVERAGE,
};
use presence_vision_sidecar::anchors::valorant_clutch::{
    evaluate_valorant_clutch, VALORANT_ALLY_ROIS, VALORANT_ENEMY_ROIS,
};
use presence_vision_sidecar::protocol::AnchorMode;
use presence_vision_sidecar::wgc_capture::project_anchor_roi;

fn fill_roi(img: &mut RgbaImage, roi: [f32; 4], color: Rgba<u8>, stripe_color: Rgba<u8>) {
    let rect = project_anchor_roi(roi, AnchorMode::Viewport16x9, img.width(), img.height());
    for y in rect.y..(rect.y + rect.h).min(img.height()) {
        for x in rect.x..(rect.x + rect.w).min(img.width()) {
            let c = if (x + y) % 4 == 0 { stripe_color } else { color };
            img.put_pixel(x, y, c);
        }
    }
}

#[test]
fn detects_valorant_1v3_clutch_with_saturation_and_edge_variance() {
    let mut frame = RgbaImage::from_pixel(1280, 720, Rgba([22, 22, 26, 255]));
    // 1 ally alive (slot 2), 4 allies dead (desaturated flat gray)
    fill_roi(&mut frame, VALORANT_ALLY_ROIS[2], Rgba([40, 210, 175, 255]), Rgba([230, 240, 245, 255]));
    for (i, roi) in VALORANT_ALLY_ROIS.iter().enumerate() {
        if i != 2 {
            fill_roi(&mut frame, *roi, Rgba([60, 60, 60, 255]), Rgba([60, 60, 60, 255]));
        }
    }
    // 3 enemies alive (slots 0, 1, 4)
    for i in [0, 1, 4] {
        fill_roi(&mut frame, VALORANT_ENEMY_ROIS[i], Rgba([225, 55, 70, 255]), Rgba([245, 220, 220, 255]));
    }

    let res = evaluate_valorant_clutch(
        &frame,
        &VALORANT_ALLY_ROIS,
        &VALORANT_ENEMY_ROIS,
        None,
        AnchorMode::Viewport16x9,
    );
    assert_eq!(res.ally_alive, 1);
    assert_eq!(res.enemy_alive, 3);
    assert!(res.is_clutch_candidate);
}

#[test]
fn genshin_boss_bar_sustains_2s_fuzzy_matches_and_releases_after_5s() {
    let mut frame = RgbaImage::from_pixel(1280, 720, Rgba([30, 34, 42, 255]));
    let bar = [0.32, 0.055, 0.36, 0.025];
    fill_roi(&mut frame, bar, Rgba([210, 25, 35, 255]), Rgba([225, 30, 40, 255]));
    assert!(is_boss_bar_present(&frame, AnchorMode::Viewport16x9, DEFAULT_MIN_RED_COVERAGE));

    let matchers = vec![
        "The Knave".to_string(),
        "Azhdaha".to_string(),
        "Spiral Abyss".to_string(),
    ];
    assert_eq!(match_hard_boss_name("The Knave", &matchers, 0.78), Some("The Knave"));
    assert_eq!(match_hard_boss_name("Azhdah4", &matchers, 0.78), Some("Azhdaha"));

    let mut tracker = GenshinBossTracker::default();
    assert!(tracker.update(true, Some("The Knave"), &matchers, 0).is_none());
    assert!(tracker.update(true, Some("The Knave"), &matchers, 2100).is_none());
    assert_eq!(tracker.update(true, Some("The Knave"), &matchers, 3100), Some("The Knave"));
    // Cutscene dip (<5s) must keep boss active.
    assert_eq!(tracker.update(false, None, &matchers, 5000), Some("The Knave"));
    assert_eq!(tracker.update(false, None, &matchers, 7900), Some("The Knave"));
    // >=5s after last_seen_ms (3100) releases cleanly.
    assert!(tracker.update(false, None, &matchers, 8200).is_none());
}
