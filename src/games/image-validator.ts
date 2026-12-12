import type { ImageValidationResult } from '../shared/types';

const VALIDATION_TIMEOUT_MS = 4000;
const ANIMATED_CONTENT_TYPES = new Set(['image/gif', 'image/webp', 'image/avif']);

function hasAnimatedSuffix(urlString: string): boolean {
  try {
    const pathname = new URL(urlString).pathname.toLowerCase();
    return pathname.endsWith('.gif') || pathname.endsWith('.webp') || pathname.endsWith('.avif');
  } catch {
    return false;
  }
}

export async function validateImageInput(
  rawInput: string,
  fetchFn: typeof fetch = fetch
): Promise<ImageValidationResult> {
  const input = rawInput.trim();
  if (!input) {
    return {
      valid: false,
      isAssetKey: false,
      animated: false,
      warning: 'Enter a Developer Portal asset key or an https:// image URL.',
    };
  }

  if (!input.startsWith('http://') && !input.startsWith('https://')) {
    if (input.length > 256) {
      return {
        valid: false,
        isAssetKey: true,
        animated: false,
        warning: "Asset key exceeds Discord's 256-character limit.",
      };
    }
    if (/\s/.test(input)) {
      return {
        valid: false,
        isAssetKey: true,
        animated: false,
        warning: 'Developer Portal asset keys cannot contain spaces.',
      };
    }
    if (/[A-Z]/.test(input)) {
      return {
        valid: true,
        isAssetKey: true,
        animated: false,
        warning: 'Discord automatically lowercases Developer Portal asset keys.',
      };
    }
    if (!/^[a-z0-9_-]+$/.test(input)) {
      return {
        valid: false,
        isAssetKey: true,
        animated: false,
        warning: 'Asset keys should only contain letters, numbers, underscores, and dashes.',
      };
    }
    return { valid: true, isAssetKey: true, animated: false };
  }

  if (input.startsWith('http://')) {
    return {
      valid: false,
      isAssetKey: false,
      animated: false,
      warning: 'Discord blocks insecure http:// URLs. Use https:// instead.',
    };
  }

  if (input.length > 256) {
    return {
      valid: false,
      isAssetKey: false,
      animated: false,
      warning: "Image URL exceeds Discord's 256-character limit.",
    };
  }

  try {
    new URL(input);
  } catch {
    return {
      valid: false,
      isAssetKey: false,
      animated: false,
      warning: 'Invalid https:// URL format.',
    };
  }

  const suffixAnimated = hasAnimatedSuffix(input);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VALIDATION_TIMEOUT_MS);

  try {
    const res = await fetchFn(input, { method: 'HEAD', signal: controller.signal });
    if (res.status === 405) {
      return {
        valid: true,
        isAssetKey: false,
        animated: suffixAnimated,
        warning: 'Could not verify headers; check Live Preview.',
      };
    }

    if (!res.ok) {
      return {
        valid: false,
        isAssetKey: false,
        animated: false,
        warning: `Image URL returned HTTP ${res.status}.`,
      };
    }

    const rawType = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (rawType && !rawType.startsWith('image/')) {
      return {
        valid: false,
        isAssetKey: false,
        animated: false,
        contentType: rawType,
        warning: `URL returned "${rawType}" instead of an image Content-Type.`,
      };
    }

    const animated = suffixAnimated || (rawType ? ANIMATED_CONTENT_TYPES.has(rawType) : false);
    return {
      valid: true,
      isAssetKey: false,
      animated,
      contentType: rawType,
    };
  } catch {
    return {
      valid: true,
      isAssetKey: false,
      animated: suffixAnimated,
      warning: 'Could not verify URL reachability; check Live Preview.',
    };
  } finally {
    clearTimeout(timer);
  }
}
