import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  ARCHITECTURE_FLOW_STAGES,
  BRIDGE_VS_STUB_COMPARISON,
} from '@/features/learning/learningGuideData';

const SECURITY_INVARIANTS = [
  {
    title: 'Zero Memory Injection or Hooks',
    detail:
      'Never reads foreign process memory, allocates remote process memory, spawns remote threads, installs Win32 hooks, or hooks DirectX/Vulkan. Verified across 235+ files by scripts/audit-safety.mjs.',
  },
  {
    title: 'No Hidden Backdoors — Hardened Localhost Only',
    detail:
      'Engine B Console Bridge binds strictly to 127.0.0.1 (never 0.0.0.0) and rejects any WebSocket upgrade failing Origin, Host, loopback IP, or timing-safe 24-byte token checks. You inspect & paste the snippet yourself.',
  },
  {
    title: 'Zero-Dependency Local Stub & SHM Allowlist',
    detail:
      'presence-stub.exe has zero network/Win32 memory imports and blocks at 0% CPU on stdin EOF. Read-only SHM in presence-vision-sidecar.exe allows only 5 official telemetry mappings (IRSDK, MumbleLink, acpmf_*).',
  },
  {
    title: 'Sandboxed Electron UI & Privacy Redaction',
    detail:
      'BrowserWindow enforces contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, strict CSP, and zero innerHTML. Raw IPv4s and OS usernames are stripped before export.',
  },
];

export function ArchitectureDeepDive() {
  return (
    <div className="flex flex-col gap-5">
      {/* 6-Stage End-to-End Pipeline */}
      <section className="flex flex-col gap-2.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            End-to-End Pipeline: From Game Process to Discord Card
          </h3>
          <p className="text-xs text-muted-foreground">
            Follow the 6 layers every presence update travels through in order.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {ARCHITECTURE_FLOW_STAGES.map((stage) => (
            <div
              key={stage.id}
              className="flex flex-col gap-1.5 rounded-xl border border-border bg-card/50 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {stage.step}. {stage.title}
                </span>
                <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                  Step {stage.step}
                </Badge>
              </div>
              <div className="font-mono text-[10px] text-primary">{stage.files}</div>
              <p className="text-xs text-foreground/90">{stage.plainExplanation}</p>
              <p className="text-[11px] text-muted-foreground">{stage.technicalDetail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Binary Named-Pipe Wire Format */}
      <section className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-foreground">
            Discord Named-Pipe Binary Packet (\\.\pipe\discord-ipc-0..9)
          </h3>
          <Badge variant="outline" size="sm" className="font-mono text-[10px]">
            8-Byte Little-Endian Header + UTF-8 JSON
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-background/70 p-2.5">
            <div className="font-mono text-[11px] font-semibold text-primary">Bytes 0..3 (UInt32LE)</div>
            <div className="mt-1 text-[11px] text-foreground">
              Opcode: 0 HANDSHAKE, 1 FRAME, 2 CLOSE, 3 PING, 4 PONG
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background/70 p-2.5">
            <div className="font-mono text-[11px] font-semibold text-primary">Bytes 4..7 (UInt32LE)</div>
            <div className="mt-1 text-[11px] text-foreground">
              Payload byte length so chunked streams reassemble cleanly in rxBuffer
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background/70 p-2.5">
            <div className="font-mono text-[11px] font-semibold text-primary">Bytes 8..N (UTF-8 JSON)</div>
            <div className="mt-1 text-[11px] text-foreground">
              {`{ cmd: "SET_ACTIVITY", args: { pid, activity }, nonce: UUID }`}
            </div>
          </div>
        </div>
      </section>

      {/* IPC vs Stub vs Console Bridge */}
      <section className="flex flex-col gap-2.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            IPC Pipes vs Local Process Stub (Engine A) vs Console Bridge (Engine B)
          </h3>
          <p className="text-xs text-muted-foreground">
            Discord has two separate pipelines: Rich Presence cards (IPC) vs Registered Games &amp; &quot;Last played&quot; History (RunningGameStore).
          </p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-card/80 text-[11px] text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-medium">Behavior</th>
                <th className="px-3 py-2 font-medium">IPC Only</th>
                <th className="px-3 py-2 font-medium">Engine A · Process Stub</th>
                <th className="px-3 py-2 font-medium">Engine B · Console Bridge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {BRIDGE_VS_STUB_COMPARISON.map((row) => (
                <tr key={row.aspect} className="bg-background/40">
                  <td className="px-3 py-2 font-medium text-foreground">{row.aspect}</td>
                  <td className="px-3 py-2 text-muted-foreground">{row.ipcOnly}</td>
                  <td className="px-3 py-2 text-muted-foreground">{row.processStub}</td>
                  <td className="px-3 py-2 text-foreground/95">{row.consoleBridge}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Security & Anti-Cheat Safety Guarantees */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-success" strokeWidth={1.75} />
          <h3 className="text-sm font-semibold text-foreground">
            Anti-Cheat, Security &amp; Abstraction Boundaries
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {SECURITY_INVARIANTS.map((item) => (
            <div key={item.title} className="rounded-xl border border-border bg-card/40 p-3">
              <div className="text-xs font-semibold text-foreground">{item.title}</div>
              <p className="mt-1 text-[11px] text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
