import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2, Redo2, Check, X, ShieldAlert,
  MapPin, Eye, Share2, Trash2, Download,
  Building2, BadgeIndianRupee, KeyRound,
  Search, ChevronDown
} from 'lucide-react';
import { loadGeometryLibrary, loadGoogleMaps } from './googleMaps';
import { getGoogleMapsErrorMessage, googleMapsConfig, googleMapsMissingMessage } from './googleMapsConfig';
import { getProjectCoordinates, isProjectPublishable } from '../utils/projectVisibility';
import { matchesProjectFilters } from '../utils/projectLand';
import {
  createProjectLayout,
  saveProjectLayout,
  updateProjectBoundary,
  loadProjectsInBounds
} from './projectMapService';
import { buildProjectGeometry, normalizeProjectPolygon } from '../utils/projectGeometry';
import { CHAKAN_MAP_POSITION } from '../utils/chakanLocation';
import { getProjectMarkerState } from './mapZoom';
import { createProjectPopupElement } from './projectPopupOverlay';
import ZoomBadge from '../components/ZoomBadge';
import './mapScreen.css';
import { StickyLayouts } from './stickyLayouts';
import { stableProjectKey } from './markerCollision';
import { reconcileMarkers } from './persistentMarkers';
import { downloadProjectsKml } from './kmlExport';
import { createOfficeMarkerContent } from './officeMarker';
import './officeMarker.css';

const DEFAULT_CENTER = CHAKAN_MAP_POSITION;
const DEFAULT_ZOOM = 12;
const MAX_ZOOM = 22;
const PROJECT_FOCUS_DURATION = 600;
const DEFAULT_FILTERS = Object.freeze({ budgetMax: 5000000, naPlot: false, bankLoan: false, minScore: 0, transactionType: 'buy' });
const pointFor = (project) => getProjectCoordinates(project);
const officePointFor = (office) => {
  const lat = Number(office?.latitude);
  const lng = Number(office?.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) return null;
  return { lat, lng };
};

const priceLabel = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return 'Price on request';
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(1).replace('.0', '')}Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1).replace('.0', '')}L`;
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount)}`;
};

function markerContent(project, state) {
  const marker = document.createElement('div');
  const markerKinds = [
    project.verified !== false && 'zinoo-project-marker-verified',
    Number(project.cashbackAmount || project.cashbackPerGuntha) > 0 && 'zinoo-project-marker-cashback',
    project.premium === true && 'zinoo-project-marker-premium'
  ].filter(Boolean).join(' ');
  marker.className = `zinoo-project-marker zinoo-project-marker-${state.mode}${state.selectedStyle ? ' zinoo-project-marker-selected' : ''} ${markerKinds}`;
  if (state.mode === 'full-label') {
    const price = document.createElement('strong');
    price.className = 'zinoo-project-marker-price';
    price.textContent = priceLabel(project.startingPrice ?? project.priceFrom).replace(/^₹\s*/, '');
    marker.append(price);
  } else if (state.mode === 'price-only') {
    marker.classList.add('zinoo-project-marker-price-only');
    marker.textContent = priceLabel(project.startingPrice ?? project.priceFrom).replace(/^₹\s*/, '');
  } else {
    marker.classList.add('zinoo-project-marker-pin');
    marker.innerHTML = `
      <svg class="zinoo-location-pin-icon" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
        <circle cx="9" cy="9" r="7.75" />
      </svg>`;
  }
  marker.setAttribute('role', 'button');
  marker.setAttribute('tabindex', '0');
  marker.setAttribute('aria-label', `${project.name || 'Project'}, starting at ${priceLabel(project.startingPrice ?? project.priceFrom)}`);
  const anchor = document.createElement('div');
  anchor.className = 'zinoo-project-marker-anchor';
  anchor.appendChild(marker);
  if (state.mode !== 'pin') {
    const tail = document.createElement('i');
    tail.className = 'zinoo-project-marker-tail';
    tail.setAttribute('aria-hidden', 'true');
    anchor.appendChild(tail);
  }
  return anchor;
}

const toBoundaryPoint = (point, geoJsonOrder = false) => {
  if (Array.isArray(point) && point.length >= 2) {
    const first = Number(point[0]);
    const second = Number(point[1]);
    return geoJsonOrder ? { lat: second, lng: first } : { lat: first, lng: second };
  }
  const lat = Number(point?.lat ?? point?.latitude);
  const lng = Number(point?.lng ?? point?.longitude);
  return { lat, lng };
};

const normalizeBoundaryPath = (value) => {
  const geoJsonCoordinates = value?.type === 'Polygon' ? value.coordinates?.[0] : null;
  const source = geoJsonCoordinates || value;
  if (!Array.isArray(source)) return [];
  return source
    .map((point) => toBoundaryPoint(point, Boolean(geoJsonCoordinates)))
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
};

export default function MapScreen({
  projects = [],
  offices = [],
  selectedProject = null,
  onSelectProject = null,
  onViewProjectDetails = null,
  showProjectPopup = true,
  activeLayout = null,
  onActiveLayoutChange = null,
  onVisibleProjectsChange = null,
  externalOverlayOpen = false,
  onMapReady = null,
  loadVisibleProjects = true,
  filters = DEFAULT_FILTERS,
  propertyType = 'plots',
  flatListingsLoading = false,
  flatListingsError = '',
  onOpenFilters = null,
  onSelectBudgetMax = null,
  onSelectTransactionType = null,
  onToggleTransactionType = null,
  landZoneOptions = [],
  onLandZoneToggle = null,
  showFilterCapsules = true,
  isAdmin = false
}) {
  const mapElement = useRef(null);
  const filterControlRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const markerRecordsRef = useRef(new Map());
  const officeMarkersRef = useRef(new Map());
  const selectedMarkerRef = useRef(null);
  const projectPopupRef = useRef(null);
  const polygonRef = useRef(null);
  const nearbyPolygonRefs = useRef([]);
  const stickyLayoutsRef = useRef(null);
  const handleBoundsIdleRef = useRef(null);
  const onMapReadyRef = useRef(onMapReady);
  const projectCountRef = useRef(projects.length);
  const lastVisibleBoundsKeyRef = useRef('');
  const visibleBoundsRequestRef = useRef(0);
  const focusAnimationFrameRef = useRef(null);
  const zoomAnimationFrameRef = useRef(null);
  const popupRevealTimerRef = useRef(null);
  const pendingPopupProjectIdRef = useRef(null);

  const cancelZoomAnimation = useCallback(() => {
    if (zoomAnimationFrameRef.current !== null) {
      window.cancelAnimationFrame(zoomAnimationFrameRef.current);
      zoomAnimationFrameRef.current = null;
    }
  }, []);

  const animateZoomTo = useCallback((targetZoom) => {
    const map = mapRef.current;
    if (!map) return;
    cancelZoomAnimation();

    const startZoom = map.getZoom() ?? DEFAULT_ZOOM;
    const boundedTarget = Math.min(MAX_ZOOM, Math.max(11, targetZoom));
    const duration = 240;
    const startedAt = performance.now();
    const animate = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const easedProgress = progress < 0.5
        ? 4 * progress ** 3
        : 1 - ((-2 * progress + 2) ** 3) / 2;
      const nextZoom = startZoom + (boundedTarget - startZoom) * easedProgress;
      map.moveCamera({ zoom: progress === 1 ? boundedTarget : nextZoom });

      if (progress < 1) {
        zoomAnimationFrameRef.current = window.requestAnimationFrame(animate);
      } else {
        zoomAnimationFrameRef.current = null;
      }
    };

    zoomAnimationFrameRef.current = window.requestAnimationFrame(animate);
  }, [cancelZoomAnimation]);

  // Drawing overlays
  const draftLineRef = useRef(null);

  // States
  const [mapError, setMapError] = useState('');
  const [showAdminRadius, setShowAdminRadius] = useState(false);
  const [mapStatus, setMapStatus] = useState(googleMapsConfig.isConfigured ? 'loading' : 'configuration-missing');
  // Track the actual instance so overlays reattach when Fast Refresh recreates
  // the map. A boolean stays true and cannot signal that replacement.
  const [mapReady, setMapReady] = useState(null);
  const [mapType, setMapType] = useState('satellite');
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_ZOOM);
  const [popupProjectId, setPopupProjectId] = useState(null);
  const autoSearchTimerRef = useRef(null);
  const lastSearchCenterRef = useRef(null);
  const propertyTypeRef = useRef(propertyType);
  const [purposeDropdownOpen, setPurposeDropdownOpen] = useState(false);
  const [purposeMenuPosition, setPurposeMenuPosition] = useState({ top: 0, left: 0 });
  const [budgetDropdownOpen, setBudgetDropdownOpen] = useState(false);
  const [budgetMenuPosition, setBudgetMenuPosition] = useState({ top: 0, left: 0 });
  const [zoneDropdownOpen, setZoneDropdownOpen] = useState(false);
  const [zoneMenuPosition, setZoneMenuPosition] = useState({ top: 0, left: 0 });
  const purposeButtonRef = useRef(null);
  const budgetButtonRef = useRef(null);
  const zoneButtonRef = useRef(null);

  const togglePurposeMenu = useCallback((e) => {
    e.stopPropagation();
    setZoneDropdownOpen(false);
    setBudgetDropdownOpen(false);
    if (purposeDropdownOpen) {
      setPurposeDropdownOpen(false);
      return;
    }
    const button = purposeButtonRef.current;
    if (button) {
      const rect = button.getBoundingClientRect();
      setPurposeMenuPosition({
        top: Math.round(rect.bottom + 6),
        left: Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - 180)))
      });
    }
    setPurposeDropdownOpen(true);
  }, [purposeDropdownOpen]);

  const toggleBudgetMenu = useCallback((e) => {
    e.stopPropagation();
    setPurposeDropdownOpen(false);
    setZoneDropdownOpen(false);
    if (budgetDropdownOpen) {
      setBudgetDropdownOpen(false);
      return;
    }
    const button = budgetButtonRef.current;
    if (button) {
      const rect = button.getBoundingClientRect();
      setBudgetMenuPosition({
        top: Math.round(rect.bottom + 6),
        left: Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - 272)))
      });
    }
    setBudgetDropdownOpen(true);
  }, [budgetDropdownOpen]);

  const toggleZoneMenu = useCallback((e) => {
    e.stopPropagation();
    setPurposeDropdownOpen(false);
    setBudgetDropdownOpen(false);
    if (zoneDropdownOpen) {
      setZoneDropdownOpen(false);
      return;
    }
    const button = zoneButtonRef.current;
    if (button) {
      const rect = button.getBoundingClientRect();
      setZoneMenuPosition({
        top: Math.round(rect.bottom + 6),
        left: Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - 248)))
      });
    }
    setZoneDropdownOpen(true);
  }, [zoneDropdownOpen]);

  useEffect(() => {
    if (!budgetDropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (!e.target.closest('.map-mobile-budget-dropdown-portal') && !e.target.closest('.map-mobile-budget-trigger')) {
        setBudgetDropdownOpen(false);
      }
    };
    const handleScroll = () => setBudgetDropdownOpen(false);
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [budgetDropdownOpen]);

  useEffect(() => {
    if (!purposeDropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (!e.target.closest('.map-mobile-purpose-dropdown-portal') && !e.target.closest('.map-mobile-purpose-trigger')) {
        setPurposeDropdownOpen(false);
      }
    };
    const handleScroll = () => setPurposeDropdownOpen(false);
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [purposeDropdownOpen]);

  useEffect(() => {
    if (!zoneDropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (!e.target.closest('.map-mobile-zone-dropdown-portal') && !e.target.closest('.map-mobile-zone-trigger')) {
        setZoneDropdownOpen(false);
      }
    };
    const handleScroll = () => setZoneDropdownOpen(false);
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [zoneDropdownOpen]);
  useLayoutEffect(() => {
    if (!showFilterCapsules || !filterControlRef.current) return undefined;
    const filterRow = filterControlRef.current;
    filterRow.scrollLeft = 0;
    const frame = window.requestAnimationFrame(() => {
      if (filterControlRef.current === filterRow) filterRow.scrollLeft = 0;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showFilterCapsules, propertyType]);

  useEffect(() => {
    propertyTypeRef.current = propertyType;
  }, [propertyType]);

  // Layer toggles
  const [layerVisibility, setLayerVisibility] = useState({
    markers: true,
    layouts: true,
    roads: true,
    villageBoundaries: false
  });
  useEffect(() => {
    if (propertyType !== 'plots') setLayerVisibility((current) => ({ ...current, markers: true }));
  }, [propertyType]);

  const selectProjectFromMarker = useCallback((project) => {
    if (popupRevealTimerRef.current) clearTimeout(popupRevealTimerRef.current);
    pendingPopupProjectIdRef.current = project.id;
    setPopupProjectId(null);
    onSelectProject?.(project);
    popupRevealTimerRef.current = window.setTimeout(() => {
      setPopupProjectId(project.id);
      pendingPopupProjectIdRef.current = null;
      popupRevealTimerRef.current = null;
    }, PROJECT_FOCUS_DURATION);
  }, [onSelectProject]);

  useEffect(() => () => {
    if (popupRevealTimerRef.current) clearTimeout(popupRevealTimerRef.current);
  }, []);

  const villageBoundaryRefs = useRef([]);
  const villageBoundaries = useMemo(() => projects.map((project) => {
    const boundarySource = project.villageBoundary
      || project.villageBoundaryCoordinates
      || project.boundaryCoordinates
      || project.location?.boundary;
    return {
      id: project.id,
      label: project.village || project.name || 'Village boundary',
      path: normalizeBoundaryPath(boundarySource)
    };
  }).filter((boundary) => boundary.path.length >= 3), [projects]);

  // Drawing state
  const [drawing, setDrawing] = useState(false);
  const [drawingFinished, setDrawingFinished] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [draftPoints, setDraftPoints] = useState([]);
  const [saving, setSaving] = useState(false);
  const [draftLayoutName, setDraftLayoutName] = useState('');

  // Undo/Redo stack for polygon edits
  const pathHistoryRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const isUndoingRedoingRef = useRef(false);

  // Fetch only visible projects on idle bounds
  const handleBoundsIdle = useCallback(async () => {
    if (!loadVisibleProjects) return;
    const map = mapRef.current;
    if (!map) return;
    const bounds = map.getBounds();
    if (!bounds) return;
    const sw = bounds.getSouthWest().toJSON();
    const ne = bounds.getNorthEast().toJSON();
    const boundsKey = [sw.lat, sw.lng, ne.lat, ne.lng].map((value) => Number(value).toFixed(5)).join(':');
    if (boundsKey === lastVisibleBoundsKeyRef.current) return;
    lastVisibleBoundsKeyRef.current = boundsKey;
    const requestId = ++visibleBoundsRequestRef.current;

    try {
      const visible = await loadProjectsInBounds(sw, ne);
      if (requestId !== visibleBoundsRequestRef.current) return;

      // Apply Home-panel filters to visible projects.
      const finalVisible = visible.filter(p => {
        if (!isProjectPublishable(p)) return false;

        return matchesProjectFilters(p, filters);
      });

      if (onVisibleProjectsChange) {
        onVisibleProjectsChange(finalVisible);
      }
    } catch (err) {
      console.error('[Zinoo] Visible bounds load error:', err);
    }
  }, [filters, loadVisibleProjects, onVisibleProjectsChange]);
  handleBoundsIdleRef.current = handleBoundsIdle;
  onMapReadyRef.current = onMapReady;
  projectCountRef.current = projects.length;

  const markerStates = useMemo(() => {
    const states = new Map();
    const zoom = Number(zoomLevel) || 0;
    projects
      .filter((project) => isProjectPublishable(project) && pointFor(project))
      .forEach((project) => states.set(project.id, getProjectMarkerState({
        zoom,
        project,
        selectedProjectId: selectedProject?.id
      })));
    return states;
  }, [projects, selectedProject?.id, zoomLevel]);

  // Keep one Zinoo basemap and expose only useful discovery overlays.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Set Roads visibility only when mapId is not configured (cloud console controls styles with mapId)
    if (!googleMapsConfig.mapId) {
      const hideRoadsStyle = [
        { featureType: "road", elementType: "geometry", stylers: [{ visibility: "off" }] },
        { featureType: "road", elementType: "labels", stylers: [{ visibility: "off" }] }
      ];
      map.setOptions({ styles: layerVisibility.roads ? [] : hideRoadsStyle });
    }
  }, [layerVisibility.roads]);

  // Render only verified boundary coordinates stored with project data.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    villageBoundaryRefs.current.forEach((polygon) => polygon.setMap(null));
    villageBoundaryRefs.current = [];
    if (!layerVisibility.villageBoundaries) return;

    villageBoundaryRefs.current = villageBoundaries.map((boundary) => {
      const polygon = new window.google.maps.Polygon({
        paths: boundary.path,
        map,
        strokeColor: '#059669',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: '#10b981',
        fillOpacity: 0.1,
        clickable: true,
        zIndex: 1
      });
      polygon.addListener('mouseover', () => polygon.setOptions({ fillOpacity: 0.2 }));
      polygon.addListener('mouseout', () => polygon.setOptions({ fillOpacity: 0.1 }));
      return polygon;
    });

    return () => {
      villageBoundaryRefs.current.forEach((polygon) => polygon.setMap(null));
      villageBoundaryRefs.current = [];
    };
  }, [layerVisibility.villageBoundaries, villageBoundaries]);

  // Clear polygon on layout change
  const clearPolygon = useCallback(() => {
    polygonRef.current?.setMap(null);
    polygonRef.current = null;
  }, []);

  useEffect(() => {
    const focusLocation = (event) => {
      const { location, viewport, zoom = 15, useDefaultZoom = false } = event.detail || {};
      const map = mapRef.current;
      if (!map || !location) return;
      if (viewport) map.fitBounds(viewport, 48);
      else {
        map.panTo(location);
        map.setZoom(useDefaultZoom ? DEFAULT_ZOOM : zoom);
      }
    };
    window.addEventListener('flinok-focus-location', focusLocation);
    return () => window.removeEventListener('flinok-focus-location', focusLocation);
  }, []);

  // History stack triggers
  const pushHistory = useCallback(() => {
    if (!polygonRef.current || isUndoingRedoingRef.current) return;
    const coords = polygonRef.current.getPath().getArray().map(pt => pt.toJSON());

    // Compare with current history index to avoid double saves
    const currentIndex = historyIndexRef.current;
    if (currentIndex >= 0) {
      const prev = pathHistoryRef.current[currentIndex];
      if (JSON.stringify(prev) === JSON.stringify(coords)) return;
    }

    const truncated = pathHistoryRef.current.slice(0, currentIndex + 1);
    pathHistoryRef.current = [...truncated, coords];
    historyIndexRef.current = pathHistoryRef.current.length - 1;
  }, []);

  const handleUndo = useCallback(() => {
    if (!polygonRef.current || historyIndexRef.current <= 0) return;
    historyIndexRef.current--;
    const coords = pathHistoryRef.current[historyIndexRef.current];
    isUndoingRedoingRef.current = true;

    const path = polygonRef.current.getPath();
    path.clear();
    coords.forEach(pt => path.push(new window.google.maps.LatLng(pt)));
    isUndoingRedoingRef.current = false;
  }, []);

  const handleRedo = useCallback(() => {
    if (!polygonRef.current || historyIndexRef.current >= pathHistoryRef.current.length - 1) return;
    historyIndexRef.current++;
    const coords = pathHistoryRef.current[historyIndexRef.current];
    isUndoingRedoingRef.current = true;

    const path = polygonRef.current.getPath();
    path.clear();
    coords.forEach(pt => path.push(new window.google.maps.LatLng(pt)));
    isUndoingRedoingRef.current = false;
  }, []);

  // Draw polygon layout
  const drawPolygon = useCallback((coordinates, editable = false, color = '#2563eb') => {
    const map = mapRef.current;
    if (!map || coordinates.length < 3 || !layerVisibility.layouts) return;
    clearPolygon();

    polygonRef.current = new window.google.maps.Polygon({
      paths: coordinates,
      map,
      strokeColor: color,
      strokeOpacity: 0,
      strokeWeight: 2,
      fillColor: color,
      fillOpacity: 0,
      editable,
      draggable: editable,
      zIndex: 4
    });

    const startedAt = performance.now();
    const fadePolygon = (now) => {
      if (!polygonRef.current) return;
      const progress = Math.min(1, (now - startedAt) / 200);
      polygonRef.current.setOptions({
        strokeOpacity: progress,
        fillOpacity: 0.18 * progress
      });
      if (progress < 1) requestAnimationFrame(fadePolygon);
    };
    requestAnimationFrame(fadePolygon);

    if (editable) {
      // Attach history listeners
      const path = polygonRef.current.getPath();
      path.addListener('insert_at', () => pushHistory());
      path.addListener('remove_at', () => pushHistory());
      path.addListener('set_at', () => pushHistory());

      // Save initial path to history
      pathHistoryRef.current = [coordinates];
      historyIndexRef.current = 0;

      // Right-click vertex deletion
      polygonRef.current.addListener('rightclick', (event) => {
        if (typeof event.vertex === 'number') {
          polygonRef.current.getPath().removeAt(event.vertex);
        }
      });
    }
  }, [clearPolygon, layerVisibility.layouts, pushHistory]);

  // Load layout from prop activeLayout
  useEffect(() => {
    const matchingLayout = !activeLayout?.projectId || activeLayout.projectId === selectedProject?.id;
    const activePath = normalizeBoundaryPath(matchingLayout ? activeLayout?.polygonCoordinates : null);
    const projectPath = normalizeProjectPolygon(selectedProject?.layoutPolygon);
    const path = activePath.length >= 3 ? activePath : projectPath;
    if (mapReady && window.google?.maps?.Polygon) {
      stickyLayoutsRef.current ||= new StickyLayouts((options) => new window.google.maps.Polygon(options));
      if (!editingLayout) stickyLayoutsRef.current.remember(selectedProject?.id, path);
      stickyLayoutsRef.current.show(mapRef.current, propertyTypeRef.current === 'plots' && layerVisibility.layouts, selectedProject?.id);
    }
    if (path.length >= 3) {
      drawPolygon(path, editingLayout, editingLayout ? activeLayout?.color : '#2563eb');
    } else {
      clearPolygon();
    }
  // The map instance is created asynchronously. Re-run once it is ready so a
  // layout already selected on first render is not skipped.
  }, [activeLayout, editingLayout, drawPolygon, clearPolygon, selectedProject, mapReady, layerVisibility.layouts]);

  // Google Maps can detach overlays while it recomputes a camera transition.
  // Keep the selected layout attached across every zoom/idle cycle.
  useEffect(() => {
    const map = mapRef.current;
    if (propertyType !== 'plots' || !map || !layerVisibility.layouts || !polygonRef.current) return undefined;
    const keepSelectedLayoutVisible = () => polygonRef.current?.setMap(map);
    keepSelectedLayoutVisible();
    const idleListener = map.addListener('idle', keepSelectedLayoutVisible);
    return () => idleListener.remove();
  }, [layerVisibility.layouts, mapReady, propertyType, selectedProject?.id]);

  // Keep published project layouts visible as persistent map context. The
  // selected layout is rendered separately above this secondary layer.
  useEffect(() => {
    const map = mapRef.current;
    nearbyPolygonRefs.current.forEach((polygon) => polygon.setMap(null));
    nearbyPolygonRefs.current = [];
    if (!map || !mapReady) return;
    if (propertyType !== 'plots' || !layerVisibility.layouts) {
      stickyLayoutsRef.current?.show(map, false, selectedProject?.id);
      return;
    }
    // Individual markers never determine whether a project's saved layout is
    // attached to the map.
    stickyLayoutsRef.current?.show(map, true, selectedProject?.id);
    nearbyPolygonRefs.current = projects
      .filter((project) => project.id !== selectedProject?.id && !stickyLayoutsRef.current?.has(project.id) && isProjectPublishable(project))
      .map((project) => {
        const path = normalizeProjectPolygon(project.layoutPolygon);
        if (path.length < 3) return null;
        return new window.google.maps.Polygon({
          paths: path,
          map,
          strokeColor: '#2563eb',
          strokeOpacity: 1,
          strokeWeight: 2,
          fillColor: '#2563eb',
          fillOpacity: 0.18,
          clickable: true,
          zIndex: 2
        });
      })
      .filter(Boolean);
    return () => {
      nearbyPolygonRefs.current.forEach((polygon) => polygon.setMap(null));
      nearbyPolygonRefs.current = [];
    };
  }, [layerVisibility.layouts, mapReady, projects, propertyType, selectedProject]);

  // Listen to the custom sidebar layout-adding event
  useEffect(() => {
    const handleStartAddLayout = (event) => {
      const { layoutName } = event.detail;
      clearPolygon();
      setDraftLayoutName(layoutName);
      setDraftPoints([]);
      setDrawingFinished(false);
      setEditingLayout(false);
      setDrawing(true);
    };

    const handleEditLayout = () => {
      if (!activeLayout?.polygonCoordinates) return;
      setDraftPoints([]);
      setDrawing(false);
      setDrawingFinished(false);
      setEditingLayout(true);
    };

    window.addEventListener('flinok-start-add-layout', handleStartAddLayout);
    window.addEventListener('flinok-edit-layout', handleEditLayout);
    return () => {
      window.removeEventListener('flinok-start-add-layout', handleStartAddLayout);
      window.removeEventListener('flinok-edit-layout', handleEditLayout);
    };
  }, [activeLayout, clearPolygon]);

  // Map initialization
  useEffect(() => {
    let disposed = false;
    let resizeObserver;
    let tilesLoadedListener;
    let idleListener;
    let dragListener;
    let boundsChangedListener;
    let captureAuthCamera;
    let zoomInteractionCleanup;

    if (!googleMapsConfig.isConfigured) {
      setMapStatus('configuration-missing');
      setMapError(googleMapsMissingMessage);
      return () => { disposed = true; };
    }

    setMapStatus('loading');
    loadGoogleMaps().then(() => {
      if (disposed) return;
      const container = mapElement.current;
      if (!container) return;

      try {
        let preservedCamera = null;
        try {
          preservedCamera = JSON.parse(window.sessionStorage.getItem('zinooMapAuthContext') || 'null');
          window.sessionStorage.removeItem('zinooMapAuthContext');
        } catch {
          window.sessionStorage.removeItem('zinooMapAuthContext');
        }
        const center = Number.isFinite(preservedCamera?.lat) && Number.isFinite(preservedCamera?.lng)
          ? { lat: preservedCamera.lat, lng: preservedCamera.lng }
          : { lat: Number(DEFAULT_CENTER.lat), lng: Number(DEFAULT_CENTER.lng) };
        const map = new window.google.maps.Map(container, {
          center,
          zoom: Number.isFinite(preservedCamera?.zoom) ? preservedCamera.zoom : DEFAULT_ZOOM,
          minZoom: 11,
          maxZoom: MAX_ZOOM,
          mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
          renderingType: window.google.maps.RenderingType.VECTOR,
          mapTypeId: window.google.maps.MapTypeId.HYBRID,
          disableDefaultUI: true,
          mapTypeControl: false,
          scaleControl: true,
          streetViewControl: false,
          fullscreenControl: false,
          rotateControl: false,
          zoomControl: false,
          gestureHandling: 'greedy',
          isFractionalZoomEnabled: true
        });

        mapRef.current = map;
        container.addEventListener('wheel', cancelZoomAnimation, { passive: true });
        container.addEventListener('touchstart', cancelZoomAnimation, { passive: true });
        container.addEventListener('pointerdown', cancelZoomAnimation);
        zoomInteractionCleanup = () => {
          container.removeEventListener('wheel', cancelZoomAnimation);
          container.removeEventListener('touchstart', cancelZoomAnimation);
          container.removeEventListener('pointerdown', cancelZoomAnimation);
        };
        map.setMapTypeId(window.google.maps.MapTypeId.HYBRID);
        const settleZoomState = () => {
          const rawZoom = map.getZoom();
          setZoomLevel(Number.isFinite(rawZoom) ? rawZoom : DEFAULT_ZOOM);
        };
        settleZoomState();

        captureAuthCamera = () => {
          const currentCenter = map.getCenter();
          if (!currentCenter) return;
          window.sessionStorage.setItem('zinooMapAuthContext', JSON.stringify({
            lat: currentCenter.lat(),
            lng: currentCenter.lng(),
            zoom: map.getZoom() ?? DEFAULT_ZOOM
          }));
        };
        const triggerAutoSearch = () => {
          if (autoSearchTimerRef.current) {
            clearTimeout(autoSearchTimerRef.current);
          }
          autoSearchTimerRef.current = window.setTimeout(() => {
            if (disposed) return;
            const currentCenter = map.getCenter();
            if (currentCenter) {
              lastSearchCenterRef.current = { lat: currentCenter.lat(), lng: currentCenter.lng() };
            }
            handleBoundsIdleRef.current?.();
            autoSearchTimerRef.current = null;
          }, 500);
        };

        boundsChangedListener = map.addListener('bounds_changed', () => {
          if (zoomAnimationFrameRef.current !== null) return;
          triggerAutoSearch();
        });

        dragListener = map.addListener('dragend', () => {
          triggerAutoSearch();
        });

        idleListener = map.addListener('idle', () => {
          if (zoomAnimationFrameRef.current !== null) return;
          settleZoomState();
          const center = map.getCenter();
          if (center && !lastSearchCenterRef.current) {
            lastSearchCenterRef.current = { lat: center.lat(), lng: center.lng() };
            handleBoundsIdleRef.current?.();
            return;
          }
          triggerAutoSearch();
        });

        const resizeMap = () => {
          window.google.maps.event.trigger(map, 'resize');
        };

        resizeObserver = new ResizeObserver(resizeMap);
        resizeObserver.observe(container);

        setMapReady(map);
        setMapStatus('ready');

        // Await tilesloaded to eliminate grey tile flash before signalling interactive readiness
        tilesLoadedListener = window.google.maps.event.addListenerOnce(map, 'tilesloaded', () => {
          onMapReadyRef.current?.();
        });
        window.setTimeout(() => {
          onMapReadyRef.current?.();
        }, 1200);
      } catch (error) {
        console.error('[Zinoo Maps] Buyer map initialization failed', {
          code: error?.code,
          message: error?.message,
          projectCount: projectCountRef.current
        });
        setMapStatus('load-error');
        setMapError(getGoogleMapsErrorMessage(error));
      }
    }).catch((loadError) => {
      if (disposed) return;
      console.error('[Zinoo Maps] Buyer map loader failed', {
        code: loadError?.code,
        message: loadError?.message,
        projectCount: projectCountRef.current
      });
      setMapStatus('load-error');
      setMapError(getGoogleMapsErrorMessage(loadError));
    });

    return () => {
      disposed = true;
      cancelZoomAnimation();
      zoomInteractionCleanup?.();
      resizeObserver?.disconnect();
      tilesLoadedListener?.remove();
      idleListener?.remove();
      dragListener?.remove();
      boundsChangedListener?.remove();
      if (autoSearchTimerRef.current) {
        clearTimeout(autoSearchTimerRef.current);
        autoSearchTimerRef.current = null;
      }
      if (captureAuthCamera) window.removeEventListener('zinoo:capture-map-auth-context', captureAuthCamera);
      // Detach project markers before cleaning up the map instance.
      markersRef.current.forEach((marker) => { marker.map = null; });
      markersRef.current = [];
      markerRecordsRef.current.clear();
      officeMarkersRef.current.forEach((marker) => { marker.map = null; });
      officeMarkersRef.current.clear();
      selectedMarkerRef.current && (selectedMarkerRef.current.map = null);
      projectPopupRef.current?.setMap(null);
      polygonRef.current?.setMap(null);
      stickyLayoutsRef.current?.clear();
      nearbyPolygonRefs.current.forEach((polygon) => polygon.setMap(null));
      nearbyPolygonRefs.current = [];
      villageBoundaryRefs.current.forEach((polygon) => polygon.setMap(null));
    };
  }, [cancelZoomAnimation]);

  useEffect(() => {
    if (!mapReady || !window.google?.maps?.Circle) return undefined;
    const circle = new window.google.maps.Circle({
      map: showAdminRadius ? mapReady : null,
      center: DEFAULT_CENTER,
      radius: 10000,
      strokeColor: '#2563eb',
      strokeOpacity: 0.85,
      strokeWeight: 2,
      fillColor: '#3b82f6',
      fillOpacity: 0.08,
      clickable: false,
      zIndex: 1
    });
    return () => circle.setMap(null);
  }, [mapReady, showAdminRadius]);

  useEffect(() => {
    const focusProject = (event) => {
      const { project, layout, animated = false, requestId = '' } = event.detail || {};
      if (!project) return;
      const position = pointFor(project);
      const map = mapRef.current;
      if (!position || !map || !window.google?.maps) return;
      const layoutPath = normalizeBoundaryPath(layout?.polygonCoordinates);
      const projectPath = normalizeProjectPolygon(project.layoutPolygon);
      const path = layoutPath.length >= 3 ? layoutPath : projectPath;
      // Render the boundary immediately as well as through React state. This
      // covers a project-focus event that arrives while its layout is loading.
      if (path.length >= 3 && !editingLayout && layerVisibility.layouts) {
        drawPolygon(path, false, layout?.color || '#2563eb');
      }
      const bounds = new window.google.maps.LatLngBounds();
      if (path.length >= 3) path.forEach((point) => bounds.extend(point));
      else {
        const neighborhoodRadius = 0.0022;
        bounds.extend({ lat: position.lat - neighborhoodRadius, lng: position.lng - neighborhoodRadius });
        bounds.extend({ lat: position.lat + neighborhoodRadius, lng: position.lng + neighborhoodRadius });
      }
      const padding = {
        top: 48,
        right: 32,
        bottom: 48,
        left: 32
      };
      let settled = false;
      let cameraStage = 'fit';
      let idleListener;
      const finish = () => {
        if (settled) return;
        settled = true;
        idleListener?.remove?.();
        window.setTimeout(() => window.dispatchEvent(new CustomEvent('flinok-project-focus-complete', { detail: { requestId, projectId: project.id } })), 120);
      };
      const advanceCamera = () => {
        if (cameraStage === 'fit') {
          cameraStage = 'offset';
          const zoom = map.getZoom() || 16;
          if (zoom < 15) map.setZoom(15);
          else if (zoom > 17) map.setZoom(17);
          finish();
          return;
        }
        finish();
      };
      window.setTimeout(() => {
        idleListener = map.addListener('idle', advanceCamera);
        map.fitBounds(bounds, padding);
      }, animated ? 60 : 0);
      window.setTimeout(finish, 1800);
    };
    window.addEventListener('flinok-focus-project', focusProject);
    return () => window.removeEventListener('flinok-focus-project', focusProject);
  }, [drawPolygon, editingLayout, layerVisibility.layouts]);

  useEffect(() => {
    const viewLayout = (event) => {
      if (event.detail?.projectId && event.detail.projectId !== selectedProject?.id) return;
      const layoutPath = normalizeBoundaryPath(activeLayout?.polygonCoordinates);
      const projectPath = normalizeProjectPolygon(selectedProject?.layoutPolygon);
      const path = layoutPath.length >= 3 ? layoutPath : projectPath;
      if (path.length < 3 || !mapRef.current) return;
      const bounds = new window.google.maps.LatLngBounds();
      path.forEach((point) => bounds.extend(point));
      mapRef.current.fitBounds(bounds, 64);
      if (event.detail?.preserveMap) return;
      const container = mapElement.current?.parentElement;
      if (container && !document.fullscreenElement) container.requestFullscreen?.();
    };
    window.addEventListener('flinok-view-project-layout', viewLayout);
    return () => window.removeEventListener('flinok-view-project-layout', viewLayout);
  }, [activeLayout, selectedProject]);

  const [cameraRevision, setCameraRevision] = useState(0);
  useEffect(() => {
    if (!mapReady) return;
    const listener = mapReady.addListener('idle', () => {
      if (zoomAnimationFrameRef.current !== null) return;
      setCameraRevision((value) => value + 1);
    });
    return () => listener.remove();
  }, [mapReady]);
  const projectMarkers = useMemo(() => (
    projects
      .filter((project) => isProjectPublishable(project) && pointFor(project))
      .map((project) => ({ project, position: pointFor(project) }))
  ), [projects]);
  const renderedMarkers = useMemo(() => {
    const bounds = mapReady?.getBounds();
    if (!bounds) return projectMarkers;
    const ne = bounds.getNorthEast(), sw = bounds.getSouthWest();
    const latPad = (ne.lat() - sw.lat()) * 0.2, lngPad = (ne.lng() - sw.lng()) * 0.2;
    return projectMarkers.filter(({ position }) => position.lat >= sw.lat() - latPad && position.lat <= ne.lat() + latPad
      && position.lng >= sw.lng() - lngPad && position.lng <= ne.lng() + lngPad);
  }, [projectMarkers, mapReady, cameraRevision]);

  useEffect(() => {
    if (propertyType === 'plots' || !mapReady || !projects.length) return;
    const positions = projects.map(pointFor).filter(Boolean);
    if (!positions.length) return;
    if (positions.length === 1) {
      mapReady.setCenter(positions[0]);
      mapReady.setZoom(Math.max(mapReady.getZoom() || DEFAULT_ZOOM, 14));
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    positions.forEach((position) => bounds.extend(position));
    mapReady.fitBounds(bounds, 64);
  }, [propertyType, projects, mapReady]);

  // Render every property independently, including properties at the same location.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps || !mapReady) return;

    const collisionBehavior = window.google.maps.CollisionBehavior?.REQUIRED;
    const descriptors = (layerVisibility.markers ? renderedMarkers : []).flatMap(({ project, position }) => {
        if (project.id === selectedProject?.id) return [];
        const state = markerStates.get(project.id) || getProjectMarkerState({ zoom: zoomLevel, project, selectedProjectId: selectedProject?.id });
        const contentKey = `${project.id}:${state.mode}:${state.selectedStyle ? 1 : 0}:${state.zIndex}:${project.startingPrice ?? project.priceFrom}`;
        const options = {
          position,
          title: project.name,
          content: markerContent(project, state),
          anchorLeft: '-50%',
          anchorTop: '-100%',
          gmpClickable: true,
          gmpDraggable: false,
          zIndex: state.zIndex,
          ...(collisionBehavior ? { collisionBehavior } : {})
        };
        return [{
          key: `project:${stableProjectKey(project)}`,
          contentKey,
          options,
          onClick: () => selectProjectFromMarker(project)
        }];
    });
    markerRecordsRef.current = reconcileMarkers(markerRecordsRef.current, descriptors, map,
      (options) => new window.google.maps.marker.AdvancedMarkerElement(options));
    markersRef.current = [...markerRecordsRef.current.values()].map(({ marker }) => marker);
  }, [renderedMarkers, mapReady, selectProjectFromMarker, layerVisibility.markers, zoomLevel, markerStates, selectedProject?.id]);

  useEffect(() => {
    const map = mapRef.current;
    const AdvancedMarkerElement = window.google?.maps?.marker?.AdvancedMarkerElement;
    if (!map || !mapReady || !AdvancedMarkerElement) return;

    const liveOfficeIds = new Set();
    offices.forEach((office, index) => {
      const position = officePointFor(office);
      if (!position) return;
      const officeId = String(office.id || `${position.lat}:${position.lng}:${index}`);
      const title = office.address ? `Office location: ${office.address}` : 'Office location';
      liveOfficeIds.add(officeId);

      let marker = officeMarkersRef.current.get(officeId);
      if (!marker) {
        const collisionBehavior = window.google.maps.CollisionBehavior?.REQUIRED;
        marker = new AdvancedMarkerElement({
          map,
          position,
          title,
          content: createOfficeMarkerContent(),
          anchorLeft: '-50%',
          anchorTop: '-100%',
          gmpClickable: false,
          zIndex: 1001,
          ...(collisionBehavior ? { collisionBehavior } : {})
        });
        officeMarkersRef.current.set(officeId, marker);
      } else {
        marker.map = map;
        marker.position = position;
        marker.title = title;
      }
    });

    officeMarkersRef.current.forEach((marker, officeId) => {
      if (liveOfficeIds.has(officeId)) return;
      marker.map = null;
      officeMarkersRef.current.delete(officeId);
    });
  }, [offices, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    selectedMarkerRef.current && (selectedMarkerRef.current.map = null);
    projectPopupRef.current?.setMap(null);
    selectedMarkerRef.current = null;
    projectPopupRef.current = null;
    if (!selectedProject || !map || !window.google?.maps?.marker?.AdvancedMarkerElement) return undefined;
    const position = pointFor(selectedProject);
    if (!position) return undefined;

    const selectedState = getProjectMarkerState({ zoom: map.getZoom() ?? DEFAULT_ZOOM, project: selectedProject, selectedProjectId: selectedProject.id });
    const content = markerContent(selectedProject, selectedState);
    const marker = new window.google.maps.marker.AdvancedMarkerElement({
      map,
      position,
      title: selectedProject.name,
      content,
      anchorLeft: '-50%',
      anchorTop: '-100%',
      gmpClickable: true,
      zIndex: 9999
    });
    selectedMarkerRef.current = marker;
    const popupIsPending = pendingPopupProjectIdRef.current === selectedProject.id;
    if (!showProjectPopup || (popupIsPending && popupProjectId !== selectedProject.id)) return () => { marker.map = null; };

    class ProjectPopupOverlay extends window.google.maps.OverlayView {
      constructor() {
        super();
        this.focusReturnTarget = document.activeElement;
        this.shouldRestoreFocus = false;
        this.requestClose = () => {
          this.shouldRestoreFocus = true;
          onSelectProject?.(null);
        };
        this.element = createProjectPopupElement(selectedProject, {
          onViewDetails: onViewProjectDetails,
          onClose: this.requestClose
        });
      }
      onAdd() {
        this.getPanes().floatPane.appendChild(this.element);
        if (window.ResizeObserver) {
          this.resizeObserver = new window.ResizeObserver(() => this.draw());
          this.resizeObserver.observe(this.element);
        }
        requestAnimationFrame(() => {
          this.draw();
          this.element.focusPrimaryAction?.();
        });
      }
      draw() {
        const point = this.getProjection().fromLatLngToDivPixel(new window.google.maps.LatLng(position));
        if (!point) return;
        const mapSize = map.getDiv();
        const popupWidth = this.element.offsetWidth || this.element.getBoundingClientRect().width;
        const popupHeight = this.element.offsetHeight || this.element.getBoundingClientRect().height;
        if (!popupWidth || !popupHeight) return;
        const edge = 12;
        const markerGap = 18;
        const flipLeft = point.x + markerGap + popupWidth > mapSize.clientWidth - edge;
        const placeBelow = point.y - popupHeight < edge;
        const preferredX = flipLeft ? point.x - popupWidth - markerGap : point.x + markerGap;
        const preferredY = placeBelow ? point.y + markerGap : point.y - popupHeight;
        const maxX = Math.max(edge, mapSize.clientWidth - popupWidth - edge);
        const maxY = Math.max(edge, mapSize.clientHeight - popupHeight - edge);
        const x = Math.min(Math.max(preferredX, edge), maxX);
        const y = Math.min(Math.max(preferredY, edge), maxY);
        this.element.classList.toggle('flip-left', flipLeft);
        this.element.classList.toggle('flip-below', placeBelow);
        this.element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      onRemove() {
        this.resizeObserver?.disconnect();
        this.element.remove();
        if (this.shouldRestoreFocus && this.focusReturnTarget?.isConnected) {
          requestAnimationFrame(() => this.focusReturnTarget.focus?.({ preventScroll: true }));
        }
      }
    }
    const popup = new ProjectPopupOverlay();
    popup.setMap(map);
    projectPopupRef.current = popup;

    return () => { marker.map = null; popup.setMap(null); };
  }, [selectedProject, mapReady, onViewProjectDetails, onSelectProject, showProjectPopup, popupProjectId]);

  // Keep the selected marker and popup attached while the camera changes.
  useEffect(() => {
    const marker = selectedMarkerRef.current;
    if (!marker || !selectedProject) return;
    const state = getProjectMarkerState({ zoom: zoomLevel, project: selectedProject, selectedProjectId: selectedProject.id });
    const content = markerContent(selectedProject, state);
    if (marker.content?.outerHTML !== content.outerHTML) marker.content = content;
  }, [zoomLevel, selectedProject, mapReady]);

  // Click listeners for placing projects or drawing polygons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;

    const clickListener = map.addListener('click', (event) => {
      const point = event.latLng.toJSON();
      if (drawing && !drawingFinished) {
        setDraftPoints((points) => [...points, point]);
      } else if (onSelectProject) {
        onSelectProject(null);
      }
    });

    return () => clickListener.remove();
  }, [drawing, drawingFinished, onSelectProject]);

  useEffect(() => {
    if (!selectedProject) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        if (projectPopupRef.current?.requestClose) projectPopupRef.current.requestClose();
        else onSelectProject?.(null);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedProject, onSelectProject]);

  // Live preview polyline/polygon drawing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    draftLineRef.current?.setMap(null);

    if (draftPoints.length >= 3) {
      draftLineRef.current = new window.google.maps.Polygon({
        map,
        paths: draftPoints,
        strokeColor: '#facc15',
        strokeOpacity: 1,
        strokeWeight: 2,
        fillColor: '#facc15',
        fillOpacity: 0.22,
        clickable: false,
        zIndex: 4
      });
    } else if (draftPoints.length) {
      draftLineRef.current = new window.google.maps.Polyline({
        map,
        path: draftPoints,
        strokeColor: '#facc15',
        strokeOpacity: 1,
        strokeWeight: 2
      });
    }
  }, [draftPoints]);

  // Admin button actions
  const beginLayoutDrawing = () => {
    if (!selectedProject) return alert('Select a project from explore or map first.');
    setDraftPoints([]);
    setDrawingFinished(false);
    setDrawing(true);
  };

  const handleFinishDrawing = () => {
    if (draftPoints.length < 3) return alert('Click at least three points on the map.');
    setDrawing(false);
    setDrawingFinished(true);
    // Draw draft points as editable polygon
    drawPolygon(draftPoints, true, '#facc15');
    setEditingLayout(true);
  };

  const handleSavePolygon = async () => {
    if (!polygonRef.current) return;
    const coordinates = polygonRef.current.getPath().getArray().map(pt => pt.toJSON());
    setSaving(true);

    try {
      const maps = await loadGeometryLibrary();
      const geometry = buildProjectGeometry(coordinates, maps);
      await updateProjectBoundary(selectedProject.id, geometry);
      if (activeLayout) {
        // Edit existing layout
        await saveProjectLayout(activeLayout.id, coordinates);
        if (onActiveLayoutChange) onActiveLayoutChange({ ...activeLayout, polygonCoordinates: coordinates });
        alert('Layout polygon updated.');
        window.dispatchEvent(new CustomEvent('flinok-layout-saved', {
          detail: { projectId: selectedProject?.id, layoutId: activeLayout.id, mode: 'update' }
        }));
      } else {
        // Create new layout layer
        const layoutId = await createProjectLayout(selectedProject.id, {
          name: draftLayoutName || 'New Phase Layout',
          polygonCoordinates: coordinates,
          color: '#22c55e'
        });
        alert(`Layout '${draftLayoutName || 'Phase Layout'}' saved.`);
        window.dispatchEvent(new CustomEvent('flinok-layout-saved', {
          detail: { projectId: selectedProject?.id, layoutId, mode: 'create' }
        }));
      }
      setEditingLayout(false);
      setDrawingFinished(false);
      setDraftLayoutName('');
      clearPolygon();
    } catch (err) {
      alert('Failed to save layout: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelDrawing = () => {
    setDrawing(false);
    setDrawingFinished(false);
    setEditingLayout(false);
    setDraftPoints([]);
    clearPolygon();
  };

  const changeMapType = (nextMapType) => {
    const map = mapRef.current;
    if (!map || nextMapType === mapType) return;
    map.setMapTypeId(nextMapType === 'satellite'
      ? window.google.maps.MapTypeId.HYBRID
      : window.google.maps.MapTypeId.ROADMAP);
    setMapType(nextMapType);
  };

  return (
    <div className="zinoo-map-screen-wrapper">

      {/* MAP CANVAS */}
      <div ref={mapElement} className="zinoo-google-map" />
      <ZoomBadge zoom={zoomLevel} />
      {mapStatus !== 'ready' && mapStatus !== 'loading' && (
        <div className="map-availability-state" role="alert">
          <MapPin size={24} />
          <span>{mapError}</span>
        </div>
      )}

      {/* FLOATING GLASSMORPHISM CONTROLS */}
      <div className="map-floating-overlay-container">
        {showFilterCapsules && <div ref={filterControlRef} className="map-mobile-filter-control">
          <button
            type="button"
            className={`map-mobile-filter-capsule map-mobile-filter-property-type ${propertyType !== 'plots' ? 'active' : ''}`}
            onClick={onOpenFilters}
            aria-haspopup="dialog"
            aria-label={`Property type: ${propertyType === 'flats' ? 'Flats' : propertyType === 'all' ? 'Show all' : 'Plots'}`}
          >
            <Building2 size={16} />
            <span>{propertyType === 'flats' ? 'Flats' : propertyType === 'all' ? 'Show all' : 'Plots'}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          <button
            ref={budgetButtonRef}
            type="button"
            className={`map-mobile-filter-capsule map-mobile-budget-trigger ${(budgetDropdownOpen || filters.budgetMax !== DEFAULT_FILTERS.budgetMax) ? 'active' : ''}`}
            onClick={toggleBudgetMenu}
            aria-expanded={budgetDropdownOpen}
            aria-label="Filter by budget"
          >
            <BadgeIndianRupee size={16} />
            <span>Budget</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          <button
            ref={zoneButtonRef}
            type="button"
            className={`map-mobile-filter-capsule map-mobile-zone-trigger ${(zoneDropdownOpen || filters.landZones?.length || filters.zones?.length) ? 'active' : ''}`}
            onClick={toggleZoneMenu}
            aria-haspopup="listbox"
            aria-expanded={zoneDropdownOpen}
            aria-label="Filter by zone"
          >
            <MapPin size={16} />
            <span>Zone</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          <button
            ref={purposeButtonRef}
            type="button"
            className={`map-mobile-filter-capsule map-mobile-purpose-trigger ${(purposeDropdownOpen || (filters.transactionType && filters.transactionType !== 'buy')) ? 'active' : ''}`}
            onClick={togglePurposeMenu}
            aria-haspopup="listbox"
            aria-expanded={purposeDropdownOpen}
            aria-label={`Filter by purpose: ${filters.transactionType === 'rent' ? 'Rent' : filters.transactionType === 'all' ? 'All' : 'Buy'}`}
          >
            <KeyRound size={16} />
            <span>{filters.transactionType === 'rent' ? 'Rent' : filters.transactionType === 'all' ? 'All' : 'Buy'}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>}

        {zoneDropdownOpen && (
          <div
            className="map-mobile-zone-dropdown-portal"
            role="listbox"
            aria-multiselectable="true"
            aria-label="Filter by land zone"
            style={{
              position: 'fixed',
              top: `${zoneMenuPosition.top}px`,
              left: `${zoneMenuPosition.left}px`,
              zIndex: 9999
            }}
          >
            <div className="map-mobile-zone-dropdown-title" aria-hidden="true">Land zone</div>
            {landZoneOptions.map((option) => {
              const selected = (filters.landZones || []).includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={selected ? 'active' : ''}
                  onClick={() => onLandZoneToggle?.(option.value)}
                >
                  <span className="map-mobile-zone-checkbox" aria-hidden="true">{selected && <Check size={13} />}</span>
                  {option.label}
                </button>
              );
            })}
          </div>
        )}

        {budgetDropdownOpen && (
          <div
            className="map-mobile-budget-dropdown-portal"
            role="group"
            aria-label="Maximum budget"
            style={{
              position: 'fixed',
              top: `${budgetMenuPosition.top}px`,
              left: `${budgetMenuPosition.left}px`,
              zIndex: 9999
            }}
          >
            <div className="map-mobile-budget-dropdown-title">Maximum budget</div>
            <button
              type="button"
              className={filters.budgetMax <= 2000000 ? 'active' : ''}
              aria-pressed={filters.budgetMax <= 2000000}
              onClick={() => {
                onSelectBudgetMax?.(2000000);
                setBudgetDropdownOpen(false);
              }}
            >Under ₹20L</button>
            <button
              type="button"
              className={filters.budgetMax === 5000000 ? 'active' : ''}
              aria-pressed={filters.budgetMax === 5000000}
              onClick={() => {
                onSelectBudgetMax?.(5000000);
                setBudgetDropdownOpen(false);
              }}
            >Under ₹50L</button>
            <label className="map-mobile-budget-slider">
              <span><span>Custom</span><strong>₹{Math.round((filters.budgetMax || 5000000) / 100000)}L</strong></span>
              <input
                type="range"
                min="800000"
                max="5000000"
                step="100000"
                value={filters.budgetMax || 5000000}
                aria-label="Custom maximum budget"
                onChange={(event) => onSelectBudgetMax?.(Number(event.target.value))}
              />
            </label>
          </div>
        )}

        {purposeDropdownOpen && (
          <div
            className="map-mobile-purpose-dropdown-portal"
            role="listbox"
            aria-label="Filter by purpose"
            style={{
              position: 'fixed',
              top: `${purposeMenuPosition.top}px`,
              left: `${purposeMenuPosition.left}px`,
              zIndex: 9999
            }}
          >
            <button
              type="button"
              role="option"
              aria-selected={!filters.transactionType || filters.transactionType === 'buy'}
              className={(!filters.transactionType || filters.transactionType === 'buy') ? 'active' : ''}
              onClick={() => {
                onSelectTransactionType ? onSelectTransactionType('buy') : onToggleTransactionType?.();
                setPurposeDropdownOpen(false);
              }}
            >
              <span className="buyer-property-type-radio" aria-hidden="true"><i /></span>
              Buy
            </button>
            <button
              type="button"
              role="option"
              aria-selected={filters.transactionType === 'rent'}
              className={filters.transactionType === 'rent' ? 'active' : ''}
              onClick={() => {
                onSelectTransactionType ? onSelectTransactionType('rent') : onToggleTransactionType?.();
                setPurposeDropdownOpen(false);
              }}
            >
              <span className="buyer-property-type-radio" aria-hidden="true"><i /></span>
              Rent
            </button>
            <button
              type="button"
              role="option"
              aria-selected={filters.transactionType === 'all'}
              className={filters.transactionType === 'all' ? 'active' : ''}
              onClick={() => {
                onSelectTransactionType ? onSelectTransactionType('all') : onToggleTransactionType?.();
                setPurposeDropdownOpen(false);
              }}
            >
              <span className="buyer-property-type-radio" aria-hidden="true"><i /></span>
              All (Buy & Rent)
            </button>
          </div>
        )}

        {propertyType !== 'plots' && (flatListingsLoading || flatListingsError || projects.length === 0) && <div className="map-flat-listing-status" role={flatListingsError ? 'alert' : 'status'}>
          {flatListingsLoading ? 'Loading flats on the map…' : flatListingsError || 'No flat listings with map locations are available yet.'}
        </div>}

        {!externalOverlayOpen && <div className={`map-top-right-controls ${isAdmin ? 'has-admin-map-actions' : ''}`}>
          {isAdmin && <>
            <button
              type="button"
              className="map-kml-export-button"
              onClick={() => downloadProjectsKml(projects)}
              disabled={!projects.some((project) => normalizeProjectPolygon(project?.layoutPolygon).length >= 3)}
              title="Export all available project layouts"
            ><Download size={16} /> Export layouts</button>
            <button
              type="button"
              className="map-kml-export-button map-radius-toggle"
              onClick={() => setShowAdminRadius((visible) => !visible)}
              aria-pressed={showAdminRadius}
              title="Show or hide a 10 km circle around the map center"
            ><MapPin size={16} /> {showAdminRadius ? 'Hide 10 km radius' : 'Show 10 km radius'}</button>
          </>}
          {mapReady && <div className="map-type-preview-group" role="group" aria-label="Map type">
            <button
              type="button"
              className={`map-type-preview ${mapType === 'satellite' ? 'is-satellite' : 'is-default'}`}
              onClick={() => changeMapType(mapType === 'satellite' ? 'roadmap' : 'satellite')}
              title={mapType === 'satellite' ? 'Switch to default map' : 'Switch to satellite map'}
              aria-label={mapType === 'satellite' ? 'Switch to default map' : 'Switch to satellite map'}
            >
              <img
                src={mapType === 'satellite' ? '/maps/default-preview.png' : '/maps/satellite-preview.png'}
                alt=""
                aria-hidden="true"
              />
              <span className="map-type-preview-label">
                {mapType === 'satellite' ? 'Default' : 'Satellite'}
              </span>
            </button>
          </div>}
        </div>}

      </div>

      {(drawing || editingLayout) && (
        <section className="map-layout-editor-controls" aria-label="Layout editor controls">
          <div>
            <strong>{drawing ? 'Drawing layout' : 'Editing layout'}</strong>
            <span>{drawing ? `${draftPoints.length} points placed` : 'Adjust the polygon handles, then save your changes.'}</span>
          </div>
          <div className="map-layout-editor-actions">
            {drawing ? (
              <button type="button" className="map-layout-editor-primary" onClick={handleFinishDrawing} disabled={draftPoints.length < 3}>
                <Check size={16} /> Finish drawing
              </button>
            ) : (
              <>
                <button type="button" className="map-layout-editor-icon" onClick={handleUndo} title="Undo" aria-label="Undo"><Undo2 size={16} /></button>
                <button type="button" className="map-layout-editor-icon" onClick={handleRedo} title="Redo" aria-label="Redo"><Redo2 size={16} /></button>
                <button type="button" className="map-layout-editor-primary" onClick={handleSavePolygon} disabled={saving}>
                  <Check size={16} /> {saving ? 'Saving…' : 'Save layout'}
                </button>
              </>
            )}
            <button type="button" className="map-layout-editor-cancel" onClick={handleCancelDrawing}><X size={16} /> Cancel</button>
          </div>
        </section>
      )}

      {/* MAP ALERTS */}
      {mapError && mapStatus === 'ready' && (
        <div className="map-alert-card" role="alert">
          <ShieldAlert size={18} />
          <span>{mapError}</span>
          <button onClick={() => setMapError('')}><X size={14} /></button>
        </div>
      )}

    </div>
  );
}
