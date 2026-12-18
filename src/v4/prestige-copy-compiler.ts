import type { GameDossier } from '../shared/dossier-schema';
import type { SanitizedActivityPayload } from '../shared/types';
import type { FusedGameState, PrestigeVerdict } from './telemetry-types';

type TemplateNode =
  | { kind: 'text'; value: string }
  | { kind: 'var'; name: string }
  | { kind: 'if'; condition: string; body: TemplateNode[] };

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f<>]/g;

function sanitizeValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : '';
  return str.replace(CONTROL_CHARS_RE, '').trim();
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
    .replace(/(?:\s*[·|\-]\s*){2,}/g, ' · ')
    .replace(/^\s*[·|\-]+\s*/g, '')
    .replace(/\s*[·|\-]+\s*$/g, '')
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
}

export class PrestigeCopyCompiler {
  private readonly sessionStartSec = new Map<string, { mode: string; startSec: number }>();

  public compile(opts: CompileCopyOptions): SanitizedActivityPayload {
    const { dossier, fused, verdict } = opts;
    const nowSec = Math.floor((opts.nowMs ?? Date.now()) / 1000);
    const ctx: Record<string, unknown> = {
      ...verdict.sanitizedFields,
      mode: fused.mode,
      title: dossier.title,
      prestigeLabel: verdict.promoted ? verdict.label : '',
    };

    const detailsTpl = dossier.templates?.details ?? '{{mode}}{{#if map}} · {{map}}{{/if}}{{#if score}} ({{score}}){{/if}}';
    const stateTpl = dossier.templates?.state ?? '{{#if prestige}}{{lobbyAvgRank}}{{#if rankTier}} · {{/if}}{{rankTier}}{{/if}}{{#if activity}} · {{activity}}{{/if}}';

    const rawDetails = evalNodes(tokenizeTemplate(detailsTpl), ctx, verdict.promoted);
    const rawState = evalNodes(tokenizeTemplate(stateTpl), ctx, verdict.promoted);

    const details = cleanAndClampDiscordField(rawDetails, `${dossier.title} · ${fused.mode}`);
    const stateFallback = fused.mode === 'In Menus' ? 'In Menus' : 'In Match';
    const state = cleanAndClampDiscordField(rawState, stateFallback);

    const prev = this.sessionStartSec.get(dossier.packId);
    const startSec =
      opts.previousStartEpochSec ??
      (prev && prev.mode === fused.mode ? prev.startSec : nowSec);
    this.sessionStartSec.set(dossier.packId, { mode: fused.mode, startSec });

    const payload: SanitizedActivityPayload = {
      type: 0,
      status_display_type: 2,
      details,
      state,
      timestamps: { start: startSec },
    };

    if (dossier.templates?.largeImage) {
      const largeTextRaw = dossier.templates.largeImageText
        ? evalNodes(tokenizeTemplate(dossier.templates.largeImageText), ctx, verdict.promoted)
        : dossier.title;
      payload.assets = {
        large_image: dossier.templates.largeImage,
        large_text: cleanAndClampDiscordField(largeTextRaw, dossier.title),
        ...(dossier.templates.smallImage ? { small_image: dossier.templates.smallImage } : {}),
      };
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
