import { useEffect, useState } from 'react';
import { ExternalLink, Gamepad2, MoreHorizontal } from 'lucide-react';
import { isStrictHttpsUrl } from '@shared/pack-schema';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { ElapsedTimer } from '@/features/preview/ElapsedTimer';
import { cn } from '@/lib/utils';

export interface DiscordProfilePreviewData {
  gameName: string;
  details?: string;
  detailsUrl?: string;
  state?: string;
  stateUrl?: string;
  partySize?: [number, number];
  soloLocked?: boolean;
  startMs?: number | null;
  endMs?: number | null;
  largeImage?: string;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string;
  smallText?: string;
  smallUrl?: string;
  buttons?: Array<{ label: string; url: string }>;
}

function ArtworkThumbnail({
  src,
  alt,
  tooltipText,
  linkUrl,
  sizeClass,
}: {
  src?: string;
  alt: string;
  tooltipText?: string;
  linkUrl?: string;
  sizeClass: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const isHttp = Boolean(src && isStrictHttpsUrl(src) && !imgFailed);
  const hasLink = Boolean(linkUrl && isStrictHttpsUrl(linkUrl));

  const content = (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-muted/40',
        sizeClass,
        hasLink && 'cursor-pointer ring-1 ring-transparent hover:ring-primary/60'
      )}
    >
      {isHttp ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <Gamepad2 className="size-6 text-[var(--preview-text-muted)]" strokeWidth={1.75} />
      )}
      {hasLink ? (
        <ExternalLink
          className="absolute right-0.5 bottom-0.5 size-2.5 rounded-xs bg-black/60 p-0.5 text-white"
          strokeWidth={2}
        />
      ) : null}
    </div>
  );

  if (!tooltipText) return content;

  return (
    <Tooltip>
      <TooltipTrigger render={<div className="inline-flex">{content}</div>} />
      <TooltipPopup>{tooltipText}</TooltipPopup>
    </Tooltip>
  );
}

export function DiscordProfileCard({ data }: { data: DiscordProfilePreviewData }) {
  const showParty = Boolean(data.partySize && !data.soloLocked);
  const partyText = showParty && data.partySize ? ` (${data.partySize[0]} of ${data.partySize[1]})` : '';
  const hasDetailsUrl = Boolean(data.detailsUrl && isStrictHttpsUrl(data.detailsUrl));
  const hasStateUrl = Boolean(data.stateUrl && isStrictHttpsUrl(data.stateUrl));

  return (
    <div
      data-slot="discord-profile-card"
      className="flex flex-col gap-2.5 rounded-lg border border-[var(--preview-border)] bg-[var(--preview-card)] p-3"
    >
      <div className="flex items-center justify-between text-[var(--preview-text-muted)]">
        <span className="text-[11px] font-semibold tracking-wide uppercase">
          Playing
        </span>
        <MoreHorizontal className="size-3.5" strokeWidth={1.75} />
      </div>

      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <ArtworkThumbnail
            src={data.largeImage}
            alt={data.largeText ?? data.gameName}
            tooltipText={data.largeText ?? data.gameName}
            linkUrl={data.largeUrl}
            sizeClass="size-[60px] rounded-lg"
          />

          {data.smallImage ? (
            <div className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-[var(--preview-card)]">
              <ArtworkThumbnail
                src={data.smallImage}
                alt={data.smallText ?? 'Badge'}
                tooltipText={data.smallText}
                linkUrl={data.smallUrl}
                sizeClass="size-5 rounded-full"
              />
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="truncate text-[13px] font-semibold text-[var(--preview-text-primary)]">
            {data.gameName}
          </div>

          {data.details ? (
            <div
              className={cn(
                'flex items-center gap-1 truncate text-xs text-[var(--preview-text-primary)]',
                hasDetailsUrl && 'cursor-pointer hover:underline'
              )}
            >
              <span className="truncate">{data.details}</span>
              {hasDetailsUrl ? <ExternalLink className="size-2.5 shrink-0 opacity-75" /> : null}
            </div>
          ) : null}

          {data.state || partyText ? (
            <div
              data-slot="preview-state-line"
              className={cn(
                'flex items-center gap-1 truncate text-xs text-[var(--preview-text-muted)]',
                hasStateUrl && 'cursor-pointer hover:underline'
              )}
            >
              <span className="truncate">
                {data.state ?? ''}
                {partyText}
              </span>
              {hasStateUrl ? <ExternalLink className="size-2.5 shrink-0 opacity-75" /> : null}
            </div>
          ) : null}

          <ElapsedTimer
            startMs={data.startMs}
            endMs={data.endMs}
            className="mt-0.5 text-[var(--preview-text-muted)]"
          />
        </div>
      </div>

      {data.buttons && data.buttons.length > 0 ? (
        <div className="flex flex-col gap-1.5 pt-0.5">
          {data.buttons.slice(0, 2).map((btn, i) => (
            <div
              key={`${btn.label}-${i}`}
              className="flex h-8 items-center justify-center rounded-md bg-[var(--preview-button-bg)] px-3 text-xs font-medium text-[var(--preview-text-primary)] transition-colors hover:bg-[var(--preview-button-hover)]"
            >
              <span className="truncate">{btn.label}</span>
            </div>
          ))}
          <p className="text-[10px] text-[var(--preview-text-muted)]">
            Buttons are visible to other users on Discord.
          </p>
        </div>
      ) : null}
    </div>
  );
}
