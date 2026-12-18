import { useEffect } from 'react';
import { executeAction, getActionContext, STUDIO_ACTIONS } from '@/actions/actionRegistry';
import { useShellStore } from '@/store/useShellStore';

function normalizeKey(e: KeyboardEvent): string | null {
  const key = e.key;
  if (key === 'Control' || key === 'Meta' || key === 'Shift' || key === 'Alt') {
    return null;
  }
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');

  let normalized = key;
  if (key.length === 1) normalized = key.toUpperCase();
  else if (key === ' ') normalized = 'Space';

  parts.push(normalized);
  return parts.join('+');
}

function isEditableTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.getAttribute('contenteditable') === 'true') return true;
  return false;
}

function hasBlockingModalOpen(): boolean {
  return Boolean(
    document.querySelector('[data-slot="dialog-popup"], [data-slot="alert-dialog-popup"]')
  );
}

export function useGlobalHotkeys(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const chord = normalizeKey(e);
      if (!chord) return;

      const editable = isEditableTarget(document.activeElement);
      if (editable && chord !== 'Mod+K' && chord !== 'Mod+Enter' && chord !== 'Escape') {
        return;
      }

      if (chord === 'Escape' && useShellStore.getState().isCommandPaletteOpen) {
        e.preventDefault();
        useShellStore.getState().setCommandPaletteOpen(false);
        return;
      }

      const modalOpen = hasBlockingModalOpen();
      if (modalOpen && chord !== 'Mod+K') {
        return;
      }

      const match = STUDIO_ACTIONS.find(
        (action) => action.shortcut?.toLowerCase() === chord.toLowerCase()
      );
      if (!match) return;

      const ctx = getActionContext();
      if (match.when && !match.when(ctx)) return;

      e.preventDefault();
      void executeAction(match.id);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
