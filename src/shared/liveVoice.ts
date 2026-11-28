export const LIVE_VOICE_MODEL = 'gemini-3.8-live';
export const LIVE_VOICE_WS_PATH = '/api/live-voice';
export const LIVE_VOICE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_VOICE_OUTPUT_SAMPLE_RATE = 24000;

export const LIVE_VOICE_PRESETS = [
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm & balanced' },
  { id: 'Kore', label: 'Kore', tone: 'Crisp & clear' },
  { id: 'Puck', label: 'Puck', tone: 'Upbeat & friendly' },
  { id: 'Charon', label: 'Charon', tone: 'Calm & informative' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Deep & steady' },
] as const;

export type LiveVoiceName = (typeof LIVE_VOICE_PRESETS)[number]['id'];

export const DEFAULT_LIVE_VOICE: LiveVoiceName = 'Zephyr';

export function isValidLiveVoicePreset(value: unknown): value is LiveVoiceName {
  return (
    typeof value === 'string' &&
    LIVE_VOICE_PRESETS.some((preset) => preset.id === value)
  );
}

export function normalizeLiveVoicePreset(value: unknown): LiveVoiceName {
  if (typeof value !== 'string') return DEFAULT_LIVE_VOICE;
  const trimmed = value.trim();
  const match = LIVE_VOICE_PRESETS.find(
    (preset) => preset.id.toLowerCase() === trimmed.toLowerCase(),
  );
  return match ? match.id : DEFAULT_LIVE_VOICE;
}

export function downsampleFloat32(
  samples: Float32Array,
  sourceRate: number,
  targetRate: number = LIVE_VOICE_INPUT_SAMPLE_RATE,
): Float32Array {
  if (samples.length === 0) return new Float32Array(0);
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || sourceRate === targetRate) {
    return samples;
  }

  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  if (ratio > 1) {
    // Box-filter averaging over each target sample window reduces aliasing on mic downsampling
    for (let i = 0; i < outputLength; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j += 1) {
        sum += samples[j];
      }
      result[i] = sum / (end - start);
    }
    return result;
  }

  // Linear interpolation if sourceRate < targetRate
  for (let i = 0; i < outputLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

export function float32ToPcm16Bytes(
  samples: Float32Array,
  sourceRate: number = LIVE_VOICE_INPUT_SAMPLE_RATE,
  targetRate: number = LIVE_VOICE_INPUT_SAMPLE_RATE,
): Uint8Array {
  const resampled = downsampleFloat32(samples, sourceRate, targetRate);
  const bytes = new Uint8Array(resampled.length * 2);
  const view = new DataView(bytes.buffer);

  for (let i = 0; i < resampled.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  return bytes;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function uint8ToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += hasB1 ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += hasB2 ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

export function base64ToUint8(base64: string): Uint8Array {
  const cleaned = base64.replace(/[\r\n\s]/g, '');
  if (!cleaned) return new Uint8Array(0);
  if (cleaned.length % 4 !== 0) {
    throw new Error('Invalid base64 string length.');
  }

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const outputLength = (cleaned.length / 4) * 3 - padding;
  const bytes = new Uint8Array(outputLength);

  let outIdx = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(cleaned[i]);
    const c1 = BASE64_CHARS.indexOf(cleaned[i + 1]);
    const c2 = cleaned[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 2]);
    const c3 = cleaned[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 3]);

    if (c0 < 0 || c1 < 0 || (cleaned[i + 2] !== '=' && c2 < 0) || (cleaned[i + 3] !== '=' && c3 < 0)) {
      throw new Error('Invalid base64 character.');
    }

    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outputLength) bytes[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < outputLength) bytes[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < outputLength) bytes[outIdx++] = triplet & 0xff;
  }

  return bytes;
}

export function float32ToPcm16Base64(
  samples: Float32Array,
  sourceRate: number = LIVE_VOICE_INPUT_SAMPLE_RATE,
  targetRate: number = LIVE_VOICE_INPUT_SAMPLE_RATE,
): string {
  return uint8ToBase64(float32ToPcm16Bytes(samples, sourceRate, targetRate));
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const bytes = base64ToUint8(base64);
  const sampleCount = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = 0; i < sampleCount; i += 1) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 < 0 ? int16 / 0x8000 : int16 / 0x7fff;
  }
  return float32;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return Math.max(0, Math.min(1, rms * 3.5));
}

export function buildLiveVoiceWsUrl(
  locationLike: { protocol: string; host: string },
  voice: LiveVoiceName = DEFAULT_LIVE_VOICE,
): string {
  const wsProtocol = locationLike.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ voice: normalizeLiveVoicePreset(voice) });
  return `${wsProtocol}//${locationLike.host}${LIVE_VOICE_WS_PATH}?${params.toString()}`;
}

export type LiveVoiceClientMessage =
  | { type: 'audio'; data: string }
  | { type: 'text'; text: string }
  | { type: 'audio_end' };

export type LiveVoiceServerMessage =
  | { type: 'ready'; model: string; voice: LiveVoiceName }
  | { type: 'audio'; data: string }
  | { type: 'input_transcript'; text: string }
  | { type: 'output_transcript'; text: string }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'error'; code: string; message: string };

export function parseLiveVoiceClientMessage(raw: string): LiveVoiceClientMessage | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.type === 'audio' && typeof parsed.data === 'string' && parsed.data.length > 0) {
      return { type: 'audio', data: parsed.data };
    }
    if (parsed.type === 'text' && typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
      return { type: 'text', text: parsed.text.trim().slice(0, 1000) };
    }
    if (parsed.type === 'audio_end') {
      return { type: 'audio_end' };
    }
    return null;
  } catch {
    return null;
  }
}

export function parseLiveVoiceServerMessage(raw: string): LiveVoiceServerMessage | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    switch (parsed.type) {
      case 'ready':
        if (typeof parsed.model === 'string') {
          return {
            type: 'ready',
            model: parsed.model,
            voice: normalizeLiveVoicePreset(parsed.voice),
          };
        }
        return null;
      case 'audio':
        return typeof parsed.data === 'string' && parsed.data.length > 0
          ? { type: 'audio', data: parsed.data }
          : null;
      case 'input_transcript':
        return typeof parsed.text === 'string' && parsed.text.length > 0
          ? { type: 'input_transcript', text: parsed.text }
          : null;
      case 'output_transcript':
        return typeof parsed.text === 'string' && parsed.text.length > 0
          ? { type: 'output_transcript', text: parsed.text }
          : null;
      case 'interrupted':
        return { type: 'interrupted' };
      case 'turn_complete':
        return { type: 'turn_complete' };
      case 'error':
        return typeof parsed.message === 'string'
          ? {
              type: 'error',
              code: typeof parsed.code === 'string' ? parsed.code : 'LIVE_API_ERROR',
              message: parsed.message,
            }
          : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export interface LiveTranscriptEntry {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
  isFinal: boolean;
  timestamp: string;
}

export function appendLiveTranscriptChunk(
  entries: LiveTranscriptEntry[],
  speaker: 'user' | 'assistant',
  chunk: string,
  nowIso: string,
  createId: () => string,
): LiveTranscriptEntry[] {
  if (!chunk) return entries;
  const last = entries[entries.length - 1];

  if (last && last.speaker === speaker && !last.isFinal) {
    const needsSpace =
      last.text.length > 0 &&
      !/\s$/.test(last.text) &&
      !/^[\s.,!?;:)'"\]]/.test(chunk);
    const updated: LiveTranscriptEntry = {
      ...last,
      text: `${last.text}${needsSpace ? ' ' : ''}${chunk}`,
      timestamp: nowIso,
    };
    return [...entries.slice(0, -1), updated];
  }

  return [
    ...entries,
    {
      id: createId(),
      speaker,
      text: chunk.trimStart(),
      isFinal: false,
      timestamp: nowIso,
    },
  ];
}

export function finalizeOpenTranscriptEntries(
  entries: LiveTranscriptEntry[],
): LiveTranscriptEntry[] {
  let changed = false;
  const next = entries.map((entry) => {
    if (entry.isFinal) return entry;
    changed = true;
    return { ...entry, isFinal: true };
  });
  return changed ? next : entries;
}
