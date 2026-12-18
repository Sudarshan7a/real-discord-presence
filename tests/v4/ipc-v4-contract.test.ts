import { describe, expect, it } from 'vitest';
import { redactDiagnosticText } from '../../electron/main/ipc-v4-handlers';
import { sanitizeInspectorExport } from '../../src/v4/inspector-utils';

describe('Phase V4-10: V4 IPC Contract & Privacy Redaction', () => {
  it('redacts Windows usernames, Riot lockfile secrets, and API keys from inspector exports', () => {
    const raw = JSON.stringify({
      path: 'C:\\Users\\Sudupa\\AppData\\Local\\Riot Games\\lockfile',
      auth: 'Basic dXNlcjpzZWNyZXQ=',
      apiKey: 'password=supersecret123',
    });
    const clean = redactDiagnosticText(raw);
    expect(clean).not.toContain('Sudupa');
    expect(clean).not.toContain('dXNlcjpzZWNyZXQ=');
    expect(clean).not.toContain('supersecret123');

    const uiClean = sanitizeInspectorExport([
      {
        seq: 1,
        tsMs: 1000,
        type: 'signal',
        packId: 'valorant',
        channel: 'C1',
        summary: 'Read C:\\Users\\Sudupa\\lockfile token=abc123',
      },
    ]);
    expect(uiClean).not.toContain('Sudupa');
    expect(uiClean).not.toContain('abc123');
  });
});
