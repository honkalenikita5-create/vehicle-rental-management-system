import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bike,
  Bus,
  Car,
  Crown,
  Flame,
  Gauge,
  Search,
  Sparkles,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  buildPopularCategorySuggestions,
  type CategorySearchSuggestion,
} from '../shared/searchSuggestions.ts';
import type { VehicleCategory } from '../shared/types.ts';

interface CategorySearchInputProps {
  value: string;
  onChange: (value: string) => void;
  categories: Array<{
    id?: string;
    name: string;
    slug: string;
    description?: string;
    sortOrder?: number;
    vehicleCount?: number;
    availableVehicleCount?: number;
    bookingCount?: number;
  }>;
  selectedCategory: string;
  onSelectCategory: (slug: string) => void;
  onSubmitSearch?: (query: string) => void;
}

function getCategoryIcon(slug: string) {
  switch (slug.toLowerCase()) {
    case 'electric':
      return Zap;
    case 'suvs':
      return Truck;
    case 'luxury':
      return Crown;
    case 'bikes':
      return Bike;
    case 'scooters':
      return Gauge;
    case 'vans':
      return Bus;
    default:
      return Car;
  }
}

export function CategorySearchInput({
  value,
  onChange,
  categories,
  selectedCategory,
  onSelectCategory,
  onSubmitSearch,
}: CategorySearchInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [serverSuggestions, setServerSuggestions] = useState<CategorySearchSuggestion[] | null>(
    null,
  );
  const [serverQuery, setServerQuery] = useState<string | null>(null);

  const normalizedCategories: VehicleCategory[] = useMemo(
    () =>
      categories.map((c, idx) => ({
        id: c.id ?? `cat-${c.slug}`,
        name: c.name,
        slug: c.slug,
        description: c.description ?? '',
        sortOrder: c.sortOrder ?? idx + 1,
        vehicleCount: c.vehicleCount,
        availableVehicleCount: c.availableVehicleCount,
        bookingCount: c.bookingCount,
      })),
    [categories],
  );

  // Instant 0ms local suggestions while typing
  const instantSuggestions = useMemo(
    () =>
      buildPopularCategorySuggestions({
        categories: normalizedCategories,
        query: value,
        limit: 5,
      }),
    [normalizedCategories, value],
  );

  // Live SQLite-backed popularity & vehicle-match refinement as the user types
  useEffect(() => {
    if (!open) return;

    const trimmed = value.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams();
      if (trimmed) qs.set('q', trimmed);
      qs.set('limit', '5');
      apiFetch<{ query: string; suggestions: CategorySearchSuggestion[] }>(
        `/api/vehicles/suggestions?${qs.toString()}`,
        { signal: controller.signal },
      )
        .then((res) => {
          setServerQuery(trimmed);
          setServerSuggestions(res.suggestions);
        })
        .catch(() => {
          // Keep instant local suggestions on network/abort
        });
    }, 50);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, open]);

  // Close on outside pointer click
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const displayedSuggestions =
    serverSuggestions && serverQuery === value.trim() ? serverSuggestions : instantSuggestions;

  const hasDirectMatch = displayedSuggestions.some((s) => s.isDirectMatch);

  const handleChooseCategory = (slug: string) => {
    setOpen(false);
    setActiveIndex(-1);
    onSelectCategory(slug);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      setActiveIndex(0);
      e.preventDefault();
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!open || displayedSuggestions.length === 0) {
      if (e.key === 'Enter' && onSubmitSearch) {
        onSubmitSearch(value);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % displayedSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? displayedSuggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && displayedSuggestions[activeIndex]) {
        e.preventDefault();
        handleChooseCategory(displayedSuggestions[activeIndex].category.slug);
      } else {
        setOpen(false);
        setActiveIndex(-1);
        onSubmitSearch?.(value);
      }
    }
  };

  return (
    <div ref={containerRef} className="lg:col-span-2 relative">
      <label htmlFor="cat-search" className="sr-only">
        Search vehicle
      </label>
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" aria-hidden="true" />
      <input
        id="cat-search"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && displayedSuggestions.length > 0}
        aria-controls="catalog-category-suggestions"
        aria-activedescendant={
          open && activeIndex >= 0 ? `cat-suggestion-${activeIndex}` : undefined
        }
        autoComplete="off"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search brand, model, city..."
        className="w-full h-10 pl-9 pr-8 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            setActiveIndex(-1);
            setOpen(true);
          }}
          aria-label="Clear search text"
          className="absolute right-2.5 top-2.5 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {open && displayedSuggestions.length > 0 && (
        <div
          id="catalog-category-suggestions"
          role="listbox"
          aria-label="Popular vehicle categories"
          className="absolute left-0 right-0 top-11 z-40 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        >
          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              {value.trim() && hasDirectMatch
                ? 'Popular & Matching Categories'
                : 'Popular Vehicle Categories'}
            </span>
            {value.trim() && (
              <span className="text-[11px] text-slate-500 truncate">
                for &ldquo;{value.trim()}&rdquo;
              </span>
            )}
          </div>

          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {displayedSuggestions.map((item, idx) => {
              const { category, isDirectMatch, isPopular, matchedVehicleCount } = item;
              const Icon = getCategoryIcon(category.slug);
              const isHighlighted = idx === activeIndex;
              const isSelected = selectedCategory === category.slug;

              const countParts: string[] = [];
              if (matchedVehicleCount > 0 && value.trim()) {
                countParts.push(`${matchedVehicleCount} matching`);
              }
              if (typeof category.availableVehicleCount === 'number') {
                countParts.push(`${category.availableVehicleCount} available`);
              } else if (typeof category.vehicleCount === 'number') {
                countParts.push(`${category.vehicleCount} vehicles`);
              }
              if (typeof category.bookingCount === 'number' && category.bookingCount > 0) {
                countParts.push(`${category.bookingCount} bookings`);
              }

              return (
                <li
                  key={category.slug}
                  id={`cat-suggestion-${idx}`}
                  role="option"
                  aria-selected={isSelected || isHighlighted}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleChooseCategory(category.slug);
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-blue-50'
                        : isSelected
                          ? 'bg-slate-50'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          isDirectMatch || isSelected
                            ? 'bg-blue-50 border-blue-200 text-blue-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900">
                            {category.name}
                          </span>
                          {isPopular && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                              Popular
                            </span>
                          )}
                          {isDirectMatch && value.trim() && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                              Match
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {countParts.length > 0 ? countParts.join(' · ') : category.description}
                        </p>
                      </div>
                    </div>

                    <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                      {isSelected ? 'Selected' : 'Explore →'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
