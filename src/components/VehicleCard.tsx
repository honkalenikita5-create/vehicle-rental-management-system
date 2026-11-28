import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, Heart, Scale, Star } from 'lucide-react';
import { formatINR, formatVehicleModelVariant } from '../shared/validation.ts';
import type { Vehicle } from '../shared/types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { useCompare } from '../context/CompareContext.tsx';

interface VehicleCardProps {
  vehicle: Vehicle;
  pickupAt?: string;
  returnAt?: string;
}

export function VehicleCard({ vehicle, pickupAt, returnAt }: VehicleCardProps) {
  const [imgError, setImgError] = useState(false);
  const { isCompared, toggleCompare, isFavourite, toggleFavourite } = useCompare();
  const compared = isCompared(vehicle.id);
  const saved = isFavourite(vehicle.id);

  const primaryImage = vehicle.images[0];
  const dateParams =
    pickupAt && returnAt
      ? `?pickupAt=${encodeURIComponent(pickupAt)}&returnAt=${encodeURIComponent(returnAt)}`
      : '';

  return (
    <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-shadow hover:shadow-md">
      <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
        {primaryImage && !imgError ? (
          <img
            src={primaryImage}
            alt={`${vehicle.brand} ${vehicle.model} ${vehicle.year}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4">
            <Car className="w-10 h-10 mb-2 text-slate-400" aria-hidden="true" />
            <span className="text-xs font-medium text-center">{vehicle.name}</span>
          </div>
        )}
      </div>

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">
              {vehicle.brand} · {formatVehicleModelVariant(vehicle.model, vehicle.variant)} · {vehicle.year}
            </p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900 line-clamp-2 leading-snug">{vehicle.name}</h3>
          </div>
          <StatusBadge status={vehicle.status} />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {vehicle.categoryName ?? vehicle.categorySlug} <span aria-hidden="true">·</span>{' '}
            {vehicle.fuelType} <span aria-hidden="true">·</span> {vehicle.transmission}{' '}
            <span aria-hidden="true">·</span> {vehicle.seatingCapacity} Seats
          </span>
          {(vehicle.reviewCount ?? 0) > 0 ? (
            <span className="inline-flex items-center gap-1 font-semibold text-slate-900 tabular-nums">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
              {Number(vehicle.averageRating ?? 0).toFixed(1)}
              <span className="font-normal text-slate-500">({vehicle.reviewCount})</span>
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">New listing</span>
          )}
        </div>

        <p className="mt-1 text-xs text-slate-500 truncate">
          {(vehicle.supportedLocations?.length ?? 0) === 0
            ? 'No pickup locations available'
            : vehicle.supportedLocations && vehicle.supportedLocations.length > 1
              ? `Pickup Hubs: ${Array.from(new Set(vehicle.supportedLocations.map((l) => l.city))).join(', ')} (${vehicle.supportedLocations.length} hubs)`
              : `Hub: ${vehicle.supportedLocations?.[0]?.name ?? vehicle.locationName ?? vehicle.locationCity ?? 'PRUVO Hub'}`}
        </p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => toggleCompare(vehicle.id)}
            aria-pressed={compared}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              compared
                ? 'bg-blue-50 border-blue-300 text-blue-800'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Scale className="w-3.5 h-3.5" aria-hidden="true" />
            {compared ? 'In Compare' : 'Compare'}
          </button>

          <button
            type="button"
            onClick={() => {
              void toggleFavourite(vehicle.id);
            }}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${vehicle.name} from favourites` : `Favourite ${vehicle.name}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              saved
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${saved ? 'fill-rose-600 text-rose-600' : ''}`} aria-hidden="true" />
            {saved ? 'Favourited' : 'Favourite'}
          </button>
        </div>

        <div className="mt-auto pt-4 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">Daily rate</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {formatINR(vehicle.pricePerDay)}
              <span className="text-xs font-normal text-slate-500"> / day</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/vehicles/${vehicle.id}${dateParams}`}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              View Details
            </Link>
            <Link
              to={`/vehicles/${vehicle.id}${dateParams ? `${dateParams}&book=1` : '?book=1'}`}
              className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                vehicle.status === 'Available'
                  ? 'text-white bg-blue-700 hover:bg-blue-800'
                  : 'text-slate-400 bg-slate-100 pointer-events-none'
              }`}
              aria-disabled={vehicle.status !== 'Available'}
            >
              Book Now
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
