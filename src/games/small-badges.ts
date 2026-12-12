import type { SmallBadgePreset } from '../shared/types';

export const BUILTIN_SMALL_BADGES: ReadonlyArray<SmallBadgePreset> = [
  {
    id: 'pc',
    label: 'PC',
    category: 'platform',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f5a5.png',
    smallText: 'Playing on PC',
  },
  {
    id: 'ps5',
    label: 'PS5',
    category: 'platform',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f3ae.png',
    smallText: 'Playing on PlayStation 5',
  },
  {
    id: 'xbox',
    label: 'Xbox',
    category: 'platform',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f7e2.png',
    smallText: 'Playing on Xbox',
  },
  {
    id: 'switch',
    label: 'Switch',
    category: 'platform',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f579.png',
    smallText: 'Playing on Nintendo Switch',
  },
  {
    id: 'mobile',
    label: 'Mobile',
    category: 'platform',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f4f1.png',
    smallText: 'Playing on Mobile',
  },
  {
    id: 'ranked',
    label: 'Ranked',
    category: 'status',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f3c6.png',
    smallText: 'Ranked Queue',
  },
  {
    id: 'coop',
    label: 'Co-op',
    category: 'status',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f91d.png',
    smallText: 'Co-op Party',
  },
  {
    id: 'afk',
    label: 'AFK',
    category: 'status',
    imageUrl: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f319.png',
    smallText: 'Away from Keyboard',
  },
];

export function getSmallBadgePresets(): SmallBadgePreset[] {
  return BUILTIN_SMALL_BADGES.map((b) => ({ ...b }));
}
