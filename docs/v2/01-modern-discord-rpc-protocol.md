# Phase V2-1: Modern Discord RPC Protocol & Multi-Pipe Transport

## 1. Goal & Non-Goals

### Goal
Upgrade `src/discord/ipc-client.ts` and `src/discord/payload-sanitizer.ts` to support the full modern Discord Rich Presence specification and deterministic socket testing:
1. Full Activity Types: `0` (Playing), `2` (Listening), `3` (Watching), `5` (Competing).
2. **`status_display_type`**: `0` (App Name), `1` (State), `2` (Details) — controls compact sidebar text on Discord.
3. **Clickable URLs**: `details_url`, `state_url`, `large_url`, `small_url`.
4. **Small badge overlay**: `small_image` + `small_text` + `small_url`.
5. **Countdown & Progress Bar timestamps**: `timestamps.start` and/or `timestamps.end`.
6. **Optional experimental `name` override** (opt-in flag; per-game `clientId` remains primary reliable mechanism).
7. **Multi-Discord Pipe Discovery & Pinning**: probe `discord-ipc-0`..`9` to list active clients (Stable/PTB/Canary) and allow pinning a preferred pipe index.
8. **IPC Frame Trace Ring Buffer**: capture the last 25 outbound/inbound RPC frames (sanitized) for live debugging in Phase V2-6.
9. **Mock IPC Server Test Harness**: full unit test coverage without requiring Discord Desktop to be running in CI.

### Non-Goals
- Do **not** change `LibraryStore` schema or UI components yet (Phases V2-2 and V2-4).

---

## 2. Exact File Delta

### CREATE
- `src/discord/pipe-discovery.ts` — Non-destructive probe of `discord-ipc-0..9` returning active pipes, usernames, and access-denied (`EACCES`) flags
- `tests/mock-discord-ipc.ts` — Local named-pipe / Unix socket mock server speaking Discord's 8-byte `UInt32LE` binary protocol
- `tests/ipc-client.test.ts` — Automated tests for handshake, `SET_ACTIVITY` ACK/ERROR, partial chunk reassembly, `PING`/`PONG`, and timeout handling

### MODIFY
- `src/shared/types.ts` — Expand `RawActivityInput`, `SanitizedActivityPayload`, add `StatusDisplayType`, `IpcTraceEntry`, `DiscoveredPipe`
- `src/discord/payload-sanitizer.ts` — Validate and emit all modern RPC fields
- `src/discord/ipc-client.ts` — Add preferred `pipeIndex`, frame trace ring buffer, and injectable `pipeBasePath` for tests

---

## 3. Data & Interface Contracts

### 3.1 Modern Activity Types (`src/shared/types.ts`)
```ts
export type ActivityType = 0 | 2 | 3 | 5;
export type StatusDisplayType = 0 | 1 | 2; // 0 = Name, 1 = State, 2 = Details

export interface RawActivityInput {
  name?: string; // Optional experimental override
  type?: ActivityType;
  statusDisplayType?: StatusDisplayType;
  details?: string;
  detailsUrl?: string;
  state?: string;
  stateUrl?: string;
  startTimestamp?: number;
  endTimestamp?: number;
  largeImage?: string;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string;
  smallText?: string;
  smallUrl?: string;
  partySize?: [number, number];
  buttons?: PresenceButton[];
}

export interface SanitizedActivityPayload {
  name?: string;
  type: ActivityType;
  status_display_type?: StatusDisplayType;
  details?: string;
  details_url?: string;
  state?: string;
  state_url?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    large_url?: string;
    small_image?: string;
    small_text?: string;
    small_url?: string;
  };
  party?: {
    id: string;
    size: [number, number];
  };
  buttons?: PresenceButton[];
}

export interface DiscoveredPipe {
  pipeIndex: number;
  status: 'available' | 'access_denied';
  username?: string;
  userId?: string;
}

export interface IpcTraceEntry {
  at: number;
  direction: 'out' | 'in';
  opcode: number;
  cmd?: string;
  evt?: string;
  nonce?: string;
  payload: unknown;
}
```

---

## 4. Implementation Specification & Edge Cases

### 4.1 Strict Payload Sanitizer Rules (`src/discord/payload-sanitizer.ts`)
1. **Text fields (`details`, `state`, `large_text`, `small_text`, `name`):**
   - Trim whitespace. Omit if empty.
   - If length === `1`, pad with trailing space (`"${s} "`) so Discord's 2-character minimum never triggers `INVALID_ACTIVITY`.
   - Truncate at `128` characters.
2. **Activity & Status Display Types:**
   - Whitelist `type` to `[0, 2, 3, 5]`; default `0`.
   - Whitelist `status_display_type` to `[0, 1, 2]`; omit if undefined.
3. **URL fields (`details_url`, `state_url`, `large_url`, `small_url`):**
   - Must parse via `new URL(val)` with protocol `https:` or `http:`, max length `512`.
   - Only emit `details_url` if `details` is present; only emit `state_url` if `state` is present.
   - Only emit `large_url` if `large_image` is present; only emit `small_url` if `small_image` is present.
4. **Image fields (`large_image`, `small_image`):**
   - Accept Portal asset keys (alphanumeric/underscore/dash, no spaces) OR valid `https://` URLs (supports static PNG/JPG and animated GIF/WebP/AVIF).
   - Reject `http://` URLs and strings longer than `256` chars.
5. **Timestamps (`start`, `end`):**
   - Floor positive finite Unix seconds (`Math.floor`).
   - Support 3 valid combinations:
     - Elapsed: `{ start }`
     - Countdown: `{ end }` (only if `end > now` or finite positive)
     - Progress bar: `{ start, end }` where `end > start`
6. **Party & Buttons:**
   - `party.size`: require integers `cur >= 1` and `max >= cur`.
   - `buttons`: filter valid URLs first, then `.slice(0, 2)`, label `1..32` chars, URL `<= 512` chars.

### 4.2 Multi-Pipe Connection & Pinning (`src/discord/ipc-client.ts`)
- Update `connect(clientId: string, preferredPipeIndex?: number | null)`:
  - If `preferredPipeIndex` is a valid integer `0..9`, try that pipe **first**.
  - If the preferred pipe fails with `ENOENT`, fall back to scanning `0..9` (or throw if strict mode is requested).
  - If any pipe returns `EACCES` or `EPERM` and no other pipe succeeds, throw `DiscordIpcError('ADMIN_PERMISSION_MISMATCH', ...)`.
- **Constructor option for testing:**
  ```ts
  export interface DiscordIpcOptions {
    pipePathResolver?: (index: number) => string;
    handshakeTimeoutMs?: number;
    requestTimeoutMs?: number;
  }
  ```
- **Trace buffer:** Keep the last `25` `IpcTraceEntry` objects via `getTrace()`. Redact nothing sensitive because local RPC payloads contain no user tokens; avoid storing raw binary buffers.

### 4.3 Pipe Discovery (`src/discord/pipe-discovery.ts`)
- Given a probe `clientId` (any valid 17-20 digit ID from the user's library), briefly probe pipes `0..9` in parallel with a `600ms` timeout each.
- Send `HANDSHAKE`, capture `READY.data.user.username` and `user.id`, immediately send `CLOSE`, and destroy socket so no presence is published during discovery.
- Report `status: 'access_denied'` for any pipe returning `EACCES`/`EPERM`.

### 4.4 Mock Discord Server (`tests/mock-discord-ipc.ts`)
- Create a `net.createServer` listening on a unique temp pipe (`\\.\pipe\gpe-mock-${randomUUID()}` on Windows, `/tmp/gpe-mock-${randomUUID()}.sock` on Unix).
- Implement full binary framing (`opcode: UInt32LE`, `len: UInt32LE`, UTF-8 JSON):
  - Reply to `HANDSHAKE` with `DISPATCH / READY` containing `{ user: { id: '1', username: 'MockUser' } }`.
  - Reply to `SET_ACTIVITY` with matching `nonce` ACK or configurable simulated `ERROR` (`code: 4000`).
  - Support splitting outbound frames into 2 TCP/pipe chunks to verify `rxBuffer` reassembly.

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm test
```

### Pass Criteria
1. `tests/payload-sanitizer.test.ts` passes covering: all 4 activity types, `status_display_type`, clickable URLs (including orphan URL stripping), countdown/progress timestamps, animated `https://` GIF/WebP/AVIF URLs, and 1-char padding.
2. `tests/ipc-client.test.ts` passes against `mock-discord-ipc.ts`: handshake, chunked frame reassembly, `SET_ACTIVITY` ACK latency, `ERROR` rejection, `PING`->`PONG`, timeout, and `getTrace()` recording.
3. Optional live check: connecting to Discord Desktop with `status_display_type: 2` and `details_url` returns an ACK cleanly without `RPC_REJECTED`.
