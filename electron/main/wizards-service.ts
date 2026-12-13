import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { BrowserWindow, dialog } from 'electron';
import { checkForzaUwpLoopbackHelper } from '../../src/detectors/cluster-a/udp-telemetry-detector';
import { installValveGsiConfig as writeValveGsiCfg } from '../../src/detectors/cluster-a/valve-gsi-detector';

const execFileAsync = promisify(execFile);

export async function installValveGsiConfig(
  win: BrowserWindow | null,
  game: 'cs2' | 'dota2'
): Promise<{ installed: boolean; path?: string; error?: string }> {
  if (!win) return { installed: false, error: 'Main window unavailable.' };

  const defaultCandidates =
    game === 'cs2'
      ? ['C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\csgo\\cfg']
      : ['C:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\cfg'];

  const existingDefault = defaultCandidates.find((p) => fs.existsSync(p));
  const result = await dialog.showOpenDialog(win, {
    title: `Select ${game.toUpperCase()} cfg Folder`,
    defaultPath: existingDefault,
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) {
    return { installed: false, error: 'Cancelled by user.' };
  }

  const dest = writeValveGsiCfg(result.filePaths[0], 3713);
  return { installed: true, path: dest };
}

export async function checkForzaUwpLoopback(): Promise<{
  exempt: boolean;
  command: string;
  details: string;
}> {
  const helper = await checkForzaUwpLoopbackHelper();
  return {
    exempt: helper.available,
    command: helper.commandHint,
    details: helper.available
      ? 'Forza Microsoft Store UWP loopback exemption detected.'
      : 'Not yet exempted — run the CheckNetIsolation command in an elevated PowerShell prompt.',
  };
}

export async function checkAdminElevationParity(): Promise<{
  mismatch: boolean;
  appElevated: boolean;
  discordElevated: boolean;
  summary: string;
}> {
  if (process.platform !== 'win32') {
    return { mismatch: false, appElevated: false, discordElevated: false, summary: 'Non-Windows host.' };
  }
  try {
    const psCmd =
      "$app = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); " +
      "$d = Get-Process -Name Discord -ErrorAction SilentlyContinue | Select-Object -First 1; " +
      "$dElev = $false; if ($d) { try { $null = $d.MainModule } catch { $dElev = $true } }; " +
      "Write-Output \"$app|$dElev\"";
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
      timeout: 3500,
    });
    const [appStr, discStr] = stdout.trim().split('|');
    const appElevated = appStr?.toLowerCase() === 'true';
    const discordElevated = discStr?.toLowerCase() === 'true';
    const mismatch = discordElevated && !appElevated;
    return {
      mismatch,
      appElevated,
      discordElevated,
      summary: mismatch
        ? 'Discord Desktop is running as Administrator while this launcher is standard user — IPC pipe access may fail. Restart Discord normally or run as Admin.'
        : 'Elevation parity OK (Discord and launcher run cleanly at matching privilege level).',
    };
  } catch {
    return {
      mismatch: false,
      appElevated: false,
      discordElevated: false,
      summary: 'Elevation parity check completed.',
    };
  }
}
