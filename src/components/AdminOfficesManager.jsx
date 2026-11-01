import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, LoaderCircle, LocateFixed, MapPin, Pencil, Power, Search, Save, X } from 'lucide-react';
import { CHAKAN_MAP_POSITION } from '../utils/chakanLocation';
import { getGoogleMapsErrorMessage, googleMapsConfig, googleMapsMissingMessage } from '../maps/googleMapsConfig';
import { loadGoogleMaps } from '../maps/googleMaps';
import { createOfficeMarkerContent } from '../maps/officeMarker';
import '../maps/officeMarker.css';
import {
  createOfficeLocation,
  isOfficeActive,
  loadOfficeLocations,
  setOfficeLocationActive,
  syncPublicOfficeLocations,
  updateOfficeLocation
} from '../services/officeLocationService';
import './adminOfficesManager.css';

const validSavedLocation = (office) => (
  typeof office?.latitude === 'number'
  && Number.isFinite(office.latitude)
  && office.latitude >= -90
  && office.latitude <= 90
  && typeof office?.longitude === 'number'
  && Number.isFinite(office.longitude)
  && office.longitude >= -180
  && office.longitude <= 180
);

const geolocationMessage = (error) => {
  if (error?.code === 1) return 'Location permission was denied. You can still search or click the map.';
  if (error?.code === 2) return 'Your device could not determine its location. Try again or click the map.';
  if (error?.code === 3) return 'Location lookup timed out. Try again or click the map.';
  return 'Current location is unavailable. Search or click the map to choose a location.';
};

export default function AdminOfficesManager({ user, canManage = false }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const selectedMarkerRef = useRef(null);
  const savedMarkersRef = useRef(new Map());
  const mapListenersRef = useRef([]);
  const markerListenersRef = useRef([]);
  const selectLocationRef = useRef(null);
  const pendingMapCenterRef = useRef(null);
  const placeSessionRef = useRef(null);
  const skipAutocompleteTextRef = useRef('');
  const geocodeRequestRef = useRef(0);
  const [mapReady, setMapReady] = useState(false);
  const [mapType, setMapType] = useState('satellite');
  const [mapStatus, setMapStatus] = useState('loading');
  const [mapError, setMapError] = useState('');
  const [offices, setOffices] = useState([]);
  const [officeLoadStatus, setOfficeLoadStatus] = useState('loading');
  const [officeLoadError, setOfficeLoadError] = useState('');
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [editingOfficeId, setEditingOfficeId] = useState('');
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [officeActionId, setOfficeActionId] = useState('');
  const savingRef = useRef(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const selectLocation = useCallback(async ({ latitude, longitude, address = '', moveMap = false }) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return;

    const nextLocation = { latitude, longitude, address: String(address || '').slice(0, 500) };
    setSelectedLocation(nextLocation);
    setSaveMessage('');
    setSaveError('');
    setSearchError('');
    if (moveMap && mapRef.current) {
      mapRef.current.panTo({ lat: latitude, lng: longitude });
      mapRef.current.setZoom(Math.max(mapRef.current.getZoom() || 12, 15));
    } else if (moveMap) {
      pendingMapCenterRef.current = { lat: latitude, lng: longitude };
    }

    if (address || !mapsRef.current || !mapRef.current) return;
    const requestId = ++geocodeRequestRef.current;
    try {
      const response = await new mapsRef.current.Geocoder().geocode({ location: { lat: latitude, lng: longitude } });
      if (requestId !== geocodeRequestRef.current) return;
      const resolvedAddress = response.results?.[0]?.formatted_address || '';
      if (resolvedAddress) {
        setSelectedLocation((current) => (
          current?.latitude === latitude && current?.longitude === longitude
            ? { ...current, address: resolvedAddress.slice(0, 500) }
            : current
        ));
      }
    } catch {
      // Address is optional; the coordinates still identify the office location.
    }
  }, []);

  selectLocationRef.current = selectLocation;

  useEffect(() => {
    if (!canManage) return undefined;
    let cancelled = false;
    if (!googleMapsConfig.isConfigured) {
      setMapError(googleMapsMissingMessage);
      setMapStatus('error');
      return () => { cancelled = true; };
    }

    loadGoogleMaps().then((maps) => {
      if (cancelled || !mapContainerRef.current) return;
      mapsRef.current = maps;
      const map = new maps.Map(mapContainerRef.current, {
        center: CHAKAN_MAP_POSITION,
        zoom: 11,
        mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
        mapTypeId: maps.MapTypeId.SATELLITE,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        gestureHandling: 'greedy',
        isFractionalZoomEnabled: true
      });
      mapRef.current = map;
      if (pendingMapCenterRef.current) {
        map.setCenter(pendingMapCenterRef.current);
        map.setZoom(15);
        pendingMapCenterRef.current = null;
      }
      mapListenersRef.current = [map.addListener('click', (event) => {
        if (!event.latLng) return;
        selectLocationRef.current?.({
          latitude: event.latLng.lat(),
          longitude: event.latLng.lng()
        });
      })];
      setMapReady(true);
      setMapStatus('ready');
    }).catch((error) => {
      if (cancelled) return;
      setMapError(getGoogleMapsErrorMessage(error));
      setMapStatus('error');
    });

    return () => {
      cancelled = true;
      mapListenersRef.current.forEach((listener) => listener.remove());
      markerListenersRef.current.forEach((listener) => listener.remove());
      selectedMarkerRef.current && (selectedMarkerRef.current.map = null);
      savedMarkersRef.current.forEach((marker) => { marker.map = null; });
      selectedMarkerRef.current = null;
      savedMarkersRef.current.clear();
      mapRef.current = null;
      mapsRef.current = null;
    };
  }, [canManage]);

  useEffect(() => {
    if (!canManage || !user?.uid) {
      setOfficeLoadStatus('error');
      setOfficeLoadError('An admin account is required to view saved office locations.');
      return undefined;
    }
    let active = true;
    setOfficeLoadStatus('loading');
    loadOfficeLocations().then((locations) => {
      if (!active) return;
      const savedLocations = locations.filter(validSavedLocation);
      setOffices(savedLocations);
      setOfficeLoadStatus('loaded');
      setOfficeLoadError('');
      void syncPublicOfficeLocations(savedLocations).catch((error) => {
        console.error('[Zinoo Offices] Unable to publish office locations to the buyer map:', error?.code || error?.message);
        if (active) setOfficeLoadError('Saved offices loaded, but their buyer map markers could not be refreshed. Check your connection and reopen Offices to retry.');
      });
    }).catch((error) => {
      if (!active) return;
      console.error('[Zinoo Offices] Unable to load office locations:', error?.code || error?.message);
      setOfficeLoadStatus('error');
      setOfficeLoadError('Saved office locations could not be loaded. Check your connection and try again.');
    });
    return () => { active = false; };
  }, [canManage, user?.uid]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !mapsRef.current) return;
    const liveIds = new Set();
    offices.filter((office) => isOfficeActive(office) && validSavedLocation(office)).forEach((office) => {
      liveIds.add(office.id);
      let marker = savedMarkersRef.current.get(office.id);
      if (!marker) {
        const position = { lat: office.latitude, lng: office.longitude };
        marker = new mapsRef.current.marker.AdvancedMarkerElement({
          map: mapRef.current,
          position,
          title: office.address || 'Saved office location',
          content: createOfficeMarkerContent(),
          anchorLeft: '-50%',
          anchorTop: '-100%',
          zIndex: 1000,
          collisionBehavior: mapsRef.current.CollisionBehavior?.REQUIRED
        });
        savedMarkersRef.current.set(office.id, marker);
      }
      marker.position = { lat: office.latitude, lng: office.longitude };
      marker.title = office.address || 'Saved office location';
    });
    savedMarkersRef.current.forEach((marker, id) => {
      if (liveIds.has(id)) return;
      marker.map = null;
      savedMarkersRef.current.delete(id);
    });
  }, [offices, mapReady]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !mapsRef.current) return;
    if (!selectedLocation) {
      selectedMarkerRef.current && (selectedMarkerRef.current.map = null);
      selectedMarkerRef.current = null;
      return;
    }

    if (!selectedMarkerRef.current) {
      selectedMarkerRef.current = new mapsRef.current.marker.AdvancedMarkerElement({
        map: mapRef.current,
        position: { lat: selectedLocation.latitude, lng: selectedLocation.longitude },
        gmpDraggable: true,
        zIndex: 1001,
        title: 'Selected office location',
        content: new mapsRef.current.marker.PinElement({
          background: '#2563eb',
          borderColor: '#ffffff',
          glyphColor: '#ffffff',
          glyphText: '+',
          scale: 1.45
        }),
        anchorLeft: '-50%',
        anchorTop: '-100%',
        collisionBehavior: mapsRef.current.CollisionBehavior?.REQUIRED
      });
      markerListenersRef.current.push(selectedMarkerRef.current.addListener('dragend', (event) => {
        if (!event.latLng) return;
        selectLocationRef.current?.({ latitude: event.latLng.lat(), longitude: event.latLng.lng() });
      }));
    }
    selectedMarkerRef.current.map = mapRef.current;
    selectedMarkerRef.current.position = { lat: selectedLocation.latitude, lng: selectedLocation.longitude };
  }, [mapReady, selectedLocation]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !mapsRef.current || selectedLocation) return;
    const locations = offices.filter((office) => isOfficeActive(office) && validSavedLocation(office));
    if (!locations.length) return;
    if (locations.length === 1) {
      mapRef.current.setCenter({ lat: locations[0].latitude, lng: locations[0].longitude });
      mapRef.current.setZoom(15);
      return;
    }
    const bounds = new mapsRef.current.LatLngBounds();
    locations.forEach((office) => bounds.extend({ lat: office.latitude, lng: office.longitude }));
    mapRef.current.fitBounds(bounds, 56);
  }, [offices, mapReady, selectedLocation]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !mapsRef.current) return;
    mapRef.current.setMapTypeId(mapType === 'satellite' ? mapsRef.current.MapTypeId.SATELLITE : mapsRef.current.MapTypeId.ROADMAP);
  }, [mapReady, mapType]);

  useEffect(() => {
    const input = searchText.trim();
    if (input && input === skipAutocompleteTextRef.current) {
      skipAutocompleteTextRef.current = '';
      setSuggestions([]);
      setSearchError('');
      setSuggestionsLoading(false);
      return undefined;
    }
    skipAutocompleteTextRef.current = '';
    if (input.length < 2) {
      setSuggestions([]);
      setSearchError('');
      setSuggestionsLoading(false);
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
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
        if (cancelled) return;
        setSuggestions(response.suggestions.filter((suggestion) => suggestion.placePrediction).slice(0, 5));
        setSearchError('');
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setSearchError('Location suggestions are unavailable. You can still choose a point on the map.');
        }
      } finally {
        if (!cancelled) setSuggestionsLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText]);

  const selectPlaceSuggestion = async (suggestion) => {
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'viewport'] });
      if (!place.location) throw new Error('No location returned.');
      const { lat, lng } = place.location.toJSON();
      const address = place.formattedAddress || place.displayName || '';
      skipAutocompleteTextRef.current = address.trim();
      setSearchText(address);
      setSuggestions([]);
      setSearchError('');
      placeSessionRef.current = null;
      await selectLocation({ latitude: lat, longitude: lng, address, moveMap: true });
      if (place.viewport && mapRef.current) mapRef.current.fitBounds(place.viewport);
    } catch {
      setSearchError('That place could not be selected. Try another result or click the map.');
    }
  };

  const searchAddress = async () => {
    const address = searchText.trim();
    if (!address) return;
    if (suggestions[0]) {
      await selectPlaceSuggestion(suggestions[0]);
      return;
    }
    setSuggestionsLoading(true);
    setSearchError('');
    try {
      const maps = await loadGoogleMaps();
      const response = await new maps.Geocoder().geocode({ address, region: 'IN' });
      const result = response.results?.[0];
      if (!result?.geometry?.location) throw new Error('No matching place.');
      const { lat, lng } = result.geometry.location.toJSON();
      const resolvedAddress = result.formatted_address || address;
      skipAutocompleteTextRef.current = resolvedAddress.trim();
      setSearchText(resolvedAddress);
      setSuggestions([]);
      placeSessionRef.current = null;
      await selectLocation({ latitude: lat, longitude: lng, address: resolvedAddress, moveMap: true });
      if (result.geometry.viewport && mapRef.current) mapRef.current.fitBounds(result.geometry.viewport);
    } catch {
      setSearchError('No matching location found. Try a different search or click the map.');
    } finally {
      setSuggestionsLoading(false);
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setSearchError('This device does not support location access. Search or click the map instead.');
      return;
    }
    setLocating(true);
    setSearchError('');
    navigator.geolocation.getCurrentPosition((position) => {
      setLocating(false);
      setSearchText('');
      setSuggestions([]);
      selectLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        moveMap: true
      });
    }, (error) => {
      setLocating(false);
      setSearchError(geolocationMessage(error));
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  };

  const saveOffice = async () => {
    if (!canManage || !selectedLocation || savingRef.current || officeLoadStatus === 'loading') return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setSaveMessage('');
    try {
      const editingOffice = offices.find((office) => office.id === editingOfficeId);
      const saved = editingOffice
        ? await updateOfficeLocation(editingOffice, selectedLocation, user?.uid)
        : await createOfficeLocation(selectedLocation, user?.uid);
      setOffices((current) => editingOffice
        ? current.map((office) => office.id === editingOffice.id ? saved : office)
        : [...current, saved]);
      setSelectedLocation(null);
      setEditingOfficeId('');
      setSearchText('');
      setSuggestions([]);
      setSaveMessage(editingOffice ? 'Office location updated.' : 'Office location saved.');
    } catch (error) {
      console.error('[Zinoo Offices] Unable to save office location:', error?.code || error?.message);
      const code = String(error?.code || '').replace(/^firestore\//, '');
      const message = error?.message === 'Choose a valid map location before saving.'
        || error?.message === 'Your admin session has expired. Sign in again to save this location.'
        || error?.message === 'Your admin session has expired. Sign in again to edit this location.'
        ? error.message
        : code === 'permission-denied'
          ? 'You do not have permission to change office locations.'
          : ['unavailable', 'deadline-exceeded', 'network-request-failed'].includes(code)
            ? 'Connection problem. Check your internet access and try saving again.'
            : 'Unable to save this office location. Please try again.';
      setSaveError(message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const startEditingOffice = (office) => {
    setEditingOfficeId(office.id);
    setSelectedLocation({ latitude: office.latitude, longitude: office.longitude, address: office.address || '' });
    setSearchText(office.address || '');
    setSuggestions([]);
    setSaveMessage('');
    setSaveError('');
    setSearchError('');
    if (mapRef.current) {
      mapRef.current.panTo({ lat: office.latitude, lng: office.longitude });
      mapRef.current.setZoom(Math.max(mapRef.current.getZoom() || 12, 15));
    }
  };

  const cancelOfficeEdit = () => {
    setEditingOfficeId('');
    setSelectedLocation(null);
    setSearchText('');
    setSuggestions([]);
    setSaveError('');
    setSaveMessage('');
  };

  const changeOfficeStatus = async (office) => {
    if (officeActionId || savingRef.current) return;
    const nextIsActive = !isOfficeActive(office);
    setOfficeActionId(office.id);
    setSaveError('');
    setSaveMessage('');
    try {
      const updated = await setOfficeLocationActive(office, nextIsActive, user?.uid);
      setOffices((current) => current.map((item) => item.id === office.id ? updated : item));
      if (editingOfficeId === office.id) cancelOfficeEdit();
      setSaveMessage(nextIsActive ? 'Office location activated.' : 'Office location deactivated and removed from the buyer map.');
    } catch (error) {
      console.error('[Zinoo Offices] Unable to change office status:', error?.code || error?.message);
      const code = String(error?.code || '').replace(/^firestore\//, '');
      setSaveError(code === 'permission-denied'
        ? 'You do not have permission to change this office.'
        : 'Unable to change this office right now. Please try again.');
    } finally {
      setOfficeActionId('');
    }
  };

  if (!canManage) {
    return <section className="admin-offices-access-state" role="alert">Only administrators can manage office locations.</section>;
  }

  return (
    <section className="admin-offices-workspace" aria-label="Office locations">
      <div className="admin-offices-toolbar">
        <div className="admin-offices-search-wrap">
          <form className="admin-offices-search" onSubmit={(event) => { event.preventDefault(); void searchAddress(); }}>
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              value={searchText}
              onChange={(event) => { setSearchText(event.target.value); setSearchError(''); }}
              onKeyDown={(event) => { if (event.key === 'Escape') setSuggestions([]); }}
              placeholder="Search for an office address or place"
              aria-label="Search address or place"
              aria-autocomplete="list"
              aria-expanded={suggestions.length > 0}
              aria-controls="admin-offices-place-suggestions"
            />
            {suggestionsLoading && <LoaderCircle size={17} className="admin-offices-spinner" aria-label="Searching locations" />}
          </form>
          {suggestions.length > 0 && <div id="admin-offices-place-suggestions" className="admin-offices-suggestions" role="listbox" aria-label="Location search results">
            {suggestions.map((suggestion) => {
              const prediction = suggestion.placePrediction;
              return <button key={prediction.placeId} type="button" role="option" onClick={() => void selectPlaceSuggestion(suggestion)}>
                <MapPin size={17} aria-hidden="true" />
                <span><strong>{prediction.mainText?.toString() || prediction.text.toString()}</strong><small>{prediction.secondaryText?.toString() || 'Location'}</small></span>
              </button>;
            })}
          </div>}
        </div>
        <button type="button" className="admin-offices-location-button" onClick={useCurrentLocation} disabled={locating}>
          {locating ? <LoaderCircle size={17} className="admin-offices-spinner" /> : <LocateFixed size={17} />}
          <span>{locating ? 'Finding location…' : 'Use my location'}</span>
        </button>
      </div>

      {(searchError || officeLoadError) && <p className="admin-offices-inline-error" role="alert">{searchError || officeLoadError}</p>}
      {officeLoadStatus === 'loading' && <p className="admin-offices-inline-status" role="status">Loading saved office locations…</p>}
      <div className="admin-offices-map-frame">
        <div ref={mapContainerRef} className="admin-offices-map" aria-label="Map for office locations" />
        <div className="admin-offices-map-type" role="group" aria-label="Map display">
          <button type="button" className={mapType === 'roadmap' ? 'active' : ''} aria-pressed={mapType === 'roadmap'} onClick={() => setMapType('roadmap')}>Map</button>
          <button type="button" className={mapType === 'satellite' ? 'active' : ''} aria-pressed={mapType === 'satellite'} onClick={() => setMapType('satellite')}>Satellite</button>
        </div>
        {mapStatus !== 'ready' && <div className="admin-offices-map-state" role={mapStatus === 'loading' ? 'status' : 'alert'}>
          {mapStatus === 'loading' ? <><LoaderCircle size={20} className="admin-offices-spinner" /> Loading map…</> : <>{mapError || googleMapsMissingMessage}</>}
        </div>}
        {mapStatus === 'ready' && officeLoadStatus === 'loaded' && !offices.some(isOfficeActive) && !selectedLocation && <div className="admin-offices-empty-map" role="status">
          <span><Building2 size={20} /></span><strong>{offices.length ? 'No active office locations' : 'No offices saved yet'}</strong><small>Search for an address or click the map to choose a location.</small>
        </div>}
      </div>

      <footer className="admin-offices-save-row">
        <div className="admin-offices-selection" aria-live="polite">
          {selectedLocation ? <>
            <strong>{editingOfficeId ? 'Editing office location' : 'Selected location'}</strong>
            <span>{selectedLocation.address || `${selectedLocation.latitude.toFixed(6)}, ${selectedLocation.longitude.toFixed(6)}`}</span>
            <small>{selectedLocation.latitude.toFixed(6)}, {selectedLocation.longitude.toFixed(6)}</small>
          </> : <>
            <strong>{offices.length ? `${offices.filter(isOfficeActive).length} active · ${offices.length} total offices` : 'Choose an office location'}</strong>
            <span>{offices.length ? 'Select another point on the map to add a location.' : 'Search, use your device location, or click the map.'}</span>
          </>}
        </div>
        <button type="button" className="admin-offices-save-button" onClick={() => void saveOffice()} disabled={!selectedLocation || saving || mapStatus !== 'ready' || officeLoadStatus === 'loading'}>
          {saving ? <LoaderCircle size={17} className="admin-offices-spinner" /> : <Save size={17} />}
          <span>{saving ? 'Saving…' : editingOfficeId ? 'Update Office Location' : 'Save Office Location'}</span>
        </button>
        {editingOfficeId && <button type="button" className="admin-offices-cancel-edit" onClick={cancelOfficeEdit} disabled={saving}><X size={16} /> Cancel edit</button>}
      </footer>
      {(saveMessage || saveError) && <p className={saveError ? 'admin-offices-save-feedback error' : 'admin-offices-save-feedback'} role={saveError ? 'alert' : 'status'}>{saveMessage || saveError}</p>}

      <section className="admin-offices-list" aria-label="Saved office locations">
        <header><div><h2>Saved offices</h2><p>Edit an address or control whether it appears on the buyer map.</p></div><span>{offices.length}</span></header>
        {officeLoadStatus === 'loaded' && offices.length === 0 ? <p className="admin-offices-list-empty">Your saved office locations will appear here.</p> : <ul>
          {offices.map((office) => {
            const active = isOfficeActive(office);
            const busy = officeActionId === office.id;
            return <li key={office.id} className={!active ? 'inactive' : ''}>
              <div className="admin-offices-list-marker"><MapPin size={18} /></div>
              <div className="admin-offices-list-copy">
                <strong>{office.address || 'Office location'}</strong>
                <small>{office.latitude.toFixed(5)}, {office.longitude.toFixed(5)}</small>
              </div>
              <span className={`admin-offices-status ${active ? 'active' : 'inactive'}`}>{active ? 'Active' : 'Inactive'}</span>
              <div className="admin-offices-row-actions">
                <button type="button" onClick={() => startEditingOffice(office)} disabled={saving || Boolean(officeActionId)} aria-label={`Edit ${office.address || 'office location'}`}>
                  <Pencil size={15} /> <span>Edit</span>
                </button>
                <button type="button" className={active ? 'deactivate' : 'activate'} onClick={() => void changeOfficeStatus(office)} disabled={saving || Boolean(officeActionId)} aria-label={`${active ? 'Deactivate' : 'Activate'} ${office.address || 'office location'}`}>
                  {busy ? <LoaderCircle size={15} className="admin-offices-spinner" /> : <Power size={15} />}
                  <span>{busy ? 'Updating…' : active ? 'Deactivate' : 'Activate'}</span>
                </button>
              </div>
            </li>;
          })}
        </ul>}
      </section>
    </section>
  );
}
