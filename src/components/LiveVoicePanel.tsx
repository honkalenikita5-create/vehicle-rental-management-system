import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Volume2,
} from 'lucide-react';
import {
  DEFAULT_LIVE_VOICE,
  LIVE_VOICE_INPUT_SAMPLE_RATE,
  LIVE_VOICE_OUTPUT_SAMPLE_RATE,
  LIVE_VOICE_PRESETS,
  appendLiveTranscriptChunk,
  buildLiveVoiceWsUrl,
  computeRmsLevel,
  finalizeOpenTranscriptEntries,
  float32ToPcm16Base64,
  parseLiveVoiceServerMessage,
  pcm16Base64ToFloat32,
  type LiveTranscriptEntry,
  type LiveVoiceName,
} from '../shared/liveVoice.ts';

type CallStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

const VOICE_SUGGESTIONS = [
  'What SUVs or EVs are available in Bengaluru?',
  'Explain FairFare pricing and refundable deposits.',
  'Which pickup hubs are open in Mumbai?',
];

function formatTranscriptTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LiveVoicePanel() {
  const selectId = useId();
  const [selectedVoice, setSelectedVoice] = useState<LiveVoiceName>(DEFAULT_LIVE_VOICE);
  const [status, setStatus] = useState<CallStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<LiveTranscriptEntry[]>([]);
  const [textTurnInput, setTextTurnInput] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const sessionReadyRef = useRef<boolean>(false);
  const mutedRef = useRef<boolean>(false);
  const lastMeterUpdateRef = useRef<number>(0);
  const idCounterRef = useRef<number>(0);
  const intentionalStopRef = useRef<boolean>(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const nextEntryId = useCallback(() => {
    idCounterRef.current += 1;
    return `voice-msg-${Date.now()}-${idCounterRef.current}`;
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // ignore stopped audio nodes
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const cleanupResources = useCallback(() => {
    sessionReadyRef.current = false;

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      sourceNodeRef.current = null;
    }

    if (muteGainRef.current) {
      try {
        muteGainRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      muteGainRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    stopPlaybackQueue();

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close(1000, 'Ended by user');
        } catch {
          // ignore close errors
        }
      }
    }

    setMicLevel(0);
    setTranscript((prev) => finalizeOpenTranscriptEntries(prev));
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      intentionalStopRef.current = true;
      cleanupResources();
    };
  }, [cleanupResources]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, LIVE_VOICE_OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setStatus((current) => (current === 'error' || current === 'idle' ? current : 'speaking'));

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && sessionReadyRef.current) {
        setStatus((current) => (current === 'speaking' ? 'listening' : current));
      }
    };

    source.start(startAt);
  }, []);

  const handleEndCall = useCallback(() => {
    intentionalStopRef.current = true;
    cleanupResources();
    setIsMuted(false);
    mutedRef.current = false;
    setStatus('idle');
  }, [cleanupResources]);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        setMicLevel(0);
        if (sessionReadyRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'audio_end' }));
        }
      }
      return next;
    });
  };

  const handleStartCall = async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') {
      return;
    }

    intentionalStopRef.current = false;
    setErrorMessage(null);
    setIsMuted(false);
    mutedRef.current = false;
    setStatus('connecting');

    if (
      typeof window === 'undefined' ||
      typeof AudioContext === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setStatus('error');
      setErrorMessage(
        'This browser does not support real-time microphone audio capture. Use a modern desktop or mobile browser with microphone permissions enabled.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (intentionalStopRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: LIVE_VOICE_INPUT_SAMPLE_RATE });
      const outputCtx = new AudioContext({ sampleRate: LIVE_VOICE_OUTPUT_SAMPLE_RATE });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }
      if (outputCtx.state === 'suspended') {
        await outputCtx.resume();
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      sourceNodeRef.current = source;
      processorRef.current = processor;
      muteGainRef.current = silentGain;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      processor.onaudioprocess = (event) => {
        if (mutedRef.current) return;
        const channelData = event.inputBuffer.getChannelData(0);

        const now = performance.now();
        if (now - lastMeterUpdateRef.current >= 90) {
          lastMeterUpdateRef.current = now;
          setMicLevel(computeRmsLevel(channelData));
        }

        const ws = wsRef.current;
        if (!sessionReadyRef.current || !ws || ws.readyState !== WebSocket.OPEN) {
          return;
        }

        const base64Pcm = float32ToPcm16Base64(
          channelData,
          inputCtx.sampleRate,
          LIVE_VOICE_INPUT_SAMPLE_RATE,
        );
        ws.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
      };

      const wsUrl = buildLiveVoiceWsUrl(window.location, selectedVoice);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let receivedExplicitError = false;

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        const msg = parseLiveVoiceServerMessage(event.data);
        if (!msg) return;

        switch (msg.type) {
          case 'ready':
            sessionReadyRef.current = true;
            setStatus('listening');
            break;
          case 'audio':
            scheduleAudioChunk(msg.data);
            break;
          case 'input_transcript':
            setTranscript((prev) =>
              appendLiveTranscriptChunk(
                prev,
                'user',
                msg.text,
                new Date().toISOString(),
                nextEntryId,
              ),
            );
            break;
          case 'output_transcript':
            setTranscript((prev) =>
              appendLiveTranscriptChunk(
                prev,
                'assistant',
                msg.text,
                new Date().toISOString(),
                nextEntryId,
              ),
            );
            break;
          case 'interrupted':
            stopPlaybackQueue();
            setTranscript((prev) => finalizeOpenTranscriptEntries(prev));
            if (sessionReadyRef.current) {
              setStatus('listening');
            }
            break;
          case 'turn_complete':
            setTranscript((prev) => finalizeOpenTranscriptEntries(prev));
            if (activeSourcesRef.current.size === 0 && sessionReadyRef.current) {
              setStatus('listening');
            }
            break;
          case 'error':
            receivedExplicitError = true;
            setErrorMessage(msg.message);
            cleanupResources();
            setStatus('error');
            break;
        }
      };

      ws.onerror = () => {
        if (intentionalStopRef.current || receivedExplicitError) return;
        receivedExplicitError = true;
        setErrorMessage('Could not connect to PRUVO Live Voice service.');
        cleanupResources();
        setStatus('error');
      };

      ws.onclose = (event) => {
        if (intentionalStopRef.current || receivedExplicitError) return;
        const closeReason = event.reason?.trim();
        cleanupResources();
        if (event.code !== 1000) {
          setErrorMessage(
            closeReason || 'The voice connection ended unexpectedly. Try reconnecting.',
          );
          setStatus('error');
        } else {
          setStatus('idle');
        }
      };
    } catch (err) {
      cleanupResources();
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Enable microphone access in your browser settings to talk with PRUVO.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No microphone was detected on this device.'
            : err instanceof Error
              ? err.message
              : 'Unable to start voice conversation.';
      setErrorMessage(message);
      setStatus('error');
    }
  };

  const handleSendTextTurn = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = textTurnInput.trim();
    if (!trimmed || !sessionReadyRef.current || wsRef.current?.readyState !== WebSocket.OPEN) {
      return;
    }

    wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
    setTranscript((prev) => [
      ...finalizeOpenTranscriptEntries(prev),
      {
        id: nextEntryId(),
        speaker: 'user',
        text: trimmed,
        isFinal: true,
        timestamp: new Date().toISOString(),
      },
    ]);
    setTextTurnInput('');
  };

  const isLive = status === 'connecting' || status === 'listening' || status === 'speaking';

  const statusLabel =
    status === 'connecting'
      ? 'Connecting voice session...'
      : status === 'speaking'
        ? 'PRUVO Concierge is speaking'
        : status === 'listening'
          ? isMuted
            ? 'Microphone muted — listening paused'
            : 'Listening — speak naturally anytime'
          : status === 'error'
            ? 'Voice connection unavailable'
            : 'Real-time voice conversation';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50" data-voice-status={status}>
      {/* Voice Status & Preset Controls */}
      <div className="p-3 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                status === 'speaking'
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : status === 'listening'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : status === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
              aria-hidden="true"
            >
              {status === 'speaking' ? (
                <Volume2 className="w-4 h-4" />
              ) : isMuted ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{statusLabel}</p>
              <p className="text-[11px] text-slate-500 truncate">
                Ask about fleet availability, pricing, hubs, or policies
              </p>
            </div>
          </div>
        </div>

        {/* Mic input level meter during active call */}
        {isLive && (
          <div className="space-y-1" aria-hidden="true">
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  status === 'speaking'
                    ? 'bg-blue-600 w-3/4 motion-safe:animate-pulse'
                    : isMuted
                      ? 'bg-slate-300 w-0'
                      : 'bg-emerald-600'
                }`}
                style={
                  status === 'speaking' || isMuted
                    ? undefined
                    : { width: `${Math.max(8, Math.round(micLevel * 100))}%` }
                }
              />
            </div>
          </div>
        )}

        {/* Voice Selection */}
        <div className="flex items-center gap-2">
          <label
            htmlFor={selectId}
            className="text-[11px] font-semibold text-slate-700 shrink-0"
          >
            Voice
          </label>
          <select
            id={selectId}
            value={selectedVoice}
            disabled={isLive}
            onChange={(e) => setSelectedVoice(e.target.value as LiveVoiceName)}
            className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-2 focus:outline-blue-700"
          >
            {LIVE_VOICE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label} — {preset.tone}
              </option>
            ))}
          </select>
        </div>

        {/* Action Buttons */}
        {!isLive ? (
          <button
            type="button"
            onClick={() => {
              void handleStartCall();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Start Voice Call</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={isMuted}
              disabled={status === 'connecting'}
              className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                isMuted
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {isMuted ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Unmute Mic</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Mute Mic</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleEndCall}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>End Call</span>
            </button>
          </div>
        )}
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="mx-3.5 mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2 shrink-0"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1 min-w-0 space-y-1">
            <p className="leading-relaxed">{errorMessage}</p>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setStatus('idle');
              }}
              className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Live Transcript Stream */}
      <div
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5"
        aria-live="polite"
        aria-label="Live voice conversation transcript"
      >
        {transcript.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs text-slate-600">
            <p className="font-semibold text-slate-900">Hands-free PRUVO voice help</p>
            <p className="leading-relaxed">
              Start a voice call to speak naturally with our assistant about cars, EVs, hub
              locations, FairFare GST pricing, or KYC documents. You can interrupt anytime.
            </p>
            <ul className="space-y-1 pt-1 border-t border-slate-100 text-[11px] text-slate-500 list-disc pl-4">
              {VOICE_SUGGESTIONS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : (
          transcript.map((entry) => (
            <div
              key={entry.id}
              className={`flex flex-col ${
                entry.speaker === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed shadow-2xs ${
                  entry.speaker === 'user'
                    ? 'bg-blue-700 text-white rounded-tr-xs'
                    : 'bg-white border border-slate-200 text-slate-800 rounded-tl-xs'
                }`}
              >
                <p className="text-[10px] font-semibold opacity-75 mb-0.5">
                  {entry.speaker === 'user' ? 'You' : 'PRUVO Voice'}
                </p>
                <p>{entry.text}</p>
              </div>
              <span className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                {formatTranscriptTime(entry.timestamp)}
              </span>
            </div>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Optional Typed Turn While Live */}
      {isLive && (
        <form
          onSubmit={handleSendTextTurn}
          className="border-t border-slate-200 bg-white p-2.5 shrink-0"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={textTurnInput}
              onChange={(e) => setTextTurnInput(e.target.value)}
              disabled={status === 'connecting'}
              placeholder="Or type a message into this voice call..."
              aria-label="Send a typed message to the live voice session"
              maxLength={300}
              className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
            />
            <button
              type="submit"
              disabled={!textTurnInput.trim() || status === 'connecting'}
              aria-label="Send message to voice assistant"
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
