import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOUR_STEPS } from '../src/renderer/features/onboarding/tourSteps';

function collectTsxFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTsxFiles(full, acc);
    else if (entry.name.endsWith('.tsx')) acc.push(full);
  }
  return acc;
}

describe('Interactive Guided Onboarding Tour steps', () => {
  it('defines clear multi-step coverage across every requested feature and prerequisite', () => {
    expect(TOUR_STEPS.length).toBeGreaterThanOrEqual(9);
    const ids = TOUR_STEPS.map((s) => s.id);
    expect(ids).toContain('sidebar-dots');
    expect(ids).toContain('stage-composer');
    expect(ids).toContain('bridge-and-stub');
    expect(ids).toContain('advanced-rpc');
    expect(ids).toContain('live-preview');
    expect(ids).toContain('flow-timeline');
    expect(ids).toContain('detection-hud');
    expect(ids).toContain('command-palette');
    expect(ids).toContain('settings-wizards-handbook');
  });

  it('requires every step to specify prerequisites, actionable steps, and a matching data-tour attribute in renderer', () => {
    const rendererDir = path.resolve(process.cwd(), 'src/renderer');
    const allUiSource = collectTsxFiles(rendererDir)
      .map((f) => fs.readFileSync(f, 'utf8'))
      .join('\n');

    for (const step of TOUR_STEPS) {
      expect(step.title.trim().length).toBeGreaterThan(3);
      expect(step.summary.trim().length).toBeGreaterThan(15);
      expect(step.targetSelector).toMatch(/^\[data-tour="[^"]+"\]$/);
      const attrMatch = step.targetSelector.match(/^\[data-tour="([^"]+)"\]$/);
      expect(allUiSource).toContain(`data-tour="${attrMatch?.[1]}"`);
      expect(step.prerequisites.length).toBeGreaterThan(0);
      expect(step.howToUse.length).toBeGreaterThan(0);
    }
  });
});
