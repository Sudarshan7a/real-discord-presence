import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const DETECTABLE_URL = 'https://discord.com/api/v10/applications/detectable';
const EXCLUSIONS_URL = 'https://discord.com/api/v10/games/detectable/exclusions';
const FETCH_TIMEOUT_MS = 10_000;
const DISCORD_CLIENTS = ['Discord', 'DiscordPTB', 'DiscordCanary', 'Vesktop', 'Equibop'];
const ANTICHEAT_TARGETS = ['vgc', 'vgtray.exe', 'BEService', 'EasyAntiCheat_EOS', 'FACEITService', 'SGuard64.exe'];
const EXCLUDED_EXE_RE =
  /(?:-test\.exe$|crashhandler|crashreporter|unins|setup|updater|launcher|eac_launcher|beservice|easyanticheat|vgc\.exe$|vgtray\.exe$|sguard64\.exe$|faceitservice\.exe$)/i;

const loadManifest = () =>
  JSON.parse(fs.readFileSync(new URL('../src/shared/starter10-manifest.json', import.meta.url), 'utf8'));

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'GamePresenceLauncher/4.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeExclusions(raw) {
  const out = [];
  const push = (v, isRegex = false) => {
    if (typeof v !== 'string' || !v.trim()) return;
    const t = v.trim();
    out.push(isRegex && !t.startsWith('/') ? `/${t}/i` : t);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') push(item);
      else if (item && typeof item === 'object' && (!item.os || item.os === 'win32')) {
        push(item.executable ?? item.name);
        push(item.pattern, true);
      }
    }
    return out;
  }
  if (raw && typeof raw === 'object') {
    for (const v of raw.executables ?? []) push(v);
    for (const v of raw.exclusions ?? []) push(v);
    for (const v of raw.patterns ?? []) push(v, true);
  }
  return out;
}

function isExcluded(rawName, exclusions) {
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return true;
  const norm = trimmed.replace(/^>+/, '').replace(/^[/\\]+/, '').replace(/\\/g, '/');
  if (!norm || /^[A-Za-z]:/.test(norm) || norm.includes('..') || !norm.toLowerCase().endsWith('.exe')) return true;
  const lower = norm.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  if (EXCLUDED_EXE_RE.test(lower) || EXCLUDED_EXE_RE.test(base)) return true;
  return exclusions.some((rule) => {
    const t = rule.trim();
    if (!t) return false;
    if (t.startsWith('/') && t.lastIndexOf('/') > 0) {
      const i = t.lastIndexOf('/');
      try {
        const re = new RegExp(t.slice(1, i), t.slice(i + 1) || 'i');
        return re.test(norm) || re.test(base);
      } catch {
        return false;
      }
    }
    const r = t.replace(/^>+/, '').replace(/^[/\\]+/, '').replace(/\\/g, '/').toLowerCase();
    return r === lower || r === base;
  });
}

function pickCandidate(executables, exclusions) {
  const win32 = (Array.isArray(executables) ? executables : []).filter(
    (e) => e && e.os === 'win32' && !e.is_launcher && typeof e.name === 'string' && e.name.trim().length > 0
  );
  const valid = win32
    .filter((e) => !isExcluded(e.name, exclusions))
    .map((e) => {
      const name = e.name.trim().replace(/^>+/, '').replace(/^[/\\]+/, '').replace(/\\/g, '/');
      const args = typeof e.arguments === 'string' && e.arguments.trim() ? e.arguments.trim() : null;
      const base = (name.split('/').pop() ?? name).toLowerCase();
      const score = (!args ? 40 : 0) + (base.endsWith('-shipping.exe') ? 25 : 0) + (name.includes('/') ? 15 : 0) - Math.max(0, Math.floor((name.length - 40) / 10));
      return { name, arguments: args, score };
    })
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return { win32NonLauncherCount: win32.length, selected: valid[0] ?? null };
}

function encodeFrame(op, payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  const buf = Buffer.allocUnsafe(8 + data.length);
  buf.writeInt32LE(op, 0);
  buf.writeInt32LE(data.length, 4);
  data.copy(buf, 8);
  return buf;
}

function probePipe(index, clientId) {
  return new Promise((resolve) => {
    const pipePath = process.platform === 'win32' ? `\\\\.\\pipe\\discord-ipc-${index}` : `/tmp/discord-ipc-${index}`;
    const socket = net.connect(pipePath);
    let done = false;
    let buf = Buffer.alloc(0);
    const finish = (res, clean = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (clean) socket.end(); else socket.destroy();
      resolve(res);
    };
    const timer = setTimeout(() => finish(null), 600);
    socket.on('error', (err) => finish(err.code === 'EACCES' || err.code === 'EPERM' ? { index, status: 'access_denied' } : null));
    socket.once('connect', () => {
      try { socket.write(encodeFrame(0, { v: 1, client_id: clientId })); } catch { finish(null); }
    });
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 8) {
        const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        const raw = buf.subarray(8, 8 + len).toString('utf8');
        buf = buf.subarray(8 + len);
        try {
          const msg = JSON.parse(raw);
          if (msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            try { socket.write(encodeFrame(2, {})); } catch { /* ignore */ }
            finish({ index, status: 'available', username: msg.data?.user?.username ?? null }, true);
            return;
          }
        } catch { /* ignore */ }
      }
    });
    socket.once('close', () => finish(null));
  });
}

async function runPowerShellJson(command) {
  if (process.platform !== 'win32') return null;
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { shell: false, windowsHide: true, timeout: 6000 }
  );
  return stdout.trim() ? JSON.parse(stdout.trim()) : null;
}

async function inspectDiscordProcesses() {
  const namesLiteral = DISCORD_CLIENTS.map((n) => `'${n}'`).join(',');
  const ps = `$el=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);` +
    `$ps=@(Get-Process -ErrorAction SilentlyContinue | Where-Object { @(${namesLiteral}) -contains $_.ProcessName } | ForEach-Object {` +
    `$den=$false;$pth=$null;try{$pth=$_.MainModule.FileName}catch{$den=$true};` +
    `[PSCustomObject]@{name="$($_.ProcessName).exe";pid=$_.Id;path=$pth;accessDenied=$den}});` +
    `[PSCustomObject]@{nodeElevated=$el;processes=$ps} | ConvertTo-Json -Compress -Depth 3`;
  try {
    const res = await runPowerShellJson(ps);
    const procs = Array.isArray(res?.processes) ? res.processes : res?.processes ? [res.processes] : [];
    return { nodeElevated: Boolean(res?.nodeElevated), processes: procs };
  } catch {
    return { nodeElevated: false, processes: [] };
  }
}

async function inspectAntiCheat() {
  const ps = `$p=@(Get-Process -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName);` +
    `$s=@(Get-Service -ErrorAction SilentlyContinue | Where-Object {$_.Status -eq 'Running'} | Select-Object -ExpandProperty Name);` +
    `@($p+$s) | Sort-Object -Unique | ConvertTo-Json -Compress`;
  try {
    const list = await runPowerShellJson(ps);
    const activeSet = new Set((Array.isArray(list) ? list : []).map((x) => String(x).toLowerCase().replace(/\.exe$/, '')));
    return ANTICHEAT_TARGETS.map((name) => ({ name, active: activeSet.has(name.toLowerCase().replace(/\.exe$/, '')) }));
  } catch {
    return ANTICHEAT_TARGETS.map((name) => ({ name, active: false }));
  }
}

async function checkToolVersion(bin) {
  try {
    const { stdout } = await execFileAsync(bin, ['--version'], { shell: false, windowsHide: true, timeout: 4000 });
    return stdout.trim() || '(unknown)';
  } catch (err) {
    return `NOT FOUND (${err instanceof Error ? err.message : String(err)})`;
  }
}

async function main() {
  const manifest = loadManifest();
  console.log('=== Phase N0 Read-Only Native Detection Diagnostics ===\n');

  let catalog = null;
  let exclusions = [];
  try {
    const [catRaw, excRaw] = await Promise.all([fetchJson(DETECTABLE_URL), fetchJson(EXCLUSIONS_URL)]);
    if (Array.isArray(catRaw)) catalog = catRaw;
    exclusions = normalizeExclusions(excRaw);
    console.log(`[Catalog] Live fetch OK: ${catalog?.length ?? 0} apps, ${exclusions.length} exclusion rules`);
  } catch (err) {
    console.log(`[Catalog] OFFLINE FALLBACK (${err instanceof Error ? err.message : String(err)})`);
  }

  const byId = new Map((catalog ?? []).map((a) => [a.id, a]));
  const byName = new Map((catalog ?? []).map((a) => [String(a.name ?? '').toLowerCase(), a]));

  console.log('\n--- 1. Starter 10 Catalog Inspection ---');
  for (const entry of manifest) {
    const app = byId.get(entry.applicationId) ?? byName.get(entry.name.toLowerCase()) ?? null;
    const steamIds = (app?.third_party_skus ?? []).filter((s) => String(s.distributor).toLowerCase() === 'steam' && s.id).map((s) => s.id);
    const steamAppId = steamIds.length ? steamIds.join(',') : (entry.fallbackSteamAppId ?? '(none)');
    if (app) {
      const picked = pickCandidate(app.executables, exclusions);
      const idNote = app.id === entry.applicationId ? '' : ` [CATALOG_ID_MISMATCH=${app.id}]`;
      console.log(`${String(entry.order).padStart(2, ' ')}. ${entry.packId} | appId=${entry.applicationId}${idNote} | win32Count=${picked.win32NonLauncherCount} | exe=${picked.selected?.name ?? '(none)'} | args=${picked.selected?.arguments ?? '(none)'} | steamAppId=${steamAppId}`);
    } else {
      const args = entry.fallbackArguments.length ? entry.fallbackArguments.join(' ') : '(none)';
      console.log(`${String(entry.order).padStart(2, ' ')}. ${entry.packId} | appId=${entry.applicationId} | win32Count=offline(${entry.fallbackRelativePath ? 1 : 0}) | exe=${entry.fallbackRelativePath ?? '(none)'} | args=${args} | steamAppId=${steamAppId}`);
    }
  }

  const [procInfo, pipesRaw, acStatus, rustcVer, cargoVer] = await Promise.all([
    inspectDiscordProcesses(),
    Promise.all(Array.from({ length: 10 }, (_, i) => probePipe(i, manifest[0].applicationId))),
    inspectAntiCheat(),
    checkToolVersion('rustc'),
    checkToolVersion('cargo'),
  ]);
  const pipes = pipesRaw.filter(Boolean);

  console.log('\n--- 2. Discord Processes & UAC Elevation Parity ---');
  console.log(`Current Node process elevated (Admin): ${procInfo.nodeElevated ? 'YES (WARNING)' : 'NO'}`);
  if (procInfo.processes.length === 0) console.log('Running Discord clients: (none detected)');
  for (const p of procInfo.processes) console.log(`  - ${p.name} (PID ${p.pid}) path=${p.path ?? '(inaccessible)'} accessDenied=${p.accessDenied}`);
  const mismatch = procInfo.nodeElevated || pipes.some((p) => p.status === 'access_denied') || (!procInfo.nodeElevated && procInfo.processes.some((p) => p.accessDenied));
  console.log(mismatch ? 'WARNING: UAC ELEVATION MISMATCH DETECTED! Run both Discord Desktop and this launcher non-elevated.' : 'UAC Parity: OK (non-elevated parity confirmed).');

  console.log('\n--- 3. Discord Named Pipes (discord-ipc-0..9) ---');
  if (pipes.length === 0) console.log('Active IPC pipes: (none detected — is Discord Desktop running?)');
  for (const p of pipes) console.log(`  - \\\\.\\pipe\\discord-ipc-${p.index} status=${p.status}${p.username ? ` user=${p.username}` : ''}`);
  if (pipes.length > 1) console.log(`WARNING: ${pipes.length} active Discord IPC pipes detected (> 1). Multi-client ambiguity active.`);

  console.log('\n--- 4. Active Anti-Cheat Runtimes (Read-Only) ---');
  for (const a of acStatus) console.log(`  - ${a.name}: ${a.active ? 'ACTIVE' : 'inactive'}`);

  console.log('\n--- 5. Rust Toolchain (Phase N3 Readiness) ---');
  console.log(`rustc: ${rustcVer}\ncargo: ${cargoVer}`);
}

main().catch((err) => { console.error('diag:native failed:', err); process.exit(1); });
