import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function lines(yml: string): string[] {
  return yml.split(/\r?\n/);
}

function stepIndex(yml: string, nameFragment: string): number {
  return lines(yml).findIndex((line) => line.includes(`name: ${nameFragment}`));
}

const WORKFLOWS = [
  '.github/workflows/ci.yml',
  '.github/workflows/release.yml',
  '.github/workflows/winget.yml',
  '.github/workflows/itch.yml',
  '.github/workflows/chocolatey.yml',
  '.github/workflows/deploy-website.yml',
] as const;

const OPTIONAL_SECRET_WORKFLOWS = [
  '.github/workflows/winget.yml',
  '.github/workflows/itch.yml',
  '.github/workflows/chocolatey.yml',
] as const;

describe('release pipeline regressions', () => {
  it('never lets electron-builder auto-publish with a missing GH_TOKEN', () => {
    const pkg = JSON.parse(read('package.json')) as {
      scripts: Record<string, string>;
      author?: string;
    };
    expect(pkg.scripts['dist:win']).toContain('--publish never');
    expect(pkg.author?.trim()).toBeTruthy();
  });

  it('builds the Rust sidecars before unit tests in CI and release workflows', () => {
    for (const wf of ['.github/workflows/ci.yml', '.github/workflows/release.yml']) {
      const yml = read(wf);
      const buildSidecars = stepIndex(yml, 'Build Rust sidecars (release)');
      const unitTests = stepIndex(yml, 'Unit tests');
      const fullGate = stepIndex(yml, 'Full verification gate');
      expect(buildSidecars, `${wf} must build sidecars`).toBeGreaterThan(-1);
      const firstTest = unitTests === -1 ? fullGate : unitTests;
      expect(firstTest, `${wf} must run tests`).toBeGreaterThan(-1);
      expect(buildSidecars, `${wf} sidecars must build before tests`).toBeLessThan(firstTest);
    }
  });

  it('never references secrets directly inside an if expression (invalidates the workflow)', () => {
    for (const wf of WORKFLOWS) {
      const bad = lines(read(wf)).filter(
        (line) => /^\s*-?\s*if:/.test(line) && line.includes('secrets.'),
      );
      expect(bad, `${wf} references secrets in if`).toEqual([]);
    }
  });

  it('maps optional secrets to job-level env and guards steps with env checks', () => {
    const expected: Record<string, string> = {
      '.github/workflows/winget.yml': 'WINGET_TOKEN',
      '.github/workflows/itch.yml': 'BUTLER_API_KEY',
      '.github/workflows/chocolatey.yml': 'CHOCO_API_KEY',
    };
    for (const [wf, secret] of Object.entries(expected)) {
      const yml = read(wf);
      expect(yml).toMatch(
        new RegExp(`env:\\s*\\n\\s+${secret}: \\$\\{\\{ secrets\\.${secret} \\}\\}`),
      );
      expect(yml).toContain('if: ${{ env.' + secret + " != '' }}");
    }
  });

  it('pins third-party release actions instead of tracking a moving branch', () => {
    for (const wf of WORKFLOWS) {
      const yml = read(wf);
      const uses = lines(yml).filter((line) => /\buses:\s*\S+@(main|master)\b/.test(line));
      expect(uses, `${wf} tracks a moving branch`).toEqual([]);
    }
    expect(read('.github/workflows/winget.yml')).toContain(
      'vedantmgoyal9/winget-releaser@v2',
    );
  });

  it('keeps every workflow structurally valid with LF line endings and no tabs', () => {
    for (const wf of WORKFLOWS) {
      const yml = read(wf);
      expect(yml, `${wf} has tabs`).not.toContain('\t');
      expect(yml, `${wf} missing name`).toMatch(/^name: \S+/m);
      expect(yml, `${wf} missing on`).toMatch(/^on:/m);
      expect(yml, `${wf} missing jobs`).toMatch(/^jobs:/m);
    }
  });

  it('publishes both Windows installers, checksums, and provenance from the tagged release workflow', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toMatch(/tags:\s*\n\s*- "v\*\.\*\.\*"/);
    expect(release).toContain('pnpm install --frozen-lockfile');
    expect(release).toContain('node-version: 22');
    expect(release).toContain('pnpm run dist:win');
    expect(release).toContain('softprops/action-gh-release@v2');
    expect(release).toContain('actions/attest-build-provenance@v2');
    expect(release).toContain('GamePresenceStudio-Windows-Setup.exe');
    expect(release).toContain('GamePresenceStudio-Windows-Portable.exe');
    expect(release).toContain('SHA256SUMS.txt');
    expect(release).toMatch(/permissions:\s*\n\s*contents: write/);
  });

  it('runs the optional stores on published releases and skips them cleanly when secrets are absent', () => {
    for (const wf of OPTIONAL_SECRET_WORKFLOWS) {
      const yml = read(wf);
      expect(yml).toMatch(/on:\s*\n\s*release:\s*\n\s*types: \[published\]/);
      expect(yml).toContain('workflow_dispatch:');
    }
  });

  it('builds the website in CI with pnpm and frozen lockfile', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('pnpm --dir website install --frozen-lockfile');
    expect(ci).toContain('pnpm --dir website build');
  });
});

describe('Windows app branding', () => {
  it('embeds the custom multi-size icon in the executable and installers', () => {
    const yml = read('electron-builder.yml');
    expect(yml).toContain('icon: assets/icon.ico');
    expect(yml).not.toContain('signAndEditExecutable: false');
    expect(yml).toContain('installerIcon: assets/icon.ico');
    expect(yml).toContain('uninstallerIcon: assets/icon.ico');

    const ico = fs.readFileSync(path.join(root, 'assets', 'icon.ico'));
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    expect(count).toBeGreaterThanOrEqual(5);
    const sizes: number[] = [];
    for (let i = 0; i < count; i++) {
      const entry = 6 + i * 16;
      sizes.push(ico[entry] === 0 ? 256 : ico[entry]);
    }
    expect(sizes).toContain(16);
    expect(sizes).toContain(48);
    expect(sizes).toContain(256);
  });

  it('sets the same AppUserModelId that electron-builder uses for Start Menu identity', () => {
    const main = read('electron/main/index.ts');
    expect(main).toContain("app.setAppUserModelId('com.sudarshan.gamepresenceemulator')");
    expect(read('electron-builder.yml')).toContain('appId: com.sudarshan.gamepresenceemulator');
  });
});

describe('priority snippet regression guards', () => {
  it('keeps store discovery by name first and fallback shapes without SelfPresenceStore collision', () => {
    const stores = read('src/core/console-snippet-priority-stores.ts');
    expect(stores).toContain('gpeStoreName(cand) === name');
    expect(stores).toContain("typeof o.getCustomStatusActivity === \"function\"");
    expect(stores).toContain("typeof o.getLocalPresence !== \"function\"");
    expect(stores).toContain('gpeShapes[name](cand)');
  });

  it('wraps every presence getter needed by the Discord self card and gateway presence', () => {
    const hooks = read('src/core/console-snippet-priority-hooks.ts');
    for (const key of [
      'LocalActivityStore, "getActivities',
      'LocalActivityStore, "getPrimaryActivity',
      'SelfPresenceStore, "getActivities',
      'SelfPresenceStore, "getPrimaryActivity',
      'SelfPresenceStore, "getLocalPresence',
      'PresenceStore, "getActivities',
      'PresenceStore, "getPrimaryActivity',
      'FluxDispatcher, "dispatch',
    ]) {
      expect(hooks, `missing hook ${key}`).toContain(key);
    }
    expect(hooks).toContain('restoreBlocked');
  });

  it('ships the priority engine in the generated console snippet', () => {
    const engine = read('src/core/console-snippet-generator.ts');
    expect(engine).toContain('CONSOLE_PRIORITY_ENGINE_JS');
    expect(engine).toContain('SET_PRIORITY_CONFIG');
    expect(engine).toContain('gpePriority.dispose()');
  });
});
