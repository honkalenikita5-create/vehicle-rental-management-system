import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';

const STORAGE_KEY = 'pruvo_compare_ids';
const GUEST_FAV_KEY = 'pruvo_guest_favourites';

function readGuestFavourites(): string[] {
  try {
    const raw = localStorage.getItem(GUEST_FAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeGuestFavourites(ids: string[]): void {
  try {
    localStorage.setItem(GUEST_FAV_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

interface CompareContextValue {
  compareIds: string[];
  favouriteIds: string[];
  notice: string | null;
  clearNotice: () => void;
  toggleCompare: (vehicleId: string) => void;
  removeCompare: (vehicleId: string) => void;
  clearCompare: () => void;
  isCompared: (vehicleId: string) => boolean;
  isFavourite: (vehicleId: string) => boolean;
  toggleFavourite: (vehicleId: string) => Promise<boolean>;
  refreshFavourites: () => Promise<void>;
}

const CompareContext = createContext<CompareContextValue | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 3).map(String) : [];
    } catch {
      return [];
    }
  });
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() => readGuestFavourites());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compareIds));
    } catch {
      // ignore storage errors
    }
  }, [compareIds]);

  const refreshFavourites = useCallback(async () => {
    if (!user || user.role !== 'CUSTOMER') {
      setFavouriteIds(readGuestFavourites());
      return;
    }
    try {
      const res = await apiFetch<{ vehicleIds: string[] }>('/api/customer/favourites');
      setFavouriteIds(res.vehicleIds ?? []);
    } catch {
      setFavouriteIds([]);
    }
  }, [user]);

  useEffect(() => {
    void refreshFavourites();
  }, [refreshFavourites]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const toggleCompare = useCallback(
    (vehicleId: string) => {
      if (compareIds.includes(vehicleId)) {
        setCompareIds((prev) => prev.filter((id) => id !== vehicleId));
        setNotice(null);
        showToast('Removed vehicle from comparison list.', 'info');
        return;
      }
      if (compareIds.length >= 3) {
        const msg = 'You can compare up to 3 vehicles at a time. Remove one before adding another.';
        setNotice(msg);
        showToast(msg, 'error');
        return;
      }
      setCompareIds((prev) => (prev.includes(vehicleId) || prev.length >= 3 ? prev : [...prev, vehicleId]));
      setNotice(null);
      showToast('Added vehicle to comparison list.', 'success');
    },
    [compareIds, showToast],
  );

  const removeCompare = useCallback(
    (vehicleId: string) => {
      setCompareIds((prev) => prev.filter((id) => id !== vehicleId));
      setNotice(null);
      showToast('Removed vehicle from comparison list.', 'info');
    },
    [showToast],
  );

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    setNotice(null);
  }, []);

  const isCompared = useCallback((vehicleId: string) => compareIds.includes(vehicleId), [compareIds]);
  const isFavourite = useCallback((vehicleId: string) => favouriteIds.includes(vehicleId), [favouriteIds]);

  const toggleFavourite = useCallback(
    async (vehicleId: string): Promise<boolean> => {
      const currentlySaved = favouriteIds.includes(vehicleId);
      if (!user || user.role !== 'CUSTOMER') {
        const next = currentlySaved
          ? favouriteIds.filter((id) => id !== vehicleId)
          : [...favouriteIds, vehicleId];
        setFavouriteIds(next);
        writeGuestFavourites(next);
        showToast(
          currentlySaved
            ? 'Removed from favourites.'
            : 'Added to favourites. Sign in to sync across devices.',
          currentlySaved ? 'info' : 'success',
        );
        return true;
      }
      try {
        if (currentlySaved) {
          await apiFetch(`/api/customer/favourites/${vehicleId}`, { method: 'DELETE' });
          setFavouriteIds((prev) => prev.filter((id) => id !== vehicleId));
          showToast('Removed from saved favourites.', 'info');
        } else {
          await apiFetch(`/api/customer/favourites/${vehicleId}`, { method: 'POST' });
          setFavouriteIds((prev) => [...prev, vehicleId]);
          showToast('Saved vehicle to your favourites.', 'success');
        }
        return true;
      } catch {
        showToast('Unable to update saved vehicles.', 'error');
        return false;
      }
    },
    [user, favouriteIds, showToast],
  );

  return (
    <CompareContext.Provider
      value={{
        compareIds,
        favouriteIds,
        notice,
        clearNotice,
        toggleCompare,
        removeCompare,
        clearCompare,
        isCompared,
        isFavourite,
        toggleFavourite,
        refreshFavourites,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) {
    throw new Error('useCompare must be used inside CompareProvider');
  }
  return ctx;
}
