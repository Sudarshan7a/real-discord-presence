import { ArrowLeft, BookOpen, Compass, Cpu, FileCode2, Keyboard, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { ArchitectureDeepDive } from '@/features/learning/ArchitectureDeepDive';
import { FunctionEncyclopedia } from '@/features/learning/FunctionEncyclopedia';
import {
  CLUSTER_DOT_LEGEND,
  FEATURE_GUIDE_CARDS,
  SHORTCUT_CHEAT_SHEET,
  type FeatureGuideCard,
} from '@/features/learning/learningGuideData';
import { MaintenancePlaybook } from '@/features/learning/MaintenancePlaybook';
import { cn } from '@/lib/utils';
import { type LearnTabId, useShellStore } from '@/store/useShellStore';

export function LearningCenter() {
  const activeLearnTab = useShellStore((s) => s.activeLearnTab);
  const setActiveLearnTab = useShellStore((s) => s.setActiveLearnTab);
  const setWorkspace = useShellStore((s) => s.setWorkspace);
  const setSignalInspectorOpen = useShellStore((s) => s.setSignalInspectorOpen);
  const setSettingsOpen = useShellStore((s) => s.setSettingsOpen);
  const setActiveWizard = useShellStore((s) => s.setActiveWizard);
  const startTour = useShellStore((s) => s.startTour);

  const runFeatureAction = (target?: FeatureGuideCard['targetAction']) => {
    if (!target) return;
    if (target === 'stage' || target === 'flows' || target === 'roi-studio') {
      setWorkspace(target);
    } else if (target === 'inspector') {
      setWorkspace('stage');
      setSignalInspectorOpen(true);
    } else if (target === 'settings') {
      setSettingsOpen(true);
    } else if (target === 'wizard-gsi') {
      setActiveWizard('valve-gsi');
    } else if (target === 'tour') {
      startTour(0);
    }
  };

  return (
    <div data-slot="learning-center" className="flex h-full min-h-0 flex-col bg-background">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg border border-border bg-card">
            <BookOpen className="size-4 text-primary" strokeWidth={1.75} />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-foreground">
              Presence Studio · Learning Center &amp; Architecture Manual
            </h1>
            <p className="text-[11px] text-muted-foreground">
              Every dot color, feature, under-the-hood pipeline, function reference, and Discord maintenance playbook.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button size="xs" variant="default" onClick={() => startTour(0)}>
            <Compass className="size-3.5" strokeWidth={1.75} />
            <span>Start Guided Tour</span>
          </Button>
          <Button size="xs" variant="outline" onClick={() => setWorkspace('stage')}>
            <ArrowLeft className="size-3.5" strokeWidth={1.75} />
            <span>Back to Stage</span>
          </Button>
        </div>
      </div>

      {/* Main Content */}
      <Tabs
        value={activeLearnTab}
        onValueChange={(val) => setActiveLearnTab(val as LearnTabId)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="border-b border-border px-5 pt-2">
          <TabsList variant="underline">
            <TabsTab value="guide" className="gap-1.5">
              <BookOpen className="size-3.5" strokeWidth={1.75} />
              <span>How to Use &amp; Dot Guide</span>
            </TabsTab>
            <TabsTab value="under-the-hood" className="gap-1.5">
              <Cpu className="size-3.5" strokeWidth={1.75} />
              <span>Under the Hood</span>
            </TabsTab>
            <TabsTab value="functions" className="gap-1.5">
              <FileCode2 className="size-3.5" strokeWidth={1.75} />
              <span>Every Function</span>
            </TabsTab>
            <TabsTab value="discord-changes" className="gap-1.5">
              <Wrench className="size-3.5" strokeWidth={1.75} />
              <span>Sources &amp; Discord Changes</span>
            </TabsTab>
          </TabsList>
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="p-5">
            <TabsPanel value="guide" className="flex flex-col gap-6">
              {/* Colored Dots Legend */}
              <section className="flex flex-col gap-2.5">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    1. Left Sidebar Colored Dots &amp; Detection Clusters
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Every dot next to a game in the left rail (and pill in Cover Grid) tells you which automatic telemetry engine reads that game’s live status.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
                  {CLUSTER_DOT_LEGEND.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={cn('size-2.5 rounded-full', c.dotCssClass)} />
                          <span className="text-xs font-semibold text-foreground">{c.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" size="sm" className="text-[10px]">
                            {c.dotColorLabel}
                          </Badge>
                          <Badge variant="secondary" size="sm" className="font-mono text-[10px]">
                            {c.cardPill}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-xs text-foreground/90">{c.plainSummary}</p>
                      <p className="text-[11px] text-muted-foreground">{c.howItDetects}</p>
                      <div className="rounded-lg border border-border/70 bg-background/60 p-2">
                        <div className="text-[10px] font-semibold text-muted-foreground uppercase">
                          Requirements Before Use
                        </div>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-foreground/85">
                          {c.requirements.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Examples: <span className="text-foreground/90">{c.exampleGames.join(', ')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Feature Manuals */}
              <section className="flex flex-col gap-2.5">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    2. Features &amp; How to Use Presence Studio to Its Fullest
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Step-by-step explanations of Stage Composer, Advanced RPC, State Flow Timeline, Console Bridge, Process Stub, Arbitrator, and V4 Tools.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {FEATURE_GUIDE_CARDS.map((card) => (
                    <div
                      key={card.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-card/50 p-4"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-foreground">{card.title}</h3>
                          <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                            {card.badge}
                          </Badge>
                        </div>
                        <p className="text-xs text-foreground/90">{card.plainSummary}</p>
                        <p className="text-[11px] text-muted-foreground">{card.howItWorks}</p>
                        <ol className="list-decimal space-y-1 pl-4 text-[11px] text-foreground/85">
                          {card.stepsToUse.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ol>
                      </div>

                      {card.targetAction ? (
                        <div className="pt-1">
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => runFeatureAction(card.targetAction)}
                          >
                            {card.targetActionLabel ?? 'Open Feature'}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>

              {/* Keyboard Shortcuts */}
              <section className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <Keyboard className="size-4 text-primary" strokeWidth={1.75} />
                  <h2 className="text-sm font-semibold text-foreground">
                    3. Keyboard Shortcuts Cheat Sheet
                  </h2>
                </div>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-card/80 text-[11px] text-muted-foreground">
                      <tr className="border-b border-border">
                        <th className="px-3 py-2 font-medium">Shortcut</th>
                        <th className="px-3 py-2 font-medium">Action</th>
                        <th className="px-3 py-2 font-medium">Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {SHORTCUT_CHEAT_SHEET.map((row) => (
                        <tr key={row.keys} className="bg-background/40">
                          <td className="px-3 py-1.5 font-mono text-[11px] font-semibold text-primary">
                            {row.keys}
                          </td>
                          <td className="px-3 py-1.5 text-foreground">{row.action}</td>
                          <td className="px-3 py-1.5 text-muted-foreground">{row.where}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </TabsPanel>

            <TabsPanel value="under-the-hood">
              <ArchitectureDeepDive />
            </TabsPanel>

            <TabsPanel value="functions">
              <FunctionEncyclopedia />
            </TabsPanel>

            <TabsPanel value="discord-changes">
              <MaintenancePlaybook />
            </TabsPanel>
          </div>
        </ScrollArea>
      </Tabs>
    </div>
  );
}
