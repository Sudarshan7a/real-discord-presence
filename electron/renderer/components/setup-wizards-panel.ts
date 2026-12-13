import type { RendererStore } from '../state/store';
import { ICONS, makeIcon } from '../utils/icons';

export function mountSetupWizardsPanel(store: RendererStore): void {
  const hostEl = document.getElementById('v3-wizards-slot') as HTMLElement;
  if (!hostEl) return;

  let gsiStatus = 'Click to install gamestate_integration_realpresence.cfg into your Steam cfg folder.';
  let forzaStatus = 'Required only if running the Microsoft Store / Xbox App UWP build of Forza Horizon.';
  let forzaCmd = 'CheckNetIsolation LoopbackExempt -a -n="Microsoft.SunriseBaseGame_8wekyb3d8bbwe"';
  let parityStatus = 'Click Check to verify launcher & Discord Desktop admin privilege parity.';
  let parityMismatch = false;

  async function refreshParity(): Promise<void> {
    try {
      const res = await window.presenceApi.checkElevationParity();
      parityMismatch = res.mismatch;
      parityStatus = res.summary;
      const arb = await window.presenceApi.getArbitratorState();
      store.setArbitrator(arb);
      render();
    } catch {
      parityStatus = 'Elevation check unavailable.';
      render();
    }
  }

  function render(): void {
    hostEl.textContent = '';

    // 1. Admin Elevation Parity Diagnostic
    const parityCard = document.createElement('div');
    parityCard.className = `wizard-card${parityMismatch ? ' wizard-warn' : ''}`;
    const pHead = document.createElement('div');
    pHead.className = 'wizard-head';
    pHead.appendChild(makeIcon(ICONS.ShieldAlert, 13));
    const pTitle = document.createElement('strong');
    pTitle.textContent = 'Windows Admin Elevation Parity';
    const pBtn = document.createElement('button');
    pBtn.type = 'button';
    pBtn.className = 'btn btn-ghost btn-sm';
    pBtn.textContent = 'Check';
    pBtn.addEventListener('click', () => void refreshParity());
    pHead.append(pTitle, pBtn);
    const pDesc = document.createElement('div');
    pDesc.className = 'muted-small';
    pDesc.textContent = parityStatus;
    parityCard.append(pHead, pDesc);
    hostEl.appendChild(parityCard);

    // 2. Valve GSI 1-Click Config Installer (CS2 & Dota 2)
    const gsiCard = document.createElement('div');
    gsiCard.className = 'wizard-card';
    const gTitle = document.createElement('strong');
    gTitle.textContent = 'Valve GSI Installer (CS2 & Dota 2)';
    const gBtns = document.createElement('div');
    gBtns.className = 'tool-buttons';

    const cs2Btn = document.createElement('button');
    cs2Btn.type = 'button';
    cs2Btn.className = 'btn btn-secondary btn-sm';
    cs2Btn.textContent = 'Install CS2 GSI';
    cs2Btn.addEventListener('click', async () => {
      const res = await window.presenceApi.installValveGsi('cs2');
      gsiStatus = res.installed ? `Installed CS2 GSI -> ${res.path}` : (res.error ?? 'Cancelled.');
      render();
    });

    const dotaBtn = document.createElement('button');
    dotaBtn.type = 'button';
    dotaBtn.className = 'btn btn-secondary btn-sm';
    dotaBtn.textContent = 'Install Dota 2 GSI';
    dotaBtn.addEventListener('click', async () => {
      const res = await window.presenceApi.installValveGsi('dota2');
      gsiStatus = res.installed ? `Installed Dota 2 GSI -> ${res.path}` : (res.error ?? 'Cancelled.');
      render();
    });
    gBtns.append(cs2Btn, dotaBtn);

    const gDesc = document.createElement('div');
    gDesc.className = 'muted-small';
    gDesc.textContent = gsiStatus;
    gsiCard.append(gTitle, gBtns, gDesc);
    hostEl.appendChild(gsiCard);

    // 3. Forza Horizon UWP Loopback Exemption
    const forzaCard = document.createElement('div');
    forzaCard.className = 'wizard-card';
    const fHead = document.createElement('div');
    fHead.className = 'wizard-head';
    const fTitle = document.createElement('strong');
    fTitle.textContent = 'Forza MS Store Loopback';
    const fCheckBtn = document.createElement('button');
    fCheckBtn.type = 'button';
    fCheckBtn.className = 'btn btn-ghost btn-sm';
    fCheckBtn.textContent = 'Verify';
    fCheckBtn.addEventListener('click', async () => {
      const res = await window.presenceApi.checkForzaLoopback();
      forzaCmd = res.command;
      forzaStatus = res.details;
      render();
    });
    fHead.append(fTitle, fCheckBtn);

    const cmdRow = document.createElement('div');
    cmdRow.className = 'wizard-cmd-row';
    const code = document.createElement('code');
    code.className = 'wizard-code';
    code.textContent = forzaCmd;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost btn-sm';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => {
      void navigator.clipboard.writeText(forzaCmd);
      copyBtn.textContent = 'Copied';
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1500);
    });
    cmdRow.append(code, copyBtn);

    const fDesc = document.createElement('div');
    fDesc.className = 'muted-small';
    fDesc.textContent = forzaStatus;
    forzaCard.append(fHead, cmdRow, fDesc);
    hostEl.appendChild(forzaCard);

    // 4. Cluster D Borderless Windowed Reminder
    const dxCard = document.createElement('div');
    dxCard.className = 'wizard-card';
    const dxTitle = document.createElement('strong');
    dxTitle.textContent = 'Cluster D Display Mode Tip';
    const dxDesc = document.createElement('div');
    dxDesc.className = 'muted-small';
    dxDesc.textContent =
      'For Vision OCR sidecar titles running legacy DX11, set the game to Borderless Windowed (or DX12/Vulkan) so Windows Graphics Capture never sees a blank exclusive-fullscreen frame.';
    dxCard.append(dxTitle, dxDesc);
    hostEl.appendChild(dxCard);
  }

  render();
  void refreshParity();
}
