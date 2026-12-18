import crypto from 'node:crypto';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

function createDevCspPlugin(nonce: string): Plugin {
  return {
    name: 'gpe-dev-csp-nonce',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`)
          .replace("style-src-elem 'self'", `style-src-elem 'self' 'nonce-${nonce}'`)
          .replace(
            "connect-src 'self'",
            "connect-src 'self' ws://localhost:* http://localhost:* ws://127.0.0.1:* http://127.0.0.1:*"
          );
      },
    },
  };
}

export default defineConfig(({ command }) => {
  const isServe = command === 'serve';
  const devCspNonce = isServe ? crypto.randomBytes(16).toString('base64') : undefined;

  return {
    main: {
      build: {
        outDir: resolve(__dirname, 'dist/electron/main'),
        emptyOutDir: true,
        externalizeDeps: true,
        rolldownOptions: {
          input: resolve(__dirname, 'electron/main/index.ts'),
        },
      },
    },
    preload: {
      build: {
        outDir: resolve(__dirname, 'dist/electron'),
        emptyOutDir: false,
        externalizeDeps: true,
        rolldownOptions: {
          input: resolve(__dirname, 'electron/preload.ts'),
        },
      },
    },
    renderer: {
      root: resolve(__dirname, 'src/renderer'),
      resolve: {
        alias: {
          '@': resolve(__dirname, 'src/renderer'),
          '@shared': resolve(__dirname, 'src/shared'),
        },
      },
      html: devCspNonce ? { cspNonce: devCspNonce } : undefined,
      plugins: [
        react(),
        tailwindcss(),
        ...(devCspNonce ? [createDevCspPlugin(devCspNonce)] : []),
      ],
      build: {
        outDir: resolve(__dirname, 'dist/electron/renderer'),
        target: 'chrome130',
        rolldownOptions: {
          input: resolve(__dirname, 'src/renderer/index.html'),
        },
      },
    },
  };
});
