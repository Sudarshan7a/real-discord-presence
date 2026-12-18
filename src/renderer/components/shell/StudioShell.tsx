import { useEffect, useState } from 'react';
import { Group, Panel, useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import { PaneSeparator } from '@/components/shell/PaneSeparator';
import { StageComposer } from '@/features/composer/StageComposer';
import { FlowTimeline } from '@/features/flow/FlowTimeline';
import { LibraryToolbar } from '@/features/library/LibraryToolbar';
import { type LibraryFilterMode } from '@/features/library/types';
import { useLibraryCatalog } from '@/features/library/useLibraryCatalog';
import { VirtualCoverGrid } from '@/features/library/VirtualCoverGrid';
import { VirtualSidebarList } from '@/features/library/VirtualSidebarList';
import { DiscordLivePreview } from '@/features/preview/DiscordLivePreview';
import { LearningCenter } from '@/features/learning/LearningCenter';
import { RoiCalibrationStudio } from '@/features/vision/RoiCalibrationStudio';
import { useShellStore } from '@/store/useShellStore';

export function StudioShell() {
  const sidebarRef = usePanelRef();
  const inspectorRef = usePanelRef();
  const activeWorkspace = useShellStore((s) => s.activeWorkspace);
  const libraryViewMode = useShellStore((s) => s.libraryViewMode);
  const setSidebarCollapsed = useShellStore((s) => s.setSidebarCollapsed);
  const setInspectorCollapsed = useShellStore((s) => s.setInspectorCollapsed);
  const registerPanelControllers = useShellStore((s) => s.registerPanelControllers);

  const [filterMode, setFilterMode] = useState<LibraryFilterMode>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const { filteredItems, filteredCount, totalCount } = useLibraryCatalog(filterMode, filterQuery);

  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: 'presence-studio-shell-v3',
    storage: localStorage,
  });

  useEffect(() => {
    registerPanelControllers({
      toggleSidebar: () => {
        const panel = sidebarRef.current;
        if (!panel) return;
        if (panel.isCollapsed()) panel.expand();
        else panel.collapse();
      },
      toggleInspector: () => {
        const panel = inspectorRef.current;
        if (!panel) return;
        if (panel.isCollapsed()) panel.expand();
        else panel.collapse();
      },
    });
    return () => registerPanelControllers(null);
  }, [inspectorRef, registerPanelControllers, sidebarRef]);

  return (
    <Group
      id="presence-studio-shell-v3"
      orientation="horizontal"
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
      resizeTargetMinimumSize={{ fine: 8, coarse: 16 }}
      className="min-h-0 flex-1"
    >
      <Panel
        id="sidebar"
        panelRef={sidebarRef}
        defaultSize={248}
        minSize={204}
        maxSize={360}
        collapsible
        collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size"
        onResize={(size) => setSidebarCollapsed(size.asPercentage === 0)}
        data-tour="sidebar"
        className="flex flex-col bg-sidebar"
      >
        <LibraryToolbar
          compact
          filterMode={filterMode}
          onFilterModeChange={setFilterMode}
          query={filterQuery}
          onQueryChange={setFilterQuery}
          filteredCount={filteredCount}
          totalCount={totalCount}
        />
        <VirtualSidebarList items={filteredItems} />
      </Panel>

      <PaneSeparator id="sep-left" />

      <Panel
        id="stage"
        minSize={440}
        groupResizeBehavior="preserve-relative-size"
        className="flex flex-col bg-background"
      >
        {libraryViewMode === 'grid' && activeWorkspace === 'stage' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <LibraryToolbar
              filterMode={filterMode}
              onFilterModeChange={setFilterMode}
              query={filterQuery}
              onQueryChange={setFilterQuery}
              filteredCount={filteredCount}
              totalCount={totalCount}
            />
            <VirtualCoverGrid items={filteredItems} />
          </div>
        ) : activeWorkspace === 'flows' ? (
          <FlowTimeline />
        ) : activeWorkspace === 'roi-studio' ? (
          <RoiCalibrationStudio />
        ) : activeWorkspace === 'learn' ? (
          <LearningCenter />
        ) : (
          <StageComposer />
        )}
      </Panel>

      <PaneSeparator id="sep-right" />

      <Panel
        id="inspector"
        panelRef={inspectorRef}
        defaultSize={332}
        minSize={296}
        maxSize={420}
        collapsible
        collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size"
        onResize={(size) => setInspectorCollapsed(size.asPercentage === 0)}
        data-tour="preview"
        className="bg-sidebar"
      >
        <DiscordLivePreview />
      </Panel>
    </Group>
  );
}
