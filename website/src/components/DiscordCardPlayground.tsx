import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

interface Preset {
  id: string;
  pill: string;
  game: string;
  initials: string;
  accent: string;
  details: string;
  state: string;
  party: readonly [number, number];
  timer: 'elapsed' | 'countdown';
  startSeconds: number;
}

const PRESETS: Preset[] = [
  {
    id: 'valorant',
    pill: 'VALORANT · Clutch 1v3',
    game: 'VALORANT',
    initials: 'V',
    accent: '#FF4655',
    details: 'Competitive · Ascent',
    state: 'Clutching 1v3 · Round 12',
    party: [1, 5],
    timer: 'elapsed',
    startSeconds: 754,
  },
  {
    id: 'genshin',
    pill: 'Genshin Impact · Spiral Abyss 12-3',
    game: 'Genshin Impact',
    initials: 'G',
    accent: '#F59E0B',
    details: 'Spiral Abyss · Floor 12',
    state: '36-Star Clear Attempt · Chamber 3',
    party: [1, 4],
    timer: 'elapsed',
    startSeconds: 1320,
  },
  {
    id: 'cs2',
    pill: 'CS2 · Premier',
    game: 'Counter-Strike 2',
    initials: 'CS',
    accent: '#F97316',
    details: 'Premier · 18,450 Rating',
    state: 'Mirage · 5v5',
    party: [5, 5],
    timer: 'countdown',
    startSeconds: 1458,
  },
  {
    id: 'zzz',
    pill: 'ZZZ · Hollow Zero',
    game: 'Zenless Zone Zero',
    initials: 'Z',
    accent: '#A3E635',
    details: 'Hollow Zero · Withering Garden',
    state: 'Resonium Run · Floor 4',
    party: [1, 3],
    timer: 'elapsed',
    startSeconds: 402,
  },
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function DiscordCardPlayground() {
  const [activeId, setActiveId] = useState(PRESETS[0]!.id);
  const [tick, setTick] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, mx: 50, my: 50 });
  const reducedMotion = useRef(false);

  const preset = PRESETS.find((p) => p.id === activeId) ?? PRESETS[0]!;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.current = mq.matches;
    const onChange = () => {
      reducedMotion.current = mq.matches;
      if (mq.matches) setTilt({ rx: 0, ry: 0, mx: 50, my: 50 });
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setTick(0);
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeId]);

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reducedMotion.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 9,
      ry: (px - 0.5) * 11,
      mx: Math.round(px * 100),
      my: Math.round(py * 100),
    });
  };

  const onPointerLeave = () => setTilt({ rx: 0, ry: 0, mx: 50, my: 50 });

  const timerValue =
    preset.timer === 'countdown'
      ? `${formatClock(preset.startSeconds - tick)} left`
      : `${formatClock(preset.startSeconds + tick)} elapsed`;

  const cardStyle = {
    transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
    '--mx': `${tilt.mx}%`,
    '--my': `${tilt.my}%`,
    '--accent': preset.accent,
  } as CSSProperties;

  return (
    <div className="flex w-full flex-col gap-4">
      <div
        className="relative [perspective:1100px]"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div
          style={cardStyle}
          className="relative rounded-2xl border border-hairline bg-surface p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] transition-transform duration-200 ease-out will-change-transform sm:p-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-2xl opacity-70"
            style={{
              background:
                'radial-gradient(420px circle at var(--mx) var(--my), rgba(255,255,255,0.09), transparent 55%)',
            }}
          />

          <div className="relative flex items-center justify-between">
            <span className="mono text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
              Discord Profile Card
            </span>
            <span className="mono inline-flex items-center gap-1.5 rounded-full border border-hairline bg-raised px-2 py-0.5 text-[10px] text-muted">
              <span className="size-1.5 rounded-full bg-accent" />
              LIVE PREVIEW
            </span>
          </div>

          <div className="relative mt-4 flex items-center gap-3 rounded-xl border border-hairline/70 bg-raised/60 px-3 py-2.5">
            <div
              className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-obsidian"
              style={{ background: `linear-gradient(135deg, ${preset.accent}, #f4f4f5)` }}
            >
              PL
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <span>Player</span>
                <span className="mono text-[11px] font-normal text-muted">#0001</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span className="size-2 shrink-0 rounded-full bg-accent" />
                <span className="truncate">Playing {preset.game}</span>
              </div>
            </div>
            <div
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-obsidian"
              style={{ backgroundColor: preset.accent }}
            >
              {preset.initials}
            </div>
          </div>

          <div className="relative mt-3 rounded-xl border border-hairline bg-raised p-4">
            <div className="mono text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
              Playing a game
            </div>
            <div className="mt-3 flex gap-3.5">
              <div
                className="relative flex size-[76px] shrink-0 items-center justify-center rounded-xl text-xl font-extrabold text-obsidian shadow-inner"
                style={{
                  background: `linear-gradient(145deg, ${preset.accent}, ${preset.accent}99 55%, #181a20)`,
                }}
              >
                {preset.initials}
                <span className="absolute -right-1 -bottom-1 size-3.5 rounded-full border-2 border-raised bg-accent" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-bold tracking-tight">{preset.game}</div>
                <div className="mt-0.5 truncate text-[13px] text-ink/90">{preset.details}</div>
                <div className="truncate text-[13px] text-muted">{preset.state}</div>
                <div className="mono mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1">
                    <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <circle cx="8" cy="8" r="6" />
                      <path d="M8 4.5V8l2.2 1.4" strokeLinecap="round" />
                    </svg>
                    {timerValue}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <circle cx="5.5" cy="5.5" r="2.2" />
                      <circle cx="10.5" cy="6.5" r="1.8" />
                      <path d="M2 13c.4-2 1.8-3 3.5-3s3.1 1 3.5 3M9 13c.2-1.3 1-2 2-2s1.7.6 2 2" strokeLinecap="round" />
                    </svg>
                    {preset.party[0]} of {preset.party[1]}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mono relative mt-3 flex items-center justify-between text-[10px] text-muted">
            <span>Read-only telemetry · C1–C6</span>
            <span>No memory access</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Preview a game activity">
        {PRESETS.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveId(item.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-accent/60 bg-accent/15 text-ink'
                  : 'border-hairline bg-surface text-muted hover:border-hairline hover:text-ink'
              }`}
            >
              {item.pill}
            </button>
          );
        })}
      </div>
    </div>
  );
}
