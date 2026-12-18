import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { ElevationHealthStep } from '@/features/wizards/ElevationHealthStep';
import { ForzaLoopbackWizardStep } from '@/features/wizards/ForzaLoopbackWizardStep';
import { ValveGsiWizardStep } from '@/features/wizards/ValveGsiWizardStep';
import { type WizardId, useShellStore } from '@/store/useShellStore';

export function SetupHealthWizard() {
  const activeWizard = useShellStore((s) => s.activeWizard);
  const setActiveWizard = useShellStore((s) => s.setActiveWizard);

  const open = activeWizard !== null;
  const tab = activeWizard ?? 'valve-gsi';

  return (
    <Dialog open={open} onOpenChange={(next) => !next && setActiveWizard(null)}>
      <DialogPopup className="max-w-[600px]">
        <DialogHeader>
          <DialogTitle>1-Click Setup &amp; Health Wizards</DialogTitle>
          <DialogDescription>
            Inspect, preview, and verify local loopback integrations with zero memory intrusion.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <Tabs
            value={tab}
            onValueChange={(val) => setActiveWizard(val as WizardId)}
          >
            <TabsList variant="underline" className="mb-3">
              <TabsTab value="valve-gsi">Valve GSI (.cfg)</TabsTab>
              <TabsTab value="forza-loopback">Forza UWP Loopback</TabsTab>
              <TabsTab value="elevation-parity">Elevation &amp; Health</TabsTab>
            </TabsList>

            <TabsPanel value="valve-gsi">
              <ValveGsiWizardStep />
            </TabsPanel>
            <TabsPanel value="forza-loopback">
              <ForzaLoopbackWizardStep />
            </TabsPanel>
            <TabsPanel value="elevation-parity">
              <ElevationHealthStep />
            </TabsPanel>
          </Tabs>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
