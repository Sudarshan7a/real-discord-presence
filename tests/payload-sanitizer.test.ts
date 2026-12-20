import { describe, expect, it } from 'vitest';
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

  it('supports all 4 modern activity types and status_display_type', () => {
    for (const type of [0, 2, 3, 5] as const) {
      const out = sanitizeActivity({ type, statusDisplayType: 2, name: 'Custom App' });
      expect(out.type).toBe(type);
      expect(out.status_display_type).toBe(2);
      expect(out.name).toBe('Custom App');
    }

    const fallback = sanitizeActivity({ type: 99 as never, statusDisplayType: 9 as never });
    expect(fallback.type).toBe(0);
    expect(fallback.status_display_type).toBeUndefined();
  });

  it('emits clickable URLs only when their parent text/image is present', () => {
    const orphan = sanitizeActivity({
      detailsUrl: 'https://example.com/details',
      stateUrl: 'https://example.com/state',
      largeUrl: 'https://example.com/large',
      smallUrl: 'https://example.com/small',
    });
    expect(orphan.details_url).toBeUndefined();
    expect(orphan.state_url).toBeUndefined();
    expect(orphan.assets).toBeUndefined();

    const full = sanitizeActivity({
      details: 'Exploring',
      detailsUrl: 'https://example.com/details',
      state: 'In Match',
      stateUrl: 'https://example.com/state',
      largeImage: 'https://cdn.example.com/banner.webp',
      largeUrl: 'https://example.com/large',
      smallImage: 'badge_ranked',
      smallText: 'Ranked',
      smallUrl: 'https://example.com/small',
    });

    expect(full.details_url).toBe('https://example.com/details');
    expect(full.state_url).toBe('https://example.com/state');
    expect(full.assets?.large_url).toBe('https://example.com/large');
    expect(full.assets?.small_image).toBe('badge_ranked');
    expect(full.assets?.small_url).toBe('https://example.com/small');
  });

  it('blocks http:// image URLs, rejects invalid keys, drops Discord CDN URLs, and keeps animated external https:// GIF/WebP/AVIF URLs', () => {
    expect(sanitizeActivity({ largeImage: 'http://bad.test/a.png' }).assets).toBeUndefined();
    expect(sanitizeActivity({ largeImage: 'invalid key with spaces' }).assets).toBeUndefined();

    for (const ext of ['gif', 'webp', 'avif', 'png']) {
      const url = `https://cdn.example.com/art.${ext}`;
      const ok = sanitizeActivity({ largeImage: url });
      expect(ok.assets?.large_image).toBe(url);
    }

    // Discord CDN asset URLs render blank as wire images; omit for official icon fallback.
    expect(
      sanitizeActivity({ largeImage: 'https://cdn.discordapp.com/app-icons/1/art.png' }).assets
    ).toBeUndefined();
    expect(
      sanitizeActivity({ largeImage: 'https://cdn.discordapp.com/app-assets/1/2.png' }).assets
    ).toBeUndefined();
    expect(
      sanitizeActivity({ largeImage: 'https://media.discordapp.net/external/abc/art.png' }).assets
    ).toBeUndefined();

    // Discord's 300-char asset limit and mp: tokens.
    expect(sanitizeActivity({ largeImage: `https://cdn.example.com/${'a'.repeat(300)}` }).assets).toBeUndefined();
    const mp = 'mp:external/abc/https/cdn.example.com/art.png';
    expect(sanitizeActivity({ largeImage: mp }).assets?.large_image).toBe(mp);
  });

  it('supports elapsed, countdown, and progress timestamps', () => {
    const elapsed = sanitizeActivity({ startTimestamp: 1700000000.9 });
    expect(elapsed.timestamps).toEqual({ start: 1700000000 });

    const countdown = sanitizeActivity({ endTimestamp: 1700003600 });
    expect(countdown.timestamps).toEqual({ end: 1700003600 });

    const progress = sanitizeActivity({ startTimestamp: 1700000000, endTimestamp: 1700000600 });
    expect(progress.timestamps).toEqual({ start: 1700000000, end: 1700000600 });

    const invalidRange = sanitizeActivity({ startTimestamp: 1700000600, endTimestamp: 1700000000 });
    expect(invalidRange.timestamps).toEqual({ start: 1700000600 });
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
