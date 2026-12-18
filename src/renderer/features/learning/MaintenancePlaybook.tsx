import { BookMarked, Check, Copy, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DISCORD_CHANGE_PLAYBOOK,
  KNOWLEDGE_SOURCES,
} from '@/features/learning/learningGuideData';

export function MaintenancePlaybook() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, cmd: string) => {
    await navigator.clipboard.writeText(cmd);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Where We Learned Everything */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <BookMarked className="size-4 text-primary" strokeWidth={1.75} />
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Where This Knowledge Came From (Official Specs, APIs &amp; Live Inspection)
            </h3>
            <p className="text-xs text-muted-foreground">
              Every protocol rule, URL, game telemetry format, and Windows API used in this repository.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {KNOWLEDGE_SOURCES.map((src) => (
            <div
              key={src.id}
              className="flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-3.5"
            >
              <div className="text-xs font-semibold text-foreground">{src.topic}</div>
              <div className="text-[11px] font-medium text-primary">{src.origin}</div>
              <p className="text-xs text-muted-foreground">{src.howWeVerifiedIt}</p>
              <div className="flex flex-col gap-1 rounded-lg border border-border/70 bg-background/70 p-2">
                {src.urlsOrArtifacts.map((u) => (
                  <code key={u} className="font-mono text-[10px] text-foreground/90 break-all">
                    {u}
                  </code>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* What If Discord Changes Something? */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <Wrench className="size-4 text-warning" strokeWidth={1.75} />
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              What If Discord Changes Something? — Repair Playbook
            </h3>
            <p className="text-xs text-muted-foreground">
              Match the symptom you see to the exact files, symbols, and PowerShell verification command.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {DISCORD_CHANGE_PLAYBOOK.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-foreground">{item.scenario}</h4>
                <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                  {item.id}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
                  <div className="text-[10px] font-semibold text-muted-foreground uppercase">
                    Symptoms
                  </div>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-foreground/90">
                    {item.symptoms.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  <div className="mt-2 text-[10px] font-semibold text-muted-foreground uppercase">
                    Where to Check
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{item.whereToCheck}</p>
                </div>

                <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
                  <div className="text-[10px] font-semibold text-muted-foreground uppercase">
                    Exact Files &amp; Symbols to Edit
                  </div>
                  <ul className="mt-1 space-y-1 font-mono text-[10px] text-primary">
                    {item.filesToEdit.map((f) => (
                      <li key={f} className="break-all">
                        {f}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 text-[10px] font-semibold text-muted-foreground uppercase">
                    How to Fix
                  </div>
                  <p className="mt-0.5 text-[11px] text-foreground/90">{item.howToFix}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/70 px-3 py-1.5">
                <code className="font-mono text-[11px] text-foreground">{item.verifyCommand}</code>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void handleCopy(item.id, item.verifyCommand)}
                >
                  {copiedId === item.id ? (
                    <Check className="size-3" strokeWidth={1.75} />
                  ) : (
                    <Copy className="size-3" strokeWidth={1.75} />
                  )}
                  <span>{copiedId === item.id ? 'Copied' : 'Copy Verify Cmd'}</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
