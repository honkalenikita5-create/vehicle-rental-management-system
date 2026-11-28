import { GoogleGenAI } from '@google/genai';
import { db } from './db.ts';
import {
  MAPS_GROUNDING_MODEL,
  extractMapsGroundingSources,
  type MapsGroundingQueryResponse,
  type RawGroundingChunkLike,
} from '../src/shared/mapsGrounding.ts';

interface HubLocationRow {
  id: string;
  name: string;
  city: string;
  state: string;
  address: string;
  pin_code: string;
  lat: number | null;
  lng: number | null;
}

export interface MapsGroundingRequestInput {
  query: string;
  locationId?: string;
  state?: string;
  city?: string;
  lat?: number;
  lng?: number;
  vehicleName?: string;
  fuelType?: string;
}

export class MapsGroundingServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function queryMapsGroundingForHub(
  input: MapsGroundingRequestInput,
): Promise<MapsGroundingQueryResponse> {
  const trimmedQuery = input.query.trim();
  if (!trimmedQuery) {
    throw new MapsGroundingServiceError('Please enter a location or place question.', 400, 'INVALID_QUERY');
  }
  if (trimmedQuery.length > 400) {
    throw new MapsGroundingServiceError('Question must be 400 characters or fewer.', 400, 'QUERY_TOO_LONG');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) {
    throw new MapsGroundingServiceError(
      'Google Maps area insights require GEMINI_API_KEY to be configured on the server.',
      503,
      'MISSING_API_KEY',
    );
  }

  let hubRow: HubLocationRow | undefined;
  if (input.locationId && input.locationId !== 'all') {
    hubRow = db
      .prepare(
        `SELECT id, name, city, state, address, pin_code, lat, lng
         FROM rental_locations
         WHERE id = ? AND is_active = 1 AND COALESCE(is_archived, 0) = 0`,
      )
      .get(input.locationId) as HubLocationRow | undefined;
  }

  const hasValidClientCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng) &&
    Math.abs(input.lat) <= 90 &&
    Math.abs(input.lng) <= 180;

  const hasHubCoords =
    hubRow !== undefined &&
    typeof hubRow.lat === 'number' &&
    typeof hubRow.lng === 'number' &&
    Number.isFinite(hubRow.lat) &&
    Number.isFinite(hubRow.lng);

  // Prefer the selected hub's coordinates if a hub is explicitly chosen, else use client GPS
  const coordinatesUsed = hasHubCoords
    ? { latitude: hubRow!.lat as number, longitude: hubRow!.lng as number }
    : hasValidClientCoords
      ? { latitude: input.lat as number, longitude: input.lng as number }
      : undefined;

  const cleanCity = input.city && input.city !== 'all' ? input.city.trim() : '';
  const cleanState = input.state && input.state !== 'all' ? input.state.trim() : '';

  const anchorLabel = hubRow
    ? `${hubRow.name} (${hubRow.city}, ${hubRow.state})`
    : coordinatesUsed
      ? 'Your current GPS coordinates'
      : cleanCity || cleanState
        ? [cleanCity, cleanState].filter(Boolean).join(', ')
        : 'India PRUVO Network';

  const contextLines = [
    hubRow
      ? `Pickup Hub Context: ${hubRow.name}, located at ${hubRow.address}, ${hubRow.city}, ${hubRow.state} (PIN ${hubRow.pin_code}).`
      : cleanCity || cleanState
        ? `Location Context: ${[cleanCity, cleanState, 'India'].filter(Boolean).join(', ')}.`
        : null,
    input.vehicleName
      ? `Vehicle Context: ${input.vehicleName}${input.fuelType ? ` (${input.fuelType})` : ''}.`
      : null,
    `User Question: ${trimmedQuery}`,
    'Provide an accurate, concise answer grounded in current Google Maps data with practical local names, distances/timings when available, and bullet points.',
  ]
    .filter(Boolean)
    .join('\n');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const callWithRetry = async () => {
    const delays = [0, 600];
    let lastError: unknown;
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
      try {
        return await ai.models.generateContent({
          model: MAPS_GROUNDING_MODEL,
          contents: contextLines,
          config: {
            tools: [{ googleMaps: {} }],
            ...(coordinatesUsed
              ? {
                  toolConfig: {
                    retrievalConfig: {
                      latLng: coordinatesUsed,
                    },
                  },
                }
              : {}),
          },
        });
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
        const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('unavailable');
        if (!isTransient || attempt === delays.length - 1) {
          throw err;
        }
      }
    }
    throw lastError;
  };

  try {
    const response = await callWithRetry();

    const answer = (response.text ?? '').trim();
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks as
      | RawGroundingChunkLike[]
      | undefined;
    const places = extractMapsGroundingSources(rawChunks);

    if (!answer && places.length === 0) {
      throw new MapsGroundingServiceError(
        'No Google Maps data was returned for that query. Try a more specific place or city question.',
        502,
        'EMPTY_GROUNDING_RESPONSE',
      );
    }

    return {
      model: MAPS_GROUNDING_MODEL,
      answer,
      places,
      anchorLabel,
      coordinatesUsed,
    };
  } catch (err) {
    if (err instanceof MapsGroundingServiceError) {
      throw err;
    }

    const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    const lower = message.toLowerCase();

    if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('api key')) {
      throw new MapsGroundingServiceError(
        'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
        403,
        'GEMINI_AUTH_ERROR',
      );
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
      throw new MapsGroundingServiceError(
        'Google Maps grounding quota reached right now. Please wait a moment and try again, or select a billing-enabled key in Settings > Secrets.',
        429,
        'GEMINI_QUOTA_EXCEEDED',
      );
    }

    throw new MapsGroundingServiceError(
      message || 'Failed to fetch live Google Maps insights.',
      502,
      'GEMINI_UPSTREAM_ERROR',
    );
  }
}
