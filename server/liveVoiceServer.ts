import type http from 'node:http';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from './db.ts';
import {
  DEFAULT_LIVE_VOICE,
  LIVE_VOICE_MODEL,
  LIVE_VOICE_WS_PATH,
  normalizeLiveVoicePreset,
  parseLiveVoiceClientMessage,
  type LiveVoiceName,
  type LiveVoiceServerMessage,
} from '../src/shared/liveVoice.ts';

interface LiveVehicleSummaryRow {
  id: string;
  name: string;
  brand: string;
  model: string;
  category_slug: string;
  fuel_type: string;
  transmission: string;
  seating_capacity: number;
  price_per_day: number;
  security_deposit: number;
  status: string;
  location_name: string | null;
  location_city: string | null;
  location_state: string | null;
}

interface LiveHubSummaryRow {
  id: string;
  hub_code: string | null;
  name: string;
  city: string;
  state: string;
  address: string;
  pin_code: string;
  hours: string;
  phone: string;
  is_demo: number;
}

export function queryLivePruvoVehicles(args: {
  city?: string;
  category?: string;
  fuelType?: string;
  maxDailyRate?: number;
}) {
  const clauses = ["v.status = 'Available'"];
  const params: Array<string | number> = [];

  if (args.city && args.city.trim()) {
    const q = `%${args.city.trim().toLowerCase()}%`;
    clauses.push(
      `(LOWER(COALESCE(l.city, '')) LIKE ? OR LOWER(COALESCE(l.state, '')) LIKE ? OR LOWER(COALESCE(l.name, '')) LIKE ?)`,
    );
    params.push(q, q, q);
  }
  if (args.category && args.category.trim()) {
    clauses.push('LOWER(v.category_slug) LIKE ?');
    params.push(`%${args.category.trim().toLowerCase()}%`);
  }
  if (args.fuelType && args.fuelType.trim()) {
    clauses.push('LOWER(v.fuel_type) LIKE ?');
    params.push(`%${args.fuelType.trim().toLowerCase()}%`);
  }
  if (typeof args.maxDailyRate === 'number' && Number.isFinite(args.maxDailyRate) && args.maxDailyRate > 0) {
    clauses.push('v.price_per_day <= ?');
    params.push(args.maxDailyRate);
  }

  const rows = db
    .prepare(
      `SELECT v.id, v.name, v.brand, v.model, v.category_slug, v.fuel_type,
              v.transmission, v.seating_capacity, v.price_per_day, v.security_deposit,
              v.status, l.name AS location_name, l.city AS location_city, l.state AS location_state
       FROM vehicles v
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE ${clauses.join(' AND ')}
       ORDER BY v.is_featured DESC, v.price_per_day ASC
       LIMIT 8`,
    )
    .all(...params) as unknown as LiveVehicleSummaryRow[];

  return rows.map((row) => ({
    name: row.name,
    category: row.category_slug,
    fuelType: row.fuel_type,
    transmission: row.transmission,
    seats: row.seating_capacity,
    pricePerDayInr: row.price_per_day,
    refundableDepositInr: row.security_deposit,
    hubName: row.location_name ?? 'PRUVO Hub',
    city: row.location_city ?? '',
    state: row.location_state ?? '',
  }));
}

export function queryLivePruvoHubs(args: { state?: string; city?: string; query?: string }) {
  const clauses = ['is_active = 1', 'COALESCE(is_archived, 0) = 0'];
  const params: string[] = [];

  if (args.state && args.state.trim()) {
    clauses.push('LOWER(state) LIKE ?');
    params.push(`%${args.state.trim().toLowerCase()}%`);
  }
  if (args.city && args.city.trim()) {
    clauses.push('LOWER(city) LIKE ?');
    params.push(`%${args.city.trim().toLowerCase()}%`);
  }
  if (args.query && args.query.trim()) {
    const q = `%${args.query.trim().toLowerCase()}%`;
    clauses.push(
      '(LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(state) LIKE ? OR LOWER(pin_code) LIKE ?)',
    );
    params.push(q, q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT id, hub_code, name, city, state, address, pin_code, hours, phone, is_demo
       FROM rental_locations
       WHERE ${clauses.join(' AND ')}
       ORDER BY city ASC, name ASC
       LIMIT 8`,
    )
    .all(...params) as unknown as LiveHubSummaryRow[];

  return rows.map((row) => ({
    hubCode: row.hub_code ?? row.id,
    name: row.name,
    city: row.city,
    state: row.state,
    address: row.address,
    pincode: row.pin_code,
    hours: row.hours,
    phone: row.phone,
    isDemoRecord: Boolean(row.is_demo),
  }));
}

function buildPruvoSystemInstruction(): string {
  const stats = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM rental_locations WHERE is_active = 1 AND COALESCE(is_archived, 0) = 0) AS active_hubs,
         (SELECT COUNT(*) FROM vehicles WHERE status = 'Available') AS available_vehicles`,
    )
    .get() as { active_hubs: number; available_vehicles: number } | undefined;

  const sampleCities = db
    .prepare(
      `SELECT DISTINCT city, state
       FROM rental_locations
       WHERE is_active = 1 AND COALESCE(is_archived, 0) = 0
       ORDER BY city ASC
       LIMIT 12`,
    )
    .all() as Array<{ city: string; state: string }>;

  const cityList = sampleCities.map((c) => `${c.city} (${c.state})`).join(', ');

  return [
    'You are PRUVO Voice Concierge, a warm, concise, helpful spoken assistant for PRUVO — a pan-India multi-vehicle self-drive rental platform.',
    'Keep spoken replies natural, conversational, and concise (usually 1 to 3 short sentences per turn) so they sound effortless in real-time voice conversation.',
    'Key PRUVO policies & facts:',
    '- FairFare transparent pricing: 18% GST is already included in quoted rental rates, and security deposits are 100% refundable after clean, on-time vehicle return.',
    '- Automatic multi-day discounts: 5% off base rental for 3 to 6 days, and 10% off for 7 or more days.',
    '- Optional add-ons: ISOFIX child seat (150 rupees/day), Dashcam + GPS (120 rupees/day), extra driver (350 rupees flat), and FASTag convenience pack (250 rupees).',
    '- Cancellation: Free cancellation on Pending or Approved bookings before pickup handover confirmation.',
    '- Late return & extensions: 1-hour complimentary grace period; after that, 15% of daily rate per hour (minimum 100 rupees/hr), or request an extension inside Customer Dashboard.',
    '- KYC & Handover: Upload Aadhaar Card and Indian Driving Licence under Profile KYC, bring the physical licence at pickup, and confirm the Digital Pickup Passport.',
    `- Live catalog right now: ${stats?.available_vehicles ?? 0} available vehicles across ${stats?.active_hubs ?? 0} active pickup hubs${cityList ? ` including ${cityList}` : ''}.`,
    'Whenever the user asks about specific vehicles, prices, EVs, or pickup hubs in a city/state, call searchPruvoVehicles or searchPruvoHubs so you cite real database inventory instead of guessing.',
    'Never fabricate unverified booking confirmations or claim to charge real payments; direct users to complete bookings on the Vehicle Details or Checkout pages.',
  ].join('\n');
}

const searchPruvoVehiclesTool: FunctionDeclaration = {
  name: 'searchPruvoVehicles',
  description:
    'Look up currently available PRUVO rental vehicles filtered by city/state, category (cars, suvs, electric, luxury, bikes, scooters, vans), fuel type, or max daily price in INR.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      city: {
        type: Type.STRING,
        description: 'City or state name to filter pickup hub availability (e.g., Bengaluru, Mumbai).',
      },
      category: {
        type: Type.STRING,
        description: 'Vehicle category slug such as cars, suvs, electric, luxury, bikes, scooters, or vans.',
      },
      fuelType: {
        type: Type.STRING,
        description: 'Fuel type such as Electric, Petrol, Diesel, Hybrid, or CNG.',
      },
      maxDailyRate: {
        type: Type.NUMBER,
        description: 'Maximum daily rental price in Indian Rupees.',
      },
    },
  },
};

const searchPruvoHubsTool: FunctionDeclaration = {
  name: 'searchPruvoHubs',
  description:
    'Look up active PRUVO pickup hubs across Indian states and cities, including addresses, operating hours, and phone numbers.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      state: { type: Type.STRING, description: 'Indian state or union territory name.' },
      city: { type: Type.STRING, description: 'Indian city name.' },
      query: { type: Type.STRING, description: 'Hub name, city, or PIN code search term.' },
    },
  },
};

function sendJson(ws: WebSocket, payload: LiveVoiceServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getFriendlyLiveErrorMessage(err: unknown): { code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('unauthenticated')) {
    return {
      code: 'AUTH_ERROR',
      message: 'Unable to authenticate with Gemini Live API. Check that GEMINI_API_KEY is valid on the server.',
    };
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('rate limit')) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Live voice quota or rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    code: 'LIVE_SESSION_ERROR',
    message: raw || 'Live voice session encountered an unexpected connection error.',
  };
}

export function attachLiveVoiceWebSocket(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      if (parsedUrl.pathname !== LIVE_VOICE_WS_PATH) {
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket, request: http.IncomingMessage) => {
    const parsedUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    const voiceName: LiveVoiceName = normalizeLiveVoicePreset(
      parsedUrl.searchParams.get('voice') ?? DEFAULT_LIVE_VOICE,
    );

    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    if (!apiKey) {
      sendJson(clientWs, {
        type: 'error',
        code: 'MISSING_API_KEY',
        message: 'Real-time voice requires GEMINI_API_KEY to be configured on the server.',
      });
      clientWs.close(1008, 'GEMINI_API_KEY is not configured');
      return;
    }

    let closed = false;
    let sessionInstance: Session | null = null;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const sessionPromise: Promise<Session | null> = ai.live
      .connect({
        model: LIVE_VOICE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildPruvoSystemInstruction(),
          tools: [
            {
              functionDeclarations: [searchPruvoVehiclesTool, searchPruvoHubsTool],
            },
          ],
        },
        callbacks: {
          onopen: () => {
            if (!closed) {
              sendJson(clientWs, {
                type: 'ready',
                model: LIVE_VOICE_MODEL,
                voice: voiceName,
              });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }

            if (content?.turnComplete) {
              sendJson(clientWs, { type: 'turn_complete' });
            }

            const functionCalls = message.toolCall?.functionCalls ?? [];
            if (functionCalls.length > 0 && sessionInstance) {
              const responses = functionCalls.map((call) => {
                const args = (call.args ?? {}) as Record<string, unknown>;
                if (call.name === 'searchPruvoVehicles') {
                  const vehicles = queryLivePruvoVehicles({
                    city: typeof args.city === 'string' ? args.city : undefined,
                    category: typeof args.category === 'string' ? args.category : undefined,
                    fuelType: typeof args.fuelType === 'string' ? args.fuelType : undefined,
                    maxDailyRate:
                      typeof args.maxDailyRate === 'number' ? args.maxDailyRate : undefined,
                  });
                  return {
                    id: call.id,
                    name: call.name,
                    response: { vehicles, count: vehicles.length },
                  };
                }

                if (call.name === 'searchPruvoHubs') {
                  const hubs = queryLivePruvoHubs({
                    state: typeof args.state === 'string' ? args.state : undefined,
                    city: typeof args.city === 'string' ? args.city : undefined,
                    query: typeof args.query === 'string' ? args.query : undefined,
                  });
                  return {
                    id: call.id,
                    name: call.name,
                    response: { hubs, count: hubs.length },
                  };
                }

                return {
                  id: call.id,
                  name: call.name ?? 'unknown',
                  response: { error: 'Unsupported tool call' },
                };
              });

              sessionInstance.sendToolResponse({
                functionResponses: responses,
              });
            }
          },
          onerror: (event: ErrorEvent) => {
            if (closed) return;
            const friendly = getFriendlyLiveErrorMessage(event?.error ?? event?.message);
            sendJson(clientWs, {
              type: 'error',
              code: friendly.code,
              message: friendly.message,
            });
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.close(1000, 'Live session closed');
            }
          },
        },
      })
      .then((session) => {
        if (closed) {
          try {
            session.close();
          } catch {
            // ignore close on already torn down socket
          }
          return null;
        }
        sessionInstance = session;
        return session;
      })
      .catch((err) => {
        if (!closed) {
          const friendly = getFriendlyLiveErrorMessage(err);
          sendJson(clientWs, {
            type: 'error',
            code: friendly.code,
            message: friendly.message,
          });
          clientWs.close(1011, 'Failed to establish Live API session');
        }
        return null;
      });

    clientWs.on('message', (rawData) => {
      if (closed) return;
      const parsed = parseLiveVoiceClientMessage(rawData.toString());
      if (!parsed) return;

      void sessionPromise.then((session) => {
        if (!session || closed) return;
        if (parsed.type === 'audio') {
          session.sendRealtimeInput({
            audio: {
              data: parsed.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (parsed.type === 'text') {
          session.sendRealtimeInput({
            text: parsed.text,
          });
        } else if (parsed.type === 'audio_end') {
          session.sendRealtimeInput({
            audioStreamEnd: true,
          });
        }
      });
    });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (sessionInstance) {
        try {
          sessionInstance.close();
        } catch {
          // ignore cleanup close error
        }
        sessionInstance = null;
      } else {
        void sessionPromise.then((session) => {
          if (session) {
            try {
              session.close();
            } catch {
              // ignore cleanup close error
            }
          }
        });
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  return wss;
}
