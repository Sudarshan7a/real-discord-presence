import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SCAN_ROOTS = ['src', 'electron', 'sidecar'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'release', 'target', '.git']);
const ALLOWED_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.rs', '.html']);

const OFFICIAL_SHM_FILE = 'sidecar/presence-vision-sidecar/src/official_shm.rs';
const OFFICIAL_SHM_ALLOWLIST = [
  'Local\\\\IRSDKMemMapFileName',
  'MumbleLink',
  'acpmf_physics',
  'acpmf_graphics',
  'acpmf_static',
];

const BANNED_RULES = [
  { id: 'MEM_RPM', label: 'ReadProcessMemory', pattern: /\bReadProcessMemory\b/g },
  { id: 'MEM_WPM', label: 'WriteProcessMemory', pattern: /\bWriteProcessMemory\b/g },
  { id: 'MEM_NT_RPM', label: 'NtReadVirtualMemory', pattern: /\bNtReadVirtualMemory\b/g },
  { id: 'MEM_VM_READ', label: 'PROCESS_VM_READ', pattern: /\bPROCESS_VM_READ\b/g },
  { id: 'INJ_VIRTUAL_ALLOC', label: 'VirtualAllocEx', pattern: /\bVirtualAllocEx\b/g },
  { id: 'INJ_REMOTE_THREAD', label: 'CreateRemoteThread', pattern: /\bCreateRemoteThread\b/g },
  { id: 'HOOK_SET_WIN', label: 'SetWindowsHookEx', pattern: /\bSetWindowsHookEx[AW]?\b/g },
  { id: 'INJ_LOAD_LIBRARY', label: 'LoadLibrary injection call', pattern: /\bLoadLibrary[AW]?\s*\(/g },
  { id: 'SHELL_TRUE', label: 'Unsafe shell: true spawn', pattern: /\bshell\s*:\s*true\b/g },
  { id: 'UNSAFE_EVAL', label: 'Dynamic eval() call', pattern: /\beval\s*\(/g },
  { id: 'UNSAFE_NEW_FN', label: 'Dynamic new Function()', pattern: /\bnew\s+Function\s*\(/g },
  { id: 'ELECTRON_NODE_INT', label: 'nodeIntegration: true', pattern: /nodeIntegration\s*:\s*true/g },
  { id: 'ELECTRON_CTX_ISO', label: 'contextIsolation: false', pattern: /contextIsolation\s*:\s*false/g },
  { id: 'ELECTRON_WEB_SEC', label: 'webSecurity: false', pattern: /webSecurity\s*:\s*false/g },
  { id: 'RENDERER_DANGEROUS_HTML', label: 'dangerouslySetInnerHTML usage', pattern: /\bdangerouslySetInnerHTML\b/g, rendererOnly: true },
  { id: 'RENDERER_INNER_HTML', label: 'raw innerHTML assignment', pattern: /\.innerHTML\s*=/g, rendererOnly: true },
  { id: 'RENDERER_OUTER_HTML', label: 'raw outerHTML assignment', pattern: /\.outerHTML\s*=/g, rendererOnly: true },
  { id: 'RENDERER_EXT_FONT_CDN', label: 'external font CDN reference', pattern: /fonts\.(?:googleapis|gstatic)\.com/gi, rendererOnly: true },
  { id: 'TLS_GLOBAL_DISABLE', label: 'NODE_TLS_REJECT_UNAUTHORIZED', pattern: /\bNODE_TLS_REJECT_UNAUTHORIZED\b/g },
  { id: 'WT_RESTRICTED_MAP', label: 'War Thunder /map_obj.json', pattern: /\/map_obj\.json/g },
  { id: 'DISCORD_TOKEN_MFA', label: 'Discord mfa token prefix', pattern: /['"`]mfa\.[A-Za-z0-9_-]*['"`]/g },
  { id: 'DISCORD_LEVELDB', label: 'Discord Local Storage leveldb access', pattern: /Local Storage[/\\]leveldb/gi },
  { id: 'DISCORD_QUEST_API', label: 'Discord Quests API reference', pattern: /discord\.com\/api\/v\d+\/quests/gi },
];

const STUB_RUST_BANNED = [
  { label: 'Banned stub Rust symbol ReadProcessMemory', pattern: /\bReadProcessMemory\b/ },
  { label: 'Banned stub Rust symbol WriteProcessMemory', pattern: /\bWriteProcessMemory\b/ },
  { label: 'Banned stub Rust symbol OpenProcess', pattern: /\bOpenProcess\b/ },
  { label: 'Banned stub Rust symbol TcpStream', pattern: /\bTcpStream\b/ },
  { label: 'Banned stub Rust symbol UdpSocket', pattern: /\bUdpSocket\b/ },
  { label: 'Banned stub Rust symbol reqwest', pattern: /\breqwest\b/ },
  { label: 'Banned stub Rust symbol RegSetValue', pattern: /\bRegSetValue/ },
  { label: 'Banned stub Rust symbol SetWindowsHookEx', pattern: /\bSetWindowsHookEx/ },
];

const BANNED_RUST_SHM_RE = /\bOpenFileMapping[AW]?\b/g;

function walkFiles(dir, acc) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (ALLOWED_EXTS.has(path.extname(entry.name).toLowerCase())) {
      acc.push(full);
    }
  }
}

function checkOfficialShmFile(relFile, content, lines, findings) {
  const quotedStrings = [];
  const strRe = /"([^"]+)"/g;
  let m;
  while ((m = strRe.exec(content)) !== null) {
    if (m[1].includes('IRSDK') || m[1].includes('Mumble') || m[1].startsWith('acpmf_')) {
      quotedStrings.push(m[1]);
    }
  }
  for (const s of quotedStrings) {
    if (!OFFICIAL_SHM_ALLOWLIST.includes(s)) {
      findings.push({
        file: relFile,
        line: 1,
        rule: `Non-allowlisted SHM mapping name: ${s}`,
      });
    }
  }
  lines.forEach((line, idx) => {
    if (/\bOpenFileMappingA\b/.test(line)) {
      findings.push({
        file: relFile,
        line: idx + 1,
        rule: 'Use allowlisted OpenFileMappingW only in official_shm.rs',
      });
    }
  });
}

export function runSafetyAudit(rootDir = process.cwd()) {
  const files = [];
  for (const rel of SCAN_ROOTS) {
    walkFiles(path.join(rootDir, rel), files);
  }

  const findings = [];
  for (const file of files) {
    const relFile = path.relative(rootDir, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    const isRenderer = relFile.startsWith('src/renderer/') || relFile.startsWith('electron/renderer/');

    for (const rule of BANNED_RULES) {
      if (rule.rendererOnly && !isRenderer) continue;
      lines.forEach((line, idx) => {
        if (rule.pattern.test(line)) {
          findings.push({
            file: relFile,
            line: idx + 1,
            rule: rule.label,
          });
        }
        rule.pattern.lastIndex = 0;
      });
    }

    if (relFile === OFFICIAL_SHM_FILE) {
      checkOfficialShmFile(relFile, content, lines, findings);
    } else {
      lines.forEach((line, idx) => {
        if (BANNED_RUST_SHM_RE.test(line)) {
          findings.push({
            file: relFile,
            line: idx + 1,
            rule: 'OpenFileMappingW permitted only in official_shm.rs',
          });
        }
        BANNED_RUST_SHM_RE.lastIndex = 0;
      });
    }

    if (relFile.startsWith('src/v4/engines/c1-')) {
      lines.forEach((line, idx) => {
        if (/0\.0\.0\.0/.test(line)) {
          findings.push({
            file: relFile,
            line: idx + 1,
            rule: 'C1 adapter must bind strictly to 127.0.0.1 (never 0.0.0.0)',
          });
        }
      });
    }

    if (relFile.startsWith('sidecar/presence-stub/src/')) {
      lines.forEach((line, idx) => {
        for (const r of STUB_RUST_BANNED) {
          if (r.pattern.test(line)) {
            findings.push({ file: relFile, line: idx + 1, rule: r.label });
          }
        }
      });
    }
  }

  const stubCargo = path.join(rootDir, 'sidecar/presence-stub/Cargo.toml');
  if (fs.existsSync(stubCargo)) {
    const cargoText = fs.readFileSync(stubCargo, 'utf8');
    if (/(reqwest|tokio|hyper|winapi|windows-sys)/i.test(cargoText)) {
      findings.push({
        file: 'sidecar/presence-stub/Cargo.toml',
        line: 1,
        rule: 'Unexpected network/Win32 dependency in zero-dependency presence-stub Cargo.toml',
      });
    }
  }

  const stubMgrFile = path.join(rootDir, 'src/core/stub-process-manager.ts');
  if (fs.existsSync(stubMgrFile)) {
    const mgrText = fs.readFileSync(stubMgrFile, 'utf8');
    if (!mgrText.includes('assertContainedPath') || !mgrText.includes('shell: false')) {
      findings.push({
        file: 'src/core/stub-process-manager.ts',
        line: 1,
        rule: 'StubProcessManager missing containment guard or shell: false invariant',
      });
    }
  }

  return { filesScanned: files.length, findings };
}

const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntry) {
  const targetRoot = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  const { filesScanned, findings } = runSafetyAudit(targetRoot);
  if (findings.length > 0) {
    console.error(`Safety audit FAILED (${findings.length} violation(s)):`);
    for (const f of findings) {
      console.error(`  - ${f.file}:${f.line} [${f.rule}]`);
    }
    process.exit(1);
  }
  console.log(
    `Safety audit PASSED (${filesScanned} files scanned across src/, electron/, sidecar/). Zero banned patterns.`
  );
}
