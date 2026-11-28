import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LIVE_VOICE,
  LIVE_VOICE_MODEL,
  appendLiveTranscriptChunk,
  buildLiveVoiceWsUrl,
  computeRmsLevel,
  downsampleFloat32,
  finalizeOpenTranscriptEntries,
  float32ToPcm16Base64,
  isValidLiveVoicePreset,
  normalizeLiveVoicePreset,
  parseLiveVoiceClientMessage,
  parseLiveVoiceServerMessage,
  pcm16Base64ToFloat32,
  type LiveTranscriptEntry,
} from './liveVoice';

test('PCM16 base64 encode and decode round-trips normalized audio samples', () => {
  const input = new Float32Array([-1, -0.5, 0, 0.25, 0.75, 1]);
  const encoded = float32ToPcm16Base64(input, 16000, 16000);
  const decoded = pcm16Base64ToFloat32(encoded);

  assert.equal(decoded.length, input.length);
  for (let i = 0; i < input.length; i += 1) {
    assert.ok(Math.abs(decoded[i] - input[i]) < 0.001, `Sample ${i} drift too high`);
  }
});

test('float32ToPcm16Base64 clamps out-of-range samples without overflow', () => {
  const input = new Float32Array([-2.5, 2.5]);
  const decoded = pcm16Base64ToFloat32(float32ToPcm16Base64(input));
  assert.ok(decoded[0] <= -0.999 && decoded[0] >= -1);
  assert.ok(decoded[1] >= 0.999 && decoded[1] <= 1);
});

test('downsampleFloat32 converts 48kHz audio down to 16kHz cleanly', () => {
  // 480 samples at 48kHz = 10ms -> 160 samples at 16kHz
  const source = new Float32Array(480).fill(0.4);
  const downsampled = downsampleFloat32(source, 48000, 16000);
  assert.equal(downsampled.length, 160);
  assert.ok(Math.abs(downsampled[0] - 0.4) < 0.0001);
});

test('buildLiveVoiceWsUrl resolves ws/wss protocol and validates voice preset', () => {
  assert.equal(
    buildLiveVoiceWsUrl({ protocol: 'http:', host: 'localhost:3000' }, 'Kore'),
    'ws://localhost:3000/api/live-voice?voice=Kore',
  );
  assert.equal(
    buildLiveVoiceWsUrl({ protocol: 'https:', host: 'pruvo.example' }, 'Puck'),
    'wss://pruvo.example/api/live-voice?voice=Puck',
  );
  assert.equal(isValidLiveVoicePreset('Zephyr'), true);
  assert.equal(isValidLiveVoicePreset('UnknownVoice'), false);
  assert.equal(normalizeLiveVoicePreset('kore'), 'Kore');
  assert.equal(normalizeLiveVoicePreset('invalid'), DEFAULT_LIVE_VOICE);
});

test('protocol message parsers validate client and server payloads safely', () => {
  assert.deepEqual(parseLiveVoiceClientMessage(JSON.stringify({ type: 'audio', data: 'AAAA' })), {
    type: 'audio',
    data: 'AAAA',
  });
  assert.deepEqual(parseLiveVoiceClientMessage(JSON.stringify({ type: 'text', text: '  Hello PRUVO  ' })), {
    type: 'text',
    text: 'Hello PRUVO',
  });
  assert.equal(parseLiveVoiceClientMessage('not-json'), null);
  assert.equal(parseLiveVoiceClientMessage(JSON.stringify({ type: 'audio', data: '' })), null);

  assert.deepEqual(
    parseLiveVoiceServerMessage(JSON.stringify({ type: 'ready', model: LIVE_VOICE_MODEL, voice: 'Charon' })),
    { type: 'ready', model: LIVE_VOICE_MODEL, voice: 'Charon' },
  );
  assert.deepEqual(parseLiveVoiceServerMessage(JSON.stringify({ type: 'interrupted' })), {
    type: 'interrupted',
  });
  assert.deepEqual(
    parseLiveVoiceServerMessage(
      JSON.stringify({ type: 'error', code: 'MISSING_API_KEY', message: 'Missing key' }),
    ),
    { type: 'error', code: 'MISSING_API_KEY', message: 'Missing key' },
  );
});

test('appendLiveTranscriptChunk merges active speaker stream and finalizes on turn end', () => {
  let idSeq = 0;
  const nextId = () => `t-${++idSeq}`;
  let list: LiveTranscriptEntry[] = [];

  list = appendLiveTranscriptChunk(list, 'user', 'Hello', '2026-11-27T10:00:00Z', nextId);
  list = appendLiveTranscriptChunk(list, 'user', 'PRUVO', '2026-11-27T10:00:01Z', nextId);
  assert.equal(list.length, 1);
  assert.equal(list[0].text, 'Hello PRUVO');
  assert.equal(list[0].isFinal, false);

  list = appendLiveTranscriptChunk(list, 'assistant', 'Hi there!', '2026-11-27T10:00:02Z', nextId);
  assert.equal(list.length, 2);
  assert.equal(list[1].text, 'Hi there!');

  list = finalizeOpenTranscriptEntries(list);
  assert.equal(list[0].isFinal, true);
  assert.equal(list[1].isFinal, true);
});

test('computeRmsLevel returns bounded signal amplitude', () => {
  assert.equal(computeRmsLevel(new Float32Array([0, 0, 0])), 0);
  const loud = computeRmsLevel(new Float32Array([0.9, -0.9, 0.9]));
  assert.equal(loud, 1);
});
