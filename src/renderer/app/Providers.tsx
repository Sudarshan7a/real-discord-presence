import { useEffect, type ReactNode } from 'react';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { CSPProvider } from '@base-ui/react/csp-provider';
import { AnchoredToastProvider, ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { mountPresenceBridge } from '@/store/presenceBridge';
import { useThemeStore } from '@/store/useThemeStore';

interface ProvidersProps {
  children: ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  const reducedMotion = useThemeStore((s) => s.reducedMotion);

  useEffect(() => mountPresenceBridge(), []);

  return (
    <CSPProvider disableStyleElements>
      <AnimateUIProvider tempo={0.8} reducedMotion={reducedMotion}>
        <TooltipProvider delay={300}>
          <ToastProvider position="bottom-right">
            <AnchoredToastProvider>
              <div
                id="app-root"
                className="relative isolate flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground"
              >
                {children}
              </div>
            </AnchoredToastProvider>
          </ToastProvider>
        </TooltipProvider>
      </AnimateUIProvider>
    </CSPProvider>
  );
}
