export interface TemplateContext {
  now?: Date;
  game: string;
  region: string;
  rank: string;
  step?: number;
  totalSteps?: number;
}

const TOKEN_RE = /\{([a-zA-Z0-9_]+)\}/g;
const DYNAMIC_TIME_RE = /\{(time|date)\}/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalTime(now: Date): string {
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function formatLocalDate(now: Date): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Pure, injection-safe `{token}` interpolator leaving unknown tokens untouched.
 */
export function interpolateTemplate(text: string, ctx: TemplateContext): string {
  if (!text || !text.includes('{')) return text;

  const now = ctx.now ?? new Date();
  const replacements: Record<string, string> = {
    time: formatLocalTime(now),
    date: formatLocalDate(now),
    game: ctx.game,
    region: ctx.region,
    rank: ctx.rank,
    step: String(ctx.step ?? 1),
    totalSteps: String(ctx.totalSteps ?? 1),
  };

  return text.replace(TOKEN_RE, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key]! : full
  );
}

export function usesDynamicTimeToken(text: string): boolean {
  return DYNAMIC_TIME_RE.test(text);
}
