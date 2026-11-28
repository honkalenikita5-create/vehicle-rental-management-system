export const MAPS_GROUNDING_MODEL = 'gemini-4-hydrogen';

export interface MapsGroundingReviewLink {
  title: string;
  googleMapsUri: string;
  authorName?: string;
  relativeTime?: string;
}

export interface MapsGroundingPlaceLink {
  title: string;
  uri: string;
  placeId?: string;
  reviews: MapsGroundingReviewLink[];
}

export interface MapsGroundingQueryResponse {
  model: string;
  answer: string;
  places: MapsGroundingPlaceLink[];
  anchorLabel: string;
  coordinatesUsed?: {
    latitude: number;
    longitude: number;
  };
}

export interface MapsPresetPrompt {
  id: string;
  label: string;
  query: string;
}

function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface RawGroundingChunkLike {
  maps?: {
    uri?: string;
    title?: string;
    placeId?: string;
    placeAnswerSources?: {
      reviewSnippets?: Array<{
        title?: string;
        googleMapsUri?: string;
        relativePublishTimeDescription?: string;
        authorAttribution?: {
          displayName?: string;
        };
      }>;
      reviewSnippet?: Array<{
        title?: string;
        googleMapsUri?: string;
        relativePublishTimeDescription?: string;
        authorAttribution?: {
          displayName?: string;
        };
      }>;
    };
  };
}

export function extractMapsGroundingSources(
  chunks: ReadonlyArray<RawGroundingChunkLike> | undefined | null,
): MapsGroundingPlaceLink[] {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return [];
  }

  const byUri = new Map<string, MapsGroundingPlaceLink>();

  for (const chunk of chunks) {
    const maps = chunk?.maps;
    if (!maps || !isSafeHttpUrl(maps.uri)) continue;

    const uri = maps.uri.trim();
    const title = (maps.title ?? '').trim() || 'View on Google Maps';
    const rawSnippets = [
      ...(maps.placeAnswerSources?.reviewSnippets ?? []),
      ...(maps.placeAnswerSources?.reviewSnippet ?? []),
    ];

    const reviews: MapsGroundingReviewLink[] = [];
    const seenReviewUris = new Set<string>();
    for (const snippet of rawSnippets) {
      if (!isSafeHttpUrl(snippet?.googleMapsUri)) continue;
      const reviewUri = snippet.googleMapsUri.trim();
      if (seenReviewUris.has(reviewUri)) continue;
      seenReviewUris.add(reviewUri);
      reviews.push({
        title: (snippet.title ?? '').trim() || 'Google Maps review',
        googleMapsUri: reviewUri,
        authorName: snippet.authorAttribution?.displayName?.trim() || undefined,
        relativeTime: snippet.relativePublishTimeDescription?.trim() || undefined,
      });
    }

    const existing = byUri.get(uri);
    if (existing) {
      for (const r of reviews) {
        if (!existing.reviews.some((er) => er.googleMapsUri === r.googleMapsUri)) {
          existing.reviews.push(r);
        }
      }
      continue;
    }

    byUri.set(uri, {
      title,
      uri,
      placeId: maps.placeId?.trim() || undefined,
      reviews,
    });
  }

  return Array.from(byUri.values());
}

export function buildMapsGroundingPresets(opts: {
  hubName?: string;
  city?: string;
  state?: string;
  fuelType?: string;
}): MapsPresetPrompt[] {
  const placeLabel = opts.hubName
    ? opts.hubName
    : opts.city && opts.city !== 'all'
      ? opts.city
      : opts.state && opts.state !== 'all'
        ? opts.state
        : 'this pickup location';

  const isEv = (opts.fuelType ?? '').toLowerCase().includes('electric');

  return [
    {
      id: 'charging-fuel',
      label: isEv ? 'EV Fast Chargers Nearby' : 'Fuel & EV Stations',
      query: isEv
        ? `What are the top EV fast charging stations near ${placeLabel}? Include connector types or ratings if available.`
        : `What are the nearest 24-hour petrol/diesel fuel stations and EV chargers around ${placeLabel}?`,
    },
    {
      id: 'transit',
      label: 'Metro, Rail & Airport Access',
      query: `What are the closest metro stations, railway stations, and airport routes to reach ${placeLabel}?`,
    },
    {
      id: 'drives',
      label: 'Weekend Drive Routes',
      query: `Suggest 3 scenic self-drive road trip destinations starting from ${placeLabel} with approximate highway driving times.`,
    },
  ];
}

export interface MarkdownBlock {
  type: 'heading' | 'bullet' | 'paragraph';
  text: string;
}

export function parseMarkdownBlocks(rawText: string): MarkdownBlock[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (/^#{1,4}\s+/.test(trimmed)) {
      blocks.push({
        type: 'heading',
        text: trimmed.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, ''),
      });
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      blocks.push({
        type: 'bullet',
        text: trimmed
          .replace(/^[-*•]\s+/, '')
          .replace(/^\d+\.\s+/, '')
          .replace(/\*\*/g, ''),
      });
      continue;
    }

    blocks.push({
      type: 'paragraph',
      text: trimmed.replace(/\*\*/g, ''),
    });
  }

  return blocks;
}
