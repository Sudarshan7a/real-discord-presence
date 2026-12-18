import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Optional Authenticode signing hook invoked by electron-builder afterPack.
 * Signs the Electron executable and optional presence-vision-sidecar.exe when
 * CSC_LINK / WIN_CSC_LINK and signtool.exe are configured.
 */
export default async function afterPackSignHook(context) {
  const certPath = process.env.WIN_CSC_LINK || process.env.CSC_LINK;
  const certPass = process.env.WIN_CSC_KEY_PASSWORD || process.env.CSC_KEY_PASSWORD || '';
  if (!certPath) {
    console.log('[sign-hook] Skipping Authenticode signing (no WIN_CSC_LINK/CSC_LINK set).');
    return;
  }

  const appOutDir = context.appOutDir;
  const targets = [
    path.join(appOutDir, `${context.packager.appInfo.productFilename}.exe`),
    path.join(appOutDir, 'resources', 'sidecar', 'presence-vision-sidecar.exe'),
    path.join(appOutDir, 'resources', 'sidecar', 'presence-stub.exe'),
  ].filter((p) => fs.existsSync(p));

  for (const bin of targets) {
    console.log(`[sign-hook] Signing ${bin}`);
    const args = ['sign', '/f', certPath, '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256'];
    if (certPass) args.push('/p', certPass);
    args.push(bin);
    execFileSync('signtool.exe', args, { stdio: 'inherit' });
  }
}
