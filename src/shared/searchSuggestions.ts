import type { VehicleCategory } from './types';

export interface CategorySearchSuggestion {
  category: VehicleCategory;
  isDirectMatch: boolean;
  isPopular: boolean;
  matchedVehicleCount: number;
  popularityScore: number;
}

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  cars: ['car', 'sedan', 'hatchback', 'compact', 'city', 'commute'],
  suvs: ['suv', '4x4', 'offroad', 'off-road', '7 seater', 'family', 'crossover'],
  electric: ['ev', 'electric', 'battery', 'zero emission', 'green', 'nexon ev', 'byd'],
  luxury: ['luxury', 'premium', 'executive', 'sedan', 'chauffeur', 'mercedes', 'bmw'],
  bikes: ['bike', 'motorcycle', 'two wheeler', '2 wheeler', 'cruiser', 'royal enfield'],
  scooters: ['scooter', 'scooty', 'moped', 'two wheeler', '2 wheeler', 'activa', 'ather'],
  vans: ['van', 'mpv', 'minivan', 'group', 'innova', 'traveller', 'people mover'],
};

function computePopularityScore(cat: VehicleCategory): number {
  const bookings = cat.bookingCount ?? 0;
  const available = cat.availableVehicleCount ?? 0;
  const total = cat.vehicleCount ?? 0;
  return bookings * 10 + available * 2 + total;
}

function getCategoryMatchStrength(
  cat: VehicleCategory,
  qLower: string,
  matchedVehicleCount: number,
): number {
  if (!qLower) return 0;

  const nameLower = cat.name.toLowerCase();
  const slugLower = cat.slug.toLowerCase();
  const descLower = cat.description.toLowerCase();
  const synonyms = CATEGORY_SYNONYMS[slugLower] ?? [];

  if (nameLower === qLower || slugLower === qLower) return 100;
  if (nameLower.startsWith(qLower) || slugLower.startsWith(qLower)) return 85;
  if (nameLower.includes(qLower) || slugLower.includes(qLower)) return 70;
  if (synonyms.some((kw) => kw.startsWith(qLower) || kw.includes(qLower))) return 55;
  if (descLower.includes(qLower)) return 40;
  if (matchedVehicleCount > 0) return 35 + Math.min(20, matchedVehicleCount * 3);

  return 0;
}

export function buildPopularCategorySuggestions(options: {
  categories: VehicleCategory[];
  query: string;
  limit?: number;
  matchedCountsBySlug?: Record<string, number>;
}): CategorySearchSuggestion[] {
  const { categories, query, limit = 5, matchedCountsBySlug = {} } = options;
  if (categories.length === 0) return [];

  const qLower = query.trim().toLowerCase();

  const sortedByPopularity = [...categories].sort(
    (a, b) =>
      computePopularityScore(b) - computePopularityScore(a) ||
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name),
  );

  const popularSlugs = new Set(sortedByPopularity.slice(0, 4).map((c) => c.slug));

  const ranked = categories
    .map((cat) => {
      const matchedVehicleCount = matchedCountsBySlug[cat.slug] ?? 0;
      const matchStrength = getCategoryMatchStrength(cat, qLower, matchedVehicleCount);
      const popularityScore = computePopularityScore(cat);
      return {
        category: cat,
        matchStrength,
        isDirectMatch: matchStrength > 0,
        isPopular: popularSlugs.has(cat.slug) || (cat.bookingCount ?? 0) > 0,
        matchedVehicleCount,
        popularityScore,
      };
    })
    .sort((a, b) => {
      if (qLower) {
        if (a.isDirectMatch !== b.isDirectMatch) {
          return a.isDirectMatch ? -1 : 1;
        }
        if (a.matchStrength !== b.matchStrength) {
          return b.matchStrength - a.matchStrength;
        }
      }
      return (
        b.popularityScore - a.popularityScore ||
        a.category.sortOrder - b.category.sortOrder ||
        a.category.name.localeCompare(b.category.name)
      );
    });

  return ranked.slice(0, Math.max(1, limit)).map(({ matchStrength: _m, ...rest }) => rest);
}
