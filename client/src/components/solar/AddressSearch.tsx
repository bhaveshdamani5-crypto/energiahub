'use client';

import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, errorMessage } from '@/lib/api';

interface SearchResult {
  displayName: string;
  lat: number;
  lng: number;
}

interface Props {
  onChoose: (result: SearchResult) => void;
  onCurrentLocation: (lat: number, lng: number) => void;
  label?: string;
  placeholder?: string;
  hint?: string;
  searchContext?: 'BENGALURU';
}

function coordinatesFromQuery(query: string): SearchResult | null {
  const match = query.trim().match(/^([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) return null;
  return { displayName: `${lat}, ${lng}`, lat, lng };
}

export function AddressSearch({
  onChoose,
  onCurrentLocation,
  label = 'Find your home',
  placeholder = 'Search an address or neighbourhood',
  hint,
  searchContext,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchedQuery, setSearchedQuery] = useState('');
  const [locationLoading, setLocationLoading] = useState(false);
  const listId = `address-options-${useId().replace(/:/g, '')}`;
  const selectedQuery = useRef('');
  const inputHint = searchContext === 'BENGALURU'
    ? `${hint ?? 'Search Bengaluru areas, streets, and landmarks.'} Results prioritize Bengaluru; include another city or country to search elsewhere.`
    : hint ?? 'Enter a street, area, city and country, then choose the matching result.';

  useEffect(() => {
    const trimmed = query.trim();
    const isCoordinates = coordinatesFromQuery(trimmed) !== null;
    if (trimmed === selectedQuery.current) {
      selectedQuery.current = '';
      return;
    }
    selectedQuery.current = '';
    setResults([]);
    setActiveIndex(-1);
    setError('');
    setSearchedQuery('');
    setLoading(false);
    if (trimmed.length < 3 || isCoordinates) {
      return;
    }

    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (searchContext === 'BENGALURU') params.set('near', 'bengaluru');
        const found = await api<SearchResult[]>(`/geo/search?${params}`, { signal: controller.signal });
        if (active) {
          setResults(found);
          setSearchedQuery(trimmed);
          setActiveIndex(-1);
        }
      } catch (reason) {
        if (active && !controller.signal.aborted) {
          setResults([]);
          setSearchedQuery(trimmed);
          setError(`${errorMessage(reason, 'Address search is temporarily unavailable.')} Check your internet connection, add the city and country, or place the pin on the map.`);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 600);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchContext]);

  function choose(result: SearchResult) {
    selectedQuery.current = result.displayName;
    setQuery(result.displayName);
    setResults([]);
    onChoose(result);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    } else if (event.key === 'Enter' && coordinatesFromQuery(query)) {
      event.preventDefault();
      const location = coordinatesFromQuery(query);
      if (location) {
        selectedQuery.current = location.displayName;
        setQuery(location.displayName);
        setResults([]);
        onChoose(location);
      }
    } else if (event.key === 'Enter' && results.length) {
      event.preventDefault();
      choose(results[activeIndex >= 0 ? activeIndex : 0]);
    } else if (event.key === 'Escape') {
      setResults([]);
      setActiveIndex(-1);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError('Location access is not available in this browser.');
      return;
    }
    setLocationLoading(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocationLoading(false);
        const coordinates = `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
        selectedQuery.current = coordinates;
        setQuery(coordinates);
        setResults([]);
        onCurrentLocation(coords.latitude, coords.longitude);
      },
      (reason) => {
        setLocationLoading(false);
        setError(reason.code === reason.PERMISSION_DENIED
          ? 'Location permission was denied. You can search for your address instead.'
          : 'Could not get your location. Please try again or search for your address.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Input
            label={label}
            placeholder={placeholder}
            autoComplete="street-address"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={results.length > 0 || loading}
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            hint={loading ? 'Searching addresses…' : inputHint}
          />
        </div>
        {coordinatesFromQuery(query) && query !== selectedQuery.current && <p role="status" className="mt-2 text-sm text-slate-600">Press Enter to use these coordinates as the map location.</p>}
        <Button type="button" variant="secondary" loading={locationLoading} onClick={useCurrentLocation}>
          Use my location
        </Button>
      </div>
      {results.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Address search results" className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((result, index) => (
            <li key={`${result.lat},${result.lng}`} id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(result)}
                className={`w-full px-4 py-3 text-left text-sm hover:bg-emerald-50 ${index === activeIndex ? 'bg-emerald-50' : ''}`}
              >
                {result.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && searchedQuery === query.trim() && results.length === 0 && query.trim().length >= 3 && (
        <p role="status" className="mt-2 text-sm text-slate-600">No matching addresses found. Try adding the city, region or country, or place the pin on the map.</p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
