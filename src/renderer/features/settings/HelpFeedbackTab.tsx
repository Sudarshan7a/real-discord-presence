import { useEffect, useState } from 'react';
import { Bug, ExternalLink, Gamepad2, MessageSquare, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';

const REPO_URL = 'https://github.com/Sudarshan7a/real-discord-presence';

interface AppMeta {
  appVersion: string;
  osPlatform: string;
  activeGameId: string | null;
}

function buildBugReportUrl(meta: AppMeta): string {
  const params = new URLSearchParams({
    template: 'bug_report.yml',
    app_version: meta.appVersion,
    game_title: meta.activeGameId ?? '',
    steps: `Environment: osPlatform=${meta.osPlatform}, appVersion=${meta.appVersion}\n\n1. \n2. \n3. `,
  });
  return `${REPO_URL}/issues/new?${params.toString()}`;
}

function buildDossierRequestUrl(): string {
  const params = new URLSearchParams({
    template: 'feature_request.yml',
    title: '[Dossier]: ',
    summary: 'Requesting a new game pack / V4 dossier.',
  });
  return `${REPO_URL}/issues/new?${params.toString()}`;
}

export function HelpFeedbackTab() {
  const [meta, setMeta] = useState<AppMeta>({
    appVersion: '4.0.0',
    osPlatform: 'win32',
    activeGameId: null,
  });

  useEffect(() => {
    void window.presenceApi?.getAppMeta().then((res) => {
      if (res) setMeta(res);
    });
  }, []);

  const openUrl = (url: string) => {
    void window.presenceApi?.openExternalLink(url);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-border bg-card/50 p-3 text-[11px] text-muted-foreground">
        Links open in your default browser via an allowlisted{' '}
        <span className="font-mono text-foreground">https://github.com/</span> handler. Pre-filled
        reports include only <span className="font-mono text-foreground">appVersion</span>,{' '}
        <span className="font-mono text-foreground">osPlatform</span>, and active game ID—never
        local paths, usernames, or tokens.
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          size="sm"
          variant="outline"
          className="justify-between"
          onClick={() => openUrl(buildBugReportUrl(meta))}
        >
          <span className="flex items-center gap-2">
            <Bug className="size-3.5" strokeWidth={1.75} />
            Report a Bug
          </span>
          <ExternalLink className="size-3 text-muted-foreground" strokeWidth={1.75} />
        </Button>

        <Button
          size="sm"
          variant="outline"
          className="justify-between"
          onClick={() => openUrl(buildDossierRequestUrl())}
        >
          <span className="flex items-center gap-2">
            <Gamepad2 className="size-3.5" strokeWidth={1.75} />
            Request a Game Dossier
          </span>
          <ExternalLink className="size-3 text-muted-foreground" strokeWidth={1.75} />
        </Button>

        <Button
          size="sm"
          variant="outline"
          className="justify-between"
          onClick={() => openUrl(`${REPO_URL}/discussions`)}
        >
          <span className="flex items-center gap-2">
            <MessageSquare className="size-3.5" strokeWidth={1.75} />
            GitHub Discussions
          </span>
          <ExternalLink className="size-3 text-muted-foreground" strokeWidth={1.75} />
        </Button>

        <Button
          size="sm"
          variant="outline"
          className="justify-between"
          onClick={() => openUrl(`${REPO_URL}/releases`)}
        >
          <span className="flex items-center gap-2">
            <Tag className="size-3.5" strokeWidth={1.75} />
            Release Notes
          </span>
          <ExternalLink className="size-3 text-muted-foreground" strokeWidth={1.75} />
        </Button>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-muted-foreground font-mono tabular-nums">
        <span>v{meta.appVersion}</span>
        <span>platform: {meta.osPlatform}</span>
      </div>
    </div>
  );
}
