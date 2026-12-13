import type { DetectedGameState } from '../../shared/pack-schema';

interface BloxstrapRpcMessage {
  command?: string;
  data?: {
    details?: string;
    state?: string;
    timeStart?: number;
    timeEnd?: number;
  };
}

const BLOXSTRAP_TAG = '[BloxstrapRPC]';
const PLACE_JOIN_RE = /Joining game '[^']+' place (\d+) at/i;
const UNIVERSE_RE = /universeId=(\d+)/i;

function safeString(v: unknown, maxLen = 128): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

export function parseRobloxLogLine(line: string, now = Date.now()): DetectedGameState | null {
  const rpcIdx = line.indexOf(BLOXSTRAP_TAG);
  if (rpcIdx !== -1) {
    const jsonPart = line.slice(rpcIdx + BLOXSTRAP_TAG.length).trim();
    try {
      const parsed = JSON.parse(jsonPart) as BloxstrapRpcMessage;
      if (parsed.command === 'SetRichPresence' && parsed.data) {
        const experience = safeString(parsed.data.details) ?? 'Roblox Experience';
        const substatus = safeString(parsed.data.state) ?? 'In Game';
        return {
          gameId: 'roblox',
          cluster: 'B_LOG_TAIL',
          priority: 'DETECTOR_TIER_B',
          activityId: 'experience',
          slots: { experience, substatus },
          confidence: 0.9,
          detectedAt: now,
          sourceLabel: 'Roblox [BloxstrapRPC]',
          inGameTimestampStart:
            typeof parsed.data.timeStart === 'number' && Number.isFinite(parsed.data.timeStart)
              ? Math.floor(parsed.data.timeStart)
              : undefined,
        };
      }
      if (parsed.command === 'ResetPresence') {
        return {
          gameId: 'roblox',
          cluster: 'B_LOG_TAIL',
          priority: 'DETECTOR_TIER_B',
          activityId: 'home-hub',
          slots: {},
          confidence: 0.9,
          detectedAt: now,
          sourceLabel: 'Roblox [BloxstrapRPC]',
        };
      }
    } catch {
      // Ignore malformed JSON log lines
    }
  }

  const placeMatch = PLACE_JOIN_RE.exec(line);
  if (placeMatch?.[1]) {
    const uniMatch = UNIVERSE_RE.exec(line);
    const label = uniMatch?.[1]
      ? `Place ${placeMatch[1]} (Universe ${uniMatch[1]})`
      : `Place ${placeMatch[1]}`;
    return {
      gameId: 'roblox',
      cluster: 'B_LOG_TAIL',
      priority: 'DETECTOR_TIER_B',
      activityId: 'experience',
      slots: {
        experience: label,
        substatus: 'In Experience',
      },
      confidence: 0.9,
      detectedAt: now,
      sourceLabel: 'Roblox Log',
    };
  }

  return null;
}
