import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, LocateFixed, Map as MapIcon, MapPin, Maximize2, Minimize2, Satellite, Search } from 'lucide-react';
import { CHAKAN_MAP_POSITION } from '../utils/chakanLocation';
import { getGoogleMapsErrorMessage, googleMapsConfig, googleMapsMissingMessage } from '../maps/googleMapsConfig';
import { loadGoogleMaps } from '../maps/googleMaps';

const firstComponent = (components = [], types = []) => (
  components.find((component) => types.some((type) => component.types?.includes(type)))?.long_name || ''
);

const componentsToLocation = (components = [], current = {}) => ({
  locality: firstComponent(components, ['sublocality_level_1', 'sublocality', 'neighborhood']) || current.locality || '',
  city: firstComponent(components, ['locality', 'administrative_area_level_2']) || current.city || '',
  state: firstComponent(components, ['administrative_area_level_1']) || current.state || ''
});

export default function FlatLocationPicker({ value, onChange }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const markerRef = useRef(null);
  const listenersRef = useRef([]);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const placeSessionRef = useRef(null);
  const requestRef = useRef(0);
  const fullscreenCenterRef = useRef(null);
  const [mapStatus, setMapStatus] = useState('loading');
  const [mapError, setMapError] = useState('');
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locating, setLocating] = useState(false);
  const [mapType, setMapType] = useState('satellite');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => { valueRef.current = value; }, [value]);

  useEffect(() => {
    if (!mapRef.current || !mapsRef.current || mapStatus !== 'ready') return;
    mapRef.current.setMapTypeId(mapType === 'satellite' ? mapsRef.current.MapTypeId.HYBRID : mapsRef.current.MapTypeId.ROADMAP);
  }, [mapStatus, mapType]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        fullscreenCenterRef.current = mapRef.current?.getCenter()?.toJSON() || null;
        setIsFullscreen(false);
      }
    };
    const resizeMap = () => {
      if (!mapRef.current || !mapsRef.current) return;
      const center = mapRef.current.getCenter()?.toJSON();
      mapsRef.current.event.trigger(mapRef.current, 'resize');
      if (center) mapRef.current.setCenter(center);
    };
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', resizeMap);
    const resizeFrame = window.requestAnimationFrame(resizeMap);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', resizeMap);
      window.cancelAnimationFrame(resizeFrame);
    };
  }, [isFullscreen]);

  const ensureMarker = (position) => {
    if (!mapsRef.current || !mapRef.current) return;
    if (markerRef.current) {
      markerRef.current.position = position;
      return;
    }
    markerRef.current = new mapsRef.current.marker.AdvancedMarkerElement({
      map: mapRef.current,
      position,
      gmpDraggable: true,
      title: 'Flat location'
    });
    listenersRef.current.push(markerRef.current.addListener('dragend', (event) => {
      if (!event.latLng) return;
      const next = event.latLng.toJSON();
      setMapLocation(next.lat, next.lng);
      void reverseGeocode(next.lat, next.lng);
    }));
  };

  const setMapLocation = (latitude, longitude, address = '', components = []) => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    if (mapRef.current) {
      mapRef.current.panTo({ lat, lng });
      mapRef.current.setZoom(Math.max(mapRef.current.getZoom() || 12, 15));
    }
    ensureMarker({ lat, lng });
    onChangeRef.current?.({
      latitude: lat,
      longitude: lng,
      ...(address ? { address } : {}),
      ...componentsToLocation(components, valueRef.current || {})
    });
    setLocationError('');
  };

  const reverseGeocode = async (latitude, longitude) => {
    if (!mapsRef.current) return;
    const requestId = ++requestRef.current;
    try {
      const response = await new mapsRef.current.Geocoder().geocode({ location: { lat: latitude, lng: longitude } });
      if (requestId !== requestRef.current) return;
      const result = response.results?.[0];
      if (!result) return;
      onChangeRef.current?.({
        latitude,
        longitude,
        address: result.formatted_address || '',
        ...componentsToLocation(result.address_components, valueRef.current || {})
      });
    } catch {
      // Coordinates remain usable when reverse geocoding is unavailable.
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!googleMapsConfig.isConfigured) {
      setMapError(googleMapsMissingMessage);
      setMapStatus('error');
      return () => { cancelled = true; };
    }
    loadGoogleMaps().then((maps) => {
      if (cancelled || !mapContainerRef.current) return;
      mapsRef.current = maps;
      const position = Number.isFinite(Number(value?.latitude)) && Number.isFinite(Number(value?.longitude))
        ? { lat: Number(value.latitude), lng: Number(value.longitude) }
        : CHAKAN_MAP_POSITION;
      const map = new maps.Map(mapContainerRef.current, {
        center: position,
        zoom: value?.latitude ? 15 : 11,
        mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
        mapTypeId: maps.MapTypeId.HYBRID,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        gestureHandling: 'greedy',
        isFractionalZoomEnabled: true
      });
      mapRef.current = map;
      if (value?.latitude && value?.longitude) ensureMarker(position);
      listenersRef.current.push(map.addListener('click', (event) => {
        if (!event.latLng) return;
        const next = event.latLng.toJSON();
        setMapLocation(next.lat, next.lng);
        void reverseGeocode(next.lat, next.lng);
      }));
      setMapStatus('ready');
    }).catch((error) => {
      if (cancelled) return;
      setMapError(getGoogleMapsErrorMessage(error));
      setMapStatus('error');
    });
    return () => {
      cancelled = true;
      listenersRef.current.forEach((listener) => listener.remove());
      markerRef.current && (markerRef.current.map = null);
      mapRef.current = null;
      mapsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const input = searchText.trim();
    if (input.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const maps = await loadGoogleMaps();
        const { AutocompleteSessionToken, AutocompleteSuggestion } = await maps.importLibrary('places');
        if (!placeSessionRef.current) placeSessionRef.current = new AutocompleteSessionToken();
        const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          includedRegionCodes: ['in'],
          locationBias: { center: CHAKAN_MAP_POSITION, radius: 50000 },
          sessionToken: placeSessionRef.current
        });
        if (!cancelled) setSuggestions(response.suggestions.filter((item) => item.placePrediction).slice(0, 5));
      } catch {
        if (!cancelled) setLocationError('Location search is unavailable. You can enter the address and select a point on the map.');
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [searchText]);

  const chooseSuggestion = async (suggestion) => {
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['formattedAddress', 'location', 'viewport', 'addressComponents'] });
      if (!place.location) throw new Error('Location not found.');
      const { lat, lng } = place.location.toJSON();
      setMapLocation(lat, lng, place.formattedAddress || '', place.addressComponents || []);
      if (place.viewport && mapRef.current) mapRef.current.fitBounds(place.viewport);
      setSearchText(place.formattedAddress || '');
      setSuggestions([]);
      placeSessionRef.current = null;
    } catch {
      setLocationError('This place could not be selected. Try another result or click the map.');
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('This device cannot share its current location. Enter the address or click the map.');
      return;
    }
    setLocating(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition((position) => {
      setLocating(false);
      const { latitude, longitude } = position.coords;
      setMapLocation(latitude, longitude);
      void reverseGeocode(latitude, longitude);
    }, () => {
      setLocating(false);
      setLocationError('Current location is unavailable. Enter the address or choose a point on the map.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  };

  const toggleFullscreen = () => {
    fullscreenCenterRef.current = mapRef.current?.getCenter()?.toJSON() || null;
    setIsFullscreen((current) => !current);
  };

  return <section className="flat-location-picker" aria-label="Flat map location">
    <div className="flat-location-picker-toolbar">
      <div className="flat-location-search-wrap">
        <div className="flat-location-search">
          <Search size={17} aria-hidden="true" />
          <input
            value={searchText}
            onChange={(event) => { setSearchText(event.target.value); setLocationError(''); }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (suggestions[0]) void chooseSuggestion(suggestions[0]);
            }}
            placeholder="Search address, locality or landmark"
            aria-label="Search flat address"
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
          />
          {searching && <LoaderCircle className="flat-listing-spinner" size={16} aria-label="Searching locations" />}
        </div>
        {suggestions.length > 0 && <div className="flat-location-suggestions" role="listbox" aria-label="Location results">
          {suggestions.map((suggestion) => {
            const place = suggestion.placePrediction;
            return <button key={place.placeId} type="button" role="option" onClick={() => void chooseSuggestion(suggestion)}>
              <MapPin size={16} aria-hidden="true" />
              <span><strong>{place.mainText?.toString() || place.text.toString()}</strong><small>{place.secondaryText?.toString() || ''}</small></span>
            </button>;
          })}
        </div>}
      </div>
      <button type="button" className="flat-location-current" onClick={useCurrentLocation} disabled={locating}>
        {locating ? <LoaderCircle size={16} className="flat-listing-spinner" /> : <LocateFixed size={16} />}
        {locating ? 'Locating…' : 'Use my location'}
      </button>
    </div>
    {locationError && <p className="flat-form-inline-error" role="alert">{locationError}</p>}
    <div className={`flat-location-map-wrap${isFullscreen ? ' flat-location-map-wrap-fullscreen' : ''}`}>
      <div className="flat-location-map" ref={mapContainerRef} aria-label="Click or drag the map marker to set the flat location" />
      {mapStatus === 'ready' && <div className="flat-location-map-controls">
        <div className="flat-location-map-type" role="group" aria-label="Map display">
          <button type="button" className={mapType === 'roadmap' ? 'active' : ''} aria-pressed={mapType === 'roadmap'} onClick={() => setMapType('roadmap')}><MapIcon size={16} /><span>Map</span></button>
          <button type="button" className={mapType === 'satellite' ? 'active' : ''} aria-pressed={mapType === 'satellite'} onClick={() => setMapType('satellite')}><Satellite size={16} /><span>Satellite</span></button>
        </div>
        <button type="button" className="flat-location-fullscreen" onClick={toggleFullscreen} aria-pressed={isFullscreen} aria-label={isFullscreen ? 'Exit full screen map' : 'Open full screen map'}>
          {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          <span>{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>
      </div>}
      {mapStatus !== 'ready' && <div className="flat-location-map-state" role={mapStatus === 'loading' ? 'status' : 'alert'}>
        {mapStatus === 'loading' ? <><LoaderCircle size={19} className="flat-listing-spinner" /> Loading map…</> : mapError || googleMapsMissingMessage}
      </div>}
      {mapStatus === 'ready' && !value?.latitude && <span className="flat-location-map-hint">Click the map to place the flat location marker</span>}
    </div>
    {Number.isFinite(Number(value?.latitude)) && Number.isFinite(Number(value?.longitude)) && value?.latitude !== '' && (
      <p className="flat-location-coordinate">Pinned at {Number(value.latitude).toFixed(6)}, {Number(value.longitude).toFixed(6)}</p>
    )}
  </section>;
}
