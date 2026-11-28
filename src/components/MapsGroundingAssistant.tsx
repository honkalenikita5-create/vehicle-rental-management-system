import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { RentalLocation } from '../shared/types.ts';
import {
  buildMapsGroundingPresets,
  parseMarkdownBlocks,
  type MapsGroundingQueryResponse,
} from '../shared/mapsGrounding.ts';

export interface MapsGroundingAssistantProps {
  hub?: RentalLocation | null;
  state?: string;
  city?: string;
  fuelType?: string;
  vehicleName?: string;
  defaultExpanded?: boolean;
  className?: string;
}

export function MapsGroundingAssistant({
  hub = null,
  state,
  city,
  fuelType,
  vehicleName,
  defaultExpanded = false,
  className = '',
}: MapsGroundingAssistantProps) {
  const inputId = useId();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [result, setResult] = useState<MapsGroundingQueryResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const presets = useMemo(
    () =>
      buildMapsGroundingPresets({
        hubName: hub?.name,
        city: hub?.city ?? city,
        state: hub?.state ?? state,
        fuelType,
      }),
    [hub?.name, hub?.city, hub?.state, city, state, fuelType],
  );

  useEffect(() => {
    setResult(null);
    setErrorMessage(null);
  }, [hub?.id, state, city]);

  const handleLocateUser = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMessage('Browser geolocation is unavailable on this device.');
      return;
    }

    setLocating(true);
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setErrorMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was denied. Insights will remain anchored to the selected pickup hub.'
            : 'Unable to determine your GPS coordinates right now.',
        );
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const runGroundingQuery = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed || loading) return;

    setExpanded(true);
    setQuery(trimmed);
    setLoading(true);
    setErrorMessage(null);

    try {
      const data = await apiFetch<MapsGroundingQueryResponse>('/api/maps/grounding', {
        method: 'POST',
        body: JSON.stringify({
          query: trimmed,
          locationId: hub?.id,
          state: hub?.state ?? state,
          city: hub?.city ?? city,
          lat: userCoords?.lat,
          lng: userCoords?.lng,
          vehicleName,
          fuelType,
        }),
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load Google Maps data right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const blocks = useMemo(
    () => (result?.answer ? parseMarkdownBlocks(result.answer) : []),
    [result?.answer],
  );

  const anchorDisplay = hub
    ? `${hub.name} · ${hub.city}`
    : userCoords
      ? 'Your current GPS coordinates'
      : city && city !== 'all'
        ? city
        : state && state !== 'all'
          ? state
          : 'India PRUVO Network';

  return (
    <div
      className={`border border-slate-200 rounded-xl bg-white overflow-hidden ${className}`}
      data-testid="maps-grounding-assistant"
    >
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              Nearby Area Insights via Google Maps
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Anchored to: {anchorDisplay}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!hub && (
            <button
              type="button"
              onClick={handleLocateUser}
              disabled={locating}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              ) : (
                <Navigation className="w-3 h-3 text-blue-700" aria-hidden="true" />
              )}
              <span>{userCoords ? 'GPS Active' : 'Use GPS'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer transition-colors"
          >
            {expanded ? 'Hide Insights' : 'Explore Area'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-3.5 space-y-3">
          {/* Quick Presets */}
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  void runGroundingQuery(preset.query);
                }}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Search Input (div-based so safe inside outer booking/search forms) */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <label htmlFor={inputId} className="sr-only">
                Ask Google Maps about nearby chargers, fuel, transit, or routes
              </label>
              <input
                id={inputId}
                type="text"
                value={query}
                maxLength={400}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runGroundingQuery(query);
                  }
                }}
                placeholder="Ask about EV chargers, fuel pumps, transit, or drive routes..."
                className="w-full h-9 pl-3 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
              />
            </div>
            <button
              type="button"
              disabled={!query.trim() || loading}
              onClick={() => {
                void runGroundingQuery(query);
              }}
              aria-label="Ask Google Maps"
              className="h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Ask Maps</span>
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          {loading && (
            <div className="py-3 flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
              <span>Fetching live Google Maps data...</span>
            </div>
          )}

          {result && !loading && (
            <div className="space-y-3 pt-1 border-t border-slate-100">
              {blocks.length > 0 && (
                <div className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                  {blocks.map((block, idx) => {
                    if (block.type === 'heading') {
                      return (
                        <p key={idx} className="font-bold text-slate-900 pt-1">
                          {block.text}
                        </p>
                      );
                    }
                    if (block.type === 'bullet') {
                      return (
                        <p key={idx} className="pl-3 relative before:content-['•'] before:absolute before:left-0 before:text-blue-700">
                          {block.text}
                        </p>
                      );
                    }
                    return <p key={idx}>{block.text}</p>;
                  })}
                </div>
              )}

              {result.places.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Google Maps Sources &amp; Places
                  </p>
                  <ul className="space-y-1.5">
                    {result.places.map((place) => (
                      <li
                        key={place.uri}
                        className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                      >
                        <a
                          href={place.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{place.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>

                        {place.reviews.length > 0 && (
                          <ul className="pl-5 space-y-1">
                            {place.reviews.map((rev) => (
                              <li key={rev.googleMapsUri} className="text-[11px] text-slate-600">
                                <a
                                  href={rev.googleMapsUri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-slate-700 hover:text-blue-700 underline"
                                >
                                  {rev.title}
                                </a>
                                {(rev.authorName || rev.relativeTime) && (
                                  <span className="text-slate-400">
                                    {' '}
                                    — {[rev.authorName, rev.relativeTime].filter(Boolean).join(', ')}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
