import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import SearchBar from '../../ui/SearchBar';
import BuyerSearchSuggestions from './BuyerSearchSuggestions';
import BuyerSearchDiscovery from './BuyerSearchDiscovery';

const RECENT_SEARCHES_KEY = 'zinoo.recent-searches';

function readRecentSearches() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((item) => typeof item === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export default function BuyerSearchHeader({
  homeSearchQuery,
  voiceSearchActive,
  searchableProjects,
  placeSuggestions,
  placeSearchError,
  placeSearchLoading = false,
  onRetryPlaceSearch,
  onQueryChange,
  onSearchKeyDown,
  onActivateMap,
  onClearSearch,
  onStartVoiceSearch,
  onProjectSelect,
  onPlaceSelect,
  showSearchOverlays = true
}) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const searchShellRef = useRef(null);

  useEffect(() => {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recentSearches));
  }, [recentSearches]);

  useEffect(() => {
    const closeSearchOnOutsidePress = (event) => {
      if (!searchShellRef.current?.contains(event.target)) setSearchFocused(false);
    };

    document.addEventListener('pointerdown', closeSearchOnOutsidePress, true);
    return () => document.removeEventListener('pointerdown', closeSearchOnOutsidePress, true);
  }, []);

  const rememberSearch = (query) => {
    const normalized = query.trim();
    if (!normalized) return;
    setRecentSearches((current) => [
      normalized,
      ...current.filter((item) => item.toLowerCase() !== normalized.toLowerCase())
    ].slice(0, 6));
  };

  const chooseDiscoverySearch = (query) => {
    rememberSearch(query);
    onQueryChange({ target: { value: query } });
  };

  return (
    <div
      ref={searchShellRef}
      className="buyer-workspace-search-shell"
      onFocusCapture={() => { setSearchFocused(true); onActivateMap?.(); }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false);
      }}
    >
      <SearchBar
        className="buyer-workspace-search"
        placeholder="Search projects, locations..."
        leadingIcon={(
          <Search aria-hidden="true" />
        )}
        value={homeSearchQuery}
        onChange={onQueryChange}
        onKeyDown={(event) => {
            if (event.key === 'Enter') rememberSearch(homeSearchQuery);
            onSearchKeyDown(event);
        }}
        ariaLabel="Search projects, layouts or locations"
        trailingWidget={homeSearchQuery ? (
          <button type="button" className="buyer-search-clear" onClick={onClearSearch} aria-label="Clear search">
            <X size={16} />
          </button>
        ) : null}
      />
      {showSearchOverlays && searchFocused && !homeSearchQuery.trim() && (
        <BuyerSearchDiscovery
          recentSearches={recentSearches}
          onSearch={chooseDiscoverySearch}
          onRemoveRecent={(query) => setRecentSearches((current) => current.filter((item) => item !== query))}
          onClearRecent={() => setRecentSearches([])}
        />
      )}
      {showSearchOverlays && searchFocused && homeSearchQuery.trim().length >= 2 && (
        <BuyerSearchSuggestions
          searchableProjects={searchableProjects}
          placeSuggestions={placeSuggestions}
          placeSearchError={placeSearchError}
          placeSearchLoading={placeSearchLoading}
          searchQuery={homeSearchQuery}
          onRetryPlaceSearch={onRetryPlaceSearch}
          onProjectSelect={(project) => {
            rememberSearch(project.name || homeSearchQuery);
            onProjectSelect(project);
          }}
          onPlaceSelect={(place) => {
            rememberSearch(place.placePrediction?.mainText?.toString() || homeSearchQuery);
            onPlaceSelect(place);
          }}
        />
      )}
    </div>
  );
}
