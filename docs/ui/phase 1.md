Save this as **`docs/ui/01-renderer-scaffold-and-csp.md`** and feed it directly to your coding agent as the first UI implementation milestone.

---

```markdown
<!-- 01-renderer-scaffold-and-csp.md -->
# Phase UI-01 Specification: Renderer Scaffold, Library Bootstrap & Strict Electron CSP

**Target Deliverable:** Migrate/configure the Electron renderer to a production-grade **React 19 + TypeScript (strict) + Tailwind CSS v4 + `coss ui` (Base UI) + `Animate UI`** foundation via `electron-vite`, while preserving 100% of the existing Main process, Preload contract (`src/shared/ipc-contract.ts`), Rust Vision Sidecar, and Section 3 security/anti-cheat invariants.

**Handoff Rule for Coding Agent:** Do not hand-build generic UI primitives (buttons, dialogs, popovers, tabs, switches, sliders, toasts, command palettes). All base primitives come from the `@coss` registry (Base UI) and are selectively animated via `@animate-ui/cli`. Keep every authored module under **300 LOC**.

---

## 1. Non-Negotiable Architecture & Security Invariants

Every configuration file and component introduced in this phase MUST pass `pnpm run audit:safety`:

1. **Package Manager:** Use `pnpm` exclusively. Never generate `package-lock.json` or `yarn.lock`.
2. **Electron Hardening:** Main `BrowserWindow` MUST keep `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, and `sandbox: true` (unless preload explicitly requires otherwise—never expose Node APIs to the renderer). All Main ↔ Renderer communication goes strictly through typed `window.presenceApi` defined in `src/shared/ipc-contract.ts`.
3. **Strict CSP (Zero `'unsafe-inline'` Scripts, Zero External CDNs):**
   - No Google Fonts CDN, no remote script/style fetches.
   - Fonts (`Inter Variable`, `JetBrains Mono`) MUST be bundled locally.
   - Base UI's runtime `<style>` element injection MUST be disabled via `<CSPProvider disableStyleElements>` so `style-src-elem 'self'` never triggers CSP violations.
4. **Zero Unsafe HTML Injection:** Ban `dangerouslySetInnerHTML` and raw `innerHTML` everywhere in `src/renderer/`.
5. **External URL Validation:** Any clickable preview link (`details_url`, `state_url`) or external artwork (`WebP`/`AVIF`/`GIF`) MUST validate `https://` strictly and open externally via a sanitized Main-process IPC handler—never `window.open()` with arbitrary schemes.

---

## 2. Verified Dependency & CLI Bootstrap Plan

Install only the dependencies required for Phase UI-01 through UI-02 first (feature-specific engines like `@tanstack/react-virtual`, `fuzzysort`, and `@dnd-kit/core` can be installed now or in their respective phases).

### A. Core Runtime & Styling Packages
```bash
# UI Runtime & State
pnpm add react react-dom zustand lucide-react motion @animate-ui/react

# Local Offline Fonts (Zero CDN calls)
pnpm add @fontsource-variable/inter @fontsource/jetbrains-mono

# Build & Styling Tooling
pnpm add -D electron-vite @vitejs/plugin-react tailwindcss @tailwindcss/vite @types/react @types/react-dom

```

### B. Optional AI Coding Agent Skill (Strongly Recommended)

Install the official `coss ui` agent skill so coding agents automatically follow Base UI composition rules (`render` prop instead of Radix `asChild`, `DialogHeader`/`DialogPanel`/`DialogFooter`, `Select` items-first pattern) instead of hallucinating Radix props:

```bash
pnpm dlx skills add cosscom/ui

```

### C. `components.json` Registry Configuration

Place `components.json` at repo root pointing to `src/renderer/` and registering `@coss`:

```json
{
  "$schema": "[https://ui.shadcn.com/schema.json](https://ui.shadcn.com/schema.json)",
  "style": "new-york",
  "rsc": false,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/renderer/styles/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "registries": {
    "@coss": "[https://coss.com/ui/r/](https://coss.com/ui/r/){name}.json"
  }
}

```

*Note: Verify Node.js `>= 22.12` is active before running `@animate-ui/cli` in Phase UI-02.*

---

## 3. Target Repository Layout (Phase UI-01 Scope)

```text
├── electron.vite.config.ts           # Unified main / preload / renderer Vite config
├── tsconfig.json                     # Project references or strict TS config with @/* -> src/renderer/*
├── components.json                   # shadcn CLI + @coss registry config
└── src/
    ├── main/                         # Untouched Electron main process & Discord IPC
    ├── preload/                      # Untouched typed window.presenceApi bridge
    ├── shared/                       # Untouched Zod schemas & ipc-contract.ts
    └── renderer/
        ├── index.html                # Strict CSP <meta>, data-theme="obsidian", root mount
        ├── main.tsx                  # Local font imports, React 19 createRoot
        ├── app/
        │   ├── App.tsx               # Shell placeholder + theme/CSP smoke-test harness
        │   └── Providers.tsx         # CSPProvider + AnimateUIProvider + ToastProviders
        ├── lib/
        │   └── utils.ts              # cn() helper (clsx + tailwind-merge)
        └── styles/
            └── globals.css           # @import "tailwindcss", Base UI scrollbar rule, font vars

```

---

## 4. Implementation Blueprint & Critical Integration Contracts

### 4.1 `electron.vite.config.ts`

Configure three isolated build targets:

* **`main`**: `externalizeDepsPlugin()` with existing Main entry point (`src/main/index.ts`). Preserve native Node modules (`node:net`, `node:fs`, `node:child_process`) for Windows named pipes and the Rust sidecar.
* **`preload`**: `externalizeDepsPlugin()` targeting `src/preload/index.ts`.
* **`renderer`**:
* Plugins: `[react(), tailwindcss()]` (using `@tailwindcss/vite` directly—**do not** add `tailwind.config.js` or PostCSS config).
* Resolve alias: `'@': resolve(__dirname, 'src/renderer')` and `'@shared': resolve(__dirname, 'src/shared')`.
* Build target: Chromium version matching your installed Electron runtime so modern CSS (`oklch()`, `color-mix()`, CSS Anchor Positioning) passes through unpolyfilled.



### 4.2 Strict Content Security Policy (`src/renderer/index.html`)

Configure a strict production CSP policy (with a dev-only relaxation handled in Main via `session.defaultSession.webRequest.onHeadersReceived` if Vite HMR requires WebSocket localhost):

* `default-src 'self'`
* `script-src 'self'`
* `style-src-elem 'self'` (strict—no inline `<style>` tags!)
* `style-src-attr 'unsafe-inline'` *(only if required for dynamic GPU transform/virtualizer coordinates—avoid inline `<style>` elements completely; client-side JS `.style` mutations by Motion/TanStack Virtual do not trigger `style-src-elem`)*
* `font-src 'self' data:`
* `img-src 'self' data: blob: https:` *(required for external Discord Rich Presence WebP/AVIF/GIF preview artwork & local cover art)*
* `connect-src 'self'` *(renderer never calls external APIs or localhost game ports directly; Main process handles all Cluster A/B/C/D I/O)*

Set default attributes on `<html>`:
`<html lang="en" class="dark" data-theme="obsidian" data-density="comfortable" data-window-focused="true">`

### 4.3 Base UI Root Stacking & CSP Wiring (`src/renderer/app/Providers.tsx`)

Two mandatory Base UI requirements prevent invisible bugs later:

1. **Disable Inline `<style>` Injection:** Wrap the entire tree in `<CSPProvider disableStyleElements>` imported from `@base-ui/react/csp-provider` (or `@coss/ui/base-ui/csp-provider` if using the `@coss/ui` package re-export to prevent duplicate Base UI instances).
2. **Root Stacking Isolation:** Wrap application content inside `<div id="app-root" className="relative isolate flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">`. Setting `isolation: isolate` creates an explicit root stacking context so Base UI portaled overlays (Dialogs, Popovers, Context Menus, Command Palette, Toasts) always render cleanly above app chrome without z-index wars.
3. **Global Motion Tempo:** Wrap children in `<AnimateUIProvider tempo={0.8}>` (from `@animate-ui/react/provider`) so all desktop interactions feel 20% snappier than marketing-web defaults.

### 4.4 Base Stylesheet & Local Font Wiring (`src/renderer/styles/globals.css`)

* Import `@fontsource-variable/inter` and `@fontsource/jetbrains-mono` in `src/renderer/main.tsx` (only the weights needed: `400`, `500`, `600` for JetBrains Mono; full variable range for Inter).
* In `globals.css`:
1. Start with `@import "tailwindcss";`
2. Define the mandatory Base UI CSP scrollbar fallback class so `ScrollArea` and `Select` hide native scrollbars without injecting `<style>` tags:
```css
.base-ui-disable-scrollbar {
  scrollbar-width: none;
}
.base-ui-disable-scrollbar::-webkit-scrollbar {
  display: none;
}

```


3. Map `coss ui`'s exact font contract inside `@theme inline`:
* `--font-sans: "Inter Variable", "Inter", system-ui, -apple-system, sans-serif;`
* `--font-heading: var(--font-sans);`
* `--font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;`


4. Apply desktop-native body defaults:
* `user-select: none` on chrome (opt-in `select-text` on inputs, preview text, and debug logs).
* `overflow: hidden` on `html, body` (scroll belongs strictly inside pane containers).
* `-webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;`
* Mandatory `.tabular-nums` utility rule (`font-variant-numeric: tabular-nums;`) ready for all timers, scores, IPC latency, and ROI coordinates.





### 4.5 Window Focus / Blur & Electron Packaging Check

* Ensure Main process emits window focus/blur events (`window:focus-changed`) over preload so `Providers.tsx` toggles `document.documentElement.dataset.windowFocused = isFocused ? "true" : "false"`.
* Verify `electron-builder` packaging config still bundles `out/main`, `out/preload`, `out/renderer`, and optional `extraResources` (`sidecar/presence-vision-sidecar.exe`) cleanly without breaking portable `.exe` or NSIS installer builds.

---

## 5. Verification & Exit Gates (Must Pass Before Phase UI-02)

The coding agent MUST verify all 6 gates before marking Phase UI-01 complete:

* [ ] `pnpm run dev` launches Electron with React 19 + Tailwind v4 HMR active and zero console errors.
* [ ] DevTools Console shows **zero CSP violation warnings** when rendering a Base UI `ScrollArea` and `Dialog` under `style-src-elem 'self'`.
* [ ] DevTools Network tab confirms **zero external font/CDN requests**; `Inter Variable` and `JetBrains Mono` load from local bundled WOFF2 assets.
* [ ] `window.presenceApi` TypeScript definitions compile under `strict: true` (`pnpm run typecheck`) with zero `any` leaks.
* [ ] `pnpm run audit:safety` passes 100% with zero security or CSP regressions.
* [ ] `pnpm run build` outputs clean production bundles for `main`, `preload`, and `renderer`.