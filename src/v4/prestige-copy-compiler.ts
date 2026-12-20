import { resolveIpcAssetRef } from '../shared/discord-assets';
import type { GameDossier } from '../shared/dossier-schema';
import { isStrictHttpsUrl } from '../shared/pack-schema';
import type { SanitizedActivityPayload } from '../shared/types';
import type { FusedGameState, PrestigeVerdict } from './telemetry-types';

export interface SmtcBlendTrack {
  title: string;
  artist: string;
  positionMs: number;
  durationMs: number;
  playbackStatus: string;
}

type TemplateNode =
  | { kind: 'text'; value: string }
  | { kind: 'var'; name: string }
  | { kind: 'if'; condition: string; body: TemplateNode[] };

function sanitizeValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : '';
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const ch = str[i]!;
    if (code <= 0x1f || code === 0x7f || ch === '<' || ch === '>') continue;
    out += ch;
  }
  return out.trim();
}

function tokenizeTemplate(tpl: string): TemplateNode[] {
  const nodes: TemplateNode[] = [];
  const stack: TemplateNode[][] = [nodes];
  const tagRe = /\{\{(#if\s+([a-zA-Z0-9_]+)|\?([a-zA-Z0-9_]+)|\/if|\/([a-zA-Z0-9_]+)|([a-zA-Z0-9_]+))\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(tpl)) !== null) {
    if (match.index > lastIndex) {
      stack[stack.length - 1]!.push({ kind: 'text', value: tpl.slice(lastIndex, match.index) });
    }
    const ifCond = match[2] ?? match[3];
    const closeTag = match[0] === '{{/if}}' || Boolean(match[4]);
    const varName = match[5];

    if (ifCond) {
      const body: TemplateNode[] = [];
      stack[stack.length - 1]!.push({ kind: 'if', condition: ifCond, body });
      stack.push(body);
    } else if (closeTag) {
      if (stack.length > 1) stack.pop();
    } else if (varName) {
      stack[stack.length - 1]!.push({ kind: 'var', name: varName });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < tpl.length) {
    stack[stack.length - 1]!.push({ kind: 'text', value: tpl.slice(lastIndex) });
  }
  return nodes;
}

function evalNodes(nodes: TemplateNode[], ctx: Record<string, unknown>, prestige: boolean): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') {
      out += node.value;
    } else if (node.kind === 'var') {
      out += sanitizeValue(ctx[node.name]);
    } else {
      const truthy = node.condition === 'prestige' ? prestige : Boolean(sanitizeValue(ctx[node.condition]));
      if (truthy) {
        out += evalNodes(node.body, ctx, prestige);
      }
    }
  }
  return out;
}

export function cleanAndClampDiscordField(raw: string, fallback: string): string {
  let cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*[·|-]\s*){2,}/g, ' · ')
    .replace(/^\s*[·|-]+\s*/g, '')
    .replace(/\s*[·|-]+\s*$/g, '')
    .replace(/\(\s*\)/g, '')
    .trim();

  if (cleaned.length < 2) {
    cleaned = fallback.trim();
  }
  if (cleaned.length < 2) {
    cleaned = 'In Game';
  }
  if (cleaned.length > 128) {
    cleaned = `${cleaned.slice(0, 125).trimEnd()}...`;
  }
  return cleaned;
}

export interface CompileCopyOptions {
  dossier: GameDossier;
  fused: FusedGameState;
  verdict: PrestigeVerdict;
  previousStartEpochSec?: number | null;
  nowMs?: number;
  smtcTrack?: SmtcBlendTrack | null;
}

const COMPETING_MODES_RE = /\b(ranked|competitive|premier|tournament|abyss|onslaught|championship|cup|arena|league)\b/i;

function pickSafeHttpsUrl(candidates: Array<unknown>): string | undefined {
  for (const c of candidates) {
    if (typeof c === 'string' && isStrictHttpsUrl(c.trim())) {
      return c.trim();
    }
  }
  return undefined;
}

export class PrestigeCopyCompiler {
  private readonly sessionStartSec = new Map<string, { mode: string; startSec: number }>();

  public compile(opts: CompileCopyOptions): SanitizedActivityPayload {
    const { dossier, fused, verdict } = opts;
    const nowSec = Math.floor((opts.nowMs ?? Date.now()) / 1000);
    const smtcPlaying = opts.smtcTrack && opts.smtcTrack.playbackStatus === 'playing' && opts.smtcTrack.title.trim().length > 0;
    const isLobbyOrMenu = /\b(menu|lobby|queue|idle)\b/i.test(fused.mode);

    const ctx: Record<string, unknown> = {
      ...verdict.sanitizedFields,
      mode: fused.mode,
      title: dossier.title,
      prestigeLabel: verdict.promoted ? verdict.label : '',
    };

    const detailsTpl = dossier.templates?.details ?? '{{mode}}{{#if map}} · {{map}}{{/if}}{{#if score}} ({{score}}){{/if}}';
    const stateTpl = dossier.templates?.state ?? '{{#if prestige}}{{lobbyAvgRank}}{{#if rankTier}} · {{/if}}{{rankTier}}{{/if}}{{#if activity}} · {{activity}}{{/if}}';

    const rawDetails = evalNodes(tokenizeTemplate(detailsTpl), ctx, verdict.promoted);
    let rawState = evalNodes(tokenizeTemplate(stateTpl), ctx, verdict.promoted);
    if (isLobbyOrMenu && smtcPlaying && opts.smtcTrack) {
      rawState = `♪ ${opts.smtcTrack.title}${opts.smtcTrack.artist ? ` — ${opts.smtcTrack.artist}` : ''}`;
    }

    const details = cleanAndClampDiscordField(rawDetails, `${dossier.title} · ${fused.mode}`);
    const stateFallback = fused.mode === 'In Menus' ? 'In Menus' : 'In Match';
    const state = cleanAndClampDiscordField(rawState, stateFallback);

    const prev = this.sessionStartSec.get(dossier.packId);
    const startSec =
      opts.previousStartEpochSec ??
      (prev && prev.mode === fused.mode ? prev.startSec : nowSec);
    this.sessionStartSec.set(dossier.packId, { mode: fused.mode, startSec });

    const explicitEnd = Number(ctx['endEpochSec']);
    const remainingSec = Number(ctx['remainingSec']);
    let timestamps: SanitizedActivityPayload['timestamps'] = { start: startSec };
    if (Number.isFinite(explicitEnd) && explicitEnd > nowSec) {
      timestamps = { end: Math.floor(explicitEnd) };
    } else if (Number.isFinite(remainingSec) && remainingSec > 0) {
      timestamps = { end: nowSec + Math.floor(remainingSec) };
    } else if (isLobbyOrMenu && smtcPlaying && opts.smtcTrack && opts.smtcTrack.durationMs > opts.smtcTrack.positionMs) {
      const remSec = Math.floor((opts.smtcTrack.durationMs - opts.smtcTrack.positionMs) / 1000);
      if (remSec > 0) timestamps = { end: nowSec + remSec };
    }

    const activityType =
      dossier.templates?.activityType ??
      (verdict.promoted && COMPETING_MODES_RE.test(fused.mode) ? 5 : 0);

    const statusDisplayType = dossier.templates?.statusDisplayType ?? 2;

    const payload: SanitizedActivityPayload = {
      type: activityType,
      status_display_type: statusDisplayType,
      details,
      state,
      timestamps,
    };

    const detailsUrl = pickSafeHttpsUrl([ctx['detailsUrl'], ctx['profileUrl'], dossier.templates?.detailsUrl]);
    if (detailsUrl) payload.details_url = detailsUrl;
    const stateUrl = pickSafeHttpsUrl([ctx['stateUrl'], dossier.templates?.stateUrl, dossier.c6?.['profileUrl']]);
    if (stateUrl) payload.state_url = stateUrl;

    // Only verified portal keys or clean external HTTPS artwork go on the wire.
    // Unverified *_cover keys and Discord CDN app-icons URLs are omitted so
    // Discord displays the official game icon instead of a broken image.
    const wireLarge = resolveIpcAssetRef(dossier.templates?.largeImage, dossier.appId);
    const wireSmall = resolveIpcAssetRef(dossier.templates?.smallImage, dossier.appId);
    if (wireLarge || wireSmall) {
      const largeUrl = pickSafeHttpsUrl([ctx['largeUrl'], dossier.templates?.largeUrl]);
      const smallUrl = pickSafeHttpsUrl([ctx['smallUrl'], dossier.templates?.smallUrl]);
      const assets: NonNullable<SanitizedActivityPayload['assets']> = {};
      if (wireLarge) {
        const largeTextRaw = dossier.templates?.largeImageText
          ? evalNodes(tokenizeTemplate(dossier.templates.largeImageText), ctx, verdict.promoted)
          : dossier.title;
        assets.large_image = wireLarge;
        assets.large_text = cleanAndClampDiscordField(largeTextRaw, dossier.title);
        if (largeUrl) assets.large_url = largeUrl;
      }
      if (wireSmall) {
        assets.small_image = wireSmall;
        if (smallUrl) assets.small_url = smallUrl;
      }
      if (Object.keys(assets).length > 0) payload.assets = assets;
    }

    if (!dossier.soloLocked) {
      const pCur = Number(ctx['partySize'] ?? 0);
      const pMax = Number(ctx['maxPartySize'] ?? 0);
      if (Number.isInteger(pCur) && Number.isInteger(pMax) && pCur >= 1 && pMax >= pCur) {
        payload.party = { id: `${dossier.packId}-party`, size: [pCur, pMax] };
      }
    }

    return payload;
  }

  public clearSession(packId: string): void {
    this.sessionStartSec.delete(packId);
  }
}
