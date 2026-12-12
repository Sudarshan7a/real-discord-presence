import { describe, it, expect } from 'vitest';
import { sanitizeActivity } from '../src/discord/payload-sanitizer';

describe('sanitizeActivity', () => {
  it('omits empty strings and pads 1-character strings', () => {
    const out = sanitizeActivity({ details: '  ', state: 'X' });
    expect(out.details).toBeUndefined();
    expect(out.state).toBe('X ');
  });

  it('truncates strings over 128 chars', () => {
    const out = sanitizeActivity({ details: 'a'.repeat(160) });
    expect(out.details?.length).toBe(128);
  });

  it('blocks http:// image URLs and keeps https:// URLs', () => {
    expect(sanitizeActivity({ largeImage: 'http://bad.test/a.png' }).assets).toBeUndefined();
    const ok = sanitizeActivity({ largeImage: 'https://cdn.discordapp.com/app-icons/1/a.png' });
    expect(ok.assets?.large_image).toBe('https://cdn.discordapp.com/app-icons/1/a.png');
  });

  it('validates party size and buttons', () => {
    expect(sanitizeActivity({ partySize: [4, 2] }).party).toBeUndefined();
    expect(sanitizeActivity({ partySize: [2, 4] }).party?.size).toEqual([2, 4]);
    const btns = sanitizeActivity({
      buttons: [
        { label: 'Valid', url: 'https://example.com' },
        { label: 'Broken', url: 'ftp://bad' },
        { label: 'Second', url: 'https://example.org' },
      ],
    });
    expect(btns.buttons?.length).toBe(2);
  });
});
