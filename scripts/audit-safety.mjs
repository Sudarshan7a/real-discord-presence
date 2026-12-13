import fs from 'node:fs';
import path from 'node:path';

const SCAN_ROOTS = ['src', 'electron', 'sidecar'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'release', 'target', '.git']);
const ALLOWED_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.rs', '.html']);

const BANNED_RULES = [
  { id: 'MEM_RPM', label: 'ReadProcessMemory', pattern: /\bReadProcessMemory\b/g },
  { id: 'MEM_NT_RPM', label: 'NtReadVirtualMemory', pattern: /\bNtReadVirtualMemory\b/g },
  { id: 'MEM_VM_READ', label: 'PROCESS_VM_READ', pattern: /\bPROCESS_VM_READ\b/g },
  { id: 'INJ_VIRTUAL_ALLOC', label: 'VirtualAllocEx', pattern: /\bVirtualAllocEx\b/g },
  { id: 'INJ_REMOTE_THREAD', label: 'CreateRemoteThread', pattern: /\bCreateRemoteThread\b/g },
  { id: 'HOOK_SET_WIN', label: 'SetWindowsHookEx', pattern: /\bSetWindowsHookEx[AW]?\b/g },
  { id: 'ELECTRON_NODE_INT', label: 'nodeIntegration: true', pattern: /nodeIntegration\s*:\s*true/g },
  { id: 'ELECTRON_CTX_ISO', label: 'contextIsolation: false', pattern: /contextIsolation\s*:\s*false/g },
  { id: 'ELECTRON_WEB_SEC', label: 'webSecurity: false', pattern: /webSecurity\s*:\s*false/g },
  { id: 'RENDERER_DANGEROUS_HTML', label: 'dangerouslySetInnerHTML usage', pattern: /\bdangerouslySetInnerHTML\b/g, rendererOnly: true },
  { id: 'RENDERER_INNER_HTML', label: 'raw innerHTML assignment', pattern: /\.innerHTML\s*=/g, rendererOnly: true },
  { id: 'RENDERER_EXT_FONT_CDN', label: 'external font CDN reference', pattern: /fonts\.(?:googleapis|gstatic)\.com/gi, rendererOnly: true },
  { id: 'TLS_GLOBAL_DISABLE', label: 'NODE_TLS_REJECT_UNAUTHORIZED', pattern: /\bNODE_TLS_REJECT_UNAUTHORIZED\b/g },
  { id: 'WT_RESTRICTED_MAP', label: 'War Thunder /map_obj.json', pattern: /\/map_obj\.json/g },
  { id: 'DISCORD_TOKEN_MFA', label: 'Discord mfa token prefix', pattern: /['"`]mfa\.[A-Za-z0-9_-]*['"`]/g },
  { id: 'DISCORD_LEVELDB', label: 'Discord Local Storage leveldb access', pattern: /Local Storage[/\\]leveldb/gi },
];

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

function main() {
  const root = process.cwd();
  const files = [];
  for (const rel of SCAN_ROOTS) {
    walkFiles(path.join(root, rel), files);
  }

  const findings = [];
  for (const file of files) {
    const relFile = path.relative(root, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    const isRenderer = relFile.startsWith('src/renderer/') || relFile.startsWith('electron/renderer/');
    for (const rule of BANNED_RULES) {
      if (rule.rendererOnly && !isRenderer) continue;
      lines.forEach((line, idx) => {
        if (rule.pattern.test(line)) {
          findings.push({
            file: path.relative(root, file),
            line: idx + 1,
            rule: rule.label,
          });
        }
        rule.pattern.lastIndex = 0;
      });
    }
  }

  if (findings.length > 0) {
    console.error(`Safety audit FAILED (${findings.length} violation(s)):`);
    for (const f of findings) {
      console.error(`  - ${f.file}:${f.line} [${f.rule}]`);
    }
    process.exit(1);
  }

  console.log(`Safety audit PASSED (${files.length} files scanned across src/, electron/, sidecar/). Zero banned patterns.`);
}

main();
