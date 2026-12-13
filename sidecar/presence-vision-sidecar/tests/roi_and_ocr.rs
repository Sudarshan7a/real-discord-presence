use image::GrayImage;
use presence_vision_sidecar::pipeline::{
    compute_dhash_64, hamming_distance, match_locale_patterns, should_skip_stage2, VisualRoiRule,
};
use presence_vision_sidecar::roi::{
    expand_vertical_drift, project_roi, LayoutAnchor, NormalizedRect,
};
use std::collections::HashMap;

#[test]
fn projects_screen_edge_and_virtual_16x9_across_1080p_1440p_21x9() {
    let rect = NormalizedRect {
        x: 0.1,
        y: 0.1,
        w: 0.2,
        h: 0.1,
    };

    // 1080p matches identically for both modes
    let edge_1080 = project_roi(rect, LayoutAnchor::ScreenEdge, 1920, 1080);
    let virt_1080 = project_roi(rect, LayoutAnchor::Virtual16x9, 1920, 1080);
    assert_eq!(edge_1080, virt_1080);
    assert_eq!(edge_1080.x, 192);
    assert_eq!(edge_1080.w, 384);

    // 1440p scales proportionally
    let edge_1440 = project_roi(rect, LayoutAnchor::ScreenEdge, 2560, 1440);
    assert_eq!(edge_1440.x, 256);
    assert_eq!(edge_1440.w, 512);

    // 21:9 (3440x1440): Virtual16x9 centers 2560px region -> x starts at (3440-2560)/2 + 256 = 696
    let virt_21x9 = project_roi(rect, LayoutAnchor::Virtual16x9, 3440, 1440);
    assert_eq!(virt_21x9.x, 696);
    assert_eq!(virt_21x9.w, 512);

    // ScreenEdge on 21:9 hugs left edge (344)
    let edge_21x9 = project_roi(rect, LayoutAnchor::ScreenEdge, 3440, 1440);
    assert_eq!(edge_21x9.x, 344);

    // Vertical drift stays bounded
    let drifted = expand_vertical_drift(edge_1080, 1080, 0.02);
    assert!(drifted.h > edge_1080.h);
    assert!(drifted.y + drifted.h <= 1080);
}

#[test]
fn dhash_skips_stage2_on_unchanged_hud_anchor() {
    let img = GrayImage::from_fn(32, 16, |x, _| image::Luma([((x * 7) % 255) as u8]));
    let hash_a = compute_dhash_64(&img);
    let hash_b = compute_dhash_64(&img);
    assert_eq!(hamming_distance(hash_a, hash_b), 0);

    let rule = VisualRoiRule {
        id: "spiral-abyss-banner".to_string(),
        target_activity_id: "spiral-abyss".to_string(),
        layout_anchor: LayoutAnchor::Virtual16x9,
        rect_normalized: NormalizedRect {
            x: 0.35,
            y: 0.04,
            w: 0.3,
            h: 0.08,
        },
        anchor_dhash_hex: None,
        max_hamming_distance: Some(2),
        ocr_locale_patterns: HashMap::new(),
        slot_extractors: None,
    };

    assert!(should_skip_stage2(hash_b, Some(hash_a), &rule));
    assert!(!should_skip_stage2(!hash_b, Some(hash_a), &rule));
}

#[test]
fn fuzzy_locale_matcher_accepts_noisy_ocr_above_080() {
    let mut patterns = HashMap::new();
    patterns.insert(
        "en".to_string(),
        vec!["Spiral Abyss".to_string(), "Stygian Onslaught".to_string()],
    );
    patterns.insert("zh".to_string(), vec!["深境螺旋".to_string()]);

    let exact = match_locale_patterns("Spiral Abyss", &patterns, 0.80);
    assert!(exact.is_some_and(|c| c >= 0.99));

    let slight_typo = match_locale_patterns("SpiraI Aby5s", &patterns, 0.80);
    assert!(slight_typo.is_some_and(|c| c >= 0.80));

    let unrelated = match_locale_patterns("Main Settings Audio", &patterns, 0.80);
    assert!(unrelated.is_none());
}
