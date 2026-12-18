import { useEffect, useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { isStrictHttpsUrl, type StatusDisplayType } from '@shared/pack-schema';

interface DiscordMemberRowProps {
  displayName?: string;
  gameName: string;
  gameIconUrl?: string | null;
  details?: string;
  state?: string;
  statusDisplayType: StatusDisplayType;
  activityType?: 0 | 2 | 3 | 5;
  hasRichMetadata?: boolean;
}

const ACTIVITY_VERB: Record<0 | 2 | 3 | 5, string> = {
  0: 'Playing',
  2: 'Listening to',
  3: 'Watching',
  5: 'Competing in',
};

export function DiscordMemberRow({
  displayName = 'Player',
  gameName,
  gameIconUrl,
  details,
  state,
  statusDisplayType,
  activityType = 0,
  hasRichMetadata = true,
}: DiscordMemberRowProps) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [gameIconUrl]);
  const showGameIcon = Boolean(gameIconUrl && isStrictHttpsUrl(gameIconUrl) && !imgFailed);
  let target = gameName;
  if (statusDisplayType === 1) {
    target = state?.trim() ? state : gameName;
  } else if (statusDisplayType === 2) {
    target = details?.trim() ? details : gameName;
  }

  const verb = ACTIVITY_VERB[activityType] ?? 'Playing';

  return (
    <div
      data-slot="discord-member-row"
      className="flex h-11 items-center gap-2.5 rounded-md bg-[var(--preview-surface)] px-2.5 select-none"
    >
      <div className="relative size-8 shrink-0 rounded-full bg-primary/25 text-center text-xs leading-8 font-semibold text-[var(--preview-text-primary)]">
        {displayName.slice(0, 2).toUpperCase()}
        <span
          className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-[var(--preview-surface)]"
          style={{ backgroundColor: 'var(--discord-online)' }}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] leading-tight font-semibold text-[var(--preview-text-primary)]">
          {displayName}
        </div>
        <div
          data-slot="member-row-subtitle"
          className="truncate text-[12px] leading-tight text-[var(--preview-text-muted)]"
        >
          <span>{verb} </span>
          <span className="font-semibold">{target}</span>
        </div>
      </div>

      {showGameIcon ? (
        <img
          src={gameIconUrl ?? undefined}
          alt=""
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="size-4 shrink-0 rounded-xs object-cover"
        />
      ) : hasRichMetadata ? (
        <Gamepad2
          className="size-3.5 shrink-0 text-[var(--preview-text-muted)]"
          strokeWidth={1.75}
        />
      ) : null}
    </div>
  );
}
